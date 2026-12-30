# Docker-образи в GitHub Actions

`docker build` і `docker push` можна написати двома рядками. Проблеми починаються далі: щоразу збирається з нуля, тег `latest` невідомо що означає, образ для arm64 збирається сорок хвилин. Ця нотатка перетворює два рядки на конвеєр, результат якого можна точно назвати, перевірити й відкотити.

Пов'язані нотатки: [[Docker — зміст]], [[08 Кеш збирання і BuildKit]], [[23 Docker у розробці і CI]], [[21 GITHUB_TOKEN і permissions]], [[25 Релізи й публікація пакетів]], [[GitHub Actions — зміст]].

---

## 1. Перевірити образ до публікації

`Dockerfile`:

```dockerfile
FROM node:24-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts --silent
COPY src ./src
USER node
CMD ["node", "src/server.js"]
```

`.github/workflows/image.yml`:

```yaml
name: Image
on: push

jobs:
  image:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - run: docker build -q -t "shop:$GITHUB_SHA" . > /dev/null
      - name: smoke
        run: |
          docker run -d --name "smoke-$GITHUB_RUN_ID" "shop:$GITHUB_SHA" > /dev/null
          docker exec "smoke-$GITHUB_RUN_ID" sh -c \
            'for i in 1 2 3 4 5; do wget -qO- localhost:3000/health && exit; sleep 1; done; exit 1'
          docker exec "smoke-$GITHUB_RUN_ID" id -un
      - if: always()
        run: docker rm -f "smoke-$GITHUB_RUN_ID" > /dev/null
```

```text
✓ actions/checkout@v7
✓ docker build -q -t "shop:$GITHUB_SHA" . > /dev/null
ok
node
✓ smoke
✓ docker rm -f "smoke-$GITHUB_RUN_ID" > /dev/null
```

Образ запустився, відповів і працює не від root. Лише після цього його варто комусь віддавати.

## 2. Публікація

`.github/workflows/publish.yml`:

```yaml
name: Publish
on:
  push:
    branches: [main]
    tags: ['v*']

permissions:
  contents: read
  packages: write

jobs:
  publish:
    runs-on: ubuntu-latest
    timeout-minutes: 20
    outputs:
      digest: ${{ steps.build.outputs.digest }}
    steps:
      - uses: actions/checkout@v7
      - uses: docker/setup-buildx-action@v4
      - uses: docker/login-action@v4
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}
      - id: meta
        uses: docker/metadata-action@v6
        with:
          images: ghcr.io/${{ github.repository }}
          tags: |
            type=sha,format=long
            type=semver,pattern={{version}}
            type=semver,pattern={{major}}.{{minor}}
            type=raw,value=main,enable={{is_default_branch}}
      - id: build
        uses: docker/build-push-action@v7
        with:
          push: true
          tags: ${{ steps.meta.outputs.tags }}
          labels: ${{ steps.meta.outputs.labels }}
          cache-from: type=gha
          cache-to: type=gha,mode=max
          provenance: mode=max
          sbom: true
```

| Крок | Що робить |
|---|---|
| `setup-buildx-action` | створює збирач BuildKit, який уміє зовнішній кеш і кілька платформ |
| `login-action` | вхід у реєстр; після job сам виходить |
| `metadata-action` | обчислює теги й мітки з події |
| `build-push-action` | збирає і відправляє, повертає `digest` |

Для GHCR окремого пароля не треба: вистачає `GITHUB_TOKEN` з правом `packages: write`. Назва образу мусить бути малими літерами; `metadata-action` подбає про це сама, а власноруч складену `ghcr.io/Acme/Shop` реєстр відхилить.

`build-push-action` типово бере код із Git, а не з робочої папки. Якщо попередній крок щось створив (`dist`), додайте `context: .`.

## 3. Теги й digest

| Подія | Теги з прикладу |
|---|---|
| push у `main` | `sha-<повний хеш>`, `main` |
| тег `v1.4.0` | `sha-<хеш>`, `1.4.0`, `1.4`, `latest` |

`latest` metadata-action додає сама для семантичних тегів. Це найновіший **випуск**, а не найновіша збірка.

### Ключовий приклад: що саме зараз у продакшні

Викладено `shop:main`. За годину знайшли помилку. Чи є вона в продакшні?

