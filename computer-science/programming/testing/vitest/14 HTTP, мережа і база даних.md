# HTTP, мережа і база даних

Код, що ходить у мережу чи в базу, тестувати незручно: мережа повільна й нестабільна, сервер може бути недоступний, база зберігає стан між тестами. Тому в тестах цю межу підміняють або контролюють. Нотатка пояснює, на якому рівні робити підміну: мок модуля, ручна підміна `fetch`, перехоплення запитів через Mock Service Worker (MSW 3) чи справжній локальний сервер. Далі йдеться про відповіді, помилки, затримки й таймаути, про перевірку того, що пішло в мережу, і про тестування власного HTTP-сервера. Остання частина — база даних: `node:sqlite` у пам'яті, транзакція на кожен тест і паралельні воркери.

Пов'язані нотатки: [[07 Асинхронний код|Асинхронний код]], [[08 Моки функцій|Моки функцій]], [[09 Моки модулів|Моки модулів]], [[10 Глобальні об'єкти, змінні середовища і час|Глобальні об'єкти, змінні середовища і час]], [[06 Хуки, життєвий цикл і фікстури|Хуки, життєвий цикл і фікстури]], [[13 Тестування React-компонентів|Тестування React-компонентів]], [[15 Конфігурація, проєкти і продуктивність|Конфігурація, проєкти і продуктивність]], [[Vitest — зміст]].

---

## 1. Кілька способів зрозуміти тестування мережі

### Межа системи

У кожного застосунку є межа: місце, де закінчується ваш код і починається чужий світ — HTTP-сервер, база, файлова система. Тест вирішує, **де** поставити заглушку. Ближче до вашого коду — простіше й швидше, але перевіряється менше. Ближче до мережі — більше справжнього коду бере участь, а тест ближчий до реальної роботи.

### Чотири рівні підміни

| Рівень | Що підміняється | Що перевіряється по-справжньому |
|---|---|---|
| мок модуля клієнта (`vi.mock('./api')`) | ваша функція `getUser` | лише код, що її викликає |
| ручна підміна `fetch` (`vi.spyOn(globalThis, 'fetch')`) | глобальна функція `fetch` | клієнт: URL, заголовки, розбір відповіді |
| MSW (`setupServer`) | мережевий рівень: запит перехоплюється після виклику `fetch` | клієнт повністю, включно з `Request`/`Response` |
| локальний сервер (`node:http`) | нічого — справжній сокет на `127.0.0.1` | клієнт і сервер разом |

### Тест як контракт

Підмінена відповідь — це твердження «сервер відповідає так». Якщо сервер насправді відповідає інакше, тест зелений, а продакшн зламаний. Тому обробники MSW тримають поруч із типами відповіді й описують ними реальний контракт API, а не те, що зручно тесту.

### Ключовий приклад чотирма способами

Клієнт API і код, що його використовує:

```ts
export const BASE = 'https://api.test';

export type User = { id: number; name: string };

export async function getUser(id: number, base = BASE): Promise<User> {
  const res = await fetch(`${base}/users/${id}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
```

```ts
import { getUser } from './api';

export async function greet(id: number) {
  try {
    const user = await getUser(id);
    return `Hello, ${user.name}!`;
  } catch {
    return 'Hello, guest!';
  }
}
```

Спосіб 1 — мок модуля. Перевіряється лише `greet`; `getUser` і `fetch` не виконуються зовсім:

```ts
import { test, expect, vi } from 'vitest';
import { greet } from './greet';
import { getUser } from './api';

vi.mock('./api');

test('greets a known user', async () => {
  vi.mocked(getUser).mockResolvedValue({ id: 1, name: 'Ann' });
  expect(await greet(1)).toBe('Hello, Ann!');
});

test('falls back on error', async () => {
  vi.mocked(getUser).mockRejectedValue(new Error('HTTP 404'));
  expect(await greet(1)).toBe('Hello, guest!');
});
```

```text
✓ greets a known user
✓ falls back on error
```

Спосіб 2 — підміна `fetch`. Тепер виконується `getUser`: формування URL, перевірка `res.ok`, розбір JSON:

```ts
import { test, expect, vi, afterEach } from 'vitest';
import { greet } from './greet';

afterEach(() => {
  vi.restoreAllMocks();
});

test('greets a known user', async () => {
  const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ id: 1, name: 'Ann' }));
  expect(await greet(1)).toBe('Hello, Ann!');
  expect(fetchSpy).toHaveBeenCalledWith('https://api.test/users/1');
});

test('falls back on 404', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(null, { status: 404 }));
  expect(await greet(1)).toBe('Hello, guest!');
});
```

```text
✓ greets a known user
✓ falls back on 404
```

Спосіб 3 — MSW. `fetch` справжній; запит перехоплюється на мережевому рівні й отримує відповідь від обробника за методом і шляхом:

```ts
import { test, expect, beforeAll, afterEach, afterAll } from 'vitest';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { greet } from './greet';

const server = setupServer(
  http.get('https://api.test/users/:id', ({ params }) => {
    if (params.id === '1') return HttpResponse.json({ id: 1, name: 'Ann' });
    return new HttpResponse(null, { status: 404 });
  }),
);

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

test('greets a known user', async () => {
  expect(await greet(1)).toBe('Hello, Ann!');
});

test('falls back on 404', async () => {
  expect(await greet(2)).toBe('Hello, guest!');
});
```

```text
✓ greets a known user
✓ falls back on 404
```

Спосіб 4 — справжній сервер на випадковому порту. Нічого не підміняється, але клієнт має приймати базову адресу:

```ts
import { test, expect, beforeAll, afterAll } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { getUser } from './api';

let server: Server;
let base: string;

beforeAll(async () => {
  server = createServer((req, res) => {
    if (req.url === '/users/1') {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ id: 1, name: 'Ann' }));
    } else {
      res.statusCode = 404;
      res.end();
    }
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>(resolve => server.close(() => resolve())));

test('reads a user over a real socket', async () => {
  expect(await getUser(1, base)).toEqual({ id: 1, name: 'Ann' });
});

test('throws on 404', async () => {
  await expect(getUser(2, base)).rejects.toThrow('HTTP 404');
});
```

```text
✓ reads a user over a real socket
✓ throws on 404
```

Усі чотири файли зелені, але перевіряють різне. Перший не помітить, що `getUser` будує неправильний URL. Другий прив'язаний до того, як саме викликано `fetch`: перехід на `new Request(...)` зламає перевірку `toHaveBeenCalledWith`, хоча поведінка не зміниться (розділ 2). Третій перевіряє клієнт повністю. Четвертий потрібен, коли тестують сам сервер або коли клієнт працює через `node:http`, а не `fetch`.

---

## 2. Ручна підміна `fetch`

`fetch` — глобальна функція, тому її можна підмінити так само, як будь-яку іншу ([[10 Глобальні об'єкти, змінні середовища і час|нотатка 10]]):

| Спосіб | Повернення оригіналу |
|---|---|
| `vi.spyOn(globalThis, 'fetch').mockImplementation(...)` | `vi.restoreAllMocks()` або `restoreMocks: true` |
| `vi.stubGlobal('fetch', vi.fn(...))` | `vi.unstubAllGlobals()` або `unstubGlobals: true` |

Головна пастка — один об'єкт `Response` на всі виклики. Тіло відповіді — потік, його можна прочитати лише раз:

```ts
import { test, expect, vi } from 'vitest';

test('one Response for two calls', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ a: 1 }));
  await (await fetch('https://x.test/1')).json();
  await (await fetch('https://x.test/2')).json();
});
```

```text
× one Response for two calls
     Tests  1 failed (1)
```

`mockResolvedValue` повертає **той самий** об'єкт на кожен виклик. Друге читання тіла падає. Правильно — `mockImplementation(async () => Response.json(...))`: фабрика створює нову відповідь щоразу.

Друга пастка — перевірка запиту. `fetch` можна викликати трьома способами: `fetch(url)`, `fetch(url, init)`, `fetch(new Request(...))`. Перевірка `toHaveBeenCalledWith(url, expect.objectContaining({ method: 'POST' }))` прив'язує тест до одного з них, і рефакторинг на `new Request` зламає тест без зміни поведінки:

```ts
import { test, expect, vi } from 'vitest';

async function save(name: string) {
  const res = await fetch(new Request('https://api.test/users', { method: 'POST', body: JSON.stringify({ name }) }));
  return res.status;
}

