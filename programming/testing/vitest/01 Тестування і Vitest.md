# Тестування і Vitest

Автоматичний тест — це маленька програма, яка викликає ваш код і перевіряє результат. Якщо результат не той, тест падає і показує, що саме зламалось. Vitest — тест-раннер: він знаходить файли з тестами, запускає їх, ізолює один від одного, порівнює значення і звітує. Нотатка пояснює, навіщо потрібні тести і якими вони бувають, що робить тест-раннер, як Vitest влаштований усередині (Vite, воркери, ізоляція файлів, збір і виконання) і як пройти шлях від порожньої папки до першого червоного й зеленого тесту.

Пов'язані нотатки: [[02 Встановлення, запуск і CLI|Встановлення, запуск і CLI]], [[03 Структура тестів|Структура тестів]], [[Vitest — зміст]].

---

## 1. Кілька способів зрозуміти тест

### Тест — виконувана специфікація

Документація каже «`slugify` перетворює заголовок на частину URL». Тест каже точно: `slugify('Hello World!')` дає `'hello-world'`. Різниця в тому, що тест неможливо «забути оновити»: якщо поведінка зміниться, він почервоніє. Добрий набір тестів читається як список правил, яким підкоряється код.

### Тест — експеримент із контрольованими умовами

Фізик ізолює систему від зовнішнього світу, задає початкові умови й вимірює результат. Тест робить те саме: підставляє відомі вхідні дані, відрізає мережу, час і випадковість (моки) і перевіряє один наслідок. Якщо умови не контрольовані, експеримент неповторюваний, а тест — «плавучий» (flaky): то зелений, то червоний без змін у коді.

### Тест — страховка для змін

Без тестів кожна зміна — ризик: виправили одне, зламали інше, дізналися від користувача. З тестами рефакторинг стає механічним: змінили, запустили, зелене — поведінка збереглась. Тому найцінніші тести перевіряють **поведінку** (що робить код), а не **реалізацію** (як він це робить): тест реалізації ламається від кожного рефакторингу і нічого не страхує.

### Тест — перший клієнт вашого коду

Щоб протестувати функцію, її треба викликати ззовні. Якщо для цього доводиться піднімати базу, мокати десять модулів і лізти в приватні поля, проблема не в тесті, а в дизайні: функція робить забагато і залежить від усього підряд. Незручний тест — сигнал розділити код на чисту логіку і тонкий шар взаємодії зі світом.

### Ключовий приклад чотирма способами

Одна перевірка — «`sum(2, 3)` дорівнює 5» — записана чотирма способами, від найпримітивнішого до Vitest.

Звичайний `if` і код завершення процесу:

```ts
export function sum(a: number, b: number): number {
  return a + b;
}
```

```ts
import { sum } from './src/sum.ts';

if (sum(2, 3) !== 5) {
  console.error('sum(2, 3) should be 5');
  process.exit(1);
}
console.log('ok');
```

```sh
node check-if.ts; echo "exit $?"
```

```text
ok
exit 0
```

Модуль `node:assert` кидає виняток з описом:

```ts
import assert from 'node:assert/strict';
import { sum } from './src/sum.ts';

assert.equal(sum(2, 3), 5);
console.log('ok');
```

```sh
node check-assert.ts 2>&1 | grep -E "AssertionError|^[+-]|actual|expected" | head -4; echo "exit ${PIPESTATUS[0]}"
```

```text
AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:
-1 !== 5
  actual: -1,
  expected: 5,
exit 1
```

Тут `sum` навмисно зламана (`a - b`), щоб було видно повідомлення.

Вбудований раннер Node `node:test`:

```ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sum } from './src/sum.ts';

test('sum adds two numbers', () => {
  assert.equal(sum(2, 3), 5);
});
```

```sh
node --test sum.node-test.ts 2>&1 | grep -E "^(✔|✖|ℹ (tests|pass|fail))"
```

```text
✔ sum adds two numbers (0.364708ms)
ℹ tests 1
ℹ pass 1
ℹ fail 0
```

Vitest:

```ts
import { test, expect } from 'vitest';
import { sum } from './sum';

test('sum adds two numbers', () => {
  expect(sum(2, 3)).toBe(5);
});
```

```text
✓ sum adds two numbers

Test Files  1 passed (1)
     Tests  1 passed (1)
```

Суть однакова: викликати код, порівняти, повідомити. Різниця — у тому, що робить інструмент навколо перевірки. `if` нічого не пояснює. `assert` пояснює, але перший невдалий assert зупиняє весь файл. `node:test` вже раннер: окремі тести, звіт, підсумок. Vitest додає до цього пошук файлів, TypeScript без налаштувань, паралельний запуск, ізоляцію файлів, моки, знімки, покриття і watch-режим.

---

## 2. Анатомія автоматичного тесту

```ts
export function applyDiscount(price: number, percent: number): number {
  if (percent < 0 || percent > 100) throw new RangeError('percent must be 0..100');
  return Math.round(price * (100 - percent)) / 100;
}
```

```ts
import { describe, test, expect } from 'vitest';
import { applyDiscount } from './price';

describe('applyDiscount', () => {
  test('takes the percent off the price', () => {
    const price = 200;

    const result = applyDiscount(price, 15);

    expect(result).toBe(170);
  });

  test('rejects a percent above 100', () => {
    expect(() => applyDiscount(100, 150)).toThrow(RangeError);
  });
});
```

```text
✓ applyDiscount > takes the percent off the price
✓ applyDiscount > rejects a percent above 100

Test Files  1 passed (1)
     Tests  2 passed (2)
```

