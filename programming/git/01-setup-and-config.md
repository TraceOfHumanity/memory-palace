# Що таке Git, налаштування і створення репозиторію

Git — розподілена система контролю версій: кожна копія репозиторію містить повну історію, а сама історія — це ланцюжок **знімків** (snapshots) усього проєкту, адресованих за хешем вмісту. Перш ніж працювати з комітами й гілками, варто зрозуміти, чим Git відрізняється від централізованих систем, як влаштована його конфігурація (рівні, пріоритети, умовні включення), які налаштування професіонали змінюють одразу після встановлення, як отримувати довідку і як створювати чи клонувати репозиторії.

Пов'язані нотатки: [02-snapshots-and-workflow.md](02-snapshots-and-workflow.md), [03-object-model.md](03-object-model.md), [11-hooks-attributes-config.md](11-hooks-attributes-config.md), [Bash — зміст](../bash/Bash%20—%20зміст.md).

Приклади в нотатці — сценарії `bash`, кожен з яких виконується в окремому порожньому каталозі `/work` з глобальною конфігурацією `~/.gitconfig`, де вже задано автора `Alex Dev <alex@example.com>` і гілку за замовчуванням `main`. Під кодом — те, що надрукував термінал (стандартний вихід і помилки разом).

## 1. Що таке Git

| Властивість | Що означає на практиці |
|---|---|
| розподіленість | кожен клон — повний репозиторій з історією; більшість команд працює без мережі |
| знімки, а не різниці | коміт фіксує стан усіх файлів; незмінені файли не копіюються, а посилаються на той самий об'єкт |
| адресація вмістом | кожен об'єкт ідентифікується хешем свого вмісту (SHA-1, або SHA-256 у нових репозиторіях) — історію неможливо непомітно підмінити |
| дешеві гілки | гілка — це файл з 41 байта, що містить хеш коміту |
| локальна область підготовки | індекс (staging area) дозволяє зібрати коміт з частини змін |
| лише додавання | Git майже ніколи не видаляє дані одразу: «втрачені» коміти можна знайти через reflog |

Централізовані системи (Subversion, Perforce) зберігають історію на сервері, а розробник має лише робочу копію: коміт, перегляд історії й порівняння версій потребують сервера. У Git сервер (GitHub, GitLab, власний) — лише ще одна копія, домовлена як головна.

```bash
git init -q demo
cd demo
echo "Hello" > README.md
git add README.md
git commit -q -m "Add README"
git log --oneline
ls -a
```

```text
▶ 5bc63eb Add README
▶ .
▶ ..
▶ .git
▶ README.md
```

## 2. Конфігурація: рівні та пріоритети

Налаштування зберігаються в текстових файлах формату INI. Git читає їх від загального до конкретного; значення з пізнішого файлу перекриває раннє.

| Рівень | Прапорець | Файл | Для чого |
|---|---|---|---|
| system | `--system` | `$(prefix)/etc/gitconfig` | усі користувачі машини |
| global | `--global` | `~/.gitconfig` або `~/.config/git/config` | ваші налаштування |
| local | `--local` (за замовчуванням) | `.git/config` | конкретний репозиторій |
| worktree | `--worktree` | `.git/config.worktree` | окреме робоче дерево ([08-stash-tags-worktrees.md](08-stash-tags-worktrees.md)) |
| команда | `git -c key=value …` | — | лише для одного виклику |

```bash
git init -q app && cd app
git config user.name "Project Bot"
git config user.name
git config --global user.name
git config --show-origin user.name
git config --show-scope --get-regexp '^user\.'
git -c user.name="One Shot" var GIT_AUTHOR_IDENT
```

```text
▶ Project Bot
▶ Alex Dev
▶ file:.git/config	Project Bot
▶ global	user.name Alex Dev
▶ global	user.email alex@example.com
▶ local	user.name Project Bot
▶ One Shot <alex@example.com> 1768471620 +0200
```

`--show-origin` і `--show-scope` відповідають на питання «звідки взялося це значення?» — перше, що треба перевірити, коли Git поводиться не так, як очікуєте.

### Читання, запис, видалення

| Команда | Дія |
|---|---|
| `git config key` | прочитати (останнє значення); код виходу 1, якщо немає |
| `git config key value` | записати на рівні local |
| `git config --global key value` | записати глобально |
| `git config --unset key` | видалити |
| `git config --list --show-origin` | усі значення з джерелами |
| `git config --get-regexp pattern` | значення за шаблоном ключа |
| `git config --type=bool key` | нормалізувати до `true`/`false` (також `int`, `path`, `color`) |
| `git config --default value key` | значення, якщо ключа немає |
| `git config --edit` (`-e`) | відкрити файл у редакторі |

Ключі нечутливі до регістру в імені секції та змінної (`core.autoCRLF` = `core.autocrlf`), але чутливі в підсекції (`remote.origin.url`). Нові версії Git також мають підкоманди `git config get`, `git config set`, `git config unset`, `git config list`.

```bash
git init -q r && cd r
git config core.whitespace "trailing-space"
git config --type=bool core.bare
git config --type=int --default 0 diff.renameLimit
git config --get no.such.key
echo "exit code: $?"
git config --unset core.whitespace
git config --local --list --name-only | sort
```

```text
▶ false
▶ 0
▶ exit code: 1
▶ core.bare
▶ core.filemode
▶ core.ignorecase
▶ core.logallrefupdates
▶ core.precomposeunicode
▶ core.repositoryformatversion
```

### Умовні включення: робочий і особистий профіль

