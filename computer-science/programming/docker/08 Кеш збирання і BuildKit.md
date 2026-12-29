# Кеш збирання і BuildKit

Перше збирання може тривати хвилини, наступні — секунди, якщо Dockerfile написано з розумінням кешу. BuildKit, сучасний збирач Docker, додає до цього паралельні етапи, кеш пакетних менеджерів між збираннями, безпечну передачу секретів і збирання для кількох платформ.

Пов'язані нотатки: [[06 Dockerfile — інструкції]], [[09 Багатоетапні збірки і малі образи]], [[21 Реєстри, теги і мультиплатформні образи]], [[23 Docker у розробці і CI]], [[Docker — зміст]].

---

## 1. Правило кешу

BuildKit для кожного кроку обчислює ключ. Ключ збігся з попереднім збиранням — результат беруть готовий.

| Інструкція | З чого складається ключ |
|---|---|
| `RUN` | текст команди + попередній шар |
| `COPY`, `ADD` | **уміст** файлів + попередній шар |
| `ARG`, `ENV` | значення (впливає на наступні кроки) |

Головне правило: **змінився один крок — усі наступні виконуються знову.**

І менш очевидне: `RUN` не дивиться на зовнішній світ. `RUN apt-get update` у кеші лишиться тим самим хоч рік, бо текст команди не змінився.

## 2. Кілька способів зрозуміти кеш

### Доміно

Штовхнули третю кісточку — падають усі після неї, перші дві стоять. Те, що змінюється часто, ставлять у кінець ряду.

### Мемоізація

`крок = memo((команда, вхід) => результат)`. Ключ — аргументи. Команда, що читає щось поза аргументами (мережу, час), порушує чистоту, і кеш віддає застаріле.

### Make і залежності

Збирач знає граф: від чого залежить кожен крок. Незалежні гілки виконує паралельно, непотрібні пропускає.

### Ключовий приклад: одна зміна в коді

Спільний застосунок:

```bash
mkdir -p app/src && cd app
cat > package.json <<'JSON'
{ "name": "app", "version": "1.0.0", "type": "module", "dependencies": { "ms": "2.1.3" } }
JSON
docker run --rm -v "$PWD":/w -w /w node:24-alpine npm install --package-lock-only --silent
echo "import ms from 'ms'; console.log(ms('2 days'));" > src/index.js
printf 'node_modules\nDockerfile*\n.git\n' > .dockerignore
```

```dockerfile
FROM node:24-alpine
WORKDIR /app
COPY . .
RUN npm ci --silent
CMD ["node", "src/index.js"]
```

```dockerfile
FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --silent
COPY src ./src
CMD ["node", "src/index.js"]
```

Зберімо обидва, змінимо один рядок коду і зберімо знову:

```bash
docker build -q -f Dockerfile.slow -t slow . >/dev/null
docker build -q -f Dockerfile.fast -t fast . >/dev/null
docker run --rm fast
echo "import ms from 'ms'; console.log(ms('3 days'));" > src/index.js
for f in slow fast; do
  echo "== $f"
  docker build --progress=plain -f Dockerfile.$f -t $f . 2>&1 | grep -E '^#[0-9]+ (\[[0-9]/|CACHED|DONE)' | awk '/\[/{l=$0} /CACHED|DONE/{if(l!=""){print l, "→", $2; l=""}}'
done
```

```text
172800000
== slow
#5 [1/4] FROM docker.io/library/node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f → DONE
#6 [2/4] WORKDIR /app → CACHED
#7 [3/4] COPY . . → DONE
#8 [4/4] RUN npm ci --silent → DONE
== fast
#5 [1/5] FROM docker.io/library/node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f → DONE
#6 [2/5] WORKDIR /app → CACHED
#7 [3/5] COPY package.json package-lock.json ./ → CACHED
#8 [4/5] RUN npm ci --silent → CACHED
#9 [5/5] COPY src ./src → DONE
```

1. **Доміно**: у повільному варіанті зміна коду штовхнула `COPY . .`, а за ним упало й встановлення залежностей.
2. **Мемоізація**: у швидкому `npm ci` залежить лише від двох файлів, а вони ті самі.
3. **Граф**: код і залежності — різні вершини, і зв'язувати їх без потреби не варто.

**Урок:** копіюйте файли в порядку від тих, що змінюються рідко, до тих, що щодня: базовий образ → системні пакети → маніфест залежностей → залежності → код.

Однаковий порядок для інших мов: `requirements.txt` → `pip install` → код; `go.mod go.sum` → `go mod download` → код; `pom.xml` → `mvn dependency:go-offline` → код.

