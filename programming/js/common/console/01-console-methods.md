# console: методи виводу і налагодження

`console` — глобальний об'єкт для виводу повідомлень з програми: у браузері вони потрапляють у панель Console інструментів розробника, у Node.js — у стандартні потоки процесу (`stdout` і `stderr`). Це не частина мови ECMAScript, а окремий стандарт WHATWG Console, тому деталі поведінки відрізняються між середовищами. Ця нотатка розбирає всі методи: рівні повідомлень, форматування рядків, таблиці, групи, лічильники, таймери, перевірки й трасування стеку, і пояснює, чому вивід у консоль — не те саме, що значення в пам'яті. Як Node.js перетворює значення на текст (`util.inspect`) і як керувати потоками — у [02-node-console-and-inspect.md](02-node-console-and-inspect.md).

Пов'язані нотатки: [02-node-console-and-inspect.md](02-node-console-and-inspect.md), [01-measuring-and-profiling.md](../../performance/01-measuring-and-profiling.md), [type-coercion.md](../type-coercion.md).

## 1. Що таке console

| Середовище | Куди йде вивід | Як показуються об'єкти |
|---|---|---|
| браузер | панель Console DevTools | інтерактивне дерево, розгортається клацанням |
| Node.js | `process.stdout` / `process.stderr` | текст, який будує `util.inspect` |
| Deno, Bun | stdout / stderr | текст у стилі Node |

Головне: `console` — **побічний ефект**, а не значення. Кожен метод повертає `undefined`.

```js
const r = console.log("hello");
console.log(r, typeof console, typeof console.log);
```

```text
▶ hello
▶ undefined object function
```

Методи `console` у Node і сучасних браузерах прив'язані до об'єкта, тому їх можна передавати як колбек:

```js
["a", "b"].forEach(console.log);
const log = console.log;
log("detached call works");
```

```text
▶ a 0 [ 'a', 'b' ]
▶ b 1 [ 'a', 'b' ]
▶ detached call works
```

`forEach` передає три аргументи — елемент, індекс і масив, — і `console.log` друкує всі три.

## 2. Рівні повідомлень

| Метод | Потік у Node | Рівень у DevTools |
|---|---|---|
| `console.log` | stdout | Info |
| `console.info` | stdout | Info |
| `console.debug` | stdout | Verbose (за замовчуванням прихований) |
| `console.warn` | stderr | Warning (жовтий) |
| `console.error` | stderr | Error (червоний, зі стеком) |

У Node `info` і `debug` — синоніми `log`, а `warn` — синонім `error`. Різниця між stdout і stderr важлива в терміналі: `node app.js > out.txt` перенаправляє лише stdout, а помилки лишаються на екрані. У браузері рівні дають змогу фільтрувати повідомлення.

```js
console.log("log");
console.info("info");
console.debug("debug");
console.warn("warn");
console.error("error");
```

```text
▶ log
▶ info
▶ debug
▶ warn
▶ error
```

Тут обидва потоки зведено в один, тому видно всі п'ять рядків. Окремо вивести stderr можна так: `node app.js 2> errors.txt`.

## 3. Кілька аргументів

Аргументи виводяться через пробіл. Рядки на верхньому рівні друкуються як є, без лапок; усе інше — як його показує інспектор (`util.inspect` у Node).

```js
console.log("x =", 5, "s =", "5", [5, "5"], { n: 5, s: "5" });
console.log();
console.log("", "");
```

```text
▶ x = 5 s = 5 [ 5, '5' ] { n: 5, s: '5' }
▶
▶
```

`console.log()` без аргументів друкує порожній рядок. Рядок усередині масиву чи об'єкта взято в одинарні лапки — так видно, що це рядок, а не число.

## 4. Форматування: специфікатори

Якщо **перший** аргумент — рядок, він трактується як шаблон: специфікатори `%…` замінюються наступними аргументами.

| Специфікатор | Що робить (Node) |
|---|---|
| `%s` | `String(value)` для примітивів; об'єкти без власного `toString` — через inspect з малою глибиною |
| `%d` | `Number(value)` (дробова частина зберігається) |
| `%i` | `parseInt(value)` — ціле |
| `%f` | `parseFloat(value)` |
| `%j` | `JSON.stringify(value)`; для циклічного об'єкта — `[Circular]` |
| `%o` | inspect з прихованими властивостями (`showHidden`) |
| `%O` | inspect зі звичайними налаштуваннями |
| `%c` | CSS-стилі в браузері; у Node аргумент поглинається без виводу |
| `%%` | знак відсотка |

