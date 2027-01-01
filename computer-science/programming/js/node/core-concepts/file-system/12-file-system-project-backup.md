# Проєкт: резервні копії, що пам'ятають усе й майже нічого не важать

Напишемо засіб, який щодня робить повну копію теки, але зберігає кожен вміст **один раз**: однакові файли, перенесені файли, незмінні файли нічого не додають. Обірваний посередині — не псує попередніх копій. Відновлене — звіряє до байта. Так улаштовані Git, restic і Borg, і вся ідея вміщується в двісті рядків.

Пов'язані нотатки: [08-safe-writes.md](08-safe-writes.md), [07-links-and-renames.md](07-links-and-renames.md), [06-directories-and-trees.md](06-directories-and-trees.md), [08-buffer-project-tar-archive.md](../buffers/08-buffer-project-tar-archive.md), [[Git — зміст]], [[Файлова система Node.js — зміст]].

---

## 1. Ідея: ім'я — це вміст

Покладемо файл у сховище під іменем, що дорівнює **хешу його вмісту**. Звідси безплатно випливає:

- однаковий вміст — однакове ім'я — **один** файл;
- уже є — не записуємо;
- під правильним іменем зіпсований вміст — помітно: хеш не зійдеться;
- об'єктів **ніколи не змінюють**, тож нова копія не зашкодить старій.

Імена, теки, права й часи живуть окремо — у **знімку**:

```text
store/
  objects/ab/cdef…       вміст, стиснений
  snapshots/2026-12-01.json   [{ path, kind, hash, size, mode, mtime }, …]
```

Порядок запису: **спершу всі об'єкти, знімок — останнім**. Збій посередині лишить зайві об'єкти, але жодного знімка, що посилається на відсутнє.

## 2. Сховище об'єктів

`objects.mjs`

```js
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, rename, unlink, access } from "node:fs/promises";
import { createHash } from "node:crypto";
import { createGzip, createGunzip } from "node:zlib";
import { pipeline } from "node:stream/promises";
import path from "node:path";

const tap = (hash, count = {}) => async function* (source) {
  count.bytes = 0;
  for await (const chunk of source) {
    hash.update(chunk);
    count.bytes += chunk.length;
    yield chunk;
  }
};
export class ObjectStore {
  constructor(folder) {
    this.folder = folder;
  }
  path(hash) {
    if (!/^[0-9a-f]{64}$/.test(hash)) throw new RangeError(`bad hash ${hash}`);
    return path.join(this.folder, hash.slice(0, 2), hash.slice(2));
  }
  has(hash) {
    return access(this.path(hash)).then(() => true, () => false);
  }
  async put(file) {
    await mkdir(this.folder, { recursive: true });
    const draft = path.join(this.folder, `${crypto.randomUUID()}.tmp`);
    const [hash, count] = [createHash("sha256"), {}];
    try {
      await pipeline(createReadStream(file), tap(hash, count), createGzip(), createWriteStream(draft, { flags: "wx", flush: true }));
      const name = hash.digest("hex");
      const fresh = !(await this.has(name));
      if (fresh) {
        await mkdir(path.dirname(this.path(name)), { recursive: true });
        await rename(draft, this.path(name));
      }
      return { hash: name, size: count.bytes, fresh };
    } finally {
      await unlink(draft).catch(() => {});
    }
  }
  async copyTo(hash, target) {
    const check = createHash("sha256");
    await pipeline(createReadStream(this.path(hash)), createGunzip(), tap(check), createWriteStream(target, { flags: "wx" }));
    if (check.digest("hex") !== hash) throw new Error(`object ${hash.slice(0, 8)} is damaged`);
  }
  async verify(hash) {
    const check = createHash("sha256");
    await pipeline(createReadStream(this.path(hash)), createGunzip(), tap(check), async function (source) {
      for await (const chunk of source) void chunk;
    });
    return check.digest("hex") === hash;
  }
}
```

Рішення й причини:

- **хеш рахують від того самого потоку, що пишуть**: якби читали двічі, файл міг би змінитися між читаннями;
- `flush: true` просить потік зробити `fsync` перед закриттям;
- перші дві літери — окрема тека: мільйон імен в одній теці незручний;
- **хеш — від нестисненого** вмісту: змінимо стиснення — імена лишаться.

