# TypeScript: narrowing і type guards — звуження типу

**Narrowing** (звуження) — це коли TS у певному місці коду вважає тип змінної вужчим, ніж оголошений, бо бачить перевірку, яка відкидає частину варіантів. Перевірки, що звужують тип, називають **type guards**. Саме звуження перетворює union з «незручного» типу на основний інструмент моделювання даних.

Пов'язані нотатки: [TypeScript — зміст](TypeScript%20—%20зміст.md), [union-and-intersection-types.md](union-and-intersection-types.md), [basic-types.md](basic-types.md), [functions.md](functions.md), [classes.md](classes.md), [type-assertions.md](type-assertions.md).

Під прикладами коду стоїть блок результатів: `ім'я: тип` — тип, який виводить компілятор; `✗ рядок N, TSxxxx` — помилка компілятора в рядку N блоку; `▶` — те, що програма друкує в консоль.

---

## 0. Як це працює: аналіз потоку керування

У кожної змінної є **оголошений тип** (declared type) — той, що в анотації. А в кожній точці програми — **звужений тип** (narrowed type): що там може бути з урахуванням усіх перевірок, `return`, `throw` і присвоєнь вище по коду. Компілятор будує граф потоку керування (control flow graph) і для кожного використання змінної йде назад по цьому графу, збираючи умови.

```ts
function f(x: string | number | null) {
  const a = x;
  if (x === null) return;
  const b = x;
  if (typeof x === "number") {
    const c = x;
    return;
  }
  const d = x;
}
```

```text
a: string | number | null
b: string | number
c: number
d: string
```

Зверни увагу на `d`: після `if (...) return` TS знає, що в цю точку можна прийти лише тоді, коли умова не виконалась. Ранній вихід звужує тип для всього коду нижче.

### 0.1. Звуження присвоєнням

Присвоєння теж звужує: після `x = "a"` TS знає, що в `x` рядок, хоча оголошений тип ширший.

```ts
let v: string | number = 1;
const a = v;
v = "text";
const b = v;
v = 42;
const c = v;
v = true;
```

```text
a: number
b: string
c: number
✗ рядок 7, TS2322: Type 'boolean' is not assignable to type 'string | number'.
```

Присвоїти можна лише в межах оголошеного типу, а звужений тип після присвоєння — це тип присвоєного значення.

## 1. `typeof`

```ts
function show(x: string | number | boolean | (() => void)) {
  if (typeof x === "string") {
    const s = x;
  } else if (typeof x === "function") {
    const f = x;
  } else {
    const rest = x;
  }
}
```

```text
s: string
f: () => void
rest: number | boolean
```

`typeof` розрізняє: `"string"`, `"number"`, `"bigint"`, `"boolean"`, `"symbol"`, `"undefined"`, `"object"`, `"function"`. Пастка: `typeof null === "object"`, тому перевірка на `"object"` **не** відкидає `null`:

```ts
function f(x: string[] | null | number) {
  if (typeof x === "object") {
    const o = x;
  }
}
```

```text
o: string[] | null
```

## 2. Truthiness — `if (value)`

Перевірка на truthy відкидає `null`, `undefined`, а також усі falsy-значення: `0`, `NaN`, `""`, `false`, `0n`.

```ts
function f(name: string | null | undefined) {
  if (name) {
    const n = name;
  } else {
    const m = name;
  }
}
```

```text
n: string
m: string | null | undefined
```

Зверни увагу на гілку `else`: там `string` лишається, бо порожній рядок `""` — falsy. Це головна пастка truthiness: вона відкидає легітимні значення.

```ts
function printCount(count: number | null) {
  if (count) return `Count: ${count}`;
  return "not provided";
}
function printCountSafe(count: number | null) {
  if (count !== null) return `Count: ${count}`;
  return "not provided";
}
console.log(printCount(0), "|", printCountSafe(0));
```

```text
▶ not provided | Count: 0
```

Подвійне заперечення `!!x` і `Boolean(x)` теж звужують.

## 3. Рівність: `===`, `!==`, `==`, `!=`

```ts
function f(a: string | number, b: string | boolean) {
  if (a === b) {
    const x = a;
    const y = b;
  }
}
function g(v: string | null | undefined) {
  if (v != null) {
    const x = v;
  }
  if (v !== null) {
    const y = v;
  }
}
```

