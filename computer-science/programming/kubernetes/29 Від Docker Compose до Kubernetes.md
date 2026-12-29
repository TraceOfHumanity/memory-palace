# Від Docker Compose до Kubernetes

Зберемо все разом: візьмемо застосунок, описаний у `compose.yaml`, і перенесемо в Kubernetes крок за кроком — API, база, кеш, міграція, вхід, безпека, масштабування. Дорогою стане видно, які рядки перекладаються дослівно, а за якими стоїть інша ідея.

Пов'язані нотатки: [[14 Docker Compose — основи]], [[26 Kubernetes після Docker]], [[07 Deployment і ReplicaSet]], [[14 StatefulSet і бази в кластері]], [[21 Kustomize]], [[Kubernetes — зміст]].

---

## 1. Звідки починаємо

```yaml
services:
  api:
    build: .
    ports: ["8080:3000"]
    environment:
      DATABASE_URL: postgres://app:secret@db:5432/app
      REDIS_HOST: cache
    depends_on:
      db: { condition: service_healthy }
    restart: unless-stopped
  db:
    image: postgres:18-alpine
    environment: { POSTGRES_USER: app, POSTGRES_PASSWORD: secret, POSTGRES_DB: app }
    volumes: ["pg:/var/lib/postgresql"]
    healthcheck: { test: ["CMD", "pg_isready", "-U", "app"] }
  cache:
    image: redis:8-alpine
volumes: { pg: {} }
```

## 2. Словник перекладу

| Compose | Kubernetes | Дослівно? |
|---|---|---|
| `services.api` | Deployment **+** Service | ні: процес і адреса окремо |
| `build` | CI збирає, кластер тягне з реєстру | ні |
| `ports` | Service + Ingress чи Gateway | ні |
| `environment` | ConfigMap, Secret | майже |
| `volumes` | PVC | майже |
| `healthcheck` | startup, readiness, liveness | ні: три різні питання |
| `depends_on` | повтори в коді, init-контейнер | **немає** |
| `restart` | `restartPolicy: Always` | так, типово |
| `deploy.replicas` | `replicas` | так |
| мережі | простори імен + NetworkPolicy | ні |
| `docker compose up -d` | `kubectl apply -k .` | майже |

Програма `kompose convert` дасть чернетку, але без проб, ресурсів і безпеки.

## 3. Кілька способів зрозуміти різницю

### Одна машина й парк

Compose керує контейнерами на **одній** машині. Kubernetes припускає, що машин багато й будь-яка зникне.

### Порядок і незалежність

Compose запускає по черзі. У Kubernetes усе стартує водночас, і кожен чекає на своє сам.

### Розділення обов'язків

Один блок `services.api` розпадається на об'єкти, бо в них різне життя: код змінюють щодня, адресу — ніколи, секрет — щокварталу.

### Ключовий приклад: де поділося `depends_on`

1. **Парк**: база може переїхати на інший вузол о третій ночі. Порядок запуску тоді не врятує.
2. **Незалежність**: API має пережити зникнення бази в будь-яку мить, а не лише на старті.
3. **Обов'язки**: про готовність каже readiness, а не порядок.

**Урок:** застосунок, що витримує втрату бази посеред роботи, не потребує `depends_on`. А якому `depends_on` потрібен — упаде й у Compose, коли база перезапуститься.

## 4. Конфігурація і секрети

`k8s/config.yaml`:

```yaml
apiVersion: v1
kind: ConfigMap
metadata: { name: api }
data:
  DB_HOST: db
  DB_NAME: app
  REDIS_HOST: cache
---
apiVersion: v1
kind: Secret
metadata: { name: db }
stringData: { username: app, password: demo-only }
```

У справжньому проєкті Secret не лежить у Git: External Secrets або SOPS.

## 5. База

`k8s/db.yaml`:

