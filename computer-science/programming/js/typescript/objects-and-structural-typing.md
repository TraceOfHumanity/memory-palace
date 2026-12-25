# TypeScript: об'єктні типи і структурна типізація

Об'єктний тип описує **форму** значення: які властивості в нього є, яких вони типів, чи обов'язкові, чи можна їх змінювати. TypeScript порівнює такі типи за формою, а не за назвою — це структурна типізація, і саме вона визначає, коли одне значення можна передати туди, де чекають інше.

Пов'язані нотатки: [TypeScript — зміст](TypeScript%20—%20зміст.md), [basic-types.md](basic-types.md), [interface-vs-type.md](interface-vs-type.md), [type-compatibility-and-variance.md](type-compatibility-and-variance.md), [utility-types.md](utility-types.md), [mapped-types.md](mapped-types.md).

Під прикладами коду стоїть блок результатів: `ім'я: тип` — тип, який виводить компілятор; `✗ рядок N, TSxxxx` — помилка компілятора в рядку N блоку; `▶` — те, що програма друкує в консоль.

---

## 1. Запис об'єктного типу

Об'єктний тип можна написати прямо на місці (анонімний тип-літерал) або дати йому ім'я через `type` чи `interface` (різницю — у [interface-vs-type.md](interface-vs-type.md)).

```ts
const a: { name: string; age: number } = { name: "Ira", age: 25 };

type User = {
  name: string;
  age: number;
};

interface Product {
  title: string;
  price: number;
}

const u: User = { name: "Oleg", age: 30 };
const p: Product = { title: "Pen", price: 10 };
```

Роздільником властивостей може бути `;` або `,` — різниці немає. Порядок властивостей не має значення.

## 2. Необов'язкові властивості `?`

```ts
type Profile = {
  name: string;
  bio?: string;
};

const p1: Profile = { name: "A" };
const p2: Profile = { name: "B", bio: "hi" };
function show(p: Profile) {
  const bio = p.bio;
  p.bio.length;
  const len = p.bio?.length ?? 0;
}
```

```text
bio: string | undefined
len: number
✗ рядок 10, TS18048: 'p.bio' is possibly 'undefined'.
```

`bio?: string` означає «властивості може не бути». Читаючи її, отримуєш `string | undefined`, тому перед використанням треба перевірити.

### 2.1. «Немає властивості» проти «є, але `undefined`»

У JS це різні стани: `"bio" in obj` дає `false` у першому випадку і `true` у другому. За замовчуванням TS їх не розрізняє: `bio?: string` дозволяє явно записати `bio: undefined`. Опція `exactOptionalPropertyTypes` робить перевірку точною:

```ts
type Profile = { name: string; bio?: string };
const ok: Profile = { name: "A" };
const bad: Profile = { name: "A", bio: undefined };
type Explicit = { name: string; bio?: string | undefined };
const fine: Explicit = { name: "A", bio: undefined };
```

```text
✗ рядок 3, TS2375: Type '{ name: string; bio: undefined; }' is not assignable to type 'Profile' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
```

```ts
const a = { name: "A" };
const b = { name: "B", bio: undefined };
console.log("bio" in a, "bio" in b, Object.keys(b));
```

```text
▶ false true [ 'name', 'bio' ]
```

### 2.2. Необов'язкова властивість проти `T | undefined`

```ts
type A = { x?: number };
type B = { x: number | undefined };
const a: A = {};
const b: B = {};
const b2: B = { x: undefined };
```

```text
✗ рядок 4, TS2741: Property 'x' is missing in type '{}' but required in type 'B'.
```

У `B` властивість **обов'язкова** — її треба написати, хоч би й зі значенням `undefined`.

## 3. `readonly` властивості

```ts
type Point = { readonly x: number; readonly y: number };
const pt: Point = { x: 1, y: 2 };
pt.x = 5;
```

```text
✗ рядок 3, TS2540: Cannot assign to 'x' because it is a read-only property.
```

Важливо розуміти три речі:

1. `readonly` — лише перевірка компілятора, у рантаймі властивість звичайна (на відміну від `Object.freeze`).
2. `readonly` **неглибокий**: якщо значення — об'єкт, його вміст можна змінювати.
3. `readonly` не гарантує незмінність, бо той самий об'єкт може бути доступний через інший, не-readonly тип.

```ts
type Box = { readonly inner: { value: number } };
const box: Box = { inner: { value: 1 } };
box.inner.value = 2;
type Mutable = { x: number };
const ro: { readonly x: number } = { x: 1 };
const alias: Mutable = ro;
alias.x = 99;
console.log(box.inner.value, ro.x);
```

```text
▶ 2 99
```

Останні рядки показують, що TS дозволяє присвоїти readonly-тип у звичайний — readonly не впливає на сумісність. Для глибокої незмінності див. `DeepReadonly` у [recursive-types.md](recursive-types.md).

## 4. Index signatures — словники

Коли ключі заздалегідь невідомі, а тип значень однаковий, використовують **index signature**:

```ts
type Scores = { [name: string]: number };
const scores: Scores = { ann: 5, bob: 3 };
scores.carl = 4;
scores.dan = "four";
const s = scores.zoe;
```

```text
s: number
✗ рядок 4, TS2322: Type 'string' is not assignable to type 'number'.
```

Ім'я в дужках (`name`) нічого не значить — лише для читабельності. Ключ може мати тип `string`, `number`, `symbol`, шаблонний рядок або їх union.

### 4.1. Правило узгодженості

Якщо є index signature `[k: string]: T`, **кожна** іменована властивість мусить бути сумісна з `T` — бо будь-яка властивість теж є рядковим ключем:

```ts
type Bad = {
  [key: string]: number;
  name: string;
};
type Good = {
  [key: string]: number | string;
  name: string;
  count: number;
};
```

```text
✗ рядок 3, TS2411: Property 'name' of type 'string' is not assignable to 'string' index type 'number'.
```

### 4.2. Числові ключі

У JS ключі об'єкта завжди рядки (або символи): `obj[1]` — це `obj["1"]`. Тому числовий index signature має бути сумісний з рядковим:

```ts
type Arrish = { [i: number]: string; length: number };
const like: Arrish = { 0: "a", 1: "b", length: 2 };
console.log(Object.keys(like), like[0]);
```

```text
▶ [ '0', '1', 'length' ] a
```

### 4.3. Шаблонні ключі

```ts
type DataAttrs = { [key: `data-${string}`]: string };
const attrs: DataAttrs = { "data-id": "7", "data-role": "btn" };
const bad: DataAttrs = { id: "7" };
```

```text
✗ рядок 3, TS2353: Object literal may only specify known properties, and 'id' does not exist in type 'DataAttrs'.
```

Детально про шаблонні типи — [template-literal-types.md](template-literal-types.md).

### 4.4. `Record` і index signature

`Record<string, number>` — це те саме, що `{ [k: string]: number }`. А `Record<"a" | "b", number>` — вже конкретні обов'язкові ключі `a` і `b`:

```ts
type R1 = Record<string, number>;
type R2 = Record<"a" | "b", number>;
const r: R2 = { a: 1 };
```

```text
R1: { [x: string]: number; }
R2: { a: number; b: number; }
✗ рядок 3, TS2741: Property 'b' is missing in type '{ a: number; }' but required in type 'R2'.
```

## 5. Структурна типізація

Головне правило: **тип `S` можна присвоїти в тип `T`, якщо в `S` є всі обов'язкові властивості `T` з сумісними типами**. Назви типів і місця оголошення не мають значення.

```ts
type Point2D = { x: number; y: number };
type Vector = { x: number; y: number };
type Point3D = { x: number; y: number; z: number };

const v: Vector = { x: 1, y: 2 };
const p: Point2D = v;
const p3: Point3D = { x: 1, y: 2, z: 3 };
const flat: Point2D = p3;
const deep: Point3D = flat;
```

```text
✗ рядок 9, TS2741: Property 'z' is missing in type 'Point2D' but required in type 'Point3D'.
```

