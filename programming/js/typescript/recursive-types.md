# TypeScript: рекурсивні типи і програмування на рівні типів

Тип може посилатися сам на себе. Це потрібно для даних, які за природою рекурсивні: дерева, JSON, вкладені меню. А в поєднанні з умовними типами, `infer` і кортежами рекурсія перетворює систему типів на повноцінну (хоч і обмежену) мову програмування: можна розвертати кортежі, рахувати довжину рядків, робити арифметику. Ця нотатка — про обидва застосування і про межі, де компілятор зупиняється.

Пов'язані нотатки: [TypeScript — зміст](TypeScript%20—%20зміст.md), [conditional-types.md](conditional-types.md), [infer.md](infer.md), [mapped-types.md](mapped-types.md), [template-literal-types.md](template-literal-types.md), [indexed-access-types.md](indexed-access-types.md).

Під прикладами коду стоїть блок результатів: `ім'я: тип` — тип, який виводить компілятор; `✗ рядок N, TSxxxx` — помилка компілятора в рядку N блоку; `▶` — те, що програма друкує в консоль.

---

## 1. Рекурсивні структури даних

```ts
type TreeNode<T> = {
  value: T;
  children: TreeNode<T>[];
};
type LinkedList<T> = { value: T; next: LinkedList<T> | null };
const tree: TreeNode<string> = {
  value: "root",
  children: [{ value: "a", children: [] }],
};
const list: LinkedList<number> = { value: 1, next: { value: 2, next: null } };
const deep = tree.children[0].children;
```

```text
deep: TreeNode<string>[]
```

Посилання на себе через властивість об'єкта завжди дозволене: TS обчислює такі типи ліниво.

### 1.1. JSON

```ts
type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
const ok: Json = { a: [1, "x", { b: null }] };
const bad: Json = { d: new Date() };
const fn: Json = { f: () => 1 };
```

```text
✗ рядок 3, TS2322: Type '{ d: Date; }' is not assignable to type 'Json'.
✗ рядок 4, TS2322: Type '{ f: () => number; }' is not assignable to type 'Json'.
```

З TS 3.7 рекурсія дозволена і в псевдонімах union, якщо посилання на себе стоїть «всередині» масиву, кортежу чи об'єкта. Пряма рекурсія без обгортки — помилка:

```ts
type Bad = Bad | string;
type AlsoBad<T> = AlsoBad<T>;
```

```text
✗ рядок 1, TS2456: Type alias 'Bad' circularly references itself.
✗ рядок 2, TS2456: Type alias 'AlsoBad' circularly references itself.
✗ рядок 2, TS2315: Type 'AlsoBad' is not generic.
```

### 1.2. Рекурсивні функції над рекурсивними типами

```ts
type TreeNode<T> = { value: T; children: TreeNode<T>[] };
function count<T>(n: TreeNode<T>): number {
  return 1 + n.children.reduce((s, c) => s + count(c), 0);
}
function map<T, U>(n: TreeNode<T>, f: (v: T) => U): TreeNode<U> {
  return { value: f(n.value), children: n.children.map((c) => map(c, f)) };
}
const t: TreeNode<number> = { value: 1, children: [{ value: 2, children: [{ value: 3, children: [] }] }] };
console.log(count(t), JSON.stringify(map(t, (v) => v * 10)));
```

```text
▶ 3 {"value":10,"children":[{"value":20,"children":[{"value":30,"children":[]}]}]}
```

## 2. Глибокі перетворення: `DeepReadonly`, `DeepPartial`

```ts
type DeepReadonly<T> = T extends (...args: any[]) => any
  ? T
  : T extends object
    ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
    : T;
type DeepPartial<T> = T extends (...args: any[]) => any
  ? T
  : T extends object
    ? { [K in keyof T]?: DeepPartial<T[K]> }
    : T;
type Config = { db: { host: string; ports: number[] }; onError: (e: Error) => void };
type RC = DeepReadonly<Config>;
declare const c: RC;
c.db.ports.push(1);
c.onError(new Error());
const patch: DeepPartial<Config> = { db: { host: "x" } };
```

```text
✗ рядок 14, TS2339: Property 'push' does not exist on type 'readonly number[]'.
```

