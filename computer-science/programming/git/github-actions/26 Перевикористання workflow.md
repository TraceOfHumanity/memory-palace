# Перевикористання workflow

У компанії тридцять репозиторіїв, і в кожному — свій `ci.yml`, скопійований із сусіднього рік тому. Знайшли помилку — тридцять pull requests. GitHub дає два способи писати один раз: **reusable workflow** (ціла функція з jobs) і **composite action** (кілька кроків). Вибір між ними — улюблене питання співбесід.

Пов'язані нотатки: [[27 Власні actions]], [[05 Jobs, steps і залежності]], [[20 Секрети в GitHub Actions]], [[21 GITHUB_TOKEN і permissions]], [[GitHub Actions — зміст]].

---

## 1. Reusable workflow

`.github/workflows/node-ci.yml`:

```yaml
name: Node CI
on:
  workflow_call:
    inputs:
      node-version:
        type: string
        default: '24'
      run-build:
        type: boolean
        default: true
    outputs:
      version:
        description: Version from package.json
        value: ${{ jobs.check.outputs.version }}

permissions:
  contents: read

jobs:
  check:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    outputs:
      version: ${{ steps.v.outputs.version }}
    steps:
      - uses: actions/checkout@v7
      - run: echo "checking with node $NODE_VERSION"
        env:
          NODE_VERSION: ${{ inputs.node-version }}
      - run: npm test --silent > /dev/null && echo "tests ok"
      - if: inputs.run-build
        run: npm run build --silent && echo "build ok"
      - id: v
        run: echo "version=$(jq -r .version package.json)" >> "$GITHUB_OUTPUT"
```

`.github/workflows/caller.yml`:

```yaml
name: Caller
on: push

jobs:
  ci:
    uses: ./.github/workflows/node-ci.yml
    with:
      node-version: '24'
      run-build: false

  notify:
    needs: ci
    runs-on: ubuntu-latest
    steps:
      - run: echo "version $VERSION is fine"
        env:
          VERSION: ${{ needs.ci.outputs.version }}
```

```text
Node CI/check | checking with node 24
Node CI/check | tests ok
notify        | version 1.4.0 is fine
```

Виклик — це **job**, у якого замість `runs-on` і `steps` є `uses`. З іншого репозиторію: `uses: acme/workflows/.github/workflows/node-ci.yml@v3`.

| Дозволено поруч з `uses` | Заборонено |
|---|---|
| `name`, `needs`, `if`, `with`, `secrets`, `strategy`, `concurrency`, `permissions`, `cache-mode` | `runs-on`, `steps`, `env`, `environment`, `container`, `timeout-minutes` |

Виклик можна множити matrix: `strategy: matrix: service: [web, api]` і `with: service: ${{ matrix.service }}`.

## 2. Що передається, а що ні

| Річ | У викликаному |
|---|---|
| `github.*` | від **викликача**: подія, гілка, коміт, `github.workflow` |
| `vars` | репозиторію викликача |
| `env` верхнього рівня | **ні** |
| `secrets` | лише передані або `inherit` |
| права токена | не більше, ніж у викликача |
| `actions/checkout` | код викликача |

Секрети передають поіменно:

```yaml
jobs:
  deploy:
    uses: acme/workflows/.github/workflows/deploy.yml@v3
    with:
      target: production
    secrets:
      deploy-key: ${{ secrets.DEPLOY_KEY }}
```

`secrets: inherit` віддає все одразу: зручно у своїй організації, зайво для чужого коду.

### Ключовий приклад: секрет середовища порожній

Викликаний workflow має `environment: production` і читає `secrets.DB_URL`. Секрет у середовищі є. У кроці — порожньо, помилки немає.

1. **Через правило.** Навіть секрет середовища потрібно «впустити»: викликач має написати `secrets: inherit` або передати його за іменем. Без цього контекст `secrets` у викликаному порожній.
2. **Через хибне виправлення.** Хочеться додати `environment: production` викликачеві. Не можна: для job з `uses` цей ключ заборонено. Середовище живе у викликаному, дозвіл на секрети дає викликач.
3. **Через захист.** Оголосити в `on: workflow_call: secrets: DB_URL: required: true`. Тоді забутий секрет стане помилкою запуску, а не порожнім рядком у продакшні.

