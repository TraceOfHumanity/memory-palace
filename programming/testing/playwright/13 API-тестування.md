# API-тестування

Playwright уміє не лише керувати браузером, а й надсилати HTTP-запити напряму — без сторінки, без рендера, за мілісекунди. Це дає три речі: тести самого API (статуси, тіла, заголовки, помилки), швидку підготовку даних для тестів інтерфейсу (створити замовлення запитом, а не кліками) і перевірку, що інтерфейс і сервер узгоджені. Нотатка пояснює фікстуру `request` і `APIRequestContext`, методи й опції запитів, роботу з відповіддю, перевірку схем і помилок, окремі контексти з власними заголовками, повний цикл CRUD, поєднання API з інтерфейсом, налаштування проєкту для API-тестів і типові пастки.

Пов'язані нотатки: [[09 Фікстури|Фікстури]], [[11 Мережа|Мережа]], [[12 Автентифікація і стан|Автентифікація і стан]], [[Playwright — зміст]].

---

## 1. Кілька способів зрозуміти API-тест

### API-тест — розмова без посередника

Тест інтерфейсу говорить із сервером через сторінку: клік → JavaScript → `fetch` → відповідь → DOM → перевірка. API-тест прибирає посередника: запит → відповідь → перевірка. Менше рухомих частин — швидше, стабільніше, точніше повідомлення про помилку.

### API-тест — перевірка контракту

API — обіцянка: «`POST /api/tasks` з назвою повертає 201, `id` і заголовок `location`; без назви — 422». Тест фіксує цю обіцянку. Коли розробник змінить відповідь, тест покаже, що обіцянку порушено, — раніше, ніж це помітить фронтенд чи інший сервіс.

### API — службовий вхід для тестів інтерфейсу

Щоб перевірити екран «завдання виконано», не треба створювати завдання через три форми. Запит створює його за 5 мс, тест інтерфейсу відкриває сторінку і перевіряє лише те, заради чого написаний.

### Ключовий приклад чотирма способами

Сервіс завдань: `GET/POST /api/tasks`, `GET/PATCH/DELETE /api/tasks/:id`; запити, що змінюють дані, вимагають заголовка `x-api-key`. Сторінка `/tasks.html` показує список.

```js
import http from 'node:http';

const port = Number(process.env.PORT ?? 3000);
let nextId = 3;
const tasks = new Map([
  [1, { id: 1, title: 'Buy milk', done: false }],
  [2, { id: 2, title: 'Write tests', done: true }],
]);

const send = (res, status, body, headers = {}) => {
  res.writeHead(status, { 'content-type': 'application/json', ...headers });
  res.end(body === undefined ? '' : JSON.stringify(body));
};

const readJson = req => new Promise((resolve, reject) => {
  let data = '';
  req.on('data', chunk => (data += chunk));
  req.on('end', () => {
    try { resolve(data ? JSON.parse(data) : {}); } catch (error) { reject(error); }
  });
});

const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Tasks</title></head><body>
<h1>Tasks</h1><ul aria-label="Tasks"></ul>
<script>
fetch('/api/tasks').then(r => r.json()).then(list => {
  document.querySelector('ul').replaceChildren(...list.map(t => Object.assign(document.createElement('li'), { textContent: (t.done ? '✔ ' : '') + t.title })));
});
</script></body></html>`;

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/tasks.html') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return res.end(page);
    }
    if (url.pathname === '/api/health') return send(res, 200, { status: 'ok' });
    if (url.pathname === '/old-tasks') return send(res, 301, undefined, { location: '/api/tasks' });
    if (url.pathname === '/api/upload' && req.method === 'POST') {
      let size = 0;
      req.on('data', chunk => (size += chunk.length));
      req.on('end', () => send(res, 200, { contentType: req.headers['content-type'].split(';')[0], size }));
      return;
    }
    const match = /^\/api\/tasks(?:\/(\d+))?$/.exec(url.pathname);
    if (!match) return send(res, 404, { error: 'not found' });
    const id = match[1] && Number(match[1]);
    const write = req.method !== 'GET' && req.method !== 'HEAD';
    if (write && req.headers['x-api-key'] !== 'test-key') return send(res, 401, { error: 'missing or invalid api key' });

    if (!id && (req.method === 'GET' || req.method === 'HEAD')) {
      let list = [...tasks.values()];
      if (url.searchParams.has('done')) list = list.filter(t => String(t.done) === url.searchParams.get('done'));
      return send(res, 200, list, { 'x-total-count': String(list.length) });
    }
    if (!id && req.method === 'POST') {
      let body;
      try { body = await readJson(req); } catch { return send(res, 400, { error: 'invalid json' }); }
      if (typeof body.title !== 'string' || !body.title.trim()) return send(res, 422, { error: 'title is required' });
      const task = { id: nextId++, title: body.title.trim(), done: Boolean(body.done) };
      tasks.set(task.id, task);
      return send(res, 201, task, { location: `/api/tasks/${task.id}` });
    }
    const task = tasks.get(id);
    if (!task) return send(res, 404, { error: `task ${id} not found` });
    if (req.method === 'GET') return send(res, 200, task);
    if (req.method === 'PATCH') {
      Object.assign(task, await readJson(req));
      return send(res, 200, task);
    }
    if (req.method === 'DELETE') {
      tasks.delete(id);
      return send(res, 204);
    }
    send(res, 405, { error: 'method not allowed' });
  })
  .listen(port);
```

```ts
import { defineConfig } from '@playwright/test';

const port = Number(process.env.PORT ?? 3000);

export default defineConfig({
  testDir: './tests',
  reporter: 'list',
  workers: 1,
  use: { baseURL: `http://localhost:${port}` },
  webServer: { command: 'node app/server.mjs', url: `http://localhost:${port}/api/health` },
});
```

Задача: переконатися, що створене завдання з'являється в списку.

**1. Через інтерфейс і перевірку сторінки:**

```ts
import { test, expect } from '@playwright/test';

