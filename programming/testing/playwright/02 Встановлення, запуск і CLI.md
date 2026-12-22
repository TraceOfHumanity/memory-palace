# Встановлення, запуск і CLI

Команда `npx playwright test` — не просто «запустити тести». Це конвеєр: знайти конфігурацію, знайти тестові файли, зібрати з них тести, відфільтрувати, розподілити по воркерах, виконати, повторити впалі, звітувати і повернути код виходу. Кожен етап керується опціями командного рядка. Нотатка пояснює, як Playwright встановлюється і як пов'язані пакет і браузери, як раннер знаходить конфігурацію і тести, як вибрати один тест із сотні, як керувати прогоном (воркери, зупинка після падінь, повтори, тайм-аути), які бувають репортери і що вони пишуть, які ще інструменти є в CLI і що означають коди виходу.

Пов'язані нотатки: [[01 E2E-тестування і Playwright|E2E-тестування і Playwright]], [[03 Структура тестів і конфігурація|Структура тестів і конфігурація]], [[Playwright — зміст]].

---

## 1. Кілька способів зрозуміти CLI

### Раннер — воронка

На вході — усі файли проєкту, на виході — кілька тестів, які справді виконаються. Кожен шар воронки щось відсіює: `testDir` і `testMatch` обирають файли, аргументи командного рядка звужують їх, `--grep` відбирає тести за назвою, `--project` — за набором налаштувань, `test.only` — за позначкою в коді. Коли «тест не запускається», треба знайти шар, який його відсіяв.

### Раннер — диспетчер

Зібрані тести треба розподілити по воркерах, стежити за ними, перезапускати впалі, зупинити все після N падінь чи загального тайм-ауту. Опції `--workers`, `--retries`, `--max-failures`, `--timeout`, `--global-timeout` налаштовують саме диспетчера, а не тести.

### Раннер — репортер

Той самий прогін можна побачити рядком на тест (`list`), одним рядком прогресу (`line`), крапками (`dot`), лише падіннями (`failures`), JSON для скриптів, XML для CI, HTML для людини. Репортер нічого не змінює в прогоні, лише описує його.

### Ключовий приклад чотирма способами

Є два файли з тестами:

```ts
import { test, expect } from '@playwright/test';

test('adds an item @smoke', async () => {});

test('removes an item', async () => {});

test.describe('discounts', () => {
  test('applies a coupon', async () => {});
  test('rejects an expired coupon', async () => {});
});
```

```ts
import { test } from '@playwright/test';

test('logs in @smoke', async () => {});

test('logs out', { tag: '@slow' }, async () => {});
```

```ts
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  reporter: 'list',
  workers: 1,
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
```

Завдання: запустити лише `applies a coupon`.

**1. За файлом і рядком.** Аргумент `файл:рядок` вибирає тест, оголошений на цьому рядку:

```sh
npx playwright test tests/cart.spec.ts:8
```

```text
Running 1 test using 1 worker

  ✓  1 [chromium] › tests/cart.spec.ts:8:3 › discounts › applies a coupon

  1 passed
```

**2. За назвою.** `-g` (`--grep`) приймає регулярний вираз і перевіряє його на повній назві тесту — разом із назвами груп `describe`:

```sh
npx playwright test -g "applies a coupon"
```

```text
Running 1 test using 1 worker

  ✓  1 [chromium] › tests/cart.spec.ts:8:3 › discounts › applies a coupon

  1 passed
```

**3. За файлом зі списком.** `--test-list` читає назви з файлу — зручно, коли список тестів формує інший інструмент:

```text
cart.spec.ts › discounts › applies a coupon
```

```sh
npx playwright test --test-list focus.txt
```

```text
Running 1 test using 1 worker

  ✓  1 [chromium] › tests/cart.spec.ts:8:3 › discounts › applies a coupon

  1 passed
```

**4. Позначкою в коді.** `test.only` в коді залишає тільки позначені тести — але цю зміну легко забути закомітити:

```ts
import { test } from '@playwright/test';

test.only('applies a coupon', async () => {});

test('another one', async () => {});
```

```sh
npx playwright test tests/focus.spec.ts
rm tests/focus.spec.ts
```

```text
Running 1 test using 1 worker

  ✓  1 [chromium] › tests/focus.spec.ts:3:6 › applies a coupon

  1 passed
```

Перші три способи нічого не змінюють у коді, тому їх і використовують. `only` годиться для коротких сесій налагодження, а в CI його забороняють опцією `--forbid-only` (розділ 5).

## 2. Встановлення

### Пакет і браузери

```bash
npm i -D @playwright/test
npx playwright install
```

Пакет — це код керування браузерами і раннер. Браузерів у ньому нема: їх завантажує друга команда. Версія пакета жорстко прив'язана до ревізій браузерів: Playwright 1.66.1 очікує Chromium з ревізією 1260, Firefox 1589, WebKit 2413. Що саме і куди буде встановлено, показує `--dry-run`:

```sh
npx playwright install --dry-run chromium | grep -E "playwright|Install location" | sed "s#$HOME#~#"
```

```text
Chrome for Testing 161.0.8219.4 (playwright chromium v1260)
  Install location:    ~/Library/Caches/ms-playwright/chromium-1260
  Download url:        https://cdn.playwright.dev/builds/cft/161.0.8219.4/mac-arm64/chrome-mac-arm64.zip
FFmpeg (playwright ffmpeg v1013)
  Install location:    ~/Library/Caches/ms-playwright/ffmpeg-1013
  Download url:        https://cdn.playwright.dev/dbazure/download/playwright/builds/ffmpeg/1013/ffmpeg-mac-arm64.zip
  Download fallback 1: https://playwright.download.prss.microsoft.com/dbazure/download/playwright/builds/ffmpeg/1013/ffmpeg-mac-arm64.zip
  Download fallback 2: https://cdn.playwright.dev/builds/ffmpeg/1013/ffmpeg-mac-arm64.zip
Chrome Headless Shell 161.0.8219.4 (playwright chromium-headless-shell v1260)
  Install location:    ~/Library/Caches/ms-playwright/chromium_headless_shell-1260
  Download url:        https://cdn.playwright.dev/builds/cft/161.0.8219.4/mac-arm64/chrome-headless-shell-mac-arm64.zip
```

Браузери лежать у спільному кеші (`~/Library/Caches/ms-playwright` на macOS, `~/.cache/ms-playwright` на Linux, `%USERPROFILE%\AppData\Local\ms-playwright` у Windows), по папці на ревізію. Кілька проєктів з однаковою версією Playwright використовують ті самі браузери, з різними — кожен свої. Змінна `PLAYWRIGHT_BROWSERS_PATH` переносить кеш в інше місце, наприклад у папку проєкту для кешування в CI.

Якщо пакет оновили, а браузери ні, тест, якому потрібен браузер, падає з підказкою:

```ts
import { test } from '@playwright/test';

test('needs a browser', async ({ page }) => {
  await page.setContent('<p>hello</p>');
});
```

