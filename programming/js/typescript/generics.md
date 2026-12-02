# TypeScript: generics — типи з параметрами

Generic (узагальнення) — функція, тип, інтерфейс чи клас з **параметром типу**: `function first<T>(xs: T[]): T`. Параметр типу — це «змінна» на рівні типів. Її значення (конкретний тип) підставляється при кожному використанні, явно або через виведення. Generics дозволяють написати один код для багатьох типів і при цьому **зберегти зв'язок** між типами входу і виходу, який `any` знищує.

Пов'язані нотатки: [TypeScript — зміст](TypeScript%20—%20зміст.md), [functions.md](functions.md), [typeof-and-keyof.md](typeof-and-keyof.md), [conditional-types.md](conditional-types.md), [utility-types.md](utility-types.md), [classes.md](classes.md), [type-compatibility-and-variance.md](type-compatibility-and-variance.md).

Під прикладами коду стоїть блок результатів: `ім'я: тип` — тип, який виводить компілятор; `✗ рядок N, TSxxxx` — помилка компілятора в рядку N блоку; `▶` — те, що програма друкує в консоль.

---

## 1. Проблема, яку розв'язують generics

```ts
function firstNumber(xs: number[]): number {
  return xs[0];
}
function firstAny(xs: any[]): any {
  return xs[0];
}
const a = firstAny(["x"]);
a.toFixed();
function first<T>(xs: T[]): T {
  return xs[0];
}
const s = first(["x", "y"]);
const n = first([1, 2]);
s.toFixed();
```

```text
a: any
s: string
n: number
✗ рядок 14, TS2551: Property 'toFixed' does not exist on type 'string'. Did you mean 'fixed'?
```

- Конкретний тип (`number[]`) — працює лише для одного типу; для рядків довелося б дублювати.
- `any` — працює для всього, але **розриває зв'язок**: результат `any`, і помилка `a.toFixed()` на рядку не помічена.
- Generic `<T>` — один код, і тип результату **пов'язаний** з типом аргументу.

## 2. Параметр типу: синтаксис і стирання

```ts
function identity<T>(value: T): T {
  return value;
}
const arrow = <T,>(value: T): T => value;
type Box<T> = { value: T };
interface Pair<A, B> {
  first: A;
  second: B;
}
class Container<T> {
  constructor(public value: T) {}
}
```

- Параметри типу пишуться в кутових дужках після імені. Конвенція — одна велика літера (`T`, `U`, `K`, `V`), але для складних типів краще осмислені імена (`TItem`, `TKey`).
- У стрілочній функції в `.tsx` треба `<T,>` (кома), бо `<T>` парсер прийме за JSX-тег.
- Як і всі типи, параметри **стираються**: у рантаймі немає `T`. Не можна написати `new T()`, `typeof x === T` чи `x instanceof T`.

```ts
function create<T>(): T {
  return new T();
}
function createFrom<T>(C: new () => T): T {
  return new C();
}
```

```text
✗ рядок 2, TS2693: 'T' only refers to a type, but is being used as a value here.
```

Якщо в рантаймі потрібен «тип», його передають **значенням** — конструктором, фабрикою, схемою.

## 3. Як TS виводить параметр типу

При виклику без явних аргументів типу TS **зіставляє** типи аргументів з типами параметрів і збирає «кандидатів» для кожного `T`.

```ts
function pair<A, B>(a: A, b: B): [A, B] {
  return [a, b];
}
const p = pair(1, "x");
function same<T>(a: T, b: T): T {
  return a;
}
const u = same(1, 2);
const bad = same(1, "x");
```

```text
p: [number, string]
u: 1 | 2
✗ рядок 9, TS2345: Argument of type '"x"' is not assignable to parameter of type '1'.
```

### 3.1. Кілька кандидатів

Коли `T` зустрічається в кількох позиціях, TS збирає кандидатів з кожної. Літерали одного примітиву він об'єднує: для `same(1, 2)` вийшло `1 | 2`. Але кандидатів з різних «сімей» (`1` і `"x"`) він в union **не** об'єднує: обирається перший кандидат (`1`), і другий аргумент не підходить. Щоб дозволити union — вкажи явно:

```ts
function same<T>(a: T, b: T): T {
  return a;
}
const ok = same<number | string>(1, "x");
const arr = [1, "x"];
function firstOf<T>(xs: T[]): T {
  return xs[0];
}
const f = firstOf(arr);
```

