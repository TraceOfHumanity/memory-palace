# HTTP-сервер без фреймворку

Express, Fastify, Nest — усі стоять на `node:http`. Напишіть сервер руками раз — і зникне магія: чому тіло запиту треба збирати, звідки `headers already sent` і як один повільний клієнт може тримати сервер у заручниках.

Пов'язані нотатки: [адреса, `fetch`, CORS](../../browser/url.md), [потоки](streams/01-streams-overview.md), [[03 Процес, аргументи і сигнали]], [[08 Мережа нижче HTTP]], [[NestJS — зміст]], [[Nginx — зміст]].

---

## 1. Запит і відповідь — потоки

```js
import { createServer } from "node:http";
import { once } from "node:events";
const server = createServer((req, res) => {
  console.log(req.method, req.url, req.headers["x-name"]);
  res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Привіт");
});
await once(server.listen(0), "listening");
const url = `http://localhost:${server.address().port}`;
const r = await fetch(`${url}/users?page=2`, { headers: { "X-Name": "Ann" } });
console.log(r.status, await r.text());
server.close();
```

```text
GET /users?page=2 Ann
200 Привіт
```

- `req` — потік **читання**: заголовки вже є, тіло ще їде.
- `res` — потік **запису**: спершу заголовки, потім тіло, наприкінці `end()`. Забули `end` — клієнт чекає вічно.
- Імена заголовків у `req.headers` — малими літерами.
- `req.url` — лише шлях із параметрами. Розібрати: `new URL(req.url, "http://localhost")`.

Після першого байта тіла заголовків не змінити:

```js
import { createServer } from "node:http";
import { once } from "node:events";
const server = createServer((req, res) => {
  res.write("start");
  try {
    res.setHeader("X-Late", "1");
  } catch (e) {
    console.log(e.code, res.headersSent);
  }
  res.end();
});
await once(server.listen(0), "listening");
await (await fetch(`http://localhost:${server.address().port}`)).text();
server.close();
```

```text
ERR_HTTP_HEADERS_SENT true
```

Найчастіша причина — забутий `return` після відповіді з помилкою.

## 2. Тіло запиту

`body.mjs`

```js
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export const readJson = async (req, limit = 100000) => {
  if (!/^application\/json\b/.test(req.headers["content-type"] ?? "")) throw new HttpError(415, "expected JSON");
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, "body is too large");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "invalid JSON");
  }
};
```

`main.mjs`

```js
import { Readable } from "node:stream";
import { readJson } from "./body.mjs";
const request = (chunks, type = "application/json") => Object.assign(Readable.from(chunks), { headers: { "content-type": type } });
console.log(await readJson(request([Buffer.from('{"a'), Buffer.from('":1}')])));
for (const [chunks, type] of [[[Buffer.from("{")]], [[Buffer.alloc(200000)]], [[], "text/plain"]]) {
  await readJson(request(chunks, type)).catch((e) => console.log(e.status, e.message));
}
```

```bash
node main.mjs
```

```text
{ a: 1 }
400 invalid JSON
413 body is too large
415 expected JSON
```

**Межа обов'язкова.** Без неї один клієнт надішле десять гігабайтів у вашу пам'ять. Рахуйте **байти, що прийшли**, а не довіряйте `Content-Length`. Збирайте `Buffer`, а не рядки: літера може розрізатися між шматками.

## 3. Маршрути й помилки

`app.mjs`

```js
import { HttpError } from "./error.mjs";
export const createApp = () => {
  const routes = [];
  const app = async (req, res) => {
    const { pathname, searchParams } = new URL(req.url, "http://localhost");
    try {
      const found = routes.map((r) => ({ ...r, match: r.pattern.exec(pathname) })).filter((r) => r.match);
      const route = found.find((r) => r.method === req.method);
      if (!route) throw found.length ? new HttpError(405, "method not allowed") : new HttpError(404, "not found");
      const { status = 200, body } = await route.handler({ req, params: { ...route.match.groups }, query: searchParams });
      send(res, status, body);
    } catch (error) {
      const known = error instanceof HttpError;
      if (!known) console.log("log:", error.message);
      if (res.headersSent) res.destroy(error);
      else send(res, known ? error.status : 500, { error: known ? error.message : "internal error" });
    }
  };
  const send = (res, status, body) => {
    const text = body === undefined ? "" : JSON.stringify(body);
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Content-Length": Buffer.byteLength(text) });
    res.end(text);
  };
  app.on = (method, path, handler) => {
    routes.push({ method, handler, pattern: new RegExp(`^${path.replace(/:(\w+)/g, "(?<$1>[^/]+)")}$`) });
    return app;
  };
  return app;
};
```

`error.mjs`

```js
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
```

`main.mjs`

```js
import { createServer } from "node:http";
import { once } from "node:events";
import { createApp } from "./app.mjs";
const app = createApp()
  .on("GET", "/users/:id", ({ params }) => ({ body: { id: params.id } }))
  .on("GET", "/broken", () => { throw new Error("password=secret in message"); });