```yaml
apiVersion: v1
kind: Service
metadata: { name: db }
spec: { clusterIP: None, selector: { app: db }, ports: [{ port: 5432 }] }
---
apiVersion: apps/v1
kind: StatefulSet
metadata: { name: db }
spec:
  serviceName: db
  replicas: 1
  selector: { matchLabels: { app: db } }
  template:
    metadata: { labels: { app: db } }
    spec:
      automountServiceAccountToken: false
      terminationGracePeriodSeconds: 60
      containers:
        - name: postgres
          image: postgres:18-alpine
          env:
            - { name: POSTGRES_DB, value: app }
            - { name: POSTGRES_USER, valueFrom: { secretKeyRef: { name: db, key: username } } }
            - { name: POSTGRES_PASSWORD, valueFrom: { secretKeyRef: { name: db, key: password } } }
          ports: [{ containerPort: 5432 }]
          startupProbe: { exec: { command: [pg_isready, -h, 127.0.0.1, -U, app] }, periodSeconds: 1, failureThreshold: 60 }
          readinessProbe: { exec: { command: [pg_isready, -h, 127.0.0.1, -U, app] }, periodSeconds: 5 }
          resources: { requests: { cpu: 50m, memory: 128Mi }, limits: { memory: 512Mi } }
          volumeMounts: [{ name: data, mountPath: /var/lib/postgresql }]
  volumeClaimTemplates:
    - metadata: { name: data }
      spec: { accessModes: [ReadWriteOnce], resources: { requests: { storage: 1Gi } } }
```

## 6. Кеш

`k8s/cache.yaml`:

```yaml
apiVersion: v1
kind: Service
metadata: { name: cache }
spec: { selector: { app: cache }, ports: [{ port: 6379 }] }
---
apiVersion: apps/v1
kind: Deployment
metadata: { name: cache }
spec:
  selector: { matchLabels: { app: cache } }
  template:
    metadata: { labels: { app: cache } }
    spec:
      automountServiceAccountToken: false
      containers:
        - name: redis
          image: redis:8-alpine
          args: ["--save", "", "--maxmemory", "48mb", "--maxmemory-policy", "allkeys-lru"]
          ports: [{ containerPort: 6379 }]
          readinessProbe: { exec: { command: [redis-cli, ping] }, periodSeconds: 2 }
          resources: { requests: { cpu: 10m, memory: 32Mi }, limits: { memory: 64Mi } }
```

Втратити кеш не шкода: Deployment без диска.

## 7. Міграція

`k8s/migrate.yaml`:

```yaml
apiVersion: batch/v1
kind: Job
metadata: { name: migrate-1 }
spec:
  backoffLimit: 5
  ttlSecondsAfterFinished: 3600
  template:
    spec:
      automountServiceAccountToken: false
      restartPolicy: OnFailure
      containers:
        - name: migrate
          image: postgres:18-alpine
          command: ["sh", "-c"]
          args:
            - |
              until pg_isready -q; do sleep 1; done
              psql -v ON_ERROR_STOP=1 -c "create table if not exists visits(id bigserial primary key, at timestamptz default now())"
          env:
            - { name: PGHOST, value: db }
            - { name: PGDATABASE, value: app }
            - { name: PGUSER, valueFrom: { secretKeyRef: { name: db, key: username } } }
            - { name: PGPASSWORD, valueFrom: { secretKeyRef: { name: db, key: password } } }
```

## 8. API

Щоб не будувати образу, код візьмемо з ConfigMap і сам протокол Redis та перевірку бази зведемо до TCP. У справжньому проєкті тут стоїть `image: ghcr.io/org/api:sha-9f2c1ab`.

`k8s/api.yaml`:

```yaml
apiVersion: v1
kind: ConfigMap
metadata: { name: api-code }
data:
  s.js: |
    const http = require('node:http'), net = require('node:net');
    const redis = cmd => new Promise((ok, no) => {
      const s = net.connect(6379, process.env.REDIS_HOST, () => s.write(cmd + '\r\n'));
      s.setTimeout(1000, () => s.destroy(new Error('timeout')));
      s.once('data', d => { ok(d.toString().trim()); s.end(); }).once('error', no);
    });
    const dbUp = () => new Promise(ok => {
      const s = net.connect(5432, process.env.DB_HOST, () => { ok(true); s.end(); });
      s.setTimeout(1000, () => { ok(false); s.destroy(); }); s.once('error', () => ok(false));
    });
    let stopping = false;
    const server = http.createServer(async (req, res) => {
      if (req.url === '/live') return res.end('ok');
      if (req.url === '/ready') { const ok = !stopping && await dbUp(); return res.writeHead(ok ? 200 : 503).end(ok ? 'ready' : 'not ready'); }
      const hits = await redis('INCR hits').catch(() => 'cache is down');
      res.end(JSON.stringify({ pod: process.env.HOSTNAME.slice(-5), hits: hits.replace(':', ''), db: await dbUp() }) + '\n');
    }).listen(3000);
    process.on('SIGTERM', () => { stopping = true; server.close(() => process.exit(0)); server.closeIdleConnections(); });
---
apiVersion: v1
kind: Service
metadata: { name: api }
spec: { selector: { app: api }, ports: [{ port: 80, targetPort: http }] }
---
apiVersion: apps/v1
kind: Deployment
metadata: { name: api }
spec:
  replicas: 2
  strategy: { rollingUpdate: { maxSurge: 1, maxUnavailable: 0 } }
  selector: { matchLabels: { app: api } }
  template:
    metadata: { labels: { app: api } }
    spec:
      automountServiceAccountToken: false
      securityContext: { runAsNonRoot: true, runAsUser: 1000, seccompProfile: { type: RuntimeDefault } }
      topologySpreadConstraints:
        - { maxSkew: 1, topologyKey: kubernetes.io/hostname, whenUnsatisfiable: ScheduleAnyway, labelSelector: { matchLabels: { app: api } } }
      volumes: [{ name: code, configMap: { name: api-code } }]
      containers:
        - name: api
          image: node:24-alpine
          command: [node, /app/s.js]
          envFrom: [{ configMapRef: { name: api } }]
          ports: [{ name: http, containerPort: 3000 }]
          startupProbe: { httpGet: { path: /live, port: http }, periodSeconds: 1, failureThreshold: 30 }
          readinessProbe: { httpGet: { path: /ready, port: http }, periodSeconds: 2, timeoutSeconds: 2 }
          livenessProbe: { httpGet: { path: /live, port: http }, periodSeconds: 10 }
          lifecycle: { preStop: { sleep: { seconds: 5 } } }
          securityContext: { allowPrivilegeEscalation: false, readOnlyRootFilesystem: true, capabilities: { drop: [ALL] } }
          resources: { requests: { cpu: 50m, memory: 64Mi }, limits: { memory: 128Mi } }
          volumeMounts: [{ name: code, mountPath: /app }]
---
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata: { name: api }
spec: { maxUnavailable: 1, selector: { matchLabels: { app: api } } }
---
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata: { name: api }
spec:
  scaleTargetRef: { apiVersion: apps/v1, kind: Deployment, name: api }
  minReplicas: 2
  maxReplicas: 6
  metrics: [{ type: Resource, resource: { name: cpu, target: { type: Utilization, averageUtilization: 60 } } }]
```

HPA керує копіями, тому після першого розгортання `replicas` з маніфесту прибирають.

## 9. Вхід і мережа

`k8s/network.yaml`:

```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata: { name: api }
spec:
  ingressClassName: traefik
  rules:
    - host: demo.test
      http: { paths: [{ path: /, pathType: Prefix, backend: { service: { name: api, port: { number: 80 } } } }] }
---
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata: { name: db }
spec:
  podSelector: { matchLabels: { app: db } }
  policyTypes: [Ingress]
  ingress:
    - from:
        - podSelector: { matchLabels: { app: api } }
        - podSelector: { matchLabels: { job-name: migrate-1 } }
      ports: [{ port: 5432 }]
---
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata: { name: cache }
spec:
  podSelector: { matchLabels: { app: cache } }
  policyTypes: [Ingress]
  ingress:
    - from: [{ podSelector: { matchLabels: { app: api } } }]
      ports: [{ port: 6379 }]
```

