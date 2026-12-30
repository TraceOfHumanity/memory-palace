# Команди run і оболонки

`run` виглядає як термінал, але поводиться інакше: рядок, після якого термінал мовчки пішов би далі, тут валить увесь job, а помилка всередині конвеєра `|` може, навпаки, лишитися непоміченою. Усе вирішують два прапорці, які GitHub ставить за вас.

Пов'язані нотатки: [[Bash — зміст]], [[06 Runners і середовище виконання]], [[10 Змінні в GitHub Actions]], [[22 Безпека workflow]], [[GitHub Actions — зміст]].

---

## 1. Що насправді виконується

Runner бере текст із `run`, підставляє вирази `${{ }}`, записує у тимчасовий файл і запускає його оболонкою:

| `shell` | Команда | Де |
|---|---|---|
| не вказано | `bash -e {0}` | Linux, macOS |
| `bash` | `bash --noprofile --norc -eo pipefail {0}` | усюди |
| `sh` | `sh -e {0}` | Linux, macOS |
| `pwsh` | `pwsh -command ". '{0}'"` | усюди; типова на Windows |
| `powershell`, `cmd` | старі оболонки | Windows |
| `python` | `python {0}` | усюди |

Зверніть увагу: «не вказано» і `bash` — **різні** команди. Друга має `pipefail`.

- `-e` — зупинитися на першій команді з ненульовим кодом;
- `-o pipefail` — конвеєр невдалий, якщо впала **будь-яка** його частина, а не лише остання.

### Ключовий приклад: тести впали, job зелений

`.github/workflows/pipe.yml`:

```yaml
name: Pipe
on: push

jobs:
  default:
    runs-on: ubuntu-latest
    steps:
      - run: sh -c 'echo "2 tests failed"; exit 1' | tee report.txt
      - run: echo "deploying"
  bash:
    runs-on: ubuntu-latest
    steps:
      - run: sh -c 'echo "2 tests failed"; exit 1' | tee report.txt
        shell: bash
      - run: echo "deploying"
```

```text
bash    | 2 tests failed
bash    | ✗ sh -c 'echo "2 tests failed"; exit 1' | tee report.txt
bash    | → failure
default | 2 tests failed
default | ✓ sh -c 'echo "2 tests failed"; exit 1' | tee report.txt
default | deploying
default | ✓ echo "deploying"
default | → success
```

Перший job викладає зламаний код.

1. **Через коди виходу.** Код конвеєра — це код останньої команди, `tee`, а вона впоралася. Код тестів загубився.
2. **Через прапорці.** Без `shell` GitHub запускає `bash -e`. `-e` дивиться на код конвеєра в цілому, а той 0. `pipefail` робить кодом конвеєра код частини, що впала.
3. **Через експеримент.** `false | true; echo $?` друкує 0. Після `set -o pipefail` — 1.

**Урок:** ставте `defaults: run: shell: bash` на рівні workflow. Один рядок назавжди закриває цей клас помилок.

```yaml
defaults:
  run:
    shell: bash
```

## 2. Де -e не допоможе

`.github/workflows/errexit.yml`:

```yaml
name: Errexit
on: push
defaults:
  run:
    shell: bash

jobs:
  demo:
    runs-on: ubuntu-latest
    steps:
      - name: condition
        run: |
          if grep -q token /etc/hostname; then echo yes; else echo "no match, still alive"; fi
      - name: or-true
        run: |
          grep token /etc/hostname || true
          echo "still alive"
      - name: export hides the code
        run: |
          export VERSION=$(cat no-such-file)
          echo "version is [$VERSION]"
      - name: separate assignment
        run: |
          VERSION=$(cat no-such-file)
          echo "never printed"
```

```text
no match, still alive
✓ condition
still alive
✓ or-true
cat: no-such-file: No such file or directory
version is []
✓ export hides the code
cat: no-such-file: No such file or directory
✗ separate assignment
```

- Команда в `if`, після `!`, зліва від `||` чи `&&` не зупиняє скрипт: її код **перевіряють**.
- `export X=$(…)` і `local X=$(…)` повертають код `export`, а він завжди 0. Присвоєння й `export` — окремими рядками.
- `grep`, який нічого не знайшов, повертає 1. Це не помилка, але `-e` так не вважає; звідси `|| true`.

