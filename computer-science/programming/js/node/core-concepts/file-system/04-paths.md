# Шляхи: відносно чого, чиїми літерами й куди не пускати

«У мене працює, на сервері — `ENOENT`». У половині випадків файл є, а шлях рахували **від іншого місця**. Ще чверть — `Readme.md` проти `README.md`. Решта — літера `й`, складена з двох знаків. А найдорожчий випадок — коли шлях працює занадто добре: користувач попросив `../../etc/passwd` і отримав.

Пов'язані нотатки: [01-files-and-the-kernel.md](01-files-and-the-kernel.md), [07-links-and-renames.md](07-links-and-renames.md), [03-text-encodings.md](../buffers/03-text-encodings.md), [[04 Захист вебзастосунків]], [[Файлова система Node.js — зміст]].

---

## 1. Відносно чого?

Абсолютний шлях (`/srv/app/a.txt`) однаковий для всіх. Відносний (`data/a.txt`) рахують від **поточної теки процесу** — місця, звідки програму **запустили**, а не де лежить код.

`app/show.mjs`

```js
import { existsSync } from "node:fs";
import { join } from "node:path";

console.log("relative:", existsSync("data.txt"), "| next to the code:", existsSync(join(import.meta.dirname, "data.txt")));
```

`app/data.txt`

```js
hello
```

```text
$ cd app; node show.mjs
relative: true | next to the code: true
$ node app/show.mjs
relative: false | next to the code: true
```

| Потрібно | Від чого рахувати |
|---|---|
| файл, що їде разом із кодом (шаблон, схема) | `import.meta.dirname` |
| файл, який назвав користувач у командному рядку | `process.cwd()` — як він і очікує |
| дані застосунку | налаштування, змінна середовища |
| тимчасове | `os.tmpdir()` |

Служба, запущена системою, має поточною текою `/` — звідси «локально працює».

`import.meta.dirname` — теперішня заміна `__dirname`, якого в модулях ES немає.

## 2. `node:path`: арифметика рядків

Усі функції `path` працюють **лише з текстом**: диска не торкаються й не знають, чи існує шлях.

```js
import path from "node:path";

console.log(path.join("/srv", "app", "../data", "./a.txt"), path.join("a", "/b"));
console.log(path.resolve("/srv/app", "data", "a.txt"), path.resolve("/srv/app", "/etc", "a.txt"));
console.log(path.relative("/srv/app/src", "/srv/data/a.txt"), path.normalize("/a//b/./c/.."));
console.log(path.parse("/srv/data/report.final.csv"));
console.log(path.basename("/a/b.txt", ".txt"), path.extname(".env") === "", path.extname("a.tar.gz"), path.isAbsolute("./a"));
console.log(path.format({ ...path.parse("/a/photo.PNG"), base: undefined, ext: ".webp" }));
```

```text
/srv/data/a.txt a/b
/srv/app/data/a.txt /etc/a.txt
../../data/a.txt /a/b
{
  root: '/',
  dir: '/srv/data',
  base: 'report.final.csv',
  ext: '.csv',
  name: 'report.final'
}
b true .gz false
/a/photo.webp
```

**`join`** склеює й прибирає зайве. **`resolve`** діє, ніби ви робите `cd` по черзі: абсолютна частина **відкидає все перед собою**; якщо абсолютної немає, починає з поточної теки. На цій різниці стоїть вада з розділу 5.

Чому не склеювати `+ "/" +`? Подвійні й забуті скісні, а на Windows — `\`. Чужі шляхи розбирають явно:

```js
import path from "node:path";

console.log(path.win32.parse("C:\\Users\\ann\\a.txt").dir, path.win32.join("a", "b"), path.posix.join("a", "b"));
console.log("src\\js\\a.js".split(path.win32.sep).join(path.posix.sep), path.sep, path.delimiter);
```

```text
C:\Users\ann a\b a/b
src/js/a.js / :
```

Ключі в кеші, адреси, шляхи в архівах завжди пишуть із `/` — `path.posix`.

## 3. Шлях і адреса `file:`

`import.meta.url` — не шлях, а адреса. Пробіли й кирилиця в ній закодовані:

```js
import { pathToFileURL, fileURLToPath } from "node:url";

