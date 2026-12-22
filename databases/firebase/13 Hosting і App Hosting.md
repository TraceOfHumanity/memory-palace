# Hosting і App Hosting

Firebase Hosting — хостинг статичних файлів на глобальному CDN з HTTPS, атомарними релізами, відкатом і каналами попереднього перегляду. Динамічні маршрути він передає Cloud Functions або Cloud Run. App Hosting — окремий продукт для застосунків з рендерингом на сервері (Next.js, Angular): збирає застосунок з GitHub, розгортає його на Cloud Run і ставить перед ним CDN. Нотатка пояснює конфігурацію `hosting` у `firebase.json`, порядок обробки запиту, переписування, перенаправлення, заголовки й кешування, чисті URL, односторінкові застосунки, зв'язку з функціями, зарезервовані адреси `/__/`, канали попереднього перегляду, кілька сайтів, а також App Hosting і вибір між продуктами.

Пов'язані нотатки: [[02 Firebase CLI і Emulator Suite|Firebase CLI і Emulator Suite]], [[12 Cloud Functions|Cloud Functions]], [[15 Моделювання даних і вартість|Моделювання даних і вартість]], [[16 Практика|Практика]], [[Firebase — зміст]].

---

## 1. Кілька способів зрозуміти Hosting

### Hosting — CDN для теки `public`

`firebase deploy --only hosting` завантажує вміст теки (зазвичай результат збирання: `dist`, `build`) і роздає його з вузлів CDN по всьому світу. Файл `public/about.html` доступний за `/about.html`. Сервера, який треба підтримувати, немає.

### Hosting — маршрутизатор перед застосунком

`firebase.json` описує, що робити з кожним шляхом: віддати файл, перенаправити, переписати на `index.html` односторінкового застосунку, передати функції чи сервісу Cloud Run, додати заголовки. Hosting — шар правил маршрутизації перед статикою й сервером.

### Hosting — історія релізів

Кожен деплой — новий незмінний реліз, який вмикається атомарно: користувачі бачать або повністю стару, або повністю нову версію. Попередній реліз можна повернути одним кліком, а гілку чи pull request — показати на окремому каналі з власною адресою.

### Ключовий приклад чотирма способами

Сайт з односторінковим застосунком, API на функції і старими адресами блогу.

```text
<h1>Home</h1>
```

```text
<h1>About</h1>
```

```text
body {}
```

```text
<h1>Not found</h1>
```

```json
{
  "hosting": {
    "public": "public",
    "ignore": ["firebase.json", "**/.*", "**/node_modules/**"],
    "cleanUrls": true,
    "trailingSlash": false,
    "redirects": [{ "source": "/old/:slug", "destination": "/blog/:slug", "type": 301 }],
    "rewrites": [
      { "source": "/api/**", "function": "api" },
      { "source": "**", "destination": "/index.html" }
    ],
    "headers": [
      { "source": "/assets/**", "headers": [{ "key": "Cache-Control", "value": "public, max-age=31536000, immutable" }] },
      { "source": "**/*.html", "headers": [{ "key": "Cache-Control", "value": "no-cache" }] }
    ]
  },
  "functions": { "source": "functions" },
  "emulators": {
    "hosting": { "port": 5080 },
    "functions": { "port": 5101 },
    "hub": { "port": 4430 },
    "logging": { "port": 4530 },
    "ui": { "enabled": false },
    "singleProjectMode": true
  }
}
```

```js
import { onRequest } from 'firebase-functions/v2/https';
export const api = onRequest((req, res) => res.json({ path: req.path, query: req.query }));
```

```json
{ "type": "module", "main": "index.js", "engines": { "node": "24" } }
```

```js
import { appendFileSync } from 'node:fs';
const base = 'http://127.0.0.1:5080';
for (const path of process.argv.slice(2)) {
  const r = await fetch(base + path, { redirect: 'manual' });
  const body = (await r.text()).trim().replace(/\s+/g, ' ').slice(0, 50);
  const parts = [path, r.status, r.headers.get('location'), r.headers.get('cache-control'), body].filter(x => x !== null && x !== '');
  appendFileSync('check.out', parts.join(' | ') + '\n');
}
```

```bash
rm -f check.out
npx firebase emulators:exec --only hosting,functions --project demo-lab "node check.mjs $*" > emulator.log 2>&1
cat check.out
```

```bash
bash serve.sh / /about /about.html /old/hello /dashboard/settings /api/users?id=7 /assets/app.css /logo.png
```

```text
/ | 200 | <h1>Home</h1>
/about | 200 | <h1>About</h1>
/about.html | 301 | /about | no-cache | Redirecting to /about
/old/hello | 301 | /blog/hello | Redirecting to /blog/hello
/dashboard/settings | 200 | <h1>Home</h1>
/api/users?id=7 | 200 | private | {"path":"/api/users","query":{"id":"7"}}
/assets/app.css | 200 | public, max-age=31536000, immutable | body {}
/logo.png | 200 | <h1>Home</h1>
```

1. **CDN для теки**: `/about` віддав `public/about.html`, `/assets/app.css` — файл зі своїм заголовком кешування.
2. **Маршрутизатор**: `/old/hello` перенаправлено на `/blog/hello`, `/api/users` передано функції `api`, а `/dashboard/settings` і навіть `/logo.png` (файлу немає) переписано на `index.html` — маршрути розбирає вже застосунок.
3. **Чисті URL**: `/about.html` перенаправляє на `/about`, бо `cleanUrls: true`.
4. **Заголовки за шляхом запиту**: `no-cache` отримав лише запит до `/about.html`; запити `/` і `/about` віддали HTML без цього заголовка, бо шаблон `**/*.html` порівнюється з шляхом запиту, а не з іменем файлу на диску.

## 2. Порядок обробки запиту