Схема однакова: «функції не чіпаємо → об'єкти (і масиви) обходимо рекурсивно → примітиви лишаємо». Масиви обробляються правильно завдяки гомоморфності mapped types ([mapped-types.md](mapped-types.md), §3.1): `number[]` стає `readonly number[]`.

## 3. Рекурсія з кортежами: «цикли» на рівні типів

Кортеж — основна «структура даних» для обчислень у типах: його можна розбирати `infer`, збирати spread-ом і дізнаватися довжину через `["length"]`.

```ts
type Reverse<T extends unknown[]> = T extends [infer H, ...infer R] ? [...Reverse<R>, H] : [];
type Flatten<T extends unknown[]> = T extends [infer H, ...infer R]
  ? H extends unknown[]
    ? [...Flatten<H>, ...Flatten<R>]
    : [H, ...Flatten<R>]
  : [];
type Includes<T extends unknown[], X> = T extends [infer H, ...infer R] ? ([H] extends [X] ? true : Includes<R, X>) : false;
type A = Reverse<[1, 2, 3]>;
type B = Flatten<[1, [2, [3, [4]]], 5]>;
type C = Includes<["a", "b"], "b">;
```

```text
A: [3, 2, 1]
B: [1, 2, 3, 4, 5]
C: true
```

Шаблон «голова + хвіст» (`[infer H, ...infer R]`) — аналог рекурсії по списку в функціональних мовах.

### 3.1. Акумулятор і хвостова рекурсія

TS обмежує глибину рекурсії. Звичайний умовний тип може вкластися приблизно на **50** рівнів, після чого — помилка «Type instantiation is excessively deep and possibly infinite». Але з TS 4.5 підтримується **оптимізація хвостової рекурсії**: якщо рекурсивний виклик стоїть безпосередньо в гілці умовного типу (не всередині кортежу чи шаблонного рядка), ліміт — близько **1000**.

```ts
type BuildTuple<N extends number, Acc extends unknown[] = []> = Acc["length"] extends N ? Acc : BuildTuple<N, [...Acc, unknown]>;
type T5 = BuildTuple<5>;
type Len = BuildTuple<500>["length"];
```

```text
T5: [unknown, unknown, unknown, unknown, unknown]
Len: 500
```

`BuildTuple` хвостово-рекурсивний: результат кожного кроку — це напряму виклик `BuildTuple<...>`. Акумулятор `Acc` несе стан, як у циклі.

Порівняй з нехвостовою версією, де рекурсивний виклик загорнутий у spread:

```ts
type Slow<N extends number, Acc extends unknown[] = []> = Acc["length"] extends N ? [] : [unknown, ...Slow<N, [...Acc, unknown]>];
type OkSmall = Slow<10>["length"];
type TooDeep = Slow<100>["length"];
```

```text
OkSmall: 10
✗ рядок 3, TS2589: Type instantiation is excessively deep and possibly infinite.
```

## 4. Арифметика через довжину кортежу

Числа в типах «зберігаються» як довжини кортежів:

```ts
type Tuple<N extends number, Acc extends unknown[] = []> = Acc["length"] extends N ? Acc : Tuple<N, [...Acc, unknown]>;
type Add<A extends number, B extends number> = [...Tuple<A>, ...Tuple<B>]["length"];
type Sub<A extends number, B extends number> = Tuple<A> extends [...Tuple<B>, ...infer R] ? R["length"] : never;
type S = Add<3, 4>;
type D = Sub<10, 3>;
type Neg = Sub<3, 10>;
```

```text
S: 7
D: 7
Neg: never
```

Це навчальний трюк, а не інструмент для продакшну: він повільний і обмежений глибиною. Але він показує, що система типів TS **тюрінг-повна** — і чому компілятор мусить мати ліміти.

## 5. Рекурсія з шаблонними рядками

```ts
type Split<S extends string, D extends string> = S extends `${infer H}${D}${infer T}` ? [H, ...Split<T, D>] : [S];
type Join<T extends string[], D extends string> = T extends [infer H extends string, ...infer R extends string[]]
  ? R extends []
    ? H
    : `${H}${D}${Join<R, D>}`
  : "";
type A = Split<"a/b/c", "/">;
type B = Join<["x", "y", "z"], ".">;
type Repeat<S extends string, N extends number, Acc extends string = "", C extends unknown[] = []> = C["length"] extends N ? Acc : Repeat<S, N, `${Acc}${S}`, [...C, 0]>;
type R = Repeat<"ab", 3>;
```

