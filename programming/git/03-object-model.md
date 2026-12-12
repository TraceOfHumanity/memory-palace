# Модель об'єктів Git: blob, tree, commit, tag і посилання

Усе, що Git знає про проєкт, зберігається у двох місцях: **базі об'єктів** (`.git/objects`) — незмінних записів, адресованих хешем вмісту, — і **посиланнях** (`.git/refs`, `HEAD`) — змінних іменах, що вказують на об'єкти. Чотири типи об'єктів (blob, tree, commit, annotated tag) і кілька видів посилань пояснюють поведінку кожної команди: чому гілки дешеві, чому `--amend` створює новий коміт, чому «втрачений» коміт можна повернути, як Git зберігає тисячі версій без надмірного обсягу. Ця нотатка розбирає модель через низькорівневі («plumbing») команди, якими її можна побачити й навіть побудувати коміт вручну.

Пов'язані нотатки: [02-snapshots-and-workflow.md](02-snapshots-and-workflow.md), [04-history-and-diff.md](04-history-and-diff.md), [06.1-branches.md](06.1-branches.md), [12.1-internals-and-maintenance.md](12.1-internals-and-maintenance.md).

Кожен сценарій виконується в порожньому каталозі `/work`; час комітів фіксований, тому хеші в прикладах відтворювані.

## 1. Адресація вмістом

Об'єкт Git — це заголовок `тип розмір\0` плюс вміст. Його ідентифікатор — SHA-1 (40 шістнадцяткових символів) від цих байтів. Однаковий вміст завжди дає однаковий хеш — на будь-якій машині, в будь-якому репозиторії.

```bash
echo "hello" > a.txt
git hash-object a.txt
printf 'blob 6\0hello\n' | shasum | cut -c1-40
echo "hello" | git hash-object --stdin
```

```text
▶ ce013625030ba8dba906f756967f9e9ca394464a
▶ ce013625030ba8dba906f756967f9e9ca394464a
▶ ce013625030ba8dba906f756967f9e9ca394464a
```

Наслідки:

| Властивість | Чому |
|---|---|
| дедуплікація | однакові файли — один об'єкт |
| цілісність | зміна будь-якого байта змінює хеш, а отже й хеші всіх нащадків |
| незмінність | «змінити» об'єкт неможливо — лише створити новий з іншим хешем |
| порівняння за хешем | однакові хеші дерев = однакові каталоги, без читання файлів |

Нові версії Git підтримують SHA-256 (`git init --object-format=sha256`), але більшість хостингів і репозиторіїв досі використовують SHA-1 з захистом від відомих колізійних атак.

## 2. Чотири типи об'єктів

| Тип | Містить | Аналогія |
|---|---|---|
| **blob** | вміст файлу (без імені й прав) | файл |
| **tree** | список записів `режим тип хеш ім'я` | каталог |
| **commit** | хеш дерева, хеші батьків, автор, комітер, повідомлення | знімок з метаданими |
| **tag** (анотований) | хеш об'єкта, тип, ім'я тегу, автор тегу, повідомлення | підписана етикетка |

```bash
git init -q r && cd r
echo hello > a.txt
mkdir src && echo "x" > src/m.js
git add . && git commit -q -m "First"
git cat-file -t HEAD
git cat-file -p HEAD
git cat-file -p 'HEAD^{tree}'
git cat-file -p 'HEAD:src'
git cat-file -p HEAD:a.txt
```

```text
▶ commit
▶ tree 18efd1fc5c80d5bdabf4de029a870850d721fcec
▶ author Alex Dev <alex@example.com> 1768471380 +0200
▶ committer Alex Dev <alex@example.com> 1768471380 +0200
▶
▶ First
▶ 100644 blob ce013625030ba8dba906f756967f9e9ca394464a	a.txt
▶ 040000 tree d68fa3c32ae37b88c0cd2ab7630c86d77cc420f5	src
▶ 100644 blob 587be6b4c3f93f93c489c0111bba5596147a26cb	m.js
▶ hello
```

| Команда | Дія |
|---|---|
| `git cat-file -t obj` | тип |
| `git cat-file -s obj` | розмір |
| `git cat-file -p obj` | вміст у читабельному вигляді |
| `git cat-file -e obj` | чи існує (код виходу) |
| `git cat-file --batch-check --batch-all-objects` | усі об'єкти з типами й розмірами |
| `git ls-tree [-r] tree-ish` | записи дерева (рекурсивно — з `-r`) |
| `git rev-parse rev` | перетворити ім'я на хеш |

### Як змінюються об'єкти між комітами

Новий коміт створює нові об'єкти лише для змінених файлів і всіх каталогів на шляху до них; решта дерев і blob'ів повторно використовується.

```bash
git init -q r && cd r
mkdir -p docs src && echo d > docs/a.md && echo s > src/app.js
git add . && git commit -q -m "one"
git count-objects | cut -d, -f1
echo s2 > src/app.js && git commit -q -am "two"
git count-objects | cut -d, -f1
git rev-parse HEAD~1:docs HEAD:docs
git rev-parse HEAD~1:src HEAD:src
```

```text
▶ 6 objects
▶ 10 objects
▶ a418c0d7749d2f7b9077d1552cbf4dce82f07587
▶ a418c0d7749d2f7b9077d1552cbf4dce82f07587
▶ c491832b03330d1d3a8ecbd1dfab13176c0f8dde
▶ 2cfe48393a287f9c409b25004a2bbb67d8048283
```

Другий коміт додав 4 об'єкти: blob, дерево `src`, кореневе дерево, коміт. Дерево `docs` однакове в обох комітах.

### Коміт як вузол графа

