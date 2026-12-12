# Пошук помилок і обмін змінами без сервера: bisect, патчі, bundle, archive, notes

Git — не лише журнал змін, а й інструмент розслідування. `git bisect` двійковим пошуком знаходить коміт, що зламав поведінку, навіть серед тисяч комітів — вручну або повністю автоматично зі скриптом. Друга половина нотатки — інструменти обміну змінами без спільного сервера: патчі (`format-patch`, `am`, `apply`), пакети (`bundle`) для передавання історії файлом, архіви (`archive`) для розповсюдження коду без історії, а також нотатки (`notes`), що додають метадані до комітів без зміни їхніх хешів.

Пов'язані нотатки: [04-history-and-diff.md](04-history-and-diff.md), [06.3-rebase-and-cherry-pick.md](06.3-rebase-and-cherry-pick.md), [07-remotes.md](07-remotes.md), [10-workflows-and-commits.md](10-workflows-and-commits.md), [11-hooks-attributes-config.md](11-hooks-attributes-config.md).

Кожен сценарій виконується в порожньому каталозі `/work`; час комітів фіксований.

## 1. `git bisect`: двійковий пошук поломки

Відомо, що в старій версії все працювало («good»), а в поточній — ні («bad»). Bisect перемикається на коміт посередині, ви кажете, добрий він чи поганий, і проміжок скорочується вдвічі. Для 1000 комітів потрібно ~10 перевірок.

```bash
git init -q r && cd r
for i in $(seq 1 16); do
  if [ "$i" -lt 11 ]; then echo "ok" > status; else echo "broken" > status; fi
  echo "$i" > version
  git add . && git commit -q -m "commit $i"
done
git bisect start HEAD HEAD~15 > /dev/null
steps=0
while true; do
  steps=$((steps + 1))
  if [ "$(cat status)" = "ok" ]; then out=$(git bisect good); else out=$(git bisect bad); fi
  case "$out" in *"is the first bad commit"*) break;; esac
done
echo "found after $steps steps:"
git bisect log | grep '^# first bad commit' | sed 's/\[[0-9a-f]*\]/[HASH]/'
git bisect reset > /dev/null 2>&1
git branch --show-current
```

```text
▶ found after 4 steps:
▶ # first bad commit: [HASH] commit 11
▶ main
```

| Команда | Дія |
|---|---|
| `git bisect start [bad [good…]]` | почати (можна відразу вказати межі) |
| `git bisect bad [rev]`, `good [rev]` | позначити поточний / вказаний коміт |
| `git bisect skip` | коміт неможливо перевірити (не збирається) |
| `git bisect run cmd args` | автоматично: код 0 — good, 1–124/126–127 — bad, 125 — skip, інше — зупинка |
| `git bisect start --term-old=fast --term-new=slow`, `git bisect terms` | власні назви замість good/bad (шукати не лише поломки) |
| `git bisect visualize`, `view` | показати решту кандидатів |
| `git bisect log`, `replay file` | записати / відтворити сеанс |
| `git bisect reset [rev]` | завершити й повернутися |
| `git bisect start --first-parent` | розглядати лише коміти головної лінії (злиття PR) |
| `git bisect start -- path` | лише коміти, що змінювали шлях |

### `bisect run`

Найкращий спосіб — скрипт, що відтворює помилку. Bisect виконає його на кожному кроці сам.

```bash
git init -q r && cd r
printf 'add() { echo $(($1 + $2)); }\n' > calc.sh
git add . && git commit -q -m "Add calc"
for i in 1 2 3 4 5; do echo "step $i" > "doc$i"; git add .; git commit -q -m "Docs $i"; done
printf 'add() { echo $(($1 - $2)); }\n' > calc.sh && git commit -q -am "Refactor calc"
for i in 6 7 8; do echo "step $i" > "doc$i"; git add .; git commit -q -m "Docs $i"; done
cat > ../test.sh <<'SH'
. ./calc.sh
[ "$(add 2 3)" = 5 ]
SH
git bisect start HEAD HEAD~9 > /dev/null
git bisect run sh ../test.sh > /dev/null 2>&1
git log -1 --format=%s refs/bisect/bad
git bisect log | grep -c '^git bisect bad'
git bisect reset > /dev/null 2>&1
```

```text
▶ Refactor calc
▶ 1
```

Скрипт має лежати поза робочим деревом (або бути відстежуваним у кожній версії), інакше він зникатиме при перемиканні комітів.

### `skip` і власні терміни

```bash
git init -q r && cd r
for i in 1 2 3 4 5 6 7 8; do
  echo "$i" > n
  if [ $i -ge 5 ]; then echo slow > perf; else echo fast > perf; fi
  git add . && git commit -q -m "c$i"
done
git bisect start --term-old=fast --term-new=slow > /dev/null
git bisect slow HEAD > /dev/null
git bisect fast HEAD~7 > /dev/null
git bisect run sh -c '[ "$(cat n)" = 4 ] && exit 125; [ "$(cat perf)" = fast ]' > /dev/null 2>&1
git log -1 --format=%s refs/bisect/slow
git bisect log | grep -c '^git bisect skip'
git bisect reset > /dev/null 2>&1
```

```text
▶ c5
▶ 1
```

## 2. Патчі: `format-patch`, `am`, `apply`

Патч-файли — спосіб надіслати коміти поштою чи прикріпити до задачі. Так досі працюють ядро Linux, Git і багато інших проєктів.

| Команда | Дія |
|---|---|
| `git format-patch -N` / `rev-range` | по файлу `.patch` на кожен коміт (у форматі листа) |
| `git format-patch --cover-letter -o dir/ main..` | серія з вступним листом |
| `git format-patch --stdout` | у стандартний вихід |
| `git am file…` | застосувати як коміти (зберігає автора, дату, повідомлення) |
| `git am -3` | з тристороннім злиттям при розбіжностях |
| `git am --continue`, `--skip`, `--abort` | після конфлікту |
| `git diff > x.patch` | простий diff без метаданих |
| `git apply x.patch` | застосувати diff до робочого дерева (без коміту) |
| `git apply --check`, `--stat`, `-R`, `--index`, `-3` | перевірити / статистика / навпаки / в індекс / злиття |
| `git send-email` | надіслати серію листами |