```js
console.log("%s is %d years (%i full), pi=%f", "Bob", 42.5, 42.9, "3.14abc");
console.log("%j | %O | %o", { a: 1 }, { b: [1] }, [1]);
console.log("%c styled", "color: red; font-weight: bold");
console.log("100%% done, %s", "ok");
```

```text
▶ Bob is 42.5 years (42 full), pi=3.14
▶ {"a":1} | { b: [ 1 ] } | [ 1, [length]: 1 ]
▶  styled
▶ 100% done, ok
```

Зайві аргументи дописуються через пробіл, а специфікатор без аргументу лишається як є:

```js
console.log("%s and %s", "one");
console.log("%s", "one", "two", 3);
console.log("%d", "abc", "%d");
```

```text
▶ one and %s
▶ one two 3
▶ NaN %d
```

Шаблон спрацьовує лише в першому аргументі: `console.log("a", "%s", "b")` надрукує `a %s b`. Шаблонні рядки `` `${x}` `` зручніші за `%s`, але `%o`/`%O` і `%c` корисні: перший показує об'єкт як структуру, а не як `[object Object]`, другий стилізує текст у браузері.

```js
const user = { id: 7 };
console.log(`user: ${user}`);
console.log("user: %O", user);
console.log("user:", user);
```

```text
▶ user: [object Object]
▶ user: { id: 7 }
▶ user: { id: 7 }
```

## 5. Як показуються значення

Короткий огляд (докладно — у [02-node-console-and-inspect.md](02-node-console-and-inspect.md)):

```js
console.log(-0, 0, 10n, Symbol("id"), null, undefined, NaN);
console.log([1, , 3], new Array(3), [undefined]);
console.log(new Map([["a", 1]]), new Set([1, 2]));
console.log(function named() {}, () => {}, class Point {});
console.log(new Date(0), /re/g, new Error("boom").message);
```

```text
▶ -0 0 10n Symbol(id) null undefined NaN
▶ [ 1, <1 empty item>, 3 ] [ <3 empty items> ] [ undefined ]
▶ Map(1) { 'a' => 1 } Set(2) { 1, 2 }
▶ [Function: named] [Function (anonymous)] [class Point]
▶ 1970-01-01T00:00:00.000Z /re/g boom
```

- `-0` показується як `-0`, хоча `String(-0) === "0"`.
- Дірки в масиві — `<1 empty item>`, і це не те саме, що `undefined`.
- Дати — в ISO-форматі UTC.

Глибина вкладення за замовчуванням — 2: глибші рівні згортаються в `[Object]` чи `[Array]`. Циклічні посилання позначаються `<ref *1>` і `[Circular *1]`.

```js
console.log({ a: { b: { c: { d: 1 } } } });
const node = { name: "root" };
node.self = node;
console.log(node);
```

```text
▶ { a: { b: { c: [Object] } } }
▶ <ref *1> { name: 'root', self: [Circular *1] }
```

## 6. console.dir

`console.dir(obj, options)` друкує **один** об'єкт через інспектор, ігнорує форматування рядків і приймає налаштування `util.inspect`. Найчастіше — щоб показати все дерево:

```js
const deep = { a: { b: { c: { d: { e: 1 } } } } };
console.dir(deep, { depth: null });
console.dir("%s not a template");
```

```text
▶ {
▶   a: {
▶     b: { c: { d: { e: 1 } } }
▶   }
▶ }
▶ '%s not a template'
```

У браузері `console.log(element)` показує DOM-елемент як HTML-розмітку, а `console.dir(element)` — як JavaScript-об'єкт з властивостями. Для звичайних об'єктів різниці майже немає.

## 7. Пастка: живі об'єкти в браузері

У DevTools `console.log(obj)` зберігає **посилання** на об'єкт. Згорнутий рядок показує знімок на момент виклику, але коли ви розгортаєте дерево, значення читаються **зараз**. Тому можна побачити у згорнутому рядку `{count: 1}`, а розгорнувши — `count: 5`. Біля такого об'єкта DevTools ставить іконку «i»: «значення обчислено щойно».

Як отримати знімок:

```js
const state = { count: 1, items: [1] };
console.log(JSON.parse(JSON.stringify(state)));
console.log(structuredClone(state));
console.log(JSON.stringify(state));
state.count = 5;
state.items.push(2);
console.log(state);
```

```text
▶ { count: 1, items: [ 1 ] }
▶ { count: 1, items: [ 1 ] }
▶ {"count":1,"items":[1]}
▶ { count: 5, items: [ 1, 2 ] }
```

У Node такої пастки немає: текст будується одразу під час виклику.

## 8. console.table

Друкує масив або об'єкт таблицею. Рядки — ключі (індекси), стовпці — властивості елементів. Другий аргумент обмежує стовпці.

```js
console.table([{ name: "Ann", age: 30 }, { name: "Bob" }]);
console.table({ x: { v: 1 }, y: { v: 2 } });
console.table([{ a: 1, b: 2, c: 3 }], ["a", "c"]);
```

```text
▶ ┌─────────┬───────┬─────┐
▶ │ (index) │ name  │ age │
▶ ├─────────┼───────┼─────┤
▶ │ 0       │ 'Ann' │ 30  │
▶ │ 1       │ 'Bob' │     │
▶ └─────────┴───────┴─────┘
▶ ┌─────────┬───┐
▶ │ (index) │ v │
▶ ├─────────┼───┤
▶ │ x       │ 1 │
▶ │ y       │ 2 │
▶ └─────────┴───┘
▶ ┌─────────┬───┬───┐
▶ │ (index) │ a │ c │
▶ ├─────────┼───┼───┤
▶ │ 0       │ 1 │ 3 │
▶ └─────────┴───┴───┘
```

Масив примітивів дає стовпець `Values`; значення, що не є масивом чи об'єктом, друкується як `console.log`:

```js
console.table(["a", "b"]);
console.table(42);
console.table([[1, 2], [3]]);
```

```text
▶ ┌─────────┬────────┐
▶ │ (index) │ Values │
▶ ├─────────┼────────┤
▶ │ 0       │ 'a'    │
▶ │ 1       │ 'b'    │
▶ └─────────┴────────┘
▶ 42
▶ ┌─────────┬───┬───┐
▶ │ (index) │ 0 │ 1 │
▶ ├─────────┼───┼───┤
▶ │ 0       │ 1 │ 2 │
▶ │ 1       │ 3 │   │
▶ └─────────┴───┴───┘
```

## 9. Групи

`console.group(label)` друкує заголовок і збільшує відступ наступних рядків (у Node — на 2 пробіли); `console.groupEnd()` повертає відступ. Групи вкладаються. `groupCollapsed` у браузері створює згорнуту групу, у Node працює як `group`.

```js
console.group("request");
console.log("GET /users");
console.group("headers");
console.log("accept: json");
console.groupEnd();
console.log("200 OK");
console.groupEnd();
console.log("done");
```

```text
▶ request
▶   GET /users
▶   headers
▶     accept: json
▶   200 OK
▶ done
```

Відступ отримують усі методи, навіть `console.error`. Зайвий `groupEnd` нічого не ламає.

## 10. Лічильники: count і countReset

`console.count(label = "default")` друкує, скільки разів викликано його з цією міткою. `countReset(label)` обнуляє лічильник.

```js
for (const role of ["user", "admin", "user"]) console.count(role);
console.count();
console.count();
console.countReset();
console.count();
```

```text
▶ user: 1
▶ admin: 1
▶ user: 2
▶ default: 1
▶ default: 2
▶ default: 1
```

Типове застосування — дізнатися, скільки разів виконується функція або гілка коду, не заводячи змінну.

## 11. Таймери: time, timeLog, timeEnd

`console.time(label)` запускає таймер, `console.timeLog(label, ...data)` друкує поточний час без зупинки, `console.timeEnd(label)` друкує час і видаляє таймер. Вивід має вигляд `label: 1.234ms` (у Node для великих значень — `1.5s` чи `2:05.123 (m:ss.mmm)`).

```js
console.time("load");
await loadData();
console.timeLog("load", "data loaded");
render();
console.timeEnd("load");
```

Для точних вимірів краще `performance.now()`: його можна зберегти, обробити й порівняти, а `console.time` лише друкує. Як правильно вимірювати швидкодію — у [01-measuring-and-profiling.md](../../performance/01-measuring-and-profiling.md).

## 12. assert і trace