Коміт посилається на **батьків**: перший коміт не має батька, звичайний має одного, коміт злиття — двох і більше. Посилання ведуть лише в минуле, тому історія — орієнтований ациклічний граф (DAG). Хеш коміту залежить від хешів батьків, тож зміна будь-якого коміту в минулому змінює хеші всіх наступних.

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
echo 2 > f && git commit -q -am two
git cat-file -p HEAD | grep -E '^(tree|parent)'
git cat-file -p HEAD~1 | grep -c '^parent'
git rev-list --parents HEAD
```

```text
▶ tree 5956ee4903fed69449888bcf55ff90c287160c8b
▶ parent 2804a20b458475e5a577124ff1ce1f18ee9a2cfd
▶ 0
▶ 93ee943a92f89f4323eed702130cfa64ea9b01ef 2804a20b458475e5a577124ff1ce1f18ee9a2cfd
▶ 2804a20b458475e5a577124ff1ce1f18ee9a2cfd
```

## 3. Будуємо коміт вручну

Високорівневі команди (`add`, `commit`) складаються з низькорівневих. Це видно, якщо повторити коміт «руками».

```bash
git init -q r && cd r
blob=$(echo "manual content" | git hash-object -w --stdin)
git update-index --add --cacheinfo 100644 "$blob" notes.txt
tree=$(git write-tree)
commit=$(echo "Manual commit" | git commit-tree "$tree")
git update-ref refs/heads/main "$commit"
git log --oneline
git ls-tree HEAD
git status --short
cat notes.txt 2>&1
```

```text
▶ 0822076 Manual commit
▶ 100644 blob 743e074c176de0fd4448a2fb3e32c7473ff24a10	notes.txt
▶  D notes.txt
▶ cat: notes.txt: No such file or directory
```

| Високорівнева команда | Низькорівневі кроки |
|---|---|
| `git add f` | `hash-object -w f` + `update-index --add` |
| `git commit` | `write-tree` + `commit-tree -p HEAD` + `update-ref HEAD` |
| `git branch b` | `update-ref refs/heads/b HEAD` |
| `git switch b` | `read-tree` + `checkout-index` + `symbolic-ref HEAD refs/heads/b` |

Робочий файл `notes.txt` не з'явився: ми записали знімок лише в базу та індекс, тому `status` показує його як видалений у робочому дереві.

## 4. Посилання (refs)

Посилання — це ім'я, що містить хеш (або ім'я іншого посилання).

| Посилання | Файл | Що це |
|---|---|---|
| гілка `main` | `refs/heads/main` | рухоме посилання на останній коміт гілки |
| тег `v1.0` | `refs/tags/v1.0` | фіксоване посилання |
| віддалена гілка | `refs/remotes/origin/main` | останній відомий стан гілки на сервері |
| `HEAD` | `.git/HEAD` | символьне посилання на поточну гілку (або хеш — «detached HEAD») |
| `ORIG_HEAD` | `.git/ORIG_HEAD` | попереднє положення HEAD перед `reset`, `merge`, `rebase` |
| `FETCH_HEAD` | `.git/FETCH_HEAD` | що щойно отримав `fetch` |
| `MERGE_HEAD`, `CHERRY_PICK_HEAD` | `.git/...` | під час незавершених операцій |
| `refs/stash` | — | стек сховку ([08-stash-tags-worktrees.md](08-stash-tags-worktrees.md)) |

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
git branch feature
cat .git/HEAD
cat .git/refs/heads/main
cat .git/refs/heads/feature
git switch -q feature
cat .git/HEAD
git switch -q --detach main
cat .git/HEAD
```

```text
▶ ref: refs/heads/main
▶ 2804a20b458475e5a577124ff1ce1f18ee9a2cfd
▶ 2804a20b458475e5a577124ff1ce1f18ee9a2cfd
▶ ref: refs/heads/feature
▶ 2804a20b458475e5a577124ff1ce1f18ee9a2cfd
```

Гілка — 41-байтний файл. Створити гілку = записати хеш у файл, тому це миттєво незалежно від розміру репозиторію.

### packed-refs

Коли посилань тисячі (теги, гілки), окремі файли незручні; `git pack-refs` (і `gc`) збирає їх у `.git/packed-refs`. Тому читати `.git/refs/...` у скриптах ненадійно — використовуйте `git rev-parse`, `git for-each-ref`, `git show-ref`. Нові репозиторії можуть використовувати формат `reftable` (`git init --ref-format=reftable`), де файлів посилань немає взагалі.

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
git tag v1
git pack-refs --all
ls .git/refs/tags | wc -l | tr -d ' '
git show-ref --tags | cut -c42-
git for-each-ref --format='%(refname) %(objecttype)'
```

```text
▶ 0
▶ refs/tags/v1
▶ refs/heads/main commit
▶ refs/tags/v1 commit
```

### Робота з посиланнями

| Команда | Дія |
|---|---|
| `git rev-parse ref` | хеш |
| `git symbolic-ref HEAD` | на що вказує HEAD (помилка в detached) |
| `git update-ref ref new [old]` | безпечно оновити (з перевіркою старого значення) |
| `git update-ref -d ref` | видалити |
| `git for-each-ref [--format] [pattern]` | перелік з форматуванням і сортуванням |
| `git show-ref` | посилання з хешами |

## 5. Анотовані й легковагові теги

**Легковаговий** тег — лише посилання на коміт. **Анотований** — окремий об'єкт з автором, датою, повідомленням (і, можливо, підписом), а посилання вказує на цей об'єкт.

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
git tag light
git tag -a v1.0 -m "Release 1.0"
git cat-file -t light
git cat-file -t v1.0
git cat-file -p v1.0
git rev-parse v1.0 'v1.0^{}' | cut -c1-7
```

