# Blob, веб-типи й спільна пам'ять

Бібліотека просить `ArrayBuffer`, `fetch` повертає `Blob`, база — `Buffer`, а воркерові треба віддати сто мегабайтів і не чекати, доки їх скопіюють. Усе це — ті самі байти в різній обгортці. Розберімося, чим обгортки різняться, коли перехід безкоштовний, а коли ви ненароком робите ще одну копію.

Пов'язані нотатки: [02-buffer-memory-and-pool.md](02-buffer-memory-and-pool.md), [[05 Потоки-воркери]], [09-web-streams.md](../streams/09-web-streams.md), [[11 Воркери та повідомлення]], [[Буфери Node.js — зміст]].

---

## 1. Мапа типів

| Тип | Змінний | Байти відразу під рукою | Де живе |
|---|---|---|---|
| `ArrayBuffer` | так, через вікно | так | всюди |
| `Uint8Array`, `DataView` | так | так | всюди |
| `Buffer` | так | так | Node |
| `Blob`, `File` | **ні** | ні, лише асинхронно | всюди |
| `SharedArrayBuffer` | так, **з кількох потоків** | так | всюди (у браузері — з умовами) |
| `ReadableStream` | — | частинами | всюди |

## 2. Blob: байти за склом

`Blob` — незмінний шматок із розміром і видом вмісту. Читають його лише асинхронно, бо він може лежати **не в пам'яті**:

```js
import { openAsBlob } from "node:fs";
import { writeFile } from "node:fs/promises";

const blob = new Blob(["hello, ", Buffer.from("wor"), new Uint8Array([108, 100])], { type: "text/plain" });
console.log(blob.size, blob.type, await blob.text());
const part = blob.slice(0, 5);
console.log(part.size, await part.text(), Buffer.from(await part.arrayBuffer()));

await writeFile("big.bin", Buffer.alloc(50_000_000, 7));
const before = process.memoryUsage().arrayBuffers;
const onDisk = await openAsBlob("big.bin");
console.log(onDisk.size, "bytes, memory grew by", process.memoryUsage().arrayBuffers - before);
console.log(new Uint8Array(await onDisk.slice(49_999_998).arrayBuffer()));
```

```text
12 text/plain hello, world
5 hello <Buffer 68 65 6c 6c 6f>
50000000 bytes, memory grew by 0
Uint8Array(2) [ 7, 7 ]
```

`openAsBlob` не читає файлу: блоб пам'ятає шлях і дістає байти, коли попросять. `slice` так само лише описує частину. Завдяки цьому великий файл вантажать у `FormData`, не тримаючи в пам'яті:

```js
import { createServer } from "node:http";
import { once } from "node:events";
import { openAsBlob } from "node:fs";
import { writeFile } from "node:fs/promises";

const server = createServer(async (request, response) => {
  const form = await new Response(request, { headers: request.headers }).formData().catch(() => null);
  const file = form?.get("photo");
  response.end(JSON.stringify({ name: file?.name, size: file?.size, type: file?.type, title: form?.get("title") }));
});
await once(server.listen(0), "listening");
await writeFile("cat.png", Buffer.alloc(1000));
const form = new FormData();
form.set("title", "My cat");
form.set("photo", await openAsBlob("cat.png", { type: "image/png" }), "cat.png");
const answer = await fetch(`http://localhost:${server.address().port}`, { method: "POST", body: form });
console.log(await answer.json());
server.close();
```

```text
{ name: 'cat.png', size: 1000, type: 'image/png', title: 'My cat' }
```

Якщо файл змінився після `openAsBlob`, читання закінчиться помилкою, а не сумішшю старого й нового:

```js
import { openAsBlob, writeFileSync } from "node:fs";

writeFileSync("a.txt", "first");
const blob = await openAsBlob("a.txt");
writeFileSync("a.txt", "second version");
console.log(await blob.text().catch(({ name, message }) => `${name}: ${message}`));
```

```text
NotReadableError: The blob could not be read
```

Серверний бік тут навчальний: `formData()` збирає **все** в пам'ять. Великі завантаження приймають потоком ([12-streams-in-practice.md](../streams/12-streams-in-practice.md)).

## 3. Переходи: де копія

```js
const buffer = Buffer.from("data");
const bare = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.length);
console.log("ArrayBuffer copy:  ", bare.byteLength);

const memory = new ArrayBuffer(4);
const window = Buffer.from(memory);
window[0] = 9;
console.log("Buffer over memory:", new Uint8Array(memory)[0]);

