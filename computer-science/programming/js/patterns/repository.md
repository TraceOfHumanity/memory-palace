# Repository — патерн «колекція, за якою стоїть база»

Правило «прострочене замовлення не можна скасувати» не має нічого спільного з SQL. Але знайти його часто можна лише між `SELECT` і `UPDATE`, упереміш із назвами стовпців. Repository проводить межу: по один бік — правила й об'єкти, по другий — таблиці, запити, драйвер. Для правил сховище виглядає як звичайна колекція, у якій можна знайти й покласти.

Пов'язані нотатки: [adapter](adapter.md), [specification](specification.md), [dependency injection](dependency-injection.md), [facade](facade.md), [[05-dependency-inversion]], [[20 Версії і знімки]], [[Патерни — зміст]].

---

## 1. Що таке Repository

Repository — патерн рівня застосунку (він є в книзі Мартіна Фаулера «Patterns of Enterprise Application Architecture», а поширив його Ерік Еванс у «Domain-Driven Design»): об'єкт, що **вдає колекцію** об'єктів предметної області й ховає, де та як вони зберігаються.

Слово «вдає» пояснює форму. У колекції питають словами справи: `orders.overdue(today)`, а не `SELECT … WHERE due < ?`. Вона повертає замовлення, а не рядки таблиці. І вона одна на **цілість**: замовлення разом із його рядками, бо окремо рядок замовлення не має сенсу.

Остання думка важлива. Таку цілість звуть **агрегатом**: група об'єктів, яку читають, перевіряють і зберігають разом. Репозиторій роблять на агрегат, а не на таблицю. Таблиць `orders` і `order_lines` дві, репозиторій один.

## 2. Навіщо шар

Ось як буває без нього:

```js
import { DatabaseSync } from "node:sqlite";
const db = new DatabaseSync(":memory:");
db.exec(
  "CREATE TABLE orders (id INTEGER PRIMARY KEY, status TEXT, due_at TEXT); INSERT INTO orders VALUES (1, 'new', '2027-01-10'), (2, 'sent', '2027-01-01')",
);
const cancel = (id) => {
  const row = db.prepare("SELECT status, due_at FROM orders WHERE id = ?").get(id);
  if (row.status === "sent") throw new Error("already sent");
  db.prepare("UPDATE orders SET status = 'cancelled' WHERE id = ?").run(id);
};
cancel(1);
console.log({ ...db.prepare("SELECT * FROM orders WHERE id = 1").get() });
```

```text
{ id: 1, status: 'cancelled', due_at: '2027-01-10' }
```

Працює, і для десяти таких функцій цього досить. Ціна стає видна пізніше. Правило «надіслане не скасовують» перевіряється тільки з базою. Перейменування `due_at` зачіпає всі функції. А та сама умова «прострочене» записана в п'яти запитах, і в одному з них — із помилкою.

## 3. Будова: правила, порт, дві реалізації

Спершу правила — без жодного слова про сховище:

```js
const createOrder = ({ id, status = "new", due, lines = [] }) => {
  const order = {
    id,
    get status() { return status; },
    get due() { return due; },
    get lines() { return [...lines]; },
    get total() { return lines.reduce((s, l) => s + l.price * l.count, 0); },
    addLine(name, price, count = 1) {
      if (status !== "new") throw new Error(`order ${id} is ${status}`);
      lines = [...lines, { name, price, count }];
    },
    cancel() {
      if (status === "sent") throw new Error("already sent");
      status = "cancelled";
    },
  };
  return order;
};
```

Далі сховище в пам'яті. Воно маленьке, але робить одну неочевидну річ — зберігає **знімок**, а не сам об'єкт:

```js
const memoryOrders = () => {
  const rows = new Map();
  const snapshot = (o) =>
    structuredClone({ id: o.id, status: o.status, due: o.due, lines: o.lines });
  return {
    async get(id) {
      const r = rows.get(id);
      return r ? createOrder(structuredClone(r)) : null;
    },
    async save(order) {
      rows.set(order.id, snapshot(order));
    },
    async overdue(today) {
      return [...rows.values()]
        .filter((r) => r.status === "new" && r.due < today)
        .map((r) => createOrder(structuredClone(r)));
    },
  };
};
```

Якби воно віддавало той самий об'єкт, тест пройшов би навіть тоді, коли забули `save`: зміна й так була б «у сховищі». А зі справжньою базою — ні. Підробка, що поводиться поблажливіше за справжнє, ховає помилки.

І справжнє, на SQLite:

```js
import { DatabaseSync } from "node:sqlite";
const sqliteOrders = (db) => {
  db.exec(`CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY, status TEXT NOT NULL, due_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS order_lines (order_id INTEGER NOT NULL REFERENCES orders(id), name TEXT, price INTEGER, count INTEGER)`);
  const restore = (row) =>
    row &&
    createOrder({
      id: row.id,
      status: row.status,
      due: row.due_at,
      lines: db
        .prepare("SELECT name, price, count FROM order_lines WHERE order_id = ? ORDER BY rowid")
        .all(row.id)
        .map((l) => ({ ...l })),
    });
  return {
    async get(id) {
      return restore(db.prepare("SELECT * FROM orders WHERE id = ?").get(id)) ?? null;
    },
    async save(order) {
      db.exec("SAVEPOINT save_order");
      try {
        db.prepare(
          "INSERT INTO orders VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET status = excluded.status, due_at = excluded.due_at",
        ).run(order.id, order.status, order.due);
        db.prepare("DELETE FROM order_lines WHERE order_id = ?").run(order.id);
        for (const l of order.lines)
          db.prepare("INSERT INTO order_lines VALUES (?, ?, ?, ?)").run(
            order.id,
            l.name,
            l.price,
            l.count,
          );
        db.exec("RELEASE save_order");
      } catch (e) {
        db.exec("ROLLBACK TO save_order; RELEASE save_order");
        throw e;
      }
    },
    async overdue(today) {
      return db
        .prepare("SELECT * FROM orders WHERE status = 'new' AND due_at < ? ORDER BY id")
        .all(today)
        .map(restore);
    },
  };
};
```

Тепер обидва мають виконувати ті самі вимоги, і їх перевіряє **один** набір:

```js
const contract = async (orders) => {
  const failed = [];
  const check = (name, ok) => { if (!ok) failed.push(name); };
  const order = createOrder({ id: 1, due: "2027-01-01" });
  order.addLine("Tea", 90, 2);
  await orders.save(order);
  order.cancel();
  check("unsaved changes stay invisible", (await orders.get(1)).status === "new");
  check("lines survive", (await orders.get(1)).total === 180);
  check("missing is null", (await orders.get(99)) === null);
  check("finds overdue", (await orders.overdue("2027-02-01")).length === 1);
  await orders.save(order);
  check("cancelled is not overdue", (await orders.overdue("2027-02-01")).length === 0);
  return failed.length ? failed : "ok";
};
console.log(await contract(memoryOrders()), await contract(sqliteOrders(new DatabaseSync(":memory:"))));
```

```text
ok ok
```

Це і є та впевненість, яка дозволяє перевіряти всі правила з підробкою в пам'яті, а до справжньої бази йти кількома тестами.

## 4. Хто користується

Сценарій отримує репозиторій через параметр і читається як опис справи:

```js
const cancelOverdue = ({ orders, today }) => async () => {
  const found = await orders.overdue(today());
  for (const order of found) {
    order.cancel();
    await orders.save(order);
  }
  return found.map((o) => o.id);
};
const orders = memoryOrders();
await orders.save(createOrder({ id: 1, due: "2027-01-01" }));
await orders.save(createOrder({ id: 2, due: "2027-03-01" }));
console.log(await cancelOverdue({ orders, today: () => "2027-02-01" })(), (await orders.get(1)).status);
```

```text
[ 1 ] cancelled
```

Напрям залежностей тут перевернуто: угоду `orders` визначає **сценарій** («мені треба `overdue` і `save`»), а модуль бази під неї підлаштовується. Це [[05-dependency-inversion]] на практиці.

## 5. Unit of Work: усе або нічого

Переказ змінює два рахунки. Два окремі `save` — це дві транзакції, і між ними можна впасти. Потрібна річ, що збирає зміни й зберігає їх **разом**. Її звуть Unit of Work.

Найпростіший і найчастіше достатній вигляд — функція, у якій діє транзакція:

```js
import { DatabaseSync } from "node:sqlite";
const db = new DatabaseSync(":memory:");
db.exec(
  "CREATE TABLE accounts (id TEXT PRIMARY KEY, balance INTEGER CHECK (balance >= 0)); INSERT INTO accounts VALUES ('a', 100), ('b', 0)",
);
const accountsIn = (tx) => ({
  get: (id) => ({ ...tx.prepare("SELECT * FROM accounts WHERE id = ?").get(id) }),
  save: (a) => tx.prepare("UPDATE accounts SET balance = ? WHERE id = ?").run(a.balance, a.id),
});
const unitOfWork = (work) => {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = work({ accounts: accountsIn(db) });
    db.exec("COMMIT");
    return result;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
};
const transfer = (from, to, sum) =>
  unitOfWork(({ accounts }) => {
    const [a, b] = [accounts.get(from), accounts.get(to)];
    accounts.save({ ...b, balance: b.balance + sum });
    accounts.save({ ...a, balance: a.balance - sum });
  });
transfer("a", "b", 30);
try {
  transfer("a", "b", 500);
} catch (e) {
  console.log(e.message);
}
console.log(accountsIn(db).get("a").balance, accountsIn(db).get("b").balance);
```

