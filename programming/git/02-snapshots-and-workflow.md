# Три області та базовий цикл: status, add, commit, .gitignore

Повсякденна робота з Git — це цикл «змінити файли → вибрати, що увійде в коміт → зафіксувати знімок». Між робочими файлами і історією стоїть **індекс** (staging area): проміжна область, у якій збирається наступний коміт. Саме індекс дає змогу закомітити половину змін у файлі, розбити хаотичну роботу на логічні коміти і перевірити, що саме піде в історію. Ця нотатка про три області та стани файлів, читання `git status` (зокрема короткого й машинного формату), усі форми `git add` включно з вибором окремих фрагментів, `git commit` і `--amend`, правила `.gitignore` з їх пастками, видалення й перейменування файлів.

Пов'язані нотатки: [01-setup-and-config.md](01-setup-and-config.md), [03-object-model.md](03-object-model.md), [04-history-and-diff.md](04-history-and-diff.md), [05-undoing-changes.md](05-undoing-changes.md).

Як і всюди в курсі, кожен сценарій виконується в порожньому каталозі `/work` з налаштованим автором і гілкою `main`; під кодом — вихід термінала.

## 1. Три області

| Область | Де | Що містить |
|---|---|---|
| робоче дерево (working tree) | файли в каталозі проєкту | те, що ви редагуєте |
| індекс (index, staging area) | файл `.git/index` | знімок, який стане наступним комітом |
| репозиторій (HEAD) | `.git/objects`, `.git/refs` | зафіксовані коміти; HEAD — поточний |

Кожна команда переносить зміни між цими областями:

| Команда | Напрям |
|---|---|
| `git add` | робоче дерево → індекс |
| `git commit` | індекс → новий коміт |
| `git restore --staged` | HEAD → індекс (скасувати додавання) |
| `git restore` | індекс → робоче дерево (скасувати зміни) |
| `git switch`, `git checkout` | коміт → індекс і робоче дерево |

Важливо: індекс — не «список файлів для коміту», а **повний знімок** усіх відстежуваних файлів. Після коміту індекс збігається з HEAD; `git add` замінює в ньому версію файлу на поточну з робочого дерева.

```bash
git init -q app && cd app
echo "v1" > notes.txt
git add notes.txt
git commit -q -m "Add notes"
echo "v2" > notes.txt
git add notes.txt
echo "v3" > notes.txt
git show HEAD:notes.txt
git show :notes.txt
cat notes.txt
```

```text
▶ v1
▶ v2
▶ v3
```

`HEAD:path` — версія в коміті, `:path` — версія в індексі. Один файл одночасно має три різні версії, і `git commit` зафіксує `v2`, а не `v3`.

### Стани файлу

| Стан | Значення |
|---|---|
| untracked | файла немає ні в індексі, ні в HEAD |
| ignored | невідстежуваний і відповідає `.gitignore` |
| unmodified | робоче дерево = індекс = HEAD |
| modified | робоче дерево відрізняється від індексу |
| staged | індекс відрізняється від HEAD |

Стани modified і staged незалежні: файл може бути обома одночасно, як `notes.txt` вище.

## 2. `git status`

Довгий формат пояснює стан і підказує команди; короткий — компактний і зручний щодня; машинний — стабільний для скриптів.

```bash
git init -q r && cd r
printf 'a\n' > kept.txt && printf 'b\n' > gone.txt && printf 'c\n' > edited.txt
git add . && git commit -q -m "base"
printf 'c2\n' > edited.txt
rm gone.txt
printf 'new\n' > added.txt && git add added.txt
printf 'new2\n' > untracked.txt
printf 'a2\n' > kept.txt && git add kept.txt && printf 'a3\n' > kept.txt
git status --short --branch
```

```text
▶ ## main
▶ A  added.txt
▶  M edited.txt
▶  D gone.txt
▶ MM kept.txt
▶ ?? untracked.txt
```

Коротка форма: дві колонки `XY` — стан у індексі (відносно HEAD) і в робочому дереві (відносно індексу).

| Код | Значення |
|---|---|
| `??` | невідстежуваний |
| `A ` | новий, доданий в індекс |
| `M ` | змінений і доданий |
| ` M` | змінений, не доданий |
| `MM` | доданий, потім знову змінений |
| ` D` / `D ` | видалений у робочому дереві / видалений з індексу |
| `R ` | перейменований (в індексі) |
| `UU`, `AA`, `DU`… | конфлікт злиття ([06.2-merging-and-conflicts.md](06.2-merging-and-conflicts.md)) |
| `!!` | ігнорований (з `--ignored`) |

| Опція | Дія |
|---|---|
| `-s`, `--short` | короткий формат |
| `-b`, `--branch` | рядок з гілкою і відставанням від upstream |
| `-u`, `--untracked-files=no/normal/all` | як показувати невідстежувані (`all` — кожен файл у нових каталогах) |
| `--ignored` | показати ігноровані |
| `--porcelain=v2` | стабільний машинний формат з хешами і режимами |
| `-z` | розділювач NUL (для імен з пробілами) |

```bash
git init -q r && cd r
mkdir -p src/new
touch src/new/a.js src/new/b.js
git status --short
git status --short --untracked-files=all
git status --porcelain=v2 --branch | head -2
```

```text
▶ ?? src/
▶ ?? src/new/a.js
▶ ?? src/new/b.js
▶ # branch.oid (initial)
▶ # branch.head main
```

Для скриптів використовуйте лише `--porcelain` (v1 або v2): звичайний вихід `status` може змінюватися між версіями й залежить від мови інтерфейсу.

## 3. `git add`

