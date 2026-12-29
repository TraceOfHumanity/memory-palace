# Практикум з Kubernetes

Навички налагодження не вичитують, а набивають. Тут — десять зламаних застосунків, кожен зі справжньою помилкою, яку роблять у роботі, та завдання на швидкість у стилі іспитів CKA і CKAD. Створіть кластер, застосуйте маніфест, знайдіть причину сам на сам, а вже потім читайте розбір.

Пов'язані нотатки: [[26 Налагодження в Kubernetes]], [[04 kubectl — щоденна робота]], [[30 Співбесіда з Kubernetes]], [[Kubernetes — зміст]].

---

## 1. Підготовка

```text
kind create cluster --name lab
kubectl create namespace practice
kubectl config set-context --current --namespace=practice
```

Прибрати все: `kind delete cluster --name lab`. Правила: до розбору — лише `get`, `describe`, `logs`, `events`; записати припущення; одне виправлення за раз; перевірити весь шлях.

## 2. Кілька способів тренуватися

### На час

Три хвилини на сценарій. Не встигли — розбір, а завтра знову.

### Навпаки

Прочитайте розбір і **самі** зламайте здоровий застосунок так само. Хто вміє зламати, той упізнає.

### Удвох

Один ламає, другий лагодить і пояснює вголос кожен крок. Найкраща підготовка до співбесіди.

### Ключовий приклад: сценарій 0

`s0.yaml`:

```yaml
apiVersion: v1
kind: Pod
metadata: { name: s0 }
spec:
  containers:
    - { name: app, image: "busybox:1.37", command: [sh, -c, "ecko ready; sleep 3600"] }
```

```bash
kubectl apply -f s0.yaml >/dev/null; kubectl wait --for=condition=Ready pod/s0 --timeout=60s >/dev/null
kubectl get pod s0 --no-headers | awk '{print $2, $3, "перезапусків:", $4}'; kubectl logs s0
```

```text
1/1 Running перезапусків: 0
sh: ecko: not found
```

1. **На час**: `get` каже, що все добре; `logs` — ні. Десять секунд.
2. **Навпаки**: досить друкарської помилки в команді перед `;`.
3. **Удвох**: «Running означає лише, що процес живий».

**Урок:** зелений статус — не доказ, що застосунок працює. Доказ — виконаний запит.

## 3. Сценарії

### Сценарій 1. «Нічого не з'явилося»

`s1.yaml`:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata: { name: s1 }
spec:
  replicas: 2
  selector: { matchLabels: { app: s1 } }
  template:
    metadata: { labels: { app: s1 } }
    spec:
      serviceAccountName: deployer
      containers: [{ name: nginx, image: "nginx:1.29-alpine" }]
```

### Сценарій 2. «Не стартує»

`s2.yaml`:

```yaml
apiVersion: v1
kind: ConfigMap
metadata: { name: s2 }
data: { LOG_LEVEL: info }
---
apiVersion: v1
kind: Pod
metadata: { name: s2 }
spec:
  containers:
    - name: nginx
      image: nginx:1.29-alpine
      env: [{ name: LEVEL, valueFrom: { configMapKeyRef: { name: s2, key: LOGLEVEL } } }]
```

### Сценарій 3. «Перезапускається щопівхвилини»

`s3.yaml`:

```yaml
apiVersion: v1
kind: Pod
metadata: { name: s3 }
spec:
  containers:
    - name: nginx
      image: nginx:1.29-alpine
      livenessProbe: { httpGet: { path: /, port: 8080 }, periodSeconds: 2, failureThreshold: 2 }
```

### Сценарій 4. «Сервіс порожній»

`s4.yaml`:

```yaml
apiVersion: v1
kind: Pod
metadata: { name: s4, labels: { app: shop-web } }
spec: { containers: [{ name: nginx, image: "nginx:1.29-alpine" }] }
---
apiVersion: v1
kind: Service
metadata: { name: s4 }
spec: { selector: { app: shop }, ports: [{ port: 80 }] }
```

### Сценарій 5. «Вічно чекає»

`s5.yaml`:

```yaml
apiVersion: v1
kind: Pod
metadata: { name: s5 }
spec:
  nodeSelector: { disk: ssd }
  containers: [{ name: nginx, image: "nginx:1.29-alpine", resources: { requests: { memory: 64Mi } } }]
