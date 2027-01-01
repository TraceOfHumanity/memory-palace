# Теки й дерева: створити, обійти, скопіювати, видалити

Обійти теку — п'ять рядків рекурсії. Обійти теку, де мільйон файлів, посилання на батька, одна підтека без права читання, а інша зникла посеред обходу, — уже ремесло. Тут від `mkdir` до обходу, який усе це переживе, і до `rm -rf`, після якого не хапаються за голову.

Пов'язані нотатки: [05-metadata-and-permissions.md](05-metadata-and-permissions.md), [07-links-and-renames.md](07-links-and-renames.md), [08-async-iteration-and-helpers.md](../streams/08-async-iteration-and-helpers.md), [[Файлова система Node.js — зміст]].

---

## 1. Створити

```js
import { mkdir } from "node:fs/promises";
import path from "node:path";

const attempt = (promise) => promise.then((value) => value ?? "ok", ({ code }) => code);
console.log(await attempt(mkdir("a/b/c")), await attempt(mkdir("x")), await attempt(mkdir("x")));
const first = await mkdir("a/b/c", { recursive: true });
console.log(path.basename(first), await attempt(mkdir("a/b/c", { recursive: true })));
```

```text
ENOENT ok EEXIST
a ok
```

`recursive: true` робить дві речі: створює проміжні й **не скаржиться**, якщо тека вже є. Повертає першу створену — або `undefined`, коли створювати не довелося. Тому перевірка «чи є тека?» перед ним зайва.

Без `recursive` помилка `EEXIST` корисна: `mkdir` — **неподільна** дія, тож нею роблять замок.

## 2. Прочитати список

```js
import { mkdir, writeFile, readdir, opendir } from "node:fs/promises";

await mkdir("site/css", { recursive: true });
await Promise.all(["site/b.html", "site/a.html", "site/css/main.css", "site/.hidden"].map((name) => writeFile(name, "")));
console.log(await readdir("site"));
console.log((await readdir("site", { withFileTypes: true })).map((entry) => `${entry.name}${entry.isDirectory() ? "/" : ""}`));
console.log((await readdir("site", { recursive: true })).sort());
let count = 0;
for await (const entry of await opendir("site")) if (entry.isFile()) count++;
console.log("files:", count);
```

```text
[ '.hidden', 'a.html', 'b.html', 'css' ]
[ '.hidden', 'a.html', 'b.html', 'css/' ]
[ '.hidden', 'a.html', 'b.html', 'css', 'css/main.css' ]
files: 3
```

- Порядок **не обіцяно**. macOS часто віддає за абеткою, Linux — як лежить. Потрібен порядок — сортуйте.
- `withFileTypes` дає вид одразу, без `stat` на кожен файл. На великому дереві це в рази швидше.
- `opendir` віддає по одному: мільйон імен не займе пам'яті, можна зупинитися рано. Сам закриє теку після `for await`.

## 3. Обхід, що переживе дійсність

`readdir(…, { recursive: true })` зручний, але дає все або нічого: не можна оминути `node_modules`, а одна заборонена підтека зупиняє весь обхід. Власний — генератор:

`walk.mjs`

```js
import { opendir } from "node:fs/promises";
import path from "node:path";

export async function* walk(root, { skip = () => false, onError = (error) => Promise.reject(error), maxDepth = Infinity } = {}) {
  const waiting = [{ folder: root, depth: 0 }];
  while (waiting.length) {
    const { folder, depth } = waiting.pop();
    try {
      for await (const entry of await opendir(folder)) {
        const full = path.join(folder, entry.name);
        if (skip(entry, full)) continue;
        yield { path: full, entry, depth };
        if (entry.isDirectory() && depth < maxDepth) waiting.push({ folder: full, depth: depth + 1 });
      }
    } catch (error) {
      if (error.code !== "ENOENT") await onError(error, folder);
    }
  }
}
```

