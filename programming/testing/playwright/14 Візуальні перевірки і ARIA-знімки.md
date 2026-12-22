# Візуальні перевірки і ARIA-знімки

Звичайні перевірки відповідають на запитання «чи є тут текст *$145*». Але зламана верстка, з'їхала кнопка, біла кнопка на білому фоні чи зникла іконка таким перевіркам невидимі. Знімкові перевірки порівнюють **увесь** результат з еталоном: `toHaveScreenshot` — пікселі, `toMatchAriaSnapshot` — дерево доступності (ролі, назви, стани), `toMatchSnapshot` — довільні дані. Нотатка пояснює, як створюються й оновлюються еталони, де вони лежать і чому залежать від платформи, як налаштовувати допуски, маскувати мінливі частини й вимикати анімації, як писати й частково зіставляти ARIA-знімки, і коли який вид знімка доречний.

Пов'язані нотатки: [[04 Локатори|Локатори]], [[06 Перевірки|Перевірки]], [[15 Емуляція і час|Емуляція і час]], [[17 Паралельність, CI і звіти|Паралельність, CI і звіти]], [[Playwright — зміст]].

---

## 1. Кілька способів зрозуміти знімок

### Знімок — затверджений результат

Перший запуск фіксує, як виглядає сторінка, — людина дивиться і погоджується: «так, правильно». Далі кожен запуск порівнює свіжий результат із затвердженим. Розбіжність — не обов'язково баг: це сигнал «щось змінилося, подивися». Якщо зміна навмисна, еталон оновлюють.

### Піксельний знімок — очі, ARIA-знімок — вуха

Скриншот бачить те, що бачить зрячий користувач: кольори, відступи, шрифти. ARIA-знімок «чує» те, що чує користувач програми читання з екрана: «заголовок рівня 1 *Catalog*, кнопка *Add to cart*, вимкнена кнопка *Out of stock*». Перший ламається від зміни шрифту, другий — ні; другий ламається від втрати ролі чи назви, перший цього не помітить.

### Знімок — багато перевірок одним рядком

Один ARIA-знімок картки товару замінює п'ять перевірок: заголовок, ціна, кнопка, її назва, її стан. Ціна — менше коду і повніша перевірка; плата — частіші оновлення еталона при будь-яких змінах.

### Ключовий приклад чотирма способами

Сторінка магазину з нотатки [[04 Локатори|Локатори]]. Задача: переконатися, що картка *Lamp shade* показана правильно.

```ts
import { defineConfig } from '@playwright/test';

const port = Number(process.env.PORT ?? 3000);

export default defineConfig({
  testDir: './tests',
  reporter: 'list',
  workers: 1,
  use: { baseURL: `http://localhost:${port}` },
  webServer: { command: 'node site/serve.mjs', url: `http://localhost:${port}/shop.html` },
});
```

**1. Окремі перевірки:**

```ts
import { test, expect } from '@playwright/test';

test('card by assertions', async ({ page }) => {
  await page.goto('/shop.html');
  const card = page.getByTestId('product-shade');
  await expect(card.getByRole('heading')).toHaveText('Lamp shade');
  await expect(card.locator('.price')).toHaveText('$8');
  await expect(card.getByRole('button')).toHaveText('Out of stock');
  await expect(card.getByRole('button')).toBeDisabled();
});
```

```text
✓ card by assertions
```

**2. Текст усієї картки:**

```ts
import { test, expect } from '@playwright/test';

test('card by text', async ({ page }) => {
  await page.goto('/shop.html');
  await expect(page.getByTestId('product-shade')).toHaveText('Lamp shade $8 Out of stock');
});
```

```text
✓ card by text
```

Коротко, але не видно, що кнопка вимкнена, і що «Lamp shade» — саме заголовок.

**3. ARIA-знімок:**

```ts
import { test, expect } from '@playwright/test';

test('card by aria snapshot', async ({ page }) => {
  await page.goto('/shop.html');
  await expect(page.getByTestId('product-shade')).toMatchAriaSnapshot(`
    - listitem:
      - heading "Lamp shade" [level=2]
      - text: $8
      - button "Out of stock" [disabled]
  `);
});
```

```text
✓ card by aria snapshot
```

Структура, ролі, назви і стан — одним описом, який читається як специфікація.

**4. Скриншот:**

```ts
import { test, expect } from '@playwright/test';

test('card by screenshot', async ({ page }) => {
  await page.goto('/shop.html');
  await expect(page.getByTestId('product-shade')).toHaveScreenshot('shade-card.png');
});
```

```sh
npx playwright test tests/screenshot.spec.ts > run.log
grep -E "✘|✓|Error|snapshot|writing" run.log | sed -E 's/ \([0-9.]+m?s\)//; s/^ +//' | head -4
npx playwright test tests/screenshot.spec.ts > run.log
grep -E "✘|✓|passed|failed" run.log | sed -E 's/ \([0-9.]+m?s\)//; s/^ +//'
find tests -name "*.png" | sed 's#.*/tests/#tests/#'
```

```text
✘  1 tests/screenshot.spec.ts:3:1 › card by screenshot
Error: A snapshot doesn't exist at tests/screenshot.spec.ts-snapshots/shade-card-darwin.png, writing actual.
Expected: tests/screenshot.spec.ts-snapshots/shade-card-darwin.png
Error Context: test-results/screenshot-card-by-screenshot/error-context.md
✓  1 tests/screenshot.spec.ts:3:1 › card by screenshot
1 passed
tests/screenshot.spec.ts-snapshots/shade-card-darwin.png
```

Перший запуск падає: еталона ще немає, Playwright записує його і просить перевірити. Другий проходить. Скриншот ловить і те, чого не видно в DOM: колір, відступи, шрифт, — але залежить від платформи й версії браузера.

## 2. Скриншоти

### Життєвий цикл еталона

| Ситуація | Що відбувається |
|---|---|
| Еталона немає | тест падає, файл записується як майбутній еталон |
| Збіг у межах допуску | тест проходить |
| Розбіжність | тест падає; поруч з результатами — `-actual.png`, `-expected.png`, `-diff.png`, у HTML-звіті — порівняння |
| Зміна навмисна | `npx playwright test --update-snapshots` |

`--update-snapshots` (`-u`) приймає режим: `changed` (типово — переписати ті, що не збіглися, і створити відсутні), `all` (переписати всі), `missing` (лише створити відсутні), `none`. Опція конфігурації `updateSnapshots: 'missing'` корисна на CI, щоб нові тести не падали на першому запуску.

### Розбіжність

```ts
import { test, expect } from '@playwright/test';

