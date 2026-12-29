# Ресурси, QoS і квоти

Два числа — `requests` і `limits` — вирішують, на який вузол потрапить Pod, чи не загальмує він сусідів і кого вб'ють першим, коли скінчиться пам'ять. Не вказати їх — теж рішення, і зазвичай найгірше. Тут — що насправді робить кожне, як підібрати значення й обмежити цілу команду.

Пов'язані нотатки: [[18 Ресурси і продуктивність]], [[17 Планування Pod]], [[18 Автомасштабування]], [[04 Пам'ять процесу і алокатори]], [[Kubernetes — зміст]].

---

## 1. Два числа — дві ролі

| | `requests` | `limits` |
|---|---|---|
| Хто використовує | **планувальник** | **ядро** вузла (cgroups) |
| Коли | перед розміщенням | під час роботи |
| Значення | «зарезервуй мені» | «не більше ніж» |
| Процесор понад | можна, якщо вільний | **пригальмування** |
| Пам'ять понад | можна, якщо вільна | **OOMKilled** |

```yaml
resources:
  requests: { cpu: 250m, memory: 256Mi }
  limits: { memory: 512Mi }
```

Процесор: `1` = одне ядро, `250m` = чверть. Пам'ять: `Mi`, `Gi` — степені двійки.

## 2. Кілька способів зрозуміти

### Столик у ресторані

`requests` — заброньовані місця: столик ваш, навіть порожній. `limits` — скільки людей пустять за нього. Ресторан рахує **бронювання**, а не гостей.

### Стисне й нестисне

Процесорний час можна видати пізніше — програма лише сповільниться. Пам'ять забрати не можна — лишається вбити.

### Обіцянка планувальнику

Планувальник не дивиться, скільки Pod **споживає**. Він складає `requests`. Тому вузол буває порожній за навантаженням і повний за бронюванням, або навпаки.

### Ключовий приклад: вузол «повний», а процесор вільний

```bash
kubectl create deployment greedy --image=busybox:1.37 --replicas=3 --dry-run=client -o yaml -- sleep 3600 | kubectl set resources --local -f - --requests=cpu=5 -o yaml | kubectl apply -f -
sleep 4; kubectl get pods -l app=greedy --no-headers | awk '{print $2, $3}'
kubectl events --types=Warning 2>/dev/null | grep -o 'Insufficient cpu' | head -1
kubectl top nodes 2>/dev/null | awk '{print $1, $3}' | column -t
```

```text
deployment.apps/greedy created
0/1 Pending
1/1 Running
1/1 Running
Insufficient cpu
NAME               CPU(%)
lab-control-plane  2%
lab-worker         0%
lab-worker2        0%
```

1. **Столик**: по 5 ядер заброньовано на вузлах із вісьмома, другий на той самий вузол не вміщується.
2. **Стисне**: насправді `sleep` не споживає нічого.
3. **Обіцянка**: третій чекає, хоча процесор вільний.

**Урок:** завищені `requests` — гроші за порожні столики. Занижені — натовп за одним столом, коли всі прийдуть.

## 3. Пам'ять: OOMKilled

```bash
kubectl run hog --image=node:24-alpine --restart=Never --overrides='{"spec":{"containers":[{"name":"hog","image":"node:24-alpine","command":["node","-e","const a=[];setInterval(()=>a.push(Buffer.alloc(2e7,1)),50)"],"resources":{"limits":{"memory":"100Mi"}}}]}}' >/dev/null
kubectl wait --for=jsonpath='{.status.phase}'=Failed pod/hog --timeout=60s >/dev/null
kubectl get pod hog --no-headers | awk '{print $1, $3}'
kubectl get pod hog -o json | jq -c '{exit: .status.containerStatuses[0].state.terminated.exitCode, reason: .status.containerStatuses[0].state.terminated.reason, requests: .spec.containers[0].resources.requests}'
```

```text
hog OOMKilled
{"exit":137,"reason":"OOMKilled","requests":{"memory":"100Mi"}}
```