test('checks call shape', async () => {
  const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(null, { status: 201 }));
  await save('Ann');
  expect(spy).toHaveBeenCalledWith('https://api.test/users', expect.objectContaining({ method: 'POST' }));
});
```

```text
✗ checks call shape — expected "fetch" to be called with arguments: [ 'https://api.test/users', …(1) ]
```

Ручна підміна доречна для одного-двох простих викликів. Коли запитів багато, є кілька методів, заголовки чи тіла — MSW дає менше крихких тестів: обробник отримує нормалізований `Request` незалежно від того, як викликали `fetch`.

---

## 3. MSW: перехоплення запитів

Mock Service Worker у Node підміняє мережеві модулі (`fetch`, `XMLHttpRequest`, `node:http`) і віддає запит обробникам. Код застосунку не змінюється: він робить звичайний `fetch`, а відповідь приходить від обробника.

### Підключення

Сервер MSW створюють один раз, зазвичай в окремому модулі, а запускають у файлі `setupFiles`:

```ts
import { http, HttpResponse } from 'msw';

export const handlers = [
  http.get('https://api.test/users/:id', ({ params }) => HttpResponse.json({ id: Number(params.id), name: 'Ann' })),
];
```

```ts
import { setupServer } from 'msw/node';
import { handlers } from './handlers';

export const server = setupServer(...handlers);
```

```ts
import { beforeAll, afterEach, afterAll } from 'vitest';
import { server } from './src/mocks/server';

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());
```

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({ test: { setupFiles: ['./vitest.setup.ts'] } });
```

```ts
import { test, expect } from 'vitest';
import { getUser } from './api';

test('uses the default handler', async () => {
  expect(await getUser(5)).toEqual({ id: 5, name: 'Ann' });
});
```

```text
✓ uses the default handler
```

| Виклик | Що робить |
|---|---|
| `server.listen(options)` | вмикає перехоплення |
| `server.use(...handlers)` | додає обробники **на початок** списку: вони перевизначають початкові |
| `server.resetHandlers()` | прибирає все додане через `use`, лишає початкові |
| `server.resetHandlers(...next)` | замінює початковий список на новий |
| `server.restoreHandlers()` | знову активує використані обробники з `{ once: true }` |
| `server.close()` | вимикає перехоплення |
| `server.listHandlers()` | поточний список обробників |
| `server.boundary(fn)` | обгортка, всередині якої `use` діє лише для цього виклику |

### Обробник

`http.get(path, resolver, options?)`; також `post`, `put`, `patch`, `delete`, `head`, `options` і `all`. Шлях може бути повною URL-адресою, мати параметри (`:id`), шаблони (`*`) або бути регулярним виразом. Resolver отримує об'єкт з полями:

| Поле | Що це |
|---|---|
| `request` | стандартний `Request`: `url`, `method`, `headers`, `json()`, `text()`, `formData()` |
| `params` | параметри шляху; значення — рядки |
| `cookies` | розібрані кукі запиту |
| `requestId` | унікальний ідентифікатор запиту |

Resolver повертає відповідь або нічого. Якщо нічого — запит іде до наступного обробника, що підходить:

| Відповідь | Приклад |
|---|---|
| JSON | `HttpResponse.json(data, { status: 201, headers })` |
| текст, HTML, XML | `HttpResponse.text('ok')`, `HttpResponse.html(...)`, `HttpResponse.xml(...)` |
| порожня з кодом | `new HttpResponse(null, { status: 204 })` |
| мережева помилка | `HttpResponse.error()` — `fetch` відхиляється з `TypeError` |
| перенаправлення | `HttpResponse.redirect(url, 302)` |
| пропустити далі | `passthrough()` — запит іде в справжню мережу |

```ts
import { test, expect } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from './mocks/server';

test('reads params, query, headers and body', async () => {
  server.use(
    http.post('https://api.test/users/:id/notes', async ({ request, params }) => {
      const url = new URL(request.url);
      const body = (await request.json()) as { text: string };
      return HttpResponse.json(
        { id: params.id, draft: url.searchParams.get('draft'), auth: request.headers.get('authorization'), text: body.text },
        { status: 201 },
      );
    }),
  );
  const res = await fetch('https://api.test/users/7/notes?draft=1', {
    method: 'POST',
    headers: { authorization: 'Bearer t', 'content-type': 'application/json' },
    body: JSON.stringify({ text: 'hi' }),
  });
  console.log(res.status, await res.json());
});
```

```text
▶ 201 { id: '7', draft: '1', auth: 'Bearer t', text: 'hi' }
✓ reads params, query, headers and body
```

---

## 4. Необроблені запити і `onUnhandledFrame`

Запит, для якого немає обробника, MSW обробляє за стратегією з `listen`:

| Значення | Поведінка |
|---|---|
| `'warn'` (за замовчуванням) | попередження в консоль, запит іде в **справжню** мережу |
| `'bypass'` | без повідомлень, запит іде в мережу |
| `'error'` | повідомлення про помилку, `fetch` відхиляється з `TypeError: fetch failed` |
| функція `({ frame, defaults })` | власна логіка, наприклад ігнорувати певні адреси |

У тестах потрібне `'error'`: забутий обробник має давати червоний тест, а не справжній запит. В MSW 3 опція називається `onUnhandledFrame`, бо крім HTTP-запитів вона стосується й WebSocket-з'єднань. Стара назва `onUnhandledRequest` з MSW 2 (і з прикладів у документації Vitest) не викликає помилки, а просто ігнорується:

```ts
import { test, beforeAll, afterAll } from 'vitest';
import { setupServer } from 'msw/node';

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: 'error' } as never));
afterAll(() => server.close());

test('old option name', async () => {
  try {
    await fetch('http://127.0.0.1:65000/nothing');
  } catch (e) {
    console.log((e as Error).message, (e as { cause?: { code?: string } }).cause?.code);
  }
});
```

```text
⚠ [MSW] Warning: intercepted a request without a matching request handler:
▶ fetch failed ECONNREFUSED
✓ old option name
```

Стратегія лишилася `'warn'`: MSW попередив і пропустив запит у справжню мережу, де з'єднання з портом 65000 відхилено (`ECONNREFUSED`). Якби адреса існувала, тест отримав би справжню відповідь. Той самий тест із правильною назвою:

```ts
import { test, beforeAll, afterAll } from 'vitest';
import { setupServer } from 'msw/node';

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());

test('new option name', async () => {
  try {
    await fetch('http://127.0.0.1:65000/nothing');
  } catch (e) {
    console.log((e as Error).message, '|', ((e as Error).cause as Error).message);
  }
});
```

```text
⚠ [MSW] Error: intercepted a request without a matching request handler:
▶ fetch failed | [MSW] Cannot bypass a request when using the "error" strategy for the "onUnhandledFrame" option.
✓ new option name
```

Код застосунку часто ловить помилки мережі сам (як `greet` вище). Тоді `'error'` не робить тест червоним — лише видно повідомлення `[MSW] Error`. Надійніше перевіряти, що всі запити оброблені, через події (розділ 6).

---

## 5. Сценарії: перевизначення, помилки, затримки

Початкові обробники описують «щасливий шлях». Окремий тест перевизначає потрібну адресу через `server.use`, а `resetHandlers` в `afterEach` повертає все назад:

```ts
import { getUser } from './api';

export async function loadUser(id: number) {
  try {
    return { ok: true as const, user: await getUser(id) };
  } catch (e) {
    return { ok: false as const, error: (e as Error).message };
  }
}
```

```ts
import { test, expect } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from './mocks/server';
import { loadUser } from './load';

test('happy path', async () => {
  expect(await loadUser(1)).toEqual({ ok: true, user: { id: 1, name: 'Ann' } });
});

test('server error', async () => {
  server.use(http.get('https://api.test/users/:id', () => new HttpResponse(null, { status: 500 })));
  expect(await loadUser(1)).toEqual({ ok: false, error: 'HTTP 500' });
});

test('network error', async () => {
  server.use(http.get('https://api.test/users/:id', () => HttpResponse.error()));
  expect(await loadUser(1)).toEqual({ ok: false, error: 'fetch failed' });
});

test('broken JSON', async () => {
  server.use(http.get('https://api.test/users/:id', () => HttpResponse.text('<html>')));
  const result = await loadUser(1);
  expect(result.ok).toBe(false);
});

test('handlers are reset after each test', async () => {
  expect(await loadUser(2)).toEqual({ ok: true, user: { id: 2, name: 'Ann' } });
});
```

```text
✓ happy path
✓ server error
✓ network error
✓ broken JSON
✓ handlers are reset after each test
```

### Одноразові відповіді і повтори

`{ once: true }` робить обробник одноразовим: після першого збігу він вимикається, і наступні запити йдуть до інших обробників. Так перевіряють повтори:

```ts
export async function fetchWithRetry(url: string, attempts = 3): Promise<Response> {
  let last: Response | undefined;
  for (let i = 0; i < attempts; i++) {
    last = await fetch(url);
    if (last.status < 500) return last;
  }
  return last!;
}
```

```ts
import { test, expect } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from './mocks/server';
import { fetchWithRetry } from './retry';

test('retries 5xx until success', async () => {
  let calls = 0;
  server.use(
    http.get('https://api.test/flaky', () => new HttpResponse(null, { status: 503 }), { once: true }),
    http.get('https://api.test/flaky', () => {
      calls++;
      return HttpResponse.text('ok');
    }),
  );
  const res = await fetchWithRetry('https://api.test/flaky');
  expect(await res.text()).toBe('ok');
  expect(calls).toBe(1);
});
```

