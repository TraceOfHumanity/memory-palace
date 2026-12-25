# TypeScript: template literal types — шаблонні рядкові типи

**Template literal type** (TS 4.1) — рядковий тип, записаний як шаблонний рядок JS: `` `user-${number}` ``. Він описує множину рядків заданої форми. Підставляючи в шаблон union, отримують усі комбінації; поєднуючи з `infer`, розбирають рядки на частини. Разом з вбудованими `Uppercase`, `Capitalize` тощо це дає типобезпечні імена подій, CSS-класи, маршрути, ключі перекладів.

Пов'язані нотатки: [TypeScript — зміст](TypeScript%20—%20зміст.md), [infer.md](infer.md), [mapped-types.md](mapped-types.md), [conditional-types.md](conditional-types.md), [recursive-types.md](recursive-types.md), [union-and-intersection-types.md](union-and-intersection-types.md).

Під прикладами коду стоїть блок результатів: `ім'я: тип` — тип, який виводить компілятор; `✗ рядок N, TSxxxx` — помилка компілятора в рядку N блоку; `▶` — те, що програма друкує в консоль.

---

## 1. Синтаксис

```ts
type Greeting = `hello ${string}`;
const a: Greeting = "hello world";
const b: Greeting = "hello ";
const c: Greeting = "hi world";
type Id = `user-${number}`;
const d: Id = "user-42";
const e: Id = "user-4.2";
const f: Id = "user-abc";
```

```text
✗ рядок 4, TS2322: Type '"hi world"' is not assignable to type '`hello ${string}`'.
✗ рядок 8, TS2322: Type '"user-abc"' is not assignable to type '`user-${number}`'.
```

- Усередині `${...}` пишуть **тип**, а не значення.
- Дозволені типи: `string`, `number`, `bigint`, `boolean`, `null`, `undefined`, їхні літерали та union. Об'єкти й `symbol` — ні.
- `${number}` приймає будь-який непорожній рядок, який `Number(...)` перетворює на скінченне число: `"42"`, `"4.2"`, `"1e3"`, `"0x10"`, `".5"` і навіть `" 1"` з пробілом. Не приймає `"abc"`, `""` і `"Infinity"`.

```ts
type Ok = `${boolean}-${null}`;
type Bad = `${object}`;
type Sym = `${symbol}`;
```

```text
Ok: "false-null" | "true-null"
✗ рядок 2, TS2322: Type 'object' is not assignable to type 'string | number | bigint | boolean | null | undefined'.
✗ рядок 3, TS2322: Type 'symbol' is not assignable to type 'string | number | bigint | boolean | null | undefined'.
```

## 2. Union у шаблоні — декартів добуток

Якщо підставити union, TS генерує **усі комбінації**:

```ts
type Size = "sm" | "md" | "lg";
type Color = "red" | "blue";
type ClassName = `btn-${Size}-${Color}`;
type Axis = `${"x" | "y"}${"" | "-reverse"}`;
```

```text
ClassName: "btn-sm-red" | "btn-sm-blue" | "btn-md-red" | "btn-md-blue" | "btn-lg-red" | "btn-lg-blue"
Axis: "x" | "y" | "x-reverse" | "y-reverse"
```

`3 × 2 = 6` варіантів. Варто пам'ятати про розмір: TS обмежує union приблизно 100 000 членів, і великі добутки сповільнюють компілятор або дають помилку «Expression produces a union type that is too complex to represent».

## 3. Вбудовані перетворення рядків

```ts
type A = Uppercase<"hello">;
type B = Lowercase<"HeLLo">;
type C = Capitalize<"hello world">;
type D = Uncapitalize<"Hello">;
type E = Capitalize<"click" | "scroll">;
type F = Uppercase<string>;
```

```text
A: "HELLO"
B: "hello"
C: "Hello world"
D: "hello"
E: "Click" | "Scroll"
F: Uppercase<string>
```

Ці чотири типи — **intrinsic**: реалізовані всередині компілятора, а не через умовні типи. Вони розподіляються по union.

## 4. Перевірка форми рядка