```text
▶ commit
▶ tag
▶ object 2804a20b458475e5a577124ff1ce1f18ee9a2cfd
▶ type commit
▶ tag v1.0
▶ tagger Alex Dev <alex@example.com> 1768471500 +0200
▶
▶ Release 1.0
▶ bc6c833
▶ 2804a20
```

`^{}` «очищує» (peel) тег до об'єкта, на який він вказує. Докладніше про теги — [08-stash-tags-worktrees.md](08-stash-tags-worktrees.md).

## 6. Сховище: вільні об'єкти й пакети

Щойно створені об'єкти записуються **вільними** (loose): кожен — окремий стиснутий zlib файл `.git/objects/xx/yyyy…` (перші два символи хешу — каталог). Періодично `git gc` (або push/fetch) збирає їх у **пакет** (`.pack` + індекс `.idx`), де схожі об'єкти зберігаються як **дельти** один від одного.

```bash
git init -q r && cd r
for i in $(seq 1 30); do seq 1 200 | sed "s/^$i\$/changed $i/" > big.txt; git add big.txt; git commit -q -m "v$i"; done
git count-objects -v | grep -E '^(count|in-pack)'
git gc -q
git count-objects -v | grep -E '^(count|in-pack|packs)'
git verify-pack -v .git/objects/pack/*.idx | grep -c 'blob.*[0-9] [0-9]* [0-9]* [0-9]* [0-9a-f]\{40\}$'
```

```text
▶ count: 90
▶ in-pack: 0
▶ count: 0
▶ in-pack: 90
▶ packs: 1
▶ 29
```

| Термін | Значення |
|---|---|
| loose object | окремий файл, стиснутий zlib |
| packfile | багато об'єктів в одному файлі, з дельта-стисненням |
| delta | об'єкт, збережений як різниця від іншого (база не обов'язково старіша версія) |
| `.idx` | індекс пакета для швидкого пошуку за хешем |
| commit-graph | кеш графа комітів для швидких `log` і `merge-base` |

Останнє число — скільки blob'ів у пакеті збережено як дельти: з 30 версій файлу повністю записано лише одну.

Отже, «знімки» — логічна модель: фізично Git усе ж зберігає різниці, але вирішує це сам на рівні сховища, незалежно від історії. Детально про обслуговування — [12.1-internals-and-maintenance.md](12.1-internals-and-maintenance.md).

## 7. Досяжність і збирання сміття

