# TypeScript: union та intersection types — об'єднання та перетини типів

Union (`A | B`) і intersection (`A & B`) — два оператори, якими будують нові типи з наявних. У моделі «тип — множина значень» це буквально об'єднання і перетин множин. Звідси випливає майже вся їхня поведінка, зокрема найзаплутаніший момент: у union доступно **менше** властивостей, а в intersection — **більше**.

Пов'язані нотатки: [TypeScript — зміст](TypeScript%20—%20зміст.md), [basic-types.md](basic-types.md), [narrowing-and-type-guards.md](narrowing-and-type-guards.md), [interface-vs-type.md](interface-vs-type.md), [conditional-types.md](conditional-types.md), [enums.md](enums.md).

Під прикладами коду стоїть блок результатів: `ім'я: тип` — тип, який виводить компілятор; `✗ рядок N, TSxxxx` — помилка компілятора в рядку N блоку; `▶` — те, що програма друкує в консоль.

---

## 1. Union — «одне з»

```ts
let id: number | string;
id = 42;
id = "abc";
id = true;
```

```text
✗ рядок 4, TS2322: Type 'boolean' is not assignable to type 'string | number'.
```

Значення типу `number | string` — це будь-яке число **або** будь-який рядок. У термінах множин: `number ∪ string`.

Порядок членів не важливий (`A | B` = `B | A`), повтори зникають (`A | A` = `A`), вкладеність розгортається (`A | (B | C)` = `A | B | C`). Можна писати провідну `|` для гарного форматування багаторядкових union:

```ts
type Status =
  | "idle"
  | "loading"
  | "done";
type Same = "done" | "idle" | "loading" | "idle";
```

```text
Same: "idle" | "loading" | "done"
```

### 1.1. Спрощення union (subtype reduction)

Якщо один член union є підтипом іншого, вужчий «поглинається»:

```ts
type A = "a" | string;
type B = 1 | number | "x";
type C = boolean;
type D = true | false;
type E = string | never;
type F = string | unknown;
type G = string | any;
```

```text
A: string
B: number | "x"
C: boolean
D: boolean
E: string
F: unknown
G: any
```

- `"a" | string` = `string`, бо `{"a"} ⊆ string`.
- `boolean` — це насправді `true | false`.
- `never` (порожня множина) зникає з union, а `unknown` (усе) поглинає все.

### 1.2. Трюк для автодоповнення: `string & {}`

Часто хочеться: «будь-який рядок, але підказуй ці три». `"sm" | "md" | string` схлопнеться до `string`, і редактор втратить підказки. Обхід — `string & {}`: тип той самий (будь-який рядок), але TS не вважає його «звичайним» `string` і не поглинає літерали:

```ts
type Size = "sm" | "md" | "lg" | (string & {});
const a: Size = "md";
const b: Size = "xl";
const c: Size = 5;
```

```text
✗ рядок 4, TS2322: Type '5' is not assignable to type 'Size'.
```

## 2. Що можна робити зі значенням union

Головне правило: **напряму доступні лише операції, які безпечні для кожного члена union**.

```ts
function show(x: number | string) {
  x.toString();
  x.toFixed(2);
  x.toUpperCase();
}
```

```text
✗ рядок 3, TS2339: Property 'toFixed' does not exist on type 'string | number'.
✗ рядок 4, TS2339: Property 'toUpperCase' does not exist on type 'string | number'.
```

Чому так? Компілятор не знає, який саме член union буде в рантаймі. `toString` є і в числа, і в рядка, тому дозволений. `toFixed` є лише в числа — якщо прийде рядок, програма впаде.

### 2.1. Union об'єктних типів: доступні лише спільні властивості

```ts
type Cat = { name: string; meow(): void };
type Fish = { name: string; swim(): void };
function pet(a: Cat | Fish) {
  const n = a.name;
  a.swim();
}
type K = keyof (Cat | Fish);
```

```text
n: string
K: "name"
✗ рядок 5, TS2339: Property 'swim' does not exist on type 'Cat | Fish'.
```

`keyof (Cat | Fish)` — це лише **спільні** ключі. Це перша половина важливої двоїстості:

| | `keyof` дає |
|---|---|
| `keyof (A \| B)` | `keyof A & keyof B` — спільні ключі |
| `keyof (A & B)` | `keyof A \| keyof B` — усі ключі |

