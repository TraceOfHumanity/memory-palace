# Змінні в GitHub Actions

`$NAME`, `${{ env.NAME }}`, `${{ vars.NAME }}` — три записи, три різні речі, які обчислюються в різний час і різними програмами. Коли їх плутають, змінна «чомусь порожня». Ця нотатка розкладає, хто, коли й де бачить кожну.

Пов'язані нотатки: [[08 Вирази й контексти]], [[11 Outputs, підсумки й команди журналу]], [[20 Секрети в GitHub Actions]], [[07 Команди run і оболонки]], [[GitHub Actions — зміст]].

---

## 1. Три рівні env

`.github/workflows/levels.yml`:

```yaml
name: Levels
on: push

env:
  COLOR: red
  SIZE: big

jobs:
  demo:
    runs-on: ubuntu-latest
    env:
      COLOR: green
    steps:
      - run: echo "$COLOR $SIZE"
      - run: echo "$COLOR $SIZE"
        env:
          COLOR: blue
      - run: echo "$COLOR $SIZE"
```

```text
green big
blue big
green big
```

Перемагає найближче: крок → job → workflow. Змінна кроку зникає разом із ним.

Змінні з одного блоку `env` не можуть посилатися одна на одну: `B: ${{ env.A }}` поруч з `A` дасть порожнечу. Складене значення будують рівнем нижче.

## 2. $NAME проти ${{ env.NAME }}

| | `$NAME` | `${{ env.NAME }}` |
|---|---|---|
| Хто підставляє | оболонка, коли виконує рядок | GitHub, до запуску оболонки |
| Де можна | лише всередині `run` | `run`, `with`, `if`, `name` кроку |
| Спецсимволи в значенні | безпечно в лапках | стають частиною коду |
| Windows PowerShell | `$env:NAME` | так само |

У `run` користуйтеся `$NAME`. `${{ env.NAME }}` потрібен там, де оболонки немає: у `with` та `if`.

```yaml
jobs:
  build:
    runs-on: ubuntu-latest
    env:
      NODE: '24'
    steps:
      - uses: actions/setup-node@v7
        with:
          node-version: ${{ env.NODE }}
      - if: env.NODE == '24'
        run: echo "running on $NODE"
```

`with: node-version: $NODE` передав би буквально чотири символи `$NODE`.

## 3. Передати змінну далі: GITHUB_ENV

Кожен крок — окремий процес, тож `export` далі не йде. Runner дає файл, шлях до якого лежить у `$GITHUB_ENV`: рядки `ІМ'Я=значення` стають змінними для **наступних** кроків.

`.github/workflows/genv.yml`:

```yaml
name: Genv
on: push

jobs:
  demo:
    runs-on: ubuntu-latest
    steps:
      - run: |
          export LOST=1
          echo "VERSION=1.4.0" >> "$GITHUB_ENV"
          echo "now [$VERSION]"
      - run: echo "next [$VERSION] lost [$LOST]"
      - run: |
          {
            echo "NOTES<<END_NOTES"
            echo "- faster cart"
            echo "- new theme"
            echo "END_NOTES"
          } >> "$GITHUB_ENV"
      - run: echo "$NOTES"
```

```text
now []
next [1.4.0] lost []
- faster cart
- new theme
```

- У тому самому кроці значення ще **немає**.
- `>>` дописує, а `>` стер би записане раніше в цьому кроці.
- Багаторядкове значення — через обмежувач. Він не повинен трапитися в самому тексті окремим рядком; якщо текст чужий, обмежувач роблять випадковим.
- Записати `NODE_OPTIONS`, `GITHUB_*` та `RUNNER_*` так не можна.

`$GITHUB_PATH` — той самий принцип для `PATH`: `echo "$HOME/.local/bin" >> "$GITHUB_PATH"`, і наступні кроки знайдуть програму.

### Ключовий приклад: порожня змінна

```yaml
jobs:
  release:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - run: |
          echo "TAG=v1.4.0" >> "$GITHUB_ENV"
          echo "Building ${{ env.TAG }}"
```

Друкує `Building ` без значення. Чому?