- `Vector` і `Point2D` — це по суті один тип з двома іменами.
- `Point3D` можна присвоїти в `Point2D`: «зайва» властивість `z` не заважає — значення все одно вміє все, що треба від `Point2D`.
- Навпаки не можна: у `Point2D` немає `z`.

### 5.1. Чому так: модель множин

Тип `{ x: number; y: number }` — це множина **всіх** об'єктів, у яких є числові `x` і `y` (а інших властивостей — скільки завгодно). Об'єкт з `z` теж у цій множині. Отже `Point3D ⊆ Point2D`: **більше властивостей — вужча множина**. Це спочатку контрінтуїтивно: тип з більшою кількістю полів є **підтипом**.

| Тип | Вимоги | Множина |
|---|---|---|
| `{}` | жодних | майже все |
| `{ x: number }` | є `x` | ширша |
| `{ x: number; y: number }` | є `x` і `y` | вужча |
| `{ x: number; y: number; z: number }` | є `x`, `y`, `z` | ще вужча |

### 5.2. Номінальна типізація для порівняння

У Java чи C# (номінальна типізація) `Vector` і `Point2D` були б різними типами, бо мають різні імена. У TS — однаковими. Якщо потрібна номінальна поведінка (наприклад, щоб `UserId` не можна було сплутати з `OrderId`), використовують «бренди» — [branded-types.md](branded-types.md).

### 5.3. Класи теж структурні

```ts
class Cat {
  name = "Tom";
}
class Dog {
  name = "Rex";
}
const pet: Cat = new Dog();
const literal: Cat = { name: "Felix" };
```

Виняток — класи з `private`/`protected` або `#private` полями: такі поля роблять порівняння номінальним (детально — [classes.md](classes.md)).

## 6. Перевірка зайвих властивостей (excess property checking)

Якщо структурна типізація дозволяє зайві властивості, чому тут помилка?

```ts
type Point = { x: number; y: number };
const p: Point = { x: 1, y: 2, z: 3 };
const tmp = { x: 1, y: 2, z: 3 };
const q: Point = tmp;
```

```text
✗ рядок 2, TS2353: Object literal may only specify known properties, and 'z' does not exist in type 'Point'.
```

Це окрема перевірка, яка спрацьовує **лише для свіжих об'єктних літералів** (fresh object literal) — коли об'єкт пишеш прямо в місці присвоєння, передачі аргументу чи `return`. Логіка така: якщо ти щойно написав `z: 3` в об'єкті, який ніде більше не використовується і тип якого не має `z`, — це майже напевно помилка (друкарська помилка в імені, неправильний тип).

Коли об'єкт спочатку записаний у змінну, він втрачає «свіжість»: він міг бути створений для іншої мети, і зайві поля там легітимні.

### 6.1. Типова користь: друкарські помилки в необов'язкових полях

```ts
type Options = { color?: string; width?: number };
function draw(o: Options) {}
draw({ colour: "red" });
const opts = { colour: "red" };
draw(opts);
```

```text
✗ рядок 3, TS2561: Object literal may only specify known properties, but 'colour' does not exist in type 'Options'. Did you mean to write 'color'?
✗ рядок 5, TS2559: Type '{ colour: string; }' has no properties in common with type 'Options'.
```

Цікаво, що другий виклик теж помилка, але з іншої причини: у `opts` немає **жодної** спільної властивості з `Options`, а всі властивості `Options` необов'язкові. Такий тип називається **weak type**, і TS вимагає хоча б одного збігу (weak type detection).

### 6.2. Як обійти, коли зайві поля справді потрібні

```ts
type Point = { x: number; y: number };
const a: Point = { x: 1, y: 2, z: 3 } as Point;
type Open = { x: number; y: number; [extra: string]: unknown };
const b: Open = { x: 1, y: 2, z: 3 };
const raw = { x: 1, y: 2, z: 3 };
const c: Point = raw;
```

