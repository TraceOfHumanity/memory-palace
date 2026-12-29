# Образи для Node.js, Python, Go і Java

Загальні правила однакові, але кожна мова має власні дрібниці: де лежать залежності, як вона рахує пам'ять, що робить із SIGTERM. Тут — робочі Dockerfile для чотирьох мов, кожен зібраний і запущений, з поясненням кожного неочевидного рядка.

Пов'язані нотатки: [[06 Dockerfile — інструкції]], [[07 CMD, ENTRYPOINT і сигнали]], [[08 Кеш збирання і BuildKit]], [[09 Багатоетапні збірки і малі образи]], [[Docker — зміст]].

---

## 1. Кілька способів думати про «правильний» образ

### Один каркас

Залежності окремо від коду → збирання → чистий етап → не root → масив у `CMD`. Мови підставляють у нього свої команди.

### Компільовані й інтерпретовані

Go лишає один файл. Java — байткод і потребує JVM. Node.js і Python — вихідний код, середовище виконання та бібліотеки. Що менше лишається, то менша основа.

### Що зламається о третій ночі

Пам'ять, сигнали, буферизація журналів, часовий пояс. Правильний образ враховує їх заздалегідь.

### Ключовий приклад: однаковий сервіс чотирма мовами

Кожен відповідає на `/`, слухає 8080, охайно зупиняється. Наприкінці порівняємо розмір, пам'ять і зупинку.

## 2. Node.js

```js
import { createServer } from 'node:http';

const server = createServer((req, res) => res.end('node\n'));
server.listen(8080, () => console.log('ready'));
process.once('SIGTERM', () => {
  server.close(() => process.exit(0));
  server.closeIdleConnections();
});
```

```dockerfile
FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev

FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json server.js ./
USER node
EXPOSE 8080
CMD ["node", "server.js"]
```

- `npm ci`, а не `npm install`: встановлює точно за `package-lock.json` і падає, якщо файли розійшлися.
- `NODE_ENV=production` вмикає швидкі режими Express та інших бібліотек.
- `node`, а не `npm start`: сигнали й зайвий процес.
- pnpm: `corepack enable`, `pnpm fetch`, `pnpm install --offline --frozen-lockfile --prod`.
- TypeScript — ще один етап збирання ([[09 Багатоетапні збірки і малі образи]]).
- Next.js: `output: 'standalone'` дає теку `.next/standalone` з мінімальними залежностями.
- pm2 у контейнері не потрібен: перезапуск і копії — справа Docker.

## 3. Python

```python
import signal
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b"python\n")

    def log_message(self, *args):
        pass

server = ThreadingHTTPServer(("0.0.0.0", 8080), Handler)
signal.signal(signal.SIGTERM, lambda *args: sys.exit(0))
print("ready")
server.serve_forever()
```

```text
httpx==0.28.1
```

```dockerfile
FROM python:3.14-slim AS build
RUN python -m venv /venv
COPY requirements.txt .
RUN --mount=type=cache,target=/root/.cache/pip /venv/bin/pip install -r requirements.txt

FROM python:3.14-slim
ENV PATH=/venv/bin:$PATH \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1
WORKDIR /app
COPY --from=build /venv /venv
COPY app.py .
USER 10001
EXPOSE 8080
CMD ["python", "app.py"]
```

- `PYTHONUNBUFFERED=1` — журнал з'являється відразу. Перевірмо, що буде без нього:

```bash
docker run -d --name buffered   python:3.14-slim python -c "import time; print('hello'); time.sleep(60)" >/dev/null
docker run -d --name unbuffered -e PYTHONUNBUFFERED=1 python:3.14-slim python -c "import time; print('hello'); time.sleep(60)" >/dev/null
sleep 1
echo "buffered: [$(docker logs buffered)]  unbuffered: [$(docker logs unbuffered)]"
docker rm -f buffered unbuffered >/dev/null
```

```text
buffered: []  unbuffered: [hello]
```

- Віртуальне середовище в контейнері не для ізоляції, а як **одна тека**, яку легко скопіювати між етапами.
- `slim`, а не `alpine`: готові колеса `manylinux` підходять до glibc.
- Нативні бібліотеки: `gcc` і `libpq-dev` — лише в етапі `build`, у фінальному — `libpq5`.
- uv: `COPY --from=ghcr.io/astral-sh/uv /uv /bin/`, `uv sync --frozen --no-dev`.
- Вебзастосунок запускає `uvicorn` або `gunicorn` з явною кількістю воркерів. `flask run` — лише для розробки.
- Міграції бази — окремою командою, а не в `CMD`.

## 4. Go

```go
package main

import (
	"context"
	"fmt"
	"net/http"
	"os/signal"
	"syscall"
	"time"
)

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM, syscall.SIGINT)
	defer stop()

	server := &http.Server{Addr: ":8080", Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprintln(w, "go")
	})}
	go server.ListenAndServe()
	fmt.Println("ready")

	<-ctx.Done()
	timeout, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()
	server.Shutdown(timeout)
}
```

