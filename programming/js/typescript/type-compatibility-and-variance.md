# TypeScript: сумісність типів і варіантність

**Сумісність** (assignability) відповідає на питання «чи можна значення типу `S` покласти туди, де чекають `T`». Для простих типів відповідь інтуїтивна, але для generic-типів і функцій є правила, які на перший погляд дивні: масив котів — це масив тварин, а функція, що приймає тварин, — це функція, що приймає котів, але не навпаки. Ці правила називаються **варіантністю**. Ця нотатка пояснює їх і показує, де TS свідомо поступається безпекою заради зручності.

Пов'язані нотатки: [TypeScript — зміст](TypeScript%20—%20зміст.md), [objects-and-structural-typing.md](objects-and-structural-typing.md), [functions.md](functions.md), [generics.md](generics.md), [infer.md](infer.md), [classes.md](classes.md), [tsconfig-and-strict.md](tsconfig-and-strict.md).

Під прикладами коду стоїть блок результатів: `ім'я: тип` — тип, який виводить компілятор; `✗ рядок N, TSxxxx` — помилка компілятора в рядку N блоку; `▶` — те, що програма друкує в консоль.

---

## 1. Підтип і присвоюваність

`S` — **підтип** `T` (пишуть `S <: T`), якщо кожне значення `S` є допустимим значенням `T`. У моделі множин — `S ⊆ T`. Присвоєння `const t: T = s` дозволене, якщо `S` присвоюваний у `T`.

```ts
type Animal = { name: string };
type Cat = { name: string; meow(): void };
declare const cat: Cat;
const a: Animal = cat;
declare const animal: Animal;
const c: Cat = animal;
```

```text
✗ рядок 6, TS2741: Property 'meow' is missing in type 'Animal' but required in type 'Cat'.
```

`Cat <: Animal`: у кота є все, що є у тварини (структурна типізація, [objects-and-structural-typing.md](objects-and-structural-typing.md)).

Присвоюваність у TS трохи ширша за підтипізацію: вона враховує `any` (присвоюється в усе і все приймає), необов'язкові властивості, числові enum тощо. Для розуміння варіантності достатньо думати про `<:`.

## 2. Що таке варіантність

Нехай є generic-тип `F<T>`. Якщо `Cat <: Animal`, то яке співвідношення між `F<Cat>` і `F<Animal>`?

| Варіантність | Співвідношення | Інтуїція | Приклад |
|---|---|---|---|
| **Коваріантність** (covariant) | `F<Cat> <: F<Animal>` | «вихід»: тип лише віддається | `() => T`, `readonly T[]`, `Promise<T>` |
| **Контраваріантність** (contravariant) | `F<Animal> <: F<Cat>` | «вхід»: тип лише приймається | `(x: T) => void` |
| **Інваріантність** (invariant) | ні те, ні інше | і вхід, і вихід | `{ get(): T; set(x: T): void }` |
| **Біваріантність** (bivariant) | обидва напрями | небезпечне спрощення | параметри методів у TS |

Простий спосіб запам'ятати: **хто віддає — коваріантний, хто приймає — контраваріантний**.

## 3. Коваріантність результатів

```ts
type Animal = { name: string };
type Cat = Animal & { meow(): void };
type Producer<T> = () => T;
declare const makeCat: Producer<Cat>;
const makeAnimal: Producer<Animal> = makeCat;
declare const makeAny: Producer<Animal>;
const mustBeCat: Producer<Cat> = makeAny;
```

```text
✗ рядок 7, TS2322: Type 'Producer<Animal>' is not assignable to type 'Producer<Cat>'.
```

Якщо від тебе чекають «щось, що дає тварину», функція, яка дає кота, підходить: кіт — тварина.

## 4. Контраваріантність параметрів

```ts
type Animal = { name: string };
type Cat = Animal & { meow(): void };
type Handler<T> = (x: T) => void;
const handleAnimal: Handler<Animal> = (a) => console.log(a.name);
const handleCat: Handler<Cat> = (c) => c.meow();
const forCats: Handler<Cat> = handleAnimal;
const forAnimals: Handler<Animal> = handleCat;
```

```text
✗ рядок 7, TS2322: Type 'Handler<Cat>' is not assignable to type 'Handler<Animal>'.
```

Чому другий рядок небезпечний: `forAnimals` можуть викликати з будь-якою твариною, наприклад з собакою, а `handleCat` викличе `meow()`, якого в собаки немає.