## 3. Що таке BuildKit

BuildKit замінив старий послідовний збирач і є типовим з Docker 23. Він перетворює Dockerfile на граф операцій (LLB) і виконує лише потрібне.

```dockerfile
FROM alpine AS one
RUN sleep 3; echo one > /r

FROM alpine AS two
RUN sleep 3; echo two > /r

FROM alpine AS unused
RUN sleep 30

FROM alpine
COPY --from=one /r /1
COPY --from=two /r /2
CMD ["cat", "/1", "/2"]
```

```bash
cd ../par
s=$(date +%s); docker build -q -t par . >/dev/null; echo "$(( $(date +%s) - s )) s"
docker run --rm par
cd ../app
```

```text
5 s
one
two
```

Два етапи по три секунди пройшли одночасно, а етап `unused` не виконувався зовсім: від нього ніщо не залежить.

Корисні прапорці:

```text
docker build --progress=plain .     повний журнал кожного кроку
docker build --no-cache .           ігнорувати кеш
docker build --pull .               перевірити свіжість базового образу
docker build --target build .       зупинитися на етапі
docker build -o out .               покласти результат у теку, а не в образ
docker build --check .              лише перевірити
```

`--no-cache` і `--pull` розв'язують різні задачі: перший виконує кроки знову, другий оновлює базовий образ. Для щотижневого збирання з виправленнями безпеки потрібні обидва.

## 4. Mount-и в RUN

`RUN --mount` під'єднує щось **лише на час однієї команди**. У шар це не потрапляє.

### Кеш пакетів

```dockerfile
RUN --mount=type=cache,target=/root/.npm npm ci
RUN --mount=type=cache,target=/root/.cache/pip pip install -r requirements.txt
RUN --mount=type=cache,target=/root/.cache/go-build --mount=type=cache,target=/go/pkg/mod go build ./...
RUN --mount=type=cache,target=/var/cache/apt --mount=type=cache,target=/var/lib/apt apt-get update && apt-get install -y gcc
```

Відмінність від кешу шарів: коли `package-lock.json` змінився, шар перебудовується, але завантажені раніше пакети вже лежать у теці кешу.

```dockerfile
FROM alpine
ARG RUN_ID
RUN --mount=type=cache,target=/cache echo "$RUN_ID" >> /cache/log; cp /cache/log /seen
CMD ["sh", "-c", "cat /seen; ls -d /cache"]
```

```bash
for i in 1 2 3; do docker build -q --build-arg RUN_ID=build-$i -t mnt ../mnt >/dev/null; done
docker run --rm mnt
```

```text
build-1
build-2
build-3
ls: /cache: No such file or directory
```

Тека пережила три збирання, а в образі її немає. Одночасні збирання пишуть у неї разом; якщо інструмент до цього не готовий (apt) — `sharing=locked`.

### Секрети

```dockerfile
FROM alpine
RUN --mount=type=secret,id=npm_token sh -c 'echo "length: $(wc -c < /run/secrets/npm_token)"' > /report
RUN --mount=type=secret,id=npm_token,env=NPM_TOKEN sh -c 'echo "env length: ${#NPM_TOKEN}"' >> /report
CMD ["sh", "-c", "cat /report; ls -A /run/secrets 2>/dev/null | wc -l"]
```

```bash
printf 'not-a-real-token' > ../token.txt
docker build -q --secret id=npm_token,src=../token.txt -t sec ../sec >/dev/null
docker run --rm sec
docker history --no-trunc sec | grep -c not-a-real-token
rm ../token.txt
```

```text
length: 16
env length: 16
0
0
```

Нуль збігів в історії й жодного файлу в образі. Секрет можна взяти і зі змінної: `--secret id=npm_token,env=NPM_TOKEN`.

Приклад для приватного реєстру npm:

```dockerfile
RUN --mount=type=secret,id=npmrc,target=/root/.npmrc npm ci
```

### SSH і тека

```dockerfile
RUN --mount=type=ssh git clone git@github.com:org/private.git
RUN --mount=type=bind,source=.,target=/src,rw make -C /src
```

`docker build --ssh default .` надає агент SSH без копіювання ключа. `type=bind` дає файли контексту без `COPY`, тобто без зайвого шару.

## 5. Кеш у CI

На сервері CI щоразу чиста машина, локального кешу немає. Його зберігають назовні:

```text
docker buildx build \
  --cache-from type=registry,ref=ghcr.io/org/api:cache \
  --cache-to   type=registry,ref=ghcr.io/org/api:cache,mode=max \
  -t ghcr.io/org/api:1.4 --push .
```

