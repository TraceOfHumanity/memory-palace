# Docker Compose — основи

Docker Compose описує застосунок із кількох контейнерів одним файлом і керує ним як цілим. Це декларативний бік Docker: файл каже, що має працювати, а `docker compose up` зводить дійсність до опису. Тут — будова файлу, усі щоденні команди й те, що Compose робить за лаштунками.

Пов'язані нотатки: [[02 Імперативний і декларативний підходи]], [[13 YAML для Docker]], [[15 Docker Compose — поглиблено]], [[16 Один застосунок двома способами]], [[Docker — зміст]].

---

## 1. Перший файл

```yaml
services:
  web:
    image: nginx:alpine
    ports:
      - "8080:80"
    volumes:
      - ./site:/usr/share/nginx/html:ro
    depends_on:
      - db

  db:
    image: postgres:18-alpine
    environment:
      POSTGRES_PASSWORD: dev
      POSTGRES_DB: blog
    volumes:
      - db-data:/var/lib/postgresql

volumes:
  db-data:
```

```bash
cd blog && mkdir -p site && echo '<h1>Blog</h1>' > site/index.html
docker compose up -d
sleep 1
curl -s localhost:8080
docker compose ps --format 'table {{.Service}}\t{{.Name}}\t{{.Status}}\t{{.Ports}}'
```

```text
 Volume blog_db-data Created
 Network blog_default Created
 Container blog-db-1 Created
 Container blog-web-1 Created
 Container blog-db-1 Started
 Container blog-web-1 Started
<h1>Blog</h1>
SERVICE   NAME         STATUS        PORTS
db        blog-db-1    Up 1 second   5432/tcp
web       blog-web-1   Up 1 second   0.0.0.0:8080->80/tcp, [::]:8080->80/tcp
```

Що створено:

```bash
docker network ls --filter label=com.docker.compose.project=blog --format '{{.Name}}'
docker volume ls --filter label=com.docker.compose.project=blog --format '{{.Name}}'
docker ps --filter label=com.docker.compose.project=blog --format '{{.Names}}'
```

```text
blog_default
blog_db-data
blog-web-1
blog-db-1
```

Усі імена мають префікс **проєкту**. Типова назва проєкту — ім'я теки; змінити: `name:` у файлі, `-p shop` або `COMPOSE_PROJECT_NAME`. Завдяки префіксу дві копії того самого проєкту живуть поруч, якщо їхні порти різні.

## 2. Кілька способів думати про Compose

### Диригент

Музиканти (контейнери) вміють грати самі. Диригент знає партитуру: хто, коли вступає, хто з ким.

### Компонент React

Файл — розмітка бажаного дерева, `up` — рендер: порівняти з попереднім і змінити лише відмінне. `down` — розмонтувати.

### Генератор команд

Кожен ключ відповідає прапорцю `docker run`. Compose — перекладач з YAML на виклики того самого API.

### Ключовий приклад: змінити один параметр

Треба додати базі обмеження пам'яті.

```bash
sed -i 's/^  db:$/  db:\n    mem_limit: 512m/' compose.yaml
sed -n '/^  db:/,/image/p' compose.yaml
docker compose up -d
docker inspect blog-db-1 --format '{{.HostConfig.Memory}}'
docker compose ps --format '{{.Service}} {{.Status}}'
```

```text
  db:
    mem_limit: 512m
    image: postgres:18-alpine
 Container blog-web-1 Running
d
 Container blog-db-1 Started
536870912
db Up Less than a second
web Up 2 seconds
```

1. **Диригент**: партитуру змінено лише для одного інструмента.
2. **React**: інший вузол не перемальовано.
3. **Генератор команд**: це `docker rm` і `docker run -m 512m …` з усіма попередніми прапорцями, яких ви не набирали.

База перестворена, а дані на місці, бо вони в томі.

**Урок:** змінюють файл і повторюють `up -d`. Ніколи не «лікують» окремий контейнер руками.

## 3. Будова файлу

