# TypeScript: розширення літералів і const assertions (`as const`)

Коли TS виводить тип зі значення, він часто **розширює** (widening) літерал до загального типу: `"GET"` → `string`, `[1, 2]` → `number[]`. `as const` вимикає розширення: значення отримує найвужчий можливий тип — літерали, `readonly`-властивості, `readonly`-кортежі. Ця нотатка пояснює, коли і чому відбувається розширення, як працює `as const`, і споріднені інструменти — `const`-параметри типу і `satisfies`.

Пов'язані нотатки: [TypeScript — зміст](TypeScript%20—%20зміст.md), [basic-types.md](basic-types.md), [enums.md](enums.md), [satisfies.md](satisfies.md), [typeof-and-keyof.md](typeof-and-keyof.md), [generics.md](generics.md).

Під прикладами коду стоїть блок результатів: `ім'я: тип` — тип, який виводить компілятор; `✗ рядок N, TSxxxx` — помилка компілятора в рядку N блоку; `▶` — те, що програма друкує в консоль.

---

## 1. Розширення (widening): що і коли

TS виводить тип, думаючи про те, **що потім можна буде покласти** в це місце.

```ts
const a = "hello";
let b = "hello";
const obj = { method: "GET", retries: 3 };
const arr = ["a", "b"];
const t = [1, "x"];
```

```text
a: "hello"
b: string
obj: { method: string; retries: number; }
arr: string[]
t: (string | number)[]
```

- `const a` ніколи не зміниться → тип `"hello"`.
- `let b` можна переприсвоїти будь-яким рядком → `string`.
- Властивості об'єкта змінювані навіть у `const`-змінній: `const` захищає лише **прив'язку** (binding), а не вміст. Тому `method: string`.
- Масив — змінювана колекція → `string[]`; кортеж не виводиться ніколи.

### 1.1. Наслідок: значення «не підходить» туди, куди мало б

```ts
type Method = "GET" | "POST";
function request(url: string, method: Method) {}
const options = { url: "/api", method: "GET" };
request(options.url, options.method);
```

```text
✗ рядок 4, TS2345: Argument of type 'string' is not assignable to parameter of type 'Method'.
```

`options.method` має тип `string`, а `string` ширший за `"GET" | "POST"`. Логічно все правильно, але тип загубив інформацію.

### 1.2. Літеральні типи, що «розширюються»

Тонкість: `const a = "hello"` дає не просто `"hello"`, а **widening literal type** — літерал, який розшириться, щойно потрапить у змінюване місце:

```ts
const a = "hello";
let b = a;
const c = a;
const box = { v: a };
const explicit: "hello" = "hello";
let d = explicit;
```

```text
b: string
c: "hello"
box: { v: string; }
d: "hello"
```

Літерал з явною анотацією (`explicit: "hello"`) — non-widening: він не розширюється.

## 2. `as const` на об'єкті

```ts
const options = { url: "/api", method: "GET", retry: { count: 3 } } as const;
options.method = "POST";
options.retry.count = 5;
```

```text
options: { readonly url: "/api"; readonly method: "GET"; readonly retry: { readonly count: 3; }; }
✗ рядок 2, TS2540: Cannot assign to 'method' because it is a read-only property.
✗ рядок 3, TS2540: Cannot assign to 'count' because it is a read-only property.
```

`as const` робить три речі одночасно і **рекурсивно**, на всіх рівнях вкладеності:

1. літерали не розширюються (`"GET"`, `3`);
2. усі властивості стають `readonly`;
3. масиви стають `readonly`-кортежами.

Тепер приклад з §1.1 компілюється:

```ts
type Method = "GET" | "POST";
function request(url: string, method: Method) {}
const options = { url: "/api", method: "GET" } as const;
request(options.url, options.method);
```

## 3. `as const` на масиві

```ts
const roles = ["admin", "user", "guest"] as const;
type Role = (typeof roles)[number];
roles.push("x");
const first = roles[0];
const len = roles.length;
```

```text
roles: readonly ["admin", "user", "guest"]
Role: "admin" | "user" | "guest"
first: "admin"
len: 3
✗ рядок 3, TS2339: Property 'push' does not exist on type 'readonly ["admin", "user", "guest"]'.
```

