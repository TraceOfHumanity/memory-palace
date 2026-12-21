# Встановлення, запуск і CLI

Vitest запускають однією командою, але в неї десятки прапорців: які файли брати, які тести в них запускати, як звітувати, коли зупинятися. Нотатка пояснює встановлення і вимоги Vitest 5, де він шукає тести й конфіг, команди `run`, `watch`, `related`, `list`, `doctor`, усі способи фільтрації (за файлом, рядком, назвою, тегом, змінами в git, останніми провалами), репортери й файли звітів, watch-режим із клавішами, UI і коди виходу для CI.

Пов'язані нотатки: [[01 Тестування і Vitest|Тестування і Vitest]], [[03 Структура тестів|Структура тестів]], [[15 Конфігурація, проєкти і продуктивність|Конфігурація, проєкти і продуктивність]], [[Vitest — зміст]].

---

## 1. Кілька способів зрозуміти CLI

### Воронка з трьох сит

Кожен запуск проходить три сита. Перше — **файли**: шаблони `include`/`exclude` і аргументи командного рядка (`vitest cart`) визначають, які файли імпортувати. Друге — **тести** всередині файлів: `-t`, номер рядка, теги, `.only`, `.skip`. Третє — **звіт**: що показати і куди записати. Більшість прапорців належить до одного з трьох сит, і якщо тест «не запускається», треба знайти, яке сито його відсіяло.

### Watch-режим — цикл зворотного зв'язку

`vitest` у терміналі — не «прогін тестів», а процес, що живе поруч із редактором. Ви зберігаєте файл — за пів секунди бачите, що зламалось. Чим коротший цикл «змінив → побачив», тим менше коду пишеться наосліп. `vitest run` — разовий прогін для CI і git-хуків.

### Фільтр за файлом дешевий, за назвою — дорогий

Фільтр за файлом відсікає файли **до** імпорту. Фільтр `-t` працює **після** імпорту і збору: Vitest мусить виконати кожен тестовий файл, щоб дізнатися назви тестів. У великому проєкті `vitest -t login` імпортує всі файли, а `vitest auth -t login` — лише файли з `auth` у шляху.

### Код виходу — головний «звіт» для машини

Людина читає вивід, а CI дивиться лише на код виходу: 0 — можна зливати, не 0 — ні. Тому важливо знати, які ситуації дають ненульовий код: проваленні тести, помилки поза тестами, відсутність тестів, `.only` у CI.

### Ключовий приклад чотирма способами

Один і той самий тест `cart > total > applies discount` можна запустити чотирма способами:

```ts
import { describe, test, expect } from 'vitest';

describe('cart', () => {
  describe('total', () => {
    test('sums items', () => {
      expect(2 + 3).toBe(5);
    });

    test('applies discount', () => {
      expect(100 * 0.9).toBe(90);
    });
  });
});
```

```ts
import { test, expect } from 'vitest';

test('creates user', () => {
  expect('ann').toHaveLength(3);
});
```

```sh
vitest run cart -t "applies discount" --reporter=verbose
```

```text
 ↓ src/cart.test.ts > cart > total > sums items
 ✓ src/cart.test.ts > cart > total > applies discount

 Test Files  1 passed (1)
      Tests  1 passed | 1 skipped (2)
```

```sh
vitest run src/cart.test.ts:9 --reporter=verbose
```

```text
 ↓ src/cart.test.ts:5 > cart > total > sums items
 ✓ src/cart.test.ts:9 > cart > total > applies discount

 Test Files  1 passed (1)
      Tests  1 passed | 1 skipped (2)
```

```sh
vitest run -t "cart > total > applies" --reporter=verbose
```

```text
 ↓ src/user.test.ts > creates user
 ↓ src/cart.test.ts > cart > total > sums items
 ✓ src/cart.test.ts > cart > total > applies discount

 Test Files  1 passed | 1 skipped (2)
      Tests  1 passed | 2 skipped (3)
```

```sh
vitest list -t discount
```

```text
src/cart.test.ts > cart > total > applies discount
```

Перші три способи виконують тест, четвертий лише показує, які тести підійшли під фільтр. Відфільтровані тести в межах завантаженого файлу позначаються `↓` (пропущені).

---

## 2. Встановлення і вимоги

```sh
npm i -D vitest
```

| Вимога Vitest 5 | Значення |
|---|---|
| Node.js | 22.12 або новіший |
| Vite | 6.4 або новіший, **peer-залежність**: npm, pnpm, Bun ставлять її самі, Yarn — ні (`yarn add -D vite`) |
| `package.json` | бажано `"type": "module"`; тести однаково виконуються як ESM |
| TypeScript | не потрібен для запуску; потрібен лише для перевірки типів |

Скрипти в `package.json`:

```json
{
  "type": "module",
  "scripts": {
    "test": "vitest",
    "test:run": "vitest run",
    "test:cov": "vitest run --coverage"
  }
}
```

`npm test` у терміналі запускає watch-режим, `npm run test:run` — один прогін. Аргументи передаються після `--`: `npm test -- cart -t total`.

---

## 3. Де Vitest шукає тести і конфіг

### Файли тестів

| Опція | Значення за замовчуванням |
|---|---|
| `include` | `**/*.{test,spec}.?(c\|m)[jt]s?(x)` |
| `exclude` | `**/node_modules/**`, `**/.git/**` |
| `root` | поточна папка (`process.cwd()`) |
| `dir` | `root`; базова папка для пошуку тестів |

```ts
import { test, expect } from 'vitest';

test('math works', () => {
  expect(1 + 1).toBe(2);
});
```

