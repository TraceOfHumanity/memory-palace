# ООП: об'єкти й класи

Уявіть гру, де здоров'я гравця лежить в одному масиві, ім'я — в іншому, а функція «поранити» — у третьому файлі. Переплутали індекс — і поранено не того. Об'єкт кладе **дані й дії над ними в одне місце**, а клас дозволяє робити такі об'єкти за одним зразком.

Пов'язані нотатки: [[ООП — зміст]], [02-encapsulation.md](02-encapsulation.md), [prototypal-inheritance.md](../prototypal-inheritance.md), [this.md](../this.md), [classes.md](../../typescript/classes.md), [Object.md](../data-structures/Object/Object.md).

---

## 1. Три речі, які має кожен об'єкт

| | Питання | Приклад |
|---|---|---|
| **Стан** | що він зараз пам'ятає? | `hp: 80` |
| **Поведінка** | що він уміє? | `hit(damage)` |
| **Тотожність** | котрий саме це об'єкт? | два гравці з однаковим `hp` — різні гравці |

```js
const makePlayer = (name) => ({
  name,
  hp: 100,
  hit(damage) {
    this.hp = Math.max(0, this.hp - damage);
    return this.hp;
  },
});

const ann = makePlayer('Ann');
const twin = makePlayer('Ann');
ann.hit(30);
console.log(ann.hp, twin.hp, ann === twin);
```

```
70 100 false
```

Стан у кожного свій, поведінка однакова, а `===` порівнює саме тотожність: чи це той самий об'єкт у пам'яті.

**Об'єкт** — конкретна річ. **Клас** — опис, за яким такі речі роблять. Об'єкт, зроблений за класом, називають його **екземпляром** (*instance*).

## 2. Чотири способи створити об'єкт

```js
const literal = { name: 'Ann', greet() { return `Hi, ${this.name}`; } };

const createUser = (name) => ({ greet: () => `Hi, ${name}` });

class User {
  constructor(name) {
    this.name = name;
  }
  greet() {
    return `Hi, ${this.name}`;
  }
}

const proto = { greet() { return `Hi, ${this.name}`; } };
const linked = Object.create(proto, { name: { value: 'Ann', enumerable: true } });

console.log(literal.greet(), '|', createUser('Ann').greet(), '|', new User('Ann').greet(), '|', linked.greet());
```

```
Hi, Ann | Hi, Ann | Hi, Ann | Hi, Ann
```