Hosting обробляє запит у фіксованому порядку і зупиняється на першому збігу:

1. Зарезервовані адреси `/__/*`.
2. Налаштовані `redirects`.
3. Точний збіг зі статичним файлом (з урахуванням `cleanUrls` і `trailingSlash`).
4. Налаштовані `rewrites` — у порядку переліку, перший збіг перемагає.
5. Власна сторінка `404.html` з кореня `public`.
6. Стандартна сторінка 404.

Головні наслідки:

- **Статичний файл перемагає переписування.** Правило `"**" → /index.html` не зачіпає наявних файлів (`/assets/app.css` віддається як є).
- **Перенаправлення перемагає файл**: `redirects` спрацьовують навіть для шляхів, де файл існує.
- **Загальне переписування `**` ховає 404**: будь-який відсутній файл отримує `index.html` зі статусом 200, і `404.html` не показується ніколи. Односторінковий застосунок сам показує «сторінку не знайдено».
- **Порядок у `rewrites` важливий**: `/api/**` має стояти перед `**`, інакше API ніколи не дістане запиту.

```json
{
  "hosting": {
    "public": "public",
    "rewrites": [{ "source": "/api/**", "function": "api" }]
  },
  "functions": { "source": "functions" },
  "emulators": {
    "hosting": { "port": 5080 },
    "functions": { "port": 5101 },
    "hub": { "port": 4430 },
    "logging": { "port": 4530 },
    "ui": { "enabled": false },
    "singleProjectMode": true
  }
}
```

```bash
bash serve.sh /about /about.html /dashboard /index.html
```

```text
/about | 404 | <h1>Not found</h1>
/about.html | 200 | <h1>About</h1>
/dashboard | 404 | <h1>Not found</h1>
/index.html | 200 | <h1>Home</h1>
```

Без `cleanUrls` і загального переписування `/about` — 404 (повертається вміст `404.html`), `/about.html` — файл, а `/index.html` і `/` — головна сторінка.

## 3. Перенаправлення, переписування, заголовки

| Розділ | Поля | Що робить |
|---|---|---|
| `redirects` | `source` або `regex`, `destination`, `type` (301, 302) | Відповідь з `Location`; браузер переходить на нову адресу |
| `rewrites` | `source` або `regex`, а також `destination`, `function`, `run` | Віддає інший вміст за тією самою адресою |
| `headers` | `source` або `regex`, `headers: [{ key, value }]` | Додає заголовки до відповідей, що відповідають шаблону |
| `cleanUrls` | `true` | `/about` віддає `about.html`, а `/about.html` перенаправляє на `/about` |
| `trailingSlash` | `true`, `false` | Примусово додає або прибирає `/` в кінці перенаправленням |
| `i18n` | `root` | Вміст за мовою й країною з `public/<root>/<lang>_<country>` |
| `appAssociation` | `AUTO`, `NONE` | Файли зв'язку застосунку для динамічних посилань і App Links |

Шаблони `source` — glob: `*` — один сегмент, `**` — будь-яка кількість сегментів, `{a,b}` — варіанти. Іменовані сегменти `:slug` і `:rest*` підставляються в `destination` перенаправлення.

```json
{
  "hosting": {
    "public": "public",
    "redirects": [
      { "source": "/docs/:page", "destination": "/guide/:page", "type": 301 },
      { "source": "/shop/:rest*", "destination": "https://shop.example.com/:rest", "type": 302 },
      { "regex": "^/u/(\\d+)$", "destination": "/users/:1", "type": 301 }
    ],
    "rewrites": [
      { "source": "/api/**", "function": "api" },
      { "source": "/promo{,/**}", "destination": "/about.html" }
    ],
    "headers": [
      { "source": "**/*.@(css|js)", "headers": [{ "key": "Cache-Control", "value": "public, max-age=600" }] },
      { "source": "**", "headers": [{ "key": "X-Frame-Options", "value": "DENY" }] }
    ]
  },
  "functions": { "source": "functions" },
  "emulators": {
    "hosting": { "port": 5080 },
    "functions": { "port": 5101 },
    "hub": { "port": 4430 },
    "logging": { "port": 4530 },
    "ui": { "enabled": false },
    "singleProjectMode": true
  }
}
```

```bash
bash serve.sh /docs/intro /shop/cart/items /u/42 /u/ann /promo /promo/winter /assets/app.css
```

```text
/docs/intro | 301 | /guide/intro | Redirecting to /guide/intro
/shop/cart/items | 302 | https://shop.example.com/cart/items | Redirecting to https://shop.example.com/cart/items
/u/42 | 301 | /users/42 | Redirecting to /users/42
/u/ann | 404 | <h1>Not found</h1>
/promo | 200 | <h1>About</h1>
/promo/winter | 200 | <h1>About</h1>
/assets/app.css | 200 | public, max-age=600 | body {}
```

## 4. Кешування

CDN кешує відповіді відповідно до `Cache-Control`. Для статичних файлів Hosting за замовчуванням ставить кешування на годину в браузері; при новому деплої кеш CDN скидається автоматично, але кеш браузерів — ні.

| Що | Заголовок |
|---|---|
| Файли з хешем у назві (`app.3f9a1c.js`) | `public, max-age=31536000, immutable` |
| `index.html` і HTML загалом | `no-cache` (перевіряти щоразу, щоб отримати нові посилання на бандли) |
| Відповідь функції, однакова для всіх | `public, max-age=60, s-maxage=600` — браузер хвилину, CDN 10 хвилин |
| Персональна відповідь | `private` або `no-store` |

