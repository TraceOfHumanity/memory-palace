# Object — колекція властивостей з прототипом

Об'єкт — фундамент JavaScript: масиви, функції, класи, дати, проміси, модулі — усе це об'єкти. Як структура даних об'єкт — це набір **властивостей**: пар «ключ → значення», де ключ — рядок або `Symbol`, а кожна властивість має атрибути (чи можна її змінювати, перелічувати, видаляти). Плюс приховане посилання на **прототип** — інший об'єкт, у якому шукаються властивості, яких немає у власних. Професійне володіння об'єктами — це розуміння всіх трьох шарів: ключі, атрибути властивостей і ланцюжок прототипів, а також того, як V8 перетворює «словник» на швидку структуру з фіксованою формою.

Пов'язані нотатки: [JSON і серіалізація](../../json.md), [Map.md](../Map/Map.md), [Array.md](../Array/Array.md), [Symbol.md](../Symbol/Symbol.md), [Proxy.md](../Proxy/Proxy.md), [prototypal-inheritance.md](../../prototypal-inheritance.md), [this.md](../../this.md), [type-coercion.md](../../type-coercion.md), [03.1-hidden-classes.md](../../../performance/03.1-hidden-classes.md), [03.2-inline-caching.md](../../../performance/03.2-inline-caching.md).

## 1. Створення об'єктів

| Спосіб | Прототип результату | Коли |
|---|---|---|
| літерал `{ a: 1 }` | `Object.prototype` | майже завжди |
| `Object.create(proto, descriptors)` | `proto` | явне наслідування, словник без прототипу |
| `Object.create(null)` | немає | словник без успадкованих ключів |
| `new Class()` / `new Fn()` | `Class.prototype` | об'єкти з поведінкою |
| `Object.fromEntries(iterable)` | `Object.prototype` | з пар `[key, value]`, з `Map` |
| `JSON.parse(text)` | `Object.prototype` | з тексту |
| `structuredClone(obj)` | `Object.prototype` | глибока копія даних |

Літерал підтримує скорочені властивості, обчислювані ключі, методи, геттери й сеттери, spread і спеціальний ключ `__proto__`, що задає прототип.

```js
const field = "score";
const size = 2;
const base = { kind: "base" };
const player = {
  size,
  [field + "Max"]: 100,
  [`level${size}`]: true,
  greet() {
    return `hi from ${this.size}`;
  },
  get double() {
    return this.size * 2;
  },
  set double(v) {
    this.size = v / 2;
  },
  ...{ extra: 1 },
  __proto__: base,
};
player.double = 10;
console.log(player, player.greet(), player.kind);
console.log(Object.getPrototypeOf(player) === base);
```

```text
▶ {
▶   size: 5,
▶   scoreMax: 100,
▶   level2: true,
▶   greet: [Function: greet],
▶   double: [Getter/Setter],
▶   extra: 1
▶ } hi from 5 base
▶ true
```

`Object.create(null)` дає об'єкт без прототипу: у нього немає `toString`, `hasOwnProperty`, `constructor`, тож ключі на кшталт `"constructor"` чи `"__proto__"` — звичайні дані.

```js
const dict = Object.create(null);
dict.constructor = "value";
dict.__proto__ = "also value";
console.log(dict, Object.keys(dict), typeof dict.toString);

const plain = {};
plain.__proto__ = "ignored";
console.log(Object.keys(plain), typeof plain.toString);
```

```text
▶ [Object: null prototype] {
▶   constructor: 'value',
▶   ['__proto__']: 'also value'
▶ } [ 'constructor', '__proto__' ] undefined
▶ [] function
```

## 2. Ключі

Ключ властивості — завжди рядок або `Symbol`. Будь-що інше перетворюється на рядок: числа, `true`, `null`, а об'єкти — на `"[object Object]"`. Тому два різні об'єкти-ключі перезаписують одну властивість — для ключів-об'єктів існує [Map.md](../Map/Map.md).

```js
const store = {};
const a = { id: 1 };
const b = { id: 2 };
store[a] = "first";
store[b] = "second";
store[1] = "number";
store["1"] = "string";
store[null] = "null";
console.log(store, Object.keys(store));
```

```text
▶ { '1': 'string', '[object Object]': 'second', null: 'null' } [ '1', '[object Object]', 'null' ]
```

### Порядок ключів

Власні ключі перелічуються в детермінованому порядку (`Object.keys`, `for...in`, `JSON.stringify`, `Reflect.ownKeys`):

1. ключі-«індекси» (канонічні цілі від `0` до `2^32 - 2`) — за зростанням числового значення;
2. решта рядкових ключів — у порядку додавання;
3. символи — у порядку додавання (лише в `Reflect.ownKeys` і `getOwnPropertySymbols`).

```js
const ordered = { b: 1, 10: "ten", a: 2, 2: "two", [Symbol("s")]: 3, "-1": "neg", "01": "zero-one", 1.5: "frac" };
console.log(Object.keys(ordered));
console.log(Reflect.ownKeys(ordered));
```

```text
▶ [
▶   '2',   '10',
▶   'b',   'a',
▶   '-1',  '01',
▶   '1.5'
▶ ]
▶ [ '2', '10', 'b', 'a', '-1', '01', '1.5', Symbol(s) ]
```

Ключі `"-1"`, `"01"` і `"1.5"` не є канонічними індексами, тому йдуть у порядку додавання. Наслідок: об'єкт не годиться як впорядкований словник з числовими ключами-рядками на кшталт `"007"` чи кодів країн, якщо порядок важливий, — `Map` зберігає порядок вставки для будь-яких ключів.

## 3. Доступ, перевірка, видалення

| Дія | Синтаксис | Примітки |
|---|---|---|
| читання | `obj.key`, `obj["key"]`, `obj[expr]` | відсутня властивість → `undefined` (з пошуком у прототипі) |
| безпечне читання | `obj?.a?.b`, `obj?.[k]`, `fn?.()` | зупиняється на `null`/`undefined` |
| значення за замовчуванням | `obj.x ?? def` | лише для `null`/`undefined`; `\|\|` спрацює ще й на `0`, `""`, `false` |
| чи є властивість | `"key" in obj` | враховує прототип |
| чи є власна | `Object.hasOwn(obj, "key")` | лише власні; працює з `Object.create(null)` |
| видалення | `delete obj.key` | повертає `true` навіть для відсутнього ключа |

```js
const config = { port: 0, host: "", nested: { level: 1 }, maybe: undefined };
console.log(config.port || 3000, config.port ?? 3000, config.host || "localhost", config.host ?? "localhost");
console.log(config.nested?.level, config.missing?.level, config.missing?.deep.deeper, config.nested?.["level"]);
console.log("maybe" in config, config.maybe === undefined, "toString" in config, Object.hasOwn(config, "toString"));
console.log(delete config.port, delete config.nothing, "port" in config);
```

```text
▶ 3000 0 localhost
▶ 1 undefined undefined 1
▶ true true true false
▶ true true false
```

Перевірка `obj.key === undefined` не відрізняє «властивості немає» від «властивість є зі значенням `undefined`». `obj.hasOwnProperty(k)` ламається на об'єктах без прототипу й на об'єктах, де `hasOwnProperty` перевизначено, тому використовують `Object.hasOwn`.

## 4. Атрибути властивостей (дескриптори)

Кожна властивість — це не просто значення, а **дескриптор**. Є два види:

| Вид | Поля |
|---|---|
| data-властивість | `value`, `writable`, `enumerable`, `configurable` |
| accessor-властивість | `get`, `set`, `enumerable`, `configurable` |

- `writable: false` — присвоєння ігнорується (у суворому режимі — `TypeError`);
- `enumerable: false` — властивість не видно в `Object.keys`, `for...in`, `JSON.stringify`, spread;
- `configurable: false` — властивість не можна видалити чи змінити її дескриптор (крім зміни `writable` з `true` на `false` і `value`, поки `writable: true`).

Властивості, створені присвоєнням чи літералом, мають усі три прапорці `true`. Властивості, створені через `Object.defineProperty`, за замовчуванням мають усі прапорці **`false`**.

```js
const product = { name: "Pen" };
Object.defineProperty(product, "id", { value: 42 });
console.log(Object.getOwnPropertyDescriptor(product, "name"));
console.log(Object.getOwnPropertyDescriptor(product, "id"));
console.log(product, Object.keys(product), JSON.stringify(product), product.id);
try {
  product.id = 7;
} catch (e) {
  console.log(e.name, e.message);
}
try {
  delete product.id;
} catch (e) {
  console.log(e.name, e.message);
}
```

```text
▶ { value: 'Pen', writable: true, enumerable: true, configurable: true }
▶ { value: 42, writable: false, enumerable: false, configurable: false }
▶ { name: 'Pen' } [ 'name' ] {"name":"Pen"} 42
▶ TypeError Cannot assign to read only property 'id' of object '#<Object>'
▶ TypeError Cannot delete property 'id' of #<Object>
```

Accessor-властивість обчислюється при кожному читанні. Геттер без сеттера робить властивість доступною лише для читання.

```js
const temperature = { celsius: 20 };
Object.defineProperty(temperature, "fahrenheit", {
  get() {
    return (this.celsius * 9) / 5 + 32;
  },
  set(f) {
    this.celsius = ((f - 32) * 5) / 9;
  },
  enumerable: true,
});
temperature.fahrenheit = 212;
console.log(temperature.celsius, temperature.fahrenheit, Object.keys(temperature));
console.log(Object.getOwnPropertyDescriptors(temperature).fahrenheit.get !== undefined);
```

```text
▶ 100 212 [ 'celsius', 'fahrenheit' ]
▶ true
```

`Object.defineProperties(obj, map)` задає кілька дескрипторів за раз, `Object.getOwnPropertyDescriptors(obj)` повертає всі. Їхня пара — єдиний спосіб скопіювати об'єкт **разом** з геттерами, сеттерами й прапорцями: `Object.create(Object.getPrototypeOf(o), Object.getOwnPropertyDescriptors(o))`.

## 5. Перелік властивостей

