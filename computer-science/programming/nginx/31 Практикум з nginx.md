# Практикум з nginx

Читати про помилки й знаходити їх — різні вміння. Тут дванадцять поломок, які справді трапляються. Спершу подивіться на конфігурацію й симптом, запишіть здогад і перевірку, і лише тоді переходьте до розбору.

Пов'язані нотатки: [[28 Налагодження nginx]], [[29 Повна конфігурація сайту]], [[30 Співбесіда з nginx]], [[Nginx — зміст]].

---

## 1. Підготовка

Потрібні контейнер із нотатки [[01 Що таке nginx]] і застосунок `app.mjs` на порту 3000, який відповідає назвою, методом і адресою.

Порядок для кожної поломки: **симптом → здогад → перевірка → виправлення → доказ.** Без доказу виправлення не вважається.

## 2. Поломки

### Поломка 1. Застосунок отримує дивні адреси

`/etc/nginx/conf.d/p1.conf`:

```nginx
server {
    listen 8101;
    location /api { proxy_pass http://127.0.0.1:3000/; }
}
```

```bash
nginx -t -q && nginx -s reload
curl -s http://127.0.0.1:8101/api/users
curl -s http://127.0.0.1:8101/apiary
```

```text
app: GET //users
app: GET /ary
```

### Поломка 2. На частині сторінок зник захист

`/etc/nginx/conf.d/p2.conf`:

```nginx
server {
    listen 8102;
    root /var/www/shop;
    add_header X-Content-Type-Options nosniff;
    add_header Content-Security-Policy "default-src 'self'";

    location /assets/ { add_header Cache-Control "public, max-age=31536000, immutable"; }
}
```

```bash
nginx -t -q && nginx -s reload
for p in / /assets/app.js /none; do echo "$p: $(curl -s -D - -o /dev/null http://127.0.0.1:8102$p | grep -ciE 'nosniff|security-policy')"; done
```

```text
/: 2
/assets/app.js: 0
/none: 0
```

Заголовків має бути два всюди.

### Поломка 3. Білий екран після розгортання

`/etc/nginx/conf.d/p3.conf`:

```nginx
server {
    listen 8103;
    root /var/www/shop;
    location / { try_files $uri /index.html; }
}
```

У консолі браузера: `Failed to load module script: Expected a JavaScript module but the server responded with a MIME type of "text/html"`.

```bash
nginx -t -q && nginx -s reload
curl -s -o /dev/null -w '%{http_code} %{content_type}\n' http://127.0.0.1:8103/assets/app.old.js
```

```text
200 text/html
```

### Поломка 4. Чужий файл у відкритому доступі

`/etc/nginx/conf.d/p4.conf`:

```nginx
server {
    listen 8104;
    location /files { alias /srv/files/; }
}
```

```bash
nginx -t -q && nginx -s reload
curl -s http://127.0.0.1:8104/files/price.txt
curl -s --path-as-is http://127.0.0.1:8104/files../private/salary.txt
```

```text
price list
salary
```

### Поломка 5. Нескінченне перенаправлення

Перед nginx стоїть балансувальник: він завершує HTTPS і додає `X-Forwarded-Proto`.

`/etc/nginx/conf.d/p5.conf`:

```nginx
server {
    listen 8105;
    root /var/www/shop;
    if ($scheme = http) { return 301 https://shop.test$request_uri; }
}
```

```bash
nginx -t -q && nginx -s reload
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' -H 'X-Forwarded-Proto: https' http://127.0.0.1:8105/
```

```text
301 https://shop.test/
```

### Поломка 6. Пароль обійшли

`/etc/nginx/conf.d/p6.conf`:

```nginx
server {
    listen 8106;
    root /var/www/shop;

    location /admin/ {
        deny all;
        proxy_pass http://127.0.0.1:3000;
    }

    location ~ \.json$ {
        proxy_pass http://127.0.0.1:3000;
    }
}
```

```bash
nginx -t -q && nginx -s reload
for p in /admin/users /admin/users.json; do curl -s -o /dev/null -w "%{http_code} $p\n" http://127.0.0.1:8106$p; done
```

```text
403 /admin/users
200 /admin/users.json
```

### Поломка 7. Звіт обривається

`/etc/nginx/conf.d/p7.conf`:

```nginx
server {
    listen 8107;
    access_log /var/log/nginx/p7.log;
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_read_timeout 1s;
    }
}
```

```bash
nginx -t -q && nginx -s reload
curl -s -o /dev/null -w '%{http_code} %{time_total}s\n' http://127.0.0.1:8107/slow/1500
grep -a 8107 /var/log/nginx/error.log | tail -n 1 | cut -d' ' -f6- | cut -d, -f1
```

```text
504 1.002849s
upstream timed out (110: Connection timed out) while reading response header from upstream
```

### Поломка 8. Сторінка магазину сиплеться помилками

`/etc/nginx/conf.d/p8.conf`:

```nginx
limit_req_zone $binary_remote_addr zone=p8:1m rate=10r/s;

server {
    listen 8108;
    root /var/www/shop;
    limit_req zone=p8;
}
```

Сторінка завантажує дванадцять файлів водночас:

```bash
nginx -t -q && nginx -s reload
page() { seq 12 | xargs -P 12 -I{} curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8108/assets/app.js | sort | uniq -c; }
page
```

```text
      1 200
     11 503
```

### Поломка 9. Анна бачить дані Богдана

`/etc/nginx/conf.d/p9.conf`:

```nginx
proxy_cache_path /var/cache/nginx/p9 keys_zone=p9:1m;

server {
    listen 8109;
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_cache p9;
        proxy_cache_valid 200 1m;
        add_header X-Cache $upstream_cache_status;
    }
}
```

```bash
nginx -t -q && nginx -s reload
curl -s -b sid=bohdan http://127.0.0.1:8109/headers | grep cookie
curl -s -b sid=anna http://127.0.0.1:8109/headers | grep cookie
```

```text
  "cookie": "sid=bohdan"
  "cookie": "sid=bohdan"
```

### Поломка 10. Відкривається не той сайт

`/etc/nginx/conf.d/p10.conf`:

```nginx
server {
    listen 8110;
    server_name admin.shop.test;
    return 200 "admin panel\n";
}

server {
    listen 8110;
    server_name shop.test;
    return 200 "shop\n";
}
```

```bash
nginx -t -q && nginx -s reload
for h in shop.test www.shop.test 203.0.113.10; do printf '%-14s ' $h; curl -s -H "Host: $h" http://127.0.0.1:8110/; done
```

```text
shop.test      shop
www.shop.test  admin panel
203.0.113.10   admin panel
```

### Поломка 11. Змінили, а нічого не змінилося

`/etc/nginx/conf.d/p11.conf`:

```nginx
server {
    listen 8111;
    location / { return 200 "old\n"; }
}
```

```bash
nginx -t -q && nginx -s reload
sed -i 's/old/new/; s/8111;/8111/' /etc/nginx/conf.d/p11.conf
kill -HUP $(cat /run/nginx.pid); echo "exit $?"; sleep .4
curl -s http://127.0.0.1:8111/
```

```text
exit 0
old
```

Команда завершилася успішно, а відповідь стара.

### Поломка 12. Права

`/etc/nginx/conf.d/p12.conf`:


```nginx
server {
    listen 8112;
    root /root/site;
}
```

```bash
mkdir -p /root/site; echo hi > /root/site/index.html; chmod 700 /root; chmod 644 /root/site/index.html
nginx -t -q && nginx -s reload
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8112/index.html
ls -l /root/site/index.html | cut -d' ' -f1
```

```text
403
-rw-r--r--
```

Файл доступний на читання всім, а відповідь 403.

## 3. Розбір

### Розбір 1

Риска в `proxy_pass` замінила `/api` на `/`: `/api/users` → `//users`, а `/apiary` став `/ary`. Обидва боки мають закінчуватися однаково.

```bash
sed -i 's|location /api {|location /api/ {|' /etc/nginx/conf.d/p1.conf; nginx -t -q && nginx -s reload
curl -s http://127.0.0.1:8101/api/users
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8101/apiary
```

```text
app: GET /users
404
```

### Розбір 2

Дві причини. `add_header` у `location /assets/` замінив увесь список, а без `always` заголовків немає на 404.

