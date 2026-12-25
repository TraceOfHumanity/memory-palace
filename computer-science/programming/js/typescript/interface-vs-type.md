# TypeScript: interface vs type — два способи назвати тип

`interface` і `type` (type alias) — два способи дати типу ім'я. Для простих об'єктних типів вони взаємозамінні, але поводяться по-різному в п'яти місцях: що можна описати, як розширювати, чи зливаються однойменні оголошення, як працює неявний index signature і як тип показується в редакторі. Ця нотатка — про ці відмінності і про те, як обирати.

Пов'язані нотатки: [TypeScript — зміст](TypeScript%20—%20зміст.md), [objects-and-structural-typing.md](objects-and-structural-typing.md), [union-and-intersection-types.md](union-and-intersection-types.md), [classes.md](classes.md), [modules-and-declaration-files.md](modules-and-declaration-files.md), [mapped-types.md](mapped-types.md).

Під прикладами коду стоїть блок результатів: `ім'я: тип` — тип, який виводить компілятор; `✗ рядок N, TSxxxx` — помилка компілятора в рядку N блоку; `▶` — те, що програма друкує в консоль.

---

## 1. Що це взагалі таке

- **`type X = ...`** — псевдонім (alias): нове ім'я для **будь-якого** типового виразу. Псевдонім не створює нового типу, він лише позначає вже наявний.
- **`interface X { ... }`** — оголошення іменованого **об'єктного** типу. Інтерфейс — окрема сутність у системі типів, яку можна доповнювати і на яку TS посилається за іменем.

Оскільки типізація структурна, інтерфейс і псевдонім з однаковою формою повністю сумісні між собою:

```ts
interface UserI {
  name: string;
  age: number;
}
type UserT = {
  name: string;
  age: number;
};
const a: UserI = { name: "Ann", age: 1 };
const b: UserT = a;
const c: UserI = b;
```

## 2. Синтаксис усього, що вміє інтерфейс

```ts
interface Example {
  required: string;
  optional?: number;
  readonly id: number;
  method(x: number): string;
  arrow: (x: number) => string;
  [key: `x-${string}`]: unknown;
}
interface Callable {
  (x: number): string;
  description: string;
}
interface Constructable {
  new (name: string): { name: string };
}
interface Generic<T> {
  value: T;
}
```

Інтерфейс може мати властивості, методи, index signatures, сигнатури виклику і конструктора, generic-параметри. Усе це можна написати і через `type` з об'єктним літералом.

## 3. Що вміє лише `type`

`type` може назвати **будь-який** тип, а `interface` — лише об'єктний. Усе, що не є «об'єктом з властивостями», потребує `type`:

```ts
type Id = string | number;
type Pair = [string, number];
type Handler = (e: Event) => void;
type Name = string;
type Keys = keyof { a: 1; b: 2 };
type Getters<T> = { [K in keyof T as `get${Capitalize<string & K>}`]: () => T[K] };
type IsString<T> = T extends string ? true : false;
type Route = `/${string}`;
type FromValue = typeof window.location;
```

- union і intersection як самостійний тип;
- кортежі;
- примітиви і їхні синоніми;
- mapped types ([mapped-types.md](mapped-types.md)) і conditional types ([conditional-types.md](conditional-types.md));
- template literal types;
- `typeof`, `keyof`, indexed access як самостійне ім'я.

Інтерфейс не може «бути union», але може **містити** union у властивостях:

```ts
interface Response {
  status: "ok" | "error";
  data: string[] | null;
}
```

## 4. Розширення: `extends` і `&`

```ts
interface Animal {
  name: string;
}
interface Dog extends Animal {
  bark(): void;
}
type AnimalT = { name: string };
type DogT = AnimalT & { bark(): void };
interface Mixed extends AnimalT {
  legs: number;
}
type MixedT = Dog & { legs: number };
```

- `interface` розширюється через `extends` — від інтерфейсу **або** від псевдоніма об'єктного типу (навіть від intersection, якщо всі члени відомі статично).
- `type` «розширюється» через intersection `&` — з інтерфейсом або іншим псевдонімом.
- Інтерфейс може розширювати **кілька** типів: `interface C extends A, B {}`.

### 4.1. Головна відмінність при розширенні — конфлікти

```ts
interface Base {
  id: number;
}
interface Derived extends Base {
  id: string;
}
type BaseT = { id: number };
type DerivedT = BaseT & { id: string };
type BrokenId = DerivedT["id"];
const x: DerivedT = { id: "a" };
```