```text
x: string
y: string
x: string
y: string | undefined
```

- `a === b` звужує обидва до спільної частини типів (`string`).
- `v != null` (нестрога!) відкидає і `null`, і `undefined` — це ідіоматичний виняток з правила «завжди `===`».
- Порівняння з літералом звужує union літералів: `if (dir === "up")`.

## 4. `instanceof`

```ts
class ApiError extends Error {
  constructor(public status: number) {
    super("api");
  }
}
function handle(e: Error | string) {
  if (e instanceof ApiError) {
    const s = e.status;
  } else if (e instanceof Error) {
    const m = e;
  } else {
    const t = e;
  }
}
```

```text
s: number
m: Error
t: string
```

`instanceof` перевіряє ланцюжок прототипів у рантаймі, тому працює лише з класами (і будь-чим, що має `prototype`). З інтерфейсами і `type` — ні: їх у рантаймі не існує.

```ts
interface Point { x: number }
function f(v: unknown) {
  if (v instanceof Point) {}
}
```

```text
✗ рядок 3, TS2693: 'Point' only refers to a type, but is being used as a value here.
```

## 5. `in`

`"key" in obj` звужує union об'єктних типів до тих членів, де властивість є (або може бути):

```ts
type Fish = { swim(): void };
type Bird = { fly(): void };
type Duck = { swim(): void; fly(): void };
function move(a: Fish | Bird | Duck) {
  if ("swim" in a) {
    const s = a;
  } else {
    const b = a;
  }
}
```

```text
s: Fish | Duck
b: { fly(): void; }
```

З TS 4.9 `in` працює і для об'єктів, про які нічого не відомо: він **додає** властивість до типу.

```ts
function f(v: unknown) {
  if (typeof v === "object" && v !== null && "id" in v) {
    const o = v;
    const id = v.id;
  }
}
```

```text
o: object & Record<"id", unknown>
id: unknown
```

## 6. `Array.isArray` та інші вбудовані guards

```ts
function f(x: string | string[]) {
  if (Array.isArray(x)) {
    const a = x;
  } else {
    const s = x;
  }
}
```

```text
a: string[]
s: string
```

`Array.isArray(x): x is any[]` — це предикат зі стандартної бібліотеки (див. §8). Для `unknown` він дає `any[]`, що варто одразу перевірити далі.

## 7. Дискримінантні union

Найнадійніший спосіб моделювати «одне з кількох станів»: кожен член union має спільну властивість-мітку з **літеральним** типом.

```ts
type State =
  | { status: "idle" }
  | { status: "loading"; startedAt: number }
  | { status: "done"; data: string[] }
  | { status: "error"; error: Error };

function render(s: State): string {
  switch (s.status) {
    case "idle":
      return "—";
    case "loading":
      return `since ${s.startedAt}`;
    case "done":
      return s.data.join(", ");
    case "error":
      return s.error.message;
  }
}
```

Функція не має `return` після `switch`, але TS не скаржиться: він бачить, що всі варіанти оброблено. Якщо додати новий статус, з'явиться помилка «Function lacks ending return statement» — це вбудована перевірка вичерпності.

### 7.1. Дискримінант можна деструктурувати

З TS 4.6 звуження працює і для деструктурованих змінних, якщо вони `const`:

```ts
type Action = { type: "add"; payload: number } | { type: "reset"; payload: null };
function reduce({ type, payload }: Action) {
  if (type === "add") {
    const p = payload;
  }
}
```

```text
p: number
```

### 7.2. Яка властивість підходить на роль дискримінанта

Літеральні типи (`"a"`, `1`, `true`), `null` і `undefined`. Не підходять звичайні `string`/`number` — вони не відрізняють членів.

```ts
type R = { ok: true; value: number } | { ok: false; error: string };
function f(r: R) {
  if (r.ok) {
    const v = r.value;
  } else {
    const e = r.error;
  }
}
```

```text
v: number
e: string
```

## 8. Власні предикати: `value is Type`

