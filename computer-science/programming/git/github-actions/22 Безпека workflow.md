# Безпека workflow

Workflow — програма, яка має ваші секрети, право писати в репозиторій і доступ до продакшну, а запустити її може незнайомець, відкривши pull request. Майже всі гучні інциденти з Actions зводяться до трьох помилок: чужий текст став кодом, чужий код отримав ваші права, чужа залежність змінилася без вашого відома.

Пов'язані нотатки: [[20 Секрети в GitHub Actions]], [[21 GITHUB_TOKEN і permissions]], [[13 Готові actions та їх версії]], [[03 Події запуску workflow]], [[28 Self-hosted runners]], [[GitHub Actions — зміст]].

---

## 1. Модель загроз

| Хто | Що контролює | Чого прагне |
|---|---|---|
| Будь-хто в інтернеті | назву PR, гілки, текст issue й коментаря, код у fork | секрети, запис у репозиторій |
| Автор залежності | код `npm`-пакета, action, образу | те саме, у тисяч проєктів одразу |
| Учасник із правом писати | гілки, workflow у них | продакшн без схвалення |

Запитання до кожного workflow: **чиї дані сюди входять і які права тут є?** Небезпечне лише поєднання чужих даних із правами.

## 2. Ін'єкція: текст, що став кодом

`.github/workflows/title.yml`:

```yaml
name: Title
on:
  workflow_dispatch:
    inputs:
      title:
        type: string

jobs:
  vulnerable:
    runs-on: ubuntu-latest
    steps:
      - run: echo "Checking ${{ inputs.title }}"
  safe:
    runs-on: ubuntu-latest
    steps:
      - run: echo "Checking $TITLE"
        env:
          TITLE: ${{ inputs.title }}
```

```text
safe       | Checking Fix cart";echo "injected
vulnerable | Checking Fix cart
vulnerable | injected
```

### Ключовий приклад: чому лапки не рятують

1. **Через два етапи.** Спершу Actions **вклеює** текст, потім Bash **читає** результат. Скрипт стає `echo "Checking Fix cart";echo "injected"`. Лапки в назві закрили ваші.
2. **Через аналогію з SQL.** `"SELECT … '" + name + "'"` — та сама помилка. Рішення те саме: не склеювати, а передати параметром. Параметр тут — змінна середовища.
3. **Через екранування.** Можна спробувати вирізати лапки, `$`, зворотні апострофи, переноси… і забути один символ. Змінна не потребує екранування: Bash не розбирає її вміст як код.

**Урок:** у `run` — жодного `${{ }}` із даними, які пише інша людина. Лише `env` і `"$NAME"`.

Поля, які контролює сторонній:

```text
github.event.issue.title / body
github.event.pull_request.title / body
github.event.pull_request.head.ref        github.head_ref
github.event.comment.body
github.event.review.body
github.event.commits.*.message            github.event.head_commit.message
github.event.commits.*.author.name / email
```

Назва гілки теж може містити `$(…)`, лапки й крапку з комою. Безпечні за природою: номер PR, `github.sha`, `github.repository`, `github.run_id`.

Та сама вклейка небезпечна в `actions/github-script` (це JavaScript): замість `${{ }}` там `process.env.TITLE` або `context.payload`.

## 3. Pwn request: чужий код із вашими правами

```text
pull_request          код із PR + читання, без секретів          → безпечно
pull_request_target   код з main + запис і секрети               → безпечно, поки код PR не виконують
pull_request_target + checkout коду PR + npm ci/test/build       → незнайомець має все
```

Виконанням вважається не лише `npm test`: `npm ci` запускає `postinstall`, `make` читає `Makefile`, лінтер — свій конфіг-файл, `pip install .` — `setup.py`. Усе це файли з PR.

GitHub закрив найгрубіші двері: у публічних репозиторіях подія типово заблокована, `actions/checkout` v7 відмовляється брати код fork у привілейованому запуску. Обхід існує (`allow-unsafe-pr-checkout: true`), і назва каже все сама.

Безпечна заміна — **поділ на два workflow**:

`.github/workflows/pr-test.yml`:

```yaml
name: PR test
on: pull_request

permissions:
  contents: read

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with:
          persist-credentials: false
      - run: npm ci && npm test
      - if: ${{ !cancelled() }}
        env:
          PR: ${{ github.event.pull_request.number }}
        run: mkdir -p out && echo "$PR" > out/pr.txt
      - if: ${{ !cancelled() }}
        uses: actions/upload-artifact@v7
        with:
          name: result
          path: out/
```