```nginx
server {
    listen 8102;
    root /var/www/shop;
    add_header_inherit merge;
    add_header X-Content-Type-Options nosniff always;
    add_header Content-Security-Policy "default-src 'self'" always;

    location /assets/ { add_header Cache-Control "public, max-age=31536000, immutable"; }
}
```

```bash
nginx -t -q && nginx -s reload
for p in / /assets/app.js /none; do echo "$p: $(curl -s -D - -o /dev/null http://127.0.0.1:8102$p | grep -ciE 'nosniff|security-policy')"; done
```

```text
/: 2
/assets/app.js: 2
/none: 2
```

### Розбір 3

Старий `index.html` у браузері просить файл із попередньої збірки. Його немає, `try_files` віддає HTML з кодом 200. Потрібні чесна 404 для `/assets/`, `no-cache` для `index.html` і збереження попередніх файлів під час розгортання.

```bash
sed -i 's|    location / {|    location /assets/ { try_files $uri =404; }\n&|' /etc/nginx/conf.d/p3.conf; nginx -t -q && nginx -s reload
curl -s -o /dev/null -w '%{http_code} %{content_type}\n' http://127.0.0.1:8103/assets/app.old.js
curl -s http://127.0.0.1:8103/orders/7
```

```text
404 text/html
<h1>Shop</h1>
```

### Розбір 4

`/files` збігається з початком `/files../private/…`, решта `../private/…` додається до `/srv/files/`. Риска в `location` закриває дірку.

```bash
sed -i 's|location /files {|location /files/ {|' /etc/nginx/conf.d/p4.conf; nginx -t -q && nginx -s reload
curl -s http://127.0.0.1:8104/files/price.txt
curl -s -o /dev/null -w '%{http_code}\n' --path-as-is http://127.0.0.1:8104/files../private/salary.txt
```

```text
price list
404
```

### Розбір 5

Для nginx запит завжди HTTP: шифрування зняв балансувальник. Дивитися треба на `X-Forwarded-Proto`.

```bash
sed -i 's|(\$scheme = http)|($http_x_forwarded_proto = http)|' /etc/nginx/conf.d/p5.conf; nginx -t -q && nginx -s reload
for s in https http; do curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' -H "X-Forwarded-Proto: $s" http://127.0.0.1:8105/; done
```

```text
200
301 https://shop.test/
```

### Розбір 6

Вираз `\.json$` переміг префікс `/admin/`, а `deny` лишився в невикористаному блоці. `^~` забороняє перевіряти вирази.

```bash
sed -i 's|location /admin/|location ^~ /admin/|' /etc/nginx/conf.d/p6.conf; nginx -t -q && nginx -s reload
for p in /admin/users /admin/users.json; do curl -s -o /dev/null -w "%{http_code} $p\n" http://127.0.0.1:8106$p; done
```

```text
403 /admin/users
403 /admin/users.json
```

### Розбір 7

Звіт рахується 1,5 с, а тайм-аут — 1 с. Збільшують лише для цієї адреси, щоб решта й далі падала швидко. Звіт на хвилини переносять у чергу завдань.

```bash
sed -i 's|    location / {|    location /slow/ { proxy_pass http://127.0.0.1:3000; proxy_read_timeout 10s; }\n&|' /etc/nginx/conf.d/p7.conf; nginx -t -q && nginx -s reload
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8107/slow/1500
```

```text
200
```

### Розбір 8

Без `burst` дозволено один запит на 100 мс, а браузер надсилає дванадцять. Статику взагалі виводять з-під ліміту, а для решти дають запас.

```bash
sed -i 's|limit_req zone=p8;|limit_req zone=p8 burst=20 nodelay;|' /etc/nginx/conf.d/p8.conf; nginx -t -q && nginx -s reload; sleep .3
page
```

```text
     12 200
```

### Розбір 9

Ключ кешу не враховує cookie. Особисті відповіді не читають із кешу (`bypass`) і не кладуть у нього (`no_cache`).

```nginx
proxy_cache_path /var/cache/nginx/p9new keys_zone=p9new:1m;

server {
    listen 8109;
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_cache p9new;
        proxy_cache_valid 200 1m;
        proxy_cache_bypass $cookie_sid;
        proxy_no_cache $cookie_sid;
        add_header X-Cache $upstream_cache_status;
    }
}
```

