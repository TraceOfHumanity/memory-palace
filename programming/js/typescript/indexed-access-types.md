# TypeScript: indexed access types — `T[K]`

**Indexed access type** `T[K]` — тип властивості `K` у типі `T`. Синтаксис той самий, що й доступ до властивості в JS (`obj["key"]`), але працює з типами: замість значення ключа — тип ключа, замість значення властивості — її тип. Разом з `keyof` це головний інструмент «навігації» по типах.

Пов'язані нотатки: [TypeScript — зміст](TypeScript%20—%20зміст.md), [typeof-and-keyof.md](typeof-and-keyof.md), [generics.md](generics.md), [mapped-types.md](mapped-types.md), [conditional-types.md](conditional-types.md), [objects-and-structural-typing.md](objects-and-structural-typing.md).

Під прикладами коду стоїть блок результатів: `ім'я: тип` — тип, який виводить компілятор; `✗ рядок N, TSxxxx` — помилка компілятора в рядку N блоку; `▶` — те, що програма друкує в консоль.

---

## 1. Базовий синтаксис

```ts
type User = {
  id: number;
  name: string;
  address: { city: string; zip: string };
  tags: string[];
};
type Id = User["id"];
type City = User["address"]["city"];
type Tags = User["tags"];
type Missing = User["email"];
```

```text
Id: number
City: string
Tags: string[]
✗ рядок 10, TS2339: Property 'email' does not exist on type 'User'.
```

- Індекс — це **тип**, а не значення: `User["id"]`, де `"id"` — рядковий літеральний тип.
- Ланцюжок працює як у JS: `User["address"]["city"]`.
- Крапковий запис (`User.id`) у типах **не** працює — лише квадратні дужки.

```ts
type User = { id: number };
type X = User.id;
```

```text
✗ рядок 2, TS2713: Cannot access 'User.id' because 'User' is a type, but not a namespace. Did you mean to retrieve the type of the property 'id' in 'User' with 'User["id"]'?
```

## 2. Індекс — будь-який тип ключа, зокрема union

Оскільки індекс — тип, туди можна підставити union. Результат — union типів відповідних властивостей:

```ts
type User = { id: number; name: string; active: boolean };
type IdOrName = User["id" | "name"];
type AllValues = User[keyof User];
```

```text
IdOrName: string | number
AllValues: string | number | boolean
```

`T[keyof T]` — «union типів усіх значень» — один з найчастіших прийомів. Його часто називають `ValueOf<T>`.

Індекс можна взяти з **типу-псевдоніма** або параметра типу, але не зі змінної:

```ts
type User = { id: number; name: string };
type Key = "name";
type A = User[Key];
const key = "name";
type B = User[key];
type C = User[typeof key];
```

```text
A: string
C: string
✗ рядок 5, TS2538: Type 'key' cannot be used as an index type.
✗ рядок 5, TS2749: 'key' refers to a value, but is being used as a type here. Did you mean 'typeof key'?
```

## 3. Масиви і кортежі: `T[number]`

Масив — об'єкт з числовими ключами. Тому індексувати його типом `number` означає «тип будь-якого елемента»:

```ts
type Arr = string[];
type El = Arr[number];
type Tuple = [string, number, boolean];
type First = Tuple[0];
type AnyEl = Tuple[number];
type Len = Tuple["length"];
type Out = Tuple[3];
```

```text
El: string
First: string
AnyEl: string | number | boolean
Len: 3
✗ рядок 7, TS2493: Tuple type 'Tuple' of length '3' has no element at index '3'.
```

- `T[number]` для масиву — тип елемента; для кортежу — union усіх елементів.
- Для кортежу можна брати конкретну позицію (`[0]`) і довжину (`["length"]`, це літерал).
- Вихід за межі кортежу — помилка.

### 3.1. Тип елемента масиву зі значення

Найпоширеніша комбінація з `typeof` ([typeof-and-keyof.md](typeof-and-keyof.md)) і `as const` ([const-assertions.md](const-assertions.md)):

