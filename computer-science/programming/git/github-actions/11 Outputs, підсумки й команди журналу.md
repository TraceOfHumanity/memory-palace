# Outputs, підсумки й команди журналу

Один job обчислив версію, інший має її використати. Машини різні, спільного диска немає. Для коротких значень є outputs, для людей — підсумок запуску, для помилок — анотації просто в рядку коду. Усе це звичайний `echo` в потрібне місце.

Пов'язані нотатки: [[10 Змінні в GitHub Actions]], [[05 Jobs, steps і залежності]], [[12 Matrix — багато варіантів одного job]], [[15 Артефакти workflow]], [[GitHub Actions — зміст]].

---

## 1. Output кроку

Крок з `id` пише `ім'я=значення` у файл `$GITHUB_OUTPUT`. Читають його через `steps.<id>.outputs.<ім'я>`.

`.github/workflows/outs.yml`:

```yaml
name: Outs
on: push

jobs:
  version:
    runs-on: ubuntu-latest
    outputs:
      number: ${{ steps.read.outputs.number }}
      services: ${{ steps.read.outputs.services }}
    steps:
      - uses: actions/checkout@v7
      - id: read
        run: |
          echo "number=$(jq -r .version package.json)" >> "$GITHUB_OUTPUT"
          echo 'services=["web","api"]' >> "$GITHUB_OUTPUT"
      - run: echo "step sees $N"
        env:
          N: ${{ steps.read.outputs.number }}

  build:
    needs: version
    runs-on: ubuntu-latest
    strategy:
      matrix:
        service: ${{ fromJSON(needs.version.outputs.services) }}
    steps:
      - run: echo "building $SERVICE $NUMBER"
        env:
          SERVICE: ${{ matrix.service }}
          NUMBER: ${{ needs.version.outputs.number }}
```

```text
build-1 | building web 1.4.0
build-2 | building api 1.4.0
version | step sees 1.4.0
```

Шлях значення складається з трьох ланок, і забути можна кожну:

```text
echo "number=…" >> $GITHUB_OUTPUT     крок із id: read
outputs: number: steps.read.outputs…   job version оголошує
needs: version                         job build чекає
needs.version.outputs.number           job build читає
```

Output завжди рядок. Список чи об'єкт передають як JSON **в один рядок** і розбирають `fromJSON`; `jq -c` якраз друкує JSON без переносів.

### Ключовий приклад: порожній output

`build` друкує `building web ` без версії. Де обірвалося?

1. **Пройти ланцюг.** Чи є `id` у кроці? Чи збігається він у `steps.read`? Чи оголошено `outputs` на job? Чи є `needs`? Чи однаково написано ім'я? Чотири з п'яти помилок — тут.
2. **Надрукувати на кожній межі.** `cat "$GITHUB_OUTPUT"` у кроці, `toJSON(needs)` у наступному job. Перша порожня точка — місце обриву.
3. **Прочитати попередження.** `Skip output 'number' since it may contain secret` означає: значення містить секрет, і GitHub не передав його навмисно.

**Урок:** порожній output не є помилкою для GitHub. Захищайтеся самі: `: "${NUMBER:?version is empty}"` на початку скрипта зупинить job одразу.

## 2. Багаторядкові й великі значення

```yaml
steps:
  - id: notes
    run: |
      delimiter=$(openssl rand -hex 8)
      {
        echo "text<<$delimiter"
        git log --oneline -5
        echo "$delimiter"
      } >> "$GITHUB_OUTPUT"
```

Випадковий обмежувач захищає від тексту, в якому трапиться той самий рядок.

Межі: 1 МБ на job, 50 МБ на запуск. Більше — [[15 Артефакти workflow|артефактом]].

**Output чи env?** `$GITHUB_ENV` видно всім наступним крокам неявно, як глобальну змінну. Output має ім'я й автора: видно, звідки взявся. Перевагу віддають output.

## 3. Outputs із matrix

Якщо job із matrix оголошує один output, кожна копія записує в нього своє, і залишиться значення **останньої**, що завершилася. Порядок не гарантовано. Рішення: різні імена для кожної комбінації або артефакти з назвою, що містить `matrix.*`, які збирає наступний job.

