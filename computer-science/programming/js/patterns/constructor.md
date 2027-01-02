# Constructor — патерн «народитися готовим»

Об'єкт `order` існує, але в ньому немає номера, бо `setNumber` ще не покликали. Чи можна його друкувати? А зберігати? Кожен, хто отримав такий об'єкт, мусить перевіряти, чи він уже «справжній». Конструктор потрібен, щоб такого проміжку **не було**: або об'єкт народився цілим, або не народився зовсім.

Пов'язані нотатки: [factory](factory.md), [builder](builder.md), [singleton](singleton.md), [dependency injection](dependency-injection.md), [[01-objects-and-classes]], [[02-encapsulation]], [[prototypal-inheritance]], [[this]], [[Патерни — зміст]].

---

## 1. Що таке Constructor

Constructor — спосіб створення, за якого один шаблон робить об'єкти одного виду: дає кожному власні дані й спільні для всіх методи. У JavaScript це `class` або функція, викликана з `new`.

Обов'язок у конструктора один — встановити **інваріант**: твердження, правдиве про об'єкт від першої миті. «Сума не від'ємна», «кінець не раніше за початок», «з'єднання відкрите». Якщо інваріант встановлено при народженні, а кожен метод його береже, то решта програми не мусить нічого перевіряти.

На цій основі стоять інші патерни створення: [factory](factory.md) вирішує, **який** конструктор викликати, [builder](builder.md) збирає для нього дані, [prototype](prototype.md) обходиться без нього, [singleton](singleton.md) не дає викликати двічі, [dependency injection](dependency-injection.md) передає йому те, без чого не обійтися.

## 2. Функція-конструктор і прототип

До `class` конструктором була звичайна функція. Вона й досі видна під капотом:

```js
function Person(name, age) {

  this.name = name;
  this.age = age;
}

Person.prototype.greet = function () {
  return `Hello, I'm ${this.name}`;
};

const olya = new Person("Olya", 20);
const ivan = new Person("Ivan", 25);

console.log(olya.greet());
console.log(olya.greet === ivan.greet);
console.log(olya instanceof Person);
console.log(olya.constructor === Person);
console.log(Object.getPrototypeOf(olya) === Person.prototype);
```

```text
Hello, I'm Olya
true
true
true
true
```

Дані (`name`, `age`) лежать у кожному об'єкті, а `greet` — один на всіх, у `Person.prototype`. Коли пишуть `olya.greet()`, рушій шукає `greet` в самому об'єкті, не знаходить і йде за посиланням на прототип. `this` при цьому — `olya`, бо крапка стоїть після неї.

## 3. Що робить `new`

Оператор виконує чотири кроки, і кожен можна повторити вручну:

```js
function myNew(Constructor, ...args) {
  const obj = Object.create(Constructor.prototype);
  const result = Constructor.apply(obj, args);

  return result !== null && (typeof result === "object" || typeof result === "function")
    ? result
    : obj;
}

const manual = myNew(Person, "Maria", 30);
console.log(manual.greet());
console.log(manual instanceof Person);
```

```text
Hello, I'm Maria
true
```

1. Створити порожній об'єкт, прототип якого — `Constructor.prototype`.
2. Викликати функцію, давши цей об'єкт як `this`.
3. Якщо функція повернула **об'єкт** — узяти його.
4. Інакше взяти створений.

Третій крок дивує найбільше, тому подивімося на нього окремо:

```js
function ReturnsObject() {
  this.a = 1;
  return { b: 2 };
}
function ReturnsPrimitive() {
  this.a = 1;
  return 42;
}

