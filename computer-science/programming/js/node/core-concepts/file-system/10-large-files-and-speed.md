# Великі файли й швидкість: що насправді повільне

Програма читає десять тисяч малих файлів за дві секунди, а один великий того самого обсягу — за двадцять мілісекунд. Потік із шматками по 64 КіБ програє `readFile`, хоч «потоки швидші». Файл на терабайт займає чотири кілобайти. Швидкість файлів складається не з байтів, а з **кількості подорожей** — і це можна порахувати наперед.

Пов'язані нотатки: [01-files-and-the-kernel.md](01-files-and-the-kernel.md), [03-file-descriptors.md](03-file-descriptors.md), [11-stream-performance.md](../streams/11-stream-performance.md), [[12 Ієрархія кешів]], [[Файлова система Node.js — зміст]].

---

## 1. Ціна однієї дії

$$t=\text{кількість дій}\times\text{накладні}+\frac{\text{байти}}{\text{швидкість}}$$

Для файлу з кеша ядра накладні — мікросекунди на виклик і десятки мікросекунд на подорож у запас потоків і назад. Байти — гігабайти за секунду. Тому для малих файлів перший доданок — усе, для великих — нічого.

```js
import { writeFileSync, readFileSync, mkdirSync } from "node:fs";

mkdirSync("many");
const count = 3000;
for (let i = 0; i < count; i++) writeFileSync(`many/${i}`, Buffer.alloc(1000, 65));
writeFileSync("one", Buffer.alloc(count * 1000, 65));
const time = (work) => {
  const start = performance.now();
  work();
  return performance.now() - start;
};
const many = Math.min(...[1, 2, 3].map(() => time(() => {
  for (let i = 0; i < count; i++) readFileSync(`many/${i}`);
})));
const one = Math.min(...[1, 2, 3].map(() => time(() => readFileSync("one"))));
console.log("same bytes, many small files are more than 20 times slower:", many > one * 20);
```

```text
same bytes, many small files are more than 20 times slower: true
```

Звідси практика: збирачі склеюють модулі, бази тримають усе в одному файлі, ігри пакують ресурси в архів.

## 2. Розмір шматка

```js
import { openSync, readSync, closeSync, writeFileSync } from "node:fs";

writeFileSync("big", Buffer.alloc(64 * 2 ** 20, 65));
const read = (size) => {
  const buffer = Buffer.allocUnsafe(size);
  const fd = openSync("big");
  const start = performance.now();
  let calls = 1;
  while (readSync(fd, buffer) > 0) calls++;
  closeSync(fd);
  return { ms: performance.now() - start, calls };
};
read(65536);
const [tiny, normal, huge] = [512, 65536, 2 ** 20].map(read);
console.log("calls:", tiny.calls, normal.calls, huge.calls);
console.log("512 B is more than 5 times slower than 64 KB:", tiny.ms > normal.ms * 5, "| 1 MB is more than 5 times faster than 64 KB:", normal.ms > huge.ms * 5);
```

```text
calls: 131073 1025 65
512 B is more than 5 times slower than 64 KB: true | 1 MB is more than 5 times faster than 64 KB: false
```

Після десятків кілобайтів виграш згасає: накладні вже мізерні проти копіювання. А потік `createReadStream` додає до кожного шматка ще подорож через цикл подій. Тож для **швидкості** одного файлу шматок збільшують до 256 КБ–1 МБ (`highWaterMark`).

## 3. Потік — не про швидкість, а про пам'ять

`measure.mjs`

```js
import { createReadStream } from "node:fs";
import { readFile } from "node:fs/promises";

let bytes = 0;
if (process.argv[2] === "stream") for await (const chunk of createReadStream("big")) bytes += chunk.length;
else bytes = (await readFile("big")).length;
console.log(bytes, process.resourceUsage().maxRSS > 250_000 ? "needs more than 250 MB" : "stays under 250 MB");
```

