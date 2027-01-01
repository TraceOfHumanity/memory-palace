# Проєкт: аналізатор журналів

Журнали вебсервера за місяць: тридцять файлів, частина вже стиснута, разом 40 ГБ. Питання прості: скільки запитів, скільки помилок, які адреси найповільніші, хто звертається найчастіше. Пам'яті на машині — пів гігабайта. Зберемо програму, що відповідає за один прохід, не боїться зіпсованих рядків, чемно скасовується — і в якій кожна частина перевірена окремо.

Пов'язані нотатки: [07-framing-and-parsing.md](07-framing-and-parsing.md), [08-async-iteration-and-helpers.md](08-async-iteration-and-helpers.md), [12-streams-in-practice.md](12-streams-in-practice.md), [13-testing-and-debugging-streams.md](13-testing-and-debugging-streams.md), [[Потоки Node.js — зміст]].

---

## 1. Спершу — будова

```text
файли ─► розпакувати ─► рядки ─► записи ─┬─► підсумок ─► report.json
        (якщо .gz)     (пачками)          └─► лише помилки ─► gzip ─► errors.ndjson.gz
```

Рішення, прийняті до першого рядка коду:

| Питання | Відповідь | Чому |
|---|---|---|
| Одиниця між ланками | **пачка** рядків або записів | мільйони елементів: платимо за пачку, а не за кожен |
| Ланки | асинхронні генератори | стан — звичайні змінні, `flush` — код після циклу |
| Зіпсований рядок | порахувати й іти далі | один рядок не вартий місяця |
| Пам'ять підсумку | обмежена **наперед** | різних адрес клієнтів можуть бути мільйони |
| Вихід | чернетка й `rename` | половина звіту гірша за його відсутність |

Найважливіший — четвертий рядок. Потік гарантує сталу пам'ять лише на **передаванні**. Якщо в кінці стоїть `Map`, що росте з кожною новою адресою, пам'ять знову пропорційна даним, хай і повільніше.

## 2. Рядки пачками

`lines.mjs`

```js
export const toLines = ({ maxBytes = 64 * 1024 } = {}) =>
  async function* (source) {
    let held = [];
    let size = 0;
    const clean = (line) => (line.endsWith("\r") ? line.slice(0, -1) : line);
    for await (const chunk of source) {
      const last = chunk.lastIndexOf(10);
      if (last >= 0) {
        const text = Buffer.concat([...held, chunk.subarray(0, last)]).toString();
        held = [];
        size = 0;
        yield text.split("\n").map(clean);
      }
      const rest = chunk.subarray(last + 1);
      size += rest.length;
      if (size > maxBytes) throw new Error(`line is longer than ${maxBytes} bytes`);
      if (rest.length) held.push(Buffer.from(rest));
    }
    if (size) yield [clean(Buffer.concat(held).toString())];
  };
```

Ділимо в байтах за **останнім** `\n` шматка: усе до нього — цілі рядки, їх декодуємо разом, одним викликом. Решта чекає. Літери не розріжуться, бо байт 10 усередині них не трапляється. Декодер не потрібен, а рядки виходять готовою пачкою.

## 3. Записи

Формат рядка: `час адреса метод шлях статус мілісекунди`.

`parse.mjs`

```js
const pattern = /^(\S+) (\S+) ([A-Z]+) (\S+) (\d{3}) (\d+)$/;

export const parseLine = (line) => {
  const match = pattern.exec(line);
  if (!match) return null;
  const [, time, client, method, path, status, ms] = match;
  return { time, client, method, path: path.split("?", 1)[0], status: Number(status), ms: Number(ms) };
};

export const toRecords = (onBad = () => {}) =>
  async function* (source) {
    for await (const lines of source) {
      const records = [];
      for (const line of lines) {
        if (!line) continue;
        const record = parseLine(line);
        if (record) records.push(record);
        else onBad(line);
      }
      if (records.length) yield records;
    }
  };
```

`parseLine` — звичайна функція: рядок → запис або `null`. Потоків вона не знає, тому перевіряється одним рядком. Це загальний прийом: **логіка — у чистих функціях, потокове — тонкою оболонкою**.

