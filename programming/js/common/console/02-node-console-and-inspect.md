# Консоль у Node.js: потоки, Console і util.inspect

У Node.js `console` — тонка обгортка над двома потоками процесу, `process.stdout` і `process.stderr`, а текстове представлення значень будує функція `util.inspect`. Знаючи ці дві частини, можна точно передбачити, що надрукує `console.log`, налаштувати глибину й формат, створити власну консоль, що пише у файл чи рядок, навчити свій клас красиво друкуватися і не втратити вивід при завершенні процесу. Основні методи `console` — у [01-console-methods.md](01-console-methods.md).

Пов'язані нотатки: [01-console-methods.md](01-console-methods.md), [String.md](../data-structures/String/String.md), [01-measuring-and-profiling.md](../../performance/01-measuring-and-profiling.md).

## 1. Ланцюжок виклику

`console.log(a, b)` у Node робить приблизно таке:

```js
process.stdout.write(util.formatWithOptions(inspectOptions, a, b) + "\n");
```

1. `util.format` склеює аргументи: обробляє специфікатори `%s`, `%d`… у першому рядку, а решту значень перетворює через `util.inspect`.
2. Додається відступ групи (`console.group`) і `\n`.
3. Рядок пишеться в потік.

```js
import util from "node:util";
console.log(JSON.stringify(util.format("%s=%d", "x", 5, { y: [1] })));
process.stdout.write("no newline;");
process.stdout.write(" same line\n");
```

```text
▶ "x=5 { y: [ 1 ] }"
▶ no newline; same line
```

`process.stdout.write` друкує рядок як є, без перетворень і без `\n` — так виводять прогрес-бари і дані для інших програм.

## 2. stdout і stderr

| | `process.stdout` | `process.stderr` |
|---|---|---|
| хто пише | `log`, `info`, `debug`, `table`, `dir`, `group`, `count`, `time*` | `error`, `warn`, `assert`, `trace` |
| призначення | результат програми | діагностика |
| перенаправлення в shell | `> file` | `2> file` |

**Синхронність.** Запис у файл синхронний; у термінал (TTY) — синхронний на macOS і Linux; у канал (pipe, наприклад `node app.js | less`) — синхронний на Linux і асинхронний на macOS. Тому `process.exit()` одразу після великого виводу в канал може обрізати його кінець. Безпечніше встановити `process.exitCode = 1` і дати процесу завершитися самому.

`process.stdout.isTTY` — `true`, якщо вивід іде в термінал. Від цього залежать кольори й ширина (`process.stdout.columns`).

## 3. util.inspect

`util.inspect(value, options)` повертає рядок — той самий, що надрукує `console.log(value)`.

| Опція | За замовчуванням | Що робить |
|---|---|---|
| `depth` | `2` | скільки рівнів вкладення розкривати; `null` або `Infinity` — усі |
| `colors` | `false` | ANSI-кольори |
| `compact` | `3` | скільки внутрішніх рівнів можна злити в один рядок; `false` — кожна властивість з нового рядка |
| `breakLength` | `80` | ширина, після якої об'єкт розбивається на рядки |
| `maxArrayLength` | `100` | скільки елементів масиву, `Set`, `Map` показувати |
| `maxStringLength` | `10000` | скільки символів рядка показувати |
| `sorted` | `false` | сортувати ключі |
| `getters` | `false` | обчислювати геттери |
| `showHidden` | `false` | показувати неперелічувані властивості й символи |
| `numericSeparator` | `false` | розділяти розряди: `1_000_000` |

```js
import util from "node:util";
const data = { b: 2, a: { list: Array.from({ length: 5 }, (_, i) => i) }, big: 1234567 };
console.log(util.inspect(data, { depth: 0 }));
console.log(util.inspect(data, { sorted: true, numericSeparator: true }));
console.log(util.inspect(data, { compact: false, breakLength: Infinity }));
console.log(util.inspect(Array.from({ length: 8 }, (_, i) => i), { maxArrayLength: 3 }));
console.log(util.inspect("abcdefghij", { maxStringLength: 4 }));
```

