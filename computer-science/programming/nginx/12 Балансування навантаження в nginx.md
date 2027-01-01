# Балансування навантаження в nginx

Один процес застосунку має межу: він впаде, його треба оновлювати, йому бракує ядер. Кілька однакових копій знімають усі три проблеми, якщо хтось розподіляє між ними запити й помічає, коли одна з них не відповідає.

Пов'язані нотатки: [[09 Зворотний проксі в nginx]], [[25 TCP та UDP через nginx]], [[10 Service і DNS у кластері]], [[27 Стратегії розгортання]], [[Nginx — зміст]].

---

## 1. upstream

`/etc/nginx/conf.d/shop.conf`:

```nginx
upstream shop {
    zone shop 64k;
    server 127.0.0.1:3001;
    server 127.0.0.1:3002;
    server 127.0.0.1:3003;
}

server {
    listen 80;
    server_name shop.test;

    location / {
        proxy_pass http://shop;
    }
}
```

```bash
for i in 1 2 3; do node app.mjs 300$i app$i > /dev/null & done; sleep .7
nginx -t -q && nginx -s reload
for i in $(seq 6); do curl -s http://shop.test/; done
```

```text
app1: GET /
app2: GET /
app3: GET /
app1: GET /
app2: GET /
app3: GET /
```

`zone` тримає спільний стан групи для всіх робочих процесів: чия черга, хто не відповідає, скільки активних запитів. Без нього кожен процес рахує окремо, і розподіл виглядає нерівним. Пишіть `zone` завжди.

Застосунок до цього готують: сесії й файли не можна тримати в пам'яті чи на диску однієї копії. Їх виносять у Redis, базу, сховище.

## 2. Методи

Чому «двоє навмання» майже не поступається «найменше з'єднань» і коли достатньо рівня 4 — у [[17 CDN, проксі й балансування]]; тут — як це записати в nginx.

| Метод | Кого обирає | Коли |
|---|---|---|
| (типово) round robin | по черзі, з вагою | однакові сервери, короткі запити |
| `least_conn` | з найменшою кількістю активних | різна тривалість запитів, WebSocket |
| `least_time header` | найшвидший і найменш зайнятий (1.31.0) | сервери різної потужності |
| `random two least_conn` | кращий із двох випадкових | кілька nginx перед одними серверами |
| `hash $request_uri consistent` | за ключем | кеш на кожному сервері |
| `ip_hash` | за адресою клієнта | прив'язка без cookie |

### Ключовий приклад: одна копія сповільнилась

`uneven.mjs` — сервер, що відповідає за вказаний час:

```js
import http from 'node:http';

const [port, delay] = process.argv.slice(2).map(Number);

http.createServer((req, res) => {
  setTimeout(() => res.end(`${port}\n`), delay);
}).listen(port);
```

```nginx
upstream rr    { zone rr 64k;                server 127.0.0.1:4001; server 127.0.0.1:4002; }
upstream least { zone least 64k; least_conn; server 127.0.0.1:4001; server 127.0.0.1:4002; }

server {
    listen 81;
    access_log off;
    location /rr    { proxy_pass http://rr; }
    location /least { proxy_pass http://least; }
}
```

```bash
node uneven.mjs 4001 10 & node uneven.mjs 4002 200 & sleep .7
nginx -t -q && nginx -s reload
for m in rr least; do
  echo "--- $m"
  t0=$(date +%s%N)
  seq 200 | xargs -P 20 -I{} curl -s http://127.0.0.1:81/$m | sort | uniq -c
  echo "$(( ($(date +%s%N) - t0) / 1000000 )) ms"
done
```

```text
--- rr
    100 4001
    100 4002
1471 ms
--- least
    174 4001
     26 4002
792 ms
```

1. **За справедливістю.** Кругова черга дала порівну *запитів*, але не порівну *роботи*: половина клієнтів стояла за повільним сервером.
2. **За чергою.** `least_conn` дивиться, скільки запитів ще не завершено. Повільний накопичує їх і рідше отримує нові.
3. **За аналогією.** Дві каси: до однієї стає кожен другий покупець, незалежно від довжини черги. Або кожен іде до коротшої.

**Урок:** рівна кількість запитів — не рівне навантаження. Якщо тривалість різна, беріть `least_conn`.

