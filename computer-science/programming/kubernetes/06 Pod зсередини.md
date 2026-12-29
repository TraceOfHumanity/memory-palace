# Pod зсередини

Pod — найменше, що можна запустити в Kubernetes: один або кілька контейнерів, які завжди разом на одному вузлі, з однією адресою та спільними томами. Тут — навіщо ця обгортка потрібна, як Pod народжується, живе й помирає, і що означає кожне слово в стовпці `STATUS`.

Пов'язані нотатки: [[17 Контейнер зсередини]], [[03 Життєвий цикл контейнера]], [[07 Deployment і ReplicaSet]], [[08 Проби і охайне завершення]], [[Kubernetes — зміст]].

---

## 1. Навіщо обгортка навколо контейнера

Інколи поруч із програмою потрібен помічник: збирач журналів, проксі, програма, що оновлює сертифікати. Їм треба бути на одній машині, бачити одне одного й жити разом. Pod — саме така група.

Усередині Pod контейнери **ділять**:

- мережу: одна IP-адреса, спільний `localhost`, спільні порти;
- томи, які обом підключено;
- IPC і, за бажанням, список процесів.

**Не ділять** файлової системи образу, лімітів, змінних.

`duo.yaml`:

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: duo
spec:
  volumes:
    - name: shared
      emptyDir: {}
  containers:
    - name: web
      image: nginx:1.29-alpine
      volumeMounts:
        - { name: shared, mountPath: /usr/share/nginx/html }
    - name: writer
      image: busybox:1.37
      command: ["sh", "-c", "while true; do date > /data/index.html; sleep 1; done"]
      volumeMounts:
        - { name: shared, mountPath: /data }
```

```bash
kubectl apply -f duo.yaml && kubectl wait --for=condition=Ready pod/duo --timeout=60s; sleep 2
kubectl exec duo -c writer -- wget -qO- http://localhost
kubectl exec duo -c writer -- hostname
kubectl exec duo -c web -- hostname
kubectl exec duo -c writer -- ls /usr/share/nginx 2>&1 | head -1
```

```text
pod/duo created
pod/duo condition met
Tue Dec 29 18:35:56 UTC 2026
duo
duo
ls: /usr/share/nginx: No such file or directory
```

`writer` пише файл у спільний том і бачить nginx на `localhost`. Файлів образу nginx він не бачить.

Технічно мережу тримає прихований контейнер **pause**: він нічого не робить, лише володіє мережевим простором імен. Тому контейнер застосунку може впасти й піднятися, а адреса Pod лишиться.

## 2. Кілька способів зрозуміти

### Логічний комп'ютер

Pod — маленька машина з однією адресою. Контейнери — програми на ній.

### Квартира й мешканці

Спільні кухня (том) і адреса, окремі кімнати (файлові системи). Переїжджають усі разом.

### Одноразовий стаканчик

Pod не лагодять і не переносять. Його викидають і беруть новий: інша назва, інша адреса.

### Ключовий приклад: чи класти застосунок і базу в один Pod?

1. **Комп'ютер**: на одній машині їм було б зручно через `localhost`. Технічно запрацює.
2. **Квартира**: захотіли три копії застосунку — отримали три окремі бази. Переїзд застосунку тягне базу.
3. **Стаканчик**: оновлення застосунку викидає й базу.

**Урок:** спитайте: «чи мають вони масштабуватися, оновлюватися й падати **разом**?» Застосунок і база — ні, це різні Pod. Застосунок і його проксі — так.

## 3. Життєвий цикл

```text
Pending ──► Running ──► Succeeded
                   └──► Failed
