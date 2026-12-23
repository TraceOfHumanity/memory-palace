# SQLite з Node.js

У Node.js є вбудований модуль `node:sqlite` і перевірена бібліотека `better-sqlite3`. Обидва синхронні: запит виконується в тому самому потоці, поки не скінчиться. Ця нотатка — про вибір драйвера, перетворення типів, повторне використання запитів, винесення важкої роботи в потоки, Drizzle і тести.

Пов'язані нотатки: [[15 Транзакції і блокування|Транзакції]], [[03 Типи й спорідненість|Типи]], [[20 Проєктування схеми і міграції|Міграції]], [[24 SQLite у браузері|SQLite у браузері]], [[SQLite — зміст]].

---

## 1. Кілька способів зрозуміти драйвер

### Функція, а не служба

Запит — виклик функції на кілька мікросекунд, а не лист серверу. Чекати немає на що, тому `await` не потрібен.

### Вузька стійка

Потік один. Поки касир шукає щось 200 мс, черга стоїть. Короткі запити — швидка черга, довгі — окрема каса.

### Перекладач на кордоні

`INTEGER` ↔ `number` або `bigint`, `BLOB` ↔ `Uint8Array`, `NULL` ↔ `null`. Дат, логічних значень і JSON перекладач не знає.

### Готова форма

`prepare` — надрукований бланк. Друкують раз, заповнюють тисячі разів.

### Ключовий приклад чотирма способами

```js
import { DatabaseSync } from 'node:sqlite';
const db = new DatabaseSync('app.db');
db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000; CREATE TABLE notes (id INTEGER PRIMARY KEY, title TEXT NOT NULL) STRICT');
const add = db.prepare('INSERT INTO notes (title) VALUES (?) RETURNING id, title');
const byId = db.prepare('SELECT * FROM notes WHERE id = :id');
console.log({ ...add.get('First') });
console.log({ ...byId.get({ id: 1 }) }, byId.get({ id: 99 }));
```

```text
{ id: 1, title: 'First' }
{ id: 1, title: 'First' } undefined
```

1. **Функція**: результат уже є в наступному рядку.
2. **Стійка**: кожен виклик зайняв потік на мікросекунди.
3. **Перекладач**: відсутній рядок — `undefined`.
4. **Форма**: `add` і `byId` підготовлено один раз.

## 2. Який драйвер

| | `node:sqlite` | `better-sqlite3` |
|---|---|---|
| Встановлення | не потрібне | скомпільований модуль |
| Версія SQLite | разом із Node.js | разом із пакетом, зазвичай новіша |
| Стан | експериментальний у Node 24 | сталий |
| Транзакції | своя обгортка | `db.transaction(fn)` |
| Сеанси, авторизатор | є | немає |
| `pluck`, `raw`, `pragma()` | частково | є |