```text
CHECK constraint failed: balance >= 0
70 30
```

Друга спроба вже додала гроші одержувачу, і тільки потім упала. Відкат повернув усе.

Репозиторії народжуються **всередині** роботи й прив'язані до її транзакції. Тому випадково зберегти повз неї неможливо: іншого `accounts` просто немає під рукою. Сам репозиторій транзакцій верхнього рівня не відкриває — він не знає, що ще має статися разом із ним.

Повний вигляд (Hibernate, MikroORM) ще й сам помічає, що змінилося, і при завершенні робить потрібні запити. Це зручно й небезпечно водночас: запити йдуть не там, де їх видно в коді.

## 6. Identity Map: один рядок — один об'єкт

Двічі взяли замовлення 1 у різних частинах сценарію, у кожній змінили своє, обидві зберегли. Друге збереження затерло перше:

```js
const withIdentityMap = (orders) => {
  const loaded = new Map();
  return {
    ...orders,
    get(id) {
      if (!loaded.has(id)) loaded.set(id, orders.get(id));
      return loaded.get(id);
    },
  };
};
for (const wrap of [(o) => o, withIdentityMap]) {
  const base = memoryOrders();
  await base.save(createOrder({ id: 1, due: "2027-01-01" }));
  const orders = wrap(base);
  const [first, second] = [await orders.get(1), await orders.get(1)];
  first.addLine("Tea", 90);
  second.addLine("Cup", 50);
  await orders.save(first);
  await orders.save(second);
  console.log(
    first === second,
    (await base.get(1)).lines.map((l) => l.name),
  );
}
```

```text
false [ 'Cup' ]
true [ 'Tea', 'Cup' ]
```

Identity Map гарантує: у межах однієї роботи один ідентифікатор — один об'єкт. Живе вона **стільки ж, скільки робота**. Якщо зробити її спільною на процес, вийде кеш, що ніколи не старіє.

## 7. Двоє одночасно

Identity Map не допоможе, коли двоє людей відкрили те саме замовлення в різних запитах. Між `get` і `save` минув час, і `save` затре чужу зміну. Найпоширеніший лік — версія:

```js
const createStore = () => {
  const rows = new Map();
  return {
    get: (id) => structuredClone(rows.get(id)),
    save(entity) {
      const current = rows.get(entity.id);
      if ((current?.version ?? 0) !== (entity.version ?? 0))
        throw new Error(`conflict: you have v${entity.version}, stored is v${current.version}`);
      rows.set(entity.id, structuredClone({ ...entity, version: (entity.version ?? 0) + 1 }));
    },
  };
};
const store = createStore();
store.save({ id: 1, address: "Kyiv", note: "" });
const [ann, bo] = [store.get(1), store.get(1)];
store.save({ ...ann, address: "Lviv" });
try {
  store.save({ ...bo, note: "call first" });
} catch (e) {
  console.log(e.message);
}
console.log(store.get(1));
```

```text
conflict: you have v1, stored is v2
{ id: 1, address: 'Lviv', note: '', version: 2 }
```

У SQL це `UPDATE … WHERE id = ? AND version = ?` і перевірка, чи змінено рівно один рядок. Конфлікт віддають тому, хто може його розв'язати: повторити сценарій спочатку або показати людині обидві версії.

## 8. Де патерн тріщить

**Загальний `Repository<T>`** із `find(filter)`, `findAll`, `update(id, patch)`. Здається заощадженням, а насправді це та сама база з гіршою мовою запитів. Слів справи в ньому немає, правил теж: `update(id, { status: "cancelled" })` обходить `cancel()`.

**Вибух методів**: `findByStatusAndCityAndDate…`. Тут допомагає [specification](specification.md) — умова окремим об'єктом.

**Запити для показу.** Таблиця на екрані бере три поля з чотирьох таблиць із сортуванням і підсумком. Тягти заради цього сто агрегатів — марнота. Читання для показу роблять **окремо**: функція з прямим SQL повертає готові рядки. Змінюють через репозиторій, показують через запит — найпростіша форма поділу команд і запитів (CQRS).

