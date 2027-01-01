# Веб-потоки

`response.body` із `fetch` — це потік, але не той, про який була мова. Немає ні `pipe`, ні `on("data")`; натомість `getReader()` і `pipeThrough`. Це другий стандарт потоків, народжений у браузерах, і він живе в Node.js поруч із першим. Ідеї ті самі — буфер, протитиск, перетворення, — а от рішення подекуди кращі, бо їх приймали на десять років пізніше.

Пов'язані нотатки: [01-streams-overview.md](01-streams-overview.md), [08-async-iteration-and-helpers.md](08-async-iteration-and-helpers.md), [11-stream-performance.md](11-stream-performance.md), [[Потоки Node.js — зміст]].

---

## 1. Чому їх двоє

Потоки Node.js з'явилися до промісів і виросли з `EventEmitter`. Браузерам потрібне було те саме, але без подій Node і з промісами. Стандарт WHATWG Streams узяв досвід першого й змінив три рішення:

| | Node.js | веб |
|---|---|---|
| Основа | події | проміси |
| Хто читає | будь-хто, хоч кілька | один: потік **замикають** |
| Помилка без слухача | процес падає | відхилений проміс того, хто читав |
| Передача помилок ланцюгом | лише `pipeline` | `pipeTo` робить завжди |
| Де є | Node.js, Bun, Deno (сумісність) | усюди, разом із браузером |

Практичне правило: **усередині сервера — потоки Node.js** (файли, сокети, gzip говорять ними); **на межі з вебом — веб-потоки** (`fetch`, обробники `Request`/`Response`, код, спільний із браузером). Перейти з одного в інше — один виклик.

## 2. `ReadableStream`

Джерело описують об'єктом із трьох методів, а керують через `controller`:

```js
const log = [];
let n = 0;
const stream = new ReadableStream(
  {
    start() {
      log.push("start");
    },
    pull(controller) {
      n++;
      log.push(`pull ${n}, wants ${controller.desiredSize}`);
      controller.enqueue(n);
      if (n === 4) controller.close();
    },
    cancel(reason) {
      log.push(`cancel: ${reason}`);
    },
  },
  { highWaterMark: 2 },
);
await new Promise(setImmediate);
log.push("nobody reads yet");
const reader = stream.getReader();
log.push(JSON.stringify(await reader.read()));
await new Promise(setImmediate);
await reader.cancel("enough");
console.log(log.join("\n"));
```

```text
start
pull 1, wants 2
pull 2, wants 1
nobody reads yet
pull 3, wants 1
{"value":1,"done":false}
cancel: enough
```

Знайоме: `pull` — це `_read`, `enqueue` — `push`, `close` — `push(null)`, `cancel` — `_destroy`. Нове — `desiredSize`: замість `true/false` потік каже **скільки** ще хоче. Нуль чи менше — «досить».

Ще одна різниця: `pull` може повернути **проміс**, і потік не покличе його вдруге, доки той не виконається. Асинхронне джерело пишеться без хитрощів.

З ітерованого — `ReadableStream.from(iterable)`.

## 3. Замок

`getReader()` **замикає** потік: доки читач не відпустить, ніхто інший не читатиме. У Node.js два споживачі непомітно ділять шматки між собою; тут це помилка одразу.

```js
const stream = ReadableStream.from(["a", "b", "c"]);
const reader = stream.getReader();
console.log(stream.locked, (await reader.read()).value);
try {
  stream.getReader();
} catch (error) {
  console.log(error.name);
}
reader.releaseLock();
console.log(stream.locked, await Array.fromAsync(stream));

const response = new Response("body");
await response.text();
console.log(response.bodyUsed, await response.text().catch((error) => error.name));
```

```text
true a
TypeError
false [ 'b', 'c' ]
true TypeError
```

Звідси знайома помилка «Body is unusable»: тіло відповіді — одноразовий потік, і його вже прочитали. Потрібно двічі — `response.clone()` **до** читання.

`for await` працює й тут, а вихід із циклу скасовує потік. Якщо треба зберегти його — `stream.values({ preventCancel: true })`.

