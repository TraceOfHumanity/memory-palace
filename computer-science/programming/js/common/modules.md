# Модулі

Один файл на десять тисяч рядків ще працює, але жити в ньому не можна: імена стикаються, усе залежить від усього, а щоб узяти одну функцію, треба забрати решту. Модуль — файл із власними стінами й дверима: усе всередині приватне, крім того, що ви самі винесли на поріг. JavaScript прожив без цього двадцять років, тому систем дві. Зрозумівши, **коли** кожна завантажує код і **що** саме передає, ви перестанете боятися `Cannot access before initialization` та `require is not defined`.

Пов'язані нотатки: [[02 Області видимості]], [замикання](closures.md), [модулі й типи в TypeScript](../typescript/modules-and-declaration-files.md), [помилки](errors.md), [асинхронність](asynchronous/asynchronous.md), [[06 Як проєктувати функції]].

---

## 1. Що дає модуль

1. **Власна область.** `const` на верхньому рівні не потрапляє у глобальні змінні.
2. **Явні зв'язки.** Угорі файла видно, від чого він залежить.
3. **Одне виконання.** Скільки б разів модуль не імпортували, код пройде раз.
4. **Суворий режим** завжди, `this` на верхньому рівні — `undefined`.

`price.mjs`

```js
const tax = 0.2;
export const withTax = (sum) => sum * (1 + tax);
```

`main.mjs`

```js
import { withTax } from "./price.mjs";
console.log(withTax(100), typeof tax, this);
```

```text
120 undefined undefined
```

До модулів те саме робили функцією, яку одразу викликали: [замикання](closures.md) ховало змінні.

## 2. Синтаксис

| Винести | Узяти |
|---|---|
| `export const a = 1;` | `import { a } from "./m.js";` |
| `export { a, b as c };` | `import { c as d } from "./m.js";` |
| `export default f;` | `import anyName from "./m.js";` |
| | `import * as m from "./m.js";` |
| | `import "./setup.js";` — лише виконати |
| `export { a } from "./x.js";` | передати далі, не беручи собі |
| `export * from "./x.js";` | усе, крім `default` |

`default` — звичайний експорт з іменем `default` і коротким записом. `import f, { a } from "./m.js"` бере обидва.

Дужки в `import { a }` — **не** деструктуризація: замовчувань і вкладеності там немає.

`math.mjs`

```js
export const add = (a, b) => a + b;
export default function multiply(a, b) { return a * b; }
```

`index.mjs`

```js
export * from "./math.mjs";
export { default as multiply } from "./math.mjs";
```

`main.mjs`

```js
import * as all from "./index.mjs";
import times, { add as plus } from "./math.mjs";
console.log(Object.keys(all), plus(2, 3), times(2, 3));
console.log(Object.getPrototypeOf(all), Object.isExtensible(all));
```

```text
[ 'add', 'multiply' ] 5 6
null false
```

Простір імен `* as` — особливий об'єкт: без прототипу, змінити його не можна.

**`default` чи іменований?** Іменований: редактор сам підставить імпорт, перейменування видно, пошук знаходить усе. `default` узяв би кожен під своїм іменем. Його лишають там, де просить каркас.

## 3. Живе посилання, а не копія

Імпорт — це **вікно** на змінну іншого модуля.

`counter.mjs`

```js
export let count = 0;
export const inc = () => { count++; };
```

`main.mjs`

```js
import { count, inc } from "./counter.mjs";
inc();
inc();
console.log(count);
try {
  count = 10;
} catch (e) {
  console.log(e.name, e.message);
}
```

```text
2
TypeError Assignment to constant variable.
```

Значення оновлюється саме. Змінити його може лише власник: імпорт завжди лише для читання. Вміст об'єкта, втім, змінити можна: захищено змінну, а не те, на що вона вказує.

`export default count` копіює **значення** в мить експорту, бо це вираз. Живим лишається `export { count as default }`.

## 4. Три кроки завантаження

1. **Знайти й розібрати.** Рушій читає файл, бачить `import`, завантажує ті файли, і так далі. Тіло ще не виконувалося.
2. **Зв'язати.** Кожен імпорт з'єднують з експортом. Немає такого — помилка **до** першого рядка коду.
3. **Виконати.** Спершу залежності, потім той, хто імпортує. Кожен один раз.

`a.mjs`

```js
console.log("a");
import "./b.mjs";
console.log("a again");
```

`b.mjs`

```js
import "./c.mjs";
console.log("b");
```

`c.mjs`

```js
console.log("c");
```

```text
c
b
a
a again
```

`import` піднято: байдуже, на якому рядку він стоїть. Тому задати змінну оточення **перед** `import` у тому самому файлі не вийде: імпортований код виконається раніше. Налаштування виносять в окремий модуль і імпортують першим.

`lib.mjs`

```js
export const right = 1;
```

`main.mjs`

```js
console.log("never printed");
import { wrong } from "./lib.mjs";
```

```text
SyntaxError: The requested module './lib.mjs' does not provide an export named 'wrong'
```

Саме через цю **сталість** `import` не можна поставити в `if` чи зібрати шлях зі змінної. Зате редактори й збирачі знають усі зв'язки, не запускаючи програми.

## 5. Один екземпляр

Модуль зберігають за його повною адресою. Другий імпорт отримує готовий.

`db.mjs`

```js
console.log("connecting");
export const db = { queries: 0 };
```

