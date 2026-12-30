# Статичні файли в nginx

Роздавати файли — найдавніша робота вебсервера, і nginx виконує її майже без участі процесора. Складність не в швидкості, а в тому, щоб адреса в браузері перетворилася на правильний шлях на диску, а не на 404 чи чужий файл.

Пов'язані нотатки: [[05 Location — вибір блоку]], [[14 Кеш браузера й nginx]], [[16 Стиснення в nginx]], [[07 Права доступу, користувачі і sudo]], [[Nginx — зміст]].

---

## 1. root і alias

| Директива | Правило | `/img/a.png` у `location /img/` |
|---|---|---|
| `root /data;` | шлях = root + **уся** адреса | `/data/img/a.png` |
| `alias /data/;` | шлях = alias + адреса **без** частини `location` | `/data/a.png` |

### Ключовий приклад: де шукає nginx

`/etc/nginx/conf.d/shop.conf`:

```nginx
server {
    listen 80;
    server_name shop.test;
    root /var/www/shop;

    location /img/ {
        root /data;
    }

    location /photo/ {
        alias /data/img/;
    }

    location /broken/ {
        root /data/img;
    }
}
```

```bash
mkdir -p /var/www/shop /data/img
echo '<h1>Shop</h1>' > /var/www/shop/index.html
echo 'PNG-A' > /data/img/a.png
nginx -t -q && nginx -s reload
for p in /img/a.png /photo/a.png /broken/a.png; do printf '%-15s ' $p; curl -s -o /dev/null -w '%{http_code}\n' http://shop.test$p; done
grep -o 'open() "[^"]*"' /var/log/nginx/error.log
```

```text
/img/a.png      200
/photo/a.png    200
/broken/a.png   404
open() "/data/img/broken/a.png"
```

Три способи знайти помилку з `/broken/`:

1. **Формула.** `root` + адреса = `/data/img` + `/broken/a.png`. Такої теки немає.
2. **Журнал.** `error.log` прямо друкує шлях, який nginx спробував відкрити. Здогадуватися не треба.
3. **Заміна слова.** Якщо назва в адресі та назва теки різні — потрібен `alias`; якщо однакові — `root`.

**Урок:** `root` додає адресу до теки, `alias` замінює нею початок адреси. Коли сумніваєтесь, читайте шлях в `error.log`.

### Небезпечний alias

У `alias` обидві частини закінчуються рискою або обидві ні. Якщо риски немає лише в `location`, назовні відкривається сусідня тека:

```nginx
server {
    listen 81;

    location /photo {
        alias /data/img/;
    }
}
```

```bash
echo 'DB_PASSWORD=demo' > /data/secret.env
nginx -t -q && nginx -s reload
curl -s --path-as-is http://127.0.0.1:81/photo../secret.env
```

```text
DB_PASSWORD=demo
```

Адреса `/photo../secret.env` починається з `/photo`, решту `../secret.env` приклеєно до `/data/img/`, і виходить `/data/secret.env`. Захист: завжди `location /photo/`.

## 2. index і теки

Адреса, що закінчується на `/`, означає теку. Nginx шукає в ній файли з `index` по черзі:

```nginx
index index.html index.htm;
```

Знайдений файл викликає **внутрішній перехід**: пошук `location` повторюється для `/index.html`.

| Запит | Стан на диску | Відповідь |
|---|---|---|
| `/docs/` | є `docs/index.html` | 200 |
| `/docs` | є тека `docs` | 301 на `/docs/` |
| `/docs/` | тека без index | **403** |
| `/docs/` | теки немає | 404 |

```bash
mkdir -p /var/www/shop/docs /var/www/shop/empty; echo docs > /var/www/shop/docs/index.html
for p in /docs/ /docs /empty/ /none/; do printf '%-9s ' $p; curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' http://shop.test$p; done
tail -n 2 /var/log/nginx/error.log | cut -d' ' -f6- | cut -d, -f1
```

```text
/docs/    200
/docs     301 http://shop.test/docs/
/empty/   403
/none/    404
directory index of "/var/www/shop/empty/" is forbidden
"/var/www/shop/none/index.html" is not found (2: No such file or directory)
```

403 на теці означає «немає index, а список показувати заборонено». Це не обов'язково права доступу.

Список файлів вмикають свідомо, для сховища збірок чи документів:

```nginx
location /releases/ {
    autoindex on;
    autoindex_exact_size off;
    autoindex_localtime on;
}
```

## 3. try_files

`try_files` перевіряє варіанти по черзі. **Останній** параметр особливий: це не перевірка, а внутрішній перехід, іменований блок або код `=404`.

### Односторінковий застосунок

React чи Vue мають один `index.html`, а адреси `/orders/7` існують лише в JavaScript. Без налаштування оновлення такої сторінки дає 404.

