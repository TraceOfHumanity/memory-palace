# TypeScript: модулі, `.d.ts` і оголошення типів

Ця нотатка — про те, як TS бачить код **за межами одного файлу**: модулі ES (`import`/`export`) і як імпортувати лише типи, файли оголошень `.d.ts`, ambient-оголошення (`declare`), розширення чужих типів (module augmentation, `declare global`) і застарілі простори імен (`namespace`). Саме тут живуть типи бібліотек, `@types/*`, глобальні змінні середовища, імпорти картинок і CSS.

Пов'язані нотатки: [модулі](../common/modules.md), [TypeScript — зміст](TypeScript%20—%20зміст.md), [interface-vs-type.md](interface-vs-type.md), [tsconfig-and-strict.md](tsconfig-and-strict.md), [enums.md](enums.md), [typeof-and-keyof.md](typeof-and-keyof.md).

Під прикладами коду стоїть блок результатів: `ім'я: тип` — тип, який виводить компілятор; `✗ рядок N, TSxxxx` — помилка компілятора в рядку N блоку; `▶` — те, що програма друкує в консоль. У прикладах з кількох файлів перед кожним файлом стоїть його ім'я, а в результатах — `файл → ім'я: тип`.

---

## 1. Модуль чи скрипт

Для TS (як і для JS) файл — **модуль**, якщо в ньому є хоч один `import` чи `export` на верхньому рівні. Інакше це **скрипт**: усі його оголошення потрапляють у **глобальну** область видимості і бачать одне одного між файлами.

**a.ts**

```ts
const counter = 1;
```

**b.ts**

```ts
const counter = 2;
```

```text
✗ a.ts, рядок 1, TS2451: Cannot redeclare block-scoped variable 'counter'.
✗ b.ts, рядок 1, TS2451: Cannot redeclare block-scoped variable 'counter'.
```

Обидва файли — скрипти, тож `counter` оголошено двічі в одній (глобальній) області, і TS повідомляє про конфлікт в обох місцях. Достатньо додати `export {}`, щоб файл став модулем зі своєю областю:

**a.ts**

```ts
const counter = 1;
export {};
```

**b.ts**

```ts
const counter = 2;
export {};
```

Опція `moduleDetection: "force"` змушує вважати модулем кожен файл, навіть без імпортів.

## 2. Експорт та імпорт

**math.ts**

```ts
export const PI = 3.14159;
export function area(r: number) {
  return PI * r * r;
}
export type Shape = { kind: "circle"; r: number };
export default function describe(s: Shape) {
  return `circle r=${s.r}`;
}
```

**main.ts**

```ts
import describe, { area, PI as pi, type Shape } from "./math";
import * as M from "./math";
const s: Shape = { kind: "circle", r: 2 };
const a = area(s.r);
const d = describe(s);
const p = M.PI;
const x = pi;
```

```text
main.ts → a: number
main.ts → d: string
main.ts → p: 3.14159
```

- **Іменовані** експорти (`export const`, `export function`, `export type`) імпортуються в `{}`, можна перейменувати через `as`.
- **Default**-експорт — один на модуль, імпортується без дужок під будь-яким ім'ям.
- `import * as M` — об'єкт простору імен модуля.
- Типи експортуються й імпортуються так само, як значення.

### 2.1. Реекспорт

**user.ts**

```ts
export type User = { id: number; name: string };
export const guest: User = { id: 0, name: "guest" };
```

**index.ts**

```ts
export * from "./user";
export { guest as defaultUser } from "./user";
export type { User as Account } from "./user";
```

**app.ts**

```ts
import { guest, defaultUser, type Account } from "./index";
const a: Account = defaultUser;
const g = guest.name;
```

```text
app.ts → g: string
```

Файл `index.ts`, що лише реекспортує, називають **barrel** (бочка). Зручно для публічного API пакета, але у великих проєктах barrel-файли сповільнюють збірку і перевірку типів, бо тягнуть за собою все.

## 3. Імпорт лише типів: `import type`

Типи стираються. Але якщо модуль імпортується лише заради типів, а інструмент збирання не знає про це, він може залишити в JS зайвий `import` (з побічними ефектами модуля) або, навпаки, видалити імпорт, який був потрібен. `import type` явно каже: «це лише тип, у JS цього імпорту не буде».

**models.ts**

```ts
export interface User {
  id: number;
}
export class Repo {
  find(): User | null {
    return null;
  }
}
```

**main.ts**

```ts
import type { User, Repo } from "./models";
const u: User = { id: 1 };
let r: Repo | undefined;
const repo = new Repo();
```

```text
✗ main.ts, рядок 4, TS1361: 'Repo' cannot be used as a value because it was imported using 'import type'.
```

`Repo` імпортовано як тип — використовувати його як значення (`new Repo()`) не можна.

Модифікатор можна писати для окремих імен: `import { type User, Repo } from "./models"`.

### 3.1. `verbatimModuleSyntax`

Опція `verbatimModuleSyntax` (TS 5.0) встановлює просте правило: імпорти **без** `type` лишаються в JS як є, імпорти **з** `type` видаляються. Тоді будь-який інструмент (esbuild, SWC, Babel), що компілює файли поодинці, отримає правильний результат. TS вимагає позначати типові імпорти:

**models.ts**

```ts
export interface User {
  id: number;
}
```

**main.ts**

```ts
import { User } from "./models";
import type { User as U2 } from "./models";
export const u: U2 = { id: 1 };
```

```text
✗ main.ts, рядок 1, TS1484: 'User' is a type and must be imported using a type-only import when 'verbatimModuleSyntax' is enabled.
```

Ця опція замінила старі `importsNotUsedAsValues` і `preserveValueImports`, а також бере на себе більшу частину ролі `isolatedModules`.

## 4. Розв'язання модулів (коротко)

Як TS знаходить файл за рядком `"./math"` чи `"react"`, визначає опція `moduleResolution` ([tsconfig-and-strict.md](tsconfig-and-strict.md)):

| Режим | Для чого | Особливості |
|---|---|---|
| `bundler` | Vite, webpack, esbuild | розширення в імпортах не обов'язкові, підтримується `exports` у `package.json` |
| `node16` / `nodenext` | Node.js з ESM/CJS | у ESM-файлах **обов'язкові** розширення (`"./math.js"`), враховує `"type": "module"` |
| `node10` (`node`) | старий CommonJS | без `exports`; застарілий |

Для пакетів з `node_modules` TS шукає типи в такому порядку: поле `"types"`/`"exports"` у `package.json` пакета → `index.d.ts` поряд з кодом → пакет `@types/<ім'я>`.

