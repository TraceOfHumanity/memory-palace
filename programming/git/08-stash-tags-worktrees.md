# Stash, теги і worktree: відкласти роботу, позначити релізи, працювати паралельно

Три інструменти для повсякденних ситуацій. **Stash** відкладає незакомічені зміни, щоб перемкнутися на щось термінове і потім повернутися. **Теги** позначають конкретні коміти — релізи, версії, точки відліку — і бувають легковагові, анотовані й підписані. **Worktree** дає кілька робочих каталогів для одного репозиторію, щоб працювати з різними гілками одночасно без перемикань і без stash. Ця нотатка розбирає всі форми цих команд, їхню внутрішню будову і типові пастки.

Пов'язані нотатки: [02-snapshots-and-workflow.md](02-snapshots-and-workflow.md), [03-object-model.md](03-object-model.md), [06.1-branches.md](06.1-branches.md), [07-remotes.md](07-remotes.md), [10-workflows-and-commits.md](10-workflows-and-commits.md).

Кожен сценарій виконується в порожньому каталозі `/work`; час комітів фіксований.

## 1. Stash

`git stash` зберігає зміни індексу і відстежуваних файлів робочого дерева як спеціальний коміт у `refs/stash` і повертає робоче дерево до HEAD.

```bash
git init -q r && cd r
echo v1 > app && git add app && git commit -q -m base
echo v2 > app
echo new > notes
git stash
git status --short
git stash list
git stash pop -q
git status --short
cat app
```

```text
▶ Saved working directory and index state WIP on main: 549582b base
▶ ?? notes
▶ stash@{0}: WIP on main: 549582b base
▶  M app
▶ ?? notes
▶ v2
```

Невідстежуваний `notes` не потрапив у stash і лишився на місці.

| Команда | Дія |
|---|---|
| `git stash` / `git stash push` | сховати зміни відстежуваних файлів (індекс і робоче дерево) |
| `git stash push -m "msg"` | з описом |
| `-u`, `--include-untracked` | разом з невідстежуваними |
| `-a`, `--all` | разом з ігнорованими |
| `-k`, `--keep-index` | сховати, але залишити підготовлене в індексі |
| `-S`, `--staged` | сховати лише підготовлене |
| `-p` | вибрати фрагменти |
| `git stash push -- path…` | лише вказані файли |
| `git stash list` | список: `stash@{0}` — найновіший |
| `git stash show [-p] [stash@{n}]` | що в сховку |
| `git stash pop [stash@{n}]` | застосувати й видалити (якщо без конфлікту) |
| `git stash apply [stash@{n}]` | застосувати, не видаляючи |
| `git stash apply --index` | відновити й розподіл на індекс/робоче дерево |
| `git stash drop [stash@{n}]`, `clear` | видалити один / усі |
| `git stash branch name [stash@{n}]` | створити гілку від коміту, де робили stash, і застосувати |

### Індекс при застосуванні

За замовчуванням `apply`/`pop` повертають усі зміни як непідготовлені (крім нових файлів). `--index` відновлює й поділ на підготовлене/непідготовлене.

```bash
git init -q r && cd r
echo 1 > a && echo 1 > b && git add . && git commit -q -m base
echo 2 > a && git add a
echo 2 > b
git stash -q
git stash apply -q
git status --short
git reset -q --hard
git stash apply -q --index
git status --short
```

```text
▶  M a
▶  M b
▶ M  a
▶  M b
```

### Конфлікти і `pop`

Якщо застосування дає конфлікт, `pop` **не видаляє** сховок — його треба видалити вручну після розв'язання.

```bash
git init -q r && cd r
echo base > f && git add f && git commit -q -m base
echo stashed > f && git stash -q
echo committed > f && git commit -q -am "change f"
git stash pop 2>&1 | grep -E 'CONFLICT|kept'
git stash list | wc -l | tr -d ' '
git checkout --theirs f 2>/dev/null && git restore --staged f 2>/dev/null; git add f
git stash drop -q
git stash list | wc -l | tr -d ' '
```

```text
▶ CONFLICT (content): Merge conflict in f
▶ The stash entry is kept in case you need it again.
▶ 1
▶ 0
```

### Будова stash

