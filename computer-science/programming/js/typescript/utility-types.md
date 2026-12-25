# TypeScript: utility types — вбудовані перетворення типів

Utility types — generic-типи зі стандартної бібліотеки TS (`lib.es5.d.ts` і новіші), які перетворюють наявні типи: роблять поля необов'язковими, вибирають частину ключів, фільтрують union, витягають тип результату функції. Майже всі вони — короткі визначення на mapped types ([mapped-types.md](mapped-types.md)), conditional types ([conditional-types.md](conditional-types.md)) та `infer` ([infer.md](infer.md)). Знаючи ці визначення, легко передбачити поведінку і пастки.

Пов'язані нотатки: [TypeScript — зміст](TypeScript%20—%20зміст.md), [mapped-types.md](mapped-types.md), [conditional-types.md](conditional-types.md), [infer.md](infer.md), [typeof-and-keyof.md](typeof-and-keyof.md), [template-literal-types.md](template-literal-types.md).

Під прикладами коду стоїть блок результатів: `ім'я: тип` — тип, який виводить компілятор; `✗ рядок N, TSxxxx` — помилка компілятора в рядку N блоку; `▶` — те, що програма друкує в консоль.

---

## 0. Повна таблиця

| Утиліта | Визначення (спрощено) | Що робить |
|---|---|---|
| `Partial<T>` | `{ [K in keyof T]?: T[K] }` | усі поля необов'язкові |
| `Required<T>` | `{ [K in keyof T]-?: T[K] }` | усі поля обов'язкові |
| `Readonly<T>` | `{ readonly [K in keyof T]: T[K] }` | усі поля лише для читання |
| `Pick<T, K extends keyof T>` | `{ [P in K]: T[P] }` | лишити ключі `K` |
| `Omit<T, K extends keyof any>` | `Pick<T, Exclude<keyof T, K>>` | прибрати ключі `K` |
| `Record<K, V>` | `{ [P in K]: V }` | об'єкт з ключами `K` і значеннями `V` |
| `Exclude<T, U>` | `T extends U ? never : T` | прибрати з union члени, сумісні з `U` |
| `Extract<T, U>` | `T extends U ? T : never` | лишити в union члени, сумісні з `U` |
| `NonNullable<T>` | `T & {}` | прибрати `null` і `undefined` |
| `ReturnType<F>` | `F extends (...a: any) => infer R ? R : any` | тип результату |
| `Parameters<F>` | `F extends (...a: infer P) => any ? P : never` | кортеж параметрів |
| `ConstructorParameters<C>` | те саме для `new` | параметри конструктора |
| `InstanceType<C>` | `C extends abstract new (...a: any) => infer R ? R : any` | тип екземпляра |
| `ThisParameterType<F>` | `infer` на `this` | тип `this`-параметра |
| `OmitThisParameter<F>` | функція без `this` | прибрати `this`-параметр |
| `Awaited<T>` | рекурсивна розпаковка thenable | тип після `await` |
| `NoInfer<T>` | intrinsic | заборонити виведення з позиції |
| `Uppercase`, `Lowercase`, `Capitalize`, `Uncapitalize` | intrinsic | регістр рядкових літералів |

## 1. `Partial`, `Required`, `Readonly`

```ts
type User = { id: number; name: string; email?: string };
type P = Partial<User>;
type R = Required<User>;
type RO = Readonly<User>;
```

```text
P: { id?: number | undefined; name?: string | undefined; email?: string | undefined; }
R: { id: number; name: string; email: string; }
RO: { readonly id: number; readonly name: string; readonly email?: string | undefined; }
```

### 1.1. `Partial` для оновлень

Класичне застосування — функція оновлення, що приймає будь-яку підмножину полів:

```ts
type User = { id: number; name: string; email?: string };
function update(user: User, patch: Partial<User>): User {
  return { ...user, ...patch };
}
const u = update({ id: 1, name: "Ann" }, { email: "a@b.c" });
console.log(u);
```