## 10. Запуск

`$GW` у командах — адреса контролера входу: вузол і порт його Service.

`k8s/kustomization.yaml`:

```yaml
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
resources: [config.yaml, db.yaml, cache.yaml, migrate.yaml, api.yaml, network.yaml]
labels:
  - pairs: { app.kubernetes.io/part-of: demo }
```

```bash
kubectl apply -k k8s
kubectl wait --for=condition=Complete job/migrate-1 --timeout=90s
kubectl rollout status deploy/api --timeout=90s | tail -1
kubectl get pods; sleep 2
for i in 1 2 3 4; do curl -s -H 'Host: demo.test' $GW/; done
```

```text
configmap/api created
configmap/api-code created
secret/db created
service/api created
service/cache created
service/db created
deployment.apps/api created
deployment.apps/cache created
statefulset.apps/db created
poddisruptionbudget.policy/api created
horizontalpodautoscaler.autoscaling/api created
job.batch/migrate-1 created
ingress.networking.k8s.io/api created
networkpolicy.networking.k8s.io/cache created
networkpolicy.networking.k8s.io/db created
job.batch/migrate-1 condition met
deployment "api" successfully rolled out
NAME                    READY   STATUS      RESTARTS   AGE
api-7b8584ccc7-b5qnx    1/1     Running     0          9s
api-7b8584ccc7-c4qsq    1/1     Running     0          9s
cache-db558cc95-x22b6   1/1     Running     0          9s
db-0                    1/1     Running     0          9s
migrate-1-np6vd         0/1     Completed   0          9s
{"pod":"c4qsq","hits":"1","db":true}
{"pod":"b5qnx","hits":"2","db":true}
{"pod":"c4qsq","hits":"3","db":true}
{"pod":"b5qnx","hits":"4","db":true}
```

Усе створено **водночас**, і кожен дочекався свого: міграція — бази, трафік — готового API.

## 11. Перевірка на міцність

```bash
kubectl delete pod db-0 --wait=false >/dev/null; for i in $(seq 8); do sleep 1; echo "$(curl -s -o /dev/null -w '%{http_code}' -H 'Host: demo.test' $GW/) готових api: $(kubectl get deploy api -o jsonpath='{.status.readyReplicas}')"; done | uniq -c
kubectl wait --for=condition=Ready pod/db-0 --timeout=60s >/dev/null; kubectl rollout status deploy/api --timeout=60s >/dev/null; sleep 2; curl -s -H 'Host: demo.test' $GW/
kubectl exec db-0 -- psql -U app -Atc "select count(*) from information_schema.tables where table_name='visits'"
kubectl run stranger --image=busybox:1.37 --restart=Never --rm -i --quiet -- sh -c 'nc -zw2 db 5432 && echo "база: відкрито" || echo "база: закрито"'
(for i in $(seq 120); do curl -s -o /dev/null -w '%{http_code}\n' -H 'Host: demo.test' $GW/; sleep 0.1; done | sort | uniq -c > codes) & sleep 1; kubectl rollout restart deploy/api >/dev/null; kubectl rollout status deploy/api >/dev/null; wait; cat codes
```

```text
      8 200 готових api: 2
{"pod":"c4qsq","hits":"13","db":true}
1
база: закрито
    120 200
```

База перезапустилася з тими самими даними, чужий Pod до неї не дістався, а оновлення API минуло без жодної помилки.

Подумайте над `/ready`: він перевіряє базу, отже її збій може вивести **всі** копії API й перетворити часткову проблему на повну. Якщо API корисний і без бази, з `/ready` перевірку прибирають, а відсутність бази обробляють у коді.

## 12. Що далі

```text
☐ образ із CI, тег = коміт, сканування
☐ base + overlays/stage, prod
☐ Argo CD замість kubectl apply
☐ TLS: cert-manager
☐ секрети: External Secrets
☐ база: керована або оператор, копії й пробне відновлення
☐ ServiceMonitor, панель, SLO
☐ default-deny у просторі, PSS restricted
```

