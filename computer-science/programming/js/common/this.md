# this — контекст виклику функції

`this` — найвідоміша пастка JavaScript, хоча правило одне й коротке: **це прихований аргумент**. Функція `greet(text)` насправді приймає два значення: `text` у дужках і `this` — «того, хто зліва від крапки». Забули крапку — забули передати аргумент. Уся плутанина звідси.

Пов'язані нотатки: [[Функції у JavaScript — зміст]], [[02 Області видимості|Області видимості]], [closures.md](closures.md), [callbacks.md](callbacks/callbacks.md), [prototypal-inheritance.md](prototypal-inheritance.md), [Proxy.md](data-structures/Proxy/Proxy.md), [декоратор](../patterns/decorator.md).

Приклади — файли CommonJS у Node.js **без** strict mode, якщо не сказано інше.

---

## 1. Головне правило

`this` у звичайній функції визначає **не місце, де її написано** (так працюють змінні), а те, **як її викликали**. Одна функція в різних викликах бачить різний `this`.

```js
function whoIsThis() {
  return this;
}
const a = { name: 'A', whoIsThis };
const b = { name: 'B', whoIsThis };
const detached = a.whoIsThis;

console.log(a.whoIsThis().name);
console.log(b.whoIsThis().name);
console.log(detached() === globalThis);
```

```
A
B
true
```

Функція **не належить** об'єктові. В `a` і `b` лежать посилання на ту саму функцію, і вона нічого не знає про жодного з них.

## 2. Чотири правила за пріоритетом

Перевіряйте згори вниз — перше, що підходить, вирішує:

| № | Правило | Виклик | `this` |
|---|---|---|---|
| 1 | **new** | `new Fn()` | новий об'єкт |
| 2 | **явне** | `fn.call(x)`, `fn.apply(x)`, прив'язана `bind(x)` | `x` |
| 3 | **неявне** | `obj.fn()` | `obj` |
| 4 | **за замовчуванням** | `fn()` | `undefined` (strict) або `globalThis` |

Стрілкові функції поза таблицею: у них `this` **немає зовсім** (розділ 7).

## 3. Звичайний виклик `fn()`

```js
function sloppy() {
  return this === globalThis;
}
function strict() {
  'use strict';
  return this;
}
console.log(sloppy(), strict());
```

```
true undefined
```

Strict mode діє в ES-модулях, у **тілах класів** і там, де написано `'use strict'`. Вирішує режим самої функції — де її **написано**, а не звідки викликали.

Навіщо два режими? Старий мовчки підставляв глобальний об'єкт, і `this.count++` тихо псував чужі дані. Strict перетворює тиху помилку на гучну.

## 4. Виклик як метод `obj.method()`

`this` — об'єкт безпосередньо **зліва від останньої крапки** (чи квадратних дужок).

```js
const outer = {
  name: 'outer',
  inner: {
    name: 'inner',
    greet() {
      return this.name;
    },
  },
};
console.log(outer.inner.greet());
console.log(outer['inner']['greet']());
console.log(outer.inner?.greet?.());

const list = [function () { return this.length; }, 'x', 'y'];
console.log(list[0]());
```

```
inner
inner
inner
3
```

Останній рядок не жарт: `list[0]()` — теж виклик методу, і `this` там — масив.

### 4.1. «Відірваний» метод

```js
const counter = {
  count: 0,
  increment() {
    this.count++;
    return this.count;
  },
};
const { increment } = counter;

console.log(counter.increment());
console.log(increment());
console.log(counter.count);
delete globalThis.count;
```

```
1
NaN
1
```

`NaN`, бо рядок порахував `undefined + 1` на глобальному об'єкті. Метод відривається щоразу, коли його **прочитали, але не викликали тут же**:

- `const f = obj.method`, `const { method } = obj`;
- `setTimeout(obj.method)`, `button.addEventListener('click', obj.method)`;
- `promise.then(obj.method)`, `items.map(obj.method)`;
- `<button onClick={this.save}>` у класовому компоненті React.

### 4.2. Чому так: посилання

Вираз `obj.method` дає не просто функцію, а **посилання** — пару «об'єкт + ім'я». Виклик дістає з неї обидві частини. Щойно посилання перетворилося на значення, об'єкт загублено:

```js
'use strict';
const o = {
  m() {
    return this === o;
  },
};
console.log(o.m());
console.log((o.m)());
console.log((0, o.m)());
console.log((o.m || null)());
console.log((o.copy = o.m)());
```

```
true
true
false
false
false
```

