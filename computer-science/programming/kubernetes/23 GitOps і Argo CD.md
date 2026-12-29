# GitOps і Argo CD

`kubectl apply` із ноутбука працює, доки ніхто не питає: що саме зараз у продакшні, хто це змінив і як повернути вчорашнє. GitOps відповідає на всі три питання одним рішенням: бажаний стан лежить у Git, а програма в кластері сама тягне його й виправляє розбіжності.

Пов'язані нотатки: [[03 Імперативний і декларативний підходи в Kubernetes]], [[21 Kustomize]], [[22 Helm]], [[27 Стратегії розгортання]], [[19 RBAC і службові акаунти]], [[Kubernetes — зміст]].

---

## 1. Чотири принципи

1. **Декларативно**: увесь стан описано.
2. **З версіями**: опис у Git, незмінна історія.
3. **Тягнеться автоматично**: агент у кластері сам забирає зміни.
4. **Узгоджується безперервно**: агент порівнює й виправляє.

## 2. Push і pull

```text
push:  Git ─► CI ──kubectl apply──► кластер        CI має ключі від кластера
pull:  Git ◄── агент у кластері ─► API-сервер      ключів назовні немає
```

| | Push з CI | Pull (GitOps) |
|---|---|---|
| Доступ до кластера | у CI, цінна здобич | лише в агента всередині |
| Ручна зміна в кластері | лишиться непоміченою | помітить і поверне |
| Що зараз розгорнуто | дивитися журнали CI | гілка в Git |
| Відкат | перезапустити старий запуск | `git revert` |
| Новий кластер | запустити всі конвеєри | указати на репозиторій |

## 3. Кілька способів зрозуміти

### Ще один контролер

Deployment узгоджує Pod із шаблоном. Argo CD узгоджує **кластер із Git**. Той самий цикл, поверхом вище.

### Термостат

Хтось відчинив вікно (`kubectl edit`) — термостат поверне температуру.

### Бухгалтерія

Кожна зміна має автора, час, причину й підпис рецензента. Зміна без запису не існує.

### Ключовий приклад: цикл узгодження в десять рядків

Зрозуміти GitOps найлегше, написавши його:

`repo/app.yaml`:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata: { name: site }
spec:
  replicas: 2
  selector: { matchLabels: { app: site } }
  template:
    metadata: { labels: { app: site } }
    spec: { containers: [{ name: nginx, image: "nginx:1.29-alpine" }] }
```

```bash
git config --global init.defaultBranch main; git config --global user.name dev; git config --global user.email dev@example.com
git -C repo init -q; git -C repo add .; git -C repo commit -qm "site: 2 replicas"
git clone -q repo agent
cat > sync.sh <<'SH'
git -C agent pull -q
if kubectl diff -f agent/app.yaml >/dev/null 2>&1; then echo "$(git -C agent rev-parse --short HEAD) Synced"
else echo "$(git -C agent rev-parse --short HEAD) OutOfSync -> apply"; kubectl apply --server-side --force-conflicts --field-manager=agent -f agent/app.yaml >/dev/null; fi
SH
state() { kubectl get deploy site -o jsonpath='  у кластері копій: {.spec.replicas}{"\n"}'; }
bash sync.sh; bash sync.sh; state
sed -i 's/replicas: 2/replicas: 3/' repo/app.yaml; git -C repo commit -qam "site: 3 replicas"; bash sync.sh; state
kubectl scale deploy site --replicas=9 >/dev/null; state; bash sync.sh; state
git -C repo revert --no-edit HEAD >/dev/null; bash sync.sh; state
git -C repo log --format='%h %s' | sed 's/^[0-9a-f]* /- /'
```

```text
749d50a OutOfSync -> apply
749d50a Synced
  у кластері копій: 2
3b781e6 OutOfSync -> apply
  у кластері копій: 3
  у кластері копій: 9
3b781e6 OutOfSync -> apply
  у кластері копій: 3
e1576e2 OutOfSync -> apply
  у кластері копій: 2
- Revert "site: 3 replicas"
- site: 3 replicas
- site: 2 replicas
```

1. **Контролер**: порівняти бажане з наявним, виправити, повторити.
2. **Термостат**: ручні дев'ять копій зникли на наступному циклі.
3. **Бухгалтерія**: відкат — ще один запис, а не стирання історії.

**Урок:** Argo CD і Flux — це цей цикл плюс інтерфейс, права, хвилі, перевірка здоров'я та сотні застосунків.

## 4. Argo CD

```yaml
apiVersion: argoproj.io/v1alpha1
kind: Application
metadata:
  name: shop-prod
  namespace: argocd