Чому так: про значення типу `A | B` ми знаємо менше (воно може бути будь-яким з двох), тому можемо гарантувати менше властивостей. Про значення `A & B` ми знаємо більше (воно є обома одночасно), тому властивостей більше.

### 2.2. Тип властивості в union — теж union

```ts
type A = { value: number; tag: "a" };
type B = { value: string; tag: "b" };
function f(x: A | B) {
  const v = x.value;
  const t = x.tag;
}
type V = (A | B)["value"];
```

```text
v: string | number
t: "a" | "b"
V: string | number
```

Доступ до властивості **розподіляється** по членах union: `(A | B)["value"]` = `A["value"] | B["value"]`.

### 2.3. Як отримати доступ до специфічних властивостей — звуження

Щоб використати те, що є лише в одного члена, треба перевіркою **звузити** (narrow) тип:

```ts
function printId(id: number | string) {
  if (typeof id === "string") {
    console.log(id.toUpperCase());
  } else {
    console.log(id.toFixed(2));
  }
}
printId(42);
printId("abc");
```

```text
▶ 42.00
▶ ABC
```

Усі способи звуження — у [narrowing-and-type-guards.md](narrowing-and-type-guards.md). Найважливіший для об'єктів — **дискримінантний union**:

```ts
type Success = { status: "success"; data: string[] };
type Failure = { status: "error"; message: string };
type Response = Success | Failure;

function handle(r: Response) {
  if (r.status === "success") {
    console.log(r.data.join(", "));
  } else {
    console.log("Error: " + r.message);
  }
}
handle({ status: "success", data: ["a", "b"] });
handle({ status: "error", message: "not found" });
```

```text
▶ a, b
▶ Error: not found
```

Поле `status` має **різні літеральні типи** в кожному члені. Перевірка `r.status === "success"` однозначно вказує, який член перед нами, і TS звужує весь об'єкт.

### 2.4. Union функцій

Викликати union функцій можна, але параметри мусять підходити **кожній** функції — тобто параметр стає перетином:

```ts
type F = ((x: string) => void) | ((x: number) => void);
declare const f: F;
f("a");
type G = ((x: { a: 1 }) => void) | ((x: { b: 2 }) => void);
declare const g: G;
g({ a: 1, b: 2 });
```

```text
✗ рядок 3, TS2345: Argument of type '"a"' is not assignable to parameter of type 'never'.
```

Логіка: ми не знаємо, яка з двох функцій буде, тож аргумент мусить бути прийнятним для обох. Для `string` і `number` такого аргументу не існує (`string & number = never`).

### 2.5. Union масивів

`(A | B)[]` і `A[] | B[]` — різні речі:

```ts
const mixed: (number | string)[] = [1, "two"];
const uniform: number[] | string[] = [1, 2];
const bad: number[] | string[] = [1, "two"];
function f(xs: number[] | string[]) {
  const found = xs.find((x) => x !== 0);
  xs.push(1);
}
```

```text
found: string | number | undefined
✗ рядок 3, TS2322: Type '(string | number)[]' is not assignable to type 'string[] | number[]'.
✗ рядок 6, TS2345: Argument of type '1' is not assignable to parameter of type 'never'.
```

`push` на `number[] | string[]` не дозволений: якщо там масив рядків, число туди класти не можна. Параметр `push` для такого union — `number & string` = `never`. А ось методи, що лише **читають** (`find`, `filter`, `map`, `forEach`), з TS 5.2 працюють, бо для union масивів TS дозволяє їх викликати як для `(number | string)[]`.

## 3. Літеральні union — компактний «enum»

```ts
type Direction = "up" | "down" | "left" | "right";
function move(d: Direction) {
  return d;
}
move("up");
move("north");
type HttpMethod = "GET" | "POST" | "PUT" | "DELETE";
function request(url: string, method: HttpMethod = "GET") {
  return `${method} ${url}`;
}
request("/users", "PATCH");
```

```text
✗ рядок 6, TS2345: Argument of type '"north"' is not assignable to parameter of type 'Direction'.
✗ рядок 11, TS2345: Argument of type '"PATCH"' is not assignable to parameter of type 'HttpMethod | undefined'.
```