Дужки самі по собі посилання зберігають, а кома, `||` і присвоєння — ні. Звідси дивне `(0, module.fn)()` у зібраному коді: так компілятор **навмисне** не передає модуль як `this`.

## 5. `call`, `apply`, `bind`

```js
function introduce(greeting, mark) {
  return `${greeting}, I am ${this.name}${mark}`;
}
const maria = { name: 'Maria' };
const ivan = { name: 'Ivan' };

console.log(introduce.call(maria, 'Hi', '!'));
console.log(introduce.apply(ivan, ['Hello', '.']));

const asMaria = introduce.bind(maria, 'Hey');
console.log(asMaria('!!!'));
console.log(asMaria.call(ivan, '?'));
console.log(asMaria.name, introduce.length, asMaria.length);
```

```
Hi, I am Maria!
Hello, I am Ivan.
Hey, I am Maria!!!
Hey, I am Maria?
bound introduce 2 1
```

- `call` — аргументи через кому, `apply` — масивом (сьогодні `fn.call(x, ...args)`).
- `bind` **не викликає**, а повертає нову функцію. Перша прив'язка остаточна: ні `call`, ні другий `bind` її не змінять.
- `bind` фіксує й перші аргументи.
- Кожен `bind` — **нова** функція: `removeEventListener('click', obj.m.bind(obj))` нічого не зніме.

### 5.1. Що стається зі значенням `this`

```js
function sloppy() {
  return this === globalThis ? 'globalThis' : typeof this;
}
function strict() {
  'use strict';
  return this === null ? 'null' : typeof this;
}
for (const value of [5, 'text', null, undefined]) console.log(String(value).padEnd(9), sloppy.call(value).padEnd(10), strict.call(value));
```

```
5         object     number
text      object     string
null      globalThis null
undefined globalThis undefined
```

Без strict примітиви загортають в об'єкт, а `null` і `undefined` замінюють на глобальний об'єкт. Strict передає як є.

### 5.2. Позичити метод

Багатьом вбудованим методам байдуже до типу `this` — досить `length` та індексів.

```js
const arrayLike = { 0: 'a', 1: 'b', length: 2 };
console.log(Array.prototype.map.call(arrayLike, (x) => x.toUpperCase()));
console.log(Array.prototype.join.call('abc', '-'));
console.log(Object.prototype.toString.call(null), Object.prototype.toString.call([]));
console.log(Object.hasOwn({ hasOwnProperty: 1 }, 'hasOwnProperty'));
```

```
[ 'A', 'B' ]
a-b-c
[object Null] [object Array]
true
```

А `Map`, `Date`, приватні поля й браузерні об'єкти мають **внутрішні комірки** й чужого `this` не приймуть (розділ 11).

## 6. `new`

`new Fn(x)` робить чотири кроки: створює порожній об'єкт → ставить йому прототип `Fn.prototype` → викликає `Fn` із цим об'єктом як `this` → повертає його, якщо `Fn` не повернула **інший об'єкт**.

```js
function Cat(name) {
  this.name = name;
}
function Explicit() {
  this.value = 'lost';
  return { value: 'returned' };
}
function Primitive() {
  this.value = 'kept';
  return 42;
}
console.log(new Cat('Tom').name, new Explicit().value, new Primitive().value);

const Bound = Cat.bind({ name: 'ignored' });
console.log(new Bound('Kit').name);

Cat('Leak');
console.log(globalThis.name);
delete globalThis.name;

function Safe(name) {
  if (!new.target) return new Safe(name);
  this.name = name;
}
console.log(Safe('Rex').name);

class Dog {}
try {
  Dog();
} catch (error) {
  console.log(error.message);
}
```

```
Tom returned kept
Kit
Leak
Rex
Class constructor Dog cannot be invoked without 'new'
```

`new` сильніший навіть за `bind`: об'єкт із `bind` проігноровано, а зафіксовані аргументи лишилися б. Забутий `new` у старих конструкторах «протікає» в глобальний об'єкт — клас такого не дозволить.

## 7. Стрілкові функції

Стрілка **не має власного** `this`. Слово `this` у ній — звичайна змінна, яку шукають назовні, як у замиканні. Тому `call`, `apply`, `bind` її не змінюють, а `new` неможливий. Так само немає `arguments`, `super` і `new.target`.

```js
const timer = {
  label: 'tea',
  regular() {
    return [1].map(function () {
      return this === globalThis;
    })[0];
  },
  arrow() {
    return [1].map(() => this.label)[0];
  },
  old() {
    const self = this;
    return [1].map(function () {
      return self.label;
    })[0];
  },
  forced() {
    return (() => this.label).call({ label: 'other' });
  },
};
console.log(timer.regular(), timer.arrow(), timer.old(), timer.forced());
```

