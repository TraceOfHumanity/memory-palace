# PHP, Python і Node за nginx

Nginx не виконує програм. Між ним і кодом стоїть **сервер застосунку**, який тримає процеси, розуміє потрібний протокол і викликає вашу функцію. У кожної мови він свій, але схема однакова.

Пов'язані нотатки: [[09 Зворотний проксі в nginx]], [[03 Процеси й сигнали nginx]], [[22 Образи для Node.js, Python, Go і Java]], [[Nginx — зміст]].

---

## 1. Загальна схема

| Мова | Сервер застосунку | Протокол | Директива |
|---|---|---|---|
| PHP | PHP-FPM | FastCGI | `fastcgi_pass` |
| Python (Django, Flask) | Gunicorn, uWSGI | HTTP або uwsgi | `proxy_pass`, `uwsgi_pass` |
| Python (FastAPI) | Uvicorn | HTTP | `proxy_pass` |
| Node, Go, Java, .NET | вбудований у програму | HTTP | `proxy_pass` |

### Порт чи сокет

```nginx
proxy_pass http://127.0.0.1:3000;
proxy_pass http://unix:/run/shop/app.sock;
```

Сокет — файл: трохи швидший, не займає порту, доступ обмежують правами. Порт простіший і працює між машинами й контейнерами. Різниця у швидкості рідко помітна.

## 2. PHP-FPM

FastCGI передає не HTTP, а набір змінних: який скрипт, метод, параметри. Головна з них — `SCRIPT_FILENAME`, повний шлях до файлу.

`/etc/nginx/conf.d/php.conf`:

```nginx
server {
    listen 80;
    server_name shop.test;
    root /var/www/php/public;
    index index.php;

    location / {
        try_files $uri $uri/ /index.php$is_args$args;
    }

    location ~ \.php$ {
        try_files $uri =404;
        include fastcgi_params;
        fastcgi_param SCRIPT_FILENAME $document_root$fastcgi_script_name;
        fastcgi_pass unix:/run/php/php8.4-fpm.sock;
    }

    location ^~ /uploads/ {
        try_files $uri =404;
    }
}
```

```bash
mkdir -p /var/www/php/public/uploads /run/php
cat > /var/www/php/public/index.php <<'X'
<?php echo "route={$_SERVER['REQUEST_URI']} script={$_SERVER['SCRIPT_NAME']} id=" . ($_GET['id'] ?? '-') . "\n";
X
echo '<?php echo "executed\n";' > /var/www/php/public/uploads/evil.php
sed -i 's/^listen.owner.*/listen.owner = nginx/; s/^listen.group.*/listen.group = nginx/' /etc/php/8.4/fpm/pool.d/www.conf
php-fpm8.4 --daemonize 2>/dev/null; sleep .5
nginx -t -q && nginx -s reload
curl -s 'http://shop.test/orders/7?id=5'
curl -s -o /dev/null -w '%{http_code}\n' http://shop.test/none.php
curl -s http://shop.test/uploads/evil.php
```

```text
route=/orders/7?id=5 script=/index.php id=5
404
<?php echo "executed\n";
```

Три способи прочитати цю конфігурацію:

1. **Шлях запиту.** `/orders/7` → файлу немає → внутрішній перехід на `/index.php?id=5` → блок `\.php$` → FPM виконує файл. Маршрут застосунок бере з `REQUEST_URI`.
2. **Захист.** Блок `^~ /uploads/` забороняє вирази, тож завантажений `evil.php` віддається як текст, а не виконується.
3. **Перевірка до виконання.** `try_files $uri =404` у PHP-блоці не дає передати FPM вигадане ім'я.

**Урок:** в nginx із PHP небезпечне не «чи працює», а «що ще виконається». Виконувати можна лише відомі файли, а теку завантажень — ніколи.

### Пастка `/avatar.jpg/x.php`

Якщо в PHP-блоці немає `try_files $uri =404`, а в `php.ini` ввімкнено `cgi.fix_pathinfo=1`, адреса `/uploads/avatar.jpg/x.php` закінчується на `.php`. PHP не знаходить файлу, відкидає останню частину й виконує `avatar.jpg` як код. Сучасний FPM обмежує розширення через `security.limit_extensions = .php`, але покладатися на один захист не варто.

### Помилки FPM

| Відповідь | Рядок у журналі | Причина |
|---|---|---|
| `File not found.` 404 | `Primary script unknown` | неправильний `SCRIPT_FILENAME` або FPM не бачить файлу |
| 502 | `connect() to unix:… failed (13: Permission denied)` | власник сокета |
| 502 | `failed (2: No such file or directory)` | FPM не запущено або інша версія в шляху |
| 504 | `upstream timed out` | скрипт довший за `fastcgi_read_timeout` |
| порожня сторінка | — | забули `SCRIPT_FILENAME` |

