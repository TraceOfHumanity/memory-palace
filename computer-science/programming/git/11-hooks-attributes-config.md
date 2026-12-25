# Хуки, атрибути і переносимість: автоматизація і поведінка файлів

Git можна налаштувати так, щоб він сам перевіряв і перетворював зміни. **Хуки** — скрипти, які Git запускає в ключових точках: перед комітом, після злиття, перед push, на сервері при отриманні змін. **Атрибути** (`.gitattributes`) задають поведінку для окремих шляхів: нормалізацію кінців рядків, бінарність, спосіб показу diff, стратегію злиття, фільтри перетворення вмісту. Окремий блок — налаштування переносимості між операційними системами: кінці рядків, права доступу, регістр імен файлів.

Пов'язані нотатки: [01-setup-and-config.md](01-setup-and-config.md), [06.2-merging-and-conflicts.md](06.2-merging-and-conflicts.md), [07-remotes.md](07-remotes.md), [09-debugging-and-patches.md](09-debugging-and-patches.md), [10-workflows-and-commits.md](10-workflows-and-commits.md), [12.2-submodules-and-large-repos.md](12.2-submodules-and-large-repos.md).

Кожен сценарій виконується в порожньому каталозі `/work`; час комітів фіксований.

## 1. Хуки

Хук — виконуваний файл у `.git/hooks/` (або в каталозі з `core.hooksPath`) з певним іменем. Код виходу ненульовий у «pre»-хуках скасовує операцію.

```bash
git init -q r && cd r
ls .git/hooks | grep -c '\.sample$'
cat > .git/hooks/pre-commit <<'SH'
#!/bin/sh
if git diff --cached --name-only | grep -q '\.env$'; then
  echo "pre-commit: refusing to commit .env files" >&2
  exit 1
fi
SH
chmod +x .git/hooks/pre-commit
echo "SECRET=1" > .env && git add .env
git commit -q -m "Add env" 2>&1
git log --oneline 2>&1 | head -1
git commit -q --no-verify -m "Add env anyway" && git log --format=%s
```

```text
▶ 14
▶ pre-commit: refusing to commit .env files
▶ fatal: your current branch 'main' does not have any commits yet
▶ Add env anyway
```

`--no-verify` (`-n`) пропускає `pre-commit` і `commit-msg`, тому клієнтські хуки — зручність, а не захист. Обов'язкові перевірки дублюють у CI і на сервері.

### Клієнтські хуки

| Хук | Коли | Аргументи / вхід | Може скасувати |
|---|---|---|---|
| `pre-commit` | перед створенням коміту | — | так |
| `prepare-commit-msg` | після створення тексту повідомлення, до редактора | файл, джерело (`message`, `template`, `merge`, `squash`, `commit`), хеш | так |
| `commit-msg` | після редагування повідомлення | файл повідомлення | так |
| `post-commit` | після коміту | — | ні |
| `pre-rebase` | перед rebase | upstream, гілка | так |
| `post-checkout` | після `checkout`/`switch`/`clone` | старий HEAD, новий HEAD, прапорець гілки | ні |
| `post-merge` | після успішного злиття (і `pull`) | прапорець squash | ні |
| `pre-push` | перед надсиланням | ім'я і URL remote; stdin: `local_ref local_sha remote_ref remote_sha` | так |
| `post-rewrite` | після `commit --amend`, `rebase` | `amend`/`rebase`; stdin: `old new` | ні |
| `pre-merge-commit` | перед комітом злиття | — | так |

```bash
git init -q r && cd r
cat > .git/hooks/commit-msg <<'SH'
#!/bin/sh
head -1 "$1" | grep -qE '^(feat|fix|docs|chore|refactor|test)(\(.+\))?!?: ' && exit 0
echo "commit-msg: subject must follow Conventional Commits" >&2
exit 1
SH
cat > .git/hooks/prepare-commit-msg <<'SH'
#!/bin/sh
branch=$(git branch --show-current)
ticket=$(echo "$branch" | grep -oE '[A-Z]+-[0-9]+')
[ -n "$ticket" ] && [ "$2" = message ] && printf '\nRefs: %s\n' "$ticket" >> "$1"
exit 0
SH
chmod +x .git/hooks/commit-msg .git/hooks/prepare-commit-msg
git switch -q -c feature/APP-42-login
git commit -q --allow-empty -m "added login" 2>&1
git commit -q --allow-empty -m "feat: add login"
git log --format=%B | sed '/^$/d'
```

```text
▶ commit-msg: subject must follow Conventional Commits
▶ feat: add login
▶ Refs: APP-42
```

### Спільні хуки команди

Каталог `.git/hooks` не версіонується. Для спільних хуків їх кладуть у репозиторій і вказують `core.hooksPath` (або використовують менеджери: husky, lefthook, pre-commit).

```bash
git init -q r && cd r
mkdir -p .githooks
printf '#!/bin/sh\necho "shared hook ran"\n' > .githooks/post-commit
chmod +x .githooks/post-commit
git add . && git commit -q -m "Add hooks"
git config core.hooksPath .githooks
git commit -q --allow-empty -m "Second"
git config --get core.hooksPath
```

```text
▶ shared hook ran
▶ .githooks
```

Хуки запускаються з кореня робочого дерева (для серверних — з каталогу репозиторію), з налаштованими змінними `GIT_DIR`, `GIT_INDEX_FILE` тощо; файл має бути виконуваним, інакше Git його пропускає з підказкою.

### `pre-push`

```bash
git init -q --bare server.git
git clone -q server.git dev 2>/dev/null && cd dev
cat > .git/hooks/pre-push <<'SH'
#!/bin/sh
while read local_ref local_sha remote_ref remote_sha; do
  if [ "$remote_ref" = "refs/heads/main" ] && git log --format=%s "$local_sha" -1 | grep -q '^WIP'; then
    echo "pre-push: WIP commit on main" >&2
    exit 1
  fi
done
exit 0
SH
chmod +x .git/hooks/pre-push
git commit -q --allow-empty -m "WIP: half done"
git push -q origin main 2>&1 | head -2
git commit -q --allow-empty --amend -m "Finish feature"
git push -q origin main && echo "pushed"
```

```text
▶ pre-push: WIP commit on main
▶ error: failed to push some refs to '/work/server.git'
▶ pushed
```

### Серверні хуки

| Хук | Коли | Вхід | Ефект |
|---|---|---|---|
| `pre-receive` | один раз перед оновленням посилань | stdin: `old new ref` на кожне посилання | ненульовий код відхиляє весь push |
| `update` | для кожного посилання | аргументи: `ref old new` | відхиляє лише це посилання |
| `post-receive` | після оновлення | як у `pre-receive` | сповіщення, CI, розгортання |
| `proc-receive`, `push-to-checkout`, `reference-transaction` | спеціальні випадки | | |

Вивід серверного хука клієнт бачить з префіксом `remote:`. На хостингах (GitHub, GitLab) замість власних серверних хуків використовують захист гілок, правила і вебхуки.