```
true tea tea tea
```

### 7.1. Коли стрілка шкодить

**Фігурні дужки об'єкта — не область видимості.** Стрілка-метод бере `this` звідти, де написано **весь об'єкт**:

```js
const user = {
  name: 'Oleh',
  greet: () => this.name,
  self: this,
};
console.log(user.greet());
console.log(user.self === module.exports);
```

```
undefined
true
```

| Стрілка — так | Звичайна — так |
|---|---|
| колбек у методі | метод об'єкта й класу |
| `then`, `map`, `setTimeout` | метод на прототипі |
| поле класу для обробника | обробник, що читає `this` як елемент |
| | функція, яку викликатимуть через `new` |

## 8. Класи

- Тіло класу завжди strict: відірваний метод дістає `undefined`.
- **Статичний** метод: `this` — сам клас (або нащадок, через який викликали).
- **Поле** класу `x = …` обчислюється для кожного екземпляра: `this` — екземпляр. **Статичне поле** й блок `static {}` — `this` дорівнює класові.
- Обчислене ім'я `[this.key]() {}` виконується **зовні**: там `this` — навколишній.

```js
class Wallet {
  static currency = 'UAH';
  static label = `${this.name} in ${this.currency}`;
  static create(...args) {
    return new this(...args);
  }
  #balance;
  double = this.initial() * 2;
  constructor(balance = 0) {
    this.#balance = balance;
  }
  initial() {
    return 10;
  }
  get balance() {
    return this.#balance;
  }
  static isWallet(value) {
    return #balance in value;
  }
}
class Savings extends Wallet {}

console.log(Wallet.label);
console.log(Savings.create(5).constructor.name, Savings.create(5).balance);
console.log(new Wallet().double, Wallet.isWallet({}));

const { create } = Wallet;
try {
  create();
} catch (error) {
  console.log(error.message);
}
```

```
Wallet in UAH
Savings 5
20 false
this is not a constructor
```

### 8.1. Поле зі стрілкою — «автоприв'язаний» метод

```js
class Button {
  label = 'Save';
  loose() {
    return this?.label;
  }
  tied = () => this.label;
}
const first = new Button();
const second = new Button();
const { loose, tied } = first;

console.log(loose(), tied());
console.log(first.loose === second.loose, first.tied === second.tied);
console.log('loose' in Button.prototype, 'tied' in Button.prototype);
```

```
undefined Save
true false
true false
```

Ціна: окрема функція в кожному екземплярі, її нема на прототипі — а отже, `super.tied()` у нащадку не спрацює, і підмінити її на прототипі в тесті не вийде.

### 8.2. Нащадки, `super` і порядок

У класі-нащадку `this` **не існує**, доки не відпрацює `super()`: об'єкт створює **базовий** клас.

```js
class Base {
  name = 'base field';
  constructor() {
    this.setup();
  }
  setup() {}
  who() {
    return `Base ${this.name}`;
  }
}
class Child extends Base {
  name = 'child field';
  constructor() {
    try {
      this.name;
    } catch (error) {
      console.log(error.name);
    }
    super();
  }
  setup() {
    console.log('in setup:', this.name);
  }
  who() {
    return `Child > ${super.who()}`;
  }
}
console.log(new Child().who());
```

```
ReferenceError
in setup: base field
Child > Base child field
```

Два уроки:

- `super.who()` шукає метод **у предка**, а `this` лишає **тим самим**. Тому `Base` надрукував поле нащадка.
- Метод, викликаний із конструктора предка, бачить об'єкт **недобудованим**: поля нащадка ще не з'явилися. Не викликайте з конструктора методів, які можна перевизначити.

`super` прив'язано до місця, де метод **написано** (внутрішня комірка `[[HomeObject]]`), і скопійований метод звертатиметься до старого предка.

## 9. Пріоритет правил

`new` > `bind` > `obj.method()` > `fn()`, а стрілка — поза чергою.

```js
function show() {
  return this.label;
}
const object = { label: 'object', show, bound: show.bind({ label: 'bound' }) };
console.log(object.show());
console.log(object.show.call({ label: 'call' }));
console.log(object.bound());
console.log(object.bound.call({ label: 'call' }));
```

```
object
call
bound
bound
```

## 10. Гетери, прототипи, `Proxy`

Шукаючи властивість, рушій піднімається прототипами, але `this` лишається **тим, з кого почали**. Його звуть **receiver**.