```bash
git init -q upstream && cd upstream
echo "hello" > greeting && git add . && git commit -q -m "Initial"
cd .. && git clone -q upstream contributor && cd contributor
echo "hello, world" > greeting
GIT_AUTHOR_NAME="Maria Koval" GIT_AUTHOR_EMAIL="maria@example.com" git commit -q -am "Greet the world" -m "Make the greeting friendlier."
git format-patch -q -1 -o ../outbox
ls ../outbox
sed -n '2p;4p' ../outbox/*.patch
cd ../upstream
git am -q ../outbox/*.patch
git log -1 --format='%an | %s | %b'
cat greeting
```

```text
▶ 0001-Greet-the-world.patch
▶ From: Maria Koval <maria@example.com>
▶ Subject: [PATCH] Greet the world
▶ Maria Koval | Greet the world | Make the greeting friendlier.
▶
▶ hello, world
```

`git am` зберігає автора з патча, а комітером стає той, хто застосував, — так в історії видно і автора, і мейнтейнера.

```bash
git init -q r && cd r
printf '%s\n' a b c > f && git add f && git commit -q -m base
printf '%s\n' a B c > f
git diff > ../change.patch
git restore f
git apply --stat ../change.patch
git apply --check ../change.patch && echo "applies cleanly"
git apply ../change.patch
git status --short
git apply -R ../change.patch
git status --short
echo "reverted"
```

```text
▶  f |    2 +-
▶  1 file changed, 1 insertion(+), 1 deletion(-)
▶ applies cleanly
▶  M f
▶ reverted
```

| | `git apply` | `git am` |
|---|---|---|
| вхід | будь-який diff | лист з `format-patch` (або mbox) |
| результат | зміни в робочому дереві (з `--index` — і в індексі) | коміти |
| метадані | немає | автор, дата, повідомлення |

## 3. `git bundle`: історія в одному файлі

Пакет (bundle) — файл, що містить об'єкти й посилання, і з яким можна працювати як з віддаленим репозиторієм: клонувати, отримувати зміни. Корисно для ізольованих мереж, передавання на носії, резервних копій.

```bash
git init -q src && cd src
for i in 1 2 3; do git commit -q --allow-empty -m "c$i"; done
git tag v1
git bundle create -q ../full.bundle --all
git bundle verify -q ../full.bundle && echo "bundle ok"
git bundle list-heads ../full.bundle | awk '{print $2}'
cd .. && git clone -q full.bundle copy
git -C copy log --format=%s | tr '\n' ' '; echo
cd src && git commit -q --allow-empty -m c4
git bundle create -q ../incremental.bundle v1..main
cd ../copy && git pull -q ../incremental.bundle main
git log --format=%s | tr '\n' ' '; echo
```

```text
▶ ../full.bundle is okay
▶ bundle ok
▶ refs/heads/main
▶ refs/tags/v1
▶ HEAD
▶ c3 c2 c1
▶ c4 c3 c2 c1
```

Інкрементальний пакет (`v1..main`) містить лише нові коміти; одержувач повинен уже мати передумову (`v1`), інакше `verify` повідомить про відсутні коміти.

## 4. `git archive`: код без історії

`git archive` створює tar/zip з дерева будь-якого коміту — для релізних архівів, розгортання, передавання коду. Невідстежувані файли і `.git` не потрапляють.

```bash
git init -q r && cd r
mkdir src && echo "code" > src/app.js && echo "secret notes" > TODO.local && echo "readme" > README
printf 'TODO.local export-ignore\n.gitattributes export-ignore\n' > .gitattributes
git add . && git commit -q -m "Release"
git tag v1.0
echo "untracked" > scratch
git archive --format=tar --prefix=app-1.0/ v1.0 | tar -t
git archive --format=zip -o ../app.zip v1.0 src
unzip -l ../app.zip | awk 'NR > 3 && $4 != "" {print $4}' | grep -v -- '----'
```

```text
▶ app-1.0/
▶ app-1.0/README
▶ app-1.0/src/
▶ app-1.0/src/app.js
▶ src/
▶ src/app.js
```

Атрибут `export-ignore` у `.gitattributes` виключає файли з архіву, а `export-subst` підставляє в них метадані (наприклад, `$Format:%H$` → хеш коміту) — ([11-hooks-attributes-config.md](11-hooks-attributes-config.md)).

## 5. `git notes`: метадані без зміни комітів

Нотатки прикріплюються до коміту, не змінюючи його хешу: результати перевірок, посилання на тикети, позначки рев'ю. Зберігаються в `refs/notes/commits` (або іншому просторі).

```bash
git init -q r && cd r
git commit -q --allow-empty -m "Add feature"
before=$(git rev-parse HEAD)
git notes add -m "Reviewed-by: Maria"
git notes append -m "CI: passed"
[ "$before" = "$(git rev-parse HEAD)" ] && echo "hash unchanged"
git log -1 --format='%s%n%N'
git notes --ref=perf add -m "p95: 120ms"
git log -1 --notes=perf --format='%N'
git notes list | wc -l | tr -d ' '
```

```text
▶ hash unchanged
▶ Add feature
▶ Reviewed-by: Maria
▶
▶ CI: passed
▶
▶ p95: 120ms
▶
▶ 1
```

Нотатки не надсилаються й не отримуються за замовчуванням: потрібно `git push origin refs/notes/*` і refspec `+refs/notes/*:refs/notes/*` для fetch.

## Кілька способів зрозуміти

**1. Bisect як гра «більше-менше».** Загадано коміт; кожна відповідь «добре/погано» відкидає половину кандидатів. Тому важливо, щоб кожен коміт збирався і тест був надійним: одна неправильна відповідь веде в хибний бік.