## 3. Знімок

`backup.mjs`

```js
import { opendir, lstat, readlink, mkdir, writeFile, readFile, readdir, rename, symlink, chmod, utimes, unlink, open } from "node:fs/promises";
import path from "node:path";
import { ObjectStore } from "./objects.mjs";

async function* walk(root, skip, folder = "") {
  const names = [];
  for await (const { name } of await opendir(path.join(root, folder))) names.push(name);
  for (const name of names.sort()) {
    const relative = path.posix.join(folder, name);
    if (skip(relative)) continue;
    const info = await lstat(path.join(root, relative), { bigint: true });
    yield { relative, info };
    if (info.isDirectory()) yield* walk(root, skip, relative);
  }
}
const inside = (root, relative) => {
  const full = path.resolve(root, relative);
  if (!full.startsWith(path.resolve(root) + path.sep)) throw new RangeError(`unsafe path ${relative}`);
  return full;
};
export class Backup {
  constructor(folder) {
    this.folder = folder;
    this.objects = new ObjectStore(path.join(folder, "objects"));
    this.snapshots = path.join(folder, "snapshots");
  }
  async list() {
    const names = await readdir(this.snapshots).catch((error) => (error.code === "ENOENT" ? [] : Promise.reject(error)));
    return names.filter((name) => name.endsWith(".json")).map((name) => name.slice(0, -5)).sort();
  }
  async read(name) {
    return JSON.parse(await readFile(path.join(this.snapshots, `${name}.json`), "utf8"));
  }
  async create(source, name, { skip = () => false } = {}) {
    if (!/^[\w-]+$/.test(name)) throw new RangeError(`bad snapshot name ${name}`);
    if ((await this.list()).includes(name)) throw new Error(`snapshot ${name} exists`);
    const previous = (await this.list()).at(-1);
    const known = new Map(previous ? (await this.read(previous)).map((entry) => [entry.path, entry]) : []);
    const stats = { files: 0, read: 0, stored: 0, problems: [] };
    const entries = [];
    for await (const { relative, info } of walk(source, skip)) {
      const entry = { path: relative, mode: Number(info.mode & 0o777n), mtime: String(info.mtimeNs) };
      const full = path.join(source, relative);
      try {
        if (info.isDirectory()) entry.kind = "folder";
        else if (info.isSymbolicLink()) Object.assign(entry, { kind: "link", target: await readlink(full) });
        else if (info.isFile()) {
          const old = known.get(relative);
          const mark = `${info.size}:${info.mtimeNs}:${info.ctimeNs}:${info.ino}`;
          Object.assign(entry, { kind: "file", mark });
          stats.files++;
          if (old?.mark === mark && (await this.objects.has(old.hash))) Object.assign(entry, { hash: old.hash, size: old.size });
          else {
            const { hash, size, fresh } = await this.objects.put(full);
            Object.assign(entry, { hash, size });
            stats.read++;
            stats.stored += fresh;
          }
        } else continue;
        entries.push(entry);
      } catch (error) {
        if (error.code === "ENOSPC") throw error;
        stats.problems.push(`${error.code ?? error.message} ${relative}`);
      }
    }
    await this.#save(name, entries);
    return stats;
  }
  async #save(name, entries) {
    await mkdir(this.snapshots, { recursive: true });
    const draft = path.join(this.snapshots, `${crypto.randomUUID()}.tmp`);
    await writeFile(draft, JSON.stringify(entries), { flag: "wx", flush: true });
    await rename(draft, path.join(this.snapshots, `${name}.json`));
    await using folder = await open(this.snapshots);
    await folder.sync();
  }
  async restore(name, target) {
    const entries = await this.read(name);
    await mkdir(target);
    const time = (entry) => Number(BigInt(entry.mtime) / 1_000_000n) / 1000;
    for (const entry of entries) {
      const full = inside(target, entry.path);
      if (entry.kind === "folder") await mkdir(full);
      if (entry.kind === "file") await this.objects.copyTo(entry.hash, full);
    }
    for (const entry of entries) if (entry.kind === "link") await symlink(entry.target, inside(target, entry.path));
    for (const entry of entries.toReversed()) {
      if (entry.kind === "link") continue;
      const full = inside(target, entry.path);
      await utimes(full, time(entry), time(entry));
      await chmod(full, entry.mode);
    }
    return entries.length;
  }
  async difference(from, to) {
    const [a, b] = await Promise.all([from, to].map(async (name) => new Map((await this.read(name)).filter(({ kind }) => kind === "file").map((entry) => [entry.path, entry.hash]))));
    return {
      added: [...b.keys()].filter((key) => !a.has(key)),
      removed: [...a.keys()].filter((key) => !b.has(key)),
      changed: [...b].filter(([key, hash]) => a.has(key) && a.get(key) !== hash).map(([key]) => key),
    };
  }
  async #used() {
    const used = new Set();
    for (const name of await this.list()) for (const { hash } of await this.read(name)) if (hash) used.add(hash);
    return used;
  }
  async verify() {
    const bad = [];
    for (const hash of await this.#used()) if (!(await this.objects.verify(hash).catch(() => false))) bad.push(hash);
    return bad;
  }
  async forget(name) {
    await this.read(name);
    await unlink(path.join(this.snapshots, `${name}.json`));
  }
  async prune() {
    const used = await this.#used();
    let removed = 0;
    for (const entry of await readdir(this.objects.folder, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const full = path.join(entry.parentPath, entry.name);
      if (used.has(path.basename(entry.parentPath) + entry.name)) continue;
      await unlink(full);
      removed++;
    }
    return removed;
  }
}
```