```text
BrokenId: never
✗ рядок 4, TS2430: Interface 'Derived' incorrectly extends interface 'Base'.
✗ рядок 10, TS2322: Type 'string' is not assignable to type 'never'.
```

- `extends` перевіряє сумісність **у місці оголошення**: похідний інтерфейс мусить бути підтипом базового. Змінити `id: number` на `id: string` не можна — помилка одразу.
- `&` нічого не перевіряє: він обчислює перетин `number & string = never`, і помилка з'являється лише при спробі створити значення, з менш зрозумілим повідомленням.

Але `extends` **дозволяє звузити** тип властивості — це сумісно:

```ts
interface Base {
  id: number | string;
  kind: string;
}
interface Narrow extends Base {
  id: number;
  kind: "narrow";
}
```

## 5. Declaration merging — злиття оголошень

Найважливіша поведінкова відмінність. Два `interface` з однаковим ім'ям в одній області видимості **зливаються** в один:

```ts
interface Config {
  timeout: number;
}
interface Config {
  retries: number;
}
const c: Config = { timeout: 5000, retries: 3 };
const bad: Config = { timeout: 1 };
type Settings = { a: number };
type Settings = { b: number };
```

```text
✗ рядок 8, TS2741: Property 'retries' is missing in type '{ timeout: number; }' but required in type 'Config'.
✗ рядок 9, TS2300: Duplicate identifier 'Settings'.
✗ рядок 10, TS2300: Duplicate identifier 'Settings'.
```

Правила злиття:

1. Властивості з різними іменами об'єднуються.
2. Властивість з однаковим іменем мусить мати **ідентичний** тип в обох оголошеннях, інакше помилка.
3. Методи з однаковим іменем стають **перевантаженнями**; пізніші оголошення стоять у списку перевантажень **вище**.

```ts
interface Box {
  value: number;
}
interface Box {
  value: string;
}
interface Parser {
  parse(x: string): string;
}
interface Parser {
  parse(x: number): number;
}
declare const p: Parser;
const a = p.parse("s");
const b = p.parse(1);
```

```text
a: string
b: number
✗ рядок 5, TS2717: Subsequent property declarations must have the same type.  Property 'value' must be of type 'number', but here has type 'string'.
```

### 5.1. Навіщо це потрібно

Злиття — механізм розширення чужих типів. Найчастіші сценарії:

- **Глобальні типи середовища.** Додати власну властивість у `Window`:

```ts
interface Window {
  appVersion: string;
}
const v = window.appVersion;
```

```text
v: string
```

- **Розширення бібліотек** (module augmentation): додати поле `user` в `Express.Request`, власні змінні в `ProcessEnv`, теми в `styled-components`. Детально — [modules-and-declaration-files.md](modules-and-declaration-files.md).
- **Нові версії стандартної бібліотеки.** Саме злиттям TS додає методи в `Array` у файлах `lib.es2019.array.d.ts`, `lib.es2023.array.d.ts` тощо.

```ts
interface Array<T> {
  last(): T | undefined;
}
const l = [1, 2, 3].last();
```

```text
l: number | undefined
```

Зворотний бік: у звичайному коді випадкове однакове ім'я тихо змішає два різні типи. `type` тут суворіший — дублікат одразу помилка.

## 6. Неявний index signature

Об'єктний **псевдонім** можна присвоїти в `Record<string, unknown>`, а **інтерфейс** — ні:

```ts
interface UserI {
  name: string;
}
type UserT = { name: string };
function takesRecord(r: Record<string, unknown>) {}
declare const ui: UserI;
declare const ut: UserT;
takesRecord(ut);
takesRecord(ui);
```

```text
✗ рядок 9, TS2345: Argument of type 'UserI' is not assignable to parameter of type 'Record<string, unknown>'.
```

Причина — злиття оголошень: інтерфейс може бути доповнений деінде властивістю будь-якого типу, тому TS не може гарантувати, що всі його властивості підходять під index signature. Тип-літерал закритий, і TS виводить для нього неявний index signature.

Це часто «ламає» код при заміні `type` на `interface` у функціях, що приймають довільні об'єкти (логери, серіалізатори, `JSON`-утиліти). Обхід — приймати `object`, або `{ [k: string]: unknown }` замінити на generic `<T extends object>`.

## 7. Класи: `implements`