Найчесніший спосіб — описати тип, який дозволяє додаткові поля (index signature). `as` — найменш бажаний (детально — [type-assertions.md](type-assertions.md)).

### 6.3. Зайві властивості в union

```ts
type Circle = { kind: "circle"; radius: number };
type Square = { kind: "square"; side: number };
type Shape = Circle | Square;
const s: Shape = { kind: "circle", radius: 1, side: 2 };
```

```text
✗ рядок 4, TS2353: Object literal may only specify known properties, and 'side' does not exist in type 'Circle'.
```

Для union з дискримінантом TS перевіряє зайві властивості відносно відповідного варіанта.

## 7. Доступ до властивостей і `keyof`

Тип властивості можна отримати через **indexed access type** `T["key"]`, а список ключів — через `keyof T`:

```ts
type User = { id: number; name: string; tags: string[] };
type Id = User["id"];
type IdOrName = User["id" | "name"];
type Keys = keyof User;
type Tag = User["tags"][number];
```

```text
Id: number
IdOrName: string | number
Keys: "name" | "id" | "tags"
Tag: string
```

Детально — [typeof-and-keyof.md](typeof-and-keyof.md) та [indexed-access-types.md](indexed-access-types.md).

## 8. Вкладені і рекурсивні об'єктні типи

```ts
type Address = { city: string; zip: string };
type Person = {
  name: string;
  address: Address;
  friends: Person[];
};
const ann: Person = {
  name: "Ann",
  address: { city: "Kyiv", zip: "01001" },
  friends: [],
};
const city = ann.address.city;
```

```text
city: string
```

Тип може посилатися сам на себе (`friends: Person[]`) — так описують дерева, списки, JSON. Детально — [recursive-types.md](recursive-types.md).

## 9. Сигнатури методів і функцій у об'єктному типі

```ts
type Counter = {
  value: number;
  inc(): void;
  add: (n: number) => void;
};
const c: Counter = {
  value: 0,
  inc() {
    this.value++;
  },
  add(n) {
    this.value += n;
  },
};
```

`inc(): void` — **метод** (method shorthand), `add: (n: number) => void` — **властивість-функція**. Вони майже ідентичні, але під `strictFunctionTypes` перевіряються по-різному: параметри методів бівариантні, а властивостей-функцій — контраваріантні. Це тонкий момент, детально розібраний у [type-compatibility-and-variance.md](type-compatibility-and-variance.md).

Тип може мати і **сигнатуру виклику** (callable object) та **сигнатуру конструктора** — [functions.md](functions.md).

## 10. Об'єкти, що змінюються: як TS виводить тип після створення

TS виводить тип об'єкта в момент створення і далі не дає додавати нові властивості:

```ts
const user = { name: "Ann" };
user.age = 30;
const flexible: { name: string; age?: number } = { name: "Ann" };
flexible.age = 30;
```

```text
✗ рядок 2, TS2339: Property 'age' does not exist on type '{ name: string; }'.
```

Це відрізняється від JS, де об'єкт можна доповнювати будь-коли. Якщо поле з'явиться пізніше — опиши його заздалегідь як необов'язкове.

## 11. Spread, деструктуризація і типи

Spread `{ ...a, ...b }` дає тип, у якому властивості з `b` перекривають властивості з `a`:

```ts
const base = { id: 1, name: "A", active: true };
const patch = { name: 2 };
const merged = { ...base, ...patch };
const { id, ...rest } = base;
const r = rest;
```

```text
merged: { name: number; id: number; active: boolean; }
r: { name: string; active: boolean; }
```

Тонкий момент: необов'язкову властивість у spread TS вважає такою, що «може бути відсутня», а не «може бути `undefined`». Через це тип нижче каже `name: string`, хоча в рантаймі там може опинитися `undefined`. Опція `exactOptionalPropertyTypes` закриває цю дірку: вона забороняє явно передати `name: undefined`.

```ts
type User = { name: string; age: number };
function update(user: User, patch: { name?: string }) {
  const r = { ...user, ...patch };
  return r;
}
console.log(update({ name: "A", age: 1 }, { name: undefined }).name);
```

