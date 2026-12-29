# ООП: наслідування

Дитина отримує від батьків риси, про які не просила, і разом із ними — батькові боргові розписки. З класами так само: `extends` одним словом дає всі методи й **усі зобов'язання** батька. Тому спершу зрозуміймо, як це працює, а потім — чому беруть це рідше, ніж здається.

Пов'язані нотатки: [[ООП — зміст]], [05-polymorphism.md](05-polymorphism.md), [06-composition.md](06-composition.md), [prototypal-inheritance.md](../prototypal-inheritance.md), [this.md](../this.md), [03-liskov-substitution.md](../SOLID/03-liskov-substitution.md), [classes.md](../../typescript/classes.md).

---

## 1. Дві різні речі під одним словом

1. **Спільний тип.** Код, що приймає `Animal`, прийме й `Dog`.
2. **Спільний код.** `Dog` не пише `move` заново.

Мови на кшталт Java дають перше через `interface`, а `extends` — обидва відразу. Плутанина починається, коли потрібне лише друге, а беруть обидва.

**Перевірка словом «є».** `Dog` **є** `Animal` — гаразд. `Car` **є** `Engine` — ні, вона його **має**. Але й «є» замало: квадрат є прямокутником у геометрії, а в коді зі змінними сторонами — ні ([03-liskov-substitution.md](../SOLID/03-liskov-substitution.md)). Точніше питання: **чи виконає нащадок усі обіцянки батька?**

## 2. Основи

```js
class Animal {
  constructor(name) {
    this.name = name;
  }
  move(distance) {
    return `${this.name} moved ${distance}m`;
  }
}

class Dog extends Animal {
  constructor(name, breed) {
    super(name);
    this.breed = breed;
  }
  bark() {
    return `${this.name}: Woof!`;
  }
  move(distance) {
    return `${super.move(distance)} and wagged its tail`;
  }
}

class Puppy extends Dog {}

const rex = new Dog('Rex', 'collie');
console.log(rex.bark());
console.log(rex.move(5));
console.log(new Puppy('Bim', 'pug').move(1));
console.log(rex instanceof Animal, new Animal('x') instanceof Dog);
```

```
Rex: Woof!
Rex moved 5m and wagged its tail
Bim moved 1m and wagged its tail
true false
```

- `super(name)` викликає конструктор батька. Без нього в нащадка немає `this`.
- `super.move(…)` викликає версію батька з перевизначеного методу.
- `Puppy` без конструктора отримує такий: `constructor(...args) { super(...args); }`.

## 3. Що насправді робить `extends`

Він тягне **дві** стрілки:

```js
class Base {
  static create() {
    return new this();
  }
  hello() {
    return 'hello';
  }
}
class Derived extends Base {}

console.log(Object.getPrototypeOf(Derived.prototype) === Base.prototype);
console.log(Object.getPrototypeOf(Derived) === Base);
console.log(Derived.create() instanceof Derived, Object.hasOwn(Derived, 'create'));

const chain = (object) => {
  const names = [];
  for (let p = Object.getPrototypeOf(object); p; p = Object.getPrototypeOf(p)) names.push(p.constructor.name);
  return names.join(' -> ');
};
console.log(chain(new Derived()));
```

```
true
true
true false
Derived -> Base -> Object
```

```text
екземпляр → Derived.prototype → Base.prototype → Object.prototype → null     методи
            Derived           → Base           → Function.prototype          static
```

Методи **не копіюються**: їх щоразу шукають ланцюжком. Тому `new this()` у статичному методі створює нащадка: `this` там — той клас, що ліворуч від крапки.

**Пастка статичного поля.** Читання йде ланцюжком, а запис створює власне:

```js
class Base {
  static count = 0;
  static list = [];
}
class Derived extends Base {}
Derived.count++;
Derived.list.push('x');
console.log(Base.count, Derived.count, Base.list, Object.hasOwn(Derived, 'count'), Object.hasOwn(Derived, 'list'));
```

