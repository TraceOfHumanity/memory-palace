# Синтаксис workflow

Файл workflow — це YAML, а отже, відступ у два пробіли може змінити зміст, а слово `on` мало не стати булевим значенням. Ця нотатка показує весь каркас файла, пастки YAML, які реально ламають CI, і спосіб ловити їх до push.

Пов'язані нотатки: [[01 Що таке GitHub Actions]], [[13 YAML для Docker]], [[05 Jobs, steps і залежності]], [[29 Налагодження workflow]], [[GitHub Actions — зміст]].

---

## 1. Каркас

`.github/workflows/ci.yml`:

```yaml
name: CI
run-name: ${{ github.ref_name }} by @${{ github.actor }}

on:
  push:
    branches: [main]
  pull_request:

permissions:
  contents: read

env:
  NODE_ENV: test

defaults:
  run:
    shell: bash

concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true

jobs:
  test:
    name: Unit tests
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - name: Get the code
        uses: actions/checkout@v7
      - name: Run tests
        run: npm test
```

| Ключ верхнього рівня | Призначення | Обов'язковий |
|---|---|---|
| `name` | назва у вкладці Actions; без неї показують шлях до файла | ні |
| `run-name` | назва окремого запуску, може містити вирази | ні |
| `on` | події | **так** |
| `permissions` | права токена | ні, але варто завжди |
| `env` | змінні для всіх jobs | ні |
| `defaults` | оболонка й папка для `run` | ні |
| `concurrency` | черга та скасування | ні |
| `cache-mode` | доступ до кешу: `read`, `write`, `write-only`, `none` | ні |
| `jobs` | робота | **так** |

Мінімальний правильний workflow — `on` і `jobs` з одним job, у якому є `runs-on` і `steps`.

## 2. Job зсередини

```yaml
jobs:
  build:
    name: Build
    needs: []
    if: github.event_name == 'push'
    runs-on: ubuntu-latest
    environment: staging
    permissions:
      contents: read
    outputs:
      version: ${{ steps.v.outputs.version }}
    strategy:
      matrix:
        node: [22, 24]
    env:
      CI_NODE: ${{ matrix.node }}
    timeout-minutes: 15
    continue-on-error: false
    container: node:24-alpine
    services:
      db:
        image: postgres:18-alpine
    steps:
      - id: v
        run: echo "version=1.4.0" >> "$GITHUB_OUTPUT"
```

`build` — **ідентифікатор** job: літери, цифри, `-`, `_`, починається з літери або `_`. За ним на job посилаються в `needs`. `name` — лише підпис на екрані. Перейменування `name` не зламає `needs`, але зламає обов'язкову перевірку в налаштуваннях гілки: там записано саме підпис.

Крок має або `run`, або `uses`, ніколи обидва. Решта ключів кроку: `id`, `name`, `if`, `env`, `with`, `shell`, `working-directory`, `timeout-minutes`, `continue-on-error`.

## 3. Рядки в YAML

```yaml
steps:
  - run: npm test
  - run: |
      npm ci
      npm test
  - run: >
      docker run --rm
      -e NODE_ENV=test
      shop:test
```

- `|` зберігає переноси: кожен рядок — окрема команда скрипта.
- `>` склеює рядки пробілами: одна довга команда.
- `|-` і `>-` ще й прибирають останній перенос. Важливо, коли значення йде не в оболонку, а в `if` чи назву.

`.github/workflows/strings.yml`:

```yaml
name: Strings
on: push

jobs:
  show:
    runs-on: ubuntu-latest
    steps:
      - run: |
          echo one
          echo two
      - run: >
          echo one
          two
          three
```

```text
one
two
one two three
```

## 4. Пастки типів

YAML сам вирішує, що таке число, булеве значення чи рядок. Звідси знамениті сюрпризи:

| Написано | YAML розуміє | Наслідок |
|---|---|---|
| `node: 22.10` | число 22.1 | встановиться не та версія |
| `python: 3.10` | число 3.1 | «версію 3.1 не знайдено» |
| `version: 1.0` | число 1 | назва артефакту без `.0` |
| `sha: 0123456` | число або рядок, залежно від парсера | втрачений нуль |
| `on: push` | у старому YAML 1.1 `on` — це `true` | сторонні інструменти бачать ключ `true`; GitHub розуміє правильно |
| `if: !cancelled()` | `!` починає тег YAML | помилка розбору |
| `name: Deploy: prod` | двокрапка з пробілом — новий ключ | помилка розбору |
| `run: echo "a: b"` | те саме | треба лапки навколо всього або `\|` |

### Ключовий приклад: Python 3.10

