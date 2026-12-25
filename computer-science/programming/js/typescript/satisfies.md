# TypeScript: оператор `satisfies`

`expr satisfies Type` (TS 4.9) перевіряє, що значення відповідає типу, але **не змінює** тип, який TS вивів для значення. Це заповнює прогалину між анотацією (перевіряє, але розширює тип до анотованого) і виведенням (зберігає точний тип, але нічого не перевіряє).

Пов'язані нотатки: [TypeScript — зміст](TypeScript%20—%20зміст.md), [const-assertions.md](const-assertions.md), [type-assertions.md](type-assertions.md), [objects-and-structural-typing.md](objects-and-structural-typing.md), [utility-types.md](utility-types.md).

Під прикладами коду стоїть блок результатів: `ім'я: тип` — тип, який виводить компілятор; `✗ рядок N, TSxxxx` — помилка компілятора в рядку N блоку; `▶` — те, що програма друкує в консоль.

---

## 1. Проблема: анотація «стирає» точний тип

```ts
type Colors = Record<"red" | "green", string | [number, number, number]>;
const palette: Colors = {
  red: [255, 0, 0],
  green: "#00ff00",
};
const r = palette.red;
palette.green.toUpperCase();
```

```text
r: string | [number, number, number]
✗ рядок 7, TS2339: Property 'toUpperCase' does not exist on type 'string | [number, number, number]'.
```

Анотація `: Colors` гарантує, що об'єкт правильний, але після цього тип `palette` — саме `Colors`. TS «забув», що `green` — рядок, а `red` — кортеж: для обох тепер `string | [number, number, number]`.

Без анотації точний тип зберігається, але перевірки немає — друкарська помилка пройде:

```ts
const palette = {
  red: [255, 0, 0],
  gren: "#00ff00",
};
const g = palette.gren.toUpperCase();
```

```text
g: string
```

## 2. Рішення: `satisfies`

```ts
type Colors = Record<"red" | "green", string | [number, number, number]>;
const palette = {
  red: [255, 0, 0],
  green: "#00ff00",
} satisfies Colors;
const r = palette.red;
const g = palette.green.toUpperCase();
const typo = {
  red: [255, 0, 0],
  gren: "#00ff00",
} satisfies Colors;
```

```text
r: [number, number, number]
g: string
✗ рядок 10, TS2561: Object literal may only specify known properties, but 'gren' does not exist in type 'Colors'. Did you mean to write 'green'?
```

`satisfies` робить дві речі:

1. **Перевіряє**: значення мусить бути присвоюваним у `Colors` (включно з перевіркою зайвих властивостей для літерала і наявністю обов'язкових ключів).
2. **Використовує тип як контекст** для виведення: `[255, 0, 0]` виведено як кортеж `[number, number, number]`, а не `number[]`, бо цього вимагає контекстний тип. Але результуючий тип виразу — виведений, а не `Colors`.

## 3. Три інструменти поряд

| | `const x: T = v` | `const x = v satisfies T` | `const x = v as T` |
|---|---|---|---|
| Перевіряє відповідність | так, повністю | так, повністю | лише «чи сумісні взагалі» |
| Тип `x` | `T` | виведений з `v` (звужений контекстом `T`) | `T` |
| Перевірка зайвих властивостей | так | так | ні |
| Відсутні обов'язкові властивості | помилка | помилка | дозволено |
| Безпечність | безпечно | безпечно | можна збрехати |

```ts
type User = { name: string; age: number };
const a: User = { name: "A" };
const b = { name: "B" } satisfies User;
const c = { name: "C" } as User;
const cAge = c.age;
```

```text
cAge: number
✗ рядок 2, TS2741: Property 'age' is missing in type '{ name: string; }' but required in type 'User'.
✗ рядок 3, TS1360: Type '{ name: string; }' does not satisfy the expected type 'User'.
```

`as` дозволив створити `User` без `age` — у рантаймі `c.age` буде `undefined`, а тип каже `number`. Детально про `as` — [type-assertions.md](type-assertions.md).

## 4. Як `satisfies` впливає на виведення літералів

`satisfies` дає контекстний тип, тож літерали розширюються **так само, як при присвоєнні в цей тип**: якщо в контексті є літеральний тип, літерал зберігається.

```ts
type Theme = { mode: "light" | "dark"; size: number };
const t1 = { mode: "dark", size: 12 } satisfies Theme;
const t2 = { mode: "dark", size: 12 } satisfies Record<string, unknown>;
const t3 = { mode: "dark", size: 12 } as const satisfies Theme;
```

```text
t1: { mode: "dark"; size: number; }
t2: { mode: string; size: number; }
t3: { readonly mode: "dark"; readonly size: 12; }
```

- У `t1` `mode` лишився `"dark"`, бо контекстний тип `"light" | "dark"` — union літералів. А `size` став `number`.
- У `t2` контекст `unknown` нічого не підказує — усе розширюється.
- `as const satisfies` — найвужчі типи з перевіркою ([const-assertions.md](const-assertions.md)).

Але властивість лишається **змінюваною** з тим самим виведеним типом:

```ts
type Theme = { mode: "light" | "dark" };
const t = { mode: "dark" } satisfies Theme;
t.mode = "light";
```

```text
✗ рядок 3, TS2322: Type '"light"' is not assignable to type '"dark"'.
```

Тип `t.mode` — `"dark"`, тож навіть `"light"` присвоїти не можна. Якщо властивість має змінюватися, потрібна анотація.

## 5. Типові застосування

### 5.1. Словник з відомими ключами і точними значеннями

```ts
type Route = { path: string; auth?: boolean };
const routes = {
  home: { path: "/" },
  admin: { path: "/admin", auth: true },
} satisfies Record<string, Route>;
type RouteName = keyof typeof routes;
const admin = routes.admin.auth;
routes.missing;
```

```text
RouteName: "home" | "admin"
admin: true
✗ рядок 8, TS2339: Property 'missing' does not exist on type '{ home: { path: string; }; admin: { path: string; auth: true; }; }'.
```

З анотацією `Record<string, Route>` тип ключів був би `string`, і `routes.missing` компілювалось би. З `satisfies` ключі — саме `"home" | "admin"`.

### 5.2. Повнота мапінгу

```ts
type Status = "idle" | "loading" | "error";
const labels = {
  idle: "Очікування",
  loading: "Завантаження",
} satisfies Record<Status, string>;
```

```text
✗ рядок 5, TS1360: Type '{ idle: string; loading: string; }' does not satisfy the expected type 'Record<Status, string>'.
```

Забутий ключ — помилка, а тип `labels` лишається точним.

### 5.3. Функції у конфігах

```ts
type Handlers = Record<string, (input: string) => unknown>;
const handlers = {
  upper: (s) => s.toUpperCase(),
  len: (s) => s.length,
} satisfies Handlers;
const u = handlers.upper("a");
const l = handlers.len("abc");
```

```text
u: string
l: number
```

Параметри `s` отримали тип `string` з контексту, а результати — точні типи кожної функції, а не `unknown`.

### 5.4. Експорт за замовчуванням у конфіг-файлах

```ts
type Config = { port: number; host: string };
export default {
  port: 8080,
  host: "localhost",
} satisfies Config;
```

У конфігах Vite, ESLint, Tailwind цей запис популярний: перевірка без додаткової змінної і без втрати точних типів.

## 6. Обмеження і нюанси

- `satisfies` — це **вираз**, а не оголошення: його можна застосувати будь-де, не лише в `const x = ...`.
- Він не робить значення `readonly` і не фіксує літерали сам по собі (див. §4).
- Помилка `satisfies` повідомляється в місці значення, як при присвоєнні.
- `satisfies` не допомагає, якщо значення приходить ззовні з типом `any`: `any satisfies T` завжди проходить.

```ts
declare const raw: any;
const x = raw satisfies { a: number };
const t = x;
```

```text
t: any
```

## 7. Кілька способів зрозуміти

| Модель | Що вона пояснює |
|---|---|
| **«Перевір, але не переписуй»** | анотація змінює тип змінної, `satisfies` — ні |
| **Тип як підказка для виведення** | `satisfies T` — це контекстна типізація без присвоєння |
| **Тест на етапі компіляції** | як `expect(value).toMatch(Type)`: перевірка є, а значення лишається собою |
| **Протилежність `as`** | `as` змінює тип без перевірки, `satisfies` перевіряє без зміни типу |

### Ключовий приклад: конфіг середовищ

Задача: є конфіг `dev`/`prod` з URL і таймаутом; треба (а) перевірити форму, (б) знати точні ключі, (в) мати точний тип URL.

**Спосіб 1 — анотація.** Перевірка є, але ключі розширилися до `string`, і доступ до неіснуючого середовища не ловиться:

```ts
type Env = { url: `https://${string}`; timeout: number };
const envs: Record<string, Env> = {
  dev: { url: "https://dev.example.com", timeout: 1000 },
  prod: { url: "https://example.com", timeout: 5000 },
};
const s = envs.staging;
```

```text
s: { url: `https://${string}`; timeout: number; }
```

**Спосіб 2 — без нічого.** Точні ключі, але `url` став `string`, і помилка в протоколі пройде:

```ts
const envs = {
  dev: { url: "http://dev.example.com", timeout: 1000 },
};
const u = envs.dev.url;
```

```text
u: string
```

**Спосіб 3 — `satisfies`.** Перевірка + точні ключі:

```ts
type Env = { url: `https://${string}`; timeout: number };
const envs = {
  dev: { url: "https://dev.example.com", timeout: 1000 },
  prod: { url: "https://example.com", timeout: 5000 },
} satisfies Record<string, Env>;
type EnvName = keyof typeof envs;
const u = envs.dev.url;
envs.staging;
```

```text
EnvName: "dev" | "prod"
u: "https://dev.example.com"
✗ рядок 8, TS2339: Property 'staging' does not exist on type '{ dev: { url: "https://dev.example.com"; timeout: number; }; prod: { url: "https://example.com"; timeout: number; }; }'.
```

**Спосіб 4 — `as const satisfies`.** Ще й літеральні значення і `readonly`:

```ts
type Env = { url: `https://${string}`; timeout: number };
const envs = {
  dev: { url: "https://dev.example.com", timeout: 1000 },
} as const satisfies Record<string, Env>;
const u = envs.dev.url;
const t = envs.dev.timeout;
```

```text
u: "https://dev.example.com"
t: 1000
```

## 8. Типові помилки

| Помилка | Чому так | Як правильно |
|---|---|---|
| Анотація `Record<string, T>` для словника з відомими ключами | ключі стають `string` | `satisfies Record<string, T>` |
| `as T` для «перевірки» | `as` не перевіряє відсутні поля | `satisfies T` |
| Очікувати, що `satisfies` зробить тип `T` | тип лишається виведеним | анотація, якщо потрібен саме `T` |
| Змінювати властивість після `satisfies` | тип властивості звужений | анотація для змінюваних даних |
| Чекати `readonly` від `satisfies` | не змінює модифікатори | `as const satisfies` |
| `satisfies` на `any` | `any` проходить будь-яку перевірку | валідувати в рантаймі |

## 9. Шпаргалка

- `v satisfies T` — перевірка «`v` присвоюваний у `T`» + тип виразу = виведений тип `v`.
- Контекст `T` впливає на виведення: кортежі, літерали з union-контекстів, параметри функцій.
- `: T` — тип стає `T`; `as T` — тип стає `T` без чесної перевірки; `satisfies T` — тип не змінюється.
- Найточніше для конфігів: `{...} as const satisfies T`.
- Типові застосування: словники з відомими ключами, повнота `Record<Union, X>`, конфіги, мапи обробників.

---

## Задачі для закріплення

### Рівень 1. Анотація, виведення, satisfies

**1.** Який тип має `p`?

```ts
const c: { port: string | number } = { port: 80 };
const p = c.port;
```

**2.** Який тип має `p`?

```ts
const c = { port: 80 } satisfies { port: string | number };
const p = c.port;
```

**3.** Що скаже компілятор?

```ts
const c = { port: true } satisfies { port: string | number };
```

**4.** Що скаже компілятор?

```ts
const c = { port: 80, extra: 1 } satisfies { port: number };
```

**5.** Що скаже компілятор?

```ts
const c = {} satisfies { port: number };
```

**6.** Що скаже компілятор?

```ts
const c = {} as { port: number };
```

**7.** Який тип має `c`?

```ts
type U = { name: string; age?: number };
const c = { name: "A" } satisfies U;
```

**8.** Що скаже компілятор?

```ts
type U = { name: string; age?: number };
const c = { name: "A" } satisfies U;
c.age;
```

**9.** Який тип має `c`?

```ts
type U = { name: string; age?: number };
const c: U = { name: "A" };
const a = c.age;
```

**10.** Сформулюйте одним реченням різницю між `: T` і `satisfies T`.

### Рівень 2. Вплив на виведення

**11.** Який тип має `c`?

```ts
const c = { pos: [1, 2] } satisfies { pos: [number, number] };
```

**12.** Який тип має `c`?

```ts
const c = { pos: [1, 2] };
```

**13.** Який тип має `c`?

```ts
const c = { m: "a" } satisfies { m: "a" | "b" };
```

**14.** Який тип має `c`?

```ts
const c = { m: "a" } satisfies { m: string };
```

**15.** Який тип має `c`?

```ts
const c = { n: 1 } satisfies { n: 1 | 2 | number };
```

**16.** Що скаже компілятор?

```ts
const c = { m: "a" } satisfies { m: "a" | "b" };
c.m = "b";
```

**17.** Що скаже компілятор?

```ts
const c = { m: "a" } satisfies { m: string };
c.m = "b";
```

**18.** Який тип має `c`?

```ts
const c = { m: "a", xs: [1] } as const satisfies { m: string; xs: readonly number[] };
```

**19.** Що скаже компілятор?

```ts
const c = { xs: [1] } as const satisfies { xs: number[] };
```

**20.** Який тип має `r`?

```ts
const h = { up: (s) => s.toUpperCase() } satisfies Record<string, (s: string) => unknown>;
const r = h.up("x");
```

### Рівень 3. Словники і повнота

**21.** Який тип має `K`?

```ts
const m = { a: 1, b: 2 } satisfies Record<string, number>;
type K = keyof typeof m;
```

**22.** Який тип має `K`?

```ts
const m: Record<string, number> = { a: 1, b: 2 };
type K = keyof typeof m;
```

**23.** Що скаже компілятор?

```ts
const m = { a: 1 } satisfies Record<string, number>;
m.b;
```

**24.** Що скаже компілятор?

```ts
const m: Record<string, number> = { a: 1 };
m.b;
```

**25.** Що скаже компілятор?

```ts
type S = "a" | "b" | "c";
const m = { a: 1, b: 2 } satisfies Record<S, number>;
```

**26.** Що скаже компілятор?

```ts
type S = "a" | "b";
const m = { a: 1, b: 2, c: 3 } satisfies Record<S, number>;
```

**27.** Що скаже компілятор?

```ts
type S = "a" | "b";
const m = { a: 1 } satisfies Partial<Record<S, number>>;
```

**28.** Який тип має `v`?

```ts
const icons = { home: "🏠", user: "👤" } satisfies Record<string, string>;
const v = icons.home;
```

**29.** Що виведе програма?

```ts
const labels = { idle: "wait", done: "ok" } satisfies Record<"idle" | "done", string>;
console.log(Object.keys(labels).length, labels.done);
```

**30.** Чому для словника з наперед відомими ключами `satisfies Record<string, V>` кращий за анотацію?

### Рівень 4. satisfies проти as і нюанси

**31.** Що скаже компілятор?

```ts
type P = { x: number; y: number };
const p = { x: 1 } as P;
```

**32.** Що скаже компілятор?

```ts
type P = { x: number; y: number };
const p = { x: "1" } as P;
```

**33.** Що скаже компілятор?

```ts
type P = { x: number; y: number };
const p = { x: 1 } satisfies P;
```

**34.** Що виведе програма?

```ts
type P = { x: number; y: number };
const p = { x: 1 } as P;
console.log(p.y + 1);
```

**35.** Який тип має `x`?

```ts
declare const raw: any;
const x = raw satisfies { a: number };
```

**36.** Що скаже компілятор?

```ts
declare const raw: unknown;
const x = raw satisfies { a: number };
```

**37.** Який тип має `r`?

```ts
function f(x: number) {
  return { x } satisfies { x: number | string };
}
const r = f(1);
```

**38.** Що скаже компілятор?

```ts
const xs = [1, "a"] satisfies number[];
```

**39.** Який тип має `t`?

```ts
const t = [1, "a"] satisfies [number, string];
```

**40.** Чим `satisfies` протилежний `as`?

### Рівень 5. Практика

**41.** Опишіть об’єкт `statusText` для `type Status = 200 | 404 | 500`, щоб кожен код мав рядковий опис, пропуск коду був помилкою, а значення мали літеральні типи.

**42.** Опишіть мапу парсерів `parsers` (ключ → функція `(raw: string) => unknown`) з парсерами `int` і `bool`, щоб `parsers.int("1")` мав тип `number`.

**43.** Опишіть масив `menu` з пунктів `{ label: string; href: \`/${string}\` }` так, щоб `menu[0].href` мав тип літерала.

**44.** Опишіть `theme` з кольорами (`primary`, `secondary`) — рядками, що починаються з `#`, і перевіркою, що інших ключів немає.

**45.** Напишіть функцію `defineConfig<T extends Config>(c: T): T` для `Config = { port: number; host: string }`, щоб виклик перевіряв форму, але повертав точний тип (як у Vite).

**46.** Чим `defineConfig(c)` з generic-обмеженням схожий на `satisfies`?

**47.** Коли все ж краще анотація, ніж `satisfies`?

**48.** Чому `{ m: "a" } satisfies { m: string }` дає `m: string`, а `satisfies { m: "a" | "b" }` — `m: "a"`?

**49.** Чи впливає `satisfies` на згенерований JS?

**50.** Як поводиться `satisfies`, якщо значення має тип `any`?

### Відповіді

1. `string | number`
2. `number`
3. Помилка `TS2322: Type 'boolean' is not assignable to type 'string | number'.`
4. Помилка `TS2353: Object literal may only specify known properties, and 'extra' does not exist in type '{ port: number; }'.`
5. Помилка `TS1360: Type '{}' does not satisfy the expected type '{ port: number; }'.`
6. Компілюється без помилок
7. `{ name: string; }`
8. Помилка `TS2339: Property 'age' does not exist on type '{ name: string; }'.`
9. `number | undefined`
10. Обидва перевіряють, що значення відповідає `T`, але анотація робить типом змінної `T`, а `satisfies` лишає виведений тип значення
11. `{ pos: [number, number]; }`
12. `{ pos: number[]; }`
13. `{ m: "a"; }`
14. `{ m: string; }`
15. `{ n: number; }`
16. Помилка `TS2322: Type '"b"' is not assignable to type '"a"'.`
17. Компілюється без помилок
18. `{ readonly m: "a"; readonly xs: readonly [1]; }`
19. Компілюється без помилок
20. `string`
21. `"a" | "b"`
22. `string`
23. Помилка `TS2339: Property 'b' does not exist on type '{ a: number; }'.`
24. Компілюється без помилок
25. Помилка `TS1360: Type '{ a: number; b: number; }' does not satisfy the expected type 'Record<S, number>'.`
26. Помилка `TS2353: Object literal may only specify known properties, and 'c' does not exist in type 'Record<S, number>'.`
27. Компілюється без помилок
28. `string`
29. `2 ok`
30. Анотація розширює тип ключів до `string`, тож будь-який ключ «існує»; `satisfies` перевіряє значення, але зберігає точний union ключів
31. Компілюється без помилок
32. Помилка `TS2352: Conversion of type '{ x: string; }' to type 'P' may be a mistake because neither type sufficiently overlaps with the other. If this was intentional, convert the expression to 'unknown' first.`
33. Помилка `TS1360: Type '{ x: number; }' does not satisfy the expected type 'P'.`
34. `NaN`
35. `any`
36. Помилка `TS1360: Type 'unknown' does not satisfy the expected type '{ a: number; }'.`
37. `{ x: number; }`
38. Помилка `TS2322: Type 'string' is not assignable to type 'number'.`
39. `[number, string]`
40. `as` змінює тип виразу без повноцінної перевірки (можна «збрехати»), `satisfies` повністю перевіряє, але не змінює тип
41. Один із розв’язків:

    ```ts
    type Status = 200 | 404 | 500;
    const statusText = { 200: "OK", 404: "Not Found", 500: "Server Error" } as const satisfies Record<Status, string>;
    ```
42. Один із розв’язків:

    ```ts
    const parsers = {
      int: (raw) => Number.parseInt(raw, 10),
      bool: (raw) => raw === "true",
    } satisfies Record<string, (raw: string) => unknown>;
    ```
43. Один із розв’язків:

    ```ts
    const menu = [
      { label: "Home", href: "/" },
      { label: "Docs", href: "/docs" },
    ] as const satisfies readonly { label: string; href: `/${string}` }[];
    ```
44. Один із розв’язків:

    ```ts
    type Hex = `#${string}`;
    const theme = { primary: "#000", secondary: "#fff" } satisfies Record<"primary" | "secondary", Hex>;
    ```
45. Один із розв’язків:

    ```ts
    type Config = { port: number; host: string };
    function defineConfig<const T extends Config>(c: T): T {
      return c;
    }
    ```
46. Обидва перевіряють, що значення відповідає типу (тут — обмеженню `T extends Config`), і зберігають точний виведений тип значення
47. Коли змінна має змінюватися в межах ширшого типу (наприклад, `let state: State`), коли потрібен саме тип `T` у публічному API або коли точний виведений тип не потрібен
48. Розширення літералів залежить від контекстного типу: якщо в контексті є літеральні типи, літерал зберігається; якщо лише `string`, він розширюється
49. Ні: як і всі типові конструкції, він стирається повністю, лишається саме значення
50. Перевірка завжди проходить, а тип результату лишається `any` — `satisfies` не захищає від `any`
