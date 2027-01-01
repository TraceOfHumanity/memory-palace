# Записати так, щоб не втратити

Світло зникає посеред збереження. Двоє зберігають одночасно. Диск заповнився на останньому кілобайті. Програма, написана «звичайно», у кожному з цих випадків **тихо втрачає дані**. Тут — три прийоми, на яких стоять бази даних: заміна цілком, журнал і замок. Їх можна написати за вечір, а от зрозуміти, проти чого кожен, — важливіше.

Пов'язані нотатки: [02-reading-and-writing-files.md](02-reading-and-writing-files.md), [07-links-and-renames.md](07-links-and-renames.md), [06-binary-formats.md](../buffers/06-binary-formats.md), [[16 Журнал і WAL]], [[Файлова система Node.js — зміст]].

---

## 1. Проти чого боремося

| Біда | Що видно потім | Ліки |
|---|---|---|
| програма впала посеред запису | половина файлу | чернетка + `rename` |
| зникло живлення | порожній або старий файл | те саме + `fsync` |
| двоє пишуть одночасно | зміна одного зникла | черга, замок, версія |
| диск повний | `ENOSPC`, обрізаний файл | чернетка: старий цілий |
| диск збрехав, біт перевернувся | тихе сміття | контрольна сума |

Спершу вирішіть, **від чого** захищаєтеся. Кеш картинок не потребує нічого, рахунки — усього.

## 2. Заміна цілком

`atomic.mjs`

```js
import { open, rename, unlink, stat } from "node:fs/promises";
import path from "node:path";

const syncFolder = async (folder) => {
  if (process.platform === "win32") return;
  await using handle = await open(folder);
  await handle.sync();
};
export const writeAtomic = async (target, data, { durable = true } = {}) => {
  const draft = `${target}.${crypto.randomUUID()}.tmp`;
  const mode = await stat(target).then((info) => info.mode & 0o777, () => 0o644);
  try {
    {
      await using file = await open(draft, "wx", mode);
      await file.writeFile(data);
      if (durable) await file.sync();
    }
    await rename(draft, target);
  } catch (error) {
    await unlink(draft).catch(() => {});
    throw error;
  }
  if (durable) await syncFolder(path.dirname(target));
};
```

Чому кожен рядок на своєму місці:

1. **Чернетка поруч** — `rename` працює лише в межах диска; `wx` і випадкове ім'я — щоб двоє не писали в одну.
2. **`sync` до `rename`.** Ядро має право записати на диск зміну імені **раніше** за дані. Зникне живлення — і під правильним ім'ям порожній файл.
3. **`rename`** — мить, коли нове стає дійсним.
4. **`sync` теки** — саме перейменування теж лежить у кеші.
5. **`unlink` чернетки** на помилці: інакше повний диск наповниться ще й обрубками.

Перевіримо вбивством у випадкову мить:

`writer.mjs`

```js
import { writeAtomic } from "./atomic.mjs";
import { writeFile } from "node:fs/promises";

const save = process.argv[2] === "atomic" ? (path, data) => writeAtomic(path, data, { durable: false }) : writeFile;
console.log("ready");
for (let i = 1; ; i++) await save("state.json", JSON.stringify({ i, body: String(i % 10).repeat(3_000_000) }));
```

```js
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile, writeFile, readdir } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";

for (const mode of ["plain", "atomic"]) {
  let broken = 0;
  for (let round = 0; round < 15; round++) {
    await writeFile("state.json", "{}");
    const child = spawn(process.execPath, ["writer.mjs", mode]);
    await once(child.stdout, "data");
    await sleep(20 + round * 3);
    child.kill("SIGKILL");
    await once(child, "close");
    try {
      JSON.parse(await readFile("state.json", "utf8"));
    } catch {
      broken++;
    }
  }
  console.log(mode.padEnd(7), "some files are broken:", broken > 0);
}
console.log("drafts left behind:", (await readdir(".")).some((name) => name.endsWith(".tmp")));
```

