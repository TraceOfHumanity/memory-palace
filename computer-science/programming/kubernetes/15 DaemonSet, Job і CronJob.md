# DaemonSet, Job і CronJob

Не все в кластері — сервер, що працює вічно в кількох копіях. Агент журналів потрібен рівно по одному на вузол, міграція бази — один раз, резервна копія — щоночі. Для цього є три об'єкти, і в кожного свої правила завершення, повторів та оновлення.

Пов'язані нотатки: [[06 Pod зсередини]], [[07 Deployment і ReplicaSet]], [[14 StatefulSet і бази в кластері]], [[17 Планування Pod]], [[Kubernetes — зміст]].

---

## 1. Кілька способів вибрати об'єкт

### За питанням «скільки»

| «Скільки?» | Об'єкт |
|---|---|
| стільки, скільки скажу | Deployment, StatefulSet |
| стільки, скільки вузлів | **DaemonSet** |
| доки не буде N успіхів | **Job** |
| за розкладом | **CronJob** |

### За питанням «коли кінець»

Сервер завершився — це поломка. Завдання завершилося — це успіх. Звідси різний `restartPolicy`: `Always` для серверів, `OnFailure` чи `Never` для завдань.

### За побутовою аналогією

DaemonSet — черговий на кожному поверсі. Job — замовлення, яке закривають. CronJob — будильник, що робить замовлення.

### Ключовий приклад: очищення тимчасових файлів

Треба щоночі чистити теку на **кожному** вузлі.

1. **Скільки**: по одному на вузол — отже, DaemonSet.
2. **Коли кінець**: щоночі й завершується — отже, CronJob.
3. **Аналогія**: будильник робить одне замовлення, а не по одному на поверх.

**Урок:** CronJob створює Pod на **якомусь** вузлі. Для «щоночі на кожному» беруть DaemonSet, у якому процес сам чекає потрібного часу (`while true; do clean; sleep 86400; done`), або CronJob із Job на `completions` = кількість вузлів і розсіюванням.

## 2. DaemonSet

`agent.yaml`:

```yaml
apiVersion: apps/v1
kind: DaemonSet
metadata: { name: agent }
spec:
  selector: { matchLabels: { app: agent } }
  updateStrategy: { type: RollingUpdate, rollingUpdate: { maxUnavailable: 1 } }
  template:
    metadata: { labels: { app: agent } }
    spec:
      tolerations:
        - { key: node-role.kubernetes.io/control-plane, operator: Exists, effect: NoSchedule }
      containers:
        - name: agent
          image: busybox:1.37
          command: ["sh", "-c", "echo watching $NODE; sleep 3600"]
          env: [{ name: NODE, valueFrom: { fieldRef: { fieldPath: spec.nodeName } } }]
          resources: { requests: { cpu: 10m, memory: 16Mi }, limits: { memory: 32Mi } }
          volumeMounts: [{ name: logs, mountPath: /var/log, readOnly: true }]
      volumes: [{ name: logs, hostPath: { path: /var/log } }]
```

```bash
kubectl apply -f agent.yaml; kubectl rollout status ds/agent --timeout=60s | tail -1
kubectl logs -l app=agent | sort
kubectl get ds -A | awk '{print $1, $2, $3, $6}' | column -t
```

```text
daemonset.apps/agent created
daemon set "agent" successfully rolled out
watching lab-control-plane
watching lab-worker
watching lab-worker2
NAMESPACE    NAME        DESIRED  UP-TO-DATE
kube-system  kindnet     3        3
kube-system  kube-proxy  3        3
default      agent       3        3
```

- З'явився новий вузол — Pod з'явиться сам.
- На площину керування Pod потрапив завдяки `tolerations`; без них їх було б два.
- Так працюють `kube-proxy`, CNI, збирачі журналів (Fluent Bit), `node-exporter`, драйвери сховища.
- Лише частина вузлів — `nodeSelector` у шаблоні.
- `kubectl drain` такі Pod пропускає (`--ignore-daemonsets`).

## 3. Job

`migrate.yaml`:

```yaml
apiVersion: batch/v1
kind: Job
metadata: { name: migrate }
spec:
  backoffLimit: 3
  activeDeadlineSeconds: 60
  ttlSecondsAfterFinished: 600
  template:
    spec:
      restartPolicy: Never
      containers:
        - name: migrate
          image: busybox:1.37
          command: ["sh", "-c", "echo applying 003_add_email; sleep 1; echo done"]
```

```bash
kubectl apply -f migrate.yaml; kubectl wait --for=condition=Complete job/migrate --timeout=60s
kubectl get job migrate; kubectl logs job/migrate
kubectl get pods -l job-name=migrate --no-headers | awk '{print $2, $3}'
```

```text
job.batch/migrate created
job.batch/migrate condition met
NAME      STATUS     COMPLETIONS   DURATION   AGE
migrate   Complete   1/1           4s         5s
applying 003_add_email
done
0/1 Completed
```