```ts
const roles = ["admin", "editor", "viewer"] as const;
type Role = (typeof roles)[number];
const users = [
  { id: 1, role: "admin" },
  { id: 2, role: "viewer" },
];
type UserItem = (typeof users)[number];
type UserRole = (typeof users)[number]["role"];
```

```text
Role: "admin" | "editor" | "viewer"
UserItem: { id: number; role: string; }
UserRole: string
```

## 4. Index signatures і `T[string]`

```ts
type Dict = { [key: string]: number };
type V = Dict[string];
type V2 = Dict["anything"];
type NumDict = { [i: number]: boolean };
type V3 = NumDict[number];
type V4 = NumDict[string];
```

```text
V: number
V2: number
V3: boolean
✗ рядок 6, TS2537: Type 'NumDict' has no matching index signature for type 'string'.
```

Для типу з рядковим index signature будь-який рядковий ключ дає тип значення. А от для числового signature індексувати `string` не можна.

## 5. Indexed access у generics

```ts
function get<T, K extends keyof T>(obj: T, key: K): T[K] {
  return obj[key];
}
const u = { id: 1, tags: ["a"] };
const t = get(u, "tags");
function first<T extends readonly unknown[]>(xs: T): T[0] {
  return xs[0];
}
const f = first([1, "a"] as const);
```

```text
t: string[]
f: 1
```

Без обмеження `K extends keyof T` написати `T[K]` не можна — TS не знає, що `K` є ключем `T`:

```ts
type Bad<T, K> = T[K];
type Good<T, K extends keyof T> = T[K];
type Safe<T, K> = K extends keyof T ? T[K] : never;
type S = Safe<{ a: 1 }, "a" | "b">;
```

```text
S: 1
✗ рядок 1, TS2536: Type 'K' cannot be used to index type 'T'.
```

Варіант `Safe` через умовний тип ([conditional-types.md](conditional-types.md)) дозволяє будь-який `K` і повертає `never` для неіснуючих ключів.

### 5.1. Запис у `T[K]` усередині generic

Читання `obj[key]` дає `T[K]`. А от **запис** у `T[K]` значення, тип якого обчислений не з `T[K]`, зазвичай не дозволений:

```ts
function setFirst<T, K extends keyof T>(obj: T, key: K, value: T[K]) {
  obj[key] = value;
}
function reset<T extends { count: number }>(obj: T) {
  obj.count = 0;
}
function resetKey<T extends Record<string, number>, K extends keyof T>(obj: T, key: K) {
  obj[key] = 0;
}
```

```text
✗ рядок 8, TS2322: Type 'number' is not assignable to type 'T[K]'.
```

Чому останнє — помилка? Бо `T[K]` може бути вужчим за `number`: `T` міг бути `{ a: 5 }`, тоді `T["a"]` = `5`, і `0` туди не підходить.

## 6. Indexed access і union об'єктів

Доступ розподіляється по членах union:

```ts
type Cat = { kind: "cat"; sound: "meow" };
type Dog = { kind: "dog"; sound: "woof" };
type Kind = (Cat | Dog)["kind"];
type Sound = (Cat | Dog)["sound"];
type Pet = Cat | Dog;
type OnlyCat = Extract<Pet, { kind: "cat" }>["sound"];
```

```text
Kind: "cat" | "dog"
Sound: "meow" | "woof"
OnlyCat: "meow"
```

Але індекс мусить існувати в **кожному** члені union:

```ts
type A = { a: 1; common: 0 };
type B = { b: 2; common: 0 };
type X = (A | B)["a"];
type Y = (A | B)["common"];
```

```text
Y: 0
✗ рядок 3, TS2339: Property 'a' does not exist on type 'A | B'.
```

## 7. Необов'язкові властивості і `readonly`

```ts
type P = { name?: string; readonly id: number };
type N = P["name"];
type I = P["id"];
type R = Required<P>["name"];
```