test('list on the page', async ({ page }) => {
  await page.goto('/tasks.html');
  await expect(page.getByRole('listitem')).toHaveText(['Buy milk', '✔ Write tests']);
});
```

```text
✓ list on the page
```

Створити завдання з інтерфейсу неможливо — форми немає. І навіть якби була, тест перевіряв би і форму, і список.

**2. `fetch` з Node:**

```ts
import { test, expect } from '@playwright/test';

test('plain fetch', async ({ baseURL }) => {
  const response = await fetch(`${baseURL}/api/tasks`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': 'test-key' },
    body: JSON.stringify({ title: 'Call mom' }),
  });
  console.log(response.status, (await response.json()).title);
});
```

```text
▶ 201 Call mom
✓ plain fetch
```

Працює, але без `baseURL`, без спільних заголовків, без запису в trace і без перевірки `toBeOK`.

**3. Фікстура `request`:**

```ts
import { test, expect } from '@playwright/test';

test('create and list', async ({ request }) => {
  const created = await request.post('/api/tasks', {
    headers: { 'x-api-key': 'test-key' },
    data: { title: 'Call mom' },
  });
  await expect(created).toBeOK();
  const task = await created.json();
  console.log(created.status(), task, created.headers()['location']);

  const list = await request.get('/api/tasks');
  expect(await list.json()).toContainEqual(task);
});
```

```text
▶ 201 { id: 3, title: 'Call mom', done: false } /api/tasks/3
✓ create and list
```

**4. API для підготовки, сторінка для перевірки:**

```ts
import { test, expect } from '@playwright/test';

test('created task is visible on the page', async ({ request, page }) => {
  const response = await request.post('/api/tasks', {
    headers: { 'x-api-key': 'test-key' },
    data: { title: 'Pay rent', done: true },
  });
  const { id } = await response.json();

  await page.goto('/tasks.html');
  await expect(page.getByRole('listitem').filter({ hasText: 'Pay rent' })).toHaveText('✔ Pay rent');

  await request.delete(`/api/tasks/${id}`, { headers: { 'x-api-key': 'test-key' } });
});
```

```text
✓ created task is visible on the page
```

Дані створено запитом, перевірено — інтерфейс, прибрано — знову запитом.

## 2. `request` і `APIRequestContext`

| Звідки | Що це | Cookies |
|---|---|---|
| фікстура `request` | контекст запитів тесту з опціями `use` (`baseURL`, `extraHTTPHeaders`, `httpCredentials`, `storageState`, `ignoreHTTPSErrors`, `proxy`) | власні |
| `page.request`, `context.request` | запити від імені браузерного контексту | спільні з контекстом |
| `request.newContext({...})` з `@playwright/test` | окремий контекст з власними опціями, напр. для іншого сервісу | власні; закривати `dispose()` |

Тест, який використовує лише `request`, не запускає браузер:

```ts
import { test, expect } from '@playwright/test';

test('health check without a browser', async ({ request }) => {
  const started = Date.now();
  const response = await request.get('/api/health');
  await expect(response).toBeOK();
  console.log(await response.json(), 'fast:', Date.now() - started < 500);
});
```

```text
▶ { status: 'ok' } fast: true
✓ health check without a browser
```

## 3. Запити

| Метод | |
|---|---|
| `request.get(url, options)` | `GET` |
| `request.post(url, options)` | `POST` |
| `request.put`, `request.patch`, `request.delete`, `request.head` | відповідні методи |
| `request.fetch(urlOrRequest, { method, ... })` | довільний метод або повтор перехопленого `Request` |

| Опція | Зміст |
|---|---|
| `params` | рядок запиту: `{ done: true, page: 2 }` → `?done=true&page=2` |
| `headers` | заголовки цього запиту |
| `data` | тіло: об'єкт → JSON з `content-type: application/json`; `Buffer` — як є; рядок — як є, але при JSON-типі невалідний JSON-рядок серіалізується |
| `form` | `application/x-www-form-urlencoded` |
| `multipart` | `multipart/form-data`, зокрема файли `{ name, mimeType, buffer }` |
| `timeout` | тайм-аут запиту, мс |
| `failOnStatusCode` | кинути помилку на статус ≥ 400 |
| `maxRedirects` | скільки переадресацій виконати (0 — жодної) |
| `ignoreHTTPSErrors` | ігнорувати помилки сертифіката |

```ts
import { test, expect } from '@playwright/test';

