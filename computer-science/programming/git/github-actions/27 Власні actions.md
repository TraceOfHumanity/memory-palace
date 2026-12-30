# Власні actions

Action здається чимось особливим, доки не відкриєш файл: це програма, яка читає змінні `INPUT_*` і дописує рядки у файл. Напишемо всі три види — composite, JavaScript і Docker — без жодної бібліотеки, щоб було видно, як вони влаштовані. Потім додамо бібліотеку й опублікуємо.

Пов'язані нотатки: [[26 Перевикористання workflow]], [[13 Готові actions та їх версії]], [[11 Outputs, підсумки й команди журналу]], [[GitHub Actions — зміст]].

---

## 1. Три види

| | Composite | JavaScript | Docker |
|---|---|---|---|
| Опис у `runs.using` | `composite` | `node24` | `docker` |
| Старт | миттєвий | миттєвий | збирання або завантаження образу |
| Системи | усі | усі | лише Linux |
| Мова | shell та інші actions | JavaScript, TypeScript | будь-яка |
| Прибирання після job | ні | `post` | `post-entrypoint` |
| Коли | склеїти команди | логіка, API, перенесення між системами | потрібне точне середовище |

Опис завжди у файлі `action.yml`. Він — сигнатура: `inputs`, `outputs`, `runs`.

## 2. JavaScript action без бібліотек

Перевіримо, що файли збірки не перевищують межі. `.github/actions/size-limit/action.yml`:

```yaml
name: Size limit
description: Fail when a file is larger than the limit
inputs:
  path:
    description: File to measure
    required: true
  max-bytes:
    description: Largest allowed size
    default: '1000'
outputs:
  bytes:
    description: Measured size
runs:
  using: node24
  main: index.js
```

`.github/actions/size-limit/index.js`:

```js
const fs = require('node:fs');

const input = (name) => process.env[`INPUT_${name.toUpperCase()}`] ?? '';
const append = (file, text) => fs.appendFileSync(process.env[file], text + '\n');

const path = input('path');
const max = Number(input('max-bytes'));

if (!fs.existsSync(path)) {
  console.log(`::error::file ${path} not found`);
  process.exit(1);
}

const bytes = fs.statSync(path).size;
append('GITHUB_OUTPUT', `bytes=${bytes}`);
append('GITHUB_STEP_SUMMARY', `| ${path} | ${bytes} / ${max} |`);
console.log(`${path}: ${bytes} bytes`);

if (bytes > max) {
  console.log(`::error file=${path}::${bytes} bytes is over the limit of ${max}`);
  process.exitCode = 1;
}
```

`.github/actions/size-limit/package.json`:

```json
{ "type": "commonjs" }
```

`.github/workflows/size.yml`:

```yaml
name: Size
on: push

jobs:
  size:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - id: price
        uses: ./.github/actions/size-limit
        with:
          path: src/price.js
      - run: echo "measured $BYTES"
        env:
          BYTES: ${{ steps.price.outputs.bytes }}
      - uses: ./.github/actions/size-limit
        with:
          path: src/server.js
          max-bytes: 100
```

```text
src/price.js: 260 bytes
measured 260
src/server.js: 335 bytes
Error: 335 bytes is over the limit of 100
→ failure
```

Увесь «протокол» action:

| Напрям | Механізм |
|---|---|
| вхід | змінна `INPUT_<НАЗВА>`: великі літери, пробіли стають `_`, **дефіси лишаються** |
| вихід | рядок у `$GITHUB_OUTPUT` |
| змінні для наступних кроків | `$GITHUB_ENV`, `$GITHUB_PATH` |
| повідомлення | `::error::`, `::warning::` |
| успіх чи провал | код виходу |

Крихітний `package.json` потрібен, бо корінь проєкту має `"type": "module"`, і без нього `require` не спрацював би.

## 3. З бібліотекою

`@actions/core` і `@actions/github` роблять те саме зручніше:

```js
import * as core from '@actions/core';
import * as github from '@actions/github';

try {
  const token = core.getInput('token', { required: true });
  const octokit = github.getOctokit(token);
  const { owner, repo } = github.context.repo;
  const number = github.context.payload.pull_request?.number;
  if (!number) throw new Error('run this action on pull_request');

  const files = await octokit.paginate(octokit.rest.pulls.listFiles, { owner, repo, pull_number: number });
  core.setOutput('count', files.length);
  await core.summary.addHeading('Changed files').addRaw(String(files.length)).write();
} catch (error) {
  core.setFailed(error.message);
}
```

