# Docker Compose — поглиблено

Коли основ досить, постають інші запитання: як тримати один опис для розробки й продакшну, як не повторювати однакові блоки, як масштабувати сервіс, як вмикати зайве лише за потреби. Ця нотатка про злиття файлів, профілі, `extends` та `include`, масштабування, `watch` і повну конфігурацію сервісу.

Пов'язані нотатки: [[14 Docker Compose — основи]], [[13 YAML для Docker]], [[23 Docker у розробці і CI]], [[24 Docker у продакшні]], [[Docker — зміст]].

---

## 1. Кілька файлів: база і надбудови

Compose зливає кілька файлів по черзі. Без `-f` він читає `compose.yaml`, а якщо поруч є `compose.override.yaml` — додає його сам.

```yaml
services:
  api:
    image: node:24-alpine
    command: ["node", "-e", "setInterval(() => {}, 1000)"]
    environment:
      LOG_LEVEL: info
      REGION: eu
    ports:
      - "3000:3000"
```

```yaml
services:
  api:
    command: ["node", "--watch", "server.js"]
    environment:
      LOG_LEVEL: debug
    volumes:
      - ./src:/app/src
    ports:
      - "9229:9229"
```

```yaml
services:
  api:
    restart: unless-stopped
    environment:
      LOG_LEVEL: warn
    ports: !override
      - "80:3000"
```

```bash
cd m
summary() { jq -c '.services.api | {command, environment, ports: [.ports[].published], volumes: [.volumes[]?.target], restart}'; }
echo "dev:";  docker compose config --format json | summary
echo "prod:"; docker compose -f compose.yaml -f compose.prod.yaml config --format json | summary
cd ..
```

```text
dev:
{"command":["node","--watch","server.js"],"environment":{"LOG_LEVEL":"debug","REGION":"eu"},"ports":["3000","9229"],"volumes":["/app/src"],"restart":null}
prod:
{"command":["node","-e","setInterval(() => {}, 1000)"],"environment":{"LOG_LEVEL":"warn","REGION":"eu"},"ports":["80"],"volumes":[],"restart":"unless-stopped"}
```

| Що | Як зливається |
|---|---|
| прості значення (`image`, `restart`) | пізніше замінює |
| `command`, `entrypoint`, `healthcheck.test` | замінюється повністю |
| словники (`environment`, `labels`) | за ключами |
| списки (`ports`, `expose`, `dns`) | **додаються** |
| `volumes`, `devices` | за шляхом у контейнері |

Списки портів додаються, тому порт із базового файлу просто так не прибрати. Для цього є теги `!override` (замінити) і `!reset` (прибрати поле).

Порядок `-f` важливий: наступний перекриває попередній. Замість довгої команди — змінна `COMPOSE_FILE=compose.yaml:compose.prod.yaml` у `.env`.

## 2. Кілька способів думати про варіанти

### Object.assign

`{ ...base, ...prod }`, але з глибоким злиттям словників і дописуванням списків.

### Калька

Базовий креслярський аркуш і прозорі накладки: електрика, меблі. Кладуть потрібні.

### Успадкування й склад

`extends` — успадкування одного сервісу, `include` — під'єднання цілого модуля, `profiles` — прапорець «увімкнути».

### Ключовий приклад: сервіс налагодження трьома способами

Потрібен `debug` лише інколи.

1. **Накладка**: окремий файл `compose.debug.yaml`, під'єднуємо через `-f`.
2. **Профіль**: у тому самому файлі з `profiles: [debug]`.
3. **`run`**: `docker compose run --rm debug`.

```yaml
services:
  web:
    image: nginx:alpine
  debug:
    image: alpine
    command: sleep 300
    profiles: [debug]
  seed:
    image: alpine
    command: echo "seeding"
    profiles: [tools]
```

```bash
cd p
docker compose up -d 2>/dev/null;                 docker compose ps --format '{{.Service}}'
echo "-- with profile"
docker compose --profile debug up -d 2>/dev/null; docker compose ps --format '{{.Service}}'
echo "-- plain down leaves"
docker compose down 2>/dev/null; docker ps --format '{{.Names}}'
echo "-- one-off"
docker compose run --rm seed 2>/dev/null
docker compose --profile '*' down 2>/dev/null
cd ..
```

```text
web
-- with profile
debug
web
-- plain down leaves
p-debug-1
-- one-off
seeding
```

**Урок:** оточення (dev/prod) розділяють файлами, необов'язкові інструменти — профілями. Сервіс без профілю запускається завжди; названий прямо в команді — теж, навіть із профілем.

