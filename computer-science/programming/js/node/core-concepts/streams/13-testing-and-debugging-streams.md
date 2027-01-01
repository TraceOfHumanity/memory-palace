# Перевіряти потоки й шукати вади

Потоковий код підступний тим, що **працює на тестах**. Дані малі — усе в одному шматку. Диск швидкий — протитиску немає. Ніхто не обриває з'єднання. Три найчастіші вади — розрізана межа, нехтування `false`, незакритий сусід — у таких умовах невидимі. Отже, треба навмисно створити умови, у яких вони покажуться.

Пов'язані нотатки: [06-stream-lifecycle-and-errors.md](06-stream-lifecycle-and-errors.md), [07-framing-and-parsing.md](07-framing-and-parsing.md), [11-stream-performance.md](11-stream-performance.md), [[11 Вбудовані тести Node]], [[Потоки Node.js — зміст]].

---

## 1. Чотири питання до кожної ланки

1. Чи залежить результат від того, **де порізано**?
2. Чи тримає вона **протитиск**?
3. Чи **закриває** вона все, коли ламається — вона сама, джерело, приймач?
4. Чи повідомляє про **обрив**, а не вдає успіх?

Кожне перетворюється на кілька рядків допоміжного коду, один раз на проєкт.

`tools.mjs`

```js
import { Readable, Writable } from "node:stream";

export const chop = (data, size) => {
  const bytes = Buffer.from(data);
  return Array.from({ length: Math.ceil(bytes.length / size) }, (_, i) => bytes.subarray(i * size, (i + 1) * size));
};

export const everyCut = async (input, run) => {
  const results = new Map();
  for (let size = 1; size <= Math.max(1, Buffer.byteLength(input)); size++) {
    const result = JSON.stringify(await run(Readable.from(chop(input, size), { objectMode: false })));
    if (!results.has(result)) results.set(result, size);
  }
  return [...results].map(([result, size]) => ({ size, result: JSON.parse(result) }));
};

export const slowSink = ({ highWaterMark = 2 } = {}) => {
  const items = [];
  return Object.assign(new Writable({ objectMode: true, highWaterMark, write: (x, _, done) => (items.push(x), setImmediate(done)) }), { items });
};

export const countingSource = (total) => {
  const stream = new Readable({
    objectMode: true,
    highWaterMark: 1,
    read() {
      this.push(stream.made < total ? ++stream.made : null);
    },
  });
  return Object.assign(stream, { made: 0 });
};

export const failing = {
  source: (after) =>
    Readable.from(
      (function* () {
        for (let i = 0; i < after; i++) yield i;
        throw new Error("source failed");
      })(),
    ),
  sink: (after) => {
    let n = 0;
    return new Writable({ objectMode: true, highWaterMark: 1, write: (x, _, done) => done(++n > after ? new Error("sink failed") : null) });
  },
};
```

## 2. Межі: перевірити всі розрізи

Не вигадуйте «складних» розрізів — переберіть **усі**. Для входу на сто байтів це сто запусків за мілісекунди.

`cuts.test.mjs`

```js
import assert from "node:assert/strict";
import { test } from "node:test";
import { everyCut } from "./tools.mjs";

const naive = async (stream) => {
  const lines = [];
  for await (const chunk of stream) lines.push(...chunk.toString().split("\n").filter(Boolean));
  return lines;
};
const careful = async (stream) => {
  const decoder = new TextDecoder();
  const lines = [];
  let tail = "";
  for await (const chunk of stream) {
    const parts = (tail + decoder.decode(chunk, { stream: true })).split("\n");
    tail = parts.pop();
    lines.push(...parts.filter(Boolean));
  }
  return tail ? [...lines, tail] : lines;
};
const input = "один\ntwo\n🐈 three";

test("careful splitter does not depend on cuts", async () => {
  assert.deepEqual(await everyCut(input, careful), [{ size: 1, result: ["один", "two", "🐈 three"] }]);
});
test("naive splitter depends on cuts", async () => {
  assert.ok((await everyCut(input, naive)).length > 1);
  assert.deepEqual(await naive([Buffer.from(input)]), ["один", "two", "🐈 three"]);
});
```

