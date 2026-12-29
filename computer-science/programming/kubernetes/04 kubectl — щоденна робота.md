# kubectl — щоденна робота

`kubectl` — головний інструмент для роботи з кластером, і всі його команди збудовано за однією формулою. Замість того щоб завчати десятки прикладів, варто засвоїти формулу, способи відібрати й відформатувати вивід і п'ять команд для налагодження.

Пов'язані нотатки: [[04 Керування контейнерами з консолі]], [[03 Імперативний і декларативний підходи в Kubernetes]], [[26 Налагодження в Kubernetes]], [[Kubernetes — зміст]].

---

## 1. Формула

```text
kubectl   ДІЯ      ВИД        НАЗВА   ПРАПОРЦІ
kubectl   get      pods       web-1   -n shop -o wide
kubectl   delete   deploy/web         --wait=false
```

- Вид пишуть повністю, у множині чи скорочено: `deployment`, `deployments`, `deploy`.
- `вид/назва` — одним словом, зручно для кількох одразу: `kubectl get deploy/web svc/web`.

```bash
kubectl api-resources --sort-by=name -o wide | awk 'NR==1 || $1 ~ /^(pods|deployments|services|configmaps|persistentvolumeclaims|namespaces|statefulsets|cronjobs|ingresses|nodes)$/ {print $1, $2, $3, $4}' | column -t | cut -c1-90
```

```text
NAME                    SHORTNAMES  APIVERSION            NAMESPACED
configmaps              cm          v1                    true
cronjobs                cj          batch/v1              true
deployments             deploy      apps/v1               true
ingresses               ing         networking.k8s.io/v1  true
namespaces              ns          v1                    false
nodes                   no          v1                    false
persistentvolumeclaims  pvc         v1                    true
pods                    po          v1                    true
services                svc         v1                    true
statefulsets            sts         apps/v1               true
```

Скорочення, які потрібні щодня: `po`, `deploy`, `rs`, `sts`, `ds`, `svc`, `cm`, `pvc`, `pv`, `ns`, `no`, `ing`, `netpol`, `sa`, `ep`, `cj`.

### Документація в терміналі

```bash
kubectl explain pod.spec.containers.imagePullPolicy
```

```text
KIND:       Pod
VERSION:    v1

FIELD: imagePullPolicy <string>
ENUM:
    Always
    IfNotPresent
    Never

DESCRIPTION:
 Image pull policy. One of Always, Never, IfNotPresent. Defaults to Always if
    :latest tag is specified, or IfNotPresent otherwise. Cannot be updated. More
    info: https://kubernetes.io/docs/concepts/containers/images#updating-images

    Possible enum values:
     - `"Always"` means that kubelet always attempts to pull the latest image.
 Container will fail If the pull fails.
     - `"IfNotPresent"` means that kubelet pulls if the image isn't present on
    disk. Container will fail if the image isn't present and the pull fails.
     - `"Never"` means that kubelet never pulls an image, but only uses a local
    image. Container will fail if the image isn't present
```

`kubectl explain deploy.spec --recursive` покаже дерево всіх полів. Дозволено на іспитах і завжди відповідає версії **вашого** кластера.

## 2. Кілька способів думати про вивід

Об'єкт у кластері — дерево JSON. `get` лише показує його під різним кутом.

### Фотографія, рентген, історія

`get` — фотографія: рядок на об'єкт. `get -o yaml` — рентген: усі поля. `describe` — історія: стан людською мовою й останні події.

### Запит до таблиці

Мітки й поля — `WHERE`, `custom-columns` — `SELECT`, `--sort-by` — `ORDER BY`.

### Дерево, яким ідуть шляхом

`jsonpath` веде від кореня до листка: `.status.podIP`.

### Ключовий приклад: які образи де працюють

`apps.yaml`:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata: { name: web, labels: { app: web, tier: front } }
spec:
  replicas: 2
  selector: { matchLabels: { app: web } }
  template:
    metadata: { labels: { app: web, tier: front } }
    spec: { containers: [{ name: nginx, image: "nginx:1.28-alpine" }] }
---
apiVersion: apps/v1
kind: Deployment
metadata: { name: api, labels: { app: api, tier: back } }
spec:
  replicas: 1
  selector: { matchLabels: { app: api } }
  template:
    metadata: { labels: { app: api, tier: back } }
    spec: { containers: [{ name: nginx, image: "nginx:1.29-alpine" }] }
