# Структура конфігурації nginx

Конфігурація nginx схожа на код, але виконується не згори вниз. Це дерево налаштувань: для кожного запиту nginx знаходить у ньому потрібну гілку й збирає правила з усіх її рівнів. Хто цього не знає, додає рядок в одному місці й дивується, чому зник рядок з іншого.

Пов'язані нотатки: [[01 Що таке nginx]], [[03 Процеси й сигнали nginx]], [[04 Віртуальні хости в nginx]], [[05 Location — вибір блоку]], [[Nginx — зміст]].

---

## 1. Директиви й блоки

```nginx
worker_processes auto;

events {
    worker_connections 1024;
}

http {
    include mime.types;

    server {
        listen 80;
        server_name shop.test;

        location / {
            root /var/www/shop;
        }
    }
}
```

- **Проста директива**: ім'я, параметри через пробіл, крапка з комою наприкінці.
- **Блокова директива**: ім'я, параметри, фігурні дужки. Блок, у який вкладають інші, називають **контекстом**.
- Коментар починається з `#`.
- Рядок із пробілом, `;`, `{` чи `}` беруть у лапки, одинарні або подвійні. Змінні підставляються в обох.

```text
main                     процеси, користувач, журнал помилок
├── events               як обробляти з'єднання
├── http                 усе про HTTP
│   ├── upstream         група серверів для проксі
│   ├── map, geo         обчислення змінних
│   └── server           один сайт
│       └── location     частина адрес сайту
│           └── if, limit_except
└── stream               TCP та UDP
```

Кожна директива дозволена лише в певних контекстах. У документації це рядок `Context:`.

## 2. Успадкування

Правило одне: **нижчий рівень отримує значення з вищого, якщо сам такої директиви не має**. Складність у тому, що директиви бувають двох видів.

| Вид | Приклади | Що робить нижчий рівень |
|---|---|---|
| Одне значення | `root`, `index`, `gzip`, `proxy_read_timeout`, `client_max_body_size` | замінює |
| Список | `add_header`, `proxy_set_header`, `access_log`, `error_page`, `fastcgi_param` | **замінює весь список**, а не доповнює |
| Дія | `return`, `rewrite`, `proxy_pass`, `try_files` | `proxy_pass` та `try_files` не успадковуються у вкладений `location` |

### Ключовий приклад: заголовок, що зник

`/etc/nginx/conf.d/shop.conf`:

```nginx
server {
    listen 80;
    server_name shop.test;
    add_header X-Frame-Options DENY;
    add_header X-Content-Type-Options nosniff;

    location / {
        return 200 "home\n";
    }

    location /api/ {
        add_header Cache-Control no-store;
        return 200 "api\n";
    }
}
```

```bash
nginx -t && nginx -s reload
echo "--- /";     curl -sI http://shop.test/     | grep -iE '^(x-|cache)'
echo "--- /api/"; curl -sI http://shop.test/api/ | grep -iE '^(x-|cache)'
```

```text
nginx: the configuration file /etc/nginx/nginx.conf syntax is ok
nginx: configuration file /etc/nginx/nginx.conf test is successful
--- /
X-Frame-Options: DENY
X-Content-Type-Options: nosniff
--- /api/
Cache-Control: no-store
```

Захисні заголовки для `/api/` зникли, хоча їх ніхто не видаляв. Три погляди на причину:

1. **Дерево.** `location /api/` має власний список `add_header`, тому на рівень вище nginx не дивиться.
2. **Код.** Це не `list.push(...)`, а `list = own.length ? own : parent`.
3. **Експеримент.** Приберіть рядок `Cache-Control`, і обидва захисні заголовки повернуться.

Виправлення з версії 1.29.3 — `add_header_inherit merge;`, яке додає списки:

```bash
sed -i 's|server_name shop.test;|server_name shop.test;\n    add_header_inherit merge;|' /etc/nginx/conf.d/shop.conf
nginx -t && nginx -s reload
curl -sI http://shop.test/api/ | grep -iE '^(x-|cache)'
```

```text
nginx: the configuration file /etc/nginx/nginx.conf syntax is ok
nginx: configuration file /etc/nginx/nginx.conf test is successful
Cache-Control: no-store
X-Frame-Options: DENY
X-Content-Type-Options: nosniff
```

У старших версіях список повторюють або тримають в окремому файлі й підключають через `include` у кожному блоці, де є власний `add_header`.

**Урок:** щойно ви пишете в `location` директиву-список, усі її рядки з вищих рівнів перестають діяти. Перевіряйте підсумок через `curl -I`, а не очима у файлі.

## 3. Кілька способів думати про конфігурацію

