# SQLite у браузері

Офіційна збірка SQLite у WebAssembly працює у вкладці браузера й зберігає файл у приватному сховищі сайту (OPFS). Застосунок отримує справжній SQL без мережі. Ця нотатка — про вибір сховища, роботу в окремому потоці, кілька вкладок, обсяг і очищення даних та синхронізацію із сервером.

Пов'язані нотатки: [[23 SQLite з Node.js|SQLite з Node.js]], [[20 Проєктування схеми і міграції|Схема і міграції]], [[19 Пошук — FTS5, вектори, R-Tree|Пошук]], [[16 Журнал і WAL|Журнал і WAL]], [[SQLite — зміст]].

---

## 1. Кілька способів зрозуміти SQLite у браузері

### Той самий двигун, інше шасі

Код бібліотеки на C скомпільовано у WebAssembly. SQL, типи, плани — ті самі. Інше лише те, як він дістається до «диска».

### Комірка в банку

OPFS — комірка, яку браузер виділив вашому сайтові. Інші сайти й провідник файлів її не бачать, а банк може звільнити комірку, якщо бракує місця.

### Окремий кабінет

База працює у worker-і — окремому кабінеті. Сторінка передає записки й отримує відповіді, а інтерфейс не завмирає.

### Одна ручка на всі вкладки

Дві вкладки — два відвідувачі однієї комірки. Хтось один тримає ключ, решта просить його.

### Ключовий приклад чотирма способами

```js
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
const sqlite3 = await sqlite3InitModule();
const db = new sqlite3.oo1.DB(':memory:');
db.exec('CREATE TABLE notes (id INTEGER PRIMARY KEY, title TEXT NOT NULL) STRICT');
db.exec({ sql: 'INSERT INTO notes (title) VALUES (?), (?)', bind: ['One', 'Two'] });
console.log(sqlite3.version.libVersion, db.selectValue('SELECT count(*) FROM notes'));
console.log(db.selectObjects('SELECT * FROM notes WHERE title LIKE ?', ['T%']).map((row) => ({ ...row })));
```

```text
3.55.0 2
[ { id: 2, title: 'Two' } ]
```

1. **Двигун**: звичайний SQL і `STRICT`.
2. **Комірка**: тут її немає — база в пам'яті й зникне зі сторінкою.
3. **Кабінет**: у браузері цей код живе у worker-і.
4. **Ручка**: поки сховище в пам'яті, вкладки одна одній не заважають — і не бачать даних одна одної.

## 2. Коли це потрібно

| Потреба | Рішення |
|---|---|
| кілька налаштувань | `localStorage` |
| кеш відповідей, файли | Cache API |
| об'єкти за ключем | IndexedDB (з `idb` чи Dexie) |
| фільтри, `JOIN`, підсумки, пошук офлайн | **SQLite** |
| аналіз мільйонів рядків | DuckDB-Wasm |

Ціна: близько 0,9 МБ `.wasm` (0,4 МБ стиснутим) і запуск за десятки мілісекунд. Для трьох списків це забагато.

## 3. Сховища

| VFS | Стійкість | Кілька вкладок | Заголовки COOP/COEP |
|---|---|---|---|
| пам'ять | немає | — | ні |
| `opfs-sahpool` | є | одна вкладка | **ні** |
| `opfs` | є | так, із чеканням | так |
| `opfs-wl` (3.53+) | є | так, черга через Web Locks | так |
| `kvvfs` | `localStorage`, кілька мегабайтів | погано | ні |

- Файлові сховища працюють **лише у worker-і**: синхронний доступ до OPFS у головному потоці заборонено.
- `opfs-sahpool` — найшвидший і не потребує особливих заголовків. Для більшості застосунків це вибір за замовчуванням.
- `opfs` і `opfs-wl` спираються на `SharedArrayBuffer`, тому сервер має надсилати:

```text
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

Ці заголовки ламають вбудовані чужі картинки, рамки й вхід через спливне вікно.

WAL тут не дає нічого: спільної пам'яті між вкладками немає, `PRAGMA journal_mode = WAL` поверне `delete`.

## 4. Робоча основа

Worker із базою:

```js
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';

const migrations = ['CREATE TABLE notes (id TEXT PRIMARY KEY, title TEXT NOT NULL, updated_at INTEGER NOT NULL) STRICT, WITHOUT ROWID'];

