# TypeScript: mapped types — типи, побудовані перебором ключів

**Mapped type** — тип, побудований перебором набору ключів: `{ [K in Keys]: ValueType }`. Це «цикл `for` на рівні типів»: для кожного ключа з union `Keys` створюється властивість, тип якої може залежати від `K`. Mapped types — основа `Partial`, `Readonly`, `Pick`, `Record` і майже всіх перетворень об'єктних типів.

Пов'язані нотатки: [TypeScript — зміст](TypeScript%20—%20зміст.md), [typeof-and-keyof.md](typeof-and-keyof.md), [indexed-access-types.md](indexed-access-types.md), [conditional-types.md](conditional-types.md), [template-literal-types.md](template-literal-types.md), [utility-types.md](utility-types.md), [recursive-types.md](recursive-types.md).

Під прикладами коду стоїть блок результатів: `ім'я: тип` — тип, який виводить компілятор; `✗ рядок N, TSxxxx` — помилка компілятора в рядку N блоку; `▶` — те, що програма друкує в консоль.

---

## 1. Синтаксис

```ts
type Flags = { [K in "dark" | "compact" | "beta"]: boolean };
type User = { id: number; name: string; email: string };
type Stringified = { [K in keyof User]: string };
type Same = { [K in keyof User]: User[K] };
```

```text
Flags: { dark: boolean; compact: boolean; beta: boolean; }
Stringified: { id: string; name: string; email: string; }
Same: { id: number; name: string; email: string; }
```

- `K in Keys` — `K` по черзі набуває значення кожного члена union `Keys`.
- Праворуч від `:` — тип властивості; він може посилатися на `K`.
- `{ [K in keyof T]: T[K] }` — «копія» `T`. З цієї заготовки починаються всі перетворення.

