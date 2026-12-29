# Практикум з Docker

Дванадцять зламаних ситуацій і три проєкти. На технічній співбесіді часто дають саме таке: ось контейнер, він не працює, знайдіть причину. Створіть кожну поломку в себе, спробуйте полагодити, і лише потім читайте розбір.

Пов'язані нотатки: [[19 Журнали, перевірки стану і налагодження]], [[27 Співбесіда з Docker]], [[24 Docker у продакшні]], [[Docker — зміст]].

---

## Метод

1. **Що саме не так**: точний текст, код, коли почалося.
2. **Де межа**: контейнер не створено, не стартував, стартував і впав, працює й не відповідає?
3. **Одна гіпотеза — одна перевірка**.
4. **Виправити причину** й подумати, що запобігло б повторенню.

```text
docker ps -a → docker logs → docker inspect → docker exec / --entrypoint sh → мережа → ресурси
```

### Кілька способів шукати

Візьмемо «сайт не відкривається».

1. **Зсередини назовні**: чи відповідає процес сам собі, чи відповідає в мережі, чи відповідає порт хоста, чи відповідає домен.
2. **Ділення навпіл**: перевірити середину шляху й відкинути половину причин.
3. **Що змінилося**: порівняти з останнім робочим станом: тег, конфіг, змінні.

**Урок:** третій найшвидший, коли раніше працювало; перший — коли не працювало ніколи.

## Поломка 1. Порт опубліковано, відповіді немає

```bash
docker run -d --name p1 -p 8081:3000 node:24-alpine node -e "require('http').createServer((q,r)=>r.end('ok\n')).listen(3000,'127.0.0.1')" >/dev/null
sleep 1; curl -sS -m 3 localhost:8081 || true
docker ps --filter name=p1 --format '{{.Status}} {{.Ports}}'
```

```text
curl: (56) Recv failure: Connection reset by peer
Up 1 second 0.0.0.0:8081->3000/tcp, [::]:8081->3000/tcp
```

**Розбір.** Зсередини назовні:

```bash
docker exec p1 wget -qO- http://127.0.0.1:3000
docker exec p1 netstat -tln | tail -1
```

```text
ok
tcp        0      0 127.0.0.1:3000          0.0.0.0:*               LISTEN
```

Процес слухає лише власний loopback, а Docker приносить з'єднання на інтерфейс `eth0`. Виправлення: слухати `0.0.0.0`.

## Поломка 2. Контейнер живе секунду

```bash
docker run -d --name p2 nginx:alpine sh -c 'nginx' >/dev/null
sleep 2; docker ps -a --filter name=p2 --format '{{.Status}}'; docker logs p2 2>&1 | grep -c error || true
```

```text
Exited (0) 1 second ago
0
```

**Розбір.** Помилок немає, код 0. `nginx` пішов у фон, оболонка — PID 1 — закінчила роботу, а разом із нею й контейнер. Виправлення: `nginx -g 'daemon off;'`, тобто типова команда образу.

## Поломка 3. Змінили сторінку, а вона стара

```bash
mkdir -p site && echo old > site/index.html
printf 'FROM nginx:alpine\nCOPY index.html /usr/share/nginx/html/\n' > site/Dockerfile
printf 'services:\n  web:\n    build: site\n    ports: ["8083:80"]\n' > compose.yaml
docker compose up -d >/dev/null 2>&1; sleep 1
echo new > site/index.html
docker compose restart >/dev/null 2>&1; sleep 1; curl -s localhost:8083
docker compose up -d >/dev/null 2>&1; sleep 1; curl -s localhost:8083
docker compose up -d --build >/dev/null 2>&1; sleep 1; curl -s localhost:8083
docker compose down >/dev/null 2>&1
```

```text
old
old
new
```

**Розбір.** Файл скопійовано в образ під час збирання. `restart` запускає той самий контейнер, `up` бачить незмінний опис. Лише `--build` створює новий образ.

## Поломка 4. База «не приймає» новий пароль