Переваги літеральних union над `enum` — нуль рантайм-коду, звичайні рядки в JSON, автодоповнення. Детальне порівняння — [enums.md](enums.md) і [const-assertions.md](const-assertions.md).

Перебір усіх варіантів з перевіркою вичерпності — через `never` ([basic-types.md](basic-types.md), §9.1).

## 4. Intersection — «усе одночасно»

```ts
type Named = { name: string };
type Aged = { age: number };
type Person = Named & Aged;
const p: Person = { name: "Iryna", age: 30 };
const q: Person = { name: "Iryna" };
type K = keyof Person;
```

```text
K: "name" | "age"
✗ рядок 5, TS2322: Type '{ name: string; }' is not assignable to type 'Person'.
```

Значення типу `Named & Aged` мусить бути **і** `Named`, **і** `Aged`. У множинах — перетин: об'єкти, у яких є і `name`, і `age`. Тому всі властивості обох доступні одразу.

### 4.1. Найчастіше застосування — композиція

```ts
type Identifiable = { id: number };
type Timestamped = { createdAt: Date };
type Entity = Identifiable & Timestamped;
type User = Entity & { email: string };
type Product = Entity & { price: number };
const u: User = { id: 1, createdAt: new Date(), email: "a@b.c" };
type UserKeys = keyof User;
```

```text
UserKeys: "createdAt" | "email" | "id"
```

Те саме можна зробити через `interface ... extends` — різниця в поведінці при конфліктах ([interface-vs-type.md](interface-vs-type.md), а також §5 нижче).

### 4.2. Intersection примітивів

```ts
type X = string & number;
type Y = "a" & string;
type Z = "a" & "b";
```

```text
X: never
Y: "a"
Z: never
```

- `string & number` — немає значення, яке було б і рядком, і числом → `never`.
- `"a" & string` = `"a"` (перетин з надмножиною дає підмножину).
- `"a" & "b"` = `never`.

### 4.3. Intersection функцій — перевантаження

Перетин двох функціональних типів — це функція, яку можна викликати **обома** способами. Для TS це те саме, що перевантаження (сигнатури перебираються в порядку запису):

```ts
type F = ((x: string) => string) & ((x: number) => number);
declare const f: F;
const a = f("s");
const b = f(1);
```

```text
a: string
b: number
```

## 5. Конфлікти властивостей в intersection

Що буде, якщо обидва типи мають властивість з однаковим іменем?

```ts
type A = { id: number; name: string };
type B = { id: string; age: number };
type AB = A & B;
type Id = AB["id"];
const x: AB = { id: 1, name: "a", age: 2 };
```

```text
Id: never
✗ рядок 5, TS2322: Type 'number' is not assignable to type 'never'.
```

Тип властивості — перетин типів: `number & string` = `never`. Сам тип `AB` існує, але створити його значення неможливо: у `id` нічого не покладеш.

Особливий випадок — **конфлікт дискримінантів**. Якщо конфліктують властивості з літеральними типами (як мітки в дискримінантних union), TS зводить до `never` **увесь** об'єкт:

```ts
type Circle = { kind: "circle"; r: number };
type Square = { kind: "square"; side: number };
type Both = Circle & Square;
```

```text
Both: never
```

Порівняй з `interface`: `interface C extends A, B {}` при такому конфлікті дає **помилку** в місці оголошення, а не мовчазний `never`. Тому для композиції об'єктів, де можливі конфлікти, `extends` безпечніший.

```ts
interface A { id: number }
interface B { id: string }
interface C extends A, B {}
```

```text
✗ рядок 3, TS2320: Interface 'C' cannot simultaneously extend types 'A' and 'B'.
```

## 6. Розподільність: `&` над `|`

Як у звичайній алгебрі множення розподіляється над додаванням, так і перетин — над об'єднанням:

`(A | B) & C` = `(A & C) | (B & C)`

```ts
type R = ("a" | "b" | 1) & string;
type S = ("a" | "b") & ("b" | "c");
type Shape = ({ kind: "circle" } | { kind: "square" }) & { color: string };
type Expanded = ({ kind: "circle" } & { color: string }) | ({ kind: "square" } & { color: string });
type Equal<X, Y> = (<T>() => T extends X ? 1 : 2) extends (<T>() => T extends Y ? 1 : 2) ? true : false;
type Same = Equal<Shape, Expanded>;
```