```ts
type Hex = `#${string}`;
type Route = `/${string}`;
type Email = `${string}@${string}.${string}`;
function go(r: Route) {
  return r;
}
go("/home");
go("home");
const mail: Email = "a@b.c";
const notMail: Email = "a.b";
```

```text
✗ рядок 8, TS2345: Argument of type '"home"' is not assignable to parameter of type '`/${string}`'.
✗ рядок 10, TS2322: Type '"a.b"' is not assignable to type '`${string}@${string}.${string}`'.
```

Це перевірка лише **на етапі компіляції** і лише для літералів. Рядок, що прийшов з `input.value` (тип `string`), не пройде без перевірки в рантаймі:

```ts
type Route = `/${string}`;
declare const fromInput: string;
const r: Route = fromInput;
function isRoute(s: string): s is Route {
  return s.startsWith("/");
}
if (isRoute(fromInput)) {
  const ok: Route = fromInput;
}
```

```text
✗ рядок 3, TS2322: Type 'string' is not assignable to type '`/${string}`'.
```

## 5. `infer` у шаблонах — розбір рядка

```ts
type GetPrefix<S> = S extends `${infer P}:${string}` ? P : never;
type A = GetPrefix<"user:42">;
type Trim<S extends string> = S extends ` ${infer R}` | `${infer R} ` ? Trim<R> : S;
type B = Trim<"  hi  ">;
type Replace<S extends string, From extends string, To extends string> = S extends `${infer L}${From}${infer R}` ? `${L}${To}${R}` : S;
type C = Replace<"a-b-c", "-", "+">;
type ReplaceAll<S extends string, From extends string, To extends string> = S extends `${infer L}${From}${infer R}` ? `${L}${To}${ReplaceAll<R, From, To>}` : S;
type D = ReplaceAll<"a-b-c", "-", "+">;
```

```text
A: "user"
B: "hi"
C: "a+b-c"
D: "a+b+c"
```

Правила зіставлення ([infer.md](infer.md), §6):

- `infer` перед літеральним фрагментом захоплює найкоротший шматок до першого входження фрагмента;
- `${infer C}${string}` захоплює рівно один перший символ;
- останній `infer` у шаблоні забирає все, що лишилось.

### 5.1. Перетворення регістру імен

```ts
type CamelCase<S extends string> = S extends `${infer H}_${infer T}` ? `${Lowercase<H>}${Capitalize<CamelCase<T>>}` : Lowercase<S>;
type A = CamelCase<"user_first_name">;
type KebabCase<S extends string> = S extends `${infer C}${infer R}`
  ? `${C extends Uppercase<C> ? (C extends Lowercase<C> ? C : `-${Lowercase<C>}`) : C}${KebabCase<R>}`
  : S;
type B = KebabCase<"backgroundColor">;
```

```text
A: "userFirstName"
B: "background-color"
```

Перевірка `C extends Uppercase<C>` визначає, чи символ уже великий. Друга перевірка `C extends Lowercase<C>` потрібна для символів без регістру (цифри, `-`): вони рівні і своєму `Uppercase`, і `Lowercase`.

### 5.2. Рядок → число і назад

```ts
type ToNum<S> = S extends `${infer N extends number}` ? N : never;
type A = ToNum<"42">;
type ToStr<N extends number> = `${N}`;
type B = ToStr<7>;
type Len<S extends string, Acc extends unknown[] = []> = S extends `${string}${infer R}` ? Len<R, [...Acc, 0]> : Acc["length"];
type C = Len<"hello">;
```

```text
A: 42
B: "7"
C: 5
```

Останній приклад — довжина рядка через кортеж-лічильник ([recursive-types.md](recursive-types.md)).

## 6. Template literal types + mapped types

Найпотужніше поєднання — генерувати імена властивостей ([mapped-types.md](mapped-types.md), §4):

```ts
type User = { name: string; age: number };
type Events<T> = { [K in keyof T as `${string & K}Changed`]: (value: T[K]) => void };
type UE = Events<User>;
type Watch<T> = {
  on<K extends string & keyof T>(event: `${K}Changed`, cb: (value: T[K]) => void): void;
};
declare const w: Watch<User>;
w.on("ageChanged", (v) => {
  const n = v;
});
w.on("emailChanged", () => {});
```

```text
UE: { nameChanged: (value: string) => void; ageChanged: (value: number) => void; }
n: number
✗ рядок 11, TS2345: Argument of type '"emailChanged"' is not assignable to parameter of type '"ageChanged" | "nameChanged"'.
```

У другому варіанті `K` виводиться з **рядка** `"ageChanged"`: TS зіставляє аргумент з шаблоном `` `${K}Changed` `` і отримує `K = "age"`.

## 7. Шаблонні ключі в index signatures

```ts
type DataAttrs = { [key: `data-${string}`]: string };
const el: DataAttrs = { "data-id": "1", "data-role": "x" };
const bad: DataAttrs = { id: "1" };
type CssVars = { [key: `--${string}`]: string | number };
const vars: CssVars = { "--gap": 4, "--color": "red" };
```

```text
✗ рядок 3, TS2353: Object literal may only specify known properties, and 'id' does not exist in type 'DataAttrs'.
```

## 8. Звуження шаблонних типів

Перевірки рядка в рантаймі звужують union літералів, але не «загальний» шаблон:

```ts
type Evt = `on${"Click" | "Key"}`;
function f(e: Evt) {
  if (e === "onClick") {
    const c = e;
  } else {
    const k = e;
  }
}
function g(s: string) {
  if (s.startsWith("on")) {
    const x = s;
  }
}
```

```text
c: "onClick"
k: "onKey"
x: string
```

`startsWith` не є предикатом типу, тож для `string` нічого не звужує. Потрібен власний предикат (§4).

## 9. Кілька способів зрозуміти

| Модель | Що вона пояснює |
|---|---|
| **Шаблонний рядок для типів** | той самий синтаксис, але підставляються типи, а не значення |
| **Регулярний вираз зі спрощеним синтаксисом** | `` `#${string}` `` ≈ `/^#.*$/`; `infer` — група захоплення |
| **Декартів добуток множин** | union у кількох «дірках» → усі комбінації |
| **Генератор ключів** | разом з mapped types створює `onX`, `getX`, `x-changed` автоматично |