Якщо перевірка складна, її виносять у функцію, тип результату якої — **предикат** `параметр is Тип`. Це обіцянка компілятору: «якщо повернуто `true`, параметр має цей тип; якщо `false` — не має».

```ts
type Cat = { kind: "cat"; meow(): string };
type Dog = { kind: "dog"; bark(): string };
function isCat(a: Cat | Dog): a is Cat {
  return a.kind === "cat";
}
function sound(a: Cat | Dog) {
  return isCat(a) ? a.meow() : a.bark();
}
console.log(sound({ kind: "cat", meow: () => "Meow" }), sound({ kind: "dog", bark: () => "Woof" }));
```

```text
▶ Meow Woof
```

Три важливі нюанси:

1. **TS не перевіряє правдивість предиката.** Він вірить на слово, як і `as`. Помилка в тілі предиката — тихий баг.
2. **Предикат звужує і в гілці `else`** — там тип «мінус» звужений.
3. Явний `: boolean` замість предиката **втрачає** звуження.

```ts
function isNum(x: unknown): x is number {
  return typeof x === "string";
}
function use(v: string | number) {
  if (isNum(v)) {
    const n = v;
  } else {
    const s = v;
  }
}
function isNumBool(x: unknown): boolean {
  return typeof x === "number";
}
function use2(v: string | number) {
  if (isNumBool(v)) {
    const n = v;
  }
}
```

```text
n: number
s: string
n: string | number
```

### 8.1. Виведені предикати (TS 5.5)

Якщо функція повертає просту перевірку параметра, TS сам виводить предикат:

```ts
function isDefined<T>(x: T | undefined) {
  return x !== undefined;
}
const xs = [1, undefined, 3].filter(isDefined);
const ys = [1, undefined, 3].filter((x) => x !== undefined);
const zs = [1, 0, undefined].filter((x) => !!x);
```

```text
isDefined: <T>(x: T | undefined) => x is T & ({} | null)
xs: number[]
ys: number[]
zs: (number | undefined)[]
```

Зверни увагу на виведений тип `isDefined`: `x is T & ({} | null)`. Це точне формулювання «`T`, з якого прибрано `undefined`»: `{} | null` — усе, крім `undefined`.

Останній рядок: `!!x` не дає предиката, бо `false` не означає «не number» (0 — теж number). TS виводить предикат лише тоді, коли гілка `false` теж точна.

### 8.2. Предикат методу: `this is`

```ts
class FileNode {
  constructor(public name: string) {}
  isDir(): this is DirNode {
    return this instanceof DirNode;
  }
}
class DirNode extends FileNode {
  children: FileNode[] = [];
}
function walk(n: FileNode) {
  if (n.isDir()) {
    const c = n.children;
  }
}
```

```text
c: FileNode[]
```

## 9. Assertion-функції: `asserts value is Type`

Assertion-функція нічого не повертає, а **кидає** помилку, якщо умова хибна. Після її виклику TS звужує тип для **всього** коду нижче — без `if`.

```ts
function assertIsString(v: unknown): asserts v is string {
  if (typeof v !== "string") throw new TypeError("Expected a string");
}
function process(v: unknown) {
  assertIsString(v);
  return v.toUpperCase();
}
console.log(process("text"));
try {
  process(42);
} catch (e) {
  console.log((e as Error).message);
}
```

```text
▶ TEXT
▶ Expected a string
```

Варіант без типу — `asserts condition`, як `node:assert`:

```ts
function assert(cond: unknown, msg?: string): asserts cond {
  if (!cond) throw new Error(msg);
}
function f(x: string | null) {
  assert(x !== null, "x is null");
  const s = x;
}
```

```text
s: string
```

Обмеження: assertion-функцію треба викликати через ім'я з **явною анотацією типу**. Стрілка, присвоєна в `const` без анотації, не працює як assertion:

```ts
const assertArrow = (v: unknown): asserts v is string => {
  if (typeof v !== "string") throw new Error();
};
function f(v: unknown) {
  assertArrow(v);
}
```

```text
✗ рядок 5, TS2775: Assertions require every name in the call target to be declared with an explicit type annotation.
```

Правильно: `const assertArrow: (v: unknown) => asserts v is string = (v) => {...}`.

## 10. Звуження через змінні-умови і `switch (true)`

