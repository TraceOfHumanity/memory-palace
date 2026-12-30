# Безпека nginx

Nginx стоїть там, де починається інтернет, і щодня отримує запити на `/.env`, `/wp-admin` та `/.git/config`, навіть якщо сайт існує лише годину. Більшість захисту — не хитрі правила, а відсутність кількох типових помилок.

Пов'язані нотатки: [[04 Захист вебзастосунків]], [[17 HTTPS і TLS у nginx]], [[21 Обмеження запитів у nginx]], [[23 Автентифікація в nginx]], [[Nginx — зміст]].

---

## 1. Що видно зайвого

```nginx
server_tokens off;
proxy_hide_header X-Powered-By;
```

Приховування версії не лікує вразливостей, лише прибирає сайт з автоматичних списків «усі, хто має 1.24». Справжній захист — **оновлення**. Лише за 2026 рік у nginx закрили десятки вразливостей, зокрема в HTTP/2, HTTP/3, `mp4` та поєднанні `try_files` з `alias`. Стежте за сторінкою nginx.org/en/security_advisories.html.

### Приховані й службові файли

`/etc/nginx/conf.d/shop.conf`:

```nginx
server {
    listen 80;
    server_name shop.test;
    root /var/www/shop;
    server_tokens off;

    location ^~ /.well-known/ { }

    location ~ /\. {
        return 404;
    }

    location ~* \.(sql|bak|log|ini|sh|yml|lock)$ {
        return 404;
    }
}
```

```bash
mkdir -p /var/www/shop/.git /var/www/shop/.well-known; cd /var/www/shop
echo x > .git/config; echo 'SECRET=1' > .env; echo dump > backup.sql; echo contact > .well-known/security.txt; echo hi > index.html; cd /root/lab
nginx -t -q && nginx -s reload
for p in / /.env /.git/config /backup.sql /.well-known/security.txt; do printf '%-28s' $p; curl -s -o /dev/null -w '%{http_code}\n' http://shop.test$p; done
```

```text
/                           200
/.env                       404
/.git/config                404
/backup.sql                 404
/.well-known/security.txt   200
```

Це запасний захист. Основний: секретів і `.git` узагалі немає в теці сайту. Викладайте **результат збирання**, а не сховище.

## 2. Помилки конфігурації, що відкривають двері

### Ключовий приклад: чотири знайомі дірки

| Запис | Що може зловмисник | Правильно |
|---|---|---|
| `location /img { alias /data/img/; }` | `/img../secret` читає сусідню теку | `location /img/` |
| `return 302 https://x$uri;` | `%0d%0a` додає заголовки | `$request_uri` |
| `proxy_pass http://$arg_host;` | змусити сервер ходити в приватну мережу (SSRF) | сталий список через `map` |
| немає `default_server` | чужий домен, підроблений `Host` | `return 444` |

Перші дві показано в нотатках [[06 Статичні файли в nginx]] і [[07 Return, rewrite та if у nginx]]. Третю покажемо тут:

```nginx
server {
    listen 81;
    location /fetch { proxy_pass http://$arg_host$arg_path; }
}

server {
    listen 127.0.0.1:9000;
    return 200 "internal admin: all secrets\n";
}
```

```bash
nginx -t -q && nginx -s reload
curl -s 'http://127.0.0.1:81/fetch?host=127.0.0.1:9000&path=/'
```

```text
internal admin: all secrets
```

Три способи побачити спільне в усіх чотирьох:

1. **Недовірені дані в команді.** Адреса, параметр, `Host` стають частиною шляху, заголовка чи адреси призначення. Це той самий клас помилок, що SQL-ін'єкція.
2. **Різниця розуміння.** Автор бачить «тека img», nginx — «рядок починається з /img».
3. **Відсутнє «ні».** Правило каже, що робити з правильним запитом, і мовчить про решту.

**Урок:** кожна змінна від клієнта в `proxy_pass`, `alias`, `root`, `return` чи `add_header` має пройти через вузький вираз або `map` з переліком дозволеного.

Автоматичну перевірку робить `gixy` — аналізатор конфігурацій nginx.

## 3. Захисні заголовки

`/etc/nginx/snippets/security.conf`:

```nginx
add_header Strict-Transport-Security "max-age=31536000" always;
add_header X-Content-Type-Options nosniff always;
add_header Referrer-Policy strict-origin-when-cross-origin always;
add_header Permissions-Policy "camera=(), microphone=(), geolocation=()" always;
add_header Content-Security-Policy "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'" always;
```

| Заголовок | Від чого |
|---|---|
| `Content-Security-Policy` | виконання чужих скриптів (XSS), вбудовування в чужу сторінку |
| `X-Content-Type-Options: nosniff` | браузер вгадав тип і виконав картинку як скрипт |
| `Referrer-Policy` | адреса сторінки з токеном витікає до інших сайтів |
| `Strict-Transport-Security` | відкрите з'єднання |
| `Permissions-Policy` | скрипти третіх сторін просять камеру |

