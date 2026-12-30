# Matrix — багато варіантів одного job

Бібліотека має працювати на трьох версіях Node і двох системах — це шість однакових jobs, що різняться двома словами. Matrix записує їх один раз. А ще вона вміє розрізати довгі тести на частини й будувати список jobs під час роботи.

Пов'язані нотатки: [[05 Jobs, steps і залежності]], [[08 Вирази й контексти]], [[11 Outputs, підсумки й команди журналу]], [[30 Швидкість, вартість і монорепозиторії]], [[GitHub Actions — зміст]].

---

## 1. Добуток

`.github/workflows/matrix.yml`:

```yaml
name: Matrix
on: push

jobs:
  test:
    name: node ${{ matrix.node }} on ${{ matrix.db }}
    runs-on: ubuntu-latest
    strategy:
      matrix:
        node: ['22', '24']
        db: [postgres, sqlite]
    steps:
      - run: echo "node $NODE with $DB"
        env:
          NODE: ${{ matrix.node }}
          DB: ${{ matrix.db }}
```

```text
node 22 on postgres-1 | node 22 with postgres
node 22 on sqlite-3   | node 22 with sqlite
node 24 on postgres-2 | node 24 with postgres
node 24 on sqlite-4   | node 24 with sqlite
```

GitHub бере **кожне з кожним**: 2 · 2 = 4 jobs. Осі можуть зватися як завгодно; значення читають через `matrix.<вісь>`. Межа — 256 jobs на один запуск. Версії пишіть у лапках: `3.10` без лапок стане числом `3.1`.

Осі бувають об'єктами, якщо кілька значень ходять разом:

```yaml
strategy:
  matrix:
    target:
      - { os: ubuntu-latest, arch: x64 }
      - { os: macos-latest, arch: arm64 }
```

Тоді `runs-on: ${{ matrix.target.os }}`.

## 2. exclude та include

`.github/workflows/include.yml`:

```yaml
name: Include
on: push

jobs:
  test:
    runs-on: ubuntu-latest
    strategy:
      matrix:
        node: ['22', '24']
        db: [postgres, sqlite]
        exclude:
          - node: '22'
            db: sqlite
        include:
          - node: '24'
            coverage: true
          - node: '26'
            db: postgres
            experimental: true
    steps:
      - run: echo "$ROW"
        env:
          ROW: ${{ matrix.node }} ${{ matrix.db }} coverage=${{ matrix.coverage }} experimental=${{ matrix.experimental }}
```

```text
test-1 | 22 postgres coverage= experimental=
test-2 | 24 postgres coverage=true experimental=
test-3 | 24 sqlite coverage=true experimental=
test-4 | 26 postgres coverage= experimental=true
```

### Ключовий приклад: як читати include

`include` робить дві різні речі залежно від змісту, і це головна плутанина.

1. **За правилом.** GitHub бере кожен запис `include` і пробує **додати** його до наявних комбінацій. Додати можна, якщо жодне **початкове** значення не буде перезаписано. Не вийшло до жодної — створюється **нова** комбінація.
2. **По рядках.** `{node: '24', coverage: true}` збігається з двома комбінаціями, де `node` 24: вони просто отримали поле `coverage`. `{node: '26', …}` не збігається ні з чим, бо 26 на осі немає, — отже, новий job.
3. **Через таблицю.** Осі — стовпці, комбінації — рядки. `exclude` викреслює рядки. `include` або дописує новий **стовпець** до рядків, що підходять, або додає новий **рядок**.

**Урок:** порядок сталий — спершу добуток, потім `exclude`, потім `include`. Тому через `include` можна повернути викреслене. А якщо комбінацій мало й вони нерегулярні, пишіть **лише** `include` без осей: буде рівно те, що написано.

```yaml
strategy:
  matrix:
    include:
      - { service: web, port: 3000 }
      - { service: api, port: 4000 }
```

## 3. fail-fast і max-parallel

