# Ingress і Gateway API

Service типу `LoadBalancer` дає одну зовнішню адресу на один сервіс і нічого не знає про HTTP. Для вебу потрібно інше: одна адреса на всіх, а далі розподіл за доменом і шляхом та TLS. Це робить Ingress, а його сучасний наступник — Gateway API.

Пов'язані нотатки: [[10 Service і DNS у кластері]], [[17 CDN, проксі й балансування]], [[27 Стратегії розгортання]], [[Kubernetes — зміст]].

---

## 1. З чого складається вхід

```text
браузер ─► балансувальник хмари ─► Pod контролера (nginx, Traefik, Envoy…) ─► Pod застосунку
                                         ▲
                             правила: Ingress або Gateway + HTTPRoute
```

- **Правила** — об'єкти в кластері, лише опис.
- **Контролер** — програма, що читає правила й сама є зворотним проксі. **Його встановлюють окремо.** Без нього Ingress — запис, який ніхто не виконує.

Поширені контролери: Traefik, Envoy Gateway, Cilium, HAProxy, NGINX Gateway Fabric, Contour, Istio та хмарні (GKE Gateway, AWS Load Balancer Controller). Довго найпопулярніший `ingress-nginx` зняли з підтримки 2026 року: у наявних кластерах він трапляється часто, але для нового беруть інший.

## 2. Кілька способів зрозуміти

### Секретар у вестибюлі

Адреса будинку одна. Секретар читає, до кого лист (`Host`), який відділ (`path`), і відносить.

### Опис і виконавець

Ingress — наказ на дошці. Контролер — той, хто його читає. Немає виконавця — наказ висить.

### Два рівні

Service працює на рівні з'єднань (L4), Ingress — на рівні запитів HTTP (L7): бачить домен, шлях, заголовки, cookie.

### Ключовий приклад: два сервіси на одній адресі

`apps.yaml`:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata: { name: shop }
spec:
  replicas: 2
  selector: { matchLabels: { app: shop } }
  template:
    metadata: { labels: { app: shop } }
    spec: { containers: [{ name: who, image: "traefik/whoami:v1.11", args: ["--name=shop"] }] }
---
apiVersion: apps/v1
kind: Deployment
metadata: { name: api }
spec:
  replicas: 2
  selector: { matchLabels: { app: api } }
  template:
    metadata: { labels: { app: api } }
    spec: { containers: [{ name: who, image: "traefik/whoami:v1.11", args: ["--name=api"] }] }
---
apiVersion: v1
kind: Service
metadata: { name: shop }
spec: { selector: { app: shop }, ports: [{ port: 80 }] }
---
apiVersion: v1
kind: Service
metadata: { name: api }
spec: { selector: { app: api }, ports: [{ port: 80 }] }
```

`ingress.yaml`:

```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata: { name: site }
spec:
  ingressClassName: traefik
  rules:
    - host: shop.test
      http:
        paths:
          - path: /api
            pathType: Prefix
            backend: { service: { name: api, port: { number: 80 } } }
          - path: /
            pathType: Prefix
            backend: { service: { name: shop, port: { number: 80 } } }