```

### Сценарій 6. «Падає без журналу»

`s6.yaml`:

```yaml
apiVersion: v1
kind: Pod
metadata: { name: s6 }
spec:
  containers:
    - name: app
      image: node:24-alpine
      command: [node, -e, "const a = []; for (;;) a.push(Buffer.alloc(1e7, 1))"]
      resources: { limits: { memory: 64Mi } }
```

### Сценарій 7. «Завершився успішно, але перезапускається»

`s7.yaml`:

```yaml
apiVersion: v1
kind: Pod
metadata: { name: s7 }
spec:
  containers: [{ name: app, image: "busybox:1.37", command: [sh, -c, "echo server started &"] }]
```

### Сценарій 8. «Read-only»

`s8.yaml`:

```yaml
apiVersion: v1
kind: Pod
metadata: { name: s8 }
spec:
  containers: [{ name: nginx, image: "nginx:1.29-alpine", securityContext: { readOnlyRootFilesystem: true } }]
```

### Сценарій 9. «Застрягло на старті»

`s9.yaml`:

```yaml
apiVersion: v1
kind: Pod
metadata: { name: s9 }
spec:
  initContainers: [{ name: wait-db, image: "busybox:1.37", command: [sh, -c, "until nslookup postgres.default.svc.cluster.local >/dev/null 2>&1; do echo waiting; sleep 1; done"] }]
  containers: [{ name: nginx, image: "nginx:1.29-alpine" }]