| Форма | Що додає |
|---|---|
| `git add file dir/` | вказані файли та каталоги (з урахуванням `.gitignore`) |
| `git add .` | усе в поточному каталозі й нижче: нові, змінені, видалені |
| `git add -A` | усе в усьому робочому дереві |
| `git add -u` | лише відстежувані файли (змінені й видалені), без нових |
| `git add -p` | вибрати окремі фрагменти змін інтерактивно |
| `git add -N file` | «намір додати»: файл з'являється в `diff`, але без вмісту |
| `git add -n` | показати, що буде додано, нічого не змінюючи |
| `git add -f` | додати ігнорований файл |
| `git add --chmod=+x` | змінити біт виконання в індексі |

```bash
git init -q r && cd r
printf 'x\n' > tracked.txt && git add tracked.txt && git commit -q -m "base"
printf 'y\n' >> tracked.txt
printf 'n\n' > brand-new.txt
git add -u
git status --short
git add -A
git status --short
```

```text
▶ M  tracked.txt
▶ ?? brand-new.txt
▶ A  brand-new.txt
▶ M  tracked.txt
```

### Вибір фрагментів: `git add -p`

`git add -p` розбиває зміни на фрагменти (hunks) і для кожного питає, чи додати його. Так одна сесія редагування перетворюється на кілька осмислених комітів: виправлення помилки окремо, рефакторинг окремо.

| Відповідь | Дія |
|---|---|
| `y` / `n` | додати / пропустити фрагмент |
| `s` | розбити фрагмент на менші |
| `e` | відредагувати фрагмент вручну |
| `a` / `d` | додати / пропустити всі решта фрагментів файлу |
| `q` | вийти |
| `?` | довідка |

```bash
git init -q r && cd r
printf '%s\n' one two three four five six seven eight nine ten > f.txt
git add f.txt && git commit -q -m "base"
printf '%s\n' ONE two three four five six seven eight nine TEN > f.txt
printf 'y\nn\n' | git add -p f.txt > /dev/null
git diff --cached
git diff
```

```text
▶ diff --git a/f.txt b/f.txt
▶ index c9e9e05..cf24bdb 100644
▶ --- a/f.txt
▶ +++ b/f.txt
▶ @@ -1,4 +1,4 @@
▶ -one
▶ +ONE
▶  two
▶  three
▶  four
▶ diff --git a/f.txt b/f.txt
▶ index cf24bdb..d96039a 100644
▶ --- a/f.txt
▶ +++ b/f.txt
▶ @@ -7,4 +7,4 @@ six
▶  seven
▶  eight
▶  nine
▶ -ten
▶ +TEN
```

Ті самі фрагментні режими мають `git restore -p`, `git reset -p`, `git stash -p`, `git checkout -p`. Графічні клієнти й редактори (VS Code, JetBrains, lazygit) роблять те саме вибором рядків.

## 4. `git commit`

| Форма | Дія |
|---|---|
| `git commit` | відкрити редактор для повідомлення |
| `-m "subject"` (кілька разів) | кожен `-m` — окремий абзац |
| `-F file` | повідомлення з файлу |
| `-a` | спершу `add -u` (нові файли не додаються!) |
| `-v` | показати diff у редакторі повідомлення |
| `git commit path…` | закомітити лише ці файли (інші зміни в індексі залишаються) |
| `--amend` | замінити останній коміт новим |
| `--amend --no-edit` | те саме без зміни повідомлення |
| `--allow-empty` | коміт без змін (тригер CI, позначка) |
| `-s`, `--signoff` | рядок `Signed-off-by` |
| `--fixup=<commit>` | коміт-виправлення для `rebase --autosquash` |
| `--date`, `--author` | інші дата чи автор |

```bash
git init -q r && cd r
echo a > a.txt && git add a.txt
git commit -q -m "Add a" -m "Explain why a is needed." -m "Refs: #42"
git log -1 --format=%B
echo b > b.txt
git commit -q -am "Try to add b"
git status --short
```

```text
▶ Add a
▶
▶ Explain why a is needed.
▶
▶ Refs: #42
▶
▶ On branch main
▶ Untracked files:
▶   (use "git add <file>..." to include in what will be committed)
▶ 	b.txt
▶
▶ nothing added to commit but untracked files present (use "git add" to track)
▶ ?? b.txt
```

### `--amend`

`--amend` не «редагує» коміт: він створює **новий** коміт з поточним індексом і (за потреби) новим повідомленням, а гілка починає вказувати на нього. Старий коміт залишається в базі й у reflog.

```bash
git init -q r && cd r
echo a > a.txt && git add a.txt && git commit -q -m "Add file a"
old=$(git rev-parse --short HEAD)
echo b > b.txt && git add b.txt
git commit -q --amend --no-edit
new=$(git rev-parse --short HEAD)
echo "$old -> $new"
git log --oneline
git show --name-only --format= HEAD
git reflog --format="%h %gs" | head -2
```

```text
▶ 5534932 -> 19780af
▶ 19780af Add file a
▶ a.txt
▶ b.txt
▶ 19780af commit (amend): Add file a
▶ 5534932 commit (initial): Add file a
```

Змінювати коміт, який уже надіслано в спільну гілку, не можна без узгодження: у колег залишиться старий коміт, і історії розійдуться ([06.3-rebase-and-cherry-pick.md](06.3-rebase-and-cherry-pick.md), [07-remotes.md](07-remotes.md)).

### Повідомлення коміту

```text
Limit login attempts per IP

Unlimited attempts allowed brute-force attacks on weak passwords.
Allow five attempts per minute and respond 429 afterwards.

Closes #123
```

- перший рядок — до ~50 символів, у наказовому способі («Add», «Fix»), без крапки;
- порожній рядок, далі тіло з переносами ~72 символи: **чому** і **що змінилося в поведінці**;
- трейлери (`Closes:`, `Co-authored-by:`, `Signed-off-by:`) в кінці.

Докладніше про стилі й домовленості — [10-workflows-and-commits.md](10-workflows-and-commits.md).

## 5. Що саме піде в коміт: `git diff`