- **Правові акти.** `http` — закон країни, `server` — правила міста, `location` — правила будинку. Діє найближчий рівень, який щось про це каже.
- **CSS.** Вкладені блоки схожі на каскад, але для списків властивість нижнього селектора скасовує всю групу, а не одне значення.
- **Дані, а не програма.** Порядок рядків `root`, `gzip`, `proxy_set_header` у блоці нічого не змінює. Порядок має значення лише в кількох місцях: регулярні `location`, `rewrite`, `if`, `set`, `allow` і `deny`, рядки `include`.

## 4. include

```nginx
http {
    include /etc/nginx/mime.types;
    include /etc/nginx/conf.d/*.conf;
}
```

`include` просто вставляє текст файлів. Наслідки:

- файли за маскою йдуть в **алфавітному** порядку, тому їх іноді нумерують: `00-limits.conf`, `10-shop.conf`;
- вміст мусить бути дозволеним у місці вставки: у `conf.d` лежить уміст `http`, тож блок `http { }` там дасть помилку;
- відсутній файл — помилка, а маска без збігів — ні;
- відносний шлях рахується від теки з `nginx.conf`.

Повторювані набори рядків виносять у `snippets`:

`/etc/nginx/snippets/security.conf`:

```nginx
add_header X-Content-Type-Options nosniff always;
add_header Referrer-Policy strict-origin-when-cross-origin always;
```

```nginx
location /api/ {
    include snippets/security.conf;
    add_header Cache-Control no-store always;
}
```

## 5. Перевірка

| Команда | Що робить |
|---|---|
| `nginx -t` | перевіряє синтаксис і наявність файлів |
| `nginx -T` | те саме й друкує **всю** конфігурацію з усіх `include` |
| `nginx -T \| grep -n 'server_name'` | швидко знайти, де щось оголошено |
| `nginx -t -c /tmp/test.conf` | перевірити інший головний файл |

Три найчастіші помилки та їхні повідомлення:

```bash
check() { printf '%s\n' "$1" > /etc/nginx/conf.d/bad.conf; nginx -t 2>&1 | head -1; rm /etc/nginx/conf.d/bad.conf; }
check 'server { listen 8001 }'
check 'server { listen 8001; prox_pass http://127.0.0.1; }'
check 'proxy_pass http://127.0.0.1:3000;'
check 'server { listen 8001; location / { return 200; }'
check 'http { }'
```

```text
nginx: [emerg] unexpected "}" in /etc/nginx/conf.d/bad.conf:1
nginx: [emerg] unknown directive "prox_pass" in /etc/nginx/conf.d/bad.conf:1
nginx: [emerg] "proxy_pass" directive is not allowed here in /etc/nginx/conf.d/bad.conf:1
nginx: [emerg] unexpected end of file, expecting "}" in /etc/nginx/conf.d/bad.conf:2
nginx: [emerg] "http" directive is not allowed here in /etc/nginx/conf.d/bad.conf:1
```

Пропущена крапка з комою часто повідомляє про **наступний** рядок: nginx читає далі, вважаючи його параметром. Дивіться рядок із помилки й попередній.

`nginx -t` не знає, чи правильна логіка. Він не помітить, що `root` вказує в порожню теку або що `location` перекрито іншим.

## 6. Одиниці виміру

| Запис | Значення |
|---|---|
| `8k`, `10m`, `1g` | розмір: кілобайти, мегабайти, гігабайти (`g` лише для деяких директив) |
| `500ms`, `30s`, `5m`, `1h`, `7d`, `1M`, `1y` | час |
| `1h 30m` | складений час, у лапках: `"1h 30m"` |
| `60` | для часу — секунди, для розміру — байти |

`m` означає хвилини в часі й мегабайти в розмірі, `M` у часі — місяць. Пишіть одиницю завжди: `proxy_read_timeout 60s` зрозуміліше за `60`.

## 7. Змінні

Змінна починається з `$` і обчислюється для кожного запиту в момент використання.

```nginx
server {
    listen 80;
    server_name app.test;

    set $region eu;

    location / {
        return 200 "method=$request_method uri=$uri args=$args lang=$arg_lang ua=$http_user_agent region=$region\n";
    }
}
```

```bash
nginx -s reload
curl -A tester 'http://app.test/items?id=7&lang=uk'
```

```text
method=GET uri=/items args=id=7&lang=uk lang=uk ua=tester region=eu
```

Імена `$arg_…`, `$http_…`, `$cookie_…` будуються з назви параметра, заголовка чи cookie: малі літери, дефіс стає підкресленням. Повний розбір — у [[08 Змінні, map і geo в nginx]].

Змінні дозволено не скрізь: `listen`, `server_name`, `worker_processes`, `include` їх не приймають. Конфігурація не є шаблоном. Коли потрібні змінні оточення, файл генерують перед запуском, наприклад через `envsubst` ([[27 Nginx у Docker і Kubernetes]]).

## 8. Порядок у проєкті