Частини:

| Частина | Що це |
|---|---|
| `test(name, fn)` | один тест: назва-речення і функція. Тест провалено, якщо `fn` кинула виняток або повернула відхилений проміс |
| `describe(name, fn)` | група тестів; назви вкладаються через ` > ` |
| `expect(value)` | обгортка над значенням, що дає перевірки (matchers) |
| `.toBe(170)` | matcher: порівнює і кидає `AssertionError`, якщо не збігається |
| порожні рядки в тесті | межі трьох фаз: підготувати (Arrange), виконати (Act), перевірити (Assert) |

Тест не повертає `true`/`false`. Він **або завершується нормально, або кидає виняток**. Тому `expect(...).toBe(...)` — це просто функція, що кидає помилку при розбіжності. Тест без жодного `expect` вважається пройденим, якщо нічого не впало.

---

## 3. Види тестів

| Вид | Що перевіряє | Залежності | Швидкість |
|---|---|---|---|
| Unit (модульний) | функцію, клас, модуль окремо | замінені або чисті | мілісекунди |
| Integration (інтеграційний) | кілька модулів разом: сервіс + справжня БД, HTTP-обробник + маршрутизатор | частково справжні | десятки–сотні мс |
| Component (компонентний) | UI-компонент: рендер, клік, вивід | DOM (jsdom або браузер) | десятки мс |
| End-to-end | увесь застосунок через інтерфейс користувача | усе справжнє | секунди |
| Contract (контрактний) | що клієнт і сервер однаково розуміють API | схема або записані запити | швидко |
| Smoke | «застосунок узагалі запускається» | справжні | секунди |
| Regression | що старий баг не повернувся | будь-які | будь-яка |

Regression і smoke — не рівні, а **мета**: регресійним може бути і unit-, і e2e-тест. Статичний аналіз (TypeScript, лінтер) теж ловить помилки, але без запуску коду.

### Solitary проти sociable

Є дві школи unit-тестування. **Solitary** (лондонська, «мокістська»): тестований клас ізольовано, усі його співробітники замінено моками. **Sociable** (класична, детройтська): справжні співробітники лишаються, мокаються лише повільні й недетерміновані межі (мережа, час, файлова система, випадковість). Sociable-тести менше прив'язані до реалізації і рідше ламаються від рефакторингу. Solitary точніше показують, де саме помилка. На практиці переважає sociable з моками на межах.

### Піраміда і трофей

Піраміда тестів: багато unit, менше integration, кілька e2e. Логіка — що вищий рівень, то повільніший, крихкіший і дорожчий тест. «Тестовий трофей» (Kent C. Dodds) зміщує центр ваги в integration: статичний аналіз → трохи unit → **багато integration** → кілька e2e, бо integration-тест ближчий до того, як код реально використовують. Обидві моделі згодні в головному: e2e мало, а основну масу становлять швидкі тести, що запускаються щоразу.

Vitest покриває unit, integration і component (у jsdom або в справжньому браузері через Browser Mode). Повноцінні e2e зазвичай пишуть у Playwright (див. [[Playwright — зміст|Playwright]]).

---

## 4. Яким буває добрий тест

| Властивість | Сенс | Як порушують |
|---|---|---|
| Fast | секунди на весь набір | реальна мережа, `sleep`, справжні таймери |
| Isolated | не залежить від інших тестів і порядку | спільний змінний стан, незакриті моки |
| Repeatable | той самий результат щоразу | `Date.now()`, `Math.random()`, часовий пояс, порядок ключів |
| Self-validating | сам вирішує «пройшов чи ні» | `console.log` замість `expect` |
| Timely | написаний разом із кодом | «потім напишемо» |

Це абревіатура **FIRST**. Ще кілька правил:

- **Одна причина падіння.** Тест перевіряє одну поведінку. Кілька `expect` нормальні, якщо вони описують один результат.
- **Назва — речення про поведінку.** `rejects a percent above 100`, а не `test 2` чи `applyDiscount works`.
- **Тест має вміти почервоніти.** Перед тим як довіряти тесту, зламайте код і переконайтесь, що він падає. Тест, що проходить за будь-якого коду, гірший за відсутній: він дає хибну впевненість.
- **Тестуйте через публічний інтерфейс.** Приватні функції перевіряються опосередковано, через публічні.
- **Повідомлення про провал — частина тесту.** Добрий тест у разі провалу без дебагера пояснює, що очікувалось і що отримано.

---

## 5. Що робить тест-раннер

| Задача | Без раннера | Vitest |
|---|---|---|
| знайти тести | вручну перелічити файли | шаблон `**/*.{test,spec}.?(c\|m)[jt]s?(x)` |
| запустити TypeScript, JSX | окремий білд | трансформація Vite на льоту |
| продовжити після провалу | перший виняток зупиняє скрипт | кожен тест окремо, падіння одного не зупиняє інші |
| ізолювати | спільні глобальні змінні | кожен файл у свіжому оточенні модулів |
| порівняти структури | писати самому | `toEqual`, різниця `- Expected / + Received` |
| замінити залежності | вручну | `vi.fn`, `vi.mock`, фейкові таймери |
| паралельність | ні | файли в кількох воркерах |
| звіт і код виходу | вручну | підсумок, код 1 при будь-якому провалі |
| перезапуск при змінах | ні | watch-режим, лише зачеплені тести |

Код виходу важливий для CI: конвеєр зупиняється, якщо `vitest run` повернув не 0.