Нюанс `nodenext`: у `.ts`-файлі пишуть імпорт з розширенням **`.js`** (`import { x } from "./math.js"`), хоча файл називається `math.ts`. TS не переписує шляхи імпорту, а в рантаймі Node завантажить саме `.js`.

## 5. Файли оголошень `.d.ts`

`.d.ts` — файл, який містить **лише типи**: жодного виконуваного коду. Він описує форму коду, що існує деінде (у JS-файлі, бібліотеці, середовищі).

**legacy.d.ts**

```ts
export declare function slugify(s: string, sep?: string): string;
export declare const VERSION: string;
```

**main.ts**

```ts
import { slugify, VERSION } from "./legacy";
const s = slugify("Hello World");
const v = VERSION;
slugify(42);
```

```text
main.ts → s: string
main.ts → v: string
✗ main.ts, рядок 4, TS2345: Argument of type 'number' is not assignable to parameter of type 'string'.
```

Звідки беруться `.d.ts`:

1. **Генерує компілятор** з `.ts`-коду (опція `declaration: true`) — так публікують бібліотеки.
2. **Пишуть вручну** для JS-коду без типів.
3. **Пакети `@types/*`** з репозиторію DefinitelyTyped (`npm i -D @types/node`).
4. **Стандартна бібліотека**: `lib.es2023.d.ts`, `lib.dom.d.ts` — так описані `Array`, `Promise`, `document`.

Як виглядає згенерований `.d.ts`:

```ts
export function area(r: number): number {
  return Math.PI * r * r;
}
export const config = { debug: false, level: 3 };
export class Point {
  constructor(public x: number, private secret = "s") {}
}
```

Згенерований `.d.ts`:

```ts
export declare function area(r: number): number;
export declare const config: {
    debug: boolean;
    level: number;
};
export declare class Point {
    x: number;
    private secret;
    constructor(x: number, secret?: string);
}
```

Компілятор лишив сигнатури, вивів типи (`config`), а приватне поле позначив лише іменем — його тип ззовні не важливий.

### 5.1. `declare` — «це існує, повір»

Ключове слово `declare` оголошує щось без реалізації: «у рантаймі воно буде, ось його тип». У `.d.ts` усе неявно `declare`; у звичайному `.ts` його пишуть явно.

```ts
declare const __APP_VERSION__: string;
declare function gtag(event: string, data?: object): void;
declare class Legacy {
  run(): void;
}
const v = __APP_VERSION__.toUpperCase();
gtag("click", { id: 1 });
```

Типові випадки: змінні, які підставляє бандлер (`__DEV__`, `import.meta.env`), глобальні скрипти аналітики, бібліотеки з `<script>`.

## 6. `declare module` — типи для модуля без типів

### 6.1. Модуль бібліотеки

**types/untyped-lib.d.ts**

```ts
declare module "untyped-lib" {
  export function parse(input: string): { ok: boolean };
  export default function init(): void;
}
```

**main.ts**

```ts
import init, { parse } from "untyped-lib";
init();
const r = parse("x");
```

```text
main.ts → r: { ok: boolean; }
```

Якщо бібліотека не має типів і `@types` теж немає, найшвидше рішення — скорочене оголошення `declare module "untyped-lib";`. Тоді всі імпорти з неї мають тип `any`.

### 6.2. Wildcard-модулі: картинки, CSS, SVG

Бандлери дозволяють імпортувати не-JS файли. TS про них нічого не знає, доки не описати шаблон:

**assets.d.ts**

```ts
declare module "*.svg" {
  const url: string;
  export default url;
}
declare module "*.module.css" {
  const classes: { readonly [name: string]: string };
  export default classes;
}
```

**app.ts**

```ts
import logo from "./logo.svg";
import styles from "./app.module.css";
const src = logo;
const cls = styles.header;
```

```text
app.ts → src: string
app.ts → cls: string
```

Саме такі оголошення містить `vite/client.d.ts`, який підключають через `/// <reference types="vite/client" />`.

## 7. Розширення чужих типів

### 7.1. Module augmentation

Щоб **додати** щось до типів наявного модуля, оголошують `declare module "назва"` всередині **модуля** (файлу з `import`/`export`). Інтерфейси з однаковим ім'ям зливаються ([interface-vs-type.md](interface-vs-type.md), §5):

**node_modules/web-lib/index.d.ts**

```ts
export interface Request {
  url: string;
}
export declare function handle(cb: (req: Request) => void): void;
```

**augment.ts**

```ts
import "web-lib";
declare module "web-lib" {
  interface Request {
    user?: { id: string };
  }
}
```

**app.ts**

```ts
import { handle } from "web-lib";
handle((req) => {
  const u = req.user;
  const url = req.url;
});
```

```text
app.ts → u: { id: string; } | undefined
app.ts → url: string
```

Так додають `req.user` в Express (`declare module "express-serve-static-core"`), власні поля в теми styled-components, змінні середовища у `ProcessEnv`.

Важливо: augmentation може лише **доповнювати** наявні оголошення (додати властивість в інтерфейс, перевантаження функції), але не може додати нові експорти верхнього рівня чи змінити тип наявної властивості.

### 7.2. `declare global`

З модуля додати щось у **глобальну** область можна через `declare global`:

**globals.ts**

```ts
export {};
declare global {
  interface Window {
    analytics: { track(event: string): void };
  }
  var __BUILD_ID__: string;
}
```

**app.ts**

```ts
window.analytics.track("open");
const id = __BUILD_ID__;
```

```text
app.ts → id: string
```