На що подивитися:

- **Мітка** (розмір, час, `ctime`, inode) дозволяє не читати незмінного. `ctime` ловить навіть того, хто повернув старий `mtime`.
- Один файл не прочитався — копія **триває**, а проблему сказано вголос. Мовчати не можна: людина вважатиме, що файл збережено. Виняток — `ENOSPC`: сховище повне, далі йти нема куди, знімка не буде.
- **Посилання створюють після файлів**: інакше запис міг би піти крізь посилання за межі теки.
- **Права й часи — наприкінці й від глибших до верхніх**: створення файлу змінює час теки, а в теку «лише для читання» нічого не покладеш.
- Відновлюють у **нову** теку: `mkdir` без `recursive` не дасть затерти наявне.

## 4. У ділі

```js
import { mkdir, writeFile, rename, symlink, chmod, readFile, readdir, stat, rm } from "node:fs/promises";
import { Backup } from "./backup.mjs";

await mkdir("work/photos", { recursive: true });
for (let i = 0; i < 20; i++) await writeFile(`work/photos/${i}.raw`, `photo ${i} `.repeat(1000));
await writeFile("work/copy.raw", "photo 3 ".repeat(1000));
await writeFile("work/run.sh", "echo hi", { mode: 0o755 });
await symlink("photos/1.raw", "work/best");
await chmod("work/photos", 0o555);

const backup = new Backup("store");
console.log("day 1", await backup.create("work", "day1"));
await chmod("work/photos", 0o755);
await writeFile("work/photos/5.raw", "edited");
await rename("work/photos/6.raw", "work/photos/moved.raw");
await rm("work/run.sh");
console.log("day 2", await backup.create("work", "day2"));
console.log("day 3", await backup.create("work", "day3"));
console.log(await backup.difference("day1", "day2"));

console.log("restored:", await backup.restore("day1", "back"), (await readFile("back/best", "utf8")).slice(0, 7), ((await stat("back/run.sh")).mode & 0o777).toString(8), ((await stat("back/photos")).mode & 0o777).toString(8));
await chmod("back/photos", 0o755);
console.log("damaged:", (await backup.verify()).length);
await backup.forget("day1");
console.log("pruned:", await backup.prune(), "| damaged:", (await backup.verify()).length, "| left:", await backup.list(), (await readdir("work/photos")).length);
```

```text
day 1 { files: 22, read: 22, stored: 21, problems: [] }
day 2 { files: 21, read: 2, stored: 1, problems: [] }
day 3 { files: 21, read: 0, stored: 0, problems: [] }
{
  added: [ 'photos/moved.raw' ],
  removed: [ 'photos/6.raw', 'run.sh' ],
  changed: [ 'photos/5.raw' ]
}
restored: 24 photo 1 755 555
damaged: 0
pruned: 2 | damaged: 0 | left: [ 'day2', 'day3' ] 20
```

