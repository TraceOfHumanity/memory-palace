# TypeScript: класи

Клас у TS — це звичайний клас JavaScript (ES2015+) плюс анотації типів і кілька можливостей, яких у JS немає: модифікатори доступу `public`/`private`/`protected`, `readonly`, параметри-властивості, абстрактні класи, `implements`, `override`. Важливо розуміти, яка частина існує лише в типах (і зникає після компіляції), а яка — справжня поведінка в рантаймі.

Пов'язані нотатки: [TypeScript — зміст](TypeScript%20—%20зміст.md), [interface-vs-type.md](interface-vs-type.md), [objects-and-structural-typing.md](objects-and-structural-typing.md), [functions.md](functions.md), [generics.md](generics.md), [decorators.md](decorators.md), [typeof-and-keyof.md](typeof-and-keyof.md).

Під прикладами коду стоїть блок результатів: `ім'я: тип` — тип, який виводить компілятор; `✗ рядок N, TSxxxx` — помилка компілятора в рядку N блоку; `▶` — те, що програма друкує в консоль.

---

## 1. Поля і конструктор

```ts
class Point {
  x: number;
  y: number;
  label = "P";
  constructor(x: number, y: number) {
    this.x = x;
    this.y = y;
  }
  length(): number {
    return Math.hypot(this.x, this.y);
  }
}
const p = new Point(3, 4);
console.log(p.length(), p.label);
```

```text
▶ 5 P
```

- Поля оголошуються в тілі класу з типом. Поле з ініціалізатором (`label = "P"`) отримує тип з нього.
- З `strictPropertyInitialization` (входить у `strict`) кожне поле без ініціалізатора мусить бути **точно присвоєне** в конструкторі. Інакше — помилка, бо в рантаймі там буде `undefined`.

```ts
class User {
  name: string;
  email: string;
  nick?: string;
  token!: string;
  constructor(email: string) {
    this.email = email;
  }
}
```

```text
✗ рядок 2, TS2564: Property 'name' has no initializer and is not definitely assigned in the constructor.
```

Три способи прибрати помилку: ініціалізатор, присвоєння в конструкторі, необов'язкове поле `?`, або definite assignment `!:` («присвоїть хтось інший», див. [type-assertions.md](type-assertions.md)).

### 1.1. Поля класу в рантаймі

З `useDefineForClassFields` (за замовчуванням для `target` ≥ ES2022) поля класу компілюються в справжні JS-поля класу і ініціалізуються **до** тіла конструктора, але **після** `super()`:

```ts
class Base {
  constructor() {
    console.log("base sees", (this as any).x);
  }
}
class Child extends Base {
  x = 1;
  constructor() {
    super();
    console.log("child sees", this.x);
  }
}
new Child();
```

```text
▶ base sees undefined
▶ child sees 1
```

## 2. Модифікатори доступу: `public`, `protected`, `private`

```ts
class Account {
  public owner: string;
  protected balance = 0;
  private pin: string;
  constructor(owner: string, pin: string) {
    this.owner = owner;
    this.pin = pin;
  }
  check(pin: string) {
    return this.pin === pin;
  }
}
class Savings extends Account {
  addInterest() {
    this.balance *= 1.05;
    this.pin;
  }
}
const a = new Account("Ann", "1234");
a.owner;
a.balance;
a.pin;
```

```text
✗ рядок 16, TS2341: Property 'pin' is private and only accessible within class 'Account'.
✗ рядок 21, TS2445: Property 'balance' is protected and only accessible within class 'Account' and its subclasses.
✗ рядок 22, TS2341: Property 'pin' is private and only accessible within class 'Account'.
```

| Модифікатор | Доступ зсередини класу | З нащадків | Ззовні |
|---|---|---|---|
| `public` (за замовчуванням) | так | так | так |
| `protected` | так | так | ні |
| `private` | так | ні | ні |

**Головне:** ці модифікатори існують **лише в типах**. У згенерованому JS це звичайні властивості, і в рантаймі їх можна прочитати:

```ts
class Secret {
  private key = "s3cr3t";
}
const s = new Secret();
console.log((s as any).key, s["key"], Object.keys(s));
```

```text
▶ s3cr3t s3cr3t [ 'key' ]
```

