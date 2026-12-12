# Віддалені репозиторії: remote, fetch, pull, push, refspec, автентифікація

Віддалений репозиторій (remote) — інша копія того самого проєкту: на GitHub, GitLab, сервері компанії або просто в сусідньому каталозі. Git синхронізує копії явно: `fetch` отримує нові об'єкти й оновлює **гілки віддаленого відстеження** (`origin/main`), `pull` додає до цього інтеграцію з вашою гілкою, `push` надсилає ваші коміти й оновлює гілки на сервері. Ця нотатка про налаштування remote, refspec (правила відповідності гілок), усі режими `pull`, відхилені push і безпечний force push, видалення й прибирання гілок, теги, роботу з форками, `ls-remote`, дзеркала, а також автентифікацію через SSH і HTTPS.

Пов'язані нотатки: [01-setup-and-config.md](01-setup-and-config.md), [06.1-branches.md](06.1-branches.md), [06.3-rebase-and-cherry-pick.md](06.3-rebase-and-cherry-pick.md), [08-stash-tags-worktrees.md](08-stash-tags-worktrees.md), [10-workflows-and-commits.md](10-workflows-and-commits.md).

Кожен сценарій виконується в порожньому каталозі `/work`; «сервер» — голий репозиторій `server.git` поруч, а «розробники» — його клони. Протокол для локального шляху інший, ніж для GitHub, але команди й поведінка Git однакові.

## 1. Налаштування remote

Remote — іменований URL з правилами отримання. Після `git clone` є remote `origin`.

| Команда | Дія |
|---|---|
| `git remote -v` | список з URL для fetch і push |
| `git remote add name url` | додати |
| `git remote rename old new` | перейменувати (разом з `refs/remotes/old/*`) |
| `git remote remove name` | видалити |
| `git remote get-url name`, `set-url name url` | прочитати / змінити URL |
| `git remote set-url --push name url` | окремий URL для push |
| `git remote show name` | детально: гілки, upstream, стан (звертається до сервера) |
| `git remote set-head name -a` | оновити `origin/HEAD` (гілку за замовчуванням) |
| `git remote prune name` | прибрати видалені на сервері гілки |

```bash
git init -q --bare server.git
git init -q app && cd app
git remote add origin ../server.git
git remote add backup /srv/backup.git
git remote -v
git config --get-regexp '^remote\.origin\.'
git remote rename backup mirror
git remote remove mirror
git remote
```

```text
▶ backup	/srv/backup.git (fetch)
▶ backup	/srv/backup.git (push)
▶ origin	../server.git (fetch)
▶ origin	../server.git (push)
▶ remote.origin.url ../server.git
▶ remote.origin.fetch +refs/heads/*:refs/remotes/origin/*
▶ origin
```

### Формати URL

| Формат | Приклад | Автентифікація |
|---|---|---|
| HTTPS | `https://github.com/org/repo.git` | токен (через credential helper) |
| SSH (scp-подібний) | `git@github.com:org/repo.git` | SSH-ключ |
| SSH (URL) | `ssh://git@host:2222/org/repo.git` | SSH-ключ, нестандартний порт |
| локальний шлях | `/srv/repo.git`, `../repo.git`, `file:///srv/repo.git` | права файлової системи |
| git | `git://host/repo.git` | без автентифікації, лише читання, без шифрування |

`url.<base>.insteadOf` переписує адреси: `git config --global url."git@github.com:".insteadOf "https://github.com/"` змушує всі GitHub-клони йти через SSH.

## 2. Гілки віддаленого відстеження

`origin/main` — локальна **копія** стану гілки `main` на сервері в момент останнього `fetch`. Вона зберігається в `refs/remotes/origin/main`, оновлюється лише `fetch`/`pull`/`push` і не рухається, коли ви комітите.

```bash
git init -q --bare server.git
git clone -q server.git alice 2>/dev/null
cd alice && echo 0 > f && git add f && git commit -q -m base && git push -q origin main && cd ..
git clone -q server.git bob
cd alice && echo 1 > f && git commit -q -am "alice 1" && git push -q origin main && cd ..
cd bob
git log --format=%s origin/main
git fetch -q
git log --format=%s origin/main
git branch -a
git status -sb | head -1
```

```text
▶ base
▶ alice 1
▶ base
▶ * main
▶   remotes/origin/HEAD -> origin/main
▶   remotes/origin/main
▶ ## main...origin/main [behind 1]
```

`fetch` нічого не змінює у ваших гілках і робочому дереві — це завжди безпечно. Після нього можна подивитися, що прийшло (`git log ..origin/main`, `git diff ...origin/main`), і лише потім інтегрувати.

## 3. Refspec

Правило `remote.origin.fetch = +refs/heads/*:refs/remotes/origin/*` означає: «усі гілки сервера (`refs/heads/*`) записати в `refs/remotes/origin/*`; `+` дозволяє примусове оновлення» (без нього fetch відмовиться оновлювати гілку, якщо на сервері її переписали).

| Refspec | Значення |
|---|---|
| `+refs/heads/*:refs/remotes/origin/*` | стандартне правило fetch |
| `refs/heads/main:refs/remotes/origin/main` | лише одна гілка |
| `main:release` у push | надіслати локальну `main` у віддалену `release` |
| `:feature` у push | видалити віддалену `feature` (старий синтаксис) |
| `+main` у push | примусово |
| `refs/pull/*/head:refs/remotes/origin/pr/*` | отримати pull request з GitHub |
| `^refs/heads/tmp/*` | виключення (негативний refspec) |

```bash
git init -q --bare server.git
git clone -q server.git dev 2>/dev/null && cd dev
git commit -q --allow-empty -m base && git push -q origin main
git push -q origin main:refs/heads/release
git push -q origin main:experimental
git ls-remote --heads origin | awk '{print $2}'
git push -q origin :experimental
git ls-remote --heads origin | awk '{print $2}'
git fetch -q origin release:local-release
git branch --format='%(refname:short)'
```

```text
▶ refs/heads/experimental
▶ refs/heads/main
▶ refs/heads/release
▶ refs/heads/main
▶ refs/heads/release
▶ local-release
▶ main
```

## 4. `git fetch`

| Опція | Дія |
|---|---|
| `git fetch` | з upstream-remote (зазвичай origin) |
| `git fetch name` / `--all` | з конкретного / з усіх remote |
| `git fetch origin branch` | одна гілка (результат у `FETCH_HEAD` і `origin/branch`) |
| `--prune`, `-p` | прибрати `origin/*` для видалених на сервері гілок |
| `--prune-tags` | те саме для тегів |
| `--tags`, `--no-tags` | отримати всі теги / жодного |
| `--depth`, `--deepen`, `--unshallow` | глибина історії |
| `--dry-run` | що було б отримано |

```bash
git init -q --bare server.git
git clone -q server.git a 2>/dev/null && cd a
git commit -q --allow-empty -m base && git push -q origin main
git push -q origin main:old-feature
cd .. && git clone -q server.git b && cd a
git push -q origin --delete old-feature
cd ../b
git branch -r | tr -d ' ' | tr '\n' ' '; echo
git fetch -q --prune
git branch -r | tr -d ' ' | tr '\n' ' '; echo
```

