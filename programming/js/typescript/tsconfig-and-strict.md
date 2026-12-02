# TypeScript: `tsconfig.json`, strict-режим і ключові опції компілятора

`tsconfig.json` визначає, **які файли** входять у проєкт і **як** їх перевіряти та компілювати. Від опцій залежить майже все: чи `null` вважається окремим типом, чи параметри без типу — помилка, у який JS компілюється код, як розв'язуються імпорти. Ця нотатка пояснює структуру файлу, родину `strict`, додаткові перевірки і рекомендовані конфігурації.

Пов'язані нотатки: [TypeScript — зміст](TypeScript%20—%20зміст.md), [basic-types.md](basic-types.md), [modules-and-declaration-files.md](modules-and-declaration-files.md), [type-compatibility-and-variance.md](type-compatibility-and-variance.md), [enums.md](enums.md), [decorators.md](decorators.md).

Під прикладами коду стоїть блок результатів: `ім'я: тип` — тип, який виводить компілятор; `✗ рядок N, TSxxxx` — помилка компілятора в рядку N блоку; `▶` — те, що програма друкує в консоль. Якщо приклад перевірено з нестандартними опціями, вони названі в тексті поряд.

---

## 1. Структура файлу

```json
{
  "extends": "./tsconfig.base.json",
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "outDir": "dist"
  },
  "include": ["src"],
  "exclude": ["src/**/*.test.ts"],
  "references": [{ "path": "../shared" }]
}
```

| Поле | Що робить |
|---|---|
| `compilerOptions` | опції перевірки й генерації коду |
| `include` / `exclude` | glob-шаблони файлів проєкту (за замовчуванням `include` — усе, `exclude` — `node_modules`, `outDir`) |
| `files` | явний список файлів (рідко) |
| `extends` | успадкувати інший конфіг (зокрема пакет: `"@tsconfig/node22/tsconfig.json"`) |
| `references` | project references — залежність від інших TS-проєктів (§7) |

`exclude` лише прибирає файли з початкового набору. Якщо виключений файл **імпортує** інший файл проєкту, він усе одно потрапить у компіляцію.

Команди: `tsc` (за `tsconfig.json` у поточній теці), `tsc -p path`, `tsc --noEmit` (лише перевірка), `tsc --showConfig` (підсумковий конфіг з урахуванням `extends`), `tsc --init` (згенерувати шаблон).

## 2. `strict` — родина перевірок

`"strict": true` вмикає групу опцій. Нові опції, що з'являються в майбутніх версіях TS, теж додаються в `strict` — тому оновлення TS може дати нові помилки. Кожну з опцій можна вимкнути окремо (`"strict": true, "strictPropertyInitialization": false`).

| Опція | Що перевіряє |
|---|---|
| `noImplicitAny` | помилка, коли TS змушений вивести `any` (параметр без типу) |
| `strictNullChecks` | `null` і `undefined` — окремі типи, не входять в інші |
| `strictFunctionTypes` | контраваріантна перевірка параметрів функцій |
| `strictBindCallApply` | точні типи для `bind`, `call`, `apply` |
| `strictPropertyInitialization` | поля класу мусять бути ініціалізовані |
| `noImplicitThis` | помилка на `this` з неявним `any` |
| `useUnknownInCatchVariables` | змінна в `catch` має тип `unknown`, а не `any` |
| `alwaysStrict` | `"use strict"` у кожному файлі і парсинг у strict mode |
| `strictBuiltinIteratorReturn` (TS 5.6) | точніший тип результату вбудованих ітераторів |

### 2.1. `noImplicitAny`

```ts
function double(x) {
  return x * 2;
}
const r = double("oops");
```

```text
r: number
```

Без опції параметр мовчки отримує `any`, і `double("oops")` компілюється. Під `strict`:

```ts
function double(x) {
  return x * 2;
}
```

```text
✗ рядок 1, TS7006: Parameter 'x' implicitly has an 'any' type.
```

### 2.2. `strictNullChecks`

