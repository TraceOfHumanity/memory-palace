# TypeScript: branded (nominal) types — «бренди» для примітивів

Структурна типізація вважає однаковими всі типи однакової форми. Для об'єктів це зручно, а для примітивів часто небезпечно: `UserId` і `OrderId` — обидва `string`, і їх легко переплутати. **Branded type** (тип з «брендом», nominal-like type) — прийом, який додає до типу фіктивну мітку, що існує лише в системі типів. Значення без мітки вже не підходить, хоча в рантаймі це той самий рядок.

Пов'язані нотатки: [TypeScript — зміст](TypeScript%20—%20зміст.md), [objects-and-structural-typing.md](objects-and-structural-typing.md), [type-assertions.md](type-assertions.md), [narrowing-and-type-guards.md](narrowing-and-type-guards.md), [enums.md](enums.md), [classes.md](classes.md).

Під прикладами коду стоїть блок результатів: `ім'я: тип` — тип, який виводить компілятор; `✗ рядок N, TSxxxx` — помилка компілятора в рядку N блоку; `▶` — те, що програма друкує в консоль.

---

## 1. Проблема

```ts
type UserId = string;
type OrderId = string;
function getOrder(id: OrderId) {
  return id;
}
const userId: UserId = "u_1";
getOrder(userId);
```

Псевдонім (`type UserId = string`) — лише інше ім'я для `string` ([interface-vs-type.md](interface-vs-type.md)), тож компілятор не бачить жодної проблеми. Те саме з одиницями виміру (`Meters` і `Feet`), валютами, «сирими» й екранованими рядками (`RawHtml` і `SafeHtml`).

## 2. Найпростіший бренд: перетин з унікальною міткою

```ts
type UserId = string & { readonly __brand: "UserId" };
type OrderId = string & { readonly __brand: "OrderId" };
function getOrder(id: OrderId) {
  return id;
}
const raw = "u_1";
getOrder(raw);
const userId = "u_1" as UserId;
getOrder(userId);
const orderId = "o_1" as OrderId;
getOrder(orderId);
const len = orderId.length;
const asString: string = orderId;
```

```text
len: number
✗ рядок 7, TS2345: Argument of type 'string' is not assignable to parameter of type 'OrderId'.
✗ рядок 9, TS2345: Argument of type 'UserId' is not assignable to parameter of type 'OrderId'.
```

Що відбувається:

- `string & { __brand: "UserId" }` — тип, якого в рантаймі не існує: жоден рядок не має властивості `__brand`. Тому звичайний рядок не підходить.
- Мітки `"UserId"` і `"OrderId"` різні, тож бренди несумісні між собою.
- Бренд — **підтип** `string`: його можна використовувати як рядок (`.length`, передати в `string`-параметр).
- Створити значення можна лише через `as` — і саме це місце треба контролювати.

## 3. Генеричний помічник `Brand`

```ts
type Brand<T, B extends string> = T & { readonly __brand: B };
type UserId = Brand<string, "UserId">;
type Cents = Brand<number, "Cents">;
type Email = Brand<string, "Email">;
const price = 1999 as Cents;
const doubled = (price * 2) as Cents;
const sum = price + price;
```

```text
sum: number
```

Зверни увагу: арифметика повертає звичайний `number`, бо `+` не знає про бренди. Після операцій результат треба знову «брендувати».

### 3.1. `unique symbol` замість рядкової властивості

Рядкова властивість `__brand` видна в підказках і в теорії може збігтися з реальною властивістю. Надійніший варіант — мітка-символ, оголошена лише в типах:

```ts
declare const brand: unique symbol;
type Brand<T, B> = T & { readonly [brand]: B };
type UserId = Brand<string, "UserId">;
type PostId = Brand<string, "PostId">;
const u = "1" as UserId;
const p: PostId = u;
```

```text
✗ рядок 6, TS2322: Type 'UserId' is not assignable to type 'PostId'.
```

`declare const brand: unique symbol` не створює нічого в рантаймі. `unique symbol` — тип конкретного символу; його неможливо відтворити в іншому модулі, тож бренд гарантовано не збіжеться випадково.