```text
▶ { b: 2, a: [Object], big: 1234567 }
▶ { a: { list: [ 0, 1, 2, 3, 4 ] }, b: 2, big: 1_234_567 }
▶ {
▶   b: 2,
▶   a: {
▶     list: [
▶       0,
▶       1,
▶       2,
▶       3,
▶       4
▶     ]
▶   },
▶   big: 1234567
▶ }
▶ [ 0, 1, 2, ... 5 more items ]
▶ 'abcd'... 6 more characters
```

Глобальні налаштування для всіх `console.log` змінюють через `util.inspect.defaultOptions`:

```js
import util from "node:util";
util.inspect.defaultOptions.depth = 0;
console.log({ a: { b: 1 } });
util.inspect.defaultOptions.depth = 2;
console.log({ a: { b: 1 } });
```

```text
▶ { a: [Object] }
▶ { a: { b: 1 } }
```

## 4. Правила представлення

### Рядки й ключі

Рядки в лапках: одинарних, а якщо в рядку є одинарна лапка — подвійних, а якщо є обидві — зворотних. Ключі, що не є ідентифікаторами, беруться в лапки.

```js
console.log(["plain", "it's", `say "it's"`], { "my-key": 1, valid_key: 2, 3: "num" });
console.log(["line\nbreak", "tab\t"]);
```

```text
▶ [ 'plain', "it's", `say "it's"` ] { '3': 'num', 'my-key': 1, valid_key: 2 }
▶ [ 'line\nbreak', 'tab\t' ]
```

### Об'єкти з класів і прототипів

```js
class Point {
  constructor(x, y) {
    this.x = x;
    this.y = y;
  }
}
console.log(new Point(1, 2), Object.create(null), Object.assign(Object.create(null), { k: 1 }));
console.log({ [Symbol.toStringTag]: "Tagged", v: 1 });
console.log({ get area() { return 42; }, set area(v) {} }, { get only() { return 1; } });
```

```text
▶ Point { x: 1, y: 2 } [Object: null prototype] {} [Object: null prototype] { k: 1 }
▶ { v: 1, Symbol(Symbol.toStringTag): 'Tagged' }
▶ { area: [Getter/Setter] } { only: [Getter] }
```

### Вбудовані типи

```js
console.log(Promise.resolve(5), new Promise(() => {}));
console.log(new WeakMap(), new Uint8Array([1, 2]), Buffer.from("hi"), new ArrayBuffer(2));
console.log(new Proxy({ a: 1 }, {}), [function () {}, async () => {}, function* gen() {}]);
console.log(Object.defineProperty({}, "hidden", { value: 1, enumerable: false }), [1, 2, 3].keys());
```

```text
▶ Promise { 5 } Promise { <pending> }
▶ WeakMap { <items unknown> } Uint8Array(2) [ 1, 2 ] <Buffer 68 69> ArrayBuffer { [Uint8Contents]: <00 00>, [byteLength]: 2 }
▶ { a: 1 } [
▶   [Function (anonymous)],
▶   [AsyncFunction (anonymous)],
▶   [GeneratorFunction: gen]
▶ ]
▶ {} Object [Array Iterator] {}
```

Відхилений проміс друкується як `Promise { <rejected> Error: … }`. Проксі показується як ціль, якщо не задати `showProxy: true`.

### Довгі масиви

Масив чисел з більш ніж шести елементів, що не вміщається в рядок, друкується **стовпцями**. Після `maxArrayLength` елементів — `... N more items`.

```js
console.log(Array.from({ length: 30 }, (_, i) => i * 7));
import util from "node:util";
const lines = util.inspect(Array.from({ length: 103 }, () => 0)).split("\n");
console.log(lines.length, lines.at(-2).trim());
```

