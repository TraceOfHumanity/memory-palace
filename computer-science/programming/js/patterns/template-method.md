# Template Method — патерн «каркас із пропусками»

Ви відкриваєте файл, працюєте з ним і закриваєте. Починаєте транзакцію, змінюєте дані, фіксуєте. Готуєте базу перед тестом, перевіряєте, прибираєте. Середина щоразу інша, а початок і кінець — ті самі, і саме їх забувають. Template Method записує сталий порядок один раз, лишаючи пропуски для змінного.

Пов'язані нотатки: [strategy](strategy.md), [factory](factory.md) (Factory Method — той самий прийом для створення), [[ООП — зміст]], [[03-liskov-substitution]], [[05 Композиція і функції вищого порядку]], [[Патерни — зміст]].

---

## 1. Що таке Template Method

Template Method — поведінковий патерн: порядок кроків записано **один раз**, а окремі кроки лишено на заповнення. Каркас кличе ваш код, а не навпаки: «не дзвоніть нам, ми самі подзвонимо».

Ця зміна напряму має назву — **інверсія керування**. Бібліотеку кличете ви: ви вирішуєте, коли й що. Фреймворк кличе вас: він вирішує, коли настав час вашого коду. Template Method — найменший можливий фреймворк: одна функція з пропусками.

Із цього випливає і користь, і ціна. Користь: забути крок неможливо, бо порядок не ваш. Ціна: зробити щось **між** кроками, де пропуску не передбачено, теж неможливо.

## 2. Класична форма: спадкування

```js
class Importer {
  run(text) {
    const rows = this.parse(text).filter((r) => this.isValid(r));
    const saved = rows.map((r) => this.convert(r));
    this.done(saved);
    return saved;
  }
  parse() { throw new Error(`${this.constructor.name} must implement parse`); }
  convert(row) { return row; }
  isValid() { return true; }
  done() {}
}
class CsvImporter extends Importer {
  parse(text) { return text.split("\n").map((l) => l.split(",")); }
  isValid(row) { return row.length === 2; }
  convert([name, price]) { return { name, price: Number(price) }; }
}
class JsonImporter extends Importer {
  parse(text) { return JSON.parse(text); }
  done(saved) { console.log(`json: ${saved.length}`); }
}
console.log(new CsvImporter().run("Tea,5\nbroken\nCup,9"));
console.log(new JsonImporter().run('[{"name":"Tea","price":5}]'));
try {
  new Importer().run("");
} catch (e) {
  console.log(e.message);
}
```

```text
[ { name: 'Tea', price: 5 }, { name: 'Cup', price: 9 } ]
json: 1
[ { name: 'Tea', price: 5 } ]
Importer must implement parse
```

Три роди кроків:

- **обов'язковий** (`parse`) — без нього помилка;
- **із замовчуванням** (`convert`, `isValid`);
- **гачок** (`done`) — порожній, на бажання.

Сам `run` перевизначати не слід: у ньому суть.

Як це працює: `run` записано в `Importer`, але `this` — екземпляр `CsvImporter`. Пошук `this.parse` починається з нього й знаходить метод нащадка раніше за метод предка. Тож код, написаний раніше, кличе код, написаний пізніше.

Обов'язковий крок тут перевіряється лише при виклику: забутий `parse` спливе, коли хтось запустить імпорт. Раніше помітити можна в конструкторі базового класу:

```js
class Importer {
  static required = ["parse"];
  constructor() {
    const missing = Importer.required.filter((m) => this[m] === Importer.prototype[m]);
    if (missing.length) throw new TypeError(`${new.target.name} must implement ${missing.join(", ")}`);
  }
  parse() {}
}
class XmlImporter extends Importer {}
try {
  new XmlImporter();
} catch (e) {
  console.log(e.message);
}
```

```text
XmlImporter must implement parse
```

У TypeScript ту саму роботу робить `abstract parse(text: string): Row[]`, і помилку видно ще до запуску.

## 3. Форма JavaScript: кроки параметрами

