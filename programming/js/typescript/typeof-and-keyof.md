# TypeScript: `typeof` і `keyof` — читаємо типи з коду

`typeof` і `keyof` — два оператори простору типів, з яких починається вся «типова арифметика». `typeof x` бере **тип значення** `x`, `keyof T` — **union ключів** типу `T`. Разом вони дозволяють не дублювати інформацію: тип виводиться з коду, що вже існує, і автоматично змінюється разом з ним.

Пов'язані нотатки: [TypeScript — зміст](TypeScript%20—%20зміст.md), [indexed-access-types.md](indexed-access-types.md), [const-assertions.md](const-assertions.md), [generics.md](generics.md), [mapped-types.md](mapped-types.md), [classes.md](classes.md), [utility-types.md](utility-types.md).

Під прикладами коду стоїть блок результатів: `ім'я: тип` — тип, який виводить компілятор; `✗ рядок N, TSxxxx` — помилка компілятора в рядку N блоку; `▶` — те, що програма друкує в консоль.

---

## 0. Два простори імен: значення і типи

У TS кожне ім'я живе в одному або двох «просторах»:

| Оголошення | Простір значень | Простір типів |
|---|---|---|
| `const x = 1`, `let`, `function f` | так | ні |
| `type T = ...`, `interface I` | ні | так |
| `class C`, `enum E` | так | так |
| `namespace N` з кодом | так | так |

Оператори `typeof` і `keyof` — **мости** між цими просторами: `typeof` переносить значення в простір типів, а `keyof` працює всередині простору типів.

```ts
const config = { port: 80 };
type Config = typeof config;
type Bad = config;
const alsoBad = Config;
```

```text
✗ рядок 3, TS2749: 'config' refers to a value, but is being used as a type here. Did you mean 'typeof config'?
✗ рядок 4, TS2693: 'Config' only refers to a type, but is being used as a value here.
```

## 1. Два різні `typeof`

Одне слово — два оператори, які TS розрізняє **за позицією**:

| | `typeof` у виразі (JS) | `typeof` у типі (TS) |
|---|---|---|
| Де | там, де очікується значення | після `:`, у `type X = ...`, у generic-аргументі |
| Коли працює | у рантаймі | під час компіляції |
| Результат | рядок: `"number"`, `"object"`, … | тип: `number`, `{ port: number }`, … |
| Після компіляції | лишається | зникає |

```ts
function demo(value: number) {
  const runtime = typeof value;
  type Static = typeof value;
  const n: Static = 100;
  return [runtime, n];
}
console.log(demo(5));
```

```text
▶ [ 'number', 100 ]
```

JS-`typeof` ще й звужує типи ([narrowing-and-type-guards.md](narrowing-and-type-guards.md)). Його результат має тип-union усіх можливих рядків:

```ts
declare const x: unknown;
const t = typeof x;
```

```text
t: "string" | "number" | "bigint" | "boolean" | "symbol" | "undefined" | "object" | "function"
```

## 2. TS-`typeof`: що можна і що ні

```ts
const user = { name: "Ann", tags: ["a"] };
function greet(n: string, times = 1) {
  return n.repeat(times);
}
type U = typeof user;
type G = typeof greet;
type N = typeof user.name;
type T0 = typeof user.tags[0];
type Call = typeof greet("a");
```

```text
U: { name: string; tags: string[]; }
G: (n: string, times?: number) => string
N: string
T0: string
✗ рядок 9, TS1005: ';' expected.
```

- `typeof` приймає **ідентифікатор** або ланцюжок доступу через крапку (`user.name`).
- Не приймає довільні вирази: виклики, арифметику, літерали. Для результату виклику — `ReturnType<typeof f>`.
- `typeof user.tags[0]` працює, але не так, як здається: це не «`typeof` від виразу `user.tags[0]`», а **indexed access type** `(typeof user.tags)[0]` — тип масиву, проіндексований типом `0`. Тому для елемента масиву краще писати явно `(typeof arr)[number]`.