```ts
type Animal = { name: string };
type Cat = Animal & { meow(): string };
const handleCat = (c: Cat) => c.meow();
const forAnimals = handleCat as (a: Animal) => string;
try {
  forAnimals({ name: "Rex" });
} catch (e) {
  console.log((e as Error).message);
}
```

```text
▶ c.meow is not a function
```

Контраваріантність параметрів функцій TS перевіряє під опцією **`strictFunctionTypes`** (входить у `strict`).

## 5. Біваріантність методів — свідомий компроміс

`strictFunctionTypes` стосується лише **властивостей-функцій** (`f: (x: T) => void`). Параметри **методів** (`f(x: T): void`) лишаються біваріантними навіть у strict-режимі:

```ts
type Animal = { name: string };
type Cat = Animal & { meow(): void };
type WithProp = { handle: (a: Animal) => void };
type WithMethod = { handle(a: Animal): void };
const catProp: { handle: (c: Cat) => void } = { handle: (c) => c.meow() };
const p: WithProp = catProp;
const m: WithMethod = catProp;
```

```text
✗ рядок 6, TS2322: Type '{ handle: (c: Cat) => void; }' is not assignable to type 'WithProp'.
```

Чому так: інакше зламалися б стандартні типи. Найвідоміший приклад — масиви. `Array<T>` має метод `push(...items: T[])` (вхід) і повертає `T` з індексації (вихід). Строго `Array<T>` був би інваріантним, і `Cat[]` не можна було б передати туди, де чекають `Animal[]`. Біваріантність методів робить масиви коваріантними — зручно, але небезпечно:

```ts
type Animal = { name: string };
type Cat = Animal & { meow(): string };
const cats: Cat[] = [{ name: "Tom", meow: () => "meow" }];
const animals: Animal[] = cats;
animals.push({ name: "Rex" });
try {
  cats.forEach((c) => console.log(c.meow()));
} catch (e) {
  console.log((e as Error).message);
}
```

```text
▶ meow
▶ c.meow is not a function
```

Компілятор не попередив, а в масиві «котів» опинився собака. Захист — приймати `readonly Animal[]`: у `ReadonlyArray` немає `push`, тож він справді коваріантний і безпечний.

```ts
type Animal = { name: string };
type Cat = Animal & { meow(): void };
declare const cats: Cat[];
function show(xs: readonly Animal[]) {
  xs.push({ name: "x" });
}
show(cats);
```

```text
✗ рядок 5, TS2339: Property 'push' does not exist on type 'readonly Animal[]'.
```

## 6. Інваріантність

Тип, у якому параметр використовується і на вхід, і на вихід (через властивості-функції), інваріантний:

```ts
type Animal = { name: string };
type Cat = Animal & { meow(): void };
type Box<T> = { get: () => T; set: (v: T) => void };
declare const catBox: Box<Cat>;
declare const animalBox: Box<Animal>;
const a: Box<Animal> = catBox;
const c: Box<Cat> = animalBox;
```

```text
✗ рядок 6, TS2322: Type 'Box<Cat>' is not assignable to type 'Box<Animal>'.
✗ рядок 7, TS2322: Type 'Box<Animal>' is not assignable to type 'Box<Cat>'.
```

Змінювані властивості (`{ value: T }`) TS для зручності вважає коваріантними — так само, як методи. Це ще одне місце, де правильність поступається практичності:

```ts
type Animal = { name: string };
type Cat = Animal & { meow(): void };
type Cell<T> = { value: T };
declare const catCell: Cell<Cat>;
const animalCell: Cell<Animal> = catCell;
animalCell.value = { name: "Rex" };
```

## 7. Явні анотації варіантності: `in` і `out` (TS 4.7)

Для параметрів типу в `type`/`interface`/`class` можна явно вказати варіантність:

- `out T` — коваріантний (лише вихід);
- `in T` — контраваріантний (лише вхід);
- `in out T` — інваріантний.

```ts
type Animal = { name: string };
type Cat = Animal & { meow(): void };
interface Getter<out T> {
  get(): T;
}
interface Setter<in T> {
  set(v: T): void;
}
interface Cell<in out T> {
  value: T;
}
declare const gc: Getter<Cat>;
const ga: Getter<Animal> = gc;
declare const sa: Setter<Animal>;
const sc: Setter<Cat> = sa;
declare const cc: Cell<Cat>;
const ca: Cell<Animal> = cc;
interface Wrong<out T> {
  set: (v: T) => void;
}
interface Quiet<out T> {
  set(v: T): void;
}
```