Перевірка стану: `systemctl status php8.4-fpm`, `ls -l /run/php/`. Кількість процесів задає `pm.max_children`: пам'ять під PHP поділити на пам'ять одного процесу (4 ГБ / 60 МБ ≈ 65).

## 3. Python: Gunicorn і Uvicorn

`shop.py`:

```python
from flask import Flask, request
from werkzeug.middleware.proxy_fix import ProxyFix

app = Flask(__name__)
app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)

@app.get("/api/me")
def me():
    return {"ip": request.remote_addr, "url": request.url}
```

```nginx
upstream python_app {
    zone python_app 64k;
    server unix:/run/shop.sock;
}

server {
    listen 81;
    server_name api.shop.test;

    location / {
        proxy_pass http://python_app;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto https;
    }

    location /static/ {
        alias /srv/shop/static/;
    }
}
```

```bash
gunicorn --workers 2 --bind unix:/run/shop.sock shop:app > /dev/null 2>&1 & sleep 1.5
nginx -t -q && nginx -s reload
curl -s http://api.shop.test:81/api/me
```

```text
{"ip":"127.0.0.1","url":"https://api.shop.test/api/me"}
```

(`X-Forwarded-Proto https` тут записано сталою, щоб побачити дію; на справжньому сайті — `$scheme`.)

`ProxyFix(x_for=1)` каже: довіряти одному проксі. Без нього адреса й схема були б внутрішніми.

- Gunicorn тримає процеси: звична формула `2 × ядра + 1` для синхронних. Вона має сенс **лише** за буфером nginx: повільний клієнт без нього займає процес повністю.
- FastAPI: `uvicorn main:app --workers 4 --proxy-headers --forwarded-allow-ips 127.0.0.1`.
- Статичні файли Django збирає `collectstatic`, а віддає nginx.

## 4. Node

```nginx
upstream node_app {
    zone node_app 64k;
    least_conn;
    server 127.0.0.1:3001;
    server 127.0.0.1:3002;
}
```

Node виконує JavaScript в одному потоці, тому запускають кілька процесів: через `cluster`, PM2 або контейнери. Застосунок слухає лише `127.0.0.1`.

**Обрив повторно використаного з'єднання.** Node закриває з'єднання після 5 с тиші, nginx тримає його 60 с. Якщо обидва зроблять це водночас, запит піде в щойно закрите з'єднання й повернеться 502 (`upstream prematurely closed connection` або `Connection reset by peer`). Правило: **застосунок тримає довше, ніж nginx**:

```js
server.keepAliveTimeout = 65_000;
```

Те саме правило для Gunicorn із потоками (`--keep-alive 65`), Go (`IdleTimeout`), Java.

Express: `app.set('trust proxy', 1)`, `helmet` можна лишити застосунку або замінити заголовками nginx, але не дублювати.

Next.js, Nuxt: `/_next/static/` чи `/_nuxt/` віддає nginx із довгим кешем, решту — застосунок.

## 5. systemd для застосунку

```ini
[Unit]
Description=Shop API
After=network.target

[Service]
User=shop
WorkingDirectory=/srv/shop
ExecStart=/usr/bin/node server.mjs
Environment=NODE_ENV=production PORT=3000
Restart=always
RestartSec=2

[Install]
WantedBy=multi-user.target
```

Файл `/etc/systemd/system/shop.service`, далі `systemctl daemon-reload && systemctl enable --now shop`. Журнал: `journalctl -u shop -f`. Без наглядача застосунок не переживе ні збою, ні перезавантаження машини.

## 6. X-Accel-Redirect: файл із перевіркою прав

Застосунок перевіряє, чи можна, а файл віддає nginx:

```nginx
server {
    listen 82;

    location /download/ {
        proxy_pass http://127.0.0.1:3005;
    }

    location /protected/ {
        internal;
        alias /srv/invoices/;
    }
}
```

`download.mjs`:

```js
import http from 'node:http';

http.createServer((req, res) => {
  if (req.headers.cookie !== 'user=7') {
    res.statusCode = 403;
    return res.end('forbidden\n');
  }
  res.setHeader('X-Accel-Redirect', '/protected/7.txt');
  res.setHeader('Content-Disposition', 'attachment; filename="invoice.txt"');
  res.end();
}).listen(3005);
```

```bash
mkdir -p /srv/invoices; echo 'Invoice #7' > /srv/invoices/7.txt
node download.mjs & sleep .5
nginx -t -q && nginx -s reload
curl -s http://127.0.0.1:82/download/7
curl -s -b user=7 http://127.0.0.1:82/download/7
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:82/protected/7.txt
```

