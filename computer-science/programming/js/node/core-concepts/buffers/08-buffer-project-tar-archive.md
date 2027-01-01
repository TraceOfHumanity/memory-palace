# Проєкт: власний tar

Формат tar вигадали 1979 року для магнітних стрічок, а сьогодні в ньому приходить кожен пакет npm і кожен шар образу Docker. Він простий: можна написати за вечір. І при цьому справжній: наш архів відкриє системна команда `tar`, а ми — її. Кращої перевірки не вигадати: ви або дотрималися кожного байта, або чужа програма скаже «ні».

Пов'язані нотатки: [06-binary-formats.md](06-binary-formats.md), [03-text-encodings.md](03-text-encodings.md), [06-directories-and-trees.md](../file-system/06-directories-and-trees.md), [14-streams-project-log-analyzer.md](../streams/14-streams-project-log-analyzer.md), [[Буфери Node.js — зміст]].

---

## 1. Формат

Стрічка читається лише вперед, блоками. Звідси вся будова: архів — ряд блоків по **512 байтів**.

```text
[заголовок 512] [вміст, доповнений нулями до 512·k] [заголовок] [вміст] … [нулі 1024]
```

Заголовок (стандарт ustar):

| Зсув | Розмір | Поле |
|---|---|---|
| 0 | 100 | назва |
| 100 | 8 | права, **вісімковий текст** |
| 108, 116 | 8, 8 | власник, група |
| 124 | 12 | розмір вмісту |
| 136 | 12 | час зміни, секунди |
| 148 | 8 | контрольна сума |
| 156 | 1 | вид: `0` файл, `5` папка, `2` посилання |
| 157 | 100 | куди вказує посилання |
| 257 | 8 | `ustar\0` + `00` |
| 345 | 155 | початок назви, якщо вона довга |

Дивина: числа — **текстом** і вісімково: `00000000144` — це 100. Так архів переносили між машинами з різним порядком байтів і навіть різним розміром байта. Нам це дарує легкий дамп.

Контрольна сума — звичайна сума всіх 512 байтів, де на місці самої суми **вісім пробілів**.

## 2. Заголовок

`header.mjs`

```js
export const BLOCK = 512;
export class TarError extends Error {
  name = "TarError";
}

const octal = (buffer, value, at, size) => {
  const text = value.toString(8).padStart(size - 1, "0");
  if (text.length > size - 1) throw new TarError(`${value} does not fit into ${size} bytes`);
  buffer.write(text, at, "latin1");
};
const number = (buffer, at, size) => {
  const text = buffer.toString("latin1", at, at + size).replace(/[\0 ]+$/, "").trim();
  if (!/^[0-7]*$/.test(text)) throw new TarError(`bad number "${text}" at ${at}`);
  return text ? parseInt(text, 8) : 0;
};
const string = (buffer, at, size) => {
  const end = buffer.indexOf(0, at);
  return buffer.toString("utf8", at, end === -1 || end > at + size ? at + size : end);
};
const checksum = (buffer) => {
  let sum = 8 * 32;
  for (let i = 0; i < BLOCK; i++) if (i < 148 || i >= 156) sum += buffer[i];
  return sum;
};
const split = (name) => {
  if (Buffer.byteLength(name) <= 100) return ["", name];
  for (let at = name.indexOf("/"); at !== -1; at = name.indexOf("/", at + 1)) {
    const [prefix, rest] = [name.slice(0, at), name.slice(at + 1)];
    if (rest && Buffer.byteLength(prefix) <= 155 && Buffer.byteLength(rest) <= 100) return [prefix, rest];
  }
  throw new TarError(`name is too long: ${name.slice(0, 40)}…`);
};

export const writeHeader = ({ name, size = 0, mode = 0o644, mtime = new Date(0), type = "0", link = "" }) => {
  const block = Buffer.alloc(BLOCK);
  const [prefix, rest] = split(name);
  if (Buffer.byteLength(link) > 100) throw new TarError("link target is too long");
  block.write(rest, 0);
  octal(block, mode, 100, 8);
  octal(block, 0, 108, 8);
  octal(block, 0, 116, 8);
  octal(block, size, 124, 12);
  octal(block, Math.floor(mtime.getTime() / 1000), 136, 12);
  block.write(type, 156);
  block.write(link, 157);
  block.write("ustar\0" + "00", 257, "latin1");
  block.write(prefix, 345);
  block.write(`${checksum(block).toString(8).padStart(6, "0")}\0 `, 148, "latin1");
  return block;
};
export const readHeader = (block) => {
  if (block.every((byte) => byte === 0)) return null;
  if (number(block, 148, 8) !== checksum(block)) throw new TarError("wrong checksum: damaged or not a tar");
  const prefix = block.toString("latin1", 257, 262) === "ustar" ? string(block, 345, 155) : "";
  return {
    name: (prefix ? `${prefix}/` : "") + string(block, 0, 100),
    mode: number(block, 100, 8) & 0o777,
    size: number(block, 124, 12),
    mtime: new Date(number(block, 136, 12) * 1000),
    type: string(block, 156, 1) || "0",
    link: string(block, 157, 100),
  };
};
```

