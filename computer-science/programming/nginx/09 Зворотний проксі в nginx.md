# Зворотний проксі в nginx

Застосунок на Node чи Python слухає порт 3000 і нічого не знає про HTTPS, стиснення й тисячі повільних клієнтів. Nginx стоїть попереду, приймає запит, передає його застосунку й повертає відповідь. Одна директива вмикає це, а решта нотатки — про те, що при цьому губиться і як цього не допустити.

Пов'язані нотатки: [[05 Location — вибір блоку]], [[10 Буфери, тайм-аути й великі запити]], [[12 Балансування навантаження в nginx]], [[17 CDN, проксі й балансування]], [[14 HTTP — повідомлення]], [[Nginx — зміст]].

---

## 1. Навчальний застосунок

Він потрібен і в наступних нотатках: повертає своє ім'я й адресу, яку отримав, уміє відповідати повільно, з потрібним кодом або частинами.

`app.mjs`:

```js
import http from 'node:http';

const [port = 3000, name = 'app'] = process.argv.slice(2);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://app');
  const [, action, value] = url.pathname.split('/');
  let size = 0;
  for await (const chunk of req) size += chunk.length;

  if (action === 'slow') await wait(Number(value));
  if (action === 'status') res.statusCode = Number(value);
  if (action === 'crash') process.exit(1);
  if (action === 'headers') return res.end(JSON.stringify(req.headers, null, 2) + '\n');
  if (action === 'time') return res.end(`${name} ${process.hrtime.bigint()}\n`);
  if (action === 'stream') {
    for (let i = 1; i <= 3; i += 1) {
      res.write(`part ${i}\n`);
      await wait(300);
    }
    return res.end();
  }
  res.end(`${name}: ${req.method} ${req.url}${size ? ` body=${size}` : ''}\n`);
});

server.keepAliveTimeout = 65_000;
server.listen(Number(port), () => console.log(`${name} on ${port}`));
process.on('SIGTERM', () => server.close(() => process.exit(0)));
```

```bash
node app.mjs 3000 app > /dev/null 2>&1 &
sleep .5
```

У контейнері `nginx:1.31` Node немає. Його ставлять через `apt-get install -y nodejs` або запускають застосунок в окремому контейнері ([[27 Nginx у Docker і Kubernetes]]).

## 2. Найпростіший проксі

`/etc/nginx/conf.d/shop.conf`:

```nginx
server {
    listen 80;
    server_name shop.test;

    location / {
        proxy_pass http://127.0.0.1:3000;
    }
}
```

```bash
nginx -t -q && nginx -s reload
curl -s 'http://shop.test/orders?page=2'
curl -s http://shop.test/headers
```

```text
app: GET /orders?page=2
{
  "host": "127.0.0.1:3000",
  "user-agent": "curl/8.14.1",
  "accept": "*/*"
}
```

Запит дійшов, але застосунок бачить `host: 127.0.0.1:3000`. Він не знає ні справжнього домену, ні адреси клієнта, ні того, чи був HTTPS. Для застосунку клієнт — це nginx.

## 3. Заголовки

| Заголовок | Значення | Навіщо застосунку |
|---|---|---|
| `Host` | `$host` | посилання, вибір сайту, cookie |
| `X-Real-IP` | `$remote_addr` | адреса клієнта |
| `X-Forwarded-For` | `$proxy_add_x_forwarded_for` | увесь ланцюг адрес |
| `X-Forwarded-Proto` | `$scheme` | чи був HTTPS: безпечні cookie, перенаправлення |
| `X-Request-ID` | `$request_id` | один номер у всіх журналах |

`/etc/nginx/snippets/proxy.conf`:

```nginx
proxy_set_header Host $host;
proxy_set_header X-Real-IP $remote_addr;
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
proxy_set_header X-Forwarded-Proto $scheme;
proxy_set_header X-Request-ID $request_id;
```

```bash
sed -i 's|proxy_pass http://127.0.0.1:3000;|proxy_pass http://127.0.0.1:3000;\n        include snippets/proxy.conf;|' /etc/nginx/conf.d/shop.conf
nginx -t -q && nginx -s reload
curl -s -H 'X-Forwarded-For: 1.2.3.4' http://shop.test/headers
```