| Команда | Порівнює |
|---|---|
| `git diff` | робоче дерево з індексом (що ще не додано) |
| `git diff --staged` (`--cached`) | індекс з HEAD (що буде закомічено) |
| `git diff HEAD` | робоче дерево з HEAD (усе разом) |
| `git diff --stat`, `--name-status` | лише перелік файлів |

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m base
echo 2 > f && git add f && echo 3 > f
git diff --name-status
git diff --staged --stat
git diff HEAD --unified=0 | tail -2
```

```text
▶ M	f
▶  f | 2 +-
▶  1 file changed, 1 insertion(+), 1 deletion(-)
▶ -1
▶ +3
```

Докладно про diff і перегляд історії — [04-history-and-diff.md](04-history-and-diff.md).

## 6. `.gitignore`

`.gitignore` вказує, які **невідстежувані** файли Git має не помічати: залежності, результати збирання, логи, локальні налаштування, секрети.

### Синтаксис

| Шаблон | Значення |
|---|---|
| `*.log` | будь-який файл з таким закінченням у будь-якому каталозі |
| `build/` | каталог `build` будь-де (слеш у кінці — лише каталоги) |
| `/build` | лише в корені (слеш на початку прив'язує до каталогу `.gitignore`) |
| `docs/*.pdf` | слеш у середині теж прив'язує шаблон до каталогу `.gitignore` |
| `**/cache` | `cache` на будь-якій глибині |
| `logs/**` | усе всередині `logs` |
| `!keep.log` | виняток: повернути файл |
| `\#file`, `\!x` | буквальні `#` і `!` |
| рядок з `#` | коментар |

### Звідки береться

| Файл | Область | У репозиторії |
|---|---|---|
| `.gitignore` у будь-якому каталозі | цей каталог і нижче | так, спільний для команди |
| `.git/info/exclude` | увесь репозиторій | ні, лише локально |
| `core.excludesFile` (за замовчуванням `~/.config/git/ignore`) | усі ваші репозиторії | ні — для `.DS_Store`, файлів редактора |

```bash
git init -q r && cd r
printf '*.log\n/dist\ntmp/\n' > .gitignore
mkdir -p dist src/dist tmp src/tmp
touch app.log src/server.log dist/a.js src/dist/b.js tmp/x src/tmp/y keep.txt
git status --short --untracked-files=all
git check-ignore -v app.log src/dist/b.js src/tmp/y
```

```text
▶ ?? .gitignore
▶ ?? keep.txt
▶ ?? src/dist/b.js
▶ .gitignore:1:*.log	app.log
▶ .gitignore:3:tmp/	src/tmp/y
```

`git check-ignore -v` показує, яке правило якого файлу спрацювало, — головний інструмент, коли файл «чомусь» ігнорується чи ні.

### Пастка: виняток усередині ігнорованого каталогу

Git не заходить в ігноровані каталоги, тож `!` для файлу всередині них не працює. Треба ігнорувати **вміст**, а не каталог.

```bash
git init -q r && cd r
mkdir build && touch build/keep.txt build/out.o
printf 'build/\n!build/keep.txt\n' > .gitignore
git status --short --untracked-files=all
printf 'build/*\n!build/keep.txt\n' > .gitignore
git status --short --untracked-files=all
```

```text
▶ ?? .gitignore
▶ ?? .gitignore
▶ ?? build/keep.txt
```

### Пастка: файл уже відстежується

`.gitignore` не впливає на файли, які вже є в індексі. Щоб перестати відстежувати файл, але залишити його на диску, — `git rm --cached`.

```bash
git init -q r && cd r
echo "SECRET=1" > .env && git add .env && git commit -q -m "oops"
echo ".env" > .gitignore
echo "SECRET=2" > .env
git status --short
git rm -q --cached .env
git add .gitignore && git commit -q -m "Stop tracking .env"
git status --short
ls -a | grep env
git log --format=%s -- .env
```

```text
▶  M .env
▶ ?? .gitignore
▶ .env
▶ Stop tracking .env
▶ oops
```

Видалення з індексу не видаляє файл з історії: секрет, який колись потрапив у коміт, слід вважати скомпрометованим і змінити ([12.1-internals-and-maintenance.md](12.1-internals-and-maintenance.md)).

### Порожні каталоги

Git відстежує файли, а не каталоги: порожній каталог не потрапить у коміт. За домовленістю в нього кладуть порожній `.gitkeep` (або `.gitignore` з `*` і `!.gitignore`, якщо вміст треба ігнорувати).

## 7. Видалення і перейменування

| Команда | Дія |
|---|---|
| `git rm file` | видалити з диска й індексу |
| `git rm --cached file` | лише з індексу (файл стає невідстежуваним) |
| `git rm -r dir` | рекурсивно |
| `git mv old new` | перейменувати на диску й в індексі |

Git не зберігає перейменувань як окремих подій: він **виявляє** їх, порівнюючи вміст видаленого і нового файлів (за замовчуванням схожість ≥ 50 %). Тому `git mv` і «перейменувати вручну + `git add -A`» дають однаковий результат.

```bash
git init -q r && cd r
printf '%s\n' line1 line2 line3 line4 > old.txt && git add . && git commit -q -m base
mv old.txt new.txt
git status --short
git add -A
git status --short
git commit -q -m "Rename"
git log --oneline --follow --name-status -- new.txt | grep -v '^$'
```

```text
▶  D old.txt
▶ ?? new.txt
▶ R  old.txt -> new.txt
▶ f81ec41 Rename
▶ R100	old.txt	new.txt
▶ 0184818 base
▶ A	old.txt
```

На файлових системах без урахування регістру (macOS, Windows) перейменування `readme.md` → `README.md` Git може не помітити; надійно — `git mv readme.md README.md`.

## 8. Режими файлів і символьні посилання

Git зберігає лише біт виконання (`100644` або `100755`) і символьні посилання (`120000`), але не власника, права читання чи дати змін.

```bash
git init -q r && cd r
printf '#!/bin/sh\necho hi\n' > run.sh && git add run.sh
git ls-files -s run.sh | cut -c1-6
git update-index --chmod=+x run.sh
git ls-files -s run.sh | cut -c1-6
ln -s run.sh link && git add link
git ls-files -s link | cut -c1-6
```

```text
▶ 100644
▶ 100755
▶ 120000
```

`core.fileMode=false` змушує Git ігнорувати зміни біта виконання — корисно на файлових системах, які його не підтримують.

## Кілька способів зрозуміти

**1. Як пакування посилки.** Робоче дерево — кімната з речами, індекс — коробка, коміт — запечатана й підписана посилка. `add` кладе речі в коробку, `commit` запечатує її. Можна покласти лише частину речей, перекласти щось перед запечатуванням, а запечатану посилку змінити вже не можна — лише запакувати нову.

**2. Як три копії кожного файлу.** Для кожного відстежуваного файлу існують версія в HEAD, версія в індексі й версія на диску. `status` порівнює їх попарно, `diff` показує різницю між будь-якими двома, а команди переносять версії між копіями.

**3. Як чернетка наступного коміту.** Індекс — це наступний коміт у процесі складання. Ви формуєте його так само ретельно, як текст: вибираєте фрагменти, перевіряєте `diff --staged`, і лише потім фіксуєте.

**4. Як фільтр уваги.** `.gitignore` не забороняє файли, а лише прибирає неважливе з поля зору `status` і `add`. Відстежувані файли він не чіпає — для них потрібне явне `rm --cached`.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| `git commit -a` з новими файлами | нові файли не потрапляють у коміт | спершу `git add` нових файлів |
| `git add .` без перегляду | у коміт потрапляють логи, секрети, налагоджувальний код | `git status`, `git diff --staged` перед комітом |
| змінив файл після `add` | комітиться старіша версія з індексу | ще раз `git add` або `commit -a` |
| `!file` усередині ігнорованого каталогу | виняток не спрацьовує | ігнорувати `dir/*`, а не `dir/` |
| додав у `.gitignore` уже відстежуваний файл | зміни й далі видно | `git rm --cached` |
| `--amend` опублікованого коміту | розходження історій у команди | новий коміт або узгоджений force push |
| один величезний коміт на день роботи | неможливо зрозуміти й відкотити частину | `git add -p`, атомарні коміти |
| розбір звичайного `git status` у скрипті | ламається при оновленні Git чи зміні мови | `--porcelain=v2 -z` |
| порожній каталог «не комітиться» | Git відстежує лише файли | `.gitkeep` |

## Шпаргалка

```bash
git status -sb; git status --porcelain=v2 -z; XY = індекс/робоче дерево
git add file | . | -A | -u | -p | -N | -n | -f
git commit -m "subj" -m "body"; -a (без нових файлів); -v; --amend [--no-edit]; --allow-empty; --fixup=<c>
git diff (дерево↔індекс); --staged (індекс↔HEAD); HEAD (дерево↔HEAD)
git show HEAD:path; git show :path
.gitignore: *.log, build/, /dist, **/cache, !keep; dir/* щоб робити винятки; git check-ignore -v path
git rm --cached file; git mv old new; git log --follow -- file
```

## Задачі для закріплення

У задачах кожен сценарій виконується в порожньому каталозі `/work` з налаштованим автором і гілкою `main`.

### Рівень 1. Три області

**1.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m "one"
echo 2 > f && git add f
echo 3 > f
git commit -q -m "two"
git show HEAD:f
cat f
git status --short
```

**2.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m "one"
echo 2 > f && git add f
echo 1 > f
git status --short
git diff --staged --stat | tail -1
git diff --stat | tail -1
```

**3.** Що виведе сценарій?

```bash
git init -q r && cd r
echo hello > f && git add f
rm f
git status --short
git show :f
git commit -q -m "from index"
git show HEAD:f
```

**4.** Що виведе сценарій?

```bash
git init -q r && cd r
echo a > a && echo b > b && git add . && git commit -q -m "base"
git ls-files
echo c > c
git ls-files
git ls-files --others
```

**5.** Що виведе сценарій?

```bash
git init -q r && cd r
echo a > a && git add a && git commit -q -m "base"
echo b > a
git add a
git restore --staged a
git status --short
git restore a
git status --short
cat a
```

### Рівень 2. Короткий статус

**6.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > m && echo 1 > d && git add . && git commit -q -m base
echo 2 > m
git rm -q d
echo n > n && git add n
echo u > u
git status --short
```

**7.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m base
echo 2 > f && git add f && rm f
git status --short
```

**8.** Що виведе сценарій?

```bash
git init -q r && cd r
echo x > "file with spaces.txt"
git status --short
git status --short -z | tr '\0' '|'
echo
```

**9.** Що виведе сценарій?

```bash
git init -q r && cd r
mkdir -p a/b/c && touch a/b/c/x a/y
echo "*.tmp" > .gitignore && touch z.tmp
git status --short
git status --short --ignored
git status --short --untracked-files=no
echo "done"
```

**10.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m base
echo 2 > f && git add f
git status --porcelain=v2 | cut -d' ' -f1-3
```

### Рівень 3. git add

**11.** Що виведе сценарій?

```bash
git init -q r && cd r
mkdir sub && echo 1 > sub/a && echo 1 > top && git add . && git commit -q -m base
echo 2 > sub/a && echo 2 > top && echo n > sub/new
cd sub && git add . && cd ..
git status --short
```

**12.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > keep && echo 1 > del && git add . && git commit -q -m base
rm del && echo 2 > keep && echo n > fresh
git add -u
git status --short
```

**13.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m base
echo new > planned.txt
git add -N planned.txt
git status --short
git diff --stat | tail -1
git commit -q -am "with intent"
git ls-files
```

**14.** Що виведе сценарій?

```bash
git init -q r && cd r
echo "*.log" > .gitignore
touch app.log app.txt
git add -n .
git add app.log 2>&1 | head -1
git add -f app.log
git status --short
```

**15.** Що виведе сценарій?

```bash
git init -q r && cd r
printf '%s\n' a b c d e f g h i j k l > f && git add f && git commit -q -m base
printf '%s\n' A b c d e f g h i j k L > f
printf 'n\ny\n' | git add -p f > /dev/null
git diff --cached -U0 | grep '^[-+][^-+]'
git diff -U0 | grep '^[-+][^-+]'
```

**16.** Що виведе сценарій?

```bash
git init -q r && cd r
printf '%s\n' a b c d e f g h i j k l > f && git add f && git commit -q -m base
printf '%s\n' A b c d e f g h i j k L > f
printf 'a\n' | git add -p f > /dev/null
git status --short
```

### Рівень 4. git commit

**17.** Що виведе сценарій?

```bash
git init -q r && cd r
echo a > a && echo b > b && git add . && git commit -q -m base
echo a2 > a && echo b2 > b && git add .
git commit -q -m "only a" a
git status --short
git show --name-only --format=%s HEAD
```

**18.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q -m "nothing" 2>&1 | head -1
git commit -q --allow-empty -m "trigger CI"
git log --format=%s
git show --stat --format= HEAD | wc -l | tr -d ' '
```

**19.** Що виведе сценарій?

```bash
git init -q r && cd r
echo a > a && git add a && git commit -q -m "Typo in mesage"
git commit -q --amend -m "Fix typo in message"
git log --format=%s
git rev-list --count HEAD
git reflog | wc -l | tr -d ' '
```

**20.** Що виведе сценарій?

```bash
git init -q r && cd r
echo a > a && git add a && git commit -q -m "Add a"
git commit -q -s --allow-empty -m "Release notes"
git log -1 --format=%B
```

**21.** Що виведе сценарій?

```bash
git init -q r && cd r
printf 'Subject line\n\nBody paragraph.\n' > msg.txt
echo a > a && git add a
git commit -q -F msg.txt
git log -1 --format="[%s] [%b]"
```

**22.** Що виведе сценарій?

```bash
git init -q r && cd r
echo a > a && git add a && git commit -q -m "Add a"
git commit -q --amend --author="Someone Else <else@example.com>" --no-edit
git log -1 --format="%an | %cn"
git commit -q --amend --reset-author --no-edit
git log -1 --format="%an | %cn"
```

### Рівень 5. .gitignore

**23.** Що виведе сценарій?

```bash
git init -q r && cd r
printf 'secret.txt\n' > .gitignore
mkdir sub && touch secret.txt sub/secret.txt
printf '/top.txt\n' >> .gitignore
touch top.txt sub/top.txt
git status --short --untracked-files=all
```

**24.** Що виведе сценарій?

```bash
git init -q r && cd r
printf 'logs/*\n!logs/.gitkeep\n' > .gitignore
mkdir logs && touch logs/.gitkeep logs/today.log
git status --short --untracked-files=all
```

**25.** Що виведе сценарій?

```bash
git init -q r && cd r
mkdir -p a/cache b/c/cache && touch a/cache/x b/c/cache/y
printf '**/cache/\n' > .gitignore
git check-ignore a/cache/x b/c/cache/y
printf 'a/cache/\n' > .gitignore
git check-ignore a/cache/x b/c/cache/y
echo "exit=$?"
```

**26.** Що виведе сценарій?

```bash
git init -q r && cd r
echo "local-notes.md" >> .git/info/exclude
touch local-notes.md team.md
git status --short
cat .gitignore 2>&1 | head -1
```

**27.** Що виведе сценарій?

```bash
mkdir -p ~/.config/git && printf '.DS_Store\n*.swp\n' > ~/.config/git/ignore
git init -q r && cd r
touch .DS_Store main.c main.c.swp
git status --short
git check-ignore -v .DS_Store | cut -d: -f1 | sed 's#.*/##'
```

**28.** Що виведе сценарій?

```bash
git init -q r && cd r
mkdir -p docs/api && touch docs/a.pdf docs/api/b.pdf
printf 'docs/*.pdf\n' > .gitignore
git status --short --untracked-files=all
```

**29.** Що виведе сценарій?

```bash
git init -q r && cd r
echo "debug=1" > config.ini && git add config.ini && git commit -q -m base
echo "config.ini" > .gitignore
echo "debug=0" > config.ini
git status --short
git check-ignore config.ini || echo "not ignored: tracked"
git check-ignore --no-index config.ini
```

### Рівень 6. rm і mv

**30.** Що виведе сценарій?

```bash
git init -q r && cd r
echo a > a && git add a && git commit -q -m base
echo changed > a
git rm -q a 2>&1 | head -1
git rm -q --cached a
git status --short
ls
```

**31.** Що виведе сценарій?

```bash
git init -q r && cd r
mkdir -p src && printf '%s\n' 1 2 3 4 5 6 > src/util.js && git add . && git commit -q -m base
git mv src/util.js src/helpers.js
git status --short
printf '%s\n' 1 2 3 4 5 6 7 >> src/helpers.js
git add -A
git status --short
```

**32.** Що виведе сценарій?

```bash
git init -q r && cd r
printf '%s\n' a b c d > old.txt && git add . && git commit -q -m base
mv old.txt new.txt
printf 'completely different\n' > new.txt
git add -A
git status --short
```

**33.** Що виведе сценарій?

```bash
git init -q r && cd r
printf '%s\n' a b c d e > first.txt && git add . && git commit -q -m "create"
git mv first.txt second.txt && git commit -q -m "rename"
echo f >> second.txt && git commit -q -am "edit"
git log --format=%s -- second.txt
git log --format=%s --follow -- second.txt
```

**34.** Що виведе сценарій?

```bash
git init -q r && cd r
mkdir -p dir/inner && touch dir/inner/a dir/b && git add . && git commit -q -m base
git rm -q dir 2>&1 | head -1
git rm -q -r dir
git status --short
ls
```

### Рівень 7. Режими та особливі файли

**35.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 'echo hi' > s.sh && git add s.sh && git commit -q -m base
chmod +x s.sh
git status --short
git diff | grep mode
git -c core.fileMode=false status --short
echo "end"
```