```ts
function len(s: string) {
  return s.length;
}
len(null);
const found = [1, 2].find((x) => x > 5);
```

```text
found: number
```

Без `strictNullChecks` `null` присвоюється в `string`, а `find` «повертає» `number`, хоча може повернути `undefined`. Це найважливіша опція strict-режиму:

```ts
function len(s: string) {
  return s.length;
}
len(null);
const found = [1, 2].find((x) => x > 5);
found.toFixed();
```

```text
found: number | undefined
✗ рядок 4, TS2345: Argument of type 'null' is not assignable to parameter of type 'string'.
✗ рядок 6, TS18048: 'found' is possibly 'undefined'.
```

### 2.3. `strictFunctionTypes`

Детально — [type-compatibility-and-variance.md](type-compatibility-and-variance.md).

```ts
type Handler = (e: string | number) => void;
const onlyStrings = (e: string) => e.toUpperCase();
const h: Handler = onlyStrings;
```

```text
✗ рядок 3, TS2322: Type '(e: string) => string' is not assignable to type 'Handler'.
```

З `strictFunctionTypes: false` це присвоєння пройде, і виклик `h(1)` впаде в рантаймі.

### 2.4. `strictBindCallApply`

```ts
function greet(name: string, times: number) {
  return name.repeat(times);
}
greet.call(null, "a", 2);
greet.call(null, "a", "2");
const bound = greet.bind(null, "x");
```

```text
bound: (times: number) => string
✗ рядок 5, TS2345: Argument of type 'string' is not assignable to parameter of type 'number'.
```

### 2.5. `strictPropertyInitialization`

```ts
class User {
  name: string;
  email?: string;
  id!: number;
  constructor() {}
}
```

```text
✗ рядок 2, TS2564: Property 'name' has no initializer and is not definitely assigned in the constructor.
```

Детально — [classes.md](classes.md), §1.

### 2.6. `useUnknownInCatchVariables`

```ts
try {
  JSON.parse("{");
} catch (e) {
  const err = e;
  e.message;
  if (e instanceof Error) console.log(e.message);
}
```

```text
err: unknown
✗ рядок 5, TS18046: 'e' is of type 'unknown'.
```

## 3. Додаткові перевірки (поза `strict`)

Ці опції не входять у `strict`, але їх часто вмикають у нових проєктах:

| Опція | Що робить |
|---|---|
| `noUncheckedIndexedAccess` | `arr[i]` і `obj[key]` для index signature мають тип `T \| undefined` |
| `exactOptionalPropertyTypes` | `x?: T` не приймає явного `undefined` |
| `noImplicitReturns` | усі гілки функції мусять повертати значення |
| `noFallthroughCasesInSwitch` | заборонити «провалювання» між непорожніми `case` |
| `noImplicitOverride` | перевизначення методу — лише з `override` |
| `noPropertyAccessFromIndexSignature` | ключі з index signature — лише через `obj["key"]` |
| `noUnusedLocals` / `noUnusedParameters` | невикористані змінні/параметри — помилка |
| `allowUnreachableCode: false` | недосяжний код — помилка (за замовчуванням — попередження) |

### 3.1. `noUncheckedIndexedAccess`

```ts
const xs = [1, 2, 3];
const first = xs[0];
first.toFixed();
const dict: Record<string, number> = {};
const v = dict.missing;
for (const x of xs) {
  const ok = x;
}
const [a] = xs;
```

```text
first: number | undefined
v: number | undefined
ok: number
a: number | undefined
✗ рядок 3, TS18048: 'first' is possibly 'undefined'.
```

Найкорисніша з додаткових опцій: індекс за межами масиву і відсутній ключ словника — дуже часті баги. `for...of` і методи масивів не змінюються, бо там елементи гарантовано існують.

### 3.2. `exactOptionalPropertyTypes`

```ts
type Opts = { color?: string };
const a: Opts = {};
const b: Opts = { color: undefined };
type Explicit = { color?: string | undefined };
const c: Explicit = { color: undefined };
```

