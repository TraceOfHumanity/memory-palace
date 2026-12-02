# TypeScript: функції — типи функцій, параметри, перевантаження, `this`

Функція в TS має тип, як і будь-яке інше значення: список параметрів з їхніми типами і тип результату. Цей тип можна написати, вивести, передати в інший тип, перевантажити кількома сигнатурами. У цій нотатці — все, що стосується функцій, крім generic-функцій (вони у [generics.md](generics.md)).

Пов'язані нотатки: [TypeScript — зміст](TypeScript%20—%20зміст.md), [basic-types.md](basic-types.md), [generics.md](generics.md), [type-compatibility-and-variance.md](type-compatibility-and-variance.md), [narrowing-and-type-guards.md](narrowing-and-type-guards.md), [classes.md](classes.md).

Під прикладами коду стоїть блок результатів: `ім'я: тип` — тип, який виводить компілятор; `✗ рядок N, TSxxxx` — помилка компілятора в рядку N блоку; `▶` — те, що програма друкує в консоль.

---

## 1. Анотація параметрів і результату

```ts
function multiply(a: number, b: number): number {
  return a * b;
}
const divide = function (a: number, b: number): number {
  return a / b;
};
const subtract = (a: number, b: number): number => a - b;
```

- Параметри **треба** анотувати (крім контекстної типізації, див. §4): TS не виводить їх з того, як функцію викликають.
- Тип результату можна не писати — TS виведе його з усіх `return`. Але для публічних функцій явний тип корисний: він фіксує контракт, і помилка в тілі буде помічена в тілі, а не в десяти місцях виклику.

```ts
function parse(s: string) {
  if (s === "") return null;
  return Number(s);
}
function parseStrict(s: string): number {
  if (s === "") return null;
  return Number(s);
}
```

```text
parse: (s: string) => number | null
✗ рядок 6, TS2322: Type 'null' is not assignable to type 'number'.
```

### 1.1. Кількість аргументів перевіряється точно

У JS можна передати більше чи менше аргументів, ніж параметрів. У TS — ні:

```ts
function greet(name: string, greeting: string) {
  return `${greeting}, ${name}`;
}
greet("Ann");
greet("Ann", "Hi", "extra");
```

```text
✗ рядок 4, TS2554: Expected 2 arguments, but got 1.
✗ рядок 5, TS2554: Expected 2 arguments, but got 3.
```

## 2. Необов'язкові параметри, значення за замовчуванням, rest

```ts
function greet(name: string, greeting?: string) {
  const g = greeting;
  return `${greeting ?? "Hello"}, ${name}`;
}
function power(base: number, exp = 2) {
  return base ** exp;
}
function sum(...nums: number[]) {
  return nums.reduce((a, b) => a + b, 0);
}
greet("Ann");
power(3);
sum(1, 2, 3);
sum();
```

```text
g: string | undefined
power: (base: number, exp?: number) => number
```

Правила:

- `greeting?: string` — параметр можна не передавати; всередині його тип `string | undefined`.
- `exp = 2` — тип виводиться з дефолту (`number`), і параметр автоматично стає необов'язковим для викликача.
- Необов'язкові параметри мусять іти **після** обов'язкових. Параметр з дефолтом може стояти й перед обов'язковим, але тоді щоб скористатися дефолтом, треба явно передати `undefined`.
- Rest-параметр `...nums: number[]` — завжди останній і завжди масив (або кортеж).

```ts
function bad(a?: number, b: number) {}
function okButOdd(a = 1, b: number) {
  return a + b;
}
okButOdd(undefined, 2);
```

```text
✗ рядок 1, TS1016: A required parameter cannot follow an optional parameter.
```

### 2.1. Rest-параметр з кортежем

Тип rest-параметра може бути кортежем — тоді кількість і типи аргументів фіксовані:

```ts
function point(...args: [x: number, y: number, label?: string]) {
  return args;
}
point(1, 2);
point(1, 2, "A");
point(1);
type P = Parameters<typeof point>;
```

```text
P: [x: number, y: number, label?: string | undefined]
✗ рядок 6, TS2554: Expected 2-3 arguments, but got 1.
```

Саме так TS всередині представляє будь-який список параметрів — як кортеж. Тому `Parameters<F>` повертає кортеж ([infer.md](infer.md)).

## 3. Тип функції як значення