```js
const createImporter = ({ parse, isValid = () => true, convert = (r) => r, done = () => {} }) => (text) => {
  const saved = parse(text).filter(isValid).map((r) => convert(r));
  done(saved);
  return saved;
};
const importCsv = createImporter({
  parse: (t) => t.split("\n").map((l) => l.split(",")),
  isValid: (r) => r.length === 2,
  convert: ([name, price]) => ({ name, price: Number(price) }),
});
console.log(importCsv("Tea,5\nbroken"));
```

```text
[ { name: 'Tea', price: 5 } ]
```

| | Спадкування | Параметри |
|---|---|---|
| Кроки ділять стан | через `this` | через замикання |
| Змішати кроки різних | важко | легко |
| Угода видна | треба читати предка | у переліку параметрів |
| Де звичне | фреймворки з класами | решта |

Для більшості випадків беріть параметри. Спадкування доречне, коли його чекає фреймворк (`HTMLElement`, `Transform`).

Чому параметри зазвичай кращі? Спадкування дає нащадкові **все** з предка: поля, допоміжні методи, можливість перевизначити сам `run`. Функція з параметрами дає рівно те, що перелічено в дужках. Межа між каркасом і кроком видна, і нутрощі каркаса можна міняти, не боячись, що хтось на них спирався.

Є й випадок на користь класу: коли кроків багато, вони кличуть один одного й ділять стан. Тоді об'єкт із десяти функцій із замиканнями — це клас, записаний незручно.

## 4. Каркас, що гарантує

Найцінніше застосування — коли забути крок **небезпечно**:

```js
const inTransaction = async (db, work) => {
  await db.begin();
  try {
    const result = await work(db);
    await db.commit();
    return result;
  } catch (e) {
    await db.rollback();
    throw e;
  }
};
const log = [];
const db = Object.fromEntries(["begin", "commit", "rollback"].map((n) => [n, async () => log.push(n)]));
await inTransaction(db, async () => log.push("work"));
await inTransaction(db, async () => { throw new Error("oops"); }).catch(() => {});
console.log(log);
```

```text
[ 'begin', 'work', 'commit', 'begin', 'rollback' ]
```

Пишете лише середину. `rollback` не забудеться ніколи.

Ця форма зветься ще **«навколо»** (execute around). Її ознака — середина, яку передають функцією, і `try … finally` довкола. Три тонкощі відрізняють добрий такий каркас від поганого.

**Повернути результат середини.** Інакше тим, хто викликає, доведеться виносити його змінною назовні.

**Не загубити початкову помилку.** Якщо впала робота, а тоді впало й прибирання, `finally` викине **другу** помилку, і про справжню причину ніхто не дізнається:

```js
const plain = async (work, close) => {
  try {
    return await work();
  } finally {
    await close();
  }
};
const careful = async (work, close) => {
  let result;
  try {
    result = await work();
  } catch (error) {
    await close().catch((closing) => {
      error = new SuppressedError(closing, error, "close failed after an error");
    });
    throw error;
  }
  await close();
  return result;
};
const work = async () => {
  throw new Error("disk is full");
};
const close = async () => {
  throw new Error("already closed");
};
await plain(work, close).catch((e) => console.log("plain:", e.message));
await careful(work, close).catch((e) =>
  console.log("careful:", e.suppressed.message, "| then:", e.error.message),
);
```

```text
plain: already closed
careful: disk is full | then: already closed
```

**Дочекатися.** `return work()` без `await` усередині `try` пустить прибирання **раніше**, ніж робота скінчиться:

```js
const log = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const resource = (wait) => async (work) => {
  log.push("open");
  try {
    return wait ? await work() : work();
  } finally {
    log.push("close");
  }
};
const work = async () => { await sleep(5); log.push("work"); };
await resource(false)(work);
await resource(true)(work);
console.log(log.join(" "));
```

```text
open close work open work close
```

Перший запуск закрив ресурс до роботи. Мова має для цього й готовий запис — `await using`, де прибирання прив'язане до кінця блоку, а не до функції-каркаса.

## 5. У стандартній бібліотеці

```js
import { Transform } from "node:stream";
import { text } from "node:stream/consumers";
class Upper extends Transform {
  _transform(chunk, _, done) { done(null, chunk.toString().toUpperCase()); }
}
const upper = new Upper();
upper.end("tea");
console.log(await text(upper));
```