```text
✗ рядок 3, TS2375: Type '{ color: undefined; }' is not assignable to type 'Opts' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.
```

Розрізняє «властивості немає» і «властивість є зі значенням `undefined`» ([objects-and-structural-typing.md](objects-and-structural-typing.md), §2.1).

### 3.3. `noImplicitReturns` і `noFallthroughCasesInSwitch`

```ts
function sign(n: number) {
  if (n > 0) return 1;
  if (n < 0) return -1;
}
function name(k: 1 | 2 | 3) {
  let out = "";
  switch (k) {
    case 1:
      out += "one";
    case 2:
      out += "two";
      break;
    case 3:
      out = "three";
  }
  return out;
}
```

```text
✗ рядок 1, TS7030: Not all code paths return a value.
✗ рядок 8, TS7029: Fallthrough case in switch.
```

### 3.4. `noPropertyAccessFromIndexSignature`

```ts
type Env = { NODE_ENV: string; [key: string]: string };
declare const env: Env;
env.NODE_ENV;
env.API_KEY;
env["API_KEY"];
```

```text
✗ рядок 4, TS4111: Property 'API_KEY' comes from an index signature, so it must be accessed with ['API_KEY'].
```

Опція змушує писати `obj["key"]` для ключів, яких немає серед явно оголошених, щоб у коді було видно: це «будь-який ключ», а не перевірене поле.

## 4. Генерація коду

| Опція | Що визначає |
|---|---|
| `target` | версія JS на виході (`ES2017`, `ES2022`, `ESNext`); нижчий target → TS перетворює новий синтаксис (класові поля, `?.`, `async`) |
| `lib` | які оголошення стандартної бібліотеки доступні (`ES2023`, `DOM`, `DOM.Iterable`, `WebWorker`); за замовчуванням виводиться з `target` |
| `module` | формат модулів на виході (`ESNext`, `CommonJS`, `NodeNext`, `Preserve`) |
| `outDir` / `rootDir` | куди класти JS і від якої теки будувати структуру |
| `declaration` / `declarationMap` | генерувати `.d.ts` (і мапи до них) |
| `sourceMap` | генерувати `.js.map` для налагодження |
| `noEmit` | лише перевірка, без файлів (коли JS збирає бандлер) |
| `noEmitOnError` | не створювати файли, якщо є помилки типів |
| `removeComments` | прибрати коментарі з JS |
| `importHelpers` | брати допоміжні функції з пакета `tslib`, а не вставляти в кожен файл |

`target` і `lib` — різні речі. `target` змінює **синтаксис** виходу, але не додає поліфілів. Якщо `target: "ES2015"`, а `lib` містить `ES2023`, TS дозволить `arr.at(-1)`, але в старому рушії цього методу не буде.

```ts
const last = [1, 2, 3].at(-1);
const has = Object.hasOwn({}, "x");
```

```text
✗ рядок 1, TS2550: Property 'at' does not exist on type 'number[]'. Do you need to change your target library? Try changing the 'lib' compiler option to 'es2022' or later.
✗ рядок 2, TS2550: Property 'hasOwn' does not exist on type 'ObjectConstructor'. Do you need to change your target library? Try changing the 'lib' compiler option to 'es2022' or later.
```

```ts
class Point {
  x = 0;
  constructor(public y: number) {}
}
const v = point?.x ?? 1;
declare const point: Point | undefined;
```

Згенерований JS:

```js
var _a;
var Point = (function () {
    function Point(y) {
        this.y = y;
        this.x = 0;
    }
    return Point;
}());
var v = (_a = point === null || point === void 0 ? void 0 : point.x) !== null && _a !== void 0 ? _a : 1;
```

Цей приклад скомпільовано з `target: "ES5"` (і `useDefineForClassFields: false`, як за замовчуванням для старих target): клас став функцією-конструктором, поля — присвоєннями в конструкторі, а `?.` і `??` — ланцюжками перевірок на `null`/`undefined`.

## 5. Взаємодія з інструментами