На що зважити:

- довжини назв — **у байтах**: сто українських літер у поле не влізуть;
- довгу назву ділять за `/` на дві частини, і читач складає їх знову;
- `octal` **кидає помилку**, якщо число не влізло. Обрізати мовчки — зіпсувати архів;
- сума рахується першою серед перевірок: якщо вона не збіглася, іншим полям вірити нема чого.

## 3. Запакувати

`pack.mjs`

```js
import { BLOCK, writeHeader } from "./header.mjs";

export function* pack(entries) {
  for (const { data = Buffer.alloc(0), ...entry } of entries) {
    const body = Buffer.from(data);
    yield writeHeader({ ...entry, size: body.length });
    yield body;
    const tail = body.length % BLOCK;
    if (tail) yield Buffer.alloc(BLOCK - tail);
  }
  yield Buffer.alloc(BLOCK * 2);
}
```

```js
import { writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { pack } from "./pack.mjs";

const long = `${"deep/".repeat(25)}file.txt`;
const entries = [
  { name: "docs/", type: "5", mode: 0o755 },
  { name: "docs/hello.txt", data: "hello, tar\n", mtime: new Date("2027-01-01T12:00:00Z") },
  { name: "docs/привіт.txt", data: "кирилиця\n" },
  { name: "empty", data: "" },
  { name: long, data: "x".repeat(1000) },
];
writeFileSync("mine.tar", Buffer.concat([...pack(entries)]));
console.log(execFileSync("tar", ["-tf", "mine.tar"]).toString().trim());
console.log(execFileSync("tar", ["-xOf", "mine.tar", "docs/hello.txt"]).toString().trim(), "|", execFileSync("tar", ["-xOf", "mine.tar", long]).length);
```

```text
docs/
docs/hello.txt
docs/привіт.txt
empty
deep/deep/deep/deep/deep/deep/deep/deep/deep/deep/deep/deep/deep/deep/deep/deep/deep/deep/deep/deep/deep/deep/deep/deep/deep/file.txt
hello, tar | 1000
```

Системний `tar` прочитав кожен байт. Генератор віддає шматки, тож архів можна писати й потоком: `pipeline(pack(entries), createWriteStream(path))`.

## 4. Розпакувати з будь-яких шматків

Архів може прийти з мережі розрізаним де завгодно. Потрібен накопичувач, що вміє «дай рівно N байтів»:

`unpack.mjs`