`.github/workflows/versions.yml`:

```yaml
name: Versions
on: push

jobs:
  bare:
    strategy:
      matrix:
        python: [3.9, 3.10]
    runs-on: ubuntu-latest
    steps:
      - run: echo "python ${{ matrix.python }}"
  quoted:
    strategy:
      matrix:
        python: ['3.9', '3.10']
    runs-on: ubuntu-latest
    steps:
      - run: echo "python ${{ matrix.python }}"
```

```text
bare-1   | python 3.9
bare-2   | python 3.1
quoted-1 | python 3.9
quoted-2 | python 3.10
```

1. **Через типи.** `3.10` без лапок — десятковий дріб, а `3.10` і `3.1` — те саме число. Нуль зник ще до того, як Actions побачив значення.
2. **Через зміст.** Версія — не число: `3.10` більша за `3.9`, хоча 3.1 менше за 3.9. Те, що не додають і не множать, має бути рядком.
3. **Через перевірку.** Запитати себе: «якби я видалив кінцевий нуль, зміст зберігся б?». Ні — потрібні лапки.

**Урок:** версії завжди в лапках.

## 5. Лапки

- Без лапок — коли значення просте.
- `'одинарні'` — усе буквально; сам апостроф подвоюють: `'it''s'`.
- `"подвійні"` — працюють `\n`, `\t`; для виразів Actions незручні, бо всередині `${{ }}` рядки пишуть **лише** в одинарних.

Обов'язкові лапки, якщо значення починається з `*`, `!`, `[`, `{`, `&`, `@`, `%` або зворотної риски, містить `: ` чи ` #`:

```yaml
on:
  push:
    branches: ['*', '!wip/**']
```

## 6. Якорі YAML

Повтор усередині одного файла можна прибрати якорем: `&назва` запам'ятовує вузол, `*назва` вставляє його копію.

`.github/workflows/anchors.yml`:

```yaml
name: Anchors
on: push

jobs:
  lint:
    runs-on: ubuntu-latest
    env: &shared
      NODE_ENV: test
      LOG: quiet
    steps:
      - &checkout
        uses: actions/checkout@v7
      - run: echo "lint $NODE_ENV $LOG"
  unit:
    runs-on: ubuntu-latest
    env: *shared
    steps:
      - *checkout
      - run: echo "unit $NODE_ENV $LOG"
```

```text
lint | lint test quiet
unit | unit test quiet
```

GitHub підтримує якорі, але не злиття `<<: *shared`. Якір діє лише в межах файла; для кількох файлів потрібні [[26 Перевикористання workflow|reusable workflows або composite actions]].

## 7. Перевірка до push

Помилка в YAML коштує кола «коміт → push → чекати → червоне». `actionlint` знаходить її за частку секунди, а якщо встановлено `shellcheck`, то перевіряє ще й скрипти в `run`.

`.github/workflows/broken.yml`:

```yaml
name: Broken
on: push

jobs:
  test:
    runs-on: ubuntu-lates
    needs: biuld
    steps:
      - run: echo ${{ github.reff }}
      - uses: actions/checkout
      - run: echo $FILES
        with:
          path: x
```

```bash
actionlint -no-color -oneline .github/workflows/broken.yml | sed 's|.*broken.yml:||' | cut -c1-96
```

```text
5:3: job "test" needs job "biuld" which does not exist in this workflow [job-needs]
6:14: label "ubuntu-lates" is unknown. available labels are "windows-latest", "windows-latest-8-
9:23: property "reff" is not defined in object type {action: string; action_path: string; action
10:15: specifying action "actions/checkout" in invalid format because ref is missing. available 
11:9: shellcheck reported issue in this script: SC2086:info:1:6: Double quote to prevent globbin
12:9: unexpected key "with" for step to run shell command. expected one of "continue-on-error", 
```

Шість проблем знайдено без жодного запуску. Редактори теж уміють це: у VS Code розширення **GitHub Actions** підкреслює помилки й підказує ключі.

Лінтер може відставати від GitHub: `actionlint` 1.7.12 ще не знає `background`, `parallel`, `cache-mode` і посилань `$/…` та називає їх помилками. Якщо ключ є в документації GitHub, вірте їй.

Файл із синтаксичною помилкою GitHub показує як невдалий запуск без жодного job. Якщо запуску немає **зовсім**, помилка не в синтаксисі, а в події чи фільтрі.

## 8. Коментарі й порядок

Коментар починається з `#`. Порядок ключів верхнього рівня не має значення, порядок jobs — теж: черговість задає `needs`. А от порядок **кроків** — це порядок виконання.

