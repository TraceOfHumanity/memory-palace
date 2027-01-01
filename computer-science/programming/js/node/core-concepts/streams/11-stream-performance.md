# Швидкість і пам'ять потоків

Конвеєр переробляє 40 МБ/с, а диск уміє 3 ГБ/с. Де решта? Порадою «збільшіть `highWaterMark`» справу вирішують рідко. Щоб знайти, треба знати, **за що платять**: за кожен байт, за кожен шматок, за кожне копіювання — і хто з ланок найповільніший.

Пов'язані нотатки: [03-writable-streams.md](03-writable-streams.md), [08-async-iteration-and-helpers.md](08-async-iteration-and-helpers.md), [01-bytes-and-buffers.md](../buffers/01-bytes-and-buffers.md), [[01-measuring-and-profiling]], [[Потоки Node.js — зміст]].

---

## 1. Проста модель ціни

```text
час = байти × ціна байта + шматки × ціна шматка
```

**Ціна байта** — сама робота: копіювання, стиснення, розбір. **Ціна шматка** — усе навколо: системний виклик, подорож у групу потоків, події, проміси, виділення `Buffer`. Вона майже не залежить від розміру.

Звідси все. Малі шматки → другий доданок панує. Великі → він мізерний, і далі збільшувати нема сенсу.

```js
import { createReadStream } from "node:fs";
import { rm, writeFile } from "node:fs/promises";

await writeFile("big.bin", Buffer.alloc(32 * 1024 * 1024));
const read = async (highWaterMark) => {
  const start = performance.now();
  let chunks = 0;
  for await (const _ of createReadStream("big.bin", { highWaterMark })) chunks++;
  return { chunks, ms: performance.now() - start };
};
await read(64 * 1024);
const results = {};
for (const kb of [1, 64, 1024]) results[kb] = await read(kb * 1024);
console.log("chunks:", Object.fromEntries(Object.entries(results).map(([kb, { chunks }]) => [`${kb} kB`, chunks])));
console.log("1 kB is over 8 times slower than 64 kB:", results[1].ms > results[64].ms * 8);
console.log("64 kB → 1 MB gives less than 8 times:", results[64].ms < results[1024].ms * 8);
await rm("big.bin");
```

```text
chunks: { '1 kB': 32768, '64 kB': 512, '1024 kB': 32 }
1 kB is over 8 times slower than 64 kB: true
64 kB → 1 MB gives less than 8 times: true
```

Від 1 до 64 КіБ — величезний виграш; від 64 до 1024 — уже скромний, а пам'яті на кожне з'єднання вшістнадцятеро більше. Для одного великого копіювання взяти 256 КіБ–1 МБ розумно; для тисячі клієнтів — лишити, як є.

## 2. Знайти найповільнішу ланку

Швидкість конвеєра — швидкість найповільнішого. Прискорювати решту марно. Як знайти?

**Вийняти ланку й поміряти.** Замініть приймач на порожній — і побачите межу джерела; замініть джерело на пам'ять — межу приймача.

**Подивитися на буфери.** Це дешевше й працює в живому процесі. Повні буфери скупчуються **перед** вузьким місцем, порожні — **після**:

```js
import { Readable, Transform, Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { setTimeout as sleep } from "node:timers/promises";

const step = (ms) => new Transform({ objectMode: true, highWaterMark: 10, transform: (x, _, done) => (ms ? setTimeout(done, ms, null, x) : done(null, x)) });
const stages = { parse: step(0), enrich: step(3), format: step(0) };
const target = new Writable({ objectMode: true, highWaterMark: 10, write: (x, _, done) => done() });
const samples = Object.fromEntries(Object.keys(stages).map((name) => [name, { before: 0, after: 0 }]));
let count = 0;
const timer = setInterval(() => {
  count++;
  for (const [name, stream] of Object.entries(stages)) {
    samples[name].before += stream.writableLength;
    samples[name].after += stream.readableLength;
  }
}, 5);
await pipeline(Readable.from(Array.from({ length: 150 }, (_, i) => i)), stages.parse, stages.enrich, stages.format, target);
clearInterval(timer);
const level = (sum) => (sum / count > 5 ? "full" : "empty");
console.log(Object.fromEntries(Object.entries(samples).map(([name, { before, after }]) => [name, `${level(before)} → ${level(after)}`])));
```