```ts
function greet(n: string, times = 1) {
  return n.repeat(times);
}
type R = ReturnType<typeof greet>;
type P = Parameters<typeof greet>;
const tags = ["a", "b"];
type Tag = (typeof tags)[number];
```

```text
R: string
P: [n: string, times?: number | undefined]
Tag: string
```

### 2.1. `typeof` бере звужений тип

`typeof x` бере тип змінної **в цій точці коду** — з урахуванням звуження:

```ts
function f(v: string | number) {
  if (typeof v === "string") {
    type Inside = typeof v;
  }
  type Outside = typeof v;
}
```

```text
Inside: string
Outside: string | number
```

### 2.2. Літерали і `as const`

`typeof` повертає саме той тип, який TS вивів: з розширенням для `let` і властивостей. Тому `typeof` найчастіше комбінують з `as const` ([const-assertions.md](const-assertions.md)):

```ts
const a = { mode: "dark" };
const b = { mode: "dark" } as const;
type A = typeof a;
type B = typeof b;
let c = "x";
type C = typeof c;
```

```text
A: { mode: string; }
B: { readonly mode: "dark"; }
C: string
```

## 3. `keyof`: union ключів

```ts
type User = { id: number; name: string; active: boolean };
type K = keyof User;
const k: keyof User = "name";
const bad: keyof User = "email";
type E = keyof {};
```

```text
K: "id" | "name" | "active"
E: never
✗ рядок 4, TS2322: Type '"email"' is not assignable to type 'keyof User'.
```

`keyof T` — це union **імен властивостей** як рядкових (числових, символьних) літеральних типів. Для порожнього об'єктного типу — `never`.

### 3.1. Index signatures і `keyof`

```ts
type Dict = { [k: string]: number };
type NumDict = { [i: number]: string };
type K1 = keyof Dict;
type K2 = keyof NumDict;
type Mixed = { [k: string]: unknown; id: number };
type K3 = keyof Mixed;
```

```text
K1: string | number
K2: number
K3: string | number
```

`keyof` словника з рядковими ключами — `string | number`, бо в JS `obj[1]` — це `obj["1"]`: числовий ключ теж валідний.

### 3.2. `keyof` масивів і кортежів

```ts
type AK = keyof string[];
type HasPush = "push" extends AK ? true : false;
type HasNumber = number extends AK ? true : false;
type TK = keyof [string, boolean];
type Has0 = "0" extends TK ? true : false;
type Has2 = "2" extends TK ? true : false;
```

```text
HasPush: true
HasNumber: true
Has0: true
Has2: false
```

`keyof` масиву — це `number` плюс **усі** методи і властивості `Array.prototype` (`"length"`, `"push"`, `"map"`…). Для кортежу додаються ще конкретні рядкові індекси `"0"`, `"1"`. Щоб отримати тип **елементів**, а не ключів, використовують `T[number]` ([indexed-access-types.md](indexed-access-types.md)).

### 3.3. `keyof` для union і intersection

```ts
type A = { a: 1; c: 3 };
type B = { b: 2; c: 3 };
type KU = keyof (A | B);
type KI = keyof (A & B);
type C = { c: 4 };
type KX = keyof (A & C);
```

```text
KU: "c"
KI: "a" | "b" | "c"
KX: string | number | symbol
```

Ця двоїстість пояснена в [union-and-intersection-types.md](union-and-intersection-types.md): у union гарантовані лише спільні ключі, в intersection — усі. Остання строчка — пастка: у `A` і `C` властивість `c` має різні літеральні типи, тому перетин зводиться до `never`, а `keyof never` — це `string | number | symbol` (будь-який ключ «є» в неіснуючого значення).

### 3.4. `keyof` примітивів