```yaml
name: shop

services:
  ...

networks:
  ...

volumes:
  ...

configs:
  ...

secrets:
  ...
```

Файл називають `compose.yaml` (давніша назва — `docker-compose.yml`, теж працює). Верхнє поле `version:` застаріле: Compose його ігнорує й попереджає.

### Ключі сервісу, які потрібні щодня

| Ключ | Що задає | Аналог `docker run` |
|---|---|---|
| `image` | образ | аргумент |
| `build` | зібрати з Dockerfile | `docker build` |
| `command` | замінити `CMD` | аргументи після образу |
| `entrypoint` | замінити `ENTRYPOINT` | `--entrypoint` |
| `ports` | опублікувати | `-p` |
| `environment`, `env_file` | змінні | `-e`, `--env-file` |
| `volumes` | томи й теки | `-v` |
| `networks` | мережі | `--network` |
| `depends_on` | порядок запуску | — |
| `restart` | політика перезапуску | `--restart` |
| `healthcheck` | перевірка стану | `--health-cmd` |
| `user`, `working_dir` | користувач, тека | `-u`, `-w` |
| `container_name` | точне ім'я | `--name` |
| `profiles` | вмикати за потреби | — |

`container_name` забороняє масштабування й запуск двох копій проєкту. Без потреби не вказуйте: звертатися за іменем сервісу зручніше.

## 4. Мережа без жодного рядка

Compose створює мережу `<проєкт>_default` і під'єднує до неї всі сервіси. **Ім'я сервісу — це DNS-ім'я.**

```bash
docker compose exec web getent hosts db
docker compose exec web nc -zv db 5432
```

```text
172.18.0.2        db  db
db (172.18.0.2:5432) open
```

Тому рядок підключення — `postgres://postgres:dev@db:5432/blog`. Порт бази назовні не публікується, доки ви не попросите.

## 5. Збирання власних образів

```yaml
services:
  api:
    build: ./api
    image: shop/api:dev

  worker:
    build:
      context: .
      dockerfile: docker/Dockerfile
      target: worker
      args:
        VERSION: "1.4"
```

Разом `build` і `image` означають: зібрати й назвати так. Правило, що дивує новачків: `up` збирає образ лише тоді, коли його **немає**. Після зміни коду:

```text
docker compose up -d --build        зібрати й оновити
docker compose build api            лише зібрати
docker compose build --no-cache
```

## 6. Команди

### Життя проєкту

| Команда | Дія |
|---|---|
| `docker compose up` | створити й запустити, показувати журнали |
| `docker compose up -d` | у фоні |
| `docker compose up -d --wait` | чекати, доки всі стануть здоровими |
| `docker compose stop` | зупинити, нічого не видаляючи |
| `docker compose start` | запустити зупинені |
| `docker compose restart api` | перезапустити без застосування змін |
| `docker compose down` | видалити контейнери й мережі |
| `docker compose down -v` | **разом із томами** |
| `docker compose down --rmi local` | разом із зібраними образами |
| `docker compose pull` | оновити образи |

### Огляд

| Команда | Дія |
|---|---|
| `docker compose ps -a` | контейнери проєкту |
| `docker compose logs -f api` | журнал |
| `docker compose logs --tail 50` | усі сервіси разом |
| `docker compose top` | процеси |
| `docker compose stats` | ресурси |
| `docker compose config` | підсумковий файл |
| `docker compose ls` | усі проєкти на машині |
| `docker compose port web 80` | порт хоста |
| `docker compose events` | події |

### Робота всередині

| Команда | Дія |
|---|---|
| `docker compose exec api sh` | у **наявному** контейнері |
| `docker compose run --rm api npm test` | у **новому** контейнері з налаштуваннями сервісу |
| `docker compose cp api:/app/log.txt .` | файли |

Різниця `exec` і `run`:

```bash
docker compose exec db hostname
docker compose run --rm db hostname 2>/dev/null
docker compose run --rm --no-deps --entrypoint nginx web -v
docker compose ps --format '{{.Name}}'
```

