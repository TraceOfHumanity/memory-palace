# Прочитати й записати файл цілком

Дев'ять із десяти звернень до файлів — «прочитай налаштування», «збережи результат», «допиши рядок». Здавалося б, три функції. Але саме тут гублять дані: `writeFile` на мить робить файл **порожнім**, два одночасні збереження стирають одне одного, а прапорець в одну літеру вирішує, чи вціліє старий вміст.

Пов'язані нотатки: [01-files-and-the-kernel.md](01-files-and-the-kernel.md), [03-text-encodings.md](../buffers/03-text-encodings.md), [08-safe-writes.md](08-safe-writes.md), [[Файлова система Node.js — зміст]].

---

## 1. Прочитати

```js
import { readFile, writeFile } from "node:fs/promises";

await writeFile("a.txt", "кіт\n");
console.log(await readFile("a.txt"));
console.log(JSON.stringify(await readFile("a.txt", "utf8")));
console.log(await readFile("nope.txt", "utf8").catch(({ code, syscall, path }) => ({ code, syscall, path })));
```

```text
<Buffer d0 ba d1 96 d1 82 0a>
"кіт\n"
{ code: 'ENOENT', syscall: 'open', path: 'nope.txt' }
```

Без кодування — `Buffer`, з кодуванням — рядок. Рядок беруть, лише коли вміст — текст.

Кінець рядка `\n` — частина вмісту. `"42\n" === "42"` — ні, тож числа й ключі з файлів чистять `.trim()`.

## 2. Записати: чотири літери, що вирішують усе

```js
import { writeFile, appendFile, readFile } from "node:fs/promises";

const show = async (title) => console.log(title.padEnd(12), JSON.stringify(await readFile("f.txt", "utf8")));
await writeFile("f.txt", "long old content");
await writeFile("f.txt", "new");
await show("writeFile");
await appendFile("f.txt", "+more");
await show("appendFile");
await writeFile("f.txt", "XY", { flag: "r+" });
await show("flag r+");
console.log(await writeFile("f.txt", "!", { flag: "wx" }).catch(({ code }) => code));
console.log(await writeFile("absent.txt", "!", { flag: "r+" }).catch(({ code }) => code));
```

```text
writeFile    "new"
appendFile   "new+more"
flag r+      "XYw+more"
EEXIST
ENOENT
```

| Прапорець | Є файл | Немає файлу | Для чого |
|---|---|---|---|
| `w` (типовий у `writeFile`) | **стерти**, писати | створити | замінити цілком |
| `a` (`appendFile`) | писати в кінець | створити | журнал |
| `wx`, `ax` | помилка `EEXIST` | створити | «лише якщо ще нема» |
| `r+` | писати **поверх** з початку | помилка `ENOENT` | правити на місці |
| `a+`, `w+` | те саме + читання | створити | рідко |

`x` — дуже корисна літера. «Перевірити, чи є, а тоді створити» — дві дії, між якими втрутиться хтось інший. `wx` робить це **однією**, її виконує ядро.

## 3. Момент порожнечі

`writeFile` — це «відкрити й обрізати до нуля», потім «писати». Хто читає посередині, бачить порожній або половину:

```js
import { writeFile, readFile } from "node:fs/promises";

const big = JSON.stringify({ items: Array.from({ length: 200000 }, (_, i) => i) });
await writeFile("state.json", big);
const seen = { whole: 0, broken: 0 };
let writing = true;
const writer = (async () => {
  for (let i = 0; i < 40; i++) await writeFile("state.json", big);
  writing = false;
})();
while (writing) {
  const text = await readFile("state.json", "utf8");
  if (text.length === big.length) seen.whole++;
  else seen.broken++;
}
await writer;
console.log("someone saw a broken file:", seen.broken > 0);
```

```text
someone saw a broken file: true
```

Якщо впаде сама програма — половина лишиться **назавжди**. Саме так «налаштування скинулися» після збою. Ліки прості й обов'язкові для всього цінного: записати поруч і перейменувати.

```js
import { writeFile, rename, readFile } from "node:fs/promises";

const save = async (path, data) => {
  const draft = `${path}.${process.pid}.${crypto.randomUUID()}.tmp`;
  await writeFile(draft, data, { flag: "wx" });
  await rename(draft, path);
};
await save("state.json", "one");
await save("state.json", "two");
console.log(await readFile("state.json", "utf8"));
```

```text
two
```

Чому це працює й чого ще бракує — [08-safe-writes.md](08-safe-writes.md).

## 4. JSON: прочитати надійно

`json.mjs`

```js
import { readFile } from "node:fs/promises";

export const readJson = async (path, fallback) => {
  let text;
  try {
    text = await readFile(path, "utf8");
  } catch (error) {
    if (error.code === "ENOENT" && fallback !== undefined) return fallback;
    throw error;
  }
  try {
    return JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch (cause) {
    throw new SyntaxError(`${path} is not valid JSON (${text.length} characters)`, { cause });
  }
};
```