```
0 1 [ 'x' ] true false
```

Лічильник роздвоївся, а масив лишився спільним: його не перезаписали, а змінили.

## 4. Порядок створення — і головна пастка

```js
class Widget {
  size = console.log('1 base field');
  constructor() {
    console.log('2 base constructor');
    this.render();
  }
  render() {
    console.log('base render');
  }
}
class Button extends Widget {
  label = (console.log('4 child field'), 'OK');
  constructor() {
    super();
    console.log('5 child constructor');
  }
  render() {
    console.log('3 child render, label =', this.label);
  }
}
new Button();
```

```
1 base field
2 base constructor
3 child render, label = undefined
4 child field
5 child constructor
```

Батько викликав `render`, а спрацював метод **нащадка**, поля якого ще не існували. Звідси правило: **конструктор не викликає методів, які можна перевизначити.**

Що робити натомість: малювати окремим викликом, рахувати ліниво в гетері або зібрати все у статичній фабриці, яка спершу створює, потім викликає `render`.

### 4.1. Чому `this` недоступний до `super()`

```js
class Base {}
class Bad extends Base {
  constructor() {
    this.x = 1;
    super();
  }
}
class Missing extends Base {
  constructor() {}
}
class Fine extends Base {
  constructor(text) {
    const parsed = JSON.parse(text);
    super();
    this.parsed = parsed;
  }
}
for (const Class of [Bad, Missing]) {
  try {
    new Class();
  } catch (error) {
    console.log(error.name, error.message);
  }
}
console.log(new Fine('{"a":1}').parsed);
```

```
ReferenceError Must call super constructor in derived class before accessing 'this' or returning from derived constructor
ReferenceError Must call super constructor in derived class before accessing 'this' or returning from derived constructor
{ a: 1 }
```

У ланцюжку класів об'єкт створює **найвищий** батько: лише він знає, чи це має бути звичайний об'єкт, чи `Array`, чи `Error` з прихованими комірками. Нащадок отримує готовий із `super()`. Звичайний код до `super()` дозволено, не можна лише чіпати `this`.

## 5. Перевизначення: що саме перекривається

### 5.1. Поле перекриває метод і гетер

```js
class Base {
  get title() {
    return 'from getter';
  }
  greet() {
    return 'method';
  }
}
class Child extends Base {
  title = 'from field';
  greet = () => 'field';
}
class GrandChild extends Child {
  greet() {
    return 'overridden?';
  }
}
console.log(new Child().title, '|', new GrandChild().greet());
```

```
from field | field
```

Поле кладеться **на сам екземпляр**, а пошук починається з екземпляра. Тому:

- гетер батька нащадок може затулити полем — непомітно;
- метод, записаний полем-стрілкою, нащадок **не може** перевизначити звичайним методом, і `super.greet()` його не знайде.

### 5.2. Половина пари

```js
class Base {
  #v = 1;
  get v() {
    return this.#v;
  }
  set v(x) {
    this.#v = x;
  }
}
class OnlyGetter extends Base {
  get v() {
    return super.v * 10;
  }
}
const o = new OnlyGetter();
try {
  o.v = 5;
} catch (error) {
  console.log(o.v, error.message);
}
```

```
10 Cannot set property v of #<OnlyGetter> which has only a getter
```

Гетер і сетер — **одна** властивість. Перевизначили гетер — сетер зник; потрібен і другий: `set v(x) { super.v = x; }`.

### 5.3. `super` прив'язаний до місця написання

```js
class A {
  who() {
    return 'A';
  }
}
class B extends A {
  who() {
    return `B>${super.who()}`;
  }
}
class C extends B {
  who() {
    return `C>${super.who()}`;
  }
}
console.log(new C().who());

const borrowed = { who: B.prototype.who };
console.log(borrowed.who());
```

```
C>B>A
B>A
```