Шлях обрізаємо до `?`: інакше `/search?q=…` дав би мільйон «різних» адрес.

## 4. Підсумок, що не росте

### Найчастіші: алгоритм Місри — Гріса

Треба знайти найчастіших клієнтів, а різних може бути скільки завгодно. Тримати лічильник на кожного — дорого. Алгоритм тримає щонайбільше `k` лічильників:

- знайомий → його лічильник +1;
- незнайомий і є місце → новий лічильник;
- незнайомий, місця немає → **усі** лічильники −1, нульові викинути.

Чому це працює? Кожне «−1 усім» викреслює одразу `k + 1` **різних** елементів: `k` з таблиці й новий. Таких викреслень не може бути більше за `n / (k + 1)`. Отже, той, хто трапляється частіше за `n / (k + 1)` разів, у таблиці **залишиться напевно**, а його лічильник занижено не більш як на це число. Пам'ять стала, похибка відома наперед.

### Перцентиль: відра

95-й перцентиль точно — це відсортувати все. Наближено — гістограма з відрами, що ростуть у сталу кількість разів: 1, 1.1, 1.21… Сотня відер покриває від мілісекунди до кількох годин, а похибка — не більша за крок, 10 %.

`stats.mjs`

```js
export class Frequent {
  #counts = new Map();
  #limit;
  #total = 0;
  #removed = 0;
  constructor(limit) {
    this.#limit = limit;
  }
  add(key) {
    this.#total++;
    const count = this.#counts.get(key);
    if (count !== undefined) this.#counts.set(key, count + 1);
    else if (this.#counts.size < this.#limit) this.#counts.set(key, 1);
    else {
      this.#removed++;
      for (const [name, value] of this.#counts) value === 1 ? this.#counts.delete(name) : this.#counts.set(name, value - 1);
    }
  }
  top(n) {
    return [...this.#counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, n).map(([key, atLeast]) => ({ key, atLeast, atMost: atLeast + this.#removed }));
  }
  get size() {
    return this.#counts.size;
  }
  get total() {
    return this.#total;
  }
}

export class Histogram {
  #buckets = [];
  #count = 0;
  #step;
  constructor(step = 1.1) {
    this.#step = Math.log(step);
  }
  add(value) {
    const index = value <= 1 ? 0 : Math.ceil(Math.log(value) / this.#step);
    this.#buckets[index] = (this.#buckets[index] ?? 0) + 1;
    this.#count++;
  }
  quantile(q) {
    let left = Math.ceil(this.#count * q);
    for (let i = 0; i < this.#buckets.length; i++) {
      left -= this.#buckets[i] ?? 0;
      if (left <= 0) return Math.round(Math.exp(i * this.#step));
    }
    return 0;
  }
}

export class Summary {
  requests = 0;
  bad = 0;
  statuses = {};
  clients;
  slowPaths;
  times = new Histogram();
  constructor({ limit = 1000, slow = 1000 } = {}) {
    this.clients = new Frequent(limit);
    this.slowPaths = new Frequent(limit);
    this.slow = slow;
  }
  add(record) {
    this.requests++;
    const group = `${Math.floor(record.status / 100)}xx`;
    this.statuses[group] = (this.statuses[group] ?? 0) + 1;
    this.clients.add(record.client);
    this.times.add(record.ms);
    if (record.ms >= this.slow) this.slowPaths.add(record.path);
  }
  toJSON() {
    return {
      requests: this.requests,
      bad: this.bad,
      statuses: this.statuses,
      ms: { p50: this.times.quantile(0.5), p95: this.times.quantile(0.95), p99: this.times.quantile(0.99) },
      clients: this.clients.top(3),
      slowPaths: this.slowPaths.top(3),
    };
  }
}
```

## 5. Зібрати

`analyze.mjs`