```text
▶ { id: 1, name: 'Ann', email: 'a@b.c' }
```

Тонкощі:

- `Partial` неглибокий: вкладені об'єкти лишаються обов'язковими всередині. Для глибокого — `DeepPartial` ([recursive-types.md](recursive-types.md)).
- Без `exactOptionalPropertyTypes` у `Partial<User>` можна явно передати `{ name: undefined }`, і spread перезапише ім'я на `undefined` ([objects-and-structural-typing.md](objects-and-structural-typing.md), §11).

### 1.2. `Readonly` — лише в типах і лише один рівень

```ts
type Conf = { db: { host: string }; tags: string[] };
declare const c: Readonly<Conf>;
c.db = { host: "x" };
c.db.host = "x";
c.tags.push("a");
```

```text
✗ рядок 3, TS2540: Cannot assign to 'db' because it is a read-only property.
```

Для масивів окремо є `ReadonlyArray<T>` (= `readonly T[]`), а для `Map`/`Set` — `ReadonlyMap`, `ReadonlySet`.

## 2. `Pick` і `Omit`

```ts
type User = { id: number; name: string; email: string; password: string };
type Public = Omit<User, "password">;
type Login = Pick<User, "email" | "password">;
type BadPick = Pick<User, "phone">;
type LooseOmit = Omit<User, "phone">;
```

```text
Public: { id: number; name: string; email: string; }
Login: { email: string; password: string; }
LooseOmit: { id: number; name: string; email: string; password: string; }
✗ рядок 4, TS2344: Type '"phone"' does not satisfy the constraint 'keyof User'.
```

Важлива асиметрія: у `Pick` ключі обмежені `keyof T` (помилка на неіснуючий ключ), а в `Omit` — `keyof any`, тобто **будь-який рядок**. Друкарська помилка в `Omit<User, "pasword">` пройде непомітно, і `password` лишиться в типі. Суворіший варіант:

```ts
type StrictOmit<T, K extends keyof T> = Omit<T, K>;
type User = { id: number; password: string };
type A = StrictOmit<User, "pasword">;
```

```text
✗ рядок 3, TS2344: Type '"pasword"' does not satisfy the constraint 'keyof User'.
```

### 2.1. `Omit` і union — розподільність втрачається

`Omit` визначений через `keyof T`, а `keyof (A | B)` — це лише **спільні** ключі. Тому `Omit` на дискримінантному union «склеює» його в один об'єкт:

```ts
type Shape =
  | { kind: "circle"; r: number; id: string }
  | { kind: "square"; side: number; id: string };
type NoId = Omit<Shape, "id">;
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? { [P in keyof T as P extends K ? never : P]: T[P] } : never;
type NoId2 = DistributiveOmit<Shape, "id">;
```

```text
NoId: { kind: "circle" | "square"; }
NoId2: { kind: "circle"; r: number; } | { kind: "square"; side: number; }
```

`NoId` втратив `r` і `side`, бо вони не спільні. Розподільна версія застосовує видалення ключів до кожного члена окремо (тут замість `Omit` усередині — mapped type з `as`, щоб редактор показав розгорнутий результат) ([conditional-types.md](conditional-types.md), §3). Те саме стосується `Pick`.

## 3. `Record`

```ts
type Status = "idle" | "loading" | "done";
type Labels = Record<Status, string>;
const labels: Labels = { idle: "—", loading: "…" };
type Dict = Record<string, number>;
type ById = Record<number, { name: string }>;
```

```text
Labels: { idle: string; loading: string; done: string; }
Dict: { [x: string]: number; }
ById: { [x: number]: { name: string; }; }
✗ рядок 3, TS2741: Property 'done' is missing in type '{ idle: string; loading: string; }' but required in type 'Labels'.
```

- З union літералів — **обов'язкові** ключі (зручна перевірка повноти).
- З `string` — по суті index signature.
- `Partial<Record<K, V>>` — «можливо, не всі ключі».

