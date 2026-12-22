# Налагодження і trace viewer

Тест упав. Далі треба зрозуміти **чому**: зламався застосунок, тест чи середовище. Чим швидше відповідь, тим дешевше обходяться E2E-тести. Playwright дає для цього цілий набір інструментів: детальні повідомлення з журналом дій, файл контексту помилки зі станом сторінки, режим UI з покроковим переглядом, інспектор з паузою, **trace** — запис усього прогону, який відкривається вже після падіння, навіть на CI, — скриншоти, відео, журнали консолі й мережі. Нотатка пояснює, що показує кожен інструмент, як читати повідомлення про помилку, як налаштувати trace, скриншоти й відео, як збирати консоль і мережу в тесті, як налагоджувати локатори і який порядок дій дає відповідь найшвидше.

Пов'язані нотатки: [[02 Встановлення, запуск і CLI|Встановлення, запуск і CLI]], [[07 Автоочікування, тайм-аути і нестабільність|Автоочікування, тайм-аути і нестабільність]], [[17 Паралельність, CI і звіти|Паралельність, CI і звіти]], [[Playwright — зміст]].

---

## 1. Кілька способів зрозуміти налагодження

### Падіння — це симптом, а не діагноз

`Timeout 5000ms exceeded` каже лише, що очікуване не сталося. Причина може бути будь-де: кнопку перейменували, запит повернув 500, сторінка ще вантажилась, тест клацнув не туди на попередньому кроці. Налагодження — пошук першої точки, де реальність розійшлася з очікуванням тесту.

### Trace — «чорна скринька» прогону

Як бортовий самописець, trace записує кожну дію, знімок DOM до і після, мережу, консоль, вихідний код. Відтворювати падіння не треба: його можна «перемотати» вже після того, як воно сталося, — на будь-якій машині й будь-коли.

### Інструменти — від найдешевшого до найдорожчого

Повідомлення про помилку → файл контексту → trace → режим UI → `--debug` з паузою. Більшість падінь пояснюють перші два кроки, решта — trace. Запуск в інспекторі потрібен рідко, коли треба «помацати» сторінку руками.

### Ключовий приклад чотирма способами

Магазин з нотатки [[04 Локатори|Локатори]] і тест, що чекає кнопку *Buy now*, якої на сторінці немає.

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

```ts
import { test, expect } from '@playwright/test';

test('buys a lamp', async ({ page }) => {
  await page.goto('/shop.html');
  await page.getByTestId('product-lamp').getByRole('button', { name: 'Buy now' }).click({ timeout: 2000 });
  await expect(page.getByTestId('cart-total')).toHaveText('$25');
});
```

**1. Повідомлення про помилку:**

```sh
npx playwright test tests/buy.spec.ts --reporter=line > run.log
sed -n '/Error:/,/at tests/p' run.log | sed 's/^    //' | grep -v "^ *$"
```

```text
TimeoutError: locator.click: Timeout 2000ms exceeded.
Call log:
  - waiting for getByTestId('product-lamp').getByRole('button', { name: 'Buy now' })
  3 | test('buys a lamp', async ({ page }) => {
  4 |   await page.goto('/shop.html');
> 5 |   await page.getByTestId('product-lamp').getByRole('button', { name: 'Buy now' }).click({ timeout: 2000 });
    |                                                                                   ^
  6 |   await expect(page.getByTestId('cart-total')).toHaveText('$25');
  7 | });
  8 |
    at tests/buy.spec.ts:5:83
Error Context: test-results/buy-buys-a-lamp/error-context.md
  1 failed
tests/buy.spec.ts:3:1 › buys a lamp ────────────────────────────────────────────────────────────
```

Повідомлення каже, *що* не вдалося (`locator.click`), *скільки* чекали, *який* локатор і *де* в коді. Журнал виклику (`Call log`) — що Playwright робив, поки чекав.

**2. Файл контексту помилки:**

```sh
npx playwright test tests/buy.spec.ts > /dev/null
find test-results -type f | sed 's#.*test-results/#test-results/#' | sort
grep '^# ' test-results/*/error-context.md
sed -n '/^# Page snapshot/,/^# Test source/p' test-results/*/error-context.md | grep -A3 'heading "Desk lamp"'
```

```text
test-results/.last-run.json
test-results/buy-buys-a-lamp/error-context.md
# Instructions
# Test info
# Error details
# Page snapshot
# Test source
        - heading "Desk lamp" [level=2] [ref=e18]
        - text: $25
        - button "Add to cart" [ref=e19]
      - listitem [ref=e20]:
```

`error-context.md` складається з розділів: інструкція для мовної моделі (файл зручно просто віддати їй), назва тесту, текст помилки, ARIA-знімок сторінки в момент падіння і фрагмент коду. У знімку видно, що в картці лампи є кнопка *Add to cart*, а *Buy now* немає, — діагноз готовий без запуску браузера.

**3. Trace:**

```sh
npx playwright test tests/buy.spec.ts --trace on > /dev/null
find test-results -type f | sed 's#.*test-results/#test-results/#' | sort
unzip -l test-results/*/trace.zip | awk 'NR>3 && $4 != "" {print $4}' | sed -E 's#/.*#/…#' | sort | uniq -c | sed 's/^ *//'
```

```text
test-results/.last-run.json
test-results/buy-buys-a-lamp/error-context.md
test-results/buy-buys-a-lamp/trace.zip
1 0-trace.network
1 0-trace.stacks
1 0-trace.trace
1 1-trace.network
1 1-trace.stacks
1 1-trace.trace
1 attachments/…
1 resources/…
2 screencast/…
1 src/…
1 test.trace
```

Архів — набір файлів: `*.trace`, `*.network`, `*.stacks` для кожного записаного контексту з порядковим префіксом, загальний `test.trace` раннера, кадри стрічки часу в `screencast/`, код тесту в `src/`, тіла відповідей у `resources/`.

`npx playwright show-trace test-results/…/trace.zip` відкриває його у вікні: стрічка часу зі скриншотами, список дій, знімок DOM для кожної дії (до, під час, після), вкладки *Call*, *Log*, *Errors*, *Console*, *Network*, *Source*, *Attachments*. Той самий trace відкривається в браузері на trace.playwright.dev — файл не залишає комп'ютер, усе відбувається локально.

**4. Інтерактивно:**

- `npx playwright test --ui` — режим UI: список тестів, перезапуск по одному, режим спостереження, той самий перегляд дій, що в trace, і вибір локатора кліком по знімку.
- `npx playwright test tests/buy.spec.ts --debug` — запуск з видимим браузером і Playwright Inspector: тест зупиняється перед першою дією, далі — крок за кроком, з підсвіткою локатора на сторінці.
- `await page.pause()` у коді — зупинка в цьому місці (працює з `--headed` чи `--debug`).