## 4. `WritableStream`

Приймач описують методами `write`, `close`, `abort`. Протитиск — не подія, а **проміс** `writer.ready`:

```js
import { setTimeout as sleep } from "node:timers/promises";

const log = [];
const target = new WritableStream(
  {
    async write(chunk) {
      await sleep(10);
      log.push(`stored ${chunk}`);
    },
    close() {
      log.push("closed");
    },
  },
  { highWaterMark: 2 },
);
const writer = target.getWriter();
for (const chunk of ["a", "b", "c", "d"]) {
  await writer.ready;
  writer.write(chunk).catch(() => {});
  log.push(`sent ${chunk}, room ${writer.desiredSize}`);
}
await writer.close();
console.log(log.join("\n"));
```

```text
sent a, room 1
sent b, room 0
stored a
sent c, room 0
stored b
sent d, room 0
stored c
stored d
closed
```

Три проміси, які легко сплутати:

- `writer.ready` — є місце, можна слати далі (аналог `drain`);
- `writer.write(chunk)` — **цей** шматок записано;
- `writer.closed` — усе закінчено.

`await writer.write(chunk)` у циклі теж правильний, але повільніший: чекає на кожен шматок, і буфер завжди порожній. `await writer.ready` тримає буфер повним.

## 5. `TransformStream` і ланцюги

```js
const upper = new TransformStream({
  transform(chunk, controller) {
    controller.enqueue(chunk.toUpperCase());
  },
  flush(controller) {
    controller.enqueue("!");
  },
});
const out = [];
await ReadableStream.from(["hello", " web"])
  .pipeThrough(upper)
  .pipeTo(new WritableStream({ write: (chunk) => void out.push(chunk) }));
console.log(out.join(""));

const broken = new TransformStream({ transform() { throw new Error("bad chunk"); } });
let cancelled;
const source = new ReadableStream({ pull: (controller) => controller.enqueue("x"), cancel: (reason) => void (cancelled = reason.message) });
const aborted = [];
const error = await source.pipeThrough(broken).pipeTo(new WritableStream({ abort: (reason) => void aborted.push(reason.message) })).catch((reason) => reason.message);
console.log({ error, cancelled, aborted });
```

```text
HELLO WEB!
{
  error: 'bad chunk',
  cancelled: 'bad chunk',
  aborted: [ 'bad chunk' ]
}
```

`TransformStream` — це просто пара `{ readable, writable }`. `pipeThrough` пише в одне й повертає друге. Звідси проста ідея: **будь-який** об'єкт із цими двома полями — перетворення.

Другий приклад показує головне поліпшення: помилка посередині скасувала джерело й перервала приймач. `pipeTo` поводиться як `pipeline`, а не як `pipe`. Коли це зайве, є `preventCancel`, `preventAbort`, `preventClose`, а для скасування — `signal`.

Готові перетворення, спільні з браузером: `TextDecoderStream`, `TextEncoderStream`, `CompressionStream`, `DecompressionStream`.

```js
const text = "stream ".repeat(10_000);
const packed = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
const bytes = new Uint8Array(await new Response(packed).arrayBuffer());
const back = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")).pipeThrough(new TextDecoderStream());
console.log(text.length, "→", bytes.length, "→", (await Array.fromAsync(back)).join("") === text);
```

```text
70000 → 147 → true
```

`new Response(stream).text()` чи `.arrayBuffer()` — найкоротший спосіб зібрати веб-потік у ціле.

## 6. `tee`: розгалуження з підступом

`stream.tee()` повертає два потоки з тими самими даними. Але темп задає **швидший**, а повільніший накопичує без межі:

```js
let made = 0;
const source = new ReadableStream({
  pull(controller) {
    controller.enqueue(new Uint8Array(1000));
    if (++made === 1000) controller.close();
  },
});
const [fast, slow] = source.tee();
for await (const _ of fast);
console.log("slow branch has read nothing, source has given:", made * 1000, "bytes");
console.log("all of it was waiting in memory:", (await new Response(slow).arrayBuffer()).byteLength);
```