- `s-maxage` діє лише на CDN, `max-age` — на браузер і CDN, якщо `s-maxage` не задано.
- Відповіді функцій і Cloud Run кешуються CDN Hosting лише якщо вони самі повертають `Cache-Control: public` з `max-age`/`s-maxage`. За замовчуванням — `private`.
- Ключ кешу — шлях і рядок запиту; заголовки `Authorization` і cookie, крім `__session`, до функції не передаються. Єдина cookie, що доходить до функції через Hosting, — `__session`.

```js
import { onRequest } from 'firebase-functions/v2/https';
export const api = onRequest((req, res) => {
  if (req.path.startsWith('/api/public')) res.set('Cache-Control', 'public, max-age=60, s-maxage=600');
  res.json({ path: req.path, query: req.query, cookie: req.get('cookie') ?? null });
});
```

```bash
bash serve.sh /api/public/news /api/me
```

```text
/api/public/news | 200 | public, max-age=60, s-maxage=600 | {"path":"/api/public/news","query":{},"cookie":""}
/api/me | 200 | private | {"path":"/api/me","query":{},"cookie":""}
```

## 5. Функції й Cloud Run за Hosting

```json
{
  "hosting": {
    "public": "dist",
    "rewrites": [
      { "source": "/api/**", "function": { "functionId": "api", "region": "europe-west1", "pinTag": true } },
      { "source": "/render/**", "run": { "serviceId": "ssr", "region": "europe-west1" } },
      { "source": "**", "destination": "/index.html" }
    ]
  }
}
```

- Переписування на функцію або Cloud Run дає API і серверний рендеринг під тим самим доменом, що й статика: без CORS, з одним сертифікатом і cookie.
- Функція отримує повний шлях (`/api/users`), а не відносний до правила, тож маршрутизатор Express усередині має враховувати префікс.
- `region` обов'язковий, якщо функція не в `us-central1`. `pinTag: true` прив'язує реліз Hosting до версії функції, задеплоєної разом з ним, і відкат Hosting відкочує й функцію.
- Межа часу запиту через Hosting — 60 секунд, навіть якщо функція може працювати довше.

## 6. Зарезервовані адреси

```bash
bash serve.sh /__/firebase/init.json /__/firebase/init.js
```

```text
/__/firebase/init.json | 200 | { "projectId": "demo-lab", "databaseURL": "https:/
/__/firebase/init.js | 200 | public, max-age=600 | if (typeof firebase === 'undefined') throw new Err
```

| Адреса | Що віддає |
|---|---|
| `/__/firebase/init.json` | Конфігурація вебзастосунку проєкту (`apiKey`, `projectId`, `authDomain`...) |
| `/__/firebase/init.js` | Скрипт, що ініціалізує застосунок з цією конфігурацією |
| `/__/firebase/<version>/firebase-*.js` | SDK з того самого домену |
| `/__/auth/handler` | Сторінка-обробник перенаправлень входу через провайдерів |

`init.json` дає змогу не вшивати конфігурацію в збірку: застосунок завантажує її при старті і працює з тим проєктом, на чий Hosting його задеплоєно. Конфігурація вебзастосунку не секретна: захист даних — правила безпеки й App Check, а не прихований `apiKey`.

## 7. Деплой, канали, сайти

| Команда | Що робить |
|---|---|
| `firebase deploy --only hosting` | Новий реліз на живому каналі |
| `firebase deploy --only hosting -m "release 42"` | Реліз з повідомленням в історії |
| `firebase hosting:channel:deploy pr-17 --expires 7d` | Канал попереднього перегляду з окремою адресою |
| `firebase hosting:channel:list` | Канали і їхні адреси |
| `firebase hosting:channel:delete pr-17` | Видалити канал |
| `firebase hosting:clone app:pr-17 app:live` | Перенести реліз з каналу на живий без повторного збирання |
| `firebase hosting:disable` | Зупинити роздачу сайту |
| `firebase target:apply hosting admin my-admin-site` | Прив'язати ціль до сайту для кількох сайтів у проєкті |

- **Канали попереднього перегляду** живуть на адресах `<site>--<channel>-<hash>.web.app`, мають термін дії (до 30 днів) і використовують ті самі функції, що й живий сайт, — бекенд у них не ізольований.
- **Відкат** — у консолі, вибір попереднього релізу з історії; файли не збираються заново.
- **Кілька сайтів** в одному проєкті (застосунок, адмінка, документація): `hosting` у `firebase.json` стає масивом з `target` у кожному елементі, а `.firebaserc` зберігає відповідність цілей і сайтів.
- **Власний домен** підключається в консолі: TXT-запис для підтвердження і A-записи або CNAME; сертифікат видається автоматично.
- GitHub Action `FirebaseExtended/action-hosting-deploy` деплоїть канал на кожен pull request і живий сайт після злиття.

## 8. App Hosting

App Hosting розгортає повностековий вебзастосунок з рендерингом на сервері:

- Під'єднується до репозиторію GitHub; кожен push у вибрану гілку запускає **rollout**: збирання через Cloud Build, образ у Artifact Registry, розгортання на Cloud Run, CDN перед ним.
- Розуміє фреймворки (Next.js, Angular) і сам налаштовує рендеринг на сервері, статичні ресурси й кешування, без власних `rewrites`.
- Конфігурація — `apphosting.yaml` у корені застосунку:

```text
runConfig:
  minInstances: 0
  maxInstances: 20
  concurrency: 80
  cpu: 1
  memoryMiB: 512
env:
  - variable: API_BASE_URL
    value: https://api.example.com
    availability: [BUILD, RUNTIME]
  - variable: STRIPE_KEY
    secret: stripeKey
```

- Секрети — із Secret Manager (`firebase apphosting:secrets:set`), середовища — окремими файлами `apphosting.<env>.yaml`.
- Бекенд створюють командою `firebase apphosting:backends:create` або в консолі; ручний rollout — `firebase apphosting:rollouts:create`.

