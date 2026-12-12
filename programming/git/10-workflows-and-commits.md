# Робочі процеси і культура комітів: повідомлення, стратегії гілок, релізи

Технічно Git дозволяє будь-яку історію. Командна робота потребує домовленостей: як писати повідомлення комітів, як ділити зміни на коміти, як називати й зливати гілки, як випускати релізи й переносити виправлення. Від цих рішень залежить, чи можна через рік зрозуміти, чому змінено рядок, чи працює `bisect`, чи генерується changelog автоматично. Ця нотатка розбирає повідомлення комітів (структура, Conventional Commits, трейлери), атомарні коміти, популярні моделі гілок (trunk-based, GitHub flow, Git flow), стратегії злиття PR, семантичне версіонування, релізні гілки і backport.

Пов'язані нотатки: [02-snapshots-and-workflow.md](02-snapshots-and-workflow.md), [06.2-merging-and-conflicts.md](06.2-merging-and-conflicts.md), [06.3-rebase-and-cherry-pick.md](06.3-rebase-and-cherry-pick.md), [07-remotes.md](07-remotes.md), [08-stash-tags-worktrees.md](08-stash-tags-worktrees.md), [11-hooks-attributes-config.md](11-hooks-attributes-config.md).

Кожен сценарій виконується в порожньому каталозі `/work`; час комітів фіксований.

## 1. Повідомлення коміту

Повідомлення відповідає на питання «що і навіщо», а не «як» (як — видно з diff). Загальноприйнята структура:

| Частина | Правило |
|---|---|
| тема | до ~50 символів, наказовий спосіб (`Add`, `Fix`, не `Added`), без крапки в кінці |
| порожній рядок | відділяє тему від тіла (інструменти розраховують на це) |
| тіло | рядки до ~72 символів: чому потрібна зміна, що було не так, які наслідки |
| трейлери | в останньому абзаці: `Key: value` (`Fixes: #123`, `Co-authored-by:`, `Signed-off-by:`) |

Наказовий спосіб читається як продовження фрази «If applied, this commit will …» і збігається зі стилем повідомлень самого Git (`Merge branch`, `Revert "…"`).

```bash
git init -q r && cd r
git commit -q --allow-empty -F - <<'MSG'
Fix race in session cleanup

The cleanup job could delete a session that was being refreshed
at the same moment, logging the user out. Take the row lock before
checking the expiry time.

Fixes: #482
Co-authored-by: Maria Koval <maria@example.com>
MSG
git log -1 --format='subject: %s'
git log -1 --format='%b' | head -2
git log -1 --format='%(trailers:key=Fixes,valueonly)' | sed '/^$/d'
git log -1 --format='%(trailers:key=Co-authored-by,valueonly)' | sed '/^$/d'
```

```text
▶ subject: Fix race in session cleanup
▶ The cleanup job could delete a session that was being refreshed
▶ at the same moment, logging the user out. Take the row lock before
▶ #482
▶ Maria Koval <maria@example.com>
```

Формати `%s` (тема), `%b` (тіло) і `%(trailers)` залежать від того, що тему відділено порожнім рядком: без нього весь текст вважається темою.

### Трейлери

`git interpret-trailers` додає й розбирає трейлери; `git commit --trailer` додає їх при коміті, `-s` — `Signed-off-by` (Developer Certificate of Origin).

```bash
git init -q r && cd r
git commit -q --allow-empty -s -m "Add health check" --trailer "Reviewed-by: Ivan <ivan@example.com>" --trailer "Refs: #12"
git log -1 --format=%B | sed '/^$/d'
git log -1 --format='%(trailers:only,unfold)' | cut -d: -f1 | sed '/^$/d' | tr '\n' ' '; echo
printf 'Update docs\n' | git interpret-trailers --trailer "Fixes: #7"
```

```text
▶ Add health check
▶ Signed-off-by: Alex Dev <alex@example.com>
▶ Reviewed-by: Ivan <ivan@example.com>
▶ Refs: #12
▶ Signed-off-by Reviewed-by Refs
▶ Update docs
▶
▶ Fixes: #7
```

Хостинги використовують трейлери: `Co-authored-by` додає співавторів, `Fixes #N`/`Closes #N` закривають задачі при злитті.

### Conventional Commits

Специфікація задає машинно-читаний формат теми: `type(scope)!: description`.

| Тип | Значення | Версія (SemVer) |
|---|---|---|
| `feat` | нова можливість | minor |
| `fix` | виправлення помилки | patch |
| `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore` | інше | — |
| `!` після типу або трейлер `BREAKING CHANGE:` | несумісна зміна | major |

```bash
git init -q r && cd r
for m in "feat(auth): add password reset" "fix(api): handle empty body" "docs: update README" "feat!: drop Node 18 support" "fix: correct timezone in reports"; do
  git commit -q --allow-empty -m "$m"
done
git log --format=%s | grep -cE '^feat(\(.+\))?!?:'
git log --format=%s | grep -E '^[a-z]+(\(.+\))?!:' 
git log --format=%s | sed -E 's/^([a-z]+).*/\1/' | sort | uniq -c | awk '{print $2 "=" $1}' | tr '\n' ' '; echo
```

```text
▶ 2
▶ feat!: drop Node 18 support
▶ docs=1 feat=2 fix=2
```

На цьому формуті будуються інструменти автоматичного changelog і версіонування (semantic-release, release-please, changesets). Перевірку формату зазвичай роблять хуком `commit-msg` ([11-hooks-attributes-config.md](11-hooks-attributes-config.md)) або в CI.

### Шаблон повідомлення

`commit.template` підставляє файл-шаблон у редактор, `commit.verbose=true` показує diff під час написання повідомлення, `commit.cleanup` визначає, які рядки видаляти.

```bash
git init -q r && cd r
printf 'Subject\n\nWhy:\n' > ../template.txt
git config commit.template ../template.txt
git config --get commit.template
printf 'Add caching layer\n%s removed by cleanup=strip\n\nWhy: requests were slow\n' '#' | git commit -q --allow-empty --cleanup=strip -F -
git log -1 --format=%B | sed '/^$/d'
```

```text
▶ ../template.txt
▶ Add caching layer
▶ Why: requests were slow
```

## 2. Атомарні коміти

Атомарний коміт — одна логічна зміна, яка компілюється й проходить тести. Переваги: зрозуміле рев'ю, точний `bisect`, можливість `revert` чи `cherry-pick` окремої зміни.

| Практика | Інструмент |
|---|---|
| розділити змішані зміни у файлі | `git add -p`, `git commit -p` |
| виправити попередній коміт гілки | `git commit --fixup=<rev>` + `rebase -i --autosquash` |
| розбити великий коміт | `rebase -i` → `edit`, `reset HEAD~`, кілька комітів |
| не змішувати форматування і логіку | окремий коміт «reformat», `.git-blame-ignore-revs` |
| перевірити кожен коміт серії | `git rebase -x "make test" main` |

