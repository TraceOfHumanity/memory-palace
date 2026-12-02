# TypeScript: type assertions — `as`, `!`, `as unknown as`, definite assignment

**Type assertion** (твердження типу) — спосіб сказати компілятору: «я знаю тип цього виразу краще за тебе». TS приймає твердження на віру і нічого не перевіряє в рантаймі. Це не приведення типу (cast) у сенсі C чи Java: значення не змінюється, змінюється лише те, що про нього думає компілятор. Тому кожне `as` — потенційне місце, де типи брешуть.

Пов'язані нотатки: [TypeScript — зміст](TypeScript%20—%20зміст.md), [satisfies.md](satisfies.md), [narrowing-and-type-guards.md](narrowing-and-type-guards.md), [basic-types.md](basic-types.md), [const-assertions.md](const-assertions.md), [classes.md](classes.md).

Під прикладами коду стоїть блок результатів: `ім'я: тип` — тип, який виводить компілятор; `✗ рядок N, TSxxxx` — помилка компілятора в рядку N блоку; `▶` — те, що програма друкує в консоль.

---

## 1. Синтаксис `as`

```ts
const input = document.getElementById("name") as HTMLInputElement;
const v = input.value;
const el = document.getElementById("name");
```

```text
v: string
el: HTMLElement | null
```

`getElementById` повертає `HTMLElement | null`: TS не знає, що в HTML там саме `<input>`. Твердження `as HTMLInputElement` звужує тип — і заодно прибирає `null`. Якщо елемента немає або це `<div>`, програма впаде в рантаймі, а компілятор не попередить.

Старий синтаксис — кутові дужки `<HTMLInputElement>expr` — працює так само, але не в `.tsx` (конфліктує з JSX), тому зараз пишуть лише `as`.

```ts
const n = (JSON.parse("1") as number) + 1;
const m = (<number>JSON.parse("2")) + 1;
```

Згенерований JS:

```js
const n = JSON.parse("1") + 1;
const m = JSON.parse("2") + 1;
```

У згенерованому JS від тверджень нічого не лишилось.

## 2. Які твердження дозволені

TS не дозволяє будь-що: тип виразу і тип у `as` мусять **перетинатися** — один мусить бути присвоюваним в інший (вгору або вниз по ієрархії).

```ts
const a = "hello" as string;
const b = "hello" as "hello" | "bye";
const c = ("x" as string) as "x";
const d = "hello" as number;
const e = { x: 1 } as { x: number; y: number };
const f = { x: 1 } as { y: number };
```

```text
✗ рядок 4, TS2352: Conversion of type 'string' to type 'number' may be a mistake because neither type sufficiently overlaps with the other. If this was intentional, convert the expression to 'unknown' first.
✗ рядок 6, TS2352: Conversion of type '{ x: number; }' to type '{ y: number; }' may be a mistake because neither type sufficiently overlaps with the other. If this was intentional, convert the expression to 'unknown' first.
```

- **Розширення** (`"hello" as string`) — завжди безпечне, це просто «забути» точність.
- **Звуження** (`string as "x"`, `{ x } as { x; y }`) — дозволене, але небезпечне: TS вірить, що там вужчий тип.
- **Несумісні типи** (`string as number`) — помилка: «перетворення може бути помилкою, бо типи недостатньо перетинаються».

### 2.1. Подвійне твердження: `as unknown as T`

Якщо дуже треба, перевірку можна обійти через верхній тип: будь-що можна стверджувати в `unknown`, а з `unknown` — у будь-що.

```ts
const n = "hello" as unknown as number;
console.log(typeof n, n);
```

```text
▶ string hello
```

Це повне вимкнення типобезпеки в одному місці. Легітимні випадки — тести (моки), низькорівневі адаптери, обхід недосконалих типів бібліотек. У звичайному коді `as unknown as` — запах.

## 3. Чому `as` небезпечний

```ts
type User = { name: string; age: number };
const u = { name: "Ann" } as User;
console.log(u.age.toFixed(1));
```

```text
▶ Uncaught TypeError: Cannot read properties of undefined (reading 'toFixed')
```