```text
r: { name: string; age: number; }
▶ undefined
```

Деструктуризацію з анотацією пишуть через двокрапку **після всього шаблону**, бо всередині шаблону `:` означає перейменування:

```ts
function greet({ name, age }: { name: string; age: number }) {
  return `${name} ${age}`;
}
function rename({ name: label }: { name: string }) {
  return label;
}
```

## 12. Кілька способів зрозуміти

| Модель | Що вона пояснює |
|---|---|
| **Тип — набір вимог** | об'єкт підходить, якщо задовольняє всі вимоги; зайві поля вимог не порушують |
| **Тип — множина об'єктів** | більше властивостей → менша множина → підтип; `{}` — майже все |
| **Duck typing на етапі компіляції** | «якщо крякає як качка» — важить лише наявність потрібних полів, а не ім'я класу |
| **Свіжість літерала** | щойно написаний літерал перевіряється суворіше, бо його не можна використати інакше |

### Ключовий приклад: чому один і той самий об'єкт то підходить, то ні

```ts
type Point = { x: number; y: number };
function len(p: Point) {
  return Math.hypot(p.x, p.y);
}
len({ x: 3, y: 4, z: 5 });
const v = { x: 3, y: 4, z: 5 };
len(v);
```

```text
✗ рядок 5, TS2353: Object literal may only specify known properties, and 'z' does not exist in type 'Point'.
```

**Спосіб 1 — правило свіжості.** Перший виклик — свіжий літерал, спрацьовує excess property check. У другому `v` — змінна, перевірка вимкнена, лишається звичайна структурна сумісність, а вона дозволяє зайві поля.

**Спосіб 2 — множини.** `{x, y, z}` ⊆ `Point`, тому присвоєння коректне з погляду теорії типів. Помилка в першому виклику — це не помилка сумісності, а лінтер-подібна евристика «ти, мабуть, помилився».

**Спосіб 3 — намір програміста.** У першому випадку `z` ніхто ніколи не прочитає: функція бачить лише `Point`, а іншого посилання на об'єкт немає. Значить, `z` написано даремно або з помилкою. У другому — `v.z` ще може знадобитися далі в коді.

**Спосіб 4 — як зробити обидва виклики однаковими.** Якщо `z` — легітимна частина даних, розшир тип: `type Point = { x: number; y: number; [k: string]: number }`. Тоді обидва виклики компілюються.

## 13. Типові помилки

| Помилка | Чому так | Як правильно |
|---|---|---|
| Думати, що `readonly` заморожує об'єкт | це лише compile-time і лише один рівень | `Object.freeze` у рантаймі, `DeepReadonly` в типах |
| `bio?: string` і `bio: string \| undefined` — одне й те саме | друге робить властивість обов'язковою | обирати свідомо; `exactOptionalPropertyTypes` для точності |
| Додавати властивість до вже створеного об'єкта | тип зафіксовано при створенні | описати поле заздалегідь як `?` |
| Index signature + іменоване поле іншого типу | усі поля мусять підпадати під signature | розширити тип значень signature |
| Очікувати помилку на зайве поле в змінній | excess check лише для свіжих літералів | бренди / точні типи / перевірка в рантаймі |
| `{ name: label }: string` у параметрах | `:` всередині шаблону — перейменування | `({ name }: { name: string })` |
| Вважати, що різні імена типів = різні типи | типізація структурна | бренди ([branded-types.md](branded-types.md)) |
| `scores.zoe` має тип `number` — значить є | index signature не гарантує наявність ключа | `noUncheckedIndexedAccess` або перевірка |

## 14. Шпаргалка

- `{ a: A; b?: B; readonly c: C }` — обов'язкова, необов'язкова, лише для читання.
- `{ [k: string]: V }` = `Record<string, V>`; іменовані поля мусять бути сумісні з `V`.
- Шаблонні ключі: `{ [k: \`data-${string}\`]: string }`.
- Сумісність: «є всі потрібні поля потрібних типів» — імена типів не важливі.
- Більше полів → підтип (вужча множина).
- Excess property check — лише для свіжих літералів; weak type — потрібен хоча б один спільний ключ.
- `T["k"]`, `keyof T`, `T["arr"][number]` — дістати тип частини.
- Spread: праві властивості перекривають ліві; анотація деструктуризації — після шаблону.