```bash
git init -q r && cd r
printf 'a\n' > f && echo 1 > g && git add . && git commit -q -m base
printf 'a\nb\n' > f && git add f && git commit -q -m "Add b"
printf 'a\nb\nc\n' > f && echo 2 > g && git add . && git commit -q -m "Add c and bump g"
git rebase -q -x 'test "$(wc -l < f)" -le 3' HEAD~2 && echo "every commit passed"
git rebase -x 'test "$(wc -l < f)" -le 1' HEAD~2 > /dev/null 2>&1 || echo "stopped at: $(git log -1 --format=%s)"
git rebase --abort
```

```text
▶ every commit passed
▶ stopped at: Add b
```

`rebase -x` (exec) виконує команду після кожного коміту і зупиняється на першому, де вона не пройшла.

Для масових змін форматування є файл `.git-blame-ignore-revs` зі списком хешів, які `git blame` має пропускати:

```bash
git init -q r && cd r
printf 'x=1\n' > app && git add . && git commit -q -m "Add x"
printf 'x = 1\n' > app && git commit -q -am "Reformat"
git rev-parse HEAD > .git-blame-ignore-revs
git blame --porcelain app | sed -n 's/^summary //p'
git blame --porcelain --ignore-revs-file .git-blame-ignore-revs app | sed -n 's/^summary //p'
```

```text
▶ Reformat
▶ Add x
```

`git config blame.ignoreRevsFile .git-blame-ignore-revs` вмикає це за замовчуванням; GitHub читає файл автоматично.

## 3. Моделі гілок

| Модель | Гілки | Коли підходить |
|---|---|---|
| **Trunk-based** | одна `main`, дуже короткі гілки (години–день), feature flags | безперервне розгортання, зрілий CI |
| **GitHub flow** | `main` завжди готова до релізу; гілка на задачу → PR → злиття → розгортання | більшість вебпроєктів |
| **Git flow** | `main` (релізи), `develop`, `feature/*`, `release/*`, `hotfix/*` | рідкісні версіоновані релізи, підтримка кількох версій |
| **Release branches** | `main` + `release/x.y` для підтримки | бібліотеки, продукти з LTS |