Об'єкт **досяжний**, якщо до нього можна дійти від якогось посилання (гілки, тегу, reflog, індексу). Недосяжні об'єкти — кандидати на видалення командою `git gc`, але лише після терміну `gc.pruneExpire` (за замовчуванням 2 тижні); записи reflog живуть 90 днів (30 для недосяжних комітів).

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m keep
echo 2 > f && git commit -q -am lost
lost=$(git rev-parse --short HEAD)
git reset -q --hard HEAD~1
git log --oneline --all
git cat-file -t "$lost"
git reflog --format='%h %gs' | head -3
git fsck --unreachable --no-reflogs 2>/dev/null | cut -d' ' -f2
```

```text
▶ be6c6a9 keep
▶ commit
▶ be6c6a9 reset: moving to HEAD~1
▶ 43f65c2 commit: lost
▶ be6c6a9 commit (initial): keep
▶ commit
▶ blob
▶ tree
```

Саме тому в Git важко втратити закомічену роботу: доки об'єкт не прибрано, його можна знайти через reflog чи `fsck` ([05-undoing-changes.md](05-undoing-changes.md)).

## 8. Індекс зсередини

Індекс (`.git/index`) — бінарний файл: для кожного відстежуваного шляху режим, хеш blob'а, номер стадії (0 — звичайний, 1–3 — сторони конфлікту) і кеш метаданих файлу (розмір, час зміни) для швидкого виявлення змін.

```bash
git init -q r && cd r
echo a > a && echo b > b && git add .
git ls-files --stage
echo a2 > a
git ls-files --stage a
git add a
git ls-files --stage a
```

```text
▶ 100644 78981922613b2afb6025042ff6bd878ac1994e85 0	a
▶ 100644 61780798228d17af2d34fce4cfbdf35556832472 0	b
▶ 100644 78981922613b2afb6025042ff6bd878ac1994e85 0	a
▶ 100644 c1827f07e114c20547dc6a7296588870a4b5b62c 0	a
```

`git add` просто записує blob і оновлює рядок індексу; коміт же будує з індексу дерева.

## Кілька способів зрозуміти

**1. Як файлова система з контрольними сумами.** Blob — файл, tree — каталог, commit — знімок кореневого каталогу з підписом. Імена файлів живуть у каталогах, а не у файлах, тому перейменування не змінює blob.

**2. Як Merkle-дерево.** Хеш кожного вузла залежить від хешів дітей. Хеш коміту фактично «підписує» всю історію до нього: порівнявши два 40-символьні рядки, можна переконатися, що два репозиторії мають ідентичні проєкти й історію.

**3. Як незмінні дані + змінні вказівники.** Об'єкти ніколи не змінюються; змінюються лише посилання. Будь-яка «зміна історії» (amend, rebase, reset) — це створення нових об'єктів і перенаведення вказівника. Старі залишаються, доки досяжні або не прибрані.

**4. Як граф.** Коміти — вузли, посилання на батьків — ребра в минуле, гілки й теги — мітки на вузлах. Злиття, rebase, спільний предок, «що є в гілці A, але не в B» — усе це операції над графом ([04-history-and-diff.md](04-history-and-diff.md)).

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| думати, що коміт зберігає diff | неправильне розуміння rebase, cherry-pick, revert | коміт — знімок; diff обчислюється порівнянням з батьком |
| думати, що гілка — це набір комітів | плутанина при видаленні й перенесенні гілок | гілка — вказівник на один коміт |
| читати `.git/refs/...` у скриптах | посилання могли переїхати в `packed-refs` чи reftable | `rev-parse`, `for-each-ref` |
| редагувати файли в `.git/objects` | пошкоджений репозиторій | лише через команди Git |
| вважати, що `reset --hard` знищує коміти | коміти залишаються недосяжними до gc | `reflog`, `fsck --lost-found` |
| легковаговий тег для релізу | немає автора, дати, повідомлення, підпису | `git tag -a` або `-s` |
| вважати, що великий файл, видалений у новому коміті, звільнить місце | blob залишається в історії | переписати історію ([12.1-internals-and-maintenance.md](12.1-internals-and-maintenance.md)) |

## Шпаргалка

```bash
git hash-object [-w] file; git cat-file -t|-p|-s|-e obj; git ls-tree -r HEAD
HEAD^{tree}; HEAD:path; :path (індекс); v1^{} (peel)
git write-tree; git commit-tree TREE -p PARENT -m msg; git update-ref refs/heads/b HASH
git symbolic-ref HEAD; git for-each-ref --format='%(refname) %(objectname:short)'
git count-objects -v; git gc; git verify-pack -v pack.idx; git fsck --unreachable
git ls-files --stage
```

## Задачі для закріплення

У задачах кожен сценарій виконується в порожньому каталозі `/work`; час комітів фіксований.

### Рівень 1. Хеші та blob'и

**1.** Що виведе сценарій?

```bash
echo "same" > one.txt
echo "same" > two.txt
git hash-object one.txt two.txt | uniq | wc -l | tr -d ' '
printf 'same' | git hash-object --stdin | cut -c1-7
echo "same" | git hash-object --stdin | cut -c1-7
```

**2.** Що виведе сценарій?

```bash
git init -q r && cd r
printf '' | git hash-object --stdin
printf 'blob 0\0' | shasum | cut -c1-40
```

**3.** Що виведе сценарій?

```bash
git init -q r && cd r
echo data > f
git hash-object f > /dev/null
git count-objects | cut -d, -f1
git hash-object -w f > /dev/null
git count-objects | cut -d, -f1
git cat-file -p "$(git hash-object f)"
```

**4.** Що виведе сценарій?

```bash
git init -q r && cd r
echo hi > a && cp a b && mkdir d && cp a d/c
git add .
git ls-files --stage | awk '{print $2}' | sort -u | wc -l | tr -d ' '
git commit -q -m x
git count-objects | cut -d, -f1
```

**5.** Що виведе сценарій?

```bash
git init -q r && cd r
echo text > f && git add f && git commit -q -m one
git mv f renamed && git commit -q -m two
git rev-parse HEAD~1:f HEAD:renamed | uniq | wc -l | tr -d ' '
git rev-parse 'HEAD~1^{tree}' 'HEAD^{tree}' | uniq | wc -l | tr -d ' '
```

### Рівень 2. Дерева та коміти

**6.** Що виведе сценарій?

```bash
git init -q r && cd r
mkdir -p a/b && echo 1 > a/b/f && echo 2 > top
git add . && git commit -q -m x
git ls-tree HEAD | awk '{print $2, $4}'
git ls-tree -r HEAD | awk '{print $2, $4}'
git ls-tree -r -t HEAD | wc -l | tr -d ' '
```

**7.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m "first"
git cat-file -p HEAD | sed -n '1p;2p' | cut -c1-6
git cat-file -p HEAD | tail -1
git cat-file -s HEAD:f
```

**8.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
echo 2 > f && git commit -q -am two
echo 3 > f && git commit -q -am three
git rev-list HEAD | wc -l | tr -d ' '
git rev-list --max-parents=0 HEAD | xargs git log -1 --format=%s
git cat-file -p HEAD | grep -c parent
```

**9.** Що виведе сценарій?

```bash
git init -q r && cd r
mkdir lib docs && echo l > lib/x && echo d > docs/y
git add . && git commit -q -m one
before=$(git count-objects | cut -d' ' -f1)
echo l2 > lib/x && git commit -q -am two
after=$(git count-objects | cut -d' ' -f1)
echo $((after - before))
```

**10.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
git commit -q --allow-empty -m empty
git rev-parse 'HEAD^{tree}' 'HEAD~1^{tree}' | uniq | wc -l | tr -d ' '
git rev-parse HEAD HEAD~1 | uniq | wc -l | tr -d ' '
```

**11.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
a=$(git rev-parse HEAD)
git commit -q --amend -m one
b=$(git rev-parse HEAD)
[ "$a" = "$b" ] && echo same || echo different
git rev-parse "$a^{tree}" "$b^{tree}" | uniq | wc -l | tr -d ' '
```

**12.** Що виведе сценарій?

```bash
git init -q r && cd r
printf '#!/bin/sh\n' > run && chmod +x run && echo x > data
mkdir dir && touch dir/k && ln -s data link
git add . && git commit -q -m x
git ls-tree HEAD | awk '{print $1, $2, $4}'
```

### Рівень 3. Побудова вручну

**13.** Що виведе сценарій?

```bash
git init -q r && cd r
b=$(echo "v1" | git hash-object -w --stdin)
git update-index --add --cacheinfo 100644 "$b" file.txt
git ls-files
git write-tree | cut -c1-7
git status --short
```

**14.** Що виведе сценарій?

```bash
git init -q r && cd r
b1=$(echo one | git hash-object -w --stdin)
git update-index --add --cacheinfo 100644 "$b1" f
c1=$(echo "first" | git commit-tree "$(git write-tree)")
b2=$(echo two | git hash-object -w --stdin)
git update-index --cacheinfo 100644 "$b2" f
c2=$(echo "second" | git commit-tree "$(git write-tree)" -p "$c1")
git update-ref refs/heads/main "$c2"
git log --format=%s
git show HEAD:f
```

**15.** Що виведе сценарій?

```bash
git init -q r && cd r
b=$(echo content | git hash-object -w --stdin)
t=$(printf '100644 blob %s\tinner.txt\n' "$b" | git mktree)
root=$(printf '040000 tree %s\tfolder\n' "$t" | git mktree)
c=$(echo "Handmade tree" | git commit-tree "$root")
git ls-tree -r "$c" | awk '{print $4}'
git branch handmade "$c"
git log handmade --format=%s
```

**16.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > a && git add a && git commit -q -m one
echo 2 > b && git add b && git commit -q -m two
c=$(echo "merge by hand" | git commit-tree 'HEAD^{tree}' -p HEAD~1 -p HEAD)
git cat-file -p "$c" | grep -c parent
git update-ref refs/heads/main "$c"
git log --oneline --graph --format=%s
```