- `frame-ancestors` замінив `X-Frame-Options`. `X-XSS-Protection` застарів, його не ставлять.
- CSP вмикають через `Content-Security-Policy-Report-Only`, дивляться звіти, потім застосовують.
- `always` потрібен, бо без нього заголовків немає на сторінках помилок.
- Пам'ятайте про заміну списку в `location` ([[02 Структура конфігурації nginx]]).

## 4. Обмеження за адресою

```nginx
server {
    listen 82;
    set_real_ip_from 127.0.0.1;
    real_ip_header X-Forwarded-For;
    real_ip_recursive on;

    location /admin/ {
        allow 10.0.0.0/8;
        allow 203.0.113.7;
        deny all;
        try_files /index.html =404;
        root /var/www/shop;
    }
}
```

```bash
nginx -t -q && nginx -s reload
from() { curl -s -o /dev/null -w "%{http_code}  $1\n" -H "X-Forwarded-For: $1" http://127.0.0.1:82/admin/; }
from 10.1.1.1; from 198.51.100.9; from '10.1.1.1, 198.51.100.9'
```

```text
200  10.1.1.1
403  198.51.100.9
403  10.1.1.1, 198.51.100.9
```

Правила перевіряють згори вниз до першого збігу, `deny all` — останнім.

**Справжня адреса.** Якщо перед nginx стоїть CDN чи балансувальник, `$remote_addr` — їхня адреса. Модуль `realip` бере справжню із заголовка, але **лише** коли запит прийшов із мережі `set_real_ip_from`. Третій рядок показує, чому це важливо: клієнт сам дописав `10.1.1.1`, а довірений проксі додав його справжню адресу праворуч. `real_ip_recursive on` іде справа наліво, пропускаючи довірені адреси, і зупиняється на першій чужій.

`set_real_ip_from 0.0.0.0/0` дозволяє кожному назватися будь-ким. І закрийте прямий доступ до сервера повз CDN фаєрволом.

## 5. Методи й розміри

```nginx
location /api/ {
    limit_except GET POST PUT PATCH DELETE { deny all; }
    client_max_body_size 1m;
}
```

Короткі тайм-аути, малі буфери й `limit_conn` стримують повільні атаки ([[10 Буфери, тайм-аути й великі запити]]).

## 6. CORS

Заголовки CORS не захищають сервер, а **послаблюють** правило браузера. Без них чужі сайти не читають відповідей вашого API.

```nginx
map $http_origin $cors {
    default "";
    ~^https://(app|admin)\.shop\.test$ $http_origin;
}

server {
    listen 83;
    add_header Access-Control-Allow-Origin $cors always;
    add_header Access-Control-Allow-Credentials true always;
    add_header Vary Origin always;

    location /api/ {
        if ($request_method = OPTIONS) {
            add_header Access-Control-Allow-Origin $cors always;
            add_header Access-Control-Allow-Methods "GET, POST, DELETE" always;
            add_header Access-Control-Allow-Headers "Authorization, Content-Type" always;
            add_header Access-Control-Allow-Credentials true always;
            add_header Access-Control-Max-Age 86400 always;
            add_header Vary Origin always;
            return 204;
        }
        return 200 "{}\n";
    }
}
```

```bash
nginx -t -q && nginx -s reload
for o in https://app.shop.test https://evil.test https://app.shop.test.evil.test; do echo "$o -> $(curl -s -D - -o /dev/null -H "Origin: $o" http://127.0.0.1:83/api/ | grep -i allow-origin | tr -d '\r')"; done
```

```text
https://app.shop.test -> Access-Control-Allow-Origin: https://app.shop.test
https://evil.test ->
https://app.shop.test.evil.test ->
```

Найгірша помилка: повертати `$http_origin` без перевірки разом із `Allow-Credentials: true`. Тоді будь-який сайт читає дані вашого користувача. Вираз якорять з обох боків, крапки екранують. Якщо CORS уже додає застосунок, у nginx його не дублюють: два однакові заголовки браузер вважає помилкою.

## 7. Процес і система

- `user nginx;`, файли сайту належать іншому користувачеві: nginx лише читає.
- Ключі `600 root`. Їх читає головний процес.
- Контейнер: образ `nginxinc/nginx-unprivileged`, коренева файлова система лише для читання, без зайвих capabilities.
- Назовні лише 80 і 443. Застосунок, база, `stub_status`, API керування — на `127.0.0.1` або сокетах.
- systemd: `ProtectSystem=strict`, `PrivateTmp=yes`, `NoNewPrivileges=yes`.

## 8. WAF

Мережевий екран застосунків перевіряє вміст запитів за правилами (ModSecurity або Coraza з набором OWASP CRS). Він відсіює відомі атаки, дає хибні спрацьовування й потребує нагляду. Він не замінює виправлення коду. Заборона за `User-Agent` зупиняє лише тих, хто не вміє його змінити.

