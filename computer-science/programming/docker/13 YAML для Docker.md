# YAML для Docker

`compose.yaml`, маніфести Kubernetes, GitHub Actions — усе це YAML. Формат виглядає простим, але має власні правила типів, відступів і багаторядкових значень. Ця нотатка дає рівно стільки YAML, щоб читати й писати описи без вгадування, і показує пастки, через які порт перетворюється на число, а версія `3.10` — на `3.1`.

Пов'язані нотатки: [[02 Імперативний і декларативний підходи]], [[14 Docker Compose — основи]], [[15 Docker Compose — поглиблено]], [[26 Kubernetes після Docker]], [[Docker — зміст]].

---

## 1. Три будівельні блоки

YAML описує ті самі дані, що й JSON: словники, списки, прості значення.

```yaml
name: shop
port: 8080
debug: false
owner: null
tags:
  - web
  - api
limits:
  memory: 512M
  cpus: 1.5
```

Перетворимо на JSON, щоб побачити справжні типи:

```bash
docker run --rm -v "$PWD":/w:ro -w /w alpine sh -c 'apk add -q yq-go && yq -o json -I0 basic.yaml'
```

```text
{"name":"shop","port":8080,"debug":false,"owner":null,"tags":["web","api"],"limits":{"memory":"512M","cpus":1.5}}
```

Далі `yq` — це програма для читання YAML, встановлена локально.

| YAML | JSON |
|---|---|
| `ключ: значення` | поле об'єкта |
| `- елемент` | елемент масиву |
| вкладеність відступом | вкладеність дужками |
| `#` до кінця рядка | коментарів немає |

Правила:

- відступи — **лише пробіли**, табуляція заборонена; прийнято два;
- після двокрапки — обов'язковий пробіл: `port:8080` — це рядок, а не пара;
- елементи одного рівня мають однаковий відступ;
- JSON — теж дійсний YAML, тож `ports: ["80:80"]` і список через дефіс рівнозначні.

## 2. Кілька способів читати YAML

### Дерево тек

Відступ — вкладена тека. Щоб знати, де ви, підніміться очима до найближчого рядка з меншим відступом.

### Об'єкт JavaScript без дужок

```js
const compose = { services: { web: { image: 'nginx:alpine', ports: ['8080:80'] } } };
```

Той самий об'єкт. Коли заплуталися, запишіть його у JS.

### Анкета

Compose і Kubernetes — анкети з наперед відомими полями. YAML — папір, а які поля дозволено, визначає **схема**. Тому помилка буває двох видів: «зіпсовано папір» (синтаксис) і «такого поля немає» (схема).

### Ключовий приклад: знайти помилку

```yaml
services:
  web:
    image: nginx:alpine
   ports:
      - "8080:80"
```

```yaml
services:
  web:
    image: nginx:alpine
  ports:
    - "8080:80"
```

```yaml
services:
  web:
    image: nginx:alpine
    port:
      - "8080:80"
```

```bash
for i in 1 2 3; do echo "== broken$i"; docker compose -f broken$i.yaml config; done
```

```text
== broken1
yaml: line 4: did not find expected key
== broken2
services.ports must be a mapping
== broken3
validating /root/lab/broken3.yaml: services.web.port false schema
```

1. **Дерево**: у першому `ports` стоїть між рівнями — такої гілки немає, синтаксична помилка.
2. **Об'єкт**: у другому YAML правильний, але `ports` став **сусідом** `web`, тобто сервісом.
3. **Анкета**: у третьому місце правильне, а назви поля `port` у схемі не існує.

**Урок:** `docker compose config` ловить усі три. Перша перевірка після кожної зміни — саме він.

## 3. Рядки й лапки

| Запис | Поведінка |
|---|---|
| без лапок | тип вгадується, екранування немає |
| `'одинарні'` | буквально; апостроф подвоюють `''` |
| `"подвійні"` | діють `\n`, `\t`, `\"` |

Лапки **обов'язкові**, коли значення може прикинутися чимось іншим:

```yaml
version_plain: 3.10
version_quoted: "3.10"
zip_code: 01234
answer: no
country: NO
time: 22:22
hash: value #tail
hash_quoted: "value #tail"
glob: "*"
empty:
date: 2026-12-29
exp: 1e3
```

```bash
yq -o json types.yaml
```

```text
{
  "version_plain": 3.10,
  "version_quoted": "3.10",
  "zip_code": 1234,
  "answer": "no",
  "country": "NO",
  "time": "22:22",
  "hash": "value",
  "hash_quoted": "value #tail",
  "glob": "*",
  "empty": null,
  "date": "2026-12-29",
  "exp": 1e3
}
```

Значення `3.10` без лапок — **число**, і програма, що його прочитає, забуде нуль у кінці. Символ `#` після пробілу почав коментар. Порожнє значення — `null`. Подивімося, що дійде до контейнера через Compose:

```bash
printf 'services:\n  a:\n    image: alpine\n    environment:\n      PYTHON: 3.10\n      PYTHON_OK: "3.10"\n      ZIP: 01234\n      ZIP_OK: "01234"\n      ANSWER: no\n' > numbers.yaml
docker compose -f numbers.yaml run --rm a env 2>/dev/null | grep -E 'PYTHON|ZIP|ANSWER' | sort
```