## 2. Повідомлення про помилку

Типові повідомлення і що вони означають:

| Повідомлення | Найчастіша причина |
|---|---|
| `Timeout … exceeded` + `waiting for getBy…` | елемента немає або локатор не той |
| `strict mode violation: … resolved to N elements` | локатор знаходить кілька елементів |
| `element is not visible` / `not enabled` / `not stable` у журналі | елемент є, але дія неможлива; повтори видно в журналі |
| `… intercepts pointer events` | над елементом інший шар (банер, модальне вікно) |
| `expect(locator).toHaveText(expected) failed` + `Expected` / `Received` | текст інший; `Received` показує, який |
| `Target page, context or browser has been closed` | тест не дочекався чогось і завершився, або сторінку закрито раніше |
| `net::ERR_…` у `page.goto` | сервер недоступний, неправильний `baseURL` |

```ts
import { test, expect } from '@playwright/test';

test('strict mode', async ({ page }) => {
  await page.goto('/shop.html');
  await page.getByRole('button', { name: 'Add to cart' }).click({ timeout: 1000 });
});

test('wrong text', async ({ page }) => {
  await page.goto('/shop.html');
  await expect(page.getByTestId('product-lamp').locator('.price')).toHaveText('$20', { timeout: 1000 });
});
```

```text
✘ strict mode
    Error: locator.click: Error: strict mode violation: getByRole('button', { name: 'Add to cart' }) resolved to 2 elements:
    - waiting for getByRole('button', { name: 'Add to cart' })
✘ wrong text
    Error: expect(locator).toHaveText(expected) failed
    Locator:  getByTestId('product-lamp').locator('.price')
    Expected: "$20"
    Received: "$25"
    Timeout:  1000ms
    - waiting for getByTestId('product-lamp').locator('.price')
```

Строгий режим перелічує всі знайдені елементи з готовими локаторами для кожного — найпростіше скопіювати потрібний.

## 3. Trace

### Режими

| `trace` | Коли записується | Коли зберігається |
|---|---|---|
| `'off'` | ніколи | — |
| `'on'` | завжди | завжди |
| `'retain-on-failure'` | завжди | лише для упалих тестів |
| `'on-first-retry'` | лише на першому повторі | для цього повтору |
| `'on-all-retries'` | на кожному повторі | для повторів |
| `'retain-on-first-failure'` | на першому запуску | якщо перший запуск упав |

Типова практика: `trace: 'on-first-retry'` з `retries: 2` на CI — запис коштує часу лише для тестів, що вже впали; локально — `--trace on` для одного запуску. Детальніше — об'єктом: `trace: { mode: 'retain-on-failure', snapshots: true, screenshots: true, sources: true }`.

```ts
import { test, expect } from '@playwright/test';

test('fails first, passes on retry', async ({ page }, testInfo) => {
  await page.goto('/shop.html');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(testInfo.retry ? 'Catalog' : 'Shop', { timeout: 500 });
});
```

```sh
npx playwright test tests/flaky.spec.ts --retries=1 --trace on-first-retry > run.log
grep -E "flaky|passed|failed" run.log | sed 's/^ *//'
find test-results -name "*.zip" | sed 's#.*test-results/#test-results/#'
```

```text
✘  1 tests/flaky.spec.ts:3:1 › fails first, passes on retry
✓  2 tests/flaky.spec.ts:3:1 › fails first, passes on retry (retry #1)
1) tests/flaky.spec.ts:3:1 › fails first, passes on retry ────────────────────────────────────────
Error: expect(locator).toHaveText(expected) failed
at tests/flaky.spec.ts:5:57
Error Context: test-results/flaky-fails-first-passes-on-retry/error-context.md
1 flaky
tests/flaky.spec.ts:3:1 › fails first, passes on retry ─────────────────────────────────────────
test-results/flaky-fails-first-passes-on-retry-retry1/trace.zip
```

Trace лише в папці з суфіксом `-retry1`: перша спроба не записувалась.

### Trace вручну

Для скриптів поза раннером або для запису лише частини тесту — `context.tracing`:

```ts
import { test, expect } from '@playwright/test';
import fs from 'node:fs';

test('records a chunk', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL });
  await context.tracing.start({ screenshots: true, snapshots: true, title: 'checkout' });
  const page = await context.newPage();
  await page.goto('/shop.html');
  await context.tracing.group('add products');
  await page.getByTestId('product-lamp').getByRole('button').click();
  await page.getByTestId('product-chair').getByRole('button').click();
  await context.tracing.groupEnd();
  await context.tracing.stop({ path: 'trace-checkout.zip' });
  await context.close();
  console.log(fs.statSync('trace-checkout.zip').size > 1000);
});
```

```text
▶ true
✓ records a chunk
```

`tracing.startChunk()` / `stopChunk({ path })` пишуть кілька файлів з одного сеансу запису; `group` / `groupEnd` групують дії у перегляді так само, як `test.step` у раннері.

### Що дивитися в trace

1. **Errors** і червона дія в списку — де саме впало.
2. Знімок **Before** цієї дії — що було на сторінці, коли тест її починав.
3. **Log** дії — що Playwright перевіряв і скільки разів повторював.
4. **Network** — чи прийшли потрібні відповіді, з якими статусами, чи не було 500.
5. **Console** — помилки JavaScript сторінки.
6. Попередні дії — чи не «з'їхав» сценарій раніше (клік не туди, пропущене очікування).

Знімок DOM у trace — справжній DOM, а не картинка: його можна оглядати інструментами розробника і вибирати локатор кнопкою *Pick locator*.

## 4. Скриншоти і відео

| Опція `use` | Значення |
|---|---|
| `screenshot` | `'off'`, `'on'`, `'only-on-failure'`, або `{ mode, fullPage, omitBackground }` |
| `video` | `'off'`, `'on'`, `'retain-on-failure'`, `'on-first-retry'`, або `{ mode, size }` |

```sh
npx playwright test tests/buy.spec.ts --reporter=line > /dev/null
cat > media.config.ts <<'EOF'
import base from './playwright.config';
import { defineConfig } from '@playwright/test';

export default defineConfig(base, { use: { screenshot: 'only-on-failure', video: 'retain-on-failure' } });
EOF
npx playwright test tests/buy.spec.ts --config=media.config.ts > /dev/null
find test-results -type f | sed -E 's#.*test-results/#test-results/#; s#/[0-9a-f]{32}\.webm#/<hash>.webm#' | sort
```