## 4. Створення значень: smart constructors

Головне правило: **`as` — лише в одному місці**, у функції, яка перевіряє значення в рантаймі. Такі функції називають «розумними конструкторами» (smart constructors). Решта коду отримує бренд лише через них.

```ts
type Brand<T, B extends string> = T & { readonly __brand: B };
type Email = Brand<string, "Email">;
function parseEmail(s: string): Email | null {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s) ? (s as Email) : null;
}
function sendTo(to: Email) {
  return `sending to ${to}`;
}
const e = parseEmail("ann@example.com");
if (e) console.log(sendTo(e));
console.log(parseEmail("not-an-email"));
```

```text
▶ sending to ann@example.com
▶ null
```

Варіанти сигнатури розумного конструктора:

| Сигнатура | Коли |
|---|---|
| `(s: string) => Email \| null` | помилка — звичайна ситуація |
| `(s: string) => Email` з `throw` | невалідне значення — баг |
| `(s: string): s is Email` | предикат для `if` |
| `(s: string): asserts s is Email` | перевірка на початку функції |

```ts
type Brand<T, B extends string> = T & { readonly __brand: B };
type Email = Brand<string, "Email">;
function isEmail(s: string): s is Email {
  return s.includes("@");
}
function assertEmail(s: string): asserts s is Email {
  if (!s.includes("@")) throw new Error("bad email");
}
function f(input: string) {
  if (isEmail(input)) {
    const a = input;
  }
  assertEmail(input);
  const b = input;
}
```

```text
a: string & { readonly __brand: "Email"; }
b: string & { readonly __brand: "Email"; }
```

## 5. Бренд як «доказ перевірки»

Бренд можна сприймати як **сертифікат**: «це значення вже пройшло перевірку». Типова користь — уникнути повторних перевірок і заборонити забути перевірку:

```ts
type Brand<T, B extends string> = T & { readonly __brand: B };
type Sanitized = Brand<string, "Sanitized">;
type NonEmpty<T> = Brand<T[], "NonEmpty">;
function sanitize(html: string): Sanitized {
  return html.replace(/</g, "&lt;") as Sanitized;
}
function render(html: Sanitized) {
  return `<div>${html}</div>`;
}
render(sanitize("<b>x</b>"));
render("<script>");
function first<T>(xs: NonEmpty<T>): T {
  return xs[0];
}
function nonEmpty<T>(xs: T[]): NonEmpty<T> | null {
  return xs.length > 0 ? (xs as NonEmpty<T>) : null;
}
const n = nonEmpty([1, 2]);
if (n) {
  const v = first(n);
}
```

```text
v: number
✗ рядок 11, TS2345: Argument of type 'string' is not assignable to parameter of type 'Sanitized'.
```

## 6. Одиниці виміру

```ts
type Brand<T, B extends string> = T & { readonly __brand: B };
type Meters = Brand<number, "Meters">;
type Feet = Brand<number, "Feet">;
const meters = (n: number) => n as Meters;
const feet = (n: number) => n as Feet;
const toMeters = (f: Feet) => meters(f * 0.3048);
function runway(len: Meters) {
  return len > 2000;
}
runway(meters(2500));
runway(feet(8000));
runway(toMeters(feet(8000)));
```

```text
✗ рядок 11, TS2345: Argument of type 'Feet' is not assignable to parameter of type 'Meters'.
```

Класична історія про загибель зонда Mars Climate Orbiter (1999) через змішування фунт-секунд і ньютон-секунд — саме той клас помилок, від якого захищають бренди.

## 7. Бренди і бібліотеки валідації

Бібліотеки схем підтримують бренди напряму. Наприклад, у zod `z.string().email().brand<"Email">()` дає тип `string & z.BRAND<"Email">`, а `schema.parse(x)` — розумний конструктор. Ідея та сама: тип з міткою можна отримати лише після перевірки.

## 8. Альтернативи брендам