```js
import { BLOCK, TarError, readHeader } from "./header.mjs";

const createSource = (chunks) => {
  const iterator = chunks[Symbol.asyncIterator]?.() ?? chunks[Symbol.iterator]();
  let [parts, held] = [[], 0];
  const exactly = async (size) => {
    while (held < size) {
      const { value, done } = await iterator.next();
      if (done) return null;
      parts.push(value);
      held += value.length;
    }
    const all = parts.length === 1 ? parts[0] : Buffer.concat(parts);
    parts = [all.subarray(size)];
    held = all.length - size;
    return all.subarray(0, size);
  };
  return { exactly, empty: () => held === 0 };
};

export async function* unpack(chunks, { maxFile = 100 * 2 ** 20 } = {}) {
  const source = createSource(chunks);
  for (;;) {
    const block = await source.exactly(BLOCK);
    if (!block) {
      if (source.empty()) return;
      throw new TarError("the archive is cut inside a header");
    }
    const entry = readHeader(block);
    if (!entry) return;
    if (entry.size > maxFile) throw new TarError(`${entry.name}: ${entry.size} bytes is over the limit`);
    const padded = Math.ceil(entry.size / BLOCK) * BLOCK;
    const body = padded ? await source.exactly(padded) : Buffer.alloc(0);
    if (!body) throw new TarError(`${entry.name}: the archive is cut`);
    yield { ...entry, data: Buffer.from(body.subarray(0, entry.size)) };
  }
}
```

`Buffer.from` наприкінці — свідома копія: інакше маленький файл тримав би в пам'яті весь шматок мережі ([02-buffer-memory-and-pool.md](02-buffer-memory-and-pool.md)).

Перевіримо всіма розрізами та чужим архівом:

```js
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { pack } from "./pack.mjs";
import { unpack } from "./unpack.mjs";

const cut = function* (bytes, size) {
  for (let at = 0; at < bytes.length; at += size) yield bytes.subarray(at, at + size);
};
const archive = Buffer.concat([...pack([{ name: "a", data: "A".repeat(513) }, { name: "b", data: "" }, { name: "c", data: "last" }])]);
const whole = await Array.fromAsync(unpack([archive]));
const same = await Promise.all([1, 7, 511, 512, 513, 4000].map(async (size) => isDeepStrictEqual(await Array.fromAsync(unpack(cut(archive, size))), whole)));
console.log(whole.map(({ name, data }) => `${name}:${data.length}`).join(" "), same);

mkdirSync("site/css", { recursive: true });
writeFileSync("site/index.html", "<h1>Hi</h1>");
writeFileSync("site/css/main.css", "h1 { color: red }");
execFileSync("tar", ["--format", "ustar", "-cf", "system.tar", "site"], { env: { ...process.env, COPYFILE_DISABLE: "1" } });
const entries = await Array.fromAsync(unpack([readFileSync("system.tar")]));
console.log(entries.map(({ name, type, data }) => `${name} ${type} ${data.length}`).sort());
```

```text
a:513 b:0 c:4 [ true, true, true, true, true, true ]
[
  'site/ 5 0',
  'site/css/ 5 0',
  'site/css/main.css 0 17',
  'site/index.html 0 11'
]
```

## 5. Записати на диск: вхід ворожий

Розпакувати чужий архів — дати чужому **обирати шляхи**. Назва `../../.ssh/authorized_keys` чи `/etc/passwd` вийде за межі папки; посилання `logs → /etc`, а далі файл `logs/cron` — теж. Це давня й досі поширена вада; пакунки npm розпаковують із тими самими пересторогами.

`extract.mjs`

```js
import { mkdir, writeFile, realpath, lstat } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import { TarError } from "./header.mjs";
import { unpack } from "./unpack.mjs";

const inside = (root, path) => path === root || path.startsWith(root + sep);
const ownFolder = async (root, path) => {
  let here = root;
  for (const part of relative(root, path).split(sep).filter(Boolean)) {
    here = join(here, part);
    await mkdir(here).catch((error) => {
      if (error.code !== "EEXIST") throw error;
    });
    if (!(await lstat(here)).isDirectory()) throw new TarError(`${relative(root, here)}: not a folder of ours`);
  }
};
export const extract = async (chunks, folder) => {
  await mkdir(folder, { recursive: true });
  const root = await realpath(folder);
  const report = { written: [], skipped: [] };
  for await (const { name, type, data, mode } of unpack(chunks)) {
    const path = resolve(root, name);
    if (name.includes("\0") || name.startsWith("/") || !inside(root, path)) throw new TarError(`${name}: outside of the folder`);
    if (type === "5") {
      await ownFolder(root, path);
      continue;
    }
    if (type !== "0") {
      report.skipped.push(`${name} (type ${type})`);
      continue;
    }
    await ownFolder(root, dirname(path));
    await writeFile(path, data, { mode, flag: "wx" });
    report.written.push(join(name));
  }
  return report;
};
```