---

## Задачі для закріплення

### Рівень 1. Опис форми об’єкта

**1.** Що скаже компілятор?

```ts
type User = { name: string; age: number };
const u: User = { name: "Ann" };
```

**2.** Що скаже компілятор?

```ts
type User = { name: string; age?: number };
const u: User = { name: "Ann" };
```

**3.** Який тип має `a`?

```ts
function f(u: { name: string; age?: number }) {
  const a = u.age;
}
```

**4.** Що скаже компілятор?

```ts
type P = { readonly x: number };
const p: P = { x: 1 };
p.x = 2;
```

**5.** Що виведе програма?

```ts
type P = { readonly tags: string[] };
const p: P = { tags: [] };
p.tags.push("a");
console.log(p.tags);
```

**6.** Що скаже компілятор?

```ts
const user = { name: "Ann" };
user.email = "a@b.c";
```

**7.** Який тип має `user`?

```ts
const user = { name: "Ann", tags: ["a"], meta: { v: 1 } };
```

**8.** Що скаже компілятор?

```ts
type A = { x: number | undefined };
const a: A = {};
```

**9.** Що скаже компілятор з `exactOptionalPropertyTypes`?

```ts
type A = { x?: number };
const a: A = { x: undefined };
```

**10.** Чим відрізняються `x?: number` і `x: number | undefined`?

### Рівень 2. Index signatures і Record

**11.** Який тип має `v`?

```ts
type Dict = { [key: string]: number };
const d: Dict = {};
const v = d.anything;
```

**12.** Що скаже компілятор?

```ts
type Dict = {
  [key: string]: number;
  size: string;
};
```

**13.** Що скаже компілятор?

```ts
type Dict = {
  [key: string]: number | boolean;
  size: number;
  ok: boolean;
};
```

**14.** Що скаже компілятор?

```ts
const r: Record<"a" | "b", number> = { a: 1 };
```

**15.** Який тип має `R`?

```ts
type R = Record<"x" | "y", boolean>;
```

**16.** Що скаже компілятор?

```ts
type Attrs = { [k: `aria-${string}`]: string };
const a: Attrs = { "aria-label": "x", role: "btn" };
```

**17.** Що виведе програма?

```ts
const o: { [i: number]: string } = { 1: "a" };
console.log(Object.keys(o), typeof Object.keys(o)[0]);
```

**18.** Який тип має `v` з `noUncheckedIndexedAccess`?

```ts
type Dict = { [key: string]: number };
const d: Dict = {};
const v = d.x;
```

**19.** Який тип має `K`?

```ts
type Dict = { [key: string]: number };
type K = keyof Dict;
```

**20.** Чому `keyof { [k: string]: T }` дає `string | number`, а не просто `string`?

### Рівень 3. Структурна сумісність

**21.** Що скаже компілятор?

```ts
type A = { x: number };
type B = { x: number; y: number };
const b: B = { x: 1, y: 2 };
const a: A = b;
```

**22.** Що скаже компілятор?

```ts
type A = { x: number };
type B = { x: number; y: number };
const a: A = { x: 1 };
const b: B = a;
```

**23.** Що скаже компілятор?

```ts
class Cat { name = "Tom"; }
class Robot { name = "R2"; serial = 1; }
const c: Cat = new Robot();
```

**24.** Що скаже компілятор?

```ts
type A = { x: number };
const a: A = { x: 1, y: 2 };
```

**25.** Що скаже компілятор?

```ts
type A = { x: number };
const tmp = { x: 1, y: 2 };
const a: A = tmp;
```

**26.** Що скаже компілятор?

```ts
type Opts = { a?: number; b?: string };
const raw = { c: true };
const o: Opts = raw;
```

