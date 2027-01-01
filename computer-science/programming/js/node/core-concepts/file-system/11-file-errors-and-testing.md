# Помилки, права процесу й тести

Код, що працює з файлами, дев'яносто дев'ять разів зі ста йде щасливим шляхом. Якість видно на сотому: чи зрозуміє людина, **що** не вийшло, чи не лишиться сміття, чи не повторюємо те, що повторювати безглуздо. А ще — як перевірити «диск повний», не заповнюючи диска.

Пов'язані нотатки: [02-reading-and-writing-files.md](02-reading-and-writing-files.md), [04-paths.md](04-paths.md), [08-safe-writes.md](08-safe-writes.md), [errors.md](../../../common/errors.md), [[Файлова система Node.js — зміст]].

---

## 1. Будова помилки

```js
import { readFile } from "node:fs/promises";

const error = await readFile("none/a.txt").catch((e) => e);
console.log({ code: error.code, syscall: error.syscall, path: error.path, errno: error.errno, isError: error instanceof Error });
console.log(error.message);
```

```text
{
  code: 'ENOENT',
  syscall: 'open',
  path: 'none/a.txt',
  errno: -2,
  isError: true
}
ENOENT: no such file or directory, open 'none/a.txt'
```

Рішення приймають за `code`: текст повідомлення може змінитися, номер `errno` різний у різних системах. `syscall` каже, на якому кроці спіткнулися: `readFile` — це `open`, `fstat`, `read`, `close`.

| Код | Означає | Зазвичай роблять |
|---|---|---|
| `ENOENT` | немає файлу **або теки на шляху** | типове значення або зрозуміла помилка |
| `EEXIST` | уже є | інше ім'я; замок зайнято |
| `EACCES`, `EPERM` | немає прав; дію заборонено | сказати людині |
| `EISDIR`, `ENOTDIR` | тека замість файлу й навпаки | помилка в шляху |
| `ENOTEMPTY` | тека не порожня | `rm` або розібратися |
| `EMFILE`, `ENFILE` | забагато відкритих: у процесу, у системи | обмежити паралельність |
| `ENOSPC`, `EDQUOT` | скінчилося місце, квота | зупинитися, прибрати чернетку |
| `EXDEV` | різні диски | копіювати |
| `EBUSY` | зайнято, часто Windows | повторити |
| `EROFS` | диск лише для читання | налаштування контейнера |
| `EIO` | збій пристрою | **не** вдавати, що все гаразд |
| `ELOOP`, `ENAMETOOLONG` | петля посилань, довге ім'я | помилка в даних |

Помилки самого Node мають довгі коди: `ERR_INVALID_ARG_TYPE`, `ERR_FS_FILE_TOO_LARGE`, — це майже завжди вада програми, а не обставини.

## 2. Три відповіді на помилку

**Очікувана** — частина звичайного життя. Ловлять саме її, за кодом, і якнайближче:

```js
import { readFile, writeFile } from "node:fs/promises";

const orElse = (code, fallback) => (error) => {
  if (error.code !== code) throw error;
  return fallback;
};
const settings = async (path) => JSON.parse(await readFile(path, "utf8").catch(orElse("ENOENT", "{}")));
console.log(await settings("none.json"));
await writeFile("bad.json", "{");
console.log(await settings("bad.json").catch(({ name }) => name), await settings(".").catch(({ code }) => code));
```

```text
{}
SyntaxError EISDIR
```

Порівняйте з поширеним `catch { return {} }`: воно сховало б і зіпсований файл, і брак прав. Програма стартувала б із порожніми налаштуваннями — і, можливо, **записала** їх поверх справжніх.

**Тимчасова** — повторити. **Решта** — додати контекст і віддати вище:

```js
import { readFile } from "node:fs/promises";

const loadTemplate = async (name) => {
  try {
    return await readFile(`templates/${name}.html`, "utf8");
  } catch (cause) {
    throw new Error(`Cannot load the template "${name}"`, { cause });
  }
};
const error = await loadTemplate("welcome").catch((e) => e);
console.log(error.message, "←", error.cause.code, error.cause.path);
```

```text
Cannot load the template "welcome" ← ENOENT templates/welcome.html
```

## 3. Що має сенс повторювати

`retry.mjs`

```js
import { setTimeout as sleep } from "node:timers/promises";

const TEMPORARY = new Set(["EMFILE", "ENFILE", "EBUSY", "EAGAIN"]);
export const retry = async (work, { times = 5, pause = 10, codes = TEMPORARY } = {}) => {
  for (let attempt = 1; ; attempt++) {
    try {
      return await work(attempt);
    } catch (error) {
      if (!codes.has(error.code) || attempt >= times) throw error;
      await sleep(pause * 2 ** (attempt - 1) * (0.5 + Math.random() / 2));
    }
  }
};
```