```ts
import { test, expect } from 'vitest';

test('broken', () => {
  expect(1 + 1).toBe(3);
});
```

```sh
vitest run > /dev/null 2>&1; echo "exit $?"
```

```text
exit 1
```

---

## 6. Як Vitest влаштований

### Vite як конвеєр трансформацій

Jest історично перетворював TypeScript через Babel або `ts-jest`, а застосунок збирався іншим інструментом з іншими налаштуваннями. Vitest використовує **той самий Vite**, що й застосунок: ті самі псевдоніми шляхів, плагіни, обробку TypeScript, JSX, CSS-модулів, `import.meta.env`. Файл тесту — звичайний ES-модуль, який Vite трансформує на льоту. Конфігурація одна, тому «у застосунку працює, а в тестах ні» трапляється рідко.

Vite лише **прибирає типи**, але не перевіряє їх. Тест із помилкою типів запускається і може пройти. Перевірку типів роблять окремо: `tsc --noEmit` або `vitest --typecheck` (див. [[17 Тестування типів|Тестування типів]]).

```ts
import { test, expect } from 'vitest';

function double(n: number): number {
  return n * 2;
}

test('type errors are not checked', () => {
  const input: number = '21' as unknown as number;
  const bad: string = double(2) as any;
  expect(double(input)).toBe(42);
  expect(bad).toBe(4);
});
```

```text
✓ type errors are not checked

Test Files  1 passed (1)
     Tests  1 passed (1)
```

### Головний процес і воркери

```text
vitest (головний процес)
 ├─ читає конфіг, створює сервер Vite
 ├─ globalSetup (один раз)
 ├─ знаходить тестові файли
 ├─ воркер 1 ── a.test.ts ── b.test.ts
 ├─ воркер 2 ── c.test.ts
 └─ збирає результати → репортер → код виходу
```

Пул за замовчуванням — `forks` (дочірні процеси Node). Є `threads` (worker_threads), `vmThreads`, `vmForks`. Кількість воркерів залежить від кількості ядер. **Файли** йдуть паралельно в різних воркерах, а тести **всередині файлу** — послідовно, якщо явно не попросити `concurrent`.

### Ізоляція файлів

Кожен тестовий файл отримує **свій граф модулів**: модуль, імпортований у двох тестових файлах, виконується двічі, і стан одного файлу не протікає в інший. Усередині одного файлу модулі спільні: змінна на рівні модуля, змінена одним тестом, видна наступному.

```ts
let count = 0;
export function next(): number {
  count += 1;
  return count;
}
```

```ts
import { test, expect } from 'vitest';
import { next } from './counter';

test('a: first call', () => {
  expect(next()).toBe(1);
});

test('a: second call sees state from the first test', () => {
  expect(next()).toBe(2);
});
```

```ts
import { test, expect } from 'vitest';
import { next } from './counter';

test('b: starts from scratch', () => {
  expect(next()).toBe(1);
});
```

```sh
vitest run --reporter=verbose 2>&1 | grep -E "✓|×|Tests"
```

```text
 ✓ src/b.test.ts > b: starts from scratch
 ✓ src/a.test.ts > a: first call
 ✓ src/a.test.ts > a: second call sees state from the first test
      Tests  3 passed (3)
```

Висновок: між файлами стан ізольовано автоматично, між тестами одного файлу — ні. Скидання стану між тестами — ваша робота (хуки `beforeEach`, див. [[06 Хуки, життєвий цикл і фікстури|Хуки, життєвий цикл і фікстури]]).

### Дві фази: збір і виконання

Vitest проходить файл у три кроки. Спершу **імпортує** його: виконується весь код верхнього рівня, а `describe(...)` лише запам'ятовує свій колбек. Потім **збирає** тести: викликає тіла `describe` по черзі, і кожен `test(...)` всередині лише **реєструє** тест. І лише коли весь файл зібрано, **виконує** тіла тестів.

```ts
import { describe, test } from 'vitest';

console.log('1 file top level');

describe('suite', () => {
  console.log('3 describe body');

  test('first', () => {
    console.log('5 first test body');
  });

  console.log('4 describe body after test()');

  test('second', () => {
    console.log('6 second test body');
  });
});

console.log('2 file bottom');
```

```text
▶ 1 file top level
▶ 2 file bottom
▶ 3 describe body
▶ 4 describe body after test()
▶ 5 first test body
▶ 6 second test body
✓ suite > first
✓ suite > second
```

Звідси пастка: підготовка даних прямо в тілі `describe` виконується **один раз під час збору**, а не перед кожним тестом. Вона виконується навіть тоді, коли всі тести групи відсіяно фільтром `-t`, бо без збору Vitest не знає, які тести там є. Асинхронний колбек `describe` Vitest дочекається, але ця підготовка однаково разова. Підготовку, яка має повторюватися або відбуватися лише для тестів, що справді запускаються, роблять у хуках `beforeEach` і `beforeAll`.

### Watch-режим

`vitest` без `run` у терміналі не завершується: він стежить за файлами. Після збереження файлу Vitest за графом модулів знаходить тести, які його імпортують (прямо чи через ланцюжок), і перезапускає лише їх. Змінили `price.ts` — запуститься `price.test.ts`, але не `counter`-тести. У CI (змінна `CI` або відсутній TTY) `vitest` поводиться як `vitest run`.

---

## 7. Vitest серед інших раннерів

