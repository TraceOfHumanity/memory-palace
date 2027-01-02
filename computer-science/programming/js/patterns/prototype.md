# Prototype — патерн «зроби такий самий»

Дизайнер малює картку товару: відступи, тіні, шрифт, три кнопки. Потрібна друга така сама, але червона. Ніхто не збирає її з нуля за списком параметрів: копіюють першу й міняють колір. Prototype — той самий прийом для об'єктів: новий беруть **копіюванням зразка**. Просто звучить, поки не спитати: а що саме копіювати?

Пов'язані нотатки: [memento](memento.md), [factory](factory.md), [flyweight](flyweight.md), [[prototypal-inheritance]], [[json]], [[02 Незмінні дані й лінзи]], [[Патерни — зміст]].

---

## 1. Що таке Prototype

Prototype — патерн створення: новий об'єкт отримують копіюванням наявного, а не викликом конструктора з параметрами.

Він має сенс у трьох випадках.

- **Зібрати дорого**: зразок довго розбирали з файла чи обчислювали, а копія цю роботу вже має.
- **Клас невідомий**: є об'єкт у руках, і треба ще один такий самий, хоч би чим він був. `shape.clone()` спрацює для кола й для зірки.
- **Зразків багато, і вони — дані**: користувач сам налаштовує шаблони документів, ворогів у редакторі рівнів, стилі.

Третій випадок — найважливіший. Клас пише програміст, зразок може зробити **користувач під час роботи**.

## 2. Одне слово, дві речі

У JavaScript «прототип» — це ще й механізм мови, і плутанина тут неминуча, тож розведімо їх відразу.

```js
const template = { theme: "dark", fontSize: 14 };

const delegating = Object.create(template);
template.fontSize = 20;
console.log(delegating.fontSize);
console.log(Object.hasOwn(delegating, "fontSize"));

const copied = { ...template };
template.fontSize = 99;
console.log(copied.fontSize);
console.log(Object.hasOwn(copied, "fontSize"));
```

```text
20
false
20
true
```

**Делегування** (`Object.create`): нащадок нічого не має сам, а питає в зразка. Змінили зразок — зміняться всі. **Копія**: усе своє, зв'язку немає.

Патерн Prototype — про копію. Але делегування теж буває потрібне саме як «живий зразок»: замовчування, що діють, доки їх не перекрили.

```js
const defaults = { theme: "light", size: 14 };
const settings = Object.create(defaults);
settings.size = 18;
defaults.theme = "dark";
console.log(settings.theme, settings.size, Object.keys(settings));
delete settings.size;
console.log(settings.size);
```

```text
dark 18 [ 'size' ]
14
```

`delete` повернув замовчування, бо своє значення лише затуляло його. Є й пастка: вкладений об'єкт у `defaults` спільний, і `settings.colors.main = …` змінить його для всіх.

## 3. Наскільки глибоко

Копіювання — це завжди рішення, де спинитися. Чотири засоби мови спиняються в різних місцях:

```js
const original = {
  name: "Template",
  tags: ["a", "b"],
  meta: { version: 1 },
  createdAt: new Date("2026-01-01T00:00:00Z"),
  greet() {
    return `Hello from ${this.name}`;
  },
};

const shallow = { ...original };
shallow.meta.version = 2;
console.log(original.meta.version);
original.meta.version = 1;

const viaJson = JSON.parse(JSON.stringify(original));
console.log(typeof viaJson.greet);
console.log(typeof viaJson.createdAt);

const { greet, ...cloneable } = original;
const deep = structuredClone(cloneable);
deep.meta.version = 5;
console.log(original.meta.version);
console.log(deep.createdAt instanceof Date);

try {
  structuredClone(original);
} catch (err) {
  console.log("structuredClone on a function:", err.name);
}
```

```text
2
undefined
string
1
true
structuredClone on a function: DataCloneError
```

| Засіб | Вкладене | `Date`, `Map` | Функції | Клас | Цикли |
|---|---|---|---|---|---|
| `{ ...o }`, `Object.assign` | спільне | спільне | спільні | губить | не заважають |
| `JSON.parse(JSON.stringify(o))` | копіює | псує | викидає | губить | падає |
| `structuredClone(o)` | копіює | копіює | падає | губить | зберігає |
| власний `clone()` | як вирішите | як вирішите | спільні | зберігає | як вирішите |

Жоден рядок не «найкращий». Глибока копія замовлення, що тягне за собою клієнта, а той — усі свої замовлення, скопіює пів бази. Поверхнева копія документа поділить із ним абзаци. Отже, правильне питання для кожного поля: **це моя частина чи мій знайомий?** Частини (рядки рахунку, розділи) копіюють, знайомих (клієнт, склад) лишають посиланням.