| Спосіб | Власні | Успадковані | Не-enumerable | Символи |
|---|---|---|---|---|
| `Object.keys` / `values` / `entries` | так | ні | ні | ні |
| `for...in` | так | так (enumerable) | ні | ні |
| `Object.getOwnPropertyNames` | так | ні | так | ні |
| `Object.getOwnPropertySymbols` | так | ні | так | лише символи |
| `Reflect.ownKeys` | так | ні | так | так |
| `JSON.stringify`, spread, `Object.assign` | так | ні | ні | spread і `assign` — так, JSON — ні |

```js
const parent = { inherited: 1 };
const child = Object.create(parent);
child.own = 2;
child[Symbol("sym")] = 3;
Object.defineProperty(child, "hidden", { value: 4, enumerable: false });

const forIn = [];
for (const k in child) forIn.push(k);
console.log(Object.keys(child), forIn);
console.log(Object.getOwnPropertyNames(child), Object.getOwnPropertySymbols(child).length, Reflect.ownKeys(child).length);
console.log({ ...child }, JSON.stringify(child));
```

```text
▶ [ 'own' ] [ 'own', 'inherited' ]
▶ [ 'own', 'hidden' ] 1 3
▶ { own: 2, Symbol(sym): 3 } {"own":2}
```

`Object.entries` + `Object.fromEntries` — стандартний спосіб «перетворити об'єкт як масив»: відфільтрувати, відобразити, перейменувати ключі.

```js
const prices = { apple: 10, pear: 25, plum: 5 };
const discounted = Object.fromEntries(Object.entries(prices).filter(([, p]) => p >= 10).map(([k, p]) => [k.toUpperCase(), p * 0.9]));
console.log(discounted);
```

```text
▶ { APPLE: 9, PEAR: 22.5 }
```

## 6. Прототипи

Кожен об'єкт має внутрішнє посилання `[[Prototype]]` — на інший об'єкт або `null`. Читання властивості йде вгору ланцюжком, поки властивість не знайдеться або ланцюжок не закінчиться. **Запис** же завжди створює власну властивість (затінює успадковану) — з двома винятками: якщо в прототипі є сеттер, викликається він; якщо в прототипі властивість `writable: false`, запис ігнорується (або `TypeError` у суворому режимі).

```js
const animal = {
  sound: "...",
  speak() {
    return `${this.name} says ${this.sound}`;
  },
  set nickname(v) {
    this._nick = v.toUpperCase();
  },
};
const dog = Object.create(animal);
dog.name = "Rex";
dog.sound = "woof";
dog.nickname = "buddy";
console.log(dog.speak(), animal.sound, Object.keys(dog), dog._nick);

Object.defineProperty(animal, "legs", { value: 4, writable: false });
try {
  dog.legs = 3;
} catch (e) {
  console.log(e.name);
}
console.log(dog.legs, Object.hasOwn(dog, "legs"));
```

```text
▶ Rex says woof ... [ 'name', 'sound', '_nick' ] BUDDY
▶ TypeError
▶ 4 false
```

| Операція | Метод |
|---|---|
| отримати прототип | `Object.getPrototypeOf(o)` |
| змінити прототип | `Object.setPrototypeOf(o, p)` — повільно: скидає оптимізації V8 |
| створити з прототипом | `Object.create(p)` |
| чи є `p` у ланцюжку `o` | `p.isPrototypeOf(o)`, для класів — `o instanceof C` |

`Object.setPrototypeOf` на «живих» об'єктах — антипатерн продуктивності: рушій викидає оптимізований код для всіх місць, де об'єкт використовувався. Прототип задають при створенні. Ланцюжок не може бути циклічним.

```js
const p1 = {};
const p2 = Object.create(p1);
try {
  Object.setPrototypeOf(p1, p2);
} catch (e) {
  console.log(e.name, e.message);
}
console.log(Object.getPrototypeOf(Object.prototype), Object.getPrototypeOf(Object.create(null)));
```

```text
▶ TypeError Cyclic __proto__ value
▶ null null
```

Класи — синтаксис над тим самим механізмом: методи класу лежать у `Class.prototype` (не-enumerable), поля — власні властивості кожного екземпляра. Детально — у [prototypal-inheritance.md](../../prototypal-inheritance.md).

## 7. Незмінність: `preventExtensions`, `seal`, `freeze`

| Метод | Додавати | Видаляти | Змінювати значення | Змінювати дескриптори |
|---|---|---|---|---|
| `Object.preventExtensions` | ні | так | так | так |
| `Object.seal` | ні | ні | так | ні |
| `Object.freeze` | ні | ні | ні | ні |

Усі три **неглибокі**: вкладені об'єкти залишаються змінними. Порушення в несуворому режимі ігноруються мовчки, у суворому (модулі, класи) — `TypeError`. Перевірки: `Object.isExtensible`, `isSealed`, `isFrozen`.

```js
const settings = Object.freeze({ theme: "dark", nested: { size: 1 } });
for (const action of [() => (settings.theme = "light"), () => (settings.extra = 1), () => delete settings.theme]) {
  try {
    action();
  } catch (e) {
    console.log(e.name);
  }
}
settings.nested.size = 99;
console.log(settings, Object.isFrozen(settings), Object.isFrozen(settings.nested));

const sealed = Object.seal({ a: 1 });
sealed.a = 2;
console.log(sealed, Object.isSealed(sealed), Object.isExtensible(sealed));
```

```text
▶ TypeError
▶ TypeError
▶ TypeError
▶ { theme: 'dark', nested: { size: 99 } } true false
▶ { a: 2 } true false
```

Глибоке заморожування — рекурсивний обхід власних значень-об'єктів (з захистом від циклів). `const` не робить об'єкт незмінним: він лише забороняє перепризначити змінну.

## 8. Копіювання і злиття

| Спосіб | Глибина | Геттери | Прототип | Символи | Не-enumerable |
|---|---|---|---|---|---|
| `{ ...obj }` | неглибока | викликаються, копіюється значення | `Object.prototype` | так | ні |
| `Object.assign(target, ...src)` | неглибока | викликаються; на цілі викликаються **сеттери** | цілі | так | ні |
| `structuredClone(obj)` | глибока | значення | втрачається (`Object.prototype`) | ні | ні |
| `JSON.parse(JSON.stringify(obj))` | глибока | значення | втрачається | ні | ні |
| `Object.create(proto, getOwnPropertyDescriptors(obj))` | неглибока | зберігаються як accessor | зберігається | так | так |

```js
class Point {
  constructor(x) {
    this.x = x;
  }
  get double() {
    return this.x * 2;
  }
}
const original = { p: new Point(1), when: new Date(0), list: [1, { deep: true }], missing: undefined, fn() {} };
const spread = { ...original };
const json = JSON.parse(JSON.stringify(original));
const cloned = structuredClone({ ...original, fn: undefined });
console.log(spread.list === original.list, cloned.list === original.list, cloned.list[1] === original.list[1]);
console.log(json.when, typeof json.fn, "missing" in json, json.p);
console.log(cloned.when instanceof Date, cloned.p instanceof Point, cloned.p);
try {
  structuredClone(original);
} catch (e) {
  console.log(e.name);
}
```

```text
▶ true false false
▶ 1970-01-01T00:00:00.000Z undefined false { x: 1 }
▶ true false { x: 1 }
▶ DataCloneError
```

Різниця між spread і `Object.assign`: spread **визначає** нові властивості, а `assign` **присвоює**, тож на цілі спрацьовують сеттери.

```js
const target = {
  set value(v) {
    console.log("setter called with", v);
  },
};
Object.assign(target, { value: 1 });
const viaSpread = { ...target, ...{ value: 2 } };
console.log(Object.getOwnPropertyDescriptor(viaSpread, "value"));
```

```text
▶ setter called with 1
▶ { value: 2, writable: true, enumerable: true, configurable: true }
```

### Глибоке злиття і забруднення прототипу

Рекурсивне злиття даних, що прийшли ззовні (JSON від клієнта), — класичне джерело **prototype pollution**: ключ `"__proto__"` у розібраному JSON — звичайна власна властивість, але при присвоєнні `target["__proto__"]` наївне злиття потрапляє в `Object.prototype` і змінює **всі** об'єкти програми.

```js
function naiveMerge(target, source) {
  for (const key of Object.keys(source)) {
    if (typeof source[key] === "object" && source[key] !== null) {
      target[key] ??= {};
      naiveMerge(target[key], source[key]);
    } else target[key] = source[key];
  }
  return target;
}
const payload = JSON.parse('{"__proto__": {"isAdmin": true}}');
naiveMerge({}, payload);
console.log({}.isAdmin);
delete Object.prototype.isAdmin;
```

```text
▶ true
```

Захист: пропускати ключі `__proto__`, `constructor`, `prototype`; зливати в `Object.create(null)`; перевіряти дані схемою; використовувати `Map` для довільних ключів; або заморозити `Object.prototype` у застосунку.

## 9. Порівняння

Об'єкти порівнюються **за посиланням**: `{} === {}` — `false`. `==` між об'єктами теж порівнює посилання. Рівність за вмістом пишуть самостійно (неглибоку або рекурсивну) або беруть з бібліотеки. `Object.is` порівнює як `===`, але відрізняє `+0` від `-0` і вважає `NaN` рівним собі.

```js
const shallowEqual = (a, b) => {
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => Object.hasOwn(b, k) && Object.is(a[k], b[k]));
};
console.log({} === {}, shallowEqual({ a: 1, b: NaN }, { b: NaN, a: 1 }), shallowEqual({ a: {} }, { a: {} }));
console.log(Object.is(NaN, NaN), NaN === NaN, Object.is(0, -0), 0 === -0);
```

```text
▶ false true false
▶ true false false true
```

## 10. Перетворення на примітив і JSON

Коли об'єкт потрапляє в `+`, шаблонний рядок, порівняння `<` чи `==` з примітивом, рушій викликає `Symbol.toPrimitive(hint)`, а якщо його немає — `valueOf` і `toString` (порядок залежить від підказки `"string"`, `"number"` чи `"default"`). `JSON.stringify` викликає `toJSON`, якщо він є.