| Поле | Значення |
|---|---|
| `backoffLimit` | скільки невдач дозволено (типово 6) |
| `activeDeadlineSeconds` | межа часу на все завдання |
| `ttlSecondsAfterFinished` | прибрати завершене; без нього висить вічно |
| `restartPolicy: Never` | кожна спроба — новий Pod (видно журнали всіх) |
| `restartPolicy: OnFailure` | перезапуск контейнера в тому ж Pod |

Невдача:

```bash
kubectl create job broken --image=busybox:1.37 --dry-run=client -o yaml -- sh -c 'echo "cannot reach db"; exit 1' | sed 's/^spec:/spec:\n  backoffLimit: 1/' | kubectl apply -f -
kubectl wait --for=condition=Failed job/broken --timeout=60s
kubectl get pods -l job-name=broken --no-headers | awk '{print $2, $3}'
kubectl get job broken -o jsonpath='{.status.conditions[?(@.type=="Failed")].message}{"\n"}'
```

```text
job.batch/broken created
job.batch/broken condition met
0/1 Error
0/1 Error
Job has reached the specified backoff limit
```

Дві спроби (перша й один повтор), між ними — пауза, що зростає.

Шаблон Job незмінний: щоб виконати знову, створюють нову — з новою назвою або `generateName`. У CI зручно називати за версією: `migrate-1-4-2`.

### Паралельна робота

`work.yaml`:

```yaml
apiVersion: batch/v1
kind: Job
metadata: { name: resize }
spec:
  completions: 6
  parallelism: 3
  completionMode: Indexed
  template:
    spec:
      restartPolicy: Never
      containers:
        - name: w
          image: busybox:1.37
          command: ["sh", "-c", "echo part $JOB_COMPLETION_INDEX of 6; sleep 2"]
```

```bash
kubectl apply -f work.yaml; sleep 2; kubectl get job resize -o jsonpath='активних: {.status.active}{"\n"}'
kubectl wait --for=condition=Complete job/resize --timeout=60s >/dev/null; kubectl logs -l job-name=resize --tail=-1 | sort
```

```text
job.batch/resize created
активних: 3
part 0 of 6
part 1 of 6
part 2 of 6
part 3 of 6
part 4 of 6
part 5 of 6
```

Кожен Pod знає свій номер і бере свою частину даних. Інший шаблон — черга: `parallelism: 5` без `completions`, а завдання Pod беруть із RabbitMQ чи Redis.

**Завдання має бути ідемпотентним.** Job гарантує «щонайменше раз», а не «рівно раз»: вузол може зникнути після роботи, але до звіту, і Pod запустять знову.

`podFailurePolicy` розрізняє помилки: код 42 — зупинитися одразу, бо повторювати марно; виселення вузлом — не рахувати за спробу.

## 4. CronJob

`backup.yaml`:

```yaml
apiVersion: batch/v1
kind: CronJob
metadata: { name: backup }
spec:
  schedule: "0 3 * * *"
  timeZone: Europe/Kyiv
  concurrencyPolicy: Forbid
  startingDeadlineSeconds: 600
  successfulJobsHistoryLimit: 3
  failedJobsHistoryLimit: 3
  jobTemplate:
    spec:
      backoffLimit: 2
      activeDeadlineSeconds: 3600
      template:
        spec:
          restartPolicy: Never
          containers:
            - name: backup
              image: busybox:1.37
              command: ["sh", "-c", "echo backup finished"]
```

```bash
kubectl apply -f backup.yaml; kubectl get cronjob backup
kubectl create job --from=cronjob/backup manual-1; kubectl wait --for=condition=Complete job/manual-1 --timeout=60s >/dev/null; kubectl logs job/manual-1
kubectl patch cronjob backup -p '{"spec":{"suspend":true}}'; kubectl get cronjob backup --no-headers | awk '{print $1, "suspend=" $(NF-3)}'
```

```text
cronjob.batch/backup created
NAME     SCHEDULE    TIMEZONE      SUSPEND   ACTIVE   LAST SCHEDULE   AGE
backup   0 3 * * *   Europe/Kyiv   False     0        <none>          0s
job.batch/manual-1 created
backup finished
cronjob.batch/backup patched
backup suspend=True
```

Запуск уручну через `--from` — найкращий спосіб перевірити, не чекаючи третьої ночі.

```text
┌ хвилина (0–59)
│ ┌ година (0–23)
│ │ ┌ день місяця (1–31)
│ │ │ ┌ місяць (1–12)
│ │ │ │ ┌ день тижня (0–6, 0 — неділя)
0 3 * * *      щодня о 3:00
*/15 * * * *   кожні 15 хвилин
0 9 * * 1-5    у будні о 9:00
```

| `concurrencyPolicy` | Попередній ще працює |
|---|---|
| `Allow` (типово) | запустити ще один поруч |
| `Forbid` | пропустити |
| `Replace` | убити старий, запустити новий |

