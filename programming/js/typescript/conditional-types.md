# TypeScript: conditional types — умовні типи

Умовний тип `T extends U ? X : Y` — це `if` на рівні типів: «якщо `T` присвоюваний у `U`, то тип `X`, інакше `Y`». Разом з generics він перетворює систему типів на маленьку мову програмування: можна обчислювати типи з інших типів, фільтрувати union, розпаковувати вкладені структури. На умовних типах побудовані `Exclude`, `Extract`, `NonNullable`, `ReturnType`, `Awaited` та більшість «розумних» типів у бібліотеках.

Пов'язані нотатки: [TypeScript — зміст](TypeScript%20—%20зміст.md), [infer.md](infer.md), [generics.md](generics.md), [mapped-types.md](mapped-types.md), [utility-types.md](utility-types.md), [recursive-types.md](recursive-types.md), [union-and-intersection-types.md](union-and-intersection-types.md).

Під прикладами коду стоїть блок результатів: `ім'я: тип` — тип, який виводить компілятор; `✗ рядок N, TSxxxx` — помилка компілятора в рядку N блоку; `▶` — те, що програма друкує в консоль.

---

## 1. Синтаксис і сенс `extends`

```ts
type IsString<T> = T extends string ? "yes" : "no";
type A = IsString<"hello">;
type B = IsString<42>;
type C = IsString<string>;
```

```text
A: "yes"
B: "no"
C: "yes"
```

`T extends U` в умовному типі означає **присвоюваність**: «кожне значення `T` є значенням `U`», тобто `T ⊆ U`. Це той самий `extends`, що в обмеженнях generic (`<T extends U>`), а не наслідування класів.

```ts
type X1 = "a" extends string ? 1 : 0;
type X2 = string extends "a" ? 1 : 0;
type X3 = { a: 1; b: 2 } extends { a: 1 } ? 1 : 0;
type X4 = never extends string ? 1 : 0;
type X5 = string extends unknown ? 1 : 0;
type X6 = (() => void) extends Function ? 1 : 0;
```

```text
X1: 1
X2: 0
X3: 1
X4: 1
X5: 1
X6: 1
```

Умовні типи можна вкладати — вийде ланцюжок `else if`:

```ts
type TypeName<T> = T extends string
  ? "string"
  : T extends number
    ? "number"
    : T extends boolean
      ? "boolean"
      : T extends undefined
        ? "undefined"
        : T extends Function
          ? "function"
          : "object";
type T1 = TypeName<"a">;
type T2 = TypeName<() => void>;
type T3 = TypeName<string[]>;
```

```text
T1: "string"
T2: "function"
T3: "object"
```

## 2. Відкладене обчислення

Поки `T` невідомий (усередині generic-функції чи типу), TS **не обчислює** умову — тип лишається «відкладеним» (deferred):

```ts
type IsString<T> = T extends string ? "yes" : "no";
function f<T>(x: T): IsString<T> {
  return "yes";
}
```

```text
✗ рядок 3, TS2322: Type '"yes"' is not assignable to type 'IsString<T>'.
```

Усередині `f` TS не знає `T`, тож не може довести, що `"yes"` підходить під `IsString<T>`. Повернути значення умовного типу з generic-функції без `as` майже неможливо — це відоме обмеження. Типовий вихід — перевантаження або `as` в одному місці.

## 3. Розподільність (distributive conditional types)

Найважливіша і найнеочевидніша властивість. Якщо перевіряється **голий параметр типу** (`T extends ...`, де `T` — саме параметр, не загорнутий ні в що), а на місце `T` підставляють union, умова застосовується **до кожного члена окремо**, і результати об'єднуються:

```ts
type ToArray<T> = T extends unknown ? T[] : never;
type R = ToArray<string | number>;
```

```text
R: string[] | number[]
```

Тобто `ToArray<string | number>` = `ToArray<string> | ToArray<number>` = `string[] | number[]`, а не `(string | number)[]`.

### 3.1. Фільтрація union

Розподільність + `never` (який зникає з union) дають фільтрацію:

```ts
type MyExclude<T, U> = T extends U ? never : T;
type MyExtract<T, U> = T extends U ? T : never;
type A = MyExclude<"a" | "b" | "c", "a">;
type B = MyExtract<string | number | boolean, number | boolean>;
type MyNonNullable<T> = T extends null | undefined ? never : T;
type C = MyNonNullable<string | null | undefined>;
```