| Потреба | Продукт |
|---|---|
| Статичний сайт, документація, SPA з клієнтським рендерингом | Hosting |
| SPA + кілька API-ендпоінтів | Hosting + `rewrites` на Cloud Functions |
| Next.js / Angular з рендерингом на сервері, ISR, серверними діями | App Hosting |
| Власний контейнер (будь-яка мова) під доменом сайту | Hosting + `rewrites` на Cloud Run |

## 9. Типові помилки в розумінні

| Хибне уявлення | Як насправді |
|---|---|
| Переписування `**` перехопить і наявні файли | Статичний файл перемагає `rewrites` |
| З правилом `**` → `index.html` працює `404.html` | Відсутні шляхи отримують `index.html` зі статусом 200 |
| Порядок `rewrites` не важливий | Перший збіг перемагає; `**` — останнім |
| Заголовок для `**/*.html` діє на `/about` при `cleanUrls` | Шаблон порівнюється з шляхом запиту |
| Якщо в емуляторі працює `/About`, то працюватиме і в хмарі | Емулятор на macOS бачить файли без урахування регістру, хмара — з урахуванням |
| Відповіді функцій кешуються CDN самі | Лише з `Cache-Control: public` і `max-age`/`s-maxage` |
| Функція за Hosting отримує всі cookie | Лише `__session` |
| `apiKey` у `init.json` — секрет | Ідентифікатор проєкту; захист — правила й App Check |
| Канал попереднього перегляду — ізольоване середовище | Статика окрема, функції й база спільні з живим сайтом |
| Новий деплой одразу оновлює всі браузери | Кеш CDN скидається, кеш браузерів — за `Cache-Control` |
| App Hosting — це Hosting з функціями | Окремий продукт: збирання з GitHub і Cloud Run для SSR-фреймворків |

## 10. Шпаргалка

| Що | Як |
|---|---|
| Тека | `"public": "dist"` |
| SPA | `"rewrites": [{ "source": "**", "destination": "/index.html" }]` |
| API | `{ "source": "/api/**", "function": "api" }` перед `**` |
| Cloud Run | `{ "source": "/ssr/**", "run": { "serviceId": "ssr" } }` |
| Перенаправлення | `{ "source": "/old/:slug", "destination": "/new/:slug", "type": 301 }` |
| Регулярний вираз | `{ "regex": "^/u/(\\d+)$", "destination": "/users/:1" }` |
| Заголовки | `{ "source": "/assets/**", "headers": [{ "key": "Cache-Control", "value": "..." }] }` |
| Чисті URL | `"cleanUrls": true` |
| Емулятор | `firebase emulators:start --only hosting` |
| Деплой | `firebase deploy --only hosting` |
| Канал | `firebase hosting:channel:deploy name --expires 7d` |
| Конфігурація SDK | `/__/firebase/init.json` |
| App Hosting | `apphosting.yaml`, `firebase apphosting:backends:create` |

## Задачі для закріплення

Задачі з `bash serve.sh` запускаються в теці `site/` з конфігурацією, наведеною в задачі; файли `public/` — з розділу 1. Відповідь — що виведе команда (шлях, статус, `Location`, `Cache-Control`, початок тіла).

### Рівень 1. Файли і порядок

```json
{
  "hosting": {
    "public": "public",
    "cleanUrls": true,
    "rewrites": [{ "source": "**", "destination": "/index.html" }]
  },
  "emulators": {
    "hosting": { "port": 5080 },
    "hub": { "port": 4430 },
    "logging": { "port": 4530 },
    "ui": { "enabled": false },
    "singleProjectMode": true
  }
}
```

```bash
rm -f check.out
npx firebase emulators:exec --only hosting --project demo-lab "node check.mjs $*" > emulator.log 2>&1
cat check.out
```

Задачі 1–10 використовують цю конфігурацію.

**1.** Що виведе команда?

```bash
bash serve.sh /about /assets/app.css
```

**2.** Що виведе команда?

```bash
bash serve.sh /no/such/page /no-such.js
```

**3.** Чому в задачі 2 відсутній `.js` повертає HTML зі статусом 200 і чим це небезпечно?

**4.** Що виведе команда?

```bash
bash serve.sh /404 /404.html
```

**5.** Що виведе команда?

```bash
bash serve.sh /about/ /assets/
```

**6.** Що виведе команда?

```bash
bash serve.sh "/about?ref=mail" "/?q=1"
```

**7.** Яку теку вказати в `public` для застосунку на Vite?

**8.** Що виведе команда?

```bash
bash serve.sh /ABOUT /About
```

**9.** Як зробити, щоб відсутні шляхи під `/assets/` повертали 404, а не `index.html`?

**10.** Чим `firebase deploy --only hosting` відрізняється від копіювання файлів на сервер через FTP?

### Рівень 2. Перенаправлення і переписування

```json
{
  "hosting": {
    "public": "public",
    "redirects": [
      { "source": "/blog/:year/:slug", "destination": "/posts/:slug", "type": 301 },
      { "source": "/about", "destination": "/team", "type": 302 },
      { "source": "/files/:rest*", "destination": "https://cdn.example.com/:rest", "type": 301 }
    ],
    "rewrites": [
      { "source": "/team", "destination": "/about.html" },
      { "source": "/help{,/**}", "destination": "/about.html" },
      { "source": "**", "destination": "/index.html" }
    ]
  },
  "emulators": {
    "hosting": { "port": 5080 },
    "hub": { "port": 4430 },
    "logging": { "port": 4530 },
    "ui": { "enabled": false },
    "singleProjectMode": true
  }
}
```

Задачі 11–20 використовують цю конфігурацію.

**11.** Що виведе команда?

```bash
bash serve.sh /blog/2026/hello /blog/hello
```

**12.** Що виведе команда?

```bash
bash serve.sh /about /team
```

**13.** Що виведе команда?