`fail2ban` читає журнал і блокує у фаєрволі адреси, що часто отримують 401 чи 429.

## 9. Кілька способів думати

- **Вхідні двері.** Мало дверей, усі замкнені, відомо, хто має ключі. Камера (журнал) не зупиняє, але пояснює.
- **Шари.** Кожен захист колись не спрацює. Файл `.env` поза текою сайту, правило для крапки, права на файл: щоб витік стався, мають зламатися всі три.
- **Очима зловмисника.** Що я можу вписати? Адресу, параметри, заголовки, тіло. Куди воно потрапить? Де хтось припустив, що воно правильне?

## 10. Передбачте

1. `deny all;` у `server` і `allow all;` у `location /public/`.

   *Міркування:* `/public/` відкрито: список нижчого рівня замінив верхній.

2. `location /admin/ { allow 10.0.0.0/8; deny all; }` і `location ~ \.php$ { … }`. Чи закрито `/admin/a.php`?

   *Міркування:* ні. Вираз переміг префікс, і обмеження не діє. Потрібно `^~`.

3. CSP `default-src 'self'` і лічильник відвідувань з іншого домену.

   *Міркування:* браузер його заблокує, сайт працюватиме без статистики. Тому спершу Report-Only.

## 11. Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `root` вказує на теку проєкту | витік коду й `.env` | тека `dist` або `public` |
| `set_real_ip_from 0.0.0.0/0` | підроблена адреса | лише мережі проксі |
| Дзеркальний `Origin` з cookie | крадіжка даних | перелік дозволених |
| Захист лише на nginx | обхід через прямий порт | слухати `127.0.0.1` |
| Старий nginx | відомі вразливості | автоматичні оновлення безпеки |

## 12. Перевірка перед запуском

```text
[ ] nginx оновлено, server_tokens off
[ ] є default_server із 444 на 80 і ssl_reject_handshake на 443
[ ] root — лише результат збирання
[ ] /.env, /.git/config → 404
[ ] захисні заголовки на 200 і на 404
[ ] застосунок і база не доступні ззовні
[ ] ліміти на вхід і дорогі адреси
[ ] realip лише для відомих проксі
[ ] ключі 600, не в Git
[ ] резервна копія конфігурації, журнал, сповіщення про сертифікат
```

## 13. Задачі

**Рівень 1**

1. Що робить `server_tokens off`?
2. Навіщо `nosniff`?
3. Чому `deny all` пишуть останнім?
4. Чим замінили `X-Frame-Options`?
5. Чому `.git` у теці сайту небезпечний?

**Рівень 2**

6. Закрийте всі приховані файли, крім `/.well-known/`.
7. Дозвольте `/metrics` лише з 10.0.0.0/8.
8. Чому клієнт може підробити `X-Forwarded-For` і що з цим робити?
9. Чи захищає CORS ваш API від `curl`?
10. Як безпечно запровадити CSP?

**Рівень 3**

11. Знайдіть дві проблеми: `location /files { alias /srv/files/; } location ~ ^/go/(.*)$ { return 302 https://$1; }`.
12. Поясніть SSRF і чому `http://169.254.169.254/` у хмарі особливо цінна ціль.
13. Вираз CORS `~shop\.test`. Який домен зловмисника пройде?
14. Чому обмеження `/admin/` за IP не можна вважати єдиним захистом?
15. Сканер повідомив, що версія nginx уразлива, але `server_tokens off` увімкнено. Чи досить цього?

## Відповіді

1. Прибирає номер версії із заголовка `Server` і сторінок помилок.
2. Забороняє браузеру вгадувати тип вмісту.
3. Діє перше правило, що збіглося.
4. `Content-Security-Policy: frame-ancestors`.
5. З нього відновлюють увесь код та історію, часто з паролями.
6. `location ^~ /.well-known/ { }` і `location ~ /\. { return 404; }`.
7. `location = /metrics { allow 10.0.0.0/8; deny all; … }`
8. Це звичайний заголовок. Довіряти лише доданому своїм проксі: `set_real_ip_from`, `real_ip_recursive on`.
9. Ні. CORS виконує браузер.
10. `Report-Only`, збір звітів, виправлення, потім застосування.
11. `location /files` без риски з `alias` дає вихід із теки; `return 302 https://$1` — відкрите перенаправлення на будь-який сайт для фішингу.
12. Сервер робить запит за адресою клієнта і має доступ туди, куди клієнт не має. Адреса метаданих у хмарі може видати тимчасові ключі доступу.
13. `https://shop.test.evil.test`, `https://myshop.test`: вираз не закріплено.
14. Адреса офісу спільна, VPN може бути зламаний, зсередини може прийти SSRF. Потрібен ще вхід.
15. Ні, вразливість лишилася. Треба оновити.