```text
A: "b" | "c"
B: number | boolean
C: string
```

Розбір `MyExclude<"a" | "b" | "c", "a">`:

1. розподіл: `MyExclude<"a", "a"> | MyExclude<"b", "a"> | MyExclude<"c", "a">`;
2. обчислення: `never | "b" | "c"`;
3. `never` зникає: `"b" | "c"`.

Саме так визначені вбудовані `Exclude`, `Extract` і `NonNullable` ([utility-types.md](utility-types.md)).

### 3.2. Фільтрація об'єктів у дискримінантному union

```ts
type Shape =
  | { kind: "circle"; r: number }
  | { kind: "square"; side: number }
  | { kind: "rect"; w: number; h: number };
type Circle = Extract<Shape, { kind: "circle" }>;
type NotCircle = Exclude<Shape, { kind: "circle" }>;
type ByKind<K extends Shape["kind"]> = Extract<Shape, { kind: K }>;
type Sq = ByKind<"square">;
```

```text
Circle: { kind: "circle"; r: number; }
NotCircle: { kind: "square"; side: number; } | { kind: "rect"; w: number; h: number; }
Sq: { kind: "square"; side: number; }
```

### 3.3. Як вимкнути розподільність: `[T] extends [U]`

Розподіл відбувається лише для голого параметра. Якщо загорнути обидві сторони в кортеж, умова перевіряється для union **цілком**:

```ts
type Dist<T> = T extends string ? "S" : "N";
type NoDist<T> = [T] extends [string] ? "S" : "N";
type A = Dist<string | number>;
type B = NoDist<string | number>;
type C = NoDist<"a" | "b">;
```

```text
A: "S" | "N"
B: "N"
C: "S"
```

`[string | number]` не є підтипом `[string]` → `"N"`. А `["a" | "b"]` є → `"S"`.

### 3.4. `never` у розподільному умовному типі

`never` — це порожній union. Розподіл по порожньому union дає порожній union, тобто знову `never`, — **незалежно від гілок умови**:

```ts
type IsNever<T> = T extends never ? true : false;
type A = IsNever<never>;
type IsNeverFixed<T> = [T] extends [never] ? true : false;
type B = IsNeverFixed<never>;
type C = IsNeverFixed<string>;
```

```text
A: never
B: true
C: false
```

Це класична пастка: `IsNever<never>` дає `never`, а не `true`. Правильна перевірка — тільки з обгорткою `[T]`.

### 3.5. Коли розподільність доречна, а коли ні

| Хочемо | Форма |
|---|---|
| обробити кожен член union окремо (фільтр, map) | `T extends X ? ... : ...` |
| перевірити union цілком («чи всі члени — рядки?») | `[T] extends [X] ? ... : ...` |
| перевірити `never` | `[T] extends [never]` |
| перевірити `any` | `0 extends 1 & T ? true : false` |

```ts
type IsAny<T> = 0 extends 1 & T ? true : false;
type A = IsAny<any>;
type B = IsAny<unknown>;
type C = IsAny<string>;
```

```text
A: true
B: false
C: false
```

Трюк з `any`: `1 & T` для будь-якого нормального `T` — або `1`, або `never`, і `0` туди не присвоюється. Лише для `any` `1 & any` = `any`, а `0 extends any` істинне.

## 4. `infer` — витягти частину типу

У гілці `extends` можна оголосити **змінну типу** через `infer X` — TS спробує підібрати `X` так, щоб умова виконалась:

```ts
type ElementType<T> = T extends (infer E)[] ? E : never;
type A = ElementType<string[]>;
type MyReturn<F> = F extends (...args: any[]) => infer R ? R : never;
type B = MyReturn<() => Promise<number>>;
```

```text
A: string
B: Promise<number>
```

Це окрема велика тема — [infer.md](infer.md).

## 5. Умовні типи і generic-функції

### 5.1. Тип результату залежить від аргументу

```ts
type Parsed<T extends "number" | "boolean"> = T extends "number" ? number : boolean;
function parse<T extends "number" | "boolean">(kind: T, raw: string): Parsed<T> {
  return (kind === "number" ? Number(raw) : raw === "true") as Parsed<T>;
}
const n = parse("number", "5");
const b = parse("boolean", "true");
declare const k: "number" | "boolean";
const either = parse(k, "1");
```

```text
n: number
b: boolean
either: number | boolean
```