```bash
nginx -t -q && nginx -s reload
for u in bohdan anna; do curl -s -b sid=$u http://127.0.0.1:8109/headers | grep cookie; done
```

```text
  "cookie": "sid=bohdan"
  "cookie": "sid=anna"
```

Не забудьте очистити старий кеш: чужі відповіді вже лежать на диску. Тут для цього взято нову теку й зону.

### Розбір 10

Без `default_server` відповідає перший блок. Невідомі імена й `www` отримали адмінку.

```bash
cat > /etc/nginx/conf.d/p10.conf <<'X'
server { listen 8110 default_server; return 444; }
server { listen 8110; server_name admin.shop.test; return 200 "admin panel\n"; }
server { listen 8110; server_name shop.test www.shop.test; return 200 "shop\n"; }
X
nginx -t -q && nginx -s reload
for h in shop.test www.shop.test 203.0.113.10; do printf '%-14s ' $h; curl -s -H "Host: $h" http://127.0.0.1:8110/ 2>/dev/null || echo closed; done
```

```text
shop.test      shop
www.shop.test  shop
203.0.113.10   closed
```

### Розбір 11

Під час редагування зникла крапка з комою. Сигнал доставлено, тому код 0, але головний процес відхилив нову конфігурацію й лишив стару. Слід є лише в `error.log`:

```bash
grep -a emerg /var/log/nginx/error.log | tail -n 1 | cut -d' ' -f3,6-
```

```text
[emerg] "listen" is not terminated by ";" in /etc/nginx/conf.d/p11.conf:3
```

З повернутою крапкою з комою й новим `reload`:

```bash
curl -s http://127.0.0.1:8111/
```

```text
new
```

Тому завжди `nginx -t && nginx -s reload`.

### Розбір 12

Щоб дістатися файлу, потрібне право `x` на **кожну** теку шляху, а `/root` закрито.

```bash
namei -m /root/site/index.html
grep -a 8112 /var/log/nginx/error.log | tail -n 1 | grep -o '([0-9]*: [A-Za-z ]*)'
mkdir -p /var/www/site; cp /root/site/index.html /var/www/site/
sed -i 's|/root/site|/var/www/site|' /etc/nginx/conf.d/p12.conf; nginx -t -q && nginx -s reload
curl -s http://127.0.0.1:8112/index.html
```

```text
f: /root/site/index.html
 drwxr-xr-x /
 drwx------ root
 drwxr-xr-x site
 -rw-r--r-- index.html
(13: Permission denied)
hi
```

Правильно перенести сайт, а не відкривати `/root`.

## 4. Кілька способів думати

- **Лікар.** Симптом «болить голова» має десятки причин. Код 502 чи 404 — симптом, рядок журналу — аналіз.
- **Дослідник.** Кожен здогад має перевірку, яка може його спростувати. «Може, мережа?» — `curl` із самого сервера відповість за секунду.
- **Сортувальник.** Поломки 1, 4 і 6 — вибір `location`; 2 і 9 — успадкування та ключі; 5 і 7 — межа між двома з'єднаннями; 10–12 — середовище.

### Ключовий приклад: одна поломка, три дороги

Поломка 6, сторінка `/admin/users.json` відкрита:

1. **Від правил.** Префікс знайдено, але без `^~` nginx продовжує з виразами. `\.json$` збігся.
2. **Від спостереження.** Додати `add_header X-Loc admin always;` та `X-Loc json always;` і подивитися, який прийшов.
3. **Від журналу.** `nginx-debug` напише `test location: ~ "\.json$"` і `using configuration "\.json$"`.

**Урок:** перша дорога найшвидша, коли знаєш правила; друга працює завжди; третя — коли перші дві суперечать одна одній.

## 5. Передбачте

1. У поломці 2 прибрали лише `Cache-Control`.

   *Міркування:* на `/assets/` заголовки повернуться, на 404 їх і далі не буде: немає `always`.

2. У поломці 5 написали `if ($http_x_forwarded_proto != https)`.

   *Міркування:* запити без заголовка, наприклад перевірка балансувальника, теж отримають 301. Для перевірок потрібен виняток.

3. У поломці 9 додали лише `proxy_cache_bypass`.

   *Міркування:* відповідь Анни не візьметься з кешу, але **запишеться** в нього, і її отримає гість.