Зверни увагу на `s["key"]`: доступ через квадратні дужки з рядковим літералом TS навмисно дозволяє — це «аварійний люк» для тестів.

### 2.1. `#private` — справжня приватність

Поля з `#` — це стандартні приватні поля JavaScript. Вони недоступні ззовні навіть у рантаймі:

```ts
class Counter {
  #count = 0;
  inc() {
    return ++this.#count;
  }
  static isCounter(x: object): x is Counter {
    return #count in x;
  }
}
const c = new Counter();
c.inc();
console.log(c.inc(), Object.keys(c), Counter.isCounter(c), Counter.isCounter({}));
```

```text
▶ 2 [] true false
```

| | `private x` | `#x` |
|---|---|---|
| Перевірка | лише компілятор | рантайм JS |
| Обхід | `as any`, `obj["x"]` | неможливий |
| Видно в `Object.keys`, `JSON.stringify` | так | ні |
| Конфлікт імен з нащадком | так (помилка TS) | ні (кожен клас має свої `#`) |
| Перевірка «чи є поле» | — | `#x in obj` |

### 2.2. Приватні члени роблять порівняння номінальним

Класи порівнюються структурно ([objects-and-structural-typing.md](objects-and-structural-typing.md)), **крім** випадку, коли є `private`/`protected`/`#` члени: два класи з однаковим приватним полем несумісні, бо приватні члени вважаються різними, якщо оголошені в різних класах.

```ts
class A {
  private id = 1;
}
class B {
  private id = 1;
}
class C {
  id = 1;
}
const a: A = new B();
const c: C = new A();
const fromLiteral: A = { id: 1 };
```

```text
✗ рядок 10, TS2322: Type 'B' is not assignable to type 'A'.
✗ рядок 11, TS2322: Type 'A' is not assignable to type 'C'.
✗ рядок 12, TS2322: Type '{ id: number; }' is not assignable to type 'A'.
```

## 3. Parameter properties

Скорочення: модифікатор перед параметром конструктора одночасно оголошує поле і присвоює його.

```ts
class Point {
  constructor(
    public x: number,
    public readonly y: number,
    private tag = "p",
  ) {}
}
```

Згенерований JS:

```js
class Point {
    x;
    y;
    tag;
    constructor(x, y, tag = "p") {
        this.x = x;
        this.y = y;
        this.tag = tag;
    }
}
```

Це **не стирається** — компілятор генерує присвоєння. Тому з `erasableSyntaxOnly` (TS 5.8, для Node type stripping) parameter properties заборонені:

```ts
class P {
  constructor(public x: number) {}
}
```

```text
✗ рядок 2, TS1294: This syntax is not allowed when 'erasableSyntaxOnly' is enabled.
```

## 4. `readonly`

```ts
class Config {
  readonly url: string;
  readonly retries = 3;
  constructor(url: string) {
    this.url = url;
  }
  change() {
    this.url = "x";
  }
}
```

```text
✗ рядок 8, TS2540: Cannot assign to 'url' because it is a read-only property.
```

`readonly`-поле можна присвоїти лише в оголошенні або в конструкторі. Як і `private`, перевіряється лише компілятором.

## 5. Методи, гетери, сетери

```ts
class Temperature {
  #celsius = 0;
  get fahrenheit(): number {
    return this.#celsius * 1.8 + 32;
  }
  set fahrenheit(f: number) {
    this.#celsius = (f - 32) / 1.8;
  }
  get celsius() {
    return this.#celsius;
  }
}
const t = new Temperature();
t.fahrenheit = 212;
const c = t.celsius;
t.celsius = 5;
```

```text
c: number
✗ рядок 16, TS2540: Cannot assign to 'celsius' because it is a read-only property.
```

- Властивість лише з гетером — фактично `readonly`.
- З TS 5.1 гетер і сетер можуть мати **різні** типи (сетер приймає ширший тип), якщо тип гетера присвоюваний у тип сетера.

```ts
class Size {
  #value = 0;
  get value(): number {
    return this.#value;
  }
  set value(v: number | string) {
    this.#value = Number(v);
  }
}
const s = new Size();
s.value = "42";
const v = s.value;
```