const bytes = new Uint8Array([1, 2, 3, 4]).subarray(1);
const same = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length);
same[0] = 77;
console.log("same memory:       ", bytes[0], "| copy:", Buffer.from(bytes).buffer !== bytes.buffer);
console.log(Object.prototype.toString.call(buffer), ArrayBuffer.isView(buffer), structuredClone(buffer).constructor.name);
```

```text
ArrayBuffer copy:   4
Buffer over memory: 9
same memory:        77 | copy: true
[object Uint8Array] true Uint8Array
```

| З → у | Запис | Копія |
|---|---|---|
| `ArrayBuffer` → `Buffer` | `Buffer.from(ab)` | ні |
| `Uint8Array` → `Buffer` | `Buffer.from(u.buffer, u.byteOffset, u.length)` | ні |
| `Uint8Array` → `Buffer` | `Buffer.from(u)` | **так** |
| `Buffer` → `ArrayBuffer` | `b.buffer.slice(зсув, зсув + довжина)` | **так** |
| `Blob` → `Buffer` | `Buffer.from(await blob.arrayBuffer())` | так, одна |
| `Buffer` → тіло `fetch` | `new Response(buffer)` | так |

`structuredClone` і `postMessage` перетворюють `Buffer` на звичайний `Uint8Array`: прототип не переживає дороги. На тому боці `toString("hex")` несподівано дасть список чисел — загорніть знову.

## 4. Воркер: копія, передача, спільна пам'ять

`worker.mjs`

```js
import { parentPort } from "node:worker_threads";

parentPort.on("message", ({ data, mode }) => {
  const bytes = new Uint8Array(data);
  for (let i = 0; i < bytes.length; i += 4096) bytes[i]++;
  if (mode === "transfer") parentPort.postMessage(data, [data]);
  else parentPort.postMessage(mode === "copy" ? data : "done");
});
```

```js
import { Worker } from "node:worker_threads";
import { once } from "node:events";

const worker = new Worker("./worker.mjs");
const size = 100_000_000;
const ask = async (mode, data, move = []) => {
  const start = performance.now();
  worker.postMessage({ data, mode }, move);
  const sending = performance.now() - start;
  const [answer] = await once(worker, "message");
  return { sending, answer };
};
await ask("copy", new ArrayBuffer(10));
const plain = new ArrayBuffer(size);
const copy = await ask("copy", plain);
console.log("copy:     mine changed:", new Uint8Array(plain)[0], "| theirs:", new Uint8Array(copy.answer)[0]);
const given = new ArrayBuffer(size);
const transfer = await ask("transfer", given, [given]);
console.log("transfer: mine now has", given.byteLength, "bytes | came back:", transfer.answer.byteLength);
const shared = new SharedArrayBuffer(size);
await ask("shared", shared);
console.log("shared:   mine changed:", new Uint8Array(shared)[0]);
console.log("sending a copy is more than 20 times slower:", copy.sending > 20 * transfer.sending);
await worker.terminate();
```

```text
copy:     mine changed: 0 | theirs: 1
transfer: mine now has 0 bytes | came back: 100000000
shared:   mine changed: 1
sending a copy is more than 20 times slower: true
```

| | Ціна | Хто бачить | Коли |
|---|---|---|---|
| **Копія** | час ∝ розмір, пам'ять ×2 | кожен своє | мале, або обом потрібно |
| **Передача** | майже нуль | лише новий власник | великий, віддав і забув |
| **Спільна** | нуль | обидва водночас | постійний обмін; потрібна синхронізація |

Перші два безпечні за побудовою. Третій — ні.

## 5. Спільна пам'ять і `Atomics`

`counter[0]++` — це **три** дії: прочитати, додати, записати. Між ними втручається інший потік, і одне додавання зникає:

`counter.mjs`

```js
import { workerData, parentPort } from "node:worker_threads";

const { memory, times } = workerData;
const numbers = new Int32Array(memory);
Atomics.add(numbers, 2, 1);
while (Atomics.load(numbers, 2) < 4);
for (let i = 0; i < times; i++) {
  numbers[0]++;
  Atomics.add(numbers, 1, 1);
}
parentPort.postMessage("done");
```

```js
import { Worker } from "node:worker_threads";
import { once } from "node:events";

