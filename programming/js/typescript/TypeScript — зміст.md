# TypeScript — зміст

Курс TypeScript від основ до програмування на рівні типів. Кожна нотатка містить детальне пояснення, розділ «Кілька способів зрозуміти» з ключовим прикладом, таблицю типових помилок, шпаргалку і 50 задач з відповідями.

Як читати приклади: під блоком коду стоїть блок результатів компілятора TypeScript 5.9 у режимі `strict`.

- `ім'я: тип` — тип, який вивів компілятор;
- `✗ рядок N, TSxxxx: …` — помилка компілятора в рядку N цього блоку;
- `▶` — що програма надрукувала в консоль.

Якщо приклад перевірено з іншими опціями (`noUncheckedIndexedAccess`, `experimentalDecorators` тощо), це сказано поряд. Відповіді до задач отримано тим самим компілятором; задачі «Напишіть…» мають один з можливих розв'язків, перевірений тестами типів `Expect<Equal<…>>` ([conditional-types.md](conditional-types.md), §6).

Рекомендований порядок — згори вниз: кожна тема спирається на попередні.

## 1. Основи системи типів

| Тема | Нотатка | Спирається на |
|---|---|---|
| Що таке TS, базові типи, `any`/`unknown`/`never`, ієрархія типів | [basic-types.md](basic-types.md) | — |
| Об'єктні типи, `?`, `readonly`, index signatures, структурна типізація | [objects-and-structural-typing.md](objects-and-structural-typing.md) | basic-types |
| Функції: параметри, типи функцій, перевантаження, `this` | [functions.md](functions.md) | basic-types |
| Union і intersection | [union-and-intersection-types.md](union-and-intersection-types.md) | objects |
| Звуження і type guards | [narrowing-and-type-guards.md](narrowing-and-type-guards.md) | union |
| `interface` проти `type` | [interface-vs-type.md](interface-vs-type.md) | objects, union |
| Enums | [enums.md](enums.md) | union |
| Розширення літералів і `as const` | [const-assertions.md](const-assertions.md) | basic-types |
| `satisfies` | [satisfies.md](satisfies.md) | const-assertions |
| Твердження типів: `as`, `!`, definite assignment | [type-assertions.md](type-assertions.md) | narrowing |
| Класи | [classes.md](classes.md) | functions, interface-vs-type |

## 2. Generics і операції над типами

| Тема | Нотатка | Спирається на |
|---|---|---|
| Generics: виведення, обмеження, `NoInfer` | [generics.md](generics.md) | functions |
| `typeof` і `keyof` | [typeof-and-keyof.md](typeof-and-keyof.md) | generics |
| Indexed access types `T[K]` | [indexed-access-types.md](indexed-access-types.md) | typeof-and-keyof |
| Умовні типи, розподільність | [conditional-types.md](conditional-types.md) | generics, union |
| `infer` | [infer.md](infer.md) | conditional-types |
| Mapped types, `as`, модифікатори | [mapped-types.md](mapped-types.md) | indexed-access, conditional |
| Template literal types | [template-literal-types.md](template-literal-types.md) | infer, mapped |
| Utility types і їхні визначення | [utility-types.md](utility-types.md) | mapped, conditional, infer |

## 3. Просунуті теми

| Тема | Нотатка | Спирається на |
|---|---|---|
| Рекурсивні типи і обчислення на типах | [recursive-types.md](recursive-types.md) | infer, mapped, template |
| Сумісність типів і варіантність | [type-compatibility-and-variance.md](type-compatibility-and-variance.md) | functions, generics |
| Branded (номінальні) типи | [branded-types.md](branded-types.md) | objects, type-assertions |

## 4. Модулі, екосистема, конфігурація

| Тема | Нотатка | Спирається на |
|---|---|---|
| Модулі, `import type`, `.d.ts`, `declare`, augmentation | [modules-and-declaration-files.md](modules-and-declaration-files.md) | interface-vs-type |
| Декоратори (стандартні й експериментальні) | [decorators.md](decorators.md) | classes, generics |
| `tsconfig.json`, strict-режим, опції компілятора | [tsconfig-and-strict.md](tsconfig-and-strict.md) | усе вище |