| Опція | Навіщо |
|---|---|
| `isolatedModules` | гарантує, що кожен файл можна скомпілювати окремо (Babel, esbuild, SWC): забороняє конструкції, яким потрібна інформація з інших файлів |
| `verbatimModuleSyntax` | імпорти без `type` лишаються як є, з `type` — зникають ([modules-and-declaration-files.md](modules-and-declaration-files.md), §3) |
| `erasableSyntaxOnly` (TS 5.8) | заборонити синтаксис, що генерує код: `enum`, `namespace` з кодом, parameter properties |
| `esModuleInterop` | коректний `import x from "cjs-module"` для CommonJS |
| `allowJs` / `checkJs` | включати `.js`-файли і перевіряти їх |
| `skipLibCheck` | не перевіряти `.d.ts` (пришвидшує, прибирає помилки сторонніх типів) |
| `resolveJsonModule` | дозволити `import data from "./x.json"` з типами |
| `jsx` | як обробляти JSX: `preserve`, `react-jsx` |
| `types` | які пакети `@types/*` підключати глобально (за замовчуванням — усі) |
| `paths` | псевдоніми імпортів (`"@/*": ["./src/*"]`); бандлер мусить знати ті самі псевдоніми |

```ts
declare const enum Ambient { A }
export const x = Ambient.A;
```

```text
✗ рядок 2, TS2748: Cannot access ambient const enums when 'isolatedModules' is enabled.
```

## 6. Рекомендовані конфігурації

**Застосунок з бандлером (Vite, Next.js, webpack):**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2023", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "bundler",
    "jsx": "react-jsx",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitOverride": true,
    "verbatimModuleSyntax": true,
    "isolatedModules": true,
    "skipLibCheck": true,
    "noEmit": true
  },
  "include": ["src"]
}
```

**Node.js-сервіс чи бібліотека з ESM:**

```json
{
  "compilerOptions": {
    "target": "ES2023",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "verbatimModuleSyntax": true,
    "declaration": true,
    "sourceMap": true,
    "outDir": "dist",
    "rootDir": "src",
    "skipLibCheck": true
  },
  "include": ["src"]
}
```

**Код для запуску в Node без компіляції (type stripping):** додати `"erasableSyntaxOnly": true`, `"noEmit": true`, `"allowImportingTsExtensions": true`, `"module": "NodeNext"`.

## 7. Великі проєкти: `incremental`, `composite`, project references

- `incremental: true` — зберігати інформацію про попередню компіляцію у `.tsbuildinfo` і перевіряти лише змінене.
- `composite: true` — проєкт можна використати як залежність через `references`; вимагає `declaration` і явних `include`/`files`.
- `references: [{ "path": "../shared" }]` + `tsc --build` (`tsc -b`) — збирати монорепозиторій частинами в правильному порядку, перевіряючи кожну частину лише проти `.d.ts` залежностей.

Це суттєво пришвидшує перевірку типів у монорепозиторіях і дозволяє редактору не завантажувати весь код одразу.

## 8. Як вмикати strict у наявному проєкті

1. Почати з `"strict": false` і вмикати опції по одній — найбільше помилок дасть `strictNullChecks`.
2. Або увімкнути `strict` одразу і тимчасово глушити старі помилки (`// @ts-expect-error` з описом, інструменти на кшталт `ts-migrate`).
3. Для нових файлів — завжди повний strict; можна мати окремий `tsconfig.strict.json` для нового коду.

`// @ts-expect-error` кращий за `// @ts-ignore`: перший сам стає помилкою, коли проблему виправлено, і не дозволяє забути прибрати директиву.

```ts
// @ts-expect-error
const a: number = "x";
// @ts-expect-error
const b: number = 1;
```

```text
✗ рядок 3, TS2578: Unused '@ts-expect-error' directive.
```

## 9. Кілька способів зрозуміти

