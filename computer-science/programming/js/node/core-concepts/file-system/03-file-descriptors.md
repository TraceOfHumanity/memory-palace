# Дескриптори: читати звідки треба й закривати завжди

Сервер працював три тижні й раптом перестав приймати з'єднання: `EMFILE: too many open files`. Файли тут ні до чого — хтось відкривав і не закривав. А інша програма з файлу на 40 гігабайтів за мілісекунду дістає рядок із середини. Обидві історії — про **дескриптор**: квиток, який дає повну владу над файлом і потребує повернення.

Пов'язані нотатки: [01-files-and-the-kernel.md](01-files-and-the-kernel.md), [04-numbers-in-bytes.md](../buffers/04-numbers-in-bytes.md), [[03 Режими процесора і системні виклики]], [[Файлова система Node.js — зміст]].

---

## 1. Число і об'єкт

Дескриптор — невід'ємне ціле, номер рядка в таблиці відкритого **вашого** процесу. Перші три зайнято: 0 — вхід, 1 — вихід, 2 — помилки. Там же сокети й канали: для ядра це однаковий ресурс із **спільною** межею.

```js
import { openSync, closeSync, writeSync, writeFileSync } from "node:fs";
import { open } from "node:fs/promises";

writeFileSync("a.txt", "data");
const [one, two] = [openSync("a.txt"), openSync("a.txt")];
console.log(typeof one, one > 2, two > one);
closeSync(one);
const again = openSync("a.txt");
console.log("the number is reused:", again === one);
writeSync(1, "straight to the output\n");
const handle = await open("a.txt");
console.log(handle.constructor.name, typeof handle.fd);
await handle.close();
console.log("after close:", handle.fd);
```

```text
number true true
the number is reused: true
straight to the output
FileHandle number
after close: -1
```

Ядро видає **найменший вільний** номер. Звідси підступна вада: закрили `one`, а десь лишилося старе число — і воно вже вказує на чужий файл. `FileHandle` з `fs/promises` від цього береже: після закриття `fd` стає −1, і кожна дія дає помилку. Тому беріть його, а не числа.

## 2. Закрити за будь-яких обставин

```js
import { open, writeFile } from "node:fs/promises";

await writeFile("a.txt", "first line\nsecond\n");
const oldWay = async () => {
  const file = await open("a.txt");
  try {
    return (await file.stat()).size;
  } finally {
    await file.close();
  }
};
let kept;
const newWay = async () => {
  await using file = await open("a.txt");
  kept = file;
  throw new Error("something failed");
};
console.log(await oldWay(), await newWay().catch(({ message }) => message), "| closed:", kept.fd === -1);
```

```text
18 something failed | closed: true
```

`await using` закриває файл на виході з блоку — звичайному, через `return` чи через помилку. Прибиральник сміття теж колись закрив би покинутий `FileHandle`, але **коли** — невідомо, і Node за це попереджає. Покладатися не можна.

Що буде без закриття:

`leak.mjs`

```js
import { openSync, writeFileSync, writeSync } from "node:fs";

writeFileSync("a.txt", "");
let opened = 0;
try {
  for (;;) {
    openSync("a.txt");
    opened++;
  }
} catch ({ code }) {
  writeSync(1, `${code} after about ${Math.round(opened / 10) * 10}\n`);
}
```

```bash
ulimit -n 100; node leak.mjs
```

```text
EMFILE after about 90
```

Навіть звичайний `console.log` тут не спрацював би: щоб підготувати вихід, Node теж потребує дескрипторів. Тому рядок виведено напряму, `writeSync(1, …)`. Межу задає система (`ulimit -n`), вона спільна для файлів **і з'єднань**. Ось чому витік файлів зупиняє мережу.

## 3. Читати звідки завгодно

```js
import { open, writeFile } from "node:fs/promises";

await writeFile("letters", "ABCDEFGHIJ");
await using file = await open("letters");
const buffer = Buffer.alloc(3);
const next = async (position) => {
  const { bytesRead } = await file.read(buffer, 0, 3, position);
  return buffer.toString("latin1", 0, bytesRead) || "(end)";
};
console.log(await next(null), await next(null), "| from 7:", await next(7), "| continue:", await next(null), "| from 9:", await next(9), "| from 50:", await next(50));
```