```text
▶ origin/HEAD->origin/main origin/main origin/old-feature
▶ origin/HEAD->origin/main origin/main
```

`fetch.prune=true` вмикає прибирання для кожного fetch. Локальні гілки, що відстежували видалену віддалену, залишаються; `git branch -vv` позначає їх `[origin/x: gone]`.

## 5. `git pull`: fetch + інтеграція

`git pull` = `git fetch` + інтеграція `@{u}` у поточну гілку. Спосіб інтеграції треба обрати явно (інакше сучасний Git попередить, якщо гілки розійшлися).

| Режим | Налаштування | Що відбувається при розходженні |
|---|---|---|
| merge | `pull.rebase=false` | коміт злиття «Merge branch 'main' of …» |
| rebase | `pull.rebase=true` або `--rebase` | ваші коміти перезастосовано поверх серверних |
| лише ff | `pull.ff=only` або `--ff-only` | відмова, якщо потрібне злиття |
| rebase зі збереженням злиттів | `pull.rebase=merges` | `rebase --rebase-merges` |

```bash
git init -q --bare server.git
git clone -q server.git a 2>/dev/null
cd a && echo 0 > f && git add f && git commit -q -m base && git push -q origin main && cd ..
git clone -q server.git b
cd a && echo 1 > a && git add a && git commit -q -m "a work" && git push -q origin main && cd ..
cd b && echo 2 > b && git add b && git commit -q -m "b work"
git pull --ff-only 2>&1 | tail -1
git pull -q --no-rebase --no-edit
git log --format=%s --graph
git reset -q --hard ORIG_HEAD
git pull -q --rebase
git log --format=%s --graph
```

```text
▶ fatal: Not possible to fast-forward, aborting.
▶ *   Merge branch 'main' of /work/server
▶ |\
▶ | * a work
▶ * | b work
▶ |/
▶ * base
▶ * b work
▶ * a work
▶ * base
```

Для власних гілок поширене налаштування `pull.rebase=true` (разом з `rebase.autoStash=true`): локальні коміти лягають поверх серверних, історія лінійна, без «Merge branch 'main' of origin» шуму. Для гілок, де ви ніколи не комітите локально (наприклад, `main`, оновлювана лише через PR), — `pull.ff=only`.

## 6. `git push`

| Форма | Дія |
|---|---|
| `git push` | поточну гілку в її upstream (або за `push.default`) |
| `git push -u origin name` | надіслати й встановити upstream |
| `git push origin local:remote` | у гілку з іншим ім'ям |
| `git push origin --delete name` | видалити віддалену гілку |
| `git push --tags`, `--follow-tags` | усі теги / анотовані теги, досяжні з надісланих комітів |
| `git push --force-with-lease` | примусово, але лише якщо сервер у очікуваному стані |
| `git push --force` | примусово без перевірок |
| `git push --dry-run`, `-n` | що було б надіслано |
| `git push --atomic` | усі посилання або жодного |
| `git push -o key=value` | push options (наприклад, створити MR у GitLab) |

`push.default=simple` (за замовчуванням) надсилає поточну гілку в однойменну upstream-гілку; `push.autoSetupRemote=true` встановлює upstream при першому push.

### Відхилений push

Якщо на сервері є коміти, яких немає у вас, push відхиляється: сервер приймає лише **fast-forward** оновлення гілок.

```bash
git init -q --bare server.git
git clone -q server.git a 2>/dev/null
cd a && git commit -q --allow-empty -m base && git push -q origin main && cd ..
git clone -q server.git b
cd a && git commit -q --allow-empty -m "a work" && git push -q origin main && cd ..
cd b && git commit -q --allow-empty -m "b work"
git push origin main 2>&1 | grep -E 'rejected|fetch first'
git pull -q --rebase
git push -q origin main && echo "pushed"
git log --format=%s origin/main | tr '\n' ' '; echo
```

```text
▶  ! [rejected]        main -> main (fetch first)
▶ hint: Updates were rejected because the remote contains work that you do not
▶ pushed
▶ b work a work base
```

### Force push і `--force-with-lease`

Після rebase чи amend гілка вже не є нащадком серверної, і push відхиляється як non-fast-forward. `--force` перезапише сервер, **знищивши** коміти, які хтось міг туди надіслати. `--force-with-lease` спершу перевіряє, що серверна гілка там, де її востаннє бачив ваш `origin/…`; якщо хтось оновив її після вашого fetch, push відмовляє.

```bash
git init -q --bare server.git
git clone -q server.git me 2>/dev/null
cd me && git commit -q --allow-empty -m base && git switch -q -c pr && git commit -q --allow-empty -m "my v1" && git push -q -u origin pr && cd ..
git clone -q -b pr server.git colleague
cd colleague && git commit -q --allow-empty -m "colleague fix" && git push -q && cd ..
cd me
git commit -q --amend --allow-empty -m "my v2"
git push --force-with-lease 2>&1 | grep -oE 'stale info|rejected' | head -1
git fetch -q
git log --format=%s origin/pr | head -1
```

```text
▶ rejected
▶ colleague fix
```

Пастка: якщо після `fetch` ви не подивились на нові коміти, `--force-with-lease` вже вважатиме їх «баченими». Надійніше вказувати очікуване значення явно (`--force-with-lease=pr:<hash>`) або додати `--force-if-includes`, що перевіряє, чи серверна верхівка є у вашому reflog.

### Видалення гілок і прибирання

```bash
git init -q --bare server.git
git clone -q server.git dev 2>/dev/null && cd dev
git commit -q --allow-empty -m base && git push -q origin main
git switch -q -c done-feature && git push -q -u origin done-feature
git switch -q main
git push -q origin --delete done-feature
git branch -vv --format='%(refname:short) %(upstream:track)'
git branch -d -q done-feature
git ls-remote --heads origin | awk '{print $2}'
```

```text
▶ done-feature [gone]
▶ main
▶ refs/heads/main
```

## 7. Теги на сервері

Теги не надсилаються звичайним `git push`.

```bash
git init -q --bare server.git
git clone -q server.git dev 2>/dev/null && cd dev
git commit -q --allow-empty -m base
git tag -a v1.0 -m "Release 1.0" && git tag local-note
git push -q origin main
git ls-remote --tags origin | wc -l | tr -d ' '
git push -q --follow-tags origin main
git ls-remote --tags origin | awk '{print $2}'
git push -q origin local-note
git push -q origin --delete local-note
git ls-remote --tags origin | awk '{print $2}' | grep -v '\^{}'
```

```text
▶ 0
▶ refs/tags/v1.0
▶ refs/tags/v1.0^{}
▶ refs/tags/v1.0
```

`git config push.followTags true` надсилає анотовані теги автоматично. Видалений на сервері тег залишається в локальних клонах, доки його не видалять (`git tag -d`) або не зроблять `git fetch --prune-tags`.

## 8. Форки та кілька remote