Останній виклик: для union-аргументу розподільний умовний тип дає union результатів — і це правильно.

Зверни увагу на `as Parsed<T>` у тілі: як пояснено в §2, TS не може перевірити відкладений умовний тип у реалізації. Альтернатива без `as` — перевантаження ([functions.md](functions.md)).

### 5.2. Обмеження в гілці `true`

У гілці `true` TS знає, що `T` задовольняє умову, і дозволяє використовувати це:

```ts
type Len<T> = T extends { length: infer L } ? L : 0;
type L1 = Len<"abc">;
type L2 = Len<[1, 2, 3]>;
type L3 = Len<number>;
type Keys<T> = T extends object ? keyof T : never;
type K1 = Keys<{ a: 1 } | string>;
```

```text
L1: number
L2: 3
L3: 0
K1: "a"
```

## 6. Перевірка рівності типів — `Equal`

`A extends B` перевіряє присвоюваність, а не рівність. Двостороння перевірка `[A] extends [B]` + `[B] extends [A]` майже працює, але ламається на `any`. Точна перевірка, яку використовують бібліотеки тестування типів:

```ts
type Equal<X, Y> = (<T>() => T extends X ? 1 : 2) extends (<T>() => T extends Y ? 1 : 2) ? true : false;
type Loose<X, Y> = [X] extends [Y] ? ([Y] extends [X] ? true : false) : false;
type A1 = Equal<string, string>;
type A2 = Equal<{ a: 1 }, { readonly a: 1 }>;
type A3 = Loose<{ a: 1 }, { readonly a: 1 }>;
type A4 = Equal<any, string>;
type A5 = Loose<any, string>;
type A6 = Equal<1 | 2, 2 | 1>;
```

```text
A1: true
A2: false
A3: true
A4: false
A5: true
A6: true
```

Як це працює: TS порівнює дві generic-функції. Для відкладених умовних типів `T extends X ? 1 : 2` він вважає їх сумісними, лише якщо `X` і `Y` **ідентичні** (внутрішня перевірка «identical», сильніша за взаємну присвоюваність). Тому `Equal` розрізняє `readonly`, `any` проти конкретних типів, тощо.

Разом з помічником `Expect<T extends true>` це дає «тести для типів»:

```ts
type Equal<X, Y> = (<T>() => T extends X ? 1 : 2) extends (<T>() => T extends Y ? 1 : 2) ? true : false;
type Expect<T extends true> = T;
type Test1 = Expect<Equal<Exclude<"a" | "b", "a">, "b">>;
type Test2 = Expect<Equal<string, number>>;
```

```text
✗ рядок 4, TS2344: Type 'false' does not satisfy the constraint 'true'.
```

## 7. Обмеження умовних типів

- Обчислення відкладається для невідомих `T` (див. §2).
- Глибина рекурсії обмежена (близько 50 рівнів для звичайних і 1000 для хвостової рекурсії) — [recursive-types.md](recursive-types.md).
- Умовні типи не звужують **значення**: `if (typeof x === "string")` у тілі не робить `IsString<T>` рівним `"yes"`.

## 8. Кілька способів зрозуміти

| Модель | Що вона пояснює |
|---|---|
| **Тернарний оператор на типах** | `T extends U ? X : Y` — `cond ? a : b`, де умова — «`T ⊆ U`» |
| **Pattern matching** | `T extends (infer E)[]` — «якщо `T` має форму масиву, назви елемент `E`» |
| **map/filter над union** | розподільний умовний тип — `union.map(f)`; `never` у гілці — `filter` |
| **Відкладений вираз** | поки `T` невідомий, тип лишається формулою, як незаповнена функція |

### Ключовий приклад: залишити з об'єкта лише рядкові властивості

Задача: з `{ id: number; name: string; email: string; age: number }` отримати `{ name: string; email: string }`.

**Спосіб 1 — розподільний умовний тип по ключах + `Pick`:**

```ts
type User = { id: number; name: string; email: string; age: number };
type StringKeys<T> = { [K in keyof T]: T[K] extends string ? K : never }[keyof T];
type K = StringKeys<User>;
type R = Pick<User, StringKeys<User>>;
```

```text
K: "name" | "email"
R: { name: string; email: string; }
```

**Спосіб 2 — mapped type з перейменуванням ключів (`as`):**

```ts
type User = { id: number; name: string; email: string; age: number };
type OnlyStrings<T> = { [K in keyof T as T[K] extends string ? K : never]: T[K] };
type R = OnlyStrings<User>;
```