```text
✓ retries 5xx until success
```

### Затримки і таймаути

`delay(ms)` з `msw` затримує відповідь; `delay('infinite')` — ніколи не відповідає. З фальшивим часом затримку «прокручують» через `vi.advanceTimersByTimeAsync`. Для таймаутів клієнт передає `signal`; `AbortSignal.timeout` дає `TimeoutError`, `AbortController.abort()` — `AbortError`:

```ts
import { test, expect, vi } from 'vitest';
import { http, HttpResponse, delay } from 'msw';
import { server } from './mocks/server';

test('slow response with fake timers', async () => {
  vi.useFakeTimers();
  server.use(
    http.get('https://api.test/slow', async () => {
      await delay(5000);
      return HttpResponse.text('done');
    }),
  );
  const pending = fetch('https://api.test/slow').then(r => r.text());
  await vi.advanceTimersByTimeAsync(5000);
  expect(await pending).toBe('done');
  vi.useRealTimers();
});

test('timeout', async () => {
  server.use(
    http.get('https://api.test/hang', async () => {
      await delay('infinite');
      return HttpResponse.text('never');
    }),
  );
  await expect(fetch('https://api.test/hang', { signal: AbortSignal.timeout(50) })).rejects.toMatchObject({ name: 'TimeoutError' });
});

test('manual abort', async () => {
  server.use(
    http.get('https://api.test/hang', async () => {
      await delay('infinite');
      return HttpResponse.text('never');
    }),
  );
  const controller = new AbortController();
  const pending = fetch('https://api.test/hang', { signal: controller.signal });
  controller.abort();
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
});
```

```text
✓ slow response with fake timers
✓ timeout
✓ manual abort
```

### Паралельні тести

`server.use` змінює спільний список обробників. Якщо тести файлу йдуть паралельно (`test.concurrent`), перевизначення одного тесту бачить інший. `server.boundary(fn)` повертає функцію, всередині якої `use` діє лише для цього виклику:

```ts
import { test, expect } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from './mocks/server';
import { getUser } from './api';

test.concurrent(
  'sees its own override',
  server.boundary(async () => {
    server.use(http.get('https://api.test/users/:id', () => HttpResponse.json({ id: 1, name: 'Bob' })));
    expect((await getUser(1)).name).toBe('Bob');
  }),
);

test.concurrent('keeps the default', async () => {
  expect((await getUser(1)).name).toBe('Ann');
});
```

```text
✓ sees its own override
✓ keeps the default
```

---

## 6. Перевірка того, що пішло в мережу

Найкраща перевірка — за результатом: «після збереження користувач з'явився у списку». Коли важливий сам запит (правильне тіло, заголовок авторизації, відсутність зайвих запитів), є два підходи.

Перший — зберегти запит в обробнику:

```ts
export async function saveUser(name: string, token: string) {
  const res = await fetch('https://api.test/users', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ name }),
  });
  return res.status;
}
```

```ts
import { test, expect } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from './mocks/server';
import { saveUser } from './save';

test('sends name and token', async () => {
  const seen: Request[] = [];
  server.use(
    http.post('https://api.test/users', ({ request }) => {
      seen.push(request.clone());
      return new HttpResponse(null, { status: 201 });
    }),
  );
  expect(await saveUser('Ann', 't1')).toBe(201);
  expect(seen).toHaveLength(1);
  expect(seen[0].headers.get('authorization')).toBe('Bearer t1');
  expect(await seen[0].json()).toEqual({ name: 'Ann' });
});
```

```text
✓ sends name and token
```

`request.clone()` потрібен, якщо обробник сам читає тіло: інакше тест отримає вже прочитаний потік.

Другий — події життєвого циклу `server.events`: `request:start`, `request:match`, `request:unhandled`, `request:end`, `response:mocked`, `response:bypass`, `unhandledException`. Їх зручно використати в `setupFiles`, щоб будь-який необроблений запит робив тест червоним, навіть якщо код застосунку проковтнув помилку мережі:

```ts
export async function greetSafe() {
  try {
    const res = await fetch('https://api.test/user/1');
    return `Hello, ${(await res.json()).name}!`;
  } catch {
    return 'Hello, guest!';
  }
}
```

```ts
import { test, expect, afterEach } from 'vitest';
import { server } from './mocks/server';
import { greetSafe } from './greetSafe';

const unhandled: string[] = [];
server.events.on('request:unhandled', ({ request }) => {
  unhandled.push(`${request.method} ${request.url}`);
});

afterEach(() => {
  expect(unhandled, 'unhandled requests').toEqual([]);
});

test('typo in URL is caught', async () => {
  expect(await greetSafe()).toBe('Hello, guest!');
});
```

```text
⚠ [MSW] Error: intercepted a request without a matching request handler:
✗ typo in URL is caught — unhandled requests: expected [ 'GET https://api.test/user/1' ] to deeply equal []
```

Сам тест зелений, бо `greetSafe` ловить помилку, але перевірка в `afterEach` показує, що запит пішов на `/user/1` замість `/users/1`.

---

## 7. Власний HTTP-сервер у тестах

Коли тестують сервер, мокати нічого не треба: його запускають на порту `0` (система дає вільний порт), шлють справжні запити й закривають після тестів. Порт `0` важливий, бо файли тестів виконуються паралельно, і фіксований порт дасть `EADDRINUSE`.

```ts
import { createServer } from 'node:http';

export function createApp() {
  const todos: { id: number; title: string }[] = [];
  return createServer(async (req, res) => {
    res.setHeader('content-type', 'application/json');
    if (req.method === 'GET' && req.url === '/todos') {
      res.end(JSON.stringify(todos));
      return;
    }
    if (req.method === 'POST' && req.url === '/todos') {
      let raw = '';
      for await (const chunk of req) raw += chunk;
      const { title } = JSON.parse(raw || '{}');
      if (!title) {
        res.statusCode = 400;
        res.end(JSON.stringify({ error: 'title is required' }));
        return;
      }
      const todo = { id: todos.length + 1, title };
      todos.push(todo);
      res.statusCode = 201;
      res.end(JSON.stringify(todo));
      return;
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ error: 'not found' }));
  });
}
```

Сервер зручно оформити фікстурою: тест, що його просить, отримує свіжий екземпляр і адресу, а прибирання гарантоване:

```ts
import { test as base, expect } from 'vitest';
import type { AddressInfo } from 'node:net';
import { createApp } from './app';

const test = base.extend('url', async ({}, { onCleanup }) => {
  const server = createApp();
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  onCleanup(() => new Promise<void>(resolve => server.close(() => resolve())));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

test('creates and lists todos', async ({ url }) => {
  const created = await fetch(`${url}/todos`, { method: 'POST', body: JSON.stringify({ title: 'Tea' }) });
  expect(created.status).toBe(201);
  expect(await created.json()).toEqual({ id: 1, title: 'Tea' });
  expect(await (await fetch(`${url}/todos`)).json()).toEqual([{ id: 1, title: 'Tea' }]);
});

test('validates input', async ({ url }) => {
  const res = await fetch(`${url}/todos`, { method: 'POST', body: '{}' });
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ error: 'title is required' });
});

test('starts empty', async ({ url }) => {
  expect(await (await fetch(`${url}/todos`)).json()).toEqual([]);
});

test('unknown route', async ({ url }) => {
  expect((await fetch(`${url}/nope`)).status).toBe(404);
});
```

```text
✓ creates and lists todos
✓ validates input
✓ starts empty
✓ unknown route
```

Третій тест показує, навіщо свіжий сервер: дані з першого тесту не потрапили в третій. Якщо запуск дорогий, фікстуру роблять `{ scope: 'file' }`, а стан очищають окремо.

Якщо в тому самому процесі ввімкнено MSW з `'error'`, запити до локального сервера теж вважаються необробленими. Для них додають `http.all('http://127.0.0.1:*', () => passthrough())` або обробляють адресу у функції `onUnhandledFrame`.

---

## 8. База даних

### Мокати чи ні

Мок бази (`vi.mock('./db')`) перевіряє лише те, що код викликав «щось» з «чимось». Він не помітить помилки в SQL, порушення обмежень (`UNIQUE`, `NOT NULL`, зовнішніх ключів), неправильного порядку сортування. Тому шар доступу до даних тестують на справжній базі, а моки лишають для коду вище за нього.

| Варіант | Швидкість | Схожість на продакшн |
|---|---|---|
| SQLite у пам'яті (`node:sqlite`, `:memory:`) | мілісекунди | та сама SQL-логіка, якщо продакшн теж SQLite |
| той самий рушій, що в продакшні (PostgreSQL у Docker, Testcontainers) | секунди на старт | повна |
| мок репозиторію | миттєво | жодної |