**2. Bisect як питання до графа.** «Знайти перший коміт, де властивість змінилася з old на new» — пошук межі на DAG. Терміни `good/bad` — лише окремий випадок; через `terms` можна знайти, коли стало повільно, коли з'явився файл, коли зникло попередження.

**3. Патчі як листи.** `format-patch` перетворює коміт на лист з темою, автором і diff; `am` («apply mailbox») — назад у коміт. Так історія може подорожувати будь-яким каналом, де пройде текст.

**4. Bundle і archive як «пакування».** Bundle — репозиторій у файлі (з історією, можна fetch), archive — знімок без історії (для користувачів, а не розробників). Нотатки — наліпки на коміти, які можна знімати й додавати, не чіпаючи самих комітів.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| нестабільний тест у `bisect run` | знайдено не той коміт | надійний відтворювач, повтор перевірки |
| коміти, що не збираються | хибні «bad» | `git bisect skip` або код 125 у скрипті |
| тест-скрипт у робочому дереві | зникає на старих комітах | скрипт поза репозиторієм |
| забули `git bisect reset` | залишилися в detached HEAD | `git bisect reset` |
| `git apply` замість `git am` для `format-patch` | втрачено автора й повідомлення | `git am` |
| патч не застосовується | контекст змінився | `git am -3`, `git apply -3` |
| інкрементальний bundle без передумов | помилка про відсутні коміти | спершу повний пакет або спільна база |
| секрети в `git archive` | потрапили в публічний архів | `export-ignore`, не комітити секрети |
| нотатки «зникли» в іншому клоні | `refs/notes` не синхронізуються | явний push/fetch нотаток |

## Шпаргалка

```bash
git bisect start BAD GOOD; good|bad|skip; run ./test.sh (0 good, 125 skip, 1..127 bad); reset; log; terms
git bisect start --first-parent; git bisect start BAD GOOD -- path
git format-patch -N|range [-o dir] [--cover-letter] [--stdout]; git am [-3] *.patch; --continue|--abort
git diff > x.patch; git apply [--check|--stat|-R|--index|-3] x.patch
git bundle create file --all | A..B; git bundle verify file; git clone file; git pull file main
git archive --format=tar|zip --prefix=dir/ -o out rev [path]; .gitattributes export-ignore
git notes add|append|show|remove -m msg [rev]; --ref=name; git push origin refs/notes/*
```

## Задачі для закріплення

У задачах кожен сценарій виконується в порожньому каталозі `/work`; час комітів фіксований.

### Рівень 1. Bisect вручну

**1.** Що виведе сценарій?

```bash
git init -q r && cd r
for i in $(seq 1 8); do echo "$i" > n; git add n; git commit -q -m "c$i"; done
git bisect start HEAD HEAD~7 > /dev/null
git log -1 --format=%s
git bisect good > /dev/null
git log -1 --format=%s
git bisect reset > /dev/null 2>&1
```

**2.** Що виведе сценарій?

```bash
git init -q r && cd r
for i in $(seq 1 8); do echo "$i" > n; git add n; git commit -q -m "c$i"; done
git bisect start HEAD HEAD~7 > /dev/null
git bisect bad > /dev/null
git log -1 --format=%s
git bisect bad > /dev/null
git log -1 --format=%s
git bisect bad | grep -o 'is the first bad commit'
git bisect reset > /dev/null 2>&1
```

**3.** Що виведе сценарій?

```bash
git init -q r && cd r
for i in $(seq 1 4); do git commit -q --allow-empty -m "c$i"; done
git bisect start > /dev/null
git bisect bad
git bisect good HEAD~3 | grep -o 'Bisecting: [0-9]* revision.* left to test after this'
git bisect reset > /dev/null 2>&1
git branch --show-current
```

**4.** Що виведе сценарій?

```bash
git init -q r && cd r
for i in $(seq 1 6); do git commit -q --allow-empty -m "c$i"; done
git bisect start HEAD HEAD~5 > /dev/null
git bisect log | grep -v '^#'
git bisect reset > /dev/null 2>&1
git bisect log 2>&1 | head -1
```

**5.** Що виведе сценарій?

```bash
git init -q r && cd r
for i in $(seq 1 5); do git commit -q --allow-empty -m "c$i"; done
git bisect start HEAD HEAD~4 > /dev/null
git status | head -1 | sed 's/[0-9a-f]\{7\}/HASH/'
git bisect reset HEAD~2 > /dev/null 2>&1
git log -1 --format=%s
git status | head -1 | sed 's/[0-9a-f]\{7\}/HASH/'
```

### Рівень 2. bisect run

**6.** Що виведе сценарій?

```bash
git init -q r && cd r
for i in $(seq 1 20); do echo "$i" > n; git add n; git commit -q -m "c$i"; done
git bisect start HEAD HEAD~19 > /dev/null
git bisect run sh -c '[ "$(cat n)" -lt 13 ]' 2>&1 | grep -o 'is the first bad commit'
git log -1 --format=%s refs/bisect/bad
git bisect reset > /dev/null 2>&1
```

**7.** Що виведе сценарій?

```bash
git init -q r && cd r
for i in $(seq 1 10); do echo "$i" > n; git add n; git commit -q -m "c$i"; done
git bisect start HEAD HEAD~9 > /dev/null
git bisect run sh -c 'n=$(cat n); [ $n -ge 4 ] && [ $n -le 6 ] && exit 125; [ $n -lt 5 ]' 2>&1 | grep -E 'first bad commit|could be any of' | head -1
git bisect reset > /dev/null 2>&1
```

**8.** Що виведе сценарій?

```bash
git init -q r && cd r
for i in $(seq 1 6); do echo "$i" > n; git add n; git commit -q -m "c$i"; done
git bisect start HEAD HEAD~5 > /dev/null
git bisect run sh -c 'exit 200' 2>&1 | grep -o 'bisect run failed' | head -1
git bisect reset > /dev/null 2>&1
```

**9.** Що виведе сценарій?