```text
TEA
```

Буфери, тиск, події робить `Transform`; ваш лише `_transform`. Так само `connectedCallback` у вебкомпонентах і методи життєвого циклу.

Методи масивів теж каркаси, і корисно подумати, що саме вони гарантують. `map` обіцяє рівно один виклик на елемент і масив тієї самої довжини; `for` не обіцяє нічого. Вибираючи вужчий каркас, ви кажете читачеві більше.

## 6. Крихкий предок

```js
class List {
  items = [];
  add(x) { this.items.push(x); }
  addAll(xs) { xs.forEach((x) => this.add(x)); }
}
class CountingList extends List {
  count = 0;
  add(x) { this.count++; super.add(x); }
  addAll(xs) { this.count += xs.length; super.addAll(xs); }
}
const l = new CountingList();
l.addAll([1, 2, 3]);
console.log(l.items.length, l.count);
```

```text
3 6
```

Нащадок порахував двічі, бо `addAll` усередині кличе `add`. Він залежав від **нутрощів** предка. Тому документуйте, які кроки й коли кличуть, і тримайте їх небагато.

Помилка тут не в нащадку й не в предкові окремо. Предок змінив **спосіб** (раніше `addAll` міг писати в масив напряму), не змінивши результату, — і нащадок зламався. Це робить спадкування тіснішим зв'язком, ніж виклик: залежать не лише від того, **що** робить предок, а й від того, **як**.

Правило, що знімає проблему: **каркас кличе лише те, що призначене для перевизначення, а публічні методи не кличуть одне одного через `this`**.

```js
class List {
  #items = [];
  add(x) { this.#insert([x]); }
  addAll(xs) { this.#insert(xs); }
  #insert(xs) {
    this.#items.push(...xs);
    this.onAdded(xs.length);
  }
  onAdded() {}
  get length() { return this.#items.length; }
}
class CountingList extends List {
  count = 0;
  onAdded(n) { this.count += n; }
}
const l = new CountingList();
l.addAll([1, 2, 3]);
l.add(4);
console.log(l.length, l.count);
```

```text
4 4
```

`#insert` приватний: нащадок не може ні зачепити його, ні покластися на нього. Є один гачок з ясною угодою «кличу раз після кожного додавання».

## 7. Пастка конструктора

Каркас, запущений **із конструктора** предка, працює до того, як з'явилися поля нащадка:

```js
class Widget {
  constructor() { this.html = this.render(); }
  render() { return "<div/>"; }
}
class Greeting extends Widget {
  name = "Ann";
  render() { return `<p>Hello ${this.name}</p>`; }
}
class Lazy {
  mount() { this.html = this.render(); return this; }
}
class Hi extends Lazy {
  name = "Ann";
  render() { return `<p>Hello ${this.name}</p>`; }
}
console.log(new Greeting().html, new Hi().mount().html);
```

```text
<p>Hello undefined</p> <p>Hello Ann</p>
```

Порядок створення такий: спершу повністю виконується конструктор предка, **потім** ініціалізуються поля нащадка, потім решта його конструктора. Тому фреймворки мають окремий крок запуску — `mount`, `connectedCallback`, `onModuleInit`.

## 8. Скільки пропусків лишити

Каркас проєктують від питання «що має лишитися сталим?», а не «що може колись змінитися?». Кожен пропуск — обіцянка: його кличуть у цей момент, із цими даними, стільки разів. Забрати пропуск потім не можна, не зламавши когось.

| Ознака | Що робити |
|---|---|
| усі нащадки перевизначають крок однаково | це частина каркаса |
| ніхто не перевизначає | прибрати пропуск |
| кроки мають прапорці «пропустити наступний» | це вже інший порядок: розділити каркас |
| кожен нащадок перевизначає більшість | спільного порядку немає |
| гачки `before…`, `after…` довкола кожного кроку | потрібен [ланцюг обробників](chain-of-responsibility.md) або [плагіни](plugin.md) |

## Ключовий приклад: звіт у трьох форматах

Звіт завжди такий: заголовок, рядки, підсумок. Формати — текст, Markdown, CSV.