```bash
node --test --test-reporter=tap cuts.test.mjs | grep -E "^(ok|not ok)"
```

```text
ok 1 - careful splitter does not depend on cuts
ok 2 - naive splitter depends on cuts
```

Помітьте останній рядок другого тесту: наївний розбирач **правильний**, коли все прийшло одним шматком. Саме це й перевіряє більшість звичайних тестів.

## 3. Протитиск: чи не втекло джерело

Міряємо випередження: скільки створено мінус скільки прийнято.

`pressure.test.mjs`

```js
import assert from "node:assert/strict";
import { test } from "node:test";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { countingSource, slowSink } from "./tools.mjs";

const maxAhead = async (stage) => {
  const source = countingSource(500);
  const sink = slowSink();
  let ahead = 0;
  sink.on("drain", () => (ahead = Math.max(ahead, source.made - sink.items.length)));
  await pipeline(source, stage, sink);
  assert.equal(sink.items.length, 500);
  return ahead;
};
test("a polite stage stays close to the sink", async () => {
  const polite = new Transform({ objectMode: true, highWaterMark: 2, transform: (x, _, done) => done(null, x) });
  assert.ok((await maxAhead(polite)) < 20);
});
test("a greedy stage is caught", async () => {
  const greedy = async function* (source) {
    yield* await Array.fromAsync(source);
  };
  assert.ok((await maxAhead(greedy)) > 400);
});
```

```bash
node --test --test-reporter=tap pressure.test.mjs | grep -E "^(ok|not ok)"
```

```text
ok 1 - a polite stage stays close to the sink
ok 2 - a greedy stage is caught
```

## 4. Збої: зламати кожну ланку по черзі

`failures.test.mjs`

```js
import assert from "node:assert/strict";
import { test } from "node:test";
import { PassThrough, Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { failing, slowSink } from "./tools.mjs";

const copy = (source, sink) => pipeline(source, new PassThrough({ objectMode: true }), sink);
const cases = [
  ["source fails", () => [failing.source(3), slowSink()], /source failed/],
  ["sink fails", () => [Readable.from([1, 2, 3, 4, 5]), failing.sink(2)], /sink failed/],
  ["source is cut", () => {
    const source = new Readable({ objectMode: true, read() {} });
    source.push(1);
    setTimeout(() => source.destroy(), 5);
    return [source, slowSink()];
  }, { code: "ERR_STREAM_PREMATURE_CLOSE" }],
];
for (const [name, make, expected] of cases) {
  test(name, { timeout: 1000 }, async () => {
    const [source, sink] = make();
    await assert.rejects(copy(source, sink), expected);
    assert.ok(source.destroyed && sink.destroyed);
  });
}
```

```bash
node --test --test-reporter=tap failures.test.mjs | grep -E "^(ok|not ok)"
```

```text
ok 1 - source fails
ok 2 - sink fails
ok 3 - source is cut
```

`timeout` тут не формальність: типова вада потоку — не неправильна відповідь, а **вічне мовчання**. Без терміну такий тест просто висить.

## 5. Завис. Де?

Конвеєр мовчить. Не гадайте — спитайте кожну ланку про стан. Ось універсальна функція:

`inspect.mjs`

```js
export const describe = (streams) =>
  Object.entries(streams).map(([name, stream]) => {
    const parts = [];
    if (stream.writableLength !== undefined) parts.push(`in ${stream.writableLength}/${stream.writableHighWaterMark}${stream.writableNeedDrain ? " needs drain" : ""}${stream.writableEnded ? " ended" : ""}${stream.writableFinished ? " finished" : ""}`);
    if (stream.readableLength !== undefined) parts.push(`out ${stream.readableLength}/${stream.readableHighWaterMark} flowing=${stream.readableFlowing}${stream.readableEnded ? " ended" : ""}`);
    if (stream.destroyed) parts.push(`destroyed${stream.errored ? ` by ${stream.errored.message}` : ""}`);
    return `${name}: ${parts.join(" | ")}`;
  }).join("\n");
```