| Підхід | Плюси | Мінуси |
|---|---|---|
| Бренд (`string & { __brand }`) | нуль рантайм-коду, значення лишається примітивом | потрібен `as` у конструкторі |
| Клас-обгортка (`class UserId { constructor(readonly value: string) {} }`) | справжній тип у рантаймі, `instanceof` | алокації, `.value` скрізь, JSON-серіалізація |
| Клас з `#private` полем | номінальний навіть структурно | ті самі мінуси обгортки |
| Рядковий enum | номінальний | лише для фіксованого набору значень |
| Template literal type (`` `user_${string}` ``) | перевіряє форму літерала | не захищає від `string` з рантайму, однакові форми зливаються |

```ts
class UserId {
  #brand!: void;
  constructor(readonly value: string) {}
}
class OrderId {
  #brand!: void;
  constructor(readonly value: string) {}
}
const u: UserId = new OrderId("1");
```

```text
✗ рядок 9, TS2322: Type 'OrderId' is not assignable to type 'UserId'.
```

## 9. Кілька способів зрозуміти

| Модель | Що вона пояснює |
|---|---|
| **Фіктивна властивість** | бренд — властивість, якої немає в рантаймі, тому звичайне значення її «не має» |
| **Множина з міткою** | `UserId` — підмножина рядків, «позначених» як ідентифікатори користувачів |
| **Сертифікат перевірки** | значення з брендом пройшло валідацію; повторно перевіряти не треба |
| **Номінальна типізація в структурній мові** | спосіб отримати поведінку Java/C# для окремих типів |

### Ключовий приклад: не переплутати ідентифікатори

Задача: `transfer(from: AccountId, to: AccountId, amount: Cents)` — щоб неможливо було передати `UserId` замість `AccountId` чи долари замість центів.

**Спосіб 1 — без брендів** (усе компілюється, баг пропущено):

```ts
function transfer(from: string, to: string, amount: number) {}
const userId = "u1";
transfer(userId, "a2", 10.5);
```

**Спосіб 2 — бренди + конструктори:**

```ts
type Brand<T, B extends string> = T & { readonly __brand: B };
type AccountId = Brand<string, "AccountId">;
type UserId = Brand<string, "UserId">;
type Cents = Brand<number, "Cents">;
const accountId = (s: string) => s as AccountId;
const userId = (s: string) => s as UserId;
const cents = (n: number) => {
  if (!Number.isInteger(n)) throw new Error("cents must be integer");
  return n as Cents;
};
function transfer(from: AccountId, to: AccountId, amount: Cents) {}
transfer(accountId("a1"), accountId("a2"), cents(1050));
transfer(userId("u1"), accountId("a2"), cents(1));
transfer(accountId("a1"), accountId("a2"), 10.5);
```

```text
✗ рядок 13, TS2345: Argument of type 'UserId' is not assignable to parameter of type 'AccountId'.
✗ рядок 14, TS2345: Argument of type 'number' is not assignable to parameter of type 'Cents'.
```

**Спосіб 3 — класи-обгортки** (захист і в рантаймі, але важчий код):

```ts
class Cents {
  #b!: void;
  constructor(readonly value: number) {
    if (!Number.isInteger(value)) throw new Error("cents must be integer");
  }
}
try {
  new Cents(10.5);
} catch (e) {
  console.log((e as Error).message);
}
console.log(new Cents(1050).value);
```

```text
▶ cents must be integer
▶ 1050
```

**Спосіб 4 — об'єкт-параметр з іменами** (не бренд, але знижує ризик переплутати порядок):

```ts
function transfer(p: { from: string; to: string; amountCents: number }) {}
transfer({ from: "a1", to: "a2", amountCents: 1050 });
```

## 10. Типові помилки

| Помилка | Чому так | Як правильно |
|---|---|---|
| `type UserId = string` як «захист» | псевдонім не створює нового типу | бренд |
| `as UserId` розкидано по коду | бренд перестає щось гарантувати | один розумний конструктор |
| Забути, що арифметика повертає `number` | оператори не знають брендів | брендувати результат |
| Однакові мітки в різних брендах | типи стають сумісними | унікальні мітки або `unique symbol` |
| Чекати перевірки в рантаймі | бренд стирається | валідація в конструкторі |
| Серіалізувати клас-обгортку в JSON | вийде `{ value: ... }` | бренд на примітиві або `toJSON` |

