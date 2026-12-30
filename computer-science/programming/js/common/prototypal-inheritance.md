# Прототипи і наслідування

Ви пишете `[1, 2].map(f)`, хоча в масиві лише два числа й довжина. Звідки `map`? Масив його **не має**, але знає, у кого спитати. Кожен об'єкт тримає посилання на іншого, свого **прототипа**, і звертається до нього за тим, чого не має сам. Уся система класів JavaScript стоїть на цьому одному посиланні. Класи лише гарно його записують.

Пов'язані нотатки: [Object.md](data-structures/Object/Object.md), [this](this.md), [[Функції у JavaScript — зміст]], [об'єкти й класи](OOP/01-objects-and-classes.md), [наслідування в ООП](OOP/04-inheritance.md), [патерн Prototype](../patterns/prototype.md), [[03.1-hidden-classes]].

---

## 1. Одне посилання

```js
const animal = { legs: 4, speak() { return `${this.name} makes a sound`; } };
const dog = Object.create(animal);
dog.name = "Rex";
console.log(dog.speak(), dog.legs);
console.log(Object.keys(dog), Object.getPrototypeOf(dog) === animal);
```

```text
Rex makes a sound 4
[ 'name' ] true
```

У `dog` лежить тільки ім'я. Решту знайшли в `animal`. Нічого не скопійовано: це **делегування**. Тому зміна прототипу одразу видна всім, хто на нього посилається, навіть давно створеним:

```js
const base = { greet: () => "hi" };
const a = Object.create(base);
base.greet = () => "hello";
base.extra = 1;
console.log(a.greet(), a.extra);
```

```text
hello 1
```

## 2. Три слова, які плутають

| Назва | Що це | У кого є |
|---|---|---|
| `[[Prototype]]` | саме посилання, приховане | у кожного об'єкта |
| `Object.getPrototypeOf(o)` | спосіб його прочитати | |
| `o.__proto__` | старий гетер до нього ж | у тих, хто успадкував від `Object.prototype` |
| `F.prototype` | **звичайна властивість функції**: об'єкт, який стане прототипом для створених через `new F` | у класів і `function` |

```js
function Cat(name) { this.name = name; }
const tom = new Cat("Tom");
console.log(Object.getPrototypeOf(tom) === Cat.prototype, tom.prototype);
console.log(Object.getPrototypeOf(Cat) === Function.prototype, Cat.prototype.constructor === Cat);
console.log((() => {}).prototype, { m() {} }.m.prototype);
```

```text
true undefined
true true
undefined undefined
```

`Cat.prototype` — не прототип **функції** `Cat`. Це прототип її майбутніх дітей. Прототип самої функції — `Function.prototype`.

## 3. Читання: угору, доки не знайдеться

`o.x` працює так:

1. є власна `x` — віддати;
2. немає — перейти до прототипу й повторити;
3. прототип `null` — `undefined`.

```js
const get = (start, key) => {
  for (let o = start; o !== null; o = Object.getPrototypeOf(o)) {
    const d = Object.getOwnPropertyDescriptor(o, key);
    if (d) return "value" in d ? d.value : d.get?.call(start);
  }
  return undefined;
};
const parent = { first: "Ann", get label() { return `<${this.first}>`; } };
const child = Object.create(parent, { first: { value: "Bo" } });
console.log(get(child, "label"), child.label, get(child, "nope"), get([1, 2], "length"));
```

```text
<Bo> <Bo> undefined 2
```

Зверніть увагу на `call(start)`: гетер знайдено в батька, але `this` у ньому — **той, з кого почали**. Те саме з методами. Місце, де лежить функція, на `this` не впливає, тому один метод служить тисячі об'єктів.

**Затінення.** Власна властивість ховає однойменну вище. Прибрали власну — знову видно батькову:

```js
const base = { color: "red" };
const o = Object.create(base);
o.color = "blue";
const during = o.color;
delete o.color;
console.log(during, o.color, delete o.color, o.color);
```

```text
blue red true red
```

Другий `delete` нічого не зробив: він видаляє лише власне.

## 4. Запис: зазвичай у себе

Читання йде вгору, а запис **створює власну** властивість. Але спершу рушій дивиться, що стоїть вище, і є три випадки:

| Що знайдено в ланцюжку | Що зробить `o.x = 1` |
|---|---|
| нічого або звичайна властивість | створить власну в `o` |
| сетер | викличе його з `this = o` |
| властивість лише для читання або гетер без сетера | нічого не створить; у суворому режимі `TypeError` |

```js
const base = Object.defineProperty({ set volume(v) { this.level = v * 2; }, get only() { return 1; } }, "fixed", { value: 1 });
const o = Object.create(base);
o.volume = 5;
console.log(Object.entries(o));
for (const key of ["fixed", "only"]) {
  try {
    o[key] = 2;
  } catch (e) {
    console.log(e.message);
  }
}
Object.defineProperty(o, "fixed", { value: 2 });
console.log(o.fixed);
```

```text
[ [ 'level', 10 ] ]
Cannot assign to read only property 'fixed' of object '#<Object>'
Cannot set property only of #<Object> which has only a getter
2
```

Третій випадок дивує: власної властивості в `o` немає, а присвоїти не можна. Так заморожений прототип забороняє присвоєння всім нащадкам. `defineProperty` пише прямо, не питаючи ланцюжка.

### Спільний об'єкт у прототипі

```js
const base = { tags: [], count: 0 };
const [a, b] = [Object.create(base), Object.create(base)];
a.tags.push("js");
a.count++;
console.log(b.tags, b.count, Object.keys(a));
```