### Ключовий приклад: типізовані ключі перекладів

Задача: є словник перекладів з вкладеністю; функція `t("home.title")` має приймати лише існуючі шляхи.

```ts
const dict = {
  home: { title: "Головна", subtitle: "Ласкаво просимо" },
  auth: { login: "Увійти", errors: { wrong: "Невірний пароль" } },
};
```

**Спосіб 1 — вручну перелічити** (дублювання):

```ts
type Key = "home.title" | "home.subtitle" | "auth.login" | "auth.errors.wrong";
```

**Спосіб 2 — рекурсивний тип шляхів з template literal types:**

```ts
const dict = {
  home: { title: "Головна", subtitle: "Ласкаво просимо" },
  auth: { login: "Увійти", errors: { wrong: "Невірний пароль" } },
};
type Paths<T> = { [K in keyof T & string]: T[K] extends string ? K : `${K}.${Paths<T[K]>}` }[keyof T & string];
type Key = Paths<typeof dict>;
```

```text
Key: "home.title" | "home.subtitle" | "auth.login" | "auth.errors.wrong"
```

**Спосіб 3 — функція з перевіркою аргументу:**

```ts
const dict = {
  home: { title: "Головна" },
  auth: { errors: { wrong: "Невірний пароль" } },
};
type Paths<T> = { [K in keyof T & string]: T[K] extends string ? K : `${K}.${Paths<T[K]>}` }[keyof T & string];
declare function t(key: Paths<typeof dict>): string;
t("home.title");
t("auth.errors.wrong");
t("auth.errors");
t("home.tittle");
```

```text
✗ рядок 9, TS2345: Argument of type '"auth.errors"' is not assignable to parameter of type 'Paths<{ home: { title: string; }; auth: { errors: { wrong: string; }; }; }>'.
✗ рядок 10, TS2345: Argument of type '"home.tittle"' is not assignable to parameter of type 'Paths<{ home: { title: string; }; auth: { errors: { wrong: string; }; }; }>'.
```

**Спосіб 4 — рантайм-реалізація з тим самим типом:**

```ts
const dict = {
  home: { title: "Головна" },
  auth: { errors: { wrong: "Невірний пароль" } },
};
type Paths<T> = { [K in keyof T & string]: T[K] extends string ? K : `${K}.${Paths<T[K]>}` }[keyof T & string];
function t(key: Paths<typeof dict>): string {
  let cur: unknown = dict;
  for (const part of key.split(".")) cur = (cur as Record<string, unknown>)[part];
  return String(cur);
}
console.log(t("auth.errors.wrong"), t("home.title"));
```

```text
▶ Невірний пароль Головна
```

## 10. Типові помилки