Для складнішого скрипта почніть із `set -euo pipefail`: `-u` ще й ловить невизначені змінні.

## 3. Кроки — окремі процеси

Між кроками **не** переходять: `cd`, змінні, `alias`, функції, `source venv/bin/activate`. Переходять: файли, запущені фонові процеси, `$GITHUB_ENV` і `$GITHUB_PATH` ([[10 Змінні в GitHub Actions]]).

`.github/workflows/dirs.yml`:

```yaml
name: Dirs
on: push

jobs:
  demo:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - run: cd src && ls
      - run: ls
      - run: ls
        working-directory: test
```

```text
✓ actions/checkout@v7
price.js
server.js
✓ cd src && ls
package-lock.json
package.json
src
test
✓ ls
price.test.js
✓ ls
```

`working-directory` працює лише для `run`; на `uses` не впливає.

## 4. Підставлення виразів

`${{ }}` замінюється **до** запуску оболонки, як текст. Bash бачить уже готовий рядок.

`.github/workflows/quote.yml`:

```yaml
name: Quote
on:
  workflow_dispatch:
    inputs:
      title:
        type: string

jobs:
  demo:
    runs-on: ubuntu-latest
    steps:
      - name: pasted
        run: echo "Title is ${{ inputs.title }}"
      - name: passed
        run: echo "Title is $TITLE"
        env:
          TITLE: ${{ inputs.title }}
```

```text
Title is root
Title is $(whoami)
```

У першому кроці назва **виконалася** як команда. У другому — надрукована як текст. Якщо назву pull request пише стороння людина, перший варіант — діра в безпеці, яку розбирає [[22 Безпека workflow]]. Правило просте: значення, яке контролюєте не ви, передавайте через `env` і беріть змінну в подвійні лапки.

## 5. Python, Node і власна оболонка

```yaml
steps:
  - shell: python
    run: |
      import json, os
      event = json.load(open(os.environ['GITHUB_EVENT_PATH']))
      print(list(event))
  - shell: node {0}
    run: |
      const pkg = require(process.cwd() + '/package.json');
      console.log(pkg.version);
```

`{0}` — місце для шляху до тимчасового файла. Так підключають будь-що: `shell: perl {0}`, `shell: bash -x {0}` (показувати кожну команду).

## 6. Windows

Типова оболонка — PowerShell. `$HOME`, `&&` і `ls -la` можуть спрацювати не так, як ви звикли, `export` не існує, а продовження рядка — зворотний апостроф.

| Bash | PowerShell |
|---|---|
| `echo "a=b" >> "$GITHUB_ENV"` | `"a=b" >> $env:GITHUB_ENV` |
| `$TITLE` | `$env:TITLE` |
| `\` | `` ` `` |
| `rm -rf dist` | `Remove-Item -Recurse -Force dist` |

Для matrix із кількома системами поставте `shell: bash`: на Windows є Git Bash, і скрипт буде один.

## 7. Довгі скрипти

- До 5 рядків — у `run`.
- Більше — у файл `scripts/build.sh`: його перевіряє `shellcheck`, можна запустити локально й видно в git.
- Файлу потрібне право на виконання: `git update-index --chmod=+x scripts/build.sh`. Інакше — `Permission denied`, код 126. Або `bash scripts/build.sh`.

Коди, які варто пам'ятати: 126 — немає права виконувати, 127 — команди не знайдено, 137 — процес убито (зазвичай через пам'ять), 143 — зупинено сигналом `SIGTERM`.

## 8. Команди, що чекають

Клавіатури в runner немає. Програма, що питає `Continue? [y/N]`, або впаде, або висітиме до тайм-ауту. Допомагають `-y`, `--yes`, `--non-interactive`, `DEBIAN_FRONTEND=noninteractive`. GitHub встановлює `CI=true`: більшість інструментів за нею самі вимикають питання й кольори, а `npm` та Jest змінюють поведінку на суворішу.

Тимчасові збої мережі лікує повтор:

```yaml
steps:
  - run: |
      for i in 1 2 3; do
        curl -fsS https://example.com/health && exit 0
        sleep $((i * 5))
      done
      exit 1
```

`curl` без `-f` повертає 0 навіть на відповідь 500. У CI `-f` обов'язковий.

## 9. Кілька способів зрозуміти