test('price changes the picture', async ({ page }) => {
  await page.goto('/shop.html');
  if (process.env.CHANGE) await page.getByTestId('product-shade').locator('.price').evaluate(el => { el.textContent = '$9'; });
  await expect(page.getByTestId('product-shade')).toHaveScreenshot('shade.png');
});
```

```sh
npx playwright test tests/diff.spec.ts --update-snapshots > /dev/null
CHANGE=1 npx playwright test tests/diff.spec.ts > run.log
grep -m2 -E "Error:|pixels" run.log | sed 's/^ *//'
ls test-results/*/ | grep png
```

```text
Error: expect(locator).toHaveScreenshot(expected) failed
28 pixels (ratio 0.01 of all image pixels) are different.
shade-actual.png
shade-diff.png
shade-expected.png
```

### Де лежать еталони

За замовчуванням — поруч зі спекою: `tests/diff.spec.ts-snapshots/shade-darwin.png`, а з проєктом `chromium` — `shade-chromium-darwin.png`. Назва містить **проєкт** (якщо проєкти задано) і **платформу**: Chromium на macOS і на Linux малює шрифти по-різному, тому еталони різні. Шаблон змінює `snapshotPathTemplate`:

```ts
export default defineConfig({
  snapshotPathTemplate: '{testDir}/__screenshots__/{testFilePath}/{arg}{ext}',
});
```

Плейсхолдери: `{testDir}`, `{testFilePath}`, `{testFileName}`, `{arg}` (назва з виклику), `{ext}`, `{projectName}`, `{platform}`, `{snapshotDir}`. Без `{platform}` одні й ті самі еталони використовуються на всіх ОС — це має сенс лише тоді, коли всі запуски йдуть в одному Docker-образі.

Практика для команд: оновлювати й перевіряти скриншоти **в тому самому контейнері, що й CI** (офіційний образ `mcr.microsoft.com/playwright:v1.66.1-noble`), а не на ноутбуках розробників.

### Опції

| Опція | Зміст |
|---|---|
| `maxDiffPixels` | скільки пікселів можуть відрізнятися |
| `maxDiffPixelRatio` | частка пікселів, 0–1 |
| `threshold` | наскільки може відрізнятися колір одного пікселя, 0–1 (типово 0.2) |
| `animations: 'disabled'` | зупинити CSS-анімації й переходи (типово для `toHaveScreenshot`) |
| `caret: 'hide'` | сховати курсор у полі (типово) |
| `mask: [locator]`, `maskColor` | закрити мінливі частини кольоровим прямокутником |
| `stylePath` | CSS, що застосовується лише під час знімка (сховати віджети, годинники) |
| `fullPage` | уся сторінка, а не лише видима область |
| `clip` | прямокутник `{ x, y, width, height }` |
| `scale: 'css'` | один піксель CSS — один піксель знімка, незалежно від `deviceScaleFactor` |
| `omitBackground` | прозорий фон замість білого |

Загальні значення задають у конфігурації: `expect: { toHaveScreenshot: { maxDiffPixels: 50 } }`.

```ts
import { test, expect } from '@playwright/test';

test('masked and tolerant', async ({ page }) => {
  await page.goto('/shop.html');
  if (process.env.CHANGE) {
    await page.getByTestId('cart-total').evaluate(el => { el.textContent = '$999'; });
    await page.getByRole('heading', { level: 1 }).evaluate(el => { el.style.letterSpacing = '0.3px'; });
  }
  await expect(page).toHaveScreenshot('shop.png', {
    mask: [page.getByTestId('cart-total')],
    maxDiffPixelRatio: 0.02,
  });
});
```

```sh
npx playwright test tests/options.spec.ts --update-snapshots > /dev/null
CHANGE=1 npx playwright test tests/options.spec.ts > run.log
grep -E "✓|✘|passed|failed" run.log | sed -E 's/ \([0-9.]+m?s\)//; s/^ +//'
```

```text
✓  1 tests/options.spec.ts:3:1 › masked and tolerant
1 passed
```

Сума закрита маскою, а невелика зміна заголовка вклалася в допуск 2 %.

### Чому скриншоти нестабільні і що з цим робити

| Причина | Рішення |
|---|---|
| Анімації, переходи, мерехтливий курсор | `animations: 'disabled'`, `caret: 'hide'` (типово) |
| Дати, лічильники, реклама, аватари | `mask`, `stylePath`, підставні дані, `page.clock` |
| Шрифти ще вантажаться | Playwright чекає шрифтів; власні веб-шрифти — локально |
| Різні ОС і версії браузера | один Docker-образ, `{platform}` у шаблоні |
| Згладжування, субпікселі | `threshold`, `maxDiffPixels` |
| Сторінка ще змінюється | `toHaveScreenshot` сам робить кілька знімків, доки два поспіль не збіжуться |

## 3. ARIA-знімки

### Формат

ARIA-знімок — YAML-дерево: кожен рядок — роль, у лапках — доступна назва, у квадратних дужках — атрибути, після двокрапки — діти або текст.

```ts
import { test, expect } from '@playwright/test';

test('prints the aria tree', async ({ page }) => {
  await page.goto('/shop.html');
  console.log(await page.getByRole('banner').ariaSnapshot());
  console.log(await page.getByRole('complementary', { name: 'Cart' }).ariaSnapshot());
});
```

```text
▶ - banner:
▶   - img "Lamp & Co logo"
▶   - navigation "Main":
▶     - link "Catalog":
▶       - /url: /shop.html
▶     - link "Cart":
▶       - /url: /cart.html
▶   - paragraph:
▶     - text: Free delivery over $100
▶     - button "Close banner": ×
▶ - complementary "Cart":
▶   - heading "Your cart" [level=2]
▶   - list
▶   - paragraph: "Total: $0"
▶   - button "Checkout"
✓ prints the aria tree
```

| Запис | Зміст |
|---|---|
| `- heading "Catalog" [level=1]` | роль, назва, атрибут |
| `- button "Out of stock" [disabled]` | стан |
| `- checkbox "In stock only" [checked]` | позначка; також `[checked=mixed]`, `[expanded]`, `[pressed]`, `[selected]` |
| `- text: $8` | текстовий вузол; `<p>` — `paragraph` |
| `- paragraph: "Total: $0"` | значення з `: ` — у лапках, бо це YAML |
| `- link "Cart":` з дітьми / `- /url: /cart.html` | властивості — з `/` |
| `- heading /Lamp \w+/` | регулярний вираз замість назви |
| `- list:` без дітей | дітей не перевіряти |

### Часткове зіставлення

Знімок за замовчуванням перевіряє, що описане **є** в дереві в тому порядку, а не що дерево **збігається повністю**: зайві вузли між описаними дозволені, атрибути, яких не вказано, не перевіряються.

```ts
import { test, expect } from '@playwright/test';

test('partial matching', async ({ page }) => {
  await page.goto('/shop.html');
  const main = page.getByRole('main');
  await expect(main).toMatchAriaSnapshot(`
    - heading "Catalog"
    - list:
      - listitem:
        - heading "Desk chair"
  `);
  console.log('partial snapshot matched');

  await expect(main).toMatchAriaSnapshot(`
    - heading /^Cat/ [level=1]
    - checkbox "In stock only" [checked]
  `);
  console.log('regex and attributes matched');

  await expect(main).toMatchAriaSnapshot(`
    - list:
      - listitem:
        - heading "Lamp shade"
      - listitem:
        - heading "Desk lamp"
  `, { timeout: 1000 });
});
```

```text
▶ partial snapshot matched
▶ regex and attributes matched
✘ partial matching
    Error: expect(locator).toMatchAriaSnapshot(expected) failed
    Locator: getByRole('main')
    Timeout: 1000ms
    - waiting for getByRole('main')
```

Порядок важливий: *Lamp shade* у списку після *Desk lamp*, тому останній знімок не збігся.

Суворіші режими: `- /children: equal` — діти мають збігтися точно, `- /children: deep-equal` — і діти дітей. ARIA-знімок — web-first перевірка: він повторюється до тайм-ауту, як `toHaveText`.

### Повідомлення про розбіжність

```ts
import { test, expect } from '@playwright/test';

test('aria mismatch', async ({ page }) => {
  await page.goto('/shop.html');
  await expect(page.getByTestId('product-lamp')).toMatchAriaSnapshot(`
    - listitem:
      - heading "Desk lamp" [level=3]
      - button "Buy now"
  `, { timeout: 1000 });
});
```

```sh
npx playwright test tests/aria-fail.spec.ts --reporter=line > run.log
sed -n '/Expected/,/Timeout/p' run.log | sed 's/^    //'
```

```text
- Expected  - 2
+ Received  + 3

  - listitem:
-   - heading "Desk lamp" [level=3]
+   - heading "Desk lamp" [level=2]
+   - text: $25
-   - button "Buy now"
+   - button "Add to cart"

Call log:
  - Expect "toMatchAriaSnapshot" getByTestId('product-lamp') with timeout 1000ms
  - waiting for getByTestId('product-lamp')
    11 × locator resolved to <li class="card" data-testid="product-lamp">…</li>
       - unexpected value "- listitem:
  - heading "Desk lamp" [level=2]
  - text: $25
  - button "Add to cart""

  3 | test('aria mismatch', async ({ page }) => {
  4 |   await page.goto('/shop.html');
> 5 |   await expect(page.getByTestId('product-lamp')).toMatchAriaSnapshot(`
    |                                                  ^
  6 |     - listitem:
  7 |       - heading "Desk lamp" [level=3]
  8 |       - button "Buy now"
    at tests/aria-fail.spec.ts:5:50

Error Context: test-results/aria-fail-aria-mismatch/error-context.md

  1 failed
tests/aria-fail.spec.ts:3:1 › aria mismatch ────────────────────────────────────────────────────
```

Розбіжність показано як diff YAML: `-` — що очікувалось, `+` — що є.

### Створення і оновлення

Порожній шаблон плюс `--update-snapshots` — Playwright запише знімок у код сам:

```ts
import { test, expect } from '@playwright/test';

test('generated snapshot', async ({ page }) => {
  await page.goto('/shop.html');
  await expect(page.getByRole('navigation', { name: 'Main' })).toMatchAriaSnapshot(``);
});
```

```sh
npx playwright test tests/aria-update.spec.ts --update-snapshots --update-source-method=overwrite > /dev/null 2>&1
sed -n '/toMatchAriaSnapshot/,/`);/p' tests/aria-update.spec.ts
```

```text
  await expect(page.getByRole('navigation', { name: 'Main' })).toMatchAriaSnapshot(`
    - navigation "Main":
      - link "Catalog":
        - /url: /shop.html
      - link "Cart":
        - /url: /cart.html
  `);
```

`--update-source-method` керує тим, як Playwright змінює файли спек: типовий `patch` лише кладе файл `.patch` у `test-results`, який треба застосувати `git apply`; `overwrite` переписує спеку одразу; `3way` вставляє маркери конфлікту зі старим і новим варіантом. Знімок можна тримати й окремим файлом: `toMatchAriaSnapshot({ name: 'nav.aria.yml' })`. Готове дерево зручно копіювати з `codegen` (кнопка «Assert snapshot») або з `locator.ariaSnapshot()`.

## 4. `toMatchSnapshot` для даних

Для довільних рядків і `Buffer` — `expect(value).toMatchSnapshot(name)`: файл-еталон поруч зі спекою, створення й оновлення як у скриншотів.

```ts
import { test, expect } from '@playwright/test';

test('catalog as text', async ({ page }) => {
  await page.goto('/shop.html');
  const rows = await page.locator('.card').evaluateAll(cards =>
    cards.map(c => `${c.querySelector('h2')!.textContent}\t${c.querySelector('.price')!.textContent}`).join('\n'));
  expect(rows).toMatchSnapshot('catalog.txt');
});
```

```sh
npx playwright test tests/data.spec.ts --update-snapshots > /dev/null
cat tests/data.spec.ts-snapshots/catalog*.txt
```

```text
Desk lamp	$25
Desk chair	$120
Lamp shade	$8
```

## 5. Що вибрати

| Задача | Інструмент |
|---|---|
| Конкретне значення, стан | `toHaveText`, `toBeDisabled`, … |
| Структура компонента, ролі, назви | `toMatchAriaSnapshot` |
| Доступність: назви кнопок, рівні заголовків | `toMatchAriaSnapshot` |
| Верстка, кольори, іконки, відступи | `toHaveScreenshot` |
| Порівняння великого тексту, CSV, JSON | `toMatchSnapshot` |
| Сторінка з даними, що змінюються | ARIA-знімок з регулярними виразами або скриншот з масками |

Скриншоти — дорожчі в підтримці: еталони на кожну ОС і браузер, оновлення після кожної зміни дизайну. Їх доречно тримати для ключових сторінок і компонентів дизайн-системи, а не для кожного тесту.

## 6. Типові помилки в розумінні

| Хибне уявлення | Як насправді |
|---|---|
| Перший запуск скриншот-тесту проходить | Падає і записує еталон для перевірки |
| Один еталон для всіх ОС | Назва включає проєкт і платформу; шрифти відрізняються |
| `--update-snapshots` — безпечна кнопка «полагодити» | Переписує еталони; кожну зміну треба переглянути |
| ARIA-знімок вимагає повного збігу | За замовчуванням частковий; повний — `/children: equal` |
| Порядок вузлів у ARIA-знімку не важливий | Важливий |
| ARIA-знімок перевіряє кольори | Лише ролі, назви, атрибути, текст |
| Скриншот бачить вміст `<iframe>` у ARIA-знімку | ARIA-знімок локатора показує iframe лише вузлом; скриншот бачить пікселі |
| Анімації треба вимикати вручну | `toHaveScreenshot` вимикає їх за замовчуванням |
| `threshold` — частка пікселів | Це допуск кольору одного пікселя; частка — `maxDiffPixelRatio` |
| Маска прибирає елемент з макета | Лише зафарбовує його прямокутником; місце лишається |

## 7. Шпаргалка

| Що | Як |
|---|---|
| Скриншот сторінки / елемента | `await expect(page).toHaveScreenshot('name.png')`, `await expect(locator).toHaveScreenshot()` |
| Оновити еталони | `npx playwright test -u`, `--update-snapshots=all \| changed \| missing \| none` |
| Допуски | `{ maxDiffPixels, maxDiffPixelRatio, threshold }` |
| Мінливе | `{ mask: [locator], maskColor }`, `{ stylePath }` |
| Уся сторінка | `{ fullPage: true }` |
| Шлях еталонів | `snapshotPathTemplate` |
| Типові опції | `expect: { toHaveScreenshot: { ... } }` |
| ARIA-знімок | ``await expect(locator).toMatchAriaSnapshot(`- heading "X" [level=1]`)`` |
| Отримати дерево | `await locator.ariaSnapshot()` |
| Згенерувати | порожній шаблон + `-u` |
| Точний збіг дітей | `- /children: equal` |
| Регулярний вираз | `- heading /Lamp \w+/` |
| Окремий файл | `toMatchAriaSnapshot({ name: 'x.aria.yml' })` |
| Дані | `expect(text).toMatchSnapshot('x.txt')` |

## Задачі для закріплення

Сторінка — `shop.html`. Відповідь — що виведе тест або команда.

### Рівень 1. Основи

**1.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('nav tree', async ({ page }) => {
  await page.goto('/shop.html');
  console.log(await page.getByRole('navigation', { name: 'Main' }).ariaSnapshot());
});
```

**2.** Що станеться під час першого запуску тесту з `toHaveScreenshot`?

**3.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('heading snapshot', async ({ page }) => {
  await page.goto('/shop.html');
  await expect(page.getByRole('main')).toMatchAriaSnapshot(`
    - heading "Catalog" [level=1]
  `);
  console.log('matched');
});
```

**4.** Чим ARIA-знімок відрізняється від скриншота? Що бачить кожен?

**5.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('wrong level', async ({ page }) => {
  await page.goto('/shop.html');
  await expect(page.getByRole('main')).toMatchAriaSnapshot(`
    - heading "Catalog" [level=2]
  `, { timeout: 500 });
});
```

**6.** Чому назви файлів еталонів містять `chromium` і `darwin`?

**7.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('checkbox state', async ({ page }) => {
  await page.goto('/shop.html');
  console.log(await page.getByRole('checkbox').ariaSnapshot());
  await page.getByRole('checkbox').uncheck();
  console.log(await page.getByRole('checkbox').ariaSnapshot());
});
```

**8.** Яка команда оновлює всі еталони, а яка — лише відсутні?

**9.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('cart tree', async ({ page }) => {
  await page.goto('/shop.html');
  await page.getByTestId('product-lamp').getByRole('button').click();
  console.log(await page.getByRole('complementary', { name: 'Cart' }).ariaSnapshot());
});
```

**10.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('footer', async ({ page }) => {
  await page.goto('/shop.html');
  console.log(await page.getByRole('contentinfo').ariaSnapshot());
});
```

### Рівень 2. ARIA-знімки

**11.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('extra nodes are allowed', async ({ page }) => {
  await page.goto('/shop.html');
  await expect(page.getByRole('list').first()).toMatchAriaSnapshot(`
    - list:
      - listitem:
        - button "Out of stock" [disabled]
  `);
  console.log('matched with omissions');
});
```

**12.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('children equal', async ({ page }) => {
  await page.goto('/shop.html');
  await expect(page.getByTestId('product-lamp')).toMatchAriaSnapshot(`
    - listitem:
      - /children: equal
      - heading "Desk lamp"
      - button "Add to cart"
  `, { timeout: 500 });
});
```

**13.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('regex name', async ({ page }) => {
  await page.goto('/shop.html');
  await expect(page.getByRole('main')).toMatchAriaSnapshot(`
    - list:
      - listitem:
        - heading /Desk \\w+/
        - text: /\\$\\d+/
  `);
  console.log('regex matched');
});
```

**14.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('link url', async ({ page }) => {
  await page.goto('/shop.html');
  await expect(page.getByRole('navigation')).toMatchAriaSnapshot(`
    - link "Cart":
      - /url: /cart.html
  `);
  console.log('url matched');
});
```

**15.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('hidden elements', async ({ page }) => {
  await page.setContent('<ul><li>Shown</li><li hidden>Hidden</li><li style="visibility:hidden">Invisible</li></ul>');
  console.log(await page.locator('ul').ariaSnapshot());
});
```

**16.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('aria-label wins', async ({ page }) => {
  await page.setContent('<button aria-label="Close dialog">×</button><img alt="Company logo" src="data:,"><input aria-label="Email" value="a@b.c">');
  console.log(await page.locator('body').ariaSnapshot());
});
```

**17.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('waits for the tree', async ({ page }) => {
  await page.setContent('<ul></ul>');
  await page.evaluate(() => setTimeout(() => document.querySelector('ul')!.innerHTML = '<li>Loaded</li>', 400));
  await expect(page.locator('ul')).toMatchAriaSnapshot(`
    - list:
      - listitem: Loaded
  `);
  console.log('snapshot waited');
});
```

**18.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('states', async ({ page }) => {
  await page.setContent(`
    <button aria-pressed="true">Bold</button>
    <button aria-expanded="false">Menu</button>
    <select aria-label="Size"><option>S</option><option selected>M</option></select>
  `);
  console.log(await page.locator('body').ariaSnapshot());
});
```

**19.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('order matters', async ({ page }) => {
  await page.goto('/shop.html');
  await expect(page.getByRole('banner')).toMatchAriaSnapshot(`
    - button "Close banner"
    - navigation "Main"
  `, { timeout: 500 });
});
```

**20.** Що виведе команда?

```ts
import { test, expect } from '@playwright/test';

test('generate card snapshot', async ({ page }) => {
  await page.goto('/shop.html');
  await expect(page.getByTestId('product-chair')).toMatchAriaSnapshot(``);
});
```

```sh
npx playwright test tests/t20.spec.ts --update-snapshots --update-source-method=overwrite > /dev/null 2>&1
sed -n '/toMatchAriaSnapshot/,/`);/p' tests/t20.spec.ts
```

### Рівень 3. Скриншоти

**21.** Що виведе команда?

```ts
import { test, expect } from '@playwright/test';

test('heading screenshot', async ({ page }) => {
  await page.goto('/shop.html');
  await expect(page.getByRole('heading', { level: 1 })).toHaveScreenshot('heading.png');
});
```

```sh
npx playwright test tests/t21.spec.ts > /dev/null; echo "first: $?"
npx playwright test tests/t21.spec.ts > /dev/null; echo "second: $?"
ls tests/t21.spec.ts-snapshots
```

**22.** Що виведе команда?

```ts
import { test, expect } from '@playwright/test';

test('changed text', async ({ page }) => {
  await page.goto('/shop.html');
  if (process.env.CHANGE) await page.getByRole('heading', { level: 1 }).evaluate(el => { el.textContent = 'Catalogue'; });
  await expect(page.getByRole('heading', { level: 1 })).toHaveScreenshot('h1.png');
});
```

```sh
npx playwright test tests/t22.spec.ts -u > /dev/null
CHANGE=1 npx playwright test tests/t22.spec.ts > run.log; echo "exit: $?"
ls test-results/*/ | grep png | sort
```

**23.** Що виведе команда?

```ts
import { test, expect } from '@playwright/test';

