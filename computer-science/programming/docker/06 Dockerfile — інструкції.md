# Dockerfile — інструкції

Dockerfile — текстовий рецепт образу. Кожна інструкція бере попередній результат і додає до нього файли або налаштування. Тут розібрано всі інструкції: що робить кожна, чим схожі пари відрізняються одна від одної та які рішення відрізняють робочий Dockerfile від навчального.

Пов'язані нотатки: [[05 Образи, шари і теги]], [[07 CMD, ENTRYPOINT і сигнали]], [[08 Кеш збирання і BuildKit]], [[09 Багатоетапні збірки і малі образи]], [[22 Образи для Node.js, Python, Go і Java]], [[Docker — зміст]].

---

## 1. Перший повний приклад

Застосунок без залежностей, щоб уся увага була на Dockerfile:

```js
import { createServer } from 'node:http';

const port = Number(process.env.PORT ?? 3000);

const server = createServer((req, res) => {
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ path: req.url, env: process.env.NODE_ENV }));
});

server.listen(port, () => console.log(`listening on ${port}`));
process.on('SIGTERM', () => server.close(() => process.exit(0)));
```

```json
{ "name": "api", "version": "1.0.0", "type": "module", "scripts": { "start": "node server.js" } }
```

```dockerfile
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json ./
COPY server.js ./
USER node
EXPOSE 3000
CMD ["node", "server.js"]
```

```bash
docker build -t api:1 api 2>&1 | grep -E '^#[0-9]+ \[|naming'
docker run -d --name api -p 3000:3000 api:1 >/dev/null
sleep 1
curl -s localhost:3000/users; echo
docker exec api id
docker exec api pwd
```

```text
#1 [internal] load build definition from Dockerfile
#2 [internal] load metadata for docker.io/library/node:24-alpine
#3 [internal] load .dockerignore
#4 [internal] load build context
#5 [1/4] FROM docker.io/library/node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f
#6 [2/4] WORKDIR /app
#7 [3/4] COPY package.json ./
#8 [4/4] COPY server.js ./
#9 naming to docker.io/library/api:1 done
{"path":"/users","env":"production"}
uid=1000(node) gid=1000(node) groups=1000(node)
/app
```

Останній аргумент `docker build` — `api` — це **контекст**: тека, з якої `COPY` бере файли.

## 2. Кілька способів думати про Dockerfile

### Рецепт

Кроки виконуються згори вниз; страва готова в кінці. Кухар працює на чужій кухні: ваших файлів там немає, поки ви їх не передали (`COPY`).

### Ланцюжок функцій

`образ₂ = RUN(образ₁)`. Кожна інструкція приймає незмінний образ і повертає новий. Нічого з пам'яті між кроками не передається — лише файли й налаштування.

### Два часи

Час збирання (`RUN`, `COPY`, `ARG`) і час запуску (`CMD`, `ENTRYPOINT`, змінні з `-e`). Половина непорозумінь — плутанина між ними.

### Ключовий приклад: куди зникла тека і змінна

```dockerfile
FROM alpine
RUN cd /tmp
RUN pwd > /where
RUN export COLOR=red
RUN echo "color=$COLOR" > /color
WORKDIR /srv
ENV COLOR=blue
RUN pwd >> /where; echo "color=$COLOR" >> /color
CMD ["cat", "/where", "/color"]
```

```bash
docker build -q -t scope scope >/dev/null && docker run --rm scope
```

```text
/
/srv
color=
color=blue
```

1. **Рецепт**: кожен `RUN` починає новий кухар; «перейди в іншу кімнату» він забирає із собою.
2. **Функції**: між викликами передаються файли. Поточна тека процесу — не файл.
3. **Два часи**: `export` жив, поки жила оболонка того кроку.

**Урок:** стан, що має дожити до наступного кроку, записують інструкцією: теку — `WORKDIR`, змінну — `ENV`. Або роблять усе в одному `RUN` через `&&`.

## 3. Інструкції однією таблицею

| Інструкція | Що робить | Час |
|---|---|---|
| `FROM` | базовий образ, початок етапу | збирання |
| `ARG` | параметр збирання | збирання |
| `RUN` | виконати команду, зберегти змінені файли | збирання |
| `COPY` | скопіювати з контексту або іншого етапу | збирання |
| `ADD` | як `COPY`, плюс URL, Git і розпакування архівів | збирання |
| `WORKDIR` | робоча тека, створює її | обидва |
| `ENV` | змінна оточення | обидва |
| `USER` | від чийого імені працювати далі | обидва |
| `SHELL` | оболонка для рядкової форми | обидва |
| `EXPOSE` | документує порт | запуск |
| `VOLUME` | оголосити точку для даних | запуск |
| `ENTRYPOINT` | незмінна частина команди | запуск |
| `CMD` | типова команда або аргументи | запуск |
| `HEALTHCHECK` | як перевірити, що сервіс живий | запуск |
| `STOPSIGNAL` | сигнал для `docker stop` | запуск |
| `LABEL` | метадані | — |
| `ONBUILD` | виконати, коли образ стане базовим | чуже збирання |

