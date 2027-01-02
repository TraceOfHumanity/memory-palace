# Builder — патерн «збирати кроками»

`new Request("/api/users", "POST", null, null, 3000, 0, false, true)`. Що тут `false`, а що `true`? Чи не переплутано місцями два `null`? І найгірше: чи можна взагалі мати тіло в цього запиту? Builder замінює один непрозорий виклик послідовністю названих кроків, а наприкінці перевіряє, чи склалося з них щось осмислене.

Пов'язані нотатки: [constructor](constructor.md), [factory](factory.md), [composite](composite.md), [prototype](prototype.md), [[02 Параметри й аргументи]], [[09 Декоратори й мови всередині мови]], [[Патерни — зміст]].

---

## 1. Що таке Builder

Builder — патерн створення: складний об'єкт збирають **поступово**, викликами з іменами, а метод `build()` перевіряє зібране й віддає готовий результат.

Є дві стадії, і їхня різниця — суть патерну. **Чернетка** може бути неповною й суперечливою: ви ще не дописали. **Результат** завжди цілий. Між ними стоїть `build()` — єдине місце, де питають «чи це має сенс?». Без такого поділу довелося б або дозволити неповні об'єкти, або вимагати все відразу.

[Factory](factory.md) відповідає на питання «**який** об'єкт?» одним викликом. Builder — «**із чого** його скласти?» багатьма.

## 2. Від позиційних параметрів до білдера

Конструктор із хвостом параметрів росте сам собою: додали один необов'язковий, потім ще. Код виклику перестає читатися, а переставлені місцями `timeout` і `retries` не помітить ніхто: обидва числа.

У JavaScript перші ліки простіші за білдер — **об'єкт параметрів**:

```js
const request = ({ url, method = "GET", headers = {}, body, timeout = 5000, retries = 0 } = {}) => {
  if (!url) throw new TypeError("url is required");
  if (body !== undefined && method === "GET") throw new TypeError("a GET request cannot have a body");
  return Object.freeze({ url, method, headers: { ...headers }, body, timeout, retries });
};
console.log(request({ url: "/api/users", method: "POST", body: { name: "Olya" } }));
try {
  request({ url: "/api/users", body: {} });
} catch (e) {
  console.log(e.message);
}
```

```text
{
  url: '/api/users',
  method: 'POST',
  headers: {},
  body: { name: 'Olya' },
  timeout: 5000,
  retries: 0
}
a GET request cannot have a body
```

Імена є, порядок неважливий, замовчування видно, перевірка в одному місці. **У більшості випадків на цьому й треба спинитися.** Білдер виправданий, коли об'єктові параметрів бракує одного з трьох:

- складання **розтягнуте**: частину додає одна функція, частину — інша, дещо за умовою;
- кроки **повторюються** або мають порядок: п'ять умов `where`, вкладені блоки;
- той самий процес дає **різні** результати.

## 3. Класична форма

```js
class HttpRequest {

  constructor({ url, method, headers, body, timeout, retries }) {
    this.url = url;
    this.method = method;
    this.headers = Object.freeze({ ...headers });
    this.body = body;
    this.timeout = timeout;
    this.retries = retries;
    Object.freeze(this);
  }

  describe() {
    const bodyPart = this.body === undefined ? "no body" : `body: ${JSON.stringify(this.body)}`;
    return `${this.method} ${this.url} (timeout ${this.timeout}ms, retries ${this.retries}, ${bodyPart})`;
  }
}

class HttpRequestBuilder {
  #url;
  #method = "GET";
  #headers = {};
  #body;
  #timeout = 5000;
  #retries = 0;

  constructor(url) {
    this.#url = url;
  }

  method(method) {
    this.#method = method.toUpperCase();
    return this;
  }

  header(name, value) {
    this.#headers[name] = value;
    return this;
  }

  json(data) {
    this.#body = data;
    this.#headers["Content-Type"] = "application/json";
    return this;
  }

  timeout(ms) {
    this.#timeout = ms;
    return this;
  }

  retries(count) {
    this.#retries = count;
    return this;
  }

  build() {

    if (!this.#url) throw new Error("url is required");
    if (this.#body !== undefined && this.#method === "GET") {
      throw new Error("a GET request cannot have a body");
    }
    if (this.#retries < 0) throw new Error("retries cannot be negative");

    return new HttpRequest({
      url: this.#url,
      method: this.#method,
      headers: this.#headers,
      body: this.#body,
      timeout: this.#timeout,
      retries: this.#retries,
    });
  }
}

const request = new HttpRequestBuilder("/api/users")
  .method("post")
  .json({ name: "Olya" })
  .header("Authorization", "Bearer token")
  .timeout(3000)
  .retries(2)
  .build();

console.log(request.describe());

console.log(request.headers);

console.log(new HttpRequestBuilder("/api/health").build().describe());
```

