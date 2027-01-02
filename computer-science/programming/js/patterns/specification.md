# Specification — патерн «умова як річ»

«Постійний клієнт із Києва, який не купував два місяці». Цю умову треба застосувати тричі: вибрати таких із бази, перевірити одного перед знижкою і пояснити підтримці, чому комусь знижки не дали. Якщо умова — це рядок у `if`, її напишуть тричі трьома мовами. Specification робить умову окремою річчю, яку можна скласти, виконати, перекласти й прочитати.

Пов'язані нотатки: [repository](repository.md), [strategy](strategy.md), [composite](composite.md), [interpreter](interpreter.md), [[01 Функціональне мислення]], [[06 Ефекти як дані]], [[Патерни — зміст]].

---

## 1. Що таке Specification

Specification — патерн рівня застосунку (Еванс і Фаулер): умову предметної області подають об'єктом, що відповідає «так» чи «ні», і складають із простіших через **і**, **або**, **не**.

У найпростішому вигляді це предикат — функція `x → boolean`, яку складають:

```js
const and = (...ps) => (x) => ps.every((p) => p(x));
const or = (...ps) => (x) => ps.some((p) => p(x));
const not = (p) => (x) => !p(x);
const fromCity = (city) => (c) => c.city === city;
const ordersAtLeast = (n) => (c) => c.orders >= n;
const silentSince = (date) => (c) => c.lastOrder < date;
const loyal = ordersAtLeast(10);
const toWinBack = and(loyal, fromCity("Kyiv"), silentSince("2026-11-01"));
const clients = [
  { name: "Ann", city: "Kyiv", orders: 12, lastOrder: "2026-10-01" },
  { name: "Bo", city: "Kyiv", orders: 12, lastOrder: "2026-12-20" },
  { name: "Di", city: "Lviv", orders: 30, lastOrder: "2026-01-01" },
];
console.log(clients.filter(toWinBack).map((c) => c.name), clients.filter(and(loyal, not(toWinBack))).length);
```

```text
[ 'Ann' ] 2
```

Складене має той самий вигляд, що й частини, тому його можна складати далі: це [composite](composite.md). Виграш уже тут: слово «постійний» визначено **раз**. Завтра поріг стане двадцять — зміниться один рядок.

## 2. Чого не вміє функція

Предикат — чорна скринька. Його можна тільки виконати. А питань до умови більше:

- **Знайди** таких у базі на мільйон рядків, не завантажуючи всіх.
- **Чому** ні?
- **Збережи** її: маркетолог склав умову сам.
- **Чи не перекривається** вона з іншою?

На жодне функція не відповість: усередину не зазирнути. (Читати її текст через `toString` — глухий кут: зовнішні змінні там не видно.)

Вихід — зробити умову **даними**, а виконання — однією з операцій над ними:

```js
const eq = (field, value) => ({ op: "eq", field, value });
const gte = (field, value) => ({ op: "gte", field, value });
const lt = (field, value) => ({ op: "lt", field, value });
const and = (...parts) => ({ op: "and", parts });
const or = (...parts) => ({ op: "or", parts });
const not = (part) => ({ op: "not", part });
```

```js
const matches = (spec, x) => {
  switch (spec.op) {
    case "eq": return x[spec.field] === spec.value;
    case "gte": return x[spec.field] >= spec.value;
    case "lt": return x[spec.field] < spec.value;
    case "and": return spec.parts.every((p) => matches(p, x));
    case "or": return spec.parts.some((p) => matches(p, x));
    case "not": return !matches(spec.part, x);
    default: throw new Error(`unknown condition "${spec.op}"`);
  }
};
```

```js
const toWinBack = and(gte("orders", 10), eq("city", "Kyiv"), lt("lastOrder", "2026-11-01"));
console.log(matches(toWinBack, { city: "Kyiv", orders: 12, lastOrder: "2026-10-01" }));
const saved = JSON.stringify(toWinBack);
console.log(matches(JSON.parse(saved), { city: "Lviv", orders: 12, lastOrder: "2026-10-01" }), saved.length);
```

```text
true
false 158
```

Умова пережила `JSON.stringify`: її можна покласти в базу, передати серверові, показати в редакторі правил.

## 3. Та сама умова — у SQL

Друга операція над тими самими даними — переклад. Значення йдуть **окремо**, через параметри, а назви полів проходять крізь перелік дозволених:

```js
const columns = { orders: "orders_count", city: "city", lastOrder: "last_order_at" };
const toSql = (spec) => {
  const params = [];
  const compare = { eq: "=", gte: ">=", lt: "<" };
  const go = (s) => {
    if (s.op in compare) {
      if (!Object.hasOwn(columns, s.field)) throw new Error(`unknown field "${s.field}"`);
      params.push(s.value);
      return `${columns[s.field]} ${compare[s.op]} ?`;
    }
    if (s.op === "not") return `NOT (${go(s.part)})`;
    if (s.op === "and") return s.parts.length ? `(${s.parts.map(go).join(" AND ")})` : "1 = 1";
    if (s.op === "or") return s.parts.length ? `(${s.parts.map(go).join(" OR ")})` : "1 = 0";
    throw new Error(`unknown condition "${s.op}"`);
  };
  return { where: go(spec), params };
};
```

```js
import { DatabaseSync } from "node:sqlite";
const db = new DatabaseSync(":memory:");
db.exec("CREATE TABLE clients (name TEXT, city TEXT, orders_count INTEGER, last_order_at TEXT)");
const clients = [
  ["Ann", "Kyiv", 12, "2026-10-01"],
  ["Bo", "Kyiv", 12, "2026-12-20"],
  ["Di", "Lviv", 30, "2026-01-01"],
];
for (const c of clients) db.prepare("INSERT INTO clients VALUES (?, ?, ?, ?)").run(...c);
const spec = and(gte("orders", 10), or(eq("city", "Lviv"), lt("lastOrder", "2026-11-01")));
const { where, params } = toSql(spec);
console.log(where, params);
console.log(
  db
    .prepare(`SELECT name FROM clients WHERE ${where} ORDER BY name`)
    .all(...params)
    .map((r) => r.name),
);
console.log(
  clients
    .map(([name, city, orders, lastOrder]) => ({ name, city, orders, lastOrder }))
    .filter((c) => matches(spec, c))
    .map((c) => c.name),
);
```

```text
(orders_count >= ? AND (city = ? OR last_order_at < ?)) [ 10, 'Lviv', '2026-11-01' ]
[ 'Ann', 'Di' ]
[ 'Ann', 'Di' ]
```

Дві відповіді збіглися, і це не випадковість, а обов'язок. Обидва виконавці читають одну умову, тож їхню згоду варто перевіряти навмисно — на випадкових умовах і даних, як це робиться в задачі 9.

Дві дрібниці, що стають дірами. Порожнє «і» — правда, порожнє «або» — неправда; якщо про це забути, вийде `WHERE ()` або, гірше, фільтр, який нічого не фільтрує. І якщо назву поля брати просто з умови, яку склав користувач, у запит потрапить будь-що: перелік `columns` — захист, а не зручність.

## 4. `NULL`: місце, де мови розходяться

У JavaScript `null < "2026-11-01"` — неправда (а `null < 5` — правда, бо `null` стає нулем), у SQL — **невідомо**. Для простої умови різниці не видно, а під `NOT` вона проявляється:

```js
import { DatabaseSync } from "node:sqlite";
const db = new DatabaseSync(":memory:");
db.exec(
  "CREATE TABLE clients (name TEXT, city TEXT); INSERT INTO clients VALUES ('Ann', 'Kyiv'), ('Cy', NULL)",
);
const spec = not(eq("city", "Kyiv"));
const { where, params } = toSql(spec);
console.log(
  "sql:",
  db
    .prepare(`SELECT name FROM clients WHERE ${where}`)
    .all(...params)
    .map((r) => r.name),
);
console.log(
  "js:",
  [
    { name: "Ann", city: "Kyiv" },
    { name: "Cy", city: null },
  ]
    .filter((c) => matches(spec, c))
    .map((c) => c.name),
);
```

```text
sql: []
js: [ 'Cy' ]
```

«Не з Києва» — чи це той, чиє місто невідоме? SQL каже «не знаю» і не показує. Рішення має ухвалити людина, а переклад — виконати його: `city IS NOT ?` у SQLite (або `IS DISTINCT FROM` у PostgreSQL) порівнює `NULL` так, як JavaScript.

## 5. Чому ні: пояснення

Третя операція над тими самими даними — і та, за яку дякуватиме підтримка:

```js
const words = { orders: "orders", city: "city", lastOrder: "last order" };
const explain = (s, x) => {
  if (matches(s, x)) return [];
  switch (s.op) {
    case "and":
      return s.parts.flatMap((p) => explain(p, x));
    case "or":
      return [`none of: ${s.parts.map((p) => explain(p, x).join(" and ")).join("; ")}`];
    case "not":
      return [`excluded by ${JSON.stringify(s.part)}`];
    default:
      return [
        `${words[s.field]} is ${x[s.field]}, needs ${{ eq: "", gte: "at least ", lt: "before " }[s.op]}${s.value}`,
      ];
  }
};
const discount = and(gte("orders", 10), or(eq("city", "Lviv"), lt("lastOrder", "2026-11-01")));
console.log(explain(discount, { orders: 3, city: "Kyiv", lastOrder: "2026-12-01" }));
console.log(explain(discount, { orders: 12, city: "Lviv", lastOrder: "2026-12-01" }));
```

```text
[
  'orders is 3, needs at least 10',
  'none of: city is Kyiv, needs Lviv; last order is 2026-12-01, needs before 2026-11-01'
]
[]
```

Пояснення ніколи не розійдеться з правилом, бо виведене з нього ж.

## 6. Перетворення умов

Дані можна ще й спростити. Наприклад, заштовхати `not` до самих порівнянь за законами де Моргана: «не (А і Б)» — це «не А **або** не Б».

```js
const negate = (s) =>
  s.op === "and"
    ? or(...s.parts.map(negate))
    : s.op === "or"
      ? and(...s.parts.map(negate))
      : s.op === "not"
        ? pushNot(s.part)
        : not(s);
const pushNot = (s) =>
  s.op === "not" ? negate(s.part) : s.parts ? { ...s, parts: s.parts.map(pushNot) } : s;
const show = (s) =>
  s.op === "not"
    ? `!${show(s.part)}`
    : s.parts
      ? `(${s.parts.map(show).join(s.op === "and" ? " & " : " | ")})`
      : `${s.field}:${s.op}:${s.value}`;
const original = not(and(eq("city", "Kyiv"), not(gte("orders", 10))));
const simple = pushNot(original);
console.log(show(original), "→", show(simple));
const all = ["Kyiv", "Lviv"].flatMap((city) => [3, 12].map((orders) => ({ city, orders })));
console.log(all.every((x) => matches(original, x) === matches(simple, x)));
```

```text
!(city:eq:Kyiv & !orders:gte:10) → (!city:eq:Kyiv | orders:gte:10)
true
```

Так само планувальник бази переписує ваші запити: [[17 Пошук плану]].

## 7. Коли досить функції

Дані потрібні, коли умову мають **прочитати** щонайменше двоє: пам'ять і база, правило й пояснення, код і редактор. Якщо її лише виконують, вистачить предикатів. Вони коротші, їх перевіряє TypeScript, і в них можна написати будь-що.

І межа: щойно користувачі попросять у правилах обчислень («сума більша за три середніх»), дані перетворюються на мову. Це вже [interpreter](interpreter.md), і його варто будувати свідомо, а не дописувати `op` за `op`.

## Ключовий приклад: хто отримує безкоштовну доставку

Правило: замовлення від 1000 **або** постійний клієнт, але не за кордон.

**Спосіб 1. Умова на місці.**

```js
const isFree = (o) => (o.total >= 1000 || o.client.orders >= 10) && o.country === "UA";
console.log(isFree({ total: 500, client: { orders: 12 }, country: "UA" }));
```

```text
true
```

Якщо місце одне, на цьому й зупиніться.

**Спосіб 2. Названі предикати.**

```js
const big = (o) => o.total >= 1000;
const loyal = (o) => o.client.orders >= 10;
const domestic = (o) => o.country === "UA";
const and = (...p) => (x) => p.every((f) => f(x));
const or = (...p) => (x) => p.some((f) => f(x));
const freeDelivery = and(domestic, or(big, loyal));
console.log(freeDelivery({ total: 500, client: { orders: 12 }, country: "PL" }));
```

```text
false
```

Правило читається майже як речення, а `loyal` піде й у знижки.

**Спосіб 3. Дані.**

```js
const freeDelivery = and(eq("country", "UA"), or(gte("total", 1000), gte("clientOrders", 10)));
const order = { country: "UA", total: 870, clientOrders: 2 };
const hint = (o) => {
  const need = freeDelivery.parts[1].parts[0].value - o.total;
  return matches(freeDelivery, o) ? "free" : `add ${need} more for free delivery`;
};
console.log(hint(order));
```