```text
slow branch has read nothing, source has given: 1000000 bytes
all of it was waiting in memory: 1000000
```

Увесь мегабайт чекав у пам'яті. У `pipe` на два приймачі навпаки: темп повільнішого. `response.clone()` побудовано на `tee`, тож клонувати велику відповідь і прочитати лише одну копію — те саме, що `readFile`.

## 7. Чим міряти буфер: стратегія

Типово міряють **штуками**, і мітка — один. Для байтів кажуть інакше:

```js
new ReadableStream(source, new ByteLengthQueuingStrategy({ highWaterMark: 256 * 1024 }));
new ReadableStream(source, { highWaterMark: 1000, size: (row) => row.cells.length });
```

Функція `size` — те, чого потокам Node.js бракує: можна міряти чим завгодно, наприклад очікуваною вагою об'єкта. Тоді «шістнадцять об'єктів» не означатиме то кілобайт, то гігабайт.

Є й байтові потоки (`type: "bytes"`) з читачем, що приносить **власний** буфер (`getReader({ mode: "byob" })`): дані пишуть просто в нього, без виділення нового. Потрібно в гарячих місцях; знати варто, починати з цього — ні.

## 8. Переходи

```js
import { createReadStream, createWriteStream } from "node:fs";
import { readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { Readable, Writable } from "node:stream";
import { pipeline } from "node:stream/promises";

const server = createServer((request, response) => pipeline(request, async function* (source) {
  for await (const chunk of source) yield String(chunk).toUpperCase();
}, response).catch(() => {}));
await new Promise((done) => server.listen(0, done));
const url = `http://localhost:${server.address().port}`;

const answer = await fetch(url, { method: "POST", body: ReadableStream.from(["streamed ", "upload"]).pipeThrough(new TextEncoderStream()), duplex: "half" });
await pipeline(Readable.fromWeb(answer.body), createWriteStream("answer.txt"));
console.log(await readFile("answer.txt", "utf8"));

const web = Readable.toWeb(createReadStream("answer.txt"));
console.log(web instanceof ReadableStream, await new Response(web).text());
console.log(Writable.toWeb(createWriteStream("other.txt")) instanceof WritableStream);
server.close();
server.closeAllConnections();
await Promise.all([rm("answer.txt"), rm("other.txt", { force: true })]);
```

```text
STREAMED UPLOAD
true STREAMED UPLOAD
true
```

`duplex: "half"` обов'язкове, коли тілом запиту є потік: воно визнає, що відповідь почнуть читати лише після відправлення. І пам'ятайте: такий запит **не можна повторити** автоматично (наприклад, після перенаправлення) — тіло вже витрачено.

`pipeline` із Node.js приймає веб-потоки й напряму, тож `fromWeb` часто зайвий.

## 9. Читати відповідь, поки вона йде

Найкорисніше застосування на щодень: показувати результат частинами. Сервер віддає рядки NDJSON, клієнт обробляє кожен, щойно прийшов. Код нижче однаково працює в браузері:

```js
import { createServer } from "node:http";
import { setTimeout as sleep } from "node:timers/promises";

const server = createServer(async (request, response) => {
  response.writeHead(200, { "Content-Type": "application/x-ndjson" });
  for (const word of ["Streams", "arrive", "gradually"]) {
    response.write(`${JSON.stringify({ word })}\n`);
    await sleep(50);
  }
  response.end();
});
await new Promise((done) => server.listen(0, done));