```text
N: string | undefined
I: number
R: string
```

- Тип необов'язкової властивості включає `undefined`.
- `readonly` не впливає на тип властивості (це модифікатор, а не частина типу).

## 8. Глибокий доступ і «шляхи»

Для глибоко вкладених конфігурацій часто потрібен тип за шляхом `"a.b.c"`. Це поєднання indexed access з template literal types і рекурсією ([recursive-types.md](recursive-types.md)):

```ts
type Get<T, Path extends string> = Path extends `${infer Head}.${infer Rest}`
  ? Head extends keyof T
    ? Get<T[Head], Rest>
    : never
  : Path extends keyof T
    ? T[Path]
    : never;
type Config = { db: { host: string; port: number }; debug: boolean };
type Port = Get<Config, "db.port">;
type Debug = Get<Config, "debug">;
type Nope = Get<Config, "db.user">;
```

```text
Port: number
Debug: boolean
Nope: never
```

## 9. Кілька способів зрозуміти

| Модель | Що вона пояснює |
|---|---|
| **«Доступ до властивості» на рівні типів** | `T["k"]` — те саме, що `obj.k`, але для типів |
| **Функція від двох типів** | `(T, K) ↦ тип властивості`; union у `K` → union результатів |
| **Масив — об'єкт з числовими ключами** | `T[number]` — тип елемента, `T["length"]` — довжина |
| **Протилежність `keyof`** | `keyof` дає ключі, `T[K]` за ключами дає значення; `T[keyof T]` — усі значення |

### Ключовий приклад: тип payload події

Задача: є мапа подій `Events`; потрібна функція `on(name, handler)`, де handler отримує правильний payload.

```ts
type Events = {
  login: { userId: string };
  logout: undefined;
  error: { code: number; message: string };
};
```

**Спосіб 1 — `T[K]` в generic-функції:**

```ts
type Events = {
  login: { userId: string };
  logout: undefined;
  error: { code: number; message: string };
};
declare function on<K extends keyof Events>(name: K, handler: (payload: Events[K]) => void): void;
on("error", (p) => {
  const c = p.code;
});
on("login", (p) => p.code);
```

```text
c: number
✗ рядок 10, TS2339: Property 'code' does not exist on type '{ userId: string; }'.
```

**Спосіб 2 — тип одного обробника окремо:**

```ts
type Events = {
  login: { userId: string };
  error: { code: number; message: string };
};
type Handler<K extends keyof Events> = (payload: Events[K]) => void;
const h: Handler<"login"> = (p) => {
  const id = p.userId;
};
```

```text
id: string
```

**Спосіб 3 — union усіх payload через `Events[keyof Events]`:**

```ts
type Events = {
  login: { userId: string };
  error: { code: number; message: string };
};
type AnyPayload = Events[keyof Events];
```

```text
AnyPayload: { userId: string; } | { code: number; message: string; }
```

**Спосіб 4 — дискримінантний union подій через mapped type** ([mapped-types.md](mapped-types.md)):

```ts
type Events = {
  login: { userId: string };
  error: { code: number; message: string };
};
type EventObj = { [K in keyof Events]: { type: K; payload: Events[K] } }[keyof Events];
function handle(e: EventObj) {
  if (e.type === "error") {
    const m = e.payload.message;
  }
}
```

```text
EventObj: { type: "login"; payload: { userId: string; }; } | { type: "error"; payload: { code: number; message: string; }; }
m: string
```

Останній прийом `{ [K in keyof T]: ... }[keyof T]` — mapped type, з якого одразу беруть union усіх значень, — дуже поширений.

## 10. Типові помилки

