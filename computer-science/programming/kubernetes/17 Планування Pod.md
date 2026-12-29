# Планування Pod

Планувальник сам знаходить вузол, але не знає, що ваші дві копії бази не повинні опинитися на одній машині, а завдання з навчання моделі потребує GPU. Підказати йому можна з двох боків: Pod вибирає вузли, а вузли відштовхують чужі Pod. Тут — усі інструменти й головне: яким розв'язати яку задачу.

Пов'язані нотатки: [[02 Архітектура кластера]], [[16 Ресурси, QoS і квоти]], [[08 Проби і охайне завершення]], [[28 Експлуатація кластера]], [[Kubernetes — зміст]].

---

## 1. Карта інструментів

| Задача | Інструмент |
|---|---|
| «лише на вузлах із SSD» | `nodeSelector`, `nodeAffinity` |
| «цей вузол не для всіх» | **taint** на вузлі + **toleration** у Pod |
| «копії — на різні вузли й зони» | `topologySpreadConstraints` |
| «поруч із кешем», «подалі від конкурента» | `podAffinity`, `podAntiAffinity` |
| «важливе витісняє неважливе» | `PriorityClass` |
| «не прибирай більше ніж одну» | `PodDisruptionBudget` |

## 2. Кілька способів зрозуміти

### Магніт і репелент

Affinity **притягує** Pod до вузла. Taint **відштовхує** всіх, хто не має захисту.

### Фільтр і оцінка

`required` — фільтр: не підходить — `Pending`. `preferred` — бали: бажано, але можна й інакше.

### Рішення на мить

Правила діють **під час розміщення**: `IgnoredDuringExecution`. Змінили мітку вузла — Pod, що вже там, лишиться.

### Ключовий приклад: вузол із GPU лише для ML

Хочемо: ML-завдання йдуть на GPU-вузол, і **ніхто інший** його не займає.

```bash
kubectl label node lab-worker2 gpu=true --overwrite
kubectl taint node lab-worker2 gpu=true:NoSchedule --overwrite
```

```text
node/lab-worker2 labeled
node/lab-worker2 modified
```

`ml.yaml`:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata: { name: plain }
spec:
  replicas: 3
  selector: { matchLabels: { app: plain } }
  template:
    metadata: { labels: { app: plain } }
    spec: { containers: [{ name: c, image: "busybox:1.37", command: [sleep, "3600"] }] }
---
apiVersion: apps/v1
kind: Deployment
metadata: { name: tolerant }
spec:
  replicas: 6
  selector: { matchLabels: { app: tolerant } }
  template:
    metadata: { labels: { app: tolerant } }
    spec:
      tolerations: [{ key: gpu, operator: Equal, value: "true", effect: NoSchedule }]
      containers: [{ name: c, image: "busybox:1.37", command: [sleep, "3600"] }]
---
apiVersion: apps/v1
kind: Deployment
metadata: { name: ml }
spec:
  replicas: 3
  selector: { matchLabels: { app: ml } }
  template:
    metadata: { labels: { app: ml } }
    spec:
      tolerations: [{ key: gpu, operator: Equal, value: "true", effect: NoSchedule }]
      nodeSelector: { gpu: "true" }
      containers: [{ name: c, image: "busybox:1.37", command: [sleep, "3600"] }]
```

```bash
kubectl apply -f ml.yaml >/dev/null; for d in plain tolerant ml; do kubectl rollout status deploy/$d >/dev/null; done
kubectl get pods -o custom-columns=APP:.metadata.labels.app,NODE:.spec.nodeName --no-headers | sort | uniq -c
```

```text
      3 ml         lab-worker2
      3 plain      lab-worker
      3 tolerant   lab-worker
      3 tolerant   lab-worker2