1. **Через вказівник.** `main` — рухомий тег, як гілка. За годину його переписали двічі. Назва не каже, на що вона вказувала **тоді**.
2. **Через хеш.** `ghcr.io/acme/shop@sha256:…` обчислено зі вмісту. Однаковий digest — ті самі байти, завжди.
3. **Через ланцюг.** Тег `sha-<коміт>` веде від образу до коду, мітка `org.opencontainers.image.revision` усередині — теж. Digest веде від контейнера до образу.

**Урок:** людям показуйте версію, машинам віддавайте digest. Deploy отримує `needs.publish.outputs.digest`, а не тег.

## 4. Кеш шарів

Нова машина не має жодного шару. Варіанти зовнішнього кешу:

| Кеш | Як | Коли |
|---|---|---|
| `type=gha` | кеш GitHub Actions, ті самі 10 ГБ | невеликі образи |
| `type=registry,ref=…:cache` | окремий образ у реєстрі | великі, спільні для гілок |
| `type=inline` | усередині самого образу | прості, без multi-stage |

`mode=max` зберігає шари **всіх** стадій, `mode=min` — лише фінальної. Для multi-stage потрібен `max`, інакше найдовша стадія збирається щоразу.

Кеш діє, лише якщо Dockerfile складено правильно: спершу `package*.json` і встановлення, потім код ([[08 Кеш збирання і BuildKit]]). Для кількох образів у режимі `gha` задайте різні `scope`, інакше вони перезаписуватимуть одне одного: `type=gha,scope=web`.

## 5. Кілька архітектур

Просто, але повільно — емуляція:

```yaml
steps:
  - uses: actions/checkout@v7
  - uses: docker/setup-qemu-action@v4
  - uses: docker/setup-buildx-action@v4
  - uses: docker/build-push-action@v7
    with:
      platforms: linux/amd64,linux/arm64
      push: true
      tags: ghcr.io/acme/shop:main
```

QEMU перекладає кожну інструкцію чужого процесора: компіляція сповільнюється в 5–20 разів. Швидше — рідні машини й склеювання:

```yaml
jobs:
  build:
    strategy:
      matrix:
        include:
          - { arch: amd64, os: ubuntu-24.04 }
          - { arch: arm64, os: ubuntu-24.04-arm }
    runs-on: ${{ matrix.os }}
    steps:
      - uses: actions/checkout@v7
      - uses: docker/setup-buildx-action@v4
      - uses: docker/build-push-action@v7
        with:
          push: true
          tags: ghcr.io/acme/shop:${{ github.sha }}-${{ matrix.arch }}
          provenance: false
  merge:
    needs: build
    runs-on: ubuntu-latest
    steps:
      - run: |
          docker buildx imagetools create -t "ghcr.io/acme/shop:$GITHUB_SHA" \
            "ghcr.io/acme/shop:$GITHUB_SHA-amd64" "ghcr.io/acme/shop:$GITHUB_SHA-arm64"
```

`imagetools create` не копіює шарів: створює список «для amd64 — цей образ, для arm64 — той».

## 6. Секрети під час збирання

```yaml
steps:
  - uses: actions/checkout@v7
  - uses: docker/build-push-action@v7
    with:
      secrets: |
        npm=${{ secrets.NPM_TOKEN }}
```

У Dockerfile: `RUN --mount=type=secret,id=npm …`. Через `build-args` не можна: значення лишається в історії образу, і його прочитає кожен, хто образ завантажить.

## 7. Сканування і походження

- **Trivy, Grype, Docker Scout** шукають відомі вразливості. Падати варто лише на критичних, що **мають** виправлення: інакше збірка залежить від чужих новин.
- `provenance` і `sbom` додають до образу свідчення: з якого коміту, яким workflow, з яких пакетів.
- `actions/attest-build-provenance` підписує це ключем GitHub, а `gh attestation verify oci://ghcr.io/acme/shop:1.4.0 --owner acme` перевіряє перед deploy.

Образ із незмінним кодом теж старіє: виправлення приходять у базовий образ. Щотижнева перебудова за розкладом із `pull: true` і `no-cache: true` їх підхоплює.

## 8. На pull request

Збирати, але не публікувати. PR із fork усе одно не має прав на запис:

```yaml
steps:
  - uses: actions/checkout@v7
  - uses: docker/setup-buildx-action@v4
  - uses: docker/build-push-action@v7
    with:
      push: ${{ github.event_name != 'pull_request' }}
      load: ${{ github.event_name == 'pull_request' }}
      tags: shop:test
      cache-from: type=gha
```