Типова ситуація: робочі репозиторії мають комітитися з корпоративною поштою, особисті — з особистою. Розв'язок — `includeIf` у глобальній конфігурації.

```bash
mkdir -p work/api personal/blog
printf '[user]\n\temail = alex@corp.example\n' > ~/.gitconfig-work
git config --global includeIf."gitdir:$PWD/work/".path "~/.gitconfig-work"
git init -q work/api && git init -q personal/blog
git -C work/api config user.email
git -C personal/blog config user.email
git -C work/api config --show-origin user.email
```

```text
▶ alex@corp.example
▶ alex@example.com
▶ file:~/.gitconfig-work	alex@corp.example
```

| Умова | Коли спрацьовує |
|---|---|
| `gitdir:~/work/` | каталог `.git` усередині `~/work/` (слеш у кінці = рекурсивно) |
| `gitdir/i:` | те саме без урахування регістру |
| `onbranch:release/*` | поточна гілка відповідає шаблону |
| `hasconfig:remote.*.url:https://github.com/corp/**` | у репозиторії є віддалений репозиторій з такою адресою |

## 3. Ідентичність автора

Кожен коміт містить **автора** (хто написав зміну) і **комітера** (хто записав її в історію); зазвичай це одна людина, але після `rebase`, `cherry-pick` чи застосування патчу вони різняться. Обидва беруться з `user.name`/`user.email` або змінних середовища.

| Джерело | Пріоритет |
|---|---|
| `GIT_AUTHOR_NAME`, `GIT_AUTHOR_EMAIL`, `GIT_AUTHOR_DATE` (і `GIT_COMMITTER_*`) | найвищий |
| `author.name`, `committer.email` тощо | вище за `user.*` |
| `user.name`, `user.email` | основне |
| `user.useConfigOnly = true` | забороняє вгадувати ім'я з системи — коміт без налаштувань завершиться помилкою |

```bash
git init -q r && cd r
echo a > a
git add a
GIT_AUTHOR_NAME="Guest Writer" GIT_AUTHOR_EMAIL="guest@example.com" git commit -q -m "Guest change"
git log -1 --format="author:    %an <%ae>%ncommitter: %cn <%ce>"
```

```text
▶ author:    Guest Writer <guest@example.com>
▶ committer: Alex Dev <alex@example.com>
```

Пошта в комітах публічна. GitHub пропонує адресу виду `ID+login@users.noreply.github.com`, щоб не публікувати справжню; а для ідентичності в різних проєктах — умовні включення вище.

## 4. Налаштування, які варто змінити

| Ключ | Значення | Навіщо |
|---|---|---|
| `init.defaultBranch` | `main` | назва першої гілки нових репозиторіїв |
| `core.editor` | `code --wait`, `vim`, `nano` | редактор для повідомлень комітів і інтерактивних команд |
| `pull.rebase` або `pull.ff` | `true` / `only` | явна поведінка `git pull` замість попередження ([07-remotes.md](07-remotes.md)) |
| `push.autoSetupRemote` | `true` | перший `git push` нової гілки сам налаштовує upstream |
| `fetch.prune` | `true` | видаляти локальні копії гілок, видалених на сервері |
| `rerere.enabled` | `true` | запам'ятовувати розв'язання конфліктів ([06.2-merging-and-conflicts.md](06.2-merging-and-conflicts.md)) |
| `merge.conflictStyle` | `zdiff3` | показувати в конфлікті й спільного предка |
| `diff.algorithm` | `histogram` | зрозуміліші різниці для коду |
| `rebase.autoStash`, `rebase.autoSquash`, `rebase.updateRefs` | `true` | зручніший rebase ([06.3-rebase-and-cherry-pick.md](06.3-rebase-and-cherry-pick.md)) |
| `branch.sort`, `tag.sort` | `-committerdate`, `version:refname` | свіжі гілки першими, теги за версіями |
| `help.autocorrect` | `prompt` | пропонувати виправлення опечаток у командах |
| `core.autocrlf` | `input` (macOS/Linux), `true` (Windows) | кінці рядків ([11-hooks-attributes-config.md](11-hooks-attributes-config.md)) |
| `commit.verbose` | `true` | показувати diff у редакторі повідомлення |

```bash
git config --global pull.rebase true
git config --global push.autoSetupRemote true
git config --global fetch.prune true
git config --global merge.conflictStyle zdiff3
git config --global --get-regexp '^(pull|push|fetch|merge)\.'
```

```text
▶ pull.rebase true
▶ push.autosetupremote true
▶ fetch.prune true
▶ merge.conflictstyle zdiff3
```

## 5. Псевдоніми

Псевдонім (`alias.*`) підставляється замість імені команди. Якщо значення починається з `!`, воно виконується як команда оболонки з кореня робочого дерева — так можна складати власні підкоманди.

```bash
git init -q r && cd r
git config alias.st "status --short --branch"
git config alias.last "log -1 --format=%s"
git config alias.root '!pwd'
echo x > f && git add f && git commit -q -m "Initial commit"
echo y >> f
mkdir -p a/b && cd a/b
git st
git last
git root
```

```text
▶ ## main
▶  M ../../f
▶ Initial commit
▶ /work/r
```

| Псевдонім | Значення |
|---|---|
| `lg` | `log --graph --oneline --decorate --all` |
| `st` | `status --short --branch` |
| `amend` | `commit --amend --no-edit` |
| `unstage` | `restore --staged` |
| `undo` | `reset --soft HEAD~1` |
| `fixup` | `!f() { git commit --fixup="$1" && git rebase -i --autosquash "$1~"; }; f` |