test('masked price', async ({ page }) => {
  await page.goto('/shop.html');
  if (process.env.CHANGE) await page.getByTestId('product-chair').locator('.price').evaluate(el => { el.textContent = '$130'; });
  await expect(page.getByTestId('product-chair')).toHaveScreenshot('chair.png', { mask: [page.getByTestId('product-chair').locator('.price')] });
});
```

```sh
npx playwright test tests/t23.spec.ts -u > /dev/null
CHANGE=1 npx playwright test tests/t23.spec.ts > /dev/null; echo "exit: $?"
```

**24.** Що виведе команда?

```ts
import { test, expect } from '@playwright/test';

test('tolerance', async ({ page }) => {
  await page.goto('/shop.html');
  if (process.env.CHANGE) await page.getByTestId('product-chair').locator('.price').evaluate(el => { el.textContent = '$130'; });
  await expect(page.getByTestId('product-chair')).toHaveScreenshot('chair.png', { maxDiffPixels: Number(process.env.MAX ?? 0) });
});
```

```sh
npx playwright test tests/t24.spec.ts -u > /dev/null
CHANGE=1 npx playwright test tests/t24.spec.ts > /dev/null; echo "max 0: $?"
CHANGE=1 MAX=100000 npx playwright test tests/t24.spec.ts > /dev/null; echo "max 100000: $?"
```

**25.** Що виведе команда?

```ts
import { test, expect } from '@playwright/test';