Сховок — коміт злиття: перший батько — HEAD на момент stash, другий — коміт зі станом індексу, третій (з `-u`) — коміт з невідстежуваними файлами. Тому його можна переглядати звичайними командами.

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m base
echo staged > f && git add f
echo worktree > f
touch untracked
git stash push -q -u -m "experiment"
git cat-file -p stash | grep -c '^parent'
git log -1 --format=%s stash
git show stash:f
git show 'stash^2:f'
git show 'stash^3' --name-only --format=
```

```text
▶ 3
▶ On main: experiment
▶ worktree
▶ staged
▶ untracked
```

Видалений сховок (`drop`, `clear`) — недосяжний коміт; його хеш друкує `drop`, а знайти можна через `git fsck --unreachable | grep commit` і повернути `git stash apply <hash>`.

### Коли не варто

Stash — стек без назв гілок, про нього легко забути. Для чогось довшого за кілька хвилин краще WIP-коміт у гілці (`git commit -m "WIP"` і потім `reset --soft HEAD~1` чи amend) або окремий worktree.

## 2. Теги

| Тип | Створення | Що зберігає |
|---|---|---|
| легковаговий | `git tag name [rev]` | лише посилання на коміт |
| анотований | `git tag -a name -m msg [rev]` | об'єкт tag: автор, дата, повідомлення |
| підписаний | `git tag -s name -m msg` | анотований + криптопідпис (GPG/SSH) |

```bash
git init -q r && cd r
for v in 1 2 3; do echo "$v" > version; git add .; git commit -q -m "Version $v"; done
git tag v1.0 HEAD~2
git tag -a v2.0 -m "Release 2.0" HEAD~1
git tag -a v3.0 -m "Release 3.0"
git tag
git tag -n1
git cat-file -t v1.0
git cat-file -t v2.0
git show v2.0 --format=%s -s | tail -1
```

```text
▶ v1.0
▶ v2.0
▶ v3.0
▶ v1.0            Version 1
▶ v2.0            Release 2.0
▶ v3.0            Release 3.0
▶ commit
▶ tag
▶ Version 2
```

### Перелік, пошук, сортування

| Команда | Дія |
|---|---|
| `git tag -l 'v1.*'` | за шаблоном |
| `git tag --sort=-v:refname` | за версіями (новіші першими) |
| `git tag --contains rev` | теги, що містять коміт (у яких релізах є виправлення) |
| `git tag --points-at rev` | теги на конкретному коміті |
| `git tag --merged`, `--no-merged` | досяжні / недосяжні з HEAD |
| `git describe` | найближчий тег ([04-history-and-diff.md](04-history-and-diff.md)) |
| `git tag -d name` | видалити локально |
| `git tag -f name rev` | перемістити (небажано для опублікованих) |

```bash
git init -q r && cd r
git commit -q --allow-empty -m base
for v in 1.2.0 1.10.0 1.9.1 2.0.0-rc1 2.0.0; do git tag "v$v"; git commit -q --allow-empty -m "after $v"; done
git tag | tr '\n' ' '; echo
git tag --sort=v:refname | tr '\n' ' '; echo
git -c versionsort.suffix=-rc tag --sort=v:refname | tr '\n' ' '; echo
git tag -l 'v1.*' --sort=-v:refname | head -1
```

```text
▶ v1.10.0 v1.2.0 v1.9.1 v2.0.0 v2.0.0-rc1
▶ v1.2.0 v1.9.1 v1.10.0 v2.0.0 v2.0.0-rc1
▶ v1.2.0 v1.9.1 v1.10.0 v2.0.0-rc1 v2.0.0
▶ v1.10.0
```

Сортування за замовчуванням — лексикографічне (`v1.10.0` перед `v1.2.0`). `--sort=v:refname` розуміє версії, а `versionsort.suffix=-rc` ставить передрелізи перед релізом.

### Теги і remote

Теги надсилаються явно: `git push origin v1.0`, `git push --tags`, `git push --follow-tags` (лише анотовані, досяжні з комітів, що надсилаються). `git fetch` за замовчуванням отримує теги, що вказують на отримані коміти. Детально — [07-remotes.md](07-remotes.md).

Опублікований тег не слід переносити: у тих, хто його вже отримав, `git fetch` за замовчуванням **не оновить** існуючий тег. Помилковий реліз виправляють новим тегом (`v1.0.1`).

### Підписи

```bash
git init -q r && cd r
mkdir -p ~/.ssh && ssh-keygen -q -t ed25519 -N "" -C "" -f ~/.ssh/signing
git config gpg.format ssh
git config user.signingkey ~/.ssh/signing.pub
printf 'alex@example.com %s\n' "$(cat ~/.ssh/signing.pub)" > ~/.ssh/allowed_signers
git config gpg.ssh.allowedSignersFile ~/.ssh/allowed_signers
git commit -q --allow-empty -S -m "Signed commit"
git tag -s v1.0 -m "Signed release"
git verify-commit HEAD 2>&1 | head -1 | cut -d' ' -f1-4
git tag -v v1.0 2>&1 | grep -o 'Good "git" signature for alex@example.com'
git log -1 --format='%G?'
```

```text
▶ Good "git" signature for
▶ Good "git" signature for alex@example.com
▶ G
```

Підписи підтверджують, що коміт чи тег створив власник ключа. Сучасні Git і хостинги підтримують SSH-ключі для підпису (`gpg.format=ssh`) — простіше, ніж GPG. `commit.gpgSign=true` і `tag.gpgSign=true` вмикають підпис за замовчуванням; `%G?` у форматі показує статус: `G` — дійсний, `N` — без підпису, `B` — недійсний.

## 3. Worktree

Репозиторій може мати кілька **робочих дерев**: кожне — окремий каталог зі своєю гілкою, індексом і HEAD, але спільною базою об'єктів і посиланнями. Не потрібно ні stash, ні повторного клонування.

```bash
git init -q app && cd app
echo v1 > f && git add f && git commit -q -m base
echo wip > f
git worktree add -q ../app-hotfix -b hotfix
cd ../app-hotfix
cat f
echo fixed > f && git commit -q -am "Hotfix"
cd ../app
cat f
git log --format=%s hotfix | head -1
git worktree list | awk '{print $1, $3}'
cat ../app-hotfix/.git
```

```text
▶ v1
▶ wip
▶ Hotfix
▶ /work/app [main]
▶ /work/app-hotfix [hotfix]
▶ gitdir: /work/app/.git/worktrees/app-hotfix
```

| Команда | Дія |
|---|---|
| `git worktree add path branch` | дерево для існуючої гілки |
| `git worktree add path -b new [start]` | з новою гілкою |
| `git worktree add --detach path rev` | без гілки (переглянути тег, зібрати реліз) |
| `git worktree list [--porcelain]` | список |
| `git worktree remove path` | видалити (відмовить, якщо є незакомічені зміни; `--force`) |
| `git worktree prune` | прибрати записи про вручну видалені каталоги |
| `git worktree lock`, `unlock` | захистити від `prune` (знімні диски) |
| `git worktree move` | перемістити |

Одна гілка не може бути перемкнена у двох деревах одночасно (Git відмовить; в `git branch` вона позначена `+`). У кожному дереві файл `.git` — не каталог, а посилання на `.git/worktrees/<ім'я>` основного репозиторію.