```ts
interface Shape {
  area(): number;
}
type Named = { name: string };
class Circle implements Shape, Named {
  name = "circle";
  constructor(private r: number) {}
  area() {
    return Math.PI * this.r ** 2;
  }
}
type Either = { kind: "a" } | { kind: "b" };
class Impl implements Either {
  kind = "a" as const;
}
```

```text
✗ рядок 13, TS2422: A class can only implement an object type or intersection of object types with statically known members.
```

`implements` працює з будь-яким об'єктним типом, але не з union. `implements` лише **перевіряє** клас, нічого не додаючи до нього — детально в [classes.md](classes.md).

Ще один зв'язок: інтерфейс може **розширити клас** (`interface X extends SomeClass`) — тоді він успадковує форму класу, включно з `private` полями, і реалізувати його зможуть лише нащадки цього класу.

## 8. Як тип показується в редакторі і продуктивність

```ts
interface A {
  a: number;
}
interface B {
  b: string;
}
interface AB extends A, B {}
type ABt = A & B;
declare const x: AB;
declare const y: ABt;
const vx = x;
const vy = y;
type Local = { a: number } & { b: string };
declare const z: Local;
const vz = z;
```

```text
vx: AB
vy: A & B
vz: { a: number; } & { b: string; }
```

- Інтерфейс у підказках показується **за іменем**, і повідомлення про помилки коротші.
- Псевдонім іноді розгортається, особливо для mapped/conditional типів — повідомлення можуть ставати довгими.
- Компілятор **кешує** зв'язки між інтерфейсами (результати перевірки «`X` підтип `Y`»), а перетини часто обчислює заново. Офіційні рекомендації з продуктивності TS радять `interface extends` замість `&` для об'єктів у великих проєктах.

## 9. Як обирати

Офіційний Handbook пропонує евристику: **використовуй `interface`, доки не знадобиться можливість, доступна лише в `type`**. На практиці команди обирають одне з двох правил і дотримуються його послідовно:

| Правило | Аргументи |
|---|---|
| «interface для об'єктів, type для решти» | кращі повідомлення, `extends` ловить конфлікти, продуктивність, рекомендація Handbook |
| «завжди type» | один синтаксис для всього, немає випадкового злиття, неявний index signature |

Беззаперечні випадки:

- union, кортеж, функція, mapped/conditional тип → лише `type`;
- треба доповнити глобальний чи бібліотечний тип → лише `interface` (злиття);
- публічний API бібліотеки, який споживачі можуть захотіти розширити → `interface`.

## 10. Кілька способів зрозуміти

| Модель | `interface` | `type` |
|---|---|---|
| **Що це** | оголошення нової іменованої сутності | нове ім'я для вже наявного типу |
| **Відкритість** | відкритий: можна доповнити ще одним оголошенням | закритий: оголошується рівно один раз |
| **Що описує** | лише форму об'єкта | будь-який тип |
| **Розширення** | `extends` з перевіркою сумісності | `&` без перевірки |

### Ключовий приклад: одна форма — чотири записи

Задача: тип «користувач з `id` і `name`, плюс адмін з `permissions`».

**Спосіб 1 — інтерфейси і `extends`.**

```ts
interface User {
  id: number;
  name: string;
}
interface Admin extends User {
  permissions: string[];
}
const a: Admin = { id: 1, name: "A", permissions: [] };
```

**Спосіб 2 — псевдоніми і `&`.**

```ts
type User = { id: number; name: string };
type Admin = User & { permissions: string[] };
const a: Admin = { id: 1, name: "A", permissions: [] };
```

**Спосіб 3 — злиття оголошень.** Технічно можна «доростити» один інтерфейс, але тоді `User` і `Admin` перестануть бути різними типами — це антиприклад:

```ts
interface User {
  id: number;
  name: string;
}
interface User {
  permissions?: string[];
}
const u: User = { id: 1, name: "U" };
```

**Спосіб 4 — дискримінантний union** (лише `type`), коли «адмін» — це стан, а не розширення:

```ts
type User =
  | { role: "user"; id: number; name: string }
  | { role: "admin"; id: number; name: string; permissions: string[] };
function perms(u: User) {
  return u.role === "admin" ? u.permissions : [];
}
```

Висновок: способи 1 і 2 еквівалентні за результатом; 1 дає ранню перевірку конфліктів; 4 — інша модель даних, яку інтерфейсом не виразити.

## 11. Типові помилки