```

```bash
kubectl apply -f apps.yaml >/dev/null; kubectl rollout status deploy/shop >/dev/null; kubectl rollout status deploy/api >/dev/null
kubectl apply -f ingress.yaml; sleep 3
kubectl get ingress site
ask() { curl -s -H "Host: $1" $GW$2 | grep -E '^Name|^GET|404' ; }
ask shop.test /; ask shop.test /api/users; ask other.test /
```

```text
ingress.networking.k8s.io/site created
NAME   CLASS     HOSTS       ADDRESS   PORTS   AGE
site   traefik   shop.test             80      3s
Name: shop
GET / HTTP/1.1
Name: api
GET /api/users HTTP/1.1
404 page not found
```

(`$GW` — адреса контролера: вузол і порт його Service, `$TLS` — порт для HTTPS. Домен підставлено заголовком `Host`, щоб не налаштовувати DNS.)

1. **Секретар**: одна адреса, різні отримувачі за шляхом; невідомий домен — 404 від контролера.
2. **Опис і виконавець**: правило виконує Traefik, бо `ingressClassName: traefik`.
3. **Два рівні**: Service не зміг би розрізнити `/` та `/api`.

**Урок:** 404 чи 503 на вході ще не означає, що зламався застосунок. Спершу з'ясуйте, **хто** відповів: контролер чи ваш Pod.

## 3. Шляхи

| `pathType` | `/api` відповідає |
|---|---|
| `Prefix` | `/api`, `/api/`, `/api/users`, але **не** `/apiary` |
| `Exact` | лише `/api` |
| `ImplementationSpecific` | як вирішить контролер |

Найдовший збіг перемагає. Застосунок отримує шлях **повністю**: `/api/users`, а не `/users`. Обрізання префікса — розширення конкретного контролера (анотація чи middleware), у Gateway API — стандартний фільтр.

## 4. TLS

```bash
openssl req -x509 -newkey rsa:2048 -nodes -days 30 -subj '/CN=shop.test' -addext 'subjectAltName=DNS:shop.test' -keyout tls.key -out tls.crt 2>/dev/null
kubectl create secret tls shop-tls --cert=tls.crt --key=tls.key
kubectl patch ingress site -p '{"spec":{"tls":[{"hosts":["shop.test"],"secretName":"shop-tls"}]}}'; sleep 3
curl -s --cacert tls.crt --connect-to shop.test:443:lab-worker:$TLS https://shop.test/ | grep -E '^Name|X-Forwarded-Proto'
```

```text
secret/shop-tls created
ingress.networking.k8s.io/site patched
Name: shop
X-Forwarded-Proto: https
```

TLS закінчується на контролері, далі в кластері йде звичайний HTTP. Застосунок дізнається про HTTPS із `X-Forwarded-Proto`.

Справжні сертифікати видає **cert-manager**: анотація `cert-manager.io/cluster-issuer: letsencrypt` на Ingress — і він сам проходить перевірку, створює Secret та поновлює його.

## 5. Чому з'явився Gateway API

Ingress уміє замало: домен, шлях, TLS. Усе решта — тайм-аути, ваги, заголовки, перенаправлення — анотації, різні в кожного контролера, неперевірені й непереносні. І один об'єкт на всіх: хто править шляхи, той може зламати й TLS.

**Gateway API** розділив відповідальність:

| Об'єкт | Хто відповідає | Зміст |
|---|---|---|
| `GatewayClass` | постачальник | який контролер |
| `Gateway` | платформна команда | порти, домени, сертифікати |
| `HTTPRoute`, `GRPCRoute`, `TLSRoute` | команда застосунку | шляхи, заголовки, ваги, фільтри |

`gateway.yaml`:

```yaml
apiVersion: gateway.networking.k8s.io/v1
kind: Gateway
metadata: { name: main }
spec:
  gatewayClassName: traefik
  listeners:
    - name: http
      port: 8000
      protocol: HTTP
      allowedRoutes: { namespaces: { from: Same } }
---
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata: { name: new-shop }
spec:
  parentRefs: [{ name: main }]
  hostnames: [new.test]
  rules:
    - matches: [{ path: { type: PathPrefix, value: /api } }]
      filters:
        - type: URLRewrite
          urlRewrite: { path: { type: ReplacePrefixMatch, replacePrefixMatch: / } }
      backendRefs: [{ name: api, port: 80 }]
    - matches: [{ headers: [{ name: x-beta, value: "yes" }] }]
      backendRefs: [{ name: api, port: 80 }]
    - backendRefs:
        - { name: shop, port: 80, weight: 80 }
        - { name: api, port: 80, weight: 20 }
```

```bash
kubectl apply -f gateway.yaml; sleep 4
kubectl get gateway,httproute
ask new.test /api/users
curl -s -H 'Host: new.test' -H 'x-beta: yes' $GW/ | grep ^Name
for i in $(seq 50); do ask new.test / | grep ^Name; done | sort | uniq -c
```

```text
gateway.gateway.networking.k8s.io/main created
httproute.gateway.networking.k8s.io/new-shop created
NAME                                     CLASS     ADDRESS   PROGRAMMED   AGE
gateway.gateway.networking.k8s.io/main   traefik             True         4s

NAME                                           HOSTNAMES      AGE
httproute.gateway.networking.k8s.io/new-shop   ["new.test"]   4s
Name: api
GET /users HTTP/1.1
Name: api
     10 Name: api
     40 Name: shop