`MAINTAINER` застаріла; замість неї — `LABEL`.

## 4. FROM

```dockerfile
FROM node:24-alpine
FROM node:24-alpine AS build
FROM --platform=$BUILDPLATFORM golang:1.27 AS build
FROM scratch
```

Перша інструкція (перед нею може стояти лише `ARG`). Кілька `FROM` означають кілька етапів.

## 5. RUN

Дві форми:

```dockerfile
RUN apt-get update && apt-get install -y curl
RUN ["apt-get", "install", "-y", "curl"]
```

Перша — **рядкова** (*shell form*): виконується через `/bin/sh -c`, працюють змінні, `&&`, `|`. Друга — **масив** (*exec form*): програма запускається напряму.

Правильне встановлення пакетів у Debian:

```dockerfile
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl \
 && rm -rf /var/lib/apt/lists/*
```

- `update` і `install` — в одному `RUN`. Окремо `update` візьметься з кешу тижневої давнини, і `install` шукатиме зниклі версії;
- `--no-install-recommends` не тягне зайвого;
- списки пакетів видаляють у тому самому шарі.

В Alpine простіше: `RUN apk add --no-cache curl`.

Довгі скрипти зручно писати heredoc:

```dockerfile
FROM alpine
RUN <<EOF
set -e
adduser -D -u 10001 app
mkdir /data
chown app:app /data
EOF
COPY <<EOF /etc/motd
welcome
EOF
CMD ["sh", "-c", "cat /etc/motd; ls -ld /data"]
```

```bash
docker build -q -t here here >/dev/null && docker run --rm here
```

```text
welcome
drwxr-xr-x    2 app      app           4096 Dec 29 18:01 /data
```

Без `set -e` помилка в середині heredoc лишиться непоміченою: код завершення визначає остання команда.

Те саме з конвеєрами: у `RUN wget -O - https://… | sh` помилку `wget` проковтне `sh`. Рятує `SHELL ["/bin/bash", "-o", "pipefail", "-c"]`.

## 6. COPY і ADD

```dockerfile
COPY package.json package-lock.json ./
COPY src/ ./src/
COPY --chown=node:node . .
COPY --chmod=755 entrypoint.sh /usr/local/bin/
COPY --from=build /app/dist ./dist
COPY --from=nginx:alpine /etc/nginx/nginx.conf /etc/nginx/
```

Правила, на яких спотикаються:

- джерело — лише всередині контексту; `COPY ../shared` не працює;
- копіюється **вміст** теки, а не сама тека;
- кілька джерел — призначення має закінчуватися на `/`;
- власник файлів — root, якщо не вказано `--chown`.

```bash
mkdir -p cp/src/inner && cd cp && echo 1 > src/a.txt && echo 2 > src/inner/b.txt
printf 'FROM alpine\nCOPY src /one\nCOPY src/ /two/src/\nCMD ["find", "/one", "/two", "-type", "f"]\n' > Dockerfile
docker build -q -t cp . >/dev/null && docker run --rm cp
cd ..
```

```text
/one/inner/b.txt
/one/a.txt
/two/src/inner/b.txt
/two/src/a.txt
```

| | `COPY` | `ADD` |
|---|---|---|
| Файли з контексту | так | так |
| Розпакувати локальний `.tar.gz` | ні | **автоматично** |
| Завантажити URL | ні | так, без розпакування |
| Клонувати Git | ні | так |
| Перевірити контрольну суму | ні | `--checksum=sha256:…` |

Правило: завжди `COPY`; `ADD` — коли свідомо потрібна одна з його особливих дій, найчастіше завантаження з перевіркою суми.

## 7. WORKDIR, USER, EXPOSE, VOLUME

**`WORKDIR /app`** створює теку, якщо її немає, і діє для всіх наступних `RUN`, `COPY`, `CMD` та для `docker exec`. Завжди абсолютний шлях.

Тека належить тому, хто був поточним користувачем **на момент** `WORKDIR`. Звичайний порядок «`WORKDIR`, потім `USER`» дає теку, куди застосунок не може писати:

```bash
mkdir -p own && printf 'FROM node:24-alpine\nWORKDIR /app\nUSER node\nCMD ["touch", "cache.json"]\n' > own/Dockerfile
docker build -q -t own own >/dev/null; docker run --rm own
printf 'FROM node:24-alpine\nWORKDIR /app\nRUN chown node:node .\nUSER node\nCMD ["sh", "-c", "touch cache.json && ls -l"]\n' > own/Dockerfile
docker build -q -t own own >/dev/null; docker run --rm own
```

```text
touch: cache.json: Permission denied
total 0
-rw-r--r--    1 node     node             0 Dec 29 18:01 cache.json
```

Часто це саме те, що треба: код застосунку не може змінити сам себе. Право на запис дають лише потрібній теці.

**`USER`** перемикає користувача для наступних кроків і запуску. Встановлення пакетів — до нього, запуск застосунку — після. Числовий вигляд `USER 10001:10001` кращий для Kubernetes: перевірка `runAsNonRoot` не вміє читати імена.

**`EXPOSE 3000` порт не відкриває.** Це документація й підказка для `-P`. Відкриває `-p`.

**`VOLUME /data`** створює анонімний том при кожному запуску без явного `-v`. У власних образах його краще не писати: анонімні томи накопичуються. Точку для даних краще описати в `compose.yaml`.

## 8. ENV і ARG

| | `ARG` | `ENV` |
|---|---|---|
| Видно під час збирання | так | так |
| Видно в контейнері | ні | так |
| Як змінити | `--build-arg` | `-e`, `environment` |
| Лишається в історії образу | значення видно в `docker history` | так |
| Для секретів | **ні** | **ні** |

```dockerfile
ARG BASE=24-alpine
FROM node:${BASE}
ARG BASE
ARG VERSION=dev
ENV APP_VERSION=${VERSION}
RUN echo "base=$BASE version=$VERSION" > /build
CMD ["sh", "-c", "cat /build; echo VERSION=$VERSION APP_VERSION=$APP_VERSION"]
```

```bash
docker build -q -t args --build-arg VERSION=1.4.2 args >/dev/null
docker run --rm args
docker run --rm -e APP_VERSION=override args
docker history args --format '{{.CreatedBy}}' | grep '^RUN |' | cut -c1-120
```

```text
base=24-alpine version=1.4.2
VERSION= APP_VERSION=1.4.2
base=24-alpine version=1.4.2
VERSION= APP_VERSION=override
RUN |2 BASE=24-alpine VERSION=1.4.2 /bin/sh …
```

Три спостереження:

1. `ARG` перед `FROM` діє лише для `FROM`; після нього `ARG BASE` оголошують знову.
2. `VERSION` у контейнері порожня, а `APP_VERSION`, яка скопіювала її значення, є.
3. Значення видно в історії: токен через `--build-arg` прочитає будь-хто.

## 9. HEALTHCHECK, STOPSIGNAL, LABEL, SHELL, ONBUILD

```dockerfile
HEALTHCHECK --interval=30s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -qO- http://localhost:3000/health || exit 1
STOPSIGNAL SIGQUIT
LABEL org.opencontainers.image.source="https://github.com/org/api" \
      org.opencontainers.image.version="1.4.2"
SHELL ["/bin/bash", "-euo", "pipefail", "-c"]
ONBUILD COPY . /app
```

- `HEALTHCHECK`: код 0 — здоровий, 1 — ні. Програма для перевірки має бути в образі: в `slim` немає ні `curl`, ні `wget`. Kubernetes цю інструкцію ігнорує, там власні проби.
- `LABEL`: стандартні ключі `org.opencontainers.image.*` читають GitHub і сканери.
- `ONBUILD` спрацює в **чужому** Dockerfile, який візьме ваш образ за основу. Через прихованість уживають рідко.

## 10. Контекст і .dockerignore

`docker build .` надає збирачеві доступ до всієї теки. Файл `.dockerignore` виключає зайве:

```text
node_modules
.git
dist
.env
.env.*
!.env.example
*.log
Dockerfile
compose*.yaml
```

Навіщо:

- **безпека**: `COPY . .` інакше покладе `.env` в образ;
- **правильність**: локальні `node_modules` з macOS затруть зібрані для Linux;
- **кеш**: зміна в `.git` не скидатиме шар `COPY . .`;
- **швидкість**: менше передавати.