**36.** Що виведе сценарій?

```bash
git init -q r && cd r
mkdir empty-dir with-keep && touch with-keep/.gitkeep
git add .
git status --short
```

**37.** Що виведе сценарій?

```bash
git init -q r && cd r
echo target > real.txt && ln -s real.txt alias.txt
git add . && git commit -q -m base
git ls-files -s | awk '{print $1, $4}'
git cat-file -p HEAD:alias.txt
echo
```

### Рівень 8. Робочий процес

**38.** Що виведе сценарій?

```bash
git init -q r && cd r
printf '%s\n' "fn a" 2 3 4 5 6 7 8 "fn z" > lib.txt && git add . && git commit -q -m base
printf '%s\n' "fn a fixed" 2 3 4 5 6 7 8 "fn z" "fn new" > lib.txt
printf 'y\nn\n' | git add -p lib.txt > /dev/null
git commit -q -m "Fix a"
git commit -q -am "Add new"
git log --format=%s
git show --format= -U0 HEAD~1 | grep '^[-+][^-+]'
git show --format= -U0 HEAD | grep '^[-+][^-+]'
```

**39.** Що виведе сценарій?

```bash
git init -q r && cd r
echo a > a && git add a && git commit -q -m base
echo b > b && echo c > c
git add b
git commit -q -m "Add b" --dry-run --short
git commit -q -m "Add b"
git status --short
```