Перший день: 22 файли, а збережено 21 — `copy.raw` збігся з `3.raw`. Другий: перенесений файл **прочитали** (мітка під новим іменем невідома), але не зберегли. Третій: не прочитали нічого.

Після `forget` чистка стерла лише те, на що ніхто більше не посилається. Це збирання сміття — та сама ідея, що в `git gc`.

## 5. Тести

`backup.test.mjs`

```js
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile, readFile, readdir, stat, utimes, chmod } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Backup } from "./backup.mjs";

let root;
const at = (...parts) => path.join(root, ...parts);
beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "backup-"));
  await mkdir(at("work", "sub"), { recursive: true });
});
afterEach(() => rm(root, { recursive: true, force: true }));

test("random trees come back byte for byte", async () => {
  let seed = 11;
  const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
  const files = new Map();
  for (let i = 0; i < 40; i++) {
    const name = `${random(2) ? "sub/" : ""}файл ${i}`;
    const bytes = Buffer.from(Array.from({ length: random(3000) }, () => random(256)));
    files.set(name, bytes);
    await writeFile(at("work", name), bytes);
  }
  const backup = new Backup(at("store"));
  await backup.create(at("work"), "one");
  await backup.restore("one", at("back"));
  for (const [name, bytes] of files) assert.ok(bytes.equals(await readFile(at("back", name))));
  assert.equal((await readdir(at("back"), { recursive: true })).length, files.size + 1);
});
test("a change with the old time and size is noticed", async () => {
  await writeFile(at("work", "a"), "111");
  await utimes(at("work", "a"), 5, 5);
  const backup = new Backup(at("store"));
  await backup.create(at("work"), "one");
  await writeFile(at("work", "a"), "222");
  await utimes(at("work", "a"), 5, 5);
  await backup.create(at("work"), "two");
  assert.deepEqual((await backup.difference("one", "two")).changed, ["a"]);
});
test("damage is found and never restored silently", async () => {
  await writeFile(at("work", "a"), "x".repeat(1000));
  const backup = new Backup(at("store"));
  await backup.create(at("work"), "one");
  const [{ hash }] = (await backup.read("one")).filter(({ kind }) => kind === "file");
  const other = at("work", "b");
  await writeFile(other, "y".repeat(1000));
  const wrong = await backup.objects.put(other);
  await writeFile(backup.objects.path(hash), await readFile(backup.objects.path(wrong.hash)));
  assert.deepEqual(await backup.verify(), [hash]);
  await assert.rejects(backup.restore("one", at("back")), /damaged/);
});
test("an unreadable file is reported, the rest is saved", { skip: process.getuid?.() === 0 }, async () => {
  await writeFile(at("work", "a"), "1");
  await writeFile(at("work", "b"), "2");
  await chmod(at("work", "a"), 0);
  const { problems } = await new Backup(at("store")).create(at("work"), "one");
  assert.deepEqual(problems, ["EACCES a"]);
});
test("a failure in the middle leaves older snapshots whole", async () => {
  await writeFile(at("work", "a"), "1");
  const backup = new Backup(at("store"));
  await backup.create(at("work"), "one");
  await writeFile(at("work", "a"), "2");
  const real = backup.objects.put.bind(backup.objects);
  backup.objects.put = async (file) => {
    await real(file);
    throw Object.assign(new Error("disk is full"), { code: "ENOSPC" });
  };
  await assert.rejects(backup.create(at("work"), "two"), { code: "ENOSPC" });
  assert.deepEqual(await backup.list(), ["one"]);
  assert.deepEqual(await backup.verify(), []);
});
test("a hostile snapshot cannot write outside", async () => {
  const backup = new Backup(at("store"));
  await backup.create(at("work"), "one");
  await writeFile(at("store", "snapshots", "evil.json"), JSON.stringify([{ path: "../escaped", kind: "folder", mode: 0o755, mtime: "0" }]));
  await assert.rejects(backup.restore("evil", at("back")), RangeError);
  await assert.rejects(stat(at("escaped")), { code: "ENOENT" });
});
```

