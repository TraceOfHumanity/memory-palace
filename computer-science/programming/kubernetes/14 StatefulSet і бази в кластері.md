# StatefulSet і бази в кластері

Копії Deployment взаємозамінні, як одноразові стаканчики. База так не може: у кожної репліки власні дані й роль, і вона має повернутися під тією самою назвою до того самого диска. Для цього є StatefulSet. А питання, чи тримати базу в Kubernetes узагалі, важливіше за вміння написати маніфест.

Пов'язані нотатки: [[13 Томи, PV, PVC і StorageClass]], [[07 Deployment і ReplicaSet]], [[21 Реплікація і висока доступність]], [[24 CRD, контролери й оператори]], [[Kubernetes — зміст]].

---

## 1. Що обіцяє StatefulSet

| | Deployment | StatefulSet |
|---|---|---|
| Назви | `web-85dd-x7k2p` | `db-0`, `db-1`, `db-2` |
| Диск | спільний або жодного | власний PVC кожному |
| Порядок запуску | усі разом | по черзі: 0, 1, 2 |
| Порядок зупинки | довільний | навпаки: 2, 1, 0 |
| DNS | лише Service | ще й кожна копія |
| Гарантія «не більше однієї» | ні | так, для кожної назви |

## 2. Кілька способів зрозуміти

### Худоба й улюбленці

Deployment — стадо з номерами: зникла одна, взяли іншу. StatefulSet — коти з іменами: загубився Мурчик, чекаємо саме Мурчика.

### Іменовані місця

`db-1` — не процес, а місце з табличкою. Процес у ньому може змінюватися, табличка, адреса й диск — ні.

### Лише механізм

StatefulSet дає сталі назви й диски, але **не знає**, що таке реплікація. Налаштувати репліки, вибрати нового лідера — справа бази або оператора.

### Ключовий приклад: копія повертається до свого диска

`kv.yaml`:

```yaml
apiVersion: v1
kind: Service
metadata: { name: kv }
spec:
  clusterIP: None
  selector: { app: kv }
  ports: [{ port: 6379 }]
---
apiVersion: apps/v1
kind: StatefulSet
metadata: { name: kv }
spec:
  serviceName: kv
  replicas: 3
  selector: { matchLabels: { app: kv } }
  template:
    metadata: { labels: { app: kv } }
    spec:
      terminationGracePeriodSeconds: 10
      containers:
        - name: redis
          image: redis:8-alpine
          args: ["--appendonly", "yes"]
          ports: [{ containerPort: 6379 }]
          readinessProbe: { exec: { command: [redis-cli, ping] }, periodSeconds: 1 }
          volumeMounts: [{ name: data, mountPath: /data }]
  volumeClaimTemplates:
    - metadata: { name: data }
      spec:
        accessModes: [ReadWriteOnce]
        resources: { requests: { storage: 100Mi } }
```

```bash
kubectl apply -f kv.yaml; sleep 3; kubectl get pods -l app=kv --no-headers | awk '{print $1, $2, $3}'
kubectl rollout status sts/kv --timeout=90s | tail -1
for i in 0 1 2; do kubectl exec kv-$i -- redis-cli set who "I am kv-$i" >/dev/null; done
kubectl delete pod kv-1 >/dev/null; kubectl wait --for=condition=Ready pod/kv-1 --timeout=60s >/dev/null
kubectl exec kv-1 -- redis-cli get who
kubectl get pvc -l app=kv --no-headers | awk '{print $1, $2}'
```

```text
service/kv created
statefulset.apps/kv created
kv-0 0/1 Pending
partitioned roll out complete: 3 new pods have been updated...
I am kv-1
data-kv-0 Bound
data-kv-1 Bound
data-kv-2 Bound
```

1. **Імена**: повернувся саме `kv-1`, а не випадковий сусід.
2. **Місце з табличкою**: PVC `data-kv-1` чекав на нього.
3. **Лише механізм**: три Redis мають **різні** дані. Кластером вони не стали.

**Урок:** StatefulSet — фундамент для розподіленої бази, а не готова база.

## 3. Адреси кожної копії

Headless Service, указаний у `serviceName`, дає кожному Pod сталу назву:

```bash
kubectl run client --image=redis:8-alpine --restart=Never -- sleep 3600 >/dev/null; kubectl wait --for=condition=Ready pod/client >/dev/null
for i in 0 1 2; do kubectl exec client -- redis-cli -h kv-$i.kv get who; done
```

```text
I am kv-0
I am kv-1
I am kv-2
```

`kv-0.kv.default.svc.cluster.local` не змінюється, хоч адреса Pod щоразу інша. Так репліки знаходять лідера.

## 4. Порядок, оновлення, видалення

- Наступний Pod створюють лише після готовності попереднього. `podManagementPolicy: Parallel` скасовує чергу.
- Оновлення йде від найбільшого номера до нуля. `partition: 2` оновить лише номери ≥ 2 — вбудована канарка:

```bash
kubectl patch sts kv -p '{"spec":{"updateStrategy":{"rollingUpdate":{"partition":2}},"template":{"metadata":{"annotations":{"v":"2"}}}}}' >/dev/null
kubectl rollout status sts/kv --timeout=60s | tail -1
kubectl get pods -l app=kv -o custom-columns=NAME:.metadata.name,V:.metadata.annotations.v
```

```text
partitioned roll out complete: 1 new pods have been updated...
NAME   V
kv-0   <none>
kv-1   <none>
kv-2   2
```

- Зменшення копій і видалення StatefulSet **не видаляють PVC**:

```bash
kubectl scale sts kv --replicas=1; kubectl wait --for=delete pod/kv-1 pod/kv-2 --timeout=60s
kubectl get pvc -l app=kv -o name
kubectl scale sts kv --replicas=2; kubectl wait --for=jsonpath='{.status.readyReplicas}'=2 sts/kv --timeout=60s >/dev/null
kubectl exec kv-1 -- redis-cli get who
```

```text
statefulset.apps/kv scaled
pod/kv-1 condition met
persistentvolumeclaim/data-kv-0
persistentvolumeclaim/data-kv-1
persistentvolumeclaim/data-kv-2
statefulset.apps/kv scaled
I am kv-1
```

Захист від втрати й водночас джерело забутих дисків, за які платять. Змінює це `persistentVolumeClaimRetentionPolicy: { whenDeleted: Retain, whenScaled: Delete }`.

- `volumeClaimTemplates` після створення **не змінити**. Щоб збільшити диски, змінюють кожен PVC, а StatefulSet перестворюють з `--cascade=orphan`.

### Застряглий вузол

Вузол зник — StatefulSet **не** створює `db-0` деінде, доки не впевниться, що старий справді мертвий: дві копії з однією назвою пошкодили б дані. Pod висить у `Terminating`. Переконавшись, що машина вимкнена, вішають `taint node.kubernetes.io/out-of-service=nodeshutdown:NoExecute` — тоді диск від'єднають і Pod переїде.

## 5. PostgreSQL однією копією

Чесний варіант для тестів і невеликих проєктів:

`pg.yaml`:

```yaml
apiVersion: v1
kind: Secret
metadata: { name: pg }
stringData: { password: demo-only }
---
apiVersion: v1
kind: Service
metadata: { name: pg }
spec: { clusterIP: None, selector: { app: pg }, ports: [{ port: 5432 }] }
---
apiVersion: apps/v1
kind: StatefulSet
metadata: { name: pg }
spec:
  serviceName: pg
  replicas: 1
  selector: { matchLabels: { app: pg } }
  template:
    metadata: { labels: { app: pg } }
    spec:
      terminationGracePeriodSeconds: 120
      containers:
        - name: postgres
          image: postgres:18-alpine
          env:
            - name: POSTGRES_PASSWORD
              valueFrom: { secretKeyRef: { name: pg, key: password } }
          ports: [{ containerPort: 5432 }]
          startupProbe: { exec: { command: [pg_isready, -U, postgres, -h, 127.0.0.1] }, periodSeconds: 2, failureThreshold: 60 }
          readinessProbe: { exec: { command: [pg_isready, -U, postgres, -h, 127.0.0.1] }, periodSeconds: 5 }
          resources: { requests: { cpu: 100m, memory: 256Mi }, limits: { memory: 512Mi } }
          volumeMounts:
            - { name: data, mountPath: /var/lib/postgresql }
            - { name: shm, mountPath: /dev/shm }
      volumes: [{ name: shm, emptyDir: { medium: Memory, sizeLimit: 128Mi } }]
  volumeClaimTemplates:
    - metadata: { name: data }
      spec: { accessModes: [ReadWriteOnce], resources: { requests: { storage: 1Gi } } }
```

```bash
kubectl apply -f pg.yaml >/dev/null; kubectl rollout status sts/pg --timeout=90s | tail -1
kubectl exec pg-0 -- psql -U postgres -qc "create table t(x int); insert into t values (42)"
kubectl delete pod pg-0 >/dev/null; kubectl wait --for=condition=Ready pod/pg-0 --timeout=60s >/dev/null
kubectl exec pg-0 -- psql -U postgres -Atc "select x from t"
```

```text
partitioned roll out complete: 1 new pods have been updated...
42
```

Деталі, які забувають: довгий `terminationGracePeriodSeconds`, `/dev/shm` (типово 64 МБ), ліміт пам'яті більший за `shared_buffers`, копії.

## 6. Чи тримати базу в Kubernetes