## 4. Підсумок запуску

Markdown, записаний у `$GITHUB_STEP_SUMMARY`, з'являється на сторінці запуску. Нікому не доведеться шукати результат у журналі.

`.github/workflows/summary.yml`:

```yaml
name: Summary
on: push
defaults:
  run:
    shell: bash

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - id: test
        run: node --test --test-reporter=tap | tee "$RUNNER_TEMP/report.tap" | tail -n 8
      - if: ${{ !cancelled() }}
        run: |
          passed=$(awk '/^# pass/ {print $3}' "$RUNNER_TEMP/report.tap")
          failed=$(awk '/^# fail/ {print $3}' "$RUNNER_TEMP/report.tap")
          {
            echo "### Tests"
            echo "| Passed | Failed |"
            echo "|---:|---:|"
            echo "| $passed | $failed |"
          } | tee -a "$GITHUB_STEP_SUMMARY"
```

```text
### Tests
| Passed | Failed |
|---:|---:|
| 3 | 0 |
```

До 1 МБ на крок. Підсумки всіх кроків складаються один під одним. `>` замість `>>` перезаписує лише підсумок **цього** кроку.

## 5. Команди журналу

Рядок особливого вигляду у звичайному виводі runner сприймає як команду:

| Команда | Дія |
|---|---|
| `::notice file=…,line=…::текст` | синя анотація |
| `::warning …::текст` | жовта |
| `::error …::текст` | червона |
| `::group::Назва` … `::endgroup::` | згорнутий блок |
| `::add-mask::значення` | далі друкувати `***` |
| `::debug::текст` | видно лише в режимі налагодження |

`.github/workflows/marks.yml`:

```yaml
name: Marks
on: push

jobs:
  demo:
    runs-on: ubuntu-latest
    steps:
      - name: annotate
        run: |
          echo "::error file=src/price.js,line=3,title=Rounding::Wrong rounding for 0.005"
          echo "still running"
      - name: mask
        run: |
          token=$(echo "from-vault-$((40 + 2))")
          echo "::add-mask::$token"
          echo "got $token"
```

```text
Error: Wrong rounding for 0.005
still running
✓ annotate
got ***
✓ mask
```

- `::error::` лише **малює** анотацію в коді pull request. Крок не падає; щоб упав, потрібен `exit 1`.
- Анотація з `file` і `line` показується на вкладці Files changed біля самого рядка. Багато інструментів уміють друкувати її самі (`eslint --format`, Vitest з reporter `github-actions`).
- На один крок показують до 10 анотацій кожного виду.
- `add-mask` діє лише на те, що надруковано **після** нього. Маскуйте значення раніше, ніж друкуєте.

Група ховає шумний вивід:

```yaml
steps:
  - run: |
      echo "::group::Installed packages"
      npm ls --all
      echo "::endgroup::"
```

## 6. Якщо друкуєте чужий текст

Повідомлення коміту, яке містить `::add-mask::a`, замаскує всі літери «a» у вашому журналі. Дрібниця, але показова: runner виконує команди з **будь-якого** виводу. Перед друком стороннього тексту обробку вимикають:

```yaml
steps:
  - env:
      BODY: ${{ github.event.pull_request.body }}
    run: |
      stop=$(openssl rand -hex 16)
      echo "::stop-commands::$stop"
      echo "$BODY"
      echo "::$stop::"
```

Старі команди `::set-output` і `::set-env` вимкнули саме через це: будь-яка програма, що друкувала чужий текст, могла підмінити змінні. Файли `$GITHUB_OUTPUT` і `$GITHUB_ENV` прийшли їм на заміну.

## 7. Маскування між jobs

Замасковане значення не можна передати через output: GitHub побачить секрет і викине його. Правильні шляхи: отримати секрет заново в другому job (зі сховища чи через [[23 OIDC — вхід у хмару без ключів|OIDC]]) або зашифрувати його ключем, що лежить у `secrets`, і передати шифротекст.

## 8. Кілька способів зрозуміти

