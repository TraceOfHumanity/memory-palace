# Перегляд історії: log, ревізії, діапазони, diff, blame

Історія Git — граф знімків, і більшість щоденних питань — це запити до цього графа: «що змінилося з минулого релізу?», «які коміти є в моїй гілці, але ще не в `main`?», «хто й навіщо змінив цей рядок?», «коли з'явився виклик цієї функції?». Ця нотатка про мову ревізій (`HEAD~2`, `main^2`, `@{u}`, `:/fix`), діапазони (`A..B`, `A...B`, `^A`), фільтри й формати `git log`, пошук у змінах (`-S`, `-G`, `-L`), усі режими `git diff`, а також `show`, `blame`, `shortlog`, `describe` і `grep`.

Пов'язані нотатки: [03-object-model.md](03-object-model.md), [05-undoing-changes.md](05-undoing-changes.md), [06.1-branches.md](06.1-branches.md), [09-debugging-and-patches.md](09-debugging-and-patches.md).

Кожен сценарій виконується в порожньому каталозі `/work`; час комітів фіксований (кожна команда git додає хвилину від 15 січня 2026, 12:00 +0200).

## 1. Мова ревізій

Більшість команд приймають «ревізію» — вираз, що обчислюється в об'єкт.

| Вираз | Значення |
|---|---|
| `a1b2c3d` | хеш, скорочений до унікального префікса (мінімум 4 символи) |
| `main`, `v1.0`, `origin/main` | ім'я посилання (пошук у `refs/`, `refs/tags/`, `refs/heads/`, `refs/remotes/`) |
| `HEAD`, `@` | поточний коміт |
| `rev~n` | n-й предок за **першими** батьками |
| `rev^`, `rev^n` | перший / n-й батько (важливо для комітів злиття) |
| `rev^{tree}`, `rev^{commit}` | об'єкт певного типу |
| `rev:path` | blob або tree за шляхом у коміті |
| `:path`, `:2:path` | вміст в індексі (стадія 0, або 2 — «наша» сторона конфлікту) |
| `@{-1}` | попередня гілка (`git switch -` використовує це) |
| `main@{1}`, `HEAD@{2}` | попереднє значення посилання за reflog |
| `main@{yesterday}`, `@{2.hours.ago}` | значення посилання в момент часу (лише локальний reflog!) |
| `@{u}`, `@{upstream}`, `@{push}` | гілка, з якою синхронізується поточна |
| `:/fix login` | наймолодший коміт, повідомлення якого містить текст (регулярний вираз) |
| `HEAD^{/fix}` | те саме, але серед предків HEAD |

```bash
git init -q r && cd r
for i in 1 2 3 4; do echo "$i" > f; git add f; git commit -q -m "c$i"; done
git log -1 --format=%s HEAD~1
git log -1 --format=%s HEAD^^
git log -1 --format=%s HEAD~3
git log -1 --format=%s ':/c2'
git show HEAD~2:f
```

```text
▶ c3
▶ c2
▶ c1
▶ c2
▶ 2
```

### `~` і `^` у комітах злиття

Коміт злиття має кількох батьків: `^1` — гілка, **в яку** зливали, `^2` — гілка, **яку** зливали. `~n` завжди йде за першим батьком.

```bash
git init -q r && cd r
echo base > f && git add f && git commit -q -m base
git switch -q -c feature && echo x > x && git add x && git commit -q -m "feature work"
git switch -q main && echo y > y && git add y && git commit -q -m "main work"
git merge -q --no-edit feature
git log --format=%s -1 HEAD^1
git log --format=%s -1 HEAD^2
git log --format=%s -1 HEAD~1
git log --format=%s -1 HEAD^2~1
git log --graph --format=%s
```

```text
▶ main work
▶ feature work
▶ main work
▶ base
▶ *   Merge branch 'feature'
▶ |\
▶ | * feature work
▶ * | main work
▶ |/
▶ * base
```

Корисне правило: `~` рухається «вглиб» історії по головній лінії, `^n` обирає «вшир» одного з батьків злиття. Їх можна комбінувати: `HEAD^2~1` — батько верхнього коміту злитої гілки.

## 2. Діапазони

`git log X` показує все, що **досяжне** з X. Діапазони — множинні операції над досяжністю.

| Запис | Значення |
|---|---|
| `A..B` | досяжне з B, але не з A («що є в B, чого немає в A») |
| `^A B` | те саме |
| `A...B` | досяжне з одного з них, але не з обох (симетрична різниця) |
| `--not A B` | заперечення для решти аргументів |
| `B --not A C` | є в B, немає ні в A, ні в C |
| `A..` | `A..HEAD` |
| `@{u}..` | локальні коміти, ще не надіслані |
| `..@{u}` | віддалені коміти, ще не отримані |

```bash
git init -q r && cd r
echo 0 > f && git add f && git commit -q -m base
git switch -q -c feature
for i in 1 2; do echo "f$i" >> f; git commit -q -am "feature $i"; done
git switch -q main
echo m > m && git add m && git commit -q -m "main 1"
git log --format=%s main..feature
git log --format=%s feature..main
git log --format=%s main...feature
git log --format='%m %s' --left-right main...feature
git rev-list --count --left-right main...feature
```

```text
▶ feature 2
▶ feature 1
▶ main 1
▶ main 1
▶ feature 2
▶ feature 1
▶ < main 1
▶ > feature 2
▶ > feature 1
▶ 1	2
```

`--left-right` позначає, з якого боку коміт (`<` — лівий, `>` — правий); `--count` з ним дає «відстань» між гілками — те, що показує `git status` як «ahead 2, behind 1».