```js
import { writeFile } from "node:fs/promises";
import { readJson } from "./json.mjs";

await writeFile("good.json", '\uFEFF{"port":80}');
await writeFile("bad.json", '{"port":');
console.log(await readJson("good.json"), await readJson("none.json", {}));
for (const path of ["bad.json", "none.json"]) console.log(await readJson(path).catch(({ name, message, cause }) => `${name}: ${message.slice(0, 50)} / ${cause?.message ?? "-"}`));
```

```text
{ port: 80 } {}
SyntaxError: bad.json is not valid JSON (8 characters) / Unexpected end of JSON input
Error: ENOENT: no such file or directory, open 'none.json / -
```

Тут свідомо розрізнено: «файлу немає» — буває, є типове значення; «файл зіпсовано» — **помилка**. Хто ловить усе одним `catch { return {} }`, той після збою мовчки почне з порожнього — і за мить збереже порожнє поверх справжнього.

## 5. Дописувати

```js
import { appendFile, readFile } from "node:fs/promises";

await Promise.all(Array.from({ length: 200 }, (_, i) => appendFile("log.txt", `${JSON.stringify({ event: i })}\n`)));
const lines = (await readFile("log.txt", "utf8")).trimEnd().split("\n").map((line) => JSON.parse(line).event);
console.log(lines.length, "lines, in order:", lines.every((event, i) => event === i), "| all present:", new Set(lines).size);
```

```text
200 lines, in order: false | all present: 200
```

Жоден запис не загубився: режим `a` щоразу ставить у **теперішній** кінець, це робить ядро. Та **порядок** не гарантовано: чотири потоки змагаються. Кому потрібен порядок — пише по одному або тримає один відкритий файл чи потік ([03-writable-streams.md](../streams/03-writable-streams.md)).

Відкривати файл на кожен рядок — дорого: три виклики замість одного.

## 6. Прочитав — змінив — записав

Найчастіша втрата даних у маленьких серверах:

```js
import { readFile, writeFile } from "node:fs/promises";

await writeFile("visits.txt", "0");
const visit = async () => {
  const count = Number(await readFile("visits.txt", "utf8"));
  await writeFile("visits.txt", String(count + 1));
};
await Promise.all(Array.from({ length: 50 }, visit));
console.log("lost updates:", Number(await readFile("visits.txt", "utf8")) < 50);

let last = Promise.resolve();
const inTurn = (work) => (last = last.then(work, work));
await writeFile("visits.txt", "0");
await Promise.all(Array.from({ length: 50 }, () => inTurn(visit)));
console.log("in turn:", await readFile("visits.txt", "utf8"));
```

```text
lost updates: true
in turn: 50
```

Двоє прочитали 5, обидва записали 6. Асинхронність не захищає: між `await` устигає інший запит. Черга з одного рядка лікує це **в межах процесу**. Кілька процесів — уже замок або база ([08-safe-writes.md](08-safe-writes.md)).

## 7. Коли «цілком» — погано

`readFile` тримає весь файл у пам'яті, та ще й рядок — окремо. Грубе правило:

| Розмір | Як |
|---|---|
| до кількох мегабайтів | `readFile` |
| сотні мегабайтів, невідомий, чужий | потік |
| потрібен шматок | дескриптор і позиція |

Чужий файл невідомого розміру перевіряють **до** читання:

```js
import { open, writeFile } from "node:fs/promises";

const readLimited = async (path, limit) => {
  await using file = await open(path);
  const { size } = await file.stat();
  if (size > limit) throw new RangeError(`${path}: ${size} bytes, the limit is ${limit}`);
  return file.readFile("utf8");
};
await writeFile("upload", "x".repeat(5000));
console.log((await readLimited("upload", 10000)).length, await readLimited("upload", 1000).catch(({ message }) => message));
```

```text
5000 upload: 5000 bytes, the limit is 1000
```

Розмір питають у **відкритого** файлу, а не за іменем: інакше його могли підмінити між питанням і читанням.

Читання можна й скасувати: `readFile(path, { signal })`.

## Ключовий приклад: налаштування скидаються раз на місяць

Програма зберігає `settings.json` при кожній зміні. Зрідка після перезапуску — типові значення.

**Спосіб 1 — запитати, коли файл неповний.** Між обрізанням і кінцем запису. Вимкнули саме тоді — лишився порожній.

**Спосіб 2 — прочитати обробку помилок.** `catch { return defaults }` ховає порожній файл, а найближче збереження закріплює втрату.

**Спосіб 3 — відтворити, убивши процес.**

`careless.mjs`

```js
import { openSync, writeSync } from "node:fs";

const fd = openSync("settings.json", "w");
writeSync(fd, '{"theme":"da');
process.kill(process.pid, "SIGKILL");
```