- Код 137. Вказали лише `limits` — `requests` стали такі самі.
- Це не те саме, що **виселення**: OOM убиває ядро за ліміт контейнера; виселяє kubelet, коли бракує пам'яті чи диска всьому **вузлу**.
- Node.js: `--max-old-space-size` ≈ 75 % ліміту; JVM: `MaxRAMPercentage`; Go: `GOMEMLIMIT`.

## 4. Процесор: пригальмування

Ліміт `500m` = 50 мс роботи на кожні 100 мс. Вичерпав — чекай до кінця відрізка, навіть якщо процесор вільний:

`speed.yaml`:

```yaml
apiVersion: v1
kind: ConfigMap
metadata: { name: work }
data:
  work.js: |
    const fs = require('node:fs');
    const start = Date.now();
    let x = 0;
    for (let i = 0; i < 2e8; i++) x += i;
    const throttled = fs.readFileSync('/sys/fs/cgroup/cpu.stat', 'utf8').match(/nr_throttled (\d+)/)[1];
    console.log(Date.now() - start, 'ms, throttled', throttled);
---
apiVersion: v1
kind: Pod
metadata: { name: free }
spec:
  restartPolicy: Never
  volumes: [{ name: w, configMap: { name: work } }]
  containers:
    - { name: c, image: "node:24-alpine", command: [node, /w/work.js], volumeMounts: [{ name: w, mountPath: /w }] }
---
apiVersion: v1
kind: Pod
metadata: { name: slow }
spec:
  restartPolicy: Never
  volumes: [{ name: w, configMap: { name: work } }]
  containers:
    - name: c
      image: node:24-alpine
      command: [node, /w/work.js]
      volumeMounts: [{ name: w, mountPath: /w }]
      resources: { limits: { cpu: 200m, memory: 128Mi } }
```

```bash
kubectl apply -f speed.yaml >/dev/null
kubectl wait --for=jsonpath='{.status.phase}'=Succeeded pod/slow pod/free --timeout=60s >/dev/null
echo "без ліміту: $(kubectl logs free)"; echo "ліміт 200m: $(kubectl logs slow)"
```

```text
без ліміту: 199 ms, throttled 0
ліміт 200m: 1205 ms, throttled 4
```

### Чи ставити ліміт процесора

| За | Проти |
|---|---|
| передбачувана швидкість | затримки через пригальмування за вільного процесора |
| захист від «шумного сусіда» | захист уже дають `requests`: за нестачі час ділять пропорційно їм |
| клас `Guaranteed` | — |

Поширена практика: **пам'ять** — ліміт завжди, часто рівний `requests`; **процесор** — `requests` завжди, ліміт лише де потрібна однакова швидкість чи чужий код.

## 5. Класи якості (QoS)

Kubernetes сам визначає клас і за ним вибирає, кого вбити першим:

| Клас | Умова | Черга на вихід |
|---|---|---|
| `BestEffort` | нічого не вказано | перші |
| `Burstable` | щось вказано | за перевищенням `requests` |
| `Guaranteed` | `requests` = `limits` для процесора й пам'яті в усіх контейнерах | останні |

```bash
mk() { kubectl run $1 --image=busybox:1.37 --overrides="{\"spec\":{\"containers\":[{\"name\":\"$1\",\"image\":\"busybox:1.37\",\"command\":[\"sleep\",\"3600\"],\"resources\":$2}]}}" >/dev/null; }
mk a '{}'; mk b '{"requests":{"memory":"32Mi"}}'; mk c '{"limits":{"cpu":"50m","memory":"32Mi"}}'; sleep 2
for p in a b c; do echo "$p $(kubectl get pod $p -o jsonpath='{.status.qosClass}') oom_score_adj=$(kubectl exec $p -- cat /proc/1/oom_score_adj)"; done
```

```text
a BestEffort oom_score_adj=1000
b Burstable oom_score_adj=998
c Guaranteed oom_score_adj=-997
```

`oom_score_adj` — підказка ядру: що більше, то раніше вб'ють.

## 6. Як підібрати числа

1. Почати з розумного: `cpu: 100m`, `memory: 256Mi`, ліміт пам'яті `512Mi`.
2. Дати справжнє навантаження щонайменше на день.
3. Подивитися фактичне: `kubectl top pod --containers`, графіки за тиждень.
4. `requests` пам'яті — близько до максимуму, процесора — 80–95-й перцентиль.
5. Переглядати раз на квартал. Допоможе VPA у режимі рекомендацій або Goldilocks, KRR.