```text
ok: string | number
f: string | number
```

### 3.2. Літерали: коли зберігаються

```ts
function id<T>(x: T): T {
  return x;
}
function wrap<T>(x: T): { v: T } {
  return { v: x };
}
function lit<T extends string>(x: T): T {
  return x;
}
const a = id("a");
const b = wrap("a");
const c = lit("a");
let d = id("a");
```

```text
a: "a"
b: { v: string; }
c: "a"
d: string
```

Правило: літерал (`"a"`) для параметра типу зберігається, якщо

- параметр має обмеження з примітивом (`T extends string`), **або**
- `T` стоїть на верхньому рівні типу результату (`(x: T): T`).

Інакше (як у `wrap`) літерал розширюється. А `let d` розширює вже готовий тип — так само, як `let d = "a"`.

### 3.3. Виведення через колбеки (контекстна типізація)

TS виводить у кілька проходів: спочатку з аргументів, що не залежать від контексту, потім типізує колбеки, потім виводить те, що залежить від результатів колбеків.

```ts
function map<T, U>(xs: T[], f: (x: T) => U): U[] {
  return xs.map(f);
}
const lens = map(["a", "bb"], (s) => s.length);
function pipe<A, B, C>(a: A, ab: (a: A) => B, bc: (b: B) => C): C {
  return bc(ab(a));
}
const r = pipe("5", Number, (n) => n * 2);
```

```text
lens: number[]
r: number
```

`s` отримав тип `string` з першого аргументу, а `U` — з результату колбека. У `pipe` інформація протікає зліва направо: `A = string` → `B = number` → `C = number`.

### 3.4. Явні аргументи типу і часткове виведення

Можна вказати всі аргументи типу явно, але **не частину** з них: якщо вказано хоч один, решта береться з дефолтів, а не виводиться.

```ts
function convert<From, To>(x: From, f: (x: From) => To): To {
  return f(x);
}
const a = convert<string, number>("1", Number);
const b = convert<string>("1", Number);
```

```text
a: number
✗ рядок 5, TS2558: Expected 2 type arguments, but got 1.
```

Обхід — карування (функція повертає функцію) або дефолти параметрів типу.

### 3.5. `NoInfer` (TS 5.4)

Іноді параметр **не повинен** бути джерелом виведення. Класичний приклад — значення за замовчуванням, яке має бути одним з допустимих:

```ts
function choose<T extends string>(options: T[], initial: T) {
  return initial;
}
const c1 = choose(["a", "b"], "c");
function chooseSafe<T extends string>(options: T[], initial: NoInfer<T>) {
  return initial;
}
const c2 = chooseSafe(["a", "b"], "c");
```

```text
c1: "a" | "b" | "c"
✗ рядок 8, TS2345: Argument of type '"c"' is not assignable to parameter of type '"a" | "b"'.
```

Без `NoInfer` кандидатом для `T` став і `"c"`, тож `T = "a" | "b" | "c"`. `NoInfer<T>` вимикає виведення з цієї позиції: `T` виводиться лише з `options`.

## 4. Обмеження: `T extends ...`

Без обмежень про `T` нічого не відомо — можна робити лише те, що можна з `unknown`. Обмеження каже: «`T` — будь-який тип, але **підтип** ось цього».

```ts
function len<T>(x: T) {
  return x.length;
}
function len2<T extends { length: number }>(x: T) {
  return x.length;
}
len2("abc");
len2([1, 2]);
len2(5);
```

```text
✗ рядок 2, TS2339: Property 'length' does not exist on type 'T'.
✗ рядок 9, TS2345: Argument of type 'number' is not assignable to parameter of type '{ length: number; }'.
```

`extends` тут означає «присвоюваний у», а не наслідування класів. У моделі множин: `T ⊆ { length: number }`.

### 4.1. Обмеження через інший параметр: `K extends keyof T`

```ts
function get<T, K extends keyof T>(obj: T, key: K): T[K] {
  return obj[key];
}
const user = { name: "Ann", age: 30 };
const n = get(user, "name");
const a = get(user, "age");
get(user, "email");
```

```text
n: string
a: number
✗ рядок 7, TS2345: Argument of type '"email"' is not assignable to parameter of type '"name" | "age"'.
```

`T[K]` — indexed access type ([indexed-access-types.md](indexed-access-types.md)): тип властивості `K` у `T`. Це найпоширеніший практичний generic-патерн.