Псевдонім не може перевизначити вбудовану команду: `alias.log` ігнорується.

## 6. Довідка

| Команда | Що показує |
|---|---|
| `git help <команда>`, `git <команда> --help` | повний посібник (man-сторінка) |
| `git <команда> -h` | короткий перелік опцій у терміналі |
| `git help -a` | усі команди, включно з псевдонімами |
| `git help -g` | концептуальні посібники: `gitglossary`, `gitrevisions`, `gitworkflows`… |
| `git help config` | опис кожного ключа конфігурації |

```bash
git help -g | grep -E "glossary|revisions|workflows"
git commit -h 2>&1 | head -3
```

```text
▶    glossary         A Git Glossary
▶    workflows        An overview of recommended workflows with Git
▶ usage: git commit [-a | --interactive | --patch] [-s] [-v] [-u[<mode>]] [--amend]
▶                   [--dry-run] [(-c | -C | --squash) <commit> | --fixup [(amend|reword):]<commit>]
▶                   [-F <file> | -m <msg>] [--reset-author] [--allow-empty]
```

## 7. Створення репозиторію

### `git init`

`git init` створює підкаталог `.git` — увесь репозиторій. Робоче дерево — звичайні файли навколо нього.

```bash
git init -q project
ls project/.git
cat project/.git/HEAD
git init -q --bare server.git
ls server.git
git -C server.git rev-parse --is-bare-repository
```

```text
▶ HEAD
▶ config
▶ description
▶ hooks
▶ info
▶ objects
▶ refs
▶ ref: refs/heads/main
▶ HEAD
▶ config
▶ description
▶ hooks
▶ info
▶ objects
▶ refs
▶ true
```

**Голий** (bare) репозиторій не має робочого дерева: це сховище на сервері, в яке надсилають зміни (`push`). Назви таких каталогів за домовленістю закінчуються на `.git`.

| Варіант | Дія |
|---|---|
| `git init` | репозиторій у поточному каталозі |
| `git init name` | у новому каталозі |
| `git init -b trunk` | з іншою початковою гілкою |
| `git init --bare` | без робочого дерева |
| `git init --object-format=sha256` | з хешами SHA-256 (несумісно з SHA-1 репозиторіями) |
| повторний `git init` | безпечний: лише «Reinitialized existing Git repository» |

### `git clone`

```bash
git init -q origin-repo && cd origin-repo
echo "v1" > app.txt && git add app.txt && git commit -q -m "v1"
git switch -q -c develop && echo "dev" >> app.txt && git commit -q -am "dev work"
git switch -q main
cd ..
git clone -q origin-repo copy
git -C copy branch -a
git -C copy log --oneline
git clone -q --branch develop --depth 1 "file://$PWD/origin-repo" shallow
git -C shallow log --oneline
git -C shallow rev-parse --is-shallow-repository
```

```text
▶ * main
▶   remotes/origin/HEAD -> origin/main
▶   remotes/origin/develop
▶   remotes/origin/main
▶ fe2befc v1
▶ 53d8dc3 dev work
▶ true
```

| Опція | Дія |
|---|---|
| `--branch name`, `-b` | одразу на іншій гілці чи тезі |
| `--depth N` | неглибокий клон: лише останні N комітів |
| `--filter=blob:none` | частковий клон: вміст файлів довантажується за потреби ([12.2-submodules-and-large-repos.md](12.2-submodules-and-large-repos.md)) |
| `--single-branch` | лише одна гілка |
| `--origin name` | інше ім'я віддаленого репозиторію замість `origin` |
| `--recurse-submodules` | разом з підмодулями |
| `--bare`, `--mirror` | голий клон; дзеркало всіх посилань |

Клонування налаштовує віддалений репозиторій `origin`, створює локальні гілки для віддалених (`remotes/origin/*`) і перемикається на гілку за замовчуванням сервера. Неглибокі клони — для CI і швидкого отримання коду; для повноцінної роботи з історією (blame, bisect, rebase) потрібна повна історія (`git fetch --unshallow`).

## 8. Змінні середовища і глобальні опції

| Засіб | Дія |
|---|---|
| `git -C dir …` | виконати команду, ніби з каталогу `dir` |
| `git -c key=value …` | тимчасове налаштування |
| `GIT_DIR`, `--git-dir` | шлях до сховища `.git` |
| `GIT_WORK_TREE`, `--work-tree` | шлях до робочого дерева |
| `GIT_EDITOR`, `GIT_PAGER` | редактор і пейджер |
| `GIT_TRACE=1`, `GIT_TRACE_PERFORMANCE=1` | трасування внутрішніх викликів |
| `GIT_SSH_COMMAND` | команда SSH (ключ, параметри) |

Поєднання `--git-dir` і `--work-tree` дає змогу, наприклад, тримати конфігураційні файли домашнього каталогу під контролем версій, не створюючи `.git` у `~`.

```bash
mkdir dotfiles-home
git init -q --bare dotfiles.git
cfg() { git --git-dir="$PWD/dotfiles.git" --work-tree="$PWD/dotfiles-home" "$@"; }
echo "set -o vi" > dotfiles-home/.bashrc
cfg add .bashrc
cfg commit -q -m "Track bashrc"
cfg ls-files
ls -a dotfiles-home
```

```text
▶ .bashrc
▶ .
▶ ..
▶ .bashrc
```

## Кілька способів зрозуміти