```text
✗ рядок 17, TS2322: Type 'Cell<Cat>' is not assignable to type 'Cell<Animal>'.
✗ рядок 18, TS2636: Type 'Wrong<sub-T>' is not assignable to type 'Wrong<super-T>' as implied by variance annotation.
```

Зверни увагу на `Quiet`: з **методом** `set(v: T)` помилки немає — параметри методів бівариантні (§5), тож `T` на вході методу не суперечить `out`. Помилку дає лише властивість-функція.

Навіщо:

1. **Перевірка наміру**: TS повідомить, якщо `out T` використовується на вході.
2. **Суворіша перевірка**: `in out` робить тип справді інваріантним, закриваючи «зручну» дірку змінюваних властивостей.
3. **Продуктивність**: TS не мусить обчислювати варіантність структурно для складних типів.

Анотації не змінюють поведінку для коректно описаних типів, а лише уточнюють її. Документація TS радить додавати їх лише тоді, коли варіантність справді важлива або коли виміряно прискорення перевірки.

## 8. Сумісність функцій: повна картина

Функція `S` присвоюється в тип функції `T`, якщо:

1. **Кількість параметрів**: у `S` не більше обов'язкових параметрів, ніж `T` передає. Менше — можна (зайві аргументи ігноруються).
2. **Типи параметрів**: контраваріантно (під `strictFunctionTypes`), бівариантно для методів.
3. **Результат**: коваріантно; будь-який результат присвоюється в `void`.
4. **Rest і необов'язкові параметри**: необов'язкові й обов'язкові параметри взаємозамінні (бівариантно за наявністю), rest-параметр зіставляється з будь-якою кількістю.
5. **`this`**: якщо в `T` описано `this`, він перевіряється.

```ts
type F = (a: string, b: number) => void;
const f1: F = (a) => {};
const f2: F = () => 42;
const f3: F = (a: string, b: number, c: boolean) => {};
const f4: F = (a?: string) => {};
const f5: F = (...xs: (string | number)[]) => {};
```

```text
✗ рядок 4, TS2322: Type '(a: string, b: number, c: boolean) => void' is not assignable to type 'F'.
```

### 8.1. Чому `forEach(x => ...)` працює

```ts
const xs = [1, 2, 3];
xs.forEach((x) => x * 2);
xs.forEach(() => {});
const total: number[] = [];
xs.forEach((x) => total.push(x));
```

`forEach` передає колбеку три аргументи `(value, index, array)` і чекає `void`. Колбек з одним параметром — менше параметрів (правило 1), а результат `push` (`number`) присвоюється в `void` (правило 3).

## 9. Сумісність інших типів

```ts
enum Color { Red, Green }
enum Size { S, M }
const n: number = Color.Red;
declare const someNumber: number;
const c: Color = someNumber;
const s: Size = Color.Red;
let u: unknown = 1;
let a: any = "x";
const num: number = a;
const num2: number = u;
const o: {} = 1;
const v: void = undefined;
```

```text
✗ рядок 6, TS2322: Type 'Color.Red' is not assignable to type 'Size'.
✗ рядок 10, TS2322: Type 'unknown' is not assignable to type 'number'.
```

- Числові enum і `number` сумісні в обидва боки; різні enum між собою — ні ([enums.md](enums.md)).
- `any` присвоюється в будь-що; `unknown` — лише в `unknown`/`any`.
- `undefined` присвоюється у `void`.

### 9.1. Приватні члени класів

Класи порівнюються структурно, але `private`/`protected` члени — номінально: вони сумісні, лише якщо походять з одного оголошення ([classes.md](classes.md), §2.2).

## 10. Кілька способів зрозуміти

| Модель | Що вона пояснює |
|---|---|
| **Принцип підстановки Лісков** | `S` можна підставити замість `T`, якщо все, що обіцяв `T`, виконується |
| **Вхід/вихід** | вихідні позиції коваріантні, вхідні — контраваріантні, обидві — інваріантні |
| **Стрілки «перевертаються»** | `Cat <: Animal` ⇒ `(Animal) => void <: (Cat) => void` — стрілка міняє напрям у параметрах |
| **Безпека проти зручності** | методи, масиви, змінювані властивості — свідомі дірки заради сумісності з JS-кодом |