const server = createServer(app);
await once(server.listen(0), "listening");
const url = `http://localhost:${server.address().port}`;
for (const [path, method] of [["/users/5"], ["/users/5", "DELETE"], ["/nope"], ["/broken"]]) {
  const r = await fetch(url + path, { method });
  console.log(r.status, await r.text());
}
server.close();
```

```bash
node main.mjs
```

```text
200 {"id":"5"}
405 {"error":"method not allowed"}
404 {"error":"not found"}
log: password=secret in message
500 {"error":"internal error"}
```

- **Відома** помилка йде клієнтові, **невідома** — лише в журнал: у її тексті може бути таємниця.
- `async`-обробник, що впав без `catch`, — необроблена відмова й смерть процесу. Один `try` навколо всіх.
- `Content-Length` — у **байтах** (`Buffer.byteLength`), а не в літерах.

## 4. Проміжні обробники

Уся ідея Express — функції, які передають хід далі:

```js
const compose = (layers) => (ctx) => {
  const run = (i) => (i === layers.length ? undefined : layers[i](ctx, () => run(i + 1)));
  return run(0);
};
const app = compose([
  async (ctx, next) => {
    ctx.log.push("in");
    await next();
    ctx.log.push("out");
  },
  async (ctx, next) => {
    if (!ctx.user) ctx.status = 401;
    else await next();
  },
  async (ctx) => { ctx.status = 200; },
]);
for (const user of [null, "Ann"]) {
  const ctx = { user, log: [] };
  await app(ctx);
  console.log(ctx.status, ctx.log);
}
```

```text
401 [ 'in', 'out' ]
200 [ 'in', 'out' ]
```

Перший бачить і шлях туди, і назад: там міряють час, відкривають транзакцію, ловлять помилки.

## 5. Файли й потоки

Великий файл **не читають у пам'ять**, а переливають. І ніколи не вірять шляху з адреси:

`main.mjs`

```js
import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import path from "node:path";
import { once } from "node:events";
const root = path.join(import.meta.dirname, "public");
const types = { ".html": "text/html; charset=utf-8", ".txt": "text/plain; charset=utf-8" };
const resolve = (url) => {
  const file = path.join(root, decodeURIComponent(new URL(url, "http://localhost").pathname));
  return file.startsWith(root + path.sep) ? file : null;
};
console.log(resolve("/a.txt") === path.join(root, "a.txt"), resolve("/..%2f..%2fsecret.txt"));
const server = createServer(async (req, res) => {
  const file = resolve(req.url);
  const info = file && (await stat(file).catch(() => null));
  if (!info?.isFile()) return res.writeHead(404).end();
  const etag = `"${info.size}-${info.mtimeMs}"`;
  if (req.headers["if-none-match"] === etag) return res.writeHead(304).end();
  res.writeHead(200, { "Content-Type": types[path.extname(file)] ?? "application/octet-stream", "Content-Length": info.size, ETag: etag });
  await pipeline(createReadStream(file), res).catch(() => {});
});
await once(server.listen(0), "listening");
const url = `http://localhost:${server.address().port}/a.txt`;
const first = await fetch(url);
console.log(first.status, (await first.text()).trim());
console.log((await fetch(url, { headers: { "If-None-Match": first.headers.get("etag") } })).status);
server.close();
```

`public/a.txt`

```text
hello
```

```bash
node main.mjs
```

```text
true null
200 hello
304
```

`%2f` — закодована скісна риска: без перевірки після `join` віддали б файл поза папкою. У продакшні статику віддає Nginx або CDN.

## 6. Повільні й недобрі клієнти

| Налаштування | Захищає від |
|---|---|
| `server.headersTimeout` | хто шле заголовки по байту (Slowloris) |
| `server.requestTimeout` | хто годинами шле тіло |
| `server.keepAliveTimeout` | з'єднань без діла |
| `server.maxHeadersCount`, межа тіла | великого запиту |

`keepAliveTimeout` має бути **більшим**, ніж у проксі перед вами. Інакше Node закриє з'єднання в ту мить, коли проксі шле в нього запит, і клієнт побачить випадкову 502.

**Клієнт пішов** — припиніть роботу для нього:

```js
import { createServer } from "node:http";
import { once } from "node:events";
const server = createServer(async (req, res) => {
  const controller = new AbortController();
  res.on("close", () => { if (!res.writableFinished) controller.abort(); });
  await new Promise((resolve) => {
    const t = setTimeout(resolve, 1000);
    controller.signal.addEventListener("abort", () => {
      clearTimeout(t);
      console.log("query cancelled");
      resolve();
    });
  });
  res.end();
});
await once(server.listen(0), "listening");
await fetch(`http://localhost:${server.address().port}`, { signal: AbortSignal.timeout(30) }).catch((e) => console.log(e.name));
await new Promise((r) => setTimeout(r, 30));
server.close();
```

```text
TimeoutError
query cancelled
```

## 7. Клієнтський бік

`fetch` у Node тримає з'єднання відкритими сам. Завжди ставте межу часу й **дочитуйте тіло**: непрочитане тримає з'єднання.

Повторюють лише безпечне: `GET`, `PUT`, `DELETE` або `POST` з ключем ідемпотентності; з паузою, що росте; на 502, 503, 504 і мережеві помилки, а не на 400.

Адреса від користувача в `fetch` на сервері — **SSRF**: він попросить `http://169.254.169.254/` або вашу внутрішню адмінку. Дозвольте лише відомі домени.