`super` — не «батько об'єкта `this`», а «батько того класу, **де метод написано**». Якби було інакше, `C` → `B` пішло б по колу: `this` скрізь той самий `C`. Тому й позичений метод досі знаходить `A`.

### 5.4. `override`

```ts
class Product {
  describe(): string {
    return 'product';
  }
}
class Book extends Product {
  override show(): string {
    return 'book';
  }
}
```

Компілятор: `This member cannot have an 'override' modifier because it is not declared in the base class 'Product'`. З `noImplicitOverride` слово обов'язкове всюди, і перейменування в батька видно одразу.

## 6. `protected`: двері для родичів

```ts
class Counter {
  protected count = 0;
  increment(): number {
    return ++this.count;
  }
}
class ResettableCounter extends Counter {
  reset(): void {
    this.count = 0;
  }
}
const counter = new ResettableCounter();
counter.increment();
counter.reset();
console.log(counter.increment(), Object.keys(counter));
```

```
1 [ 'count' ]
```

`protected` є лише в TypeScript: під час виконання `count` — звичайна властивість. У JavaScript `#`-полів нащадок не бачить зовсім.

Думайте про `protected` як про **другий публічний інтерфейс** — для авторів нащадків. Його так само важко потім змінити. Краще відкрити вузький метод (`protected setCount(n)` з перевіркою), ніж саме поле.

## 7. Наслідування від вбудованих класів

### 7.1. `Error` — найкорисніше наслідування

```js
class AppError extends Error {
  constructor(message, options) {
    super(message, options);
    this.name = this.constructor.name;
  }
}
class HttpError extends AppError {
  constructor(status, options) {
    super(`HTTP ${status}`, options);
    this.status = status;
  }
  get canRetry() {
    return this.status >= 500 || this.status === 429;
  }
}
class ValidationError extends AppError {
  constructor(field, message) {
    super(message);
    this.field = field;
  }
}

const describe = (error) => {
  if (error instanceof ValidationError) return `fix "${error.field}": ${error.message}`;
  if (error instanceof HttpError) return `${error} retry=${error.canRetry}`;
  if (error instanceof AppError) return `known: ${error.message}`;
  return `bug: ${error.message}`;
};
for (const error of [new HttpError(503), new ValidationError('email', 'Required'), new AppError('Offline'), new TypeError('x is undefined')]) {
  console.log(describe(error));
}
```

```
HttpError: HTTP 503 retry=true
fix "email": Required
known: Offline
bug: x is undefined
```

Чому тут наслідування доречне: відношення «є» справжнє, рівнів мало, перевизначень майже немає, а `instanceof` — саме те, що треба в `catch`. Перевіряють **від вужчого до ширшого**.

`this.constructor.name` зручний, але після стиснення коду назва стане `t`. Якщо ім'я потрапляє в журнали чи порівняння, пишіть його рядком: `name = 'HttpError'`.

### 7.2. `Array` і `Symbol.species`

```js
class Stack extends Array {
  top() {
    return this.at(-1);
  }
}
const stack = Stack.from([1, 2, 3]);
const doubled = stack.map((x) => x * 2);
console.log(doubled instanceof Stack, doubled.top(), new Stack(3).length);

class PlainResults extends Array {
  static get [Symbol.species]() {
    return Array;
  }
}
console.log(PlainResults.from([1, 2]).map((x) => x) instanceof PlainResults);
```

```
true 6 3
false
```

- `map`, `filter`, `slice` створюють об'єкт **того самого класу**; `Symbol.species` це змінює.
- `new Stack(3)` — масив із трьох дірок, а не з числа 3: конструктор `Array` дістався теж.
- `Stack` разом із `top` отримав `splice`, `sort`, запис за індексом. Стек, у який можна вставити всередину, — уже не стек. Краще **мати** масив: [06-composition.md](06-composition.md).

## 8. Крихкий базовий клас