```text
v: number
```

### 5.1. `accessor` (TS 4.9, ECMAScript decorators)

`accessor x = 1` — автоматично згенерована пара гетер/сетер з прихованим приватним полем. Використовується переважно з декораторами ([decorators.md](decorators.md)).

## 6. `this` у класах

### 6.1. Втрата `this` у колбеках

```ts
class Button {
  label = "OK";
  onClick() {
    return this?.label;
  }
  onClickArrow = () => this.label;
}
const b = new Button();
const handler = b.onClick;
const arrow = b.onClickArrow;
console.log(handler(), arrow());
```

```text
▶ undefined OK
```

Метод, переданий як колбек, втрачає `this` (у strict mode стає `undefined`). Варіанти: поле-стрілка (`onClickArrow`), `.bind(this)` у конструкторі, або виклик у стрілці `() => b.onClick()`. Поле-стрілка створюється окремо для кожного екземпляра (не на прототипі) і не перевизначається через `super`.

TS може ловити це через параметр `this`:

```ts
class Btn {
  label = "OK";
  onClick(this: Btn) {
    return this.label;
  }
}
const h = new Btn().onClick;
h();
```

```text
✗ рядок 8, TS2684: The 'this' context of type 'void' is not assignable to method's 'this' of type 'Btn'.
```

### 6.2. Тип `this` — поліморфний `this`

Тип `this` у класі означає «тип поточного екземпляра, хоч би який підклас». Це дозволяє fluent API, що працює і в нащадках:

```ts
class Builder {
  parts: string[] = [];
  add(p: string): this {
    this.parts.push(p);
    return this;
  }
}
class HtmlBuilder extends Builder {
  tag(t: string): this {
    return this.add(`<${t}>`);
  }
}
const r = new HtmlBuilder().add("a").tag("b").add("c");
```

```text
r: HtmlBuilder
```

Якби `add` повертав `Builder`, після `.add("a")` метод `tag` був би недоступний.

## 7. Наслідування, `super`, `override`

```ts
class Animal {
  constructor(public name: string) {}
  speak(): string {
    return `${this.name} makes a sound`;
  }
}
class Dog extends Animal {
  constructor(name: string, public breed: string) {
    super(name);
  }
  override speak(): string {
    return `${super.speak()} — woof`;
  }
}
```

- Конструктор нащадка **мусить** викликати `super(...)` до звернення до `this`.
- Метод-перевизначення має бути сумісним з базовим (параметри — не вужчі, результат — не ширший).
- `override` (TS 4.3) явно позначає перевизначення. Якщо в базовому класі методу немає (перейменували), `override` дає помилку. Опція `noImplicitOverride` вимагає писати `override` завжди.

```ts
class Base {
  greet() {
    return "hi";
  }
}
class A extends Base {
  greet() {
    return "hello";
  }
}
class B extends Base {
  override greeet() {
    return "typo";
  }
}
```

```text
✗ рядок 7, TS4114: This member must have an 'override' modifier because it overrides a member in the base class 'Base'.
✗ рядок 12, TS4117: This member cannot have an 'override' modifier because it is not declared in the base class 'Base'. Did you mean 'greet'?
```

## 8. Абстрактні класи

```ts
abstract class Shape {
  abstract area(): number;
  abstract readonly name: string;
  describe() {
    return `${this.name}: ${this.area().toFixed(2)}`;
  }
}
class Circle extends Shape {
  name = "circle";
  constructor(private r: number) {
    super();
  }
  area() {
    return Math.PI * this.r ** 2;
  }
}
class Broken extends Shape {
  name = "broken";
}
const s = new Shape();
```

```text
✗ рядок 17, TS2515: Non-abstract class 'Broken' does not implement inherited abstract member area from class 'Shape'.
✗ рядок 20, TS2511: Cannot create an instance of an abstract class.
```

- `abstract class` не можна створити через `new` — лише успадкувати.
- `abstract` члени не мають реалізації; кожен неабстрактний нащадок мусить їх реалізувати.
- На відміну від інтерфейсу, абстрактний клас може містити **реалізацію** (метод `describe`) і стан. Він існує в рантаймі.

Тип «будь-який конструктор нащадка `Shape`» — абстрактна сигнатура конструктора:

```ts
abstract class Shape {
  abstract area(): number;
}
function make(C: new () => Shape) {
  return new C();
}
make(Shape);
type AnyShapeCtor = abstract new () => Shape;
const ok: AnyShapeCtor = Shape;
```

```text
✗ рядок 7, TS2345: Argument of type 'typeof Shape' is not assignable to parameter of type 'new () => Shape'.
```

## 9. `implements`

```ts
interface Serializable {
  serialize(): string;
}
interface Comparable<T> {
  compareTo(other: T): number;
}
class Money implements Serializable, Comparable<Money> {
  constructor(private cents: number) {}
  serialize() {
    return String(this.cents);
  }
  compareTo(other: Money) {
    return this.cents - other.cents;
  }
}
```

`implements` лише **перевіряє**, що клас відповідає інтерфейсу. Він нічого не додає класу і не дає контекстної типізації параметрам методів:

```ts
interface Handler {
  handle(input: string): void;
}
class H implements Handler {
  handle(input) {}
}
```

```text
✗ рядок 5, TS7006: Parameter 'input' implicitly has an 'any' type.
```

## 10. Статичні члени і `static` блоки

```ts
class IdGen {
  static #next = 1;
  static prefix = "id-";
  static {
    IdGen.#next = 100;
  }
  static create() {
    return IdGen.prefix + IdGen.#next++;
  }
}
console.log(IdGen.create(), IdGen.create());
```

```text
▶ id-100 id-101
```

- `static` члени належать самому класу (функції-конструктору), а не екземплярам.
- `static {}` — блок ініціалізації, виконується один раз при визначенні класу.
- Статичні члени не можуть посилатися на параметри типу класу: `static x: T` — помилка, бо статика одна на всі `T`.

```ts
class Box<T> {
  static default: T;
}
```

```text
✗ рядок 2, TS2302: Static members cannot reference class type parameters.
```

## 11. Тип екземпляра і тип класу

Ім'я класу означає дві речі:

- **як тип** — тип екземпляра (`const p: Point`);
- **як значення** — сам конструктор; його тип — `typeof Point`.

```ts
class Point {
  static origin = new Point(0, 0);
  constructor(public x: number, public y: number) {}
}
type Instance = Point;
type Ctor = typeof Point;
type I2 = InstanceType<typeof Point>;
type Args = ConstructorParameters<typeof Point>;
const o = Point.origin;
```

```text
Instance: Point
Ctor: typeof Point
I2: Point
Args: [x: number, y: number]
o: Point
```

Детально про `typeof` — [typeof-and-keyof.md](typeof-and-keyof.md).

## 12. Generic-класи

```ts
class Stack<T> {
  #items: T[] = [];
  push(item: T): this {
    this.#items.push(item);
    return this;
  }
  pop(): T | undefined {
    return this.#items.pop();
  }
  get size() {
    return this.#items.length;
  }
}
const s = new Stack<number>().push(1).push(2);
const top = s.pop();
s.push("x");
const inferred = new Stack();
```

```text
top: number | undefined
inferred: Stack<unknown>
✗ рядок 16, TS2345: Argument of type 'string' is not assignable to parameter of type 'number'.
```

Без явного аргументу типу і без звідки вивести `T` стає `unknown`. Детально — [generics.md](generics.md).

## 13. Класи-міксини

Міксин — функція, що приймає клас і повертає клас-нащадок з додатковою поведінкою:

```ts
type Ctor<T = {}> = new (...args: any[]) => T;
function Timestamped<B extends Ctor>(Base: B) {
  return class extends Base {
    createdAt = new Date(0);
  };
}
function Named<B extends Ctor>(Base: B) {
  return class extends Base {
    name = "anon";
  };
}
class User {
  constructor(public id: number) {}
}
const Rich = Named(Timestamped(User));
const u = new Rich(7);
console.log(u.id, u.name, u.createdAt.getTime());
```

```text
▶ 7 anon 0
```

Обмеження `new (...args: any[]) => T` — єдина форма, яку TS приймає для класу-бази міксину.

## 14. Кілька способів зрозуміти