```text
plain   some files are broken: true
atomic  some files are broken: false
drafts left behind: true
```

Чернетки після вбивства лишаються: прибрати нікому. Тож під час запуску старі `*.tmp` стирають.

Втрату живлення так не перевірити: убивство процесу не чіпає кеша ядра. Що `fsync` справді потрібен, доводять на віртуальних машинах, вимикаючи їх.

## 3. Ціна `fsync`

`fsync` чекає на пристрій: від часток мілісекунди на швидкому SSD до десятків на звичайному диску. Тому:

- не на кожен рядок, а **гуртом**: зібрали записи кількох клієнтів, один `fsync`, усім відповіли «збережено». Бази звуть це груповим комітом;
- `datasync()` пропускає зайві метадані;
- на macOS `fsync` за документацією системи лише передає дані диску, а справжнє скидання — окрема команда `F_FULLFSYNC`; libuv викликає саме її.

**Помилку `fsync` не повторюють.** Ядро могло вже позначити ті сторінки чистими, і друге «успішно» нічого не означає. Правильно — вважати запис невдалим і почати з чернетки наново.

## 4. Журнал: дописувати замість переписувати

Файл на 100 МБ, змінюється одне поле. Заміна цілком — 100 МБ щоразу. Інший шлях: **лише дописувати** зміни, а стан відтворювати, прочитавши їх від початку.

Чому дописування безпечніше? Старого ніхто не чіпає: збій псує хіба що **хвіст**. Лишається його впізнати, тож кожен запис має довжину й суму:

```text
[довжина u32][CRC-32 u32][дані] [довжина][CRC][дані] …
```

`journal.mjs`

```js
import { open } from "node:fs/promises";
import { crc32 } from "node:zlib";

const HEAD = 8;
const frame = (value) => {
  const body = Buffer.from(JSON.stringify(value));
  const head = Buffer.alloc(HEAD);
  head.writeUInt32BE(body.length, 0);
  head.writeUInt32BE(crc32(body), 4);
  return Buffer.concat([head, body]);
};
export class Journal {
  #file;
  #queue = [];
  #running = null;
  syncs = 0;
  static async open(path, apply) {
    const journal = new Journal();
    journal.#file = await open(path, "a+");
    const bytes = await journal.#file.readFile();
    let at = 0;
    while (at + HEAD <= bytes.length) {
      const end = at + HEAD + bytes.readUInt32BE(at);
      if (end > bytes.length) break;
      const body = bytes.subarray(at + HEAD, end);
      if (crc32(body) !== bytes.readUInt32BE(at + 4)) break;
      apply(JSON.parse(body));
      at = end;
    }
    journal.cut = bytes.length - at;
    if (journal.cut) await journal.#file.truncate(at);
    return journal;
  }
  append(value) {
    const { promise, resolve, reject } = Promise.withResolvers();
    this.#queue.push({ bytes: frame(value), resolve, reject });
    this.#running ??= this.#drain();
    return promise;
  }
  async #drain() {
    await null;
    while (this.#queue.length) {
      const group = this.#queue.splice(0);
      try {
        await this.#file.appendFile(Buffer.concat(group.map(({ bytes }) => bytes)));
        await this.#file.sync();
        this.syncs++;
        for (const { resolve } of group) resolve();
      } catch (error) {
        for (const { reject } of [...group, ...this.#queue.splice(0)]) reject(error);
      }
    }
    this.#running = null;
  }
  async close() {
    await this.#running;
    await this.#file.close();
  }
}
```