Чотири рішення:

1. шлях перевіряють **після** `resolve` і з роздільником: `/srv/data-evil` теж починається з `/srv/data`;
2. посилань не створюємо зовсім — найпростіший захист;
3. `ownFolder` іде папками **по одній** і після кожної питає `lstat`: справжня чи посилання? Так ловлять посилання, яке лежало там до нас. Спокусливе `mkdir(…, { recursive: true })` з перевіркою **після** вже створило б папки назовні;
4. `wx` не перезаписує наявного.

```js
import { mkdirSync, readFileSync, symlinkSync, readdirSync } from "node:fs";
import { pack } from "./pack.mjs";
import { extract } from "./extract.mjs";

const attempt = async (title, entries, prepare = () => {}) => {
  const folder = `out-${title.replaceAll(" ", "-")}`;
  mkdirSync(folder);
  prepare(folder);
  const result = await extract(pack(entries), folder).catch(({ name, code, message }) => `${code ?? name}: ${code ? "" : message}`);
  console.log(title.padEnd(14), JSON.stringify(result));
};
await attempt("good", [{ name: "a/b.txt", data: "hi" }, { name: "..hidden", data: "ok" }]);
await attempt("parent", [{ name: "../escape.txt", data: "!" }]);
await attempt("absolute", [{ name: "/tmp/escape.txt", data: "!" }]);
await attempt("link inside", [{ name: "door", type: "2", link: "/tmp" }, { name: "door/x", data: "1" }]);
await attempt("old link", [{ name: "door/x", data: "!" }], (folder) => symlinkSync("..", `${folder}/door`));
await attempt("old link deep", [{ name: "door/new/x", data: "!" }, { name: "door/", type: "5" }], (folder) => symlinkSync("..", `${folder}/door`));
await attempt("twice", [{ name: "a", data: "1" }, { name: "a", data: "2" }]);
console.log(readFileSync("out-good/a/b.txt", "utf8"), readdirSync(".").filter((name) => name.startsWith("escape") || name === "new"));
```

```text
good           {"written":["a/b.txt","..hidden"],"skipped":[]}
parent         "TarError: ../escape.txt: outside of the folder"
absolute       "TarError: /tmp/escape.txt: outside of the folder"
link inside    {"written":["door/x"],"skipped":["door (type 2)"]}
old link       "TarError: door: not a folder of ours"
old link deep  "TarError: door: not a folder of ours"
twice          "EEXIST: "
hi []
```

Файл `..hidden` — законна назва, і перевірка `name.includes("..")` помилково б її відкинула.

Лишилася щілина: між `lstat` і `writeFile` хтось інший на цій машині може підмінити папку посиланням. Тому чуже розпаковують у щойно створену папку, куди більше ніхто не пише ([07-links-and-renames.md](../file-system/07-links-and-renames.md)).

## 6. Тести

`tar.test.mjs`

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { pack } from "./pack.mjs";
import { unpack } from "./unpack.mjs";
import { writeHeader } from "./header.mjs";

const bytes = (entries) => Buffer.concat([...pack(entries)]);
const read = (archive, options) => Array.fromAsync(unpack([archive], options));