```text
R: "a" | "b"
S: "b"
Same: true
```

Для об'єктних типів редактор показує `Shape` так, як його написали, але для компілятора це той самий тип, що й розкритий варіант. Помічник `Equal` перевіряє, чи два типи ідентичні (як він працює — [conditional-types.md](conditional-types.md)).

Це пояснює, чому `(("a" | 1) & string)` = `"a"`: TS розкриває дужки, отримує `("a" & string) | (1 & string)` = `"a" | never` = `"a"`. Таке «фільтрування union перетином» — корисний прийом.

## 7. Функція з властивостями через `&`

```ts
type Callable = (msg: string) => void;
type HasLog = { log: (msg: string) => void };
type Logger = Callable & HasLog;

function makeLogger(): Logger {
  return Object.assign((msg: string) => console.log(msg), {
    log: (msg: string) => console.log("[LOG] " + msg),
  });
}
const logger = makeLogger();
logger("plain");
logger.log("method");
```

```text
▶ plain
▶ [LOG] method
```

`Object.assign(target, source)` повертає тип `T & U`, тому TS перевіряє, що `log` справді додано. Варіант з `as Logger` компілюється, навіть якщо `log` забули, і падає в рантаймі:

```ts
type Logger = ((msg: string) => void) & { log: (msg: string) => void };
function makeBroken(): Logger {
  return ((msg: string) => console.log(msg)) as Logger;
}
try {
  makeBroken().log("x");
} catch (e) {
  console.log((e as Error).message);
}
```

```text
▶ makeBroken(...).log is not a function
```

## 8. Кілька способів зрозуміти

| Модель | Union `A \| B` | Intersection `A & B` |
|---|---|---|
| **Множини** | `A ∪ B` — більше значень | `A ∩ B` — менше значень |
| **Знання про значення** | знаємо менше → менше доступних властивостей | знаємо більше → усі властивості |
| **Вимоги** | достатньо виконати вимоги одного з типів | треба виконати вимоги обох |
| **Логіка** | «або» | «і» |
| **Алгебра** | додавання; `never` — нуль | множення; `unknown` — одиниця, `never` — нуль, що «обнуляє» |

Остання строчка корисна: `A | never = A` (як `a + 0`), `A & unknown = A` (як `a · 1`), `A & never = never` (як `a · 0`), а `&` розподіляється над `|`.

```ts
type T1 = string | never;
type T2 = string & unknown;
type T3 = string & never;
type T4 = string | unknown;
```

```text
T1: string
T2: string
T3: never
T4: unknown
```

### Ключовий приклад: чому в `A | B` менше властивостей, ніж у кожному з них

```ts
type Admin = { name: string; permissions: string[] };
type Guest = { name: string; expires: Date };
function greet(u: Admin | Guest) {
  u.permissions;
}
```

```text
✗ рядок 4, TS2339: Property 'permissions' does not exist on type 'Admin | Guest'.
```

**Спосіб 1 — множини.** `Admin | Guest` містить і адмінів, і гостей. Властивість `permissions` є не в усіх елементів множини, тому звертатися до неї небезпечно.

**Спосіб 2 — keyof.** `keyof (Admin | Guest)` = `keyof Admin & keyof Guest` = `"name"`. Лише ці ключі гарантовано існують.

**Спосіб 3 — звуження через `in`.** Перевірка наявності властивості звужує union до тих членів, у яких вона є:

```ts
type Admin = { name: string; permissions: string[] };
type Guest = { name: string; expires: Date };
function greet(u: Admin | Guest) {
  if ("permissions" in u) {
    const p = u.permissions;
  } else {
    const e = u.expires;
  }
}
```

```text
p: string[]
e: Date
```

**Спосіб 4 — дискримінант.** Додати поле-мітку і перевіряти його — найнадійніше:

```ts
type Admin = { role: "admin"; name: string; permissions: string[] };
type Guest = { role: "guest"; name: string; expires: Date };
function greet(u: Admin | Guest) {
  if (u.role === "admin") {
    const p = u.permissions;
  }
}
```

```text
p: string[]
```

## 9. Типові помилки