**Урок:** секрети не «успадковуються самі». Обов'язкові позначайте `required: true`.

## 3. Composite action

`.github/actions/setup/action.yml`:

```yaml
name: Setup project
description: Install dependencies and print the version
inputs:
  omit:
    description: Dependency group to skip
    default: ''
outputs:
  version:
    description: Project version
    value: ${{ steps.v.outputs.version }}
runs:
  using: composite
  steps:
    - shell: bash
      env:
        OMIT: ${{ inputs.omit }}
      run: npm ci --silent ${OMIT:+--omit="$OMIT"}
    - id: v
      shell: bash
      run: echo "version=$(jq -r .version package.json)" >> "$GITHUB_OUTPUT"
```

`.github/workflows/use-composite.yml`:

```yaml
name: Use composite
on: push

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - id: setup
        uses: ./.github/actions/setup
        with:
          omit: dev
      - run: ls node_modules && echo "$VERSION"
        env:
          VERSION: ${{ steps.setup.outputs.version }}
```

```text
ms
1.4.0
```

Це **крок**, який розгортається в кілька кроків на тій самій машині: `node_modules` залишився для наступних. `shell` обов'язковий у кожному `run`. `secrets` недоступні: значення передають через `inputs`.

## 4. Що обрати

| | Reusable workflow | Composite action |
|---|---|---|
| Одиниця | один або кілька **jobs** | кілька **кроків** |
| Викликають | на рівні job | на рівні кроку |
| Машина | своя, `runs-on` обирає сама | та сама, що й у викликача |
| Секрети | так | лише через `inputs` |
| `environment`, `matrix`, `services` | так | ні |
| Журнал | окремі jobs | один згорнутий крок |
| Файли після неї | лише артефакти | лишаються на диску |
| Де лежить | `.github/workflows/` | будь-яка папка з `action.yml` |
| Перевірка | складніше | легше: звичайний крок |

Коротко: **повторюються кроки — composite, повторюється весь конвеєр — reusable workflow**. Вони поєднуються: reusable workflow всередині користується composite.

Є ще YAML-якорі: однаковий шматок у межах **одного** файла. І **workflow templates** у репозиторії `.github` організації: заготовка, яку копіюють у новий проєкт; після копіювання зв'язку немає.

## 5. Шляхи й версії

- `./.github/workflows/x.yml` — той самий коміт, що й викликач.
- `$/.github/workflows/x.yml` — «мій власний репозиторій», навіть якщо файл викликали ззовні. Для спільного репозиторію це головна перевага: reusable workflow може користуватися сусідньою composite action, не вказуючи версії.
- `acme/workflows/…@v3` — рухомий тег спільної бібліотеки.
- `acme/workflows/…@<sha>` — незмінно.

Як вести спільний репозиторій: семантичні версії, рухомий `v3`, журнал змін, власні тести, і зміни через PR у проєктах-споживачах, а не через `@main`. `@main` означає, що одна помилка зупиняє всі тридцять репозиторіїв за хвилину.

Приватний репозиторій спільних файлів потребує дозволу: **Settings → Actions → General → Access**.

## 6. Межі

- вкладеність — 10 рівнів, до 50 різних workflow на файл;
- outputs викликаного — через `on.workflow_call.outputs`;
- права лише звужуються: якщо викликач дав `contents: read`, викликаний не отримає `write`, запуск відхилять;
- однакова `concurrency` у викликача й викликаного — глухий кут ([[16 Concurrency — черги й скасування]]);
- назва перевірки складена: `ci / check`.

## 7. Обов'язковий workflow

Організація може вимагати, щоб певний workflow пройшов у всіх репозиторіях: **ruleset → Require workflows to pass before merging**. Файл лежить в одному місці, і змінити його в проєкті неможливо. Так вмикають сканування безпеки. Reusable workflow — добровільний, ruleset — примусовий.

## 8. Кілька способів зрозуміти

