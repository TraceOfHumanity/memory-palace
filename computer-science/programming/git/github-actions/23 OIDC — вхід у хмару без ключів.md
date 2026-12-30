# OIDC — вхід у хмару без ключів

Ключ AWS у секретах діє роками, і його крадіжка помітна лише в рахунку. OpenID Connect прибирає ключ зовсім: GitHub видає job паспорт із підписом «я workflow deploy з гілки main репозиторію acme/shop», хмара звіряє підпис і дає доступ на годину. Красти нічого.

Пов'язані нотатки: [[20 Секрети в GitHub Actions]], [[21 GITHUB_TOKEN і permissions]], [[24 Environments і розгортання]], [[25 Релізи й публікація пакетів]], [[GitHub Actions — зміст]].

---

## 1. Обмін

```text
job                      GitHub (issuer)                 хмара
 │  дай паспорт ───────►   │                               │
 │  ◄── JWT, підписаний    │                               │
 │  JWT + назва ролі ──────────────────────────────────►   │
 │                         │ ◄── відкриті ключі підпису ── │
 │                         │     перевірка: iss, aud, sub  │
 │  ◄───────────────────────── тимчасовий ключ, 1 година   │
```

Наперед у хмарі один раз записують: «довіряю підписам `token.actions.githubusercontent.com`, якщо `sub` дорівнює такому-то». Жодного секрету ні там, ні там.

## 2. Що в паспорті

JWT — три частини через крапку: заголовок, дані, підпис. Дані читає будь-хто, підробити їх без ключа GitHub неможливо.

```json
{
  "iss": "https://token.actions.githubusercontent.com",
  "aud": "sts.amazonaws.com",
  "sub": "repo:acme@1001/shop@2002:environment:production",
  "repository": "acme/shop",
  "repository_id": "2002",
  "ref": "refs/heads/main",
  "environment": "production",
  "event_name": "push",
  "job_workflow_ref": "acme/platform/.github/workflows/deploy.yml@refs/heads/main",
  "runner_environment": "github-hosted",
  "exp": 1798650600
}
```

| Поле (claim) | Відповідає на питання |
|---|---|
| `iss` | хто видав |
| `aud` | для кого; щоб токен для AWS не спрацював в іншому місці |
| `sub` | хто пред'являє |
| `exp` | доки дійсний (хвилини) |
| `job_workflow_ref` | який саме reusable workflow |

**Формат `sub`** залежить від job:

| Job | `sub` |
|---|---|
| гілка | `repo:acme/shop:ref:refs/heads/main` |
| тег | `repo:acme/shop:ref:refs/tags/v1.4.0` |
| PR | `repo:acme/shop:pull_request` |
| має `environment` | `repo:acme/shop:environment:production` |

Репозиторії, створені або перейменовані після 15 липня 2026 року, мають **незмінний** `sub` із числовими ідентифікаторами: `repo:acme@1001/shop@2002:…`. Навіщо: якщо організацію `acme` видалять, хтось зареєструє таку саму назву, створить `shop`, і старе правило впустить його. Число не повторюється.

Подивитися свій `sub` перед налаштуванням хмари:

```yaml
jobs:
  whoami:
    runs-on: ubuntu-latest
    permissions:
      id-token: write
    steps:
      - run: |
          curl -fsS -H "Authorization: bearer $ACTIONS_ID_TOKEN_REQUEST_TOKEN" \
            "$ACTIONS_ID_TOKEN_REQUEST_URL&audience=debug" \
            | jq -r '.value | split(".")[1] | gsub("-";"+") | gsub("_";"/") | @base64d | fromjson | .sub'
```

## 3. AWS

У хмарі створюють постачальника OIDC і роль із політикою довіри. `trust-policy.json`:

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Principal": {
      "Federated": "arn:aws:iam::123456789012:oidc-provider/token.actions.githubusercontent.com"
    },
    "Action": "sts:AssumeRoleWithWebIdentity",
    "Condition": {
      "StringEquals": {
        "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
        "token.actions.githubusercontent.com:sub": "repo:acme@1001/shop@2002:environment:production"
      }
    }
  }]
}
```

`.github/workflows/aws.yml`:

```yaml
name: AWS
on:
  push:
    branches: [main]