```

### Сценарій 10. «Не хоче зникати»

`s10.yaml`:

```yaml
apiVersion: v1
kind: ConfigMap
metadata: { name: s10, finalizers: [example.com/cleanup] }
data: { a: "1" }
```

## 4. Що видно спершу

```bash
for i in 1 2 3 4 5 6 7 8 9 10; do kubectl apply -f s$i.yaml >/dev/null; done; sleep 20
kubectl delete cm s10 --wait=false >/dev/null
kubectl get deploy s1; kubectl get pods; kubectl get cm s10
```

```text
NAME   READY   UP-TO-DATE   AVAILABLE   AGE
s1     0/2     0            0           21s
NAME   READY   STATUS                       RESTARTS      AGE
s0     1/1     Running                      0             22s
s2     0/1     CreateContainerConfigError   0             21s
s3     0/1     CrashLoopBackOff             2 (8s ago)    21s
s4     1/1     Running                      0             21s
s5     0/1     Pending                      0             21s
s6     0/1     OOMKilled                    2 (19s ago)   21s
s7     0/1     Completed                    2 (19s ago)   21s
s8     0/1     Error                        2 (19s ago)   20s
s9     0/1     Init:0/1                     0             20s
NAME   DATA   AGE
s10    1      20s
```

## 5. Розбір

```bash
echo "1: $(kubectl get rs -l app=s1 -o jsonpath='{.items[0].status.conditions[0].message}' | cut -c1-130)"
echo "2: $(kubectl get pod s2 -o jsonpath='{.status.containerStatuses[0].state.waiting.message}')"
echo "3: $(kubectl get events --field-selector involvedObject.name=s3,reason=Unhealthy -o jsonpath='{.items[0].message}')"
echo "4: ендпойнтів $(kubectl get endpointslices -l kubernetes.io/service-name=s4 -o json | jq '[.items[].endpoints[]?] | length')"
echo "5: $(kubectl get pod s5 -o jsonpath='{.status.conditions[0].message}' | cut -c1-150)"
echo "6: $(kubectl get pod s6 -o json | jq -c '.status.containerStatuses[0] | (.lastState.terminated // .state.terminated) | {reason, exitCode}')"
echo "7: $(kubectl get pod s7 -o json | jq -c '.status.containerStatuses[0] | (.lastState.terminated // .state.terminated) | {reason, exitCode}')"
echo "8: $(kubectl logs s8 | grep -m1 emerg)"
echo "9: $(kubectl logs s9 -c wait-db --tail=1)"
echo "10: $(kubectl get cm s10 -o jsonpath='{.metadata.finalizers}')"
```

```text
1: pods "s1-5fc4fdbbc4-" is forbidden: error looking up service account default/deployer: serviceaccount "deployer" not found
2: couldn't find key LOGLEVEL in ConfigMap default/s2
3: Liveness probe failed: Get "http://10.244.1.205:8080/": dial tcp 10.244.1.205:8080: connect: connection refused
4: ендпойнтів 0
5: 0/3 nodes are available: 1 node(s) had untolerated taint(s), 2 node(s) didn't match Pod's node affinity/selector. preemption: 0/3 nodes are available:
6: {"reason":"OOMKilled","exitCode":137}
7: {"reason":"Completed","exitCode":0}
8: 2026/12/29 19:05:36 [emerg] 1#1: mkdir() "/var/cache/nginx/client_temp" failed (30: Read-only file system)
9: waiting
10: ["example.com/cleanup"]
```

| № | Причина | Виправлення | Де шукали |
|---|---|---|---|
| 1 | немає ServiceAccount `deployer` | створити або прибрати поле | **ReplicaSet**, бо Pod немає |
| 2 | ключ `LOGLEVEL` замість `LOG_LEVEL` | виправити ключ | повідомлення очікування |
| 3 | liveness на 8080, nginx слухає 80 | порт 80 | події `Unhealthy` |
| 4 | селектор `shop`, мітка `shop-web` | узгодити мітки | EndpointSlice |
| 5 | жоден вузол не має `disk=ssd` | мітка на вузол або прибрати | умова `PodScheduled` |
| 6 | пам'ять понад ліміт | витік; ліміт | `lastState` |
| 7 | головний процес пішов у фон і завершився | тримати на передньому плані | код 0, `Completed` |
| 8 | nginx пише в `/var/cache/nginx` та `/run` | `emptyDir` на ці шляхи | журнал |
| 9 | немає Service `postgres` | створити; повтори в коді | журнал init-контейнера |
| 10 | finalizer, який нікому зняти | прибрати його | метадані |

Полагодимо й доведемо:

```bash
kubectl create serviceaccount deployer >/dev/null; kubectl rollout restart deploy/s1 >/dev/null
for i in 2 3 5 7 8; do kubectl delete pod s$i --grace-period=1 >/dev/null; done
sed 's/key: LOGLEVEL/key: LOG_LEVEL/' s2.yaml | kubectl apply -f - >/dev/null
sed 's/port: 8080/port: 80/' s3.yaml | kubectl apply -f - >/dev/null
kubectl label pod s4 app=shop --overwrite >/dev/null
sed '/nodeSelector/d' s5.yaml | kubectl apply -f - >/dev/null
sed 's/started &/started; sleep 3600/' s7.yaml | kubectl apply -f - >/dev/null
kubectl apply -f - >/dev/null <<'YAML'
apiVersion: v1
kind: Pod
metadata: { name: s8 }
spec:
  volumes: [{ name: cache, emptyDir: {} }, { name: run, emptyDir: {} }]
  containers:
    - name: nginx
      image: nginx:1.29-alpine
      securityContext: { readOnlyRootFilesystem: true }
      volumeMounts: [{ name: cache, mountPath: /var/cache/nginx }, { name: run, mountPath: /run }]