```sh
PLAYWRIGHT_BROWSERS_PATH=$PWD/empty npx playwright test tests/browser.spec.ts 2>&1 | grep -A9 "Error:" | head -10 | sed "s#$PWD/##"
rm tests/browser.spec.ts
```

```text
    Error: browserType.launch: Executable doesn't exist at empty/chromium_headless_shell-1260/chrome-headless-shell-mac-arm64/chrome-headless-shell
    ╔════════════════════════════════════════════════════════════╗
    ║ Looks like Playwright was just installed or updated.       ║
    ║ Please run the following command to download new browsers: ║
    ║                                                            ║
    ║     npx playwright install                                 ║
    ║                                                            ║
    ║ <3 Playwright Team                                         ║
    ╚════════════════════════════════════════════════════════════╝
```

Тести без фікстур `page`, `context` чи `browser` браузера не запускають і пройшли б навіть без нього.

### Що можна встановити

| Команда | Що робить |
|---|---|
| `npx playwright install` | усі браузери за замовчуванням: Chromium (і headless shell), Firefox, WebKit, FFmpeg для відео |
| `npx playwright install chromium` | лише Chromium |
| `npx playwright install --only-shell` | лише headless shell для Chromium, без повного браузера |
| `npx playwright install chrome` / `msedge` | фірмовий Chrome чи Edge у систему (потрібні права адміністратора) |
| `npx playwright install --with-deps` | ще й системні бібліотеки (Linux, через `apt`, потрібен `sudo`) |
| `npx playwright install-deps` | лише системні бібліотеки |
| `npx playwright install --dry-run` | показати, що і куди буде встановлено |
| `npx playwright uninstall` | видалити браузери цієї версії Playwright |

У CI на Linux зазвичай пишуть `npx playwright install --with-deps chromium` або беруть готовий образ `mcr.microsoft.com/playwright:v1.66.1-noble`, де все вже встановлено. Версія образу має збігатися з версією пакета.

Версію пакета видно так:

```sh
npx playwright --version
```

```text
Version 1.66.1
```

У `package.json` версію фіксують точно (`"@playwright/test": "1.66.1"`) або лок-файлом: оновлення Playwright — це оновлення браузерів, і його краще робити окремим комітом.

## 3. Як раннер знаходить конфігурацію і тести

### Конфігурація

Без опції `-c` раннер шукає в поточній папці `playwright.config.ts`, `.js`, `.mts`, `.mjs`, `.cts` або `.cjs`. Знайдена конфігурація задає корінь проєкту: відносні шляхи в ній рахуються від її папки, а не від поточної. Інший файл задають явно: `npx playwright test -c e2e/playwright.config.ts`. Якщо конфігурації немає зовсім, раннер шукає тести в поточній папці з типовими налаштуваннями.

### Тестові файли

| Опція | За замовчуванням | Що робить |
|---|---|---|
| `testDir` | папка конфігурації | де шукати |
| `testMatch` | `**/*.@(spec\|test).?(c\|m)[jt]s?(x)` | які файли вважати тестовими |
| `testIgnore` | `**/node_modules/**` | які пропустити |

### Аргументи — регулярні вирази

Аргументи після `test` — не шляхи, а **регулярні вирази** без урахування регістру, які перевіряються на **абсолютному** шляху файлу. Тому `login` знайде `tests/login.spec.ts`, а одна літера `s` — усі файли: у кожному абсолютному шляху є `s`, хоча б у `tests/`.

```sh
npx playwright test login --list
npx playwright test s --list | tail -1
```

```text
Listing tests:
  [chromium] › login.spec.ts:3:1 › logs in @smoke
  [chromium] › login.spec.ts:5:1 › logs out
Total: 2 tests in 1 file
Total: 6 tests in 2 files
```

Кілька аргументів об'єднуються через «або»: `npx playwright test cart login`. Точку в імені файлу regex теж вважає будь-яким символом, але на практиці це рідко заважає.

## 4. Фільтри

### Файл і рядок

`файл:рядок` вибирає тести, оголошені на цьому рядку. Рядок із `test.describe` вибирає всю групу:

```sh
npx playwright test tests/cart.spec.ts:7 --list
```

```text
Listing tests:
  [chromium] › cart.spec.ts:8:3 › discounts › applies a coupon
  [chromium] › cart.spec.ts:9:3 › discounts › rejects an expired coupon
Total: 2 tests in 1 file
```

Рядок, на якому нічого не оголошено, нічого не вибирає — навіть якщо він усередині тіла тесту чи групи: раннер порівнює номер рядка з місцем оголошення.

```sh
npx playwright test tests/cart.spec.ts:10 --list
```

```text
Error: No tests found.
Make sure that arguments are regular expressions matching test files.
You may need to escape symbols like "$" or "*" and quote the arguments.
Listing tests:
Total: 0 tests in 0 files
```

Можна додати й колонку: `tests/cart.spec.ts:8:3` — коли на рядку кілька тестів.

### `--grep` і `--grep-invert`

`-g` перевіряє регулярний вираз на повній назві: назва проєкту, файл, групи `describe`, назва тесту і **теги**. Теги — слова з `@` у назві або в опції `tag`:

```sh
npx playwright test -g @smoke --list
npx playwright test -g @slow --list
```

```text
Listing tests:
  [chromium] › cart.spec.ts:3:1 › adds an item @smoke
  [chromium] › login.spec.ts:3:1 › logs in @smoke
Total: 2 tests in 2 files
Listing tests:
  [chromium] › login.spec.ts:5:1 › logs out
Total: 1 test in 1 file
```

`-G` (`--grep-invert`) відкидає збіги. Разом вони дають «усе з тегом, крім»:

```sh
npx playwright test -g "discounts|@smoke" -G expired --list
```

```text
Listing tests:
  [chromium] › cart.spec.ts:3:1 › adds an item @smoke
  [chromium] › cart.spec.ts:8:3 › discounts › applies a coupon
  [chromium] › login.spec.ts:3:1 › logs in @smoke
Total: 3 tests in 2 files
```

Рядок із командного рядка раннер перетворює на `new RegExp(pattern, 'gi')`, тобто **без урахування регістру**: `-g coupon` знайде і `Coupon`. Щоб урахувати регістр, вираз пишуть у слешах — тоді прапорці задаєте ви: `-g "/Coupon/"`. Те саме стосується аргументів-файлів.

### `--project`

Проєкт — набір налаштувань (браузер, пристрій, адреса). `--project` залишає тести вказаних проєктів, підтримує `*`:

```ts
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  reporter: 'list',
  workers: 1,
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    { name: 'mobile-chrome', use: { ...devices['Pixel 7'] } },
  ],
});
```

```sh
npx playwright test -c multi.config.ts login --list
npx playwright test -c multi.config.ts login --project "*chrom*" --list
npx playwright test -c multi.config.ts --project edge --list 2>&1 | head -1
```