```bash
docker run -d --name p4 -e POSTGRES_PASSWORD=first -v p4data:/var/lib/postgresql postgres:18-alpine >/dev/null
until docker exec p4 pg_isready -q -h localhost; do sleep 0.5; done
docker rm -f p4 >/dev/null
docker run -d --name p4 -e POSTGRES_PASSWORD=second -v p4data:/var/lib/postgresql postgres:18-alpine >/dev/null
until docker exec p4 pg_isready -q -h localhost; do sleep 0.5; done
IP=$(docker inspect p4 -f '{{.NetworkSettings.Networks.bridge.IPAddress}}')
for p in second first; do docker run --rm -e PGPASSWORD=$p postgres:18-alpine psql -h $IP -U postgres -Atc "select 'connected with $p'" 2>&1 | grep -oE 'connected with .*|password authentication failed.*'; done
```

```text
password authentication failed for user "postgres"
connected with first
```

**Розбір.** `POSTGRES_PASSWORD` діє лише під час ініціалізації порожнього тому. Дані старі — пароль старий. Виправлення: `ALTER USER postgres PASSWORD 'second'` або, у розробці, `down -v`.

## Поломка 5. Код 137

```bash
docker run --name p5 -m 64m node:24-alpine node -e "const a=[];for(;;)a.push(Buffer.alloc(8e6,1))" || echo "exit $?"
docker inspect p5 -f 'oom={{.State.OOMKilled}} limit={{.HostConfig.Memory}}'
```

```text
exit 137
oom=true limit=67108864
```

**Розбір.** `OOMKilled=true`: перевищено ліміт пам'яті. Якби було `false`, шукали б того, хто надіслав SIGKILL: `docker stop` після тайм-ауту чи `docker kill`. Виправлення: спершу з'ясувати, витік це чи справжня потреба, і лише потім піднімати ліміт.

## Поломка 6. Сервіс не знаходить базу

```bash
docker run -d --name p6db redis:8-alpine >/dev/null
docker run --rm redis:8-alpine redis-cli -h p6db ping 2>&1 || true
docker network create p6net >/dev/null && docker network connect p6net p6db
docker run --rm --network p6net redis:8-alpine redis-cli -h p6db ping
```

```text
Could not connect to Redis at p6db:6379: Name does not resolve
PONG
```

**Розбір.** Типова мережа `bridge` не має DNS за назвами. Виправлення — власна мережа; Compose створює її сам.

## Поломка 7. Зупинка триває 10 секунд

```bash
printf 'FROM python:3.14-slim\nCMD ["python", "-m", "http.server", "8000"]\n' | docker build -q -t p7 - >/dev/null
docker run -d --name p7 p7 >/dev/null; sleep 1
s=$(date +%s); docker stop p7 >/dev/null; echo "$(( $(date +%s)-s )) s, exit $(docker inspect p7 -f '{{.State.ExitCode}}')"
docker run -d --init --name p7i p7 >/dev/null; sleep 1
s=$(date +%s); docker stop p7i >/dev/null; echo "$(( $(date +%s)-s )) s, exit $(docker inspect p7i -f '{{.State.ExitCode}}')"
```

```text
10 s, exit 137
0 s, exit 143
```

**Розбір.** Форма масиву правильна, але Python — PID 1 без обробника SIGTERM, а ядро не застосовує до PID 1 типової дії. З `--init` Python стає звичайним процесом, і сигнал його завершує. Повноцінне рішення — обробник у коді.

## Поломка 8. `no such file or directory`, а файл є

```bash
mkdir -p p8 && printf '#!/bin/sh\r\necho started\r\n' > p8/start.sh && chmod +x p8/start.sh
printf 'FROM alpine\nCOPY start.sh /start.sh\nCMD ["/start.sh"]\n' > p8/Dockerfile
docker build -q -t p8 p8 >/dev/null
docker run --rm p8 2>&1 | grep -oE 'exec .*' || true
docker run --rm p8 head -1 /start.sh | od -c | head -1
```

```text
exec /start.sh: no such file or directory
0000000   #   !   /   b   i   n   /   s   h  \r  \n
```

**Розбір.** У шебангу `#!/bin/sh\r`: ядро шукає інтерпретатор із символом повернення каретки в назві. Файл зберегли у Windows. Виправлення: LF і `*.sh text eol=lf` у `.gitattributes`. Таку саму помилку дає шебанг `#!/bin/bash` в Alpine: там немає bash.

## Поломка 9. `permission denied` у томі