```js
const sales = [{ name: "Tea", sum: 90 }, { name: "Cup", sum: 40 }];
```

**Спосіб 1. Три окремі функції.**

```js
const text = (rows) =>
  [
    "SALES",
    ...rows.map((r) => `${r.name}: ${r.sum}`),
    `total ${rows.reduce((s, r) => s + r.sum, 0)}`,
  ].join("\n");
const csv = (rows) => ["name,sum", ...rows.map((r) => `${r.name},${r.sum}`)].join("\n");
console.log(text(sales), "\n---\n" + csv(sales));
```

```text
SALES
Tea: 90
Cup: 40
total 130 
---
name,sum
Tea,90
Cup,40
```

У CSV немає підсумку. Навмисно чи забули? Код не каже.

**Спосіб 2. Базовий клас.**

```js
class Report {
  build(rows) {
    const total = rows.reduce((s, r) => s + r.sum, 0);
    return [this.header(), ...rows.map((r) => this.row(r)), this.footer(total)]
      .filter((x) => x !== null)
      .join("\n");
  }
  footer() {
    return null;
  }
}
class Markdown extends Report {
  header() {
    return "| name | sum |\n|---|---|";
  }
  row(r) {
    return `| ${r.name} | ${r.sum} |`;
  }
  footer(total) {
    return `| **total** | ${total} |`;
  }
}
class Csv extends Report {
  header() {
    return "name,sum";
  }
  row(r) {
    return `${r.name},${r.sum}`;
  }
}
console.log(new Markdown().build(sales), "\n---\n" + new Csv().build(sales));
```

```text
| name | sum |
|---|---|
| Tea | 90 |
| Cup | 40 |
| **total** | 130 | 
---
name,sum
Tea,90
Cup,40
```

Тепер «без підсумку» — видиме рішення: гачок має замовчування, і CSV його не чіпає.

**Спосіб 3. Каркас-функція.**

```js
const report =
  ({ header, row, footer = () => [] }) =>
  (rows) => {
    const total = rows.reduce((s, r) => s + r.sum, 0);
    return [header, ...rows.map(row), ...[footer(total)].flat()].join("\n");
  };
const csv = report({ header: "name,sum", row: (r) => `${r.name},${r.sum}` });
const loud = report({
  header: "SALES",
  row: (r) => `${r.name.toUpperCase()}: ${r.sum}`,
  footer: (t) => ["=====", `total ${t}`],
});
console.log(csv(sales), "\n---\n" + loud(sales));
```

```text
name,sum
Tea,90
Cup,40 
---
SALES
TEA: 90
CUP: 40
=====
total 130
```

**Урок:** патерн — не про спадкування, а про **один записаний порядок**. Класи чи параметри — друге питання; перше — чи справді порядок спільний.

## Кілька способів зрозуміти

- **Бланк.** Надруковане не змінюють, у рядки вписують.
- **Бутерброд.** Хліб згори й знизу сталий, начинка ваша. `inTransaction` — саме він.
- **Strategy навиворіт.** Стратегію вставляють у чужий алгоритм один раз; каркас — алгоритм, увесь зроблений із місць для вставлення.
- **Функція вищого порядку.** `map` — каркас «пройди й збери», а пропуск у ньому один.

## Передбачте

**1.** Базовий `run` кличе `this.isValid` у `filter(this.isValid)`, без стрілки. Нащадкова `isValid` читає `this.limit`. Що буде?

*Міркування:* `filter` покличе її без `this`, і читання `limit` кине `TypeError`. Каркас має кликати кроки як методи: `(r) => this.isValid(r)`.

**2.** `inTransaction(db, (tx) => { save(tx); })` — у середині не повернули проміс. Чим скінчиться?

*Міркування:* `await work(db)` дочекається `undefined`, тобто нічого; `commit` піде раніше за `save`. Каркас не може дочекатися того, про що йому не сказали.

**3.** До каркаса додали обов'язковий крок. Що буде з наявними двадцятьма нащадками?

*Міркування:* усі зламаються. Нові кроки додають лише із замовчуванням, яке зберігає стару поведінку.

## Типові помилки