**27.** Що скаже компілятор?

```ts
type Opts = { a?: number; b?: string };
const raw = { a: 1, c: true };
const o: Opts = raw;
```

**28.** Що скаже компілятор?

```ts
function f(p: { x: number }) {}
f({ x: 1, y: 2 });
```

**29.** Що скаже компілятор?

```ts
type A = { readonly x: number };
type B = { x: number };
const a: A = { x: 1 };
const b: B = a;
```

**30.** Чому тип з більшою кількістю властивостей є підтипом, а не надтипом?

### Рівень 4. Доступ до частин, spread, деструктуризація

**31.** Який тип має `N`?

```ts
type User = { id: number; name: string };
type N = User["name"];
```

**32.** Який тип має `E`?

```ts
type Order = { items: { sku: string; qty: number }[] };
type E = Order["items"][number];
```

**33.** Який тип має `m`?

```ts
const a = { id: 1, name: "A" };
const b = { name: true };
const m = { ...a, ...b };
```

**34.** Який тип має `rest`?

```ts
const user = { id: 1, name: "A", age: 3 };
const { id, ...rest } = user;
const r = rest;
```

**35.** Що скаже компілятор?

```ts
function f({ name: string }) {
  return string;
}
```

**36.** Який тип має `fn`?

```ts
function fn({ x, y = 0 }: { x: number; y?: number }) {
  return x + y;
}
```

**37.** Який тип має `v`?

```ts
type T = { a: { b: { c: boolean[] } } };
type V = T["a"]["b"]["c"][0];
const v: V = true;
const w = v;
```

**38.** Що скаже компілятор?

```ts
type User = { id: number };
type X = User["email"];
```

**39.** Що виведе програма?

```ts
const a = { x: 1, y: 2 };
const b = { ...a, x: 10 };
const c = { x: 10, ...a };
console.log(b.x, c.x);
```

**40.** Що скаже компілятор і який тип матиме `c`?

```ts
const a = { x: 1, y: 2 };
const c = { x: "s", ...a };
```

### Рівень 5. Практика

**41.** Опишіть тип `Env` — словник змінних оточення: будь-які рядкові ключі, значення `string | undefined`, а ключ `NODE_ENV` обов’язковий і має значення `"development" | "production"`.

**42.** Опишіть тип `Tree` — вузол з числовим `value` і масивом дочірніх вузлів `children` того самого типу.

**43.** Напишіть функцію `pickXY`, яка приймає будь-який об’єкт з числовими `x` і `y` (і, можливо, іншими полями) і повертає новий об’єкт лише з `x` і `y`.

**44.** Опишіть тип `Settings`, у якого всі поля (`theme: string`, `fontSize: number`) необов’язкові і лише для читання.

**45.** Опишіть тип `Headers`, який дозволяє лише ключі вигляду `x-${string}` з рядковими значеннями.

**46.** Опишіть тип `Point` так, щоб літерал `{ x: 1, y: 2, label: "A" }` проходив перевірку, а `x` і `y` лишались обов’язковими числами.

**47.** Напишіть функцію `updateUser(user, patch)`, де `patch` може містити будь-яку підмножину полів `{ name: string; age: number }`, і функція повертає повний об’єкт.

**48.** Тип результату `updateUser` — `User`. Що виведе програма і чому це дірка в типах?

```ts
type User = { name: string; age: number };
function updateUser(user: User, patch: { name?: string }): User {
  return { ...user, ...patch };
}
const u = updateUser({ name: "A", age: 1 }, { name: undefined });
console.log(u.name);
```

**49.** Коли спрацьовує перевірка зайвих властивостей, а коли — ні?

**50.** Що таке weak type і яку додаткову перевірку TS робить для нього?

### Відповіді