```js
const parent = {
  first: 'Parent',
  get full() {
    return `${this.first} Smith`;
  },
  rename(value) {
    this.first = value;
  },
};
const child = Object.create(parent, { first: { value: 'Child', writable: true, enumerable: true } });

console.log(child.full);
child.rename('Kid');
console.log(child.full, '|', parent.full);
console.log(Reflect.get(parent, 'full', { first: 'Receiver' }));

const map = new Map([['a', 1]]);
const broken = new Proxy(map, {});
try {
  broken.get('a');
} catch (error) {
  console.log(error.message);
}
const working = new Proxy(map, {
  get(target, key) {
    const value = Reflect.get(target, key, target);
    return typeof value === 'function' ? value.bind(target) : value;
  },
});
console.log(working.get('a'), working.size);
```

```
Child Smith
Kid Smith | Parent Smith
Receiver Smith
Method Map.prototype.get called on incompatible receiver #<Map>
1 1
```

Крізь `Proxy` методи викликаються з `this === proxy`, а він не має внутрішніх комірок `Map`. Та сама біда з приватними полями `#x`.

## 11. Колбеки: вирішує той, хто викликає

| Хто викликає | `this` у звичайній функції |
|---|---|
| `map`, `filter`, `forEach`, `find`, `some` | другий аргумент `thisArg`, інакше за замовчуванням |
| `reduce`, `sort`, `then`, `queueMicrotask` | за замовчуванням |
| `setTimeout` у браузері | `window` — **навіть у strict** |
| `setTimeout` у Node | об'єкт `Timeout` |
| `addEventListener(…, fn)` | елемент (`event.currentTarget`) |
| `addEventListener(…, obj)` | сам `obj`: викликається `obj.handleEvent(event)` |
| `onclick="…"` у HTML | елемент |
| `EventEmitter` у Node | емітер |
| Методи вебкомпонента | сам елемент |

```js
const { EventEmitter } = require('node:events');
const scale = { k: 10 };
console.log([1, 2].map(function (x) {
  return x * this.k;
}, scale));

const emitter = new EventEmitter();
emitter.on('save', function () {
  console.log('emitter:', this === emitter);
});
emitter.emit('save');

setTimeout(function () {
  console.log('timer:', this.constructor.name);
});
Promise.resolve().then(function () {
  console.log('promise:', this === globalThis);
});
```

```
[ 10, 20 ]
emitter: true
promise: true
timer: Timeout
```

**Об'єкт-слухач** — напівзабутий, але гарний спосіб не прив'язувати нічого:

```js
class Menu {
  constructor(element) {
    this.element = element;
    element.addEventListener('click', this);
    element.addEventListener('keydown', this);
  }
  handleEvent(event) {
    if (event.type === 'click') this.toggle();
    if (event.type === 'keydown' && event.key === 'Escape') this.close();
  }
  destroy() {
    this.element.removeEventListener('click', this);
    this.element.removeEventListener('keydown', this);
  }
  toggle() {
    this.element.toggleAttribute('open');
  }
  close() {
    this.element.removeAttribute('open');
  }
}
```

**«Illegal invocation».** `const { querySelector } = document; querySelector('a')` кидає `TypeError`: браузерна функція перевіряє, що `this` — справжній документ. Те саме з `localStorage.getItem` та `api.fetch(…)`, якщо `fetch` поклали властивістю у свій об'єкт. Ліки: `document.querySelector.bind(document)` або `(...args) => fetch(...args)`. А `console.log` відривати можна.

## 12. Верхній рівень і `globalThis`

| Де | `this` |
|---|---|
| ES-модуль | `undefined` |
| файл CommonJS | `module.exports` |
| класичний `<script>` | `window` |
| Web Worker | `self` |

`globalThis` — одне ім'я глобального об'єкта для всіх середовищ. Модуль CommonJS насправді обгорнуто у функцію, яку Node викликає з `this = module.exports`.

```js
console.log(this === module.exports, this === globalThis);
const inFunction = function () {
  return this === globalThis;
};
console.log(inFunction());
console.log((0, eval)('this') === globalThis, new Function('return this')() === globalThis);
```

```
true false
true
true true
```

## 13. Генератори, `async`, параметри, шаблони

`await` і `yield` нічого не міняють: `this` визначено в мить виклику й збережено до кінця.