Найважливіший розділ. Хочемо рахувати додавання до множини:

```js
class Collection {
  items = new Set();
  add(x) {
    this.items.add(x);
    return this;
  }
  addAll(list) {
    for (const x of list) this.add(x);
    return this;
  }
}

class CountingCollection extends Collection {
  added = 0;
  add(x) {
    this.added++;
    return super.add(x);
  }
  addAll(list) {
    this.added += list.length;
    return super.addAll(list);
  }
}
console.log(new CountingCollection().addAll(['a', 'b', 'c']).added);
```

```
6
```

Шість замість трьох: `addAll` батька всередині кличе `this.add`, а це вже метод нащадка. Приберемо `addAll` з нащадка — запрацює. Але завтра автор батька прискорить `addAll`, писатиме прямо в `items`, і лічильник покаже нуль. **Батько не змінив жодної обіцянки, а нащадок зламався.**

Нащадок залежить не лише від того, **що** робить батько, а й від того, **хто кого кличе всередині**. Наслідування пробиває інкапсуляцію.

Те саме є і в стандартній бібліотеці:

```js
class LoggedMap extends Map {
  log = [];
  set(key, value) {
    this.log?.push(key);
    return super.set(key, value);
  }
}
const map = new LoggedMap([['a', 1]]);
map.set('b', 2);
console.log(map.size, map.log);
```

```
2 [ 'b' ]
```

Конструктор `Map` заповнює себе через `this.set`, коли поля `log` ще не існує. Без `?.` це впало б, а з ним перший запис загублено.

**Правило:** клас або **спроєктовано для наслідування** (сказано, які методи можна перевизначати й хто їх кличе), або від нього не наслідують. Для власних класів тримайтеся трьох звичок:

- одне перевизначуване місце на одну дію;
- публічний метод викликає захищений гачок, а не інший публічний;
- за межами свого коду — композиція.

## 9. Інші хвороби

- **Відмова від спадку** (*refused bequest*): `class Penguin extends Bird { fly() { throw … } }`. Батько обіцяв те, чого нащадок не може.
- **Наслідування заради помічників:** `class OrderService extends Logger`. Замовлення не є журналом.
- **Глибока гора:** щоб зрозуміти один виклик, відкривають п'ять файлів (ефект йо-йо).
- **Вибух поєднань:** `Admin`, `Guest`, `Premium`, `PremiumAdmin`… Одна вісь на `extends` — друга вже не вміщається.
- **Тип, що змінюється:** `Student` стає `Employee`, але клас об'єкта не міняють. Це роль, а не вид: `person.roles`.

| Глибина | Оцінка |
|---|---|
| 1 | звичайна |
| 2 | є причина |
| 3 і більше | майже завжди композиція |

## 10. Коли наслідувати

Усі відповіді мають бути «так»:

1. Нащадок виконує **кожну** обіцянку батька?
2. Відношення не зміниться за життя об'єкта?
3. Батько мій або спроєктований для цього?
4. Вісь різниці **одна**?
5. Мені потрібен спільний **тип**, а не лише код?

Добрі випадки: ієрархія помилок; вебкомпонент (`extends HTMLElement`, інакше ніяк); шаблонний метод у межах одного модуля; вузли синтаксичного дерева.

Закрити клас від наслідування в JavaScript можна лише вручну:

```js
class Token {
  constructor() {
    if (new.target !== Token) throw new TypeError('Token is final');
  }
}
class Fake extends Token {}
try {
  new Fake();
} catch (error) {
  console.log(error.message);
}
```

```
Token is final
```

## 11. `extends` приймає вираз

```js
const withTimestamps = (Base) =>
  class extends Base {
    createdAt = 0;
    touch(now) {
      this.updatedAt = now;
      return this;
    }
  };
class Note {
  text = 'hi';
}
class TimedNote extends withTimestamps(Note) {}
const note = new TimedNote().touch(5);
console.log(note.text, note.createdAt, note.updatedAt, note instanceof Note);

class NullProto extends null {
  static make() {
    return Object.create(NullProto.prototype);
  }
}
console.log('toString' in NullProto.make());
```