```text
{
  parse: 'full → full',
  enrich: 'full → empty',
  format: 'empty → empty'
}
```

Читається як затор на дорозі: перед `enrich` повно, після — порожньо. Отже, це він.

## 3. Дрібні елементи

Найчастіша причина повільного конвеєра — не диск, а **мільйон об'єктів** крізь три ланки. Кожен елемент — виклик `_transform`, `push`, подія, колбек чи проміс: близько мікросекунди на ланку. Десять мільйонів рядків × п'ять ланок × 1 мкс = п'ятдесят секунд самої бухгалтерії.

Три ліки, від простішого:

1. **Злити ланки.** `map`, `filter`, `map` — це одна функція в одному перетворенні. Гарні окремі файли лишіть, а складіть їх звичайним викликом функцій.
2. **Пачки.** Передавати масиви ([08-async-iteration-and-helpers.md](08-async-iteration-and-helpers.md), §7).
3. **Не робити об'єктів.** Якщо треба лише відфільтрувати рядки — фільтруйте байти, а `JSON.parse` кличте для тих, що пройшли.

```js
import { pipeline } from "node:stream/promises";

const line = (i) => `{"id":${i},"level":"${i % 100 ? "info" : "error"}","text":"something happened here"}`;
const chunks = Array.from({ length: 200 }, (_, c) => Buffer.from(Array.from({ length: 1000 }, (_, i) => `${line(c * 1000 + i)}\n`).join("")));
const time = async (...steps) => {
  const start = performance.now();
  const count = await pipeline(chunks, ...steps, async (source) => {
    let total = 0;
    for await (const x of source) total += Array.isArray(x) ? x.length : 1;
    return total;
  });
  return { count, ms: performance.now() - start };
};
const perItem = await time(
  async function* (source) { for await (const chunk of source) yield* chunk.toString().trimEnd().split("\n"); },
  async function* (source) { for await (const text of source) yield JSON.parse(text); },
  async function* (source) { for await (const row of source) if (row.level === "error") yield row; },
);
const merged = await time(async function* (source) {
  for await (const chunk of source) {
    const rows = [];
    for (const text of chunk.toString().trimEnd().split("\n")) if (text.includes('"level":"error"')) rows.push(JSON.parse(text));
    yield rows;
  }
});
console.log("same answer:", perItem.count === merged.count, perItem.count);
console.log("merged, batched, filtered before parsing — at least 4 times faster:", perItem.ms > merged.ms * 4);
```

```text
same answer: true 2000
merged, batched, filtered before parsing — at least 4 times faster: true
```

(Тут шматки навмисно закінчуються цілим рядком, щоб порівнювати саме накладні витрати.)

## 4. Копіювання, якого не видно

`Buffer.concat`, `chunk.toString()`, `Buffer.from(string)` — кожне проходить по всіх байтах. Найпідступніше — накопичувальне:

```js
const piece = Buffer.alloc(1024);
const measure = (count) => {
  let start = performance.now();
  let held = Buffer.alloc(0);
  for (let i = 0; i < count; i++) held = Buffer.concat([held, piece]);
  const repeated = performance.now() - start;
  start = performance.now();
  const parts = [];
  for (let i = 0; i < count; i++) parts.push(piece);
  const once = Buffer.concat(parts);
  return { repeated, once: performance.now() - start, same: once.equals(held) };
};
measure(100);
const { repeated, once, same } = measure(6000);
console.log("same bytes:", same, "| concat in a loop is over 20 times slower:", repeated > once * 20);
console.log("copied:", Math.round((6000 * 6001) / 2 / 1024), "MB instead of", Math.round(6000 / 1024), "MB");
```

```text
same bytes: true | concat in a loop is over 20 times slower: true
copied: 17581 MB instead of 6 MB
```

Зростання квадратичне: удвічі більше даних — учетверо довше. На малих тестах непомітно.

Перетворення в текст теж має ціну. Якщо шматок просто проходить повз — лишіть його байтами. Якщо треба знайти роздільник — шукайте в байтах.