```bash
bash serve.sh /about.html
```

**14.** Чому `/about.html` з задачі 13 не перенаправлено на `/team`?

**15.** Що виведе команда?

```bash
bash serve.sh /files/img/a.png /files/
```

**16.** Що виведе команда?

```bash
bash serve.sh /help /help/faq/billing /helpdesk
```

**17.** Чим 301 відрізняється від 302 для пошукових систем і браузерів?

**18.** Чим перенаправлення відрізняється від переписування з погляду адресного рядка?

**19.** Як перенести весь сайт зі старого домену, зберігши шляхи?

**20.** Чому правило `"**"` у `rewrites` має бути останнім?

### Рівень 3. Заголовки і кешування

```json
{
  "hosting": {
    "public": "public",
    "cleanUrls": true,
    "headers": [
      { "source": "**", "headers": [{ "key": "X-Content-Type-Options", "value": "nosniff" }] },
      { "source": "/assets/**", "headers": [{ "key": "Cache-Control", "value": "public, max-age=31536000, immutable" }] },
      { "source": "**/*.@(html|json)", "headers": [{ "key": "Cache-Control", "value": "no-cache" }] },
      { "source": "/about", "headers": [{ "key": "Cache-Control", "value": "public, max-age=300" }] }
    ]
  },
  "emulators": {
    "hosting": { "port": 5080 },
    "hub": { "port": 4430 },
    "logging": { "port": 4530 },
    "ui": { "enabled": false },
    "singleProjectMode": true
  }
}
```

```js
const base = 'http://127.0.0.1:5080';
const { appendFileSync } = await import('node:fs');
for (const path of process.argv.slice(2)) {
  const r = await fetch(base + path, { redirect: 'manual' });
  appendFileSync('check.out', `${path} | ${r.status} | cache=${r.headers.get('cache-control')} | nosniff=${r.headers.get('x-content-type-options')}\n`);
}
```

```bash
rm -f check.out
npx firebase emulators:exec --only hosting --project demo-lab "node check-headers.mjs $*" > emulator.log 2>&1
cat check.out
```

Задачі 21–27 використовують цю конфігурацію.

**21.** Що виведе команда?

```bash
bash headers.sh /assets/app.css /about
```

**22.** Що виведе команда?

```bash
bash headers.sh /index.html /
```

**23.** Що виведе команда?

```bash
bash headers.sh /__/firebase/init.json
```

**24.** Чому для бандлів з хешем у назві ставлять `immutable` на рік, а для `index.html` — `no-cache`?

**25.** Функція за Hosting повертає однакову для всіх стрічку новин. Які заголовки поставити, щоб CDN кешував її 10 хвилин, а браузер — хвилину?

**26.** Чому персональна відповідь функції з `Cache-Control: public` — небезпечна?

**27.** Чому функція за Hosting не бачить cookie `token`, а бачить `__session`?

### Рівень 4. Функції за Hosting

```json
{
  "hosting": {
    "public": "public",
    "rewrites": [
      { "source": "/api/**", "function": "api" },
      { "source": "/hello", "function": "api" },
      { "source": "**", "destination": "/index.html" }
    ]
  },
  "functions": { "source": "functions" },
  "emulators": {
    "hosting": { "port": 5080 },
    "functions": { "port": 5101 },
    "hub": { "port": 4430 },
    "logging": { "port": 4530 },
    "ui": { "enabled": false },
    "singleProjectMode": true
  }
}
```

```bash
rm -f check.out
npx firebase emulators:exec --only hosting,functions --project demo-lab "node check.mjs $*" > emulator.log 2>&1
cat check.out
```

Задачі 31–35 використовують цю конфігурацію і функцію `api` з розділу 4.

**28.** Навіщо API і сайт під одним доменом, а не функція на власному URL?

**29.** Що змінює `pinTag: true` у переписуванні на функцію?

**30.** Функція працює до 9 хвилин. Чи можна викликати її через Hosting на повний час?

**31.** Що виведе команда?

```bash
bash serve.sh /api/v1/users /hello
```

**32.** Що виведе команда?

```bash
bash serve.sh "/api/search?q=cat"
```

**33.** Що виведе команда?

```bash
bash serve.sh /api/public/feed /api/private/feed
```

**34.** Застосунок Express у функції має маршрут `app.get('/users', ...)`. Чому запит `/api/users` через Hosting дає 404 і як це виправити?

**35.** Що виведе скрипт?

```js
try {
  const r = await fetch('http://127.0.0.1:5101/demo-lab/us-central1/api/v1/users');
  console.log(r.status);
} catch (e) {
  console.log(e.message, e.cause?.code);
}
```

**36.** Чому в задачі 35 запит упав, хоча функція `api` існує?

**37.** Як розгорнути сайт `app` і адмінку `admin` з одного репозиторію?

**38.** Чим канал попереднього перегляду корисний для рев'ю pull request і чого він не ізолює?

**39.** Як відкотити невдалий реліз Hosting і що станеться з функціями?

**40.** Які записи DNS потрібні для власного домену і хто видає сертифікат?

### Рівень 5. Практика

**41.** Напишіть `firebase.json` для SPA з API на функції `api` у регіоні `europe-west1`, кешуванням бандлів на рік і `no-cache` для HTML.

**42.** Напишіть перенаправлення для міграції блогу: `/blog/YYYY/MM/slug` → `/articles/slug`, і перевірте його.

**43.** Напишіть функцію, яку викликає Hosting, з кешуванням на CDN на 5 хвилин, і перевірте заголовок через емулятор.

**44.** Напишіть конфігурацію заголовків безпеки: CSP, HSTS, `X-Frame-Options`, `Referrer-Policy`.

**45.** Напишіть ініціалізацію вебзастосунку через `/__/firebase/init.json`.