## 4. `Exclude`, `Extract`, `NonNullable`

```ts
type All = "a" | "b" | "c" | 1 | 2;
type Letters = Extract<All, string>;
type Numbers = Exclude<All, string>;
type Ev = { type: "click"; x: number } | { type: "key"; code: string };
type Click = Extract<Ev, { type: "click" }>;
type N = NonNullable<string | null | undefined>;
```

```text
Letters: "a" | "b" | "c"
Numbers: 1 | 2
Click: { type: "click"; x: number; }
N: string
```

Усі три розподільні по union. `NonNullable<T>` з TS 4.8 визначений як `T & {}`: `{}` — це «все, крім `null` і `undefined`», тож перетин їх відкидає.

Важливо: `Exclude`/`Extract` працюють з **членами union**, а не з властивостями об'єктів. Для властивостей — `Omit`/`Pick`.

```ts
type U = { a: 1; b: 2 };
type Wrong = Exclude<U, "a">;
type Right = Omit<U, "a">;
```

```text
Wrong: { a: 1; b: 2; }
Right: { b: 2; }
```

## 5. Типи функцій і класів

```ts
function create(name: string, age = 0) {
  return { name, age, createdAt: new Date() };
}
type R = ReturnType<typeof create>;
type P = Parameters<typeof create>;
type First = Parameters<typeof create>[0];
class Service {
  constructor(public url: string, public timeout: number) {}
}
type CP = ConstructorParameters<typeof Service>;
type I = InstanceType<typeof Service>;
```

```text
R: { name: string; age: number; createdAt: Date; }
P: [name: string, age?: number | undefined]
First: string
CP: [url: string, timeout: number]
I: Service
```

Типові застосування:

- `ReturnType<typeof factory>` — тип об'єкта, який створює фабрика, без окремого опису;
- `Parameters<typeof fn>` — обгортки, які передають аргументи далі (`debounce`, `memoize`, логування);
- `InstanceType<typeof C>` — у generic-коді з конструкторами (DI-контейнери, міксини).

```ts
function debounce<F extends (...args: any[]) => void>(fn: F, ms: number) {
  let t: ReturnType<typeof setTimeout> | undefined;
  return (...args: Parameters<F>) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}
const log = debounce((msg: string, level: number) => {}, 100);
type L = Parameters<typeof log>;
```

```text
L: [msg: string, level: number]
```

`ReturnType<typeof setTimeout>` — ідіома для типу таймера, який у браузері — `number`, а в Node — `Timeout`.

### 5.1. `this`-параметр

```ts
function greet(this: { name: string }, greeting: string) {
  return `${greeting}, ${this.name}`;
}
type TP = ThisParameterType<typeof greet>;
type NoThis = OmitThisParameter<typeof greet>;
const bound: NoThis = greet.bind({ name: "Ann" });
```

```text
TP: { name: string; }
NoThis: (greeting: string) => string
```

## 6. `Awaited`

```ts
async function load() {
  return { items: [1, 2] };
}
type R = ReturnType<typeof load>;
type D = Awaited<ReturnType<typeof load>>;
type Deep = Awaited<Promise<Promise<string>>>;
type All = Awaited<ReturnType<typeof Promise.all<[Promise<1>, 2]>>>;
```

```text
R: Promise<{ items: number[]; }>
D: { items: number[]; }
Deep: string
All: [1, 2]
```

`Awaited` рекурсивно розпаковує `Promise` і будь-які thenable. Його використовують типи `Promise.all`, `Promise.race`, і результат `await` описаний саме ним.

## 7. Комбінування

Більшість реальних типів — комбінації утиліт:

```ts
type User = { id: number; name: string; email: string; createdAt: Date; password: string };
type CreateUserDto = Omit<User, "id" | "createdAt">;
type UpdateUserDto = Partial<Omit<User, "id">> & Pick<User, "id">;
type UserPreview = Readonly<Pick<User, "id" | "name">>;
type WithOptional<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;
type Draft = WithOptional<User, "email" | "password">;
const d: Draft = { id: 1, name: "A", createdAt: new Date() };
```

