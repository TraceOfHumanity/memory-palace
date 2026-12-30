# Налагодження nginx

Сайт не працює, і варіантів десятки. Ті, хто лагодить швидко, не знають більше фокусів, а йдуть одним маршрутом: з'ясовують, де саме обривається шлях запиту, і лише тоді змінюють конфігурацію.

Пов'язані нотатки: [[20 Журнали nginx]], [[10 Буфери, тайм-аути й великі запити]], [[17 HTTPS і TLS у nginx]], [[31 Практикум з nginx]], [[Nginx — зміст]].

---

## 1. Маршрут

```text
1. DNS          dig +short shop.test                 та сама адреса?
2. порт         curl -v / nc -zv host 443            з'єднується?
3. TLS          openssl s_client -connect …          сертифікат той?
4. server       nginx -T | grep server_name          той блок?
5. location     add_header X-Debug …                 те правило?
6. дія          error.log                            який шлях / який застосунок?
7. застосунок   curl http://127.0.0.1:3000/          відповідає сам?
```

Кожен крок ділить систему навпіл. Якщо крок 7 працює, а крок 4 ні, винен nginx, а не код.

### Ключовий приклад: «сайт не відкривається»

`/etc/nginx/conf.d/shop.conf`:

```nginx
server {
    listen 80;
    server_name shop.test;
    root /var/www/shop;

    location / {
        try_files $uri $uri/ =404;
    }

    location /api {
        proxy_pass http://127.0.0.1:3001/;
    }
}
```

```bash
mkdir -p /var/www/shop; echo '<h1>Shop</h1>' > /var/www/shop/index.html
node app.mjs 3000 app > /dev/null & sleep .5
nginx -t -q && nginx -s reload
code() { curl -s -o /dev/null -w "%{http_code} from %{remote_ip}:%{remote_port}  $1\n" "http://shop.test$1"; }
code /; code /api/users
echo '--- error.log'; tail -n 1 /var/log/nginx/error.log | cut -d' ' -f6- | cut -d, -f1
echo '--- app itself'; curl -s http://127.0.0.1:3000/users
echo '--- who listens'; ss -ltn | awk 'NR>1{print $4}' | sort -u
```

```text
200 from 127.0.0.1:80  /
502 from 127.0.0.1:80  /api/users
--- error.log
connect() failed (111: Connection refused) while connecting to upstream
--- app itself
app: GET /users
--- who listens
*:3000
0.0.0.0:80
```

1. **За симптомом.** Головна працює, отже DNS, порт і `server` справні. 502 — застосунок недоступний.
2. **За журналом.** `error.log` називає адресу, до якої стукав nginx: порт 3001.
3. **За станом.** `ss` показує, що Node слухає 3000. Числа не збігаються, причину знайдено.

**Урок:** 502 на `/api` і 200 на `/` за секунду скоротили сім кроків до одного. Спершу порівняйте те, що працює, з тим, що ні.

```bash
sed -i 's|3001/|3000/|' /etc/nginx/conf.d/shop.conf; nginx -t -q && nginx -s reload
curl -s http://shop.test/api/users
```

```text
app: GET //users
```

502 зникло, але з'явилася друга помилка: `//users` замість `/users` (риска, [[09 Зворотний проксі в nginx]]). Поломки часто лежать шарами.

## 2. Коди: хто винен

| Код | Значення | Перше, що перевірити |
|---|---|---|
| 301/302 по колу | перенаправлення самі на себе | `$scheme` за проксі, `X-Forwarded-Proto` |
| 400 | зіпсований запит | HTTP на порт HTTPS, завеликі cookie |
| 403 | немає index, права, `deny` | `error.log` назве причину |
| 404 | немає файлу або маршруту | шлях в `error.log`; порожньо — відповів застосунок |
| 405 | POST на статичний файл | `location` не той |
| 413 | велике тіло | `client_max_body_size` |
| 414, 431 | довга адреса, заголовки | `large_client_header_buffers` |
| 429, 503 | обмеження | `limiting requests` у журналі |
| 499 | клієнт пішов | повільно |
| 500 | цикл перенаправлень, помилка застосунку | `error.log`; порожньо — застосунок |
| 502 | застосунок недоступний або зламав відповідь | `ss -ltnp`, журнал застосунку |
| 504 | застосунок мовчить | `urt`, база |

**Чия це відповідь?** Сторінка помилки nginx закінчується рядком `nginx` і має розмір близько 150 байтів. JSON або інший вигляд — відповів застосунок. У журналі `us` порожній (`-`) — вирішив сам nginx.