```bash
git init -q r && cd r
for i in $(seq 1 6); do echo "$i" > n; git add n; git commit -q -m "c$i"; done
git bisect start HEAD HEAD~5 > /dev/null
git bisect run sh -c 'true' 2>&1 | grep -oE 'is the first bad commit|bisect run (failed|success)|good|bad' | head -1
git log -1 --format=%s refs/bisect/bad 2>/dev/null
git bisect reset > /dev/null 2>&1
```

**10.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 0 > base && git add . && git commit -q -m base
git switch -q -c feature
echo ok > state && git add . && git commit -q -m "f1"
echo broken > state && git commit -q -am "f2 breaks"
echo broken2 > state && git commit -q -am "f3"
git switch -q main && git commit -q --allow-empty -m "m1"
git merge -q --no-ff --no-edit feature
git commit -q --allow-empty -m "m2"
git bisect start --first-parent HEAD HEAD~2 > /dev/null
git bisect run sh -c '! grep -q broken state 2>/dev/null' > /dev/null 2>&1
git log -1 --format=%s refs/bisect/bad
git bisect reset > /dev/null 2>&1
```

**11.** Що виведе сценарій?

```bash
git init -q r && cd r
for i in $(seq 1 8); do
  echo "$i" > "f$i"
  [ "$i" -eq 3 ] && echo "x" > lib
  [ "$i" -eq 6 ] && echo "y" > lib
  git add . && git commit -q -m "c$i"
done
git bisect start HEAD HEAD~7 -- lib > /dev/null
git bisect run sh -c '[ "$(cat lib 2>/dev/null)" != y ]' > /dev/null 2>&1
git log -1 --format=%s refs/bisect/bad
git bisect log | grep -c '^git bisect \(good\|bad\)'
git bisect reset > /dev/null 2>&1
```

**12.** Що виведе сценарій?

```bash
git init -q r && cd r
for i in $(seq 1 6); do echo "$i" > n; git add n; git commit -q -m "c$i"; done
git bisect start HEAD HEAD~5 > /dev/null
git bisect skip > /dev/null
git log -1 --format=%s
git bisect skip main~4 > /dev/null 2>&1
git bisect log | grep -c '^git bisect skip'
git bisect reset > /dev/null 2>&1
```

**13.** Що виведе сценарій?

```bash
git init -q r && cd r
for i in $(seq 1 8); do echo "$i" > n; git add n; git commit -q -m "c$i"; done
git bisect start HEAD HEAD~7 > /dev/null
git bisect visualize --format=%s | tr '\n' ' '; echo
git bisect good > /dev/null
git bisect view --format=%s | tr '\n' ' '; echo
git bisect reset > /dev/null 2>&1
```

### Рівень 3. Терміни і replay

**14.** Що виведе сценарій?

```bash
git init -q r && cd r
for i in $(seq 1 6); do echo "$i" > n; [ $i -eq 4 ] && echo "deprecated()" > api; git add .; git commit -q -m "c$i"; done
git bisect start --term-old=absent --term-new=present HEAD HEAD~5 > /dev/null
git bisect terms | head -1
git bisect run sh -c '[ ! -f api ]' 2>&1 | grep -o 'is the first present commit'
git log -1 --format=%s refs/bisect/present
git bisect reset > /dev/null 2>&1
```

**15.** Що виведе сценарій?

```bash
git init -q r && cd r
for i in $(seq 1 8); do echo "$i" > n; git add n; git commit -q -m "c$i"; done
git bisect start HEAD HEAD~7 > /dev/null
git bisect good > /dev/null
git bisect bad > /dev/null
git bisect log > ../session.log
git bisect reset > /dev/null 2>&1
git bisect replay ../session.log > /dev/null
git log -1 --format=%s
git bisect reset > /dev/null 2>&1
```

**16.** Що виведе сценарій?

```bash
git init -q r && cd r
for i in $(seq 1 4); do git commit -q --allow-empty -m "c$i"; done
git bisect start HEAD HEAD~3 > /dev/null
git for-each-ref --format='%(refname)' refs/bisect | sed 's/-[0-9a-f]*$/-HASH/'
git bisect reset > /dev/null 2>&1
git for-each-ref refs/bisect | wc -l | tr -d ' '
```

### Рівень 4. format-patch і am

**17.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m base
for m in "Add parser" "Fix: handle empty input" "Docs for parser"; do echo "$m" > "$(echo $m | tr -dc a-z | cut -c1-6)"; git add .; git commit -q -m "$m"; done
git format-patch -q -3 -o ../out
ls ../out
```

