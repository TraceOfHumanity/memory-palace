# Скасування змін: restore, reset, revert, clean, reflog

Помилки в Git неминучі: не той файл у коміті, зайві зміни в робочому дереві, коміт не на тій гілці, невдалий `reset --hard`. Правильний інструмент залежить від двох питань: **де** зміна (робоче дерево, індекс, локальний коміт, опублікований коміт) і **чи потрібно зберегти** історію. Ця нотатка систематизує `restore`, три (насправді п'ять) режимів `reset`, `revert` зокрема для комітів злиття, `clean`, а також reflog як «машину часу», що дозволяє повернути майже все.

Пов'язані нотатки: [02-snapshots-and-workflow.md](02-snapshots-and-workflow.md), [03-object-model.md](03-object-model.md), [04-history-and-diff.md](04-history-and-diff.md), [06.3-rebase-and-cherry-pick.md](06.3-rebase-and-cherry-pick.md), [08-stash-tags-worktrees.md](08-stash-tags-worktrees.md).

Кожен сценарій виконується в порожньому каталозі `/work`; час комітів фіксований.

## 1. Карта рішень

| Що потрібно скасувати | Команда | Чи знищує дані |
|---|---|---|
| незакомічені зміни файлу | `git restore file` | так — зміни в робочому дереві |
| додавання в індекс | `git restore --staged file` | ні |
| невідстежувані файли | `git clean -n`, потім `-f` | так |
| останній локальний коміт, зберігши зміни | `git reset --soft HEAD~1` | ні |
| кілька локальних комітів, зміни — в робоче дерево | `git reset HEAD~3` | ні |
| локальні коміти разом зі змінами | `git reset --hard HEAD~3` | так (але коміти — в reflog) |
| опублікований коміт | `git revert hash` | ні, додає новий коміт |
| повідомлення/вміст останнього коміту | `git commit --amend` | ні (старий — у reflog) |
| «загублений» коміт | `git reflog` + `git branch` / `reset` | — |

Головне правило: **історію, яку вже отримали інші, не переписують** (`reset`, `amend`, `rebase`), а скасовують новим комітом (`revert`).

## 2. `git restore`: файли

`git restore` (з Git 2.23) відновлює файли з індексу чи коміту. До нього те саме робили `git checkout -- file` і `git reset file`; ці форми працюють і досі.

| Форма | Звідки → куди |
|---|---|
| `git restore file` | індекс → робоче дерево (скасувати незакомічені зміни) |
| `git restore --staged file` | HEAD → індекс (прибрати з індексу) |
| `git restore --staged --worktree file` (`-SW`) | HEAD → індекс і робоче дерево |
| `git restore --source=rev file` | будь-який коміт → робоче дерево |
| `git restore -p` | вибірково, по фрагментах |
| `git restore .` | усі файли поточного каталогу |

```bash
git init -q r && cd r
echo v1 > f && git add f && git commit -q -m v1
echo v2 > f && git commit -q -am v2
echo v3 > f && git add f && echo v4 > f
git restore f
cat f
git restore --staged f
git status --short
cat f
git restore --source=HEAD~1 f
cat f
git status --short
```

```text
▶ v3
▶  M f
▶ v3
▶ v1
▶  M f
```

Зверніть увагу на порядок: `git restore f` бере версію **з індексу** (`v3`), а не з HEAD. Щоб повернути файл точно до коміту, потрібен `-SW` або `--source=HEAD`.

`git restore` безповоротно знищує незакомічені зміни робочого дерева: Git їх ніколи не бачив і не може повернути. Якщо сумніваєтесь — спершу `git stash`.

## 3. `git reset`: переміщення гілки

`git reset <коміт>` переставляє **поточну гілку** (а з нею HEAD) на вказаний коміт. Режим визначає, що станеться з індексом і робочим деревом.

| Режим | Гілка | Індекс | Робоче дерево | Типове застосування |
|---|---|---|---|---|
| `--soft` | ✔ | — | — | об'єднати останні коміти, переписати повідомлення |
| `--mixed` (за замовчуванням) | ✔ | ✔ | — | «розкомітити» зі збереженням змін як незакомічених |
| `--hard` | ✔ | ✔ | ✔ | повністю викинути коміти й зміни |
| `--keep` | ✔ | ✔ | ✔, але відмовляє, якщо втратить локальні зміни | безпечніша альтернатива `--hard` |
| `--merge` | ✔ | ✔ | ✔, зберігаючи незакомічені зміни | вихід зі злиття |

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
echo 2 > f && git commit -q -am two
for mode in soft mixed hard; do
  git reset -q --hard main@{0} 2>/dev/null
  git reset -q --$mode HEAD~1
  printf '%-6s head=%s ' $mode "$(git log -1 --format=%s)"
  printf 'status=[%s] file=%s\n' "$(git status --short | tr '\n' ' ' | sed 's/ $//')" "$(cat f)"
  git reset -q --hard "$(git rev-parse HEAD@{1})"
done
```

```text
▶ soft   head=one status=[M  f] file=2
▶ mixed  head=one status=[ M f] file=2
▶ hard   head=one status=[] file=1
```

### Об'єднати кілька комітів у один

```bash
git init -q r && cd r
echo 0 > f && git add f && git commit -q -m base
for i in 1 2 3; do echo "$i" >> f; git commit -q -am "wip $i"; done
git reset -q --soft HEAD~3
git commit -q -m "Implement feature"
git log --format=%s
git show --format= --stat HEAD | tail -1
```

```text
▶ Implement feature
▶ base
▶  1 file changed, 3 insertions(+)
```

### `reset` для шляху

`git reset -- file` (або `git reset HEAD file`) — старий спосіб прибрати файл з індексу, рівнозначний `git restore --staged file`. Він не рухає гілку. Режими `--soft`/`--hard` зі шляхами не працюють.

### `--keep` і `--hard`

```bash
git init -q r && cd r
echo 1 > a && echo 1 > b && git add . && git commit -q -m one
echo 2 > a && git commit -q -am two
echo local > b
git reset --keep HEAD~1
cat a b
git reset -q --hard HEAD@{1}
echo local > a
git reset --keep HEAD~1 2>&1 | head -1
```

```text
▶ 1
▶ local
▶ error: Entry 'a' not uptodate. Cannot merge.
```

`--keep` переносить незакомічені зміни, якщо вони не конфліктують зі зміною файлів, і відмовляється інакше. `--hard` у тій самій ситуації мовчки знищив би `local`.

### ORIG_HEAD

Небезпечні операції (`reset`, `merge`, `rebase`, `am`) записують попереднє положення в `ORIG_HEAD`, тож щойно зроблений reset можна скасувати одразу:

```bash
git init -q r && cd r
for i in 1 2 3; do echo $i > f; git add f; git commit -q -m "c$i"; done
git reset -q --hard HEAD~2
git log --format=%s | tr '\n' ' '; echo
git reset -q --hard ORIG_HEAD
git log --format=%s | tr '\n' ' '; echo
```

```text
▶ c1
▶ c3 c2 c1
```

## 4. `git revert`: скасувати новим комітом

`git revert <коміт>` створює новий коміт, що застосовує **зворотну** зміну. Історія зберігається, тож це безпечно для спільних гілок.

```bash
git init -q r && cd r
printf 'a\nb\nc\n' > f && git add f && git commit -q -m base
sed -i '' 's/b/B/' f && git commit -q -am "Uppercase b"
echo d >> f && git commit -q -am "Add d"
git revert --no-edit HEAD~1 > /dev/null
git log --format=%s
cat f
```

```text
▶ Revert "Uppercase b"
▶ Add d
▶ Uppercase b
▶ base
▶ a
▶ b
▶ c
▶ d
```

| Опція | Дія |
|---|---|
| `--no-edit` | стандартне повідомлення `Revert "..."` |
| `-n`, `--no-commit` | лише застосувати до індексу (кілька реверсій одним комітом) |
| `A..B` | реверсувати діапазон (від нових до старих) |
| `-m 1` | для коміту злиття: відносно якого батька скасовувати |
| `--continue`, `--abort`, `--skip` | керування після конфлікту |

### Revert коміту злиття

Коміт злиття має кількох батьків, тож Git має знати, що вважати «основною лінією»: `-m 1` означає «скасувати все, що принесла злита гілка, відносно першого батька».

```bash
git init -q r && cd r
echo base > f && git add f && git commit -q -m base
git switch -q -c feature && echo feature > g && git add g && git commit -q -m "feature"
git switch -q main && git merge -q --no-ff --no-edit feature
git revert --no-edit HEAD 2>&1 | head -1
git revert --no-edit -m 1 HEAD > /dev/null
ls
git log --format=%s
```

```text
▶ error: commit fbc3fcd817ef742dc5607aeb07047fb033a16d3c is a merge but no -m option was given.
▶ f
▶ Revert "Merge branch 'feature'"
▶ Merge branch 'feature'
▶ feature
▶ base
```

Пастка: після реверсії злиття **повторне злиття** тієї самої гілки нічого не принесе — Git вважає її коміти вже злитими. Щоб повернути зміни, треба реверсувати сам revert-коміт («revert the revert») і лише потім зливати нові коміти.

```bash
git init -q r && cd r
echo base > f && git add f && git commit -q -m base
git switch -q -c feature && echo v1 > g && git add g && git commit -q -m "feature v1"
git switch -q main && git merge -q --no-ff --no-edit feature
git revert --no-edit -m 1 HEAD > /dev/null
git switch -q feature && echo v2 > h && git add h && git commit -q -m "feature v2"
git switch -q main && git merge -q --no-edit feature
ls | tr '\n' ' '; echo
git revert --no-edit ':/^Revert' > /dev/null
ls | tr '\n' ' '; echo
git log --format=%s --first-parent
```

```text
▶ f h
▶ f g h
▶ Reapply "Merge branch 'feature'"
▶ Merge branch 'feature'
▶ Revert "Merge branch 'feature'"
▶ Merge branch 'feature'
▶ base
```

## 5. `git clean`: невідстежувані файли

| Опція | Дія |
|---|---|
| `-n` | лише показати (завжди починайте з нього) |
| `-f` | видалити (обов'язковий, якщо `clean.requireForce` не вимкнено) |
| `-d` | разом з невідстежуваними каталогами |
| `-x` | разом з ігнорованими файлами (`node_modules`, збірки) |
| `-X` | **лише** ігноровані (очистити артефакти, зберігши нові файли) |
| `-i` | інтерактивно |
| `-e pattern` | виключити |

```bash
git init -q r && cd r
echo "*.log" > .gitignore && git add .gitignore && git commit -q -m base
mkdir tmpdir && touch new.txt app.log tmpdir/x
git clean -n
git clean -nd
git clean -ndX
git clean -ndx
git clean -fdx -q
ls -A | grep -v '^.git$'
```

```text
▶ Would remove new.txt
▶ Would remove new.txt
▶ Would remove tmpdir/
▶ Would remove app.log
▶ Would remove app.log
▶ Would remove new.txt
▶ Would remove tmpdir/
▶ .gitignore
```

`git clean` — найнебезпечніша команда в цій нотатці: невідстежувані файли не мають жодної копії в Git, і reflog їх не поверне.

## 6. reflog: машина часу

Reflog — локальний журнал переміщень кожного посилання (HEAD і гілок): коміти, перемикання, reset, rebase, amend, злиття. Він не передається при push/clone і зберігається 90 днів (30 днів для записів з недосяжними комітами).

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
echo 2 > f && git commit -q -am two
git switch -q -c topic && echo 3 > f && git commit -q -am three
git switch -q main
git reset -q --hard HEAD~1
git reflog --format='%gd %gs'
git reflog show topic --format='%gd %gs'
```

```text
▶ HEAD@{0} reset: moving to HEAD~1
▶ HEAD@{1} checkout: moving from topic to main
▶ HEAD@{2} commit: three
▶ HEAD@{3} checkout: moving from main to topic
▶ HEAD@{4} commit: two
▶ HEAD@{5} commit (initial): one
▶ topic@{0} commit: three
▶ topic@{1} branch: Created from HEAD
```

### Сценарії відновлення

| Ситуація | Відновлення |
|---|---|
| помилковий `reset --hard` | `git reset --hard HEAD@{1}` або `ORIG_HEAD` |
| видалив гілку | `git reflog` → хеш верхнього коміту → `git branch name hash` |
| невдалий rebase | `git reflog` → стан до `rebase (start)` → `git reset --hard` |
| невдалий `--amend` | `git reset --soft HEAD@{1}` |
| коміти в detached HEAD після перемикання | `git reflog` → `git branch rescue hash` |
| reflog уже не має запису | `git fsck --lost-found` (недосяжні коміти) |

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m base
git switch -q -c experiment
echo x > x && git add x && git commit -q -m "valuable work"
git switch -q main
git branch -D experiment
git log --all --format=%s
hash=$(git reflog --format='%h %gs' | grep -m1 'valuable work' | cut -d' ' -f1)
git branch experiment "$hash"
git log experiment --format=%s
```

```text
▶ Deleted branch experiment (was c89585c).
▶ base
▶ valuable work
▶ base
```

`git branch -D` друкує хеш видаленої гілки («Deleted branch experiment (was abc1234)») — найпростіше джерело для відновлення.

## 7. Типові ситуації

**Закомітив не на ту гілку** (ще не надіслано):

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m base
echo 2 > f && git commit -q -am "feature work"
git branch feature
git reset -q --hard HEAD~1
git switch -q feature
git log --format=%s main
git log --format=%s feature
```

```text
▶ base
▶ feature work
▶ base
```

**Забув файл в останньому коміті**: `git add file && git commit --amend --no-edit`.

**Виправити старий коміт**: `git commit --fixup=<hash>` і `git rebase -i --autosquash <hash>~` ([06.3-rebase-and-cherry-pick.md](06.3-rebase-and-cherry-pick.md)).

**Повернути один файл до стану з минулого коміту**: `git restore --source=<hash> -- file` (і закомітити).

**Скасувати локальні зміни повністю, як у свіжому клоні**: `git reset --hard && git clean -fdx` (після `-n`!).

**Відкотити зміни, вже надіслані в main**: `git revert <hash>` і push — без переписування історії.

## Кілька способів зрузуміти

**1. Як три перемикачі.** `reset` має три «повзунки»: гілку, індекс, робоче дерево. `--soft` рухає перший, `--mixed` — перші два, `--hard` — усі три. `restore` не рухає гілку взагалі, а копіює файли між областями.

**2. Як «стерти» проти «записати протилежне».** `reset` переписує минуле (як стерти рядки в зошиті), `revert` дописує виправлення (як бухгалтерський сторнувальний запис). У спільному журналі допустимий лише другий спосіб.

**3. Як незмінні коміти і рухомі вказівники.** Жоден `reset` не знищує коміт — він лише переставляє вказівник гілки. Коміт стає недосяжним, але ще існує, і reflog пам'ятає, де вказівник був раніше. Знищуються по-справжньому лише незакомічені зміни.

**4. Як рівні ризику.** Зміни в комітах — найбезпечніші (reflog), в індексі — менш (blob є в базі, але без імені), у робочому дереві — найвразливіші. Звідси звичка: перед небезпечною операцією закомітити чи сховати (`stash`) роботу.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| `reset --hard` з незакоміченою роботою | зміни втрачено безповоротно | `stash`, `reset --keep` |
| `reset` опублікованих комітів і force push | історія колег розходиться | `revert` |
| `git clean -fdx` без `-n` | видалено нові файли, `.env`, локальні налаштування | спершу `-n`, або `-X` |
| `git restore file` очікуючи версію з HEAD | відновлено версію з індексу | `restore -SW` або `--source=HEAD` |
| `git revert` коміту злиття без `-m` | помилка | `-m 1` |
| повторне злиття після revert злиття | зміни не повертаються | revert самого revert-коміту |
| паніка після «втрати» комітів | непотрібне переписування | `git reflog` |
| reflog на іншій машині | там немає ваших записів | reflog локальний; шукайте там, де працювали |

## Шпаргалка

```bash
git restore file; git restore --staged file; git restore -SW --source=rev file; git restore -p
git reset --soft|--mixed|--hard|--keep rev; git reset -- file; git reset --hard ORIG_HEAD
git revert [--no-edit] [-n] rev; git revert -m 1 merge; git revert A..B
git clean -n; git clean -fd; -x (з ігнорованими); -X (лише ігноровані)
git reflog [branch]; HEAD@{n}; git branch rescue HEAD@{n}; git fsck --lost-found
```

## Задачі для закріплення

У задачах кожен сценарій виконується в порожньому каталозі `/work`; час комітів фіксований.

### Рівень 1. restore

**1.** Що виведе сценарій?

```bash
git init -q r && cd r
echo one > f && git add f && git commit -q -m one
echo two > f && git add f
echo three > f
git restore f
cat f
git restore -SW f
cat f
git status --short
```

**2.** Що виведе сценарій?

```bash
git init -q r && cd r
echo a > a && echo b > b && git add . && git commit -q -m base
echo a2 > a && echo b2 > b && echo c > c
git restore .
git status --short
cat a b
```

**3.** Що виведе сценарій?

```bash
git init -q r && cd r
echo v1 > f && git add f && git commit -q -m v1
echo v2 > f && git commit -q -am v2
git restore --source=HEAD~1 --staged f
git status --short
cat f
git show :f
```

**4.** Що виведе сценарій?

```bash
git init -q r && cd r
echo a > a && git add a && git commit -q -m base
git rm -q a
git status --short
git restore --staged a
git status --short
git restore a
git status --short
cat a
```

**5.** Що виведе сценарій?

```bash
git init -q r && cd r
printf '%s\n' 1 2 3 4 5 6 7 8 9 > f && git add f && git commit -q -m base
printf '%s\n' X 2 3 4 5 6 7 8 Y > f
printf 'n\ny\n' | git restore -p f > /dev/null
cat f | tr '\n' ' '; echo
```

**6.** Що виведе сценарій?

```bash
git init -q r && cd r
echo a > f && git add f && git commit -q -m base
echo b > f
git checkout -- f
cat f
echo c > f && git add f
git reset -q f
git status --short
```

### Рівень 2. reset

**7.** Що виведе сценарій?

```bash
git init -q r && cd r
for i in 1 2 3; do echo $i > f; git add f; git commit -q -m "c$i"; done
git reset -q --soft HEAD~2
git log --format=%s
git status --short
git diff --staged | grep '^[-+][0-9]'
```

**8.** Що виведе сценарій?

```bash
git init -q r && cd r
for i in 1 2 3; do echo $i > "f$i"; git add .; git commit -q -m "c$i"; done
git reset -q HEAD~2
git log --format=%s
git status --short
```

**9.** Що виведе сценарій?

```bash
git init -q r && cd r
for i in 1 2 3; do echo $i > "f$i"; git add .; git commit -q -m "c$i"; done
echo dirty > f1
echo untracked > u
git reset -q --hard HEAD~1
ls | tr '\n' ' '; echo
cat f1
```

**10.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
echo 2 > f && git commit -q -am two
git reset -q --hard HEAD~1
git log --format=%s
git reset -q --hard ORIG_HEAD
git log --format=%s
```

**11.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > a && git add a && git commit -q -m one
echo 2 > a && git commit -q -am two
echo wip > b && git add b
git reset -q --soft HEAD~1
git status --short
git commit -q -m "combined"
git log --format=%s
```

**12.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > a && echo 1 > b && git add . && git commit -q -m one
echo 2 > a && git commit -q -am two
echo local > b
git reset --keep HEAD~1 && echo "keep ok"
cat a b
echo local > a
git reset --keep HEAD@{1} > /dev/null 2>&1 || echo "keep refused"
cat a
```

**13.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
git reset --hard HEAD~1 2>&1 | head -1 | cut -d: -f1
git reset --soft HEAD 2>&1 && echo "noop ok"
git reset --hard -- f 2>&1 | head -1 | cut -c1-40
```

**14.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
git switch -q -c side && echo 2 > f && git commit -q -am two
git switch -q main
git reset -q --hard side
git log --format=%s main
git branch --show-current
```

**15.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
echo 2 > f && git commit -q -am two
git reset -q HEAD~1 -- f
git log --format=%s | head -1
git status --short
git diff --staged | grep '^[-+][0-9]'
```

**16.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
echo 2 > f && git commit -q -am two
echo 3 > f && git commit -q -am three
git reset -q --hard HEAD~2
git reset -q --hard HEAD@{1}
git log -1 --format=%s
git reset -q --hard HEAD@{2}
git log -1 --format=%s
```

### Рівень 3. revert

**17.** Що виведе сценарій?

```bash
git init -q r && cd r
echo a > a && git add a && git commit -q -m "Add a"
echo b > b && git add b && git commit -q -m "Add b"
echo c > c && git add c && git commit -q -m "Add c"
git revert --no-edit HEAD~1 > /dev/null
ls | tr '\n' ' '; echo
git log --format=%s | head -1
git rev-list --count HEAD
```

**18.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 0 > f && git add f && git commit -q -m base
for i in 1 2 3; do echo $i > "f$i"; git add .; git commit -q -m "add f$i"; done
git revert --no-edit -n HEAD~2..HEAD
git status --short
git commit -q -m "Revert f1-f3"
ls | tr '\n' ' '; echo
git log --format=%s | head -1
```

**19.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
echo 2 > f && git commit -q -am two
echo 3 > f && git commit -q -am three
git revert --no-edit HEAD~1 > /dev/null 2>&1
echo "exit=$?"
git status --short
git revert --abort
git log --format=%s | head -1
cat f
```

**20.** Що виведе сценарій?

```bash
git init -q r && cd r
echo a > a && git add a && git commit -q -m "Add a"
git revert --no-edit HEAD > /dev/null
git revert --no-edit HEAD > /dev/null
git log --format=%s
ls
```

**21.** Що виведе сценарій?

```bash
git init -q r && cd r
echo base > f && git add f && git commit -q -m base
git switch -q -c topic && echo t > t && git add t && git commit -q -m topic
git switch -q main && echo m > m && git add m && git commit -q -m main
git merge -q --no-edit topic
git revert --no-edit -m 1 HEAD > /dev/null
ls | tr '\n' ' '; echo
git reset -q --hard HEAD~1
git revert --no-edit -m 2 HEAD > /dev/null
ls | tr '\n' ' '; echo
```

**22.** Що виведе сценарій?

```bash
git init -q r && cd r
echo base > f && git add f && git commit -q -m base
git switch -q -c feat && echo v1 > g && git add g && git commit -q -m v1
git switch -q main && git merge -q --no-ff --no-edit feat
git revert --no-edit -m 1 HEAD > /dev/null
git merge feat 2>&1 | tail -1
ls | tr '\n' ' '; echo
```

**23.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
echo 2 > f && git commit -q -am two
git revert --no-edit -n HEAD > /dev/null
git status --short
cat f
git log -1 --format=%s
git revert --quit
git commit -q -m "Undo two"
git log --format=%s | tr '\n' ' '; echo
```

**24.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
echo 2 > f && git commit -q -am two
git revert --no-edit HEAD > /dev/null
git log -1 --format=%b | head -1 | sed 's/[0-9a-f]\{40\}/HASH/'
```

### Рівень 4. clean

**25.** Що виведе сценарій?

```bash
git init -q r && cd r
echo "build/" > .gitignore && git add . && git commit -q -m base
mkdir build src && touch build/out src/new.js notes.txt
git clean -n
git clean -nd
git clean -ndX
```

**26.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m base
touch a b
git clean 2>&1 | head -1 | cut -d: -f1
git -c clean.requireForce=false clean -q
ls | wc -l | tr -d ' '
```

**27.** Що виведе сценарій?

```bash
git init -q r && cd r
printf '*.o\n.env\n' > .gitignore && git add . && git commit -q -m base
touch main.o .env draft.c
git clean -fX -e '!.env' -q
ls -A | grep -v '^.git' | tr '\n' ' '; echo
```

**28.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m base
echo 2 > f && touch new
git reset -q --hard
git status --short
git clean -fdq
git status --short
echo "clean: $(cat f)"
```

### Рівень 5. reflog

**29.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
echo 2 > f && git commit -q -am two
git commit -q --amend -m "two fixed"
git reflog --format='%gs'
```

**30.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
echo 2 > f && git commit -q -am two
git switch -q -c b && git switch -q main && git switch -q b
git reflog --format='%gs' | head -3
git reflog show main --format='%gs'
```

**31.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
echo 2 > f && git commit -q -am "two original"
git commit -q --amend -m "two amended"
git reset -q --soft HEAD@{1}
git log --format=%s
git status --short
```

**32.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m base
git switch -q --detach
echo 2 > f && git commit -q -am "detached work"
git switch -q main 2>&1
git log --all --format=%s
git branch rescue HEAD@{1}
git log rescue --format=%s | head -1
```

**33.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m base
git switch -q -c gone && echo 2 > f && git commit -q -am "gone work"
git switch -q main
git branch -D gone | sed 's/(was [0-9a-f]*)/(was HASH)/'
git branch gone "$(git reflog --format='%H %gs' | grep -m1 'gone work' | cut -d' ' -f1)"
git log gone -1 --format=%s
```

**34.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
echo 2 > f && git commit -q -am two
git reset -q --hard HEAD~1
git log --format=%s -g | tr '\n' ' '; echo
git log --format=%s 'HEAD@{1}' -1
```

**35.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
echo staged > f && git add f
git reset -q --hard
git fsck --lost-found 2>/dev/null | cut -d' ' -f1,2
git show "$(git fsck --lost-found 2>/dev/null | awk '{print $3}')"
```

### Рівень 6. Ситуації

**36.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m base
echo 2 >> f && git commit -q -am "fix on main by mistake"
git switch -q -c hotfix
git switch -q main
git reset -q --hard HEAD~1
git log --format=%s main | tr '\n' ' '; echo
git log --format=%s hotfix | tr '\n' ' '; echo
```

**37.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > a && git add a && git commit -q -m "Add feature"
echo test > a.test
git add a.test
git commit -q --amend --no-edit
git log --format=%s | wc -l | tr -d ' '
git show --name-only --format= HEAD | tr '\n' ' '; echo
```

**38.** Що виведе сценарій?

```bash
git init -q r && cd r
echo good > config && git add . && git commit -q -m good
echo bad > config && git commit -q -am bad
echo other > x && git add x && git commit -q -m other
git restore --source=HEAD~2 config
git commit -q -am "Restore config"
cat config
git log --format=%s | tr '\n' ' '; echo
```

**39.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
git rm -q f && git commit -q -m "delete f"
echo x > other && git add other && git commit -q -m other
git restore --source="$(git rev-list -n 1 HEAD -- f)^" f
cat f
git status --short
```

**40.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
echo 2 > f && git commit -q -am two
git checkout -q HEAD~1 -- f
git status --short
cat f
git checkout -q HEAD -- f
cat f
```

### Рівень 7. Питання

**41.** Чим `git reset` відрізняється від `git revert` і коли що використовувати?

**42.** Поясніть різницю між режимами `--soft`, `--mixed`, `--hard` і `--keep` команди `git reset`.

**43.** Як відновити роботу після помилкового `git reset --hard` або видалення гілки?

**44.** Чому повторне злиття гілки після реверсії її злиття не повертає змін і як це виправити?

**45.** Які дії в Git справді безповоротні і як від них захиститися?

### Рівень 8. Практика

**46.** Напишіть сценарій, що розбиває останній коміт, який змінив два файли (`api.js` і `docs.md`), на два окремі коміти — «Update API» і «Update docs» — зберігаючи вміст.

**47.** Відтворіть ситуацію «три коміти зроблено на `main` замість нової гілки `feature/report`» і виправте її: коміти мають опинитися в `feature/report`, а `main` — повернутися до стану до них.

**48.** Напишіть сценарій, що безпечно відкочує опублікований коміт «Break config» на спільній гілці: клонує «сервер», реверсує коміт, надсилає зміни і показує, що історія на сервері лише доповнилася.

**49.** Покажіть повний цикл «зіпсував — відновив»: зробіть 3 коміти в гілці `work`, виконайте `rebase`-подібне руйнування через `reset --hard` на перший коміт і видалення гілки, а потім відновіть гілку з reflog точно на останній коміт.

**50.** Напишіть функцію `nuke`, яка приводить репозиторій до стану свіжого клону (без змін, без невідстежуваних і ігнорованих файлів), але спершу друкує, що буде видалено, і зберігає незакомічені зміни відстежуваних файлів у stash. Перевірте її.

### Відповіді

1. Результат:

   ```text
   ▶ two
   ▶ one
   ```

2. Результат:

   ```text
   ▶ ?? c
   ▶ a
   ▶ b
   ```

3. Результат:

   ```text
   ▶ MM f
   ▶ v2
   ▶ v1
   ```

4. Результат:

   ```text
   ▶ D  a
   ▶  D a
   ▶ a
   ```

5. `▶ X 2 3 4 5 6 7 8 9`

6. Результат:

   ```text
   ▶ a
   ▶  M f
   ```

7. Результат:

   ```text
   ▶ c1
   ▶ M  f
   ▶ -1
   ▶ +3
   ```

8. Результат:

   ```text
   ▶ c1
   ▶ ?? f2
   ▶ ?? f3
   ```

9. Результат:

   ```text
   ▶ f1 f2 u
   ▶ 1
   ```

10. Результат:

   ```text
   ▶ one
   ▶ two
   ▶ one
   ```

11. Результат:

   ```text
   ▶ M  a
   ▶ A  b
   ▶ combined
   ▶ one
   ```

12. Результат:

   ```text
   ▶ keep ok
   ▶ 1
   ▶ local
   ▶ keep refused
   ▶ local
   ```

13. Результат:

   ```text
   ▶ fatal
   ▶ noop ok
   ▶ fatal: Cannot do hard reset with paths.
   ```

14. Результат:

   ```text
   ▶ two
   ▶ one
   ▶ main
   ```

15. Результат:

   ```text
   ▶ two
   ▶ MM f
   ▶ -2
   ▶ +1
   ```

16. Результат:

   ```text
   ▶ three
   ▶ three
   ```

17. Результат:

   ```text
   ▶ a c
   ▶ Revert "Add b"
   ▶ 4
   ```

18. Результат:

   ```text
   ▶ D  f2
   ▶ D  f3
   ▶ f f1
   ▶ Revert f1-f3
   ```

19. Результат:

   ```text
   ▶ exit=1
   ▶ UU f
   ▶ three
   ▶ 3
   ```

20. Результат:

   ```text
   ▶ Reapply "Add a"
   ▶ Revert "Add a"
   ▶ Add a
   ▶ a
   ```

21. Результат:

   ```text
   ▶ f m
   ▶ f t
   ```

22. Результат:

   ```text
   ▶ Already up to date.
   ▶ f
   ```

23. Результат:

   ```text
   ▶ M  f
   ▶ 1
   ▶ two
   ▶ Undo two two one
   ```

24. `▶ This reverts commit HASH.`

25. Результат:

   ```text
   ▶ Would remove notes.txt
   ▶ Would remove notes.txt
   ▶ Would remove src/
   ▶ Would remove build/
   ```

26. Результат:

   ```text
   ▶ fatal
   ▶ 0
   ```

27. `▶ .env draft.c`

28. Результат:

   ```text
   ▶ ?? new
   ▶ clean: 1
   ```

29. Результат:

   ```text
   ▶ commit (amend): two fixed
   ▶ commit: two
   ▶ commit (initial): one
   ```

30. Результат:

   ```text
   ▶ checkout: moving from main to b
   ▶ checkout: moving from b to main
   ▶ checkout: moving from main to b
   ▶ commit: two
   ▶ commit (initial): one
   ```

31. Результат:

   ```text
   ▶ two original
   ▶ one
   ```

32. Результат:

   ```text
   ▶ base
   ▶ detached work
   ```

33. Результат:

   ```text
   ▶ Deleted branch gone (was HASH).
   ▶ gone work
   ```

34. Результат:

   ```text
   ▶ one two one
   ▶ two
   ```

35. Результат:

   ```text
   ▶ dangling blob
   ▶ staged
   ```

36. Результат:

   ```text
   ▶ base
   ▶ fix on main by mistake base
   ```

37. Результат:

   ```text
   ▶ 1
   ▶ a a.test
   ```

38. Результат:

   ```text
   ▶ good
   ▶ Restore config other bad good
   ```

39. Результат:

   ```text
   ▶ 1
   ▶ ?? f
   ```

40. Результат:

   ```text
   ▶ M  f
   ▶ 1
   ▶ 2
   ```

41. `git reset` переміщує поточну гілку на інший коміт, тобто переписує історію: коміти після нової позиції перестають належати гілці (хоча ще існують у базі й reflog). Залежно від режиму він також змінює індекс і робоче дерево. Це доречно лише для локальних, ще не опублікованих комітів: прибрати невдалі спроби, об'єднати коміти (`--soft`), перенести роботу на іншу гілку. `git revert` нічого не переписує, а створює новий коміт, що скасовує зміни вказаного коміту; історія зберігає і помилку, і її виправлення. Тому для комітів, які вже є у спільній гілці або в чужих клонах, правильний інструмент — `revert`: колеги просто отримають ще один коміт. Reset опублікованої історії вимагає force push і змусить усіх синхронізуватися вручну, а випадково може знищити чужу роботу. Також revert можна застосувати до будь-якого старого коміту окремо, не чіпаючи пізніші, тоді як reset відкидає все після цільового коміту.

42. Усі режими переставляють поточну гілку на вказаний коміт; відрізняються тим, що відбувається з індексом і робочим деревом. `--soft` змінює лише гілку: індекс і файли залишаються як були, тож зміни з відкинутих комітів опиняються підготовленими до коміту — зручно, щоб об'єднати кілька комітів в один або переписати повідомлення. `--mixed`, режим за замовчуванням, додатково скидає індекс до цільового коміту, а файли не чіпає: зміни лишаються в робочому дереві як непідготовлені — зручно, щоб «розкомітити» і перекомпонувати роботу через `add -p`. `--hard` скидає і індекс, і робоче дерево: відстежувані файли точно відповідають цільовому коміту, а незакомічені зміни відстежуваних файлів знищуються безповоротно (невідстежувані файли залишаються). `--keep` поводиться як `--hard` для файлів, що відрізняються між поточним і цільовим комітом, але відмовляється працювати, якщо в цих файлах є локальні зміни, а незмінені файли з локальними змінами просто зберігає — це безпечна заміна `--hard`.

43. Закомічена робота майже ніколи не зникає одразу, бо `reset` і видалення гілки лише прибирають посилання, а коміти залишаються в базі. Першим кроком дивляться `git reflog` (або `git reflog show <гілка>`, якщо гілку не видалено) — там видно кожне переміщення HEAD з хешем і описом: «reset: moving to HEAD~2», «commit: …», «checkout: moving from …». Знайшовши потрібний стан, роблять `git reset --hard HEAD@{n}` (якщо треба повернути поточну гілку), `git branch rescue <hash>` (щоб створити гілку на загубленому коміті) або одразу після reset — `git reset --hard ORIG_HEAD`. Для видаленої гілки хеш також друкує сама команда `git branch -D` («was abc1234»). Якщо reflog уже не містить запису (наприклад, після `reflog expire` чи в іншому клоні), `git fsck --lost-found` або `--unreachable` покаже недосяжні коміти, доки їх не прибрав `gc` (за замовчуванням не раніше ніж через два тижні). Незакомічені зміни робочого дерева, знищені `reset --hard` чи `restore`, відновити не можна — лише файли, що колись були додані в індекс, можна знайти серед «dangling blob» через `fsck`.

44. `git revert -m 1 <merge>` створює коміт, що скасовує вміст, принесений злиттям, але не скасовує сам факт злиття в графі: коміти гілки залишаються предками main. Коли пізніше гілку зливають знову, Git обчислює спільного предка, а ним тепер є верхній коміт гілки на момент першого злиття; отже, зливаються лише нові коміти, зроблені після нього, а старі зміни вважаються вже присутніми — і при цьому їх скасування з revert-коміту залишається в силі. Результат: у main є лише нові зміни гілки без старих, часто з конфліктами чи зламаним кодом. Виправлення — спершу реверсувати сам revert-коміт («revert the revert»), що поверне старі зміни, а потім злити гілку, щоб отримати нові. Альтернатива — перебудувати гілку новими комітами (rebase з `--no-ff` чи нові хеші через `cherry-pick`), щоб Git бачив їх як ще не злиті. Тому реверсію злиттів варто застосовувати свідомо і документувати в повідомленні.

45. Безповоротно втрачаються дані, яких ніколи не було в базі об'єктів: незакомічені зміни в робочому дереві. Їх знищують `git restore file`, `git checkout -- file`, `git reset --hard`, `git switch --discard-changes`, `git stash drop` чи `clear` (сховок можна ще знайти через `fsck`, поки не пройшов gc), а невідстежувані й ігноровані файли — `git clean -f`, `-x`. Також остаточно зникають об'єкти після `git reflog expire --expire=now` і `git gc --prune=now`, а на сервері — коміти, перезаписані force push, якщо ніхто більше їх не має. Захист: перед ризикованою операцією комітити або робити `git stash -u`, використовувати `reset --keep` замість `--hard`, завжди запускати `git clean -n` перед `-f`, не вимикати `clean.requireForce`, налаштувати захищені гілки на сервері і використовувати `push --force-with-lease` замість `--force`. Закомічена ж робота практично завжди відновлювана через reflog.

46. Один з розв'язків:

   ```bash
   git init -q r && cd r
   echo v1 > api.js && echo v1 > docs.md && git add . && git commit -q -m base
   echo v2 > api.js && echo v2 > docs.md && git commit -q -am "Update API and docs"
   git reset -q HEAD~1
   git add api.js && git commit -q -m "Update API"
   git add docs.md && git commit -q -m "Update docs"
   git log --format=%s
   for c in HEAD~1 HEAD; do git show --name-only --format='%s:' $c | tr '\n' ' '; echo; done
   git status --short
   ```

   Перевірка:

   ```text
   ▶ Update docs
   ▶ Update API
   ▶ base
   ▶ Update API:  api.js
   ▶ Update docs:  docs.md
   ```

47. Один з розв'язків:

   ```bash
   git init -q r && cd r
   echo base > f && git add f && git commit -q -m base
   for i in 1 2 3; do echo "report $i" >> f; git commit -q -am "report step $i"; done
   git branch feature/report
   git reset -q --keep HEAD~3
   echo "main:"; git log --format='  %s' main
   echo "feature/report:"; git log --format='  %s' feature/report
   ```

   Перевірка:

   ```text
   ▶ main:
   ▶   base
   ▶ feature/report:
   ▶   report step 3
   ▶   report step 2
   ▶   report step 1
   ▶   base
   ```

48. Один з розв'язків:

   ```bash
   git init -q --bare server.git
   git clone -q server.git dev 2>/dev/null && cd dev
   echo ok > config && git add . && git commit -q -m "Good config"
   echo broken > config && git commit -q -am "Break config"
   echo feature > f && git add f && git commit -q -m "Unrelated feature"
   git push -q origin main
   before=$(git -C ../server.git rev-list --count main)
   git revert --no-edit ':/Break config' > /dev/null
   git push -q origin main
   after=$(git -C ../server.git rev-list --count main)
   echo "commits on server: $before -> $after"
   git -C ../server.git log --format=%s main
   cat config
   ```

   Перевірка:

   ```text
   ▶ commits on server: 3 -> 4
   ▶ Revert "Break config"
   ▶ Unrelated feature
   ▶ Break config
   ▶ Good config
   ▶ ok
   ```

49. Один з розв'язків:

   ```bash
   git init -q r && cd r
   echo base > f && git add f && git commit -q -m base
   git switch -q -c work
   for i in 1 2 3; do echo "$i" >> f; git commit -q -am "work $i"; done
   tip=$(git rev-parse HEAD)
   git reset -q --hard HEAD~3
   git switch -q main
   git branch -D work > /dev/null
   found=$(git reflog --format='%H %gs' | grep -m1 'commit: work 3' | cut -d' ' -f1)
   git branch work "$found"
   [ "$found" = "$tip" ] && echo "restored exact tip"
   git log --format=%s work | tr '\n' ' '; echo
   ```

   Перевірка:

   ```text
   ▶ restored exact tip
   ▶ work 3 work 2 work 1 base
   ```

50. Один з розв'язків:

   ```bash
   nuke() {
     echo "will remove:"
     git clean -ndx | sed 's/^/  /'
     if ! git diff --quiet HEAD; then git stash push -q -m "nuke backup"; echo "stashed changes"; fi
     git reset -q --hard
     git clean -fdxq
   }
   git init -q r && cd r
   echo "dist/" > .gitignore && echo v1 > app.js && git add . && git commit -q -m base
   echo v2 > app.js
   mkdir dist && touch dist/bundle.js scratch.txt
   nuke
   git status --short --ignored
   git stash list --format=%gs
   cat app.js
   ```

   Перевірка:

   ```text
   ▶ will remove:
   ▶   Would remove dist/
   ▶   Would remove scratch.txt
   ▶ stashed changes
   ▶ On main: nuke backup
   ▶ v1
   ```