```nginx
server {
    listen 80;
    server_name app.test;
    root /var/www/app;

    location / {
        try_files $uri $uri/ /index.html;
    }

    location /assets/ {
        try_files $uri =404;
    }
}
```

```bash
mkdir -p /var/www/app/assets
echo '<div id="root"></div>' > /var/www/app/index.html
echo 'console.log(1)' > /var/www/app/assets/main.js
nginx -t -q && nginx -s reload
for p in / /orders/7 /assets/main.js /assets/old.js; do printf '%-16s ' $p; curl -s -o /dev/null -w '%{http_code} %{content_type}\n' http://app.test$p; done
```

```text
/                200 text/html
/orders/7        200 text/html
/assets/main.js  200 application/javascript
/assets/old.js   404 text/html
```

Блок `/assets/` потрібен обов'язково. Без нього на запит старого `old.js` прийде `index.html` з кодом 200, і браузер скаже `Unexpected token '<'` або відмовиться через тип `text/html`.

### Файл, інакше застосунок

```nginx
location / {
    try_files $uri @app;
}

location @app {
    proxy_pass http://127.0.0.1:3000;
}
```

Готовий файл nginx віддає сам, решту передає застосунку.

### Гарні адреси

`try_files $uri $uri.html $uri/ =404;` дозволяє відкривати `/about`, коли на диску `about.html`.

## 4. Кілька способів думати

- **Адреса й шлях — різні речі.** Адреса описує ресурс, шлях — місце на диску. `root`, `alias`, `try_files` — перекладачі між ними.
- **Три запитання до кожного 404.** Який `server`? Який `location`? Який шлях на диску? Третю відповідь дає `error.log`.
- **Бібліотека.** `root` — «іди в залу й шукай за повним шифром», `alias` — «цей розділ стоїть в іншій будівлі», `try_files` — «немає книжки — візьми копію, немає копії — спитай бібліотекаря».

## 5. Content-Type

Тип визначає розширення за таблицею `mime.types`. Невідоме розширення отримає `default_type`, зазвичай `application/octet-stream`, і браузер завантажить файл замість показати.

```nginx
types {
    application/manifest+json webmanifest;
    text/markdown             md;
}
```

Обережно: `types { }` у `location` чи `server` **замінює** всю таблицю. Доповнюють її поруч з `include mime.types;` на рівні `http`.

Кодування для текстів: `charset utf-8;`. Без нього браузер вгадує, і кирилиця може стати нерозбірливою.

## 6. Права доступу

Робочий процес працює від `nginx` (або `www-data`). Йому потрібне право **читати файл** і **проходити через кожну теку** шляху.

```bash
mkdir -p /root/site; echo hi > /root/site/index.html; chmod 700 /root
cat > /etc/nginx/conf.d/perm.conf <<'X'
server { listen 82; root /root/site; }
X
nginx -s reload
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:82/
tail -n 1 /var/log/nginx/error.log | grep -o '"/root.*denied)'
namei -m /root/site/index.html
```

```text
403
"/root/site/index.html" is forbidden (13: Permission denied)
f: /root/site/index.html
 drwxr-xr-x /
 drwx------ root
 drwxr-xr-x site
 -rw-r--r-- index.html
```

`namei -m` показує права кожної частини шляху. Сайт кладуть у `/var/www` чи `/srv`, а не в домашню теку, і ніколи не «лікують» 403 через `chmod 777`.

## 7. Швидка віддача

```nginx
sendfile on;
tcp_nopush on;
```

- `sendfile` — ядро саме копіює файл у сокет, оминаючи пам'ять nginx.
- `tcp_nopush` — надсилає повні пакети: заголовки разом із початком файлу.
- `open_file_cache max=10000 inactive=60s;` — пам'ятає відкриті файли, корисно для тисяч дрібних.

**Пастка у віртуальних машинах.** Коли файли лежать у спільній теці VirtualBox чи деяких мережевих дисках, `sendfile` віддає старий вміст. У розробці його вимикають.

## 8. Часткове завантаження

Nginx сам підтримує `Range`: відео можна перемотувати, а завантаження — продовжувати.

```bash
curl -s -r 0-4 -D - http://shop.test/index.html | tr -d '\r' | grep -E 'HTTP|Content-(Range|Length)|h1'
```

```text
HTTP/1.1 206 Partial Content
Content-Length: 5
Content-Range: bytes 0-4/14
<h1>S
```

## 9. Сторінки помилок

```nginx
server {
    listen 83;
    root /var/www/shop;

    error_page 404 /404.html;
    error_page 500 502 503 504 /50x.html;

    location = /404.html { internal; }
    location = /50x.html { internal; }

    location /api/ {
        error_page 404 = @json404;
        try_files $uri =404;
    }

    location @json404 {
        default_type application/json;
        return 404 '{"error":"not found"}\n';
    }
}
```