**40.** Що виведе сценарій?

```bash
git init -q r && cd r
echo a > a && git add a && git commit -q -m "Add feature"
echo fix > a && git add a
git commit -q --amend --no-edit
git log --oneline | wc -l | tr -d ' '
git show HEAD:a
```

**41.** Що виведе сценарій?

```bash
git init -q r && cd r
echo a > a && git add a && git commit -q -m base
echo "console.log('debug')" >> a
git add a
git diff --staged | grep '^+[^+]'
git restore --staged a
git diff --staged --quiet && echo "index clean"
git diff --quiet || echo "worktree dirty"
```

### Рівень 9. Питання

**42.** Навіщо Git потрібен індекс, якщо можна було б комітити все змінене одразу?

**43.** Чому файл, доданий у `.gitignore`, продовжує з'являтися в `git status`, і як це виправити?

**44.** Чому виняток `!build/keep.txt` не працює після правила `build/` і як це виправити?

**45.** Що насправді робить `git commit --amend` і коли ним не можна користуватися?

**46.** Як Git визначає перейменування файлів, якщо не зберігає їх в історії?

### Рівень 10. Практика

**47.** Напишіть сценарій, який у репозиторії з одним файлом, де змінено два віддалені фрагменти (виправлення помилки на початку і нова функція в кінці), створює два окремі коміти «Fix header» і «Add footer» за допомогою `git add -p`, а потім показує журнал і змінені рядки кожного коміту.