**46.** Опишіть workflow GitHub Actions: канал на кожен pull request і живий деплой після злиття.

**47.** Опишіть, як мігрувати SPA на Next.js з рендерингом на сервері: що лишиться на Hosting, що піде в App Hosting.

**48.** Напишіть `apphosting.yaml` для production з мінімум одним екземпляром і секретом бази даних.

**49.** Поясніть, як виявити, що користувачі бачать стару версію сайту після деплою, і як це виправити.

**50.** Складіть чек-лист `firebase.json` перед першим деплоєм з п'яти пунктів.

### Відповіді

**1.**

```text
/about | 200 | <h1>About</h1>
/assets/app.css | 200 | body {}
```

**2.**

```text
/no/such/page | 200 | <h1>Home</h1>
/no-such.js | 200 | <h1>Home</h1>
```

**3.** Загальне переписування `**` віддає `index.html` на будь-який відсутній шлях. Браузер, що просить зниклий бандл (наприклад, після деплою зі старої вкладки), отримає HTML замість JavaScript з кодом 200: помилка синтаксису, біла сторінка, і кеш може запам'ятати «вдалу» відповідь. Шляхи ресурсів виключають з переписування окремим правилом або обмежують його `source`.

**4.**

```text
/404 | 404 | <h1>Not found</h1>
/404.html | 301 | /404 | Redirecting to /404
```

**5.**

```text
/about/ | 200 | <h1>Home</h1>
/assets/ | 200 | <h1>Home</h1>
```

**6.**

```text
/about?ref=mail | 200 | <h1>About</h1>
/?q=1 | 200 | <h1>Home</h1>
```

Рядок запиту не впливає на вибір файлу.

**7.** `dist` — тека, куди Vite кладе збірку (`npm run build`). Hosting роздає лише результат збирання, а не вихідний код.

**8.**

```text
/ABOUT | 200 | <h1>About</h1>
/About | 200 | <h1>About</h1>
```

Емулятор знайшов `about.html`, бо файлова система macOS за замовчуванням не розрізняє регістр. У хмарі шляхи Hosting чутливі до регістру: `/ABOUT` там — інший шлях без файлу, і спрацювало б переписування на `index.html`. Тому локальна перевірка не ловить помилок регістру в посиланнях; імена файлів і посилань тримають у нижньому регістрі.

**9.** Обмежити переписування: `{ "source": "!/assets/**", "destination": "/index.html" }` (glob із запереченням) або спершу правило для `/assets/**` на неіснуючий файл, щоб воно дійшло до 404. Найпростіше — `regex`: `{ "regex": "^/(?!assets/).*", "destination": "/index.html" }`.

**10.** Деплой — атомарний реліз: усі файли версії завантажуються, і лише потім живий сайт перемикається на неї; немає моменту, коли половина файлів нова. Кожен реліз зберігається в історії і відкочується, кеш CDN скидається автоматично, HTTPS налаштовано. FTP змінює файли по одному на живому сервері.

**11.**

```text
/blog/2026/hello | 301 | /posts/hello | Redirecting to /posts/hello
/blog/hello | 200 | <h1>Home</h1>
```

`:year/:slug` вимагає двох сегментів; `/blog/hello` не підійшов і дістався загального переписування.

**12.**

```text
/about | 302 | /team | Redirecting to /team
/team | 200 | <h1>About</h1>
```

**13.**

```text
/about.html | 200 | <h1>About</h1>
```

**14.** Перенаправлення порівнюються з шляхом запиту як є: `/about.html` не дорівнює `/about`, а `cleanUrls` у цій конфігурації вимкнено, тож файл знайдено напряму.

**15.**

```text
/files/img/a.png | 301 | https://cdn.example.com/img/a.png | Redirecting to https://cdn.example.com/img/a.png
/files/ | 200 | <h1>Home</h1>
```

**16.**

```text
/help | 200 | <h1>About</h1>
/help/faq/billing | 200 | <h1>About</h1>
/helpdesk | 200 | <h1>Home</h1>
```

`{,/**}` — «нічого або будь-які підшляхи», тож `/helpdesk` не підходить.

**17.** 301 — постійне перенаправлення: пошукові системи переносять рейтинг на нову адресу, браузери кешують його надовго. 302 — тимчасове: стара адреса лишається в індексі, браузер щоразу питає сервер. Для міграцій — 301, для акцій і A/B — 302.

**18.** Перенаправлення змінює адресу в браузері: сервер відповідає 301/302 з `Location`, і браузер робить новий запит. Переписування віддає інший вміст за тією самою адресою: користувач бачить у рядку `/team`, а отримує `about.html`.

**19.** Підключити старий домен до того самого проєкту і додати перенаправлення з шаблоном усього шляху на новий домен: `{ "source": "/:path*", "destination": "https://new.example.com/:path", "type": 301 }` — у старому сайті. Якщо старий домен — окремий сайт Hosting, перенаправлення роблять у його конфігурації або в налаштуваннях домену в консолі (опція «redirect to another domain»).

**20.** `rewrites` перевіряються в порядку переліку, перший збіг перемагає. `**` підходить під будь-який шлях, тож усе, що стоїть після нього, ніколи не спрацює.

**21.**

```text
/assets/app.css | 200 | cache=public, max-age=31536000, immutable | nosniff=nosniff
/about | 200 | cache=public, max-age=300 | nosniff=nosniff
```

Для `/about` спрацювали обидва правила за шляхом: `**` додав `nosniff`, `/about` — `max-age=300`. Шаблон `**/*.@(html|json)` до `/about` не підійшов.

**22.**

```text
/index.html | 301 | cache=no-cache | nosniff=nosniff
/ | 200 | cache=null | nosniff=nosniff
```

**23.**

```text
/__/firebase/init.json | 200 | cache=no-cache | nosniff=nosniff
```