```bash
echo 'Custom 404 page' > /var/www/shop/404.html
nginx -t -q && nginx -s reload
curl -s -w '%{http_code}\n' http://127.0.0.1:83/none
curl -s -w '%{http_code} %{content_type}\n' http://127.0.0.1:83/api/none
```

```text
Custom 404 page
404
{"error":"not found"}
404 application/json
```

Не пишіть `error_page 404 http://shop.test/404.html;` з повною адресою: клієнт отримає 302, і пошуковик не дізнається, що сторінки немає.

## 10. Передбачте

1. `location /files/ { root /srv/files; }`, запит `/files/a.txt`.

   *Міркування:* `/srv/files/files/a.txt`. Подвоєння теки — ознака, що треба `root /srv` або `alias /srv/files/`.

2. `try_files $uri /index.html;` і видалено `index.html`.

   *Міркування:* перехід на `/index.html`, там знову `try_files`, знову перехід. Nginx зупинить цикл після 10 разів і віддасть 500 з записом `rewrite or internal redirection cycle`.

3. Файл `/var/www/shop/.env` лежить поруч з index. Чи віддасть його nginx?

   *Міркування:* так. Приховані файли для nginx звичайні. Їх закривають правилом `location ~ /\.` ([[22 Безпека nginx]]).

## 11. Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `root` замість `alias` | подвоєна тека, 404 | формула з розділу 1 |
| `location /x` і `alias /y/` | читання сусідніх тек | `location /x/` |
| Немає окремого блоку для `/assets/` | HTML замість JS з кодом 200 | `try_files $uri =404` |
| `chmod 777` | будь-хто на сервері змінює сайт | `755` для тек, `644` для файлів |
| `root` у кожному `location` | різні сторінки з різних тек | один `root` у `server` |

## 12. Шпаргалка

```text
root /data;            /data + уся адреса
alias /data/;          /data/ + адреса без location
try_files a b =404;    останнє — не перевірка, а дія
403 на теці            немає index
403 на файлі           права, namei -m
404                    дивитися шлях у error.log
```

## 13. Задачі

**Рівень 1**

1. `root /srv/www;`, запит `/css/a.css`. Який шлях?
2. `location /css/ { alias /opt/theme/; }`, запит `/css/a.css`. Який шлях?
3. Чому `/docs` перетворилося на `/docs/`?
4. Що означає останній параметр `try_files`?
5. Який процес читає файли з диска?

**Рівень 2**

6. Чому тека без `index.html` дає 403, а не 404?
7. Напишіть конфігурацію для Vue, де `/api/` іде до застосунку на 3000, решта — файли.
8. Шрифт `.woff2` завантажується замість застосування. Де шукати?
9. Чому `types { text/markdown md; }` у `location` ламає CSS?
10. Права на файл `644`, а відповідь 403. Чому?

**Рівень 3**

11. Знайдіть вразливість: `location /static { alias /app/static/; }`. Покажіть запит і виправлення.
12. Чому оновлення сторінки `/orders/7` дає 404, а перехід за посиланням працює?
13. Після розгортання нової версії деякі користувачі бачать білий екран. Старі файли `/assets/` видалено. Поясніть і запропонуйте порядок розгортання.
14. `try_files $uri $uri/ /index.html =404;` — що тут зміниться порівняно зі звичайним варіантом?
15. Чому `error_page 404 https://…` шкодить пошуковій видачі?

## Відповіді

1. `/srv/www/css/a.css`.
2. `/opt/theme/a.css`.
3. На диску це тека; nginx додає риску, щоб відносні посилання рахувалися правильно.
4. Дія, якщо нічого не знайдено: внутрішній перехід, іменований блок або код.
5. Робочий, від імені користувача `nginx`.
6. Тека існує, але показати нічого: index немає, а список вимкнено.
7. `root /var/www/app; location / { try_files $uri /index.html; } location /api/ { proxy_pass http://127.0.0.1:3000; } location /assets/ { try_files $uri =404; }`
8. Чи є `font/woff2` у `mime.types` і чи підключено цей файл.
9. Замінює всю таблицю типів; CSS отримує `default_type`.
10. Немає права `x` на одній із тек шляху. Покаже `namei -m`.
11. `/static../config.py` прочитає `/app/config.py`. Виправлення: `location /static/`.
12. Перехід обробляє JavaScript без сервера, а оновлення просить у сервера неіснуючий файл. Потрібен `try_files … /index.html`.
13. У них відкрито старий `index.html`, що посилається на видалені файли. Спершу викладають нові файли, потім `index.html`, старі прибирають через кілька днів; `index.html` не кешують.
14. `/index.html` стає звичайною перевіркою файлу. Якщо його немає, буде чесне 404 замість циклу й 500.
15. Браузер отримує 302 і потім 200. Пошуковик вважає сторінку наявною.