**1. Як фотоальбом.** Кожен коміт — фотографія всього проєкту з підписом і посиланням на попередню. Незмінені частини не фотографуються заново, а «вклеюються» з попередніх знімків.

**2. Як шари конфігурації.** Налаштування — це стос аркушів: системний внизу, глобальний вище, локальний ще вище, `-c` нагорі. Видно значення з найвищого аркуша, де воно записане. `--show-origin` показує, з якого саме.

**3. Як копії однієї бази.** У розподіленій системі немає «головного» репозиторію з технічних причин — лише за домовленістю. Будь-який клон можна зробити сервером, а історію відновити з будь-якої повної копії.

**4. Як база даних з адресацією вмістом.** Git — сховище «ключ-значення», де ключ — хеш вмісту. Ця ідея пояснює і дешевизну гілок, і неможливість непомітно змінити минуле, і те, чому однакові файли зберігаються один раз ([03-object-model.md](03-object-model.md)).

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| коміти з чужою чи робочою поштою в особистому проєкті | неправильний автор назавжди в історії | `includeIf`, перевірка `git config user.email` |
| `user.name` не налаштовано | Git вгадує ім'я з системи або відмовляється комітити | глобальні `user.name` і `user.email` |
| налаштування «не працює» | його перекриває інший рівень | `git config --show-origin key` |
| `git init` у домашньому каталозі | увесь `~` стає робочим деревом | репозиторій у каталозі проєкту; `--git-dir`/`--work-tree` для dotfiles |
| неглибокий клон для розробки | `blame`, `bisect`, `merge-base` не бачать історію | повний клон або `fetch --unshallow` |
| псевдонім з ім'ям вбудованої команди | ігнорується | інше ім'я |
| `pull` без налаштованої стратегії | несподівані merge-коміти | `pull.rebase` або `pull.ff=only` |
| CRLF у репозиторії з Windows | «змінені» усі рядки файлу | `core.autocrlf`, `.gitattributes` |

## Шпаргалка

```bash
git config --global user.name "Name"; git config --global user.email "me@example.com"
git config --show-origin --get key; git config --show-scope --list
git config --global includeIf."gitdir:~/work/".path ~/.gitconfig-work
git -c key=value cmd; git -C dir cmd
git config --global alias.st "status -sb"; alias з ! — команда оболонки
git help -g; git <cmd> -h; git help config
git init [-b main] [--bare]; git clone [--depth 1] [--branch b] [--filter=blob:none] url [dir]
```

## Задачі для закріплення

У задачах кожен сценарій виконується в порожньому каталозі `/work` з глобальною конфігурацією, де задано автора `Alex Dev <alex@example.com>` і гілку `main`.

### Рівень 1. Рівні конфігурації

**1.** Що виведе сценарій?

```bash
git init -q r && cd r
git config user.name "Local Name"
git config user.name
git config --global user.name
git -c user.name="Cmd Name" config user.name
```

**2.** Що виведе сценарій?

```bash
git init -q r && cd r
git config core.Editor nano
git config core.editor
git config CORE.EDITOR
git config --get-regexp editor
```

**3.** Що виведе сценарій?

```bash
git init -q r && cd r
git config --get absent.key
echo "code=$?"
git config --default fallback absent.key
git config --type=bool --default yes absent.flag
```

**4.** Що виведе сценарій?

```bash
git init -q r && cd r
git config --add tag.prefix v
git config --add tag.prefix rel-
git config tag.prefix
git config --get-all tag.prefix
```

**5.** Що виведе сценарій?

```bash
git init -q r && cd r
git config --show-scope user.email
git config user.email "repo@example.com"
git config --show-scope user.email
git config --unset user.email
git config --show-scope user.email
```

**6.** Що виведе сценарій?

```bash
git init -q r && cd r
for v in yes on 1 true no off 0; do git config --type=bool --default "$v" x.y; done | tr '\n' ' '
echo
git config --type=int --default 2k x.size
```

### Рівень 2. Умовні включення та ідентичність

**7.** Що виведе сценарій?

```bash
mkdir -p clients/acme
printf '[user]\n\tname = Alex (Acme)\n' > ~/acme.inc
git config --global includeIf."gitdir:$PWD/clients/".path "~/acme.inc"
git init -q clients/acme/site
git init -q own
git -C clients/acme/site config user.name
git -C own config user.name
```

**8.** Що виведе сценарій?

```bash
git init -q r && cd r
printf '[core]\n\tabbrev = 12\n' > ~/release.inc
git config --global includeIf.onbranch:release/**.path "~/release.inc"
echo a > a && git add a && git commit -q -m "a"
git log -1 --format=%h
git switch -q -c release/1.0
git log -1 --format=%h
```

**9.** Що виведе сценарій?

```bash
git init -q r && cd r
echo a > a && git add a
GIT_AUTHOR_NAME="Original Author" git commit -q -m "Port patch"
git log -1 --format="%an / %cn"
```

**10.** Що виведе сценарій?

```bash
git init -q r && cd r
git config --global --unset user.name
git config --global --unset user.email
git config --global user.useConfigOnly true
echo a > a && git add a
git commit -q -m "no identity" 2>&1 | grep -E "^(fatal|\*\*\*)" | head -2
```

**11.** Що виведе сценарій?

```bash
git init -q r && cd r
git config author.email "author@example.com"
echo a > a && git add a && git commit -q -m "a"
git log -1 --format="%ae %ce"
```

**12.** Що виведе сценарій?

```bash
git init -q r && cd r
git config user.name "Old"
git config --replace-all user.name "New"
git config user.name
git config --rename-section user person
git config person.name
git config user.name || echo "no user section"
```