Глобальні змінні в `declare global` оголошують через `var` (не `let`/`const`), бо лише `var` створює властивість глобального об'єкта.

### 7.3. Triple-slash директиви

```ts
/// <reference types="node" />
/// <reference path="./globals.d.ts" />
/// <reference lib="es2022" />
```

Директиви в першому рядку файлу підключають до компіляції інші оголошення: пакет типів (`types`), конкретний файл (`path`) або частину стандартної бібліотеки (`lib`). У звичайних проєктах їх замінює `tsconfig.json` (`types`, `include`, `lib`), але в `.d.ts` бібліотек вони досі трапляються.

## 8. Простори імен (`namespace`)

До ES-модулів TS мав власний механізм організації коду — **простори імен**:

```ts
namespace Geometry {
  export const PI = 3.14;
  export function area(r: number) {
    return PI * r * r;
  }
  export namespace Units {
    export const cm = "cm";
  }
}
console.log(Geometry.area(1), Geometry.Units.cm);
```

```text
▶ 3.14 cm
```

```ts
namespace Geometry {
  export const PI = 3.14;
}
```

Згенерований JS:

```js
var Geometry;
(function (Geometry) {
    Geometry.PI = 3.14;
})(Geometry || (Geometry = {}));
```

`namespace` з кодом генерує IIFE (як `enum`), тож він теж не стирається і заборонений з `erasableSyntaxOnly`. У сучасному коді простори імен для організації коду не використовують — є ES-модулі. Але вони досі корисні в `.d.ts` для двох речей:

- **злиття з функцією чи класом** — додати «статичні» властивості й типи до значення:

```ts
declare function $(selector: string): { length: number };
declare namespace $ {
  const version: string;
  type Options = { cache: boolean };
}
const v = $.version;
const o: $.Options = { cache: true };
const n = $("div").length;
```

```text
v: string
n: number
```

- **групування типів** без рантайм-коду (`namespace` лише з типами повністю стирається).

## 9. CommonJS-взаємодія

| Конструкція | Сенс |
|---|---|
| `export = value` | CommonJS `module.exports = value` в оголошеннях |
| `import x = require("m")` | CommonJS-імпорт у TS-синтаксисі (не стирається) |
| `esModuleInterop` | дозволяє `import fs from "fs"` для CommonJS-модулів, генеруючи допоміжний код |
| `allowSyntheticDefaultImports` | дозволяє такий імпорт на рівні типів (без генерації коду) |

**node_modules/old-lib/index.d.ts**

```ts
declare function oldLib(x: number): string;
declare namespace oldLib {
  const version: string;
}
export = oldLib;
```

**main.ts**

```ts
import oldLib from "old-lib";
const r = oldLib(1);
const v = oldLib.version;
```

```text
main.ts → r: string
main.ts → v: string
```

## 10. Кілька способів зрозуміти

| Модель | Що вона пояснює |
|---|---|
| **`.d.ts` — заголовочний файл (як `.h` у C)** | лише сигнатури, реалізація деінде |
| **`declare` — обіцянка рантайму** | «у рантаймі це буде»; TS не перевіряє, чи справді |
| **Злиття оголошень — доповнення ззовні** | augmentation і `declare global` — дописати інтерфейс, а не переписати |
| **Модуль = окрема область видимості** | без `import`/`export` усе потрапляє в глобальну область |

### Ключовий приклад: типізувати `import.meta.env` у Vite

Задача: код читає `import.meta.env.VITE_API_URL`; потрібно, щоб TS знав про цю змінну і її тип.

**Спосіб 1 — без оголошень.** Значення має широкий тип (у справжньому проєкті Vite — `any`), друкарські помилки не ловляться.

**Спосіб 2 — доповнити інтерфейс `ImportMetaEnv` через злиття** (так рекомендує документація Vite):

**vite-env.d.ts**

```ts
interface ImportMetaEnv {
  readonly VITE_API_URL: string;
  readonly VITE_DEBUG?: "true" | "false";
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
```

**api.ts**