test('style path hides the banner', async ({ page }) => {
  await page.goto('/shop.html');
  if (process.env.CHANGE) await page.locator('.banner').evaluate(el => { el.firstChild!.textContent = 'Free delivery over $50 '; });
  await expect(page.getByRole('banner')).toHaveScreenshot('header.png', { stylePath: 'tests/hide.css' });
});
```

```css
.banner { visibility: hidden; }
```

```sh
npx playwright test tests/t25.spec.ts -u > /dev/null
CHANGE=1 npx playwright test tests/t25.spec.ts > /dev/null; echo "exit: $?"
```

**26.** Що виведе команда?

```ts
import { test, expect } from '@playwright/test';

test('missing only', async ({ page }) => {
  await page.goto('/shop.html');
  await expect(page.getByRole('heading', { level: 1 })).toHaveScreenshot('a.png');
  await expect(page.getByTestId('cart-total')).toHaveScreenshot('b.png');
});
```

```sh
npx playwright test tests/t26.spec.ts --update-snapshots=missing > /dev/null; echo "exit: $?"
ls tests/t26.spec.ts-snapshots
```

**27.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('raw screenshot', async ({ page }) => {
  await page.goto('/shop.html');
  const buffer = await page.getByRole('heading', { level: 1 }).screenshot();
  console.log(buffer.subarray(1, 4).toString(), buffer.length > 100);
  const full = await page.screenshot({ fullPage: true, type: 'jpeg', quality: 50 });
  console.log(full[0] === 0xff && full[1] === 0xd8);
});
```