**13.** Що виведе сценарій?

```bash
git init -q r && cd r
git config --global alias.amend "commit --amend --no-edit -q"
echo a > a && git add a && git commit -q -m "Add a"
echo b > b && git add b
git amend
git log --format=%s
git show --name-only --format= HEAD
```

### Рівень 3. Псевдоніми

**14.** Що виведе сценарій?

```bash
git init -q r && cd r
git config alias.co "commit -q -m"
echo a > a && git add a
git co "via alias"
git log --format=%s
```

**15.** Що виведе сценарій?

```bash
git init -q r && cd r
git config alias.log "log --oneline"
git config alias.hist "log --format=%s"
echo a > a && git add a && git commit -q -m "first line"
git hist
git log | head -1 | cut -c1-6
```

**16.** Що виведе сценарій?

```bash
git init -q r && cd r
git config alias.where '!pwd'
git config alias.here 'rev-parse --show-prefix'
mkdir -p src/lib && cd src/lib
git where
git here
```

**17.** Що виведе сценарій?

```bash
git init -q r && cd r
git config alias.greet '!f() { echo "hello, ${1:-nobody}"; }; f'
git greet
git greet team
```

**18.** Що виведе сценарій?

```bash
git init -q r && cd r
git config alias.s "status --short"
git config alias.ss "s --untracked-files=no"
touch new.txt
git s
git ss
echo "end"
```

### Рівень 4. Створення і клонування

**19.** Що виведе сценарій?

```bash
git init -q a
git init a
git init -q -b trunk b
cat a/.git/HEAD b/.git/HEAD
```

**20.** Що виведе сценарій?

```bash
git init -q --bare srv.git
git -C srv.git rev-parse --is-bare-repository
git -C srv.git status 2>&1 | head -1
ls srv.git | tr '\n' ' '
```

**21.** Що виведе сценарій?

```bash
git init -q src && cd src
for i in 1 2 3 4; do echo "$i" > f; git add f; git commit -q -m "c$i"; done
cd ..
git clone -q --depth 2 "file://$PWD/src" thin
git -C thin log --format=%s
git -C thin rev-list --count HEAD
git -C thin fetch -q --unshallow
git -C thin rev-list --count HEAD
```

**22.** Що виведе сценарій?

```bash
git init -q src && cd src
echo a > a && git add a && git commit -q -m "a"
git branch feature
cd ..
git clone -q --origin upstream src dst
git -C dst remote
git -C dst branch -a
```

**23.** Що виведе сценарій?

```bash
git init -q empty
git clone empty copy
ls -a copy | tr '\n' ' '
```

**24.** Що виведе сценарій?

```bash
git init -q src && cd src
echo a > a && git add a && git commit -q -m "a"
git switch -q -c topic && echo b > b && git add b && git commit -q -m "b"
git switch -q main
cd ..
git clone -q --single-branch src one
git -C one branch -a
```

### Рівень 5. Глобальні опції

**25.** Що виведе сценарій?

```bash
git init -q deep/nested/repo
git -C deep/nested/repo rev-parse --show-toplevel
git -C deep rev-parse --show-toplevel
```

**26.** Що виведе сценарій?

```bash
mkdir tree
git init -q --bare store.git
export GIT_DIR="$PWD/store.git" GIT_WORK_TREE="$PWD/tree"
echo hi > tree/note.txt
git add note.txt
git commit -q -m "note"
git ls-files
unset GIT_DIR GIT_WORK_TREE
ls -a tree | tr '\n' ' '
```

**27.** Що виведе сценарій?

```bash
git init -q r && cd r
echo a > a && git add a
git -c user.name="Bot" -c user.email="bot@ci.example" commit -q -m "ci"
git log -1 --format="%an <%ae>"
git config user.name
```

**28.** Що виведе сценарій?

```bash
mkdir plain && cd plain
git status 2>&1
git rev-parse --is-inside-work-tree 2>&1
```

### Рівень 6. Файли конфігурації

**29.** Що виведе сценарій?

```bash
git init -q r && cd r
git config remote.origin.url "git@example.com:team/app.git"
git config branch.main.remote origin
sed -n '/remote/,$p' .git/config
```

**30.** Що виведе сценарій?

```bash
git init -q r && cd r
printf '[alias]\n\tlast = log -1 --format=%%s\n[user]\n\tname = From File\n' >> .git/config
echo a > a && git add a && git commit -q -m "edited by hand"
git last
git log -1 --format=%an
```

**31.** Що виведе сценарій?

```bash
git init -q r && cd r
git config 'remote.Origin.url' "one"
git config 'REMOTE.Origin.URL'
git config 'remote.origin.url' || echo "missing"
```

**32.** Що виведе сценарій?

```bash
git init -q r && cd r
git config --global fetch.prune true
git config fetch.prune false
git config --type=bool fetch.prune
git config --global --type=bool fetch.prune
git config --list --show-scope | grep fetch.prune
```

**33.** Що виведе сценарій?

```bash
git config --global init.defaultBranch develop
git init -q r
git -C r symbolic-ref HEAD
git init -q -b main r2
git -C r2 symbolic-ref --short HEAD
```

### Рівень 7. Розподіленість

**34.** Що виведе сценарій?

```bash
git init -q a && cd a
echo 1 > f && git add f && git commit -q -m "one"
cd .. && git clone -q a b
rm -rf a
git -C b log --oneline | wc -l | tr -d ' '
git clone -q b a
git -C a log --format=%s
```

**35.** Що виведе сценарій?