## 6. Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Правити до перевірки здогаду | нова поломка поверх старої | спершу доказ |
| Кілька змін за раз | невідомо, що спрацювало | по одній |
| Немає перевірки після | «ніби працює» | той самий `curl`, що показав симптом |
| Лагодити на сервері без Git | зникне після розгортання | зміна в сховищі |

## 7. Проєкти

**Проєкт 1. Особистий сайт.** Статика, HTTPS через Let's Encrypt, HTTP/2, стиснення, кеш на рік для файлів із хешем.
Готово, коли: SSL Labs дає A або вище; `curl -I` показує захисні заголовки на 200 і 404; поновлення перевірено через `--dry-run`.

**Проєкт 2. SPA з API в Compose.** Nginx, дві копії застосунку, PostgreSQL. Шаблон зі змінними, `resolve`, ліміт на вхід.
Готово, коли: `docker compose up -d --force-recreate api` не дає жодного 502 під `wrk`; база не має відкритого порту; `check.sh` проходить.

**Проєкт 3. Спостережуваний вхід.** Журнал JSON, `$request_id` до застосунку, мікрокеш, звіт `jq` з p95 і часткою кешу.
Готово, коли: за номером запиту знаходите його в обох журналах; з навмисною паузою в застосунку звіт показує винного; після зупинки застосунку каталог далі відкривається.

## 8. Задачі

**Рівень 1**

1. З чого починати, побачивши 502?
2. Чим `curl` кращий за браузер для перевірки?
3. Чому код 0 від `kill -HUP` не означає успіху?
4. Яке право потрібне на теки шляху?
5. Що зробити одразу після виправлення?

**Рівень 2**

6. `/shop` працює, `/shop/` дає 404. Блок `location = /shop`. Чому?
7. CSS завантажено, але сторінка без стилів, тип `text/plain`. Причина?
8. Після ввімкнення gzip у відповіді зник `Content-Length`. Чи це поломка?
9. POST на `/api` перетворюється на GET `/api/`. Чому?
10. Файл 3 МБ не завантажується: 413, хоча в `http` стоїть `client_max_body_size 10m`. Де шукати?

**Рівень 3**

11. 502 з'являються лише в перші секунди після розгортання застосунку. Два виправлення.
12. На одному з трьох серверів стара версія сайту. Як знайти його ззовні?
13. Сайт працює через IPv4, а в частини людей — тайм-аут. Гіпотеза?
14. Складіть власну поломку з двох шарів, де виправлення першого показує другий.
15. Запишіть звіт про аварію з поломки 9: що сталося, наслідки, дії.

## Відповіді

1. З `error.log`: адреса й причина відмови.
2. Немає кешу, розширень і прихованих перенаправлень; видно кожен заголовок.
3. Код каже лише, що сигнал доставлено. Конфігурацію могли відхилити.
4. `x`.
5. Повторити ту саму перевірку, що показувала симптом.
6. `=` вимагає повного збігу. Додати `location /shop/`.
7. Немає `include mime.types` або він перекритий власним `types`.
8. Ні: довжина після стиснення наперед невідома, тіло йде частинами.
9. `location /api/` перенаправляє `/api` кодом 301, і браузер повторює запит методом GET. Звертатися до `/api/` або окремий `location = /api`.
10. Менше значення в `server` чи `location`, або обмежує інший проксі чи CDN перед nginx, або сам застосунок. `nginx -T | grep client_max_body_size`.
11. М'яке завершення застосунку й готовність до старту нового перед зупинкою старого; `proxy_next_upstream` і кілька копій.
12. Запитати кожен напряму: `curl --resolve shop.test:443:АДРЕСА`, порівняти `ETag`, або тимчасовий заголовок із `$hostname`.
13. Є запис AAAA, а nginx не слухає `[::]:443` або фаєрвол закриває IPv6. Перевірити `curl -6`.
14. Наприклад: неправильний порт у `proxy_pass` (502), а після виправлення — зайва риска (404 від застосунку).
15. Кеш ввімкнено без винятку для сесій; N користувачів могли побачити чужі дані за проміжок часу; кеш вимкнено й очищено, додано `bypass` і `no_cache`, сесії скинуто, постраждалих повідомлено, у `check.sh` додано перевірку двох користувачів.