```bash
kubectl top pods 2>/dev/null | head -4 || true
```

Змінити ресурси працюючого Pod без перезапуску дозволяє підресурс `resize`:

```bash
kubectl patch pod b --subresource resize -p '{"spec":{"containers":[{"name":"b","resources":{"requests":{"memory":"64Mi"}}}]}}'
sleep 2; kubectl get pod b -o jsonpath='{.status.containerStatuses[0].resources.requests.memory} restarts={.status.containerStatuses[0].restartCount}{"\n"}'
```

```text
pod/b patched
64Mi restarts=0
```

## 7. Обмежити команду: LimitRange і ResourceQuota

**LimitRange** — типові значення й межі для **кожного** контейнера простору. **ResourceQuota** — сума на **весь** простір.

`quota.yaml`:

```yaml
apiVersion: v1
kind: LimitRange
metadata: { name: defaults }
spec:
  limits:
    - type: Container
      defaultRequest: { cpu: 50m, memory: 64Mi }
      default: { memory: 128Mi }
      max: { memory: 1Gi }
---
apiVersion: v1
kind: ResourceQuota
metadata: { name: team }
spec:
  hard:
    requests.cpu: "1"
    requests.memory: 1Gi
    limits.memory: 2Gi
    pods: "10"
    persistentvolumeclaims: "5"
    services.loadbalancers: "1"
```

```bash
kubectl delete pod --all --grace-period=1 >/dev/null; kubectl apply -f quota.yaml
kubectl run plain --image=busybox:1.37 -- sleep 3600 >/dev/null
kubectl get pod plain -o jsonpath='{.spec.containers[0].resources}{"\n"}'
kubectl create deployment big --image=busybox:1.37 --replicas=3 --dry-run=client -o yaml -- sleep 3600 | kubectl set resources --local -f - --requests=cpu=400m -o yaml | kubectl apply -f - >/dev/null; sleep 3
kubectl get deploy big --no-headers | awk '{print $1, $2}'
kubectl get rs -l app=big -o jsonpath='{.items[0].status.conditions[0].message}{"\n"}' | grep -o 'exceeded quota.*'
kubectl describe quota team | tail -7
```

```text
limitrange/defaults created
resourcequota/team created
{"limits":{"memory":"128Mi"},"requests":{"cpu":"50m","memory":"64Mi"}}
big 2/3
exceeded quota: team, requested: requests.cpu=400m, used: requests.cpu=850m, limited: requests.cpu=1
--------                ----   ----
limits.memory           384Mi  2Gi
persistentvolumeclaims  0      5
pods                    3      10
requests.cpu            850m   1
requests.memory         192Mi  1Gi
services.loadbalancers  0      1
```

Deployment створено без помилки, а копій дві з трьох: відмову отримав контролер ReplicaSet. Тому повідомлення про квоту шукають у **ReplicaSet**, а не в Deployment.

Якщо в просторі є квота на пам'ять, Pod **без** указаних ресурсів відхилять. LimitRange рятує, підставляючи типові.

## 8. Вузол зсередини

```text
усього ─ зарезервовано системі ─ зарезервовано kubelet ─ поріг виселення = Allocatable
```

`Allocatable` менше за фізичне. Під тиском (`MemoryPressure`, `DiskPressure`) kubelet виселяє Pod у стан `Evicted`: спершу ті, що перевищили `requests`. Диск закінчується частіше, ніж здається: журнали, образи, `emptyDir`. Для нього теж є `requests.ephemeral-storage`.

## Передбачте

**1.** `requests.memory: 1Gi`, `limits.memory: 4Gi`, на вузлі 10 таких Pod і 16 ГБ. Що станеться, коли всі візьмуть по 2 ГБ?

*Міркування:* потрібно 20 > 16. Жоден не перевищив свого ліміту, але вузлу бракує: почнеться виселення або системний OOM.

**2.** Pod з `limits.cpu: 100m` стартує хвилину, хоча локально — три секунди.