1. **Через час.** Спочатку GitHub замінив `${{ env.TAG }}` на поточне значення, тобто на порожнечу. Лише потім запустився Bash, який і записав файл. Підставлення випередило запис.
2. **Через двох читачів.** `$GITHUB_ENV` читає runner **між** кроками. Поки крок триває, файл нікому не цікавий.
3. **Через заміну.** `$TAG` теж порожня в цьому кроці: процес Bash уже стартував зі старим середовищем. Допоможе звичайна змінна оболонки: `TAG=v1.4.0`, далі `echo "TAG=$TAG" >> "$GITHUB_ENV"` і `echo "Building $TAG"`.

**Урок:** `$GITHUB_ENV` — лист наступному крокові, а не собі.

## 4. Змінні репозиторію: vars

Значення, які не хочеться тримати у файлі, але й секретом вони не є: адреса staging, назва регіону, перемикач. Їх задають у **Settings → Secrets and variables → Actions → Variables** або через `gh`:

```bash
gh variable set API_URL --body https://staging.example.com
gh variable set API_URL --env production --body https://example.com
gh variable list
```

Читання: `${{ vars.API_URL }}`. У `$API_URL` вона сама **не** потрапляє, треба через `env`.

Рівні: організація → репозиторій → environment; перемагає найближчий до job. Нез'ясована змінна дає порожній рядок без помилки.

`vars` доступні там, де `env` ще немає: `runs-on`, `strategy`, `if` на job. Тому це зручний вимикач: `if: vars.DEPLOY_ENABLED == 'true'`.

| | `env` у файлі | `vars` | `secrets` |
|---|---|---|---|
| Де зберігається | у git, видно історію | у налаштуваннях | у налаштуваннях, зашифровано |
| Видно в журналі | так | так | `***` |
| Зміна потребує коміту | так | ні | ні |
| Для чого | сталі збірки | різне в різних середовищах | паролі, ключі |

## 5. Вбудовані змінні

| Змінна | Приклад |
|---|---|
| `GITHUB_REPOSITORY` | `acme/shop` |
| `GITHUB_REF`, `GITHUB_REF_NAME`, `GITHUB_REF_TYPE` | `refs/tags/v1.4.0`, `v1.4.0`, `tag` |
| `GITHUB_HEAD_REF`, `GITHUB_BASE_REF` | `cart`, `main` (лише PR) |
| `GITHUB_SHA` | повний хеш |
| `GITHUB_RUN_ID` | номер запуску, не змінюється при повторі |
| `GITHUB_RUN_NUMBER` | лічильник запусків цього workflow: 1, 2, 3… |
| `GITHUB_RUN_ATTEMPT` | номер спроби: 1, після повтору 2 |
| `GITHUB_EVENT_NAME`, `GITHUB_EVENT_PATH` | `push`, файл із повними даними події |
| `GITHUB_WORKSPACE`, `RUNNER_TEMP` | папки |
| `RUNNER_OS`, `RUNNER_ARCH` | `Linux`, `X64` |
| `CI`, `GITHUB_ACTIONS` | `true` |

Більшість мають пару в контексті: `$GITHUB_REF` — `github.ref`. У `run` беріть змінну, у решті місць — контекст.

Посилання на поточний запуск складають із трьох: `$GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID`.

`GITHUB_EVENT_PATH` — вихід, коли потрібно щось складне з події, а виразів не вистачає:

```yaml
steps:
  - run: jq -r '.commits[].message' "$GITHUB_EVENT_PATH"
```

Так безпечніше, ніж `${{ }}`: текст комітів залишається даними.

## 6. Номер збірки й версія

`.github/workflows/version.yml`:

```yaml
name: Version
on: push

jobs:
  demo:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - run: |
          base=$(jq -r .version package.json)
          branch=${GITHUB_HEAD_REF:-$GITHUB_REF_NAME}
          slug=$(echo "$branch" | tr '[:upper:]/_' '[:lower:]--' | cut -c1-40)
          echo "VERSION=$base-$slug.$GITHUB_RUN_NUMBER" >> "$GITHUB_ENV"
      - run: echo "$VERSION"
```

```text
1.4.0-main.1
```

Те, чого немає у виразах, — нижній регістр, заміна символів, обрізання — робить Bash, а результат іде далі через файл.

## 7. Кілька способів зрозуміти

