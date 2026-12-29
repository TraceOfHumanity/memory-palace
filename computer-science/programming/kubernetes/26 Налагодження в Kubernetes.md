# Налагодження в Kubernetes

Застосунок не працює, а в кластері двадцять місць, де це могло статися. Досвідчений інженер не вгадує, а йде тим самим коротким шляхом: статус → події → журнал → з'єднання по ланках. Нотатка дає цей шлях, пояснює кожен статус і показує інструменти для образів без оболонки.

Пов'язані нотатки: [[04 kubectl — щоденна робота]], [[06 Pod зсередини]], [[10 Service і DNS у кластері]], [[25 Спостережуваність]], [[31 Практикум з Kubernetes]], [[Kubernetes — зміст]].

---

## 1. Перші шістдесят секунд

```text
kubectl get pods -o wide                      статус, перезапуски, вузол
kubectl describe pod X | tail -20             події
kubectl logs X --previous                     чому помер
kubectl get events --sort-by=.lastTimestamp   що сталося довкола
kubectl rollout history deploy/X              чи було розгортання
kubectl get nodes; kubectl top nodes          чи здорові вузли
```

Два запитання, що економлять години: **«що змінилося?»** і **«усі чи один?»** Один Pod — вузол або випадковість. Усі після розгортання — нова версія. Усі без розгортання — залежність, секрет, сертифікат, мережа.

## 2. Дерево за статусом

| Статус | Що означає | Куди дивитися |
|---|---|---|
| `Pending` | немає вузла або диска | події: `0/N nodes…`; PVC |
| `ContainerCreating` довго | том, Secret, мережа | події: `FailedMount`, `FailedCreatePodSandBox` |
| `ErrImagePull`, `ImagePullBackOff` | образ | назва, тег, `imagePullSecrets`, архітектура |
| `CreateContainerConfigError` | немає ConfigMap, Secret чи ключа | події називають який |
| `RunContainerError` | не вдалося виконати команду | шлях до програми, права |
| `CrashLoopBackOff` | стартує й падає | `logs --previous`, код виходу |
| `OOMKilled` | перевищено ліміт пам'яті | ліміт, витік |
| `Running`, `0/1` | readiness не проходить | події `Unhealthy`, ендпойнт |
| `Init:0/2` | чекає init-контейнера | `logs X -c <init>` |
| `Completed` у Deployment | процес сам завершився | не той `command` |
| `Evicted` | вузлу бракувало диска чи пам'яті | `describe node` |
| `Terminating` вічно | finalizer або мертвий вузол | `metadata.finalizers`, `get nodes` |
| `Unknown` | вузол мовчить | `describe node` |

## 3. Кілька способів думати

### Ланцюг

Запит іде: DNS → балансувальник → контролер входу → Service → EndpointSlice → Pod → застосунок → база. Ділимо навпіл і перевіряємо середину.

### Хто мав це зробити

Немає Pod — ReplicaSet. Немає вузла — планувальник. Не стартує контейнер — kubelet. Немає адреси — контролер EndpointSlice. Повідомлення шукають у **відповідального**.

### Порівняння

Знайти такий самий, що **працює**: інший Pod, інше середовище, попередня ревізія. І порівняти.

### Ключовий приклад: «сайт не відповідає»

`broken.yaml`:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata: { name: shop }
spec:
  replicas: 2
  selector: { matchLabels: { app: shop } }
  template:
    metadata: { labels: { app: shop } }
    spec:
      containers:
        - name: nginx
          image: nginx:1.29-alpine
          ports: [{ containerPort: 80 }]
          readinessProbe: { httpGet: { path: /health, port: 80 }, periodSeconds: 1 }