permissions:
  contents: read

jobs:
  deploy:
    runs-on: ubuntu-latest
    environment: production
    permissions:
      contents: read
      id-token: write
    steps:
      - uses: actions/checkout@v7
      - uses: aws-actions/configure-aws-credentials@v6
        with:
          role-to-assume: arn:aws:iam::123456789012:role/shop-deploy
          aws-region: eu-central-1
      - run: aws s3 sync dist "s3://shop-production"
```

Номер облікового запису й назва ролі — не секрети: без правильного токена вони марні.

`id-token: write` не дає права щось писати. Воно дозволяє **попросити паспорт**.

### Ключовий приклад: Not authorized to perform sts:AssumeRoleWithWebIdentity

Роль створено, політика написана, а вхід відхилено.

1. **Звірити рядок.** У політиці `sub` — `…:ref:refs/heads/main`. Job має `environment: production`, тож GitHub надсилає `…:environment:production`. Environment **витісняє** гілку із `sub`.
2. **Пройти список перевірок.** Чи є `id-token: write` (інакше помилка раніше: «Unable to get ACTIONS_ID_TOKEN_REQUEST_URL»)? Чи збігається `aud`? Чи `StringEquals`, а не `StringLike`, коли є зірочка? Чи новий формат `sub` з ідентифікаторами?
3. **Подивитися на факт.** Надрукувати власний `sub` (крок вище) або знайти відхилений запит у CloudTrail, де він записаний дослівно.

**Урок:** `sub` — рядок, який порівнюють посимвольно. Не вгадуйте його, а надрукуйте.

## 4. Скільки довіряти

| Умова на `sub` | Хто увійде |
|---|---|
| `repo:acme/*` | будь-який репозиторій організації, будь-яка гілка |
| `repo:acme/shop:*` | будь-яка гілка й **pull request** |
| `repo:acme/shop:ref:refs/heads/main` | лише `main` |
| `repo:acme/shop:environment:production` | лише job, що пройшов правила environment |

Другий рядок — найпоширеніша діра: розробник відкриває PR зі зміненим workflow і отримує продакшн. Найкращий вибір — environment: він додає схвалення й обмеження гілок.

Окремі ролі: `shop-plan` лише для читання (доступна PR), `shop-deploy` — для environment. PR з fork паспорта не отримає взагалі: `id-token: write` йому не дають.

Якщо організація має один спільний deploy-workflow, перевіряють `job_workflow_ref`: «пускати кого завгодно з `acme`, але лише через наш перевірений файл». AWS бачить тільки стандартні поля, тому там `job_workflow_ref` вбудовують у сам `sub` через налаштування репозиторію.

## 5. Google Cloud, Azure, інші

```yaml
jobs:
  gcp:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      id-token: write
    steps:
      - uses: actions/checkout@v7
      - uses: google-github-actions/auth@v3
        with:
          workload_identity_provider: projects/123456789/locations/global/workloadIdentityPools/github/providers/shop
          service_account: deploy@acme-shop.iam.gserviceaccount.com
      - run: gcloud run deploy shop --image "europe-docker.pkg.dev/acme-shop/app/shop@$DIGEST" --region europe-west1
        env:
          DIGEST: ${{ vars.DIGEST }}
```

| Хто приймає | Назва |
|---|---|
| AWS | IAM OIDC provider + role |
| Google Cloud | Workload Identity Federation |
| Azure | federated credentials, `azure/login` |
| HashiCorp Vault | метод `jwt` |
| npm, PyPI, RubyGems, crates.io | trusted publishing |
| Kubernetes | налаштування OIDC в API-сервері |

## 6. Коли OIDC не допоможе

- Сервіс не приймає OIDC. Тоді — сховище секретів, у яке вхід через OIDC, або короткий ключ за розкладом.
- Сам крок шкідливий: він використає тимчасовий ключ, поки job іде. OIDC скорочує **час** крадіжки, а не робить код безпечним.
- Довгий deploy: ключ живе годину. Продовжують `role-duration-seconds` або вдруге входять.

## 7. Кілька способів зрозуміти

- **Паспорт замість ключа.** Ключ від квартири відчиняє двері кожному, хто його тримає. Паспорт перевіряє консьєрж: хто, звідки, чи не прострочений.
- **Підпис.** Хмара не питає GitHub «чи правда?». Вона перевіряє підпис відкритим ключем, як підпис коміту.
- **Делегування довіри.** «Я вірю GitHub, що це гілка `main`; а GitHub вірить моїм правилам гілок». Тому слабкі правила гілок — слабкий захист хмари.

## 8. Передбачте

1. Є `id-token: write`, немає `contents: read`. Репозиторій приватний.

*Міркування:* хмара пустить, але checkout упаде.

2. Перейменували репозиторій `shop` → `store`.

*Міркування:* `sub` змінився: нова назва, а після перейменування ще й формат із числами. Вхід відхилено, доки не оновлять політику.

3. Умова `StringEquals` із `repo:acme/shop:*`.

*Міркування:* не збіжиться нічого: зірочка тут буквальна. Потрібно `StringLike`.

## 9. Типові помилки

| Помилка | Чому так | Як правильно |
|---|---|---|
| `Unable to get ACTIONS_ID_TOKEN_REQUEST_URL` | немає `id-token: write` | додати на job |
| `Not authorized … AssumeRoleWithWebIdentity` | `sub` не збігся | надрукувати й порівняти |
| `repo:acme/shop:*` | пускає PR | environment |
| Немає умови на `sub` | увійде **будь-який** репозиторій GitHub | завжди обмежувати |
| Старий ключ лишили «про запас» | увесь виграш втрачено | видалити |
| Одна роль на все | PR може викладати | окремі ролі |

## 10. Задачі

### Рівень 1

1. Яке право потрібне job?
2. Що означає `aud`?
3. Чи є ARN ролі секретом?
4. Скільки діє тимчасовий ключ AWS типово?
5. Хто підписує токен?

### Рівень 2

6. Запишіть старий `sub` для тегу `v2.0.0`.
7. Як зміниться `sub`, якщо додати `environment: staging`?
8. Роль для `terraform plan` у PR. Яка умова?
9. Навіщо числові ідентифікатори в `sub`?
10. Чому PR із fork не може скористатися роллю?

### Рівень 3

11. Політика без умови на `sub`, лише `aud`. Опишіть атаку.
12. П'ятдесят репозиторіїв викладають через один reusable workflow. Як пустити тільки його?
13. Міграція з ключів на OIDC без простою: кроки.
14. Чому OIDC не захищає від шкідливого `postinstall` у тому ж job? Як перебудувати?
15. Порівняйте збиток: викрадений ключ користувача IAM і викрадений тимчасовий ключ.

## Відповіді

1. `id-token: write`.
2. Одержувач: токен призначено саме цьому сервісу.
3. Ні.
4. Одну годину.
5. GitHub, ключами `token.actions.githubusercontent.com`.
6. `repo:acme/shop:ref:refs/tags/v2.0.0`.
7. Стане `…:environment:staging`, гілка зникне.
8. `sub` дорівнює `repo:acme/shop:pull_request`, роль лише для читання.
9. Назву можуть зайняти після видалення, число — ні.
10. Йому не дають `id-token: write`.
11. Будь-хто створює власний репозиторій, просить токен із тим самим `aud` і входить у вашу роль.
12. Перевіряти `job_workflow_ref`; в AWS — додати його до `sub` через налаштування claims.
13. Створити постачальника й роль; додати вхід через OIDC у паралельний job і перевірити; перемкнути deploy; переконатися, що ключ не використовується; вимкнути, потім видалити.
14. Скрипт працює, коли ключ уже в середовищі. Збирання без `id-token` в одному job, викладання готового артефакту — в іншому.
15. Перший діє, доки не помітять, звідусіль. Другий — до години, з обмеженими правами, і в журналі видно конкретний запуск.