`users.mjs`

```js
import { db } from "./db.mjs";
db.queries++;
```

`main.mjs`

```js
import "./users.mjs";
import { db } from "./db.mjs";
import { db as other } from "./db.mjs?copy";
console.log(db.queries, other.queries, db === other);
```

```text
connecting
connecting
1 0 false
```

Тому об'єкт у модулі — природний одинак на всю програму. Але «один» — на **адресу**: параметр `?copy`, друга версія пакета чи інший воркер дадуть новий екземпляр. Стан модуля в тестах теж спільний, і це часта причина залежності одного тесту від іншого.

## 6. Циклічні імпорти

`a` бере з `b`, а `b` — з `a`. Рушій не зациклиться: побачить, що `a` вже в дорозі, і виконає `b` першим. Питання в тому, чи встигло існувати те, що `b` хоче.

`user.mjs`

```js
import { describeOrder } from "./order.mjs";
export function nameOf(user) { return user.name.toUpperCase(); }
console.log(describeOrder({ id: 1, user: { name: "Ann" } }));
```

`order.mjs`

```js
import { nameOf } from "./user.mjs";
export const describeOrder = (o) => `#${o.id} for ${nameOf(o.user)}`;
```

```text
#1 for ANN
```

Працює: `nameOf` кличуть **пізніше**, та ще й функція піднята. Проблема виникає, коли чуже потрібне **одразу**:

`animal.mjs`

```js
import { registry } from "./registry.mjs";
export class Animal {}
console.log(Object.keys(registry));
```

`registry.mjs`

```js
import { Animal } from "./animal.mjs";
class Dog extends Animal {}
export const registry = { Dog };
```

```text
$ node animal.mjs
ReferenceError: Cannot access 'Animal' before initialization
$ node registry.mjs
ReferenceError: Cannot access 'registry' before initialization
```

Якщо почати з `animal`, `registry` виконується раніше, а класу ще немає. Якщо почати з `registry`, порядок інший, і впаде вже `animal`. Програма може роками працювати й зламатися від перестановки рядків.

**Лікування**, від кращого:

1. винести спільне у третій модуль, від якого залежать обидва;
2. передати залежність параметром;
3. використовувати чуже лише всередині функцій;
4. `import()` у мить потреби.

Коло означає, що це насправді один модуль, розрізаний не там.

## 7. `import()`: коли потрібно, а не наперед

Виглядає як функція, повертає проміс із простором імен. Шлях може бути будь-яким виразом.

`heavy.mjs`

```js
console.log("heavy loaded");
export const draw = (x) => `chart of ${x}`;
export default "main thing";
```

`main.mjs`

```js
console.log("start");
const { draw, default: main } = await import("./heavy.mjs");
console.log(draw([1, 2]), "|", main);
const again = await import("./heavy.mjs");
console.log(again.draw === draw);
const missing = await import("./nope.mjs").catch((e) => e.code);
console.log(missing);
```

```text
start
heavy loaded
chart of 1,2 | main thing
true
ERR_MODULE_NOT_FOUND
```

Навіщо:

- **не вантажити зайвого:** редактор відкривають не всі, код для нього приїде за кліком;
- **умова:** один модуль для браузера, інший для Node;
- **необов'язкова залежність:** немає пакета — працюємо без нього;
- **взяти ESM з CommonJS.**

Не підставляйте в `import()` текст від користувача: це запуск довільного файла. Беріть зі списку дозволених.

## 8. `await` на верхньому рівні

У ESM можна чекати прямо в модулі. Усі, хто його імпортує, зачекають теж.

`config.mjs`

```js
console.log("config start");
await new Promise((r) => setTimeout(r, 20));
export const config = { lang: "uk" };
console.log("config end");
```

`other.mjs`

```js
console.log("other runs meanwhile");
```

`main.mjs`

```js
import { config } from "./config.mjs";
import "./other.mjs";
console.log("main", config.lang);
```

```text
config start
other runs meanwhile
config end
main uk
```

Сусіди не чекають один одного, а батько чекає обох. Зручно для запуску: прочитати налаштування, під'єднати базу. Небезпечно в бібліотеці: ваша секунда затримає старт усієї чужої програми. Помилка в такому `await` зупинить усіх, хто імпортує.

## 9. CommonJS

Старша система Node, і в мільйонах пакетів вона досі.

`counter.cjs`

```js
let count = 0;
const inc = () => { count++; };
module.exports = { count, inc, current: () => count };
```

`main.cjs`

```js
const { count, inc, current } = require("./counter.cjs");
inc();
console.log(count, current());
const again = require("./counter.cjs");
console.log(again.inc === inc, Object.keys(require.cache).length);
```

```text
0 1
true 2
```

`require` — звичайна функція: виконує файл **негайно** і віддає `module.exports`. Це **копія посилання на об'єкт**, а не живе вікно. Тому `count` лишився нулем.

Node загортає файл у функцію, і саме звідти беруться «глобальні» імена:

`main.cjs`

```js
console.log(arguments.length, typeof module, typeof exports, require("node:path").basename(__filename));
console.log(this === module.exports, exports === module.exports);
```

```text
5 object object main.cjs
true true
```

Тобто `(function (exports, require, module, __filename, __dirname) { … })`. Звідси класична пастка: `exports` — лише змінна, що спершу вказує на той самий об'єкт.

`wrong.cjs`

```js
exports = { a: 1 };
```

`right.cjs`

```js
exports.a = 1;
```

`main.cjs`

```js
console.log(require("./wrong.cjs"), require("./right.cjs"));
```

```text
{} { a: 1 }
```

**Цикли в CommonJS** не падають, а віддають **недороблений** об'єкт, що підступніше:

`a.cjs`

```js
exports.early = 1;
const b = require("./b.cjs");
exports.late = 2;
console.log("b saw", b.seen);
```

`b.cjs`

```js
const a = require("./a.cjs");
exports.seen = { ...a };
```

```text
b saw { early: 1 }
```

## 10. Дві системи поруч

| | ES-модулі | CommonJS |
|---|---|---|
| Запис | `import`, `export` | `require`, `module.exports` |
| Коли відомі зв'язки | до виконання | під час |
| Що отримує імпортер | живе вікно | значення |
| Завантаження | асинхронне | синхронне |
| `await` угорі | так | ні |
| Режим | завжди суворий | як напишете |
| Шлях | з розширенням | розширення й `index.js` добудує |
| `__dirname` | `import.meta.dirname` | є |
| Браузер | так | лише через збирач |

**Хто є хто** вирішує Node: `.mjs` — ESM, `.cjs` — CommonJS, `.js` — за полем `"type"` у найближчому `package.json`. Немає поля — CommonJS, але якщо у файлі є `import` чи `export`, сучасний Node зрозуміє його як ESM.

**З ESM взяти CommonJS** можна завжди: `module.exports` стає `default`. Іменовані експорти Node **вгадує**, проглядаючи текст.

`lib.cjs`

```js
exports.a = 1;
exports.b = 2;
```

`literal.cjs`

```js
module.exports = { x: 1, y: 2 };
```

`main.mjs`

```js
import lib, { a } from "./lib.cjs";
import * as literal from "./literal.cjs";
console.log(lib, a);
console.log(literal.default, literal.x);
```

```text
{ a: 1, b: 2 } 1
{ x: 1, y: 2 } undefined
```

Записи `exports.a = …` і `module.exports = { a, b }` Node розпізнає, а літерал зі значеннями — ні. `import { x } from "./literal.cjs"` впав би ще до запуску. Не вгадалося — беріть `default` і розкладайте самі.

**З CommonJS взяти ESM** довго можна було лише через `import()`. Тепер Node вміє і `require`, якщо в модулі та його залежностях немає `await` на верхньому рівні:

`lib.mjs`

```js
export const a = 1;
export default "main";
```

`slow.mjs`

```js
await null;
export const b = 2;
```

`main.cjs`

```js
const lib = require("./lib.mjs");
console.log(lib.a, lib.default);
try {
  require("./slow.mjs");
} catch (e) {
  console.log(e.code);
}
import("./slow.mjs").then((m) => console.log(m.b));
```

```text
1 main
ERR_REQUIRE_ASYNC_MODULE
2
```

Нове пишіть на ESM. Старе переводьте від листя до кореня.

## 11. Як знаходять файл

| Рядок у `import` | Що це |
|---|---|
| `"./a.js"`, `"../b.js"` | відносно **цього файла**, не поточної папки |
| `"react"`, `"lodash/map.js"` | пакет: шукати `node_modules` тут і вище |
| `"node:fs"` | вбудований; префікс не дасть підмінити пакетом |
| `"#db"` | внутрішній псевдонім із поля `imports` |
| `"https://…"` | лише браузер |

В ESM `"./utils"` без розширення не працює: Node, як і браузер, не вгадує.

### `package.json` вирішує, що видно

`node_modules/shop/package.json`

```json
{
  "name": "shop",
  "type": "module",
  "exports": {
    ".": { "import": "./index.js", "require": "./index.cjs" },
    "./cart": "./src/cart.js"
  }
}
```

`node_modules/shop/index.js`

```js
export const kind = "esm";
```

`node_modules/shop/index.cjs`

```js
exports.kind = "cjs";
```

`node_modules/shop/src/cart.js`

```js
export const cart = [];
```

`package.json`

```json
{ "type": "module", "imports": { "#config": "./src/config.js" } }
```

`src/config.js`

```js
export const mode = "dev";
```

`main.js`

```js
import { createRequire } from "node:module";
import { kind } from "shop";
import { cart } from "shop/cart";
import { mode } from "#config";
const require = createRequire(import.meta.url);
console.log(kind, require("shop").kind, cart, mode);
await import("shop/src/cart.js").catch((e) => console.log(e.code));
```

```text
esm cjs [] dev
ERR_PACKAGE_PATH_NOT_EXPORTED
```

- `exports` — **єдині двері** пакета. Файл існує, але не вказаний — ззовні його немає. Можна міняти нутрощі, не ламаючи людей.
- Умови (`import`, `require`, `types`, `browser`, `default`) читають **згори вниз**, береться перша придатна. `types` ставлять першою, `default` останньою.
- Старе поле `main` — лише запасне, коли `exports` немає.
- Подвійна небезпека: пакет, завантажений і як ESM, і як CommonJS, існує у двох примірниках. Стан і класи в них різні, `instanceof` бреше.

## 12. `import.meta` і не лише код

`data.json`

```js
{ "name": "Ann" }
```

`main.mjs`

```js
import data from "./data.json" with { type: "json" };
import { readFile } from "node:fs/promises";
console.log(import.meta.url, import.meta.dirname, import.meta.filename);
console.log(import.meta.resolve("./x.js"), import.meta.main);
console.log(data.name, (await readFile(new URL("./data.json", import.meta.url), "utf8")).length);
```

```text
file:///app/main.mjs /app /app/main.mjs
file:///app/x.js true
Ann 18
```

- Файл поруч із модулем шукайте через `import.meta.url`: `"./data.json"` у `readFile` рахується від папки **запуску**, а не від файла.
- `with { type: "json" }` обов'язкове: воно забороняє виконати як код те, що мало бути даними.
- `import.meta.main` каже, чи файл запустили напряму. У старішому Node порівнювали шлях із `process.argv[1]`.

## 13. Модулі в браузері

```html
<script type="importmap">
  { "imports": { "app/": "/js/", "date": "/vendor/date.js" } }