test('request options', async ({ request }) => {
  const done = await request.get('/api/tasks', { params: { done: true } });
  console.log('params:', (await done.json()).map((t: { title: string }) => t.title), done.headers()['x-total-count']);

  const upload = await request.post('/api/upload', {
    headers: { 'x-api-key': 'test-key' },
    multipart: { file: { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') }, note: 'first' },
  });
  console.log('multipart:', await upload.json());

  const form = await request.post('/api/upload', { headers: { 'x-api-key': 'test-key' }, form: { a: '1', b: '2' } });
  console.log('form:', await form.json());

  const redirect = await request.get('/old-tasks', { maxRedirects: 0 });
  console.log('no redirects:', redirect.status(), redirect.headers()['location']);
  const followed = await request.get('/old-tasks');
  console.log('followed:', followed.status(), new URL(followed.url()).pathname);
});
```

```text
▶ params: [ 'Write tests' ] 1
▶ multipart: { contentType: 'multipart/form-data', size: 284 }
▶ form: { contentType: 'application/x-www-form-urlencoded', size: 7 }
▶ no redirects: 301 /api/tasks
▶ followed: 200 /api/tasks
✓ request options
```

## 4. Відповідь

| Метод | |
|---|---|
| `status()`, `statusText()`, `ok()` | статус; `ok()` — 200–299 |
| `headers()`, `headersArray()` | заголовки (імена в нижньому регістрі) |
| `json()`, `text()`, `body()` | тіло як об'єкт, рядок, `Buffer` |
| `url()` | кінцева адреса після переадресацій |
| `dispose()` | звільнити тіло з пам'яті |

```ts
import { test, expect } from '@playwright/test';

test('error responses', async ({ request }) => {
  const unauthorized = await request.post('/api/tasks', { data: { title: 'x' } });
  console.log(unauthorized.status(), await unauthorized.json());

  const invalid = await request.post('/api/tasks', { headers: { 'x-api-key': 'test-key' }, data: { title: '  ' } });
  console.log(invalid.status(), await invalid.json());

  const missing = await request.get('/api/tasks/999');
  console.log(missing.status(), missing.ok(), await missing.text());

  const wrapped = await request.post('/api/tasks', {
    headers: { 'x-api-key': 'test-key', 'content-type': 'application/json' },
    data: '{ not json',
  });
  console.log(wrapped.status(), await wrapped.json());

  const broken = await request.post('/api/tasks', {
    headers: { 'x-api-key': 'test-key', 'content-type': 'application/json' },
    data: Buffer.from('{ not json'),
  });
  console.log(broken.status(), await broken.json());
});
```

```text
▶ 401 { error: 'missing or invalid api key' }
▶ 422 { error: 'title is required' }
▶ 404 false {"error":"task 999 not found"}
▶ 422 { error: 'title is required' }
▶ 400 { error: 'invalid json' }
✓ error responses
```

Зламаний JSON рядком не дійшов до сервера як є: рядок, що не розбирається як JSON, при `content-type: application/json` Playwright сам серіалізує в JSON-рядок, і сервер отримав коректний JSON без поля `title` — звідси 422. Щоб надіслати байти без змін, тіло передають як `Buffer`.

Запит з відповіддю 4xx/5xx **не** кидає помилку — це звичайна відповідь, яку тест перевіряє. `failOnStatusCode: true` змінює це для одного запиту або для всіх через `use`.

`toBeOK()` у разі падіння показує статус і тіло відповіді:

```ts
import { test, expect } from '@playwright/test';

test('toBeOK message', async ({ request }) => {
  const response = await request.delete('/api/tasks/1');
  await expect(response).toBeOK();
});
```

```text
✘ toBeOK message
    Error: expect(response).toBeOK() failed
```

```sh
npx playwright test tests/to-be-ok.spec.ts --reporter=line > run.log
sed -n '/Error:/,/missing or invalid/p' run.log | sed 's/^ *//'
```

```text
Error: expect(response).toBeOK() failed

Call log:
→ DELETE http://localhost:3000/api/tasks/1
user-agent: Playwright/1.66.1 (arm64; macOS 27.2) node/24.12
accept: */*
accept-encoding: gzip,deflate,br
← 401 Unauthorized
content-type: application/json
date: Tue, 22 Dec 2026 14:21:34 GMT
connection: keep-alive
keep-alive: timeout=5
transfer-encoding: chunked

Response text:
{"error":"missing or invalid api key"}
```

## 5. Перевірка тіла і схеми

Загальні перевірки з асиметричними матчерами описують форму відповіді, не прив'язуючись до мінливих значень:

```ts
import { test, expect } from '@playwright/test';

test('shape of a created task', async ({ request }) => {
  const response = await request.post('/api/tasks', { headers: { 'x-api-key': 'test-key' }, data: { title: 'Read a book' } });
  expect(response.status()).toBe(201);
  expect(response.headers()['content-type']).toBe('application/json');
  expect(await response.json()).toEqual({
    id: expect.any(Number),
    title: 'Read a book',
    done: false,
  });
  expect(response.headers()['location']).toMatch(/^\/api\/tasks\/\d+$/);

  const list = await (await request.get('/api/tasks')).json();
  expect(list).toEqual(expect.arrayContaining([expect.objectContaining({ title: 'Read a book' })]));
  for (const task of list) {
    expect(task).toMatchObject({ id: expect.any(Number), title: expect.any(String), done: expect.any(Boolean) });
  }
  console.log(list.length, 'tasks match the shape');
});
```

```text
▶ 3 tasks match the shape
✓ shape of a created task
```

Для великих API форму описують схемою — JSON Schema з `ajv` або `zod` — і перевіряють відповідь нею. Схема з тих самих типів, що використовує фронтенд, гарантує, що підставні дані в UI-тестах і реальні відповіді не розійдуться.

## 6. Окремий контекст з власними налаштуваннями

Коли API потребує ключа для всіх запитів, а `use` конфігурації описує браузерні тести, створюють окремий контекст:

```ts
import { test, expect, request, type APIRequestContext } from '@playwright/test';

let api: APIRequestContext;

test.beforeAll(async ({ baseURL }) => {
  api = await request.newContext({ baseURL, extraHTTPHeaders: { 'x-api-key': 'test-key' } });
});

test.afterAll(async () => {
  await api.dispose();
});

test('writes with the shared key', async () => {
  const response = await api.post('/api/tasks', { data: { title: 'Water plants' } });
  console.log(response.status());
});

test('one header can be overridden', async () => {
  const response = await api.post('/api/tasks', { headers: { 'x-api-key': 'wrong' }, data: { title: 'x' } });
  console.log(response.status());
});
```

```text
▶ 201
✓ writes with the shared key
▶ 401
✓ one header can be overridden
```

Ще краще — фікстура робітника, щоб не тримати глобальну змінну (розділ 8, задача 43).

## 7. CRUD: окремі тести чи послідовність

Повний життєвий цикл можна описати одним тестом з кроками — він незалежний від інших і створює власні дані:

```ts
import { test, expect } from '@playwright/test';

test.use({ extraHTTPHeaders: { 'x-api-key': 'test-key' } });

test('task lifecycle', async ({ request }) => {
  const id = await test.step('create', async () => {
    const response = await request.post('/api/tasks', { data: { title: 'Fix the bike' } });
    expect(response.status()).toBe(201);
    return (await response.json()).id;
  });

  await test.step('read', async () => {
    expect(await (await request.get(`/api/tasks/${id}`)).json()).toMatchObject({ title: 'Fix the bike', done: false });
  });

  await test.step('update', async () => {
    const response = await request.patch(`/api/tasks/${id}`, { data: { done: true } });
    expect(await response.json()).toMatchObject({ done: true });
  });

  await test.step('delete', async () => {
    expect((await request.delete(`/api/tasks/${id}`)).status()).toBe(204);
    expect((await request.get(`/api/tasks/${id}`)).status()).toBe(404);
  });
  console.log('lifecycle of task', id, 'checked');
});
```

```text
▶ lifecycle of task 3 checked
✓ task lifecycle
```

`test.describe.serial` з тестами «create», «read», «update», «delete», що ділять `id` через змінну, — теж варіант, але падіння одного пропускає решту, а запустити один тест окремо неможливо. Кроки в одному тесті дають ту саму читабельність у звіті без залежностей між тестами.

## 8. API разом з інтерфейсом

| Завдання | API | Інтерфейс |
|---|---|---|
| Підготувати дані | створити записи | — |
| Перевірити, що бачить користувач | — | сторінка, перевірки |
| Перевірити, що дія в інтерфейсі змінила дані | прочитати стан | дія |
| Прибрати | видалити записи | — |

```ts
import { test, expect } from '@playwright/test';

test('server state after a page action', async ({ page, request }) => {
  await page.goto('/tasks.html');
  await expect(page.getByRole('listitem')).toHaveCount(2);
  await page.evaluate(() => fetch('/api/tasks/1', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', 'x-api-key': 'test-key' },
    body: JSON.stringify({ done: true }),
  }));
  await expect.poll(async () => (await (await request.get('/api/tasks/1')).json()).done).toBe(true);
  console.log('server saw the change');
});
```

```text
▶ server saw the change
✓ server state after a page action
```

## 9. Проєкт для API-тестів

API-тестам не потрібен браузер і не потрібні опції `viewport`, `video`, `trace` для сторінок. Окремий проєкт з власним `testMatch` і заголовками:

```ts
export default defineConfig({
  projects: [
    {
      name: 'api',
      testMatch: /api\/.*\.spec\.ts/,
      use: { baseURL: 'http://localhost:3000', extraHTTPHeaders: { 'x-api-key': process.env.API_KEY ?? '' } },
    },
    {
      name: 'e2e',
      testIgnore: /api\//,
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
```

`npx playwright test --project=api` запускає лише API-тести; trace для них теж записується і показує запити й відповіді.

## 10. Типові помилки в розумінні

| Хибне уявлення | Як насправді |
|---|---|
| Відповідь 404 кидає виняток | Ні: це відповідь; помилка лише з `failOnStatusCode: true` |
| `data: '{ broken'` надішле зламаний JSON | При JSON-типі невалідний рядок серіалізується; байти як є — через `Buffer` |
| Фікстура `request` бачить cookies сторінки | Ні; спільні cookies — у `page.request`, `context.request` |
| `request.newContext()` закривається сам | Потрібен `dispose()` |
| Тест з `request` запускає браузер | Ні, якщо не використовує `page`, `context` чи `browser` |
| `expect(await r.json()).toEqual({...})` з `id` | `id` мінливий; `expect.any(Number)` або `toMatchObject` |
| CRUD краще розбити на залежні тести | Один тест з `test.step` — незалежний і так само читабельний |
| `headers()` повертає імена як надіслав сервер | Імена в нижньому регістрі |
| `toBeOK` перевіряє лише 200 | Будь-який 2xx |
| `maxRedirects` за замовчуванням 0 | Типово 20: переадресації виконуються |

## 11. Шпаргалка

| Що | Як |
|---|---|
| `GET` з параметрами | `request.get('/api/tasks', { params: { done: true } })` |
| `POST` JSON | `request.post('/api/tasks', { data: { title } })` |
| Форма / multipart | `{ form: {...} }` / `{ multipart: { file: { name, mimeType, buffer } } }` |
| Заголовки | `{ headers: {...} }`, `use: { extraHTTPHeaders }` |
| Статус і тіло | `r.status()`, `r.ok()`, `await r.json()`, `await r.text()` |
| Перевірка | `await expect(r).toBeOK()`, `expect(r.status()).toBe(201)` |
| Форма тіла | `toEqual({ id: expect.any(Number), ... })`, `toMatchObject` |
| Помилка на 4xx/5xx | `{ failOnStatusCode: true }` |
| Без переадресацій | `{ maxRedirects: 0 }` |
| Окремий контекст | `const api = await request.newContext({ baseURL, extraHTTPHeaders }); … await api.dispose()` |
| Від імені браузера | `page.request.get(...)` |
| Кроки CRUD | `await test.step('create', async () => ...)` |

## Задачі для закріплення

Сервіс — `app/server.mjs` з розділу 1: завдання `1 Buy milk` і `2 Write tests` (виконане), ключ `test-key`. Відповідь — що виведе тест.

### Рівень 1. Основи

**1.** Що виведе тест?

```ts
import { test } from '@playwright/test';

test('list', async ({ request }) => {
  const response = await request.get('/api/tasks');
  console.log(response.status(), (await response.json()).length, response.headers()['x-total-count']);
});
```

**2.** Чим API-тест відрізняється від тесту інтерфейсу? Назвіть дві переваги і одне обмеження.

**3.** Що виведе тест?

```ts
import { test } from '@playwright/test';

test('one task', async ({ request }) => {
  console.log(await (await request.get('/api/tasks/2')).json());
});
```

**4.** Що виведе тест?

```ts
import { test } from '@playwright/test';

test('missing task', async ({ request }) => {
  const response = await request.get('/api/tasks/42');
  console.log(response.status(), response.ok(), await response.json());
});
```

**5.** Чому відповідь 404 не валить тест сама?

**6.** Що виведе тест?

```ts
import { test } from '@playwright/test';

test('create without key', async ({ request }) => {
  const response = await request.post('/api/tasks', { data: { title: 'Walk the dog' } });
  console.log(response.status(), (await response.json()).error);
});
```

**7.** Що виведе тест?

```ts
import { test } from '@playwright/test';

test('create with key', async ({ request }) => {
  const response = await request.post('/api/tasks', { headers: { 'x-api-key': 'test-key' }, data: { title: 'Walk the dog' } });
  const task = await response.json();
  console.log(response.status(), task.title, task.done, response.headers()['location'] === `/api/tasks/${task.id}`);
});
```

**8.** Як передати рядок запиту `?done=false` без ручного складання адреси?

**9.** Що виведе тест?

```ts
import { test } from '@playwright/test';

test('filter', async ({ request }) => {
  const response = await request.get('/api/tasks', { params: { done: false } });
  console.log((await response.json()).map((t: { title: string }) => t.title));
});
```

**10.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('toBeOK on 201', async ({ request }) => {
  const response = await request.post('/api/tasks', { headers: { 'x-api-key': 'test-key' }, data: { title: 'x' } });
  await expect(response).toBeOK();
  console.log('201 is ok:', response.ok());
});
```

### Рівень 2. Запити і відповіді

**11.** Що виведе тест?

```ts
import { test } from '@playwright/test';

test('validation', async ({ request }) => {
  const headers = { 'x-api-key': 'test-key' };
  for (const data of [{}, { title: '' }, { title: 42 }, { title: '  ok  ' }]) {
    const response = await request.post('/api/tasks', { headers, data });
    console.log(JSON.stringify(data), '->', response.status(), (await response.json()).title ?? (await response.json()).error);
  }
});
```

**12.** Що виведе тест?

```ts
import { test } from '@playwright/test';

test('patch', async ({ request }) => {
  const headers = { 'x-api-key': 'test-key' };
  const response = await request.patch('/api/tasks/1', { headers, data: { done: true } });
  console.log(await response.json());
  console.log((await (await request.get('/api/tasks', { params: { done: true } })).json()).length);
});
```

**13.** Що виведе тест?

```ts
import { test } from '@playwright/test';

test('delete', async ({ request }) => {
  const headers = { 'x-api-key': 'test-key' };
  const first = await request.delete('/api/tasks/2', { headers });
  const second = await request.delete('/api/tasks/2', { headers });
  console.log(first.status(), JSON.stringify(await first.text()), second.status());
});
```

**14.** Що виведе тест?

```ts
import { test } from '@playwright/test';

test('failOnStatusCode', async ({ request }) => {
  try {
    await request.get('/api/tasks/99', { failOnStatusCode: true });
  } catch (error) {
    console.log((error as Error).message.split('\n')[0]);
  }
});
```

**15.** Що виведе тест?

```ts
import { test } from '@playwright/test';

test('method not allowed', async ({ request }) => {
  const response = await request.put('/api/tasks/1', { headers: { 'x-api-key': 'test-key' }, data: { title: 'x' } });
  console.log(response.status(), await response.json());
});
```

**16.** Що виведе тест?

```ts
import { test } from '@playwright/test';

test('head', async ({ request }) => {
  const response = await request.head('/api/tasks');
  console.log(response.status(), JSON.stringify(await response.text()), response.headers()['x-total-count']);
});
```

**17.** Що виведе тест?

```ts
import { test } from '@playwright/test';

test('fetch with method', async ({ request }) => {
  const response = await request.fetch('/api/tasks/1', { method: 'GET' });
  const viaPost = await request.fetch('/api/tasks', { method: 'POST', headers: { 'x-api-key': 'test-key' }, data: { title: 'via fetch' } });
  console.log(response.status(), viaPost.status(), (await viaPost.json()).title);
});
```

**18.** Що виведе тест?

```ts
import { test } from '@playwright/test';

test('string data', async ({ request }) => {
  const response = await request.post('/api/tasks', {
    headers: { 'x-api-key': 'test-key', 'content-type': 'application/json' },
    data: JSON.stringify({ title: 'from a string' }),
  });
  console.log(response.status(), (await response.json()).title);
});
```

**19.** Що виведе тест?

```ts
import { test } from '@playwright/test';

test('upload sizes', async ({ request }) => {
  const response = await request.post('/api/upload', {
    headers: { 'x-api-key': 'test-key' },
    data: Buffer.alloc(1024),
  });
  console.log(await response.json());
});
```

**20.** Що виведе тест?

```ts
import { test } from '@playwright/test';

test('unknown route', async ({ request }) => {
  const response = await request.get('/api/users');
  console.log(response.status(), response.headers()['content-type'], await response.json());
});
```

### Рівень 3. Перевірки

**21.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('exact equality with id', async ({ request }) => {
  const response = await request.post('/api/tasks', { headers: { 'x-api-key': 'test-key' }, data: { title: 'Plan trip' } });
  expect(await response.json()).toEqual({ id: 3, title: 'Plan trip', done: false });
  console.log('id was 3');
});
```

**22.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('toMatchObject', async ({ request }) => {
  const body = await (await request.get('/api/tasks/1')).json();
  expect(body).toMatchObject({ title: 'Buy milk' });
  expect(body).toEqual(expect.objectContaining({ done: false }));
  expect(Object.keys(body).sort()).toEqual(['done', 'id', 'title']);
  console.log('ok');
});
```

**23.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('toBeOK failure', async ({ request }) => {
  await expect(await request.get('/api/tasks/5')).toBeOK();
});
```

**24.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('not toBeOK', async ({ request }) => {
  const response = await request.post('/api/tasks', { data: { title: 'x' } });
  await expect(response).not.toBeOK();
  expect(response.status()).toBe(401);
  console.log('rejected as expected');
});
```

**25.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('every task has the shape', async ({ request }) => {
  const list = await (await request.get('/api/tasks')).json();
  expect(list).toEqual(expect.arrayContaining([{ id: 1, title: 'Buy milk', done: false }]));
  expect(list.every((t: object) => 'id' in t && 'title' in t && 'done' in t)).toBe(true);
  console.log(list.length);
});
```

**26.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('soft checks of headers', async ({ request }) => {
  const response = await request.get('/api/tasks');
  expect.soft(response.headers()['content-type']).toBe('application/json; charset=utf-8');
  expect.soft(response.headers()['x-total-count']).toBe('2');
  expect.soft(response.headers()['cache-control']).toBe('no-store');
  console.log('errors:', test.info().errors.length);
});
```

**27.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('poll until done', async ({ request }) => {
  const headers = { 'x-api-key': 'test-key' };
  setTimeout(() => request.patch('/api/tasks/1', { headers, data: { done: true } }), 300);
  await expect.poll(async () => (await (await request.get('/api/tasks/1')).json()).done, { intervals: [100] }).toBe(true);
  console.log('became done');
});
```

**28.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('redirect target', async ({ request }) => {
  const response = await request.get('/old-tasks');
  console.log(response.status(), new URL(response.url()).pathname, (await response.json()).length);
});
```

**29.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('headersArray', async ({ request }) => {
  const response = await request.post('/api/tasks', { headers: { 'x-api-key': 'test-key' }, data: { title: 'x' } });
  console.log(response.headersArray().map(h => h.name).filter(n => /^(content-type|location)$/i.test(n)));
});
```

**30.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('timeout', async ({ request }) => {
  try {
    await request.get('http://10.255.255.1/api', { timeout: 500 });
  } catch (error) {
    console.log((error as Error).message.split('\n')[0]);
  }
});
```

### Рівень 4. Контексти і поєднання з інтерфейсом

**31.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test.use({ extraHTTPHeaders: { 'x-api-key': 'test-key' } });

test('extra headers for every request', async ({ request }) => {
  const response = await request.post('/api/tasks', { data: { title: 'No header in the call' } });
  console.log(response.status());
});
```

**32.** Що виведе тест?

```ts
import { test, expect, request } from '@playwright/test';

test('own context', async ({ baseURL }) => {
  const api = await request.newContext({ baseURL, extraHTTPHeaders: { 'x-api-key': 'test-key' } });
  const response = await api.post('/api/tasks', { data: { title: 'own context' } });
  console.log(response.status());
  await api.dispose();
  try {
    await api.get('/api/tasks');
  } catch (error) {
    console.log((error as Error).message.split('\n')[0]);
  }
});
```

**33.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('page.request', async ({ page }) => {
  await page.goto('/tasks.html');
  const response = await page.request.get('/api/tasks/1');
  console.log(response.status(), (await response.json()).title);
});
```

**34.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('created via API, seen in UI', async ({ request, page }) => {
  await request.post('/api/tasks', { headers: { 'x-api-key': 'test-key' }, data: { title: 'Bake bread' } });
  await page.goto('/tasks.html');
  await expect(page.getByRole('listitem')).toHaveCount(3);
  console.log(await page.getByRole('listitem').allTextContents());
});
```

**35.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('deleted via API, gone from UI', async ({ request, page }) => {
  await request.delete('/api/tasks/1', { headers: { 'x-api-key': 'test-key' } });
  await page.goto('/tasks.html');
  await expect(page.getByRole('listitem')).toHaveCount(1);
  console.log(await page.getByRole('listitem').textContent());
});
```

**36.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('page response equals API response', async ({ page, request }) => {
  const [pageResponse] = await Promise.all([page.waitForResponse('**/api/tasks'), page.goto('/tasks.html')]);
  const apiBody = await (await request.get('/api/tasks')).json();
  expect(await pageResponse.json()).toEqual(apiBody);
  console.log('same data');
});
```

**37.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('steps in an API test', async ({ request }) => {
  const headers = { 'x-api-key': 'test-key' };
  const id = await test.step('create', async () => (await (await request.post('/api/tasks', { headers, data: { title: 'step' } })).json()).id);
  const done = await test.step('complete', async () => (await (await request.patch(`/api/tasks/${id}`, { headers, data: { done: true } })).json()).done);
  console.log(id, done);
});
```

