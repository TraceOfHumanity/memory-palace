# TypeScript: `infer` — змінні типів у шаблонах

`infer X` оголошує **змінну типу** всередині умови умовного типу: `T extends Promise<infer V> ? V : never`. TS намагається підібрати `V` так, щоб `T` підійшов під шаблон. Якщо вдалося — `V` доступна в гілці `true`. Це pattern matching на рівні типів: «якщо `T` має таку форму, назви ось цю частину `V`». На `infer` побудовані `ReturnType`, `Parameters`, `Awaited`, `InstanceType` і більшість типів, що «розбирають» інші типи.

Пов'язані нотатки: [TypeScript — зміст](TypeScript%20—%20зміст.md), [conditional-types.md](conditional-types.md), [template-literal-types.md](template-literal-types.md), [recursive-types.md](recursive-types.md), [utility-types.md](utility-types.md), [functions.md](functions.md).

Під прикладами коду стоїть блок результатів: `ім'я: тип` — тип, який виводить компілятор; `✗ рядок N, TSxxxx` — помилка компілятора в рядку N блоку; `▶` — те, що програма друкує в консоль.

---

## 1. Перший приклад: тип елемента масиву

```ts
type ElementOf<T> = T extends (infer E)[] ? E : never;
type A = ElementOf<string[]>;
type B = ElementOf<(number | boolean)[]>;
type C = ElementOf<string>;
```

```text
A: string
B: number | boolean
C: never
```

Читати так: «якщо `T` можна подати як `E[]` для якогось `E` — поверни цей `E`, інакше `never`».

Порівняй з indexed access ([indexed-access-types.md](indexed-access-types.md)): `T[number]` теж дає тип елемента, але лише якщо `T` гарантовано масив (інакше помилка). `infer` дозволяє **перевірити форму** і в разі невідповідності повернути запасний тип.

## 2. Де можна писати `infer`

- Лише в гілці `extends` умовного типу (на місці «шаблону»).
- Змінна доступна лише в гілці `true`.
- В одному шаблоні може бути кілька `infer`.

```ts
type Bad = infer X;
type Bad2<T> = T extends string ? infer X : never;
type First<T> = T extends [infer A, ...unknown[]] ? A : never;
type F = First<[1, 2, 3]>;
```

```text
F: 1
✗ рядок 1, TS1338: 'infer' declarations are only permitted in the 'extends' clause of a conditional type.
✗ рядок 2, TS1338: 'infer' declarations are only permitted in the 'extends' clause of a conditional type.
```

## 3. Як побудовані вбудовані utility types

```ts
type MyReturnType<F> = F extends (...args: any[]) => infer R ? R : never;
type MyParameters<F> = F extends (...args: infer P) => any ? P : never;
type MyInstanceType<C> = C extends abstract new (...args: any[]) => infer I ? I : never;
type MyConstructorParameters<C> = C extends abstract new (...args: infer P) => any ? P : never;

function fn(a: number, b?: string): boolean {
  return true;
}
class Point {
  constructor(public x: number, public y: number) {}
}
type R = MyReturnType<typeof fn>;
type P = MyParameters<typeof fn>;
type I = MyInstanceType<typeof Point>;
type CP = MyConstructorParameters<typeof Point>;
```

```text
R: boolean
P: [a: number, b?: string | undefined]
I: Point
CP: [x: number, y: number]
```

Чому в шаблоні `(...args: any[])`, а не `unknown[]`? Через контраваріантність параметрів: функція `(a: number) => ...` **не** присвоюється в `(...args: unknown[]) => ...` (вона не прийме будь-що), але присвоюється в `(...args: any[]) => ...`. Детально — [type-compatibility-and-variance.md](type-compatibility-and-variance.md).

```ts
type R1<F> = F extends (...args: unknown[]) => infer R ? R : "no match";
type R2<F> = F extends (...args: any[]) => infer R ? R : "no match";
type A = R1<(n: number) => string>;
type B = R2<(n: number) => string>;
type C = R1<() => string>;
```