## 5. Пам'ять: що саме росте

`process.memoryUsage()` показує кілька чисел, і для потоків важливо, яке з них:

| Число | Що це |
|---|---|
| `heapUsed` | об'єкти JavaScript: рядки, розібрані записи |
| `external`, `arrayBuffers` | вміст `Buffer` — **поза** купою V8 |
| `rss` | усе разом, з погляду системи |

Тому процес може зайняти 4 ГБ при `heapUsed` 50 МБ: це черга `Buffer`. Збільшення `--max-old-space-size` тут не допоможе — воно про купу.

```js
import { Writable } from "node:stream";

const before = process.memoryUsage();
const stuck = new Writable({ write() {} });
for (let i = 0; i < 2000; i++) stuck.write(Buffer.alloc(64 * 1024));
const after = process.memoryUsage();
const mb = (key) => Math.round((after[key] - before[key]) / 1024 / 1024);
console.log("queued:", Math.round(stuck.writableLength / 1024 / 1024), "MB");
console.log("arrayBuffers grew by about the same:", mb("arrayBuffers") >= 120, "| heap by less than 10 MB:", mb("heapUsed") < 10);
```

```text
queued: 125 MB
arrayBuffers grew by about the same: true | heap by less than 10 MB: true
```

Друга тиха причина — **утримання**: `subarray` на десять байтів тримає весь шматок.

```js
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";

setFlagsFromString("--expose-gc");
const gc = runInNewContext("gc");
const clean = async () => {
  for (let i = 0; i < 3; i++) {
    gc();
    await new Promise(setImmediate);
  }
};
const keep = async (copy) => {
  await clean();
  const before = process.memoryUsage().arrayBuffers;
  const keys = [];
  for (let i = 0; i < 500; i++) {
    const chunk = Buffer.alloc(64 * 1024, i);
    keys.push(copy ? Buffer.from(chunk.subarray(0, 10)) : chunk.subarray(0, 10));
  }
  await clean();
  return [Math.round((process.memoryUsage().arrayBuffers - before) / 1024 / 1024), keys.length];
};
console.log("copy keeps, MB:    ", (await keep(true))[0]);
console.log("subarray keeps, MB:", (await keep(false))[0]);
```

```text
copy keeps, MB:     0
subarray keeps, MB: 31
```

П'ять кілобайтів корисного тримали тридцять один мегабайт.

## 6. Процесор і паралельність

Стиснення (gzip, brotli, zstd) Node.js виконує в групі потоків libuv: цикл подій вільний, але робочих лише чотири (`UV_THREADPOOL_SIZE`). П'ятий одночасний gzip чекатиме — а разом із ним і **читання файлів**, бо група спільна. Ознака: сервер стискає, а файли раптом відкриваються повільно.

Ваш код у `_transform` нікуди не дінеться: він на головному потоці. Там само, хоч це й несподівано, рахують потокові `createHash` і `createCipheriv`. Обчислення на 200 мс — це 200 мс без жодної відповіді. Варіанти: різати на менші шматки, винести в `worker_threads` ([[05 Потоки-воркери]]) або віддати іншій програмі через `child_process`.

Рівень стиснення — найдешевша ручка: gzip 9 проти 6 дає щонайбільше кілька відсотків розміру за помітно більший час, а на деяких даних — нічого. Для відповіді на льоту беруть 4–6 або brotli 4–5; найвищий — для того, що стискають раз, а віддають мільйон.

```js
import { Readable, Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGzip } from "node:zlib";

const words = ["stream", "buffer", "chunk", "drain", "pipe", "water", "node", "error"];
let seed = 1;
const random = () => (seed = (seed * 48271) % 2147483647);
const text = Buffer.from(Array.from({ length: 1_500_000 }, () => words[random() % 8] + (random() % 1000)).join(" "));
const pieces = Array.from({ length: Math.ceil(text.length / 65536) }, (_, i) => text.subarray(i * 65536, (i + 1) * 65536));
const run = async (level) => {
  const start = performance.now();
  let size = 0;
  await pipeline(Readable.from(pieces, { objectMode: false }), createGzip({ level }), new Writable({ write: (chunk, _, done) => ((size += chunk.length), done()) }));
  return { size, ms: performance.now() - start };
};
const [fast, normal, best] = [await run(1), await run(6), await run(9)];
console.log("size, % of level 6:", [fast, normal, best].map(({ size }) => Math.round((size / normal.size) * 100)));
console.log("level 9 is slower than 1 at least 3 times:", best.ms > fast.ms * 3);
```