| Модель | Що вона пояснює |
|---|---|
| **Регулятор суворості** | ті самі типи, але опції визначають, які «дірки» компілятор закриває |
| **Дві незалежні частини** | перевірка (strict, no*) і генерація (target, module, outDir) — різні питання |
| **Контракт з інструментами** | `isolatedModules`, `verbatimModuleSyntax`, `erasableSyntaxOnly` — щоб будь-який транспілятор зрозумів код однаково |
| **`lib` — опис світу** | які глобальні API існують у середовищі, де код запуститься |

### Ключовий приклад: один код — чотири конфігурації

```ts
type User = { name: string; tags?: string[] };
function firstTag(users: User[], i: number) {
  return users[i].tags[0].toUpperCase();
}
```

**Конфігурація 1 — без strict:** код компілюється, хоча в ньому три потенційні падіння.

```ts
type User = { name: string; tags?: string[] };
function firstTag(users: User[], i: number) {
  return users[i].tags[0].toUpperCase();
}
```

**Конфігурація 2 — `strict`:** TS ловить необов'язкові `tags`:

```ts
type User = { name: string; tags?: string[] };
function firstTag(users: User[], i: number) {
  return users[i].tags[0].toUpperCase();
}
```

```text
✗ рядок 3, TS2532: Object is possibly 'undefined'.
```

**Конфігурація 3 — `strict` + `noUncheckedIndexedAccess`:** ловить ще й вихід за межі обох масивів:

```ts
type User = { name: string; tags?: string[] };
function firstTag(users: User[], i: number) {
  return users[i].tags[0].toUpperCase();
}
```

```text
✗ рядок 3, TS2532: Object is possibly 'undefined'.
✗ рядок 3, TS2532: Object is possibly 'undefined'.
✗ рядок 3, TS2532: Object is possibly 'undefined'.
```

**Конфігурація 4 — виправлений код**, що проходить найсуворішу перевірку:

```ts
type User = { name: string; tags?: string[] };
function firstTag(users: User[], i: number) {
  return users[i]?.tags?.[0]?.toUpperCase();
}
```

```text
firstTag: (users: User[], i: number) => string | undefined
```

## 10. Типові помилки

| Помилка | Чому так | Як правильно |
|---|---|---|
| Новий проєкт без `strict` | половина користі TS втрачена | `"strict": true` з першого дня |
| `target` новий, а середовище старе | TS не додає поліфіли | відповідні `target`/`lib` або поліфіли |
| `lib` без `DOM` у браузерному коді | немає `document`, `window` | `"lib": ["ES2023", "DOM"]` |
| `paths` без налаштування бандлера | TS знайде модуль, а рантайм — ні | ті самі псевдоніми в бандлері |
| `// @ts-ignore` замість `// @ts-expect-error` | не помітиш, коли проблема зникне | `@ts-expect-error` |
| `skipLibCheck: false` у великому проєкті | повільно і помилки чужих типів | `true`, якщо немає власних `.d.ts` |
| Очікувати, що `exclude` прибере імпортований файл | імпорт тягне файл у компіляцію | не імпортувати або окремий конфіг |
| `noEmit` разом з `declaration` | суперечать одна одній | `emitDeclarationOnly` для лише `.d.ts` |

## 11. Шпаргалка

- `strict` = `noImplicitAny` + `strictNullChecks` + `strictFunctionTypes` + `strictBindCallApply` + `strictPropertyInitialization` + `noImplicitThis` + `useUnknownInCatchVariables` + `alwaysStrict` + `strictBuiltinIteratorReturn`.
- Поза strict, але варто: `noUncheckedIndexedAccess`, `noImplicitOverride`, `exactOptionalPropertyTypes`, `noImplicitReturns`, `noFallthroughCasesInSwitch`.
- Вихід: `target` (синтаксис), `lib` (API), `module`, `outDir`, `declaration`, `sourceMap`, `noEmit`.
- Інструменти: `moduleResolution: bundler | nodenext`, `isolatedModules`, `verbatimModuleSyntax`, `erasableSyntaxOnly`, `skipLibCheck`, `esModuleInterop`.
- Великі проєкти: `incremental`, `composite`, `references`, `tsc -b`.
- `// @ts-expect-error` > `// @ts-ignore`.