```bash
git init -q --bare server.git
cat > server.git/hooks/update <<'SH'
#!/bin/sh
case "$1" in
  refs/heads/main|refs/heads/feature/*|refs/tags/*) exit 0;;
  *) echo "branch name $1 is not allowed"; exit 1;;
esac
SH
chmod +x server.git/hooks/update
git clone -q server.git dev 2>/dev/null && cd dev
git commit -q --allow-empty -m init
git push -q origin main feature/a tmp 2>&1 | grep -E 'remote:|rejected' | sed 's/  */ /g'
git ls-remote origin | awk '{print $2}'
```

`update` відхилив лише `tmp`, а `main` і `feature/a` прийнято. `pre-receive` відхилив би весь push одразу.

## 2. `.gitattributes`

Файл `.gitattributes` (версіонується) або `.git/info/attributes` (локальний) зіставляє шаблони шляхів з атрибутами. Синтаксис шаблонів як у `.gitignore`.

| Запис | Значення |
|---|---|
| `*.sh text eol=lf` | текстовий, у робочому дереві завжди LF |
| `*.bat text eol=crlf` | завжди CRLF |
| `* text=auto` | Git сам визначає текст і нормалізує до LF у репозиторії |
| `*.png binary` | `-text -diff -merge`: без нормалізації, без текстового diff |
| `*.lock -diff` | не показувати вміст у diff |
| `*.json diff=json` | використовувати драйвер diff `json` |
| `CHANGELOG.md merge=union` | злиття додаванням рядків обох сторін |
| `*.psd filter=lfs diff=lfs merge=lfs -text` | Git LFS ([12.2-submodules-and-large-repos.md](12.2-submodules-and-large-repos.md)) |
| `dist/** export-ignore` | не включати в `git archive` |
| `*.min.js linguist-generated` | атрибут для хостингу (згенерований файл) |

`git check-attr` показує, які атрибути діють для шляху:

```bash
git init -q r && cd r
printf '%s\n' '* text=auto' '*.png binary' '*.sh text eol=lf' 'docs/** -diff' > .gitattributes
git check-attr text eol diff -- script.sh image.png docs/a.md
git check-attr -a -- image.png
```

```text
▶ script.sh: text: set
▶ script.sh: eol: lf
▶ script.sh: diff: unspecified
▶ image.png: text: unset
▶ image.png: eol: unspecified
▶ image.png: diff: unset
▶ docs/a.md: text: auto
▶ docs/a.md: eol: unspecified
▶ docs/a.md: diff: unset
▶ image.png: binary: set
▶ image.png: diff: unset
▶ image.png: merge: unset
▶ image.png: text: unset
```

### Кінці рядків

Windows використовує CRLF, Unix — LF. Без налаштувань змішані кінці рядків дають diff на весь файл. Рекомендований підхід — зберігати в репозиторії LF і задати правила в `.gitattributes`, щоб вони діяли однаково для всіх, незалежно від особистого `core.autocrlf`.

| Налаштування | У репозиторій | У робоче дерево |
|---|---|---|
| `core.autocrlf=true` (Windows) | CRLF → LF | LF → CRLF |
| `core.autocrlf=input` | CRLF → LF | без змін |
| `core.autocrlf=false` | без змін | без змін |
| `text eol=lf` (атрибут) | → LF | LF |
| `text eol=crlf` (атрибут) | → LF | CRLF |

```bash
git init -q r && cd r
echo '*.txt text eol=crlf' > .gitattributes
printf 'one\ntwo\n' > win.txt
printf 'one\r\ntwo\r\n' > crlf.sh
git add . 2>&1 | head -1
git commit -q -m init
git ls-files --eol | awk '{print $1, $2, $NF}'
rm win.txt && git checkout -- win.txt
od -c win.txt | head -1 | tr -s ' '
```

```text
▶ warning: in the working copy of 'win.txt', LF will be replaced by CRLF the next time Git touches it
▶ i/lf w/lf .gitattributes
▶ i/crlf w/crlf crlf.sh
▶ i/lf w/lf win.txt
▶ 0000000 o n e \r \n t w o \r \n
```

`git ls-files --eol` показує кінці рядків в індексі (`i/`) і в робочому дереві (`w/`) та атрибути. Після додавання правил у існуючий репозиторій файли перенормалізують: `git add --renormalize .` і окремий коміт.

### Бінарні файли і драйвери diff

Git визначає бінарність за нульовими байтами в початку файлу. Атрибут `binary` вимикає текстову обробку явно. Драйвер `textconv` перетворює вміст перед показом diff — наприклад, витягає текст з документів чи сортує JSON.

```bash
git init -q r && cd r
printf 'name,qty\napple,1\n' > data.csv
git add . && git commit -q -m init
printf 'name,qty\napple,2\n' > data.csv
git diff --stat | head -1 | sed 's/ *$//'
echo '*.csv binary' > .gitattributes
git diff --stat | head -1 | sed 's/ *$//'
echo '*.csv diff=csv' > .gitattributes
git config diff.csv.textconv "sed 's/,/ | /g'"
git diff | grep '^[-+]apple'
```

```text
▶  data.csv | 2 +-
▶  data.csv | Bin 17 -> 17 bytes
▶ -apple | 1
▶ +apple | 2
```

`diff=<driver>` також може вказувати лише вбудовані правила для заголовків функцій (`diff=python`, `diff=java`, `diff=markdown`), які покращують рядки `@@ … @@ func()` у diff.

```bash
git init -q r && cd r
printf 'class Shop:\n    def first(self):\n        a = 1\n        b = 2\n        c = 3\n        d = 4\n        return a\n\n    def second(self):\n        x = 1\n        y = 2\n        z = 3\n        w = 4\n        v = 5\n        return x\n' > app.py
git add . && git commit -q -m init
sed -i '' 's/v = 5/v = 50/' app.py
git diff | grep '^@@' | sed 's/^@@ [^@]* @@ *//'
echo '*.py diff=python' > .gitattributes
git diff -- app.py | grep '^@@' | sed 's/^@@ [^@]* @@ *//'
```

```text
▶ class Shop:
▶ def second(self):
```

### Драйвери злиття

`merge=union` бере рядки обох сторін без маркерів (для списків, журналів), `merge=binary` залишає версію поточної гілки і позначає конфлікт, а власний драйвер задають командою `merge.<name>.driver` з плейсхолдерами `%O %A %B` (база, наша, їхня; результат записують у `%A`).

```bash
git init -q r && cd r
echo "1.0.0" > VERSION && git add . && git commit -q -m init
echo 'VERSION merge=ours-version' > .gitattributes && git add . && git commit -q -m attrs
git config merge.ours-version.driver true
git switch -q -c feature && echo "1.1.0-feature" > VERSION && git commit -q -am "feature version"
git switch -q main && echo "1.0.1" > VERSION && git commit -q -am "main version"
git merge -q --no-edit feature && cat VERSION
```

```text
▶ Auto-merging VERSION
▶ 1.0.1
```

Драйвер `true` завжди повертає успіх і не змінює `%A`, тобто зберігає нашу версію файлу — популярний прийом для файлів, що мають розходитися між гілками.