| Помилка | Чому так | Як правильно |
|---|---|---|
| Чекати, що `` `${string}@${string}` `` валідує email у рантаймі | лише літерали на етапі компіляції | предикат/регулярний вираз у рантаймі |
| Присвоїти `string` у шаблонний тип | `string` ширший | звужувати предикатом |
| `` `${K}` `` з `K extends keyof T` | `K` може бути `symbol` | `string & K` |
| Великі декартові добутки | union вибухає | менше комбінацій, `string` у «дірці» |
| Чекати жадібного `infer` | захоплення ліниве | рекурсія або інший порядок |
| `startsWith` для звуження | не предикат | власний предикат `s is ...` |
| `${number}` для «цілого числа» | приймає і `"4.2"`, `"1e3"`, `"0x10"`, `" 1"` | додаткова перевірка або власний тип |

## 11. Шпаргалка

- `` `prefix-${string}` ``, `` `${number}px` ``, `` `${boolean}` ``.
- Union у шаблоні → декартів добуток.
- `Uppercase`, `Lowercase`, `Capitalize`, `Uncapitalize` — intrinsic, розподільні.
- `` S extends `${infer A}${Sep}${infer B}` `` — розбір; `` `${infer N extends number}` `` — у число.
- З mapped types: `` [K in keyof T as `on${Capitalize<string & K>}`] ``.
- Шаблонні ключі: `` { [k: `data-${string}`]: string } ``.
- Виведення з рядка: `` (event: `${K}Changed`) `` → `K`.
- Перевірки лише на етапі компіляції; для даних з рантайму — предикати.

---

## Задачі для закріплення

### Рівень 1. Синтаксис і перевірка форми

**1.** Що скаже компілятор?

```ts
type P = `${number}px`;
const a: P = "10px";
const b: P = "10";
const c: P = "px";
```

**2.** Що скаже компілятор?