```ts
type SK = keyof string;
type HasLen = "length" extends SK ? true : false;
type HasUpper = "toUpperCase" extends SK ? true : false;
type NK = keyof number;
```

```text
HasLen: true
HasUpper: true
NK: "toString" | "toLocaleString" | "valueOf" | "toFixed" | "toExponential" | "toPrecision"
```

`keyof` примітива — ключі його об'єкта-обгортки (`String`, `Number`).

### 3.5. `keyof any` і `PropertyKey`

```ts
type AnyKey = keyof any;
type PK = PropertyKey;
```

```text
AnyKey: string | number | symbol
PK: string | number | symbol
```

`keyof any` — усі можливі типи ключів об'єкта: `string | number | symbol`. Вбудований псевдонім — `PropertyKey`. Його використовують в обмеженнях: `K extends PropertyKey`.

## 4. `keyof typeof` — найпоширеніша комбінація

```ts
const Colors = {
  red: "#f00",
  green: "#0f0",
  blue: "#00f",
} as const;
type ColorName = keyof typeof Colors;
type ColorHex = (typeof Colors)[keyof typeof Colors];
function paint(c: ColorName) {
  return Colors[c];
}
const hex = paint("red");
paint("purple");
```

```text
ColorName: "red" | "green" | "blue"
ColorHex: "#f00" | "#0f0" | "#00f"
hex: "#f00" | "#0f0" | "#00f"
✗ рядок 12, TS2345: Argument of type '"purple"' is not assignable to parameter of type '"red" | "green" | "blue"'.
```

Як читати `(typeof Colors)[keyof typeof Colors]`, зсередини назовні:

1. `typeof Colors` → `{ readonly red: "#f00"; readonly green: "#0f0"; readonly blue: "#00f" }`;
2. `keyof typeof Colors` → `"red" | "green" | "blue"`;
3. `(typeof Colors)[...]` → тип властивостей за всіма цими ключами → `"#f00" | "#0f0" | "#00f"`.

Пріоритет: `keyof typeof Colors` — це `keyof (typeof Colors)`, а `typeof Colors[K]` — це `(typeof Colors)[K]`: `typeof` зв'язується сильніше за індексацію типу. Тож дужки в п. 3 не обов'язкові, але їх зазвичай пишуть для читабельності.

## 5. `keyof` + generics

```ts
function getProp<T, K extends keyof T>(obj: T, key: K): T[K] {
  return obj[key];
}
const u = { id: 1, name: "Ann" };
const n = getProp(u, "name");
function setProp<T, K extends keyof T>(obj: T, key: K, value: T[K]) {
  obj[key] = value;
}
setProp(u, "id", 2);
setProp(u, "id", "2");
```

```text
n: string
✗ рядок 10, TS2345: Argument of type 'string' is not assignable to parameter of type 'number'.
```

`K extends keyof T` дозволяє передати лише існуючий ключ, а `T[K]` дає точний тип значення **саме цього** ключа. Детально — [generics.md](generics.md).

### 5.1. Чому `for...in` дає `string`, а не `keyof T`

```ts
function keysOf<T extends object>(o: T) {
  for (const k in o) {
    const key = k;
  }
  const ks = Object.keys(o);
}
```

```text
key: keyof T extends string ? string & keyof T : never
ks: string[]
```

Усередині generic-функції `for...in` дає `Extract<keyof T, string>` (редактор показує його розгорнуто як умовний тип), а `Object.keys` — завжди `string[]`. Для конкретного об'єкта поза generic `for...in` дає просто `string`. Причина в структурній типізації: об'єкт може мати більше властивостей, ніж описано в `T` ([type-assertions.md](type-assertions.md), §8).

## 6. `typeof` класу

```ts
class Repo {
  static create() {
    return new Repo("x");
  }
  constructor(public name: string) {}
}
const r = new Repo("users");
type Instance = typeof r;
type Klass = typeof Repo;
function build(C: typeof Repo) {
  return new C("y");
}
const fromCreate = Repo.create();
const wrong: typeof Repo = r;
```