Це найпоширеніший патерн: **одне джерело правди** — масив значень існує в рантаймі (його можна перебрати, показати в списку, валідувати), а union-тип виводиться з нього автоматично. `T[number]` — індексний доступ «будь-яким числовим індексом», тобто union усіх елементів ([indexed-access-types.md](indexed-access-types.md)).

```ts
const roles = ["admin", "user", "guest"] as const;
type Role = (typeof roles)[number];
function isRole(s: string): s is Role {
  return (roles as readonly string[]).includes(s);
}
console.log(isRole("admin"), isRole("root"));
```

```text
▶ true false
```

Зверни увагу на `roles as readonly string[]`: `roles.includes(s)` з `s: string` не скомпілювався б, бо `includes` у кортежу літералів приймає лише ці літерали. Розширення через `as` до `readonly string[]` — безпечне (це вгору по ієрархії).

## 4. Замінник enum

```ts
const Direction = {
  Up: "UP",
  Down: "DOWN",
} as const;
type Direction = (typeof Direction)[keyof typeof Direction];
type DirectionKey = keyof typeof Direction;
function move(d: Direction) {
  return d;
}
console.log(move(Direction.Up), move("DOWN"));
```

```text
Direction: "UP" | "DOWN"
DirectionKey: "Up" | "Down"
▶ UP DOWN
```

Покроково: `typeof Direction` — тип об'єкта `{ readonly Up: "UP"; readonly Down: "DOWN" }`; `keyof` від нього — `"Up" | "Down"`; індексний доступ цим union — `"UP" | "DOWN"`. Детальне порівняння з `enum` — [enums.md](enums.md).

## 5. `as const` на окремих значеннях

```ts
let a = "x" as const;
let n = 42 as const;
const tuple = [1, 2] as const;
function pair() {
  return ["id", 7] as const;
}
const p = pair();
const [k, v] = pair();
const kk = k;
```

```text
a: "x"
n: 42
tuple: readonly [1, 2]
p: readonly ["id", 7]
kk: "id"
```

Останній приклад — частий практичний випадок: функція, що повертає кортеж (як `useState` у React). Без `as const` вона повертала б `(string | number)[]`, і деструктуризація втратила б типи позицій.

### 5.1. Обмеження

`as const` можна застосувати лише до **літералів** — рядкових, числових, булевих, масивів і об'єктів. До довільного виразу — ні:

```ts
const x = Math.random() as const;
const s = String(1) as const;
const cond = (Math.random() > 0.5 ? "a" : "b") as const;
const plain = Math.random() > 0.5 ? "a" : "b";
```

```text
plain: "a" | "b"
✗ рядок 1, TS1355: A 'const' assertions can only be applied to references to enum members, or string, number, boolean, array, or object literals.
✗ рядок 2, TS1355: A 'const' assertions can only be applied to references to enum members, or string, number, boolean, array, or object literals.
✗ рядок 3, TS1355: A 'const' assertions can only be applied to references to enum members, or string, number, boolean, array, or object literals.
```

Навіть умовний вираз з літералами в обох гілках не підходить. Втім, він і не потрібен: `const`-змінна з такого виразу вже має тип `"a" | "b"`. Окрім літералів, `as const` дозволений ще для посилань на члени enum.

## 6. `readonly` від `as const` — лише compile-time

```ts
const config = { debug: false } as const;
(config as { debug: boolean }).debug = true;
console.log(config.debug, Object.isFrozen(config));
```

```text
▶ true false
```

`as const` нічого не робить у рантаймі. Справжня незмінність — `Object.freeze` (і вона теж неглибока). Тип `Object.freeze` у TS повертає `Readonly<T>`, але **не** зберігає літерали для вкладених об'єктів:

```ts
const frozen = Object.freeze({ method: "GET", nested: { a: 1 } });
```

```text
frozen: { readonly method: "GET"; readonly nested: { a: number; }; }
```

## 7. `as const` проти `Readonly<T>` / `ReadonlyArray<T>`