`hang.mjs`

```js
import { Readable, Transform, Writable, pipeline } from "node:stream";
import { describe } from "./inspect.mjs";

const options = { objectMode: true, highWaterMark: 4 };
const source = Readable.from(Array.from({ length: 100 }, (_, i) => i), options);
const filter = new Transform({
  ...options,
  transform(x, _, done) {
    if (x === 10) return;
    done(null, x);
  },
});
const sink = new Writable({ ...options, write: (x, _, done) => done() });
pipeline(source, filter, sink, () => console.log("never printed"));
setTimeout(() => console.log(describe({ source, filter, sink })), 50);
```

```bash
node hang.mjs
```

```text
source: out 4/4 flowing=false
filter: in 4/4 needs drain | out 0/4 flowing=true
sink: in 0/4
```

Читаємо: у `filter` вхід повний і чекає `drain`, вихід порожній, приймач порожній. Отже, `filter` узяв і не віддав: `done` не викликано. Таблиця діагнозів:

| Вхід ланки | Вихід ланки | Висновок |
|---|---|---|
| повний | порожній | застрягла вона: немає `done` |
| повний | повний | винен хтось **після** |
| порожній | порожній | винен хтось **до** |
| `ended`, але не `finished` | — | не завершився `_final`/`_flush` |

## 6. «Процес завершився, а нічого не зроблено»

Зворотна дивина: програма мовчки виходить із кодом 13 чи навіть 0, а `await pipeline(…)` не повернувся. Причина: у циклі подій **не лишилося роботи**. Проміс, який ніхто не виконає, процесу не тримає.

`quiet.mjs`

```js
import { Readable } from "node:stream";

const stuck = new Readable({ read() {} });
console.log("waiting");
for await (const _ of stuck);
console.log("never printed");
```

```bash
node quiet.mjs 2>/dev/null; echo "code $?"
```

```text
waiting
code 13
```

Код 13 — «незавершений `await` на верхньому рівні». Це майже завжди забутий `push(null)`, `done` або `end()`.

А коли процес, навпаки, **не** виходить, спитайте, що його тримає: `process.getActiveResourcesInfo()` назве таймери, сокети, файли.

## 7. Знайти незакрите

Рахуйте відкриті дескриптори до й після: різниця має бути нуль.

`leak.mjs`

```js
import { createReadStream, readdirSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { setTimeout as sleep } from "node:timers/promises";

await writeFile("data.bin", Buffer.alloc(1_000_000));
const openFiles = () => readdirSync("/dev/fd").length;
const brokenSink = () => {
  const sink = new Writable({ write: (chunk, _, done) => done(new Error("client left")) });
  sink.on("error", () => {});
  return sink;
};
const check = async (name, copy) => {
  const before = openFiles();
  for (let i = 0; i < 20; i++) await copy();
  await sleep(50);
  console.log(name.padEnd(8), "left open:", openFiles() - before);
};
await check("pipeline", () => pipeline(createReadStream("data.bin"), brokenSink()).catch(() => {}));
await check("pipe", () => createReadStream("data.bin").pipe(brokenSink()));
```

```bash
node leak.mjs
```

```text
pipeline left open: 0
pipe     left open: 20
```

Двадцять клієнтів, що пішли, — двадцять загублених файлів. Такий тест на п'ять рядків знаходить ваду, яка в продукті проявиться через тиждень.

## 8. Зазирнути в роботу

- **Прозора ланка.** `tap` нічого не змінює, але друкує — вставляється будь-де в `pipeline`.
- **`NODE_DEBUG=stream node app.mjs`** показує внутрішні рішення потоків: багатослівно, але чесно.
- **Серцебиття.** Раз на п'ять секунд друкувати `describe(…)` у довгій задачі: видно і швидкість, і вузьке місце.

