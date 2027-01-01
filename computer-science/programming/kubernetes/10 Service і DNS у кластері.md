# Service і DNS у кластері

Адреси Pod змінюються з кожним оновленням, тож покладатися на них не можна. Service дає сталу назву й адресу для групи Pod, а DNS кластера робить цю назву доступною всім. Тут — як це працює всередині, які бувають типи Service і чому «Service не працює» майже завжди означає одну з п'яти речей.

Пов'язані нотатки: [[11 Мережі Docker]], [[12 DNS — від імені до адреси]], [[17 CDN, проксі й балансування]], [[05 Маніфести, мітки і простори імен]], [[11 Ingress і Gateway API]], [[12 Мережева модель і NetworkPolicy]], [[Kubernetes — зміст]].

---

## 1. Перший Service

`who.yaml`:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata: { name: who }
spec:
  replicas: 3
  selector: { matchLabels: { app: who } }
  template:
    metadata: { labels: { app: who } }
    spec:
      containers:
        - name: who
          image: traefik/whoami:v1.11
          args: ["--port=8080"]
          ports: [{ name: http, containerPort: 8080 }]
          readinessProbe: { httpGet: { path: /health, port: http }, periodSeconds: 2 }
---
apiVersion: v1
kind: Service
metadata: { name: who }
spec:
  selector: { app: who }
  ports:
    - name: http
      port: 80
      targetPort: http
```

```bash
kubectl apply -f who.yaml; kubectl rollout status deploy/who | tail -1
kubectl get svc who; kubectl get endpointslices -l kubernetes.io/service-name=who
kubectl run client --image=busybox:1.37 --restart=Never -- sleep 3600 >/dev/null; kubectl wait --for=condition=Ready pod/client >/dev/null
for i in $(seq 12); do kubectl exec client -- wget -qO- http://who | grep Hostname; done | sort | uniq -c
```

```text
deployment.apps/who created
service/who created
deployment "who" successfully rolled out
NAME   TYPE        CLUSTER-IP     EXTERNAL-IP   PORT(S)   AGE
who    ClusterIP   10.96.92.126   <none>        80/TCP    2s
NAME        ADDRESSTYPE   PORTS   ENDPOINTS                             AGE
who-sjp4l   IPv4          8080    10.244.2.51,10.244.1.60,10.244.2.50   2s
      4 Hostname: who-85d98d877d-mmttc
      3 Hostname: who-85d98d877d-qkxf8
      5 Hostname: who-85d98d877d-x4fkw
```

| Поле | Значення |
|---|---|
| `port` | порт **Service**, на який звертаються |
| `targetPort` | порт **контейнера**, число чи назва |
| `nodePort` | порт на кожному вузлі (для `NodePort`) |

`containerPort` у Pod — лише довідка: прибрати його можна, порт від цього не закриється. Назва порту корисна: зміните число в одному місці.

## 2. Кілька способів зрозуміти

### Телефон довіри

Номер один, а відповідає той, хто на зміні. Клієнт не знає ні імен, ні розкладу.

### Правило в ядрі

Адреси Service не існує на жодній мережевій карті. На кожному вузлі є правило: «пакет на 10.96.5.7:80 → підмінити адресу на один з Pod».

### Запит до міток

Service = селектор. Список адрес (EndpointSlice) контролер оновлює сам: лише **готові** Pod.

### Ключовий приклад: запит не проходить

`http://who` не відповідає. Три погляди — три перевірки:

1. **Запит до міток**: чи є адреси? `kubectl get endpointslices -l kubernetes.io/service-name=who`. Порожньо — селектор або готовність.
2. **Правило**: адреси є. Чи збігається `targetPort` із тим, що слухає застосунок? Зверніться до Pod напряму.
3. **Телефон**: чи правильний номер? Назва, простір імен, `port`.