### Фільтри clean/smudge

Фільтр перетворює вміст при записі в репозиторій (`clean`) і при отриманні в робоче дерево (`smudge`). Так працює Git LFS; так само можна приховувати секрети чи підставляти значення.

```bash
git init -q r && cd r
git config filter.redact.clean "sed 's/password=.*/password=REDACTED/'"
git config filter.redact.smudge cat
echo 'app.conf filter=redact' > .gitattributes
printf 'user=admin\npassword=hunter2\n' > app.conf
git add . && git commit -q -m init
git show HEAD:app.conf
cat app.conf
git status --short
```

```text
▶ user=admin
▶ password=REDACTED
▶ user=admin
▶ password=hunter2
```

Робоча копія зберігає справжнє значення, а в історію потрапляє відредагований вміст; `git status` чистий, бо порівнюється результат `clean`. Фільтри не версіонуються (лише атрибут), тож кожен розробник має їх налаштувати; `filter.<name>.required=true` змушує Git видавати помилку, якщо фільтр недоступний.

### `ident` і `export-subst`

```bash
git init -q r && cd r
echo 'version: $Id$' > info.txt
echo 'info.txt ident' > .gitattributes
git add . && git commit -q -m init
rm info.txt && git checkout -- info.txt
sed 's/[0-9a-f]\{40\}/BLOBHASH/' info.txt
git show HEAD:info.txt
```

```text
▶ version: $Id: BLOBHASH $
▶ version: $Id$
```

`ident` підставляє хеш blob (не коміту) у `$Id$`. Для підстановки даних коміту в архів використовують `export-subst` ([09-debugging-and-patches.md](09-debugging-and-patches.md)).

## 3. Переносимість між системами

| Налаштування | Значення |
|---|---|
| `core.fileMode` | враховувати біт виконання (на Windows/FAT зазвичай `false`) |
| `core.ignoreCase` | файлова система нечутлива до регістру (macOS, Windows) |
| `core.symlinks` | підтримка символьних посилань |
| `core.precomposeUnicode` | нормалізація Unicode в іменах (macOS) |
| `core.longpaths` | довгі шляхи на Windows |
| `core.whitespace` | які помилки пробілів підсвічувати: `trailing-space`, `space-before-tab`, `tab-in-indent`, `cr-at-eol` |
| `safe.directory` | дозволені репозиторії, що належать іншому користувачу |

Права виконання зберігаються в Git як режим `100755`; змінити їх без `chmod` можна через `git update-index --chmod=+x`.

```bash
git init -q r && cd r
echo 'echo hi' > run.sh && git add . && git commit -q -m init
git ls-files -s run.sh | cut -c1-6
git update-index --chmod=+x run.sh && git commit -q -m "Make executable"
git ls-files -s run.sh | cut -c1-6
git diff --summary HEAD~1 HEAD
chmod -x run.sh
git status --short
git -c core.fileMode=false status --short | wc -l | tr -d ' '
```

```text
▶ 100644
▶ 100755
▶  mode change 100644 => 100755 run.sh
▶  M run.sh
▶ 0
```

Перейменування зі зміною лише регістру на нечутливій файловій системі роблять через `git mv`:

```bash
git init -q r && cd r
echo x > readme.md && git add . && git commit -q -m init
git mv readme.md README.md
git commit -q -m "Rename to README.md"
git ls-files
git log --format=%s --name-status -1 | sed '/^$/d'
```

```text
▶ README.md
▶ Rename to README.md
▶ R100	readme.md	README.md
```

Перевірка пробілів:

```bash
git init -q r && cd r
printf 'line\n' > f && git add . && git commit -q -m init
printf 'line  \n\tmixed\n' > f
git diff --check
git -c core.whitespace=-trailing-space diff --check
```

```text
▶ f:1: trailing whitespace.
▶ +line
```

`git diff --check` повертає ненульовий код, тож його часто ставлять у `pre-commit` (з `--cached`).

## Кілька способів зрозуміти

**1. Хуки як події.** Git генерує події «збираюся комітити», «комічу», «надсилаю», «отримав». Хук — підписник на подію; «pre»-підписник може сказати «ні».

**2. Атрибути як властивості шляхів.** `.gitignore` відповідає на питання «відстежувати чи ні», `.gitattributes` — «як саме поводитися з цим файлом»: як зберігати, показувати, зливати, архівувати.

**3. Фільтри як конвеєр.** Між робочим деревом і базою об'єктів стоїть конвеєр: нормалізація кінців рядків, `ident`, clean/smudge-фільтри. Репозиторій бачить «канонічну» форму, робоче дерево — зручну для системи і людини.

**4. Клієнт пропонує, сервер вирішує.** Локальні хуки й налаштування — порада, яку можна обійти (`--no-verify`, інша конфігурація). Гарантії дає лише те, що перевіряється на сервері чи в CI: серверні хуки, захист гілок, обов'язкові перевірки.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| хук без права виконання | Git мовчки або з підказкою його пропускає | `chmod +x` |
| хук у `.git/hooks` у надії, що його отримає команда | каталог не версіонується | `core.hooksPath` або менеджер хуків |
| покладатися лише на `pre-commit` | `--no-verify` обходить | дублювати перевірки в CI |
| повільний `pre-commit` | розробники вимикають хуки | перевіряти лише змінені файли, важке — в CI |
| `core.autocrlf` як єдине правило | різна поведінка в різних людей | `.gitattributes` з `text`/`eol` |
| додати `.gitattributes` без перенормалізації | старі файли з CRLF | `git add --renormalize .` |
| фільтр не налаштований у колеги | у робоче дерево потрапляє «сирий» вміст | документувати, `filter.*.required` |
| зміна регістру імені на macOS/Windows | Git не бачить перейменування | `git mv` |
| бінарний файл без `binary` | спроби текстового злиття, зіпсовані кінці рядків | `*.ext binary` |

## Шпаргалка

```bash
.git/hooks/<name> (chmod +x); git config core.hooksPath .githooks; git commit --no-verify
pre-commit, prepare-commit-msg ($1 file, $2 source), commit-msg ($1), post-commit, pre-push (stdin refs), post-checkout, post-merge
pre-receive (stdin: old new ref), update (ref old new), post-receive
.gitattributes: * text=auto | *.sh text eol=lf | *.png binary | *.lock -diff | *.py diff=python | f merge=union | f filter=x | f ident
git check-attr -a -- path; git ls-files --eol; git add --renormalize .
git config diff.NAME.textconv cmd; merge.NAME.driver "cmd %O %A %B"; filter.NAME.clean|smudge cmd
git update-index --chmod=+x f; core.fileMode; core.ignoreCase; git mv a A; git diff --check
```

## Задачі для закріплення

У задачах кожен сценарій виконується в порожньому каталозі `/work`; час комітів фіксований.

### Рівень 1. Клієнтські хуки

**1.** Що виведе сценарій?