```text
CreateUserDto: { name: string; email: string; password: string; }
UserPreview: { readonly id: number; readonly name: string; }
```

`Omit<T, K> & Partial<Pick<T, K>>` — стандартний патерн «зробити необов'язковими лише деякі поля». Для читабельних підказок результат обгортають у `Prettify` ([mapped-types.md](mapped-types.md), §8).

## 8. Корисні неофіційні утиліти

Їх немає в стандартній бібліотеці, але вони трапляються в кожному великому проєкті:

```ts
type ValueOf<T> = T[keyof T];
type Prettify<T> = { [K in keyof T]: T[K] } & {};
type Mutable<T> = { -readonly [K in keyof T]: T[K] };
type DeepPartial<T> = T extends object ? { [K in keyof T]?: DeepPartial<T[K]> } : T;
type RequireKeys<T, K extends keyof T> = Prettify<Omit<T, K> & Required<Pick<T, K>>>;
type U = { a?: number; b?: string; readonly c: boolean };
type A = ValueOf<U>;
type B = Mutable<U>;
type C = RequireKeys<U, "a">;
```

```text
A: string | number | boolean | undefined
B: { a?: number | undefined; b?: string | undefined; c: boolean; }
C: { b?: string | undefined; readonly c: boolean; a: number; }
```

## 9. Кілька способів зрозуміти

| Модель | Що вона пояснює |
|---|---|
| **Функції над типами** | `Partial<User>` — виклик функції `Partial` з аргументом `User` |
| **Три родини** | об'єкти (mapped: `Partial`, `Pick`…), union (conditional: `Exclude`…), функції (`infer`: `ReturnType`…) |
| **Знай визначення — знай пастки** | `Omit` через `keyof` → не розподільний і не суворий |
| **Похідні типи замість дублювання** | DTO, прев'ю, патчі виводяться з однієї моделі |

### Ключовий приклад: CRUD-типи з однієї моделі

Задача: модель `Post`; потрібні типи для створення, оновлення і відповіді API.

```ts
type Post = { id: string; title: string; body: string; tags: string[]; authorId: string; createdAt: Date };
```

**Спосіб 1 — описати кожен тип вручну** (дублювання, розходження при змінах).

**Спосіб 2 — `Omit` і `Partial`:**

```ts
type Post = { id: string; title: string; body: string; tags: string[]; authorId: string; createdAt: Date };
type CreatePost = Omit<Post, "id" | "createdAt">;
type UpdatePost = Partial<CreatePost>;
type UP = UpdatePost;
```

```text
UP: { tags?: string[] | undefined; title?: string | undefined; body?: string | undefined; authorId?: string | undefined; }
```

**Спосіб 3 — `Pick` для «білого списку»** (безпечніше: нове поле в моделі не потрапить у DTO випадково):

```ts
type Post = { id: string; title: string; body: string; tags: string[]; authorId: string; createdAt: Date };
type CreatePost = Pick<Post, "title" | "body" | "tags">;
type CP = CreatePost;
```

```text
CP: { tags: string[]; title: string; body: string; }
```

**Спосіб 4 — серіалізована відповідь API** (дати приходять рядками):

```ts
type Post = { id: string; title: string; createdAt: Date };
type Serialized<T> = { [K in keyof T]: T[K] extends Date ? string : T[K] };
type PostJson = Serialized<Post>;
```

```text
PostJson: { id: string; title: string; createdAt: string; }
```

Вибір між 2 і 3 — питання безпеки: `Omit` («усе, крім») автоматично включає нові поля, `Pick` («лише це») — ні.

## 10. Типові помилки