| | Vitest | Jest | `node:test` | Mocha |
|---|---|---|---|---|
| TypeScript, ESM | з коробки через Vite | через Babel/ts-jest, ESM експериментальний | лише стирання типів Node | через окремий лоадер |
| API | `describe/test/expect/vi`, сумісний з Jest | `describe/test/expect/jest` | `describe/test` + `node:assert` | `describe/it` + окрема бібліотека (Chai) |
| Моки модулів | `vi.mock` | `jest.mock` | `mock.module` (експериментально) | Sinon, proxyquire |
| Знімки | так | так | так | плагіни |
| Покриття | `@vitest/coverage-v8` або `-istanbul` | вбудоване | `--experimental-test-coverage` | nyc |
| Ізоляція | файл у своєму графі модулів | файл у своєму VM-контексті | файл у своєму процесі | спільний процес |
| Браузер | Browser Mode (Playwright) | лише jsdom | ні | Karma, web-test-runner |
| Watch | за графом модулів | за git або графом | `--watch` | `--watch` |

Перехід із Jest здебільшого механічний: `jest.fn` → `vi.fn`, `jest.mock` → `vi.mock`, явні імпорти з `vitest` (або `globals: true`). Деталі — у [[15 Конфігурація, проєкти і продуктивність|Конфігурація, проєкти і продуктивність]].

---

## 8. Від порожньої папки до першого тесту

```sh
mkdir shop && cd shop
npm init -y
npm pkg set type=module
npm i -D vitest
npm pkg set scripts.test="vitest" scripts.test:run="vitest run"
```

Код і тест кладуть поруч: `src/cart.ts` і `src/cart.test.ts`. Цикл роботи «червоний → зелений → рефакторинг»: спершу тест, що падає (він доводить, що тест узагалі щось перевіряє), потім мінімальний код, що робить його зеленим, потім прибирання коду під захистом тесту.

Крок 1. Тест на ще не написану поведінку:

```ts
export type Item = { price: number; qty: number };

export function total(items: Item[]): number {
  return 0;
}
```

```ts
import { describe, test, expect } from 'vitest';
import { total } from './cart';

describe('total', () => {
  test('is 0 for an empty cart', () => {
    expect(total([])).toBe(0);
  });

  test('sums price times quantity', () => {
    expect(total([{ price: 10, qty: 2 }, { price: 5, qty: 1 }])).toBe(25);
  });
});
```

```text
✓ src/cart.test.ts > total > is 0 for an empty cart
× src/cart.test.ts > total > sums price times quantity
  → expected +0 to be 25 // Object.is equality

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

FAIL  src/cart.test.ts > total > sums price times quantity
AssertionError: expected +0 to be 25 // Object.is equality

- Expected
+ Received

- 25
+ 0

❯ src/cart.test.ts:10:66
     8|
     9|   test('sums price times quantity', () => {
    10|     expect(total([{ price: 10, qty: 2 }, { price: 5, qty: 1 }])).toBe(…
      |                                                                  ^
    11|   });
    12| });

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯

Test Files  1 failed (1)
     Tests  1 failed | 1 passed (2)
```

Як читати звіт про провал:

| Фрагмент | Що означає |
|---|---|
| `× ... > sums price times quantity` | який тест упав (повний шлях через `>`) |
| `→ expected 0 to be 25` | коротке повідомлення: отримано 0, очікувалось 25 |
| `FAIL  src/cart.test.ts > total > ...` | детальний блок для кожного провалу |
| `AssertionError: ...` | тип і повне повідомлення помилки |
| `❯ src/cart.test.ts:10:60` | файл, рядок і стовпець невдалої перевірки |
| рядки з `\|` і `^` | фрагмент коду з покажчиком на місце |
| `Tests  1 failed \| 1 passed (2)` | підсумок |

Крок 2. Мінімальна реалізація:

```ts
export type Item = { price: number; qty: number };

export function total(items: Item[]): number {
  return items.reduce((sum, item) => sum + item.price * item.qty, 0);
}
```

```sh
vitest run --reporter=verbose 2>&1 | grep -E "✓|×|Tests"
```

```text
 ✓ src/cart.test.ts > total > is 0 for an empty cart
 ✓ src/cart.test.ts > total > sums price times quantity
      Tests  2 passed (2)
```

Крок 3 — рефакторинг (перейменування, виділення функцій) — роблять, поки тести зелені.

---

## 9. Типові помилки в розумінні

| Хибне уявлення | Як насправді |
|---|---|
| «Тест повертає true або false» | тест або завершується, або кидає виняток; `expect` — функція, що кидає `AssertionError` |
| «Тест без `expect` упаде» | пройде, якщо нічого не кинуло виняток |
| «Vitest перевіряє типи» | Vite лише стирає типи; перевірка — `tsc --noEmit` або `vitest --typecheck` |
| «Тести у файлі ізольовані один від одного» | ізольовані файли; тести одного файлу ділять модулі й змінні верхнього рівня |
| «Код у `describe` виконується перед кожним тестом» | він виконується один раз, під час збору, після коду верхнього рівня і до запуску будь-якого тесту |
| «Тести у файлі йдуть паралельно» | паралельно йдуть файли; тести в файлі — послідовно, якщо немає `concurrent` |
| «Більше моків — краще ізоляція» | надмір моків перевіряє моки, а не код, і ламається від рефакторингу |
| «100% зелених тестів = немає багів» | тести перевіряють лише те, що в них записано |
| «E2E найнадійніші, пишімо лише їх» | вони повільні й крихкі; основна маса має бути швидкими тестами |
| «Тест, що одразу зелений, — добрий» | треба побачити його червоним, інакше невідомо, чи він щось перевіряє |
| «`vitest` завжди слідкує за файлами» | у CI і без TTY він робить один прогін, як `vitest run` |