У моделі з форками `origin` — ваша копія, `upstream` — оригінальний репозиторій. Ви отримуєте зміни з `upstream`, надсилаєте гілки в `origin`, а PR відкриваєте з `origin` в `upstream`.

```bash
git init -q --bare upstream.git
git clone -q upstream.git maint 2>/dev/null && cd maint && git commit -q --allow-empty -m "v1" && git push -q origin main && cd ..
git clone -q --bare upstream.git fork.git
git clone -q fork.git me && cd me
git remote add upstream ../upstream.git
cd ../maint && git commit -q --allow-empty -m "v2 upstream" && git push -q origin main && cd ../me
git fetch -q upstream
git log --format=%s upstream/main | head -1
git log --format=%s main | head -1
git merge -q --ff-only upstream/main
git push -q origin main
git -C ../fork.git log --format=%s main | head -1
```

```text
▶ v2 upstream
▶ v1
▶ v2 upstream
```

## 9. Перевірка сервера: `ls-remote`, `remote show`

```bash
git init -q --bare server.git
git clone -q server.git dev 2>/dev/null && cd dev
git commit -q --allow-empty -m base && git push -q origin main
git push -q origin main:feature
git tag v1 && git push -q origin v1
git ls-remote origin | awk '{print $2}'
git remote show origin | grep -E 'HEAD branch|main +merges|Fetch URL' | sed 's/^ *//; s#/work/dev/../#/work/#'
```

```text
▶ HEAD
▶ refs/heads/feature
▶ refs/heads/main
▶ refs/tags/v1
▶ Fetch URL: /work/server.git
▶ HEAD branch: main
▶ main merges with remote main
```

## 10. Дзеркала і перенесення репозиторію

`git clone --mirror` копіює **всі** посилання (гілки, теги, нотатки, PR-refs) як голий репозиторій; `git push --mirror` робить сервер точною копією, видаляючи там те, чого немає локально. Так переносять репозиторій між хостингами.

```bash
git init -q --bare old.git
git clone -q old.git dev 2>/dev/null && cd dev
git commit -q --allow-empty -m base && git tag v1 && git push -q origin main v1 && git push -q origin main:dev-branch && cd ..
git clone -q --mirror old.git transfer.git
git init -q --bare new.git
git -C transfer.git push -q --mirror ../new.git
git -C new.git for-each-ref --format='%(refname)'
```

```text
▶ refs/heads/dev-branch
▶ refs/heads/main
▶ refs/tags/v1
```

## 11. Автентифікація

### SSH

Пара ключів: приватний залишається у вас, публічний додається на хостинг (GitHub → Settings → SSH and GPG keys). URL виду `git@github.com:org/repo.git`; користувач завжди `git`, а особу визначає ключ.

```bash
mkdir -p keys && cd keys
ssh-keygen -q -t ed25519 -N "" -C "" -f id_ed25519_github
ls
cut -d' ' -f1 id_ed25519_github.pub
ls -l id_ed25519_github | cut -c1-10
cat > config <<'CFG'
Host github.com
    HostName github.com
    User git
    IdentityFile ~/.ssh/id_ed25519_github
    IdentitiesOnly yes
CFG
ssh -G -F config github.com 2>/dev/null | grep -E '^(user|hostname|identitiesonly) '
```

```text
▶ id_ed25519_github
▶ id_ed25519_github.pub
▶ ssh-ed25519
▶ -rw-------
▶ user git
▶ hostname github.com
▶ identitiesonly yes
```

| Крок | Команда |
|---|---|
| створити ключ (з парольною фразою) | `ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519_github` |
| права | `chmod 600 ~/.ssh/config ~/.ssh/id_ed25519_github`, `chmod 644 *.pub` |
| додати на хостинг | вміст `.pub` у налаштуваннях облікового запису |
| перевірити | `ssh -T git@github.com` |
| перейти з HTTPS на SSH | `git remote set-url origin git@github.com:org/repo.git` |
| кілька облікових записів | різні `Host` в `~/.ssh/config` (псевдоніми) або `core.sshCommand` у `includeIf` |
| парольна фраза без повторного вводу | `ssh-agent`, `AddKeysToAgent yes`, на macOS `UseKeychain yes` |

### HTTPS

Паролі облікових записів хостинги не приймають — потрібен **токен** (GitHub personal access token, fine-grained; GitLab PAT) або вхід через браузер. Зберігає його **credential helper**:

| Helper | Де зберігає |
|---|---|
| `osxkeychain` | Keychain macOS (за замовчуванням у Git для macOS) |
| `manager` (Git Credential Manager) | системне сховище, OAuth-вхід у браузері (Windows, macOS, Linux) |
| `cache --timeout=3600` | у пам'яті на час |
| `store` | відкритим текстом у `~/.git-credentials` — **уникайте** |

```bash
git init -q r && cd r
git config credential.helper "cache --timeout=600"
git config --get credential.helper
printf 'protocol=https\nhost=example.com\nusername=bot\npassword=example-token\n\n' | git credential approve
printf 'protocol=https\nhost=example.com\n\n' | git credential fill | grep -E '^(username|host)='
printf 'protocol=https\nhost=example.com\n\n' | git credential reject
git credential-cache exit
```

```text
▶ cache --timeout=600
▶ host=example.com
▶ username=bot
```

Ніколи не вписуйте токен в URL (`https://user:token@host/...`): він потрапить у `.git/config`, історію оболонки і логи CI. У CI використовуйте змінні середовища й короткоживучі токени.

## Кілька способів зрозуміти

**1. Як листування.** Кожен репозиторій — окремий записник. `fetch` — прочитати пошту (нічого не змінюючи у своїх записах), `pull` — прочитати і переписати до себе, `push` — надіслати свої записи, які адресат прийме, лише якщо вони продовжують його версію.

**2. Як три рівні гілок.** Є гілка на сервері (`refs/heads/main` там), ваша копія знання про неї (`origin/main`) і ваша локальна гілка (`main`). `fetch` оновлює другу з першої, `merge`/`rebase` — третю з другої, `push` — першу з третьої.

**3. Як fast-forward на сервері.** Сервер приймає оновлення гілки, лише якщо новий коміт — нащадок поточного. Усі відмови push, force push і `--force-with-lease` — наслідки цього одного правила.

**4. Як refspec-маршрутизація.** Кожна передача — набір правил «звідки → куди». Розуміючи refspec, можна надсилати гілку під іншим ім'ям, отримувати pull request, видаляти гілки і робити дзеркала без магії.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| `git pull` без налаштованої стратегії | несподівані коміти злиття | `pull.rebase=true` або `pull.ff=only` |
| `git push --force` у спільну гілку | знищено чужі коміти | `--force-with-lease`, захищені гілки |
| очікування, що `origin/main` оновлюється сам | рішення на основі застарілих даних | `git fetch` перед порівнянням |
| теги «не з'являються» на сервері | `push` не надсилає теги | `--follow-tags`, `push.followTags` |
| тисячі `origin/*` видалених гілок | шум у `branch -a` | `fetch.prune=true` |
| токен в URL remote | витік через конфіг, логи | credential helper, SSH |
| приватний ключ з правами 644 | ssh відмовляється його використовувати | `chmod 600` |
| `push` у поточну гілку звичайного (не голого) репозиторію | відмова `receive.denyCurrentBranch` | голий репозиторій на сервері |