```bash
mkdir -p ctx && cd ctx && echo SECRET=1 > .env && echo app > app.js
printf 'FROM alpine\nCOPY . /app\nCMD ["ls", "-A", "/app"]\n' > Dockerfile
docker build -q -t ctx . >/dev/null && docker run --rm ctx
printf '.env\nDockerfile\n.dockerignore\n' > .dockerignore
echo ---
docker build -q -t ctx . >/dev/null && docker run --rm ctx
cd ..
```

```text
.env
Dockerfile
app.js
---
app.js
```

## 11. Перевірка Dockerfile

Вбудований лінтер — `docker build --check`:

```bash
mkdir -p bad && printf 'from alpine\nARG TOKEN\nENV API_TOKEN=$TOKEN\nWORKDIR app\nCMD echo hello\n' > bad/Dockerfile
docker build --check bad 2>&1 | grep -vE '^#|^$'
```

```text
Check complete, 5 warnings have been found!
WARNING: ConsistentInstructionCasing - https://docs.docker.com/go/dockerfile/rule/consistent-instruction-casing/
Command 'from' should match the case of the command majority (uppercase)
bad/Dockerfile:1
--------------------
   1 | >>> from alpine
   2 |     ARG TOKEN
   3 |     ENV API_TOKEN=$TOKEN
--------------------
WARNING: SecretsUsedInArgOrEnv - https://docs.docker.com/go/dockerfile/rule/secrets-used-in-arg-or-env/
Do not use ARG or ENV instructions for sensitive data (ARG "TOKEN")
bad/Dockerfile:2
--------------------
   1 |     from alpine
   2 | >>> ARG TOKEN
   3 |     ENV API_TOKEN=$TOKEN
   4 |     WORKDIR app
--------------------
WARNING: SecretsUsedInArgOrEnv - https://docs.docker.com/go/dockerfile/rule/secrets-used-in-arg-or-env/
Do not use ARG or ENV instructions for sensitive data (ENV "API_TOKEN")
bad/Dockerfile:3
--------------------
   1 |     from alpine
   2 |     ARG TOKEN
   3 | >>> ENV API_TOKEN=$TOKEN
   4 |     WORKDIR app
   5 |     CMD echo hello
--------------------
WARNING: WorkdirRelativePath - https://docs.docker.com/go/dockerfile/rule/workdir-relative-path/
Relative workdir "app" can have unexpected results if the base image changes
bad/Dockerfile:4
--------------------
   2 |     ARG TOKEN
   3 |     ENV API_TOKEN=$TOKEN
   4 | >>> WORKDIR app
   5 |     CMD echo hello
   6 |
--------------------
WARNING: JSONArgsRecommended - https://docs.docker.com/go/dockerfile/rule/json-args-recommended/
JSON arguments recommended for CMD to prevent unintended behavior related to OS signals
bad/Dockerfile:5
--------------------
   3 |     ENV API_TOKEN=$TOKEN
   4 |     WORKDIR app
   5 | >>> CMD echo hello
   6 |
--------------------
```

Кожне попередження має код і посилання на пояснення. Сторонній `hadolint` перевіряє ще й команди в `RUN`. Обидва варто запускати в CI.

## 12. Ознаки доброго Dockerfile

1. Точний базовий образ, не `latest`.
2. Спершу файли залежностей, потім код: кеш працює.
3. Багатоетапна збірка: інструменти збирання не потрапляють у результат.
4. `USER` не root.
5. `CMD`/`ENTRYPOINT` масивом.
6. Є `.dockerignore`.
7. Жодних секретів у `ARG`, `ENV`, `COPY`.
8. Встановлення й прибирання в одному `RUN`.
9. Один процес, журнали в stdout.
10. Застосунок обробляє SIGTERM.

## Передбачте

**1.** `EXPOSE 3000`, запуск `docker run api:1` без `-p`. Чи відкриється `localhost:3000` на хості?

*Міркування:* `EXPOSE` лише документує. Ні.

**2.** `ENV A=1`, потім `RUN unset A`. Чи буде `A` в контейнері?

*Міркування:* `unset` діяв у процесі одного кроку, а config образу не змінив. Буде.

**3.** `COPY . .` стоїть перед `RUN npm ci`. Змінили README. Що перезбереться?

*Міркування:* шар `COPY` змінився, отже всі наступні, зокрема встановлення залежностей. Рятує порядок інструкцій і `.dockerignore`.

## Типові помилки