```js
const money = {
  amount: 12.5,
  currency: "UAH",
  [Symbol.toPrimitive](hint) {
    return hint === "number" ? this.amount : `${this.amount} ${this.currency}`;
  },
  toJSON() {
    return { value: this.amount * 100, unit: "kop" };
  },
};
console.log(`${money}`, +money, money + "", money * 2, JSON.stringify(money));

const legacy = { valueOf: () => 42, toString: () => "str" };
console.log(legacy + 1, `${legacy}`, String(legacy), legacy > 41);
```

```text
▶ 12.5 UAH 12.5 12.5 UAH 25 {"value":1250,"unit":"kop"}
▶ 43 str str true
```

Детально про перетворення типів — у [type-coercion.md](../../type-coercion.md).

## 11. Об'єкт як словник: `Object` чи `Map`

| Критерій | `Object` | `Map` |
|---|---|---|
| типи ключів | рядки й символи | будь-які, включно з об'єктами |
| успадковані ключі | є (якщо не `Object.create(null)`) | немає |
| порядок | цілі ключі спочатку, потім вставка | вставка |
| розмір | `Object.keys(o).length`, O(n) | `map.size`, O(1) |
| ітерація | через `Object.entries` | напряму `for...of` |
| часте додавання й видалення | повільно (режим словника) | оптимізовано |
| JSON | напряму | через `Object.fromEntries` |
| запис (record) з відомими полями | ідеально | незручно |

Правило: об'єкт — для **записів** (фіксований набір відомих полів: користувач, конфігурація, DTO). `Map` — для **словників** з довільними, динамічними ключами, особливо коли їх багато додають і видаляють. `Object.groupBy` повертає об'єкт з прототипом `null`, `Map.groupBy` — `Map`.

## 12. Як V8 зберігає об'єкти

V8 не зберігає об'єкт як хеш-таблицю. Кожен об'єкт має **форму** (hidden class, map): опис того, які властивості є, у якому порядку їх додавали і за якими зсувами лежать значення. Об'єкти з однаковою історією створення ділять одну форму, а місце виклику, що бачить одну й ту саму форму, кешує зсув (inline cache) і читає властивість за одну інструкцію.

- Додавання властивості переводить об'єкт на нову форму (перехід); **порядок** додавання важливий: `{a, b}` і `{b, a}` — різні форми.
- Властивості, відомі при створенні, лежать **усередині** об'єкта (in-object), пізніше додані — в окремому масиві.
- `delete` (крім останньої доданої властивості) і дуже велика кількість властивостей переводять об'єкт у **режим словника** (dictionary mode): повільніший доступ, без inline-кешів.
- Числові ключі зберігаються окремо, як елементи масиву.

```js
const make = (x, y) => ({ x, y });
const p = make(1, 2);
const q = make(3, 4);
const r = { y: 4, x: 3 };
console.log(%HaveSameMap(p, q), %HaveSameMap(p, r));
const s = make(5, 6);
s.z = 7;
console.log(%HaveSameMap(p, s), %HasFastProperties(s));
delete s.x;
console.log(%HasFastProperties(s));
```

```text
▶ true false
▶ false true
▶ false
```

Практика: ініціалізуйте всі поля в конструкторі чи фабриці в одному порядку, не видаляйте властивості в гарячих об'єктах (присвоюйте `undefined` або використовуйте `Map`), не змінюйте прототип після створення. Детально — у [03.1-hidden-classes.md](../../../performance/03.1-hidden-classes.md).

## 13. Складність

| Операція | Складність |
|---|---|
| читання й запис властивості | O(1) (швидкі властивості з IC), O(1) в середньому (словник) |
| пошук у ланцюжку прототипів | O(глибина ланцюжка) |
| `in`, `Object.hasOwn`, `delete` | O(1) в середньому |
| `Object.keys`, `entries`, `assign`, spread, `freeze` | O(n) |
| `JSON.stringify`, `structuredClone` | O(розміру всього графа) |
| кількість ключів | O(n) через `Object.keys(o).length` |

## 14. Читання й запис по кроках специфікації

За простим `obj.key` стоять два невеликі алгоритми. Напишемо їх самі:

```js
const get = (object, key, receiver = object) => {
  for (let o = object; o !== null; o = Object.getPrototypeOf(o)) {
    const own = Object.getOwnPropertyDescriptor(o, key);
    if (own) return "value" in own ? own.value : own.get?.call(receiver);
  }
  return undefined;
};

const set = (object, key, value, receiver = object) => {
  for (let o = object; o !== null; o = Object.getPrototypeOf(o)) {
    const own = Object.getOwnPropertyDescriptor(o, key);
    if (!own) continue;
    if (!("value" in own)) {
      if (!own.set) return "rejected: no setter";
      own.set.call(receiver, value);
      return "setter called";
    }
    if (!own.writable) return "rejected: not writable";
    break;
  }
  if (Object.hasOwn(receiver, key)) {
    Object.defineProperty(receiver, key, { value });
    return "updated";
  }
  if (!Object.isExtensible(receiver)) return "rejected: not extensible";
  Object.defineProperty(receiver, key, { value, writable: true, enumerable: true, configurable: true });
  return "created";
};

const base = Object.defineProperty({ color: "red", get double() { return this.n * 2; }, set size(v) { this._size = v; } }, "id", { value: 1 });
const child = Object.create(base, { n: { value: 21, writable: true } });
console.log(get(child, "color"), get(child, "double"), get(child, "nothing"));
console.log(set(child, "color", "blue"), "|", base.color, child.color);
console.log(set(child, "size", 5), "|", Object.hasOwn(child, "_size"));
console.log(set(child, "id", 2), "|", set(child, "double", 1), "|", set(child, "n", 3));
console.log(set(Object.freeze({}), "a", 1));
```

```text
▶ red 42 undefined
▶ created | red blue
▶ setter called | true
▶ rejected: not writable | rejected: no setter | updated
▶ rejected: not extensible
```

Що тепер видно:

- **`receiver`** — той, хто ліворуч від крапки. Гетер знайдено в прототипі, а `this` — нащадок. Саме цей параметр має `Reflect.get(target, key, receiver)` ([Proxy.md](../Proxy/Proxy.md)).
- Запис **теж** іде ланцюжком — але лише щоб перевірити, чи нема там сеттера або заборони.
- Властивість лише для читання в прототипі забороняє створити свою в нащадку. Це дивує, та `Object.defineProperty` обходить заборону.
- Кожне «rejected» у строгому режимі стає `TypeError`, у нестрогому — тишею.

## 15. Глибока рівність

`a === b` порівнює, чи це той самий об'єкт. «Однаковий вміст» доводиться визначити самому, і питань тут більше, ніж здається:

```js
const deepEqual = (a, b, seen = new Map()) => {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
  if (seen.get(a) === b) return true;
  seen.set(a, b);
  if (a instanceof Date) return Object.is(a.getTime(), b.getTime());
  if (a instanceof RegExp) return String(a) === String(b);
  if (a instanceof Map) {
    return a.size === b.size && [...a].every(([k, v]) => b.has(k) && deepEqual(v, b.get(k), seen));
  }
  if (a instanceof Set) return a.size === b.size && [...a].every((v) => b.has(v));
  const keys = Reflect.ownKeys(a);
  return keys.length === Reflect.ownKeys(b).length && keys.every((k) => Object.hasOwn(b, k) && deepEqual(a[k], b[k], seen));
};

console.log(deepEqual({ a: 1, b: [1, { c: NaN }] }, { b: [1, { c: NaN }], a: 1 }));
console.log(deepEqual({ a: undefined }, {}), deepEqual([1, , 3], [1, undefined, 3]), deepEqual([], {}));
console.log(deepEqual(new Date(5), new Date(5)), deepEqual(new Map([["a", [1]]]), new Map([["a", [1]]])));
const x = { name: "x" };
x.self = x;
const y = { name: "x" };
y.self = y;
console.log(deepEqual(x, y));
```

```text
▶ true
▶ false false false
▶ true true
▶ true
```