`least_conn` має пастку: сервер, що миттєво віддає помилки 500, завжди найменш зайнятий і притягує трафік. Тому потрібні перевірки помилок із розділу 4.

## 3. Параметри server

| Параметр | Типово | Зміст |
|---|---|---|
| `weight=3` | 1 | утричі більше запитів |
| `max_fails=3` | 1 | скільки невдач допустити |
| `fail_timeout=10s` | 10s | за який час рахувати невдачі **і** на скільки вилучити |
| `max_conns=100` | 0 | межа одночасних з'єднань |
| `backup` | | лише коли решта недоступна |
| `down` | | вимкнено вручну |
| `drain` | | лише прив'язані клієнти, нових не брати (1.29.6) |
| `resolve` | | стежити за змінами DNS (1.27.3) |

```nginx
upstream weighted {
    zone weighted 64k;
    server 127.0.0.1:3001 weight=3;
    server 127.0.0.1:3002;
    server 127.0.0.1:3003 backup;
}

server {
    listen 82;
    location / { proxy_pass http://weighted; }
}
```

```bash
nginx -t -q && nginx -s reload
for i in $(seq 40); do curl -s http://127.0.0.1:82/; done | sort | uniq -c
```

```text
     30 app1: GET /
     10 app2: GET /
```

## 4. Коли сервер падає

Відкрита версія перевіряє сервери **пасивно**: дивиться на справжні запити. Окремих перевірок на `/health` немає (це NGINX Plus).

```bash
kill %2; sleep .3
for i in $(seq 9); do curl -s http://shop.test/; done | sort | uniq -c
grep -c 'connect() failed' /var/log/nginx/error.log
```

```text
      4 app1: GET /
      5 app3: GET /
1
```

Клієнти не побачили жодної помилки: nginx отримав відмову, спробував наступний сервер і на 10 с забув про зламаний. Через 10 с він ризикне одним запитом, і якщо сервер ожив — поверне його.

Що вважати невдачею й коли пробувати інший сервер, визначає `proxy_next_upstream`:

```nginx
proxy_next_upstream error timeout http_502 http_503;
proxy_next_upstream_tries 2;
proxy_next_upstream_timeout 5s;
proxy_connect_timeout 2s;
```

| Подія | Типово |
|---|---|
| `error`: не з'єднався, обрив | так |
| `timeout`: тайм-аут | так |
| `http_500`, `http_502`, `http_503`, `http_504`, `http_429` | ні, додають самі |
| `non_idempotent` | ні |

**Повтор і подвійна оплата.** Запит `POST /pay` дійшов, гроші списано, а відповідь загубилася. Повтор на іншому сервері спише їх удруге. Тому POST після відправлення nginx **не повторює**, доки ви не напишете `non_idempotent`. Не пишіть. Правильний захист від подвійних дій — ключ ідемпотентності в застосунку.

```bash
cat > /etc/nginx/conf.d/retry.conf <<'X'
upstream retry { zone retry 64k; server 127.0.0.1:3001; server 127.0.0.1:3003; }
server {
    listen 83;
    location / {
        proxy_pass http://retry;
        proxy_next_upstream error timeout http_503;
        add_header X-Tried $upstream_addr always;
        add_header X-Statuses $upstream_status always;
    }
}
X
nginx -t -q && nginx -s reload
for m in GET POST; do echo "--- $m"; curl -s -X $m -D - -o /dev/null http://127.0.0.1:83/status/503 | tr -d '\r' | grep -E 'HTTP|X-'; done
```

```text
--- GET
HTTP/1.1 503 Service Unavailable
X-Tried: 127.0.0.1:3001, 127.0.0.1:3003
X-Statuses: 503, 503
--- POST
HTTP/1.1 503 Service Unavailable
X-Tried: 127.0.0.1:3003
X-Statuses: 503
```

GET спробував обидва сервери, POST зупинився на першому. `$upstream_addr` і `$upstream_status` перелічують усі спроби через кому: безцінно в журналі.

**Лавина повторів.** Якщо сервери не справляються, повтори додають їм роботи. Обмежуйте `tries` і `timeout`.

Якщо вилучено всі сервери, nginx відповідає 502 і пише `no live upstreams while connecting to upstream`.

## 5. Липкі сесії