```js
import { pipeline } from "node:stream/promises";

const tap = (label, log) =>
  async function* (source) {
    let n = 0;
    try {
      for await (const chunk of source) {
        log.push(`${label} #${++n}`);
        yield chunk;
      }
      log.push(`${label} end`);
    } catch (error) {
      log.push(`${label} saw: ${error.message}`);
      throw error;
    } finally {
      log.push(`${label} closed after ${n}`);
    }
  };
const log = [];
await pipeline(["a", "b"], tap("before", log), async function* (source) {
  for await (const chunk of source) {
    if (chunk === "b") throw new Error("cannot handle b");
    yield chunk;
  }
}, tap("after", log), async (source) => { for await (const _ of source); }).catch(() => {});
console.log(log.join("\n"));
```

```text
before #1
after #1
before #2
before closed after 2
after saw: cannot handle b
after closed after 1
```

Видно, де зламалося: `before` пропустив два й просто закрився, `after` побачив помилку. Отже, винна ланка між ними.

## Ключовий приклад: «іноді губиться останній рядок»

Звіт від користувача: у файлі 1000 рядків, у базі 999. Не завжди.

**Спосіб 1 — читати код.** Шукати місця, де «останнє» особливе: `_flush`, код після циклу, `_final`.

**Спосіб 2 — відтворити.** «Не завжди» означає залежність від даних або розрізу. Прогнати `everyCut` на вході **з** `\n` наприкінці й **без**.

**Спосіб 3 — рахувати на межах.** `tap` до й після кожної ланки: де число зменшилося, там і загубили.

`last.mjs`

```js
import { everyCut } from "./tools.mjs";

const suspicious = async (stream) => {
  const lines = [];
  let tail = "";
  for await (const chunk of stream.setEncoding("utf8")) {
    const parts = (tail + chunk).split("\n");
    tail = parts.pop();
    lines.push(...parts);
  }
  return lines;
};
for (const input of ["a\nb\nc\n", "a\nb\nc"]) console.log(JSON.stringify(input), await everyCut(input, suspicious));
```

```bash
node last.mjs
```

```text
"a\nb\nc\n" [ { size: 1, result: [ 'a', 'b', 'c' ] } ]
"a\nb\nc" [ { size: 1, result: [ 'a', 'b' ] } ]
```

Від розрізу не залежить, а від **останнього `\n`** — так. Половина редакторів його ставить, половина — ні; звідси «іноді».

**Урок:** «іноді» — це завжди «за умови, якої ви ще не назвали». Для потоків кандидатів три: розріз, темп, кінець.

## Кілька способів зрозуміти

- **Краш-тест.** Машину не перевіряють на рівній дорозі. Вдаряють спереду, збоку, ззаду — і щоразу дивляться на пасажира.
- **Лікар.** Не «що болить у конвеєра», а тиск на кожній ділянці: вхід, вихід.
- **Закон збереження.** Скільки зайшло, стільки вийшло, відкинуто чи лишилося в хвості. Не сходиться — є вада.

## Передбачте

1. Тест ланки подає `Readable.from("a\nb\nc")`. Що він перевіряє?

*Міркування:* рядок — це один шматок. Про межі — нічого.

2. Тест зелений, але в журналі «a promise rejected after test ended».

*Міркування:* `pipeline` без `await`: помилка прийшла, коли тест уже скінчився.

3. `describe` показує: джерело повне, `flowing=null`.

*Міркування:* його ніхто не читає. Забули під'єднати.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Тест одним шматком | зелений за зламаного | `everyCut` |
| Тест без терміну | висить | `timeout` |
| Перевірити лише помилку | витік не помічено | ще й `destroyed` |
| `sleep(100)` замість події | крихкий тест | `once`, `finished` |
| Справжній диск і мережа в кожному тесті | повільно | генератори й масиви |

## Шпаргалка

- Розрізи — усі. Темп — повільний приймач. Збої — у кожній ланці. Кінець — з `\n` і без.
- Завис: вхід повний, вихід порожній → ця ланка.
- Код 13 → ніхто не завершив.
- Дескриптори до й після → нуль.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чому тест із файлом на 1 КБ не перевіряє протитиск?

**2.** Яку властивість перевіряє `everyCut` і чому досить одного правильного прикладу?

**3.** Що означає стан «вхід повний, вихід повний»?

### Рівень 2. Розуміння

**4.** Чому після `assert.rejects(pipeline(…))` варто перевірити ще й `destroyed`?

**5.** Програма завершується з кодом 13. Що шукати?

**6.** Чому `setTimeout` у тесті гірший за `once(stream, "close")`?

### Рівень 3. Застосування

**7.** Напишіть випадкові розрізи для довгих входів, де перебрати всі задорого.

```js
const randomCuts = (bytes, random) => {
  const parts = [];
  for (let at = 0; at < bytes.length; ) {
    const size = 1 + Math.floor(random() ** 3 * 50);
    parts.push(bytes.subarray(at, at + size));
    at += size;
  }
  return parts;
};
const seeded = (seed) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const bytes = Buffer.from("рядок тексту\n".repeat(50));
const runs = Array.from({ length: 200 }, (_, seed) => randomCuts(bytes, seeded(seed + 1)));
console.log("nothing lost:", runs.every((parts) => Buffer.concat(parts).equals(bytes)));
console.log("same seed, same cuts:", JSON.stringify(randomCuts(bytes, seeded(7))) === JSON.stringify(randomCuts(bytes, seeded(7))));
```

**8.** Напишіть перевірку, що ланка не змінює шматків, отриманих на вході.

```js
import { Readable, Transform } from "node:stream";