const memory = new SharedArrayBuffer(12);
const times = 500_000;
await Promise.all(Array.from({ length: 4 }, () => once(new Worker("./counter.mjs", { workerData: { memory, times } }), "message")));
const [plain, atomic] = new Int32Array(memory);
console.log("expected", 4 * times, "| atomic", atomic, "| plain lost some:", plain < 4 * times);
```

```text
expected 2000000 | atomic 2000000 | plain lost some: true
```

`Atomics.add` — неподільна. Є й `compareExchange`, `load`, `store`, а для чекання — `wait`/`notify` (у головному потоці — `waitAsync`, щоб не зупинити цикл подій).

Спільна пам'ять вмовляє писати власні замки. Майже завжди краще **розділити** роботу: кожному воркеру — своя ділянка, і синхронізувати нема чого:

`part.mjs`

```js
import { workerData, parentPort } from "node:worker_threads";

const { memory, from, to } = workerData;
const pixels = new Uint8Array(memory, from, to - from);
for (let i = 0; i < pixels.length; i++) pixels[i] = 255 - pixels[i];
parentPort.postMessage("done");
```

```js
import { Worker } from "node:worker_threads";
import { once } from "node:events";

const image = new SharedArrayBuffer(4_000_000);
new Uint8Array(image).fill(10);
const step = 1_000_000;
await Promise.all([0, 1, 2, 3].map((n) => once(new Worker("./part.mjs", { workerData: { memory: image, from: n * step, to: (n + 1) * step } }), "message")));
console.log(new Uint8Array(image).every((pixel) => pixel === 245));
```

```text
true
```

## 6. WebAssembly і стале вікно

Пам'ять WebAssembly — теж `ArrayBuffer`. Коли вона росте, старий **від'єднується**, і ваші вікна порожніють:

```js
const memory = new WebAssembly.Memory({ initial: 1, maximum: 10 });
const view = new Uint8Array(memory.buffer);
view[0] = 42;
memory.grow(1);
console.log(view.length, new Uint8Array(memory.buffer)[0]);
```

```text
0 42
```

Дані на місці, зникло лише вікно. Тому його створюють заново після кожного виклику, що міг виділити пам'ять.

## Ключовий приклад: обробка фото зупиняє сервер

Фото 100 МБ віддають воркеру, та сервер однаково «заїкається» на десятки мілісекунд.

**Спосіб 1 — виміряти саме `postMessage`.** Не роботу воркера, а виклик. Він синхронний: копіювання йде в головному потоці.

**Спосіб 2 — запитати, хто власник.** Чи потрібне фото головному після відправлення? Ні. Отже, передача.

**Спосіб 3 — перевірити, чи можна передати.**

```js
const fromDisk = Buffer.alloc(1_000_000);
const small = Buffer.from("tiny");
const movable = (buffer) => buffer.byteOffset === 0 && buffer.length === buffer.buffer.byteLength;
console.log(movable(fromDisk), movable(small));
const prepare = (buffer) => (movable(buffer) ? buffer.buffer : Uint8Array.from(buffer).buffer);
console.log(prepare(fromDisk) === fromDisk.buffer, prepare(small).byteLength);
```

```text
true false
true 4
```

Великий володіє всією своєю пам'яттю — можна віддати. Малий — у спільному запасі, його копіюють; це дешево.

**Урок:** винести роботу у воркер — пів справи. Друга половина — не заплатити за дорогу.

## Кілька способів зрозуміти

- **Копія — ксерокс, передача — віддати оригінал, спільна — дошка в коридорі.** На дошці двоє можуть писати одночасно, одне поверх одного.
- **Blob — квитанція зі складу.** Розмір відомий, товар видадуть за запитом.

## Передбачте

1. Після передачі `given` звертаєтеся до старого `new Uint8Array(given)`.

*Міркування:* створити вікно на від'єднаному не можна — `TypeError`. Старі вікна мають довжину 0.

2. `new Blob([buffer])`, далі `buffer[0] = 0`. Чи зміниться блоб?

*Міркування:* ні: блоб зробив копію, він незмінний.

3. Два воркери пишуть у різні байти тієї самої спільної пам'яті.

*Міркування:* безпечно. Хіба що повільніше, якщо байти поруч: ядра сваряться за один рядок кешу.

## Типові помилки

| Помилка | Наслідок |
|---|---|
| `new Uint8Array(buffer.buffer)` | увесь запас замість ваших байтів |
| чекати `Buffer` від воркера | прийде `Uint8Array` |
| `shared[0]++` | загублені додавання |
| `Atomics.wait` у головному потоці | сервер стоїть |
| стале вікно WebAssembly | довжина 0 |

## Шпаргалка

- Файл → `openAsBlob` → `FormData`: без пам'яті.
- Великий буфер воркеру — `postMessage(x, [x])`.
- Спільне — `Atomics` або, краще, різні ділянки.
- Отримали `Uint8Array`, а треба `Buffer` → `Buffer.from(u.buffer, u.byteOffset, u.length)`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чому `blob.text()` повертає обіцянку?

**2.** Чи можна змінити байт у `Blob`?

**3.** Що стає з `ArrayBuffer` після передачі?

### Рівень 2. Розуміння

**4.** Чому копія у `postMessage` шкодить головному потоку, якщо робота у воркері?

**5.** Чому `plain` у досліді з лічильником щоразу інший?

**6.** Навіщо браузер вимагає для `SharedArrayBuffer` особливих заголовків?

### Рівень 3. Застосування

**7.** Напишіть `toBuffer(x)` без зайвих копій для всіх поширених типів.

```js
const toBuffer = async (x) => {
  if (Buffer.isBuffer(x)) return x;
  if (ArrayBuffer.isView(x)) return Buffer.from(x.buffer, x.byteOffset, x.byteLength);
  if (x instanceof ArrayBuffer || x instanceof SharedArrayBuffer) return Buffer.from(x);
  if (x instanceof Blob || x instanceof Response) return Buffer.from(await x.arrayBuffer());
  if (typeof x === "string") return Buffer.from(x);
  throw new TypeError(`cannot read bytes from ${Object.prototype.toString.call(x)}`);
};
for (const x of ["hi", new Uint16Array([1, 2]), new DataView(new ArrayBuffer(2)), new Blob(["b"]), new Response("r")]) console.log(await toBuffer(x));
```

**8.** Порахуйте суму великого масиву на чотирьох воркерах через спільну пам'ять.

`sum.mjs`

```js
import { workerData, parentPort } from "node:worker_threads";