```text
size, % of level 6: [ 127, 100, 101 ]
level 9 is slower than 1 at least 3 times: true
```

## 7. Коли потік програє

Файл на 5 КБ потоком читати **довше**, ніж `readFile`: відкрити, створити об'єкт, події, закрити — заради одного шматка. На сервері, що віддає дрібні файли, виграє `readFile` із кешем у пам'яті, а ще краще — nginx перед ним.

Копіювання файлу «як є» — справа не потоку, а `fs.copyFile`: ядро копіює саме, а на деяких файлових системах лише позначає блоки спільними.

```js
import { createReadStream, createWriteStream } from "node:fs";
import { copyFile, rm, writeFile } from "node:fs/promises";
import { pipeline } from "node:stream/promises";

await writeFile("a.bin", Buffer.alloc(100 * 1024 * 1024, 1));
const time = async (run) => {
  const start = performance.now();
  await run();
  return performance.now() - start;
};
const streamed = await time(() => pipeline(createReadStream("a.bin"), createWriteStream("b.bin")));
const copied = await time(() => copyFile("a.bin", "c.bin"));
console.log("copyFile is faster:", copied < streamed);
await Promise.all(["a.bin", "b.bin", "c.bin"].map((name) => rm(name)));
```

```text
copyFile is faster: true
```

Потік потрібен, коли дані треба **змінити, виміряти або передати** дорогою.

## Ключовий приклад: знайти 90 % часу

Конвеєр: прочитати журнал → рядки → `JSON.parse` → відфільтрувати 1 % → записати. Повільно. Що робити першим?

**Спосіб 1 — здогад: «диск».** Збільшити `highWaterMark`. Не змінилося майже нічого: диск і так чекав.

**Спосіб 2 — модель.** Мільйон рядків × (ланка рядків + розбір + фільтр) ≈ кілька секунд накладних і розбору. Диск: 100 МБ — частки секунди. Отже, винен процесор.

**Спосіб 3 — виміряти**: `node --cpu-prof app.mjs` і подивитися, де час. Побачите `JSON.parse` і внутрішні функції потоків.

Рішення з §3: фільтр до розбору, пачки, злиті ланки.

**Урок:** спершу — де час, потім — що змінити. Буфер лікує лише нестачу буфера.

## Кілька способів зрозуміти

- **Доставка.** Ціна шматка — виїзд машини, ціна байта — вага. Возити по одній цеглині дорого; возити весь будинок одним рейсом — не влізе.
- **Затор.** Дивіться, де скупчення, а не де їдуть швидко.
- **Закон Амдала.** Прискорили вдвічі те, що займало 10 %, — виграли 5 %.

## Передбачте

1. Gzip — вузьке місце. Додали другий gzip у той самий ланцюг.

*Міркування:* повільніше й не менше: стиснене не стискається.

2. Мітку 64 КіБ збільшили до 64 МБ на сервері з 200 завантаженнями.

*Міркування:* до 12,8 ГБ лише на буфери читання.

3. `setEncoding("utf8")` у конвеєрі «файл → файл».

*Міркування:* декодування й кодування назад на кожен байт; ще й зіпсує двійкове.

4. Дев'ять одночасних `createGzip` при чотирьох робочих потоках.

*Міркування:* чотири працюють, решта чекають; пропускна здатність не росте.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Крутити `highWaterMark` навмання | нічого | знайти вузьке місце |
| П'ять ланок по мільйону об'єктів | секунди бухгалтерії | злити, пачки |
| `concat` у циклі | квадратично | список частин |
| Зберігати `subarray` | утримання шматка | копія |
| Міряти один раз | шум | прогрів, кілька повторів |

## Шпаргалка