| Помилка | Чому так | Як правильно |
|---|---|---|
| `User.id` у типі | крапковий запис лише для просторів імен | `User["id"]` |
| `User[key]`, де `key` — змінна | індекс — тип, а не значення | `User[typeof key]` |
| `T[K]` без `K extends keyof T` | TS не знає, що `K` — ключ | обмеження або умовний тип |
| `(A \| B)["a"]`, де `a` лише в `A` | ключ мусить бути в усіх членах | звузити через `Extract` |
| `Tuple[5]` поза довжиною | помилка індексу | `Tuple[number]` або перевірка довжини |
| Запис `obj[key] = 0` у generic | `T[K]` може бути вужчим за `number` | приймати `value: T[K]` |
| Забути `undefined` у `T["optional"]` | тип необов'язкової властивості включає його | `NonNullable<T["k"]>` або `Required<T>["k"]` |

## 11. Шпаргалка

- `T["k"]` — тип властивості; ланцюжки `T["a"]["b"]`.
- `T["a" | "b"]` = `T["a"] | T["b"]`; `T[keyof T]` — усі значення.
- `T[number]` — елемент масиву / union елементів кортежу; `T[0]`; `T["length"]`.
- `(typeof arr)[number]`, `(typeof obj)[keyof typeof obj]`.
- Generic: `<T, K extends keyof T>(…): T[K]`.
- `(A | B)["k"]` розподіляється, але `k` має бути в усіх членах.
- `{ [K in keyof T]: X<K> }[keyof T]` — union, побудований по всіх ключах.

---

## Задачі для закріплення

### Рівень 1. Доступ до властивостей

**1.** Який тип має `X`?

```ts
type U = { id: number; meta: { created: Date } };
type X = U["meta"]["created"];
```

**2.** Який тип має `X`?

```ts
type U = { id: number; name: string; ok: boolean };
type X = U["id" | "ok"];
```

**3.** Який тип має `X`?

```ts
type U = { id: number; name: string };
type X = U[keyof U];
```

**4.** Що скаже компілятор?

```ts
type U = { id: number };
type X = U["ID"];
```

**5.** Що скаже компілятор?

```ts
type U = { id: number };
type X = U.id;
```

**6.** Що скаже компілятор?

```ts
type U = { id: number };
const k = "id";
type X = U[k];
```

**7.** Який тип має `X`?

```ts
type U = { id: number };
const k = "id";
type X = U[typeof k];
```

**8.** Який тип має `X`?

```ts
type U = { name?: string };
type X = U["name"];
```

**9.** Який тип має `X`?

```ts
type U = { readonly v: 1 };
type X = U["v"];
```

**10.** Який тип має `X`?

```ts
type U = { f(n: number): string };
type X = U["f"];
```

### Рівень 2. Масиви і кортежі

**11.** Який тип має `X`?

```ts
type X = boolean[][number];
```

**12.** Який тип має `X`?

```ts
type X = (string | number)[][number];
```

**13.** Який тип має `X`?

```ts
type Tp = [Date, string];
type X = Tp[1];
```

**14.** Який тип має `X`?

```ts
type Tp = [Date, string];
type X = Tp[number];
```

**15.** Який тип має `X`?

```ts
type Tp = [a: 1, b?: 2];
type X = Tp["length"];
```

**16.** Що скаже компілятор?

```ts
type Tp = [1, 2];
type X = Tp[2];
```

**17.** Який тип має `X`?

```ts
type X = string[]["length"];
```

**18.** Який тип має `X`?

```ts
const xs = [1, 2, 3] as const;
type X = (typeof xs)[number];
```

**19.** Який тип має `X`?

```ts
const users = [{ id: 1, n: "a" }];
type X = (typeof users)[number]["n"];
```

**20.** Який тип має `X`?

```ts
type Tp = [string, ...number[]];
type X = Tp[5];
```

### Рівень 3. Index signatures і union

**21.** Який тип має `X`?

```ts
type D = { [k: string]: Date };
type X = D["any"];
```

**22.** Що скаже компілятор?

```ts
type D = { [k: number]: Date };
type X = D[string];
```

**23.** Який тип має `X`?