## 4. Метод `clone()`

Це знання має сам клас:

```js
class Document {
  constructor(title, author, sections = [], settings = { font: "serif", margin: 2 }) {
    this.title = title;
    this.author = author;
    this.sections = sections;
    this.settings = settings;
  }

  clone() {

    return new Document(
      this.title,
      this.author,
      this.sections.map((s) => ({ ...s })),
      { ...this.settings },
    );
  }

  describe() {
    return `${this.title} (${this.author}), sections: ${this.sections.length}, font: ${this.settings.font}`;
  }
}

const contract = new Document("Contract", "Legal dept.", [{ heading: "Subject" }, { heading: "Price" }]);
const contractForClientA = contract.clone();
contractForClientA.title = "Contract — Client A";
contractForClientA.settings.font = "sans";
contractForClientA.sections.push({ heading: "Additional terms" });

console.log(contract.describe());
console.log(contractForClientA.describe());
console.log(contractForClientA instanceof Document);
console.log(contractForClientA === contract);
```

```text
Contract (Legal dept.), sections: 2, font: serif
Contract — Client A (Legal dept.), sections: 3, font: sans
true
false
```

Такий `clone` зашив ім'я `Document`. Нащадок, що додав поле й не перевизначив метод, отримає копію **предка**. Загальніше — запитати клас в об'єкта:

```js
class Shape {
  constructor({ x = 0, y = 0 } = {}) { Object.assign(this, { x, y }); }
  data() { return { x: this.x, y: this.y }; }
  clone(patch = {}) { return new this.constructor({ ...this.data(), ...patch }); }
}
class Star extends Shape {
  #rays;
  constructor({ rays = 5, ...rest } = {}) {
    super(rest);
    this.#rays = rays;
  }
  data() { return { ...super.data(), rays: this.#rays }; }
  toString() { return `star(${this.#rays}) at ${this.x},${this.y}`; }
}
const star = new Star({ x: 1, y: 2, rays: 7 });
const moved = star.clone({ x: 50 });
console.log(String(moved), moved instanceof Star, String(star));
```

```text
star(7) at 50,2 true star(7) at 1,2
```

Копія пройшла **крізь конструктор**, тож усі перевірки спрацювали, а приватне поле перенесено чесно. Порівняйте з іншим поширеним записом, `Object.assign(Object.create(Object.getPrototypeOf(this)), this)`: він коротший, але минає конструктор і не бачить `#приватних` полів. Такий «двійник» упаде при першому зверненні до них.

## 5. `structuredClone` і класи

```js
const brokenClone = structuredClone(contract);
console.log(brokenClone instanceof Document);
console.log(typeof brokenClone.describe);
console.log(brokenClone.title);

const restored = Object.setPrototypeOf(structuredClone(contract), Document.prototype);
console.log(restored.describe());
```

```text
false
undefined
Contract
Contract (Legal dept.), sections: 2, font: serif
```

Алгоритм створювали, щоб передавати дані між вкладками й воркерами, де класів другої сторони немає. Тому він копіює дані й забуває, хто вони були. Повернути прототип через `setPrototypeOf` можна, але це минає конструктор і сповільнює об'єкт; написаний `clone()` кращий.

Із циклами він справляється, бо пам'ятає, що вже скопіював:

```js
const tree = { name: "root", children: new Map([["a", { size: 1 }]]) };
tree.self = tree;

const treeClone = structuredClone(tree);
console.log(treeClone.self === treeClone);
console.log(treeClone.children instanceof Map);

try {
  JSON.stringify(tree);
} catch (err) {
  console.log("JSON.stringify on a cycle:", err.name);
}
```

```text
true
true
JSON.stringify on a cycle: TypeError
```

## 6. Як влаштована глибока копія

Варто раз написати її самому: видно, звідки беруться всі обмеження.

```js
const deepClone = (value, seen = new Map()) => {
  if (typeof value !== "object" || value === null) return value;
  if (seen.has(value)) return seen.get(value);
  if (value instanceof Date) return new Date(value);
  if (typeof value.clone === "function") return value.clone();
  const copy = Array.isArray(value)
    ? []
    : value instanceof Map
      ? new Map()
      : Object.create(Object.getPrototypeOf(value));
  seen.set(value, copy);
  if (value instanceof Map)
    for (const [k, v] of value) copy.set(deepClone(k, seen), deepClone(v, seen));
  else for (const key of Reflect.ownKeys(value)) copy[key] = deepClone(value[key], seen);
  return copy;
};
const shared = { tax: 20 };
const order = {
  lines: [
    { name: "Tea", vat: shared },
    { name: "Cup", vat: shared },
  ],
  at: new Date(0),
};
order.self = order;
const copy = deepClone(order);
console.log(
  copy.self === copy,
  copy.lines[0].vat === copy.lines[1].vat,
  copy.lines[0].vat === shared,
);
```

```text
true true false
```

Три рішення тут неочевидні.

1. Копію записано в `seen` **до** обходу дітей. Інакше цикл ніколи б не скінчився.
2. Спільне лишається спільним усередині копії. Без `seen` дерево замість графа виросло б у кілька разів.
3. Геттери обчислено: `value[key]` дає значення, а не сам геттер. Хто хоче точності, копіює дескриптори.

Кожен невідомий вид (`Set`, `RegExp`, проміс, вузол DOM) потребує окремого рішення. Тому в роботі беруть `structuredClone`, а свій варіант — лише для власних класів.

## 7. Реєстр зразків

Зразки тримають під іменами, і нові об'єкти беруть звідти:

```js
class PrototypeRegistry {
  #prototypes = new Map();

  register(name, prototype) {
    this.#prototypes.set(name, prototype);
  }

  create(name, overrides = {}) {
    const prototype = this.#prototypes.get(name);
    if (!prototype) throw new Error(`Unknown template: ${name}`);
    const copy = prototype.clone();
    return Object.assign(copy, overrides);
  }
}

const registry = new PrototypeRegistry();
registry.register("invoice", new Document("Invoice", "Accounting", [{ heading: "Line items" }]));
registry.register("report", new Document("Report", "Analytics", [{ heading: "Findings" }]));

const invoice1 = registry.create("invoice", { title: "Invoice #1" });
const invoice2 = registry.create("invoice", { title: "Invoice #2" });
invoice1.sections.push({ heading: "Discount" });

console.log(invoice1.describe());
console.log(invoice2.describe());
console.log(registry.create("report").describe());
```

```text
Invoice #1 (Accounting), sections: 2, font: serif
Invoice #2 (Accounting), sections: 1, font: serif
Report (Analytics), sections: 1, font: serif
```

Від фабрики це відрізняється тим, **хто наповнює** реєстр. У [factory](factory.md) там функції, написані програмістом. Тут — об'єкти, які можна завантажити з файла чи намалювати в редакторі.

Дві умови, щоб це працювало. Зразок кладуть копією й віддають копією, інакше перший отримувач зіпсує його для решти. І в зразка не має бути **тотожності**: `id`, дату створення, лічильники копія мусить отримати нові.

```js
const templates = new Map();
const define = (name, sample) => templates.set(name, structuredClone(sample));
let nextId = 1;
const spawn = (name, patch = {}) => {
  const sample = templates.get(name);
  if (!sample) throw new Error(`unknown template "${name}"`);
  return { ...structuredClone(sample), ...patch, id: nextId++ };
};
define("orc", { id: 0, hp: 10, items: ["axe"] });
define("chief", { ...spawn("orc"), hp: 50, items: ["axe", "crown"] });
const [a, b] = [spawn("orc"), spawn("chief", { name: "Ugh" })];
a.items.push("stolen ring");
console.log(a, b, spawn("orc").items);
```

```text
{ id: 2, hp: 10, items: [ 'axe', 'stolen ring' ] } { id: 3, hp: 50, items: [ 'axe', 'crown' ], name: 'Ugh' } [ 'axe' ]
```

`chief` описано як «орк, але…». Так зразки будують зі зразків — без жодного класу.

## 8. Коли копіювати не треба

Якщо дані незмінні, копія зайва: ту саму річ безпечно тримати скільком завгодно. «Такий самий, але червоний» тоді пишуть `{ ...card, color: "red" }`: скопійовано верхній рівень, решта спільна, і це **безпечно**, бо ніхто її не змінить. Патерн не зник, а став дешевим — див. [[02 Незмінні дані й лінзи]].

Ціну повної копії легко відчути на числах:

```js
const doc = {
  title: "a",
  pages: Array.from({ length: 2000 }, (_, i) => ({ n: i, words: Array(20).fill("word") })),
};
const time = (f, n) => {
  const t = performance.now();
  for (let i = 0; i < n; i++) f();
  return (performance.now() - t) / n;
};
time(() => structuredClone(doc), 20);
const deep = time(() => structuredClone(doc), 20);
const shallow = time(() => ({ ...doc, title: "b" }), 20000);
console.log("a deep copy is at least 1000 times slower:", deep / shallow > 1000);
```

```text
a deep copy is at least 1000 times slower: true
```

## Ключовий приклад: «дублювати» в редакторі рахунків

Рахунок має номер, клієнта (окремий запис), рядки й позначку «оплачено». Кнопка «Дублювати» має дати новий неоплачений рахунок тому самому клієнтові.

```js
const client = { id: 7, name: "Ann", invoices: [] };
const invoice = { number: 15, client, lines: [{ name: "Tea", sum: 90 }], paid: true };
client.invoices.push(invoice);
```

**Спосіб 1. Розгортання.**

```js
const copy = { ...invoice, number: 16, paid: false };
copy.lines[0].sum = 1;
console.log(invoice.lines[0].sum);
```

```text
1
```

Виправили суму в копії — змінився оплачений рахунок.

**Спосіб 2. Глибока копія.**

```js
const copy = { ...structuredClone(invoice), number: 16, paid: false };
copy.lines[0].sum = 1;
console.log(invoice.lines[0].sum, copy.client === client, copy.client.invoices.length);
```

```text
90 false 1
```

Рядки цілі, але клієнт тепер **двійник**, разом зі своїм списком рахунків. Змінять ім'я клієнта — у копії лишиться старе.

**Спосіб 3. Копія, що знає, де чиє.**

```js
const duplicate = (source, number) => ({
  number,
  client: source.client,
  lines: source.lines.map((line) => ({ ...line })),
  paid: false,
});
const copy = duplicate(invoice, 16);
copy.lines[0].sum = 1;
console.log(invoice.lines[0].sum, copy.client === client, copy.paid);
```

```text
90 true false
```

**Урок:** «копія» — поняття **предметне**, а не технічне. Частини копіюють, знайомих лишають, тотожність дають нову. Цього не знає жодна загальна функція, тож це рішення записують явно.

## Кілька способів зрозуміти

- **Ксерокс.** Копія живе окремо; написане на ній не з'являється на оригіналі.
- **Поділ клітини.** Нова отримує все, що мала стара, і далі розвивається сама.
- **Граф, обведений лінією.** Усередині лінії — частини, їх копіюємо; стрілки назовні лишаються вказувати туди ж.
- **Конструктор, чиї параметри — інший об'єкт.**

## Передбачте

**1.** `const row = Array(3).fill([])`, потім `row[0].push(1)`. Що в `row`?

*Міркування:* один масив, покладений тричі: `[[1], [1], [1]]`. `fill` не копіює. Потрібно `Array.from({ length: 3 }, () => [])`.

**2.** `{ ...date }` для об'єкта `Date`. Що вийде?

*Міркування:* `{}`. Час лежить у внутрішньому слоті, а власних властивостей у дати немає.

**3.** `structuredClone` на об'єкті з геттером `get total()`. Чи буде геттер у копії?

*Міркування:* ні, лише обчислене значення: алгоритм читає властивість і кладе результат. Далі воно не перераховується.

```js
const row = Array(3).fill([]);
row[0].push(1);
const sale = { price: 2, count: 3, get total() { return this.price * this.count; } };
const copy = structuredClone(sale);
copy.count = 100;
console.log(row, { ...new Date() }, copy.total);
```

```text
[ [ 1 ], [ 1 ], [ 1 ] ] {} 6
```

## Типові помилки

- **Розгортання там, де є вкладене й змінне.**
- **`JSON` як засіб копіювання**: дати стають рядками, `undefined` і `Map` зникають.
- **Глибока копія графа**, що тягне за собою півсвіту.
- **Скопійована тотожність**: два записи з одним `id`.
- **Зразок, відданий без копії.**
- **`clone()`, що зашив ім'я класу**, і забуте перевизначення в нащадку.

## Шпаргалка

- Копія — незалежність, `Object.create` — живий зв'язок.
- Верхній рівень: `{ ...o }`; дані цілком: `structuredClone`; клас: власний `clone()` крізь конструктор.
- Для кожного поля: частина чи знайомий?
- `id`, дати, лічильники копії — нові.
- Реєстр зразків — фабрика, яку наповнюють даними.
- Незмінне копіювати не треба.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чим `Object.create(a)` відрізняється від `{ ...a }`?

**2.** Чому `structuredClone` кидає помилку на функції, а не лишає посилання?

**3.** Назвіть поля рахунка, які не можна копіювати.

### Рівень 2. Розібратися

**4.** Що виведе код?

```js
class Box { #v = 1; get v() { return this.#v; } }
const box = new Box();
const twin = Object.assign(Object.create(Object.getPrototypeOf(box)), box);
try {
  console.log(twin instanceof Box, twin.v);
} catch (e) {
  console.log(e.name);
}
```

**5.** Копія вузла DOM через `cloneNode(true)`: що в ній є, а чого немає?

**6.** Гра створює сотню ворогів на секунду з важкого зразка. Копіювати кожного чи ділити спільне?

### Рівень 3. Написати

**7.** `cloneWith(rules)`: для кожного поля вказати `"share"`, `"copy"` або функцію.

**8.** Глибоке порівняння копії з оригіналом, що знаходить **спільні** змінні об'єкти (перевірка, чи копія справді незалежна).

**9.** Живі замовчування на кілька рівнів: застосунок → команда → користувач, із показом, звідки взято значення.

### Відповіді

1. Перший порожній і питає в `a`: зміни `a` видно. Другий має власні значення верхнього рівня на мить копіювання.

2. Він створений, щоб переносити дані в інший світ виконання, де функція з її замиканням не має сенсу. Мовчазне посилання чи пропуск приховали б втрату.

3. Номер, дату виставлення, позначку й дату оплати, номер платежу, журнал змін.

4. `TypeError`: приватне поле створює лише конструктор, а його минули. `instanceof` при цьому був би `true` — двійник удає справжнього.

5. Є елементи, атрибути (разом з `id`, який тепер повторюється), текст. Немає слухачів, доданих через `addEventListener`, і властивостей, дописаних у JavaScript.

6. Ділити: незмінне (вигляд, характеристики виду) — спільне, як у [flyweight](flyweight.md), а копіювати лише змінне: здоров'я, місце.

7. Один із розв'язків:

   ```js
   const cloneWith = (rules) => (source) => {
     const copy = {};
     for (const [key, value] of Object.entries(source)) {
       const rule = rules[key];
       if (rule === undefined) throw new Error(`no rule for "${key}"`);
       copy[key] = rule === "share" ? value : rule === "copy" ? structuredClone(value) : rule(value);
     }
     return copy;
   };
   let number = 15;
   const duplicate = cloneWith({ number: () => ++number, client: "share", lines: "copy", paid: () => false });
   const source = { number: 15, client: { id: 7 }, lines: [{ sum: 90 }], paid: true };
   const copy = duplicate(source);
   console.log(copy, copy.client === source.client, copy.lines[0] === source.lines[0]);
   try {
     duplicate({ ...source, discount: 5 });
   } catch (e) {
     console.log(e.message);
   }
   ```

   ```text
   { number: 16, client: { id: 7 }, lines: [ { sum: 90 } ], paid: false } true false
   no rule for "discount"
   ```

   Помилка на невідомому полі змушує вирішити, щойно поле з'явилося.

8. Один із розв'язків:

   ```js
   const reachable = (root, path = "$", found = new Map()) => {
     if (typeof root !== "object" || root === null || found.has(root)) return found;
     found.set(root, path);
     for (const [k, v] of Object.entries(root)) reachable(v, `${path}.${k}`, found);
     return found;
   };
   const sharedParts = (a, b) => {
     const first = reachable(a);
     return [...reachable(b)]
       .filter(([o]) => first.has(o) && !Object.isFrozen(o))
       .map(([, path]) => path);
   };
   const a = { lines: [{ sum: 1 }], client: { id: 7 }, flags: Object.freeze({ x: 1 }) };
   console.log(
     sharedParts(a, { ...a }),
     sharedParts(a, { ...a, lines: structuredClone(a.lines) }),
     sharedParts(a, structuredClone(a)),
   );
   ```

   ```text
   [ '$.lines', '$.lines.0', '$.client' ] [ '$.client' ] []
   ```

9. Один із розв'язків:

   ```js
   const layer = (name, values, parent = null) =>
     Object.assign(Object.create(parent), { [Symbol.for("name")]: name }, values);
   const app = layer("app", { theme: "light", size: 14, lang: "en" });
   const team = layer("team", { theme: "dark" }, app);
   const user = layer("user", { size: 18 }, team);
   const origin = (settings, key) => {
     for (let o = settings; o; o = Object.getPrototypeOf(o))
       if (Object.hasOwn(o, key)) return o[Symbol.for("name")];
     return null;
   };
   console.log(["theme", "size", "lang", "font"].map((k) => `${k}=${user[k]} (${origin(user, k)})`));
   ```

   ```text
   [
     'theme=dark (team)',
     'size=18 (user)',
     'lang=en (app)',
     'font=undefined (null)'
   ]
   ```