```

Префікс обрізано (`GET /users`), маршрут за заголовком, розподіл 80/20 — усе стандартними полями, без анотацій. Ваги — готова основа для канаркового розгортання.

**Що обирати:** нове — Gateway API. Ingress не зникне, але не розвивається. Інструмент `ingress2gateway` перекладає правила.

## 6. Діагностика

```text
kubectl get ingress                    ADDRESS і CLASS заповнені?
kubectl describe ingress site          Backends показують адреси?
kubectl get httproute X -o yaml        status.parents[].conditions: Accepted, ResolvedRefs
kubectl logs -n traefik deploy/traefik
```

| Відповідь | Хто винен |
|---|---|
| DNS не знаходить, тайм-аут | DNS, фаєрвол, балансувальник |
| 404 від контролера | немає правила для `Host` чи шляху, не той клас |
| 503 | правило є, готових Pod немає |
| 502 | Pod є, але не той порт, протокол або падає |
| 504 | застосунок відповідає довше за тайм-аут |
| помилка сертифіката | Secret не в тому просторі, чужий домен |

Поламаємо й прочитаємо стан:

```bash
kubectl patch httproute new-shop --type=json -p '[{"op":"replace","path":"/spec/rules/0/backendRefs/0/name","value":"no-such"}]' >/dev/null; sleep 3
kubectl get httproute new-shop -o json | jq -r '.status.parents[0].conditions[] | "\(.type)=\(.status) \(.message)"'
```

```text
Accepted=True
ResolvedRefs=False Cannot load HTTPBackendRef default/no-such: getting service: service "no-such" not found
```

## 7. Справжня адреса клієнта

Застосунок бачить адресу контролера. Справжня — в `X-Forwarded-For`, і довіряти їй можна лише від власного проксі (`app.set('trust proxy', 1)` в Express). Балансувальник хмари теж може підмінити адресу: допомагають `externalTrafficPolicy: Local` або PROXY protocol.

## Передбачте

**1.** Ingress створено, контролера в кластері немає. Що покаже `kubectl get ingress` і що побачить користувач?

*Міркування:* об'єкт збережено, `ADDRESS` порожній. Слухати нікому: з'єднання не встановиться.

**2.** Ingress у просторі `shop` веде на Service з простору `api`. Чи можна?

*Міркування:* `backend.service` — лише свій простір. Ні. Окремий Ingress у просторі `api` для того ж домену або Gateway API з `ReferenceGrant`.

**3.** Два Ingress мають однаковий `host` і різні шляхи. Чи конфлікт?

*Міркування:* більшість контролерів об'єднують правила за доменом. Працюватиме; однаковий шлях — непередбачувано.

## Типові помилки

| Помилка | Чому так думають | Як насправді |
|---|---|---|
| «Ingress — вбудований балансувальник» | є в API | потрібен контролер |
| Ingress → Service `NodePort` | «щоб дістатися» | досить `ClusterIP` |
| застосунок відповідає 404 на `/api/users` | маршрут у коді `/users` | префікс не обрізається сам |
| Secret TLS в іншому просторі | один на всіх | має бути поруч з Ingress |
| анотації nginx для Traefik | «це ж Ingress» | анотації в кожного свої |

## Коротко

- Правила окремо, контролер окремо.
- Ingress: домен + шлях + TLS. Gateway API: ще ваги, заголовки, переписування, ролі.
- 404 — правило, 503 — немає Pod, 502 — порт чи падіння, 504 — повільно.
- Сертифікати — cert-manager.

## Задачі для закріплення

**Рівень 1. Поняття**

1. Чим Ingress відрізняється від Service?
2. Що таке `ingressClassName`?
3. Чи відповідає `Prefix /api` запиту `/apiary`?
4. Де закінчується TLS?
5. Хто за що відповідає у Gateway API?

**Рівень 2. Діагноз**

6. 503 одразу після розгортання, за хвилину зникає.
7. Усі домени показують сертифікат контролера за замовчуванням.
8. `/` працює, `/static/app.js` — 404 від застосунку.
9. WebSocket рветься рівно через 60 секунд.
10. Завантаження файлу 20 МБ дає 413.

**Рівень 3. Застосувати**

11. Опишіть Ingress: `app.example.com` → `web`, `api.example.com` → `api`, TLS обом.
12. Перепишіть це на Gateway API.
13. Спрямуйте 5 % трафіку на `api-v2`.
14. Перенаправте HTTP на HTTPS у Gateway API.
15. Спроєктуйте вхід для трьох команд, щоб вони не заважали одна одній.

## Відповіді

**1.** Service балансує з'єднання за адресою й портом; Ingress розподіляє HTTP-запити за доменом і шляхом.

**2.** Який контролер має виконувати це правило.

**3.** Ні: порівнюють цілі частини шляху між `/`.

**4.** На контролері; далі HTTP, якщо не налаштовано повторне шифрування.

**5.** `GatewayClass` — постачальник, `Gateway` — платформа, `HTTPRoute` — команда застосунку.

**6.** Немає готових Pod: стратегія `Recreate`, одна копія без readiness або `maxUnavailable` завеликий.

**7.** Немає Secret, назва чи простір не ті, або домен у `tls.hosts` не збігається.

**8.** Запит дійшов до застосунку; той не роздає файлів або чекає іншого базового шляху.

**9.** Тайм-аут бездіяльності контролера чи балансувальника: збільшити або надсилати ping.

**10.** Обмеження розміру тіла в контролері: налаштувати саме для цього маршруту.

**11.**

```yaml
spec:
  ingressClassName: traefik
  tls:
    - { hosts: [app.example.com, api.example.com], secretName: example-tls }
  rules:
    - host: app.example.com
      http: { paths: [{ path: /, pathType: Prefix, backend: { service: { name: web, port: { number: 80 } } } }] }
    - host: api.example.com
      http: { paths: [{ path: /, pathType: Prefix, backend: { service: { name: api, port: { number: 80 } } } }] }
```

**12.** `Gateway` зі слухачем HTTPS (`tls.certificateRefs: [{ name: example-tls }]`) і два `HTTPRoute` з `hostnames` і `backendRefs`.

**13.** `backendRefs: [{ name: api, port: 80, weight: 95 }, { name: api-v2, port: 80, weight: 5 }]`.

**14.** `HTTPRoute` на слухачі HTTP з фільтром `type: RequestRedirect`, `requestRedirect: { scheme: https, statusCode: 301 }`.

**15.** Спільний `Gateway` у просторі платформи з сертифікатами й `allowedRoutes` за міткою простору; кожна команда має власні `HTTPRoute` та піддомен; права на `Gateway` — лише в платформи.