```text
A: ["a", "b", "c"]
B: "x.y.z"
R: "ababab"
```

Детально про розбір рядків — [template-literal-types.md](template-literal-types.md).

## 6. Шляхи у вкладених об'єктах

Один з найкорисніших практичних рекурсивних типів — union усіх шляхів (`"a" | "a.b" | "a.b.c"`) і тип значення за шляхом:

```ts
type Paths<T> = T extends object
  ? { [K in keyof T & string]: K | `${K}.${Paths<T[K]>}` }[keyof T & string]
  : never;
type Get<T, P extends string> = P extends `${infer H}.${infer R}`
  ? H extends keyof T
    ? Get<T[H], R>
    : never
  : P extends keyof T
    ? T[P]
    : never;
type Conf = { server: { host: string; port: number }; debug: boolean };
type P = Paths<Conf>;
type Port = Get<Conf, "server.port">;
declare function get<P extends Paths<Conf>>(path: P): Get<Conf, P>;
const host = get("server.host");
get("server.user");
```

```text
P: "server" | "debug" | "server.host" | "server.port"
Port: number
host: string
✗ рядок 16, TS2345: Argument of type '"server.user"' is not assignable to parameter of type '"server" | "debug" | "server.host" | "server.port"'.
```

Так типізовані `lodash.get`, `react-hook-form` (`register("address.city")`), бібліотеки i18n.

## 7. Межі і продуктивність

| Ліміт | Приблизне значення | Повідомлення |
|---|---|---|
| Глибина інстанціювання | ~50 вкладених рівнів (не хвостова рекурсія) | `Type instantiation is excessively deep and possibly infinite` |
| Хвостова рекурсія умовних типів | ~1000 кроків | те саме |
| Розмір union | ~100 000 членів | `Expression produces a union type that is too complex to represent` |
| Довжина кортежу | ~10 000 елементів | `Type produces a tuple type that is too large to represent` |

Практичні поради:

- використовувати акумулятор і хвостову рекурсію;
- обмежувати глибину явно (лічильник-кортеж `Depth extends unknown[]`), особливо для `Paths` на типах із циклами (`type Node = { parent: Node }` дасть нескінченні шляхи);
- не будувати величезні union через шаблонні рядки.

```ts
type Paths<T, D extends unknown[] = []> = D["length"] extends 3
  ? never
  : T extends object
    ? { [K in keyof T & string]: K | `${K}.${Paths<T[K], [...D, 0]>}` }[keyof T & string]
    : never;
type Node = { name: string; parent: Node };
type NP = Paths<Node>;
```

```text
NP: "name" | "parent" | "parent.name" | "parent.parent" | "parent.parent.name" | "parent.parent.parent"
```

## 8. Кілька способів зрозуміти

| Модель | Що вона пояснює |
|---|---|
| **Рекурсивна функція на типах** | базовий випадок (`: []`) + рекурсивний крок (`Reverse<R>`) |
| **Список «голова + хвіст»** | `[infer H, ...infer R]` — `head`/`tail` з функціональних мов |
| **Числа — довжини кортежів** | `Tuple<3>["length"]` = `3`; додавання = конкатенація |
| **Цикл з акумулятором** | хвостова рекурсія + `Acc` — аналог `for` зі змінною стану |

### Ключовий приклад: тип `Flatten` для масиву будь-якої вкладеності

Задача: `Flat<number[][][]>` = `number`, `Flat<(string | number[])[]>` = `string | number`.

**Спосіб 1 — `infer` по елементу:**

```ts
type Flat<T> = T extends readonly (infer E)[] ? Flat<E> : T;
type A = Flat<number[][][]>;
type B = Flat<(string | number[])[]>;
```

```text
A: number
B: string | number
```

**Спосіб 2 — indexed access `[number]`:**

```ts
type Flat<T> = T extends readonly unknown[] ? Flat<T[number]> : T;
type A = Flat<number[][][]>;
```

```text
A: number
```

**Спосіб 3 — з обмеженням глибини (як `Array.prototype.flat(depth)`):**