```text
test-results/.last-run.json
test-results/buy-buys-a-lamp/error-context.md
test-results/buy-buys-a-lamp/test-failed-1.png
test-results/buy-buys-a-lamp/video.webm
```

Скриншот робиться в момент падіння, відео — увесь тест. Відео дороге за часом і місцем; trace майже завжди корисніший, бо містить і картинки, і DOM, і мережу.

## 5. Консоль, помилки сторінки, мережа

Сторінка з навмисними проблемами:

```html
<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Buggy</title></head>
<body>
  <h1>Buggy page</h1>
  <button id="load">Load stats</button>
  <p data-testid="stats"></p>
  <script>
    console.log('page ready');
    console.warn('deprecated API used');
    document.querySelector('#load').addEventListener('click', async () => {
      const response = await fetch('/api/stats.json');
      const data = await response.json();
      document.querySelector('[data-testid=stats]').textContent = data.visits.toLocaleString();
    });
  </script>
</body>
</html>
```

```ts
import { test, expect } from '@playwright/test';

test('collects page problems', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', message => problems.push(`console.${message.type()}: ${message.text()}`));
  page.on('pageerror', error => problems.push(`pageerror: ${error.message}`));
  page.on('response', response => { if (response.status() >= 400) problems.push(`http ${response.status()}: ${new URL(response.url()).pathname}`); });
  page.on('requestfailed', request => problems.push(`failed: ${request.url()}`));

  await page.goto('/buggy.html');
  await page.getByRole('button', { name: 'Load stats' }).click();
  await expect.poll(() => problems.length).toBeGreaterThan(2);
  console.log(problems);
});
```

```text
▶ [
▶   'console.log: page ready',
▶   'console.warning: deprecated API used',
▶   'http 404: /api/stats.json',
▶   'console.error: Failed to load resource: the server responded with a status of 404 (Not Found)',
▶   `pageerror: Unexpected token 'o', "not found" is not valid JSON`
▶ ]
✓ collects page problems
```

Сторінка відповіла 404, а потім упала на `response.json()` — і тест бачить обидві причини, хоча на екрані лише порожній абзац.

Корисний прийом — фікстура з автозапуском, що валить будь-який тест, якщо на сторінці була непіймана помилка:

```ts
import { test as base, expect } from '@playwright/test';

const test = base.extend<{ failOnPageErrors: void }>({
  failOnPageErrors: [async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await use();
    expect(errors, 'uncaught errors on the page').toEqual([]);
  }, { auto: true }],
});

test('clean page', async ({ page }) => {
  await page.goto('/shop.html');
});

test('buggy page', async ({ page }) => {
  await page.goto('/buggy.html');
  await page.getByRole('button', { name: 'Load stats' }).click();
  await page.waitForTimeout(300);
});
```

```text
✓ clean page
✘ buggy page
    Error: uncaught errors on the page
```

Історію повідомлень можна взяти й без підписки, вже після подій: `page.consoleMessages()`, `page.pageErrors()`, `page.requests()`.

```ts
import { test, expect } from '@playwright/test';

test('history of the page', async ({ page }) => {
  await page.goto('/buggy.html');
  await page.getByRole('button', { name: 'Load stats' }).click();
  await page.waitForTimeout(300);
  console.log((await page.consoleMessages()).map(m => `${m.type()}: ${m.text()}`));
  console.log((await page.pageErrors()).map(e => e.message));
});
```

```text
▶ [
▶   'log: page ready',
▶   'warning: deprecated API used',
▶   'error: Failed to load resource: the server responded with a status of 404 (Not Found)'
▶ ]
▶ [ `Unexpected token 'o', "not found" is not valid JSON` ]
✓ history of the page
```

## 6. Налагодження локаторів

```ts
import { test, expect } from '@playwright/test';

test('inspect a locator', async ({ page }) => {
  await page.goto('/shop.html');
  const buttons = page.getByRole('button', { name: 'Add to cart' });
  console.log(String(buttons));
  console.log(await buttons.count());
  console.log(await buttons.evaluateAll(list => list.map(b => b.closest('li')!.dataset.testid)));
  console.log(await page.getByTestId('product-lamp').ariaSnapshot());
  console.log(await page.getByText('Desk').allInnerTexts());
});
```

```text
▶ getByRole('button', { name: 'Add to cart' })
▶ 2
▶ [ 'product-lamp', 'product-chair' ]
▶ - listitem:
▶   - heading "Desk lamp" [level=2]
▶   - text: $25
▶   - button "Add to cart"
▶ [ 'Desk lamp', 'Desk chair' ]
✓ inspect a locator
```

| Прийом | Для чого |
|---|---|
| `String(locator)` | як Playwright бачить локатор |
| `await locator.count()` | скільки елементів зараз |
| `await locator.ariaSnapshot()` | що «бачить» дерево доступності — звідси видно ролі й назви |
| `await locator.evaluateAll(...)` | довільна перевірка знайдених елементів |
| `await locator.highlight()` | підсвітити на сторінці (з `--headed`) |
| `npx playwright codegen URL` | вибрати локатор кліком; генерує код |
| *Pick locator* у trace, UI і Inspector | локатор для елемента на знімку |

## 7. Журнали самого Playwright

Змінна `DEBUG=pw:api` друкує кожен виклик API з усіма кроками очікування:

```sh
DEBUG=pw:api npx playwright test tests/buy.spec.ts > run.log 2>&1
grep -E "pw:api" run.log | sed -E 's/^ *//; s/ \+[0-9]+m?s$//; s/^[0-9TZ:.-]+ //' | grep -E "=>|<=|waiting|resolved" | head -8
```

```text
pw:api => browserType.launch started
pw:api <= browserType.launch succeeded
pw:api => browser.newContext started
pw:api <= browser.newContext succeeded
pw:api => browserContext.newPage started
pw:api <= browserContext.newPage succeeded
pw:api => page.goto started
pw:api navigating to "http://localhost:3000/shop.html", waiting until "load"
```

| Змінна | |
|---|---|
| `DEBUG=pw:api` | виклики API і кроки очікування |
| `DEBUG=pw:browser` | журнал запуску браузера |
| `DEBUG=pw:protocol` | повний обмін з браузером (дуже багато) |
| `PWDEBUG=1` | те саме, що `--debug`: Inspector, без тайм-аутів |
| `PWDEBUG=console` | у консолі DevTools з'являється об'єкт `playwright` з `playwright.$(selector)`, `playwright.inspect(...)` |

## 8. Інші корисні прапорці

