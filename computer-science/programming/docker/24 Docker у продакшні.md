# Docker у продакшні

На ноутбуці досить, щоб працювало. На сервері застосунок має пережити перезавантаження, оновитися без простою, дати себе відкотити й не заповнити диск. Тут — підготовка сервера, розгортання через Compose, оновлення без жодної втраченої відповіді, міграції, копії та межа, за якою потрібен оркестратор.

Пов'язані нотатки: [[16 Один застосунок двома способами]], [[19 Журнали, перевірки стану і налагодження]], [[20 Безпека контейнерів]], [[25 Docker Swarm]], [[26 Kubernetes після Docker]], [[11 Керування сервером — практичний сценарій]], [[Docker — зміст]].

---

## 1. Чи годиться Compose для продакшну

Так, якщо вистачає **одного сервера**. Це чесний вибір для більшості невеликих проєктів.

| | Compose на одному сервері | Оркестратор |
|---|---|---|
| Кількість машин | одна | багато |
| Падіння машини | простій до відновлення | контейнери переїдуть |
| Оновлення | коротка пауза або власний прийом | поступове, вбудоване |
| Автомасштабування | ні | так |
| Складність | година | тижні |
| Скільки коштує | одна людина інколи | хтось постійно |

## 2. Кілька способів думати про розгортання

### Заміна двигуна

Літак не можна вимкнути в польоті. Другий двигун запускають, переконуються, що працює, і лише тоді глушать перший.

### Перемикач стрілки

Розгорнути нове і спрямувати на нього трафік — дві різні дії. Відкат — перевести стрілку назад.

### Угода між старим і новим

Кілька секунд працюють дві версії водночас. Отже, схема бази, формат сесій і черг мають підходити обом.

### Ключовий приклад: оновити й нічого не втратити

Сервер, що відповідає 100 мс і стартує дві секунди. Підставимо постійне навантаження й порахуємо помилки за двох способів оновлення.

```js
const { createServer } = require('node:http');

const version = process.env.APP_VERSION;
let ready = false;
let stopping = false;
setTimeout(() => (ready = true), 2000);

const server = createServer((req, res) => {
  if (req.url === '/health') {
    res.statusCode = ready && !stopping ? 200 : 503;
    return res.end();
  }
  if (!ready) return res.writeHead(503).end();
  setTimeout(() => res.end(version), 100);
});
server.listen(3000);

process.once('SIGTERM', () => {
  stopping = true;
  setTimeout(() => server.close(() => process.exit(0)), 3000);
});
```

```dockerfile
FROM node:24-alpine
COPY server.js /server.js
ARG VERSION
ENV APP_VERSION=$VERSION
HEALTHCHECK --interval=1s --timeout=1s --retries=1 --start-period=10s --start-interval=500ms \
  CMD wget -qO- http://127.0.0.1:3000/health || exit 1
CMD ["node", "/server.js"]
```

```yaml
name: prod
services:
  proxy:
    image: traefik:v3
    command:
      - --providers.docker=true
      - --providers.docker.exposedbydefault=false
      - --entrypoints.web.address=:80
    ports: ["8080:80"]
    volumes: ["/var/run/docker.sock:/var/run/docker.sock:ro"]
  app:
    image: app:${TAG:-1}
    init: true
    stop_grace_period: 15s
    labels:
      traefik.enable: "true"
      traefik.http.routers.app.rule: PathPrefix(`/`)
      traefik.http.services.app.loadbalancer.server.port: "3000"
      traefik.http.services.app.loadbalancer.healthcheck.path: /health
      traefik.http.services.app.loadbalancer.healthcheck.interval: 1s
```

```bash
#!/usr/bin/env bash
end=$(( $(date +%s) + $1 ))
while [ "$(date +%s)" -lt "$end" ]; do
  curl -s -m 2 -o /dev/null -w '%{http_code}\n' localhost:8080 &
  sleep 0.05
done
wait
```

```bash
#!/usr/bin/env bash
set -euo pipefail
export TAG=$1
old=$(docker compose ps -q app)
docker compose up -d --no-deps --no-recreate --scale app=2 --wait app
sleep 3
docker stop $old >/dev/null
docker rm $old >/dev/null
docker compose up -d --no-deps --no-recreate --scale app=1 app
```

