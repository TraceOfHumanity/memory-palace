# TypeScript: базові типи та type annotations

TypeScript — це JavaScript, до якого додано статичну систему типів. Типи перевіряються до запуску програми і повністю зникають у скомпільованому JS. Ця нотатка — фундамент: що таке тип, як TS його виводить, які є базові типи і де в їхній ієрархії верх і низ.

Пов'язані нотатки: [TypeScript — зміст](TypeScript%20—%20зміст.md), [objects-and-structural-typing.md](objects-and-structural-typing.md), [functions.md](functions.md), [union-and-intersection-types.md](union-and-intersection-types.md), [const-assertions.md](const-assertions.md), [narrowing-and-type-guards.md](narrowing-and-type-guards.md).

Під прикладами коду стоїть блок результатів: `ім'я: тип` — тип, який виводить компілятор; `✗ рядок N, TSxxxx` — помилка компілятора в рядку N блоку; `▶` — те, що програма друкує в консоль.

---

## 0. Що таке TypeScript насправді

### 0.1. Дві фази життя програми

У JavaScript є лише одна фаза — **виконання** (runtime). Значення мають типи (`typeof 5 === "number"`), але змінні — ні: змінна може сьогодні містити число, а завтра рядок. Про помилку на кшталт «`undefined` is not a function» ти дізнаєшся лише тоді, коли цей рядок реально виконається.

TypeScript додає другу фазу — **компіляцію** (compile time). Компілятор `tsc` читає код і робить три речі:

1. **Парсинг** — будує дерево синтаксису (AST) з коду разом з анотаціями.
2. **Перевірка типів** (type checking) — для кожного виразу обчислює тип і перевіряє, чи всі операції з ним допустимі.
3. **Генерація JS** (emit) — викидає з коду все, що стосується типів, і віддає звичайний JavaScript.

Найважливіший наслідок пункту 3 називається **type erasure** — стирання типів. Після компіляції від `: number` не лишається нічого. Типи не сповільнюють програму і не існують у рантаймі. Тому `if (x instanceof MyInterface)` неможливо написати: інтерфейсу в JS немає.

```ts
function add(a: number, b: number): number {
  return a + b;
}
add(1, 2);
add(1, "2");
```

```text
✗ рядок 5, TS2345: Argument of type 'string' is not assignable to parameter of type 'number'.
```

Ось що з цього генерує `tsc`. Помилка типів не заважає генерації: за замовчуванням JS створюється навіть з помилками (вимикається опцією `noEmitOnError`).

```js
function add(a, b) {
    return a + b;
}
add(1, 2);
add(1, "2");
```

### 0.2. Тип як множина значень

Найкорисніша ментальна модель для всього TypeScript: **тип — це множина значень**, які можна покласти у змінну цього типу.

| Тип | Множина значень |
|---|---|
| `boolean` | `{true, false}` — 2 елементи |
| `"red"` | `{"red"}` — 1 елемент (літеральний тип) |
| `number` | усі числа JS, включно з `NaN`, `Infinity` |
| `string` | усі рядки |
| `never` | порожня множина ∅ |
| `unknown` | усі значення JS взагалі |

З цієї моделі випливає все інше:

- «`A` можна присвоїти в `B`» (assignable) означає `A ⊆ B`: кожне значення з `A` є і в `B`. `"red"` можна присвоїти в `string`, бо `{"red"} ⊆ рядки`.
- Union `A | B` — це об'єднання множин `A ∪ B` (детально — [union-and-intersection-types.md](union-and-intersection-types.md)).
- Intersection `A & B` — перетин `A ∩ B`.
- `never` — порожня множина, тому вона підмножина будь-якої: `never` можна присвоїти куди завгодно.
- `unknown` — множина всього, тому в `unknown` можна присвоїти що завгодно, а з `unknown` нікуди (крім `unknown` і `any`).

### 0.3. Структурна типізація

TS порівнює типи за **формою**, а не за назвою. Якщо в об'єкта є всі потрібні властивості потрібних типів, він підходить, навіть якщо ніхто ніде не писав «цей об'єкт — `Point`». Це називається структурною типізацією (structural typing, «duck typing на етапі компіляції»). Детально — [objects-and-structural-typing.md](objects-and-structural-typing.md).

```ts
type Point = { x: number; y: number };
const p = { x: 1, y: 2, label: "A" };
const q: Point = p;
```

## 1. Синтаксис type annotation

Анотація пишеться через двокрапку **після** імені — змінної, параметра, властивості, а для функції після списку параметрів (тип повернення):

```ts
let age: number = 30;
const username: string = "Oleg";
let isActive: boolean = true;

function greet(name: string, times: number): string {
  return name.repeat(times);
}

const user: { name: string; age: number } = { name: "Ira", age: 25 };
```