Інші: `bun:sqlite` (у Bun), `@libsql/client` (Turso, асинхронний, мережа), `sql.js` (WebAssembly у пам'яті). Старий `sqlite3` — асинхронний через пул потоків, для нових проєктів ні до чого.

Перевіряйте справжню версію: `SELECT sqlite_version()`.

```js
import Database from 'better-sqlite3';
const db = new Database(':memory:');
db.pragma('foreign_keys = ON');
db.exec('CREATE TABLE t (id INTEGER PRIMARY KEY, n INTEGER NOT NULL)');
const insert = db.prepare('INSERT INTO t (n) VALUES (?)');
const insertAll = db.transaction((items) => { for (const n of items) insert.run(n); return items.length; });
console.log(insertAll.immediate([1, 2, 3]));
try { insertAll([4, null]); } catch (error) { console.log(error.code); }
console.log(db.prepare('SELECT count(*) FROM t').pluck().get(), db.inTransaction);
```

```text
3
SQLITE_CONSTRAINT_NOTNULL
3 false
```

`db.transaction` сама робить `COMMIT` або `ROLLBACK`, а вкладена стає `SAVEPOINT`. Типово вона `DEFERRED` — для запису викликайте `.immediate(...)`. Асинхронну функцію давати не можна.

## 3. Методи

| Метод | Повертає |
|---|---|
| `db.exec(sql)` | нічого; кілька команд, без параметрів |
| `stmt.run(...)` | `{ changes, lastInsertRowid }` |
| `stmt.get(...)` | перший рядок або `undefined` |
| `stmt.all(...)` | масив |
| `stmt.iterate(...)` | рядки по одному |

`iterate` потрібен, коли результат не вміщується в пам'ять. Поки ітератор відкритий, триває читацька транзакція, тож між кроками не чекайте мережі.

```js
import { DatabaseSync } from 'node:sqlite';
const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE t (n INTEGER); WITH RECURSIVE i(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM i WHERE n < 100000) INSERT INTO t SELECT n FROM i');
let total = 0;
for (const { n } of db.prepare('SELECT n FROM t').iterate()) { if (n > 1000) break; total += n; }
console.log(total);
```

```text
500500
```

## 4. Типи

| SQLite | JavaScript |
|---|---|
| `INTEGER` до 2⁵³ | `number` |
| більші | `bigint`, якщо ввімкнено |
| `REAL` | `number` |
| `TEXT` | `string` |
| `BLOB` | `Uint8Array` / `Buffer` |
| `NULL` | `null` |

```js
import { DatabaseSync } from 'node:sqlite';
import Database from 'better-sqlite3';
const big = 2n ** 62n;
const core = new DatabaseSync(':memory:');
core.exec('CREATE TABLE t (n INTEGER)');
core.prepare('INSERT INTO t VALUES (?)').run(big);
try { core.prepare('SELECT n FROM t').get(); } catch (error) { console.log(error.code); }
const exact = core.prepare('SELECT n FROM t');
exact.setReadBigInts(true);
console.log(exact.get().n === big);
const better = new Database(':memory:');
better.exec('CREATE TABLE t (n INTEGER)');
better.prepare('INSERT INTO t VALUES (?)').run(big);
console.log(better.prepare('SELECT n FROM t').get().n === Number(big), better.prepare('SELECT n FROM t').safeIntegers().get().n === big);
```

```text
ERR_OUT_OF_RANGE
true
true true
```

`better-sqlite3` мовчки округлює, `node:sqlite` кидає помилку. Для великих зовнішніх номерів — `bigint` або `TEXT`.

- `true` — помилка; об'єкт і `Date` — помилка або, якщо стоять першими, набір іменованих параметрів, і тоді пишеться `NULL`. Перетворюйте самі (`Number(flag)`, `date.toISOString()`, `JSON.stringify(data)`).
- `undefined`: `node:sqlite` кидає помилку, `better-sqlite3` пише `NULL`.
- **Забутий** позиційний параметр у `node:sqlite` мовчки стає `NULL`. Обмеження `NOT NULL` і іменовані параметри це ловлять.

## 5. Помилки

```js
import { DatabaseSync } from 'node:sqlite';
const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, age INTEGER CHECK (age > 0)) STRICT');
const insert = db.prepare('INSERT INTO users (email, age) VALUES (?, ?)');
insert.run('a@x.com', 20);
const names = { 2067: 'unique', 1299: 'not null', 275: 'check', 787: 'foreign key', 5: 'busy' };
for (const row of [['a@x.com', 1], [null, 1], ['b@x.com', -1]]) {
  try { insert.run(...row); } catch (error) { console.log(error.errcode, names[error.errcode], '|', error.message); }
}
```

```text
2067 unique | UNIQUE constraint failed: users.email
1299 not null | NOT NULL constraint failed: users.email
275 check | CHECK constraint failed: age > 0
```

У `better-sqlite3` те саме в `error.code`: `SQLITE_CONSTRAINT_UNIQUE`, `SQLITE_BUSY`. Перетворюйте на помилки застосунку (409, 400) в одному місці й не показуйте тексту користувачеві.

## 6. Шар доступу

```js
export function createNotes(db) {
  const sql = {
    add: db.prepare('INSERT INTO notes (title, tags) VALUES (:title, :tags) RETURNING *'),
    page: db.prepare('SELECT * FROM notes WHERE id > :after ORDER BY id LIMIT :limit'),
    byIds: db.prepare('SELECT * FROM notes WHERE id IN (SELECT value FROM json_each(:ids)) ORDER BY id'),
  };
  const toNote = (row) => ({ id: row.id, title: row.title, tags: JSON.parse(row.tags), createdAt: new Date(row.created_at) });
  return {
    add: ({ title, tags = [] }) => toNote(sql.add.get({ title, tags: JSON.stringify(tags) })),
    page: ({ after = 0, limit = 20 } = {}) => sql.page.all({ after, limit }).map(toNote),
    byIds: (ids) => sql.byIds.all({ ids: JSON.stringify(ids) }).map(toNote),
  };
}
```

```js
import { DatabaseSync } from 'node:sqlite';
import { createNotes } from './repo.js';
const db = new DatabaseSync(':memory:');
db.exec("CREATE TABLE notes (id INTEGER PRIMARY KEY, title TEXT NOT NULL, tags TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(tags)), created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))) STRICT");
const notes = createNotes(db);
notes.add({ title: 'One', tags: ['a', 'b'] });
notes.add({ title: 'Two' });
notes.add({ title: 'Three' });
console.log(notes.page({ after: 1, limit: 5 }).map((n) => n.title), notes.byIds([1, 3]).map((n) => n.title));
const first = notes.byIds([1])[0];
console.log(first.tags, first.createdAt instanceof Date);
```

```text
[ 'Two', 'Three' ] [ 'One', 'Three' ]
[ 'a', 'b' ] true
```

- Запити готуються **раз**, поруч зі з'єднанням, після міграцій.
- Перетворення типів — лише тут.
- Список значень — одним параметром через `json_each`: текст запиту сталий.
- Базу передають аргументом: у тестах — база в пам'яті.

### Скільки коштує повторний prepare

```js
import { DatabaseSync } from 'node:sqlite';
const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT); INSERT INTO t VALUES (1, \'x\')');
const text = 'SELECT id, v FROM t WHERE id = ?';
const time = (fn) => { const t0 = performance.now(); for (let i = 0; i < 50000; i++) fn(); return performance.now() - t0; };
const once = db.prepare(text);
time(() => once.get(1));
console.log('reuse is at least 2 times faster:', time(() => db.prepare(text).get(1)) / time(() => once.get(1)) > 2);
```

```text
reuse is at least 2 times faster: true
```

## 7. Довгі запити і потоки

Один запит на 300 мс зупиняє весь сервер. Порядок дій: індекс → менша порція → окремий потік.

```js
import { parentPort, workerData } from 'node:worker_threads';
import { DatabaseSync } from 'node:sqlite';
const db = new DatabaseSync(workerData.path, { readOnly: true });
parentPort.on('message', ({ id, sql, params }) => {
  try { parentPort.postMessage({ id, rows: db.prepare(sql).all(...params) }); }
  catch (error) { parentPort.postMessage({ id, error: error.message }); }
});
```

```js
import { Worker } from 'node:worker_threads';
export function createReader(path) {
  const worker = new Worker(new URL('./report-worker.js', import.meta.url), { workerData: { path } });
  const waiting = new Map();
  let next = 0;
  worker.on('message', ({ id, rows, error }) => {
    const { resolve, reject } = waiting.get(id);
    waiting.delete(id);
    if (error) reject(new Error(error)); else resolve(rows);
  });
  return {
    query: (sql, ...params) => new Promise((resolve, reject) => { const id = next++; waiting.set(id, { resolve, reject }); worker.postMessage({ id, sql, params }); }),
    close: () => worker.terminate(),
  };
}
```

```js
import { DatabaseSync } from 'node:sqlite';
import { createReader } from './reader.js';
const db = new DatabaseSync('app.db');
db.exec('PRAGMA journal_mode = WAL; CREATE TABLE t (n INTEGER); WITH RECURSIVE i(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM i WHERE n < 300000) INSERT INTO t SELECT n FROM i');
const reader = createReader('app.db');
let ticks = 0;
const timer = setInterval(() => { ticks++; }, 1);
const [row] = await reader.query('SELECT sum(a.n % 7 * (b.n % 3)) AS s FROM t a JOIN (SELECT n FROM t LIMIT 20) b');
clearInterval(timer);
console.log(row.s > 0, 'event loop alive:', ticks > 5);
await reader.query('SELECT * FROM missing').catch((error) => console.log(error.message));
await reader.close();
```

```text
true event loop alive: true
no such table: missing
```

- Кожен потік відкриває **своє** з'єднання; передавати об'єкт бази не можна.
- Один потік-записувач (або головний), кілька читачів — за кількістю ядер.
- Передавання великих масивів між потоками теж коштує: підсумовуйте в базі.

## 8. Drizzle

```js
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { sqliteTable, integer, text } from 'drizzle-orm/sqlite-core';
import { eq, desc, sql } from 'drizzle-orm';
const users = sqliteTable('users', { id: integer().primaryKey(), email: text().notNull().unique() });
const posts = sqliteTable('posts', {
  id: integer().primaryKey(),
  authorId: integer('author_id').notNull().references(() => users.id),
  title: text().notNull(),
  meta: text({ mode: 'json' }),
  published: integer({ mode: 'boolean' }).notNull().default(false),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
});
const client = new Database(':memory:');
client.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE) STRICT; CREATE TABLE posts (id INTEGER PRIMARY KEY, author_id INTEGER NOT NULL REFERENCES users, title TEXT NOT NULL, meta TEXT, published INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL) STRICT');
const db = drizzle({ client });
const user = db.insert(users).values({ email: 'a@x.com' }).returning().get();
db.insert(posts).values({ authorId: user.id, title: 'Hi', meta: { words: 3 }, published: true, createdAt: new Date(0) }).run();
const query = db.select({ title: posts.title, email: users.email, meta: posts.meta, at: posts.createdAt }).from(posts).innerJoin(users, eq(users.id, posts.authorId)).where(eq(posts.published, true)).orderBy(desc(posts.id));
console.log(query.toSQL().sql);
console.log(query.all());
db.transaction((tx) => { tx.update(posts).set({ title: sql`upper(${posts.title})` }).run(); }, { behavior: 'immediate' });
console.log(db.select().from(posts).get().title);
```

```text
select "posts"."title", "users"."email", "posts"."meta", "posts"."created_at" from "posts" inner join "users" on "users"."id" = "posts"."author_id" where "posts"."published" = ? order by "posts"."id" desc
[
  {
    title: 'Hi',
    email: 'a@x.com',
    meta: { words: 3 },
    at: 1970-01-01T00:00:00.000Z
  }
]
HI
```

Перетворення `Date`, `boolean`, JSON бере на себе опис таблиці. Міграції генерує `drizzle-kit`; перечитуйте SQL: перебудова таблиці, `STRICT`, тригери та FTS потребують вашої руки. Prisma теж підтримує SQLite, але без частини типів.

## 9. Тести

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createNotes } from './repo.js';
const setup = () => {
  const db = new DatabaseSync(':memory:');
  db.exec("CREATE TABLE notes (id INTEGER PRIMARY KEY, title TEXT NOT NULL, tags TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL DEFAULT (datetime('now'))) STRICT");
  return createNotes(db);
};
test('adds a note', () => { assert.equal(setup().add({ title: 'A' }).id, 1); });
test('starts from an empty database', () => { assert.deepEqual(setup().page(), []); });
```

```bash
node --no-warnings --test --test-reporter=tap notes.test.js | grep -E "^(ok|not ok|# pass|# fail)"
```

```text
ok 1 - adds a note
ok 2 - starts from an empty database
# pass 2
# fail 0
```

Нова база в пам'яті на **кожен** тест — близько мілісекунди: не треба ні контейнерів, ні очищення. Для конкуренції, WAL та міграцій потрібен справжній файл у тимчасовій теці. Схему створюйте тими самими міграціями, що й у бою.

## 10. Повна конфігурація

```js
import { DatabaseSync } from 'node:sqlite';
function open(path, { readOnly = false } = {}) {
  const db = new DatabaseSync(path, { readOnly, timeout: 5000, enableForeignKeyConstraints: true, enableDoubleQuotedStringLiterals: false });
  if (!readOnly) db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL');
  db.exec('PRAGMA cache_size = -20000; PRAGMA temp_store = MEMORY');
  return db;
}
const db = open('app.db');
const value = (name) => Object.values(db.prepare(`PRAGMA ${name}`).get())[0];
console.log(['journal_mode', 'synchronous', 'busy_timeout', 'foreign_keys', 'cache_size'].map((name) => `${name}=${value(name)}`).join(' '));
db.exec('PRAGMA optimize');
db.close();
```

```text
journal_mode=wal synchronous=1 busy_timeout=5000 foreign_keys=1 cache_size=-20000
```

Обидва драйвери вмикають зовнішні ключі самі, консоль — ні.

## 11. Типові помилки в розумінні

| Помилка | Як насправді |
|---|---|
| «Синхронний драйвер — поганий для сервера» | Мікросекундні запити дешевші за перемикання потоків |
| «`await` прискорить запит» | Чекати немає чого |
| «Потрібен пул з'єднань» | Одне на потік |
| «`Date` збережеться сама» | Лише через перетворення |
| «`exec` безпечний для даних користувача» | Він не має параметрів |
| «Об'єкт бази можна передати у worker» | Кожен відкриває свій |
| «Версія SQLite та сама, що в консолі» | Вона зашита в драйвер |
| «ORM сама вмикає `IMMEDIATE`» | Треба просити |

## 12. Шпаргалка

| Потреба | Запис |
|---|---|
| Відкрити | `new DatabaseSync('app.db', { timeout: 5000 })` |
| Один рядок | `db.prepare(sql).get(...)` |
| Список `id` | `IN (SELECT value FROM json_each(?))` |
| Великі числа | `stmt.setReadBigInts(true)`, `safeIntegers()` |
| Транзакція запису | `db.transaction(fn).immediate(...)` |
| Одне значення | `stmt.pluck().get()` |
| Рядки по одному | `stmt.iterate()` |
| Для тестів | `new DatabaseSync(':memory:')` |

---

## Задачі для закріплення

### Рівень 1. Поняття

**1.** Чому драйвер синхронний?

**2.** Чим `get` відрізняється від `all`?

**3.** Що повертає `run`?

**4.** Навіщо зберігати підготовлений запит?

**5.** Як записати `boolean` і `Date`?

**6.** Коли потрібен `bigint`?

**7.** Скільки з'єднань потрібно процесу?

**8.** Коли виносити запит у worker?

**9.** Чим `exec` відрізняється від `prepare`?

**10.** Чому тестам досить бази в пам'яті?

### Рівень 2. Передбачте

**11.**

```js
import { DatabaseSync } from 'node:sqlite';
const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE t (id INTEGER PRIMARY KEY, v)');
const r = db.prepare('INSERT INTO t (v) VALUES (?), (?)').run('a', 'b');
console.log(r.changes, r.lastInsertRowid);
console.log(db.prepare('DELETE FROM t WHERE id = 99').run().changes);
```

**12.**

```js
import { DatabaseSync } from 'node:sqlite';
const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE t (a, b)');
db.prepare('INSERT INTO t VALUES (?, ?)').run('only one');
console.log({ ...db.prepare('SELECT * FROM t').get() });
```

**13.**

```js
import { DatabaseSync } from 'node:sqlite';
const db = new DatabaseSync(':memory:');
for (const value of [true, new Date(0), undefined, [1], null, 1.5]) {
  try { console.log(db.prepare('SELECT typeof(?) AS t').get(value).t); } catch (error) { console.log(error.code); }
}
```

**14.**

```js
import Database from 'better-sqlite3';
const db = new Database(':memory:');
db.exec('CREATE TABLE t (n INTEGER)');
const work = db.transaction((fail) => { db.exec('INSERT INTO t VALUES (1)'); if (fail) throw new Error('stop'); });
work(false);
try { work(true); } catch (error) { console.log(error.message); }
console.log(db.prepare('SELECT count(*) FROM t').pluck().get());
```

**15.**

```js
import { DatabaseSync } from 'node:sqlite';
const db = new DatabaseSync(':memory:');
console.log(db.prepare('SELECT 5 / 2 AS a, 5 / 2.0 AS b, ? / 2 AS c').get(5).c);
console.log(db.prepare('SELECT 1 AS x, 2 AS x').get().x);
```

**16.**

```js
import { DatabaseSync } from 'node:sqlite';
const a = new DatabaseSync(':memory:');
const b = new DatabaseSync(':memory:');
a.exec('CREATE TABLE t (n)');
try { b.prepare('SELECT * FROM t'); } catch (error) { console.log(error.message); }
```

**17.**

```js
import { DatabaseSync } from 'node:sqlite';
const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE p (id INTEGER PRIMARY KEY); CREATE TABLE c (p_id INTEGER REFERENCES p)');
try { db.exec('INSERT INTO c VALUES (1)'); } catch (error) { console.log(error.errcode, error.message); }
```

**18.**

```js
import { DatabaseSync } from 'node:sqlite';
const db = new DatabaseSync(':memory:');
const row = db.prepare("SELECT 'x' AS name").get();
console.log(row.name, 'toString' in row, Object.getPrototypeOf(row));
```

**19.**

```js
import Database from 'better-sqlite3';
const db = new Database(':memory:');
try { db.transaction(async () => {})(); } catch (error) { console.log(error.message); }
try { db.prepare('SELECT ?, ?').get(1); } catch (error) { console.log(error.message); }
console.log(db.prepare('SELECT 1 AS a, 2 AS b').raw().get());
```

**20.**

```js
import { DatabaseSync } from 'node:sqlite';
const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE t (n); INSERT INTO t VALUES (1), (2)');
const all = db.prepare('SELECT * FROM t');
console.log(Object.keys(all.get()).length);
db.exec('ALTER TABLE t ADD COLUMN m DEFAULT 7');
console.log({ ...all.get() });
```

### Рівень 3. Напишіть

**21.** Пакетна вставка масиву об'єктів одним запитом.

**22.** Пагінація з курсором, що повертає `{ items, next }`.

**23.** Обгортка, яка журналює повільні запити.

**24.** Кеш підготовлених запитів за текстом.

**25.** Вивантаження мільйона рядків у CSV-потік.

**26.** Перетворення помилок обмежень на відповіді HTTP.

**27.** Тест, що перевіряє план запиту.

**28.** Часткове оновлення лише переданих полів.

**29.** Черга завдань на SQLite.

**30.** Коректне закриття за `SIGTERM`.

### Рівень 4. Діагноз

**31.** Раз на годину всі запити чекають секунду.

**32.** `ERR_OUT_OF_RANGE` для ідентифікатора з іншого сервісу.

**33.** `Provided value cannot be bound to SQLite parameter 1`.

**34.** `was compiled against a different Node.js version`.

**35.** У базі дати вигляду `Tue Dec 23 2026`.

**36.** `database is locked` у тестах, що йдуть паралельно.

**37.** Пам'ять процесу росте до 2 ГБ під час звіту.

**38.** `no such table` під час старту, хоча міграція її створює.

**39.** Вставка 10 000 рядків — 20 секунд.

**40.** Два запити HTTP змішали свої зміни в одній транзакції.

### Рівень 5. Рішення

**41.** `node:sqlite` чи `better-sqlite3`?

**42.** ORM чи чистий SQL?

**43.** Кластер із 8 процесів Node.js і одна база.

**44.** Чи загортати синхронні виклики в `Promise`?

**45.** Next.js на Vercel і SQLite.

**46.** Скільки worker-ів для читання?

**47.** Де виконувати міграції?

**48.** Черга завдань: SQLite чи Redis?

**49.** Кеш HTTP-відповідей у SQLite.

**50.** Складіть перелік перед випуском сервісу.

### Відповіді

**1.** Запит — локальний виклик на мікросекунди; асинхронність коштувала б більше.

**2.** Перший рядок або `undefined` проти масиву.

**3.** Кількість змінених рядків і останній `rowid`.

**4.** Не розбирати SQL щоразу.

**5.** `0`/`1`; текст ISO або число мілісекунд.

**6.** Для цілих понад 2⁵³.

**7.** Одне на потік.

**8.** Коли після індексів він довший за десятки мілісекунд.

**9.** Кілька команд без параметрів і без результату.

**10.** Рушій той самий, а база нова за мілісекунду.

**11.**

```text
2 2
0
```

**12.** Забутий параметр — `NULL` без попередження.

```text
{ a: 'only one', b: null }
```

**13.** `Date` і масив на першому місці драйвер сприйняв за набір **іменованих** параметрів: у `Date` полів немає, тож параметр лишився `NULL` без помилки.

```text
ERR_INVALID_ARG_TYPE
null
ERR_INVALID_ARG_TYPE
ERR_INVALID_STATE
null
real
```

**14.**

```text
stop
1
```

**15.** `number` 5 передано як дробове, тому ділення дробове; однакові імена стовпців зливаються.

```text
2.5
2
```

**16.** Кожна `:memory:` — окрема база.

```text
no such table: t
```

**17.** Драйвер увімкнув зовнішні ключі.

```text
787 FOREIGN KEY constraint failed
```

**18.** Рядок не має прототипу, тож ім'я стовпця не зіткнеться з методом.

```text
x false null
```

**19.**

```text
Transaction function cannot return a promise
Too few parameter values were provided
[ 1, 2 ]
```

**20.** Запит готується заново сам, коли змінилася схема.

```text
1
{ n: 1, m: 7 }
```

**21.** `INSERT INTO t (a, b) SELECT value ->> 'a', value ->> 'b' FROM json_each(?)` з `JSON.stringify(items)`.

**22.** `WHERE id > ? ORDER BY id LIMIT ?` з `limit + 1`; зайвий рядок означає, що є наступна: `next = items.at(-1).id`.

**23.** Функція `run(name, statement, method, ...params)`: `performance.now()` до й після, понад 50 мс — запис з іменем і кількістю рядків.

**24.** `const cache = new Map(); const q = (text) => cache.get(text) ?? cache.set(text, db.prepare(text)).get(text)`; тексти — лише сталі.

**25.** `Readable.from` над `iterate()` у worker-і чи окремому процесі на копії, щоб не тримати знімка довго.

**26.** 2067 і 1555 → 409; 1299, 275, 787 → 400; 5 → 503 з `Retry-After`; решта → 500.

**27.** `const plan = db.prepare('EXPLAIN QUERY PLAN ' + text).all().map((r) => r.detail).join('\n'); assert.doesNotMatch(plan, /SCAN orders(?! USING)/)`.

**28.** `UPDATE t SET title = coalesce(:title, title)` — якщо `NULL` не є допустимим новим значенням; інакше — складати `SET` з переліку дозволених імен.

**29.** `UPDATE jobs SET status = 'running', started_at = :now WHERE id = (SELECT id FROM jobs WHERE status = 'ready' AND run_at <= :now ORDER BY run_at LIMIT 1) RETURNING *` — одна команда, двоє не візьмуть того самого.

**30.** Припинити приймати запити, дочекатися поточних, `PRAGMA optimize`, `db.close()`, вихід.

**31.** Важке завдання в головному потоці. Worker або порції.

**32.** Число понад 2⁵³. `setReadBigInts(true)` або `TEXT`.

**33.** `boolean`, `Date`, `undefined` або об'єкт. Перетворити в шарі доступу.

**34.** Модуль зібрано під іншу версію. `npm rebuild better-sqlite3`.

**35.** Зберегли `String(date)`. `toISOString()`; старі рядки перетворити міграцією.

**36.** Спільний файл. Кожному тестові — своя база.

**37.** `all()` на мільйони рядків. `iterate()` або підсумок у SQL.

**38.** Запити підготовлено до міграцій (імпорт модуля). Готувати після.

**39.** Кожен рядок — своя транзакція. Обгорнути разом.

**40.** `await` усередині транзакції на спільному з'єднанні. Прибрати.

**41.** Сервіс у бою сьогодні — `better-sqlite3`. Скрипти, інструменти й бібліотеки без залежностей — `node:sqlite`.

**42.** Drizzle — типи й прості запити; складне — чистий SQL поруч. Невеликий сервіс чудово живе з шаром на 100 рядків.

**43.** Працює у WAL з `busy_timeout`: читання паралельні, запис по черзі. Часто досить одного процесу; міграції — до запуску решти.

**44.** Ні: потік однаково зайнятий, лише код складніший. Справжня асинхронність — worker.

**45.** Локального диска, що зберігається, немає. Turso, D1 або власний сервер із томом.

**46.** Почати з одного; більше — якщо є черга, не більше за кількість ядер мінус один.

**47.** На старті процесу до прийому запитів, під `BEGIN IMMEDIATE`; з кількома процесами — окремим кроком розгортання.

**48.** Один сервер — SQLite: завдання й дані в одній транзакції. Багато машин чи десятки тисяч завдань на секунду — Redis або брокер.

**49.** Гарно: таблиця `key, body, expires_at`, `synchronous = OFF`, окремий файл, який не шкода втратити.

**50.** `WAL`, `NORMAL`, `busy_timeout`, ключі; `IMMEDIATE`; версія SQLite; міграції; індекси й тести планів; повільні запити у worker-ах; журнал; копії з перевіркою; `SIGTERM`; том для даних.