```ts
export const url = import.meta.env.VITE_API_URL;
const debug = import.meta.env.VITE_DEBUG;
import.meta.env.VITE_API_ULR;
```

```text
api.ts → url: string
api.ts → debug: "true" | "false" | undefined
✗ api.ts, рядок 3, TS2551: Property 'VITE_API_ULR' does not exist on type 'ImportMetaEnv'. Did you mean 'VITE_API_URL'?
```

`vite-env.d.ts` — скрипт (без імпортів), тож його інтерфейси глобальні і зливаються зі стандартним `ImportMeta`.

**Спосіб 3 — `declare global` з модуля**, якщо файл з оголошеннями вже має імпорти:

**env.ts**

```ts
export {};
declare global {
  interface ImportMeta {
    readonly env: { readonly VITE_API_URL: string };
  }
}
```

**api.ts**

```ts
export const url = import.meta.env.VITE_API_URL;
```

```text
api.ts → url: string
```

**Спосіб 4 — валідація в рантаймі + тип з неї.** Оголошення лише обіцяють; щоб гарантувати наявність змінної, її перевіряють при старті (наприклад, схемою zod) і експортують уже перевірений об'єкт `env`.

## 11. Типові помилки

| Помилка | Чому так | Як правильно |
|---|---|---|
| «Cannot redeclare block-scoped variable» між файлами | обидва файли — скрипти | `export {}` або `moduleDetection: "force"` |
| `declare module "lib" { ... }` у скрипті замість augmentation | у скрипті це **нове** оголошення модуля, яке перекриває справжні типи | augmentation — у файлі з `import`/`export` |
| `declare global` у файлі без `export` | дозволено лише в модулі | додати `export {}` |
| `let`/`const` у `declare global` | не стає властивістю `globalThis` | `var` |
| Імпорт класу через `import type` і `new` | імпортовано лише тип | звичайний імпорт |
| Без розширення в `nodenext` | Node ESM вимагає повний шлях | `"./math.js"` |
| `namespace` для організації коду | застарілий, не стирається | ES-модулі |
| Ручні `.d.ts`, що розходяться з кодом | TS не перевіряє реалізацію | генерувати `declaration: true` або тести типів |
| `skipLibCheck: false` і помилки в `node_modules` | перевіряються всі `.d.ts` | зазвичай `skipLibCheck: true` |

## 12. Шпаргалка

- Модуль — файл з `import`/`export`; скрипт — глобальна область.
- `import type { T }`, `import { type T, value }`, `export type { T }`.
- `verbatimModuleSyntax`: імпорти без `type` лишаються в JS.
- `.d.ts` — лише типи; `declaration: true` генерує їх з `.ts`.
- `declare const/function/class` — «існує в рантаймі».
- `declare module "lib" {}` — типи для модуля; `declare module "*.svg"` — шаблон.
- Augmentation: `declare module "lib" { interface X {...} }` у модулі.
- `declare global { interface Window {...}; var X: T }` у модулі.
- `namespace` — легасі; корисний у `.d.ts` для злиття з функціями.
- CommonJS: `export =`, `import x = require()`, `esModuleInterop`.

---

## Задачі для закріплення

### Рівень 1. Модулі і скрипти

**1.** Що скаже компілятор?

**a.ts**

```ts
function helper() {}
```

**b.ts**

```ts
function helper() {}
```

**2.** Що скаже компілятор?

**a.ts**

```ts
export function helper() {}
```

**b.ts**

```ts
function helper() {}
```

**3.** Що скаже компілятор?

**a.ts**

```ts
const x = 1;
```

**b.ts**

```ts
const y = x + 1;
```

**4.** Що скаже компілятор?

**a.ts**

```ts
export const x = 1;
```

**b.ts**

```ts
const y = x + 1;
export {};
```

**5.** Який тип має `v`?

**a.ts**

```ts
export default { port: 80 };
```

**b.ts**

```ts
import cfg from "./a";
const v = cfg.port;
```

**6.** Що скаже компілятор?

**a.ts**

```ts
export const a = 1;
```

**b.ts**

```ts
import { b } from "./a";
```

**7.** Який тип має `v`?

**a.ts**