Анотація — це **обіцянка**, яку компілятор перевіряє в обидва боки:

- кожне значення, яке ти присвоюєш, мусить їй відповідати;
- кожне використання змінної далі спирається на неї, а не на конкретне значення.

```ts
let total: number = 10;
total = "ten";
total.toUpperCase();
```

```text
✗ рядок 2, TS2322: Type 'string' is not assignable to type 'number'.
✗ рядок 3, TS2339: Property 'toUpperCase' does not exist on type 'number'.
```

## 2. Примітивні типи

TS не вигадує нових даних: його примітивні типи відповідають примітивам JS один до одного.

| Тип TS | `typeof` у JS | Приклад |
|---|---|---|
| `number` | `"number"` | `42`, `3.14`, `NaN`, `Infinity` |
| `string` | `"string"` | `"text"`, `` `a${b}` `` |
| `boolean` | `"boolean"` | `true`, `false` |
| `bigint` | `"bigint"` | `42n` (потребує `target` ≥ ES2020) |
| `symbol` | `"symbol"` | `Symbol("id")` |
| `undefined` | `"undefined"` | `undefined` |
| `null` | `"object"` (історична помилка JS) | `null` |

```ts
let n: number = 0x1f;
let s: string = `n = ${n}`;
let big: bigint = 10n ** 20n;
let sym: symbol = Symbol("id");
n = big;
```

```text
✗ рядок 5, TS2322: Type 'bigint' is not assignable to type 'number'.
```

`number` і `bigint` — різні типи, змішувати їх в арифметиці не можна (у JS це теж `TypeError`).

### 2.1. `string` проти `String`

Типи з великої літери (`String`, `Number`, `Boolean`) — це типи **об'єктів-обгорток** (`new String("a")`). Майже ніколи їх не пиши: примітив можна присвоїти в обгортку, а навпаки — ні.

```ts
let wrapper: String = "abc";
let primitive: string = wrapper;
```

```text
✗ рядок 2, TS2322: Type 'String' is not assignable to type 'string'.
```

### 2.2. Літеральні типи

Кожне конкретне значення примітива — теж тип: `"GET"`, `42`, `true`. Це множина з одного елемента. Самі по собі вони здаються дивними, але в union стають основою точних API:

```ts
let method: "GET" | "POST" = "GET";
method = "POST";
method = "PUT";
```

```text
✗ рядок 3, TS2322: Type '"PUT"' is not assignable to type '"GET" | "POST"'.
```

## 3. Type inference — тип виводиться сам

Якщо змінна ініціалізується значенням, анотація не потрібна: компілятор **виводить** (infers) тип із виразу.

```ts
let count = 42;
const title = "TS";
let flags = [true, false];
const user = { name: "Ira", age: 25 };
count = "many";
```

```text
count: number
title: "TS"
flags: boolean[]
user: { name: string; age: number; }
✗ рядок 5, TS2322: Type 'string' is not assignable to type 'number'.
```

### 3.1. `let` проти `const`: розширення (widening)

Чому `count` має тип `number`, а `title` — `"TS"`? Бо `const` не можна переприсвоїти: у ній назавжди буде саме `"TS"`, і тип це чесно відображає. У `let` пізніше можна покласти інше число, тому TS **розширює** літерал `42` до `number`. Повністю механізм розширення і як його вимкнути — у [const-assertions.md](const-assertions.md).

Зверни увагу: властивості об'єкта, оголошеного через `const`, теж розширюються (`name: string`, а не `"Ira"`), бо властивості об'єкта змінювані.

### 3.2. Найкращий спільний тип і контекстна типізація

Для масиву з різних елементів TS шукає тип, що охоплює всі (best common type) — зазвичай union:

```ts
const mixed = [1, "two", null];
```

```text
mixed: (string | number | null)[]
```

Протилежний напрям — **контекстна типізація**: тип виводиться не з значення, а з місця, куди воно потрапляє. Параметр колбека отримує тип, бо TS знає сигнатуру `map`:

```ts
const names = ["ann", "bob"];
const lengths = names.map((s) => s.length);
```

```text
lengths: number[]
```

### 3.3. Коли анотацію писати явно

- Змінна оголошується без значення: `let result: number;`.
- Виведений тип ширший, ніж треба (наприклад, потрібен union літералів).
- **Параметри функцій** — їх нема звідки вивести (якщо функція не є колбеком у контексті). Без анотації параметр отримує неявний `any`, і з `noImplicitAny` (входить у `strict`) це помилка.
- Тип повернення публічних функцій — як документація і захист від випадкової зміни.

```ts
function square(x) {
  return x * x;
}
```

```text
✗ рядок 1, TS7006: Parameter 'x' implicitly has an 'any' type.
```

## 4. Масиви

Два записи — абсолютно однакові за змістом:

```ts
const a: number[] = [1, 2, 3];
const b: Array<number> = [1, 2, 3];
const c: (number | string)[] = [1, "two"];
const d: number | string[] = "not an array";
a.push("4");
```

```text
✗ рядок 4, TS2322: Type 'string' is not assignable to type 'number | string[]'.
✗ рядок 5, TS2345: Argument of type 'string' is not assignable to parameter of type 'number'.
```

Дужки в `(number | string)[]` важливі: `number | string[]` — це «число **або** масив рядків».

Індексація масиву за замовчуванням повертає тип елемента, **без** `undefined`, навіть якщо індекс за межами — TS довіряє тобі:

```ts
const xs: number[] = [1, 2, 3];
const tenth = xs[10];
console.log(tenth);
```

```text
tenth: number
▶ undefined
```

Опція `noUncheckedIndexedAccess` робить індексацію чеснішою: `xs[10]` матиме тип `number | undefined`.

### 4.1. Readonly-масиви

```ts
const frozen: readonly number[] = [1, 2, 3];
const same: ReadonlyArray<number> = frozen;
frozen.push(4);
frozen[0] = 9;
const copy = frozen.map((x) => x * 2);
```

```text
copy: number[]
✗ рядок 3, TS2339: Property 'push' does not exist on type 'readonly number[]'.
✗ рядок 4, TS2542: Index signature in type 'readonly number[]' only permits reading.
```

`readonly number[]` прибирає з типу методи, що змінюють масив (`push`, `pop`, `splice`, `sort`…). У рантаймі це звичайний масив — захист лише на етапі компіляції.

## 5. Tuples — кортежі

Tuple — масив, у якого відомі **довжина** і тип **кожної позиції**. Такого поняття в JS немає, це лише домовленість, яку TS робить перевірюваною.

```ts
let point: [number, number] = [10, 20];
let response: [number, string] = [200, "OK"];
point = [1, 2, 3];
response = ["OK", 200];
const len = response.length;
```

```text
len: 2
✗ рядок 3, TS2322: Type '[number, number, number]' is not assignable to type '[number, number]'.
✗ рядок 4, TS2322: Type 'string' is not assignable to type 'number'.
✗ рядок 4, TS2322: Type 'number' is not assignable to type 'string'.
```

Зверни увагу на `length`: у кортежу це не `number`, а літерал `2`.

### 5.1. Розширені можливості кортежів

```ts
type Named = [x: number, y: number];
type WithOptional = [string, number?];
type WithRest = [string, ...number[]];
type ReadonlyPair = readonly [string, number];

const a: WithOptional = ["a"];
const b: WithRest = ["sum", 1, 2, 3];
const optLen = a.length;
const pair: ReadonlyPair = ["k", 1];
pair[0] = "z";
```

```text
optLen: 1 | 2
✗ рядок 10, TS2540: Cannot assign to '0' because it is a read-only property.
```

- **Іменовані елементи** (`[x: number, y: number]`) нічого не змінюють у перевірці, лише покращують підказки в редакторі.
- **Необов'язковий елемент** (`number?`) — лише в кінці; довжина стає union `1 | 2`.
- **Rest-елемент** (`...number[]`) — «скільки завгодно чисел далі».

### 5.2. Пастка: кортеж виводиться як масив

```ts
const pairGuess = ["x", 1];
const pairFixed: [string, number] = ["x", 1];
const pairConst = ["x", 1] as const;
```

```text
pairGuess: (string | number)[]
pairFixed: [string, number]
pairConst: readonly ["x", 1]
```

Без анотації TS бачить звичайний масив і виводить `(string | number)[]`. Щоб отримати кортеж — анотуй або використай `as const` ([const-assertions.md](const-assertions.md)).

Ще одна пастка: `push` на кортежі (не readonly) дозволений, бо кортеж — підтип масиву. Довжина в рантаймі стає 3, а тип усе ще каже 2. Тому кортежі варто робити `readonly`.

```ts
const t: [number, number] = [1, 2];
t.push(3);
console.log(t, t.length);
```

```text
▶ [ 1, 2, 3 ] 3
```

## 6. `any` — вимкнути перевірку

`any` означає: «не перевіряй це значення взагалі». Будь-яка операція з `any` дозволена, і результат теж `any`.

```ts
let anything: any = 42;
anything = "now a string";
const result = anything.foo.bar;
try {
  anything.nonExistentMethod();
} catch (err) {
  console.log((err as Error).message);
}
```

```text
result: any
▶ Uncaught TypeError: Cannot read properties of undefined (reading 'bar')
```

Три властивості, які роблять `any` небезпечним:

1. **Він заразний.** Результат будь-якої операції з `any` — теж `any`. Одна функція, що повертає `any`, вимикає перевірку в усьому коді, який користується її результатом.
2. **Він двобічний.** `any` можна присвоїти будь-куди і будь-що можна присвоїти в `any`. У моделі множин це не тип, а «вимикач» перевірки: він одночасно поводиться і як верх, і як низ ієрархії.
3. **Він тихий.** Там, де TS не може вивести тип, він може мовчки підставити `any` (неявний any). Опція `noImplicitAny` перетворює це на помилку.

```ts
const parsed = JSON.parse('{"a":1}');
const n: number = parsed;
const s: string = parsed;
```

```text
parsed: any
```

`JSON.parse` повертає `any`, тому `parsed` можна присвоїти і в `number`, і в `string` — компілятор не протестує. Це одне з найчастіших джерел «тихих» багів.

## 7. `unknown` — безпечна невідомість

`unknown` — справжній **верхній тип** (top type): у нього можна присвоїти що завгодно, але використовувати значення не можна, доки ти не **звузиш** його перевіркою ([narrowing-and-type-guards.md](narrowing-and-type-guards.md)).

```ts
let value: unknown = "could be anything";
value.toUpperCase();
const n: number = value;
if (typeof value === "string") {
  const upper = value.toUpperCase();
}
```

```text
upper: string
✗ рядок 2, TS18046: 'value' is of type 'unknown'.
✗ рядок 3, TS2322: Type 'unknown' is not assignable to type 'number'.
```

| | `any` | `unknown` |
|---|---|---|
| Присвоїти в нього будь-що | так | так |
| Присвоїти його в інший тип | так | лише в `unknown`/`any` |
| Викликати методи, читати властивості | так, без перевірки | лише після звуження |
| Безпечний | ні | так |

Правило: для даних невідомого походження (відповідь API, `JSON.parse`, `catch (e)`) бери `unknown` і перевіряй. У `strict`-режимі змінна в `catch` уже має тип `unknown` (опція `useUnknownInCatchVariables`).

```ts
try {
  throw new Error("boom");
} catch (e) {
  e.message;
  if (e instanceof Error) console.log(e.message);
}
```

```text
✗ рядок 4, TS18046: 'e' is of type 'unknown'.
```

## 8. `void` — «результату немає»

`void` пишуть як тип повернення функції, результат якої не має сенсу використовувати.

```ts
function log(message: string): void {
  console.log(message);
}
const r = log("hi");
```

```text
r: void
```

Тонкощі:

- У рантаймі така функція повертає `undefined`. Але `void` і `undefined` — різні типи: `void` означає «не покладайся на результат».
- Функцію, оголошену з `: void`, не можна змусити повернути значення (`return 5` — помилка).
- Але **тип функції** `() => void` дозволяє присвоїти функцію, яка щось повертає. Це зроблено навмисно, щоб працювали колбеки: `arr.forEach(x => list.push(x))` — `push` повертає число, а `forEach` чекає `void`.

```ts
function bad(): void {
  return 5;
}
type Callback = () => void;
const cb: Callback = () => 42;
const fromCb = cb();
const list: number[] = [];
[1, 2].forEach((x) => list.push(x));
```

```text
fromCb: void
✗ рядок 2, TS2322: Type 'number' is not assignable to type 'void'.
```

Детально про тип функцій — [functions.md](functions.md).

## 9. `never` — порожній тип

`never` — **нижній тип** (bottom type), порожня множина. Значення типу `never` не існує. Звідки він береться:

1. Функція, яка ніколи не завершується нормально (завжди кидає або нескінченний цикл).
2. Гілка коду, до якої неможливо дійти після звуження.
3. Неможливі комбінації типів: `string & number`.

```ts
function fail(message: string): never {
  throw new Error(message);
}
type Impossible = string & number;
type Absorbed = string | never;
function check(x: string | number) {
  if (typeof x === "string") return "s";
  if (typeof x === "number") return "n";
  const rest = x;
  return rest;
}
```

```text
Impossible: never
Absorbed: string
rest: never
```

Чому `string | never` — це просто `string`? Бо `A ∪ ∅ = A`. Тому `never` «зникає» з union — і це основа багатьох трюків з умовними типами ([conditional-types.md](conditional-types.md)).

### 9.1. Перевірка вичерпності (exhaustiveness)

Найкорисніше застосування `never`: змусити компілятор нагадати, що ти забув обробити новий варіант union.

```ts
type Shape =
  | { kind: "circle"; radius: number }
  | { kind: "square"; side: number }
  | { kind: "triangle"; base: number; height: number };

function area(shape: Shape): number {
  switch (shape.kind) {
    case "circle":
      return Math.PI * shape.radius ** 2;
    case "square":
      return shape.side ** 2;
    default:
      const unreachable: never = shape;
      return unreachable;
  }
}
```

```text
✗ рядок 13, TS2322: Type '{ kind: "triangle"; base: number; height: number; }' is not assignable to type 'never'.
```