**38.** Що виведе команда?

```ts
import { test, expect } from '@playwright/test';

test.describe.configure({ mode: 'serial' });

let id: number;
const headers = { 'x-api-key': 'test-key' };

test('create', async ({ request }) => {
  id = (await (await request.post('/api/tasks', { headers, data: { title: 'serial' } })).json()).id;
});

test('update', async ({ request }) => {
  const response = await request.patch(`/api/tasks/${id}`, { headers, data: { done: 'yes' } });
  expect((await response.json()).done).toBe(true);
});

test('delete', async ({ request }) => {
  expect((await request.delete(`/api/tasks/${id}`, { headers })).status()).toBe(204);
});
```

```sh
npx playwright test tests/t38.spec.ts --reporter=line > run.log
grep -E "passed|failed|did not run|skipped" run.log | sed 's/^ *//'
```

**39.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('fixture request has its own cookies', async ({ request, page }) => {
  await page.context().addCookies([{ name: 'k', value: 'v', url: test.info().project.use.baseURL! }]);
  const fromRequest = await request.storageState();
  const fromContext = await page.context().storageState();
  console.log(fromRequest.cookies.length, fromContext.cookies.length);
});
```

**40.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('parallel creates', async ({ request }) => {
  const headers = { 'x-api-key': 'test-key' };
  const responses = await Promise.all(['a', 'b', 'c'].map(title => request.post('/api/tasks', { headers, data: { title } })));
  const ids = await Promise.all(responses.map(async r => (await r.json()).id));
  console.log(responses.map(r => r.status()), new Set(ids).size);
});
```