```js
import { readFile, writeFile } from "node:fs/promises";
import { Journal } from "./journal.mjs";

const load = async (path) => {
  const state = {};
  const journal = await Journal.open(path, ([key, value]) => (state[key] = value));
  return { state, journal };
};
const first = await load("db");
await Promise.all(Array.from({ length: 100 }, (_, i) => first.journal.append([`k${i % 10}`, i])));
console.log("100 promises,", first.journal.syncs, "sync");
await first.journal.close();

const whole = await readFile("db");
const outcomes = new Set();
for (let cut = whole.length - 30; cut < whole.length; cut++) {
  await writeFile("cut", whole.subarray(0, cut));
  const { state, journal } = await load("cut");
  await journal.append(["after", true]);
  await journal.close();
  const again = await load("cut");
  outcomes.add(`${again.state.k0} ${again.state.after} extra:${again.journal.cut}`);
  await again.journal.close();
}
console.log([...outcomes]);
```

```text
100 promises, 1 sync
[ '90 true extra:0' ]
```

Обрубаний хвіст упізнано в **кожному** з тридцяти місць, відрізано, і далі можна писати. Якби хвоста не відрізали, новий запис ліг би після сміття, і при наступному запуску його не знайшли б.

Сто обіцянок — один `fsync`: це й є груповий коміт. А обіцянка виконується **після** нього: «збережено» означає збережено.

Журнал росте, тож час від часу пишуть **знімок** стану (через `writeAtomic`) і починають журнал наново. Порядок: спершу надійний знімок, тоді новий журнал.

## 5. Двоє одночасно

У межах процесу — черга (нотатка 02). Між процесами потрібне щось, що бачать обидва. Найпростіше — файл-замок через `wx`:

`lock.mjs`

```js
import { writeFile, readFile, unlink } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch ({ code }) {
    return code === "EPERM";
  }
};
export const lock = async (path, { timeout = 5000 } = {}) => {
  const until = Date.now() + timeout;
  for (;;) {
    try {
      await writeFile(path, String(process.pid), { flag: "wx" });
      return { [Symbol.asyncDispose]: () => unlink(path) };
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
    const owner = Number(await readFile(path, "utf8").catch(() => ""));
    if (Date.now() > until) throw new Error(`locked by ${owner || "someone"}${owner && !alive(owner) ? ", who is dead" : ""}`);
    await sleep(2 + Math.random() * 8);
  }
};
```

`adder.mjs`

```js
import { readFile, writeFile } from "node:fs/promises";
import { lock } from "./lock.mjs";

for (let i = 0; i < 25; i++) {
  await using held = process.argv[2] === "lock" ? await lock("count.lock", { timeout: 20000 }) : null;
  const count = Number(await readFile("count", "utf8"));
  await writeFile("count", String(count + 1));
}
```

```js
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile, writeFile } from "node:fs/promises";

for (const mode of ["none", "lock"]) {
  await writeFile("count", "0");
  await Promise.all([1, 2, 3, 4].map(() => once(spawn(process.execPath, ["adder.mjs", mode]), "close")));
  const count = Number(await readFile("count", "utf8"));
  console.log(mode, mode === "lock" ? count : `lost some: ${count < 100}`);
}
```

```text
none lost some: true
lock 100
```

Вада такого замка: власник помер — замок лишився. «Зняти замок мерця» здається легким, та двоє можуть побачити мерця водночас, перший зніме й візьме новий, а другий зніме вже **живий**. До того ж номер процесу система видасть комусь іншому. Тому код вище не знімає, а **повідомляє**.

Надійніші варіанти: замок ядра (`flock`), який зникає разом із процесом, — у Node вбудованого немає; база, що вже все це вміє. SQLite — один файл, транзакції, кілька процесів ([[SQLite — зміст]]). Якщо ви дописали до свого сховища третій запобіжник, найімовірніше, час узяти її.

## 6. Без замка: версія

Часто простіше не забороняти, а **помітити** чужу зміну:

```js
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";

const version = (text) => createHash("sha256").update(text).digest("hex").slice(0, 8);
const open = async () => {
  const text = await readFile("doc", "utf8");
  return { text, version: version(text) };
};
const save = async (text, basedOn) => {
  const now = await open();
  if (now.version !== basedOn) return { conflict: now.text };
  await writeFile("doc", text);
  return "saved";
};
await writeFile("doc", "draft");
const [ann, bob] = [await open(), await open()];
console.log(await save("by Ann", ann.version), await save("by Bob", bob.version));
```