`load: true` кладе образ у локальний Docker, щоб його можна було запустити. Buildx сам цього не робить: `docker run shop:test` без `load` не знайде образу.

## 9. Кілька способів зрозуміти

- **Коміт і гілка.** Digest — хеш коміту, тег — гілка. Ви не кажете «поверни продакшн до `main`», ви кажете «до `a1b2c3d`».
- **Завод.** Workflow — лінія, `metadata-action` — етикетка, `digest` — серійний номер, attestation — сертифікат виробника.
- **Функція.** Образ = f(Dockerfile, контекст, базовий образ, час). Останні два аргументи приховані: базовий образ фіксують digest-ом, а час перебудови обирають самі.

## 10. Передбачте

1. `permissions: contents: read`, публікація в GHCR.

*Міркування:* `denied: permission_denied: write_package`. Потрібно `packages: write`.

2. Два jobs: `build` з `load: true`, `test` з `docker run`.

*Міркування:* `test` на іншій машині, образу там немає. Реєстр або `docker save` в артефакт.

3. `cache-to: type=gha` без `mode=max`, multi-stage Dockerfile.

*Міркування:* кешується лише фінальна стадія, довга стадія `build` збирається щоразу.

## 11. Типові помилки

| Помилка | Чому так | Як правильно |
|---|---|---|
| Deploy `:latest` | невідомо, що це | digest |
| Кеш ніколи не спрацьовує | `COPY . .` перед `npm ci` | порядок інструкцій |
| Образ для arm64 збирається годину | QEMU | рідний runner |
| Файли з попереднього кроку відсутні | контекст із Git | `context: .` |
| Токен у `build-args` | видно в історії | `secrets` |
| `invalid reference format` | великі літери в назві | `metadata-action` або нижній регістр |

## 12. Задачі

### Рівень 1

1. Яке право потрібне для публікації в GHCR?
2. Що повертає `build-push-action` і навіщо це deploy?
3. Чим `mode=max` відрізняється від `mode=min`?
4. Навіщо `load: true`?
5. Чому `latest` — погана адреса для deploy?

### Рівень 2

6. Які теги отримає образ для `v2.0.1` з прикладу?
7. Два образи в одному workflow, кеш `gha`. Що додати?
8. Передайте digest у job `deploy`.
9. Як перевірити образ на PR, не публікуючи?
10. Чому збірка в `docker build` без buildx не має кешу на новій машині?

### Рівень 3

11. Збірка arm64 через QEMU — 35 хв. Перебудуйте й оцініть.
12. Сканер знайшов критичну вразливість без виправлення. Чи валити збірку?
13. Образ не змінювали пів року. Чому його треба перебудовувати?
14. Як довести, що образ у продакшні зібрано саме вашим workflow?
15. Команда збирає окремий образ для staging і production через `build-arg ENV`. Критика й заміна.

## Відповіді

1. `packages: write`.
2. `digest`: точна незмінна адреса саме цього образу.
3. `max` зберігає шари всіх стадій, `min` — лише останньої.
4. Щоб зібраний образ з'явився в локальному Docker і його можна було запустити.
5. Тег рухомий: невідомо, що викладено, і нікуди відкочувати.
6. `sha-<хеш>`, `2.0.1`, `2.0`, `latest`.
7. Різні `scope`: `type=gha,scope=web`, `type=gha,scope=api`.
8. `outputs: digest: ${{ steps.build.outputs.digest }}`; у `deploy`: `needs: publish`, `ghcr.io/acme/shop@${{ needs.publish.outputs.digest }}`.
9. `push: false`, `load: true`, запустити й перевірити `/health`.
10. Локальний кеш лежить на диску, а диск нової машини порожній.
11. Matrix із `ubuntu-24.04-arm`, рідне збирання, потім `imagetools create`. Час близький до amd64: кілька хвилин.
12. Ні: виправити нічим, робота зупиниться. Зафіксувати виняток із датою перегляду й зменшити ризик іншим способом.
13. У базовому образі виправляють вразливості; старий їх зберігає.
14. Attestation: `gh attestation verify` звіряє підпис, репозиторій і workflow з digest.
15. Тестують один образ, викладають інший. Один образ, відмінності — змінними середовища під час запуску.