### Рівень 5. Практика

**41.** Напишіть тест повного циклу CRUD одним тестом з кроками.

**42.** Перевірте всі помилки валідації `POST /api/tasks` одним параметризованим набором тестів.

**43.** Напишіть фікстуру робітника `api` з ключем у заголовках і фікстуру тесту `createTask(title)`, яка прибирає створені завдання.

**44.** Створіть завдання через API, відкрийте сторінку і перевірте, що виконане завдання показане з позначкою.

**45.** Перевірте, що `GET /api/tasks?done=true` повертає лише виконані завдання і правильний `x-total-count`.

**46.** Як перевіряти форму відповіді великого API без копіювання об'єктів у кожен тест?

**47.** Налаштуйте проєкти `api` і `e2e` так, щоб API-тести запускалися без браузера і з ключем зі змінної середовища.

**48.** Чому `test.describe.serial` з тестами `create`, `update`, `delete` гірший за один тест з кроками?

**49.** Тест інтерфейсу перевіряє список, але перед ним інший тест додав завдання, і кількість не збігається. Як зробити тести незалежними від порядку?

**50.** Напишіть тест, що перевіряє відповідь `401` для всіх методів, які змінюють дані, без ключа.

### Відповіді

**1.**

```text
▶ 200 2 2
✓ list
```