```js
import { mkdir, writeFile, symlink, chmod } from "node:fs/promises";
import { walk } from "./walk.mjs";

await mkdir("app/src/ui", { recursive: true });
await mkdir("app/node_modules/big", { recursive: true });
await mkdir("app/private");
await Promise.all(["app/index.js", "app/src/a.js", "app/src/ui/b.js", "app/node_modules/big/c.js", "app/private/key"].map((name) => writeFile(name, "")));
await symlink("..", "app/src/loop");
await chmod("app/private", 0);

const [found, problems] = [[], []];
const options = { skip: (entry) => entry.name === "node_modules", onError: ({ code }, folder) => void problems.push(`${code} ${folder}`) };
for await (const { path, entry } of walk("app", options)) if (entry.isFile()) found.push(path);
console.log(found.sort(), problems);
await chmod("app/private", 0o700);
```

```text
[ 'app/index.js', 'app/src/a.js', 'app/src/ui/b.js' ] [ 'EACCES app/private' ]
```

Рішення, яких не видно з першого погляду:

- **черга замість рекурсії** — глибина дерева не з'їдає стека, стан видно;
- посилання на теку має `isDirectory() === false`, тож петля `loop → ..` безпечна сама собою;
- тека зникла між «побачили» і «відкрили» — звичайна річ, мовчки далі;
- інші помилки вирішує **той, хто кличе**: пропустити й записати чи зупинитися.

Одна тонкість: `try` охоплює й `yield`, але помилка в тілі `for await` споживача сюди не потрапляє: генератор просто закривають, і `opendir` звільняє теку.

## 4. Знайти за зразком

```js
import { glob, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

await mkdir("src/deep", { recursive: true });
await Promise.all(["src/a.ts", "src/a.test.ts", "src/deep/b.ts", "src/deep/c.js"].map((name) => writeFile(name, "")));
console.log((await Array.fromAsync(glob("src/**/*.ts"))).sort());
console.log((await Array.fromAsync(glob("**/*.{ts,js}", { cwd: "src", exclude: ["**/*.test.*", "**/c.js"] }))).sort());
console.log(path.matchesGlob("src/deep/b.ts", "src/*/b.ts"), path.matchesGlob("src/deep/b.ts", "src/*.ts"));
```

```text
[ 'src/a.test.ts', 'src/a.ts', 'src/deep/b.ts' ]
[ 'a.ts', 'deep/b.ts' ]
true false
```

`*` не переходить через `/`, `**` — переходить. У командному рядку зразок зазвичай розкриває **оболонка**, тож у `package.json` беріть його в лапки.

## 5. Копіювати

```js
import { copyFile, cp, mkdir, writeFile, readdir, constants, stat } from "node:fs/promises";

await writeFile("a", "one");
await copyFile("a", "b");
console.log(await copyFile("a", "b", constants.COPYFILE_EXCL).catch(({ code }) => code));
await mkdir("from/sub", { recursive: true });
await writeFile("from/x.js", "");
await writeFile("from/x.log", "");
await writeFile("from/sub/y.js", "");
await cp("from", "to", { recursive: true, filter: (source) => !source.endsWith(".log"), preserveTimestamps: true });
console.log((await readdir("to", { recursive: true })).sort(), Math.abs((await stat("to/x.js")).mtimeMs - (await stat("from/x.js")).mtimeMs) < 1);
console.log(await cp("from", "from/inner", { recursive: true }).catch(({ code }) => code));
```

```text
EEXIST
[ 'sub', 'sub/y.js', 'x.js' ] true
ERR_FS_CP_EINVAL
```

`copyFile` просить ядро скопіювати само. Деякі файлові системи вміють ще й **клон** — копію без копіювання; як його просити й де це не діє, — у [10-large-files-and-speed.md](10-large-files-and-speed.md).

Час `cp` переносить із точністю до мілісекунди: порівнюючи копії, дробу не чекайте.