**N + 1.** Метод `get` у циклі — сто запитів. Потрібен `getMany(ids)`.

**Чи потрібен він, якщо є ORM?** Prisma чи Drizzle вже ховають SQL. Окремий шар виправданий, якщо правил багато й хочеться перевіряти їх без бази, або якщо дані збираються з кількох джерел. Для простого «прочитати — показати — записати форму» він лише додає файли.

## Ключовий приклад: підписка, термін якої минає

Раз на день закривати прострочені підписки.

**Спосіб 1. Одним запитом.**

```js
import { DatabaseSync } from "node:sqlite";
const db = new DatabaseSync(":memory:");
db.exec(
  "CREATE TABLE subs (id INTEGER, until TEXT, status TEXT); INSERT INTO subs VALUES (1, '2027-01-01', 'active'), (2, '2027-09-01', 'active')",
);
console.log(
  db
    .prepare("UPDATE subs SET status = 'closed' WHERE status = 'active' AND until < ?")
    .run("2027-02-01").changes,
);
```

```text
1
```

Найшвидше й неподільно. Для мільйона рядків це **правильна** відповідь, доки правило вміщується в умову.

**Спосіб 2. Через репозиторій.**

```js
const close = (sub, today) => {
  if (sub.status !== "active" || sub.until >= today) return sub;
  return sub.autoRenew ? { ...sub, until: "renewed" } : { ...sub, status: "closed" };
};
const rows = new Map([
  [1, { id: 1, until: "2027-01-01", status: "active" }],
  [2, { id: 2, until: "2027-01-01", status: "active", autoRenew: true }],
]);
const subs = {
  expiring: async (today) => [...rows.values()].filter((s) => s.until < today),
  save: async (s) => rows.set(s.id, s),
};
const run = async (today) => {
  for (const s of await subs.expiring(today)) await subs.save(close(s, today));
};
await run("2027-02-01");
console.log([...rows.values()].map((s) => `${s.id}:${s.status}:${s.until}`));
```

```text
[ '1:closed:2027-01-01', '2:active:renewed' ]
```

Правило ускладнилося (автоматичне продовження) і стало чистою функцією, яку перевіряють без сховища.

**Спосіб 3. Репозиторій знає масове слово.**

```js
const subs = (rows) => ({
  closeExpired: async (today) => {
    let n = 0;
    for (const s of rows)
      if (s.status === "active" && s.until < today && !s.autoRenew) {
        s.status = "closed";
        n++;
      }
    return n;
  },
});
const rows = [
  { until: "2027-01-01", status: "active" },
  { until: "2027-01-01", status: "active", autoRenew: true },
];
console.log(await subs(rows).closeExpired("2027-02-01"));
```

```text
1
```

У реалізації на SQL це знову один `UPDATE`. Ззовні — слово справи.

**Урок:** репозиторій — не заборона на SQL, а місце, де він живе. Масову дію називають одним методом, складне правило виносять у чисту функцію; обидва рішення не випускають стовпців назовні.

## Кілька способів зрозуміти

- **Бібліотекар.** Ви просите книжку за назвою, а не йдете на третій поверх до стелажа 14.
- **Колекція з пам'яттю.** `Map`, що переживає перезапуск.
- **Перехідник** до бази, тільки угоду пише предметна область.
- **Межа мов.** З одного боку «замовлення, прострочене», з другого — «рядок, стовпець».

## Передбачте

**1.** `const o = await orders.get(1); o.cancel();` — і все. Що в базі?

*Міркування:* нічого не змінилося: зміна живе в пам'яті, доки не покликали `save`. У ORM з автоматичним стеженням відповідь інша, тож це треба знати про свій інструмент.

**2.** Репозиторій повертає `null`, коли не знайдено. Чому не виняток?

*Міркування:* чи це помилка, знає лише той, хто питав. Тому часто роблять два методи: `find` (може не бути) і `get` (мусить бути, інакше виняток).

**3.** Identity Map тримають у змінній модуля сервера. Що станеться за добу?

*Міркування:* пам'ять росте, а користувачі бачать учорашні дані: вона не знає про зміни інших процесів.

## Типові помилки

- **Репозиторій на кожну таблицю**, а не на цілість.
- **Назовні стирчить сховище**: метод приймає шматок SQL або повертає рядок зі стовпцями.
- **Правила в репозиторії**: `save`, що сам рахує знижку.
- **Транзакція всередині `save`**, коли зберегти треба двоє.
- **Поблажлива підробка** в пам'яті.
- **Сторінка списку через агрегати.**

## Шпаргалка