Тип функції пишеться стрілкою: `(параметри) => результат`. Імена параметрів у типі обов'язкові, але ні на що не впливають, крім підказок.

```ts
type BinaryOp = (a: number, b: number) => number;
const add: BinaryOp = (x, y) => x + y;
const bad: BinaryOp = (x, y) => `${x}${y}`;
function apply(op: BinaryOp, a: number, b: number) {
  return op(a, b);
}
apply(add, 1, 2);
apply(Math.max, 1, 2);
```

```text
✗ рядок 3, TS2322: Type 'string' is not assignable to type 'number'.
```

Ще один запис того самого — **сигнатура виклику** в об'єктному типі. Вона потрібна, коли функція має ще й властивості:

```ts
type Counter = {
  (): number;
  count: number;
  reset(): void;
};
function makeCounter(): Counter {
  const fn = () => ++fn.count;
  fn.count = 0;
  fn.reset = () => {
    fn.count = 0;
  };
  return fn;
}
const c = makeCounter();
c();
c();
console.log(c.count);
```

```text
▶ 2
```

Зверни увагу: TS дозволив дописати властивості до функції `fn` після оголошення (expando-властивості) — для `const`-функцій це спеціально підтримується.

### 3.1. Сигнатура конструктора

```ts
type PointCtor = new (x: number, y: number) => { x: number; y: number };
class Point {
  constructor(public x: number, public y: number) {}
}
function create(C: PointCtor) {
  return new C(1, 2);
}
const p = create(Point);
```

```text
p: { x: number; y: number; }
```

Тип з `new` описує те, що можна викликати через `new` — класи. Детально — [classes.md](classes.md).

## 4. Контекстна типізація

Якщо функцію пишуть прямо там, де вже відомий очікуваний тип функції, параметри анотувати не треба:

```ts
const nums = [1, 2, 3];
nums.map((n) => n.toFixed(1));
window.addEventListener("keydown", (e) => {
  const key = e.key;
});
type Handler = (event: { id: number }) => void;
const h: Handler = (ev) => {
  const id = ev.id;
};
const loose = (ev) => ev.id;
```

```text
key: string
id: number
✗ рядок 10, TS7006: Parameter 'ev' implicitly has an 'any' type.
```

Контекст передається через: анотацію змінної, тип параметра функції, в яку передаєш колбек, тип властивості об'єкта, тип повернення. Якщо функцію спочатку записати в змінну без анотації, контекст втрачається.

## 5. Повернення: `void`, `never`, `undefined`

- `void` — результат не має сенсу; функція може не мати `return`.
- `undefined` — функція **повертає** значення `undefined`; з TS 5.1 можна теж не писати `return`.
- `never` — функція ніколи не повертає керування.

```ts
function log(msg: string): void {
  console.log(msg);
}
function nothing(): undefined {
  return;
}
function crash(msg: string): never {
  throw new Error(msg);
}
const arrowCrash = () => {
  throw new Error("x");
};
type AC = ReturnType<typeof arrowCrash>;
```

```text
AC: never
```

Цікавий нюанс: стрілочна функція, що лише кидає, виводиться як `() => never`, а **оголошення** `function f() { throw ... }` без анотації — як `() => void`. Тому, щоб TS використовував функцію для звуження (наприклад, як `fail()` після `if`), її треба явно анотувати `: never`.

### 5.1. `() => void` у типі приймає функції з результатом

```ts
type Cb = (x: number) => void;
const keep: number[] = [];
const cb: Cb = (x) => keep.push(x);
const r = cb(1);
```

```text
r: void
```

Тип функції з `void` означає «викликач ігнорує результат», тому туди можна передати функцію, яка щось повертає. Це **не** працює для оголошення функції з `: void` — там `return 5` буде помилкою ([basic-types.md](basic-types.md)).

## 6. Перевантаження (overloads)

Іноді тип результату залежить від типу аргументів так, що одним union цього не виразити. Тоді пишуть кілька **сигнатур перевантаження** і одну **сигнатуру реалізації**:

```ts
function parse(input: string): number;
function parse(input: number): string;
function parse(input: string | number): string | number {
  return typeof input === "string" ? Number(input) : String(input);
}
const a = parse("42");
const b = parse(42);
const c = parse(true);
```

```text
a: number
b: string
✗ рядок 8, TS2769: No overload matches this call.
```

Як це працює:

1. Викликач бачить **лише** сигнатури перевантаження (перші дві). Сигнатура реалізації ззовні невидима.
2. TS перебирає перевантаження **згори вниз** і бере перше, що підходить. Тому конкретніші сигнатури пишуть першими.
3. Сигнатура реалізації мусить бути сумісна з усіма перевантаженнями, але тіло перевіряється лише проти неї — TS не перевіряє, що для `string` справді повертається `number`.

```ts
function len(x: string): number;
function len(x: unknown[]): number;
function len(x: string | unknown[]) {
  return x.length;
}
function pick(x: string | unknown[]) {
  return len(x);
}
```

```text
✗ рядок 7, TS2769: No overload matches this call.
```

Пастка вище: аргумент типу `string | unknown[]` не підходить **ні під одне** перевантаження окремо, бо TS не «розподіляє» union по перевантаженнях. Якщо всі перевантаження мають однаковий результат, краще одна сигнатура з union-параметром:

```ts
function len(x: string | unknown[]): number {
  return x.length;
}
function pick(x: string | unknown[]) {
  return len(x);
}
```

### 6.1. Перевантаження проти union проти generic

| Ситуація | Інструмент |
|---|---|
| результат не залежить від типу аргументу | один union-параметр |
| результат — той самий тип, що на вході | generic `<T>(x: T): T` |
| результат залежить від аргументу як «таблиця» (string→number, number→string) | перевантаження або умовний тип |
| різна кількість параметрів у різних режимах | перевантаження |

### 6.2. Перевантаження в типі

```ts
type Parse = {
  (input: string): number;
  (input: number): string;
};
const parse: Parse = ((input: string | number) => (typeof input === "string" ? Number(input) : String(input))) as Parse;
const r = parse("1");
```

```text
r: number
```

Присвоїти стрілку в тип з кількома сигнатурами без `as` не вийде: стрілка має одну сигнатуру з union-результатом, а перевантаження вимагають точних результатів.

## 7. Параметр `this`

У JS значення `this` залежить від того, **як** функцію викликали. TS дозволяє описати, яким має бути `this`, через фіктивний перший параметр з іменем `this`. Він зникає при компіляції.

```ts
type User = { name: string };
function hello(this: User, greeting: string) {
  return `${greeting}, ${this.name}`;
}
const user = { name: "Ann", hello };
user.hello("Hi");
hello("Hi");
hello.call({ name: "Bob" }, "Hey");
```

```text
✗ рядок 7, TS2684: The 'this' context of type 'void' is not assignable to method's 'this' of type 'User'.
```

```ts
function hello(this: { name: string }) {
  return this.name;
}
console.log(hello.call({ name: "Bob" }));
```

```text
▶ Bob
```

Типова проблема — метод, переданий як колбек, втрачає `this`. Стрілочні функції беруть `this` з оточення, тому в класах обробники часто пишуть стрілками ([classes.md](classes.md)).

Опція `noImplicitThis` (входить у `strict`) повідомляє про `this`, тип якого неможливо визначити:

```ts
function standalone() {
  return this.name;
}
```

```text
✗ рядок 2, TS2683: 'this' implicitly has type 'any' because it does not have a type annotation.
```

## 8. Сумісність функцій (коротко)

Коли можна присвоїти одну функцію в тип іншої? Інтуїція — «замінюваність»: нова функція мусить уміти все, що обіцяє тип.

1. **Менше параметрів — можна.** Функція, яка ігнорує зайві аргументи, безпечна (саме тому `arr.forEach(x => …)` працює, хоча `forEach` передає ще індекс і масив).
2. **Більше обов'язкових параметрів — не можна.** Викликач їх не передасть.
3. **Параметри — контраваріантно.** Функція, що приймає ширший тип, підходить туди, де чекають вужчий.
4. **Результат — коваріантно.** Функція, що повертає вужчий тип, підходить туди, де чекають ширший.

```ts
type Handler = (e: { id: number; name: string }) => void;
const fewer: Handler = (e: { id: number }) => {};
const wider: Handler = (e: object) => {};
const narrower: Handler = (e: { id: number; name: string; age: number }) => {};
type Factory = () => { id: number };
const f: Factory = () => ({ id: 1, extra: true });
```

```text
✗ рядок 4, TS2322: Type '(e: { id: number; name: string; age: number; }) => void' is not assignable to type 'Handler'.
```

Повний розбір, зокрема чому методи бівариантні, — [type-compatibility-and-variance.md](type-compatibility-and-variance.md).