---
apiVersion: v1
kind: Service
metadata: { name: shop }
spec: { selector: { app: shop }, ports: [{ port: 80, targetPort: 8080 }] }
```

```bash
kubectl apply -f broken.yaml >/dev/null; kubectl run probe --image=busybox:1.37 --restart=Never -- sleep 3600 >/dev/null; kubectl wait --for=condition=Ready pod/probe >/dev/null; sleep 4
ask() { kubectl exec probe -- wget -qO- -T 2 $1 2>&1 | grep -oE 'Welcome to nginx!|refused|timed out|bad address|404' | head -1; }
echo "1. service: $(ask http://shop)"
echo "2. адреси:  $(kubectl get endpointslices -l kubernetes.io/service-name=shop -o json | jq -c '[.items[].endpoints[]? | {ip: .addresses[0], ready: .conditions.ready}]')"
echo "3. pod:     $(ask http://$(kubectl get pod -l app=shop -o jsonpath='{.items[0].status.podIP}'))"
echo "4. подія:   $(kubectl get events --field-selector reason=Unhealthy -o json | jq -r '[.items[].message | select(contains("404"))][0]')"
kubectl patch deploy shop --type=json -p '[{"op":"replace","path":"/spec/template/spec/containers/0/readinessProbe/httpGet/path","value":"/"}]' >/dev/null; kubectl rollout status deploy/shop >/dev/null
echo "5. service: $(ask http://shop)"
kubectl patch svc shop -p '{"spec":{"ports":[{"port":80,"targetPort":80}]}}' >/dev/null; sleep 1
echo "6. service: $(ask http://shop)"
```

```text
1. service: refused
2. адреси:  [{"ip":"10.244.2.151","ready":false},{"ip":"10.244.1.170","ready":false}]
3. pod:     Welcome to nginx!
4. подія:   Readiness probe failed: HTTP probe failed with statuscode: 404
5. service: refused
6. service: Welcome to nginx!
```

1. **Ланцюг**: Pod напряму відповідає, через Service — ні. Проблема між ними.
2. **Хто мав**: адреси не готові, бо readiness отримує 404.
3. **Порівняння**: `containerPort` 80, а `targetPort` 8080.

**Урок:** несправностей було **дві**. Після кожного виправлення перевіряйте весь шлях знову, а не вважайте справу закритою.

## 4. Немає оболонки: kubectl debug

```bash
kubectl create deployment tiny --image=registry.k8s.io/pause:3.10 >/dev/null; kubectl rollout status deploy/tiny >/dev/null; P=$(kubectl get pod -l app=tiny -o name)
kubectl exec $P -- sh 2>&1 | tail -1 | cut -c1-120
kubectl debug $P --image=busybox:1.37 --target=pause --profile=general -c dbg -- sh -c 'ps; ls /proc/1/root; netstat -tln | head -3' 2>/dev/null
for i in $(seq 20); do kubectl logs $P -c dbg 2>/dev/null | grep -q Proto && break; sleep 1; done; kubectl logs $P -c dbg
```

```text
error: Internal error occurred: Internal error occurred: error executing command in container: failed to exec in contain
Targeting container "pause". If you don't see processes from this container it may be because the container runtime doesn't support this feature.
PID   USER     TIME  COMMAND
    1 65535     0:00 /pause
   17 root      0:00 sh -c ps; ls /proc/1/root; netstat -tln | head -3
   27 root      0:00 ps
dev
etc
pause
proc
product_uuid
sys
var
Active Internet connections (only servers)
Proto Recv-Q Send-Q Local Address           Foreign Address         State
```

| Прийом | Команда |
|---|---|
| тимчасовий контейнер поруч | `kubectl debug -it POD --image=nicolaka/netshoot --target=app` |
| копія Pod з іншою командою | `kubectl debug POD -it --copy-to=x --container=app -- sh` |
| копія з іншим образом | `… --copy-to=x --set-image=app=app:debug` |
| оболонка на вузлі | `kubectl debug node/N -it --image=busybox` (диск у `/host`) |
| відгадати, як бачить застосунок | `/proc/1/root`, `/proc/1/environ` |

Тимчасовий контейнер не можна прибрати до видалення Pod; він нічого не перезапускає.

## 5. CrashLoopBackOff

Пауза між спробами: 10 с, 20, 40, … до 5 хвилин.

1. `kubectl logs X --previous` — останні рядки перед смертю.
2. Код виходу: `kubectl get pod X -o jsonpath='{.status.containerStatuses[0].lastState.terminated}'`.

| Код | Причина |
|---|---|
| 0 | завершився «успішно»: немає процесу, що тримає контейнер |
| 1 | помилка застосунку: журнал |
| 126, 127 | не можна виконати, немає такої програми |
| 137 | OOM або liveness не дочекалась завершення |
| 139 | segfault, інша архітектура чи libc |
| 143 | SIGTERM: часто вбила liveness |

3. Журнал порожній — помер до першого рядка: `command`, ConfigMap, `exec format error`.
4. Уповільнити падіння: копія Pod із `sleep` і запуск руками.

## 6. Мережа

```bash
kubectl exec probe -- nslookup shop.default.svc.cluster.local | tail -3
kubectl exec probe -- cat /etc/resolv.conf | tail -2
```

```text
Name:	shop.default.svc.cluster.local
Address: 10.96.227.70