test("sizes around a block survive", async () => {
  for (const size of [0, 1, 511, 512, 513, 1024]) {
    const data = Buffer.alloc(size, 7);
    const [entry] = await read(bytes([{ name: "f", data }]));
    assert.deepEqual(entry.data, data);
  }
});
test("every flipped bit of a header is noticed", async () => {
  const archive = bytes([{ name: "file.txt", data: "data" }]);
  for (let at = 0; at < 512; at++) {
    const bad = Buffer.from(archive);
    bad[at] ^= 1;
    await assert.rejects(read(bad), { name: "TarError" }, `byte ${at}`);
  }
});
test("a cut archive is an error, not a shorter file", async () => {
  const archive = bytes([{ name: "f", data: "x".repeat(600) }]).subarray(0, 1000);
  await assert.rejects(read(archive), /cut/);
});
test("the limit is checked before reading", async () => {
  await assert.rejects(read(writeHeader({ name: "huge", size: 2 ** 32 })), /limit/);
});
test("names that do not fit are refused", () => {
  assert.throws(() => writeHeader({ name: "я".repeat(60) }), /too long/);
});
```

```bash
node --test --test-reporter=dot tar.test.mjs
```

```text
.....
```

## 7. Чого бракує

- **Назви понад 255 байтів, розміри понад 8 ГБ** — розширення PAX: перед файлом іде ще один запис виду `x` з парами `довжина ключ=значення`. Наш читач віддасть його як запис невідомого виду, а `extract` пропустить.
- **Великі файли** — `unpack` тримає файл цілком. Справжній віддає потік на кожен запис і чекає, поки його вичитають.
- **Стиснення** — окремий шар: `pipeline(pack(entries), createGzip(), …)` і є `.tar.gz`.

Від випадкового збою вмісту сума заголовка не рятує: **дані** tar не захищає взагалі. Цю роботу робить gzip зі своєю CRC-32.

## Ключовий приклад: «wrong checksum» на другому файлі

Перший файл розпаковано, на другому помилка.

**Спосіб 1 — арифметика блоків.** Перший має 1000 байтів. Наступний заголовок мусить бути на 512 + 1024 = 1536. Читач шукав його на 1512: забув доповнення.

**Спосіб 2 — глянути на місце помилки.** Блок починається з нулів, а далі видно назву файлу — отже, ми стоїмо **раніше**, ніж треба.

**Спосіб 3 — знайти справжні заголовки.**

```js
import { pack } from "./pack.mjs";

const archive = Buffer.concat([...pack([{ name: "first", data: "x".repeat(1000) }, { name: "second", data: "y" }])]);
for (let at = archive.indexOf("ustar"); at !== -1; at = archive.indexOf("ustar", at + 1)) console.log("header at", at - 257, (at - 257) % 512 === 0);
console.log(archive.toString("latin1", 1512, 1545).replaceAll("\0", "·"));
```

```text
header at 0 true
header at 1536 true
························second···
```

**Урок:** коли формат «з'їхав», шукайте сталі позначки й рахуйте відстань між ними. Різниця — 24 байти — точно називає забуте.

## Кілька способів зрозуміти

- **Потяг.** Локомотив-заголовок каже, скільки вагонів за ним; вагони однакові, останній їде напівпорожнім.
- **Стрічка касети.** Змісту немає: щоб знайти останню пісню, перемотують усе. ZIP має зміст наприкінці, тому дістає один файл одразу.

## Передбачте

1. Скільки займе архів із тисячі файлів по одному байту?

*Міркування:* 1000·(512 + 512) + 1024 ≈ 1 МБ. Саме тому дрібні файли стискають уже після tar.

2. Два архіви просто склеїли.

*Міркування:* читач зупиниться на нулях після першого.

## Типові помилки

| Помилка | Наслідок |
|---|---|
| забути доповнення | збій на другому файлі |
| рахувати суму з самою сумою | ніхто не прочитає |
| вірити назвам | запис за межі папки |
| `startsWith(root)` без `/` | сусідня папка `root-evil` |
| тримати вікна на вміст | уся мережа в пам'яті |

## Шпаргалка

- Блок 512, кінець — два нульові.
- Числа — вісімковий текст; сума — з пробілами на своєму місці.
- Розпаковувати: `resolve` → всередині? → папки по одній із `lstat` → `wx`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Скільки байтів займе файл на 513 байтів разом із заголовком?

**2.** Що означає `00000001750` у полі розміру?

**3.** Де в архіві записано кількість файлів?

### Рівень 2. Розуміння

**4.** Чому назва в 100 байтів не має кінцевого нуля і чи це помилка?

**5.** Чому `gzip` поверх `tar` стискає краще за стиснення кожного файлу окремо?

**6.** Навіщо `readHeader` обрізає права до `0o777`?

### Рівень 3. Застосування

**7.** Зробіть `.tar.gz` і відкрийте системним `tar`.

```js
import { pipeline } from "node:stream/promises";
import { createWriteStream } from "node:fs";
import { createGzip } from "node:zlib";
import { execFileSync } from "node:child_process";
import { pack } from "./pack.mjs";