```text
Instance: Repo
Klass: typeof Repo
fromCreate: Repo
✗ рядок 14, TS2739: Type 'Repo' is missing the following properties from type 'typeof Repo': prototype, create
```

`typeof r` — тип екземпляра (той самий, що просто `Repo` як тип). `typeof Repo` — тип **конструктора** разом зі статичними членами. Детально — [classes.md](classes.md).

## 7. `typeof` модулів і `import type`

`typeof` працює і з імпортованими значеннями, а `typeof import("./mod")` — з цілим модулем без імпорту значень у рантаймі:

```ts
import type { readFile } from "node:fs/promises";
type RF = typeof readFile;
```

Детально про `import type` — [modules-and-declaration-files.md](modules-and-declaration-files.md).

## 8. Кілька способів зрозуміти

| Модель | `typeof` | `keyof` |
|---|---|---|
| **Міст між світами** | значення → тип | тип → тип (ключі) |
| **Запит до компілятора** | «який тип ти вивів для `x`?» | «які імена властивостей має `T`?» |
| **Одне джерело правди** | тип береться з коду, а не пишеться вдруге | union ключів не треба підтримувати вручну |
| **Як `Object.keys` на рівні типів** | — | `keyof T` ≈ `Object.keys(t)` для типів, але включно з `number` для index signatures |

### Ключовий приклад: тип для обробників подій

Задача: є об'єкт обробників; потрібен тип назви події і функція `emit(name, payload)` з правильним payload.

**Спосіб 1 — писати типи вручну** (дублювання):

```ts
type EventName = "login" | "logout";
const handlers = {
  login: (user: string) => `hi ${user}`,
  logout: () => "bye",
};
```

**Спосіб 2 — `keyof typeof`** (назви з коду):

```ts
const handlers = {
  login: (user: string) => `hi ${user}`,
  logout: () => "bye",
};
type EventName = keyof typeof handlers;
```

```text
EventName: "login" | "logout"
```

**Спосіб 3 — + `Parameters`** (payload з коду):

```ts
const handlers = {
  login: (user: string) => `hi ${user}`,
  logout: () => "bye",
};
type Handlers = typeof handlers;
function emit<K extends keyof Handlers>(name: K, ...args: Parameters<Handlers[K]>): ReturnType<Handlers[K]> {
  const fn = handlers[name] as (...a: unknown[]) => ReturnType<Handlers[K]>;
  return fn(...args);
}
console.log(emit("login", "Ann"), emit("logout"));
```

```text
▶ hi Ann bye
```

**Спосіб 4 — перевірка неправильного виклику**:

```ts
const handlers = {
  login: (user: string) => `hi ${user}`,
  logout: () => "bye",
};
type Handlers = typeof handlers;
declare function emit<K extends keyof Handlers>(name: K, ...args: Parameters<Handlers[K]>): void;
emit("login");
emit("logout", "x");
emit("signup");
```

```text
✗ рядок 7, TS2554: Expected 2 arguments, but got 1.
✗ рядок 8, TS2554: Expected 1 arguments, but got 2.
✗ рядок 9, TS2345: Argument of type '"signup"' is not assignable to parameter of type '"login" | "logout"'.
```

## 9. Типові помилки

| Помилка | Чому так | Як правильно |
|---|---|---|
| Використати змінну як тип: `x: config` | значення не є типом | `x: typeof config` |
| `typeof fn()` | `typeof` не приймає виклики | `ReturnType<typeof fn>` |
| `typeof arr[0]` як «тип першого елемента» | це `(typeof arr)[0]`, для масиву — просто тип елемента | `(typeof arr)[number]` або кортеж |
| `keyof` масиву як «індекси» | включає всі методи масиву | `T[number]` для елементів |
| `keyof` без `as const` чекати значень | `keyof` дає ключі, не значення | `(typeof o)[keyof typeof o]` |
| Чекати `keyof T` від `Object.keys` | повертає `string[]` | `as (keyof T)[]` усвідомлено |
| Плутати JS-`typeof` і TS-`typeof` | однакове слово | дивитися на позицію |