| За | Проти |
|---|---|
| один спосіб розгортання для всього | відповідальність за дані — на вас |
| однаково в будь-якій хмарі | збій кластера зачіпає й базу |
| оператори автоматизують складне | треба розуміти і базу, і оператор |
| дешевше за керовану на масштабі | диски, зони, оновлення вузлів |

Порядок вибору:

1. **Керований сервіс** (RDS, Cloud SQL, Neon) — коли можна.
2. **Оператор**: CloudNativePG для PostgreSQL, Percona для MySQL і MongoDB, Strimzi для Kafka. Він робить реплікацію, перемикання лідера, копії, оновлення:

```yaml
apiVersion: postgresql.cnpg.io/v1
kind: Cluster
metadata: { name: shop }
spec:
  instances: 3
  storage: { size: 50Gi, storageClass: fast }
```

3. **Власний StatefulSet** — для розробки, тестів, даних, які не шкода.

## Передбачте

**1.** StatefulSet із 3 копій, `kv-1` не проходить readiness. Масштабуємо до 5. Чи з'являться `kv-3`, `kv-4`?

*Міркування:* `OrderedReady` чекає готовності **всіх** попередніх. Ні.

**2.** Видалили StatefulSet і створили той самий знову. Чи повернуться дані?

*Міркування:* PVC лишилися, назви ті самі. Так.

**3.** Два Pod Deployment з одним PVC RWOP. Скільки запуститься?

*Міркування:* режим дозволяє один Pod у всьому кластері. Один, другий у `Pending`.

## Типові помилки

| Помилка | Чому так думають | Як насправді |
|---|---|---|
| `replicas: 3` для postgres = реплікація | три ж копії | три окремі бази |
| StatefulSet для сервісу без стану | «надійніше» | повільніші оновлення без користі |
| `kubectl delete pod --force` для бази | висить | ризик двох процесів над даними |
| немає резервних копій, «бо є PVC» | дані на диску | помилка в SQL знищить їх так само |
| Service без `clusterIP: None` | працює | немає назв окремих копій |

## Коротко

- Сталі: назва, DNS, диск. Порядок: угору 0→N, униз N→0.
- PVC переживають і Pod, і StatefulSet.
- Реплікацію робить база чи оператор.
- Вибір: керований сервіс → оператор → власний StatefulSet.

## Задачі для закріплення

**Рівень 1. Обрати об'єкт**

1. API без стану.
2. Kafka з трьох брокерів.
3. Redis лише як кеш, який не шкода втратити.
4. Застосунок, що пише файли на один диск, одна копія.
5. Агент збору журналів.

**Рівень 2. Передбачити**

6. `kubectl delete sts kv`. Що з Pod? З PVC?
7. Вузол із `db-0` згорів. Чому нового `db-0` немає?
8. У `volumeClaimTemplates` змінили розмір і виконали `apply`.
9. `partition: 0` після `partition: 2`.
10. Звертаються до `pg` (headless) з `psql -h pg`. Чи працює?

**Рівень 3. Застосувати**

11. Як застосунку писати в лідера, а читати з реплік?
12. Опишіть резервне копіювання PostgreSQL у кластері.
13. Оновіть основну версію PostgreSQL у StatefulSet.
14. Збільште диски StatefulSet із 10 до 20 Гі без втрати даних.
15. Команда хоче MongoDB з трьох реплік «просто StatefulSet». Перелічіть, що доведеться зробити самим.

## Відповіді

**1.** Deployment.

**2.** StatefulSet, а краще оператор Strimzi.

**3.** Deployment з однією копією, без PVC.

**4.** Deployment зі `strategy: Recreate` або StatefulSet з однією копією.

**5.** DaemonSet.

**6.** Pod зникнуть, PVC лишаться.

**7.** Кластер не певен, що стара копія мертва. Потрібно підтвердити: видалити об'єкт Node або поставити taint `out-of-service`.

**8.** Помилка: поле незмінне.

**9.** Оновляться решта копій: номери 1 і 0.

**10.** Так: DNS поверне адресу єдиного Pod.

**11.** Два Service: `pg-rw` із селектором ролі лідера й `pg-ro` для реплік; мітку ролі ставить оператор. Застосунок має два рядки з'єднання.

**12.** CronJob із `pg_dump -Fc` в об'єктне сховище й безперервний архів WAL (оператор робить це сам); регулярне пробне відновлення; сповіщення про пропуск.

**13.** Нова StatefulSet з новою версією та диском, перенесення `pg_dump`/`pg_restore` або логічною реплікацією, перемикання Service. Заміна тегу не спрацює.

**14.** Збільшити кожен PVC через `patch` (клас має дозволяти); `kubectl delete sts X --cascade=orphan`; застосувати маніфест з новим розміром.

**15.** Ініціалізація набору реплік, ключ автентифікації між ними, додавання й вилучення членів, копії, оновлення по черзі з передачею лідерства, PDB, розміщення по зонах, моніторинг. Це й робить оператор.