YAML
kubectl create service clusterip postgres --tcp=5432 >/dev/null
kubectl patch cm s10 --type=json -p '[{"op":"remove","path":"/metadata/finalizers"}]' >/dev/null
kubectl delete pod s6 --grace-period=1 >/dev/null; kubectl rollout status deploy/s1 --timeout=60s >/dev/null
kubectl wait --for=condition=Ready pod --all --timeout=60s >/dev/null; sleep 5
kubectl get pods --no-headers | awk '{print $1, $2, $3, $4}' | column -t
echo "s4: $(kubectl get endpointslices -l kubernetes.io/service-name=s4 -o json | jq '[.items[].endpoints[]?] | length') адреса; s10: $(kubectl get cm s10 2>&1 | grep -o NotFound)"
```

```text
s0                   1/1  Running  0
s1-7bb9894f6f-gth2q  1/1  Running  0
s1-7bb9894f6f-kjcmw  1/1  Running  0
s2                   1/1  Running  0
s3                   1/1  Running  0
s4                   1/1  Running  0
s5                   1/1  Running  0
s7                   1/1  Running  0
s8                   1/1  Running  0
s9                   1/1  Running  0
s4: 1 адреса; s10: NotFound
```

## 6. На швидкість: одна команда

Приховайте праву колонку.

| Завдання | Команда |
|---|---|
| Pod `web` з nginx і міткою `tier=front` | `kubectl run web --image=nginx --labels=tier=front` |
| Чернетка Deployment у файл | `kubectl create deploy a --image=nginx --replicas=3 --dry-run=client -o yaml > a.yaml` |
| Service для нього | `kubectl expose deploy a --port=80 --target-port=80` |
| ConfigMap із файлу | `kubectl create cm c --from-file=app.conf` |
| Secret | `kubectl create secret generic s --from-literal=pw=x` |
| Масштаб | `kubectl scale deploy a --replicas=5` |
| Образ | `kubectl set image deploy/a nginx=nginx:1.29` |
| Ресурси | `kubectl set resources deploy/a --requests=cpu=50m,memory=64Mi` |
| HPA | `kubectl autoscale deploy a --min=2 --max=6 --cpu=60%` |
| Job | `kubectl create job j --image=busybox -- date` |
| CronJob | `kubectl create cj c --image=busybox --schedule='*/5 * * * *' -- date` |
| Роль | `kubectl create role r --verb=get,list --resource=pods` |
| Прив'язка | `kubectl create rolebinding b --role=r --serviceaccount=ns:sa` |
| Перевірити право | `kubectl auth can-i list pods --as=system:serviceaccount:ns:sa` |
| Тимчасовий клієнт | `kubectl run t --rm -it --image=busybox --restart=Never -- sh` |
| Pod за пам'яттю | `kubectl top pods -A --sort-by=memory` |
| Поле з довідки | `kubectl explain pod.spec.containers.livenessProbe` |

Перед іспитом:

```bash
alias k=kubectl
export do="--dry-run=client -o yaml"
export now="--grace-period=0 --force"
```

## 7. Проєкти на вихідні

1. **Свій застосунок** за планом [[29 Від Docker Compose до Kubernetes]]: дві копії, база, вхід, проби.
2. **Хаос**: щохвилини видаляти випадковий Pod і вузол (`docker stop`), а сайт має відповідати.
3. **GitOps**: Argo CD, stage і prod, оновлення лише через запит.
4. **Спостережуваність**: Prometheus і Grafana, панель RED, одне сповіщення.
5. **Оператор**: переписати Website з [[24 CRD, контролери й оператори]] на Kubebuilder чи kopf.
6. **Kubernetes the Hard Way**: зібрати кластер без kubeadm.

## Передбачте

**1.** У сценарії 1 створили ServiceAccount. Чи потрібно щось іще?

*Міркування:* ReplicaSet повторює спроби зі зростаючою паузою. З'явиться саме, але, можливо, за хвилини; `rollout restart` прискорює.

**2.** У сценарії 9 створили Service `postgres` без жодного Pod. Чому init-контейнер пройшов?

*Міркування:* він перевіряє лише **назву**. DNS віддає ClusterIP незалежно від наявності Pod. Отже, перевірка не доводить, що база працює.

**3.** У сценарії 3 `nginx` справний. Чому сервіс усе одно страждав би?

*Міркування:* кожен перезапуск обриває з'єднання, а пауза `CrashLoopBackOff` зростає: копія частіше лежить, ніж працює.

## Типові помилки

| Помилка | Чому так роблять | Як правильно |
|---|---|---|
| одразу читати розбір | швидше | 3 хвилини самому |
| лагодити, не записавши причину | «працює ж» | одне речення: було — стало |
| тренуватися в робочому кластері | під рукою | kind |
| писати YAML з пам'яті | «так на іспиті» | `--dry-run=client -o yaml` |
| вчити команди без сценаріїв | список є | ламати й лагодити |

## Коротко

- `Running` — не доказ.
- Немає Pod — ReplicaSet; немає старту — події; падає — `logs --previous`; немає трафіку — EndpointSlice.
- Чернетки — імперативно, зберігати — у файлах.

## Задачі для закріплення

**Рівень 1. Зламати самому**

1. Отримайте `ImagePullBackOff`.
2. Отримайте `Pending` через ресурси.
3. Отримайте `CreateContainerConfigError`.
4. Отримайте `Init:CrashLoopBackOff`.
5. Отримайте `Evicted` або поясніть, як це зробити безпечно.

**Рівень 2. На час, з перевіркою**

6. Pod із двома контейнерами: один пише дату у файл, другий віддає його через nginx.
7. Deployment, що оновлюється без жодної помилки під навантаженням.
8. NetworkPolicy: до `db` лише `api`. Доведіть обидва боки.
9. ServiceAccount, що може лише перезапустити один Deployment.
10. PVC, дані якого пережили видалення Pod.

**Рівень 3. Складніше**

11. Два вузли, три копії, жодного простою під час `drain`.
12. Застосунок отримує помилку раз на 100 запитів лише під час оновлення. Знайдіть і приберіть.
13. HPA, що справді масштабує під навантаженням. Поясніть кожне число.
14. Канарка 10 % на Gateway API з доказом розподілу.
15. Вимкніть вузол у kind і опишіть хвилину за хвилиною, що відбувається.

## Відповіді

**1.** `kubectl run a --image=nginx:nope`.

**2.** `requests.cpu: "100"`.

**3.** `envFrom` на відсутній ConfigMap.

**4.** Init-контейнер з `command: ["false"]`.

**5.** `emptyDir` із `sizeLimit: 10Mi` та запис 50 МБ: виселять лише цей Pod, вузлу нічого не загрожує.

**6.** `emptyDir`, змонтований в обох; перший — `while true; do date > /out/index.html; sleep 1; done`.

**7.** `maxUnavailable: 0`, readiness, `preStop` на 5 секунд, обробка SIGTERM; доказ — цикл `curl` з підрахунком кодів.

**8.** Розділ 2 нотатки [[12 Мережева модель і NetworkPolicy]]: `wget` з `api` і з чужого Pod.

**9.** Role: `deployments`, `resourceNames: [web]`, `verbs: [get, patch]`; доказ — `kubectl auth can-i patch deploy/web --as=…` і для іншого Deployment.

**10.** Записати файл, видалити Pod, створити знову, прочитати.

**11.** Розкидання, PDB `maxUnavailable: 1`, `maxSurge`, readiness; цикл запитів під час `kubectl drain`.

**12.** Нових запитів надсилають у Pod, що вже отримав SIGTERM: `preStop: { sleep: { seconds: 5 } }` та закриття бездіяльних з'єднань.

**13.** `requests.cpu: 100m`, ціль 60 % = 60m на копію; за сумарного споживання 300m потрібно ⌈300/60⌉ = 5 копій.

**14.** Два `backendRefs` з вагами 90 і 10; сто запитів і `sort | uniq -c`.

**15.** ~40–50 с — `NotReady`; Service перестає слати трафік; ще 5 хвилин Pod числяться на вузлі; далі — `Terminating` і нові на іншому. Pod StatefulSet чекатимуть повернення вузла.