| Прапорець | |
|---|---|
| `--headed` | видимий браузер |
| `use: { launchOptions: { slowMo: 500 } }` | уповільнити кожну дію (прапорця CLI для цього немає) |
| `--last-failed` | перезапустити лише ті, що впали в минулому запуску |
| `--repeat-each=20` | повторити тест 20 разів — для пошуку нестабільності |
| `--timeout=0` | вимкнути тайм-аут тесту, поки стоїте на `page.pause()` |
| `-x` (`--max-failures=1`) | зупинитися на першому падінні |
| `--reporter=line` | компактний вивід з повними помилками |
| `--update-snapshots` | оновити знімки (див. [[14 Візуальні перевірки і ARIA-знімки|Візуальні перевірки і ARIA-знімки]]) |

```sh
npx playwright test tests/messages.spec.ts > /dev/null
npx playwright test --last-failed --list | grep -E "›"
```

```text
  messages.spec.ts:3:1 › strict mode
  messages.spec.ts:8:1 › wrong text
```

## 9. Порядок дій при падінні

1. Прочитати повідомлення повністю: дія, локатор, `Expected` / `Received`, журнал виклику.
2. Відкрити `error-context.md` — стан сторінки в момент падіння.
3. Відкрити trace: знімок перед дією, мережа, консоль, попередні кроки.
4. Якщо падіння нестабільне — `--repeat-each` і порівняння trace успішного й невдалого запуску.
5. Якщо потрібно втрутитися — `--ui` або `--debug` з `page.pause()`.
6. Вирішити, де помилка: у застосунку (баг — тест виконав роботу), у тесті (неправильний локатор, відсутнє очікування) чи в середовищі (сервер, дані, мережа).

## 10. Типові помилки в розумінні

| Хибне уявлення | Як насправді |
|---|---|
| Щоб зрозуміти падіння на CI, треба відтворити його локально | Trace з CI відкривається будь-де і містить DOM, мережу, консоль |
| Trace — це відео | Trace — дії, знімки DOM до/після, мережа, консоль, код; відео — окрема опція |
| `trace: 'on'` на CI — добре | Сповільнює всі тести; `on-first-retry` чи `retain-on-failure` |
| trace.playwright.dev відправляє файл на сервер | Обробляє його локально в браузері |
| `page.pause()` спрацює в будь-якому запуску | У безголовому запуску без `--debug`/`--headed` пауза не має сенсу; зніміть тайм-аут |
| Помилки консолі сторінки валять тест | Ні; їх треба зібрати подіями й перевірити |
| `Timeout exceeded` — проблема продуктивності | Здебільшого — елемента немає чи локатор не той |
| Строгий режим заважає | Він знаходить неоднозначні локатори і підказує точніші |
| Скриншот при падінні замінює trace | Показує лише кінцевий стан, без історії й мережі |

## 11. Шпаргалка

| Що | Як |
|---|---|
| Режим UI | `npx playwright test --ui` |
| Inspector | `npx playwright test file.spec.ts --debug`, `PWDEBUG=1` |
| Пауза | `await page.pause()` |
| Trace одного запуску | `--trace on` |
| Trace на CI | `use: { trace: 'on-first-retry' }` з `retries` |
| Відкрити trace | `npx playwright show-trace path/trace.zip`, trace.playwright.dev |
| Trace вручну | `context.tracing.start({ screenshots, snapshots })` / `stop({ path })` |
| Скриншот і відео | `use: { screenshot: 'only-on-failure', video: 'retain-on-failure' }` |
| Стан сторінки при падінні | `test-results/…/error-context.md` |
| Консоль і помилки | `page.on('console' \| 'pageerror' \| 'requestfailed' \| 'response')`, `page.consoleMessages()` |
| Локатор | `String(locator)`, `count()`, `ariaSnapshot()`, `codegen` |
| Журнал API | `DEBUG=pw:api` |
| Лише упалі | `--last-failed` |
| Пошук нестабільності | `--repeat-each=20` |

## Задачі для закріплення

Сторінки — `shop.html` і `buggy.html`. Відповідь — що виведе тест або команда.

### Рівень 1. Основи

**1.** Що виведе команда?

```ts
import { test, expect } from '@playwright/test';

test('missing heading', async ({ page }) => {
  await page.goto('/shop.html');
  await expect(page.getByRole('heading', { name: 'Shop' })).toBeVisible({ timeout: 1000 });
});
```

```sh
npx playwright test tests/t1.spec.ts --reporter=line > run.log
sed -n '/Error:/,/Call log/p' run.log | sed 's/^ *//' | grep -v "^$"
```

**2.** Що містить `error-context.md` і навіщо він потрібен?

**3.** Що виведе команда?

```ts
import { test, expect } from '@playwright/test';

test('passes', async ({ page }) => {
  await page.goto('/shop.html');
});
```

```sh
npx playwright test tests/t3.spec.ts --trace retain-on-failure > /dev/null
find test-results -type f | wc -l | tr -d ' '
```

**4.** Назвіть три режими `trace` і коли кожен доречний.

**5.** Що виведе команда?

```ts
import { test, expect } from '@playwright/test';

test('passes', async ({ page }) => {
  await page.goto('/shop.html');
});
```

```sh
npx playwright test tests/t5.spec.ts --trace on > /dev/null
find test-results -type f | sed 's#.*test-results/#test-results/#'
```

**6.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('console types', async ({ page }) => {
  const seen: string[] = [];
  page.on('console', m => seen.push(m.type()));
  await page.goto('/buggy.html');
  console.log(seen);
});
```

**7.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('locator to string', async ({ page }) => {
  console.log(String(page.getByTestId('product-lamp').getByRole('button', { name: 'Add to cart' })));
  console.log(String(page.locator('.card').filter({ hasText: 'Desk' }).first()));
});
```

**8.** Чим `npx playwright test --ui` відрізняється від `--debug`?

**9.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('count', async ({ page }) => {
  await page.goto('/shop.html');
  console.log(await page.getByRole('button').count(), await page.getByRole('button', { name: 'Add to cart' }).count(), await page.getByRole('button', { name: 'Buy now' }).count());
});
```

**10.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('page error', async ({ page }) => {
  page.on('pageerror', e => console.log('pageerror:', e.name, e.message));
  await page.setContent('<button onclick="missing()">Go</button>');
  await page.getByRole('button').click();
  await page.waitForTimeout(100);
  console.log('test still passes');
});
```

### Рівень 2. Читання помилок

**11.** Що виведе команда?

```ts
import { test, expect } from '@playwright/test';

test('strict', async ({ page }) => {
  await page.goto('/shop.html');
  await page.locator('.price').textContent({ timeout: 1000 });
});
```