```text
Listing tests:
  [chromium] › login.spec.ts:3:1 › logs in @smoke
  [chromium] › login.spec.ts:5:1 › logs out
  [firefox] › login.spec.ts:3:1 › logs in @smoke
  [firefox] › login.spec.ts:5:1 › logs out
  [webkit] › login.spec.ts:3:1 › logs in @smoke
  [webkit] › login.spec.ts:5:1 › logs out
  [mobile-chrome] › login.spec.ts:3:1 › logs in @smoke
  [mobile-chrome] › login.spec.ts:5:1 › logs out
Total: 8 tests in 1 file
Listing tests:
  [chromium] › login.spec.ts:3:1 › logs in @smoke
  [chromium] › login.spec.ts:5:1 › logs out
  [mobile-chrome] › login.spec.ts:3:1 › logs in @smoke
  [mobile-chrome] › login.spec.ts:5:1 › logs out
Total: 4 tests in 1 file
Error: Project(s) "edge" not found. Available projects: "chromium", "firefox", "webkit", "mobile-chrome"
```

### Повторний запуск упалих

Раннер записує в `test-results/.last-run.json` ідентифікатори тестів, що впали в **останньому прогоні**. `--last-failed` запускає лише їх:

```ts
import { test, expect } from '@playwright/test';

test('is broken', async () => {
  expect(1 + 1).toBe(3);
});

test('is fine', async () => {});
```

```sh
npx playwright test > /dev/null
cat test-results/.last-run.json; echo
npx playwright test --last-failed 2>&1 | grep -E "Running|✘|✓"
```

```text
{
  "status": "failed",
  "failedTests": [
    "8c7f8f1902ef713fcbc2-ea795f14a7251f17db6d"
  ]
}
Running 1 test using 1 worker
  ✘  1 [chromium] › tests/broken.spec.ts:3:1 › is broken
```

Будь-який наступний прогін перезаписує файл — навіть прогін одного зеленого тесту. Тоді `--last-failed` уже нічого не знаходить:

```sh
npx playwright test tests/login.spec.ts > /dev/null
npx playwright test --last-failed; echo "exit code: $?"
rm tests/broken.spec.ts
```

```text
Error: No tests found

exit code: 1
```

### `--only-changed`

`--only-changed` запускає тестові файли, змінені відносно Git: без аргументу — незакомічені зміни, з аргументом — відносно гілки чи коміту (`--only-changed=main`). Враховуються й залежності: якщо змінився модуль, який імпортує тест (наприклад, page object), тест теж запуститься.

```sh
git init -q && git add -A && git -c commit.gpgsign=false -c user.email=t@t -c user.name=t commit -qm init
echo "test('signs up', async () => {});" >> tests/login.spec.ts
npx playwright test --only-changed --list
git checkout -q tests/login.spec.ts && rm -rf .git
```

```text
Listing tests:
  [chromium] › login.spec.ts:3:1 › logs in @smoke
  [chromium] › login.spec.ts:5:1 › logs out
  [chromium] › login.spec.ts:6:1 › signs up
Total: 3 tests in 1 file
```

### `--test-list`

Файл зі списком, по тесту на рядок, у вигляді `шлях › група › назва`, як у `--list`, з необов'язковим `[проєкт] ›` на початку. Шлях рахується від `testDir`, як і в `--list`. Рядок у формі `шлях:рядок:колонка` вибирає **весь файл**: номери рядків тут ігноруються. `--test-list-invert` робить навпаки — виключає перелічені тести.

Якщо жоден рядок не збігся, раннер мовчки нічого не запускає і повертає 0 — без звичного `No tests found`:

```text
tests/cart.spec.ts › discounts › applies a coupon
```

```sh
npx playwright test --test-list wrong.txt; echo "exit code: $?"
```

```text
exit code: 0
```

Тут зайвий префікс `tests/`: шлях має бути від `testDir`. У CI така помилка перетворила б «запустити ці тести» на «нічого не запускати і показати зелене».

## 5. Керування прогоном

| Опція | Що робить |
|---|---|
| `-j, --workers N` | кількість воркерів або відсоток ядер (`50%`); `1` — послідовно |
| `--fully-parallel` | паралелити тести всередині файлу, а не лише файли |
| `-x` / `--max-failures N` | зупинити прогін після першого / N-го падіння |
| `--retries N` | повторити впалий тест до N разів |
| `--repeat-each N` | виконати кожен тест N разів |
| `--timeout ms` | тайм-аут одного тесту (за замовчуванням 30 000, `0` — без ліміту) |
| `--global-timeout ms` | ліміт на весь прогін |
| `--forbid-only` | падати, якщо в коді є `.only` |
| `--pass-with-no-tests` | не вважати помилкою відсутність тестів |
| `--fail-on-flaky-tests` | вважати помилкою тест, що пройшов лише з повтору |
| `--shuffle [seed]` | перемішати порядок; seed відтворює порядок |
| `--headed` | показати вікна браузерів |
| `--browser name` | браузер, якщо в конфігурації немає `projects` |
| `--output dir` | куди класти артефакти (за замовчуванням `test-results`) |
| `--trace mode` | примусово ввімкнути trace (`on`, `retain-on-failure`, …) |
| `-u, --update-snapshots` | оновити знімки екрана й ARIA-знімки |
| `--quiet` | не показувати вивід тестів у консоль |

### Зупинка після падінь

```ts
import { test, expect } from '@playwright/test';

test('one', async () => {});
test('two', async () => { expect(2).toBe(0); });
test('three', async () => {});
test('four', async () => { expect(4).toBe(0); });
test('five', async () => {});
```

```sh
npx playwright test tests/many.spec.ts -x 2>&1 | grep -E "✓|✘|stopped|did not run|passed|failed$"
```

```text
  ✓  1 [chromium] › tests/many.spec.ts:3:1 › one
  ✘  2 [chromium] › tests/many.spec.ts:4:1 › two
Testing stopped early after 1 maximum allowed failures.
  1 failed
  3 did not run
  1 passed
```

Тести, до яких черга не дійшла, позначені `did not run`. У CI `--max-failures` економить час, коли зламано щось загальне і впадуть сотні тестів.

### Повтори і нестабільні тести

Тест, що впав, а потім пройшов з повтору, — **flaky**. Прогін вважається успішним, але у звіті такий тест виділено окремо:

```ts
import { test, expect } from '@playwright/test';

test('passes on the second try', async ({}, testInfo) => {
  expect(testInfo.retry).toBe(1);
});
```

```sh
npx playwright test tests/retry.spec.ts --retries=2 2>&1 | grep -E "✓|✘|flaky$|passed$"; echo "exit code: ${PIPESTATUS[0]}"
npx playwright test tests/retry.spec.ts --retries=2 --fail-on-flaky-tests > /dev/null; echo "with --fail-on-flaky-tests: $?"
```

```text
  ✘  1 [chromium] › tests/retry.spec.ts:3:1 › passes on the second try
  ✓  2 [chromium] › tests/retry.spec.ts:3:1 › passes on the second try (retry #1)
  1 flaky
exit code: 0
with --fail-on-flaky-tests: 1
```

### Тайм-аути

`--timeout` обмежує один тест разом із його хуками і фікстурами, `--global-timeout` — увесь прогін:

```ts
import { test } from '@playwright/test';

test('takes a second', async () => {
  await new Promise(resolve => setTimeout(resolve, 1000));
});
```

```sh
npx playwright test tests/slow.spec.ts --timeout=300 2>&1 | grep -E "✘|Test timeout"
```

```text
  ✘  1 [chromium] › tests/slow.spec.ts:3:1 › takes a second
    Test timeout of 300ms exceeded.
```

### `--forbid-only`

```ts
import { test } from '@playwright/test';

test.only('focused', async () => {});
```

```sh
npx playwright test --forbid-only 2>&1 | head -1; echo "exit code: ${PIPESTATUS[0]}"
rm tests/focus.spec.ts
```

```text
Error: item focused with '.only' is not allowed due to the '--forbid-only' CLI flag: "focus.spec.ts focused"
exit code: 1
```

Зазвичай це не опція командного рядка, а рядок конфігурації `forbidOnly: !!process.env.CI`.

## 6. Репортери

### Вбудовані

| Репортер | Що виводить | Коли |
|---|---|---|
| `list` | рядок на кожен тест | локально (за замовчуванням, коли не задано `CI`) |
| `line` | один рядок прогресу, падіння — повністю | великі набори локально |
| `dot` | символ на тест | CI (за замовчуванням, коли задано `CI`) |
| `failures` | лише падіння, одразу як стались | коли решта — шум |
| `json` | JSON усього прогону | скрипти, аналітика |
| `junit` | JUnit XML | CI-системи, що розуміють JUnit |
| `github` | анотації помилок для GitHub Actions | GitHub Actions |
| `html` | інтерактивний звіт у `playwright-report/` | перегляд людиною |
| `blob` | бінарний звіт для злиття | шардінг, `merge-reports` |
| `null` | нічого | коли звіт не потрібен |

Той самий прогін трьома репортерами:

```ts
import { test, expect } from '@playwright/test';

test('passes', async () => {});
test('fails', async () => { expect(1).toBe(2); });
test.skip('is skipped', async () => {});
test('passes again', async () => {});
```

```sh
npx playwright test tests/mixed.spec.ts --reporter=dot 2>&1 | sed -n 1,4p
npx playwright test tests/mixed.spec.ts --reporter=line 2>&1 | grep -E "^\[|passed|failed$|skipped$"
npx playwright test tests/mixed.spec.ts --reporter=failures 2>&1 | grep -E "^  [0-9]\)|Error:|passed|failed$|skipped$"
```

```text
Running 4 tests using 1 worker
·F°·

[1/4] [chromium] › tests/mixed.spec.ts:3:1 › passes
[2/4] [chromium] › tests/mixed.spec.ts:4:1 › fails
[3/4] [chromium] › tests/mixed.spec.ts:5:6 › is skipped
[4/4] [chromium] › tests/mixed.spec.ts:6:1 › passes again
  1 failed
  1 skipped
  2 passed
  1) [chromium] › tests/mixed.spec.ts:4:1 › fails ──────────────────────────────────────────────────
    Error: expect(received).toBe(expected) // Object.is equality
  1 failed
  1 skipped
  2 passed
```

У `dot` крапка — пройдений тест, `F` — упалий, `°` — пропущений, `T` — упалий за тайм-аутом; `×` позначає спробу, після якої буде повтор, а `±` — тест, що пройшов із повтору.

### Кілька репортерів і файли

Репортери перелічують через кому. Файлові репортери пишуть у файл, якщо задано шлях — опцією `outputFile` у конфігурації або змінною середовища, — і в консоль, якщо не задано:

```sh
PLAYWRIGHT_JSON_OUTPUT_NAME=results.json npx playwright test tests/mixed.spec.ts --reporter=dot,json > /dev/null
node -e "const r = require('./results.json'); console.log(r.stats.expected, 'passed,', r.stats.unexpected, 'failed,', r.stats.skipped, 'skipped')"
```

```text
2 passed, 1 failed, 1 skipped
```

Якщо жоден з обраних репортерів не пише в консоль (`html`, `json` у файл, `blob`, `null`), раннер сам додає `line` (або `dot`, коли задано `CI`), щоб у консолі було видно прогрес:

```sh
npx playwright test tests/mixed.spec.ts --reporter=null 2>&1 | grep -E "^\[|passed|failed$"
```

```text
[1/4] [chromium] › tests/mixed.spec.ts:3:1 › passes
[2/4] [chromium] › tests/mixed.spec.ts:4:1 › fails
[3/4] [chromium] › tests/mixed.spec.ts:5:6 › is skipped
[4/4] [chromium] › tests/mixed.spec.ts:6:1 › passes again
  1 failed
  2 passed
```

Щоб консоль справді мовчала, `--quiet` або `> /dev/null`.

`--reporter` у командному рядку повністю замінює репортери з конфігурації, а `--add-reporter` — додає до них. У конфігурації репортери з опціями задають масивом:

```ts
reporter: [
  ['list'],
  ['html', { open: 'never', outputFolder: 'playwright-report' }],
  ['junit', { outputFile: 'results/junit.xml' }],
],
```

HTML-звіт відкривається командою `npx playwright show-report`; за замовчуванням він відкривається сам, лише якщо були падіння і прогін локальний (`open: 'on-failure'`).

## 7. Інші команди CLI

| Команда | Що робить |
|---|---|
| `npx playwright test --ui` | UI-режим: дерево тестів, перегляд кожного кроку, watch, перезапуск |
| `npx playwright test --debug` | Inspector: покрокове виконання, вибір локаторів; вмикає `--headed`, `--workers=1`, `--timeout=0` |
| `npx playwright codegen [url]` | відкриває браузер і записує ваші дії в код тесту |
| `npx playwright show-report [dir]` | відкриває HTML-звіт |
| `npx playwright show-trace trace.zip` | відкриває trace у Trace Viewer |
| `npx playwright open [url]` | просто відкриває браузер Playwright |
| `npx playwright screenshot url file.png` | знімок сторінки (`--full-page`, `--device`) |
| `npx playwright pdf url file.pdf` | PDF сторінки (лише Chromium) |
| `npx playwright merge-reports dir` | злиття blob-звітів після шардінгу |
| `npx playwright clear-cache` | очистити кеш скомпільованих тестів |
| `npx playwright mcp`, `init-agents` | сервер MCP і агенти для ШІ-асистентів |

`codegen` приймає ті самі налаштування, що й тести: `--device "iPhone 15"`, `--color-scheme dark`, `--lang uk-UA`, `--load-storage auth.json`, `-o tests/new.spec.ts` для запису у файл, `--target python` для іншої мови. Код codegen — чернетка: локатори він обирає непогано, але перевірок і структури за вас не напише.

Команди `screenshot` і `pdf` корисні без тестів:

```sh
node -e "require('http').createServer((q, s) => s.end('<h1>Report</h1>')).listen(process.env.PORT)" & sleep 0.5
npx playwright screenshot --full-page http://localhost:$PORT/ shot.png > /dev/null && file shot.png | cut -d, -f1,2
npx playwright pdf http://localhost:$PORT/ page.pdf > /dev/null && file page.pdf
```