```bash
git init -q app && cd app
git commit -q --allow-empty -m base
git worktree add -q ../second -b feature
git worktree add ../third feature 2>&1 | grep -o "already used by worktree"
git branch
rm -rf ../second
git worktree list | wc -l | tr -d ' '
git worktree prune
git worktree list | wc -l | tr -d ' '
```

```text
▶ already used by worktree
▶ + feature
▶ * main
▶ 2
▶ 1
```

Типові застосування: термінове виправлення без переривання поточної роботи; рев'ю PR у сусідньому каталозі; довга збірка чи тести на одній гілці, поки розробка йде в іншій; порівняння поведінки двох версій.

## Кілька способів зрозуміти

**1. Stash як кишеня.** Ви кладете незавершену роботу в кишеню, звільняєте руки для термінової справи і потім дістаєте її назад. Кишеня — стек: останнє покладене дістається першим.

**2. Теги як вічні закладки.** На відміну від гілок, тег не рухається з новими комітами. Анотований тег — закладка з підписом, датою і поясненням; підписаний — ще й з печаткою.

**3. Worktree як кілька столів.** Один репозиторій — один архів, але кілька робочих столів, на кожному розкладено свою гілку. Перейти до іншої задачі = перейти до іншого столу, нічого не прибираючи.

**4. Усе — коміти й посилання.** Stash — коміт злиття в `refs/stash`, тег — посилання (і, можливо, об'єкт tag), worktree — окремі HEAD та індекс над спільною базою. Знаючи модель ([03-object-model.md](03-object-model.md)), легко відновити «втрачений» сховок чи зрозуміти, чому гілку не можна перемкнути двічі.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| `stash` без `-u` з новими файлами | нові файли лишаються і заважають | `git stash -u` |
| забутий stash | зміни «загубилися» в стеку | WIP-коміт або гілка; `git stash list` |
| `pop` з конфліктом | сховок не видалено, легко застосувати двічі | після розв'язання `git stash drop` |
| `git stash clear` помилково | сховки недосяжні | `git fsck --unreachable`, `stash apply <hash>` |
| легковаговий тег для релізу | немає автора, дати, повідомлення | `git tag -a` або `-s` |
| перенесення опублікованого тегу | у колег старий тег | новий тег з новою версією |
| теги не з'явилися на сервері | `push` не надсилає теги | `--follow-tags` |
| `rm -rf` каталогу worktree | залишки в `.git/worktrees` | `git worktree remove`, `prune` |
| спроба перемкнути гілку, зайняту іншим деревом | відмова | інша гілка або `--detach` |

## Шпаргалка

```bash
git stash [-u|-a] [-k|-S] [-m msg] [-p] [-- path]; list; show -p; pop|apply [--index] [stash@{n}]; drop; clear; branch name
stash^1 = HEAD, stash^2 = індекс, stash^3 = невідстежувані
git tag v1 [rev]; git tag -a v1 -m msg; git tag -s v1 -m msg; git tag -v v1
git tag -l 'v1.*' --sort=-v:refname; --contains rev; --points-at rev; git tag -d v1
git push origin v1 | --tags | --follow-tags; git push origin --delete v1
git worktree add ../dir [-b new] [branch]; list; remove; prune; lock
```

## Задачі для закріплення

У задачах кожен сценарій виконується в порожньому каталозі `/work`; час комітів фіксований.

### Рівень 1. Stash: основи

**1.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m base
echo 2 > f
git stash -q
cat f
git stash list | wc -l | tr -d ' '
git stash pop -q
cat f
git stash list | wc -l | tr -d ' '
```

**2.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m base
touch new.txt
git stash 2>&1 | head -1
git stash -u -q
ls | tr '\n' ' '; echo
git stash pop -q
ls | tr '\n' ' '; echo
```

**3.** Що виведе сценарій?

```bash
git init -q r && cd r
echo "*.log" > .gitignore && git add . && git commit -q -m base
touch debug.log draft.txt
git stash -u -q
ls | tr '\n' ' '; echo
git stash pop -q
git stash -a -q
ls -A | grep -v '^.git$' | tr '\n' ' '; echo
```

**4.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m "Base commit"
echo 2 > f && git stash -q
echo 3 > f && git stash push -q -m "try three"
git stash list
git stash show -p stash@{1} | grep '^[-+][0-9]'
```

**5.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m base
echo a > f && git stash -q
echo b > f && git stash -q
git stash apply -q stash@{1}
cat f
git stash list | wc -l | tr -d ' '
git reset -q --hard
git stash pop -q
cat f
git stash list | wc -l | tr -d ' '
```

**6.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m base
git stash 2>&1
git stash pop 2>&1 | head -1
```

### Рівень 2. Stash: індекс і частини

**7.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > a && echo 1 > b && git add . && git commit -q -m base
echo 2 > a && git add a && echo 2 > b
git stash -q --keep-index
git status --short
git stash pop -q 2>&1 | head -1
git status --short
```

**8.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > a && echo 1 > b && git add . && git commit -q -m base
echo 2 > a && git add a && echo 2 > b
git stash -q --staged
git status --short
git stash show --name-only
```

**9.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > a && echo 1 > b && echo 1 > c && git add . && git commit -q -m base
echo 2 > a && echo 2 > b && echo 2 > c
git stash push -q -- a c
git status --short
git stash show --name-only | tr '\n' ' '; echo
```

**10.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > a && echo 1 > b && git add . && git commit -q -m base
echo 2 > a && git add a && echo 2 > b
git stash -q
git stash pop -q
git status --short
git stash -q
git stash pop -q --index
git status --short
```

**11.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m base
echo new > added && git add added
git stash -q
ls | tr '\n' ' '; echo
git stash pop -q
git status --short
```

**12.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m base
echo 2 > f && git stash -q
git switch -q -c other
git stash pop -q
git branch --show-current
cat f
git status --short
```

**13.** Що виведе сценарій?

```bash
git init -q r && cd r
printf '%s\n' 1 2 3 4 5 6 7 8 9 > f && git add f && git commit -q -m base
printf '%s\n' A 2 3 4 5 6 7 8 Z > f
printf 'y\nn\n' | git stash push -p -q > /dev/null
cat f | tr '\n' ' '; echo
git stash show -p | grep '^[-+][0-9A-Z]'
```

### Рівень 3. Stash: конфлікти й відновлення

**14.** Що виведе сценарій?

```bash
git init -q r && cd r
echo base > f && git add f && git commit -q -m base
echo mine > f && git stash -q
echo theirs > f && git commit -q -am other
git stash pop > /dev/null 2>&1 || echo "conflict"
git stash list | wc -l | tr -d ' '
git status --short
```

**15.** Що виведе сценарій?

```bash
git init -q r && cd r
echo base > f && git add f && git commit -q -m base
echo dirty > f && git stash -q
echo other > f
git stash pop 2>&1 | grep -o 'would be overwritten'
git stash list | wc -l | tr -d ' '
cat f
```

**16.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m base
echo precious > f && git stash -q
hash=$(git rev-parse stash)
git stash drop | sed 's/([0-9a-f]*)/(HASH)/'
git stash list | wc -l | tr -d ' '
git stash apply -q "$hash"
cat f
```

**17.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m base
echo lost > f && git stash -q
git stash clear
found=$(git fsck --unreachable 2>/dev/null | awk '$2 == "commit" {print $3}' | while read c; do git log -1 --format='%H %s' "$c"; done | grep 'WIP on main' | cut -d' ' -f1)
git stash apply -q "$found"
cat f
```

**18.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m base
echo experiment > f && git stash -q
echo 2 > f && git commit -q -am moved
git stash branch -q try-again 2>/dev/null
git branch --show-current
cat f
git log --format=%s -1
git stash list | wc -l | tr -d ' '
```

**19.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m base
echo staged > f && git add f && echo work > f
git stash -q
git cat-file -p stash | grep -c '^parent'
git log -1 --format=%s 'stash^1'
git show 'stash^2:f'
git show 'stash:f'
```

### Рівень 4. Теги

**20.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m one
git tag light
git tag -a heavy -m "Heavy tag"
git for-each-ref refs/tags --format='%(refname:short) %(objecttype) %(contents:subject)'
```

**21.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m one
git commit -q --allow-empty -m two
git tag v1 HEAD~1
git tag v1 2>&1 | head -1
git tag -f v1 > /dev/null
git log -1 --format=%s v1
git tag -d v1 | sed 's/[0-9a-f]\{7\}/HASH/'
```

**22.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m base
for v in 0.9.0 0.10.0 0.11.0 1.0.0; do git tag "v$v"; done
git tag | tr '\n' ' '; echo
git tag --sort=-v:refname | head -2 | tr '\n' ' '; echo
git tag -l 'v0.1*' | tr '\n' ' '; echo
```

**23.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m base && git tag v1.0
git commit -q --allow-empty -m "Fix bug" && fix=$(git rev-parse HEAD)
git tag v1.1
git commit -q --allow-empty -m more && git tag v1.2
git tag --contains "$fix" | tr '\n' ' '; echo
git tag --no-contains "$fix" | tr '\n' ' '; echo
git tag --points-at HEAD~1
```

**24.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m base
git tag -a v1 -m "First line" -m "Details here"
git tag -n1 | sed 's/  */ /g'
git tag -n9 | sed 's/  */ /g'
git tag -l --format='%(refname:short): %(taggername) %(taggerdate:short)'
```

**25.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m base
git tag -a v1 -m v1
git commit -q --allow-empty -m next
git tag v1-light
git describe
git describe --tags
git describe --abbrev=0 --tags
```

**26.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m main1
git switch -q -c side && git commit -q --allow-empty -m side1 && git tag on-side
git switch -q main && git tag on-main
git tag --merged | tr '\n' ' '; echo
git tag --no-merged | tr '\n' ' '; echo
```

**27.** Що виведе сценарій?

```bash
git init -q --bare server.git
git clone -q server.git a 2>/dev/null && cd a
git commit -q --allow-empty -m base && git tag -a v1 -m v1 && git push -q --follow-tags origin main
cd .. && git clone -q server.git b && cd a
git tag -f -a v1 -m "moved" > /dev/null && git commit -q --allow-empty -m x && git tag -f -a v1 -m moved > /dev/null
git push -q --force origin v1
cd ../b
git fetch -q --tags 2>&1 | grep -o 'would clobber existing tag'
git fetch -q --tags --force
git tag -n1 | sed 's/  */ /g'
```

**28.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m one
git tag -a v1 -m v1
git rev-parse v1 | cut -c1-7
git rev-parse 'v1^{}' | cut -c1-7
git rev-parse HEAD | cut -c1-7
git tag -a v1-of-v1 -m nested v1 2>&1 | head -1 | cut -d: -f1
git cat-file -p v1-of-v1 | sed -n '2p'
```

**29.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m base
git tag 'release candidate' 2>&1 | head -1 | cut -d: -f1
git tag -a v1 -m v1
git tag -a v1 -m again 2>&1 | head -1
git show-ref --tags | wc -l | tr -d ' '
```

### Рівень 5. Підписи

**30.** Що виведе сценарій?

```bash
git init -q r && cd r
ssh-keygen -q -t ed25519 -N "" -C "" -f ../key
git config gpg.format ssh
git config user.signingkey "$PWD/../key.pub"
git commit -q --allow-empty -m unsigned
git commit -q --allow-empty -S -m signed
git log --format='%s %G?'
```

**31.** Що виведе сценарій?

```bash
git init -q r && cd r
ssh-keygen -q -t ed25519 -N "" -C "" -f ../key
git config gpg.format ssh
git config user.signingkey "$PWD/../key.pub"
git config tag.gpgSign true
git commit -q --allow-empty -m base
git tag -m "auto-signed" v1
git cat-file -p v1 | grep -c 'BEGIN SSH SIGNATURE'
git tag -v v1 2>&1 | grep -o 'allowedSignersFile needs to be configured' | head -1
```

**32.** Що виведе сценарій?

```bash
git init -q r && cd r
ssh-keygen -q -t ed25519 -N "" -C "" -f ../key
ssh-keygen -q -t ed25519 -N "" -C "" -f ../other
git config gpg.format ssh
git config user.signingkey "$PWD/../key.pub"
printf 'alex@example.com %s\n' "$(cat ../other.pub)" > ../allowed
git config gpg.ssh.allowedSignersFile "$PWD/../allowed"
git commit -q --allow-empty -S -m signed
git log -1 --format=%G?
printf 'alex@example.com %s\n' "$(cat ../key.pub)" > ../allowed
git log -1 --format=%G?
```

### Рівень 6. Worktree

**33.** Що виведе сценарій?

```bash
git init -q app && cd app
git commit -q --allow-empty -m base
git worktree add -q ../app-feature -b feature
git -C ../app-feature branch --show-current
git branch | sed 's/ *$//'
git worktree list | wc -l | tr -d ' '
```

**34.** Що виведе сценарій?

```bash
git init -q app && cd app
echo 1 > f && git add f && git commit -q -m base
git worktree add -q ../w2 -b w2
cd ../w2 && echo 2 > f && git commit -q -am "from w2" && cd ../app
git log --format=%s w2 | head -1
cat f
git merge -q w2 && cat f
```

**35.** Що виведе сценарій?

```bash
git init -q app && cd app
git commit -q --allow-empty -m base
git tag v1
git worktree add -q --detach ../release v1
git -C ../release branch --show-current | wc -c | tr -d ' '
git -C ../release describe --tags
```

**36.** Що виведе сценарій?

```bash
git init -q app && cd app
git commit -q --allow-empty -m base
git worktree add -q ../tmp -b tmp
echo dirty > ../tmp/file
git worktree remove ../tmp 2>&1 | grep -o 'contains modified or untracked files'
git worktree remove --force ../tmp
ls .. | tr '\n' ' '; echo
git branch | tr -d ' *' | tr '\n' ' '; echo
```

**37.** Що виведе сценарій?

```bash
git init -q app && cd app
git commit -q --allow-empty -m base
git worktree add -q ../usb -b usb
git worktree lock ../usb --reason "on removable disk"
rm -rf ../usb
git worktree prune
git worktree list | grep -c usb
git worktree list --porcelain | grep -E '^(locked|prunable)' | head -1
```

**38.** Що виведе сценарій?

```bash
git init -q app && cd app
git commit -q --allow-empty -m base
git worktree add -q ../other -b other
git -C ../other rev-parse --git-dir
git -C ../other rev-parse --git-common-dir
git stash list | wc -l | tr -d ' '
echo x > ../other/x && git -C ../other stash -q -u
git stash list | wc -l | tr -d ' '
```

**39.** Що виведе сценарій?

```bash
git init -q app && cd app
git commit -q --allow-empty -m base
git worktree add -q ../wt -b wt
git switch wt 2>&1 | grep -o 'is already used by worktree'
git branch -d wt 2>&1 | grep -o 'used by worktree'
git worktree remove ../wt
git branch -d -q wt && echo "deleted"
```

**40.** Що виведе сценарій?

```bash
git init -q app && cd app
git commit -q --allow-empty -m base
git worktree add -q ../a -b a
git worktree move ../a ../renamed
git worktree list | awk '{print $1, $3}'
```

### Рівень 7. Питання

**41.** Що зберігає `git stash` і чому невідстежувані файли за замовчуванням не ховаються?

**42.** Чим `stash pop` відрізняється від `stash apply` і що робити при конфлікті?

**43.** Коли використовувати анотовані, легковагові й підписані теги?

**44.** Навіщо потрібні worktree, якщо можна перемикати гілки або клонувати репозиторій ще раз?

**45.** Як знайти, у яких релізах є певне виправлення, і що робити, якщо тег поставили не на той коміт?

### Рівень 8. Практика

**46.** Змоделюйте «терміновий хотфікс посеред роботи» двома способами: через stash і через worktree. В обох випадках незавершена робота в `main` (змінений файл і новий файл) має залишитися недоторканою, а виправлення — потрапити в гілку `hotfix`.

**47.** Напишіть функцію `next_version`, що знаходить найбільший тег виду `vX.Y.Z` і виводить наступну patch-версію; перевірте на наборі тегів, де лексикографічний і версійний порядок відрізняються.

**48.** Створіть релізний процес: анотований тег `v1.0.0` на поточному коміті, надсилання на «сервер» разом з комітами одним `push --follow-tags`, і перевірка через `ls-remote`, що на сервері тег вказує на той самий коміт, що й `main`.

**49.** Покажіть, що сховок можна відновити навіть після `git stash clear`: створіть три сховки з різними повідомленнями, очистіть стек і відновіть той, що має повідомлення «important».

**50.** Напишіть сценарій, що створює worktree для кожної з трьох релізних гілок, у кожному виводить версію з файлу `VERSION`, а потім акуратно прибирає всі додаткові дерева.

### Відповіді

1. Результат:

   ```text
   ▶ 1
   ▶ 1
   ▶ 2
   ▶ 0
   ```

2. Результат:

   ```text
   ▶ No local changes to save
   ▶ f
   ▶ Already up to date.
   ▶ f new.txt
   ```

3. Результат:

   ```text
   ▶ debug.log
   ▶ Already up to date.
   ▶ .gitignore
   ```

4. Результат:

   ```text
   ▶ stash@{0}: On main: try three
   ▶ stash@{1}: WIP on main: 9d275b5 Base commit
   ▶ -1
   ▶ +2
   ```

5. Результат:

   ```text
   ▶ a
   ▶ 2
   ▶ b
   ▶ 1
   ```

6. Результат:

   ```text
   ▶ No local changes to save
   ▶ No stash entries found.
   ```

7. Результат:

   ```text
   ▶ M  a
   ▶ M  a
   ▶  M b
   ```

8. Результат:

   ```text
   ▶  M b
   ▶ a
   ```

9. Результат:

   ```text
   ▶  M b
   ▶ a c
   ```

10. Результат:

   ```text
   ▶  M a
   ▶  M b
   ▶  M a
   ▶  M b
   ```

11. Результат:

   ```text
   ▶ f
   ▶ A  added
   ```

12. Результат:

   ```text
   ▶ other
   ▶ 2
   ▶  M f
   ```

13. Результат:

   ```text
   ▶ 1 2 3 4 5 6 7 8 Z
   ▶ -1
   ▶ +A
   ```

14. Результат:

   ```text
   ▶ conflict
   ▶ 1
   ▶ UU f
   ```

15. Результат:

   ```text
   ▶ would be overwritten
   ▶ 1
   ▶ other
   ```

16. Результат:

   ```text
   ▶ Dropped refs/stash@{0} (HASH)
   ▶ 0
   ▶ precious
   ```

17. `▶ lost`

18. Результат:

   ```text
   ▶ main
   ▶ 2
   ▶ moved
   ▶ 1
   ```

19. Результат:

   ```text
   ▶ 2
   ▶ base
   ▶ staged
   ▶ work
   ```

20. Результат:

   ```text
   ▶ heavy tag Heavy tag
   ▶ light commit one
   ```

21. Результат:

   ```text
   ▶ fatal: tag 'v1' already exists
   ▶ two
   ▶ Deleted tag 'v1' (was HASH)
   ```

22. Результат:

   ```text
   ▶ v0.10.0 v0.11.0 v0.9.0 v1.0.0
   ▶ v1.0.0 v0.11.0
   ▶ v0.10.0 v0.11.0
   ```

23. Результат:

   ```text
   ▶ v1.1 v1.2
   ▶ v1.0
   ▶ v1.1
   ```

24. Результат:

   ```text
   ▶ v1 First line
   ▶ v1 First line
   ▶
   ▶  Details here
   ▶ v1: Alex Dev 2026-01-15
   ```

25. Результат:

   ```text
   ▶ v1-1-gb436f5b
   ▶ v1-light
   ▶ v1-light
   ```

26. Результат:

   ```text
   ▶ on-main
   ▶ on-side
   ```

27. `▶ v1 moved`

28. Результат:

   ```text
   ▶ 9ce565f
   ▶ ce54d0f
   ▶ ce54d0f
   ▶ hint
   ▶ type tag
   ```

29. Результат:

   ```text
   ▶ fatal
   ▶ fatal: tag 'v1' already exists
   ▶ 1
   ```

30. Результат:

   ```text
   ▶ error: gpg.ssh.allowedSignersFile needs to be configured and exist for ssh signature verification
   ▶ signed N
   ▶ unsigned N
   ```

31. Результат:

   ```text
   ▶ 1
   ▶ allowedSignersFile needs to be configured
   ```

32. Результат:

   ```text
   ▶ U
   ▶ G
   ```

33. Результат:

   ```text
   ▶ feature
   ▶ + feature
   ▶ * main
   ▶ 2
   ```

34. Результат:

   ```text
   ▶ from w2
   ▶ 1
   ▶ 2
   ```

35. Результат:

   ```text
   ▶ 0
   ▶ v1
   ```

36. Результат:

   ```text
   ▶ contains modified or untracked files
   ▶ app
   ▶ main tmp
   ```

37. Результат:

   ```text
   ▶ 1
   ▶ locked on removable disk
   ```

38. Результат:

   ```text
   ▶ /work/app/.git/worktrees/other
   ▶ /work/app/.git
   ▶ 0
   ▶ 1
   ```

39. Результат:

   ```text
   ▶ is already used by worktree
   ▶ used by worktree
   ▶ deleted
   ```

40. Результат:

   ```text
   ▶ /work/app [main]
   ▶ /work/renamed [a]
   ```

41. `git stash` створює спеціальний коміт злиття в посиланні `refs/stash`: його перший батько — HEAD на момент стешу, другий батько — коміт з деревом індексу, а сам коміт містить дерево робочого дерева відстежуваних файлів. З `-u` додається третій батько з невідстежуваними файлами, з `-a` — ще й з ігнорованими. Після цього робоче дерево й індекс повертаються до HEAD. Список сховків — це reflog посилання `refs/stash`, звідси позначення `stash@{n}`. Невідстежувані файли за замовчуванням не чіпаються, бо Git не вважає їх частиною проєкту: це можуть бути локальні конфігурації, згенеровані файли, великі артефакти, і видаляти їх без явного запиту небезпечно. Якщо ж нові файли є частиною вашої роботи, потрібен `git stash -u`, інакше вони залишаться в робочому дереві й поїдуть з вами на іншу гілку. Оскільки сховок — коміт, його можна переглядати `git show stash^2`, застосовувати за хешем і відновлювати після `drop` через `fsck`.

42. Обидві команди застосовують зміни зі сховку до поточного робочого дерева через тристороннє злиття відносно коміту, на якому робили stash. `apply` залишає сховок у списку, тож його можна застосувати ще раз, наприклад до іншої гілки. `pop` після успішного застосування видаляє сховок. Якщо застосування дає конфлікт, `pop` поводиться як `apply`: файли з маркерами з'являються в робочому дереві, а сховок залишається в списку («The stash entry is kept in case you need it again»). Тоді конфлікт розв'язують як звичайний: редагують файли, за потреби використовують `git checkout --theirs` (версія зі сховку) або `--ours` (поточна), роблять `git add` або `git restore --staged`, щоб залишити зміни непідготовленими, і лише потім видаляють сховок `git stash drop`. Якщо застосування заважають незакомічені зміни тих самих файлів, Git відмовить узагалі — тоді спершу закомітьте чи сховайте поточні зміни. Альтернатива для складних випадків — `git stash branch name`, що застосовує сховок на гілці від його вихідного коміту, де конфліктів немає.

43. Легковаговий тег — просто ім'я для коміту без жодних метаданих; він підходить для приватних тимчасових позначок, наприклад «до рефакторингу», які не надсилаються на сервер. Анотований тег — окремий об'єкт з іменем того, хто його створив, датою і повідомленням; саме такі теги рекомендовано для релізів і будь-яких публічних позначок, бо вони документують, хто і коли випустив версію, їх використовує `git describe` за замовчуванням і надсилає `push --follow-tags`. Підписаний тег — анотований тег з криптографічним підписом GPG, SSH чи X.509, що дозволяє будь-кому перевірити (`git tag -v`), що реліз створив власник ключа і що вміст не змінено; він важливий для відкритих проєктів, ланцюжків постачання ПЗ і процесів, де бінарні збірки мають походити з перевіреного коду. Хостинги показують статус перевірки підпису поруч із тегом. Незалежно від типу, опубліковані теги не переміщують: замість цього створюють нову версію.

44. Перемикання гілок змінює файли в єдиному робочому каталозі, тож незавершену роботу доводиться комітити чи ховати, а інструменти (IDE, сервер розробки, збірка, кеші залежностей) часто перебудовують усе після кожного перемикання. Повторне клонування дає незалежний каталог, але дублює всю базу об'єктів, потребує окремого fetch і окремих налаштувань, а гілки між клонами треба синхронізувати через push. Worktree поєднує переваги: кожне робоче дерево має власну гілку, HEAD та індекс, але база об'єктів, посилання, конфігурація і stash спільні, тож коміт, зроблений в одному дереві, одразу видно в іншому, і нічого не дублюється. Це зручно для термінових виправлень без переривання поточної задачі, для перегляду чужого PR поруч зі своєю роботою, для довгих тестів або збірки релізу з тегу, поки розробка триває, і для порівняння поведінки двох версій. Обмеження: одну гілку не можна перемкнути у двох деревах одночасно, а каталоги дерев слід видаляти командою `git worktree remove`, щоб не залишати записів.

45. Щоб дізнатися, у які релізи потрапило виправлення, знаходять його коміт (наприклад, `git log --grep` чи `-S`) і виконують `git tag --contains <hash>`: це перелік тегів, з яких коміт досяжний, тобто версій, що його містять; `--no-contains` показує версії без нього. Якщо виправлення переносили cherry-pick'ом, хеші різні, тож корисно шукати за повідомленням з `-x` або порівнювати patch-id через `git cherry`. Якщо тег поставили не на той коміт і ще не надіслали, його просто видаляють `git tag -d` і створюють заново або переміщують `git tag -f`. Якщо тег уже опубліковано, переміщення погане рішення: у тих, хто його отримав, `git fetch` не оновить існуючий тег без `--force`, артефакти збірок і кеші можуть посилатися на старий коміт, а підпис змінить зміст. Правильно випустити нову версію (`v1.2.1`) з виправленим вмістом і задокументувати причину; лише у виняткових випадках, за домовленістю з усіма, видаляють тег на сервері (`git push origin --delete v1.2.0`) і пушать новий.

46. Один з розв'язків:

   ```bash
   for way in stash worktree; do
     git init -q "$way" && cd "$way"
     echo "v1" > app && git add . && git commit -q -m base
     echo "half-done" > app && echo "draft" > notes
     if [ "$way" = stash ]; then
       git stash -q -u
       git switch -q -c hotfix && echo "fix" > patch && git add . && git commit -q -m "Hotfix"
       git switch -q main && git stash pop -q
     else
       git worktree add -q ../"$way-hotfix" -b hotfix
       (cd ../"$way-hotfix" && echo "fix" > patch && git add . && git commit -q -m "Hotfix")
     fi
     echo "$way: app=$(cat app) notes=$(cat notes) hotfix=$(git log -1 --format=%s hotfix) status=$(git status --short | tr '\n' ' ')"
     cd ..
   done
   ```

   Перевірка:

   ```text
   ▶ stash: app=half-done notes=draft hotfix=Hotfix status= M app ?? notes
   ▶ worktree: app=half-done notes=draft hotfix=Hotfix status= M app ?? notes
   ```

47. Один з розв'язків:

   ```bash
   next_version() {
     latest=$(git tag -l 'v[0-9]*.[0-9]*.[0-9]*' --sort=-v:refname | head -1)
     [ -z "$latest" ] && { echo "v0.0.1"; return; }
     IFS=. read -r major minor patch <<< "${latest#v}"
     echo "v$major.$minor.$((patch + 1))"
   }
   git init -q r && cd r
   git commit -q --allow-empty -m base
   next_version
   for v in 1.2.9 1.10.0 1.9.3; do git tag "v$v"; done
   git tag | head -1
   next_version
   ```

   Перевірка:

   ```text
   ▶ v0.0.1
   ▶ v1.10.0
   ▶ v1.10.1
   ```

48. Один з розв'язків:

   ```bash
   git init -q --bare server.git
   git clone -q server.git dev 2>/dev/null && cd dev
   echo "1.0.0" > VERSION && git add . && git commit -q -m "Prepare 1.0.0"
   git tag -a v1.0.0 -m "Release 1.0.0"
   git push -q --follow-tags origin main
   main=$(git ls-remote origin refs/heads/main | cut -f1)
   tagged=$(git ls-remote origin 'refs/tags/v1.0.0^{}' | cut -f1)
   [ "$main" = "$tagged" ] && echo "tag v1.0.0 points to main"
   git ls-remote --tags origin | awk '{print $2}'
   ```

   Перевірка:

   ```text
   ▶ tag v1.0.0 points to main
   ▶ refs/tags/v1.0.0
   ▶ refs/tags/v1.0.0^{}
   ```

49. Один з розв'язків:

   ```bash
   git init -q r && cd r
   echo base > f && git add f && git commit -q -m base
   for m in first important last; do echo "$m" > f; git stash push -q -m "$m"; done
   git stash clear
   for c in $(git fsck --unreachable --no-reflogs 2>/dev/null | awk '$2 == "commit" {print $3}'); do
     if git log -1 --format=%s "$c" | grep -q ': important$'; then git stash apply -q "$c"; fi
   done
   cat f
   git stash list | wc -l | tr -d ' '
   ```

   Перевірка:

   ```text
   ▶ important
   ▶ 0
   ```

50. Один з розв'язків:

   ```bash
   git init -q app && cd app
   echo "dev" > VERSION && git add . && git commit -q -m base
   for v in 1 2 3; do git branch "release/$v"; done
   for v in 1 2 3; do
     git worktree add -q "../rel-$v" "release/$v"
     (cd "../rel-$v" && echo "$v.0" > VERSION && git commit -q -am "Set version $v.0")
   done
   for v in 1 2 3; do echo "release/$v: $(cat ../rel-$v/VERSION)"; done
   git worktree list | wc -l | tr -d ' '
   for v in 1 2 3; do git worktree remove "../rel-$v"; done
   git worktree list | wc -l | tr -d ' '
   git log -1 --format=%s release/2
   ```

   Перевірка:

   ```text
   ▶ release/1: 1.0
   ▶ release/2: 2.0
   ▶ release/3: 3.0
   ▶ 4
   ▶ 1
   ▶ Set version 2.0
   ```