`node:sqlite` вбудований у Node 22.5+ і в Node 24 позначений як експериментальний: при першому імпорті Node друкує `ExperimentalWarning`. Рядки, які повертає `all()`/`get()`, мають прототип `null` і друкуються як `[Object: null prototype]`, але `toEqual` порівнює їх зі звичайними об'єктами без проблем.

### Транзакція на кожен тест

Створювати схему для кожного тесту — повільно. Не очищати — тести залежать один від одного. Класичне рішення: одна база на файл, а кожен тест працює всередині транзакції, яку після тесту відкочують:

```ts
import type { DatabaseSync } from 'node:sqlite';

export const schema = `
create table users (
  id integer primary key,
  email text not null unique,
  name text not null
)`;

export function createUsersRepo(db: DatabaseSync) {
  return {
    add(email: string, name: string) {
      const r = db.prepare('insert into users (email, name) values (?, ?)').run(email, name);
      return Number(r.lastInsertRowid);
    },
    byEmail(email: string) {
      return db.prepare('select id, email, name from users where email = ?').get(email);
    },
    count() {
      return (db.prepare('select count(*) as n from users').get() as { n: number }).n;
    },
  };
}
```

```ts
import { test as base } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { schema, createUsersRepo } from './users-repo';

export const test = base
  .extend('db', { scope: 'file' }, ({}, { onCleanup }) => {
    const db = new DatabaseSync(':memory:');
    db.exec(schema);
    onCleanup(() => db.close());
    return db;
  })
  .extend('repo', ({ db }, { onCleanup }) => {
    db.exec('begin');
    onCleanup(() => db.exec('rollback'));
    return createUsersRepo(db);
  });
```

```ts
import { expect } from 'vitest';
import { test } from './db-test';

test('adds a user', ({ repo }) => {
  const id = repo.add('ann@x.dev', 'Ann');
  expect(repo.byEmail('ann@x.dev')).toEqual({ id, email: 'ann@x.dev', name: 'Ann' });
});

test('starts from a clean table', ({ repo }) => {
  expect(repo.count()).toBe(0);
});

test('email is unique', ({ repo }) => {
  repo.add('ann@x.dev', 'Ann');
  expect(() => repo.add('ann@x.dev', 'Other')).toThrow('UNIQUE constraint failed: users.email');
});
```

```text
✓ adds a user
✓ starts from a clean table
✓ email is unique
```

Другий тест бачить порожню таблицю, хоча перший додав рядок: транзакцію відкотили. Схема створюється один раз на файл.

Обмеження підходу:

- **Вкладені транзакції.** Якщо код сам викликає `begin`, SQLite відповідає `cannot start a transaction within a transaction`. Такий код переписують на `savepoint name` / `release name`, які можна вкладати, або тестують на окремій базі без зовнішньої транзакції.
- **Кілька з'єднань.** Транзакція бачна лише своєму з'єднанню. Якщо застосунок відкриває власне з'єднання, тестова транзакція його не обгорне.
- **Тест без фікстури `repo`** працює поза транзакцією, і його зміни лишаються для наступних тестів. Фікстуру можна зробити `{ auto: true }`, щоб транзакція відкривалася для кожного тесту.

### Паралельні воркери

Файли тестів виконуються в різних воркерах одночасно ([[15 Конфігурація, проєкти і продуктивність|нотатка 15]]). База `:memory:` своя в кожного з'єднання, тож конфліктів немає. Для бази у файлі чи на сервері кожному воркеру дають свою: Vitest виставляє `process.env.VITEST_POOL_ID` (номер слота, від 1 до кількості воркерів), тож назва `test-${process.env.VITEST_POOL_ID}.db` або схема PostgreSQL `test_${process.env.VITEST_POOL_ID}` не перетнуться між паралельними файлами.

---

## 9. Як обрати рівень

| Що тестується | Рівень |
|---|---|
| компонент чи сервіс, якому байдуже, як працює клієнт API | мок модуля клієнта або MSW |
| сам клієнт API: URL, заголовки, обробка кодів і помилок | MSW |
| один простий виклик у маленькому модулі | ручна підміна `fetch` |
| власний HTTP-сервер | справжній сервер на порту `0` |
| SQL, обмеження, міграції | справжня база (у пам'яті або в контейнері), транзакція на тест |
| бізнес-логіка над репозиторієм | фейковий репозиторій у пам'яті або мок |

Правило: підміняйте на межі, яку не контролюєте (чужий API), і не підміняйте те, що контролюєте й хочете перевірити (свій SQL, свій сервер). Чим більше справжнього коду бере участь, тим менше тест знає про деталі реалізації.

---

## 10. Типові помилки в розумінні

| Хибне уявлення | Як насправді |
|---|---|
| «`mockResolvedValue(Response.json(...))` підійде для кількох викликів» | тіло читається один раз; потрібна фабрика в `mockImplementation` |
| «`onUnhandledRequest: 'error'` заборонить справжні запити» | у MSW 3 опція називається `onUnhandledFrame`; стара назва ігнорується, і запит іде в мережу |
| «`'error'` гарантує червоний тест» | лише якщо код не ловить помилку мережі; надійніше — подія `request:unhandled` |
| «`server.use` діє лише в поточному тесті» | діє до `resetHandlers`; без нього перевизначення переходить у наступні тести |
| «Паралельні тести можуть безпечно викликати `server.use`» | список обробників спільний; потрібен `server.boundary` |
| «Фіксований порт для тестового сервера — нормально» | паралельні файли конфліктують; порт `0` |
| «Базу краще мокати — так швидше» | мок не перевіряє SQL і обмеження; SQLite у пам'яті майже такий самий швидкий |
| «Транзакція на тест ізолює все» | лише одне з'єднання і без власних `begin` у коді |
| «`params.id` — число» | параметри шляху завжди рядки |
| «MSW змінює код застосунку» | ні, він перехоплює виклики мережевих модулів; код робить звичайний `fetch` |

---

## 11. Шпаргалка

```ts
vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ id: 1 }));

import { setupServer } from 'msw/node';
import { http, HttpResponse, delay, passthrough } from 'msw';

export const server = setupServer(http.get('https://api.test/users/:id', ({ params }) => HttpResponse.json({ id: Number(params.id) })));

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

server.use(http.get(url, () => new HttpResponse(null, { status: 500 })));
server.use(http.get(url, () => HttpResponse.error()));
server.use(http.get(url, () => HttpResponse.text('once'), { once: true }));
server.use(http.get(url, async () => { await delay('infinite'); return HttpResponse.text(''); }));
server.events.on('request:unhandled', ({ request }) => unhandled.push(request.url));
test.concurrent('x', server.boundary(async () => { server.use(...); }));

server.listen(0, '127.0.0.1', resolve);
const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

const test = base
  .extend('db', { scope: 'file' }, ({}, { onCleanup }) => { const db = new DatabaseSync(':memory:'); db.exec(schema); onCleanup(() => db.close()); return db; })
  .extend('tx', ({ db }, { onCleanup }) => { db.exec('begin'); onCleanup(() => db.exec('rollback')); return db; });
```

---

## Задачі для закріплення

Відповідь на задачу з кодом — що покаже `vitest run`: `✓` пройдено, `✗` провалено, `▶` вивід консолі, `⚠` вивід у stderr. У задачах 11–30 сервер MSW і setup-файл такі:

```ts
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';

export const server = setupServer(
  http.get('https://api.test/users/:id', ({ params }) => HttpResponse.json({ id: Number(params.id), name: 'Ann' })),
);
```

```ts
import { beforeAll, afterEach, afterAll } from 'vitest';
import { server } from './src/mocks/server';

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());
```

### Рівень 1. Підміна `fetch`

**1.** Що покаже Vitest?

```ts
import { test, expect, vi } from 'vitest';

async function getName() {
  const res = await fetch('https://api.test/me');
  return (await res.json()).name;
}

test('t', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ name: 'Ann' }));
  expect(await getName()).toBe('Ann');
});
```

**2.** Що покаже Vitest?

```ts
import { test, expect, vi } from 'vitest';

async function getName() {
  const res = await fetch('https://api.test/me');
  return (await res.json()).name;
}

test('t', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ name: 'Ann' }));
  expect(await getName()).toBe('Ann');
  expect(await getName()).toBe('Ann');
});
```

**3.** Що виведе файл?

```ts
import { test, vi } from 'vitest';

test('t', async () => {
  const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('ok'));
  await fetch('https://api.test/a', { method: 'DELETE' });
  console.log(spy.mock.calls[0]);
});
```

**4.** Що покаже Vitest? Чому?

```ts
import { test, expect, vi } from 'vitest';

async function remove(id: number) {
  const res = await fetch(`https://api.test/items/${id}`, { method: 'DELETE' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}

test('t', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(null, { status: 403 }));
  await expect(remove(1)).rejects.toThrow('HTTP 403');
});
```

**5.** Що виведе файл?

```ts
import { test, vi } from 'vitest';