</script>
<link rel="modulepreload" href="/js/main.js">
<script type="module" src="/js/main.js"></script>
```

- `type="module"` не блокує сторінку і виконується після розбору HTML, як `defer`.
- Адреси повні або відносні. Голе ім'я `"date"` працює лише з **картою імпортів**.
- Сервер мусить віддавати правильний тип (`text/javascript`), для чужого домену потрібен CORS. З `file://` модулі не вантажаться.
- Кожен рівень вкладеності — ще один похід на сервер: браузер дізнається про залежність, лише прочитавши файл. Звідси `modulepreload` і збирачі.

## 14. Що робить збирач

Vite, Rollup, esbuild, webpack беруть граф модулів і роблять кілька файлів для браузера.

1. Прочитати вхідний файл, знайти `import`, повторити для кожного.
2. Викинути невикористане.
3. Склеїти, стиснути, дати імена з хешем.
4. `import()` перетворити на окремі шматки.

Найпростіший збирач уміщається у сторінку. Він замінює імпорти на виклики власного `require`:

`a.js`

```js
import { b } from "./b.js";
export const a = b + 1;
console.log("a =", a);
```

`b.js`

```js
export const b = 41;
```

`bundle.mjs`

```js
import { readFileSync } from "node:fs";
import path from "node:path";
const modules = new Map();
const visit = (file) => {
  if (modules.has(file)) return;
  modules.set(file, "");
  const names = [];
  const code = readFileSync(file, "utf8")
    .replace(/import (\{.*?\}) from "(.*?)";/g, (_, what, from) => {
      const target = path.join(path.dirname(file), from);
      visit(target);
      return `const ${what} = load(${JSON.stringify(target)});`;
    })
    .replace(/export const (\w+)/g, (_, name) => (names.push(name), `const ${name}`));
  modules.set(file, `${code}\nObject.assign(exports, { ${names.join(", ")} });`);
};
visit("a.js");
const table = [...modules].map(([f, code]) => `${JSON.stringify(f)}: (exports, load) => {\n${code}\n}`).join(",\n");
const output = `const table = {${table}};
const cache = {};
const load = (id) => {
  if (!cache[id]) table[id]((cache[id] = {}), load);
  return cache[id];
};
load("a.js");`;
console.log(modules.size, "modules");
new Function(output)();
```

