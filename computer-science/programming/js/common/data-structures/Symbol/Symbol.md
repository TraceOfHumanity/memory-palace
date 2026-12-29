# Symbol — унікальні ключі й протоколи мови

`Symbol` — примітивний тип, кожне значення якого унікальне. Як структура даних символ — це **ключ без колізій**: властивість з символьним ключем ніколи не зіткнеться з рядковими ключами чи символами з інших бібліотек і не потрапить у `Object.keys`, `for...in` та `JSON`. А **well-known symbols** (`Symbol.iterator`, `Symbol.toPrimitive`, `Symbol.hasInstance` тощо) — це гачки, через які ваші об'єкти підключаються до синтаксису мови: `for...of`, spread, `instanceof`, перетворення типів, методи рядків, `using`. Розуміння символів — ключ до розуміння того, як JavaScript розширюється без зламу старого коду.

Пов'язані нотатки: [Object.md](../Object/Object.md), [iterator.md](../iterator/iterator.md), [Generator.md](../Generator/Generator.md), [Proxy.md](../Proxy/Proxy.md), [WeakMap.md](../WeakMap/WeakMap.md), [WeakRef.md](../WeakRef/WeakRef.md), [type-coercion.md](../../type-coercion.md).

## 1. Створення і рівність

| Спосіб | Що створює | Рівність |
|---|---|---|
| `Symbol(description?)` | новий унікальний символ | кожен виклик — інший символ |
| `Symbol.for(key)` | символ з глобального реєстру | той самий для того самого рядка, навіть між realm |
| `Symbol.iterator` тощо | well-known symbol | спільні для всієї програми й усіх realm |

```js
const a = Symbol("id");
const b = Symbol("id");
console.log(a === b, a.description, typeof a, a.toString());
console.log(Symbol.for("app.id") === Symbol.for("app.id"), Symbol.keyFor(Symbol.for("app.id")), Symbol.keyFor(a));
console.log(Symbol().description, JSON.stringify(Symbol("").description), Symbol.keyFor(Symbol.iterator));
try {
  new Symbol("x");
} catch (e) {
  console.log(e.message);
}
```

```text
▶ false id symbol Symbol(id)
▶ true app.id undefined
▶ undefined "" undefined
▶ Symbol is not a constructor
```

`description` — лише підпис для налагодження; він не впливає на рівність і не є ключем. `Symbol` викликається без `new`: символ — примітив, а не об'єкт. `Object(sym)` створює обгортку (як `Object("str")`), що рідко потрібно.

## 2. Перетворення типів

Символ **не перетворюється неявно** ні на рядок, ні на число — це навмисно, щоб символ випадково не перетворився на рядковий ключ і не втратив унікальність. Явне перетворення на рядок дозволене, на булеве — завжди `true`.

```js
const s = Symbol("token");
console.log(String(s), s.toString(), s.description, Boolean(s), !s);
for (const attempt of [() => `${s}`, () => s + "", () => +s, () => [s].join()]) {
  try {
    attempt();
  } catch (e) {
    console.log(e.message);
  }
}
console.log(JSON.stringify({ [s]: 1, value: s, list: [s] }), typeof Object(s), Object(s) == s);
```

```text
▶ Symbol(token) Symbol(token) token true false
▶ Cannot convert a Symbol value to a string
▶ Cannot convert a Symbol value to a string
▶ Cannot convert a Symbol value to a number
▶ Cannot convert a Symbol value to a string
▶ {"list":[null]} object true
```

## 3. Символи як ключі властивостей

Властивість з ключем-символом:

- не конфліктує з жодним рядковим ключем і жодним іншим символом;
- не видна в `Object.keys`, `values`, `entries`, `for...in`, `JSON.stringify`, `Object.getOwnPropertyNames`;
- видна в `Object.getOwnPropertySymbols`, `Reflect.ownKeys`, копіюється spread і `Object.assign`.

```js
const meta = Symbol("meta");
const user = { name: "Ann", [meta]: { createdBy: "import" } };
user.meta = "a regular field";
console.log(user[meta], user.meta, Object.keys(user), JSON.stringify(user));
console.log(Object.getOwnPropertySymbols(user), Reflect.ownKeys(user));
const copy = { ...user };
console.log(copy[meta] === user[meta], structuredClone(user)[meta]);
```

```text
▶ { createdBy: 'import' } a regular field [ 'name', 'meta' ] {"name":"Ann","meta":"a regular field"}
▶ [ Symbol(meta) ] [ 'name', 'meta', Symbol(meta) ]
▶ true undefined
```

Символьні ключі — **не приватні**: будь-хто дістане їх через `Object.getOwnPropertySymbols`. Вони захищають від **випадкових** колізій і «шуму» в переліку, а не від навмисного доступу. Справжня приватність — `#private` поля або `WeakMap`.

| Механізм | Видимість у `Object.keys`/JSON | Доступ ззовні | Колізії |
|---|---|---|---|
| рядковий ключ | так | так | можливі |
| символьний ключ | ні | через `getOwnPropertySymbols` | неможливі |
| `#private` поле | ні | неможливий | неможливі |
| `WeakMap` за об'єктом | ні | лише власник мапи | неможливі |

### Розширення чужих об'єктів без конфліктів

Бібліотека, що додає службову властивість до об'єктів користувача (кешований хеш, позначку обробки, id), використовує символ: користувацький код її не побачить і не перезапише, а дві бібліотеки з однаковою назвою властивості не зіткнуться.

```js
const libA = Symbol("cache");
const libB = Symbol("cache");
const obj = { cache: "user data" };
obj[libA] = "A's data";
obj[libB] = "B's data";
console.log(obj.cache, obj[libA], obj[libB], Object.keys(obj));
```

```text
▶ user data A's data B's data [ 'cache' ]
```

### Константи-перелічення

Символи зручні як значення перелічень: їх не сплутати з рядками з даних, і два різні перелічення з однаковими назвами не дорівнюють одне одному. Ціна — вони не серіалізуються в JSON.

```js
const Status = Object.freeze({ Active: Symbol("Active"), Blocked: Symbol("Blocked") });
const Level = Object.freeze({ Active: Symbol("Active") });
const label = (s) => {
  switch (s) {
    case Status.Active:
      return "active";
    case Status.Blocked:
      return "blocked";
    default:
      return "unknown";
  }
};
console.log(label(Status.Active), label("Active"), label(Level.Active), Status.Active.description);
```

```text
▶ active unknown unknown Active
```

## 4. Глобальний реєстр: `Symbol.for`

`Symbol.for(key)` шукає символ у глобальному реєстрі середовища (спільному для всіх модулів, iframe, `vm`-контекстів одного процесу) і створює його, якщо немає. `Symbol.keyFor(sym)` повертає ключ реєстру або `undefined` для незареєстрованих.