- **Повернення функції.** Крок — функція, `$GITHUB_OUTPUT` — `return { number }`. Job — функція більшого розміру, `outputs` — її власний `return`, який вибирає, що віддати назовні.
- **Поштові скриньки.** Env — оголошення на під'їзді, його читають усі сусіди. Output — лист із адресою.
- **Два адресати.** `$GITHUB_OUTPUT` — для наступної програми, `$GITHUB_STEP_SUMMARY` — для людини, `::error::` — для того, хто переглядає код.

## 9. Передбачте

1. Крок без `id` пише в `$GITHUB_OUTPUT`. Що буде?

*Міркування:* помилки немає, але прочитати нічим: `steps` вимагає `id`.

2. `echo "::error::bad"` і кінець скрипта. Колір кроку?

*Міркування:* зелений з червоною анотацією. Вирішує код виходу.

3. `echo "list=$(jq . list.json)" >> "$GITHUB_OUTPUT"` для JSON на кілька рядків.

*Міркування:* помилка `Invalid format`: другий рядок не схожий на `ім'я=значення`. Потрібно `jq -c`.

## 10. Типові помилки

| Помилка | Чому так | Як правильно |
|---|---|---|
| Output порожній у наступному job | забули `outputs` на job | три ланки |
| `needs.version` порожній | немає `needs: version` | додати |
| `Invalid format` | багаторядкове значення | обмежувач або `jq -c` |
| `if: steps.x.outputs.ok` завжди істинне | рядок | `== 'true'` |
| `add-mask` після друку | діє лише далі | спершу маска |
| Matrix віддає «випадкове» значення | останній переміг | різні імена або артефакти |

## 11. Задачі

### Рівень 1

1. У який файл пише крок, щоб віддати output?
2. Що обов'язково має бути в кроці, щоб прочитати його output?
3. Де людина побачить `$GITHUB_STEP_SUMMARY`?
4. Чи валить крок `::error::`?
5. Який розмір outputs дозволено на job?

### Рівень 2

6. Передайте з job `meta` у job `docker` короткий хеш коміту.
7. Згорніть у журналі вивід `docker build`.
8. Чому `services=["web","api"]` без `fromJSON` не працює в matrix?
9. Надрукуйте попередження на рядку 12 файла `src/server.js`.
10. Коли output кращий за `$GITHUB_ENV`?

### Рівень 3

11. Matrix із трьох сервісів вимірює розмір збірки. Зберіть таблицю в одному підсумку.
12. Токен отримано зі сховища в job A, потрібен у job B. Чому output порожній і що робити?
13. Чому `::set-output` вимкнули?
14. Скрипт має впасти зі зрозумілим повідомленням, якщо output порожній. Напишіть.
15. Крок записує output, а потім падає. Чи доступне значення в кроці з `if: failure()`?

## Відповіді

1. `$GITHUB_OUTPUT`.
2. `id`.
3. На сторінці запуску, під графом jobs.
4. Ні, потрібен ненульовий код виходу.
5. 1 МБ.
6. У `meta`: крок `id: sha`, `run: echo "short=${GITHUB_SHA::7}" >> "$GITHUB_OUTPUT"`; `outputs: short: ${{ steps.sha.outputs.short }}`. У `docker`: `needs: meta`, `${{ needs.meta.outputs.short }}`.
7. `echo "::group::docker build"`, команда, `echo "::endgroup::"`.
8. Output — рядок, а matrix потрібен масив.
9. `echo "::warning file=src/server.js,line=12::text"`.
10. Коли значення потрібне в конкретному місці або в іншому job: видно джерело, немає прихованих залежностей.
11. Кожна копія зберігає артефакт `size-${{ matrix.service }}`; job `report` з `needs` завантажує всі й пише одну таблицю в `$GITHUB_STEP_SUMMARY`.
12. Значення замасковане, і GitHub не передає його. Отримати токен знову в B.
13. Команду можна було надрукувати випадково або зловмисно разом із чужим текстом і підмінити output.
14. `: "${NUMBER:?output number is empty}"`.
15. Так: файл прочитано після завершення кроку незалежно від коду виходу.