```text
2 modules
a = 42
```

Справжні розбирають код у дерево, а не виразами, зберігають живі зв'язки й роблять карти для налагодження. Але граф, таблиця, кеш і `load` — ті самі. Повний збирач із картою коду — у [[10 Збирач]].

**Викидання невикористаного** (tree shaking) можливе, бо зв'язки ESM відомі без запуску. Йому заважають:

- `module.exports` і обчислювані імена;
- **побічні дії** на верхньому рівні: збирач не має права викинути код, що щось робить. Пакет може пообіцяти `"sideEffects": false`;
- один великий об'єкт `export default { a, b, c }` замість трьох експортів;
- класи з десятками методів: їх беруть цілком.

**Бочка** — `index.js`, що передає далі сотню модулів. Імпорт зручний, але в розробці й тестах одна функція тягне всі сто файлів, а кола виникають самі собою. Для пакета бочка доречна, всередині програми — краще прямі шляхи.

## 15. Як ділити на модулі

- **Разом те, що змінюється разом.** Папка `orders` із логікою, запитами й перевіркою корисніша за папки `utils`, `helpers`, `types`.
- **Мало дверей.** Що менше експортів, то вільніше міняти нутрощі. Не експортуйте «про запас».
- **Залежності в один бік:** інтерфейс → правила → нічого. Правила не знають про базу й HTTP.
- **Імпорт не повинен діяти.** Модуль, що під час імпорту відкриває з'єднання чи запускає таймер, неможливо перевірити. Експортуйте функцію `connect()`, а викликайте в точці входу.
- **`utils.js`** — ознака, що назви не знайшлося. `format-date.js` кращий.

## Ключовий приклад: годинник, який треба підмінити в тесті

Модуль знижок питає поточну годину.

**Спосіб 1. Імпорт напряму.** `import { now } from "./clock.js"` всередині. Просто, але в тесті доводиться підміняти модуль засобами `vi.mock`.

**Спосіб 2. Параметр із замовчуванням.**

`clock.mjs`

```js
export const hour = () => new Date().getHours();
```

`discount.mjs`

```js
import { hour } from "./clock.mjs";
export const discount = (now = hour()) => (now < 9 ? 0.2 : 0);
```

`main.mjs`

