# TypeScript: enums — перелічення

`enum` — набір іменованих констант: `Direction.Up`, `LogLevel.Error`. Це одна з небагатьох конструкцій TS, яка **існує в рантаймі**: компілятор генерує для неї справжній JS-об'єкт. Звідси й переваги (можна перебрати члени, є зворотне відображення), і недоліки (зайвий код, несумісність з інструментами, що лише стирають типи). Ця нотатка — про всі види enum, що вони генерують, де пастки і чим їх замінити.

Пов'язані нотатки: [TypeScript — зміст](TypeScript%20—%20зміст.md), [const-assertions.md](const-assertions.md), [union-and-intersection-types.md](union-and-intersection-types.md), [typeof-and-keyof.md](typeof-and-keyof.md), [tsconfig-and-strict.md](tsconfig-and-strict.md).

Під прикладами коду стоїть блок результатів: `ім'я: тип` — тип, який виводить компілятор; `✗ рядок N, TSxxxx` — помилка компілятора в рядку N блоку; `▶` — те, що програма друкує в консоль.

---

## 1. Числовий enum

```ts
enum Direction {
  Up,
  Down,
  Left,
  Right,
}
console.log(Direction.Up, Direction.Right);
const d: Direction = Direction.Left;
const t = Direction.Down;
```

```text
t: Direction.Down
▶ 0 3
```

Без явних значень члени отримують числа `0, 1, 2, …` за порядком. Можна задати початок або будь-які значення — наступні члени продовжують рахунок від попереднього:

```ts
enum Status {
  Active = 1,
  Paused,
  Stopped = 10,
  Archived,
}
console.log(Status.Paused, Status.Archived);
```

```text
▶ 2 11
```

### 1.1. Обчислювані й константні члени

Значення члена може бути **константним виразом** (літерал, посилання на інший член, арифметика, бітові операції) або **обчислюваним** (виклик функції тощо). Після обчислюваного члена наступний мусить мати явне значення — TS не знає, від чого рахувати.

```ts
enum Flags {
  None = 0,
  Read = 1 << 0,
  Write = 1 << 1,
  Exec = 1 << 2,
  All = Read | Write | Exec,
}
console.log(Flags.All, (Flags.Read | Flags.Write) & Flags.Write);
```

```text
▶ 7 2
```

```ts
enum Bad {
  A = "abc".length,
  B,
}
```

```text
✗ рядок 3, TS1061: Enum member must have initializer.
```

Бітові прапорці — один з небагатьох випадків, де числовий enum справді зручний.

## 2. Що генерується в рантаймі

`type` та `interface` зникають після компіляції. `enum` — ні:

```ts
enum Direction {
  Up,
  Down,
}
```

Згенерований JS:

```js
var Direction;
(function (Direction) {
    Direction[Direction["Up"] = 0] = "Up";
    Direction[Direction["Down"] = 1] = "Down";
})(Direction || (Direction = {}));
```

Рядок `Direction[Direction["Up"] = 0] = "Up"` робить два присвоєння одночасно: `Direction["Up"] = 0` (повертає `0`), а потім `Direction[0] = "Up"`. Тому числовий enum має **зворотне відображення** (reverse mapping) — з числа можна отримати ім'я:

```ts
enum Direction {
  Up,
  Down,
}
console.log(Direction[0], Direction[Direction.Down]);
console.log(Object.keys(Direction));
```

```text
▶ Up Down
▶ [ '0', '1', 'Up', 'Down' ]
```

Звідси пастка при переборі: `Object.keys` числового enum повертає **і числа, і імена**. Щоб отримати лише імена, фільтрують: `Object.keys(E).filter(k => isNaN(Number(k)))`.

Чому згенеровано `var` і IIFE? Щоб enum з тим самим ім'ям можна було оголосити кілька разів (enum теж підтримують злиття оголошень) — кожне оголошення доповнює той самий об'єкт.

## 3. Рядковий enum

```ts
enum LogLevel {
  Debug = "DEBUG",
  Info = "INFO",
  Error = "ERROR",
}
function log(level: LogLevel, msg: string) {
  return `[${level}] ${msg}`;
}
console.log(log(LogLevel.Error, "boom"));
console.log(Object.keys(LogLevel), Object.values(LogLevel));
```

