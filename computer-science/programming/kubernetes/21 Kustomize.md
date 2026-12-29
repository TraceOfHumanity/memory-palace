# Kustomize

Той самий застосунок живе в трьох середовищах, і маніфести різняться п'ятьма рядками. Копіювати файли — означає одного дня виправити два з трьох. Kustomize, вбудований у `kubectl`, тримає одну основу й накладає на неї невеликі відмінності, лишаючи звичайний YAML без шаблонів.

Пов'язані нотатки: [[03 Імперативний і декларативний підходи в Kubernetes]], [[05 Маніфести, мітки і простори імен]], [[09 ConfigMap і Secret]], [[22 Helm]], [[23 GitOps і Argo CD]], [[Kubernetes — зміст]].

---

## 1. Будова

```text
app/
  base/
    deployment.yaml
    service.yaml
    kustomization.yaml
  overlays/
    stage/kustomization.yaml
    prod/kustomization.yaml
```

`app/base/deployment.yaml`:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata: { name: web }
spec:
  selector: { matchLabels: { app: web } }
  template:
    metadata: { labels: { app: web } }
    spec:
      containers:
        - name: web
          image: nginx
          envFrom: [{ configMapRef: { name: web } }]
          resources: { requests: { cpu: 10m, memory: 32Mi }, limits: { memory: 64Mi } }
```

`app/base/service.yaml`:

```yaml
apiVersion: v1
kind: Service
metadata: { name: web }
spec: { selector: { app: web }, ports: [{ port: 80 }] }
```

`app/base/kustomization.yaml`:

```yaml
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
resources: [deployment.yaml, service.yaml]
configMapGenerator:
  - name: web
    literals: [LOG_LEVEL=info]
images:
  - { name: nginx, newTag: 1.29-alpine }
```

`app/overlays/prod/kustomization.yaml`:

```yaml
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
resources: [../../base]
namePrefix: prod-
labels:
  - pairs: { env: prod }
    includeTemplates: true
replicas:
  - { name: web, count: 3 }
configMapGenerator:
  - name: web
    behavior: merge
    literals: [LOG_LEVEL=warn, CACHE=on]
patches:
  - target: { kind: Deployment, name: web }
    patch: |
      - op: replace
        path: /spec/template/spec/containers/0/resources/limits/memory
        value: 128Mi
```

```bash
kubectl kustomize app/overlays/prod
```

```text
apiVersion: v1
data:
  CACHE: "on"
  LOG_LEVEL: warn
kind: ConfigMap
metadata:
  labels:
    env: prod
  name: prod-web-m6c78tgg54
---
apiVersion: v1
kind: Service
metadata:
  labels:
    env: prod
  name: prod-web
spec:
  ports:
  - port: 80
  selector:
    app: web
---
apiVersion: apps/v1
kind: Deployment
metadata:
  labels:
    env: prod
  name: prod-web
spec:
  replicas: 3
  selector:
    matchLabels:
      app: web
  template:
    metadata:
      labels:
        app: web
        env: prod
    spec:
      containers:
      - envFrom:
        - configMapRef:
            name: prod-web-m6c78tgg54
        image: nginx:1.29-alpine
        name: web
        resources:
          limits:
            memory: 128Mi
          requests:
            cpu: 10m
            memory: 32Mi