```

| Фаза | Значення |
|---|---|
| `Pending` | прийнято; чекає вузла, образу чи тому |
| `Running` | на вузлі, принаймні один контейнер працює або перезапускається |
| `Succeeded` | усі контейнери завершилися з кодом 0 і не перезапускатимуться |
| `Failed` | завершилися, хоча б один із помилкою |
| `Unknown` | вузол не відповідає |

Стовпець `STATUS` у `kubectl get` — не фаза, а найзрозуміліше з наявного:

| STATUS | Що сталося | Куди дивитися |
|---|---|---|
| `Pending` | немає вузла | `describe`, Events |
| `ContainerCreating` | том, мережа, образ | `describe`, Events |
| `ImagePullBackOff` | образ не завантажується | назва, тег, доступ |
| `CrashLoopBackOff` | падає знову й знову | `logs --previous` |
| `OOMKilled` | перевищено пам'ять | ліміти |
| `Error`, `Completed` | завершився | код виходу |
| `CreateContainerConfigError` | немає ConfigMap чи Secret | `describe` |
| `Init:0/1` | працює init-контейнер | `logs -c init` |
| `Terminating` | видаляється | проби, finalizer, вузол |
| `Evicted` | вузлу бракувало ресурсів | `describe node` |

### Перезапуски

`restartPolicy`: `Always` (типово), `OnFailure`, `Never`. Перезапускає **kubelet на тому ж вузлі**, у тому ж Pod, із дедалі довшою паузою: 10 с, 20 с, 40 с … до 5 хвилин. Ця пауза і є `CrashLoopBackOff`.

```bash
kubectl run crash --image=busybox:1.37 -- sh -c 'sleep 5; echo "cannot open config"; exit 3' >/dev/null
sleep 8
kubectl get pod crash
kubectl logs crash --previous
kubectl get pod crash -o json | jq -c '.status.containerStatuses[0] | {restartCount, exit: .lastState.terminated.exitCode, reason: .lastState.terminated.reason}'
```

```text
NAME    READY   STATUS    RESTARTS     AGE
crash   1/1     Running   1 (3s ago)   8s
cannot open config
{"restartCount":1,"exit":3,"reason":"Error"}
```

`--previous` показує журнал контейнера **перед** поточним. Якщо поточний теж уже впав і чекає паузи, останню помилку покаже звичайний `kubectl logs crash`, а попередній вузол міг прибрати.

## 4. Init-контейнери

Виконуються **перед** основними, по черзі, кожен має завершитися успішно. Для підготовки: дочекатися залежності, згенерувати конфіг, виставити права на том.

`init.yaml`:

```yaml
apiVersion: v1
kind: Pod
metadata: { name: with-init }
spec:
  volumes: [{ name: conf, emptyDir: {} }]
  initContainers:
    - name: render
      image: busybox:1.37
      command: ["sh", "-c", "echo generated at start > /conf/index.html; sleep 3"]
      volumeMounts: [{ name: conf, mountPath: /conf }]
  containers:
    - name: web
      image: nginx:1.29-alpine
      volumeMounts: [{ name: conf, mountPath: /usr/share/nginx/html }]
```

```bash
kubectl apply -f init.yaml; sleep 2; kubectl get pod with-init --no-headers
kubectl wait --for=condition=Ready pod/with-init --timeout=30s
kubectl exec with-init -c web -- wget -qO- localhost
```

```text
pod/with-init created
with-init   0/1   Init:0/1   0     2s
pod/with-init condition met
generated at start
```

Міграції бази в init-контейнері — погана ідея: їх запустить **кожна** копія. Для цього Job.

## 5. Sidecar

Помічник, що працює весь час. Просто другий контейнер у списку має вади: може стартувати пізніше за застосунок, а в Job не дасть завершитися. Тому є **нативні sidecar** — init-контейнери з `restartPolicy: Always`:

`sidecar.yaml`:

```yaml
apiVersion: v1
kind: Pod
metadata: { name: report }
spec:
  restartPolicy: Never
  volumes: [{ name: logs, emptyDir: {} }]
  initContainers:
    - name: shipper
      image: busybox:1.37
      restartPolicy: Always
      command: ["sh", "-c", "touch /logs/app.log; tail -f /logs/app.log"]
      volumeMounts: [{ name: logs, mountPath: /logs }]
  containers:
    - name: job
      image: busybox:1.37
      command: ["sh", "-c", "for i in 1 2 3; do echo step $i >> /logs/app.log; sleep 1; done"]
      volumeMounts: [{ name: logs, mountPath: /logs }]