### 4.2. Пастка: обмеження — не тип

`T extends string` не означає, що `T = string`: `T` може бути вужчим (`"a"`). Тому повертати «просто рядок» як `T` не можна:

```ts
function upper<T extends string>(s: T): T {
  return s.toUpperCase();
}
function upper2<T extends string>(s: T): Uppercase<T> {
  return s.toUpperCase() as Uppercase<T>;
}
const u = upper2("abc");
```

```text
u: "ABC"
✗ рядок 2, TS2322: Type 'string' is not assignable to type 'T'.
```

`toUpperCase()` повертає `string`, а `T` може бути `"abc"` — тип результату збрехав би. Те саме з об'єктами: `T extends { a: number }` може мати додаткові поля, тож `return { a: 1 }` як `T` — помилка.

```ts
function defaults<T extends { a: number }>(x: T): T {
  return { a: 1 };
}
```

```text
✗ рядок 2, TS2322: Type '{ a: number; }' is not assignable to type 'T'.
```

Повідомлення «`'{ a: number }' is assignable to the constraint of type 'T', but 'T' could be instantiated with a different subtype`» — одне з найчастіших у generic-коді. Воно означає саме це.

## 5. Параметри типу за замовчуванням

```ts
interface ApiResponse<TData = unknown, TError = string> {
  data?: TData;
  error?: TError;
}
const r1: ApiResponse = {};
type D1 = ApiResponse["data"];
const r2: ApiResponse<number> = { data: 1 };
type E2 = ApiResponse<number>["error"];
```

```text
D1: unknown
E2: string | undefined
```

- Параметр з дефолтом стає необов'язковим при використанні типу.
- Параметри з дефолтами — після обов'язкових.
- Дефолт може посилатися на попередні параметри: `<T, U = T[]>`.

## 6. Generic-типи, інтерфейси, класи

```ts
type Result<T, E = Error> = { ok: true; value: T } | { ok: false; error: E };
function parse(s: string): Result<number> {
  const n = Number(s);
  return Number.isNaN(n) ? { ok: false, error: new Error("NaN") } : { ok: true, value: n };
}
const r = parse("1");
if (r.ok) {
  const v = r.value;
}
class TypedMap<K, V> {
  #m = new Map<K, V>();
  set(k: K, v: V): this {
    this.#m.set(k, v);
    return this;
  }
  get(k: K): V | undefined {
    return this.#m.get(k);
  }
}
const m = new TypedMap<string, number>().set("a", 1);
const g = m.get("a");
```

```text
v: number
g: number | undefined
```

У generic-класі параметри типу доступні в екземплярних членах, але **не** в статичних ([classes.md](classes.md)).

## 7. Generic-функції як значення

Тип generic-функції пишеться так само, з параметрами перед списком аргументів:

```ts
type Identity = <T>(x: T) => T;
const id: Identity = (x) => x;
const a = id(5);
type IdentityOf<T> = (x: T) => T;
const idNum: IdentityOf<number> = (x) => x;
idNum("a");
```

```text
a: 5
✗ рядок 6, TS2345: Argument of type 'string' is not assignable to parameter of type 'number'.
```

Різниця важлива:

- `<T>(x: T) => T` — **generic-функція**: `T` обирається при кожному виклику;
- `IdentityOf<T>` — **generic-тип функції**: `T` обирається, коли пишеш тип, а сама функція вже не generic.

## 8. Правила хорошого generic-коду

1. **Параметр типу має з'являтися щонайменше двічі** — інакше він нічого не пов'язує. `function f<T>(x: T): void` — те саме, що `function f(x: unknown): void`.
2. **Менше параметрів — краще.** Якщо `U` завжди дорівнює `T[]`, обійдися `T`.
3. **Обмеження — найслабше потрібне.** `T extends { id: string }` замість `T extends User`.
4. **Параметр типу — якомога ближче до місця, де він потрібен.** Не роби весь клас generic заради одного методу.
5. **Не бреши через `as T`.** Якщо результат не «той самий тип», що на вході, — потрібні перевантаження або умовний тип.

```ts
function logBad<T>(x: T): void {
  console.log(x);
}
function logGood(x: unknown): void {
  console.log(x);
}
function double<T extends number | string>(x: T): T {
  return (typeof x === "number" ? x * 2 : String(x).repeat(2)) as T;
}
const d = double(5);
```

```text
d: 5
```

