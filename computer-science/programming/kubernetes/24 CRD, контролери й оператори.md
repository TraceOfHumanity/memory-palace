# CRD, контролери й оператори

Kubernetes знає Deployment, але не знає, що таке «кластер PostgreSQL» чи «сертифікат». Його можна навчити: CRD додає новий вид об'єкта, а контролер — поведінку. Разом із знаннями про конкретну систему це називають оператором. Найкоротший шлях зрозуміти — написати свій.

Пов'язані нотатки: [[02 Архітектура кластера]], [[05 Маніфести, мітки і простори імен]], [[14 StatefulSet і бази в кластері]], [[19 RBAC і службові акаунти]], [[Kubernetes — зміст]].

---

## 1. Три шари

| Шар | Що дає |
|---|---|
| **CRD** (CustomResourceDefinition) | новий вид: API, перевірку, зберігання, `kubectl get` |
| **CR** (custom resource) | конкретний об'єкт цього виду |
| **Контролер** | цикл, що робить об'єкт справжнім |

CRD без контролера — просто таблиця в базі: записи є, нічого не відбувається.

## 2. Кілька способів зрозуміти

### Новий бланк і новий чиновник

CRD друкує бланк. CR — заповнений бланк. Контролер — чиновник, який їх читає й діє.

### Знання адміністратора у програмі

Оператор PostgreSQL знає, як зробити копію перед оновленням і вибрати нового лідера. Те, що людина робить за інструкцією, він робить у циклі.

### Той самий механізм

Вбудовані Deployment і ReplicaSet працюють так само. Ваш контролер нічим не гірший за вбудований.

### Ключовий приклад: вид Website

Хочемо писати так:

`site.yaml`:

```yaml
apiVersion: demo.example.com/v1
kind: Website
metadata: { name: hello }
spec: { text: "Hello from a custom resource", replicas: 2 }
```

Спершу — бланк:

`crd.yaml`:

```yaml
apiVersion: apiextensions.k8s.io/v1
kind: CustomResourceDefinition
metadata: { name: websites.demo.example.com }
spec:
  group: demo.example.com
  scope: Namespaced
  names: { kind: Website, plural: websites, singular: website, shortNames: [web] }
  versions:
    - name: v1
      served: true
      storage: true
      subresources: { status: {} }
      additionalPrinterColumns:
        - { name: Text, type: string, jsonPath: .spec.text }
        - { name: Ready, type: integer, jsonPath: .status.ready }
      schema:
        openAPIV3Schema:
          type: object
          required: [spec]
          properties:
            spec:
              type: object
              required: [text]
              properties:
                text: { type: string, minLength: 1, maxLength: 200 }
                replicas: { type: integer, minimum: 1, maximum: 5, default: 1 }
              x-kubernetes-validations:
                - rule: "!self.text.contains('<')"
                  message: "text must not contain HTML"
            status:
              type: object
              properties: { ready: { type: integer } }
```

```bash
kubectl apply -f crd.yaml; kubectl wait --for=condition=Established crd/websites.demo.example.com --timeout=30s
kubectl apply -f site.yaml; kubectl get web
kubectl explain website.spec | tail -8
sed 's/replicas: 2/replicas: 50/; s/Hello from/<b>/' site.yaml | kubectl apply -f - 2>&1 | grep -oE 'spec.*'
```

```text
customresourcedefinition.apiextensions.k8s.io/websites.demo.example.com created
customresourcedefinition.apiextensions.k8s.io/websites.demo.example.com condition met
website.demo.example.com/hello created
NAME    TEXT                           READY
hello   Hello from a custom resource
FIELDS:
  replicas	<integer>
    <no description>

  text	<string> -required-
    <no description>

spec.replicas: Invalid value: 50: spec.replicas in body should be less than or equal to 5
spec: Invalid value: text must not contain HTML
```

Об'єкт є, перевірка працює, `explain` теж — і **жодного Pod**. Потрібен чиновник:

`controller.sh`:

```bash
reconcile() {
  local name=$1 obj uid text replicas
  obj=$(kubectl get website "$name" -o json 2>/dev/null) || return 0
  uid=$(jq -r .metadata.uid <<<"$obj"); text=$(jq -r .spec.text <<<"$obj"); replicas=$(jq -r .spec.replicas <<<"$obj")
  kubectl apply -f - >/dev/null <<YAML
apiVersion: v1
kind: ConfigMap
metadata:
  name: site-$name
  ownerReferences: [{ apiVersion: demo.example.com/v1, kind: Website, name: $name, uid: $uid, controller: true }]
data: { index.html: "$text" }
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: site-$name
  ownerReferences: [{ apiVersion: demo.example.com/v1, kind: Website, name: $name, uid: $uid, controller: true }]
spec:
  replicas: $replicas
  selector: { matchLabels: { site: $name } }
  template:
    metadata: { labels: { site: $name }, annotations: { hash: "$(md5sum <<<"$text" | cut -c1-8)" } }
    spec:
      volumes: [{ name: html, configMap: { name: site-$name } }]
      containers:
        - name: nginx
          image: nginx:1.29-alpine
          volumeMounts: [{ name: html, mountPath: /usr/share/nginx/html }]
YAML
  local ready; ready=$(kubectl get deploy "site-$name" -o jsonpath='{.status.readyReplicas}')
  kubectl patch website "$name" --subresource=status --type=merge -p "{\"status\":{\"ready\":${ready:-0}}}" >/dev/null
}
while true; do
  for name in $(kubectl get websites -o jsonpath='{.items[*].metadata.name}'); do reconcile "$name"; done
  sleep 1
done
```

```bash
bash controller.sh >/dev/null 2>&1 & CTL=$!
sleep 9; kubectl get web; kubectl exec deploy/site-hello -- cat /usr/share/nginx/html/index.html; echo
kubectl delete deploy site-hello >/dev/null; sleep 6; kubectl get deploy site-hello --no-headers | awk '{print "відновлено:", $1, $2}'
kubectl patch website hello --type=merge -p '{"spec":{"replicas":3}}' >/dev/null; sleep 6; kubectl get web
kubectl delete website hello >/dev/null; sleep 4; kubectl get deploy,cm -l '!x' -o name | grep site || echo "усе прибрано"
kill $CTL
```

```text
NAME    TEXT                           READY
hello   Hello from a custom resource   2
Hello from a custom resource
відновлено: site-hello 2/2
NAME    TEXT                           READY
hello   Hello from a custom resource   3
усе прибрано
```

1. **Бланк і чиновник**: до запуску скрипта об'єкт нічого не робив.
2. **Знання**: скрипт знає, з чого складається сайт; користувач — лише текст.
3. **Механізм**: видалений Deployment повернувся, як Pod у ReplicaSet; прибирання зробив збирач сміття за `ownerReferences`.

**Урок:** контролер — це функція `reconcile(name)`: прочитати бажане, довести наявне до нього, записати `status`. Вона **не питає, що сталося**, а дивиться, що є.

## 3. Правила доброго контролера

- **Реагувати на стан, а не на подію** (*level-triggered*). Пропущена подія не страшна.
- **Ідемпотентність**: другий виклик поспіль нічого не змінює.
- **`ownerReferences`** — для прибирання; **finalizer** — для зовнішнього (DNS, бакет): об'єкт не зникне, доки контролер не прибере й не зніме позначку.
- **`status`** — підресурс: користувач пише `spec`, контролер — `status`. З `conditions` і `observedGeneration`.
- Помилка — повторити із зростаючою паузою.
- Кілька копій контролера — вибір лідера через `Lease`.
- Мінімальні права в RBAC.

Наш скрипт опитує щосекунди. Справжні беруть `watch` з локальним кешем (*informer*) і чергою: тисячі об'єктів майже без запитів до API.

## 4. Чим пишуть

| Інструмент | Мова |
|---|---|
| **controller-runtime**, Kubebuilder, Operator SDK | Go — стандарт |
| **kopf** | Python |
| **kube-rs** | Rust |
| **Java Operator SDK** | Java |
| **@kubernetes/client-node** | TypeScript — бібліотека |
| **Metacontroller**, **kro**, **Crossplane** | композиція без власного циклу |

```text
func (r *WebsiteReconciler) Reconcile(ctx, req) (ctrl.Result, error) {
    var site demov1.Website
    if err := r.Get(ctx, req.NamespacedName, &site); err != nil {
        return ctrl.Result{}, client.IgnoreNotFound(err)
    }
    ...
    return ctrl.Result{RequeueAfter: time.Minute}, nil
}
```

## 5. Оператори, які варто знати

| Оператор | Види |
|---|---|
| cert-manager | `Certificate`, `ClusterIssuer` |
| Prometheus Operator | `ServiceMonitor`, `PrometheusRule` |
| CloudNativePG | `Cluster`, `Backup` |
| Strimzi | `Kafka`, `KafkaTopic` |
| External Secrets | `ExternalSecret` |
| Argo CD | `Application` |
| Crossplane | хмарні ресурси як об'єкти |

Перед установленням чужого оператора: які права просить (часто майже `cluster-admin`), хто підтримує, як оновлювати, що буде з даними, якщо його видалити.