```ts
type FlatDepth<T, D extends unknown[]> = D extends [unknown, ...infer Rest] ? (T extends readonly (infer E)[] ? FlatDepth<E, Rest> : T) : T;
type One = FlatDepth<number[][][], [0]>;
type Two = FlatDepth<number[][][], [0, 0]>;
```

```text
One: number[][]
Two: number[]
```

**Спосіб 4 — вбудований тип `FlatArray`** з `lib.es2019.array.d.ts`, який використовує метод `flat`:

```ts
type F1 = FlatArray<number[][][], 1>;
const r = [[1], [[2]]].flat(2);
```

```text
F1: number[]
r: number[]
```

## 9. Типові помилки

| Помилка | Чому так | Як правильно |
|---|---|---|
| `type A = A \| string` | пряма рекурсія без обгортки | рекурсія всередині об'єкта/масиву |
| «Excessively deep» на великих входах | ліміт глибини | акумулятор, хвостова рекурсія, ліміт глибини |
| `Paths` на типі з циклом зависає | нескінченні шляхи | лічильник глибини |
| `DeepReadonly` ламає функції | перебирає їхні властивості | окрема гілка для функцій |
| Арифметика на типах у продакшені | повільно і крихко | рантайм-обчислення, прості типи |
| Забути базовий випадок | нескінченна рекурсія | гілка `: []` / `: T` |

## 10. Шпаргалка

- Рекурсія через властивість/масив/кортеж — дозволена; пряма (`A = A | x`) — ні.
- `Json = string | number | boolean | null | Json[] | { [k: string]: Json }`.
- Глибокі: `T extends Function ? T : T extends object ? { [K in keyof T]: Deep<T[K]> } : T`.
- Кортежі: `[infer H, ...infer R]`; довжина `T["length"]`; числа як довжини.
- Хвостова рекурсія + акумулятор → ~1000 кроків; інакше ~50.
- `Paths<T>` / `Get<T, P>` — шляхи через шаблонні рядки.
- Обмежувати глибину для типів з циклами.

---

## Задачі для закріплення

### Рівень 1. Рекурсивні структури

**1.** Що скаже компілятор?

```ts
type Tree = { v: number; kids: Tree[] };
const t: Tree = { v: 1, kids: [{ v: 2, kids: [{ v: "3", kids: [] }] }] };
```

**2.** Що скаже компілятор?

```ts
type L = string | L[];
const x: L = ["a", ["b", ["c"]]];
```

**3.** Що скаже компілятор?

```ts
type L = string | L;
```

**4.** Що скаже компілятор?

```ts
type Json = string | number | boolean | null | Json[] | { [k: string]: Json };
const j: Json = { a: undefined };
```

**5.** Який тип має `X`?

```ts
type Tree<T> = { v: T; kids: Tree<T>[] };
declare const t: Tree<Date>;
const X = t.kids[0].kids[0].v;
```

**6.** Що виведе програма?

```ts
type Tree = { v: number; kids: Tree[] };
const depth = (t: Tree): number => 1 + Math.max(0, ...t.kids.map(depth));
console.log(depth({ v: 1, kids: [{ v: 2, kids: [{ v: 3, kids: [] }] }, { v: 4, kids: [] }] }));
```

**7.** Що виведе програма?

```ts
type L<T> = { v: T; next: L<T> | null };
function toArray<T>(l: L<T> | null): T[] {
  return l ? [l.v, ...toArray(l.next)] : [];
}
console.log(toArray({ v: "a", next: { v: "b", next: null } }));
```

**8.** Який тип має `X`?

```ts
type Menu = { label: string; items?: Menu[] };
type X = NonNullable<Menu["items"]>[number]["label"];
```

**9.** Що скаже компілятор?

```ts
type Nested = number | { inner: Nested };
const n: Nested = { inner: { inner: { inner: 5 } } };
```

**10.** Чому `type A = A | string` — помилка, а `type A = A[] | string` — ні?

### Рівень 2. Глибокі перетворення

**11.** Що скаже компілятор?

```ts
type DR<T> = T extends object ? { readonly [K in keyof T]: DR<T[K]> } : T;
declare const c: DR<{ a: { b: { c: number } } }>;
c.a.b.c = 1;
```

**12.** Який тип має `X`?

```ts
type DR<T> = T extends object ? { readonly [K in keyof T]: DR<T[K]> } : T;
type X = DR<{ xs: number[] }>["xs"];
```