- **Функція і макрос.** Reusable workflow — функція: власний простір, параметри, повернене значення. Composite — макрос: розгортається на місці й бачить ваш диск.
- **Підрядник і шпаргалка.** Підрядник приїздить зі своїм інструментом (машиною) і віддає результат. За шпаргалкою ви робите самі у своїй майстерні.
- **Бібліотека.** Спільний репозиторій — пакет із версіями. Усі правила пакетів діють: сумісність, журнал змін, фіксація версії.

## 9. Передбачте

1. `env: REGION: eu` на workflow викликача. У викликаному `$REGION`?

*Міркування:* порожньо. Передати через `with`.

2. Composite встановила пакети, наступний крок їх використовує.

*Міркування:* працює: диск спільний. З reusable workflow — ні.

3. Викликач: `permissions: contents: read`, викликаний job: `packages: write`.

*Міркування:* запуск відхилено ще до старту: викликаний просить більше, ніж має викликач.

## 10. Типові помилки

| Помилка | Чому так | Як правильно |
|---|---|---|
| `uses` workflow всередині `steps` | це job, а не крок | рівень job |
| `Required property is missing: shell` | composite вимагає | `shell: bash` |
| Секрети порожні | не передані | `secrets` або `inherit` |
| `env` не доходить | не передається | `inputs` |
| `@main` спільного файла | ламає всіх одразу | версія |
| Правило чекає `check`, а приходить `ci / check` | складена назва | обрати нову назву |

## 11. Задачі

### Рівень 1

1. Яка подія робить workflow викликаним?
2. На якому рівні викликають composite action?
3. Чия подія в `github.event_name` викликаного?
4. Скільки рівнів вкладеності дозволено?
5. Що робить `secrets: inherit`?

### Рівень 2

6. Викличте `node-ci.yml` для Node 22 і 24.
7. Поверніть із викликаного workflow адресу викладеного сайту.
8. Чому в composite не працює `${{ secrets.X }}` і що робити?
9. Спільні кроки «checkout + Node + npm ci». Що обрати?
10. Спільний deploy зі схваленням. Що обрати?

### Рівень 3

11. Тридцять репозиторіїв, спільний CI. Опишіть версіювання й випуск зміни, що ламає сумісність.
12. Викликаний workflow користується composite зі свого репозиторію. Порівняйте `./`, `$/` і повний шлях.
13. Чому reusable workflow корисний для OIDC?
14. Коли перевикористання шкодить?
15. Викликач має групу `${{ github.workflow }}-${{ github.ref }}`, викликаний — таку саму. Передбачте й виправте.

## Відповіді

1. `workflow_call`.
2. На рівні кроку.
3. Викликача.
4. 10.
5. Передає викликаному всі секрети викликача.
6. `strategy: matrix: node: ['22', '24']`, `uses: ./.github/workflows/node-ci.yml`, `with: node-version: ${{ matrix.node }}`.
7. Крок → `outputs` job → `on.workflow_call.outputs.url.value: ${{ jobs.deploy.outputs.url }}` → `needs.<job>.outputs.url`.
8. Контексту там немає; оголосити `input` і передати `with: token: ${{ secrets.X }}`.
9. Composite (checkout лишити зовні, бо локальна action потребує коду; або `$/`).
10. Reusable workflow: потрібні `environment`, секрети, `concurrency`.
11. Окремий репозиторій, теги semver, рухомий `v3`. Ламка зміна — `v4`; `v3` підтримують певний час; Dependabot відкриває PR у проєктах, кожен переходить після зеленого CI.
12. `./` шукатиме в робочій папці, де лежить код **викликача**; `$/` знайде поруч із самим файлом на тому ж коміті; повний шлях працює, але версію треба оновлювати окремо.
13. `job_workflow_ref` у токені дозволяє хмарі довіряти лише цьому файлу.
14. Коли проєкти різні: спільний файл обростає десятками `inputs` і умов, змінити його страшніше, ніж скопіювати.
15. `github.workflow` однаковий, групи збігаються, викликаний чекає на викликача. Запуск скасують. Дати викликаному інший префікс або прибрати групу.