```bash
git init -q r && cd r
printf '#!/bin/sh\necho "pre-commit says no" >&2\nexit 1\n' > .git/hooks/pre-commit
git commit -q --allow-empty -m one 2>&1
git rev-list --all --count
chmod +x .git/hooks/pre-commit
git commit -q --allow-empty -m two 2>&1
git rev-list --all --count
```

**2.** Що виведе сценарій?

```bash
git init -q r && cd r
printf '#!/bin/sh\nexit 1\n' > .git/hooks/pre-commit && chmod +x .git/hooks/pre-commit
git commit -q --allow-empty -m one 2>/dev/null || echo "blocked"
git commit -q --allow-empty -n -m two && echo "bypassed"
git log --format=%s
```

**3.** Що виведе сценарій?

```bash
git init -q r && cd r
printf '#!/bin/sh\necho "post-commit: $(git log -1 --format=%%s)"\nexit 1\n' > .git/hooks/post-commit
chmod +x .git/hooks/post-commit
git commit -q --allow-empty -m "Hello"
git log --format=%s
```

**4.** Що виведе сценарій?

```bash
git init -q r && cd r
printf '#!/bin/sh\necho "source=$2"\n' > .git/hooks/prepare-commit-msg
chmod +x .git/hooks/prepare-commit-msg
git commit -q --allow-empty -m one
git commit -q --allow-empty --amend --no-edit
git switch -q -c f && git commit -q --allow-empty -m two && git switch -q main && git commit -q --allow-empty -m three
git merge -q --no-ff --no-edit f
```

**5.** Що виведе сценарій?

```bash
git init -q r && cd r
printf '#!/bin/sh\ntr a-z A-Z < "$1" > "$1.tmp" && mv "$1.tmp" "$1"\n' > .git/hooks/commit-msg
chmod +x .git/hooks/commit-msg
git commit -q --allow-empty -m "shout this"
git log --format=%s
```

**6.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 'x' > a.txt && git add . && git commit -q -m init
cat > .git/hooks/pre-commit <<'SH'
#!/bin/sh
git diff --cached --check > /dev/null || { echo "whitespace errors" >&2; exit 1; }
SH
chmod +x .git/hooks/pre-commit
printf 'x   \n' > a.txt && git add a.txt
git commit -q -m "trailing" 2>&1
printf 'y\n' > a.txt && git add a.txt
git commit -q -m "clean" && git log -1 --format=%s
```

**7.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m init
printf '#!/bin/sh\necho "checkout: branch=$3 $(git branch --show-current)"\n' > .git/hooks/post-checkout
chmod +x .git/hooks/post-checkout
git switch -q -c feature
echo x > f && git add f && git commit -q -m f
git switch -q main
git checkout -q feature -- f
```

**8.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m init
printf '#!/bin/sh\nwhile read old new; do echo "rewritten: $1 $(git log -1 --format=%%s $old) -> $(git log -1 --format=%%s $new)"; done\n' > .git/hooks/post-rewrite
chmod +x .git/hooks/post-rewrite
git commit -q --allow-empty -m draft
git commit -q --allow-empty --amend -m final
```

**9.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m init
printf '#!/bin/sh\necho "post-merge squash=$1"\n' > .git/hooks/post-merge
printf '#!/bin/sh\necho "pre-merge-commit"\n' > .git/hooks/pre-merge-commit
chmod +x .git/hooks/post-merge .git/hooks/pre-merge-commit
git switch -q -c a && echo a > a && git add a && git commit -q -m a && git switch -q main
git merge -q a
git switch -q -c b && echo b > b && git add b && git commit -q -m b && git switch -q main && git commit -q --allow-empty -m m
git merge -q --no-edit b
```

**10.** Що виведе сценарій?

```bash
git init -q r && cd r
printf '#!/bin/sh\necho "hook got: $*"\n' > .git/hooks/pre-commit && chmod +x .git/hooks/pre-commit
git hook run pre-commit -- one two
git hook run post-commit 2>&1 | head -1
git hook run --ignore-missing post-commit && echo "ignored missing"
```

### Рівень 2. Спільні хуки і pre-push

**11.** Що виведе сценарій?

```bash
git init -q r && cd r
mkdir hooks
printf '#!/bin/sh\necho "from hooks dir"\n' > hooks/post-commit && chmod +x hooks/post-commit
printf '#!/bin/sh\necho "from .git/hooks"\n' > .git/hooks/post-commit && chmod +x .git/hooks/post-commit
git commit -q --allow-empty -m one
git config core.hooksPath hooks
git commit -q --allow-empty -m two
git -c core.hooksPath=/dev/null commit -q --allow-empty -m three
git rev-list --count HEAD
```

**12.** Що виведе сценарій?

```bash
git init -q r && cd r
printf '#!/bin/sh\necho "pwd=$(basename "$PWD") prefix=[$(git rev-parse --show-prefix)]"\n' > .git/hooks/pre-commit
chmod +x .git/hooks/pre-commit
mkdir -p src/deep && cd src/deep
git commit -q --allow-empty -m one
```

**13.** Що виведе сценарій?

```bash
git init -q --bare server.git
git clone -q server.git dev 2>/dev/null && cd dev
printf '#!/bin/sh\necho "remote=$1"\nwhile read lr ls rr rs; do echo "$lr -> $rr"; done\n' > .git/hooks/pre-push
chmod +x .git/hooks/pre-push
git commit -q --allow-empty -m init
git push -q origin main main:refs/heads/copy 2>&1
```

**14.** Що виведе сценарій?

```bash
git init -q --bare server.git
git clone -q server.git dev 2>/dev/null && cd dev
git commit -q --allow-empty -m init && git push -q origin main
cat > .git/hooks/pre-push <<'SH'
#!/bin/sh
while read lr ls rr rs; do
  [ "$ls" = 0000000000000000000000000000000000000000 ] && { echo "deleting $rr is not allowed" >&2; exit 1; }
done
exit 0
SH
chmod +x .git/hooks/pre-push
git push -q origin --delete main 2>&1 | head -1
git ls-remote origin | awk '{print $2}'
```

**15.** Що виведе сценарій?

```bash
git init -q --bare server.git
git clone -q server.git dev 2>/dev/null && cd dev
printf '#!/bin/sh\nexit 1\n' > .git/hooks/pre-push && chmod +x .git/hooks/pre-push
git commit -q --allow-empty -m init
git push -q origin main 2>&1 | grep -o 'failed to push some refs' 
git push -q --no-verify origin main && git ls-remote origin | wc -l | tr -d ' '
```

**16.** Що виведе сценарій?

```bash
git init -q r && cd r
git rev-parse --git-path hooks
git config core.hooksPath tools/hooks
git rev-parse --git-path hooks
git config --unset core.hooksPath
git rev-parse --git-path hooks/pre-push
```

### Рівень 3. Серверні хуки

**17.** Що виведе сценарій?