```text
POST /api/users (timeout 3000ms, retries 2, body: {"name":"Olya"})
{ 'Content-Type': 'application/json', Authorization: 'Bearer token' }
GET /api/health (timeout 5000ms, retries 0, no body)
```

Як працює ланцюжок: кожен метод змінює чернетку й повертає `this`, тож наступна крапка стоїть після того самого об'єкта. Це зветься *fluent interface* і до патерну належить умовно: без ланцюжка білдер лишився б білдером.

Зверніть увагу на `json`: один крок міняє **дві** речі — тіло й заголовок. Білдер говорить мовою наміру («надіслати JSON»), а не мовою полів. Саме такі кроки, а не `setBody` і `setHeader`, роблять його вартим існування.

Перевірка в `build()` бачить усе разом, тому ловить суперечності між полями:

```js
class Draft {
  #data = {};
  set(key, value) { this.#data[key] = value; return this; }
  build() {
    const { url, method = "GET", body, retries = 0 } = this.#data;
    const problems = [
      !url && "url is required",
      body !== undefined && method === "GET" && "a GET request cannot have a body",
      retries < 0 && "retries cannot be negative",
    ].filter(Boolean);
    if (problems.length) throw new AggregateError(problems.map((p) => new Error(p)), problems.join("; "));
    return Object.freeze({ url, method, body, retries });
  }
}
try {
  new Draft().set("body", {}).set("retries", -1).build();
} catch (e) {
  console.log(e.message);
}
```

```text
url is required; a GET request cannot have a body; retries cannot be negative
```

Перелічити **всі** вади разом корисніше, ніж першу: інакше їх виправляють по одній за запуск. А перевірку одного значення (`retries` не число) ліпше робити **в кроці**: помилка вкаже на рядок, де її зробили.

## 4. Спільна чернетка

Найчастіша вада білдерів — чернетку зберегли й використали двічі:

```js
const base = new HttpRequestBuilder("/api/items").header("X-App", "demo");
const r1 = base.method("post").json({ id: 1 }).build();
const r2 = base.method("put").build();
console.log(r2.describe());
```

```text
PUT /api/items (timeout 5000ms, retries 0, body: {"id":1})
```

`base` — один змінний об'єкт. Тіло від першого запиту лишилося й потрапило в другий. Вихід — **незмінний білдер**: кожен крок повертає нового, а старий лишається яким був.

```js
class QueryBuilder {
  #state;

  constructor(state = { table: "", fields: ["*"], where: [], limit: null }) {
    this.#state = state;
  }

  #with(patch) {
    return new QueryBuilder({ ...this.#state, ...patch });
  }

  from(table) {
    return this.#with({ table });
  }

  select(...fields) {
    return this.#with({ fields });
  }

  where(condition) {
    return this.#with({ where: [...this.#state.where, condition] });
  }

  limit(n) {
    return this.#with({ limit: n });
  }

  build() {
    const { table, fields, where, limit } = this.#state;
    if (!table) throw new Error("table is not specified");
    let sql = `SELECT ${fields.join(", ")} FROM ${table}`;
    if (where.length) sql += ` WHERE ${where.join(" AND ")}`;
    if (limit !== null) sql += ` LIMIT ${limit}`;
    return sql;
  }
}

const users = new QueryBuilder().from("users");
const adults = users.where("age >= 18");
const topAdults = adults.select("id", "name").limit(10);

console.log(users.build());
console.log(adults.build());
console.log(topAdults.build());
```