---

## Задачі для закріплення

### Рівень 1. Родина strict

**1.** Що скаже компілятор з `strict: false`?

```ts
function f(a, b) {
  return a + b;
}
```

**2.** Що скаже компілятор зі `strict: true`?

```ts
function f(a, b) {
  return a + b;
}
```

**3.** Який тип має `r` з `strictNullChecks: false`?

```ts
const r = [1, 2].find((x) => x > 1);
```

**4.** Який тип має `r` зі `strictNullChecks: true`?

```ts
const r = [1, 2].find((x) => x > 1);
```

**5.** Що скаже компілятор з `strictNullChecks: false`?

```ts
let s: string = null;
s.length;
```

**6.** Що скаже компілятор з `strictFunctionTypes: false`?

```ts
type H = (x: string | number) => void;
const h: H = (x: string) => {};
```

**7.** Що скаже компілятор з `strictBindCallApply: false`?

```ts
function f(a: number) {}
f.call(null, "x");
```

**8.** Що скаже компілятор з `strictPropertyInitialization: false`?

```ts
class A {
  x: number;
}
```

**9.** Який тип має `e` з `useUnknownInCatchVariables: false`?

```ts
try {
} catch (e) {
  const err = e;
}
```

**10.** Чому оновлення TypeScript може дати нові помилки в проєкті зі `strict: true`?

### Рівень 2. Додаткові перевірки

**11.** Який тип має `x` з `noUncheckedIndexedAccess`?

```ts
const xs = ["a"];
const x = xs[5];
```

**12.** Який тип має `x` з `noUncheckedIndexedAccess`?

```ts
const t: [string, number] = ["a", 1];
const x = t[0];
```

**13.** Який тип має `x` з `noUncheckedIndexedAccess`?

```ts
const xs = ["a"];
for (const x of xs) {
  const r = x;
}
```

**14.** Який тип має `v` з `noUncheckedIndexedAccess`?

```ts
const m: Record<"a" | "b", number> = { a: 1, b: 2 };
const v = m.a;
```

**15.** Що скаже компілятор з `exactOptionalPropertyTypes`?

```ts
type O = { x?: number };
const o: O = { x: undefined };
```

**16.** Що скаже компілятор з `noImplicitReturns`?

```ts
function f(n: number) {
  if (n > 0) return "pos";
}
```

**17.** Що скаже компілятор без `noImplicitReturns`?

```ts
function f(n: number) {
  if (n > 0) return "pos";
}
const r = f(1);
```

**18.** Що скаже компілятор з `noFallthroughCasesInSwitch`?

```ts
function f(n: number) {
  switch (n) {
    case 1:
      console.log(1);
    case 2:
      return 2;
  }
  return 0;
}
```

**19.** Що скаже компілятор з `noFallthroughCasesInSwitch`?

```ts
function f(n: number) {
  switch (n) {
    case 1:
    case 2:
      return 2;
  }
  return 0;
}
```

**20.** Що скаже компілятор з `noUnusedLocals` і `noUnusedParameters`?

```ts
export function f(a: number, b: number) {
  const unused = 1;
  return a;
}
```

### Рівень 3. target, lib, генерація

**21.** Що скаже компілятор з `lib: ["es2020"]`?

```ts
const v = [1, 2].at(-1);
```

**22.** Що скаже компілятор без `DOM` у `lib`?

```ts
document.title = "x";
```

**23.** Що скаже компілятор з `lib: ["es5"]`?

```ts
const p = Promise.resolve(1);
```

**24.** Що виведе програма? (Компіляція з помилкою типів.)

```ts
const n: number = "5" as any;
console.log(n + 1);
```

**25.** Чим `target` відрізняється від `lib`?

**26.** Що робить `noEmitOnError`?

**27.** Коли використовують `noEmit: true`?

**28.** Що дає `declaration: true` і навіщо `declarationMap`?