**18.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m base
echo x > x && git add . && git commit -q -m "Add x"
git format-patch -1 --stdout | grep -E '^(From:|Subject:)'
git format-patch -1 --stdout --subject-prefix="PATCH v2" | grep '^Subject:'
git format-patch -2 --stdout --cover-letter | grep '^Subject:' | head -1
```

**19.** Що виведе сценарій?

```bash
git init -q a && cd a
echo base > f && git add . && git commit -q -m base
cd .. && git clone -q a b && cd b
echo change > f && GIT_AUTHOR_NAME="Contributor" git commit -q -am "Contributor change"
git format-patch -q -1 -o ../p
cd ../a
git am -q ../p/*.patch
git log -1 --format='%an / %cn / %s'
```

**20.** Що виведе сценарій?

```bash
git init -q a && cd a
echo base > f && git add . && git commit -q -m base
cd .. && git clone -q a b && cd b
echo theirs > f && git commit -q -am "Their change"
git format-patch -q -1 -o ../p
cd ../a && echo ours > f && git commit -q -am "Our change"
git am ../p/*.patch 2>&1 | grep -oE 'patch failed|Patch failed at [0-9]+' | head -1
git am --abort
git log -1 --format=%s
```

**21.** Що виведе сценарій?

```bash
git init -q a && cd a
printf '%s\n' 1 2 3 4 5 6 7 8 > f && git add . && git commit -q -m base
cd .. && git clone -q a b && cd b
sed -i '' 's/^7$/seven/' f && git commit -q -am "Rename 7"
git format-patch -q -1 -o ../p
cd ../a && sed -i '' 's/^1$/one/' f && printf '0\n' | cat - f > f.new && mv f.new f && git commit -q -am "Shift lines"
git am -q ../p/*.patch && echo "applied with offset"
grep -c seven f
```

**22.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m base
for i in 1 2 3; do echo "$i" > "f$i"; git add .; git commit -q -m "c$i"; done
git format-patch -q main~2..main -o ../series
ls ../series | wc -l | tr -d ' '
git reset -q --hard HEAD~3
git am -q ../series/*.patch
git log --format=%s | tr '\n' ' '; echo
```

**23.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m base
echo a > a && git add a && git commit -q -m "Add a"
git format-patch -1 --stdout > ../a.patch
git reset -q --hard HEAD~1
git apply ../a.patch
git log --format=%s | head -1
git status --short
git reset -q --hard && git clean -qfd
git am -q ../a.patch
git log --format=%s | head -1
```

**24.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m base
echo a > a && git add a && git commit -q -m "Add a" -m "Long description."
git format-patch -1 --stdout > ../p
git reset -q --hard HEAD~1
git am -q -s ../p
git log -1 --format=%B | sed '/^$/d'
```

### Рівень 5. apply

**25.** Що виведе сценарій?

```bash
git init -q r && cd r
printf '%s\n' a b c > f && git add . && git commit -q -m base
printf '%s\n' a b c d > f
git diff > ../p.diff
git restore f
git apply ../p.diff
git status --short
git restore f
git apply --index ../p.diff
git status --short
```

**26.** Що виведе сценарій?

```bash
git init -q r && cd r
printf '%s\n' a b c > f && git add . && git commit -q -m base
printf '%s\n' a X c > f
git diff > ../p.diff
git restore f
printf '%s\n' a Y c > f
git apply --check ../p.diff 2>&1 | head -1
git apply ../p.diff 2>/dev/null || echo "not applied"
cat f | tr '\n' ' '; echo
```

**27.** Що виведе сценарій?

```bash
git init -q r && cd r
echo a > keep && echo b > rm-me && git add . && git commit -q -m base
git rm -q rm-me && echo new > added && git add added
git diff --cached > ../p.diff
git reset -q --hard
git apply --stat ../p.diff | sed 's/ *$//'
git apply --summary ../p.diff
```

**28.** Що виведе сценарій?

```bash
git init -q r && cd r
printf 'one\ntwo\n' > f && git add . && git commit -q -m base
printf 'one\nTWO\n' > f && git commit -q -am change
git diff HEAD~1 > ../fwd.diff
git apply -R ../fwd.diff
cat f | tr '\n' ' '; echo
git apply -R ../fwd.diff 2>&1 | head -1 | cut -d: -f1
```

**29.** Що виведе сценарій?

```bash
mkdir plain && cd plain
printf 'x\ny\n' > f
cp f f.orig && printf 'x\nY\n' > f
git diff --no-index f.orig f > ../p.diff
cp f.orig f
git apply ../p.diff
sed -n '1p' ../p.diff
cat f f.orig | tr '\n' ' '; echo
```

### Рівень 6. bundle

**30.** Що виведе сценарій?

```bash
git init -q src && cd src
for i in 1 2 3; do git commit -q --allow-empty -m "c$i"; done
git switch -q -c dev && git commit -q --allow-empty -m d1
git bundle create -q ../all.bundle --all
git bundle list-heads ../all.bundle | awk '{print $2}'
git bundle create -q ../main.bundle main
git bundle list-heads ../main.bundle | awk '{print $2}'
```

**31.** Що виведе сценарій?

```bash
git init -q src && cd src
for i in 1 2 3; do git commit -q --allow-empty -m "c$i"; done
git bundle create -q ../inc.bundle HEAD~1..main
cd .. && git init -q empty && cd empty
git bundle verify ../inc.bundle 2>&1 | grep -oE 'requires|lacks|missing' | head -1
cd ../src && git bundle verify -q ../inc.bundle && echo "ok in src"
```

**32.** Що виведе сценарій?

```bash
git init -q src && cd src
git commit -q --allow-empty -m c1 && git tag base
cd .. && git clone -q src dst
cd src && git commit -q --allow-empty -m c2 && git commit -q --allow-empty -m c3
git bundle create -q ../upd.bundle base..main
cd ../dst
git fetch -q ../upd.bundle main:refs/remotes/bundle/main
git log --format=%s bundle/main | tr '\n' ' '; echo
git merge -q --ff-only bundle/main && git log -1 --format=%s
```

### Рівень 7. archive

**33.** Що виведе сценарій?

```bash
git init -q r && cd r
mkdir src && echo a > src/a && echo b > b && git add . && git commit -q -m one
echo untracked > c
git archive HEAD | tar -t | sort
git archive --prefix=proj/ HEAD src | tar -t
```

**34.** Що виведе сценарій?

```bash
git init -q r && cd r
echo code > app && echo dev > dev-notes && mkdir tests && echo t > tests/t
printf 'dev-notes export-ignore\ntests/ export-ignore\n' > .gitattributes
git add . && git commit -q -m one
git archive HEAD | tar -t | sort | tr '\n' ' '; echo
```

**35.** Що виведе сценарій?

```bash
git init -q r && cd r
echo 'version: $Format:%h$ ($Format:%s$)' > VERSION
echo 'VERSION export-subst' > .gitattributes
git add . && git commit -q -m "Release 2"
git archive HEAD VERSION | tar -xO VERSION | sed 's/[0-9a-f]\{7\}/HASH/'
cat VERSION
```

**36.** Що виведе сценарій?

```bash
git init -q r && cd r
echo v1 > f && git add . && git commit -q -m one && git tag v1
echo v2 > f && git commit -q -am two
git archive v1 | tar -xO f
git archive HEAD~1 f | tar -xO f
git archive --format=zip HEAD > ../a.zip && unzip -p ../a.zip f
```

### Рівень 8. notes

**37.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m "Feature"
git notes add -m "first note"
git notes add -m "second" 2>&1 | head -1 | cut -d. -f1
git notes add -f -m "replaced" 2>/dev/null
git notes show
```

**38.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m one
git commit -q --allow-empty -m two
git notes add -m "on one" HEAD~1
git log --format='%s: %N' | sed '/^$/d'
git log -1 HEAD~1 | grep -A1 '^Notes:' | sed 's/^ *//'
git log -1 --no-notes HEAD~1 | grep -c '^Notes:'
```

**39.** Що виведе сценарій?

```bash
git init -q --bare server.git
git clone -q server.git a 2>/dev/null && cd a
git commit -q --allow-empty -m one && git push -q origin main
git notes add -m "QA passed"
git push -q origin main
git ls-remote origin | grep -c notes
git push -q origin 'refs/notes/*'
git ls-remote origin | awk '{print $2}' | grep notes
```

**40.** Що виведе сценарій?

```bash
git init -q r && cd r
git commit -q --allow-empty -m one
git notes add -m "keep me"
git -c notes.rewriteRef=refs/notes/commits commit -q --amend --allow-empty -m "amended with rewrite"
git notes show
git commit -q --amend --allow-empty -m "amended without"
git notes show 2>&1 | head -1 | cut -c1-24
```

### Рівень 9. Питання

**41.** Чому bisect знаходить коміт за логарифмічну кількість кроків і що потрібно для його надійної роботи?

**42.** Як написати скрипт для `git bisect run` і що означають коди виходу?

**43.** Чим `git format-patch` + `git am` відрізняються від `git diff` + `git apply`?

**44.** Коли використовувати `git bundle`, а коли `git archive`?

**45.** Що таке git notes і чому вони не змінюють хеш коміту?

### Рівень 10. Практика

**46.** Напишіть повний сценарій розслідування регресії: репозиторій з 30 комітами, де в одному змінюється функція `price()` так, що вона повертає неправильне значення; скрипт-тест поза репозиторієм; `bisect run`; виведіть тему знайденого коміту і змінений рядок.

**47.** Змоделюйте внесок через патчі: контриб'ютор у своєму клоні робить два коміти, створює серію з cover letter, мейнтейнер застосовує лише патчі (без cover letter) і перевіряє авторство.

**48.** Передайте історію в «ізольовану мережу» двома пакетами: спершу повний пакет, потім інкрементальний з трьома новими комітами. На стороні одержувача клонуйте з першого і оновіться з другого, перевіривши результат.

**49.** Створіть релізний архів `app-1.2.0.tar` з тегу: з префіксом каталогу, без тестів і службових файлів, з файлом `VERSION`, у який підставлено скорочений хеш коміту і тему. Виведіть вміст архіву і `VERSION`.

**50.** Використайте нотатки для журналу розгортань: позначте три коміти нотатками в окремому просторі `deploy` («deployed to staging», «deployed to prod»), а потім виведіть історію з цими нотатками і знайдіть коміт, що зараз у production.

### Відповіді

1. Результат:

   ```text
   ▶ c4
   ▶ c6
   ```

2. Результат:

   ```text
   ▶ c3
   ▶ c2
   ▶ is the first bad commit
   ```

3. Результат:

   ```text
   ▶ status: waiting for good commit(s), bad commit known
   ▶ Bisecting: 0 revisions left to test after this
   ▶ main
   ```

4. Результат:

   ```text
   ▶ git bisect start 'HEAD' 'HEAD~5'
   ▶ error: We are not bisecting.
   ```

5. Результат:

   ```text
   ▶ HEAD detached at HASH
   ▶ c1
   ▶ HEAD detached at HASH
   ```

6. Результат:

   ```text
   ▶ is the first bad commit
   ▶ c13
   ```

7. `▶ The first bad commit could be any of:`

8. `▶ bisect run failed`

9. Результат:

   ```text
   ▶ is the first bad commit
   ▶ c6
   ```

10. `▶ Merge branch 'feature'`

11. Результат:

   ```text
   ▶ c6
   ▶ 2
   ```

12. Результат:

   ```text
   ▶ c4
   ▶ 2
   ```

13. Результат:

   ```text
   ▶ c8 c7 c6 c5 c4 c3 c2
   ▶ c8 c7 c6 c5
   ```

14. Результат:

   ```text
   ▶ Your current terms are absent for the old state
   ▶ is the first present commit
   ▶ c4
   ```

15. `▶ c5`

16. Результат:

   ```text
   ▶ refs/bisect/bad
   ▶ refs/bisect/good-HASH
   ▶ 0
   ```

17. Результат:

   ```text
   ▶ 0001-Add-parser.patch
   ▶ 0002-Fix-handle-empty-input.patch
   ▶ 0003-Docs-for-parser.patch
   ```

18. Результат:

   ```text
   ▶ From: Alex Dev <alex@example.com>
   ▶ Subject: [PATCH] Add x
   ▶ Subject: [PATCH v2] Add x
   ▶ Subject: [PATCH 0/2] *** SUBJECT HERE ***
   ```

19. `▶ Contributor / Alex Dev / Contributor change`

20. Результат:

   ```text
   ▶ patch failed
   ▶ Our change
   ```

21. Результат:

   ```text
   ▶ applied with offset
   ▶ 1
   ```

22. Результат:

   ```text
   ▶ 2
   ▶ c3 c2 base
   ```

23. Результат:

   ```text
   ▶ base
   ▶ ?? a
   ▶ Add a
   ```

24. Результат:

   ```text
   ▶ Add a
   ▶ Long description.
   ▶ Signed-off-by: Alex Dev <alex@example.com>
   ```

25. Результат:

   ```text
   ▶  M f
   ▶ M  f
   ```

26. Результат:

   ```text
   ▶ error: patch failed: f:1
   ▶ not applied
   ▶ a Y c
   ```

27. Результат:

   ```text
   ▶  added |    1 +
   ▶  rm-me |    1 -
   ▶  2 files changed, 1 insertion(+), 1 deletion(-)
   ▶  create mode 100644 added
   ▶  delete mode 100644 rm-me
   ```

28. Результат:

   ```text
   ▶ one two
   ▶ error
   ```

29. Результат:

   ```text
   ▶ diff --git a/f.orig b/f
   ▶ cat: f.orig: No such file or directory
   ▶ x Y
   ```

30. Результат:

   ```text
   ▶ refs/heads/dev
   ▶ refs/heads/main
   ▶ HEAD
   ▶ refs/heads/main
   ```

31. Результат:

   ```text
   ▶ lacks
   ▶ ../inc.bundle is okay
   ▶ ok in src
   ```

32. Результат:

   ```text
   ▶ c3 c2 c1
   ▶ c3
   ```

33. Результат:

   ```text
   ▶ b
   ▶ src/
   ▶ src/a
   ▶ proj/
   ▶ proj/src/
   ▶ proj/src/a
   ```

34. `▶ .gitattributes app`

35. Результат:

   ```text
   ▶ version: HASH (Release 2)
   ▶ version: $Format:%h$ ($Format:%s$)
   ```

36. Результат:

   ```text
   ▶ v1
   ▶ v1
   ▶ v2
   ```

37. Результат:

   ```text
   ▶ error: Cannot add notes
   ▶ replaced
   ```

38. Результат:

   ```text
   ▶ two:
   ▶ one: on one
   ▶ Notes:
   ▶ on one
   ▶ 0
   ```

39. Результат:

   ```text
   ▶ 0
   ▶ refs/notes/commits
   ```

40. Результат:

   ```text
   ▶ keep me
   ▶ error: no note found for
   ```

41. Bisect виконує двійковий пошук межі між «добрими» і «поганими» комітами: на кожному кроці він обирає коміт, який ділить решту кандидатів приблизно навпіл з урахуванням структури графа, і після відповіді відкидає половину. Тому для N комітів потрібно близько log2(N) перевірок: для 1000 комітів — близько десяти, для мільйона — двадцять. Надійність залежить від кількох умов. Властивість має бути монотонною: після появи поломки вона не повинна зникати й з'являтися знову, інакше bisect знайде одну з меж, а не першу. Перевірка має бути детермінованою: нестабільний тест дає хибну відповідь, і пошук піде не в ту половину. Кожен коміт бажано має збиратися — для тих, що не збираються, використовують `skip` або код 125 у скрипті, але багато пропусків роблять результат неоднозначним. Атомарні коміти з осмисленими змінами дають точний результат: якщо знайдено величезний коміт «merge all the things», користь мала. Для історії зі злиттями корисний `--first-parent`, щоб спершу знайти PR, а потім шукати всередині.

42. Скрипт має відтворювати проблему в поточному стані робочого дерева і повертати код: 0 — коміт добрий (old), від 1 до 127, крім 125, — поганий (new), 125 — коміт неможливо перевірити, і його слід пропустити, а коди понад 127 (наприклад, від сигналу чи збою самого скрипта) зупиняють bisect з помилкою. Типово скрипт спершу збирає проєкт і, якщо збірка не вдалася, виходить з кодом 125, потім запускає конкретний тест чи команду, що виявляє помилку. Скрипт краще тримати поза репозиторієм або передавати як команду, бо в старих комітах його може не бути і він зникне при перемиканні. Він має бути швидким і детермінованим, не залежати від незакомічених змін, не змінювати відстежувані файли або прибирати за собою (інакше наступне перемикання може відмовити). Після завершення bisect друкує перший поганий коміт, `git bisect log` зберігає сеанс, а `git bisect reset` повертає на початкову гілку.

43. `git diff` створює чистий diff між станами без жодної інформації про коміт, а `git apply` застосовує його до робочого дерева (з `--index` — і до індексу), не створюючи коміту; автора, дату і повідомлення доводиться вказувати вручну. Ця пара підходить для швидкого обміну змінами, що ще не закомічені, для застосування diff з інших інструментів і для часткових змін. `git format-patch` перетворює кожен коміт на окремий файл у форматі листа: з полями From (автор), Date, Subject (тема коміту з префіксом `[PATCH n/m]`), тілом повідомлення, статистикою і самим diff; `git am` (apply mailbox) читає ці листи і створює з них коміти, зберігаючи автора, дату і повідомлення, а комітером записує того, хто застосовує. Тому `format-patch`/`am` використовують для передавання комітів між репозиторіями без спільного сервера, рев'ю через пошту (ядро Linux, сам Git), прикріплення серій до задач. `am -3` дозволяє тристороннє злиття, якщо контекст змінився, а конфлікти розв'язуються з `--continue`, `--skip`, `--abort`.

44. `git bundle` упаковує в один файл об'єкти і посилання, тобто фактично частину репозиторію з історією. З пакетом працюють як з віддаленим репозиторієм: його можна клонувати, з нього можна виконувати fetch і pull, перевіряти `verify` і переглядати `list-heads`. Інкрементальні пакети (`base..main`) містять лише нові коміти й вимагають, щоб одержувач уже мав базу. Це рішення для ізольованих мереж без доступу до сервера, передавання історії на носіях, офлайн-резервних копій, а також для передавання гілки колезі без спільного remote. `git archive` створює tar чи zip зі знімка одного дерева — коміту, тегу чи підкаталогу — без каталогу `.git` і без історії; невідстежувані файли не потрапляють, `export-ignore` виключає службові файли, `export-subst` вставляє версію. Він призначений для кінцевих користувачів і систем розгортання: релізні архіви вихідного коду, завантаження в середовище збірки, передавання коду без історії. Коротко: розробникам, яким потрібна історія, — bundle; споживачам коду — archive.

45. Нотатки — це окремі об'єкти, прив'язані до комітів через спеціальне посилання (за замовчуванням `refs/notes/commits`), яке вказує на звичайний коміт з деревом, де імена файлів — хеші анотованих об'єктів, а вміст — текст нотатки. Сам коміт при цьому не змінюється, отже його хеш, підпис і все, що від нього залежить, залишаються незмінними. Через це нотатки зручні для метаданих, що з'являються після створення коміту: результатів CI, позначок рев'ю, посилань на тикети, результатів вимірювань, інформації про розгортання. `git log` показує нотатки з простору за замовчуванням, інші простори вмикаються через `--notes=name` або `notes.displayRef`. Нотатки мають і обмеження: вони не передаються push і fetch автоматично — потрібні явні refspec `refs/notes/*`; при переписуванні комітів (amend, rebase) вони не переносяться, якщо не налаштовано `notes.rewriteRef`; і хостинги здебільшого їх не показують. Тому для важливих даних, які мають бути в історії, краще трейлери в повідомленні коміту.

46. Один з розв'язків:

   ```bash
   git init -q shop && cd shop
   printf 'price() { echo $(( $1 * 100 )); }\n' > price.sh
   git add . && git commit -q -m "Add price"
   for i in $(seq 2 30); do
     if [ "$i" -eq 19 ]; then printf 'price() { echo $(( $1 * 10 )); }\n' > price.sh; msg="Optimize price"; else echo "$i" > "page$i"; msg="Add page $i"; fi
     git add . && git commit -q -m "$msg"
   done
   cat > ../check.sh <<'SH'
   . ./price.sh
   [ "$(price 3)" = 300 ]
   SH
   git bisect start HEAD HEAD~29 > /dev/null
   git bisect run sh ../check.sh > /dev/null 2>&1
   bad=$(git rev-parse refs/bisect/bad)
   git bisect reset > /dev/null 2>&1
   git log -1 --format=%s "$bad"
   git show --format= -U0 "$bad" | grep '^[-+]price'
   ```

   Перевірка:

   ```text
   ▶ Optimize price
   ▶ -price() { echo $(( $1 * 100 )); }
   ▶ +price() { echo $(( $1 * 10 )); }
   ```

47. Один з розв'язків:

   ```bash
   git init -q project && cd project
   echo "v1" > lib && git add . && git commit -q -m "Initial"
   cd .. && git clone -q project fork && cd fork
   export GIT_AUTHOR_NAME="Ivan Petrenko" GIT_AUTHOR_EMAIL="ivan@example.com"
   echo "v2" > lib && git commit -q -am "Improve lib"
   echo "docs" > DOCS && git add . && git commit -q -m "Document lib"
   unset GIT_AUTHOR_NAME GIT_AUTHOR_EMAIL
   git format-patch -q --cover-letter -o ../series origin/main
   ls ../series
   cd ../project
   git am -q ../series/000[1-9]-*.patch
   git log --format='%an: %s' | head -2
   ```

   Перевірка:

   ```text
   ▶ 0000-cover-letter.patch
   ▶ 0001-Improve-lib.patch
   ▶ 0002-Document-lib.patch
   ▶ Ivan Petrenko: Document lib
   ▶ Ivan Petrenko: Improve lib
   ```

48. Один з розв'язків:

   ```bash
   git init -q office && cd office
   for i in 1 2 3; do git commit -q --allow-empty -m "week1-$i"; done
   git tag -f sent > /dev/null
   git bundle create -q ../usb-1.bundle main
   for i in 1 2 3; do git commit -q --allow-empty -m "week2-$i"; done
   git bundle create -q ../usb-2.bundle sent..main
   git tag -f sent > /dev/null
   cd ..
   git clone -q usb-1.bundle airgap
   cd airgap
   git bundle verify -q ../usb-2.bundle && echo "prerequisites present"
   git pull -q ../usb-2.bundle main
   git log --format=%s | tr '\n' ' '; echo
   git rev-list --count HEAD
   ```

   Перевірка:

   ```text
   ▶ ../usb-2.bundle is okay
   ▶ prerequisites present
   ▶ week2-3 week2-2 week2-1 week1-3 week1-2 week1-1
   ▶ 6
   ```

49. Один з розв'язків:

   ```bash
   git init -q app && cd app
   mkdir -p src tests
   echo "main" > src/main.js && echo "spec" > tests/main.test.js && echo "notes" > .editorconfig
   echo 'release $Format:%h$ - $Format:%s$' > VERSION
   printf '%s\n' "tests/ export-ignore" ".editorconfig export-ignore" ".gitattributes export-ignore" "VERSION export-subst" > .gitattributes
   git add . && git commit -q -m "Release 1.2.0"
   git tag -a v1.2.0 -m "1.2.0"
   git archive --prefix=app-1.2.0/ -o ../app-1.2.0.tar v1.2.0
   tar -tf ../app-1.2.0.tar
   tar -xOf ../app-1.2.0.tar app-1.2.0/VERSION | sed 's/[0-9a-f]\{7\}/HASH/'
   ```

   Перевірка:

   ```text
   ▶ app-1.2.0/
   ▶ app-1.2.0/VERSION
   ▶ app-1.2.0/src/
   ▶ app-1.2.0/src/main.js
   ▶ release HASH - Release 1.2.0
   ```

50. Один з розв'язків:

   ```bash
   git init -q r && cd r
   for i in 1 2 3 4; do git commit -q --allow-empty -m "release $i"; done
   git notes --ref=deploy add -m "deployed to prod" HEAD~2
   git notes --ref=deploy add -m "deployed to staging" HEAD~1
   git notes --ref=deploy add -m "deployed to staging" HEAD
   git notes --ref=deploy append -m "deployed to prod" HEAD~1
   git log --notes=deploy --format='%s | %N' | sed '/^$/d'
   for c in $(git rev-list HEAD); do
     if git notes --ref=deploy show "$c" 2>/dev/null | grep -q prod; then echo "in prod: $(git log -1 --format=%s "$c")"; break; fi
   done
   ```

   Перевірка:

   ```text
   ▶ release 4 | deployed to staging
   ▶ release 3 | deployed to staging
   ▶ deployed to prod
   ▶ release 2 | deployed to prod
   ▶ release 1 |
   ▶ in prod: release 3
   ```