| Помилка | Чому так | Як правильно |
|---|---|---|
| `interface X = A \| B` | інтерфейс не може бути union | `type X = A \| B` |
| Однакові імена інтерфейсів у різних частинах файлу | вони тихо зливаються | унікальні імена або `type` |
| Змінити тип властивості в `extends` на несумісний | `extends` вимагає підтипу | `Omit<Base, "id"> & { id: string }` |
| Конфлікт через `&` не помічено | поле стає `never` мовчки | `extends` або перевірка |
| Передати інтерфейс у `Record<string, unknown>` | у інтерфейсу немає неявного index signature | `type`, `object` або generic |
| `implements` union-типу | клас не може бути «або-або» | реалізувати конкретний член |
| Думати, що `implements` додає властивості класу | він лише перевіряє | оголосити властивості в класі |
| Злиття однойменних властивостей з різними типами | при злитті типи мусять збігатися | одне оголошення властивості |

## 12. Шпаргалка

- `type` — будь-який тип; `interface` — лише об'єктний.
- Розширення: `interface B extends A` (з перевіркою) / `type B = A & {...}` (без перевірки).
- Злиття: лише `interface`; методи стають перевантаженнями (пізніші вище); однойменні властивості мусять збігатися.
- `Record<string, unknown>` приймає об'єктний `type`, але не `interface`.
- `implements` — з будь-яким об'єктним типом, не з union.
- Інтерфейс показується за іменем і кешується компілятором.
- Евристика Handbook: `interface`, доки не потрібна можливість `type`.

---

## Задачі для закріплення

### Рівень 1. Що можна описати

**1.** Що скаже компілятор?

```ts
interface Name extends string {}
```

**2.** Що скаже компілятор?

```ts
type Pair = [string, number];
interface Point { x: number; y: number }
const p: Pair = ["a", 1];
const q: Point = { x: 1, y: 2 };
```

**3.** Чи сумісні інтерфейс і псевдонім з однаковою формою?

```ts
interface A { x: number }
type B = { x: number };
const a: A = { x: 1 };
const b: B = a;
const c: A = b;
```

**4.** Який тип має `r`?

```ts
interface Fn {
  (x: number): string;
}
declare const f: Fn;
const r = f(1);
```

**5.** Який тип має `r`?

```ts
interface Ctor {
  new (n: number): { n: number };
}
declare const C: Ctor;
const r = new C(1);
```

**6.** Що скаже компілятор?

```ts
interface G<T> { value: T }
const g: G = { value: 1 };
```

**7.** Який тип має `V`?

```ts
interface G<T = string> { value: T }
type V = G["value"];
```

**8.** Назвіть три види типів, які можна назвати через `type`, але не можна оголосити через `interface`.

**9.** Що означає «псевдонім не створює нового типу»?

**10.** Який тип має `K`?

```ts
interface User { id: number; name: string }
type K = keyof User;
```

### Рівень 2. Розширення

**11.** Що скаже компілятор?

```ts
interface A { id: number }
interface B extends A { id: string }
```

**12.** Що скаже компілятор?

```ts
interface A { id: number | string }
interface B extends A { id: number }
```

**13.** Який тип має `Id`?

```ts
type A = { id: number };
type B = A & { id: string };
type Id = B["id"];
```

**14.** Що скаже компілятор?

```ts
type A = { x: number };
interface B extends A { y: number }
const b: B = { x: 1, y: 2 };
```

**15.** Що скаже компілятор?

```ts
type U = { a: 1 } | { b: 2 };
interface I extends U {}
```

**16.** Що скаже компілятор?

```ts
type I = { a: number } & { b: string };
interface J extends I { c: boolean }
const j: J = { a: 1, b: "x", c: true };
```

**17.** Що скаже компілятор?

```ts
interface A { a: number }
interface B { b: string }
interface C extends A, B {}
const c: C = { a: 1 };
```

**18.** Який тип має `K`?

```ts
interface A { a: 1 }
interface B extends A { b: 2 }
interface C extends B { c: 3 }
type K = keyof C;
```

**19.** Що скаже компілятор?

```ts
type Base = { id: number; name: string };
type Patched = Omit<Base, "id"> & { id: string };
const p: Patched = { id: "x", name: "a" };
```

**20.** Чому `extends` вважають безпечнішим за `&` для композиції об’єктів?

### Рівень 3. Злиття оголошень

**21.** Що скаже компілятор?

```ts
interface C { a: number }
interface C { b: number }
const c: C = { a: 1, b: 2 };
```

**22.** Що скаже компілятор?

```ts
type C = { a: number };
type C = { b: number };
```

**23.** Що скаже компілятор?