З TS 4.4 умову можна зберегти в `const`, і вона все одно звужує:

```ts
function f(x: string | number) {
  const isStr = typeof x === "string";
  if (isStr) {
    const s = x;
  }
}
```

```text
s: string
```

З TS 5.3 працює `switch (true)`:

```ts
function kind(x: string | number | boolean) {
  switch (true) {
    case typeof x === "string":
      return x.toUpperCase();
    case typeof x === "number":
      return x.toFixed(1);
    default:
      const b = x;
      return String(b);
  }
}
```

```text
b: boolean
```

## 11. Коли звуження втрачається — і коли небезпечно лишається

### 11.1. Колбеки і `let`

Колбек може виконатися пізніше, коли змінну вже змінили. Тому, якщо після звуження є присвоєння, TS не переносить звуження в замикання:

```ts
function lost() {
  let v: string | number = Math.random() > 0.5 ? "abc" : 1;
  if (typeof v === "string") {
    const later = () => v.toUpperCase();
  }
  v = 1;
}
function kept() {
  let v: string | number = Math.random() > 0.5 ? "abc" : 1;
  if (typeof v === "string") {
    const later = () => v.toUpperCase();
  }
}
```

```text
✗ рядок 4, TS2339: Property 'toUpperCase' does not exist on type 'string | number'.
```

З TS 5.4 звуження зберігається в замиканнях, створених **після останнього присвоєння**. Для `const` і параметрів, які не переприсвоюються, воно працювало завжди.

### 11.2. Властивості об'єктів і виклики функцій

Звуження `obj.prop` TS **зберігає** навіть після виклику функції, яка могла змінити цю властивість. Це свідомий компроміс: якби кожен виклик скидав звуження, з ним неможливо було б працювати. Ціна — можливе падіння в рантаймі:

```ts
const box: { value: string | number } = { value: "text" };
function sneaky() {
  box.value = 42;
}
function use(obj: { value: string | number }) {
  if (typeof obj.value === "string") {
    sneaky();
    try {
      console.log(obj.value.toUpperCase());
    } catch (e) {
      console.log((e as Error).message);
    }
  }
}
use(box);
```

```text
▶ obj.value.toUpperCase is not a function
```

Надійний патерн — скопіювати значення в локальну `const` перед перевіркою:

```ts
const box: { value: string | number } = { value: "text" };
function sneaky() {
  box.value = 42;
}
function safe(obj: { value: string | number }) {
  const value = obj.value;
  if (typeof value === "string") {
    sneaky();
    console.log(value.toUpperCase(), obj.value);
  }
}
safe(box);
```

```text
▶ TEXT 42
```

### 11.3. Звуження не «пам'ятає» про інші змінні

Перевірка однієї змінної не звужує іншу, навіть якщо логічно вони пов'язані — якщо тільки вони не частини одного дискримінантного об'єкта:

```ts
function f(kind: "num" | "str", value: number | string) {
  if (kind === "num") {
    value.toFixed();
  }
}
type Arg = { kind: "num"; value: number } | { kind: "str"; value: string };
function g(a: Arg) {
  if (a.kind === "num") a.value.toFixed();
}
```

```text
✗ рядок 3, TS2339: Property 'toFixed' does not exist on type 'string | number'.
```

## 12. Кілька способів зрозуміти

| Модель | Що вона пояснює |
|---|---|
| **Віднімання множин** | кожна перевірка відкидає частину union; `else` — «що лишилось» |
| **Граф потоку керування** | тип залежить від шляху, яким ми прийшли в точку; `return`/`throw` обрізають шляхи |
| **Обіцянка vs доказ** | `typeof`, `in`, `===` — докази, які TS розуміє сам; `is`/`asserts` — обіцянки, яким він вірить |
| **Звужений тип — тимчасовий** | присвоєння, колбеки, змінні між викликами можуть «скинути» знання |

### Ключовий приклад: обробка `unknown` з JSON

Задача: з `unknown` безпечно дістати `{ id: number; tags: string[] }`.

**Спосіб 1 — вбудовані guards по кроках.**