Mapped type — це **окремий** вид типу, не index signature. Він може бути лише цілим типовим виразом (`type X = { [K in ...]: ... }`): в `interface` такий запис не працює (TS сприймає його як обчислюване ім'я властивості і видає кілька незрозумілих помилок), а поряд з `[K in ...]` не можна оголосити інші властивості.

```ts
type AlsoBad = {
  [K in "a" | "b"]: number;
  extra: string;
};
type Ok = { [K in "a" | "b"]: number } & { extra: string };
```

```text
✗ рядок 3, TS7061: A mapped type may not declare properties or methods.
```

## 2. Модифікатори: `readonly` і `?`, їх додавання і видалення

```ts
type User = { id: number; name?: string; readonly token: string };
type RO = { readonly [K in keyof User]: User[K] };
type Opt = { [K in keyof User]?: User[K] };
type Mutable = { -readonly [K in keyof User]: User[K] };
type Req = { [K in keyof User]-?: User[K] };
```

```text
RO: { readonly id: number; readonly name?: string | undefined; readonly token: string; }
Opt: { id?: number | undefined; name?: string | undefined; readonly token?: string | undefined; }
Mutable: { id: number; name?: string | undefined; token: string; }
Req: { id: number; name: string; readonly token: string; }
```

- `readonly` / `?` перед/після ключа — **додати** модифікатор (`+readonly`, `+?` — те саме, явно).
- `-readonly` / `-?` — **прибрати** модифікатор.

Так визначені вбудовані утиліти:

```ts
type MyPartial<T> = { [K in keyof T]?: T[K] };
type MyRequired<T> = { [K in keyof T]-?: T[K] };
type MyReadonly<T> = { readonly [K in keyof T]: T[K] };
type MyMutable<T> = { -readonly [K in keyof T]: T[K] };
type U = { a?: number; readonly b: string };
type A = MyRequired<U>;
type B = MyMutable<U>;
```

```text
A: { a: number; readonly b: string; }
B: { a?: number | undefined; b: string; }
```

Зверни увагу: `-?` прибирає не лише `?`, а й `undefined`, який був доданий через `?`. Але якщо `undefined` записаний явно в тип (`a: number | undefined`), `-?` його не чіпає.

```ts
type U = { a?: number; b: string | undefined };
type R = Required<U>;
```

```text
R: { a: number; b: string | undefined; }
```

## 3. Гомоморфні mapped types: збереження модифікаторів

Mapped type виду `{ [K in keyof T]: ... }` (по `keyof` якогось `T`) називають **гомоморфним**. Він **зберігає** модифікатори `?` і `readonly` вихідного типу:

```ts
type User = { id: number; name?: string; readonly token: string };
type Boxed = { [K in keyof User]: { value: User[K] } };
type Keys = keyof User;
type NotHomomorphic = { [K in Keys]: User[K] };
```

```text
Boxed: { id: { value: number; }; name?: { value: string | undefined; } | undefined; readonly token: { value: string; }; }
NotHomomorphic: { id: number; name: string | undefined; token: string; }
```

У першому випадку `name?` і `readonly token` збереглися. У другому `Keys` — вже окремий union, зв'язок з `User` втрачено, тож модифікатори не копіюються. Різниця тонка, але пояснює, чому `Pick` зберігає модифікатори, а `Record<keyof T, ...>` — ні.

### 3.1. Гомоморфні mapped types на масивах і кортежах

Якщо гомоморфний mapped type застосувати до масиву чи кортежу (через параметр типу), результат — теж масив/кортеж, а не об'єкт з усіма методами:

```ts
type Boxify<T> = { [K in keyof T]: { v: T[K] } };
type A = Boxify<[number, string]>;
type B = Boxify<string[]>;
type Nullable<T> = { [K in keyof T]: T[K] | null };
type C = Nullable<readonly [1, 2]>;
```

```text
A: [{ v: number; }, { v: string; }]
B: { v: string; }[]
C: readonly [1 | null, 2 | null]
```

Це працює лише тоді, коли `T` — **параметр типу**. Якщо написати `{ [K in keyof [number, string]]: ... }` напряму, TS переберe всі ключі кортежу, включно з `length` і методами.

## 4. Перейменування ключів: `as` (TS 4.1)

Після `in` можна написати `as НовийКлюч`, щоб змінити ім'я властивості:

```ts
type User = { id: number; name: string };
type Getters<T> = { [K in keyof T as `get${Capitalize<string & K>}`]: () => T[K] };
type G = Getters<User>;
type Prefixed<T, P extends string> = { [K in keyof T as `${P}${string & K}`]: T[K] };
type Pf = Prefixed<User, "user_">;
```

```text
G: { getId: () => number; getName: () => string; }
Pf: { user_id: number; user_name: string; }
```

`string & K` потрібен, бо `keyof T` може містити `number` і `symbol`, а в шаблонний рядок можна підставляти лише `string | number | bigint | boolean | null | undefined`. Перетин зі `string` відкидає `symbol` (і числові ключі, якщо їх немає як рядків).

### 4.1. Фільтрація ключів через `never`

Якщо `as` дає `never`, властивість **зникає**:

```ts
type User = { id: number; name: string; email: string; active: boolean };
type OnlyStrings<T> = { [K in keyof T as T[K] extends string ? K : never]: T[K] };
type S = OnlyStrings<User>;
type MyOmit<T, Drop extends PropertyKey> = { [K in keyof T as K extends Drop ? never : K]: T[K] };
type O = MyOmit<User, "email" | "active">;
```

```text
S: { name: string; email: string; }
O: { id: number; name: string; }
```

Mapped type з `as` теж вважається гомоморфним і зберігає модифікатори.

### 4.2. Перебір union об'єктів

`K in` можна перебирати не лише ключі, а й **будь-який union**, а через `as` — обчислити ключ з члена union:

```ts
type Ev = { type: "click"; x: number } | { type: "key"; code: string };
type ByType = { [E in Ev as E["type"]]: E };
type Handlers = { [E in Ev as `on${Capitalize<E["type"]>}`]: (e: E) => void };
```

```text
ByType: { click: { type: "click"; x: number; }; key: { type: "key"; code: string; }; }
Handlers: { onClick: (e: { type: "click"; x: number; }) => void; onKey: (e: { type: "key"; code: string; }) => void; }
```

## 5. Ключі з union літералів: `Record`

```ts
type MyRecord<K extends PropertyKey, V> = { [P in K]: V };
type Status = "idle" | "loading" | "done";
type Labels = MyRecord<Status, string>;
type Dict = MyRecord<string, number>;
```

```text
Labels: { idle: string; loading: string; done: string; }
Dict: { [x: string]: number; }
```

Коли `K` — `string`, mapped type вироджується в index signature. `Record` — найпростіший негомоморфний mapped type.

## 6. Mapped type + indexed access: union з усіх ключів

Конструкція «збудувати об'єкт і одразу індексувати всіма ключами» дає union, обчислений для кожного ключа:

```ts
type User = { id: number; name: string; tags: string[] };
type Entries<T> = { [K in keyof T]: [K, T[K]] }[keyof T];
type E = Entries<User>;
type Setter<T> = { [K in keyof T]: { key: K; value: T[K] } }[keyof T];
type S = Setter<User>;
```

```text
E: ["id", number] | ["name", string] | ["tags", string[]]
S: { key: "id"; value: number; } | { key: "name"; value: string; } | { key: "tags"; value: string[]; }
```

`Setter<User>` — дискримінантний union: якщо `key` — `"id"`, то `value` — `number`. Звичайний `{ key: keyof User; value: User[keyof User] }` такого зв'язку не має.

## 7. Глибокі (рекурсивні) mapped types

```ts
type DeepReadonly<T> = T extends (...args: any[]) => any
  ? T
  : T extends object
    ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
    : T;
type Conf = { db: { host: string; ports: number[] }; debug: boolean };
type DR = DeepReadonly<Conf>;
declare const c: DR;
c.db.host = "x";
c.db.ports.push(1);
const h = c.db.host;
```

```text
h: string
✗ рядок 9, TS2540: Cannot assign to 'host' because it is a read-only property.
✗ рядок 10, TS2339: Property 'push' does not exist on type 'readonly number[]'.
```

Функції треба обробити окремо: інакше `DeepReadonly` спробує перебрати їхні властивості і зламає тип. Масиви обробляються автоматично завдяки гомоморфності (§3.1): `number[]` → `readonly number[]`. Детально — [recursive-types.md](recursive-types.md).

## 8. Як TS показує mapped types

Редактор інколи показує mapped type в «згорнутому» вигляді (`Partial<User>`), інколи — розгорнутим. Щоб примусово розгорнути, використовують помічник `Prettify`:

```ts
type Prettify<T> = { [K in keyof T]: T[K] } & {};
type A = { a: 1 } & { b: 2 };
type B = Prettify<A>;
```

```text
B: { a: 1; b: 2; }
```

`Prettify` — це тотожний гомоморфний mapped type: він «зливає» intersection в один об'єкт. `& {}` змушує TS обчислити результат замість показу псевдоніма.

## 9. Кілька способів зрозуміти

| Модель | Що вона пояснює |
|---|---|
| **`for...in` для типів** | `[K in Keys]` — цикл по ключах, тіло — тип властивості |
| **`Array.map` для об'єктів** | кожну властивість перетворено функцією `K ↦ тип` |
| **Шаблон-копія + зміни** | `{ [K in keyof T]: T[K] }` — копія; модифікатори, `as` і тип значення — правки |
| **Фільтр через `never`** | ключ, перейменований у `never`, зникає — як `filter` |

### Ключовий приклад: форма з помилками і «брудними» полями

Задача: з `type Form = { email: string; age: number; agree: boolean }` отримати типи для стану помилок, «торкнутих» полів і обробників.

**Спосіб 1 — `Record` по ключах:**

```ts
type Form = { email: string; age: number; agree: boolean };
type Touched = Record<keyof Form, boolean>;
```

```text
Touched: { email: boolean; age: boolean; agree: boolean; }
```

**Спосіб 2 — гомоморфний mapped type з `?`:**

```ts
type Form = { email: string; age: number; agree: boolean };
type Errors = { [K in keyof Form]?: string };
```

```text
Errors: { email?: string | undefined; age?: string | undefined; agree?: string | undefined; }
```

**Спосіб 3 — перейменування ключів для обробників:**

```ts
type Form = { email: string; age: number; agree: boolean };
type Handlers = { [K in keyof Form as `on${Capitalize<K>}Change`]: (value: Form[K]) => void };
```

```text
Handlers: { onEmailChange: (value: string) => void; onAgeChange: (value: number) => void; onAgreeChange: (value: boolean) => void; }
```

**Спосіб 4 — union «подій зміни» з точним типом значення:**

```ts
type Form = { email: string; age: number; agree: boolean };
type Change = { [K in keyof Form]: { field: K; value: Form[K] } }[keyof Form];
function apply(form: Form, c: Change) {
  if (c.field === "age") {
    const v = c.value;
  }
}
const bad: Change = { field: "age", value: "x" };
```

```text
v: number
✗ рядок 8, TS2322: Type '{ field: "age"; value: string; }' is not assignable to type 'Change'.
```

## 10. Типові помилки

| Помилка | Чому так | Як правильно |
|---|---|---|
| `[K in ...]` в `interface` | mapped types — лише в `type` | `type` |
| Додаткові властивості поряд з `[K in ...]` | синтаксично заборонено | `&` з іншим типом |
| `` `get${K}` `` без `string & K` | `K` може бути `symbol` | `string & K` або `Extract<K, string>` |
| Очікувати збереження `?` у `[K in Keys]` | не гомоморфний, якщо `Keys` — окремий union | `[K in keyof T]` |
| `DeepReadonly` ламає методи | перебирає властивості функцій | окрема гілка для функцій |
| `{ key: keyof T; value: T[keyof T] }` для пар | губиться зв'язок ключ–значення | `{ [K in keyof T]: {...} }[keyof T]` |
| `-?` не прибрав `undefined` | явний `\| undefined` не чіпається | `NonNullable<T[K]>` |

## 11. Шпаргалка

- `{ [K in Keys]: V }` — базова форма; `{ [K in keyof T]: T[K] }` — копія `T`.
- Модифікатори: `readonly`, `?`, `-readonly`, `-?` (і явні `+`).
- Гомоморфні (`keyof T`) зберігають `?`/`readonly` і перетворюють масиви/кортежі в масиви/кортежі.
- `as`: перейменування ключів; `as never` — видалити ключ.
- `K in Union` + `as` — ключі з членів union.
- `{ [K in keyof T]: X<K> }[keyof T]` — union по всіх ключах.
- `Prettify<T> = { [K in keyof T]: T[K] } & {}` — розгорнути тип.

---

## Задачі для закріплення

### Рівень 1. Синтаксис

**1.** Який тип має `X`?

```ts
type X = { [K in "a" | "b"]: K };
```

**2.** Який тип має `X`?

```ts
type U = { id: number; ok: boolean };
type X = { [K in keyof U]: U[K][] };
```

**3.** Який тип має `X`?

```ts
type U = { id: number; ok: boolean };
type X = { [K in keyof U]: () => U[K] };
```

**4.** Що скаже компілятор?

```ts
interface I {
  [K in "a"]: number;
}
```

**5.** Що скаже компілятор?

```ts
type M = {
  [K in "a"]: number;
  b: string;
};
```

**6.** Який тип має `X`?

```ts
type X = { [K in never]: string };
```

**7.** Який тип має `X`?

```ts
type X = { [K in string]: boolean };
```

**8.** Який тип має `X`?

```ts
type X = { [K in 1 | 2]: `n${K}` };
```

**9.** Який тип має `X`?

```ts
type X = Record<"x" | "y", [number, number]>;
```

**10.** Чим mapped type відрізняється від index signature?

### Рівень 2. Модифікатори і гомоморфність

**11.** Який тип має `X`?

```ts
type U = { a: 1; b?: 2 };
type X = { [K in keyof U]-?: U[K] };
```

**12.** Який тип має `X`?

```ts
type U = { readonly a: 1; b: 2 };
type X = { -readonly [K in keyof U]: U[K] };
```

**13.** Який тип має `X`?

```ts
type U = { a: 1; b: 2 };
type X = { readonly [K in keyof U]?: U[K] };
```

**14.** Який тип має `X`?

```ts
type U = { a?: 1; readonly b: 2 };
type X = { [K in keyof U]: string };
```

**15.** Який тип має `X`?

```ts
type U = { a?: 1; readonly b: 2 };
type Ks = keyof U;
type X = { [K in Ks]: string };
```

**16.** Який тип має `X`?

```ts
type U = { a?: 1; readonly b: 2 };
type X = Record<keyof U, string>;
```

**17.** Який тип має `X`?

```ts
type U = { a?: 1; readonly b: 2 };
type X = Pick<U, "a" | "b">;
```

**18.** Який тип має `X`?

```ts
type U = { a: number | undefined; b?: number };
type X = Required<U>;
```

**19.** Який тип має `X`?

```ts
type N<T> = { [K in keyof T]: T[K] | null };
type X = N<[1, "a"]>;
```

**20.** Який тип має `X`?

```ts
type N<T> = { [K in keyof T]: T[K] | null };
type X = N<boolean[]>;
```

### Рівень 3. Перейменування і фільтрація

**21.** Який тип має `X`?

```ts
type U = { id: number; name: string };
type X = { [K in keyof U as `${K}Changed`]: boolean };
```

**22.** Який тип має `X`?

```ts
type U = { id: number; name: string };
type X = { [K in keyof U as Uppercase<K>]: U[K] };
```

**23.** Що скаже компілятор?

```ts
type G<T> = { [K in keyof T as `get${K}`]: T[K] };
```

**24.** Який тип має `X`?

```ts
type U = { id: number; name: string; age: number };
type X = { [K in keyof U as U[K] extends number ? K : never]: U[K] };
```

**25.** Який тип має `X`?

```ts
type U = { id: number; _secret: string; name: string };
type X = { [K in keyof U as K extends `_${string}` ? never : K]: U[K] };
```

**26.** Який тип має `X`?

```ts
type U = { a?: 1; b: 2 };
type X = { [K in keyof U as `x_${K}`]: U[K] };
```

**27.** Який тип має `X`?

```ts
type Ev = { t: "a"; n: 1 } | { t: "b"; s: "x" };
type X = { [E in Ev as E["t"]]: E };
```

**28.** Який тип має `X`?

```ts
type X = { [K in "a" | "b" as K extends "a" ? "first" : "second"]: K };
```

**29.** Який тип має `X`?

```ts
type U = { a: 1; b: 2 };
type X = { [K in keyof U as "same"]: U[K] };
```

**30.** Навіщо в `` `get${string & K}` `` писати `string & K`?

### Рівень 4. Union по ключах, глибокі типи

**31.** Який тип має `X`?

```ts
type U = { a: 1; b: "x" };
type X = { [K in keyof U]: [K, U[K]] }[keyof U];
```

**32.** Що скаже компілятор?

```ts
type U = { id: number; name: string };
type Change = { [K in keyof U]: { key: K; value: U[K] } }[keyof U];
const c: Change = { key: "id", value: "1" };
```

**33.** Що скаже компілятор?

```ts
type U = { id: number; name: string };
type Loose = { key: keyof U; value: U[keyof U] };
const c: Loose = { key: "id", value: "1" };
```

**34.** Який тип має `X`?

```ts
type Prettify<T> = { [K in keyof T]: T[K] } & {};
type X = Prettify<{ a: 1 } & { b?: 2 }>;
```

**35.** Що скаже компілятор?

```ts
type DR<T> = T extends object ? { readonly [K in keyof T]: DR<T[K]> } : T;
declare const v: DR<{ a: { b: number[] } }>;
v.a.b.push(1);
```

**36.** Який тип має `X`?

```ts
type DP<T> = T extends object ? { [K in keyof T]?: DP<T[K]> } : T;
type X = DP<{ a: { b: 1 } }>;
```

**37.** Який тип має `X`?

```ts
type Fns<T> = { [K in keyof T]: T[K] extends (...a: any[]) => any ? K : never }[keyof T];
type X = Fns<{ a: () => void; b: 1; c(x: number): string }>;
```

**38.** Що виведе програма?

```ts
function mapObj<T extends object, U>(o: T, f: (v: T[keyof T], k: keyof T) => U) {
  const out = {} as { [K in keyof T]: U };
  for (const k in o) out[k] = f(o[k], k);
  return out;
}
console.log(mapObj({ a: 1, b: 2 }, (v, k) => String(k) + v));
```

**39.** Який тип має `X`?

```ts
type Mut<T> = { -readonly [K in keyof T]: T[K] };
type X = Mut<readonly string[]>;
```

**40.** Що таке гомоморфний mapped type і яку властивість він має?

### Рівень 5. Практика

**41.** Напишіть `Nullable<T>` — усі властивості можуть бути `null`.

**42.** Напишіть `Setters<T>` — для кожного поля метод `set<Name>(v)`.

**43.** Напишіть `PartialBy<T, K>` — зробити необов’язковими лише ключі `K`.

**44.** Напишіть `DeepPartial<T>`, що не чіпає функції.

**45.** Напишіть `Invert<T>` — поміняти ключі і значення об’єкта з рядковими значеннями.

**46.** Напишіть `EventHandlers<E>` для мапи подій `E` (назва → payload): `{ onX: (p: E["x"]) => void }`.

**47.** Чому `Record<keyof T, X>` не зберігає `?` з `T`, а `{ [K in keyof T]: X }` зберігає?

**48.** Що станеться з властивістю, якщо в `as` вийде `never`?

**49.** Навіщо `& {}` у `Prettify`?

**50.** Чому `DeepReadonly` має окремо обробляти функції?

### Відповіді

1. `{ a: "a"; b: "b"; }`
2. `{ id: number[]; ok: boolean[]; }`
3. `{ id: () => number; ok: () => boolean; }`
4. Помилка `TS7061: A mapped type may not declare properties or methods.`
5. Помилка `TS7061: A mapped type may not declare properties or methods.`
6. `{}`
7. `{ [x: string]: boolean; }`
8. `{ 1: "n1"; 2: "n2"; }`
9. `{ x: [number, number]; y: [number, number]; }`
10. Index signature описує довільні ключі одного типу; mapped type перебирає конкретний union ключів і може для кожного ключа обчислити свій тип властивості, модифікатори та нове ім’я
11. `{ a: 1; b: 2; }`
12. `{ a: 1; b: 2; }`
13. `{ readonly a?: 1 | undefined; readonly b?: 2 | undefined; }`
14. `{ a?: string | undefined; readonly b: string; }`
15. `{ a: string; b: string; }`
16. `{ a: string; b: string; }`
17. `{ a?: 1 | undefined; readonly b: 2; }`
18. `{ a: number | undefined; b: number; }`
19. `[1 | null, "a" | null]`
20. `(boolean | null)[]`
21. `{ idChanged: boolean; nameChanged: boolean; }`
22. `{ ID: number; NAME: string; }`
23. Помилка `TS2322: Type 'K' is not assignable to type 'string | number | bigint | boolean | null | undefined'.`
24. `{ id: number; age: number; }`
25. `{ id: number; name: string; }`
26. `{ x_a?: 1 | undefined; x_b: 2; }`
27. `{ a: { t: "a"; n: 1; }; b: { t: "b"; s: "x"; }; }`
28. `{ first: "a"; second: "b"; }`
29. `{ same: 1 | 2; }`
30. `keyof T` може містити `symbol`, а symbol не можна підставити в шаблонний рядок; перетин зі `string` лишає лише рядкові ключі
31. `["a", 1] | ["b", "x"]`
32. Помилка `TS2322: Type '{ key: "id"; value: string; }' is not assignable to type 'Change'.`
33. Компілюється без помилок
34. `{ a: 1; b?: 2 | undefined; }`
35. Помилка `TS2339: Property 'push' does not exist on type 'readonly number[]'.`
36. `{ a?: { b?: 1 | undefined; } | undefined; }`
37. `"a" | "c"`
38. `{ a: 'a1', b: 'b2' }`
39. `string[]`
40. Mapped type виду `{ [K in keyof T]: ... }` для параметра `T`; він зберігає модифікатори `?` і `readonly` вихідного типу, а для масивів і кортежів дає масив чи кортеж
41. Один із розв’язків:

    ```ts
    type Nullable<T> = { [K in keyof T]: T[K] | null };
    ```
42. Один із розв’язків:

    ```ts
    type Setters<T> = { [K in keyof T as `set${Capitalize<string & K>}`]: (v: T[K]) => void };
    ```
43. Один із розв’язків:

    ```ts
    type PartialBy<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;
    ```
44. Один із розв’язків:

    ```ts
    type DeepPartial<T> = T extends (...args: any[]) => any ? T : T extends object ? { [K in keyof T]?: DeepPartial<T[K]> } : T;
    ```
45. Один із розв’язків:

    ```ts
    type Invert<T extends Record<PropertyKey, PropertyKey>> = { [K in keyof T as T[K]]: K };
    ```
46. Один із розв’язків:

    ```ts
    type EventHandlers<E> = { [K in keyof E as `on${Capitalize<string & K>}`]: (payload: E[K]) => void };
    ```
47. `Record` перебирає вже обчислений union ключів `K`, без зв’язку з `T`, тож це не гомоморфний mapped type; `[K in keyof T]` прямо посилається на `T` і копіює його модифікатори
48. Вона буде видалена з результату — так фільтрують ключі в mapped types
49. Щоб TS обчислив і показав розгорнутий об’єктний тип замість псевдоніма чи intersection
50. Функція — теж `object`, і без окремої гілки mapped type перебере її властивості, перетворивши функцію на звичайний об’єкт без сигнатури виклику