`docker compose down` без `--profile` не чіпає сервісів вимкнених профілів. Звідси «звідки взявся цей контейнер».

## 3. Без повторів: x-, extends, include

**Якорі** — в межах одного файлу ([[13 YAML для Docker]]).

**`extends`** бере опис сервісу, зокрема з іншого файлу:

```yaml
services:
  node-base:
    image: node:24-alpine
    restart: unless-stopped
    environment:
      NODE_ENV: production
```

```yaml
include:
  - monitoring/compose.yaml

services:
  api:
    extends:
      file: common.yaml
      service: node-base
    command: ["node", "-e", "console.log(process.env.NODE_ENV)"]
```

```yaml
services:
  metrics:
    image: redis:8-alpine
    volumes:
      - ./conf:/conf
```

```bash
cd e
docker compose config --format json | jq -c '.services | map_values({image, restart, volumes: [.volumes[]?.source]})' | sed "s#$PWD#.#g"
cd ..
```

```text
{"api":{"image":"node:24-alpine","restart":"unless-stopped","volumes":[]},"metrics":{"image":"redis:8-alpine","restart":null,"volumes":["./monitoring/conf"]}}
```

**`include`** під'єднує цілий файл з іншої теки. Відносні шляхи в ньому рахуються від **його** теки, тож модуль можна тримати в іншій команді. З `-f` було б навпаки: усі шляхи — від першого файлу.

## 4. Масштабування

```yaml
services:
  proxy:
    image: traefik:v3
    command:
      - --providers.docker=true
      - --providers.docker.exposedbydefault=false
      - --entrypoints.web.address=:80
    ports:
      - "8080:80"
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock:ro
  app:
    image: traefik/whoami
    deploy:
      replicas: 3
    labels:
      traefik.enable: "true"
      traefik.http.routers.app.rule: Host(`app.localhost`)
```

```bash
cd s
docker compose up -d 2>/dev/null
sleep 5
for i in 1 2 3 4 5 6; do curl -s -H 'Host: app.localhost' localhost:8080 | grep Hostname; done | sort | uniq -c
docker compose up -d --scale app=1 2>/dev/null
docker compose ps --format '{{.Name}}' | sort
docker compose down 2>/dev/null
cd ..
```

```text
      2 Hostname: 3ec4dff331c2
      2 Hostname: 66cb77ffc75e
      2 Hostname: a6eb15908503
s-app-1
s-proxy-1
```

Запити поділилися порівну. Traefik дізнається про копії з міток і подій Docker, тож конфіг не змінюється, коли копій стає більше.

Копіям не можна дати однаковий порт хоста: `ports: ["3000:3000"]` разом із `replicas: 3` впаде на другій. Або проксі, або діапазон `"3000-3002:3000"`.

Compose масштабує в межах **однієї** машини. Для багатьох — Swarm або Kubernetes.

Під'єднання `docker.sock` до проксі дає йому владу над усім Docker, навіть із `:ro` (це обмеження файлу, а не API). Для продакшну ставлять посередника, що пропускає лише читання.

## 5. Ресурси, перевірки, журнали

```yaml
services:
  api:
    image: my/api:1.4
    deploy:
      resources:
        limits:
          cpus: "1.0"
          memory: 512M
          pids: 200
        reservations:
          memory: 256M
    healthcheck:
      test: ["CMD", "node", "healthcheck.js"]
      interval: 10s
      timeout: 3s
      retries: 3
      start_period: 30s
      start_interval: 1s
    logging:
      driver: json-file
      options:
        max-size: "10m"
        max-file: "3"
    stop_grace_period: 30s
    init: true
```

- `deploy.resources.limits` діє і без Swarm. Коротка форма — `mem_limit`, `cpus`.
- `start_interval` перевіряє частіше під час старту: сервіс стає готовим за секунду, а не через цілий `interval`.
- Без `max-size` журнал росте, доки не закінчиться диск.

## 6. Мережі й псевдоніми

```yaml
services:
  proxy:
    image: nginx:alpine
    networks: [front]
  api:
    image: redis:8-alpine
    networks:
      front:
      back:
        aliases: [backend]
  db:
    image: redis:8-alpine
    networks: [back]

networks:
  front:
  back:
    internal: true
```

```bash
cd n
docker compose up -d 2>/dev/null
echo "db -> backend:"; docker compose exec db redis-cli -h backend ping
echo "proxy -> db:";   docker compose exec proxy nc -zv -w2 db 6379
docker compose down 2>/dev/null
cd ..
```

```text
db -> backend:
PONG
proxy -> db:
nc: bad address 'db'
```