*Міркування:* запуск JVM чи Node.js — робота процесора; 10 % ядра розтягують її вдесятеро. Прибрати ліміт або дати більше.

**3.** `kubectl top` показує 40 % процесора, а нові Pod у `Pending: Insufficient cpu`.

*Міркування:* планувальник рахує `requests`, їхня сума близька до 100 %. Зменшити завищені або додати вузлів.

## Типові помилки

| Помилка | Чому так буває | Наслідок |
|---|---|---|
| нічого не вказано | «працює» | `BestEffort`: гине першим, шкодить сусідам |
| `requests` скопійовано з прикладу | поспіх | переплата або перевантаження |
| ліміт процесора «для порядку» | симетрія | затримки без видимої причини |
| `memory: 500m` | звичка | пів байта |
| ліміт пам'яті впритул до звичайного | економія | OOM на першому піку |

## Коротко

- `requests` — бронювання для планувальника, `limits` — стеля від ядра.
- Процесор гальмують, за пам'ять убивають.
- QoS: Guaranteed > Burstable > BestEffort.
- LimitRange — на контейнер, ResourceQuota — на простір.

## Задачі для закріплення

**Рівень 1. Поняття**

1. Скільки це: `1500m`, `0.1`, `2Gi`?
2. Хто дивиться на `requests`?
3. Клас QoS для `requests: {cpu: 100m}`, `limits: {cpu: 100m}`.
4. Код виходу OOM.
5. Чим виселення відрізняється від OOMKilled?

**Рівень 2. Обчислити й пояснити**

6. Вузол: Allocatable 4 ядра, 8 Гі. Pod: `500m`, `1.5Gi`. Скільки вміститься?
7. Ліміт `300m`, обчислення потребує 90 мс процесора. Скільки щонайменше триватиме?
8. Deployment `READY 2/5`, у `describe deploy` нічого. Де шукати?
9. Контейнер без лімітів і LimitRange у просторі з квотою `limits.memory`.
10. Pod споживає 900 Мі за `requests: 1Gi`, інший 600 Мі за `requests: 128Mi`. Кого виселять першим?

**Рівень 3. Застосувати**

11. Підберіть ресурси: Node.js API, звичайно 180 Мі і 60m, пік 320 Мі і 400m.
12. Квота для команди з трьома сервісами по дві копії з ресурсами із задачі 11.
13. Затримки p99 виросли після додавання `limits.cpu`. Як довести причину?
14. Рахунок за кластер завеликий. П'ять кроків.
15. Поясніть, чому для бази рекомендують Guaranteed.

## Відповіді

**1.** Півтора ядра; 100m; 2 147 483 648 байтів.

**2.** Планувальник; ще ядро (вага процесора) і HPA (відсоток рахують від `requests`).

**3.** `Burstable`: пам'ять не вказано.

**4.** 137.

**5.** OOM — ядро вбиває за ліміт контейнера; виселення — kubelet рятує вузол і видаляє весь Pod.

**6.** За процесором 8, за пам'яттю 5 → п'ять.

**7.** 30 мс на кожні 100 мс: три відрізки, тобто близько 230 мс (100 + 100 + 30).

**8.** У ReplicaSet: `kubectl describe rs` — `FailedCreate`, часто квота.

**9.** Відхилять: `must specify limits.memory`.

**10.** Другого: він перевищив свої `requests`.

**11.** `requests: { cpu: 150m, memory: 320Mi }`, `limits: { memory: 512Mi }`; `--max-old-space-size=384`.

**12.** Шість копій: `requests.cpu` ≈ 900m, `requests.memory` ≈ 1,9 Гі; з запасом на оновлення (maxSurge) — `1500m` і `3Gi`, `limits.memory: 5Gi`.

**13.** `cpu.stat` (`nr_throttled`, `throttled_usec`) або метрика `container_cpu_cfs_throttled_periods_total`; порівняти з p99; тимчасово прибрати ліміт на одній копії.

**14.** Порівняти `requests` з фактичним; зменшити завищені; прибрати забуті середовища й диски; автомасштабування вузлів; дешевші переривані вузли для стійких завдань.

**15.** Її вбиватимуть останньою, пам'ять не доведеться ділити, а швидкість передбачувана.