Спільне для сучасних практик: короткоживучі гілки (менше конфліктів), захищена `main` (злиття лише через PR з рев'ю і зеленим CI), автоматичні перевірки.

```bash
git init -q r && cd r
git commit -q --allow-empty -m "Initial"
git switch -q -c develop
git switch -q -c feature/login develop && git commit -q --allow-empty -m "Add login"
git switch -q develop && git merge -q --no-ff --no-edit feature/login
git switch -q -c release/1.0 develop && git commit -q --allow-empty -m "Bump version to 1.0"
git switch -q main && git merge -q --no-ff --no-edit release/1.0 && git tag -a v1.0 -m "1.0"
git switch -q develop && git merge -q --no-ff --no-edit release/1.0
git log --graph --format=%s --all | sed 's/ *$//'
```

```text
▶ *   Merge branch 'release/1.0' into develop
▶ |\
▶ | | *   Merge branch 'release/1.0'
▶ | | |\
▶ | | |/
▶ | |/|
▶ | * | Bump version to 1.0
▶ |/ /
▶ * |   Merge branch 'feature/login' into develop
▶ |\ \
▶ | |/
▶ |/|
▶ | * Add login
▶ |/
▶ * Initial
```

Git flow дає складний граф з подвійними злиттями; для проєктів з безперервним розгортанням його автор сам рекомендує простіший GitHub flow.

## 4. Злиття pull request

Хостинги пропонують три способи злиття, і вибір визначає форму історії `main`:

| Спосіб | Результат у `main` | Плюси | Мінуси |
|---|---|---|---|
| **Merge commit** | всі коміти гілки + коміт злиття | повна історія, видно межі PR | нелінійна історія, проміжні коміти |
| **Squash and merge** | один коміт на PR | чиста лінійна історія, один коміт = одна зміна | губляться окремі коміти, автор гілки має «осиротілі» коміти |
| **Rebase and merge** | коміти гілки, перебазовані без злиття | лінійна історія з окремими комітами | нові хеші, потребує якісних комітів |

```bash
for way in merge squash rebase; do
  git init -q "$way" && cd "$way"
  git commit -q --allow-empty -m "Initial"
  git switch -q -c feature
  git commit -q --allow-empty -m "Add form"
  git commit -q --allow-empty -m "fix typo"
  git switch -q main && git commit -q --allow-empty -m "Other work"
  case $way in
    merge) git merge -q --no-ff --no-edit feature;;
    squash) git merge -q --squash feature > /dev/null 2>&1 && git commit -q --allow-empty -m "Add form (#1)";;
    rebase) git rebase -q main feature && git switch -q main && git merge -q --ff-only feature;;
  esac
  echo "$way: $(git log --format=%s | tr '\n' '|')"
  cd ..
done
```

```text
▶ merge: Merge branch 'feature'|Other work|fix typo|Add form|Initial|
▶ squash: Add form (#1)|Other work|Initial|
▶ rebase: fix typo|Add form|Other work|Initial|
```

Після squash гілка `feature` не вважається злитою (`git branch --merged` її не покаже, `branch -d` відмовить), бо в `main` інший коміт. Перевіряти злиття таких гілок можна через `git cherry` або порівняння дерев.

```bash
git init -q r && cd r
echo 0 > f && git add . && git commit -q -m Initial
git switch -q -c feature && echo 1 > f && git commit -q -am "Change f"
git switch -q main && git merge -q --squash feature > /dev/null && git commit -q -m "Change f (#1)"
git branch --merged | tr -d ' *'
git branch -d feature 2>&1 | head -1 | cut -d. -f1
git diff --quiet main feature && echo "trees identical"
```

```text
▶ main
▶ error: the branch 'feature' is not fully merged
▶ trees identical
```

## 5. Версії і релізи

**Семантичне версіонування** (SemVer): `MAJOR.MINOR.PATCH` — несумісні зміни API, нові можливості зі збереженням сумісності, виправлення. Передрелізи: `1.0.0-rc.1`; метадані збірки: `1.0.0+build.5`.

Changelog будують з історії між тегами:

```bash
git init -q r && cd r
git commit -q --allow-empty -m "chore: initial"
git tag -a v1.0.0 -m v1.0.0
for m in "feat: add export to CSV" "fix: crash on empty input" "docs: add examples" "feat: support dark mode" "fix: wrong totals"; do git commit -q --allow-empty -m "$m"; done
echo "## Features"
git log --reverse --format=%s v1.0.0..HEAD | sed -n 's/^feat: /- /p'
echo "## Fixes"
git log --reverse --format=%s v1.0.0..HEAD | sed -n 's/^fix: /- /p'
git shortlog -s v1.0.0..HEAD | sed 's/^ *//' | tr '\t' ' '
```

```text
▶ ## Features
▶ - add export to CSV
▶ - support dark mode
▶ ## Fixes
▶ - crash on empty input
▶ - wrong totals
▶ 5 Alex Dev
```

`git shortlog` групує коміти за авторами — основа для подяк у примітках до релізу; `-s` дає лише кількість, `-n` сортує за нею, `-e` додає пошту. Файл `.mailmap` об'єднує різні імена й адреси однієї людини.

```bash
git init -q r && cd r
GIT_AUTHOR_NAME="maria" GIT_AUTHOR_EMAIL="m@old.example.com" git commit -q --allow-empty -m one
GIT_AUTHOR_NAME="Maria Koval" GIT_AUTHOR_EMAIL="maria@example.com" git commit -q --allow-empty -m two
git shortlog -s HEAD | sed 's/^ *//' | tr '\t' ' '
echo "Maria Koval <maria@example.com> maria <m@old.example.com>" > .mailmap
git shortlog -se HEAD | sed 's/^ *//' | tr '\t' ' '
git log --format='%an | %aN' | head -2
```

```text
▶ 1 Maria Koval
▶ 1 maria
▶ 2 Maria Koval <maria@example.com>
▶ Maria Koval | Maria Koval
▶ maria | Maria Koval
```

### Релізні гілки і backport

Для підтримки старих версій від тегу створюють гілку `release/x.y`, а виправлення роблять у `main` і переносять cherry-pick'ом з `-x` — у повідомленні з'являється посилання на оригінальний коміт.

```bash
git init -q r && cd r
echo "v1" > app && git add . && git commit -q -m "Release 1.0" && git tag v1.0
git switch -q -c release/1.x v1.0
git switch -q main
echo "v2 feature" >> app && git commit -q -am "feat: new feature"
echo fix > security && git add . && git commit -q -m "fix: security issue"
fix=$(git rev-parse HEAD)
git switch -q release/1.x
git cherry-pick -x "$fix" > /dev/null
git tag v1.0.1
git log -1 --format=%B | sed '/^$/d' | sed "s/$fix/HASH/"
git log --format=%s v1.0..v1.0.1
git branch --contains "$fix" | tr -d ' *'
```

```text
▶ fix: security issue
▶ (cherry picked from commit HASH)
▶ fix: security issue
▶ main
```

Знайти, у які релізні гілки вже перенесено виправлення, допомагає пошук за `cherry picked from commit <hash>` (`git log --grep`) або `git cherry`.

## Кілька способів зрозуміти

**1. Історія як документація.** Код показує, що робить програма зараз; історія пояснює, чому вона така. Повідомлення коміту — коментар, прив'язаний до конкретної зміни і дати, який не застаріває разом з кодом.

**2. Коміти для читача, а не для автора.** Під час роботи коміти можуть бути «wip», «fix», «oops». Перед злиттям їх упорядковують (rebase -i, fixup, squash), щоб кожен коміт розповідав одну зрозумілу історію рецензенту і майбутньому розробнику.

**3. Модель гілок як компроміс швидкості й контролю.** Trunk-based дає максимальну швидкість інтеграції, Git flow — максимальну ізоляцію релізів. Що частіше команда розгортає і що надійніший CI, то коротшими можуть бути гілки.

**4. Домовленості, які перевіряє машина.** Conventional Commits, `Signed-off-by`, лінійна історія, обов'язкове рев'ю — усе це правила, які хуки, CI і налаштування хостингу перевіряють автоматично. Що більше правил закріплено інструментами, то менше суперечок на рев'ю.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| «fix», «update», «wip» в `main` | історія нічого не пояснює | тема з суттю зміни, тіло — навіщо |
| тема без порожнього рядка перед тілом | весь текст стає темою в `--oneline`, трейлери не розпізнаються | порожній рядок після теми |
| один коміт на весь день роботи | неможливо зробити рев'ю, revert, bisect | атомарні коміти, `add -p` |
| форматування разом з логікою | diff нечитабельний, blame вказує на форматування | окремі коміти, `.git-blame-ignore-revs` |
| довгоживучі гілки | масові конфлікти при злитті | короткі гілки, часта інтеграція, feature flags |
| squash merge, а потім продовження в тій самій гілці | конфлікти й дублікати | нова гілка від оновленої `main` |
| backport без `-x` | не видно, звідки виправлення | `git cherry-pick -x` |
| перенесення опублікованого тегу релізу | у споживачів різний код під однією версією | нова версія |
| різні імена одного автора | розірвана статистика | `.mailmap` |

## Шпаргалка

```bash
git commit -s --trailer "Key: value" -m "Subject" -m "Body"; git log --format='%(trailers:key=Fixes,valueonly)'
git interpret-trailers --trailer "Fixes: #1" < msg
type(scope)!: description  →  feat=minor, fix=patch, ! / BREAKING CHANGE=major
git config commit.template file; commit.verbose true; --cleanup=strip
git rebase -x "make test" main; git commit --fixup=REV; git rebase -i --autosquash main
.git-blame-ignore-revs + git config blame.ignoreRevsFile .git-blame-ignore-revs
git merge --no-ff | --squash | rebase+--ff-only; git branch --merged; git cherry main feature
git log --format=%s v1.0.0..HEAD; git shortlog -sne; .mailmap
git switch -c release/1.x v1.0; git cherry-pick -x FIX; git log --grep "cherry picked from"
```

## Задачі для закріплення

У задачах кожен сценарій виконується в порожньому каталозі `/work`; час комітів фіксований.

### Рівень 1. Повідомлення комітів

**1.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m "Add login form
Validate email on the client side."
git log -1 --format='[%s]'
git log -1 --format='[%b]'
```

**2.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m "Add login form" -m "Validate email on the client side."
git log -1 --format='[%s]'
git log -1 --format='%b' | sed '/^$/d'
git log --oneline | cut -d' ' -f2-
```

**3.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m "Fix crash" -m "Details." -m "Fixes: #10
Reviewed-by: Ann"
git log -1 --format='%(trailers:key=Fixes,valueonly)' | sed '/^$/d'
git log -1 --format='%(trailers:key=Reviewed-by)' | sed '/^$/d'
git log -1 --format='%(trailers)' | sed '/^$/d' | wc -l | tr -d ' '
```

**4.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m "Fix crash" -m "Fixes: #10
This line is prose, not a trailer at all."
git log -1 --format='%(trailers)' | sed '/^$/d' | wc -l | tr -d ' '
git commit -q --allow-empty -m "Fix again" -m "Fixes: #11" -m "Closing words."
git log -1 --format='%(trailers)' | sed '/^$/d' | wc -l | tr -d ' '
```

**5.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -s -m "Add API"
git log -1 --format=%B | sed '/^$/d'
git commit -q --allow-empty --amend -s --no-edit
git log -1 --format=%B | grep -c 'Signed-off-by'
```

**6.** Що виведе сценарій?

```bash
printf 'Add API\n\nSome body.\n' > msg
git interpret-trailers --trailer "Refs: #5" --trailer "Refs: #6" msg | sed '/^$/d'
printf 'Add API\n\nRefs: #5\n' | git interpret-trailers --parse
```

**7.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m "Add feature" -m "Co-authored-by: Ann <ann@example.com>
Co-authored-by: Bob <bob@example.com>"
git log -1 --format='%(trailers:key=Co-authored-by,valueonly,separator=%x2C )'
git log -1 --format='%(trailers:key=co-authored-by,valueonly)' | sed '/^$/d' | wc -l | tr -d ' '
```

**8.** Що виведе сценарій?

```bash
git init -q r && cd r
printf 'Add parser\n%s comment line\n\n\n\nBody line.   \n' '#' | git commit -q --allow-empty --cleanup=strip -F -
git log -1 --format=%B | sed -n l
```

**9.** Що виведе сценарій?

```bash
git init -q r && cd r
printf 'Add parser\n%s kept as is\n' '#' | git commit -q --allow-empty --cleanup=verbatim -F -
git log -1 --format=%B | sed '/^$/d'
git commit -q --allow-empty -m "Add lexer" -m "$(printf '%s hash inside -m' '#')"
git log -1 --format=%B | sed '/^$/d'
```

**10.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m init
git switch -q -c feature
git commit -q --allow-empty -s -m "Add A"
git commit -q --allow-empty -m "Add B"
git commit -q --allow-empty -s -m "Add C"
for c in $(git rev-list --reverse main..feature); do
  git log -1 --format='%(trailers:key=Signed-off-by)' "$c" | grep -q . || echo "missing sign-off: $(git log -1 --format=%s "$c")"
done
```

**11.** Що виведе сценарій?

```bash
printf 'Fix bug\n\nFixes: #1\n' > msg
git interpret-trailers --trailer 'Fixes: #2' msg | tail -2
git -c trailer.ifexists=replace interpret-trailers --trailer 'Fixes: #2' msg | tail -1
git -c trailer.ifexists=addIfDifferent interpret-trailers --trailer 'Fixes: #1' msg | grep -c Fixes
```

### Рівень 2. Conventional Commits

**12.** Що виведе сценарій?

```bash
git init -q r && cd r
for m in "feat: add search" "fix(ui): align buttons" "Update stuff" "chore: bump deps" "feat(api)!: remove v1 endpoints"; do git commit -q --allow-empty -m "$m"; done
git log --format=%s | grep -vE '^(feat|fix|docs|style|refactor|perf|test|build|ci|chore)(\([a-z0-9-]+\))?!?: .+'
```

**13.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m "chore: init" && git tag v1.4.2
for m in "fix: typo" "feat: add filters" "fix: rounding"; do git commit -q --allow-empty -m "$m"; done
subjects=$(git log --format=%s v1.4.2..HEAD)
if echo "$subjects" | grep -qE '^[a-z]+(\(.+\))?!:'; then bump=major
elif echo "$subjects" | grep -q '^feat'; then bump=minor
else bump=patch; fi
echo "$bump"
```

**14.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m "chore: init"
git commit -q --allow-empty -m "refactor: new config loader" -m "BREAKING CHANGE: config.json renamed to app.json"
git log -1 --format='%(trailers:key=BREAKING CHANGE,valueonly)' | sed '/^$/d'
git log --format=%B | grep -c '^BREAKING CHANGE:'
```

**15.** Що виведе сценарій?

```bash
git init -q r && cd r
for m in "feat(auth): login" "feat(auth): logout" "fix(db): pool size" "feat(ui): theme" "fix(auth): token refresh"; do git commit -q --allow-empty -m "$m"; done
git log --format=%s | sed -nE 's/^[a-z]+\(([a-z]+)\).*/\1/p' | sort | uniq -c | sort -rn | awk '{print $2, $1}'
```

**16.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m "chore: init" && git tag v0.1.0
for m in "feat: add A" "fix: fix B" "feat: add C"; do git commit -q --allow-empty -m "$m"; done
git log --reverse --format='%s' v0.1.0.. | awk -F': ' '{print $1 "|" $2}' | sort -t'|' -k1,1 -s | awk -F'|' '$1 != prev {print "## " $1; prev = $1} {print "- " $2}'
```

### Рівень 3. Атомарні коміти

**17.** Що виведе сценарій?

```bash
git init -q r && cd r
printf '%s\n' 1 2 3 4 5 6 7 8 9 > f && git add f && git commit -q -m base
printf '%s\n' ONE 2 3 4 5 6 7 8 NINE > f
printf 'y\nn\n' | git add -p > /dev/null
git commit -q -m "Change first line"
git diff --stat | tail -1
git log --format=%s | head -1
git show --format= -U0 HEAD | grep '^[-+][0-9A-Z]'
```

**18.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m base
for i in 1 2 3 4; do echo "$i" > "f$i"; git add .; git commit -q -m "Add f$i"; done
git rebase -x 'test ! -f f3' HEAD~4 > /dev/null 2>&1 || echo "failed at: $(git log -1 --format=%s)"
git rebase --abort
git log -1 --format=%s
```

**19.** Що виведе сценарій?

```bash
git init -q r && cd r
echo a > a && git add . && git commit -q -m base
git switch -q -c feature
echo b > b && git add . && git commit -q -m "Add b"
echo c > c && git add . && git commit -q -m "Add c"
echo bb > b && git commit -q -am "fixup! Add b"
git rebase -q -i --autosquash main
git log --format=%s main.. | tr '\n' '|'; echo
git show HEAD~1:b
```

**20.** Що виведе сценарій?

```bash
git init -q r && cd r
printf 'x=1\ny=2\n' > app && git add . && git commit -q -m "Add vars"
GIT_AUTHOR_NAME="Formatter" git commit -q --allow-empty -m noop
printf 'x = 1\ny = 2\n' > app && GIT_AUTHOR_NAME="Formatter Bot" git commit -q -am "Reformat"
git blame --line-porcelain app | grep '^author ' | sort | uniq -c | sed 's/^ *//'
git rev-parse HEAD > .git-blame-ignore-revs
git config blame.ignoreRevsFile .git-blame-ignore-revs
git blame --line-porcelain app | grep '^author ' | sort | uniq -c | sed 's/^ *//'
```

**21.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > a && echo 1 > b && git add . && git commit -q -m base
echo 2 > a && echo 2 > b && git commit -q -am "Change a and b"
git reset -q HEAD~1
git add a && git commit -q -m "Change a"
git add b && git commit -q -m "Change b"
git log --format=%s | tr '\n' '|'; echo
git show --stat --format= HEAD~1 | head -1 | sed 's/ *|.*//; s/^ *//'
```

### Рівень 4. Моделі гілок і PR

**22.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m Initial
git switch -q -c feature && git commit -q --allow-empty -m "Add form" && git commit -q --allow-empty -m "Fix form"
git switch -q main
git merge -q --squash feature > /dev/null 2>&1; git commit -q --allow-empty -m "Add form (#1)"
git log --format=%s | tr '\n' '|'; echo
git rev-list --count main
git rev-list --merges --count main
```

**23.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m Initial
git switch -q -c feature && git commit -q --allow-empty -m "Add form" && git commit -q --allow-empty -m "Fix form"
git switch -q main && git commit -q --allow-empty -m "Hotfix"
git merge -q --no-ff --no-edit feature
git log --first-parent --format=%s | tr '\n' '|'; echo
git log --format=%s main^2 | head -1
git rev-list --count main
```

**24.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m Initial
git switch -q -c feature && git commit -q --allow-empty -m "Add form"
f=$(git rev-parse HEAD)
git switch -q main && git commit -q --allow-empty -m "Hotfix"
git rebase -q main feature && git switch -q main && git merge -q --ff-only feature
git log --format=%s | tr '\n' '|'; echo
[ "$(git rev-parse HEAD)" = "$f" ] && echo "same hash" || echo "new hash"
git rev-list --merges --count main
```

**25.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 0 > f && git add . && git commit -q -m Initial
git switch -q -c feature && echo 1 > f && git commit -q -am "Change f"
git switch -q main && git merge -q --squash feature > /dev/null && git commit -q -m "Change f (#1)"
git switch -q feature && echo 2 > f && git commit -q -am "More changes"
git switch -q main && echo main > g && git add g && git commit -q -m "Other"
git merge feature 2>&1 | grep -oE 'CONFLICT|Automatic merge failed' | head -1
git merge --abort
git switch -q -c feature2 main && git cherry-pick feature > /dev/null 2>&1 && cat f
```

**26.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 0 > f && git add . && git commit -q -m Initial
for b in a b c; do git switch -q -c "$b" main; echo "$b" > "$b"; git add .; git commit -q -m "Add $b"; git switch -q main; done
git merge -q --no-ff --no-edit a
git merge -q --squash b > /dev/null 2>&1 && git commit -q -m "Add b (#2)"
git branch --merged main | tr -d ' *' | tr '\n' ' '; echo
git branch --no-merged main | tr -d ' *' | tr '\n' ' '; echo
git cherry main b | cut -c1
```

**27.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m Initial
git switch -q -c develop
for f in login search; do
  git switch -q -c "feature/$f" develop && git commit -q --allow-empty -m "Add $f"
  git switch -q develop && git merge -q --no-ff --no-edit "feature/$f"
done
git branch --format='%(refname:short)' | tr '\n' ' '; echo
git log --first-parent --format=%s develop | tr '\n' '|'; echo
git branch -q -d feature/login feature/search && git branch --format='%(refname:short)' | tr '\n' ' '; echo
```

**28.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m Initial
for n in 1 2 3; do git switch -q -c "pr$n" main; git commit -q --allow-empty -m "work $n"; git switch -q main; git merge -q --no-ff -m "Merge pull request #$n" "pr$n"; done
git log --merges --first-parent --format=%s | tr '\n' '|'; echo
git log --no-merges --format=%s | tr '\n' '|'; echo
```

**29.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m Initial
for b in done1 done2 wip; do git switch -q -c "$b" main; git commit -q --allow-empty -m "$b"; git switch -q main; done
git merge -q --no-edit done1 done2 > /dev/null 2>&1
git branch --merged main --format='%(refname:short)' | grep -vx main | xargs git branch -q -d
git branch --format='%(refname:short)' | tr '\n' ' '; echo
```

### Рівень 5. Версії, changelog, автори

**30.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m "Initial" && git tag -a v1.0.0 -m v1.0.0
git commit -q --allow-empty -m "Fix A" && git tag -a v1.0.1 -m v1.0.1
git commit -q --allow-empty -m "Feature B" && git commit -q --allow-empty -m "Fix C" && git tag -a v1.1.0 -m v1.1.0
git commit -q --allow-empty -m "Unreleased D"
prev=$(git describe --tags --abbrev=0 HEAD)
echo "since $prev:"
git log --format='- %s' "$prev"..HEAD
git log --format='- %s' v1.0.1..v1.1.0
```

**31.** Що виведе сценарій?

```bash
git init -q r && cd r
for n in Ann Bob Ann Cid Ann Bob; do GIT_AUTHOR_NAME=$n GIT_AUTHOR_EMAIL="$(echo $n | tr A-Z a-z)@example.com" git commit -q --allow-empty -m "work by $n"; done
git shortlog -sn HEAD | sed 's/^ *//' | tr '\t' ' '
git shortlog HEAD | head -3 | sed 's/^ *//'
```

**32.** Що виведе сценарій?

```bash
git init -q r && cd r
GIT_AUTHOR_NAME="ann" GIT_AUTHOR_EMAIL="ann@home.example.com" git commit -q --allow-empty -m one
GIT_AUTHOR_NAME="Ann Lee" GIT_AUTHOR_EMAIL="ann@example.com" git commit -q --allow-empty -m two
GIT_AUTHOR_NAME="Ann Lee" GIT_AUTHOR_EMAIL="ann@example.com" git commit -q --allow-empty -m three
git shortlog -sn HEAD | wc -l | tr -d ' '
echo "Ann Lee <ann@example.com> <ann@home.example.com>" > .mailmap
git shortlog -sn HEAD | sed 's/^ *//' | tr '\t' ' '
git log --format='%an -> %aN, %ae -> %aE' | tail -1
```

**33.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m init
for v in 1.0.0 1.0.1 1.1.0 2.0.0-rc.1 2.0.0; do git tag -a "v$v" -m "$v"; git commit -q --allow-empty -m "after $v"; done
git -c versionsort.suffix=-rc tag --sort=-v:refname | head -3 | tr '\n' ' '; echo
git tag -l 'v1.*' | wc -l | tr -d ' '
git describe --tags --abbrev=0 v2.0.0^ 2>/dev/null || git describe --tags --abbrev=0 v2.0.0~1
```

**34.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m "Initial"
GIT_AUTHOR_NAME="Ann" git commit -q --allow-empty -m "Add A" -m "Co-authored-by: Bob <bob@example.com>"
GIT_AUTHOR_NAME="Bob" git commit -q --allow-empty -m "Add B"
git shortlog -sn --group=author --group=trailer:co-authored-by HEAD | sed 's/^ *//' | tr '\t' ' ' | sort
```

**35.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m init && git tag -a v1.2.0 -m v1.2.0
for i in 1 2 3; do git commit -q --allow-empty -m "c$i"; done
git describe | sed -E 's/g[0-9a-f]+$/gHASH/'
git describe | sed -E 's/^v([0-9.]+)-([0-9]+)-g.*/\1+\2/'
git describe --dirty --always | grep -c dirty
```

### Рівень 6. Релізні гілки і backport

**36.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1.0 > VERSION && git add . && git commit -q -m "Release 1.0" && git tag v1.0
git switch -q -c release/1.x
git switch -q main && echo fix > fix && git add . && git commit -q -m "fix: bug 42"
git switch -q release/1.x
git cherry-pick -x main > /dev/null
git log -1 --format=%b | sed '/^$/d' | sed 's/[0-9a-f]\{40\}/HASH/'
git log --oneline release/1.x | wc -l | tr -d ' '
```

**37.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m "Release 1.0" && git tag v1.0
git switch -q -c release/1.x
git switch -q main
for i in 1 2 3; do echo "$i" > "fix$i"; git add .; git commit -q -m "fix: issue $i"; done
git switch -q release/1.x
git cherry-pick -x main~2 main > /dev/null
git log --format=%s release/1.x | tr '\n' '|'; echo
git log --format=%B release/1.x | grep -c 'cherry picked from commit'
```

**38.** Що виведе сценарій?

```bash
git init -q r && cd r
echo base > f && git add . && git commit -q -m base && git tag v1.0
git switch -q -c release/1.x
git switch -q main
echo "fix" > patch && git add . && git commit -q -m "fix: important"
echo "feat" > feature && git add . && git commit -q -m "feat: new thing"
git switch -q release/1.x && git cherry-pick main~1 > /dev/null
git cherry release/1.x main | awk '{print $1}' | tr '\n' ' '; echo
git cherry -v release/1.x main | grep '^+' | cut -d' ' -f3-
```

**39.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m init && git tag v1.0
git switch -q -c release/1.x && git switch -q main
echo fix > leak && git add . && git commit -q -m "fix: leak"
fix=$(git rev-parse HEAD)
git switch -q release/1.x && git cherry-pick -x "$fix" > /dev/null && git switch -q main
git log --all --format='%s' --grep="cherry picked from commit $fix"
git branch --contains "$fix" | tr -d ' *'
git log --all --format=%D --grep="cherry picked from commit $fix" | sed '/^$/d'
```

**40.** Що виведе сценарій?

```bash
git init -q r && cd r
echo "line" > f && git add . && git commit -q -m init && git tag v1.0
git switch -q -c release/1.x
echo "release-only" >> f && git commit -q -am "chore: release tweak"
git switch -q main
printf 'fixed line\n' > f && git commit -q -am "fix: line"
git switch -q release/1.x
git cherry-pick main > /dev/null 2>&1 || echo "backport conflict"
git cherry-pick --abort
git log -1 --format=%s
```

### Рівень 7. Питання

**41.** Як має виглядати добре повідомлення коміту і чому важливий порожній рядок після теми?

**42.** Що таке Conventional Commits і які переваги та недоліки цього підходу?

**43.** Порівняйте trunk-based development, GitHub flow і Git flow.

**44.** Як обрати між merge commit, squash і rebase при злитті pull request?

**45.** Як організувати підтримку кількох версій продукту і перенесення виправлень?

### Рівень 8. Практика

**46.** Напишіть перевірку повідомлень комітів гілки відносно `main` (як у CI): тема відповідає Conventional Commits, не довша за 72 символи, не закінчується крапкою, і якщо є тіло, воно відділене порожнім рядком. Виведіть проблемні коміти з причиною.

**47.** Згенеруйте changelog для нового релізу з Conventional Commits: визначте наступну версію від останнього тегу (major, minor чи patch), згрупуйте зміни на «Breaking», «Features», «Fixes» і виведіть результат.

**48.** Змоделюйте GitHub flow з трьома pull request, що зливаються різними способами (merge commit, squash, rebase), і виведіть історію `main` з графом, а також кількість комітів злиття.

**49.** Змоделюйте backport: виправлення безпеки зроблено в `main`, його треба перенести в дві релізні гілки (`release/1.x` і `release/2.x`) з `-x`, поставити теги patch-версій і показати, у яких тегах тепер є виправлення (за повідомленням `cherry picked from`).

**50.** Розділіть «великий» коміт, що змінює три незалежні файли (код, тести, документацію), на три атомарні коміти через інтерактивний rebase з `edit`, і перевірте, що підсумкове дерево не змінилося.

### Відповіді

1. Результат:

   ```text
   ▶ [Add login form Validate email on the client side.]
   ▶ []
   ```

2. Результат:

   ```text
   ▶ [Add login form]
   ▶ Validate email on the client side.
   ▶ Add login form
   ```

3. Результат:

   ```text
   ▶ #10
   ▶ Reviewed-by: Ann
   ▶ 2
   ```

4. Результат:

   ```text
   ▶ 0
   ▶ 0
   ```

5. Результат:

   ```text
   ▶ Add API
   ▶ Signed-off-by: Alex Dev <alex@example.com>
   ▶ 1
   ```

6. Результат:

   ```text
   ▶ Add API
   ▶ Some body.
   ▶ Refs: #5
   ▶ Refs: #6
   ▶ Refs: #5
   ```

7. Результат:

   ```text
   ▶ Ann <ann@example.com>, Bob <bob@example.com>
   ▶ 2
   ```

8. Результат:

   ```text
   ▶ Add parser$
   ▶ $
   ▶ Body line.$
   ▶ $
   ```

9. Результат:

   ```text
   ▶ Add parser
   ▶ # kept as is
   ▶ Add lexer
   ▶ # hash inside -m
   ```

10. `▶ missing sign-off: Add B`

11. Результат:

   ```text
   ▶ Fixes: #1
   ▶ Fixes: #2
   ▶ Fixes: #2
   ▶ 1
   ```

12. `▶ Update stuff`

13. `▶ minor`

14. `▶ 1`

15. Результат:

   ```text
   ▶ auth 3
   ▶ ui 1
   ▶ db 1
   ```

16. Результат:

   ```text
   ▶ ## feat
   ▶ - add A
   ▶ - add C
   ▶ ## fix
   ▶ - fix B
   ```

17. Результат:

   ```text
   ▶  1 file changed, 1 insertion(+), 1 deletion(-)
   ▶ Change first line
   ▶ -1
   ▶ +ONE
   ```

18. Результат:

   ```text
   ▶ failed at: Add f3
   ▶ Add f4
   ```

19. Результат:

   ```text
   ▶ Add c|Add b|
   ▶ bb
   ```

20. Результат:

   ```text
   ▶ 2 author Formatter Bot
   ▶ 2 author Alex Dev
   ```

21. Результат:

   ```text
   ▶ Change b|Change a|base|
   ▶ a
   ```

22. Результат:

   ```text
   ▶ Add form (#1)|Initial|
   ▶ 2
   ▶ 0
   ```

23. Результат:

   ```text
   ▶ Merge branch 'feature'|Hotfix|Initial|
   ▶ Fix form
   ▶ 5
   ```

24. Результат:

   ```text
   ▶ Add form|Hotfix|Initial|
   ▶ new hash
   ▶ 0
   ```

25. Результат:

   ```text
   ▶ CONFLICT
   ▶ 2
   ```

26. Результат:

   ```text
   ▶ a main
   ▶ b c
   ▶ -
   ```

27. Результат:

   ```text
   ▶ develop feature/login feature/search main
   ▶ Merge branch 'feature/search' into develop|Merge branch 'feature/login' into develop|Initial|
   ▶ develop main
   ```

28. Результат:

   ```text
   ▶ Merge pull request #3|Merge pull request #2|Merge pull request #1|
   ▶ work 3|work 2|work 1|Initial|
   ```

29. `▶ main wip`

30. Результат:

   ```text
   ▶ since v1.1.0:
   ▶ - Unreleased D
   ▶ - Fix C
   ▶ - Feature B
   ```

31. Результат:

   ```text
   ▶ 3 Ann
   ▶ 2 Bob
   ▶ 1 Cid
   ▶ Ann (3):
   ▶ work by Ann
   ▶ work by Ann
   ```

32. Результат:

   ```text
   ▶ 2
   ▶ 3 Ann Lee
   ▶ ann -> Ann Lee, ann@home.example.com -> ann@example.com
   ```

33. Результат:

   ```text
   ▶ v2.0.0 v2.0.0-rc.1 v1.1.0
   ▶ 3
   ▶ v2.0.0-rc.1
   ```

34. Результат:

   ```text
   ▶ 1 Alex Dev
   ▶ 1 Ann
   ▶ 2 Bob
   ```

35. Результат:

   ```text
   ▶ v1.2.0-3-gHASH
   ▶ 1.2.0+3
   ▶ 0
   ```

36. Результат:

   ```text
   ▶ (cherry picked from commit HASH)
   ▶ 2
   ```

37. Результат:

   ```text
   ▶ fix: issue 3|fix: issue 1|Release 1.0|
   ▶ 2
   ```

38. Результат:

   ```text
   ▶ - +
   ▶ feat: new thing
   ```

39. Результат:

   ```text
   ▶ fix: leak
   ▶ main
   ▶ release/1.x
   ```

40. Результат:

   ```text
   ▶ backport conflict
   ▶ chore: release tweak
   ```

41. Добре повідомлення складається з короткої теми (до 50 символів) у наказовому способі без крапки, порожнього рядка, тіла з рядками до 72 символів і, за потреби, трейлерів в останньому абзаці. Тема каже, що робить коміт («Fix race in session cleanup»), а тіло пояснює, чому зміна потрібна: яку проблему вона розв'язує, чому обрано саме цей підхід, які побічні ефекти; як саме змінено код, видно з diff. Наказовий спосіб збігається зі стилем, який генерує сам Git (Merge, Revert), і читається як продовження фрази «цей коміт…». Порожній рядок має технічне значення: Git і інструменти вважають темою весь перший абзац, тож без нього `--oneline`, `%s`, `format-patch` (тема листа), інтерфейси хостингів показують весь текст як тему, а `%b` повертає порожнє тіло. Трейлери розпізнаються лише в останньому абзаці у форматі `Key: value`, тож їх відділяють порожнім рядком від тіла і не змішують з прозою.

42. Conventional Commits — специфікація формату теми коміту: `type(scope)!: description`, де тип вказує вид зміни (`feat`, `fix`, `docs`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`), необов'язковий scope — частину системи, а `!` або трейлер `BREAKING CHANGE:` — несумісну зміну. Формат пов'язаний із семантичним версіонуванням: `fix` дає patch, `feat` — minor, несумісна зміна — major. Переваги: історія стає машинно-читаною, тож changelog, номер наступної версії і примітки до релізу генеруються автоматично (semantic-release, release-please); легко фільтрувати історію за типом і областю; команда отримує спільну мову. Недоліки: префікс займає частину обмеженої довжини теми; класифікація іноді спірна (рефакторинг чи виправлення); формальне дотримання формату не гарантує змістовного опису, і «fix: fix bug» не краще за «fix bug». Тому формат зазвичай поєднують з перевіркою (`commit-msg` хук, commitlint у CI) і вимогами до тіла повідомлення.

43. Trunk-based development — усі інтегрують зміни в одну головну гілку дуже часто, щонайменше щодня; гілки, якщо є, живуть години. Незавершені можливості ховають за feature flags, а якість гарантують швидкий CI і автоматичні тести. Це мінімізує конфлікти і дозволяє безперервне розгортання, але вимагає дисципліни і зрілої інфраструктури. GitHub flow — `main` завжди готова до розгортання; на кожну задачу створюють гілку, відкривають pull request, проходять рев'ю і CI, зливають і розгортають. Він простий, підходить більшості вебсервісів і близький до trunk-based, але дозволяє довші гілки. Git flow має постійні `main` і `develop`, а також `feature/*`, `release/*` і `hotfix/*`, з подвійними злиттями релізів і хотфіксів. Він дає ізоляцію стабілізації релізу і підходить для продуктів з рідкісними версіонованими випусками та підтримкою кількох версій, але створює складний граф, довгоживучі гілки й накладні витрати, тож для неперервного розгортання вважається надмірним. Вибір залежить від частоти релізів, кількості підтримуваних версій і зрілості автоматизації.

44. Merge commit зберігає всі коміти гілки і додає коміт злиття, тож у графі видно межі кожного PR, а `git log --first-parent main` показує список злитих PR. Це найчесніша історія, але вона нелінійна і містить проміжні коміти на кшталт «fix typo», якщо автори їх не впорядковують. Squash and merge перетворює весь PR на один коміт у `main`: історія лінійна, кожен коміт відповідає одній зміні і легко відкочується, але губляться окремі кроки, а гілка автора вважається незлитою, тож продовжувати роботу в ній не можна. Rebase and merge переносить коміти гілки на вершину `main` без коміту злиття: лінійна історія з окремими комітами, але змінюються хеші і кожен коміт має бути якісним. Практичне правило: squash — для команд, де PR невеликі, а внутрішні коміти не мають цінності; rebase — коли автори пишуть атомарні коміти й хочуть їх зберегти; merge commit — для великих гілок, інтеграційних гілок і випадків, коли важлива точна історія розробки. Головне — обрати одну політику для репозиторію і закріпити її в налаштуваннях хостингу.

45. Від тегу кожної підтримуваної версії створюють релізну гілку (`release/1.x`, `release/2.x`), куди потрапляють лише виправлення, а нові можливості йдуть у `main`. Виправлення спочатку роблять і тестують у `main` (upstream first), щоб не загубити його в майбутніх версіях, а потім переносять у релізні гілки через `git cherry-pick -x`, який додає в повідомлення рядок з хешем оригінального коміту. Якщо код у релізній гілці сильно відрізняється, перенесення може дати конфлікт, і тоді виправлення адаптують вручну, зберігаючи посилання на оригінал. Після перенесення в релізній гілці ставлять новий тег patch-версії і випускають реліз. Щоб перевірити, які виправлення вже перенесено, використовують `git cherry` (за patch-id), пошук `git log --grep "cherry picked from commit"` або мітки в трекері задач. Багато хостингів і ботів автоматизують backport за міткою на PR. Кількість підтримуваних гілок варто обмежувати, бо кожна додає роботу з перенесення і тестування.

46. Один з розв'язків:

   ```bash
   git init -q r && cd r
   git commit -q --allow-empty -m "chore: init"
   git switch -q -c feature
   git commit -q --allow-empty -m "feat(api): add pagination"
   git commit -q --allow-empty -m "Fixed stuff."
   git commit -q --allow-empty -m "fix: handle very long inputs in the request parser without crashing the worker"
   git commit -q --allow-empty -m "docs: explain config
   no blank line here"
   git commit -q --allow-empty -m "fix: close file handles" -m "They leaked on error paths."
   for c in $(git rev-list --reverse main..feature); do
     subject=$(git log -1 --format=%s "$c")
     second=$(git log -1 --format=%B "$c" | sed -n 2p)
     problems=""
     echo "$subject" | grep -qE '^(feat|fix|docs|style|refactor|perf|test|build|ci|chore)(\([a-z0-9-]+\))?!?: ' || problems="$problems format"
     [ ${#subject} -gt 72 ] && problems="$problems too-long"
     case "$subject" in *.) problems="$problems trailing-dot";; esac
     [ -n "$second" ] && problems="$problems no-blank-line"
     [ -n "$problems" ] && echo "${subject:0:30}:$problems"
   done
   true
   ```

   Перевірка:

   ```text
   ▶ Fixed stuff.: format trailing-dot
   ▶ fix: handle very long inputs i: too-long
   ▶ docs: explain config no blank : no-blank-line
   ```

47. Один з розв'язків:

   ```bash
   git init -q r && cd r
   git commit -q --allow-empty -m "chore: init" && git tag v2.3.1
   for m in "feat(search): fuzzy matching" "fix: crash on resize" "docs: typo" "feat(api)!: remove legacy auth" "fix(db): connection leak"; do git commit -q --allow-empty -m "$m"; done
   last=$(git describe --tags --abbrev=0)
   log=$(git log --reverse --format=%s "$last"..HEAD)
   IFS=. read -r major minor patch <<< "${last#v}"
   if echo "$log" | grep -qE '^[a-z]+(\(.+\))?!:'; then next="$((major + 1)).0.0"
   elif echo "$log" | grep -q '^feat'; then next="$major.$((minor + 1)).0"
   else next="$major.$minor.$((patch + 1))"; fi
   echo "# v$next"
   echo "## Breaking"; echo "$log" | sed -nE 's/^[a-z]+(\((.+)\))?!: (.*)/- \3/p'
   echo "## Features"; echo "$log" | sed -nE 's/^feat(\((.+)\))?: (.*)/- \3/p'
   echo "## Fixes"; echo "$log" | sed -nE 's/^fix(\((.+)\))?: (.*)/- \3/p'
   ```

   Перевірка:

   ```text
   ▶ # v3.0.0
   ▶ ## Breaking
   ▶ - remove legacy auth
   ▶ ## Features
   ▶ - fuzzy matching
   ▶ ## Fixes
   ▶ - crash on resize
   ▶ - connection leak
   ```

48. Один з розв'язків:

   ```bash
   git init -q r && cd r
   git commit -q --allow-empty -m "Initial"
   pr() { git switch -q -c "$1" main; shift; for m in "$@"; do git commit -q --allow-empty -m "$m"; done; git switch -q main; }
   pr pr1 "Add header" "Style header"
   pr pr2 "Add footer" "fix footer typo"
   pr pr3 "Add sidebar"
   git merge -q --no-ff --no-edit -m "Merge pull request #1 from pr1" pr1
   git merge -q --squash pr2 > /dev/null 2>&1; git commit -q --allow-empty -m "Add footer (#2)"
   git rebase -q main pr3 && git switch -q main && git merge -q --ff-only pr3
   git log --graph --format=%s | sed 's/ *$//'
   echo "merges: $(git rev-list --merges --count main)"
   ```

   Перевірка:

   ```text
   ▶ * Add sidebar
   ▶ * Add footer (#2)
   ▶ *   Merge pull request #1 from pr1
   ▶ |\
   ▶ | * Style header
   ▶ | * Add header
   ▶ |/
   ▶ * Initial
   ▶ merges: 1
   ```

49. Один з розв'язків:

   ```bash
   git init -q r && cd r
   echo 1 > VERSION && git add . && git commit -q -m "Release 1.0" && git tag v1.0.0
   echo 2 > VERSION && git commit -q -am "Release 2.0" && git tag v2.0.0
   git branch release/1.x v1.0.0 && git branch release/2.x v2.0.0
   echo patched > security && git add . && git commit -q -m "fix: sanitize input"
   fix=$(git rev-parse HEAD)
   for line in 1 2; do
     git switch -q "release/$line.x"
     git cherry-pick -x "$fix" > /dev/null
     git tag "v$line.0.1"
   done
   git switch -q main
   for t in $(git tag --sort=v:refname); do
     if git log --format=%B "$t" | grep -q "cherry picked from commit $fix" || git merge-base --is-ancestor "$fix" "$t"; then echo "$t: fixed"; else echo "$t: vulnerable"; fi
   done
   ```

   Перевірка:

   ```text
   ▶ v1.0.0: vulnerable
   ▶ v1.0.1: fixed
   ▶ v2.0.0: vulnerable
   ▶ v2.0.1: fixed
   ```

50. Один з розв'язків:

   ```bash
   git init -q r && cd r
   git commit -q --allow-empty -m "Initial"
   echo code > app.js && echo test > app.test.js && echo docs > README.md
   git add . && git commit -q -m "Big change"
   before=$(git rev-parse HEAD^{tree})
   GIT_SEQUENCE_EDITOR="sed -i '' 's/^pick/edit/'" git rebase -q -i HEAD~1 2>/dev/null
   git reset -q HEAD~1
   git add app.js && git commit -q -m "feat: add app"
   git add app.test.js && git commit -q -m "test: cover app"
   git add README.md && git commit -q -m "docs: describe app"
   git rebase --continue 2>/dev/null
   git log --format=%s | tr '\n' '|'; echo
   [ "$(git rev-parse HEAD^{tree})" = "$before" ] && echo "tree unchanged"
   ```

   Перевірка:

   ```text
   ▶ docs: describe app|test: cover app|feat: add app|Initial|
   ▶ tree unchanged
   ```