| | `as const` | `Readonly<T>` |
|---|---|---|
| Де застосовується | до значення (виразу) | до типу |
| Глибина | рекурсивно, усі рівні | лише один рівень |
| Літерали | зберігає | не змінює типи властивостей |
| Масиви | стають `readonly`-кортежами | `ReadonlyArray<T>` лише через окремий тип |

```ts
type Conf = { tags: string[]; mode: string };
type R = Readonly<Conf>;
const c = { tags: ["a"], mode: "x" } as const;
```

```text
R: { readonly tags: string[]; readonly mode: string; }
c: { readonly tags: readonly ["a"]; readonly mode: "x"; }
```

## 8. `const`-параметри типу (TS 5.0)

Коли значення передається в generic-функцію, TS теж розширює літерали:

```ts
function routes<T extends readonly string[]>(paths: T) {
  return paths;
}
const r1 = routes(["/a", "/b"]);
function routesConst<const T extends readonly string[]>(paths: T) {
  return paths;
}
const r2 = routesConst(["/a", "/b"]);
```

```text
r1: string[]
r2: readonly ["/a", "/b"]
```

Модифікатор `const` перед параметром типу просить TS виводити `T` так, ніби аргумент написаний з `as const`. Викликачу не треба нічого писати. Обмеження впливає на `readonly`: з `readonly string[]` виходить readonly-кортеж. Зі змінюваним `string[]` TS (з версії 5.3) виводить змінюваний кортеж літералів — літерали зберігаються, а `readonly` ні:

```ts
function mutable<const T extends string[]>(paths: T) {
  return paths;
}
const r3 = mutable(["/a", "/b"]);
```

```text
r3: ["/a", "/b"]
```

## 9. `as const` + `satisfies`

`as const` фіксує літерали, але не перевіряє, що значення відповідає якомусь типу. `satisfies` перевіряє, не змінюючи виведений тип ([satisfies.md](satisfies.md)). Разом — найточніший опис конфігурації:

```ts
type Route = { path: `/${string}`; auth: boolean };
const routes = {
  home: { path: "/", auth: false },
  admin: { path: "/admin", auth: true },
} as const satisfies Record<string, Route>;
const p = routes.admin.path;
const bad = {
  home: { path: "home", auth: false },
} as const satisfies Record<string, Route>;
```

```text
p: "/admin"
✗ рядок 8, TS2322: Type '"home"' is not assignable to type '`/${string}`'.
```

## 10. Кілька способів зрозуміти

| Модель | Що вона пояснює |
|---|---|
| **Розширення — передбачення змін** | TS бере широкий тип там, де значення можна змінити; `as const` каже «не зміниться» |
| **`as const` — «заморозка» типу** | літерали + `readonly` на всіх рівнях; але лише в типах, не в рантаймі |
| **Значення як джерело типу** | масив/об'єкт існує в рантаймі, тип отримуємо `typeof` + `[number]`/`keyof` |
| **`const T` — `as const` на боці функції** | автор функції вирішує, що аргументи виводяться вузько |

### Ключовий приклад: список кольорів і тип кольору

Задача: є кольори `red`, `green`, `blue`; треба і масив для `<select>`, і тип `Color`.

**Спосіб 1 — два окремі описи** (дублювання, можуть розійтися):

```ts
type Color = "red" | "green" | "blue";
const colors: Color[] = ["red", "green", "blue"];
```

**Спосіб 2 — `as const` і виведення типу** (одне джерело правди):

```ts
const colors = ["red", "green", "blue"] as const;
type Color = (typeof colors)[number];
```

```text
Color: "red" | "green" | "blue"
```

**Спосіб 3 — об'єкт з метаданими** (коли кольорам потрібні підписи):

```ts
const colorLabels = { red: "Червоний", green: "Зелений", blue: "Синій" } as const;
type Color = keyof typeof colorLabels;
const label = colorLabels.red;
```

```text
Color: "red" | "green" | "blue"
label: "Червоний"
```

**Спосіб 4 — `satisfies`**, щоб перевірити, що підписи є рядками, і не втратити ключі:

```ts
const colorLabels = { red: "Червоний", green: "Зелений", blue: 3 } satisfies Record<string, string>;
```

```text
✗ рядок 1, TS2322: Type 'number' is not assignable to type 'string'.
```

## 11. Типові помилки