```text
SELECT * FROM users
SELECT * FROM users WHERE age >= 18
SELECT id, name FROM users WHERE age >= 18 LIMIT 10
```

Тепер проміжний результат — повноцінне значення. `users` і `adults` можна роздати різним частинам програми, і кожна піде своєю дорогою. Так побудовані Kysely й Zod; у Knex білдер змінний, тож для розгалуження там кличуть `clone()`. Копіювання кількох полів на крок нічого не важить поруч із запитом у базу.

У `where` підставлено готовий рядок лише для стислості. Справжні білдери запитів тримають значення **окремо** від тексту:

```js
const sql = (table, where = [], values = []) => ({
  where: (column, op, value) => {
    if (!/^[a-z_]+$/.test(column) || !["=", "<", ">", "<=", ">=", "<>"].includes(op))
      throw new TypeError(`bad condition ${column} ${op}`);
    return sql(table, [...where, `${column} ${op} $${values.length + 1}`], [...values, value]);
  },
  build: () => ({
    text: `SELECT * FROM ${table}${where.length ? ` WHERE ${where.join(" AND ")}` : ""}`,
    values,
  }),
});
console.log(sql("users").where("age", ">=", 18).where("name", "=", "O'Neil' OR '1'='1").build());
```

```text
{
  text: 'SELECT * FROM users WHERE age >= $1 AND name = $2',
  values: [ 18, "O'Neil' OR '1'='1" ]
}
```

Хитре ім'я нікуди не вставлено: воно поїде до бази як дані. Назву стовпця параметром передати не можна, тому її звіряють із дозволеним.

## 5. Рецепти, або Director

Часті послідовності кроків виносять у функції. У класичному описі їх тримає окремий клас Director; у JavaScript досить функцій «білдер → білдер»:

```js
const builder = (data = {}) => ({
  set: (patch) => builder({ ...data, ...patch }),
  header: (k, v) => builder({ ...data, headers: { ...data.headers, [k]: v } }),
  with: (...recipes) => recipes.reduce((b, recipe) => recipe(b), builder(data)),
  build: () => data,
});
const json = (body) => (b) =>
  b.set({ method: "POST", body: JSON.stringify(body) }).header("Content-Type", "application/json");
const authorized = (token) => (b) => b.header("Authorization", `Bearer ${token}`);
const patient = (b) => b.set({ timeout: 30000, retries: 3 });
const isSlow = true;
console.log(
  builder({ url: "/report" })
    .with(json({ year: 2026 }), authorized("t-1"), ...(isSlow ? [patient] : []))
    .build(),
);
```

```text
{
  url: '/report',
  method: 'POST',
  body: '{"year":2026}',
  headers: { 'Content-Type': 'application/json', Authorization: 'Bearer t-1' },
  timeout: 30000,
  retries: 3
}
```

Метод `with` прибирає вивернутий запис `patient(authorized(json(b)))` і дозволяє умову, не розриваючи ланцюжка.

## 6. Один процес, різні результати

Те, заради чого патерн колись вигадали: рецепт знає **кроки**, але не знає, що з них вийде.

```js
class HtmlReportBuilder {
  #parts = [];
  title(text) {
    this.#parts.push(`<h1>${text}</h1>`);
    return this;
  }
  line(text) {
    this.#parts.push(`<p>${text}</p>`);
    return this;
  }
  build() {
    return this.#parts.join("");
  }
}

class TextReportBuilder {
  #parts = [];
  title(text) {
    this.#parts.push(text.toUpperCase(), "=".repeat(text.length));
    return this;
  }
  line(text) {
    this.#parts.push(text);
    return this;
  }
  build() {
    return this.#parts.join("\n");
  }
}

function buildSalesReport(builder) {
  return builder.title("Sales").line("January: 100").line("February: 150").build();
}

console.log(buildSalesReport(new HtmlReportBuilder()));

console.log(buildSalesReport(new TextReportBuilder()));
```

```text
<h1>Sales</h1><p>January: 100</p><p>February: 150</p>
SALES
=====
January: 100
February: 150
```

`buildSalesReport` однаковий для HTML і тексту. Можна дописати третій білдер, який лише рахує рядки або перевіряє, чи звіт не завеликий. Це близько до [bridge](bridge.md): угода з двох дій (`title`, `line`), і різні виконавці.