| Помилка | Чому так | Як правильно |
|---|---|---|
| Очікувати, що в `A \| B` доступні всі поля обох | доступні лише спільні | звузити (`typeof`, `in`, дискримінант) |
| Думати, що `A & B` для об'єктів — «спільні поля» | це навпаки: усі поля обох | union — спільні, intersection — усі |
| `number \| string[]` замість `(number \| string)[]` | `[]` зв'язується сильніше за `\|` | дужки |
| `push` на `number[] \| string[]` | параметр стає `never` | `(number \| string)[]` або звуження |
| Конфлікт полів через `&` проходить непоміченим | поле стає `never` мовчки | `interface extends` дає помилку одразу |
| `"sm" \| "md" \| string` для підказок | union схлопується до `string` | `(string & {})` |
| `as` замість `Object.assign` для функції з властивостями | `as` вимикає перевірку | `Object.assign` |
| Виклик union функцій з аргументом одного з типів | аргумент мусить підходити всім | звузити функцію або змінити тип на перевантаження (`&`) |

## 10. Шпаргалка

- `A | B` — одне з; доступні лише спільні члени; `keyof (A | B)` = спільні ключі.
- `A & B` — обидва одночасно; доступні всі члени; `keyof (A & B)` = усі ключі.
- `(A | B)["k"]` = `A["k"] | B["k"]`.
- `never` зникає з `|`; `unknown` зникає з `&`; `A & never = never`; `A | unknown = unknown`.
- `(A | B) & C = (A & C) | (B & C)` — фільтрування union.
- Підтип поглинається: `"a" | string = string`; `boolean = true | false`.
- Конфлікт властивостей у `&` → `never` у властивості; конфлікт літеральних міток → `never` для всього типу.
- `&` функцій = перевантаження; `|` функцій — аргумент мусить підходити всім.
- `string & {}` — «будь-який рядок» без поглинання літералів.

---

## Задачі для закріплення

### Рівень 1. Union

**1.** Що скаже компілятор?

```ts
let v: number | boolean = 1;
v = "x";
```

**2.** Як TS спростить цей тип?

```ts
type A = "x" | "y" | string;
```

**3.** Як TS спростить цей тип?

```ts
type A = 0 | 1 | number | never;
```

**4.** Як TS спростить цей тип?

```ts
type A = true | false | null;
```

**5.** Що скаже компілятор?

```ts
function f(x: number | string) {
  return x.length;
}
```

**6.** Що скаже компілятор?

```ts
function f(x: number | string) {
  return x.valueOf();
}
```

**7.** Який тип має `K`?

```ts
type A = { a: 1; c: 3 };
type B = { b: 2; c: 4 };
type K = keyof (A | B);
```

**8.** Який тип має `C`?

```ts
type A = { a: 1; c: 3 };
type B = { b: 2; c: 4 };
type C = (A | B)["c"];
```

**9.** Що скаже компілятор?

```ts
type Dir = "up" | "down";
const d: Dir = "Up";
```

**10.** Що виведе програма?

```ts
function f(x: number | string) {
  return typeof x === "number" ? x * 2 : x.repeat(2);
}
console.log(f(3), f("ab"));
```

### Рівень 2. Intersection

**11.** Який тип має `K`?

```ts
type A = { a: 1; c: 3 };
type B = { b: 2; c: 3 };
type K = keyof (A & B);
```

**12.** Що скаже компілятор?

```ts
type A = { a: number };
type B = { b: string };
const x: A & B = { a: 1 };
```

**13.** Що дає перетин?

```ts
type X = "a" & string;
```

**14.** Що дає перетин?

```ts
type X = number & 5;
```

**15.** Що дає перетин?

```ts
type X = "a" & "b";
```

**16.** Який тип має властивість `id`?

```ts
type A = { id: number };
type B = { id: 1 | 2 | "x" };
type Id = (A & B)["id"];
```

**17.** Який тип має `X`?

```ts
type A = { kind: "a"; v: number };
type B = { kind: "b"; v: number };
type X = A & B;
```

**18.** Що скаже компілятор?

```ts
interface A { v: number }
interface B { v: string }
interface C extends A, B {}
```

**19.** Які типи мають `a` і `b`?

```ts
type F = ((x: string) => 1) & ((x: number) => 2);
declare const f: F;
const a = f("s");
const b = f(0);
```