1. Помилка `TS2741: Property 'age' is missing in type '{ name: string; }' but required in type 'User'.`
2. Компілюється без помилок
3. `number | undefined`
4. Помилка `TS2540: Cannot assign to 'x' because it is a read-only property.`
5. `[ 'a' ]`
6. Помилка `TS2339: Property 'email' does not exist on type '{ name: string; }'.`
7. `{ name: string; tags: string[]; meta: { v: number; }; }`
8. Помилка `TS2741: Property 'x' is missing in type '{}' but required in type 'A'.`
9. Помилка `TS2375: Type '{ x: undefined; }' is not assignable to type 'A' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.`
10. У першому властивість можна взагалі не писати; у другому вона обов’язкова, хоча значенням може бути `undefined`
11. `number`
12. Помилка `TS2411: Property 'size' of type 'string' is not assignable to 'string' index type 'number'.`
13. Компілюється без помилок
14. Помилка `TS2741: Property 'b' is missing in type '{ a: number; }' but required in type 'Record<"a" | "b", number>'.`
15. `{ x: boolean; y: boolean; }`
16. Помилка `TS2353: Object literal may only specify known properties, and 'role' does not exist in type 'Attrs'.`
17. `[ '1' ] string`
18. `number | undefined`
19. `string | number`
20. Бо в JS числові ключі перетворюються на рядки: `obj[1]` — те саме, що `obj["1"]`, тож рядковий index signature приймає і числа
21. Компілюється без помилок
22. Помилка `TS2741: Property 'y' is missing in type 'A' but required in type 'B'.`
23. Компілюється без помилок
24. Помилка `TS2353: Object literal may only specify known properties, and 'y' does not exist in type 'A'.`
25. Компілюється без помилок
26. Помилка `TS2559: Type '{ c: boolean; }' has no properties in common with type 'Opts'.`
27. Компілюється без помилок
28. Помилка `TS2353: Object literal may only specify known properties, and 'y' does not exist in type '{ x: number; }'.`
29. Компілюється без помилок
30. Кожна властивість — це додаткова вимога; більше вимог задовольняє менша кількість значень, тобто множина вужча
31. `string`
32. `{ sku: string; qty: number; }`
33. `{ name: boolean; id: number; }`
34. `{ name: string; age: number; }`
35. Помилка `TS7031: Binding element 'string' implicitly has an 'any' type.`
36. `({ x, y }: { x: number; y?: number; }) => number`
37. `true`
38. Помилка `TS2339: Property 'email' does not exist on type 'User'.`
39. TS повідомляє `TS2783: 'x' is specified more than once, so this usage will be overwritten.`, але JS однаково генерується. `10 1`
40. Помилка `TS2783: 'x' is specified more than once, so this usage will be overwritten.`; c: `{ x: number; y: number; }`
41. Один із розв’язків:

    ```ts
    type Env = {
      [key: string]: string | undefined;
      NODE_ENV: "development" | "production";
    };
    ```
42. Один із розв’язків:

    ```ts
    type Tree = { value: number; children: Tree[] };
    ```
43. Один із розв’язків:

    ```ts
    function pickXY(p: { x: number; y: number }): { x: number; y: number } {
      return { x: p.x, y: p.y };
    }
    ```
44. Один із розв’язків:

    ```ts
    type Settings = { readonly theme?: string; readonly fontSize?: number };
    ```
45. Один із розв’язків:

    ```ts
    type Headers = { [key: `x-${string}`]: string };
    ```
46. Один із розв’язків:

    ```ts
    type Point = { x: number; y: number; [extra: string]: unknown };
    ```
47. Один із розв’язків:

    ```ts
    type User = { name: string; age: number };
    function updateUser(user: User, patch: { name?: string; age?: number }): User {
      return { ...user, ...patch };
    }
    ```
48. `undefined`. Spread вважає необов’язкову властивість «можливо відсутньою», а не «можливо `undefined`», тому явний `name: undefined` перезаписує рядок; `exactOptionalPropertyTypes` забороняє такий патч
49. Лише для свіжого об’єктного літерала в місці присвоєння, передачі аргументу або return; для змінної чи результату виразу — ні
50. Тип, у якого всі властивості необов’язкові; TS вимагає, щоб присвоюване значення мало хоча б одну спільну з ним властивість