## 3. Повідомлення журналу

| Рядок | Причина | Дія |
|---|---|---|
| `connect() failed (111: Connection refused)` | ніхто не слухає порт | запустити, виправити порт |
| `connect() failed (113: No route to host)` | мережа, фаєрвол | правила, маршрут |
| `connect() to unix:… (13: Permission denied)` | права сокета або SELinux | власник, `setsebool -P httpd_can_network_connect 1` |
| `upstream prematurely closed connection` | застосунок упав або закрив з'єднання | його журнал, `keepAliveTimeout` |
| `upstream timed out (110…) while connecting` | пакети губляться | фаєрвол |
| `upstream timed out (110…) while reading` | повільний застосунок | профіль, база |
| `upstream sent too big header` | великі cookie | `proxy_buffer_size` |
| `no live upstreams` | вилучено всіх | журнал кілька секунд раніше |
| `host not found in upstream` | немає DNS під час запуску | `resolve`, порядок запуску |
| `open() … (2: No such file…)` | немає файлу | звірити шлях |
| `open() … (13: Permission denied)` | права | `namei -m` |
| `directory index of … is forbidden` | немає index | `index`, `try_files` |
| `rewrite or internal redirection cycle` | цикл | `try_files` без наявного файлу |
| `bind() … (98: Address already in use)` | порт зайнято | `ss -ltnp` |
| `bind() … (13: Permission denied)` | порт < 1024 без root | root або `setcap` |
| `a client request body is buffered to a temporary file` | лише попередження | нічого |
| `SSL_do_handshake() failed` | протокол, ім'я | `openssl s_client` |

## 4. Інструменти

```bash
curl -v https://shop.test/
curl -sI https://shop.test/
curl --resolve shop.test:443:203.0.113.10 https://shop.test/
curl -s -o /dev/null -w 'dns %{time_namelookup} tcp %{time_connect} tls %{time_appconnect} first %{time_starttransfer} total %{time_total}\n' https://shop.test/
```

```bash
curl -s -o /dev/null -w 'dns %{time_namelookup} tcp %{time_connect} first %{time_starttransfer} total %{time_total}\n' http://shop.test/api/x
```

```text
dns 0.000196 tcp 0.000251 first 0.001287 total 0.001357
```

Значення наростають: різниця між сусідніми показує, скільки тривав крок. Велика `first − tls` — думає сервер, велика `total − first` — довго передається.

**Яка конфігурація діє.** Файл міг не завантажитися, бути перекритим або зміненим після `reload`:

```bash
nginx -T 2>/dev/null | grep -nE '^\s*(server_name|listen|location|proxy_pass)' | head
```

```text
138:    listen 80;
139:    server_name shop.test;
142:    location / {
146:    location /api {
147:        proxy_pass http://127.0.0.1:3000/;
```

**Хто відповів.** Тимчасово:

```nginx
add_header X-Debug "$server_name|$uri|$upstream_addr" always;
```

**Останній засіб — журнал налагодження:**

```bash
nginx -s quit; sleep .5
cp /etc/nginx/nginx.conf /tmp/debug.conf
sed -i 's|^error_log.*|error_log /tmp/debug.log debug;|' /tmp/debug.conf
nginx-debug -c /tmp/debug.conf; sleep .4
curl -s -o /dev/null http://shop.test/about/
grep -aE 'test location|using config|try files|http script var|trying to use' /tmp/debug.log | sed 's/.*\*[0-9]* //' | uniq
```

```text
test location: "/"
test location: "api"
using configuration "/"
try files handler
http script var: "/about/"
trying to use file: "/about/" "/var/www/shop/about/"
http script var: "/about/"
trying to use dir: "/about/" "/var/www/shop/about/"
trying to use file: "=404" "/var/www/shop=404"
```

Видно кожне порівняння `location` і кожну перевірку `try_files`.

**Нижче nginx:** `strace -f -p PID -e trace=openat,connect` покаже, які файли й адреси він пробує; `tcpdump -ni any port 3000 -A` — що йде до застосунку.

## 5. Випадкові помилки

Помилка раз на сотню запитів важча за постійну. Питання, що звужують коло:

- Завжди той самий сервер? (`$upstream_addr` у журналі.)
- Завжди той самий час доби? (Резервні копії, ротація.)
- Після паузи? (`keepAliveTimeout` застосунку коротший за nginx.)
- Під навантаженням? (`worker_connections`, порти, пул бази.)
- Після `reload` чи розгортання? (Застосунок не завершується м'яко.)
- Лише в частини клієнтів? (IPv6, старий кеш, великі cookie.)

```bash
jq -r 'select(.status>=500)|[.time[0:16],.upstream,.status]|@tsv' shop.json | sort | uniq -c
```

## 6. Кілька способів думати

- **Двійковий пошук.** Сім ланок — три запитання. Починайте з середини: `curl` на застосунок із самого сервера.
- **Різниця.** Працює тут і не працює там. Випишіть, що відрізняється: ім'я, порт, метод, заголовок, клієнт. Прибирайте по одному.
- **Журнал — свідок, код — чутка.** «Зламалося» — чутка. `connect() failed (111)` до `127.0.0.1:3001` — факт.

## 7. Передбачте

1. `curl` на сервері працює, у браузері тайм-аут.

   *Міркування:* фаєрвол або група безпеки хмари, чи nginx слухає лише `127.0.0.1`.

2. Конфігурацію виправлено, `reload` виконано, у Chrome усе по-старому, у `curl` нове.

   *Міркування:* кеш браузера, часто збережене перенаправлення 301. Перевірити в приватному вікні.

3. 502 лише на великих сторінках.

   *Міркування:* `too big header` або тимчасова тека без прав чи місця: `error.log` скаже, що саме.

## 8. Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Змінювати кілька речей одразу | невідомо, що допомогло | по одній |
| Збільшувати тайм-аути від 504 | причина лишається | знайти, що повільне |
| `chmod 777`, `setenforce 0` | дірка замість ремонту | точні права |
| Дивитися в браузер, а не в журнал | кеш вводить в оману | `curl`, `error.log` |
| Перезапускати, не зберігши стану | сліди зникли | спершу журнал, `ss`, `ps` |

## 9. Після аварії

Запишіть коротко: що бачили користувачі, коли почалося й закінчилося, причина, як знайшли, що зробити, щоб не повторилося або знайшлося швидше. Без пошуку винних: якщо людина змогла покласти сайт однією правкою, бракувало перевірки.

## 10. Задачі

**Рівень 1**

1. Чим 502 відрізняється від 504?
2. Де шукати шлях, який nginx пробував відкрити?
3. Як побачити всю чинну конфігурацію?
4. Чим з'ясувати, хто слухає порт?
5. Що означає 499?

**Рівень 2**

6. 403 на головній сторінці. Дві причини і як розрізнити?
7. Як перевірити новий сервер до зміни DNS?
8. `total` 4 с, `first` 0,1 с. Де проблема?
9. `Too many redirects` за Cloudflare. Чому?
10. Як зрозуміти, що 404 прислав застосунок, а не nginx?

**Рівень 3**

11. Раз на кілька хвилин 502 `Connection reset by peer`, навантаження мале. Гіпотеза й перевірка?
12. На RHEL застосунок працює, порт правильний, а в журналі `(13: Permission denied) while connecting to upstream`. Чому?
13. Після розгортання частина людей бачить старий сайт. Перелічіть місця, де він може зберігатися.
14. `nginx -t` добрий, `reload` мовчить, зміни не діють. Чотири причини?
15. Опишіть перші п'ять хвилин, коли сайт віддає 502 усім.

## Відповіді

1. 502 — не вдалося отримати правильну відповідь, 504 — не дочекалися.
2. В `error.log`.
3. `nginx -T`.
4. `ss -ltnp`.
5. Клієнт закрив з'єднання раніше за відповідь.
6. Немає index (`directory index … is forbidden`) або права (`Permission denied`): різні рядки в журналі.
7. `curl --resolve shop.test:443:НОВА_АДРЕСА https://shop.test/`.
8. Передавання: великий обсяг або повільний канал.
9. Cloudflare ходить на сервер через HTTP, а той щоразу перенаправляє на HTTPS. Увімкнути режим Full (strict).
10. У журналі є `upstream_status`, вигляд сторінки інший, `error.log` порожній.
11. Застосунок закриває вільні з'єднання раніше за nginx. Порівняти `keepAliveTimeout` і `keepalive_timeout`, зробити перший довшим.
12. SELinux забороняє nginx мережеві з'єднання: `setsebool -P httpd_can_network_connect 1`.
13. Браузер, service worker, CDN, кеш nginx, інший сервер за балансувальником, старі робочі процеси.
14. Файл не підключено; запит обслуговує інший `server`; перемагає інший `location`; кеш браузера чи CDN. Ще: `reload` відхилено, `error.log`.
15. Чи працює застосунок (`ss`, `systemctl status`) → `error.log` nginx → журнал застосунку → що змінювали останнім → відкат. Паралельно повідомити команду.