Тип каже `age: number`, а насправді `undefined`, і `.toFixed` падає. Порівняй з анотацією та `satisfies`, які такий об'єкт **не пропустили** б ([satisfies.md](satisfies.md)):

```ts
type User = { name: string; age: number };
const a: User = { name: "Ann" };
const b = { name: "Ann" } satisfies User;
const c = { name: "Ann" } as User;
```

```text
✗ рядок 2, TS2741: Property 'age' is missing in type '{ name: string; }' but required in type 'User'.
✗ рядок 3, TS1360: Type '{ name: string; }' does not satisfy the expected type 'User'.
```

Ще одна різниця: `as` вимикає перевірку **зайвих** властивостей:

```ts
type Point = { x: number; y: number };
const p1: Point = { x: 1, y: 2, z: 3 };
const p2 = { x: 1, y: 2, z: 3 } as Point;
```

```text
✗ рядок 2, TS2353: Object literal may only specify known properties, and 'z' does not exist in type 'Point'.
```

## 4. Non-null assertion `!`

Постфіксний `!` — коротке твердження «тут не `null` і не `undefined`»: `x!` має тип `NonNullable<typeof x>`.

```ts
function f(map: Map<string, number[]>) {
  const list = map.get("a");
  const sure = map.get("a")!;
  sure.push(1);
}
const btn = document.querySelector("button")!;
```

```text
list: number[] | undefined
sure: number[]
btn: HTMLButtonElement
```

Як і `as`, `!` нічого не перевіряє: якщо значення таки `null`, буде `TypeError`.

```ts
const m = new Map<string, number>();
try {
  const v = m.get("missing")!;
  console.log(v.toFixed(2));
} catch (e) {
  console.log((e as Error).message);
}
```

```text
▶ Cannot read properties of undefined (reading 'toFixed')
```

Безпечніші альтернативи: перевірка (`if (v === undefined) throw ...`), `??` з дефолтом, optional chaining `?.`.

```ts
function f(m: Map<string, number>) {
  const v = m.get("a");
  if (v === undefined) throw new Error("missing a");
  const ok = v;
  const withDefault = m.get("b") ?? 0;
}
```

```text
ok: number
withDefault: number
```

## 5. Definite assignment assertion `!:`

Інша форма `!` — у **оголошенні**: «ця змінна/поле буде ініціалізоване до використання, хоч ти цього і не бачиш».

```ts
let token: string;
function init() {
  token = "abc";
}
init();
console.log(token.length);
let token2!: string;
function init2() {
  token2 = "abc";
}
init2();
console.log(token2.length);
```

```text
✗ рядок 6, TS2454: Variable 'token' is used before being assigned.
```

TS аналізує потік керування лише в межах функції і не знає, що `init()` присвоює змінну. `let token2!: string` вимикає перевірку «використання до присвоєння».

У класах із `strictPropertyInitialization` поле без ініціалізатора — помилка, якщо його не присвоєно в конструкторі. `!:` каже «його присвоїть хтось інший» (фреймворк, метод `init`, декоратор):

```ts
class Component {
  el: HTMLElement;
  ref!: HTMLElement;
  mount(el: HTMLElement) {
    this.el = el;
    this.ref = el;
  }
}
```

```text
✗ рядок 2, TS2564: Property 'el' has no initializer and is not definitely assigned in the constructor.
```

Детально про ініціалізацію полів — [classes.md](classes.md).

## 6. `as const` — особливе твердження

`as const` виглядає як `as`, але працює протилежно: він не «бреше», а **звужує** тип до точного типу літерала, який і так є правдою ([const-assertions.md](const-assertions.md)). Тому він безпечний.

```ts
const a = ["x", 1] as const;
const b = ["x", 1] as [string, number];
const c = ["x", 1] as [number, string];
```

```text
a: readonly ["x", 1]
b: [string, number]
✗ рядок 3, TS2352: Conversion of type '[string, number]' to type '[number, string]' may be a mistake because neither type sufficiently overlaps with the other. If this was intentional, convert the expression to 'unknown' first.
```

## 7. Коли твердження доречні

