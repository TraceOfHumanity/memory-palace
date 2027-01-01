# Потоки в роботі

Завантажити файл від користувача. Віддати відео з середини. Вивантажити мільйон замовлень. Слати події в браузер. Зібрати програму, що дружить із трубами. П'ять задач, які трапляються майже в кожному проєкті, — і в кожній є місце, де наївний розв'язок працює рівно до першого злого клієнта.

Пов'язані нотатки: [04-piping-and-backpressure.md](04-piping-and-backpressure.md), [06-stream-lifecycle-and-errors.md](06-stream-lifecycle-and-errors.md), [[07 HTTP-сервер без фреймворку]], [[04 Дочірні процеси]], [[10 Криптографія і стиснення]], [[Потоки Node.js — зміст]].

---

## 1. Прийняти файл

Що може піти не так: файл завеликий; клієнт обірвав; диск скінчився; ім'я містить `../`; двоє надіслали водночас з однаковим іменем. Одна відповідь на все:

- розмір рахуємо **самі**: `Content-Length` — слова клієнта, його може й не бути;
- пишемо в чернетку, перейменовуємо після успіху;
- ім'я на диску вигадуємо ми, а не клієнт; тут це геш вмісту;
- геш рахуємо дорогою, тим самим проходом.

`upload.mjs`

```js
import { createHash, randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";

class TooLarge extends Error {}

const limitAndHash = (limit, hash) =>
  async function* (source) {
    let bytes = 0;
    for await (const chunk of source) {
      bytes += chunk.length;
      if (bytes > limit) throw new TooLarge(`the limit is ${limit} bytes`);
      hash.update(chunk);
      yield chunk;
    }
  };

export const store = async (source, { folder, limit, signal }) => {
  await mkdir(folder, { recursive: true });
  const draft = join(folder, `${randomUUID()}.part`);
  const hash = createHash("sha256");
  try {
    await pipeline(source, limitAndHash(limit, hash), createWriteStream(draft, { flags: "wx" }), { signal });
    const id = hash.digest("hex").slice(0, 16);
    await rename(draft, join(folder, id));
    return id;
  } catch (error) {
    await rm(draft, { force: true });
    throw error;
  }
};

export const uploadHandler = (options) => async (request, response) => {
  try {
    const id = await store(request, { ...options, signal: AbortSignal.timeout(60_000) });
    response.writeHead(201, { "Content-Type": "application/json" }).end(JSON.stringify({ id }));
  } catch (error) {
    if (response.destroyed) return;
    const status = error instanceof TooLarge ? 413 : 500;
    response.writeHead(status, { Connection: "close" }).end(status === 413 ? error.message : "upload failed");
  }
};
```

`try-upload.mjs`

```js
import { once } from "node:events";
import { readdir } from "node:fs/promises";
import { createServer, request } from "node:http";
import { Readable } from "node:stream";
import { setTimeout as sleep } from "node:timers/promises";
import { store, uploadHandler } from "./upload.mjs";

const server = createServer(uploadHandler({ folder: "files", limit: 1000 }));
server.listen(0);
await once(server, "listening");
const { port } = server.address();

const good = await fetch(`http://localhost:${port}`, { method: "POST", body: "hello" });
console.log(good.status, await good.json());

const cut = request({ port, method: "POST", headers: { "Content-Length": 500 } });
cut.on("error", () => {});
cut.write("only a part");
await sleep(50);
cut.destroy();
await sleep(50);
console.log("after a cut upload:", await readdir("files"));