## 10. Шпаргалка

- `typeof x` (у типі) — тип значення `x`; лише ідентифікатори та `a.b.c`.
- `typeof x` (у виразі) — рядок у рантаймі + звуження.
- `keyof T` — union ключів; `keyof {}` = `never`; `keyof any` = `PropertyKey` = `string | number | symbol`.
- `keyof { [k: string]: V }` = `string | number`.
- `keyof (A | B)` — спільні; `keyof (A & B)` — усі.
- `keyof typeof obj` — ключі об'єкта-значення; `(typeof obj)[keyof typeof obj]` — значення.
- `(typeof arr)[number]` — тип елементів.
- `ReturnType<typeof f>`, `Parameters<typeof f>`, `InstanceType<typeof C>`.

---

## Задачі для закріплення

### Рівень 1. typeof

**1.** Який тип має `C`?

```ts
const cfg = { port: 80, host: "x" };
type C = typeof cfg;
```

**2.** Який тип має `C`?

```ts
const cfg = { port: 80, host: "x" } as const;
type C = typeof cfg;
```

**3.** Який тип має `F`?

```ts
function f(a: number, b?: string) {
  return a > 0;
}
type F = typeof f;
```

**4.** Який тип має `H`?

```ts
const cfg = { db: { host: "x", port: 5432 } };
type H = typeof cfg.db.port;
```

**5.** Що скаже компілятор?

```ts
function f() {
  return 1;
}
type R = typeof f();
```

**6.** Який тип має `R`?

```ts
function f() {
  return { ok: true };
}
type R = ReturnType<typeof f>;
```

**7.** Що виведе програма?

```ts
const v: unknown = [1];
console.log(typeof v, typeof null, typeof (() => 1));
```

**8.** Який тип має `t`?

```ts
declare const v: unknown;
const t = typeof v;
```

**9.** Що скаже компілятор?

```ts
const cfg = { a: 1 };
let x: cfg;
```

**10.** Який тип має `X`?

```ts
function f(v: string | number) {
  if (typeof v === "number") {
    type X = typeof v;
    const x: X = 1;
    const r = x;
  }
}
```

### Рівень 2. keyof

**11.** Який тип має `K`?

```ts
type P = { x: number; y: number; z?: number };
type K = keyof P;
```

**12.** Який тип має `K`?

```ts
type K = keyof { [k: string]: boolean };
```

**13.** Який тип має `K`?

```ts
type K = keyof { [k: number]: boolean };
```

**14.** Який тип має `K`?

```ts
type K = keyof {};
```

**15.** Який тип має `K`?

```ts
type K = keyof unknown;
```

**16.** Який тип має `K`?

```ts
type K = keyof any;
```

**17.** Який тип має `K`?

```ts
type A = { a: 1; s: 0 };
type B = { b: 2; s: 0 };
type K = keyof (A | B);
```

**18.** Який тип має `K`?

```ts
type A = { a: 1 };
type B = { b: 2 };
type K = keyof (A & B);
```

**19.** Чи є `"map"` серед `keyof string[]`?

```ts
type R = "map" extends keyof string[] ? "yes" : "no";
```

**20.** Чи є `"1"` серед `keyof [string, number]`?

```ts
type R = "1" extends keyof [string, number] ? "yes" : "no";
```

### Рівень 3. keyof typeof

**21.** Який тип має `K`?

```ts
const m = { a: 1, b: 2 };
type K = keyof typeof m;
```

**22.** Який тип має `V`?

```ts
const m = { a: 1, b: 2 };
type V = (typeof m)[keyof typeof m];
```

**23.** Який тип має `V`?