```text
3ee69f3cc8c5
6b276330046b
 Container blog-web-run-9ab800f5a29f Created
nginx version: nginx/1.31.11
blog-db-1
blog-web-1
```

`run` створив окремий контейнер. Він **не публікує порти** (потрібен `--service-ports`), щоб не конфліктувати з основним, і запускає залежності, якщо немає `--no-deps`.

## 7. down, stop і дані

```bash
docker compose exec db psql -U postgres -d blog -qc 'CREATE TABLE posts (id int); INSERT INTO posts VALUES (1)'
docker compose down
docker volume ls --format '{{.Name}}'
docker compose up -d --quiet-pull 2>/dev/null
until docker compose exec db pg_isready -q -h localhost; do sleep 0.5; done
docker compose exec db psql -U postgres -d blog -Atc 'SELECT count(*) FROM posts'
```

```text
 Container blog-web-1 Stopped
 Container blog-web-1 Removed
 Container blog-db-1 Stopped
 Container blog-db-1 Removed
 Network blog_default Removed
blog_db-data
1
```

| | Контейнери | Мережі | Іменовані томи | Образи |
|---|---|---|---|---|
| `stop` | зупинені | є | є | є |
| `down` | видалено | видалено | **є** | є |
| `down -v` | видалено | видалено | видалено | є |
| `down --rmi all` | видалено | видалено | є | видалено |

## 8. Готовність: depends_on і healthcheck

Коротка форма `depends_on: [db]` гарантує лише порядок **запуску**. Postgres ще ініціалізується, а застосунок уже стукає. Довга форма чекає готовності:

```yaml
services:
  migrate:
    image: postgres:18-alpine
    command: psql postgres://postgres:dev@db/postgres -Atc "select 'migrated'"
    depends_on:
      db:
        condition: service_healthy

  api:
    image: alpine
    command: sh -c 'echo "api started"; sleep 300'
    depends_on:
      migrate:
        condition: service_completed_successfully
      db:
        condition: service_healthy
        restart: true

  db:
    image: postgres:18-alpine
    environment:
      POSTGRES_PASSWORD: dev
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres -h localhost"]
      interval: 2s
      timeout: 2s
      retries: 15
      start_period: 5s
```

```bash
cd ready
docker compose up -d
docker compose logs --no-log-prefix migrate api
docker compose ps -a --format '{{.Service}}: {{.State}} {{.Health}} exit={{.ExitCode}}'
cd ..
```

```text
 Network ready_default Created
 Container ready-db-1 Created
 Container ready-migrate-1 Created
 Container ready-api-1 Created
 Container ready-db-1 Started
 Container ready-db-1 Healthy
 Container ready-migrate-1 Started
 Container ready-migrate-1 Exited
 Container ready-api-1 Started
migrated
api started
api: running  exit=0
db: running healthy exit=0
migrate: exited  exit=0
```

| Умова | Чекати, доки |
|---|---|
| `service_started` | процес запущено (типова) |
| `service_healthy` | `healthcheck` успішний |
| `service_completed_successfully` | разове завдання завершилося з кодом 0 |

`restart: true` перезапустить `api`, коли Compose перестворить `db`.

Перевірка з `-h localhost` не випадкова: під час першої ініціалізації postgres на мить піднімає тимчасовий сервер лише на Unix-сокеті. Без `-h` перевірка побачила б його й оголосила готовність зарано.

`depends_on` діє тільки під час `up`. Якщо база впаде через годину, ніхто не чекатиме. Тому застосунок усе одно має вміти під'єднатися повторно.

## 9. Файл .env і підстановка

Compose читає `.env` поруч із файлом і підставляє значення **в сам YAML**:

```bash
cat > .env <<'ENV'
WEB_PORT=8085
TAG=alpine
ENV
cat > sub.yaml <<'YAML'
services:
  web:
    image: nginx:${TAG:-latest}
    ports:
      - "${WEB_PORT:?set WEB_PORT}:80"
    environment:
      MODE: ${MODE:-dev}
YAML
docker compose -f sub.yaml config | grep -E 'image|published|MODE'
MODE=prod WEB_PORT=9000 docker compose -f sub.yaml config | grep -E 'published|MODE'
docker compose -f sub.yaml run --rm --no-deps web env 2>/dev/null | grep -E 'WEB_PORT|MODE'
```