**28.** Що виведе команда?

```ts
import { test, expect } from '@playwright/test';

test('animated element', async ({ page }) => {
  await page.setContent(`
    <style>@keyframes spin { to { transform: rotate(360deg) } } div { width: 40px; height: 40px; background: teal; animation: spin 1s linear infinite }</style>
    <div></div>
  `);
  await expect(page.locator('div')).toHaveScreenshot('spinner.png', { animations: process.env.ANIM === 'allow' ? 'allow' : 'disabled', timeout: 3000 });
});
```

```sh
npx playwright test tests/t28.spec.ts -u > /dev/null; echo "record: $?"
npx playwright test tests/t28.spec.ts > /dev/null; echo "disabled: $?"
ANIM=allow npx playwright test tests/t28.spec.ts > /dev/null; echo "allow: $?"
```

**29.** Що виведе команда?

```ts
import { test, expect } from '@playwright/test';

test('custom path', async ({ page }) => {
  await page.goto('/shop.html');
  await expect(page.getByRole('heading', { level: 1 })).toHaveScreenshot('title.png');
});
```

```ts
import base from './playwright.config';
import { defineConfig } from '@playwright/test';

export default defineConfig(base, {
  snapshotPathTemplate: '{testDir}/__screenshots__/{projectName}/{arg}{ext}',
});
```