**48.** Напишіть `.gitignore` для Node.js-проєкту, який ігнорує `node_modules/`, каталоги `dist/` і `coverage/`, усі `*.log`, файли `.env` і `.env.*` крім `.env.example`, а також вміст каталогу `tmp/`, зберігаючи `tmp/.gitkeep`. Перевірте його на наборі файлів через `git status` і `git check-ignore`.

**49.** Напишіть скрипт `stage-summary`, що з виходу `git status --porcelain=v2` рахує кількість файлів у категоріях «staged», «unstaged», «untracked» і виводить їх рядком `staged=N unstaged=M untracked=K`. Перевірте на репозиторії з усіма трьома видами змін.

**50.** Напишіть сценарій, що виправляє ситуацію «закомітив файл `secrets.env`, а потім ще два коміти»: перестає відстежувати файл (залишаючи його на диску), додає правило в `.gitignore`, комітить це і показує, що файл неіндексований, ігнорований, але все ще присутній у старих комітах.

### Відповіді

1. Результат:

   ```text
   ▶ 2
   ▶ 3
   ▶  M f
   ```

2. Результат:

   ```text
   ▶ MM f
   ▶  1 file changed, 1 insertion(+), 1 deletion(-)
   ▶  1 file changed, 1 insertion(+), 1 deletion(-)
   ```

3. Результат:

   ```text
   ▶ AD f
   ▶ hello
   ▶ hello
   ```

4. Результат:

   ```text
   ▶ a
   ▶ b
   ▶ a
   ▶ b
   ▶ c
   ```

5. Результат:

   ```text
   ▶  M a
   ▶ a
   ```

6. Результат:

   ```text
   ▶ D  d
   ▶  M m
   ▶ A  n
   ▶ ?? u
   ```

7. `▶ MD f`

8. Результат:

   ```text
   ▶ ?? "file with spaces.txt"
   ▶ ?? file with spaces.txt|
   ```

9. Результат:

   ```text
   ▶ ?? .gitignore
   ▶ ?? a/
   ▶ ?? .gitignore
   ▶ ?? a/
   ▶ !! z.tmp
   ▶ done
   ```

10. `▶ 1 M. N...`

11. Результат:

   ```text
   ▶ M  sub/a
   ▶ A  sub/new
   ▶  M top
   ```

12. Результат:

   ```text
   ▶ D  del
   ▶ M  keep
   ▶ ?? fresh
   ```

13. Результат:

   ```text
   ▶  A planned.txt
   ▶  1 file changed, 1 insertion(+)
   ▶ f
   ▶ planned.txt
   ```