```text
      MODE: dev
    image: nginx:alpine
        published: "8085"
      MODE: prod
        published: "9000"
MODE=dev
```

Головна плутанина: `.env` — для підстановки у файл, **а не** для контейнера. `WEB_PORT` усередині не з'явився. Щоб передати змінні контейнеру, потрібен `environment` або `env_file`.

| Запис | Значення |
|---|---|
| `${VAR}` | значення або порожній рядок з попередженням |
| `${VAR:-x}` | `x`, якщо не задано або порожньо |
| `${VAR-x}` | `x`, лише якщо не задано |
| `${VAR:?msg}` | помилка `msg`, якщо не задано |
| `${VAR:+x}` | `x`, якщо задано |
| `$$` | буквальний `$` |

Змінна з оболонки перемагає значення з `.env`.

## 10. Типовий повний файл

```yaml
name: shop

services:
  web:
    image: nginx:1.29-alpine
    ports: ["80:80"]
    volumes: ["./nginx.conf:/etc/nginx/conf.d/default.conf:ro"]
    depends_on:
      api: { condition: service_healthy }
    restart: unless-stopped

  api:
    build: ./api
    environment:
      DATABASE_URL: postgres://app:${DB_PASSWORD:?}@db:5432/app
      REDIS_URL: redis://cache:6379
    depends_on:
      db: { condition: service_healthy }
      cache: { condition: service_started }
    healthcheck:
      test: ["CMD", "node", "healthcheck.js"]
      interval: 10s
    restart: unless-stopped

  db:
    image: postgres:18-alpine
    environment:
      POSTGRES_USER: app
      POSTGRES_PASSWORD: ${DB_PASSWORD:?}
    volumes: ["db-data:/var/lib/postgresql"]
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U app -h localhost"]
      interval: 5s
    restart: unless-stopped

  cache:
    image: redis:8-alpine
    restart: unless-stopped

volumes:
  db-data:
```

Такий самий проєкт повністю, з командами й перевірками — у [[16 Один застосунок двома способами]].

## 11. Compose раніше і тепер

| | `docker-compose` (v1) | `docker compose` |
|---|---|---|
| Вигляд | окрема програма на Python | плагін на Go |
| Стан | підтримку припинено 2023 року | сучасна |
| Імена контейнерів | `blog_web_1` | `blog-web-1` |
| `version:` | обов'язкове | ігнорується |

Команда з дефісом у старих інструкціях майже завжди працює без нього.

## Передбачте

**1.** Змінили код застосунку, виконали `docker compose up -d`. Чи нова версія працює?

*Міркування:* образ уже є, конфігурація сервісу не змінилася — Compose нічого не зробить. Потрібен `--build`.

**2.** У файлі немає `ports` для бази. Чи під'єднається до неї `api`?

*Міркування:* вони в одній мережі. Так; `ports` потрібні лише для доступу з хоста.

**3.** Дві теки з назвою `app` у різних місцях, у кожній свій `compose.yaml`. Що станеться?

*Міркування:* назва проєкту однакова — `app`. Другий `up` прийме контейнери першого за свої й перестворить їх. Допоможе `name:`.

## Типові помилки

| Помилка | Чому так думають | Як насправді |
|---|---|---|
| `restart` після зміни файлу | «перезапустити з новим» | зміни застосовує `up -d` |
| «`.env` потрапляє в контейнер» | назва | лише в підстановку файлу |
| `depends_on` без умови | «дочекається бази» | лише порядок запуску |
| `localhost:5432` у рядку підключення | працювало без Docker | ім'я сервісу `db` |
| `down -v` для перезапуску | «чистий старт» | видаляє дані |
| `container_name` усюди | «красиві імена» | ламає масштабування й паралельні копії |

## Шпаргалка