Іноді клієнт мусить потрапляти на той самий сервер. З версії 1.29.6 це є у відкритому nginx:

```nginx
upstream sticky_shop {
    zone sticky_shop 64k;
    server 127.0.0.1:3001 route=a;
    server 127.0.0.1:3003 route=b;
    sticky cookie srv path=/ httponly samesite=lax;
}

server {
    listen 84;
    location / { proxy_pass http://sticky_shop; }
}
```

```bash
nginx -t -q && nginx -s reload
curl -s -D - http://127.0.0.1:84/ | grep -iE 'set-cookie|app'
echo '--- without cookie'; for i in 1 2 3 4; do curl -s http://127.0.0.1:84/; done
echo '--- srv=b';          for i in 1 2 3 4; do curl -s -b srv=b http://127.0.0.1:84/; done
```

```text
Set-Cookie: srv=a; httponly; samesite=lax; path=/
app1: GET /
--- without cookie
app3: GET /
app1: GET /
app3: GET /
app1: GET /
--- srv=b
app3: GET /
app3: GET /
app3: GET /
app3: GET /
```

`ip_hash` старіший і гірший: за однією адресою можуть сидіти тисячі людей із мобільної мережі, а адреса клієнта змінюється під час переходу з Wi-Fi.

Липкість — милиця: після падіння сервера сесії зникають, навантаження нерівне. Краще зберігати сесії окремо.

## 6. Хешування й кеш

```nginx
upstream images {
    zone images 64k;
    hash $uri consistent;
    server 10.0.0.1:8080;
    server 10.0.0.2:8080;
    server 10.0.0.3:8080;
}
```

Однаковий файл завжди потрапляє на той самий сервер, тож не зберігається тричі. `consistent` важливий, коли серверів стає більше: перерозподіляється лише близько 1/n ключів, а без нього — майже всі.

```nginx
upstream h3  { hash $uri;            server 127.0.0.1:5001; server 127.0.0.1:5002; server 127.0.0.1:5003; }
upstream h4  { hash $uri;            server 127.0.0.1:5001; server 127.0.0.1:5002; server 127.0.0.1:5003; server 127.0.0.1:5004; }
upstream hc3 { hash $uri consistent; server 127.0.0.1:5001; server 127.0.0.1:5002; server 127.0.0.1:5003; }
upstream hc4 { hash $uri consistent; server 127.0.0.1:5001; server 127.0.0.1:5002; server 127.0.0.1:5003; server 127.0.0.1:5004; }

server {
    listen 85;
    access_log off;
    location ~ ^/(?<group>h3|h4|hc3|hc4)/ { rewrite ^/[^/]+(/.*)$ $1 break; proxy_pass http://$group; }
}
```

```bash
for p in 5001 5002 5003 5004; do node uneven.mjs $p 0 & done; sleep .7
nginx -t -q && nginx -s reload
owners() { seq 200 | sed "s|.*|http://127.0.0.1:85/$1/file&|" | xargs curl -s; }
for g in h hc; do
  owners ${g}3 > a; owners ${g}4 > b
  echo "$g: moved $(paste a b | awk '$1 != $2' | wc -l) of 200"
done
```

```text
h: moved 155 of 200
hc: moved 61 of 200
```

## 7. Оновлення без простою

**По черзі.** Позначити сервер `down`, `nginx -s reload`, дочекатися завершення запитів, оновити, повернути. Застосунок мусить завершуватися м'яко: за сигналом TERM не брати нових запитів і закінчити поточні.

**Синій і зелений.**

```nginx
upstream blue  { zone blue 64k;  server 127.0.0.1:3001; }
upstream green { zone green 64k; server 127.0.0.1:3101; }

map $http_x_release $release {
    default blue;
    green   green;
}

server {
    listen 80;
    location / { proxy_pass http://$release; }
}
```

Нову версію перевіряють заголовком, потім змінюють `default` і роблять `reload`. Відкат — той самий рядок назад.

**Канарка.** `split_clients "$cookie_uid" $release { 5% green; * blue; }` ([[08 Змінні, map і geo в nginx]]).

## 8. Кілька балансувальників

Один nginx перед трьома серверами сам стає єдиною точкою відмови. Виходи:

- балансувальник хмари (рівень 4) перед двома nginx;
- віртуальна IP-адреса, яку `keepalived` переносить на запасну машину;
- кілька записів DNS — найпростіше, але перемикання повільне й залежить від кешів.