```ts
export const a = 1;
export const b = "x";
```

**b.ts**

```ts
import * as A from "./a";
const v = A;
```

**8.** Що скаже компілятор?

**a.ts**

```ts
export default function f() {}
export default function g() {}
```

**9.** Що скаже компілятор?

**a.ts**

```ts
export type T = { n: number };
```

**b.ts**

```ts
import { T } from "./a";
const t: T = { n: 1 };
console.log(T);
```

**10.** Що робить файл модулем з погляду TS?

### Рівень 2. import type і verbatimModuleSyntax

**11.** Що скаже компілятор?

**m.ts**

```ts
export class C {}
```

**main.ts**

```ts
import type { C } from "./m";
const c = new C();
```

**12.** Що скаже компілятор?

**m.ts**

```ts
export class C {}
```

**main.ts**

```ts
import type { C } from "./m";
let c: C | null = null;
```

**13.** Що скаже компілятор з `verbatimModuleSyntax`?

**m.ts**

```ts
export type T = number;
```

**main.ts**

```ts
import { T } from "./m";
export const x: T = 1;
```

**14.** Що скаже компілятор з `verbatimModuleSyntax`?

**m.ts**

```ts
export type T = number;
export const v = 1;
```

**main.ts**

```ts
import { type T, v } from "./m";
export const x: T = v;
```

**15.** Який тип має `t`?

**m.ts**

```ts
export const config = { mode: "dev" as const };
```

**main.ts**

```ts
import type { config } from "./m";
type C = typeof config;
declare const t: C;
const r = t.mode;
```

**16.** Що скаже компілятор?

**m.ts**

```ts
export const config = { mode: "dev" };
```

**main.ts**

```ts
import type { config } from "./m";
console.log(config.mode);
```

**17.** Який тип має `U`?

**user.ts**

```ts
export type User = { id: number };
```

**index.ts**

```ts
export type { User as Account } from "./user";
```

**app.ts**

```ts
import type { Account } from "./index";
type U = Account;
```

**18.** Що скаже компілятор?

**user.ts**

```ts
export type User = { id: number };
```

**index.ts**

```ts
export * from "./user";
```

**app.ts**

```ts
import { User } from "./index";
const u: User = { id: "1" };
```

**19.** Навіщо потрібен `import type`, якщо типи й так стираються?

**20.** Що гарантує `verbatimModuleSyntax`?

### Рівень 3. .d.ts і declare

**21.** Який тип має `r`?

**lib.d.ts**

```ts
export declare function sum(...xs: number[]): number;
```

**main.ts**

```ts
import { sum } from "./lib";
const r = sum(1, 2);
```

**22.** Що скаже компілятор (з `skipLibCheck: false`)?

**lib.d.ts**

```ts
export function f(): number {
  return 1;
}
```

**23.** Який тип має `v`?

```ts
declare const __DEV__: boolean;
const v = __DEV__;
```

**24.** Що виведе програма? (Оголошення не створює значення.)

```ts
declare const __DEV__: boolean;
try {
  console.log(__DEV__);
} catch (e) {
  console.log((e as Error).constructor.name);
}
```

**25.** Що скаже компілятор?

```ts
declare const x: number = 5;
```

**26.** Який тип має `r`?

**shims.d.ts**

```ts
declare module "*.json5" {
  const data: Record<string, unknown>;
  export default data;
}
```

**main.ts**

```ts
import cfg from "./app.json5";
const r = cfg;
```

**27.** Який тип має `r`?

**shims.d.ts**

```ts
declare module "no-types-lib";
```

**main.ts**

```ts
import lib from "no-types-lib";
const r = lib;
```

**28.** Що скаже компілятор?

**main.ts**

```ts
import lib from "missing-lib";
```

**29.** Що скаже компілятор?

**shims.d.ts**

```ts
declare module "*.svg" {
  const url: string;
  export default url;
}
```

**main.ts**

```ts
import logo from "./logo.svg";
const n: number = logo;
```

**30.** Звідки беруться `.d.ts` файли в проєкті?

### Рівень 4. Augmentation, declare global, namespace