## 11. Шпаргалка

- `type Brand<T, B> = T & { readonly __brand: B }` або з `declare const brand: unique symbol`.
- Бренд — підтип базового типу: використовується як `string`/`number`, але не навпаки.
- Створення — лише через розумний конструктор з перевіркою (`as` в одному місці).
- Сигнатури конструктора: `T | null`, `throw`, `x is T`, `asserts x is T`.
- Застосування: ідентифікатори, одиниці виміру, валюти, «перевірені» дані (`Sanitized`, `NonEmpty`).
- Рантайм-номінальність — клас з `#private`.

---

## Задачі для закріплення

### Рівень 1. Псевдоніми проти брендів

**1.** Що скаже компілятор?

```ts
type UserId = string;
type PostId = string;
const u: UserId = "1";
const p: PostId = u;
```

**2.** Що скаже компілятор?

```ts
type Brand<T, N extends string> = T & { readonly __brand: N };
type UserId = Brand<string, "UserId">;
const u: UserId = "1";
```

**3.** Що скаже компілятор?

```ts
type Brand<T, N extends string> = T & { readonly __brand: N };
type UserId = Brand<string, "UserId">;
const u = "1" as UserId;
const s: string = u;
```

**4.** Що скаже компілятор?

```ts
type Brand<T, N extends string> = T & { readonly __brand: N };
type UserId = Brand<string, "UserId">;
type PostId = Brand<string, "PostId">;
const u = "1" as UserId;
const p: PostId = u;
```

**5.** Що скаже компілятор?

```ts
type Brand<T, N extends string> = T & { readonly __brand: N };
type A = Brand<string, "X">;
type C = Brand<string, "X">;
const a = "1" as A;
const c: C = a;
```

**6.** Який тип має `n`?

```ts
type Brand<T, N extends string> = T & { readonly __brand: N };
type UserId = Brand<string, "UserId">;
const u = "abc" as UserId;
const n = u.toUpperCase();
```

**7.** Який тип має `s`?

```ts
type Brand<T, N extends string> = T & { readonly __brand: N };
type Cents = Brand<number, "Cents">;
const a = 100 as Cents;
const s = a + a;
```

**8.** Що виведе програма?

```ts
type Brand<T, N extends string> = T & { readonly __brand: N };
type UserId = Brand<string, "UserId">;
const u = "abc" as UserId;
console.log(typeof u, u, (u as any).__brand);
```

**9.** Що скаже компілятор?

```ts
type Brand<T, N extends string> = T & { readonly __brand: N };
type Cents = Brand<number, "Cents">;
const x = 5 as Cents;
const y: Cents = x * 2;
```

**10.** Чому `type UserId = string` не захищає від переплутування з `OrderId`?

### Рівень 2. Розумні конструктори

**11.** Який тип має `e`?

```ts
type Brand<T, N extends string> = T & { readonly __brand: N };
type Email = Brand<string, "Email">;
function parse(s: string): Email | null {
  return s.includes("@") ? (s as Email) : null;
}
const e = parse("a@b");
```

**12.** Який тип має `v` у гілці `if`?

```ts
type Brand<T, N extends string> = T & { readonly __brand: N };
type Email = Brand<string, "Email">;
function isEmail(s: string): s is Email {
  return s.includes("@");
}
function f(s: string) {
  if (isEmail(s)) {
    const v = s;
  }
}
```

**13.** Який тип має `v` після виклику?

```ts
type Brand<T, N extends string> = T & { readonly __brand: N };
type Email = Brand<string, "Email">;
function assertEmail(s: string): asserts s is Email {
  if (!s.includes("@")) throw new Error();
}
function f(s: string) {
  assertEmail(s);
  const v = s;
}
```

**14.** Що виведе програма?