## Ключовий приклад: `POST /orders`

**Спосіб 1.** Один файл із `if (req.url === …)`. Для трьох маршрутів — годиться.

**Спосіб 2.** Логіка окремо від HTTP:

```js
const createOrders = ({ save }) => async (input) => {
  if (!Array.isArray(input?.items) || !input.items.length) return { status: 422, body: { error: "items are required" } };
  const id = await save(input.items);
  return { status: 201, body: { id } };
};
const orders = createOrders({ save: async () => 7 });
console.log(await orders({ items: ["tea"] }), await orders({}));
```

```text
{ status: 201, body: { id: 7 } } { status: 422, body: { error: 'items are required' } }
```

Правило перевіряється без сервера й порту.

**Спосіб 3.** Фреймворк: перевірка схем, документація, плагіни, сотні виправлених дрібниць. Для справжнього API беріть його. Fastify або Nest — і та сама межа між HTTP та логікою.

**Урок:** HTTP — лише двері. За ними має бути звичайна функція.

## Кілька способів зрозуміти

- **Дві труби.** Одна тече до вас, друга — від вас. Маршрутизатор вирішує, що між ними.
- **Цибуля.** Проміжні обробники — шари: запит іде всередину, відповідь — назовні крізь ті самі.
- **Лист і конверт.** Заголовки — конверт. Коли його заклеїли й кинули в скриньку, адреси не виправити.

## Передбачте

