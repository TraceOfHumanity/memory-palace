# GITHUB_TOKEN і permissions

Кожен job отримує тимчасовий ключ від вашого репозиторію, навіть якщо не просив. Чи може він переписати `main`, залежить від одного блоку — `permissions`. Чотири рядки в ньому відділяють «шкідлива залежність прочитала відкритий код» від «шкідлива залежність випустила реліз».

Пов'язані нотатки: [[20 Секрети в GitHub Actions]], [[22 Безпека workflow]], [[03 Події запуску workflow]], [[31 Автоматизація репозиторію]], [[GitHub Actions — зміст]].

---

## 1. Що це за токен

На початку кожного job GitHub створює токен для власного застосунку Actions, обмежений **цим** репозиторієм. Він зникає разом із job (на машинах GitHub — не пізніше ніж за 6 годин, на власних — за 24).

Доступний як `${{ secrets.GITHUB_TOKEN }}` або `${{ github.token }}`. Програмам на кшталт `gh` його треба передати явно:

```yaml
jobs:
  comment:
    if: github.event_name == 'pull_request'
    runs-on: ubuntu-latest
    permissions:
      pull-requests: write
    steps:
      - run: gh pr comment "$PR" --repo "$GITHUB_REPOSITORY" --body "Build is ready"
        env:
          GH_TOKEN: ${{ github.token }}
          PR: ${{ github.event.pull_request.number }}
```

Actions на зразок `checkout` беруть його самі: у них `token` має типове значення `${{ github.token }}`. Тому токен «не передавали», а він однаково використаний.

## 2. permissions

```yaml
permissions:
  contents: read
```

**Правило, яке все пояснює:** щойно ви назвали хоч одне право, усі неназвані стають `none`.

| Право | Для чого `write` |
|---|---|
| `contents` | коміти, теги, релізи |
| `pull-requests` | коментарі, мітки, створення PR |
| `issues` | issues та їхні коментарі |
| `packages` | публікація в GitHub Packages і GHCR |
| `id-token` | запит OIDC-токена |
| `pages` | GitHub Pages |
| `deployments` | записи про розгортання |
| `checks`, `statuses` | результати перевірок |
| `security-events` | результати сканування |
| `actions` | скасування й запуск workflow, видалення кешу |
| `attestations` | підписані свідчення |

Значення: `read`, `write` (містить `read`), `none`. Скорочення: `permissions: {}` — нічого, `read-all`, `write-all`.

Блок на job **замінює** блок workflow повністю, а не доповнює.

### Ключовий приклад: Resource not accessible by integration

```yaml
permissions:
  contents: read
jobs:
  label:
    runs-on: ubuntu-latest
    permissions:
      pull-requests: write
    steps:
      - uses: actions/checkout@v7
      - run: gh pr edit "$PR" --add-label ready
        env:
          GH_TOKEN: ${{ github.token }}
          PR: ${{ github.event.pull_request.number }}
```

У приватному репозиторії checkout падає: `Repository not found`. Прав ніби додали, а не забрали.

1. **Через заміну.** Блок job не додається до верхнього, а витісняє його. Діє лише `pull-requests: write`, отже `contents: none`.
2. **Через журнал.** У **Set up job** є розділ `GITHUB_TOKEN Permissions` з реальним переліком. Там видно `PullRequests: write`, `Metadata: read` і більше нічого.
3. **Через перелік дій.** Випишіть, що робить job: читає код → `contents: read`; змінює PR → `pull-requests: write`. Обидва мають бути в **одному** блоці.

**Урок:** `permissions: contents: read` на workflow, а job, якому треба більше, перелічує **все** потрібне заново.

## 3. Типове значення

Якщо `permissions` не написано, діє налаштування репозиторію чи організації: **Settings → Actions → General → Workflow permissions**. Нові репозиторії мають «read repository contents and packages», старі могли лишитися з повним записом. Не покладайтеся: пишіть блок у кожному файлі.

Налаштування — типове, а не стеля: workflow може попросити `write` сам. Стелею є:

- PR із fork: усе `write` знижується до `read`;
- PR від Dependabot: лише читання;
- викликаний reusable workflow: не більше, ніж має викликач.

Окремий перемикач **Allow GitHub Actions to create and approve pull requests** вимкнено типово: без нього створення PR токеном завершиться помилкою навіть із `pull-requests: write`.

## 4. Чого токен не може

| Обмеження | Обхід |
|---|---|
| лише свій репозиторій | GitHub App |
| його коміти не запускають workflow | GitHub App, `workflow_dispatch` |
| не змінює файли в `.github/workflows` | GitHub App з правом `workflows` |
| не обходить правила гілки | App у списку винятків |
| не читає дані організації | GitHub App |

Правило про незапуск захищає від нескінченного кола: бот комітить → запускається → комітить. PR, який створив такий токен, матиме запуски, що чекають на натискання **Approve**.

## 5. GitHub App чи PAT