Для `git diff` значення крапок **інше** ([розділ 5](#5-git-diff)).

## 3. `git log`: фільтри і формат

### Обмеження

| Опція | Дія |
|---|---|
| `-n 5`, `-5` | кількість |
| `--since`, `--until`, `--after`, `--before` | за датою комітера |
| `--author`, `--committer` | регулярний вираз за ім'ям і поштою |
| `--grep=pat` (`-i`, `--all-match`, `--invert-grep`) | за повідомленням |
| `-- path…` | лише коміти, що змінюють шляхи |
| `--follow -- file` | один файл з урахуванням перейменувань |
| `--merges`, `--no-merges` | лише злиття / без злиттів |
| `--first-parent` | лише головна лінія (без комітів злитих гілок) |
| `--all`, `--branches`, `--tags`, `--remotes` | від усіх посилань |
| `--reverse` | від старих до нових |
| `--diff-filter=AMDR` | лише коміти з доданими / зміненими / видаленими / перейменованими файлами |

```bash
git init -q r && cd r
echo a > a && git add a && git commit -q -m "feat: add a"
GIT_AUTHOR_NAME=Maria git commit -q --allow-empty -m "docs: readme"
mkdir src && echo s > src/s && git add src && git commit -q -m "feat: add src"
git rm -q a && git commit -q -m "chore: remove a"
git log --format=%s --grep='^feat'
git log --format=%s --author=Maria
git log --format=%s -- src
git log --format=%s --diff-filter=D
git log --format=%s --reverse -2
```

```text
▶ feat: add src
▶ feat: add a
▶ docs: readme
▶ feat: add src
▶ chore: remove a
▶ feat: add src
▶ chore: remove a
```

### Формат

| Опція | Вигляд |
|---|---|
| `--oneline` | `хеш тема` |
| `--graph` | ASCII-граф |
| `--decorate` | імена гілок і тегів |
| `--stat`, `--shortstat`, `--name-only`, `--name-status` | змінені файли |
| `-p` | повний diff |
| `--format=…` (`--pretty=format:`) | власний формат |
| `--date=iso|short|relative|format:%Y` | формат дат |
| `--abbrev-commit`, `--no-abbrev` | довжина хешів |

| Плейсхолдер | Значення |
|---|---|
| `%H`, `%h` | хеш, скорочений хеш |
| `%T`, `%P` | хеш дерева, хеші батьків |
| `%an`, `%ae`, `%ad`, `%ar` | автор: ім'я, пошта, дата, відносна дата |
| `%cn`, `%cd` | комітер |
| `%s`, `%b`, `%B` | тема, тіло, повне повідомлення |
| `%d`, `%D` | імена посилань |
| `%(trailers:key=Closes)` | трейлери |
| `%n`, `%x09` | новий рядок, табуляція |
| `%C(yellow)…%Creset` | кольори |

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m "First" -m "Closes: #7"
git tag v1
echo 2 > f && git commit -q -am "Second"
git log --format='%h|%an|%ad|%s%d' --date=short
git log -1 --format='%(trailers:key=Closes,valueonly)' HEAD~1
git log --oneline --decorate --stat -1 | sed 's/ *$//'
```

```text
▶ d9cf0b9|Alex Dev|2026-01-15|Second (HEAD -> main)
▶ 5d994f0|Alex Dev|2026-01-15|First (tag: v1)
▶ #7
▶
▶ d9cf0b9 (HEAD -> main) Second
▶  f | 2 +-
▶  1 file changed, 1 insertion(+), 1 deletion(-)
```

## 4. Пошук у змінах

| Опція | Знаходить коміти, де |
|---|---|
| `-S text` («кирка», pickaxe) | змінилася **кількість входжень** рядка (додано або видалено) |
| `-G regex` | у доданих чи видалених рядках diff є збіг |
| `-L start,end:file` | змінювався діапазон рядків (історія фрагмента) |
| `-L :func:file` | змінювалась функція |
| `--grep` | збіг у повідомленні коміту |

```bash
git init -q r && cd r
printf 'function login() {}\n' > auth.js && git add . && git commit -q -m "Add login"
printf 'function login() {}\nfunction logout() {}\n' > auth.js && git commit -q -am "Add logout"
printf 'function login(user) {}\nfunction logout() {}\n' > auth.js && git commit -q -am "Login takes user"
printf 'function signIn(user) {}\nfunction logout() {}\n' > auth.js && git commit -q -am "Rename login"
git log --format=%s -S 'login('
git log --format=%s -G 'login\('
git log --format=%s -S logout
```

```text
▶ Rename login
▶ Add login
▶ Rename login
▶ Login takes user
▶ Add login
▶ Add logout
```

`-S login(` не знаходить «Login takes user»: кількість входжень `login(` не змінилася, а `-G` бачить змінений рядок. `-S` — швидкий спосіб знайти, коли з'явилося або зникло ім'я; `-G` — коли змінювалися рядки з ним.

## 5. `git diff`

| Команда | Порівнює |
|---|---|
| `git diff` | робоче дерево ↔ індекс |
| `git diff --staged` | індекс ↔ HEAD |
| `git diff HEAD` | робоче дерево ↔ HEAD |
| `git diff A B`, `git diff A..B` | коміт A ↔ коміт B (дві крапки тут = пробіл) |
| `git diff A...B` | **спільний предок** A і B ↔ B («що змінила гілка B») |
| `git diff A -- path` | лише шлях |
| `git diff --no-index a b` | два будь-які файли поза Git |

```bash
git init -q r && cd r
echo base > f && git add f && git commit -q -m base
git switch -q -c feature && echo feature >> f && git commit -q -am feature
git switch -q main && echo main > g && git add g && git commit -q -m main
git diff --name-status main feature
git diff --name-status main...feature
```

```text
▶ M	f
▶ D	g
▶ M	f
```

`main feature` показує, що в `feature` немає файлу `g` (бо його додано в `main` пізніше), а `main...feature` — лише внесок гілки: саме так показують зміни pull request.

### Опції виводу

| Опція | Дія |
|---|---|
| `--stat`, `--numstat`, `--shortstat` | статистика |
| `--name-only`, `--name-status` | лише шляхи |
| `-U<n>`, `--function-context` | рядки контексту |
| `-w`, `--ignore-space-change`, `--ignore-blank-lines` | ігнорувати пробіли |
| `--word-diff`, `--color-words` | різниця за словами |
| `--color-moved` | підсвітити переміщені блоки |
| `-M`, `-C` | виявляти перейменування / копіювання |
| `--diff-algorithm=histogram|patience|minimal` | алгоритм |
| `--check` | помилки пробілів (кінцеві пробіли, конфліктні маркери) |
| `--quiet`, `--exit-code` | код виходу 1, якщо є відмінності |

```bash
git init -q r && cd r
echo "the quick brown fox" > t && git add t && git commit -q -m base
echo "the  quick red fox" > t
git diff --word-diff | tail -1
git diff --numstat
git diff --quiet; echo "exit=$?"
```

```text
▶ the  quick [-brown-]{+red+} fox
▶ 1	1	t
▶ exit=1
```

### Формат unified diff

```bash
git init -q r && cd r
printf '%s\n' a b c d e f g > f && git add f && git commit -q -m base
printf '%s\n' a b C d e f g h > f
git diff
```

```text
▶ diff --git a/f b/f
▶ index f9d9a01..8921ce4 100644
▶ --- a/f
▶ +++ b/f
▶ @@ -1,7 +1,8 @@
▶  a
▶  b
▶ -c
▶ +C
▶  d
▶  e
▶  f
▶  g
▶ +h
```

| Частина | Значення |
|---|---|
| `diff --git a/f b/f` | шляхи до і після |
| `index 1234567..89abcde 100644` | хеші blob'ів до/після і режим |
| `--- a/f`, `+++ b/f` | «старий» і «новий» файли |
| `@@ -1,7 +1,8 @@` | фрагмент: починаючи з рядка 1, 7 рядків у старому → 8 у новому |
| ` ` / `-` / `+` | контекст / видалений / доданий рядок |

Саме цей формат приймають `git apply` і `patch`.

## 6. `git show`

`git show` — універсальний переглядач об'єктів: для коміту — метадані й diff, для тегу — тег і об'єкт, для дерева — список, для blob — вміст.

```bash
git init -q r && cd r
mkdir d && echo 1 > d/f && git add . && git commit -q -m "Add f"
echo 2 > d/f && git commit -q -am "Change f"
git show --stat --format='%s' HEAD | sed 's/ *$//'
git show HEAD~1:d/f
git show HEAD:d
git show -s --format='%h %s' HEAD~1
```

```text
▶ Change f
▶
▶  d/f | 2 +-
▶  1 file changed, 1 insertion(+), 1 deletion(-)
▶ 1
▶ tree HEAD:d
▶
▶ f
▶ f01d5f2 Add f
```

## 7. `git blame`

`git blame` показує для кожного рядка коміт, автора й дату останньої зміни.

| Опція | Дія |
|---|---|
| `-L 10,20`, `-L :func` | лише діапазон |
| `-w` | ігнорувати зміни пробілів |
| `-M`, `-C`, `-C -C` | бачити рядки, переміщені в межах файлу / скопійовані з інших файлів |
| `--ignore-rev hash`, `--ignore-revs-file .git-blame-ignore-revs` | пропустити коміти масового форматування |
| `-e`, `--date`, `--porcelain` | пошта, дата, машинний формат |
| `rev -- file` | blame на стан у минулому |

```bash
git init -q r && cd r
printf 'one\ntwo\n' > f && git add f && git commit -q -m first
GIT_AUTHOR_NAME=Maria git commit -q --allow-empty -m noop
printf 'one\nTWO\nthree\n' > f && GIT_AUTHOR_NAME=Maria git commit -q -am "Maria edits"
git blame --line-porcelain f | awk '/^author /{a=$2} /^\t/{print a ": " substr($0, 2)}'
git blame --porcelain -L 2,2 f | grep -E '^(author |summary)'
```

```text
▶ Alex: one
▶ Maria: TWO
▶ Maria: three
▶ author Maria
▶ summary Maria edits
```

Порада: коміт масового переформатування (prettier, black) додайте у `.git-blame-ignore-revs` і налаштуйте `git config blame.ignoreRevsFile .git-blame-ignore-revs`, щоб `blame` показував справжніх авторів логіки. GitHub підтримує цей файл автоматично.

## 8. Підсумки історії: shortlog, describe, rev-list

```bash
git init -q r && cd r
for n in Alex Maria Alex Ivan Alex; do echo "$n" >> f; git add f; GIT_AUTHOR_NAME=$n git commit -q -m "work by $n"; done
git tag -a v1.0 -m "v1.0" HEAD~2
git shortlog -sn HEAD
git describe
git describe --abbrev=0
git rev-list --count HEAD
git rev-list --count v1.0..HEAD
```

```text
▶      3	Alex
▶      1	Ivan
▶      1	Maria
▶ v1.0-2-g4b36e13
▶ v1.0
▶ 5
▶ 2
```

| Команда | Дія |
|---|---|
| `git shortlog -sn` | кількість комітів на автора |
| `git describe` | `тег-кількість-gхеш` — найближчий анотований тег (для версій збірки) |
| `git describe --tags`, `--abbrev=0`, `--dirty` | з легковаговими тегами; лише тег; позначка незакомічених змін |
| `git rev-list` | низькорівневий `log`: лише хеші, для скриптів |
| `git merge-base A B` | найкращий спільний предок |
| `git name-rev hash` | ім'я коміту відносно гілок і тегів |

`.mailmap` у корені об'єднує різні імена й пошти однієї людини для `shortlog`, `log` і `blame`.

## 9. `git grep`

`git grep` шукає по відстежуваних файлах — швидше за `grep -r`, бо ігнорує `node_modules` та інше невідстежуване, і вміє шукати в будь-якій ревізії без перемикання.

```bash
git init -q r && cd r
printf 'TODO: refactor\nconst x = 1\n' > a.js && printf 'const y = 2\n' > b.js
git add . && git commit -q -m one
printf 'done\nconst x = 1\n' > a.js && git commit -q -am two
echo "TODO: untracked" > c.js
git grep -n TODO
git grep -n TODO HEAD~1
git grep -c const
git grep -l -e TODO --or -e 'y =' HEAD~1
```

```text
▶ HEAD~1:a.js:1:TODO: refactor
▶ a.js:1
▶ b.js:1
▶ HEAD~1:a.js
▶ HEAD~1:b.js
```

## Кілька способів зрозуміти

**1. Як навігація графом.** Ревізія — маршрут: «від HEAD два кроки назад за першими батьками» (`HEAD~2`), «другий батько злиття» (`^2`). Діапазон — множинна операція над досяжними вершинами.

**2. Як запит до бази даних.** `git log` — це SELECT: діапазон визначає множину, `--author`, `--grep`, `-S`, `-- path` — умови WHERE, `--format` — список стовпців, `--reverse` — ORDER BY.

**3. Як порівняння знімків.** Diff не зберігається — він обчислюється з двох знімків. Тому можна порівняти будь-які два стани (коміти, індекс, робоче дерево, файли поза Git) з різними алгоритмами й налаштуваннями.

**4. Як археологія.** `blame` каже, хто останнім торкався рядка, `log -L` показує всю історію фрагмента, `-S` знаходить момент появи символу, а повідомлення комітів (і посилання на задачі в них) пояснюють «чому». Якість цієї археології залежить від якості комітів.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| плутати `~` і `^` після злиття | потрапляєте не в ту гілку | `^2` — злита гілка, `~n` — по першому батьку |
| `git diff main..feature` для огляду PR | бачите й зміни з `main`, яких немає в гілці | `git diff main...feature` |
| `git log main...feature` замість `..` | бачите коміти обох боків | `main..feature` для «що в feature» |
| `@{yesterday}` на свіжому клоні | reflog порожній, дати локальні | дати комітів: `--since`, `--until` |
| `git log file` після перейменування | історія обривається | `git log --follow -- file` |
| пошук рядка через `--grep` | шукає в повідомленнях, а не в коді | `-S` або `-G` |
| `blame` після масового форматування | усі рядки «належать» коміту форматера | `--ignore-revs-file` |
| розбір `git log` без `--format` у скриптах | ламається від налаштувань користувача | `--format` або `rev-list`, `--no-color` |

## Шпаргалка

```bash
HEAD~2  HEAD^2  @{-1}  main@{1}  @{u}  :/text  rev:path  :path
git log A..B; git log A...B --left-right; git rev-list --count --left-right A...B
git log --oneline --graph --decorate --all; --first-parent; --no-merges; --follow -- file
git log --author= --grep= --since= -S text -G regex -L :func:file --diff-filter=D
git log --format='%h %an %ad %s' --date=short
git diff | --staged | HEAD | A B | A...B ; --stat --name-status -w --word-diff --check --quiet
git show rev[:path]; git blame -L a,b -w -C file; git shortlog -sn; git describe [--tags --dirty]; git grep -n pat [rev]
```

## Задачі для закріплення

У задачах кожен сценарій виконується в порожньому каталозі `/work`; час комітів фіксований.

### Рівень 1. Ревізії

**1.** Що виведе сценарій?

```bash
git init -q r && cd r
for i in 1 2 3 4 5; do echo "$i" > f; git add f; git commit -q -m "c$i"; done
git log -1 --format=%s HEAD~2
git log -1 --format=%s HEAD^^^
git log -1 --format=%s HEAD~1^
git show HEAD~4:f
```

**2.** Що виведе сценарій?

```bash
git init -q r && cd r
echo a > f && git add f && git commit -q -m "Initial setup"
echo b > f && git commit -q -am "Fix login bug"
echo c > f && git commit -q -am "Add tests"
echo d > f && git commit -q -am "Fix logout bug"
git log -1 --format=%s ':/Fix'
git log -1 --format=%s ':/login'
git log -1 --format=%s 'HEAD~1^{/Fix}'
```

**3.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
git switch -q -c feature
git switch -q main
git switch -q -
git branch --show-current
git rev-parse --abbrev-ref @{-1}
```

**4.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
echo 2 > f && git commit -q -am two
echo 3 > f && git commit -q -am three
git reset -q --hard HEAD~2
git log -1 --format=%s 'main@{0}'
git log -1 --format=%s 'main@{1}'
git log -1 --format=%s 'main@{2}'
```

**5.** Що виведе сценарій?

```bash
git init -q r && cd r
echo base > f && git add f && git commit -q -m base
git switch -q -c side && echo s1 > s && git add s && git commit -q -m s1 && echo s2 > s && git commit -q -am s2
git switch -q main && echo m1 > m && git add m && git commit -q -m m1
git merge -q --no-edit side
git log -1 --format=%s HEAD^
git log -1 --format=%s HEAD^2
git log -1 --format=%s HEAD^2^
git log -1 --format=%s HEAD~2
```

**6.** Що виведе сценарій?

```bash
git init -q r && cd r
mkdir dir && echo inside > dir/file && git add . && git commit -q -m one
git cat-file -t HEAD:dir
git cat-file -t HEAD:dir/file
git show HEAD:dir/file
git rev-parse HEAD:missing 2>&1 | head -1 | cut -d: -f1
```

### Рівень 2. Діапазони

**7.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 0 > f && git add f && git commit -q -m base
git switch -q -c topic
echo t1 > t && git add t && git commit -q -m t1
echo t2 > t && git commit -q -am t2
git switch -q main
echo m1 > m && git add m && git commit -q -m m1
git log --format=%s main..topic | tr '\n' ' '; echo
git log --format=%s topic..main | tr '\n' ' '; echo
git log --format=%s ^main topic | tr '\n' ' '; echo
git rev-list --count main...topic
```

**8.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 0 > f && git add f && git commit -q -m base
git switch -q -c a && echo a > a && git add a && git commit -q -m a1
git switch -q main && git switch -q -c b && echo b > b && git add b && git commit -q -m b1
git switch -q main && echo m > m && git add m && git commit -q -m m1
git log --format=%s a b --not main | sort | tr '\n' ' '; echo
git log --format=%s main --not a b | tr '\n' ' '; echo
git log --format=%s --all --not main | sort | tr '\n' ' '; echo
```

**9.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 0 > f && git add f && git commit -q -m base
git switch -q -c x && echo 1 > x && git add x && git commit -q -m x1
git switch -q main && echo 1 > y && git add y && git commit -q -m y1 && echo 2 > y && git commit -q -am y2
git log --format='%m %s' --left-right main...x
git rev-list --left-right --count main...x
```

**10.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 0 > f && git add f && git commit -q -m base
git switch -q -c feature && echo 1 > g && git add g && git commit -q -m feature
git log --format=%s main..feature | wc -l | tr -d ' '
git log --format=%s feature..main | wc -l | tr -d ' '
git log --format=%s feature.. | wc -l | tr -d ' '
git merge-base main feature | xargs git log -1 --format=%s
```

**11.** Що виведе сценарій?

```bash
git init -q r && cd r
for i in 1 2 3 4 5 6; do echo "$i" > f; git add f; git commit -q -m "c$i"; done
git log --format=%s HEAD~4..HEAD~1 | tr '\n' ' '; echo
git log --format=%s --reverse HEAD~3.. | tr '\n' ' '; echo
git log --format=%s -2 --skip=1 | tr '\n' ' '; echo
```

### Рівень 3. Фільтри log

**12.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m "fix: crash on start"
git commit -q --allow-empty -m "feat: dark mode"
git commit -q --allow-empty -m "Fix typo"
git commit -q --allow-empty -m "feat: export fix"
git log --format=%s --grep=fix | tr '\n' '|'; echo
git log --format=%s -i --grep=fix | wc -l | tr -d ' '
git log --format=%s --grep=feat --grep=fix --all-match
git log --format=%s --grep=fix --invert-grep -i
```

**13.** Що виведе сценарій?

```bash
git init -q r && cd r
GIT_AUTHOR_NAME="Maria Koval" GIT_AUTHOR_EMAIL="maria@corp.example" git commit -q --allow-empty -m m1
GIT_AUTHOR_NAME="Ivan" GIT_AUTHOR_EMAIL="ivan@home.example" git commit -q --allow-empty -m i1
git commit -q --allow-empty -m a1
git log --format=%s --author=corp
git log --format=%s --author=Maria --author=Ivan | tr '\n' ' '; echo
git log --format=%s --committer=Maria | wc -l | tr -d ' '
```

**14.** Що виведе сценарій?

```bash
git init -q r && cd r
mkdir api web && echo 1 > api/a && git add . && git commit -q -m "api 1"
echo 1 > web/w && git add . && git commit -q -m "web 1"
echo 2 > api/a && echo 2 > web/w && git commit -q -am "both"
git log --format=%s -- api | tr '\n' ' '; echo
git log --format=%s -- web/w | tr '\n' ' '; echo
git log --format=%s -- missing | wc -l | tr -d ' '
```

**15.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > a && echo 1 > b && git add . && git commit -q -m add
git mv a c && git commit -q -m rename
echo 2 > b && git commit -q -am modify
git rm -q b && git commit -q -m delete
for f in A R M D; do printf '%s:' $f; git log --format=%s --diff-filter=$f | tr '\n' ' '; echo; done
```

**16.** Що виведе сценарій?

```bash
git init -q r && cd r
echo base > f && git add f && git commit -q -m base
git switch -q -c f1 && echo 1 > a && git add a && git commit -q -m "f1 work"
git switch -q main && git merge -q --no-ff --no-edit f1
git switch -q -c f2 && echo 2 > b && git add b && git commit -q -m "f2 work"
git switch -q main && git merge -q --no-ff --no-edit f2
git log --format=%s --merges | wc -l | tr -d ' '
git log --format=%s --no-merges | tr '\n' ' '; echo
git log --format=%s --first-parent | tr '\n' '|'; echo
```

**17.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m old
echo 2 > f && git commit -q -am middle
echo 3 > f && git commit -q -am new
git log --format='%s %cd' --date=format:%H:%M
git log --format=%s --since='2026-01-15 12:04 +0200' | tr '\n' ' '; echo
git log --format=%s --until='2026-01-15 12:03 +0200' | tr '\n' ' '; echo
git log -1 --format=%cd --date=format:'%Y-%m-%d %H:%M' HEAD
```

### Рівень 4. Формати

**18.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m "Subject" -m "Body line"
git log --format='[%s]'
git log --format='[%b]'
git log --format='[%B]' | wc -l | tr -d ' '
```

**19.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
git tag v1 && git branch side
git log --format='%s%d'
git log --format='%D'
git switch -q --detach
git log --format='%D'
```

**20.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
echo 2 > f && git commit -q -am two
git log --format='%h %p' | awk '{print NF}' | tr '\n' ' '; echo
git log -1 --format='%ad' --date=iso
git log -1 --format='%ad' --date=short
git log -1 --format='%at'
```

**21.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m "Fix crash" -m "Closes: #12" -m "Co-authored-by: Maria <m@example.com>"
git log --format='%(trailers:key=Closes,valueonly)'
git log --format='%(trailers:only)' | grep -c ':'
git interpret-trailers --parse <<< $'Title\n\nReviewed-by: Ivan'
```

**22.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > a && echo 1 > b && git add . && git commit -q -m one
echo 2 > a && git rm -q b && echo n > c && git add . && git commit -q -m two
git log -1 --name-status --format=%s
git log -1 --shortstat --format= | sed 's/^ //'
git log -1 --numstat --format=
```

### Рівень 5. Пошук у змінах

**23.** Що виведе сценарій?

```bash
git init -q r && cd r
echo "const apiKey = 'x'" > c.js && git add . && git commit -q -m "add key"
echo "const apiKey = 'y'" > c.js && git commit -q -am "rotate key"
echo "const token = 'y'" > c.js && git commit -q -am "rename"
git log --format=%s -S apiKey | tr '\n' ' '; echo
git log --format=%s -G apiKey | tr '\n' ' '; echo
git log --format=%s -S "'y'" | tr '\n' ' '; echo
```

**24.** Що виведе сценарій?

```bash
git init -q r && cd r
printf '%s\n' a b c d e > f && git add f && git commit -q -m one
printf '%s\n' a B c d e > f && git commit -q -am two
printf '%s\n' a B c d E > f && git commit -q -am three
printf '%s\n' a B C d E > f && git commit -q -am four
git log --format=%s -L 2,3:f --no-patch | tr '\n' ' '; echo
git log --format=%s -L 5,5:f --no-patch | tr '\n' ' '; echo
```

**25.** Що виведе сценарій?

```bash
git init -q r && cd r
printf 'int add(int a) {\n  return a;\n}\n\nint sub(int a) {\n  return -a;\n}\n' > m.c && git add . && git commit -q -m one
sed -i '' 's/return -a/return 0 - a/' m.c && git commit -q -am "tweak sub"
sed -i '' 's/return a;/return a + 0;/' m.c && git commit -q -am "tweak add"
git log --format=%s -L :sub:m.c --no-patch | tr '\n' ' '; echo
git log --format=%s -L :add:m.c --no-patch | tr '\n' ' '; echo
```

### Рівень 6. diff

**26.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m base
echo 2 > f && git add f && echo 3 > f
git diff --numstat | cut -f1,2
git diff --staged | grep '^[-+][0-9]'
git diff HEAD | grep '^[-+][0-9]'
```

**27.** Що виведе сценарій?

```bash
git init -q r && cd r
echo base > f && git add f && git commit -q -m base
git switch -q -c feat && echo feat > a && git add a && git commit -q -m feat
git switch -q main && echo main > b && git add b && git commit -q -m main
git diff --name-status main feat | tr '\t' ' '
echo "--"
git diff --name-status main..feat | tr '\t' ' '
echo "--"
git diff --name-status main...feat | tr '\t' ' '
```

**28.** Що виведе сценарій?

```bash
git init -q r && cd r
printf 'a\nb\n' > f && git add f && git commit -q -m base
printf 'a  \nb\n\n' > f
git diff --check
echo "exit=$?"
git diff -w --stat | tail -1
git diff --ignore-blank-lines -w --quiet && echo "only whitespace"
```

**29.** Що виведе сценарій?

```bash
printf '%s\n' alpha beta gamma > one.txt
printf '%s\n' alpha BETA gamma > two.txt
git diff --no-index one.txt two.txt | grep '^[-+][a-zA-Z]'
git diff --no-index --quiet one.txt one.txt && echo "identical"
git diff --no-index --stat one.txt two.txt | tail -1
```

**30.** Що виведе сценарій?

```bash
git init -q r && cd r
printf '%s\n' 1 2 3 4 5 6 7 8 9 10 > f && git add f && git commit -q -m base
printf '%s\n' 1 2 3 4 X 6 7 8 9 10 > f
git diff | grep '^@@'
git diff -U1 | grep '^@@'
git diff -U0 | grep '^@@'
```

**31.** Що виведе сценарій?

```bash
git init -q r && cd r
echo "status = active" > c && git add c && git commit -q -m base
echo "status = inactive" > c
git diff --word-diff | tail -1
git diff --word-diff=porcelain | grep '^[-+][^-+]'
```

**32.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
git branch -q old
echo 2 > f && git commit -q -am two
git diff --stat old HEAD | tail -1
git diff --exit-code old old > /dev/null && echo "same"
git diff --exit-code --quiet old HEAD; echo "exit=$?"
```

**33.** Що виведе сценарій?

```bash
git init -q r && cd r
printf '%s\n' a b c d e f > f && git add f && git commit -q -m one
git mv f g && echo g >> g && git commit -q -am two
git diff --name-status HEAD~1 HEAD | tr '\t' ' '
git diff --name-status --no-renames HEAD~1 HEAD | tr '\t' ' '
git diff -M90% --name-status HEAD~1 HEAD | tr '\t' ' '
```

### Рівень 7. show, blame, describe

**34.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
git tag -a v1 -m "Version one"
git show v1 --stat --format='%s' | head -5 | sed 's/ *$//'
git show -s --format=%s 'v1^{commit}'
```

**35.** Що виведе сценарій?

```bash
git init -q r && cd r
printf 'x\ny\nz\n' > f && git add f && GIT_AUTHOR_NAME=Ann git commit -q -m one
printf 'x\nY\nz\n' > f && GIT_AUTHOR_NAME=Bob git commit -q -am two
git blame --porcelain f | grep '^author ' | uniq -c | awk '{print $1, $3}'
git blame -L 2,2 --porcelain f | grep '^summary'
git blame --porcelain HEAD~1 -- f | grep -c '^author Ann'
```

**36.** Що виведе сценарій?

```bash
git init -q r && cd r
printf 'if (a) {\n  run();\n}\n' > f && git add f && GIT_AUTHOR_NAME=Ann git commit -q -m logic
printf 'if (a) {\n    run();\n}\n' > f && GIT_AUTHOR_NAME=Fmt git commit -q -am format
git blame --porcelain -L 2,2 f | grep '^author '
git blame -w --porcelain -L 2,2 f | grep '^author '
git rev-parse HEAD > .git-blame-ignore-revs
git blame --ignore-revs-file .git-blame-ignore-revs --porcelain -L 2,2 f | grep '^author '
```

**37.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
git tag -a v1.0 -m v1.0
git describe
echo 2 > f && git commit -q -am two
echo 3 > f && git commit -q -am three
git describe | sed 's/-g[0-9a-f]*$/-gHASH/'
echo dirty >> f
git describe --dirty --abbrev=0
git tag v1.1-light
git describe --abbrev=0
git describe --tags --abbrev=0
```

**38.** Що виведе сценарій?

```bash
git init -q r && cd r
for n in Ann Bob Ann Ann Cid Bob; do GIT_AUTHOR_NAME=$n git commit -q --allow-empty -m "by $n"; done
git shortlog -sn HEAD | awk '{print $2, $1}'
printf 'Ann Real <ann@example.com> Ann <alex@example.com>\n' > .mailmap
git shortlog -sn HEAD | head -1 | awk '{print $2, $3, $1}'
```

### Рівень 8. grep

**39.** Що виведе сценарій?

```bash
git init -q r && cd r
mkdir src && echo "fetch(url)" > src/a.js && echo "fetch(api)" > src/b.js && echo "noop" > c.js
git add . && git commit -q -m one
echo "fetch(local)" > untracked.js
git grep -l fetch
git grep -c fetch -- src
git grep --untracked -l fetch | wc -l | tr -d ' '
```

**40.** Що виведе сценарій?

```bash
git init -q r && cd r
echo "old_api()" > a && git add a && git commit -q -m one
echo "new_api()" > a && git commit -q -am two
git grep old_api || echo "not in worktree"
git grep old_api HEAD~1
git grep -h new_api
```

### Рівень 9. Питання

**41.** Чим `A..B` відрізняється від `A...B` у `git log` і в `git diff`?

**42.** Як знайти коміт, у якому з'явився або зник певний рядок коду, і чим `-S` відрізняється від `-G`?

**43.** Що означають `HEAD~2`, `HEAD^2` і `HEAD@{2}` і чому їх легко сплутати?

**44.** Навіщо `--first-parent` і коли він корисний?

**45.** Чому `git blame` іноді показує не того автора і як отримати корисніший результат?

### Рівень 10. Практика

**46.** Напишіть функцію `ahead_behind BRANCH BASE`, що виводить рядок `BRANCH: ahead N, behind M` відносно BASE, і перевірте її на гілці, яка має 2 власні коміти, тоді як BASE отримала 3 нові.

**47.** Створіть журнал змін (changelog) з повідомлень у форматі Conventional Commits між двома тегами: розділи «Features» і «Fixes», у кожному — теми без префікса і короткий хеш.

**48.** Напишіть сценарій, що для кожного файлу в репозиторії виводить кількість комітів, які його змінювали, відсортовано за спаданням («гарячі точки» коду).

**49.** Покажіть, що pull request треба переглядати через `...`: створіть гілку, яка змінила `feature.txt`, тоді як `main` після розгалуження змінив `main.txt`, і виведіть списки змінених файлів для `git diff main feature` і `git diff main...feature`, а також кількість комітів, які принесе злиття.

**50.** Напишіть сценарій-звіт: для кожного автора виведіть кількість комітів і сумарну кількість доданих і видалених рядків (через `--numstat`), відсортовано за кількістю комітів.

### Відповіді

1. Результат:

   ```text
   ▶ c3
   ▶ c2
   ▶ c3
   ▶ 1
   ```

2. Результат:

   ```text
   ▶ Fix logout bug
   ▶ Fix login bug
   ▶ Fix login bug
   ```

3. Результат:

   ```text
   ▶ feature
   ▶ main
   ```

4. Результат:

   ```text
   ▶ one
   ▶ three
   ▶ two
   ```

5. Результат:

   ```text
   ▶ m1
   ▶ s2
   ▶ s1
   ▶ base
   ```

6. Результат:

   ```text
   ▶ tree
   ▶ blob
   ▶ inside
   ▶ fatal
   ```

7. Результат:

   ```text
   ▶ t2 t1
   ▶ m1
   ▶ t2 t1
   ▶ 3
   ```

8. Результат:

   ```text
   ▶ a1 b1
   ▶ m1
   ▶ a1 b1
   ```

9. Результат:

   ```text
   ▶ < y2
   ▶ < y1
   ▶ > x1
   ▶ 2	1
   ```

10. Результат:

   ```text
   ▶ 1
   ▶ 0
   ▶ 0
   ▶ base
   ```

11. Результат:

   ```text
   ▶ c5 c4 c3
   ▶ c4 c5 c6
   ▶ c5 c4
   ```

12. Результат:

   ```text
   ▶ feat: export fix|fix: crash on start|
   ▶ 3
   ▶ feat: export fix
   ▶ feat: dark mode
   ```

13. Результат:

   ```text
   ▶ m1
   ▶ i1 m1
   ▶ 0
   ```

14. Результат:

   ```text
   ▶ both api 1
   ▶ both web 1
   ▶ 0
   ```

15. Результат:

   ```text
   ▶ A:add
   ▶ R:rename
   ▶ M:modify
   ▶ D:delete
   ```

16. Результат:

   ```text
   ▶ 2
   ▶ f2 work f1 work base
   ▶ Merge branch 'f2'|Merge branch 'f1'|base|
   ```

17. Результат:

   ```text
   ▶ new 12:05
   ▶ middle 12:04
   ▶ old 12:03
   ▶ new middle
   ▶ old
   ▶ 2026-01-15 12:05
   ```

18. Результат:

   ```text
   ▶ [Subject]
   ▶ [Body line
   ▶ ]
   ▶ 4
   ```

19. Результат:

   ```text
   ▶ one (HEAD -> main, tag: v1, side)
   ▶ HEAD -> main, tag: v1, side
   ▶ HEAD, tag: v1, side, main
   ```

20. Результат:

   ```text
   ▶ 2 1
   ▶ 2026-01-15 12:04:00 +0200
   ▶ 2026-01-15
   ▶ 1768471440
   ```

21. Результат:

   ```text
   ▶
   ▶ 1
   ▶ Reviewed-by: Ivan
   ```

22. Результат:

   ```text
   ▶ two
   ▶
   ▶ M	a
   ▶ D	b
   ▶ A	c
   ▶ 3 files changed, 2 insertions(+), 2 deletions(-)
   ▶ 1	1	a
   ▶ 0	1	b
   ▶ 1	0	c
   ```

23. Результат:

   ```text
   ▶ rename add key
   ▶ rename rotate key add key
   ▶ rotate key
   ```

24. Результат:

   ```text
   ▶ four two one
   ▶ three one
   ```

25. Результат:

   ```text
   ▶ tweak sub one
   ▶ tweak add one
   ```

26. Результат:

   ```text
   ▶ 1	1
   ▶ -1
   ▶ +2
   ▶ -1
   ▶ +3
   ```

27. Результат:

   ```text
   ▶ A a
   ▶ D b
   ▶ --
   ▶ A a
   ▶ D b
   ▶ --
   ▶ A a
   ```

28. Результат:

   ```text
   ▶ f:1: trailing whitespace.
   ▶ +a
   ▶ f:3: new blank line at EOF.
   ▶ exit=2
   ▶  1 file changed, 1 insertion(+)
   ▶ only whitespace
   ```

29. Результат:

   ```text
   ▶ -beta
   ▶ +BETA
   ▶ identical
   ▶  1 file changed, 1 insertion(+), 1 deletion(-)
   ```

30. Результат:

   ```text
   ▶ @@ -2,7 +2,7 @@
   ▶ @@ -4,3 +4,3 @@
   ▶ @@ -5 +5 @@
   ```

31. Результат:

   ```text
   ▶ status = [-active-]{+inactive+}
   ▶ -active
   ▶ +inactive
   ```

32. Результат:

   ```text
   ▶  1 file changed, 1 insertion(+), 1 deletion(-)
   ▶ same
   ▶ exit=1
   ```

33. Результат:

   ```text
   ▶ R085 f g
   ▶ D f
   ▶ A g
   ▶ D f
   ▶ A g
   ```

34. Результат:

   ```text
   ▶ tag v1
   ▶ Tagger: Alex Dev <alex@example.com>
   ▶
   ▶ Version one
   ▶ one
   ▶ one
   ```

35. Результат:

   ```text
   ▶ 1 Ann
   ▶ 1 Bob
   ▶ summary two
   ▶ 1
   ```

36. Результат:

   ```text
   ▶ author Fmt
   ▶ author Ann
   ▶ author Ann
   ```

37. Результат:

   ```text
   ▶ v1.0
   ▶ v1.0-2-gHASH
   ▶ v1.0-dirty
   ▶ v1.0
   ▶ v1.1-light
   ```

38. Результат:

   ```text
   ▶ Ann 3
   ▶ Bob 2
   ▶ Cid 1
   ▶ Ann Real 3
   ```

39. Результат:

   ```text
   ▶ src/a.js
   ▶ src/b.js
   ▶ src/a.js:1
   ▶ src/b.js:1
   ▶ 3
   ```

40. Результат:

   ```text
   ▶ not in worktree
   ▶ HEAD~1:a:old_api()
   ▶ new_api()
   ```

41. У `git log` (та інших командах, що перебирають коміти) `A..B` означає коміти, досяжні з B, але не з A, тобто «що є в B, чого ще немає в A»; так дивляться, які коміти гілка feature додає до main (`main..feature`) або що ще не надіслано на сервер (`@{u}..`). `A...B` — симетрична різниця: коміти, досяжні з будь-якої сторони, але не з обох; з `--left-right` видно, з якого боку кожен коміт, а з `--count` — скільки комітів «попереду» і «позаду». У `git diff` значення інші, бо diff порівнює два знімки, а не множини комітів: `git diff A..B` — те саме, що `git diff A B`, просто порівняння двох комітів; а `git diff A...B` порівнює спільного предка A і B з B, тобто показує лише зміни, внесені гілкою B з моменту розгалуження, без змін, що з'явилися в A. Саме `main...feature` відповідає diff у pull request.

42. Найпряміший спосіб — «кирка» `git log -S 'text'`: вона знаходить коміти, у яких змінилася кількість входжень рядка у файлах, тобто де його додали або видалили. Це швидко і дає точну відповідь на «коли з'явився виклик цієї функції» чи «коли видалили цю константу». `-G regex` знаходить коміти, у diff яких є доданий чи видалений рядок, що відповідає регулярному виразу, — тобто він бачить і зміни рядків, де текст залишився, але сам рядок змінено (наприклад, змінили аргументи функції), чого `-S` не помітить. Обидва зручно поєднувати з `-p`, `--` шляхом і `--all`. Для історії конкретного фрагмента є `git log -L start,end:file` або `-L :function:file`, а для поточного стану рядка — `git blame`, після чого можна пройти глибше через `git blame rev^ -- file`. Якщо коміт зламав поведінку, а не текст, допомагає `git bisect` ([09-debugging-and-patches.md](09-debugging-and-patches.md)).

43. Усі три вирази мають «два», але рухаються по різних осях. `HEAD~2` — дідусь поточного коміту за першими батьками: два кроки назад головною лінією історії. `HEAD^2` — другий батько поточного коміту; він існує лише для комітів злиття і означає верхівку гілки, яку злили. Для звичайного коміту `HEAD^2` — помилка, а `HEAD^` = `HEAD^1` = `HEAD~1`. `HEAD@{2}` — зовсім інша вісь: це значення HEAD два кроки тому за локальним reflog, тобто де HEAD був до двох останніх переміщень (комітів, перемикань, reset). Воно залежить від ваших дій, а не від структури історії, і відрізняється на кожній машині. Тому для навігації історією використовують `~` і `^`, а `@{n}` — для відновлення після помилкових `reset`, `rebase` чи `amend` ([05-undoing-changes.md](05-undoing-changes.md)).

44. У репозиторіях, де зміни потрапляють у main через коміти злиття, історія містить усі проміжні коміти кожної гілки, і `git log` перемежовує їх за датою, що ускладнює читання. `--first-parent` змушує обхід іти лише за першими батьками, тобто по головній лінії гілки: ви бачите послідовність злиттів pull request і прямих комітів у main, а не внутрішню історію кожної гілки. Це корисно для огляду «що потрапило в main і коли», для генерації журналу змін за злиттями, для `git bisect --first-parent`, щоб шукати поломку серед злиттів, а не всередині незавершених гілок, і для `git describe --first-parent`. Важливо, що це працює добре, лише якщо злиття робилися дисципліновано (перший батько — справді основна гілка); злиття main у feature з подальшим fast-forward main порушує цю властивість («foxtrot merge»).

45. `blame` показує коміт, який останнім змінив кожен рядок у поточному вигляді, а це не обов'язково той, хто написав логіку. Типові причини: масове форматування чи зміна відступів, перенесення коду між файлами або в межах файлу, перейменування, механічні заміни. Покращити результат допомагають опції: `-w` ігнорує зміни пробілів; `-M` виявляє рядки, переміщені в межах файлу, а `-C` (до трьох разів) — скопійовані чи перенесені з інших файлів того самого коміту або всієї історії; `--ignore-rev` і файл `.git-blame-ignore-revs`, налаштований через `blame.ignoreRevsFile`, змушують пропускати коміти масового форматування. Якщо потрібна історія рядка глибше, запускають `git blame <коміт>^ -- file` або `git log -L`. І нарешті, blame відповідає на «хто і коли», а «чому» — у повідомленні коміту і пов'язаній задачі, тож корисність blame прямо залежить від якості повідомлень.

46. Один з розв'язків:

   ```bash
   ahead_behind() {
     set -- "$1" "$2" $(git rev-list --left-right --count "$1...$2")
     echo "$1: ahead $3, behind $4"
   }
   git init -q r && cd r
   echo 0 > f && git add f && git commit -q -m base
   git switch -q -c feature
   for i in 1 2; do git commit -q --allow-empty -m "feature $i"; done
   git switch -q main
   for i in 1 2 3; do git commit -q --allow-empty -m "main $i"; done
   ahead_behind feature main
   ahead_behind main feature
   ```

   Перевірка:

   ```text
   ▶ feature: ahead 2, behind 3
   ▶ main: ahead 3, behind 2
   ```

47. Один з розв'язків:

   ```bash
   git init -q r && cd r
   git commit -q --allow-empty -m "chore: init"
   git tag -a v1.0 -m v1.0
   for m in "feat: add search" "fix: crash on empty query" "docs: update readme" "feat: export to csv" "fix(ui): button alignment"; do git commit -q --allow-empty -m "$m"; done
   git tag -a v1.1 -m v1.1
   echo "## v1.1"
   echo "### Features"
   git log --reverse --format='- %s (%h)' --grep='^feat' v1.0..v1.1 | sed -E 's/^- feat(\([^)]*\))?: /- /'
   echo "### Fixes"
   git log --reverse --format='- %s (%h)' --grep='^fix' v1.0..v1.1 | sed -E 's/^- fix(\([^)]*\))?: /- /'
   ```

   Перевірка:

   ```text
   ▶ ## v1.1
   ▶ ### Features
   ▶ - add search (454512b)
   ▶ - export to csv (2e61ee5)
   ▶ ### Fixes
   ▶ - crash on empty query (528ebcd)
   ▶ - button alignment (732f211)
   ```

48. Один з розв'язків:

   ```bash
   git init -q r && cd r
   mkdir src
   for i in 1 2 3 4; do echo "$i" > src/core.js; [ $i -le 2 ] && echo "$i" > src/util.js; [ $i -eq 1 ] && echo "$i" > README.md; git add .; git commit -q -m "change $i"; done
   git log --format= --name-only | grep -v '^$' | sort | uniq -c | sort -rn | awk '{print $2, $1}'
   ```

   Перевірка:

   ```text
   ▶ src/core.js 4
   ▶ src/util.js 2
   ▶ README.md 1
   ```

49. Один з розв'язків:

   ```bash
   git init -q r && cd r
   echo base > main.txt && git add . && git commit -q -m base
   git switch -q -c feature && echo f > feature.txt && git add . && git commit -q -m "add feature"
   git switch -q main && echo changed > main.txt && git commit -q -am "main moves on"
   echo "two dots:"
   git diff --name-only main feature
   echo "three dots:"
   git diff --name-only main...feature
   echo "commits to merge: $(git rev-list --count main..feature)"
   ```

   Перевірка:

   ```text
   ▶ two dots:
   ▶ feature.txt
   ▶ main.txt
   ▶ three dots:
   ▶ feature.txt
   ▶ commits to merge: 1
   ```

50. Один з розв'язків:

   ```bash
   git init -q r && cd r
   seq 1 10 > a && git add a && GIT_AUTHOR_NAME=Ann git commit -q -m a1
   seq 1 5 > b && git add b && GIT_AUTHOR_NAME=Bob git commit -q -m b1
   seq 1 7 > a && GIT_AUTHOR_NAME=Ann git commit -q -am a2
   echo x >> b && GIT_AUTHOR_NAME=Ann git commit -q -am a3
   git log --format='@%an' --numstat | awk '
     /^@/ { name = substr($0, 2); commits[name]++; next }
     NF == 3 { add[name] += $1; del[name] += $2 }
     END { for (n in commits) printf "%s %d +%d -%d\n", n, commits[n], add[n], del[n] }' | sort -k2 -rn
   ```

   Перевірка:

   ```text
   ▶ Ann 3 +11 -3
   ▶ Bob 1 +5 -0
   ```