**13.** Який тип має `X`?

```ts
type DP<T> = T extends object ? { [K in keyof T]?: DP<T[K]> } : T;
type X = DP<{ a: { b: number } }>;
```

**14.** Що скаже компілятор?

```ts
type DR<T> = T extends object ? { readonly [K in keyof T]: DR<T[K]> } : T;
declare const c: DR<{ run: () => number }>;
c.run();
```

**15.** Який тип має `X`?

```ts
type DR<T> = T extends (...a: any[]) => any ? T : T extends object ? { readonly [K in keyof T]: DR<T[K]> } : T;
type X = DR<{ run: () => number }>["run"];
```

**16.** Який тип має `X`?

```ts
type DeepNonNull<T> = T extends object ? { [K in keyof T]-?: DeepNonNull<NonNullable<T[K]>> } : NonNullable<T>;
type X = DeepNonNull<{ a?: { b: string | null } }>;
```

**17.** Який тип має `X`?

```ts
type DeepKeys<T> = T extends object ? { [K in keyof T]: K | DeepKeys<T[K]> }[keyof T] : never;
type X = DeepKeys<{ a: { b: { c: 1 } }; d: 2 }>;
```

**18.** Який тип має `X`?

```ts
type Unwrap<T> = T extends Promise<infer V> ? Unwrap<V> : T extends (infer E)[] ? Unwrap<E>[] : T;
type X = Unwrap<Promise<Promise<number>[]>>;
```

**19.** Який тип має `X`?

```ts
type Mut<T> = T extends object ? { -readonly [K in keyof T]: Mut<T[K]> } : T;
type X = Mut<{ readonly a: readonly string[] }>;
```

**20.** Чому DeepReadonly без окремої гілки для функцій «ламає» методи?

### Рівень 3. Кортежі

**21.** Який тип має `X`?

```ts
type Rev<T extends unknown[]> = T extends [infer H, ...infer R] ? [...Rev<R>, H] : [];
type X = Rev<["x", 2, true]>;
```

**22.** Який тип має `X`?

```ts
type Fl<T extends unknown[]> = T extends [infer H, ...infer R] ? (H extends unknown[] ? [...Fl<H>, ...Fl<R>] : [H, ...Fl<R>]) : [];
type X = Fl<[[1, [2]], 3]>;
```

**23.** Який тип має `X`?

```ts
type Inc<T extends unknown[], X> = T extends [infer H, ...infer R] ? ([H] extends [X] ? true : Inc<R, X>) : false;
type X = [Inc<[1, 2], 3>, Inc<[1, 2], 2>];
```

**24.** Який тип має `X`?

```ts
type Tup<N extends number, A extends unknown[] = []> = A["length"] extends N ? A : Tup<N, [...A, 0]>;
type X = Tup<3>;
```

**25.** Який тип має `X`?

```ts
type Tup<N extends number, A extends unknown[] = []> = A["length"] extends N ? A : Tup<N, [...A, 0]>;
type X = Tup<999>["length"];
```

**26.** Що скаже компілятор?

```ts
type Slow<N extends number, A extends unknown[] = []> = A["length"] extends N ? [] : [0, ...Slow<N, [...A, 0]>];
type X = Slow<200>;
```

**27.** Який тип має `X`?

```ts
type Uniq<T extends unknown[], Seen = never> = T extends [infer H, ...infer R] ? ([H] extends [Seen] ? Uniq<R, Seen> : [H, ...Uniq<R, Seen | H>]) : [];
type X = Uniq<[1, 2, 1, 3, 2]>;
```

**28.** Який тип має `X`?

```ts
type Zip<A extends unknown[], B extends unknown[]> = A extends [infer HA, ...infer RA] ? (B extends [infer HB, ...infer RB] ? [[HA, HB], ...Zip<RA, RB>] : []) : [];
type X = Zip<[1, 2, 3], ["a", "b"]>;
```

**29.** Який тип має `X`?

```ts
type Chunk<T extends unknown[], N extends number, C extends unknown[] = []> = T extends [infer H, ...infer R] ? (C["length"] extends N ? [C, ...Chunk<T, N>] : Chunk<R, N, [...C, H]>) : C extends [] ? [] : [C];
type X = Chunk<[1, 2, 3, 4, 5], 2>;
```

