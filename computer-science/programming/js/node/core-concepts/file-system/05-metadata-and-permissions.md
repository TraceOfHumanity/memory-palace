# Метадані й права: що файл розповідає про себе

Чи змінився файл? Чи тека це? Чи маю я право писати? Відповіді — в inode, і дістає їх один виклик `stat`. Та кожне поле має підступ: час зміни можна підробити, «час створення» не завжди час створення, а `access` радо скаже «так» за мить до «ні».

Пов'язані нотатки: [01-files-and-the-kernel.md](01-files-and-the-kernel.md), [04-numbers-in-bytes.md](../buffers/04-numbers-in-bytes.md), [[Термінал — зміст]], [[Файлова система Node.js — зміст]].

---

## 1. `stat`

```js
import { writeFile, stat, mkdir, symlink, lstat } from "node:fs/promises";

await writeFile("a.txt", "12345");
await mkdir("folder");
await symlink("a.txt", "link");
const info = await stat("a.txt");
console.log({ size: info.size, blocks: info.blocks, links: info.nlink, mode: info.mode.toString(8), inode: typeof info.ino });
const kind = (s) => (s.isDirectory() ? "folder" : s.isSymbolicLink() ? "link" : s.isFile() ? "file" : "other");
console.log(kind(await stat("folder")), kind(await stat("link")), kind(await lstat("link")));
console.log(await stat("none", { throwIfNoEntry: false }).catch(({ code }) => code));
```

```text
{ size: 5, blocks: 8, links: 1, mode: '100644', inode: 'number' }
folder file link
ENOENT
```

- `stat` **іде за посиланням**, `lstat` дивиться на саме посилання. Обходячи чужі теки, беріть `lstat`, інакше посилання на батька дасть нескінченний обхід.
- `isFile()` — ще не все, що не тека: бувають сокети, канали, пристрої. `readFile` на каналі чекатиме вічно.
- `throwIfNoEntry: false` слухається лише **синхронний** `statSync`; в обіцянках відсутність — це помилка `ENOENT`.

Розмір теки — не сума її файлів, а розмір таблиці імен.

## 2. Чотири часи

| Поле | Коли змінюється | Підробити |
|---|---|---|
| `mtime` | змінено **вміст** | `utimes` |
| `ctime` | змінено вміст **або** права, ім'я, посилання | ні |
| `atime` | прочитано (часто оновлюють ліниво) | `utimes` |
| `birthtime` | створено inode — якщо система це знає | — |

`ctime` — **не** «created», а «changed». Найпоширеніша помилка теми.

```js
import { writeFile, stat, chmod, utimes, rename } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";

await writeFile("a", "1");
let last = await stat("a");
const changed = async (title, action) => {
  await sleep(15);
  await action();
  const now = await stat("a");
  console.log(title.padEnd(16), ["mtimeMs", "ctimeMs", "birthtimeMs", "ino"].filter((key) => now[key] !== last[key]).join(", "));
  last = now;
};
await changed("write", () => writeFile("a", "2"));
await changed("chmod", () => chmod("a", 0o600));
await changed("utimes forward", () => utimes("a", new Date(), new Date("2030-01-01")));
await changed("write and rename", async () => {
  await writeFile("b", "3");
  await rename("b", "a");
});
```

```text
write            mtimeMs, ctimeMs
chmod            ctimeMs
utimes forward   mtimeMs, ctimeMs
write and rename mtimeMs, ctimeMs, birthtimeMs, ino
```

Останній рядок важливий: після заміни через `rename` це **інший inode** під старим ім'ям. Хто тримав файл відкритим, лишився зі старим.

Точність: `mtimeMs` — дріб мілісекунд; `stat(path, { bigint: true })` дає наносекунди.

## 3. «Чи змінився?»

| Спосіб | Ціна | Помиляється, коли |
|---|---|---|
| `mtime` + `size` | один `stat` | час підроблено або дві зміни в межах точності |
| хеш вмісту | прочитати все | практично ніколи |
| спершу перший, сумнів — другий | майже даром | майже ніколи |

Третім користуються Git, `make`, `rsync`. «Новіший за» — підступне порівняння: з архіву файл приходить зі **старим** часом. Тому порівнюють не «більше», а **«не дорівнює збереженому»**.

`changed.mjs`

```js
import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";

export class ChangeDetector {
  #known = new Map();
  hashed = 0;
  async changed(path) {
    const { size, mtimeNs, ino } = await stat(path, { bigint: true });
    const mark = `${size}:${mtimeNs}:${ino}`;
    const old = this.#known.get(path);
    if (old?.mark === mark) return false;
    this.hashed++;
    const hash = createHash("sha256").update(await readFile(path)).digest("hex");
    this.#known.set(path, { mark, hash });
    return old?.hash !== hash;
  }
}
```

```js
import { writeFile, utimes } from "node:fs/promises";
import { ChangeDetector } from "./changed.mjs";

const detector = new ChangeDetector();
await writeFile("a", "one");
const log = [await detector.changed("a"), await detector.changed("a")];
await utimes("a", 1, 1);
log.push(await detector.changed("a"));
await writeFile("a", "two");
log.push(await detector.changed("a"));
console.log(log, "hashed:", detector.hashed);
```