```js
import { createReadStream, createWriteStream } from "node:fs";
import { rename, rm, writeFile } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { createGunzip, createGzip } from "node:zlib";
import { toLines } from "./lines.mjs";
import { toRecords } from "./parse.mjs";
import { Summary } from "./stats.mjs";

const readLog = async function* (path, onBytes, signal) {
  const count = async function* (source) {
    for await (const chunk of source) {
      onBytes(chunk.length);
      yield chunk;
    }
  };
  const file = createReadStream(path, { highWaterMark: 256 * 1024, signal });
  if (!path.endsWith(".gz")) return yield* count(file);
  const unpacked = createGunzip();
  const feeding = pipeline(file, count, unpacked);
  feeding.catch(() => {});
  try {
    yield* unpacked;
    await feeding;
  } catch (error) {
    throw new Error(`${path}: ${error.message}`, { cause: error });
  }
};

const readRecords = async function* (paths, summary, onBytes, signal) {
  const lines = toLines();
  const records = toRecords(() => summary.bad++);
  for (const path of paths) yield* records(lines(readLog(path, onBytes, signal)));
};

export const analyze = async (paths, { report, errors, signal, onBytes = () => {}, ...options }) => {
  const summary = new Summary(options);
  const drafts = { [errors]: `${errors}.part`, [report]: `${report}.part` };
  try {
    await pipeline(
      readRecords(paths, summary, onBytes, signal),
      async function* (source) {
        for await (const records of source) {
          let text = "";
          for (const record of records) {
            summary.add(record);
            if (record.status >= 500) text += `${JSON.stringify(record)}\n`;
          }
          if (text) yield text;
        }
      },
      createGzip(),
      createWriteStream(drafts[errors]),
      { signal },
    );
    await writeFile(drafts[report], `${JSON.stringify(summary, null, 2)}\n`);
    for (const [path, draft] of Object.entries(drafts)) await rename(draft, path);
    return summary;
  } catch (error) {
    await Promise.all(Object.values(drafts).map((draft) => rm(draft, { force: true })));
    throw error;
  }
};
```

Три місця, вартих уваги.

**Файли — по черзі, кожен зі своїми `lines`.** Хвіст одного файлу не можна приклеїти до початку наступного: останній рядок без `\n` зіпсував би два записи. Виклик `lines(…)` для кожного файлу створює власний стан — тут допомагає те, що стан живе **всередині** генератора.

**Розгалуження без `tee`.** Підсумок рахується дорогою, у тій самій ланці, що відбирає помилки. Другий конвеєр не потрібен.

**Для `.gz` — внутрішній `pipeline`.** Обірваний архів має зупинити все з назвою файлу, а не з голим «unexpected end of file».

## 6. Командний рядок

`cli.mjs`

```js
import { stat } from "node:fs/promises";
import { parseArgs } from "node:util";
import { analyze } from "./analyze.mjs";

const { values, positionals: paths } = parseArgs({
  allowPositionals: true,
  options: { report: { type: "string", default: "report.json" }, errors: { type: "string", default: "errors.ndjson.gz" }, slow: { type: "string", default: "1000" } },
});
if (!paths.length) {
  console.error("usage: node cli.mjs [--report file] [--errors file] [--slow ms] log...");
  process.exit(2);
}
const controller = new AbortController();
process.once("SIGINT", () => controller.abort());
process.once("SIGTERM", () => controller.abort());

const sizes = await Promise.all(paths.map(async (path) => (await stat(path)).size)).catch((error) => {
  console.error(error.message);
  process.exit(1);
});
const total = sizes.reduce((a, b) => a + b, 0);
let done = 0;
const progress = process.stderr.isTTY && setInterval(() => process.stderr.write(`\r${Math.round((done / total) * 100)} %`), 200);
try {
  const summary = await analyze(paths, { ...values, slow: Number(values.slow), signal: controller.signal, onBytes: (bytes) => (done += bytes) });
  console.log(JSON.stringify(summary, null, 2));
} catch (error) {
  console.error(controller.signal.aborted ? "cancelled, nothing was written" : error.message);
  process.exitCode = controller.signal.aborted ? 130 : 1;
} finally {
  clearInterval(progress);
}
```

Поступ рахуємо за байтами **до** розпакування: лише вони порівнянні з розміром файлу. Він іде в `stderr` і тільки в термінал — у файл чи трубу потрапляє самий результат.

Дані для проби:

`make-logs.mjs`

```js
import { createWriteStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import { createGzip } from "node:zlib";

const [rows = "20000"] = process.argv.slice(2);
const count = Number(rows);
let seed = 7;
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const log = function* (from, to) {
  let text = "";
  for (let i = from; i < to; i++) {
    const client = random() < 0.2 ? "10.0.0.1" : `10.1.${Math.floor(random() * 250)}.${Math.floor(random() * 250)}`;
    const path = ["/", "/cart", "/search?q=a", "/report"][Math.floor(random() * 4)];
    const ms = Math.floor(path === "/report" ? 900 + random() * 2000 : 5 + random() * 200);
    const status = random() < 0.01 ? 503 : random() < 0.05 ? 404 : 200;
    text += i % 5000 === 17 ? "### broken line\n" : `2027-01-01T00:00:00Z ${client} GET ${path} ${status} ${ms}\n`;
    if (text.length < 65536) continue;
    yield text;
    text = "";
  }
  yield text.trimEnd();
};
await pipeline(log(0, count / 2), createWriteStream("day-1.log"));
await pipeline(log(count / 2, count), createGzip(), createWriteStream("day-2.log.gz"));
```

```bash
node make-logs.mjs && node cli.mjs day-1.log day-2.log.gz
```

```text
{
  "requests": 19996,
  "bad": 4,
  "statuses": {
    "2xx": 18854,
    "4xx": 934,
    "5xx": 208
  },
  "ms": {
    "p50": 142,
    "p95": 2726,
    "p99": 2999
  },
  "clients": [
    {
      "key": "10.0.0.1",
      "atLeast": 4085,
      "atMost": 4100
    },
    {
      "key": "10.1.100.119",
      "atLeast": 2,
      "atMost": 17
    },
    {
      "key": "10.1.142.199",
      "atLeast": 2,
      "atMost": 17
    }
  ],
  "slowPaths": [
    {
      "key": "/report",
      "atLeast": 4728,
      "atMost": 4728
    }
  ]
}
```

Читаємо: `10.0.0.1` зробив не менш як `atLeast` запитів і не більш як `atMost` — чесна відповідь із відомою похибкою, хоча різних адрес було тисячі, а лічильників — тисяча. Решта двоє — випадкові: в них `atLeast` нікчемне поруч із `atMost`, тобто про них нічого певного не відомо.

Чи справді пам'ять стала? Просто подивитися на `rss` оманливо: V8 прибирає сміття ліниво, і поки пам'яті вдосталь, процес росте, навіть якщо живих даних мало. Чесна перевірка — **забрати** пам'ять: дати купі сорок мегабайтів і подивитися, чи програма впорається з журналом, удвадцятеро більшим.

`memory.mjs`

```js
import { stat } from "node:fs/promises";
import { analyze } from "./analyze.mjs";

const { size } = await stat("day-1.log");
let peak = 0;
const timer = setInterval(() => (peak = Math.max(peak, process.memoryUsage().heapUsed)), 5);
const summary = await analyze(["day-1.log", "day-2.log.gz"], { report: "r.json", errors: "e.gz" });
clearInterval(timer);
console.log(`${summary.requests} requests, first log ${Math.round(size / 1e6)} MB, heap stayed under 50 MB: ${peak < 50e6}`);
```

```text
$ node make-logs.mjs 100000 && node --max-old-space-size=40 memory.mjs
99980 requests, first log 3 MB, heap stayed under 50 MB: true
$ node make-logs.mjs 2000000 && node --max-old-space-size=40 memory.mjs
1999600 requests, first log 51 MB, heap stayed under 50 MB: true
```

Якби щось накопичувалося, другий запуск закінчився б аварією `JavaScript heap out of memory`. Обмеження купи — найпростіший тест на сталу пам'ять, і його варто мати в наборі.

## 7. Перевірити

`analyze.test.mjs`