const mutates = async (stage) => {
  const chunks = ["abc", "def"].map((text) => Buffer.from(text));
  const copies = chunks.map((chunk) => Buffer.from(chunk));
  await Readable.from(chunks, { objectMode: false }).pipe(stage).toArray();
  return !chunks.every((chunk, i) => chunk.equals(copies[i]));
};
const inPlace = new Transform({
  transform(chunk, _, done) {
    for (let i = 0; i < chunk.length; i++) chunk[i] ^= 32;
    done(null, chunk);
  },
});
const copying = new Transform({ transform: (chunk, _, done) => done(null, Buffer.from(chunk.map((byte) => byte ^ 32))) });
console.log(await mutates(inPlace), await mutates(copying));
```

**9.** Складіть перелік перевірок для перегляду чужого потокового коду.

### Відповіді

1. Усе вміщується в буфери нижче мітки; `write` жодного разу не поверне `false`.

2. «результат не залежить від розрізу». Очікуване значення одне, а перебір сам створює складні випадки.

3. Ланка справна, її спинив хтось далі.

4. Помилка могла дійти, а сусід — лишитися відкритим. Саме так поводиться `pipe` з ручним слухачем.

5. Потік, що не закінчився, коли роботи більше немає: `_read` без `push(null)`, `_transform` без `done`, приймач без `end()`.

6. Замало — тест падає на повільній машині, забагато — марнує час. Подія приходить рівно тоді, коли треба.

7. Вивід:

   ```text
   nothing lost: true
   same seed, same cuts: true
   ```

   Куб зміщує розміри до малих — там більше меж. Зерно друкують при падінні, щоб відтворити саме цей розріз.

8. `true false` — зміна на місці зіпсує дані другій гілці, якщо джерело розгалужено.

9. `pipe` без `pipeline`? `write` без перевірки? `async` у `on("data")`? хвіст і його стеля? `flush`? код після створення потоку з `await`? `concat` у циклі? стан поза фабрикою? статус HTTP до першого байта? чернетка й `rename`?
