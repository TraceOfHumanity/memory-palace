# Контейнери й сервіси в jobs

Інтеграційному тесту потрібна справжня база даних. Її можна встановлювати `apt`-ом три хвилини, а можна написати чотири рядки `services` — і PostgreSQL потрібної версії підніметься поруч, почекає готовності й зникне разом із job.

Пов'язані нотатки: [[Docker — зміст]], [[19 Docker-образи в GitHub Actions]], [[06 Runners і середовище виконання]], [[17 CI для проєкту на Node]], [[GitHub Actions — зміст]].

---

## 1. Сервіс поруч із job

`.github/workflows/db.yml`:

```yaml
name: Db
on: push

jobs:
  integration:
    runs-on: ubuntu-latest
    container: node:24-alpine
    services:
      postgres:
        image: postgres:18-alpine
        env:
          POSTGRES_PASSWORD: test
          POSTGRES_DB: shop
        options: >-
          --health-cmd "pg_isready -U postgres"
          --health-interval 2s
          --health-timeout 3s
          --health-retries 15
    steps:
      - run: node -p "process.version.split('.')[0]"
      - run: nc -z postgres 5432 && echo "database is reachable by name"
```

```text
v24
database is reachable by name
```

- Назва `postgres` стає іменем у мережі.
- `env` — змінні контейнера сервісу, а не ваших кроків. Пароль `test` тут не секрет: база живе хвилину й недоступна ззовні.
- `options` — прапорці `docker create`. Якщо є перевірка здоров'я, GitHub **чекає** її успіху, перш ніж виконувати кроки.

Працює лише на Linux: Windows- і macOS-машини сервісів не мають.

## 2. Де працює job: на машині чи в контейнері

### Ключовий приклад: localhost чи postgres

Той самий сервіс, два варіанти job, і в одному з них `ECONNREFUSED`.

```yaml
jobs:
  on-machine:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:18-alpine
        env:
          POSTGRES_PASSWORD: test
        ports: ['5432:5432']
    env:
      DATABASE_URL: postgres://postgres:test@localhost:5432/postgres
    steps:
      - uses: actions/checkout@v7
      - run: npm test

  in-container:
    runs-on: ubuntu-latest
    container: node:24-alpine
    services:
      postgres:
        image: postgres:18-alpine
        env:
          POSTGRES_PASSWORD: test
    env:
      DATABASE_URL: postgres://postgres:test@postgres:5432/postgres
    steps:
      - uses: actions/checkout@v7
      - run: npm test
```

1. **Через карту мережі.** `on-machine`: кроки — на віртуальній машині, база — у контейнері. Дістатися можна лише через прокинутий порт, тобто `localhost`. `in-container`: обидва в одній Docker-мережі, діє ім'я `postgres`, порти прокидати не треба.
2. **Через питання «де я стою?».** `localhost` — «там, де виконується моя команда». На машині це машина, у контейнері — сам контейнер, де бази немає.
3. **Через помилку.** `ECONNREFUSED 127.0.0.1` у контейнері — забули замінити на ім'я. `ENOTFOUND postgres` на машині — навпаки.

**Урок:** job на машині → `ports` і `localhost`; job у контейнері → ім'я сервісу. Та сама логіка, що й у [[Docker — зміст|мережах Docker]].

## 3. Порти

`'5432:5432'` — фіксований порт машини. На GitHub-hosted конфлікту немає: машина ваша. На self-hosted, де поруч ідуть кілька jobs, пишуть лише порт контейнера, і Docker обере вільний:

```yaml
jobs:
  test:
    runs-on: ubuntu-latest
    services:
      redis:
        image: redis:8-alpine
        ports: [6379]
    steps:
      - run: echo "redis on localhost:$PORT"
        env:
          PORT: ${{ job.services.redis.ports['6379'] }}
```

## 4. Готовність

Контейнер запущено ≠ база приймає з'єднання. PostgreSQL кілька секунд створює файли. Без перевірки здоров'я перший тест інколи падає, інколи ні: найгірший вид помилки.

| Сервіс | `--health-cmd` |
|---|---|
| PostgreSQL | `pg_isready -U postgres` |
| MySQL | `mysqladmin ping -h 127.0.0.1 -p$MYSQL_ROOT_PASSWORD` |
| Redis | `redis-cli ping` |
| MongoDB | `mongosh --quiet --eval "db.runCommand({ping:1})"` |

Команда виконується **всередині** контейнера, тому програма має бути в образі. Якщо її там немає — чекайте циклом у кроці.

Не став здоровим — job падає ще до ваших кроків, а журнал сервісу GitHub друкує в **Initialize containers**.

## 5. Команда сервісу

Прапорці програми, а не Docker, передають через `command`, а `entrypoint` замінює точку входу:

```yaml
jobs:
  test:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:18-alpine
        env:
          POSTGRES_PASSWORD: test
        command: postgres -c fsync=off -c full_page_writes=off -c synchronous_commit=off
        ports: ['5432:5432']
    steps:
      - run: psql postgres://postgres:test@localhost/postgres -c 'show fsync'
```

Для тестів вимкнений `fsync` безпечний і помітно пришвидшує запис: базу все одно викинуть.

Сервіс стартує **до** checkout, тому змонтувати файл із репозиторію (`init.sql`) у нього не можна: файла ще немає. Схему створюють кроком: `psql -f schema.sql` чи міграціями.

## 6. container: увесь job в образі

```yaml
jobs:
  build:
    runs-on: ubuntu-latest
    container:
      image: ghcr.io/acme/build-env:2026-12
      credentials:
        username: ${{ github.actor }}
        password: ${{ secrets.GITHUB_TOKEN }}
      env:
        CI: 'true'
      volumes:
        - /tmp/cache:/cache
      options: --cpus 2
    steps:
      - uses: actions/checkout@v7
      - run: make
```