console.log(new ReturnsObject());
console.log(new ReturnsPrimitive());
```

```text
{ b: 2 }
ReturnsPrimitive { a: 1 }
```

Примітив проігноровано, об'єкт — ні. На цьому тримається [singleton](singleton.md) у класичному вигляді. У звичайному коді `return` з конструктора — недобрий сюрприз: `new ReturnsObject() instanceof ReturnsObject` дає `false`.

З класами-нащадками кроки інші: об'єкт створює не `new` похідного, а **найперший предок**, а похідний отримує його від `super()`. Тому до `super()` немає `this`. Саме це дозволяє `class MyArray extends Array` бути справжнім масивом: його творить сам `Array`.

## 4. Забутий `new`

Функцію-конструктор можна покликати без `new`, і мова не заперечить. У строгому режимі `this` буде `undefined`, і присвоєння впаде. У нестрогому `this` — глобальний об'єкт, і поле мовчки стане глобальною змінною.

```js
const sloppy = new Function("name", "this.name = name");
const result = sloppy("Olya");
console.log(result, globalThis.name);
delete globalThis.name;
function Strict(name) { this.name = name; }
try {
  Strict("Olya");
} catch (e) {
  console.log(e.name);
}
function Safe(name) {
  if (!new.target) return new Safe(name);
  this.name = name;
}
console.log(Safe("Olya").name, new Safe("Ivan").name);
class User {}
try {
  User();
} catch (e) {
  console.log(e.message);
}
```

```text
undefined Olya
TypeError
Olya Ivan
Class constructor User cannot be invoked without 'new'
```

Клас знімає питання: без `new` він не викликається. Але вбудовані функції поводяться по-різному: `Date()` без `new` поверне **рядок**, `Number("5")` — число, а `new Number(5)` — об'єкт, який завжди правдивий і не рівний іншому такому самому. Обгортки `new String`, `new Number`, `new Boolean` не використовуйте ніколи.

## 5. `class`: що він додає

```js
class User {

  role = "user";
  #password;

  static count = 0;

  constructor(name, password) {
    this.name = name;
    this.#password = password;
    User.count++;
  }

  checkPassword(input) {
    return this.#password === input;
  }

  greet() {
    return `Hello, I'm ${this.name} (${this.role})`;
  }
}

const u = new User("Olya", "secret");
console.log(u.greet());
console.log(u.checkPassword("secret"));
console.log(u.password);
console.log(User.count);

try {
  User("Olya", "x");
} catch (err) {
  console.log(err.name + ":", err.message);

}

console.log(typeof User);
console.log(Object.hasOwn(u, "greet"));
console.log(Object.hasOwn(User.prototype, "greet"));
```

```text
Hello, I'm Olya (user)
true
undefined
1
TypeError: Class constructor User cannot be invoked without 'new'
function
false
true
```

`class` часто звуть «цукром над прототипами». Це майже так, але різниця є: тіло завжди в строгому режимі, методи не потрапляють у `for…in`, без `new` не викликати, поля `#private` справді недоступні ззовні (раніше це робили замиканням), а `super` і `extends` для вбудованих класів старим записом не повторити.

Порядок подій при `new User(…)`: спершу ініціалізуються **поля** в порядку запису, потім виконується тіло конструктора.

Метод у полі-стрілці (`hello = () => …`) створюється заново для кожного об'єкта. Це плата за прив'язаний `this`: для десяти компонентів — дрібниця, для мільйона точок — зайві десятки мегабайтів.

## 6. Спадкування й пастка порядку

```js
class Admin extends User {
  constructor(name, password, level) {

    super(name, password);
    this.level = level;
    this.role = "admin";
  }

  greet() {
    return `${super.greet()}, level ${this.level}`;
  }
}

const admin = new Admin("Maria", "pass", 3);
console.log(admin.greet());
console.log(admin instanceof User);
console.log(User.count);

class BrokenAdmin extends User {
  constructor(name) {
    try {
      this.level = 1;
    } catch (err) {
      console.log(err.name + ":", err.message);
    }
    super(name, "x");
  }
}
new BrokenAdmin("Test");
```

```text
Hello, I'm Maria (admin), level 3
true
2
ReferenceError: Must call super constructor in derived class before accessing 'this' or returning from derived constructor
```

Конструктор предка виконується **весь** до того, як з'являться поля нащадка. Тому метод, який предок кличе з конструктора, а нащадок перевизначив, побачить об'єкт недоробленим:

```js
class Base {
  constructor() {
    console.log(this.describe());
  }
  describe() {
    return "Base";
  }
}
class Derived extends Base {
  value = "ready";
  describe() {
    return `Derived, value = ${this.value}`;
  }
}
new Derived();
```

```text
Derived, value = undefined
```

Правило: з конструктора не кличуть методів, призначених для перевизначення. Детальніше — [template method](template-method.md).

`new.target` каже, **який** клас створюють, тож предок може відмовитися створюватися сам:

```js
class Shape {
  constructor() {
    if (new.target === Shape) {
      throw new TypeError("Shape is abstract — create a subclass");
    }
  }
  area() {
    throw new Error("area() is not implemented");
  }
}

class Circle extends Shape {
  constructor(r) {
    super();
    this.r = r;
  }
  area() {
    return +(Math.PI * this.r ** 2).toFixed(2);
  }
}

try {
  new Shape();
} catch (err) {
  console.log(err.message);
}
console.log(new Circle(2).area());
```