| Помилка | Чому так | Як правильно |
|---|---|---|
| Чекати літерал у `const obj = { m: "GET" }` | властивості розширюються | `as const` або анотація |
| Думати, що `as const` заморожує об'єкт | лише типи | `Object.freeze` |
| `roles.includes(someString)` на `as const`-кортежі | `includes` приймає лише літерали | `(roles as readonly string[]).includes(s)` або предикат |
| `as const` на виклику функції | лише для літералів | `as const` у самій функції або `const T` |
| `<const T>` з аргументом-змінною | `const` впливає лише на літерал у місці виклику | передавати літерал або `as const` у змінній |
| Передати `as const`-масив у функцію з параметром `string[]` | readonly не присвоюється в змінюваний | параметр `readonly string[]` |
| Дублювати union і масив значень | розходяться з часом | масив `as const` + `(typeof a)[number]` |

```ts
const xs = ["a", "b"] as const;
function takes(arr: string[]) {}
takes(xs);
function takesRo(arr: readonly string[]) {}
takesRo(xs);
```

```text
✗ рядок 3, TS2345: Argument of type 'readonly ["a", "b"]' is not assignable to parameter of type 'string[]'.
```

## 12. Шпаргалка

- `let` і властивості розширюються; `const`-змінна з примітивом — ні.
- `x as const` — літерали + `readonly` рекурсивно; масив → `readonly`-кортеж.
- `(typeof arr)[number]` — union елементів; `(typeof obj)[keyof typeof obj]` — union значень; `keyof typeof obj` — union ключів.
- `as const` лише на літералах; у рантаймі нічого не робить.
- `<const T extends readonly unknown[]>` — `as const` для аргументів generic-функції; зі змінюваним обмеженням — кортеж літералів без `readonly`.
- `as const satisfies Type` — вузькі типи + перевірка.
- Параметри, що приймають `as const`-значення, мають бути `readonly`.

---

## Задачі для закріплення

### Рівень 1. Розширення

**1.** Який тип має `x`?

```ts
const x = true;
```

**2.** Який тип має `x`?

```ts
let x = true;
```

**3.** Який тип має `o`?

```ts
const o = { a: 1, b: "s", c: false };
```

**4.** Який тип має `y`?

```ts
const x = 10;
let y = x;
```

**5.** Який тип має `y`?

```ts
const x: 10 = 10;
let y = x;
```

**6.** Який тип має `xs`?

```ts
const xs = [1, 2, 3];
```

**7.** Що скаже компілятор?

```ts
type M = "a" | "b";
const o = { m: "a" };
const m: M = o.m;
```

**8.** Який тип має `o`?

```ts
const o = { m: "a" as const, n: "b" };
```

**9.** Який тип має `r`?

```ts
function f() {
  return { kind: "circle", r: 1 };
}
const r = f();
```

**10.** Чому `const obj = { a: 1 }` має тип `{ a: number }`, а не `{ a: 1 }`?

### Рівень 2. as const

**11.** Який тип має `o`?

```ts
const o = { a: 1, b: ["x", "y"] } as const;
```

**12.** Що скаже компілятор?

```ts
const o = { a: { b: 1 } } as const;
o.a.b = 2;
```

**13.** Який тип має `t`?

```ts
const t = [1, "a", true] as const;
```

**14.** Який тип має `L`?

```ts
const t = ["a", "b", "c"] as const;
type L = (typeof t)["length"];
```

**15.** Який тип має `U`?

```ts
const t = ["a", "b", "c"] as const;
type U = (typeof t)[number];
```

**16.** Який тип має `V`?

```ts
const o = { x: "X", y: "Y" } as const;
type V = (typeof o)[keyof typeof o];
```

**17.** Що скаже компілятор?

```ts
const v = Date.now() as const;
```

**18.** Що скаже компілятор?

```ts
declare const flag: boolean;
const v = (flag ? 1 : 2) as const;
```

**19.** Що виведе програма?

```ts
const o = { a: 1 } as const;
(o as { a: number }).a = 2;
console.log(o.a);
```

**20.** Який тип має `k`?

```ts
function useToggle() {
  return [false, () => {}] as const;
}
const [k, toggle] = useToggle();
const kk = k;
```