```
hi 0 5 true
false
```

Функція, що приймає клас і повертає новий, — **міксин**. Так обходять межу «лише один батько»; докладно в [06-composition.md](06-composition.md).

## 12. Як позбутися зайвого наслідування

1. Випишіть, які методи батька нащадок **справді** використовує.
2. Додайте поле з екземпляром батька, методи перенаправте на нього.
3. Приберіть `extends` і подивіться, що зламалося: це справжні залежності.
4. Якщо потрібен спільний тип, опишіть його інтерфейсом.

## 13. Кілька способів думати

| Модель | Суть |
|---|---|
| **Спадок** | беруть усе разом із боргами |
| **Ланцюжок запитань** | «ти вмієш `move`? ні → а батько?» |
| **Кістяк і гачки** | батько тримає порядок, нащадок заповнює місця |
| **Шлюб** | легко укласти, важко розірвати: композиція — це робота за договором |

## 14. Ключовий приклад: рахувати додане — трьома способами

```js
class Collection {
  #items = new Set();
  add(x) {
    this.insert(x);
    return this;
  }
  addAll(list) {
    for (const x of list) this.insert(x);
    return this;
  }
  insert(x) {
    this.#items.add(x);
  }
  get size() {
    return this.#items.size;
  }
}

class CountingByHook extends Collection {
  added = 0;
  insert(x) {
    this.added++;
    super.insert(x);
  }
}

class CountingWrapper {
  #inner;
  added = 0;
  constructor(inner) {
    this.#inner = inner;
  }
  add(x) {
    this.added++;
    this.#inner.add(x);
    return this;
  }
  addAll(list) {
    const items = [...list];
    this.added += items.length;
    this.#inner.addAll(items);
    return this;
  }
  get size() {
    return this.#inner.size;
  }
}

class ObservableCollection extends EventTarget {
  #inner = new Collection();
  add(x) {
    this.#inner.add(x);
    this.dispatchEvent(new CustomEvent('add', { detail: x }));
    return this;
  }
  addAll(list) {
    for (const x of list) this.add(x);
    return this;
  }
  get size() {
    return this.#inner.size;
  }
}

const hooked = new CountingByHook().add('a').addAll(['a', 'b']);
const wrapped = new CountingWrapper(new Collection()).add('a').addAll(['a', 'b']);
let heard = 0;
const observable = new ObservableCollection();
observable.addEventListener('add', () => heard++);
observable.add('a').addAll(['a', 'b']);
console.log(hooked.added, hooked.size, '|', wrapped.added, wrapped.size, '|', heard, observable.size);
```

```
3 2 | 3 2 | 3 2
```

**Спосіб 1 — наслідування з одним гачком** ✓. Батько **обіцяє**: усе додавання йде через `insert`. Коротко, але працює лише для свого, підготовленого батька. І гачок видно всім: у JavaScript немає `protected`.

**Спосіб 2 — обгортка** ✓. Знає тільки публічний договір, тож будь-яка внутрішня зміна `Collection` її не зачепить. Обгортає і чужий клас, і навіть іншу обгортку. Ціна — перенаправлені методи.

**Спосіб 3 — подія** ✓. Колекція не знає про лічильник узагалі; слухачів може бути скільки завгодно. (А `extends EventTarget` тут саме той випадок, коли батька для цього й зробили.)

**Урок:** наслідування безпечне, коли батько **сам сказав**, де його можна змінювати. Коли не сказав, обгортайте.

## Передбачте

1. `class A { constructor() { this.v = this.make(); } make() { return 'A'; } }`, нащадок перевизначив `make`, який повертає `this.word`, де `word = 'B'` — поле. Чому дорівнює `v`? 2. `class B extends A {}` без конструктора. Чи дійдуть аргументи `new B(1, 2)` до `A`? 3. `Derived.count++`, де `count` статичне в `Base`. Що станеться з `Base.count`?