const large = Readable.from(Array.from({ length: 20 }, () => Buffer.alloc(100)));
console.log(await store(large, { folder: "files", limit: 1000 }).catch((error) => error.message), "| source closed:", large.destroyed);
console.log("files:", await readdir("files"));
server.close();
server.closeAllConnections();
```

```bash
node try-upload.mjs
```

```text
201 { id: '2cf24dba5fb0a30e' }
after a cut upload: [ '2cf24dba5fb0a30e', 'f00fdb5d-55db-4057-92bf-4ba6f60aa8fb.part' ]
the limit is 1000 bytes | source closed: true
files: [ '2cf24dba5fb0a30e', '7333ae47-4140-40f0-8fc3-7f6af85d2588.part' ]
```

Чернеток не лишилося ні після обриву, ні після перевищення. Геш як ім'я дає ще одне: той самий файл, надісланий двічі, займе місце раз.

Тонкість: коли `pipeline` падає, він знищує **запит**, а разом із ним і з'єднання. Тож клієнт із завеликим файлом може побачити не 413, а розрив. Якщо відповідь важлива, перевірте спершу `Content-Length` — чесного клієнта відхилите ввічливо, а нечесного обірве лічильник.

## 2. Віддати частину: `Range`

Перемотати відео, продовжити завантаження — це `Range: bytes=1000-1999`. Сервер відповідає 206 і віддає лише цю частину; `createReadStream` уміє `start` і `end` (**обидва включно**, як і в HTTP).

`ranges.mjs`

```js
export const parseRange = (header, size) => {
  if (!header) return { start: 0, end: size - 1, status: 200 };
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2])) return { start: 0, end: size - 1, status: 200 };
  const [, from, to] = match;
  const start = from ? Number(from) : Math.max(0, size - Number(to));
  const end = from && to ? Math.min(Number(to), size - 1) : size - 1;
  return start > end || start >= size ? { status: 416 } : { start, end, status: 206 };
};
```

`try-ranges.mjs`

```js
import { once } from "node:events";
import { open, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { pipeline } from "node:stream/promises";
import { parseRange } from "./ranges.mjs";

await writeFile("letters.txt", "abcdefghijklmnopqrstuvwxyz");
const server = createServer(async (request, response) => {
  const handle = await open("letters.txt");
  const { size } = await handle.stat();
  const { start, end, status } = parseRange(request.headers.range, size);
  if (status === 416) {
    await handle.close();
    return response.writeHead(416, { "Content-Range": `bytes */${size}` }).end();
  }
  response.writeHead(status, {
    "Accept-Ranges": "bytes",
    "Content-Length": end - start + 1,
    ...(status === 206 && { "Content-Range": `bytes ${start}-${end}/${size}` }),
  });
  await pipeline(handle.createReadStream({ start, end }), response).catch(() => {});
});
server.listen(0);
await once(server, "listening");
for (const range of [undefined, "bytes=0-4", "bytes=23-", "bytes=-2", "bytes=20-900", "bytes=50-60"]) {
  const response = await fetch(`http://localhost:${server.address().port}`, { headers: range ? { Range: range } : {} });
  console.log(String(range).padEnd(13), response.status, response.headers.get("content-range"), await response.text());
}
server.close();
server.closeAllConnections();
```

```bash
node try-ranges.mjs
```

```text
undefined     200 null abcdefghijklmnopqrstuvwxyz
bytes=0-4     206 bytes 0-4/26 abcde
bytes=23-     206 bytes 23-25/26 xyz
bytes=-2      206 bytes 24-25/26 yz
bytes=20-900  206 bytes 20-25/26 uvwxyz
bytes=50-60   416 bytes */26
```

Зверніть увагу на 416: дескриптор закрито **руками**, бо потоку, який зробив би це сам, ще не створено. Кожен вихід між `open` і `pipeline` — можливий витік.

## 3. Вивантажити таблицю

Мільйон рядків із бази у CSV. Ланцюг: курсор → рядки тексту → gzip → відповідь. Головне — щоб і **база** віддавала поступово: `SELECT` без курсора зазвичай складає весь результат у пам'ять ще до першого `yield`.

`export.mjs`

```js
import { once } from "node:events";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { pipeline } from "node:stream/promises";
import { createGzip } from "node:zlib";

const db = new DatabaseSync(":memory:");
db.exec("CREATE TABLE orders (id INTEGER PRIMARY KEY, customer TEXT, total INTEGER)");
db.exec("WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 200000) INSERT INTO orders SELECT i, 'customer ' || (i % 1000), i % 500 FROM n");

let taken = 0;
const csv = function* () {
  yield "id,customer,total\n";
  let lines = "";
  for (const { id, customer, total } of db.prepare("SELECT * FROM orders").iterate()) {
    taken++;
    lines += `${id},${customer},${total}\n`;
    if (lines.length < 64 * 1024) continue;
    yield lines;
    lines = "";
  }
  if (lines) yield lines;
};
const server = createServer(async (request, response) => {
  response.writeHead(200, { "Content-Type": "text/csv; charset=utf-8", "Content-Encoding": "gzip", "Content-Disposition": 'attachment; filename="orders.csv"' });
  await pipeline(csv, createGzip(), response).catch((error) => console.log("stopped:", error.code, "| rows taken, not all:", taken < 200_000));
});
server.listen(0);
await once(server, "listening");
const url = `http://localhost:${server.address().port}`;
const text = await (await fetch(url)).text();
console.log("lines:", text.trimEnd().split("\n").length, "| last:", text.trimEnd().split("\n").at(-1));
taken = 0;
const reader = (await fetch(url)).body.getReader();
await reader.read();
await reader.cancel();
await new Promise((done) => setTimeout(done, 100));
server.close();
server.closeAllConnections();
```

```bash
node export.mjs
```

```text
lines: 200001 | last: 200000,customer 0,0
stopped: ERR_STREAM_PREMATURE_CLOSE | rows taken, not all: true
```

Клієнт передумав — і база перестала віддавати рядки: закриття пройшло `response` → `gzip` → генератор → курсор.

Рядки збирають у шматки по 64 КіБ, а не `yield` на кожен: це в десятки разів менше асинхронних кроків ([11-stream-performance.md](11-stream-performance.md)). Ще одна пастка довгого вивантаження — відкрита транзакція: година повільного завантаження тримає її всю годину. Для великих таблиць надійніше читати сторінками за ключем: `WHERE id > ? ORDER BY id LIMIT 1000`.

Якщо помилка станеться посередині, статус 200 уже поїхав. Клієнт дізнається з обриву з'єднання, тож **не** завершуйте відповідь чемним `end()` у `catch`: половина таблиці виглядатиме цілою.

## 4. Події для браузера

Server-Sent Events — відповідь, яка не закінчується. Три небезпеки: слухач, не прибраний після відходу клієнта; повільний клієнт; проксі, що обриває мовчазне з'єднання.

`events.mjs`

```js
import { EventEmitter, once } from "node:events";
import { createServer } from "node:http";
import { setTimeout as sleep } from "node:timers/promises";

const news = new EventEmitter();
const subscribe = (response, { maxQueue = 64 * 1024, beat = 15_000 } = {}) => {
  response.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
  response.flushHeaders();
  const send = ({ id, text }) => {
    response.write(`id: ${id}\ndata: ${JSON.stringify(text)}\n\n`);
    if (response.writableLength > maxQueue) response.destroy();
  };
  const timer = setInterval(() => response.write(": beat\n\n"), beat);
  news.on("item", send);
  response.on("close", () => {
    clearInterval(timer);
    news.off("item", send);
  });
};
const server = createServer((request, response) => subscribe(response));
server.listen(0);
await once(server, "listening");
const url = `http://localhost:${server.address().port}`;

const reading = new AbortController();
const response = await fetch(url, { signal: reading.signal });
news.emit("item", { id: 1, text: "first" });
news.emit("item", { id: 2, text: "second" });
const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
let text = "";
while (!text.includes("second")) text += (await reader.read()).value;
console.log(text.trim());
console.log("listeners while connected:", news.listenerCount("item"));
reading.abort();
await sleep(50);
console.log("listeners after the client left:", news.listenerCount("item"));

await fetch(url);
for (let i = 0; i < 200; i++) {
  news.emit("item", { id: i, text: "x".repeat(50_000) });
  await sleep(0);
}
console.log("slow client was dropped:", news.listenerCount("item") === 0);
server.close();
server.closeAllConnections();
```

```bash
node events.mjs
```

```text
id: 1
data: "first"

id: 2
data: "second"
listeners while connected: 1
listeners after the client left: 0
slow client was dropped: true
```

Тут протитиск неможливий: новина не чекатиме на клієнта. Лишається вибір, і ми обрали **відключити** того, хто не встигає: браузер під'єднається знову сам і в заголовку `Last-Event-ID` скаже, де спинився.

## 5. Програма для труби

Добра утиліта читає `stdin`, пише в `stdout`, скаржиться в `stderr`, повертає код і не сердиться, коли її перестали слухати.

`upper.mjs`

```js
import { createReadStream } from "node:fs";
import { pipeline } from "node:stream/promises";

const [path] = process.argv.slice(2);
if (!path && process.stdin.isTTY) {
  console.error("usage: upper [file], or pipe text into it");
  process.exit(2);
}
try {
  await pipeline(
    path ? createReadStream(path) : process.stdin,
    async function* (source) {
      const decoder = new TextDecoder();
      for await (const chunk of source) yield decoder.decode(chunk, { stream: true }).toUpperCase();
      yield decoder.decode();
    },
    process.stdout,
  );
} catch (error) {
  if (error.code !== "EPIPE") {
    console.error(`upper: ${error.message}`);
    process.exitCode = 1;
  }
}
```

```text
$ echo "привіт, труби" | node upper.mjs
ПРИВІТ, ТРУБИ
$ yes "line" | node upper.mjs | head -2
LINE
LINE
$ node upper.mjs nothing.txt 2>&1; echo "code $?"
upper: ENOENT: no such file or directory, open 'nothing.txt'
code 1
```

`yes` — нескінченний вхід; `head` узяв два рядки й пішов, `upper` отримав `EPIPE` і завершився, а за ним і `yes`. Якби ми не розрізняли `EPIPE`, користувач бачив би помилку щоразу, як гортає вивід у `less` і виходить.

## 6. Чужа програма як ланка

`ffmpeg`, `pg_dump`, `sort` — готові потокові перетворювачі. Дві вимоги: слухати **код завершення** (кінець `stdout` ще не означає успіху) і вичитувати `stderr`, інакше його труба заповниться й програма зупиниться.

`through.mjs`

```js
import { spawn } from "node:child_process";
import { once } from "node:events";
import { pipeline } from "node:stream/promises";

export const through = (command, args) =>
  async function* (source, { signal } = {}) {
    const child = spawn(command, args, { signal });
    const closed = once(child, "close");
    closed.catch(() => {});
    let complaint = "";
    child.stderr.setEncoding("utf8").on("data", (text) => (complaint = (complaint + text).slice(-500)));
    const feeding = pipeline(source, child.stdin).catch((error) => {
      if (error.code !== "EPIPE" && error.code !== "ERR_STREAM_PREMATURE_CLOSE") throw error;
    });
    feeding.catch(() => child.kill());
    try {
      yield* child.stdout;
      await feeding;
      const [code] = await closed;
      if (code) throw new Error(`${command} exited with ${code}: ${complaint.trim()}`);
    } finally {
      child.kill();
    }
  };

const text = async (source) => (await Array.fromAsync(source)).join("").trim();
console.log(await pipeline(["b\n", "c\n", "a\n"], through("sort", ["-r"]), text));
console.log(await pipeline(["x"], through("sh", ["-c", "cat; echo half; echo 'no license' >&2; exit 3"]), text).catch((error) => error.message));
```

```bash
node through.mjs
```

```text
c
b
a
sh exited with 3: no license
```

Другий запуск видав правдоподібний результат — і впав із кодом 3. Хто дивиться лише на `stdout`, збереже половину файлу як цілий.

Аргументи передаємо масивом, без оболонки: рядок для `sh -c` із даними користувача — це виконання чужих команд ([[04 Дочірні процеси]]).

## 7. Стиснути те, що не закінчується

gzip накопичує дані, щоб стиснути краще, тому коротке повідомлення може **застрягти** в ньому. Для подій і журналів кажуть «віддай, що є»:

```js
import { once } from "node:events";
import { constants, createGzip } from "node:zlib";
import { setTimeout as sleep } from "node:timers/promises";

const received = async (options) => {
  const gzip = createGzip(options);
  let bytes = 0;
  gzip.on("data", (chunk) => (bytes += chunk.length));
  gzip.write("first event\n");
  await sleep(30);
  const before = bytes;
  gzip.end();
  await once(gzip, "end");
  return { before, total: bytes };
};
console.log("default:   ", await received());
console.log("sync flush:", await received({ flush: constants.Z_SYNC_FLUSH }));
```

```text
default:    { before: 10, total: 32 }
sync flush: { before: 28, total: 38 }
```

За замовчуванням до клієнта дійшов лише заголовок gzip на десять байтів. Після `Z_SYNC_FLUSH` — і дані, за кілька зайвих байтів на кожне скидання.

## Ключовий приклад: переслати великий файл

Ваш сервер отримує файл від клієнта й має покласти його в чуже сховище.

**Спосіб 1 — прийняти цілком, тоді надіслати.** Просто; пам'ять або диск = файл, час = два передавання.

**Спосіб 2 — `pipeline(request, outgoing)`.** Стала пам'ять, удвічі швидше. Але впало сховище — повторити нема з чого: тіло запиту вже витрачено.

**Спосіб 3 — чернетка на диску, тоді надсилання з повторами.** Пам'ять стала, повтор можливий; ціна — диск і час.

```js
import { createServer, request as send } from "node:http";
import { once } from "node:events";
import { pipeline } from "node:stream/promises";

let stored = 0;
const storage = createServer(async (request, response) => {
  for await (const chunk of request) stored += chunk.length;
  response.writeHead(201).end();
});
const proxy = createServer(async (request, response) => {
  const outgoing = send({ port: storage.address().port, method: "PUT" });
  const answered = once(outgoing, "response");
  answered.catch(() => {});
  try {
    await pipeline(request, outgoing);
    const [answer] = await answered;
    response.writeHead(answer.statusCode);
    await pipeline(answer, response);
  } catch {
    if (!response.headersSent) response.writeHead(502);
    response.end();
  }
});
for (const server of [storage, proxy]) await once(server.listen(0), "listening");
const body = new Blob([Buffer.alloc(20_000_000)]);
const response = await fetch(`http://localhost:${proxy.address().port}`, { method: "PUT", body });
console.log(response.status, stored);
for (const server of [storage, proxy]) {
  server.close();
  server.closeAllConnections();
}
```

```text
201 20000000
```

**Урок:** потік дає швидкість ціною одноразовості. Перш ніж з'єднати дві мережі напряму, спитайте: що робитиму, коли друга впаде на 99 %?

## Кілька способів зрозуміти

- **Митниця.** Дані від чужих перевіряють **на кордоні** — розмір, термін, ім'я, — а не на складі.
- **Чернетка й чистовик.** Доки не дописано — ніхто не бачить. `rename` — підпис.
- **Хто платить за повільного?** В експорті — база (чекає), у новинах — клієнт (відключений), у журналі — дані (викинуті). Одне питання, три різні правильні відповіді.

## Передбачте

1. `Content-Length: 10`, а тіло на 10 ГБ.

*Міркування:* HTTP-розбирач Node.js візьме десять байтів, решту сприйме як новий, зіпсований запит. Без заголовка (`chunked`) межу ставить лише ваш лічильник.

2. Два клієнти водночас надсилають однаковий файл.

*Міркування:* чернетки різні, останній `rename` замінить файл таким самим. Гонитва безпечна.

3. В експорті забули `await` перед `pipeline`.

*Міркування:* в успішному випадку різниці не видно; помилка стане відхиленим промісом без обробника й покладе процес.

4. SSE за nginx: події приходять пачками раз на хвилину.

*Міркування:* проксі буферизує відповідь. Допомагає `X-Accel-Buffering: no`.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Довіряти `Content-Length` | переповнення | лічильник у потоці |
| Ім'я файлу від клієнта | запис поза текою | власне ім'я |
| `end()` після збою вивантаження | половина = ціле | `destroy` |
| Не слухати код програми | зіпсований файл | `close` і код |
| SSE без `off` | витік слухачів | `response.on("close")` |

## Шпаргалка

- Прийняти: межа + чернетка + `rename`.
- `Range`: `start`/`end` включно, 206, 416.
- Експорт: курсор, шматки по 64 КіБ, обрив при збої.
- SSE: `off` на `close`, стеля черги, серцебиття.
- CLI: `stdin`/`stdout`, `EPIPE`, `exitCode`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чому розмір завантаження рахують у потоці, якщо є `Content-Length`?

**2.** Файл на 1000 байтів, `Range: bytes=-100`. Які `start` та `end`?

**3.** Чому утиліта має писати помилки в `stderr`?

**4.** Чому після `head` не треба друкувати помилку?

### Рівень 2. Розуміння

**5.** Сервер вивантаження впав на 70 %. Клієнт отримав файл, що відкривається. Чому це гірше за відсутній?

**6.** `child.stderr` не читають. Програма пише туди багато. Що буде?

**7.** Чому для новин відключають повільного, а для вивантаження — чекають?

**8.** Чому у відповіді 416 треба закрити `handle` окремо?

### Рівень 3. Застосування

**9.** Напишіть приймач журналу з поворотом: новий файл, коли поточний перевищив `maxBytes`.

```js
import { once } from "node:events";
import { createWriteStream } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import { Readable, Writable } from "node:stream";
import { pipeline } from "node:stream/promises";

class RotatingFile extends Writable {
  #name;
  #max;
  #number = 0;
  #bytes = Infinity;
  #file;
  constructor(name, maxBytes) {
    super();
    this.#name = name;
    this.#max = maxBytes;
  }
  async #close() {
    if (!this.#file) return;
    this.#file.end();
    await once(this.#file, "close");
  }
  async #store(line) {
    if (this.#bytes + line.length > this.#max) {
      await this.#close();
      this.#file = createWriteStream(`${this.#name}.${++this.#number}`);
      this.#bytes = 0;
    }
    this.#bytes += line.length;
    if (!this.#file.write(line)) await once(this.#file, "drain");
  }
  _write(line, encoding, done) {
    this.#store(line).then(() => done(), done);
  }
  _final(done) {
    this.#close().then(() => done(), done);
  }
}
await pipeline(Readable.from(Array.from({ length: 7 }, (_, i) => `line ${i}\n`), { objectMode: false }), new RotatingFile("app.log", 21));
for (const name of (await readdir(".")).filter((name) => name.startsWith("app.log")).sort()) console.log(name, JSON.stringify(await readFile(name, "utf8")));
```

**10.** Клієнт завантажує з обривами. Які заголовки дозволять продовжити безпечно?

**11.** Напишіть `hashFile(path)` одним `pipeline`.

```js
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { writeFile } from "node:fs/promises";
import { pipeline } from "node:stream/promises";

const hashFile = async (path) => {
  const hash = createHash("sha256");
  await pipeline(createReadStream(path), hash);
  return hash.digest("hex");
};
await writeFile("a.txt", "abc");
console.log((await hashFile("a.txt")).slice(0, 16));
```

### Відповіді

1. Заголовок може бути відсутній або не відповідати дійсності. Він годиться для швидкої відмови, але не для захисту.

2. 900 і 999: останні сто байтів, обидва кінці включно.

3. `stdout` іде далі трубою, і текст помилки став би даними для наступної програми.

4. `EPIPE` означає «читач має досить» — звичайне завершення, не аварія.

5. Ніхто не помітить нестачі. Сигналом має бути обрив з'єднання (чи `Content-Length`), а всередині файлу — підсумковий рядок або число записів.

6. Труба (зазвичай 64 КіБ) заповниться, запис програми заблокується, `stdout` замовкне, конвеєр зависне без помилки.

7. Вивантаження має одного споживача, і джерело може зачекати. Новина — одна на всіх: чекати на одного означає затримати решту або накопичувати.

8. Закриває його зазвичай потік, створений із нього. Потоку немає — відповідальність ваша.

9. Вивід:

   ```text
   app.log.1 "line 0\nline 1\nline 2\n"
   app.log.2 "line 3\nline 4\nline 5\n"
   app.log.3 "line 6\n"
   ```

   Рядок не ріжуть між файлами: перевіряємо **до** запису. Один `_write` за раз — тому поворот посеред запису неможливий.

10. Сервер дає `Accept-Ranges: bytes` і `ETag`. Клієнт просить `Range: bytes=N-` разом з `If-Range: <etag>`: файл не змінився — 206 із місця обриву, змінився — 200 і весь новий.

11. `ba7816bf8f01cfea` — `Hash` — теж потік, тож годиться в приймачі.