- Без `timeZone` час — зона контролера, зазвичай UTC.
- Перехід на літній час: завдання між 3:00 і 4:00 може не виконатися чи виконатися двічі. Обирайте інший час або UTC.
- Якщо пропущено понад 100 запусків (контролер лежав), CronJob без `startingDeadlineSeconds` відмовиться рахувати далі.
- Розклад **приблизний**: зазвичай один раз, зрідка двічі чи жодного. Знову ідемпотентність.

### Стежити за CronJob

Непомітна смерть — головна біда: копій не було місяць, і ніхто не знав. Метрика `kube_cronjob_status_last_successful_time`, сповіщення «давніше ніж 26 годин», або зовнішній «пульс» (healthchecks.io) останньою командою.

## Передбачте

**1.** Job з `restartPolicy: Always`.

*Міркування:* завдання ніколи б не завершилося. API відхилить.

**2.** CronJob щохвилини, завдання триває три, політика `Allow`. Що накопичиться?

*Міркування:* щохвилини +1, водночас працюють близько трьох. Якщо сповільниться — більше й більше.

**3.** Вузол вилучили з кластера, DaemonSet має 3 Pod. Скільки стане?

*Міркування:* бажане число = кількість придатних вузлів. 2, переносити нікуди й не треба.

## Типові помилки

| Помилка | Чому так буває | Як правильно |
|---|---|---|
| міграції в init-контейнері Deployment | «перед стартом» | кожна копія запустить; Job перед розгортанням |
| немає `ttlSecondsAfterFinished` | не помітно | сотні завершених Pod |
| CronJob без `concurrencyPolicy` | типове `Allow` | накладання запусків |
| неідемпотентне завдання | «воно ж один раз» | можливий повтор |
| DaemonSet без лімітів | «дрібний агент» | з'їдає ресурси **кожного** вузла |

## Коротко

- DaemonSet — по одному на вузол; Job — до успіху; CronJob — за розкладом.
- Job: `backoffLimit`, `activeDeadlineSeconds`, `ttlSecondsAfterFinished`.
- CronJob: `timeZone`, `concurrencyPolicy: Forbid`, перевірка через `--from`.
- Усі завдання — ідемпотентні.

## Задачі для закріплення

**Рівень 1. Обрати**

1. Збирач журналів.
2. Розсилка листів щопонеділка о 8:00.
3. Одноразове перерахування рахунків.
4. Обробник черги, що працює постійно.
5. Драйвер GPU на вузлах із мітками `gpu=true`.

**Рівень 2. Прочитати**

6. `schedule: "30 */6 * * *"`.
7. `completions: 10`, `parallelism: 4`. Скільки хвиль, якщо кожна частина триває однаково?
8. `backoffLimit: 0`.
9. `concurrencyPolicy: Replace` для резервної копії.
10. DaemonSet `DESIRED 3 CURRENT 3 READY 2`.

**Рівень 3. Застосувати**

11. Опишіть конвеєр: міграція, потім Deployment, із зупинкою у разі невдачі.
12. CronJob не запускався два дні. Послідовність перевірок.
13. Обробіть мільйон файлів двадцятьма паралельними Pod.
14. Job має sidecar з проксі до бази. Що врахувати?
15. Запустіть команду один раз на **кожному** вузлі.

## Відповіді

**1.** DaemonSet.

**2.** CronJob: `0 8 * * 1` з `timeZone`.

**3.** Job.

**4.** Deployment.

**5.** DaemonSet з `nodeSelector: { gpu: "true" }`.

**6.** О 0:30, 6:30, 12:30, 18:30.

**7.** Три: 4 + 4 + 2.

**8.** Жодного повтору: перша невдача провалює Job.

**9.** Погано: довга копія ніколи не завершиться, її щоразу вбиватиме наступна. `Forbid`.

**10.** На одному вузлі Pod не готовий: `kubectl get pods -o wide`, `describe`, `logs`.

**11.** `kubectl apply -f migrate-1.4.2.yaml && kubectl wait --for=condition=Complete job/migrate-1-4-2 --timeout=300s && kubectl apply -f k8s/`. Щоб не чекати марно невдачі, перевіряти й `condition=Failed`. У Helm — hook `pre-upgrade`, в Argo CD — `PreSync`.

**12.** `kubectl get cronjob` (`SUSPEND`, `LAST SCHEDULE`), `describe` (події), `kubectl get jobs`, квота простору, попередній Job, що висить за `Forbid`, часовий пояс.

**13.** Indexed Job: `completions: 1000`, `parallelism: 20`, кожен індекс — тисяча файлів; або черга з іменами файлів.

**14.** Проксі має бути нативним sidecar (`initContainers` з `restartPolicy: Always`), інакше Job не завершиться.

**15.** Тимчасовий DaemonSet, у якому init-контейнер виконує команду, а основний просто чекає; після перевірки видалити. Або `kubectl debug node/X` для кожного вузла циклом.