```text
▶ [
▶     0,   7,  14,  21,  28,  35,  42,  49,
▶    56,  63,  70,  77,  84,  91,  98, 105,
▶   112, 119, 126, 133, 140, 147, 154, 161,
▶   168, 175, 182, 189, 196, 203
▶ ]
▶ 12 ... 3 more items
```

### Помилки

`console.log(error)` друкує `error.stack` — повідомлення з шляхами до файлів, а також власні властивості й причину (`cause`):

```text
Error: not found
    at load (file:///app/repo.mjs:4:9)
    at file:///app/main.mjs:2:1 {
  code: 'ENOENT',
  [cause]: Error: disk offline
      at …
}
```

## 5. Власне представлення: util.inspect.custom

Метод з ключем `Symbol.for("nodejs.util.inspect.custom")` (те саме, що `util.inspect.custom`) повертає те, що інспектор надрукує замість об'єкта. Він отримує поточну глибину, налаштування і саму функцію `inspect`.

```js
import util from "node:util";
class Money {
  constructor(cents, currency) {
    this.cents = cents;
    this.currency = currency;
  }
  [util.inspect.custom](depth, options, inspect) {
    return `Money<${(this.cents / 100).toFixed(2)} ${this.currency}>`;
  }
}
const price = new Money(1999, "UAH");
console.log(price, [price], { price });
console.log(`${price}`, JSON.stringify(price));
```

```text
▶ Money<19.99 UAH> [ Money<19.99 UAH> ] { price: Money<19.99 UAH> }
▶ [object Object] {"cents":1999,"currency":"UAH"}
```

Цей метод не впливає на `String(obj)` (там `toString`) і на `JSON.stringify` (там `toJSON`). Три способи перетворити об'єкт на текст — три окремі гачки:

| Перетворення | Гачок |
|---|---|
| `String(x)`, `` `${x}` ``, `"" + x` | `Symbol.toPrimitive`, `toString`, `valueOf` |
| `JSON.stringify(x)` | `toJSON` |
| `console.log(x)`, `util.inspect(x)` | `[util.inspect.custom]` |

Ключ через `Symbol.for` дає змогу додати представлення в бібліотеку, яка не імпортує `node:util` і працює також у браузері.

## 6. Клас Console: власна консоль

`new console.Console({ stdout, stderr, inspectOptions, groupIndentation })` створює консоль з тими самими методами, що пише в будь-які потоки: у файл, у мережевий сокет, у пам'ять.

```js
import { Console } from "node:console";
import { Writable } from "node:stream";
const chunks = [];
const sink = new Writable({
  write(chunk, enc, done) {
    chunks.push(chunk.toString());
    done();
  },
});
const mem = new Console({ stdout: sink, stderr: sink, inspectOptions: { depth: 0 }, groupIndentation: 4 });
mem.log("saved", { a: { b: 1 } });
mem.group("grp");
mem.error("inside");
mem.groupEnd();
mem.count();
console.log(JSON.stringify(chunks.join("")));
```

```text
▶ "saved { a: [Object] }\ngrp\n    inside\ndefault: 1\n"
```

Так тестують код, що друкує: підміняють консоль і перевіряють рядок. Інший спосіб — тимчасово замінити `process.stdout.write`.

У файл:

```js
import fs from "node:fs";
import { Console } from "node:console";
const logger = new Console({ stdout: fs.createWriteStream("app.log"), stderr: fs.createWriteStream("error.log") });
logger.log("started");
```

## 7. util.format і util.inspect у власному коді

`util.format` — те саме форматування, що в `console.log`, але повертає рядок. Корисно для повідомлень про помилки й логерів.

```js
import util from "node:util";
const msg = util.format("user %s has %d orders: %O", "ann", 3, [1, 2, 3]);
console.log(msg.length, msg);
const err = new Error(util.format("bad value %j", { v: NaN }));
console.log(err.message);
```

```text
▶ 34 user ann has 3 orders: [ 1, 2, 3 ]
▶ bad value {"v":null}
```

`util.inspect` корисний, коли значення треба вставити в рядок, а `String(obj)` дає `[object Object]`:

```js
import util from "node:util";
const input = { id: 1, tags: ["a"] };
console.log("got " + input);
console.log("got " + util.inspect(input));
console.log(`got ${util.inspect(input, { compact: true, breakLength: Infinity })}`);
```

```text
▶ got [object Object]
▶ got { id: 1, tags: [ 'a' ] }
▶ got { id: 1, tags: [ 'a' ] }
```

## 8. Кольори

Термінал розфарбовує текст керуючими послідовностями ANSI: `\x1b[31m` — червоний, `\x1b[0m` — скидання. `util.styleText(format, text)` будує такі рядки; з Node 22 він за замовчуванням перевіряє, чи потік підтримує кольори, і повертає звичайний текст, якщо ні (вивід у файл, змінна `NO_COLOR`).

```js
import util from "node:util";
const s = util.styleText("red", "error", { validateStream: false });
console.log(JSON.stringify(s), s.length);
console.log(JSON.stringify(util.styleText(["bold", "green"], "ok", { validateStream: false })));
console.log(JSON.stringify(util.styleText("red", "plain when not a tty")));
console.log(util.stripVTControlCharacters(s));
```

```text
▶ "\u001b[31merror\u001b[39m" 15
▶ "\u001b[1m\u001b[32mok\u001b[39m\u001b[22m"
▶ "plain when not a tty"
▶ error
```

Змінні середовища: `NO_COLOR=1` — вимкнути кольори, `FORCE_COLOR=1` — увімкнути навіть без TTY.

## 9. Налагоджувальний вивід за потреби

- `util.debuglog("section")` повертає функцію, яка друкує в stderr лише якщо змінна `NODE_DEBUG` містить назву секції: `NODE_DEBUG=db node app.js`. Ядро Node так само друкує внутрішні деталі: `NODE_DEBUG=http,net`.
- Оператор `debugger` і `node --inspect app.js` відкривають справжній налагоджувач у Chrome DevTools (`chrome://inspect`) або IDE: точки зупинки, крокування, перегляд змінних — без жодного `console.log`.
- `node --inspect-brk` зупиняє програму на першому рядку.

```js
import util from "node:util";
const debug = util.debuglog("myapp");
debug("only with NODE_DEBUG=myapp");
console.log(typeof debug, debug.enabled);
```

```text
▶ function false
```

## 10. Node і браузер

| Аспект | Node | Браузер |
|---|---|---|
| об'єкти | текст на момент виклику | інтерактивне дерево, читається при розгортанні |
| глибина | 2 рівні | розгортається скільки завгодно |
| `%c` | ігнорується | CSS-стилі |
| `console.debug` | друкується | прихований рівнем Verbose |
| `console.table` | символи псевдографіки | HTML-таблиця із сортуванням |
| `console.time` точність | мікросекунди | мілісекунди з дробовою частиною |
| `util.inspect.custom` | так | ні (у Chrome є custom formatters) |

## Кілька способів зрозуміти

- **Конвеєр.** `console.log(...args)` = `util.format` → відступ групи → `\n` → `stream.write`. Кожну ланку можна замінити: формат — `inspectOptions`, потік — `new Console`, представлення — `util.inspect.custom`.
- **Три серіалізації.** `String` — для людей у тексті, `JSON` — для машин, `inspect` — для налагодження. Кожна має свій гачок.
- **Потоки як труби.** stdout і stderr — дві окремі труби, які shell може направити в різні місця.

## Типові помилки

| Помилка | Правильно |
|---|---|
| `{ data: [Object] }` у лозі — дані «зникли» | це обмеження глибини: `depth: null` або `console.dir` |
| `"value: " + obj` | `util.inspect(obj)` або `util.format("%O", obj)` |
| Перевизначати `toString`, щоб змінити вивід `console.log` | `[util.inspect.custom]` |
| `process.exit(0)` одразу після великого виводу в канал | `process.exitCode = 0` і природне завершення |
| Кольорові коди в лог-файлі | `util.styleText` з перевіркою потоку або `NO_COLOR` |
| Тестувати вивід очима | `new Console` з потоком у пам'ять |
| Залишати налагоджувальні `console.log` | `util.debuglog` або налагоджувач `--inspect` |