---

## 10. Шпаргалка

```ts
import { describe, test, expect } from 'vitest';

describe('unit under test', () => {
  test('does X when Y', () => {
    const input = 1;
    const result = input + 1;
    expect(result).toBe(2);
  });
});
```

| Що | Як |
|---|---|
| встановити | `npm i -D vitest` |
| запустити один раз | `npx vitest run` |
| watch-режим | `npx vitest` |
| файли тестів | `*.test.ts`, `*.spec.ts` (і `js`, `tsx`, `mjs`…) |
| провал тесту | будь-який виняток у тілі тесту |
| код виходу | 0 — усе зелене, 1 — є провали |
| ізоляція | між файлами автоматична, між тестами — вручну |
| порядок | імпорт (верхній рівень) → збір (тіла `describe`) → виконання тестів |
| пул за замовчуванням | `forks`, файли паралельно |
| типи | не перевіряються під час запуску |

---

## Задачі для закріплення

Задачі з кодом — повні тестові файли. Відповідь на них — що покаже `vitest run`: `✓` — тест пройдено, `✗` — провалено (з повідомленням), `○` — пропущено, `▶` — вивід `console.log`, `💥` — помилка поза тестами.

### Рівень 1. Основи

**1.** Що таке автоматичний тест одним реченням?

**2.** Чим тест-раннер відрізняється від бібліотеки перевірок (assertion library)?

**3.** Що покаже Vitest?

```ts
import { test, expect } from 'vitest';

test('adds', () => {
  expect(1 + 2).toBe(3);
});

test('subtracts', () => {
  expect(5 - 2).toBe(4);
});
```

**4.** Тест без жодного `expect`. Пройде чи ні?

```ts
import { test } from 'vitest';

test('nothing to check', () => {
  const x = 1 + 1;
});
```

**5.** Тест, що кидає звичайний виняток, без `expect`.

```ts
import { test } from 'vitest';

test('throws', () => {
  JSON.parse('{oops');
});
```

**6.** Які файли Vitest вважає тестами за замовчуванням: `cart.test.ts`, `cart.spec.js`, `cart.tests.ts`, `cart.test.tsx`, `test-cart.ts`?

**7.** Яким кодом завершиться `vitest run`, якщо з 100 тестів упав один?

**8.** Що означає кожна буква FIRST?

**9.** Чому назва `test('works')` погана? Запропонуйте кращу для тесту, що перевіряє: «порожній кошик коштує 0».

**10.** Розкладіть тест на фази Arrange, Act, Assert:

```ts
test('applies the discount', () => {
  const cart = createCart();
  cart.add({ price: 100, qty: 1 });
  cart.applyCoupon('SAVE10');
  expect(cart.total()).toBe(90);
});
```

### Рівень 2. Види тестів і піраміда

**11.** До якого виду належить тест: «функція `formatPrice(1234.5)` повертає `'1 234,50 ₴'`»?

**12.** «Сервіс замовлень зберігає замовлення в справжній PostgreSQL у Docker, а тест читає його назад». Який це вид?

**13.** «Playwright відкриває сайт, логіниться, кладе товар у кошик і оплачує тестовою карткою». Який вид?

**14.** «Компонент `<Counter>` рендериться в jsdom, тест клікає кнопку і перевіряє текст». Який вид?

**15.** Чим regression-тест відрізняється від unit-тесту? Чи може тест бути обома одночасно?

**16.** Поясніть різницю між solitary і sociable unit-тестами на прикладі `OrderService`, що використовує `PriceCalculator` і `PaymentGateway`.

**17.** Чому піраміда тестів радить мало e2e? Назвіть три причини.

**18.** У чому головна ідея «тестового трофея» порівняно з пірамідою?

**19.** Що з переліченого варто мокати в sociable-тесті: HTTP-клієнт платіжної системи, функцію округлення цін, `Date.now()`, клас `Cart`, генератор UUID?

**20.** Чи замінює TypeScript тести? Що ловить компілятор і чого не ловить?

### Рівень 3. Як працює Vitest

**21.** Що буде виведено і в якому порядку?

```ts
import { describe, test } from 'vitest';

describe('outer', () => {
  console.log('A');
  test('t1', () => console.log('C'));
  console.log('B');
  test('t2', () => console.log('D'));
});
console.log('E');
```

**22.** Тести одного файлу ділять змінну. Результат?

```ts
import { test, expect } from 'vitest';

const list: number[] = [];

test('adds one', () => {
  list.push(1);
  expect(list).toHaveLength(1);
});

test('adds another', () => {
  list.push(2);
  expect(list).toHaveLength(1);
});
```

**23.** Дані підготовлено в тілі `describe`. Результат?

```ts
import { describe, test, expect } from 'vitest';

describe('stack', () => {
  const stack: number[] = [];
  stack.push(10);

  test('pop returns 10', () => {
    expect(stack.pop()).toBe(10);
  });

  test('pop returns 10 again', () => {
    expect(stack.pop()).toBe(10);
  });
});
```

**24.** Тест із помилкою типів. Що покаже `vitest run`?

```ts
import { test, expect } from 'vitest';

function upper(s: string): string {
  return s.toUpperCase();
}

test('upper', () => {
  const n: string = 42 as any;
  expect(upper('ok')).toBe('OK');
  expect(typeof n).toBe('number');
});
```

**25.** Модуль `config.ts` імпортується у двох тестових файлах. Скільки разів виконається його код верхнього рівня і чому?