## Шпаргалка

```bash
git remote -v | add | rename | remove | set-url [--push] | show | set-head -a
git fetch [--all] [--prune] [--tags]; git log ..origin/main; git diff ...origin/main
git pull --rebase | --ff-only | --no-rebase; pull.rebase=true; pull.ff=only
git push -u origin b; git push origin a:b; git push origin --delete b; --follow-tags; --force-with-lease[=b:hash] --force-if-includes
git ls-remote origin; git clone --mirror; git push --mirror
ssh-keygen -t ed25519 -f ~/.ssh/key; ssh -T git@github.com; url.X.insteadOf; credential.helper osxkeychain|manager|cache
```

## Задачі для закріплення

У задачах кожен сценарій виконується в порожньому каталозі `/work`; «сервер» — голий репозиторій.

### Рівень 1. Налаштування remote

**1.** Що виведе сценарій?

```bash
git init -q r && cd r
git remote add origin https://example.com/team/app.git
git remote add upstream git@example.com:org/app.git
git remote
git remote get-url upstream
git remote set-url origin git@example.com:team/app.git
git remote -v | grep origin | awk '{print $2, $3}'
```

**2.** Що виведе сценарій?

```bash
git init -q r && cd r
git remote add origin https://example.com/a.git
git remote set-url --push origin git@example.com:a.git
git remote -v
git config --get-regexp 'remote.origin.(push)?url'
```

**3.** Що виведе сценарій?

```bash
git init -q r && cd r
git config url."git@example.com:".insteadOf "https://example.com/"
git remote add origin https://example.com/team/app.git
git remote get-url origin
git config --get remote.origin.url
```

**4.** Що виведе сценарій?

```bash
git init -q --bare server.git
git clone -q server.git dev 2>/dev/null && cd dev
git commit -q --allow-empty -m base && git push -q origin main
git remote rename origin source
git branch -r
git rev-parse --abbrev-ref @{u}
```

**5.** Що виведе сценарій?

```bash
git init -q r && cd r
git remote add origin ../nowhere.git
git remote add origin ../other.git 2>&1 | head -1
git remote remove ghost 2>&1 | head -1
git config remote.origin.fetch
```

### Рівень 2. fetch і гілки відстеження

**6.** Що виведе сценарій?

```bash
git init -q --bare server.git
git clone -q server.git a 2>/dev/null
cd a && git commit -q --allow-empty -m one && git push -q origin main && cd ..
git clone -q server.git b
cd a && git commit -q --allow-empty -m two && git push -q origin main && cd ../b
git log --format=%s origin/main | head -1
git fetch -q
git log --format=%s origin/main | head -1
git log --format=%s main | head -1
git log --format=%s main..origin/main
```

**7.** Що виведе сценарій?

```bash
git init -q --bare server.git
git clone -q server.git a 2>/dev/null
cd a && git commit -q --allow-empty -m one && git push -q origin main && cd ..
git clone -q server.git b
cd a && git commit -q --allow-empty -m two && git push -q origin main && cd ../b
git status -sb | head -1
git fetch -q
git status -sb | head -1
git commit -q --allow-empty -m local
git status -sb | head -1
```

**8.** Що виведе сценарій?

```bash
git init -q --bare server.git
git clone -q server.git a 2>/dev/null && cd a
git commit -q --allow-empty -m base && git push -q origin main
git push -q origin main:topic
cd .. && git clone -q server.git b && cd b
git branch | tr -d ' *'
git branch -r | tr -d ' ' | tr '\n' ' '; echo
git switch -q topic && git branch | tr -d ' *' | tr '\n' ' '; echo
```

**9.** Що виведе сценарій?

```bash
git init -q --bare server.git
git clone -q server.git a 2>/dev/null && cd a
git commit -q --allow-empty -m base && git push -q origin main
for b in x y z; do git push -q origin "main:$b"; done
cd .. && git clone -q server.git b && cd a
git push -q origin --delete x y
cd ../b
git -c fetch.prune=true fetch -q
git branch -r | tr -d ' ' | grep -v HEAD | tr '\n' ' '; echo
```

**10.** Що виведе сценарій?

```bash
git init -q --bare server.git
git clone -q server.git a 2>/dev/null && cd a
git commit -q --allow-empty -m base && git push -q origin main
git push -q origin main:gone
cd .. && git clone -q server.git b && cd b
git switch -q gone && git switch -q main
cd ../a && git push -q origin --delete gone && cd ../b
git fetch -q --prune
git branch -vv --format='%(refname:short) %(upstream:track)'
```

**11.** Що виведе сценарій?

```bash
git init -q --bare server.git
git clone -q server.git a 2>/dev/null && cd a
git commit -q --allow-empty -m base && git push -q origin main
git push -q origin main:feature
cd .. && git init -q b && cd b
git fetch -q ../server.git feature
git log -1 --format=%s FETCH_HEAD
git branch -a | wc -l | tr -d ' '
```

**12.** Що виведе сценарій?

```bash
git init -q --bare server.git
git clone -q server.git a 2>/dev/null && cd a
git commit -q --allow-empty -m base && git push -q origin main
git config remote.origin.fetch '+refs/heads/main:refs/remotes/origin/main'
git push -q origin main:other
git fetch -q
git branch -r | tr -d ' ' | tr '\n' ' '; echo
git fetch -q origin other
git branch -r | tr -d ' ' | tr '\n' ' '; echo
```

**13.** Що виведе сценарій?

```bash
git init -q --bare server.git
git clone -q server.git a 2>/dev/null && cd a
git commit -q --allow-empty -m base && git push -q origin main
git commit -q --allow-empty -m local1 && git commit -q --allow-empty -m local2
git log --format=%s @{u}..
git log --format=%s ..@{u} | wc -l | tr -d ' '
git push -q && git log --format=%s @{u}.. | wc -l | tr -d ' '
```

### Рівень 3. pull

**14.** Що виведе сценарій?

```bash
git init -q --bare server.git
git clone -q server.git a 2>/dev/null
cd a && git commit -q --allow-empty -m base && git push -q origin main && cd ..
git clone -q server.git b
cd a && git commit -q --allow-empty -m remote-1 && git push -q origin main && cd ../b
git pull -q --ff-only
git log --format=%s | tr '\n' ' '; echo
```

**15.** Що виведе сценарій?

```bash
git init -q --bare server.git
git clone -q server.git a 2>/dev/null
cd a && git commit -q --allow-empty -m base && git push -q origin main && cd ..
git clone -q server.git b
cd a && git commit -q --allow-empty -m remote-1 && git push -q origin main && cd ../b
git commit -q --allow-empty -m local-1
git pull -q --no-rebase --no-edit
git log --format=%s --first-parent | tr '\n' '|'; echo
git cat-file -p HEAD | grep -c parent
```

**16.** Що виведе сценарій?

