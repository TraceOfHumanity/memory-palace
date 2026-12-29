# Docker у розробці і CI

Docker у щоденній роботі дає дві речі: базу, чергу й пошту однією командою та однакове оточення в усієї команди й у CI. Плата — швидкість зворотного зв'язку, якщо налаштувати невдало. Тут — які частини тримати в контейнері, як зробити гаряче перезавантаження, тестувати на справжній базі й побудувати конвеєр.

Пов'язані нотатки: [[08 Кеш збирання і BuildKit]], [[15 Docker Compose — поглиблено]], [[21 Реєстри, теги і мультиплатформні образи]], [[14 HTTP, мережа і база даних]], [[Docker — зміст]].

---

## 1. Три схеми розробки

| Схема | Що в контейнерах | Плюси | Мінуси |
|---|---|---|---|
| **Лише залежності** | база, Redis, пошта | найшвидше, звичні інструменти | версія Node.js — на совісті кожного |
| **Усе в Compose** | ще й застосунок | однаково в усіх | потрібна синхронізація коду |
| **Dev Container** | навіть редактор усередині | нуль налаштувань для новачка | прив'язка до редактора |

Для JavaScript на macOS найпрактичніша перша: код на хості, усе інше — `docker compose up -d`. Друга виграє, коли в застосунку складні системні залежності або в команді різні ОС.

## 2. Кілька способів думати

### Майстерня й фабрика

У майстерні потрібні інструменти, світло й можливість усе розібрати. На фабриці — лише готовий виріб. Той самий Dockerfile дає обидві через `--target`.

### Одноразовий посуд

База для тестів — паперовий стаканчик: узяли чистий, викинули. Мити (чистити таблиці) не треба.

### Відстань до продакшну

Кожна різниця між ноутбуком і сервером — місце для сюрпризу. SQLite замість PostgreSQL на ноутбуці — велика відстань.

### Ключовий приклад: один Dockerfile, два режими

```dockerfile
FROM node:24-alpine AS base
WORKDIR /app
COPY package*.json ./

FROM base AS dev
RUN npm install --silent
COPY . .
CMD ["node", "--watch", "src/server.js"]

FROM base AS deps
RUN npm install --omit=dev --silent

FROM node:24-alpine AS prod
ENV NODE_ENV=production
WORKDIR /app
COPY --from=deps /app/ ./
COPY src ./src
USER node
CMD ["node", "src/server.js"]
```

```yaml
services:
  api:
    build:
      context: api
      target: prod
    ports: ["3000:3000"]
```

```yaml
services:
  api:
    build:
      target: dev
    volumes:
      - ./api/src:/app/src
    environment:
      LOG_LEVEL: debug
```

```bash
cat > api/src/server.js <<'JS'
import { createServer } from 'node:http';
createServer((req, res) => res.end('version one\n')).listen(3000);
JS
docker compose up -d --build >/dev/null 2>&1; sleep 2
curl -s localhost:3000
sed -i 's/version one/version two/' api/src/server.js; sleep 2
curl -s localhost:3000
docker compose -f compose.yaml config --format json | jq -c '.services.api | {target: .build.target, volumes}'
```

```text
version one
version two
{"target":"prod","volumes":null}
```

1. **Майстерня**: `docker compose up` на ноутбуці сам додав надбудову; зміна файлу діє без перезбирання.
2. **Одноразовість**: контейнер можна видалити будь-коли, код на хості.
3. **Відстань**: база, образ і версія Node.js ті самі, що й на сервері.

**Урок:** `compose.yaml` описує продакшн-подібний стан, `compose.override.yaml` — зручності розробника. На сервері запускають з явним `-f`.

## 3. Гаряче перезавантаження: що може не спрацювати

| Симптом | Причина | Рішення |
|---|---|---|
| зміни не помічаються (macOS, Windows) | події файлової системи не доходять крізь ВМ | VirtioFS; `CHOKIDAR_USEPOLLING=true`; `compose watch` |
| `Cannot find module` після запуску | bind mount закрив `node_modules` | монтувати лише `src` або окремий том |
| сторінка не відкривається | dev-сервер слухає `127.0.0.1` | `--host 0.0.0.0` |
| HMR не з'єднується | інший порт назовні | однакові порти або `hmr.clientPort` |
| усе повільно | тисячі файлів через bind mount | `compose watch`, залежності в томі |

`docker compose watch` описано в [[15 Docker Compose — поглиблено]].

## 4. Dev Containers

`.devcontainer/devcontainer.json`:

```json
{
  "name": "shop",
  "dockerComposeFile": ["../compose.yaml", "compose.dev.yaml"],
  "service": "api",
  "workspaceFolder": "/app",
  "features": { "ghcr.io/devcontainers/features/git:1": {} },
  "postCreateCommand": "npm ci",
  "customizations": { "vscode": { "extensions": ["dbaeumer.vscode-eslint"] } }
}
```