Межа розміру одного файла — 500 КБ, одного `run` — 21 000 символів. Якщо скрипт у `run` довший за 15–20 рядків, його місце у файлі `scripts/…sh`: там працюють підсвітка, `shellcheck` і локальний запуск.

## 9. Кілька способів зрозуміти

- **Дерево.** `on` і `jobs` — дві гілки. Ключ належить тому, під ким стоїть з більшим відступом. Помилка відступу переносить ключ до іншого батька.
- **JSON.** Будь-який YAML — це JSON з меншою кількістю дужок. Незрозумілий фрагмент подумки перепишіть у JSON: список — `[]`, пари — `{}`.
- **Анкета.** GitHub має схему: які поля дозволено на якому рівні. `actionlint` звіряє вашу анкету зі схемою.

## 10. Передбачте

1. `env` написано на одному рівні з `jobs`. Кому доступні змінні?

*Міркування:* усім jobs. Рівень ключа визначає область дії.

2. У кроці і `run`, і `uses`. Що станеться?

*Міркування:* файл не пройде перевірку, не запуститься жоден job, навіть правильні.

3. `runs-on: ubuntu-lates` (друкарська помилка), лінтера немає. Що побачите?

*Міркування:* синтаксис правильний, бо мітка може бути будь-якою. Job чекатиме в черзі на runner з такою міткою, якого не існує.

## 11. Типові помилки

| Помилка | Чому так | Як правильно |
|---|---|---|
| Табуляція у відступі | YAML забороняє табуляцію | два пробіли |
| `node-version: 22.10` | число втрачає нуль | `'22.10'` |
| `run: echo "x: y"` без захисту | `: ` починає ключ | блок `\|` |
| `if: !failure()` | `!` — тег YAML | `if: ${{ !failure() }}` |
| `steps` з відступом рівня `jobs` | ключ потрапив до іншого батька | перевірити дерево |
| `branches: main, dev` | це один рядок `main, dev` | `[main, dev]` |

## 12. Задачі

### Рівень 1

1. Які два ключі верхнього рівня обов'язкові?
2. Чим `|` відрізняється від `>`?
3. Чому `3.10` треба брати в лапки?
4. Що важливіше для `needs`: `name` чи ідентифікатор job?
5. Яка різниця між `name` і `run-name`?

### Рівень 2

6. Виправте: `if: !cancelled()`.
7. Перепишіть у JSON: `on: {push: {branches: [main, dev]}}` з блочного запису.
8. Workflow не з'явився у вкладці Actions зовсім. Чи це синтаксична помилка?
9. Чому перейменування `name` у job може заблокувати всі pull requests?
10. Як записати `run`, що друкує `status: ok`?

### Рівень 3

11. Є однаковий список із п'яти кроків у двох jobs одного файла. Два способи прибрати повтор.
12. `branches: [release/v[0-9]]` не розбирається. Чому і як виправити?
13. Чому job з міткою, якої не існує, не падає одразу?
14. Знайдіть пастку: `env: { DEBUG: yes, PORT: 08 }`.
15. Скрипт у `run` виріс до 60 рядків. Назвіть три переваги винесення у файл.

## Відповіді

1. `on` і `jobs`.
2. `|` зберігає переноси рядків, `>` замінює їх пробілами.
3. Без лапок це дріб 3.1.
4. Ідентифікатор. `name` — лише підпис.
5. `name` — назва workflow, `run-name` — назва конкретного запуску, може залежати від події.
6. `if: ${{ !cancelled() }}`.
7. `{"on":{"push":{"branches":["main","dev"]}}}`.
8. Швидше ні: синтаксична помилка дає невдалий запуск. Відсутність запуску — неправильна папка, подія або фільтр.
9. У правилах гілки обов'язкова перевірка записана за назвою. Старої назви більше ніхто не надішле, і pull request чекатиме вічно.
10. `run: |` і з нового рядка `echo "status: ok"`; або все значення в одинарних лапках: `run: 'echo "status: ok"'`.
11. Якір YAML на списку кроків або composite action у цьому ж репозиторії.
12. У потоковому списку `[` і `]` — службові. Потрібні лапки: `[ 'release/v[0-9]' ]`.
13. Мітку може отримати self-hosted runner, який підключиться пізніше. GitHub чекає його до 24 годин.
14. `yes` у частини парсерів — `true`, `08` — число або рядок залежно від версії YAML. Обидва значення варто взяти в лапки.
15. Його можна запустити локально, перевіряти `shellcheck` і бачити осмислену різницю в git; до того ж зникає ризик підстановки `${{ }}` у текст скрипта.