```js
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { gunzipSync, gzipSync } from "node:zlib";
import { analyze } from "./analyze.mjs";
import { toLines } from "./lines.mjs";
import { parseLine } from "./parse.mjs";
import { Frequent, Histogram } from "./stats.mjs";

const row = (status, ms = 10, client = "a", path = "/x") => `t ${client} GET ${path} ${status} ${ms}`;
const cut = (text, size) => {
  const bytes = Buffer.from(text);
  return Array.from({ length: Math.ceil(bytes.length / size) }, (_, i) => bytes.subarray(i * size, (i + 1) * size));
};
let folder;
const at = (name) => join(folder, name);
const run = (names, options) => analyze(names.map(at), { report: at("report.json"), errors: at("errors.gz"), ...options });
beforeEach(async () => (folder = await mkdtemp(join(tmpdir(), "logs-"))));
afterEach(() => rm(folder, { recursive: true }));

test("lines do not depend on cuts", async () => {
  const text = "один\r\ntwo\n\nlast 🐈";
  for (let size = 1; size <= Buffer.byteLength(text); size++) {
    assert.deepEqual((await Array.fromAsync(toLines()(cut(text, size)))).flat(), ["один", "two", "", "last 🐈"]);
  }
});
test("a line without an end is refused", async () => {
  await assert.rejects(Array.fromAsync(toLines({ maxBytes: 20 })(cut("x".repeat(100), 10))), /longer than 20/);
});
test("parseLine", () => {
  assert.deepEqual(parseLine("t a GET /s?q=1 200 5"), { time: "t", client: "a", method: "GET", path: "/s", status: 200, ms: 5 });
  assert.equal(parseLine("garbage"), null);
});
test("a frequent key survives any number of rare ones", () => {
  const counter = new Frequent(9);
  for (let i = 0; i < 10_000; i++) counter.add(i % 4 ? `rare ${i}` : "common");
  const [first] = counter.top(1);
  assert.equal(first.key, "common");
  assert.ok(first.atLeast <= 2500 && first.atMost >= 2500);
  assert.ok(counter.size <= 9);
});
test("histogram is within ten percent", () => {
  const times = new Histogram();
  for (let ms = 1; ms <= 1000; ms++) times.add(ms);
  for (const q of [0.5, 0.95, 0.99]) assert.ok(Math.abs(times.quantile(q) - q * 1000) <= q * 100 + 1);
});
test("plain and packed files together, the last line has no end", async () => {
  await writeFile(at("1.log"), `${row(200)}\n${row(500, 2000, "b", "/slow")}`);
  await writeFile(at("2.log.gz"), gzipSync(`${row(404)}\nbroken\n`));
  const summary = (await run(["1.log", "2.log.gz"])).toJSON();
  assert.equal(summary.requests, 3);
  assert.equal(summary.bad, 1);
  assert.deepEqual(summary.statuses, { "2xx": 1, "5xx": 1, "4xx": 1 });
  assert.equal(summary.slowPaths[0].key, "/slow");
  const errors = gunzipSync(await readFile(at("errors.gz"))).toString().trim().split("\n").map(JSON.parse);
  assert.deepEqual(errors.map(({ client }) => client), ["b"]);
});
test("a cut archive leaves no output and names the file", async () => {
  const packed = gzipSync(Array.from({ length: 5000 }, (_, i) => row(200, i)).join("\n"));
  await writeFile(at("cut.log.gz"), packed.subarray(0, packed.length / 2));
  await assert.rejects(run(["cut.log.gz"]), /cut\.log\.gz: unexpected end of file/);
  assert.deepEqual(await readdir(folder), ["cut.log.gz"]);
});
test("cancelling leaves no output", async () => {
  await writeFile(at("big.log"), `${row(200)}\n`.repeat(300_000));
  const controller = new AbortController();
  await assert.rejects(run(["big.log"], { signal: controller.signal, onBytes: () => controller.abort() }), { name: "AbortError" });
  assert.deepEqual(await readdir(folder), ["big.log"]);
});
```

```bash
node --test --test-reporter=tap analyze.test.mjs | grep -E "^(ok|not ok)"
```

```text
ok 1 - lines do not depend on cuts
ok 2 - a line without an end is refused
ok 3 - parseLine
ok 4 - a frequent key survives any number of rare ones
ok 5 - histogram is within ten percent
ok 6 - plain and packed files together, the last line has no end
ok 7 - a cut archive leaves no output and names the file
ok 8 - cancelling leaves no output
```