await pipeline(pack([{ name: "a.txt", data: "a".repeat(100000) }]), createGzip(), createWriteStream("a.tar.gz"));
console.log(execFileSync("tar", ["-tzf", "a.tar.gz"]).toString().trim(), execFileSync("tar", ["-xzOf", "a.tar.gz"]).length);
```

**8.** Напишіть `list(archive)`, що не читає вмісту файлів, а перестрибує його.

```js
import { pack } from "./pack.mjs";
import { readHeader, BLOCK } from "./header.mjs";

const list = (archive) => {
  const names = [];
  for (let at = 0; at + BLOCK <= archive.length; ) {
    const entry = readHeader(archive.subarray(at, at + BLOCK));
    if (!entry) break;
    names.push(`${entry.name} ${entry.size}`);
    at += BLOCK + Math.ceil(entry.size / BLOCK) * BLOCK;
  }
  return names;
};
console.log(list(Buffer.concat([...pack([{ name: "a", data: "x".repeat(700) }, { name: "b", data: "y" }])])));
```

**9.** Порівняйте два архіви: що додано, вилучено, змінено.

```js
import { createHash } from "node:crypto";
import { pack } from "./pack.mjs";
import { unpack } from "./unpack.mjs";

const index = async (archive) => new Map((await Array.fromAsync(unpack(archive))).map(({ name, data }) => [name, createHash("sha256").update(data).digest("hex")]));
const [before, after] = await Promise.all([index(pack([{ name: "a", data: "1" }, { name: "b", data: "2" }])), index(pack([{ name: "a", data: "1!" }, { name: "c", data: "3" }]))]);
console.log({
  added: [...after.keys()].filter((name) => !before.has(name)),
  removed: [...before.keys()].filter((name) => !after.has(name)),
  changed: [...after].filter(([name, hash]) => before.has(name) && before.get(name) !== hash).map(([name]) => name),
});
```

### Відповіді

1. 512 + 1024 = 1536.

2. 1·512 + 7·64 + 5·8 + 0 = 1000.

3. Ніде: стрічку писали, не знаючи наперед.

4. Ні: поле заповнене вщерть. Тому `string` шукає нуль, але не далі за край поля.

5. Повтори між файлами теж використовуються: однакові заголовки й схожий код. Розплата — не дістати один файл, не розпакувавши попередніх.

6. Вищі біти — setuid і подібні: чужий архів міг би створити програму, що виконується з правами власника.

7. `a.txt 100000` — шари не знають один про одного; з'єднує їх `pipeline`.

8. `[ 'a 700', 'b 1' ]` — на диску це читання по 512 байтів із заданого місця: `handle.read({ position })`, [03-file-descriptors.md](../file-system/03-file-descriptors.md).

9. `{ added: [ 'c' ], removed: [ 'b' ], changed: [ 'a' ] }` — порівнюють відбитки, а не байти: їх можна зберегти й порівняти потім. На цьому стоїть проєкт [12-file-system-project-backup.md](../file-system/12-file-system-project-backup.md).