```ts
type Brand<T, N extends string> = T & { readonly __brand: N };
type Port = Brand<number, "Port">;
function port(n: number): Port {
  if (!Number.isInteger(n) || n < 1 || n > 65535) throw new RangeError("bad port " + n);
  return n as Port;
}
console.log(port(8080));
try {
  port(70000);
} catch (e) {
  console.log((e as Error).message);
}
```

**15.** Що скаже компілятор?

```ts
type Brand<T, N extends string> = T & { readonly __brand: N };
type Port = Brand<number, "Port">;
function listen(p: Port) {}
listen(8080);
```

**16.** Який тип має `t`?

```ts
type Brand<T, N extends string> = T & { readonly __brand: N };
type NonEmpty<T> = Brand<T[], "NonEmpty">;
function ne<T>(xs: T[]): NonEmpty<T> | undefined {
  return xs.length ? (xs as NonEmpty<T>) : undefined;
}
const t = ne(["a"]);
```

**17.** Що виведе програма?

```ts
type Brand<T, N extends string> = T & { readonly __brand: N };
type Sanitized = Brand<string, "Sanitized">;
const sanitize = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;") as Sanitized;
console.log(sanitize("<a & b>"));
```

**18.** Що скаже компілятор?

```ts
type Brand<T, N extends string> = T & { readonly __brand: N };
type Sanitized = Brand<string, "Sanitized">;
function render(h: Sanitized) {}
render("<b>");
```

**19.** Що скаже компілятор?

```ts
type Brand<T, N extends string> = T & { readonly __brand: N };
type Sanitized = Brand<string, "Sanitized">;
function render(h: Sanitized) {}
const s = "<b>" as Sanitized;
render(s.toUpperCase());
```

**20.** Чому розумний конструктор — єдине місце, де варто писати `as Brand`?

### Рівень 3. unique symbol і класи

**21.** Що скаже компілятор?

```ts
declare const brand: unique symbol;
type Brand<T, N> = T & { readonly [brand]: N };
type A = Brand<string, "A">;
const a: A = "x";
```

**22.** Що скаже компілятор?

```ts
declare const b1: unique symbol;
declare const b2: unique symbol;
type A = string & { [b1]: true };
type C = string & { [b2]: true };
const a = "x" as A;
const c: C = a;
```

**23.** Що скаже компілятор?

```ts
const s1: unique symbol = Symbol();
const s2: typeof s1 = Symbol();
```

**24.** Що скаже компілятор?

```ts
class UserId {
  constructor(readonly value: string) {}
}
class PostId {
  constructor(readonly value: string) {}
}
const p: PostId = new UserId("1");
```

**25.** Що скаже компілятор?

```ts
class UserId {
  #b!: void;
  constructor(readonly value: string) {}
}
class PostId {
  #b!: void;
  constructor(readonly value: string) {}
}
const p: PostId = new UserId("1");
```

**26.** Що виведе програма?

```ts
class UserId {
  #b!: void;
  constructor(readonly value: string) {}
}
console.log(JSON.stringify({ id: new UserId("7") }));
```

**27.** Що виведе програма?

```ts
type Brand<T, N extends string> = T & { readonly __brand: N };
type UserId = Brand<string, "UserId">;
console.log(JSON.stringify({ id: "7" as UserId }));
```

**28.** Що скаже компілятор?

```ts
enum UserIdTag { _ = "" }
type UserId = string & UserIdTag;
const u: UserId = "1";
```

**29.** Який тип має `X`?

```ts
type UserId = `user_${string}`;
type PostId = `post_${string}`;
type X = UserId extends PostId ? "same" : "different";
```

**30.** Чим класи з `#private` полем відрізняються від брендів на примітиві?

### Рівень 4. Одиниці виміру і операції

**31.** Що скаже компілятор?

```ts
type Brand<T, N extends string> = T & { readonly __brand: N };
type M = Brand<number, "M">;
type F = Brand<number, "F">;
function run(x: M) {}
run(10 as F);
```

**32.** Який тип має `r`?

```ts
type Brand<T, N extends string> = T & { readonly __brand: N };
type M = Brand<number, "M">;
const a = 5 as M;
const r = Math.max(a, 3);
```