| Помилка | Чому так думають | Як насправді |
|---|---|---|
| `RUN cd /app` | так у терміналі | діє лише до кінця цього `RUN`; потрібен `WORKDIR` |
| `RUN npm start` | «запустити застосунок» | запускає під час збирання; потрібен `CMD` |
| «`EXPOSE` відкриває порт» | назва | відкриває `-p` |
| `ADD` скрізь | «уміє більше» | несподівано розпаковує архіви |
| секрет через `ARG` | «його ж немає в контейнері» | видно в історії образу |
| `apt-get update` окремим кроком | охайніше | застарілий кеш зі списками |
| `chmod`/`chown -R` окремим `RUN` | зрозуміліше | копіює всі файли в новий шар; є `COPY --chown --chmod` |

## Задачі для закріплення

**Рівень 1. Прочитати**

1. Які інструкції виконуються під час збирання, а які лише записуються в config?
2. Чим рядкова форма `RUN` відрізняється від масиву?
3. Для чого `ARG` оголошують двічі?
4. Що зробить `ADD app.tar.gz /opt/`? А `COPY app.tar.gz /opt/`?
5. Чому `USER 10001` інколи кращий за `USER app`?

**Рівень 2. Знайти помилку**

6. `CMD ["npm", "start", "&&", "echo", "ok"]`
7. `COPY a.txt b.txt /data`
8. `FROM alpine` … `RUN apt-get install curl`
9. `USER node`, далі `RUN npm install -g pm2`
10. `CMD ['node', 'server.js']`

**Рівень 3. Написати**

11. Dockerfile для статичного сайту з теки `public` на nginx.
12. Dockerfile, який приймає версію через `--build-arg` і показує її в мітці й у змінній.
13. `.dockerignore`, що пропускає лише `src/`, `package.json` і `package-lock.json`.
14. Один `RUN` для Debian, що ставить `curl`, завантажує файл, перевіряє SHA-256 і прибирає `curl`.
15. Виправте Dockerfile (мінімум шість проблем):

```dockerfile
FROM node
COPY . .
RUN npm install
ENV DB_PASSWORD=qwerty
EXPOSE 3000
CMD npm start
```

## Відповіді

**1.** Збирання: `RUN`, `COPY`, `ADD`, `WORKDIR` (створює теку). Лише config: `ENV`, `CMD`, `ENTRYPOINT`, `EXPOSE`, `USER`, `LABEL`, `HEALTHCHECK`, `STOPSIGNAL`, `VOLUME`.

**2.** Рядкова йде через `/bin/sh -c` і розкриває змінні; масив запускає програму напряму.

**3.** До `FROM` — для вибору базового образу; після — щоб значення було видно всередині етапу.

**4.** `ADD` розпакує вміст в `/opt/`; `COPY` покладе сам архів.

**5.** Kubernetes може перевірити, що число не 0, а за іменем не вміє; і немає залежності від `/etc/passwd`.

**6.** Масив не проходить через оболонку: `&&` стане аргументом npm.

**7.** Кілька джерел — призначення має закінчуватися на `/`: `/data/`.

**8.** В Alpine немає `apt-get`: `apk add --no-cache curl`.

**9.** Користувач `node` не має прав на глобальну теку. Ставити до `USER`, а краще не використовувати pm2 у контейнері взагалі: процесом керує Docker.

**10.** Одинарні лапки — не JSON; Docker сприйме рядок як рядкову форму, і оболонка не знайде програми `[node,`. Потрібні подвійні.

**11.**

```dockerfile
FROM nginx:alpine
COPY public/ /usr/share/nginx/html/
```

```bash
mkdir -p static/public && echo '<h1>Site</h1>' > static/public/index.html
docker build -q -t static static >/dev/null && docker run -d -p 8081:80 static >/dev/null
sleep 1; curl -s localhost:8081
```

```text
<h1>Site</h1>
```

**12.**

```dockerfile
FROM alpine
ARG VERSION=dev
LABEL org.opencontainers.image.version=$VERSION
ENV APP_VERSION=$VERSION
```

**13.**

```text
*
!src/
!package.json
!package-lock.json
```

**14.**

```dockerfile
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl \
 && curl -fsSL -o /usr/local/bin/tool https://example.com/tool \
 && echo "<sha256>  /usr/local/bin/tool" | sha256sum -c - \
 && chmod +x /usr/local/bin/tool \
 && apt-get purge -y --auto-remove curl \
 && rm -rf /var/lib/apt/lists/*
```

**15.** Проблеми: немає версії; немає `WORKDIR` (файли в корені); код копіюється до встановлення залежностей; `npm install` замість `npm ci`; пароль в образі; root; рядкова форма `CMD` через npm не передає сигналів; немає `.dockerignore`.

```dockerfile
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY --chown=node:node src ./src
USER node
EXPOSE 3000
CMD ["node", "src/server.js"]
```

Пароль передають під час запуску.
