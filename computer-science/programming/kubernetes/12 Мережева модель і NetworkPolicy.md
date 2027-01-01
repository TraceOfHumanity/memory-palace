# Мережева модель і NetworkPolicy

У кластері кожен Pod типово може звернутися до будь-якого іншого, зокрема до бази чужої команди. NetworkPolicy закриває зайве. Щоб писати її без сюрпризів, треба розуміти модель мережі та одне правило: політика лише **дозволяє**, а забороняє сам факт її існування.

Пов'язані нотатки: [[10 Service і DNS у кластері]], [[05 Шлях пакета між роутерами]], [[07 Маршрутизація всередині мережі]], [[20 Безпека Pod і кластера]], [[Kubernetes — зміст]].

---

## 1. Модель мережі

Kubernetes вимагає від мережі трьох речей:

1. кожен Pod має власну IP-адресу;
2. кожен Pod досягає будь-якого іншого **без NAT**;
3. вузол досягає своїх Pod.

Як саме — справа плагіна **CNI**. Є два основні підходи:

| Підхід | Як | Приклади |
|---|---|---|
| **оверлей** | пакет загортають в інший (VXLAN, Geneve) між вузлами | Flannel, Calico, Cilium |
| **маршрутизація** | вузли знають, де чия підмережа (BGP, таблиці хмари) | Calico, Cilium, AWS VPC CNI |

```bash
kubectl get nodes -o custom-columns=NODE:.metadata.name,PODS:.spec.podCIDR
kubectl create deployment web --image=traefik/whoami:v1.11 --replicas=2 >/dev/null; kubectl rollout status deploy/web >/dev/null
kubectl get pods -o custom-columns=IP:.status.podIP,NODE:.spec.nodeName
kubectl run client --image=busybox:1.37 --restart=Never -- sleep 3600 >/dev/null; kubectl wait --for=condition=Ready pod/client >/dev/null
kubectl exec client -- sh -c 'ip -o -4 addr show eth0; ip route'
```

```text
NODE                PODS
lab-control-plane   10.244.0.0/24
lab-worker          10.244.1.0/24
lab-worker2         10.244.2.0/24
IP            NODE
10.244.1.82   lab-worker
10.244.2.71   lab-worker2
11: eth0    inet 10.244.1.85/24 brd 10.244.1.255 scope global eth0\       valid_lft forever preferred_lft forever
default via 10.244.1.1 dev eth0
10.244.1.0/24 via 10.244.1.1 dev eth0  src 10.244.1.85
10.244.1.1 dev eth0 scope link  src 10.244.1.85
```

Кожен вузол має власний шматок адрес, а Pod отримує адресу зі шматка свого вузла.

Шлях пакета: `eth0` Pod → пара `veth` → мережевий простір вузла → маршрут або тунель → вузол призначення → `veth` → Pod. Service додає підміну адреси на першому вузлі.

## 2. Кілька способів зрозуміти NetworkPolicy

### Список гостей

Немає списку — заходять усі. Щойно повісили список, хоч порожній, — заходять **лише** зі списку.

### Дозволи додаються

Кілька політик на один Pod — це «або». Заборонити те, що дозволила інша, неможливо. Порядку й пріоритетів немає.

### Два замки

З'єднанню A → B потрібні дозвіл на **вихід** з A і дозвіл на **вхід** до B, якщо відповідні списки існують.

### Ключовий приклад: база, до якої ходить лише API

`apps.yaml`:

```yaml
apiVersion: v1
kind: Pod
metadata: { name: db, labels: { app: db } }
spec: { containers: [{ name: c, image: "traefik/whoami:v1.11" }] }
---
apiVersion: v1
kind: Service
metadata: { name: db }
spec: { selector: { app: db }, ports: [{ port: 80 }] }
---
apiVersion: v1
kind: Pod
metadata: { name: api, labels: { app: api } }
spec: { containers: [{ name: c, image: "busybox:1.37", command: [sleep, "3600"] }] }
---
apiVersion: v1
kind: Pod
metadata: { name: stranger, labels: { app: stranger } }
spec: { containers: [{ name: c, image: "busybox:1.37", command: [sleep, "3600"] }] }
```

`db-policy.yaml`:

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata: { name: db }
spec:
  podSelector: { matchLabels: { app: db } }
  policyTypes: [Ingress]
  ingress:
    - from:
        - podSelector: { matchLabels: { app: api } }
      ports:
        - { protocol: TCP, port: 80 }