**2.** Переваги: швидкість (без браузера й рендера) і точність (помилка вказує на запит і відповідь, а не на DOM). Обмеження: не перевіряє, що бачить користувач, — інтерфейс може зламатися при правильному API.

**3.**

```text
▶ { id: 2, title: 'Write tests', done: true }
✓ one task
```

**4.**

```text
▶ 404 false { error: 'task 42 not found' }
✓ missing task
```

**5.** Статус 4xx/5xx — звичайна відповідь HTTP, яку тест може навмисно перевіряти (наприклад, що без ключа повертається 401). Playwright не вирішує за тест, що є помилкою; для цього є `toBeOK`, перевірка `status()` або `failOnStatusCode`.

**6.**

```text
▶ 401 missing or invalid api key
✓ create without key
```

**7.**

```text
▶ 201 Walk the dog false true
✓ create with key
```

**8.** Опцією `params`: `request.get('/api/tasks', { params: { done: false } })`. Значення кодуються автоматично.

**9.**

```text
▶ [ 'Buy milk' ]
✓ filter
```

**10.**

```text
▶ 201 is ok: true
✓ toBeOK on 201
```

**11.**

```text
▶ {} -> 422 title is required
▶ {"title":""} -> 422 title is required
▶ {"title":42} -> 422 title is required
▶ {"title":"  ok  "} -> 201 ok
✓ validation
```