```text
[ 'js' ] 0 [ 'count' ]
```

`a.count++` — це прочитати 0 вгорі й **записати** 1 у себе. А `a.tags.push` нічого не присвоює: читає спільний масив і міняє його вміст. Стан кладуть в об'єкт, у прототип — лише методи й незмінне.

## 5. Хто має властивість

| Питання | Запис | Дивиться вгору? |
|---|---|---|
| Чи своя | `Object.hasOwn(o, k)` | ні |
| Чи є взагалі | `k in o` | так |
| Свої перелічувані | `Object.keys(o)`, `{ ...o }`, `JSON.stringify` | ні |
| Свої всі | `Reflect.ownKeys(o)` | ні |
| Свої й успадковані перелічувані | `for…in` | так |

```js
const o = Object.create({ inherited: 1 }, { hidden: { value: 2 } });
o.own = 3;
const seen = [];
for (const k in o) seen.push(k);
console.log(seen, Object.keys(o), Reflect.ownKeys(o), { ...o });
console.log("inherited" in o, Object.hasOwn(o, "inherited"), "toString" in o);
```

```text
[ 'own', 'inherited' ] [ 'own' ] [ 'hidden', 'own' ] { own: 3 }
true false true
```

Останнє пояснює класичну помилку: `if (dictionary[word])` скаже «є» для слова `constructor`.

## 6. Карта світу

Кожен ланцюжок закінчується на `Object.prototype`, а його прототип — `null`.

```js
const nameOf = (o) => (Object.hasOwn(o, "constructor") ? `${o.constructor.name}.prototype` : "(object)");
const chain = (x) => {
  const out = [];
  for (let o = Object.getPrototypeOf(x); o; o = Object.getPrototypeOf(o)) out.push(nameOf(o));
  return out.join(" -> ");
};
class A {}
class B extends A {}
for (const x of [{}, [], () => {}, new Map(), new TypeError(), new B(), 5, "s", new Uint8Array()]) console.log(chain(x));
console.log(chain(B), "|", Object.getPrototypeOf(B) === A);
```

```text
Object.prototype
Array.prototype -> Object.prototype
Function.prototype -> Object.prototype
Map.prototype -> Object.prototype
TypeError.prototype -> Error.prototype -> Object.prototype
B.prototype -> A.prototype -> Object.prototype
Number.prototype -> Object.prototype
String.prototype -> Object.prototype
Uint8Array.prototype -> TypedArray.prototype -> Object.prototype
(object) -> Function.prototype -> Object.prototype | true
```

- Примітив прототипу не має, але на час звернення рушій бере прототип його обгортки. Тому `"abc".trim()` працює.
- Функції — теж об'єкти, їхній прототип — `Function.prototype`.
- Без прототипу — `Object.prototype`, створене через `Object.create(null)` і рідкісні випадки на кшталт `import * as ns`.

**Замкнене коло**, яке лякає, насправді просте:

```js
console.log(Object instanceof Function, Function instanceof Object, Function instanceof Function);
console.log(Object.getPrototypeOf(Function) === Function.prototype);
```

```text
true true true
true
```

`Object` і `Function` — функції, отже, їхній прототип `Function.prototype`. А він сам — об'єкт, отже, вище нього `Object.prototype`. Рушій створює ці два об'єкти першими, до будь-яких конструкторів.

## 7. Що робить `new`

1. Створити порожній об'єкт із прототипом `F.prototype`.
2. Викликати `F` з `this` = цей об'єкт.
3. Якщо `F` повернула об'єкт — віддати його, інакше — новостворений.

```js
const make = (F, ...args) => {
  const o = Object.create(Object(F.prototype) === F.prototype ? F.prototype : Object.prototype);
  const result = F.apply(o, args);
  return Object(result) === result ? result : o;
};
function Point(x, y) { this.x = x; this.y = y; }
Point.prototype.sum = function () { return this.x + this.y; };
const p = make(Point, 1, 2);
console.log(p.sum(), p instanceof Point);
```

```text
3 true
```

Посилання копіюють у мить створення. Якщо пізніше **замінити** `F.prototype`, старі об'єкти лишаться зі старим:

```js
function F() {}
const old = new F();
F.prototype = { version: 2 };
const fresh = new F();
console.log(old.version, fresh.version, old instanceof F, fresh.constructor === F);
```

```text
undefined 2 false false
```

Останнє — хиба, бо `constructor` лежав у старому `F.prototype`. Це звичайна властивість, рушій на неї не спирається. **Додавати** в прототип безпечно, **замінювати** — майже ніколи.

## 8. Наслідування до класів

Потрібні два ланцюжки: екземпляри мають знайти методи батька, а конструктор дитини — виконати батьків.

```js
function Vehicle(type) { this.type = type; }
Vehicle.prototype.describe = function () { return `a ${this.type}`; };

function Car(type, wheels) {
  Vehicle.call(this, type);
  this.wheels = wheels;
}
Car.prototype = Object.create(Vehicle.prototype, {
  constructor: { value: Car, writable: true, configurable: true },
});
Car.prototype.honk = function () { return `${this.describe()} honks`; };

const car = new Car("sedan", 4);
console.log(car.honk(), car instanceof Vehicle, Object.keys(car));
```

```text
a sedan honks true [ 'type', 'wheels' ]
```

- `Vehicle.call(this, …)` — власні поля.
- `Object.create(Vehicle.prototype)` — методи.
- `Car.prototype = Vehicle.prototype` було б помилкою: об'єкт один, і методи машини дістались би всьому транспорту.
- `Car.prototype = new Vehicle()` виконує конструктор без потреби й залишає його поля в прототипі.