```text
Shape is abstract — create a subclass
12.57
```

## 7. Конструктор, що береже інваріант

Є три складники: зручні параметри, перевірка до присвоєння й копія чужих даних.

```js
class DateRange {
  #from;
  #to;
  constructor({ from, to } = {}) {
    const [a, b] = [new Date(from), new Date(to)];
    if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime()))
      throw new TypeError("from and to must be dates");
    if (a > b) throw new RangeError("from is later than to");
    this.#from = a;
    this.#to = b;
  }
  get from() {
    return new Date(this.#from);
  }
  get days() {
    return Math.round((this.#to - this.#from) / 86400000);
  }
}
const start = new Date("2026-05-01");
const trip = new DateRange({ from: start, to: "2026-05-08" });
start.setFullYear(2030);
trip.from.setFullYear(1999);
console.log(trip.days);
for (const bad of [{ from: "2026-05-08", to: "2026-05-01" }, { from: "soon" }]) {
  try {
    new DateRange(bad);
  } catch (e) {
    console.log(e.name, e.message);
  }
}
```

```text
7
RangeError from is later than to
TypeError from and to must be dates
```

**Навіщо копіювати?** Дату можна змінити. Якби клас зберіг отриманий об'єкт, той, хто його дав, змінив би проміжок ззовні, повз перевірку. Так само й на виході: `trip.from` віддає копію. Без цих двох копій інваріант — лише побажання.

**Навіщо об'єкт параметрів?** `new DateRange(a, b)` не каже, де що, а три `true` поспіль не прочитає ніхто. Коли параметрів більше двох або вони одного типу — називайте їх. Значення `= {}` наприкінці потрібне, щоб `new DateRange()` дав зрозумілу помилку, а не «Cannot read properties of undefined».

## 8. Чого конструктор не вміє

**Бути асинхронним.** `new` мусить повернути об'єкт, а не проміс. Якщо об'єкт потребує мережі чи файла, роботу роблять **до** створення, у статичному методі:

```js
class Connection {
  #handle;
  constructor(handle) { this.#handle = handle; }
  static async open(address) {
    const handle = await Promise.resolve(`handle of ${address}`);
    return new Connection(handle);
  }
  describe() { return this.#handle; }
}
console.log((await Connection.open("db")).describe());
```

```text
handle of db
```

Гірша думка — запустити роботу в конструкторі й зберегти проміс у `this.ready`. Тоді об'єкт народжується неготовим, і кожен метод мусить пам'ятати про `await this.ready`.

**Мати кілька варіантів.** Конструктор один. Різні способи створити — різні **імена**, і це навіть краще за перевантаження: `Point.fromPolar(r, angle)` не сплутати з `new Point(x, y)`, хоча там і там два числа.

```js
class Point {
  constructor(x, y) { Object.assign(this, { x, y }); }
  static fromPolar(r, angle) { return new this(r * Math.cos(angle), r * Math.sin(angle)); }
  static parse(text) {
    const [x, y] = text.split(",").map(Number);
    if (![x, y].every(Number.isFinite)) throw new SyntaxError(`bad point "${text}"`);
    return new this(x, y);
  }
}
class Pixel extends Point {}
console.log(Point.fromPolar(5, 0), Pixel.parse("3,4"));
```

```text
Point { x: 5, y: 0 } Pixel { x: 3, y: 4 }
```

`new this`, а не `new Point`: у статичному методі `this` — клас, через який його покликали, тож `Pixel.parse` дасть саме `Pixel`.

**Відмовитися створювати.** Повернути «не вийшло» він може лише винятком. Якщо невдача звична (розбір введеного), зручніший статичний метод, що повертає результат або причину, — [[03 Option і Result]].

## 9. Коли клас не потрібен

Об'єктний літерал, функція й клас роблять об'єкти однаково добре. Вибір залежить від того, що об'єкт має **обіцяти**.

| Потрібно | Беріть |
|---|---|
| передати дані | літерал `{ … }` |
| кілька функцій зі спільним прихованим станом, небагато екземплярів | [фабричну функцію](factory.md) |
| багато екземплярів, інваріант, методи | `class` |
| розширити `Error`, `HTMLElement`, `Map` | `class … extends` |

## Ключовий приклад: гроші, які не можна скласти з іншою валютою

Сума має бути цілою (у копійках), валюта — відомою, а результат додавання — теж грошима.