```sh
npx playwright test tests/t11.spec.ts --reporter=line > run.log
grep -E "strict mode|aka" run.log | sed 's/^ *//'
```

**12.** Що виведе команда?

```ts
import { test, expect } from '@playwright/test';

test('disabled button', async ({ page }) => {
  await page.goto('/shop.html');
  await page.getByRole('button', { name: 'Out of stock' }).click({ timeout: 1000 });
});
```

```sh
npx playwright test tests/t12.spec.ts --reporter=line > run.log
grep -E "Error:|not enabled|retrying" run.log | sed 's/^ *//' | sort -u | head -4
```

**13.** Що виведе команда?

```ts
import { test, expect } from '@playwright/test';

test('wrong count', async ({ page }) => {
  await page.goto('/shop.html');
  await expect(page.locator('.card')).toHaveCount(4, { timeout: 500 });
});
```

```sh
npx playwright test tests/t13.spec.ts --reporter=line > run.log
grep -E "Expected|Received|Error:" run.log | sed 's/^ *//' | head -3
```

**14.** Що виведе команда?

```ts
import { test, expect } from '@playwright/test';

test('wrong url', async ({ page }) => {
  await page.goto('http://localhost:1/shop.html');
});
```

```sh
npx playwright test tests/t14.spec.ts --reporter=line > run.log
grep -E "Error:" run.log | sed 's/^ *//' | head -1
```

**15.** Що виведе команда?

```ts
import { test, expect } from '@playwright/test';

test('array text', async ({ page }) => {
  await page.goto('/shop.html');
  await expect(page.locator('.card h2')).toHaveText(['Desk lamp', 'Desk chair', 'Shade'], { timeout: 500 });
});
```

```sh
npx playwright test tests/t15.spec.ts --reporter=line > run.log
sed -n '/Expected/,/Timeout/p' run.log | sed 's/^    //' | head -12
```

**16.** Що виведе команда?

```ts
import { test, expect } from '@playwright/test';

test('custom message', async ({ page }) => {
  await page.goto('/shop.html');
  await expect(page.getByTestId('cart-total'), 'cart must be empty on start').toHaveText('$1', { timeout: 500 });
});
```

```sh
npx playwright test tests/t16.spec.ts --reporter=line > run.log
grep -E "Error:" run.log | sed 's/^ *//' | head -1
```

**17.** Що виведе команда?

```ts
import { test, expect } from '@playwright/test';

test('step in error', async ({ page }) => {
  await test.step('open the shop', async () => {
    await page.goto('/shop.html');
  });
  await test.step('add a missing product', async () => {
    await page.getByTestId('product-sofa').getByRole('button').click({ timeout: 500 });
  });
});
```

```sh
npx playwright test tests/t17.spec.ts > run.log
grep -E "✘|›" run.log | sed -E 's/ \([0-9.]+m?s\)//; s/^ +//' | head -2
sed -n '/^# /p' test-results/*/error-context.md
```

**18.** Що виведе команда?

```ts
import { test, expect } from '@playwright/test';

test('missing await', async ({ page }) => {
  await page.goto('/shop.html');
  expect(page.getByTestId('cart-total')).toHaveText('$999');
});
```

```sh
npx playwright test tests/t18.spec.ts --reporter=line > run.log; echo "exit: $?"
grep -E "Error|passed|failed" run.log | sed 's/^ *//' | head -3
```

**19.** Що виведе команда?

```ts
import { test, expect } from '@playwright/test';

test('poll message', async ({ page }) => {
  await page.goto('/shop.html');
  await expect.poll(() => page.locator('.cart-items li').count(), { message: 'cart items', timeout: 500 }).toBe(1);
});
```

```sh
npx playwright test tests/t19.spec.ts --reporter=line > run.log
grep -E "Error:|Expected|Received" run.log | sed 's/^ *//' | head -3
```

**20.** Що виведе команда?

```ts
import { test, expect } from '@playwright/test';

test('test timeout', async ({ page }) => {
  test.setTimeout(1500);
  await page.goto('/shop.html');
  await page.getByRole('button', { name: 'Buy now' }).click();
});
```

```sh
npx playwright test tests/t20.spec.ts --reporter=line > run.log
grep -E "Test timeout|Error:" run.log | sed 's/^ *//' | head -2
```

### Рівень 3. Trace, скриншоти, відео

**21.** Що виведе команда?

```ts
import { test, expect } from '@playwright/test';

test('a', async ({ page }) => { await page.goto('/shop.html'); });
test('b', async ({ page }) => { await page.goto('/shop.html'); expect(1).toBe(2); });
```

```sh
npx playwright test tests/t21.spec.ts --trace retain-on-failure > /dev/null
find test-results -name trace.zip | sed -E 's#.*test-results/##; s#-[0-9a-f]{5}-#-#' | sort
```

**22.** Що виведе команда?

```ts
import { test, expect } from '@playwright/test';

test('a', async ({ page }) => {
  await page.goto('/shop.html');
  await page.getByTestId('product-lamp').getByRole('button').click();
});
```

```sh
npx playwright test tests/t22.spec.ts --trace on > /dev/null
unzip -l test-results/*/trace.zip | awk 'NR>3 && $4 != "" {print $4}' | grep / | sed -E 's#^([^/]+)/.*\.([a-z]+)$#\1/*.\2#; s#^([^/]+)/[^.]*$#\1/*#' | sort | uniq -c | sed 's/^ *//'
```

**23.** Що виведе команда?

```ts
import { test, expect } from '@playwright/test';

test.use({ screenshot: 'on' });

test('screenshot on', async ({ page }) => {
  await page.goto('/shop.html');
});
```

```sh
npx playwright test tests/t23.spec.ts > /dev/null
find test-results -type f | sed 's#.*/##'
```

**24.** Що виведе команда?

```ts
import { test, expect } from '@playwright/test';

test.use({ video: { mode: 'on', size: { width: 320, height: 240 } } });

test('video', async ({ page }) => {
  await page.goto('/shop.html');
  await page.getByTestId('product-lamp').getByRole('button').click();
});
```

```sh
npx playwright test tests/t24.spec.ts > /dev/null
find test-results -name "*.webm" | wc -l | tr -d ' '
```

**25.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('attachments', async ({ page }, testInfo) => {
  await page.goto('/shop.html');
  await testInfo.attach('cart', { body: JSON.stringify({ total: 0 }), contentType: 'application/json' });
  await testInfo.attach('page', { body: await page.screenshot(), contentType: 'image/png' });
  console.log(testInfo.attachments.map(a => `${a.name}: ${a.contentType}`));
});
```

**26.** Що виведе команда?

```ts
import { test, expect } from '@playwright/test';