- Час = байти + шматки; до 64 КіБ виграш великий, далі малий.
- Повно перед вузьким місцем, порожньо після.
- `arrayBuffers` росте → черга `Buffer`; `heapUsed` → об'єкти.
- Копія файлу → `copyFile`. Малий файл → `readFile`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Ціна шматка 20 мкс, ціна байта 0,5 нс. Скільки триватиме 1 ГБ шматками по 1 КіБ і по 64 КіБ?

```js
const seconds = (size) => ((1e9 * 0.5 + (1e9 / size) * 20_000) / 1e9).toFixed(2);
console.log(seconds(1024), seconds(65536));
```

**2.** `rss` — 3 ГБ, `heapUsed` — 80 МБ. Де пам'ять?

**3.** Чим скопіювати файл без змін?

### Рівень 2. Розуміння

**4.** Буфери: перед A повно, після A повно, перед B повно, після B порожньо. Хто винен?

**5.** Чому під час масового gzip повільніше відкриваються файли?

**6.** Фільтр `text.includes('"level":"error"')` перед `JSON.parse` швидкий. Коли він помилиться?

**7.** Чому пачки прискорюють, хоча роботи з даними стільки ж?

### Рівень 3. Застосування

**8.** Напишіть ланку-вимірювач: МБ/с і частка часу, коли вона чекала на споживача.

```js
import { Readable, Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { setTimeout as sleep } from "node:timers/promises";

const meter = (report) =>
  async function* (source) {
    const start = performance.now();
    let bytes = 0;
    let blocked = 0;
    for await (const chunk of source) {
      bytes += chunk.length;
      const before = performance.now();
      yield chunk;
      blocked += performance.now() - before;
    }
    const ms = performance.now() - start;
    report({ bytes, blocked: blocked / ms });
  };
const chunks = Array.from({ length: 20 }, () => Buffer.alloc(1000));
const slowSource = async function* () {
  for (const chunk of chunks) {
    await sleep(5);
    yield chunk;
  }
};
const fastTarget = () => new Writable({ write: (c, _, done) => done() });
const slowTarget = () => new Writable({ highWaterMark: 1, write: (c, _, done) => setTimeout(done, 5) });
const verdict = ({ bytes, blocked }) => console.log(bytes, blocked > 0.5 ? "the target is slow" : "the source is slow");
await pipeline(slowSource, meter(verdict), fastTarget());
await pipeline(Readable.from(chunks), meter(verdict), slowTarget());
```

**9.** Сервер віддає 300 різних файлів по 8 КБ, 5000 запитів за секунду. Потік чи ні?

**10.** Потрібно полічити SHA-256 кожного з 10 000 файлів. Скільки обробляти водночас?

### Відповіді

1. `20.03 0.81` — у першому випадку 98 % часу — ціна шматків, у другому — 38 %, і весь час упав у двадцять п'ять разів.

2. Найімовірніше, у `Buffer`: подивіться `arrayBuffers`, а тоді — чия черга велика.

3. `fs.copyFile`.

4. B. Повнота перед A — лише луна: затор дійшов і туди.

5. Група потоків libuv спільна для zlib, файлів і частини криптографії та DNS. Чотири gzip зайняли всі місця.

6. Якщо у файлі пробіли після двокрапки чи інший порядок запису — пропустить потрібне; якщо рядок трапиться в тексті повідомлення — пропустить зайве. Друге виправить перевірка після розбору, перше — ні. Годиться, коли формат пише ваша програма.

7. Зменшується другий доданок — число асинхронних кроків.

8. Вивід:

   ```text
   20000 the source is slow
   20000 the target is slow
   ```

   Час, проведений на `yield`, — це чекання споживача. Одна ланка відповідає на головне питання: хто кого чекає.

9. Ні: 2,4 МБ спокійно лежать у пам'яті. `Map` із готовими `Buffer` (і стисненими копіями) обійдеться без диска й потоків.

10. Не всі: `EMFILE` і боротьба за диск. Читання — у чотирьох робочих потоках, саме гешування `update` — на головному. Починайте з 4–8, міряйте; далі виграш дасть лише `worker_threads`.