```ts
function parse(v: unknown): { id: number; tags: string[] } | null {
  if (typeof v !== "object" || v === null) return null;
  if (!("id" in v) || typeof v.id !== "number") return null;
  if (!("tags" in v) || !Array.isArray(v.tags)) return null;
  if (!v.tags.every((t) => typeof t === "string")) return null;
  const ok = v;
  const id = v.id;
  const tags = v.tags;
  return { id, tags };
}
```

```text
ok: object & Record<"id", unknown> & Record<"tags", unknown>
id: number
tags: string[]
```

Тут видно дві речі. Перша: звуження `v.id` до `number` стосується лише виразу `v.id`, а не типу самого `v` — тип `v` лишився `object & Record<...>`. Друга: `tags` став `string[]` завдяки виведеному предикату (TS 5.5). Колбек `t => typeof t === "string"` отримав тип `(t: any) => t is string`, а `every` має перевантаження `every<S>(p: (v: T) => v is S): this is S[]`, тож звузив сам масив. Але без рядка з `every` код теж скомпілюється: після `Array.isArray` властивість має тип `any[]`, а `any[]` присвоюється в `string[]` мовчки.

**Спосіб 2 — власний предикат.** Перевірку винесено, а звуження працює для всього типу:

```ts
type Item = { id: number; tags: string[] };
function isItem(v: unknown): v is Item {
  return (
    typeof v === "object" && v !== null &&
    "id" in v && typeof v.id === "number" &&
    "tags" in v && Array.isArray(v.tags) && v.tags.every((t) => typeof t === "string")
  );
}
function parse(v: unknown) {
  if (isItem(v)) {
    const ok = v;
  }
}
```

```text
ok: { id: number; tags: string[]; }
```

**Спосіб 3 — assertion-функція.** Те саме, але без `if` — зручно на початку функції:

```ts
type Item = { id: number; tags: string[] };
function assertItem(v: unknown): asserts v is Item {
  if (typeof v !== "object" || v === null || !("id" in v) || typeof v.id !== "number") throw new Error("bad item");
}
function load(v: unknown) {
  assertItem(v);
  const ok = v;
}
```

```text
ok: { id: number; tags: string[]; }
```

**Спосіб 4 — схема-валідатор.** У реальних проєктах таку перевірку генерують бібліотеки (zod, valibot): один опис дає і рантайм-перевірку, і тип через `z.infer`. Принцип той самий — предикат, правдивість якого гарантує бібліотека, а не ручна логіка.

## 13. Типові помилки

| Помилка | Чому так | Як правильно |
|---|---|---|
| `if (count)` для числа | `0` — falsy | `count !== null` / `!= null` |
| `typeof x === "object"` без перевірки `null` | `typeof null === "object"` | `x !== null && typeof x === "object"` |
| `instanceof` з інтерфейсом | інтерфейсів у рантаймі немає | `in`, дискримінант, предикат |
| Предикат з помилкою в тілі | TS не перевіряє предикати | тести, бібліотека-валідатор |
| `: boolean` замість `x is T` | звуження втрачається | предикат або TS 5.5 inference |
| Assertion-стрілка без анотації | TS вимагає явного типу для `asserts` | анотувати змінну |
| Покладатися на звуження `obj.prop` після викликів | TS вважає, що нічого не змінилось | копія в `const` |
| Чекати, що перевірка `kind` звузить окремий `value` | змінні незалежні | поєднати в дискримінантний об'єкт |
| Використати рядок замість літерала як дискримінант | `string` не розрізняє членів | літеральні типи |

## 14. Шпаргалка

| Ситуація | Спосіб |
|---|---|
| union примітивів | `typeof` |
| відкинути `null` і `undefined` | `!= null` |
| класи | `instanceof` |
| об'єкти без мітки | `in` |
| об'єкти з міткою (найкраще) | дискримінант + `switch` |
| масив чи ні | `Array.isArray` |
| складна повторна перевірка | `x is T` |
| перевірити й кинути помилку | `asserts x is T` / `asserts cond` |
| значення може змінитися | скопіювати в `const` |

---

## Задачі для закріплення

### Рівень 1. typeof, truthiness, рівність

**1.** Який тип має `r`?

```ts
function f(x: string | number | undefined) {
  if (typeof x === "undefined") return;
  const r = x;
}
```