const url = pathToFileURL("/srv/my files/звіт #1.txt");
console.log(url.href);
console.log(url.pathname === "/srv/my files/звіт #1.txt", fileURLToPath(url));
console.log(fileURLToPath(new URL("./data/a.txt", "file:///srv/app/main.mjs")));
```

```text
file:///srv/my%20files/%D0%B7%D0%B2%D1%96%D1%82%20%231.txt
false /srv/my files/звіт #1.txt
/srv/app/data/a.txt
```

`new URL(...).pathname` замість `fileURLToPath` — вада, що проявиться на першій теці з пробілом. Функції `fs` приймають і об'єкт `URL`, але **не рядок** `"file:///…"`: його сприймуть за відносний шлях.

## 4. Чиї це літери

Ядро Linux вважає ім'я послідовністю **байтів**: заборонено лише `/` і нуль. macOS і Windows зазвичай не розрізняють великих і малих.

```js
import { writeFileSync, readdirSync, existsSync, mkdtempSync } from "node:fs";

const folder = mkdtempSync("names-");
writeFileSync(`${folder}/Readme.md`, "");
console.log("README.md exists:", existsSync(`${folder}/README.md`));
const [nfc, nfd] = ["й.txt".normalize("NFC"), "й.txt".normalize("NFD")];
writeFileSync(`${folder}/${nfd}`, "");
const stored = readdirSync(folder).find((name) => name !== "Readme.md");
console.log(nfc === nfd, "| opens by the other form:", existsSync(`${folder}/${nfc}`), "| stored as NFC:", stored === nfc, "| equal after normalize:", stored.normalize() === nfc);
```

```text
README.md exists: true
false | opens by the other form: true | stored as NFC: false | equal after normalize: true
```

Так відповідає типова файлова система macOS: відкриває будь-яку форму, а **віддає** ту, якою створили. На звичайному Linux обидва `existsSync` дали б `false`. Звідси правила:

- імена у власних файлах — малими літерами, `import` — точно як на диску: різниця регістру пройде на Mac і впаде на сервері;
- порівнюючи список із диска з рядком — обидва `.normalize("NFC")`;
- для файлів користувачів ім'я **на диску** генеруйте самі, а показане зберігайте в базі.

Останнє знімає цілий клас бід: довгі імена (межа — зазвичай 255 байтів, це 127 кириличних літер), заборонені знаки Windows (`: * ? " < > |`), зарезервовані `CON`, `NUL`, невидимі знаки, два «однакові» імені.

## 5. Не випустити назовні

Сервер роздає файли з теки. Ім'я приходить від користувача.

```js
import path from "node:path";

const root = "/srv/public";
const inside = (name) => {
  const full = path.resolve(root, name);
  const step = path.relative(root, full);
  return step !== "" && step !== ".." && !step.startsWith(`..${path.sep}`) && !path.isAbsolute(step);
};
const naive = { join: (name) => path.join(root, name), startsWith: (name) => path.resolve(root, name).startsWith(root) };
for (const name of ["a.css", "css/../a.css", "..data/a", "../secret", "/etc/passwd", "../public-old/x"]) console.log(name.padEnd(16), naive.join(name).padEnd(24), "startsWith:", String(naive.startsWith(name)).padEnd(6), "inside:", inside(name));
```

```text
a.css            /srv/public/a.css        startsWith: true   inside: true
css/../a.css     /srv/public/a.css        startsWith: true   inside: true
..data/a         /srv/public/..data/a     startsWith: true   inside: true
../secret        /srv/secret              startsWith: false  inside: false
/etc/passwd      /srv/public/etc/passwd   startsWith: false  inside: false
../public-old/x  /srv/public-old/x        startsWith: true   inside: false
```

Два рядки варті уваги:

- `../public-old/x` — наївний `startsWith` пропускає сусідню теку з тим самим початком;
- `..data/a` — законне ім'я, яке заборона «містить `..`» відкинула б.