Застосування: протоколи між незалежними копіями бібліотеки (дві версії пакета в `node_modules` повинні розпізнавати об'єкти одна одної), домовленості між бібліотеками. Наприклад, Node використовує `Symbol.for("nodejs.util.inspect.custom")` для власного форматування в `console.log`.

```js
class Money {
  constructor(amount) {
    this.amount = amount;
  }
  [Symbol.for("nodejs.util.inspect.custom")]() {
    return `Money<${this.amount.toFixed(2)}>`;
  }
}
console.log(new Money(5), [new Money(1.5)]);
```

```text
▶ Money<5.00> [ Money<1.50> ]
```

Зареєстровані символи живуть вічно, тому не можуть бути ключами `WeakMap` чи ціллю `WeakRef`, і їх варто іменувати з простором імен (`"mylib.brand"`), щоб уникнути колізій у глобальному реєстрі.

## 5. Well-known symbols: протоколи мови

| Символ | Хто викликає | Що налаштовує |
|---|---|---|
| `Symbol.iterator` | `for...of`, spread, деструктуризація, `Array.from`, `new Map(it)` | синхронна ітерація |
| `Symbol.asyncIterator` | `for await...of` | асинхронна ітерація |
| `Symbol.toPrimitive` | `+obj`, `` `${obj}` ``, `obj == x`, `obj < x` | перетворення на примітив |
| `Symbol.toStringTag` | `Object.prototype.toString` | тег `[object Tag]` |
| `Symbol.hasInstance` | `x instanceof C` | результат `instanceof` |
| `Symbol.species` | `map`, `filter`, `slice`, `then` у підкласах | конструктор похідних об'єктів |
| `Symbol.isConcatSpreadable` | `Array.prototype.concat` | чи розгортати аргумент |
| `Symbol.match`, `matchAll`, `replace`, `search`, `split` | методи рядків | поведінка «регулярного виразу» |
| `Symbol.unscopables` | `with` | приховування властивостей |
| `Symbol.dispose`, `Symbol.asyncDispose` | `using`, `await using` | звільнення ресурсу |

### `Symbol.iterator` і `Symbol.asyncIterator`

Об'єкт стає ітерованим, якщо має метод `[Symbol.iterator]()`, що повертає ітератор. Найкоротше — генератор. Детально — у [iterator.md](../iterator/iterator.md) і [Generator.md](../Generator/Generator.md).

```js
class Range {
  constructor(from, to) {
    this.from = from;
    this.to = to;
  }
  *[Symbol.iterator]() {
    for (let i = this.from; i <= this.to; i++) yield i;
  }
}
const r = new Range(1, 4);
console.log([...r], Math.max(...r), Array.from(r, (x) => x * x));
const [first, , third] = r;
console.log(first, third);
```

```text
▶ [ 1, 2, 3, 4 ] 4 [ 1, 4, 9, 16 ]
▶ 1 3
```

### `Symbol.toPrimitive`

Викликається з підказкою `"number"`, `"string"` або `"default"` і має повернути примітив. Має пріоритет над `valueOf` і `toString`.

```js
const temperature = {
  celsius: 21.5,
  [Symbol.toPrimitive](hint) {
    if (hint === "number") return this.celsius;
    if (hint === "string") return `${this.celsius}°C`;
    return `T(${this.celsius})`;
  },
};
console.log(+temperature, `${temperature}`, temperature + "", temperature > 20, String(temperature));
```

```text
▶ 21.5 21.5°C T(21.5) true 21.5°C
```

### `Symbol.toStringTag` і `Symbol.hasInstance`

```js
class Queue {
  get [Symbol.toStringTag]() {
    return "Queue";
  }
}
console.log(Object.prototype.toString.call(new Queue()), String(new Queue()), Object.prototype.toString.call(new Map()));

class Even {
  static [Symbol.hasInstance](value) {
    return Number.isInteger(value) && value % 2 === 0;
  }
}
console.log(4 instanceof Even, 3 instanceof Even, "4" instanceof Even);
```

```text
▶ [object Queue] [object Queue] [object Map]
▶ true false false
```

`Symbol.hasInstance` дозволяє «качину» перевірку типу через `instanceof` (наприклад, `obj instanceof Iterable`), але робить `instanceof` ненадійним для перевірки справжнього походження — для брендування використовують `#x in obj` або `WeakSet`.

### `Symbol.species`

Методи, що створюють новий об'єкт того самого «виду» (`map`, `filter`, `slice` масивів, `then` промісів), беруть конструктор з `this.constructor[Symbol.species]`. Підклас може повернути базовий клас, щоб похідні результати не були екземплярами підкласу.

```js
class TrackedArray extends Array {
  static get [Symbol.species]() {
    return Array;
  }
}
class PlainSubclass extends Array {}
const t = TrackedArray.from([1, 2, 3]);
const p = PlainSubclass.from([1, 2, 3]);
console.log(t instanceof TrackedArray, t.map((x) => x) instanceof TrackedArray, p.filter(Boolean) instanceof PlainSubclass);
```

```text
▶ true false true
```

### `Symbol.isConcatSpreadable` і рядкові протоколи

```js
const arr = [3, 4];
arr[Symbol.isConcatSpreadable] = false;
const arrayLike = { 0: "x", 1: "y", length: 2, [Symbol.isConcatSpreadable]: true };
console.log([1, 2].concat(arr).length, [1].concat(arrayLike));

const joiner = {
  [Symbol.replace](str, replacement) {
    return str.split("").join(replacement);
  },
  [Symbol.split](str) {
    return [...str].reverse();
  },
};
console.log("abc".replace(joiner, "-"), "abc".split(joiner));
```

```text
▶ 3 [ 1, 'x', 'y' ]
▶ a-b-c [ 'c', 'b', 'a' ]
```

Методи `match`, `replace`, `search`, `split` рядків делегують роботу аргументу, якщо в нього є відповідний символ. Саме так влаштовані регулярні вирази: `RegExp.prototype[Symbol.replace]`.

## 6. Символи і метапрограмування

- **Проксі** перехоплюють доступ і за символьними ключами: пастка `get` отримує `key` типу `symbol` (наприклад, `Symbol.iterator`, `Symbol.toPrimitive`), і правильний проксі має пропускати їх далі, а не кидати помилку.
- **`Reflect.ownKeys`** — єдиний спосіб отримати всі власні ключі разом: рядки й символи.
- **Перевірка протоколів**: «чи ітерований об'єкт» — `typeof obj?.[Symbol.iterator] === "function"`.

```js
const isIterable = (x) => x != null && typeof x[Symbol.iterator] === "function";
const isAsyncIterable = (x) => x != null && typeof x[Symbol.asyncIterator] === "function";
console.log(isIterable("abc"), isIterable({}), isIterable(new Map()), isIterable(null), isAsyncIterable((async function* () {})()));

const logged = [];
const proxy = new Proxy([1, 2], {
  get(target, key, receiver) {
    logged.push(typeof key === "symbol" ? key.description : key);
    return Reflect.get(target, key, receiver);
  },
});
const spread = [...proxy];
console.log(spread, logged);
```

```text
▶ true false true false true
▶ [ 1, 2 ] [ 'Symbol.iterator', 'length', '0', 'length', '1', 'length' ]
```

## 7. Пам'ять і реалізація

Символ у V8 — об'єкт купи з унікальною ідентичністю, хешем і описом. Незареєстровані символи збираються GC, як звичайні об'єкти, коли на них ніхто не посилається; тому їх можна використовувати як ключі `WeakMap` і цілі `WeakRef`. Зареєстровані через `Symbol.for` живуть у глобальній таблиці до кінця роботи середовища. Доступ до властивості за символьним ключем працює через ті самі приховані класи й inline-кеші, що й для рядкових ключів, тому символьні ключі не повільніші за рядкові.

## 8. Перетворення на примітив — весь алгоритм

`Symbol.toPrimitive` — лише перший крок. Ось алгоритм цілком, і з ним зникає вся «магія» `[] + {}`:

```js
const toPrimitive = (value, hint = "default") => {
  if (Object(value) !== value) return value;
  const exotic = value[Symbol.toPrimitive];
  if (exotic !== undefined && exotic !== null) {
    const result = exotic.call(value, hint);
    if (Object(result) === result) throw new TypeError("Cannot convert object to primitive value");
    return result;
  }
  for (const name of hint === "string" ? ["toString", "valueOf"] : ["valueOf", "toString"]) {
    if (typeof value[name] !== "function") continue;
    const result = value[name]();
    if (Object(result) !== result) return result;
  }
  throw new TypeError("Cannot convert object to primitive value");
};

const add = (a, b) => {
  const x = toPrimitive(a);
  const y = toPrimitive(b);
  return typeof x === "string" || typeof y === "string" ? String(x) + String(y) : Number(x) + Number(y);
};
const samples = [[[], {}], [[], []], [[1], 2], [{ valueOf: () => 4 }, 1], [new Date(0), 1], [null, 1]];
console.log(samples.every(([a, b]) => Object.is(add(a, b), a + b)));
console.log([] + {}, `${{ valueOf: () => 4 }}`, { valueOf: () => 4 } * 2);
```

```text
▶ true
▶ [object Object] [object Object] 8
```

- `[] + {}`: `valueOf` масиву повертає сам масив (не примітив), тож беруть `toString` — порожній рядок. Об'єкт дає `[object Object]`.
- `+` просить підказку `"default"`, шаблонний рядок — `"string"`, `*` і `<` — `"number"`.
- `Date` — єдиний звичний тип, у якого `"default"` означає **рядок**: тому `date + 1` склеює, а `date - 1` рахує.

## 9. Власний протокол: від ідеї до бібліотеки

Символ — спосіб домовитися з типами, яких ви ще не бачили. Побудуємо протокол «порівнюване»:

```js
const compareTo = Symbol.for("demo.compareTo");

const builtins = new Map([
  ["number", (a, b) => (Number.isNaN(a) ? 1 : 0) - (Number.isNaN(b) ? 1 : 0) || Math.sign(a - b) || 0],
  ["string", (a, b) => (a < b ? -1 : a > b ? 1 : 0)],
  ["boolean", (a, b) => a - b],
]);
const compare = (a, b) => {
  if (typeof a?.[compareTo] === "function") return a[compareTo](b);
  if (Array.isArray(a) && Array.isArray(b)) {
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
      const result = compare(a[i], b[i]);
      if (result !== 0) return result;
    }
    return Math.sign(a.length - b.length);
  }
  const rule = typeof a === typeof b && builtins.get(typeof a);
  if (!rule) throw new TypeError("Values are not comparable");
  return rule(a, b);
};

class Card {
  static #ranks = "23456789TJQKA";
  constructor(text) {
    this.text = text;
  }
  [compareTo](other) {
    return Math.sign(Card.#ranks.indexOf(this.text[0]) - Card.#ranks.indexOf(other.text[0]));
  }
}
console.log(["K", "2", "T", "A"].map((t) => new Card(t)).sort(compare).map((c) => c.text).join(" "));
console.log([[2, "b"], [1, "z"], [2, "a"], [2]].sort(compare));
try {
  compare(1, "1");
} catch (error) {
  console.log(error.message);
}
```

```text
▶ 2 T K A
▶ [ [ 1, 'z' ], [ 2 ], [ 2, 'a' ], [ 2, 'b' ] ]
▶ Values are not comparable
```

Що робить протокол добрим:

1. **Один символ — одна обіцянка**, описана словами: що приймає, що повертає, які закони (тут — узгодженість порівняння).
2. **Типові правила для чужих типів** лежать окремо, прототипи `Number` чи `Array` ніхто не чіпає.
3. **`Symbol.for`**, якщо протокол мають розділяти різні копії бібліотеки; звичайний `Symbol()` + експорт, якщо копія завжди одна.
4. **Гучна відмова**, коли значення протоколу не має.

## 10. `using`: символ, що закриває ресурси

```js
const log = [];
const open = (name) => ({
  name,
  [Symbol.dispose]() {
    log.push(`close ${name}`);
  },
});
const work = () => {
  using file = open("file");
  using socket = open("socket");
  log.push(`use ${file.name}, ${socket.name}`);
  throw new Error("boom");
};
try {
  work();
} catch (error) {
  log.push(error.message);
}
console.log(log);

const failing = () => {
  using bad = { [Symbol.dispose]() { throw new Error("close failed"); } };
  throw new Error("work failed");
};
try {
  failing();
} catch (error) {
  console.log(error.name, "|", error.error.message, "|", error.suppressed.message);
}

const stack = new DisposableStack();
stack.use(open("a"));
stack.defer(() => log.push("deferred"));
stack.dispose();
console.log(log.slice(-2), stack.disposed);
```

```text
▶ [ 'use file, socket', 'close socket', 'close file', 'boom' ]
▶ SuppressedError | close failed | work failed
▶ [ 'deferred', 'close a' ] true
```

- Закриває **у зворотному порядку**: сокет міг спиратися на файл.
- Закриває й під час помилки — як `finally`, але забути неможливо.
- Якщо впали і робота, і закриття, жодну помилку не втрачено: `SuppressedError` тримає обидві.
- `DisposableStack` збирає ресурси, коли їхню кількість не знають наперед.

## Кілька способів зрозуміти

**1. Як рядок, у якого немає двійника.** Символ поводиться як ключ властивості, але жоден інший ключ ніколи з ним не збігається — навіть символ з тим самим описом. Звідси вся його користь: розширення без колізій.

**2. Як «прихований» розділ об'єкта.** Символьні властивості існують поряд зі звичайними, але не потрапляють у звичайні переліки й JSON. Їх бачать лише ті, хто про них знає або спеціально шукає через `getOwnPropertySymbols`.

**3. Як роз'єми для підключення до мови.** Well-known symbols — це імена методів, які рушій викликає сам: реалізуйте `[Symbol.iterator]`, і об'єкт працюватиме з `for...of`; реалізуйте `[Symbol.toPrimitive]` — з арифметикою; `[Symbol.dispose]` — з `using`. Нові можливості мови додаються новими символами, тому старий код з рядковими методами (`iterator`, `dispose`) не ламається.

**4. Як ідентифікатор протоколу.** `Symbol.for("nodejs.util.inspect.custom")` — це домовленість між незалежними частинами програми: «якщо в тебе є метод з цим ключем, я викличу його». Глобальний реєстр — спільний словник таких домовленостей.

### Ключовий приклад: службова позначка на чужому об'єкті — трьома способами

```js
const user = { name: "Ann" };

const withString = { ...user, _cachedAt: 5 };
console.log("string:", Object.keys(withString), JSON.stringify(withString));

const cachedAt = Symbol("cachedAt");
const withSymbol = { ...user, [cachedAt]: 5 };
console.log("symbol:", Object.keys(withSymbol), JSON.stringify(withSymbol), { ...withSymbol }[cachedAt], structuredClone(withSymbol)[cachedAt]);

const marks = new WeakMap();
const frozen = Object.freeze({ ...user });
marks.set(frozen, 5);
console.log("weakmap:", Reflect.ownKeys(frozen), marks.get(frozen), marks.get({ ...frozen }));
```

```text
▶ string: [ 'name', '_cachedAt' ] {"name":"Ann","_cachedAt":5}
▶ symbol: [ 'name' ] {"name":"Ann"} 5 undefined
▶ weakmap: [ 'name' ] 5 undefined
```

- **Рядковий ключ** ✓ для своїх об'єктів. На чужому — потрапить у JSON, у цикли й може зіткнутися з даними.
- **Символ** ✓ — не видно в переліках, **копіюється** розгортанням, губиться в `structuredClone`.
- **`WeakMap`** ✓ — об'єкт не змінено зовсім, працює із замороженими, але копія позначки не має.

**Урок:** питання «чи має позначка їхати разом із копією?» обирає за вас. Так — символ, ні — `WeakMap`.

### Передбачте

1. `Symbol("a").toString() === Symbol("a").toString()`. 2. `[Symbol.iterator] in []` — що не так із записом? 3. `JSON.stringify({ [Symbol("x")]: 1, y: Symbol("z") })`.

*Міркування:* 1 — `true`: рядки однакові, а символи різні. 2 — зліва масив із символом, він перетвориться на рядок і кине `TypeError`; треба `Symbol.iterator in []`. 3 — `{}`: і ключ-символ, і значення-символ пропущено.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| `new Symbol()` | `TypeError` | `Symbol()` |
| `` `${sym}` `` або `sym + ""` | `TypeError` | `String(sym)`, `sym.description` |
| `obj.sym` замість `obj[sym]` | рядковий ключ `"sym"` | квадратні дужки |
| `{ sym: 1 }` у літералі | рядковий ключ `"sym"` | `{ [sym]: 1 }` |
| очікувати символ у `Object.keys`/JSON | його там немає | `Reflect.ownKeys`, `getOwnPropertySymbols` |
| символ як «приватність» | доступний через `getOwnPropertySymbols` | `#private` або `WeakMap` |
| `Symbol("x") === Symbol("x")` | `false` | зберегти символ у змінній або `Symbol.for` |
| `Symbol.for("id")` без простору імен | колізія з іншою бібліотекою | `Symbol.for("mylib.id")` |
| символ-перелічення в JSON | зникає | рядкові значення для даних, що серіалізуються |
| проксі, що кидає на невідомих ключах | ламається spread, `console.log`, перетворення | пропускати символи через `Reflect.get` |
| `instanceof` з `Symbol.hasInstance` для безпеки | можна підробити | `#x in obj`, `WeakSet` |

## Шпаргалка

```js
Symbol("desc")  sym.description  String(sym)  Symbol.for("ns.key")  Symbol.keyFor(sym)
{ [sym]: v }  obj[sym]  Object.getOwnPropertySymbols(o)  Reflect.ownKeys(o)  невидимі: keys, for...in, JSON
*[Symbol.iterator]() {}  async *[Symbol.asyncIterator]() {}  [Symbol.toPrimitive](hint) {}
get [Symbol.toStringTag]() {}  static [Symbol.hasInstance](x) {}  static get [Symbol.species]() {}
[Symbol.dispose]() {}  [Symbol.asyncDispose]() {}  [Symbol.for("nodejs.util.inspect.custom")]() {}
isIterable: typeof x?.[Symbol.iterator] === "function"
```

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що виведе код?

```js
const a = Symbol("x");
const b = Symbol("x");
const c = a;
console.log(a === b, a === c, a.description === b.description, typeof a, a.toString());
```

**2.** Що виведе код?

```js
console.log(Symbol.for("k") === Symbol.for("k"), Symbol("k") === Symbol.for("k"), Symbol.keyFor(Symbol.for("k")), Symbol.keyFor(Symbol("k")));
```

**3.** Що виведе код?

```js
console.log(Symbol().description, JSON.stringify(Symbol("").description), Symbol(42).description, Symbol({}).description, Symbol(undefined).toString());
```

**4.** Що виведе код?

```js
const s = Symbol("name");
console.log(String(s), s.description, !!s);
console.log("key: " + s);
```

**5.** Що виведе код?

```js
const s = Symbol("n");
console.log(typeof Object(s), Object(s) === s, Object(s).valueOf() === s);
console.log(s * 2);
```

**6.** Що виведе код?

```js
const key = Symbol("key");
const o = { key: "string", [key]: "symbol" };
console.log(o.key, o[key], o["key"], Object.keys(o).length, Reflect.ownKeys(o).length);
```

**7.** Що виведе код?

```js
const s = Symbol("hidden");
const o = { visible: 1, [s]: 2 };
const keys = [];
for (const k in o) keys.push(k);
console.log(keys, Object.entries(o), JSON.stringify(o), Object.getOwnPropertySymbols(o).length);
```

**8.** Що виведе код?

```js
const s = Symbol("s");
const src = { a: 1, [s]: 2 };
const spread = { ...src };
const assigned = Object.assign({}, src);
const json = JSON.parse(JSON.stringify(src));
console.log(spread[s], assigned[s], json[s], structuredClone(src)[s]);
```

**9.** Що виведе код?

```js
const id = Symbol("id");
const user = {};
user.id = 1;
user[id] = 2;
user["id"] = 3;
console.log(user.id, user[id], Object.keys(user), user[Symbol("id")]);
```

**10.** Що виведе код?

```js
console.log(JSON.stringify({ a: Symbol("x"), b: [Symbol("y"), 1], c: 2 }), JSON.stringify(Symbol("z")), String([1, 2].map(() => typeof Symbol())));
```

### Рівень 2. Well-known symbols

**11.** Що виведе код?

```js
const countdown = {
  from: 3,
  *[Symbol.iterator]() {
    for (let i = this.from; i > 0; i--) yield i;
  },
};
console.log([...countdown], Array.from(countdown).length, Math.min(...countdown));
const [x, ...rest] = countdown;
console.log(x, rest);
```

**12.** Що виведе код?

```js
const v = {
  [Symbol.toPrimitive](hint) {
    return hint === "number" ? 10 : hint === "string" ? "ten" : "default";
  },
};
console.log(+v, `${v}`, v + "", v * 2, v == "default", String(v), [v].join(""));
```

**13.** Що виведе код?

```js
const v = {
  valueOf: () => 5,
  toString: () => "five",
  [Symbol.toPrimitive]: () => 100,
};
console.log(+v, `${v}`, v + 1);
```

**14.** Що виведе код?

```js
class Cart {
  get [Symbol.toStringTag]() {
    return "Cart";
  }
}
console.log(Object.prototype.toString.call(new Cart()), `${new Cart()}`, Object.prototype.toString.call([]), Object.prototype.toString.call(null));
```

**15.** Що виведе код?

```js
class Positive {
  static [Symbol.hasInstance](n) {
    return typeof n === "number" && n > 0;
  }
}
console.log(5 instanceof Positive, -1 instanceof Positive, new Positive() instanceof Positive, Object.create(Positive.prototype) instanceof Positive);
```

**16.** Що виведе код?

```js
class A extends Array {}
class B extends Array {
  static get [Symbol.species]() {
    return Array;
  }
}
const a = A.of(1, 2, 3);
const b = B.of(1, 2, 3);
console.log(a.map((x) => x) instanceof A, b.map((x) => x) instanceof B, b instanceof B, b.slice().constructor.name);
```

**17.** Що виведе код?

```js
const tail = [3, 4];
const nested = [5, [6]];
tail[Symbol.isConcatSpreadable] = false;
console.log([1, 2].concat(tail, nested).length, [0].concat({ length: 1, 0: "z", [Symbol.isConcatSpreadable]: true }));
```

**18.** Що виведе код?

```js
const censor = {
  [Symbol.replace](str, mask) {
    return str.replace(/bad/g, mask.repeat(3));
  },
  [Symbol.search](str) {
    return str.indexOf("bad");
  },
};
console.log("a bad day".replace(censor, "*"), "so bad".search(censor), "fine".search(censor));
```

**19.** Що виведе код?

```js
const stream = {
  async *[Symbol.asyncIterator]() {
    yield "a";
    yield "b";
  },
};
const out = [];
for await (const chunk of stream) out.push(chunk);
console.log(out, typeof stream[Symbol.iterator], Symbol.asyncIterator.description);
```

**20.** Що виведе код?

```js
const log = [];
{
  using res = {
    [Symbol.dispose]() {
      log.push("disposed");
    },
  };
  log.push("inside");
}
console.log(log, Symbol.dispose.toString());
```

### Рівень 3. Метапрограмування й застосування

**21.** Що виведе код?

```js
const isIterable = (x) => x != null && typeof x[Symbol.iterator] === "function";
console.log(isIterable([]), isIterable("s"), isIterable(new Set()), isIterable({ length: 0 }), isIterable(5), isIterable((function () {
  return arguments;
})()));
```

**22.** Що виведе код?

```js
const keys = [];
const p = new Proxy(
  {},
  {
    get(t, k) {
      keys.push(typeof k === "symbol" ? `@${k.description}` : k);
      return undefined;
    },
  },
);
try {
  `${p}`;
} catch (e) {
  console.log(e.message);
}
console.log(keys);
```

**23.** Що виведе код?

```js
const strict = new Proxy(
  { a: 1 },
  {
    get(t, k) {
      if (typeof k === "symbol") return Reflect.get(t, k);
      if (!(k in t)) throw new ReferenceError(`no ${k}`);
      return t[k];
    },
  },
);
console.log(strict.a, String(Object.prototype.toString.call(strict)));
try {
  strict.b;
} catch (e) {
  console.log(e.message);
}
```

**24.** Що виведе код?

```js
const Color = Object.freeze({ Red: Symbol("Red"), Green: Symbol("Green") });
const names = new Map([
  [Color.Red, "червоний"],
  [Color.Green, "зелений"],
]);
console.log(names.get(Color.Red), names.get(Symbol("Red")), Object.values(Color).map((c) => c.description), JSON.stringify(Color));
```

**25.** Що виведе код?

```js
class Temperature {
  constructor(c) {
    this.c = c;
  }
  [Symbol.for("nodejs.util.inspect.custom")]() {
    return `${this.c}°C`;
  }
}
console.log(new Temperature(20), { t: new Temperature(-5) });
```

**26.** Що виведе код?

```js
const tag = Symbol("tag");
class Base {
  [tag]() {
    return "base";
  }
}
class Child extends Base {
  [tag]() {
    return `child>${super[tag]()}`;
  }
}
console.log(new Child()[tag](), Object.getOwnPropertySymbols(Child.prototype).length, Object.getOwnPropertyNames(Child.prototype));
```

**27.** Що виведе код?

```js
const s1 = Symbol("one");
const s2 = Symbol("two");
const o = { z: 1, [s2]: 2, a: 3, [s1]: 4, 1: 5 };
console.log(Reflect.ownKeys(o));
```

**28.** Що виведе код?

```js
const wm = new WeakMap();
const local = Symbol("local");
wm.set(local, "ok");
console.log(wm.get(local));
try {
  wm.set(Symbol.for("global"), "fail");
} catch (e) {
  console.log(e.name);
}
try {
  wm.set(Symbol.iterator, "wk");
  console.log("well-known allowed:", wm.get(Symbol.iterator));
} catch (e) {
  console.log("well-known:", e.name);
}
```

**29.** Що виведе код?

```js
const sym = Symbol("count");
const counter = {
  [sym]: 0,
  inc() {
    return ++this[sym];
  },
};
counter.inc();
counter.inc();
console.log(counter[sym], Object.keys(counter), JSON.stringify(counter));
```

**30.** Що виведе код?

```js
const s = Symbol("k");
const o = {};
Object.defineProperty(o, s, { value: 1, enumerable: false });
o[Symbol.for("k")] = 2;
console.log(Object.getOwnPropertySymbols(o).length, { ...o }[s], { ...o }[Symbol.for("k")], o.propertyIsEnumerable(s));
```

**31.** Що виведе код?

```js
const sorted = [Symbol("b"), Symbol("a"), Symbol("c")].sort((x, y) => x.description.localeCompare(y.description));
console.log(sorted.map(String));
try {
  [Symbol("b"), Symbol("a")].sort();
} catch (e) {
  console.log(e.message);
}
```

**32.** Що виведе код?

```js
const toKey = (v) => ({ [v]: true });
console.log(Object.keys(toKey(1)), Object.keys(toKey({})), Object.getOwnPropertySymbols(toKey(Symbol.iterator)).length);
const obj = { [Symbol.toPrimitive]: () => "computed" };
console.log(Object.keys(toKey(obj)));
```

### Рівень 4. Питання

**33.** Навіщо в мові з'явився тип `Symbol` і яку проблему він вирішує?

**34.** Чим відрізняються `Symbol()`, `Symbol.for()` і well-known symbols?

**35.** Чи можна використовувати символьні ключі для приватних даних? Чим вони відрізняються від `#private`?

**36.** Як рушій використовує `Symbol.toPrimitive` і в якому порядку перевіряє методи перетворення?

**37.** Що таке `Symbol.species` і чому його вважають проблемним?

**38.** Чому символьні перелічення не підходять для даних, що передаються мережею чи зберігаються?

### Рівень 5. Практика

**39.** Напишіть клас `Matrix` (масив рядків), що реалізує `Symbol.iterator` (обхід усіх елементів по рядках), `Symbol.toPrimitive` (число — сума елементів, рядок — рядки через `" | "`) і `Symbol.toStringTag`. Виведіть результати різних перетворень.

**40.** Напишіть функцію `attachMeta(obj, data)` і `getMeta(obj)` для бібліотеки, що зберігає службові дані на об'єктах користувача через модульний символ, не впливаючи на `Object.keys`, `JSON.stringify` і `for...in`. Покажіть, що поле користувача з тим самим ім'ям не конфліктує.

**41.** Напишіть фабрику `createEnum(names)`, що повертає заморожений об'єкт символів з методами (не-enumerable) `values()`, `parse(name)` (рядок → символ або `undefined`) і `serialize(sym)` (символ → рядок). Перевірте круговий обмін через JSON.

**42.** Напишіть `class Interval` з `static [Symbol.hasInstance]`, що вважає «інтервалом» будь-який об'єкт з числовими `start` і `end`, де `start <= end` (структурна типізація), і функцію `overlap(a, b)`, що приймає лише такі об'єкти.

**43.** Реалізуйте `class Tokens` — колекцію рядкових токенів з асинхронною ітерацією (`Symbol.asyncIterator`), що «видає» токени з затримкою через `await null`, і синхронною (`Symbol.iterator`). Порівняйте вивід обох способів обходу.

**44.** Напишіть `createSafeProxy(target)` — проксі, що кидає `ReferenceError` при читанні неіснуючих рядкових властивостей, але коректно пропускає всі символьні ключі. Покажіть, що з ним працюють `console.log`-подібні перетворення (`String`, шаблонні рядки) і `JSON.stringify`.

**45.** Напишіть клас `Version` (`major.minor.patch`), що через `Symbol.toPrimitive` перетворюється на число `major * 1e6 + minor * 1e3 + patch` (для порівнянь `<`, `>`) і на рядок `"v1.2.3"`. Відсортуйте масив версій без компаратора на рядках і з числовим компаратором.

**46.** Напишіть функцію `describeProtocols(value)`, що повертає список well-known протоколів, які підтримує значення: `iterable`, `asyncIterable`, `toPrimitive`, `disposable`, `asyncDisposable`, `customTag`. Перевірте на кількох вбудованих і власних значеннях.

**47.** Напишіть `ObservableArray` — підклас `Array` з `static get [Symbol.species]()`, що повертає `Array`, і методом `push`, який веде журнал. Покажіть, що `map`/`filter` повертають звичайний масив (без журналу), а сам екземпляр — `ObservableArray`.

**48.** Напишіть `createRegistryProtocol(name)` для взаємодії двох незалежних копій бібліотеки: функція повертає `{ brand(obj), isBranded(obj) }`, де бренд — властивість з ключем `Symbol.for(name)`. Створіть дві «копії» протоколу і покажіть, що вони розпізнають об'єкти одна одної, а протокол з іншим ім'ям — ні.

**49.** Напишіть клас `Lazy` з методом `[Symbol.iterator]`, що генерує нескінченну послідовність Фібоначчі, і функції-утиліти `take(n, iterable)` та `filter(pred, iterable)`, що працюють з будь-яким ітерованим об'єктом через протокол. Виведіть перші 8 парних чисел Фібоначчі.

**50.** Напишіть `deepCopyWithSymbols(obj)`, що копіює вкладені звичайні об'єкти разом із символьними ключами та їхніми дескрипторами (`Reflect.ownKeys` + `getOwnPropertyDescriptor`), і порівняйте з `structuredClone` та spread.

### Рівень 6. Глибше

**51.** Що дадуть `+`, `*` і шаблон для об'єкта з `valueOf` та `toString`?

```js
const o = { valueOf: () => 10, toString: () => "ten" };
console.log(o + 1, o * 2, `${o}`, o + "", o > 9);
```

**52.** Чому `date + 1` і `date - 1` різного типу?

```js
const d = new Date(0);
console.log(typeof (d + 1), typeof (d - 1));
```

**53.** Зробіть об'єкт, який неможливо випадково перетворити.

```js
const secret = {
  [Symbol.toPrimitive](hint) {
    throw new TypeError(`No ${hint} for you`);
  },
};
for (const f of [() => `${secret}`, () => secret + 1, () => +secret])
  try {
    f();
  } catch (e) {
    console.log(e.message);
  }
```

**54.** Скільки символів створить `for (let i = 0; i < 3; i++) Symbol.for("a")`?

```js
const set = new Set();
for (let i = 0; i < 3; i++) {
  set.add(Symbol.for("a"));
  set.add(Symbol("a"));
}
console.log(set.size);
```

**55.** Порядок закриття трьох ресурсів, якщо другий не відкрився.

```js
const log = [];
const open = (n) => {
  if (n === 2) throw new Error("no 2");
  log.push(`+${n}`);
  return { [Symbol.dispose]: () => log.push(`-${n}`) };
};
try {
  using a = open(1);
  using b = open(2);
  using c = open(3);
} catch {
  log.push("caught");
}
console.log(log.join(" "));
```

**56.** Протокол «опиши себе» з типовою відповіддю для чужих типів.

```js
const describe = Symbol("describe");
const say = (x) => x?.[describe]?.() ?? (Array.isArray(x) ? `list of ${x.length}` : typeof x);
console.log(say({ [describe]: () => "a cat" }), say([1, 2]), say(null), say(5));
```

**57.** Чи копіюється ключ-символ через `Object.assign`, `JSON` і `structuredClone`?

```js
const k = Symbol("k");
const o = { [k]: 1 };
console.log(k in Object.assign({}, o), k in JSON.parse(JSON.stringify(o)), k in structuredClone(o));
```

**58.** `await using` для асинхронного закриття.

```js
const log = [];
{
  await using db = {
    async [Symbol.asyncDispose]() {
      await null;
      log.push("closed");
    },
  };
  log.push("query");
}
log.push("after");
console.log(log);
```

### Відповіді

1. `▶ false true true symbol Symbol(x)`

2. `▶ true false k undefined`

3. `▶ undefined "" 42 [object Object] Symbol()`

4. Результат:

   ```text
   ▶ Symbol(name) name true
   💥 TypeError: Cannot convert a Symbol value to a string
   ```

5. Результат:

   ```text
   ▶ object false true
   💥 TypeError: Cannot convert a Symbol value to a number
   ```

6. `▶ string symbol string 1 2`

7. `▶ [ 'visible' ] [ [ 'visible', 1 ] ] {"visible":1} 1`

8. `▶ 2 2 undefined undefined`

9. `▶ 3 2 [ 'id' ] undefined`

10. `▶ {"b":[null,1],"c":2} undefined symbol,symbol`

11. Результат:

   ```text
   ▶ [ 3, 2, 1 ] 3 1
   ▶ 3 [ 2, 1 ]
   ```

12. `▶ 10 ten default 20 true ten ten`

13. `▶ 100 100 101`

14. `▶ [object Cart] [object Cart] [object Array] [object Null]`

15. `▶ true false false false`

16. `▶ true false true Array`

17. `▶ 5 [ 0, 'z' ]`

18. `▶ a *** day 3 -1`

19. `▶ [ 'a', 'b' ] undefined Symbol.asyncIterator`

20. `▶ [ 'inside', 'disposed' ] Symbol(Symbol.dispose)`

21. `▶ true true true false false true`

22. Результат:

   ```text
   ▶ Cannot convert object to primitive value
   ▶ [ '@Symbol.toPrimitive', 'toString', 'valueOf' ]
   ```

23. Результат:

   ```text
   ▶ 1 [object Object]
   ▶ no b
   ```

24. `▶ червоний undefined [ 'Red', 'Green' ] {}`

25. `▶ 20°C { t: -5°C }`

26. `▶ child>base 1 [ 'constructor' ]`

27. `▶ [ '1', 'z', 'a', Symbol(two), Symbol(one) ]`

28. Результат:

   ```text
   ▶ ok
   ▶ TypeError
   ▶ well-known allowed: wk
   ```

29. `▶ 2 [ 'inc' ] {}`

30. `▶ 2 undefined 2 false`

31. Результат:

   ```text
   ▶ [ 'Symbol(a)', 'Symbol(b)', 'Symbol(c)' ]
   ▶ Cannot convert a Symbol value to a string
   ```

32. Результат:

   ```text
   ▶ [ '1' ] [ '[object Object]' ] 1
   ▶ [ 'computed' ]
   ```

33. До ES2015 розширювати поведінку об'єктів можна було лише рядковими ключами, а будь-який рядковий ключ міг конфліктувати з даними користувача чи з іншою бібліотекою: додати в мову метод `iterator` для всіх об'єктів означало б зламати код, де об'єкти вже мали властивість `iterator`. Символ — значення, гарантовано відмінне від будь-якого іншого, тому властивість з символьним ключем не конфліктує ні з чим. Це дозволило додати в мову протоколи (`Symbol.iterator`, `Symbol.toPrimitive`, `Symbol.hasInstance`, `Symbol.dispose`) без зламу сумісності, а бібліотекам — додавати службові властивості до чужих об'єктів без ризику колізій і без «шуму» в `Object.keys` і JSON.

34. `Symbol(description)` щоразу створює новий унікальний символ; його можна передати лише через змінну, експорт чи властивість, і він може бути зібраний GC (тому годиться для `WeakMap`). `Symbol.for(key)` бере символ з глобального реєстру середовища: однаковий рядок дає той самий символ у будь-якому модулі, iframe чи `vm`-контексті, `Symbol.keyFor` повертає його ключ; такі символи живуть вічно, тож не годяться для `WeakMap`/`WeakRef`, і їх іменують із простором імен. Well-known symbols (`Symbol.iterator`, `Symbol.toPrimitive` тощо) — заздалегідь створені мовою незареєстровані символи, спільні для всіх realm, через які рушій викликає ваші методи; `Symbol.keyFor` для них повертає `undefined`.

35. Символьні ключі ховають властивість від звичайних переліків (`Object.keys`, `for...in`, `JSON.stringify`) і запобігають випадковим конфліктам імен, але не забезпечують приватності: `Object.getOwnPropertySymbols(obj)` і `Reflect.ownKeys(obj)` повертають усі символи, а spread і `Object.assign` їх копіюють. Поля `#private` справді недоступні ззовні класу, не перелічуються жодним методом, не копіюються, мають перевірку `#x in obj` і помилку при доступі до чужого об'єкта. Символи доречні для «напівприватних» службових властивостей і протоколів між модулями (коли інший модуль має знати ключ), `#private` — для інкапсуляції стану класу, `WeakMap` — для приватних даних про чужі об'єкти.

36. Коли об'єкт треба перетворити на примітив (`+obj`, шаблонний рядок, `obj + x`, порівняння з примітивом, ключ властивості), рушій визначає підказку: `"number"` для арифметики й `<`/`>`, `"string"` для шаблонних рядків, `String(obj)` і ключів властивостей, `"default"` для бінарного `+` і `==`. Спершу він шукає `obj[Symbol.toPrimitive]`: якщо метод є, викликає його з підказкою і вимагає примітивного результату (інакше `TypeError`). Якщо методу немає, працює звичайний алгоритм: для підказки `"string"` — `toString`, потім `valueOf`; для `"number"` і `"default"` — `valueOf`, потім `toString`; береться перший примітивний результат. Так `Date` зі своїм `Symbol.toPrimitive` перетворюється на рядок при `+`, а не на число.

37. `Symbol.species` — статичний геттер, через який вбудовані методи (`Array.prototype.map`, `filter`, `slice`, `splice`, `Promise.prototype.then`, `ArrayBuffer.prototype.slice`, методи `RegExp`) дізнаються, яким конструктором створити похідний об'єкт. За замовчуванням це `this.constructor`, тому `map` у підкласі масиву повертає екземпляр підкласу; перевизначивши `static get [Symbol.species]() { return Array; }`, підклас змушує похідні результати бути звичайними масивами. Проблеми: це ускладнює реалізацію й оптимізацію вбудованих методів (рушій мусить перевіряти, чи хтось не змінив `species`), стало джерелом вразливостей у рушіях, а користувацький код може непомітно змінити поведінку стандартних методів. Тому нові вбудовані методи (наприклад, `toSorted`, `toReversed`, методи `Set`) його не використовують і завжди повертають базовий тип.

38. Символ існує лише в пам'яті конкретного процесу й не має текстового представлення, яке однозначно відновлюється: `JSON.stringify` пропускає символьні значення в об'єктах і перетворює їх на `null` у масивах, `structuredClone` кидає `DataCloneError`, а при відновленні неможливо отримати той самий символ (новий `Symbol("Active")` — інше значення). Навіть `Symbol.for` відновлюється лише за ключем, тобто фактично зберігати доведеться рядок. Тому символьні константи доречні для внутрішніх станів, протоколів і ключів у межах одного процесу, а для даних, що серіалізуються (API, бази, `localStorage`, повідомлення між воркерами), використовують рядкові перелічення, можливо з картою рядок → символ на межі системи.

39. Один з розв'язків:

   ```js
   class Matrix {
     constructor(rows) {
       this.rows = rows;
     }

     *[Symbol.iterator]() {
       for (const row of this.rows) yield* row;
     }

     [Symbol.toPrimitive](hint) {
       if (hint === "number") return [...this].reduce((a, b) => a + b, 0);
       return this.rows.map((r) => r.join(" ")).join(" | ");
     }

     get [Symbol.toStringTag]() {
       return `Matrix ${this.rows.length}x${this.rows[0]?.length ?? 0}`;
     }
   }

   const m = new Matrix([
     [1, 2],
     [3, 4],
   ]);
   console.log([...m], +m, `${m}`, m > 9, Object.prototype.toString.call(m));
   ```

   Перевірка:

   ```text
   ▶ [ 1, 2, 3, 4 ] 10 1 2 | 3 4 true [object Matrix 2x2]
   ```

40. Один з розв'язків:

   ```js
   const META = Symbol("lib.meta");

   function attachMeta(obj, data) {
     Object.defineProperty(obj, META, { value: { ...getMeta(obj), ...data }, configurable: true });
     return obj;
   }

   function getMeta(obj) {
     return obj[META] ?? {};
   }

   const record = { id: 7, meta: "user field" };
   attachMeta(record, { source: "csv" });
   attachMeta(record, { line: 12 });
   const keys = [];
   for (const k in record) keys.push(k);
   console.log(getMeta(record), record.meta, Object.keys(record), JSON.stringify(record), keys, getMeta({}));
   ```

   Перевірка:

   ```text
   ▶ { source: 'csv', line: 12 } user field [ 'id', 'meta' ] {"id":7,"meta":"user field"} [ 'id', 'meta' ] {}
   ```

41. Один з розв'язків:

   ```js
   function createEnum(names) {
     const e = {};
     for (const name of names) e[name] = Symbol(name);
     const members = Object.values(e);
     const byName = new Map(members.map((s) => [s.description, s]));
     Object.defineProperties(e, {
       values: { value: () => [...members] },
       parse: { value: (name) => byName.get(name) },
       serialize: { value: (sym) => (members.includes(sym) ? sym.description : undefined) },
     });
     return Object.freeze(e);
   }

   const Role = createEnum(["Admin", "Editor", "Viewer"]);
   const user = { name: "Ann", role: Role.Editor };
   const json = JSON.stringify({ ...user, role: Role.serialize(user.role) });
   const restored = JSON.parse(json, (k, v) => (k === "role" ? Role.parse(v) : v));
   console.log(json, restored.role === Role.Editor, Object.keys(Role), Role.values().length, Role.serialize(Symbol("Admin")));
   ```

   Перевірка:

   ```text
   ▶ {"name":"Ann","role":"Editor"} true [ 'Admin', 'Editor', 'Viewer' ] 3 undefined
   ```

42. Один з розв'язків:

   ```js
   class Interval {
     constructor(start, end) {
       this.start = start;
       this.end = end;
     }

     static [Symbol.hasInstance](value) {
       return typeof value?.start === "number" && typeof value?.end === "number" && value.start <= value.end;
     }
   }

   function overlap(a, b) {
     if (!(a instanceof Interval) || !(b instanceof Interval)) throw new TypeError("intervals expected");
     return Math.max(a.start, b.start) <= Math.min(a.end, b.end);
   }

   console.log({ start: 1, end: 5 } instanceof Interval, { start: 5, end: 1 } instanceof Interval, new Interval(0, 0) instanceof Interval);
   console.log(overlap({ start: 1, end: 5 }, new Interval(4, 9)), overlap({ start: 1, end: 2 }, { start: 3, end: 4 }));
   try {
     overlap({ start: 1 }, { start: 0, end: 1 });
   } catch (e) {
     console.log(e.message);
   }
   ```

   Перевірка:

   ```text
   ▶ true false true
   ▶ true false
   ▶ intervals expected
   ```

43. Один з розв'язків:

   ```js
   class Tokens {
     constructor(text) {
       this.items = text.split(/\s+/).filter(Boolean);
     }

     *[Symbol.iterator]() {
       yield* this.items;
     }

     async *[Symbol.asyncIterator]() {
       for (const [i, item] of this.items.entries()) {
         await null;
         yield `${i}:${item}`;
       }
     }
   }

   const tokens = new Tokens("  let x = 42 ");
   const asyncOut = [];
   for await (const t of tokens) asyncOut.push(t);
   console.log([...tokens], asyncOut);
   ```

   Перевірка:

   ```text
   ▶ [ 'let', 'x', '=', '42' ] [ '0:let', '1:x', '2:=', '3:42' ]
   ```

44. Один з розв'язків:

   ```js
   function createSafeProxy(target) {
     return new Proxy(target, {
       get(t, key, receiver) {
         if (typeof key === "symbol" || key in t || key === "toJSON") return Reflect.get(t, key, receiver);
         throw new ReferenceError(`unknown property "${key}"`);
       },
     });
   }

   const settings = createSafeProxy({ theme: "dark", size: 2 });
   console.log(settings.theme, `${settings}`, String(settings), JSON.stringify(settings), Object.keys(settings));
   try {
     settings.colour;
   } catch (e) {
     console.log(e.name, e.message);
   }
   ```

   Перевірка:

   ```text
   ▶ dark [object Object] [object Object] {"theme":"dark","size":2} [ 'theme', 'size' ]
   ▶ ReferenceError unknown property "colour"
   ```

45. Один з розв'язків:

   ```js
   class Version {
     constructor(text) {
       [this.major, this.minor, this.patch] = text.split(".").map(Number);
     }

     [Symbol.toPrimitive](hint) {
       if (hint === "string") return `v${this.major}.${this.minor}.${this.patch}`;
       return this.major * 1e6 + this.minor * 1e3 + this.patch;
     }
   }

   const versions = ["1.10.0", "1.2.3", "2.0.0", "1.2.10"].map((t) => new Version(t));
   console.log(versions.map(String).sort());
   console.log([...versions].sort((a, b) => a - b).map(String));
   console.log(new Version("1.2.10") > new Version("1.2.3"), `${versions[0]}`);
   ```

   Перевірка:

   ```text
   ▶ [ 'v1.10.0', 'v1.2.10', 'v1.2.3', 'v2.0.0' ]
   ▶ [ 'v1.2.3', 'v1.2.10', 'v1.10.0', 'v2.0.0' ]
   ▶ true v1.10.0
   ```

46. Один з розв'язків:

   ```js
   function describeProtocols(value) {
     if (value == null) return [];
     const checks = {
       iterable: Symbol.iterator,
       asyncIterable: Symbol.asyncIterator,
       toPrimitive: Symbol.toPrimitive,
       disposable: Symbol.dispose,
       asyncDisposable: Symbol.asyncDispose,
     };
     const found = Object.entries(checks)
       .filter(([, sym]) => typeof Object(value)[sym] === "function")
       .map(([name]) => name);
     if (typeof Object(value)[Symbol.toStringTag] === "string") found.push("customTag");
     return found;
   }

   const resource = { [Symbol.dispose]() {}, *[Symbol.iterator]() {} };
   console.log(describeProtocols("text"), describeProtocols(new Date()), describeProtocols(new Map()), describeProtocols(resource), describeProtocols(42));
   ```

   Перевірка:

   ```text
   ▶ [ 'iterable' ] [ 'toPrimitive' ] [ 'iterable', 'customTag' ] [ 'iterable', 'disposable' ] []
   ```

47. Один з розв'язків:

   ```js
   class ObservableArray extends Array {
     static get [Symbol.species]() {
       return Array;
     }

     push(...items) {
       ObservableArray.log.push(`push ${items.join(",")}`);
       return super.push(...items);
     }
   }
   ObservableArray.log = [];

   const list = new ObservableArray();
   list.push(1, 2);
   list.push(3);
   const doubled = list.map((x) => x * 2);
   doubled.push(99);
   console.log(list instanceof ObservableArray, doubled instanceof ObservableArray, Array.isArray(doubled), ObservableArray.log, doubled);
   ```

   Перевірка:

   ```text
   ▶ true false true [ 'push 1,2', 'push 3' ] [ 2, 4, 6, 99 ]
   ```

48. Один з розв'язків:

   ```js
   function createRegistryProtocol(name) {
     const key = Symbol.for(name);
     return {
       brand(obj) {
         Object.defineProperty(obj, key, { value: true });
         return obj;
       },
       isBranded: (obj) => obj?.[key] === true,
     };
   }

   const copyA = createRegistryProtocol("mylib.model");
   const copyB = createRegistryProtocol("mylib.model");
   const other = createRegistryProtocol("otherlib.model");
   const model = copyA.brand({ id: 1 });
   console.log(copyB.isBranded(model), other.isBranded(model), copyA.isBranded({ id: 1 }), Object.keys(model), Symbol.keyFor(Object.getOwnPropertySymbols(model)[0]));
   ```

   Перевірка:

   ```text
   ▶ true false false [ 'id' ] mylib.model
   ```

49. Один з розв'язків:

   ```js
   class Fibonacci {
     *[Symbol.iterator]() {
       let [a, b] = [0, 1];
       while (true) {
         yield a;
         [a, b] = [b, a + b];
       }
     }
   }

   function* take(n, iterable) {
     if (n <= 0) return;
     for (const x of iterable) {
       yield x;
       if (--n === 0) return;
     }
   }

   function* filter(pred, iterable) {
     for (const x of iterable) if (pred(x)) yield x;
   }

   console.log([...take(8, filter((x) => x % 2 === 0, new Fibonacci()))], [...take(5, new Fibonacci())], [...take(0, new Fibonacci())]);
   ```

   Перевірка:

   ```text
   ▶ [
   ▶      0,     2,   8,
   ▶     34,   144, 610,
   ▶   2584, 10946
   ▶ ] [ 0, 1, 1, 2, 3 ] []
   ```

50. Один з розв'язків:

   ```js
   function deepCopyWithSymbols(value) {
     if (typeof value !== "object" || value === null) return value;
     const copy = Array.isArray(value) ? [] : Object.create(Object.getPrototypeOf(value));
     for (const key of Reflect.ownKeys(value)) {
       const desc = Object.getOwnPropertyDescriptor(value, key);
       if ("value" in desc) desc.value = deepCopyWithSymbols(desc.value);
       Object.defineProperty(copy, key, desc);
     }
     return copy;
   }

   const tag = Symbol("tag");
   const src = { a: { b: 1, [tag]: "inner" }, [tag]: "outer" };
   Object.defineProperty(src, "hidden", { value: 42, enumerable: false });
   const deep = deepCopyWithSymbols(src);
   const spread = { ...src };
   const cloned = structuredClone(src);
   console.log(deep[tag], deep.a[tag], deep.hidden, deep.a !== src.a);
   console.log(spread[tag], spread.a === src.a, spread.hidden, cloned[tag], cloned.a[tag]);
   ```

   Перевірка:

   ```text
   ▶ outer inner 42 true
   ▶ outer true undefined undefined undefined
   ```

51. `▶ 11 20 ten 10 true`

   `o + ""` теж бере `valueOf`: підказка `"default"`. Рядок «ten» дає лише шаблон або `String(o)`.

52. `▶ string number`

53. Результат:

   ```text
   ▶ No string for you
   ▶ No default for you
   ▶ No number for you
   ```

   Добрий захист для токена: у рядок журналу він не потрапить.

54. `▶ 4`

   Один із реєстру й три звичайні.

55. `▶ +1 -1 caught`

   Закрито лише відкрите.

56. `▶ a cat list of 2 object number`

57. `▶ true false false`

58. `▶ [ 'query', 'closed', 'after' ]`

   Блок не завершиться, доки не закриється ресурс.