`cp` зливає теки: зайве в `to`, чого немає у `from`, **лишається**. Дзеркала він не робить.

## 6. Видалити

```js
import { rm, rmdir, unlink, mkdir, writeFile, symlink, readdir } from "node:fs/promises";

const attempt = (promise) => promise.then(() => "ok", ({ code }) => code);
await mkdir("full/sub", { recursive: true });
await writeFile("full/a", "");
console.log("rmdir full:", await attempt(rmdir("full")), "| rm folder:", await attempt(rm("full")));
console.log("rm recursive:", await attempt(rm("full", { recursive: true })), "| again:", await attempt(rm("full", { recursive: true })), "| force:", await attempt(rm("full", { recursive: true, force: true })));

await mkdir("precious");
await writeFile("precious/photo", "");
await mkdir("trash");
await symlink("../precious", "trash/link");
await rm("trash", { recursive: true });
console.log("through a link:", await readdir("precious"));
```

```text
rmdir full: ENOTEMPTY | rm folder: ERR_FS_EISDIR
rm recursive: ok | again: ENOENT | force: ok
through a link: [ 'photo' ]
```

- `unlink` — ім'я файлу; `rmdir` — **порожня** тека; `rm` — усе.
- `force` означає «немає — то й добре». Він **не** додає прав.
- Рекурсивне видалення стирає саме посилання, а не те, куди воно веде.

Найдорожча помилка — порожня змінна: `rm(path.join(root, name))`, коли `name` — `""`, стирає **весь** `root`. Захист коштує три рядки:

```js
import path from "node:path";

const checked = (root, name) => {
  const full = path.resolve(root, name ?? "");
  const step = path.relative(path.resolve(root), full);
  if (!step || step === ".." || step.startsWith(`..${path.sep}`) || path.isAbsolute(step)) throw new RangeError(`refusing to delete "${name}"`);
  return full;
};
for (const name of ["old", "", undefined, "..", "../x", "a/../.."]) {
  try {
    console.log(JSON.stringify(name), "→", path.basename(checked("/srv/cache", name)));
  } catch ({ message }) {
    console.log(message);
  }
}
```

```text
"old" → old
refusing to delete ""
refusing to delete "undefined"
refusing to delete ".."
refusing to delete "../x"
refusing to delete "a/../.."
```

Ще безпечніше: **перейменувати** теку в кошик і видалити пізніше. `rename` миттєвий і його можна скасувати.

## 7. Швидко, але не занадто

Порахувати розмір дерева — `stat` на кожен файл. По одному повільно, всі разом — пам'ять і `EMFILE` (якщо відкривати). Золота середина — обмежена паралельність:

`each.mjs`

```js
export const each = async (source, limit, work) => {
  const active = new Set();
  let failure;
  for await (const item of source) {
    const task = work(item).catch((error) => (failure ??= { error })).finally(() => active.delete(task));
    active.add(task);
    if (active.size >= limit) await Promise.race(active);
    if (failure) break;
  }
  await Promise.all(active);
  if (failure) throw failure.error;
};
```

```js
import { mkdir, writeFile, stat } from "node:fs/promises";
import { each } from "./each.mjs";
import { walk } from "./walk.mjs";

await mkdir("data/sub", { recursive: true });
await Promise.all(Array.from({ length: 2000 }, (_, i) => writeFile(`data/${i % 2 ? "sub/" : ""}${i}`, "x".repeat(i % 10))));
const total = async (limit) => {
  let [bytes, now, most] = [0, 0, 0];
  await each(walk("data"), limit, async ({ path, entry }) => {
    if (!entry.isFile()) return;
    most = Math.max(most, ++now);
    const { size } = await stat(path);
    bytes += size;
    now--;
  });
  return { bytes, most };
};
console.log(await total(1), await total(32));
```

```text
{ bytes: 9000, most: 1 } { bytes: 9000, most: 32 }
```