**17.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
git read-tree --empty
git ls-files | wc -l | tr -d ' '
git status --short
git read-tree HEAD
git status --short
echo "clean"
```

### Рівень 4. Посилання

**18.** Що виведе сценарій?

```bash
git init -q r && cd r
cat .git/HEAD
ls .git/refs/heads | wc -l | tr -d ' '
git rev-parse HEAD 2>&1 | tail -1
git log 2>&1
```

**19.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
git update-ref refs/heads/topic HEAD
git branch
git update-ref refs/custom/backup HEAD
git branch | wc -l | tr -d ' '
git for-each-ref --format='%(refname)'
```

**20.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
git switch -q --detach
cat .git/HEAD | cut -c1-7
git symbolic-ref HEAD 2>&1
git branch --show-current | wc -c | tr -d ' '
```

**21.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
echo 2 > f && git commit -q -am two
git symbolic-ref HEAD refs/heads/other
git status 2>&1 | head -2
git log --oneline 2>&1 | head -1
```

**22.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
old=$(git rev-parse HEAD)
echo 2 > f && git commit -q -am two
git update-ref refs/heads/main "$old" 0000000000000000000000000000000000000000 2>&1 | cut -d: -f1
git log --format=%s -1
git update-ref refs/heads/main "$old" HEAD
git log --format=%s -1
```

**23.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
for t in a b c; do git tag "$t"; done
ls .git/refs/tags | tr '\n' ' '
echo
git pack-refs --all
ls .git/refs/tags | wc -l | tr -d ' '
grep -c refs/tags .git/packed-refs
git tag | tr '\n' ' '
echo
```

**24.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
echo 2 > f && git commit -q -am two
git reset -q --hard HEAD~1
git log -1 --format=%s ORIG_HEAD
git log -1 --format=%s HEAD
```

**25.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
git branch feature/login
git branch feature/logout
git for-each-ref --format='%(refname:short)' refs/heads/feature
git for-each-ref --count=1 --format='%(refname:short)' refs/heads/
```

### Рівень 5. Теги як об'єкти

**26.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
git tag lw
git tag -a ann -m "Annotated"
git for-each-ref refs/tags --format='%(refname:short) %(objecttype) %(*objecttype)'
```

**27.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
git tag -a v1 -m "First release"
git rev-parse v1 | cut -c1-7
git rev-parse 'v1^{commit}' | cut -c1-7
git rev-parse HEAD | cut -c1-7
git cat-file -p v1 | sed -n '2,3p'
```

**28.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
blob=$(git rev-parse HEAD:f)
git tag file-tag "$blob"
git cat-file -t file-tag
git show file-tag
git tag -a tree-tag -m "tree" 'HEAD^{tree}'
git cat-file -p tree-tag | sed -n '2p'
```

### Рівень 6. Сховище

**29.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
git count-objects -v | grep -E '^(count|in-pack|packs)' | tr '\n' ' '
echo
git gc -q
git count-objects -v | grep -E '^(count|in-pack|packs)' | tr '\n' ' '
echo
```

**30.** Що виведе сценарій?

```bash
git init -q r && cd r
echo hello > f && git add f
h=$(git rev-parse :f)
ls ".git/objects/${h:0:2}/" | cut -c1-5
echo "${h:2:3}"
file=".git/objects/${h:0:2}/${h:2}"
[ -f "$file" ] && echo "loose object exists"
```

**31.** Що виведе сценарій?

```bash
git init -q r && cd r
seq 1 5000 > big && git add big && git commit -q -m v1
seq 1 5001 > big && git commit -q -am v2
git gc -q
git verify-pack -v .git/objects/pack/*.idx | awk '$2=="blob" {print NF}' | sort | uniq -c | awk '{print $2}' | tr '\n' ' '
echo
```

**32.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
git cat-file --batch-check --batch-all-objects | awk '{print $2}' | sort | uniq -c | awk '{print $2, $1}'
```

**33.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
git cat-file -e HEAD && echo "commit exists"
git cat-file -e 0123456789012345678901234567890123456789 2>/dev/null || echo "missing"
git rev-parse --verify -q nosuchbranch || echo "no such ref"
```

### Рівень 7. Досяжність

**34.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
echo 2 > f && git commit -q -am two
git reset -q --hard HEAD~1
git rev-list --all | wc -l | tr -d ' '
git rev-list --all --reflog | wc -l | tr -d ' '
```

**35.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
echo dangling | git hash-object -w --stdin > /dev/null
git fsck 2>/dev/null | cut -d' ' -f1,2
git prune --expire=now
git fsck 2>/dev/null | wc -l | tr -d ' '
```