```js
import { discount } from "./discount.mjs";
console.log(discount(8), discount(12), typeof discount());
```

```text
0.2 0 number
```

**Спосіб 3. Фабрика.** Зібрати залежності в одному місці, у точці входу:

`discount.mjs`

```js
export const createDiscount = ({ hour }) => () => (hour() < 9 ? 0.2 : 0);
```

`main.mjs`

```js
import { createDiscount } from "./discount.mjs";
const real = createDiscount({ hour: () => new Date().getHours() });
const morning = createDiscount({ hour: () => 7 });
console.log(morning(), typeof real());
```

```text
0.2 number
```

**Урок:** `import` — найсильніший зв'язок: його не змінити ззовні. Для чистих функцій це добре. Для часу, мережі й бази краще двері, крізь які можна подати інше.

## Кілька способів зрозуміти

- **Квартира.** Стіни, двері, дзвінок. Гості бачать передпокій. Меблі всередині можна міняти без дозволу сусідів.
- **Вікно й фотографія.** ESM дає вікно: видно, що там зараз. CommonJS дає фото, зроблене в мить `require`.
- **План і будівництво.** ESM спершу малює креслення всього будинку, а потім будує. CommonJS кладе цеглу й на ходу читає, що далі.
- **Граф.** Файли — вершини, імпорти — стрілки. Виконання — обхід углиб, коло — стрілка назад.

## Передбачте

`a.mjs`

```js
import { b } from "./b.mjs";
console.log("a", b);
export const a = 1;
```

`b.mjs`

```js
import { a } from "./a.mjs";
console.log("b");
export const b = 2;
setTimeout(() => console.log("later", a));
```

```text
b
a 2
later 1
```

*Міркування:* `b` виконується першим і чужої `a` одразу не чіпає. Коли спрацює таймер, `a` вже готова, а зв'язок живий.

## Типові помилки

| Помилка | Чому | Як правильно |
|---|---|---|
| `require is not defined` | файл — ESM | `import` або `createRequire` |
| `Cannot use import statement` | файл вважають скриптом чи CommonJS | `"type": "module"`, `.mjs`, `type="module"` |
| `ERR_MODULE_NOT_FOUND` на `"./a"` | немає розширення | `"./a.js"` |
| `does not provide an export named` | `default` замість іменованого чи навпаки | перевірити експорт |
| `Cannot access 'X' before initialization` | коло | третій модуль |
| `exports = …` | замінили лише змінну | `module.exports = …` |
| `readFile("./x")` шукає не там | від папки запуску | `new URL("./x", import.meta.url)` |
| `import` після `process.env.X = …` | імпорт піднято | окремий модуль налаштувань |
| Дія під час імпорту | не перевірити, не викинути | функція |

## Шпаргалка

| Треба | Запис |
|---|---|
| Іменовані | `export const a`, `import { a }` |
| Передати далі | `export { a } from "./x.js"` |
| За потреби | `await import("./x.js")` |
| Папка файла | `import.meta.dirname` |
| JSON | `import d from "./d.json" with { type: "json" }` |
| `require` в ESM | `createRequire(import.meta.url)` |
| Приховати нутрощі пакета | поле `exports` |
| Свій псевдонім | поле `imports`, `"#name"` |

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що виведе `node main.mjs`?

`m.mjs`

```js
export let n = 1;
export const set = (x) => { n = x; };
```

`main.mjs`

```js
import { n, set } from "./m.mjs";
set(5);
console.log(n);
```

**2.** Що виведе `node main.cjs`?

`m.cjs`

```js
let n = 1;
exports.n = n;
exports.set = (x) => { n = x; };
```

`main.cjs`

```js
const m = require("./m.cjs");
m.set(5);
console.log(m.n);
```

**3.** Що виведе `node a.mjs`?

`a.mjs`

```js
console.log(1);
import "./b.mjs";
console.log(2);
import "./b.mjs";
```

`b.mjs`

```js
console.log(3);
```

**4.** Чим `import { a }` відрізняється від `const { a } = …`?

**5.** Що виведе `node main.mjs`?

`m.mjs`

```js
export const a = 1;
export default 2;
```

`main.mjs`

```js
import x, * as m from "./m.mjs";
console.log(x, m.a, m.default, Object.keys(m));
```

**6.** Чи передасть `export * from "./m.js"` експорт за замовчуванням?

**7.** Що виведе `node main.mjs`?

`m.mjs`

```js
let n = 1;
export default n;
export { n };
n = 2;
```

`main.mjs`

```js
import d, { n } from "./m.mjs";
console.log(d, n);
```

**8.** Чому `if (dev) import x from "./x.js"` — синтаксична помилка?

### Рівень 2. Порядок і кола

**9.** У якому порядку надрукує `node main.mjs`?

`main.mjs`

```js
import "./a.mjs";
import "./b.mjs";
console.log("main");
```

`a.mjs`

```js
import "./shared.mjs";
console.log("a");
```

`b.mjs`

```js
import "./shared.mjs";
console.log("b");
```

`shared.mjs`

```js
console.log("shared");
```

**10.** Що виведе `node a.mjs`?

`a.mjs`

```js
import { b } from "./b.mjs";
export const a = "A";
console.log(b);
```

`b.mjs`

```js
import { a } from "./a.mjs";
export const b = `B${a}`;
```

**11.** Як виправити попередню задачу найменшою зміною?