**31.** Який тип має `r`?

**node_modules/lib/index.d.ts**

```ts
export interface Options {
  a: number;
}
```

**aug.ts**

```ts
import "lib";
declare module "lib" {
  interface Options {
    b?: string;
  }
}
```

**main.ts**

```ts
import type { Options } from "lib";
type K = keyof Options;
declare const k: K;
const r = k;
```

**32.** Що скаже компілятор?

**node_modules/lib/index.d.ts**

```ts
export interface Options {
  a: number;
}
```

**aug.ts**

```ts
import "lib";
declare module "lib" {
  interface Options {
    a: string;
  }
}
```

**33.** Що скаже компілятор?

**g.ts**

```ts
declare global {
  var APP: string;
}
```

**34.** Який тип має `r`?

**g.ts**

```ts
export {};
declare global {
  var APP: { version: number };
}
```

**main.ts**

```ts
const r = APP.version;
```

**35.** Який тип має `r`?

**g.ts**

```ts
export {};
declare global {
  interface Array<T> {
    sum(): number;
  }
}
```

**main.ts**

```ts
const r = [1, 2].sum();
```

**36.** Що виведе програма?

```ts
namespace NS {
  export const a = 1;
  const hidden = 2;
  export function sum() {
    return a + hidden;
  }
}
console.log(NS.a, NS.sum(), (NS as any).hidden);
```

**37.** Що скаже компілятор з `erasableSyntaxOnly`?

```ts
namespace NS {
  export const a = 1;
}
```

**38.** Що скаже компілятор з `erasableSyntaxOnly`?

```ts
namespace NS {
  export type T = number;
}
const x: NS.T = 1;
```

**39.** Які типи мають `v` і `r`?

```ts
declare function lib(x: string): number;
declare namespace lib {
  const version: string;
}
const v = lib.version;
const r = lib("a");
```

**40.** Чому augmentation (`declare module "lib" {...}`) треба писати у файлі з `import` чи `export`?

### Рівень 5. Практика

**41.** Напишіть оголошення для глобальної функції `gtag(command: "event", name: string, params?: Record<string, unknown>): void`.

**42.** Напишіть wildcard-оголошення для імпорту `*.md` як рядка.

**43.** Доповніть глобальний `Window` полем `dataLayer: unknown[]` з файлу-модуля.

**44.** Оголосіть тип змінних оточення `NodeEnv` з обов’язковими `DATABASE_URL: string` і `PORT?: string` та функцію `readEnv(): NodeEnv`.

**45.** Опишіть `.d.ts` для CommonJS-модуля, що експортує функцію `slug(s: string): string` з властивістю `separator: string`.

**46.** Який тип має `r`?

**node_modules/old/index.d.ts**

```ts
declare function old(n: number): string;
export = old;
```

**main.ts**

```ts
import old from "old";
const r = old(1);
```

**47.** Чому в `declare global` глобальні змінні оголошують через `var`?

**48.** Чому в `nodenext` в імпорті пишуть `./math.js`, хоча файл `math.ts`?

**49.** Що таке barrel-файл і чим він може шкодити?

**50.** Що робить `skipLibCheck: true` і чому її часто вмикають?

### Відповіді