Коли до `Shape` додали `triangle`, а в `switch` його не обробили, у гілці `default` залишився `triangle`, і присвоєння в `never` стало помилкою. Код просто так не компілюватиметься, поки ти не допишеш `case "triangle"`.

### 9.2. `void` проти `never`

| | `void` | `never` |
|---|---|---|
| Функція завершується? | так, просто без корисного значення | ніколи |
| Множина значень | `{undefined}` (умовно) | ∅ |
| Приклад | `console.log` | `throw`, `process.exit`, `while(true)` |

## 10. `object`, `{}` і `Object`

Три схожі записи — три різні множини:

```ts
let o1: object = { a: 1 };
o1 = [1, 2];
o1 = () => {};
o1 = 42;

let o2: {} = 42;
o2 = "text";
o2 = { a: 1 };
o2 = null;
o2 = undefined;

let o3: Object = "also fine";
```

```text
✗ рядок 4, TS2322: Type 'number' is not assignable to type 'object'.
✗ рядок 9, TS2322: Type 'null' is not assignable to type '{}'.
✗ рядок 10, TS2322: Type 'undefined' is not assignable to type '{}'.
```

- `object` (мала літера) — будь-яке **не-примітивне** значення: об'єкти, масиви, функції.
- `{}` — «будь-що, у чого можна читати властивості», тобто все, крім `null` і `undefined`. Назва вводить в оману: це **не** «порожній об'єкт».
- `Object` — тип інтерфейсу `Object.prototype`; поводиться майже як `{}`; на практиці не потрібен.

Якщо тобі потрібен «словник з довільними ключами», пиши `Record<string, unknown>` ([utility-types.md](utility-types.md)) або index signature ([objects-and-structural-typing.md](objects-and-structural-typing.md)). Якщо потрібен «будь-що, крім null/undefined» — `{}` або `NonNullable<unknown>`.

## 11. `null`, `undefined` і `strictNullChecks`

Без `strictNullChecks` (його вмикає `strict`) `null` і `undefined` можна присвоїти в будь-який тип — і це «помилка на мільярд доларів». Зі `strictNullChecks` це окремі типи, які треба явно додати в union:

```ts
let name: string = null;
function show(maybe: string | null) {
  maybe.length;
  const len = maybe?.length;
  const safe = maybe ?? "anon";
}
```

```text
len: number | undefined
safe: string
✗ рядок 1, TS2322: Type 'null' is not assignable to type 'string'.
✗ рядок 3, TS18047: 'maybe' is possibly 'null'.
```

Тут `maybe` — параметр, бо з локальною змінною `let maybe: string | null = null` TS одразу звузив би тип до `null` за присвоєнням (детально — [narrowing-and-type-guards.md](narrowing-and-type-guards.md)).

Інструменти роботи з nullable-значеннями:

- `?.` — optional chaining: якщо зліва `null`/`undefined`, вираз дає `undefined` замість падіння;
- `??` — nullish coalescing: значення за замовчуванням лише для `null`/`undefined` (на відміну від `||`, яке реагує ще й на `0`, `""`, `false`);
- `!` — non-null assertion: «повір, тут не null» (перевірки в рантаймі немає, детально — [type-assertions.md](type-assertions.md)).

Необов'язкова властивість `age?: number` має тип `number | undefined`. Різницю між «властивості немає» і «властивість є і дорівнює `undefined`» розглянуто в [objects-and-structural-typing.md](objects-and-structural-typing.md).

## 12. Ієрархія типів

Якщо зібрати все разом, отримаємо «решітку» типів: вгорі все, внизу ніщо.

```text
                    unknown            (усі значення)
          ┌────────┬──┴────┬─────────┬───────────┐
       {} (все, крім null/undefined)   null   undefined
   ┌──────┼────────┬────────┬────────┐
 string number  boolean   bigint   object ...
   │      │      ┌──┴──┐             │
 "a"     42    true  false        {x: number} ...
   └──────┴──────┴─────┴─────────────┘
                     never            (порожньо)
```

`any` у цій схемі не має місця: він не тип-множина, а вимикач перевірки.

Правило присвоєння: значення можна присвоїти «вгору» (з вужчого типу в ширший), але не «вниз» без перевірки або явного твердження.

```ts
const lit: "a" = "a";
const str: string = lit;
const top: unknown = str;
const back: string = top;
declare const nothing: never;
const anyType: number = nothing;
```

```text
✗ рядок 4, TS2322: Type 'unknown' is not assignable to type 'string'.
```

## 13. Кілька способів зрозуміти