```text
A: "no match"
B: string
C: string
```

### 3.1. `this`-параметр і перевантаження

```ts
function withThis(this: { n: number }, k: string) {
  return k;
}
type P = Parameters<typeof withThis>;
type T = ThisParameterType<typeof withThis>;
declare function over(x: string): number;
declare function over(x: number): string;
type OR = ReturnType<typeof over>;
type OP = Parameters<typeof over>;
```

```text
P: [k: string]
T: { n: number; }
OR: string
OP: [x: number]
```

Для перевантажених функцій `infer` бере **останню** сигнатуру. Це обмеження: отримати всі перевантаження через `infer` неможливо (крім трюків з обмеженою кількістю сигнатур).

## 4. `Awaited` — розпаковка `Promise`

```ts
type Unwrap<T> = T extends Promise<infer V> ? V : T;
type A = Unwrap<Promise<string>>;
type B = Unwrap<Promise<Promise<number>>>;
type C = Awaited<Promise<Promise<number>>>;
type D = Awaited<string | Promise<boolean>>;
```

```text
A: string
B: Promise<number>
C: number
D: string | boolean
```

Простий `Unwrap` знімає лише один рівень. Вбудований `Awaited` — рекурсивний і працює з будь-якими «thenable» (об'єктами з методом `then`), а не лише з `Promise`. Спрощена версія:

```ts
type MyAwaited<T> = T extends null | undefined
  ? T
  : T extends object & { then(onfulfilled: infer F, ...args: infer _): any }
    ? F extends (value: infer V, ...args: infer _) => any
      ? MyAwaited<V>
      : never
    : T;
type X = MyAwaited<Promise<Promise<"deep">>>;
```

```text
X: "deep"
```

`async`-функції повертають `Promise<T>`, тож результат виклику після `await` описується як `Awaited<ReturnType<typeof f>>`:

```ts
async function load() {
  return { id: 1 };
}
type Res = ReturnType<typeof load>;
type Data = Awaited<ReturnType<typeof load>>;
```

```text
Res: Promise<{ id: number; }>
Data: { id: number; }
```

## 5. `infer` з кортежами

```ts
type Head<T> = T extends [infer H, ...unknown[]] ? H : never;
type Tail<T> = T extends [unknown, ...infer R] ? R : never;
type Last<T> = T extends [...unknown[], infer L] ? L : never;
type Init<T> = T extends [...infer I, unknown] ? I : never;
type H = Head<[1, 2, 3]>;
type Tl = Tail<[1, 2, 3]>;
type L = Last<[1, 2, 3]>;
type In = Init<[1, 2, 3]>;
type E = Head<[]>;
```

```text
H: 1
Tl: [2, 3]
L: 3
In: [1, 2]
E: never
```

Rest-елементи в шаблоні можуть стояти будь-де, а `infer` перед `...` збирає кілька елементів у кортеж.

## 6. `infer` з шаблонними рядками

У template literal type ([template-literal-types.md](template-literal-types.md)) `infer` «вирізає» частини рядка:

```ts
type TrimLeft<S> = S extends ` ${infer R}` ? TrimLeft<R> : S;
type Prefix<S> = S extends `${infer P}_${string}` ? P : never;
type Param<S> = S extends `/users/:${infer Id}` ? Id : never;
type A = TrimLeft<"   hi">;
type B = Prefix<"user_name_full">;
type C = Param<"/users/:userId">;
```

```text
A: "hi"
B: "user"
C: "userId"
```

Правило зіставлення: кожен `infer` перед літеральним роздільником захоплює **найкоротший** можливий шматок (до першого входження роздільника). Тому `Prefix<"user_name_full">` — `"user"`, а не `"user_name"`.

```ts
type Split<S extends string, D extends string> = S extends `${infer H}${D}${infer T}` ? [H, ...Split<T, D>] : [S];
type S1 = Split<"a,b,c", ",">;
type FirstChar<S> = S extends `${infer C}${string}` ? C : never;
type F = FirstChar<"hello">;
```

```text
S1: ["a", "b", "c"]
F: "h"
```

`${infer C}${string}` без роздільника захоплює рівно один символ.

## 7. `infer ... extends ...` — обмеження змінної (TS 4.7)

Можна одразу вимагати, щоб виведена змінна мала певний тип. Це зручно для перетворення рядків у числа і для «перевірити і взяти» в одному кроці:

```ts
type ToNumber<S> = S extends `${infer N extends number}` ? N : never;
type A = ToNumber<"42">;
type B = ToNumber<"x">;
type FirstString<T> = T extends [infer S extends string, ...unknown[]] ? S : never;
type C = FirstString<["a", 1]>;
type D = FirstString<[1, "a"]>;
```

```text
A: 42
B: never
C: "a"
D: never
```

## 8. Кілька кандидатів: коваріантні і контраваріантні позиції

Якщо одна змінна `infer X` трапляється в шаблоні кілька разів, результат залежить від позиції:

- у **коваріантних** позиціях (властивості, результати функцій) кандидати об'єднуються в **union**;
- у **контраваріантних** позиціях (параметри функцій) — у **intersection**.

```ts
type Co<T> = T extends { a: infer X; b: infer X } ? X : never;
type Contra<T> = T extends { a: (x: infer X) => void; b: (x: infer X) => void } ? X : never;
type A = Co<{ a: string; b: number }>;
type B = Contra<{ a: (x: { p: 1 }) => void; b: (x: { q: 2 }) => void }>;
```

```text
A: string | number
B: { p: 1; } & { q: 2; }
```

Цей ефект лежить в основі знаменитого трюку **union → intersection**:

```ts
type UnionToIntersection<U> = (U extends unknown ? (x: U) => void : never) extends (x: infer I) => void ? I : never;
type R = UnionToIntersection<{ a: 1 } | { b: 2 }>;
type S = UnionToIntersection<"a" | "b">;
```

```text
R: { a: 1; } & { b: 2; }
S: never
```

Розбір: розподільна частина перетворює `A | B` на `((x: A) => void) | ((x: B) => void)`. Потім цей union функцій зіставляється з `(x: infer I) => void`: `I` у параметрі — контраваріантна позиція, кандидати `A` і `B` об'єднуються в `A & B`.

## 9. Рекурсивний `infer`

```ts
type DeepElement<T> = T extends readonly (infer E)[] ? DeepElement<E> : T;
type A = DeepElement<number[][][]>;
type Reverse<T extends unknown[]> = T extends [infer H, ...infer R] ? [...Reverse<R>, H] : [];
type B = Reverse<[1, 2, 3]>;
```

```text
A: number
B: [3, 2, 1]
```

Детально про рекурсивні типи і їхні межі — [recursive-types.md](recursive-types.md).

## 10. Практичні шаблони

### 10.1. Розпаковка відповіді API

```ts
type ApiResponse<T> = { data: T; status: number };
type DataOf<R> = R extends ApiResponse<infer D> ? D : never;
async function fetchUser(): Promise<ApiResponse<{ id: number; name: string }>> {
  return { data: { id: 1, name: "Ann" }, status: 200 };
}
type User = DataOf<Awaited<ReturnType<typeof fetchUser>>>;
```

```text
User: { id: number; name: string; }
```

### 10.2. Тип props React-подібного компонента

```ts
type Component<P> = (props: P) => unknown;
type PropsOf<C> = C extends Component<infer P> ? P : never;
const Button = (props: { label: string; onClick(): void }) => null;
type BP = PropsOf<typeof Button>;
```

```text
BP: { label: string; onClick(): void; }
```

### 10.3. Тип значення з `Map` або `Set`

```ts
type MapValue<M> = M extends Map<unknown, infer V> ? V : never;
type SetItem<S> = S extends Set<infer I> ? I : never;
type MV = MapValue<Map<string, Date>>;
type SI = SetItem<Set<"a" | "b">>;
```

```text
MV: Date
SI: "a" | "b"
```

## 11. Кілька способів зрозуміти

| Модель | Що вона пояснює |
|---|---|
| **Pattern matching / деструктуризація** | `T extends [infer A, ...infer R]` — як `const [a, ...r] = t`, але для типів |
| **Рівняння з невідомим** | «знайди `V` таке, що `Promise<V>` = `T`» |
| **Регулярний вираз для типів** | у шаблонних рядках `infer` — група захоплення, ліниво до роздільника |
| **Варіантність** | union у коваріантних позиціях, intersection у контраваріантних |

### Ключовий приклад: тип параметрів маршруту з рядка

Задача: з `"/users/:userId/posts/:postId"` отримати `{ userId: string; postId: string }`.

**Спосіб 1 — рекурсивний `infer` у шаблонних рядках:**

```ts
type Params<S extends string> = S extends `${string}:${infer P}/${infer Rest}`
  ? P | Params<`/${Rest}`>
  : S extends `${string}:${infer P}`
    ? P
    : never;
type P = Params<"/users/:userId/posts/:postId">;
type Obj = { [K in Params<"/users/:userId/posts/:postId">]: string };
```

```text
P: "userId" | "postId"
Obj: { userId: string; postId: string; }
```

**Спосіб 2 — спочатку розбити на сегменти, потім відфільтрувати:**

```ts
type Split<S extends string> = S extends `${infer H}/${infer T}` ? [H, ...Split<T>] : [S];
type ParamOf<Seg> = Seg extends `:${infer N}` ? N : never;
type Params<S extends string> = ParamOf<Split<S>[number]>;
type P = Params<"/users/:userId/posts/:postId">;
```

```text
P: "userId" | "postId"
```

**Спосіб 3 — `Record` з результату:**

```ts
type ParamOf<Seg> = Seg extends `:${infer N}` ? N : never;
type Split<S extends string> = S extends `${infer H}/${infer T}` ? [H, ...Split<T>] : [S];
type RouteParams<S extends string> = Record<ParamOf<Split<S>[number]>, string>;
type R = RouteParams<"/a/:x/b/:y">;
```

```text
R: { x: string; y: string; }
```

**Спосіб 4 — застосування у функції:**

```ts
type ParamOf<Seg> = Seg extends `:${infer N}` ? N : never;
type Split<S extends string> = S extends `${infer H}/${infer T}` ? [H, ...Split<T>] : [S];
type RouteParams<S extends string> = Record<ParamOf<Split<S>[number]>, string>;
declare function route<S extends string>(path: S, handler: (params: RouteParams<S>) => void): void;
route("/users/:id", (p) => {
  const id = p.id;
  p.name;
});
```

```text
id: string
✗ рядок 7, TS2339: Property 'name' does not exist on type 'RouteParams<"/users/:id">'.
```

Саме так типізують маршрути Express, Hono, React Router.

## 12. Типові помилки

| Помилка | Чому так | Як правильно |
|---|---|---|
| `infer` поза `extends` | синтаксис дозволяє лише в шаблоні умови | умовний тип |
| `(...args: unknown[]) => infer R` для довільних функцій | функції з конкретними параметрами не присвоюються | `(...args: any[])` або `never[]` |
| Очікувати всі перевантаження з `ReturnType` | береться остання сигнатура | окремі типи або обмежений трюк |
| `Unwrap<Promise<Promise<T>>>` чекати `T` | один рівень | рекурсія або `Awaited` |
| `${infer A}_${infer B}` чекати «до останнього `_`» | захоплення ліниве, до першого | рекурсія або інший шаблон |
| Забути запасну гілку | невідповідність форми дає `never` | осмислений тип у `: ...` |
| Кілька однакових `infer X` у параметрах | дає intersection, не union | розуміти варіантність |

## 13. Шпаргалка

- `T extends Шаблон<infer X> ? X : Запас` — витягти частину.
- Функції: `(...a: any[]) => infer R`, `(...a: infer P) => any`; класи: `abstract new (...a: any[]) => infer I`.
- Кортежі: `[infer H, ...infer R]`, `[...infer I, infer L]`.
- Рядки: `` `${infer A}${Sep}${infer B}` `` — ліниво до першого `Sep`; `` `${infer C}${string}` `` — перший символ.
- `infer N extends number` — обмеження + перетворення.
- Повторний `infer X`: коваріантно → union, контраваріантно → intersection.
- Перевантаження: береться остання сигнатура.
- `Awaited` рекурсивний; `ReturnType` + `Awaited` для `async`.

---

## Задачі для закріплення

### Рівень 1. Базовий infer

**1.** Який тип має `X`?

```ts
type El<T> = T extends (infer E)[] ? E : "none";
type X = El<Date[]>;
```

**2.** Який тип має `X`?

```ts
type El<T> = T extends (infer E)[] ? E : "none";
type X = El<Date>;
```

**3.** Який тип має `X`?

```ts
type El<T> = T extends (infer E)[] ? E : "none";
type X = El<readonly Date[]>;
```

**4.** Який тип має `X`?

```ts
type Inner<T> = T extends { value: infer V } ? V : never;
type X = Inner<{ value: [1, 2]; other: 3 }>;
```

**5.** Який тип має `X`?

```ts
type Arg<T> = T extends (x: infer A) => void ? A : never;
type X = Arg<(x: string) => void>;
```

**6.** Який тип має `X`?

```ts
type X = ReturnType<() => { ok: true }>;
```

**7.** Який тип має `X`?

```ts
type X = Parameters<(a: number, ...rest: string[]) => void>;
```

**8.** Що скаже компілятор?

```ts
type X<T> = infer T;
```

**9.** Який тип має `X`?

```ts
class A {
  constructor(public n: number) {}
}
type X = InstanceType<typeof A>["n"];
```

**10.** Який тип має `X`?

```ts
type MapV<M> = M extends Map<infer K, infer V> ? [K, V] : never;
type X = MapV<Map<string, boolean>>;
```

### Рівень 2. Функції і Promise

**11.** Який тип має `X`?

```ts
type R1<F> = F extends (...a: unknown[]) => infer R ? R : "no";
type X = R1<(n: number) => string>;
```

**12.** Який тип має `X`?

```ts
type R2<F> = F extends (...a: any[]) => infer R ? R : "no";
type X = R2<(n: number) => string>;
```

**13.** Який тип має `X`?

```ts
declare function f(x: string): 1;
declare function f(x: number): 2;
type X = ReturnType<typeof f>;
```

**14.** Який тип має `X`?

```ts
function f(this: Date, n: number) {}
type X = [Parameters<typeof f>, ThisParameterType<typeof f>];
```

**15.** Який тип має `X`?

```ts
type Un<T> = T extends Promise<infer V> ? V : T;
type X = Un<Promise<Promise<1>>>;
```

**16.** Який тип має `X`?

```ts
type X = Awaited<Promise<Promise<1>>>;
```

**17.** Який тип має `X`?

```ts
type X = Awaited<1 | Promise<2>>;
```

**18.** Який тип має `X`?

```ts
async function f() {
  return [1, 2];
}
type X = Awaited<ReturnType<typeof f>>;
```

**19.** Який тип має `X`?

```ts
type X = Awaited<{ then(cb: (v: "thenable") => void): void }>;
```

**20.** Який тип має `X`?

```ts
type Res<F> = F extends (...a: any[]) => Promise<infer V> ? V : never;
type X = Res<() => Promise<string[]>>;
```

### Рівень 3. Кортежі

**21.** Який тип має `X`?

```ts
type H<T> = T extends [infer A, ...unknown[]] ? A : never;
type X = H<["a", "b"]>;
```

**22.** Який тип має `X`?

```ts
type Tl<T> = T extends [unknown, ...infer R] ? R : never;
type X = Tl<["a", "b", "c"]>;
```

**23.** Який тип має `X`?

```ts
type L<T> = T extends [...unknown[], infer Z] ? Z : never;
type X = L<[1, 2, 3]>;
```

**24.** Який тип має `X`?

```ts
type H<T> = T extends [infer A, ...unknown[]] ? A : "empty";
type X = H<[]>;
```

**25.** Який тип має `X`?

```ts
type Sw<T> = T extends [infer A, infer B] ? [B, A] : never;
type X = Sw<[1, "x"]>;
```

**26.** Який тип має `X`?

```ts
type Rev<T> = T extends [infer H, ...infer R] ? [...Rev<R>, H] : [];
type X = Rev<["a", "b", "c"]>;
```

**27.** Який тип має `X`?

```ts
type Mid<T> = T extends [unknown, ...infer M, unknown] ? M : never;
type X = Mid<[1, 2, 3, 4]>;
```

**28.** Який тип має `X`?

```ts
type H<T> = T extends [infer A, ...unknown[]] ? A : never;
type X = H<string[]>;
```

**29.** Який тип має `X`?

```ts
type Fs<T> = T extends [infer S extends string, ...unknown[]] ? S : "no";
type X = [Fs<["a", 1]>, Fs<[1, "a"]>];
```

**30.** Який тип має `X`?

```ts
type Len<T extends unknown[]> = T["length"];
type Cat<A extends unknown[], B extends unknown[]> = [...A, ...B];
type X = Len<Cat<[1, 2], [3]>>;
```

### Рівень 4. Рядки і варіантність

**31.** Який тип має `X`?

```ts
type P<S> = S extends `${infer A}-${infer B}` ? [A, B] : never;
type X = P<"a-b-c">;
```

**32.** Який тип має `X`?

```ts
type F<S> = S extends `${infer C}${string}` ? C : never;
type X = F<"Kyiv">;
```

**33.** Який тип має `X`?

```ts
type Tr<S> = S extends ` ${infer R}` ? Tr<R> : S;
type X = Tr<"   x ">;
```

**34.** Який тип має `X`?

```ts
type N<S> = S extends `${infer V extends number}` ? V : never;
type X = N<"3.5">;
```

**35.** Який тип має `X`?

```ts
type N<S> = S extends `${infer V extends boolean}` ? V : never;
type X = N<"true">;
```

**36.** Який тип має `X`?

```ts
type Ext<S> = S extends `${string}.${infer E}` ? E : never;
type X = Ext<"archive.tar.gz">;
```

**37.** Який тип має `X`?

```ts
type Co<T> = T extends { a: infer X; b: infer X } ? X : never;
type X = Co<{ a: 1; b: "2" }>;
```

**38.** Який тип має `X`?

```ts
type Ct<T> = T extends { a: (x: infer X) => 0; b: (x: infer X) => 0 } ? X : never;
type X = Ct<{ a: (x: { p: 1 }) => 0; b: (x: { q: 2 }) => 0 }>;
```

**39.** Який тип має `X`?

```ts
type U2I<U> = (U extends unknown ? (x: U) => void : never) extends (x: infer I) => void ? I : never;
type X = U2I<{ a: 1 } | { b: 2 } | { c: 3 }>;
```

**40.** Чому `${infer A}-${infer B}` для `"a-b-c"` дає `["a", "b-c"]`?

### Рівень 5. Практика

**41.** Напишіть `MyReturnType<F>` без вбудованих утиліт.

**42.** Напишіть `PromiseValue<T>`, що рекурсивно розпаковує вкладені `Promise`.

**43.** Напишіть `Split<S, D>` для розбиття рядка на кортеж за роздільником.

**44.** Напишіть `RouteParams<S>` — union назв параметрів (`:name`) з шляху.

**45.** Напишіть `LastParam<F>` — тип останнього параметра функції.

**46.** Напишіть `UnionToIntersection<U>`.

**47.** Чому для довільної функції в шаблоні пишуть `(...args: any[]) => infer R`, а не `unknown[]`?

**48.** Яку сигнатуру перевантаженої функції бере `ReturnType`?

**49.** Як працює `UnionToIntersection`?

**50.** Чим `T extends (infer E)[] ? E : X` кращий за `T[number]`?

### Відповіді

1. `Date`
2. `"none"`
3. `"none"`. `readonly Date[]` не є підтипом змінюваного `E[]`; для readonly-масивів шаблон має бути `readonly (infer E)[]`
4. `[1, 2]`
5. `string`
6. `{ ok: true; }`
7. `[a: number, ...rest: string[]]`
8. Помилка `TS1338: 'infer' declarations are only permitted in the 'extends' clause of a conditional type.`
9. `number`
10. `[string, boolean]`
11. `"no"`
12. `string`
13. `2`
14. `[[n: number], Date]`
15. `Promise<1>`
16. `1`
17. `2 | 1`
18. `number[]`
19. `"thenable"`
20. `string[]`
21. `"a"`
22. `["b", "c"]`
23. `3`
24. `"empty"`
25. `["x", 1]`
26. `["c", "b", "a"]`
27. `[2, 3]`
28. `never`
29. `["a", "no"]`
30. `3`
31. `["a", "b-c"]`
32. `"K"`
33. `"x "`
34. `3.5`
35. `true`
36. `"tar.gz"`
37. `1 | "2"`
38. `{ p: 1; } & { q: 2; }`
39. `{ a: 1; } & { b: 2; } & { c: 3; }`
40. Кожен `infer` перед роздільником захоплює найкоротший можливий фрагмент — до першого входження `-`; усе, що лишилось, потрапляє в останню змінну
41. Один із розв’язків:

    ```ts
    type MyReturnType<F> = F extends (...args: any[]) => infer R ? R : never;
    ```
42. Один із розв’язків:

    ```ts
    type PromiseValue<T> = T extends Promise<infer V> ? PromiseValue<V> : T;
    ```
43. Один із розв’язків:

    ```ts
    type Split<S extends string, D extends string> = S extends `${infer H}${D}${infer T}` ? [H, ...Split<T, D>] : [S];
    ```
44. Один із розв’язків:

    ```ts
    type RouteParams<S extends string> = S extends `${string}:${infer P}/${infer R}` ? P | RouteParams<`/${R}`> : S extends `${string}:${infer P}` ? P : never;
    ```
45. Один із розв’язків:

    ```ts
    type LastParam<F> = F extends (...args: infer P) => any ? (P extends [...unknown[], infer L] ? L : never) : never;
    ```
46. Один із розв’язків:

    ```ts
    type UnionToIntersection<U> = (U extends unknown ? (x: U) => void : never) extends (x: infer I) => void ? I : never;
    ```
47. Параметри функцій контраваріантні: функція з конкретними параметрами (наприклад, `(n: number) => …`) не присвоюється в тип, що вимагає приймати будь-що (`unknown[]`); `any[]` знімає цю перевірку
48. Останню оголошену сигнатуру перевантаження
49. Розподільний умовний тип перетворює кожен член union на функцію з цим членом як параметром; потім `infer I` у позиції параметра (контраваріантній) збирає кандидатів у intersection
50. Він перевіряє форму і має запасну гілку для не-масивів, тоді як `T[number]` для не-масиву — помилка компіляції