## 9. Клас: той самий ланцюжок

```js
class Vehicle {
  static count = 0;
  static create(...args) { return new this(...args); }
  type;
  constructor(type) { this.type = type; }
  describe() { return `a ${this.type}`; }
}
class Car extends Vehicle {
  honk() { return `${super.describe()} honks`; }
}
const car = Car.create("sedan");
console.log(car.honk(), car instanceof Car);
console.log(Object.getPrototypeOf(Car.prototype) === Vehicle.prototype, Object.getPrototypeOf(Car) === Vehicle);
console.log(Reflect.ownKeys(car), Reflect.ownKeys(Car.prototype), Object.keys(Vehicle.prototype));
```

```text
a sedan honks true
true true
[ 'type' ] [ 'constructor', 'honk' ] []
```

`extends` будує **два** зв'язки. Перший — між прототипами, для екземплярів. Другий — між самими функціями, тому `Car.create` знайдено у `Vehicle`, а `this` у ньому — `Car`.

| Куди | Що потрапляє |
|---|---|
| `Vehicle.prototype` | методи, гетери (неперелічувані) |
| екземпляр | поля, `this.x` |
| сам клас | `static` |
| ніде у ланцюжку | `#private`: перевіряють за об'єктом, а не шукають угору |

**Чому не лише цукор.** Клас не викликати без `new`, його тіло завжди суворе, є мертва зона й справжня приватність. І головне: у `class B extends A` об'єкт створює **найперший предок**, а не `B`. Тому `this` не існує до `super()`, і тому можна наслідувати вбудоване:

```js
class Stack extends Array {
  get top() { return this.at(-1); }
}
const s = new Stack();
s.push(1, 2);
console.log(s.length, s.top, Array.isArray(s), s.map((x) => x) instanceof Stack);

function OldStack() { Array.call(this); }
OldStack.prototype = Object.create(Array.prototype);
const old = new OldStack();
old[3] = "x";
console.log(old.length, Array.isArray(old));
```

```text
2 2 true true
0 false
```

Старий спосіб зробив звичайний об'єкт із методами масиву, але без його «живої» довжини. Клас попросив сам `Array` створити справжній масив.

## 10. `super` і домашній об'єкт

`super.describe()` — це **не** «прототип від `this`». Якби було так, три рівні наслідування зациклилися б:

```js
const a = { hi() { return "a"; } };
const b = Object.setPrototypeOf({ hi() { return "b" + Object.getPrototypeOf(this).hi.call(this); } }, a);
const c = Object.setPrototypeOf({ hi() { return "c" + Object.getPrototypeOf(this).hi.call(this); } }, b);
console.log(b.hi());
try {
  c.hi();
} catch (e) {
  console.log(e.name);
}
const b2 = { __proto__: a, hi() { return "b" + super.hi(); } };
const c2 = { __proto__: b2, hi() { return "c" + super.hi(); } };
console.log(c2.hi());
```

```text
ba
RangeError
cba
```

У першому варіанті `this` весь час `c`, тож метод `b` знову й знову знаходить себе. Справжній `super` дивиться на **домашній об'єкт**: де метод записано. Він пришитий до методу назавжди:

```js
const base = { who() { return "base"; } };
const source = { __proto__: base, who() { return `${super.who()} via source`; } };
const borrowed = { __proto__: { who: () => "other" }, who: source.who };
console.log(borrowed.who());
```

```text
base via source
```

Позичили метод — а `super` пішов у стару родину. Домашній об'єкт має лише скорочений метод, `f: function () { super.x }` не скомпілюється.

## 11. `instanceof`

`x instanceof F` питає: чи є `F.prototype` десь у ланцюжку `x`? Не «чи створив `F`».

```js
const instanceOf = (x, F) => {
  if (Object(x) !== x) return false;
  for (let o = Object.getPrototypeOf(x); o; o = Object.getPrototypeOf(o)) if (o === F.prototype) return true;
  return false;
};
class A {}
const fake = Object.create(A.prototype);
console.log(fake instanceof A, instanceOf(fake, A), "s" instanceof String, A.prototype.isPrototypeOf(fake));
const vm = await import("node:vm");
const foreign = vm.runInNewContext("[1, 2]");
console.log(foreign instanceof Array, Array.isArray(foreign));
class Even { static [Symbol.hasInstance](n) { return n % 2 === 0; } }
console.log(2 instanceof Even, 3 instanceof Even);
```

```text
true true false true
false true
true false
```

В іншого вікна, `iframe` чи контексту свій `Array.prototype`, тож чужий масив не «екземпляр». Для масивів є `Array.isArray`. Для своїх класів через межу пакетів надійніші мітки: приватне поле (`#x in o`) або символ `Symbol.for`.

## 12. Задати прототип

| Спосіб | Коли |
|---|---|
| `Object.create(proto)` | прототип відомий при створенні |
| `{ __proto__: proto, … }` | те саме літералом; це синтаксис, а не старий аксесор |
| `class … extends` | сім'я об'єктів |
| `Object.setPrototypeOf(o, p)` | змінити існуючий: рідко |

```js
const p = { x: 1 };
const key = "__proto__";
console.log(Object.getPrototypeOf({ __proto__: p }) === p, Object.keys({ [key]: p }), Object.keys({ "__proto__": p }));
const o = {};
try {
  Object.setPrototypeOf(p, o);
  Object.setPrototypeOf(o, p);
} catch (e) {
  console.log(e.message);
}
```