```text
[ true, false, false, true ] hashed: 3
```

Змінили лише час — хеш довів, що вміст той самий.

## 4. Права: дев'ять бітів

```text
rwx r-x ---    власник  група  решта
421 401 000  → 7 5 0    0o750
```

| | Файл | Тека |
|---|---|---|
| `r` 4 | читати | бачити **список імен** |
| `w` 2 | змінювати вміст | **створювати й видаляти** в ній |
| `x` 1 | запускати | **проходити** крізь неї |

Звідси дивне, але логічне: щоб **видалити** файл, потрібне право на теку, а не на файл. Файл «лише для читання» легко стирається.

```js
import { writeFile, chmod, unlink, mkdir, readdir, readFile, stat } from "node:fs/promises";

const code = (promise) => promise.then(() => "ok", ({ code }) => code);
await writeFile("locked", "x");
await chmod("locked", 0o444);
console.log("write:", await code(writeFile("locked", "y")), "| delete:", await code(unlink("locked")));
await mkdir("d");
await writeFile("d/a", "inside");
for (const [name, mode] of [["r--", 0o400], ["--x", 0o100], ["r-x", 0o500]]) {
  await chmod("d", mode);
  console.log(name, "list:", await code(readdir("d")), "| read a known name:", await code(readFile("d/a")), "| create:", await code(writeFile("d/b", "")));
}
await chmod("d", 0o700);
```

```text
write: EACCES | delete: ok
r-- list: ok | read a known name: EACCES | create: EACCES
--x list: EACCES | read a known name: ok | create: EACCES
r-x list: ok | read a known name: ok | create: EACCES
```

Тека з правом `--x`: списку не видно, та хто знає ім'я — пройде.

Для `root` ці перевірки не діють. Тому «у контейнері все працює» часто означає «запущено від root».

## 5. `umask`: чому вийшло не те, що просили

`mode` у `writeFile` і `mkdir` — побажання. Система **віднімає** біти маски процесу:

```js
import { writeFile, mkdir, stat, chmod } from "node:fs/promises";

const mode = async (path) => ((await stat(path)).mode & 0o777).toString(8);
process.umask(0o022);
await writeFile("a", "");
await writeFile("b", "", { mode: 0o666 });
await writeFile("key", "secret", { mode: 0o600 });
await mkdir("m");
console.log(await mode("a"), await mode("b"), await mode("key"), await mode("m"));
await writeFile("a", "again", { mode: 0o600 });
console.log("existing file keeps its mode:", await mode("a"));
await chmod("a", 0o600);
console.log(await mode("a"));
```

```text
644 644 600 755
existing file keeps its mode: 644
600
```

Типове 666 без 022 — 644: читають **усі**. Ключі й паролі створюйте одразу з `mode: 0o600`. «Спершу записати, тоді `chmod`» лишає мить, коли файл відкритий усім. І зверніть увагу на третій рядок: для **наявного** файлу `mode` не діє.

## 6. `access` — запитання без гарантії

```js
import { access, constants, writeFile, chmod } from "node:fs/promises";

await writeFile("a", "");
await chmod("a", 0o444);
const can = (mode) => access("a", mode).then(() => true, () => false);
console.log("read:", await can(constants.R_OK), "write:", await can(constants.W_OK), "run:", await can(constants.X_OK));
```

```text
read: true write: false run: false
```

Відповідь правдива **на мить запитання**. Далі файл видалять, права змінять, диск заповниться. Тож правило: **не питай, чи можна, — роби й обробляй відмову**. `access` лишається для підказок людині: «теку вибрано лише для читання».

## 7. Скільки місця

```js
import { statfs } from "node:fs/promises";

const { bavail, blocks, bsize } = await statfs(".");
const gb = (n) => n * bsize / 1e9;
console.log(gb(blocks) > 1, bavail <= blocks, typeof gb(bavail));
```

```text
true true number
```

Корисно перед великим завантаженням, але теж не гарантія: місце з'їсть сусід. `ENOSPC` однаково треба обробити.

## Ключовий приклад: збірка не бачить змін

Засіб збірки перебудовує те, що «новіше за результат». Повернули старий файл з архіву — зміну пропущено.

**Спосіб 1 — порівняти часи.** `mtime` повернутого — торішній, результат — учорашній. Умова `source > target` — хибна, хоч вміст інший.

**Спосіб 2 — глянути на `ctime`.** Він **сьогоднішній**: підробити його не можна. Отже, подія була.

**Спосіб 3 — змінити запитання.**

```js
import { writeFile, utimes, stat } from "node:fs/promises";

await writeFile("source", "v2");
await writeFile("result", "built from v2");
const mark = async () => `${(await stat("source")).mtimeMs}:${(await stat("source")).size}`;
const saved = await mark();
await writeFile("source", "v1!");
await utimes("source", new Date("2026-01-01"), new Date("2026-01-01"));
const [source, result] = [await stat("source"), await stat("result")];
console.log("newer than the result:", source.mtimeMs > result.mtimeMs, "| differs from the saved mark:", (await mark()) !== saved);
```