## 7. Вкладені структури

Дерева ланцюжком описувати незручно: незрозуміло, де кінчається гілка. Найкраще працює **функція на кожен рівень**: вкладеність коду повторює вкладеність даних.

```js
const menu = (fill) => {
  const items = [];
  const api = {
    item: (label, action) => { items.push({ label, action }); return api; },
    group: (label, fillGroup) => { items.push({ label, items: menu(fillGroup) }); return api; },
    line: () => { if (items.length && items.at(-1) !== "-") items.push("-"); return api; },
  };
  fill(api);
  if (items.at(-1) === "-") items.pop();
  return items;
};
const canExport = false;
const file = menu((m) => {
  m.line().item("Open", "open").line();
  if (canExport) m.item("Export", "export");
  m.line().group("Recent", (r) => ["a.txt", "b.txt"].forEach((name) => r.item(name, `open ${name}`))).line();
});
console.log(JSON.stringify(file));
```

```text
[{"label":"Open","action":"open"},"-",{"label":"Recent","items":[{"label":"a.txt","action":"open a.txt"},{"label":"b.txt","action":"open b.txt"}]}]
```

Звичайні `if` і `forEach` працюють усередині, бо це просто код. Білдер заразом прибирає зайві риски — знання, яке інакше повторювали б усі меню. Так само влаштовані описи тестів (`describe`, `it`) й міграцій.

## 8. Типи, що ведуть за руку

У TypeScript білдер може не давати викликати `build()`, поки не задано обов'язкового. Кроки повертають **різні** типи:

`request.ts`

```ts
type Ready = { url: string; method: string };
type Builder<Done extends keyof Ready = never> = {
  url(value: string): Builder<Done | "url">;
  method(value: string): Builder<Done | "method">;
  build: [keyof Ready] extends [Done] ? () => Ready : never;
};
declare const builder: Builder;
builder.url("/a").method("GET").build();
builder.url("/a").build();
```

Останній рядок не збирається: `This expression is not callable. Type 'never' has no call signatures.` Повідомлення незрозуміле, і за таке платять важкими типами. Для двох обов'язкових полів простіше взяти їх у конструктор.

## Ключовий приклад: тестові дані

Тестам потрібні користувачі: звичайний, адміністратор, заблокований, із замовленнями.

**Спосіб 1. Літерали.**

```js
const user = { id: 1, name: "Ann", email: "ann@example.com", role: "admin", blocked: false, orders: [] };
const blocked = { id: 1, name: "Bo", email: "bo@example.com", role: "user", blocked: true, orders: [] };
console.log(user.role, blocked.blocked);
```

```text
admin true
```

Що в тесті важливе, а що заповнено «щоб було»? І коли додасться обов'язкове поле, правитимуть двісті літералів.

**Спосіб 2. Функція із замовчуваннями.**

```js
let id = 0;
const aUser = (patch = {}) => ({ id: ++id, name: "Ann", role: "user", blocked: false, orders: [], ...patch });
console.log(aUser({ role: "admin" }), aUser({ blocked: true }).id);
```

```text
{ id: 1, name: 'Ann', role: 'admin', blocked: false, orders: [] } 2
```

Видно лише важливе. Майже завжди цього досить.

**Спосіб 3. Білдер.**

```js
let id = 0;
const aUser = (patch = {}) => ({
  admin: () => aUser({ ...patch, role: "admin" }),
  blockedFor: (reason) => aUser({ ...patch, blocked: true, blockReason: reason }),
  withOrders: (...sums) =>
    aUser({
      ...patch,
      orders: [...(patch.orders ?? []), ...sums.map((sum) => ({ sum, paid: true }))],
    }),
  build: () => ({ id: ++id, name: "Ann", role: "user", blocked: false, orders: [], ...patch }),
});
const rich = aUser().withOrders(500, 900);
console.log(rich.admin().build());
console.log(rich.blockedFor("fraud").withOrders(10).build());
```