| Ситуація | Чому TS не знає сам | Краща альтернатива, якщо є |
|---|---|---|
| DOM-елементи (`getElementById`) | TS не бачить HTML | `instanceof HTMLInputElement` |
| Відповідь `fetch().json()` | `any`/`unknown` з мережі | валідація (zod, предикат) |
| Значення з `Map.get` після `has` | `has` не звужує `get` | одна змінна + перевірка `undefined` |
| Ініціалізація ззовні (фреймворк) | TS не бачить, хто присвоює | `!:` у класі |
| Тести, моки | потрібен частковий об'єкт | `Partial<T>`, фабрики |
| Тип у generic-функції не виражається | система типів не може довести | ізолювати `as` у маленькій функції з правильною сигнатурою |

```ts
function f(e: Element | null) {
  if (e instanceof HTMLInputElement) {
    const v = e.value;
  }
}
function g(m: Map<string, number>) {
  if (m.has("a")) {
    const v = m.get("a");
  }
}
```

```text
v: string
v: number | undefined
```

`Map.has` не звужує `Map.get` — тип лишається `number | undefined`. Саме тут люди найчастіше пишуть `m.get("a")!`, хоча надійніше отримати значення один раз і перевірити на `undefined`.

## 8. `as` всередині generic-функцій

Іноді система типів не може довести те, що очевидно людині, і `as` неминучий. Правило: **ховати** твердження всередині функції з чесною сигнатурою, щоб зовнішній код лишався безпечним.

```ts
function keys<T extends object>(obj: T): (keyof T)[] {
  return Object.keys(obj) as (keyof T)[];
}
const k = keys({ a: 1, b: 2 });
```

```text
k: ("a" | "b")[]
```

`Object.keys` навмисно повертає `string[]`: через структурну типізацію в об'єкті можуть бути зайві властивості, яких немає в типі. Тому навіть тут `as` — компроміс: `keys(objWithExtraProps)` поверне більше ключів, ніж каже тип.

```ts
function keys<T extends object>(obj: T): (keyof T)[] {
  return Object.keys(obj) as (keyof T)[];
}
type P = { x: number };
const withExtra = { x: 1, y: 2 };
const p: P = withExtra;
console.log(keys(p));
```

```text
▶ [ 'x', 'y' ]
```

## 9. Кілька способів зрозуміти

| Модель | Що вона пояснює |
|---|---|
| **Підпис «я відповідаю»** | `as` — розписка програміста, компілятор знімає з себе відповідальність |
| **Не перетворення, а перейменування** | значення в рантаймі не змінюється, змінюється лише тип |
| **Рух по ієрархії** | вгору (розширення) безпечно, вниз (звуження) — на твою відповідальність, вбік — заборонено без `unknown` |
| **Перевірка проти віри** | `if`/`instanceof`/предикат — доказ; `as`/`!` — віра |

### Ключовий приклад: отримати дані з `fetch`

```ts
type User = { id: number; name: string };
```

**Спосіб 1 — `as`.** Коротко, але жодної гарантії:

```ts
type User = { id: number; name: string };
async function load1(): Promise<User> {
  const res = await fetch("/api/user");
  return (await res.json()) as User;
}
```

**Спосіб 2 — анотація.** Виглядає безпечніше, але насправді те саме: `res.json()` повертає `any`, а `any` присвоюється куди завгодно без перевірки:

```ts
type User = { id: number; name: string };
async function load2(): Promise<User> {
  const res = await fetch("/api/user");
  const data: User = await res.json();
  return data;
}
```

**Спосіб 3 — `unknown` + предикат.** Справжня перевірка в рантаймі:

```ts
type User = { id: number; name: string };
function isUser(v: unknown): v is User {
  return typeof v === "object" && v !== null && "id" in v && typeof v.id === "number" && "name" in v && typeof v.name === "string";
}
async function load3(): Promise<User> {
  const res = await fetch("/api/user");
  const data: unknown = await res.json();
  if (!isUser(data)) throw new Error("bad payload");
  return data;
}
```

**Спосіб 4 — assertion-функція.** Те саме, але лінійно, без `if` ([narrowing-and-type-guards.md](narrowing-and-type-guards.md)):

```ts
type User = { id: number; name: string };
function assertUser(v: unknown): asserts v is User {
  if (typeof v !== "object" || v === null || !("id" in v) || !("name" in v)) throw new Error("bad payload");
}
async function load4(): Promise<User> {
  const data: unknown = await (await fetch("/api/user")).json();
  assertUser(data);
  return data;
}
```