nameserver 10.96.0.10
options ndots:5
```

| Ознака | Причина |
|---|---|
| `bad address`, `NXDOMAIN` | назва, простір, CoreDNS, закритий egress |
| `connection refused` | ніхто не слухає: порт, `127.0.0.1` замість `0.0.0.0` |
| тайм-аут | NetworkPolicy, немає ендпойнтів, фаєрвол |
| то працює, то ні | одна з копій зламана; мітки збігаються з чужим Pod |
| лише між вузлами | CNI, MTU, групи безпеки |
| великі відповіді зависають | MTU |

## 7. Вузли

```bash
kubectl get node lab-worker -o json | jq -r '.status.conditions[] | "\(.type)=\(.status) \(.reason)"'
kubectl get --raw /readyz?verbose | tail -3
```

```text
MemoryPressure=False KubeletHasSufficientMemory
DiskPressure=False KubeletHasNoDiskPressure
PIDPressure=False KubeletHasSufficientPID
Ready=True KubeletReady
[+]poststarthook/apiservice-openapiv3-controller ok
[+]shutdown ok
readyz check passed
```

`NotReady`: kubelet зупинився, закінчився диск, сертифікат, мережа до API-сервера. На вузлі: `systemctl status kubelet`, `journalctl -u kubelet`, `crictl ps`, `df -h`.

## 8. Під час аварії

1. **Спершу полегшити**: відкат, більше копій, вимкнути функцію. Причина — потім.
2. Зберегти докази: журнали, `describe`, `get -o yaml`, до того як Pod зникне. Зняти з Pod мітку Service — він вийде з-під трафіку й лишиться для дослідження:

```bash
P=$(kubectl get pod -l app=shop -o jsonpath='{.items[0].metadata.name}'); kubectl label pod $P app- >/dev/null; kubectl get pods -l app=shop --no-headers | wc -l; kubectl get pod $P --no-headers | awk '{print $2, $3}'
```

```text
2
1/1 Running
```

ReplicaSet одразу створив заміну, а «пацієнт» живий.

3. Одна зміна за раз, із записом часу.
4. Після — розбір без пошуку винних: що бачили, що робили, що змінити.

## Передбачте

**1.** Видалили Pod у `CrashLoopBackOff`. Чи допоможе?

*Міркування:* створиться такий самий із тим самим образом і конфігом. Ні, лише скинеться пауза. Допоможе, якщо винен вузол.

**2.** `kubectl logs` порожній, статус `ContainerCreating`.

*Міркування:* процесу ще немає. Дивитися події.

**3.** Pod `Running 1/1`, `RESTARTS 14`.

*Міркування:* падає й піднімається. `Last State` і `logs --previous`: OOM або liveness.

## Типові помилки

| Помилка | Чому так роблять | Як правильно |
|---|---|---|
| одразу перезапустити все | інколи допомагає | зникли докази, причина лишилась |
| `logs` без `--previous` | звичка | бачимо новий процес, а не померлий |
| правки в кількох місцях одразу | поспіх | невідомо, що допомогло |
| `ping` сервісу | класика | ClusterIP може не відповідати на ICMP; `wget`, `nc` |
| `kubectl edit` і забути | «потім у Git» | повернеться на наступному розгортанні |

## Коротко

- `get` → `describe` → `logs --previous`.
- Що змінилося? Усі чи один?
- Ділити ланцюг навпіл: Pod напряму, потім Service, потім вхід.
- `kubectl debug` — для образів без оболонки.
- Спершу полегшити, потім шукати.

## Задачі для закріплення

**Рівень 1. Перша команда**

1. `ImagePullBackOff`.
2. `CrashLoopBackOff`.
3. Service не відповідає.
4. Pod у `Pending`.
5. Deployment `0/3`, жодного Pod.

**Рівень 2. Діагноз**

6. `exec /app/server: exec format error`.
7. `Back-off restarting failed container`, код 0.
8. `Liveness probe failed: context deadline exceeded`, код 137.
9. `MountVolume.SetUp failed … secret "db" not found`.
10. Кожен третій запит — помилка.

**Рівень 3. Розслідувати**

11. Після оновлення кластера застосунок не бачить базу поза кластером.
12. О 03:00 перезапустилися всі Pod одного вузла.
13. Локально працює, у кластері `EACCES: permission denied, mkdir '/app/cache'`.
14. DNS інколи відповідає за 5 секунд.
15. Складіть інструкцію на одну сторінку для чергового.

## Відповіді

**1.** `kubectl describe pod`: точний текст помилки реєстру.

**2.** `kubectl logs --previous`.

**3.** `kubectl get endpointslices -l kubernetes.io/service-name=X`.

**4.** `kubectl describe pod`: повідомлення планувальника.

**5.** `kubectl describe rs`: квота, політика допуску, ServiceAccount.

**6.** Образ для іншої архітектури.

**7.** Головний процес завершився сам: команда виконала роботу або пішла у фон.

**8.** Проба не вклалася в час: навантаження, пригальмування процесора, малий `timeoutSeconds`; контейнер вбили.

**9.** Немає Secret `db` у цьому просторі.

**10.** Одна з трьох копій несправна або Service захоплює чужий Pod. Опитати кожен Pod окремо.

**11.** Змінилися адреси виходу чи CNI: фаєрвол бази не знає нових адрес вузлів; NetworkPolicy; DNS. Перевірити `nc -vz` з Pod і з вузла.

**12.** Події та журнал вузла: перезавантаження після оновлення ОС, OOM вузла, перезапуск containerd, заміна переривного вузла.

**13.** Не root або `readOnlyRootFilesystem`: каталог створити в образі з власником чи `emptyDir`.

**14.** Втрата UDP-пакета й тайм-аут повтору (гонка conntrack), перевантажений CoreDNS, `ndots:5` множить запити. NodeLocal DNSCache, повна назва з крапкою, більше копій CoreDNS.

**15.** Де панелі й журнали; перші шістдесят секунд; дерево статусів; команди відкату; кого кликати; як фіксувати час і дії.