| Помилка | Чому так | Як правильно |
|---|---|---|
| Друкарська помилка в `Omit<T, "pasword">` | `Omit` приймає будь-які ключі | `StrictOmit<T, K extends keyof T>` |
| `Omit` на дискримінантному union | `keyof` union — лише спільні ключі | `DistributiveOmit` |
| `Exclude<Obj, "key">` для властивостей | `Exclude` працює з членами union | `Omit` |
| Чекати глибокої дії від `Partial`/`Readonly` | один рівень | рекурсивні версії |
| `ReturnType<f>` | потрібен тип, а не значення | `ReturnType<typeof f>` |
| `ReturnType` асинхронної функції як дані | це `Promise<...>` | `Awaited<ReturnType<...>>` |
| `ReturnType` перевантаженої функції | бере останню сигнатуру | окремий тип |
| `Record<string, T>` для відомих ключів | губить точні ключі | `Record<"a" \| "b", T>` або `satisfies` |

## 11. Шпаргалка

- Об'єкти: `Partial`, `Required`, `Readonly`, `Pick`, `Omit`, `Record`.
- Union: `Exclude`, `Extract`, `NonNullable`.
- Функції/класи: `ReturnType`, `Parameters`, `ConstructorParameters`, `InstanceType`, `ThisParameterType`, `OmitThisParameter`.
- Async: `Awaited`.
- Виведення: `NoInfer`.
- Рядки: `Uppercase`, `Lowercase`, `Capitalize`, `Uncapitalize`.
- Пастки: `Omit` не суворий і не розподільний; `Partial`/`Readonly` неглибокі.

---

## Задачі для закріплення

### Рівень 1. Partial, Required, Readonly, Pick, Omit

**1.** Який тип має `X`?

```ts
type U = { a: number; b?: string };
type X = Partial<U>;
```

**2.** Який тип має `X`?

```ts
type U = { a: number; b?: string };
type X = Required<U>;
```

**3.** Що скаже компілятор?

```ts
type U = { a: { n: number } };
declare const u: Readonly<U>;
u.a.n = 1;
u.a = { n: 2 };
```

**4.** Який тип має `X`?

```ts
type U = { a: 1; b: 2; c: 3 };
type X = Pick<U, "a" | "c">;
```

**5.** Який тип має `X`?

```ts
type U = { a: 1; b: 2; c: 3 };
type X = Omit<U, "a" | "c">;
```

**6.** Що скаже компілятор?

```ts
type U = { a: 1 };
type X = Pick<U, "z">;
```

**7.** Що скаже компілятор?

```ts
type U = { a: 1 };
type X = Omit<U, "z">;
```

**8.** Який тип має `X`?

```ts
type U = { readonly a?: 1; b: 2 };
type X = Pick<U, "a">;
```

**9.** Що скаже компілятор?

```ts
type U = { a: number; b: string };
const p: Partial<U> = { c: 1 };
```

**10.** Який тип має `X`?

```ts
type X = Readonly<string[]>;
```

### Рівень 2. Record, Exclude, Extract, NonNullable

**11.** Який тип має `X`?

```ts
type X = Record<"x" | "y", number>;
```

**12.** Що скаже компілятор?

```ts
const r: Record<"a" | "b", number> = { a: 1 };
```

**13.** Який тип має `X`?

```ts
type X = Partial<Record<"a" | "b", number>>;
```

**14.** Який тип має `X`?

```ts
type X = Exclude<string | number | null, null>;
```

**15.** Який тип має `X`?

```ts
type X = Extract<"a" | "b" | 1, number>;
```

**16.** Який тип має `X`?

```ts
type X = Exclude<"a" | "b", "c">;
```

**17.** Який тип має `X`?

```ts
type X = NonNullable<"a" | null | undefined | 0>;
```

**18.** Який тип має `X`?

```ts
type U = { a: 1; b: 2 };
type X = Exclude<U, "a">;
```

**19.** Який тип має `X`?

```ts
type S = { k: "a"; v: 1 } | { k: "b"; v: 2 } | { k: "c"; v: 3 };
type X = Exclude<S, { k: "a" | "b" }>;
```

**20.** Який тип має `X`?

```ts
type X = Extract<(() => void) | string | ((n: number) => number), Function>;
```