Висновок: способи 1 і 2 — це віра, способи 3 і 4 — перевірка. На межі програми (мережа, `localStorage`, `JSON.parse`) потрібна перевірка.

## 10. Типові помилки

| Помилка | Чому так | Як правильно |
|---|---|---|
| `as` для «перевірки» відповідності | `as` не перевіряє відсутні поля | анотація або `satisfies` |
| `x!` «бо тут точно є» | у рантаймі може не бути | перевірка або `??` |
| `as unknown as T` щоб «прибрати червоне» | повне вимкнення перевірки | виправити тип або ізолювати в адаптері |
| `const x: T = await res.json()` вважається безпечним | `any` присвоюється без перевірки | `unknown` + валідація |
| `as` у кожному місці використання | помилки розповзаються | одна функція з чесною сигнатурою |
| `<T>expr` у `.tsx` | конфліктує з JSX | `expr as T` |
| `!:` для поля, яке ніхто не ініціалізує | `undefined` у рантаймі | ініціалізатор або присвоєння в конструкторі |
| Думати, що `Map.has` звужує `get` | це різні виклики | `const v = m.get(k); if (v !== undefined)` |

## 11. Шпаргалка

- `expr as T` — твердження; дозволене, якщо `T` і тип `expr` перетинаються.
- `expr as unknown as T` — обхід будь-яких обмежень (уникати).
- `x!` — прибрати `null | undefined` з типу; `let x!: T` / `field!: T` — «ініціалізовано деінде».
- `as const` — безпечне звуження до літералів.
- Твердження стираються: жодної перевірки в рантаймі.
- Перевага за безпекою: перевірка/предикат > `satisfies`/анотація > `as` > `as unknown as` / `any`.

---

## Задачі для закріплення

### Рівень 1. Синтаксис і правило перетину

**1.** Який тип має `x`?

```ts
const x = JSON.parse("1") as number;
```

**2.** Що скаже компілятор?

```ts
const x = "1" as number;
```

**3.** Що скаже компілятор?

```ts
const x = "1" as unknown as number;
```

**4.** Що скаже компілятор?

```ts
const x = 1 as 1 | 2;
```

**5.** Що скаже компілятор?

```ts
const x = (1 as number) as 5;
```

**6.** Що скаже компілятор?

```ts
type A = { a: number };
const x = { a: 1, b: 2 } as A;
```

**7.** Що скаже компілятор?

```ts
type A = { a: number; b: number };
const x = {} as A;
```

**8.** Що скаже компілятор?

```ts
type A = { a: number };
const x = { b: 1 } as A;
```

**9.** Що виведе програма?

```ts
const x = "42" as unknown as number;
console.log(x + 1);
```

**10.** Чим type assertion у TS відрізняється від приведення типу (cast) у C чи Java?

### Рівень 2. Наслідки тверджень

**11.** Що виведе програма?

```ts
type U = { name: string; tags: string[] };
const u = { name: "a" } as U;
console.log(u.tags?.length ?? "no tags");
```

**12.** Що виведе програма?

```ts
type U = { n: number };
const u = { n: "5" } as unknown as U;
console.log(u.n + 1);
```

**13.** Що скаже компілятор?

```ts
type P = { x: number };
const p = { x: 1, y: 2 } as P;
```

**14.** Що скаже компілятор?

```ts
type P = { x: number };
const p: P = { x: 1, y: 2 };
```

**15.** Який тип має `t`?

```ts
const t = [1, "a"] as [number, string];
```

**16.** Що скаже компілятор?

```ts
const t = [1, "a"] as [string, number];
```

**17.** Який тип має `el`?

```ts
const el = document.getElementById("x") as HTMLCanvasElement;
```

**18.** Що скаже компілятор?

```ts
const el = document.getElementById("x") as HTMLCanvasElement;
el.getContext("2d");
```

**19.** Що скаже компілятор?

```ts
const el = document.getElementById("x");
el.getContext("2d");
```

**20.** Чому розширення (`"a" as string`) безпечне, а звуження (`s as "a"`) — ні?