| Модель | Що вона пояснює |
|---|---|
| **Тип — множина значень** | присвоюваність як `⊆`, union/intersection як `∪`/`∩`, `never` як ∅, `unknown` як «усе» |
| **Тип — контракт** | анотація обіцяє, що буде в змінній, і компілятор не дає порушити обіцянку ні при записі, ні при читанні |
| **TS — лінтер, який потім стирає себе** | у рантаймі немає типів, тому `instanceof Interface` неможливий, а `as` нічого не перевіряє |
| **Тип — інформація, яку знає компілятор** | `let x = 5` → `number`, бо далі туди можна покласти інше число; `const x = 5` → `5`, бо більше нічого там не буде |

### Ключовий приклад: чому `const a = [1, "x"]` — не кортеж

Задача: після `const pair = ["x", 1]` чому `pair[0].toUpperCase()` — помилка?

**Спосіб 1 — множини.** TS шукає мінімальний тип, що містить кожен елемент масиву: `string ∪ number`. Масив — це «скільки завгодно елементів цього типу», тому `(string | number)[]`. На позиції 0 може бути число, отже `.toUpperCase()` недоступний.

**Спосіб 2 — змінюваність.** `const` захищає лише змінну, але не вміст масиву: `pair[0] = 5` дозволено в JS. Тип мусить враховувати, що туди потім покладуть, тому позиції не фіксуються.

**Спосіб 3 — перевірка компілятором.**

```ts
const pair = ["x", 1];
pair[0].toUpperCase();
const fixed: [string, number] = ["x", 1];
fixed[0].toUpperCase();
const frozen = ["x", 1] as const;
frozen[0].toUpperCase();
```

```text
✗ рядок 2, TS2339: Property 'toUpperCase' does not exist on type 'string | number'.
```

**Спосіб 4 — звуження.** Якщо тип лишити як є, кожне використання доведеться захищати перевіркою:

```ts
const pair = ["x", 1];
const first = pair[0];
if (typeof first === "string") {
  const up = first.toUpperCase();
}
```

```text
up: string
```

Висновок: коли важливі позиції — кажи це компілятору анотацією кортежу або `as const`.

## 14. Типові помилки

| Помилка | Чому так | Як правильно |
|---|---|---|
| `let x: String` | `String` — тип об'єкта-обгортки | `string` |
| Надія, що типи перевіряються в рантаймі | типи стираються | валідація даних у рантаймі (`typeof`, бібліотеки на кшталт zod) |
| `any` для «не знаю, що прийде» | вимикає перевірку для всього ланцюжка | `unknown` + звуження |
| `{}` як «порожній об'єкт» | `{}` приймає навіть `42` | `Record<string, never>` або точний тип |
| `number \| string[]` замість `(number \| string)[]` | пріоритет `\|` нижчий за `[]` | дужки |
| Очікування кортежу від `const t = [1, "a"]` | виводиться масив union | анотація або `as const` |
| `xs[10]` вважається безпечним | індекс не перевіряється | `noUncheckedIndexedAccess` або перевірка `undefined` |
| Плутати `void` і `undefined` | `void` — «не використовуй результат» | `undefined`, якщо функція справді має повертати `undefined` як значення |
| Анотувати те, що чудово виводиться | шум і ризик розширити тип | анотувати параметри і межі модулів, решту — виводити |
| `JSON.parse(...)` присвоюється куди завгодно | повертає `any` | `const data: unknown = JSON.parse(...)` |

## 15. Шпаргалка

- Синтаксис: `ім'я: Тип`; функція: `(a: A, b: B): R`.
- Примітиви: `number`, `string`, `boolean`, `bigint`, `symbol`, `null`, `undefined`; літеральні типи `"a"`, `1`, `true`.
- Inference: `let` розширює літерал, `const` — ні; властивості об'єкта розширюються завжди.
- Масиви: `T[]` = `Array<T>`; `readonly T[]` = `ReadonlyArray<T>`.
- Кортежі: `[A, B]`, `[A, B?]`, `[A, ...B[]]`, `readonly [A, B]`, `[x: A]`.
- Верх: `unknown` (безпечний), вимикач: `any` (небезпечний), низ: `never`.
- `void` — не використовуй результат; `never` — результату не буде ніколи.
- `object` — не-примітив; `{}` — усе, крім `null`/`undefined`.
- `strictNullChecks`: `null`/`undefined` лише через явний union; інструменти: `?.`, `??`, `!`.

---

## Задачі для закріплення

### Рівень 1. Анотації і примітиви

**1.** Який тип має `a`?

```ts
const a = 5;
```

**2.** Який тип має `a`?

```ts
let a = 5;
```

**3.** Який тип має `flag`?

```ts
let flag = Math.random() > 0.5;
```

**4.** Що скаже компілятор?

```ts
let n: number = 5;
n = "five";
```

**5.** Що скаже компілятор?

```ts
let big: bigint = 10;
```

**6.** Що скаже компілятор?