**30.** Що таке хвостова рекурсія в умовних типах і чому вона важлива?

### Рівень 4. Арифметика і рядки

**31.** Який тип має `X`?

```ts
type Tup<N extends number, A extends unknown[] = []> = A["length"] extends N ? A : Tup<N, [...A, 0]>;
type Add<A extends number, B extends number> = [...Tup<A>, ...Tup<B>]["length"];
type X = Add<12, 30>;
```

**32.** Який тип має `X`?

```ts
type Tup<N extends number, A extends unknown[] = []> = A["length"] extends N ? A : Tup<N, [...A, 0]>;
type Sub<A extends number, B extends number> = Tup<A> extends [...Tup<B>, ...infer R] ? R["length"] : never;
type X = Sub<5, 5>;
```

**33.** Який тип має `X`?

```ts
type Tup<N extends number, A extends unknown[] = []> = A["length"] extends N ? A : Tup<N, [...A, 0]>;
type Gt<A extends number, B extends number> = Tup<A> extends [...Tup<B>, infer _, ...unknown[]] ? true : false;
type X = [Gt<5, 3>, Gt<3, 5>, Gt<3, 3>];
```

**34.** Який тип має `X`?

```ts
type Rep<S extends string, N extends number, A extends string = "", C extends unknown[] = []> = C["length"] extends N ? A : Rep<S, N, `${A}${S}`, [...C, 0]>;
type X = Rep<"-", 4>;
```

**35.** Який тип має `X`?

```ts
type Sp<S extends string, D extends string> = S extends `${infer H}${D}${infer T}` ? [H, ...Sp<T, D>] : [S];
type X = Sp<"2026-11-28", "-">;
```

**36.** Який тип має `X`?

```ts
type J<T extends string[], D extends string> = T extends [infer H extends string, ...infer R extends string[]] ? (R extends [] ? H : `${H}${D}${J<R, D>}`) : "";
type X = J<["a", "b"], ", ">;
```

**37.** Який тип має `X`?

```ts
type Pal<S extends string> = S extends `${infer F}${infer R}` ? (R extends `${infer M}${F}` ? Pal<M> : R extends "" ? true : false) : true;
type X = [Pal<"level">, Pal<"lever">];
```

**38.** Який тип має `X`?

```ts
type Paths<T> = T extends object ? { [K in keyof T & string]: K | `${K}.${Paths<T[K]>}` }[keyof T & string] : never;
type X = Paths<{ a: { b: 1 }; c: 2 }>;
```

**39.** Який тип має `X`?

```ts
type Get<T, P extends string> = P extends `${infer H}.${infer R}` ? (H extends keyof T ? Get<T[H], R> : never) : P extends keyof T ? T[P] : never;
type X = Get<{ a: { b: [1, 2] } }, "a.b">;
```

**40.** Як числа представляють на рівні типів для арифметики?

### Рівень 5. Практика

**41.** Напишіть `Length<S>` — довжина рядкового літерала.

**42.** Напишіть `Flatten<T>` для кортежів довільної вкладеності.

**43.** Опишіть `Json` і функцію `isJson(v: unknown): v is Json`, що рекурсивно перевіряє значення.

**44.** Напишіть `DeepRequired<T>`, що не чіпає функції.

**45.** Напишіть `TupleToUnion<T>` рекурсією (без `T[number]`).

**46.** Напишіть `Paths<T, D>` з обмеженням глибини 2 для типу з циклом `type N = { id: string; parent: N }`.

**47.** Напишіть `Includes<T, X>` — чи є тип `X` серед елементів кортежу (точне порівняння через `Equal`).

**48.** Що виведе програма?

```ts
type Tree = { name: string; kids: Tree[] };
function paths(t: Tree, pre = ""): string[] {
  const here = pre ? pre + "/" + t.name : t.name;
  return [here, ...t.kids.flatMap((k) => paths(k, here))];
}
console.log(paths({ name: "src", kids: [{ name: "lib", kids: [{ name: "a.ts", kids: [] }] }, { name: "b.ts", kids: [] }] }));
```

**49.** Чому для `Paths` на типі з циклом (`parent: Node`) потрібен лічильник глибини?

**50.** Назвіть три ліміти компілятора, на які натрапляють рекурсивні типи.

### Відповіді