**12.**

```text
▶ { id: 1, title: 'Buy milk', done: true }
▶ 2
✓ patch
```

**13.**

```text
▶ 204 "" 404
✓ delete
```

Відповідь 204 не має тіла.

**14.**

```text
▶ apiRequestContext.get: 404 Not Found
✓ failOnStatusCode
```

**15.**

```text
▶ 405 { error: 'method not allowed' }
✓ method not allowed
```

**16.**

```text
▶ 200 "" 2
✓ head
```

`HEAD` повертає заголовки без тіла.

**17.**

```text
▶ 200 201 via fetch
✓ fetch with method
```

**18.**

```text
▶ 201 from a string
✓ string data
```

**19.**

```text
▶ { contentType: 'application/octet-stream', size: 1024 }
✓ upload sizes
```

**20.**

```text
▶ 404 application/json { error: 'not found' }
✓ unknown route
```

**21.**

```text
▶ id was 3
✓ exact equality with id
```

У цьому сервісі лічильник `id` починається з 3 для кожного свіжого сервера, тож перевірка пройшла. На реальному сервері, де завдання створюють і інші тести, вона падатиме: `id` треба перевіряти через `expect.any(Number)`.

**22.**

```text
▶ ok
✓ toMatchObject
```

**23.**

```text
✘ toBeOK failure
    Error: expect(response).toBeOK() failed
```

У повному повідомленні `toBeOK` показує запит, статус `404 Not Found` і тіло відповіді.

**24.**

```text
▶ rejected as expected
✓ not toBeOK
```

**25.**

```text
▶ 2
✓ every task has the shape
```

**26.**

```text
▶ errors: 2
✘ soft checks of headers
    Error: expect(received).toBe(expected) // Object.is equality
    Expected: "application/json; charset=utf-8"
    Received: "application/json"
    Expected: "no-store"
    Received: undefined
```

**27.**

```text
▶ became done
✓ poll until done
```

**28.**

```text
▶ 200 /api/tasks 2
✓ redirect target
```

**29.**

```text
▶ [ 'content-type', 'location' ]
✓ headersArray
```

**30.**

```text
▶ apiRequestContext.get: Timeout 500ms exceeded.
✓ timeout
```

**31.**

```text
▶ 201
✓ extra headers for every request
```

**32.**

```text
▶ 201
▶ apiRequestContext.get: Target page, context or browser has been closed
✓ own context
```

**33.**

```text
▶ 200 Buy milk
✓ page.request
```

**34.**

```text
▶ [ 'Buy milk', '✔ Write tests', 'Bake bread' ]
✓ created via API, seen in UI
```

**35.**

```text
▶ ✔ Write tests
✓ deleted via API, gone from UI
```

**36.**

```text
▶ same data
✓ page response equals API response
```

**37.**

```text
▶ 3 true
✓ steps in an API test
```

**38.**

```text
1 failed
1 did not run
1 passed
```

`update` упав (сервер зберіг рядок `'yes'`, а не `true`), і серійний режим пропустив `delete`: завдання лишилось у базі.

**39.**

```text
▶ 0 1
✓ fixture request has its own cookies
```

**40.**

```text
▶ [ 201, 201, 201 ] 3
✓ parallel creates
```

**41.**

```ts
import { test, expect } from '@playwright/test';

test.use({ extraHTTPHeaders: { 'x-api-key': 'test-key' } });

test('CRUD', async ({ request }) => {
  const task = await test.step('create', async () => {
    const response = await request.post('/api/tasks', { data: { title: 'Renew passport' } });
    expect(response.status()).toBe(201);
    return response.json();
  });
  await test.step('read', async () => {
    await expect(await request.get(`/api/tasks/${task.id}`)).toBeOK();
  });
  await test.step('update', async () => {
    const response = await request.patch(`/api/tasks/${task.id}`, { data: { title: 'Renew passport today' } });
    expect(await response.json()).toMatchObject({ id: task.id, title: 'Renew passport today' });
  });
  await test.step('delete', async () => {
    expect((await request.delete(`/api/tasks/${task.id}`)).status()).toBe(204);
    expect((await request.get(`/api/tasks/${task.id}`)).status()).toBe(404);
  });
});
```