const lines = () => {
  let tail = "";
  return new TransformStream({
    transform(chunk, controller) {
      const parts = (tail + chunk).split("\n");
      tail = parts.pop();
      for (const part of parts) controller.enqueue(part);
    },
    flush(controller) {
      if (tail) controller.enqueue(tail);
    },
  });
};
const start = performance.now();
const response = await fetch(`http://localhost:${server.address().port}`);
const arrivals = [];
for await (const line of response.body.pipeThrough(new TextDecoderStream()).pipeThrough(lines())) {
  arrivals.push({ ...JSON.parse(line), at: Math.floor((performance.now() - start) / 50) });
}
console.log(arrivals.map(({ word }) => word), "came at different moments:", new Set(arrivals.map(({ at }) => at)).size === 3);
server.close();
server.closeAllConnections();
```

```text
[ 'Streams', 'arrive', 'gradually' ] came at different moments: true
```

## Ключовий приклад: скільки важить відповідь

Завантажити файл і порахувати байти.

**Спосіб 1 — `arrayBuffer()`.** Один рядок; усе в пам'яті.

**Спосіб 2 — читач уручну.** Видно кожен крок; легко забути звільнити.

**Спосіб 3 — `for await`.** Те саме, коротко й надійно.

```js
import { createServer } from "node:http";

const server = createServer((request, response) => response.end(Buffer.alloc(3_000_000)));
await new Promise((done) => server.listen(0, done));
const url = `http://localhost:${server.address().port}`;
const whole = (await (await fetch(url)).arrayBuffer()).byteLength;

let manual = 0;
const reader = (await fetch(url)).body.getReader();
while (true) {
  const { done, value } = await reader.read();
  if (done) break;
  manual += value.byteLength;
}