```text
true [ '__proto__' ] []
Cyclic __proto__ value
```

Кола заборонено: пошук не закінчився б. З обчислюваним ключем `[key]` вийшла звичайна властивість.

**Чому зміна прототипу дорога.** Рушій запам'ятовує шлях до властивості разом із формою об'єкта. Змінили прототип — форма інша, запам'ятоване в усьому коді, що торкався об'єкта, більше не чинне. Подробиці — [[03.1-hidden-classes]].

## 13. Словник без предків

```js
const plain = {};
const dict = Object.create(null);
console.log("constructor" in plain, "constructor" in dict, dict.toString);
dict["__proto__"] = "just a key";
console.log(Object.keys(dict), Object.getPrototypeOf(dict));
```

```text
true false undefined
[ '__proto__' ] null
```

Для словника з чужими ключами беріть `Map` або об'єкт без прототипу. Ціна — немає `toString`, тож у шаблонному рядку він упаде.

## 14. Забруднення прототипу

Якщо чужі дані керують **ключами**, вони можуть дістатися до `Object.prototype`, а він спільний для всієї програми:

```js
const merge = (target, source) => {
  for (const k of Object.keys(source)) {
    if (Object(source[k]) === source[k]) merge((target[k] ??= {}), source[k]);
    else target[k] = source[k];
  }
  return target;
};
merge({}, JSON.parse('{"__proto__": {"isAdmin": true}}'));
console.log({}.isAdmin);
delete Object.prototype.isAdmin;

const safeMerge = (target, source) => {
  for (const k of Object.keys(source)) {
    if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
    if (Object(source[k]) === source[k]) safeMerge(Object.hasOwn(target, k) ? target[k] : (target[k] = {}), source[k]);
    else target[k] = source[k];
  }
  return target;
};
safeMerge({}, JSON.parse('{"__proto__": {"isAdmin": true}, "a": {"b": 1}}'));
console.log({}.isAdmin);
```

```text
true
undefined
```

`JSON.parse` сам безпечний: він створює **власну** властивість з іменем `__proto__`. Небезпечне подальше `target[k]`, яке через гетер віддає справжній прототип.

Захист, від найпростішого: `Map` для словників; перевіряти дані за схемою; відкидати три ключі; питати `Object.hasOwn(user, "isAdmin")`. На рівні всієї програми є ще два засоби, обидва з ціною:

- `node --disable-proto=delete` прибирає аксесор `__proto__`, але шлях `constructor.prototype` лишається;
- `Object.freeze(Object.prototype)` закриває обидва, зате звичайне `o.toString = …` почне падати (третій випадок із розділу 4).

## 15. Чужі прототипи не чіпати

Додати свій `Array.prototype.last` спокусливо. Проблеми:

- він з'явиться у `for…in` кожного масиву, якщо не подбати про дескриптор;
- дві бібліотеки дадуть одне ім'я з різним змістом;
- мова додасть свій метод з іншою поведінкою. Через старі сайти з власним `flatten` стандартний метод довелося назвати `flat`.

**Поліфіл** — дозволений виняток: метод **стандартний**, поведінка точна, і лише якщо його бракує.

```js
const polyfill = (proto, name, f) => {
  if (name in proto) return false;
  Object.defineProperty(proto, name, { value: f, writable: true, configurable: true });
  return true;
};
class List { static items = []; }
console.log(polyfill(Array.prototype, "at", () => "never"), [1, 2].at(-1));
console.log(polyfill(List.prototype, "size", function () { return 3; }), new List().size(), Object.keys(List.prototype));
```

```text
false 2
true 3 []
```

Замість свого методу вистачає функції: `last(list)`.

## 16. Міксини: кілька джерел

Прототип один, тож «від двох батьків» напряму не вийде. Два прийоми:

```js
const Flying = (Base) => class extends Base { fly() { return `${this.name} flies`; } };
const Swimming = (Base) => class extends Base { swim() { return `${this.name} swims`; } };
class Creature { constructor(name) { this.name = name; } }
class Duck extends Swimming(Flying(Creature)) {}
const duck = new Duck("Quack");
console.log(duck.fly(), duck.swim(), duck instanceof Creature);

const canSing = { sing() { return `${this.name} sings`; } };
Object.assign(Creature.prototype, canSing);
console.log(duck.sing());
```

```text
Quack flies Quack swims true
Quack sings
```

**Функція-міксин** додає ланку в ланцюжок, тож `super` працює. **`Object.assign`** копіює методи на місце: однакові імена мовчки затирають одне одного, а гетери перетворюються на значення. Часто простіше взагалі не наслідувати, а мати поле: [композиція](OOP/06-composition.md).

## 17. Наслідування без класів

Об'єкти можна зв'язувати прямо, і тоді конструкторів не треба:

```js
const Task = {
  create(title) {
    const task = Object.create(this);
    task.title = title;
    return task;
  },
  show() { return this.title; },
};
const UrgentTask = {
  __proto__: Task,
  show() { return `! ${super.show()}`; },
};
console.log(UrgentTask.create("pay").show(), Task.create("read").show());
```

```text
! pay read
```

Тут видно суть: є лише об'єкти, що питають інших об'єктів. На практиці класи зручніші: їх розуміють редактор, типи й колеги.

**Порівняння з Java чи C#.** Там клас — креслення, і об'єкт після створення від нього незалежний. Тут прототип — живий об'єкт, пошук іде під час виконання, і батька можна доповнити на ходу.

## 18. Скільки коштує