`console.assert(condition, ...data)` друкує повідомлення в stderr **лише** якщо умова хибна. Виняток не кидається, програма продовжує роботу.

```js
const age = -1;
console.assert(age >= 0, "age must be non-negative, got %d", age);
console.assert(age < 0, "this is not printed");
console.assert(0);
console.log("still running");
```

```text
▶ Assertion failed: age must be non-negative, got -1
▶ Assertion failed
▶ still running
```

`console.trace(...data)` друкує `Trace: …` і стек викликів у stderr — щоб дізнатися, **хто** викликав функцію:

```text
Trace: who calls me?
    at save (file:///app/store.mjs:3:11)
    at submit (file:///app/form.mjs:12:3)
```

## 13. Решта методів

| Метод | Що робить |
|---|---|
| `console.clear()` | очищує консоль (у терміналі Node — якщо stdout є TTY) |
| `console.dirxml(...data)` | у браузері — DOM як дерево розмітки; у Node — як `log` |
| `console.profile()`, `profileEnd()` | запис CPU-профілю в DevTools (у Node — для інспектора) |
| `console.timeStamp(label)` | мітка на шкалі Performance у DevTools |

## 14. Консоль у робочому коді

- `console.log` синхронний у Node, коли stdout — файл або термінал, і може бути асинхронним для каналів (pipe). Тисячі викликів у гарячому циклі сповільнюють програму в рази.
- Для серверних застосунків використовують логери з рівнями і структурованим виводом (JSON): `pino`, `winston`. Вони пишуть одне повідомлення на рядок, додають час і контекст.
- У браузерному продакшн-коді `console.log` прибирають інструментами збирання (наприклад, `drop_console` у terser), а `console.error` часто лишають.
- Не друкуйте секрети: паролі, токени, персональні дані потрапляють у логи, які читають інші люди й системи.

## Кілька способів зрозуміти

- **Як друк.** `console` — це `printf` для JavaScript: шаблон з `%s`, `%d` і аргументи.
- **Як канали.** stdout — для результату програми, stderr — для діагностики. `log`/`info`/`debug` — перший, `warn`/`error`/`assert`/`trace` — другий.
- **Як знімок і як посилання.** Node перетворює значення на текст одразу — це знімок. DevTools зберігає посилання — розгорнуте дерево показує поточний стан.
- **Як інструменти.** `table` — для масивів записів, `group` — для вкладених процесів, `count` — для частоти, `time` — для тривалості, `assert` — для інваріантів, `trace` — для походження виклику.

## Типові помилки

| Помилка | Правильно |
|---|---|
| Думати, що `console.log` повертає значення | повертає `undefined` |
| `console.log("a" + obj)` | `console.log("a", obj)` — інакше `[object Object]` |
| Довіряти розгорнутому дереву в DevTools | друкувати знімок: `structuredClone`, `JSON.stringify` |
| Чекати, що `console.assert` зупинить програму | лише друкує; для зупинки — `throw` або `node:assert` |
| Шукати вкладені поля в `{ a: [Object] }` | `console.dir(obj, { depth: null })` |
| `%d` для округлення | `%d` у Node зберігає дробову частину; ціле — `%i` |
| Залишати `console.log` у гарячому циклі | вивід повільний; збирати дані й друкувати раз |
| Писати діагностику в stdout | `console.error` / `console.warn` — у stderr |

## Шпаргалка

```js
console.log("text", value);
console.error("problem", err);
console.log("%s has %i items (%O)", name, n, obj);
console.dir(obj, { depth: null });
console.table(rows, ["id", "name"]);
console.group("label"); console.groupEnd();
console.count("hits"); console.countReset("hits");
console.time("t"); console.timeLog("t"); console.timeEnd("t");
console.assert(cond, "message");
console.trace("where");
```

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що виведе код?

```js
const x = console.log("hi");
console.log(x);
```

**2.** Що виведе код?

```js
console.log("a", 1, "1", true, null);
```

**3.** Що виведе код?

```js
console.log(["1", 2], { a: "1" });
```

**4.** Що виведе код?

```js
console.log("%s + %s = %d", 2, 3, 2 + 3);
```

**5.** Що виведе код?

```js
console.log("%i, %d, %f", 7.9, 7.9, "7.9kg");
```

**6.** Що виведе код?

```js
console.log("%j", { a: [1, 2], b: undefined });
```