**12.** Що виведе `node a.cjs`?

`a.cjs`

```js
module.exports = { name: "a" };
const { fromB } = require("./b.cjs");
console.log(fromB);
```

`b.cjs`

```js
const a = require("./a.cjs");
exports.fromB = a.name;
```

**13.** Що виведе `node main.mjs`?

`env.mjs`

```js
export const mode = globalThis.MODE ?? "none";
```

`main.mjs`

```js
globalThis.MODE = "test";
import { mode } from "./env.mjs";
console.log(mode);
```

**14.** Що виведе `node main.mjs`?

`slow.mjs`

```js
await new Promise((r) => setTimeout(r, 10));
console.log("slow");
```

`fast.mjs`

```js
console.log("fast");
```

`main.mjs`

```js
import "./slow.mjs";
import "./fast.mjs";
console.log("main");
```

**15.** Чому кола між модулями — погано, навіть коли все працює?

### Рівень 3. CommonJS і взаємодія

**16.** Що виведе `node main.cjs`?

`m.cjs`

```js
exports.a = 1;
module.exports = { b: 2 };
exports.c = 3;
```

`main.cjs`

```js
console.log(require("./m.cjs"));
```

**17.** Звідки в CommonJS беруться `require` і `__dirname`, якщо це не глобальні змінні?

**18.** Що виведе `node main.mjs`?

`lib.cjs`

```js
module.exports = function hello() { return "hi"; };
module.exports.version = 3;
```

`main.mjs`

```js
import hello, { version } from "./lib.cjs";
console.log(hello(), version);
```

**19.** Що виведе `node main.mjs`?

`main.mjs`

```js
console.log(typeof require, typeof module, typeof __dirname, typeof import.meta.dirname);
```

**20.** Чому `require()` не може завантажити ESM з `await` на верхньому рівні?

**21.** Що виведе `node main.cjs`?

`m.cjs`

```js
console.log("run");
module.exports = {};
```

`main.cjs`

```js
const a = require("./m.cjs");
delete require.cache[require.resolve("./m.cjs")];
const b = require("./m.cjs");
console.log(a === b);
```

**22.** Що обрати для нового пакета й чому?

**23.** Що виведе `node main.mjs`?

`lib.cjs`

```js
const a = 1;
const b = 2;
module.exports = { a, b };
```

`main.mjs`

```js
import { a, b } from "./lib.cjs";
console.log(a + b);
```

**24.** Що виведе `node main.js`, якщо `package.json` немає?

`main.js`

```js
import { sep } from "node:path";
console.log(typeof require, sep.length);
```

### Рівень 4. Пакети й середовища

**25.** Що виведе `node main.mjs`?

`node_modules/p/package.json`

```json
{ "name": "p", "exports": "./index.js", "type": "module" }
```

`node_modules/p/index.js`

```js
export const a = 1;
```

`node_modules/p/secret.js`

```js
export const s = 2;
```

`main.mjs`

```js
import { a } from "p";
console.log(a);
await import("p/secret.js").catch((e) => console.log(e.code));
```

**26.** Що не так з порядком: `"exports": { "default": "./a.js", "import": "./b.js" }`?

**27.** Чому `import x from "lodash"` не працює в браузері без збирача?

**28.** Навіщо писати `node:fs`, якщо працює і `fs`?

**29.** Що виведе `node src/main.mjs`?

`src/main.mjs`

```js
import { existsSync } from "node:fs";
console.log(existsSync("./note.txt"), existsSync(new URL("./note.txt", import.meta.url)));
```

`src/note.txt`

```text
hi
```

**30.** Чому дві копії бібліотеки ламають `instanceof` і контекст React?

**31.** Навіщо `with { type: "json" }`?

**32.** Три причини, чому збирач не викинув невикористану функцію.

**33.** Чому сто дрібних модулів без збирача повільні в браузері навіть з HTTP/2?

**34.** Навіщо поле `imports` з іменами на `#`, якщо є `"../../../config.js"`?

### Рівень 5. Застосувати

**35.** Напишіть модуль, що вантажить важку залежність раз і лише за першої потреби.

**36.** Після невдалого `import()` через мережу кнопка має працювати з другої спроби. Допишіть.

**37.** Завантажте переклад за мовою користувача безпечно.

**38.** Знайдіть коло у графі імпортів.

**39.** За графом виведіть порядок виконання модулів.

**40.** Напишіть маленький `require` з кешем, що витримує кола.

**41.** Модуль під час імпорту під'єднується до бази. Перепишіть.

**42.** Знайдіть імпорти в тексті модуля.

### Рівень 6. Глибше

**43.** Що виведе `node main.mjs`?

`m.mjs`

```js
throw new Error("broken");
```

`main.mjs`

```js
const first = await import("./m.mjs").catch((e) => e);
const second = await import("./m.mjs").catch((e) => e);
console.log(first.message, first === second);
```

**44.** Що виведе `node main.mjs`?

`thenable.mjs`

```js
export const then = (resolve) => resolve("surprise");
export const a = 1;
```

`main.mjs`

```js
console.log(await import("./thenable.mjs"));
```

**45.** Що виведе `node main.mjs`?

`x.mjs`

```js
export const v = "x";
```

`y.mjs`

```js
export const v = "y";
```

`both.mjs`

```js
export * from "./x.mjs";
export * from "./y.mjs";
```

`main.mjs`