- **Пам'ять.** Метод у прототипі один на всіх. Стрілка в полі класу — нова функція в кожному об'єкті.
- **Час.** Довгий ланцюжок не страшний: після прогріву рушій пам'ятає, де саме лежить метод. Дорого — питати **неіснуючу** властивість у різних форм і змінювати прототипи на ходу.

```js
class Shared { hi() { return this; } }
class Own { hi = () => this; }
console.log(new Shared().hi === new Shared().hi, new Own().hi === new Own().hi);
const { hi } = new Own();
console.log(hi() instanceof Own);
```

```text
true false
true
```

## Ключовий приклад: звідки `dog.speak`

Клас `Dog extends Animal`, метод в `Animal`. Як довести, де він?

**Спосіб 1. Пройти ланцюжок.**

```js
class Animal { speak() { return "..."; } }
class Dog extends Animal {}
const ownerOf = (x, key) => {
  let o = x;
  while (o && !Object.hasOwn(o, key)) o = Object.getPrototypeOf(o);
  return o;
};
const dog = new Dog();
console.log(ownerOf(dog, "speak") === Animal.prototype, ownerOf(dog, "nope"));
```

```text
true null
```

**Спосіб 2. Порівняти функції.** `dog.speak === Animal.prototype.speak` — та сама, отже, не копія.

**Спосіб 3. Змінити й подивитися.**

```js
class Animal { speak() { return "..."; } }
class Dog extends Animal {}
const dog = new Dog();
Animal.prototype.speak = () => "changed";
console.log(dog.speak());
```

```text
changed
```

**Урок:** питання про наслідування — це завжди два питання: **де лежить** і **хто `this`**. Відповіді незалежні.

## Кілька способів зрозуміти

- **Спитай старшого.** Не знаєш — питай батька, він — діда. Відповідають від твого імені, бо `this` — ти.
- **Прозорі плівки.** Екземпляр лежить зверху, під ним прототип. Дивишся згори — бачиш верхній малюнок у кожній точці. Пишеш завжди на верхній плівці.
- **Зв'язний список.** Ланцюжок прототипів — це список, а пошук властивості — лінійний прохід до `null`.
- **Області видимості.** Змінну шукають у зовнішніх областях, властивість — у прототипах. Різниця: область вирішує місце в коді, прототип — посилання, яке можна змінити.

## Передбачте

```js
function A() {}
A.prototype.n = 1;
const x = new A();
A.prototype = { n: 2 };
const y = new A();
x.n++;
console.log(x.n, y.n, Object.keys(x), x instanceof A);
```

```text
2 2 [ 'n' ] false
```

*Міркування:* `x` лишився зі старим прототипом: прочитав 1, записав 2 собі. `y` бачить нову двійку в новому прототипі. `instanceof` порівнює з **теперішнім** `A.prototype`, якого в ланцюжку `x` немає.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Масив чи об'єкт у прототипі | спільний стан | створювати в конструкторі |
| `Child.prototype = Parent.prototype` | методи дитини в батька | `Object.create` або `extends` |
| `this` до `super()` | `ReferenceError` | спершу `super()` |
| `if (dict[key])` з чужим ключем | знайде `constructor` | `Map`, `Object.hasOwn` |
| Метод-стрілка в прототипі | не той `this` | звичайний метод |
| `x.constructor === F` як перевірка | легко підмінити | `instanceof` чи мітка |
| `o.hasOwnProperty(k)` | падає без прототипу | `Object.hasOwn(o, k)` |
| `setPrototypeOf` у гарячому коді | повільно | `Object.create` |

## Шпаргалка

| Треба | Запис |
|---|---|
| Прочитати прототип | `Object.getPrototypeOf(o)` |
| Створити з прототипом | `Object.create(p)`, `{ __proto__: p }` |
| Чи своя властивість | `Object.hasOwn(o, k)` |
| Чи в ланцюжку | `p.isPrototypeOf(o)`, `o instanceof F` |
| Метод батька | `super.m()` |
| Словник | `new Map()`, `Object.create(null)` |

| Правило | |
|---|---|
| Читання | йде вгору |
| Запис | у себе, якщо вище немає сетера чи заборони |
| `delete` | лише своє |
| `this` | з кого почали |
| `super` | де метод написано |

## Задачі для закріплення

### Рівень 1. Читання і запис

**1.** Чим відрізняються `[[Prototype]]`, `__proto__` і `.prototype`?

**2.** Що виведе код?

```js
const a = { x: 1 };
const b = Object.create(a);
b.y = 2;
console.log(b.x, Object.keys(b), "x" in b, Object.hasOwn(b, "x"));
```

**3.** Що виведе код?

```js
const a = { x: 1 };
const b = Object.create(a);
b.x = 5;
delete b.x;
delete b.x;
console.log(b.x, a.x);
```

**4.** Що виведе код?

```js
const base = { list: [], n: 0 };
const a = Object.create(base);
const b = Object.create(base);
a.list.push(1);
a.n += 1;
a.list = [...a.list, 2];
console.log(b.list, b.n, a.list);
```

**5.** Що виведе код?

```js
const o = Object.create({ a: 1 });
o.b = 2;
const keys = [];
for (const k in o) keys.push(k);
console.log(keys, JSON.stringify(o), { ...o });
```

**6.** Що виведе код?

```js
const parent = { get full() { return `${this.a}-${this.b}`; }, a: 1, b: 2 };
const child = { __proto__: parent, b: 3 };
console.log(child.full, parent.full);
```

**7.** Що виведе код?