```bash
docker run --rm -u 1000 -v p9:/data alpine sh -c 'echo x > /data/f' || true
printf 'FROM alpine\nRUN mkdir /data && chown 1000 /data\nUSER 1000\nCMD ["sh", "-c", "echo x > /data/f && ls -ln /data | tail -1"]\n' | docker build -q -t p9 - >/dev/null
docker run --rm -v p9new:/data p9
```

```text
sh: line 0: can't create /data/f: Permission denied
-rw-r--r--    1 1000     0                2 Dec 29 18:05 f
```

**Розбір.** Новий том успадковує власника теки з образу. В `alpine` теки `/data` немає, тож том належить root. Виправлення: створити теку з потрібним власником в образі. Для вже наявного тому — разовий `chown`.

## Поломка 10. Compose: залежність не готова

```yaml
name: race
services:
  db:
    image: postgres:18-alpine
    environment: { POSTGRES_PASSWORD: x }
  job:
    image: postgres:18-alpine
    environment: { PGPASSWORD: x }
    command: psql -h db -U postgres -Atc "select 'migrated'"
    depends_on: [db]
```

```bash
docker compose -f race/compose.yaml up -d >/dev/null 2>&1; sleep 4
docker compose -f race/compose.yaml logs --no-log-prefix job 2>&1 | grep -oE 'migrated|Connection refused' | head -1
docker compose -f race/compose.yaml down -v >/dev/null 2>&1
```

```text
Connection refused
```

**Розбір.** `depends_on` списком чекає запуску контейнера, а не готовності бази. Виправлення: `healthcheck` у бази й `condition: service_healthy`.

## Поломка 11. Образ величезний

```bash
mkdir -p p11 && dd if=/dev/zero of=p11/dump.bin bs=1M count=80 2>/dev/null && echo 'console.log(1)' > p11/a.js
printf 'FROM node:24-alpine\nWORKDIR /app\nCOPY . .\nRUN rm dump.bin\nCMD ["node", "a.js"]\n' > p11/Dockerfile
docker build -q -t p11 p11 >/dev/null
docker history p11 --format '{{.Size}}\t{{.CreatedBy}}' | head -4 | cut -c1-60
echo 'dump.bin' > p11/.dockerignore; sed -i '/rm dump/d' p11/Dockerfile
docker build -q -t p11 p11 >/dev/null
docker history p11 --format '{{.Size}}\t{{.CreatedBy}}' | head -3 | cut -c1-60
```

```text
0B	CMD ["node" "a.js"]
8.19kB	RUN /bin/sh -c rm dump.bin # buildkit
83.9MB	COPY . . # buildkit
8.19kB	WORKDIR /app
0B	CMD ["node" "a.js"]
20.5kB	COPY . . # buildkit
8.19kB	WORKDIR /app
```

**Розбір.** Видалення в наступному шарі не зменшує попереднього. Файл не мав потрапити в контекст: `.dockerignore`.

## Поломка 12. Healthcheck червоний, застосунок живий

```bash
docker run -d --name p12 --health-cmd 'curl -f http://localhost/' --health-interval 1s --health-retries 2 nginx:alpine-slim >/dev/null
sleep 5; docker inspect p12 -f '{{.State.Health.Status}}: {{(index .State.Health.Log 0).Output}}'
```

```text
unhealthy: /bin/sh: curl: not found
```

**Розбір.** Перевірка виконується **всередині** контейнера, а в малому образі `curl` немає. Виправлення: інструмент, який є (`wget` з BusyBox), або сама програма.

## Проєкт А. Імперативно, потім декларативно

Підніміть nginx, що передає запити на два екземпляри `traefik/whoami`, і Redis з паролем.

1. Лише командами `docker`, без YAML. Запишіть усі.
2. Те саме в `compose.yaml`.
3. Додайте третій екземпляр обома способами. Порахуйте дії.
4. Видаліть один контейнер руками. Що відновить кожен підхід?
5. Перенесіть на іншу машину. Що саме ви копіюєте?

**Критерій:** ви можете за дві хвилини пояснити іншому, де закінчується опис і починається дія. Для звірки — [[16 Один застосунок двома способами]].

## Проєкт Б. Від сирого коду до продакшну

Візьміть власний невеликий застосунок.