Останній приклад: тип каже `5`, а в рантаймі `10`. Чесний варіант — перевантаження ([functions.md](functions.md)): `(x: number): number; (x: string): string`.

## 9. Кілька способів зрозуміти

| Модель | Що вона пояснює |
|---|---|
| **Функція на рівні типів** | `Box<T>` — як функція `T ↦ { value: T }`; аргумент — тип |
| **Шаблон із дірками** | generic-код — заготовка, де `T` заповнюється при використанні |
| **Зв'язок «вхід–вихід»** | головна цінність — тип результату обчислюється з типу аргументу |
| **Квантор «для будь-якого»** | `<T>(x: T) => T` читається «для будь-якого `T` функція приймає `T` і повертає `T`»; реалізація не може залежати від конкретного `T` |

Останній пункт пояснює, чому реалізація generic-функції так обмежена: вона мусить працювати для **кожного** `T`, тож не може нічого знати про нього, крім обмеження.

### Ключовий приклад: функція `groupBy`

Задача: згрупувати масив об'єктів за значенням поля.

**Спосіб 1 — без generics** (`any` і втрата типів):

```ts
function groupBy(xs: any[], key: string): Record<string, any[]> {
  const out: Record<string, any[]> = {};
  for (const x of xs) (out[x[key]] ??= []).push(x);
  return out;
}
const g = groupBy([{ t: "a", n: 1 }], "tt");
```

```text
g: { [x: string]: any[]; }
```

Друкарська помилка `"tt"` пройшла, а результат — `any[]`.

**Спосіб 2 — generic по елементу і ключу:**

```ts
function groupBy<T, K extends keyof T>(xs: T[], key: K): Record<string, T[]> {
  const out: Record<string, T[]> = {};
  for (const x of xs) (out[String(x[key])] ??= []).push(x);
  return out;
}
const items = [
  { t: "a", n: 1 },
  { t: "b", n: 2 },
  { t: "a", n: 3 },
];
const g = groupBy(items, "t");
console.log(g);
```

```text
g: { [x: string]: { t: string; n: number; }[]; }
▶ { a: [ { t: 'a', n: 1 }, { t: 'a', n: 3 } ], b: [ { t: 'b', n: 2 } ] }
```

**Спосіб 3 — ще точніший тип ключів результату** (ключі — значення поля):

```ts
function groupBy<T extends Record<K, PropertyKey>, K extends keyof T>(xs: T[], key: K): Partial<Record<T[K], T[]>> {
  const out: Partial<Record<T[K], T[]>> = {};
  for (const x of xs) (out[x[key]] ??= []).push(x);
  return out;
}
const items = [
  { t: "a" as const, n: 1 },
  { t: "b" as const, n: 2 },
];
const g = groupBy(items, "t");
```

```text
g: { a?: ({ t: "a"; n: number; } | { t: "b"; n: number; })[] | undefined; b?: ({ t: "a"; n: number; } | { t: "b"; n: number; })[] | undefined; }
```

**Спосіб 4 — функція-ключ замість імені поля** (найгнучкіше, як `Object.groupBy`):

```ts
function groupBy<T, K extends PropertyKey>(xs: T[], keyOf: (x: T) => K): Partial<Record<K, T[]>> {
  const out: Partial<Record<K, T[]>> = {};
  for (const x of xs) (out[keyOf(x)] ??= []).push(x);
  return out;
}
const g = groupBy([1, 2, 3, 4], (n) => (n % 2 ? "odd" : "even"));
```

```text
g: { odd?: number[] | undefined; even?: number[] | undefined; }
```

## 10. Типові помилки

| Помилка | Чому так | Як правильно |
|---|---|---|
| `any` замість generic | розриває зв'язок типів | `<T>` |
| Параметр типу трапляється один раз | нічого не пов'язує | `unknown` або прибрати параметр |
| `new T()` / `instanceof T` | `T` не існує в рантаймі | передати конструктор `new () => T` |
| Повертати `string` як `T extends string` | `T` може бути вужчим | змінити тип результату або перевантаження |
| `as T` у тілі | приховує брехню типів | чесна сигнатура |
| Вказати частину аргументів типу | решта не виводиться | усі явно, дефолти або карування |
| `<T>` у стрілці в `.tsx` | парситься як JSX | `<T,>` |
| Очікувати, що TS виведе union з різних аргументів | обирається перший кандидат | явний аргумент типу |
| Значення за замовчуванням розширює `T` | теж кандидат виведення | `NoInfer<T>` |