spec:
  project: shop
  source:
    repoURL: https://github.com/org/deploy.git
    targetRevision: main
    path: apps/shop/overlays/prod
  destination:
    server: https://kubernetes.default.svc
    namespace: shop
  syncPolicy:
    automated: { prune: true, selfHeal: true }
    syncOptions: [CreateNamespace=true, ServerSideApply=true]
    retry: { limit: 5, backoff: { duration: 10s, factor: 2, maxDuration: 3m } }
```

Два незалежні стани:

| Sync | Health |
|---|---|
| `Synced` — кластер = Git | `Healthy` — працює |
| `OutOfSync` — різниця | `Progressing`, `Degraded`, `Missing` |

`Synced` + `Degraded` — цілком можливо: Git застосовано точно, а образ не запускається.

- `automated` — застосовувати самому; без нього — кнопка.
- `prune` — видаляти те, що зникло з Git. Типово **вимкнено**.
- `selfHeal` — повертати ручні зміни.
- Опитування Git — раз на кілька хвилин або вебхук.

### Порядок

**Хвилі**: анотація `argocd.argoproj.io/sync-wave: "-1"` — раніше, `"1"` — пізніше; наступна чекає здоров'я попередньої. **Hooks**: Job з `argocd.argoproj.io/hook: PreSync` — міграція бази.

### Багато застосунків

- **App of Apps**: Application, що вказує на теку з іншими Application.
- **ApplicationSet**: генерує їх — на кожну теку, кластер чи запит на злиття:

```yaml
apiVersion: argoproj.io/v1alpha1
kind: ApplicationSet
metadata: { name: apps, namespace: argocd }
spec:
  goTemplate: true
  generators:
    - git:
        repoURL: https://github.com/org/deploy.git
        revision: main
        directories: [{ path: apps/*/overlays/prod }]
  template:
    metadata: { name: "{{index .path.segments 1}}-prod" }
    spec:
      project: default
      source: { repoURL: https://github.com/org/deploy.git, targetRevision: main, path: "{{.path.path}}" }
      destination: { server: https://kubernetes.default.svc, namespace: "{{index .path.segments 1}}" }
```

**AppProject** обмежує: з яких репозиторіїв, у які простори й які види об'єктів команда може розгортати.

## 5. Flux

Той самий принцип набором невеликих контролерів, без власного вебінтерфейсу:

```yaml
apiVersion: source.toolkit.fluxcd.io/v1
kind: GitRepository
metadata: { name: deploy, namespace: flux-system }
spec: { interval: 1m, url: https://github.com/org/deploy, ref: { branch: main } }
---
apiVersion: kustomize.toolkit.fluxcd.io/v1
kind: Kustomization
metadata: { name: shop, namespace: flux-system }
spec:
  interval: 10m
  path: ./apps/shop/overlays/prod
  prune: true
  wait: true
  sourceRef: { kind: GitRepository, name: deploy }
```

| | Argo CD | Flux |
|---|---|---|
| Інтерфейс | сильний вебінтерфейс | консоль |
| Helm | рендерить у YAML (`helm list` порожній) | справжні release |
| Модель | центр для багатьох кластерів | агент у кожному |
| Вибір | видимість для команд | мінімалізм, автоматика платформи |

## 6. Повний шлях зміни

```text
код ─► CI: тести, образ sha-9f2c1ab, підпис ─► PR у репозиторій розгортання (новий тег)
    ─► рев'ю, злиття ─► Argo CD: sync ─► health ─► сповіщення
```

- **Два репозиторії**: код і розгортання. Інакше зміна тегу запускає CI, що змінює тег…
- Середовища — **теки**, а не гілки: злиття гілок середовищ тягне чужі відмінності.
- Просування stage → prod — запит на злиття, що копіює тег.
- Тег змінює CI, Renovate або Argo CD Image Updater.

## 7. Секрети в Git

| Спосіб | У Git лежить |
|---|---|
| **External Secrets Operator** | посилання на Vault, AWS Secrets Manager |
| **SOPS** | файл, зашифрований ключем KMS чи age |
| **Sealed Secrets** | об'єкт, який розшифрує лише кластер |

## 8. Коли GitOps заважає

- HPA змінює `replicas`, а Git каже інше: прибрати поле або `ignoreDifferences`.
- Контролери дописують поля: `ServerSideApply=true`.
- Термінове виправлення: змінити в кластері й **одразу** в Git, або вимкнути автоматику для одного застосунку. `selfHeal` поверне старе за секунди.
- `argocd app rollback` не працює з автоматичною синхронізацією: робіть `git revert`.
- Перше встановлення самого Argo CD — усе-таки імперативне.

## Передбачте

**1.** `selfHeal: false`, хтось виконав `kubectl scale --replicas=5`. Що покаже Argo CD?

*Міркування:* різницю помітить, але не виправить. `OutOfSync`, п'ять копій лишаться до наступної зміни в Git чи ручної синхронізації.

**2.** Видалили файл `service.yaml` з Git, `prune: false`.

*Міркування:* Service лишиться, застосунок стане `OutOfSync` з позначкою «requires pruning».

**3.** Git недоступний годину. Що із застосунками?

*Міркування:* агент не бачить нового, але кластер працює самостійно. Нічого, лише немає нових розгортань.

## Типові помилки

| Помилка | Чому так буває | Як правильно |
|---|---|---|
| CI робить `kubectl apply` поруч з Argo CD | «звикли» | два керівники борються; один |
| гілка на середовище | схоже на код | теки з накладками |
| тег `latest` | зручно | Git не змінився — розгортання не буде |
| `prune` без захисту бази | «чистота» | `Prune=false` на PVC і простір |
| усі мають admin в Argo CD | «лише дивляться» | це права на весь кластер |

## Коротко

- Git — єдине джерело істини; агент тягне й виправляє.
- Sync ≠ Health.
- `automated + prune + selfHeal` — повний GitOps.
- Відкат — `git revert`.
- Код і розгортання — окремі репозиторії, середовища — теки.

## Задачі для закріплення

**Рівень 1. Поняття**

1. Назвіть чотири принципи.
2. Чим pull безпечніший за push?
3. Що таке drift?
4. Що означає `OutOfSync` + `Healthy`?
5. Для чого `prune`?

**Рівень 2. Ситуації**

6. Після злиття нічого не змінилося за хвилину.
7. Застосунок вічно `OutOfSync` у полі `replicas`.
8. `Synced`, але `Degraded`.
9. Інженер виправив аварію `kubectl edit`, за десять секунд усе повернулося.
10. Об'єкт CRD і його екземпляр в одному застосунку, перший sync падає.

**Рівень 3. Спроєктувати**

11. Структура репозиторію для трьох сервісів і двох середовищ.
12. Процес просування версії зі stage у prod.
13. Тимчасове середовище на кожен запит на злиття.
14. Відновлення кластера з нуля. Що дає GitOps, а чого — ні?
15. Переведіть наявний кластер, керований уручну, на GitOps.

## Відповіді

**1.** Декларативність, версії в Git, автоматичне отримання, безперервне узгодження.

**2.** Ключі від кластера не виходять за його межі.

**3.** Розбіжність між описаним і справжнім станом.

**4.** У Git інше, ніж у кластері, але те, що працює, — здорове.

**5.** Видаляти об'єкти, яких більше немає в Git.

**6.** Опитування ще не відбулося: зачекати, вебхук або `argocd app sync`; перевірити, чи та гілка й шлях.

**7.** HPA: прибрати `replicas` з маніфесту.

**8.** Опис застосовано, Pod не працюють: дивитися події й журнали.

**9.** `selfHeal`. Змінювати в Git або тимчасово вимкнути автоматику.

**10.** Екземпляр застосовують раніше, ніж з'явився вид. CRD у ранішу хвилю або `SkipDryRunOnMissingResource=true`.

**11.** `apps/<сервіс>/{base,overlays/stage,overlays/prod}`, `platform/` для спільного, `clusters/<кластер>/` для Application.

**12.** CI ставить тег у `stage`; автоматичні перевірки; бот відкриває запит зі зміною тегу в `prod`; рев'ю; злиття; хвилі та аналіз метрик.

**13.** ApplicationSet з генератором `pullRequest`: простір `pr-<номер>`, тег — коміт; після закриття — `prune` прибере все.

**14.** Дає всі об'єкти: встановити Argo CD, указати на репозиторій. Не дає даних (томи, бази), ключів розшифрування, DNS, самого кластера (Terraform).

**15.** Експортувати й очистити маніфести; застосунок без `automated`; довести `diff` до порожнього; увімкнути `automated`, потім `selfHeal`, наприкінці `prune`; забрати в людей права на запис.