```text
newer than the result: false | differs from the saved mark: true
```

**Урок:** час — мітка, а не годинник. Питайте «чи те саме, що минулого разу», а не «хто новіший».

## Кілька способів зрозуміти

- **Паспорт файлу** — inode. Імені в ньому немає: воно на дверях квартири.
- **Тека — під'їзд.** `r` — прочитати список мешканців, `x` — зайти, `w` — змінити список.
- **`umask` — трафарет:** що закрито, не зафарбується, хоч яку фарбу просили.

## Передбачте

1. `chmod("a", 644)`.

*Міркування:* десяткове 644 = `0o1204`: безглузді права. Потрібне `0o644` або `"644"` рядком.

2. Файл переглянули. Чи змінився `atime`?

*Міркування:* як налаштовано систему: часто оновлюють щонайбільше раз на добу. Покладатися не можна.

3. Права файлу `000`, ви — власник. Чи можете його прочитати?

*Міркування:* ні, `EACCES`. Але власник може `chmod` і тоді прочитати.

## Типові помилки

| Помилка | Наслідок |
|---|---|
| `ctime` як час створення | неправильний порядок |
| `stat` у рекурсивному обході | нескінченна петля через посилання |
| `access`, потім дія | відмова все одно трапиться |
| таємниця з типовими правами | читають усі на машині |
| `chmod 777`, «щоб працювало» | пишуть усі |

## Шпаргалка

- `stat` — крізь посилання, `lstat` — саме воно.
- `mtime` вміст · `ctime` будь-яка зміна · `birthtime` поява.
- Тека: `w` — видаляти, `x` — проходити.
- Таємне — `mode: 0o600` **під час** створення.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що означає `0o640`?

**2.** Яке право потрібне, щоб видалити файл?

**3.** Розшифруйте `mode`: `100644`.

### Рівень 2. Розуміння

**4.** Чому `git checkout` змушує збірку перебудувати більше, ніж треба?

**5.** Навіщо `ino` у мітці зміни?

**6.** Чому право `x` на теку без `r` буває корисним?

### Рівень 3. Застосування

**7.** Напишіть `rwx`-рядок із `mode`.

```js
const show = (mode) => [6, 3, 0].map((shift) => ["r", "w", "x"].map((sign, i) => ((mode >> shift) & (4 >> i) ? sign : "-")).join("")).join("");
console.log([0o755, 0o640, 0o400].map(show));
```

**8.** Знайдіть у теці файли, які може читати кожен.

```js
import { writeFile, readdir, stat } from "node:fs/promises";

await writeFile("open.txt", "", { mode: 0o644 });
await writeFile("key.pem", "", { mode: 0o600 });
const names = [];
for (const name of await readdir(".")) {
  const info = await stat(name);
  if (info.isFile() && info.mode & 0o004 && name !== "main.mjs" && !name.endsWith("changed.mjs")) names.push(name);
}
console.log(names);
```

**9.** Видаліть із кешу файли, до яких не торкалися довше за тиждень, лишивши щонайбільше N.

```js
import { mkdir, writeFile, utimes, readdir, stat, unlink } from "node:fs/promises";
import path from "node:path";

const prune = async (folder, { maxAge, keep }, now = Date.now()) => {
  const files = await Promise.all((await readdir(folder)).map(async (name) => ({ path: path.join(folder, name), time: (await stat(path.join(folder, name))).mtimeMs })));
  files.sort((a, b) => b.time - a.time);
  const old = files.filter(({ time }, i) => i >= keep || now - time > maxAge);
  await Promise.all(old.map(({ path: file }) => unlink(file).catch((error) => error.code === "ENOENT" || Promise.reject(error))));
  return old.length;
};
await mkdir("cache");
const day = 86400;
for (const [name, age] of [["a", 0], ["b", 1], ["c", 2], ["d", 30]]) {
  await writeFile(`cache/${name}`, "");
  await utimes(`cache/${name}`, Date.now() / 1000, Date.now() / 1000 - age * day);
}
console.log(await prune("cache", { maxAge: 7 * day * 1000, keep: 2 }), await readdir("cache"));
```

### Відповіді

1. Власник читає й пише, група читає, решта — нічого.

2. `w` і `x` на **теку**.

3. `100` — звичайний файл, `644` — права.

4. Git ставить файлам теперішній час. Мітка змінилася, хоч вміст міг бути той самий; допоможе хеш.

5. Заміна через `rename` із тим самим розміром і підробленим часом однаково має інший inode.

6. Роздавати за відомим іменем, не показуючи списку: користувач знає лише своє посилання.

7. `[ 'rwxr-xr-x', 'rw-r-----', 'r--------' ]` — зсув вибирає трійку, маска — біт у ній.

8. `[ 'open.txt' ]` — перевіряють біт `r` решти. На повну картину впливають і права всіх тек на шляху.

9. `2 [ 'a', 'b' ]` — `ENOENT` при видаленні — не помилка: хтось устиг раніше, а мету досягнуто.