```yaml
strategy:
  fail-fast: false
  max-parallel: 2
  matrix:
    node: ['22', '24', '26']
```

- `fail-fast` (типово `true`): щойно одна копія впала, решту скасовують. Економить хвилини, але ви не дізнаєтеся, чи впало лише на 22, чи всюди. Для тестів сумісності ставте `false`.
- `max-parallel`: скільки копій іде одночасно. Потрібно, коли всі вони навантажують один зовнішній сервіс.

Дозволити падати лише одній комбінації:

```yaml
jobs:
  test:
    runs-on: ubuntu-latest
    continue-on-error: ${{ matrix.experimental == true }}
    strategy:
      matrix:
        node: ['22', '24']
        include:
          - node: '26'
            experimental: true
    steps:
      - run: npm test
```

`== true` потрібне, бо в інших комбінаціях поля немає, а `continue-on-error` чекає на булеве значення.

## 4. Динамічна matrix

Список складає попередній job, а `fromJSON` перетворює рядок на масив.

`.github/workflows/dynamic.yml`:

```yaml
name: Dynamic
on: push

jobs:
  plan:
    runs-on: ubuntu-latest
    outputs:
      files: ${{ steps.list.outputs.files }}
    steps:
      - uses: actions/checkout@v7
      - id: list
        run: |
          files=$(find src -name '*.js' | sort | jq -Rnc '[inputs]')
          echo "files=$files" | tee -a "$GITHUB_OUTPUT"

  check:
    needs: plan
    if: needs.plan.outputs.files != '[]'
    runs-on: ubuntu-latest
    strategy:
      matrix:
        file: ${{ fromJSON(needs.plan.outputs.files) }}
    steps:
      - uses: actions/checkout@v7
      - run: node --check "$FILE" && echo "ok $FILE"
        env:
          FILE: ${{ matrix.file }}
```

```text
check-1 | ok src/price.js
check-2 | ok src/server.js
plan    | files=["src/price.js","src/server.js"]
```

Порожній масив — помилка «Matrix vector does not contain any values», тому `if` обов'язковий. Так запускають перевірки лише для змінених пакетів ([[30 Швидкість, вартість і монорепозиторії]]).

## 5. Sharding: розрізати тести

Набір триває 12 хвилин. Чотири копії виконують по чверті:

`.github/workflows/shard.yml`:

```yaml
name: Shard
on: push

jobs:
  test:
    runs-on: ubuntu-latest
    strategy:
      fail-fast: false
      matrix:
        shard: [1, 2, 3]
    steps:
      - uses: actions/checkout@v7
      - run: npm ci --silent
      - run: node --test --test-shard="$INDEX/$TOTAL" --test-reporter=tap | grep '^# tests'
        env:
          INDEX: ${{ matrix.shard }}
          TOTAL: ${{ strategy.job-total }}
```

`strategy.job-total` — кількість копій, тож число не треба писати двічі. Те саме вміють Vitest (`vitest run --shard=1/4`) і Playwright (`--shard=1/4`), а їхні часткові звіти потім зливають в один.

Прискорення обмежене підготовкою. Якщо `npm ci` триває хвилину, а тести 12, то 4 частини дають 1 + 3 = 4 хв замість 13, а 12 частин — 2 хв, але 24 оплачені замість 13.

## 6. Результати matrix

- `needs: test` чекає на **всі** копії; `needs.test.result` — `failure`, якщо впала хоч одна.
- Output однаковий для всіх копій, лишається останній записаний ([[11 Outputs, підсумки й команди журналу]]).
- Назви артефактів мають містити значення осі: `report-${{ matrix.node }}`. Дві копії з однаковою назвою — помилка.
- В обов'язкових перевірках кожна копія окрема: `node 22 on postgres`. Змінили вісь — правило гілки чекає на неіснуючу. Тому обов'язковим роблять підсумковий `gate`.

## 7. Кілька способів зрозуміти