```ts
const s: string = "abc";
s.toFixed(2);
```

**7.** Чи можна присвоїти примітив у тип-обгортку і навпаки?

```ts
const a: Number = 5;
const b: number = a;
```

**8.** Що виведе програма? (Помилку компілятора JS не зупиняє.)

```ts
function add(a: number, b: number) {
  return a + b;
}
console.log(add(1, "2" as any));
```

**9.** Що лишається від анотацій типів у скомпільованому JS?

**10.** Яке значення повертає `typeof null` у JS і який тип TS описує `null`?

### Рівень 2. Виведення типів і літерали

**11.** Який тип має `user`?

```ts
const user = { name: "Ira", age: 25 };
```

**12.** Який тип має `xs`?

```ts
const xs = [1, "a", true];
```

**13.** Який тип має `ys`?

```ts
const ys = [];
```

**14.** Який тип має `lens`?

```ts
const lens = ["a", "bb"].map((s) => s.length);
```

**15.** Який тип має `m`?

```ts
let m: "GET" | "POST" = "GET";
const copy = m;
```

**16.** Що скаже компілятор?

```ts
let m: "GET" | "POST" = "GET";
m = "PUT";
```

**17.** Який тип має `p`?

```ts
const p = ["x", 1];
```

**18.** Який тип має `t`?

```ts
const t = ["x", 1] as const;
```

**19.** Що скаже компілятор про параметр без анотації (режим strict)?

```ts
function twice(x) {
  return x * 2;
}
```

**20.** Який тип має функція `pick`?

```ts
function pick(flag: boolean) {
  return flag ? 1 : "one";
}
```

### Рівень 3. any, unknown, void, never

**21.** Який тип має `deep`?

```ts
const data: any = {};
const deep = data.a.b.c;
```

**22.** Що скаже компілятор?

```ts
const v: unknown = "x";
v.length;
```

**23.** Що скаже компілятор?

```ts
const v: unknown = 5;
const n: number = v;
```

**24.** Який тип має `v` всередині `if`?

```ts
const raw: unknown = "x";
if (typeof raw === "string") {
  const v = raw;
}
```

**25.** Що скаже компілятор?

```ts
function f(): void {
  return 1;
}
```

**26.** Що скаже компілятор?

```ts
const cb: () => void = () => 1;
const r = cb();
```

**27.** Що дає перетин несумісних примітивів?

```ts
type X = string & number;
```

**28.** Що лишиться від union з `never`?

```ts
type X = "a" | never | "b";
```

**29.** Який тип має `rest`?

```ts
function f(x: boolean) {
  if (x === true) return 1;
  if (x === false) return 2;
  const rest = x;
  return rest;
}
```

**30.** Що скаже компілятор (режим strict)?

```ts
try {
  JSON.parse("{");
} catch (e) {
  console.log(e.message);
}
```

### Рівень 4. Масиви, кортежі, object, null

**31.** Що скаже компілятор?

```ts
const xs: readonly number[] = [1, 2];
xs.push(3);
```

**32.** Який тип має `len`?

```ts
const t: [string, number, boolean?] = ["a", 1];
const len = t.length;
```

**33.** Що скаже компілятор?

```ts
const p: [number, number] = [1, 2, 3];
```

**34.** Що виведе програма?

```ts
const t: [number, number] = [1, 2];
t.push(3);
console.log(t.length);
```

**35.** Який тип має `x`?

```ts
const xs: number[] = [1, 2, 3];
const x = xs[100];
```

**36.** Який тип має `x` з опцією `noUncheckedIndexedAccess`?

```ts
const xs: number[] = [1, 2, 3];
const x = xs[100];
```

**37.** Які з присвоєнь — помилки?

```ts
let a: object = [1];
let b: object = 1;
let c: {} = 1;
let d: {} = null;
```

**38.** Який тип має `len`?

```ts
function f(s: string | null) {
  const len = s?.length;
  return len;
}
```

**39.** Що виведе програма?

```ts
function pick(x: number | null) {
  return [x || 10, x ?? 10];
}
console.log(pick(0), pick(null));
```

**40.** Що скаже компілятор?

```ts
function f(s: string | undefined) {
  return s.toUpperCase();
}
```

### Рівень 5. Практика

**41.** Напишіть тип `Rgb` — кортеж із трьох чисел з іменами `r`, `g`, `b`, який не можна змінювати.

**42.** Напишіть функцію `parseAge(input: unknown): number`, яка повертає число, якщо вхід — число або рядок з числом, а інакше кидає помилку. Без `any` і `as`.

**43.** Напишіть функцію `assertNever(x: never): never`, яка кидає помилку, і використайте її в `switch` по `"a" | "b"` так, щоб забутий `case` давав помилку компіляції.

**44.** Анотуйте змінну `config` так, щоб у `mode` можна було покласти лише `"dev"` або `"prod"`, а `port` був числом.