```bash
git init -q a && cd a
echo 1 > f && git add f && git commit -q -m "one"
cd .. && git clone -q a b
echo 2 >> b/f && git -C b commit -q -am "two"
git -C a log --format=%s
git -C b log --format=%s
```

**36.** Що виведе сценарій?

```bash
git init -q r && cd r
echo same > a && cp a b
git add a b
git count-objects -v | grep '^count'
git commit -q -m "two identical files"
git count-objects -v | grep '^count'
```

**37.** Що виведе сценарій?

```bash
git init -q r && cd r
du -sk .git >/dev/null
ls .git/refs/heads | wc -l | tr -d ' '
echo a > a && git add a && git commit -q -m a
git branch b1 && git branch b2
ls .git/refs/heads | tr '\n' ' '
wc -c < .git/refs/heads/b1 | tr -d ' '
```

### Рівень 8. Довідка

**38.** Що виведе сценарій?

```bash
git help -g | grep -c "^   "
git help -g | grep -E "^   (glossary|revisions)" | awk '{print $1}'
```

**39.** Що виведе сценарій?

```bash
git init -h 2>&1 | head -1 | cut -c1-30
git definitelynotacommand 2>&1 | head -1
```

**40.** Що виведе сценарій?

```bash
git init -q r && cd r
git config alias.hello '!echo hi'
git help -a 2>/dev/null | grep -A1 "Command aliases" | tail -1 | awk '{print $1, $2, $3}'
```

### Рівень 9. Питання

**41.** Чим розподілена система контролю версій відрізняється від централізованої і які практичні наслідки це має?

**42.** Як Git визначає, яке значення налаштування використати, і як діагностувати несподівану поведінку?

**43.** Як налаштувати різні імена й пошту для робочих і особистих репозиторіїв?

**44.** Що таке голий репозиторій і коли його використовують?

**45.** Коли доречні неглибокі та часткові клони і які їх обмеження?

### Рівень 10. Практика

**46.** Напишіть сценарій, який налаштовує глобальну конфігурацію «з нуля» для нового розробника: ідентичність, `main` як гілку за замовчуванням, `pull.rebase`, `push.autoSetupRemote`, `fetch.prune`, `rerere.enabled`, `merge.conflictStyle zdiff3`, псевдоніми `st` і `lg`, а потім виводить відсортований перелік усіх глобальних ключів.

**47.** Напишіть сценарій, що створює два каталоги `~/work` і `~/oss` з репозиторіями в кожному, налаштовує через `includeIf` різні адреси пошти для них, робить по коміту в кожному і показує автора кожного коміту.

**48.** Напишіть псевдонім `git recent`, що виводить імена локальних гілок, відсортованих за датою останнього коміту (новіші першими), і перевірте його на репозиторії з трьома гілками.

**49.** Створіть «сервер» як голий репозиторій, клонуйте його двома «розробниками», зробіть коміт у першому, надішліть його, отримайте у другому і покажіть, що обидва клони мають однакову історію.

**50.** Напишіть сценарій, що порівнює дві змінні конфігурації між рівнями: для ключів `pull.rebase` і `core.autocrlf` виведіть, яке значення задано глобально, локально, і яке діє в репозиторії, у вигляді таблиці `ключ global local effective` (порожні значення — `-`).

### Відповіді

1. Результат:

   ```text
   ▶ Local Name
   ▶ Alex Dev
   ▶ Cmd Name
   ```

2. Результат:

   ```text
   ▶ nano
   ▶ nano
   ▶ core.editor nano
   ```

3. Результат:

   ```text
   ▶ code=1
   ▶ fallback
   ▶ true
   ```

4. Результат:

   ```text
   ▶ rel-
   ▶ v
   ▶ rel-
   ```

5. Результат:

   ```text
   ▶ global	alex@example.com
   ▶ local	repo@example.com
   ▶ global	alex@example.com
   ```

6. Результат:

   ```text
   ▶ true true true true false false false
   ▶ 2048
   ```

7. Результат:

   ```text
   ▶ Alex (Acme)
   ▶ Alex Dev
   ```

8. Результат:

   ```text
   ▶ a06ed91
   ▶ a06ed91cdf31
   ```

9. `▶ Original Author / Alex Dev`

10. Результат:

   ```text
   ▶ *** Please tell me who you are.
   ▶ fatal: no email was given and auto-detection is disabled
   ```

11. `▶ author@example.com alex@example.com`

12. Результат:

   ```text
   ▶ New
   ▶ New
   ▶ Alex Dev
   ```

13. Результат:

   ```text
   ▶ Add a
   ▶ a
   ▶ b
   ```

14. `▶ via alias`

15. Результат:

   ```text
   ▶ first line
   ▶ commit
   ```

16. Результат:

   ```text
   ▶ /work/r
   ▶ src/lib/
   ```

17. Результат:

   ```text
   ▶ hello, nobody
   ▶ hello, team
   ```

18. Результат:

   ```text
   ▶ ?? new.txt
   ▶ end
   ```

19. Результат:

   ```text
   ▶ Reinitialized existing Git repository in /work/a/.git/
   ▶ ref: refs/heads/main
   ▶ ref: refs/heads/trunk
   ```

20. Результат:

   ```text
   ▶ true
   ▶ fatal: this operation must be run in a work tree
   ▶ HEAD config description hooks info objects refs
   ```

21. Результат:

   ```text
   ▶ c4
   ▶ c3
   ▶ 2
   ▶ 4
   ```