*Міркування:* 1 — `undefined`: спрацював метод нащадка, а поле ще не створене. 2 — так, типовий конструктор передає всі. 3 — нічого: прочитали `Base.count`, а записали вже у власну властивість `Derived`.

## Типові помилки

| Помилка | Правильно |
|---|---|
| Перевизначуваний метод у конструкторі батька | окремий виклик або фабрика |
| `this` до `super()` | спершу `super(...)` |
| `greet = () => …` у класі для наслідування | звичайний метод |
| Перевизначити лише гетер | гетер і сетер разом |
| `extends` заради двох зручних методів | поле або імпорт |
| `extends Array` для стека | масив усередині |
| Порожній чи `throw`-метод у нащадку | інша ієрархія або вузькі інтерфейси |
| `instanceof` від ширшого до вужчого | найвужчий перший |

## Коротко

- `extends` з'єднує два ланцюжки: прототипи екземплярів і самі класи.
- Порядок: поля батька → конструктор батька → поля нащадка → решта конструктора нащадка.
- Поле на екземплярі перекриває і гетер, і метод прототипу.
- `super` залежить від місця, де написано метод, а не від `this`.
- Нащадок залежить від внутрішніх викликів батька — звідси крихкість.
- Наслідуйте, коли нащадок виконує всі обіцянки, вісь одна, а батько до цього готовий. Інакше — композиція.

---

## Задачі для закріплення

Задач: 34, від простих до складних. Спершу дайте відповідь, потім запустіть у Node.js 24. Зберігайте код у файл `.cjs`: у модулях діє строгий режим, і кілька відповідей були б іншими.

### Рівень 1. Основи

**1.** Успадкований метод.

```js
class A { hi() { return 'hi'; } }
class B extends A {}
console.log(new B().hi(), Object.hasOwn(B.prototype, 'hi'));
```

**2.** `super.method()`.

```js
class A { hi() { return 'A'; } }
class B extends A { hi() { return `${super.hi()}B`; } }
console.log(new B().hi());
```

**3.** Без `super()` у конструкторі.

```js
class A {}
class B extends A { constructor() {} }
try { new B(); } catch (e) { console.log(e.name); }
```

**4.** `instanceof` уздовж ланцюжка.

```js
class A {} class B extends A {} class C extends B {}
const b = new B();
console.log(b instanceof A, b instanceof B, b instanceof C);
```

**5.** Типовий конструктор.

```js
class A { constructor(...args) { this.args = args; } }
class B extends A {}
console.log(new B(1, 2).args);
```

**6.** Скільки ланок до `null`?

```js
class A {} class B extends A {} class C extends B {}
let n = 0;
for (let p = Object.getPrototypeOf(new C()); p; p = Object.getPrototypeOf(p)) n++;
console.log(n);
```

### Рівень 2. Порядок і перекриття

**7.** Метод нащадка в конструкторі батька.

```js
class A { constructor() { this.v = this.make(); } make() { return 'A'; } }
class B extends A { word = 'B'; make() { return this.word; } }
const b = new B();
console.log(b.v, b.word);
```

**8.** Поле нащадка затирає зроблене батьком.

```js
class A { constructor() { this.setup(); } setup() {} }
class B extends A { list = []; setup() { this.list = ['ready']; } }
console.log(new B().list);
```

**9.** Стрілка-поле проти методу.

```js
class A { go = () => 'A'; }
class B extends A { go() { return 'B'; } }
console.log(new B().go(), B.prototype.go());
```

**10.** `super` до методу-стрілки.

```js
class A { go = () => 'A'; }
class B extends A { run() { return typeof super.go; } }
console.log(new B().run());
```

**11.** Лише гетер у нащадку.