**20.** Чому в `A | B` доступно менше властивостей, ніж у `A & B`?

### Рівень 3. Алгебра типів

**21.** Розкрийте дужки: який тип вийде?

```ts
type X = ("a" | 1 | true) & string;
```

**22.** Розкрийте дужки: який тип вийде?

```ts
type X = ("a" | "b" | "c") & ("b" | "c" | "d");
```

**23.** Що вийде?

```ts
type X = number & unknown;
```

**24.** Що вийде?

```ts
type X = number | unknown;
```

**25.** Що вийде?

```ts
type X = { a: 1 } & never;
```

**26.** Що вийде?

```ts
type X = ({ k: "a" } | { k: "b" }) & { n: number };
type N = X["n"];
```

**27.** Що скаже компілятор?

```ts
type F = ((x: string) => void) | ((x: number) => void);
declare const f: F;
f(1);
```

**28.** Що скаже компілятор?

```ts
type F = ((x: { a: number }) => void) | ((x: { b: number }) => void);
declare const f: F;
f({ a: 1, b: 2 });
```

**29.** Що скаже компілятор?

```ts
function f(xs: string[] | number[]) {
  xs.push("a");
}
```

**30.** Який тип має `r`?

```ts
function f(xs: string[] | number[]) {
  const r = xs.filter((x) => Boolean(x));
  return r;
}
```

### Рівень 4. Дискримінанти і звуження

**31.** Який тип має `r` всередині `if`?

```ts
type A = { t: "a"; x: number };
type B = { t: "b"; y: string };
function f(v: A | B) {
  if (v.t === "b") {
    const r = v;
  }
}
```

**32.** Що скаже компілятор?

```ts
type A = { t: "a"; x: number };
type B = { t: "b"; y: string };
function f(v: A | B) {
  return v.x;
}
```

**33.** Який тип має `r`?

```ts
type A = { x: number };
type B = { y: string };
function f(v: A | B) {
  if ("x" in v) {
    const r = v;
  }
}
```

**34.** Що скаже компілятор?

```ts
type A = { t: "a"; x: number };
type B = { t: "b"; y: string };
const v: A | B = { t: "a", x: 1, y: "s" };
```

**35.** Що виведе програма?

```ts
type Ev = { type: "click"; x: number } | { type: "key"; code: string };
function describe(e: Ev) {
  switch (e.type) {
    case "click":
      return "click@" + e.x;
    case "key":
      return "key:" + e.code;
  }
}
console.log(describe({ type: "key", code: "Enter" }), describe({ type: "click", x: 5 }));
```

**36.** Що скаже компілятор?

```ts
type Ev = { type: "a" } | { type: "b" } | { type: "c" };
function f(e: Ev): number {
  switch (e.type) {
    case "a":
      return 1;
    case "b":
      return 2;
  }
}
```

**37.** Що скаже компілятор?

```ts
type Size = "s" | "m" | (string & {});
const a: Size = "xxl";
const b: Size = 1;
```

**38.** Який тип має `S`?

```ts
type S = "s" | "m" | (string & {});
```

**39.** Що виведе програма?

```ts
type L = ((m: string) => void) & { level: number };
const log: L = Object.assign((m: string) => console.log(m.toUpperCase()), { level: 2 });
log("hi");
console.log(log.level);
```

**40.** Що не так з `const f = ((m: string) => {}) as Fn & { log(): void }`?

### Рівень 5. Практика

**41.** Опишіть тип `Result<T>`: або `{ ok: true; value: T }`, або `{ ok: false; error: string }`, і функцію `unwrap`, що повертає `value` або кидає помилку.

**42.** Опишіть тип `WithId<T>`, який додає до будь-якого об’єктного типу `T` поле `id: string`.

**43.** Напишіть функцію `area(s: Shape)` для `Shape` = коло `{ kind: "circle"; r: number }` або прямокутник `{ kind: "rect"; w: number; h: number }`, з перевіркою вичерпності.

**44.** Опишіть тип `Color` — `"red" | "green" | "blue"` з автодоповненням, але який приймає будь-який інший рядок.

**45.** Опишіть тип `Common<A, B>` — ключі, що є і в `A`, і в `B`, без використання `Extract`.