```text
▶ [ERROR] boom
▶ [ 'Debug', 'Info', 'Error' ] [ 'DEBUG', 'INFO', 'ERROR' ]
```

Відмінності від числового:

- кожен член **мусить** мати явне значення (автоінкременту рядків немає);
- **немає** зворотного відображення;
- у логах і JSON видно осмислене значення `"ERROR"`, а не `2`.

```ts
enum LogLevel {
  Debug = "DEBUG",
  Error = "ERROR",
}
```

Згенерований JS:

```js
var LogLevel;
(function (LogLevel) {
    LogLevel["Debug"] = "DEBUG";
    LogLevel["Error"] = "ERROR";
})(LogLevel || (LogLevel = {}));
```

### 3.1. Рядкові enum номінальні

Важлива особливість: рядковий enum **не** приймає звичайний рядок, навіть якщо значення збігається:

```ts
enum LogLevel {
  Debug = "DEBUG",
  Error = "ERROR",
}
function log(level: LogLevel) {}
log(LogLevel.Debug);
log("DEBUG");
log("DEBUG" as LogLevel);
const s: string = LogLevel.Debug;
```

```text
✗ рядок 7, TS2345: Argument of type '"DEBUG"' is not assignable to parameter of type 'LogLevel'.
```

Тобто з enum у `string` присвоїти можна, а навпаки — ні. Це єдине місце в TS, де тип поводиться **номінально**: значення enum ідентифікується не формою (рядок `"DEBUG"`), а походженням. Іноді це плюс (неможливо випадково передати довільний рядок), іноді мінус (дані з API доводиться приводити через `as` чи мапити).

## 4. Пастка числових enum: довільні числа

Числовий enum історично був «іменованими числами» (як у C), тому TS досі дозволяє передати туди **будь-яке значення типу `number`**. Починаючи з TS 5.0 помилкою є лише числовий **літерал**, якого немає серед членів:

```ts
enum Direction {
  Up,
  Down,
}
function go(d: Direction) {
  return d;
}
go(Direction.Up);
go(999);
const fromApi: number = 999;
console.log(go(fromApi));
```

```text
✗ рядок 9, TS2345: Argument of type '999' is not assignable to parameter of type 'Direction'.
▶ 999
```

Значення типу `number` (з API, `parseInt`, обчислень) мовчки проходить, і в рантаймі в змінній «типу Direction» лежить `999`, якого в enum немає. Рядкові enum цієї проблеми не мають.

## 5. Enum як тип і як union

Кожен член enum — сам по собі тип (enum member type), а enum — union своїх членів. Тому працює звуження і перевірка вичерпності:

```ts
enum Shape {
  Circle = "circle",
  Square = "square",
}
type OnlyCircle = Shape.Circle;
function area(s: Shape) {
  switch (s) {
    case Shape.Circle:
      return 1;
    case Shape.Square:
      return 2;
    default:
      const n: never = s;
      return n;
  }
}
function narrow(s: Shape) {
  if (s === Shape.Circle) return;
  const rest = s;
}
```

```text
OnlyCircle: Shape.Circle
rest: Shape.Square
```

Щоб отримати union **імен** або **значень** enum, використовують `keyof typeof` і шаблонні типи:

```ts
enum LogLevel {
  Debug = "DEBUG",
  Error = "ERROR",
}
type Names = keyof typeof LogLevel;
type Values = `${LogLevel}`;
const fromString: `${LogLevel}` = "DEBUG";
```

```text
Names: "Debug" | "Error"
Values: "DEBUG" | "ERROR"
```

`typeof LogLevel` — тип **об'єкта** enum (у рантаймі це об'єкт), а `keyof` від нього — імена членів. `` `${LogLevel}` `` перетворює члени рядкового enum на їхні рядкові літерали — зручний спосіб приймати і enum, і звичайні рядки.

## 6. `const enum`

```ts
const enum Size {
  Small,
  Medium,
  Large,
}
const s = Size.Medium;
console.log(s);
```

```text
▶ 1
```

Згенерований JS:

```js
const s = 1;
console.log(s);
```

`const enum` не генерує об'єкта: кожне звернення `Size.Medium` компілятор **підставляє** прямо числом (інлайнить). Менше коду, але:

- немає об'єкта в рантаймі → не можна `Object.keys(Size)` чи `Size[1]`;
- інлайнінг потребує, щоб компілятор бачив оголошення. Інструменти, що компілюють файли поодинці (Babel, esbuild, SWC, `isolatedModules`), цього не можуть: з `isolatedModules` звернення до `const enum` з `.d.ts` чужої бібліотеки — помилка, а свої `const enum` поводяться як звичайні;
- тому документація TS радить не публікувати `const enum` у `.d.ts` бібліотек.

```ts
const enum Size {
  Small,
}
const keys = Object.keys(Size);
```

```text
✗ рядок 4, TS2475: 'const' enums can only be used in property or index access expressions or the right hand side of an import declaration or export assignment or type query.
```

## 7. `declare enum` і злиття

`declare enum` описує enum, який уже існує в рантаймі (наприклад, з іншого скрипту), — код не генерується. Звичайні enum можна оголошувати кількома частинами, але лише перша частина може не мати ініціалізатора першого члена:

```ts
enum Color {
  Red,
  Green,
}
enum Color {
  Blue = 2,
}
console.log(Color.Blue, Color[2]);
```

```text
▶ 2 Blue
```

## 8. Enum і сучасні інструменти: erasable syntax

Дедалі більше середовищ виконують TS простим **стиранням типів**, без справжньої компіляції:

- Node.js (з версії 22.18/23.6 за замовчуванням) запускає `.ts` файли напряму в режимі type stripping. Анотації просто вирізаються, а на `enum` Node кидає `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX`, бо enum треба **перетворити** в JS, а не вирізати.
- TS 5.8 додав опцію `erasableSyntaxOnly`, яка забороняє «нестираний» синтаксис: `enum`, `namespace` з кодом, parameter properties у конструкторі, `import x = require()`.

```ts
enum Mode {
  A,
}
```

```text
✗ рядок 1, TS1294: This syntax is not allowed when 'erasableSyntaxOnly' is enabled.
```

Це найвагоміший сучасний аргумент на користь альтернативи — `as const`-об'єкта.

## 9. Альтернатива: `as const`-об'єкт + union

```ts
const Direction = {
  Up: "up",
  Down: "down",
} as const;
type Direction = (typeof Direction)[keyof typeof Direction];

function go(d: Direction) {
  return d;
}
console.log(go(Direction.Up), go("down"));
```

```text
Direction: "up" | "down"
▶ up down
```

Одне ім'я `Direction` використано і як значення, і як тип — це легально, бо простори імен значень і типів у TS окремі. Виклик виглядає так само, як з enum (`Direction.Up`), але:

- це звичайний JS-об'єкт — працює з будь-яким інструментом;
- приймає і `Direction.Up`, і рядок `"up"` (структурно, без номінальності);
- немає пастки «будь-яке число».

Детально — [const-assertions.md](const-assertions.md).

## 10. Кілька способів зрозуміти

| Модель | Що вона пояснює |
|---|---|
| **Enum — об'єкт + тип** | одне оголошення створює і значення в рантаймі, і тип; тому `typeof E` і `keyof typeof E` |
| **Числовий enum — іменовані числа (як у C)** | автоінкремент, бітові прапорці, прийом будь-якого `number` |
| **Рядковий enum — номінальний тип** | звичайний рядок не підходить, навіть якщо значення те саме |
| **`const enum` — макрос** | звернення замінюються значенням під час компіляції, об'єкта немає |

### Ключовий приклад: рівні логування чотирма способами

**Спосіб 1 — числовий enum** (порівнювати рівні як числа):

```ts
enum Level {
  Debug,
  Info,
  Error,
}
const current = Level.Info;
const show = (l: Level) => l >= current;
console.log(show(Level.Debug), show(Level.Error), Level[Level.Error]);
```

```text
▶ false true Error
```

**Спосіб 2 — рядковий enum** (читабельно в логах):

```ts
enum Level {
  Debug = "debug",
  Info = "info",
  Error = "error",
}
console.log(`[${Level.Error}]`, Object.values(Level));
```

```text
▶ [error] [ 'debug', 'info', 'error' ]
```

**Спосіб 3 — `as const` + union** (стирається, приймає рядки):

```ts
const Level = { Debug: "debug", Info: "info", Error: "error" } as const;
type Level = (typeof Level)[keyof typeof Level];
const order: Record<Level, number> = { debug: 0, info: 1, error: 2 };
const show = (l: Level) => order[l] >= order[Level.Info];
console.log(show("debug"), show(Level.Error));
```