**Спосіб 1. Літерал і функції.**

```js
const add = (a, b) => ({ amount: a.amount + b.amount, currency: a.currency });
console.log(add({ amount: 100, currency: "UAH" }, { amount: 1.5, currency: "USD" }));
```

```text
{ amount: 101.5, currency: 'UAH' }
```

Сто копійок і півтора цента дали 101,5 копійки. Ніщо не заперечило.

**Спосіб 2. Клас із перевіркою.**

```js
class Money {
  constructor(amount, currency) {
    if (!Number.isInteger(amount)) throw new TypeError("amount must be in minor units");
    Object.assign(this, { amount, currency });
  }
  add(other) {
    if (other.currency !== this.currency) throw new TypeError(`${this.currency} + ${other.currency}`);
    return new Money(this.amount + other.amount, this.currency);
  }
}
const price = new Money(100, "UAH");
price.amount = 1.5;
console.log(price);
```

```text
Money { amount: 1.5, currency: 'UAH' }
```

Народився правильним, а далі його зіпсували присвоєнням.

**Спосіб 3. Клас, що береже інваріант усе життя.**

```js
class Money {
  static #known = new Set(["UAH", "USD"]);
  #amount;
  #currency;
  constructor(amount, currency) {
    if (!Number.isSafeInteger(amount)) throw new TypeError("amount must be in minor units");
    if (!Money.#known.has(currency)) throw new RangeError(`unknown currency ${currency}`);
    this.#amount = amount;
    this.#currency = currency;
  }
  static parse(text) {
    const m = /^(\d+)(?:\.(\d{1,2}))? ([A-Z]{3})$/.exec(text);
    if (!m) throw new SyntaxError(`bad money "${text}"`);
    return new Money(Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0")), m[3]);
  }
  add(other) {
    if (other.#currency !== this.#currency) throw new TypeError(`${this.#currency} + ${other.#currency}`);
    return new Money(this.#amount + other.#amount, this.#currency);
  }
  toString() { return `${(this.#amount / 100).toFixed(2)} ${this.#currency}`; }
}
console.log(String(Money.parse("19.9 UAH").add(Money.parse("0.10 UAH"))));
try {
  Money.parse("1 USD").add(Money.parse("1 UAH"));
} catch (e) {
  console.log(e.message);
}
```

```text
20.00 UAH
USD + UAH
```

**Урок:** конструктор — це **єдині двері**. Перевірка на дверях має сенс, лише коли немає вікон: поля приватні, чужі дані скопійовані, зміни дають новий об'єкт.

## Кілька способів зрозуміти

- **Пологовий будинок.** Назовні виходять лише здорові; решта — повідомленням про помилку.
- **Форма для лиття.** Дані — метал, клас — форма, об'єкт — виливок.
- **Функція «дані → об'єкт або виняток».** Відкиньте `new`, і лишиться саме це.
- **Посилання на прототип плюс ініціалізація.** Механічний погляд: чотири кроки `new`.

## Передбачте

**1.** `class A { x = this.y; y = 1; }` — що в `new A().x`?

*Міркування:* поля ініціалізуються згори вниз; коли рахують `x`, поля `y` ще немає. Буде `undefined`.

**2.** `class B extends A { constructor() {} }` — що станеться при `new B()`?

*Міркування:* `super()` не покликано, об'єкта немає, і при виході з конструктора буде `ReferenceError`. Без власного конструктора клас отримав би правильний сам.

**3.** `class P { tags = []; }` і функція `P` з `P.prototype.tags = []`. У якому випадку два об'єкти ділять масив?

*Міркування:* у другому: масив один, на прототипі. Поле класу створюється наново для кожного.

```js
class A { x = this.y; y = 1; }
console.log(new A());
class B extends A { constructor() {} }
try {
  new B();
} catch (e) {
  console.log(e.name);
}
function P() {}
P.prototype.tags = [];
new P().tags.push("shared");
console.log(new P().tags);
```

```text
A { x: undefined, y: 1 }
ReferenceError
[ 'shared' ]
```

## Типові помилки

- **Напівготовий об'єкт** і метод `init()`, про який треба пам'ятати.
- **Мережа, файли, таймери в конструкторі**: не перехопити, не скасувати, не перевірити.
- **Зберегти чужий масив** без копії.
- **Вісім позиційних параметрів.**
- **Виклик перевизначуваного методу** з конструктора предка.
- **Клас-мішок** лише з конструктором і полями, де досить літерала.

## Шпаргалка

- `new`: створити з прототипом → викликати → повернений об'єкт перебиває створений.
- Поля ініціалізуються до тіла конструктора, у нащадка — одразу після `super()`.
- Конструктор робить цілий об'єкт або кидає виняток.
- Асинхронне, розбір, інші варіанти — статичні методи з іменами.
- `new this(…)` у статичних методах, щоб працювало спадкування.
- `new.target` — абстрактний клас; `#поля` і копії — недоторканний інваріант.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чому метод кладуть на прототип, а не створюють у конструкторі?