```bash
git init -q --bare server.git
git clone -q server.git a 2>/dev/null
cd a && git commit -q --allow-empty -m base && git push -q origin main && cd ..
git clone -q server.git b
cd a && git commit -q --allow-empty -m remote-1 && git push -q origin main && cd ../b
git commit -q --allow-empty -m local-1
git config pull.rebase true
git pull -q
git log --format=%s | tr '\n' ' '; echo
git status -sb | head -1
```

**17.** Що виведе сценарій?

```bash
git init -q --bare server.git
git clone -q server.git a 2>/dev/null
cd a && git commit -q --allow-empty -m base && git push -q origin main && cd ..
git clone -q server.git b
cd a && git commit -q --allow-empty -m remote-1 && git push -q origin main && cd ../b
git commit -q --allow-empty -m local-1
git config pull.ff only
git pull 2>&1 | tail -1
git log --format=%s | tr '\n' ' '; echo
```

**18.** Що виведе сценарій?

```bash
git init -q --bare server.git
git clone -q server.git a 2>/dev/null
cd a && echo 0 > f && git add f && git commit -q -m base && git push -q origin main && cd ..
git clone -q server.git b
cd a && echo 1 > g && git add g && git commit -q -m remote && git push -q origin main && cd ../b
echo dirty > f
git pull -q --rebase 2>&1 | head -1
git pull -q --rebase --autostash 2>&1 | grep -ic stash
cat f
ls | tr '\n' ' '; echo
```

**19.** Що виведе сценарій?

```bash
git init -q --bare server.git
git clone -q server.git a 2>/dev/null && cd a
git commit -q --allow-empty -m base && git push -q origin main
git switch -q -c solo
git pull 2>&1 | head -1
git pull -q origin main && echo "explicit pull ok"
```

### Рівень 4. push

**20.** Що виведе сценарій?

```bash
git init -q --bare server.git
git clone -q server.git a 2>/dev/null && cd a
git commit -q --allow-empty -m base
git push 2>&1 | grep -c 'origin main' | sed 's/[1-9]/has hint/'
git push -q origin main
git switch -q -c feature && git commit -q --allow-empty -m f
git push 2>&1 | grep -o 'has no upstream branch'
git push -q -u origin feature && git rev-parse --abbrev-ref @{u}
```

**21.** Що виведе сценарій?

```bash
git init -q --bare server.git
git clone -q server.git a 2>/dev/null && cd a
git commit -q --allow-empty -m one && git commit -q --allow-empty -m two
git push -q origin HEAD~1:refs/heads/main
git -C ../server.git log --format=%s main
git push -q origin main:release
git -C ../server.git branch --format='%(refname:short)'
```

**22.** Що виведе сценарій?

```bash
git init -q --bare server.git
git clone -q server.git a 2>/dev/null
cd a && git commit -q --allow-empty -m base && git push -q origin main && cd ..
git clone -q server.git b
cd a && git commit -q --allow-empty -m a1 && git push -q origin main && cd ../b
git commit -q --allow-empty -m b1
git push -q origin main 2>&1 | grep -o '\[rejected\].*'
git push -q --force origin main
git -C ../server.git log --format=%s main | tr '\n' ' '; echo
```

**23.** Що виведе сценарій?

```bash
git init -q --bare server.git
git clone -q server.git a 2>/dev/null
cd a && git commit -q --allow-empty -m base && git push -q origin main && cd ..
git clone -q server.git b
cd a && git commit -q --allow-empty -m a1 && git push -q origin main && cd ../b
git commit -q --allow-empty -m b1
git push --force-with-lease origin main 2>&1 | grep -o 'stale info'
git fetch -q
git push -q --force-with-lease origin main && echo "forced after fetch"
git -C ../server.git log --format=%s main | tr '\n' ' '; echo
```

**24.** Що виведе сценарій?

```bash
git init -q --bare server.git
git clone -q server.git a 2>/dev/null
cd a && git commit -q --allow-empty -m base && git push -q origin main && cd ..
git clone -q server.git b
cd a && git commit -q --allow-empty -m a1 && git push -q origin main && cd ../b
git fetch -q
git commit -q --allow-empty -m b1
git push --force-with-lease --force-if-includes origin main 2>&1 | grep -oE 'rejected|remote ref updated since checkout'| head -1
```

**25.** Що виведе сценарій?

```bash
git init -q --bare server.git
git clone -q server.git a 2>/dev/null && cd a
git commit -q --allow-empty -m base && git push -q origin main
git push -n origin main:new-branch 2>&1 | grep -o 'new branch'
git ls-remote --heads origin | wc -l | tr -d ' '
```

**26.** Що виведе сценарій?

```bash
git init -q --bare server.git
git clone -q server.git a 2>/dev/null && cd a
git commit -q --allow-empty -m base && git push -q origin main
git switch -q -c b1 && git commit -q --allow-empty -m b1
git switch -q -c b2 && git commit -q --allow-empty -m b2
git push -q origin b1 b2
git ls-remote --heads origin | awk '{print $2}' | sed 's#refs/heads/##' | tr '\n' ' '; echo
git push -q origin --delete b1 b2
git ls-remote --heads origin | awk '{print $2}' | sed 's#refs/heads/##' | tr '\n' ' '; echo
```

### Рівень 5. Теги і дзеркала

**27.** Що виведе сценарій?

```bash
git init -q --bare server.git
git clone -q server.git a 2>/dev/null && cd a
git commit -q --allow-empty -m base && git push -q origin main
git tag v1 && git tag -a v2 -m v2
git push -q --follow-tags
git ls-remote --tags origin | awk '{print $2}' | grep -v '\^{}'
git push -q --tags
git ls-remote --tags origin | awk '{print $2}' | grep -v '\^{}' | tr '\n' ' '; echo
```

**28.** Що виведе сценарій?

```bash
git init -q --bare server.git
git clone -q server.git a 2>/dev/null && cd a
git commit -q --allow-empty -m base && git tag v1 && git push -q origin main v1
cd .. && git clone -q server.git b && cd a
git push -q origin --delete v1 && git tag -d v1 > /dev/null
cd ../b
git tag
git fetch -q --prune --prune-tags
git tag | wc -l | tr -d ' '
```

**29.** Що виведе сценарій?

```bash
git init -q --bare src.git
git clone -q src.git dev 2>/dev/null && cd dev
git commit -q --allow-empty -m base && git push -q origin main && git push -q origin main:extra && cd ..
git clone -q src.git normal
git clone -q --mirror src.git mirror.git
git -C normal for-each-ref --format='%(refname)' | grep -c heads
git -C mirror.git for-each-ref --format='%(refname)' | tr '\n' ' '; echo
git -C mirror.git config remote.origin.mirror
```

**30.** Що виведе сценарій?

```bash
git init -q --bare src.git
git init -q --bare dst.git
git clone -q src.git dev 2>/dev/null && cd dev
git commit -q --allow-empty -m base && git push -q origin main
git push -q ../dst.git main main:stale
cd .. && git clone -q --mirror src.git m.git
git -C m.git push -q --mirror ../dst.git
git -C dst.git branch --format='%(refname:short)'
```