## 9. Функції-предикати і assertion-функції

Функція може повідомляти компілятору щось про свій аргумент:

```ts
function isString(x: unknown): x is string {
  return typeof x === "string";
}
function assertNumber(x: unknown): asserts x is number {
  if (typeof x !== "number") throw new Error("not a number");
}
function demo(v: unknown) {
  if (isString(v)) {
    const s = v;
  }
  assertNumber(v);
  const n = v;
}
```

```text
s: string
n: number
```

Детально — [narrowing-and-type-guards.md](narrowing-and-type-guards.md). Важливо: з TS 5.5 простий предикат часто **виводиться** автоматично, наприклад для `arr.filter(x => x !== null)`.

```ts
const xs = [1, null, 2, null];
const clean = xs.filter((x) => x !== null);
```

```text
clean: number[]
```

## 10. Кілька способів зрозуміти

| Модель | Що вона пояснює |
|---|---|
| **Функція — контракт «дай це, отримаєш те»** | анотації параметрів — що функція вимагає, результат — що обіцяє |
| **Список параметрів — кортеж** | rest з кортежем, `Parameters<F>`, необов'язкові параметри як `[a, b?]` |
| **Замінюваність** | функцію можна підставити, якщо вона приймає не менше і повертає не більше, ніж обіцяно |
| **Перевантаження — таблиця** | «якщо на вході такий тип — на виході такий», перший збіг перемагає |

### Ключовий приклад: функція `toArray`, що поводиться по-різному

Задача: `toArray("a")` → `string[]`, `toArray(["a", "b"])` → `string[]`, `toArray(1)` → `number[]`.

**Спосіб 1 — перевантаження.**

```ts
function toArray(x: string | string[]): string[];
function toArray(x: number | number[]): number[];
function toArray(x: unknown): unknown[] {
  return Array.isArray(x) ? x : [x];
}
const a = toArray("a");
const b = toArray([1, 2]);
```

```text
a: string[]
b: number[]
```

**Спосіб 2 — generic `T | T[]`.** TS пробує зіставити аргумент спершу з `T[]`; для `[1, 2]` це вдається, і `T = number`. Для `"a"` — ні, тоді `T = string`.

```ts
function toArray<T>(x: T | T[]): T[] {
  return Array.isArray(x) ? x : [x];
}
const a = toArray("a");
const b = toArray([1, 2]);
```

```text
a: string[]
b: number[]
```

**Спосіб 3 — умовний тип.** Результат обчислюється з типу аргументу правилом «масив лишається масивом, інакше загорнути» ([conditional-types.md](conditional-types.md)). Літерал `"a"` тут розширюється до `string`. Правило виведення таке: літерал для параметра типу без обмеження зберігається, лише якщо сам параметр стоїть на верхньому рівні типу результату (як у `id<T>(x: T): T`); тут результат — умовний тип, тому `X = string`:

```ts
type ToArray<X> = X extends readonly unknown[] ? X : X[];
function toArray<X>(x: X): ToArray<X> {
  return (Array.isArray(x) ? x : [x]) as ToArray<X>;
}
const a = toArray("a");
const b = toArray([1, 2]);
```

```text
a: string[]
b: number[]
```

**Спосіб 4 — один union без зв'язку.** Найпростіше, але втрачається зв'язок вхід–вихід:

```ts
function toArray(x: string | number | (string | number)[]): (string | number)[] {
  return Array.isArray(x) ? x : [x];
}
const a = toArray("a");
```

```text
a: (string | number)[]
```

Висновок: коли тип результату залежить від типу входу, union-сигнатури недостатньо — потрібні generic або перевантаження.

## 11. Типові помилки

| Помилка | Чому так | Як правильно |
|---|---|---|
| Параметри без анотацій поза контекстом | неявний `any`, у strict — помилка | анотувати параметри |
| Необов'язковий параметр перед обов'язковим | заборонено синтаксисом | переставити або зробити дефолт |
| Перевантаження від загального до конкретного | перше перевантаження «з'їдає» всі виклики | конкретніші — вище |
| Виклик перевантаженої функції з union-аргументом | union не розподіляється по перевантаженнях | додати перевантаження з union або одну сигнатуру |
| Чекати, що реалізація перевантаження перевірена для кожної сигнатури | тіло перевіряється лише проти сигнатури реалізації | писати тіло обережно, тести |
| Передати метод як колбек і втратити `this` | `this` визначається способом виклику | стрілка, `.bind`, параметр `this` |
| `function fail() { throw … }` без `: never` | виводиться `void`, звуження не працює | явний тип `never` |
| `() => void` вважають гарантією, що результату немає | тип лише каже «ігноруй результат» | не покладатися на відсутність результату |