VS Code, JetBrains і GitHub Codespaces відкривають проєкт усередині контейнера: термінал, налагоджувач і розширення працюють там.

## 5. Дані для розробки

Файли з `/docker-entrypoint-initdb.d` postgres виконує **один раз**, коли тека даних порожня:

```bash
mkdir -p initdb && echo "CREATE TABLE cities (name text); INSERT INTO cities VALUES ('Kyiv'), ('Lviv');" > initdb/01-seed.sql
docker run -d --name db -e POSTGRES_PASSWORD=dev -v "$PWD/initdb":/docker-entrypoint-initdb.d:ro postgres:18-alpine >/dev/null
until docker exec db pg_isready -q -h localhost; do sleep 0.5; done
docker exec db psql -U postgres -Atc 'select string_agg(name, $$, $$) from cities'
```

```text
Kyiv, Lviv
```

Змінили файл, а даних немає — том уже ініціалізовано. Для розробки: `docker compose down -v && docker compose up -d`. Для схеми, що розвивається, — міграції.

## 6. Тести на справжній базі

Імітація бази не помітить помилки в SQL. Контейнер дає справжню за секунди. Два прийоми.

**Compose-профіль або окремий файл** з базою в пам'яті:

```yaml
name: tests
services:
  db:
    image: postgres:18-alpine
    command: postgres -c fsync=off -c synchronous_commit=off -c full_page_writes=off
    environment:
      POSTGRES_PASSWORD: test
    tmpfs: [/var/lib/postgresql]
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres -h localhost"]
      interval: 1s
      retries: 30
  tests:
    image: postgres:18-alpine
    environment: { PGPASSWORD: test }
    command: psql -h db -U postgres -v ON_ERROR_STOP=1 -c "select 2 + 2 as four"
    depends_on:
      db: { condition: service_healthy }
```

```bash
docker compose -f compose.test.yaml up --exit-code-from tests --attach tests 2>/dev/null
echo "exit $?"
docker compose -f compose.test.yaml down -v 2>/dev/null
```

```text
Attaching to tests-1
tests-1  |  four
tests-1  | ------
tests-1  |     4
tests-1  | (1 row)
tests-1  |

tests-1 exited with code 0
exit 0
```

`tmpfs` і вимкнений `fsync` роблять базу швидкою і свідомо ненадійною — для тестів саме те.

**Testcontainers** — бібліотека, що піднімає контейнер із самого тесту:

```js
import { PostgreSqlContainer } from '@testcontainers/postgresql';

const container = await new PostgreSqlContainer('postgres:18-alpine').start();
const pool = new Pool({ connectionString: container.getConnectionUri() });

afterAll(async () => {
  await pool.end();
  await container.stop();
});
```

Порт — випадковий, тож паралельні запуски не заважають. Контейнери прибирає допоміжний `ryuk`, навіть якщо тести впали. Прискорення: один контейнер на весь запуск і транзакція з відкатом на кожен тест.

## 7. Конвеєр CI

```text
lint → збирання образу → тести в образі → сканування → push за sha → розгортання на stage → перевірка → той самий дайджест у prod
```

```yaml
name: ci
on: [pull_request]

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v6
      - run: docker compose config --quiet
      - run: docker build --check api
      - run: docker compose -f compose.yaml up -d --build --wait --wait-timeout 90
      - run: curl --fail http://localhost:3000/health
      - run: docker compose run --rm -T api npm test
      - if: failure()
        run: docker compose logs --no-color > compose.log
      - if: always()
        run: docker compose down -v
```

- Збережений журнал у разі падіння — найкорисніший крок.
- Тестують той образ, який розгортатимуть, а не код поруч.
- Кеш: `cache-from`/`cache-to` ([[08 Кеш збирання і BuildKit]]).
- `services:` у GitHub Actions — ще один спосіб підняти базу поруч із тестами.

### Збирання всередині контейнера

Якщо сам CI працює в контейнері, є три шляхи: під'єднати `docker.sock` (збирання володіє машиною), Docker-in-Docker (`docker:dind` із `--privileged`) або збирачі без демона: rootless BuildKit, Buildah. Kaniko, популярний раніше, більше не розвивається в Google.

## 8. Docker для інструментів

Замість встановлення рідкісних програм:

```text
docker run --rm -v "$PWD":/w -w /w -u "$(id -u):$(id -g)" node:24-alpine npm create vite@latest app
docker run --rm -i hadolint/hadolint < Dockerfile
docker run --rm -v "$PWD":/w -w /w mvdan/shfmt -d .
docker run --rm -it --network shop_default postgres:18-alpine psql -h db -U app
```

`-u "$(id -u):$(id -g)"` потрібен на Linux, інакше файли належатимуть root.

## Передбачте

**1.** `compose.override.yaml` закомітили, на сервері виконали `docker compose up -d`. Що працює?

*Міркування:* надбудова читається сама: на сервері запуститься режим розробки. Потрібен `-f compose.yaml`.