```bash
kubectl patch svc who -p '{"spec":{"selector":{"app":"whoo"}}}' >/dev/null; sleep 2
kubectl get endpointslices -l kubernetes.io/service-name=who --no-headers
kubectl exec client -- wget -qO- -T 3 http://who
kubectl patch svc who -p '{"spec":{"selector":{"app":"who"},"ports":[{"name":"http","port":80,"targetPort":9999}]}}' >/dev/null; sleep 2
kubectl get endpointslices -l kubernetes.io/service-name=who --no-headers | awk '{print $3}'
kubectl exec client -- wget -qO- -T 3 http://who
```

```text
who-sjp4l   IPv4   <unset>   <unset>   5s
wget: can't connect to remote host (10.96.92.126): Connection refused
command terminated with exit code 1
9999
wget: can't connect to remote host (10.96.92.126): Connection refused
command terminated with exit code 1
```

**Урок:** почніть з EndpointSlice. Порожній — проблема в мітках або пробах. Заповнений — у порту, мережевій політиці чи самому застосунку.

## 3. Типи

| Тип | Хто дістанеться | Коли |
|---|---|---|
| `ClusterIP` (типовий) | лише кластер | зв'язок між сервісами |
| `NodePort` | `<IP вузла>:30000–32767` | навчання, власний балансувальник попереду |
| `LoadBalancer` | зовнішня адреса від хмари | TCP-сервіси, вхід для Ingress |
| `ExternalName` | CNAME на зовнішню назву | база поза кластером |
| headless (`clusterIP: None`) | DNS віддає адреси самих Pod | StatefulSet, власне балансування |

Вони вкладені: `LoadBalancer` містить `NodePort`, той — `ClusterIP`. У власному кластері без хмари `LoadBalancer` вічно буде `<pending>`, доки не встановити MetalLB чи подібне.

```bash
kubectl expose deploy who --name=who-np --type=NodePort --port=80 --target-port=8080 >/dev/null; sleep 1
NP=$(kubectl get svc who-np -o jsonpath='{.spec.ports[0].nodePort}')
for n in lab-control-plane lab-worker lab-worker2; do curl -s http://$n:$NP | grep -c Hostname; done | xargs
```

```text
0 0 0
```

Порт відкрито на **всіх** вузлах, навіть там, де копії немає.

### Headless

```bash
kubectl expose deploy who --name=who-headless --cluster-ip=None --port=8080 >/dev/null; sleep 2
kubectl exec client -- nslookup who.default.svc.cluster.local | grep -A9 '^Name' | grep -c Address
kubectl exec client -- nslookup who-headless.default.svc.cluster.local | grep -A9 '^Name' | grep -c Address
```

```text
1
3
```

Звичайний дає одну віртуальну адресу, headless — три справжні.

## 4. DNS

```text
who                              той самий простір імен
who.shop                         інший простір
who.shop.svc.cluster.local       повна назва
```

```bash
kubectl exec client -- cat /etc/resolv.conf
kubectl exec client -- nslookup kubernetes.default.svc.cluster.local | tail -3
```

```text
search default.svc.cluster.local svc.cluster.local cluster.local
nameserver 10.96.0.10
options ndots:5
Address: 10.96.0.1
```

- `search` дописує закінчення, тому працює коротке `who`.
- `ndots:5`: назва, у якій менше п'яти крапок, спершу пробується з усіма закінченнями. Для `api.example.com` це кілька зайвих запитів. Під навантаженням пишуть крапку в кінці (`api.example.com.`) або зменшують `ndots` у `dnsConfig`.
- Відповідає CoreDNS — звичайний Deployment у `kube-system`. У великих кластерах додають NodeLocal DNSCache.
- Порти з назвами мають записи SRV: `_http._tcp.who.shop.svc.cluster.local`.

Kubernetes ще додає змінні `WHO_SERVICE_HOST` для Service, що існували до старту Pod. Застарілий спосіб; `enableServiceLinks: false` прибирає їх. Без цього Service з назвою `redis` створить змінну `REDIS_PORT=tcp://…`, і застосунок, що чекав числа, впаде.