**46.** Опишіть тип `AllKeys<A, B>` — ключі, що є хоча б в одному з типів.

**47.** Опишіть тип `OnlyStrings<U>`, який залишає з union лише рядкові члени, використавши лише `&`.

**48.** Чому `keyof (A | B)` = `keyof A & keyof B`?

**49.** Яким оператором краще комбінувати об’єктні типи, якщо можливі конфлікти імен полів, і чому?

**50.** Що станеться з типом `{ kind: "a" } & { kind: "b" }` і чому саме так?

### Відповіді

1. Помилка `TS2322: Type '"x"' is not assignable to type 'number | boolean'.`
2. `string`
3. `number`
4. `boolean | null`
5. Помилка `TS2339: Property 'length' does not exist on type 'string | number'.`
6. Компілюється без помилок
7. `"c"`
8. `3 | 4`
9. Помилка `TS2820: Type '"Up"' is not assignable to type 'Dir'. Did you mean '"up"'?`
10. `6 abab`
11. `"a" | "c" | "b"`
12. Помилка `TS2322: Type '{ a: number; }' is not assignable to type 'A & B'.`
13. `"a"`
14. `5`
15. `never`
16. `1 | 2`
17. `never`
18. Помилка `TS2320: Interface 'C' cannot simultaneously extend types 'A' and 'B'.`
19. a: `1`; b: `2`
20. Про значення `A | B` відомо лише, що воно одне з двох, тому гарантовані лише спільні властивості; значення `A & B` є обома одночасно, тому має всі властивості обох
21. `"a"`
22. `"c" | "b"`
23. `number`
24. `unknown`
25. `never`
26. `number`
27. Помилка `TS2345: Argument of type '1' is not assignable to parameter of type 'never'.`
28. Компілюється без помилок
29. Помилка `TS2345: Argument of type '"a"' is not assignable to parameter of type 'never'.`
30. `(string | number)[]`
31. `{ t: "b"; y: string; }`
32. Помилка `TS2339: Property 'x' does not exist on type 'A | B'.`
33. `{ x: number; }`
34. Помилка `TS2353: Object literal may only specify known properties, and 'y' does not exist in type 'A'.`
35. `key:Enter click@5`
36. Помилка `TS2366: Function lacks ending return statement and return type does not include 'undefined'.`
37. Помилка `TS2322: Type '1' is not assignable to type 'Size'.`
38. `"s" | (string & {}) | "m"`
39. Вивід:

    ```text
    HI
    2
    ```
40. `as` не перевіряє, що властивість `log` справді існує, тому код компілюється, але `f.log()` впаде в рантаймі; `Object.assign` дав би перевірку
41. Один із розв’язків:

    ```ts
    type Result<T> = { ok: true; value: T } | { ok: false; error: string };
    function unwrap<T>(r: Result<T>): T {
      if (r.ok) return r.value;
      throw new Error(r.error);
    }
    ```
42. Один із розв’язків:

    ```ts
    type WithId<T> = T & { id: string };
    ```
43. Один із розв’язків:

    ```ts
    type Shape = { kind: "circle"; r: number } | { kind: "rect"; w: number; h: number };
    function area(s: Shape): number {
      switch (s.kind) {
        case "circle":
          return Math.PI * s.r ** 2;
        case "rect":
          return s.w * s.h;
        default: {
          const never: never = s;
          return never;
        }
      }
    }
    ```
44. Один із розв’язків:

    ```ts
    type Color = "red" | "green" | "blue" | (string & {});
    ```
45. Один із розв’язків:

    ```ts
    type Common<A, B> = keyof A & keyof B;
    ```
46. Один із розв’язків:

    ```ts
    type AllKeys<A, B> = keyof A | keyof B;
    ```
47. Один із розв’язків:

    ```ts
    type OnlyStrings<U> = U & string;
    ```
48. Ключ гарантовано є у значення типу `A | B`, лише якщо він є і в `A`, і в `B`; множина таких ключів — перетин множин ключів
49. `interface ... extends`: конфлікт дає помилку в місці оголошення; `&` мовчки робить тип поля `never`
50. Увесь тип зводиться до `never`: дискримінантні літеральні властивості несумісні, тож об’єкта такого типу не існує, і TS спрощує весь перетин