```sh
npx playwright test tests/t29.spec.ts --config=shots.config.ts -u > /dev/null
find tests/__screenshots__ -type f
```

**30.** Що виведе команда?

```ts
import { test, expect } from '@playwright/test';

test('text snapshot', async ({ page }) => {
  await page.goto('/shop.html');
  expect(await page.getByRole('navigation').innerText()).toMatchSnapshot('nav.txt');
});
```

```sh
npx playwright test tests/t30.spec.ts > /dev/null; echo "first: $?"
cat tests/t30.spec.ts-snapshots/nav*.txt; echo
npx playwright test tests/t30.spec.ts > /dev/null; echo "second: $?"
```

### Рівень 4. Комбінування і діагностика

**31.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('snapshot after an action', async ({ page }) => {
  await page.goto('/shop.html');
  await page.getByTestId('product-chair').getByRole('button').click();
  await expect(page.getByRole('complementary', { name: 'Cart' })).toMatchAriaSnapshot(`
    - heading "Your cart" [level=2]
    - list:
      - listitem: Desk chair
    - paragraph: "Total: $120"
    - button "Checkout"
  `);
  console.log('cart snapshot matched');
});
```

**32.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('loose text', async ({ page }) => {
  await page.goto('/shop.html');
  await expect(page.getByRole('complementary')).toMatchAriaSnapshot(`
    - text: /Total: \\$\\d+/
  `);
  console.log('regex text matched');
});
```

**33.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('soft snapshot', async ({ page }) => {
  await page.goto('/shop.html');
  await expect.soft(page.getByRole('main')).toMatchAriaSnapshot(`- heading "Shop"`, { timeout: 300 });
  await expect.soft(page.getByRole('banner')).toMatchAriaSnapshot(`- link "Home"`, { timeout: 300 });
  console.log('errors:', test.info().errors.length);
});
```

**34.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('not', async ({ page }) => {
  await page.goto('/shop.html');
  await expect(page.getByRole('main')).not.toMatchAriaSnapshot(`- button "Buy now"`);
  console.log('no Buy now button');
});
```

**35.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('page-level tree depth', async ({ page }) => {
  await page.setContent('<main><section aria-label="Promo"><h2>Sale</h2><p>Up to <b>50%</b> off</p></section></main>');
  console.log(await page.locator('body').ariaSnapshot());
});
```

**36.** Що виведе команда?

```ts
import { test, expect } from '@playwright/test';

test('two snapshots in one test', async ({ page }) => {
  await page.goto('/shop.html');
  await expect(page.getByTestId('product-lamp')).toHaveScreenshot();
  await expect(page.getByTestId('product-chair')).toHaveScreenshot();
});
```

```sh
npx playwright test tests/t36.spec.ts -u > /dev/null
ls tests/t36.spec.ts-snapshots
```

**37.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('aria file snapshot', async ({ page }) => {
  await page.goto('/shop.html');
  await expect(page.getByRole('navigation')).toMatchAriaSnapshot({ name: 'nav.aria.yml' });
});
```

**38.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('form tree', async ({ page }) => {
  await page.goto('/shop.html');
  console.log(await page.getByRole('search').ariaSnapshot());
});
```

**39.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('text is normalized', async ({ page }) => {
  await page.setContent('<p>  Hello\n   <span>world</span>  </p>');
  console.log(JSON.stringify(await page.locator('p').ariaSnapshot()));
});
```

