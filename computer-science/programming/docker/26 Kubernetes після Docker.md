# Kubernetes після Docker

Kubernetes керує контейнерами на багатьох машинах. Після Docker у ньому знайомі й образи, і порти, і томи, але одиниці інші, а декларативний підхід доведено до кінця: кластер безперервно зводить дійсність до опису. Ця нотатка не замінює курсу з Kubernetes. Вона показує міст: що чому відповідає й чим відрізняються `kubectl create` та `kubectl apply` — питання, яке ставлять усім, хто пише в резюме «Docker».

Пов'язані нотатки: [[02 Імперативний і декларативний підходи]], [[13 YAML для Docker]], [[16 Один застосунок двома способами]], [[25 Docker Swarm]], [[Docker — зміст]].

---

## 1. Що чому відповідає

| Docker / Compose | Kubernetes |
|---|---|
| контейнер | контейнер у **Pod** |
| `services.api` з `replicas` | **Deployment** (керує ReplicaSet, а той — Pod) |
| ім'я сервісу в мережі | **Service** |
| `ports` | Service типу `NodePort`, `LoadBalancer` або **Ingress / Gateway** |
| `environment`, `configs` | **ConfigMap** |
| `secrets` | **Secret** |
| іменований том | **PersistentVolumeClaim** |
| `healthcheck` | `livenessProbe`, `readinessProbe`, `startupProbe` |
| `mem_limit`, `cpus` | `resources.limits`, `resources.requests` |
| назва проєкту | **Namespace** |
| база з даними | **StatefulSet** |
| `mode: global` у Swarm | **DaemonSet** |
| разове завдання | **Job**, **CronJob** |
| `command` | `args`; а `entrypoint` → `command` |

**Pod** — найменша одиниця: один або кілька контейнерів зі спільними мережею й томами. Вони завжди на одній машині й бачать одне одного через `localhost`.

## 2. Кілька способів думати

### Замовлення в ресторані

Маніфест — замовлення, API-сервер — офіціант, що записує, контролери — кухня. Ви не йдете на кухню.

### Цикл

```js
while (true) {
  const desired = await api.getSpec();
  const actual = await cluster.getState();
  await reconcile(desired, actual);
}
```

Кожен контролер — такий цикл для свого виду об'єктів.

### Шафа з описами

Уся система — база даних (`etcd`) з бажаними станами й програми, що змушують світ їй відповідати.

### Ключовий приклад: той самий вебсервіс трьома способами

Kubernetes офіційно розрізняє три способи.

**1. Імперативні команди**

```bash
kubectl create deployment web --image=nginx:1.28-alpine --replicas=2
kubectl expose deployment web --port=80
kubectl rollout status deployment/web --timeout=90s | tail -1
kubectl get deploy,svc web -o custom-columns=KIND:.kind,NAME:.metadata.name
```

```text
deployment.apps/web created
service/web exposed
deployment "web" successfully rolled out
KIND         NAME
Deployment   web
Service      web
```

```bash
kubectl create deployment web --image=nginx:1.29-alpine; echo "exit $?"
kubectl delete deployment,service web
```

```text
error: failed to create deployment: deployments.apps "web" already exists
exit 1
deployment.apps "web" deleted from default namespace
service "web" deleted from default namespace
```

Повторити не можна: об'єкт уже є.

**2. Імперативно з файлом**: `kubectl create -f`, `kubectl replace -f`. Опис у файлі, але дію обираєте ви, і `replace` затирає чужі зміни.

**3. Декларативно**

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
spec:
  replicas: 2
  selector:
    matchLabels: { app: web }
  template:
    metadata:
      labels: { app: web }
    spec:
      containers:
        - name: nginx
          image: nginx:1.28-alpine
          ports:
            - containerPort: 80
          readinessProbe:
            httpGet: { path: /, port: 80 }
            periodSeconds: 1
          resources:
            requests: { cpu: 50m, memory: 32Mi }
            limits: { memory: 64Mi }
---
apiVersion: v1
kind: Service
metadata:
  name: web
spec:
  selector: { app: web }
  ports:
    - port: 80
