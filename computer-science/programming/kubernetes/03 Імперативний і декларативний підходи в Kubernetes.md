# Імперативний і декларативний підходи в Kubernetes

Керувати кластером можна трьома способами: командами, файлами з указаною дією та файлами з бажаним станом. На співбесіді питають, чим `create` відрізняється від `apply`; у роботі важливіше знати, що саме `apply` вважає своїм, чому інколи скасовує чужі зміни, а інколи мовчки їх лишає.

Пов'язані нотатки: [[02 Імперативний і декларативний підходи]], [[04 kubectl — щоденна робота]], [[05 Маніфести, мітки і простори імен]], [[21 Kustomize]], [[23 GitOps і Argo CD]], [[Kubernetes — зміст]].

---

## 1. Три способи

| Спосіб | Команди | Де істина | Для чого |
|---|---|---|---|
| **Імперативні команди** | `run`, `create deployment`, `expose`, `scale`, `set image`, `label`, `delete` | у кластері | спроби, іспит, аварія |
| **Імперативно з файлами** | `create -f`, `replace -f`, `delete -f` | у файлі, але дію обираєте ви | рідко |
| **Декларативно** | `apply -f`, `diff -f`, `apply -k` | у файлі | усе постійне |

## 2. Кілька способів зрозуміти

### Дієслово чи іменник

Імперативно: «**створи**, **збільш**, **видали**». Декларативно: «ось **стан**». У першому випадку ви мусите знати, що є зараз. У другому — лише чого хочете.

### Замовлення й рецепт

Рецепт провалиться, якщо крок уже виконано («розбийте яйце», а воно розбите). Замовлення можна повторити: офіціант скаже «вже несуть».

### Редагування спільного документа

Кілька людей змінюють один об'єкт: ви — образ, автомасштабування — кількість копій, інструмент безпеки — анотації. `apply` пам'ятає, які рядки ваші, і не чіпає чужих.

### Ключовий приклад: два запуски поспіль

`web.yaml`:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
  labels: { team: shop }
spec:
  replicas: 2
  selector: { matchLabels: { app: web } }
  template:
    metadata: { labels: { app: web } }
    spec:
      containers:
        - name: nginx
          image: nginx:1.28-alpine
```

```bash
echo "== create";  kubectl create -f web.yaml; kubectl create -f web.yaml
kubectl delete -f web.yaml >/dev/null
echo "== replace"; kubectl replace -f web.yaml
echo "== apply";   kubectl apply -f web.yaml; kubectl apply -f web.yaml
```

```text
== create
deployment.apps/web created
Error from server (AlreadyExists): error when creating "web.yaml": deployments.apps "web" already exists
== replace
Error from server (NotFound): error when replacing "web.yaml": deployments.apps "web" not found
== apply
deployment.apps/web created
deployment.apps/web unchanged
```

1. **Дієслово**: `create` потребує, щоб об'єкта не було, `replace` — щоб був. `apply` не вимагає нічого.
2. **Рецепт і замовлення**: повторний `create` — помилка, повторний `apply` — `unchanged`.
3. **Спільний документ**: `replace` замінив би весь об'єкт, `apply` — лише ваші поля.

**Урок:** `apply` ідемпотентний, тому його можна запускати з CI, з Git, хоч щохвилини. Цього досить, щоб будувати на ньому автоматизацію.

## 3. Імперативні команди: повний набір

```bash
kubectl create deployment api --image=nginx:1.28-alpine --replicas=2 --port=80
kubectl expose deployment api --port=80 --name=api
kubectl set image deployment/api nginx=nginx:1.29-alpine
kubectl set resources deployment/api --requests=cpu=50m,memory=32Mi --limits=memory=64Mi
kubectl set env deployment/api LOG_LEVEL=debug
kubectl scale deployment/api --replicas=3
kubectl label deployment/api tier=backend
kubectl annotate deployment/api owner=shop-team
kubectl rollout status deployment/api | tail -1
```

```text
deployment.apps/api created
service/api exposed
deployment.apps/api image updated
deployment.apps/api resource requirements updated
deployment.apps/api env updated
deployment.apps/api scaled
deployment.apps/api labeled
deployment.apps/api annotated
deployment "api" successfully rolled out
```

Дев'ять команд, і жодного сліду, крім історії оболонки. Який підсумковий стан? Лише кластер знає:

```bash
kubectl get deployment api -o json | jq -c '{replicas: .spec.replicas, image: .spec.template.spec.containers[0].image, env: .spec.template.spec.containers[0].env, labels: .metadata.labels}'
```

```text
{"replicas":3,"image":"nginx:1.29-alpine","env":[{"name":"LOG_LEVEL","value":"debug"}],"labels":{"app":"api","tier":"backend"}}
```

`kubectl run` створює **Pod**, а не Deployment. Старі статті, де він створював Deployment, застаріли.

### Міст: команда, що друкує YAML

```bash
kubectl create deployment api2 --image=nginx:1.29-alpine --replicas=2 --dry-run=client -o yaml
```

```text
apiVersion: apps/v1
kind: Deployment
metadata:
  labels:
    app: api2
  name: api2