```bash
git init -q --bare server.git
printf '#!/bin/sh\nwhile read old new ref; do echo "got $ref"; done\nexit 1\n' > server.git/hooks/pre-receive
chmod +x server.git/hooks/pre-receive
git clone -q server.git dev 2>/dev/null && cd dev
git commit -q --allow-empty -m init
git push -q origin main HEAD:refs/heads/other 2>&1 | grep -E 'remote:|rejected' | sed 's/  */ /g'
git ls-remote origin | wc -l | tr -d ' '
```

**18.** Що виведе сценарій?

```bash
git init -q --bare server.git
printf '#!/bin/sh\nwhile read old new ref; do echo "deployed $ref $(git log -1 --format=%%s $new)"; done\nexit 1\n' > server.git/hooks/post-receive
chmod +x server.git/hooks/post-receive
git clone -q server.git dev 2>/dev/null && cd dev
git commit -q --allow-empty -m "Release"
git push -q origin main 2>&1 | sed 's/ *$//'
git ls-remote origin | awk '{print $2}'
```

**19.** Що виведе сценарій?

```bash
git init -q --bare server.git
cat > server.git/hooks/update <<'SH'
#!/bin/sh
ref=$1 old=$2 new=$3
if [ "$ref" = refs/heads/main ] && [ "$old" != 0000000000000000000000000000000000000000 ]; then
  git merge-base --is-ancestor "$old" "$new" || { echo "force push to main denied"; exit 1; }
fi
exit 0
SH
chmod +x server.git/hooks/update
git clone -q server.git dev 2>/dev/null && cd dev
git commit -q --allow-empty -m one && git commit -q --allow-empty -m two && git push -q origin main
git reset -q --hard HEAD~1 && git commit -q --allow-empty -m rewritten
git push -q -f origin main 2>&1 | grep -o 'force push to main denied'
git log -1 --format=%s origin/main
```

**20.** Що виведе сценарій?

```bash
git init -q --bare server.git
cat > server.git/hooks/pre-receive <<'SH'
#!/bin/sh
while read old new ref; do
  for c in $(git rev-list "$new" --not --all); do
    git cat-file -p "$c" | grep -q '^author .*@example.com' || { echo "commit by unknown email"; exit 1; }
  done
done
SH
chmod +x server.git/hooks/pre-receive
git clone -q server.git dev 2>/dev/null && cd dev
git commit -q --allow-empty -m ok && git push -q origin main && echo "first push ok"
GIT_AUTHOR_EMAIL=me@personal.test git commit -q --allow-empty -m bad
git push -q origin main 2>&1 | grep -o 'commit by unknown email'
```

### Рівень 4. Атрибути: основи і кінці рядків

**21.** Що виведе сценарій?

```bash
git init -q r && cd r
printf '%s\n' '*.txt text' 'docs/*.txt -text' '*.bin binary' > .gitattributes
git check-attr text diff -- a.txt docs/b.txt c.bin
```

**22.** Що виведе сценарій?

```bash
git init -q r && cd r
mkdir sub
echo '*.md -diff' > .gitattributes
echo '*.md diff' > sub/.gitattributes
git check-attr diff -- top.md sub/inner.md
echo '*.md diff=markdown' > .git/info/attributes
git check-attr diff -- top.md sub/inner.md
```

**23.** Що виведе сценарій?

```bash
git init -q r && cd r
printf 'a\r\nb\r\n' > dos.txt
git -c core.autocrlf=input add dos.txt 2>/dev/null
git ls-files --eol dos.txt | awk '{print $1, $2}'
git commit -q -m init
git show HEAD:dos.txt | od -c | head -1 | tr -s ' '
```

**24.** Що виведе сценарій?

```bash
git init -q r && cd r
printf 'a\r\nb\r\n' > dos.txt && git add . && git commit -q -m init
git ls-files --eol dos.txt | awk '{print $1}'
echo '* text=auto' > .gitattributes
git add --renormalize . && git commit -q -m normalize
git ls-files --eol dos.txt | awk '{print $1}'
git show --stat --format= HEAD | tail -1 | sed 's/^ *//'
```

**25.** Що виведе сценарій?

```bash
git init -q r && cd r
printf '%s\n' '*.sh text eol=lf' '*.cmd text eol=crlf' > .gitattributes
printf 'echo a\r\n' > run.sh
printf 'echo b\n' > run.cmd
git add . && git commit -q -m init
rm run.sh run.cmd && git checkout -- .
od -c run.sh | head -1 | tr -s ' '
od -c run.cmd | head -1 | tr -s ' '
git ls-files --eol | awk '{print $1, $NF}'
```

**26.** Що виведе сценарій?

```bash
git init -q r && cd r
printf 'text\0with nul\n' > data.dat
printf 'plain\n' > notes.dat
git add . && git commit -q -m init
printf 'text\0changed\n' > data.dat
printf 'changed\n' > notes.dat
git diff --numstat | awk '{print $1, $2, $3}'
```

**27.** Що виведе сценарій?

```bash
git init -q r && cd r
printf '%s\n' '[attr]generated -diff -merge linguist-generated' 'dist/** generated' > .gitattributes
git check-attr -a -- dist/app.min.js
git check-attr diff -- src/app.js
```

### Рівень 5. Атрибути: diff, merge, фільтри

**28.** Що виведе сценарій?

```bash
git init -q r && cd r
printf 'b\na\nc\n' > list.txt && git add . && git commit -q -m init
printf 'c\nb\na\n' > list.txt
git diff --numstat | awk '{print $1, $2}'
echo 'list.txt diff=sorted' > .gitattributes
git config diff.sorted.textconv sort
git diff | grep -c '^[-+][a-c]'
git diff --no-textconv | grep -c '^[-+][a-c]'
```

**29.** Що виведе сценарій?

```bash
git init -q r && cd r
echo "secret v1" > key.pem && git add . && git commit -q -m init
echo "secret v2" > key.pem
echo '*.pem -diff' > .gitattributes
git diff -- key.pem | tail -1
git diff --stat -- key.pem | head -1 | sed 's/ *$//'
```

**30.** Що виведе сценарій?

```bash
git init -q r && cd r
printf 'one\n' > CHANGELOG && git add . && git commit -q -m init
git switch -q -c a && echo "from a" >> CHANGELOG && git commit -q -am a
git switch -q main && echo "from main" >> CHANGELOG && git commit -q -am m
git merge -q --no-edit a 2>&1 | grep -c CONFLICT
git merge --abort
echo 'CHANGELOG merge=union' > .gitattributes && git add . && git commit -q -m attrs
git merge -q --no-edit a && cat CHANGELOG
```

**31.** Що виведе сценарій?

```bash
git init -q r && cd r
echo base > cfg && git add . && git commit -q -m init
git switch -q -c a && echo theirs > cfg && git commit -q -am a
git switch -q main && echo ours > cfg && git commit -q -am m
echo 'cfg merge=binary' > .gitattributes
git merge -q --no-edit a 2>&1 | grep -o 'CONFLICT (content)'
cat cfg
git merge --abort
```

**32.** Що виведе сценарій?