**33.** Напишіть функцію `addM(a: M, b: M): M`, що зберігає бренд метрів.

**34.** Що виведе програма?

```ts
type Brand<T, N extends string> = T & { readonly __brand: N };
type Feet = Brand<number, "Feet">;
type Meters = Brand<number, "Meters">;
const toMeters = (f: Feet) => (f * 0.3048) as Meters;
console.log(toMeters(1000 as Feet).toFixed(1));
```

**35.** Що скаже компілятор?

```ts
type Brand<T, N extends string> = T & { readonly __brand: N };
type Cents = Brand<number, "Cents">;
type Dollars = Brand<number, "Dollars">;
const total: Cents = (5 as Dollars) * 100;
```

**36.** Який тип має `x`?

```ts
type Brand<T, N extends string> = T & { readonly __brand: N };
type Id = Brand<string, "Id">;
const ids = ["a", "b"] as Id[];
const x = ids.map((i) => i.length);
```

**37.** Що скаже компілятор?

```ts
type Brand<T, N extends string> = T & { readonly __brand: N };
type Id = Brand<string, "Id">;
const m = new Map<Id, number>();
m.set("a", 1);
```

**38.** Який тип має `k`?

```ts
type Brand<T, N extends string> = T & { readonly __brand: N };
type Id = Brand<string, "Id">;
const rec = {} as Record<Id, number>;
const k = Object.keys(rec);
```

**39.** Який тип має `X`?

```ts
type Brand<T, N extends string> = T & { readonly __brand: N };
type Id = Brand<string, "Id">;
type X = Id extends string ? "yes" : "no";
```

**40.** Що відбувається з брендом після арифметичної операції і чому?

### Рівень 5. Практика

**41.** Опишіть помічник `Brand<T, B>` через `unique symbol`.

**42.** Створіть бренд `Uuid` і предикат `isUuid(s: string): s is Uuid` з перевіркою формату 8-4-4-4-12 шістнадцяткових символів.

**43.** Створіть бренд `Percent` (число від 0 до 100) з конструктором, що кидає `RangeError`.

**44.** Напишіть `brandOf<B extends string>()` — фабрику, що повертає функцію-конструктор бренду для рядків.

**45.** Опишіть `NonEmptyString` і функцію `nonEmpty(s)`, що повертає бренд або `undefined`.

**46.** Опишіть `transfer(from, to, amount)` з брендами `AccountId` і `Cents`, щоб виклик з переставленими аргументами `(amount, from, to)` не компілювався.

**47.** Який тип має `X`?

```ts
type Brand<T, N extends string> = T & { readonly __brand: N };
type Email = Brand<string, "Email">;
type X = Email extends `${string}@${string}` ? "checked" : "unchecked";
```

**48.** Назвіть три ситуації, де бренди особливо корисні.

**49.** Чому бренд — підтип базового типу, а не навпаки?

**50.** Чи можна перевірити бренд у рантаймі?

### Відповіді

1. Компілюється без помилок
2. Помилка `TS2322: Type 'string' is not assignable to type 'UserId'.`
3. Компілюється без помилок
4. Помилка `TS2322: Type 'UserId' is not assignable to type 'PostId'.`
5. Компілюється без помилок
6. `string`
7. `number`
8. `string abc undefined`
9. Помилка `TS2322: Type 'number' is not assignable to type 'Cents'.`
10. Псевдонім лише дає нове ім’я тому самому типу `string`; структурно `UserId` і `OrderId` — один тип
11. `Email | null`
12. `string & { readonly __brand: "Email"; }`
13. `string & { readonly __brand: "Email"; }`
14. Вивід:

    ```text
    8080
    bad port 70000
    ```