22. Результат:

   ```text
   ▶ upstream
   ▶ * main
   ▶   remotes/upstream/HEAD -> upstream/main
   ▶   remotes/upstream/feature
   ▶   remotes/upstream/main
   ```

23. Результат:

   ```text
   ▶ Cloning into 'copy'...
   ▶ warning: You appear to have cloned an empty repository.
   ▶ done.
   ▶ . .. .git
   ```

24. Результат:

   ```text
   ▶ * main
   ▶   remotes/origin/HEAD -> origin/main
   ▶   remotes/origin/main
   ```

25. Результат:

   ```text
   ▶ /work/deep/nested/repo
   ▶ fatal: not a git repository (or any of the parent directories): .git
   ```

26. Результат:

   ```text
   ▶ note.txt
   ▶ . .. note.txt
   ```

27. Результат:

   ```text
   ▶ Bot <bot@ci.example>
   ▶ Alex Dev
   ```

28. Результат:

   ```text
   ▶ fatal: not a git repository (or any of the parent directories): .git
   ▶ fatal: not a git repository (or any of the parent directories): .git
   ```

29. Результат:

   ```text
   ▶ [remote "origin"]
   ▶ 	url = git@example.com:team/app.git
   ▶ [branch "main"]
   ▶ 	remote = origin
   ```

30. Результат:

   ```text
   ▶ edited by hand
   ▶ From File
   ```

31. Результат:

   ```text
   ▶ one
   ▶ missing
   ```

32. Результат:

   ```text
   ▶ false
   ▶ true
   ▶ global	fetch.prune=true
   ▶ local	fetch.prune=false
   ```

33. Результат:

   ```text
   ▶ refs/heads/develop
   ▶ main
   ```

34. Результат:

   ```text
   ▶ 1
   ▶ one
   ```

35. Результат:

   ```text
   ▶ one
   ▶ two
   ▶ one
   ```

36. Результат:

   ```text
   ▶ count: 1
   ▶ count: 3
   ```

37. Результат:

   ```text
   ▶ 0
   ▶ b1 b2 main 41
   ```

38. Результат:

   ```text
   ▶ 13
   ▶ glossary
   ```

39. Результат:

   ```text
   ▶ usage: git init [-q | --quiet]
   ▶ git: 'definitelynotacommand' is not a git command. See 'git --help'.
   ```

40. `▶ hello !echo hi`

41. У централізованій системі (Subversion, Perforce) історія зберігається на сервері, а розробник має лише робочу копію останньої версії: коміт, перегляд журналу, порівняння зі старими версіями і створення гілок потребують з'єднання з сервером, а сервер є єдиною точкою відмови. У розподіленій системі, як Git, кожен клон містить повну історію і всі гілки. Звідси наслідки: майже всі операції (коміт, журнал, diff, blame, гілки, злиття) локальні й миттєві, працювати можна без мережі, а будь-яка повна копія є резервною — історію можна відновити з ноутбука будь-кого з команди. Обмін змінами відбувається явно (`fetch`, `push`), тож можна спершу оформити локальну історію, а потім поділитися. «Головний» репозиторій на GitHub чи GitLab — це домовленість, а не технічна вимога; через це можливі різні робочі процеси, наприклад з форками. Ціна — потрібно розуміти, що локальний стан і стан сервера різняться, і синхронізувати їх свідомо.

42. Git читає конфігурацію в порядку від загального до конкретного: системний файл, глобальний `~/.gitconfig` (або `~/.config/git/config`), локальний `.git/config`, файл робочого дерева `config.worktree`, і нарешті значення з опції `-c` та змінних середовища. Для однозначних ключів перемагає останнє прочитане значення, тобто найбільш конкретний рівень. Файли можуть включати інші через `include.path` і `includeIf`, і вміст включеного файлу діє так, ніби він записаний у місці включення. Багатозначні ключі (`remote.origin.fetch`, `tag.prefix` з `--add`) накопичують значення з усіх рівнів. Щоб зрозуміти, звідки береться значення, використовують `git config --show-origin --get key` або `--show-scope`, а для огляду всього — `git config --list --show-origin`. Якщо значення неочікуване, причина зазвичай у локальному перевизначенні, умовному включенні, змінних середовища на кшталт `GIT_AUTHOR_EMAIL` чи у псевдонімі, що додає опції.

43. Найнадійніше — умовні включення в глобальній конфігурації. У `~/.gitconfig` задають особисту ідентичність за замовчуванням, а для каталогу з робочими проєктами додають секцію `[includeIf "gitdir:~/work/"]` з `path = ~/.gitconfig-work`, де в окремому файлі записано робочі `user.email` (і за потреби `user.name`, ключ підпису, `core.sshCommand` з робочим ключем). Слеш у кінці шаблону означає «будь-який репозиторій усередині каталогу». Альтернативна умова `hasconfig:remote.*.url:` дозволяє обирати профіль за адресою віддаленого репозиторію, незалежно від того, де лежить клон. Додатково корисно встановити `user.useConfigOnly = true`, щоб Git не вгадував ідентичність, а перевіряти результат командою `git config --show-origin user.email` у потрібному репозиторії. Ручне налаштування `git config user.email` у кожному репозиторії теж працює, але про нього легко забути, а помилковий автор у вже опублікованих комітах залишається назавжди.

