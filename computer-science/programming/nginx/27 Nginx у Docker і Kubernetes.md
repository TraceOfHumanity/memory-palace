# Nginx у Docker і Kubernetes

У контейнерах nginx найчастіше виконує дві ролі: роздає зібраний фронтенд і стоїть на вході до кількох сервісів. Конфігурація та сама, але змінюється все навколо: де файли, звідки змінні, як дізнаватися адреси й хто перезапускає.

Пов'язані нотатки: [[09 Багатоетапні збірки і малі образи]], [[14 Docker Compose — основи]], [[11 Ingress і Gateway API]], [[12 Балансування навантаження в nginx]], [[Nginx — зміст]].

---

## 1. Офіційний образ

| Тег | Зміст |
|---|---|
| `nginx:1.31` | mainline на Debian |
| `nginx:1.30-alpine` | stable на Alpine, менший |
| `nginx:1.30-alpine-slim` | без додаткових модулів |
| `nginxinc/nginx-unprivileged` | не root, порт 8080 |
| `nginx:latest` | сьогодні одне, завтра інше: не для продакшну |

```bash
docker run --rm -p 8080:80 -v ./dist:/usr/share/nginx/html:ro nginx:1.31
```

Під час старту образ виконує скрипти з `/docker-entrypoint.d/`: підставляє змінні в шаблони, за потреби обмежує кількість процесів, додає `listen [::]:80`. Журнали спрямовано у вивід контейнера.

## 2. Фронтенд в образі

`Dockerfile`:

```dockerfile
FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && find dist -type f \( -name '*.js' -o -name '*.css' -o -name '*.svg' -o -name '*.html' \) -exec gzip -9 -k {} +

FROM nginx:1.30-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
RUN nginx -t
HEALTHCHECK --interval=10s --timeout=2s CMD wget -qO /dev/null http://127.0.0.1/health || exit 1
```

`RUN nginx -t` ламає **збирання**, а не запуск, якщо в конфігурації помилка. У кінцевому образі немає ні Node, ні вихідного коду. Вивід іде в журнали сам.

Команду запуску не змінюють: образ уже має `nginx -g 'daemon off;'` і `STOPSIGNAL SIGQUIT`.

## 3. Змінні оточення

Конфігурація nginx їх не читає. Образ розв'язує це шаблонами: файли `/etc/nginx/templates/*.template` проходять через `envsubst` і потрапляють у `conf.d`.

### Ключовий приклад: Compose із проксі, застосунком і шаблоном

`templates/default.conf.template`:

```nginx
resolver 127.0.0.11 valid=5s;

upstream api {
    zone api 64k;
    server ${API_HOST}:${API_PORT} resolve;
}

server {
    listen 80;
    server_name ${SERVER_NAME};

    location = /health {
        access_log off;
        return 200 "ok\n";
    }

    location /api/ {
        proxy_pass http://api/;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_connect_timeout 2s;
        add_header X-Backend $upstream_addr always;
    }

    location / {
        root /usr/share/nginx/html;
        try_files $uri /index.html;
    }
}
```

`compose.yaml`:

```yaml
services:
  web:
    image: nginx:1.31.11
    ports: ["127.0.0.1:18080:80"]
    environment:
      SERVER_NAME: localhost
      API_HOST: api
      API_PORT: "3000"
    volumes:
      - ./templates:/etc/nginx/templates:ro
      - ./dist:/usr/share/nginx/html:ro
    depends_on: [api]
    healthcheck:
      test: ["CMD", "curl", "-fs", "http://127.0.0.1/health"]
      interval: 5s

  api:
    image: node:20-alpine
    init: true
    command: ["node", "/srv/app.mjs", "3000", "api"]
    volumes: ["./app.mjs:/srv/app.mjs:ro"]
    deploy: { replicas: 2 }
```

```bash
docker compose up -d --wait
curl -s http://localhost:18080/
for i in 1 2 3 4; do curl -s -D - -o /dev/null http://localhost:18080/api/users | grep X-Backend; done
docker compose exec web sh -c 'grep -E "server_name|server api|Host" /etc/nginx/conf.d/default.conf'
docker compose up -d --scale api=3 --no-recreate; sleep 6
for i in $(seq 12); do curl -s -D - -o /dev/null http://localhost:18080/api/users | grep X-Backend; done | sort | uniq -c
```

```text
<h1>Shop</h1>
X-Backend: 172.19.0.3:3000
X-Backend: 172.19.0.2:3000
X-Backend: 172.19.0.3:3000
X-Backend: 172.19.0.2:3000
    server api:3000 resolve;
    server_name localhost;
        proxy_set_header Host $host;
   4 X-Backend: 172.19.0.2:3000
   4 X-Backend: 172.19.0.3:3000
   4 X-Backend: 172.19.0.5:3000
```