Спільна мережа для кількох проєктів створюється окремо й оголошується зовнішньою:

```yaml
networks:
  proxy:
    external: true
    name: proxy
```

Compose її не створює й не видаляє. Так само `external: true` для томів захищає дані від `down -v`.

## 7. configs і secrets

```yaml
services:
  web:
    image: nginx:alpine
    configs:
      - source: site
        target: /etc/nginx/conf.d/default.conf

configs:
  site:
    content: |
      server {
        listen 80;
        return 200 "configured by ${COMPOSE_PROJECT_NAME}\n";
      }
```

```bash
cd c
docker compose up -d 2>/dev/null; sleep 1
docker compose exec web curl -s localhost
sed -i 's/configured by/updated in/' compose.yaml
docker compose up -d
docker compose exec web curl -s localhost
docker compose up -d --force-recreate 2>/dev/null; sleep 1
docker compose exec web curl -s localhost
docker compose down 2>/dev/null
cd ..
```

```text
configured by c
 Container c-web-1 Running
configured by c
updated in c
```

Конфіг можна записати прямо у файлі, і в ньому діє підстановка змінних. Але зміни його вмісту `up -d` не помічає так само, як і зміни файлу в bind mount: хеш рахується з опису сервісу. Потрібен `--force-recreate`. Про `secrets` — [[12 Конфігурація, змінні оточення і секрети]].

## 8. watch: синхронізація під час розробки

```yaml
services:
  api:
    build: .
    develop:
      watch:
        - action: sync
          path: ./src
          target: /app/src
        - action: sync+restart
          path: ./config
          target: /app/config
        - action: rebuild
          path: package.json
```

`docker compose watch` (або `up --watch`) стежить за файлами:

| Дія | Що робить | Коли |
|---|---|---|
| `sync` | копіює файл у контейнер | застосунок сам перечитує код |
| `sync+restart` | копіює й перезапускає | конфіги |
| `sync+exec` | копіює й виконує команду | `nginx -s reload` |
| `rebuild` | збирає образ і перестворює | залежності |

Проти bind mount: `node_modules` не змішуються, на macOS швидше, права файлів правильні. Файли з контейнера назад не потрапляють.

## 9. Хуки життєвого циклу

```yaml
services:
  app:
    image: my/app
    user: "10001"
    post_start:
      - command: chown -R 10001 /data
        user: root
    pre_stop:
      - command: ["./deregister.sh"]
```

`post_start` виконується після запуску контейнера, `pre_stop` — перед зупинкою через Compose. Падіння самого контейнера `pre_stop` не викликає, тож для важливого прибирання він ненадійний.

## 10. Підсумковий файл і публікація

```text
docker compose config                       злите й розгорнуте
docker compose config --services            список сервісів
docker compose config --images
docker compose config --environment         змінні для підстановки
docker compose config --no-interpolate      без підстановки
docker compose config --resolve-image-digests
```

Останній варіант замінює теги дайджестами. Такий файл — точний знімок того, що розгорнуто, і зручна основа для відкату.

## 11. Команди в CI і скриптах

```text
docker compose up -d --wait --wait-timeout 60
docker compose up --abort-on-container-exit --exit-code-from tests
docker compose run --rm -T api npm test
```

- `--wait` повертає помилку, якщо сервіс не став здоровим.
- `--exit-code-from tests` — код завершення контейнера тестів стає кодом команди.
- `-T` вимикає псевдотермінал, якого немає в CI.

```bash
mkdir -p ci && cd ci
cat > compose.yaml <<'YAML'
services:
  cache:
    image: redis:8-alpine
    healthcheck: { test: ["CMD", "redis-cli", "ping"], interval: 1s }
  tests:
    image: redis:8-alpine
    command: sh -c 'redis-cli -h cache ping && exit 3'
    depends_on:
      cache: { condition: service_healthy }
YAML
docker compose up --exit-code-from tests 2>&1 | grep -E 'tests-1' | tail -3
docker compose up --exit-code-from tests >/dev/null 2>&1; echo "exit code: $?"
docker compose down 2>/dev/null
cd ..
```

```text
tests-1 exited with code 3
 Container ci-tests-1 Stopped
exit code: 3
```

## Передбачте

**1.** У базовому файлі `ports: ["8080:80"]`, у продакшн-файлі `ports: ["80:80"]`. Які порти?

*Міркування:* списки додаються — обидва. Щоб лишився один, потрібен `!override`.

**2.** `compose.override.yaml` є, а запустили `docker compose -f compose.yaml up`. Чи врахується надбудова?

*Міркування:* явний `-f` вимикає автоматичне під'єднання. Ні.