```text
shot.png: PNG image data, 1280 x 720
page.pdf: PDF document, version 1.4, 1 pages
```

## 8. Коди виходу і CI

| Код | Коли |
|---|---|
| 0 | усі тести пройшли (flaky теж, якщо немає `--fail-on-flaky-tests`) |
| 1 | є впалі тести, тестів не знайдено, помилка конфігурації, спрацював `forbidOnly`, вичерпано `--global-timeout` |
| 130 | прогін перервано (Ctrl+C, SIGINT) |

Типовий набір скриптів у `package.json`:

```json
{
  "scripts": {
    "test:e2e": "playwright test",
    "test:e2e:ui": "playwright test --ui",
    "test:e2e:smoke": "playwright test --grep @smoke",
    "test:e2e:ci": "playwright test --forbid-only --reporter=dot,html"
  }
}
```

Змінна `CI` змінює кілька типових значень: репортер `dot` замість `list`, HTML-звіт не відкривається сам. Решту (`forbidOnly`, `retries`, `workers`) прийнято вмикати в конфігурації через `process.env.CI` — про це в [[03 Структура тестів і конфігурація|Структура тестів і конфігурація]] і [[17 Паралельність, CI і звіти|Паралельність, CI і звіти]].

## 9. Типові помилки в розумінні

| Хибне уявлення | Як насправді |
|---|---|
| `npm i @playwright/test` встановлює браузери | Лише код. Браузери — `npx playwright install` |
| Можна оновити пакет, а браузери лишити | Версія пакета прив'язана до ревізій браузерів; старі не підійдуть |
| Аргумент `login` — це шлях до файлу | Це регулярний вираз на абсолютному шляху; `s` знайде всі файли |
| `файл:рядок` працює для будь-якого рядка тесту | Лише для рядка, де тест чи група оголошені |
| `-g` шукає лише в назві тесту | У повній назві: проєкт, файл, групи, назва і теги з опції `tag` |
| `-g` і аргументи-файли чутливі до регістру | Без слешів вони стають `RegExp` з прапорцями `gi`; чутливий до регістру — `-g "/Name/"` |
| `--last-failed` пам'ятає всі падіння | Лише з останнього прогону; будь-який прогін перезаписує `.last-run.json` |
| У `--test-list` можна вказати `файл:рядок` | Номери рядків там ігноруються, вибирається весь файл |
| Помилка в `--test-list` дасть `No tests found` | Якщо нічого не збіглося, раннер мовчки завершується з кодом 0 |
| `--retries` лагодить нестабільні тести | Ховає їх: тест стає `flaky`, прогін зелений. Причину треба шукати |
| `--reporter=html` не пише в консоль | Раннер сам додає `line`, коли жоден репортер не пише в консоль |
| `--reporter` додає репортер до конфігурації | Замінює всі. Додати — `--add-reporter` |
| Тест без браузерних фікстур перевіряє, що браузер встановлено | Браузер запускається лише тоді, коли тест бере `page`, `context` або `browser` |

## 10. Шпаргалка

| Що | Команда |
|---|---|
| Встановити | `npm i -D @playwright/test` і `npx playwright install` |
| Лише Chromium, з системними залежностями | `npx playwright install --with-deps chromium` |
| Усі тести | `npx playwright test` |
| Один файл / тест на рядку | `npx playwright test tests/cart.spec.ts` / `tests/cart.spec.ts:8` |
| За назвою / крім | `-g "coupon"` / `-G "expired"` |
| За тегом | `-g @smoke` |
| Проєкт | `--project firefox`, `--project "*chrom*"` |
| Список без запуску | `--list` |
| Лише впалі | `--last-failed` |
| Лише змінені | `--only-changed`, `--only-changed=main` |
| Зупинитись після падіння | `-x`, `--max-failures=5` |
| Повтори / багаторазовий запуск | `--retries=2` / `--repeat-each=20` |
| Тайм-аут тесту / прогону | `--timeout=10000` / `--global-timeout=600000` |
| Послідовно | `--workers=1` |
| Видимий браузер / Inspector / UI | `--headed` / `--debug` / `--ui` |
| Репортери | `--reporter=dot,html`, `--add-reporter=json` |
| Звіт | `npx playwright show-report` |
| Записати тест | `npx playwright codegen http://localhost:3000` |

## Задачі для закріплення

Конфігурація й файли `tests/cart.spec.ts`, `tests/login.spec.ts` — з розділу 1, `multi.config.ts` — з розділу 4. Відповідь на задачі з командами — справжній вивід команди.

### Рівень 1. Основи

**1.** Якою командою встановити лише Firefox?

**2.** Чим `npx playwright test --list` відрізняється від звичайного запуску?

**3.** Як дізнатися версію Playwright у проєкті?

**4.** Що виведе команда?

```sh
npx playwright test login
```

**5.** Чому після `npm i -D @playwright/test` у свіжому CI тест з `page` падає?

**6.** Який репортер використовується, якщо в конфігурації його не задано? Чи залежить це від середовища?

**7.** Який код виходу, якщо тестів не знайдено? Як зробити його нульовим?

**8.** Що виведе команда?

```sh
npx playwright test --list | tail -1
```

**9.** Яка команда відкриває браузер і записує дії як код тесту?

**10.** Що робить `--headed` і коли він потрібен?

### Рівень 2. Фільтри

**11.** Що виведе команда?

```sh
npx playwright test cart --list | tail -1
npx playwright test spec --list | tail -1
```

**12.** Який тест вибере рядок 9?

```sh
npx playwright test tests/cart.spec.ts:9 --list
```

**13.** Що виведе команда?

```sh
npx playwright test -g "coupon$" --list
```

**14.** Чи знайде `-g` тест за назвою групи?

```sh
npx playwright test -g "^discounts" --list | tail -1
npx playwright test -g "discounts" --list | tail -1
```

**15.** Регістр. Що виведуть команди?

```sh
npx playwright test -g "Coupon" --list | tail -1
npx playwright test -g "/Coupon/" --list 2>&1 | tail -1
```

**16.** Що виведе команда?

```sh
npx playwright test -G "@smoke|@slow" --list
```

**17.** Як запустити тести з тегом `@smoke` лише у Firefox і WebKit з `multi.config.ts`?

**18.** Що виведе команда?

```sh
npx playwright test -c multi.config.ts --project "mobile*" --list | tail -1
```

**19.** Файл списку містить `login.spec.ts:3:1`. Що буде вибрано?

```text
login.spec.ts:3:1
```

**20.** Що виведе команда і чому?

```sh
npx playwright test --browser=firefox --list 2>&1 | head -1
```

### Рівень 3. Керування прогоном

**21.** Що виведе команда?

```ts
import { test, expect } from '@playwright/test';

test('red one', async () => { expect(1).toBe(2); });
test('green one', async () => {});
test('red two', async () => { expect(3).toBe(4); });
test('green two', async () => {});
```