Дрібниця, на якій легко спіткнутися: спокусливе `bytes += (await stat(path)).size` дало б **неправильну** суму, 268 замість 9000. Ліву частину `bytes` читають **до** `await`, і поки чекаємо, інші встигають додати своє — а ми затираємо старим. Спершу `await` в окрему змінну, тоді додавання.

Більше за кілька десятків зазвичай не прискорює: працюють ті самі чотири потоки.

## Ключовий приклад: очистка стерла зайве

Скрипт видаляє «старі» теки збірок: `for (const name of names) await rm(path.join("builds", name), { recursive: true, force: true })`. Одного дня зник увесь `builds`.

**Спосіб 1 — прочитати дані.** Список імен із файла, розрізаний за `\n`. Файл закінчується новим рядком — останнє ім'я **порожнє**.

**Спосіб 2 — підставити порожнє.** `path.join("builds", "")` — `builds`. Ось і відповідь.

**Спосіб 3 — шукати, хто мав закричати.** `force: true` сховав, що `rm` іде не туди; рекурсія зробила решту.

```js
import { mkdir, writeFile, readFile, readdir, rename } from "node:fs/promises";
import path from "node:path";

await mkdir("builds/1", { recursive: true });
await mkdir("builds/2");
await writeFile("old.txt", "1\n");
const names = (await readFile("old.txt", "utf8")).split("\n");
console.log(names, names.map((name) => path.join("builds", name)));
const known = new Set(await readdir("builds"));
await mkdir("bin", { recursive: true });
for (const name of names) {
  if (!known.has(name)) console.log("skipped:", JSON.stringify(name));
  else await rename(path.join("builds", name), path.join("bin", name));
}
console.log(await readdir("builds"), await readdir("bin"));
```

```text
[ '1', '' ] [ 'builds/1', 'builds' ]
skipped: ""
[ '2' ] [ '1' ]
```

**Урок:** видаляйте лише те, що щойно **побачили** у списку теки, а не те, що склали з чужого тексту.

## Кілька способів зрозуміти

- **Тека — зміст книги**, а не коробка. `readdir` читає зміст; щоб знати товщину розділів, їх треба відкрити.
- **Обхід — прибирання будинку зі списком дверей.** Побачив двері — дописав у список, зайшов — викреслив.
- **`rm -r` — лавина.** Керувати можна лише місцем старту.

## Передбачте

1. `readdir("empty")` і `readdir("file.txt")`.

*Міркування:* `[]` та `ENOTDIR`.

2. Під час обходу хтось створює файли. Чи потраплять вони в список?

*Міркування:* невідомо: можуть і так, і ні. Знімка обхід не робить.

3. `cp("a", "b", { recursive: true })`, де `b` уже є.

*Міркування:* вміст `a` ляже **в** `b` поверх однойменних.

## Типові помилки

| Помилка | Наслідок |
|---|---|
| покладатися на порядок `readdir` | тести падають на Linux |
| `stat` на кожен файл замість `withFileTypes` | у рази повільніше |
| `Promise.all` на мільйон файлів | пам'ять, `EMFILE` |
| `rm` із порожнім ім'ям | зникла вся тека |
| `cp` як дзеркало | старі файли лишилися |

## Шпаргалка

- `mkdir(p, { recursive: true })` — без перевірок.
- Список — `readdir`, велике — `opendir`, зразок — `glob`.
- Обхід: черга, пропуск, `onError`, без посилань.
- Видалення: перевірити шлях → перейменувати → стерти.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чим видалити порожню теку, щоб непорожня лишилася цілою?

**2.** Що поверне `mkdir("a", { recursive: true })`, якщо `a` є?

**3.** Чим відрізняються `*` і `**`?

### Рівень 2. Розуміння

**4.** Чому `if (await exists(dir)) … else mkdir(dir)` гірше за `mkdir(dir, { recursive: true })`?

**5.** Чому видалити мільйон файлів довго, а файл на терабайт — швидко?