### Рівень 6. Кілька remote

**31.** Що виведе сценарій?

```bash
git init -q --bare up.git
git clone -q up.git maint 2>/dev/null && cd maint && git commit -q --allow-empty -m v1 && git push -q origin main && cd ..
git clone -q --bare up.git fork.git
git clone -q fork.git me && cd me
git remote add upstream ../up.git
cd ../maint && git commit -q --allow-empty -m v2 && git push -q origin main && cd ../me
git fetch -q --all
git branch -r | tr -d ' ' | grep -v HEAD | tr '\n' ' '; echo
git rev-list --count main..upstream/main
```

**32.** Що виведе сценарій?

```bash
git init -q --bare up.git
git clone -q up.git maint 2>/dev/null && cd maint && git commit -q --allow-empty -m v1 && git push -q origin main && cd ..
git clone -q --bare up.git fork.git
git clone -q fork.git me && cd me
git remote add upstream ../up.git
git switch -q -c fix && git commit -q --allow-empty -m "my fix"
git push -q -u origin fix
git -C ../fork.git branch --format='%(refname:short)' | tr '\n' ' '; echo
git -C ../up.git branch --format='%(refname:short)' | tr '\n' ' '; echo
```

**33.** Що виведе сценарій?

```bash
git init -q --bare server.git
git init -q work && cd work
git commit -q --allow-empty -m base
git remote add origin ../server.git
git push -q -u origin main
git -C ../server.git symbolic-ref HEAD
git ls-remote --symref origin HEAD | head -1 | awk '{print $1, $2}'
```

### Рівень 7. Особливості сервера

**34.** Що виведе сценарій?

```bash
git init -q target && cd target && git commit -q --allow-empty -m base && cd ..
git clone -q target dev && cd dev
git commit -q --allow-empty -m change
git push origin main 2>&1 | grep -oE 'refusing to update checked out branch' | head -1
git push -q origin main:other && echo "push to other branch ok"
```

**35.** Що виведе сценарій?

```bash
git init -q --bare server.git
git -C server.git config receive.denyNonFastForwards true
git clone -q server.git a 2>/dev/null && cd a
git commit -q --allow-empty -m one && git push -q origin main
git commit -q --amend --allow-empty -m "one amended"
git push --force origin main 2>&1 | grep -oE 'non-fast-forward|denying' | head -1
```

**36.** Що виведе сценарій?

```bash
git init -q --bare server.git
cat > server.git/hooks/pre-receive <<'HOOK'
#!/bin/sh
while read old new ref; do
  if [ "$ref" = "refs/heads/main" ] && git log --format=%s "$new" -1 | grep -q WIP; then
    echo "WIP commits are not allowed on main"
    exit 1
  fi
done
HOOK
chmod +x server.git/hooks/pre-receive
git clone -q server.git a 2>/dev/null && cd a
git commit -q --allow-empty -m "WIP try"
git push origin main 2>&1 | grep -E 'remote: WIP|rejected' | sed 's/ *$//'
git commit -q --amend --allow-empty -m "Finished"
git push -q origin main && echo "accepted"
```

### Рівень 8. Автентифікація

**37.** Що виведе сценарій?

```bash
ssh-keygen -q -t ed25519 -N "" -C "work laptop" -f key
ls | tr '\n' ' '; echo
awk '{print $1, $3, $4}' key.pub
head -1 key
ls -l key key.pub | cut -c1-10
```

**38.** Що виведе сценарій?

```bash
cat > ssh_config <<'CFG'
Host github-work
    HostName github.com
    User git
    IdentityFile ~/.ssh/id_work
Host github.com
    IdentityFile ~/.ssh/id_personal
CFG
ssh -G -F ssh_config github-work 2>/dev/null | grep -E '^(hostname|user) '
ssh -G -F ssh_config github.com 2>/dev/null | grep '^identityfile' | sed 's#.*/##'
git init -q r && cd r
git remote add origin github-work:company/app.git
git remote get-url origin
```

**39.** Що виведе сценарій?

```bash
git init -q r && cd r
git config core.sshCommand "ssh -i ~/.ssh/id_work -o IdentitiesOnly=yes"
git config core.sshCommand
GIT_SSH_COMMAND="ssh -v" git config core.sshCommand
git -c core.sshCommand="ssh -p 2222" config core.sshCommand
```

**40.** Що виведе сценарій?

```bash
git init -q r && cd r
git config credential.helper "cache --timeout=300"
printf 'protocol=https\nhost=git.example.com\nusername=ci\npassword=s3cr3t-token\n\n' | git credential approve
printf 'protocol=https\nhost=git.example.com\n\n' | git credential fill | grep -c 'password='
printf 'protocol=https\nhost=other.example.com\nusername=x\n\n' | GIT_TERMINAL_PROMPT=0 git credential fill 2>&1 | tail -1 | cut -d: -f1
git credential-cache exit
```

### Рівень 9. Питання

**41.** Чим `git fetch` відрізняється від `git pull` і чому багато хто радить спершу робити `fetch`?

**42.** Чому push відхиляється з повідомленням «fetch first» або «non-fast-forward» і як правильно діяти?

**43.** Чим `--force-with-lease` безпечніший за `--force` і в чому його обмеження?

**44.** Як працює модель з форками і навіщо два remote?

**45.** Які способи автентифікації в Git-хостингах існують і як безпечно зберігати облікові дані?

### Рівень 10. Практика

**46.** Змоделюйте роботу двох розробників з одним сервером: обидва змінюють різні файли, другий отримує відхилення push, інтегрує зміни через `pull --rebase` і надсилає. Покажіть фінальну історію на сервері (лінійну).

**47.** Напишіть функцію `sync_fork`, яка оновлює локальний `main` з `upstream/main` (лише fast-forward) і надсилає його в `origin`, і перевірте її на моделі з форком.

**48.** Покажіть, як `--force-with-lease` рятує чужу роботу: ви перебазували свою гілку PR, а колега тим часом надіслав у неї коміт. Спроба push з lease має бути відхилена, після чого ви отримуєте зміни, переносите свій коміт поверх і надсилаєте без втрат.

**49.** Напишіть скрипт прибирання для розробника: оновити дані з сервера з `--prune`, видалити всі локальні гілки, upstream яких зник (`gone`), і вивести, що залишилося.

**50.** Перенесіть репозиторій з усіма гілками й тегами на новий «хостинг» через дзеркальний клон і перевірте, що набори посилань на старому й новому серверах однакові. Потім переналаштуйте робочий клон на новий сервер.

### Відповіді

1. Результат:

   ```text
   ▶ origin
   ▶ upstream
   ▶ git@example.com:org/app.git
   ▶ git@example.com:team/app.git (fetch)
   ▶ git@example.com:team/app.git (push)
   ```

2. Результат:

   ```text
   ▶ origin	https://example.com/a.git (fetch)
   ▶ origin	git@example.com:a.git (push)
   ▶ remote.origin.url https://example.com/a.git
   ▶ remote.origin.pushurl git@example.com:a.git
   ```

3. Результат:

   ```text
   ▶ git@example.com:team/app.git
   ▶ https://example.com/team/app.git
   ```