```js
const service = {
  name: 'api',
  async load() {
    await null;
    return this.name;
  },
  *pages() {
    yield this.name;
    yield* [1, 2].map((n) => `${this.name}/${n}`);
  },
  greet(text = this.name) {
    return text;
  },
  tag(strings, value) {
    return `${this.name}:${strings.raw.join('_')}:${value}`;
  },
};
console.log([...service.pages()].join(' '), service.greet(), service.tag`a${1}b`);
service.load().then(console.log);
const { load } = service;
load.call({ name: 'other' }).then(console.log);
```

```
api api/1 api/2 api api:a_b:1
api
other
```

Значення параметра за замовчуванням бачить той самий `this`. Позначений шаблон ``obj.tag`…` `` — теж виклик методу.

## 14. Написати самому

```js
Function.prototype.myCall = function (context, ...args) {
  const target = context == null ? globalThis : Object(context);
  const key = Symbol('fn');
  Object.defineProperty(target, key, { value: this, configurable: true });
  try {
    return target[key](...args);
  } finally {
    delete target[key];
  }
};
Function.prototype.myBind = function (context, ...preset) {
  const fn = this;
  function bound(...args) {
    return new.target ? Reflect.construct(fn, [...preset, ...args], new.target === bound ? fn : new.target) : fn.apply(context, [...preset, ...args]);
  }
  return bound;
};
const create = (Fn, ...args) => {
  const object = Object.create(Fn.prototype);
  const result = Fn.apply(object, args);
  return Object(result) === result ? result : object;
};

function Point(x, y) {
  this.x = x;
  this.y = y;
}
function sum(a, b) {
  return this.base + a + b;
}
console.log(sum.myCall({ base: 1 }, 2, 3), sum.myBind({ base: 10 }, 20)(30));
const FromOne = Point.myBind(null, 1);
console.log(new FromOne(2), new FromOne(2) instanceof Point, create(Point, 3, 4));
```

```
6 60
Point { x: 1, y: 2 } true Point { x: 3, y: 4 }
```