**7.** Що виведе код?

```js
console.log("50%% of %s", "budget");
```

**8.** Що виведе код?

```js
console.log("%s and %s", "tea");
```

**9.** Що виведе код?

```js
console.log("x", "%s", "y");
```

**10.** Що виведе код?

```js
console.count();
console.count("a");
console.count();
console.count("a");
```

**11.** Що виведе код?

```js
console.group("A");
console.log(1);
console.group("B");
console.log(2);
console.groupEnd();
console.log(3);
console.groupEnd();
console.log(4);
```

**12.** Що виведе код?

```js
console.assert(1 + 1 === 2, "math works");
console.assert(1 + 1 === 3, "math is broken");
console.log("after");
```

**13.** Що виведе код?

```js
console.table(["x", "y", "z"]);
```

### Рівень 2. Деталі й поведінка

**14.** Що виведе код?

```js
[10, 20].forEach(console.log);
```

**15.** Що виведе код?

```js
console.log({ a: { b: { c: { d: {} } } } });
```

**16.** Що виведе код?

```js
console.dir({ a: { b: { c: { d: {} } } } }, { depth: null });
```

**17.** Що виведе код?

```js
console.dir({ a: { b: { c: 1 } } }, { depth: 0 });
```

**18.** Що виведе код?

```js
console.log([1, , 3], [undefined, null]);
```

**19.** Що виведе код?

```js
console.log(-0, String(-0), `${-0}`, [-0]);
```

**20.** Що виведе код?

```js
console.log(new Set(["a", "a", "b"]), new Map([[1, { x: 1 }]]));
```

**21.** Що виведе код?

```js
const a = { id: 1 };
a.me = a;
console.log(a);
```

**22.** Що виведе код?

```js
console.log("%j", (() => { const o = {}; o.o = o; return o; })());
```

**23.** Що виведе код?

```js
const obj = { toString() { return "custom"; } };
console.log("" + obj, `${obj}`, obj);
```

**24.** Що виведе код?

```js
console.table([{ id: 1, tag: "a" }, { id: 2, extra: true }]);
```

**25.** Що виведе код?

```js
console.table([{ a: 1, b: 2, c: 3 }, { a: 4, b: 5, c: 6 }], ["c"]);
```

**26.** Що виведе код?

```js
console.table({ ann: 30, bob: 25 });
```

**27.** Що виведе код?

```js
console.table("plain");
console.table(null);
```

### Рівень 3. Нюанси та пастки

**28.** Що виведе код?

```js
console.group("outer");
console.error("problem");
console.groupEnd();
console.groupEnd();
console.groupEnd();
console.log("top");
```

**29.** Що виведе код?

```js
for (let i = 0; i < 3; i++) console.count(i % 2 ? "odd" : "even");
console.countReset("even");
console.count("even");
console.count("odd");
```

**30.** Що виведе код?

```js
console.count(1);
console.count("1");
```

**31.** Що виведе код?

```js
console.assert(0, "zero");
console.assert("", "empty string");
console.assert([], "empty array");
console.assert(null);
```

**32.** Що виведе код?

```js
console.assert(false, "%s=%d", "n", 5, "extra");
```

**33.** Що виведе код?

```js
const state = { n: 1 };
const snap = JSON.stringify(state);
state.n = 2;
console.log(snap, state);
```

**34.** Що виведе код?

```js
const list = [1, 2];
const copy = structuredClone(list);
list.push(3);
console.log(copy, list);
```

**35.** Що виведе код?

```js
console.log("%d %d %d %d", "", null, true, "0x10");
```

**36.** Що виведе код?

```js
console.log("%i %i %i", "12px", -3.7, "abc");
```

**37.** Що виведе код?

```js
console.log([console.log("inner")]);
```

**38.** Що виведе код?

```js
const { log } = console;
log.call(null, "still works", typeof log.bind);
```

**39.** Що виведе код?

```js
console.log("%s", 10n, "%s", Symbol("k"));
```

### Рівень 4. Практика

**40.** Напишіть функцію `logOnce(key, ...args)`, яка друкує повідомлення лише першого разу для кожного `key`. Перевірте на трьох викликах з ключами `"a"`, `"a"`, `"b"`.

**41.** Що виведе код?

```js
const rows = [
  { name: "cpu", value: 0.75 },
  { name: "mem", value: 0.5 },
];
console.table(rows.map((r) => ({ ...r, value: `${r.value * 100}%` })));
```