```ts
type D = { [k: string]: Date };
type X = D[number];
```

**24.** Який тип має `X`?

```ts
type A = { t: "a"; v: number };
type B = { t: "b"; v: string };
type X = (A | B)["v"];
```

**25.** Що скаже компілятор?

```ts
type A = { a: 1 };
type B = { b: 2 };
type X = (A | B)["a"];
```

**26.** Який тип має `X`?

```ts
type A = { t: "a"; v: number };
type B = { t: "b"; v: string };
type X = Extract<A | B, { t: "b" }>["v"];
```

**27.** Який тип має `X`?

```ts
type A = { a: 1 };
type B = { b: 2 };
type X = (A & B)["b"];
```

**28.** Який тип має `X`?

```ts
type M = { a: { x: 1 }; b: { x: 2 } };
type X = M[keyof M]["x"];
```

**29.** Який тип має `X`?

```ts
type Ev = { click: { x: number }; key: { code: string } };
type X = { [K in keyof Ev]: { type: K } & Ev[K] }[keyof Ev];
```

**30.** Чому `(A | B)["k"]` — помилка, якщо `k` є лише в `A`?

### Рівень 4. Indexed access у generics

**31.** Який тип має `r`?

```ts
function get<T, K extends keyof T>(o: T, k: K): T[K] {
  return o[k];
}
const r = get({ d: new Date() }, "d");
```

**32.** Що скаже компілятор?

```ts
type G<T, K> = T[K];
```

**33.** Який тип має `X`?

```ts
type Safe<T, K> = K extends keyof T ? T[K] : undefined;
type X = Safe<{ a: 1 }, "a" | "z">;
```

**34.** Який тип має `r`?

```ts
function head<T extends readonly unknown[]>(xs: T): T[0] {
  return xs[0];
}
const r = head(["x", 1] as const);
```

**35.** Що скаже компілятор?

```ts
function zero<T extends Record<string, number>, K extends keyof T>(o: T, k: K) {
  o[k] = 0;
}
```

**36.** Що скаже компілятор?

```ts
function put<T, K extends keyof T>(o: T, k: K, v: T[K]) {
  o[k] = v;
}
put({ a: 1 }, "a", "x");
```

**37.** Який тип має `X`?

```ts
type Get<T, P extends string> = P extends `${infer H}.${infer R}` ? (H extends keyof T ? Get<T[H], R> : never) : P extends keyof T ? T[P] : never;
type X = Get<{ a: { b: { c: true } } }, "a.b.c">;
```

**38.** Який тип має `X`?

```ts
type Get<T, P extends string> = P extends `${infer H}.${infer R}` ? (H extends keyof T ? Get<T[H], R> : never) : P extends keyof T ? T[P] : never;
type X = Get<{ a: { b: 1 } }, "a.x">;
```

**39.** Що виведе програма?

```ts
function pluck<T, K extends keyof T>(xs: T[], k: K): T[K][] {
  return xs.map((x) => x[k]);
}
console.log(pluck([{ n: "a" }, { n: "b" }], "n"));
```

**40.** Чому у generic-функції не можна присвоїти `obj[key] = 0`, навіть якщо `T extends Record<string, number>`?

### Рівень 5. Практика

**41.** Опишіть тип `ElementOf<A>` — тип елемента будь-якого (зокрема readonly) масиву.

**42.** Опишіть тип `First<T>` — перший елемент кортежу або `never` для порожнього.

**43.** Опишіть тип `PropType<T, K>`, що повертає тип властивості або `never`, якщо ключа немає (без обмеження на `K`).

**44.** Для `type Api = { "/users": { res: string[] }; "/user": { res: { id: number } } }` напишіть сигнатуру `fetchApi(path)`, що повертає `Promise` з правильним `res`.

**45.** Перетворіть мапу `Events = { a: { x: number }; b: { y: string } }` на дискримінантний union `{ type: "a"; payload: {x:number} } | { type: "b"; payload: {y:string} }`.