```text
✓ CRUD
```

**42.**

```ts
import { test, expect } from '@playwright/test';

test.use({ extraHTTPHeaders: { 'x-api-key': 'test-key' } });

const cases = [
  { name: 'no title', data: {}, status: 422, error: 'title is required' },
  { name: 'empty title', data: { title: '' }, status: 422, error: 'title is required' },
  { name: 'blank title', data: { title: '   ' }, status: 422, error: 'title is required' },
  { name: 'number title', data: { title: 7 }, status: 422, error: 'title is required' },
  { name: 'broken json', data: Buffer.from('{'), status: 400, error: 'invalid json' },
];

for (const c of cases) {
  test(`rejects ${c.name}`, async ({ request }) => {
    const response = await request.post('/api/tasks', {
      data: c.data,
      headers: Buffer.isBuffer(c.data) ? { 'content-type': 'application/json' } : {},
    });
    expect(response.status()).toBe(c.status);
    expect(await response.json()).toEqual({ error: c.error });
  });
}
```

```text
✓ rejects no title
✓ rejects empty title
✓ rejects blank title
✓ rejects number title
✓ rejects broken json
```

**43.**

```ts
import { test as base, expect, request, type APIRequestContext } from '@playwright/test';

type Task = { id: number; title: string; done: boolean };

const test = base.extend<{ createTask: (title: string) => Promise<Task> }, { api: APIRequestContext }>({
  api: [async ({}, use, workerInfo) => {
    const api = await request.newContext({ baseURL: workerInfo.project.use.baseURL, extraHTTPHeaders: { 'x-api-key': 'test-key' } });
    await use(api);
    await api.dispose();
  }, { scope: 'worker' }],
  createTask: async ({ api }, use) => {
    const created: Task[] = [];
    await use(async title => {
      const task = await (await api.post('/api/tasks', { data: { title } })).json();
      created.push(task);
      return task;
    });
    for (const task of created) await api.delete(`/api/tasks/${task.id}`);
  },
});

test('uses createTask', async ({ createTask, api }) => {
  const task = await createTask('Temporary');
  await expect(await api.get(`/api/tasks/${task.id}`)).toBeOK();
});

test('previous task was cleaned up', async ({ api }) => {
  const titles = (await (await api.get('/api/tasks')).json()).map((t: Task) => t.title);
  expect(titles).not.toContain('Temporary');
});
```

```text
✓ uses createTask
✓ previous task was cleaned up
```

**44.**

```ts
import { test, expect } from '@playwright/test';

test('done task has a check mark', async ({ request, page }) => {
  const response = await request.post('/api/tasks', { headers: { 'x-api-key': 'test-key' }, data: { title: 'Taxes', done: true } });
  const { id } = await response.json();
  await page.goto('/tasks.html');
  await expect(page.getByRole('listitem').filter({ hasText: 'Taxes' })).toHaveText('✔ Taxes');
  await request.delete(`/api/tasks/${id}`, { headers: { 'x-api-key': 'test-key' } });
});
```

```text
✓ done task has a check mark
```

**45.**

```ts
import { test, expect } from '@playwright/test';

test('done filter', async ({ request }) => {
  const response = await request.get('/api/tasks', { params: { done: true } });
  const tasks = await response.json();
  expect(tasks.length).toBeGreaterThan(0);
  for (const task of tasks) expect(task.done).toBe(true);
  expect(response.headers()['x-total-count']).toBe(String(tasks.length));
});
```

```text
✓ done filter
```

**46.** Описати форму один раз — схемою (`zod`, JSON Schema з `ajv`) або функцією-перевіркою з асиметричними матчерами — і використовувати її в усіх тестах: `expect(Task.safeParse(body).success).toBe(true)` чи власна перевірка `toMatchSchema` через `expect.extend`. Схему краще брати з того самого джерела, що й типи фронтенду або OpenAPI-специфікація.

**47.**

```ts
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  use: { baseURL: process.env.BASE_URL ?? 'http://localhost:3000' },
  projects: [
    {
      name: 'api',
      testMatch: /api\/.*\.spec\.ts/,
      use: { extraHTTPHeaders: { 'x-api-key': process.env.API_KEY ?? '' } },
    },
    {
      name: 'e2e',
      testIgnore: /api\//,
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
```

API-тести використовують лише `request`, тож браузер у проєкті `api` не запускається, навіть без окремої опції.

**48.** Тести залежать один від одного через спільну змінну: падіння `create` чи `update` пропускає решту й лишає сміття в базі (як у задачі 38), окремо запустити `delete` не можна, паралелити неможливо. Один тест з `test.step` має ту саму структуру у звіті, але сам створює й прибирає свої дані.

**49.** Не перевіряти абсолютну кількість записів, які можуть змінити інші тести: створювати власні дані з унікальними назвами (`Task ${test.info().testId}`), перевіряти їх наявність фільтром, прибирати у фікстурі. Якщо тест справді перевіряє весь список — давати йому ізольований простір даних (окремий акаунт чи базу на робітника).

**50.**

```ts
import { test, expect } from '@playwright/test';

const calls = [
  ['post', '/api/tasks'],
  ['patch', '/api/tasks/1'],
  ['delete', '/api/tasks/1'],
  ['put', '/api/tasks/1'],
] as const;

for (const [method, url] of calls) {
  test(`${method.toUpperCase()} ${url} without a key`, async ({ request }) => {
    const response = await request[method](url, { data: { title: 'x' } });
    expect(response.status()).toBe(401);
    expect(await response.json()).toEqual({ error: 'missing or invalid api key' });
  });
}
```

```text
✓ POST /api/tasks without a key
✓ PATCH /api/tasks/1 without a key
✓ DELETE /api/tasks/1 without a key
✓ PUT /api/tasks/1 without a key
```