```js
const frozen = Object.freeze({ x: 1 });
const o = Object.create(frozen);
try {
  o.x = 2;
} catch (e) {
  console.log(e.name);
}
o.y = 3;
console.log(o.x, o.y);
```

**8.** Що стоїть на кінці кожного ланцюжка?

### Рівень 2. Конструктори

**9.** Що виведе код?

```js
function F() { this.a = 1; }
F.prototype.a = 2;
F.prototype.b = 3;
const o = new F();
console.log(o.a, o.b, delete o.a, o.a);
```

**10.** Що виведе код?

```js
function F() { return { fake: true }; }
function G() { return 5; }
console.log(new F() instanceof F, new G() instanceof G);
```

**11.** Що виведе код?

```js
function F() {}
F.prototype = { hi: 1 };
const o = new F();
console.log(o.constructor === F, o.constructor === Object, o instanceof F);
```

**12.** Чому методи не оголошують у конструкторі?

**13.** Чим погано `Child.prototype = new Parent()`?

**14.** Що виведе код?

```js
console.log(Object.getPrototypeOf(Object.prototype), Object.getPrototypeOf(Function.prototype) === Object.prototype, typeof Function.prototype);
```

**15.** Що виведе код?

```js
const arrow = () => {};
function plain() {}
class K {}
console.log([arrow, plain, K, { m() {} }.m, async function () {}, function* () {}].map((f) => Object.hasOwn(f, "prototype")));
```

### Рівень 3. Класи і `super`

**16.** Що виведе код?

```js
class A { static make() { return new this(); } who() { return "A"; } }
class B extends A { who() { return "B" + super.who(); } }
console.log(B.make().who(), Object.hasOwn(B, "make"), Object.getPrototypeOf(B) === A);
```

**17.** Що виведе код?

```js
class A { x = 1; m() {} static s = 2; }
const a = new A();
console.log(Object.keys(a), Object.getOwnPropertyNames(A.prototype), Object.keys(A));
```

**18.** Що виведе код?

```js
class A { constructor() { this.init(); } init() { this.v = "A"; } }
class B extends A { v = "field"; init() { this.v = "B"; } }
console.log(new B().v);
```

**19.** Що виведе код?

```js
class B extends Object { constructor() { try { this.x = 1; } catch (e) { console.log(e.name); } super(); } }
console.log(new B() instanceof B);
```

**20.** Чому `super` не можна замінити на `Object.getPrototypeOf(this)`?

**21.** Що виведе код?

```js
class A { #secret = 1; static has(o) { return #secret in o; } }
class B extends A {}
console.log(A.has(new B()), A.has(Object.create(new A())), A.has({}));
```

**22.** Що виведе код?

```js
class A { get x() { return 1; } }
class B extends A { x = 2; }
const b = new B();
console.log(b.x, Object.hasOwn(b, "x"));
```

**23.** Чим клас відрізняється від функції-конструктора? Назвіть чотири речі.

### Рівень 4. Перевірки і безпека

**24.** Що виведе код?

```js
class A {}
class B extends A {}
const b = new B();
Object.setPrototypeOf(b, A.prototype);
console.log(b instanceof B, b instanceof A);
```

**25.** Що виведе код?

```js
console.log("a" instanceof String, Object("a") instanceof String, [] instanceof Object, Object.create(null) instanceof Object);
```

**26.** Чому `Array.isArray(x)` надійніше за `x instanceof Array`?

**27.** Що виведе код?

```js
const words = {};
for (const w of ["a", "constructor", "a"]) words[w] = (words[w] || 0) + 1;
console.log(words.a, typeof words.constructor);
```

**28.** Що виведе код?

```js
const o = JSON.parse('{"__proto__": {"x": 1}}');
console.log(Object.keys(o), o.x, Object.assign({}, o).x, { ...o }.x);
```

**29.** Назвіть три способи захиститися від забруднення прототипу.

**30.** Коли розширювати `Array.prototype` дозволено?

**31.** Що виведе код?

```js
const o = Object.create(null);
o.a = 1;
try {
  console.log(o.hasOwnProperty("a"));
} catch (e) {
  console.log(e.name);
}
console.log(Object.hasOwn(o, "a"), Object.prototype.hasOwnProperty.call(o, "a"));
```

**32.** Що виведе код?

```js
class Point { constructor(x) { this.x = x; } double() { return this.x * 2; } }
const copy = { ...new Point(2) };
const clone = structuredClone(new Point(2));
const revived = Object.assign(Object.create(Point.prototype), JSON.parse('{"x":2}'));
console.log(typeof copy.double, typeof clone.double, revived.double());
```

### Рівень 5. Написати

**33.** `chain(x)`: імена конструкторів угору по ланцюжку.

**34.** Власний `Object.create(proto)` засобами до ES5.

**35.** `inherit(Child, Parent)` для функцій, разом зі статичними методами.

**36.** `allKeys(o)`: кожен ключ і рівень, де його знайдено.

**37.** Міксин, що копіює і гетери.

**38.** Словник слів, якому не страшний `constructor`.

**39.** Налаштування з рівнями: власні перекривають командні, командні — загальні. Без копіювання.

**40.** `ownerOf(o, key)`: об'єкт ланцюжка, якому належить властивість, або `null`.

**41.** Клас, від якого не можна створити екземпляр напряму, лише від нащадків.

**42.** Клас помилки, який зберігає ім'я і в нащадків.

### Рівень 6. Глибше

**43.** Напишіть `set(o, key, value)` за правилами запису (без проксі).

**44.** Що виведе код?