```text
R: { name: string; email: string; }
```

Ключ, перетворений на `never`, просто зникає ([mapped-types.md](mapped-types.md)).

**Спосіб 3 — загальний `PickByType<T, V>`:**

```ts
type User = { id: number; name: string; email: string; age: number };
type PickByType<T, V> = { [K in keyof T as T[K] extends V ? K : never]: T[K] };
type Nums = PickByType<User, number>;
type Strs = PickByType<User, string>;
```

```text
Nums: { id: number; age: number; }
Strs: { name: string; email: string; }
```

**Спосіб 4 — через `Exclude` ключів, які **не** рядкові:**

```ts
type User = { id: number; name: string; email: string; age: number };
type NonStringKeys<T> = { [K in keyof T]: T[K] extends string ? never : K }[keyof T];
type R = Omit<User, NonStringKeys<User>>;
```

```text
R: { name: string; email: string; }
```

## 9. Типові помилки

| Помилка | Чому так | Як правильно |
|---|---|---|
| Чекати `(A \| B)[]` від `T extends any ? T[] : never` | розподіл по членах | `[T] extends [any] ? T[] : never` |
| `T extends never` для перевірки `never` | розподіл по порожньому union дає `never` | `[T] extends [never]` |
| Повертати значення умовного типу без `as` | умова відкладена для невідомого `T` | перевантаження або `as` в одному місці |
| Плутати `extends` з наслідуванням | це присвоюваність | думати «`⊆`» |
| Перевіряти рівність через `A extends B` | це лише присвоюваність | `Equal<A, B>` |
| Забути, що `any` «проходить» обидві гілки | `any extends X ? A : B` дає `A \| B` | `IsAny` перед обробкою |
| Загорнути не обидві сторони | `[T] extends U` — нерозподільно, але інша перевірка | `[T] extends [U]` |

```ts
type R = any extends string ? "yes" : "no";
type Q<T> = T extends string ? "yes" : "no";
type S = Q<any>;
```

```text
R: "yes" | "no"
S: "yes" | "no"
```

## 10. Шпаргалка

- `T extends U ? X : Y` — «якщо `T ⊆ U`».
- Голий параметр + union → розподіл: `F<A | B> = F<A> | F<B>`.
- `never` у гілці — фільтр; `Exclude = T extends U ? never : T`; `Extract = T extends U ? T : never`.
- Вимкнути розподіл: `[T] extends [U]`; перевірка never: `[T] extends [never]`; any: `0 extends 1 & T`.
- `infer X` — змінна типу в шаблоні ([infer.md](infer.md)).
- Для невідомого `T` умова відкладається.
- `Equal<X, Y>` — точна рівність; `Expect<T extends true>` — тести типів.

---

## Задачі для закріплення

### Рівень 1. Умова і присвоюваність

**1.** Який тип має `X`?

```ts
type X = 5 extends number ? "y" : "n";
```

**2.** Який тип має `X`?

```ts
type X = number extends 5 ? "y" : "n";
```

**3.** Який тип має `X`?

```ts
type X = { a: 1 } extends { a: 1; b: 2 } ? "y" : "n";
```

**4.** Який тип має `X`?

```ts
type X = [1, 2] extends number[] ? "y" : "n";
```

**5.** Який тип має `X`?

```ts
type X = number[] extends [number] ? "y" : "n";
```

**6.** Який тип має `X`?

```ts
type X = null extends object ? "y" : "n";
```

**7.** Який тип має `X`?

```ts
type X = (() => string) extends () => unknown ? "y" : "n";
```

**8.** Який тип має `X`?

```ts
type X = ((x: unknown) => void) extends (x: string) => void ? "y" : "n";
```

**9.** Який тип має `X`?

```ts
type X = ((x: string) => void) extends (x: unknown) => void ? "y" : "n";
```

**10.** Який тип має `X`?

```ts
type Kind<T> = T extends unknown[] ? "array" : T extends object ? "object" : "primitive";
type X = Kind<Date>;
```

### Рівень 2. Розподільність

**11.** Який тип має `X`?

```ts
type W<T> = T extends unknown ? { v: T } : never;
type X = W<1 | 2>;
```

**12.** Який тип має `X`?

```ts
type W<T> = [T] extends [unknown] ? { v: T } : never;
type X = W<1 | 2>;
```

**13.** Який тип має `X`?