**40.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('deep-equal', async ({ page }) => {
  await page.goto('/shop.html');
  await expect(page.getByRole('navigation')).toMatchAriaSnapshot(`
    - navigation "Main":
      - /children: deep-equal
      - link "Catalog"
      - link "Cart"
  `, { timeout: 500 });
});
```

### Рівень 5. Практика

**41.** Напишіть ARIA-знімок усього кошика після додавання лампи і крісла.

**42.** Напишіть скриншот-тест шапки, у якому банер прихований через `stylePath`, а сума кошика замаскована.

**43.** Налаштуйте конфігурацію: еталони в `__screenshots__/{projectName}/{testFilePath}/{arg}{ext}`, допуск 1 % пікселів для всіх скриншотів, `updateSnapshots: 'missing'` на CI.

**44.** Поясніть, як організувати оновлення скриншотів у команді, щоб еталони не залежали від ОС розробника.

**45.** Перевірте ARIA-знімком, що всі кнопки картки товарів мають доступні назви.

**46.** Сторінка показує поточну дату в шапці. Як зробити її скриншот стабільним? Назвіть три способи.

**47.** Перевірте знімком дані каталогу у форматі CSV.

**48.** Коли ARIA-знімок кращий за набір `toHaveText`, а коли гірший?

**49.** Скриншот-тест падає на CI з різницею в кілька пікселів, а локально проходить. Що перевірити?

**50.** Чому `--update-snapshots` у pipeline CI — погана ідея?

### Відповіді

**1.**

```text
▶ - navigation "Main":
▶   - link "Catalog":
▶     - /url: /shop.html
▶   - link "Cart":
▶     - /url: /cart.html
✓ nav tree
```

**2.** Тест упаде з повідомленням, що еталона немає, і запише поточний знімок як еталон у папку `*-snapshots` поруч зі спекою. Наступні запуски порівнюватимуть з ним; перед комітом еталон треба переглянути.

**3.**

```text
▶ matched
✓ heading snapshot
```

**4.** ARIA-знімок описує дерево доступності: ролі, доступні назви, стани (`disabled`, `checked`, `level`), текст — те, що чує користувач програми читання з екрана. Скриншот порівнює пікселі: кольори, відступи, шрифти, іконки — те, що бачить зрячий користувач. ARIA-знімок не залежить від платформи і дизайну, скриншот — залежить.

**5.**

```text
✘ wrong level
    Error: expect(locator).toMatchAriaSnapshot(expected) failed
    Locator: getByRole('main')
    Timeout: 500ms
    - waiting for getByRole('main')
```

**6.** Еталони для різних проєктів (браузерів) і операційних систем різні: шрифти, згладжування й рендер відрізняються. Тому Playwright вставляє назву проєкту і платформу в ім'я файлу і порівнює лише з відповідним еталоном.

**7.**

```text
▶ - checkbox "In stock only" [checked]
▶ - checkbox "In stock only"
✓ checkbox state
```

**8.** `npx playwright test --update-snapshots=all` переписує всі; `--update-snapshots=missing` лише створює відсутні. Без значення (`-u`) — режим `changed`.

**9.**

```text
▶ - complementary "Cart":
▶   - heading "Your cart" [level=2]
▶   - list:
▶     - listitem: Desk lamp
▶   - paragraph: "Total: $25"
▶   - button "Checkout"
✓ cart tree
```

**10.**

```text
▶ - contentinfo: Help © 2026 Lamp & Co
✓ footer
```

**11.**

```text
▶ matched with omissions
✓ extra nodes are allowed
```

**12.**

```text
✘ children equal
    Error: expect(locator).toMatchAriaSnapshot(expected) failed
    Locator: getByTestId('product-lamp')
    Timeout: 500ms
    - waiting for getByTestId('product-lamp')
```

Ціни (`text: $25`) немає в описі, а з `/children: equal` пропуски заборонено.

**13.**

```text
▶ regex matched
✓ regex name
```

**14.**

```text
▶ url matched
✓ link url
```

**15.**

```text
▶ - list:
▶   - listitem: Shown
✓ hidden elements
```

**16.**

```text
▶ - button "Close dialog": ×
▶ - img "Company logo"
▶ - textbox "Email": a@b.c
✓ aria-label wins
```

**17.**

```text
▶ snapshot waited
✓ waits for the tree
```

**18.**

```text
▶ - button "Bold" [pressed]
▶ - button "Menu"
▶ - combobox "Size":
▶   - option "S"
▶   - option "M" [selected]
✓ states
```

**19.**

```text
✘ order matters
    Error: expect(locator).toMatchAriaSnapshot(expected) failed
    Locator: getByRole('banner')
    Timeout: 500ms
    - waiting for getByRole('banner')
```

Кнопка банера в дереві стоїть після навігації.

**20.**

```text
  await expect(page.getByTestId('product-chair')).toMatchAriaSnapshot(`
    - listitem:
      - heading "Desk chair" [level=2]
      - text: /\\$\\d+/
      - button "Add to cart"
  `);
```

Для ціни генератор сам підставив регулярний вираз: числа в тексті він узагальнює, щоб знімок не ламався від зміни значення.

**21.**

```text
first: 1
second: 0
heading-darwin.png
```

**22.**

```text
exit: 1
h1-actual.png
h1-diff.png
h1-expected.png
```

**23.**

```text
exit: 0
```

Змінилась лише замаскована область, тож знімки збіглися.

**24.**

```text
max 0: 1
max 100000: 0
```

**25.**

```text
exit: 0
```

Банер прихований стилем лише на час знімка, тож зміна тексту в ньому не вплинула.

**26.**

```text
exit: 0
a-darwin.png
b-darwin.png
```

Режим `missing` записав відсутні еталони і не позначив тест упалим.

**27.**

```text
▶ PNG true
▶ true
✓ raw screenshot
```

**28.**

```text
record: 0
disabled: 0
allow: 1
```

З `animations: 'allow'` анімація крутиться, і два знімки поспіль не збігаються до тайм-ауту.

**29.**

```text
tests/__screenshots__/title.png
```

Проєктів у конфігурації немає, тож `{projectName}` порожній, і папки для проєкту не з'явилося.

**30.**

```text
first: 1
Catalog Cart
second: 0
```

**31.**

```text
▶ cart snapshot matched
✓ snapshot after an action
```

`<p>Total: …</p>` у дереві — `paragraph`, а значення з двокрапкою взято в лапки, щоб YAML не прочитав його як пару «ключ: значення».

**32.**

```text
✘ loose text
    Error: expect(locator).toMatchAriaSnapshot(expected) failed
    Locator: getByRole('complementary')
    Expected: "- text: /Total: \\$\\d+/"
    Error: Nested mappings are not allowed in compact mappings at line 1, column 9:
```

Знімок — це YAML, а `Total: ` всередині значення YAML читає як ще одну пару «ключ: значення». Регулярний вираз з двокрапкою беруть у лапки: `- paragraph: "/Total: \\$\\d+/"` — і роль тут `paragraph`, а не `text`.

**33.**

```text
▶ errors: 2
✘ soft snapshot
    Error: expect(locator).toMatchAriaSnapshot(expected) failed
    Locator: getByRole('main')
    Timeout: 300ms
    - waiting for getByRole('main')
    Locator: getByRole('banner')
    Timeout: 300ms