- [ ] Dockerfile у два етапи, не root, точні версії
- [ ] `.dockerignore`
- [ ] зупинка за секунду й код 0 або 143
- [ ] `HEALTHCHECK`
- [ ] `compose.yaml` і `compose.override.yaml`
- [ ] секрет файлом
- [ ] `read_only`, `cap_drop`, ліміти
- [ ] CI: перевірка, тест, збирання, сканування, публікація
- [ ] скрипт розгортання з відкатом
- [ ] резервна копія й **перевірене** відновлення

## Проєкт В. Навчальна аварія

Попросіть товариша (або себе вчорашнього) зламати щось одне у робочому `compose.yaml`: порт, мережу, назву змінної, власника тому, ліміт, healthcheck. Засікайте час до причини, а не до виправлення. Після десяти разів перегляньте список: які перевірки ви робите запізно?

## Типові помилки

| Помилка | Чому так роблять | Як краще |
|---|---|---|
| `docker system prune -a --volumes`, «щоб почати з чистого» | іноді допомагає | губить дані й докази |
| міняти три речі разом | швидше | невідомо, що допомогло |
| лагодити всередині через `exec` | видно результат | зникне з контейнером; виправляти образ |
| збільшити ліміт чи тайм-аут | симптом зник | причина лишилася |
| не читати журнал до кінця | багато тексту | перша помилка зазвичай найважливіша |

## Коротко

- Стан → журнал → `inspect` → усередину → мережа → ресурси.
- Код завершення звужує пошук за секунду.
- Половина поломок: не той шар, не та мережа, не той користувач, не той момент.

## Задачі для закріплення

**Рівень 1. Назвіть причину за симптомом**

1. `port is already allocated`
2. `Exited (127)`
3. `Exited (0)` одразу після старту
4. `pull access denied`
5. `unhealthy`, але сайт відкривається

**Рівень 2. Одна команда**

6. Показати змінні оточення контейнера.
7. Показати, який порт хоста отримав контейнер із `-p 3000`.
8. Запустити оболонку в образі, чий `ENTRYPOINT` падає.
9. Знайти контейнери, що під'єднали том `data`.
10. Показати останні події за 10 хвилин.

**Рівень 3. Розслідування**

11. Після перезавантаження сервера піднялися всі сервіси, крім одного. Три гіпотези й перевірки.
12. API у Compose раз на кілька хвилин віддає 502 через nginx, відтоді як його масштабували й перестворили. Чому?
13. Щоночі о 3:00 контейнер перезапускається з кодом 137.
14. Локально `docker compose up` працює, у колеги — `variable is not set`.
15. Диск росте на 2 ГБ на добу, образи й томи не змінюються.

## Відповіді

**1.** Порт хоста зайнято іншим контейнером або програмою.

**2.** Команду не знайдено: друкарська помилка або її немає в образі.

**3.** Головний процес закінчився чи пішов у фон.

**4.** Неправильна назва або приватний образ без входу.

**5.** Немає інструмента перевірки в образі, хибна адреса чи порт, `localhost` веде на IPv6.

**6.** `docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' web`.

**7.** `docker port web 3000`.

**8.** `docker run --rm -it --entrypoint sh image`.

**9.** `docker ps -a --filter volume=data`.

**10.** `docker events --since 10m --until 0m`.

**11.** Немає політики `restart` (`docker inspect -f '{{.HostConfig.RestartPolicy.Name}}'`); `unless-stopped` і зупинений руками до перезавантаження; `on-failure`, яка після перезапуску демона не діє; або падає, бо залежність піднялася пізніше (`docker logs`).

**12.** nginx визначив адреси під час старту й пам'ятає старі IP. Потрібні `resolver 127.0.0.11` зі змінною в `proxy_pass` або перезавантаження nginx після змін, або Traefik.

**13.** Нічне завдання (копія, звіт) з'їдає пам'ять: `OOMKilled`, графік пам'яті, розклад cron. Винести завдання в окремий контейнер із власним лімітом.

**14.** Немає `.env`: він не в Git. Додати `.env.example` і `${VAR:?пояснення}`, щоб помилка сама казала, що робити.

**15.** Журнали `json-file` без ротації або запис у шар контейнера: `docker ps -s`, розмір `*-json.log`. Увімкнути ротацію, винести дані в том.