```text
ANSWER=no
PYTHON=3.1
PYTHON_OK=3.10
ZIP=668
ZIP_OK=01234
```

`3.10` стало `3.1`, а індекс із нулем на початку — іншим числом: його прочитано у вісімковій системі.

Далі найхитріше: різні програми читають YAML за різними версіями стандарту. У YAML 1.1 слова `yes`, `no`, `on`, `off` — логічні значення, а `22:22` — число в шістдесятковій системі (1342). У YAML 1.2 — звичайні рядки. Compose і Kubernetes пройшли обидві епохи. Тому правило просте: **порти, версії, коди, `yes/no`, усе з `:` або `#` — у лапки.**

## 4. Порти: чому завжди в лапках

```yaml
services:
  web:
    image: nginx:alpine
    ports:
      - "8080:80"
      - "127.0.0.1:8443:443"
      - "53:53/udp"
      - target: 80
        published: "9090"
        protocol: tcp
```

```bash
docker compose -f ports.yaml config | sed -n '/ports/,/^[^ ]/p' | head -20
```

```text
    ports:
      - mode: ingress
        target: 80
        published: "8080"
        protocol: tcp
      - mode: ingress
        host_ip: 127.0.0.1
        target: 443
        published: "8443"
        protocol: tcp
      - mode: ingress
        target: 53
        published: "53"
        protocol: udp
      - mode: ingress
        target: 80
        published: "9090"
        protocol: tcp
networks:
```

`config` показує розгорнуту форму: коротка `"8080:80"` — лише скорочення для `target` і `published`.

## 5. Багаторядкові значення

```yaml
literal: |
  first line
  second line
folded: >
  one long
  sentence
strip: |-
  no newline at the end
keep: |+
  keeps trailing

next: x
```

```bash
yq -o json multi.yaml
```

```text
{
  "literal": "first line\nsecond line\n",
  "folded": "one long sentence\n",
  "strip": "no newline at the end",
  "keep": "keeps trailing\n\n",
  "next": "x"
}
```

| Знак | Дія |
|---|---|
| `\|` | зберегти переноси: скрипти, конфіги |
| `>` | склеїти рядки пробілами: довгі команди |
| `-` після знака | без переносу в кінці |
| `+` після знака | з усіма порожніми рядками |

У Compose:

```yaml
services:
  job:
    image: alpine
    command:
      - sh
      - -c
      - |
        echo "user: $$(whoami)"
        for i in 1 2; do echo "step $$i"; done
```

```bash
docker compose -f cmd.yaml run --rm job 2>/dev/null
```

```text
user: root
step 1
step 2
```

`$$` — захист від підстановки Compose: у контейнер дійде один `$`.

## 6. Список чи словник

Compose для деяких полів приймає обидві форми:

```yaml
environment:
  LOG_LEVEL: debug
  DEBUG: "true"

environment:
  - LOG_LEVEL=debug
  - DEBUG=true
```

Словник кращий: видно повтори, і він зручно зливається під час поєднання файлів. Але в ньому `DEBUG: true` без лапок — логічне значення, а змінна оточення буває лише рядком:

```bash
printf 'services:\n  a:\n    image: alpine\n    environment:\n      DEBUG: true\n      PORT: 3000\n' > bool.yaml
docker compose -f bool.yaml config --format json | jq -c .services.a.environment
printf 'services:\n  a:\n    image: alpine\n    environment:\n      - DEBUG: true\n' > mixed.yaml
docker compose -f mixed.yaml config
```

```text
{"DEBUG":"true","PORT":"3000"}
services.a.environment.[0]: unexpected type map[string]interface {}
```

Перший випадок Compose пробачив і перетворив на рядки; Kubernetes у такому місці поверне помилку. Другий — суміш списку зі словником, помилка в будь-якому інструменті.

Команда так само має дві форми:

```yaml
command: npm run start
command: ["npm", "run", "start"]
```

## 7. Якорі й злиття

Якір `&name` запам'ятовує вузол, `*name` вставляє його, `<<` зливає словник:

```yaml
x-common: &common
  image: alpine
  restart: unless-stopped
  environment: &env
    LOG_LEVEL: info

services:
  api:
    <<: *common
    command: echo api
  worker:
    <<: *common
    command: echo worker
    environment:
      <<: *env
      QUEUE: mail
```

```bash
docker compose -f anchors.yaml config --format json | jq -c '.services | map_values({restart, environment})'
```

```text
{"api":{"restart":"unless-stopped","environment":{"LOG_LEVEL":"info"}},"worker":{"restart":"unless-stopped","environment":{"LOG_LEVEL":"info","QUEUE":"mail"}}}
```

- Поля з префіксом `x-` Compose пропускає: зручне місце для заготовок.
- Злиття **неглибоке**: `environment` у `worker` замінив би весь словник, тому його зливають окремо через `*env`.
- Якорі діють лише в межах одного файлу.
- Kubernetes якорі розгортає, але поля `x-` не дозволяє; там для повторів є Kustomize і Helm.