### Ключовий приклад: обробник подій

Задача: є `type MouseEv = { x: number; y: number; button: number }`, а базова подія — `type Ev = { x: number; y: number }`. Які обробники можна передати в `onMouse(h: (e: MouseEv) => void)`?

**Спосіб 1 — міркування про вхід.** Обробник *приймає* подію, позиція параметра — вхідна. Отже, підходить обробник, що вміє приймати **ширший** тип: `(e: Ev) => void` прийме і `MouseEv`.

**Спосіб 2 — перевірка компілятором:**

```ts
type Ev = { x: number; y: number };
type MouseEv = Ev & { button: number };
type Ctrl = MouseEv & { ctrl: boolean };
declare function onMouse(h: (e: MouseEv) => void): void;
onMouse((e: Ev) => {});
onMouse((e: MouseEv) => {});
onMouse((e: Ctrl) => {});
onMouse(() => {});
```

```text
✗ рядок 7, TS2345: Argument of type '(e: Ctrl) => void' is not assignable to parameter of type '(e: MouseEv) => void'.
```

**Спосіб 3 — множини.** Обробник для `Ev` визначений на більшій множині подій, ніж потрібно (`MouseEv ⊂ Ev`), — його можна обмежити до `MouseEv`. Обробник для `Ctrl` визначений лише на підмножині, і для подій без `ctrl` він не визначений.

**Спосіб 4 — метод замість властивості послаблює перевірку:**

```ts
type Ev = { x: number; y: number };
type MouseEv = Ev & { button: number };
type Ctrl = MouseEv & { ctrl: boolean };
interface Target {
  onMouse(e: MouseEv): void;
}
const t: Target = { onMouse(e: Ctrl) {} };
```

Метод бівариантний — небезпечний обробник `Ctrl` пройшов. Тому для колбеків у публічних типах краще властивості-функції: `onMouse: (e: MouseEv) => void`.

## 11. Типові помилки

| Помилка | Чому так | Як правильно |
|---|---|---|
| Вважати, що `(c: Cat) => void` підходить як обробник тварин | параметри контраваріантні | приймати ширший тип |
| Передавати `Cat[]` як змінюваний `Animal[]` | масиви «коваріантні» небезпечно | параметр `readonly Animal[]` |
| Описувати колбеки методами в інтерфейсах | методи бівариантні | властивості-функції |
| Чекати помилку від змінюваної властивості `Cell<Cat>` → `Cell<Animal>` | TS вважає властивості коваріантними | `in out T` або функції get/set |
| `strictFunctionTypes: false` | вимикає контраваріантність параметрів | лишати `strict` |
| `(...args: unknown[]) => R` як «будь-яка функція» | конкретні параметри не підходять | `(...args: any[]) => R` або `never[]` |

```ts
type AnyFn1 = (...args: unknown[]) => unknown;
type AnyFn2 = (...args: never[]) => unknown;
const f = (n: number) => n;
const a: AnyFn1 = f;
const b: AnyFn2 = f;
```

```text
✗ рядок 4, TS2322: Type '(n: number) => number' is not assignable to type 'AnyFn1'.
```

`never[]` — безпечна альтернатива `any[]`: функцію з будь-якими параметрами можна присвоїти, бо `never` присвоюється в усе (контраваріантність «перевертає» нижній тип у верхній).

## 12. Шпаргалка

- `S <: T` ⇔ `S ⊆ T` ⇔ `S` присвоюється в `T`.
- Вихід (результат, `readonly`-масив, `Promise`) — коваріантно.
- Вхід (параметри властивостей-функцій) — контраваріантно під `strictFunctionTypes`.
- Вхід + вихід — інваріантно (крім «зручних» винятків).
- Методи і змінювані властивості — бівариантні/коваріантні (дірка заради сумісності).
- Масиви коваріантні небезпечно; приймай `readonly T[]`.
- `in T`, `out T`, `in out T` — явні анотації варіантності.
- «Будь-яка функція»: `(...args: never[]) => unknown` або `(...args: any[]) => any`.

---

## Задачі для закріплення

### Рівень 1. Підтипи і напрям присвоєння

**1.** Що скаже компілятор?

```ts
type Animal = { name: string };
type Cat = Animal & { meow(): void };
declare const c: Cat;
const a: Animal = c;
```