**3.** Для сервісу з `profiles: [debug]` виконали `docker compose up -d debug`. Чи запуститься?

*Міркування:* названий прямо сервіс запускається незалежно від профілю. Так.

## Типові помилки

| Помилка | Чому так думають | Як насправді |
|---|---|---|
| копія всього файлу для продакшну | «простіше» | файли розходяться; потрібна надбудова |
| `replicas` і фіксований порт | «три копії» | конфлікт порту хоста |
| `compose.override.yaml` на сервері | потрапив з Git | увімкне режим розробки |
| відносні шляхи в другому `-f` | «від свого файлу» | від першого; окремо працює `include` |
| «`deploy` лише для Swarm» | так було раніше | `resources` і `replicas` діють |
| `docker.sock:ro` вважати безпечним | «лише читання» | через сокет доступний увесь API |

## Коротко

- `-f a -f b`: словники зливаються, списки додаються, прості значення замінюються.
- Файли — для оточень, профілі — для необов'язкового, `include` — для модулів.
- Кілька копій — через проксі, без фіксованого порту.
- `docker compose config` показує, що вийшло насправді.
- У CI: `--wait`, `--exit-code-from`, `-T`.

## Задачі для закріплення

**Рівень 1. Поняття**

1. Коли `compose.override.yaml` читається сам?
2. Чим `extends` відрізняється від `include`?
3. Що зробить `!reset`?
4. Навіщо `external: true` у тому?
5. Чим `sync` відрізняється від `rebuild`?

**Рівень 2. Передбачення**

6. База: `environment: {A: 1, B: 2}`; надбудова: `environment: {B: 3}`. Результат?
7. База: `command: npm start`; надбудова: `command: npm run dev`. Результат?
8. `docker compose --profile debug up -d`, потім `docker compose down`. Що лишилося?
9. `deploy.replicas: 3` і `container_name: api`. Що буде?
10. Дві команди `docker compose -f a.yaml up -d` і `docker compose -f b.yaml up -d` в одній теці, сервіси різні. Що побачите?

**Рівень 3. Написати**

11. Надбудова для розробки: код монтується, порт налагодження 9229, база доступна з хоста на 5433.
12. Профіль `monitoring` з Prometheus і Grafana.
13. Файл, у якому `api` масштабується до 4 копій за nginx без Traefik.
14. Команда для CI: підняти залежності, дочекатися, виконати інтеграційні тести, прибрати навіть у разі помилки.
15. Два проєкти `shop` і `auth` мають бачити одне одного. Зробіть.

## Відповіді

**1.** Коли команду запущено без `-f` (і без `COMPOSE_FILE`), а файл лежить поруч.

**2.** `extends` копіює опис одного сервісу; `include` додає всі ресурси файлу з власними відносними шляхами.

**3.** Прибере поле, задане в попередньому файлі.

**4.** Compose не створює й не видаляє його: захист від `down -v`.

**5.** `sync` копіює файл у працюючий контейнер; `rebuild` збирає новий образ і замінює контейнер.

**6.** `A: 1, B: 3`.

**7.** `npm run dev`: команда замінюється.

**8.** Контейнер `debug`: профіль у `down` не вказано.

**9.** Помилка: ім'я має бути унікальним, більше однієї копії не створити.

**10.** Попередження про «сиріт»: назва проєкту однакова. Задати різні `-p` або `name`.

**11.**

```yaml
services:
  api:
    build: { target: dev }
    command: node --watch --inspect=0.0.0.0:9229 src/server.js
    volumes: ["./src:/app/src"]
    ports: ["127.0.0.1:9229:9229"]
  db:
    ports: ["127.0.0.1:5433:5432"]
```

**12.**

```yaml
services:
  prometheus:
    image: prom/prometheus
    profiles: [monitoring]
    volumes: ["./prometheus.yml:/etc/prometheus/prometheus.yml:ro"]
  grafana:
    image: grafana/grafana
    profiles: [monitoring]
    ports: ["127.0.0.1:3001:3000"]
```

**13.** nginx з `resolver 127.0.0.11 valid=5s; set $api http://api:3000; proxy_pass $api;`, у `api` — `deploy: { replicas: 4 }` без `ports`. DNS повертає адреси всіх копій.

**14.**

```bash
trap 'docker compose down -v' EXIT
docker compose up -d --wait db cache
docker compose run --rm -T api npm run test:integration
```

**15.** `docker network create shared`; в обох файлах — `networks: { shared: { external: true } }`, потрібні сервіси під'єднати до `shared` і `default`. Імена сервісів мають бути різними або мати псевдоніми.