```text
ABC DEF | from 7: HIJ | continue: GHI | from 9: J | from 50: (end)
```

Два режими:

- `position: null` — читати **далі**: відкриття має власну закладку, і вона зсувається;
- число — читати звідти, закладки **не чіпаючи**. Такі читання незалежні, їх можна пускати паралельно.

Кінець файлу — не помилка, а `bytesRead: 0`. І завжди беріть лише `bytesRead` байтів: решта буфера — старе.

На цьому стоять бази даних: файл ділять на сторінки, n-та лежить на `n * size`.

`records.mjs`

```js
import { open } from "node:fs/promises";

const SIZE = 32;
const encode = ({ id, name }) => {
  const record = Buffer.alloc(SIZE);
  record.writeUInt32BE(id, 0);
  const length = record.write(name, 5);
  if (length < Buffer.byteLength(name)) throw new RangeError(`name is too long: ${name}`);
  record.writeUInt8(length, 4);
  return record;
};
export class Records {
  #file;
  constructor(file) {
    this.#file = file;
  }
  static async open(path) {
    return new Records(await open(path, "r+").catch((error) => (error.code === "ENOENT" ? open(path, "wx+") : Promise.reject(error))));
  }
  async get(n) {
    const { bytesRead, buffer } = await this.#file.read(Buffer.alloc(SIZE), 0, SIZE, n * SIZE);
    if (bytesRead < SIZE) return null;
    return { id: buffer.readUInt32BE(0), name: buffer.toString("utf8", 5, 5 + buffer[4]) };
  }
  async set(n, value) {
    await this.#file.write(encode(value), 0, SIZE, n * SIZE);
  }
  async count() {
    return Math.floor((await this.#file.stat()).size / SIZE);
  }
  [Symbol.asyncDispose]() {
    return this.#file.close();
  }
}
```

```js
import { Records } from "./records.mjs";

await using users = await Records.open("users.db");
for (const [n, name] of ["Ann", "Богдан", "Eve"].entries()) await users.set(n, { id: 100 + n, name });
await users.set(1, { id: 101, name: "Bohdan" });
console.log(await users.count(), await users.get(1), await users.get(2), await users.get(9));
```

```text
3 { id: 101, name: 'Bohdan' } { id: 102, name: 'Eve' } null
```

Змінити запис посередині вартує 32 байти — хоч би файл мав терабайт.

## 4. Запис: що обіцяє кожен режим

```js
import { open, readFile, writeFile } from "node:fs/promises";

await writeFile("f", "0123456789");
{
  await using file = await open("f", "r+");
  await file.write("AB", 4);
  await file.write("Z", 12);
}
console.log(JSON.stringify(await readFile("f", "latin1")));
{
  await using file = await open("f", "r+");
  await file.truncate(3);
}
console.log(JSON.stringify(await readFile("f", "latin1")));
```

```text
"0123AB6789\u0000\u0000Z"
"012"
```

Писати можна й **за кінець**: проміжок стане нулями. Файлова система часто не витрачає на нього місця — це **розріджений** файл ([10-large-files-and-speed.md](10-large-files-and-speed.md)).

Вставити в середину не можна. Лише переписати поверх або обрізати кінець. «Видалити перший рядок» означає переписати весь файл.

Режим `a` на Linux позицію ігнорує й пише в кінець, а на macOS запис із явною позицією слухається її й затирає старе. Тому журнал відкривають `a` й позицій не вказують.

## 5. Багато шматків одним викликом

```js
import { open, readFile } from "node:fs/promises";

{
  await using file = await open("parts", "w");
  const { bytesWritten } = await file.writev([Buffer.from("head|"), Buffer.from("body|"), Buffer.from("tail")]);
  console.log(bytesWritten);
}
await using file = await open("parts");
const [head, rest] = [Buffer.alloc(5), Buffer.alloc(9)];
await file.readv([head, rest]);
console.log(head.toString(), rest.toString());
```

```text
14
head| body|tail
```

Заголовок і тіло записано одним викликом, не склеюючи в пам'яті.

`FileHandle` уміє й зручне: `readFile`, `writeFile`, `appendFile`, `createReadStream`, а ще — рядки:

```js
import { open, writeFile } from "node:fs/promises";

await writeFile("log", "ok\nFAIL one\nok\nFAIL two\n");
await using file = await open("log");
let n = 0;
for await (const line of file.readLines()) {
  n++;
  if (line.startsWith("FAIL")) console.log(n, line);
}
```

```text
2 FAIL one
4 FAIL two
```

Обережно: `handle.writeFile` пише з **поточного** місця й не обрізає решти. Це не заміна звичайного `writeFile`.

## 6. Відкритий файл захищає від підміни

Перевірка за **іменем** і дія за іменем — дві окремі подорожі каталогами. Між ними ім'я може вказати на інше (TOCTOU — «час перевірки, час дії»):

```js
import { open, stat, writeFile, rename, readFile } from "node:fs/promises";

await writeFile("upload", "safe");
await writeFile("other", "x".repeat(1000));
const swap = () => rename("other", "upload");

const { size } = await stat("upload");
await swap();
console.log("checked", size, "but read", (await readFile("upload")).length);

await writeFile("other", "y".repeat(5));
await using file = await open("upload");
const before = (await file.stat()).size;
await swap();
console.log("checked", before, "and read", (await file.readFile()).length);
```

```text
checked 4 but read 1000
checked 1000 and read 1000
```

Правило: **спершу відкрий, потім питай у відкритого**.

## Ключовий приклад: `EMFILE` через три тижні

**Спосіб 1 — подивитися, що відкрито.** `lsof -p PID` (або `ls /proc/PID/fd` на Linux): тисячі рядків з однаковим шляхом `cache/…json` — ось хто.

**Спосіб 2 — зіставити з часом.** Кількість росте рівно — на кожен запит певного виду. Не сплеск, а витік.

**Спосіб 3 — прочитати код із запитанням «а якщо тут помилка?».**

```js
import { open, writeFile } from "node:fs/promises";

await writeFile("bad.json", "{");
const handles = [];
const careless = async () => {
  const file = await open("bad.json");
  handles.push(file);
  const data = JSON.parse(await file.readFile("utf8"));
  await file.close();
  return data;
};
const careful = async () => {
  await using file = await open("bad.json");
  handles.push(file);
  return JSON.parse(await file.readFile("utf8"));
};
await careless().catch(() => {});
await careful().catch(() => {});
console.log("still open:", handles.map(({ fd }) => fd !== -1));
await handles[0].close();
```

```text
still open: [ true, false ]
```

`JSON.parse` кинув, `close` не виконався. На добрих даних вада невидима; зіпсований файл на диску проявляв її потроху.

**Урок:** ресурс закривають не «наприкінці», а **за будь-якого виходу**. `await using` робить це без пам'яті програміста.

## Кілька способів зрозуміти

- **Закладка в книзі.** Двоє читають одну книжку, кожен зі своєю. «Сторінка 50» — без закладки.
- **Номерок гардероба.** Загублені номерки колись скінчаться, і роздягнутися не зможе ніхто.
- **Касета й платівка.** Потік — касета: лише далі. Позиція — голка, яку ставлять будь-де.

## Передбачте

1. Два паралельні `file.read(..., null)` на одному файлі.

*Міркування:* закладка спільна, порядок не гарантовано. Паралельно — лише з явною позицією.

2. `await using` у циклі: коли закриється файл?

*Міркування:* наприкінці **кожного** оберту: блок — тіло циклу.

3. Файл відкрито для читання, інший процес дописав. Чи побачимо?

*Міркування:* так: `read` звертається до теперішнього вмісту. Так працює `tail -f`.

## Типові помилки

| Помилка | Наслідок |
|---|---|
| `close` після дії, що кидає | витік |
| увесь буфер замість `bytesRead` | хвіст старих даних |
| `stat(path)`, тоді `readFile(path)` | підміна посередині |
| зберігати число `fd` після закриття | чужий файл |
| «вставити рядок» у середину | затерто наступний |

## Шпаргалка

- `await using file = await open(path, flag)`.
- `read(buffer, offset, length, position)` → `bytesRead`.
- `null` — далі; число — звідти, паралельно можна.
- Межа `ulimit -n` спільна з мережею.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що означають дескриптори 0, 1, 2?