```ts
import { test, expect } from 'vitest';

test('spec in js', () => {
  expect([1, 2]).toHaveLength(2);
});
```

```ts
import { test } from 'vitest';

test('never found', () => {});
```

```ts
import { test } from 'vitest';

test('mts file', () => {});
```

```ts
export const helper = 1;
```

```sh
vitest list --filesOnly | sort
```

```text
src/math.spec.js
src/math.test.ts
test/integration.test.mts
```

`math.tests.ts` (не `test`) і `helpers.ts` не підійшли під шаблон.

### Конфігураційний файл

Vitest шукає конфіг у корені проєкту в такому порядку: `vitest.config.*`, потім `vite.config.*` (розширення `ts`, `mts`, `js`, `mjs`, `cts`, `cjs`). Якщо є `vitest.config.ts`, `vite.config.ts` **ігнорується** (його можна підключити через `mergeConfig`). З Vitest 5 конфіг **не шукається в батьківських папках**: запуск із підпапки без `--config ../vitest.config.ts` іде без конфігу.

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
  },
});
```

Будь-яку опцію конфігу можна задати з командного рядка: `test.testTimeout` → `--testTimeout=10000`, вкладені — через крапку: `--coverage.enabled`, `--sequence.shuffle.tests`. Прапорець командного рядка перекриває конфіг.

---

## 4. Команди

| Команда | Що робить |
|---|---|
| `vitest` | watch-режим у терміналі; у CI або без TTY — один прогін |
| `vitest run` | один прогін і вихід |
| `vitest watch` (або `vitest dev`) | watch-режим примусово |
| `vitest related a.ts b.ts` | лише тести, що імпортують ці файли (прямо чи через ланцюжок) |
| `vitest list` | список тестів без запуску; `--filesOnly` — лише файли, `--json` — у JSON |
| `vitest doctor` | порівнює швидкість на різних `pool`/`isolate` і радить найшвидший |
| `vitest init browser` | налаштування Browser Mode |
| `vitest bench` | лише бенчмарки |

Із Vitest 5 `vitest list` розбирає файли **статично**, без виконання. Тому тести, назви яких обчислюються під час виконання, він може показати неточно; `--no-static-parse` повертає збір через запуск.

### `related`

```ts
export const withVat = (n: number) => Math.round(n * 120) / 100;
```

```ts
import { withVat } from './price';
export const orderTotal = (items: number[]) => withVat(items.reduce((a, b) => a + b, 0));
```

```ts
import { test, expect } from 'vitest';
import { orderTotal } from './order';

test('order total includes VAT', () => {
  expect(orderTotal([10, 20])).toBe(36);
});
```

```ts
import { test, expect } from 'vitest';
import { withVat } from './price';

test('adds 20% VAT', () => {
  expect(withVat(100)).toBe(120);
});
```

```ts
import { test, expect } from 'vitest';

test('unrelated', () => {
  expect('a').toBe('a');
});
```

```sh
vitest related src/price.ts --run --reporter=verbose 2>&1 | grep -E "✓|×" | sort
```

```text
 ✓ src/order.test.ts > order total includes VAT
 ✓ src/price.test.ts > adds 20% VAT
```

`order.test.ts` імпортує `price.ts` через `order.ts`, тому теж запустився. `text.test.ts` не залежить від `price.ts`. Динамічні імпорти з обчисленим шляхом (`import(path)`) у граф не потрапляють. `related` без `--run` запускає watch-режим, тому в `lint-staged` і git-хуках пишуть `vitest related --run`.

---

## 5. Фільтрація

### За файлом

Позиційні аргументи — **підрядки шляху**, а не шаблони glob: `vitest user` бере всі тестові файли, у шляху яких є `user`.

```ts
import { test } from 'vitest';

test('api', () => {});
```

```ts
import { test } from 'vitest';

test('model', () => {});
```

```ts
import { test } from 'vitest';

test('superuser', () => {});
```

```ts
import { test } from 'vitest';

test('order', () => {});
```

```sh
vitest run user --reporter=verbose 2>&1 | grep -E "✓|×" | sort
```

```text
 ✓ src/superuser.test.ts > superuser
 ✓ src/user/api.test.ts > api
 ✓ src/user/model.test.ts > model
```

```sh
vitest run src/user/ --reporter=verbose 2>&1 | grep -E "✓|×" | sort
```

```text
 ✓ src/user/api.test.ts > api
 ✓ src/user/model.test.ts > model
```

```sh
vitest run nothing-matches; echo "exit $?"
```

```text
No test files found, exiting with code 1