**29.** Що скаже компілятор з `allowUnreachableCode: false`?

```ts
function f() {
  return 1;
  console.log("never");
}
```

**30.** Чому `target: "ES2022"` важливий для полів класу?

### Рівень 4. Інструменти та сумісність

**31.** Що скаже компілятор з `isolatedModules`?

```ts
declare const enum E { A }
export const x = E.A;
```

**32.** Що скаже компілятор з `verbatimModuleSyntax`?

**m.ts**

```ts
export interface I {}
```

**main.ts**

```ts
import { I } from "./m";
export let i: I;
```

**33.** Що скаже компілятор з `erasableSyntaxOnly`?

```ts
class P {
  constructor(public x: number) {}
}
enum E { A }
```

**34.** Що скаже компілятор з `noImplicitOverride`?

```ts
class A {
  m() {}
}
class B extends A {
  m() {}
}
```

**35.** Що скаже компілятор з `noPropertyAccessFromIndexSignature`?

```ts
type E = { [k: string]: string };
declare const e: E;
e.PATH;
```

**36.** Що скаже компілятор?

```ts
// @ts-expect-error
const a: string = 1;
```

**37.** Що скаже компілятор?

```ts
// @ts-expect-error
const a: string = "ok";
```

**38.** Що скаже компілятор?

```ts
// @ts-ignore
const a: string = "ok";
```

**39.** Чим `@ts-expect-error` кращий за `@ts-ignore`?

**40.** Що робить `skipLibCheck: true`?

### Рівень 5. Конфігурації

**41.** Яку `moduleResolution` обрати для застосунку на Vite, а яку — для Node.js-бібліотеки з ESM?

**42.** Що вимагає `composite: true` і для чого він?

**43.** Що зберігає `incremental: true`?

**44.** Чому `exclude` не завжди прибирає файл з компіляції?

**45.** Що потрібно, щоб `paths` (`"@/*": ["./src/*"]`) працювали в рантаймі?

**46.** Яку послідовність кроків варто обрати для ввімкнення `strict` у великому старому проєкті?

**47.** Які опції варто додати до `strict` у новому проєкті?

**48.** Що змінює опція `module` і чим вона відрізняється від `moduleResolution`?

**49.** Як побачити підсумковий конфіг з урахуванням `extends`?

**50.** Напишіть функцію `at<T>(xs: readonly T[], i: number)`, яка повертає чесний тип з `undefined` навіть без `noUncheckedIndexedAccess`.

### Відповіді