### Ключовий приклад: Cannot find module '@actions/core'

Локально працює, у workflow — ні.

1. **Через те, що завантажується.** Runner бере репозиторій action як є, `npm install` **не** робить. `node_modules` у git немає — модуля немає.
2. **Через порівняння рішень.** Закомітити `node_modules` — тисячі файлів. Зібрати все в один файл — один `dist/index.js`, який і вказано в `main`.
3. **Через новий ризик.** Тепер у git лежить згенерований файл, і він може не відповідати коду: забули зібрати або підмінили. CI має перебудувати й порівняти.

```yaml
steps:
  - uses: actions/checkout@v7
  - run: npm ci
  - run: npx esbuild src/index.js --bundle --platform=node --target=node24 --outfile=dist/index.js
  - run: git diff --exit-code dist
```

**Урок:** JavaScript action постачають зібраною, а CI доводить, що збірка чесна.

## 4. Прибирання: post

`runs.post` виконується після всіх кроків job, навіть якщо щось упало. Так `checkout` прибирає токен, а `cache` зберігає кеш.

```yaml
runs:
  using: node24
  main: dist/start.js
  post: dist/stop.js
  post-if: always()
```

Стан між `main` і `post` передають через `$GITHUB_STATE` (`core.saveState`, `core.getState`). `pre` для локальних actions не працює: коду ще немає на диску. У composite `post` немає; якщо потрібне прибирання — JavaScript.

## 5. Docker action

`.github/actions/lint-sh/action.yml`:

```yaml
name: Shell syntax check
description: Check shell scripts with sh -n
inputs:
  dir:
    description: Directory to check
    default: '.'
runs:
  using: docker
  image: Dockerfile
  args:
    - ${{ inputs.dir }}
```

`.github/actions/lint-sh/Dockerfile`:

```dockerfile
FROM alpine:latest
COPY check.sh /check.sh
ENTRYPOINT ["sh", "/check.sh"]
```

`.github/actions/lint-sh/check.sh`:

```bash
set -eu
find "$1" -name '*.sh' -not -path './.git/*' | sort | while read -r file; do
  sh -n "$file" && echo "ok $file"
done
```

`.github/workflows/lint-sh.yml`:

```yaml
name: Lint sh
on: push

jobs:
  lint:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: ./.github/actions/lint-sh
        with:
          dir: .github
```

```text
ok .github/actions/lint-sh/check.sh
```

Робоча папка змонтована в контейнер, поточна папка — вона ж. З `image: Dockerfile` образ збирають **щоразу**; для спільної action його публікують і пишуть `image: docker://ghcr.io/acme/lint-sh:1.2`.

## 6. Проєктування

- **Мінімум inputs** із розумними типовими значеннями; `required: true` лише для неминучого. (Runner сам не перевіряє `required`: це робить ваш код.)
- **Токен** — вхід із `default: ${{ github.token }}`; у README перелік потрібних `permissions`.
- **Повідомлення** кажуть, що зробити, а не лише що зламалося.
- **Не друкуйте** входів, що можуть бути секретами; обчислені маскуйте.
- **Не вставляйте** `${{ inputs.x }}` в `run` composite: та сама ін'єкція. Лише через `env`.
- **Повторний запуск безпечний**: оновити свій коментар, а не додати п'ятий.

## 7. Тестування

Юніт-тести — для логіки, відокремленої від `process.env`. Інтеграційний — сам workflow:

```yaml
jobs:
  test-action:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - run: head -c 50 /dev/zero > small.bin && head -c 5000 /dev/zero > big.bin
      - id: small
        uses: ./
        with:
          path: small.bin
      - run: test "$BYTES" = 50
        env:
          BYTES: ${{ steps.small.outputs.bytes }}
      - id: big
        continue-on-error: true
        uses: ./
        with:
          path: big.bin
      - run: test "$OUTCOME" = failure
        env:
          OUTCOME: ${{ steps.big.outcome }}
```