## 11. Шпаргалка

- Оголошення: `function f<T>(x: T)`, `type B<T>`, `interface I<T>`, `class C<T>`, `<T,>() => {}` у `.tsx`.
- Обмеження: `T extends X`; ключі: `K extends keyof T`, доступ `T[K]`.
- Дефолти: `<T = unknown>`; посилання на попередні параметри дозволені.
- Виведення: з аргументів → колбеки → результати; літерали зберігаються при обмеженні-примітиві або `T` на верхньому рівні результату.
- `NoInfer<T>` — не виводити з цієї позиції.
- Часткового виведення немає.
- `<T>(x: T) => T` (generic-функція) ≠ `F<T> = (x: T) => T` (generic-тип).
- Параметр типу — щонайменше двічі; найслабше обмеження; без `as T`.

---

## Задачі для закріплення

### Рівень 1. Основи і виведення

**1.** Який тип має `r`?

```ts
function id<T>(x: T): T {
  return x;
}
const r = id(5);
```

**2.** Який тип має `r`?

```ts
function id<T>(x: T): T {
  return x;
}
const r = id<number>(5);
```

**3.** Який тип має `r`?

```ts
function first<T>(xs: T[]): T | undefined {
  return xs[0];
}
const r = first(["a", "b"]);
```

**4.** Який тип має `r`?

```ts
function pair<A, B>(a: A, b: B): [A, B] {
  return [a, b];
}
const r = pair(true, null);
```

**5.** Який тип має `r`?

```ts
function wrap<T>(x: T) {
  return [x];
}
const r = wrap("a");
```

**6.** Який тип має `r`?

```ts
function wrap<T extends string>(x: T) {
  return [x];
}
const r = wrap("a");
```

**7.** Що скаже компілятор?

```ts
function same<T>(a: T, b: T) {}
same(1, "a");
```

**8.** Що скаже компілятор?

```ts
function same<T>(a: T, b: T) {}
same<number | string>(1, "a");
```

**9.** Який тип має `r`?

```ts
function same<T>(a: T, b: T): T {
  return a;
}
const r = same({ a: 1 }, { a: 2 });
```

**10.** Що скаже компілятор?

```ts
function make<T>(): T {
  return new T();
}
```

### Рівень 2. Обмеження

**11.** Що скаже компілятор?

```ts
function f<T>(x: T) {
  return x.toString();
}
```

**12.** Що скаже компілятор?

```ts
function f<T extends {}>(x: T) {
  return x.toString();
}
```

**13.** Що скаже компілятор?

```ts
function f<T extends { id: number }>(x: T) {
  return x.id;
}
f({ id: 1, name: "a" });
```

**14.** Що скаже компілятор?

```ts
function f<T extends { id: number }>(x: T) {}
f({ name: "a" });
```

**15.** Який тип має `r`?

```ts
function get<T, K extends keyof T>(o: T, k: K): T[K] {
  return o[k];
}
const r = get({ a: 1, b: [true] }, "b");
```

**16.** Що скаже компілятор?

```ts
function get<T, K extends keyof T>(o: T, k: K) {
  return o[k];
}
get({ a: 1 }, "c");
```

**17.** Що скаже компілятор?

```ts
function f<T extends string>(x: T): T {
  return x.trim();
}
```

**18.** Що скаже компілятор?

```ts
function f<T extends { a: number }>(x: T): T {
  return { ...x, a: 1 };
}
```

**19.** Що скаже компілятор?

```ts
function f<T extends { a: number }>(x: T): T {
  return { a: 1 };
}
```

**20.** Що означає повідомлення «… is assignable to the constraint of type `T`, but `T` could be instantiated with a different subtype»?

### Рівень 3. Виведення через колбеки, дефолти, NoInfer

**21.** Який тип має `r`?

```ts
function map<T, U>(xs: T[], f: (x: T) => U): U[] {
  return xs.map(f);
}
const r = map([1, 2], (n) => n > 1);
```

**22.** Який тип має `r`?

```ts
function reduce<T, A>(xs: T[], f: (acc: A, x: T) => A, init: A): A {
  return xs.reduce(f, init);
}
const r = reduce(["a", "bb"], (acc, s) => acc + s.length, 0);
```

**23.** Що скаже компілятор?

```ts
function conv<A, B>(a: A, f: (a: A) => B): B {
  return f(a);
}
conv<string>("1", Number);
```

