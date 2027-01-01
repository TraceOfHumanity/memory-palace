# Посилання й перейменування: імена як інструмент

Оновити сайт так, щоб жоден відвідувач не побачив половини старого й половини нового. Зберегти сто щоденних копій теки й витратити місця як на півтори. Обидва фокуси роблять не з вмістом файлів, а з їхніми **іменами** — бо ім'я лише вказує на файл, і переставити вказівник можна однією миттєвою дією.

Пов'язані нотатки: [01-files-and-the-kernel.md](01-files-and-the-kernel.md), [08-safe-writes.md](08-safe-writes.md), [04-paths.md](04-paths.md), [[16 Файлова система зсередини]], [[Файлова система Node.js — зміст]].

---

## 1. Жорстке посилання: друге ім'я

```js
import { writeFile, link, stat, readFile, unlink, appendFile } from "node:fs/promises";

await writeFile("a", "one");
await link("a", "b");
const [a, b] = [await stat("a"), await stat("b")];
console.log("same inode:", a.ino === b.ino, "| names:", a.nlink);
await appendFile("b", "+two");
await unlink("a");
console.log(await readFile("b", "utf8"), "| names:", (await stat("b")).nlink);
```

```text
same inode: true | names: 2
one+two | names: 1
```

Немає «оригіналу» й «копії»: обидва імені рівні. Зміна **вмісту** через одне видна через друге. Вмісту не стане, коли зникне останнє ім'я.

Межі: лише в одній файловій системі (номер inode має сенс тільки там) і не для тек — інакше дерево перестало б бути деревом.

## 2. Символічне: записка з адресою

```js
import { writeFile, symlink, readlink, readFile, rename, lstat, stat, realpath, mkdir } from "node:fs/promises";
import path from "node:path";

await mkdir("docs");
await writeFile("docs/v1.txt", "version 1");
await symlink("v1.txt", "docs/current.txt");
console.log(await readlink("docs/current.txt"), "→", await readFile("docs/current.txt", "utf8"), "|", path.basename(await realpath("docs/current.txt")));
await rename("docs/v1.txt", "docs/old.txt");
console.log("broken:", await readFile("docs/current.txt", "utf8").catch(({ code }) => code), "| the link itself:", (await lstat("docs/current.txt")).isSymbolicLink(), "| stat:", await stat("docs/current.txt").catch(({ code }) => code));
await symlink("loop-b", "loop-a");
await symlink("loop-a", "loop-b");
console.log(await readFile("loop-a").catch(({ code }) => code));
```

```text
v1.txt → version 1 | v1.txt
broken: ENOENT | the link itself: true | stat: ENOENT
ELOOP
```

Адресу записано **як текст** і рахують її від теки, **де лежить посилання**, а не від поточної. Тому `symlink("v1.txt", …)`, а не `"docs/v1.txt"`.

| | Жорстке | Символічне |
|---|---|---|
| Що це | ще одне ім'я | файл зі шляхом |
| Переживе видалення іншого імені | так | ні, «висяче» |
| Тека, інший диск | ні | так |
| `lstat` | звичайний файл | посилання |

Порядок аргументів плутають усі: `symlink(куди, де)` — як у `cp`, спершу **наявне**. На Windows символічні посилання вимагають прав, для тек там є `"junction"`.

## 3. `rename` неподільний

У межах однієї файлової системи `rename(a, b)` — зміна запису каталогу. Хто відкриває `b`, дістане або старий файл, або новий; проміжного стану немає. Наявний `b` замінюється **мовчки**.

```js
import { writeFile, rename, readFile, mkdir } from "node:fs/promises";

const text = (sign) => sign.repeat(500_000);
await writeFile("page", text("A"));
let [running, reads, mixed] = [true, 0, 0];
const reader = (async () => {
  while (running) {
    const seen = await readFile("page", "latin1");
    reads++;
    if (seen.length !== 500_000 || seen !== text(seen[0])) mixed++;
  }
})();
for (let i = 0; i < 100; i++) {
  await writeFile("draft", text(i % 2 ? "A" : "B"));
  await rename("draft", "page");
}
running = false;
await reader;
console.log("many reads:", reads > 20, "| broken ones:", mixed);

await mkdir("full/x", { recursive: true });
await mkdir("other");
console.log(await rename("other", "full").catch(({ code }) => code), await rename("none", "x").catch(({ code }) => code));
```