```sh
npx playwright test tests/fails.spec.ts --max-failures=2 2>&1 | grep -E "✓|✘|stopped|did not run|passed$|failed$"
```

**22.** Скільки тестів запуститься?

```sh
npx playwright test tests/login.spec.ts --repeat-each=3 | grep Running
```

**23.** Що виведе команда?

```ts
import { test, expect } from '@playwright/test';

test('third time lucky', async ({}, testInfo) => {
  console.log('attempt', testInfo.retry);
  expect(testInfo.retry).toBe(2);
});
```

```sh
npx playwright test tests/coin.spec.ts --retries=1 2>&1 | grep -E "^attempt|^  [✓✘]|passed$|failed$|flaky$"
```

**24.** А з `--retries=3`?

```ts
import { test, expect } from '@playwright/test';

test('third time lucky', async ({}, testInfo) => {
  console.log('attempt', testInfo.retry);
  expect(testInfo.retry).toBe(2);
});
```

```sh
npx playwright test tests/coin.spec.ts --retries=3 2>&1 | grep -E "^attempt|^  [✓✘]|passed$|failed$|flaky$"; echo "exit code: ${PIPESTATUS[0]}"
```

**25.** Що виведе команда?

```sh
npx playwright test nothing; echo "exit code: $?"
npx playwright test nothing --pass-with-no-tests; echo "exit code: $?"
```

**26.** Прогін з падіннями, потім `--last-failed`. Що запуститься?

```sh
npx playwright test tests/fails.spec.ts > /dev/null
npx playwright test --last-failed 2>&1 | grep -E "Running|✓|✘"
```

**27.** Що виведе друга команда?

```sh
npx playwright test tests/fails.spec.ts > /dev/null
npx playwright test tests/fails.spec.ts -g green > /dev/null
npx playwright test --last-failed; echo "exit code: $?"
```

**28.** Тест чекає 500 мс. Що виведе команда?

```ts
import { test } from '@playwright/test';

test('waits', async () => {
  await new Promise(resolve => setTimeout(resolve, 500));
});
```

```sh
npx playwright test tests/wait.spec.ts --timeout=0 | grep -E "✓|✘"
npx playwright test tests/wait.spec.ts --timeout=200 2>&1 | grep -E "✓|✘|Test timeout"
```

**29.** Як перемішати порядок тестів і потім відтворити той самий порядок?

**30.** Що станеться з `--workers=0`?

```sh
npx playwright test --workers=0 2>&1 | head -1
```

### Рівень 4. Репортери

**31.** Що виведе `dot`?

```ts
import { test, expect } from '@playwright/test';

test('a', async () => {});
test('b', async () => {});
test('c', async () => { expect(0).toBe(1); });
test.skip('d', async () => {});
test('e', async ({}, testInfo) => { expect(testInfo.retry).toBe(1); });
```

```sh
npx playwright test tests/dots.spec.ts --reporter=dot --retries=1 2>&1 | sed -n 2,3p
```

**32.** Що виведе `failures`?

```ts
import { test, expect } from '@playwright/test';

test('a', async () => {});
test('c', async () => { expect(0).toBe(1); });
test('e', async ({}, testInfo) => { expect(testInfo.retry).toBe(1); });
```

```sh
npx playwright test tests/dots.spec.ts --reporter=failures --retries=1 2>&1 | grep -E "^  [0-9]\)|^    Error:|Passed on retry|Retry #"
```

**33.** Куди піде JSON у цій команді?

```sh
npx playwright test tests/login.spec.ts --reporter=json > out.txt
head -3 out.txt
```

**34.** Що виведе команда?

```sh
npx playwright test tests/login.spec.ts --reporter=html 2>&1 | grep -v "^$"
ls playwright-report
```

**35.** Як отримати з JSON-звіту назви впалих тестів?

```ts
import { test, expect } from '@playwright/test';

test('red one', async () => { expect(1).toBe(2); });
test('green one', async () => {});
test('red two', async () => { expect(3).toBe(4); });
```

```js
import fs from 'node:fs';

const report = JSON.parse(fs.readFileSync('results.json', 'utf8'));
const walk = suite => [
  ...(suite.specs ?? []).filter(spec => !spec.ok).map(spec => `${spec.file} › ${spec.title}`),
  ...(suite.suites ?? []).flatMap(walk),
];
console.log(report.suites.flatMap(walk).join('\n'));
```

**36.** Що виведе junit?

```sh
npx playwright test tests/login.spec.ts --reporter=junit | grep -E "testsuite |testcase"
```

**37.** Конфігурація має `reporter: [['html'], ['list']]`. Що буде після `--reporter=dot`? А після `--add-reporter=dot`?

**38.** Що виведе команда?

```ts
import { test } from '@playwright/test';

test('talks', async () => {
  console.log('debug output');
});
```

```sh
npx playwright test tests/noisy.spec.ts
echo ---
npx playwright test tests/noisy.spec.ts --quiet
```

**39.** У CI задано `CI=true`. Що зміниться у виводі, якщо в конфігурації репортер не вказано?

```ts
import { defineConfig } from '@playwright/test';

export default defineConfig({ testDir: './tests', workers: 1 });
```

**40.** Чому HTML-звіт іноді відкривається в браузері сам, а іноді ні?

### Рівень 5. Практика

**41.** Напишіть скрипти `package.json` для: усіх тестів; UI-режиму; smoke-тестів; CI-прогону із забороною `only` і HTML-звітом.

**42.** Дайте команду, яка запускає тест `applies a coupon` 30 разів поспіль і падає, якщо хоч один раз він пройшов лише з повтору.

**43.** Ви оновили Playwright з 1.62 до 1.66.1. Що треба зробити, щоб тести запустились, і що змінити в CI?

**44.** Як у CI зекономити час, якщо зламано базову сторінку і впадуть сотні тестів?

**45.** Напишіть команду, що запускає всі тести, крім позначених `@slow`, лише в проєкті `chromium` з `multi.config.ts`.

**46.** Тест падає лише в певному порядку. Як це відтворити і як потім стабільно повторювати той самий порядок?

**47.** У CI потрібні одночасно: зрозумілий вивід у журналі, HTML-звіт як артефакт і JUnit для системи CI. Напишіть `reporter` у конфігурації.

**48.** Ви змінили page object `pages/cart.ts`, і хочете запустити лише тести, які від нього залежать. Яка команда?

**49.** Запишіть знімок сторінки `http://localhost:3000` так, як її бачить iPhone 15, без написання тесту.

**50.** Як переконатися, що в CI встановлено правильні браузери і де вони лежать, нічого не завантажуючи?

### Відповіді

**1.** `npx playwright install firefox`.

**2.** `--list` збирає тести, застосовує всі фільтри і друкує, що виконалося б, — без запуску браузерів і самих тестів. Зручно перевіряти фільтри.

**3.** `npx playwright --version` або `npm ls @playwright/test`.

**4.**

```text
Running 2 tests using 1 worker

  ✓  1 [chromium] › tests/login.spec.ts:3:1 › logs in @smoke
  ✓  2 [chromium] › tests/login.spec.ts:5:1 › logs out @slow

  2 passed
```