filter: nothing-matches
include: **/*.{test,spec}.?(c|m)[jt]s?(x)
exclude:  **/node_modules/**, **/.git/**

exit 1
```

Якщо жоден файл не знайдено, Vitest завершується з кодом 1. Для монорепо, де в деяких пакетах ще немає тестів, є `--passWithNoTests`.

### За назвою тесту: `-t`

`-t` (`--testNamePattern`) — **регулярний вираз**, який перевіряється проти повної назви: назви всіх `describe` і тесту, з'єднані через ` > `. Збіг будь-де в рядку.

```ts
import { describe, test } from 'vitest';

describe('auth', () => {
  describe('login', () => {
    test('accepts valid password', () => {});
    test('rejects wrong password', () => {});
  });

  describe('logout', () => {
    test('clears the session', () => {});
  });
});
```

```sh
vitest run -t "password" --reporter=verbose 2>&1 | grep -E "✓|↓"
```

```text
 ✓ src/auth.test.ts > auth > login > accepts valid password
 ✓ src/auth.test.ts > auth > login > rejects wrong password
 ↓ src/auth.test.ts > auth > logout > clears the session
```

```sh
vitest run -t "login > rejects" --reporter=verbose 2>&1 | grep -E "✓|↓"
```

```text
 ↓ src/auth.test.ts > auth > login > accepts valid password
 ✓ src/auth.test.ts > auth > login > rejects wrong password
 ↓ src/auth.test.ts > auth > logout > clears the session
```

```sh
vitest run -t "login rejects" --reporter=verbose 2>&1 | grep -E "✓|↓|Tests"
```

```text
 ↓ src/auth.test.ts > auth > login > accepts valid password
 ↓ src/auth.test.ts > auth > login > rejects wrong password
 ↓ src/auth.test.ts > auth > logout > clears the session
      Tests  3 skipped (3)
```

```sh
vitest run -t "^auth > (login|logout) > (accepts|clears)" --reporter=verbose 2>&1 | grep -E "✓|↓"
```

```text
 ✓ src/auth.test.ts > auth > login > accepts valid password
 ↓ src/auth.test.ts > auth > login > rejects wrong password
 ✓ src/auth.test.ts > auth > logout > clears the session
```

У Vitest 5 сегменти з'єднуються через ` > `, як у звіті. `-t "login rejects"` (через пробіл, як у Jest) нічого не знаходить. Щоб шаблон не залежав від роздільника, беруть один сегмент (`-t rejects`) або `.*` між сегментами (`-t "login.*rejects"`). Спецсимволи регулярних виразів у назвах (`(`, `?`, `+`, `.`) треба екранувати.

### За номером рядка

```ts
import { test } from 'vitest';

test('first', () => {});

test('second', () => {
  const a = 1;
});

test('third', () => {});
```

```sh
vitest run src/lines.test.ts:5 --reporter=verbose 2>&1 | grep -E "✓|↓"
```

```text
 ↓ src/lines.test.ts:3 > first
 ✓ src/lines.test.ts:5 > second
 ↓ src/lines.test.ts:9 > third
```

```sh
vitest run lines:5; echo "exit $?"
```

```text
Error: Couldn't find file lines. Note when specifying the test location you have to specify the full test filename.
exit 1
```

Номер має вказувати на рядок, де **оголошено** тест (`test(` або `describe(`): рядок 6 усередині тіла `second` дасть помилку `No test found in ... in line 6`. Потрібен повний шлях до файлу з розширенням: частина назви (`lines:5`) не працює. Кілька тестів — кілька аргументів: `a.test.ts:3 a.test.ts:9`; діапазони не підтримуються.

### За тегами

```ts
import { test } from 'vitest';

test('renders form', { tags: ['frontend'] }, () => {});
test('calls payment api', { tags: ['backend', 'slow'] }, () => {});
test('parses date', () => {});
```

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    tags: [
      { name: 'frontend' },
      { name: 'backend' },
      { name: 'slow', timeout: 30_000 },
    ],
  },
});
```

```sh
vitest run --tags-filter=backend --reporter=verbose 2>&1 | grep -E "✓|↓"
```

```text
 ↓ src/tagged.test.ts > renders form
 ✓ src/tagged.test.ts > calls payment api
 ↓ src/tagged.test.ts > parses date
```

```sh
vitest run --tags-filter="!slow" --reporter=verbose 2>&1 | grep -E "✓|↓"
```

```text
 ✓ src/tagged.test.ts > renders form
 ↓ src/tagged.test.ts > calls payment api
 ✓ src/tagged.test.ts > parses date
```

Теги оголошують у конфігу (там же можна задати їм `timeout`, `retry` тощо). Вираз фільтра підтримує `!`, `&&`, `||` і дужки. Детальніше — у [[03 Структура тестів|Структура тестів]].

### За змінами і попередніми прогонами

| Прапорець | Що запускає |
|---|---|
| `--changed` | тести, зачеплені файлами, які git вважає зміненими (незакомічені й неіндексовані) |
| `--changed HEAD~1` | зачеплені змінами відносно коміту чи гілки (`--changed origin/main`) |
| `--last-failed` | лише тести, що впали в попередньому прогоні |
| `--since-last-run` | зачеплені файлами, зміненими від попереднього прогону (Vitest 5.1) |
| `--project unit` | лише проєкт з цим ім'ям (див. [[15 Конфігурація, проєкти і продуктивність|Конфігурація, проєкти і продуктивність]]) |

```ts
import { test, expect } from 'vitest';

test('a passes', () => {
  expect(1).toBe(1);
});
```

```ts
import { test, expect } from 'vitest';

test('b fails', () => {
  expect(1).toBe(2);
});

test('b passes', () => {
  expect(2).toBe(2);
});
```

```sh
vitest run > /dev/null 2>&1
vitest run --last-failed --reporter=verbose 2>&1 | grep -E "✓|×|↓|Tests"
```

```text
 × src/b.test.ts > b fails
 ↓ src/b.test.ts > b passes
⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯
      Tests  1 failed | 1 skipped (2)
```

Vitest зберігає результати попереднього прогону у своєму кеші (`node_modules/.vite/vitest`), і `--last-failed` бере звідти провалені тести.

---

## 6. Керування прогоном

| Прапорець | Дія |
|---|---|
| `--bail=N` | зупинитися після N провалених тестів |
| `--retry=N` | перезапустити впалий тест до N разів |
| `--testTimeout=ms` | ліміт часу на тест (за замовчуванням 5000) |
| `--hookTimeout=ms` | ліміт на хук (10000) |
| `--allowOnly` | дозволити `.only`; у CI за замовчуванням заборонено |
| `--passWithNoTests` | код 0, якщо тестів не знайдено |
| `--silent` | не показувати `console.*` з тестів; `--silent=passed-only` — лише з провалених |
| `--hideSkippedTests` | не друкувати пропущені |
| `--maxWorkers=N` | кількість воркерів; `--no-file-parallelism` — файли по одному |
| `--sequence.shuffle` | перемішати порядок файлів і тестів (ловить залежності між тестами) |
| `--sequence.seed=N` | зерно перемішування для відтворення |
| `-u`, `--update` | оновити знімки |
| `--coverage` | зібрати покриття |
| `--typecheck` | запускати також тести типів |
| `--inspect-brk`, `--no-file-parallelism` | налагодження в Chrome DevTools |

### `--bail`

```ts
import { test, expect } from 'vitest';

test('one', () => expect(1).toBe(0));
test('two', () => expect(2).toBe(0));
test('three', () => expect(3).toBe(3));
```

```sh
vitest run --bail=1 --reporter=verbose 2>&1 | grep -E "✓|×|↓|Tests"
```

```text
 × src/many.test.ts > one
⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯
      Tests  1 failed (3)
```

Після першого провалу решта тестів не виконалась. Ліміт `--bail=N` Vitest порівнює із сумою провалів у вже завершених файлах: коли її досягнуто, нові файли не запускаються. Поточний файл зупиняється на першому ж провалі, лише якщо цей провал добиває ліміт; кілька провалів усередині одного файлу додаються до лічильника після його завершення. Тому `--bail=1` зупиняє миттєво, а з `--bail=2` файл із трьома провалами доходить до кінця.

### `.only` у CI

```ts
import { test, expect } from 'vitest';

test.only('focused', () => {
  expect(1).toBe(1);
});

test('other', () => {
  expect(1).toBe(1);
});
```

```sh
vitest run --reporter=verbose 2>&1 | grep -E "✓|↓|Tests"
```

```text
 ✓ src/focus.test.ts > focused
 ↓ src/focus.test.ts > other
      Tests  1 passed | 1 skipped (2)
```

```sh
CI=true vitest run 2>&1 | grep -E "Error|only|Tests" | head -3; echo "exit ${PIPESTATUS[0]}"
```

```text
⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯
Error: [Vitest] Unexpected .only modifier. Remove it or pass --allowOnly argument to bypass this error
      Tests  1 failed | 1 skipped (2)
exit 1
```

Локально `.only` мовчки пропускає решту тестів файлу. У CI (змінна `CI`) він заборонений і валить прогін — щоб забутий `.only` не вимкнув половину тестів у головній гілці.

---

## 7. Репортери

| Репортер | Вигляд | Коли |
|---|---|---|
| `default` | у терміналі — дерево файлів, що виконуються, і підсумок; без TTY — як `verbose` для провалів | щоденна робота |
| `verbose` | кожен тест окремим рядком | розбір, логи CI |
| `tree` | дерево `describe` → тести | читабельний звіт |
| `dot` | одна крапка на тест | великі набори |
| `minimal` | лише провали й підсумок | агенти, скрипти |
| `json` | JSON у `.vitest/json/output.json` | обробка іншими програмами |
| `junit` | XML у `.vitest/junit/output.xml` | Jenkins, GitLab |
| `github-actions` | анотації помилок у PR | вмикається сам у GitHub Actions |
| `tap`, `tap-flat` | формат TAP | інструменти TAP |
| `html` | сторінка `.vitest/index.html` (потрібен `@vitest/ui`) | перегляд у браузері |
| `blob` | бінарні результати для `--merge-reports` | шардинг |
| `hanging-process` | показує, що не дає процесу завершитись | зависання |

```ts
import { describe, test, expect } from 'vitest';

describe('math', () => {
  test('adds', () => expect(1 + 1).toBe(2));
  test('multiplies', () => expect(2 * 2).toBe(5));
  test.skip('divides', () => {});
});
```

```sh
vitest run --reporter=dot 2>&1 | sed '/⎯/,$d'
```

```text
·x-
```

У `dot` кожен тест — один символ: `·` пройдено, `x` провалено, `-` пропущено.

```sh
vitest run --reporter=tree 2>&1 | sed '/⎯/,$d'
```

```text
 ❯ src/r.test.ts (3 tests | 1 failed | 1 skipped) 5ms
   ❯ math (3)
     ✓ adds
     × multiplies
     ↓ divides
```

```sh
vitest run --reporter=json > /dev/null 2>&1; ls .vitest/json; node -e "const r=JSON.parse(require('fs').readFileSync('.vitest/json/output.json','utf8')); console.log(r.numTotalTests, r.numPassedTests, r.numFailedTests, r.numPendingTests); console.log(r.testResults[0].assertionResults.map(a=>a.fullName+': '+a.status).join('\n'))"
```

```text
output.json
3 1 1 1
math adds: passed
math multiplies: failed
math divides: skipped
```

```sh
vitest run --reporter=junit --reporter=default > /dev/null 2>&1; grep -oE "<testsuites [^>]*>|<testcase [^>]*name=\"[^\"]*\"" .vitest/junit/output.xml
```

```text
<testsuites name="vitest tests" tests="3" failures="1" errors="0" time="0.004647167">
<testcase classname="src/r.test.ts" name="math &gt; adds"
<testcase classname="src/r.test.ts" name="math &gt; multiplies"
<testcase classname="src/r.test.ts" name="math &gt; divides"
```

Кілька репортерів передають повтором прапорця. У Vitest 5 `json` і `junit` за замовчуванням **пишуть у файл** у папці `.vitest`, а не в stdout. Свій шлях — `--outputFile=report.json` або для кількох: `--outputFile.json=r.json --outputFile.junit=r.xml`. Повернути вивід у stdout — опція репортера `stdout: true` у конфігу. У `.gitignore` достатньо одного рядка `.vitest`.

---

## 8. Watch-режим

```text
 PASS  Waiting for file changes...
       press h to show help, press q to quit
```

| Клавіша | Дія |
|---|---|
| `a` або Enter | перезапустити всі тести |
| `r` | перезапустити тести з поточним фільтром |
| `f` | перезапустити лише провалені |
| `u` | оновити знімки, що не збіглися |
| `i` | інтерактивно переглянути кожен невдалий знімок |
| `p` | фільтр за назвою файлу |
| `t` | фільтр за назвою тесту (регулярний вираз) |
| `w` | фільтр за назвою проєкту |
| `h` | довідка |
| `q` | вихід |

Що перезапускається після збереження:

| Змінено | Перезапуск |
|---|---|
| тестовий файл | цей файл |
| модуль коду | тестові файли, що імпортують його прямо чи через ланцюжок |
| `setupFiles` | усі тести |
| конфіг або його імпорти | перезапуск Vitest |
| файл, який читають через `fs` (JSON-фікстура, шаблон) | нічого, поки не налаштовано `watchTriggerPatterns` |

Прапорець `--standalone` запускає watch-режим без першого прогону: тести виконуються, лише коли їх зачепить зміна.

---

## 9. UI та інтеграції

```sh
npm i -D @vitest/ui
npx vitest --ui
```

Відкривається веб-інтерфейс: дерево тестів, граф модулів, вивід консолі, код. У Vitest 5 адреса містить токен (`http://localhost:51204/__vitest__/?token=...`): відкривати треба посилання з терміналу, бо `/__vitest__/` без токена показує помилку.

Розширення Vitest для VS Code і вбудована підтримка WebStorm показують кнопки запуску біля кожного `test`, результати в редакторі й налагодження з точками зупинки.

---

## 10. Коди виходу і CI

| Ситуація | Код |
|---|---|
| усі тести зелені | 0 |
| хоч один тест упав | 1 |
| помилка під час збору файлу або необроблена помилка | 1 |
| не знайдено жодного тестового файлу | 1 (0 з `--passWithNoTests`) |
| `.only` у CI без `--allowOnly` | 1 |
| пороги покриття не досягнуто | 1 |

Мінімальний крок для GitHub Actions:

```yaml
- run: npm ci
- run: npx vitest run --coverage
```

Змінна `CI=true` вмикає режим одного прогону, забороняє `.only`, вимикає запис нових знімків (відсутній знімок — провал) і в GitHub Actions автоматично додає репортер `github-actions` з анотаціями в PR.

---

## 11. Типові помилки в розумінні

| Хибне уявлення | Як насправді |
|---|---|
| «`vitest user` — glob-шаблон» | це підрядок шляху: підійдуть і `user/api.test.ts`, і `superuser.test.ts` |
| «`-t` шукає точну назву тесту» | це регулярний вираз проти повної назви `describe > ... > test`, збіг будь-де |
| «`-t "login rejects"` знайде `login > rejects`» | у Vitest 5 роздільник ` > `, а не пробіл |
| «`-t` прискорює прогін великого проєкту» | файли однаково імпортуються; прискорює лише фільтр за файлом |
| «`vitest` у CI зависне в watch-режимі» | у CI він сам переходить у режим `run` |
| «`vitest related` у lint-staged завершиться сам» | без `--run` він залишиться у watch-режимі |
| «JSON-репортер друкує в stdout» | у Vitest 5 пише в `.vitest/json/output.json` |
| «`vite.config.ts` і `vitest.config.ts` зливаються» | `vitest.config.*` має пріоритет, `vite.config.*` ігнорується |
| «Конфіг знайдеться, хоч би з якої підпапки запускати» | з Vitest 5 батьківські папки не переглядаються |
| «Немає тестів — немає проблем» | код виходу 1, якщо не передано `--passWithNoTests` |
| «`.only` вплине лише на мій локальний запуск» | у CI він валить прогін, а локально мовчки пропускає решту тестів файлу |
| «Watch-режим помітить зміну JSON-фікстури» | лише файли з графу імпортів; для інших — `watchTriggerPatterns` |

---

## 12. Шпаргалка

```sh
npx vitest
npx vitest run
npx vitest run src/cart
npx vitest run src/cart.test.ts:42
npx vitest run -t "total > applies"
npx vitest run --tags-filter="backend && !slow"
npx vitest run --changed origin/main
npx vitest run --last-failed
npx vitest related src/price.ts --run
npx vitest list --filesOnly
npx vitest run --reporter=verbose --bail=1
npx vitest run --reporter=junit --outputFile=report.xml
npx vitest run --sequence.shuffle --sequence.seed=42
npx vitest --ui
```

| Сито | Прапорці |
|---|---|
| файли | позиційні підрядки, `file:line`, `--changed`, `--last-failed`, `--since-last-run`, `--project`, `related` |
| тести | `-t`, `--tags-filter`, `.only`, `.skip` |
| звіт | `--reporter`, `--outputFile`, `--silent`, `--hideSkippedTests` |
| поведінка | `--bail`, `--retry`, `--testTimeout`, `--sequence.shuffle`, `--maxWorkers` |

---

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чим відрізняються `vitest` і `vitest run`?

**2.** Яка мінімальна версія Node.js потрібна Vitest 5?

**3.** Чому користувачам Yarn у Vitest 5 треба окремо встановити `vite`?

**4.** Як передати аргументи `vitest` через `npm test`, щоб запустити лише файли з `cart` у шляху?

**5.** Які файли з цього списку знайде Vitest без конфігу: `a.test.ts`, `b.spec.mjs`, `c.test.jsx`, `d.e2e.ts`, `e.test.cts`, `node_modules/x/f.test.js`?

**6.** Що робить `vitest list --filesOnly`?

**7.** Є і `vite.config.ts`, і `vitest.config.ts`. Яким скористається Vitest?

**8.** Як із командного рядка задати опцію конфігу `test.testTimeout = 20000`?

**9.** Який код виходу, якщо тестових файлів немає взагалі?

**10.** Яка клавіша у watch-режимі перезапускає лише провалені тести?

### Рівень 2. Фільтрація

**11.** Які файли запустить `vitest run api`: `src/api.test.ts`, `src/rapid.test.ts`, `src/api/users.test.ts`, `src/capital.test.ts`?

**12.** Що запустить `-t "rejects"` для цього файлу?

```ts
import { describe, test } from 'vitest';

describe('login', () => {
  test('accepts a valid token', () => {});
  test('rejects an expired token', () => {});
});

describe('rejects', () => {
  test('logs the attempt', () => {});
});
```

**13.** Що запустить `-t "login token"` у тому самому файлі?

```ts
import { describe, test } from 'vitest';

describe('login', () => {
  test('accepts a valid token', () => {});
  test('rejects an expired token', () => {});
});
```

**14.** Як переписати фільтр із задачі 13, щоб він вибрав обидва тести групи `login`, у назві яких є `token`?

**15.** Назва тесту `returns (null)`. Чому `-t "returns (null)"` його не знаходить і як виправити?

```ts
import { test } from 'vitest';

test('returns (null)', () => {});
test('returns null', () => {});
```

**16.** Що запустить `vitest run src/x.test.ts:4`?

```ts
import { test } from 'vitest';

test('a', () => {
  const x = 1;
  const y = 2;
});

test('b', () => {});
```

**17.** Чому `vitest run x:4` не працює, а `vitest run src/x.test.ts:4` працює?

**18.** Чим `-t` відрізняється від фільтра за файлом з погляду швидкості?

**19.** Що робить `vitest run --changed origin/main` і де це корисно?

**20.** Тести впали, ви виправили код. Як запустити лише ті, що впали минулого разу?

### Рівень 3. Теги, only, bail

**21.** Тести з тегами. Що запустить `--tags-filter="backend && !slow"`?

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    tags: [{ name: 'backend' }, { name: 'slow' }, { name: 'frontend' }],
  },
});
```

```ts
import { test } from 'vitest';

test('db query', { tags: ['backend'] }, () => {});
test('report generation', { tags: ['backend', 'slow'] }, () => {});
test('button', { tags: ['frontend'] }, () => {});
test('no tags', () => {});
```

**22.** Тег, якого немає в конфігу. Що станеться?

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    tags: [{ name: 'backend' }],
  },
});
```

```ts
import { test } from 'vitest';

test('typo in tag', { tags: ['bakend'] }, () => {});
test('fine', () => {});
```

**23.** Що запуститься локально?

```ts
import { describe, test } from 'vitest';

describe('a', () => {
  test('a1', () => {});
  test.only('a2', () => {});
});

describe('b', () => {
  test('b1', () => {});
});
```

**24.** `describe.only` і звичайний тест в іншій групі. Що запуститься?

```ts
import { describe, test } from 'vitest';

describe.only('focused group', () => {
  test('x', () => {});
  test('y', () => {});
});

describe('other', () => {
  test('z', () => {});
});
```

**25.** Що станеться з файлом із задачі 23 у CI?

```ts
import { describe, test } from 'vitest';

describe('a', () => {
  test('a1', () => {});
  test.only('a2', () => {});
});
```

**26.** Скільки тестів виконається з `--bail=2`, якщо файл містить 5 тестів, з яких падають 1-й, 2-й і 4-й? Тести в одному файлі.

```ts
import { test, expect } from 'vitest';

test('t1', () => expect(1).toBe(0));
test('t2', () => expect(1).toBe(0));
test('t3', () => expect(1).toBe(1));
test('t4', () => expect(1).toBe(0));
test('t5', () => expect(1).toBe(1));
```

**27.** Навіщо запускати тести з `--sequence.shuffle` і чому разом із ним корисний `--sequence.seed`?

**28.** Тест, що іноді падає. Що покаже `--retry=2`, якщо він падає лише при першому запуску?

```ts
import { test, expect } from 'vitest';

let attempt = 0;

test('flaky', () => {
  attempt++;
  console.log('attempt', attempt);
  expect(attempt).toBeGreaterThan(1);
});
```

**29.** Чому `--retry` не варто вмикати глобально як «ліки від нестабільних тестів»?

**30.** Що вимкне `--silent=passed-only`?

```ts
import { test, expect } from 'vitest';

test('quiet pass', () => {
  console.log('from passing test');
  expect(1).toBe(1);
});

test('noisy fail', () => {
  console.log('from failing test');
  expect(1).toBe(2);
});
```

### Рівень 4. Репортери і CI

**31.** Куди Vitest 5 запише звіт `--reporter=json`, якщо не вказати `--outputFile`?

**32.** Як отримати одночасно звичайний вивід у терміналі і JUnit-файл `reports/junit.xml`?

**33.** Скрипт робить `vitest run --reporter=json | jq '.numFailedTests'` і після оновлення до Vitest 5 отримує помилку `jq`. Чому і як виправити двома способами?

**34.** Який репортер вмикається автоматично в GitHub Actions і що він дає?

**35.** Чим `verbose` відрізняється від `default`, коли терміналу немає (CI)?

**36.** Як змусити Vitest показати, що саме не дає процесу завершитися після тестів?

**37.** Що робить змінна оточення `CI=true` з поведінкою Vitest? Назвіть чотири наслідки.

**38.** Чому `vitest related src/a.ts` у `lint-staged` «зависає»?

**39.** Ви запускаєте `vitest` з підпапки `packages/web`, а конфіг лежить у корені репозиторію. Що зміниться у Vitest 5 і як запускати правильно?

**40.** Чим `vitest list` у Vitest 5 відрізняється від попередніх версій, і коли це важливо?

### Рівень 5. Практика

**41.** Напишіть команду, що запускає лише тести з `checkout` у шляху файлу і `coupon` у назві, зупиняється на першому провалі й друкує кожен тест окремим рядком.

**42.** Напишіть секцію `scripts` для `package.json`: watch-режим, один прогін, прогін із покриттям, лише змінені відносно `main`.

**43.** Що виведе `vitest list` для цього файлу?

```ts
import { describe, test } from 'vitest';

describe('cart', () => {
  test('adds', () => {});
  describe('coupon', () => {
    test('applies', () => {});
    test.skip('expires', () => {});
  });
});
```

```sh
vitest list
```

**44.** Тест падає лише в CI, локально зелений. Проєкт великий, тести в багатьох файлах. Які три прапорці допоможуть відтворити проблему локально?

**45.** Що запустить `vitest run --project unit`, якщо в конфігу є проєкти `unit` і `browser`?

**46.** Напишіть крок GitHub Actions, що запускає тести, записує JUnit-звіт у `reports/junit.xml` і не падає, якщо в пакеті ще немає тестів.

**47.** Чому замість `vitest -t "сповільнений тест"` у монорепо з 2000 файлів краще `vitest packages/billing -t "..."`?

**48.** Що виведе прогін з `-t "a.c"`?

```ts
import { test } from 'vitest';

test('abc', () => {});
test('a.c', () => {});
test('ac', () => {});
```

**49.** Як екранувати крапку з задачі 48, щоб запустився лише тест `a.c`?

```ts
import { test } from 'vitest';

test('abc', () => {});
test('a.c', () => {});
test('ac', () => {});
```

**50.** Опишіть, як ви налаштуєте запуск тестів у команді: що в `package.json`, що в CI, що в git-хуку `pre-commit`, як боротися з забутим `.only` і де лежать звіти.

### Відповіді

**1.** `vitest` у терміналі вмикає watch-режим і не завершується; у CI або без TTY поводиться як `run`. `vitest run` завжди робить один прогін і завершується з кодом виходу.

**2.** Node.js 22.12.

**3.** `vite` став peer-залежністю. npm, pnpm і Bun встановлюють peer-залежності самі, Yarn — ні, тому без явного `vite` у `package.json` Vitest його не знайде.

**4.** `npm test -- cart`. Усе після `--` npm передає скрипту.

**5.** `a.test.ts`, `b.spec.mjs`, `c.test.jsx`, `e.test.cts`. `d.e2e.ts` не має `.test`/`.spec`, а `node_modules` виключено.

**6.** Друкує список тестових файлів, що підходять під фільтри, без запуску і без назв тестів.

**7.** `vitest.config.ts`. `vite.config.ts` ігнорується; підключити його можна через `mergeConfig`.

**8.** `--testTimeout=20000`.

**9.** 1 (`No test files found`). З `--passWithNoTests` — 0.

**10.** `f`.

**11.** Усі чотири. Аргумент — підрядок шляху: `api` є в `src/api.test.ts`, у папці `src/api/`, у `r-api-d` і в `c-api-tal`.

**12.**

```text
○ login > accepts a valid token
✓ login > rejects an expired token
✓ rejects > logs the attempt
```

`rejects` знайдено в назві тесту `rejects an expired token` і в назві групи `rejects`, тож запустився і тест цієї групи.

**13.**

```text
○ login > accepts a valid token
○ login > rejects an expired token
```

Повна назва — `login > accepts a valid token`. Підрядка `login token` у ній немає.

**14.** `-t "login.*token"` або `-t "login > .*token"`.

**15.**

```text
○ returns (null)
✓ returns null
```

Дужки в регулярному виразі — група, тому шаблон шукає `returns null`. Під нього підійшов другий тест, а потрібний — ні. Екранувати: `-t "returns \(null\)"`.

**16.**

```text
○ src/x.test.ts:3 > a
○ src/x.test.ts:8 > b
💥 Error: No test found in src/x.test.ts in line 4
```

Рядок 4 — усередині тіла тесту `a`, а фільтр шукає тест, **оголошений** на цьому рядку. Правильно: `src/x.test.ts:3`.

**17.** Фільтр за рядком вимагає повного шляху з розширенням (відносного чи абсолютного). Частковий збіг, як для звичайного фільтра за файлом, тут не підтримується.

**18.** Фільтр за файлом відсікає файли до імпорту. `-t` застосовується після імпорту і збору, тому всі файли однаково виконуються, лише тести відсіюються.

**19.** Запускає лише тестові файли, зачеплені змінами відносно `origin/main` (за git і графом імпортів). Корисно в CI для PR і локально перед пушем.

**20.** `vitest run --last-failed`.

**21.**

```text
✓ db query
○ report generation
○ button
○ no tags
```

**22.**

```text
💥 Error: The tag "bakend" is not defined in the configuration. Available tags are:
```

Невідомий тег — помилка під час збору, а не тихе ігнорування. Так ловляться описки в назвах тегів.

**23.**

```text
○ a > a1
✓ a > a2
○ b > b1
```

`.only` діє на рівні файлу: запускаються лише позначені тести, усе інше пропущено.

**24.**

```text
✓ focused group > x
✓ focused group > y
○ other > z
```

**25.**

```text
○ a > a1
✗ a > a2 — [Vitest] Unexpected .only modifier. Remove it or pass --allowOnly argument to bypass this error
```

У CI `.only` — помилка: тест з `.only` позначено проваленим, прогін завершується з кодом 1.

**26.**

```text
✗ t1 — expected 1 to be +0 // Object.is equality
✗ t2 — expected 1 to be +0 // Object.is equality
✓ t3
✗ t4 — expected 1 to be +0 // Object.is equality
✓ t5
```

Усі п'ять тестів виконалися. Vitest рахує провали для `--bail` по завершенню файлів: файл зупиняється на першому провалі лише тоді, коли саме цей провал разом із провалами попередніх файлів досягає ліміту. Тут попередніх провалів немає, і `t1` дає лише 1 із 2. З `--bail=1` файл зупинився б одразу після `t1`.

**27.** Перемішування виявляє приховані залежності між тестами (тест проходить лише після іншого). Зерно фіксує конкретний порядок, щоб повторити провал: Vitest друкує seed, і `--sequence.seed=<seed>` відтворює той самий порядок.

**28.**

```text
▶ attempt 1
▶ attempt 2
✓ flaky (retry x1)
```

Перша спроба впала, друга пройшла — тест зарахований як пройдений.

**29.** Retry ховає справжні проблеми: гонки, залежність від порядку, витоки стану. Тест стає «зеленим», а баг лишається. Retry доречний точково, для тестів із зовнішньою нестабільністю (мережа в інтеграційних тестах), і з розслідуванням причини.

**30.**

```text
✓ quiet pass
▶ from failing test
✗ noisy fail — expected 1 to be 2 // Object.is equality
```

Вивід консолі пройденого тесту приховано, проваленого — показано.

**31.** У `.vitest/json/output.json`.

**32.** `vitest run --reporter=default --reporter=junit --outputFile.junit=reports/junit.xml`.

**33.** У Vitest 5 JSON-репортер пише у файл, а не в stdout, тож `jq` отримує текст іншого формату або порожнечу. Виправлення: читати файл (`jq '.numFailedTests' .vitest/json/output.json`) або ввімкнути вивід у stdout опцією `reporters: [['json', { stdout: true }]]`.

**34.** `github-actions`: друкує помилки у форматі анотацій, і GitHub показує їх просто в коді PR біля рядка, що впав.

**35.** Без TTY `default` не малює живе дерево і показує підсумок та провали; `verbose` додатково друкує кожен пройдений тест окремим рядком.

**36.** `--reporter=hanging-process`.

**37.** Режим одного прогону замість watch; `.only` заборонено; нові знімки не записуються (відсутній знімок — провал); у GitHub Actions автоматично додається репортер `github-actions`.

**38.** `related` без `--run` запускає watch-режим і чекає змін. Правильно: `vitest related --run`.

**39.** Vitest 5 не шукає конфіг у батьківських папках, тож запуск піде без кореневого конфігу. Правильно: `vitest --config ../../vitest.config.ts --dir .` або запускати з кореня з фільтром (`vitest packages/web`) чи через проєкти.

**40.** Vitest 5 розбирає файли статично, без виконання. Це швидше і безпечніше, але назви, обчислені під час виконання (цикли, `test.each` з динамічними даними), можуть відрізнятися від справжніх. `--no-static-parse` повертає збір через запуск.

**41.** `vitest run checkout -t coupon --bail=1 --reporter=verbose`.

**42.**

```json
{
  "scripts": {
    "test": "vitest",
    "test:run": "vitest run",
    "test:cov": "vitest run --coverage",
    "test:changed": "vitest run --changed main"
  }
}
```

**43.**

```text
src/list.test.ts > cart > adds
src/list.test.ts > cart > coupon > applies
```

Пропущений `expires` у список не потрапив: `list` показує тести, що були б запущені.

**44.** `CI=true` (умови як у CI: без `.only`, без запису знімків), `--sequence.shuffle` з `--sequence.seed=<seed з CI>` (той самий порядок), `--maxWorkers` як у CI (та сама паралельність). Часто допомагає ще `TZ=UTC` і та сама версія Node.

**45.** Лише тести проєкту `unit`; проєкт `browser` пропускається повністю.

**46.**

```yaml
- run: npx vitest run --passWithNoTests --reporter=default --reporter=junit --outputFile.junit=reports/junit.xml
```

**47.** `-t` фільтрує після імпорту, тож Vitest імпортує й збирає всі 2000 файлів. Фільтр `packages/billing` відкидає зайві файли до імпорту.

**48.**

```text
✓ abc
✓ a.c
○ ac
```

`.` у регулярному виразі — будь-який символ: `abc` і `a.c` підходять, `ac` (два символи) — ні.

**49.**

```text
○ abc
✓ a.c
○ ac
```

**50.** Приклад: `package.json` — `test` (watch), `test:run`, `test:cov`; CI — `npm ci`, `vitest run --coverage` з `CI=true` (`.only` заборонено автоматично), JUnit або `github-actions` для анотацій, артефакт покриття; `pre-commit` через `lint-staged` — `vitest related --run` для змінених файлів; звіти — у `.vitest/`, яка в `.gitignore`; додатково періодичний прогін із `--sequence.shuffle`, щоб ловити залежності між тестами.