**46.** Опишіть тип `Last<T>` — останній елемент кортежу через indexed access з довжиною (підказка: `[unknown, ...T]` зсуває індекси).

**47.** Як працює трюк `[unknown, ...T][T["length"]]` для останнього елемента?

**48.** Чим `T[number]` відрізняється від `keyof T` для масиву?

**49.** Як отримати union типів усіх значень об’єктного типу?

**50.** Що робить конструкція `{ [K in keyof T]: F<K> }[keyof T]`?

### Відповіді

1. `Date`
2. `number | boolean`
3. `string | number`
4. Помилка `TS2339: Property 'ID' does not exist on type 'U'.`
5. Помилка `TS2713: Cannot access 'U.id' because 'U' is a type, but not a namespace. Did you mean to retrieve the type of the property 'id' in 'U' with 'U["id"]'?`
6. Рядок 3: `TS2538: Type 'k' cannot be used as an index type.`; рядок 3: `TS2749: 'k' refers to a value, but is being used as a type here. Did you mean 'typeof k'?`
7. `number`
8. `string | undefined`
9. `1`
10. `(n: number) => string`
11. `boolean`
12. `string | number`
13. `string`
14. `string | Date`
15. `1 | 2`
16. Помилка `TS2493: Tuple type 'Tp' of length '2' has no element at index '2'.`
17. `number`
18. `1 | 2 | 3`
19. `string`
20. `number`
21. `Date`
22. Помилка `TS2537: Type 'D' has no matching index signature for type 'string'.`
23. `Date`
24. `string | number`
25. Помилка `TS2339: Property 'a' does not exist on type 'A | B'.`
26. `string`
27. `2`
28. `1 | 2`
29. `({ type: "click"; } & { x: number; }) | ({ type: "key"; } & { code: string; })`
30. Доступ розподіляється по кожному члену union, а в `B` властивості `k` немає, тому індекс недопустимий для всього union
31. `Date`
32. Помилка `TS2536: Type 'K' cannot be used to index type 'T'.`
33. `1 | undefined`
34. `"x"`
35. Помилка `TS2322: Type 'number' is not assignable to type 'T[K]'.`
36. Помилка `TS2345: Argument of type 'string' is not assignable to parameter of type 'number'.`
37. `true`
38. `never`
39. `[ 'a', 'b' ]`
40. Тип `T[K]` може бути вужчим за `number` (наприклад, літерал `5`), тож `0` туди не обов’язково підходить
41. Один із розв’язків:

    ```ts
    type ElementOf<A extends readonly unknown[]> = A[number];
    ```
42. Один із розв’язків:

    ```ts
    type First<T extends readonly unknown[]> = T extends readonly [] ? never : T[0];
    ```
43. Один із розв’язків:

    ```ts
    type PropType<T, K> = K extends keyof T ? T[K] : never;
    ```
44. Один із розв’язків:

    ```ts
    type Api = { "/users": { res: string[] }; "/user": { res: { id: number } } };
    declare function fetchApi<P extends keyof Api>(path: P): Promise<Api[P]["res"]>;
    ```
45. Один із розв’язків:

    ```ts
    type Events = { a: { x: number }; b: { y: string } };
    type EventUnion = { [K in keyof Events]: { type: K; payload: Events[K] } }[keyof Events];
    ```
46. Один із розв’язків:

    ```ts
    type Last<T extends readonly unknown[]> = [unknown, ...T][T["length"]];
    ```
47. Додавання елемента на початок зсуває всі індекси на 1, тож індекс, рівний довжині `T`, вказує саме на останній елемент `T`
48. `T[number]` — тип елементів; `keyof T` — тип ключів (`number` і назви методів масиву)
49. Індексувати його union усіх ключів: `T[keyof T]`
50. Будує mapped type, де кожному ключу відповідає тип `F<K>`, і одразу індексує його всіма ключами — отримуємо union `F<K>` по всіх ключах