**2.** Який тип має `r`?

```ts
function f(x: string[] | null) {
  if (typeof x === "object") {
    const r = x;
  }
}
```

**3.** Який тип має `r` у гілці `else`?

```ts
function f(x: number | null) {
  if (x) {
  } else {
    const r = x;
  }
}
```

**4.** Що виведе програма?

```ts
function label(n: number | undefined) {
  return n ? "has " + n : "none";
}
console.log(label(0), label(5));
```

**5.** Який тип має `r`?

```ts
function f(x: string | null | undefined) {
  if (x != null) {
    const r = x;
  }
}
```

**6.** Який тип має `r`?

```ts
function f(x: string | null | undefined) {
  if (x !== null) {
    const r = x;
  }
}
```

**7.** Які типи мають `p` і `q`?

```ts
function f(a: string | number, b: number | boolean) {
  if (a === b) {
    const p = a;
    const q = b;
  }
}
```

**8.** Який тип має `r`?

```ts
type Dir = "up" | "down" | "left";
function f(d: Dir) {
  if (d === "up" || d === "down") return;
  const r = d;
}
```

**9.** Який тип має `r`?

```ts
let v: string | number = 5;
v = "a";
const r = v;
```

**10.** Що скаже компілятор?

```ts
let v: string | number = 5;
v = false;
```

### Рівень 2. instanceof, in, Array.isArray

**11.** Який тип має `r`?

```ts
function f(x: Date | string) {
  if (x instanceof Date) {
    const r = x;
  }
}
```

**12.** Що скаже компілятор?

```ts
type P = { x: number };
function f(v: unknown) {
  return v instanceof P;
}
```

**13.** Який тип має `r`?

```ts
type A = { a: 1 };
type B = { b: 2 };
function f(v: A | B) {
  if ("a" in v) {
    const r = v;
  }
}
```

**14.** Який тип має `r`?

```ts
type A = { a: 1 };
type B = { b: 2; a?: 1 };
function f(v: A | B) {
  if ("a" in v) {
    const r = v;
  }
}
```

**15.** Який тип має `r`?

```ts
function f(v: object) {
  if ("name" in v) {
    const r = v;
  }
}
```

**16.** Який тип має `r`?

```ts
function f(v: unknown) {
  if (Array.isArray(v)) {
    const r = v;
  }
}
```

**17.** Який тип має `r`?

```ts
function f(v: number | readonly number[]) {
  if (Array.isArray(v)) {
    const r = v;
  } else {
    const s = v;
  }
}
```

**18.** Що виведе програма?

```ts
class A {}
class B extends A {}
const b = new B();
console.log(b instanceof A, b instanceof B, ({}) instanceof A);
```

**19.** Що скаже компілятор?

```ts
function f(e: unknown) {
  if (typeof e === "object" && e !== null && "code" in e) {
    return e.code;
  }
}
```

**20.** Який тип має `r`?

```ts
function f(e: unknown) {
  if (typeof e === "object" && e !== null && "code" in e) {
    const r = e.code;
  }
}
```

### Рівень 3. Дискримінанти і вичерпність

**21.** Який тип має `r`?

```ts
type S = { s: "a"; x: 1 } | { s: "b"; y: 2 } | { s: "c"; z: 3 };
function f(v: S) {
  if (v.s === "a") return;
  const r = v.s;
}
```

**22.** Що скаже компілятор?

```ts
type S = { s: "a" } | { s: "b" } | { s: "c" };
function f(v: S) {
  switch (v.s) {
    case "a":
    case "b":
      return;
    default:
      const n: never = v;
  }
}
```

**23.** Який тип має `p`?

```ts
type A = { t: "num"; p: number } | { t: "str"; p: string };
function f({ t, p }: A) {
  if (t === "str") {
    const r = p;
  }
}
```

**24.** Який тип має `r`?

```ts
type R = { ok: true; v: number } | { ok: false; e: string };
function f(x: R) {
  if (!x.ok) {
    const r = x;
  }
}
```

**25.** Що скаже компілятор?

```ts
function f(kind: "n" | "s", v: number | string) {
  if (kind === "n") return v.toFixed();
}
```

**26.** Що виведе програма?