```

```bash
kubectl apply -f web.yaml
kubectl apply -f web.yaml
kubectl rollout status deployment/web --timeout=90s | tail -1
```

```text
deployment.apps/web created
service/web created
deployment.apps/web unchanged
service/web unchanged
deployment "web" successfully rolled out
```

`created`, а вдруге — `unchanged`.

**Урок:** `create` каже «створи», `apply` — «нехай буде так». Команда `kubectl apply` та сама для створення, зміни й повторення.

## 3. Кластер справді стежить

```bash
kubectl get pods -l app=web -o name
kubectl delete pod -l app=web >/dev/null
kubectl rollout status deployment/web --timeout=60s | tail -1
kubectl get pods -l app=web -o name
```

```text
pod/web-7f6757fc4f-8c4ct
pod/web-7f6757fc4f-rn5hk
deployment "web" successfully rolled out
pod/web-7f6757fc4f-zhhb5
pod/web-7f6757fc4f-zps8c
```

Обидва Pod видалено — обидва замінено без жодної нашої дії. У Compose довелося б виконати `up`.

## 4. Перегляд різниці, дрейф

```bash
sed 's/nginx:1.28/nginx:1.29/; s/replicas: 2/replicas: 3/' web.yaml > web2.yaml
kubectl diff -f web2.yaml | grep -E '^[-+] ' 
kubectl apply -f web2.yaml
kubectl rollout status deployment/web --timeout=90s | tail -1
kubectl get deploy web -o jsonpath='{.spec.replicas} {.spec.template.spec.containers[0].image}{"\n"}'
```

```text
-  generation: 1
+  generation: 2
-  replicas: 2
+  replicas: 3
-      - image: nginx:1.28-alpine
+      - image: nginx:1.29-alpine
deployment.apps/web configured
service/web unchanged
deployment "web" successfully rolled out
3 nginx:1.29-alpine
```

Тепер хтось змінює руками:

```bash
kubectl scale deployment web --replicas=5
kubectl annotate deployment web note=manual
kubectl apply -f web2.yaml | head -1
kubectl get deploy web -o jsonpath='{.spec.replicas} {.metadata.annotations.note}{"\n"}'
```

```text
deployment.apps/web scaled
deployment.apps/web annotated
deployment.apps/web configured
3 manual
```

`replicas` повернулося до 3: поле є у файлі. Анотація лишилася: файл про неї мовчить. `apply` робить **тристороннє злиття**: файл, попередній застосований файл і наявний стан. Керує він лише тими полями, які колись задав.

Звідси порада: якщо копіями керує автомасштабування, поле `replicas` з маніфесту прибирають, інакше кожен `apply` скидатиме число.

## 5. Поступове оновлення й відкат

```bash
kubectl set image deployment/web nginx=nginx:no-such-tag
kubectl rollout status deployment/web --timeout=8s 2>&1 | tail -1
kubectl get pods -l app=web --no-headers | awk '{print $2, $3}' | sort | uniq -c
kubectl rollout undo deployment/web
kubectl rollout status deployment/web --timeout=60s | tail -1
kubectl rollout history deployment/web | tail -n +2
```

```text
deployment.apps/web image updated
error: timed out waiting for the condition
   1 0/1 ErrImagePull
   3 1/1 Running
deployment.apps/web rolled back
deployment "web" successfully rolled out
REVISION  CHANGE-CAUSE
1         <none>
3         <none>
4         <none>
```

Зламаний образ не поклав сервіс: старі копії працюють, доки нова не готова. `rollout undo` — імперативний відкат: у файлі лишилася інша версія. У командах, що працюють через Git, відкочують коміт.

## 6. Доступ до застосунку

```bash
kubectl run probe --image=busybox:1.37 --restart=Never --rm -i --quiet -- wget -qO- http://web | grep title
kubectl exec deploy/web -- nginx -v
kubectl logs deploy/web --tail=1 | cut -c1-60
```

```text
<title>Welcome to nginx!</title>
nginx version: nginx/1.29.8
Found 3 pods, using pod/web-cffdd8dbb-d7gbc
10.244.0.1 - - [29/Dec/2026:18:05:33 +0000] "GET / HTTP/1.1"
```

| Тип Service | Доступний |
|---|---|
| `ClusterIP` (типовий) | лише в кластері |
| `NodePort` | на порту кожного вузла |
| `LoadBalancer` | через балансувальник хмари |

HTTP-маршрути за доменом і шляхом — Ingress або новіший Gateway API. Для налагодження: `kubectl port-forward svc/web 8080:80`.

## 7. Конфігурація й секрети

```bash
kubectl create configmap app --from-literal=LOG_LEVEL=info --dry-run=client -o yaml
kubectl create secret generic db --from-literal=password=not-a-real-password
kubectl get secret db -o jsonpath='{.data.password}' | base64 -d; echo
```

```text
apiVersion: v1
data:
  LOG_LEVEL: info
kind: ConfigMap
metadata:
  name: app