spec:
  replicas: 2
  selector:
    matchLabels:
      app: api2
  strategy: {}
  template:
    metadata:
      labels:
        app: api2
    spec:
      containers:
      - image: nginx:1.29-alpine
        name: nginx
        resources: {}
status: {}
```

`--dry-run=client` нічого не надсилає. Так за секунди отримують правильну заготовку — на іспитах CKA й CKAD це головний прийом:

```bash
kubectl run tmp --image=busybox --dry-run=client -o yaml -- sleep 60 | head -12
kubectl create job once --image=busybox --dry-run=client -o yaml -- date | grep -E 'kind|restartPolicy'
kubectl create cronjob nightly --image=busybox --schedule='0 3 * * *' --dry-run=client -o yaml -- date | grep schedule
```

```text
apiVersion: v1
kind: Pod
metadata:
  labels:
    run: tmp
  name: tmp
spec:
  containers:
  - args:
    - sleep
    - "60"
    image: busybox
kind: Job
      restartPolicy: Never
  schedule: 0 3 * * *
```

## 4. Як apply вирішує, що змінити

Класичний `apply` порівнює **три** джерела:

1. ваш файл;
2. попередній застосований файл — він лежить в анотації об'єкта;
3. наявний стан.

| Поле у файлі | Було в попередньому | Дія |
|---|---|---|
| є | — | поставити значення з файлу |
| немає | було | **видалити** з кластера |
| немає | не було | не чіпати: чуже |

Перевіримо всі три рядки. У файлі є `team: shop`, `replicas: 2`:

```bash
kubectl annotate deployment web added-by=someone
kubectl scale deployment web --replicas=5
sed -i '/labels: { team: shop }/d' web.yaml
kubectl apply -f web.yaml
kubectl get deployment web -o json | jq -c '{replicas: .spec.replicas, team: .metadata.labels.team, addedBy: .metadata.annotations["added-by"]}'
```

```text
deployment.apps/web annotated
deployment.apps/web scaled
deployment.apps/web configured
{"replicas":2,"team":null,"addedBy":"someone"}
```

- `replicas` повернулося до 2: поле у файлі.
- `team` зникло: було в попередньому файлі, тепер немає.
- `added-by` лишилося: файл ніколи про нього не казав.

Якщо об'єкт створили через `create`, анотації з попереднім файлом немає. Перший `apply` попередить і додасть її; полів, яких бракує у файлі, він не видалить, бо не знатиме, що вони були ваші.

## 5. Server-side apply: власники полів

Новіший спосіб: злиття робить сервер і для кожного поля пам'ятає **власника**.

```bash
kubectl create deployment ssa --image=nginx:1.28-alpine --dry-run=client -o yaml > ssa.yaml
kubectl apply --server-side --field-manager=ci -f ssa.yaml
sed 's/1.28/1.29/' ssa.yaml | kubectl apply --server-side --field-manager=alex -f - 2>&1 | head -4
```

```text
deployment.apps/ssa serverside-applied
error: Apply failed with 1 conflict: conflict with "ci": .spec.template.spec.containers[name="nginx"].image
Please review the fields above--they currently have other managers. Here
are the ways you can resolve this warning:
* If you intend to manage all of these fields, please re-run the apply
```

Поле `image` належить `ci`, тож інший менеджер дістає **конфлікт**, а не мовчазне затирання. Варіанти: `--force-conflicts` — забрати поле собі; прибрати поле зі свого файлу; домовитися.

```bash
sed 's/1.28/1.29/' ssa.yaml | kubectl apply --server-side --field-manager=alex --force-conflicts -f -
kubectl get deployment ssa --show-managed-fields -o json | jq -r '.metadata.managedFields[] | "\(.manager) \(.operation)"'
```

```text
deployment.apps/ssa serverside-applied
alex Apply
ci Apply
```

Так працюють контролери, Argo CD і Terraform, коли ділять один об'єкт.

## 6. Перед застосуванням: побачити план

```bash
sed -i 's/1.28/1.29/; s/replicas: 2/replicas: 3/' web.yaml
kubectl diff -f web.yaml | grep -E '^[+-] '
```

```text
-  generation: 4
+  generation: 5
-  replicas: 2
+  replicas: 3
-      - image: nginx:1.28-alpine
+      - image: nginx:1.29-alpine
```

`diff` повертає код 1, коли є різниця: у CI це не помилка, а сигнал.

```bash
sed 's/name: web$/name: new/; s/replicas: 3/replicas: three/' web.yaml | kubectl apply --dry-run=server -f - 2>&1 | grep -oE 'json: .*'
sed 's/name: web$/name: new/; s/replicas:/replica:/' web.yaml | kubectl apply --dry-run=server -f - 2>&1 | grep -oE 'strict .*'
```

```text
json: cannot unmarshal string into Go struct field DeploymentSpec.spec.replicas of type int32
strict decoding error: unknown field "spec.replica"
```

`--dry-run=server` проходить справжню перевірку: типи, невідомі поля, права, політики. `--dry-run=client` більшості цього не бачить.

## 7. Видалення

`apply` не видаляє об'єктів, що зникли з файлів. Варіанти:

- `kubectl delete -f old.yaml` перед тим, як прибрати файл;
- `kubectl apply -f k8s/ --prune -l app=shop` — видалить об'єкти з міткою, яких немає у файлах; небезпечно, якщо помилитися з міткою;
- `--prune --applyset=…` — перелік зберігається в окремому об'єкті, точніше;
- Helm, Argo CD, Flux знають склад застосунку й прибирають самі.

## 8. Коли імперативно — правильно

- **Подивитися й розібратися**: `logs`, `exec`, `port-forward`, `debug`.
- **Аварія**: `kubectl rollout undo`, `scale --replicas=0`. Потім **обов'язково** перенести зміну в Git.
- **Разова дія**: `kubectl create job --from=cronjob/backup manual-1`.
- **Заготовка YAML**.
- **Іспит**, де рахують хвилини.

Правило команди: що має пережити сьогоднішній день — у файлі.

### Дрейф

Ручні зміни накопичуються: «у проді чомусь 5 копій». Виявити — `kubectl diff -f k8s/` за розкладом. Унеможливити — забрати права на запис у людей і лишити їх лише інструменту GitOps.

## Передбачте

**1.** У файлі немає `replicas`. HPA виставив 8. Виконали `kubectl apply`. Скільки копій?

*Міркування:* поля у файлі немає й не було. Чуже поле не чіпають: 8.

**2.** `replicas: 3` у файлі було, HPA виставив 8, поле з файлу прибрали й виконали класичний `apply`. Скільки?

*Міркування:* поле було в попередньому файлі, тепер немає, тож його **видаляють**, а сервер ставить типове значення — 1. Небезпечний момент: копій на мить стане одна.

```bash
kubectl scale deployment web --replicas=4
sed -i '/replicas:/d' web.yaml; kubectl apply -f web.yaml
kubectl get deployment web -o jsonpath='{.spec.replicas}{"\n"}'
```

```text
deployment.apps/web scaled
deployment.apps/web configured
1
```

Обхід: спершу `kubectl apply edit-last-applied` і прибрати поле звідти, або перейти на server-side apply, де поле просто втратить одного з власників.

**3.** `kubectl edit deployment web` змінив образ. Наступний `apply` зі старим файлом. Що буде?

*Міркування:* `image` у файлі є — повернеться значення з файлу. Ручну правку втрачено.

## Типові помилки

| Помилка | Чому так роблять | Наслідок і порада |
|---|---|---|
| мішати `create` і `apply` | обидва створюють | перший `apply` не видалить зайвого; завжди `apply` |
| `kubectl edit` у продакшні | швидко | зникне після наступного розгортання; змінювати файл |
| `replicas` у файлі разом із HPA | «так у прикладі» | кожен `apply` скидає масштаб; прибрати поле |
| `replace --force` | «щоб точно» | видаляє й створює знову: простій |
| `--dry-run=client` як перевірка | «пройшло ж» | сервер може відхилити; `--dry-run=server` |

## Шпаргалка

```text
kubectl create deploy NAME --image=IMG --dry-run=client -o yaml > d.yaml
kubectl diff -f d.yaml
kubectl apply --dry-run=server -f d.yaml
kubectl apply -f d.yaml
kubectl apply -f dir/ -R
kubectl apply --server-side --field-manager=ci -f d.yaml
kubectl get deploy NAME --show-managed-fields -o yaml
kubectl rollout undo deploy/NAME
```

## Задачі для закріплення

**Рівень 1. Розподілити**

1. `kubectl scale deploy web --replicas=3`
2. `kubectl apply -k overlays/prod`
3. `kubectl replace -f web.yaml`
4. `kubectl diff -f web.yaml`
5. `kubectl run x --image=busybox --dry-run=client -o yaml`

**Рівень 2. Передбачити**

6. `kubectl create -f d.yaml` двічі.
7. `apply` з файлом, де прибрали одну змінну оточення.
8. Мітку додали через `kubectl label`, у файлі її немає, виконали `apply`.
9. З теки прибрали `service.yaml` і виконали `kubectl apply -f dir/`.
10. Два CI застосовують той самий Deployment через `--server-side` з різними менеджерами й різними образами.

**Рівень 3. Зробити й пояснити**

11. Отримайте YAML для Service, що веде на Deployment `web`, без ручного набору.
12. Відновіть файл із кластера, якщо його загублено. Що треба прибрати?
13. Колега виправив аварію через `kubectl set image`. Що зробити далі?
14. Як у CI відрізнити «різниці немає» від «помилка» в `kubectl diff`?
15. Поясніть за хвилину різницю підходів і чому Kubernetes схиляє до декларативного.

## Відповіді

**1.** Імперативна команда.

**2.** Декларативно.

**3.** Імперативно з файлом.

**4.** Декларативний світ: порівняння бажаного з наявним, нічого не змінює.

**5.** Імперативна команда, результат якої — декларативний файл.

**6.** Друга завершиться `AlreadyExists`.

**7.** Змінну видалять із Deployment (була в попередньому файлі), почнеться оновлення Pod.

**8.** Мітка лишиться.

**9.** Service лишиться в кластері: `apply` не прибирає відсутнього.

**10.** Другий дістане конфлікт власників.

**11.**

```bash
kubectl expose deployment web --port=80 --dry-run=client -o yaml
```

```text
apiVersion: v1
kind: Service
metadata:
  name: web
spec:
  ports:
  - port: 80
    protocol: TCP
    targetPort: 80
  selector:
    app: web
status:
  loadBalancer: {}
```

**12.** `kubectl get deploy web -o yaml`, прибрати `status`, `uid`, `resourceVersion`, `creationTimestamp`, `generation`, `managedFields`, анотації `last-applied-configuration` і `deployment.kubernetes.io/revision`, а також типові значення, які додав сервер.

**13.** Внести той самий образ у файл, переглянути й застосувати; переконатися, що `kubectl diff` порожній. Інакше наступне розгортання поверне поламану версію.

**14.** За кодом: 0 — різниці немає, 1 — є, більше 1 — помилка.

**15.** Імперативно я кажу, що зробити, і відповідаю за порядок та початковий стан. Декларативно описую результат, а кроки обчислює система, тому повтор безпечний, а опис живе в Git. Kubernetes і сам побудовано на порівнянні бажаного з дійсним: `apply` лише записує бажане, а контролери підтримують його й після команди.