## 6. Версії CRD

`v1alpha1` → `v1beta1` → `v1`. Зберігається одна версія (`storage: true`), решту перетворює вебхук конверсії. Поля лише додають. Зміна схеми не перевіряє вже збережених об'єктів.

**Видалення CRD видаляє всі його об'єкти** в усьому кластері — а з ними, через власників, і бази даних.

## 7. Коли не писати оператор

- Досить Deployment і Helm.
- Є готовий.
- Логіка запускається раз: Job.
- Команда не готова підтримувати його роками.

Пишуть, коли є повторювані дії з станом, і внутрішня платформа хоче дати командам простий об'єкт замість трьохсот рядків YAML.

## Передбачте

**1.** Контролер вимкнули на годину, за цей час створили 5 і видалили 2 об'єкти. Що після ввімкнення?

*Міркування:* він дивиться на поточний стан, а не журнал. Створить усе для наявних; залежні видалених уже прибрав збирач сміття.

**2.** Оператор видалили, а об'єкт із його finalizer видаляють.

*Міркування:* зняти позначку нікому. `Terminating` назавжди, доки не зняти вручну.

**3.** Контролер змінює `spec` власного об'єкта на кожному проході.

*Міркування:* зміна викликає новий прохід. Нескінченний цикл.

## Типові помилки

| Помилка | Чому так думають | Як насправді |
|---|---|---|
| «CRD щось робить» | об'єкт же створено | лише зберігання |
| логіка «якщо подія CREATE» | природно | події губляться; дивитися на стан |
| немає `ownerReferences` | «приберемо самі» | сироти |
| видалити CRD, щоб «перевстановити» | схоже на перезапуск | зникнуть усі об'єкти |
| оператор із `cluster-admin` | так у документації | прочитати й звузити |

## Коротко

- CRD — вид, CR — об'єкт, контролер — цикл, оператор — контролер зі знаннями.
- `reconcile`: бажане → наявне → `status`.
- Стан, а не події; ідемпотентно; власники та finalizer.
- Спершу шукати готовий.

## Задачі для закріплення

**Рівень 1. Поняття**

1. Чим CRD відрізняється від CR?
2. Що таке оператор?
3. Навіщо `status` окремим підресурсом?
4. Для чого finalizer?
5. Що станеться з об'єктами після видалення CRD?

**Рівень 2. Пояснити**

6. `no matches for kind "Certificate" in version "cert-manager.io/v1"`.
7. Після видалення `Website` лишився запис DNS.
8. Дві копії контролера створюють об'єкти двічі.
9. Користувач змінив Deployment, яким керує оператор, і зміна зникла.
10. `kubectl get website` показує порожню колонку `READY`.

**Рівень 3. Застосувати**

11. Додайте до CRD поле `host` і подумайте, що має створити контролер.
12. Опишіть reconcile для `Backup` з розкладом.
13. Спроєктуйте об'єкт `App` для внутрішньої платформи.
14. Які права потрібні контролеру Website?
15. Оцініть: оператор чи Helm chart для розгортання вебзастосунку зі своїм Redis.

## Відповіді

**1.** CRD описує новий вид, CR — конкретний об'єкт.

**2.** Контролер, що втілює знання про експлуатацію певної системи.

**3.** Різні права, зміна `status` не збільшує `generation`, користувач і контролер не перетирають один одного.

**4.** Затримати видалення, доки не прибрано зовнішні ресурси.

**5.** Їх буде видалено всі.

**6.** Не встановлено CRD: спершу cert-manager.

**7.** Зовнішнє не прибирається збирачем сміття: потрібен finalizer.

**8.** Немає вибору лідера або ідемпотентності.

**9.** Контролер повернув бажане: змінювати CR.

**10.** `status` ще не записано: контролер не працює або не має права на `websites/status`.

**11.** `host: { type: string }`; контролер додає Service та HTTPRoute або Ingress, а для TLS — `Certificate`.

**12.** Прочитати `spec.schedule`; переконатися, що існує CronJob з потрібним шаблоном; порахувати останню успішну копію; записати `status.lastSuccessfulTime` та умову `Ready`; видалити застарілі.

**13.** `image`, `port`, `host`, `size: small|medium|large`, `env`, `database: true`. Усе інше (проби, PDB, безпека, моніторинг) — розумні типові значення.

**14.** `websites` — get, list, watch; `websites/status` — patch; `deployments`, `configmaps` — get, list, watch, create, patch; `leases` — для лідера; `events` — create.

**15.** Helm: дія разова, стану для керування немає. Оператор виправданий, якщо Redis — кластер із перемиканням лідера, і тоді береться готовий.