| Тип | Де лежить | Коли |
|---|---|---|
| `inline` | у самому образі | просто, лише `mode=min` |
| `registry` | окремий тег у реєстрі | універсально |
| `gha` | кеш GitHub Actions | GitHub, обмежений за розміром |
| `local` | тека | власний сервер CI |

`mode=min` зберігає лише шари кінцевого етапу, `mode=max` — усіх. Для багатоетапних збірок потрібен `max`: інакше етап з `npm ci` щоразу виконується знову.

## 6. buildx і драйвери

`docker build` — це вже `docker buildx build`. Окремі збирачі (*builders*) потрібні для кількох платформ і зовнішнього кешу:

```text
docker buildx ls
docker buildx create --name ci --driver docker-container --use
docker buildx inspect --bootstrap
docker buildx build --platform linux/amd64,linux/arm64 -t org/api:1.4 --push .
docker buildx du
docker buildx prune --filter until=72h
```

| Драйвер | Особливість |
|---|---|
| `docker` | вбудований, результат відразу серед локальних образів |
| `docker-container` | окремий контейнер з BuildKit; усі типи кешу; потрібен `--load` або `--push` |
| `kubernetes` | збирання в кластері |
| `remote` | готовий віддалений BuildKit |

Типова плутанина: зібрали збирачем `docker-container` без `--load` — «образ зник». Він лишився в кеші збирача.

## 7. Bake: декларативне збирання

Довгі команди `docker buildx build` — імперативний підхід до збирання. `docker buildx bake` читає опис:

```hcl
variable "TAG" {
  default = "dev"
}

group "default" {
  targets = ["api", "worker"]
}

target "base" {
  context = "."
}

target "api" {
  inherits = ["base"]
  target   = "api"
  tags     = ["shop/api:${TAG}"]
}

target "worker" {
  inherits = ["base"]
  target   = "worker"
  tags     = ["shop/worker:${TAG}"]
}
```

```bash
cd ../bake
printf 'FROM alpine AS common\nRUN echo shared > /s\nFROM common AS api\nCMD ["echo", "api"]\nFROM common AS worker\nCMD ["echo", "worker"]\n' > Dockerfile
TAG=1.4 docker buildx bake --print 2>/dev/null | jq -c '.target[]| {target, tags}'
TAG=1.4 docker buildx bake 2>/dev/null
docker images 'shop/*' --format '{{.Repository}}:{{.Tag}}'
```

```text
{"target":"api","tags":["shop/api:1.4"]}
{"target":"worker","tags":["shop/worker:1.4"]}
shop/api:1.4
shop/worker:1.4
```

Обидва образи збираються паралельно, спільний етап — один раз. Bake уміє читати й `compose.yaml`: `docker buildx bake -f compose.yaml`.

## 8. Чому кеш не спрацював

| Причина | Як помітити | Що робити |
|---|---|---|
| `COPY . .` зарано | змінили README — перезбирається все | розділити залежності й код |
| немає `.dockerignore` | змінюється `.git`, журнали | додати |
| `ARG BUILD_DATE` на початку | кожне збирання нове | перенести в кінець |
| інша платформа або збирач | у CI нуль збігів | `cache-from` / `cache-to` |
| базовий образ оновився | перший рядок не `CACHED` | це нормально |
| генеровані файли в контексті | хеш умісту інший | ігнорувати їх |
| прибирання кешу | `docker system prune` | обмежувати за часом |

А якщо кеш спрацював, хоч не мав (застарілі пакети) — `--no-cache` або змінити текст команди.

`COPY` порівнює вміст і права файлів, але не час зміни. Тому `git clone` на іншій машині кеш не псує.

## Передбачте

**1.** `RUN git clone https://…/repo` зібрано вчора. Сьогодні в репозиторії нові коміти. Що дасть `docker build`?

*Міркування:* текст команди той самий — крок із кешу, код учорашній. `ADD https://github.com/org/repo.git#main /src` перевіряє коміт.

**2.** `ARG VERSION` оголошено на початку, у `RUN npm ci` не вживається. Змінили `--build-arg VERSION`. Чи виконається `npm ci` знову?

*Міркування:* значення `ARG` передається в оточення всіх наступних `RUN`, отже входить до їхнього ключа. Так. `ARG` ставлять якнайнижче.

**3.** Змінили лише коментар у `requirements.txt`. Чи перевстановляться пакети?

*Міркування:* ключ — уміст файлу. Так, але з `--mount=type=cache` завантажувати їх не доведеться.