Аргумент `login` — регулярний вираз, він збігся з `tests/login.spec.ts`.

**5.** Пакет не містить браузерів. Потрібен `npx playwright install --with-deps chromium` (на Linux — разом із системними бібліотеками) або готовий Docker-образ Playwright тієї самої версії.

**6.** `list`, коли змінну `CI` не задано, і `dot`, коли задано.

**7.** 1, з повідомленням `No tests found`. `--pass-with-no-tests` робить код нульовим — корисно, наприклад, для `--only-changed` без змін у тестах.

**8.**

```text
Total: 6 tests in 2 files
```

**9.** `npx playwright codegen http://localhost:3000`.

**10.** Запускає браузери з видимими вікнами. Потрібен, щоб подивитися, що відбувається, коли тест поводиться незрозуміло; для покрокового налагодження краще `--debug` або `--ui`.

**11.**

```text
Total: 4 tests in 1 file
Total: 6 tests in 2 files
```

`spec` є в імені обох файлів.

**12.**

```text
Listing tests:
  [chromium] › cart.spec.ts:9:3 › discounts › rejects an expired coupon
Total: 1 test in 1 file
```

На рядку 9 оголошено `rejects an expired coupon`.

**13.**

```text
Listing tests:
  [chromium] › cart.spec.ts:8:3 › discounts › applies a coupon
  [chromium] › cart.spec.ts:9:3 › discounts › rejects an expired coupon
Total: 2 tests in 1 file
```

`$` прив'язує вираз до кінця повної назви, тож `rejects an expired coupon` теж підходить: він закінчується на `coupon`.

**14.**

```text
Error: No tests found
Total: 0 tests in 0 files
Total: 2 tests in 1 file
```

`^discounts` нічого не знаходить: повна назва починається не з групи, а з проєкту і файлу. Без `^` група знаходиться.

**15.**

```text
Total: 2 tests in 1 file
Total: 0 tests in 0 files
```

Рядок без слешів стає виразом із прапорцями `gi`, тож `Coupon` знаходить `coupon`. У слешах прапорців немає, і регістр враховується.

**16.**

```text
Listing tests:
  [chromium] › cart.spec.ts:5:1 › removes an item
  [chromium] › cart.spec.ts:8:3 › discounts › applies a coupon
  [chromium] › cart.spec.ts:9:3 › discounts › rejects an expired coupon
Total: 3 tests in 1 file
```

`logs out` має тег `@slow` в опції `tag`, тож теж відкинутий.

**17.**

```sh
npx playwright test -c multi.config.ts -g @smoke --project firefox --project webkit
```

```text
Listing tests:
  [firefox] › cart.spec.ts:3:1 › adds an item @smoke
  [firefox] › login.spec.ts:3:1 › logs in @smoke
  [webkit] › cart.spec.ts:3:1 › adds an item @smoke
  [webkit] › login.spec.ts:3:1 › logs in @smoke
Total: 4 tests in 2 files
```

**18.**

```text
Total: 6 tests in 2 files
```

**19.**

```text
Listing tests:
  [chromium] › login.spec.ts:3:1 › logs in @smoke
  [chromium] › login.spec.ts:5:1 › logs out
Total: 2 tests in 1 file
```

Номери рядків у `--test-list` ігноруються: вибрано весь файл.

**20.**

```text
Error: Cannot use --browser option when configuration file defines projects. Specify browserName in the projects instead.
```

Опція `--browser` працює лише без `projects`; з проєктами браузер вибирають через `--project`.

**21.**

```text
  ✘  1 [chromium] › tests/fails.spec.ts:3:1 › red one
  ✓  2 [chromium] › tests/fails.spec.ts:4:1 › green one
  ✘  3 [chromium] › tests/fails.spec.ts:5:1 › red two
Testing stopped early after 2 maximum allowed failures.
  2 failed
  1 did not run
```

Після другого падіння прогін зупинився, четвертий тест не виконався.

**22.**

```text
Running 6 tests using 1 worker
```

Два тести по три рази.

**23.**

```text
attempt 0
  ✘  1 [chromium] › tests/coin.spec.ts:3:1 › third time lucky
attempt 1
  ✘  2 [chromium] › tests/coin.spec.ts:3:1 › third time lucky (retry #1)
  1 failed
```

Одного повтору замало: тест пройшов би лише з третьої спроби.

**24.**

```text
attempt 0
  ✘  1 [chromium] › tests/coin.spec.ts:3:1 › third time lucky
attempt 1
  ✘  2 [chromium] › tests/coin.spec.ts:3:1 › third time lucky (retry #1)
attempt 2
  ✓  3 [chromium] › tests/coin.spec.ts:3:1 › third time lucky (retry #2)
  1 flaky
exit code: 0
```

Третя спроба пройшла, тест `flaky`, а прогін — успішний.

**25.**

```text
Error: No tests found.
Make sure that arguments are regular expressions matching test files.
You may need to escape symbols like "$" or "*" and quote the arguments.

exit code: 1

exit code: 0
```

**26.**

```text
Running 2 tests using 1 worker
  ✘  1 [chromium] › tests/fails.spec.ts:3:1 › red one
  ✘  2 [chromium] › tests/fails.spec.ts:5:1 › red two
```

**27.**

```text
Error: No tests found

exit code: 1
```

Другий прогін пройшов без падінь і перезаписав `.last-run.json`.

**28.**

```text
  ✓  1 [chromium] › tests/wait.spec.ts:3:1 › waits
  ✘  1 [chromium] › tests/wait.spec.ts:3:1 › waits
    Test timeout of 200ms exceeded.
```

`--timeout=0` вимикає тайм-аут тесту.

**29.** `--shuffle` друкує seed у рядку `Running`; повтор з тим самим seed дає той самий порядок:

```sh
npx playwright test --shuffle=7
```

```text
Running 10 tests using 1 worker, shuffle seed 7
  ✓   1 [chromium] › tests/login.spec.ts:3:1 › logs in @smoke
  ✓   2 [chromium] › tests/login.spec.ts:5:1 › logs out @slow
  ✓   3 [chromium] › tests/cart.spec.ts:3:1 › adds an item @smoke
  ✓   4 [chromium] › tests/cart.spec.ts:5:1 › removes an item
  ✓   5 [chromium] › tests/cart.spec.ts:8:3 › discounts › applies a coupon
  ✓   6 [chromium] › tests/cart.spec.ts:9:3 › discounts › rejects an expired coupon
  ✘   7 [chromium] › tests/fails.spec.ts:3:1 › red one
  ✓   8 [chromium] › tests/fails.spec.ts:4:1 › green one
  ✘   9 [chromium] › tests/fails.spec.ts:5:1 › red two
  ✓  10 [chromium] › tests/fails.spec.ts:6:1 › green two
---
  ✓   1 [chromium] › tests/login.spec.ts:3:1 › logs in @smoke
  ✓   2 [chromium] › tests/login.spec.ts:5:1 › logs out @slow
  ✓   3 [chromium] › tests/cart.spec.ts:3:1 › adds an item @smoke
  ✓   4 [chromium] › tests/cart.spec.ts:5:1 › removes an item
  ✓   5 [chromium] › tests/cart.spec.ts:8:3 › discounts › applies a coupon
  ✓   6 [chromium] › tests/cart.spec.ts:9:3 › discounts › rejects an expired coupon
  ✘   7 [chromium] › tests/fails.spec.ts:3:1 › red one
  ✓   8 [chromium] › tests/fails.spec.ts:4:1 › green one
  ✘   9 [chromium] › tests/fails.spec.ts:5:1 › red two
  ✓  10 [chromium] › tests/fails.spec.ts:6:1 › green two
```