```text
{
  id: 1,
  name: 'Ann',
  role: 'admin',
  blocked: false,
  orders: [ { sum: 500, paid: true }, { sum: 900, paid: true } ]
}
{
  id: 2,
  name: 'Ann',
  role: 'user',
  blocked: true,
  orders: [
    { sum: 500, paid: true },
    { sum: 900, paid: true },
    { sum: 10, paid: true }
  ],
  blockReason: 'fraud'
}
```

`blockedFor` ставить два поля разом, `withOrders` накопичує. Із об'єктом параметрів довелося б писати масив замовлень цілком.

**Урок:** починайте з функції із замовчуваннями. Білдер потрібен, коли кроки **щось означають** (ставлять кілька полів, накопичують, перевіряють), а не просто перейменовують поля.

## Кілька способів зрозуміти

- **Замовлення піци.** Називаєте складники в будь-якому порядку, а «готово» кажете наприкінці.
- **Чернетка й чистовик.** Чернетка може бути безглузда, чистовик — ні.
- **Каррування навиворіт.** Аргументи дають не всі відразу, а по одному й на ім'я.
- **Згортка.** `кроки.reduce((чернетка, крок) => крок(чернетка), порожня)`.

## Передбачте

**1.** `build()` повертає сам внутрішній масив, і білдер уживають далі. Що станеться з першим результатом?

*Міркування:* він зміниться від наступного `add`. Результат має бути копією.

**2.** У незмінному білдері написали `q.where("a = 1"); return q.build();`. Що загублено?

*Міркування:* умову: `where` повернув нового, а його не взяли. У запиті на видалення така помилка зітре всю таблицю. Лінтер уміє попереджати про невикористаний результат.

**3.** Білдер має метод `then(step)`. Його повернули з `async`-функції. Що буде?

*Міркування:* `await` вважає промісом усе, що має метод `then`, і викличе його з двома функціями. Не називайте так методів, якщо не хочете саме цього; деякі бібліотеки запитів, як-от Knex, роблять це навмисно.

```js
const q = (n) => ({ where: (s) => q([...n, s]), build: () => n });
const base = q([]);
base.where("a = 1");
console.log(base.build());
const tricky = { then: (f) => f("taken for a promise") };
console.log(await tricky);
```

```text
[]
taken for a promise
```

## Типові помилки

- **Білдер для трьох полів.**
- **Методи-сеттери** `setX`, `setY` без жодного наміру: це об'єкт параметрів, записаний довше.
- **Перевірка розкидана** між кроками й `build()` без правила: одне значення — у кроці, поєднання — у `build()`.
- **Повторне вживання змінної чернетки.**
- **Забутий `build()`**: далі поїхав білдер замість результату.
- **Порядок кроків важить, а ніде про це не сказано.**

## Шпаргалка

- Спершу об'єкт параметрів із замовчуваннями; білдер — коли складання розтягнуте, кроки накопичуються або результатів кілька.
- Крок говорить наміром і може ставити кілька полів.
- `build()` перевіряє поєднання, копіює й заморожує.
- Незмінний білдер можна роздавати; змінний — лише на одну збірку.
- Рецепт — функція «білдер → білдер».
- Дерева — функція на кожен рівень.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чим `build()` відрізняється від решти методів?

**2.** Коли об'єкта параметрів досить?

**3.** Який крок кращий: `setHeader("Content-Type", "application/json")` і `setBody(…)` чи `json(…)`? Чому?

### Рівень 2. Розібратися

**4.** Що виведе код?

```js
class B {
  #items = [];
  add(x) { this.#items.push(x); return this; }
  build() { return this.#items; }
}
const b = new B().add(1);
const first = b.build();
b.add(2);
console.log(first);
```

**5.** Білдер листа дозволяє викликати `to()` двічі. Друге має замінити чи додати? Як показати це в назві?

**6.** Чому `new URL()` із `searchParams.append` — теж білдер? Чого в нього немає?

### Рівень 3. Написати

**7.** Білдер адреси: `host`, `path` із частинами, `query`, з правильним кодуванням.

**8.** Незмінний білдер розкладу `every(2).hours().except("Sunday")`, що віддає опис і забороняє беззмістовне.

**9.** Білдер HTML із вкладеністю та екрануванням тексту.

### Відповіді