Рішення, які тут довелося прийняти: порядок ключів неважливий; `{ a: undefined }` і `{}` — різні; прототипи мають збігатися; `Set` порівнює елементи за посиланням (порівняти множини об'єктів за вмістом — уже задача на паросполучення). Без `seen` цикл пішов би в нескінченність: якщо пару вже порівнюємо, вважаємо її рівною, доки не доведено інше.

Клас із приватними `#полями` такою функцією не порівняти зовсім: їх не видно. Йому потрібен власний `equals`.

## 16. Глибока копія й граф посилань

Дані рідко є деревом. Два поля можуть вказувати на **той самий** об'єкт, і чесна копія має це зберегти:

```js
const clone = (value, copies = new Map()) => {
  if (typeof value !== "object" || value === null) return value;
  if (copies.has(value)) return copies.get(value);
  if (value instanceof Date) return new Date(value);
  const copy = Array.isArray(value) ? new Array(value.length) : Object.create(Object.getPrototypeOf(value));
  copies.set(value, copy);
  for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if ("value" in descriptor) descriptor.value = clone(descriptor.value, copies);
    Object.defineProperty(copy, key, descriptor);
  }
  return copy;
};

const address = { city: "Kyiv" };
const user = { home: address, work: address, get label() { return `from ${this.home.city}`; } };
user.me = user;
const copy = clone(user);
copy.home.city = "Lviv";
console.log(copy.work.city, copy.me === copy, copy.label, address.city);

const viaJson = JSON.parse(JSON.stringify({ home: address, work: address }));
viaJson.home.city = "Odesa";
console.log(viaJson.work.city);
```

```text
▶ Lviv true from Lviv Kyiv
▶ Kyiv
```

Копію записуємо в `copies` **до** обходу полів. Інакше `user.me` почав би копіювати `user` заново. JSON спільність утратив: одна адреса стала двома, і зміна домашньої не торкнулася робочої.

## 17. Оновити, не змінивши: спільні частини

Незмінне оновлення копіює не все дерево, а лише **шлях** від кореня до зміни. Решта — ті самі об'єкти:

```js
const setIn = (object, [key, ...rest], update) => {
  const value = rest.length ? setIn(object?.[key] ?? {}, rest, update) : update(object?.[key]);
  if (Object.is(value, object?.[key])) return object;
  if (Array.isArray(object)) return object.with(key, value);
  return { ...object, [key]: value };
};

const state = { user: { name: "Ann", tags: ["js"] }, cart: { items: [{ id: 1, count: 1 }] } };
const next = setIn(state, ["cart", "items", 0, "count"], (n) => n + 1);
console.log(next.cart.items[0].count, state.cart.items[0].count);
console.log(next === state, next.cart === state.cart, next.user === state.user);
console.log(setIn(state, ["user", "name"], () => "Ann") === state);
```

```text
▶ 2 1
▶ false false true
▶ true
```

Звідси дешева відповідь на питання «чи змінилося?»: порівняти посилання. `next.user === state.user` означає, що там **нічого** не змінилося на жодній глибині. На цьому стоять React і Redux. Останній рядок — ввічливість: якщо значення те саме, повертаємо старий об'єкт, щоб не викликати зайвих перемалювань.

Шлях тут має бути **ваш**: ключі від користувача спершу перевіряють на `__proto__`, як і в глибокому злитті.

## 18. Форми: як рушій вчиться

Рушій не знає наперед полів об'єкта, тож веде **дерево переходів**: «порожня форма → додали `x` → додали `y`». Змоделюймо:

```js
class Shape {
  static root = new Shape();
  #next = new Map();
  constructor(parent = null, key = null) {
    this.offsets = new Map(parent?.offsets);
    if (key !== null) this.offsets.set(key, this.offsets.size);
  }
  add(key) {
    if (this.offsets.has(key)) return this;
    if (!this.#next.has(key)) this.#next.set(key, new Shape(this, key));
    return this.#next.get(key);
  }
}
const shapeOf = (...keys) => keys.reduce((shape, key) => shape.add(key), Shape.root);

const createReader = (key) => {
  let cachedShape = null;
  let cachedOffset = 0;
  const stats = { hits: 0, misses: 0 };
  return {
    stats,
    read({ shape, slots }) {
      if (shape === cachedShape) stats.hits++;
      else {
        stats.misses++;
        cachedShape = shape;
        cachedOffset = shape.offsets.get(key);
      }
      return slots[cachedOffset];
    },
  };
};
const make = (entries) => ({ shape: shapeOf(...entries.map(([k]) => k)), slots: entries.map(([, v]) => v) });

console.log(shapeOf("x", "y") === shapeOf("x", "y"), shapeOf("x", "y") === shapeOf("y", "x"));
const same = createReader("x");
for (let i = 0; i < 100; i++) same.read(make([["x", i], ["y", 0]]));
const mixed = createReader("x");
for (let i = 0; i < 100; i++) mixed.read(make(i % 2 ? [["x", i], ["y", 0]] : [["y", 0], ["x", i]]));
console.log(same.stats, mixed.stats);
```

```text
▶ true false
▶ { hits: 99, misses: 1 } { hits: 0, misses: 100 }
```

Об'єкт зберігає лише значення, а назви — спільна форма. Місце читання пам'ятає останню форму й зсув: за однакових форм це одне порівняння й одне звертання до пам'яті. Те саме поле в іншому порядку — вже інша форма, і пам'ять щоразу промахується. (Справжній V8 тримає кілька останніх форм, а не одну: [03.2-inline-caching.md](../../../performance/03.2-inline-caching.md).)

## 19. Давні методи прототипу

В `Object.prototype` лежить кілька методів, яких ви не писатимете, але зустрінете в чужому коді й у поясненнях полізаповнень.

```js
const user = Object.defineProperty({ name: "Olena" }, "id", { value: 1 });
console.log(user.propertyIsEnumerable("name"), user.propertyIsEnumerable("id"), user.propertyIsEnumerable("toString"));

const old = {};
old.__defineGetter__("now", () => 42);
old.__defineSetter__("now", (v) => console.log("set", v));
old.now = 5;
console.log(old.now, typeof old.__lookupGetter__("now"), old.__lookupSetter__("nope"));
console.log({}.toLocaleString(), new Date(0).toLocaleString("en-GB", { timeZone: "UTC" }));
```

```text
▶ true false false
▶ set 5
▶ 42 function undefined
▶ [object Object] 01/01/1970, 00:00:00
```

- `propertyIsEnumerable` відповідає на два питання разом: властивість **власна** і **перелічувана**. Саме за цією умовою `Object.keys` вирішує, що показати.
- `__defineGetter__`, `__defineSetter__`, `__lookupGetter__`, `__lookupSetter__` — попередники `defineProperty` і `getOwnPropertyDescriptor`. Відмінність: `__lookup…` шукає і в прототипах.
- `toLocaleString` просто викликає `toString`; зміст йому дають нащадки — `Number`, `Date`, `Array`.

Усі вони зникають в об'єктах без прототипу (`Object.create(null)`), тож перевірка через об'єкт ненадійна: краще `Object.getOwnPropertyDescriptor(o, k)?.enumerable`.

## Кілька способів зрозуміти

**1. Як словник.** Об'єкт — це набір пар «ключ → значення» з ключами-рядками. Ця модель пояснює доступ через `obj[key]`, `Object.entries`, перетворення ключів на рядки і те, чому об'єкт-ключ дає `"[object Object]"`.

**2. Як набір дескрипторів.** Насправді кожна властивість — маленький запис з `value` або `get`/`set` і трьома прапорцями. Ця модель пояснює невидимі властивості, `freeze`, геттери, різницю між spread і `defineProperty` і те, чому `Object.keys` бачить не все.

**3. Як вузол у ланцюжку прототипів.** Об'єкт — це «шар» поверх свого прототипу: власні властивості затінюють успадковані, читання йде вгору, запис залишається внизу. Ця модель пояснює методи класів, `in` проти `hasOwn`, `for...in` і prototype pollution.

**4. Як структура з формою в рушії.** Для V8 об'єкт — це запис фіксованої форми, як `struct` у C, поки ви не почали видаляти властивості чи додавати їх у різному порядку. Ця модель пояснює, чому однаково побудовані об'єкти швидкі, а «словники» з динамічними ключами краще тримати в `Map`.

### Ключовий приклад: злити налаштування — трьома способами

Типові, налаштування команди, налаштування користувача; вкладені мають зливатися, а не затирати одне одного.

```js
const defaults = { theme: "light", editor: { size: 14, wrap: true }, tags: ["base"] };
const user = JSON.parse('{ "editor": { "size": 18 }, "tags": ["mine"], "__proto__": { "admin": true } }');

const shallow = { ...defaults, ...user };
console.log("spread:", shallow.editor, shallow.admin);

const explicit = { ...defaults, ...user, editor: { ...defaults.editor, ...user.editor } };
console.log("explicit:", explicit.editor);

const isPlain = (v) => typeof v === "object" && v !== null && [Object.prototype, null].includes(Object.getPrototypeOf(v));
const merge = (a, b) => {
  const out = { ...a };
  for (const key of Object.keys(b)) {
    if (key === "__proto__") continue;
    if (b[key] === undefined) continue;
    const own = Object.hasOwn(a, key) ? a[key] : undefined;
    out[key] = isPlain(own) && isPlain(b[key]) ? merge(own, b[key]) : b[key];
  }
  return out;
};
const merged = merge(defaults, user);
console.log("merge:", merged, merged.admin, {}.admin);
console.log(defaults.editor.size);
```

```text
▶ spread: { size: 18 } undefined
▶ explicit: { size: 18, wrap: true }
▶ merge: { theme: 'light', editor: { size: 18, wrap: true }, tags: [ 'mine' ] } undefined undefined
▶ 14
```

- **Розгортання** ✓ для плаского об'єкта. Тут `wrap` зник: `editor` замінено цілком.
- **Явно по полях** ✓ — читач бачить форму, TypeScript перевіряє. Найкраще, коли вкладених полів два-три.
- **Рекурсивне злиття** ✓ для довільної глибини, але треба вирішити: масиви зливати чи замінювати, що означає `undefined`, і не пустити `__proto__`.

**Урок:** «злити об'єкти» — не одна операція, а кілька рішень. Що менше загальності, то менше несподіванок.

### Передбачте

1. `Object.keys({ b: 1, 2: 1, a: 1, 1: 1 })`. 2. `const o = Object.create({ list: [] }); o.list.push(1)`. Чи з'явиться в `o` власне поле? 3. `{ ...null, ...undefined, ..."hi" }`.

*Міркування:* 1 — `["1", "2", "b", "a"]`: спершу цілі за зростанням. 2 — ні: читання знайшло масив у прототипі, і змінили його — для всіх. 3 — `{ 0: "h", 1: "i" }`: порожні значення ігноруються, рядок розгортається за індексами.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| об'єкт як ключ іншого об'єкта | ключ стає `"[object Object]"` | `Map` або `WeakMap` |
| `obj.x \|\| def` для чисел і рядків | `0`, `""`, `false` замінюються | `obj.x ?? def` |
| `obj.key === undefined` як перевірка наявності | не відрізняє відсутню й `undefined` | `Object.hasOwn(obj, key)` або `in` |
| `obj.hasOwnProperty(k)` на довільних даних | падає на `Object.create(null)` чи перевизначеному методі | `Object.hasOwn` |
| `for...in` по об'єкту з прототипом | перебирає успадковані enumerable-ключі | `Object.keys` / `entries` |
| `Object.defineProperty` без прапорців | властивість невидима й незмінна | явно `enumerable: true, writable: true, configurable: true` |
| `Object.freeze` як глибоке заморожування | вкладені об'єкти змінні | рекурсивний `deepFreeze` |
| `const obj` як «незмінний» | вміст можна змінювати | `Object.freeze` |
| `{ ...obj }` для глибокої копії | вкладені об'єкти спільні | `structuredClone` |
| `JSON.parse(JSON.stringify(x))` для копіювання | `Date` стає рядком, `undefined` і функції зникають, `Map` стає `{}` | `structuredClone` |
| `structuredClone` об'єкта з методами | `DataCloneError` | клонувати лише дані |
| наївне глибоке злиття JSON від клієнта | prototype pollution | пропускати `__proto__`, `constructor`, `prototype` |
| `delete` у гарячому коді | об'єкт переходить у режим словника | присвоїти `undefined` або `Map` |
| `Object.setPrototypeOf` після створення | деоптимізація | `Object.create(proto)` при створенні |
| `Object.keys(o).length` у циклі | O(n) на кожну ітерацію | лічильник або `Map.size` |
| покладатися на порядок числових ключів-рядків | `"10"` стає перед `"a"` і після `"2"` | `Map` або масив пар |
| `{} === {}` для порівняння | порівнюються посилання | порівняння за вмістом |

## Шпаргалка

```js
{ a, [expr]: v, method() {}, get x() {}, set x(v) {}, ...src, __proto__: proto }
Object.create(proto | null, descriptors)  Object.fromEntries(pairs)  structuredClone(o)
obj?.a?.[k]  obj.x ?? def  "k" in obj  Object.hasOwn(obj, "k")  delete obj.k
Object.keys / values / entries  getOwnPropertyNames  getOwnPropertySymbols  Reflect.ownKeys  for...in (+inherited)
Object.defineProperty(o, k, { value, writable, enumerable, configurable } | { get, set })  getOwnPropertyDescriptor(s)
Object.getPrototypeOf(o)  Object.setPrototypeOf(o, p)  p.isPrototypeOf(o)  o instanceof C
Object.preventExtensions / seal / freeze  isExtensible / isSealed / isFrozen
Object.assign(t, ...s)  { ...a, ...b }  Object.is(a, b)  Object.groupBy(arr, fn)
[Symbol.toPrimitive](hint)  valueOf()  toString()  toJSON()
порядок ключів: цілі ↑, рядки за вставкою, символи за вставкою
```

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що виведе код?

```js
const key = "color";
const obj = { [key]: "red", [`${key}2`]: "blue", key };
console.log(obj);
```

**2.** Що виведе код?

```js
const o = {};
o[1] = "a";
o["1"] = "b";
o[true] = "c";
o[{}] = "d";
o[[1, 2]] = "e";
console.log(Object.keys(o), o[1]);
```

**3.** Що виведе код?

```js
console.log(Object.keys({ z: 1, 2: 1, a: 1, 1: 1, "-5": 1, 10: 1 }));
```

**4.** Що виведе код?

```js
const o = { a: 0, b: "", c: null, d: undefined };
console.log(o.a || 5, o.a ?? 5, o.b || "x", JSON.stringify(o.b ?? "x"), o.c ?? "n", o.d ?? "u", o.e ?? "missing");
```

**5.** Що виведе код?

```js
const o = { inner: { val: 1 } };
console.log(o.inner?.val, o.nope?.val, o.nope?.deep.deeper, o.inner?.["val"], o.method?.());
```

**6.** Що виведе код?

```js
const o = { x: undefined };
console.log("x" in o, Object.hasOwn(o, "x"), o.x === undefined, "y" in o, "toString" in o, Object.hasOwn(o, "toString"));
```

**7.** Що виведе код?

```js
const o = { a: 1 };
const alias = o;
const copy = { ...o };
alias.a = 2;
copy.a = 3;
console.log(o.a, alias.a, copy.a, o === alias, o === copy);
```

**8.** Що виведе код?

```js
const user = {
  first: "Ann",
  last: "Lee",
  get full() {
    return `${this.first} ${this.last}`;
  },
  set full(v) {
    [this.first, this.last] = v.split(" ");
  },
};
user.full = "Bob Ray";
console.log(user.first, user.full, Object.keys(user));
```

### Рівень 2. Дескриптори й перелік

**9.** Що виведе код?

```js
const o = {};
Object.defineProperty(o, "id", { value: 1 });
o.id = 2;
console.log(o.id, Object.keys(o), JSON.stringify(o));
```

**10.** Що виведе код?

```js
const o = { visible: 1 };
Object.defineProperty(o, "hidden", { value: 2, enumerable: false, writable: true, configurable: true });
const forIn = [];
for (const k in o) forIn.push(k);
console.log(Object.keys(o), forIn, Object.getOwnPropertyNames(o), { ...o });
```

**11.** Що виведе код?

```js
const o = { a: 1 };
console.log(Object.getOwnPropertyDescriptor(o, "a"));
Object.defineProperty(o, "a", { enumerable: false });
console.log(Object.getOwnPropertyDescriptor(o, "a"));
```

**12.** Що виведе код?

```js
const o = {};
Object.defineProperty(o, "x", { value: 1, configurable: false, writable: true });
o.x = 5;
console.log(o.x);
Object.defineProperty(o, "x", { writable: false });
Object.defineProperty(o, "x", { enumerable: true });
```

**13.** Що виведе код?

```js
const sym = Symbol("s");
const o = { [sym]: 1, b: 2 };
Object.defineProperty(o, "c", { value: 3 });
console.log(Object.keys(o), Object.getOwnPropertyNames(o), Object.getOwnPropertySymbols(o), Reflect.ownKeys(o), JSON.stringify(o), Object.assign({}, o));
```

**14.** Що виведе код?

```js
let calls = 0;
const src = {
  get now() {
    return ++calls;
  },
};
const a = { ...src };
const b = Object.assign({}, src);
const c = Object.defineProperties({}, Object.getOwnPropertyDescriptors(src));
console.log(a.now, a.now, b.now, c.now, c.now, calls);
```

**15.** Що виведе код?

```js
class A {
  field = 1;
  method() {}
  static s = 2;
}
const a = new A();
console.log(Object.keys(a), Object.getOwnPropertyNames(A.prototype), Object.keys(A), "method" in a, Object.hasOwn(a, "method"));
```

### Рівень 3. Прототипи, незмінність, копіювання

**16.** Що виведе код?

```js
const proto = { greet() { return "hi " + this.name; }, name: "proto" };
const o = Object.create(proto);
console.log(o.greet(), Object.keys(o));
o.name = "own";
console.log(o.greet(), proto.name, Object.keys(o));
delete o.name;
console.log(o.greet());
```

**17.** Що виведе код?

```js
const base = { list: [] };
const a = Object.create(base);
const b = Object.create(base);
a.list.push(1);
b.list = [2];
console.log(base.list, a.list, b.list, Object.hasOwn(a, "list"), Object.hasOwn(b, "list"));
```

**18.** Що виведе код?

```js
const parent = { a: 1 };
const child = Object.create(parent);
child.b = 2;
const keys = [];
for (const k in child) keys.push(k);
console.log(keys, Object.keys(child), JSON.stringify(child), { ...child });
```

**19.** Що виведе код?

```js
const d = Object.create(null);
d.x = 1;
console.log(Object.keys(d), "toString" in d, Object.hasOwn(d, "x"), String(Object.getPrototypeOf(d)));
d.hasOwnProperty("x");
```

**20.** Що виведе код?

```js
const o = Object.freeze({ a: 1, inner: { b: 2 } });
o.inner.b = 3;
console.log(o.inner.b, Object.isFrozen(o), Object.isFrozen(o.inner));
o.a = 2;
```

**21.** Що виведе код?

```js
const s = Object.seal({ a: 1 });
const p = Object.preventExtensions({ a: 1 });
s.a = 2;
delete p.a;
console.log(s, p, Object.isSealed(s), Object.isSealed(p), Object.isFrozen(Object.seal({})));
delete s.a;
```

**22.** Що виведе код?

```js
const src = { d: new Date(0), m: new Map([["k", 1]]), u: undefined, n: NaN, nested: { x: 1 } };
const j = JSON.parse(JSON.stringify(src));
const c = structuredClone(src);
console.log(j, c.d instanceof Date, c.m.get("k"), c.nested === src.nested, Number.isNaN(c.n));
```

**23.** Що виведе код?

```js
class Cat {
  constructor(name) {
    this.name = name;
  }
  meow() {
    return "meow";
  }
}
const c = structuredClone(new Cat("Tom"));
console.log(c, c instanceof Cat, typeof c.meow);
```

**24.** Що виведе код?

```js
const t = {
  _v: 0,
  set v(x) {
    this._v = x * 2;
  },
};
Object.assign(t, { v: 5 });
const s = { ...t, ...{ v: 7 } };
console.log(t._v, s.v, s._v, typeof Object.getOwnPropertyDescriptor(s, "v").set);
```

**25.** Що виведе код?

```js
const merge = (t, s) => {
  for (const k in s) {
    if (typeof s[k] === "object") merge((t[k] ??= {}), s[k]);
    else t[k] = s[k];
  }
  return t;
};
merge({}, JSON.parse('{"__proto__": {"polluted": "yes"}}'));
console.log({}.polluted, Object.prototype.polluted);
delete Object.prototype.polluted;
merge(Object.create(null), JSON.parse('{"__proto__": {"polluted": "yes"}}'));
console.log({}.polluted);
```

### Рівень 4. Порівняння, перетворення, рушій

**26.** Що виведе код?

```js
console.log({} === {}, { a: 1 } == { a: 1 }, Object.is({}, {}), Object.is(NaN, 0 / 0), Object.is(-0, 0), [] == "");
```

**27.** Що виведе код?

```js
const o = {
  valueOf() {
    return 10;
  },
  toString() {
    return "obj";
  },
};
console.log(o + 1, `${o}`, o * 2, String(o), o + "", [o] + "", JSON.stringify({ o }));
```

**28.** Що виведе код?

```js
const price = {
  [Symbol.toPrimitive](hint) {
    return hint === "number" ? 99 : hint === "string" ? "99 UAH" : "default";
  },
};
console.log(+price, `${price}`, price + "", price > 50, String(price));
```

**29.** Що виведе код?

```js
const o = {
  date: new Date(Date.UTC(2026, 0, 1)),
  big: 1n,
  toJSON() {
    return { date: this.date };
  },
};
console.log(JSON.stringify(o), JSON.stringify({ when: new Date(Date.UTC(2026, 0, 1)) }));
JSON.stringify({ big: 1n });
```

**30.** Що виведе код?

```js
const a = { x: 1, y: 2 };
const b = { x: 3, y: 4 };
const c = { y: 5, x: 6 };
const d = { x: 1 };
d.y = 2;
console.log(%HaveSameMap(a, b), %HaveSameMap(a, c), %HaveSameMap(a, d));
delete b.x;
console.log(%HasFastProperties(a), %HasFastProperties(b));
```

**31.** Що виведе код?

```js
const counts = Object.groupBy(["apple", "avocado", "banana", "cherry", "blueberry"], (w) => w[0]);
console.log(Object.keys(counts), counts.b, Object.getPrototypeOf(counts), Object.entries(counts).map(([k, v]) => k + v.length).join(","));
```

### Рівень 5. Питання

**32.** Чим відрізняються `in`, `Object.hasOwn` і перевірка `obj.key !== undefined`?

**33.** Що таке дескриптор властивості і навіщо прапорці `writable`, `enumerable`, `configurable`?

**34.** Чому запис у властивість, успадковану від прототипу, не змінює прототип, і коли це правило порушується?

**35.** Чим відрізняються `Object.freeze`, `Object.seal` і `Object.preventExtensions` і чому всі вони неглибокі?

**36.** Як працює prototype pollution і як від неї захиститися?

**37.** Що таке приховані класи (форми) V8 і як писати код, щоб об'єкти були швидкими?

### Рівень 6. Практика

**38.** Напишіть `deepFreeze(obj)`, що рекурсивно заморожує всі власні значення-об'єкти (включно з символьними ключами й масивами) і не зациклюється на циклічних посиланнях.

**39.** Напишіть `deepEqual(a, b)` для простих даних (примітиви через `Object.is`, масиви, звичайні об'єкти, `Date`), що враховує лише власні enumerable-ключі й не залежить від їхнього порядку.

**40.** Напишіть `get(obj, path, fallback)` і немутуючий `set(obj, path, value)` для шляхів вигляду `"a.b.0.c"`. `set` створює проміжні масиви для числових сегментів, об'єкти — для решти, копіює лише змінені гілки і відмовляється працювати з сегментами `__proto__`, `constructor`, `prototype`.

**41.** Напишіть безпечний `deepMerge(target, ...sources)`, що повертає **новий** об'єкт: звичайні об'єкти зливаються рекурсивно, масиви та інші значення замінюються, небезпечні ключі пропускаються. Перевірте, що вхідні об'єкти не змінилися і `Object.prototype` чистий.

**42.** Напишіть `pick(obj, keys)` і `omit(obj, keys)`, що повертають нові об'єкти лише з власними ключами (включно з символами) і не викликають геттери для пропущених ключів.

**43.** Напишіть `createEnum(...names)`, що повертає заморожений об'єкт, де кожна назва відображається на унікальний `Symbol` з тим самим описом, плюс не-enumerable метод `has(value)`. Перевірте, що `Object.keys` не бачить `has`, а спроба змінити — `TypeError`.

**44.** Напишіть `observable(obj, onChange)` без `Proxy`: для кожної власної data-властивості створіть accessor на новому об'єкті, що зберігає значення в замиканні й викликає `onChange(key, old, value)` при зміні (лише якщо значення справді змінилося за `Object.is`). Нові властивості додавати заборонено (`Object.seal`).

**45.** Напишіть `flattenObject(obj)`, що перетворює вкладений об'єкт на плаский з ключами-шляхами (`{ a: { b: 1 } }` → `{ "a.b": 1 }`), масиви — з індексами, порожні об'єкти й масиви зберігає як значення, і зворотну `unflattenObject`.

**46.** Порахуйте частоти слів двома способами — у звичайному об'єкті й у `Object.create(null)` — і покажіть, чому перший ламається на слові `"constructor"`. Виправте перший варіант через `Object.hasOwn`.

**47.** Напишіть клас `Vector` з методами `add` і `length`, що підтримує `Symbol.toPrimitive` (число — довжина, рядок — `Vector(x, y)`), `toJSON` (масив `[x, y]`) і статичний `fromJSON`. Покажіть порівняння векторів за довжиною через `<` і круговий обмін через JSON.

**48.** Напишіть `cloneWithDescriptors(obj)`, що копіює об'єкт разом з прототипом, геттерами, сеттерами й прапорцями властивостей, і порівняйте з копією через spread для об'єкта з геттером і не-enumerable полем.

**49.** Напишіть `diff(before, after)` для пласких об'єктів, що повертає `{ added, removed, changed }`, де `changed` — об'єкт `{ key: [old, new] }`, а порівняння значень — через `Object.is`.

**50.** Напишіть фабрику `makePoint(x, y)` двома способами: з однаковим порядком полів і з полями в порядку, що залежить від аргументів. Через `%HaveSameMap` покажіть, скільки різних форм отримує масив з 4 точок у кожному випадку.

### Рівень 7. Глибше

**51.** Властивість `id` прототипу лише для читання. Що станеться із записом у нащадка в модулі?

```js
const base = Object.defineProperty({}, "id", { value: 1 });
const child = Object.create(base);
try {
  child.id = 2;
} catch (e) {
  console.log(e.name);
}
Object.defineProperty(child, "id", { value: 2 });
console.log(child.id, base.id);
```

**52.** Чому сеттер у прототипі отримує `this` нащадка?

```js
const base = {
  set v(x) {
    this.stored = x;
  },
};
const child = Object.create(base);
child.v = 5;
console.log(Object.keys(child), Object.keys(base));
```

**53.** Напишіть `getIn(object, path, fallback)`, що не чіпає успадкованого.

```js
const getIn = (o, path, fallback) => {
  for (const key of path) {
    if (o === null || typeof o !== "object" || !Object.hasOwn(o, key)) return fallback;
    o = o[key];
  }
  return o;
};
console.log(
  getIn({ a: [{ b: 0 }] }, ["a", 0, "b"], 9),
  getIn({}, ["constructor", "name"], "none"),
  getIn({ a: null }, ["a", "b"], "none"),
);
```

**54.** Різниця двох об'єктів: додано, прибрано, змінено.

```js
const diff = (a, b) => ({
  added: Object.keys(b).filter((k) => !Object.hasOwn(a, k)),
  removed: Object.keys(a).filter((k) => !Object.hasOwn(b, k)),
  changed: Object.keys(a).filter((k) => Object.hasOwn(b, k) && !Object.is(a[k], b[k])),
});
console.log(diff({ a: 1, b: 2, c: 3 }, { b: 2, c: 4, d: 5 }));
```

**55.** Розгорніть вкладений об'єкт у плаский із ключами через крапку.

```js
const flatten = (o, prefix = "") =>
  Object.entries(o).flatMap(([k, v]) =>
    typeof v === "object" && v !== null && Object.keys(v).length
      ? flatten(v, `${prefix}${k}.`)
      : [[prefix + k, v]],
  );
console.log(Object.fromEntries(flatten({ a: { b: 1, c: { d: 2 } }, e: [3], f: {} })));
```

**56.** Чи є в об'єкті цикл? Спільне посилання циклом не є.

```js
const hasCycle = (value, path = new Set()) => {
  if (typeof value !== "object" || value === null) return false;
  if (path.has(value)) return true;
  path.add(value);
  const found = Object.values(value).some((v) => hasCycle(v, path));
  path.delete(value);
  return found;
};
const shared = {};
const loop = {};
loop.a = { loop };
console.log(hasCycle({ a: shared, b: shared }), hasCycle(loop));
```

**57.** JSON з однаковим текстом для однакового вмісту, хоч який порядок ключів.

```js
const stable = (v) =>
  JSON.stringify(v, (_, x) =>
    x && typeof x === "object" && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)))
      : x,
  );
console.log(
  stable({ b: 1, a: { d: 1, c: 2 } }) === stable({ a: { c: 2, d: 1 }, b: 1 }),
  stable({ b: 1, a: 2 }),
);
```

**58.** Лінива властивість: обчислити раз і запам'ятати.

```js
const lazy = (o, key, compute) =>
  Object.defineProperty(o, key, {
    configurable: true,
    enumerable: true,
    get() {
      const value = compute();
      Object.defineProperty(this, key, { value, writable: true, enumerable: true, configurable: true });
      return value;
    },
  });
let calls = 0;
const o = lazy({}, "data", () => ++calls);
console.log(o.data, o.data, calls);
```

**59.** Чому `deepEqual` через `JSON.stringify` ненадійний? Назвіть чотири причини кодом.

```js
const s = JSON.stringify;
console.log(
  s({ a: 1, b: 2 }) === s({ b: 2, a: 1 }),
  s({ a: undefined }) === s({}),
  s([NaN]) === s([null]),
  s(new Map([[1, 2]])) === s(new Map()),
);
```

**60.** Перейменуйте ключі за таблицею, зберігши порядок.

```js
const rename = (o, names) =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [Object.hasOwn(names, k) ? names[k] : k, v]));
console.log(rename({ first_name: "Ann", age: 5 }, { first_name: "firstName" }));
```

**61.** Чому копія через `{ ...date }` порожня?

```js
console.log({ ...new Date(0) }, { ...new Map([[1, 2]]) }, Object.keys(/a/g));
```

**62.** Що виведе код?

```js
const list = ["a"];
console.log(list.propertyIsEnumerable(0), list.propertyIsEnumerable("length"), "length" in list);
```

### Відповіді

1. `▶ { color: 'red', color2: 'blue', key: 'color' }`

2. `▶ [ '1', 'true', '[object Object]', '1,2' ] b`

3. `▶ [ '1', '2', '10', 'z', 'a', '-5' ]`

4. `▶ 5 0 x "" n u missing`

5. `▶ 1 undefined undefined 1 undefined`

6. `▶ true true true false true false`

7. `▶ 2 2 3 true false`

8. `▶ Bob Bob Ray [ 'first', 'last', 'full' ]`

9. `💥 TypeError: Cannot assign to read only property 'id' of object '#<Object>'`

10. `▶ [ 'visible' ] [ 'visible' ] [ 'visible', 'hidden' ] { visible: 1 }`

11. Результат:

   ```text
   ▶ { value: 1, writable: true, enumerable: true, configurable: true }
   ▶ { value: 1, writable: true, enumerable: false, configurable: true }
   ```

12. Результат:

   ```text
   ▶ 5
   💥 TypeError: Cannot redefine property: x
   ```

13. `▶ [ 'b' ] [ 'b', 'c' ] [ Symbol(s) ] [ 'b', 'c', Symbol(s) ] {"b":2} { b: 2, Symbol(s): 1 }`

14. `▶ 1 1 2 3 4 4`

15. `▶ [ 'field' ] [ 'constructor', 'method' ] [ 's' ] true false`

16. Результат:

   ```text
   ▶ hi proto []
   ▶ hi own proto [ 'name' ]
   ▶ hi proto
   ```

17. `▶ [ 1 ] [ 1 ] [ 2 ] false true`

18. `▶ [ 'b', 'a' ] [ 'b' ] {"b":2} { b: 2 }`

19. Результат:

   ```text
   ▶ [ 'x' ] false true null
   💥 TypeError: d.hasOwnProperty is not a function
   ```

20. Результат:

   ```text
   ▶ 3 true false
   💥 TypeError: Cannot assign to read only property 'a' of object '#<Object>'
   ```

21. Результат:

   ```text
   ▶ { a: 2 } {} true true true
   💥 TypeError: Cannot delete property 'a' of #<Object>
   ```

22. `▶ { d: '1970-01-01T00:00:00.000Z', m: {}, n: null, nested: { x: 1 } } true 1 false true`

23. `▶ { name: 'Tom' } false undefined`

24. `▶ 10 7 10 undefined`

25. Результат:

   ```text
   ▶ yes yes
   ▶ undefined
   ```

26. `▶ false false false true false true`

27. `▶ 11 obj 20 obj 10 obj {"o":{}}`

28. `▶ 99 99 UAH default true 99 UAH`

29. Результат:

   ```text
   ▶ {"date":"2026-01-01T00:00:00.000Z"} {"when":"2026-01-01T00:00:00.000Z"}
   💥 TypeError: Do not know how to serialize a BigInt
   ```

30. Результат:

   ```text
   ▶ true false false
   ▶ true false
   ```

31. `▶ [ 'a', 'b', 'c' ] [ 'banana', 'blueberry' ] null a2,b2,c1`

32. `"key" in obj` перевіряє наявність властивості в об'єкті або будь-де в ланцюжку прототипів, тому `"toString" in {}` дає `true`. `Object.hasOwn(obj, "key")` перевіряє лише власні властивості (і працює для об'єктів без прототипу, на відміну від `obj.hasOwnProperty`). Перевірка `obj.key !== undefined` читає значення: вона не відрізняє «властивості немає» від «властивість є зі значенням `undefined`», шукає в прототипі й викликає геттер. Для словників з даними правильна перевірка — `Object.hasOwn`, для перевірки підтримки методу чи інтерфейсу — `in`.

33. Дескриптор — опис властивості: для data-властивості `value` і `writable`, для accessor — `get` і `set`, плюс для обох `enumerable` і `configurable`. `writable: false` робить значення доступним лише для читання. `enumerable: false` ховає властивість від `Object.keys`, `for...in`, `JSON.stringify` і spread (так сховані методи класів і вбудовані методи прототипів). `configurable: false` забороняє видалення й зміну дескриптора, тобто фіксує властивість назавжди. Присвоєння й літерали створюють властивості з усіма прапорцями `true`, а `Object.defineProperty` — з усіма `false`, тому при `defineProperty` прапорці задають явно. На прапорцях побудовані `freeze`, `seal`, константи бібліотек і приховані службові поля.

34. Читання йде вгору ланцюжком прототипів, а присвоєння `obj.x = v` створює власну властивість `x` в `obj`, яка затінює успадковану: прототип і всі інші об'єкти з ним не змінюються. Винятки: якщо в ланцюжку знайдено accessor-властивість, викликається її сеттер (з `this === obj`); якщо успадкована data-властивість має `writable: false`, присвоєння ігнорується (у суворому режимі — `TypeError`), і власна властивість не створюється. Окремий випадок — зміна вкладеного об'єкта: `obj.list.push(1)` читає успадкований масив і змінює його, тож зміна видна всім об'єктам з цим прототипом. Тому змінювані дані не кладуть у прототип, а ініціалізують у конструкторі.

35. `preventExtensions` забороняє додавати нові властивості; `seal` додатково робить усі властивості `configurable: false` (не можна видаляти й змінювати дескриптори), але значення можна змінювати; `freeze` ще й робить data-властивості `writable: false`. Усі три працюють з власними властивостями одного об'єкта, а значення-об'єкти — окремі об'єкти зі своїми прапорцями, тому вкладені структури залишаються змінними; для глибокої незмінності потрібен рекурсивний обхід. Порушення в несуворому коді ігноруються мовчки, а в модулях і класах кидають `TypeError`. Заморожування не робить об'єкт «повільним» і часто використовується для констант і незмінного стану.

36. `JSON.parse('{"__proto__": {...}}')` створює звичайну власну властивість з ключем `"__proto__"`. Коли наївна функція глибокого злиття чи присвоєння за шляхом (`set(obj, "a.b.c", v)`) робить `target[key] = ...` з `key === "__proto__"`, вона звертається до сеттера `Object.prototype.__proto__` і отримує сам `Object.prototype`, а далі записує туди властивості зловмисника. Після цього кожен об'єкт програми «має» `isAdmin: true` чи інші поля, що ламає перевірки доступу або веде до виконання коду в шаблонізаторах. Захист: пропускати ключі `__proto__`, `constructor`, `prototype`; зливати в `Object.create(null)`; перевіряти вхідні дані схемою; використовувати `Map` для довільних ключів; заморожувати `Object.prototype` у серверних застосунках; запускати Node з `--disable-proto=delete`.

37. V8 описує кожен об'єкт формою: які властивості, в якому порядку додані й за якими зсувами лежать. Об'єкти з однаковою історією створення ділять форму, а кожне місце звернення до властивості кешує форму й зсув (inline cache): якщо форма та сама, читання — одна інструкція. Нова властивість переводить об'єкт на нову форму, різний порядок додавання дає різні форми, а місце звернення, що бачить багато форм, стає поліморфним і повільним. `delete` і величезна кількість ключів переводять об'єкт у режим словника. Тому поля ініціалізують у конструкторі в одному порядку (навіть `null`), не видаляють властивості в гарячих об'єктах, не змінюють прототип після створення, а для словників з динамічними ключами беруть `Map`.

38. Один з розв'язків:

   ```js
   function deepFreeze(obj, seen = new WeakSet()) {
     if (obj === null || typeof obj !== "object" || seen.has(obj)) return obj;
     seen.add(obj);
     for (const key of Reflect.ownKeys(obj)) deepFreeze(obj[key], seen);
     return Object.freeze(obj);
   }

   const sym = Symbol("s");
   const state = { user: { tags: ["a"] }, [sym]: { x: 1 } };
   state.self = state;
   deepFreeze(state);
   console.log(Object.isFrozen(state.user), Object.isFrozen(state.user.tags), Object.isFrozen(state[sym]), Object.isFrozen(state.self));
   try {
     state.user.tags.push("b");
   } catch (e) {
     console.log(e.name);
   }
   ```

   Перевірка:

   ```text
   ▶ true true true true
   ▶ TypeError
   ```

39. Один з розв'язків:

   ```js
   function deepEqual(a, b) {
     if (Object.is(a, b)) return true;
     if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
     if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
     if (a instanceof Date) return a.getTime() === b.getTime();
     const ka = Object.keys(a);
     const kb = Object.keys(b);
     return ka.length === kb.length && ka.every((k) => Object.hasOwn(b, k) && deepEqual(a[k], b[k]));
   }

   console.log(deepEqual({ a: [1, { b: NaN }], d: new Date(5) }, { d: new Date(5), a: [1, { b: NaN }] }));
   console.log(deepEqual([1, 2], { 0: 1, 1: 2, length: 2 }), deepEqual({ a: undefined }, { b: undefined }), deepEqual(0, -0), deepEqual(null, {}));
   ```

   Перевірка:

   ```text
   ▶ true
   ▶ false false false false
   ```

40. Один з розв'язків:

   ```js
   const FORBIDDEN = new Set(["__proto__", "constructor", "prototype"]);

   function get(obj, path, fallback) {
     const value = path.split(".").reduce((cur, key) => (cur == null ? undefined : cur[key]), obj);
     return value === undefined ? fallback : value;
   }

   function set(obj, path, value) {
     const [key, ...rest] = path.split(".");
     if (FORBIDDEN.has(key)) throw new TypeError(`forbidden key: ${key}`);
     const isIndex = /^\d+$/.test(key);
     const base = obj ?? (isIndex ? [] : {});
     const copy = Array.isArray(base) ? [...base] : { ...base };
     copy[key] = rest.length ? set(base[key] ?? (/^\d+$/.test(rest[0]) ? [] : {}), rest.join("."), value) : value;
     return copy;
   }

   const data = { user: { name: "Ann", tags: ["a"] }, other: { untouched: true } };
   const next = set(data, "user.tags.1", "b");
   const created = set({}, "items.0.title", "x");
   console.log(get(next, "user.tags.1"), get(next, "user.age", 18), data.user.tags, next.other === data.other, next.user === data.user);
   console.log(JSON.stringify(created));
   try {
     set({}, "__proto__.polluted", true);
   } catch (e) {
     console.log(e.name, e.message);
   }
   ```

   Перевірка:

   ```text
   ▶ b 18 [ 'a' ] true false
   ▶ {"items":[{"title":"x"}]}
   ▶ TypeError forbidden key: __proto__
   ```

41. Один з розв'язків:

   ```js
   const isPlain = (v) => v !== null && typeof v === "object" && [Object.prototype, null].includes(Object.getPrototypeOf(v));
   const UNSAFE = new Set(["__proto__", "constructor", "prototype"]);

   function deepMerge(target, ...sources) {
     const out = { ...target };
     for (const src of sources) {
       for (const [key, value] of Object.entries(src)) {
         if (UNSAFE.has(key)) continue;
         out[key] = isPlain(value) && isPlain(out[key]) ? deepMerge(out[key], value) : value;
       }
     }
     return out;
   }

   const defaults = { server: { port: 80, tls: { on: false } }, tags: ["a"] };
   const user = JSON.parse('{"server": {"tls": {"on": true}}, "tags": ["b"], "__proto__": {"admin": true}}');
   const merged = deepMerge(defaults, user, { server: { host: "x" } });
   console.log(JSON.stringify(merged), defaults.server.tls.on, {}.admin);
   ```

   Перевірка:

   ```text
   ▶ {"server":{"port":80,"tls":{"on":true},"host":"x"},"tags":["b"]} false undefined
   ```

42. Один з розв'язків:

   ```js
   function pick(obj, keys) {
     return Object.fromEntries(keys.filter((k) => Object.hasOwn(obj, k)).map((k) => [k, obj[k]]));
   }

   function omit(obj, keys) {
     const skip = new Set(keys);
     const out = {};
     for (const k of Reflect.ownKeys(obj)) {
       if (skip.has(k) || !Object.getOwnPropertyDescriptor(obj, k).enumerable) continue;
       out[k] = obj[k];
     }
     return out;
   }

   const sym = Symbol("meta");
   const user = {
     id: 1,
     name: "Ann",
     [sym]: "m",
     get secret() {
       throw new Error("should not be read");
     },
   };
   console.log(pick(user, ["id", "missing", sym]), omit(user, ["secret", "id"]));
   ```

   Перевірка:

   ```text
   ▶ { id: 1, Symbol(meta): 'm' } { name: 'Ann', Symbol(meta): 'm' }
   ```

43. Один з розв'язків:

   ```js
   function createEnum(...names) {
     const e = {};
     for (const name of names) e[name] = Symbol(name);
     const values = new Set(Object.values(e));
     Object.defineProperty(e, "has", { value: (v) => values.has(v) });
     return Object.freeze(e);
   }

   const Status = createEnum("Active", "Blocked");
   console.log(Object.keys(Status), Status.Active.description, Status.has(Status.Blocked), Status.has(Symbol("Active")));
   try {
     Status.Active = 1;
   } catch (e) {
     console.log(e.name);
   }
   ```

   Перевірка:

   ```text
   ▶ [ 'Active', 'Blocked' ] Active true false
   ▶ TypeError
   ```

44. Один з розв'язків:

   ```js
   function observable(obj, onChange) {
     const out = {};
     for (const key of Object.keys(obj)) {
       let current = obj[key];
       Object.defineProperty(out, key, {
         enumerable: true,
         get: () => current,
         set: (value) => {
           if (Object.is(current, value)) return;
           const old = current;
           current = value;
           onChange(key, old, value);
         },
       });
     }
     return Object.seal(out);
   }

   const log = [];
   const model = observable({ count: 0, title: "a" }, (k, o, n) => log.push(`${k}: ${o} → ${n}`));
   model.count = 1;
   model.count = 1;
   model.title = "b";
   try {
     model.extra = 1;
   } catch (e) {
     log.push(e.name);
   }
   console.log(log, JSON.stringify(model));
   ```

   Перевірка:

   ```text
   ▶ [ 'count: 0 → 1', 'title: a → b', 'TypeError' ] {"count":1,"title":"b"}
   ```

45. Один з розв'язків:

   ```js
   function flattenObject(obj, prefix = "", out = {}) {
     for (const [k, v] of Object.entries(obj)) {
       const path = prefix ? `${prefix}.${k}` : k;
       if (v !== null && typeof v === "object" && Object.keys(v).length > 0) flattenObject(v, path, out);
       else out[path] = v;
     }
     return out;
   }

   function unflattenObject(flat) {
     const root = {};
     for (const [path, value] of Object.entries(flat)) {
       const keys = path.split(".");
       let cur = root;
       keys.forEach((k, i) => {
         if (i === keys.length - 1) cur[k] = value;
         else cur = cur[k] ??= /^\d+$/.test(keys[i + 1]) ? [] : {};
       });
     }
     return root;
   }

   const nested = { user: { name: "Ann", tags: ["x", "y"], meta: {} }, active: true };
   const flat = flattenObject(nested);
   console.log(flat);
   console.log(JSON.stringify(unflattenObject(flat)) === JSON.stringify(nested));
   ```

   Перевірка:

   ```text
   ▶ {
   ▶   'user.name': 'Ann',
   ▶   'user.tags.0': 'x',
   ▶   'user.tags.1': 'y',
   ▶   'user.meta': {},
   ▶   active: true
   ▶ }
   ▶ true
   ```

46. Один з розв'язків:

   ```js
   const words = ["toString", "a", "constructor", "a"];

   const plain = {};
   for (const w of words) plain[w] = (plain[w] || 0) + 1;

   const dict = Object.create(null);
   for (const w of words) dict[w] = (dict[w] || 0) + 1;

   const fixed = {};
   for (const w of words) fixed[w] = (Object.hasOwn(fixed, w) ? fixed[w] : 0) + 1;

   console.log(typeof plain.constructor, String(plain.toString).slice(0, 30));
   console.log(dict);
   console.log(fixed);
   ```

   Перевірка:

   ```text
   ▶ string function toString() { [native
   ▶ [Object: null prototype] { toString: 1, a: 2, constructor: 1 }
   ▶ { toString: 1, a: 2, constructor: 1 }
   ```

47. Один з розв'язків:

   ```js
   class Vector {
     constructor(x, y) {
       this.x = x;
       this.y = y;
     }

     add(other) {
       return new Vector(this.x + other.x, this.y + other.y);
     }

     get length() {
       return Math.hypot(this.x, this.y);
     }

     [Symbol.toPrimitive](hint) {
       return hint === "number" ? this.length : `Vector(${this.x}, ${this.y})`;
     }

     toJSON() {
       return [this.x, this.y];
     }

     static fromJSON(json) {
       const [x, y] = JSON.parse(json);
       return new Vector(x, y);
     }
   }

   const a = new Vector(3, 4);
   const b = new Vector(1, 1);
   console.log(`${a}`, +a, a > b, `${a.add(b)}`);
   const json = JSON.stringify({ a });
   console.log(json, Vector.fromJSON(JSON.stringify(a)) instanceof Vector);
   ```

   Перевірка:

   ```text
   ▶ Vector(3, 4) 5 true Vector(4, 5)
   ▶ {"a":[3,4]} true
   ```

48. Один з розв'язків:

   ```js
   function cloneWithDescriptors(obj) {
     return Object.create(Object.getPrototypeOf(obj), Object.getOwnPropertyDescriptors(obj));
   }

   class Account {
     constructor() {
       this.balance = 10;
       Object.defineProperty(this, "id", { value: "acc-1", enumerable: false });
     }
     get doubled() {
       return this.balance * 2;
     }
   }
   const acc = new Account();
   Object.defineProperty(acc, "live", { get: () => Date.now() > 0, enumerable: true });
   const full = cloneWithDescriptors(acc);
   const spread = { ...acc };
   console.log(full instanceof Account, full.id, full.doubled, typeof Object.getOwnPropertyDescriptor(full, "live").get);
   console.log(spread instanceof Account, spread.id, spread.doubled, typeof Object.getOwnPropertyDescriptor(spread, "live").get);
   ```

   Перевірка:

   ```text
   ▶ true acc-1 20 function
   ▶ false undefined undefined undefined
   ```

49. Один з розв'язків:

   ```js
   function diff(before, after) {
     const added = {};
     const removed = {};
     const changed = {};
     for (const k of Object.keys(after)) {
       if (!Object.hasOwn(before, k)) added[k] = after[k];
       else if (!Object.is(before[k], after[k])) changed[k] = [before[k], after[k]];
     }
     for (const k of Object.keys(before)) if (!Object.hasOwn(after, k)) removed[k] = before[k];
     return { added, removed, changed };
   }

   console.log(diff({ a: 1, b: 2, c: NaN, z: 0 }, { a: 1, b: 3, c: NaN, d: 4, z: -0 }));
   ```

   Перевірка:

   ```text
   ▶ {
   ▶   added: { d: 4 },
   ▶   removed: {},
   ▶   changed: { b: [ 2, 3 ], z: [ 0, -0 ] }
   ▶ }
   ```

50. Один з розв'язків:

   ```js
   const stable = (x, y) => ({ x, y });
   const unstable = (x, y) => {
     const p = {};
     if (x > y) {
       p.x = x;
       p.y = y;
     } else {
       p.y = y;
       p.x = x;
     }
     return p;
   };

   const countShapes = (points) => {
     const reps = [];
     for (const p of points) if (!reps.some((r) => %HaveSameMap(r, p))) reps.push(p);
     return reps.length;
   };

   const args = [
     [1, 2],
     [3, 1],
     [5, 9],
     [8, 2],
   ];
   console.log("stable:", countShapes(args.map(([x, y]) => stable(x, y))));
   console.log("unstable:", countShapes(args.map(([x, y]) => unstable(x, y))));
   ```

   Перевірка:

   ```text
   ▶ stable: 1
   ▶ unstable: 2
   ```

51. Результат:

   ```text
   ▶ TypeError
   ▶ 2 1
   ```

52. `▶ [ 'stored' ] [ 'v' ]`

   Сеттер викликають із `receiver` — об'єктом ліворуч від крапки, а не з тим, де його знайшли.

53. `▶ 0 none none`

54. `▶ { added: [ 'd' ], removed: [ 'a' ], changed: [ 'c' ] }`

55. `▶ { 'a.b': 1, 'a.c.d': 2, 'e.0': 3, f: {} }`

56. `▶ false true`

   `path` містить лише предків: виходячи з вузла, прибираємо його.

57. `▶ true {"a":2,"b":1}`

   Годиться як ключ кеша чи вхід для підпису.

58. `▶ 1 1 1`

59. `▶ false true true true`

   Різний порядок ключів дає хибне «різні»; решта три — хибне «однакові». На циклі він ще й падає.

60. `▶ { firstName: 'Ann', age: 5 }`

61. `▶ {} {} []`

   Значення `Date`, `Map` та `RegExp` лежить у внутрішній комірці, а не у властивостях. Тож копіювати нема чого.

62. `▶ true false true`

   `length` — власна властивість масиву, але неперелічувана, тому її немає в `Object.keys` і `for...in`.