```bash
for v in 1 2 3; do docker build -q --build-arg VERSION=$v -t app:$v app >/dev/null; done
TAG=1 docker compose up -d --wait 2>/dev/null; sleep 2; curl -s localhost:8080; echo

echo "== plain up -d"
bash load.sh 12 > plain.txt & load=$!; sleep 1
TAG=2 docker compose up -d --wait app 2>/dev/null; wait $load
sort plain.txt | uniq -c

echo "== start new, wait, stop old"
bash load.sh 16 > roll.txt & load=$!; sleep 1
bash rollout.sh 3 2>/dev/null; wait $load
sort roll.txt | uniq -c
curl -s localhost:8080; echo
```

```text
1
== plain up -d
     60 200
    104 404
     21 503
== start new, wait, stop old
    282 200
3
```

1. **Двигун**: звичайний `up -d` спершу зупиняє старий контейнер, і до готовності нового відповідати нікому. Другий спосіб тримає обидва.
2. **Стрілка**: Traefik дізнається про нову копію сам і шле трафік лише здоровим.
3. **Угода**: кілька секунд відповідали версії 2 і 3 разом.

**Урок:** без простою — це чотири умови разом: проксі попереду, перевірка готовності, запуск нового **до** зупинки старого й охайне завершення: після SIGTERM застосунок спершу каже «не готовий», ще кілька секунд обслуговує запити, і лише потім закривається.

## 3. Підготовка сервера

1. Оновлена система, вхід лише за ключем SSH, фаєрвол: 22, 80, 443.
2. Docker Engine з офіційного репозиторію, а не з пакета дистрибутива; `systemctl enable docker`.
3. `/etc/docker/daemon.json`:

```json
{
  "log-driver": "local",
  "log-opts": { "max-size": "20m", "max-file": "5" },
  "live-restore": true,
  "default-address-pools": [{ "base": "10.200.0.0/16", "size": 24 }]
}
```

4. Моніторинг диска, пам'яті, перезапусків і доступності ззовні.
5. Прибирання раз на тиждень: `docker image prune -af --filter until=240h`.
6. Резервні копії в інше місце.
7. Автоматичні оновлення безпеки ОС.

`live-restore` дає змогу оновити демон, не зупиняючи контейнерів.

## 4. Файл для продакшну

```yaml
name: shop

x-defaults: &defaults
  restart: unless-stopped
  init: true
  security_opt: ["no-new-privileges:true"]
  cap_drop: [ALL]

services:
  proxy:
    image: caddy:2
    restart: unless-stopped
    ports: ["80:80", "443:443", "443:443/udp"]
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy-data:/data
    networks: [front]

  api:
    <<: *defaults
    image: ghcr.io/org/api:${TAG:?set TAG}
    read_only: true
    tmpfs: [/tmp]
    env_file: [api.env]
    secrets: [db_password]
    mem_limit: 512m
    stop_grace_period: 30s
    healthcheck:
      test: ["CMD", "node", "healthcheck.js"]
      interval: 10s
      start_period: 30s
      start_interval: 1s
    depends_on:
      db: { condition: service_healthy }
    networks: [front, back]

  db:
    image: postgres:18.1-alpine
    restart: unless-stopped
    environment:
      POSTGRES_PASSWORD_FILE: /run/secrets/db_password
    secrets: [db_password]
    volumes: ["db:/var/lib/postgresql"]
    shm_size: 256m
    stop_grace_period: 2m
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres -h localhost"]
      interval: 10s
    networks: [back]

networks:
  front:
  back: { internal: true }

volumes:
  db:
  caddy-data:

secrets:
  db_password: { file: ./secrets/db_password }
```

Чим він відрізняється від файлу для розробки: точні теги замість `build`, `restart`, ліміти, `healthcheck`, жодного порту бази назовні, секрети файлами, довгий час на зупинку бази. Caddy сам отримує сертифікати TLS.

## 5. Розгортання

```bash
#!/usr/bin/env bash
set -euo pipefail
tag=$1
previous=$(cat .deployed 2>/dev/null || true)
export TAG=$tag

docker compose pull api
docker compose run --rm api npm run migrate
if docker compose up -d --wait --wait-timeout 90; then
  echo "$tag" > .deployed
else
  docker compose logs --tail 50 api
  [ -n "$previous" ] && TAG=$previous docker compose up -d --wait
  exit 1
fi
```