```bash
git init -q r && cd r
git config merge.concat.driver 'cat %B >> %A'
echo 'list merge=concat' > .gitattributes
echo base > list && git add . && git commit -q -m init
git switch -q -c a && echo A > list && git commit -q -am a
git switch -q main && echo M > list && git commit -q -am m
git merge -q --no-edit a && cat list
```

**33.** Що виведе сценарій?

```bash
git init -q r && cd r
git config filter.upper.clean "tr a-z A-Z"
git config filter.upper.smudge "tr A-Z a-z"
echo '*.up filter=upper' > .gitattributes
echo 'Mixed Case' > note.up
git add . && git commit -q -m init
git show HEAD:note.up
cat note.up
rm note.up && git checkout -- note.up && cat note.up
```

**34.** Що виведе сценарій?

```bash
git init -q r && cd r
echo '*.x filter=missing' > .gitattributes
echo data > a.x
git add . 2>&1 | head -1
git config filter.missing.required true
echo more > b.x
git add b.x 2>&1 | grep -o "clean filter 'missing' failed"
```

**35.** Що виведе сценарій?

```bash
git init -q r && cd r
echo '$Id$' > a.txt
git add a.txt && git commit -q -m init
cat a.txt
echo 'a.txt ident' > .gitattributes
rm a.txt && git checkout -- a.txt
sed 's/[0-9a-f]\{40\}/HASH/' a.txt
[ "$(sed 's/^\$Id: \(.*\) \$$/\1/' a.txt)" = "$(git rev-parse HEAD:a.txt)" ] && echo "blob hash"
```

### Рівень 6. Переносимість

**36.** Що виведе сценарій?

```bash
git init -q r && cd r
echo x > tool && git add . && git commit -q -m init
chmod +x tool
git status --short
git diff | grep mode
git add tool && git commit -q -m "chmod"
git ls-tree HEAD tool | cut -c1-6
```

**37.** Що виведе сценарій?

```bash
git init -q r && cd r
echo x > Makefile && git add . && git commit -q -m init
git ls-files
git mv Makefile makefile && git commit -q -m rename
git ls-files
```

**38.** Що виведе сценарій?

```bash
git init -q r && cd r
printf 'ok\n' > f && git add . && git commit -q -m init
printf 'ok \n\t  mixed\n    \tspace-before-tab\n' > f
git diff --check | sed 's/^f:\([0-9]*\): \(.*\)\./\1 \2/' | grep -v '^+'
git diff --check > /dev/null; echo "exit=$?"
```

**39.** Що виведе сценарій?

```bash
git init -q r && cd r
printf 'x\n' > f && git add . && git commit -q -m init
printf '\tindented\n' > f
git diff --check | grep -c 'indent'
git -c core.whitespace=tab-in-indent diff --check | head -1 | sed 's/^f:[0-9]*: //'
```

**40.** Що виведе сценарій?

```bash
git init -q r && cd r
ln -s target.txt link && echo hi > target.txt
git add . && git commit -q -m init
git ls-tree HEAD | awk '{print $1, $4}'
git cat-file -p HEAD:link; echo
```

### Рівень 7. Питання

**41.** Чому клієнтські хуки не можуть гарантувати дотримання правил і як побудувати надійний захист?

**42.** Чим `pre-receive` відрізняється від `update` і `post-receive`?

**43.** Як правильно налаштувати кінці рядків для кросплатформної команди?

**44.** Що таке фільтри clean/smudge і які в них ризики?

**45.** Навіщо потрібні драйвери diff і merge в атрибутах?

### Рівень 8. Практика

**46.** Створіть набір спільних хуків у каталозі `.githooks` (через `core.hooksPath`): `pre-commit`, що відхиляє файли більші за 100 байт, і `commit-msg`, що вимагає тему до 50 символів. Продемонструйте обидві відмови та успішний коміт.

**47.** Налаштуйте «сервер» з хуком `pre-receive`, що відхиляє push, якщо будь-який новий коміт додає файл з рядком `AKIA` (схожим на ключ доступу). Покажіть відмову, виправлення історії і успішний push.

**48.** Підготуйте `.gitattributes` для кросплатформного проєкту: `* text=auto`, LF для `*.sh`, CRLF для `*.bat`, `binary` для `*.png`, `-diff` для `package-lock.json`, `diff=python` для `*.py`. Перевірте атрибути через `check-attr` і кінці рядків через `ls-files --eol` після коміту файлів з «неправильними» кінцями рядків.

**49.** Реалізуйте фільтр, що зберігає JSON у репозиторії в канонічному вигляді (відсортовані рядки) незалежно від того, як файл відформатовано локально, і покажіть, що перестановка рядків у робочому дереві не створює змін для Git.

**50.** Налаштуйте драйвер злиття для файлу з номером збірки, який при злитті бере більше з двох чисел, і продемонструйте злиття двох гілок, що обидві збільшили номер.

### Відповіді

1. Результат:

   ```text
   ▶ hint: The '.git/hooks/pre-commit' hook was ignored because it's not set as executable.
   ▶ hint: You can disable this warning with `git config set advice.ignoredHook false`.
   ▶ 1
   ▶ pre-commit says no
   ▶ 1
   ```

2. Результат:

   ```text
   ▶ blocked
   ▶ bypassed
   ▶ two
   ```

3. Результат:

   ```text
   ▶ post-commit: Hello
   ▶ Hello
   ```

4. Результат:

   ```text
   ▶ source=message
   ▶ source=commit
   ▶ source=message
   ▶ source=message
   ▶ source=merge
   ```

5. `▶ SHOUT THIS`

6. Результат:

   ```text
   ▶ whitespace errors
   ▶ clean
   ```

7. Результат:

   ```text
   ▶ checkout: branch=1 feature
   ▶ checkout: branch=1 main
   ▶ checkout: branch=0 main
   ```

8. `▶ rewritten: amend draft -> final`

9. Результат:

   ```text
   ▶ post-merge squash=0
   ▶ pre-merge-commit
   ▶ post-merge squash=0
   ```

10. Результат:

   ```text
   ▶ hook got: one two
   ▶ error: cannot find a hook named post-commit
   ▶ ignored missing
   ```

11. Результат:

   ```text
   ▶ from .git/hooks
   ▶ from hooks dir
   ▶ 3
   ```

12. `▶ pwd=r prefix=[]`

13. Результат:

   ```text
   ▶ remote=origin
   ▶ refs/heads/main -> refs/heads/main
   ▶ refs/heads/main -> refs/heads/copy
   ```

14. Результат:

   ```text
   ▶ deleting refs/heads/main is not allowed
   ▶ HEAD
   ▶ refs/heads/main
   ```

15. Результат:

   ```text
   ▶ failed to push some refs
   ▶ 2
   ```

16. Результат:

   ```text
   ▶ .git/hooks
   ▶ tools/hooks
   ▶ .git/hooks/pre-push
   ```

17. Результат:

   ```text
   ▶ remote: got refs/heads/main
   ▶ remote: got refs/heads/other
   ▶  ! [remote rejected] main -> main (pre-receive hook declined)
   ▶  ! [remote rejected] HEAD -> other (pre-receive hook declined)
   ▶ 0
   ```