`.github/workflows/pr-comment.yml`:

```yaml
name: PR comment
on:
  workflow_run:
    workflows: [PR test]
    types: [completed]

permissions:
  actions: read
  pull-requests: write

jobs:
  comment:
    if: github.event.workflow_run.event == 'pull_request'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/download-artifact@v8
        with:
          name: result
          run-id: ${{ github.event.workflow_run.id }}
          github-token: ${{ github.token }}
          path: ${{ runner.temp }}/result
      - env:
          GH_TOKEN: ${{ github.token }}
          CONCLUSION: ${{ github.event.workflow_run.conclusion }}
        run: |
          pr=$(head -c 10 "$RUNNER_TEMP/result/pr.txt")
          [[ "$pr" =~ ^[0-9]+$ ]] || { echo "::error::bad PR number"; exit 1; }
          gh pr comment "$pr" --repo "$GITHUB_REPOSITORY" --body "Tests: $CONCLUSION"
```

Перший виконує чужий код без прав. Другий має права, але чужого коду не виконує і навіть номер PR перевіряє: артефакт створив незнайомець.

## 4. Залежності

- **Actions**: повний хеш або lockfile ([[13 Готові actions та їх версії]]).
- **Пакети**: `npm ci`, lock-файл, `--ignore-scripts`, затримка на нові версії.
- **Скрипти з мережі**: `curl … | sh` виконує те, що сервер віддасть цього разу. Завантажити, звірити `sha256sum`, тоді виконати.
- **Образи**: за digest.
- **Розділення jobs**: збирання із сотнями залежностей — в одному job без секретів, публікація готового артефакту — в іншому з секретами й двома кроками.

Останнє — найдієвіше: шкідливий `postinstall` не вкраде токен публікації, якого на його машині немає.

## 5. Чеклист для кожного файла

1. `permissions` на workflow — `contents: read` або `{}`; `write` лише на job.
2. Жодного `${{ }}` з чужими даними в `run` і `script`.
3. Сторонні actions — за хешем.
4. `persist-credentials: false`, якщо не пушимо.
5. Немає `pull_request_target` без письмового обґрунтування.
6. Секрети — на кроці, продакшн — в environment.
7. `timeout-minutes` усюди.
8. Реліз без кешу (`cache-mode: none`).
9. `.github/workflows/` у `CODEOWNERS`.

## 6. Автоматична перевірка

`zizmor` читає workflow і знаходить ці помилки. `.github/workflows/risky.yml`:

```yaml
name: Risky
on:
  pull_request_target:

jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with:
          ref: ${{ github.event.pull_request.head.sha }}
      - run: echo "${{ github.event.pull_request.title }}"
      - uses: some-org/some-action@main
```

```bash
env -u GH_TOKEN -u GITHUB_TOKEN zizmor --offline --no-progress --format plain .github/workflows/risky.yml 2>/dev/null | grep -E '^(error|warning)|findings'
```

```text
warning[excessive-permissions]: overly broad permissions
error[dangerous-triggers]: use of fundamentally insecure workflow trigger
error[template-injection]: code injection via template expansion
error[unpinned-uses]: unpinned action reference
error[unpinned-uses]: unpinned action reference
9 findings (3 suppressed, 2 unsafe fixes): 0 informational, 1 low, 1 medium, 4 high
```

`actionlint` теж ловить ін'єкції та друкарські помилки. Обидва ставлять обов'язковою перевіркою на зміни в `.github/`. Для GitHub-репозиторіїв є ще сканування CodeQL з мовою `actions`.

## 7. Налаштування організації

| Налаштування | Проти чого |
|---|---|
| типовий токен — лише читання | забутий `permissions` |
| дозволені лише обрані actions, повний хеш або lockfile | підміна залежності |
| схвалення запусків для сторонніх учасників | майнінг і розвідка через fork |
| policies на події й акторів | `pull_request_target`, запуск ким завгодно |
| rulesets для `main` | прямий push |
| заборона self-hosted для публічних репозиторіїв | чужий код у вашій мережі |

## 8. Якщо зламали

1. Вимкнути workflow (`gh workflow disable`), скасувати запуски.
2. Відкликати **всі** секрети, доступні тому job, а не лише «підозрілий».
3. Перевірити, що зробив токен: нові коміти, теги, релізи, workflow, ключі deploy.
4. Знищити й перевстановити self-hosted runner.
5. Випустити чисті версії артефактів, повідомити користувачів.
6. Записати розбір без пошуку винних.