1. Компілюється без помилок
2. Рядок 1: `TS7006: Parameter 'a' implicitly has an 'any' type.`; рядок 1: `TS7006: Parameter 'b' implicitly has an 'any' type.`
3. `number`
4. `number | undefined`
5. Компілюється без помилок
6. Компілюється без помилок
7. Компілюється без помилок
8. Компілюється без помилок
9. `any`
10. Нові перевірки, що з’являються в нових версіях, автоматично додаються в родину `strict` (наприклад, `strictBuiltinIteratorReturn` у 5.6)
11. `string | undefined`
12. `string`
13. `string`
14. `number`
15. Помилка `TS2375: Type '{ x: undefined; }' is not assignable to type 'O' with 'exactOptionalPropertyTypes: true'. Consider adding 'undefined' to the types of the target's properties.`
16. Помилка `TS7030: Not all code paths return a value.`
17. Компілюється без помилок; r: `"pos" | undefined`
18. Помилка `TS7029: Fallthrough case in switch.`
19. Компілюється без помилок
20. Рядок 1: `TS6133: 'b' is declared but its value is never read.`; рядок 2: `TS6133: 'unused' is declared but its value is never read.`
21. Помилка `TS2550: Property 'at' does not exist on type 'number[]'. Do you need to change your target library? Try changing the 'lib' compiler option to 'es2022' or later.`
22. Помилка `TS2584: Cannot find name 'document'. Do you need to change your target library? Try changing the 'lib' compiler option to include 'dom'.`
23. Помилка `TS2585: 'Promise' only refers to a type, but is being used as a value here. Do you need to change your target library? Try changing the 'lib' compiler option to es2015 or later.`
24. `51`
25. `target` визначає синтаксис згенерованого JS (TS перетворює новіші конструкції на старіші), а `lib` — які оголошення глобальних API вважаються доступними; поліфілів жодна з опцій не додає
26. Не створює вихідних файлів, якщо є помилки типів; без неї `tsc` генерує JS навіть з помилками
27. Коли JS збирає інший інструмент (Vite, esbuild, Next.js), а `tsc` потрібен лише для перевірки типів
28. `declaration` генерує `.d.ts` поряд з JS (для бібліотек), а `declarationMap` — мапи, щоб «перейти до визначення» в редакторі вело до вихідного `.ts`, а не до `.d.ts`
29. Помилка `TS7027: Unreachable code detected.`
30. З ним (і `useDefineForClassFields`, що за замовчуванням увімкнений для ES2022+) поля компілюються в нативні поля класу з семантикою `Object.defineProperty`, а не в присвоєння в конструкторі; це впливає на взаємодію з сетерами базового класу і декораторами
31. Помилка `TS2748: Cannot access ambient const enums when 'isolatedModules' is enabled.`
32. main.ts, рядок 1: `TS1484: 'I' is a type and must be imported using a type-only import when 'verbatimModuleSyntax' is enabled.`
33. Рядок 2: `TS1294: This syntax is not allowed when 'erasableSyntaxOnly' is enabled.`; рядок 4: `TS1294: This syntax is not allowed when 'erasableSyntaxOnly' is enabled.`
34. Помилка `TS4114: This member must have an 'override' modifier because it overrides a member in the base class 'A'.`
35. Помилка `TS4111: Property 'PATH' comes from an index signature, so it must be accessed with ['PATH'].`
36. Компілюється без помилок
37. Помилка `TS2578: Unused '@ts-expect-error' directive.`
38. Компілюється без помилок
39. `@ts-expect-error` сам стає помилкою, коли на наступному рядку помилки більше немає, тож директиву не забудуть прибрати; `@ts-ignore` мовчки лишається назавжди
40. Пропускає перевірку всіх `.d.ts` файлів (своїх і з `node_modules`), що пришвидшує компіляцію і прибирає помилки через несумісні типи бібліотек
41. Для Vite — `bundler`; для Node.js з ESM — `nodenext` (разом з `module: "nodenext"`), де в імпортах потрібні розширення `.js`
42. Вимагає `declaration` і явного переліку файлів (`include`/`files`); робить проєкт придатним як залежність у `references` для `tsc --build` у монорепозиторіях
43. Інформацію про попередню компіляцію у файлі `.tsbuildinfo`, щоб наступного разу перевіряти лише змінені файли та їхні залежності
44. `exclude` лише фільтрує початковий набір з `include`; якщо інший файл проєкту імпортує виключений файл, той усе одно потрапить у програму
45. Налаштувати ті самі псевдоніми в бандлері чи середовищі виконання (Vite `resolve.alias`, `tsconfig-paths`, `imports` у `package.json`), бо TS не переписує шляхи імпортів
46. Вмикати опції родини strict по одній (найбільше роботи — `strictNullChecks`) або увімкнути все одразу і тимчасово позначити наявні помилки `@ts-expect-error`; новий код писати одразу в повному strict
47. Наприклад, `noUncheckedIndexedAccess`, `noImplicitOverride`, `noFallthroughCasesInSwitch`, `noImplicitReturns`, а також `verbatimModuleSyntax` і `isolatedModules` для сумісності з інструментами
48. `module` — формат модулів у згенерованому JS (ESM, CommonJS, NodeNext); `moduleResolution` — алгоритм пошуку файлу за рядком імпорту
49. Команда `tsc --showConfig`
50. Один із розв’язків:

    ```ts
    function at<T>(xs: readonly T[], i: number): T | undefined {
      return xs[i];
    }
    ```