test('manual trace file', async ({ browser }) => {
  const context = await browser.newContext();
  await context.tracing.start({ snapshots: true });
  const page = await context.newPage();
  await page.setContent('<button>Ok</button>');
  await page.getByRole('button').click();
  await context.tracing.stop({ path: 'manual.zip' });
  await context.close();
});
```

```sh
npx playwright test tests/t26.spec.ts > /dev/null
ls manual.zip && unzip -l manual.zip | awk 'NR>3 {print $4}' | grep -E "^trace\." | sort
```

**27.** Що виведе команда?

```ts
import { test, expect } from '@playwright/test';

test('chunks', async ({ browser }) => {
  const context = await browser.newContext();
  await context.tracing.start({ snapshots: true });
  const page = await context.newPage();
  for (const name of ['first', 'second']) {
    await context.tracing.startChunk({ title: name });
    await page.setContent(`<p>${name}</p>`);
    await context.tracing.stopChunk({ path: `chunk-${name}.zip` });
  }
  await context.tracing.stop();
  await context.close();
});
```

```sh
npx playwright test tests/t27.spec.ts > /dev/null
ls chunk-*.zip
```

**28.** Що виведе команда?

```sh
npx playwright show-trace --help | grep -E "^Usage|--port|--host" | sed 's/^ *//'
```

**29.** Що виведе команда?

```ts
import { test, expect } from '@playwright/test';

test('error context with a page', async ({ page }) => {
  await page.goto('/shop.html');
  await page.getByTestId('product-lamp').getByRole('button').click();
  await expect(page.getByTestId('cart-total')).toHaveText('$30', { timeout: 500 });
});
```

```sh
npx playwright test tests/t29.spec.ts > /dev/null
grep -E "cart-total|Total|listitem: Desk lamp" test-results/*/error-context.md | sed 's/^ *//'
```

**30.** Що виведе команда?

```ts
import { test, expect } from '@playwright/test';

test('no page, no snapshot', async ({ request }) => {
  const response = await request.get('/missing.html');
  expect(response.status()).toBe(200);
});
```

```sh
npx playwright test tests/t30.spec.ts > /dev/null
find test-results -type f | sed 's#.*/##'
grep '^# ' test-results/*/error-context.md
```

### Рівень 4. Консоль, мережа, локатори

**31.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('console args', async ({ page }) => {
  const message = page.waitForEvent('console');
  await page.setContent('<script>console.log("total", 42, { a: 1 })</script>');
  const m = await message;
  console.log(m.text(), '|', await Promise.all(m.args().map(a => a.jsonValue())));
  console.log(m.location().lineNumber >= 0);
});
```

**32.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('failed responses', async ({ page }) => {
  const failed: string[] = [];
  page.on('response', r => { if (!r.ok()) failed.push(`${r.status()} ${new URL(r.url()).pathname}`); });
  await page.goto('/buggy.html');
  await page.getByRole('button', { name: 'Load stats' }).click();
  await expect.poll(() => failed).toHaveLength(1);
  console.log(failed);
});
```

**33.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('request failed', async ({ page }) => {
  page.on('requestfailed', r => console.log('failed:', new URL(r.url()).pathname, r.failure()?.errorText));
  await page.route('**/api/stats.json', route => route.abort('connectionrefused'));
  await page.goto('/buggy.html');
  await page.getByRole('button', { name: 'Load stats' }).click();
  await page.waitForTimeout(200);
});
```

**34.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('fix by stubbing', async ({ page }) => {
  await page.route('**/api/stats.json', route => route.fulfill({ json: { visits: 1234567 } }));
  await page.goto('/buggy.html');
  await page.getByRole('button', { name: 'Load stats' }).click();
  await expect(page.getByTestId('stats')).not.toBeEmpty();
  console.log(await page.getByTestId('stats').textContent(), (await page.pageErrors()).length);
});
```

**35.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('aria snapshot to find the right locator', async ({ page }) => {
  await page.goto('/shop.html');
  console.log(await page.getByRole('main').locator('form').ariaSnapshot());
});
```

**36.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('evaluateAll for debugging', async ({ page }) => {
  await page.goto('/shop.html');
  console.log(await page.locator('button').evaluateAll(list => list.map(b => `${b.textContent!.trim() || b.getAttribute('aria-label')}${(b as HTMLButtonElement).disabled ? ' (disabled)' : ''}`)));
});
```

**37.** Що виведе тест?

```ts
import { test, expect } from '@playwright/test';

test('auto fixture reports page errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/buggy.html');
  await page.getByRole('button', { name: 'Load stats' }).click();
  await expect.poll(() => errors.length).toBe(1);
  expect.soft(errors, 'page errors').toEqual([]);
  console.log('soft errors:', test.info().errors.length);
});
```

**38.** Що виведе команда?

```ts
import { test, expect } from '@playwright/test';

test('passes', async ({ page }) => {
  await page.goto('/shop.html');
});
```

```sh
DEBUG=pw:api npx playwright test tests/t38.spec.ts > run.log 2>&1
grep -cE "pw:api" run.log | awk '{print ($1 > 3)}'
grep -E "pw:api.*=> page.goto" run.log | sed -E 's/.*(=> page.goto).*/\1/' | head -1
```

**39.** Що виведе команда?

```ts
import { test, expect } from '@playwright/test';

test('one', async () => {});
test('two', async () => { expect(1).toBe(2); });
test('three', async () => { expect(2).toBe(3); });
```

```sh
npx playwright test tests/t39.spec.ts > /dev/null
npx playwright test --last-failed > run.log
grep -E "✓|✘" run.log | sed -E 's/ \([0-9.]+m?s\)//; s/^ +//'
```

**40.** Що виведе команда?

```ts
import { test, expect } from '@playwright/test';

test('flaky by randomness', async () => {
  expect(Math.random()).toBeLessThan(0.98);
});
```

```sh
npx playwright test tests/t40.spec.ts --repeat-each=50 --reporter=dot > run.log
grep -E "^  [0-9]+ (passed|failed)" run.log | sed 's/^ *//' | awk '{s+=$1} END {print s}'
```

### Рівень 5. Практика

**41.** Налаштуйте конфігурацію для CI: два повтори, trace на першому повторі, скриншот лише при падінні, відео при падінні.

**42.** Напишіть фікстуру з автозапуском, що прикріплює до звіту журнал консолі сторінки, якщо тест упав.

**43.** Напишіть фікстуру, що валить тест на будь-якій відповіді сервера зі статусом ≥ 500.