**24.** Який тип має `D`?

```ts
interface Res<T = string> { data: T }
type D = Res["data"];
```

**25.** Який тип має `X`?

```ts
type Wrap<T, U = T[]> = { one: T; many: U };
type X = Wrap<number>["many"];
```

**26.** Що скаже компілятор?

```ts
type W<T = string, U> = { a: T; b: U };
```

**27.** Який тип має `r`?

```ts
function pick<T extends string>(opts: T[], def: T) {
  return def;
}
const r = pick(["a", "b"], "z");
```

**28.** Що скаже компілятор?

```ts
function pick<T extends string>(opts: T[], def: NoInfer<T>) {
  return def;
}
pick(["a", "b"], "z");
```

**29.** Який тип має `r`?

```ts
function create<T = { id: number }>(): T {
  return {} as T;
}
const r = create();
```

**30.** Який тип має `r`?

```ts
function last<T>(xs: readonly T[]): T | undefined {
  return xs.at(-1);
}
const r = last(["a", 1] as const);
```

### Рівень 4. Generic-типи, інтерфейси, класи

**31.** Який тип має `v`?

```ts
type Box<T> = { value: T };
type Unbox<B> = B extends Box<infer V> ? V : never;
type V1 = Unbox<Box<Date>>;
const v: V1 = new Date();
const w = v;
```

**32.** Що скаже компілятор?

```ts
type Box<T> = { value: T };
const b: Box = { value: 1 };
```

**33.** Який тип має `a`?

```ts
type Identity = <T>(x: T) => T;
const id: Identity = (x) => x;
const a = id("s");
```

**34.** Що скаже компілятор?

```ts
type F<T> = (x: T) => T;
const f: F<number> = (x) => x;
f("s");
```

**35.** Який тип має `r`?

```ts
class Store<T> {
  constructor(private items: T[] = []) {}
  all() {
    return this.items;
  }
}
const r = new Store(["a"]).all();
```

**36.** Який тип має `r`?

```ts
class Store<T> {
  items: T[] = [];
}
const r = new Store().items;
```

**37.** Який тип має `r`?

```ts
type Result<T, E = Error> = { ok: true; value: T } | { ok: false; error: E };
type Ok<R> = R extends { ok: true; value: infer V } ? V : never;
type R1 = Ok<Result<string[]>>;
const x: R1 = [];
const r = x;
```

**38.** Що виведе програма?

```ts
function memo<A extends unknown[], R>(fn: (...a: A) => R) {
  const cache = new Map<string, R>();
  return (...a: A): R => {
    const k = JSON.stringify(a);
    if (!cache.has(k)) cache.set(k, fn(...a));
    return cache.get(k)!;
  };
}
let calls = 0;
const sq = memo((n: number) => (calls++, n * n));
console.log(sq(3), sq(3), sq(4), calls);
```

**39.** Який тип має `sq`?

```ts
function memo<A extends unknown[], R>(fn: (...a: A) => R): (...a: A) => R {
  return fn;
}
const sq = memo((n: number, s: string) => s.repeat(n));
```

**40.** Чим відрізняються типи `<T>(x: T) => T` і `type F<T> = (x: T) => T`?

### Рівень 5. Практика

**41.** Напишіть `mapValues(obj, f)`, що застосовує `f` до кожного значення об’єкта і зберігає ключі в типі.

**42.** Напишіть `pluck(xs, key)`, що повертає масив значень поля `key` з кожного об’єкта, з правильним типом елементів.

**43.** Напишіть `createStore<S>(initial: S)` з методами `get(): S` і `set(patch: Partial<S>): void`.

**44.** Напишіть `select(options, initial)`, де `initial` мусить бути одним з `options`, і помилковий дефолт не розширює тип.

**45.** Напишіть `uniqueBy(xs, key)`, що лишає перший елемент для кожного значення поля `key`.

**46.** Напишіть generic-інтерфейс `Paginated<T>` з `items: T[]`, `total: number`, `next?: string` і функцію `emptyPage<T>(): Paginated<T>`.

**47.** Що виведе програма?

```ts
function groupBy<T, K extends PropertyKey>(xs: T[], f: (x: T) => K) {
  const out = {} as Partial<Record<K, T[]>>;
  for (const x of xs) (out[f(x)] ??= []).push(x);
  return out;
}
console.log(groupBy(["ant", "bee", "ape"], (s) => s[0]));
```