18. Результат:

   ```text
   ▶ remote: deployed refs/heads/main Release
   ▶ HEAD
   ▶ refs/heads/main
   ```

19. Результат:

   ```text
   ▶ force push to main denied
   ▶ two
   ```

20. Результат:

   ```text
   ▶ first push ok
   ▶ commit by unknown email
   ```

21. Результат:

   ```text
   ▶ a.txt: text: set
   ▶ a.txt: diff: unspecified
   ▶ docs/b.txt: text: unset
   ▶ docs/b.txt: diff: unspecified
   ▶ c.bin: text: unset
   ▶ c.bin: diff: unset
   ```

22. Результат:

   ```text
   ▶ top.md: diff: unset
   ▶ sub/inner.md: diff: set
   ▶ top.md: diff: markdown
   ▶ sub/inner.md: diff: markdown
   ```

23. Результат:

   ```text
   ▶ i/lf w/crlf
   ▶ 0000000 a \n b \n
   ```

24. Результат:

   ```text
   ▶ i/crlf
   ▶ i/lf
   ▶ 1 file changed, 2 insertions(+), 2 deletions(-)
   ```

25. Результат:

   ```text
   ▶ warning: in the working copy of 'run.cmd', LF will be replaced by CRLF the next time Git touches it
   ▶ warning: in the working copy of 'run.sh', CRLF will be replaced by LF the next time Git touches it
   ▶ 0000000 e c h o a \n
   ▶ 0000000 e c h o b \r \n
   ▶ i/lf .gitattributes
   ▶ i/lf run.cmd
   ▶ i/lf run.sh
   ```

26. Результат:

   ```text
   ▶ - - data.dat
   ▶ 1 1 notes.dat
   ```

27. Результат:

   ```text
   ▶ dist/app.min.js: diff: unset
   ▶ dist/app.min.js: merge: unset
   ▶ dist/app.min.js: generated: set
   ▶ dist/app.min.js: linguist-generated: set
   ▶ src/app.js: diff: unspecified
   ```

28. Результат:

   ```text
   ▶ 1 1
   ▶ 0
   ▶ 2
   ```

29. Результат:

   ```text
   ▶ Binary files a/key.pem and b/key.pem differ
   ▶  key.pem | Bin 10 -> 10 bytes
   ```

30. Результат:

   ```text
   ▶ 1
   ▶ Auto-merging CHANGELOG
   ▶ one
   ▶ from main
   ▶ from a
   ```

31. Результат:

   ```text
   ▶ CONFLICT (content)
   ▶ ours
   ```

32. Результат:

   ```text
   ▶ Auto-merging list
   ▶ M
   ▶ A
   ```

33. Результат:

   ```text
   ▶ MIXED CASE
   ▶ Mixed Case
   ▶ mixed case
   ```

34. `▶ clean filter 'missing' failed`

35. Результат:

   ```text
   ▶ $Id$
   ▶ $Id: HASH $
   ▶ blob hash
   ```

36. Результат:

   ```text
   ▶  M tool
   ▶ old mode 100644
   ▶ new mode 100755
   ▶ 100755
   ```

37. Результат:

   ```text
   ▶ Makefile
   ▶ makefile
   ```

38. Результат:

   ```text
   ▶ 1 trailing whitespace
   ▶ 3 space before tab in indent
   ▶ exit=2
   ```

39. Результат:

   ```text
   ▶ 0
   ▶ tab in indent.
   ```

40. Результат:

   ```text
   ▶ 120000 link
   ▶ 100644 target.txt
   ▶ target.txt
   ```

41. Клієнтські хуки живуть у `.git/hooks` локального клону, який не версіонується, тож новий клон їх не має, доки розробник не встановить їх (через `core.hooksPath` чи менеджер хуків). Навіть установлені хуки можна обійти: `git commit --no-verify`, `git push --no-verify`, видалити файл, змінити `core.hooksPath` чи зробити зміни іншим інструментом. Крім того, хуки виконуються на машині розробника з його середовищем, тож результат може відрізнятися. Тому клієнтські хуки корисні як швидкий зворотний зв'язок: форматування, лінтер змінених файлів, формат повідомлення, запобігання випадковому коміту секретів. Гарантії дає лише те, що перевіряється на стороні сервера: серверні хуки `pre-receive` і `update` у власному Git-сервері, захист гілок, обов'язкові перевірки CI, підписи, правила злиття і сканування секретів на хостингу. Надійна схема — ті самі перевірки в хуку для швидкості і в CI для гарантії, а для критичних правил — заборона прямих push у захищені гілки.

42. Усі три — серверні хуки, що запускаються в репозиторії, куди надсилають зміни. `pre-receive` виконується один раз на весь push до оновлення будь-якого посилання і отримує на stdin рядки `old new ref` для кожного посилання; ненульовий код виходу відхиляє весь push атомарно, тож він підходить для загальних політик, як-от перевірка всіх нових комітів чи заборона розміру. `update` виконується окремо для кожного посилання з аргументами `ref old new`; його ненульовий код відхиляє лише це посилання, а інші оновлюються, тож він зручний для правил на рівні гілок: хто може писати в яку гілку, заборона force push у `main`, шаблони імен. `post-receive` виконується після того, як посилання оновлено, отримує ті самі дані, що й `pre-receive`, але вже не може нічого скасувати; його використовують для сповіщень, запуску CI, розгортання, дзеркалювання. Вивід усіх трьох клієнт бачить з префіксом `remote:`. Нові коміти в `pre-receive` зручно перебирати через `git rev-list new --not --all`.

43. Надійний спосіб — описати правила в `.gitattributes`, який версіонується, а не покладатися на особисте `core.autocrlf`, що різниться між машинами. Типовий файл починається з `* text=auto`: Git сам визначає текстові файли, зберігає їх у репозиторії з LF і віддає в робоче дерево згідно з налаштуваннями системи. Для файлів, які мусять мати конкретні кінці рядків, додають явні правила: `*.sh text eol=lf` (скрипти Unix зламаються з CRLF), `*.bat text eol=crlf`, `*.cmd text eol=crlf`. Бінарні формати позначають `binary`, щоб Git не перетворював їх. Після додавання правил до існуючого репозиторію виконують `git add --renormalize .` і роблять окремий коміт, щоб уже збережені файли з CRLF перевели в LF; цей коміт варто додати в `.git-blame-ignore-revs`. Перевіряти стан допомагає `git ls-files --eol`, що показує кінці рядків в індексі й робочому дереві та діючі атрибути. Редактори налаштовують через `.editorconfig`, щоб нові файли одразу створювалися правильно.