15. Помилка `TS2345: Argument of type 'number' is not assignable to parameter of type 'Port'.`
16. `NonEmpty<string> | undefined`
17. `&lt;a &amp; b>`
18. Помилка `TS2345: Argument of type 'string' is not assignable to parameter of type 'Sanitized'.`
19. Помилка `TS2345: Argument of type 'string' is not assignable to parameter of type 'Sanitized'.`
20. Бренд гарантує, що значення пройшло перевірку; якщо `as` розкидані по коду, гарантія зникає, бо будь-яке місце може «збрехати» без перевірки
21. Помилка `TS2322: Type 'string' is not assignable to type 'A'.`
22. Помилка `TS2322: Type 'A' is not assignable to type 'C'.`
23. Помилка `TS2322: Type 'typeof s2' is not assignable to type 'typeof s1'.`
24. Компілюється без помилок
25. Помилка `TS2322: Type 'UserId' is not assignable to type 'PostId'.`
26. `{"id":{"value":"7"}}`
27. `{"id":"7"}`
28. Помилка `TS2322: Type '"1"' is not assignable to type 'UserIdTag'.`
29. `"different"`
30. Класи номінальні навіть у рантаймі (можна `instanceof`), але значення — об’єкт з алокацією і `.value`, а JSON-серіалізація дає `{ value: ... }`; бренд не має рантайм-коду і лишається примітивом
31. Помилка `TS2345: Argument of type 'F' is not assignable to parameter of type 'M'.`
32. `number`
33. Один із розв’язків:

    ```ts
    type Brand<T, N extends string> = T & { readonly __brand: N };
    type M = Brand<number, "M">;
    function addM(a: M, b: M): M {
      return (a + b) as M;
    }
    ```
34. `304.8`
35. Помилка `TS2322: Type 'number' is not assignable to type 'Cents'.`
36. `number[]`
37. Помилка `TS2345: Argument of type 'string' is not assignable to parameter of type 'Id'.`
38. `string[]`
39. `"yes"`
40. Він зникає: оператори на кшталт `+` і `*` мають результат типу `number`, бо нічого не знають про мітку; результат треба явно брендувати знову через конструктор
41. Один із розв’язків:

    ```ts
    declare const brand: unique symbol;
    type Brand<T, B> = T & { readonly [brand]: B };
    ```
42. Один із розв’язків:

    ```ts
    type Brand<T, N extends string> = T & { readonly __brand: N };
    type Uuid = Brand<string, "Uuid">;
    function isUuid(s: string): s is Uuid {
      return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
    }
    ```
43. Один із розв’язків:

    ```ts
    type Brand<T, N extends string> = T & { readonly __brand: N };
    type Percent = Brand<number, "Percent">;
    function percent(n: number): Percent {
      if (n < 0 || n > 100) throw new RangeError("percent out of range");
      return n as Percent;
    }
    ```
44. Один із розв’язків:

    ```ts
    type Brand<T, N extends string> = T & { readonly __brand: N };
    function brandOf<N extends string>() {
      return (s: string) => s as Brand<string, N>;
    }
    const userId = brandOf<"UserId">();
    ```
45. Один із розв’язків:

    ```ts
    type Brand<T, N extends string> = T & { readonly __brand: N };
    type NonEmptyString = Brand<string, "NonEmptyString">;
    function nonEmpty(s: string): NonEmptyString | undefined {
      return s.length > 0 ? (s as NonEmptyString) : undefined;
    }
    ```
46. Один із розв’язків:

    ```ts
    type Brand<T, N extends string> = T & { readonly __brand: N };
    type AccountId = Brand<string, "AccountId">;
    type Cents = Brand<number, "Cents">;
    function transfer(from: AccountId, to: AccountId, amount: Cents) {}
    ```
47. `"unchecked"`. Бренд нічого не знає про форму рядка: `string & { __brand }` не звужує вміст до шаблону з `@`
48. Ідентифікатори різних сутностей (UserId, OrderId); одиниці виміру та валюти (Meters, Cents); «перевірені» дані (Email, Sanitized, NonEmpty)
49. Тип `string & { __brand }` — перетин, тобто вужча множина: кожне значення з брендом є рядком, але не кожен рядок має бренд
50. Ні: бренд — фіктивна властивість лише в типах; у рантаймі значення — звичайний примітив, тому перевірку треба робити в конструкторі