```js
import { retry } from "./retry.mjs";

const failing = (code, until) => async (attempt) => {
  if (attempt < until) throw Object.assign(new Error(code), { code });
  return `ok on attempt ${attempt}`;
};
console.log(await retry(failing("EBUSY", 3)), "|", await retry(failing("ENOENT", 3)).catch(({ code }) => `${code} at once`), "|", await retry(failing("EMFILE", 99), { times: 3, pause: 1 }).catch(({ code }) => `${code} gave up`));
```

```text
ok on attempt 3 | ENOENT at once | EMFILE gave up
```

`ENOENT` і `EACCES` самі не минуть — повтор лише затягне відповідь. `ENOSPC` повтор робить гіршим. На Windows антивірус чи індексатор тримає файл частку секунди, тож `EBUSY` і `EPERM` там справді тимчасові; `rm` має для цього `maxRetries`.

## 4. Прибрати за собою

Робота з кількох кроків; на третьому — збій. Що лишиться від перших двох?

```js
import { mkdir, writeFile, rm, rename, readdir } from "node:fs/promises";

const build = async (name, { fail = false } = {}) => {
  await using cleanup = new AsyncDisposableStack();
  const draft = `${name}.draft`;
  await mkdir(draft);
  cleanup.defer(() => rm(draft, { recursive: true, force: true }));
  await writeFile(`${draft}/a`, "1");
  if (fail) throw new Error("step 3");
  await writeFile(`${draft}/b`, "2");
  await rename(draft, name);
};
console.log(await build("x", { fail: true }).catch(({ message }) => message), (await readdir(".")).filter((name) => name.startsWith("x")));
await build("x");
console.log((await readdir(".")).filter((name) => name.startsWith("x")), await readdir("x"));
```

```text
step 3 []
[ 'x' ] [ 'a', 'b' ]
```

Прибирання **записують одразу** після того, як щось створили. Після успішного `rename` чернетки вже немає, і `force` робить прибирання нешкідливим.

## 5. Тести: справжня тека краща за підробку

Перше бажання — підставити несправжню `fs`. Але підробка не знає прав, посилань, обрізаних файлів, порядку подій — саме того, де вади. Справжня тимчасова тека швидка й чесна.

`notes.mjs`

```js
import { readFile, writeFile, mkdir, readdir, rename, unlink } from "node:fs/promises";
import path from "node:path";

export class Notes {
  constructor(folder, { write = writeFile } = {}) {
    this.folder = folder;
    this.write = write;
  }
  #path(id) {
    if (!/^[a-z0-9-]{1,50}$/.test(id)) throw new RangeError(`bad id: ${id}`);
    return path.join(this.folder, `${id}.txt`);
  }
  async save(id, text) {
    const target = this.#path(id);
    await mkdir(this.folder, { recursive: true });
    const draft = `${target}.${crypto.randomUUID()}.tmp`;
    try {
      await this.write(draft, text, { flag: "wx" });
      await rename(draft, target);
    } catch (error) {
      await unlink(draft).catch(() => {});
      throw error;
    }
  }
  async load(id) {
    return readFile(this.#path(id), "utf8").catch((error) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
  }
  async list() {
    const names = await readdir(this.folder).catch((error) => (error.code === "ENOENT" ? [] : Promise.reject(error)));
    return names.filter((name) => name.endsWith(".txt")).map((name) => name.slice(0, -4)).sort();
  }
}
```

`notes.test.mjs`

```js
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readdir, chmod, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Notes } from "./notes.mjs";

let folder;
beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), "notes-"));
});
afterEach(() => rm(folder, { recursive: true, force: true }));

test("saves and loads", async () => {
  const notes = new Notes(path.join(folder, "new"));
  assert.deepEqual(await notes.list(), []);
  await notes.save("a", "текст");
  assert.equal(await notes.load("a"), "текст");
  assert.deepEqual(await notes.list(), ["a"]);
});
test("a missing note is null", async () => assert.equal(await new Notes(folder).load("x"), null));
test("refuses to leave the folder", async () => {
  await assert.rejects(new Notes(folder).save("../x", ""), RangeError);
});
test("a full disk keeps the old text and leaves no draft", async () => {
  await new Notes(folder).save("a", "old");
  const fullDisk = async (file, text, options) => {
    await writeFile(file, text.slice(0, 2), options);
    throw Object.assign(new Error("disk is full"), { code: "ENOSPC" });
  };
  const notes = new Notes(folder, { write: fullDisk });
  await assert.rejects(notes.save("a", "new text"), { code: "ENOSPC" });
  assert.equal(await notes.load("a"), "old");
  assert.deepEqual(await readdir(folder), ["a.txt"]);
});
test("no permission is an error, not an empty note", { skip: process.getuid?.() === 0 }, async () => {
  const notes = new Notes(folder);
  await notes.save("a", "x");
  await chmod(path.join(folder, "a.txt"), 0);
  await assert.rejects(notes.load("a"), { code: "EACCES" });
});
```