1. **За шаблоном.** `${API_HOST}` замінено, а `$host` лишився: підставляються лише змінні, що **існують в оточенні**. Якщо оточення раптом має змінну `host`, вона зіпсує конфігурацію; тоді задають `NGINX_ENVSUBST_FILTER=^(API_|SERVER_)`.
2. **За мережею.** `api` — ім'я сервісу. DNS Docker (`127.0.0.11`) повертає адреси всіх копій, `resolve` стежить за змінами: третя копія з'явилася без `reload`.
3. **За ізоляцією.** Порт має лише `web`. До `api` ззовні не дістатися.

**Урок:** у контейнерах адреси тимчасові. Без `resolve` nginx пам'ятає ті, що були під час старту, і після перестворення `api` віддає 502, доки не перезапустите `web`.

У версіях до 1.27.3 замість `resolve` пишуть `set $api http://api:3000; proxy_pass $api;`.

## 4. Конфігурація: в образі чи монтуванням

| | В образі | Том, ConfigMap |
|---|---|---|
| Версія | разом із кодом | окремо |
| Зміна | нове збирання й розгортання | `reload` |
| Відкат | попередній образ | попередній файл |

**Пастка монтування одного файлу.** `-v ./nginx.conf:/etc/nginx/nginx.conf` прив'язує до конкретного файлу на диску. Редактори зберігають через новий файл і перейменування, тож контейнер бачить старий. Монтуйте теку.

```bash
docker compose exec web nginx -t && docker compose exec web nginx -s reload
```

## 5. Без root

```yaml
services:
  web:
    image: nginxinc/nginx-unprivileged:1.30-alpine
    read_only: true
    tmpfs: ["/tmp"]
    cap_drop: [ALL]
    security_opt: ["no-new-privileges:true"]
    ports: ["8080:8080"]
```

Цей образ слухає 8080, а pid і тимчасові теки тримає в `/tmp`. У звичайному образі для `read_only` потрібні tmpfs на `/var/cache/nginx` і `/run`.

## 6. Kubernetes

Роздача фронтенду:

```yaml
apiVersion: v1
kind: ConfigMap
metadata: { name: web-nginx }
data:
  default.conf: |
    server {
        listen 8080;
        root /usr/share/nginx/html;
        location = /health { access_log off; return 200 "ok\n"; }
        location /assets/ { try_files $uri =404; add_header Cache-Control "public, max-age=31536000, immutable"; }
        location / { try_files $uri /index.html; add_header Cache-Control "no-cache"; }
    }
---
apiVersion: apps/v1
kind: Deployment
metadata: { name: web }
spec:
  replicas: 2
  selector: { matchLabels: { app: web } }
  template:
    metadata: { labels: { app: web } }
    spec:
      containers:
        - name: nginx
          image: registry.shop.test/web:1.4.0
          ports: [{ containerPort: 8080 }]
          readinessProbe: { httpGet: { path: /health, port: 8080 } }
          lifecycle: { preStop: { exec: { command: ["sh", "-c", "sleep 5 && nginx -s quit"] } } }
          resources: { requests: { cpu: 50m, memory: 32Mi }, limits: { memory: 128Mi } }
          volumeMounts: [{ name: conf, mountPath: /etc/nginx/conf.d }]
      volumes: [{ name: conf, configMap: { name: web-nginx } }]
```

- **Зміна ConfigMap** не перезавантажує nginx. Kustomize і Helm додають хеш у назву або анотацію, і Pod створюються заново ([[09 ConfigMap і Secret]]).
- **`sleep 5` перед зупинкою:** адресу Pod прибирають зі списку не миттєво; без паузи частина запитів потрапить у вже закритий сервер ([[08 Проби і охайне завершення]]).
- **`worker_processes auto`** бере ядра вузла. Задайте число або `NGINX_ENTRYPOINT_WORKER_PROCESSES_AUTOTUNE=1`.
- **DNS:** для `resolve` адреса — Service `kube-dns`, а імена повні: `api.shop.svc.cluster.local`. Nginx не читає `search` із `/etc/resolv.conf`.
- Перед звичайним Service `resolve` не потрібен: його адреса стала, а балансує вже кластер.

### Nginx на вході кластера

| Проєкт | Стан |
|---|---|
| `ingress-nginx` (спільнота Kubernetes) | підтримку припинено 2026 року; для нового не брати |
| `nginx-ingress` (F5) | розвивається, власні ресурси |
| NGINX Gateway Fabric (F5) | Gateway API, рекомендований напрям |