- **Файл, а не термінал.** `run` — тіло скрипта `step.sh`. Усе, що ви знаєте про скрипти, діє; усе, що про інтерактивний термінал, — ні. Тому не працюють `alias` і `~/.bashrc`.
- **Шаблонізатор попереду.** Спершу Actions підставляє `${{ }}`, потім Bash розкриває `$VAR`. Два різні етапи, дві різні мови.
- **Код виходу — єдиний голос.** Runner не читає «ERROR» у виводі. Програма, що надрукувала помилку й повернула 0, успішна.

## 10. Передбачте

1. `run: npm test ; echo done` — тести впали. Колір?

*Міркування:* червоний: `-e` зупинить на `npm test`, `done` не з'явиться. А от `npm test || echo failed` буде зеленим.

2. `run: cat list.txt | wc -l`, файла немає, `shell` не вказано.

*Міркування:* зелений, надрукує `0`. Помилка `cat` загубилася в конвеєрі.

3. Крок 1: `source venv/bin/activate`. Крок 2: `python -m pytest`. Який Python?

*Міркування:* системний. Активація — це зміна змінних процесу, а процес закінчився.

## 11. Типові помилки

| Помилка | Чому так | Як правильно |
|---|---|---|
| Зелений job при невдалих тестах | конвеєр без `pipefail` | `shell: bash` |
| `grep` валить крок | немає збігу — код 1 | `\|\| true` або `if` |
| `Permission denied` на скрипті | git не зберіг право | `git update-index --chmod=+x` |
| `curl` «успішний» при 500 | без `-f` | `curl -fsS` |
| Крок висить | програма чекає відповіді | `-y`, `CI=true`, `timeout-minutes` |
| `${{ }}` з чужим текстом у `run` | підставляється як код | через `env` |

## 12. Задачі

### Рівень 1

1. Яка різниця між відсутнім `shell` і `shell: bash`?
2. Що робить `-e`?
3. Чи збережеться `cd` у наступному кроці?
4. Що означає код 127?
5. Яка типова оболонка на Windows?

### Рівень 2

6. Чому `export V=$(git describe)` приховує помилку? Виправте.
7. Напишіть крок, який рахує збіги `TODO` в `src/` і не падає, коли їх немає.
8. Коли `${{ }}` замінюється: до чи після запуску Bash?
9. Чому `alias ll='ls -la'` у `run` не спрацює навіть у тому самому кроці?
10. Навіщо `curl -f`?

### Рівень 3

11. `run: ./test.sh | grep -v DEBUG` зі `shell: bash`. Тести успішні, але всі рядки містять DEBUG. Результат?
12. Перепишіть: `run: if [ "${{ github.head_ref }}" = "main" ]; then …`.
13. Скрипт має виконати очищення навіть після помилки. Як це зробити в межах одного `run`?
14. Чому `set +e` на початку `run` — погана ідея, і чим замінити?
15. Крок `run: npm run build` завершується кодом 143. Що сталося?

## Відповіді

1. З `shell: bash` додається `pipefail` і не читаються файли профілю.
2. Зупиняє скрипт на першій команді з ненульовим кодом.
3. Ні.
4. Команди не знайдено.
5. PowerShell (`pwsh`).
6. `export` повертає 0 незалежно від команди всередині. `V=$(git describe)`, наступним рядком `export V`.
7. `grep -r TODO src/ | wc -l || true` зі `shell: bash`; або `{ grep -r TODO src/ || true; } | wc -l`, де решту помилок конвеєра видно.
8. До. Bash отримує готовий текст.
9. У неінтерактивному режимі Bash не розкриває псевдоніми.
10. Щоб відповіді 4xx і 5xx давали ненульовий код.
11. Провал: `grep -v` нічого не вивів і повернув 1. Потрібне `{ grep -v DEBUG || true; }`.
12. `env: HEAD: ${{ github.head_ref }}` і `if [ "$HEAD" = "main" ]`: назву гілки обирає автор PR.
13. `trap 'rm -rf tmp' EXIT` на початку скрипта.
14. Усі помилки стануть невидимими. Краще позначити одну команду: `cmd || code=$?` і перевірити `code`.
15. Процес зупинили сигналом `SIGTERM`: скасування запуску, тайм-аут або зупинка машини.