```js
class A { _v = 1; get v() { return this._v; } set v(x) { this._v = x; } }
class B extends A { get v() { return -super.v; } }
class C extends A { get v() { return -super.v; } set v(x) { super.v = x; } }
const c = new C();
c.v = 5;
try { new B().v = 5; } catch (e) { console.log(e.name); }
const b = new B();
b.v = 5;
console.log(b.v, c.v);
```

**12.** Статичне поле в нащадку.

```js
class A { static n = 0; }
class B extends A {}
B.n += 5;
console.log(A.n, B.n);
```

**13.** `new this()` у статичному методі.

```js
class A { static make() { return new this(); } }
class B extends A {}
console.log(B.make().constructor.name);
```

**14.** `super` у статичному методі.

```js
class A { static who() { return 'A'; } }
class B extends A { static who() { return `${super.who()}B`; } }
console.log(B.who());
```

**15.** `super` у звичайному об'єкті.

```js
const base = { hi() { return `hi, ${this.name}`; } };
const child = { __proto__: base, name: 'Ann', hi() { return `${super.hi()}!`; } };
console.log(child.hi());
```

### Рівень 3. Вбудовані й помилки

**16.** Своя помилка з причиною.

```js
class ConfigError extends Error { name = 'ConfigError'; }
const e = new ConfigError('Bad port', { cause: new RangeError('70000') });
console.log(String(e), '|', e.cause.message, e instanceof Error);
```

**17.** Порядок перевірок.

```js
class A extends Error {} class B extends A {}
const kind = (e) => (e instanceof A ? 'A' : e instanceof B ? 'B' : '?');
console.log(kind(new B()));
```

**18.** `map` на нащадку масиву.

```js
class List extends Array { sum() { return this.reduce((a, b) => a + b, 0); } }
console.log(List.from([1, 2, 3]).map((x) => x * 2).sum());
```

**19.** Свій конструктор у нащадка масиву.

```js
class List extends Array { constructor(...items) { super(); this.push(...items); } }
console.log(new List(3).length, new Array(3).length, List.from([1, 2]).filter(() => false).length);
```

**20.** `Map`, що повертає типове значення.

```js
class DefaultMap extends Map { #make; constructor(make) { super(); this.#make = make; } get(key) { if (!this.has(key)) this.set(key, this.#make()); return super.get(key); } }
const groups = new DefaultMap(() => []);
groups.get('a').push(1); groups.get('a').push(2);
console.log(groups.get('a'), groups.size);
```

**21.** Подвійна лічба.

```js
class A { add() { this.log?.(); } addAll(n) { for (let i = 0; i < n; i++) this.add(); } }
class B extends A { count = 0; add() { this.count++; } addAll(n) { this.count += n; super.addAll(n); } }
const b = new B();
b.addAll(3);
console.log(b.count);
```

### Рівень 4. Напишіть

**22.** Фігури з `describe()` у батька.

```js
class Shape { describe() { return `${this.constructor.name} ${this.area().toFixed(2)}`; } }
class Circle extends Shape { constructor(r) { super(); this.r = r; } area() { return Math.PI * this.r ** 2; } }
class Square extends Shape { constructor(a) { super(); this.a = a; } area() { return this.a ** 2; } }
console.log([new Circle(1), new Square(3)].map((s) => s.describe()));
```

**23.** Журнал із часом через гачок `format`.