Вісім тестів покривають чотири питання з [13-testing-and-debugging-streams.md](13-testing-and-debugging-streams.md): розрізи, межі, збій, скасування. Зверніть увагу, що двоє останніх перевіряють не лише помилку, а й **порожню теку**.

## 8. Куди далі

- **Кілька ядер.** Розпакування вже йде в групі потоків, але розбір — в одному. Файли незалежні, отже, їх можна роздати `worker_threads`, а підсумки злити: `statuses` — додати, відра гістограм — додати, `Frequent` — додати лічильники й урізати до `k`. Саме тому варто вибирати підсумки, які **вміють зливатися**.
- **Стеження.** Журнал, що росте: читати від останнього місця, пам'ятати його між запусками, помічати поворот файлу.
- **Точніша кількість різних клієнтів** — HyperLogLog: два відсотки похибки за кілька кілобайтів.

## Ключовий приклад: найчастіший клієнт

**Спосіб 1 — `Map` на всіх.** Точно. Мільйон різних адрес — близько сотні мегабайтів; сто мільйонів — не вміститься.

**Спосіб 2 — відсортувати зовні й порахувати поспіль** (`sort | uniq -c | sort -rn | head`). Точно, пам'ять стала, але кілька проходів диском.

**Спосіб 3 — Місра — Гріс.** Один прохід, стала пам'ять, відома похибка.

```js
let seed = 3;
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const keys = Array.from({ length: 200_000 }, () => (random() < 0.1 ? "big" : `small ${Math.floor(random() * 1e6)}`));

const exact = new Map();
for (const key of keys) exact.set(key, (exact.get(key) ?? 0) + 1);

const sorted = [...keys].sort();
let best = ["", 0];
for (let i = 0, start = 0; i <= sorted.length; i++) {
  if (sorted[i] === sorted[start]) continue;
  if (i - start > best[1]) best = [sorted[start], i - start];
  start = i;
}

const few = new Map();
let removed = 0;
for (const key of keys) {
  if (few.has(key)) few.set(key, few.get(key) + 1);
  else if (few.size < 50) few.set(key, 1);
  else {
    removed++;
    for (const [name, count] of few) count === 1 ? few.delete(name) : few.set(name, count - 1);
  }
}
const [name, count] = [...few].sort((a, b) => b[1] - a[1])[0];
console.log("exact:      ", exact.get("big"), "with", exact.size > 100_000 ? "over 100000" : exact.size, "counters");
console.log("sorted:     ", best);
console.log("misra-gries:", name, `between ${count} and ${count + removed}`, "with 50 counters");
```

```text
exact:       19947 with over 100000 counters
sorted:      [ 'big', 19947 ]
misra-gries: big between 16346 and 19947 with 50 counters
```

**Урок:** «потоком» — це не лише про читання. Підсумок теж мусить бути потоковим: сталий за пам'яттю й оновлюваний по одному. Часто ціна цього — відома, обмежена неточність.

## Кілька способів зрозуміти

- **Перепис на ходу.** Повз вас ідуть люди. Записати кожного — потрібна книга. Сказати, хто траплявся найчастіше, — досить аркуша, якщо розумно викреслювати.
- **Цибулина.** Усередині — чисті функції, навколо — генератори, зовні — файли й командний рядок. Що ближче до центру, то легше перевіряти.

## Передбачте

1. Прибрати `|| (a[0] < b[0] ? -1 : 1)` у `top`.

*Міркування:* однакові лічильники вийдуть у порядку вставляння: результат залежатиме від порядку файлів.

2. Два файли склеїти `cat` і подати одним, перший без `\n` наприкінці.

*Міркування:* останній рядок першого злипнеться з першим рядком другого: два записи стануть одним зіпсованим.

3. `highWaterMark` 256 КіБ замість 64.