```text
/etc/nginx/
├── nginx.conf              загальне: процеси, журнали, gzip
├── conf.d/
│   ├── 00-maps.conf        map, limit_req_zone, upstream
│   ├── shop.conf           один файл — один сайт
│   └── admin.conf
└── snippets/
    ├── proxy.conf          набір proxy_set_header
    ├── security.conf       захисні заголовки
    └── tls.conf            параметри TLS
```

Теку тримають у Git, зміни проходять `nginx -t` у CI. Конфігурація на сервері, яку правили руками, з часом перестає відповідати жодному опису.

## 9. Передбачте

1. У `http` написано `root /a;`, у `server` — `root /b;`, у `location /x/` нічого. Де шукатиметься `/x/1.txt`?

   *Міркування:* найближчий рівень зі значенням — `server`. Шлях `/b/x/1.txt`.

2. У `server` п'ять рядків `proxy_set_header`, у `location` один. Скільки заголовків піде до застосунку з ваших шести?

   *Міркування:* один. Список у `location` замінив список `server`.

3. `nginx -t` успішний, а після `reload` сайт поводиться по-старому. Де шукати?

   *Міркування:* можливо, запит обслуговує інший `server`. `nginx -T | grep server_name` покаже всі, також чи підключено ваш файл узагалі.

## 10. Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `add_header` у `location` поверх загальних | захисні заголовки зникають | `add_header_inherit merge` або `include snippets/…` |
| Пропущена `;` | помилка вказує на інше місце | дивитися попередній рядок |
| `http { }` у файлі `conf.d` | `"http" directive is not allowed here` | писати одразу `server` |
| Змінна оточення `$PORT` у конфігурації | `unknown "port" variable` | `envsubst` до запуску |
| Резервна копія `shop.conf.bak.conf` у `conf.d` | підключається й конфліктує | інше розширення або Git |

## 11. Шпаргалка

```text
nginx -t                      перевірити
nginx -T                      надрукувати все
nginx -s reload               застосувати
контексти                     main > http > server > location
одне значення                 нижчий рівень замінює
список                        нижчий рівень замінює ВЕСЬ список
add_header_inherit merge      скласти списки заголовків (1.29.3+)
```

## 12. Задачі

**Рівень 1**

1. Чим проста директива відрізняється від блокової?
2. У якому контексті оголошують `server`?
3. Що друкує `nginx -T`?
4. Що означає `5m` у `proxy_read_timeout` і в `client_max_body_size`?
5. Як отримати параметр `page` з рядка запиту?

**Рівень 2**

6. Чому в `conf.d/shop.conf` не можна писати `http { … }`?
7. У `server` є `access_log /a.log;`, у `location` — `access_log /b.log;`. Куди піде запис?
8. Додайте до `location /api/` заголовок так, щоб загальні лишилися (два способи).
9. Два файли в `conf.d`: `b.conf` та `a.conf`. Який прочитається першим і коли це важливо?
10. Чому `listen $PORT;` не працює?

**Рівень 3**

11. `nginx -t` каже `unexpected "}" in shop.conf:7`, а рядок 7 правильний. Де помилка?
12. У `http` задано `gzip on;`, у `server` — `gzip off;`, у `location /js/` — `gzip on;`. Що буде для `/js/a.js` і `/css/a.css`?
13. Чому порядок `root` і `gzip` неважливий, а порядок `rewrite` важливий?
14. Напишіть команду, яка покаже всі порти, що їх слухає конфігурація.
15. Поясніть, чому зміна через `sed` прямо на сервері шкідлива навіть тоді, коли працює.

## Відповіді

1. Проста закінчується `;`, блокова містить інші директиви у `{ }`.
2. У `http` (для TCP та UDP — у `stream`).
3. Усю конфігурацію після підключення `include`, попередньо перевіривши її.
4. П'ять хвилин і п'ять мегабайтів.
5. `$arg_page`.
6. Файли `conf.d` вставляються вже всередину `http`.
7. Лише в `/b.log`: список замінено. Щоб писати в обидва, указують обидва рядки в `location`.
8. `add_header_inherit merge;` або `include` спільного файлу в цьому `location`.
9. `a.conf`. Важливо, коли порядок має значення: перший `server` на порту стає типовим.
10. `listen` не приймає змінних, а змінні оточення nginx не підставляє.
11. Швидше за все, у рядку 6 бракує `;`.
12. Для `/js/a.js` стиснення ввімкнено, для `/css/a.css` вимкнено.
13. Перші — дані, їх читають за назвою. `rewrite` — інструкції, які виконуються по черзі й змінюють адресу для наступних.
14. `nginx -T 2>/dev/null | grep -E '^\s*listen' | sort -u`.
15. Ніхто не знатиме про зміну, наступне розгортання її зітре, а повторити сервер із нуля не вдасться.