| Модель | Що вона пояснює |
|---|---|
| **Клас = функція-конструктор + прототип + тип** | одне оголошення створює значення (`typeof C`) і тип екземпляра (`C`) |
| **Два шари перевірок** | `private`/`protected`/`readonly`/`abstract` — шар TS; `#x`, `static {}` — шар JS |
| **Структурність з винятком** | класи порівнюються за формою, доки немає приватних членів |
| **Абстрактний клас = інтерфейс + часткова реалізація** | контракт і спільний код в одному місці, але лише одне наслідування |

### Ключовий приклад: приховати баланс рахунку

Задача: у рахунку є баланс, змінювати його можна лише через `deposit`.

**Спосіб 1 — `private`** (захист лише в TS):

```ts
class Account {
  private balance = 0;
  deposit(n: number) {
    this.balance += n;
    return this.balance;
  }
}
const a = new Account();
a.deposit(10);
(a as any).balance = 1_000_000;
console.log(a.deposit(0), JSON.stringify(a));
```

```text
▶ 1000000 {"balance":1000000}
```

**Спосіб 2 — `#private`** (захист у рантаймі):

```ts
class Account {
  #balance = 0;
  deposit(n: number) {
    this.#balance += n;
    return this.#balance;
  }
}
const a = new Account();
a.deposit(10);
(a as any).balance = 1_000_000;
console.log(a.deposit(0), JSON.stringify(a));
```

```text
▶ 10 {"balance":1000000}
```

**Спосіб 3 — замикання** (без класу, повна приватність):

```ts
function createAccount() {
  let balance = 0;
  return {
    deposit(n: number) {
      balance += n;
      return balance;
    },
  };
}
const a = createAccount();
a.deposit(10);
console.log(a.deposit(5), JSON.stringify(a));
```

```text
▶ 15 {}
```

**Спосіб 4 — інтерфейс назовні.** Клас з публічним полем, але назовні віддається лише інтерфейс без цього поля. Захист лише в типах, зате простий клас:

```ts
interface AccountApi {
  deposit(n: number): number;
}
class AccountImpl implements AccountApi {
  balance = 0;
  deposit(n: number) {
    return (this.balance += n);
  }
}
const a: AccountApi = new AccountImpl();
a.balance;
```

```text
✗ рядок 11, TS2339: Property 'balance' does not exist on type 'AccountApi'.
```

## 15. Типові помилки

| Помилка | Чому так | Як правильно |
|---|---|---|
| Вважати `private` захистом у рантаймі | стирається | `#private` |
| Поле без ініціалізації | `strictPropertyInitialization` | ініціалізатор, конструктор, `?` або `!:` |
| Передати метод як колбек | `this` втрачається | поле-стрілка, `bind`, `this`-параметр |
| `implements` очікують, що типізує параметри | лише перевірка | анотувати параметри |
| Повертати `Builder` замість `this` у fluent API | нащадки втрачають методи | тип `this` |
| `static x: T` у generic-класі | статика одна на всі `T` | параметр типу в статичному методі |
| Перейменували базовий метод, нащадок «перевизначає» неіснуючий | без `override` помилки немає | `override` + `noImplicitOverride` |
| `new AbstractClass()` | абстрактний клас не створюється | створювати нащадка |
| Parameter properties у коді для Node type stripping | вони генерують код | явні поля + присвоєння |

## 16. Шпаргалка

- Поля: `x: T`, `x = v`, `x?: T`, `x!: T`, `readonly x`, `static x`, `#x`, `accessor x`.
- Доступ: `public` (за замовчуванням), `protected` (клас + нащадки), `private` (лише клас) — лише в TS; `#x` — у рантаймі.
- Parameter properties: `constructor(public x: number)` — поле + присвоєння.
- `override` + `noImplicitOverride`; `abstract class` / `abstract m(): T`.
- `implements I` — перевірка; тип `this` — fluent API.
- `C` — тип екземпляра; `typeof C` — тип конструктора; `InstanceType`, `ConstructorParameters`.
- Приватні члени роблять порівняння класів номінальним.

---

## Задачі для закріплення

### Рівень 1. Поля, конструктор, ініціалізація

**1.** Що скаже компілятор?

```ts
class A {
  x: number;
}
```

**2.** Що скаже компілятор?