```

**34.**

```text
▶ no Buy now button
✓ not
```

**35.**

```text
▶ - main:
▶   - region "Promo":
▶     - heading "Sale" [level=2]
▶     - paragraph: Up to 50% off
✓ page-level tree depth
```

**36.**

```text
two-snapshots-in-one-test-1-darwin.png
two-snapshots-in-one-test-2-darwin.png
```

Без назви файл називається за назвою тесту з порядковим номером.

**37.**

```text
first: 0
- navigation "Main":
  - link "Catalog":
    - /url: /shop.html
  - link "Cart":
    - /url: /cart.html
second: 0
```

На відміну від скриншота, відсутній файл ARIA-знімка записується без падіння тесту.

**38.**

```text
▶ - search:
▶   - text: Search
▶   - searchbox "Search"
▶   - button "Search"
✓ form tree
```

**39.**

```text
▶ "- paragraph: Hello world"
✓ text is normalized
```

**40.**

```text
✓ deep-equal
```

**41.**

```ts
import { test, expect } from '@playwright/test';

test('cart with two products', async ({ page }) => {
  await page.goto('/shop.html');
  await page.getByTestId('product-lamp').getByRole('button').click();
  await page.getByTestId('product-chair').getByRole('button').click();
  await expect(page.getByRole('complementary', { name: 'Cart' })).toMatchAriaSnapshot(`
    - complementary "Cart":
      - heading "Your cart" [level=2]
      - list:
        - listitem: Desk lamp
        - listitem: Desk chair
      - paragraph: "Total: $145"
      - button "Checkout"
  `);
});
```

```text
✓ cart with two products
```

**42.**

```ts
import { test, expect } from '@playwright/test';

test('stable header', async ({ page }) => {
  await page.goto('/shop.html');
  await expect(page.getByRole('banner')).toHaveScreenshot('header.png', {
    stylePath: 'tests/hide.css',
    mask: [page.getByRole('link', { name: 'Cart' })],
  });
});
```

```css
.banner { visibility: hidden; }
```

```sh
npx playwright test tests/t42.spec.ts -u > /dev/null; echo "recorded: $?"
npx playwright test tests/t42.spec.ts > /dev/null; echo "compared: $?"
```

```text
recorded: 0
compared: 0
```

У шапці магазину суми кошика немає, тож маскується посилання *Cart*, де в реальному застосунку зазвичай стоїть лічильник.

**43.**

```ts
import { defineConfig } from '@playwright/test';

export default defineConfig({
  snapshotPathTemplate: '{testDir}/__screenshots__/{projectName}/{testFilePath}/{arg}{ext}',
  updateSnapshots: process.env.CI ? 'missing' : 'changed',
  expect: {
    toHaveScreenshot: { maxDiffPixelRatio: 0.01 },
  },
});
```

**44.** Генерувати й перевіряти еталони в тому самому Docker-образі, що й CI (`mcr.microsoft.com/playwright:v1.66.1-noble`): розробник запускає `docker run … npx playwright test -u` або окрему задачу CI «update snapshots», яка комітить нові файли в гілку для рев'ю. Версію Playwright і образу фіксують разом. Без цього еталони з macOS ніколи не збігатимуться з Linux на CI.

**45.**

```ts
import { test, expect } from '@playwright/test';

test('every card button has a name', async ({ page }) => {
  await page.goto('/shop.html');
  await expect(page.locator('.products')).toMatchAriaSnapshot(`
    - list:
      - listitem:
        - button /\\S+/
      - listitem:
        - button /\\S+/
      - listitem:
        - button /\\S+/
  `);
  for (const button of await page.locator('.card button').all()) {
    await expect(button).toHaveAccessibleName(/\S/);
  }
});
```

```text
✓ every card button has a name
```

**46.** (1) Зафіксувати час: `page.clock.setFixedTime(new Date('2026-01-01T10:00:00'))` до завантаження сторінки (див. [[15 Емуляція і час|Емуляція і час]]). (2) Замаскувати елемент з датою: `mask: [page.getByTestId('date')]`. (3) Сховати його стилем лише на час знімка: `stylePath` з `visibility: hidden`. Ще варіант — підставити дату через `page.route`, якщо вона приходить з API.

**47.**

```ts
import { test, expect } from '@playwright/test';

test('catalog csv', async ({ page }) => {
  await page.goto('/shop.html');
  const csv = await page.locator('.card').evaluateAll(cards => ['name,price', ...cards.map(c =>
    `${c.querySelector('h2')!.textContent},${c.querySelector('.price')!.textContent!.slice(1)}`)].join('\n'));
  expect(csv).toMatchSnapshot('catalog.csv');
});
```

```sh
npx playwright test tests/t47.spec.ts -u > /dev/null
cat tests/t47.spec.ts-snapshots/catalog*.csv; echo
```

```text
name,price
Desk lamp,25
Desk chair,120
Lamp shade,8
```

**48.** Кращий — коли треба перевірити структуру і доступність компонента цілком: ролі, назви, стани, порядок; один знімок замінює багато рядків і ловить пропущені назви кнопок. Гірший — коли тест про одне конкретне значення: повідомлення `toHaveText` точніше, а знімок ламається від непов'язаних змін (новий елемент у компоненті) і потребує оновлення.

**49.** Чи збігається середовище: ОС і архітектура (еталон з macOS проти Linux на CI), версія браузера і Playwright, шрифти в системі, `deviceScaleFactor`, мова й часовий пояс. Чи немає мінливих частин (час, анімації, курсор, віджети). Переглянути `-diff.png` у звіті: якщо відрізняється згладжування тексту — генерувати еталони в образі CI; якщо реальний вміст — маскувати чи стабілізувати.

**50.** CI перепише еталони під будь-яку поточну картинку — і тести стануть зеленими навіть зі справжньою регресією. Еталон має змінюватися лише свідомо, з переглядом людиною. На CI доречний хіба що `missing` для нових тестів або окрема ручна задача оновлення, результат якої йде на рев'ю.