test('t', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('Not JSON'));
  try {
    await (await fetch('https://api.test/a')).json();
  } catch (e) {
    console.log((e as Error).name);
  }
});
```

**6.** Що покаже Vitest? Чому порядок тестів важливий?

```ts
import { test, expect, vi } from 'vitest';

test('stubs fetch', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ stub: true })));
  expect(await (await fetch('https://api.test')).json()).toEqual({ stub: true });
});

test('expects the real fetch', () => {
  expect(vi.isMockFunction(globalThis.fetch)).toBe(false);
});
```

**7.** Виправте задачу 6 так, щоб обидва тести пройшли, не змінюючи самих тестів.

**8.** Що виведе файл?

```ts
import { test, vi } from 'vitest';

test('t', async () => {
  try {
    await fetch('/api/users');
  } catch (e) {
    console.log((e as Error).message);
  }
});
```

**9.** Що покаже Vitest?

```ts
import { test, expect, vi } from 'vitest';

async function post(name: string) {
  return fetch('https://api.test/users', { method: 'POST', body: JSON.stringify({ name }) });
}

test('t', async () => {
  const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(null, { status: 201 }));
  await post('Ann');
  expect(spy).toHaveBeenCalledWith('https://api.test/users', { method: 'POST', body: '{"name":"Ann"}' });
  expect(JSON.parse(spy.mock.calls[0][1]!.body as string)).toEqual({ name: 'Ann' });
});
```

**10.** Чим перевірка з другого `expect` у задачі 9 краща за першу?

### Рівень 2. MSW: основи

**11.** Що покаже Vitest?

```ts
import { test, expect } from 'vitest';

test('t', async () => {
  const res = await fetch('https://api.test/users/42');
  expect(await res.json()).toEqual({ id: 42, name: 'Ann' });
});
```

**12.** Що виведе файл?

```ts
import { test } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from './src/mocks/server';

test('t', async () => {
  server.use(http.get('https://api.test/users/:id', ({ params }) => HttpResponse.json({ type: typeof params.id })));
  console.log(await (await fetch('https://api.test/users/1')).json());
});
```

**13.** Що виведе файл?

```ts
import { test } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from './src/mocks/server';

test('t', async () => {
  server.use(
    http.get('https://api.test/search', ({ request }) => {
      const url = new URL(request.url);
      return HttpResponse.json({ q: url.searchParams.get('q'), page: url.searchParams.get('page') });
    }),
  );
  console.log(await (await fetch('https://api.test/search?q=tea')).json());
});
```

**14.** Що виведе файл?

```ts
import { test } from 'vitest';

test('t', async () => {
  try {
    await fetch('https://api.test/posts/1');
  } catch (e) {
    console.log((e as Error).message);
  }
});
```

**15.** Що покаже Vitest? Чому тест зелений, хоча обробника немає?

```ts
import { test, expect } from 'vitest';

async function countPosts() {
  try {
    return (await (await fetch('https://api.test/posts')).json()).length;
  } catch {
    return 0;
  }
}

test('t', async () => {
  expect(await countPosts()).toBe(0);
});
```

**16.** Що виведе файл?

```ts
import { test } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from './src/mocks/server';

test('t', async () => {
  server.use(
    http.post('https://api.test/users', async ({ request }) => {
      const body = (await request.json()) as { name: string };
      return HttpResponse.json({ id: 1, ...body }, { status: 201 });
    }),
  );
  const res = await fetch('https://api.test/users', { method: 'POST', body: JSON.stringify({ name: 'Bob' }) });
  console.log(res.status, res.statusText, await res.json());
});
```

**17.** Що виведе файл?

```ts
import { test } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from './src/mocks/server';

test('t', async () => {
  server.use(http.get('https://api.test/users/:id', () => HttpResponse.json({ id: 0, name: 'Override' })));
  console.log((await (await fetch('https://api.test/users/1')).json()).name);
});

test('u', async () => {
  console.log((await (await fetch('https://api.test/users/1')).json()).name);
});
```

**18.** Що виведе файл, якщо прибрати `server.resetHandlers()` з `afterEach` у setup-файлі? Поясніть без запуску, спираючись на задачу 17.

**19.** Що виведе файл?

```ts
import { test } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from './src/mocks/server';

test('t', async () => {
  server.use(
    http.get('https://api.test/users/:id', ({ params }) => {
      if (params.id === 'me') return HttpResponse.json({ id: 0, name: 'Me' });
    }),
  );
  console.log((await (await fetch('https://api.test/users/me')).json()).name);
  console.log((await (await fetch('https://api.test/users/3')).json()).name);
});
```

**20.** Що виведе файл?

```ts
import { test } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from './src/mocks/server';

test('t', async () => {
  server.use(http.get('https://api.test/files/*', ({ request }) => HttpResponse.text(new URL(request.url).pathname)));
  console.log(await (await fetch('https://api.test/files/a/b/c.txt')).text());
  console.log(server.listHandlers().length);
});
```

### Рівень 3. Помилки, затримки, повтори

**21.** Що покаже Vitest?

```ts
import { test, expect } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from './src/mocks/server';

test('t', async () => {
  server.use(http.get('https://api.test/users/:id', () => HttpResponse.error()));
  await expect(fetch('https://api.test/users/1')).rejects.toThrow('fetch failed');
});
```

**22.** Що виведе файл?

```ts
import { test } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from './src/mocks/server';

test('t', async () => {
  server.use(http.get('https://api.test/users/:id', () => new HttpResponse('Server exploded', { status: 500 })));
  const res = await fetch('https://api.test/users/1');
  console.log(res.ok, res.status, await res.text());
});
```

**23.** Що виведе файл?

```ts
import { test } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from './src/mocks/server';

test('t', async () => {
  server.use(http.get('https://api.test/users/:id', () => HttpResponse.json({ id: 1, name: 'First' }), { once: true }));
  for (let i = 0; i < 3; i++) console.log((await (await fetch('https://api.test/users/1')).json()).name);
});
```

**24.** Що виведе файл?

```ts
import { test } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from './src/mocks/server';

test('t', async () => {
  server.use(http.get('https://api.test/users/:id', () => HttpResponse.json({ id: 1, name: 'Once' }), { once: true }));
  await fetch('https://api.test/users/1');
  server.restoreHandlers();
  console.log((await (await fetch('https://api.test/users/1')).json()).name);
});
```

**25.** Що покаже Vitest?

```ts
import { test, expect } from 'vitest';
import { http, HttpResponse, delay } from 'msw';
import { server } from './src/mocks/server';

test('t', async () => {
  server.use(
    http.get('https://api.test/slow', async () => {
      await delay(300);
      return HttpResponse.text('ok');
    }),
  );
  await expect(fetch('https://api.test/slow', { signal: AbortSignal.timeout(100) })).rejects.toMatchObject({ name: 'TimeoutError' });
});
```

**26.** Що покаже Vitest?

```ts
import { test, expect, vi } from 'vitest';
import { http, HttpResponse, delay } from 'msw';
import { server } from './src/mocks/server';

test('t', async () => {
  vi.useFakeTimers();
  server.use(
    http.get('https://api.test/slow', async () => {
      await delay(60_000);
      return HttpResponse.text('finally');
    }),
  );
  const pending = fetch('https://api.test/slow').then(r => r.text());
  await vi.advanceTimersByTimeAsync(60_000);
  expect(await pending).toBe('finally');
  vi.useRealTimers();
});
```

**27.** Що виведе файл?

```ts
import { test } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from './src/mocks/server';

async function withRetry(url: string) {
  for (let i = 1; ; i++) {
    const res = await fetch(url);
    if (res.ok || i === 3) return { status: res.status, attempts: i };
  }
}

test('t', async () => {
  server.use(
    http.get('https://api.test/x', () => new HttpResponse(null, { status: 502 }), { once: true }),
    http.get('https://api.test/x', () => new HttpResponse(null, { status: 502 }), { once: true }),
    http.get('https://api.test/x', () => HttpResponse.text('ok')),
  );
  console.log(await withRetry('https://api.test/x'));
});
```

**28.** Що виведе файл?

```ts
import { test } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from './src/mocks/server';

test('t', async () => {
  server.use(http.get('https://api.test/old', () => HttpResponse.redirect('https://api.test/users/9', 301)));
  const res = await fetch('https://api.test/old');
  console.log(res.redirected, res.url, (await res.json()).id);
});
```

**29.** Що покаже Vitest?

```ts
import { test, expect } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from './src/mocks/server';

test.concurrent('a', async () => {
  server.use(http.get('https://api.test/users/:id', () => HttpResponse.json({ id: 1, name: 'A' })));
  await new Promise(r => setTimeout(r, 20));
  expect((await (await fetch('https://api.test/users/1')).json()).name).toBe('A');
});