## 12. Шпаргалка

- `function f(a: A, b?: B, c = 1, ...rest: R[]): Res`.
- Тип функції: `(a: A) => R`; об'єктний запис: `{ (a: A): R; prop: P }`; конструктор: `new (a: A) => I`.
- Контекстна типізація — параметри колбеків виводяться з очікуваного типу.
- `void` — ігнор результату; `undefined` — повертає `undefined`; `never` — не повертає.
- Перевантаження: кілька сигнатур + реалізація; перший збіг згори; реалізація невидима ззовні.
- `this`-параметр — перший фіктивний параметр; `noImplicitThis`.
- Сумісність: менше параметрів ок, параметри контраваріантні, результат коваріантний.
- `x is T` — предикат, `asserts x is T` — твердження; TS 5.5 виводить прості предикати.

---

## Задачі для закріплення

### Рівень 1. Параметри і результат

**1.** Який тип має функція `f`?

```ts
function f(a: number, b: string) {
  return a > 0 ? b : null;
}
```

**2.** Що скаже компілятор?

```ts
function f(a: number, b: number) {
  return a + b;
}
f(1);
```

**3.** Що скаже компілятор?

```ts
function f(a: number) {
  return a;
}
f(1, 2);
```

**4.** Який тип має `b` всередині функції?

```ts
function f(a: number, b?: string) {
  const x = b;
}
```

**5.** Який тип має функція `f`?

```ts
function f(a: number, b = "x") {
  return a + b;
}
```

**6.** Що скаже компілятор?

```ts
function f(a?: number, b: string) {
  return b;
}
```

**7.** Що виведе програма?

```ts
function f(a = 10, b: number) {
  return a + b;
}
console.log(f(undefined, 1));
```

**8.** Який тип має `nums` всередині функції?

```ts
function sum(...nums: number[]) {
  const n = nums;
  return 0;
}
```

**9.** Що скаже компілятор?

```ts
function f(...xs: number[], last: string) {}
```

**10.** Що скаже компілятор?

```ts
function f(x: number): string {
  return x;
}
```

### Рівень 2. Типи функцій і контекст

**11.** Що скаже компілятор?

```ts
type Op = (a: number, b: number) => number;
const op: Op = (a, b) => a > b;
```

**12.** Який тип має `lens`?

```ts
const lens = ["a", "bb"].map((s) => s);
```

**13.** Що скаже компілятор?

```ts
const f = (x) => x * 2;
```

**14.** Який тип має `ev`?

```ts
type H = (ev: { id: number; ok: boolean }) => void;
const h: H = (ev) => {
  const e = ev;
};
```

**15.** Що скаже компілятор?

```ts
type H = (ev: { id: number }) => void;
const h: H = (ev, extra) => {};
```

**16.** Що скаже компілятор?

```ts
type H = (ev: { id: number }, i: number) => void;
const h: H = (ev) => {};
```

**17.** Який тип має `r`?

```ts
type Cb = () => void;
const cb: Cb = () => 42;
const r = cb();
```

**18.** Який тип має `A`?

```ts
const fail = () => {
  throw new Error("x");
};
type A = ReturnType<typeof fail>;
```

**19.** Який тип має `B`?

```ts
function fail() {
  throw new Error("x");
}
type B = ReturnType<typeof fail>;
```

**20.** Що виведе програма?

```ts
type Counter = { (): number; count: number };
function make(): Counter {
  const fn = () => ++fn.count;
  fn.count = 10;
  return fn;
}
const c = make();
c();
console.log(c(), c.count);
```

### Рівень 3. Перевантаження

**21.** Які типи мають `a` і `b`?

```ts
function f(x: string): number;
function f(x: number): string;
function f(x: string | number): string | number {
  return typeof x === "string" ? x.length : String(x);
}
const a = f("abc");
const b = f(1);
```

**22.** Що скаже компілятор?

```ts
function f(x: string): number;
function f(x: number): string;
function f(x: string | number): string | number {
  return 0;
}
f(true);
```

**23.** Що скаже компілятор?