```text
many reads: true | broken ones: 0
ENOTEMPTY ENOENT
```

Теку можна поставити лише на місце **порожньої**.

Якщо `a` і `b` на різних дисках — `EXDEV`. Така «проста» функція переміщення має бути складнішою:

```js
import { rename, cp, rm, writeFile, readFile } from "node:fs/promises";

const move = async (from, to, renameFile = rename) => {
  try {
    await renameFile(from, to);
  } catch (error) {
    if (error.code !== "EXDEV") throw error;
    const draft = `${to}.${crypto.randomUUID()}.part`;
    await cp(from, draft, { recursive: true, preserveTimestamps: true, errorOnExist: true, force: false });
    await rename(draft, to);
    await rm(from, { recursive: true });
  }
};
await writeFile("a", "cargo");
const otherDisk = async () => {
  throw Object.assign(new Error("different disk"), { code: "EXDEV" });
};
await move("a", "b", otherDisk);
console.log(await readFile("b", "utf8"), await readFile("a").catch(({ code }) => code));
```

```text
cargo ENOENT
```

Копіюють у чернетку **поруч із ціллю**, а стирають джерело останнім: збій посередині лишить зайве, але не втратить. Тут другий диск зображено підставною функцією, бо справжнього в прикладі немає. У Docker том і решта контейнера — різні файлові системи, тож `EXDEV` там звичайний.

## 4. Перемкнути версію миттєво

Сайт — тека на тисячу файлів. Скопіювати поверх — секунди мішанини. Замість цього кожна версія лежить окремо, а `current` — посилання:

```text
site/releases/1/  site/releases/2/   site/current → releases/2
```

`release.mjs`

```js
import { symlink, rename, readlink, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

export const publish = async (site, version, files) => {
  const folder = path.join(site, "releases", version);
  await mkdir(folder, { recursive: true });
  for (const [name, text] of Object.entries(files)) await writeFile(path.join(folder, name), text, { flag: "wx" });
  await activate(site, version);
};
export const activate = async (site, version) => {
  const draft = path.join(site, `.current-${crypto.randomUUID()}`);
  await symlink(path.join("releases", version), draft);
  await rename(draft, path.join(site, "current"));
};
export const active = async (site) => path.basename(await readlink(path.join(site, "current")));
```

```js
import { readFile } from "node:fs/promises";
import { publish, activate, active } from "./release.mjs";

await publish("site", "1", { "index.html": "one" });
await publish("site", "2", { "index.html": "two" });
console.log(await active("site"), await readFile("site/current/index.html", "utf8"));
await activate("site", "1");
console.log(await active("site"), await readFile("site/current/index.html", "utf8"));
```

```text
2 two
1 one
```

Чому не «видалити старе посилання й створити нове»? Між ними була б мить без сайту. Посилання готують під тимчасовим іменем і **перейменовують поверх**. Повернутися на попередню версію — та сама одна дія. Так розгортають Capistrano, так перемикає версії Nix.

Тонкість: сторінка, що завантажила `index.html` зі старої версії, попросить `app.js` уже з нової. Тому статичні файли мають хеш в імені, а старі версії живуть ще якийсь час.

## 5. Сто копій майже даром

Щоденна копія теки, де змінюється один файл зі ста. Незмінні можна не копіювати, а дати їм **ще одне ім'я**:

```js
import { mkdir, writeFile, readdir, link, copyFile, stat, readFile } from "node:fs/promises";

const snapshot = async (source, previous, target) => {
  await mkdir(target);
  let copied = 0;
  for (const name of await readdir(source)) {
    const [now, old] = await Promise.all([stat(`${source}/${name}`), previous ? stat(`${previous}/${name}`).catch(() => null) : null]);
    if (old && old.size === now.size && (await readFile(`${previous}/${name}`)).equals(await readFile(`${source}/${name}`))) await link(`${previous}/${name}`, `${target}/${name}`);
    else {
      await copyFile(`${source}/${name}`, `${target}/${name}`);
      copied++;
    }
  }
  return copied;
};
await mkdir("work");
for (let i = 0; i < 100; i++) await writeFile(`work/${i}`, `file ${i}`);
console.log(await snapshot("work", null, "day1"));
await writeFile("work/7", "changed");
console.log(await snapshot("work", "day1", "day2"), await readFile("day1/7", "utf8"), "|", await readFile("day2/7", "utf8"));
console.log((await stat("day1/0")).ino === (await stat("day2/0")).ino);
```

```text
100
1 file 7 | changed
true
```

Кожен день — повна тека, яку видаляють незалежно від інших. Так працював перший Time Machine і `rsync --link-dest`. Одна умова: копій **не редагують** — зміна в одній змінить усі. Розвиток ідеї — [12-file-system-project-backup.md](12-file-system-project-backup.md).

## 6. Замінити файл чи змінити вміст

Дві дії виглядають однаково, а відрізняються для всіх, хто дивиться на файл:

| | `writeFile` (на місці) | чернетка + `rename` |
|---|---|---|
| inode | той самий | новий |
| інші жорсткі імена | побачать зміну | лишаться зі старим |
| символічне посилання під цим ім'ям | запис піде в ціль | **посилання зникне**, стане файлом |
| права й власник | збережуться | нові — перенести самому |
| відкриті читачі | побачать мішанину | дочитають старе |
| `fs.watch` на файл | бачить | може втратити |

```js
import { writeFile, symlink, rename, lstat, realpath, chmod, stat } from "node:fs/promises";

const replace = async (path, data) => {
  const target = await realpath(path).catch((error) => (error.code === "ENOENT" ? path : Promise.reject(error)));
  const mode = await stat(target).then((info) => info.mode & 0o777, () => 0o644);
  const draft = `${target}.${crypto.randomUUID()}.tmp`;
  await writeFile(draft, data, { mode: 0o600, flag: "wx" });
  await chmod(draft, mode);
  await rename(draft, target);
};
await writeFile("real.conf", "1", { mode: 0o640 });
await symlink("real.conf", "app.conf");
await replace("app.conf", "2");
console.log((await lstat("app.conf")).isSymbolicLink(), ((await stat("app.conf")).mode & 0o777).toString(8));
```

```text
true 640
```

`realpath` зберіг посилання, `chmod` — права.

## Ключовий приклад: після збереження редактором контейнер не бачить змін

Файл налаштувань прокинуто в контейнер **одним файлом**. У редакторі змінили — в контейнері старе.

**Спосіб 1 — порівняти inode.** До збереження й після — різні. Редактор пише чернетку й перейменовує.

**Спосіб 2 — згадати, на що показує прокинутий файл.** Не на ім'я, а на сам inode. Ім'я дістало новий файл, а контейнер тримає старий.

**Спосіб 3 — відтворити дескриптором.**

```js
import { open, writeFile, rename } from "node:fs/promises";

await writeFile("conf", "old");
await using seenByContainer = await open("conf");
await writeFile("conf.tmp", "new");
await rename("conf.tmp", "conf");
const read = async () => (await seenByContainer.read(Buffer.alloc(10), 0, 10, 0)).buffer.toString().replace(/\0+$/, "");
console.log(await read());
```

```text
old
```

Ліки: прокидати **теку**, а не файл ([[Docker — зміст]]).

**Урок:** «той самий шлях» і «той самий файл» — різні твердження.

## Кілька способів зрозуміти

- **Жорстке — друге прізвище тієї самої людини. Символічне — візитівка з адресою:** людина переїхала — візитівка бреше.
- **`rename` — переставити табличку на дверях**, а не меблі між кімнатами.

## Передбачте

1. Видалили символічне посилання. Що з ціллю?

*Міркування:* нічого.