## Типові помилки

| Помилка | Чому так думають | Як насправді |
|---|---|---|
| «Кеш перевіряє, чи вийшли нові пакети» | розумний збирач | порівнює лише текст команди |
| «`--mount=type=cache` пришвидшує CI» | локально ж швидше | на чистій машині тека порожня |
| «Секрет через `ARG` безпечний, якщо видалити» | у контейнері не видно | лишається в історії |
| «`--no-cache` оновить базовий образ» | «усе з нуля» | потрібен `--pull` |
| «Етапи виконуються по черзі» | так написано у файлі | паралельно, за графом |

## Шпаргалка

```text
docker build -t app .
docker build --progress=plain --no-cache --pull .
docker build --secret id=npmrc,src=$HOME/.npmrc .
RUN --mount=type=cache,target=/root/.npm npm ci
docker buildx build --cache-from ... --cache-to ...,mode=max
docker buildx bake --print
docker builder prune --filter until=72h
```

## Задачі для закріплення

**Рівень 1. Поняття**

1. Від чого залежить ключ кешу для `RUN` і для `COPY`?
2. Чим `--mount=type=cache` відрізняється від кешу шарів?
3. Навіщо `mode=max`?
4. Що зробить `docker build --target test .`?
5. Чому `ARG BUILD_DATE` ставлять останнім?

**Рівень 2. Передбачення**

6. Порядок: `FROM`, `COPY src`, `COPY package*.json`, `RUN npm ci`. Змінили `src`. Що виконається?
7. Змінили лише `CMD`. Які кроки виконаються?
8. Файл перейменували, а вміст той самий. Чи дійсний кеш `COPY . .`?
9. Двоє збирають той самий Dockerfile на різних машинах без спільного кешу. Чи однакові дайджести?
10. Тест винесено в етап `test`, від якого фінальний не залежить. Чи виконаються тести при `docker build .`?

**Рівень 3. Застосування**

11. Перепишіть для швидкого кешу Python: `COPY . .`, `RUN pip install -r requirements.txt`.
12. Зробіть так, щоб тести були обов'язковою частиною збирання.
13. Збирання в CI триває 9 хвилин, локально — 20 секунд. План дій.
14. Дістаньте зібрану теку `dist` на хост без запуску контейнера.
15. Приватний пакет із GitHub по SSH під час `npm ci`: Dockerfile і команда.

## Відповіді

**1.** `RUN` — текст і попередній шар (і значення `ARG`/`ENV`); `COPY` — вміст і права файлів та попередній шар.

**2.** Кеш шарів — усе або нічого. Тека кешу живе між збираннями й дає інструменту змогу дозавантажити лише нове.

**3.** Щоб зберегти шари проміжних етапів, а не лише кінцевого.

**4.** Збере до етапу `test` включно й залежності цього етапу.

**5.** Значення змінюється щоразу й скидає кеш усіх кроків нижче.

**6.** `COPY src` і все після нього, тобто й `npm ci`.

**7.** Жоден файловий: змінюються лише метадані.

**8.** Ні: імена входять до обчислення.

**9.** Зазвичай ні: різний час створення файлів у шарах. Допомагають `SOURCE_DATE_EPOCH` і `rewrite-timestamp=true`.

**10.** Ні, BuildKit пропустить етап.

**11.**

```dockerfile
COPY requirements.txt .
RUN --mount=type=cache,target=/root/.cache/pip pip install -r requirements.txt
COPY . .
```

**12.** Або окрема команда в CI `docker build --target test .`, або залежність: у тестовому етапі `RUN npm test && touch /passed`, у фінальному `COPY --from=test /passed /tmp/`.

**13.** Увімкнути `--progress=plain` і знайти найдовші кроки; додати `cache-from`/`cache-to` з `mode=max`; перевірити порядок `COPY` і `.dockerignore`; прибрати ранні `ARG` зі змінними значеннями; збирати на рідній архітектурі без емуляції.

**14.**

```dockerfile
FROM alpine AS build
RUN mkdir /dist && echo bundle > /dist/app.js

FROM scratch AS export
COPY --from=build /dist /
```

```bash
docker build -q --target export -o ../out ../exp
ls ../out
```

```text
app.js
```

**15.** У Dockerfile: `RUN apk add --no-cache git openssh-client && mkdir -p -m 700 ~/.ssh && ssh-keyscan github.com >> ~/.ssh/known_hosts` і `RUN --mount=type=ssh npm ci`. Команда: `docker build --ssh default .`