```

```bash
kubectl apply -f apps.yaml
kubectl rollout status deploy/web >/dev/null; kubectl rollout status deploy/api | tail -1
```

```text
deployment.apps/web created
deployment.apps/api created
deployment "api" successfully rolled out
```

```bash
echo "-- jsonpath"
kubectl get pods -o jsonpath='{range .items[*]}{.spec.nodeName}{"\t"}{.spec.containers[0].image}{"\n"}{end}'
echo "-- custom-columns"
kubectl get pods -o custom-columns='NODE:.spec.nodeName,IMAGE:.spec.containers[*].image'
echo "-- jq"
kubectl get pods -o json | jq -r '.items | group_by(.spec.containers[0].image)[] | "\(length) × \(.[0].spec.containers[0].image)"'
```

```text
-- jsonpath
lab-worker	nginx:1.29-alpine
lab-worker2	nginx:1.28-alpine
lab-worker	nginx:1.28-alpine
-- custom-columns
NODE          IMAGE
lab-worker    nginx:1.29-alpine
lab-worker2   nginx:1.28-alpine
lab-worker    nginx:1.28-alpine
-- jq
2 × nginx:1.28-alpine
1 × nginx:1.29-alpine
```

1. **Фотографія й рентген**: `get pods` образу не показує, `-o yaml` показує забагато.
2. **Запит**: `custom-columns` — рівно два потрібні стовпці з заголовками.
3. **Дерево**: `jsonpath` — для скриптів; коли треба групувати чи рахувати — `jq`.

**Урок:** людині — `-o wide` або `custom-columns`, скрипту — `jsonpath` чи `-o name`, складне — `-o json | jq`.

## 3. Відбір

```bash
kubectl get pods -l tier=front -o name
kubectl get pods -l 'app in (web,api),tier!=front' -o name
kubectl get pods --field-selector=status.phase=Running,spec.nodeName=lab-worker -o name | wc -l
kubectl get pods --sort-by=.metadata.creationTimestamp -o name | tail -1
kubectl get pods -L app,tier
```

```text
pod/web-85ddfc475b-2z5ht
pod/web-85ddfc475b-6b7tc
pod/api-67bcfbdd55-ngkh7
2
pod/web-85ddfc475b-6b7tc
NAME                   READY   STATUS    RESTARTS   AGE   APP   TIER
api-67bcfbdd55-ngkh7   1/1     Running   0          2s    api   back
web-85ddfc475b-2z5ht   1/1     Running   0          2s    web   front
web-85ddfc475b-6b7tc   1/1     Running   0          2s    web   front
```

- `-l` — мітки, будь-які.
- `--field-selector` — лише деякі поля: назва, простір, `status.phase`, `spec.nodeName`.
- `-A` — усі простори імен.
- `-w` — стежити за змінами.

## 4. Контексти й простори імен

Файл `~/.kube/config` містить **кластери** (адреса й сертифікат), **користувачів** (як увійти) і **контексти** (кластер + користувач + простір імен).

```bash
kubectl config get-contexts
kubectl config set-context --current --namespace=kube-system
kubectl get pods -o name | grep dns
kubectl config set-context --current --namespace=default
```

```text
CURRENT   NAME       CLUSTER    AUTHINFO   NAMESPACE
*         kind-lab   kind-lab   kind-lab   default
Context "kind-lab" modified.
pod/coredns-559f6c778d-vch8q
pod/coredns-559f6c778d-wmgj2
Context "kind-lab" modified.
```

```text
kubectl config use-context staging
kubectl --context prod -n shop get pods
KUBECONFIG=~/.kube/config:~/.kube/work kubectl config view --flatten
```

Команда, виконана не в тому кластері, — класична аварія. Захист: контекст у запрошенні оболонки (`kube-ps1`, Starship), `kubectx`/`kubens`, окремий `KUBECONFIG` на вкладку, для продакшну — лише читання.

## 5. Зайти, подивитися, прокинути

```bash
kubectl logs deploy/web --tail=2 | cut -c1-70
kubectl logs -l app=web --prefix --tail=1 | cut -c1-90
kubectl exec deploy/web -- nginx -v
kubectl exec deploy/web -- sh -c 'echo $HOSTNAME | cut -d- -f1; ls /usr/share/nginx/html'
```

```text
Found 2 pods, using pod/web-85ddfc475b-2z5ht
2026/12/29 18:26:57 [notice] 1#1: start worker process 39
2026/12/29 18:26:57 [notice] 1#1: start worker process 40
[pod/web-85ddfc475b-2z5ht/nginx] 2026/12/29 18:26:57 [notice] 1#1: start worker process 40
[pod/web-85ddfc475b-6b7tc/nginx] 2026/12/29 18:26:57 [notice] 1#1: start worker process 40
nginx version: nginx/1.28.3
web
50x.html
index.html
```

| Команда | Для чого |
|---|---|
| `logs -f POD -c CONTAINER` | стежити за одним контейнером |
| `logs --previous POD` | журнал **попереднього** контейнера, що впав |
| `logs --since=10m -l app=web --max-log-requests=10` | кілька Pod разом |
| `exec -it POD -- sh` | оболонка |
| `cp POD:/path ./local` | файл назовні (потрібен `tar` в образі) |
| `port-forward svc/web 8080:80` | порт на ваш ноутбук |
| `debug -it POD --image=busybox` | тимчасовий контейнер поруч |

```bash
kubectl port-forward deploy/web 8080:80 >/dev/null & sleep 2
curl -s localhost:8080 | grep '<title>'
kill %1
```

```text
<title>Welcome to nginx!</title>
```

`port-forward` іде через API-сервер, веде на **один** Pod (навіть якщо вказано Service) і придатний лише для налагодження.

## 6. describe: читати знизу

```bash
kubectl describe pod -l app=api | sed -n '/^Conditions/,/^Volumes/p;/^Events/,$p' | cut -c1-120
```

```text
Conditions:
  Type                        Status
  PodReadyToStartContainers   True
  Initialized                 True
  Ready                       True
  ContainersReady             True
  PodScheduled                True