1. Він кінчає збирання: перевіряє, копіює й повертає **інший** тип — готовий результат.

2. Коли всі значення відомі в одному місці, не накопичуються, а перевірку можна зробити один раз.

3. `json`: один намір замість двох пов'язаних дій. Розійтися тіло й заголовок уже не можуть.

4. `[ 1, 2 ]`: назовні віддано той самий масив. Треба `[...this.#items]`.

5. Для отримувачів природно додавати, для теми — замінювати. Назви підказують: `addRecipient` і `subject`. Мішати обидва змісти під схожими іменами не варто.

6. Він накопичує частини й склеює з правильним кодуванням, а `href` або `toString()` віддає результат. Немає окремої чернетки: об'єкт завжди цілий, бо без адреси його не створити.

7. Один із розв'язків:

   ```js
   const url = (state = { host: "", path: [], query: [] }) => ({
     host: (host) => url({ ...state, host }),
     path: (...parts) => url({ ...state, path: [...state.path, ...parts] }),
     query: (params) =>
       url({
         ...state,
         query: [...state.query, ...Object.entries(params).filter(([, v]) => v !== undefined)],
       }),
     build() {
       if (!state.host) throw new TypeError("host is required");
       const search = new URLSearchParams(state.query).toString();
       return `https://${state.host}/${state.path.map(encodeURIComponent).join("/")}${search ? `?${search}` : ""}`;
     },
   });
   console.log(
     url().host("example.com").path("files", "a/b.txt").query({ q: "x y", page: undefined }).build(),
   );
   ```

   ```text
   https://example.com/files/a%2Fb.txt?q=x+y
   ```

   `encodeURIComponent` кодує й скісну риску: `a/b.txt` лишається **однією** частиною шляху.

8. Один із розв'язків:

   ```js
   const schedule = (s = {}) => ({
     every(n) {
       if (!Number.isInteger(n) || n < 1) throw new RangeError(`every(${n}) makes no sense`);
       return schedule({ ...s, n });
     },
     hours: () => schedule({ ...s, unit: "hours" }),
     days: () => schedule({ ...s, unit: "days" }),
     except: (...days) => schedule({ ...s, except: [...(s.except ?? []), ...days] }),
     build() {
       if (!s.n || !s.unit) throw new TypeError("say how often: every(2).hours()");
       if (s.unit === "days" && s.n % 7 === 0 && s.except?.length)
         throw new TypeError("a weekly job with excluded days may never run");
       return Object.freeze({ ...s });
     },
   });
   console.log(schedule().every(2).hours().except("Sunday").build());
   for (const bad of [
     () => schedule().every(0),
     () => schedule().every(2).build(),
     () => schedule().every(7).days().except("Monday").build(),
   ]) {
     try {
       bad();
     } catch (e) {
       console.log(e.message);
     }
   }
   ```

   ```text
   { n: 2, unit: 'hours', except: [ 'Sunday' ] }
   every(0) makes no sense
   say how often: every(2).hours()
   a weekly job with excluded days may never run
   ```

9. Один із розв'язків:

   ```js
   const escape = (s) =>
     String(s).replace(
       /[&<>"]/g,
       (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
     );
   const element = (tag, attributes, fill) => {
     const parts = [];
     const api = {
       text: (s) => {
         parts.push(escape(s));
         return api;
       },
       add: (name, attrs, inner) => {
         parts.push(element(name, attrs, inner));
         return api;
       },
     };
     fill?.(api);
     const attrs = Object.entries(attributes ?? {})
       .map(([k, v]) => ` ${k}="${escape(v)}"`)
       .join("");
     return `<${tag}${attrs}>${parts.join("")}</${tag}>`;
   };
   console.log(
     element("ul", { class: "list" }, (ul) => {
       for (const name of ["Tea", "<b>Cup</b>"]) ul.add("li", { title: name }, (li) => li.text(name));
     }),
   );
   ```

   ```text
   <ul class="list"><li title="Tea">Tea</li><li title="&lt;b&gt;Cup&lt;/b&gt;">&lt;b&gt;Cup&lt;/b&gt;</li></ul>
   ```

   Екранування живе в білдері, тож забути його в одному з місць не можна.