- **Перевизначати сам каркас**, щоб вставити щось посередині.
- **Крок, що мусить покликати `super`.** Рано чи пізно забудуть. Якщо дія обов'язкова, її місце в каркасі, а гачок лишають порожнім.
- **Каркас із конструктора.**
- **`finally` без `await` роботи** або втрата першої помилки.
- **Глибина більше двох**: предок предка має свій каркас, і порядок збирають по трьох файлах.
- **Кроки, що залежать від порядку між собою** через спільне поле, про яке ніде не сказано.

## Шпаргалка

- Порядок — у каркасі, подробиці — у кроках.
- Обов'язкові, із замовчуванням, гачки.
- У JavaScript зазвичай функція з параметрами-кроками.
- Найкраще там, де забути крок небезпечно: транзакції, ресурси.
- Глибоке спадкування робить каркас крихким.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чим відрізняється від [Strategy](strategy.md)?

**2.** Який крок зробити обов'язковим?

**3.** Чому `forEach` — теж каркас?

### Рівень 2. Розібратися

**4.** Що виведе код?

```js
class Base {
  constructor() { this.init(); }
  init() {}
}
class Child extends Base {
  name = "child";
  init() { console.log(this.name); }
}
new Child();
```

**5.** Нащадок перевизначив `run`, щоб додати журнал. Що порадите?

**6.** Каркас має 14 гачків. Про що це говорить?

### Рівень 3. Написати

**7.** Каркас обробника запиту: перевірити права, розібрати, виконати, відповісти.

**8.** Мінімальний запуск тестів із `beforeEach`.

### Відповіді

1. Стратегія замінює алгоритм **цілком**, а тут порядок сталий і міняються окремі кроки.

2. Той, для якого немає розумного замовчування. Усе інше — з ним.

3. Обхід записано всередині, а ви даєте крок.

4. `undefined` — каркас у конструкторі викликав крок до того, як з'явилися поля нащадка. Не кличте кроків із конструктора.

5. Гачок `before`/`after` у каркасі або обгортка ззовні. Перевизначений `run` не отримає майбутніх виправлень.

6. Процеси насправді різні. Краще дати дрібні функції й дозволити складати їх самим.

7. Один з розв'язків:

   ```js
   const endpoint =
     ({ allow = () => true, parse = (r) => r.body, run, status = 200 }) =>
     async (req) => {
       if (!allow(req.user)) return { status: 403 };
       let input;
       try {
         input = parse(req);
       } catch (e) {
         return { status: 400, error: e.message };
       }
       return { status, body: await run(input, req.user) };
     };
   const createPost = endpoint({
     allow: (u) => u?.role === "author",
     parse: ({ body }) => {
       if (!body.title) throw new Error("title is required");
       return { title: body.title.trim() };
     },
     run: async (post, user) => ({ ...post, author: user.name }),
     status: 201,
   });
   const ann = { name: "Ann", role: "author" };
   for (const req of [
     { user: ann, body: { title: " Tea " } },
     { user: ann, body: {} },
     { body: { title: "x" } },
   ])
     console.log(await createPost(req));
   ```

   ```text
   { status: 201, body: { title: 'Tea', author: 'Ann' } }
   { status: 400, error: 'title is required' }
   { status: 403 }
   ```

8. Один з розв'язків:

   ```js
   const suite = (name, { beforeEach = () => ({}), afterEach = () => {}, tests }) =>
     Object.entries(tests).map(([title, test]) => {
       const ctx = beforeEach();
       try {
         test(ctx);
         return `ok ${name}: ${title}`;
       } catch (e) {
         return `FAIL ${name}: ${title} — ${e.message}`;
       } finally {
         afterEach(ctx);
       }
     });
   console.log(
     suite("list", {
       beforeEach: () => ({ list: [1] }),
       tests: {
         push({ list }) {
           list.push(2);
           if (list.length !== 2) throw new Error("length");
         },
         isolated({ list }) {
           if (list.length !== 5) throw new Error(`length ${list.length}`);
         },
       },
     }),
   );
   ```

   ```text
   [ 'ok list: push', 'FAIL list: isolated — length 1' ]
   ```