## 8. Кілька документів

`---` розділяє документи в одному файлі. Kubernetes так зберігає пов'язані об'єкти разом; Compose документи одного файлу зливає.

## 9. Перевірка й редактор

```text
docker compose config              синтаксис, схема, підстановки
docker compose config --quiet      лише код завершення, для CI
yamllint compose.yaml              стиль
kubectl apply --dry-run=server     маніфести Kubernetes
```

У VS Code розширення YAML перевіряє за схемою під час набору й підказує назви полів. Для Compose схема під'єднується сама за іменем файлу.

## Передбачте

**1.** `image: node:24` і `image:node:24`. Чим відрізняються?

*Міркування:* у другому немає пробілу після двокрапки — це один рядок-скаляр, а не пара. Файл не розбереться як опис сервісу.

**2.** Чому `image: postgres:18` працює без лапок, хоч у значенні є двокрапка?

*Міркування:* роздільником є двокрапка **з пробілом**. Тут пробілу після неї немає, тож це звичайний рядок.

**3.** `command: echo "a" # note`. Що надрукується?

*Міркування:* ` #` починає коментар. Лише `a`.

## Типові помилки

| Помилка | Чому так думають | Як насправді |
|---|---|---|
| табуляція у відступі | «однаково виглядає» | синтаксична помилка |
| `python: 3.10` | версія | число 3.1 |
| `- "80:80"` на рівні `ports` чи глибше | обидва здаються дивними | обидва дозволені, але однаково в усьому списку |
| `$VAR` у `command` | розкриє контейнер | розкриє Compose; потрібно `$$VAR` |
| два однакові ключі | «об'єднаються» | помилка або діє останній |
| «`version: '3.8'` обов'язкова» | старі приклади | поле застаріле, Compose його ігнорує з попередженням |

## Шпаргалка

```yaml
map:
  key: value
list:
  - a
  - b
inline_map: { a: 1 }
inline_list: [1, 2]
quoted: "8080:80"
script: |
  line one
  line two
long: >-
  joined into
  one line
base: &base { a: 1 }
copy:
  <<: *base
  b: 2
```

## Задачі для закріплення

**Рівень 1. Прочитати**

1. Запишіть у JSON: `a: [1, "2"]`, `b: { c: null }`.
2. Чим `|` відрізняється від `>`?
3. Коли лапки обов'язкові? Назвіть чотири випадки.
4. Що робить `x-` на початку ключа в Compose?
5. Навіщо `$$`?

**Рівень 2. Знайти помилку**

6. `ports: 8080:80`
7. `environment: - A=1` в один рядок.
8. `volumes:` з елементом `-./data:/data`.
9. `healthcheck: test: curl localhost` в один рядок.
10. `tag: 1.20` у маніфесті, образ `app:1.2` не знайдено.

**Рівень 3. Написати**

11. Перекладіть об'єкт у YAML: `{services:{db:{image:'postgres:18',environment:{POSTGRES_DB:'app'},volumes:['pg:/var/lib/postgresql']}},volumes:{pg:null}}`.
12. Запишіть команду з трьох рядків bash для сервісу `migrate` без зайвих `&&`.
13. Винесіть спільні `restart`, `logging` і `networks` для чотирьох сервісів.
14. Одною командою дізнайтеся з CI, чи коректний `compose.yaml`.
15. Дістаньте з `compose.yaml` список усіх образів.

## Відповіді

**1.** `{"a":[1,"2"],"b":{"c":null}}`.

**2.** `|` зберігає переноси, `>` перетворює їх на пробіли.

**3.** Порти; версії на зразок `3.10`; `yes/no/on/off`; значення з ` #` або `: `; рядки, що починаються з `*`, `&`, `!`, `@`, `{`, `[`.

**4.** Позначає розширення: Compose не вважає його помилкою й нічого з ним не робить.

**5.** Екранує `$`, щоб змінну розкрив контейнер, а не Compose.

**6.** Потрібен список: `ports: ["8080:80"]`.

**7.** Дефіс списку має бути з нового рядка, або `environment: ["A=1"]`.

**8.** Після дефіса потрібен пробіл.

**9.** Два ключі в одному рядку не дозволено: вкладений — з нового рядка з відступом.

**10.** `1.20` — число, перетворилося на `1.2`. Лапки: `"1.20"`.

**11.**

```yaml
services:
  db:
    image: postgres:18
    environment:
      POSTGRES_DB: app
    volumes:
      - pg:/var/lib/postgresql
volumes:
  pg:
```

**12.**

```yaml
services:
  migrate:
    image: my/api
    command:
      - sh
      - -ec
      - |
        npm run wait-db
        npm run migrate
        npm run seed
```

`-e` зупиняє на першій помилці.

**13.**

```yaml
x-service: &service
  restart: unless-stopped
  networks: [app]
  logging:
    driver: json-file
    options: { max-size: 10m, max-file: "3" }

services:
  api:
    <<: *service
    image: my/api
```

**14.** `docker compose config --quiet`.

**15.** `docker compose config --images`.