```text
docker compose up -d --build --wait
docker compose ps
docker compose logs -f --tail 100 api
docker compose exec api sh
docker compose run --rm api npm test
docker compose config
docker compose pull && docker compose up -d
docker compose down
```

## Задачі для закріплення

**Рівень 1. Команди**

1. Перезібрати й оновити лише сервіс `api`.
2. Подивитися останні 20 рядків журналу бази.
3. Запустити тести в окремому контейнері, який потім зникне.
4. Побачити підсумковий файл після всіх підстановок.
5. Видалити все, крім даних.

**Рівень 2. Передбачення**

6. `docker compose up -d web`, у `web` є `depends_on: [db]`. Що запуститься?
7. `docker compose stop`, перезавантаження сервера, `restart: unless-stopped`. Що працюватиме?
8. У `.env` `PORT=1`, в оболонці `PORT=2`. Яке значення у файлі?
9. `docker compose run api` при `ports: ["3000:3000"]`, основний `api` працює. Чи буде конфлікт?
10. У файлі видалили `volumes: db-data`. Чи зникнуть дані?

**Рівень 3. Написати**

11. Compose для WordPress з MySQL: дані збережено, пароль із `.env`, WordPress чекає базу.
12. Додайте до проєкту `adminer` на порту 8090, доступний лише з вашого комп'ютера.
13. Разова служба `seed`, яка заповнює базу після готовності й більше не запускається сама.
14. Запустіть дві незалежні копії проєкту на портах 8080 і 8090 з одного файлу.
15. Сервіс `api` стартує раніше за базу й падає. Дайте два рішення: у Compose й у застосунку.

## Відповіді

**1.** `docker compose up -d --build api`.

**2.** `docker compose logs --tail 20 db`.

**3.** `docker compose run --rm api npm test`.

**4.** `docker compose config`.

**5.** `docker compose down`.

**6.** `db` і `web`.

**7.** Нічого: зупинені руками не піднімаються.

**8.** 2: оболонка перемагає.

**9.** Ні, `run` не публікує портів.

**10.** Ні: том лишиться, але сервіс, який на нього посилається, не пройде перевірку, поки посилання не приберуть.

**11.**

```yaml
services:
  wordpress:
    image: wordpress:6
    ports: ["8080:80"]
    environment:
      WORDPRESS_DB_HOST: db
      WORDPRESS_DB_USER: wp
      WORDPRESS_DB_PASSWORD: ${DB_PASSWORD:?}
      WORDPRESS_DB_NAME: wp
    volumes: ["wp:/var/www/html"]
    depends_on:
      db: { condition: service_healthy }
  db:
    image: mysql:8.4
    environment:
      MYSQL_DATABASE: wp
      MYSQL_USER: wp
      MYSQL_PASSWORD: ${DB_PASSWORD:?}
      MYSQL_RANDOM_ROOT_PASSWORD: "1"
    volumes: ["mysql:/var/lib/mysql"]
    healthcheck:
      test: ["CMD-SHELL", "mysqladmin ping -h 127.0.0.1 -u wp -p$$MYSQL_PASSWORD"]
      interval: 5s
      retries: 20
volumes:
  wp:
  mysql:
```

**12.**

```yaml
services:
  adminer:
    image: adminer:5
    ports: ["127.0.0.1:8090:8080"]
```

```bash
docker compose -f compose.yaml -f adminer.yaml up -d adminer 2>/dev/null
sleep 1; curl -s -o /dev/null -w '%{http_code}\n' localhost:8090
```

```text
200
```

**13.** `profiles: [seed]`, `depends_on: db: { condition: service_healthy }`, запуск `docker compose run --rm seed`.

**14.** У файлі `"${PORT:-8080}:80"`; команди `docker compose -p a up -d` і `PORT=8090 docker compose -p b up -d`.

**15.** Compose: `healthcheck` у бази й `condition: service_healthy`. Застосунок: повторні спроби підключення зі зростанням паузи. Друге потрібне завжди, бо база може перезапуститися й пізніше.