## 9. Кілька способів зрозуміти

- **Кордон довіри.** Проведіть лінію між «пише будь-хто» й «пише команда». Усе, що її перетинає, — дані, ніколи не команди.
- **Правило двох.** Недовірені дані, виконання коду, привілеї: можна поєднати будь-які два, але не три.
- **Вахтер і гість.** `pull_request_target` — вахтер із ключами. Він може записати ім'я гостя в журнал, але не повинен виконувати записку, яку гість йому передав.

## 10. Передбачте

1. `if: contains(github.event.comment.body, '/deploy')` і далі deploy. Хто може викласти?

*Міркування:* будь-хто, хто вміє коментувати. Потрібна перевірка `github.event.comment.author_association` або прав автора.

2. `run: git checkout ${{ github.head_ref }}` у звичайному `pull_request`.

*Міркування:* ін'єкція є, але без секретів і запису шкода мала. Все одно виправити: завтра хтось додасть секрет.

3. Checkout `main` у `pull_request_target`, потім `npm ci`.

*Міркування:* безпечно: код свій. Небезпечним його робить `ref` із PR.

## 11. Типові помилки

| Помилка | Чому так | Як правильно |
|---|---|---|
| `"${{ github.event.issue.title }}"` у `run` | вклейка до Bash | `env` |
| `pull_request_target`, «бо не вистачало прав» | чужий код із секретами | два workflow |
| Токен публікації в job із `npm ci` | його бачать скрипти | окремий job |
| `curl … \| bash` | вміст змінний | контрольна сума |
| Довіра до артефакту з PR | створив незнайомець | перевірка формату |
| `github.actor` як захист | той, хто діяв останнім | автор PR, `author_association` |

## 12. Задачі

### Рівень 1

1. Яке поле безпечніше в `run`: `github.sha` чи `github.head_ref`?
2. Чому `pull_request` із fork не має секретів?
3. Який інструмент знаходить небезпечні workflow?
4. Що робить `persist-credentials: false`?
5. Чому `npm ci` — це виконання коду?

### Рівень 2

6. Виправте: `run: ./notify.sh "${{ github.event.comment.body }}"`.
7. Виправте в `github-script`: `` const t = `${{ github.event.issue.title }}` ``.
8. Права для workflow, що лише запускає лінтер.
9. Поділіть публікацію пакета на два jobs і поясніть виграш.
10. Команда `/deploy` у коментарі: яку перевірку додати?

### Рівень 3

11. Workflow `issue_comment` завантажує PR і ганяє бенчмарк. Назвіть загрозу й безпечну схему.
12. Застосуйте «правило двох» до `pr-test.yml` і `pr-comment.yml`.
13. Чому хеш action не рятує від шкідливого npm-пакета?
14. Self-hosted runner у публічному репозиторії. Чому це найгірше поєднання?
15. Ін'єкція можлива через назву гілки. Чому перевірка «лише літери» в правилах гілок не допоможе проти fork?

## Відповіді

1. `github.sha`: сорок шістнадцяткових символів.
2. Код пише стороння людина; секрети вона надрукувала б.
3. `zizmor` (частково `actionlint`, CodeQL).
4. Не залишає токен у налаштуваннях git для наступних кроків.
5. Виконує `preinstall`, `postinstall` та подібні скрипти пакетів.
6. `env: BODY: ${{ github.event.comment.body }}`, `run: ./notify.sh "$BODY"`.
7. `const t = context.payload.issue.title`.
8. `permissions: contents: read`.
9. `build` без секретів: встановлення, збирання, upload. `publish` з `id-token: write`: download і публікація. Скрипти залежностей не бачать доступу до реєстру.
10. `contains(fromJSON('["OWNER","MEMBER","COLLABORATOR"]'), github.event.comment.author_association)`, а перед викладанням — схвалення environment.
11. Подія привілейована, код чужий: крадіжка секретів, отруєння кешу. Запускати бенчмарк у `pull_request` за міткою, коментувати з `workflow_run`.
12. Перший: чужі дані + виконання, без прав. Другий: чужі дані + права, без виконання.
13. Він фіксує код action, а не пакети, які встановлює `npm ci`; для них — lock-файл і `--ignore-scripts`.
14. Незнайомець через PR виконує код на машині всередині вашої мережі, і той може лишитися там після job.
15. Правила діють у вашому репозиторії; гілку fork називає його власник.