```

1. **Магніт і репелент**: `plain` відштовхнуто; `tolerant` може, але не мусить; `ml` має і захист, і магніт.
2. **Фільтр**: `nodeSelector` лишив для `ml` один вузол.
3. **Мить**: знімемо taint — ніхто нікуди не переїде.

**Урок:** toleration **не притягує**, а лише дозволяє. Для виділених вузлів потрібні **обидва**: taint, щоб не пускати чужих, і affinity, щоб привести своїх.

```bash
kubectl taint node lab-worker2 gpu=true:NoSchedule-
kubectl label node lab-worker2 gpu-
kubectl delete -f ml.yaml >/dev/null
```

```text
node/lab-worker2 untainted
node/lab-worker2 unlabeled
```

## 3. nodeSelector і nodeAffinity

```yaml
affinity:
  nodeAffinity:
    requiredDuringSchedulingIgnoredDuringExecution:
      nodeSelectorTerms:
        - matchExpressions:
            - { key: kubernetes.io/arch, operator: In, values: [arm64] }
            - { key: topology.kubernetes.io/zone, operator: NotIn, values: [eu-west-1c] }
    preferredDuringSchedulingIgnoredDuringExecution:
      - weight: 80
        preference:
          matchExpressions: [{ key: disk, operator: In, values: [ssd] }]
```

Умови в одному `matchExpressions` — «і», кілька `nodeSelectorTerms` — «або». Готові мітки вузлів:

```bash
kubectl get node lab-worker -o json | jq -r '.metadata.labels | to_entries[] | "\(.key)=\(.value)"'
```

```text
beta.kubernetes.io/arch=arm64
beta.kubernetes.io/os=linux
kubernetes.io/arch=arm64
kubernetes.io/hostname=lab-worker
kubernetes.io/os=linux
```

У хмарі додаються `topology.kubernetes.io/zone`, `…/region`, `node.kubernetes.io/instance-type`.

## 4. Taints і tolerations

| Ефект | Дія |
|---|---|
| `NoSchedule` | нових не пускати |
| `PreferNoSchedule` | уникати, якщо можна |
| `NoExecute` | не пускати **й вигнати** наявних |

Площина керування має `node-role.kubernetes.io/control-plane:NoSchedule` — тому там немає ваших Pod. Kubernetes і сам вішає taints на хворі вузли: `not-ready`, `unreachable`, `memory-pressure`, `disk-pressure`. До кожного Pod він додає захист на 300 секунд:

```bash
kubectl run t --image=busybox:1.37 -- sleep 3600 >/dev/null; kubectl get pod t -o json | jq -c '.spec.tolerations[] | {key, effect, tolerationSeconds}'
```

```text
{"key":"node.kubernetes.io/not-ready","effect":"NoExecute","tolerationSeconds":300}
{"key":"node.kubernetes.io/unreachable","effect":"NoExecute","tolerationSeconds":300}
```

Ось звідки п'ять хвилин до переїзду після смерті вузла. Для швидшої реакції зменшіть `tolerationSeconds`.

## 5. Розкидати копії

`spread.yaml`:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata: { name: spread }
spec:
  replicas: 4
  selector: { matchLabels: { app: spread } }
  template:
    metadata: { labels: { app: spread } }
    spec:
      topologySpreadConstraints:
        - maxSkew: 1
          topologyKey: kubernetes.io/hostname
          whenUnsatisfiable: DoNotSchedule
          labelSelector: { matchLabels: { app: spread } }
          matchLabelKeys: [pod-template-hash]
          nodeTaintsPolicy: Honor
      containers: [{ name: c, image: "busybox:1.37", command: [sleep, "3600"] }]
```

```bash
kubectl apply -f spread.yaml >/dev/null; kubectl rollout status deploy/spread >/dev/null
kubectl get pods -l app=spread -o custom-columns=NODE:.spec.nodeName --no-headers | sort | uniq -c
```

```text
      2 lab-worker
      2 lab-worker2
```

- `topologyKey` — мітка, що утворює групи: вузол, зона, стійка.
- `maxSkew` — дозволена різниця між найповнішою й найпорожнішою групою.
- `whenUnsatisfiable`: `DoNotSchedule` — суворо, `ScheduleAnyway` — бажано.
- `matchLabelKeys: [pod-template-hash]` рахує лише копії нової версії, інакше під час оновлення розподіл перекошується.
- `nodeTaintsPolicy: Honor` не рахує вузлів, куди Pod усе одно не пустять.