**2.** Що скаже компілятор?

```ts
type Animal = { name: string };
type Cat = Animal & { meow(): void };
declare const a: Animal;
const c: Cat = a;
```

**3.** Що скаже компілятор?

```ts
type Animal = { name: string };
type Cat = Animal & { meow(): void };
declare const cs: Cat[];
const as: Animal[] = cs;
```

**4.** Що скаже компілятор?

```ts
type Animal = { name: string };
type Cat = Animal & { meow(): void };
declare const p: Promise<Cat>;
const q: Promise<Animal> = p;
```

**5.** Що скаже компілятор?

```ts
type Animal = { name: string };
type Cat = Animal & { meow(): void };
declare const f: () => Cat;
const g: () => Animal = f;
```

**6.** Що скаже компілятор?

```ts
type Animal = { name: string };
type Cat = Animal & { meow(): void };
declare const f: () => Animal;
const g: () => Cat = f;
```

**7.** Що скаже компілятор?

```ts
type Animal = { name: string };
type Cat = Animal & { meow(): void };
declare const f: (a: Animal) => void;
const g: (c: Cat) => void = f;
```

**8.** Що скаже компілятор?

```ts
type Animal = { name: string };
type Cat = Animal & { meow(): void };
declare const f: (c: Cat) => void;
const g: (a: Animal) => void = f;
```

**9.** Що скаже компілятор з `strictFunctionTypes: false`?

```ts
type Animal = { name: string };
type Cat = Animal & { meow(): void };
declare const f: (c: Cat) => void;
const g: (a: Animal) => void = f;
```

**10.** Сформулюйте правило «вхід/вихід» для варіантності.

### Рівень 2. Методи, масиви, змінювані властивості

**11.** Що скаже компілятор?

```ts
type Animal = { name: string };
type Cat = Animal & { meow(): void };
type P = { h: (a: Animal) => void };
const x: P = { h: (c: Cat) => c.meow() };
```

**12.** Що скаже компілятор?

```ts
type Animal = { name: string };
type Cat = Animal & { meow(): void };
type M = { h(a: Animal): void };
const x: M = { h: (c: Cat) => c.meow() };
```

**13.** Що виведе програма?

```ts
type Animal = { name: string };
type Cat = Animal & { meow(): string };
const cats: Cat[] = [];
const animals: Animal[] = cats;
animals.push({ name: "Rex" });
console.log(cats.length, typeof (cats[0] as Partial<Cat>).meow);
```

**14.** Що скаже компілятор?

```ts
type Animal = { name: string };
type Cat = Animal & { meow(): void };
declare const cs: Cat[];
function f(xs: readonly Animal[]) {
  xs.push({ name: "x" });
}
f(cs);
```

**15.** Що скаже компілятор?

```ts
type Animal = { name: string };
type Cat = Animal & { meow(): void };
type Cell<T> = { value: T };
declare const c: Cell<Cat>;
const a: Cell<Animal> = c;
```

**16.** Що скаже компілятор?

```ts
type Animal = { name: string };
type Cat = Animal & { meow(): void };
type Box<T> = { get: () => T; set: (v: T) => void };
declare const c: Box<Cat>;
const a: Box<Animal> = c;
```

**17.** Що скаже компілятор?

```ts
type Animal = { name: string };
type Cat = Animal & { meow(): void };
type Box<T> = { get(): T; set(v: T): void };
declare const c: Box<Cat>;
const a: Box<Animal> = c;
```

**18.** Що скаже компілятор?

```ts
type Animal = { name: string };
type Cat = Animal & { meow(): void };
declare const m: Map<string, Cat>;
const a: Map<string, Animal> = m;
```

**19.** Що скаже компілятор?

```ts
type Animal = { name: string };
type Cat = Animal & { meow(): void };
declare const m: ReadonlyMap<string, Cat>;
const a: ReadonlyMap<string, Animal> = m;
```

**20.** Чому TS робить параметри методів бівариантними навіть у strict-режимі?

### Рівень 3. Анотації in/out

**21.** Що скаже компілятор?

```ts
type Animal = { name: string };
type Cat = Animal & { meow(): void };
interface G<out T> { get(): T }
declare const g: G<Cat>;
const a: G<Animal> = g;
```

**22.** Що скаже компілятор?

```ts
type Animal = { name: string };
type Cat = Animal & { meow(): void };
interface S<in T> { set(v: T): void }
declare const s: S<Cat>;
const a: S<Animal> = s;
```