```ts
class A {
  x: number;
  constructor(flag: boolean) {
    if (flag) this.x = 1;
  }
}
```

**3.** Що скаже компілятор?

```ts
class A {
  x: number;
  constructor(flag: boolean) {
    this.x = flag ? 1 : 2;
  }
}
```

**4.** Який тип має поле `n`?

```ts
class A {
  n = [1, 2];
}
type N = A["n"];
```

**5.** Що виведе програма?

```ts
class A {
  x = 1;
  y = this.x + 1;
}
console.log(new A().y);
```

**6.** Що виведе програма?

```ts
class Base {
  constructor() {
    console.log((this as any).v);
  }
}
class C extends Base {
  v = 5;
}
new C();
```

**7.** Що виведе програма?

```ts
class P {
  constructor(public x: number, private y = 2) {}
}
console.log(JSON.stringify(new P(1)));
```

**8.** Що скаже компілятор?

```ts
class P {
  constructor(readonly x: number) {}
}
const p = new P(1);
p.x = 2;
```

**9.** Що скаже компілятор з `erasableSyntaxOnly`?

```ts
class P {
  constructor(private x: number) {}
}
```

**10.** Чому з `useDefineForClassFields` поле нащадка не видно в конструкторі базового класу?

### Рівень 2. Модифікатори доступу і #private

**11.** Що скаже компілятор?

```ts
class A {
  private s = 1;
}
new A().s;
```

**12.** Що скаже компілятор?

```ts
class A {
  private s = 1;
}
new A()["s"];
```

**13.** Що скаже компілятор?

```ts
class A {
  protected s = 1;
}
class B extends A {
  get() {
    return this.s;
  }
}
```

**14.** Що скаже компілятор?

```ts
class A {
  private s = 1;
}
class B extends A {
  get() {
    return this.s;
  }
}
```

**15.** Що виведе програма?

```ts
class A {
  private a = 1;
  #b = 2;
}
console.log(Object.keys(new A()));
```

**16.** Що виведе програма?

```ts
class A {
  #b = 2;
  static has(o: object) {
    return #b in o;
  }
}
console.log(A.has(new A()), A.has({ b: 2 }));
```

**17.** Що скаже компілятор?

```ts
class A {
  private id = 1;
}
class B {
  private id = 1;
}
const a: A = new B();
```

**18.** Що скаже компілятор?

```ts
class A {
  id = 1;
}
class B {
  id = 2;
}
const a: A = new B();
```

**19.** Що скаже компілятор?

```ts
class A {
  private s = 1;
}
class B extends A {
  private s = 2;
}
```

**20.** Що скаже компілятор?

```ts
class A {
  #s = 1;
}
class B extends A {
  #s = 2;
}
```

### Рівень 3. Методи, this, гетери

**21.** Що виведе програма?

```ts
class C {
  n = 1;
  get() {
    return this?.n;
  }
}
const f = new C().get;
console.log(f());
```

**22.** Що виведе програма?

```ts
class C {
  n = 1;
  get = () => this.n;
}
const f = new C().get;
console.log(f());
```

**23.** Що скаже компілятор?

```ts
class C {
  n = 1;
  get(this: C) {
    return this.n;
  }
}
const f = new C().get;
f();
```

**24.** Який тип має `r`?

```ts
class A {
  set(): this {
    return this;
  }
}
class B extends A {
  extra() {}
}
const r = new B().set();
```

**25.** Який тип має `r`?

```ts
class A {
  set(): A {
    return this;
  }
}
class B extends A {
  extra() {}
}
const r = new B().set();
```

**26.** Що скаже компілятор?

```ts
class T {
  get v() {
    return 1;
  }
}
new T().v = 2;
```

**27.** Який тип має `v`?

```ts
class S {
  #x = 0;
  get v(): number {
    return this.#x;
  }
  set v(n: number | string) {
    this.#x = Number(n);
  }
}
const s = new S();
s.v = "5";
const v = s.v;
```

**28.** Що виведе програма?

```ts
class S {
  #x = 0;
  get v(): number {
    return this.#x;
  }
  set v(n: number | string) {
    this.#x = Number(n) * 2;
  }
}
const s = new S();
s.v = "5";
console.log(s.v);
```