Звідки запускати:

| Спосіб | Як | Зауваження |
|---|---|---|
| CI через SSH | `ssh server 'cd /srv/shop && ./deploy.sh sha-9f2c1ab'` | просто й зрозуміло |
| Docker context | `docker --context prod compose up -d` | файли конфігурації мають бути на сервері, якщо це bind mount |
| агент на сервері | Komodo, Dokploy, Coolify, Kamal | інтерфейс, менше власних скриптів |
| Watchtower | сам оновлює за тегом | немає перевірок і відкату; оригінальний проєкт більше не підтримується |

Сервер не збирає образів: він лише забирає готові.

## 6. Міграції бази

Стара й нова версії якийсь час працюють разом, тож зміна схеми має бути сумісною. Прийом «розширити — перенести — звузити»:

1. додати новий стовпець (старий код його не помічає);
2. випустити код, що пише в обидва, а читає з нового;
3. перенести старі дані;
4. випустити код лише з новим;
5. видалити старий стовпець.

Перейменування стовпця одним кроком ламає стару версію й унеможливлює відкат. Міграції запускають **окремою командою один раз**, а не в кожному контейнері на старті.

## 7. База в контейнері: так чи ні

За: одна команда, версія зафіксована, том окремо. Проти: копії, оновлення, моніторинг і відновлення — ваша робота. Контейнер базу не сповільнює, коли дані в томі.

Правило: для невеликого проєкту — можна, з щоденними перевіреними копіями в інше місце. Коли простій бази коштує грошей — керований сервіс (RDS, Cloud SQL, Neon).

Оновлення основної версії PostgreSQL заміною тегу **не працює**: формат файлів інший, контейнер відмовиться стартувати. Потрібен `pg_dump` / `pg_restore` або `pg_upgrade`.

## 8. Проксі й TLS

| Проксі | Чим зручний |
|---|---|
| Caddy | TLS автоматично, конфіг на два рядки |
| Traefik | маршрути з міток контейнерів, поява й зникнення копій |
| nginx | найпоширеніший, тонке налаштування |

Не забути: `X-Forwarded-For` і довіра до проксі в застосунку, довгі тайм-аути для WebSocket, обмеження розміру тіла запиту.

## 9. Резервні копії та аварія

- Що копіювати: дамп бази, томи з файлами, `compose.yaml` і конфіги (вони в Git), секрети (у сховищі паролів).
- Правило 3-2-1: три копії, два носії, одна поза сервером.
- Тренування: раз на місяць підняти все на чистій машині лише з копій. Час, який це зайняло, — ваш справжній RTO.

## 10. Коли час іти далі

- один сервер не витримує навантаження або його падіння неприйнятне;
- розгортань десятки на день, і команд кілька;
- потрібне автомасштабування.

Проміжні варіанти перед власним Kubernetes: керовані платформи (Cloud Run, Fly.io, ECS Fargate, Azure Container Apps), де віддають образ, а машинами керує хтось інший.

## Передбачте

**1.** `restart: always`, сервер перезавантажили, Docker не додано в автозапуск. Що працює?

*Міркування:* політику виконує демон. Немає демона — немає контейнерів. `systemctl enable docker`.

**2.** Під час `docker compose up -d` новий образ не завантажився. Чи впаде стара версія?

*Міркування:* завантаження відбувається до зупинки. Стара працює далі. Але якщо образ завантажився й падає на старті — старої вже немає.

**3.** Застосунок на SIGTERM одразу закриває сервер. Чи буде оновлення без втрат за схемою розділу 2?

*Міркування:* проксі ще мить вважає копію живою й шле запити в закритий порт. Частина отримає 502. Тому потрібна пауза зі станом «не готовий».

## Типові помилки

| Помилка | Чому так думають | Як насправді |
|---|---|---|
| `git pull && docker compose up --build` на сервері | просто | збирання навантажує сервер, образ не той, що тестували |
| `latest` у продакшні | свіже | немає до чого відкотитися |
| міграції в `CMD` за кількох копій | автоматично | одночасні запуски, блокування |
| копії на тому ж диску | «копія ж є» | зникне разом із диском |
| `docker system prune -a --volumes` у cron | чисто | одного дня видалить дані зупиненого сервісу |
| `postgres:17` → `postgres:18` | «оновлення» | база не стартує |