test.concurrent('b', async () => {
  await new Promise(r => setTimeout(r, 10));
  server.use(http.get('https://api.test/users/:id', () => HttpResponse.json({ id: 1, name: 'B' })));
  expect((await (await fetch('https://api.test/users/1')).json()).name).toBe('B');
});
```

**30.** Виправте задачу 29 так, щоб обидва тести пройшли й лишилися паралельними.

### Рівень 4. Сервер і база даних

У задачах 31–40 використовуються такі модулі:

```ts
import { createServer } from 'node:http';

export function createApp() {
  let hits = 0;
  return createServer((req, res) => {
    hits++;
    if (req.url === '/health') {
      res.end('ok');
      return;
    }
    if (req.url === '/hits') {
      res.end(String(hits));
      return;
    }
    res.statusCode = 404;
    res.end('not found');
  });
}
```

```ts
import { DatabaseSync } from 'node:sqlite';

export function openDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    create table products (id integer primary key, title text not null, price integer not null check (price >= 0));
    create table orders (id integer primary key, product_id integer not null references products(id), qty integer not null);
  `);
  db.exec('pragma foreign_keys = on');
  return db;
}
```

**31.** Що покаже Vitest?

```ts
import { test, expect, beforeAll, afterAll } from 'vitest';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from './src/app';

let server: Server;
let url: string;

beforeAll(async () => {
  server = createApp();
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>(r => server.close(() => r())));

test('health', async () => {
  expect(await (await fetch(`${url}/health`)).text()).toBe('ok');
});

test('hits', async () => {
  expect(await (await fetch(`${url}/hits`)).text()).toBe('1');
});
```

**32.** Перепишіть задачу 31 так, щоб кожен тест отримував свіжий сервер через фікстуру, і тест `hits` пройшов.

**33.** Що виведе файл?

```ts
import { test } from 'vitest';
import { createApp } from './src/app';

test('t', async () => {
  const a = createApp();
  const b = createApp();
  await new Promise<void>(r => a.listen(0, '127.0.0.1', r));
  await new Promise<void>(r => b.listen(0, '127.0.0.1', r));
  const pa = (a.address() as { port: number }).port;
  const pb = (b.address() as { port: number }).port;
  console.log(pa > 0, pb > 0, pa !== pb);
  a.close();
  b.close();
});
```

**34.** Що виведе файл?

```ts
import { test } from 'vitest';
import { openDb } from './src/db';

test('t', () => {
  const db = openDb();
  db.prepare('insert into products (title, price) values (?, ?)').run('Tea', 120);
  const row = db.prepare('select * from products').get();
  console.log(row);
  console.log(JSON.stringify(row));
});
```

**35.** Що покаже Vitest?

```ts
import { test, expect } from 'vitest';
import { openDb } from './src/db';

test('negative price', () => {
  const db = openDb();
  expect(() => db.prepare('insert into products (title, price) values (?, ?)').run('Tea', -1)).toThrow('CHECK constraint failed');
});

test('missing product', () => {
  const db = openDb();
  expect(() => db.prepare('insert into orders (product_id, qty) values (?, ?)').run(99, 1)).toThrow('FOREIGN KEY constraint failed');
});
```

**36.** Що виведе файл?

```ts
import { test as base } from 'vitest';
import { openDb } from './src/db';

const test = base
  .extend('db', { scope: 'file' }, ({}, { onCleanup }) => {
    const db = openDb();
    onCleanup(() => db.close());
    return db;
  })
  .extend('tx', ({ db }, { onCleanup }) => {
    db.exec('begin');
    onCleanup(() => db.exec('rollback'));
    return db;
  });

test('a', ({ tx }) => {
  tx.prepare('insert into products (title, price) values (?, ?)').run('Tea', 1);
  console.log('a', tx.prepare('select count(*) as n from products').get());
});

test('b', ({ db }) => {
  db.prepare('insert into products (title, price) values (?, ?)').run('Cake', 2);
});

test('c', ({ tx }) => {
  console.log('c', tx.prepare('select title from products').all());
});
```

**37.** Що виведе файл?

```ts
import { test } from 'vitest';
import { openDb } from './src/db';

function placeOrder(db: ReturnType<typeof openDb>, productId: number, qty: number) {
  db.exec('begin');
  try {
    db.prepare('insert into orders (product_id, qty) values (?, ?)').run(productId, qty);
    db.exec('commit');
  } catch (e) {
    db.exec('rollback');
    throw e;
  }
}

test('t', () => {
  const db = openDb();
  db.prepare('insert into products (title, price) values (?, ?)').run('Tea', 1);
  db.exec('begin');
  try {
    placeOrder(db, 1, 2);
  } catch (e) {
    console.log((e as Error).message);
  }
});
```

**38.** Перепишіть `placeOrder` із задачі 37 так, щоб вона працювала і всередині тестової транзакції, і без неї.

**39.** Що виведе файл?

```ts
import { test } from 'vitest';

test('t', () => {
  console.log(typeof process.env.VITEST_POOL_ID, Number(process.env.VITEST_POOL_ID) >= 1);
});
```

**40.** Два тестові файли працюють з однією базою PostgreSQL і обидва очищають таблицю `users` у `beforeEach`. Іноді тест одного файлу бачить порожню таблицю посеред своєї роботи. Чому і як це виправити?

### Рівень 5. Практика

**41.** Напишіть тести для `getWeather` з MSW: успішна відповідь перетворюється на рядок; код 404 дає `'unknown city'`; мережева помилка — `'offline'`.

```ts
export async function getWeather(city: string) {
  try {
    const res = await fetch(`https://weather.test/v1/now?city=${encodeURIComponent(city)}`);
    if (res.status === 404) return 'unknown city';
    if (!res.ok) return 'error';
    const { temp, sky } = (await res.json()) as { temp: number; sky: string };
    return `${city}: ${temp}°C, ${sky}`;
  } catch {
    return 'offline';
  }
}
```

**42.** Напишіть тест, який перевіряє, що `login` надсилає `POST` з JSON-тілом і повертає токен, а на `401` кидає `'Invalid credentials'`.

```ts
export async function login(email: string, password: string) {
  const res = await fetch('https://api.test/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (res.status === 401) throw new Error('Invalid credentials');
  return ((await res.json()) as { token: string }).token;
}
```

**43.** Напишіть тест для `fetchAll`: він має пройти по всіх сторінках, поки сервер повертає `next`.

```ts
export async function fetchAll(url: string): Promise<number[]> {
  const out: number[] = [];
  let next: string | null = url;
  while (next) {
    const page = (await (await fetch(next)).json()) as { items: number[]; next: string | null };
    out.push(...page.items);
    next = page.next;
  }
  return out;
}
```

**44.** Напишіть тест для `withTimeout`: якщо сервер не відповідає за 1 с, функція повертає `null`. Тест не повинен чекати секунду реального часу.

```ts
export async function withTimeout(url: string) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1000);
  try {
    return await (await fetch(url, { signal: controller.signal })).text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
```

**45.** Напишіть тест, що доводить: `cachedUser` робить один мережевий запит на два виклики з тим самим `id`.

```ts
const cache = new Map<number, Promise<unknown>>();

export function cachedUser(id: number) {
  if (!cache.has(id)) cache.set(id, fetch(`https://api.test/users/${id}`).then(r => r.json()));
  return cache.get(id)!;
}
```

**46.** Напишіть тести для HTTP-сервера `createNotesApp`: `POST /notes` створює нотатку, `GET /notes/:id` повертає її, неіснуючий `id` дає 404. Сервер — через фікстуру.

```ts
import { createServer } from 'node:http';

export function createNotesApp() {
  const notes = new Map<number, string>();
  return createServer(async (req, res) => {
    const match = req.url?.match(/^\/notes\/(\d+)$/);
    if (req.method === 'POST' && req.url === '/notes') {
      let body = '';
      for await (const c of req) body += c;
      const id = notes.size + 1;
      notes.set(id, JSON.parse(body).text);
      res.statusCode = 201;
      res.end(JSON.stringify({ id }));
    } else if (req.method === 'GET' && match) {
      const text = notes.get(Number(match[1]));
      res.statusCode = text === undefined ? 404 : 200;
      res.end(text === undefined ? '' : JSON.stringify({ id: Number(match[1]), text }));
    } else {
      res.statusCode = 404;
      res.end();
    }
  });
}
```

**47.** Напишіть тести для репозиторію `createProductsRepo` з транзакцією на кожен тест: додавання, пошук дешевших за ціну (відсортовано за ціною), відмова для від'ємної ціни.

```ts
import type { DatabaseSync } from 'node:sqlite';

export const schema = 'create table products (id integer primary key, title text not null, price integer not null check (price >= 0))';

export function createProductsRepo(db: DatabaseSync) {
  return {
    add(title: string, price: number) {
      return Number(db.prepare('insert into products (title, price) values (?, ?)').run(title, price).lastInsertRowid);
    },
    cheaperThan(max: number) {
      return db.prepare('select title, price from products where price < ? order by price').all(max);
    },
  };
}
```

**48.** Додайте до setup-файлу перевірку, що робить тест червоним за будь-який необроблений запит, навіть якщо код застосунку ловить помилку. Перевірте на `greetSafe`.

```ts
export async function greetSafe() {
  try {
    const res = await fetch('https://api.test/user/1');
    return `Hello, ${(await res.json()).name}!`;
  } catch {
    return 'Hello, guest!';
  }
}
```

**49.** Сервіс `syncOrders` бере замовлення з зовнішнього API і зберігає в SQLite. Напишіть тест: MSW віддає два замовлення, після синхронізації в базі два рядки; повторна синхронізація не створює дублікатів.

```ts
import type { DatabaseSync } from 'node:sqlite';

export async function syncOrders(db: DatabaseSync) {
  const orders = (await (await fetch('https://shop.test/orders')).json()) as { id: string; total: number }[];
  const upsert = db.prepare('insert into orders (id, total) values (?, ?) on conflict(id) do update set total = excluded.total');
  for (const o of orders) upsert.run(o.id, o.total);
  return orders.length;
}
```

**50.** Для кожної ситуації оберіть рівень підміни (мок модуля, підміна `fetch`, MSW, справжній сервер, справжня база) і поясніть вибір: (а) React-компонент списку товарів, що бере дані з `useProducts()`; (б) SDK для платіжного API з повторами й підписом запитів; (в) REST-сервер на `node:http`; (г) функція, що будує складний SQL-звіт; (ґ) сервіс, якому потрібна лише відповідь репозиторію `findUser`.

### Відповіді

**1.**

```text
✓ t
```

**2.**

```text
✗ t — Body is unusable: Body has already been read
```

Друге читання того самого `Response` падає: тіло — потік, а `mockResolvedValue` віддає той самий об'єкт.

**3.**

```text
▶ [ 'https://api.test/a', { method: 'DELETE' } ]
✓ t
```

**4.**

```text
✓ t
```

**5.**

```text
▶ SyntaxError
✓ t
```

**6.**

```text
✓ stubs fetch
✗ expects the real fetch — expected true to be false // Object.is equality
```

`vi.stubGlobal` діє до явного `vi.unstubAllGlobals()` і переходить у наступні тести файлу.

**7.** Додати прибирання — `afterEach(() => vi.unstubAllGlobals())` у файлі або `unstubGlobals: true` у конфігурації:

```ts
import { test, expect, vi, afterEach } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
});