const ready = (async () => {
  const sqlite3 = await sqlite3InitModule();
  const pool = await sqlite3.installOpfsSAHPoolVfs({ name: 'notes-pool' });
  const db = new pool.OpfsSAHPoolDb('/notes.db');
  db.exec('PRAGMA foreign_keys = ON');
  for (let v = db.selectValue('PRAGMA user_version'); v < migrations.length; v++) {
    db.transaction('IMMEDIATE', () => db.exec(`${migrations[v]}; PRAGMA user_version = ${v + 1}`));
  }
  return { db, pool };
})();

const api = {
  save: ({ db }, { id, title }) => db.selectObject('INSERT INTO notes VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET title = excluded.title, updated_at = excluded.updated_at RETURNING *', [id, title, Date.now()]),
  list: ({ db }) => db.selectObjects('SELECT id, title FROM notes ORDER BY title'),
  exportFile: ({ pool }) => pool.exportFile('/notes.db'),
};

self.onmessage = async ({ data: { id, method, args } }) => {
  try {
    if (!Object.hasOwn(api, method)) throw new Error(`unknown method ${method}`);
    self.postMessage({ type: 'response', id, result: await api[method](await ready, ...args) });
  } catch (error) {
    self.postMessage({ type: 'response', id, error: error.message });
  }
};
```

- Назовні видно **дії** (`save`, `list`), а не довільний SQL.
- Міграції — ті самі, що й на сервері: `user_version`.
- `db.transaction('IMMEDIATE', fn)` сама завершує або скасовує.
- Готові API `Worker1` і `Promiser` застарілі: пишуть свій тонкий прошарок.

У Vite — `optimizeDeps: { exclude: ['@sqlite.org/sqlite-wasm'] }` і `new Worker(new URL('./db-worker.js', import.meta.url), { type: 'module' })`.

## 5. Кілька вкладок

З `opfs-sahpool` друга вкладка не відкриє базу: `createSyncAccessHandle` відмовить, бо файл зайнято. Рішення — **одна вкладка-господар**, решта надсилає їй запити. Господаря обирають Web Locks: хто тримає замок, той і господар; закрилася вкладка — замок переходить далі.

```js
const channel = new BroadcastChannel('notes-db');
const waiting = new Map();
let worker = null;

const send = (request) => (worker ?? channel).postMessage(request);
const settle = ({ id, result, error }) => {
  const call = waiting.get(id);
  if (!call) return;
  waiting.delete(id);
  if (error) call.reject(new Error(error)); else call.resolve(result);
};

channel.onmessage = ({ data }) => {
  if (data.type === 'request') worker?.postMessage(data);
  if (data.type === 'response') settle(data);
  if (data.type === 'leader') for (const { request } of waiting.values()) send(request);
};