```bash
node --test --test-reporter=tap backup.test.mjs | grep -E "^(ok|not ok)|^# (pass|fail)"
```

```text
ok 1 - random trees come back byte for byte
ok 2 - a change with the old time and size is noticed
ok 3 - damage is found and never restored silently
ok 4 - an unreadable file is reported, the rest is saved
ok 5 - a failure in the middle leaves older snapshots whole
ok 6 - a hostile snapshot cannot write outside
# pass 6
# fail 0
```

## 6. Чого бракує до справжнього

- **Шматки замість файлів.** Змінили байт у диску віртуальної машини на 50 ГБ — зберігаємо все заново. Restic і Borg ріжуть файл на частини за **вмістом** (межа там, де ковзний хеш має певний вигляд), тож вставка на початку зсуває лише один шматок.
- **Шифрування.** Копію тримають на чужому диску. Шифрують після стиснення, з автентифікацією ([[10 Криптографія і стиснення]]).
- **Одночасні запуски.** `prune` під час `create` зітре щойно записані, ще ніким не згадані об'єкти. Потрібен замок або «не чіпати молодших за добу».
- **Узгодженість.** Файли читаємо по черзі, а програми їх змінюють. Базу даних копіюють **її власним** засобом або зі знімка файлової системи.
- **Перевірка відновленням.** Копія, з якої ніколи не відновлювали, — припущення. Раз на місяць — `restore` і порівняння.

## Ключовий приклад: чому копії виявилося замало

Сервер зламали, файли зашифровано. Копії лежали на під'єднаному диску — зашифровано й їх.

**Спосіб 1 — перелічити біди.** Помилкове видалення, смерть диска, пожежа, зловмисник. Копія на тому самому комп'ютері рятує лише від першої, почасти другої.

**Спосіб 2 — правило 3-2-1.** Три копії, два види носіїв, одна — деінде. До нього додають: одна — така, що її **не можна змінити** навіть із вашими ключами.

**Спосіб 3 — спитати, скільки втратите.** Копія раз на добу — втрата до доби роботи. Відновлення 2 ТБ каналом 100 Мбіт/с:

```js
const hours = (2e12 * 8) / 100e6 / 3600;
console.log(hours.toFixed(1), "hours");
```

```text
44.4 hours
```

Майже дві доби без служби — інколи це важливіше за саму копію.

**Урок:** резервна копія — не файли, а **здатність відновитися**: за відомий час, після відомої біди, перевірена ділом.

## Кілька способів зрозуміти

- **Гардероб.** Пальто висить один раз, номерків — скільки завгодно. Знімок — жменька номерків.
- **Бібліотека й каталог.** Книги не дублюють; кожен рік друкують новий каталог.
- **Git без гілок.** Об'єкти, дерева, збирання сміття — ті самі.

## Передбачте

1. Перейменували теку з 10 ГБ. Скільки додасть нова копія?

*Міркування:* місця — лише новий знімок; часу — прочитати 10 ГБ, бо мітки прив'язано до шляху.

2. Два різні файли з однаковим SHA-256.

*Міркування:* на практиці не трапляється: ймовірність мізерна, а навмисно ніхто не вміє.

3. Стерли файл з `objects/`. Що помітить?

*Міркування:* `verify` і `restore`. А наступний `create` запише його знову, якщо файл у теці ще є: для того й перевірка `has`.

## Типові помилки

| Помилка | Наслідок |
|---|---|
| спершу знімок, потім об'єкти | збій — знімок в нікуди |
| довіряти лише `mtime` | пропущені зміни |
| проковтнути `EACCES` | «копія є», а файлу немає |
| копія поряд з оригіналом | гине разом |
| ніколи не відновлювати | дізнаєтеся в найгірший день |

## Шпаргалка

- Об'єкт: ім'я = хеш; незмінний.
- Знімок: дерево імен → хеші; пишуть останнім, атомарно.
- Чистка: позначити все зі знімків, стерти решту.
- 3-2-1 і перевірка відновленням.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Де зберігаються імена файлів?