44. Фільтр призначають шляхам атрибутом `filter=name`, а команди задають у конфігурації `filter.name.clean` і `filter.name.smudge`. Команда clean виконується, коли файл з робочого дерева додають в індекс: її вихід стає вмістом blob у репозиторії. Команда smudge виконується, коли файл записують у робоче дерево при checkout. Так працює Git LFS (у репозиторії — вказівник, у робочому дереві — справжній файл), так можна підставляти версію, редагувати секрети, нормалізувати формати. Ризики: конфігурація фільтрів не версіонується, тож у розробника без налаштованого фільтра файли додаються «як є» або робоче дерево отримує неперетворений вміст; якщо фільтр недетермінований чи не є оберненим до smudge, `git status` постійно показує зміни; повільний фільтр сповільнює кожну операцію; фільтр виконує довільну команду, тож це питання безпеки. Пом'якшують ризики документуванням налаштування, скриптами ініціалізації, `filter.name.required=true` і процесними фільтрами (`filter.name.process`) для швидкодії.

45. Драйвер diff змінює те, як Git показує зміни у файлі. Вбудовані драйвери (`diff=python`, `diff=java`, `diff=markdown` тощо) покращують визначення заголовка функції або розділу в рядку `@@`, що робить diff і `git log -L` зрозумілішими. Атрибут `-diff` ховає вміст (для згенерованих чи секретних файлів), а `textconv` перетворює вміст перед порівнянням: можна показувати текст з документів, метадані з зображень, відсортований JSON, і тоді бінарні або шумні файли мають змістовний diff; `--no-textconv` вимикає перетворення. Драйвер merge визначає, як зливати файл: `merge=union` об'єднує рядки обох сторін без маркерів конфлікту (для списків, журналів змін), `merge=binary` не намагається зливати текстово, а власні драйвери через `merge.name.driver` дозволяють спеціальні стратегії: зберігати нашу версію файлу, зливати структуровані формати (lock-файли, переклади) інструментом, що розуміє їх формат. Як і фільтри, конфігурацію драйверів треба налаштувати в кожного розробника, а атрибути — версіонувати.

46. Один з розв'язків:

   ```bash
   git init -q r && cd r
   mkdir .githooks
   cat > .githooks/pre-commit <<'SH'
   #!/bin/sh
   for f in $(git diff --cached --name-only --diff-filter=AM); do
     size=$(git cat-file -s ":$f")
     [ "$size" -gt 100 ] && { echo "pre-commit: $f is $size bytes" >&2; exit 1; }
   done
   exit 0
   SH
   cat > .githooks/commit-msg <<'SH'
   #!/bin/sh
   len=$(head -1 "$1" | tr -d '\n' | wc -c | tr -d ' ')
   [ "$len" -le 50 ] || { echo "commit-msg: subject is $len chars" >&2; exit 1; }
   SH
   chmod +x .githooks/*
   git config core.hooksPath .githooks
   head -c 200 /dev/zero | tr '\0' 'x' > big.txt && git add big.txt
   git commit -q -m "Add big file" 2>&1
   git rm -q --cached big.txt
   echo small > small.txt && git add small.txt
   git commit -q -m "Add a small file with a subject that is far too long" 2>&1
   git commit -q -m "Add small file" && git log --format=%s
   ```

   Перевірка:

   ```text
   ▶ pre-commit: big.txt is 200 bytes
   ▶ commit-msg: subject is 52 chars
   ▶ Add small file
   ```

47. Один з розв'язків:

   ```bash
   git init -q --bare server.git
   cat > server.git/hooks/pre-receive <<'SH'
   #!/bin/sh
   while read old new ref; do
     for c in $(git rev-list "$new" --not --all); do
       if git show --format= "$c" | grep -q '^+.*AKIA'; then
         echo "secret-like string in $(git log -1 --format=%s "$c")"
         exit 1
       fi
     done
   done
   SH
   chmod +x server.git/hooks/pre-receive
   git clone -q server.git dev 2>/dev/null && cd dev
   echo "app" > app && git add . && git commit -q -m "Add app"
   echo "key=AKIAEXAMPLE" > config && git add . && git commit -q -m "Add config"
   git push -q origin main 2>&1 | grep remote: | sed 's/ *$//'
   echo "key=\${AWS_KEY}" > config && git commit -q --amend -am "Add config"
   git push -q origin main && git ls-remote origin | awk '{print $2}'
   ```

   Перевірка:

   ```text
   ▶ remote: secret-like string in Add config
   ▶ HEAD
   ▶ refs/heads/main
   ```

48. Один з розв'язків:

   ```bash
   git init -q r && cd r
   printf '%s\n' '* text=auto' '*.sh text eol=lf' '*.bat text eol=crlf' '*.png binary' 'package-lock.json -diff' '*.py diff=python' > .gitattributes
   printf 'echo hi\r\n' > build.sh
   printf 'echo hi\n' > build.bat
   printf '\211PNG\r\n\032\n\0' > logo.png
   echo '{}' > package-lock.json
   printf 'def f():\r\n    pass\r\n' > app.py
   git add . 2>/dev/null && git commit -q -m init
   git check-attr text eol diff -- build.sh logo.png package-lock.json app.py | grep -v unspecified
   git ls-files --eol | awk '{print $1, $NF}'
   ```

   Перевірка:

   ```text
   ▶ build.sh: text: set
   ▶ build.sh: eol: lf
   ▶ logo.png: text: unset
   ▶ logo.png: diff: unset
   ▶ package-lock.json: text: auto
   ▶ package-lock.json: diff: unset
   ▶ app.py: text: auto
   ▶ app.py: diff: python
   ▶ i/lf .gitattributes
   ▶ i/lf app.py
   ▶ i/lf build.bat
   ▶ i/lf build.sh
   ▶ i/-text logo.png
   ▶ i/lf package-lock.json
   ```

49. Один з розв'язків:

   ```bash
   git init -q r && cd r
   git config filter.canon.clean "sort"
   git config filter.canon.smudge cat
   echo 'settings.txt filter=canon' > .gitattributes
   printf 'theme=dark\nfont=mono\nsize=12\n' > settings.txt
   git add . && git commit -q -m init
   git show HEAD:settings.txt
   printf 'size=12\ntheme=dark\nfont=mono\n' > settings.txt
   git add settings.txt
   git diff --cached --quiet && echo "no changes for git"
   ```

   Перевірка:

   ```text
   ▶ font=mono
   ▶ size=12
   ▶ theme=dark
   ▶ no changes for git
   ```

50. Один з розв'язків:

   ```bash
   git init -q r && cd r
   cat > ../max-merge.sh <<'SH'
   #!/bin/sh
   a=$(cat "$2"); b=$(cat "$3")
   [ "$b" -gt "$a" ] && echo "$b" > "$2"
   exit 0
   SH
   chmod +x ../max-merge.sh
   git config merge.max.driver "../max-merge.sh %O %A %B"
   echo 'BUILD merge=max' > .gitattributes
   echo 100 > BUILD && git add . && git commit -q -m init
   git switch -q -c feature && echo 120 > BUILD && git commit -q -am "feature build"
   git switch -q main && echo 105 > BUILD && git commit -q -am "main build"
   git merge -q --no-edit feature && echo "merged: $(cat BUILD)"
   git log --format=%s -1
   ```

   Перевірка:

   ```text
   ▶ Auto-merging BUILD
   ▶ merged: 120
   ▶ Merge branch 'feature'
   ```