```ts
const m = { a: 1, b: 2 } as const;
type V = (typeof m)[keyof typeof m];
```

**24.** Який тип має `V`?

```ts
const m = { a: 1, b: "x" } as const;
type V = typeof m["b"];
```

**25.** Що скаже компілятор?

```ts
const roles = { admin: 1, user: 2 };
function f(r: keyof typeof roles) {}
f("guest");
```

**26.** Який тип має `E`?

```ts
const xs = ["a", "b"] as const;
type E = (typeof xs)[number];
```

**27.** Який тип має `E`?

```ts
const xs = [{ id: 1 }, { id: 2, extra: true }];
type E = (typeof xs)[number];
```

**28.** Що виведе програма?

```ts
const sizes = { s: 10, m: 20 } as const;
type Size = keyof typeof sizes;
const all = Object.keys(sizes) as Size[];
console.log(all.map((k) => sizes[k]));
```

**29.** Який тип має `r`?

```ts
const handlers = { a: (n: number) => n, b: (s: string) => s.length };
type H = typeof handlers;
type P = Parameters<H["b"]>;
const r: P = ["x"];
const rr = r;
```

**30.** Чому `typeof Colors[K]` працює так само, як `(typeof Colors)[K]`?

### Рівень 4. keyof + generics, класи

**31.** Який тип має `r`?

```ts
function get<T, K extends keyof T>(o: T, k: K) {
  return o[k];
}
const r = get({ a: [1], b: "x" }, "a");
```

**32.** Що скаже компілятор?

```ts
function set<T, K extends keyof T>(o: T, k: K, v: T[K]) {}
set({ a: 1 }, "a", "1");
```

**33.** Який тип має `k` в циклі?

```ts
function f<T extends object>(o: T) {
  for (const k in o) {
    const r = k;
  }
}
```

**34.** Який тип має `k` в циклі?

```ts
const o = { a: 1, b: 2 };
for (const k in o) {
  const r = k;
}
```

**35.** Який тип має `ks`?

```ts
function f<T extends object>(o: T) {
  const ks = Object.keys(o);
}
```

**36.** Яким є тип `I`?

```ts
class Repo {
  constructor(public name: string) {}
}
const r = new Repo("x");
type I = typeof r;
```

**37.** Що скаже компілятор?

```ts
class Repo {
  constructor(public name: string) {}
}
const r = new Repo("x");
const C: typeof Repo = r;
```

**38.** Який тип має `S`?

```ts
class Repo {
  static version = 2;
}
type S = (typeof Repo)["version"];
```

**39.** Що скаже компілятор?

```ts
type U = { id: number };
function f<K extends keyof U>(k: K) {}
f("id");
f("name");
```

**40.** Який тип має `K`?

```ts
type K = keyof string extends infer X ? "length" extends X ? "has length" : "no" : never;
```

### Рівень 5. Практика

**41.** Створіть з об’єкта `const theme = { primary: "#000", accent: "#f0f" } as const` типи `ThemeKey` (ключі) і `ThemeColor` (значення).

**42.** Напишіть функцію `typedKeys(o)`, що повертає `(keyof T)[]` для свіжих літералів, з твердженням усередині.

**43.** Опишіть тип `ValueOf<T>` — union типів усіх значень об’єктного типу.

**44.** Напишіть `invoke(name, ...args)` для об’єкта `api = { sum: (a: number, b: number) => a + b, hi: (n: string) => "hi " + n }`, щоб аргументи і результат перевірялись за назвою.

**45.** Опишіть тип `KeysOfType<T, V>` — ключі `T`, значення яких мають тип `V`.

**46.** Чому `keyof { [k: string]: V }` — це `string | number`?

**47.** Що повертає `keyof string[]`?

**48.** Чим `typeof` у виразі відрізняється від `typeof` у типі?

**49.** Чому `typeof` не приймає виклики функцій?