**6.** Чому в обході `waiting.pop()`, а не `shift()`?

### Рівень 3. Застосування

**7.** Надрукуйте дерево, як команда `tree`.

```js
import { mkdir, writeFile, readdir } from "node:fs/promises";

const tree = async function* (folder, indent = "") {
  const entries = (await readdir(folder, { withFileTypes: true })).sort((a, b) => (a.name < b.name ? -1 : 1));
  for (const [i, entry] of entries.entries()) {
    const last = i === entries.length - 1;
    yield `${indent}${last ? "└─ " : "├─ "}${entry.name}`;
    if (entry.isDirectory()) yield* tree(`${folder}/${entry.name}`, indent + (last ? "   " : "│  "));
  }
};
await mkdir("p/lib/x", { recursive: true });
for (const name of ["p/a", "p/lib/b", "p/lib/x/c", "p/z"]) await writeFile(name, "");
for await (const line of tree("p")) console.log(line);
```

**8.** Знайдіть однакові файли.

```js
import { mkdir, writeFile, stat, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { walk } from "./walk.mjs";

const duplicates = async (root) => {
  const bySize = new Map();
  for await (const { path, entry } of walk(root)) {
    if (!entry.isFile()) continue;
    const { size } = await stat(path);
    bySize.set(size, [...(bySize.get(size) ?? []), path]);
  }
  const byHash = new Map();
  for (const paths of bySize.values()) {
    if (paths.length < 2) continue;
    for (const path of paths) {
      const hash = createHash("sha256").update(await readFile(path)).digest("hex");
      byHash.set(hash, [...(byHash.get(hash) ?? []), path]);
    }
  }
  return [...byHash.values()].filter((paths) => paths.length > 1).map((paths) => paths.sort());
};
await mkdir("d/s", { recursive: true });
for (const [name, text] of [["d/a", "same"], ["d/s/b", "same"], ["d/c", "diff"], ["d/e", "longer"]]) await writeFile(name, text);
console.log(await duplicates("d"));
```

**9.** Зробіть справжнє дзеркало: після нього `to` точно дорівнює `from`.

```js
import { mkdir, writeFile, cp, rm, readdir } from "node:fs/promises";
import path from "node:path";

const mirror = async (from, to) => {
  await cp(from, to, { recursive: true });
  const wanted = new Set(await readdir(from, { recursive: true }));
  const extra = (await readdir(to, { recursive: true })).filter((name) => !wanted.has(name));
  for (const name of extra) await rm(path.join(to, name), { recursive: true, force: true });
  return extra.sort();
};
await mkdir("from");
await mkdir("to/old", { recursive: true });
await writeFile("from/a", "new");
await writeFile("to/old/x", "");
console.log(await mirror("from", "to"), await readdir("to"));
```

### Відповіді

1. `rmdir`: на непорожній — `ENOTEMPTY`.

2. `undefined`.

3. `*` — у межах однієї теки, `**` — крізь будь-яку кількість.

4. Між перевіркою й дією інший процес може створити теку. До того ж зайвий виклик.

5. Кожне ім'я — окрема зміна каталогу й inode; терабайт суцільного файлу — кілька записів про вільні ділянки.

6. Вглиб у черзі менше тек одночасно, а `pop` не зсуває масиву. Для порядку «спершу ближчі» — `shift`.

7. Вивід:

   ```text
   ├─ a
   ├─ lib
   │  ├─ b
   │  └─ x
   │     └─ c
   └─ z
   ```

   Рекурсивний генератор тут доречний: відступ — це і є глибина.

8. `[ [ 'd/a', 'd/s/b' ] ]` — спершу розмір: він безкоштовний і відсіює майже все. Хеш — лише для збігів.

9. `[ 'old', 'old/x' ] [ 'a' ]` — `force` тут доречний: підтеку вже стерли разом із батьком. Не враховано випадок, коли файл став текою з тим самим ім'ям, — там `cp` повідомить про помилку.