```js
import { writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

writeFileSync("big", Buffer.alloc(400_000_000, 65));
for (const mode of ["whole", "stream"]) console.log(mode.padEnd(6), execFileSync(process.execPath, ["measure.mjs", mode]).toString().trim());
```

```text
whole  400000000 needs more than 250 MB
stream 400000000 stays under 250 MB
```

Один користувач — байдуже. Сто одночасних завантажень по 400 МБ — сорок гігабайтів проти кількох десятків мегабайтів.

## 4. Паралельність: до чотирьох і далі

Тисяча `readFile` разом — чотири потоки працюють, решта чекає. Але дескриптори й пам'ять беруть **усі**. Тому обмежують:

`pool.mjs`

```js
export const mapLimit = async (items, limit, work) => {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await work(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
};
```

```js
import { mkdir, writeFile, open } from "node:fs/promises";
import { mapLimit } from "./pool.mjs";

await mkdir("many");
const names = Array.from({ length: 400 }, (_, i) => `many/${i}`);
await mapLimit(names, 16, (name) => writeFile(name, name));
const run = async (limit) => {
  let [now, most] = [0, 0];
  const texts = await mapLimit(names, limit, async (name) => {
    await using file = await open(name);
    most = Math.max(most, ++now);
    const text = await file.readFile("utf8");
    now--;
    return text;
  });
  return { limit, mostOpen: most, correct: texts.every((text, i) => text === names[i]) };
};
console.log(await run(8), (await run(400)).mostOpen > 100);
```

```text
{ limit: 8, mostOpen: 8, correct: true } true
```

Оптимум шукають вимірюванням: для локального SSD 8–32, для мережевого диска більше, для HDD — **один**, бо голівка скаче.

Якщо робота — самі файли, інколи найшвидше взагалі без `await`: синхронні читання у воркері не платять за подорожі.

## 5. Не читати зайвого: покажчик

Дістати рядок №700 000 із журналу, не читаючи попередніх, неможливо — **якщо** не побудувати один раз список зсувів:

`lines.mjs`

```js
import { createReadStream } from "node:fs";
import { open } from "node:fs/promises";

export const buildIndex = async (path, every = 1000) => {
  const offsets = [0];
  let [lines, base] = [0, 0];
  for await (const chunk of createReadStream(path, { highWaterMark: 2 ** 20 })) {
    for (let at = chunk.indexOf(10); at !== -1; at = chunk.indexOf(10, at + 1)) if (++lines % every === 0) offsets.push(base + at + 1);
    base += chunk.length;
  }
  return { path, every, offsets, size: base };
};
export const readLine = async ({ path, every, offsets, size }, n) => {
  const part = Math.floor(n / every);
  if (part >= offsets.length) return null;
  const [from, to] = [offsets[part], offsets[part + 1] ?? size];
  await using file = await open(path);
  const { buffer, bytesRead } = await file.read(Buffer.allocUnsafe(to - from), 0, to - from, from);
  return { text: buffer.toString("utf8", 0, bytesRead).split("\n")[n % every], read: bytesRead };
};
```

```js
import { writeFile } from "node:fs/promises";
import { buildIndex, readLine } from "./lines.mjs";

await writeFile("log", Array.from({ length: 800_000 }, (_, i) => `подія ${i}\n`).join(""));
const index = await buildIndex("log");
console.log("file:", index.size, "| index entries:", index.offsets.length, "|", await readLine(index, 700_123));
```

```text
file: 14288890 | index entries: 801 | { text: 'подія 700123', read: 18000 }
```

Покажчик **рідкий**: зсув кожного тисячного. Вісім байтів на тисячу рядків — і читаємо двадцять кілобайтів замість п'ятнадцяти мегабайтів. Так влаштовано індекси Kafka й файли SSTable.

## 6. Впорядкувати більше, ніж пам'ять

Файл на 100 ГБ, пам'яті — 8. **Зовнішнє сортування**: нарізати на шматки, що вміщуються, впорядкувати кожен, тоді **злити**, тримаючи від кожного по одному рядку.