Типове поєднання: зона — `ScheduleAnyway`, вузол — `ScheduleAnyway` або суворо.

## 6. podAffinity і podAntiAffinity

«Не став двох копій на один вузол»:

`anti.yaml`:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata: { name: anti }
spec:
  replicas: 3
  selector: { matchLabels: { app: anti } }
  template:
    metadata: { labels: { app: anti } }
    spec:
      affinity:
        podAntiAffinity:
          requiredDuringSchedulingIgnoredDuringExecution:
            - labelSelector: { matchLabels: { app: anti } }
              topologyKey: kubernetes.io/hostname
      containers: [{ name: c, image: "busybox:1.37", command: [sleep, "3600"] }]
```

```bash
kubectl apply -f anti.yaml >/dev/null; sleep 5
kubectl get pods -l app=anti -o custom-columns=NODE:.spec.nodeName,PHASE:.status.phase --no-headers | sort
kubectl events --types=Warning 2>/dev/null | grep -oE "[0-9] node\(s\) didn't match pod anti-affinity rules" | head -1
```

```text
<none>        Pending
lab-worker    Running
lab-worker2   Running
2 node(s) didn't match pod anti-affinity rules
```

Два робочі вузли — третій копії місця немає. Сувора антиафінність обмежує кількість копій кількістю вузлів і **блокує оновлення** з `maxUnavailable: 0`: новій копії нікуди стати. Для розкидання беріть `topologySpreadConstraints` або `preferred`.

`podAffinity` притягує до інших Pod (API поруч із кешем) — рідко варте втрати гнучкості.

## 7. Пріоритет і витіснення

```yaml
apiVersion: scheduling.k8s.io/v1
kind: PriorityClass
metadata: { name: critical }
value: 100000
preemptionPolicy: PreemptLowerPriority
description: "Customer-facing services"
```

Pod з вищим пріоритетом, якому бракує місця, **витісняє** нижчих. Корисний прийом — «подушка»: Pod-порожняки з від'ємним пріоритетом і великими `requests`. Коли приходить справжнє навантаження, їх миттєво витісняють, а автомасштабування тим часом додає вузол.

Не давайте всім найвищий пріоритет: він втратить зміст.

## 8. Чому Pod у Pending

```text
0/5 nodes are available:
  1 node(s) had untolerated taint(s),
  2 Insufficient memory,
  1 node(s) didn't match Pod's node affinity/selector,
  1 node(s) had volume node affinity conflict.
```

Повідомлення планувальника перелічує **кожен** вузол і причину. Суми мають скластися в загальну кількість.

| Причина | Дія |
|---|---|
| `Insufficient cpu/memory` | зменшити `requests`, додати вузли |
| `untolerated taint` | toleration або інший вузол |
| `didn't match … affinity/selector` | перевірити мітки вузлів |
| `volume node affinity conflict` | диск в іншій зоні |
| `didn't match pod anti-affinity rules` | замало вузлів |
| `didn't match pod topology spread constraints` | пом'якшити до `ScheduleAnyway` |

### Перерозподіл

Планувальник не рухає розміщених Pod. Додали вузол — він порожній, доки щось не перестворять. Допомагають `kubectl rollout restart` або **descheduler**.

## Передбачте

**1.** На вузол повісили `NoExecute`. Pod має toleration з `tolerationSeconds: 60`. Що станеться?

*Міркування:* проживе ще 60 секунд і буде виселений.

**2.** `nodeSelector: { disk: ssd }`, такої мітки немає на жодному вузлі.

*Міркування:* фільтр нікого не лишив. `Pending`, доки мітка не з'явиться; тоді розміститься сам.

**3.** Дві копії, `maxSkew: 1` за зоною, три зони, одна недоступна. Чи завадить `DoNotSchedule`?

*Міркування:* групи рахують за наявними вузлами; копії підуть у дві живі зони. Але якщо в третій зоні вузли є, та повні, правило може тримати Pod у `Pending`.