```ts
type Op = { op: "add"; a: number; b: number } | { op: "neg"; a: number };
function run(o: Op) {
  switch (o.op) {
    case "add":
      return o.a + o.b;
    case "neg":
      return -o.a;
  }
}
console.log(run({ op: "add", a: 2, b: 3 }), run({ op: "neg", a: 4 }));
```

**27.** Який тип має `r`?

```ts
type S = { kind: "x"; v: string } | { kind: undefined; v: number };
function f(s: S) {
  if (s.kind === undefined) {
    const r = s.v;
  }
}
```

**28.** Який тип має `b`?

```ts
function f(x: string | number | boolean) {
  switch (true) {
    case typeof x === "string":
    case typeof x === "number":
      return;
  }
  const b = x;
}
```

**29.** Який тип має `r`?

```ts
function f(x: string | number) {
  const isNum = typeof x === "number";
  if (!isNum) {
    const r = x;
  }
}
```

**30.** Чому функція з `switch` по всіх варіантах дискримінанта може не мати `return` у кінці?

### Рівень 4. Предикати й assertion-функції

**31.** Який тип має `r`?

```ts
function isStr(x: unknown): x is string {
  return typeof x === "string";
}
function f(v: string | number) {
  if (!isStr(v)) {
    const r = v;
  }
}
```

**32.** Який тип має `r`?

```ts
function check(x: unknown): boolean {
  return typeof x === "string";
}
function f(v: string | number) {
  if (check(v)) {
    const r = v;
  }
}
```

**33.** Який тип має функція `isNum` (TS 5.5+)?

```ts
function isNum(x: unknown) {
  return typeof x === "number";
}
```

**34.** Який тип має `r`?

```ts
const r = ["a", null, "b"].filter((x) => x !== null);
```

**35.** Який тип має `r`?

```ts
const r = [1, 0, undefined].filter((x) => x);
```

**36.** Що виведе програма?

```ts
function isNum(x: unknown): x is number {
  return typeof x === "string";
}
const v: unknown = "7";
if (isNum(v)) console.log(typeof v, v);
```

**37.** Який тип має `r`?

```ts
function assertDefined<T>(v: T): asserts v is NonNullable<T> {
  if (v == null) throw new Error();
}
function f(x: string | null | undefined) {
  assertDefined(x);
  const r = x;
}
```

**38.** Що скаже компілятор?

```ts
const check = (v: unknown): asserts v is string => {
  if (typeof v !== "string") throw new Error();
};
function f(v: unknown) {
  check(v);
}
```

**39.** Який тип має `r`?

```ts
function assert(c: unknown): asserts c {
  if (!c) throw new Error();
}
function f(x: number | undefined) {
  assert(typeof x === "number");
  const r = x;
}
```

**40.** Який тип має `r` (TS 5.4+)?

```ts
function f(x: string | number) {
  let v = x;
  if (typeof v === "string") {
    const cb = () => {
      const r = v;
    };
  }
}
```

**41.** Чим `x is T` відрізняється від `asserts x is T` з погляду використання?

### Рівень 5. Практика

**42.** Напишіть предикат `isNonEmptyString(v: unknown)`, що звужує до `string`.

**43.** Напишіть generic-предикат `isKey(obj, key)`, який звужує рядок `key` до `keyof` об’єкта.

**44.** Напишіть функцію `compact<T>(xs: (T | null | undefined)[]): T[]` без `as`.

**45.** Опишіть дискримінантний union `Payment` (`card` з `last4: string`, `cash` без полів, `crypto` з `wallet: string`) і функцію `describe`, що повертає рядок і має перевірку вичерпності через `never`.

**46.** Напишіть assertion-функцію `assertIsDate(v: unknown)`, після якої `v` має тип `Date`.

**47.** Напишіть предикат `isUser(v: unknown): v is User` для `User = { id: number; name: string }` без `any` і `as`.

**48.** Чому звуження `obj.prop` після виклику функції, що змінює `obj.prop`, — небезпечне, і як цього уникнути?

**49.** Чому `[1, 0, undefined].filter(x => x)` не звужує тип, а `.filter(x => x !== undefined)` для `(number | undefined)[]` звужує?

**50.** Що таке оголошений і звужений тип змінної?