4. Результат:

   ```text
   ▶   source/main
   ▶ source/main
   ```

5. Результат:

   ```text
   ▶ error: remote origin already exists.
   ▶ error: No such remote: 'ghost'
   ▶ +refs/heads/*:refs/remotes/origin/*
   ```

6. Результат:

   ```text
   ▶ one
   ▶ two
   ▶ one
   ▶ two
   ```

7. Результат:

   ```text
   ▶ ## main...origin/main
   ▶ ## main...origin/main [behind 1]
   ▶ ## main...origin/main [ahead 1, behind 1]
   ```

8. Результат:

   ```text
   ▶ main
   ▶ origin/HEAD->origin/main origin/main origin/topic
   ▶ main topic
   ```

9. `▶ origin/main origin/z`

10. Результат:

   ```text
   ▶ gone [gone]
   ▶ main
   ```

11. Результат:

   ```text
   ▶ base
   ▶ 0
   ```

12. Результат:

   ```text
   ▶ origin/HEAD->origin/main origin/main
   ▶ origin/HEAD->origin/main origin/main
   ```

13. Результат:

   ```text
   ▶ local2
   ▶ local1
   ▶ 0
   ▶ 0
   ```

14. `▶ remote-1 base`

15. Результат:

   ```text
   ▶ Merge branch 'main' of /work/server|local-1|base|
   ▶ 2
   ```

16. Результат:

   ```text
   ▶ local-1 remote-1 base
   ▶ ## main...origin/main [ahead 1]
   ```

17. Результат:

   ```text
   ▶ fatal: Not possible to fast-forward, aborting.
   ▶ local-1 base
   ```

18. Результат:

   ```text
   ▶ error: cannot pull with rebase: You have unstaged changes.
   ▶ 2
   ▶ dirty
   ▶ f g
   ```

19. Результат:

   ```text
   ▶ There is no tracking information for the current branch.
   ▶ explicit pull ok
   ```

20. Результат:

   ```text
   ▶ 0
   ▶ has no upstream branch
   ▶ origin/feature
   ```

21. Результат:

   ```text
   ▶ one
   ▶ main
   ▶ release
   ```

22. Результат:

   ```text
   ▶ [rejected]        main -> main (fetch first)
   ▶ b1 base
   ```

23. Результат:

   ```text
   ▶ stale info
   ▶ forced after fetch
   ▶ b1 base
   ```

24. `▶ rejected`

25. Результат:

   ```text
   ▶ new branch
   ▶ 1
   ```

26. Результат:

   ```text
   ▶ b1 b2 main
   ▶ main
   ```

27. Результат:

   ```text
   ▶ refs/tags/v2
   ▶ refs/tags/v1 refs/tags/v2
   ```

28. Результат:

   ```text
   ▶ v1
   ▶ 0
   ```

29. Результат:

   ```text
   ▶ 1
   ▶ refs/heads/extra refs/heads/main
   ▶ true
   ```

30. `▶ main`

31. Результат:

   ```text
   ▶ origin/main upstream/main
   ▶ 1
   ```

32. Результат:

   ```text
   ▶ fix main
   ▶ main
   ```

33. Результат:

   ```text
   ▶ refs/heads/main
   ▶ ref: refs/heads/main
   ```

34. Результат:

   ```text
   ▶ refusing to update checked out branch
   ▶ push to other branch ok
   ```

35. `▶ denying`

36. Результат:

   ```text
   ▶ remote: WIP commits are not allowed on main
   ▶  ! [remote rejected] main -> main (pre-receive hook declined)
   ▶ accepted
   ```

37. Результат:

   ```text
   ▶ key key.pub
   ▶ ssh-ed25519 work laptop
   ▶ -----BEGIN OPENSSH PRIVATE KEY-----
   ▶ -rw-------
   ▶ -rw-r--r--
   ```

38. Результат:

   ```text
   ▶ user git
   ▶ hostname github.com
   ▶ id_personal
   ▶ github-work:company/app.git
   ```

39. Результат:

   ```text
   ▶ ssh -i ~/.ssh/id_work -o IdentitiesOnly=yes
   ▶ ssh -i ~/.ssh/id_work -o IdentitiesOnly=yes
   ▶ ssh -p 2222
   ```

40. Результат:

   ```text
   ▶ 1
   ▶ fatal
   ```

41. `git fetch` лише звертається до віддаленого репозиторію, завантажує відсутні об'єкти й оновлює гілки віддаленого відстеження (`origin/main` тощо) та `FETCH_HEAD`; ваші локальні гілки, індекс і робоче дерево не змінюються, тому fetch завжди безпечний. `git pull` — це fetch, після якого Git одразу інтегрує upstream-гілку в поточну: злиттям, rebase або fast-forward залежно від налаштувань. Pull зручний, але поєднує отримання даних з їх застосуванням без можливості спершу подивитися, і за неналаштованої стратегії може створити зайвий коміт злиття або почати rebase з конфліктами. Звичка робити спершу `git fetch`, потім `git log ..origin/main` чи `git diff ...origin/main`, а вже потім свідомо `merge --ff-only`, `rebase` чи `merge`, дає контроль і розуміння, що змінилося. Крім того, свіжий fetch потрібен для правильних даних «ahead/behind» у `git status` і для коректної роботи `--force-with-lease`.

42. Сервер за замовчуванням приймає оновлення гілки лише якщо новий коміт є нащадком поточного верхнього коміту гілки на сервері, тобто це fast-forward: так гарантується, що push не викидає чужих комітів. «Fetch first» означає, що на сервері є коміти, яких немає у вашому репозиторії (хтось надіслав їх раніше). «Non-fast-forward» означає, що ваша гілка розійшлася з серверною — наприклад, після rebase або amend вже надісланих комітів. У першому випадку правильно отримати зміни і інтегрувати їх: `git pull --rebase` (ваші коміти ляжуть поверх) або `git pull` зі злиттям, розв'язати конфлікти, якщо є, і повторити push. У другому випадку, якщо гілка ваша і переписування свідоме (власний PR після rebase), використовують `git push --force-with-lease`, бажано з `--force-if-includes`; для спільних гілок переписану історію не надсилають, а скасовують зміни через `revert`. Захищені гілки на хостингах взагалі забороняють force push.

43. `git push --force` безумовно встановлює віддалену гілку на ваш коміт, навіть якщо хтось уже надіслав туди нові коміти, — вони просто зникнуть з гілки на сервері. `--force-with-lease` перед оновленням перевіряє, що віддалена гілка досі вказує на той коміт, який ви очікуєте, — за замовчуванням на значення вашої гілки відстеження `origin/<гілка>`; якщо хтось оновив її після вашого останнього fetch, push відхиляється як «stale info», і ви не перезапишете чужу роботу випадково. Обмеження: якщо ви або ваш редактор/IDE зробили `git fetch` у фоні, `origin/<гілка>` вже містить чужі коміти, і lease пройде, хоча ви їх не бачили і не інтегрували. Для захисту від цього можна явно вказати очікуваний хеш (`--force-with-lease=branch:<hash>`) або додати `--force-if-includes`, що вимагає, щоб серверна верхівка була присутня в reflog вашої локальної гілки, тобто щоб ви її справді інтегрували. І все одно force push у спільні гілки слід заборонити правилами захисту на сервері.