### Рівень 3. readonly і сумісність

**21.** Що скаже компілятор?

```ts
const xs = [1, 2] as const;
function sum(a: number[]) {}
sum(xs);
```

**22.** Що скаже компілятор?

```ts
const xs = [1, 2] as const;
function sum(a: readonly number[]) {}
sum(xs);
```

**23.** Що скаже компілятор?

```ts
const roles = ["a", "b"] as const;
declare const s: string;
roles.includes(s);
```

**24.** Що скаже компілятор?

```ts
const roles = ["a", "b"] as const;
declare const s: string;
(roles as readonly string[]).includes(s);
```

**25.** Який тип має `f`?

```ts
const f = Object.freeze({ a: 1, n: { b: 2 } });
```

**26.** Який тип має `f`?

```ts
const f = Object.freeze(["a", "b"]);
```

**27.** Який тип має `R`?

```ts
type R = Readonly<{ a: number; n: { b: number } }>;
```

**28.** Що скаже компілятор?

```ts
type R = Readonly<{ n: { b: number } }>;
declare const r: R;
r.n.b = 1;
```

**29.** Що скаже компілятор?

```ts
const p = [1, 2] as const;
const q: [number, number] = p;
```

**30.** Чим `as const` відрізняється від `Readonly<T>` за глибиною?

### Рівень 4. const-параметри типу і satisfies

**31.** Який тип має `r`?

```ts
function f<T>(x: T) {
  return x;
}
const r = f({ a: "x" });
```

**32.** Який тип має `r`?

```ts
function f<const T>(x: T) {
  return x;
}
const r = f({ a: "x" });
```

**33.** Який тип має `r`?

```ts
function f<const T extends readonly string[]>(x: T) {
  return x;
}
const r = f(["a", "b"]);
```

**34.** Який тип має `r`?

```ts
function f<const T extends string[]>(x: T) {
  return x;
}
const r = f(["a", "b"]);
```

**35.** Який тип має `r`?

```ts
function f<const T extends readonly string[]>(x: T) {
  return x;
}
const arr = ["a", "b"];
const r = f(arr);
```

**36.** Який тип має `p`?

```ts
const c = { port: 80, host: "x" } satisfies Record<string, string | number>;
const p = c.port;
```

**37.** Який тип має `p`?

```ts
const c: Record<string, string | number> = { port: 80, host: "x" };
const p = c.port;
```

**38.** Що скаже компілятор?

```ts
const c = { port: "80" } as const satisfies { port: number };
```

**39.** Який тип має `m`?

```ts
const c = { mode: "dev" } as const satisfies { mode: string };
const m = c.mode;
```

**40.** Навіщо поєднувати `as const` і `satisfies`?

### Рівень 5. Практика

**41.** Створіть масив `SIZES` зі значеннями `"s"`, `"m"`, `"l"` і тип `Size`, виведений з нього.

**42.** Напишіть предикат `isSize(v: string): v is Size` для масиву з попередньої задачі без `any`.

**43.** Напишіть функцію `tuple(...args)`, яка повертає аргументи як readonly-кортеж літеральних типів (без `as const` у місці виклику).

**44.** Опишіть об’єкт `HTTP` з кодами `ok: 200`, `notFound: 404` і тип `HttpCode`, що є union значень.

**45.** Опишіть конфіг `routes` (ключ → `{ path: string }`), щоб перевірялась форма, а `routes.home.path` мав тип літерала.

**46.** Напишіть функцію `pick` (`keys` — масив ключів, переданий як літерал), яка повертає об’єкт лише з цими ключами, з точним типом результату.

**47.** Що виведе програма?

```ts
function pick<T extends object, const K extends readonly (keyof T)[]>(obj: T, keys: K) {
  const out = {} as Pick<T, K[number]>;
  for (const k of keys) out[k] = obj[k];
  return out;
}
console.log(pick({ a: 1, b: "x", c: true }, ["a", "c"]));
```

**48.** Чому функція, що повертає кортеж для деструктуризації, зазвичай пише `return [...] as const`?

**49.** Що повертає `typeof` у `(typeof roles)[number]` — значення чи тип?

**50.** Які три зміни робить `as const` з об’єктним літералом?