## Передбачте

**1.** Видалили Job `migrate-1` і знову `apply -k`. Що станеться?

*Міркування:* створиться знову й виконається. `create table if not exists` — ідемпотентно, шкоди немає. Без видалення — `unchanged`.

**2.** Змінили `DB_NAME` у ConfigMap `api`. Чи дізнається API?

*Міркування:* змінні читають на старті. Ні, до перезапуску. `configMapGenerator` вирішив би це хешем.

**3.** Кеш упав. Що побачить користувач?

*Міркування:* код ловить помилку й відповідає `cache is down`. Сайт живе: `/ready` кеш не перевіряє.

## Типові помилки

| Помилка | Чому так роблять | Як правильно |
|---|---|---|
| перекласти `depends_on` ланцюжком init-контейнерів | звично | повтори в коді |
| одна проба з `healthcheck` на все | одна ж була | три питання — три проби |
| `kompose` і в продакшн | «воно працює» | додати ресурси, безпеку, PDB |
| база як Deployment | схоже на `services.db` | StatefulSet або керована |
| усе в просторі `default` | так і починали | простір на застосунок |

## Коротко

- Один сервіс Compose → Deployment + Service + конфіг + (вхід, PDB, HPA).
- Порядку запуску немає — є готовність і повтори.
- Перевіряйте не лише «працює», а «переживає».

## Задачі для закріплення

**Рівень 1. Перекласти**

1. `restart: "no"` для одноразового скрипта.
2. `ports: ["127.0.0.1:5432:5432"]` для доступу розробника до бази.
3. `volumes: ["./nginx.conf:/etc/nginx/nginx.conf:ro"]`.
4. `deploy.resources.limits.memory: 256M`.
5. `docker compose logs -f api`.

**Рівень 2. Пояснити**

6. Чому в Compose вистачало `REDIS_HOST: cache`, і чому це працює тут?
7. Навіщо `automountServiceAccountToken: false`?
8. Чому `/live` не перевіряє базу?
9. Що дало `maxUnavailable: 0`?
10. Чому в кешу немає PVC?

**Рівень 3. Розширити**

11. Додайте обробник черги з тим самим кодом.
12. Винесіть stage і prod у накладки.
13. Додайте нічну копію бази.
14. Додайте прапорець `FEATURE_X`, що змінюється без перезбирання.
15. Підготуйте цей проєкт до втрати цілого вузла. Що вже готово, чого бракує?

## Відповіді

**1.** Job з `restartPolicy: Never`.

**2.** `kubectl port-forward svc/db 5432:5432`.

**3.** ConfigMap, змонтований з `subPath` або каталогом.

**4.** `resources.limits.memory: 256Mi` (і `requests`).

**5.** `kubectl logs -f deploy/api` або `-l app=api --prefix`.

**6.** В обох випадках вбудований DNS перетворює назву сервісу на адресу; тут це Service `cache` у тому самому просторі.

**7.** API не звертається до Kubernetes: токен лише допоміг би зловмисникові.

**8.** Перезапуск API не полагодить базу, а лише додасть навантаження.

**9.** Стару копію зупиняють лише після готовності нової: ємність не падає.

**10.** Дані відтворювані: втрата означає лише повільніші перші запити.

**11.** Ще один Deployment з тим самим образом і іншою командою, без Service та Ingress; масштабування за довжиною черги; дозвіл у NetworkPolicy.

**12.** `base/` — усе спільне; `overlays/prod` — `images`, домен, ресурси, `minReplicas`; секрети — кожному свої.

**13.** CronJob: `pg_dump -Fc` в об'єктне сховище, `concurrencyPolicy: Forbid`, дозвіл у NetworkPolicy, сповіщення про пропуск.

**14.** Ключ у ConfigMap через `configMapGenerator` (перезапуск) або файл, який застосунок перечитує.

**15.** Готово: дві копії API на різних вузлах, PDB, проби. Бракує: база на локальному диску — одна копія; потрібна реплікація або мережевий диск; Redis переживе перестворенням.