Навіщо: той самий образ локально, у CI та в продакшні; рідкісні інструменти без встановлення щоразу. Ціна:

- образ треба завантажити (секунди чи хвилини);
- немає того, що є на машині: `gh`, `jq`, `sudo`, іноді навіть `bash` і `git`. Без `git` checkout завантажує архів, без історії;
- типова оболонка — `sh`, а не `bash`;
- на `musl`-образах (alpine) JavaScript-actions працюють на окремій збірці Node, а бінарні файли під `glibc` не запустяться;
- файли, створені від root, можуть завадити наступним job на self-hosted.

## 7. Крок у контейнері

```yaml
steps:
  - uses: actions/checkout@v7
  - uses: docker://hadolint/hadolint:v2.14.0-alpine
    with:
      args: hadolint Dockerfile
```

Лише один крок ізольовано, робоча папка змонтована. Зручно для разового інструмента. Те саме робить `docker run --rm -v "$PWD:/w" -w /w …` у `run`.

## 8. services чи docker compose

| | `services` | `docker compose up --wait` |
|---|---|---|
| Опис | у workflow | у `compose.yaml`, той самий, що локально |
| Залежності між сервісами | немає | `depends_on` |
| Файли з репозиторію | ні | так |
| Журнали | у службових кроках | `docker compose logs` |

Один-два прості сервіси — `services`. Усе середовище застосунку — Compose:

```yaml
steps:
  - uses: actions/checkout@v7
  - run: docker compose up -d --wait
  - run: npm run test:integration
  - if: failure()
    run: docker compose logs --tail 200
```

Третій шлях — **Testcontainers**: сам тест піднімає контейнер. Працює однаково локально й у CI, бо Docker на машині є.

## 9. Кілька способів зрозуміти

- **Сусідні кімнати.** Job на машині стукає до сервісу через вікно з номером (порт). Job у контейнері — сусід по коридору, кличе на ім'я.
- **Реквізит.** База існує на одну виставу. Тому пароль у відкритому тексті — нормально, а `fsync` — зайвий.
- **Compose у мініатюрі.** `services` + `container` — це Compose із двома видами контейнерів і без спільних файлів.

## 10. Передбачте

1. Сервіс без `options` з перевіркою. Чи почекає job?

*Міркування:* почекає лише запуску контейнера, не готовності бази.

2. Два jobs, обидва з `postgres` на 5432. Конфлікт?

*Міркування:* на GitHub-hosted — ні, різні машини. На одному self-hosted хості — так.

3. `container: alpine:3.22`, крок `shell: bash`.

*Міркування:* `bash: not found`, код 127. Встановити або писати під `sh`.

## 11. Типові помилки

| Помилка | Чому так | Як правильно |
|---|---|---|
| `ECONNREFUSED 127.0.0.1:5432` | job у контейнері | ім'я сервісу |
| `ENOTFOUND postgres` | job на машині | `localhost` і `ports` |
| Перший тест іноді падає | база не готова | `--health-cmd` |
| `init.sql` не застосовано | сервіс стартує до checkout | міграції кроком |
| `image: postgres` | версія `latest` змінюється | та сама, що в продакшні |
| `docker: not found` у контейнері | клієнта немає в образі | job на машині |

## 12. Задачі

### Рівень 1

1. На яких системах працюють `services`?
2. За яким ім'ям звертатися до сервісу з job у контейнері?
3. Що дає `--health-cmd`?
4. Куди діваються дані сервісу після job?
5. Яка типова оболонка в job з `container`?

### Рівень 2

6. Додайте Redis і передайте його адресу тестам (job на машині).
7. Прочитайте випадковий порт сервісу `api` з портом 8080.
8. Чому не можна змонтувати `./init.sql` у сервіс?
9. Тести на трьох версіях PostgreSQL. Як?
10. Навіщо `credentials` у `container`?

### Рівень 3

11. Коли Compose кращий за `services`? Три ознаки.
12. Тести на 40% повільніші за локальні, база — вузьке місце. Що змінити?
13. Job у `node:24-alpine` не може запустити завантажений бінарник: «not found», хоча файл є. Чому?
14. Потрібно зібрати Docker-образ усередині job з `container`. Які перешкоди?
15. Порівняйте `services`, Compose і Testcontainers для бібліотеки з п'ятьма інтеграційними тестами.

## Відповіді

1. Linux.
2. За ключем у `services`, наприклад `postgres`.
3. GitHub чекає готовності сервісу перед кроками.
4. Зникають разом із контейнером.
5. `sh`.
6. `services: redis: image: redis:8-alpine`, `ports: ['6379:6379']`, `options: --health-cmd "redis-cli ping"`; `env: REDIS_URL: redis://localhost:6379`.
7. `${{ job.services.api.ports['8080'] }}`.
8. Сервіси створюються до checkout, файла ще немає.
9. `matrix: pg: ['16', '17', '18']`, `image: postgres:${{ matrix.pg }}-alpine`.
10. Щоб завантажити приватний образ.
11. Багато залежних сервісів, потрібні файли з репозиторію, той самий опис використовують локально.
12. Вимкнути `fsync` через `command`, тримати дані в `tmpfs` (`options: --tmpfs …`), не перестворювати схему для кожного тесту, розрізати набір.
13. Він зібраний для `glibc`, а в Alpine `musl`: не знайдено не файл, а завантажувач. Образ на Debian або статична збірка.
14. В образі немає клієнта Docker, а сокет хоста не змонтовано. Простіше збирати в job на машині.
15. Testcontainers: тести самі керують базою, `npm test` працює всюди без підготовки. `services` — менше коду, але локально потрібен окремий запуск. Compose — зайвий для однієї бази.