Перевіряють і **провал**: action, яка ніколи не падає, нічого не охороняє.

## 8. Публікація

1. Окремий репозиторій, `action.yml` у корені, `README` з прикладом і правами.
2. Тег `v1.2.0` і рухомий `v1` на той самий коміт:

```bash
git tag -a v1.2.0 -m v1.2.0
git tag -f v1
git push origin v1.2.0
git push -f origin v1
```

3. Marketplace: `branding`, унікальна назва, реліз із позначкою публікації.

Рухомий тег — зручність для користувачів і спокуса для зловмисника. Захистіть теги правилом репозиторію, вмикайте immutable releases для точних версій.

## 9. Кілька способів зрозуміти

- **Програма Unix.** Аргументи — `INPUT_*`, вивід — файли, статус — код виходу. Нічого нового.
- **Компонент.** `inputs` — props, `outputs` — подія назовні, `action.yml` — типи.
- **Договір.** Зміна назви входу ламає всіх, хто користується: це MAJOR.

## 10. Передбачте

1. Вхід `max-bytes`. Як прочитати в Bash усередині Docker action?

*Міркування:* `$INPUT_MAX-BYTES` Bash не розуміє: дефіс не дозволено в назві. Передати через `args` або назвати `max_bytes`.

2. Composite має `run` без `shell`.

*Міркування:* помилка завантаження action: `shell` обов'язковий.

3. Користувач не вказав `required` вхід.

*Міркування:* runner запустить action з порожнім рядком. Перевіряти треба самим.

## 11. Типові помилки

| Помилка | Чому так | Як правильно |
|---|---|---|
| `Cannot find module` | залежності не зібрано | bundle у `dist` |
| `dist` не відповідає `src` | забули зібрати | перевірка `git diff --exit-code` |
| Docker action на Windows | лише Linux | JavaScript |
| `Can't find 'action.yml'` | немає checkout | checkout або `$/` |
| Шлях до свого файла в composite | поточна папка — проєкт | `"$GITHUB_ACTION_PATH/file.sh"` |
| Старий `node20` | вимикають | `node24` |

## 12. Задачі

### Рівень 1

1. Який файл описує action?
2. Як JavaScript action отримує вхід `path`?
3. Який вид працює лише на Linux?
4. Чи робить runner `npm install` для action?
5. Де виконується `post`?

### Рівень 2

6. Composite `greet` з входом `name`, без ін'єкції.
7. Як у composite звернутися до свого скрипта `run.sh`?
8. Який вид обрати: встановити CLI й додати в `PATH` на трьох системах?
9. Чому `image: Dockerfile` повільний для спільної action?
10. Перевірте в тесті, що action падає на поганому вході.

### Рівень 3

11. Action створює тимчасову базу й має її видалити завжди. Який вид і чому?
12. Перейменувати вхід `token` на `github-token`, не зламавши користувачів.
13. Доведіть, що `dist/index.js` зібрано з `src`.
14. Action коментує PR, після десяти комітів — десять коментарів. Виправте.
15. Коли власна action гірша за скрипт у репозиторії?

## Відповіді

1. `action.yml`.
2. Зі змінної `INPUT_PATH`.
3. Docker.
4. Ні.
5. Наприкінці job, у порядку, зворотному до запуску.
6. `runs: using: composite`, крок: `shell: bash`, `env: NAME: ${{ inputs.name }}`, `run: echo "Hello, $NAME"`.
7. `"$GITHUB_ACTION_PATH/run.sh"`.
8. JavaScript: однаковий код для всіх систем і є tool cache.
9. Образ збирається в кожному job; публікують готовий.
10. `continue-on-error: true` на кроці з `id`, далі перевірити `steps.<id>.outcome == 'failure'`.
11. JavaScript із `post` і `post-if: always()`; ідентифікатор — через `$GITHUB_STATE`.
12. Додати новий вхід, старий лишити з `deprecationMessage`, читати новий, а за відсутності — старий; видалити в наступній MAJOR.
13. CI збирає з нуля й виконує `git diff --exit-code dist`; версію збирача зафіксовано lock-файлом.
14. Шукати свій коментар за прихованою позначкою `<!-- size-limit -->` і оновлювати його.
15. Коли користувач один: скрипт простіший, запускається локально й не потребує версій.