```ts
type F<T> = T extends string ? T : never;
type X = F<"a" | 1 | "b" | true>;
```

**14.** Який тип має `X`?

```ts
type X = Exclude<"a" | "b" | "c", "a" | "c">;
```

**15.** Який тип має `X`?

```ts
type X = Extract<string | number | (() => void), Function>;
```

**16.** Який тип має `X`?

```ts
type X = NonNullable<string[] | null | undefined>;
```

**17.** Який тип має `X`?

```ts
type IsStr<T> = T extends string ? true : false;
type X = IsStr<"a" | 1>;
```

**18.** Який тип має `X`?

```ts
type AllStr<T> = [T] extends [string] ? true : false;
type X = AllStr<"a" | 1>;
```

**19.** Який тип має `X`?

```ts
type X = Exclude<{ t: "a" } | { t: "b"; x: 1 }, { t: "a" }>;
```

**20.** Який тип має `X`?

```ts
type Box<T> = { v: T };
type Wrap<T> = Box<T> extends Box<string> ? "s" : "o";
type X = Wrap<"a" | 1>;
```

### Рівень 3. never, any, unknown

**21.** Який тип має `X`?

```ts
type IsNever<T> = T extends never ? true : false;
type X = IsNever<never>;
```

**22.** Який тип має `X`?

```ts
type IsNever<T> = [T] extends [never] ? true : false;
type X = IsNever<never>;
```

**23.** Який тип має `X`?

```ts
type F<T> = T extends string ? "s" : "o";
type X = F<any>;
```

**24.** Який тип має `X`?

```ts
type F<T> = T extends string ? "s" : "o";
type X = F<unknown>;
```

**25.** Який тип має `X`?

```ts
type F<T> = T extends string ? "s" : "o";
type X = F<never>;
```

**26.** Який тип має `X`?

```ts
type IsAny<T> = 0 extends 1 & T ? true : false;
type X = [IsAny<any>, IsAny<never>, IsAny<unknown>];
```

**27.** Який тип має `X`?

```ts
type X = never extends never ? 1 : 0;
```

**28.** Який тип має `X`?

```ts
type U<T> = unknown extends T ? "top" : "not";
type X = [U<unknown>, U<any>, U<string>];
```

**29.** Який тип має `X`?

```ts
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
type X = [Equal<any, unknown>, Equal<{ a: 1 } & { b: 2 }, { a: 1; b: 2 }>];
```

**30.** Чому `T extends never ? true : false` для `T = never` дає `never`, а не `true`?

### Рівень 4. Умовні типи в generic-коді

**31.** Що скаже компілятор?

```ts
type R<T> = T extends string ? number : boolean;
function f<T>(x: T): R<T> {
  return 1;
}
```

**32.** Які типи мають `a` і `b`?

```ts
type R<T> = T extends string ? number : boolean;
declare function f<T extends string | number>(x: T): R<T>;
const a = f("x");
const b = f(1);
```

**33.** Який тип має `c`?

```ts
type R<T> = T extends string ? number : boolean;
declare function f<T extends string | number>(x: T): R<T>;
declare const v: string | number;
const c = f(v);
```

**34.** Який тип має `X`?

```ts
type Flatten<T> = T extends readonly (infer E)[] ? E : T;
type X = Flatten<string[] | number>;
```

**35.** Який тип має `X`?

```ts
type Keys<T> = T extends object ? keyof T : never;
type X = Keys<{ a: 1 } | { b: 2 }>;
```

**36.** Який тип має `X`?

```ts
type X = keyof ({ a: 1 } | { b: 2 });
```

**37.** Який тип має `X`?

```ts
type Fn<T> = T extends (...a: any[]) => any ? T : never;
type X = Fn<string | ((n: number) => void) | null>;
```

**38.** Що виведе програма?

```ts
type Parsed<T extends "n" | "b"> = T extends "n" ? number : boolean;
function parse<T extends "n" | "b">(k: T, raw: string): Parsed<T> {
  return (k === "n" ? Number(raw) : raw === "true") as Parsed<T>;
}
const x = parse("n", "41") + 1;
console.log(x, parse("b", "true"));
```

**39.** Що скаже компілятор?

```ts
type Equal<X, Y> = (<T>() => T extends X ? 1 : 2) extends (<T>() => T extends Y ? 1 : 2) ? true : false;
type Expect<T extends true> = T;
type A = Expect<Equal<Extract<1 | 2, 2>, 2>>;
type B = Expect<Equal<readonly string[], string[]>>;
```