### Відповіді

1. `string | number`
2. `string[] | null`
3. `number | null`
4. `none has 5`
5. `string`
6. `string | undefined`
7. p: `number`; q: `number`
8. `"left"`
9. `string`
10. Помилка `TS2322: Type 'boolean' is not assignable to type 'string | number'.`
11. `Date`
12. Помилка `TS2693: 'P' only refers to a type, but is being used as a value here.`
13. `{ a: 1; }`
14. `A | B`. Тип `B` теж може мати `a` (воно необов’язкове), тому `in` його не відкидає
15. `object & Record<"name", unknown>`
16. `any[]`
17. r: `any[]`; s: `number | readonly number[]`. `Array.isArray` має сигнатуру `arg is any[]`: у гілці `true` тип стає `any[]` (інформація про `number` втрачена), а в `else` `readonly number[]` не відкидається, бо не є підтипом змінюваного `any[]` — відома незручність стандартної бібліотеки
18. `true true false`
19. Компілюється без помилок
20. `unknown`
21. `"b" | "c"`
22. Помилка `TS2322: Type '{ s: "c"; }' is not assignable to type 'never'.`
23. `string`
24. `{ ok: false; e: string; }`
25. Помилка `TS2339: Property 'toFixed' does not exist on type 'string | number'.`
26. `5 -4`
27. `number`
28. `boolean`
29. `string`
30. TS бачить, що після `switch` точка недосяжна (усі варіанти повертають значення), тому вважає функцію такою, що завжди повертає результат
31. `number`
32. `string | number`
33. `(x: unknown) => x is number`
34. `string[]`
35. `(number | undefined)[]`
36. `string 7`. TS вірить предикату на слово; помилка в тілі предиката призводить до того, що «число» насправді рядок
37. `string`
38. Помилка `TS2775: Assertions require every name in the call target to be declared with an explicit type annotation.`
39. `number`
40. `string`. Після звуження змінну `v` ніде не переприсвоюють, тому з TS 5.4 звуження переноситься в замикання
41. Предикат повертає `boolean` і звужує тип у гілках `if`; assertion-функція кидає помилку і звужує тип для всього коду після виклику, без `if`
42. Один із розв’язків:

    ```ts
    function isNonEmptyString(v: unknown): v is string {
      return typeof v === "string" && v.length > 0;
    }
    ```
43. Один із розв’язків:

    ```ts
    function isKey<T extends object>(obj: T, key: PropertyKey): key is keyof T {
      return key in obj;
    }
    ```
44. Один із розв’язків:

    ```ts
    function compact<T>(xs: (T | null | undefined)[]): T[] {
      return xs.filter((x): x is T => x != null);
    }
    ```
45. Один із розв’язків:

    ```ts
    type Payment = { method: "card"; last4: string } | { method: "cash" } | { method: "crypto"; wallet: string };
    function describe(p: Payment): string {
      switch (p.method) {
        case "card":
          return "card *" + p.last4;
        case "cash":
          return "cash";
        case "crypto":
          return "wallet " + p.wallet;
        default: {
          const n: never = p;
          return n;
        }
      }
    }
    ```
46. Один із розв’язків:

    ```ts
    function assertIsDate(v: unknown): asserts v is Date {
      if (!(v instanceof Date)) throw new TypeError("not a date");
    }
    ```
47. Один із розв’язків:

    ```ts
    type User = { id: number; name: string };
    function isUser(v: unknown): v is User {
      return typeof v === "object" && v !== null && "id" in v && typeof v.id === "number" && "name" in v && typeof v.name === "string";
    }
    ```
48. TS не аналізує, що робить викликана функція, і зберігає звуження; у рантаймі властивість може вже мати інший тип. Рішення — скопіювати значення в локальну `const` перед перевіркою
49. Предикат виводиться, лише якщо результат `false` теж точний: `x !== undefined` хибне ⇔ `x` є `undefined`; а `x` (truthiness) хибне і для числа `0`, тож «не число» з цього не випливає
50. Оголошений — з анотації чи ініціалізації, визначає, що можна присвоїти; звужений — тип у конкретній точці коду з урахуванням перевірок і присвоєнь вище по потоку керування
