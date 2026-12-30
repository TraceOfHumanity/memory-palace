# Template Method — патерн «каркас із пропусками»

## 1. Що таке Template Method

Template Method — поведінковий патерн: порядок кроків записано **один раз**, а окремі кроки лишено на заповнення. Каркас кличе ваш код, а не навпаки: «не дзвоніть нам, ми самі подзвонимо».

Коли корисно: кілька процесів мають однаковий хід і різні подробиці — імпорт із різних форматів, звіти, обробники запитів, тести з `beforeEach`.

Пов'язані нотатки: [strategy](strategy.md), [[ООП — зміст]], [[05 Композиція і функції вищого порядку]], [[Патерни — зміст]].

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

## Підсумок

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
   const endpoint = ({ allow = () => true, parse = (r) => r.body, run, status = 200 }) => async (req) => {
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
     parse: ({ body }) => { if (!body.title) throw new Error("title is required"); return { title: body.title.trim() }; },
     run: async (post, user) => ({ ...post, author: user.name }),
     status: 201,
   });
   const ann = { name: "Ann", role: "author" };
   for (const req of [{ user: ann, body: { title: " Tea " } }, { user: ann, body: {} }, { body: { title: "x" } }]) console.log(await createPost(req));
   ```

   ```text
   { status: 201, body: { title: 'Tea', author: 'Ann' } }
   { status: 400, error: 'title is required' }
   { status: 403 }
   ```

8. Один з розв'язків:

   ```js
   const suite = (name, { beforeEach = () => ({}), afterEach = () => {}, tests }) => Object.entries(tests).map(([title, test]) => {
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
   console.log(suite("list", {
     beforeEach: () => ({ list: [1] }),
     tests: {
       push({ list }) { list.push(2); if (list.length !== 2) throw new Error("length"); },
       isolated({ list }) { if (list.length !== 5) throw new Error(`length ${list.length}`); },
     },
   }));
   ```

   ```text
   [ 'ok list: push', 'FAIL list: isolated — length 1' ]
   ```