```

## 2. Кілька способів зрозуміти

### Калька поверх креслення

Креслення (base) не чіпають. На кальці (overlay) малюють лише відмінності.

### Функція

`overlay(base) → yaml`. На вході й виході — справжні маніфести, без `{{ }}`. Кожен проміжний файл можна застосувати й перевірити окремо.

### Наслідування

Overlay успадковує й перевизначає. Overlay може стояти на іншому overlay.

### Ключовий приклад: змінити рівень журналу в проді

```bash
kubectl apply -k app/overlays/prod; kubectl rollout status deploy/prod-web | tail -1
sed -i 's/LOG_LEVEL=warn/LOG_LEVEL=error/' app/overlays/prod/kustomization.yaml
kubectl diff -k app/overlays/prod | grep -E '^[-+] .*(name: prod-web|LOG)'
kubectl apply -k app/overlays/prod; kubectl rollout status deploy/prod-web | tail -1
kubectl get cm -o name | grep prod-web
```

```text
configmap/prod-web-m6c78tgg54 created
service/prod-web created
deployment.apps/prod-web created
deployment "prod-web" successfully rolled out
-            name: prod-web-m6c78tgg54
+            name: prod-web-dk2gkf7f8t
+  LOG_LEVEL: error
+  name: prod-web-dk2gkf7f8t
configmap/prod-web-dk2gkf7f8t created
service/prod-web unchanged
deployment.apps/prod-web configured
deployment "prod-web" successfully rolled out
configmap/prod-web-dk2gkf7f8t
configmap/prod-web-m6c78tgg54
```

1. **Калька**: змінено один рядок на prod; stage і base недоторкані.
2. **Функція**: `diff` показав наслідок до застосування.
3. **Наслідування**: `CACHE=on` і ресурси лишилися.

**Урок:** ConfigMap отримав **нову назву** з хешем умісту, тому Deployment змінився й Pod перезапустилися самі. А старий ConfigMap лишився — і `rollout undo` поверне старі налаштування разом зі старими Pod.

## 3. Що вміє

| Поле | Дія |
|---|---|
| `resources` | файли, теки, адреси Git |
| `namespace`, `namePrefix`, `nameSuffix` | змінити всюди, з посиланнями |
| `labels`, `commonAnnotations` | додати всім |
| `images` | назва, тег, дайджест |
| `replicas` | кількість копій |
| `configMapGenerator`, `secretGenerator` | створити з файлів, `.env`, значень; додати хеш |
| `patches` | точкові зміни |
| `components` | необов'язкові набори (моніторинг, налагодження) |
| `replacements` | взяти значення з одного об'єкта й підставити в інший |

Kustomize **розуміє посилання**: перейменувавши ConfigMap, він виправить `configMapRef`, а перейменувавши Service — Ingress.

### Два види patches

**Злиття** — схоже на шматок маніфесту:

```yaml
patches:
  - patch: |
      apiVersion: apps/v1
      kind: Deployment
      metadata: { name: web }
      spec:
        template:
          spec:
            containers:
              - name: web
                env: [{ name: REGION, value: eu }]
```

**JSON 6902** — операції `add`, `replace`, `remove` за шляхом: для видалення й елементів списку. `/` у ключі записують як `~1`: `/metadata/annotations/example.com~1key`.

Видалити об'єкт основи:

```yaml
patches:
  - patch: |
      $patch: delete
      apiVersion: v1
      kind: Service
      metadata: { name: web }
```

## 4. Компоненти

```yaml
apiVersion: kustomize.config.k8s.io/v1alpha1
kind: Component
patches:
  - target: { kind: Deployment }
    patch: |
      - op: add
        path: /spec/template/metadata/annotations
        value: { prometheus.io/scrape: "true" }