`sort.mjs`

```js
import { createReadStream, createWriteStream } from "node:fs";
import { writeFile, mkdtemp, rm } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import path from "node:path";

async function* lines(file) {
  let rest = "";
  for await (const chunk of createReadStream(file, "utf8")) {
    const parts = (rest + chunk).split("\n");
    rest = parts.pop();
    yield* parts;
  }
  if (rest) yield rest;
}
const byBytes = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

async function* merge(files, compare) {
  const heads = [];
  for (const source of files.map(lines)) {
    const { value, done } = await source.next();
    if (!done) heads.push({ value, source });
  }
  while (heads.length) {
    let least = 0;
    for (let i = 1; i < heads.length; i++) if (compare(heads[i].value, heads[least].value) < 0) least = i;
    yield `${heads[least].value}\n`;
    const { value, done } = await heads[least].source.next();
    if (done) heads.splice(least, 1);
    else heads[least].value = value;
  }
}
export const sortFile = async (from, to, { maxLines = 1000, compare = byBytes } = {}) => {
  const folder = await mkdtemp(path.join(path.dirname(path.resolve(to)), ".sort-"));
  try {
    const parts = [];
    let held = [];
    const flush = async () => {
      if (!held.length) return;
      const part = path.join(folder, String(parts.length));
      await writeFile(part, held.sort(compare).join("\n") + "\n");
      parts.push(part);
      held = [];
    };
    for await (const line of lines(from)) {
      held.push(line);
      if (held.length >= maxLines) await flush();
    }
    await flush();
    await pipeline(merge(parts, compare), createWriteStream(to));
    return parts.length;
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
};
```

```js
import { writeFile, readFile, readdir } from "node:fs/promises";
import { sortFile } from "./sort.mjs";

let seed = 7;
const rows = Array.from({ length: 20000 }, () => String((seed = (seed * 48271) % 2147483647)).padStart(10, "0"));
await writeFile("in", rows.join("\n") + "\n");
console.log("parts:", await sortFile("in", "out", { maxLines: 1500 }));
console.log("sorted:", (await readFile("out", "utf8")) === rows.toSorted().join("\n") + "\n", "| leftovers:", (await readdir(".")).filter((name) => name.startsWith(".sort")).length);
```

```text
parts: 14
sorted: true | leftovers: 0
```

Рядки читає власний генератор, а не `readline`: той починає читати відразу після створення, і поки злиття дійде до десятої частини, вона вже закінчиться — `ERR_USE_AFTER_CLOSE`. Генератор не робить нічого, доки його не попросять.

У пам'яті — 1500 рядків і по одному (плюс буфери читання) від кожної частини. Коли частин тисячі, найменший шукають купою ([[Структури даних — зміст]]) або зливають у кілька заходів: відкритих файлів теж обмежено.

## 7. Копія, якої не було

- **`copyFile`** віддає роботу ядру: байти не потрапляють у Node.
- **Клон** — нова назва для тих самих блоків, доки хтось не змінить свою копію. Це вміють APFS, Btrfs, XFS. `COPYFILE_FICLONE` просить клон, а як не вийде — мовчки копіює звичайно; `COPYFILE_FICLONE_FORCE` у такому разі падає. На macOS Node 24 саме так і робить: `FORCE` дає `ENOSYS`, а без нього йде справжнє копіювання. Там клонує команда `cp -c`.
- **Розріджений файл**: місце, куди ніхто не писав, не займає блоків:

```js
import { openSync, writeSync, fstatSync, closeSync, constants, copyFileSync, writeFileSync } from "node:fs";

const fd = openSync("sparse", "w");
writeSync(fd, "end", 10_000_000_000);
const { size, blocks } = fstatSync(fd);
closeSync(fd);
console.log("size:", size, "| on disk less than 1 MB:", blocks * 512 < 1_000_000);
writeFileSync("a", "x");
try {
  copyFileSync("a", "clone", constants.COPYFILE_FICLONE_FORCE);
  console.log("cloned");
} catch ({ code }) {
  console.log("no clone:", code);
}
```