```text
▶ false true
```

**Спосіб 4 — просто union літералів** (найлегше, коли не потрібен об'єкт):

```ts
type Level = "debug" | "info" | "error";
const levels: readonly Level[] = ["debug", "info", "error"];
const ok: Level = "info";
const bad: Level = "warn";
```

```text
✗ рядок 4, TS2322: Type '"warn"' is not assignable to type 'Level'.
```

Висновок: числовий enum зручний для бітових прапорців і порівняння порядку; у більшості інших випадків union літералів або `as const`-об'єкт простіші й безпечніші.

## 11. Типові помилки

| Помилка | Чому так | Як правильно |
|---|---|---|
| `Object.keys` числового enum як список імен | є ще й числові ключі (зворотне відображення) | фільтрувати або рядковий enum |
| Покладатися, що змінна типу числового enum містить лише члени | будь-який `number` присвоюється | рядковий enum, union, валідація |
| Передати рядок у рядковий enum | рядкові enum номінальні | `` `${E}` ``, мапінг, union |
| `const enum` у бібліотеці | ламається з `isolatedModules` | звичайний enum або `as const` |
| Член після обчислюваного без значення | TS не знає, від чого рахувати | явне значення |
| Чекати, що `enum` стирається як типи | генерується об'єкт | union або `as const` для erasable-коду |
| Змішаний enum (числа і рядки) | плутанина без користі | один вид значень |

## 12. Шпаргалка

- `enum E { A, B }` → `0, 1`; `enum E { A = 1, B }` → `1, 2`.
- Числовий: зворотне відображення `E[0] === "A"`, приймає будь-який `number`.
- Рядковий: значення обов'язкові, номінальний, без зворотного відображення.
- `keyof typeof E` — імена; `` `${E}` `` — рядкові значення.
- `const enum` — інлайн без об'єкта; не для бібліотек.
- `erasableSyntaxOnly` / Node type stripping — `enum` заборонений.
- Альтернатива: `const E = {...} as const; type E = (typeof E)[keyof typeof E];`.

---

## Задачі для закріплення

### Рівень 1. Числові enum

**1.** Що виведе програма?

```ts
enum A { X, Y, Z }
console.log(A.X, A.Z);
```

**2.** Що виведе програма?

```ts
enum A { X = 5, Y, Z = 20, W }
console.log(A.Y, A.W);
```

**3.** Що виведе програма?

```ts
enum A { X, Y }
console.log(A[1], A[A.X]);
```

**4.** Що виведе програма?

```ts
enum A { X, Y }
console.log(Object.keys(A));
```

**5.** Що виведе програма?

```ts
enum A { X, Y }
console.log(Object.keys(A).filter((k) => isNaN(Number(k))));
```

**6.** Що виведе програма?

```ts
enum P { R = 1 << 0, W = 1 << 1, X = 1 << 2 }
const mask = P.R | P.X;
console.log(mask, (mask & P.W) !== 0, (mask & P.X) !== 0);
```

**7.** Що скаже компілятор?

```ts
enum A { X = "a".length, Y }
```

**8.** Що скаже компілятор?

```ts
enum A { X, Y }
function f(a: A) {}
f(7);
```

**9.** Що скаже компілятор?

```ts
enum A { X, Y }
function f(a: A) {}
const n: number = 7;
f(n);
```

**10.** Який тип має `v`?

```ts
enum A { X, Y }
const v = A.Y;
```

### Рівень 2. Рядкові enum

**11.** Що виведе програма?

```ts
enum L { D = "debug", E = "error" }
console.log(Object.keys(L), Object.values(L));
```

**12.** Що виведе програма?

```ts
enum L { D = "debug", E = "error" }
console.log((L as any)["debug"]);
```

**13.** Що скаже компілятор?

```ts
enum L { D = "debug", E }
```

**14.** Що скаже компілятор?

```ts
enum L { D = "debug" }
const l: L = "debug";
```

**15.** Що скаже компілятор?

```ts
enum L { D = "debug" }
const s: string = L.D;
```

**16.** Який тип має `N`?

```ts
enum L { D = "debug", E = "error" }
type N = keyof typeof L;
```

**17.** Який тип має `V`?

```ts
enum L { D = "debug", E = "error" }
type V = `${L}`;
```

**18.** Що скаже компілятор?

```ts
enum L { D = "debug", E = "error" }
const v: `${L}` = "error";
```

**19.** Що скаже компілятор?

```ts
enum A { X = "x" }
enum B { X = "x" }
const b: B = A.X;
```

**20.** Чому рядкові enum називають номінальними?

### Рівень 3. Enum як тип, звуження, вичерпність

**21.** Який тип має `r`?

```ts
enum S { A = "a", B = "b", C = "c" }
function f(s: S) {
  if (s === S.A) return;
  const r = s;
}
```

**22.** Що скаже компілятор?

```ts
enum S { A, B, C }
function f(s: S): string {
  switch (s) {
    case S.A:
      return "a";
    case S.B:
      return "b";
  }
}
```

**23.** Що скаже компілятор?

```ts
enum S { A = "a", B = "b" }
function f(s: S) {
  if (s === "a") return 1;
}
```

**24.** Який тип має `T1`?

```ts
enum S { A = "a", B = "b" }
type T1 = S.A;
```

**25.** Який тип має `O`?

```ts
enum S { A = "a", B = "b" }
type O = (typeof S)["B"];
```

**26.** Що виведе програма?

```ts
enum S { A = "a", B = "b" }
const m: Record<S, number> = { [S.A]: 1, [S.B]: 2 };
console.log(m);
```

**27.** Що скаже компілятор?

```ts
enum S { A = "a", B = "b" }
const m: Record<S, number> = { a: 1 };
```

**28.** Що виведе програма?

```ts
enum S { A, B }
const x = S.A;
console.log(x === 0, typeof x);
```

**29.** Що скаже компілятор?

```ts
enum S { A = 1, B = 2 }
const x = S.A + S.B;
const y: S = x;
```

**30.** Який тип має `x`?

```ts
enum S { A = 1, B = 2 }
const x = S.A + S.B;
```

### Рівень 4. const enum, злиття, erasable syntax

**31.** Що виведе програма?

```ts
const enum C { A = 3, B }
console.log(C.B);
```

**32.** Що скаже компілятор?

```ts
const enum C { A, B }
console.log(C[0]);
```

**33.** Що скаже компілятор?

```ts
const enum C { A, B }
const o = C;
```

**34.** Що виведе програма?

```ts
enum M { A }
enum M { B = 1 }
console.log(M.A, M.B, M[1]);
```

**35.** Що скаже компілятор?

```ts
enum M { A }
enum M { B }
```

**36.** Що скаже компілятор з `erasableSyntaxOnly`?

```ts
enum M { A }
```

**37.** Що скаже компілятор з `erasableSyntaxOnly`?

```ts
const M = { A: "a" } as const;
type M = (typeof M)[keyof typeof M];
```

**38.** Чому Node.js у режимі type stripping не підтримує `enum`?

**39.** Чим ризикує бібліотека, що експортує `const enum` у своїх `.d.ts`?

**40.** Чому згенерований код enum використовує `var` та IIFE `(function (E) {...})(E || (E = {}))`?

### Рівень 5. Практика

**41.** Замініть `enum Role { Admin = "admin", User = "user" }` на `as const`-об’єкт і однойменний тип-union значень.

**42.** Напишіть функцію `parseLevel(s: string): Level | undefined` для рядкового enum `Level { Low = "low", High = "high" }` без `as`.

**43.** Опишіть тип `LevelName` — union імен членів enum `Level { Low = 1, High = 2 }`.

**44.** Напишіть функцію `label(c: Color)` для `enum Color { Red = "red", Green = "green" }`, яка повертає назву українською через `Record`, щоб пропуск кольору давав помилку компіляції.

**45.** Напишіть функцію `hasFlag(mask, flag)` для enum бітових прапорців `Perm { Read = 1, Write = 2, Exec = 4 }`.

**46.** Опишіть тип `Accepts<E extends string>`, що приймає і члени рядкового enum, і відповідні рядкові літерали; перевірте на `enum Dir { Up = "up" }`.

**47.** Що виведе програма? (Перевірка, чи є значення членом числового enum.)

```ts
enum D { Up, Down }
const isD = (n: number): n is D => n in D;
console.log(isD(1), isD(5));
```

**48.** Коли числовий enum справді доречний?

**49.** Яку проблему має `Object.keys` для числового enum і як її обійти?

**50.** Чому одне ім’я можна використати і для `const Direction = {...}`, і для `type Direction = ...`?

### Відповіді

1. `0 2`
2. `6 21`
3. `Y X`
4. `[ '0', '1', 'X', 'Y' ]`
5. `[ 'X', 'Y' ]`
6. `5 false true`
7. Помилка `TS1061: Enum member must have initializer.`
8. Помилка `TS2345: Argument of type '7' is not assignable to parameter of type 'A'.`
9. Компілюється без помилок
10. `A.Y`
11. `[ 'D', 'E' ] [ 'debug', 'error' ]`
12. `undefined`
13. Помилка `TS1061: Enum member must have initializer.`
14. Помилка `TS2322: Type '"debug"' is not assignable to type 'L'.`
15. Компілюється без помилок
16. `"D" | "E"`
17. `"debug" | "error"`
18. Компілюється без помилок
19. Помилка `TS2322: Type 'A' is not assignable to type 'B'.`
20. Значення enum ідентифікується його походженням (членом конкретного enum), а не формою: рядок `"x"` або член іншого enum з тим самим значенням не присвоюються
21. `S.B | S.C`
22. Помилка `TS2366: Function lacks ending return statement and return type does not include 'undefined'.`
23. Компілюється без помилок
24. `S.A`
25. `S.B`
26. `{ a: 1, b: 2 }`
27. Помилка `TS2741: Property '[S.B]' is missing in type '{ a: number; }' but required in type 'Record<S, number>'.`
28. `true number`
29. Компілюється без помилок
30. `number`
31. `4`
32. Помилка `TS2476: A const enum member can only be accessed using a string literal.`
33. Помилка `TS2475: 'const' enums can only be used in property or index access expressions or the right hand side of an import declaration or export assignment or type query.`
34. `0 1 B`
35. Помилка `TS2432: In an enum with multiple declarations, only one declaration can omit an initializer for its first enum element.`
36. Помилка `TS1294: This syntax is not allowed when 'erasableSyntaxOnly' is enabled.`
37. Компілюється без помилок
38. Type stripping лише вирізає синтаксис типів, а `enum` треба перетворити на JS-об’єкт — це генерація коду, якої в цьому режимі немає
39. Споживачі з `isolatedModules` (Babel, esbuild, SWC, Vite) отримають помилку доступу до ambient const enum, бо інструмент не бачить значень з іншого файлу і не може їх підставити
40. Щоб кілька оголошень одного enum (злиття) доповнювали той самий об’єкт, а не створювали новий
41. Один із розв’язків:

    ```ts
    const Role = { Admin: "admin", User: "user" } as const;
    type Role = (typeof Role)[keyof typeof Role];
    ```
42. Один із розв’язків:

    ```ts
    enum Level {
      Low = "low",
      High = "high",
    }
    function parseLevel(s: string): Level | undefined {
      return Object.values(Level).find((v) => v === s);
    }
    ```
43. Один із розв’язків:

    ```ts
    enum Level {
      Low = 1,
      High = 2,
    }
    type LevelName = keyof typeof Level;
    ```
44. Один із розв’язків:

    ```ts
    enum Color {
      Red = "red",
      Green = "green",
    }
    const names: Record<Color, string> = { [Color.Red]: "червоний", [Color.Green]: "зелений" };
    function label(c: Color) {
      return names[c];
    }
    ```
45. Один із розв’язків:

    ```ts
    enum Perm {
      Read = 1,
      Write = 2,
      Exec = 4,
    }
    function hasFlag(mask: number, flag: Perm): boolean {
      return (mask & flag) === flag;
    }
    ```
46. Один із розв’язків:

    ```ts
    type Accepts<E extends string> = E | `${E}`;
    enum Dir {
      Up = "up",
    }
    ```
47. `true false`
48. Для бітових прапорців і коли важливий порядок/порівняння значень (рівні, пріоритети), а також коли потрібне зворотне відображення число → ім’я
49. Через зворотне відображення серед ключів є і імена, і рядки з числами (`"0"`, `"1"`); треба відфільтрувати числові ключі, наприклад `isNaN(Number(k))`
50. Значення і типи живуть в окремих просторах імен; TS за контекстом розуміє, яке з двох оголошень мається на увазі