```

Overlay вмикає його рядком `components: [../../components/monitoring]`. Зручно, коли набір потрібен stage й prod, але не dev.

## 5. У CI

```text
cd app/overlays/prod
kustomize edit set image ghcr.io/org/web=ghcr.io/org/web:sha-9f2c1ab
git commit -am "web sha-9f2c1ab" && git push
```

Перевірка всіх середовищ на кожен запит:

```bash
for o in app/overlays/*/; do kubectl kustomize "$o" | kubeconform -strict -; done
```

## 6. Секрети

`secretGenerator` читає файл, що не має потрапити в Git. У GitOps його замінюють SOPS або External Secrets.

## 7. Kustomize чи Helm

| | Kustomize | Helm |
|---|---|---|
| Підхід | накладки на YAML | шаблони зі змінними |
| Логіка | немає | умови, цикли, функції |
| Поширення чужим | незручно | пакунки з версіями |
| Відкат, список встановленого | немає (Git) | є |
| Поріг | низький | вищий |

Власні сервіси з кількома середовищами — Kustomize. Продукт для сторонніх або десятки однотипних сервісів — Helm. Можна разом: Kustomize поверх результату Helm (`helmCharts`, `--post-renderer`).

## Передбачте

**1.** Основу змінили: додали порт. Коли це потрапить у prod?

*Міркування:* overlay щоразу обчислюють з основи. Після наступного `apply -k` для prod. Тому зміна основи зачіпає **всі** середовища.

**2.** `labels` з `includeSelectors: true` додали до вже розгорнутого Deployment.

*Міркування:* зміниться `selector`, а він незмінний. Помилка. Тому `includeTemplates` без селекторів.

**3.** Patch націлено на `name: prod-web`, а `namePrefix: prod-` у тій самій накладці.

*Міркування:* patches бачать **початкові** назви. Ціль не знайдеться; `name: web`.

## Типові помилки

| Помилка | Чому так буває | Як правильно |
|---|---|---|
| `kubectl apply -f overlays/prod` | звична `-f` | `-k` |
| копія base у кожному overlay | «простіше» | лише відмінності |
| `disableNameSuffixHash: true` «для краси» | хеш дратує | втрачено автоматичний перезапуск |
| старі ConfigMap накопичуються | кожна зміна створює новий | `--prune` чи GitOps |
| `commonLabels` | старі приклади | застаріле, змінює селектори; `labels` |

## Коротко

- Base + overlay → звичайний YAML.
- Генератори додають хеш: конфіг і відкат працюють самі.
- `kubectl kustomize` — подивитися, `diff -k` — порівняти, `apply -k` — застосувати.
- Без шаблонів і логіки — це перевага.

## Задачі для закріплення

**Рівень 1. Поняття**

1. Чим base відрізняється від overlay?
2. Навіщо хеш у назві ConfigMap?
3. Яка команда лише покаже результат?
4. Як змінити тег образу, не чіпаючи Deployment?
5. Що робить `behavior: merge`?

**Рівень 2. Передбачити**

6. `namePrefix: a-` в одній накладці й `b-` у накладці поверх неї.
7. `replicas` для Deployment, яким керує HPA.
8. У `resources` файл, якого немає.
9. `namespace: shop` у накладці, а в основі є ClusterRole.
10. Patch `op: add`, `path: /spec/template/spec/containers/0/env/-`, а `env` відсутній.

**Рівень 3. Застосувати**

11. Накладка `dev`: одна копія, `LOG_LEVEL=debug`, без ресурсів.
12. Додайте sidecar у всі Deployment лише для prod.
13. Різні домени Ingress для stage і prod.
14. Тимчасове середовище для кожного запиту на злиття.
15. Перевірте, що зміна в base не змінила prod несподівано.

## Відповіді

**1.** Base — спільне для всіх; overlay — посилання на base плюс відмінності середовища.

**2.** Зміна вмісту дає нову назву, отже новий шаблон Pod, перезапуск і можливість відкату.

**3.** `kubectl kustomize DIR`.

**4.** `images: [{ name: ghcr.io/org/web, newTag: "1.5" }]`.

**5.** Додає або перевизначає ключі генератора з основи; `replace` замінює всі.

**6.** `b-a-web`.

**7.** Кожен `apply` скидатиме масштаб: прибрати.

**8.** Помилка збирання.

**9.** ClusterRole лишиться без простору: Kustomize знає, що він кластерний.

**10.** Помилка: немає списку, куди додавати. Спершу `add /spec/template/spec/containers/0/env` зі списком.

**11.** `replicas: [{ name: web, count: 1 }]`, `configMapGenerator` з `behavior: merge`, patch `op: remove, path: …/resources`.

**12.** `patches: [{ target: { kind: Deployment }, patch: "- op: add\n  path: /spec/template/spec/containers/-\n  value: { name: proxy, image: … }" }]`.

**13.** У кожній накладці patch `op: replace, path: /spec/rules/0/host, value: stage.example.com`.

**14.** Накладка `preview`, у CI: `kustomize edit set namespace pr-42`, `set image`, `kubectl create ns pr-42`, `apply -k`; після закриття — видалити простір.

**15.** У CI зібрати prod із гілки й з `main` та показати `diff` у коментарі до запиту.