**50.** Яке джерело правди дає патерн `keyof typeof obj` і в чому його користь?

### Відповіді

1. `{ port: number; host: string; }`
2. `{ readonly port: 80; readonly host: "x"; }`
3. `(a: number, b?: string) => boolean`
4. `number`
5. Рядок 4: `TS1005: ';' expected.`; рядок 4: `TS1109: Expression expected.`
6. `{ ok: boolean; }`
7. `object object function`
8. `"string" | "number" | "bigint" | "boolean" | "symbol" | "undefined" | "object" | "function"`
9. Помилка `TS2749: 'cfg' refers to a value, but is being used as a type here. Did you mean 'typeof cfg'?`
10. `number`
11. `"x" | "y" | "z"`
12. `string | number`
13. `number`
14. `never`
15. `never`
16. `string | number | symbol`
17. `"s"`
18. `"a" | "b"`
19. `"yes"`
20. `"yes"`
21. `"a" | "b"`
22. `number`
23. `1 | 2`
24. `"x"`
25. Помилка `TS2345: Argument of type '"guest"' is not assignable to parameter of type '"admin" | "user"'.`
26. `"a" | "b"`
27. `{ id: number; extra?: undefined; } | { id: number; extra: boolean; }`
28. `[ 10, 20 ]`
29. `[s: string]`
30. `typeof` у позиції типу зв’язується сильніше за індексацію: `typeof Colors[K]` парситься як indexed access type від `typeof Colors`
31. `number[]`
32. Помилка `TS2345: Argument of type 'string' is not assignable to parameter of type 'number'.`
33. `keyof T extends string ? string & keyof T : never`
34. `string`
35. `string[]`
36. `Repo`
37. Помилка `TS2741: Property 'prototype' is missing in type 'Repo' but required in type 'typeof Repo'.`
38. `number`
39. Помилка `TS2345: Argument of type '"name"' is not assignable to parameter of type '"id"'.`
40. `"has length"`
41. Один із розв’язків:

    ```ts
    const theme = { primary: "#000", accent: "#f0f" } as const;
    type ThemeKey = keyof typeof theme;
    type ThemeColor = (typeof theme)[ThemeKey];
    ```
42. Один із розв’язків:

    ```ts
    function typedKeys<T extends object>(o: T): (keyof T)[] {
      return Object.keys(o) as (keyof T)[];
    }
    ```
43. Один із розв’язків:

    ```ts
    type ValueOf<T> = T[keyof T];
    ```
44. Один із розв’язків:

    ```ts
    const api = { sum: (a: number, b: number) => a + b, hi: (n: string) => "hi " + n };
    type Api = typeof api;
    function invoke<K extends keyof Api>(name: K, ...args: Parameters<Api[K]>): ReturnType<Api[K]> {
      return (api[name] as (...a: unknown[]) => ReturnType<Api[K]>)(...args);
    }
    ```
45. Один із розв’язків:

    ```ts
    type KeysOfType<T, V> = { [K in keyof T]: T[K] extends V ? K : never }[keyof T];
    ```
46. У JS числовий ключ перетворюється на рядок (`obj[1]` — те саме, що `obj["1"]`), тому рядковий index signature приймає і числа
47. `number` (індекси) плюс імена всіх методів і властивостей `Array.prototype`: `"length"`, `"push"`, `"map"` тощо
48. У виразі це JS-оператор, що в рантаймі повертає рядок (`"number"`, `"object"`…) і звужує тип; у позиції типу — оператор TS, що під час компіляції повертає тип значення і зникає після компіляції
49. TS-`typeof` працює лише з іменами (і доступом через крапку): він бере вже відомий тип змінної, а не обчислює вирази; для результату виклику є `ReturnType<typeof f>`
50. Тип ключів виводиться з реального об’єкта в коді, тож при додаванні чи видаленні властивості тип змінюється автоматично, без ручного дублювання union