## 9. Кілька способів думати

- **Диспетчер таксі.** Черга (`round robin`), найвільніший водій (`least_conn`), постійний водій (`sticky`), водій району (`hash`).
- **Теорія черг.** Час чекання різко зростає, коли завантаження наближається до 100 %. За трьох серверів падіння одного піднімає навантаження решти в півтора раза. Якщо було 70 %, стане 105 %. Тримайте запас: з трьох серверів кожен завантажений не більш як на 60 %.
- **Два рішення.** Кого обрати (метод) і кого не обирати (перевірка стану). Перше підвищує швидкість, друге — надійність, і друге важливіше.

## 10. Передбачте

1. У групі один сервер із `max_fails=1`. Він відмовив раз. Чи вилучать його?

   *Міркування:* ні. Для єдиного сервера ці параметри ігноруються.

2. `weight=2` і `weight=1`, 300 запитів.

   *Міркування:* 200 і 100, упереміш, а не спершу двісті, потім сто.

3. Сервер відповідає 500 на все. Чи побачить це nginx із типовими налаштуваннями?

   *Міркування:* ні, 500 — правильна відповідь HTTP. Потрібно `http_500` у `proxy_next_upstream`.

## 11. Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Немає `zone` | кожен процес рахує сам | `zone name 64k;` |
| Сесії в пам'яті застосунку | користувача «викидає» | Redis або `sticky` |
| `non_idempotent` | подвійні платежі | ключ ідемпотентності |
| `proxy_connect_timeout` 60 с | хвилина чекання на мертвий сервер | 2 с |
| Сервери завантажені на 80 % | падіння одного кладе решту | запас потужності |

## 12. Шпаргалка

```text
round robin / least_conn / least_time / random two / hash … consistent / ip_hash
max_fails=3 fail_timeout=10s          пасивна перевірка
proxy_next_upstream error timeout …   коли пробувати інший
$upstream_addr $upstream_status       усі спроби
no live upstreams                     вилучено всіх
```

## 13. Задачі

**Рівень 1**

1. Який метод діє без налаштувань?
2. Що робить `backup`?
3. Чим `least_conn` кращий для довгих запитів?
4. Скільки типово сервер вважається вилученим?
5. Навіщо `zone`?

**Рівень 2**

6. Два сервери: 8 ядер і 4 ядра. Як поділити?
7. Чому nginx не повторює POST?
8. Напишіть групу, де третій сервер вмикається лише в разі відмови двох.
9. Користувачі скаржаться, що їх «розлогінює». Причина й два виходи.
10. Що означає `$upstream_status` зі значенням `502, 200`?

**Рівень 3**

11. Чотири сервери завантажені на 70 %. Чи витримає система втрату одного? А двох?
12. Чому сервер, що миттєво віддає 500, небезпечний для `least_conn`?
13. Чому в `hash` без `consistent` додавання сервера обвалює кеш?
14. Опишіть випуск нової версії на 5 % користувачів із можливістю миттєвого відкату.
15. Кожні 10 с один запит триває на 2 с довше за решту. Чому?

## Відповіді

1. Зважений round robin.
2. Отримує запити лише коли основні недоступні.
3. Враховує, скільки запитів ще виконується.
4. 10 с після однієї невдачі.
5. Спільний стан групи для всіх робочих процесів.
6. `weight=2` і `weight=1`, або `least_time`.
7. Дія могла вже відбутися, повтор виконає її двічі.
8. `server a; server b; server c backup;`
9. Сесія в пам'яті одного сервера. Винести в Redis або ввімкнути `sticky`.
10. Перший сервер не відповів, другий відповів успішно: клієнт бачить 200.
11. Одного: 4 × 70 / 3 ≈ 93 % — на межі, черги вже довгі. Двох: 140 % — ні.
12. Він завжди «найвільніший», тому отримує найбільше запитів.
13. Сервер = хеш mod n; зі зміною n змінюється майже кожен результат.
14. `split_clients` за сталою cookie з 5 % на `green`; відкат — прибрати рядок і `reload`.
15. Один сервер недоступний. Щоразу після `fail_timeout` nginx пробує його знову й чекає `proxy_connect_timeout` 2 с.