Назви перших двох майже однакові, а анотації різні: `nginx.ingress.kubernetes.io/…` проти `nginx.org/…`. Приклади з інтернету легко переплутати. Самі правила описано в [[11 Ingress і Gateway API]].

**Чи потрібен nginx у Pod застосунку?** Для Node, Go, Java зазвичай ні: вхід кластера вже робить TLS, буфери й тайм-аути. Для PHP-FPM — так, поруч у тому ж Pod, бо FastCGI не HTTP. Для статики — так, або сховище з CDN.

## 7. Кілька способів думати

- **Незмінний образ.** Конфігурація, перевірена під час збирання, — така сама частина випуску, як код.
- **Хто за що відповідає.** Оркестратор: запуск, адреси, кількість. Nginx: HTTP. Якщо nginx у контейнері перезапускає застосунок чи стежить за процесами, щось пішло не так.
- **Імена замість адрес.** Адреса контейнера живе хвилини, ім'я — роки. Питання завжди одне: коли nginx питає DNS удруге?

## 8. Передбачте

1. `proxy_pass http://localhost:3000;` у контейнері nginx, застосунок в іншому контейнері.

   *Міркування:* `localhost` — сам контейнер nginx. 502. Потрібне ім'я сервісу.

2. `api` ще не запущено, у конфігурації `proxy_pass http://api:3000;`.

   *Міркування:* `host not found in upstream "api"`, nginx не стартує. З `resolve` і `zone` — стартує.

3. У шаблоні `proxy_set_header Host $host;`, а в оточенні `host=db`.

   *Міркування:* `envsubst` підставить `db`. Допоможе фільтр.

## 9. Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `localhost` до іншого контейнера | 502 | ім'я сервісу |
| `nginx:latest` | несподівана нова версія | точний тег |
| Монтування одного файлу | зміни не видно | тека |
| Немає `resolve` | 502 після перестворення | `resolver` і `resolve` |
| `CMD service nginx start` | контейнер одразу завершується | команда з образу |

## 10. Задачі

**Рівень 1**

1. Куди класти файли сайту в офіційному образі?
2. Навіщо `daemon off;`?
3. Як підставити змінну оточення?
4. Чому `localhost` не веде до сусіднього контейнера?
5. Яка адреса DNS усередині мереж Docker?

**Рівень 2**

6. Навіщо `RUN nginx -t` у Dockerfile?
7. Чому `$host` не зник після `envsubst`?
8. Змінили ConfigMap, а сайт старий. Чому і що робити?
9. Зробіть контейнер із кореневою системою лише для читання.
10. Навіщо пауза у `preStop`?

**Рівень 3**

11. Compose: після `up -d --force-recreate api` сайт віддає 502. Два виправлення.
12. Сервер із 96 ядрами, ліміт контейнера 1 ядро. Що відбувається і як виправити?
13. Фронтенду потрібна адреса API, різна для кожного середовища, а образ один. Як?
14. Чому в Kubernetes nginx не знаходить `http://api:3000` через `resolver`, хоча `curl` з того ж Pod знаходить?
15. Коли nginx у Pod разом із застосунком виправданий?

## Відповіді

1. `/usr/share/nginx/html` або у власний `root`.
2. Головний процес контейнера має лишатися на передньому плані.
3. Файл `.template` у `/etc/nginx/templates`.
4. Кожен контейнер має власну мережу; `localhost` — він сам.
5. `127.0.0.11`.
6. Помилка зупинить збирання, а не розгортання.
7. Скрипт підставляє лише змінні, визначені в оточенні.
8. Nginx не стежить за файлами. `reload` або нові Pod через хеш конфігурації.
9. `read_only: true` і `tmpfs` для `/var/cache/nginx`, `/run`; або образ `unprivileged` із `/tmp`.
10. Поки адреса Pod зникає зі списків, сервер мусить ще приймати запити.
11. `resolver 127.0.0.11` із `resolve`; або `docker compose exec web nginx -s reload` після кожного перестворення.
12. 96 процесів ділять одне ядро: зайва пам'ять і перемикання. `worker_processes 1` або автоналаштування образу.
13. Відносна адреса `/api/` і проксі в nginx; або файл `config.js`, що створюється з шаблону під час старту.
14. `resolver` не використовує `search`-домени: потрібне повне ім'я `api.NAMESPACE.svc.cluster.local`.
15. PHP-FPM; спільна статика; потрібна власна обробка (кеш, підписані посилання), якої немає на вході.