- **Вкладені цикли.** `for node … for db …`, тільки всі ітерації одночасно. `max-parallel` — ширина цього «одночасно».
- **Декартів добуток.** Множина варіантів — A × B, `exclude` — віднімання, `include` — об'єднання.
- **Мода й ціна.** Кожна нова вісь **множить** рахунок. Три осі по чотири значення — 64 jobs на кожен коміт.

## 8. Передбачте

1. `os: [a, b, c]`, `node: [1, 2]`, `exclude: [{os: a}]`. Скільки jobs?

*Міркування:* 6 − 2 = 4. Частковий запис викреслює всі комбінації, що збігаються.

2. `include: [{color: green}]` за наявності осі `fruit: [apple, pear]`.

*Міркування:* 2 jobs, обидва з `color: green`. Поле нічого не перезаписує, тому додається до всіх.

3. Одна копія впала, `fail-fast` не вказано. Стан решти?

*Міркування:* `cancelled`, якщо не встигли закінчити.

## 9. Типові помилки

| Помилка | Чому так | Як правильно |
|---|---|---|
| Версія `3.1` замість `3.10` | число | лапки |
| Не видно, на яких версіях падає | `fail-fast` | `fail-fast: false` |
| `Matrix vector does not contain any values` | порожній список з output | `if` на job |
| Конфлікт назв артефактів | однакове `name` | додати `matrix.*` |
| `if: matrix.os == …` на job | matrix ще немає | `exclude` або `if` на кроках |
| 64 jobs на кожен PR | добуток осей | повна matrix уночі, мала на PR |

## 10. Задачі

### Рівень 1

1. Скільки jobs дасть 3 × 2 × 2?
2. Яка межа для matrix?
3. Що робить `fail-fast: true`?
4. Як прочитати значення осі `node`?
5. У якому порядку застосовуються `include` та `exclude`?

### Рівень 2

6. Запишіть matrix: Linux з Node 22 і 24, macOS лише з 24.
7. Як обмежити до двох одночасних копій?
8. Додайте до комбінації з Node 24 поле `lint: true`.
9. Чому обов'язкова перевірка зависла після заміни Node 22 на 26?
10. Напишіть умову кроку, що виконується лише для Node 24.

### Рівень 3

11. Тести 20 хв, підготовка 2 хв. Порахуйте час і хвилини для 1, 4, 10 частин.
12. `include: [{node: '24', db: mysql}]` за осей `node: ['22','24']`, `db: [pg]`. Скільки jobs і чому?
13. На PR потрібні дві версії, уночі — шість. Як зробити це одним файлом?
14. Чому частини тестів однакової кількості файлів закінчуються в різний час і чим це шкодить?
15. Matrix збирає образи трьох сервісів і повертає їхні digest. Чому output не підходить, що взяти?

## Відповіді

1. 12.
2. 256 jobs.
3. Скасовує решту копій після першого провалу.
4. `${{ matrix.node }}`.
5. Спершу `exclude`, потім `include`.
6. `os: [ubuntu-latest, macos-latest]`, `node: ['22', '24']`, `exclude: [{os: macos-latest, node: '22'}]`.
7. `max-parallel: 2`.
8. `include: [{node: '24', lint: true}]`.
9. Назва перевірки містить версію; старої більше немає. Обов'язковим має бути `gate`.
10. `if: matrix.node == '24'`.
11. 1: 22 хв, 22 оплачені. 4: 2+5 = 7 хв, 28. 10: 2+2 = 4 хв, 40.
12. Три: два з добутку і новий. Додати до `24/pg` не можна, бо перезаписалося б початкове `db`.
13. `node: ${{ fromJSON(github.event_name == 'schedule' && '["20","22","24","25","26","27"]' || '["22","24"]') }}`.
14. Файли різні за тривалістю; загальний час визначає найповільніша частина, решта простоює. Ділять за виміряним часом або дрібніше.
15. Залишиться лише останній записаний. Кожна копія зберігає файл в артефакт з назвою сервісу, наступний job завантажує всі за шаблоном.