const { memory, n, parts } = workerData;
const all = new Float64Array(memory);
const size = Math.ceil(all.length / parts);
parentPort.postMessage(all.subarray(n * size, (n + 1) * size).reduce((a, b) => a + b, 0));
```

```js
import { Worker } from "node:worker_threads";
import { once } from "node:events";

const count = 1_000_000;
const memory = new SharedArrayBuffer(count * 8);
new Float64Array(memory).forEach((_, i, all) => (all[i] = i));
const sums = await Promise.all([0, 1, 2, 3].map(async (n) => (await once(new Worker("./sum.mjs", { workerData: { memory, n, parts: 4 } }), "message"))[0]));
console.log(sums.reduce((a, b) => a + b), (count * (count - 1)) / 2);
```

**9.** Зробіть блоб, що читається частинами з відстеженням поступу.

```js
import { openAsBlob, writeFileSync } from "node:fs";

writeFileSync("video.bin", Buffer.alloc(200_000, 1));
const blob = await openAsBlob("video.bin");
let [seen, steps] = [0, 0];
for await (const chunk of blob.stream()) {
  seen += chunk.length;
  steps++;
}
console.log(seen, `${(100 * seen) / blob.size}%`, steps, "parts");
```

### Відповіді

1. Байти можуть бути на диску чи в іншому процесі.

2. Ні; створюють новий: `new Blob([blob.slice(0, 5), "x", blob.slice(6)])`.

3. `byteLength` — 0, `detached` — `true`.

4. Серіалізація виконується в потоці, що надсилає, і синхронно.

5. Скільки додавань загубиться, залежить від того, як потоки перетнулися в часі. Саме тому такі вади не ловлять одним запуском.

6. Лічильник у спільній пам'яті — надто точний годинник; ним вимірювали час доступу до кешу й читали чужі дані (Spectre). Тому сторінка мусить ізолюватися.

7. Вивід:

   ```text
   <Buffer 68 69>
   <Buffer 01 00 02 00>
   <Buffer 00 00>
   <Buffer 62>
   <Buffer 72>
   ```

   `byteLength`, а не `length`: для `Uint16Array` вони різні.

8. `499999500000 499999500000` — дані не копіювалися; назад ідуть лише чотири числа.

9. `200000 100% 4 parts` — `blob.stream()` — веб-потік; `size` відомий наперед, тож відсоток порахувати легко.