### Рівень 3. Non-null і definite assignment

**21.** Який тип має `v`?

```ts
declare const m: Map<string, number>;
const v = m.get("a")!;
```

**22.** Який тип має `v`?

```ts
declare const x: string | null | undefined;
const v = x!;
```

**23.** Що виведе програма?

```ts
const xs: number[] = [];
try {
  console.log(xs.find((x) => x > 0)!.toFixed());
} catch (e) {
  console.log((e as Error).constructor.name);
}
```

**24.** Який тип має `v`?

```ts
declare const m: Map<string, number>;
function f() {
  if (m.has("a")) {
    const v = m.get("a");
  }
}
```

**25.** Що скаже компілятор?

```ts
let x: number;
console.log(x);
```

**26.** Що скаже компілятор?

```ts
let x!: number;
console.log(x);
```

**27.** Що виведе програма?

```ts
let x!: number;
console.log(x);
```

**28.** Що скаже компілятор?

```ts
class A {
  v: number;
}
```

**29.** Що скаже компілятор?

```ts
class A {
  v!: number;
}
```

**30.** Що скаже компілятор?

```ts
class A {
  v: number;
  constructor() {
    this.init();
  }
  init() {
    this.v = 1;
  }
}
```

### Рівень 4. Альтернативи твердженням

**31.** Який тип має `v`?

```ts
function f(e: Element | null) {
  if (e instanceof HTMLInputElement) {
    const v = e;
  }
}
```

**32.** Який тип має `v`?

```ts
declare const m: Map<string, number>;
const v = m.get("a") ?? 0;
```

**33.** Який тип має `d`?

```ts
async function f() {
  const d = await (await fetch("/x")).json();
}
```

**34.** Що скаже компілятор?

```ts
async function f() {
  const d: unknown = await (await fetch("/x")).json();
  return d.id;
}
```

**35.** Що скаже компілятор?

```ts
async function f(): Promise<{ id: number }> {
  const d = await (await fetch("/x")).json();
  return d;
}
```

**36.** Який тип має `k`?

```ts
const k = Object.keys({ a: 1, b: 2 });
```

**37.** Який тип має `k`?

```ts
function keys<T extends object>(o: T) {
  return Object.keys(o) as (keyof T)[];
}
const k = keys({ a: 1, b: 2 });
```

**38.** Що виведе програма?

```ts
function keys<T extends object>(o: T) {
  return Object.keys(o) as (keyof T)[];
}
const full = { a: 1, b: 2 };
const part: { a: number } = full;
console.log(keys(part));
```

**39.** Який тип має `x`?

```ts
const x = ["a", 1] as const;
```

**40.** Чому `Object.keys(obj)` повертає `string[]`, а не `(keyof typeof obj)[]`?

### Рівень 5. Практика

**41.** Напишіть функцію `getInput(id: string): HTMLInputElement`, яка не використовує `as` і кидає помилку, якщо елемент відсутній або не є `<input>`.

**42.** Напишіть функцію `getOrThrow<K, V>(m: Map<K, V>, k: K): V` без `!` і `as`.

**43.** Напишіть типобезпечну функцію `entries<T extends object>(o: T)`, що повертає масив пар `[ключ, значення]` з типами з `T` (твердження ізолюйте всередині).

**44.** Перепишіть `const cfg = JSON.parse(text) as { port: number }` так, щоб у рантаймі перевірялось, що `port` — число.

**45.** Створіть мок `Partial`-об’єкта для тесту: функція `mock<T>(p: Partial<T>): T`, що ізолює твердження в одному місці.

**46.** Розташуйте від найбезпечнішого до найнебезпечнішого: `as T`, перевірка `instanceof`, `as unknown as T`, `satisfies T`.

**47.** Що станеться з виразом `x!` і `x as T` у згенерованому JS?

**48.** Чим `let x!: number` відрізняється від `x!` у виразі?

**49.** Чому `const data: User = await res.json()` не безпечніший за `as User`?

**50.** Коли `as` справді виправданий?

### Відповіді