44. Голий (bare) репозиторій — це лише вміст каталогу `.git`: об'єкти, посилання, конфігурація, без робочого дерева з файлами. Його створюють командою `git init --bare` або `git clone --bare`, а каталог за домовленістю називають з суфіксом `.git`. Оскільки робочого дерева немає, у такому репозиторії ніхто не редагує файли, тож у нього безпечно надсилати зміни через `push`: Git відмовляє в push у поточну гілку звичайного репозиторію, бо це розсинхронізувало б його робоче дерево. Тому голі репозиторії використовують як центральні на серверах (GitHub, GitLab і власні сервери зберігають саме їх), для локальних «серверів» у тестах і навчанні, для дзеркал (`--mirror`), а також у прийомі з dotfiles, де робоче дерево задається окремо через `--work-tree`. Команди, яким потрібне робоче дерево (`status`, `add`, `checkout` файлів), у голому репозиторії не працюють, а `log`, `show`, `branch` — працюють.

45. Неглибокий клон (`--depth N`) отримує лише останні N комітів, а частковий (`--filter=blob:none` чи `--filter=tree:0`) отримує всю історію комітів, але вміст файлів чи дерев довантажує за потреби. Обидва пришвидшують клонування великих репозиторіїв і економлять місце. Неглибокий клон добре підходить для CI, збирання чи розгортання, де потрібен лише поточний стан. Його обмеження: `log`, `blame`, `bisect` бачать лише обрізану історію, обчислення спільного предка для злиття може не знайти його в межах глибини, а push з неглибокого клону іноді відхиляється; виправляють це через `git fetch --unshallow` або `--deepen`. Частковий клон краще для повсякденної роботи з великими монорепозиторіями: історія повна, тож усі команди працюють коректно, але операції, яким потрібен вміст старих версій файлів (`blame`, `log -p`, перемикання на давні коміти), звертаються до сервера, а без мережі можуть завершитися помилкою.

46. Один з розв'язків:

   ```bash
   git config --global user.name "New Developer"
   git config --global user.email "dev@example.com"
   git config --global init.defaultBranch main
   git config --global pull.rebase true
   git config --global push.autoSetupRemote true
   git config --global fetch.prune true
   git config --global rerere.enabled true
   git config --global merge.conflictStyle zdiff3
   git config --global alias.st "status --short --branch"
   git config --global alias.lg "log --graph --oneline --decorate --all"
   git config --global --list | sort
   ```

   Перевірка:

   ```text
   ▶ alias.lg=log --graph --oneline --decorate --all
   ▶ alias.st=status --short --branch
   ▶ color.ui=false
   ▶ core.pager=cat
   ▶ fetch.prune=true
   ▶ init.defaultbranch=main
   ▶ merge.conflictstyle=zdiff3
   ▶ pull.rebase=true
   ▶ push.autosetupremote=true
   ▶ rerere.enabled=true
   ▶ user.email=dev@example.com
   ▶ user.name=New Developer
   ```

47. Один з розв'язків:

   ```bash
   mkdir -p ~/work ~/oss
   printf '[user]\n\temail = alex@company.example\n' > ~/.gitconfig-work
   printf '[user]\n\temail = alex@oss.example\n' > ~/.gitconfig-oss
   git config --global includeIf."gitdir:$HOME/work/".path "$HOME/.gitconfig-work"
   git config --global includeIf."gitdir:$HOME/oss/".path "$HOME/.gitconfig-oss"
   for d in work/service oss/library; do
     git init -q ~/"$d"
     echo "$d" > ~/"$d"/README
     git -C ~/"$d" add README
     git -C ~/"$d" commit -q -m "Init $d"
     git -C ~/"$d" log -1 --format="$d: %an <%ae>"
   done
   ```

   Перевірка:

   ```text
   ▶ work/service: Alex Dev <alex@company.example>
   ▶ oss/library: Alex Dev <alex@oss.example>
   ```

48. Один з розв'язків:

   ```bash
   git init -q r && cd r
   git config alias.recent "for-each-ref --sort=-committerdate --format=%(refname:short) refs/heads/"
   echo a > f && git add f && git commit -q -m "base"
   git switch -q -c old && echo o >> f && git commit -q -am "old work"
   git switch -q main && git switch -q -c newer && echo n >> f && git commit -q -am "newer work"
   git switch -q main && echo m >> f && git commit -q -am "main work"
   git recent
   ```

   Перевірка:

   ```text
   ▶ main
   ▶ newer
   ▶ old
   ```

49. Один з розв'язків:

   ```bash
   git init -q --bare server.git
   git clone -q server.git dev1 2>/dev/null
   git clone -q server.git dev2 2>/dev/null
   cd dev1
   echo "shared" > shared.txt
   git add shared.txt
   git commit -q -m "Add shared file"
   git push -q origin main
   cd ../dev2
   git pull -q origin main
   cd ..
   git -C dev1 log --format="dev1 %h %s"
   git -C dev2 log --format="dev2 %h %s"
   git -C server.git log --format="server %h %s"
   ```

   Перевірка:

   ```text
   ▶ dev1 56c10e1 Add shared file
   ▶ dev2 56c10e1 Add shared file
   ▶ server 56c10e1 Add shared file
   ```

50. Один з розв'язків:

   ```bash
   git config --global pull.rebase false
   git config --global core.autocrlf input
   git init -q r && cd r
   git config pull.rebase true
   for key in pull.rebase core.autocrlf; do
     g=$(git config --global "$key" || echo -)
     l=$(git config --local "$key" || echo -)
     e=$(git config "$key" || echo -)
     printf '%s %s %s %s\n' "$key" "$g" "$l" "$e"
   done
   ```

   Перевірка:

   ```text
   ▶ pull.rebase false true true
   ▶ core.autocrlf input - input
   ```