```dockerfile
FROM --platform=$BUILDPLATFORM golang:1.27-alpine AS build
WORKDIR /src
COPY go.mod ./
RUN --mount=type=cache,target=/go/pkg/mod go mod download
COPY . .
ARG TARGETOS TARGETARCH
RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -ldflags="-s -w" -o /server .

FROM scratch
COPY --from=build /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/
COPY --from=build /server /server
USER 10001:10001
EXPOSE 8080
ENTRYPOINT ["/server"]
```

- `-s -w` прибирає таблиці налагодження, `-trimpath` — шляхи вашої машини.
- Два кеші: модулі й скомпільовані пакети.
- `GOMEMLIMIT` — м'яка межа для збирача сміття, ставте ≈ 90 % ліміту контейнера.

## 5. Java

```java
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;

public class Main {
    public static void main(String[] args) throws Exception {
        HttpServer server = HttpServer.create(new InetSocketAddress(8080), 0);
        server.createContext("/", exchange -> {
            byte[] body = "java\n".getBytes();
            exchange.sendResponseHeaders(200, body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });
        Runtime.getRuntime().addShutdownHook(new Thread(() -> server.stop(1)));
        server.start();
        System.out.println("ready");
    }
}
```

```dockerfile
FROM eclipse-temurin:25-jdk-alpine AS build
WORKDIR /src
COPY Main.java .
RUN javac -d /classes Main.java
RUN jlink --add-modules java.base,jdk.httpserver --strip-debug --no-man-pages --no-header-files --output /jre

FROM alpine
COPY --from=build /jre /jre
COPY --from=build /classes /app
USER 10001
EXPOSE 8080
CMD ["/jre/bin/java", "-XX:MaxRAMPercentage=75", "-cp", "/app", "Main"]
```

- `jlink` збирає JVM лише з потрібних модулів. Простіший варіант — `eclipse-temurin:25-jre`.
- JVM бачить ліміт cgroup, але типово бере під купу лише чверть; `MaxRAMPercentage` це змінює.
- Maven: `COPY pom.xml`, `mvn dependency:go-offline`, потім код. Кеш: `--mount=type=cache,target=/root/.m2`.
- Spring Boot: `java -Djarmode=tools -jar app.jar extract --layers` розкладає jar на шари, щоб залежності кешувалися окремо від коду.

## 6. Порівняння

```bash
for l in node python go java; do docker build -q -t s-$l $l >/dev/null & done; wait
p=8081
for l in node python go java; do docker run -d --name s-$l -m 256m -p $p:8080 s-$l >/dev/null; p=$((p+1)); done
sleep 3
for p in 8081 8082 8083 8084; do curl -s localhost:$p; done | xargs
docker images --format '{{.Repository}} {{.Size}}' | grep '^s-' | sort
docker stats --no-stream --format '{{.Name}} {{.MemUsage}}' | sort
for l in node python go java; do s=$(date +%s%N); docker stop s-$l >/dev/null; echo "s-$l stop $(( ($(date +%s%N)-s)/1000000/100*100 )) ms, exit $(docker inspect -f '{{.State.ExitCode}}' s-$l)"; done
```

```text
node python go java
s-go 8.04MB
s-java 86.8MB
s-node 239MB
s-python 231MB
s-go 5.023MiB / 256MiB
s-java 28.63MiB / 256MiB
s-node 16.7MiB / 256MiB
s-python 13.42MiB / 256MiB
s-node stop 100 ms, exit 0
s-python stop 100 ms, exit 0
s-go stop 100 ms, exit 0
s-java stop 100 ms, exit 143
```

У Java код 143: JVM виконує обробники завершення й виходить із 128 + 15. Це нормальна зупинка.

**Урок:** мова визначає нижню межу розміру, але не решту якостей. Охайна зупинка, не root і кеш досяжні всюди.

## 7. Спільні дрібниці

- **Часовий пояс**: типово UTC, і це добре. Перетворюйте час у застосунку. Якщо потрібно, `TZ=Europe/Kyiv` і пакет `tzdata` (в Alpine його немає).
- **Локаль**: `LANG=C.UTF-8`, щоб не було проблем із кирилицею.
- **Сертифікати**: пакет `ca-certificates`; у `slim` його може не бути.
- **Версія середовища** однакова в Dockerfile, CI і в розробників (`.nvmrc`, `.python-version`).
- **Файли, створені під час роботи**: лише в `/tmp` або том.

## Передбачте

**1.** `npm ci` без `package-lock.json`. Що буде?

*Міркування:* команда вимагає файл блокування. Помилка; саме тому її люблять у CI.

**2.** У `python:3.14-alpine` встановлюють пакет, що має лише колеса `manylinux`. Що зробить `pip`?

*Міркування:* колесо несумісне з musl, візьме вихідний код і почне компілювати. Без `gcc` — помилка.

**3.** Java-застосунок у контейнері з `-m 1g` без параметрів. Яка найбільша купа?

*Міркування:* типово чверть доступної пам'яті — близько 256 МБ. Три чверті ліміту пустують.

## Типові помилки