secret/db created
not-a-real-password
```

Дві важливі речі:

- `--dry-run=client -o yaml` перетворює імперативну команду на декларативний файл. Найшвидший спосіб отримати заготовку, зокрема на іспитах CKA і CKAD.
- Secret — це base64, **а не шифрування**. Захищають права доступу (RBAC), шифрування `etcd`, зовнішні сховища (External Secrets, Sealed Secrets).

## 8. Проби

| Проба | Питання | Невдача |
|---|---|---|
| `startupProbe` | чи запустився? | інші проби чекають; зрештою перезапуск |
| `livenessProbe` | чи не завис? | перезапуск контейнера |
| `readinessProbe` | чи приймає запити? | вилучити з Service, без перезапуску |

`HEALTHCHECK` з Dockerfile Kubernetes ігнорує.

`requests` — скільки зарезервувати, за ними планувальник обирає вузол. `limits` — стеля: процесор пригальмують, за пам'ять уб'ють (`OOMKilled`, 137).

## 9. Таблиця команд

| Docker | kubectl |
|---|---|
| `docker ps` | `kubectl get pods` |
| `docker logs -f web` | `kubectl logs -f deploy/web` |
| `docker exec -it web sh` | `kubectl exec -it deploy/web -- sh` |
| `docker inspect web` | `kubectl describe pod web-…`, `kubectl get pod … -o yaml` |
| `docker run --rm -it alpine sh` | `kubectl run -it --rm tmp --image=alpine --restart=Never -- sh` |
| `docker compose up -d` | `kubectl apply -f k8s/` |
| `docker compose down` | `kubectl delete -f k8s/` |
| `docker compose up --scale api=3` | `kubectl scale deploy/api --replicas=3` |
| `docker compose restart api` | `kubectl rollout restart deploy/api` |
| `docker cp` | `kubectl cp` |
| `docker debug` | `kubectl debug` |
| `docker compose config` | `kubectl diff`, `apply --dry-run=server` |

## 10. Від Compose до Kubernetes

Інструмент `kompose convert` перетворить `compose.yaml` на маніфести, але це чернетка: бракує проб, ресурсів, прав. Порядок, що працює:

1. образ у реєстрі, не root, журнали в stdout, SIGTERM обробляється;
2. конфігурація змінними й файлами;
3. Deployment + Service для застосунку, проби, ресурси;
4. база — керований сервіс або оператор, а не саморобний StatefulSet;
5. Kustomize (накладки на YAML) або Helm (шаблони й пакунки) для оточень;
6. GitOps: Argo CD або Flux застосовують те, що в Git.

GitOps — вершина декларативного підходу: до кластера ніхто не ходить руками, зміна — це коміт, а дрейф виправляється сам.

### Локальний кластер

`kind` (кластер у контейнерах Docker), `minikube`, `k3d` або вбудований у Docker Desktop.

## Передбачте

**1.** `kubectl delete pod web-abc`, Pod належить Deployment. Чи поменшає копій?

*Міркування:* ReplicaSet побачить нестачу й створить новий. Ні. Потрібен `kubectl scale` або зміна файлу.

**2.** З файлу прибрали один із двох об'єктів і виконали `kubectl apply -f`. Чи зникне він з кластера?

*Міркування:* `apply` обробляє лише те, що у файлі. Лишиться. Видаляють явно, `--prune` або через GitOps.

**3.** Образ `app:latest` оновили в реєстрі, `kubectl apply` каже `unchanged`. Чому?

*Міркування:* опис не змінився, отже й робити нічого. Потрібен новий тег або `rollout restart`.

## Типові помилки

| Помилка | Чому так думають | Як насправді |
|---|---|---|
| «Pod — це контейнер» | зазвичай один контейнер | обгортка зі спільною мережею |
| `kubectl edit` у продакшні | швидко | дрейф; наступний `apply` може затерти |
| «Secret зашифровано» | назва | base64 |
| мішати `create` і `apply` | обидва створюють | попередження про відсутню анотацію, несподіване злиття |
| liveness перевіряє базу | «повна перевірка» | масовий перезапуск |
| «Kubernetes не підтримує Docker-образи» | новини про dockershim | образи OCI працюють |

## Коротко

- Pod < ReplicaSet < Deployment; Service дає стале ім'я.
- `create` — дія, `apply` — стан; `diff` — план; `--dry-run=client -o yaml` — міст між ними.
- Контролери узгоджують безперервно: видалене повертається.
- `apply` керує лише полями, які колись задав.
- Kubernetes — коли справді багато машин, команд або вимог.

### Відповідь для співбесіди за хвилину

> `kubectl create`, `run`, `scale`, `set image` — імперативні: я кажу кластеру, що зробити. Вони зручні для спроб і налагодження, але не лишають сліду. `kubectl apply -f` — декларативний: у файлі бажаний стан, API-сервер зливає його з наявним, а контролери зводять до нього кластер і тримають. Повторний `apply` нічого не змінює, `kubectl diff` показує план, файли живуть у Git. Compose теж декларативний, але узгоджує лише під час команди, а Kubernetes — постійно.

## Задачі для закріплення

**Рівень 1. Відповідники**

1. Чому відповідає `services.db.volumes` у Kubernetes?
2. Чим Service відрізняється від Deployment?
3. Що робить `command` у Kubernetes порівняно з Compose?
4. Яка проба вилучає Pod з балансування?
5. Чим `requests` відрізняються від `limits`?

**Рівень 2. Розпізнати й передбачити**

6. Розподіліть: `kubectl run`, `kubectl apply -f`, `kubectl scale`, `kubectl diff`, `kubectl set image`, `kubectl create -f`, Argo CD.
7. `kubectl apply` з `replicas: 2`, HPA тримає 6. Що станеться?
8. Стан `ImagePullBackOff`. Чотири причини.
9. Стан `CrashLoopBackOff`. З чого почати?
10. Pod `Pending` 10 хвилин. Де шукати причину?

**Рівень 3. Зробити**

11. Однією командою отримайте YAML-заготовку Deployment з трьома копіями `redis:8-alpine`, не створюючи його.
12. Перекладіть у маніфести сервіс Compose: `image: my/api:1.4`, `ports: ["3000"]`, `environment: LOG=info`, `mem_limit: 256m`, `healthcheck` на `/health`.
13. Опишіть, як відкотити невдале розгортання імперативно й декларативно.
14. CronJob, що щоночі о 3:00 запускає `my/backup:1`.
15. Команда хоче перейти з Compose на Kubernetes. Які п'ять запитань поставите спершу?

## Відповіді

**1.** PersistentVolumeClaim і `volumeMounts`.

**2.** Deployment тримає копії; Service дає їм стале ім'я й адресу.

**3.** Замінює `ENTRYPOINT`; аналог `command` із Compose — `args`.

**4.** `readinessProbe`.

**5.** `requests` — для планування й гарантії; `limits` — межа.

**6.** Імперативні: `run`, `scale`, `set image`, `create -f`. Декларативні: `apply -f`, `diff` (перегляд), Argo CD.

**7.** `apply` поверне 2, потім HPA знову підніме: зайві коливання. Прибрати `replicas` з файлу.

**8.** Друкарська помилка в назві чи тегу; приватний реєстр без `imagePullSecrets`; ліміт завантажень; немає образу для архітектури вузла.

**9.** `kubectl logs --previous`, потім `kubectl describe pod`: код завершення, події.

**10.** `kubectl describe pod`, розділ Events: бракує ресурсів, не підходить вузол, не створено том.

**11.**

```bash
kubectl create deployment cache --image=redis:8-alpine --replicas=3 --dry-run=client -o yaml
```

```text
apiVersion: apps/v1
kind: Deployment
metadata:
  labels:
    app: cache
  name: cache