```text
size: 10000000003 | on disk less than 1 MB: true
no clone: ENOSYS
```

Так зберігають диски віртуальних машин. Небезпека: копіювання й архів можуть чесно пройти всі десять гігабайтів нулів — довго, а подекуди й «розгорнути» їх у справжні блоки.

## 8. Вимірювати чесно

1. **Кеш ядра.** Друге читання — з пам'яті. Вирішіть, що міряєте: холодний старт чи звичайну роботу, і пишіть це поряд із числом.
2. **Розігрів V8.** Перший прохід відкидають.
3. **`write` без `fsync`** міряє пам'ять, а не диск.
4. Беруть найменше або медіану з кількох, не середнє.
5. Міряють на **своїх** розмірах: висновок для файлу на 1 ГБ не діє для мільйона по кілобайту.

## Ключовий приклад: імпорт, що триває годину

Імпорт читає CSV на 2 ГБ і для кожного з 10 млн рядків дописує в журнал `await appendFile(...)`.

**Спосіб 1 — арифметика.** 10 млн × ~100 мкс (відкрити, записати, закрити, дві подорожі) ≈ 1000 с лише на журнал. Байтів же там кілька сотень мегабайтів — секунди.

**Спосіб 2 — профіль.** Процесор майже вільний, диск теж. Програма **чекає** — ознака дрібних послідовних дій.

**Спосіб 3 — виміряти заміну.**

```js
import { appendFile, open, readFile } from "node:fs/promises";

const rows = Array.from({ length: 4000 }, (_, i) => `row ${i} imported\n`);
const time = async (work) => {
  const start = performance.now();
  await work();
  return performance.now() - start;
};
const slow = await time(async () => {
  for (const row of rows) await appendFile("slow.log", row);
});
const fast = await time(async () => {
  await using file = await open("fast.log", "a");
  for (let i = 0; i < rows.length; i += 500) await file.appendFile(rows.slice(i, i + 500).join(""));
});
console.log((await readFile("slow.log")).equals(await readFile("fast.log")), "| at least 20 times faster:", slow > fast * 20);
```

```text
true | at least 20 times faster: true
```

**Урок:** множте. Мікросекунди на десять мільйонів — це години; жоден швидкий диск не врятує від зайвих подорожей.

## Кілька способів зрозуміти

- **Крамниця за рогом.** Сто разів по яблуку чи раз — сто яблук. Дорога однакова.
- **Покажчик у книзі** не на кожне слово, а «сторінки 1, 50, 100» — далі погортати.
- **Колоди карт.** Зовнішнє сортування: п'ять упорядкованих стосів, щоразу береш найменшу з верхніх.

## Передбачте

1. Збільшили `UV_THREADPOOL_SIZE` до 128 на HDD.

*Міркування:* ймовірно, повільніше: голівка скаче між файлами.

2. `readFile` на 3 ГБ у `utf8`.

*Міркування:* помилка: рядок довший за 512 МБ неможливий. Буфером — можна.

3. Видалення файлу 10 ГБ проти 10 млн по кілобайту.

*Міркування:* мить проти хвилин: рахується кількість імен.

## Типові помилки

| Помилка | Наслідок |
|---|---|
| `await appendFile` на рядок | години |
| «потік завжди швидший» | для малого — повільніше |
| `Promise.all` на всі файли | `EMFILE`, пам'ять |
| міряти теплий кеш, обіцяти холодний | несподіванка у продакшні |

## Шпаргалка

- Рахуйте дії, тоді байти.
- Пам'ять — потік; швидкість — більший шматок.
- 8–32 водночас.
- Часто шукаєте — покажчик; не влазить — зовнішнє сортування.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Скільки викликів `read` потребує файл 1 ГБ шматками по 64 КіБ?