### Відповіді

1. `true`
2. `boolean`
3. `{ a: number; b: string; c: boolean; }`
4. `number`
5. `10`
6. `number[]`
7. Помилка `TS2322: Type 'string' is not assignable to type 'M'.`
8. `{ m: "a"; n: string; }`
9. `{ kind: string; r: number; }`
10. `const` забороняє лише переприсвоєння змінної; властивість `a` можна змінити (`obj.a = 2`), тому TS розширює її тип
11. `{ readonly a: 1; readonly b: readonly ["x", "y"]; }`
12. Помилка `TS2540: Cannot assign to 'b' because it is a read-only property.`
13. `readonly [1, "a", true]`
14. `3`
15. `"a" | "b" | "c"`
16. `"X" | "Y"`
17. Помилка `TS1355: A 'const' assertions can only be applied to references to enum members, or string, number, boolean, array, or object literals.`
18. Помилка `TS1355: A 'const' assertions can only be applied to references to enum members, or string, number, boolean, array, or object literals.`
19. `2`
20. `false`
21. Помилка `TS2345: Argument of type 'readonly [1, 2]' is not assignable to parameter of type 'number[]'.`
22. Компілюється без помилок
23. Помилка `TS2345: Argument of type 'string' is not assignable to parameter of type '"a" | "b"'.`
24. Компілюється без помилок
25. `{ readonly a: 1; readonly n: { b: number; }; }`
26. `readonly string[]`
27. `{ readonly a: number; readonly n: { b: number; }; }`
28. Компілюється без помилок
29. Помилка `TS4104: The type 'readonly [1, 2]' is 'readonly' and cannot be assigned to the mutable type '[number, number]'.`
30. `as const` діє рекурсивно на всі рівні вкладеності і зберігає літерали; `Readonly<T>` робить `readonly` лише властивості першого рівня і не змінює їхні типи
31. `{ a: string; }`
32. `{ readonly a: "x"; }`
33. `readonly ["a", "b"]`
34. `["a", "b"]`
35. `string[]`. `const`-параметр впливає лише на літерал, написаний прямо в аргументі; змінна `arr` уже має виведений тип `string[]`
36. `number`
37. `string | number`
38. Помилка `TS2322: Type 'string' is not assignable to type 'number'.`
39. `"dev"`
40. `as const` зберігає найвужчі типи (літерали, readonly), а `satisfies` перевіряє відповідність потрібному типу без розширення — отримуємо і точність, і перевірку
41. Один із розв’язків:

    ```ts
    const SIZES = ["s", "m", "l"] as const;
    type Size = (typeof SIZES)[number];
    ```
42. Один із розв’язків:

    ```ts
    const SIZES = ["s", "m", "l"] as const;
    type Size = (typeof SIZES)[number];
    function isSize(v: string): v is Size {
      return (SIZES as readonly string[]).includes(v);
    }
    ```
43. Один із розв’язків:

    ```ts
    function tuple<const T extends readonly unknown[]>(...args: T): T {
      return args;
    }
    ```
44. Один із розв’язків:

    ```ts
    const HTTP = { ok: 200, notFound: 404 } as const;
    type HttpCode = (typeof HTTP)[keyof typeof HTTP];
    ```
45. Один із розв’язків:

    ```ts
    const routes = {
      home: { path: "/" },
      about: { path: "/about" },
    } as const satisfies Record<string, { path: string }>;
    ```
46. Один із розв’язків:

    ```ts
    function pick<T extends object, const K extends readonly (keyof T)[]>(obj: T, keys: K): Pick<T, K[number]> {
      const out = {} as Pick<T, K[number]>;
      for (const k of keys) out[k] = obj[k];
      return out;
    }
    ```
47. `{ a: 1, c: true }`
48. Без `as const` масив виводиться як `(A | B)[]` і деструктуризація дає union для кожної змінної; `as const` зберігає тип кожної позиції
49. Тип: це оператор простору типів, який бере тип змінної `roles`; потім індексний доступ `[number]` дає union типів її елементів
50. Літерали не розширюються, усі властивості стають `readonly`, масиви стають `readonly`-кортежами — рекурсивно на всіх рівнях