2. `chmod` через одне з двох жорстких імен.

*Міркування:* змінилося для обох: права в inode.

3. `rename("a", "a")`.

*Міркування:* нічого не сталося, помилки немає.

## Типові помилки

| Помилка | Наслідок |
|---|---|
| шлях у `symlink` від поточної теки | висяче посилання |
| видалити й створити посилання | мить без нього |
| `rename` через `/tmp` | `EXDEV` у контейнері |
| редагувати «копію»-жорстке посилання | змінено всі |
| атомарна заміна без перенесення прав | служба не може прочитати |

## Шпаргалка

- `link(наявне, нове)`, `symlink(адреса, де)`.
- Адресу рахують від теки посилання.
- `rename` — неподільний у межах диска, замінює мовчки.
- Перемкнути: нове посилання + `rename`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Скільки місця займе друге жорстке посилання на файл 1 ГБ?

**2.** Чи можна зробити жорстке посилання на теку?

**3.** Яка помилка при перейменуванні між дисками?

### Рівень 2. Розуміння

**4.** Чому `npm link` і pnpm активно користуються посиланнями?

**5.** Чому атомарна заміна не заважає тому, хто саме читає старий файл?

**6.** Чим небезпечний запис у передбачуване `/tmp/out.txt`?

### Рівень 3. Застосування

**7.** Знайдіть висячі посилання в дереві.

```js
import { mkdir, symlink, writeFile, readdir, stat } from "node:fs/promises";
import path from "node:path";

await mkdir("t/sub", { recursive: true });
await writeFile("t/ok", "");
await symlink("ok", "t/good");
await symlink("../gone", "t/sub/bad");
const broken = [];
for (const entry of await readdir("t", { recursive: true, withFileTypes: true })) {
  if (!entry.isSymbolicLink()) continue;
  const full = path.join(entry.parentPath, entry.name);
  if (await stat(full).then(() => false, ({ code }) => code === "ENOENT")) broken.push(full);
}
console.log(broken);
```

**8.** Порахуйте справжній обсяг дерева, не рахуючи двічі файли з кількома іменами.

```js
import { mkdir, writeFile, link, readdir, stat } from "node:fs/promises";

await mkdir("t");
await writeFile("t/a", "x".repeat(1000));
await link("t/a", "t/b");
await writeFile("t/c", "x".repeat(10));
const seen = new Set();
let [naive, real] = [0, 0];
for (const name of await readdir("t")) {
  const { dev, ino, size } = await stat(`t/${name}`);
  naive += size;
  if (!seen.has(`${dev}:${ino}`)) real += size;
  seen.add(`${dev}:${ino}`);
}
console.log(naive, real);
```

**9.** Зробіть відносне посилання на файл, знаючи лише повні шляхи.

```js
import { mkdir, writeFile, symlink, readFile, readlink } from "node:fs/promises";
import path from "node:path";

const linkTo = (target, at) => symlink(path.relative(path.dirname(path.resolve(at)), path.resolve(target)) || ".", at);
await mkdir("a/b", { recursive: true });
await mkdir("c");
await writeFile("c/data", "found");
await linkTo("c/data", "a/b/link");
console.log(await readlink("a/b/link"), await readFile("a/b/link", "utf8"));
```

### Відповіді

1. Один запис у каталозі.

2. Ні; беруть символічне.

3. `EXDEV`.

4. pnpm тримає одну копію кожного пакета й дає проєктам жорсткі посилання (або клони): десять проєктів — одне місце. `npm link` — символічне, щоб бачити зміни одразу.

5. Він тримає дескриптор старого inode, а той живе до закриття.

6. Там може лежати чуже посилання, і запис піде в його ціль. Рятує `mkdtemp` або `wx`.

7. `[ 't/sub/bad' ]` — `stat` іде за посиланням, тож `ENOENT` означає, що немає **цілі**.

8. `2010 1010` — inode унікальний лише в межах пристрою, тому ключ — пара.

9. `../../c/data found` — відносне переживе перенесення всього дерева, абсолютне — ні.