1. Помилка `TS2322: Type 'string' is not assignable to type 'number'.`
2. Компілюється без помилок
3. Помилка `TS2456: Type alias 'L' circularly references itself.`
4. Помилка `TS2322: Type '{ a: undefined; }' is not assignable to type 'Json'.`
5. `Date`
6. `3`
7. `[ 'a', 'b' ]`
8. `string`
9. Компілюється без помилок
10. Пряме посилання на себе вимагає обчислити тип, щоб обчислити тип; посилання всередині масиву, кортежу чи об’єкта TS обчислює ліниво
11. Помилка `TS2540: Cannot assign to 'c' because it is a read-only property.`
12. `readonly number[]`
13. `{ a?: { b?: number | undefined; } | undefined; }`
14. Помилка `TS2349: This expression is not callable.`
15. `() => number`
16. `{ a: { b: string; }; }`
17. `"a" | "b" | "c" | "d"`
18. `number[]`
19. `{ a: string[]; }`
20. Функція — теж `object`, тож mapped type перебирає її властивості і створює звичайний об’єкт без сигнатури виклику
21. `[true, 2, "x"]`
22. `[1, 2, 3]`
23. `[false, true]`
24. `[0, 0, 0]`
25. `999`
26. Помилка `TS2589: Type instantiation is excessively deep and possibly infinite.`
27. `[1, 2, 3]`
28. `[[1, "a"], [2, "b"]]`
29. `[[1, 2], [3, 4], [5]]`
30. Коли рекурсивний виклик стоїть безпосередньо в гілці умовного типу (не всередині кортежу чи рядка), TS (з 4.5) обчислює його як цикл з лімітом близько 1000 кроків замість ~50 вкладених рівнів
31. `42`
32. `0`
33. `[true, false, false]`
34. `"----"`
35. `["2026", "11", "28"]`
36. `"a, b"`
37. `[true, false]`
38. `"a" | "c" | "a.b"`
39. `[1, 2]`
40. Як довжини кортежів: число N — це кортеж з N елементів, `["length"]` повертає літерал; додавання — конкатенація кортежів, віднімання — зіставлення з `infer` для залишку
41. Один із розв’язків:

    ```ts
    type Length<S extends string, A extends unknown[] = []> = S extends `${string}${infer R}` ? Length<R, [...A, 0]> : A["length"];
    ```
42. Один із розв’язків:

    ```ts
    type Flatten<T extends unknown[]> = T extends [infer H, ...infer R] ? (H extends unknown[] ? [...Flatten<H>, ...Flatten<R>] : [H, ...Flatten<R>]) : [];
    ```
43. Один із розв’язків:

    ```ts
    type Json = string | number | boolean | null | Json[] | { [k: string]: Json };
    function isJson(v: unknown): v is Json {
      if (v === null || ["string", "number", "boolean"].includes(typeof v)) return true;
      if (Array.isArray(v)) return v.every(isJson);
      if (typeof v === "object") return Object.values(v).every(isJson);
      return false;
    }
    ```
44. Один із розв’язків:

    ```ts
    type DeepRequired<T> = T extends (...a: any[]) => any ? T : T extends object ? { [K in keyof T]-?: DeepRequired<T[K]> } : T;
    ```
45. Один із розв’язків:

    ```ts
    type TupleToUnion<T extends unknown[]> = T extends [infer H, ...infer R] ? H | TupleToUnion<R> : never;
    ```
46. Один із розв’язків:

    ```ts
    type Paths<T, D extends unknown[] = []> = D["length"] extends 2 ? never : T extends object ? { [K in keyof T & string]: K | `${K}.${Paths<T[K], [...D, 0]>}` }[keyof T & string] : never;
    ```
47. Один із розв’язків:

    ```ts
    type Includes<T extends readonly unknown[], X> = T extends [infer H, ...infer R] ? (Equal<H, X> extends true ? true : Includes<R, X>) : false;
    ```
48. `[ 'src', 'src/lib', 'src/lib/a.ts', 'src/b.ts' ]`
49. Без нього рекурсія нескінченна: кожен рівень знову має `parent`, і TS або зупиниться з помилкою глибини, або створить величезний union
50. Глибина інстанціювання (~50 для звичайної, ~1000 для хвостової рекурсії), розмір union (~100 000 членів), довжина кортежу (~10 000 елементів)