1. a.ts, рядок 1: `TS2393: Duplicate function implementation.`; b.ts, рядок 1: `TS2393: Duplicate function implementation.`
2. Компілюється без помилок
3. Компілюється без помилок
4. b.ts, рядок 1: `TS2304: Cannot find name 'x'.`
5. `number`
6. b.ts, рядок 1: `TS2305: Module '"./a"' has no exported member 'b'.`
7. `typeof A`
8. a.ts, рядок 1: `TS2323: Cannot redeclare exported variable 'default'.`; a.ts, рядок 1: `TS2393: Duplicate function implementation.`; a.ts, рядок 2: `TS2323: Cannot redeclare exported variable 'default'.`; a.ts, рядок 2: `TS2393: Duplicate function implementation.`
9. b.ts, рядок 3: `TS2693: 'T' only refers to a type, but is being used as a value here.`
10. Наявність хоча б одного `import` або `export` на верхньому рівні (або опція `moduleDetection: "force"`); інакше файл — скрипт і його оголошення глобальні
11. main.ts, рядок 2: `TS1361: 'C' cannot be used as a value because it was imported using 'import type'.`
12. Компілюється без помилок
13. main.ts, рядок 1: `TS1484: 'T' is a type and must be imported using a type-only import when 'verbatimModuleSyntax' is enabled.`
14. Компілюється без помилок
15. `"dev"`
16. main.ts, рядок 2: `TS1361: 'config' cannot be used as a value because it was imported using 'import type'.`
17. `{ id: number; }`
18. app.ts, рядок 2: `TS2322: Type 'string' is not assignable to type 'number'.`
19. Щоб інструменти, які компілюють файли поодинці (esbuild, SWC, Babel), знали, що імпорт можна видалити: інакше в JS може лишитися імпорт модуля, якого немає в рантаймі, або виконатися побічний ефект модуля
20. Просте правило емісії: імпорти й експорти без `type` лишаються в JS як є, а з `type` — видаляються; TS вимагає позначати типові імпорти явно
21. `number`
22. lib.d.ts, рядок 1: `TS1183: An implementation cannot be declared in ambient contexts.`
23. `boolean`
24. `ReferenceError`
25. Помилка `TS1039: Initializers are not allowed in ambient contexts.`
26. `{ [x: string]: unknown; }`
27. `any`
28. main.ts, рядок 1: `TS2307: Cannot find module 'missing-lib' or its corresponding type declarations.`
29. main.ts, рядок 2: `TS2322: Type 'string' is not assignable to type 'number'.`
30. Генерує компілятор з `.ts` (`declaration: true`); пишуть вручну для JS-коду; встановлюють пакети `@types/*`; також це файли стандартної бібліотеки (`lib.*.d.ts`)
31. `"a" | "b"`
32. aug.ts, рядок 4: `TS2717: Subsequent property declarations must have the same type.  Property 'a' must be of type 'number', but here has type 'string'.`
33. g.ts, рядок 1: `TS2669: Augmentations for the global scope can only be directly nested in external modules or ambient module declarations.`
34. `number`
35. `number`
36. `1 3 undefined`
37. Помилка `TS1294: This syntax is not allowed when 'erasableSyntaxOnly' is enabled.`
38. Компілюється без помилок
39. v: `string`; r: `number`
40. У скрипті `declare module "lib"` — це нове ambient-оголошення модуля, яке замінює справжні типи; лише всередині модуля воно стає доповненням наявного модуля
41. Один із розв’язків:

    ```ts
    declare function gtag(command: "event", name: string, params?: Record<string, unknown>): void;
    ```
42. Один із розв’язків:

    ```ts
    declare module "*.md" {
      const content: string;
      export default content;
    }
    ```
43. Один із розв’язків:

    ```ts
    export {};
    declare global {
      interface Window {
        dataLayer: unknown[];
      }
    }
    ```
44. Один із розв’язків:

    ```ts
    interface NodeEnv {
      DATABASE_URL: string;
      PORT?: string;
    }
    declare function readEnv(): NodeEnv;
    ```
45. Один із розв’язків:

    ```ts
    declare function slug(s: string): string;
    declare namespace slug {
      let separator: string;
    }
    ```
46. `string`
47. Лише `var` на верхньому рівні створює властивість глобального об’єкта (`globalThis.X`); `let` і `const` створюють прив’язки, які не є його властивостями
48. TS не переписує шляхи імпортів; у рантаймі Node завантажує скомпільований `math.js` і в ESM вимагає повний шлях з розширенням
49. Файл `index.ts`, що лише реекспортує інші модулі; зручний для публічного API, але змушує завантажувати й перевіряти все дерево модулів, що сповільнює збірку, тести й перевірку типів
50. Пропускає перевірку типів у всіх `.d.ts` (зокрема в `node_modules`); це пришвидшує компіляцію і прибирає помилки через несумісні типи сторонніх бібліотек, але сам ваш код перевіряється як і раніше