```text
add 130 more for free delivery
```

Підказка «додайте ще на 130» узяла поріг **із самого правила**. Змінять тисячу на півтори — підказка не збреше.

**Урок:** умова проходить три стадії: вираз, названа функція, дані. Переходьте далі лише тоді, коли з'явився ще один читач.

## Кілька способів зрозуміти

- **Анкета.** Не людина вирішує, а перелік пунктів, який можна дати будь-якому перевіряльнику.
- **Множина.** Умова — це множина тих, хто їй відповідає; «і» — перетин, «або» — об'єднання, «не» — доповнення.
- **Вираз без виконання.** Записали, що треба порівняти, але ще не порівняли.
- **Фільтр у магазині**, який ви зібрали галочками.

## Передбачте

**1.** `matches(and(), x)` і `matches(or(), x)`?

*Міркування:* `true` і `false`: `every` на порожньому правдивий, `some` — ні. Фільтр без галочок, складений через «або», не покаже нічого.

**2.** `and(a, b)` у пам'яті спиняється на першому «ні». А в SQL?

*Міркування:* порядок вибирає планувальник, і покладатися на нього не можна: «спершу перевір, що не нуль, тоді поділи» у SQL не гарантовано.

**3.** Умову з `lt("lastOrder", "2026-11-01")` зберегли в базі як «не купував два місяці». Що з нею буде за рік?

*Міркування:* дата застигла. Треба зберігати **відносне**: `{ op: "olderThanDays", value: 60 }`, а «сьогодні» передавати при виконанні.

## Типові помилки

- **Дані заради одного читача.**
- **Назви полів і значення, вклеєні в SQL.**
- **Розбіжність через `NULL`** або через порівняння тексту (регістр, абетка).
- **Невідомий `op` мовчки стає `true`.**
- **Застиглі дати.**
- **Дія в умові**: перевірка, що щось записує.

## Шпаргалка

- Предикати: `and`, `or`, `not` — функції над функціями.
- Дані: `{ op, … }` і кілька читачів: виконати, у SQL, пояснити, спростити.
- Порожнє «і» — так, порожнє «або» — ні.
- Поля — лише з переліку, значення — лише параметрами.
- Виконавці мають збігатися: перевіряйте їх одне одним.
- Потрібні обчислення — це вже мова.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чим Specification відрізняється від Strategy?

**2.** Назвіть трьох «читачів» однієї умови.

**3.** Чому складена умова — це Composite?

### Рівень 2. Розібратися

**4.** Що виведе код?

```js
const not = (p) => (x) => !p(x);
const all = (...ps) => (x) => ps.every((p) => p(x));
const even = (n) => n % 2 === 0;
const big = (n) => n > 5;
console.log([1, 4, 6, 7].filter(not(all(even, big))));
```

**5.** Список фільтрується в JavaScript, а кількість сторінок рахує база. Користувач бачить порожню третю сторінку. Чому?

**6.** Правило «вік від 18» записали `gte("age", 18)`, а вік у частини клієнтів — рядок `"9"`. Що станеться?

### Рівень 3. Написати

**7.** Перевірка умови, що прийшла ззовні: дозволені дії, поля, типи значень і найбільша глибина.

**8.** «Найближче до успіху»: скільки простих умов не виконано (для «або» — найменша кількість).

**9.** Звірити `matches` із `toSql` на двохстах випадкових умовах.

### Відповіді

1. Стратегія — будь-який спосіб зробити щось; специфікація — лише відповідь «так/ні», зате вона складається логічно й може бути прочитана.

2. Перевірка об'єкта в пам'яті, переклад у запит, пояснення людині. Ще — редактор правил.

3. «І» містить умови, які самі можуть бути «і», а виклик однаковий у простої й складеної.

4. `[ 1, 4, 7 ]`: відкинуто лише 6, яке і парне, і більше за п'ять.

5. Дві копії умови розійшлися, або фільтрують після поділу на сторінки. Фільтр має бути один і виконуватися там, де рахують.

6. `"9" >= 18` приведе рядок до числа й дасть `false` — тут пощастило. А `"9" >= "18"` порівнює текст і дає `true`. Типи треба впорядкувати на вході.