```text
forbidden
Invoice #7
404
```

Процес застосунку звільняється за мілісекунду, а гігабайт роздає nginx, із підтримкою `Range`.

## 7. Кілька способів думати

- **Кухня й зал.** Nginx — зал, сервер застосунку — кухня з певною кількістю плит (`workers`). Меню (код) змінюють на кухні, столики — у залі.
- **Адаптер.** FastCGI, WSGI, ASGI — це форма розетки. Nginx вміє кілька розеток, код завжди за своєю.
- **Де чиє.** HTTPS, стиснення, статика, ліміти — nginx. Права, дані, логіка — застосунок. Те, що роблять обоє, одного дня розійдеться.

## 8. Передбачте

1. PHP-FPM у сусідньому контейнері, `SCRIPT_FILENAME` = `/var/www/php/public/index.php`, а там код лежить у `/app`.

   *Міркування:* `Primary script unknown`. Шлях має існувати **в контейнері FPM**, а не nginx.

2. `gunicorn --workers 1`, запит триває 2 с, прийшло 5 одночасно.

   *Міркування:* останній отримає відповідь через 10 с: один процес виконує їх по черзі.

3. Node без `keepAliveTimeout`, рідкісні 502 удень, жодного під тестом.

   *Міркування:* під тестом з'єднання не встигають затихнути на 5 с. Це збіг закриття з новим запитом.

## 9. Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Виконання PHP у теці завантажень | злам сервера | `location ^~ /uploads/` |
| Немає `try_files` у PHP-блоці | виконання чужих файлів | `try_files $uri =404` |
| `flask run`, `npm run dev` у продакшні | один потік, налагодження назовні | Gunicorn, зібраний застосунок |
| Застосунок тримає з'єднання менше за nginx | випадкові 502 | `keepAliveTimeout` 65 с |
| Статика через Django або Express | зайва робота | `location /static/` |

## 10. Задачі

**Рівень 1**

1. Чому nginx не може сам виконати PHP?
2. Який протокол між nginx і PHP-FPM?
3. Для чого `SCRIPT_FILENAME`?
4. Чим Unix-сокет відрізняється від порту?
5. Хто має віддавати `/static/`?

**Рівень 2**

6. `connect() to unix:/run/php/php8.4-fpm.sock failed (13: Permission denied)`. Що робити?
7. Сервер із 4 ядрами, Django із синхронним Gunicorn. Скільки процесів?
8. Чому Flask показує `127.0.0.1` замість адреси клієнта?
9. Напишіть блок для Next.js, що кешує `/_next/static/` на рік.
10. Порахуйте `pm.max_children` для 2 ГБ, якщо процес займає 50 МБ.

**Рівень 3**

11. Поясніть атаку `/uploads/a.jpg/x.php` і три рівні захисту.
12. Чому випадкові 502 зникають, якщо `keepAliveTimeout` застосунку більший?
13. Коли `X-Accel-Redirect` кращий за підписане посилання S3, а коли навпаки?
14. Чому збільшення кількості процесів PHP з 50 до 500 може сповільнити сайт?
15. Перенесіть застосунок на два контейнери (nginx і php-fpm). Що має бути спільним?

## Відповіді

1. У ньому немає інтерпретатора; він передає запит процесу, який має його.
2. FastCGI.
3. Повний шлях до файлу, який FPM має виконати.
4. Це файл із правами доступу, працює лише в межах машини; порт — мережева адреса.
5. Nginx.
6. Задати `listen.owner` і `listen.group` пулу як користувача nginx і перезапустити FPM.
7. 2 × 4 + 1 = 9.
8. З'єднання відкриває nginx. Потрібні `X-Forwarded-For` і `ProxyFix`.
9. `location /_next/static/ { alias /srv/app/.next/static/; expires 1y; add_header Cache-Control "public, immutable"; }`
10. 2048 / 50 ≈ 40.
11. Адреса закінчується на `.php`, PHP знаходить наявну частину `a.jpg` і виконує її. Захист: `try_files $uri =404`, `^~ /uploads/`, `security.limit_extensions`.
12. Першим з'єднання завжди закриває nginx, тож він не надішле запит у закрите.
13. Перший — коли файли на вашому диску й права складні. Другий — коли файли в хмарі й трафік не має йти через сервер.
14. Процесам бракує ядер і пам'яті: перемикання, підкачка, перевантажена база.
15. Код PHP (або принаймні шляхи): nginx потрібен для `try_files` і статики, FPM — для виконання; шляхи мають збігатися.
