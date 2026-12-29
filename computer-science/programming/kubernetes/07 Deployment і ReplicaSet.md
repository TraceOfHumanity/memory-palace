# Deployment і ReplicaSet

Deployment — об'єкт, яким розгортають майже все без власного стану: він тримає потрібну кількість однакових Pod, поступово замінює старі новими й уміє повернутися назад. Уся магія — у двох числах, `maxSurge` і `maxUnavailable`, та в тому, що стару версію не видаляють, а зменшують до нуля.

Пов'язані нотатки: [[06 Pod зсередини]], [[08 Проби і охайне завершення]], [[27 Стратегії розгортання]], [[Kubernetes — зміст]].

---

## 1. Три рівні

```text
Deployment web
  ├── ReplicaSet web-6d4f (nginx:1.28)  0 копій   ← стара, для відкату
  └── ReplicaSet web-85dd (nginx:1.29)  3 копії
        ├── Pod web-85dd-abcde
        ├── Pod web-85dd-fghij
        └── Pod web-85dd-klmno
```

- **ReplicaSet** відповідає за **кількість** однакових Pod.
- **Deployment** відповідає за **перехід** між версіями: на кожен новий шаблон створює ReplicaSet.
- Напряму ReplicaSet не створюють.

Суфікс `85dd` — хеш шаблону Pod (`pod-template-hash`). Той самий шаблон дає той самий хеш.

## 2. Кілька способів зрозуміти

### Зміна варти

Нові вартові заступають, і лише тоді старі йдуть. Пост не порожніє.

### Версії документа

Кожен ReplicaSet — збережена версія. Відкат — відкрити попередню, а не писати заново.

### Два бюджети

`maxSurge` — скільки **зайвих** можна тимчасово оплатити. `maxUnavailable` — скількох можна тимчасово **позбутися**.

### Ключовий приклад: оновлення з 1.28 на 1.29

`web.yaml`:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
spec:
  replicas: 4
  revisionHistoryLimit: 5
  minReadySeconds: 2
  progressDeadlineSeconds: 20
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxSurge: 1
      maxUnavailable: 0
  selector:
    matchLabels: { app: web }
  template:
    metadata:
      labels: { app: web }
    spec:
      containers:
        - name: nginx
          image: nginx:1.28-alpine
          readinessProbe:
            httpGet: { path: /, port: 80 }
            periodSeconds: 1