**45.** Напишіть функцію `first`, яка приймає `readonly string[]` і повертає `string | undefined` — чесно, з урахуванням порожнього масиву.

**46.** Напишіть функцію `safeJson(text: string): unknown`, яка повертає результат `JSON.parse` або `undefined` при синтаксичній помилці, не пропускаючи `any` назовні.

**47.** Напишіть тип `Entry` — кортеж «рядок-ключ і далі довільна кількість чисел».

**48.** Поясніть у термінах множин, чому `never` можна присвоїти в будь-який тип, а в `never` — нічого (крім `never`).

**49.** Чим `unknown` відрізняється від `any` з точки зору присвоєння в інший тип?

**50.** Навіщо `() => void` дозволяє функцію, що повертає значення, якщо `function f(): void { return 1 }` — помилка?

### Відповіді

1. `5`
2. `number`
3. `boolean`
4. Помилка `TS2322: Type 'string' is not assignable to type 'number'.`
5. Помилка `TS2322: Type 'number' is not assignable to type 'bigint'.`
6. Помилка `TS2551: Property 'toFixed' does not exist on type 'string'. Did you mean 'fixed'?`
7. Рядок 2: `TS2322: Type 'Number' is not assignable to type 'number'.`
8. `12`
9. Нічого: типи стираються (type erasure), JS-код ідентичний коду без анотацій
10. `"object"` (історична помилка JS); у TS це окремий тип `null`
11. `{ name: string; age: number; }`
12. `(string | number | boolean)[]`
13. `any[]`
14. `number[]`
15. `"GET"`
16. Помилка `TS2322: Type '"PUT"' is not assignable to type '"GET" | "POST"'.`
17. `(string | number)[]`
18. `readonly ["x", 1]`
19. Помилка `TS7006: Parameter 'x' implicitly has an 'any' type.`
20. `(flag: boolean) => 1 | "one"`
21. `any`
22. Помилка `TS18046: 'v' is of type 'unknown'.`
23. Помилка `TS2322: Type 'unknown' is not assignable to type 'number'.`
24. `string`
25. Помилка `TS2322: Type 'number' is not assignable to type 'void'.`
26. Компілюється без помилок; r: `void`
27. `never`
28. `"a" | "b"`
29. `never`
30. Помилка `TS18046: 'e' is of type 'unknown'.`
31. Помилка `TS2339: Property 'push' does not exist on type 'readonly number[]'.`
32. `2 | 3`
33. Помилка `TS2322: Type '[number, number, number]' is not assignable to type '[number, number]'.`
34. `3`
35. `number`
36. `number | undefined`
37. Рядок 2: `TS2322: Type 'number' is not assignable to type 'object'.`; рядок 4: `TS2322: Type 'null' is not assignable to type '{}'.`
38. `number | undefined`
39. `[ 10, 0 ] [ 10, 10 ]`
40. Помилка `TS18048: 's' is possibly 'undefined'.`
41. Один із розв’язків:

    ```ts
    type Rgb = readonly [r: number, g: number, b: number];
    ```
42. Один із розв’язків:

    ```ts
    function parseAge(input: unknown): number {
      if (typeof input === "number") return input;
      if (typeof input === "string" && input.trim() !== "" && !Number.isNaN(Number(input))) return Number(input);
      throw new Error("not an age");
    }
    ```
43. Один із розв’язків:

    ```ts
    function assertNever(x: never): never {
      throw new Error("Unexpected: " + x);
    }
    type AB = "a" | "b";
    function handle(v: AB): number {
      switch (v) {
        case "a":
          return 1;
        case "b":
          return 2;
        default:
          return assertNever(v);
      }
    }
    ```
44. Один із розв’язків:

    ```ts
    const config: { mode: "dev" | "prod"; port: number } = { mode: "dev", port: 3000 };
    ```
45. Один із розв’язків:

    ```ts
    function first(xs: readonly string[]): string | undefined {
      return xs.length > 0 ? xs[0] : undefined;
    }
    ```
46. Один із розв’язків:

    ```ts
    function safeJson(text: string): unknown {
      try {
        return JSON.parse(text);
      } catch {
        return undefined;
      }
    }
    ```
47. Один із розв’язків:

    ```ts
    type Entry = [key: string, ...values: number[]];
    ```
48. `never` — порожня множина, а порожня множина є підмножиною будь-якої; жодна непорожня множина не є підмножиною порожньої
49. `unknown` можна присвоїти лише в `unknown` або `any` (потрібне звуження), `any` — у будь-який тип без перевірки
50. Щоб можна було передавати колбеки на кшталт `x => arr.push(x)` у `forEach`; тип `() => void` означає «результат ігнорується», а оголошення `: void` — намір самої функції нічого не повертати