**42.** Що виведе код?

```js
function fib(n) {
  console.count("fib");
  return n < 2 ? n : fib(n - 1) + fib(n - 2);
}
fib(4);
```

**43.** Що виведе код?

```js
function walk(node) {
  console.group(node.name);
  for (const child of node.children ?? []) walk(child);
  console.groupEnd();
}
walk({ name: "root", children: [{ name: "a", children: [{ name: "a1" }] }, { name: "b" }] });
```

**44.** Напишіть `tagged(level)`, що повертає функцію-логер з префіксом `[LEVEL]` у верхньому регістрі: для `"info"` — через `console.log`, для `"error"` — через `console.error`. Виведіть по одному повідомленню.

**45.** Що виведе код?

```js
const users = [{ id: 1 }, { id: 2 }];
console.log("users: " + users);
console.log("users:", users);
console.log("users: %j", users);
```

**46.** Що виведе код?

```js
const counts = {};
const hit = (k) => (counts[k] = (counts[k] ?? 0) + 1);
["a", "b", "a"].forEach((k) => hit(k));
console.table(counts);
```

**47.** Що виведе код?

```js
const check = (v) => console.assert(Number.isInteger(v), `not an integer: ${v}`);
[1, 2.5, "3", 4].forEach(check);
```

**48.** Що виведе код?

```js
console.log(JSON.stringify({ a: 1, b: [1, 2] }, null, 2));
```

**49.** Чому в DevTools браузера після `console.log(obj)` і зміни `obj.x = 2` розгорнутий об'єкт може показувати `x: 2`, хоча виклик був до зміни? Як надрукувати значення на момент виклику?

**50.** Чим `console.warn` відрізняється від `console.log` у Node.js і чому це важливо при запуску `node app.js > out.txt`?

### Відповіді

1. Результат:

   ```text
   ▶ hi
   ▶ undefined
   ```

2. `▶ a 1 1 true null`

3. `▶ [ '1', 2 ] { a: '1' }`

4. `▶ 2 + 3 = 5`

5. `▶ 7, 7.9, 7.9`

6. `▶ {"a":[1,2]}`

7. `▶ 50% of budget`

8. `▶ tea and %s`

9. `▶ x %s y`

10. Результат:

   ```text
   ▶ default: 1
   ▶ a: 1
   ▶ default: 2
   ▶ a: 2
   ```

11. Результат:

   ```text
   ▶ A
   ▶   1
   ▶   B
   ▶     2
   ▶   3
   ▶ 4
   ```

12. Результат:

   ```text
   ▶ Assertion failed: math is broken
   ▶ after
   ```

13. Результат:

   ```text
   ▶ ┌─────────┬────────┐
   ▶ │ (index) │ Values │
   ▶ ├─────────┼────────┤
   ▶ │ 0       │ 'x'    │
   ▶ │ 1       │ 'y'    │
   ▶ │ 2       │ 'z'    │
   ▶ └─────────┴────────┘
   ```

14. Результат:

   ```text
   ▶ 10 0 [ 10, 20 ]
   ▶ 20 1 [ 10, 20 ]
   ```

15. `▶ { a: { b: { c: [Object] } } }`

16. Результат:

   ```text
   ▶ {
   ▶   a: { b: { c: { d: {} } } }
   ▶ }
   ```

17. `▶ { a: [Object] }`

18. `▶ [ 1, <1 empty item>, 3 ] [ undefined, null ]`

19. `▶ -0 0 0 [ -0 ]`

20. `▶ Set(2) { 'a', 'b' } Map(1) { 1 => { x: 1 } }`

21. `▶ <ref *1> { id: 1, me: [Circular *1] }`

22. `▶ [Circular]`

23. `▶ custom custom { toString: [Function: toString] }`

24. Результат:

   ```text
   ▶ ┌─────────┬────┬─────┬───────┐
   ▶ │ (index) │ id │ tag │ extra │
   ▶ ├─────────┼────┼─────┼───────┤
   ▶ │ 0       │ 1  │ 'a' │       │
   ▶ │ 1       │ 2  │     │ true  │
   ▶ └─────────┴────┴─────┴───────┘
   ```