**29.** Що виведе програма?

```ts
class A {
  static count = 0;
  constructor() {
    A.count++;
  }
}
new A();
new A();
console.log(A.count, (new A() as any).count);
```

**30.** Що скаже компілятор?

```ts
class G<T> {
  static v: T;
}
```

### Рівень 4. Наслідування, abstract, implements

**31.** Що скаже компілятор?

```ts
class A {
  constructor(public x: number) {}
}
class B extends A {
  constructor() {
    this.x;
    super(1);
  }
}
```

**32.** Що скаже компілятор?

```ts
class A {
  m(x: number): number {
    return x;
  }
}
class B extends A {
  m(x: number): string {
    return "s";
  }
}
```

**33.** Що скаже компілятор?

```ts
class A {
  m() {}
}
class B extends A {
  override n() {}
}
```

**34.** Що скаже компілятор з `noImplicitOverride`?

```ts
class A {
  m() {}
}
class B extends A {
  m() {}
}
```

**35.** Що скаже компілятор?

```ts
abstract class S {
  abstract area(): number;
}
new S();
```

**36.** Що скаже компілятор?

```ts
abstract class S {
  abstract area(): number;
}
class Q extends S {}
```

**37.** Що скаже компілятор?

```ts
abstract class S {
  abstract area(): number;
}
function make(C: new () => S) {
  return new C();
}
make(S);
```

**38.** Що скаже компілятор?

```ts
interface I {
  run(n: number): void;
}
class C implements I {
  run(n: string) {}
}
```

**39.** Які типи мають `A` і `P`?

```ts
class Pt {
  constructor(public x: number, public y: string) {}
}
type A = ConstructorParameters<typeof Pt>;
type P = InstanceType<typeof Pt>["y"];
```

**40.** Що скаже компілятор?

```ts
class Pt {
  x = 0;
}
const a: Pt = { x: 1 };
const b: typeof Pt = { x: 1 };
```

### Рівень 5. Практика

**41.** Напишіть клас `Queue<T>` з приватним масивом `#items` і методами `enqueue(x: T): this`, `dequeue(): T | undefined`, гетером `size`.

**42.** Напишіть абстрактний клас `Repository<T extends { id: string }>` з абстрактним `find(id)` і реалізованим `findOrThrow(id)`, та клас `MemRepo`, що реалізує `find` через масив.

**43.** Напишіть клас `QueryBuilder` з методами `where(s: string): this` і `build(): string` так, щоб підклас `PgBuilder` з методом `returning()` підтримував ланцюжок `new PgBuilder().where("a").returning().build()`.

**44.** Напишіть функцію `create<T>(C: new () => T): T`, що створює екземпляр будь-якого класу без параметрів конструктора.

**45.** Напишіть міксин `WithId`, що додає до будь-якого класу поле `id = crypto.randomUUID()`-подібного рядка (використайте `Math.random().toString(36)`).

**46.** Що виведе програма? (Синглтон.)

```ts
class Config {
  static #instance: Config | undefined;
  private constructor(public env: string) {}
  static get() {
    return (Config.#instance ??= new Config("prod"));
  }
}
console.log(Config.get() === Config.get(), Config.get().env);
```

**47.** Що скаже компілятор? (Приватний конструктор.)

```ts
class Config {
  private constructor() {}
}
new Config();
```

**48.** Коли обрати абстрактний клас, а коли інтерфейс?

**49.** Чим `private x` відрізняється від `#x`?

**50.** Що позначає ім’я класу як тип і що — `typeof ClassName`?

### Відповіді