**2.** Навіщо обмежувати паралельність, якщо потоків однаково чотири?

**3.** Що таке розріджений файл?

### Рівень 2. Розуміння

**4.** Чому злиття шістнадцяти частин не потребує пам'яті під усі дані?

**5.** Чому рідкий покажчик майже не гірший за повний?

**6.** Чому SSD любить паралельні читання, а HDD — ні?

### Рівень 3. Застосування

**7.** Порахуйте рядки у файлі якомога швидше.

```js
import { open, writeFile } from "node:fs/promises";

const countLines = async (path) => {
  await using file = await open(path);
  const buffer = Buffer.allocUnsafe(2 ** 20);
  let [lines, last] = [0, 10];
  for (;;) {
    const { bytesRead } = await file.read(buffer, 0, buffer.length, null);
    if (!bytesRead) return lines + (last === 10 ? 0 : 1);
    const part = buffer.subarray(0, bytesRead);
    for (let at = part.indexOf(10); at !== -1; at = part.indexOf(10, at + 1)) lines++;
    last = part[bytesRead - 1];
  }
};
await writeFile("a", "one\ntwo\nthree");
await writeFile("b", "one\n");
await writeFile("c", "");
console.log(await countLines("a"), await countLines("b"), await countLines("c"));
```

**8.** Оцініть, не запускаючи: прочитати 50 000 файлів по 2 КБ, якщо один `readFile` триває ~80 мкс, а паралельно йдуть чотири.

```js
const sequential = 50_000 * 80e-6;
console.log(sequential, "s one by one,", sequential / 4, "s at best with four threads");
```

**9.** Поділіть файл на N частин, не розрізавши рядків, — для чотирьох воркерів.

```js
import { open, writeFile } from "node:fs/promises";

const splitAtLines = async (path, parts) => {
  await using file = await open(path);
  const { size } = await file.stat();
  const borders = [0];
  const buffer = Buffer.alloc(4096);
  for (let n = 1; n < parts; n++) {
    let at = Math.max(borders.at(-1), Math.floor((size * n) / parts) - 1);
    for (;;) {
      const { bytesRead } = await file.read(buffer, 0, buffer.length, at);
      const found = buffer.subarray(0, bytesRead).indexOf(10);
      if (found !== -1 || !bytesRead) {
        borders.push(bytesRead ? at + found + 1 : size);
        break;
      }
      at += bytesRead;
    }
  }
  return [...borders, size];
};
const text = Array.from({ length: 1000 }, (_, i) => `row ${i}\n`).join("");
await writeFile("f", text);
const borders = await splitAtLines("f", 4);
const pieces = borders.slice(1).map((to, i) => text.slice(borders[i], to));
console.log(borders, pieces.join("") === text, pieces.every((piece) => piece.endsWith("\n")));
```

### Відповіді

1. 2³⁰ / 2¹⁶ = 16 384 і ще один, що поверне 0.

2. Відкриті дескриптори й буфери мають усі розпочаті.

3. Файл із ділянками, під які не виділено блоків; читаються нулями.

4. Найменший серед усіх — завжди один із шістнадцяти перших, бо кожна частина впорядкована.

5. Зайве читання до тисячі рядків — кілька десятків кілобайтів, одна подорож. А покажчик у тисячу разів менший і вміщується в пам'ять.

6. SSD має багато незалежних мікросхем. HDD — одну голівку, і кожен стрибок коштує ~10 мс.

7. `3 1 0` — один буфер на весь файл і жодного рядка-об'єкта. Останній рядок без `\n` теж рахується.

8. `4 s one by one, 1 s at best with four threads` — друге — нижня межа: цикл подій теж має роботу на кожен файл.

9. `[ 0, 1978, 3946, 5922, 7890 ] true true` — стають на приблизну межу й ідуть до найближчого `\n`. Далі кожен воркер читає свій відрізок: `createReadStream(path, { start, end })`, де `end` — **включно**.