```bash
node --test --test-reporter=tap notes.test.mjs | grep -E "^(ok|not ok)|^# (pass|fail)"
```

```text
ok 1 - saves and loads
ok 2 - a missing note is null
ok 3 - refuses to leave the folder
ok 4 - a full disk keeps the old text and leaves no draft
ok 5 - no permission is an error, not an empty note
# pass 5
# fail 0
```

Підставили рівно **одну** функцію — ту, чию поломку не відтворити справжньою. Підробка спершу пише дві літери, а потім падає: повний диск поводиться саме так.

Дрібниці, що роблять тести надійними: своя тека для кожного (паралельні не заважають), прибирання навіть після падіння, пропуск перевірки прав для `root` — для нього їх не існує.

Потрібна саме підробка — `node:test` має `mock.method`:

```js
import fs from "node:fs/promises";
import { mock } from "node:test";

const spy = mock.method(fs, "readFile", async () => "fake");
console.log(await fs.readFile("anything"), spy.mock.callCount());
mock.restoreAll();
console.log(await fs.readFile("anything").catch(({ code }) => code));
```

```text
fake 1
ENOENT
```

Це діє лише на тих, хто кличе `fs.readFile` через об'єкт. Хто імпортував `{ readFile }` за іменем, має власне посилання. Ще одна причина віддавати перевагу явному параметру.

## 6. Обмежити сам процес

Чужий пакет, якому ви не зовсім довіряєте, може прочитати ваші ключі: він має ті самі права, що й ви. Node уміє їх звузити:

`greedy.mjs`

```js
import { readFile, writeFile } from "node:fs/promises";

const attempt = (promise) => promise.then(() => "allowed", ({ code, permission }) => `${code} ${permission}`);
console.log("data:", await attempt(readFile("data/a.txt")));
console.log("secret:", await attempt(readFile("secret.txt")));
console.log("write out:", await attempt(writeFile("out/a.txt", "x")));
console.log("write data:", await attempt(writeFile("data/a.txt", "x")));
console.log(process.permission.has("fs.read", "secret.txt"), process.permission.has("fs.write", "out/b.txt"));
```

`data/a.txt`

```js
open
```

`secret.txt`

```js
key
```

`out/.keep`

```js

```

```bash
node --permission --allow-fs-read=./greedy.mjs --allow-fs-read=./data/ --allow-fs-write=./out/ greedy.mjs
```

```text
data: allowed
secret: ERR_ACCESS_DENIED FileSystemRead
write out: allowed
write data: ERR_ACCESS_DENIED FileSystemWrite
false true
```

Із `--permission` заборонено також запускати процеси, воркери й рідні доповнення, доки не дозволите окремими прапорцями.

Межі чесно описано в документації: це захист від **ненавмисного** й від необережного пакета, а не пісочниця проти ворожого коду. Для ворожого — окремий користувач системи, контейнер, віртуальна машина.

## Ключовий приклад: налаштування самі скинулися

Після перезавантаження сервера користувачі втратили налаштування. Код: прочитати, а якщо помилка — взяти типові й зберегти.

**Спосіб 1 — перебрати коди.** Що могло бути, крім `ENOENT`? `EACCES`, бо диск під'єднано від іншого користувача; `EMFILE` у хвилину пік; `SyntaxError` на обрізаному файлі.

**Спосіб 2 — простежити наслідок.** У кожному з цих випадків код **запише типові поверх справжніх**.

**Спосіб 3 — відтворити й виправити.**

```js
import { readFile, writeFile, chmod } from "node:fs/promises";

const careless = async () => {
  try {
    return JSON.parse(await readFile("conf", "utf8"));
  } catch {
    await chmod("conf", 0o600);
    await writeFile("conf", '{"theme":"default"}');
    return { theme: "default" };
  }
};
const careful = async () => {
  try {
    return JSON.parse(await readFile("conf", "utf8"));
  } catch (cause) {
    if (cause.code === "ENOENT") return { theme: "default" };
    throw new Error("settings exist but cannot be read", { cause });
  }
};
for (const load of [careful, careless]) {
  await writeFile("conf", '{"theme":"mine"}');
  await chmod("conf", 0);
  const result = await load().catch(({ message, cause }) => `${message} (${cause.code})`);
  await chmod("conf", 0o600);
  console.log(load.name, "→", result, "| on disk:", await readFile("conf", "utf8"));
}
```