```js
import { spawnSync } from "node:child_process";
import { writeFileSync, readFileSync } from "node:fs";

writeFileSync("settings.json", '{"theme":"dark","size":14}');
const { signal } = spawnSync(process.execPath, ["careless.mjs"]);
console.log(signal, readFileSync("settings.json", "utf8"));
```

```text
SIGKILL {"theme":"da
```

Дві вади разом дали третю. Потрібні обидві зміни: запис через чернетку **і** гучна помилка на зіпсованому файлі.

**Урок:** заміна вмісту — не одна дія. Думайте, що побачить той, хто прийде посередині.

## Кілька способів зрозуміти

- **Дошка в класі.** `writeFile` спершу витирає, тоді пише. Хто глянув між ними, бачить порожньо.
- **Книга скарг** — `a`: пишуть завжди після останнього запису, хоч скільки людей у черзі.
- **Двоє редагують роздруківку.** Обидва взяли копію, обидва здали свою. Лишиться остання.

## Передбачте

1. `writeFile("a", 42)`.

*Міркування:* `ERR_INVALID_ARG_TYPE`: число не є байтами. `String(42)`.

2. `writeFile("no/such/dir/a.txt", "x")`.

*Міркування:* `ENOENT` — немає каталогу. Файл він створить, каталоги — ні.

3. `writeFile("f", "XY", { flag: "r+" })` на файлі `abcdef`.

*Міркування:* `XYcdef`: пише поверх, не обрізає.

## Типові помилки

| Помилка | Наслідок |
|---|---|
| `if (!exists) writeFile` | двоє створили, один затер |
| `catch { return {} }` | зіпсований файл стає порожнім |
| паралельні «прочитав-змінив-записав» | утрачені зміни |
| паралельний `appendFile` і надія на порядок | рядки переплутано |
| `+ "\n"` забуто | усі записи в одному рядку |

## Шпаргалка

- `w` стирає · `a` в кінець · `r+` поверх · `x` лише новий.
- Цінне — чернетка + `rename`.
- Немає ≠ зіпсований.
- Зміни одного файлу — по черзі.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чим записати, щоб наявний файл точно не затерти?

**2.** Що повертає `readFile("photo.jpg")`?

**3.** Чому `"5\n" * 1` працює, а `"yes\n" === "yes"` — ні?

### Рівень 2. Розуміння

**4.** Чому в досліді з `appendFile` порядок порушено, хоч викликали по черзі?

**5.** Чи допоможе `inTurn`, якщо сервер працює у чотирьох процесах?

**6.** Чому чернетку кладуть у ту саму теку, а не в `/tmp`?

### Рівень 3. Застосування

**7.** Зробіть `once(name)`: виконує роботу лише той, хто перший створив мітку.

```js
import { writeFile } from "node:fs/promises";

const first = (name) => writeFile(name, String(process.pid), { flag: "wx" }).then(() => true, (error) => {
  if (error.code === "EEXIST") return false;
  throw error;
});
console.log(await Promise.all([1, 2, 3, 4].map(() => first("migrated"))).then((list) => list.filter(Boolean).length));
```

**8.** Зробіть чергу збережень, що пропускає проміжні версії.

```js
import { writeFile, readFile } from "node:fs/promises";

const createSaver = (path) => {
  let [next, running, writes] = [undefined, null, 0];
  const loop = async () => {
    while (next !== undefined) {
      const text = next;
      next = undefined;
      writes++;
      await writeFile(path, text);
    }
    running = null;
  };
  return { save: (text) => ((next = text), (running ??= loop())), writes: () => writes };
};
const saver = createSaver("doc.txt");
await Promise.all(Array.from({ length: 100 }, (_, i) => saver.save(`version ${i}`)));
console.log(await readFile("doc.txt", "utf8"), "| writes:", saver.writes());
```

**9.** Прочитайте `.env`-подібний файл: коментарі, лапки, порожні рядки.

```js
import { writeFile, readFile } from "node:fs/promises";
import { parseEnv } from "node:util";

await writeFile("app.env", '# settings\nPORT=80\n\nNAME="My app # 1"\nEMPTY=\n');
console.log({ ...parseEnv(await readFile("app.env", "utf8")) });
```

### Відповіді

1. `{ flag: "wx" }`, і обробити `EEXIST`.

2. `Buffer`.

3. Перетворення на число ігнорує пробіли з країв, порівняння рядків — ні.

4. Кожен виклик — окремі `open`, `write`, `close` у запасі потоків; хто швидший, той і перший.

5. Ні: черга живе в пам'яті одного процесу.

6. `rename` між різними файловими системами неможливий (`EXDEV`).

7. `1` — рівно один. Рішення приймає ядро, тож це працює й між процесами.

8. `version 99 | writes: 2` — пишеться перша й остання. Для автозбереження проміжні версії нікому не потрібні.

9. `{ EMPTY: '', NAME: 'My app # 1', PORT: '80' }` — у Node розбирач уже є. Усі значення — рядки: `"80"`, не 80.