**23.** Що скаже компілятор?

```ts
type Animal = { name: string };
type Cat = Animal & { meow(): void };
interface S<in T> { set(v: T): void }
declare const s: S<Animal>;
const c: S<Cat> = s;
```

**24.** Що скаже компілятор?

```ts
type Animal = { name: string };
type Cat = Animal & { meow(): void };
interface C<in out T> { value: T }
declare const c: C<Cat>;
const a: C<Animal> = c;
```

**25.** Що скаже компілятор?

```ts
interface W<out T> {
  set(v: T): void;
}
```

**26.** Що скаже компілятор?

```ts
interface W<out T> {
  set: (v: T) => void;
}
```

**27.** Що скаже компілятор?

```ts
interface W<in T> {
  get(): T;
}
```

**28.** Що скаже компілятор?

```ts
type F<out T> = () => T;
```

**29.** Що скаже компілятор?

```ts
type Animal = { name: string };
type Cat = Animal & { meow(): void };
class Box<out T> {
  constructor(private v: T) {}
  get() {
    return this.v;
  }
}
const b: Box<Animal> = new Box<Cat>({ name: "a", meow() {} });
```

**30.** Для чого потрібні анотації `in`/`out` на параметрах типу?

### Рівень 4. Сумісність функцій та інших типів

**31.** Що скаже компілятор?

```ts
type F = (a: string, b: number) => void;
const f: F = (a: string) => {};
```

**32.** Що скаже компілятор?

```ts
type F = (a: string) => void;
const f: F = (a: string, b: number) => {};
```

**33.** Що скаже компілятор?

```ts
type F = (a: string) => void;
const f: F = (a: string, b?: number) => {};
```

**34.** Що скаже компілятор?

```ts
type F = () => string;
const f: F = () => undefined;
```

**35.** Що скаже компілятор?

```ts
type F = (...xs: number[]) => void;
const f: F = (a: number, b: number) => {};
```

**36.** Що скаже компілятор?

```ts
const f = (n: number) => n;
const a: (...args: unknown[]) => unknown = f;
const b: (...args: never[]) => unknown = f;
```

**37.** Що скаже компілятор?

```ts
enum A { X }
enum B { X }
const b: B = A.X;
```

**38.** Що скаже компілятор?

```ts
let u: unknown = 1;
let a: any = 1;
const x: string = a;
const y: string = u;
```

**39.** Що скаже компілятор?

```ts
class P {
  private id = 1;
}
const p: P = { id: 1 };
```

**40.** Що скаже компілятор?

```ts
type F = (cb: (x: number) => void) => void;
const f: F = (cb: (x: number | string) => void) => {};
```

### Рівень 5. Практика

**41.** Опишіть тип `AnyFunction`, у який можна присвоїти будь-яку функцію, без використання `any`.

**42.** Виправте сигнатуру `printAll(xs: Animal[])` так, щоб у неї можна було безпечно передати `Cat[]`, але не можна було додати елемент.

**43.** Опишіть інтерфейс `EventTarget2` з обробником як властивістю-функцією, щоб обробник вужчої події не проходив.

**44.** Опишіть інваріантний generic `Ref<T>` з полем `current: T`, щоб `Ref<Cat>` не присвоювався в `Ref<Animal>`.

**45.** Опишіть `Comparator<T> = (a: T, b: T) => number` і покажіть, що компаратор для `Animal` підходить для сортування `Cat[]`.

**46.** Чому компаратор для `Animal` можна використати для сортування `Cat[]`?

**47.** Чому `(...args: never[]) => unknown` приймає будь-яку функцію?

**48.** Яка небезпека в тому, що `Cat[]` присвоюється в `Animal[]`?

**49.** Чому для публічних колбеків краще властивість-функція, ніж метод?

**50.** Що означає «будь-який результат присвоюється в `void`» на практиці?

### Відповіді