**2.** Запис по 64 байти. Де починається запис №1000 (від нуля)?

**3.** Як дізнатися, що файл скінчився?

### Рівень 2. Розуміння

**4.** Чому витік файлів зупиняє вхідні з'єднання?

**5.** Чому `FileHandle` безпечніший за число?

**6.** Чому не можна видалити перші 100 байтів файлу на місці?

### Рівень 3. Застосування

**7.** Прочитайте останні N рядків великого файлу, не читаючи його всього.

```js
import { open, writeFile } from "node:fs/promises";

const tail = async (path, count, step = 4096) => {
  await using file = await open(path);
  let { size: at } = await file.stat();
  let [parts, lines, read] = [[], 0, 0];
  while (at > 0 && lines <= count) {
    const size = Math.min(step, at);
    at -= size;
    const { buffer, bytesRead } = await file.read(Buffer.alloc(size), 0, size, at);
    read += bytesRead;
    parts.unshift(buffer);
    for (const byte of buffer) if (byte === 10) lines++;
  }
  const text = Buffer.concat(parts).toString();
  return { lines: text.replace(/\n$/, "").split("\n").slice(-count), read };
};
await writeFile("big.log", Array.from({ length: 100000 }, (_, i) => `рядок ${i}\n`).join(""));
console.log(await tail("big.log", 3));
```

**8.** Порівняйте два файли, не тримаючи їх у пам'яті.

```js
import { open, writeFile } from "node:fs/promises";

const same = async (a, b, size = 65536) => {
  await using one = await open(a);
  await using two = await open(b);
  if ((await one.stat()).size !== (await two.stat()).size) return false;
  const [x, y] = [Buffer.allocUnsafe(size), Buffer.allocUnsafe(size)];
  for (let at = 0; ; at += size) {
    const [p, q] = await Promise.all([one.read(x, 0, size, at), two.read(y, 0, size, at)]);
    if (p.bytesRead !== q.bytesRead || !x.subarray(0, p.bytesRead).equals(y.subarray(0, q.bytesRead))) return false;
    if (p.bytesRead < size) return true;
  }
};
const data = Buffer.alloc(200000, 5);
await writeFile("a", data);
await writeFile("b", data);
data[199999] = 6;
await writeFile("c", data);
console.log(await same("a", "b"), await same("a", "c"));
```

**9.** Скопіюйте файл чотирма паралельними частинами.

```js
import { open, writeFile, readFile } from "node:fs/promises";

const copy = async (from, to, workers = 4) => {
  await using source = await open(from);
  await using target = await open(to, "w");
  const { size } = await source.stat();
  const step = Math.ceil(size / workers) || 1;
  await Promise.all(Array.from({ length: workers }, async (_, n) => {
    const length = Math.min(step, size - n * step);
    if (length <= 0) return;
    const { buffer, bytesRead } = await source.read(Buffer.allocUnsafe(length), 0, length, n * step);
    await target.write(buffer, 0, bytesRead, n * step);
  }));
};
const data = crypto.getRandomValues(Buffer.alloc(60000));
await writeFile("in", data);
await copy("in", "out");
console.log((await readFile("out")).equals(data));
```

### Відповіді

1. Стандартний вхід, вихід, вихід помилок.

2. 64 000.

3. `bytesRead === 0`.

4. Сокет теж дескриптор, а таблиця спільна. `accept` не має куди покласти нового.

5. Після закриття він знає, що закритий. Число могло вже дістатися іншому файлові.

6. Файлова система адресує блоками від початку; зсунути зміст — переписати все. Тому журнали не «обрізають спереду», а заводять нові.

7. `{ lines: [ 'рядок 99997', 'рядок 99998', 'рядок 99999' ], read: 4096 }` — прочитано 4 КіБ із майже двох мегабайтів. Декодують лише склеєне: межа шматка могла розрізати літеру. Перший зайвий рядок (можливо, з обрубком) відкидає `slice`.

8. `true false` — різний розмір відсіює більшість пар без жодного читання. Спрощення: коротке читання посеред файлу тут вважається кінцем, для звичайних файлів на диску так і є.

9. `true` — позиції не перетинаються, тож порядок не важить. Насправді для копії є `copyFile`, який часто взагалі не читає даних.