## Шпаргалка

```js
import util from "node:util";
import { Console } from "node:console";
util.inspect(value, { depth: null, compact: false, sorted: true });
util.inspect.defaultOptions.depth = 5;
util.format("%s: %O", label, obj);
class T { [util.inspect.custom]() { return "T<…>"; } }
const c = new Console({ stdout, stderr, inspectOptions: { depth: 0 } });
util.styleText("red", "text");
const debug = util.debuglog("section");
process.stdout.write("raw text");
process.exitCode = 1;
```

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що виведе код?

```js
show(util.format("%s-%s", "a", "b", "c"));
```

**2.** Що виведе код?

```js
show(util.inspect("text"));
show(String("text"));
```

**3.** Що виведе код?

```js
show(util.inspect({ a: { b: { c: { d: 1 } } } }));
```

**4.** Що виведе код?

```js
show(util.inspect({ a: { b: { c: { d: 1 } } } }, { depth: null }));
```

**5.** Що виведе код?

```js
show(util.inspect({ z: 1, a: 2, m: 3 }, { sorted: true }));
```

**6.** Що виведе код?

```js
show(util.inspect(1000000, { numericSeparator: true }));
show(util.inspect(0.000001, { numericSeparator: true }));
```

**7.** Що виведе код?

```js
process.stdout.write("a");
process.stdout.write("b\n");
console.log("c");
```

**8.** Що виведе код?

```js
const { c, text } = capture();
c.log("x", 1);
c.error("y");
show(text());
```

**9.** Що виведе код?