| Помилка | Чому так думають | Як насправді |
|---|---|---|
| `npm install` у Dockerfile | звична команда | версії можуть змінитися; `npm ci` |
| `node_modules` з хоста | «вже встановлено» | інша ОС і процесор |
| `python:alpine` заради розміру | менший | довга компіляція, більший підсумок |
| `flask run` у продакшні | працює | сервер для розробки |
| JDK у фінальному образі | «потрібна Java» | досить JRE або `jlink` |
| root у всіх чотирьох | типово | `USER` |

## Шпаргалка

| | Залежності | Збирання | Основа | Пам'ять |
|---|---|---|---|---|
| Node.js | `npm ci --omit=dev` | `tsc`, `vite` | `node:24-slim` / `alpine` | `--max-old-space-size` |
| Python | `pip install` у venv, `uv sync` | — | `python:3.14-slim` | кількість воркерів |
| Go | `go mod download` | `CGO_ENABLED=0 go build` | `scratch`, `distroless` | `GOMEMLIMIT` |
| Java | `mvn dependency:go-offline` | `package`, `jlink` | JRE | `MaxRAMPercentage` |

## Задачі для закріплення

**Рівень 1. Пояснити рядок**

1. `ENV PYTHONUNBUFFERED=1`
2. `CGO_ENABLED=0`
3. `COPY package.json package-lock.json ./` окремо від коду
4. `-XX:MaxRAMPercentage=75`
5. `--mount=type=cache,target=/root/.cache/go-build`

**Рівень 2. Знайти проблему**

6. `FROM python:3.14`, `COPY . .`, `RUN pip install -r requirements.txt`, `CMD python app.py`
7. `FROM golang`, `CMD ["go", "run", "main.go"]`
8. `FROM node:24-alpine`, `RUN npm ci --omit=dev`, `RUN npm run build`
9. `FROM maven`, `COPY . .`, `RUN mvn package`, `CMD ["java", "-jar", "target/app.jar"]`
10. `CMD ["pm2-runtime", "app.js", "-i", "max"]`

**Рівень 3. Написати**

11. FastAPI з `uvicorn`, `uv` і не root.
12. NestJS: збирання, робочі залежності, перевірка стану без `curl`.
13. Монорепозиторій pnpm: образ лише для `apps/api`.
14. Rust із кешем залежностей і `scratch`.
15. Образ, який містить Chromium для створення PDF. На що зважити?

## Відповіді

**1.** Вивід без буфера: журнал видно відразу й не губиться під час падіння.

**2.** Статичний файл без залежності від бібліотеки C.

**3.** Щоб зміна коду не скидала кеш встановлення.

**4.** Купа до 75 % ліміту контейнера замість типових 25 %.

**5.** Кеш скомпільованих пакетів між збираннями, не потрапляє в образ.

**6.** Повний образ, поганий порядок для кешу, рядкова форма, root, немає `PYTHONUNBUFFERED`.

**7.** Компілює під час кожного старту, у продакшні весь компілятор, сигнали отримує `go`, а не програма.

**8.** Для збирання потрібні devDependencies, а їх не встановлено. Два етапи.

**9.** Немає кешу залежностей і другого етапу: у готовому образі Maven, JDK і вихідний код.

**10.** Менеджер процесів дублює Docker; `max` рахує ядра машини, а не ліміт; масштабувати копіями контейнера.

**11.**

```dockerfile
FROM python:3.14-slim AS build
COPY --from=ghcr.io/astral-sh/uv:latest /uv /bin/uv
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv uv sync --frozen --no-dev --no-install-project
COPY app ./app

FROM python:3.14-slim
ENV PATH=/app/.venv/bin:$PATH PYTHONUNBUFFERED=1
WORKDIR /app
COPY --from=build /app /app
USER 10001
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8080"]
```

Для продакшну замініть `uv:latest` точною версією.

**12.** Етапи `deps` (`npm ci --omit=dev`), `build` (`npm ci`, `npm run build`), фінальний з `dist`; `HEALTHCHECK CMD ["node", "-e", "fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]`; `CMD ["node", "dist/main.js"]`; у коді `app.enableShutdownHooks()`.

**13.** Контекст — корінь; `COPY pnpm-lock.yaml pnpm-workspace.yaml ./`, `RUN pnpm fetch`, `COPY . .`, `RUN pnpm install --offline --frozen-lockfile`, `RUN pnpm --filter api build`, `RUN pnpm --filter api deploy --prod /out`; у фінальному — `COPY --from=build /out .`

**14.**

```dockerfile
FROM rust:1-alpine AS build
RUN apk add --no-cache musl-dev
WORKDIR /src
COPY . .
RUN --mount=type=cache,target=/usr/local/cargo/registry --mount=type=cache,target=/src/target \
    cargo build --release --locked && cp target/release/app /app

FROM scratch
COPY --from=build /app /app
ENTRYPOINT ["/app"]
```

Копіювання в `/app` обов'язкове: тека `target` лежить у кеші й у шар не потрапляє.

**15.** `--shm-size=1g`, `--init` для зомбі-процесів, шрифти з кирилицею, `-u` не root (інакше Chromium вимагає `--no-sandbox`), ліміт пам'яті із запасом, окремий сервіс для PDF, щоб головний образ лишився малим.