**2.** Що поверне `new F()`, якщо `F` закінчується `return [1]`? А `return 1`?

**3.** Чим небезпечний `this.items = items`?

### Рівень 2. Розібратися

**4.** Що виведе код?

```js
class A { constructor() { this.kind = new.target.name; } }
class B extends A {}
console.log(new A().kind, new B().kind, Reflect.construct(A, [], B) instanceof B);
```

**5.** Клас має метод `async init()`. Як зробити, щоб неготового об'єкта не існувало?

**6.** Чому `new Boolean(false)` у `if` спрацьовує як «так»?

### Рівень 3. Написати

**7.** Власний `new` для функцій-конструкторів, що приймає й `Reflect`-подібний третій параметр (прототип чийого класу взяти).

**8.** Клас `Email`, який неможливо створити з неправильної адреси; однакові адреси мають порівнюватися методом `equals`.

**9.** Клас `Temperature` зі статичними `celsius`, `fahrenheit`, що зберігає кельвіни й не допускає нижче нуля.

### Відповіді

1. На прототипі він один на всі екземпляри; у конструкторі — нова функція щоразу. Виняток — коли потрібен прив'язаний `this`.

2. Масив `[1]`: повернений об'єкт перебиває. Для `1` — звичайний екземпляр `F`.

3. Той, хто передав масив, може змінити його потім, повз перевірки класу. Копіюйте: `[...items]`.

4. `A B true`. Третій параметр `Reflect.construct` задає `new.target`, а з нього береться прототип.

5. Зробити конструктор таким, що приймає вже готове, а асинхронне перенести в `static async create()`. Конструктор за потреби захищають приватним жетоном.

6. Це об'єкт, а всі об'єкти правдиві. Вміст при перетворенні на `boolean` не дивляться.

7. Один із розв'язків:

   ```js
   const create = (Constructor, args, target = Constructor) => {
     const obj = Object.create(target.prototype);
     const result = Constructor.apply(obj, args);
     return Object(result) === result ? result : obj;
   };
   function Animal(name) { this.name = name; }
   class Dog { bark() { return `${this.name}: woof`; } }
   console.log(create(Animal, ["Rex"]) instanceof Animal, create(Animal, ["Rex"], Dog).bark());
   ```

   ```text
   true Rex: woof
   ```

   `Object(x) === x` правдиве лише для об'єктів і функцій.

8. Один із розв'язків:

   ```js
   class Email {
     #value;
     constructor(text) {
       const value = String(text).trim().toLowerCase();
       if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw new TypeError(`bad email "${text}"`);
       this.#value = value;
     }
     equals(other) { return #value in other && other.#value === this.#value; }
     toString() { return this.#value; }
   }
   const a = new Email(" Ann@Example.com ");
   console.log(String(a), a.equals(new Email("ann@example.com")), a.equals({}));
   ```

   ```text
   ann@example.com true false
   ```

   `#value in other` перевіряє, чи це справді `Email`, не кидаючи винятку.

9. Один із розв'язків:

   ```js
   class Temperature {
     #kelvin;
     constructor(kelvin) {
       if (!(kelvin >= 0)) throw new RangeError("below absolute zero");
       this.#kelvin = kelvin;
     }
     static celsius(c) { return new this(c + 273.15); }
     static fahrenheit(f) { return this.celsius(((f - 32) * 5) / 9); }
     get celsius() { return Math.round((this.#kelvin - 273.15) * 100) / 100; }
   }
   console.log(Temperature.fahrenheit(212).celsius);
   for (const c of [-300, NaN]) {
     try {
       Temperature.celsius(c);
     } catch (e) {
       console.log(e.message);
     }
   }
   ```

   ```text
   100
   below absolute zero
   below absolute zero
   ```

   Умова `!(kelvin >= 0)` ловить і `NaN`; `kelvin < 0` його пропустила б.