**44.** Тест падає лише на CI з `Timeout 5000ms exceeded` на кліку. Опишіть порядок діагностики.

**45.** Як знайти правильний локатор для кнопки, якщо `getByRole('button', { name: 'Close' })` нічого не знаходить?

**46.** Як знайти нестабільний тест і зібрати trace саме невдалого запуску?

**47.** Запишіть trace лише для частини тесту — оформлення замовлення — і збережіть його окремим файлом.

**48.** Чому `trace: 'on'` для всіх тестів на CI — погана ідея, і коли він виправданий?

**49.** Як зупинити тест у потрібному місці й поекспериментувати з локаторами в живому браузері?

**50.** Падіння сталося в кроці *Pay*, але причина — на два кроки раніше. Як це помітити в trace?

### Відповіді

**1.**

```text
Error: expect(locator).toBeVisible() failed
Locator: getByRole('heading', { name: 'Shop' })
Expected: visible
Timeout: 1000ms
Error: element(s) not found
Call log:
```

**2.** Розділи: інструкція для мовної моделі, назва й розташування тесту, текст помилки, ARIA-знімок сторінки в момент падіння (якщо тест мав сторінку) і фрагмент коду з місцем помилки. Він дозволяє побачити, що насправді було на сторінці — які ролі, назви, тексти, — не відкриваючи trace і не запускаючи браузер; його ж зручно передати мовній моделі для аналізу.

**3.**

```text
1
```

З `retain-on-failure` trace успішного тесту видаляється.

**4.** `'on'` — локально, коли треба розібрати один запуск. `'retain-on-failure'` — коли тестів небагато чи повторів немає: записується все, зберігаються лише падіння. `'on-first-retry'` — на CI з повторами: перший запуск без накладних витрат, запис лише при повторі вже упалого тесту.

**5.**

```text
test-results/.last-run.json
test-results/t5-passes/trace.zip
```

**6.**

```text
▶ [ 'log', 'warning' ]
✓ console types
```

**7.**

```text
▶ getByTestId('product-lamp').getByRole('button', { name: 'Add to cart' })
▶ locator('.card').filter({ hasText: 'Desk' }).first()
✓ locator to string
```

**8.** `--ui` — інтерактивне вікно для роботи з усім набором: список тестів, запуск і перезапуск, режим спостереження, перегляд дій і знімків як у trace, вибір локатора. `--debug` — запуск з видимим браузером і Playwright Inspector: тест стоїть перед кожною дією, можна йти крок за кроком і бачити підсвічений елемент; тайм-аути вимкнено.

**9.**

```text
▶ 6 2 0
✓ count
```

Кнопка банера *Close banner*, три кнопки карток, *Search* і *Checkout*.

**10.**

```text
▶ pageerror: ReferenceError missing is not defined
▶ test still passes
✓ page error
```

**11.**

```text
Error: locator.textContent: Error: strict mode violation: locator('.price') resolved to 3 elements:
1) <span class="price">$25</span> aka getByTestId('product-lamp').getByText('$')
2) <span class="price">$120</span> aka getByTestId('product-chair').getByText('$')
3) <span class="price">$8</span> aka getByTestId('product-shade').getByText('$')
```

**12.**

```text
- element is not enabled
- retrying click action
TimeoutError: locator.click: Timeout 1000ms exceeded.
```

**13.**

```text
Error: expect(locator).toHaveCount(expected) failed
Expected: 4
Received: 3
```

**14.**

```text
Error: page.goto: net::ERR_UNSAFE_PORT at http://localhost:1/shop.html
```

Chromium блокує запити на «небезпечні» порти (1, 21, 25 тощо) ще до спроби з'єднання.

**15.**

```text
- Expected  - 1
+ Received  + 1

  Array [
    "Desk lamp",
    "Desk chair",
-   "Shade",
+   "Lamp shade",
  ]

Call log:
  - Expect "toHaveText" locator('.card h2') with timeout 500ms
```

**16.**

```text
Error: cart must be empty on start
```

**17.**

```text
✘  1 tests/t17.spec.ts:3:1 › step in error
1) tests/t17.spec.ts:3:1 › step in error › add a missing product ─────────────────────────────────
# Instructions
# Test info
# Error details
# Page snapshot
# Test source
```

Назва кроку потрапляє у звіт, тож видно, на якому етапі сценарію сталося падіння.

**18.**

```text
exit: 1
Error: expect(locator).toHaveText(expected) failed
Error: Test ended.
Error Context: test-results/t18-missing-await/error-context.md
```

**19.**

```text
Error: cart items
Expected: 1
Received: 0
```

**20.**

```text
Test timeout of 1500ms exceeded.
Error: locator.click: Test timeout of 1500ms exceeded.
```

**21.**

```text
t21-b/trace.zip
```

**22.**

```text
1 resources/*.html
3 screencast/*.jpeg
1 src/*.ts
```

Кадри стрічки часу — у `screencast/`, вихідний код тесту — у `src/`, тіла відповідей і файли сторінки — у `resources/`; знімки DOM записані в самих файлах `*.trace`.

**23.**

```text
.last-run.json
test-finished-1.png
```

**24.**

```text
1
```

**25.**

```text
▶ [ 'cart: application/json', 'page: image/png' ]
✓ attachments
```

**26.**

```text
manual.zip
trace.network
trace.stacks
trace.trace
```

**27.**

```text
chunk-first.zip
chunk-second.zip
```

**28.**

```text
Usage: npx playwright show-trace [options] [trace]
-h, --host <host>            Host to serve trace on; specifying this option
-p, --port <port>            Port to serve trace on, 0 for any free port;
```

**29.**

```text
Locator:  getByTestId('cart-total')
- Expect "toHaveText" getByTestId('cart-total') with timeout 500ms
- waiting for getByTestId('cart-total')
6 × locator resolved to <span data-testid="cart-total">$25</span>
> 6 |   await expect(page.getByTestId('cart-total')).toHaveText('$30', { timeout: 500 });
```

Знімок показує, що в кошику вже `$25`: тест чекав не те значення.

**30.**

```text
.last-run.json
error-context.md
# Instructions
# Test info
# Error details
# Test source
```

Тест не використовував сторінку, тож у файлі немає розділу зі знімком сторінки.

**31.**

```text
▶ total 42 {a: 1} | [ 'total', 42, { a: 1 } ]
▶ true
✓ console args
```

**32.**

```text
▶ [ '404 /api/stats.json' ]
✓ failed responses
```

**33.**

```text
▶ failed: /api/stats.json net::ERR_CONNECTION_REFUSED
✓ request failed
```

**34.**

```text
▶ 1,234,567 0
✓ fix by stubbing
```