**36.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
echo 2 > f && git commit -q -am two
lost=$(git rev-parse HEAD)
git reset -q --hard HEAD~1
git reflog expire --expire=now --all
git gc -q --prune=now
git cat-file -t "$lost" 2>/dev/null || echo "object is gone"
```

**37.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
echo staged-only > g && git add g
git gc -q --prune=now
git cat-file -p :g
git fsck --no-dangling 2>&1 | wc -l | tr -d ' '
```

### Рівень 8. Індекс

**38.** Що виведе сценарій?

```bash
git init -q r && cd r
echo a > a && git add a
git ls-files -s | awk '{print $1, $3, $4}'
echo b > a
git ls-files -s a | awk '{print $2}' | cut -c1-7
git hash-object a | cut -c1-7
git rev-parse :a | cut -c1-7
```

**39.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 1 > f && git add f && git commit -q -m one
git rm -q --cached f
git ls-files | wc -l | tr -d ' '
git write-tree
git cat-file -p 4b825dc642cb6eb9a060e54bf8d69288fbee4904 | wc -c | tr -d ' '
```

**40.** Що виведе сценарій?

```bash
git init -q r && cd r
echo base > f && git add f && git commit -q -m base
git switch -q -c side && echo side > f && git commit -q -am side
git switch -q main && echo main > f && git commit -q -am main
git merge -q side > /dev/null 2>&1
git ls-files -s f | awk '{print $3}' | tr '\n' ' '
echo
git show :2:f :3:f
```

### Рівень 9. Питання

**41.** Чим blob, tree і commit відрізняються і де в цій моделі зберігаються імена файлів?

**42.** Чому зміна коміту в минулому змінює хеші всіх наступних комітів і що це дає?

**43.** Що таке гілка і HEAD на рівні файлів і чому створення гілки миттєве?

**44.** Якщо Git зберігає знімки, то чому репозиторій з тисячами комітів займає мало місця?

**45.** Чим анотований тег відрізняється від легковагового і чому для релізів обирають анотований?

### Рівень 10. Практика

**46.** Напишіть сценарій, що без `git add` і `git commit` (лише низькорівневими командами) створює історію з двох комітів: перший додає `README.md` з текстом «Project», другий додає `src/main.js` з текстом «run()», і гілка `main` вказує на другий. Перевірте результат через `git log`, `git ls-tree -r` і `git status`.

**47.** Напишіть функцію `objects_of COMMIT`, що виводить, скільки об'єктів кожного типу досяжно з коміту (включно з усією історією), і перевірте її на репозиторії з трьома комітами.

**48.** Покажіть, що «загублений» після `reset --hard` коміт можна знайти й відновити: створіть три коміти, скиньте гілку на перший, знайдіть недосяжні коміти через `git fsck --lost-found` або reflog і створіть на верхньому з них гілку `recovered`.

**49.** Напишіть сценарій, що виводить для поточного коміту таблицю «шлях — тип — короткий хеш» для всіх записів дерева рекурсивно, включно з деревами каталогів, і показує, які записи спільні з попереднім комітом.

**50.** Напишіть сценарій, що порівнює обсяг сховища до і після `git gc` для репозиторію з 50 версіями текстового файлу в 2000 рядків, де кожна версія змінює один рядок, і виводить кількість вільних об'єктів до, кількість у пакеті після і чи менший пакет за сумарний розмір вільних об'єктів.

### Відповіді

1. Результат:

   ```text
   ▶ 1
   ▶ 5a66c00
   ▶ 1275430
   ```

2. Результат:

   ```text
   ▶ e69de29bb2d1d6434b8b29ae775ad8c2e48c5391
   ▶ e69de29bb2d1d6434b8b29ae775ad8c2e48c5391
   ```

3. Результат:

   ```text
   ▶ 0 objects
   ▶ 1 objects
   ▶ data
   ```

4. Результат:

   ```text
   ▶ 1
   ▶ 4 objects
   ```

5. Результат:

   ```text
   ▶ 1
   ▶ 2
   ```

6. Результат:

   ```text
   ▶ tree a
   ▶ blob top
   ▶ blob a/b/f
   ▶ blob top
   ▶ 4
   ```

7. Результат:

   ```text
   ▶ tree f
   ▶ author
   ▶ first
   ▶ 2
   ```

8. Результат:

   ```text
   ▶ 3
   ▶ one
   ▶ 1
   ```

9. `▶ 4`

10. Результат:

   ```text
   ▶ 1
   ▶ 2
   ```

11. Результат:

   ```text
   ▶ different
   ▶ 1
   ```

12. Результат:

   ```text
   ▶ 100644 blob data
   ▶ 040000 tree dir
   ▶ 120000 blob link
   ▶ 100755 blob run
   ```

13. Результат:

   ```text
   ▶ file.txt
   ▶ cc5fda5
   ▶ AD file.txt
   ```

14. Результат:

   ```text
   ▶ second
   ▶ first
   ▶ two
   ```

15. Результат:

   ```text
   ▶ folder/inner.txt
   ▶ Handmade tree
   ```

16. Результат:

   ```text
   ▶ 2
   ▶ *   merge by hand
   ▶ |\
   ▶ | * two
   ▶ |/
   ▶ * one
   ```

17. Результат:

   ```text
   ▶ 0
   ▶ D  f
   ▶ ?? f
   ▶ clean
   ```

18. Результат:

   ```text
   ▶ ref: refs/heads/main
   ▶ 0
   ▶ HEAD
   ▶ fatal: your current branch 'main' does not have any commits yet
   ```

19. Результат:

   ```text
   ▶ * main
   ▶   topic
   ▶ 2
   ▶ refs/custom/backup
   ▶ refs/heads/main
   ▶ refs/heads/topic
   ```

20. Результат:

   ```text
   ▶ 2804a20
   ▶ fatal: ref HEAD is not a symbolic ref
   ▶ 0
   ```

21. Результат:

   ```text
   ▶ On branch other
   ▶
   ▶ fatal: your current branch 'other' does not have any commits yet
   ```

22. Результат:

   ```text
   ▶ fatal
   ▶ two
   ▶ one
   ```

23. Результат:

   ```text
   ▶ a b c
   ▶ 0
   ▶ 3
   ▶ a b c
   ```

24. Результат:

   ```text
   ▶ two
   ▶ one
   ```

25. Результат:

   ```text
   ▶ feature/login
   ▶ feature/logout
   ▶ feature/login
   ```

26. Результат:

   ```text
   ▶ ann tag commit
   ▶ lw commit
   ```

27. Результат:

   ```text
   ▶ 0ed5f74
   ▶ 2804a20
   ▶ 2804a20
   ▶ type commit
   ▶ tag v1
   ```

28. Результат:

   ```text
   ▶ blob
   ▶ 1
   ▶ type tree
   ```

29. Результат:

   ```text
   ▶ count: 3 in-pack: 0 packs: 0
   ▶ count: 0 in-pack: 3 packs: 1
   ```

30. Результат:

   ```text
   ▶ 01362
   ▶ 013
   ▶ loose object exists
   ```

31. `▶ 5 7`

32. Результат:

   ```text
   ▶ blob 1
   ▶ commit 1
   ▶ tree 1
   ```

33. Результат:

   ```text
   ▶ commit exists
   ▶ missing
   ▶ no such ref
   ```

34. Результат:

   ```text
   ▶ 1
   ▶ 2
   ```

35. Результат:

   ```text
   ▶ dangling blob
   ▶ 0
   ```

36. `▶ object is gone`

37. Результат:

   ```text
   ▶ staged-only
   ▶ 0
   ```

38. Результат:

   ```text
   ▶ 100644 0 a
   ▶ 7898192
   ▶ 6178079
   ▶ 7898192
   ```

39. Результат:

   ```text
   ▶ 0
   ▶ 4b825dc642cb6eb9a060e54bf8d69288fbee4904
   ▶ 0
   ```

40. Результат:

   ```text
   ▶ 1 2 3
   ▶ main
   ▶ side
   ```

41. Blob містить лише байти вмісту файлу, без імені, прав доступу чи дати; два файли з однаковим вмістом у будь-яких каталогах і комітах — один і той самий blob. Tree відповідає каталогу: це список записів, кожен з яких має режим (звичайний файл, виконуваний, символьне посилання, підкаталог, підмодуль), тип, хеш і ім'я. Отже, імена файлів зберігаються в деревах, а не в blob'ах: перейменування змінює дерево, але не blob. Commit містить хеш кореневого дерева (повний знімок проєкту), хеші батьківських комітів, автора й комітера з датами та повідомлення. Таким чином, коміт — це знімок плюс його місце в історії, дерево — структура каталогів, а blob — вміст. Ця модель пояснює, чому перейменування доводиться виявляти евристикою, чому порожні каталоги не зберігаються (дерево без записів не може бути вкладеним) і чому змінені файли тягнуть за собою нові дерева всіх батьківських каталогів.

42. Хеш коміту обчислюється з його вмісту, а вміст включає хеші батьківських комітів і кореневого дерева. Якщо змінити повідомлення, автора чи будь-який файл у минулому коміті, зміниться його хеш; дочірній коміт містить цей хеш у рядку `parent`, тож зміниться і його вміст, і його хеш, і так до кінця гілки. Це властивість Merkle-структури. Практичні наслідки: по-перше, цілісність — хеш верхнього коміту фактично гарантує всю історію, і непомітно підмінити минулий файл неможливо; по-друге, будь-яке «переписування історії» (`rebase`, `commit --amend`, `filter-repo`) створює нові коміти з новими хешами, а старі продовжують існувати, тож у колег, які мають старі коміти, історія розходиться з вашою; по-третє, порівняння репозиторіїв дешеве: однакові хеші вершин означають однакову історію. Тому домовленість «не переписувати опубліковану історію» — не формальність, а наслідок самої моделі.

43. Гілка — це посилання: файл `.git/refs/heads/<ім'я>` (або запис у `packed-refs` чи reftable), що містить 40-символьний хеш коміту. Жодних комітів у гілці «немає» — вона лише вказує на верхній коміт, а історія гілки — це все, що досяжне від нього через батьків. Створення гілки — запис одного маленького файлу, тому воно миттєве незалежно від розміру репозиторію. При новому коміті Git записує в файл поточної гілки хеш нового коміту — так гілка «рухається». `HEAD` — символьне посилання: файл `.git/HEAD` зазвичай містить `ref: refs/heads/main`, тобто вказує на гілку, а не на коміт. Якщо ж у ньому записано хеш напряму, це стан detached HEAD: нові коміти не рухають жодну гілку і можуть стати недосяжними після перемикання. Інші спеціальні посилання (`ORIG_HEAD`, `FETCH_HEAD`, `MERGE_HEAD`) — такі ж файли з хешами, які команди записують для подальших дій.