*Міркування:* пачки рядків учетверо більші, асинхронних кроків учетверо менше. Для одного читача — виправдано.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `Map` без межі в підсумку | пам'ять росте | `Frequent`, відра |
| Один розбирач на всі файли | злиплі рядки | новий стан на файл |
| Поступ за розпакованими байтами | 800 % | рахувати до `gunzip` |
| Видати `atLeast` за точне | хибний висновок | показувати межі |

## Шпаргалка

- Чисті функції + генератори + тонка оболонка.
- Між ланками — пачки.
- Підсумок: стала пам'ять і вміння зливатися.
- Вихід: чернетка → `rename`; збій → порожньо.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чому поступ пишуть у `stderr` і лише коли це термінал?

**2.** Таблиця на 99 лічильників, мільйон запитів. Яку найбільшу похибку матиме лічильник?

**3.** Чому `parseLine` повертає `null`, а не кидає?

### Рівень 2. Розуміння

**4.** Покажіть вручну роботу алгоритму з k = 2 на `a b a c a`.

**5.** Чому гістограма з множником 1.1 має сталу **відносну** похибку?

**6.** Чому середнє погано описує час відповіді?

### Рівень 3. Застосування

**7.** Додайте `Frequent.merge` і перевірте межі після злиття.

```js
const count = (keys, k) => {
  const counts = new Map();
  let removed = 0;
  for (const key of keys) {
    if (counts.has(key)) counts.set(key, counts.get(key) + 1);
    else if (counts.size < k) counts.set(key, 1);
    else {
      removed++;
      for (const [name, value] of counts) value === 1 ? counts.delete(name) : counts.set(name, value - 1);
    }
  }
  return { counts, removed };
};
const merge = (a, b, k) => {
  const counts = new Map(a.counts);
  for (const [key, value] of b.counts) counts.set(key, (counts.get(key) ?? 0) + value);
  const extra = [...counts.values()].sort((x, y) => y - x)[k] ?? 0;
  return { counts: new Map([...counts].map(([key, value]) => [key, value - extra]).filter(([, value]) => value > 0)), removed: a.removed + b.removed + extra };
};
const stream = (from) => Array.from({ length: 3000 }, (_, i) => (i % 3 ? `${from} ${i}` : "common"));
const { counts, removed } = merge(count(stream("x"), 5), count(stream("y"), 5), 5);
const atLeast = counts.get("common");
console.log("true value inside the bounds:", atLeast <= 2000 && 2000 <= atLeast + removed, "| size:", counts.size <= 5);
```

**8.** Як зробити, щоб повторний запуск не перечитував уже оброблені файли?

**9.** Накресліть розподіл на робочі потоки.

### Відповіді

1. `stdout` може йти в файл або далі трубою; у журналі CI рядки з `\r` — сміття.

2. n / (k + 1) = 1 000 000 / 100 = 10 000. Хто зробив більше за 10 000 запитів, у таблиці є напевно.

3. Зіпсований рядок тут — очікувана річ, а не аварія. Виняток на мільйонах рядків ще й помітно дорожчий.

4. a:1 → a:1 b:1 → a:2 b:1 → прийшла `c`, місця немає: усім −1, a:1 (b зникла) → a:2. Відповідь «a, від 2 до 3»; справді — 3.

5. Межі сусідніх відер відрізняються на 10 %, хоч би на якому масштабі. Для часу це природно: різниця між 10 і 11 мс важить стільки ж, як між 1000 і 1100.

6. Один запит на 30 секунд серед сотні по 10 мс дає середнє 307 мс — такого не бачив ніхто. Перцентиль каже, що відчула певна частка людей.

7. `true value inside the bounds: true | size: true` — після додавання зайві лічильники зрізають, віднявши (k+1)-й за величиною від усіх; похибки додаються.

8. Зберігати підсумок кожного файлу окремо (ключ — ім'я, розмір, час зміни або геш) і зливати готові. Знову допомагає те, що підсумки зливаються.

9. Головний тримає чергу шляхів; кожен робочий бере шлях, виконує `readRecords` і повертає підсумок **одним** повідомленням. Записи між потоками не передають: копіювання з'їло б виграш. Помилки пише кожен у свій файл-чернетку; gzip-файли можна потім просто склеїти один за одним — формат це дозволяє.