```text
{
  "host": "shop.test",
  "x-real-ip": "127.0.0.1",
  "x-forwarded-for": "1.2.3.4, 127.0.0.1",
  "x-forwarded-proto": "http",
  "x-request-id": "957562f6542a9c901a69d31247de0bb3",
  "user-agent": "curl/8.14.1",
  "accept": "*/*"
}
```

**Кому вірити.** Клієнт сам надіслав `1.2.3.4`, і `$proxy_add_x_forwarded_for` дописав справжню адресу **праворуч**. Довіряти можна лише правому краю, який додав ваш nginx. Код, що бере перший елемент списку, легко обманути. Якщо nginx стоїть першим від інтернету, надійніше не доповнювати, а перезаписувати:

```nginx
proxy_set_header X-Forwarded-For $remote_addr;
```

Застосунок теж треба налаштувати: в Express це `app.set('trust proxy', 1)`, у Django — `SECURE_PROXY_SSL_HEADER`, в Uvicorn — `--proxy-headers`. Без цього він ігнорує заголовки або, гірше, вірить усім.

## 4. Коса риска в proxy_pass

Найвідоміша пастка nginx. Правило: **якщо після порту є хоч щось, навіть `/`, то частина адреси, що збіглася з `location`, замінюється цим**. Якщо немає нічого — адреса передається без змін.

### Ключовий приклад: шість варіантів

```nginx
server {
    listen 81;
    location /a/ { proxy_pass http://127.0.0.1:3000; }
    location /b/ { proxy_pass http://127.0.0.1:3000/; }
    location /c/ { proxy_pass http://127.0.0.1:3000/v1/; }
    location /d/ { proxy_pass http://127.0.0.1:3000/v1; }
    location /e  { proxy_pass http://127.0.0.1:3000/; }
    location ~ ^/f/(?<rest>.*)$ { proxy_pass http://127.0.0.1:3000/$rest$is_args$args; }
}
```

```bash
nginx -t -q && nginx -s reload
for p in a b c d e f; do printf '/%s/users?x=1 -> ' $p; curl -s "http://127.0.0.1:81/$p/users?x=1"; done
```

```text
/a/users?x=1 -> app: GET /a/users?x=1
/b/users?x=1 -> app: GET /users?x=1
/c/users?x=1 -> app: GET /v1/users?x=1
/d/users?x=1 -> app: GET /v1users?x=1
/e/users?x=1 -> app: GET //users?x=1
/f/users?x=1 -> app: GET /users?x=1
```

1. **Правило заміни.** У `/b/` частину `/b/` замінено на `/`. У `/d/` — на `/v1`, без риски, і слова склеїлися: `/v1users`.
2. **Арифметика рядків.** Результат = (шлях із `proxy_pass`) + (адреса без `location`). Для `/e`: `/` + `/users` = `//users`.
3. **Дві пари.** Безпечні лише поєднання «риска й риска» (`/b/` і `:3000/`) та «нічого не дописувати» (`/a/` і `:3000`).

**Урок:** риска в `proxy_pass` — не стиль, а команда «заміни префікс». Ставте риски з обох боків або з жодного.

Якщо в `proxy_pass` є змінна, заміни не відбувається: адресу складають повністю, як у `/f/`.

## 5. Відповідь застосунку

| Директива | Дія |
|---|---|
| `proxy_redirect` | виправляє `Location: http://127.0.0.1:3000/…` на зовнішню адресу; типово ввімкнено |
| `proxy_cookie_path /app/ /;` | змінює шлях у cookie |
| `proxy_cookie_flags ~ secure httponly samesite=lax;` | додає ознаки всім cookie |
| `proxy_hide_header X-Powered-By;` | прибирає заголовок |
| `proxy_intercept_errors on;` | замінює помилки застосунку на `error_page` |

```nginx
server {
    listen 82;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_intercept_errors on;
        error_page 500 502 503 504 = @oops;
    }

    location @oops {
        internal;
        default_type text/plain;
        return 503 "Come back in a minute\n";
    }
}
```