## 5. Як це працює в ядрі

`kube-proxy` на кожному вузлі стежить за Service та EndpointSlice й пише правила:

- **iptables** — ланцюжки з випадковим вибором; повільніє на десятках тисяч Service;
- **nftables** — сучасна заміна, швидша;
- **eBPF** (Cilium) — без kube-proxy взагалі.

Адресу призначення підміняє ядро вузла, **з якого** йде запит. Немає проміжного сервера, отже, й вузького місця.

### Балансування з'єднань, а не запитів

Правило спрацьовує раз на **з'єднання**. HTTP keep-alive, HTTP/2 і gRPC тримають одне з'єднання годинами — усі запити йдуть до одного Pod:

```bash
kubectl exec client -- sh -c '(for i in 1 2 3 4 5; do printf "GET / HTTP/1.1\r\nHost: who\r\n\r\n"; sleep 0.2; done) | nc -w 2 who 80' | grep Hostname | sort | uniq -c
```

```text
      5 Hostname: who-85d98d877d-mmttc
```

П'ять запитів одним з'єднанням — одна копія. Після масштабування нові копії стоятимуть без роботи. Рішення: обмежити життя з'єднання, балансувати на клієнті через headless, сервісна сітка або Ingress, що розуміє HTTP/2.

### Налаштування

```yaml
spec:
  sessionAffinity: ClientIP
  internalTrafficPolicy: Local
  externalTrafficPolicy: Local
  trafficDistribution: PreferSameZone
```

- `sessionAffinity: ClientIP` — той самий клієнт до того самого Pod. Краще не залежати від цього.
- `externalTrafficPolicy: Local` — зберегти адресу клієнта й не робити зайвого стрибка; вузли без копій не відповідають.
- `trafficDistribution` — віддавати перевагу своїй зоні: дешевше й швидше.

## 6. Service без селектора

База поза кластером, а застосунок хоче звертатися за `db`:

```yaml
apiVersion: v1
kind: Service
metadata: { name: db }
spec:
  ports: [{ port: 5432 }]
---
apiVersion: discovery.k8s.io/v1
kind: EndpointSlice
metadata:
  name: db-1
  labels: { kubernetes.io/service-name: db }
addressType: IPv4
ports: [{ port: 5432 }]
endpoints: [{ addresses: ["10.0.0.25"] }]
```

Коли базу перенесуть у кластер, досить додати селектор — застосунок не помітить.

## 7. Алгоритм пошуку несправності

```text
1. kubectl get svc,endpointslices        адреси є?
   ні → мітки: kubectl get pods --show-labels проти svc.spec.selector
      → готовність: READY 0/1
2. kubectl exec client -- wget http://POD_IP:targetPort      Pod відповідає напряму?
   ні → слухає 127.0.0.1? інший порт? NetworkPolicy?
3. wget http://CLUSTER_IP:port           Service відповідає за адресою?
   ні → port/targetPort, kube-proxy
4. wget http://NAME                      за назвою?
   ні → простір імен, CoreDNS, NetworkPolicy на порт 53
```

## Передбачте

**1.** `ping who` не відповідає, а `wget http://who` працює. Чому?

*Міркування:* правила існують лише для вказаних портів TCP/UDP. ICMP не має порту. Ping до ClusterIP нічого не доводить.

**2.** Масштабували з 2 до 6, а навантаження на старі копії не зменшилося.

*Міркування:* клієнти тримають старі з'єднання (keep-alive, gRPC). Нові копії отримують лише нові з'єднання.

**3.** Service і Pod у різних просторах імен, селектор збігається. Чи знайде Service ці Pod?

*Міркування:* селектор діє лише у власному просторі. Ні.

## Типові помилки