1. `number`
2. Помилка `TS2352: Conversion of type 'string' to type 'number' may be a mistake because neither type sufficiently overlaps with the other. If this was intentional, convert the expression to 'unknown' first.`
3. Компілюється без помилок
4. Компілюється без помилок
5. Компілюється без помилок
6. Компілюється без помилок
7. Компілюється без помилок
8. Помилка `TS2352: Conversion of type '{ b: number; }' to type 'A' may be a mistake because neither type sufficiently overlaps with the other. If this was intentional, convert the expression to 'unknown' first.`
9. `421`
10. Твердження нічого не робить у рантаймі — значення не перетворюється і не перевіряється; змінюється лише тип, який бачить компілятор
11. `no tags`
12. `51`
13. Компілюється без помилок
14. Помилка `TS2353: Object literal may only specify known properties, and 'y' does not exist in type 'P'.`
15. `[number, string]`
16. Помилка `TS2352: Conversion of type '[number, string]' to type '[string, number]' may be a mistake because neither type sufficiently overlaps with the other. If this was intentional, convert the expression to 'unknown' first.`
17. `HTMLCanvasElement`
18. Компілюється без помилок
19. Рядок 2: `TS18047: 'el' is possibly 'null'.`; рядок 2: `TS2339: Property 'getContext' does not exist on type 'HTMLElement'.`
20. Розширення лише забуває точність: кожне значення вужчого типу є і в ширшому; звуження стверджує, що значення належить меншій множині, і це може бути неправдою
21. `number`
22. `string`
23. `TypeError`
24. `number | undefined`
25. Помилка `TS2454: Variable 'x' is used before being assigned.`
26. Компілюється без помилок
27. `undefined`
28. Помилка `TS2564: Property 'v' has no initializer and is not definitely assigned in the constructor.`
29. Компілюється без помилок
30. Помилка `TS2564: Property 'v' has no initializer and is not definitely assigned in the constructor.`
31. `HTMLInputElement`
32. `number`
33. `any`
34. Помилка `TS18046: 'd' is of type 'unknown'.`
35. Компілюється без помилок
36. `string[]`
37. `("b" | "a")[]`
38. `[ 'a', 'b' ]`. Тип каже `"a"[]`, але через структурну типізацію в об’єкті є і `b` — саме тому `Object.keys` повертає `string[]`
39. `readonly ["a", 1]`
40. Через структурну типізацію об’єкт може мати більше властивостей, ніж описано в його типі, тому TS не може обіцяти, що всі ключі — з `keyof`
41. Один із розв’язків:

    ```ts
    function getInput(id: string): HTMLInputElement {
      const el = document.getElementById(id);
      if (!(el instanceof HTMLInputElement)) throw new Error("no input #" + id);
      return el;
    }
    ```
42. Один із розв’язків:

    ```ts
    function getOrThrow<K, V>(m: Map<K, V>, k: K): V {
      const v = m.get(k);
      if (v === undefined) throw new Error("missing key");
      return v;
    }
    ```
43. Один із розв’язків:

    ```ts
    function entries<T extends object>(o: T) {
      return Object.entries(o) as { [K in keyof T]: [K, T[K]] }[keyof T][];
    }
    ```
44. Один із розв’язків:

    ```ts
    function parseCfg(text: string): { port: number } {
      const raw: unknown = JSON.parse(text);
      if (typeof raw === "object" && raw !== null && "port" in raw && typeof raw.port === "number") {
        return { port: raw.port };
      }
      throw new Error("invalid config");
    }
    ```
45. Один із розв’язків:

    ```ts
    function mock<T>(p: Partial<T>): T {
      return p as T;
    }
    ```
46. Перевірка `instanceof` → `satisfies T` → `as T` → `as unknown as T`
47. Обидва зникнуть повністю: у JS лишиться просто `x`
48. `let x!: number` — definite assignment assertion в оголошенні (вимикає перевірку використання до присвоєння); `x!` у виразі прибирає `null`/`undefined` з типу значення
49. `res.json()` повертає `any`, а `any` присвоюється в будь-який тип без перевірки, тож анотація тут нічого не перевіряє
50. Коли TS об’єктивно не може знати тип (DOM, дані з бібліотек без типів) або система типів не може довести коректну логіку; тоді твердження варто ізолювати в одній функції з чесною сигнатурою