```js
class A { hi() { return "A"; } }
class B extends A { hi() { return super.hi() + "B"; } }
class Z { hi() { return "Z"; } }
Object.setPrototypeOf(B.prototype, Z.prototype);
console.log(new B().hi());
```

**45.** Що виведе код?

```js
function F() {}
console.log(F.__proto__ === Function.prototype, F.prototype.__proto__ === Object.prototype, Object.create(null).__proto__);
```

**46.** Чому `Reflect.construct(Array, [], Stack)` дає справжній масив із методами `Stack`?

**47.** Що виведе код?

```js
const s = Reflect.construct(Array, [1, 2], class Stack { top() { return this.at?.(-1); } });
console.log(Array.isArray(s), s.length, s.top(), s instanceof Array);
```

**48.** Чому рушієві вигідно, щоб прототипи не мінялися після запуску?

**49.** Що виведе код?

```js
const a = { v: 1 };
const p = new Proxy(a, { get: (target, key, receiver) => (key === "v" ? receiver === child : Reflect.get(target, key, receiver)) });
const child = Object.create(p);
console.log(child.v, p.v);
```

**50.** Що виведе код?

```js
const proto = { x: 1 };
const o = Object.create(proto);
const before = o.x;
Object.defineProperty(proto, "x", { get() { return Object.keys(this).length; } });
o.y = 0;
o.z = 0;
console.log(before, o.x, proto.x);
```

### Відповіді

1. Перше — приховане посилання об'єкта. Друге — старий аксесор до нього. Третє — властивість функції, з якої `new` бере прототип для створеного.

2. `1 [ 'y' ] true false`

3. `1 1` — другий `delete` не дістає до батька.

4. `[ 1 ] 0 [ 1, 2 ]` — `push` змінив спільний масив, а присвоєння створило власний.

5. `[ 'b', 'a' ] {"b":2} { b: 2 }` — лише `for…in` дивиться вгору.

6. `1-3 1-2`

7. Вивід:

   ```text
   TypeError
   1 3
   ```

   Успадкована `x` лише для читання забороняє присвоєння, а нову `y` створити можна.

8. `null`. Останній об'єкт перед ним зазвичай `Object.prototype`.

9. `1 3 true 2`

10. `false true` — повернутий об'єкт замінює створений, примітив ігнорується.

11. `false true true` — новий літерал власного `constructor` не має, і його знайдено в `Object.prototype`.

12. Кожен екземпляр отримає власну копію функції. У прототипі вона одна.

13. Виконується конструктор батька без справжніх аргументів, а його поля стають спільними для всіх дітей.

14. `null true function` — `Function.prototype` сам є функцією.

15. `[ false, true, true, false, false, true ]` — генератор має `prototype`, хоч `new` для нього заборонено: від нього наслідують створені генератори.

16. `BA false true`

17. `[ 'x' ] [ 'constructor', 'm' ] [ 's' ]`

18. `field` — конструктор батька викликав `init` дитини, а потім поле дитини перезаписало результат.

19. Вивід:

   ```text
   ReferenceError
   true
   ```

   До `super()` об'єкта ще немає.

20. `this` — завжди найнижчий об'єкт. З другого рівня метод знаходив би сам себе без кінця. `super` рахує від місця, де метод записано.

21. `true false false` — приватне поле додається до самого об'єкта. Через ланцюжок його не знайти.

22. `2 true` — поле класу **визначають**, а не присвоюють, тож гетер без сетера не заважає.

23. Не викликається без `new`; тіло завжди суворе; методи неперелічувані; має мертву зону. Ще приватні поля й правильне наслідування вбудованих.

24. `false true`

25. `false true true false`

26. Масив з іншого вікна чи контексту має інший `Array.prototype`. А звичайний об'єкт із підставленим прототипом пройшов би `instanceof`.

27. `2 string` — замість нуля знайшлася успадкована функція, і до її тексту додали одиницю.

28. `[ '__proto__' ] undefined 1 undefined` — `JSON.parse` і `...` створюють власну властивість, а `Object.assign` **присвоює**, і спрацьовує сетер `__proto__`.

29. `Map` або `Object.create(null)` для словників; відкидати `__proto__`, `constructor`, `prototype` під час злиття; перевіряти важливі прапорці через `Object.hasOwn`.

30. Лише поліфілом: стандартний метод, точна поведінка, перевірка, що його бракує, і неперелічувана властивість.

31. Вивід:

   ```text
   TypeError
   true true
   ```

   Метод просто нема звідки взяти.

32. `undefined undefined 4` — копії переносять лише власні дані. Прототип треба дати окремо.

33. Один з розв'язків:

   ```js
   const chain = (x) => {
     const out = [];
     for (let o = Object.getPrototypeOf(x); o; o = Object.getPrototypeOf(o)) out.push(o.constructor.name);
     return out;
   };
   class A {}
   class B extends A {}
   console.log(chain(new B()), chain([]));
   ```

   ```text
   [ 'B', 'A', 'Object' ] [ 'Array', 'Object' ]
   ```

34. Один з розв'язків:

   ```js
   const create = (proto) => {
     function Temp() {}
     Temp.prototype = proto;
     return new Temp();
   };
   const p = { x: 1 };
   console.log(Object.getPrototypeOf(create(p)) === p, Object.getPrototypeOf(create(null)) === Object.prototype);
   ```

   ```text
   true true
   ```
   Для `null` прийом не працює: `new` підставляє `Object.prototype`.