```js
import * as both from "./both.mjs";
console.log("v" in both, both.v);
```

**46.** Чому в тесті не можна просто присвоїти `module.fn = fake` для ESM?

**47.** Чому `import` знаходить помилку в назві експорту раніше, ніж TypeScript чи тест запустять функцію?

**48.** Як прочитати, що таке «живий зв'язок», мовою змінних?

**49.** Що виведе `node main.mjs`?

`state.mjs`

```js
export const list = [];
```

`main.mjs`

```js
import { list } from "./state.mjs";
list.push(1);
const { list: same } = await import("./state.mjs");
console.log(same, Object.isFrozen(list));
```

**50.** Що виведе `node main.mjs`?

`m.mjs`

```js
export let handler = () => "old";
export const replace = (f) => { handler = f; };
```

`main.mjs`

```js
import { handler, replace } from "./m.mjs";
const saved = handler;
const call = () => handler();
replace(() => "new");
console.log(saved(), call());
```

### Відповіді

1. `5` — імпорт — живе вікно.

2. `1` — у `exports.n` скопійовано число.

3. Вивід:

   ```text
   3
   1
   2
   ```

   Імпорти підняті, а модуль виконується раз.

4. Це зв'язок з експортом, а не розкладання об'єкта: немає замовчувань і вкладеності, значення живе, присвоїти не можна.

5. `2 1 2 [ 'a', 'default' ]`

6. Ні. Треба окремо: `export { default } from "./m.js"`.

7. `1 2` — `export default n` зберіг значення виразу, іменований лишився живим.

8. Зв'язки мають бути відомі до виконання. Для умови є `import()`.

9. Вивід:

   ```text
   shared
   a
   b
   main
   ```

   Обхід углиб, кожен модуль раз.

10. `ReferenceError: Cannot access 'a' before initialization` — `b` потребує `a` негайно, а модуль `a` ще не виконувався.

11. ``export const b = () => `B${a}`;`` і викликати пізніше, `b()`. Краще — винести `a` в окремий модуль без залежностей.

12. `a` — експорт задано **до** `require`, тож `b` побачив готове.

13. `none` — `env.mjs` виконався до першого рядка `main.mjs`.

14. Вивід:

   ```text
   fast
   slow
   main
   ```

   Сусід не чекає, батько чекає.

15. Порядок виконання залежить від того, хто перший; жодну частину не можна взяти чи перевірити окремо; невинна перестановка ламає запуск.

16. `{ b: 2 }` — віддають `module.exports`, а `exports` лишився на старому об'єкті.

17. Node загортає файл у функцію й передає їх аргументами.

18. `hi 3` — `module.exports` став `default`, а `version` Node розпізнав у тексті.

19. `undefined undefined undefined string`

20. `require` синхронний і мусить віддати результат зараз. `import()` повертає проміс і може чекати.

21. Вивід:

   ```text
   run
   run
   false
   ```

   Без запису в кеші файл виконали вдруге. В ESM такого кешу назовні не видно.

22. ESM: єдина система для браузера й Node, зв'язки відомі наперед, сучасний Node уміє `require` і його.

23. `3` — скорочений запис Node розпізнає. Варто замінити `a` на `a: 1`, і з'явиться помилка про відсутній експорт.

24. `undefined 1` — у файлі є `import`, тож сучасний Node сам вважає його ES-модулем. Надійніше сказати явно: `"type": "module"`.

25. Вивід:

   ```text
   1
   ERR_PACKAGE_PATH_NOT_EXPORTED
   ```

   `exports` закрив решту файлів.

26. `default` підходить завжди й стоїть першим, тож до `import` черга не дійде. `default` ставлять останнім.

27. Голе ім'я — не адреса. Потрібна карта імпортів або повний шлях.

28. Видно, що модуль вбудований, і пакет з таким іменем його не підмінить. Частина новіших модулів, як-от `node:test`, доступна лише з префіксом.

29. `false true` — перший шлях рахується від папки запуску, другий — від файла.

30. Це різні модулі з різними адресами: окремі класи й окремий стан. Перевіряють через `npm ls name`, лікують однією версією або `peerDependencies`.

31. Той, хто віддає файл, не зможе підсунути замість даних код: якщо тип не збігся, імпорт впаде.

32. Модуль має побічні дії на верхньому рівні; код у CommonJS; функція — поле великого об'єкта або метод класу.

33. Про вкладену залежність браузер дізнається лише після завантаження батька. Глибина графа множить затримку мережі.

34. Шлях не ламається від перенесення файлів, а сам псевдонім розуміють Node, TypeScript і збирачі. До того ж за умовами можна дати різні файли, наприклад для тестів.

35. Один з розв'язків:

   ```js
   let loading;
   let loads = 0;
   const loadCharts = async () => (loads++, { draw: (x) => `chart ${x}` });
   const charts = () => (loading ??= loadCharts());
   const [a, b] = await Promise.all([charts(), charts()]);
   console.log(a === b, loads, a.draw(1));
   ```

   ```text
   true 1 chart 1
   ```
   Зберігають **проміс**, а не результат, щоб одночасні виклики не почали двічі. У програмі замість `loadCharts` стоїть `import("./charts.js")`; браузер і сам кешує модуль, але так можна додати власну підготовку.