```

```bash
kubectl apply -f apps.yaml >/dev/null; kubectl wait --for=condition=Ready pod/db pod/api pod/stranger --timeout=60s >/dev/null
try() { kubectl exec $1 -- wget -qO /dev/null -T 2 $2 2>/dev/null && echo "$1 → $2: ok" || echo "$1 → $2: blocked"; }
try api http://db; try stranger http://db
kubectl apply -f db-policy.yaml; sleep 2
try api http://db; try stranger http://db
```

```text
api → http://db: ok
stranger → http://db: ok
networkpolicy.networking.k8s.io/db created
api → http://db: ok
stranger → http://db: blocked
```

1. **Список гостей**: поява політики на `db` закрила вхід усім, крім `app: api`.
2. **Дозволи**: окремого правила «заборонити stranger» немає й не буває.
3. **Два замки**: вихід з `stranger` не обмежено, але вхід до `db` замкнено.

**Урок:** заборонене з'єднання **мовчить до тайм-ауту**, а не відповідає відмовою. Тайм-аут замість `connection refused` — перша підозра на політику чи фаєрвол.

## 3. Заборонити все й дозволяти потрібне

`default-deny.yaml`:

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata: { name: default-deny }
spec:
  podSelector: {}
  policyTypes: [Ingress, Egress]
```

```bash
kubectl apply -f default-deny.yaml; sleep 2
try api http://db
kubectl exec api -- nslookup -timeout=2 db.default.svc.cluster.local 2>&1 | tail -1
```

```text
networkpolicy.networking.k8s.io/default-deny created
api → http://db: blocked
command terminated with exit code 1
```

Перестав працювати навіть DNS: вихід на порт 53 теж закрито. Тому слідом завжди йде дозвіл на DNS:

`allow.yaml`:

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata: { name: allow-dns }
spec:
  podSelector: {}
  policyTypes: [Egress]
  egress:
    - to:
        - namespaceSelector: { matchLabels: { kubernetes.io/metadata.name: kube-system } }
          podSelector: { matchLabels: { k8s-app: kube-dns } }
      ports:
        - { protocol: UDP, port: 53 }
        - { protocol: TCP, port: 53 }
---
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata: { name: api-to-db }
spec:
  podSelector: { matchLabels: { app: api } }
  policyTypes: [Egress]
  egress:
    - to: [{ podSelector: { matchLabels: { app: db } } }]
      ports: [{ protocol: TCP, port: 80 }]
```

```bash
kubectl apply -f allow.yaml; sleep 2
try api http://db; try stranger http://db; try api http://web
```

```text
networkpolicy.networking.k8s.io/allow-dns created
networkpolicy.networking.k8s.io/api-to-db created
api → http://db: ok
stranger → http://db: blocked
api → http://web: blocked
```

## 4. Пастка одного дефіса

```yaml
from:
  - namespaceSelector: { matchLabels: { team: shop } }
    podSelector: { matchLabels: { app: api } }
```

Один елемент списку: Pod `api` **у** просторах `shop` («і»).

```yaml
from:
  - namespaceSelector: { matchLabels: { team: shop } }
  - podSelector: { matchLabels: { app: api } }
```

Два елементи: **усі** Pod із просторів `shop` **або** Pod `api` з власного простору. Зайвий дефіс відкриває набагато більше.

Інші джерела:

```yaml
- ipBlock:
    cidr: 0.0.0.0/0
    except: [169.254.169.254/32, 10.0.0.0/8]