14. Результат:

   ```text
   ▶ add '.gitignore'
   ▶ add 'app.txt'
   ▶ The following paths are ignored by one of your .gitignore files:
   ▶ A  app.log
   ▶ ?? .gitignore
   ▶ ?? app.txt
   ```

15. Результат:

   ```text
   ▶ -l
   ▶ +L
   ▶ -a
   ▶ +A
   ```

16. `▶ M  f`

17. Результат:

   ```text
   ▶ M  b
   ▶ only a
   ▶
   ▶ a
   ```

18. Результат:

   ```text
   ▶ On branch main
   ▶ trigger CI
   ▶ 0
   ```

19. Результат:

   ```text
   ▶ Fix typo in message
   ▶ 1
   ▶ 2
   ```

20. Результат:

   ```text
   ▶ Release notes
   ▶
   ▶ Signed-off-by: Alex Dev <alex@example.com>
   ▶
   ```

21. Результат:

   ```text
   ▶ [Subject line] [Body paragraph.
   ▶ ]
   ```

22. Результат:

   ```text
   ▶ Someone Else | Alex Dev
   ▶ Alex Dev | Alex Dev
   ```

23. Результат:

   ```text
   ▶ ?? .gitignore
   ▶ ?? sub/top.txt
   ```

24. Результат:

   ```text
   ▶ ?? .gitignore
   ▶ ?? logs/.gitkeep
   ```

25. Результат:

   ```text
   ▶ a/cache/x
   ▶ b/c/cache/y
   ▶ a/cache/x
   ▶ exit=0
   ```

26. Результат:

   ```text
   ▶ ?? team.md
   ▶ cat: .gitignore: No such file or directory
   ```

27. Результат:

   ```text
   ▶ ?? main.c
   ▶ ignore
   ```

28. Результат:

   ```text
   ▶ ?? .gitignore
   ▶ ?? docs/api/b.pdf
   ```

29. Результат:

   ```text
   ▶  M config.ini
   ▶ ?? .gitignore
   ▶ not ignored: tracked
   ▶ config.ini
   ```

30. Результат:

   ```text
   ▶ error: the following file has local modifications:
   ▶ D  a
   ▶ ?? a
   ▶ a
   ```

31. Результат:

   ```text
   ▶ R  src/util.js -> src/helpers.js
   ▶ A  src/helpers.js
   ▶ D  src/util.js
   ```

32. Результат:

   ```text
   ▶ A  new.txt
   ▶ D  old.txt
   ```

33. Результат:

   ```text
   ▶ edit
   ▶ rename
   ▶ edit
   ▶ rename
   ▶ create
   ```

34. Результат:

   ```text
   ▶ fatal: not removing 'dir' recursively without -r
   ▶ D  dir/b
   ▶ D  dir/inner/a
   ```

35. Результат:

   ```text
   ▶  M s.sh
   ▶ old mode 100644
   ▶ new mode 100755
   ▶ end
   ```

36. `▶ A  with-keep/.gitkeep`

37. Результат:

   ```text
   ▶ 120000 alias.txt
   ▶ 100644 real.txt
   ▶ real.txt
   ```

38. Результат:

   ```text
   ▶ Add new
   ▶ Fix a
   ▶ base
   ▶ -fn a
   ▶ +fn a fixed
   ▶ +fn new
   ```

39. Результат:

   ```text
   ▶ A  b
   ▶ ?? c
   ▶ ?? c
   ```

40. Результат:

   ```text
   ▶ 1
   ▶ fix
   ```

41. Результат:

   ```text
   ▶ +console.log('debug')
   ▶ index clean
   ▶ worktree dirty
   ```

42. Індекс — це проміжний знімок, у якому складається наступний коміт, і він відокремлює «що змінено на диску» від «що буде зафіксовано». Завдяки цьому коміт можна сформувати свідомо: з частини файлів, з частини змін у файлі (`git add -p`), залишивши налагоджувальний код, експерименти й незавершену роботу в робочому дереві. Так одна сесія редагування, у якій ви одночасно виправили помилку, перейменували змінну й почали нову функцію, перетворюється на кілька атомарних комітів, кожен з яких легко переглянути, відкотити чи перенести в іншу гілку. Індекс також дає точку перевірки: `git diff --staged` показує рівно те, що піде в історію. Крім того, індекс відіграє технічну роль: він кешує метадані файлів для швидкого `status` і зберігає три версії файлу під час конфлікту злиття. Для простих випадків є скорочення `git commit -a`, але воно додає лише відстежувані файли.

43. `.gitignore` впливає лише на невідстежувані файли: він каже `status` не показувати їх як нові, а `add` — не додавати їх. Якщо файл уже є в індексі (його колись закомітили), Git продовжує відстежувати його, і будь-які зміни видно як modified незалежно від правил ігнорування. Щоб перестати відстежувати файл, не видаляючи його з диска, виконують `git rm --cached file` (для каталогу — `-r`) і комітять це разом з оновленим `.gitignore`. У колег після отримання цього коміту файл буде видалено з диска, тому для конфігурацій зазвичай комітять шаблон (`config.example.ini`), а реальний файл кожен створює сам. Важливо: файл залишається в старих комітах, тож якщо це був секрет, його треба вважати скомпрометованим і замінити, а за потреби переписати історію. Перевірити, чи спрацьовує правило, допомагає `git check-ignore -v --no-index file`.

44. Коли Git бачить, що каталог відповідає правилу ігнорування, він узагалі не заходить у нього і не перевіряє файли всередині, з міркувань продуктивності. Тому правило-виняток для файлу всередині ігнорованого каталогу ніколи не застосовується: батьківський каталог уже виключено. Документація прямо каже, що неможливо повторно включити файл, якщо його батьківський каталог виключено. Виправлення — ігнорувати не сам каталог, а його вміст: `build/*` замість `build/`, і тоді `!build/keep.txt` працює, бо каталог `build` не виключений, а виключені окремі записи в ньому. Для вкладених каталогів потрібно повторювати прийом на кожному рівні (`build/*`, `!build/sub/`, `build/sub/*`, `!build/sub/keep.txt`). Перевіряти результат зручно через `git status --untracked-files=all` і `git check-ignore -v path`.