navigator.locks.request('notes-db', () => new Promise(() => {
  worker = new Worker(new URL('./db-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => { settle(data); channel.postMessage(data); };
  for (const { request } of waiting.values()) send(request);
  channel.postMessage({ type: 'leader' });
}));

export const isLeader = () => worker !== null;
export const call = (method, ...args) => new Promise((resolve, reject) => {
  const request = { type: 'request', id: crypto.randomUUID(), method, args };
  waiting.set(request.id, { resolve, reject, request });
  send(request);
});
```

- Проміс у замку ніколи не завершується — вкладка тримає його до закриття.
- Після зміни господаря незавершені запити надсилаються знову. Попередній господар міг їх **уже виконати**, тож дії мають бути безпечними для повтору: `id` створює клієнт, вставка — `ON CONFLICT`.
- Повідомляйте інші вкладки про зміни тим самим каналом, щоб вони оновили екран.

`SharedWorker` тут не допоможе прямо: синхронний доступ до OPFS дозволено лише у виділеному worker-і.

## 6. Обсяг і зникнення даних

Сховище сайту — кеш, а не диск. Браузер може його очистити: бракує місця, користувач стер дані сайту, приватне вікно закрито, Safari — після семи днів без відвідувань (для сайтів, не доданих на початковий екран).

```text
await navigator.storage.persist()
await navigator.storage.estimate()
```

- `persist()` просить не чистити без згоди користувача; браузер може відмовити.
- `estimate()` каже зайняте й межу.
- Помилка запису через брак місця — звичайна подія: показуйте її.

**Висновок**: важливе має бути ще й на сервері або у файлі, який користувач завантажив. Експорт — той самий формат, що й усюди:

```js
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import { writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
const sqlite3 = await sqlite3InitModule();
const db = new sqlite3.oo1.DB(':memory:');
db.exec("CREATE TABLE notes (id INTEGER PRIMARY KEY, title TEXT); INSERT INTO notes (title) VALUES ('from wasm')");
writeFileSync('export.db', sqlite3.capi.sqlite3_js_db_export(db));
console.log(new DatabaseSync('export.db').prepare('SELECT title FROM notes').get().title);
```

```text
from wasm
```

Імпорт чужого файлу — як будь-який чужий файл бази: перевірити, скопіювати потрібне.

## 7. Швидкість

- Кожен виклик через межу JavaScript ↔ WebAssembly і кожне повідомлення worker-у коштують. Краще один запит на екран, ніж сто дрібних.
- Без явної транзакції кожна вставка — окремий запис на диск. Пакет — одна транзакція.
- Результат копіюється до головного потоку: просіть стільки рядків, скільки видно.
- Підготовлений запит використовуйте повторно й **звільняйте**: `finalize()`, бо збирач сміття JavaScript не керує пам'яттю WebAssembly.

```js
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
const sqlite3 = await sqlite3InitModule();
const db = new sqlite3.oo1.DB(':memory:');
db.exec('CREATE TABLE t (n INTEGER)');
const insert = db.prepare('INSERT INTO t VALUES (?)');
try {
  db.transaction(() => { for (let i = 0; i < 1000; i++) insert.bind(1, i).stepReset(); });
} finally {
  insert.finalize();
}
console.log(db.selectValue('SELECT sum(n) FROM t'), db.selectValues('SELECT n FROM t LIMIT 3'));
db.close();
```

```text
499500 [ 0, 1, 2 ]
```

## 8. Синхронізація із сервером

Локальна база — джерело для екрана, сервер — для правди.

1. Дія користувача → одна транзакція: змінити дані **й** додати запис у `outbox`.
2. Екран оновлюється одразу.
3. За наявності мережі `outbox` надсилається пакетом; сервер розпізнає повтори за `id`.
4. Зміни із сервера — «усе після курсора N»; застосувати й запам'ятати курсор в одній транзакції.

```js
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
const sqlite3 = await sqlite3InitModule();
const db = new sqlite3.oo1.DB(':memory:');
db.exec(`CREATE TABLE notes (id TEXT PRIMARY KEY, title TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 0) STRICT, WITHOUT ROWID;
  CREATE TABLE outbox (seq INTEGER PRIMARY KEY, note_id TEXT NOT NULL, payload TEXT NOT NULL) STRICT;
  CREATE TABLE sync (id INTEGER PRIMARY KEY CHECK (id = 1), cursor INTEGER NOT NULL) STRICT;
  INSERT INTO sync VALUES (1, 0)`);
const edit = (id, title) => db.transaction(() => {
  db.exec({ sql: 'INSERT INTO notes (id, title) VALUES (?1, ?2) ON CONFLICT (id) DO UPDATE SET title = excluded.title', bind: [id, title] });
  db.exec({ sql: "INSERT INTO outbox (note_id, payload) VALUES (?1, json_object('title', ?2))", bind: [id, title] });
});
const receive = (changes, cursor) => db.transaction(() => {
  for (const { id, title, version } of changes) {
    db.exec({ sql: 'INSERT INTO notes VALUES (?1, ?2, ?3) ON CONFLICT (id) DO UPDATE SET title = excluded.title, version = excluded.version WHERE excluded.version > version AND NOT EXISTS (SELECT 1 FROM outbox WHERE note_id = excluded.id)', bind: [id, title, version] });
  }
  db.exec({ sql: 'UPDATE sync SET cursor = ?', bind: [cursor] });
});
edit('a', 'mine');
receive([{ id: 'a', title: 'theirs', version: 5 }, { id: 'b', title: 'new', version: 6 }], 6);
console.log(db.selectArrays('SELECT id, title FROM notes'), db.selectValue('SELECT count(*) FROM outbox'), db.selectValue('SELECT cursor FROM sync'));
```

```text
[ [ 'a', 'mine' ], [ 'b', 'new' ] ] 1 6
```

Локальна, ще не надіслана правка перемогла; після надсилання сервер вирішить остаточно. Готові засоби: PowerSync, ElectricSQL, Turso.

## 9. Безпека

- Дані OPFS доступні **будь-якому скрипту сайту**: XSS читає всю базу. Не зберігайте в ній паролів і довгоживучих ключів.
- Користувач може змінити локальні дані: сервер перевіряє все, що з них приходить.
- Під час виходу видаляйте базу: `db.close()`, потім `pool.removeVfs()`.
- Різні користувачі одного браузера — різні файли, наприклад `/user-42.db`.

## 10. Типові помилки в розумінні

| Помилка | Як насправді |
|---|---|
| «OPFS — постійне сховище» | Браузер і користувач можуть його стерти |
| «Можна в головному потоці» | Лише в пам'яті; файл — у worker-і |
| «Потрібні COOP/COEP» | Не для `opfs-sahpool` |
| «Дві вкладки працюватимуть самі» | Потрібен господар або `opfs-wl` |
| «WAL пришвидшить» | Його тут немає |
| «Це замінить сервер» | Локальній копії не можна довіряти |
| «Збирач сміття закриє запит» | `finalize()` вручну |
| «Файл видно в теках комп'ютера» | Лише через API сайту; для користувача — експорт |

## 11. Шпаргалка

| Потреба | Запис |
|---|---|
| Завантажити | `await sqlite3InitModule()` |
| Пул OPFS | `await sqlite3.installOpfsSAHPoolVfs({ name })` |
| Відкрити | `new pool.OpfsSAHPoolDb('/app.db')` |
| Одне значення | `db.selectValue(sql, bind)` |
| Рядки | `db.selectObjects(sql, bind)` |
| Транзакція | `db.transaction('IMMEDIATE', fn)` |
| Експорт | `pool.exportFile('/app.db')`, `sqlite3_js_db_export(db)` |
| Імпорт | `pool.importDb('/app.db', bytes)` |
| Стійкість | `navigator.storage.persist()` |
| Господар вкладок | `navigator.locks.request(name, fn)` |

---

## Задачі для закріплення

### Рівень 1. Поняття

**1.** Що таке OPFS?

**2.** Чому базу тримають у worker-і?

**3.** Чим `opfs-sahpool` відрізняється від `opfs`?

**4.** Навіщо заголовки COOP і COEP?

**5.** Чому локальні дані можуть зникнути?

**6.** Що робить `navigator.locks`?

**7.** Що таке `outbox`?

**8.** Чому `id` створює клієнт?

**9.** Коли досить IndexedDB?

**10.** Навіщо `finalize()`?

### Рівень 2. Передбачте

**11.**

```js
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
const { oo1 } = await sqlite3InitModule();
const db = new oo1.DB(':memory:');
console.log(db.selectValue('SELECT 1 WHERE 0'), db.selectValue('SELECT NULL'), db.selectObjects('SELECT 1 WHERE 0'));
```

**12.**

```js
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
const { oo1 } = await sqlite3InitModule();
const db = new oo1.DB(':memory:');
db.exec('CREATE TABLE p (id INTEGER PRIMARY KEY); CREATE TABLE c (p INTEGER REFERENCES p)');
db.exec('INSERT INTO c VALUES (1)');
console.log(db.selectValue('PRAGMA foreign_keys'), db.selectValue('SELECT count(*) FROM c'));
```

**13.**

```js
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
const { oo1 } = await sqlite3InitModule();
const db = new oo1.DB(':memory:');
db.exec('CREATE TABLE t (n INTEGER)');
try { db.transaction(() => { db.exec('INSERT INTO t VALUES (1)'); throw new Error('stop'); }); } catch (error) { console.log(error.message); }
console.log(db.selectValue('SELECT count(*) FROM t'));
```

**14.**

```js
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
const { oo1 } = await sqlite3InitModule();
const db = new oo1.DB(':memory:');
console.log(db.selectValue('PRAGMA journal_mode = WAL'));
try { db.exec('SELECT * FROM missing'); } catch (error) { console.log(error.name, error.resultCode); }
```

**15.**

```js
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
const { oo1 } = await sqlite3InitModule();
const db = new oo1.DB(':memory:');
db.exec("CREATE VIRTUAL TABLE f USING fts5(t); INSERT INTO f VALUES ('offline search')");
console.log(db.selectValue("SELECT count(*) FROM f('search')"));
console.log(db.selectValue('SELECT typeof(?)', [true]), db.selectValue('SELECT typeof(?)', [1.5]));
```

**16.**

```js
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
const { oo1 } = await sqlite3InitModule();
const a = new oo1.DB(':memory:');
const b = new oo1.DB(':memory:');
a.exec('CREATE TABLE t (n)');
console.log(a.selectValue('SELECT count(*) FROM sqlite_schema'), b.selectValue('SELECT count(*) FROM sqlite_schema'));
```

**17.**

```js
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
const { oo1 } = await sqlite3InitModule();
const db = new oo1.DB(':memory:');
const rows = db.exec({ sql: 'SELECT 1 AS a, 2 AS b UNION ALL SELECT 3, 4', returnValue: 'resultRows' });
console.log(rows);
console.log(db.exec({ sql: 'SELECT 1 AS a, 2 AS b', returnValue: 'resultRows', rowMode: '$b' }));
```

**18.**

```js
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
const sqlite3 = await sqlite3InitModule();
console.log(typeof sqlite3.oo1.DB, typeof sqlite3.oo1.OpfsDb);
```

**19.**

```js
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
const { oo1 } = await sqlite3InitModule();
const db = new oo1.DB(':memory:');
db.close();
try { db.selectValue('SELECT 1'); } catch (error) { console.log(error.message); }
```

**20.**

```js
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
const { oo1 } = await sqlite3InitModule();
const db = new oo1.DB(':memory:');
db.exec('CREATE TABLE t (id TEXT PRIMARY KEY, n INTEGER)');
const save = (id, n) => db.exec({ sql: 'INSERT INTO t VALUES (?, ?) ON CONFLICT DO NOTHING', bind: [id, n] });
save('a', 1); save('a', 1); save('b', 2);
console.log(db.selectValue('SELECT sum(n) FROM t'), db.changes());
```

### Рівень 3. Напишіть

**21.** Кнопку «завантажити мої дані».

**22.** Відновлення з файлу користувача.

**23.** Попередження, що місця лишилося менш як 10%.

**24.** Пошук офлайн у нотатках.

**25.** Повне очищення під час виходу.

**26.** Оновлення списку в усіх вкладках після зміни.

**27.** Надсилання черги, коли з'явилася мережа.

**28.** Запасний варіант для браузера без OPFS.

**29.** Тест шару даних без браузера.

**30.** Перше завантаження 50 000 рядків із сервера.

### Рівень 4. Діагноз

**31.** `Access Handles cannot be created if there is another open Access Handle`.

**32.** `sqlite3.oo1.OpfsDb is not a constructor`.

**33.** Дані користувача Safari зникли після відпустки.

**34.** Після додавання COOP/COEP перестав працювати вхід через Google.

**35.** Інтерфейс смикається під час пошуку.

**36.** Нотатка з'явилася двічі після зміни вкладки-господаря.

**37.** `WebAssembly.instantiate(): expected magic word`.

**38.** Після випуску нової версії стара відкрита вкладка кидає помилки схеми.

**39.** Пам'ять вкладки росте щогодини.

**40.** Правки з літака затерли новіші зміни колеги.

### Рівень 5. Рішення

**41.** IndexedDB чи SQLite для списку завдань на 200 рядків?

**42.** `opfs-sahpool` чи `opfs-wl`?

**43.** Що зберігати локально, а що ні?

**44.** Чи спільна схема для браузера й сервера?

**45.** Останній запис перемагає чи злиття?

**46.** Шифрувати локальну базу?

**47.** Готове рішення синхронізації чи власне?

**48.** Чи відкривати велику базу з CDN без завантаження цілком?

**49.** Як стежити за помилками локальної бази в користувачів?

**50.** Складіть план застосунку «нотатки офлайн».

### Відповіді

**1.** Приватна файлова система сайту в браузері.

**2.** Синхронний доступ до файлів є лише там, а інтерфейс не завмирає.

**3.** Швидший, без особливих заголовків, але лише для однієї вкладки.

**4.** Дозволяють `SharedArrayBuffer`, потрібний для `opfs`.

**5.** Брак місця, очищення даних сайту, правила браузера.

**6.** Дає іменований замок, спільний для вкладок сайту.

**7.** Таблиця дій, що чекають надсилання.

**8.** Щоб рядок існував без мережі, а повтор не створив копії.

**9.** Коли читають за ключем і не потрібні `JOIN` та підсумки.

**10.** Пам'ять WebAssembly не звільняється сама.

**11.** Немає рядка — `undefined`, є `NULL` — `null`.

```text
undefined null []
```

**12.** Тут ключі треба ввімкнути самим, на відміну від драйверів Node.js.

```text
0 1
```

**13.**

```text
stop
0
```

**14.**

```text
memory
SQLite3Error 1
```

**15.** FTS5 є в офіційній збірці; `true` стає цілим.

```text
1
integer real
```

**16.** Кожна база в пам'яті окрема.

```text
1 0
```

**17.** `rowMode: '$b'` бере один стовпець.

```text
[ [ 1, 2 ], [ 3, 4 ] ]
[ 2 ]
```

**18.** Поза браузером файлових сховищ OPFS немає.

```text
function undefined
```

**19.**

```text
DB has been closed.
```

**20.** Повтор нічого не змінив; `changes` — про останню команду, що змінювала рядки.

```text
3 1
```

**21.** `exportFile` → `new Blob([bytes], { type: 'application/vnd.sqlite3' })` → `URL.createObjectURL` → посилання з `download`.

**22.** Перші 16 байтів, межа розміру; відкрити в пам'яті, `quick_check`, перевірити таблиці й версію; перенести рядки у свою базу однією транзакцією.

**23.** `const { usage, quota } = await navigator.storage.estimate(); if (usage / quota > 0.9) warn()`.

**24.** FTS5 із зовнішнім вмістом і тригерами, метод `search` у worker-і з очищенням рядка й `LIMIT 20`.

**25.** Зупинити синхронізацію, спробувати надіслати `outbox`, `db.close()`, `await pool.removeVfs()`, повідомити інші вкладки.

**26.** Після запису господар надсилає в канал `{ type: 'changed', table: 'notes' }`; вкладки перечитують.

**27.** `addEventListener('online', flush)` і ще повтор за таймером: подія `online` не гарантує мережі.

**28.** `try` навколо `installOpfsSAHPoolVfs`; за помилки — база в пам'яті та попередження, що дані лише на сервері.

**29.** Той самий код із `oo1.DB(':memory:')` у Node.js: базу передавати аргументом.

**30.** Пакетами по 5 000 в одній транзакції кожен, індекси та FTS — наприкінці; або готовий файл `.db` через `importDb`.

**31.** Базу вже відкрила інша вкладка. Господар через Web Locks.

**32.** Немає COOP/COEP, код не у worker-і або браузер не підтримує. `opfs-sahpool`.

**33.** Очищення після семи днів без відвідувань. Синхронізація, `persist()`, додавання на початковий екран.

**34.** Сторінку відірвано від спливного вікна. `opfs-sahpool` без цих заголовків або вхід через перенаправлення.

**35.** База в головному потоці або завеликий результат. Worker, `LIMIT`, відкладений пошук під час набору.

**36.** Запит повторили новому господареві. `id` від клієнта й `ON CONFLICT`.

**37.** Замість `.wasm` сервер віддав HTML (404). Перевірити шлях і налаштування збирача.

**38.** Нова вкладка мігрувала базу. Перевіряти `user_version` і просити оновити сторінку.

**39.** Незвільнені запити. `finalize()` у `finally`.

**40.** Правило «останній запис» за часом пристрою. Версія від сервера, конфлікт показати або злити за полями.

**41.** IndexedDB або навіть просто пам'ять і сервер: 0,4 МБ заради 200 рядків зайві.

**42.** `opfs-sahpool` із господарем — без заголовків і швидше. `opfs-wl` — якщо заголовки вже є й браузери свіжі.

**43.** Те, що потрібне без мережі й відновлюване із сервера. Не зберігати ключів, чужих персональних даних, того, чого не видно на екрані.

**44.** Спільні імена й типи — так; локально додаються `outbox`, курсор, ознаки синхронізації, і немає чужих даних.

**45.** Прості поля — останній за версією сервера. Довгий текст — злиття або CRDT. Гроші — лише сервер.

**46.** Від XSS не захистить: ключ поруч. Має зміст, лише якщо ключ вводить користувач.

**47.** Готове — коли синхронізація складна й двостороння для багатьох таблиць. Власне — одна-дві таблиці з чергою.

**48.** Можна: VFS, що читає сторінки HTTP-запитами діапазонів. Гарно для сталих довідників з індексами, повільно для повних проходів.

**49.** Ловити помилки worker-а, надсилати код, версію схеми, обсяг і браузер — без вмісту даних.

**50.** Worker і `opfs-sahpool` → міграції → господар вкладок → дії з `outbox` → синхронізація за курсором → пошук FTS5 → `persist()` та експорт → очищення під час виходу → тести в Node.js.