spec:
  replicas: 3
  selector:
    matchLabels:
      app: cache
  strategy: {}
  template:
    metadata:
      labels:
        app: cache
    spec:
      containers:
      - image: redis:8-alpine
        name: redis
        resources: {}
status: {}
```

**12.**

```yaml
apiVersion: apps/v1
kind: Deployment
metadata: { name: api }
spec:
  replicas: 2
  selector: { matchLabels: { app: api } }
  template:
    metadata: { labels: { app: api } }
    spec:
      containers:
        - name: api
          image: my/api:1.4
          ports: [{ containerPort: 3000 }]
          env: [{ name: LOG, value: info }]
          resources:
            requests: { memory: 128Mi, cpu: 100m }
            limits: { memory: 256Mi }
          readinessProbe:
            httpGet: { path: /health, port: 3000 }
---
apiVersion: v1
kind: Service
metadata: { name: api }
spec:
  selector: { app: api }
  ports: [{ port: 3000 }]
```

**13.** Імперативно: `kubectl rollout undo deployment/api`. Декларативно: `git revert` і `kubectl apply` (або Argo CD застосує сам). Після імперативного файл треба виправити, інакше наступний `apply` поверне поламану версію.

**14.**

```yaml
apiVersion: batch/v1
kind: CronJob
metadata: { name: backup }
spec:
  schedule: "0 3 * * *"
  concurrencyPolicy: Forbid
  jobTemplate:
    spec:
      template:
        spec:
          restartPolicy: OnFailure
          containers:
            - { name: backup, image: my/backup:1 }
```

**15.** Чого саме не вистачає в Compose? Скільки машин і яке навантаження? Хто підтримуватиме кластер? Чи є керований варіант у нашій хмарі? Чи готові застосунки: без стану, з пробами, з журналами в stdout?