35. Один з розв'язків:

   ```js
   const inherit = (Child, Parent) => {
     Object.setPrototypeOf(Child.prototype, Parent.prototype);
     Object.setPrototypeOf(Child, Parent);
   };
   function P() {}
   P.make = function () { return new this(); };
   P.prototype.hi = () => "hi";
   function C() {}
   C.prototype.own = 1;
   inherit(C, P);
   const c = C.make();
   console.log(c.hi(), c.own, c.constructor === C);
   ```

   ```text
   hi 1 true
   ```
   Прототип дитини лишився тим самим об'єктом, тож `constructor` і `own` не загубилися.

36. Один з розв'язків:

   ```js
   const allKeys = (start) => {
     const found = {};
     let level = 0;
     for (let o = start; o && o !== Object.prototype; o = Object.getPrototypeOf(o), level++)
       for (const k of Object.getOwnPropertyNames(o)) if (!Object.hasOwn(found, k)) found[k] = level;
     return found;
   };
   class A { m() {} n() {} }
   class B extends A { m() {} f = 1; }
   console.log(allKeys(new B()));
   ```

   ```text
   { f: 0, constructor: 1, m: 1, n: 2 }
   ```

37. Один з розв'язків:

   ```js
   const mixin = (target, ...sources) => {
     for (const s of sources)
       for (const k of Reflect.ownKeys(s)) Object.defineProperty(target, k, { ...Object.getOwnPropertyDescriptor(s, k), enumerable: false });
     return target;
   };
   const sized = { get size() { return this.items.length; } };
   class Box { items = [1, 2]; }
   mixin(Box.prototype, sized);
   const box = new Box();
   box.items.push(3);
   console.log(box.size, Object.keys(Box.prototype));
   ```

   ```text
   3 []
   ```
   `Object.assign` одразу викликав би гетер і скопіював значення, а тут ще й упав би: `items` у джерела немає.

38. Один з розв'язків:

   ```js
   const count = (words) => {
     const seen = new Map();
     for (const w of words) seen.set(w, (seen.get(w) ?? 0) + 1);
     return seen;
   };
   console.log(count(["constructor", "a", "constructor"]));
   ```

   ```text
   Map(2) { 'constructor' => 2, 'a' => 1 }
   ```

39. Один з розв'язків:

   ```js
   const layer = (parent, values) => Object.assign(Object.create(parent), values);
   const global = layer(null, { theme: "light", size: 12 });
   const team = layer(global, { theme: "dark" });
   const mine = layer(team, { size: 14 });
   global.lang = "uk";
   console.log(mine.theme, mine.size, mine.lang);
   delete mine.size;
   console.log(mine.size);
   ```

   ```text
   dark 14 uk
   12
   ```
   Зміну загального рівня видно відразу, а видалення повертає успадковане.

40. Один з розв'язків:

   ```js
   const ownerOf = (o, key) => {
     for (; o; o = Object.getPrototypeOf(o)) if (Object.hasOwn(o, key)) return o;
     return null;
   };
   console.log(ownerOf([], "map") === Array.prototype, ownerOf([], "length"), ownerOf({}, "nope"));
   ```

   ```text
   true [] null
   ```

41. Один з розв'язків:

   ```js
   class Shape {
     constructor() {
       if (new.target === Shape) throw new TypeError("Shape is abstract");
     }
   }
   class Circle extends Shape {}
   console.log(new Circle() instanceof Shape);
   try {
     new Shape();
   } catch (e) {
     console.log(e.message);
   }
   ```

   ```text
   true
   Shape is abstract
   ```

42. Один з розв'язків:

   ```js
   class AppError extends Error {
     get name() { return this.constructor.name; }
   }
   class NotFound extends AppError {}
   const e = new NotFound("no user");
   console.log(String(e), e instanceof AppError, e instanceof Error, Object.keys(e));
   ```

   ```text
   NotFound: no user true true []
   ```
   Гетер у прототипі один, а `this.constructor` у кожного свій.

43. Один з розв'язків:

   ```js
   const set = (receiver, key, value) => {
     for (let o = receiver; o; o = Object.getPrototypeOf(o)) {
       const d = Object.getOwnPropertyDescriptor(o, key);
       if (!d) continue;
       if (!("value" in d)) return d.set ? (d.set.call(receiver, value), true) : false;
       if (!d.writable) return false;
       break;
     }
     if (Object.hasOwn(receiver, key)) return Reflect.defineProperty(receiver, key, { value });
     return Reflect.defineProperty(receiver, key, { value, writable: true, enumerable: true, configurable: true });
   };
   const base = Object.freeze({ x: 1 });
   const o = Object.create(base);
   console.log(set(o, "x", 2), set(o, "y", 3), o, Reflect.set(o, "x", 2));
   ```

   ```text
   false true { y: 3 } false
   ```

44. `ZB` — `super` іде від домашнього об'єкта `B.prototype`, але його прототип читає в мить виклику.

45. `true true undefined` — в об'єкта без предків навіть аксесора `__proto__` немає.

46. Об'єкт створює `Array`, а прототип бере з третього аргументу, який стає `new.target`. Саме це робить `super()` у класі.

47. `true 2 undefined false` — масив справжній, але в ланцюжку `Stack` немає `Array.prototype`, тож і `at` немає.

48. Він запам'ятовує «для об'єктів цієї форми метод лежить ось тут» і стежить за дійсністю цього запису. Зміна прототипу скасовує запис, і код, що на нього спирався, оптимізують наново.

49. `true false` — пошук дійшов до проксі вгорі ланцюжка і передав йому того, з кого почали.

50. `1 2 1` — властивість підмінили гетером, і `this` у ньому — той, у кого спитали.