test('stubs fetch', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ stub: true })));
  expect(await (await fetch('https://api.test')).json()).toEqual({ stub: true });
});

test('expects the real fetch', () => {
  expect(vi.isMockFunction(globalThis.fetch)).toBe(false);
});
```

**8.**

```text
▶ Failed to parse URL from /api/users
✓ t
```

У Node немає `location`, тому відносна адреса не має бази. У `happy-dom`/`jsdom` вона розв'язується відносно `http://localhost:3000/`.

**9.**

```text
✓ t
```

**10.** Перша перевірка порівнює рядок тіла символ у символ: зміна порядку полів чи пробілів у `JSON.stringify` зламає тест. Друга розбирає JSON і порівнює дані. Обидві все одно прив'язані до форми виклику `fetch(url, init)`; з MSW обробник отримав би нормалізований `Request` незалежно від форми.

**11.**

```text
✓ t
```

**12.**

```text
▶ { type: 'string' }
✓ t
```

**13.**

```text
▶ { q: 'tea', page: null }
✓ t
```

Відсутній параметр запиту дає `null`.

**14.**

```text
⚠ [MSW] Error: intercepted a request without a matching request handler:
▶ fetch failed
✓ t
```

**15.**

```text
⚠ [MSW] Error: intercepted a request without a matching request handler:
✓ t
```

Обробника немає, MSW відхиляє запит, але `countPosts` ловить помилку й повертає `0` — саме те, що перевіряє тест. Повідомлення `[MSW] Error` у stderr — єдиний слід. Див. задачу 48.

**16.**

```text
▶ 201 Created { id: 1, name: 'Bob' }
✓ t
```

**17.**

```text
▶ Override
▶ Ann
✓ t
✓ u
```

**18.** Без `resetHandlers` перевизначення з тесту `t` лишилося б активним, і тест `u` теж вивів би `Override`. Порядок тестів почав би впливати на результат.

**19.**

```text
▶ Me
▶ Ann
✓ t
```

Resolver, що нічого не повертає, передає запит наступному обробнику — початковому.

**20.**

```text
▶ /files/a/b/c.txt
▶ 2
✓ t
```

**21.**

```text
✓ t
```

**22.**

```text
▶ false 500 Server exploded
✓ t
```

**23.**

```text
▶ First
▶ Ann
▶ Ann
✓ t
```

**24.**

```text
▶ Once
✓ t
```

**25.**

```text
✓ t
```

**26.**

```text
✓ t
```

Хвилина фальшивого часу минає за мілісекунди.

**27.**

```text
▶ { status: 200, attempts: 3 }
✓ t
```

**28.**

```text
▶ true https://api.test/users/9 9
✓ t
```

**29.**

```text
✓ b
✗ a — expected 'Ann' to be 'A' // Object.is equality
```

Обидва тести змінюють спільний список обробників. Тест `b` закінчується першим, і `afterEach` з `server.resetHandlers()` прибирає **всі** перевизначення, включно з тим, що додав `a`. Коли `a` нарешті робить запит, лишився лише початковий обробник. Якби `b` закінчився пізніше, `a` отримав би `B` — результат залежить від таймінгу.

**30.** Обгорнути обидва тести в `server.boundary`:

```ts
import { test, expect } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from './src/mocks/server';

test.concurrent(
  'a',
  server.boundary(async () => {
    server.use(http.get('https://api.test/users/:id', () => HttpResponse.json({ id: 1, name: 'A' })));
    await new Promise(r => setTimeout(r, 20));
    expect((await (await fetch('https://api.test/users/1')).json()).name).toBe('A');
  }),
);

test.concurrent(
  'b',
  server.boundary(async () => {
    await new Promise(r => setTimeout(r, 10));
    server.use(http.get('https://api.test/users/:id', () => HttpResponse.json({ id: 1, name: 'B' })));
    expect((await (await fetch('https://api.test/users/1')).json()).name).toBe('B');
  }),
);
```

**31.**

```text
✓ health
✗ hits — expected '2' to be '1' // Object.is equality
```

Сервер спільний для файлу: запит `/health` теж збільшив лічильник.

**32.**

```ts
import { test as base, expect } from 'vitest';
import type { AddressInfo } from 'node:net';
import { createApp } from './src/app';

const test = base.extend('url', async ({}, { onCleanup }) => {
  const server = createApp();
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  onCleanup(() => new Promise<void>(r => server.close(() => r())));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

test('health', async ({ url }) => {
  expect(await (await fetch(`${url}/health`)).text()).toBe('ok');
});

test('hits', async ({ url }) => {
  expect(await (await fetch(`${url}/hits`)).text()).toBe('1');
});
```

**33.**

```text
▶ true true true
✓ t
```

**34.**

```text
▶ [Object: null prototype] { id: 1, title: 'Tea', price: 120 }
▶ {"id":1,"title":"Tea","price":120}
✓ t
```

**35.**

```text
✓ negative price
✓ missing product
```

`openDb` вмикає `pragma foreign_keys` — без неї SQLite не перевіряє зовнішні ключі.

**36.**

```text
▶ a [Object: null prototype] { n: 1 }
▶ c [ [Object: null prototype] { title: 'Cake' } ]
✓ a
✓ b
✓ c
```

Тест `b` працює з базою напряму, поза транзакцією, і його рядок лишився для `c`.

**37.**

```text
▶ cannot start a transaction within a transaction
✓ t
```

**38.** Використати точку збереження: `savepoint` можна вкладати в транзакцію, а без транзакції вона сама її відкриває:

```ts
import { test, expect } from 'vitest';
import { openDb } from './src/db';

function placeOrder(db: ReturnType<typeof openDb>, productId: number, qty: number) {
  db.exec('savepoint place_order');
  try {
    db.prepare('insert into orders (product_id, qty) values (?, ?)').run(productId, qty);
    db.exec('release place_order');
  } catch (e) {
    db.exec('rollback to place_order');
    db.exec('release place_order');
    throw e;
  }
}

test('inside a test transaction', () => {
  const db = openDb();
  db.prepare('insert into products (title, price) values (?, ?)').run('Tea', 1);
  db.exec('begin');
  placeOrder(db, 1, 2);
  expect(db.prepare('select count(*) as n from orders').get()).toEqual({ n: 1 });
  db.exec('rollback');
  expect(db.prepare('select count(*) as n from orders').get()).toEqual({ n: 0 });
});

test('without a transaction, failure is rolled back', () => {
  const db = openDb();
  expect(() => placeOrder(db, 99, 1)).toThrow('FOREIGN KEY');
  expect(db.isTransaction).toBe(false);
});
```

**39.**

```text
▶ string true
✓ t
```