```ts
function f(x: string): number;
function f(x: number): number;
function f(x: string | number) {
  return 0;
}
declare const v: string | number;
f(v);
```

**24.** Що скаже компілятор?

```ts
function f(x: string): number;
function f(x: string | number) {
  return 0;
}
f(1);
```

**25.** Який тип має `r`?

```ts
function f(x: unknown): "any";
function f(x: string): "string";
function f(x: unknown) {
  return "any";
}
const r = f("s");
```

**26.** Що скаже компілятор?

```ts
function f(x: string): string;
function f(x: number): number;
function f(x: boolean) {
  return x;
}
```

**27.** Що виведе програма?

```ts
function f(x: string): number;
function f(x: number): string;
function f(x: any): any {
  return typeof x === "string" ? x.length : "n" + x;
}
console.log(f("abcd"), f(5));
```

**28.** Чи видно сигнатуру реалізації перевантаженої функції ззовні?

**29.** У якому порядку TS перебирає сигнатури перевантаження?

**30.** Коли краще одна сигнатура з union-параметром, ніж перевантаження?

### Рівень 4. this і сумісність функцій

**31.** Що скаже компілятор?

```ts
function f(this: { n: number }) {
  return this.n;
}
f();
```

**32.** Що виведе програма?

```ts
function f(this: { n: number }, k: number) {
  return this.n * k;
}
console.log(f.call({ n: 3 }, 2));
```

**33.** Який тип має `P`?

```ts
function f(this: { n: number }, k: number) {
  return k;
}
type P = Parameters<typeof f>;
```

**34.** Що скаже компілятор?

```ts
function f() {
  return this;
}
```

**35.** Що скаже компілятор?

```ts
type F = (x: string) => void;
const g: F = (x: string | number) => {};
```

**36.** Що скаже компілятор?

```ts
type F = (x: string | number) => void;
const g: F = (x: string) => {};
```

**37.** Що скаже компілятор?

```ts
type F = () => string | number;
const g: F = () => "s";
```

**38.** Що скаже компілятор?

```ts
type F = () => string;
const g: F = () => Math.random() > 0.5 ? "s" : 1;
```

**39.** Який тип має `clean`?

```ts
const xs = ["a", undefined, "b"];
const clean = xs.filter((x) => x !== undefined);
```

**40.** Який тип має `s` після виклику?

```ts
function assertStr(x: unknown): asserts x is string {
  if (typeof x !== "string") throw new Error();
}
function g(v: unknown) {
  assertStr(v);
  const s = v;
}
```

### Рівень 5. Практика

**41.** Напишіть перевантажену функцію `get`, яка з одним аргументом `id: number` повертає `User`, а з масивом `ids: number[]` повертає `User[]` (тип `User = { id: number }`).

**42.** Опишіть тип `Logger` — функцію `(msg: string) => void`, у якої є ще властивість `level: "info" | "debug"`, і створіть значення цього типу.

**43.** Напишіть функцію `once(fn)`, яка приймає функцію без параметрів, що повертає `T`, і повертає функцію того самого типу, яка викликає `fn` лише раз і кешує результат.

**44.** Опишіть тип `Ctor` — щось, що створюється через `new` з одним рядковим аргументом і дає об’єкт `{ name: string }`; напишіть функцію `build(C: Ctor)`.

**45.** Напишіть функцію `sumAll(...args)`, яка приймає щонайменше одне число (обов’язкове перше) і далі будь-яку кількість чисел.

**46.** Напишіть функцію `fail(msg: string)`, після виклику якої TS вважає код недосяжним, і використайте її, щоб звузити `string | undefined` до `string`.

**47.** Опишіть тип `Parse` з двома сигнатурами виклику: рядок → число, число → рядок.

**48.** Напишіть функцію `on(event, handler)`, де `event` — `"click" | "key"`, а `handler` для `"click"` отримує `{ x: number }`, для `"key"` — `{ code: string }` (через перевантаження).

**49.** Чому стрілочна функція, що лише кидає помилку, має тип результату `never`, а таке саме оголошення `function` — `void`?

**50.** Чому `[1, 2, 3].forEach((x) => console.log(x))` компілюється, хоча `forEach` передає колбеку три аргументи?

### Відповіді