45. `--amend` не змінює існуючий коміт — коміти в Git незмінні, бо їхній ідентифікатор є хешем вмісту. Він створює новий коміт з тим самим батьком, що й останній, вміст якого береться з поточного індексу, а повідомлення — нове або старе (`--no-edit`), і переставляє поточну гілку на новий коміт. Старий коміт залишається в базі об'єктів і доступний через reflog, доки його не прибере збирач сміття. Через це amend ідеальний для виправлення щойно зробленого локального коміту: забутий файл, опечатка в повідомленні, дрібне виправлення. Але якщо коміт уже надіслано в спільну гілку, у колег і на сервері залишається старий коміт, ваш новий з ним розходиться, звичайний push буде відхилено, а force push перепише історію, на якій інші вже могли будувати роботу. Для опублікованих комітів правильно зробити новий коміт з виправленням, або, у власній гілці pull request, — amend і `push --force-with-lease` за домовленістю з командою.

46. У комітах Git зберігає лише знімки: дерево з іменами файлів і посиланнями на їхній вміст. Перейменування як окремої операції там немає — у новому коміті просто є файл з іншим іменем, а старого немає. Коли потрібно показати зміни (`status`, `diff`, `log --name-status`, злиття), Git шукає пари «видалений файл — новий файл» і порівнює їх вміст; якщо схожість не менша за поріг (за замовчуванням 50 %, змінюється опцією `-M`), пара відображається як перейменування `R` з відсотком схожості. Тому `git mv` — лише зручність, рівнозначна `mv` плюс `git add` обох шляхів, а перейменування разом із сильною зміною вмісту може бути показане як видалення й додавання. Практичні наслідки: історію файлу після перейменування показує `git log --follow`, злиття коректно переносить зміни на перейменовані файли, якщо вміст достатньо схожий, і корисно робити перейменування окремим комітом без суттєвих змін вмісту, щоб виявлення працювало надійно.

47. Один з розв'язків:

   ```bash
   git init -q r && cd r
   printf '%s\n' "header bug" l2 l3 l4 l5 l6 l7 l8 l9 "end" > page.txt
   git add page.txt && git commit -q -m "Initial page"
   printf '%s\n' "header fixed" l2 l3 l4 l5 l6 l7 l8 l9 "end" "footer" > page.txt
   printf 'y\nn\n' | git add -p page.txt > /dev/null
   git commit -q -m "Fix header"
   git add page.txt
   git commit -q -m "Add footer"
   git log --format=%s
   for c in HEAD~1 HEAD; do echo "== $(git log -1 --format=%s $c)"; git show --format= -U0 $c | grep '^[-+][^-+]'; done
   ```

   Перевірка:

   ```text
   ▶ Add footer
   ▶ Fix header
   ▶ Initial page
   ▶ == Fix header
   ▶ -header bug
   ▶ +header fixed
   ▶ == Add footer
   ▶ +footer
   ```

48. Один з розв'язків:

   ```bash
   git init -q app && cd app
   printf '%s\n' "node_modules/" "dist/" "coverage/" "*.log" ".env" ".env.*" "!.env.example" "tmp/*" "!tmp/.gitkeep" > .gitignore
   mkdir -p node_modules/x dist coverage tmp src
   touch node_modules/x/index.js dist/app.js coverage/lcov.info npm-debug.log .env .env.local .env.example tmp/.gitkeep tmp/cache.bin src/index.js
   git status --short --untracked-files=all
   git check-ignore -v .env.local tmp/cache.bin npm-debug.log | awk '{print $2}'
   ```

   Перевірка:

   ```text
   ▶ ?? .env.example
   ▶ ?? .gitignore
   ▶ ?? src/index.js
   ▶ ?? tmp/.gitkeep
   ▶ .env.local
   ▶ tmp/cache.bin
   ▶ npm-debug.log
   ```

49. Один з розв'язків:

   ```bash
   stage_summary() {
     git status --porcelain=v2 | awk '
       $1 == "?" { u++ ; next }
       $1 == "1" || $1 == "2" { xy = $2; if (substr(xy,1,1) != ".") s++; if (substr(xy,2,1) != ".") w++ }
       END { printf "staged=%d unstaged=%d untracked=%d\n", s, w, u }'
   }
   git init -q r && cd r
   echo 1 > a && echo 1 > b && echo 1 > c && git add . && git commit -q -m base
   echo 2 > a && git add a
   echo 2 > b
   echo 2 > c && git add c && echo 3 > c
   touch new1 new2
   stage_summary
   ```

   Перевірка:

   ```text
   ▶ staged=2 unstaged=2 untracked=2
   ```

50. Один з розв'язків:

   ```bash
   git init -q r && cd r
   echo "app" > app.txt && echo "TOKEN=abc" > secrets.env
   git add . && git commit -q -m "Initial"
   echo "v2" >> app.txt && git commit -q -am "Work 1"
   echo "v3" >> app.txt && git commit -q -am "Work 2"
   git rm -q --cached secrets.env
   echo "secrets.env" >> .gitignore
   git add .gitignore
   git commit -q -m "Stop tracking secrets.env"
   echo "tracked: $(git ls-files secrets.env | wc -l | tr -d ' ')"
   echo "ignored: $(git check-ignore secrets.env)"
   echo "on disk: $(cat secrets.env)"
   echo "in history: $(git log --format=%s -- secrets.env | tr '\n' ',')"
   git show HEAD~1:secrets.env
   ```

   Перевірка:

   ```text
   ▶ tracked: 0
   ▶ ignored: secrets.env
   ▶ on disk: TOKEN=abc
   ▶ in history: Stop tracking secrets.env,Initial,
   ▶ TOKEN=abc
   ```
