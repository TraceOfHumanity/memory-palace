# CMD, ENTRYPOINT і сигнали

`ENTRYPOINT` і `CMD` разом складають команду, яку контейнер виконає процесом номер 1. Правила їхнього поєднання прості, але запитання про них є майже на кожній співбесіді, а помилка в одних лапках робить застосунок глухим до зупинки.

Пов'язані нотатки: [[03 Життєвий цикл контейнера]], [[06 Dockerfile — інструкції]], [[12 Підоболонки, фонові задачі і сигнали]], [[24 Docker у продакшні]], [[Docker — зміст]].

---

## 1. Формула

```text
команда контейнера = ENTRYPOINT + (аргументи docker run, а якщо їх немає — CMD)
```

- **CMD** — типове значення, яке легко замінити.
- **ENTRYPOINT** — незмінна частина; замінюється лише прапорцем `--entrypoint`.

Чотири образи й один образ-програма показують усю логіку:

```bash
image() { mkdir -p "$1"; printf 'FROM alpine\n%b\n' "$2" > "$1/Dockerfile"; docker build -q -t "$1" "$1" >/dev/null; }
image only-cmd   'CMD ["echo", "from cmd"]'
image only-entry 'ENTRYPOINT ["echo", "from entry"]'
image both       'ENTRYPOINT ["echo", "entry:"]\nCMD ["default"]'
for i in only-cmd only-entry both; do
  echo "== $i"
  docker run --rm $i
  docker run --rm $i echo hi
done
docker run --rm --entrypoint date both -u +%Y
```

```text
== only-cmd
from cmd
hi
== only-entry
from entry
from entry echo hi
== both
entry: default
entry: echo hi
2026
```

| | без аргументів | з аргументами `echo hi` |
|---|---|---|
| лише `CMD` | виконати `CMD` | аргументи **замінили** всю команду |
| лише `ENTRYPOINT` | виконати його | аргументи **додалися** |
| обидва | `ENTRYPOINT` + `CMD` | `ENTRYPOINT` + аргументи |

## 2. Кілька способів запам'ятати

### Функція з типовим параметром

```js
const entrypoint = (args = ['default']) => run(['echo', 'entry:', ...args]);
```

`ENTRYPOINT` — тіло функції, `CMD` — типове значення параметра.

### Дієслово й додаток

`ENTRYPOINT` — «шукати», `CMD` — «що саме». Дієслово постійне, додаток змінюють.

### Програма чи оточення

Образ як **програма** (`curl`, `terraform`) — потрібен `ENTRYPOINT`. Образ як **оточення** (`node`, `ubuntu`), де запускають різне, — досить `CMD`.

### Ключовий приклад: образ ping трьома способами

Потрібно: `docker run pinger` перевіряє localhost, а `docker run pinger 1.1.1.1` — вказану адресу.

1. **Функція**: адреса — параметр із типовим значенням, отже, вона йде в `CMD`.
2. **Дієслово**: «пінгувати двічі» — у `ENTRYPOINT`.
3. **Програма**: образ робить одне, тож `ENTRYPOINT` доречний.

```bash
image pinger 'ENTRYPOINT ["ping", "-c", "1"]\nCMD ["127.0.0.1"]'
docker run --rm pinger | head -2
docker run --rm pinger localhost | head -1
```

```text
PING 127.0.0.1 (127.0.0.1): 56 data bytes
64 bytes from 127.0.0.1: seq=0 ttl=64 time=0.086 ms
PING localhost (::1): 56 data bytes
write /dev/stdout: broken pipe
```

**Урок:** якщо користувач образу має передавати лише аргументи — `ENTRYPOINT` + `CMD`. Якщо цілу команду — тільки `CMD`.

## 3. Масив проти рядка

```dockerfile
CMD ["node", "server.js"]
CMD node server.js
```

Другий рядок Docker перетворює на `["/bin/sh", "-c", "node server.js"]`. Наслідки:

```bash
image shell-form 'ENV NAME=world\nCMD ps -o pid,args; echo "hello $NAME"'
image exec-form  'ENV NAME=world\nCMD ["echo", "hello $NAME"]'
docker run --rm shell-form
docker run --rm exec-form
docker inspect shell-form exec-form --format '{{json .Config.Cmd}}'
```

```text
PID   COMMAND
    1 /bin/sh -c ps -o pid,args; echo "hello $NAME"
    7 ps -o pid,args
hello world
hello $NAME
["/bin/sh","-c","ps -o pid,args; echo \"hello $NAME\""]
["echo","hello $NAME"]
```

| | Масив (exec form) | Рядок (shell form) |
|---|---|---|
| PID 1 | сама програма | оболонка `sh` |
| Змінні `$NAME` | не розкриваються | розкриваються |
| `&&`, `\|`, `>` | ні | так |
| Сигнали | доходять до програми | застрягають в оболонці |
| Потрібна оболонка в образі | ні | так |