```js
class Logger { format(text) { return text; } log(text) { return this.format(text); } }
class TimedLogger extends Logger { #clock; constructor(clock) { super(); this.#clock = clock; } format(text) { return `[${this.#clock()}] ${super.format(text)}`; } }
console.log(new TimedLogger(() => '10:00').log('start'));
```

**24.** Клас, який не можна наслідувати.

```js
class Final { constructor() { if (new.target !== Final) throw new TypeError('final'); } }
try { new (class extends Final {})(); } catch (e) { console.log(e.message, new Final() instanceof Final); }
```

**25.** Перепишіть `class Stack extends Array` композицією.

```js
class Stack { #a = []; push(x) { this.#a.push(x); return this; } pop() { return this.#a.pop(); } get size() { return this.#a.length; } }
const s = new Stack().push(1).push(2);
console.log(s.pop(), s.size, typeof s.splice);
```

**26.** Міксин «порівнюване».

```js
const Comparable = (Base) => class extends Base { lt(o) { return this.valueOf() < o.valueOf(); } max(o) { return this.lt(o) ? o : this; } };
class Weight extends Comparable(Object) { constructor(kg) { super(); this.kg = kg; } valueOf() { return this.kg; } }
console.log(new Weight(3).lt(new Weight(5)), new Weight(3).max(new Weight(5)).kg);
```

**27.** Чи перевизначено метод?

```js
class A { m() {} n() {} } class B extends A { m() {} }
const overridden = (Class, name) => Object.hasOwn(Class.prototype, name) && name in Object.getPrototypeOf(Class.prototype);
console.log(overridden(B, 'm'), overridden(B, 'n'));
```

### Рівень 5. Судження

**28.** Чому `class Car extends Engine` — погано?

**29.** Що таке крихкий базовий клас?

**30.** `protected` чи `private`: у чому різниця і де вона діє?

**31.** `PremiumAdmin`, `PremiumGuest`, `BasicAdmin`… Що робити?

**32.** Чому `Student extends Person` може виявитися хибним?

**33.** Чому наслідування помилок зазвичай вдале?

**34.** `class ApiClient extends EventEmitter` чи поле `events`?

### Відповіді

1. `hi false` — метод не скопійовано, його знайдено ланцюжком
2. `AB`.
3. `ReferenceError`.
4. `true true false`.
5. `[ 1, 2 ]`.
6. `4` — `C`, `B`, `A`, `Object`
7. `undefined B` — поле `word` з'явилося після `super()`
8. `[]` — `setup` спрацював, а потім поле записало порожній масив
9. `A B` — поле лежить на екземплярі й перемагає
10. `undefined` — на прототипі `go` немає
11. `-1 -5` — у нестрогому коді запис у `b.v` мовчки пропав
12. `0 5`.
13. `B`.
14. `AB`.
15. `hi, Ann!`.
16. `ConfigError: Bad port | 70000 true`.
17. `A` — широка перевірка перша, тож до вузької не дійшло
18. `12`.
19. `1 3 1` — `filter` починає з `new List(0)`, а власний конструктор чесно додав туди нуль. Вбудовані методи чекають від конструктора поведінки `Array`
20. `[ 1, 2 ] 1`.
21. `6`.
22. `[ 'Circle 3.14', 'Square 9.00' ]`.
23. `[10:00] start`.
24. `final true`.
25. `2 1 undefined`.
26. `true 5`.
27. `true false`.
28. Машина має двигун, а не є ним. Назовні стирчали б `ignite` і `cylinders`, а замінити двигун чи поставити два було б неможливо.
29. Внутрішня зміна батька, яка не порушує жодної його обіцянки, ламає нащадка, бо той залежав від того, хто кого викликає всередині.
30. `protected` видно ще й нащадкам. Обидва перевіряє лише компілятор TypeScript; під час виконання замок дає тільки `#`.
31. Дві незалежні осі: план і роль. Зробіть їх двома полями, поведінку візьміть із таблиць чи стратегій.
32. Людина закінчує навчання або водночас працює, а клас об'єкта не змінити. Це роль, яку людина має.
33. Відношення «є» справжнє, ієрархія неглибока, поведінку майже не перевизначають, а `instanceof` потрібен у `catch`.
34. Якщо підписка — частина обіцянки клієнта, наслідування прийнятне: клас для цього створено. Але тоді будь-хто може й викликати `emit`. Поле з одним методом `on` тримає межу міцніше.