Перемішуються файли, а тести всередині файлу — лише в режимі `fullyParallel`.

**30.**

```text
Error: Workers must be a positive number, received 0.
```

**31.**

```text
Running 5 tests using 1 worker
··×F°×±
```

`·` — пройшов, `°` — пропущений, `×` — невдала спроба, після якої буде повтор, `F` — остаточне падіння, `±` — пройшов із повтору (flaky). Тому символів більше, ніж тестів: `c` дав `×F`, `e` — `×±`.

**32.**

```text
  1) [chromium] › tests/dots.spec.ts:4:1 › c ───────────────────────────────────────────────────────
    Error: expect(received).toBe(expected) // Object.is equality
  1) [chromium] › tests/dots.spec.ts:4:1 › c ───────────────────────────────────────────────────────
    Retry #1 ───────────────────────────────────────────────────────────────────────────────────────
    Error: expect(received).toBe(expected) // Object.is equality
  2) [chromium] › tests/dots.spec.ts:5:1 › e ───────────────────────────────────────────────────────
    Error: expect(received).toBe(expected) // Object.is equality
  2) [chromium] › tests/dots.spec.ts:5:1 › e ───────────────────────────────────────────────────────
    Passed on retry #1 (3ms).
```

`failures` друкує лише невдачі одразу, як вони стались, і повідомлення про проходження з повтору.

**33.**

```text
{
  "config": {
    "argv": [
```

Без `outputFile` і без `PLAYWRIGHT_JSON_OUTPUT_NAME` JSON іде в консоль.

**34.**

```text
Running 2 tests using 1 worker
[1/2] [chromium] › tests/login.spec.ts:3:1 › logs in @smoke
[2/2] [chromium] › tests/login.spec.ts:5:1 › logs out @slow
  2 passed
index.html
```

HTML не пише в консоль, тож раннер додав `line`.

**35.**

```sh
PLAYWRIGHT_JSON_OUTPUT_NAME=results.json npx playwright test tests/fails.spec.ts --reporter=json > /dev/null
node failed.mjs
```

```text
fails.spec.ts › red one
fails.spec.ts › red two
```

Звіт — дерево `suites` (файли, групи) зі `specs` усередині; `spec.ok` false, якщо тест упав.

**36.**

```text
<testsuite name="login.spec.ts" timestamp="2026-12-22T13:18:02.977Z" hostname="chromium" tests="2" failures="0" skipped="0" time="0.001" errors="0">
<testcase name="logs in @smoke" classname="login.spec.ts" time="0.001">
</testcase>
<testcase name="logs out" classname="login.spec.ts" time="0">
</testcase>
```

**37.** `--reporter=dot` повністю замінює репортери: буде лише `dot`, HTML-звіту не буде. `--add-reporter=dot` додає: `html`, `list` і `dot` разом.

**38.**

```text
Running 1 test using 1 worker

debug output
  ✓  1 [chromium] › tests/noisy.spec.ts:3:1 › talks

  1 passed
---

Running 1 test using 1 worker

  ✓  1 [chromium] › tests/noisy.spec.ts:3:1 › talks

  1 passed
```

`--quiet` прибирає вивід тестів із консолі; у звітах він залишається.

**39.**

```text
Running 2 tests using 1 worker
  ✓  1 tests/login.spec.ts:3:1 › logs in @smoke
  ✓  2 tests/login.spec.ts:5:1 › logs out @slow
  2 passed
---
Running 2 tests using 1 worker
··
  2 passed
```

Без `CI` — `list`, із `CI` — `dot`.

**40.** HTML-репортер за замовчуванням має `open: 'on-failure'`: відкриває звіт, лише якщо були падіння і змінну `CI` не задано. Явно — `['html', { open: 'never' }]`, `'always'` або `'on-failure'`.

**41.**

```json
{
  "scripts": {
    "test:e2e": "playwright test",
    "test:e2e:ui": "playwright test --ui",
    "test:e2e:smoke": "playwright test --grep @smoke",
    "test:e2e:ci": "playwright test --forbid-only --reporter=dot,html"
  }
}
```

**42.**

```bash
npx playwright test -g "applies a coupon" --repeat-each=30 --retries=1 --fail-on-flaky-tests
```

Без повторів тест просто впав би при першому збої; з `--retries=1` і `--fail-on-flaky-tests` видно, скільки разів він «проходить з повтору».

**43.** Виконати `npx playwright install` (браузери нових ревізій), перевірити, що тести проходять, оновити лок-файл. У CI — оновити тег Docker-образу (`mcr.microsoft.com/playwright:v1.66.1-noble`) або ключ кешу браузерів, якщо він залежить від версії.

**44.** `--max-failures=10` (або `maxFailures` у конфігурації для CI): після десяти падінь прогін зупиниться, решта отримає `did not run`.

**45.**

```sh
npx playwright test -c multi.config.ts -G @slow --project chromium
```

```text
Listing tests:
  [chromium] › cart.spec.ts:3:1 › adds an item @smoke
  [chromium] › cart.spec.ts:5:1 › removes an item
  [chromium] › cart.spec.ts:8:3 › discounts › applies a coupon
  [chromium] › cart.spec.ts:9:3 › discounts › rejects an expired coupon
  [chromium] › login.spec.ts:3:1 › logs in @smoke
Total: 5 tests in 2 files
```

**46.** Запускати з `--shuffle` (за потреби `--workers=1`) і записати seed із рядка `Running … shuffle seed N`. Відтворювати — `--shuffle=N`. Справжнє лікування — прибрати залежність тесту від інших.

**47.**

```ts
reporter: process.env.CI
  ? [['dot'], ['html', { open: 'never' }], ['junit', { outputFile: 'results/junit.xml' }]]
  : [['list'], ['html']],
```

**48.** `npx playwright test --only-changed`: раннер враховує граф імпортів, тож тести, що імпортують `pages/cart.ts`, теж запустяться. Відносно гілки — `--only-changed=main`.

**49.**

```bash
npx playwright screenshot --device "iPhone 15" --full-page http://localhost:3000 iphone.png
```

**50.** `npx playwright install --dry-run` показує ревізії і шляхи; `npx playwright --version` — версію пакета. Якщо треба лише перевірити, що браузер запускається, — короткий тест з `page` або `npx playwright screenshot`.