```

```bash
kubectl apply -f web.yaml; kubectl rollout status deploy/web | tail -1
sed -i 's/1.28/1.29/' web.yaml; kubectl apply -f web.yaml
for i in 1 2 3 4 5 6; do kubectl get rs -l app=web --no-headers | awk '{printf "%s бажано=%s готово=%s   ", $1, $2, $4} END {print ""}'; sleep 2.5; done
kubectl rollout status deploy/web | tail -1
```

```text
deployment.apps/web created
deployment "web" successfully rolled out
deployment.apps/web configured
web-546549d674 бажано=4 готово=4   web-57c7dd5cc7 бажано=1 готово=0
web-546549d674 бажано=4 готово=4   web-57c7dd5cc7 бажано=1 готово=1
web-546549d674 бажано=3 готово=3   web-57c7dd5cc7 бажано=2 готово=2
web-546549d674 бажано=2 готово=2   web-57c7dd5cc7 бажано=3 готово=3
web-546549d674 бажано=1 готово=1   web-57c7dd5cc7 бажано=4 готово=4
web-546549d674 бажано=0 готово=0   web-57c7dd5cc7 бажано=4 готово=4
deployment "web" successfully rolled out
```

1. **Варта**: готових ніколи не менше 4, бо `maxUnavailable: 0`.
2. **Версії**: старий ReplicaSet лишився з нулем копій.
3. **Бюджети**: водночас існує щонайбільше 5 Pod (`4 + maxSurge 1`).

**Урок:** `maxUnavailable: 0` і `maxSurge: 1` — безпечно й повільно. Типові 25 % / 25 % швидші, але тимчасово лишають менше копій.

## 3. maxSurge і maxUnavailable

| replicas | maxSurge | maxUnavailable | Найменше готових | Найбільше всього |
|---|---|---|---|---|
| 4 | 1 | 0 | 4 | 5 |
| 4 | 0 | 1 | 3 | 4 |
| 10 | 25 % | 25 % | 8 | 13 |
| 1 | 25 % | 25 % | 1 | 2 |
| 4 | 100 % | 0 | 4 | 8 |

Відсотки `maxSurge` округлюють **угору**, `maxUnavailable` — **униз**. Тому для однієї копії типові значення дають 1 і 0: спершу новий, потім геть старий. Обидва нулі заборонено: рухатися буде нікуди.

`maxSurge: 0` потрібен, коли бракує місця або зайва копія неможлива.

### minReadySeconds

Скільки секунд Pod має пробути готовим, щоб рахуватися **доступним**. Типово 0: застосунок, що падає через 5 секунд після старту, встигне замінити всі копії. Поставте 10–30.

### Стратегія Recreate

Спершу зупинити всі старі, потім запустити нові. Простій є, зате дві версії ніколи не працюють разом. Для застосунків, які не вміють ділити том чи базу.

## 4. Невдале оновлення

```bash
kubectl set image deploy/web nginx=nginx:no-such-tag
kubectl rollout status deploy/web --timeout=40s; echo "exit $?"
kubectl get rs -l app=web
kubectl get deploy web -o json | jq -r '.status.conditions[] | "\(.type)=\(.status) \(.reason)"'
```

```text
deployment.apps/web image updated
Waiting for deployment "web" rollout to finish: 1 out of 4 new replicas have been updated...
error: deployment "web" exceeded its progress deadline
exit 1
NAME             DESIRED   CURRENT   READY   AGE
web-546549d674   0         0         0       41s
web-57c7dd5cc7   4         4         4       37s
web-85c785c75f   1         1         0       21s
Available=True MinimumReplicasAvailable
Progressing=False ProgressDeadlineExceeded
```

Чотири старі копії працюють, одна нова застрягла. Через `progressDeadlineSeconds` стан став `ProgressDeadlineExceeded`. Kubernetes **не відкочує сам** — лише повідомляє. Відкочує людина, CI чи Argo Rollouts.

## 5. Відкат

```bash
kubectl rollout undo deploy/web; kubectl rollout status deploy/web | tail -1
kubectl get deploy web -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'
kubectl annotate deploy web kubernetes.io/change-cause='back to 1.29 after a bad tag'
kubectl rollout history deploy/web
kubectl rollout history deploy/web --revision=1 | grep Image
```

```text
Warning: resource deployments/web was previously managed with 'kubectl apply'. Rolling back will not update the kubectl.kubernetes.io/last-applied-configuration annotation, which may cause unexpected behavior on future 'kubectl apply' operations. Consider using 'kubectl apply' with your previous configuration file instead.
deployment.apps/web rolled back
deployment "web" successfully rolled out
nginx:1.29-alpine
deployment.apps/web annotated
deployment.apps/web
REVISION  CHANGE-CAUSE
1         <none>
3         <none>
4         back to 1.29 after a bad tag

    Image:	nginx:1.28-alpine