```ts
type H = `#${string}`;
const a: H = "#";
const b: H = "fff";
```

**3.** Що скаже компілятор?

```ts
type B = `is-${boolean}`;
const a: B = "is-true";
const b: B = "is-yes";
```

**4.** Що скаже компілятор?

```ts
type N = `${number}`;
const a: N = "1e3";
const b: N = "Infinity";
```

**5.** Що скаже компілятор?

```ts
type X = `${{ a: 1 }}`;
```

**6.** Який тип має `X`?

```ts
type X = `${"a" | "b"}${1 | 2}`;
```

**7.** Який тип має `X`?

```ts
type X = `${true}-${null}-${undefined}`;
```

**8.** Який тип має `X`?

```ts
type X = `${string}` extends string ? "y" : "n";
```

**9.** Який тип має `X`?

```ts
type X = "abc" extends `a${string}` ? "y" : "n";
```

**10.** Що скаже компілятор?

```ts
type R = `/${string}`;
declare const s: string;
const r: R = s;
```

### Рівень 2. Вбудовані перетворення і добутки

**11.** Який тип має `X`?

```ts
type X = Uppercase<"ab" | "cd">;
```

**12.** Який тип має `X`?

```ts
type X = Capitalize<"hELLO">;
```

**13.** Який тип має `X`?

```ts
type X = Uncapitalize<"ABC">;
```

**14.** Який тип має `X`?

```ts
type X = `on${Capitalize<"click" | "focus">}`;
```

**15.** Який тип має `X`?

```ts
type V = "top" | "bottom";
type H = "left" | "right";
type X = `${V}-${H}`;
```

**16.** Який тип має `X` і скільки в ньому членів?

```ts
type L = "a" | "b" | "c";
type X = `${L}${L}`;
```

**17.** Який тип має `X`?

```ts
type X = Lowercase<string>;
```

**18.** Який тип має `X`?

```ts
type X = "ABC" extends Uppercase<"ABC"> ? "upper" : "not";
```

**19.** Який тип має `X`?

```ts
type X = "1" extends Uppercase<"1"> ? ("1" extends Lowercase<"1"> ? "no case" : "upper") : "lower";
```

**20.** Що означає, що `Uppercase` — intrinsic-тип?

### Рівень 3. infer у шаблонах

**21.** Який тип має `X`?

```ts
type Pre<S> = S extends `${infer P}/${string}` ? P : never;
type X = Pre<"api/v1/users">;
```

**22.** Який тип має `X`?

```ts
type Suf<S> = S extends `${string}.${infer E}` ? E : never;
type X = Suf<"index.d.ts">;
```

**23.** Який тип має `X`?

```ts
type Rep<S extends string, F extends string, T extends string> = S extends `${infer L}${F}${infer R}` ? `${L}${T}${R}` : S;
type X = Rep<"a.b.c", ".", "/">;
```

**24.** Який тип має `X`?

```ts
type RepAll<S extends string, F extends string, T extends string> = S extends `${infer L}${F}${infer R}` ? `${L}${T}${RepAll<R, F, T>}` : S;
type X = RepAll<"a.b.c", ".", "/">;
```

**25.** Який тип має `X`?

```ts
type Tr<S extends string> = S extends ` ${infer R}` | `${infer R} ` ? Tr<R> : S;
type X = Tr<"  pad  ">;
```

**26.** Який тип має `X`?

```ts
type Cc<S extends string> = S extends `${infer H}-${infer T}` ? `${H}${Capitalize<Cc<T>>}` : S;
type X = Cc<"border-top-width">;
```

**27.** Який тип має `X`?

```ts
type Chars<S extends string> = S extends `${infer C}${infer R}` ? [C, ...Chars<R>] : [];
type X = Chars<"abc">;
```

**28.** Який тип має `X`?

```ts
type L<S extends string, A extends unknown[] = []> = S extends `${string}${infer R}` ? L<R, [...A, 0]> : A["length"];
type X = L<"typescript">;
```

**29.** Який тип має `X`?

```ts
type N<S> = S extends `${infer V extends number}` ? V : never;
type X = N<"007">;
```

**30.** Який тип має `X`?

```ts
type Rev<S extends string> = S extends `${infer C}${infer R}` ? `${Rev<R>}${C}` : "";
type X = Rev<"abc">;
```

### Рівень 4. З mapped types і функціями

**31.** Який тип має `X`?

```ts
type U = { id: number; name: string };
type X = { [K in keyof U as `${K}_v2`]: U[K] };
```

**32.** Який тип має `X`?

```ts
type U = { id: number; name: string };
type X = { [K in keyof U as `get${Capitalize<K>}`]: () => U[K] };
```

**33.** Який тип має `v`?

```ts
type U = { name: string; age: number };
declare function on<K extends keyof U & string>(e: `${K}:change`, cb: (v: U[K]) => void): void;
on("age:change", (v) => {
  const x = v;
});
```

**34.** Що скаже компілятор?

```ts
type U = { name: string };
declare function on<K extends keyof U & string>(e: `${K}:change`, cb: (v: U[K]) => void): void;
on("nick:change", () => {});
```

**35.** Що скаже компілятор?

```ts
type D = { [k: `data-${string}`]: string };
const d: D = { "data-x": "1", "aria-x": "2" };
```

**36.** Який тип має `X`?

```ts
type Css = { [k: `--${string}`]: number };
declare const c: Css;
const X = c["--gap"];
```

**37.** Який тип має `r`?

```ts
type Evt = `on${"A" | "B"}`;
function f(e: Evt) {
  if (e !== "onA") {
    const r = e;
  }
}
```

**38.** Який тип має `x`?

```ts
function f(s: string) {
  if (s.startsWith("#")) {
    const x = s;
  }
}
```

**39.** Що виведе програма?

```ts
function camel(s: string) {
  return s.replace(/_(\w)/g, (_, c: string) => c.toUpperCase());
}
console.log(camel("user_first_name"));
```

**40.** Що виведе програма?

```ts
const sizes = ["sm", "md"] as const;
const colors = ["red", "blue"] as const;
type Cls = `${(typeof sizes)[number]}-${(typeof colors)[number]}`;
const all: Cls[] = sizes.flatMap((s) => colors.map((c) => `${s}-${c}` as const));
console.log(all);
```

**41.** Як TS виводить `K` з аргументу `"age:change"` для параметра типу `` `${K}:change` ``?

### Рівень 5. Практика

**42.** Напишіть `TrimRight<S>` — прибрати пробіли праворуч.

**43.** Напишіть `SnakeToCamel<S>`: `"a_b_c"` → `"aBC"`.

**44.** Напишіть `StartsWith<S, P>` → `true`/`false`.

**45.** Напишіть `Join<T, D>` — склеїти кортеж рядків через роздільник.

**46.** Опишіть тип `CssLength` — число з одиницями `px`, `rem` або `%`, і функцію `pad(v: CssLength)`.

**47.** Напишіть `Paths<T>` — union шляхів через крапку до всіх листових значень вкладеного об’єкта з рядковими листами.

**48.** Чому шаблонний тип не захищає від неправильних даних з форми чи API?

**49.** Чим небезпечні великі декартові добутки в шаблонних типах?

**50.** Як працює підрахунок довжини рядка в задачі 28?

### Відповіді

1. Рядок 3: `` TS2322: Type '"10"' is not assignable to type '`${number}px`'. ``; рядок 4: `` TS2322: Type '"px"' is not assignable to type '`${number}px`'. ``
2. Рядок 3: `` TS2322: Type '"fff"' is not assignable to type '`#${string}`'. ``
3. Рядок 3: `TS2322: Type '"is-yes"' is not assignable to type '"is-false" | "is-true"'.`
4. Рядок 3: `` TS2322: Type '"Infinity"' is not assignable to type '`${number}`'. ``
5. Помилка `TS2322: Type '{ a: 1; }' is not assignable to type 'string | number | bigint | boolean | null | undefined'.`
6. `"a1" | "a2" | "b1" | "b2"`
7. `"true-null-undefined"`
8. `"y"`
9. `"y"`
10. Помилка `` TS2322: Type 'string' is not assignable to type '`/${string}`'. ``
11. `"AB" | "CD"`
12. `"HELLO"`
13. `"aBC"`
14. `"onClick" | "onFocus"`
15. `"top-left" | "top-right" | "bottom-left" | "bottom-right"`
16. `"bc" | "ab" | "aa" | "ac" | "ba" | "bb" | "ca" | "cb" | "cc"`
17. `Lowercase<string>`
18. `"upper"`
19. `"no case"`
20. Він реалізований всередині компілятора, а не через умовні чи mapped types; його визначення в lib-файлі — просто `intrinsic`
21. `"api"`
22. `"d.ts"`
23. `"a/b.c"`
24. `"a/b/c"`
25. `"pad"`
26. `"borderTopWidth"`
27. `["a", "b", "c"]`
28. `10`
29. `number`. `"007"` — валідне число для `${number}`, але не збігається з поданням `7`, тому `infer V extends number` не може звузити до літерала і дає `number`
30. `"cba"`
31. `{ id_v2: number; name_v2: string; }`
32. `{ getId: () => number; getName: () => string; }`
33. `number`
34. Помилка `TS2345: Argument of type '"nick:change"' is not assignable to parameter of type '"name:change"'.`
35. Помилка `TS2353: Object literal may only specify known properties, and '"aria-x"' does not exist in type 'D'.`
36. `number`
37. `"onB"`
38. `string`
39. `userFirstName`
40. `[ 'sm-red', 'sm-blue', 'md-red', 'md-blue' ]`
41. Зіставляє рядковий літерал з шаблоном: частина перед `:change` стає кандидатом для `K`, тобто `K = "age"`, і далі перевіряється обмеження `K extends keyof U`
42. Один із розв’язків:

    ```ts
    type TrimRight<S extends string> = S extends `${infer R} ` ? TrimRight<R> : S;
    ```