- **Записка на холодильнику.** `export` — сказати вголос і піти. `$GITHUB_ENV` — залишити записку: її прочитає той, хто прийде після вас.
- **Компіляція й виконання.** `${{ }}` — час компіляції, `$X` — час виконання. Значення, що з'явилося під час виконання, під час компіляції не існувало.
- **Область видимості.** Рівні `env` — вкладені блоки `{ }` у JavaScript: внутрішнє оголошення перекриває зовнішнє.

## 8. Передбачте

1. `env: A: 1` на workflow, `env: A: ''` на job. Що побачить крок?

*Міркування:* порожній рядок. Перекриття є перекриттям, навіть порожнім.

2. `if: $BRANCH == 'main'`.

*Міркування:* помилка: в `if` немає оболонки. Потрібно `env.BRANCH`.

3. Повторили запуск №57. Які `RUN_ID`, `RUN_NUMBER`, `RUN_ATTEMPT`?

*Міркування:* ті самі ID і номер 57, спроба 2. Для унікальної назви використовують ID разом зі спробою.

## 9. Типові помилки

| Помилка | Чому так | Як правильно |
|---|---|---|
| `export X=1` не видно далі | інший процес | `$GITHUB_ENV` |
| `${{ env.X }}` порожня в тому ж кроці | підставлено раніше за запис | змінна оболонки |
| `with: version: $X` | оболонки немає | `${{ env.X }}` |
| `$API_URL` порожня, хоча `vars` задано | `vars` не експортується | `env: API_URL: ${{ vars.API_URL }}` |
| `echo X=1 > $GITHUB_ENV` стирає попереднє | `>` замість `>>` | `>>` |
| Пароль у `vars` | видно всім у журналі | `secrets` |

## 10. Задачі

### Рівень 1

1. Який рівень `env` найсильніший?
2. Коли значення з `$GITHUB_ENV` стає доступним?
3. Чим `vars` відрізняється від `secrets`?
4. Яка змінна містить повний хеш коміту?
5. Як додати папку до `PATH` для наступних кроків?

### Рівень 2

6. Передайте в `actions/setup-node` версію з `env`.
7. Збережіть багаторядковий вивід `git log --oneline -3` у змінну `LOG`.
8. Запишіть посилання на поточний запуск.
9. Чому `B: ${{ env.A }}/api` поруч з `A` не працює? Виправте.
10. Вимкніть deploy для всього репозиторію без коміту.

### Рівень 3

11. Крок має використати версію одразу й передати далі. Напишіть.
12. Чому небезпечно писати у `$GITHUB_ENV` назву PR?
13. Для тимчасового середовища потрібна назва, унікальна й для повторних запусків. Яка?
14. `runs-on` має залежати від налаштування. Чому `env` не підходить і що взяти?
15. Крок на Windows (PowerShell) записує `VERSION`. Напишіть його і прочитайте в наступному.

## Відповіді

1. Крок.
2. У наступному кроці.
3. `vars` видно в журналі й налаштуваннях, `secrets` зашифровано й замасковано.
4. `GITHUB_SHA`.
5. `echo "$DIR" >> "$GITHUB_PATH"`.
6. `with: node-version: ${{ env.NODE }}`.
7. `{ echo "LOG<<EOL_LOG"; git log --oneline -3; echo "EOL_LOG"; } >> "$GITHUB_ENV"`.
8. `$GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID`.
9. Змінні одного блоку не бачать одна одну. `A` — на workflow, `B` — на job.
10. `gh variable set DEPLOY_ENABLED --body false` і `if: vars.DEPLOY_ENABLED == 'true'` у job.
11. `V=$(jq -r .version package.json)`; `echo "VERSION=$V" >> "$GITHUB_ENV"`; далі в кроці — `$V`.
12. Назву пише стороння людина. Перенос рядка в ній дописав би ще одну змінну, наприклад `LD_PRELOAD` чи `PATH`-подібну, і змінив поведінку наступних кроків.
13. `preview-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT`.
14. `runs-on` обчислюється до створення машини. `vars`, `inputs` або output іншого job.
15. `"VERSION=1.4.0" >> $env:GITHUB_ENV`; далі `echo $env:VERSION`.