Порядок дій важить: **розкодувати → скласти → перевірити → відкрити**. Якщо перевіряти до розкодування, `%2e%2e%2f` пройде.

Перевірка тексту не бачить **посилань** на диску: `/srv/public/photos` може вести в `/etc`. Тому для теки, де хтось може створювати посилання, звіряють ще й справжній шлях:

```js
import { mkdir, writeFile, symlink, realpath, readFile } from "node:fs/promises";
import path from "node:path";

await mkdir("public");
await writeFile("public/a.txt", "open data");
await writeFile("secret.txt", "secret");
await symlink("../secret.txt", "public/link.txt");

const read = async (root, name) => {
  const home = await realpath(root);
  if (typeof name !== "string" || name.includes("\0")) return "400";
  const real = await realpath(path.resolve(home, name)).catch(({ code }) => code);
  if (real === "ENOENT" || !real.startsWith(home + path.sep)) return "404";
  return readFile(real, "utf8");
};
for (const name of ["a.txt", "link.txt", "../secret.txt", "none"]) console.log(name.padEnd(14), await read("public", name));
```

```text
a.txt          open data
link.txt       404
../secret.txt  404
none           404
```

Чужому завжди відповідають однаково — 404: відповідь «заборонено» підтвердила б, що файл є.

Найнадійніше — не приймати шляхів зовсім: `GET /files/8123`, а шлях — у базі.

## 6. Тимчасове

```js
import { mkdtemp, rm, writeFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const withTemp = async (work) => {
  const folder = await mkdtemp(path.join(tmpdir(), "report-"));
  try {
    return await work(folder);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
};
let seen;
const mode = await withTemp(async (folder) => {
  seen = folder;
  await writeFile(path.join(folder, "draft"), "x");
  return ((await stat(folder)).mode & 0o777).toString(8);
});
console.log(path.basename(seen).length, mode, await stat(seen).catch(({ code }) => code));
```

```text
13 700 ENOENT
```

`mkdtemp` додає шість випадкових знаків і створює теку **лише для вас** (700). Передбачуване `/tmp/report.txt` — вада: на спільній машині хтось заздалегідь покладе там посилання на ваш важливий файл.

## Ключовий приклад: `ENOENT` лише на сервері

`readFile("templates/mail.html")`; локально працює.

**Спосіб 1 — надрукувати повний шлях.** `path.resolve("templates/mail.html")` дає `/templates/mail.html`: служба стартує з `/`.

**Спосіб 2 — звірити регістр.** Якщо шлях правильний, покажіть вміст теки: `readdir(path.dirname(full))`. Там `Mail.html`.

**Спосіб 3 — зробити помилку промовистою.**

```js
import { readFile, readdir, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const explain = async (name) => {
  const full = path.resolve(name);
  try {
    return await readFile(full, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    const folder = path.dirname(full);
    const near = await readdir(folder).catch(() => null);
    if (!near) return `no folder ${path.relative(".", folder)}`;
    const key = (text) => text.normalize("NFC").toLowerCase();
    const twin = near.find((other) => key(other) === key(path.basename(full)));
    return twin ? `did you mean ${twin}?` : `the folder has only: ${near.join(", ")}`;
  }
};
await mkdir("templates");
await writeFile("templates/mail.html", "<p>");
console.log(await explain("templates/mail.html"), "|", await explain("templates/letter.html"), "|", await explain("template/mail.html"));
```

```text
<p> | the folder has only: mail.html | no folder template
```

**Урок:** `ENOENT` каже «за **цим** шляхом нічого». Перше запитання — яким є повний шлях, а не «де мій файл».

## Кілька способів зрозуміти

- **Відносний шлях — «третій будинок праворуч».** Без «звідки» не має змісту.
- **`join` — клей, `resolve` — прогулянка.** Абсолютний крок — телепорт.
- **Шлях — лише адреса на конверті.** Чи є там дім, знає тільки листоноша.

## Передбачте

1. `path.resolve("/srv", "")`.

*Міркування:* `/srv`: порожні частини пропускають.

2. `path.join("/srv/public", "/etc/passwd")`.