```text
saved { conflict: 'by Ann' }
```

Боб дізнався, що документ змінився, замість мовчки стерти роботу Енн. Між перевіркою й записом лишилася щілина: у межах процесу її закриває черга, між процесами — замок. Той самий прийом у HTTP зветься `If-Match` ([[15 HTTP — кеш, cookie й з'єднання]]).

## Ключовий приклад: кошик покупок і три рівні

Крамничка на одному сервері тримає замовлення у файлі.

**Спосіб 1 — `writeFile` усього масиву.** Тисяча замовлень, кожне — перезапис усього; два одночасні — одне загублено; збій — загублено всі.

**Спосіб 2 — черга + `writeAtomic`.** Збій більше не страшний, одночасність теж. Ціна: 1000 замовлень по 1 КБ — мегабайт на **кожне** нове, і `fsync`.

**Спосіб 3 — журнал.** Один кілобайт на замовлення.

```js
const size = 1000;
const orders = 1000;
console.log("rewrite everything:", ((orders * (orders + 1)) / 2 * size) / 1e6, "MB");
console.log("journal:", (orders * (size + 8)) / 1e6, "MB");
```

```text
rewrite everything: 500.5 MB
journal: 1.008 MB
```

П'ятсот мегабайтів проти одного.

**Урок:** спершу назвіть біду, тоді ліки. І пам'ятайте, що на кінці цього шляху — база даних, яку вже написали й перевірили.

## Кілька способів зрозуміти

- **Чернетка — новий підпис на договорі.** Доки не підписали, діє старий; половини підпису не буває.
- **Журнал — касова книга.** Не стирають, лише дописують; обірваний останній рядок закреслюють.
- **Замок — ключ від вбиральні на гачку.** Хтось пішов із ключем — чекають усі.

## Передбачте

1. Прибрали `sync` із `writeAtomic`. Програма падає (не живлення). Дані цілі?

*Міркування:* так: вони в ядрі. `sync` — лише від збою системи.

2. Дві програми одночасно `writeAtomic` той самий файл.

*Міркування:* файл буде цілим — чийсь один. Загублену зміну атомарність не лікує.

3. У журналі зіпсовано запис посередині, а не в кінці.

*Міркування:* наш читач зупиниться на ньому й **відріже** все після. Це не обрив, а ушкодження диска; обережніша програма відмовилася б стартувати.

## Типові помилки

| Помилка | Наслідок |
|---|---|
| `rename` без `sync` | порожній файл після збою живлення |
| чернетка зі сталим ім'ям `file.tmp` | двоє пишуть в одну |
| «збережено» до `fsync` | обіцянка без покриття |
| повторити `fsync` після помилки | хибний успіх |
| зняти чужий замок за часом | двоє всередині |

## Шпаргалка

- Чернетка `wx` → `sync` → `rename` → `sync` теки.
- Часті дрібні зміни — журнал із довжиною й сумою; обрізати хвіст при старті.
- Одночасність: черга → версія → замок → база.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що гарантує `rename`, а чого ні?

**2.** Навіщо в записі журналу довжина, якщо є `\n`?

**3.** Чому чернетку відкривають із `wx`?

### Рівень 2. Розуміння

**4.** Чому груповий коміт збільшує пропускну здатність, майже не сповільнюючи окремого запису?

**5.** Журнал видалили одразу після початку запису знімка. Що не так?

**6.** Чому перевірка `alive(pid)` не дає права зняти замок?

### Рівень 3. Застосування

**7.** Тримайте три останні версії файлу.

```js
import { rename, writeFile, readFile, copyFile } from "node:fs/promises";

const ignoreMissing = (error) => {
  if (error.code !== "ENOENT") throw error;
};
const saveWithHistory = async (path, data, keep = 3) => {
  for (let i = keep - 1; i >= 1; i--) await rename(`${path}.${i}`, `${path}.${i + 1}`).catch(ignoreMissing);
  await copyFile(path, `${path}.1`).catch(ignoreMissing);
  await writeFile(`${path}.tmp`, data);
  await rename(`${path}.tmp`, path);
};
for (let i = 1; i <= 6; i++) await saveWithHistory("doc", `v${i}`);
console.log(await Promise.all(["doc", "doc.1", "doc.2", "doc.3"].map((name) => readFile(name, "utf8"))));
```

**8.** Під час старту оберіть: основний файл, а як зіпсований — запасний.

```js
import { readFile, writeFile } from "node:fs/promises";

const load = async (paths) => {
  const problems = [];
  for (const path of paths) {
    try {
      return { from: path, data: JSON.parse(await readFile(path, "utf8")), problems };
    } catch ({ code, name }) {
      problems.push(`${path}: ${code ?? name}`);
    }
  }
  throw new AggregateError(problems.map((text) => new Error(text)), "no usable file");
};
await writeFile("state", '{"a":');
await writeFile("state.1", '{"a":1}');
console.log(await load(["state", "state.1"]));
```

**9.** Додайте до журналу ущільнення: знімок і порожній журнал.

```js
import { writeFile, readFile, stat } from "node:fs/promises";
import { Journal } from "./journal.mjs";
import { writeAtomic } from "./atomic.mjs";

const openStore = async () => {
  const snapshot = await readFile("snap.json", "utf8").then(JSON.parse, (error) => (error.code === "ENOENT" ? { epoch: 0, state: {} } : Promise.reject(error)));
  const { state } = snapshot;
  let { epoch } = snapshot;
  let journal = await Journal.open(`log.${epoch}`, ([key, value]) => (state[key] = value));
  return {
    state,
    set: (key, value) => ((state[key] = value), journal.append([key, value])),
    size: async () => (await stat(`log.${epoch}`)).size,
    async compact() {
      await journal.close();
      await writeAtomic("snap.json", JSON.stringify({ epoch: epoch + 1, state }));
      journal = await Journal.open(`log.${++epoch}`, () => {});
    },
    close: () => journal.close(),
  };
};
const store = await openStore();
for (let i = 0; i < 50; i++) await store.set("x", i);
const before = await store.size();
await store.compact();
await store.set("y", 1);
console.log(before, "→", await store.size());
await store.close();
const again = await openStore();
console.log(again.state);
await again.close();
```

### Відповіді

1. Що побачать старе або нове. Не гарантує, що нове вже на диску.

2. З нею відразу ясно, чи прийшло все; а сума доводить, що це саме те. Роздільник без суми не відрізнить обрізане число `12` від `123`.

3. Щоб не писати в наявну — чужу чи підкладену посиланням.

4. `fsync` коштує однаково для одного й для ста записів. Поки триває попередній, нові однаково чекали б.

5. Збій посередині — і немає ні знімка, ні журналу. Спершу надійний знімок.

6. Номер могли видати іншому процесу; замок міг прийти з іншої машини чи контейнера; між перевіркою й зняттям замок міг узяти живий.

7. `[ 'v6', 'v5', 'v4', 'v3' ]` — поточний файл **копіюють**, а не перейменовують: інакше була б мить без нього.

8. `{ from: 'state.1', data: { a: 1 }, problems: [ 'state: SyntaxError' ] }` — про проблему кажуть вголос: тиха підміна сховала б, що диск псується.

9. Вивід:

   ```text
   790 → 15
   { x: 49, y: 1 }
   ```

   Знімок **сам каже**, який журнал до нього належить. Тому збій у будь-яку мить залишає пару, що збігається: або стара зі старою, або нова з новою. Старі `log.N` прибирають під час старту. Записи під час ущільнення тут треба притримати — це наступний крок.