А ще: **`ENTRYPOINT` рядком ігнорує `CMD` і аргументи `docker run` повністю.**

```bash
image shell-entry 'ENTRYPOINT echo fixed\nCMD ["ignored"]'
docker run --rm shell-entry also-ignored
```

```text
fixed
```

Коли потрібна й змінна, і правильний PID 1, оболонку просять замінити себе програмою через `exec`:

```dockerfile
CMD ["sh", "-c", "exec node server.js --port \"$PORT\""]
```

## 4. Сигнали: повна історія

Той самий сервер у чотирьох варіантах. Він обробляє SIGTERM і друкує повідомлення.

```js
import { createServer } from 'node:http';

const server = createServer((req, res) => res.end('ok'));
server.listen(3000, () => console.log('ready, pid', process.pid));

process.on('SIGTERM', () => {
  console.log('SIGTERM received');
  server.close(() => {
    console.log('closed');
    process.exit(0);
  });
});
```

```bash
cat > srv/package.json <<'JSON'
{ "type": "module", "scripts": { "start": "node server.js" } }
JSON
cat > srv/start.sh <<'SH'
#!/bin/sh
echo "preparing"
node server.js
SH
sed 's/^node/exec node/' srv/start.sh > srv/start-exec.sh
chmod +x srv/*.sh
make_image() { printf 'FROM node:24-alpine\nWORKDIR /app\nCOPY . .\nCMD %s\n' "$2" > srv/Dockerfile; docker build -q -t "$1" srv >/dev/null; }
make_image sig-exec  '["node", "server.js"]'
make_image sig-script '["./start.sh"]'
make_image sig-script-exec '["./start-exec.sh"]'
make_image sig-npm   '["npm", "start"]'
for i in sig-exec sig-script sig-script-exec sig-npm; do
  docker run -d --name $i $i >/dev/null
done
sleep 3
for i in sig-exec sig-script sig-script-exec sig-npm; do
  s=$(date +%s%N); docker stop -t 4 $i >/dev/null; e=$(( ($(date +%s%N) - s) / 1000000 ))
  echo "$i: $(( e / 100 * 100 )) ms, code $(docker inspect -f '{{.State.ExitCode}}' $i), $(docker logs $i 2>&1 | grep -E 'SIGTERM|closed' | tr '\n' ' ')"
done
```

```text
sig-exec: 400 ms, code 0, SIGTERM received closed
sig-script: 4300 ms, code 137,
sig-script-exec: 100 ms, code 0, SIGTERM received closed
sig-npm: 200 ms, code 0, SIGTERM received closed
```

- **Масив** — сигнал дістався Node.js, сервер закрився сам.
- **Скрипт без `exec`** — PID 1 оболонка; вона сигнал не передала, через чотири секунди всіх убито: код 137.
- **Скрипт з `exec`** — оболонка замінила себе на Node.js, той став PID 1.
- **npm** — додатковий процес посередині. Чи передасть він сигнал і який поверне код, залежить від версії npm; до того ж він займає пам'ять. У продакшні запускають `node` напряму.

Рядкова форма `CMD node server.js` підступна: деякі оболонки (`bash`, `ash` в Alpine) для **єдиної простої команди** самі роблять `exec`, і все ніби працює. Варто додати `&&` чи `;` — і сигнали зникають. Покладатися на це не варто.

### Два обов'язки PID 1

1. **Обробляти сигнали**: типової дії для PID 1 немає (див. [[03 Життєвий цикл контейнера]]).
2. **Прибирати зомбі**: процеси, чиї батьки померли, переходять до PID 1, і він має викликати `wait`. Звичайний застосунок цього не робить.

```bash
docker run -d --name orphan alpine sh -c '(sleep 1 &) ; exec sleep 60' >/dev/null
docker run -d --name orphan-init --init alpine sh -c '(sleep 1 &) ; exec sleep 60' >/dev/null
sleep 2
for c in orphan orphan-init; do echo "== $c"; docker exec $c ps -o pid,stat,args; done
docker rm -f orphan orphan-init >/dev/null
```

```text
== orphan
PID   STAT COMMAND
    1 S    sleep 60
    8 Z    [sleep]
    9 R    ps -o pid,stat,args
== orphan-init
PID   STAT COMMAND
    1 S    /sbin/docker-init -- sh -c (sleep 1 &) ; exec sleep 60
    7 S    sleep 60
   10 R    ps -o pid,stat,args
```

У контейнері `orphan` лишився процес у стані `Z`: він завершився, але ніхто не забрав його код. Прапорець `--init` (у Compose — `init: true`) додає `tini`, який виконує обидва обов'язки. Потрібен, коли застосунок породжує дочірні процеси: headless-браузер, `ffmpeg`, скрипти.