**26.** Що таке пул `forks` і чим він відрізняється від `threads`?

**27.** Тести всередині одного файлу за замовчуванням виконуються паралельно чи послідовно? А різні файли?

**28.** Ви змінили `src/price.ts`. Які тести перезапустить watch-режим?

**29.** Чому `vitest` у GitHub Actions не зависає у watch-режимі?

**30.** Що станеться з тестом, якщо `throw` стоїть у тілі `describe`, а не в тесті?

```ts
import { describe, test, expect } from 'vitest';

describe('broken suite', () => {
  throw new Error('setup failed');
  test('never registered', () => {
    expect(1).toBe(1);
  });
});

test('outside', () => {
  expect(1).toBe(1);
});
```

### Рівень 4. Добрі й погані тести

**31.** Що не так із цим тестом?

```ts
import { test, expect } from 'vitest';

function isAdult(age: number): boolean {
  return age > 18;
}

test('isAdult', () => {
  console.log(isAdult(18));
});
```

**32.** Тест залежить від поточного часу. Чому він поганий і як це назвати мовою FIRST?

```ts
test('greets in the morning', () => {
  expect(greeting()).toBe('Good morning');
});
```

**33.** Тест перевіряє, що `sortUsers` викликає `Array.prototype.sort` рівно один раз. Що з ним не так?

**34.** Тест проходить, але чи перевіряє він щось?

```ts
import { test, expect } from 'vitest';

function findUser(id: number) {
  return [{ id: 1, name: 'Ann' }].find(u => u.id === id);
}

test('finds a user', () => {
  const user = findUser(2);
  if (user) {
    expect(user.name).toBe('Ann');
  }
});
```

**35.** Як переписати тест із задачі 34, щоб він ловив відсутнього користувача?

**36.** Тести проходять окремо (`vitest run a.test.ts`), але падають разом. Яка найімовірніша причина?

**37.** Чому тест «правильної» функції має спершу почервоніти? Як це зробити, якщо код уже написано?

**38.** Тестувати приватну функцію `parseLine`, яку використовує лише публічна `parseCsv`, чи ні?

**39.** Тест мокає `fetch`, `JSON.parse`, `Array.prototype.map` і власну функцію `formatName`. Що з ним не так?

**40.** Два `expect` в одному тесті — порушення правила «одна причина падіння»?

```ts
test('creates a user', () => {
  const user = createUser('ann@example.com');
  expect(user.email).toBe('ann@example.com');
  expect(user.id).toMatch(/^[0-9a-f-]{36}$/);
});
```

### Рівень 5. Практика

**41.** Напишіть тест для `isEven(n)`: парні 0, 2, -4, непарні 1, -3.

```ts
export function isEven(n: number): boolean {
  return n % 2 === 0;
}
```

**42.** Модуль нижче має баг. Напишіть тест, що його ловить, і назвіть баг.

```ts
export function range(from: number, to: number): number[] {
  const out: number[] = [];
  for (let i = from; i < to; i++) out.push(i);
  return out;
}
```

Документація обіцяє: «`range(1, 3)` повертає `[1, 2, 3]`, обидві межі включно».

**43.** Напишіть тест, що `parseAge('abc')` кидає `TypeError` з повідомленням `not a number`.

```ts
export function parseAge(input: string): number {
  const n = Number(input);
  if (Number.isNaN(n)) throw new TypeError(`not a number: ${input}`);
  return n;
}
```

**44.** Функція з прихованою залежністю від часу. Перепишіть її так, щоб тест був детермінованим, і напишіть тест.

```ts
export function isWeekend(): boolean {
  const day = new Date().getDay();
  return day === 0 || day === 6;
}
```

**45.** Що виведе цей файл?

```ts
import { describe, test, expect } from 'vitest';

let calls = 0;
function counter() {
  return ++calls;
}

describe('counter', () => {
  const first = counter();

  test('first value', () => {
    expect(first).toBe(1);
  });

  test('next value', () => {
    expect(counter()).toBe(2);
  });

  test('and again', () => {
    expect(counter()).toBe(2);
  });
});
```

**46.** Напишіть повний червоний-зелений цикл для `capitalize(s)`: перша літера велика, решта без змін, порожній рядок лишається порожнім. Покажіть тест і реалізацію.

**47.** Який порядок виводу?

```ts
import { describe, test } from 'vitest';

describe('a', () => {
  console.log('a-body');
  test('a1', () => console.log('a1'));
  describe('b', () => {
    console.log('b-body');
    test('b1', () => console.log('b1'));
  });
  test('a2', () => console.log('a2'));
});
```

**48.** Скрипт перевірки без раннера:

```ts
import assert from 'node:assert/strict';
assert.equal(sum(1, 1), 2);
assert.equal(sum(2, 2), 5);
assert.equal(sum(3, 3), 6);
```

Скільки перевірок буде виконано і що ви дізнаєтесь про третю? Як це поводиться у Vitest із трьома окремими `test`?

**49.** Напишіть тест для `slugify`, який перевіряє три правила: нижній регістр, пробіли → дефіси, видалення символів, що не є літерами, цифрами чи дефісом.

```ts
export function slugify(title: string): string {
  return title
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '');
}
```

**50.** Спроєктуйте набір тестів для функції `transfer(from, to, amount)`, що переказує гроші між рахунками. Перелічіть назви тестів (без коду): щасливий шлях, краєві випадки, помилки.

### Відповіді

**1.** Програма, яка викликає код із відомими вхідними даними, перевіряє результат і повідомляє про розбіжність винятком.