| Спосіб | Коли |
|---|---|
| Літерал | об'єкт один: налаштування, набір функцій |
| Фабрика (функція, що повертає об'єкт) | потрібна приватність без `this`, об'єктів небагато |
| Клас | багато однотипних об'єктів, `instanceof`, наслідування |
| `Object.create` | рідко; показує, що під класом лежить прототип |

У JavaScript клас **не обов'язковий** для ООП. Обов'язкова думка: дані й правила, що їх стосуються, живуть разом.

## 3. Анатомія класу

```js
class Order {
  static #nextId = 1;
  static MAX_LINES = 3;

  id = Order.#nextId++;
  #lines = [];

  constructor(customer) {
    this.customer = customer;
  }

  add(title, price) {
    if (this.#lines.length === Order.MAX_LINES) throw new Error('Order is full');
    this.#lines.push({ title, price });
    return this;
  }

  get total() {
    return this.#sum();
  }

  #sum() {
    return this.#lines.reduce((acc, line) => acc + line.price, 0);
  }

  static of(customer, ...lines) {
    return lines.reduce((order, [title, price]) => order.add(title, price), new Order(customer));
  }
}

const first = Order.of('Ann', ['tea', 40], ['cake', 90]);
const second = new Order('Bob');
console.log(first.id, first.total, second.id, second.total);
console.log(first);
```

```
1 130 2 0
Order { id: 1, customer: 'Ann' }
```

| Частина | Навіщо |
|---|---|
| `id = …` | **поле**: своє значення в кожному екземплярі |
| `#lines` | **приватне поле**: ззовні недосяжне |
| `constructor` | виконується під час `new`, приймає початкові дані |
| `add()` | **метод**: дія над екземпляром |
| `get total()` | **гетер**: читається як властивість, рахується щоразу |
| `#sum()` | приватний метод |
| `static` | належить самому класу, а не екземплярам |

`return this` в `add` дозволяє писати виклики **ланцюжком**: `order.add(…).add(…)`.

## 4. Де все це лежить

Три різні місця, і саме їх плутають найчастіше:

```js
class Lamp {
  static count = 0;
  on = false;
  toggle() {
    this.on = !this.on;
    return this.on;
  }
  toggleBound = () => this.toggle();
}

const a = new Lamp();
const b = new Lamp();
console.log(Object.keys(a));
console.log(Object.getOwnPropertyNames(Lamp.prototype));
console.log(Object.hasOwn(Lamp, 'count'), a.count);
console.log(a.toggle === b.toggle, a.toggleBound === b.toggleBound);
```

```
[ 'on', 'toggleBound' ]
[ 'constructor', 'toggle' ]
true undefined
true false
```

| Місце | Що там | Скільки копій |
|---|---|---|
| **Екземпляр** | поля, стрілки-поля | по одній на кожен об'єкт |
| **`Lamp.prototype`** | звичайні методи, гетери, `constructor` | одна на всіх |
| **Сам `Lamp`** | `static` | одна |

Коли пишете `a.toggle()`, рушій шукає `toggle` в `a`, не знаходить і йде до `Lamp.prototype`. Сто тисяч ламп користуються одним методом. А стрілка-поле створюється сто тисяч разів: зручна для колбеків, але не безкоштовна.

**Пастка спільного стану.** Об'єкт на прототипі або в `static` — один на всіх:

```js
class Team {
  static members = [];
  static join(name) {
    this.members.push(name);
  }
  own = [];
}
Team.join('Ann');
const red = new Team();
const blue = new Team();
red.own.push('Bob');
console.log(Team.members, red.own, blue.own);
```

```
[ 'Ann' ] [ 'Bob' ] []
```

Поле `own = []` виконується **під час кожного `new`**, тож масиви різні. Статичне виконалося один раз, коли клас створювали.

## 5. У якому порядку все відбувається

```js
const log = (label, value) => {
  console.log(label);
  return value;
};

class Demo {
  static [log('1 computed name', 'x')] = log('3 static field');
  [log('2 computed name', 'y')] = log('5 instance field');
  static {
    log('4 static block');
  }
  constructor() {
    log('6 constructor body');
  }
}
console.log('class is ready');
new Demo();
```

```
1 computed name
2 computed name
3 static field
4 static block
class is ready
5 instance field
6 constructor body
```

1. **Один раз, коли клас створюють:** усі обчислювані назви згори донизу, потім статичні поля й блоки згори донизу.
2. **Під час кожного `new`:** поля екземпляра згори донизу, потім тіло конструктора.

Тому одне поле може спиратися на попереднє (`area = this.w * this.h` нижче за `w` і `h`), але не на наступне. З наслідуванням порядок цікавіший: [04-inheritance.md](04-inheritance.md), розділ 4.

## 6. Що має робити конструктор

Одне: повернути **готовий, правильний** об'єкт або кинути помилку. Об'єкт, який після `new` ще треба «допідготувати», рано чи пізно використають недопідготованим.

```js
class Period {
  constructor(start, end) {
    if (!(start instanceof Date) || Number.isNaN(start.getTime())) throw new TypeError('start must be a valid Date');
    if (end < start) throw new RangeError('end is before start');
    this.start = start;
    this.end = end;
  }
  get days() {
    return (this.end - this.start) / 86_400_000;
  }
}

console.log(new Period(new Date('2026-01-01'), new Date('2026-01-31')).days);
try {
  new Period(new Date('2026-02-01'), new Date('2026-01-01'));
} catch (error) {
  console.log(error.name, error.message);
}
```

```
30
RangeError end is before start
```

Чого в конструкторі краще не робити:

- **ходити в мережу чи базу** — `new` не вміє чекати;
- запускати таймери й підписуватися на події: створення об'єкта не має щось змінювати у світі;
- викликати методи, які може перевизначити нащадок.

### 6.1. Коли створення асинхронне

Конструктор не може бути `async`. Дані здобуває **статична фабрика**, а конструктор отримує вже готове:

```js
const loadProfile = async (id) => ({ id, name: 'Ann' });

class Profile {
  #data;
  constructor(data) {
    this.#data = data;
  }
  static async load(id) {
    return new Profile(await loadProfile(id));
  }
  get title() {
    return `#${this.#data.id} ${this.#data.name}`;
  }
}
console.log((await Profile.load(7)).title);
```

```
#7 Ann
```

Приємний наслідок: у тесті об'єкт створюють без мережі — `new Profile({ id: 1, name: 'Test' })`.

### 6.2. `return` у конструкторі

```js
class Weird {
  constructor(mode) {
    this.mode = mode;
    if (mode === 'object') return { replaced: true };
    if (mode === 'number') return 42;
  }
}
console.log(new Weird('object'), new Weird('number'));
```

```
{ replaced: true } Weird { mode: 'number' }
```

Повернутий **об'єкт** підміняє екземпляр, примітив мовчки ігнорується. Знати це корисно, користуватися майже ніколи не варто: `new Weird()` повертає не `Weird`.

## 7. `static`: те, що належить класу

```js
class Color {
  static BLACK = new Color(0, 0, 0);
  #rgb;
  constructor(r, g, b) {
    this.#rgb = [r, g, b];
  }
  static fromHex(hex) {
    const n = Number.parseInt(hex.slice(1), 16);
    return new Color(n >> 16, (n >> 8) & 255, n & 255);
  }
  static gray(level) {
    return new Color(level, level, level);
  }
  toString() {
    return `rgb(${this.#rgb.join(', ')})`;
  }
}
console.log(`${Color.fromHex('#ff8800')} | ${Color.gray(128)} | ${Color.BLACK}`);
```

```
rgb(255, 136, 0) | rgb(128, 128, 128) | rgb(0, 0, 0)
```

Навіщо статичне:

- **іменовані конструктори.** У JavaScript конструктор один, перевантажень немає. `Color.fromHex` і `Color.gray` кажуть, що саме приймають;
- **константи** класу;
- **рахунок екземплярів** чи кеш.

А набір функцій без жодного екземпляра (`class MathUtils { static add… }`) — звичка з Java. У JavaScript для цього є модуль: `export const add = …`.

## 8. Гетери й сетери

```js
class Temperature {
  #kelvin;
  constructor(celsius) {
    this.celsius = celsius;
  }
  get celsius() {
    return Math.round((this.#kelvin - 273.15) * 100) / 100;
  }
  set celsius(value) {
    if (value < -273.15) throw new RangeError('Below absolute zero');
    this.#kelvin = value + 273.15;
  }
  get fahrenheit() {
    return this.celsius * 1.8 + 32;
  }
}

const water = new Temperature(100);
console.log(water.celsius, water.fahrenheit);
water.celsius = 0;
console.log(water.fahrenheit);
try {
  water.fahrenheit = 50;
} catch (error) {
  console.log(error.message);
}
```

```
100 212
32
Cannot set property fahrenheit of #<Temperature> which has only a getter
```

Конструктор пише `this.celsius = …`, тобто проходить через той самий сетер: перевірка живе в одному місці.

**Правила ввічливості.** Гетер виглядає як звичайне читання, тому має бути швидким, нічого не змінювати й двічі поспіль давати те саме. Довга чи асинхронна робота — це метод: `await user.loadPosts()`, а не `user.posts`.

Присвоєння властивості без сетера кидає помилку в строгому режимі, а в нестрогому **мовчки нічого не робить**. Код модулів і тіла класів завжди строгі.

## 9. Чим клас відрізняється від функції

```js
try {
  new Early();
} catch (error) {
  console.log(error.message);
}
class Early {}

try {
  Early();
} catch (error) {
  console.log(error.message);
}

class Point {
  move() {}
}
console.log(typeof Point, Point.name, Object.keys(Point.prototype));
try {
  new new Point().move();
} catch (error) {
  console.log(error.message);
}

const Named = class Inner {
  who() {
    return Inner.name;
  }
};
console.log(new Named().who(), typeof Inner);
```

```
Cannot access 'Early' before initialization
Class constructor Early cannot be invoked without 'new'
function Point []
(intermediate value).move is not a constructor
Inner undefined
```

- Клас — **функція** (`typeof` каже правду), але викликати її можна лише з `new`.
- Оголошення класу, як і `let`, **недоступне до свого рядка** (тимчасова мертва зона).
- Тіло класу завжди строге.
- Методи не з'являються в `Object.keys`, і їх не можна викликати з `new`.
- Клас — значення: його можна передати, повернути, створити у виразі.

## 10. Однакові чи ті самі: сутність і значення

Дві купюри по сто гривень вам байдуже, яка з них. Дві людини з іменем Ann — зовсім не байдуже. Звідси два роди об'єктів:

| | **Сутність** (*entity*) | **Об'єкт-значення** (*value object*) |
|---|---|---|
| Хто це | визначає `id` | визначає вміст |
| Рівні, коли | однаковий `id` | однакові всі поля |
| Змінюється | так, лишаючись собою | ні, роблять новий |
| Приклади | користувач, замовлення | гроші, дата, координати, адреса |

```js
class Money {
  constructor(amount, currency) {
    if (!Number.isInteger(amount)) throw new TypeError('Amount must be in minor units');
    this.amount = amount;
    this.currency = currency;
    Object.freeze(this);
  }
  plus(other) {
    if (other.currency !== this.currency) throw new Error('Currency mismatch');
    return new Money(this.amount + other.amount, this.currency);
  }
  equals(other) {
    return other instanceof Money && other.amount === this.amount && other.currency === this.currency;
  }
  get key() {
    return `${this.amount}:${this.currency}`;
  }
}

const five = new Money(500, 'UAH');
const same = new Money(500, 'UAH');
console.log(five === same, five.equals(same), five.plus(same).amount);

console.log(new Set([five, same]).size, new Set([five.key, same.key]).size);
```

```
false true 1000
2 1
```

`Set` і `Map` порівнюють об'єкти за тотожністю й про `equals` не знають. Тому для об'єктів-значень беруть **рядковий ключ**.

Чому `Money`, а не просто число: число не помітить, що ви додали гривні до доларів. Тягати голі рядки й числа там, де є правила, — запах **одержимість примітивами** (*primitive obsession*).

## 11. Об'єкт виходить із програми: JSON і копіювання

```js
class Task {
  #done = false;
  constructor(title) {
    this.title = title;
  }
  finish() {
    this.#done = true;
    return this;
  }
  get done() {
    return this.#done;
  }
  toJSON() {
    return { title: this.title, done: this.#done };
  }
  static fromJSON({ title, done }) {
    const task = new Task(title);
    return done ? task.finish() : task;
  }
}

const task = new Task('Read').finish();
const text = JSON.stringify(task);
const plain = JSON.parse(text);
const restored = Task.fromJSON(plain);
console.log(text, plain instanceof Task, restored instanceof Task, restored.done);

const cloned = structuredClone(task);
const spread = { ...task };
console.log(cloned, cloned instanceof Task, spread instanceof Task, spread.finish);
```

```
{"title":"Read","done":true} false true true
{ title: 'Read' } false false undefined
```

JSON, `structuredClone` і `{ ...task }` копіюють **дані**, а не клас: зникають методи, приватні поля, гетери. На межі програми (мережа, `localStorage`, `postMessage`) потрібна пара: `toJSON` туди й `fromJSON` назад.

## 12. Кінець життя: `Symbol.dispose`

Пам'ять прибере збирач сміття. А от відкритий файл, таймер чи підписку він не закриє. Об'єкт, який щось **тримає**, має вміти це відпустити:

```js
class Subscription {
  static active = new Set();
  constructor(topic) {
    this.topic = topic;
    Subscription.active.add(topic);
  }
  [Symbol.dispose]() {
    Subscription.active.delete(this.topic);
  }
}

const listen = () => {
  using news = new Subscription('news');
  console.log([...Subscription.active], news.topic);
};
listen();
console.log([...Subscription.active]);
```

```
[ 'news' ] news
[]
```

`using` викличе `Symbol.dispose` під час виходу з блоку — навіть через помилку. Для асинхронного закриття є `await using` і `Symbol.asyncDispose` ([asynchronous.md](../asynchronous/asynchronous.md)).

## 13. Чи потрібен тут клас

| Ситуація | Візьміть |
|---|---|
| Є стан, і є правила, які його бережуть | клас або фабрику |
| Багато однакових об'єктів | клас |
| Дані без правил: відповідь сервера | простий об'єкт і тип |
| Лише обчислення | функцію |
| Один екземпляр на програму | модуль |
| Потрібен `instanceof`, наприклад для помилок | клас |

Ознака зайвого класу: у ньому конструктор і **один** метод. Це функція, яку загорнули.

```js
class Greeter {
  constructor(greeting) {
    this.greeting = greeting;
  }
  greet(name) {
    return `${this.greeting}, ${name}`;
  }
}
const createGreeter = (greeting) => (name) => `${greeting}, ${name}`;
console.log(new Greeter('Hi').greet('Ann'), '|', createGreeter('Hi')('Ann'));
```

```
Hi, Ann | Hi, Ann
```

## 14. Кілька способів думати

| Модель | Суть |
|---|---|
| **Форма для печива** | клас — форма, екземпляр — печиво; з'їли одне, інші цілі |
| **Працівник** | в об'єкта є обов'язки; його просять, а не порпаються в кишенях |
| **Дані з охоронцем** | стан плюс єдині двері, крізь які його змінюють |
| **Замикання навиворіт** | замикання — функція з даними, об'єкт — дані з функціями |

Останнє — не жарт: `createGreeter` і `Greeter` роблять одне й те саме.

## 15. Ключовий приклад: таймер тренування — трьома способами

Правила: круг додає секунди; є сума й найкращий круг; від'ємний круг неможливий.

```js
const laps = [];
const addLap = (list, seconds) => {
  if (!(seconds > 0)) throw new RangeError('Lap must be positive');
  return [...list, seconds];
};
const summary = (list) => ({ total: list.reduce((a, b) => a + b, 0), best: list.length ? Math.min(...list) : null });
console.log(summary(addLap(addLap(laps, 62), 58)));

const createWorkout = () => {
  let list = [];
  return {
    lap(seconds) {
      list = addLap(list, seconds);
      return this;
    },
    get summary() {
      return summary(list);
    },
  };
};
console.log(createWorkout().lap(62).lap(58).summary);

class Workout {
  #laps = [];
  lap(seconds) {
    if (!(seconds > 0)) throw new RangeError('Lap must be positive');
    this.#laps.push(seconds);
    return this;
  }
  get total() {
    return this.#laps.reduce((a, b) => a + b, 0);
  }
  get best() {
    return this.#laps.length ? Math.min(...this.#laps) : null;
  }
  static from(list) {
    return list.reduce((workout, seconds) => workout.lap(seconds), new Workout());
  }
}
const workout = Workout.from([62, 58]);
console.log(workout.total, workout.best, new Workout().best);
```

```
{ total: 120, best: 58 }
{ total: 120, best: 58 }
120 58 null
```

**Спосіб 1 — дані й чисті функції** ✓. Нічого не змінюється, легко перевіряти й відкочувати. Але ніщо не заважає комусь обійти `addLap` і написати `[...list, -5]`.

**Спосіб 2 — фабрика із замиканням** ✓. Список недосяжний, `this` потрібен лише для ланцюжка. Кожен об'єкт має власні копії функцій.

**Спосіб 3 — клас** ✓. Захист той самий, методи спільні, є `instanceof` і місце для статичної фабрики.

**Урок:** перевірка «круг додатний» в усіх трьох одна. Різниця в тому, чи **можна її обійти**. Саме заради цього дані й дії тримають разом, а `class` — лише одна з форм запису.

## Передбачте

1. `class A { items = [] }`. Чи спільний масив у двох екземплярів? 2. `class B { constructor() { this.x = 1; return null; } }`. Що дасть `new B().x`? 3. Скільки функцій `go` існує після створення тисячі об'єктів `class C { go = () => 1 }`?

*Міркування:* 1 — ні, поле обчислюється під час кожного `new`. 2 — `1`: `null` не об'єкт, тож його проігноровано. 3 — тисяча: це поле, а не метод прототипу.

## Типові помилки

| Помилка | Правильно |
|---|---|
| `async constructor` | статична фабрика `static async load()` |
| `init()`, який треба не забути викликати | об'єкт готовий одразу після `new` |
| Клас лише зі статичними методами | модуль із функціями |
| Клас з одним методом | функція |
| `a === b` для грошей чи дат | `equals` або порівняння ключів |
| `{ ...instance }` замість копії | метод копіювання або `fromJSON` |
| Мережа або `Math.random` у гетері | метод |
| Спільний масив у `static` замість поля | `items = []` без `static` |

## Коротко

- Об'єкт = стан + поведінка + тотожність; клас — зразок для багатьох таких об'єктів.
- Поля — в екземплярі, методи — на прототипі, `static` — на самому класі.
- Порядок: статичне один раз, далі під час `new` поля й тіло конструктора.
- Конструктор повертає правильний об'єкт або кидає помилку; асинхронне — у статичну фабрику.
- Сутність порівнюють за `id`, значення — за вмістом; значення не змінюють.
- JSON і копіювання втрачають клас: потрібні `toJSON` і `fromJSON`.

---

## Задачі для закріплення

Задач: 35, від простих до складних. Спершу дайте відповідь, потім запустіть у Node.js 24. Зберігайте код у файл `.cjs`: у модулях діє строгий режим, і кілька відповідей були б іншими.

### Рівень 1. Основи

**1.** Назвіть три складники кожного об'єкта.

**2.** Що виведе порівняння двох однакових за вмістом екземплярів?

```js
class P { constructor(x) { this.x = x; } }
console.log(new P(1) === new P(1), new P(1).x === new P(1).x);
```

**3.** Чи спільний масив?

```js
class Bag { items = []; }
const a = new Bag(), b = new Bag();
a.items.push('x');
console.log(a.items.length, b.items.length);
```

**4.** А тепер?

```js
class Bag { static items = []; add(x) { Bag.items.push(x); } }
new Bag().add('x');
new Bag().add('y');
console.log(Bag.items, new Bag().items);
```

**5.** Що потрапить в `Object.keys`?

```js
class A { x = 1; #y = 2; z = () => 3; m() {} get g() { return 4; } static s = 5; }
console.log(Object.keys(new A()));
```

**6.** Клас без `new`.

```js
class A {}
try { A(); } catch (e) { console.log(e.name, '-', e.message); }
```

**7.** Чим є клас для `typeof`?

```js
console.log(typeof class {}, typeof new (class {})());
```

### Рівень 2. Порядок і місце

**8.** У якому порядку?

```js
class A { x = console.log('field'); static s = console.log('static'); constructor() { console.log('constructor'); } }
new A();
```

**9.** Одне поле спирається на інше.

```js
class R { w = 2; h = 3; area = this.w * this.h; bad = this.later; later = 1; }
const r = new R();
console.log(r.area, r.bad);
```

**10.** Змінили `w` після створення. Чи зміниться `area`?

```js
class R { w = 2; area = this.w * 10; get live() { return this.w * 10; } }
const r = new R();
r.w = 5;
console.log(r.area, r.live);
```

**11.** Однакові чи різні функції?

```js
class A { m() {} f = () => {}; }
const a = new A(), b = new A();
console.log(a.m === b.m, a.f === b.f);
```

**12.** Що поверне `new`?

```js
class A { constructor(v) { this.v = 1; return v; } }
console.log(new A(5), new A({ v: 2 }), new A(null));
```

**13.** Метод додали на прототип пізніше.

```js
class A {}
const a = new A();
A.prototype.hi = () => 'hi';
console.log(a.hi(), Object.hasOwn(a, 'hi'));
```

**14.** Звернення до класу до його рядка.

```js
try { console.log(typeof Later); } catch (e) { console.log(e.name); }
class Later {}
```

**15.** Метод із `new`.

```js
class A { m() {} }
try { new (new A().m)(); } catch (e) { console.log(e.name); }
```

### Рівень 3. Конструктор, `static`, гетери

**16.** Клас `Email`, який не може бути неправильним.

```js
class Email { constructor(text) { if (!/^\S+@\S+\.\S+$/.test(text)) throw new TypeError(`Bad email: ${text}`); this.value = text.toLowerCase(); Object.freeze(this); } }
console.log(new Email('Ann@Example.com').value);
try { new Email('ann'); } catch (e) { console.log(e.message); }
```

**17.** Чому конструктор не може бути `async`, і що робити?

**18.** Дві іменовані фабрики для точки.

```js
class Point { constructor(x, y) { this.x = x; this.y = y; } static fromPolar(r, angle) { return new Point(Math.round(r * Math.cos(angle)), Math.round(r * Math.sin(angle))); } static origin() { return new Point(0, 0); } }
console.log(Point.fromPolar(2, Math.PI / 2), Point.origin());
```

**19.** Лічильник екземплярів.

```js
class A { static #count = 0; constructor() { A.#count++; } static get count() { return A.#count; } }
new A(); new A();
console.log(A.count);
```

**20.** Гетер без сетера в класі.

```js
class A { get x() { return 1; } set() { this.x = 2; } }
try { new A().set(); } catch (e) { console.log(e.message); }
```

**21.** Той самий запис у нестрогому коді поза класом.

```js
const o = { get x() { return 1; } };
o.x = 2;
console.log(o.x);
```

**22.** Гетер, що рахує лише раз.

```js
class Report { calls = 0; get data() { this.calls++; const value = [1, 2, 3]; Object.defineProperty(this, 'data', { value }); return value; } }
const r = new Report();
r.data; r.data;
console.log(r.calls, r.data === r.data);
```

**23.** Ланцюжок викликів.

```js
class Query { #parts = []; where(x) { this.#parts.push(`where ${x}`); return this; } limit(n) { this.#parts.push(`limit ${n}`); return this; } toString() { return this.#parts.join(' '); } }
console.log(`${new Query().where('age > 18').limit(5)}`);
```

### Рівень 4. Значення, копії, межі

**24.** Об'єкт-значення `Range` із `equals`.

```js
class Range { constructor(a, b) { this.a = a; this.b = b; Object.freeze(this); } equals(o) { return o instanceof Range && o.a === this.a && o.b === this.b; } has(x) { return x >= this.a && x <= this.b; } }
console.log(new Range(1, 5).equals(new Range(1, 5)), new Range(1, 5).has(6));
```

**25.** Гроші чи користувач: що є сутністю, а що значенням?

**26.** Унікальні координати в `Set`.

```js
const points = [{ x: 1, y: 2 }, { x: 1, y: 2 }, { x: 3, y: 4 }];
console.log(new Set(points).size, new Set(points.map((p) => `${p.x},${p.y}`)).size);
```

**27.** Що лишиться після `JSON`?

```js
class A { #secret = 1; open = 2; when = new Date(0); get g() { return 3; } }
console.log(JSON.stringify(new A()), JSON.parse(JSON.stringify(new A())) instanceof A);
```

**28.** Що станеться з екземпляром після розгортання?

```js
class A { x = 1; hi() { return 'hi'; } }
const copy = { ...new A() };
console.log(copy, copy.hi, copy instanceof A);
```

**29.** Правильна копія зі зміною одного поля.

```js
class User { constructor({ name, age }) { this.name = name; this.age = age; Object.freeze(this); } with(patch) { return new User({ ...this, ...patch }); } }
const ann = new User({ name: 'Ann', age: 30 });
const older = ann.with({ age: 31 });
console.log(ann.age, older.age, older instanceof User);
```

**30.** `using` закриває навіть після помилки.

```js
class Lock { constructor(log) { this.log = log; log.push('lock'); } [Symbol.dispose]() { this.log.push('unlock'); } }
const log = [];
try { using lock = new Lock(log); throw new Error('boom'); } catch (e) { log.push(e.message); }
console.log(log);
```

### Рівень 5. Судження

**31.** Клас `TaxCalculator` має конструктор без параметрів і метод `calculate(sum)`. Ваша думка?

**32.** Після `new Client()` треба викликати `client.init()`. Чим це погано?

**33.** Чому `price: 19.99, currency: 'UAH'` окремими змінними гірше за `Money`?

**34.** `get posts()` іде в мережу. Що не так?

**35.** Клас чи простий об'єкт для відповіді сервера, яку лише показують?

### Відповіді

1. Стан (що пам'ятає), поведінка (що вміє), тотожність (котрий саме).
2. `false true` — `===` для об'єктів порівнює тотожність
3. `1 0` — поле обчислюється під час кожного `new`
4. `[ 'x', 'y' ] undefined` — статичне одне на клас, в екземпляра його немає
5. `[ 'x', 'z' ]` — методи й гетери лежать на прототипі, `#y` не є звичайною властивістю
6. `TypeError - Class constructor A cannot be invoked without 'new'`.
7. `function object`.
8. `static; field; constructor`.
9. `6 undefined` — `later` ще не існувало
10. `20 50` — поле — знімок, гетер рахує щоразу
11. `true false`.
12. `A { v: 1 } { v: 2 } A { v: 1 }` — об'єкт підміняє екземпляр, примітив і `null` ігноруються
13. `hi false` — пошук відбувається під час виклику
14. `ReferenceError` — мертва зона, навіть `typeof` не рятує
15. `TypeError`.
16. `ann@example.com; Bad email: ann`.
17. `new` має повернути екземпляр одразу, а `async`-функція повертає проміс. Дані здобуває `static async load()`, а конструктор приймає готове.
18. `Point { x: 0, y: 2 } Point { x: 0, y: 0 }`.
19. `2`.
20. `Cannot set property x of #<A> which has only a getter`.
21. `1` — без `'use strict'` запис мовчки пропав
22. `1 true` — перше читання замінило гетер власною властивістю
23. `where age > 18 limit 5`.
24. `true false`.
25. Користувач — сутність: змінить ім'я й лишиться собою. Гроші — значення: дві однакові суми взаємозамінні.
26. `3 2`.
27. `{"open":2,"when":"1970-01-01T00:00:00.000Z"} false`.
28. `{ x: 1 } undefined false`.
29. `30 31 true`.
30. `[ 'lock', 'unlock', 'boom' ]`.
31. Стану немає, правил для стану теж. Це функція `calculateTax(sum)`.
32. Існує проміжок, коли об'єкт уже є, але не працює, і компілятор цього не бачить. Краще `await Client.connect()`, що повертає готовий.
33. Їх можна розлучити, переплутати чи додати різні валюти. `Money` тримає їх разом і перевіряє правило в одному місці.
34. Читання властивості виглядає миттєвим і безпечним, а тут воно довге, може впасти й поверне проміс. Це має бути метод `loadPosts()`.
35. Простий об'єкт із типом. Правил немає, а клас довелося б відтворювати після кожного `JSON.parse`.