## 5. Скрипт точки входу

Офіційні образи баз даних роблять підготовку скриптом, а тоді передають керування головній програмі:

```bash
#!/bin/sh
set -e

if [ "$1" = "serve" ]; then
  : "${DATABASE_URL:?DATABASE_URL is required}"
  echo "migrating"
fi

exec "$@"
```

```dockerfile
FROM alpine
COPY --chmod=755 entrypoint.sh /usr/local/bin/entrypoint.sh
COPY --chmod=755 serve /usr/local/bin/serve
ENTRYPOINT ["entrypoint.sh"]
CMD ["serve"]
```

```bash
printf '#!/bin/sh\necho "serving as pid $$"\n' > ep/serve
docker build -q -t ep ep >/dev/null
docker run --rm -e DATABASE_URL=postgres://db ep
docker run --rm ep echo "just a command"
docker run --rm ep
```

```text
migrating
serving as pid 1
just a command
/usr/local/bin/entrypoint.sh: line 5: DATABASE_URL: DATABASE_URL is required
```

Три частини, які варто пам'ятати:

- `set -e` — зупинитися на першій помилці;
- `"$@"` — `CMD` або аргументи `docker run`, без втрати пробілів;
- `exec` — головна програма стає PID 1.

Той самий принцип у postgres: перевіряє `POSTGRES_PASSWORD`, ініціалізує теку, виконує файли з `/docker-entrypoint-initdb.d`, а потім `exec postgres`.

```bash
docker inspect postgres:18-alpine --format '{{json .Config.Entrypoint}} {{json .Config.Cmd}} {{.Config.StopSignal}}'
docker run --rm postgres:18-alpine postgres --version
```

```text
["docker-entrypoint.sh"] ["postgres"] SIGINT
postgres (PostgreSQL) 18.7
```

Чи варто запускати міграції в точці входу? Зручно для однієї копії. Коли копій кілька, вони почнуть мігрувати одночасно. Надійніше — окремий крок розгортання ([[24 Docker у продакшні]]).

## 6. Успадкування

`CMD` і `ENTRYPOINT` успадковуються від базового образу. Дві несподіванки:

```bash
image base-both 'ENTRYPOINT ["echo", "base"]\nCMD ["base-cmd"]'
printf 'FROM base-both\nCMD ["child-cmd"]\n' > Dockerfile && docker build -q -t child1 . >/dev/null
printf 'FROM base-both\nENTRYPOINT ["echo", "child"]\n' > Dockerfile && docker build -q -t child2 . >/dev/null
docker run --rm child1
docker run --rm child2
```

```text
base child-cmd
child
```

- Новий `CMD` приєднався до чужого `ENTRYPOINT`. Тому образ на основі `nginx` чи `postgres` поводиться не так, як ви очікуєте, поки не глянути `docker inspect`.
- Новий `ENTRYPOINT` **скинув** успадкований `CMD`: старі аргументи навряд чи підходять новій програмі.

## 7. Те саме в Compose і Kubernetes

| Dockerfile | `docker run` | Compose | Kubernetes |
|---|---|---|---|
| `ENTRYPOINT` | `--entrypoint` | `entrypoint` | **`command`** |
| `CMD` | аргументи після образу | **`command`** | `args` |
| `STOPSIGNAL` | `--stop-signal` | `stop_signal` | `lifecycle.stopSignal` |
| — | `--init` | `init: true` | немає; `tini` у самому образі |
| — | `--stop-timeout` | `stop_grace_period` | `terminationGracePeriodSeconds` |

Пастка для співбесіди: `command` у Compose замінює `CMD`, а `command` у Kubernetes — `ENTRYPOINT`.

У Compose рядок `command: echo $NAME` ділиться на слова, але **оболонки немає**: потрібно `command: sh -c "echo $$NAME"`. Подвійний `$$` захищає від підстановки самим Compose.

## Передбачте

**1.** `ENTRYPOINT ["node"]`, `CMD ["app.js"]`. Що виконає `docker run img --version`?

*Міркування:* аргументи замінюють `CMD`: `node --version`.

**2.** `ENTRYPOINT ["entry.sh"]`, у скрипті останній рядок `node app.js`. Що з `docker stop`?

*Міркування:* немає `exec`, PID 1 — оболонка. Десять секунд і 137.

**3.** У Dockerfile два `CMD`. Який діє?

*Міркування:* кожен перезаписує поле config. Останній.

## Типові помилки