36. Один з розв'язків:

   ```js
   let attempts = 0;
   const load = async () => { if (++attempts === 1) throw new Error("offline"); return { ok: true }; };
   let loading;
   const get = () => (loading ??= load().catch((e) => {
     loading = undefined;
     throw e;
   }));
   console.log(await get().catch((e) => e.message), await get());
   ```

   ```text
   offline { ok: true }
   ```
   Невдачу не можна лишати в пам'яті. Врахуйте, що й сам браузер може запам'ятати невдале завантаження за тією ж адресою; тоді пробують іншу, наприклад з параметром `?retry=1`.

37. Один з розв'язків:

   ```js
   const locales = {
     en: async () => ({ hello: "Hello" }),
     uk: async () => ({ hello: "Привіт" }),
   };
   const loadLocale = (lang) => (Object.hasOwn(locales, lang) ? locales[lang] : locales.en)();
   console.log(await loadLocale("uk"), await loadLocale("../../secret"));
   ```

   ```text
   { hello: 'Привіт' } { hello: 'Hello' }
   ```
   Таблиця з `() => import("./uk.js")` не дає підставити чужий шлях, а збирач бачить усі шматки.

38. Один з розв'язків:

   ```js
   const findCycle = (graph) => {
     const state = new Map();
     const path = [];
     const visit = (n) => {
       if (state.get(n) === "done") return null;
       if (state.get(n) === "open") return [...path.slice(path.indexOf(n)), n];
       state.set(n, "open");
       path.push(n);
       for (const m of graph[n] ?? []) {
         const cycle = visit(m);
         if (cycle) return cycle;
       }
       path.pop();
       state.set(n, "done");
       return null;
     };
     for (const n of Object.keys(graph)) {
       const cycle = visit(n);
       if (cycle) return cycle;
     }
     return null;
   };
   console.log(findCycle({ app: ["user"], user: ["order"], order: ["db", "user"], db: [] }), findCycle({ a: ["b"], b: [] }));
   ```

   ```text
   [ 'user', 'order', 'user' ] null
   ```

39. Один з розв'язків:

   ```js
   const order = (graph, entry) => {
     const seen = new Set();
     const out = [];
     const visit = (n) => {
       if (seen.has(n)) return;
       seen.add(n);
       graph[n].forEach(visit);
       out.push(n);
     };
     visit(entry);
     return out;
   };
   console.log(order({ main: ["a", "b"], a: ["shared"], b: ["shared"], shared: [] }, "main"));
   ```

   ```text
   [ 'shared', 'a', 'b', 'main' ]
   ```

40. Один з розв'язків:

   ```js
   const files = {
     "a": "exports.x = 1; const b = require('b'); exports.sum = exports.x + b.y;",
     "b": "const a = require('a'); exports.y = a.x + 1;",
   };
   const cache = {};
   const load = (id) => {
     if (cache[id]) return cache[id].exports;
     const module = (cache[id] = { exports: {} });
     new Function("exports", "require", "module", files[id])(module.exports, load, module);
     return module.exports;
   };
   console.log(load("a"), load("b"), load("a") === load("a"));
   ```

   ```text
   { x: 1, sum: 3 } { y: 2 } true
   ```
   Запис у кеш **до** виконання — саме він рятує від вічного кола.

41. Один з розв'язків:

   ```js
   const createDb = (connect) => {
     let connection;
     return { query: async (sql) => (connection ??= await connect()).run(sql) };
   };
   let opened = 0;
   const db = createDb(async () => (opened++, { run: (sql) => `result of ${sql}` }));
   console.log(opened, await db.query("SELECT 1"), opened);
   ```

   ```text
   0 result of SELECT 1 1
   ```
   Імпорт нічого не робить, з'єднання виникає за першого запиту. Для одночасних перших запитів зберігайте проміс, як у першій задачі рівня.

42. Один з розв'язків:

   ```js
   const findImports = (code) => [...code.matchAll(/(?:import|export)\s[^;]*?from\s*["'](.+?)["']|import\s*\(?\s*["'](.+?)["']/g)].map((m) => m[1] ?? m[2]);
   const code = 'import a from "./a.js";\nimport "./b.js";\nexport { x } from "./c.js";\nconst d = import("./d.js");';
   console.log(findImports(code));
   ```

   ```text
   [ './a.js', './b.js', './c.js', './d.js' ]
   ```
   Вираз обдурять рядки й коментарі, тож справжні інструменти розбирають код у дерево.

43. `broken true` — невдалий модуль теж запам'ятовують: код не виконали вдруге, повернули ту саму помилку.

44. `surprise` — простір імен з експортом `then` схожий на проміс, і `await` його розгорнув. Не називайте так експорт.

45. `false undefined` — два `export *` з однаковим іменем взаємно знищуються без попередження. Прямий `import { v }` дав би помилку про неоднозначність.

46. Простір імен незмінний, а імпорти — лише для читання. Або підміняють модуль до завантаження засобами тестера, або передають залежність параметром.

47. Зв'язування йде до виконання: кожне ім'я мусить знайти експорт. У CommonJS ви отримали б `undefined`, що впаде згодом.

48. Імпортоване ім'я — не нова змінна, а друге ім'я **тієї самої** змінної в чужій області, доступне лише для читання.

49. `[ 1 ] false` — захищено зв'язок, а не вміст. Спільний змінний масив у модулі — прихований глобальний стан.

50. `old new` — `saved` — нова змінна з копією посилання, а `call` щоразу дивиться крізь живий зв'язок.