Заголовки з `headers` застосовуються і до зарезервованих адрес: `init.json` отримав `no-cache` з правила `**/*.@(html|json)` і `nosniff` з правила `**`.

**24.** Хеш у назві змінюється при кожній зміні вмісту: новий бандл — новий файл, тож старий можна кешувати вічно. `index.html` завжди має одну адресу і містить посилання на актуальні бандли; якщо закешувати його, браузер завантажуватиме старі бандли після деплою. `no-cache` змушує перевіряти `index.html` щоразу (з `ETag` це дешево).

**25.** `res.set('Cache-Control', 'public, max-age=60, s-maxage=600')`: `s-maxage` — для CDN Hosting, `max-age` — для браузера.

**26.** CDN закешує відповідь першого користувача і віддасть її всім наступним за тим самим шляхом — дані одного користувача побачать інші. Персональні відповіді — з `private` або `no-store`.

**27.** CDN Hosting не передає до функцій cookie, крім `__session`, щоб кеш не дробився на варіанти за cookie. Сесію для функцій зберігають саме в `__session`.

**28.** Один домен — немає CORS і preflight-запитів, cookie `__session` доходить до API, один сертифікат, а відповіді API можна кешувати на тому самому CDN. Адреси функцій не світяться в коді клієнта і можуть змінюватися без його оновлення.

**29.** Реліз Hosting прив'язується до конкретної версії функції, задеплоєної разом з ним. Відкат релізу Hosting повертає і ту версію функції; канали попереднього перегляду викликають свою версію функції, а не живу.

**30.** Ні: запити через Hosting обриваються через 60 секунд. Довгі операції запускають асинхронно (черга задач, Pub/Sub) і повертають клієнту ID, або викликають функцію напряму за її URL.

**31.**

```text
/api/v1/users | 200 | private | {"path":"/api/v1/users","query":{},"cookie":""}
/hello | 200 | private | {"path":"/hello","query":{},"cookie":""}
```

**32.**

```text
/api/search?q=cat | 200 | private | {"path":"/api/search","query":{"q":"cat"},"cookie"
```

**33.**

```text
/api/public/feed | 200 | public, max-age=60, s-maxage=600 | {"path":"/api/public/feed","query":{},"cookie":""}
/api/private/feed | 200 | private | {"path":"/api/private/feed","query":{},"cookie":""
```

**34.** Hosting передає функції повний шлях `/api/users`, а маршрут описано для `/users`. Виправлення — монтувати роутер під префіксом (`app.use('/api', router)`) або описувати маршрути з `/api`.

**35.**

```text
fetch failed ECONNREFUSED
```

**36.** Задача запускається без емуляторів: `serve.sh` піднімає їх лише на час своєї команди. Поза `emulators:exec` порт 5101 ніхто не слухає, тож `fetch` падає. Функцію перевіряють або через `serve.sh`, або в запущених `emulators:start`.

**37.** Два сайти в одному проєкті (`firebase hosting:sites:create my-admin`), цілі `firebase target:apply hosting app my-app` і `firebase target:apply hosting admin my-admin`, а в `firebase.json` — масив `hosting` з елементами `{ "target": "app", "public": "apps/web/dist", ... }` і `{ "target": "admin", "public": "apps/admin/dist", ... }`. Деплой однієї — `firebase deploy --only hosting:admin`.

**38.** Кожен pull request отримує власну адресу з його версією фронтенду: рецензент і дизайнер бачать зміни наживо, без локального запуску, а канал зникає після терміну дії. Функції, база, Auth і Storage — спільні з живим проєктом (якщо не використано `pinTag`, і навіть тоді дані спільні), тож для перевірки змін бекенду потрібен окремий проєкт staging.

**39.** У консолі Hosting → історія релізів → «Rollback» на попередній реліз: файли не збираються, перемикання атомарне. Функції відкочуються, лише якщо в переписуванні стоїть `pinTag: true`; інакше Hosting продовжує викликати поточну версію функції, і її відкочують окремим деплоєм.

**40.** TXT-запис для підтвердження володіння і A-записи на IP Hosting для кореневого домену (або CNAME для піддомену). Сертифікат SSL видає і поновлює Firebase автоматично після перевірки DNS; на це потрібен час від хвилин до доби.

**41.**

```json
{
  "hosting": {
    "public": "dist",
    "ignore": ["firebase.json", "**/.*", "**/node_modules/**"],
    "rewrites": [
      { "source": "/api/**", "function": { "functionId": "api", "region": "europe-west1" } },
      { "source": "**", "destination": "/index.html" }
    ],
    "headers": [
      { "source": "/assets/**", "headers": [{ "key": "Cache-Control", "value": "public, max-age=31536000, immutable" }] },
      { "source": "**/*.html", "headers": [{ "key": "Cache-Control", "value": "no-cache" }] },
      { "source": "/", "headers": [{ "key": "Cache-Control", "value": "no-cache" }] }
    ]
  }
}
```

Окреме правило для `/`, бо шаблон `**/*.html` не підходить до шляху запиту головної сторінки; для маршрутів SPA (`/dashboard`) так само варто додати `no-cache` до шаблону, що їх покриває.

**42.**

```json
{
  "hosting": {
    "public": "public",
    "redirects": [{ "regex": "^/blog/\\d{4}/\\d{2}/([^/]+)/?$", "destination": "/articles/:1", "type": 301 }]
  },
  "emulators": {
    "hosting": { "port": 5080 },
    "hub": { "port": 4430 },
    "logging": { "port": 4530 },
    "ui": { "enabled": false },
    "singleProjectMode": true
  }
}
```

```bash
rm -f check.out
npx firebase emulators:exec --only hosting --project demo-lab "node check.mjs $*" > emulator.log 2>&1
cat check.out
```