44. Логічно кожен коміт — повний знімок, але фізично повторне використання відбувається на кількох рівнях. По-перше, незмінені файли і каталоги не копіюються: новий коміт посилається на ті самі blob'и і дерева, тож коміт, що змінює один файл, додає лише один blob, дерева на шляху до нього і сам коміт. По-друге, кожен об'єкт стиснутий zlib. По-третє, `git gc`, а також передавання даних через `push` і `fetch` пакують об'єкти в packfile, де схожі об'єкти зберігаються як дельти — різниці від іншого об'єкта, причому Git сам обирає базу за схожістю і розміром, а не за порядком в історії. Тому сотня версій великого текстового файлу з дрібними змінами займає приблизно розмір одного файлу плюс невеликі дельти. Погано стискаються лише великі бінарні файли, особливо вже стиснуті (зображення, архіви), — для них існують Git LFS і часткові клони ([12.2-submodules-and-large-repos.md](12.2-submodules-and-large-repos.md)).

45. Легковаговий тег — лише посилання `refs/tags/<ім'я>`, що безпосередньо містить хеш коміту, як гілка, яка не рухається. Анотований тег — окремий об'єкт типу tag у базі, що містить хеш і тип цільового об'єкта, ім'я тегу, автора тегу з датою і повідомлення, а за потреби — криптографічний підпис (GPG, SSH, X.509); посилання `refs/tags/<ім'я>` вказує на цей об'єкт. Тому анотований тег зберігає, хто і коли позначив реліз і навіщо, його можна перевірити підписом (`git tag -v`), і саме анотовані теги за замовчуванням використовує `git describe` та надсилає `push --follow-tags`. Легковагові теги підходять для приватних тимчасових позначок. Технічно анотований тег можна навіть поставити на дерево чи blob, а `^{}` чи `^{commit}` «розгортає» тег до цільового об'єкта.

46. Один з розв'язків:

   ```bash
   git init -q r && cd r
   readme=$(echo "Project" | git hash-object -w --stdin)
   git update-index --add --cacheinfo 100644 "$readme" README.md
   c1=$(echo "Add README" | git commit-tree "$(git write-tree)")
   main=$(echo "run()" | git hash-object -w --stdin)
   git update-index --add --cacheinfo 100644 "$main" src/main.js
   c2=$(echo "Add main" | git commit-tree "$(git write-tree)" -p "$c1")
   git update-ref refs/heads/main "$c2"
   git checkout-index -a
   git log --format='%h %s'
   git ls-tree -r HEAD --name-only
   git status --short
   echo "status done"
   ```

   Перевірка:

   ```text
   ▶ 2edb64a Add main
   ▶ 945661c Add README
   ▶ README.md
   ▶ src/main.js
   ▶ status done
   ```

47. Один з розв'язків:

   ```bash
   objects_of() {
     git rev-list --objects "$1" | cut -d' ' -f1 | git cat-file --batch-check='%(objecttype)' | sort | uniq -c | awk '{print $2"="$1}' | tr '\n' ' '
     echo
   }
   git init -q r && cd r
   mkdir src && echo a > src/a && echo r > README && git add . && git commit -q -m one
   echo b > src/b && git add . && git commit -q -m two
   echo r2 > README && git commit -q -am three
   objects_of HEAD~2
   objects_of HEAD
   ```

   Перевірка:

   ```text
   ▶ blob=2 commit=1 tree=2
   ▶ blob=4 commit=3 tree=5
   ```

48. Один з розв'язків:

   ```bash
   git init -q r && cd r
   for i in 1 2 3; do echo "$i" > f; git add f; git commit -q -m "c$i"; done
   git reset -q --hard HEAD~2
   git log --format=%s
   tip=$(git reflog --format='%H %gs' | grep -m1 'commit: c3' | cut -d' ' -f1)
   git branch recovered "$tip"
   git log recovered --format=%s
   git fsck --unreachable 2>/dev/null | wc -l | tr -d ' '
   ```

   Перевірка:

   ```text
   ▶ c1
   ▶ c3
   ▶ c2
   ▶ c1
   ▶ 0
   ```

49. Один з розв'язків:

   ```bash
   git init -q r && cd r
   mkdir -p app/lib docs && echo m > app/main && echo l > app/lib/util && echo d > docs/guide
   git add . && git commit -q -m one
   echo l2 > app/lib/util && git commit -q -am two
   git ls-tree -r -t --format='%(path) %(objecttype) %(objectname)' HEAD | awk '{print $1, $2, substr($3, 1, 7)}'
   echo "shared with parent:"
   comm -12 <(git ls-tree -r -t --format='%(path) %(objectname)' HEAD~1 | sort) <(git ls-tree -r -t --format='%(path) %(objectname)' HEAD | sort) | cut -d' ' -f1
   ```

   Перевірка:

   ```text
   ▶ app tree 70ffb1c
   ▶ app/lib tree 35efdef
   ▶ app/lib/util blob 0d5b62c
   ▶ app/main blob 28ce6a8
   ▶ docs tree bdf6b26
   ▶ docs/guide blob 4bcfe98
   ▶ shared with parent:
   ▶ app/main
   ▶ docs
   ▶ docs/guide
   ```

50. Один з розв'язків:

   ```bash
   git init -q r && cd r
   seq 1 2000 > data.txt
   for i in $(seq 1 50); do sed -i '' "${i}s/.*/edit $i/" data.txt; git add data.txt; git commit -q -m "v$i"; done
   loose=$(git count-objects -v | awk '/^count/ {print $2}')
   loose_kb=$(git count-objects -v | awk '/^size:/ {print $2}')
   git gc -q
   packed=$(git count-objects -v | awk '/^in-pack/ {print $2}')
   pack_kb=$(git count-objects -v | awk '/^size-pack/ {print $2}')
   echo "loose objects: $loose"
   echo "packed objects: $packed"
   [ "$pack_kb" -lt "$loose_kb" ] && echo "pack is smaller"
   ```

   Перевірка:

   ```text
   ▶ loose objects: 150
   ▶ packed objects: 150
   ▶ pack is smaller
   ```