44. У моделі з форками ви не маєте права запису в основний репозиторій проєкту, тому на хостингу створюється форк — ваша серверна копія, куди ви можете надсилати гілки. Локально клонують форк, тож `origin` вказує на нього, а основний репозиторій додають другим remote, за домовленістю `upstream`. Робочий цикл: `git fetch upstream` отримує свіжі зміни проєкту; нову гілку створюють від `upstream/main`; коміти надсилають у `origin` (`git push -u origin feature`); pull request відкривають з гілки форка в основний репозиторій; після злиття синхронізують свій `main` з `upstream/main` (fast-forward) і за потреби надсилають у `origin`. Два remote потрібні, бо читаєте ви з одного місця, а пишете в інше; refspec кожного remote записує гілки в окремий простір (`refs/remotes/origin/*` і `refs/remotes/upstream/*`), тож вони не змішуються. Для зручності upstream локальної гілки main можна налаштувати на `upstream/main`, а `remote.pushDefault=origin` — щоб push завжди йшов у форк.

45. Для SSH-адрес (`git@host:org/repo.git`) використовується пара ключів: приватний ключ лежить у `~/.ssh` з правами 600 і, бажано, захищений парольною фразою, яку тримає `ssh-agent` (на macOS — з Keychain); публічний ключ додається в налаштування облікового запису. Для різних облікових записів створюють різні ключі і псевдоніми `Host` у `~/.ssh/config` або задають `core.sshCommand` через умовні включення. Для HTTPS хостинги вимагають токен доступу замість пароля (на GitHub — fine-grained personal access token з мінімальними правами й терміном дії) або вхід через OAuth у браузері, який виконує Git Credential Manager. Зберігати токени слід через credential helper, що використовує системне сховище: `osxkeychain`, `manager`, `libsecret`; `cache` тримає їх у пам'яті обмежений час, а `store` записує відкритим текстом і небажаний. Не можна вписувати токени в URL remote чи в скрипти, комітити `.git-credentials`, використовувати один токен з широкими правами для CI. У CI краще застосовувати короткоживучі токени (OIDC, deploy keys з правами лише на читання).

46. Один з розв'язків:

   ```bash
   git init -q --bare server.git
   git clone -q server.git alice 2>/dev/null
   cd alice && echo "v1" > README && git add . && git commit -q -m "Initial" && git push -q origin main && cd ..
   git clone -q server.git bob
   cd alice && echo "api" > api.js && git add . && git commit -q -m "Alice: add API" && git push -q origin main && cd ..
   cd bob && echo "ui" > ui.js && git add . && git commit -q -m "Bob: add UI"
   git push -q origin main 2>/dev/null || echo "bob: push rejected"
   git pull -q --rebase
   git push -q origin main && echo "bob: pushed"
   cd ..
   git -C server.git log --format=%s --graph main
   ```

   Перевірка:

   ```text
   ▶ bob: push rejected
   ▶ bob: pushed
   ▶ * Bob: add UI
   ▶ * Alice: add API
   ▶ * Initial
   ```

47. Один з розв'язків:

   ```bash
   sync_fork() {
     git fetch -q upstream &&
     git switch -q main &&
     git merge -q --ff-only upstream/main &&
     git push -q origin main &&
     echo "synced to $(git log -1 --format=%s)"
   }
   git init -q --bare up.git
   git clone -q up.git maint 2>/dev/null && cd maint && git commit -q --allow-empty -m "v1" && git push -q origin main && cd ..
   git clone -q --bare up.git fork.git
   git clone -q fork.git me && cd me && git remote add upstream ../up.git && cd ..
   cd maint && git commit -q --allow-empty -m "v2" && git commit -q --allow-empty -m "v3" && git push -q origin main && cd ..
   cd me && sync_fork && cd ..
   git -C fork.git log --format=%s main | tr '\n' ' '; echo
   ```

   Перевірка:

   ```text
   ▶ synced to v3
   ▶ v3 v2 v1
   ```

48. Один з розв'язків:

   ```bash
   git init -q --bare server.git
   git clone -q server.git me 2>/dev/null && cd me
   git commit -q --allow-empty -m base && git push -q origin main
   git switch -q -c pr && git commit -q --allow-empty -m "pr: first" && git push -q -u origin pr
   cd .. && git clone -q -b pr server.git colleague
   cd colleague && git commit -q --allow-empty -m "pr: colleague" && git push -q && cd ../me
   git commit -q --amend --allow-empty -m "pr: first (reworded)"
   git push --force-with-lease 2>/dev/null || echo "lease protected colleague's commit"
   git fetch -q
   git rebase -q origin/pr 2>/dev/null || git rebase --skip > /dev/null 2>&1
   git log --format=%s | tr '\n' '|'; echo
   git push -q && echo "pushed without losing work"
   git -C ../server.git log --format=%s pr | tr '\n' '|'; echo
   ```

   Перевірка:

   ```text
   ▶ lease protected colleague's commit
   ▶ pr: first (reworded)|pr: colleague|pr: first|base|
   ▶ pushed without losing work
   ▶ pr: first (reworded)|pr: colleague|pr: first|base|
   ```

49. Один з розв'язків:

   ```bash
   git init -q --bare server.git
   git clone -q server.git a 2>/dev/null && cd a
   git commit -q --allow-empty -m base && git push -q origin main
   for b in f1 f2 f3; do git switch -q -c "$b" main; git commit -q --allow-empty -m "$b"; git push -q -u origin "$b"; done
   git switch -q main
   git push -q origin --delete f1 f3
   git fetch -q --prune
   git for-each-ref refs/heads --format='%(refname:short) %(upstream:track)' | awk '$2 == "[gone]" {print $1}' | xargs -n1 git branch -D -q
   git branch --format='%(refname:short) %(upstream:short)'
   ```

   Перевірка:

   ```text
   ▶ f2 origin/f2
   ▶ main origin/main
   ```

50. Один з розв'язків:

   ```bash
   git init -q --bare old.git
   git clone -q old.git dev 2>/dev/null && cd dev
   git commit -q --allow-empty -m base && git tag -a v1.0 -m v1.0
   git switch -q -c develop && git commit -q --allow-empty -m dev
   git push -q origin main develop v1.0 && cd ..
   git clone -q --mirror old.git transfer.git
   git init -q --bare new.git
   git -C transfer.git push -q --mirror ../new.git
   diff <(git -C old.git for-each-ref --format='%(objectname) %(refname)') <(git -C new.git for-each-ref --format='%(objectname) %(refname)') && echo "refs identical"
   cd dev
   git remote set-url origin ../new.git
   git fetch -q
   git remote get-url origin
   git switch -q main
   git status -sb | head -1
   ```

   Перевірка:

   ```text
   ▶ refs identical
   ▶ ../new.git
   ▶ ## main...origin/main
   ```