**2.** Бібліотека перевірок лише порівнює значення і кидає виняток (`node:assert`, Chai, `expect`). Раннер знаходить тестові файли, запускає кожен тест окремо, ловить винятки, ізолює, рахує результати, друкує звіт і встановлює код виходу. Vitest містить і те, і інше.

**3.**

```text
✓ adds
✗ subtracts — expected 3 to be 4 // Object.is equality
```

**4.**

```text
✓ nothing to check
```

Тест провалюється лише через виняток. Немає `expect` — нема чому впасти.

**5.**

```text
✗ throws — Expected property name or '}' in JSON at position 1 (line 1 column 2)
```

Будь-який виняток у тілі тесту — провал, не лише `AssertionError`.

**6.** `cart.test.ts`, `cart.spec.js`, `cart.test.tsx`. `cart.tests.ts` і `test-cart.ts` не підходять під шаблон `*.{test,spec}.*`.

**7.** 1. Будь-який провалений тест (або помилка поза тестами) дає ненульовий код.

**8.** Fast — швидкий; Isolated — незалежний від інших тестів; Repeatable — однаковий результат щоразу; Self-validating — сам вирішує, пройшов чи ні; Timely — написаний вчасно, разом із кодом.

**9.** `works` не каже, що саме перевіряється і що зламалось при провалі. Краще: `test('costs 0 when the cart is empty', ...)` у `describe('cart total')`.

**10.** Arrange: `createCart()`, `cart.add(...)`. Act: `cart.applyCoupon('SAVE10')` (і обчислення `cart.total()`). Assert: `expect(...).toBe(90)`.

**11.** Unit: одна чиста функція, без залежностей.

**12.** Integration: сервіс разом зі справжньою базою.

**13.** End-to-end: увесь застосунок через інтерфейс користувача.

**14.** Component: компонент у DOM без справжнього браузера й бекенда.

**15.** Regression — мета (не дати старому багу повернутися), unit — рівень (одна одиниця коду ізольовано). Тест може бути обома: unit-тест, написаний на конкретний виправлений баг.

**16.** Solitary: `PriceCalculator` і `PaymentGateway` замінено моками, перевіряють, що `OrderService` викликав їх із правильними аргументами. Sociable: справжній `PriceCalculator`, замокано лише `PaymentGateway` (мережа). Sociable-тест не ламається, якщо `OrderService` почне рахувати ціну інакше, але з тим самим результатом.

**17.** Повільні (секунди проти мілісекунд); крихкі (мережа, анімації, таймінги дають випадкові провали); погано локалізують помилку (впало «оформлення замовлення», а де саме — невідомо); дорогі в підтримці.

**18.** Основна маса тестів — integration, бо вони перевіряють модулі так, як ними реально користуються, і дають більше впевненості на один тест; знизу — статичний аналіз.

**19.** Мокати HTTP-клієнт платіжки (мережа, гроші), `Date.now()` (недетермінованість) і генератор UUID (випадковість). Функцію округлення і `Cart` лишити справжніми: вони швидкі й детерміновані.

**20.** Не замінює. Компілятор ловить невідповідність типів: передали рядок замість числа, забули поле, викликали неіснуючий метод. Він не ловить логічних помилок: `a - b` замість `a + b` має правильний тип `number`.

**21.**

```text
▶ E
▶ A
▶ B
▶ C
▶ D
✓ outer > t1
✓ outer > t2
```

`E` — код верхнього рівня, він виконується під час імпорту файлу. `A` і `B` — тіло `describe`, яке Vitest викликає після імпорту, під час збору. `C` і `D` — тіла тестів, вони виконуються останніми.

**22.**

```text
✓ adds one
✗ adds another — expected [ 1, 2 ] to have a length of 1 but got 2
```

Масив спільний для тестів файлу: другий тест бачить елемент, доданий першим.

**23.**

```text
✓ stack > pop returns 10
✗ stack > pop returns 10 again — expected undefined to be 10 // Object.is equality
```

`stack.push(10)` виконано один раз, під час збору. Перший тест забрав елемент, другий отримав `undefined`.

**24.**

```text
✓ upper
```

Vitest не перевіряє типи: `as any` нічого не робить під час виконання, і `n` залишається числом.

**25.** Двічі: кожен тестовий файл має власний граф модулів, тому модуль виконується окремо для кожного файлу. Усередині одного файлу — один раз.

**26.** `forks` запускає тестові файли в дочірніх процесах Node (`child_process`), `threads` — у потоках (`worker_threads`) одного процесу. Процеси сумісніші з нативними модулями й `process.chdir`, потоки трохи швидше стартують.

**27.** Тести одного файлу — послідовно. Різні файли — паралельно, в кількох воркерах.

**28.** Тести, які імпортують `src/price.ts` прямо або через ланцюжок модулів.

**29.** У CI встановлено змінну `CI` і немає TTY, тому `vitest` робить один прогін, як `vitest run`.

**30.**

```text
💥 Error: setup failed
```

Помилка під час збору ламає **весь файл**: Vitest не може зібрати тести, тому не запускається навіть `outside`.

**31.**

```text
▶ false
✓ isAdult
```

Тест зелений за будь-якого результату: `console.log` нічого не перевіряє (порушено Self-validating). До того ж `isAdult(18)` повертає `false`, і це, найімовірніше, баг. Правильно: `expect(isAdult(18)).toBe(true)`.

**32.** Результат залежить від години запуску: вранці зелений, увечері червоний. Порушено Repeatable. Виправлення: передавати час параметром (`greeting(new Date('2026-01-01T09:00'))`) або підмінити годинник фейковими таймерами.