let looped = 0;
for await (const chunk of (await fetch(url)).body) looped += chunk.byteLength;
console.log(whole, manual, looped);
server.close();
server.closeAllConnections();
```

```text
3000000 3000000 3000000
```

**Урок:** `getReader()` — найнижчий рівень, як `read()` у Node.js. Починайте з циклу й спускайтеся, лише коли він не дає потрібного.

## Кілька способів зрозуміти

- **Дві мови про одне.** `push`/`enqueue`, `drain`/`ready`, `destroy`/`cancel`/`abort`. Хто знає першу, другу вивчає за вечір.
- **Бібліотечна книжка.** Читач узяв — інші чекають. `releaseLock` — повернув.
- **Проміс замість дзвоника.** Node.js дзвонить «`drain`!», веб дає талон `ready`, який можна перевірити коли завгодно — навіть якщо подія вже сталася.

## Передбачте

1. `reader.read()` після кінця.

*Міркування:* `{ done: true, value: undefined }` скільки завгодно разів.

2. `pipeTo` на замкнений потік.

*Міркування:* відхилений проміс із `TypeError`.

3. `response.clone()` на відповіді в гігабайт, клон не читають.

*Міркування:* гігабайт осяде в пам'яті другої гілки.

4. `writer.write()` без `await` і без `catch`, приймач падає.

*Міркування:* відхилений проміс без обробника — процес Node.js упаде.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Прочитати тіло двічі | `TypeError` | `clone()` до читання |
| Забути `duplex: "half"` | `TypeError` від `fetch` | додати |
| `tee` з неоднаковим темпом | пам'ять | одна гілка або власний `tee` |
| Писати без `writer.ready` | черга росте | `await writer.ready` |
| Не дочитати `response.body` | з'єднання зайняте | `body.cancel()` |

## Шпаргалка

- `pull`/`enqueue`/`close`/`cancel`; `write`/`close`/`abort`; `transform`/`flush`.
- `pipeThrough` → перетворення, `pipeTo` → приймач і проміс.
- Один читач — замок.
- `Readable.fromWeb`, `Readable.toWeb`; `new Response(stream).text()`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Знайдіть пари: `push`, `push(null)`, `drain`, `_read`, `destroy` ↔ `ready`, `pull`, `enqueue`, `cancel`, `close`.

**2.** Що виведе?

```js
const stream = new ReadableStream({
  start(controller) {
    for (const x of [1, 2, 3]) controller.enqueue(x);
    console.log(controller.desiredSize);
    controller.close();
  },
});
console.log(await Array.fromAsync(stream));
```

**3.** Чим `await writer.write(x)` відрізняється від `await writer.ready`?

**4.** Чому другий `getReader()` кидає помилку, а другий `on("data")` у Node.js — ні?

### Рівень 2. Розуміння

**5.** `fetch` великого файлу, код перевірив `response.ok` і вийшов, не читаючи тіла. Що погано?

**6.** Чому `tee()` не сповільнює швидшу гілку?

**7.** Чому тіло-потік у `fetch` не можна повторити після обриву?

**8.** Ви пишете бібліотеку розбору CSV для Node.js і браузера. Який інтерфейс обрати?

### Рівень 3. Застосування

**9.** Напишіть перетворення з прогресом для завантаження в браузері.

```js
const progress = (total, report) => {
  let bytes = 0;
  return new TransformStream({
    transform(chunk, controller) {
      bytes += chunk.byteLength;
      report(Math.round((bytes / total) * 100));
      controller.enqueue(chunk);
    },
  });
};
const seen = [];
const source = ReadableStream.from(Array.from({ length: 4 }, () => new Uint8Array(25)));
const size = (await new Response(source.pipeThrough(progress(100, (percent) => seen.push(percent)))).arrayBuffer()).byteLength;
console.log(size, seen);
```

**10.** Напишіть `tee`, що йде темпом повільнішого.

```js
const politeTee = (stream) => {
  const reader = stream.getReader();
  const controllers = [];
  let waiting = [];
  const pull = () =>
    new Promise((done, fail) => {
      waiting.push({ done, fail });
      if (waiting.length < 2) return;
      const both = waiting;
      waiting = [];
      reader.read().then(({ done: end, value }) => {
        for (const controller of controllers) end ? controller.close() : controller.enqueue(value);
        for (const { done } of both) done();
      }, (error) => {
        for (const { fail } of both) fail(error);
      });
    });
  return [0, 1].map(() => new ReadableStream({ start: (controller) => void controllers.push(controller), pull }, { highWaterMark: 1 }));
};
let made = 0;
const source = new ReadableStream({
  pull(controller) {
    controller.enqueue(++made);
    if (made === 100) controller.close();
  },
});
const [a, b] = politeTee(source);
const first = a.getReader();
for (let i = 0; i < 2; i++) await Promise.race([first.read(), new Promise((done) => setTimeout(done, 20))]);
console.log("source gave only", made);
first.releaseLock();
const [left, right] = await Promise.all([Array.fromAsync(a), Array.fromAsync(b)]);
console.log(right.length, right.at(-1), left.at(-1));
```

**11.** Чому `pipeTo` повертає проміс, а `pipeThrough` — ні?

### Відповіді

1. `push` — `enqueue`; `push(null)` — `close`; `drain` — `ready`; `_read` — `pull`; `destroy` — `cancel` (для приймача — `abort`).

2. Вивід:

   ```text
   -2
   [ 1, 2, 3 ]
   ```

   Мітка типово 1, поклали три: 1 − 3 = −2. Відмови не було, лише підказка, що забагато.

3. Перше — «цей шматок записано», друге — «є місце для наступного». Друге тримає буфер повним і тому швидше.

4. Веб-потік гарантує одного власника, щоб двоє не розібрали шматки непомітно.

5. З'єднання лишається зайнятим, доки тіло не дочитають або не приберуть сміття. Кличте `await response.body?.cancel()`.

6. Стандарт обрав не зупиняти: зупинка могла б завісити обидві, якщо одну не читають зовсім. Ціна — буфер без межі.

7. Витрачене не повернути. Потрібна функція, що створить потік заново.

8. Асинхронні генератори: ядро приймає `AsyncIterable` і віддає `AsyncIterable`. Обидва види потоків такими є, і обгорнути їх — один рядок.

9. `100 [ 25, 50, 75, 100 ]` — `total` беруть із `Content-Length`. Якщо відповідь стиснено, він рахує стиснені байти, а потік дає розпаковані: відсоток перевищить 100.

10. Вивід:

   ```text
   source gave only 2
   100 100 100
   ```

   Наступний шматок беруть, лише коли **обидві** гілки попросили. Зворотний бік: покинута гілка зупинить другу.

11. `pipeThrough` не кінець: він віддає наступний потік, а помилка піде ланцюгом далі й дійде до `pipeTo`. Забули останнє — нічого й не потече.