25. Результат:

   ```text
   ▶ ┌─────────┬───┐
   ▶ │ (index) │ c │
   ▶ ├─────────┼───┤
   ▶ │ 0       │ 3 │
   ▶ │ 1       │ 6 │
   ▶ └─────────┴───┘
   ```

26. Результат:

   ```text
   ▶ ┌─────────┬────────┐
   ▶ │ (index) │ Values │
   ▶ ├─────────┼────────┤
   ▶ │ ann     │ 30     │
   ▶ │ bob     │ 25     │
   ▶ └─────────┴────────┘
   ```

27. Результат:

   ```text
   ▶ plain
   ▶ null
   ```

28. Результат:

   ```text
   ▶ outer
   ▶   problem
   ▶ top
   ```

29. Результат:

   ```text
   ▶ even: 1
   ▶ odd: 1
   ▶ even: 2
   ▶ even: 1
   ▶ odd: 2
   ```

30. Результат:

   ```text
   ▶ 1: 1
   ▶ 1: 2
   ```

31. Результат:

   ```text
   ▶ Assertion failed: zero
   ▶ Assertion failed: empty string
   ▶ Assertion failed
   ```

32. `▶ Assertion failed: n=5 extra`

33. `▶ {"n":1} { n: 2 }`

34. `▶ [ 1, 2 ] [ 1, 2, 3 ]`

35. `▶ 0 0 1 16`

36. `▶ 12 -3 NaN`

37. Результат:

   ```text
   ▶ inner
   ▶ [ undefined ]
   ```

38. `▶ still works function`

39. `▶ 10n %s Symbol(k)`

40. Один з розв'язків:

   ```js
   const seen = new Set();
   const logOnce = (key, ...args) => {
     if (seen.has(key)) return;
     seen.add(key);
     console.log(...args);
   };
   logOnce("a", "first a");
   logOnce("a", "second a");
   logOnce("b", "first b");
   ```

   Перевірка:

   ```text
   ▶ first a
   ▶ first b
   ```

41. Результат:

   ```text
   ▶ ┌─────────┬───────┬───────┐
   ▶ │ (index) │ name  │ value │
   ▶ ├─────────┼───────┼───────┤
   ▶ │ 0       │ 'cpu' │ '75%' │
   ▶ │ 1       │ 'mem' │ '50%' │
   ▶ └─────────┴───────┴───────┘
   ```

42. Результат:

   ```text
   ▶ fib: 1
   ▶ fib: 2
   ▶ fib: 3
   ▶ fib: 4
   ▶ fib: 5
   ▶ fib: 6
   ▶ fib: 7
   ▶ fib: 8
   ▶ fib: 9
   ```

43. Результат:

   ```text
   ▶ root
   ▶   a
   ▶     a1
   ▶   b
   ```

44. Один з розв'язків:

   ```js
   const tagged = (level) => (...args) => (level === "error" ? console.error : console.log)(`[${level.toUpperCase()}]`, ...args);
   tagged("info")("server started on", 3000);
   tagged("error")("disk full", { free: 0 });
   ```

   Перевірка:

   ```text
   ▶ [INFO] server started on 3000
   ▶ [ERROR] disk full { free: 0 }
   ```

45. Результат:

   ```text
   ▶ users: [object Object],[object Object]
   ▶ users: [ { id: 1 }, { id: 2 } ]
   ▶ users: [{"id":1},{"id":2}]
   ```

46. Результат:

   ```text
   ▶ ┌─────────┬────────┐
   ▶ │ (index) │ Values │
   ▶ ├─────────┼────────┤
   ▶ │ a       │ 2      │
   ▶ │ b       │ 1      │
   ▶ └─────────┴────────┘
   ```

47. Результат:

   ```text
   ▶ Assertion failed: not an integer: 2.5
   ▶ Assertion failed: not an integer: 3
   ```

48. Результат:

   ```text
   ▶ {
   ▶   "a": 1,
   ▶   "b": [
   ▶     1,
   ▶     2
   ▶   ]
   ▶ }
   ```

49. DevTools зберігає посилання на об'єкт і читає властивості в момент розгортання дерева. Для знімка друкують копію: `structuredClone(obj)`, `JSON.parse(JSON.stringify(obj))` або рядок `JSON.stringify(obj)`.

50. `console.warn` (як і `console.error`) пише в stderr, а `console.log` — у stdout. `> out.txt` перенаправляє лише stdout, тому попередження й помилки лишаються в терміналі і не змішуються з результатом програми.