**35.**

```text
▶ - search:
▶   - text: Search
▶   - searchbox "Search"
▶   - button "Search"
✓ aria snapshot to find the right locator
```

**36.**

```text
▶ [
▶   '×',
▶   'Search',
▶   'Add to cart',
▶   'Add to cart',
▶   'Out of stock (disabled)',
▶   'Checkout'
▶ ]
✓ evaluateAll for debugging
```

**37.**

```text
▶ soft errors: 1
✘ auto fixture reports page errors
    Error: page errors
```

**38.**

```text
1
=> page.goto
```

**39.**

```text
✘  1 tests/t39.spec.ts:4:1 › two
✘  2 tests/t39.spec.ts:5:1 › three
```

**40.**

```text
50
```

Сума — 50, кількість падінь залежить від випадку; кілька падінь із 50 — типовий «рідкісний» нестабільний тест.

**41.**

```ts
import { defineConfig } from '@playwright/test';

export default defineConfig({
  retries: process.env.CI ? 2 : 0,
  use: {
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
});
```

**42.**

```ts
import { test as base, expect } from '@playwright/test';

const test = base.extend<{ consoleLog: void }>({
  consoleLog: [async ({ page }, use, testInfo) => {
    const lines: string[] = [];
    page.on('console', m => lines.push(`[${m.type()}] ${m.text()}`));
    page.on('pageerror', e => lines.push(`[pageerror] ${e.message}`));
    await use();
    if (testInfo.status !== testInfo.expectedStatus) {
      await testInfo.attach('console', { body: lines.join('\n'), contentType: 'text/plain' });
    }
  }, { auto: true }],
});

test('fails with console attached', async ({ page }) => {
  await page.goto('/buggy.html');
  await expect(page.getByRole('heading')).toHaveText('Stats', { timeout: 500 });
});
```

```text
✘ fails with console attached
    Error: expect(locator).toHaveText(expected) failed
    Locator:  getByRole('heading')
    Expected: "Stats"
    Received: "Buggy page"
    Timeout:  500ms
    - waiting for getByRole('heading')
```

```sh
npx playwright test tests/t42.spec.ts --reporter=json > report.json
node -e "const r = JSON.parse(require('fs').readFileSync('report.json', 'utf8')); for (const a of r.suites[0].specs[0].tests[0].results[0].attachments.filter(a => a.name === 'console')) console.log(Buffer.from(a.body, 'base64').toString())"
```

```text
[log] page ready
[warning] deprecated API used
```

**43.**

```ts
import { test as base, expect } from '@playwright/test';

const test = base.extend<{ noServerErrors: void }>({
  noServerErrors: [async ({ page }, use) => {
    const errors: string[] = [];
    page.on('response', r => { if (r.status() >= 500) errors.push(`${r.status()} ${r.request().method()} ${r.url()}`); });
    await use();
    expect(errors, 'server errors during the test').toEqual([]);
  }, { auto: true }],
});

test('stubbed 500 is caught', async ({ page }) => {
  await page.route('**/api/stats.json', route => route.fulfill({ status: 503, body: 'down' }));
  await page.goto('/buggy.html');
  await page.getByRole('button', { name: 'Load stats' }).click();
  await page.waitForTimeout(200);
});
```

```text
✘ stubbed 500 is caught
    Error: server errors during the test
```

**44.** (1) Повідомлення і журнал виклику: елемента не було, був невидимий, вимкнений чи перекритий? (2) `error-context.md`: що було на сторінці. (3) Trace з артефактів CI: знімок перед кліком, мережа (повільні чи упалі запити, інші дані на CI), консоль. (4) Відмінності середовища: розмір вікна, шрифти, мова, дані, швидкість машини — порівняти з локальним trace. (5) Відтворити умови CI локально: той самий Docker-образ, `--workers` як на CI, `--repeat-each`.

**45.** Подивитися, як елемент бачить дерево доступності: `console.log(await page.getByRole('dialog').ariaSnapshot())` — можливо, назва інша (`×` без `aria-label`), роль не `button` (а `div` з `onclick`) чи елемент в iframe. Далі — *Pick locator* у trace, `--ui` чи `codegen`: клік по елементу дає локатор, який Playwright вважає найкращим. Якщо назви немає зовсім — це проблема доступності, яку краще виправити в застосунку.

**46.** `npx playwright test tests/x.spec.ts --repeat-each=30 --retries=0 --trace retain-on-failure` — trace зберігаються лише для невдалих повторів. Альтернатива на CI — `retries: 2` з `trace: 'on-first-retry'`: тест зі статусом *flaky* має trace першого повтору, а `--fail-on-flaky-tests` не дасть такому тесту пройти непоміченим.

**47.**

```ts
import { test, expect } from '@playwright/test';
import fs from 'node:fs';

test('trace only for checkout', async ({ page, context }) => {
  await page.goto('/shop.html');
  await context.tracing.start({ snapshots: true, screenshots: true, title: 'checkout' });
  await page.getByTestId('product-lamp').getByRole('button').click();
  await page.getByRole('button', { name: 'Checkout' }).click();
  await context.tracing.stop({ path: test.info().outputPath('checkout-trace.zip') });
  expect(fs.existsSync(test.info().outputPath('checkout-trace.zip'))).toBe(true);
});
```

```text
✓ trace only for checkout
```

Якщо в конфігурації вже ввімкнено `trace`, раннер сам керує записом цього контексту; ручний запис робиться в окремому контексті або при `trace: 'off'`.

**48.** Запис знімків і скриншотів сповільнює кожну дію, а архіви займають місце й час на завантаження артефактів — для тисяч успішних тестів це марні витрати. Виправданий на короткий час: при розслідуванні нестабільності на CI, для невеликого набору критичних тестів, або коли повторів немає і `retain-on-failure` не підходить.

**49.** Додати `await page.pause()` у потрібне місце і запустити `npx playwright test file.spec.ts --headed --timeout=0` або з `--debug`. Відкриється Playwright Inspector: у полі локатора можна вводити й перевіряти локатори (вони підсвічуються на сторінці), кнопка *Pick locator* дає локатор кліком, далі — крок за кроком. Ще варіант — `--ui` і вибір локатора на знімку.

**50.** Пройти список дій від упалої назад і дивитися знімки *After* попередніх дій: на якому кроці сторінка вперше перестала бути такою, як очікує сценарій (не той товар у кошику, помилка у формі, не та сторінка). Вкладка *Network* покаже запит, що повернув помилку чи неочікувані дані, вкладка *Console* — помилки JavaScript. `test.step` з назвами кроків робить це помітним одразу.