Volumes:
Events:
  Type    Reason     Age   From               Message
  ----    ------     ----  ----               -------
  Normal  Scheduled  5s    default-scheduler  Successfully assigned default/api-67bcfbdd55-ngkh7 to lab-worker
  Normal  Pulled     4s    kubelet            spec.containers{nginx}: Container image "nginx:1.29-alpine" already presen
  Normal  Created    4s    kubelet            spec.containers{nginx}: Container created
  Normal  Started    4s    kubelet            spec.containers{nginx}: Container started
```

Найкорисніше — розділ **Events** унизу. Події живуть годину, тож по старій аварії там порожньо. Окремо: `kubectl events --for deploy/web`, `kubectl get events --sort-by=.lastTimestamp`.

## 7. Чекати правильно

Замість `sleep`:

```bash
kubectl wait --for=condition=Available deploy/web deploy/api --timeout=60s
kubectl wait --for=jsonpath='{.status.readyReplicas}'=2 deploy/web --timeout=30s
kubectl rollout status deploy/web --timeout=30s
```

```text
deployment.apps/web condition met
deployment.apps/api condition met
deployment.apps/web condition met
deployment "web" successfully rolled out
```

`rollout status` повертає ненульовий код, якщо оновлення не вдалося, — готова перевірка для CI.

## 8. Змінювати точково

```bash
kubectl patch deploy web -p '{"spec":{"replicas":3}}'
kubectl patch deploy web --type=json -p '[{"op":"replace","path":"/spec/template/spec/containers/0/image","value":"nginx:1.29-alpine"}]'
kubectl rollout restart deploy/api
kubectl rollout history deploy/web
```

```text
deployment.apps/web patched
deployment.apps/web patched
deployment.apps/api restarted
deployment.apps/web
REVISION  CHANGE-CAUSE
1         <none>
2         <none>
```

`rollout restart` замінює всі Pod поступово, змінивши анотацію в шаблоні. Потрібен, щоб підхопити новий Secret зі змінних або той самий тег образу.

## 9. Видаляти

- `kubectl delete deploy web` — разом із нащадками.
- `--cascade=orphan` — лишити Pod жити.
- `kubectl delete pod X --grace-period=0 --force` — лише прибирає запис, не чекаючи вузла. Контейнер може ще працювати: для StatefulSet це ризик двох копій бази.
- `kubectl delete ns shop` — **усе** в просторі, зокрема дані.

## 10. Зручність

```text
alias k=kubectl
source <(kubectl completion zsh)
export do='--dry-run=client -o yaml'
k create deploy x --image=nginx $do
```

Плагіни ставлять через `krew`: `kubectl ctx`, `kubectl ns`, `kubectl tree` (власники), `kubectl neat` (YAML без службових полів), `kubectl stern` (журнали багатьох Pod). `k9s` — повноекранний інтерфейс у терміналі.

## Передбачте

**1.** `kubectl get all` не показав ConfigMap. Чи існує він?

*Міркування:* `all` — лише категорія: Pod, Service, Deployment, ReplicaSet, StatefulSet, DaemonSet, Job, CronJob, HPA. ConfigMap, Secret, PVC, Ingress туди не входять. Може існувати.

**2.** `kubectl logs web-abc` порожній, а Pod перезапустився хвилину тому. Де помилка?

*Міркування:* журнал нового контейнера ще порожній. Причина в попередньому: `--previous`.

**3.** `kubectl get pods` каже `No resources found in default namespace`, а застосунок працює. Чому?

*Міркування:* інший простір імен. `-A` або `-n shop`.

## Типові помилки

| Помилка | Чому так буває | Порада |
|---|---|---|
| не той контекст | однакові команди | контекст у запрошенні, окремі файли |
| `kubectl get all` як копія застосунку | назва обіцяє «все» | бракує конфігів, секретів, томів |
| `delete pod` замість `rollout restart` | звичка | одночасне видалення дає простій |
| `sleep 30` у скрипті | «має вистачити» | `wait`, `rollout status` |
| парсити вивід `get` через `awk` у скриптах | швидко | стовпці змінюються; `jsonpath`, `-o name` |

## Шпаргалка

```text
kubectl get po -A -o wide -w
kubectl get po -l app=web -o jsonpath='{.items[*].status.podIP}'
kubectl describe po X
kubectl logs -f X -c app --previous --since=5m
kubectl exec -it X -- sh
kubectl port-forward svc/web 8080:80
kubectl explain deploy.spec.strategy
kubectl rollout status|history|undo|restart deploy/web
kubectl wait --for=condition=Ready po/X
kubectl auth can-i create pods
kubectl top po
```

## Задачі для закріплення

**Рівень 1. Одна команда**

1. Усі Pod в усіх просторах імен із вузлами.
2. Лише назви Deployment.
3. Поля розділу `strategy` у Deployment з поясненням.
4. Останні 50 рядків журналу контейнера `app` у Pod `x`.
5. Змінити простір імен за замовчуванням.

**Рівень 2. Відібрати**

6. IP-адреси Pod із міткою `app=web`, через пробіл.
7. Pod, які не в стані `Running`, в усьому кластері.
8. Кількість перезапусків кожного Pod, за спаданням.
9. Усі образи, що працюють у кластері, без повторів.
10. Pod на вузлі `lab-worker2`.

**Рівень 3. Ситуації**

11. Напишіть перевірку для CI: після `apply` дочекатися оновлення, а якщо не вдалося — показати причину й відкотити.
12. Потрібно зайти в базу всередині кластера зі свого ноутбука. Як?
13. Видалити всі Pod у стані `Failed`.
14. Дізнатися, хто власник Pod, і дійти до Deployment.
15. Порівняти Deployment `web` у двох кластерах.

## Відповіді

**1.** `kubectl get pods -A -o wide`.

**2.** `kubectl get deploy -o name`.

**3.** `kubectl explain deploy.spec.strategy --recursive`.

**4.** `kubectl logs x -c app --tail=50`.

**5.** `kubectl config set-context --current --namespace=shop`.

**6.**

```bash
kubectl get pods -l app=web -o jsonpath='{.items[*].status.podIP}{"\n"}'
```

```text
10.244.2.18 10.244.1.20
```

**7.** `kubectl get pods -A --field-selector=status.phase!=Running,status.phase!=Succeeded`. Увага: Pod у `CrashLoopBackOff` має фазу `Running`.

**8.** `kubectl get pods --sort-by='.status.containerStatuses[0].restartCount'` — за зростанням; для спадання додати `--no-headers | tail -r` (macOS) чи `tac`.

**9.**

```bash
kubectl get pods -A -o jsonpath='{range .items[*].spec.containers[*]}{.image}{"\n"}{end}' | grep nginx | sort -u
```

```text
nginx:1.28-alpine
nginx:1.29-alpine
nginx:no-such-tag
```

**10.** `kubectl get pods -A --field-selector spec.nodeName=lab-worker2`.

**11.**

```bash
kubectl apply -f k8s/
if ! kubectl rollout status deploy/web --timeout=120s; then
  kubectl get events --sort-by=.lastTimestamp | tail -20
  kubectl logs deploy/web --tail=50 --all-containers || true
  kubectl rollout undo deploy/web
  exit 1
fi
```

**12.** `kubectl port-forward svc/postgres 5432:5432`, далі `psql -h localhost`.

**13.** `kubectl delete pods --field-selector=status.phase=Failed`.

**14.**

```bash
P=$(kubectl get pods -l app=api -o name | head -1)
RS=$(kubectl get $P -o jsonpath='{.metadata.ownerReferences[0].name}')
kubectl get rs $RS -o jsonpath='{.metadata.ownerReferences[0].kind}/{.metadata.ownerReferences[0].name}{"\n"}'
```

```text
Deployment/api
```

**15.** `diff <(kubectl --context a get deploy web -o yaml | kubectl neat) <(kubectl --context b get deploy web -o yaml | kubectl neat)`; без плагіна — порівняти `.spec` через `jq -S .spec`.