```bash
bash serve.sh /blog/2026/12/firebase-rules /blog/2026/12/firebase-rules/ /blog/26/1/x
```

```text
/blog/2026/12/firebase-rules | 301 | /articles/firebase-rules | Redirecting to /articles/firebase-rules
/blog/2026/12/firebase-rules/ | 301 | /articles/firebase-rules | Redirecting to /articles/firebase-rules
/blog/26/1/x | 404 | <h1>Not found</h1>
```

**43.**

```js
import { onRequest } from 'firebase-functions/v2/https';
export const api = onRequest((req, res) => {
  if (req.path.startsWith('/api/public')) res.set('Cache-Control', 'public, max-age=60, s-maxage=300');
  res.json({ path: req.path, query: req.query, cookie: req.get('cookie') ?? null });
});
```

```json
{
  "hosting": {
    "public": "public",
    "rewrites": [{ "source": "/api/**", "function": "api" }]
  },
  "functions": { "source": "functions" },
  "emulators": {
    "hosting": { "port": 5080 },
    "functions": { "port": 5101 },
    "hub": { "port": 4430 },
    "logging": { "port": 4530 },
    "ui": { "enabled": false },
    "singleProjectMode": true
  }
}
```

```bash
rm -f check.out
npx firebase emulators:exec --only hosting,functions --project demo-lab "node check.mjs $*" > emulator.log 2>&1
cat check.out
```

```bash
bash serve.sh /api/public/prices /api/account
```

```text
/api/public/prices | 200 | public, max-age=60, s-maxage=300 | {"path":"/api/public/prices","query":{},"cookie":"
/api/account | 200 | private | {"path":"/api/account","query":{},"cookie":""}
```

**44.**

```json
{
  "hosting": {
    "public": "dist",
    "headers": [{
      "source": "**",
      "headers": [
        { "key": "Content-Security-Policy", "value": "default-src 'self'; script-src 'self' https://apis.google.com; connect-src 'self' https://*.googleapis.com https://*.firebaseio.com wss://*.firebaseio.com; img-src 'self' data: https://firebasestorage.googleapis.com; frame-src https://*.firebaseapp.com" },
        { "key": "Strict-Transport-Security", "value": "max-age=31536000; includeSubDomains; preload" },
        { "key": "X-Frame-Options", "value": "DENY" },
        { "key": "Referrer-Policy", "value": "strict-origin-when-cross-origin" },
        { "key": "X-Content-Type-Options", "value": "nosniff" }
      ]
    }]
  }
}
```

CSP перелічує домени, до яких звертаються SDK Firebase (Auth, Firestore, Realtime Database, Storage); `frame-src` потрібен для входу через провайдерів у спливному вікні.

**45.**

```js
import { initializeApp } from 'firebase/app';

export async function boot(origin = '') {
  const config = await fetch(`${origin}/__/firebase/init.json`).then(r => r.json());
  return initializeApp(config);
}
```

```js
import { appendFileSync } from 'node:fs';
import { boot } from './public/boot.mjs';
const app = await boot('http://127.0.0.1:5080');
appendFileSync('check.out', `${app.options.projectId} ${typeof app.options.apiKey}\n`);
process.exit(0);
```

```bash
rm -f check.out
npx firebase emulators:exec --only hosting --project demo-lab "node boot-check.mjs" > emulator.log 2>&1
cat check.out
```

```text
demo-lab string
```

**46.** Workflow `on: pull_request`: checkout, `npm ci`, `npm run build`, крок `FirebaseExtended/action-hosting-deploy@v0` з `repoToken`, `firebaseServiceAccount` (секрет репозиторію) і `projectId` — він деплоїть канал `pr-<номер>` і коментує pull request адресою. Workflow `on: push` у `main`: те саме з `channelId: live`. Сервісний обліковий запис має лише роль для деплою Hosting; тести й лінтер — перед деплоєм у тому самому workflow.

**47.** Застосунок переїжджає в App Hosting: бекенд, під'єднаний до репозиторію, `apphosting.yaml` з ресурсами й секретами, рендеринг на сервері і статика Next.js обслуговуються ним. На Hosting лишаються сайти без SSR (документація, лендинг) і, за потреби, перенаправлення зі старих адрес. Cloud Functions, що були API для SPA, лишаються або переносяться в серверні маршрути Next.js. Домен перепідключають до бекенду App Hosting.

**48.**

```text
runConfig:
  minInstances: 1
  maxInstances: 50
  concurrency: 100
  cpu: 2
  memoryMiB: 1024
env:
  - variable: NODE_ENV
    value: production
    availability: [BUILD, RUNTIME]
  - variable: DATABASE_URL
    secret: databaseUrl
    availability: [RUNTIME]
```

Секрет створюють командою `firebase apphosting:secrets:set databaseUrl`; він доступний лише під час виконання, не в збірці.

**49.** Ознаки: помилки завантаження старих бандлів у журналах клієнта, звернення до вже видалених API. Причина — закешований браузером `index.html` або сервіс-воркер, що віддає стару оболонку. Виправлення: `no-cache` на HTML і маршрути SPA, хеші в іменах бандлів, перевірка версії застосунку (поле в `init`-запиті або `version.json` з `no-cache`) з пропозицією оновити сторінку, оновлення сервіс-воркера при новій версії.

**50.** `public` вказує на теку збірки, а не на вихідний код, і `ignore` не пропускає приватних файлів. `rewrites` у правильному порядку: API перед загальним `**`, `region` для функцій поза `us-central1`. Кешування: `immutable` для хешованих ресурсів, `no-cache` для HTML і маршрутів SPA. Заголовки безпеки на `**`. Перевірка в емуляторі Hosting ключових шляхів: головна, маршрут SPA, API, відсутній ресурс, старі адреси з перенаправленнями.