1. Компілюється без помилок
2. Помилка `TS2322: Type 'Animal' is not assignable to type 'Cat'.`
3. Компілюється без помилок
4. Компілюється без помилок
5. Компілюється без помилок
6. Помилка `TS2322: Type '() => Animal' is not assignable to type '() => Cat'.`
7. Компілюється без помилок
8. Помилка `TS2322: Type '(c: Cat) => void' is not assignable to type '(a: Animal) => void'.`
9. Компілюється без помилок
10. Позиції, у яких тип лише віддається (результат, readonly-дані), коваріантні; позиції, у яких тип лише приймається (параметри), контраваріантні; якщо і те, і те — інваріантні
11. Помилка `TS2322: Type '(c: Cat) => void' is not assignable to type '(a: Animal) => void'.`
12. Компілюється без помилок
13. `1 undefined`
14. Помилка `TS2339: Property 'push' does not exist on type 'readonly Animal[]'.`
15. Компілюється без помилок
16. Помилка `TS2322: Type 'Box<Cat>' is not assignable to type 'Box<Animal>'.`
17. Компілюється без помилок
18. Компілюється без помилок
19. Компілюється без помилок
20. Щоб стандартні типи на кшталт `Array<T>` (з методами, що приймають `T`) лишались коваріантними і `Cat[]` можна було передати як `Animal[]`; інакше величезна кількість наявного коду перестала б компілюватись
21. Компілюється без помилок
22. Помилка `TS2322: Type 'S<Cat>' is not assignable to type 'S<Animal>'.`
23. Компілюється без помилок
24. Помилка `TS2322: Type 'C<Cat>' is not assignable to type 'C<Animal>'.`
25. Компілюється без помилок. Параметр методу бівариантний, тому `T` у ньому не суперечить анотації `out`
26. Помилка `TS2636: Type 'W<sub-T>' is not assignable to type 'W<super-T>' as implied by variance annotation.`
27. Помилка `TS2636: Type 'W<super-T>' is not assignable to type 'W<sub-T>' as implied by variance annotation.`
28. Компілюється без помилок
29. Компілюється без помилок
30. Щоб явно задати і перевірити варіантність (TS повідомить, якщо `out T` вжито на вході), посилити перевірку (`in out` — справжня інваріантність) і пришвидшити перевірку складних типів
31. Компілюється без помилок
32. Помилка `TS2322: Type '(a: string, b: number) => void' is not assignable to type 'F'.`
33. Компілюється без помилок
34. Помилка `TS2322: Type 'undefined' is not assignable to type 'string'.`
35. Компілюється без помилок
36. Рядок 2: `TS2322: Type '(n: number) => number' is not assignable to type '(...args: unknown[]) => unknown'.`
37. Помилка `TS2322: Type 'A' is not assignable to type 'B'.`
38. Рядок 4: `TS2322: Type 'unknown' is not assignable to type 'string'.`
39. Помилка `TS2322: Type '{ id: number; }' is not assignable to type 'P'.`
40. Помилка `TS2322: Type '(cb: (x: number | string) => void) => void' is not assignable to type 'F'.`
41. Один із розв’язків:

    ```ts
    type AnyFunction = (...args: never[]) => unknown;
    ```
42. Один із розв’язків:

    ```ts
    type Animal = { name: string };
    type Cat = Animal & { meow(): void };
    function printAll(xs: readonly Animal[]) {
      for (const x of xs) console.log(x.name);
    }
    ```
43. Один із розв’язків:

    ```ts
    type Ev = { x: number };
    type Sub = Ev & { y: number };
    interface EventTarget2 {
      handler: (e: Ev) => void;
    }
    ```
44. Один із розв’язків:

    ```ts
    interface Ref<in out T> {
      current: T;
    }
    ```
45. Один із розв’язків:

    ```ts
    type Animal = { name: string };
    type Cat = Animal & { meow(): void };
    type Comparator<T> = (a: T, b: T) => number;
    const byName: Comparator<Animal> = (a, b) => a.name.localeCompare(b.name);
    declare const cats: Cat[];
    cats.sort(byName);
    ```
46. Параметри функцій контраваріантні: функція, що вміє порівнювати будь-яких тварин, тим паче вміє порівнювати котів
47. Через контраваріантність параметрів: функція підходить, якщо її параметри приймають `never`, а `never` присвоюється в будь-який тип
48. Через змінну типу `Animal[]` можна додати в масив будь-яку тварину (не кота), і код, що працює з початковим `Cat[]`, отримає некоректний елемент у рантаймі
49. Параметри властивостей-функцій перевіряються контраваріантно під `strictFunctionTypes`, а параметри методів — бівариантно, тобто небезпечні обробники проходять непомітно
50. Функцію, що щось повертає, можна передати туди, де чекають `() => void` — наприклад, `arr.forEach(x => list.push(x))`