### Рівень 3. Функції, класи, Awaited

**21.** Який тип має `X`?

```ts
function f() {
  return [1, "a"] as const;
}
type X = ReturnType<typeof f>;
```

**22.** Який тип має `X`?

```ts
type X = Parameters<(a: string, b?: number) => void>[1];
```

**23.** Що скаже компілятор і який тип матиме `X`?

```ts
type X = Parameters<string>;
```

**24.** Що скаже компілятор?

```ts
type X = ReturnType<string>;
```

**25.** Який тип має `X`?

```ts
class A {
  constructor(a: Date, ...rest: string[]) {}
}
type X = ConstructorParameters<typeof A>;
```

**26.** Який тип має `X`?

```ts
class A {
  v = 1;
}
type X = InstanceType<typeof A>["v"];
```

**27.** Який тип має `X`?

```ts
async function f() {
  return 5;
}
type X = [ReturnType<typeof f>, Awaited<ReturnType<typeof f>>];
```

**28.** Який тип має `X`?

```ts
type X = Awaited<Promise<string> | number>;
```

**29.** Який тип має `X`?

```ts
function f(this: Window, n: number): void {}
type X = OmitThisParameter<typeof f>;
```

**30.** Який тип має `X`?

```ts
declare function f(x: string): string;
declare function f(x: number): number;
type X = Parameters<typeof f>;
```

### Рівень 4. Комбінації та пастки

**31.** Який тип має `X`?

```ts
type S = { k: "a"; x: 1; id: 0 } | { k: "b"; y: 2; id: 0 };
type X = Omit<S, "id">;
```

**32.** Який тип має `X`?

```ts
type S = { k: "a"; x: 1; id: 0 } | { k: "b"; y: 2; id: 0 };
type DO<T, K extends PropertyKey> = T extends unknown ? { [P in keyof T as P extends K ? never : P]: T[P] } : never;
type X = DO<S, "id">;
```

**33.** Який тип має `X`?

```ts
type U = { a: number; b: string; c: boolean };
type X = Omit<U, "a"> & Partial<Pick<U, "a">>;
const v: X = { b: "", c: true };
const w = v.a;
```

**34.** Який тип має `X`?

```ts
type U = { id: number; tags: string[] };
type X = Readonly<Pick<U, "tags">>["tags"];
```

**35.** Який тип має `X`?

```ts
type U = { a: 1; b: 2 };
type X = keyof Omit<U, "a">;
```

**36.** Який тип має `X`?

```ts
type U = { a: 1; b: 2 };
type X = Record<keyof U, boolean>;
```

**37.** Який тип має `X`?

```ts
type X = ReturnType<typeof setTimeout> extends number ? "number" : "other";
```

**38.** Що виведе програма?

```ts
type U = { id: number; name: string };
function patch(u: U, p: Partial<U>): U {
  return { ...u, ...p };
}
console.log(patch({ id: 1, name: "A" }, { name: "B" }));
```

**39.** Який тип має `X`?

```ts
type Fn = (a: number, b: string) => boolean;
type X = (...args: Parameters<Fn>) => Promise<ReturnType<Fn>>;
```

**40.** Чому `Omit<User, "pasword">` (з друкарською помилкою) не дає помилки?

### Рівень 5. Практика

**41.** Напишіть `MyPick<T, K>` без вбудованих утиліт.

**42.** Напишіть `MyOmit<T, K>` без `Omit` і `Pick`.

**43.** Напишіть `MyReadonly2<T, K>` — `readonly` лише для ключів `K` (за замовчуванням — для всіх).

**44.** Напишіть `AsyncReturn<F>` — тип результату асинхронної функції після `await`.

**45.** Опишіть тип `CreateDto<T>`, що прибирає з моделі поля `id`, `createdAt`, `updatedAt` (якщо вони є).

**46.** Напишіть `Mutable<T>` — прибрати `readonly` з усіх полів (неглибоко).