1. Помилка `TS2564: Property 'x' has no initializer and is not definitely assigned in the constructor.`
2. Помилка `TS2564: Property 'x' has no initializer and is not definitely assigned in the constructor.`
3. Компілюється без помилок
4. `number[]`
5. `2`
6. `undefined`
7. `{"x":1,"y":2}`
8. Помилка `TS2540: Cannot assign to 'x' because it is a read-only property.`
9. Помилка `TS1294: This syntax is not allowed when 'erasableSyntaxOnly' is enabled.`
10. Поля класу ініціалізуються після повернення з `super()`, тобто вже після того, як конструктор базового класу виконався
11. Помилка `TS2341: Property 's' is private and only accessible within class 'A'.`
12. Компілюється без помилок
13. Компілюється без помилок
14. Помилка `TS2341: Property 's' is private and only accessible within class 'A'.`
15. `[ 'a' ]`
16. `true false`
17. Помилка `TS2322: Type 'B' is not assignable to type 'A'.`
18. Компілюється без помилок
19. Помилка `TS2415: Class 'B' incorrectly extends base class 'A'.`
20. Компілюється без помилок
21. `undefined`
22. `1`
23. Помилка `TS2684: The 'this' context of type 'void' is not assignable to method's 'this' of type 'C'.`
24. `B`
25. `A`
26. Помилка `TS2540: Cannot assign to 'v' because it is a read-only property.`
27. `number`
28. `10`
29. `2 undefined`
30. Помилка `TS2302: Static members cannot reference class type parameters.`
31. Помилка `TS17009: 'super' must be called before accessing 'this' in the constructor of a derived class.`
32. Помилка `TS2416: Property 'm' in type 'B' is not assignable to the same property in base type 'A'.`
33. Помилка `TS4113: This member cannot have an 'override' modifier because it is not declared in the base class 'A'.`
34. Помилка `TS4114: This member must have an 'override' modifier because it overrides a member in the base class 'A'.`
35. Помилка `TS2511: Cannot create an instance of an abstract class.`
36. Помилка `TS2515: Non-abstract class 'Q' does not implement inherited abstract member area from class 'S'.`
37. Помилка `TS2345: Argument of type 'typeof S' is not assignable to parameter of type 'new () => S'.`
38. Помилка `TS2416: Property 'run' in type 'C' is not assignable to the same property in base type 'I'.`
39. A: `[x: number, y: string]`; P: `string`
40. Рядок 5: `TS2353: Object literal may only specify known properties, and 'x' does not exist in type 'typeof Pt'.`
41. Один із розв’язків:

    ```ts
    class Queue<T> {
      #items: T[] = [];
      enqueue(x: T): this {
        this.#items.push(x);
        return this;
      }
      dequeue(): T | undefined {
        return this.#items.shift();
      }
      get size() {
        return this.#items.length;
      }
    }
    ```
42. Один із розв’язків:

    ```ts
    abstract class Repository<T extends { id: string }> {
      abstract find(id: string): T | undefined;
      findOrThrow(id: string): T {
        const v = this.find(id);
        if (v === undefined) throw new Error("not found");
        return v;
      }
    }
    class MemRepo<T extends { id: string }> extends Repository<T> {
      constructor(private items: T[]) {
        super();
      }
      find(id: string) {
        return this.items.find((i) => i.id === id);
      }
    }
    ```
43. Один із розв’язків:

    ```ts
    class QueryBuilder {
      protected parts: string[] = [];
      where(s: string): this {
        this.parts.push("WHERE " + s);
        return this;
      }
      build(): string {
        return this.parts.join(" ");
      }
    }
    class PgBuilder extends QueryBuilder {
      returning(): this {
        this.parts.push("RETURNING *");
        return this;
      }
    }
    ```
44. Один із розв’язків:

    ```ts
    function create<T>(C: new () => T): T {
      return new C();
    }
    ```
45. Один із розв’язків:

    ```ts
    type Ctor<T = {}> = new (...args: any[]) => T;
    function WithId<B extends Ctor>(Base: B) {
      return class extends Base {
        id = Math.random().toString(36).slice(2);
      };
    }
    ```
46. `true prod`
47. Помилка `TS2673: Constructor of class 'Config' is private and only accessible within the class declaration.`
48. Абстрактний клас — коли поряд з контрактом потрібна спільна реалізація чи стан (і достатньо одиничного наслідування); інтерфейс — коли потрібен лише контракт, можливо, для кількох незалежних реалізацій, без рантайм-коду
49. `private` перевіряється лише компілятором і стирається (поле видно в рантаймі, `JSON.stringify`, `obj["x"]`); `#x` — справжнє приватне поле JS, недоступне ззовні в рантаймі
50. Ім’я класу як тип — тип екземпляра; `typeof ClassName` — тип самого конструктора разом зі статичними членами