**2.** У `package.json` додали бібліотеку, код змонтовано, контейнер працює. Чи знайдеться модуль?

*Міркування:* `node_modules` у контейнері зі старого образу. Ні; `up -d --build`, а якщо модулі в анонімному томі — ще й `--renew-anon-volumes` (`-V`).

**3.** Два запуски тестів у CI на одній машині з фіксованим портом 5432. Що буде?

*Міркування:* конфлікт порту. Не публікувати порт, а запускати тести в тій самій мережі, або брати випадковий.

## Типові помилки

| Помилка | Чому так думають | Як насправді |
|---|---|---|
| окремий `Dockerfile.dev`, що живе своїм життям | «інші потреби» | розходяться; краще `--target` |
| `.:/app` без захисту `node_modules` | «увесь код» | модулі образу сховано |
| тести на SQLite, продакшн на PostgreSQL | швидше | інші типи, блокування, SQL |
| спільна база для всіх розробників | «одна на всіх» | заважають одне одному |
| `sleep 10` у CI замість `--wait` | «вистачить» | то забагато, то замало |

## Коротко

- Мінімум: залежності в Compose, код — де зручно.
- Один Dockerfile з цілями `dev` і `prod`.
- Тести — на справжній базі з `tmpfs` або Testcontainers.
- У CI: `--wait`, журнал у разі помилки, `down -v` завжди.
- Розгортати той самий образ, який тестували.

## Задачі для закріплення

**Рівень 1. Обрати**

1. Команда з трьох, macOS, Next.js + PostgreSQL. Яка схема?
2. Новачок має почати за 10 хвилин на будь-якій ОС. Що допоможе?
3. Де тримати `node_modules`, коли код монтується?
4. Як вимкнути `compose.override.yaml` на сервері?
5. Чим Testcontainers зручніший за Compose для тестів?

**Рівень 2. Діагноз**

6. SQL-файл в `initdb.d` змінили, таблиця стара.
7. Vite в контейнері: сторінка відкривається, зміни не з'являються без оновлення.
8. На Linux після `docker run … npm install` теку не видалити без `sudo`.
9. Тести проходять локально, у CI `ECONNREFUSED` через раз.
10. Збирання в CI щоразу 8 хвилин, хоча змінюється один файл.

**Рівень 3. Зробити**

11. `compose.yaml` лише із залежностями: PostgreSQL, Redis, Mailpit; порти — на `127.0.0.1`.
12. Сценарій `npm run db:reset`, який за секунди дає чисту базу з початковими даними.
13. Завдання CI, що публікує образ лише з `main` і лише після тестів.
14. Налагоджувач VS Code для Node.js у контейнері.
15. Тимчасове середовище для кожного запиту на злиття. Опишіть складові.

## Відповіді

**1.** Залежності в Compose, код на хості.

**2.** Dev Container або все в Compose з однією командою в README.

**3.** В образі, а поверх монтування — том на `/app/node_modules`; або монтувати лише `src`.

**4.** `docker compose -f compose.yaml up -d` або `COMPOSE_FILE=compose.yaml`.

**5.** Життям контейнера керує сам тест, порти випадкові, прибирання автоматичне.

**6.** Скрипти виконуються лише для порожньої теки: `down -v`.

**7.** HMR не під'єднується (порт) або події файлів не доходять: опитування чи `compose watch`.

**8.** Файли належать root: `-u "$(id -u):$(id -g)"`.

**9.** База не встигла стартувати: `--wait` або `service_healthy`.

**10.** Немає зовнішнього кешу: `cache-from/to` з `mode=max`, порядок `COPY`.

**11.**

```yaml
services:
  db:
    image: postgres:18-alpine
    environment: { POSTGRES_PASSWORD: dev }
    ports: ["127.0.0.1:5432:5432"]
    volumes: ["db:/var/lib/postgresql"]
  cache:
    image: redis:8-alpine
    ports: ["127.0.0.1:6379:6379"]
  mail:
    image: axllent/mailpit
    ports: ["127.0.0.1:1025:1025", "127.0.0.1:8025:8025"]
volumes:
  db:
```

**12.** `"db:reset": "docker compose rm -sfv db && docker volume rm -f shop_db && docker compose up -d --wait db && npm run migrate && npm run seed"`.

**13.** `needs: test` і `if: github.ref == 'refs/heads/main'` для завдання з `docker/build-push-action`.

**14.** `command: node --inspect=0.0.0.0:9229 …`, `ports: ["127.0.0.1:9229:9229"]`, у `launch.json` — `"request": "attach"`, `"localRoot": "${workspaceFolder}/api"`, `"remoteRoot": "/app"`.

**15.** Образ `pr-42`; проєкт Compose `-p pr-42` на спільному сервері; Traefik з правилом `Host(pr-42.example.com)`; окрема база з початковими даними; видалення після закриття запиту; обмеження кількості й ресурсів.