| Помилка | Чому так буває | Як правильно |
|---|---|---|
| плутають `port` і `targetPort` | обидва «порт» | клієнт → `port` → `targetPort` контейнера |
| `localhost` для іншого Pod | звичка | назва Service |
| `NodePort` для продакшну | працює ж | Ingress або Gateway |
| `LoadBalancer` на кожен сервіс | просто | кожен коштує грошей; один вхід на всіх |
| gRPC через звичайний Service | «є балансування» | лише між з'єднаннями |

## Коротко

- Service = стала назва + селектор + правила в ядрі.
- Адреси — лише готових Pod.
- `ClusterIP` ⊂ `NodePort` ⊂ `LoadBalancer`; headless — для прямих адрес.
- Балансуються з'єднання.
- Пошук починають з EndpointSlice.

## Задачі для закріплення

**Рівень 1. Назвати**

1. Повна DNS-назва Service `api` у просторі `shop`.
2. Діапазон `NodePort` за замовчуванням.
3. Що повертає DNS для headless Service?
4. Хто заповнює EndpointSlice?
5. Що станеться з адресою Pod, коли readiness не проходить?

**Рівень 2. Знайти причину**

6. `bad address 'api'` з простору `web`, а Service у `shop`.
7. EndpointSlice порожній, Pod `1/1 Running`.
8. EndpointSlice заповнений, `connection refused`.
9. `EXTERNAL-IP <pending>` у власному кластері.
10. Після появи Service `postgres` застосунок скаржиться: `invalid port "tcp://10.96.3.4:5432"`.

**Рівень 3. Застосувати**

11. Напишіть Service з двома портами: HTTP 80 → 3000 та метрики 9090 → 9090.
12. gRPC-сервіс із шести копій отримує навантаження лише на дві. Три способи виправити.
13. Застосунок має бачити справжню IP-адресу клієнта. Що налаштувати і яка ціна?
14. Зменште DNS-навантаження застосунку, що робить тисячі запитів до `api.stripe.com`.
15. Поясніть повний шлях пакета від `wget http://who` до контейнера.

## Відповіді

**1.** `api.shop.svc.cluster.local`.

**2.** 30000–32767.

**3.** Адреси всіх готових Pod.

**4.** Контролер EndpointSlice за селектором і готовністю.

**5.** Її позначать неготовою, і правила перестануть вести на неї.

**6.** Коротка назва шукається у власному просторі. `api.shop`.

**7.** Селектор не збігається з мітками Pod або Pod в іншому просторі.

**8.** Неправильний `targetPort`, або застосунок слухає інший порт чи `127.0.0.1`.

**9.** Немає того, хто видає адреси: встановити MetalLB або скористатися `NodePort`.

**10.** Змінна `POSTGRES_PORT`, створена автоматично. `enableServiceLinks: false`.

**11.**

```yaml
spec:
  selector: { app: api }
  ports:
    - { name: http, port: 80, targetPort: 3000 }
    - { name: metrics, port: 9090, targetPort: 9090 }
```

**12.** Headless Service і балансування в клієнті gRPC (`round_robin`); сервісна сітка чи проксі L7; `MAX_CONNECTION_AGE` на сервері, щоб з'єднання поновлювалися.

**13.** `externalTrafficPolicy: Local`: вузли без копій не приймають запитів, розподіл нерівний. Для HTTP — заголовок `X-Forwarded-For` від Ingress.

**14.** Крапка в кінці назви або `dnsConfig: { options: [{ name: ndots, value: "1" }] }`; повторне використання з'єднань; NodeLocal DNSCache.

**15.** `wget` питає резолвер, той дописує закінчення й питає CoreDNS → ClusterIP; пакет на ClusterIP:80 виходить із Pod; правила kube-proxy у ядрі вузла підміняють призначення на IP одного Pod:8080; CNI доставляє пакет на вузол цього Pod; відповідь повертається, а ядро підставляє адресу Service назад.