```

- `undo` бере шаблон попереднього ReplicaSet і робить його новою ревізією: номер зростає, а стара ревізія «переїжджає».
- `--to-revision=N` — до вибраної.
- `revisionHistoryLimit` (типово 10) — скільки старих ReplicaSet тримати. З нулем відкотитися не вдасться.
- Відкочується лише **шаблон Pod**. Кількість копій, ConfigMap, база — ні.
- Після `undo` файл у Git описує погану версію. Виправте файл, інакше наступний `apply` її поверне.

## 6. Що запускає оновлення

Лише зміна `spec.template`. Перевіримо:

```bash
rev() { kubectl get deploy web -o jsonpath='{.metadata.annotations.deployment\.kubernetes\.io/revision}{"\n"}'; }
rev
kubectl scale deploy web --replicas=3 >/dev/null; kubectl label deploy web tier=front >/dev/null; rev
kubectl set env deploy/web MODE=fast >/dev/null; sleep 1; rev
kubectl rollout restart deploy/web >/dev/null; sleep 1; rev
```

```text
4
4
5
6
```

Масштаб і мітки самого Deployment оновлення не запускають, змінна оточення — так. Зміна **ConfigMap** теж нічого не запускає: шаблон той самий. Прийоми — в [[09 ConfigMap і Secret]].

Кілька змін одним оновленням:

```bash
kubectl rollout pause deploy/web
kubectl set env deploy/web A=1 B=2 >/dev/null
kubectl set resources deploy/web --requests=cpu=10m >/dev/null
rev
kubectl rollout resume deploy/web; sleep 1; rev
```

```text
deployment.apps/web paused
6
deployment.apps/web resumed
7
```

З `apply` це не потрібно: усі зміни й так в одному файлі.

## 7. Масштабування

```bash
kubectl scale deploy web --replicas=2; kubectl rollout status deploy/web | tail -1
kubectl scale deploy web --current-replicas=5 --replicas=6 2>&1 | tail -1
kubectl scale deploy web --replicas=0; sleep 3; kubectl get deploy web
```

```text
deployment.apps/web scaled
deployment "web" successfully rolled out
error: Expected replicas to be 5, was 2
deployment.apps/web scaled
NAME   READY   UP-TO-DATE   AVAILABLE   AGE
web    0/0     0            0           51s
```

Нуль копій — нормальний стан «вимкнено»: опис лишається. Під час зменшення першими видаляють неготові, потім ті, що стартували пізніше; впливає анотація `controller.kubernetes.io/pod-deletion-cost`.

## 8. Коли не Deployment

| Потреба | Об'єкт |
|---|---|
| сталі назви й власний диск кожної копії | StatefulSet |
| по копії на кожному вузлі | DaemonSet |
| виконати й завершити | Job, CronJob |
| одна копія, що не терпить двійника | Deployment з `Recreate` або StatefulSet |

## Передбачте

**1.** `replicas: 3`, `maxSurge: 1`, `maxUnavailable: 1`. Скільки Pod найменше готових і найбільше всього?

*Міркування:* 3 − 1 = 2; 3 + 1 = 4.

**2.** Під час оновлення з v1 на v2 застосували v3. Що буде з копіями v2?

*Міркування:* Deployment не чекає завершення: одразу починає створювати v3 і зменшувати **обидва** старі ReplicaSet. Називають *rollover*.

**3.** Застосували файл, у якому змінено лише порядок полів. Чи перезапустяться Pod?

*Міркування:* шаблон після розбору однаковий, хеш той самий. Ні.

## Типові помилки

| Помилка | Чому так думають | Як насправді |
|---|---|---|
| немає readinessProbe | «контейнер же стартував» | оновлення замінить усе на ще не готове чи зламане |
| `latest` у шаблоні | «оновиться саме» | шаблон не змінився — нічого не станеться |
| «зміню ConfigMap — Pod перезапустяться» | це ж налаштування застосунку | ні; хеш в анотації або `rollout restart` |
| чекати автоматичного відкату | оркестратор розумний | лише стан `Progressing=False` |
| `kubectl delete` + `apply` замість оновлення | «чисто» | простій і втрачена історія |

## Коротко

- Deployment → ReplicaSet на версію → Pod.
- `maxSurge` вгору, `maxUnavailable` вниз; для безпеки 1 і 0.
- Без readiness поступове оновлення сліпе.
- Невдале оновлення зупиняється, але не відкочується саме.
- Оновлення запускає лише зміна шаблону Pod.

## Задачі для закріплення

**Рівень 1. Обчислити й назвати**

1. `replicas: 8`, типова стратегія. Найменше готових, найбільше всього?
2. Хто створює Pod: Deployment чи ReplicaSet?
3. Що означає хеш у назві Pod?
4. Скільки старих ReplicaSet зберігають типово?
5. Який код поверне `rollout status`, коли оновлення застрягло?

**Рівень 2. Передбачити**

6. `revisionHistoryLimit: 0`, оновлення невдале, `rollout undo`.
7. Змінили `metadata.labels` у Deployment.
8. `minReadySeconds: 30`, 10 копій, `maxSurge: 1`, `maxUnavailable: 0`. Скільки щонайменше триватиме оновлення?
9. `maxUnavailable: 100%`.
10. Вручну видалили активний ReplicaSet.

**Рівень 3. Застосувати**

11. Стратегія для сервісу з двома копіями, який не можна послаблювати навіть на мить.
12. Стратегія для застосунку, що тримає ексклюзивний диск.
13. Скрипт CI, що відкочує після невдачі.
14. Оновлення пройшло «успішно», а сайт не працює. Чого бракувало? Три пункти.
15. Поясніть, чому відкат Deployment може не допомогти, якщо версія містила міграцію бази.

## Відповіді

**1.** 25 % від 8 = 2: щонайменше 6, щонайбільше 10.

**2.** ReplicaSet; Deployment створює ReplicaSet.

**3.** Хеш шаблону Pod, однаковий для копій однієї версії.

**4.** 10.

**5.** Ненульовий (1).

**6.** Старих ReplicaSet немає, відкотитися нікуди: помилка.

**7.** Нічого, Pod не перезапускаються.

**8.** Щонайменше 10 × 30 = 300 секунд: по одній копії, кожна чекає 30 с.

**9.** Старі можуть зникнути всі разом: простій.

**10.** Deployment створить його знову, а Pod стартують заново: короткий простій.

**11.** `maxSurge: 1`, `maxUnavailable: 0`, readinessProbe, `minReadySeconds`, PodDisruptionBudget.

**12.** `type: Recreate`: стара копія звільнить диск до старту нової.

**13.** `kubectl apply -f k8s/ && kubectl rollout status deploy/web --timeout=180s || { kubectl rollout undo deploy/web; exit 1; }`.

**14.** Readiness, що перевіряє справжню роботу; `minReadySeconds`; перевірка після розгортання (smoke test) чи метрики помилок.

**15.** Відкочується лише образ. Схема бази вже нова, і старий код може її не розуміти. Потрібні сумісні міграції в кілька кроків.