`myCall` розкриває таємницю: явна прив'язка — це **тимчасово покласти функцію в об'єкт і викликати через крапку**. (На замороженому об'єкті така версія не спрацює, а справжній `call` — так.)

**Обгортка мусить передати `this` далі:**

```js
const loud = (fn) => function (...args) {
  return `${fn.apply(this, args)}!`;
};
const quiet = (fn) => (...args) => `${fn(...args)}!`;
const base = { name: 'Ann', hi() { return `hi ${this?.name}`; } };

console.log({ ...base, hi: loud(base.hi) }.hi());
console.log({ ...base, hi: quiet(base.hi) }.hi());
```

```
hi Ann!
hi undefined!
```

## 15. TypeScript, React, Vue

- **TypeScript:** перший параметр з іменем `this` описує контекст і зникає після компіляції: `function area(this: Shape) {…}`. `noImplicitThis` (входить у `strict`) сварить за невідомий `this`. Тип-результат `this` у методі дає ланцюжки, що працюють у нащадках. Правило `unbound-method` ESLint ловить відірвані методи.
- **React:** функціональні компоненти `this` не мають. У класових обробник — поле зі стрілкою або `bind` у конструкторі.
- **Vue:** в Options API `this` у `methods` — компонент; стрілка там зламає доступ до даних. У `<script setup>` `this` немає.

## 16. Алгоритм «який тут this»

1. Стрілка? → `this` навколишньої звичайної функції, поля класу або верхнього рівня. Далі не питайте.
2. `new`? → новий об'єкт (у нащадку — після `super()`).
3. Результат `bind`? → перше зафіксоване. `call`/`apply`? → перший аргумент.
4. Є крапка чи `[]` перед `()`? → те, що зліва від останньої.
5. Просто `fn()`? → `undefined` у strict, інакше `globalThis`.
6. Викликає чужий код? → дивіться таблицю в розділі 11 або беріть стрілку.

## 17. Кілька способів думати

| Модель | Картина |
|---|---|
| **Прихований аргумент** | `obj.f(x)` ≈ `f.call(obj, x)` |
| **Слово «я»** | значить того, хто говорить **зараз**, а не того, хто його вигадав |
| **Стрілка — цитата** | «я» в цитаті — автор, хто б її не читав |
| **Візитка** | `bind` прикріплює її назавжди; `call` — на одну розмову |

## 18. Ключовий приклад: кнопка має викликати `cart.add`, а `this` губиться, — трьома способами

`button.addEventListener('click', cart.add)` — усередині `this` буде кнопкою.

**Спосіб 1 — стрілка на місці.** `addEventListener('click', () => cart.add())` ✓. Видно й об'єкт, і аргументи; метод шукається під час клацання, тож підміна подіє. Щоб зняти слухача, збережіть стрілку в змінну.

**Спосіб 2 — `bind`.** `const add = cart.add.bind(cart)` ✓. Одна функція, яку легко зняти. Але подія прийде **першим аргументом**: `add(event)`.

**Спосіб 3 — без `this`.** Фабрика із замиканням ✓: губити нема чого.

```js
const createCart = () => {
  const items = [];
  const add = (item) => items.push(item);
  return { add, size: () => items.length };
};
const { add, size } = createCart();
add('tea');
['milk', 'bread'].forEach((item) => add(item));
console.log(size());

const cart = { items: [], add(item) { this.items.push(item); return this; } };
cart.add('tea').add('milk');
const run = (callback) => callback('bread');
run((item) => cart.add(item));
run(cart.add.bind(cart));
console.log(cart.items.join(', '));
```

```
3
tea, milk, bread, bread
```

**Урок:** не «полагодити `this`», а спитати, чи він тут потрібен. Багато даних і багато екземплярів — клас. Один об'єкт із кількома функціями — замикання.

## Передбачте

1. `const log = console.log; log('x')` — чи впаде? 2. `obj.a.b.c()` — чому дорівнює `this`? 3. Стрілка в полі класу: хто її `this` після `const { save } = form`?

*Міркування:* 1 — ні: у консолі методи вже прив'язано. 2 — `obj.a.b`. 3 — той самий екземпляр: стрілка запам'ятала його під час створення.

## Типові помилки

| Помилка | Правильно |
|---|---|
| `this` — місце, де написано функцію | спосіб виклику |
| `this` вказує на саму функцію | ні |
| Стрілка як метод об'єкта | `method() {}` |
| `obj.m.bind(obj)` у `removeEventListener` | зберегти одну функцію |
| `arr.forEach(obj.method)` | `(x) => obj.method(x)` або `thisArg` |
| `super.m()` міняє `this` | лише місце пошуку |
| `this` до `super()` | `ReferenceError` |
| Обгортка-стрілка для методу | `function` + `fn.apply(this, args)` |

## Коротко

- `this` — прихований аргумент, який задає виклик.
- `new` > `bind`/`call` > `obj.fn()` > `fn()`.
- Прочитали метод без виклику — об'єкт загублено.
- Стрілка бере `this` зовні: чудова для колбеків, погана для методів.
- Поле, `static`, `super` і гетер мають власні точні правила; `receiver` — той, з кого почали.
- Чужий код вирішує сам: стрілка, `bind` або замикання.

---

## Задачі для закріплення

50 задач від простих до складних. Спершу дайте відповідь, потім запустіть. Де не сказано інше, код — файл CommonJS у Node.js 24 без strict mode.

### Рівень 1. Основи

**1.** Що надрукує звичайний виклик у strict mode?

```js
'use strict';
function f() { return this; }
console.log(f());
```

**2.** А без strict?

```js
function f() { return this === globalThis; }
console.log(f());
```

**3.** Виклик через крапку?

```js
const o = { n: 1, m() { return this.n; } };
console.log(o.m());
```

**4.** Метод витягли у змінну (глобального `n` немає)?

```js
const o = { n: 1, m() { return this.n; } };
const f = o.m;
console.log(f());
```

**5.** `call` і `apply`?

```js
function f(a, b) { return [this.x, a, b]; }
console.log(f.call({ x: 'X' }, 1, 2), f.apply({ x: 'Y' }, [3, 4]));
```

**6.** Чи змінить другий `bind` перший?

```js
function f() { return this.v; }
const a = f.bind({ v: 1 });
console.log(a(), a.bind({ v: 2 })());
```

**7.** Що таке `this` у конструкторі?

```js
function P(n) { this.n = n; }
const p = new P(3);
console.log(p.n, p instanceof P);
```

**8.** Стрілка в методі?

```js
const o = { v: 1, m() { return [1].map(() => this.v); } };
console.log(o.m());
```

**9.** Стрілка як метод?

```js
const o = { v: 1, m: () => typeof this.v };
console.log(o.m());
```

**10.** Який об'єкт зліва від крапки?

```js
const a = { n: 'a', b: { n: 'b', f() { return this.n; } } };
console.log(a.b.f());
```

### Рівень 2. Деталі

**11.** Чи діє `call` на стрілку?

```js
const o = { v: 'outer', m() { return (() => this.v).call({ v: 'other' }); } };
console.log(o.m());
```

**12.** Звичайна функція в `map` у strict?

```js
'use strict';
const o = { m() { return [1].map(function () { return this; }); } };
console.log(o.m());
```

**13.** А з другим аргументом `map`?

```js
console.log([1, 2].map(function (x) { return this.k * x; }, { k: 10 }));
```

**14.** Конструктор повертає об'єкт?

```js
function P() { this.a = 1; return { b: 2 }; }
console.log(new P());
```

**15.** Конструктор повертає примітив?

```js
function P() { this.a = 1; return 5; }
console.log(new P());
```

**16.** Клас без `new`?

```js
class A {}
try { A(); } catch (e) { console.log(e.message); }
```

**17.** Примітив у `call`: sloppy і strict?

```js
function a() { return typeof this; }
function b() { 'use strict'; return typeof this; }
console.log(a.call(5), b.call(5));
```

**18.** `null` у `call`: sloppy і strict?

```js
function a() { return this === globalThis; }
function b() { 'use strict'; return this; }
console.log(a.call(null), b.call(null));
```

**19.** Виклик елемента масиву?

```js
const list = [function () { return this === list; }];
console.log(list[0]());
```

**20.** `this` у гетері?

```js
const o = { raw: 1, get v() { return this.raw * 2; } };
console.log(o.v);
```

### Рівень 3. Класи й прототипи

**21.** Метод із прототипу?

```js
const p = { who() { return this.name; } };
const o = Object.create(p);
o.name = 'child';
console.log(o.who());
```

**22.** `this` до `super()`?

```js
class A {}
class B extends A { constructor() { try { this.x = 1; } catch (e) { console.log(e.name); } super(); } }
new B();
```

**23.** Статичний метод і нащадок?

```js
class A { static who() { return this.name; } }
class B extends A {}
console.log(A.who(), B.who());
```

**24.** Три способи передати метод?

```js
class C { n = 5; get() { return this?.n; } }
const c = new C();
const run = (cb) => cb();
console.log(run(c.get), run(c.get.bind(c)), run(() => c.get()));
```

**25.** Поле зі стрілкою після відриву?

```js
class C { n = 5; get = () => this.n; }
const { get } = new C();
console.log(get());
```

**26.** `super` і `this`?

```js
class A { hi() { return `A ${this.n}`; } }
class B extends A { n = 1; hi() { return `B ${super.hi()}`; } }
console.log(new B().hi());
```

**27.** Поле нащадка в конструкторі предка?

```js
class A { constructor() { console.log(this.n); } }
class B extends A { n = 1; }
new B();
```

**28.** Статичне поле?

```js
class A { static a = 2; static b = this.a * 3; }
console.log(A.b);
```

**29.** Гетер предка й нащадок?

```js
const p = { x: 1, get y() { return this.x; } };
const o = { __proto__: p, x: 2 };
console.log(o.y);
```

**30.** Відірваний метод із приватним полем?

```js
class A { #n = 1; get() { return this.#n; } }
try { new A().get.call({}); } catch (e) { console.log(e.message); }
```

### Рівень 4. Пастки

**31.** `new` чи `bind`?

```js
function F() { this.v = 1; }
const B = F.bind({ v: 2 });
console.log(new B().v);
```

**32.** `call` чи `bind`?

```js
function f() { return this.v; }
console.log(f.bind({ v: 1 }).call({ v: 2 }));
```

**33.** Дужки й кома?

```js
'use strict';
const o = { m() { return this === o; } };
console.log((o.m)(), (0, o.m)());
```

**34.** Ланцюжок `?.` ?

```js
const o = { n: 7, m() { return this.n; } };
console.log(o?.m(), o.m?.(), (o?.m)());
```

**35.** `this` у вкладеній функції в методі?

```js
const o = { n: 1, m() { function inner() { return this === o; } return inner(); } };
console.log(o.m());
```

**36.** Поле, що посилається на `this` у літералі?

```js
const o = { a: 1, b: this.a };
console.log(o.b);
```

**37.** `Proxy` і `Map`?

```js
try { new Proxy(new Map(), {}).size; } catch (e) { console.log(e.name); }
```

**38.** Метод `async` після `await`?

```js
const o = { n: 1, async m() { await null; return this.n; } };
o.m().then(console.log);
```

**39.** Чому `removeEventListener('click', o.m.bind(o))` не знімає слухача?

**40.** `const { querySelector } = document; querySelector('a')` у браузері?

### Рівень 5. Складніші

**41.** Напишіть `bind` без `bind` (без підтримки `new`).

```js
const myBind = (fn, ctx, ...p) => (...a) => fn.apply(ctx, [...p, ...a]);
console.log(myBind(function (a, b) { return this.k + a + b; }, { k: 1 }, 2)(3));
```

**42.** Напишіть `call` через `Symbol`.

```js
const myCall = (fn, ctx, ...a) => { const s = Symbol(); ctx[s] = fn; try { return ctx[s](...a); } finally { delete ctx[s]; } };
console.log(myCall(function (x) { return this.v + x; }, { v: 10 }, 5));
```

**43.** Напишіть `once(fn)`, що зберігає `this`.

```js
const once = (fn) => { let done = false; let value; return function (...a) { if (!done) { done = true; value = fn.apply(this, a); } return value; }; };
const o = { n: 1, next: once(function () { return ++this.n; }) };
console.log(o.next(), o.next(), o.n);
```

**44.** Зробіть ланцюжок викликів.

```js
const calc = { v: 0, add(n) { this.v += n; return this; }, times(n) { this.v *= n; return this; } };
console.log(calc.add(2).add(3).times(4).v);
```

**45.** Прив'яжіть усі методи класу в конструкторі.

```js
class A { constructor() { this.n = 3; for (const k of Object.getOwnPropertyNames(A.prototype)) if (k !== 'constructor') this[k] = this[k].bind(this); } get() { return this.n; } }
const { get } = new A();
console.log(get());
```

**46.** Скопійований метод із `super`?

```js
const p1 = { hi() { return 'p1'; } };
const p2 = { hi() { return 'p2'; } };
const a = { __proto__: p1, hi() { return super.hi(); } };
const b = { __proto__: p2, hi: a.hi };
console.log(b.hi());
```

**47.** `new` і крапка: у чому різниця?

```js
function Outer() { this.kind = 'outer'; }
Outer.make = function () { return { kind: 'made by call' }; };
console.log(new Outer.make().kind, new Outer().kind);
```

**48.** Напишіть функцію, що кидає помилку без правильного `this`.

```js
class Temp { constructor(c) { this.c = c; } }
function toF() { if (!(this instanceof Temp)) throw new TypeError('Temp expected'); return this.c * 1.8 + 32; }
try { toF(); } catch (e) { console.log(e.message, toF.call(new Temp(100))); }
```

**49.** Як `this` поводиться у `static` методі, переданому колбеком: `['a'].map(User.from)`, де `from(x) { return new this(x); }`?

**50.** Коли замикання краще за `this`?

### Відповіді

1. `undefined`.
2. `true`.
3. `1`.
4. `undefined` — об'єкт загублено, читаємо `globalThis.n`
5. `[ 'X', 1, 2 ] [ 'Y', 3, 4 ]`.
6. `1 1` — перша прив'язка остаточна
7. `3 true` — новий об'єкт
8. `[ 1 ]`.
9. `undefined` — `this` — `module.exports`
10. `b`.
11. `outer`.
12. `[ undefined ]`.
13. `[ 10, 20 ]`.
14. `{ b: 2 }`.
15. `P { a: 1 }`.
16. `Class constructor A cannot be invoked without 'new'`.
17. `object number`.
18. `true null`.
19. `true` — дужки працюють, як крапка
20. `2`.
21. `child`.
22. `ReferenceError`.
23. `A B`.
24. `undefined 5 5`.
25. `5`.
26. `B A 1`.
27. `undefined` — поля нащадка з'являються після `super()`
28. `6`.
29. `2` — receiver — `o`
30. `Cannot read private member #n from an object whose class did not declare it`.
31. `1`.
32. `1`.
33. `true false`.
34. `7 7 7` — посилання збережено в усіх трьох
35. `false` — `inner()` — звичайний виклик
36. `undefined` — літерал не створює `this`
37. `TypeError` — проксі не має внутрішньої комірки
38. `1`.
39. Кожен `bind` створює нову функцію, а порівнюють за посиланням.
40. `TypeError: Illegal invocation`: потрібен `this === document`.
41. `6`.
42. `15`.
43. `2 2 2`.
44. `20` — метод повертає `this`
45. `3`.
46. `p1` — `super` прив'язано до об'єкта, де метод написано
47. `made by call outer` — `new Outer.make()` викликає `Outer.make` як конструктор; повернений об'єкт перемагає
48. `Temp expected 212`.
49. `this` — `undefined` (тіло класу strict), тож `TypeError`. Потрібно `(x) => User.from(x)`.
50. Один об'єкт, функції передають далі, потрібна справжня приватність. Клас кращий для багатьох екземплярів: методи спільні на прототипі.