1. `(a: number, b: string) => string | null`
2. Помилка `TS2554: Expected 2 arguments, but got 1.`
3. Помилка `TS2554: Expected 1 arguments, but got 2.`
4. `string | undefined`
5. `(a: number, b?: string) => string`
6. Помилка `TS1016: A required parameter cannot follow an optional parameter.`
7. `11`
8. `number[]`
9. Помилка `TS1014: A rest parameter must be last in a parameter list.`
10. Помилка `TS2322: Type 'number' is not assignable to type 'string'.`
11. Помилка `TS2322: Type 'boolean' is not assignable to type 'number'.`
12. `string[]`
13. Помилка `TS7006: Parameter 'x' implicitly has an 'any' type.`
14. `{ id: number; ok: boolean; }`
15. Рядок 2: `TS2322: Type '(ev: any, extra: any) => void' is not assignable to type 'H'.`; рядок 2: `TS7006: Parameter 'ev' implicitly has an 'any' type.`; рядок 2: `TS7006: Parameter 'extra' implicitly has an 'any' type.`. Функція з двома обов’язковими параметрами не підходить під тип з одним, тому контекстна типізація не спрацювала і параметри отримали неявний `any`
16. Компілюється без помилок
17. `void`
18. `never`
19. `void`
20. `12 12`
21. a: `number`; b: `string`
22. Помилка `TS2769: No overload matches this call.`
23. Помилка `TS2769: No overload matches this call.`
24. Помилка `TS2345: Argument of type 'number' is not assignable to parameter of type 'string'.`
25. `"any"`. Перше перевантаження приймає `unknown`, тобто будь-що, тому друге ніколи не обирається
26. Помилка `TS2394: This overload signature is not compatible with its implementation signature.`
27. `4 n5`
28. Ні: викликач бачить лише сигнатури перевантаження; реалізація лише має бути сумісна з ними
29. Згори вниз і бере першу, яка підходить; тому конкретніші сигнатури треба писати першими
30. Коли тип результату не залежить від того, який саме варіант union передано
31. Помилка `TS2684: The 'this' context of type 'void' is not assignable to method's 'this' of type '{ n: number; }'.`
32. `6`
33. `[k: number]`
34. Помилка `TS2683: 'this' implicitly has type 'any' because it does not have a type annotation.`
35. Компілюється без помилок
36. Помилка `TS2322: Type '(x: string) => void' is not assignable to type 'F'.`
37. Компілюється без помилок
38. Помилка `TS2322: Type 'string | number' is not assignable to type 'string'.`
39. `string[]`
40. `string`
41. Один із розв’язків:

    ```ts
    type User = { id: number };
    function get(id: number): User;
    function get(ids: number[]): User[];
    function get(arg: number | number[]): User | User[] {
      return Array.isArray(arg) ? arg.map((id) => ({ id })) : { id: arg };
    }
    ```
42. Один із розв’язків:

    ```ts
    type Logger = { (msg: string): void; level: "info" | "debug" };
    const logger: Logger = Object.assign((msg: string) => console.log(msg), { level: "info" as const });
    ```
43. Один із розв’язків:

    ```ts
    function once<T>(fn: () => T): () => T {
      let done = false;
      let value: T;
      return () => {
        if (!done) {
          value = fn();
          done = true;
        }
        return value;
      };
    }
    ```
44. Один із розв’язків:

    ```ts
    type Ctor = new (name: string) => { name: string };
    function build(C: Ctor) {
      return new C("x");
    }
    ```
45. Один із розв’язків:

    ```ts
    function sumAll(...args: [first: number, ...rest: number[]]): number {
      return args.reduce((a, b) => a + b, 0);
    }
    ```
46. Один із розв’язків:

    ```ts
    function fail(msg: string): never {
      throw new Error(msg);
    }
    function need(s: string | undefined): string {
      if (s === undefined) fail("missing");
      return s;
    }
    ```
47. Один із розв’язків:

    ```ts
    type Parse = {
      (input: string): number;
      (input: number): string;
    };
    ```
48. Один із розв’язків:

    ```ts
    function on(event: "click", handler: (e: { x: number }) => void): void;
    function on(event: "key", handler: (e: { code: string }) => void): void;
    function on(event: string, handler: (e: any) => void): void {}
    ```
49. Для оголошень функцій TS свідомо виводить `void`, щоб не ламати код, який перевизначає такі функції-заглушки (наприклад, абстрактні методи-заглушки); для виразів-стрілок він виводить чесний `never`
50. Функцію з меншою кількістю параметрів можна підставити туди, де чекають більше: зайві аргументи вона просто ігнорує