```

`ipBlock` — для адрес поза кластером. Наведений приклад дозволяє інтернет, але закриває адресу метаданих хмари й внутрішню мережу.

## 5. Чого NetworkPolicy не вміє

- Доменів: лише адреси, порти й мітки. За доменами — `CiliumNetworkPolicy`, `toFQDNs`.
- HTTP-методів і шляхів — сервісна сітка або Cilium.
- Явної заборони й пріоритетів. Для всього кластера з'являється окремий вид — `ClusterNetworkPolicy`.
- Журналу відмов — залежить від CNI (Hubble у Cilium, flow logs у Calico).
- Діяти без підтримки CNI. **Flannel мовчки ігнорує політики**: об'єкт створено, захисту немає. Завжди перевіряйте спробою з'єднатися.

Політика стосується нових з'єднань; відповідь на дозволене з'єднання проходить сама — правила пам'ятають стан.

## 6. План упровадження

1. Намалювати, хто з ким говорить (Hubble, журнали, опитування команд).
2. Дозволи — спочатку, `default-deny` — потім.
3. По одному простору, спершу тестове середовище.
4. Не забути: DNS, Ingress-контролер, Prometheus, зовнішні API, вебхуки.
5. Перевірка в CI: спроби дозволених і заборонених з'єднань.

### Сервісна сітка коротко

Istio, Linkerd, Cilium додають шифрування між Pod (mTLS), особу сервісу замість IP, повтори, розподіл за вагами, метрики запитів. Ціна — складність і ресурси. Починають із політик, а сітку ставлять, коли є потреба саме в цьому.

## Передбачте

**1.** Політика з `podSelector: {}`, `policyTypes: [Ingress]` і без `ingress`. Що вона робить?

*Міркування:* обирає всі Pod простору, вхід — порожній список. Закриває весь вхід, вихід вільний.

**2.** А з `ingress: [{}]`?

*Міркування:* одне порожнє правило без умов відповідає всьому. Дозволяє весь вхід.

**3.** Дві політики на `db`: одна дозволяє `api`, друга — `backup`. Хто зайде?

*Міркування:* дозволи додаються. Обидва.

## Типові помилки

| Помилка | Чому так буває | Як правильно |
|---|---|---|
| закрили egress і забули DNS | «лише до бази» | дозвіл на 53 UDP і TCP |
| зайвий `-` перед `podSelector` | схожі відступи | «і» — в одному елементі |
| порт Service замість порту Pod | у клієнта `80` | політика бачить порт **Pod** після підміни |
| «політика створена — захищено» | `kubectl get` показує | CNI має підтримувати |
| `ipBlock` для Pod | «є ж IP» | адреси змінюються; мітки |

## Коротко

- Модель: у кожного Pod адреса, усі бачать усіх без NAT.
- Немає політики — відкрито; є хоч одна — лише дозволене.
- Дозволи додаються, заборон немає.
- `default-deny` + DNS + потрібне.
- Тайм-аут — ознака політики.

## Задачі для закріплення

**Рівень 1. Поняття**

1. Три вимоги моделі мережі.
2. Чим оверлей відрізняється від маршрутизації?
3. Що станеться з Pod, на який не вказує жодна політика?
4. Скільки політик може діяти на один Pod?
5. Чому заборонене з'єднання закінчується тайм-аутом?

**Рівень 2. Прочитати політику**

6. `podSelector: { app: web }`, `ingress: - ports: [{ port: 80 }]`.
7. `egress: - to: [{ ipBlock: { cidr: 10.0.0.0/8 } }]`.
8. `policyTypes: [Ingress, Egress]`, задано лише `ingress`.
9. `namespaceSelector: {}` в `from`.
10. Service слухає 80 → 8080, у політиці `port: 80`.

**Рівень 3. Написати**

11. Доступ до `api` лише від Ingress-контролера з простору `traefik`.
12. Prometheus із простору `monitoring` читає порт 9090 усіх Pod.
13. Pod може ходити в інтернет, але не до метаданих хмари.
14. Ізолювати простори команд: усередині вільно, між ними — ні.
15. Після `default-deny` перестали працювати проби? Поясніть, чи можливо це.

## Відповіді

**1.** Власна IP кожному Pod, зв'язок між Pod без NAT, вузол досягає своїх Pod.

**2.** Оверлей загортає пакет у пакет між вузлами; маршрутизація доставляє його як є, бо мережа знає, де яка підмережа.

**3.** Усе дозволено.

**4.** Скільки завгодно; дозволи об'єднуються.

**5.** Пакет відкидають мовчки, без відповіді RST.

**6.** Дозволяє будь-кому звертатися на 80 і закриває інші порти.

**7.** Вихід лише на внутрішні адреси; DNS працюватиме, якщо його адреси в цьому діапазоні.

**8.** Весь вихід закрито, зокрема DNS.

**9.** Pod з усіх просторів кластера.

**10.** Не спрацює: після підміни порт призначення — 8080.

**11.**

```yaml
spec:
  podSelector: { matchLabels: { app: api } }
  policyTypes: [Ingress]
  ingress:
    - from:
        - namespaceSelector: { matchLabels: { kubernetes.io/metadata.name: traefik } }
      ports: [{ port: 3000 }]
```

**12.** `podSelector: {}`, `from: [{ namespaceSelector: { matchLabels: { kubernetes.io/metadata.name: monitoring } } }]`, `ports: [{ port: 9090 }]` у кожному просторі.

**13.** `egress` з `ipBlock: { cidr: 0.0.0.0/0, except: [169.254.169.254/32] }` і дозвіл на DNS.

**14.** У кожному просторі політика: `podSelector: {}`, `ingress: [{ from: [{ podSelector: {} }] }]`.

**15.** Проби йдуть від kubelet із вузла Pod, а такий трафік CNI дозволяють завжди. Якщо проби впали, причина інша: наприклад, `/ready` звертається до бази, до якої закрили вихід.