```bash
nginx -t -q && nginx -s reload
curl -s http://127.0.0.1:82/status/500; curl -s http://127.0.0.1:82/status/404
```

```text
Come back in a minute
app: GET /status/404
```

Для JSON API перехоплення зазвичай не вмикають: клієнтові потрібне тіло помилки.

## 6. Коли застосунку немає

Перший запит валить застосунок посеред роботи, другий приходить, коли його вже немає:

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://shop.test/crash
sleep .3
curl -s -o /dev/null -w '%{http_code}\n' http://shop.test/
tail -n 2 /var/log/nginx/error.log | cut -d' ' -f6- | cut -d, -f1
```

```text
502
502
upstream prematurely closed connection while reading response header from upstream
connect() failed (111: Connection refused) while connecting to upstream
```

| Код від nginx | Значення | Рядок в error.log |
|---|---|---|
| 502 Bad Gateway | не з'єднався або відповідь зіпсована | `connect() failed (111: Connection refused)`, `upstream prematurely closed connection` |
| 504 Gateway Timeout | з'єднався, але відповіді не дочекався | `upstream timed out (110: Connection timed out)` |
| 503 | сам nginx обмежив частоту, або код застосунку | `limiting requests` |

`Connection refused` перевіряють так: чи запущено застосунок, чи той порт, чи слухає він доступну адресу (`ss -ltnp`).

## 7. Домен у proxy_pass

```nginx
proxy_pass http://backend.internal:3000;
```

Nginx дізнається IP **один раз, під час запуску**. Якщо адреса зміниться, він стукатиме до старої. А якщо під час запуску імені немає — не запуститься зовсім: `host not found in upstream`.

Рішення з версії 1.27.3 — параметр `resolve`:

```nginx
resolver 127.0.0.11 valid=10s;

upstream backend {
    zone backend 64k;
    server backend.internal:3000 resolve;
}
```

У старіших версіях домен кладуть у змінну: `set $up backend.internal; proxy_pass http://$up:3000;`. `127.0.0.11` — DNS усередині мереж Docker; на звичайному сервері пишуть адресу з `/etc/resolv.conf`.

## 8. HTTPS до застосунку

```nginx
location / {
    proxy_pass https://api.partner.test;
    proxy_set_header Host api.partner.test;
    proxy_ssl_server_name on;
    proxy_ssl_verify on;
    proxy_ssl_trusted_certificate /etc/ssl/certs/ca-certificates.crt;
}
```

Типово nginx **не перевіряє** сертифікат застосунку й не надсилає SNI. Для зовнішніх адрес обидва рядки потрібні: без `proxy_ssl_server_name` прийде чужий сертифікат або обрив, без `proxy_ssl_verify` ніхто не помітить підміни.

## 9. Версія HTTP і повторне використання з'єднань

З версії 1.29.7 nginx говорить із застосунком через HTTP/1.1 і тримає з'єднання відкритими. У старіших типовим був HTTP/1.0 із новим з'єднанням на кожен запит, тому в більшості інструкцій є рядки, які тепер зайві:

```nginx
proxy_http_version 1.1;
proxy_set_header Connection "";
```

У stable 1.28 і старіших вони потрібні разом із `keepalive 32;` в `upstream`.

## 10. Кілька способів думати

- **Перекладач.** Клієнт говорить з ним, він — з фахівцем. Усе, чого перекладач не повторить (хто питав, з якої країни), фахівець не дізнається. Заголовки `X-Forwarded-*` — це примітки перекладача.
- **Два незалежні з'єднання.** Клієнт ↔ nginx та nginx ↔ застосунок мають різні протоколи, швидкості, тайм-аути. HTTP/3 зовні й HTTP/1.1 усередині — звичайна річ.
- **Функція.** `handler(rewritePath(req), addHeaders(req))`. Помилки проксі — це майже завжди неправильна адреса або неправильні заголовки.

## 11. Передбачте

1. `location /api/ { proxy_pass http://127.0.0.1:3000/api/; }` — що змінилося проти варіанта без шляху?

   *Міркування:* нічого: `/api/` замінено на `/api/`.