```text
careful → settings exist but cannot be read (EACCES) | on disk: {"theme":"mine"}
careless → { theme: 'default' } | on disk: {"theme":"default"}
```

**Урок:** «не зміг прочитати» й «немає» — різні речі. Переплутавши їх, програма знищує те, чого не побачила.

## Кілька способів зрозуміти

- **Код помилки — діагноз**, повідомлення — скарга. Лікують за діагнозом.
- **Повторювати — дзвонити ще раз.** Зайнято — має сенс; «номер не існує» — ні.
- **Тимчасова тека — піщаний майданчик.** Справжній пісок, але нічого не шкода.

## Передбачте

1. `readFile("a/b")`, де `a` — файл.

*Міркування:* `ENOTDIR`, а не `ENOENT`.

2. Тест прав на файл запускають у контейнері від `root`.

*Міркування:* прочитає попри `000`, тест упаде. Тому пропуск.

3. `catch (e) { if (e.message.includes("no such file")) }`.

*Міркування:* працює, доки не зміниться текст. Беріть `code`.

## Типові помилки

| Помилка | Наслідок |
|---|---|
| порожній `catch` | стерті дані, сховані вади |
| повторювати все підряд | повільна відмова замість швидкої |
| тести в спільній теці | падають через раз |
| `--permission` проти ворога | хибна безпека |

## Шпаргалка

- Рішення — за `code`; контекст — `cause`.
- Повторювати: `EMFILE`, `EBUSY`, `EAGAIN`.
- Створив — одразу запиши прибирання.
- Тест: `mkdtemp` + одна підставна функція на рідкісний збій.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Яке поле надійне для рішень: `message`, `code` чи `errno`?

**2.** Що означає `EMFILE`?

**3.** Який код дасть `mkdir` без `recursive`, якщо тека є?

### Рівень 2. Розуміння

**4.** Чому `ENOENT` під час **запису** — теж можливий?

**5.** Чому при `ENOSPC` чернетку треба стерти негайно?

**6.** Чому помилку `close` після запису не можна ігнорувати?

### Рівень 3. Застосування

**7.** Перекладіть помилку файлів на мову HTTP.

```js
const status = ({ code }) => ({ ENOENT: 404, ENOTDIR: 404, EISDIR: 404, ENAMETOOLONG: 404, EACCES: 404, EMFILE: 503, ENFILE: 503, ENOSPC: 507 })[code] ?? 500;
console.log(["ENOENT", "EACCES", "EMFILE", "EIO"].map((code) => status({ code })));
```

**8.** Дайте `using`-теку для тестів.

```js
import { mkdtemp, rm, writeFile, readdir, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const tempFolder = async (files = {}) => {
  const folder = await mkdtemp(path.join(tmpdir(), "t-"));
  for (const [name, text] of Object.entries(files)) await writeFile(path.join(folder, name), text);
  return { folder, [Symbol.asyncDispose]: () => rm(folder, { recursive: true, force: true }) };
};
let gone;
{
  await using temp = await tempFolder({ a: "1", b: "2" });
  gone = temp.folder;
  console.log(await readdir(temp.folder));
}
console.log(await stat(gone).catch(({ code }) => code));
```

**9.** Прочитайте багато файлів і зберіть усі помилки, а не лише першу.

```js
import { readFile, writeFile } from "node:fs/promises";

const readAll = async (paths) => {
  const results = await Promise.allSettled(paths.map((path) => readFile(path, "utf8")));
  const failed = results.flatMap(({ status, reason }, i) => (status === "rejected" ? [`${paths[i]}: ${reason.code}`] : []));
  return { texts: results.filter(({ status }) => status === "fulfilled").map(({ value }) => value), failed };
};
await writeFile("a", "A");
console.log(await readAll(["a", "none", "."]));
```

### Відповіді

1. `code`.

2. Процес відкрив забагато файлів.

3. `EEXIST`.

4. Немає теки, у якій створюють файл.

5. Вона займає останнє місце; інакше й журнал помилок нікуди записати.

6. На мережевих дисках саме `close` може повідомити, що дані не дійшли.

7. `[ 404, 404, 503, 500 ]` — `EACCES` теж 404: назовні не кажуть, що файл існує. У журнал — справжній код.

8. Вивід:

   ```text
   [ 'a', 'b' ]
   ENOENT
   ```

   Тека зникне й тоді, коли тест упаде посередині.

9. `{ texts: [ 'A' ], failed: [ 'none: ENOENT', '.: EISDIR' ] }` — людині зручніше виправити все одразу, ніж по одному файлу за запуск.