43. Один із розв’язків:

    ```ts
    type SnakeToCamel<S extends string> = S extends `${infer H}_${infer T}` ? `${H}${Capitalize<SnakeToCamel<T>>}` : S;
    ```
44. Один із розв’язків:

    ```ts
    type StartsWith<S extends string, P extends string> = S extends `${P}${string}` ? true : false;
    ```
45. Один із розв’язків:

    ```ts
    type Join<T extends readonly string[], D extends string> = T extends readonly [infer H extends string, ...infer R extends string[]] ? R["length"] extends 0 ? H : `${H}${D}${Join<R, D>}` : "";
    ```
46. Один із розв’язків:

    ```ts
    type CssLength = `${number}${"px" | "rem" | "%"}`;
    function pad(v: CssLength) {
      return v;
    }
    ```
47. Один із розв’язків:

    ```ts
    type Paths<T> = { [K in keyof T & string]: T[K] extends string ? K : `${K}.${Paths<T[K]>}` }[keyof T & string];
    ```
48. Він перевіряє лише значення, відомі на етапі компіляції (літерали); дані з рантайму мають тип `string`, і їх треба перевіряти вручну (предикатом, регулярним виразом)
49. Кількість членів union множиться; великі union сповільнюють компілятор, а понад ліміт (≈100 000) TS повідомляє, що тип занадто складний
50. Кожен крок рекурсії відкушує один символ і додає елемент у кортеж-акумулятор; коли рядок порожній, повертається `A["length"]` — літерал довжини