```js
show(util.inspect(["it's", 'say "hi"', `both ' and "`]));
```

**10.** Що виведе код?

```js
show(util.inspect({ "a b": 1, ok: 2, 10: 3, "1x": 4 }));
```

**11.** Що виведе код?

```js
class User {
  constructor(n) {
    this.n = n;
  }
}
show(util.inspect(new User("ann")));
show(util.inspect(Object.create(null)));
```

**12.** Що виведе код?

```js
show(util.inspect([-0, NaN, -Infinity, 1e21, 0.1 + 0.2]));
```

**13.** Що виведе код?

```js
show(util.inspect(new Map([["k", [1, 2]]])));
show(util.inspect(new Set()));
```

**14.** Що виведе код?

```js
show(util.inspect(Array.from({ length: 5 }, (_, i) => i), { maxArrayLength: 2 }));
```

### Рівень 2. Деталі й поведінка

**15.** Що виведе код?

```js
show(util.inspect("x".repeat(12), { maxStringLength: 5 }));
```

**16.** Що виведе код?

```js
show(util.inspect({ a: 1, b: [1, 2] }, { compact: false }));
```

**17.** Що виведе код?

```js
show(util.inspect({ a: "aaaaaaaaaa", b: "bbbbbbbbbb", c: "cccccccccc" }, { breakLength: 20 }));
```

**18.** Що виведе код?

```js
show(util.inspect({ get v() { return 7; } }));
show(util.inspect({ get v() { return 7; } }, { getters: true }));
```

**19.** Що виведе код?

```js
const o = {};
Object.defineProperty(o, "secret", { value: 1, enumerable: false });
o.open = 2;
show(util.inspect(o));
show(util.inspect(o, { showHidden: true }));
```

**20.** Що виведе код?

```js
show(util.inspect({ [Symbol("s")]: 1, n: 2 }));
```

**21.** Що виведе код?

```js
show(util.inspect(Promise.resolve([1])));
show(util.inspect(new Promise(() => {})));
```

**22.** Що виведе код?

```js
show(util.inspect(new Uint8Array([1, 2, 3])));
show(util.inspect(Buffer.from("AB")));
```

**23.** Що виведе код?

```js
show(util.inspect([function named() {}, () => {}, class K {}, async function af() {}]));
```

**24.** Що виведе код?

```js
show(util.inspect(new WeakSet([{}])));
show(util.inspect(new Proxy([1], {})));
```

**25.** Що виведе код?

```js
show(util.inspect({ [Symbol.toStringTag]: "Box", v: 1 }));
```

**26.** Що виведе код?

```js
class Temp {
  constructor(c) {
    this.c = c;
  }
  [util.inspect.custom]() {
    return `${this.c}°C`;
  }
}
console.log(new Temp(21), [new Temp(5)]);
```

**27.** Що виведе код?

```js
class Temp {
  constructor(c) {
    this.c = c;
  }
  [Symbol.for("nodejs.util.inspect.custom")]() {
    return { celsius: this.c };
  }
  toString() {
    return "T";
  }
  toJSON() {
    return this.c;
  }
}
const t = new Temp(3);
console.log(t, `${t}`, JSON.stringify({ t }));
```

### Рівень 3. Нюанси та пастки

**28.** Що виведе код?

```js
class Node2 {
  constructor() {
    this.child = { deep: { deeper: 1 } };
  }
  [util.inspect.custom](depth, options, inspect) {
    return `Node2(depth=${depth}) ${inspect(this.child, { ...options, depth: 0 })}`;
  }
}
console.log({ n: new Node2() });
```

**29.** Що виведе код?

```js
util.inspect.defaultOptions.depth = 0;
console.log({ a: { b: 1 } }, [[1]]);
util.inspect.defaultOptions.depth = 2;
```

**30.** Що виведе код?

```js
const { c, text } = capture({ groupIndentation: 3 });
c.group("g");
c.log("a\nb");
c.groupEnd();
show(text());
```

**31.** Що виведе код?

```js
const { c, text } = capture({ inspectOptions: { depth: 0, sorted: true } });
c.log({ b: { x: 1 }, a: 1 });
show(text());
```

**32.** Що виведе код?

```js
const { c, text } = capture();
c.table([{ a: 1 }]);
show(text().split("\n").length);
```

**33.** Що виведе код?

```js
const { c, text } = capture();
c.count("k");
c.count("k");
console.count("k");
show(text());
```

**34.** Що виведе код?

```js
const e = new Error("boom", { cause: "disk" });
e.code = "E1";
show([e.message, e.cause, e.code, util.inspect(e).split("\n")[0]]);
```

**35.** Що виведе код?

```js
show(util.format("%s", { toString() { return "TS"; } }));
show(util.format("%s", { a: 1 }));
```

**36.** Що виведе код?

```js
show(util.format("%O vs %o", [1], [1]));
```

**37.** Що виведе код?

```js
let r;
try {
  r = util.format("%j", { big: 1n });
} catch (e) {
  r = e.name;
}
show(r);
```

**38.** Що виведе код?

```js
const s = util.styleText("blue", "hi", { validateStream: false });
show([s.length, util.stripVTControlCharacters(s), s === "hi"]);
```

**39.** Що виведе код?

```js
show(util.styleText("red", "x"));
```

**40.** Що виведе код?

```js
const debug = util.debuglog("nothing-enabled");
debug("hidden");
show(debug.enabled);
```

### Рівень 4. Практика

**41.** Напишіть функцію `captureLog(fn)`, яка тимчасово підміняє `process.stdout.write`, виконує `fn` і повертає все, що вона надрукувала через `console.log`. Відновіть оригінальний метод навіть при винятку.

**42.** Додайте класу `Vector` представлення для `console.log` у вигляді `Vector(1, 2)` і перевірте, що всередині масиву воно теж працює.

**43.** Напишіть `jsonLogger`, який для кожного виклику `info(msg, fields)` друкує один рядок JSON з полями `level`, `msg` і переданими полями.

**44.** Що виведе код?

```js
const config = { db: { primary: { host: "a", replicas: [{ host: "b" }] } } };
console.log(config);
console.dir(config, { depth: null });
```

**45.** Що виведе код?

```js
const log = (label, value) => console.log(`${label}: ${util.inspect(value, { breakLength: Infinity })}`);
log("user", { id: 1, roles: ["admin", "dev"] });
log("empty", []);
```

**46.** Що виведе код?

```js
const masked = (obj) => ({
  ...obj,
  [util.inspect.custom]() {
    return util.inspect({ ...obj, password: "***" });
  },
});
const u = masked({ name: "ann", password: "hunter2" });
console.log(u);
show(JSON.stringify(u));
```

**47.** Що виведе код?

```js
show(util.inspect(Array.from({ length: 12 }, (_, i) => i * 100)));
```

**48.** Напишіть функцію `table(rows)`, що повертає рядок `console.table` замість друку (через `Console` з потоком у пам'ять), і виведіть кількість рядків результату для двох записів.

**49.** Чому після `node script.js | head` або при виводі в канал на macOS `process.exit()` одразу після великого `console.log` може обрізати вивід, і як цього уникнути?

**50.** Чим відрізняються три гачки `toString`, `toJSON` і `[util.inspect.custom]` і коли який спрацьовує?

### Відповіді

1. `▶ "a-b c"`

2. Результат:

   ```text
   ▶ "'text'"
   ▶ "text"
   ```

3. `▶ "{ a: { b: { c: [Object] } } }"`

4. `▶ "{\n  a: { b: { c: { d: 1 } } }\n}"`

5. `▶ "{ a: 2, m: 3, z: 1 }"`

6. Результат:

   ```text
   ▶ "1_000_000"
   ▶ "0.000_001"
   ```

7. Результат:

   ```text
   ▶ ab
   ▶ c
   ```

8. `▶ "x 1\ny\n"`

9. `▶ "[ \"it's\", 'say \"hi\"', `both ' and \"` ]"`

10. `▶ "{ '10': 3, 'a b': 1, ok: 2, '1x': 4 }"`

11. Результат:

   ```text
   ▶ "User { n: 'ann' }"
   ▶ "[Object: null prototype] {}"
   ```

12. `▶ "[ -0, NaN, -Infinity, 1e+21, 0.30000000000000004 ]"`

13. Результат:

   ```text
   ▶ "Map(1) { 'k' => [ 1, 2 ] }"
   ▶ "Set(0) {}"
   ```

14. `▶ "[ 0, 1, ... 3 more items ]"`

15. `▶ "'xxxxx'... 7 more characters"`

16. `▶ "{\n  a: 1,\n  b: [\n    1,\n    2\n  ]\n}"`

17. `▶ "{\n  a: 'aaaaaaaaaa',\n  b: 'bbbbbbbbbb',\n  c: 'cccccccccc'\n}"`

18. Результат:

   ```text
   ▶ "{ v: [Getter] }"
   ▶ "{ v: [Getter: 7] }"
   ```

19. Результат:

   ```text
   ▶ "{ open: 2 }"
   ▶ "{ [secret]: 1, open: 2 }"
   ```

20. `▶ "{ n: 2, Symbol(s): 1 }"`

21. Результат:

   ```text
   ▶ "Promise { [ 1 ] }"
   ▶ "Promise { <pending> }"
   ```

22. Результат:

   ```text
   ▶ "Uint8Array(3) [ 1, 2, 3 ]"
   ▶ "<Buffer 41 42>"
   ```

23. `▶ "[\n  [Function: named],\n  [Function (anonymous)],\n  [class K],\n  [AsyncFunction: af]\n]"`

24. Результат:

   ```text
   ▶ "WeakSet { <items unknown> }"
   ▶ "[ 1 ]"
   ```

25. `▶ "{ v: 1, Symbol(Symbol.toStringTag): 'Box' }"`

26. `▶ 21°C [ 5°C ]`

27. `▶ { celsius: 3 } T {"t":3}`

28. `▶ { n: Node2(depth=1) { deep: [Object] } }`

29. `▶ { a: [Object] } [ [Array] ]`

30. `▶ "g\n   a\n   b\n"`

31. `▶ "{ a: 1, b: [Object] }\n"`

32. `▶ 6`

33. Результат:

   ```text
   ▶ k: 1
   ▶ "k: 1\nk: 2\n"
   ```

34. `▶ ["boom","disk","E1","Error: boom"]`

35. Результат:

   ```text
   ▶ "TS"
   ▶ "{ a: 1 }"
   ```

36. `▶ "[ 1 ] vs [ 1, [length]: 1 ]"`

37. `▶ "TypeError"`

38. `▶ [12,"hi",false]`

39. `▶ "x"`

40. `▶ false`

41. Один з розв'язків:

   ```js
   const captureLog = (fn) => {
     const original = process.stdout.write;
     let out = "";
     process.stdout.write = (chunk) => ((out += chunk), true);
     try {
       fn();
     } finally {
       process.stdout.write = original;
     }
     return out;
   };
   const got = captureLog(() => {
     console.log("one");
     console.log({ two: 2 });
   });
   show(got);
   ```

   Перевірка:

   ```text
   ▶ "one\n{ two: 2 }\n"
   ```

42. Один з розв'язків:

   ```js
   class Vector {
     constructor(x, y) {
       this.x = x;
       this.y = y;
     }
     [util.inspect.custom]() {
       return `Vector(${this.x}, ${this.y})`;
     }
   }
   console.log(new Vector(1, 2), [new Vector(3, 4)]);
   ```

   Перевірка:

   ```text
   ▶ Vector(1, 2) [ Vector(3, 4) ]
   ```

43. Один з розв'язків:

   ```js
   const jsonLogger = {
     info: (msg, fields = {}) => console.log(JSON.stringify({ level: "info", msg, ...fields })),
     error: (msg, fields = {}) => console.error(JSON.stringify({ level: "error", msg, ...fields })),
   };
   jsonLogger.info("started", { port: 8080 });
   jsonLogger.error("failed", { code: "E42" });
   ```

   Перевірка:

   ```text
   ▶ {"level":"info","msg":"started","port":8080}
   ▶ {"level":"error","msg":"failed","code":"E42"}
   ```

44. Результат:

   ```text
   ▶ { db: { primary: { host: 'a', replicas: [Array] } } }
   ▶ {
   ▶   db: {
   ▶     primary: { host: 'a', replicas: [ { host: 'b' } ] }
   ▶   }
   ▶ }
   ```

45. Результат:

   ```text
   ▶ user: { id: 1, roles: [ 'admin', 'dev' ] }
   ▶ empty: []
   ```

46. Результат:

   ```text
   ▶ { name: 'ann', password: '***' }
   ▶ "{\"name\":\"ann\",\"password\":\"hunter2\"}"
   ```

47. `▶ "[\n    0, 100,  200,  300,\n  400, 500,  600,  700,\n  800, 900, 1000, 1100\n]"`

48. Один з розв'язків:

   ```js
   const table = (rows) => {
     const { c, text } = capture();
     c.table(rows);
     return text();
   };
   const t = table([{ a: 1 }, { a: 2 }]);
   show(t.trimEnd().split("\n").length);
   ```

   Перевірка:

   ```text
   ▶ 6
   ```

49. Запис у канал на macOS асинхронний: дані ще стоять у черзі потоку, а `process.exit()` негайно завершує процес. Треба встановити `process.exitCode` і дати циклу подій завершитися самому, або дочекатися події `drain` / колбека `write`.

50. `toString` (разом із `Symbol.toPrimitive` і `valueOf`) — при перетворенні на рядок: `String(x)`, шаблонні рядки, `+`. `toJSON` — у `JSON.stringify`. `[util.inspect.custom]` — у `util.inspect`, а отже в `console.log`, `console.dir`, `%o`/`%O` у Node. Вони незалежні.