**40.** Файли тестів виконуються паралельно в різних воркерах. `beforeEach` одного файлу очищає таблицю посеред тесту іншого. Рішення: окрема база чи схема на воркер (`test_${process.env.VITEST_POOL_ID}`), транзакція на тест замість очищення, або, як крайній захід, послідовний запуск цих файлів (`fileParallelism: false`, [[15 Конфігурація, проєкти і продуктивність|нотатка 15]]).

**41.**

```ts
import { test, expect, beforeAll, afterEach, afterAll } from 'vitest';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { getWeather } from './src/weather';

const server = setupServer(
  http.get('https://weather.test/v1/now', ({ request }) => {
    const city = new URL(request.url).searchParams.get('city');
    if (city === 'Kyiv') return HttpResponse.json({ temp: 21, sky: 'clear' });
    return new HttpResponse(null, { status: 404 });
  }),
);

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

test('formats a known city', async () => {
  expect(await getWeather('Kyiv')).toBe('Kyiv: 21°C, clear');
});

test('unknown city', async () => {
  expect(await getWeather('Atlantis')).toBe('unknown city');
});

test('offline', async () => {
  server.use(http.get('https://weather.test/v1/now', () => HttpResponse.error()));
  expect(await getWeather('Kyiv')).toBe('offline');
});
```

**42.**

```ts
import { test, expect, beforeAll, afterEach, afterAll } from 'vitest';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { login } from './src/auth';

const server = setupServer(
  http.post('https://api.test/login', async ({ request }) => {
    const { email, password } = (await request.json()) as { email: string; password: string };
    if (request.headers.get('content-type') !== 'application/json') return new HttpResponse(null, { status: 415 });
    if (email === 'ann@x.dev' && password === 'secret') return HttpResponse.json({ token: 'tok-1' });
    return new HttpResponse(null, { status: 401 });
  }),
);

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

test('returns a token for valid credentials', async () => {
  expect(await login('ann@x.dev', 'secret')).toBe('tok-1');
});

test('rejects wrong password', async () => {
  await expect(login('ann@x.dev', 'nope')).rejects.toThrow('Invalid credentials');
});
```

Обробник сам перевіряє метод, заголовок і тіло: якщо клієнт надішле щось інше, він не отримає токен, і перший тест упаде.

**43.**

```ts
import { test, expect, beforeAll, afterAll } from 'vitest';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { fetchAll } from './src/pages';

const pages: Record<string, { items: number[]; next: string | null }> = {
  '1': { items: [1, 2], next: 'https://api.test/items?page=2' },
  '2': { items: [3, 4], next: 'https://api.test/items?page=3' },
  '3': { items: [5], next: null },
};

const server = setupServer(
  http.get('https://api.test/items', ({ request }) => {
    const page = new URL(request.url).searchParams.get('page') ?? '1';
    return HttpResponse.json(pages[page]);
  }),
);

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());

test('collects all pages', async () => {
  expect(await fetchAll('https://api.test/items')).toEqual([1, 2, 3, 4, 5]);
});
```

**44.**

```ts
import { test, expect, beforeAll, afterAll, vi } from 'vitest';
import { setupServer } from 'msw/node';
import { http, HttpResponse, delay } from 'msw';
import { withTimeout } from './src/timeout';

const server = setupServer(
  http.get('https://api.test/hang', async () => {
    await delay('infinite');
    return HttpResponse.text('never');
  }),
  http.get('https://api.test/fast', () => HttpResponse.text('fast')),
);

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());

test('returns null after 1 s', async () => {
  vi.useFakeTimers();
  const pending = withTimeout('https://api.test/hang');
  await vi.advanceTimersByTimeAsync(1000);
  expect(await pending).toBeNull();
  vi.useRealTimers();
});

test('returns the body when the server is fast', async () => {
  expect(await withTimeout('https://api.test/fast')).toBe('fast');
});
```

**45.**

```ts
import { test, expect, beforeAll, afterAll } from 'vitest';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { cachedUser } from './src/cache';

let calls = 0;
const server = setupServer(
  http.get('https://api.test/users/:id', ({ params }) => {
    calls++;
    return HttpResponse.json({ id: Number(params.id) });
  }),
);

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());

test('one request for two calls', async () => {
  const [a, b] = await Promise.all([cachedUser(1), cachedUser(1)]);
  expect(a).toEqual({ id: 1 });
  expect(b).toBe(a);
  expect(calls).toBe(1);
});
```

**46.**

```ts
import { test as base, expect } from 'vitest';
import type { AddressInfo } from 'node:net';
import { createNotesApp } from './src/notes-app';

const test = base.extend('url', async ({}, { onCleanup }) => {
  const server = createNotesApp();
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  onCleanup(() => new Promise<void>(r => server.close(() => r())));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

test('creates and reads a note', async ({ url }) => {
  const created = await fetch(`${url}/notes`, { method: 'POST', body: JSON.stringify({ text: 'buy tea' }) });
  expect(created.status).toBe(201);
  const { id } = await created.json();
  const res = await fetch(`${url}/notes/${id}`);
  expect(await res.json()).toEqual({ id, text: 'buy tea' });
});

test('unknown id is 404', async ({ url }) => {
  expect((await fetch(`${url}/notes/1`)).status).toBe(404);
});
```

**47.**

```ts
import { test as base, expect } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { schema, createProductsRepo } from './src/products-repo';

const test = base
  .extend('db', { scope: 'file' }, ({}, { onCleanup }) => {
    const db = new DatabaseSync(':memory:');
    db.exec(schema);
    onCleanup(() => db.close());
    return db;
  })
  .extend('repo', { auto: true }, ({ db }, { onCleanup }) => {
    db.exec('begin');
    onCleanup(() => db.exec('rollback'));
    return createProductsRepo(db);
  });

test('adds products with increasing ids', ({ repo }) => {
  expect(repo.add('Tea', 120)).toBe(1);
  expect(repo.add('Cake', 80)).toBe(2);
});

test('finds cheaper products sorted by price', ({ repo }) => {
  repo.add('Tea', 120);
  repo.add('Cake', 80);
  repo.add('Water', 20);
  expect(repo.cheaperThan(100)).toEqual([
    { title: 'Water', price: 20 },
    { title: 'Cake', price: 80 },
  ]);
});

test('rejects a negative price', ({ repo }) => {
  expect(() => repo.add('Bug', -1)).toThrow('CHECK constraint failed');
});
```

**48.** До setup-файлу додають підписку на `request:unhandled` і перевірку в `afterEach`:

```ts
import { beforeAll, afterEach, afterAll, expect } from 'vitest';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';

export const server = setupServer(
  http.get('https://api.test/users/:id', ({ params }) => HttpResponse.json({ id: Number(params.id), name: 'Ann' })),
);

const unhandled: string[] = [];
server.events.on('request:unhandled', ({ request }) => {
  unhandled.push(`${request.method} ${request.url}`);
});

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  server.resetHandlers();
  const list = unhandled.splice(0);
  expect(list, 'unhandled requests').toEqual([]);
});
afterAll(() => server.close());
```

```ts
import { test, expect } from 'vitest';
import { greetSafe } from './src/greetSafe';

test('greets', async () => {
  expect(await greetSafe()).toBe('Hello, guest!');
});
```

```text
⚠ [MSW] Error: intercepted a request without a matching request handler:
✗ greets — unhandled requests: expected [ 'GET https://api.test/user/1' ] to deeply equal []
```

Тест червоний через перевірку в `afterEach`, і повідомлення називає адресу з помилкою: `/user/1` замість `/users/1`.

**49.**

```ts
import { test, expect, beforeAll, afterAll } from 'vitest';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { DatabaseSync } from 'node:sqlite';
import { syncOrders } from './src/sync';

const server = setupServer(
  http.get('https://shop.test/orders', () =>
    HttpResponse.json([
      { id: 'A-1', total: 100 },
      { id: 'A-2', total: 250 },
    ]),
  ),
);

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());

test('stores orders without duplicates', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec('create table orders (id text primary key, total integer not null)');
  expect(await syncOrders(db)).toBe(2);
  await syncOrders(db);
  expect(db.prepare('select id, total from orders order by id').all()).toEqual([
    { id: 'A-1', total: 100 },
    { id: 'A-2', total: 250 },
  ]);
  db.close();
});
```

**50.** (а) Мок модуля `useProducts` або MSW: компонент не повинен знати, як влаштований клієнт; MSW кращий, якщо хочеться перевірити й сам хук. (б) MSW: SDK і є клієнтом, тож перевіряти треба справжні запити, заголовки підпису і повтори. (в) Справжній сервер на порту `0`: мокати нічого — тестується сам сервер. (г) Справжня база, бажано того самого рушія, що в продакшні: SQL неможливо перевірити моком. (ґ) Мок або фейковий репозиторій у пам'яті: сервіс перевіряє власну логіку, а репозиторій має окремі тести.