**33.** Він перевіряє реалізацію, а не поведінку. Якщо замінити `sort` на іншу правильну сортировку, тест почервоніє, хоча результат той самий. Перевіряти треба порядок отриманих користувачів.

**34.**

```text
✓ finds a user
```

Тест зелений, хоча користувача не знайдено: `expect` всередині `if` не виконався. Тест нічого не перевірив.

**35.** Перевіряти результат без умов: `expect(findUser(1)).toEqual({ id: 1, name: 'Ann' })` і окремо `expect(findUser(2)).toBeUndefined()`.

**36.** Спільний стан між тестами: змінна модуля, незакритий мок, фейкові таймери, глобальна змінна, дані в спільній БД. Один тест залишає «сміття», інший на нього наступає.

**37.** Тест, якого ніхто не бачив червоним, може нічого не перевіряти (як у задачі 34). Якщо код уже є, тимчасово зламайте його (поміняйте `+` на `-`, поверніть константу) і переконайтеся, що тест падає з осмисленим повідомленням.

**38.** Здебільшого ні: тестуйте через `parseCsv`. Тоді рефакторинг `parseLine` не ламає тестів. Окремий тест має сенс, якщо `parseLine` складна сама по собі і її варто зробити окремим публічним модулем.

**39.** Мокається власна логіка і стандартна бібліотека. Тест перевіряє, що моки викликаються, а не що код працює, і ламається від будь-якого рефакторингу. Мокати варто лише `fetch` (мережа).

**40.** Ні. Обидва `expect` описують один результат — створеного користувача. Правило про одну **поведінку**, а не один `expect`.

**41.**

```ts
import { test, expect } from 'vitest';
import { isEven } from './src/even';

test.each([0, 2, -4])('%i is even', n => {
  expect(isEven(n)).toBe(true);
});

test.each([1, -3])('%i is odd', n => {
  expect(isEven(n)).toBe(false);
});
```

**42.** Права межа не включена: `i < to` замість `i <= to`.

```ts
import { test, expect } from 'vitest';
import { range } from './src/range';

test('includes both ends', () => {
  expect(range(1, 3)).toEqual([1, 2, 3]);
});
```

```text
✗ includes both ends — expected [ 1, 2 ] to deeply equal [ 1, 2, 3 ]
```

Після виправлення на `i <= to` тест стає зеленим.

**43.**

```ts
import { test, expect } from 'vitest';
import { parseAge } from './src/age';

test('rejects non-numeric input', () => {
  expect(() => parseAge('abc')).toThrow(TypeError);
  expect(() => parseAge('abc')).toThrow('not a number');
});
```

**44.** Передати дату параметром зі значенням за замовчуванням:

```ts
export function isWeekend(date: Date = new Date()): boolean {
  const day = date.getDay();
  return day === 0 || day === 6;
}
```

```ts
import { test, expect } from 'vitest';
import { isWeekend } from './src/weekend';

test('saturday is a weekend', () => {
  expect(isWeekend(new Date(2026, 0, 3))).toBe(true);
});

test('monday is not a weekend', () => {
  expect(isWeekend(new Date(2026, 0, 5))).toBe(false);
});
```

**45.**

```text
✓ counter > first value
✓ counter > next value
✗ counter > and again — expected 3 to be 2 // Object.is equality
```

`first` обчислено під час збору (1). Другий тест викликає `counter()` → 2. Третій → 3, а очікував 2.

**46.** Червоний крок: тест і заготовка, що повертає рядок без змін.

```ts
export function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
```

```ts
import { test, expect } from 'vitest';
import { capitalize } from './src/capitalize';

test('uppercases the first letter', () => {
  expect(capitalize('hello')).toBe('Hello');
});

test('keeps the rest unchanged', () => {
  expect(capitalize('hELLO')).toBe('HELLO');
});

test('keeps an empty string empty', () => {
  expect(capitalize('')).toBe('');
});
```

Із заготовкою `return s;` перші два тести червоні, третій зелений. Реалізація вище робить зеленими всі три.

**47.**

```text
▶ a-body
▶ b-body
▶ a1
▶ b1
▶ a2
✓ a > a1
✓ a > b > b1
✓ a > a2
```

Спершу весь збір (тіла `a` і вкладеного `b`), потім тести в порядку оголошення: `a1`, `b1` з вкладеної групи, `a2`.

**48.** Виконаються дві перевірки: друга кине `AssertionError`, і скрипт зупиниться. Про третю нічого не відомо. У Vitest три `test` — три незалежні результати: `✓`, `✗`, `✓`, тобто видно, що зламано лише один випадок.

**49.**

```ts
import { describe, test, expect } from 'vitest';
import { slugify } from './src/slug';

describe('slugify', () => {
  test('lowercases', () => {
    expect(slugify('Hello')).toBe('hello');
  });

  test('replaces whitespace with dashes', () => {
    expect(slugify('a  b\tc')).toBe('a-b-c');
  });

  test('removes other characters', () => {
    expect(slugify('Hi, there!')).toBe('hi-there');
  });
});
```

**50.** Приклад набору:

- `moves the amount from one account to the other`
- `keeps the total sum of both accounts unchanged`
- `allows transferring the whole balance`
- `rejects a zero or negative amount`
- `rejects an amount larger than the balance and changes nothing`
- `rejects a transfer to the same account`
- `rejects an unknown account`
- `handles amounts in cents without floating-point errors`
- `does not apply a transfer twice when retried with the same id`