```js
import { createServer } from "node:http";
import { once } from "node:events";
const server = createServer((req, res) => {
  if (req.url === "/a") res.end("a");
  if (!res.writableEnded) res.end("b");
  console.log(res.writableEnded);
});
await once(server.listen(0), "listening");
console.log(await (await fetch(`http://localhost:${server.address().port}/a`)).text());
server.close();
```

```text
true
a
```

*Міркування:* `res.end()` не є `return`: код іде далі. Без перевірки `writableEnded` була б друга спроба відповісти.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Немає `return` після відповіді | `ERR_HTTP_HEADERS_SENT` | `return` |
| Тіло без межі | пам'ять | рахувати байти |
| Текст помилки клієнтові | витік | 500 і журнал |
| `path.join(root, url)` без перевірки | чужі файли | перевірити початок |
| `keepAliveTimeout` менший, ніж у проксі | випадкові 502 | більший |
| `readFile` для відео | пам'ять | `pipeline` |
| `text.length` у `Content-Length` | обрізана кирилиця | `Buffer.byteLength` |

## Шпаргалка

| Треба | Запис |
|---|---|
| Сервер | `createServer(handler).listen(port)` |
| Адреса | `new URL(req.url, "http://localhost")` |
| Потік у відповідь | `await pipeline(stream, res)` |
| Чи почалася відповідь | `res.headersSent` |
| Клієнт пішов | `res.on("close")` + `writableFinished` |
| Закритися | `server.close()`, `closeIdleConnections()` |

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чому `req.body` немає?

**2.** Який статус: немає ресурсу; погані дані; не увійшов; увійшов, але не можна; створено?

**3.** Що виведе код?

```js
console.log("Їжа".length, Buffer.byteLength("Їжа"));
```

**4.** Чому сервер «висить» на запиті, хоч обробник виконався?

**5.** Навіщо `listen(0)`?

### Рівень 2. Розібратися

**6.** Раз на тисячу запитів Nginx віддає 502, а Node нічого не бачить. Чому?

**7.** Знайдіть діру: `createReadStream("./files/" + req.query.name)`.

**8.** Чому не можна показувати клієнтові `error.stack`?

**9.** `for await (const chunk of req)` впав з `ECONNRESET` / `aborted`. Що робити?

### Рівень 3. Написати

**10.** Обмеження запитів за вікном часу.

**11.** `fetch` з межею часу й повтором.

**12.** Віддати довгу вибірку як NDJSON, не збираючи її в пам'яті.

**13.** Перевірити підпис вебхука за сирим тілом.

### Відповіді

1. Тіло — потік, який ще не прочитано. `body` додають фреймворки після читання й розбору.

2. 404; 400 або 422; 401; 403; 201.

3. `3 6` — кирилична літера в UTF-8 — два байти, і саме їх чекає `Content-Length`.

4. Не викликано `res.end()`.

5. Система дасть вільний порт. Зручно в тестах: паралельні не зіткнуться.

6. Node закрив «порожнє» з'єднання в мить, коли проксі ним скористався. `keepAliveTimeout` має бути довшим, ніж у проксі.

7. `name=../../.env`. Звести шлях і перевірити, що він усередині папки, а краще зберігати файли під власними номерами.

8. У ньому шляхи, версії, інколи дані. Клієнтові — номер помилки, за яким її знайдуть у журналі.

9. Клієнт обірвав надсилання. Припинити роботу; відповідати вже нікому.

10. Один з розв'язків:

   ```js
   const rateLimit = (max, windowMs) => {
     const hits = new Map();
     return (key, now) => {
       const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
       const allowed = recent.length < max;
       if (allowed) recent.push(now);
       hits.set(key, recent);
       return { allowed, retryAfter: allowed ? 0 : Math.ceil((recent[0] + windowMs - now) / 1000) };
     };
   };
   const check = rateLimit(2, 10000);
   console.log([0, 1000, 2000, 10500].map((t) => check("ip", t)));
   ```

   ```text
   [
     { allowed: true, retryAfter: 0 },
     { allowed: true, retryAfter: 0 },
     { allowed: false, retryAfter: 8 },
     { allowed: true, retryAfter: 0 }
   ]
   ```
   Старі ключі слід час від часу прибирати, а для кількох копій — рахувати в Redis.

11. Один з розв'язків:

   ```js
   const fetchRetry = async (doFetch, { tries = 3, base = 1 } = {}) => {
     for (let i = 1; ; i++) {
       try {
         const r = await doFetch(AbortSignal.timeout(1000));
         if (![502, 503, 504].includes(r.status) || i === tries) return r;
         await r.body?.cancel();
       } catch (e) {
         if (i === tries) throw e;
       }
       await new Promise((r) => setTimeout(r, base * 2 ** i * (0.5 + Math.random() / 2)));
     }
   };
   let n = 0;
   const r = await fetchRetry(async () => new Response("x", { status: ++n < 3 ? 503 : 200 }));
   console.log(r.status, n);
   ```

   ```text
   200 3
   ```

12. Один з розв'язків:

   ```js
   import { createServer } from "node:http";
   import { Readable } from "node:stream";
   import { pipeline } from "node:stream/promises";
   import { once } from "node:events";
   async function* rows() {
     for (let id = 1; id <= 3; id++) yield { id };
   }
   const server = createServer(async (req, res) => {
     res.writeHead(200, { "Content-Type": "application/x-ndjson" });
     await pipeline(rows, async function* (source) {
       for await (const row of source) yield `${JSON.stringify(row)}\n`;
     }, res);
   });
   await once(server.listen(0), "listening");
   console.log(await (await fetch(`http://localhost:${server.address().port}`)).text());
   server.close();
   ```

   ```text
   {"id":1}
   {"id":2}
   {"id":3}
   ```
   `pipeline` сам стримує джерело, коли клієнт читає повільно.

13. Один з розв'язків:

   ```js
   import { createHmac, timingSafeEqual } from "node:crypto";
   const verify = (raw, signature, secret) => {
     const expected = createHmac("sha256", secret).update(raw).digest();
     const given = Buffer.from(signature, "hex");
     return given.length === expected.length && timingSafeEqual(given, expected);
   };
   const raw = Buffer.from('{"id": 1}');
   const good = createHmac("sha256", "test-key").update(raw).digest("hex");
   console.log(verify(raw, good, "test-key"), verify(Buffer.from('{"id":1}'), good, "test-key"), verify(raw, "00", "test-key"));
   ```

   ```text
   true false false
   ```
   Інший пробіл — інший підпис. `timingSafeEqual` не видає збігу часом порівняння.