```yaml
jobs:
  bump:
    runs-on: ubuntu-latest
    steps:
      - id: app
        uses: actions/create-github-app-token@v3
        with:
          client-id: ${{ vars.BOT_CLIENT_ID }}
          private-key: ${{ secrets.BOT_PRIVATE_KEY }}
          repositories: shop,infra
          permission-contents: write
      - uses: actions/checkout@v7
        with:
          repository: acme/infra
          token: ${{ steps.app.outputs.token }}
```

| | `GITHUB_TOKEN` | GitHub App | PAT |
|---|---|---|---|
| Чий | Actions | застосунку | **людини** |
| Живе | до кінця job | 1 година | місяці |
| Репозиторії | один | де встановлено | усі, що бачить людина (classic) |
| Запускає workflow | ні | так | так |
| Людина звільнилася | — | — | усе зламалося |

PAT — останній вибір, і якщо він неминучий, то fine-grained, на один репозиторій, із терміном дії.

## 6. Коміт від бота

```yaml
jobs:
  format:
    runs-on: ubuntu-latest
    permissions:
      contents: write
    steps:
      - uses: actions/checkout@v7
      - run: npx prettier --write .
      - run: |
          git config user.name "github-actions[bot]"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
          git diff --quiet && exit 0
          git commit -am "Format code"
          git push
```

`git diff --quiet && exit 0` рятує від помилки «nothing to commit». Токен для push лишив checkout (`persist-credentials`).

## 7. Кілька способів зрозуміти

- **Перепустка на день.** Токен — перепустка, що діє до кінця зміни. `permissions` — перелік дверей. Назвали одні двері — решта замкнені.
- **Білий список.** Порожній блок — нічого не можна; кожен рядок — дозвіл, який можна обґрунтувати.
- **Радіус вибуху.** Уявіть, що крок зламано. Що він зробить із цим токеном? Відповідь — рівно ваш список `write`.

## 8. Передбачте

1. `permissions: id-token: write` на job і checkout приватного репозиторію.

*Міркування:* checkout упаде: `contents` стало `none`. У публічному пройде: код читається й без прав.

2. Workflow створює тег `v1.5.0` стандартним токеном. Чи запуститься `on: push: tags`?

*Міркування:* ні.

3. PR із fork, у job `pull-requests: write`. Чи з'явиться коментар?

*Міркування:* ні, 403: право знижено до читання.

## 9. Типові помилки

| Помилка | Чому так | Як правильно |
|---|---|---|
| `Resource not accessible by integration` | бракує права | назвати його на job |
| Після додавання одного права зламалося інше | неназвані — `none` | повний перелік |
| `permissions: write-all` | найбільший збиток | конкретні права |
| `gh: To use GitHub CLI … set GH_TOKEN` | токен не передано | `env: GH_TOKEN` |
| Реліз створено, а публікація не стартувала | події токена мовчать | App або в тому ж workflow |
| PAT працівника в секретах | залежність від людини | GitHub App |

## 10. Задачі

### Рівень 1

1. Скільки живе `GITHUB_TOKEN`?
2. Що стається з правами, яких не названо?
3. Яке право потрібне для створення релізу?
4. Як передати токен у `gh`?
5. Де в журналі видно реальні права?

### Рівень 2

6. Права для job: checkout, публікація в GHCR, OIDC.
7. Прибрати всі права в job, що лише перевіряє рядок.
8. Чому блок job не «додає» права?
9. Workflow має комітити в інший репозиторій. Що взяти?
10. Чому бот не може оновити `.github/workflows/ci.yml`?

### Рівень 3

11. Release-workflow створює тег, інший workflow на тег публікує пакет і не стартує. Три виходи.
12. Організація вмикає «read-only» типово. Що зламається і як знайти заздалегідь?
13. Порівняйте збиток від шкідливого кроку з `contents: read` та з `contents: write` + `id-token: write`.
14. Чому GitHub App кращий за PAT у двох вимірах: час і належність?
15. Коментар на PR із fork: як дати його без `pull_request_target` з кодом PR?

## Відповіді

1. До кінця job, але не довше 6 годин на машинах GitHub.
2. Стають `none`.
3. `contents: write`.
4. `env: GH_TOKEN: ${{ github.token }}`.
5. **Set up job → GITHUB_TOKEN Permissions**.
6. `contents: read`, `packages: write`, `id-token: write`.
7. `permissions: {}`.
8. Він замінює верхній блок цілком.
9. Токен GitHub App, встановленого на той репозиторій.
10. Стандартний токен не має права змінювати workflow; потрібен App із правом `workflows`.
11. Публікувати в тому самому workflow (job після створення тегу); створювати тег токеном App; викликати публікацію через `gh workflow run`.
12. Усе, що писало без явного блоку: релізи, коментарі, пакети. Знайти файли без `permissions` пошуком і додати блоки до зміни.
13. Перший прочитає код. Другий змінить код чи реліз і отримає доступ до хмари від імені workflow.
14. Токен App живе годину, а не місяці; належить застосунку, а не людині.
15. `pull_request` зберігає номер і звіт артефактом; `workflow_run` з `pull-requests: write` перевіряє їх як дані й коментує.