2. Застосунок перенаправляє на `http://shop.test/login`, хоча сайт на HTTPS.

   *Міркування:* застосунок бачить HTTP від nginx. Потрібні `X-Forwarded-Proto` і довіра до проксі в налаштуваннях.

3. У `location` один `proxy_set_header X-App shop;`, а на рівні `server` — п'ять інших.

   *Міркування:* діє лише один ([[02 Структура конфігурації nginx]]), `Host` стане `127.0.0.1:3000`.

## 12. Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Риска лише з одного боку | `/v1users` або `//users` | обидві чи жодної |
| Немає `Host` | неправильні посилання, 404 на спільному хостингу | `proxy_set_header Host $host` |
| Віра першій адресі в `X-Forwarded-For` | обхід обмежень | брати додане своїм nginx |
| Застосунок слухає `0.0.0.0` | доступний повз nginx | `127.0.0.1` або сокет |
| Домен без `resolve` | 502 після зміни IP | `resolver` і `resolve` |

## 13. Шпаргалка

```text
proxy_pass http://h:3000;      адреса без змін
proxy_pass http://h:3000/;     префікс location відкинуто
proxy_pass http://h:3000$x;    адресу складаєте самі
502                            не з'єднався
504                            не дочекався
ss -ltnp                       хто слухає порт
```

## 14. Задачі

**Рівень 1**

1. Навіщо `X-Forwarded-Proto`?
2. `location /api/ { proxy_pass http://b:3000; }`, запит `/api/x`. Що отримає застосунок?
3. Те саме з `http://b:3000/`?
4. Що означає 502?
5. Чому застосунок бачить адресу 127.0.0.1?

**Рівень 2**

6. `location /shop { proxy_pass http://b:3000/; }`, запит `/shop/cart`. Що не так?
7. Передайте `/api/v2/…` на `/internal/…`.
8. Приховайте `X-Powered-By` і `Server` застосунку.
9. Після перезапуску контейнера застосунку nginx віддає 502, хоча застосунок працює. Чому?
10. Чому не варто вмикати `proxy_intercept_errors` для API?

**Рівень 3**

11. Клієнт надсилає `X-Forwarded-For: 10.0.0.1`, щоб вдати офіс. Де має бути захист?
12. Перед nginx стоїть CDN. Яка адреса буде в `$remote_addr` і як отримати справжню?
13. Застосунок живе під `/app/` і генерує посилання від кореня. Які є виходи?
14. Напишіть проксі до `https://api.partner.test` з перевіркою сертифіката.
15. Чому змінна в `proxy_pass` змінює і заміну адреси, і роботу з DNS?

## Відповіді

1. Щоб застосунок знав, що клієнт прийшов через HTTPS: правильні посилання й cookie `Secure`.
2. `/api/x`.
3. `/x`.
4. Nginx не отримав правильної відповіді від застосунку: він не запущений, упав або не той порт.
5. З'єднання до нього відкриває nginx з тієї самої машини.
6. Вийде `//cart`. Правильно `location /shop/` і `:3000/`.
7. `location /api/v2/ { proxy_pass http://127.0.0.1:3000/internal/; }`
8. `proxy_hide_header X-Powered-By;`; `Server` застосунку nginx і так замінює своїм.
9. Контейнер отримав нову IP, а nginx пам'ятає стару. `reload` або `resolve`.
10. Клієнт API втратить тіло з описом помилки.
11. На першому nginx: перезаписувати заголовок через `$remote_addr`, а в застосунку довіряти лише адресі свого проксі.
12. Адреса CDN. Модуль realip: `set_real_ip_from` для мереж CDN і `real_ip_header`.
13. Найкраще — параметр базового шляху в застосунку; гірше — окремий піддомен; найгірше — `sub_filter`, що переписує HTML.
14. Блок із розділу 8.
15. Значення відоме лише під час запиту: nginx не може заздалегідь ані зіставити префікс, ані знайти IP. Тому адресу беруть як є, а ім'я шукає `resolver`.