```ts
interface C { a: number }
interface C { a: string }
```

**24.** Що скаже компілятор?

```ts
interface C { a: number }
interface C { a: number }
const c: C = { a: 1 };
```

**25.** Який тип має `a`?

```ts
interface P { f(x: string): 1 }
interface P { f(x: string): 2 }
declare const p: P;
const a = p.f("s");
```

**26.** Що скаже компілятор?

```ts
interface C { a: number }
const c: C = { a: 1 };
interface C { b: number }
```

**27.** Який тип має `v` (код у глобальному скрипті)?

```ts
interface Window {
  myFlag: boolean;
}
const v = window.myFlag;
```

**28.** Для чого на практиці використовують злиття інтерфейсів?

**29.** Чим небезпечне злиття інтерфейсів у звичайному коді?

**30.** Що скаже компілятор?

```ts
interface G<T> { a: T }
interface G<U> { b: U }
const g: G<number> = { a: 1, b: 2 };
```

### Рівень 4. Index signature, implements, класи

**31.** Що скаже компілятор?

```ts
interface I { a: string }
const i: I = { a: "x" };
const r: Record<string, string> = i;
```

**32.** Що скаже компілятор?

```ts
type T = { a: string };
const t: T = { a: "x" };
const r: Record<string, string> = t;
```

**33.** Що скаже компілятор?

```ts
interface I { a: string }
function log<T extends object>(o: T) {}
const i: I = { a: "x" };
log(i);
```

**34.** Що скаже компілятор?

```ts
interface Shape { area(): number }
class Sq implements Shape {
  area() { return "big"; }
}
```

**35.** Що скаже компілятор?

```ts
type Shape = { area(): number };
class Sq implements Shape {
  area() { return 4; }
}
```

**36.** Що скаже компілятор?

```ts
type S = { a: 1 } | { b: 2 };
class X implements S { a = 1 as const; }
```

**37.** Що скаже компілятор?

```ts
interface HasName { name: string }
class P implements HasName {}
```

**38.** Що скаже компілятор і який тип має параметр `n`?

```ts
interface HasName { name: string }
class P implements HasName {
  name = "x";
  greet(n) { return n; }
}
```

**39.** Що скаже компілятор?

```ts
class Point { x = 0; y = 0; }
interface P3 extends Point { z: number }
const p: P3 = { x: 1, y: 2, z: 3 };
```

**40.** Що виведе програма?

```ts
interface User { name: string }
type Admin = User & { level: number };
const a: Admin = { name: "A", level: 1 };
console.log(typeof a, Object.keys(a));
```

**41.** Що скаже компілятор?

```ts
interface User { name: string }
console.log(User);
```

**42.** Який тип має `r`?

```ts
interface A { a: number }
interface B { b: number }
type AB = A & B;
declare const ab: AB;
const r = ab;
```

**43.** Чому інтерфейс не можна присвоїти в `Record<string, unknown>`, а такий самий тип-літерал — можна?

### Рівень 5. Практика

**44.** Оголосіть інтерфейс `Repository<T>` з методами `get(id: string): T | undefined` і `save(item: T): void`, та клас `MemoryRepo<T>`, що його реалізує через `Map`.

**45.** Доповніть глобальний інтерфейс `Array<T>` методом `first(): T | undefined` (лише типи).

**46.** Опишіть інтерфейс `Admin`, що розширює `User = { id: number; name: string }` (це `type`) і додає `level: 1 | 2 | 3`.

**47.** Опишіть тип `ApiResult` — union успіху `{ ok: true; data: string }` і помилки `{ ok: false; code: number }`. Чому тут потрібен саме `type`?

**48.** Опишіть інтерфейс `Emitter` з перевантаженим методом `on`: для `"data"` колбек отримує `string`, для `"end"` — нічого.

**49.** Тип `Base = { id: number; tag: string }`. Отримайте тип, у якому `id` — рядок, а `tag` лишився, без конфлікту `never`.

**50.** Сформулюйте евристику вибору між `interface` і `type` з офіційного Handbook.

### Відповіді