## Коротко

- Compose чесно працює на одному сервері.
- Без простою = проксі + готовність + новий раніше за старий + охайна зупинка.
- Точні теги, міграції окремо й сумісно, відкат однією командою.
- Копії поза сервером і перевірені.
- Обмежити журнали, прибирати образи, стежити за диском.

## Задачі для закріплення

**Рівень 1. Поняття**

1. Чотири умови оновлення без простою.
2. Навіщо `live-restore`?
3. Чому сервер не має збирати образів?
4. Що таке «розширити — перенести — звузити»?
5. Чому `stop_grace_period` для бази — хвилини?

**Рівень 2. Сценарії**

6. Нова версія пройшла healthcheck, але за хвилину помилки зросли в десять разів. Дії?
7. О третій ночі `no space left on device`. Перші чотири команди.
8. Після `docker compose down && up` сайт лежав 40 секунд. Чому й що натомість?
9. Перейменували стовпець, відкотили код — помилка. Чому?
10. Сервер згорів. Що потрібно, щоб підняти все за годину?

**Рівень 3. Спроєктувати**

11. Синьо-зелене розгортання з nginx: два проєкти Compose і перемикання.
12. Канаркове: 10 % трафіку на нову версію через Traefik.
13. Скрипт нічної копії бази в S3 зі сповіщенням про невдачу.
14. Мінімальний набір сповіщень для проєкту з одним сервером.
15. Замовник хоче «Kubernetes, бо так у всіх». Проєкт: один сервіс, 500 користувачів на день. Ваша відповідь.

## Відповіді

**1.** Проксі, перевірка готовності, новий контейнер стартує до зупинки старого, охайне завершення.

**2.** Перезапустити чи оновити демон, не зупиняючи контейнерів.

**3.** Навантаження, вихідний код і секрети збирання на сервері, образ відрізняється від протестованого.

**4.** Зміна схеми кількома сумісними кроками, щоб дві версії коду могли працювати одночасно.

**5.** Базі треба завершити транзакції й скинути дані на диск; SIGKILL означає відновлення з журналу.

**6.** Спершу відкотити на попередній тег, потім розбиратися: журнали, метрики, різниця версій. Додати в перевірку те, що зламалося.

**7.** `df -h`; `docker system df`; `du -sh /var/lib/docker/containers/*/*.log`; `docker builder prune -f`. Томи не чіпати.

**8.** `down` видалив усе, зокрема базу, й усе стартувало заново. Досить `up -d`: він замінює лише змінене.

**9.** Старий код шукає старий стовпець. Потрібна була сумісна зміна в кілька кроків.

**10.** Образи в реєстрі, `compose.yaml` і конфіги в Git, секрети у сховищі, свіжа копія бази поза сервером, записана й відрепетирувана інструкція, низький TTL у DNS.

**11.** `docker compose -p blue` і `-p green` в спільній зовнішній мережі, псевдоніми `app-blue`, `app-green`; перемикання — зміна `upstream` і `nginx -s reload`; стару версію зупиняють за годину.

**12.** Два сервіси Traefik і `weighted` розподіл 90/10 у файловому провайдері; порівнювати рівень помилок і час відповіді; збільшувати частку кроками.

**13.**

```bash
#!/usr/bin/env bash
set -euo pipefail
trap 'curl -fsS "$ALERT_URL" -d "backup failed"' ERR
name="shop-$(date +%F).dump"
docker compose exec -T db pg_dump -U postgres -Fc shop > "/tmp/$name"
test -s "/tmp/$name"
aws s3 cp "/tmp/$name" "s3://backups/shop/$name"
rm "/tmp/$name"
curl -fsS "$HEARTBEAT_URL" >/dev/null
```

Останній рядок — «пульс»: сповістять і тоді, коли скрипт узагалі не запустився.

**14.** Сайт недоступний ззовні; диск > 80 %; контейнер перезапускається; сертифікат спливає за 14 днів; немає свіжої копії; частка відповідей 5xx.

**15.** Compose на одному сервері з копіями й оновленням без простою покриє потребу за день роботи. Kubernetes додасть витрати на кластер, навчання й підтримку, а користі за такого навантаження не дасть. Образи однакові, тож перехід пізніше можливий.