- Вдає колекцію; один на агрегат; слова справи.
- Угоду диктує сценарій, база підлаштовується.
- Один набір вимог для пам'яті й справжнього.
- Unit of Work — межа транзакції; репозиторії народжуються всередині.
- Identity Map — на час роботи; версія — проти одночасних змін.
- Показ — окремим запитом.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чим репозиторій відрізняється від обгортки довкола `db.query`?

**2.** Кошик складається з рядків і купона. Скільки потрібно репозиторіїв?

**3.** Чому підробка в пам'яті має віддавати копії?

### Рівень 2. Розібратися

**4.** У сервісі є `orders.find({ status: "new", due: { $lt: today } })`. Що просочилося?

**5.** Звіт «продажі за місяць по містах» працює 40 секунд через `orders.all()`. Що робити?

**6.** Двоє одночасно роблять `get`, `addLine`, `save`. Версії немає. Що в базі?

### Рівень 3. Написати

**7.** Unit of Work у пам'яті: зміни видно всередині, а зовні — лише після успіху.

**8.** Повтор сценарію при конфлікті версій, не більш як `n` разів.

**9.** `getMany`, що зливає окремі `get` однієї миті в один запит.

### Відповіді

1. Угодою: репозиторій говорить словами справи й повертає готові цілі об'єкти. Обгортка — мовою бази.

2. Один: рядки й купон не живуть без кошика й перевіряються разом із ним.

3. Щоб забутий `save` виявився в тесті, як виявиться зі справжньою базою.

4. Мова запитів MongoDB і назви полів. Метод мав би зватися `orders.overdue(today)`.

5. Написати окремий запит на читання з `GROUP BY`. Репозиторій — для змін, а не для звітів.

6. Лишиться рядок того, хто зберіг другим; перший загублено (lost update). Потрібна версія або блокування.

7. Один із розв'язків:

   ```js
   const createDb = (rows = new Map()) => ({
     rows,
     async work(f) {
       const changes = new Map();
       const result = await f({
         get: async (id) => structuredClone(changes.get(id) ?? rows.get(id) ?? null),
         save: async (e) => { changes.set(e.id, structuredClone(e)); },
       });
       for (const [id, e] of changes) rows.set(id, e);
       return result;
     },
   });
   const db = createDb();
   await db.work(async (t) => { await t.save({ id: 1, n: 1 }); console.log(await t.get(1), db.rows.size); });
   await db.work(async (t) => { await t.save({ id: 1, n: 2 }); throw new Error("no"); }).catch(() => {});
   console.log(db.rows.get(1));
   ```

   ```text
   { id: 1, n: 1 } 0
   { id: 1, n: 1 }
   ```

8. Один із розв'язків:

   ```js
   class Conflict extends Error {}
   const withRetry =
     (times) =>
     (scenario) =>
     async (...args) => {
       for (let attempt = 1; ; attempt++) {
         try {
           return await scenario(...args);
         } catch (e) {
           if (!(e instanceof Conflict) || attempt === times) throw e;
         }
       }
     };
   const row = { version: 0, lines: [] };
   const repo = {
     get: async () => structuredClone(row),
     save: async (o) => {
       if (o.version !== row.version) throw new Conflict("changed");
       Object.assign(row, structuredClone(o), { version: o.version + 1 });
     },
   };
   let runs = 0;
   const addLine = withRetry(5)(async (name) => {
     runs++;
     const o = await repo.get();
     o.lines.push(name);
     await repo.save(o);
   });
   await Promise.all(["Tea", "Cup", "Pot"].map(addLine));
   console.log(row.lines, row.version, runs);
   ```

   ```text
   [ 'Tea', 'Cup', 'Pot' ] 3 6
   ```

   Повторюють **увесь** сценарій разом із читанням: повторити лише `save` означало б затерти чуже.

9. Один із розв'язків:

   ```js
   const batched = (loadMany) => {
     let wanted = null;
     return (id) => {
       if (!wanted) {
         wanted = new Set();
         const ids = wanted;
         wanted.result = Promise.resolve().then(() => {
           wanted = null;
           return loadMany([...ids]);
         });
       }
       wanted.add(id);
       return wanted.result.then((found) => found.get(id) ?? null);
     };
   };
   let queries = 0;
   const get = batched(async (ids) => {
     queries++;
     return new Map(ids.filter((i) => i < 10).map((i) => [i, `order ${i}`]));
   });
   console.log(await Promise.all([1, 2, 2, 99].map(get)), queries);
   ```

   ```text
   [ 'order 1', 'order 2', 'order 2', null ] 1
   ```