```

```bash
kubectl apply -f sidecar.yaml; kubectl wait --for=jsonpath='{.status.phase}'=Succeeded pod/report --timeout=60s
kubectl logs report -c shipper
```

```text
pod/report created
pod/report condition met
step 1
step 2
step 3
```

Sidecar стартував першим, пропрацював усе завдання й не завадив Pod завершитися. Зупиняється він останнім.

Типові sidecar: проксі сервісної сітки (Envoy), збирач журналів, `cloud-sql-proxy`, оновлення секретів.

## 6. Завершення Pod

```text
kubectl delete pod
   ├─ стан Terminating, Service вилучає адресу           ┐ одночасно
   ├─ kubelet: preStop → SIGTERM процесу 1                ┘
   ├─ чекає terminationGracePeriodSeconds (30 с)
   └─ SIGKILL
```

Дві гілки йдуть **паралельно**: кілька митей запити ще можуть надходити до Pod, який уже отримав SIGTERM. Як не загубити їх — [[08 Проби і охайне завершення]].

## 7. Чому не створюють Pod напряму

- Впав вузол — Pod не відродиться.
- Немає поступового оновлення: більшість полів Pod незмінні.
- Немає кількох копій.

```bash
kubectl patch pod duo -p '{"spec":{"containers":[{"name":"web","env":[{"name":"A","value":"1"}]}]}}' 2>&1 | head -1 | cut -c1-200
kubectl set image pod/duo web=nginx:1.28-alpine
```

```text
The Pod "duo" is invalid: spec: Forbidden: pod updates may not change fields other than `spec.containers[*].image`,`spec.initContainers[*].image`,`spec.activeDeadlineSeconds`,`spec.tolerations` (only
pod/duo image updated
```

Змінити можна образ і, з новішими версіями, ресурси. Решту — ні. Тому Pod створюють контролери: Deployment, StatefulSet, DaemonSet, Job. Сам Pod годиться для разової перевірки: `kubectl run tmp --rm -it --image=busybox --restart=Never -- sh`.

## 8. Що ще варто знати в spec

```yaml
spec:
  serviceAccountName: api
  automountServiceAccountToken: false
  terminationGracePeriodSeconds: 60
  imagePullSecrets: [{ name: registry }]
  enableServiceLinks: false
  containers:
    - name: api
      image: ghcr.io/org/api:1.4.2
      imagePullPolicy: IfNotPresent
      command: ["node"]
      args: ["dist/main.js"]
      env:
        - name: POD_NAME
          valueFrom: { fieldRef: { fieldPath: metadata.name } }
        - name: POD_IP
          valueFrom: { fieldRef: { fieldPath: status.podIP } }
        - name: MEMORY_LIMIT
          valueFrom: { resourceFieldRef: { resource: limits.memory } }
```

- `command` замінює `ENTRYPOINT`, `args` — `CMD`. З Compose навпаки легко сплутати: там `command` — це `CMD`.
- **Downward API** передає в контейнер відомості про сам Pod.
- `imagePullPolicy`: з тегом `latest` типово `Always`, інакше `IfNotPresent`.

## Передбачте

**1.** Два контейнери одного Pod слухають порт 80. Що станеться?

*Міркування:* мережа спільна. Другий отримає `Address already in use` і піде в `CrashLoopBackOff`.

**2.** Контейнер у Pod перезапустився. Чи збереглися файли в `emptyDir`? А в файловій системі контейнера?

*Міркування:* `emptyDir` живе стільки, скільки Pod — збереглися. Шар контейнера новий — зникли.

**3.** `kubectl exec` у Pod з двома контейнерами без `-c`. Куди потрапите?

*Міркування:* у перший зі списку (або вказаний анотацією `kubectl.kubernetes.io/default-container`).

## Типові помилки

| Помилка | Чому так думають | Як насправді |
|---|---|---|
| застосунок і база в одному Pod | `localhost` зручний | різне масштабування й життя |
| «Pod перезапустився на іншому вузлі» | видно новий Pod | Pod не переїжджає; створено новий |
| чекати базу в init-контейнері нескінченно | «порядок запуску» | застосунок сам має під'єднуватися повторно |
| адресу Pod записати в конфіг | вона ж є | зміниться; Service |
| `Running` = «працює» | назва | може падати й не відповідати; дивитися `READY` |

## Коротко

- Pod: спільні мережа й томи, окремі файли.
- Разом — лише те, що разом живе й масштабується.
- Init — до, sidecar — поруч, preStop — перед кінцем.
- `CrashLoopBackOff` — пауза між спробами, а не причина; причина в `logs --previous`.
- Pod одноразовий; ним керує контролер.

## Задачі для закріплення

**Рівень 1. Поняття**

1. Що контейнери Pod ділять, а чого ні?
2. Навіщо контейнер `pause`?
3. Чим init-контейнер відрізняється від sidecar?
4. Чому відповідає `args` у Dockerfile?
5. Що таке фаза `Pending`?

**Рівень 2. Діагноз**

6. `READY 1/2`, `STATUS Running`.
7. `Init:CrashLoopBackOff`.
8. `CreateContainerConfigError`.
9. Pod `Completed`, хоча мав працювати постійно; `RESTARTS 6`.
10. `ImagePullBackOff` лише на одному з вузлів.

**Рівень 3. Застосувати**

11. Опишіть Pod: Node.js пише журнал у файл, sidecar виводить його в stdout.
12. Передайте застосунку назву вузла й Pod.
13. Розв'яжіть, у скількох Pod мають жити: API, Redis-кеш, nginx із TLS, збирач метрик API.
14. Job із проксі до бази ніколи не завершується. Чому й як виправити?
15. Напишіть команду, що запустить тимчасовий Pod із `psql` і зникне після виходу.

## Відповіді

**1.** Ділять мережу, томи, IPC. Не ділять файлову систему образу, змінні, ліміти.

**2.** Тримає мережевий простір імен, щоб адреса Pod переживала перезапуск контейнерів.

**3.** Init завершується до старту основних; sidecar працює поряд увесь час.

**4.** `CMD`.

**5.** Об'єкт прийнято, але контейнери ще не запущено: немає вузла, образу чи тому.

**6.** Один із двох контейнерів не готовий: впав або не проходить readiness. `describe`, `logs -c`.

**7.** Init-контейнер падає: `kubectl logs POD -c INIT --previous`.

**8.** Посилання на неіснуючий ConfigMap, Secret або ключ.

**9.** Процес успішно завершується (пішов у фон чи нема роботи), а `restartPolicy: Always` запускає знову.

**10.** Вузол має іншу архітектуру, інші облікові дані реєстру, повний диск або немає виходу в мережу.

**11.** Том `emptyDir`, застосунок пише в `/logs`, init-контейнер із `restartPolicy: Always` і `tail -F /logs/app.log`. Краще — змінити застосунок, щоб писав у stdout.

**12.** `valueFrom.fieldRef` з `spec.nodeName` і `metadata.name`.

**13.** API разом із проксі та збирачем його метрик, якщо вони обслуговують саме цю копію; Redis окремо. nginx із TLS зазвичай замінює спільний Ingress, тобто теж окремо.

**14.** Проксі — звичайний контейнер і працює вічно, тож Pod не завершується. Зробити його нативним sidecar.

**15.** `kubectl run psql --rm -it --restart=Never --image=postgres:18-alpine -- psql -h db -U app`.