| Помилка | Чому так думають | Як насправді |
|---|---|---|
| `CMD ["echo", "$HOME"]` | змінні ж працюють | без оболонки ніхто їх не розкриє |
| `CMD npm start` у продакшні | так у документації | зайвий процес між Docker і Node.js |
| скрипт без `exec "$@"` | «і так запускається» | сигнали не доходять |
| `ENTRYPOINT` рядком | коротше | ігнорує `CMD` і аргументи |
| `docker run img sh` і подив | «хотів оболонку» | є `ENTRYPOINT`: потрібен `--entrypoint sh` |
| кілька програм через `&` у CMD | «одним контейнером» | падіння фонової ніхто не помітить |

## Коротко

- `ENTRYPOINT` — що запускати, `CMD` — типові аргументи.
- Масив — завжди; рядок — лише свідомо.
- PID 1 має обробляти SIGTERM і прибирати зомбі; допомагають `exec` і `--init`.
- У скрипті точки входу останній рядок — `exec "$@"`.

## Задачі для закріплення

**Рівень 1. Скласти команду**

1. `ENTRYPOINT ["a"]`, `CMD ["b", "c"]`. Що виконає `docker run img`? А `docker run img d`?
2. `CMD ["python", "app.py"]`. Що виконає `docker run img bash`?
3. `ENTRYPOINT ["a"]`, `CMD d e` (рядком). Яка вийде команда?
4. Як запустити оболонку в образі з `ENTRYPOINT ["myapp"]`?
5. Яка різниця між `command` у Compose і Kubernetes?

**Рівень 2. Пояснити**

6. Чому `CMD ["node", "server.js", "&&", "echo", "x"]` не друкує `x`?
7. Застосунок ловить SIGTERM локально, а в Docker — ні. Назвіть дві причини.
8. Навіщо `exec` у скрипті, якщо він і так останній?
9. Чому контейнер з headless Chrome поступово наповнюється процесами `<defunct>`?
10. Чому образ на основі `postgres` з `CMD ["node", "x.js"]` запускається, але дивно?

**Рівень 3. Написати**

11. Образ `jqx`, який працює як програма: `echo '{"a":1}' | docker run -i jqx .a`.
12. Скрипт точки входу, що чекає на порт бази до 30 секунд, а потім запускає команду.
13. Точку входу, яка читає секрет із файлу `DB_PASSWORD_FILE` у змінну `DB_PASSWORD`.
14. Перевірте командою, хто є PID 1 у працюючому контейнері `web`.
15. Обробник SIGTERM для Node.js, який закінчує запити, закриває базу й виходить примусово через 8 секунд.

## Відповіді

**1.** `a b c`; `a d`.

**2.** `bash`.

**3.** `a /bin/sh -c "d e"`: рядковий `CMD` перетворюється на масив із `sh -c` і дописується. Майже завжди помилка.

**4.** `docker run -it --entrypoint sh img`.

**5.** У Compose замінює `CMD`, у Kubernetes — `ENTRYPOINT`.

**6.** Масив не йде через оболонку: `&&`, `echo` і `x` стають аргументами `node`.

**7.** PID 1 — оболонка або npm, що не передає сигнал; або процес запущено дочірнім зі скрипта без `exec`.

**8.** Без нього оболонка лишається PID 1 і чекає на дочірній процес, не передаючи йому сигналів.

**9.** Дочірні процеси переходять до PID 1, який не викликає `wait`. Допоможе `--init`.

**10.** Успадкований `ENTRYPOINT ["docker-entrypoint.sh"]` отримує `node x.js` аргументами. Він закінчується `exec "$@"`, тож працює, але логіка postgres зайва.

**11.**

```bash
mkdir -p jqx && printf 'FROM alpine\nRUN apk add --no-cache jq\nENTRYPOINT ["jq"]\nCMD ["."]\n' > jqx/Dockerfile
docker build -q -t jqx jqx >/dev/null
echo '{"a":1}' | docker run --rm -i jqx .a
```

```text
1
```

**12.**

```bash
#!/bin/sh
set -e
i=0
until nc -z "$DB_HOST" "${DB_PORT:-5432}"; do
  i=$((i + 1))
  [ "$i" -ge 30 ] && { echo "database is not reachable" >&2; exit 1; }
  sleep 1
done
exec "$@"
```

**13.**

```bash
#!/bin/sh
set -e
if [ -n "$DB_PASSWORD_FILE" ]; then
  DB_PASSWORD=$(cat "$DB_PASSWORD_FILE")
  export DB_PASSWORD
fi
exec "$@"
```

**14.** `docker exec web cat /proc/1/cmdline | tr '\0' ' '` або `docker top web`.

**15.**

```js
const shutdown = (signal) => {
  console.log(`${signal}: shutting down`);
  setTimeout(() => process.exit(1), 8000).unref();
  server.close(async () => {
    await db.end();
    process.exit(0);
  });
  server.closeIdleConnections();
};

process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
```

Вісім секунд — менше за десять, які дає Docker, тож процес завершиться сам і встигне записати причину.