**2.** Чому порожні файли займають один об'єкт на всіх?

**3.** Що станеться, якщо процес убито під час `put`?

### Рівень 2. Розуміння

**4.** Чому хеш обчислюють не від стиснених байтів?

**5.** Чому об'єкт пишуть через чернетку, хоча ніхто ще на нього не посилається?

**6.** Чи безпечно копіювати сховище, поки триває `create`?

### Рівень 3. Застосування

**7.** Вирішіть, які знімки лишити: 7 останніх днів і по одному на місяць.

```js
const keep = (names, days = 7) => {
  const sorted = names.toSorted().reverse();
  const months = new Map();
  for (const name of sorted) months.set(name.slice(0, 7), months.get(name.slice(0, 7)) ?? name);
  return [...new Set([...sorted.slice(0, days), ...months.values()])].sort();
};
const names = Array.from({ length: 100 }, (_, i) => new Date(Date.UTC(2026, 8, 1 + i)).toISOString().slice(0, 10));
console.log(keep(names, 3));
```

**8.** Оцініть обсяг: тека 10 ГБ, щодня змінюється 1 %, рік.

```js
const [full, daily] = [10, 10 * 0.01];
console.log("full copies:", full * 365, "GB | deduplicated:", full + daily * 364, "GB");
```

**9.** Поріжте дані за вмістом так, щоб вставка на початку не змінила решти шматків.

```js
import { createHash } from "node:crypto";

const chunks = (bytes, window = 32, mask = 0x3ff) => {
  const parts = [];
  let [sum, start] = [0, 0];
  for (let i = 0; i < bytes.length; i++) {
    sum = (Math.imul(sum, 31) + bytes[i]) | 0;
    if (i >= window) sum = (sum - Math.imul(bytes[i - window], POWER)) | 0;
    if (i - start >= 256 && ((sum >>> 10) & mask) === 0) {
      parts.push(bytes.subarray(start, i + 1));
      start = i + 1;
    }
  }
  return [...parts, bytes.subarray(start)];
};
const POWER = Array.from({ length: 32 }).reduce((power) => Math.imul(power, 31), 1);
const names = (bytes) => new Set(chunks(bytes).map((part) => createHash("sha256").update(part).digest("hex")));
let seed = 3;
const data = Buffer.from(Array.from({ length: 200_000 }, () => (seed = (seed * 48271) % 2147483647) & 255));
const before = names(data);
const after = names(Buffer.concat([Buffer.from("inserted"), data]));
const fixed = (bytes) => new Set(Array.from({ length: Math.ceil(bytes.length / 1024) }, (_, i) => createHash("sha256").update(bytes.subarray(i * 1024, (i + 1) * 1024)).digest("hex")));
const shared = (a, b) => `${[...b].filter((hash) => a.has(hash)).length} of ${b.size}`;
console.log("by content:", shared(before, after), "| fixed size:", shared(fixed(data), fixed(Buffer.concat([Buffer.from("inserted"), data]))));
```

### Відповіді

1. Лише у знімках; об'єкти імен не знають.

2. Вміст однаковий, хеш теж.

3. Лишиться `*.tmp`. Він ні на що не впливає, `prune` його прибере.

4. Інша версія чи рівень стиснення дали б інші байти для того самого вмісту, і дублікатів не впізнали б.

5. Інакше після збою під правильним іменем лежала б половина, а наступна копія побачила б «уже є».

6. Так, якщо копіювати **спершу знімки, тоді об'єкти**: усе, на що посилається знімок, записано раніше за нього.

7. Вивід:

   ```text
   [
     '2026-09-30',
     '2026-10-31',
     '2026-11-30',
     '2026-12-07',
     '2026-12-08',
     '2026-12-09'
   ]
   ```

   Від кожного місяця — найновіший. Решту `forget`, тоді один `prune`.

8. `full copies: 3650 GB | deduplicated: 46.4 GB` — 46 ГБ замість 3,6 ТБ; до того ж стиснення.

9. `by content: 151 of 152 | fixed size: 0 of 196` — межу визначають лише останні 32 байти, тож після вставки вона «впізнає» ті самі місця. Зі сталим розміром зсувається все.