*Міркування:* `/srv/public/etc/passwd`: `join` абсолютності не зважає. Але `../` він проходить.

3. `path.extname("archive.tar.gz")`.

*Міркування:* `.gz`: лише остання крапка.

## Типові помилки

| Помилка | Наслідок |
|---|---|
| шлях до шаблону від `cwd` | падає як служба |
| `new URL(...).pathname` | `%20` у шляху |
| `full.startsWith(root)` | сусідня тека `root-old` |
| ім'я файлу від користувача — на диск | затирання, колізії, заборонені знаки |
| `import "./Button"` для `button.js` | падає на Linux |

## Шпаргалка

- Код — `import.meta.dirname`; користувач — `cwd`; тимчасове — `mkdtemp`.
- `join` клеїть, `resolve` робить абсолютним.
- Всередині? `relative` не починається з `../`; далі `realpath`.
- Порівнюєте імена — `normalize("NFC")`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** `path.join("a", "..", "..", "b")`?

**2.** `path.resolve("/a/b", "../c", "./d")`?

**3.** Як дістати теку, де лежить поточний модуль?

### Рівень 2. Розуміння

**4.** Чому `path.normalize("/a/link/..")` може дати не ту теку, куди справді веде шлях?

**5.** Чому ім'я на 200 літер приймається англійською й не приймається українською?

**6.** Чому у відповіді клієнтові не пишуть повний шлях із помилки?

### Рівень 3. Застосування

**7.** Зробіть із довільної назви безпечне ім'я файлу.

```js
const safeName = (text, max = 100) => {
  const clean = text.normalize("NFC").replace(/[\p{C}<>:"/\\|?*]+/gu, "_").replace(/^[. ]+|[. ]+$/g, "");
  let out = "";
  for (const sign of clean) {
    if (Buffer.byteLength(out + sign) > max) break;
    out += sign;
  }
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(out) ? `_${out}` : out || "file";
};
console.log(["../../etc/passwd", "Звіт: 1/2?.pdf", "nul.txt", "...", "a\0b"].map((name) => safeName(name)), Buffer.byteLength(safeName("ї".repeat(200))));
```

**8.** Знайдіть найближчий угору файл `package.json`.

```js
import { access, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const findUp = async (name, from) => {
  for (let folder = path.resolve(from); ; folder = path.dirname(folder)) {
    const full = path.join(folder, name);
    if (await access(full).then(() => true, () => false)) return full;
    if (folder === path.dirname(folder)) return null;
  }
};
await mkdir("p/src/deep", { recursive: true });
await writeFile("p/marker.json", "{}");
console.log(path.relative(".", await findUp("marker.json", "p/src/deep")), await findUp("no-such-file-here", "."));
```

**9.** Знайдіть спільну теку для списку шляхів.

```js
import path from "node:path";

const common = (paths) => {
  const split = paths.map((p) => path.resolve(p).split(path.sep));
  const until = split[0].findIndex((part, i) => split.some((other) => other[i] !== part));
  return split[0].slice(0, until === -1 ? undefined : until).join(path.sep) || path.sep;
};
console.log(common(["/srv/app/a.js", "/srv/app/lib/b.js", "/srv/application/c.js"]), common(["/a/b", "/c"]));
```

### Відповіді

1. `../b`.

2. `/a/c/d`.

3. `import.meta.dirname`.

4. `normalize` працює з текстом і дасть `/a`. Якщо `link` веде в `/x/y`, ядро від нього підніметься в `/x`.

5. Межа — 255 **байтів**, а кирилична літера займає два.

6. Він розкриває будову сервера, ім'я користувача системи й версії.

7. `[ '_.._etc_passwd', 'Звіт_ 1_2_.pdf', '_nul.txt', 'file', 'a_b' ] 100` — це для **показу** чи завантаження. На диску все одно краще власний ідентифікатор: два різні імені можуть стати однаковими.

8. `p/marker.json null` — корінь упізнають за тим, що `dirname` повертає його самого.

9. `/srv /` — порівнюють **частинами**, а не літерами: інакше вийшло б `/srv/app`.