7. Один із розв'язків:

   ```js
   const fields = { city: "string", orders: "number" };
   const validate = (s, depth = 0) => {
     const fail = (m) => {
       throw new Error(m);
     };
     if (depth > 5) fail("too deep");
     if (typeof s !== "object" || s === null) fail("not a condition");
     if (s.op === "and" || s.op === "or") {
       if (!Array.isArray(s.parts) || !s.parts.length) fail(`"${s.op}" needs parts`);
       return { op: s.op, parts: s.parts.map((p) => validate(p, depth + 1)) };
     }
     if (s.op === "not") return { op: "not", part: validate(s.part, depth + 1) };
     if (!["eq", "gte", "lt"].includes(s.op)) fail(`unknown op "${s.op}"`);
     if (!Object.hasOwn(fields, s.field)) fail(`unknown field "${s.field}"`);
     if (typeof s.value !== fields[s.field]) fail(`"${s.field}" must be a ${fields[s.field]}`);
     return { op: s.op, field: s.field, value: s.value };
   };
   console.log(validate({ op: "not", part: { op: "eq", field: "city", value: "Kyiv", extra: 1 } }));
   for (const bad of [
     { op: "eq", field: "constructor", value: "x" },
     { op: "gte", field: "orders", value: "10" },
     { op: "and", parts: [] },
   ]) {
     try {
       validate(bad);
     } catch (e) {
       console.log(e.message);
     }
   }
   ```

   ```text
   { op: 'not', part: { op: 'eq', field: 'city', value: 'Kyiv' } }
   unknown field "constructor"
   "orders" must be a number
   "and" needs parts
   ```

   Функція **будує нову** умову лише з відомих полів, тож зайве не просочиться.

8. Один із розв'язків:

   ```js
   const missing = (s, x) => {
     if (s.op === "and") return s.parts.reduce((n, p) => n + missing(p, x), 0);
     if (s.op === "or") return Math.min(...s.parts.map((p) => missing(p, x)));
     return matches(s, x) ? 0 : 1;
   };
   const rule = and(
     eq("city", "Kyiv"),
     or(gte("orders", 10), and(gte("total", 1000), eq("vip", true))),
   );
   console.log(
     missing(rule, { city: "Lviv", orders: 1, total: 5000, vip: false }),
     missing(rule, { city: "Kyiv", orders: 10 }),
   );
   ```

   ```text
   2 0
   ```

9. Один із розв'язків:

   ```js
   import { DatabaseSync } from "node:sqlite";
   let seed = 7;
   const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
   const cities = ["Kyiv", "Lviv", "Odesa"];
   const simple = () =>
     [
       () => eq("city", cities[rnd(3)]),
       () => gte("orders", rnd(20)),
       () => lt("lastOrder", `2026-0${1 + rnd(9)}-01`),
     ][rnd(3)]();
   const random = (depth) =>
     depth === 0 || rnd(3) === 0
       ? simple()
       : [
           () => and(...Array.from({ length: rnd(3) }, () => random(depth - 1))),
           () => or(random(depth - 1), random(depth - 1)),
           () => not(random(depth - 1)),
         ][rnd(3)]();
   const rows = Array.from({ length: 60 }, (_, id) => ({
     id,
     city: cities[rnd(3)],
     orders: rnd(20),
     lastOrder: `2026-0${1 + rnd(9)}-15`,
   }));
   const db = new DatabaseSync(":memory:");
   db.exec("CREATE TABLE clients (id INTEGER, city TEXT, orders_count INTEGER, last_order_at TEXT)");
   for (const r of rows)
     db.prepare("INSERT INTO clients VALUES (?, ?, ?, ?)").run(r.id, r.city, r.orders, r.lastOrder);
   let same = 0;
   for (let i = 0; i < 200; i++) {
     const spec = random(3);
     const { where, params } = toSql(spec);
     const inDb = db
       .prepare(`SELECT id FROM clients WHERE ${where} ORDER BY id`)
       .all(...params)
       .map((r) => r.id);
     const inJs = rows.filter((r) => matches(spec, r)).map((r) => r.id);
     if (String(inDb) === String(inJs)) same++;
   }
   console.log(`${same} of 200 agree`);
   ```

   ```text
   200 of 200 agree
   ```

   У даних немає `NULL`, тому збіг повний. Додайте його — і побачите розбіжність із розділу про `NULL`.