1. Помилка `TS2840: An interface cannot extend a primitive type like 'string'. It can only extend other named object types.`
2. Компілюється без помилок
3. Компілюється без помилок
4. `string`
5. `{ n: number; }`
6. Помилка `TS2314: Generic type 'G<T>' requires 1 type argument(s).`
7. `string`
8. Наприклад: union (`A | B`), кортеж (`[A, B]`), умовний тип (`T extends U ? X : Y`); також mapped types, template literal types, синонім примітива
9. `type X = ...` лише дає ім’я наявному типовому виразу; з погляду компілятора `X` і його визначення — один і той самий тип
10. `"id" | "name"`
11. Помилка `TS2430: Interface 'B' incorrectly extends interface 'A'.`
12. Компілюється без помилок
13. `never`
14. Компілюється без помилок
15. Помилка `TS2312: An interface can only extend an object type or intersection of object types with statically known members.`
16. Компілюється без помилок
17. Помилка `TS2741: Property 'b' is missing in type '{ a: number; }' but required in type 'C'.`
18. `"a" | "c" | "b"`
19. Компілюється без помилок
20. `extends` перевіряє, що похідний тип — підтип базового, і повідомляє про конфлікт властивостей у місці оголошення; `&` мовчки робить тип конфліктної властивості `never`
21. Компілюється без помилок
22. Рядок 1: `TS2300: Duplicate identifier 'C'.`; рядок 2: `TS2300: Duplicate identifier 'C'.`
23. Помилка `TS2717: Subsequent property declarations must have the same type.  Property 'a' must be of type 'number', but here has type 'string'.`
24. Компілюється без помилок
25. `2`. При злитті методи стають перевантаженнями, і сигнатури з пізнішого оголошення стоять вище, тому для однакового аргументу перемагає друге оголошення
26. Помилка `TS2741: Property 'b' is missing in type '{ a: number; }' but required in type 'C'.`
27. `boolean`
28. Щоб доповнювати чужі типи: глобальні (`Window`, `Array`), бібліотечні через module augmentation (`Express.Request`, `ProcessEnv`), а також так TS сам додає нові методи стандартної бібліотеки в lib-файлах
29. Випадково однакове ім’я тихо поєднає два різні типи в один, і помилки про дублікат не буде
30. Рядок 1: `TS2428: All declarations of 'G' must have identical type parameters.`; рядок 2: `TS2428: All declarations of 'G' must have identical type parameters.`; рядок 3: `TS2314: Generic type 'G<T, U>' requires 2 type argument(s).`
31. Помилка `TS2322: Type 'I' is not assignable to type 'Record<string, string>'.`
32. Компілюється без помилок
33. Компілюється без помилок
34. Помилка `TS2416: Property 'area' in type 'Sq' is not assignable to the same property in base type 'Shape'.`
35. Компілюється без помилок
36. Помилка `TS2422: A class can only implement an object type or intersection of object types with statically known members.`
37. Помилка `TS2420: Class 'P' incorrectly implements interface 'HasName'.`
38. Помилка `TS7006: Parameter 'n' implicitly has an 'any' type.`; n: `any`. `implements` не дає контекстної типізації параметрам методів: параметр без анотації отримує неявний `any` (у strict — помилка TS7006)
39. Компілюється без помилок
40. `object [ 'name', 'level' ]`
41. Помилка `TS2693: 'User' only refers to a type, but is being used as a value here.`
42. `A & B`
43. Інтерфейс відкритий для злиття — його можуть доповнити властивістю будь-якого типу, тож TS не виводить для нього неявний index signature; закритий тип-літерал отримує неявний index signature
44. Один із розв’язків:

    ```ts
    interface Repository<T> {
      get(id: string): T | undefined;
      save(item: T): void;
    }
    class MemoryRepo<T extends { id: string }> implements Repository<T> {
      private items = new Map<string, T>();
      get(id: string) {
        return this.items.get(id);
      }
      save(item: T) {
        this.items.set(item.id, item);
      }
    }
    ```
45. Один із розв’язків:

    ```ts
    interface Array<T> {
      first(): T | undefined;
    }
    ```
46. Один із розв’язків:

    ```ts
    type User = { id: number; name: string };
    interface Admin extends User {
      level: 1 | 2 | 3;
    }
    ```
47. Один із розв’язків:

    ```ts
    type ApiResult = { ok: true; data: string } | { ok: false; code: number };
    ```
48. Один із розв’язків:

    ```ts
    interface Emitter {
      on(event: "data", cb: (chunk: string) => void): void;
      on(event: "end", cb: () => void): void;
    }
    ```
49. Один із розв’язків:

    ```ts
    type Base = { id: number; tag: string };
    type WithStringId = Omit<Base, "id"> & { id: string };
    ```
50. Використовувати `interface`, доки не знадобиться можливість, доступна лише в `type` (union, кортежі, mapped/conditional типи тощо)