**40.** Чому з generic-функції не можна повернути `1` як `T extends string ? number : boolean` без `as`?

### Рівень 5. Практика

**41.** Напишіть `IsArray<T>` — `true` для будь-якого масиву (зокрема readonly), інакше `false`, без розподілу по union.

**42.** Напишіть `NullableKeys<T>` — ключі, значення яких можуть бути `null` або `undefined`.

**43.** Напишіть `If<C, T, F>`, що повертає `T` для `C = true` і `F` для `C = false`.

**44.** Напишіть `IsUnion<T>`, що дає `true` для union з двох і більше членів.

**45.** Напишіть `PickByType<T, V>` — властивості `T`, значення яких присвоювані в `V`.

**46.** Напишіть `Awaitedish<T>`, що розпаковує один рівень `Promise`, а інші типи лишає як є (з розподілом по union).

**47.** Як працює `IsUnion` з задачі вище?

**48.** Як вимкнути розподільність умовного типу і навіщо?

**49.** Чому `any extends string ? "y" : "n"` дає `"y" | "n"`?

**50.** Чим `Equal<X, Y>` кращий за взаємну перевірку `[X] extends [Y]` і `[Y] extends [X]`?

### Відповіді

1. `"y"`
2. `"n"`
3. `"n"`
4. `"y"`
5. `"n"`
6. `"n"`
7. `"y"`
8. `"y"`
9. `"n"`
10. `"object"`
11. `{ v: 1; } | { v: 2; }`
12. `{ v: 1 | 2; }`
13. `"a" | "b"`
14. `"b"`
15. `() => void`
16. `string[]`
17. `boolean`
18. `false`
19. `{ t: "b"; x: 1; }`
20. `"o"`. Перевіряється не голий `T`, а `Box<T>`, тож розподілу немає: `Box<"a" | 1>` не є `Box<string>`
21. `never`
22. `true`
23. `"o" | "s"`
24. `"o"`
25. `never`
26. `[true, false, false]`
27. `1`
28. `["top", "top", "not"]`
29. `[false, false]`
30. Умова розподільна, а `never` — порожній union; розподіл по порожньому union дає порожній результат, тобто `never`, ще до обчислення гілок
31. Помилка `TS2322: Type '1' is not assignable to type 'R<T>'.`
32. a: `number`; b: `boolean`
33. `number | boolean`
34. `string | number`
35. `"a" | "b"`
36. `never`
37. `(n: number) => void`
38. `42 true`
39. Помилка `TS2344: Type 'false' does not satisfy the constraint 'true'.`
40. Для невідомого `T` умовний тип лишається відкладеним, і TS не може довести, що `1` підходить під усі можливі результати
41. Один із розв’язків:

    ```ts
    type IsArray<T> = [T] extends [readonly unknown[]] ? true : false;
    ```
42. Один із розв’язків:

    ```ts
    type NullableKeys<T> = { [K in keyof T]-?: null extends T[K] ? K : undefined extends T[K] ? K : never }[keyof T];
    ```
43. Один із розв’язків:

    ```ts
    type If<C extends boolean, T, F> = C extends true ? T : F;
    ```
44. Один із розв’язків:

    ```ts
    type IsUnion<T, U = T> = [T] extends [never] ? false : T extends unknown ? ([U] extends [T] ? false : true) : never;
    ```
45. Один із розв’язків:

    ```ts
    type PickByType<T, V> = { [K in keyof T as T[K] extends V ? K : never]: T[K] };
    ```
46. Один із розв’язків:

    ```ts
    type Awaitedish<T> = T extends Promise<infer V> ? V : T;
    ```
47. Для кожного члена `T` (розподіл) порівнюється весь початковий union `U` з цим членом: якщо `U` не вкладається в окремий член, отже членів більше одного; `[T] extends [never]` окремо обробляє порожній union
48. Загорнути обидві сторони в кортеж: `[T] extends [U]`; це потрібно, щоб перевіряти union цілком (наприклад, «усі члени — рядки») або правильно обробляти `never`
49. `any` в позиції перевірюваного типу умовного типу обробляється як «можливо так, можливо ні», тож TS повертає union обох гілок
50. Він порівнює типи на ідентичність, тож розрізняє `any` і конкретні типи, `readonly` і змінювані властивості, які взаємна присвоюваність вважає однаковими