## Типові помилки

| Помилка | Чому так думають | Як насправді |
|---|---|---|
| лише toleration для виділеного вузла | «дозволив — піде» | може опинитися деінде; додати affinity |
| сувора антиафінність усюди | «надійність» | заблоковані оновлення й масштаб |
| `nodeName` у маніфесті | «точно туди» | минає планувальник і перевірки |
| назва вузла в `nodeSelector` | простіше | вузли змінюються; мітки за призначенням |
| немає розкидання | «планувальник розумний» | усі копії можуть бути на одному вузлі |

## Коротко

- Магніт — affinity; репелент — taint; дозвіл — toleration.
- `required` — фільтр, `preferred` — бали.
- Розкидати — `topologySpreadConstraints`.
- Рішення лише під час розміщення.
- Повідомлення `0/N nodes` пояснює все.

## Задачі для закріплення

**Рівень 1. Обрати інструмент**

1. База лише на вузлах із NVMe.
2. Вузли, які не можна займати звичайними сервісами.
3. Шість копій рівномірно в трьох зонах.
4. Платіжний сервіс важливіший за звіти.
5. Під час обслуговування лишати щонайменше дві копії.

**Рівень 2. Пояснити**

6. Pod із toleration до GPU опинився на звичайному вузлі.
7. `0/3 nodes are available: 3 node(s) had untolerated taint(s)`.
8. Після додавання двох вузлів навантаження на старих не змінилося.
9. Оновлення зупинилося: `didn't match pod anti-affinity rules`.
10. Усі копії опинилися в одній зоні, хоча вузлів у зонах порівну.

**Рівень 3. Застосувати**

11. Напишіть розкидання: зони — бажано, вузли — бажано, різниця не більш як 1.
12. Виділіть два вузли команді `data`.
13. Кластер змішаний: amd64 та arm64, образ лише amd64.
14. Опишіть «подушку» для швидкого масштабування.
15. Потрібно вивести вузол з обслуговування без простою. Які інструменти разом це забезпечать?

## Відповіді

**1.** `nodeAffinity` (required) за міткою `disk=nvme`.

**2.** Taint + toleration + affinity для своїх.

**3.** `topologySpreadConstraints` з `topology.kubernetes.io/zone`.

**4.** `PriorityClass`.

**5.** `PodDisruptionBudget` з `minAvailable: 2`.

**6.** Toleration дозволяє, але не притягує: додати `nodeSelector`.

**7.** Усі вузли мають taint, якого Pod не терпить: наприклад, лише площина керування або всі `not-ready`.

**8.** Планувальник не переносить наявних: `rollout restart` або descheduler.

**9.** Новій копії потрібен вузол без старої, а вільних немає: `maxUnavailable: 1`, більше вузлів або `preferred`.

**10.** Немає обмеження за зоною або діє лише за вузлом; можливо, диски чи образи прив'язали до зони.

**11.**

```yaml
topologySpreadConstraints:
  - { maxSkew: 1, topologyKey: topology.kubernetes.io/zone, whenUnsatisfiable: ScheduleAnyway, labelSelector: { matchLabels: { app: api } } }
  - { maxSkew: 1, topologyKey: kubernetes.io/hostname, whenUnsatisfiable: ScheduleAnyway, labelSelector: { matchLabels: { app: api } } }
```

**12.** Мітка `team=data` і taint `team=data:NoSchedule` на двох вузлах; у Pod команди — toleration і `nodeSelector`; щоб не забували, додавати автоматично через політику допуску.

**13.** `nodeSelector: { kubernetes.io/arch: amd64 }`, а краще зібрати мультиплатформний образ.

**14.** Deployment з `pause`, `PriorityClass` зі значенням −10, `requests` розміром з типове навантаження; витіснення звільняє місце негайно, а порожняки в `Pending` змушують додати вузол.

**15.** Щонайменше дві копії, розкидання за вузлами, PDB, readiness, `preStop`, `kubectl drain`.