**47.** Як визначений `NonNullable<T>` у сучасних версіях TS і чому це працює?

**48.** Чим `Pick` як «білий список» безпечніший за `Omit` як «чорний список» для DTO?

**49.** Чому `Omit` на дискримінантному union втрачає поля варіантів?

**50.** Чим `Exclude` відрізняється від `Omit`?

### Відповіді

1. `{ a?: number | undefined; b?: string | undefined; }`
2. `{ a: number; b: string; }`
3. Рядок 4: `TS2540: Cannot assign to 'a' because it is a read-only property.`
4. `{ a: 1; c: 3; }`
5. `{ b: 2; }`
6. Помилка `TS2344: Type '"z"' does not satisfy the constraint '"a"'.`
7. Компілюється без помилок
8. `{ readonly a?: 1 | undefined; }`
9. Помилка `TS2353: Object literal may only specify known properties, and 'c' does not exist in type 'Partial<U>'.`
10. `readonly string[]`
11. `{ x: number; y: number; }`
12. Помилка `TS2741: Property 'b' is missing in type '{ a: number; }' but required in type 'Record<"a" | "b", number>'.`
13. `{ a?: number | undefined; b?: number | undefined; }`
14. `string | number`
15. `1`
16. `"a" | "b"`
17. `0 | "a"`
18. `{ a: 1; b: 2; }`
19. `{ k: "c"; v: 3; }`
20. `(() => void) | ((n: number) => number)`
21. `readonly [1, "a"]`
22. `number | undefined`
23. Помилка `TS2344: Type 'string' does not satisfy the constraint '(...args: any) => any'.`; X: `never`
24. Помилка `TS2344: Type 'string' does not satisfy the constraint '(...args: any) => any'.`
25. `[a: Date, ...rest: string[]]`
26. `number`
27. `[Promise<number>, number]`
28. `string | number`
29. `(n: number) => void`
30. `[x: number]`
31. `{ k: "a" | "b"; }`
32. `{ k: "a"; x: 1; } | { k: "b"; y: 2; }`
33. `number | undefined`
34. `string[]`
35. `"b"`
36. `{ a: boolean; b: boolean; }`
37. `"number"`
38. `{ id: 1, name: 'B' }`
39. `(a: number, b: string) => Promise<ReturnType<Fn>>`
40. Другий параметр `Omit` обмежений `keyof any`, а не `keyof T`, тож приймає будь-який рядок; неіснуючий ключ просто нічого не видаляє
41. Один із розв’язків:

    ```ts
    type MyPick<T, K extends keyof T> = { [P in K]: T[P] };
    ```
42. Один із розв’язків:

    ```ts
    type MyOmit<T, K extends keyof T> = { [P in keyof T as P extends K ? never : P]: T[P] };
    ```
43. Один із розв’язків:

    ```ts
    type MyReadonly2<T, K extends keyof T = keyof T> = Omit<T, K> & { readonly [P in K]: T[P] };
    ```
44. Один із розв’язків:

    ```ts
    type AsyncReturn<F extends (...args: any[]) => any> = Awaited<ReturnType<F>>;
    ```
45. Один із розв’язків:

    ```ts
    type CreateDto<T> = Omit<T, "id" | "createdAt" | "updatedAt">;
    ```
46. Один із розв’язків:

    ```ts
    type Mutable<T> = { -readonly [K in keyof T]: T[K] };
    ```
47. Як `T & {}`: тип `{}` означає «все, крім `null` і `undefined`», тож перетин з ним відкидає саме ці два типи
48. Нове поле, додане до моделі, не потрапить у тип через `Pick` автоматично, а через `Omit` — потрапить (зокрема, чутливі поля на кшталт пароля)
49. Він визначений через `keyof T`, а `keyof` union дає лише спільні ключі; тож у результаті лишаються тільки спільні властивості
50. `Exclude` фільтрує члени union (`Exclude<"a" | "b", "a">`); `Omit` видаляє властивості з об’єктного типу