**48.** Чому `function log<T>(x: T): void` — поганий generic?

**49.** Чому в реалізації `<T>(x: T): T` не можна повернути `5`?

**50.** Чому не можна вказати лише перший з двох параметрів типу і дати TS вивести другий?

### Відповіді

1. `5`
2. `number`
3. `string | undefined`
4. `[boolean, null]`
5. `string[]`
6. `"a"[]`
7. Помилка `TS2345: Argument of type 'string' is not assignable to parameter of type 'number'.`
8. Компілюється без помилок
9. `{ a: number; }`
10. Помилка `TS2693: 'T' only refers to a type, but is being used as a value here.`
11. Помилка `TS2339: Property 'toString' does not exist on type 'T'.`
12. Компілюється без помилок
13. Компілюється без помилок
14. Помилка `TS2353: Object literal may only specify known properties, and 'name' does not exist in type '{ id: number; }'.`
15. `boolean[]`
16. Помилка `TS2345: Argument of type '"c"' is not assignable to parameter of type '"a"'.`
17. Помилка `TS2322: Type 'string' is not assignable to type 'T'.`
18. Компілюється без помилок
19. Помилка `TS2322: Type '{ a: number; }' is not assignable to type 'T'.`
20. Значення підходить під обмеження `T`, але не обов’язково під сам `T`: при виклику `T` може виявитися вужчим типом (літерал, об’єкт з додатковими полями), тож повернути таке значення як `T` небезпечно
21. `boolean[]`
22. `number`
23. Помилка `TS2558: Expected 2 type arguments, but got 1.`
24. `string`
25. `number[]`
26. Помилка `TS2706: Required type parameters may not follow optional type parameters.`
27. `"a" | "b" | "z"`
28. Помилка `TS2345: Argument of type '"z"' is not assignable to parameter of type '"a" | "b"'.`
29. `{ id: number; }`
30. `"a" | 1 | undefined`
31. `Date`
32. Помилка `TS2314: Generic type 'Box' requires 1 type argument(s).`
33. `"s"`
34. Помилка `TS2345: Argument of type 'string' is not assignable to parameter of type 'number'.`
35. `string[]`
36. `unknown[]`
37. `string[]`
38. `9 9 16 2`
39. `(n: number, s: string) => string`
40. Перший — generic-функція: `T` обирається при кожному виклику; другий — generic-тип: `T` фіксується при використанні типу (`F<number>`), а функція такого типу вже не generic
41. Один із розв’язків:

    ```ts
    function mapValues<T extends object, U>(obj: T, f: (v: T[keyof T]) => U): { [K in keyof T]: U } {
      const out = {} as { [K in keyof T]: U };
      for (const k in obj) out[k] = f(obj[k]);
      return out;
    }
    ```
42. Один із розв’язків:

    ```ts
    function pluck<T, K extends keyof T>(xs: T[], key: K): T[K][] {
      return xs.map((x) => x[key]);
    }
    ```
43. Один із розв’язків:

    ```ts
    function createStore<S extends object>(initial: S) {
      let state = initial;
      return {
        get: (): S => state,
        set: (patch: Partial<S>) => {
          state = { ...state, ...patch };
        },
      };
    }
    ```
44. Один із розв’язків:

    ```ts
    function select<const T extends string>(options: readonly T[], initial: NoInfer<T>): T {
      return initial;
    }
    ```
45. Один із розв’язків:

    ```ts
    function uniqueBy<T, K extends keyof T>(xs: T[], key: K): T[] {
      const seen = new Set<T[K]>();
      return xs.filter((x) => (seen.has(x[key]) ? false : (seen.add(x[key]), true)));
    }
    ```
46. Один із розв’язків:

    ```ts
    interface Paginated<T> {
      items: T[];
      total: number;
      next?: string;
    }
    function emptyPage<T>(): Paginated<T> {
      return { items: [], total: 0 };
    }
    ```
47. `{ a: [ 'ant', 'ape' ], b: [ 'bee' ] }`
48. Параметр `T` трапляється лише раз і нічого не пов’язує; така функція еквівалентна `(x: unknown) => void`
49. Функція має працювати для будь-якого `T`, а `5` має тип `number`, який не обов’язково збігається з `T`
50. TS не підтримує часткового виведення: якщо вказано хоч один аргумент типу, решта береться з дефолтів (або це помилка, якщо дефолтів немає)
