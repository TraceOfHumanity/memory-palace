# Return, rewrite та if у nginx

Сайти змінюють адреси, переїжджають на HTTPS, об'єднують домени. Старі посилання при цьому мають працювати. Для цього в nginx є `return`, `rewrite` та `if`. Перше просте й надійне, друге потрібне рідше, ніж здається, а третє вміє дивувати.

Пов'язані нотатки: [[05 Location — вибір блоку]], [[08 Змінні, map і geo в nginx]], [[14 HTTP — повідомлення]], [[Регулярні вирази — зміст]], [[Nginx — зміст]].

---

## 1. Перенаправлення чи переписування

| | Перенаправлення | Внутрішнє переписування |
|---|---|---|
| Хто дізнається | браузер: адреса змінюється | ніхто: адреса та сама |
| Запитів | два | один |
| Директива | `return 301 …` | `rewrite … last`, `try_files` |
| Коли | адреса змінилася назавжди чи на час | адреса зовні й шлях усередині різні |

## 2. return

```nginx
return 301 https://$host$request_uri;
return 200 "ok\n";
return 404;
return 444;
```

| Код | Назавжди | Метод зберігається | Застосування |
|---|---|---|---|
| 301 | так | ні: POST може стати GET | постійна зміна адреси |
| 302 | ні | ні | тимчасово |
| 307 | ні | так | тимчасово, для форм і API |
| 308 | так | так | постійно, для форм і API |

Браузер пам'ятає 301 і 308 дуже довго. Помилкове постійне перенаправлення з сервера вже не виправити: клієнт більше не питає. Тому спершу ставлять 302, перевіряють, потім замінюють на 301.

### Ключовий приклад: HTTP на HTTPS і один домен

`/etc/nginx/conf.d/redirects.conf`:

```nginx
server {
    listen 80;
    server_name shop.test www.shop.test;
    return 301 https://shop.test$request_uri;
}
```

```bash
nginx -t -q && nginx -s reload
go() { curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "$@"; }
go 'http://shop.test/catalog?page=2&sort=price'
go 'http://www.shop.test/a%20b'
```

```text
301 https://shop.test/catalog?page=2&sort=price
301 https://shop.test/a%20b
```

Чому саме `$request_uri`:

1. **За вмістом.** `$request_uri` — адреса, як її надіслав клієнт: з параметрами й кодуванням `%20`. `$uri` — розкодована й без параметрів.
2. **За втратами.** З `$uri` зникли б `?page=2&sort=price`.
3. **За безпекою.** `$uri` містить розкодований перенос рядка `%0a`, і зловмисник додав би власні заголовки до відповіді. `$request_uri` його не розкодовує.

**Урок:** для перенаправлення беріть `$request_uri`, а домен пишіть словами. `$host` доречний лише там, де є типовий блок для невідомих імен.

```nginx
server {
    listen 81;
    location / { return 302 https://shop.test$uri; }
}
```

```bash
nginx -s reload
curl -s -D - -o /dev/null 'http://127.0.0.1:81/x%0d%0aSet-Cookie:%20admin=1' | tr -d '\r' | grep -iE 'location|cookie'
```

```text
Location: https://shop.test/x
Set-Cookie: admin=1
```

`Set-Cookie` став окремим заголовком: клієнт підписав собі cookie від імені вашого сайту.

## 3. Багато перенаправлень: map

Після перероблення сайту треба перенести сотні адрес. Замість сотні `location`:

```nginx
map $uri $moved_to {
    /about.php          /about;
    /shop/index.php     /catalog;
    ~^/news/(\d+)\.html /blog/$1;
}

server {
    listen 82;

    if ($moved_to) {
        return 301 $moved_to$is_args$args;
    }

    location / { return 200 "page $uri\n"; }
}
```

```bash
nginx -t -q && nginx -s reload
go 'http://127.0.0.1:82/about.php?x=1'; go http://127.0.0.1:82/news/17.html; curl -s http://127.0.0.1:82/about
```

```text
301 http://127.0.0.1:82/about?x=1
301 http://127.0.0.1:82/blog/17
page /about
```

Точні рядки шукаються за хеш-таблицею, тисяча рядків не сповільнить сервер. Перелік зручно винести: `include /etc/nginx/redirects.map;`.

## 4. rewrite

```nginx
rewrite ^/user/(\d+)$ /profile?id=$1 last;
```

Вираз порівнюється з `$uri`, друга частина — нова адреса. Старі параметри додаються наприкінці; щоб відкинути їх, ставлять `?` наприкінці.

| Прапорець | Що далі |
|---|---|
| `last` | припинити `rewrite`, шукати `location` заново |
| `break` | припинити `rewrite`, лишитися в цьому `location` |
| `redirect` | відповісти 302 |
| `permanent` | відповісти 301 |
| без прапорця | виконувати наступні `rewrite` |

```nginx
server {
    listen 83;
    root /var/www/site;

    location /a/ {
        rewrite ^/a/(.*)$ /b/$1 last;
    }

    location /c/ {
        rewrite ^/c/(.*)$ /b/$1 break;
    }

    location /b/ {
        return 200 "location b: $uri?$args\n";
    }
}
```

```bash
mkdir -p /var/www/site/b; echo 'file from disk' > /var/www/site/b/1.txt
nginx -t -q && nginx -s reload
curl -s 'http://127.0.0.1:83/a/1.txt?x=1'
curl -s 'http://127.0.0.1:83/c/1.txt'
```

```text
location b: /b/1.txt?x=1
file from disk
```

- `last`: адреса стала `/b/1.txt`, пошук почався заново, спрацював `location /b/`.
- `break`: адреса та сама нова, але блок лишився `/c/`, тому nginx віддав **файл** з диска.

**Коли що.** На рівні `server` використовують `last`. У `location` з `proxy_pass` чи `root` — `break`.

Для перенаправлень `return` кращий: не потрібен вираз, намір видно одразу.

## 5. if

```nginx
if ($request_method = POST) { return 405; }
if ($http_user_agent ~* "badbot") { return 403; }
if (!-f $request_filename) { return 404; }
```

| Умова | Приклад |
|---|---|
| змінна непорожня й не `0` | `if ($arg_debug)` |
| рівність рядків | `=`, `!=` |
| вираз | `~`, `~*`, `!~`, `!~*` |
| файл, тека, будь-що, виконуваний | `-f`, `-d`, `-e`, `-x` |

Немає `else`, `and`, `or`, вкладення.

### Чому кажуть «if — це зло»

`if` у `location` — не умова, а **прихований вкладений location**. Якщо умова істинна, запит обробляється в ньому, і частина налаштувань зовнішнього блоку зникає:

```nginx
server {
    listen 84;
    root /var/www/site;

    location /one/ {
        set $a 1;
        if ($a = 1) { add_header X-First 1; }
        if ($a = 1) { add_header X-Second 2; }
        return 204;
    }

    location /two/ {
        try_files /b/1.txt =404;
        if ($a = "") { set $b 1; }
    }
}
```

```bash
nginx -s reload
curl -sI http://127.0.0.1:84/one/ | grep -E '^X-'
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:84/two/x
```

```text
X-Second: 2
404
```

Два `if` не склалися: діє лише останній прихований блок. У другому прикладі `try_files` мовчки перестав працювати, хоча `if` лише створював змінну.

**Безпечно всередині if у location:** `return …;` і `rewrite … last;`. На рівні `server` `if` поводиться передбачувано, бо виконується до вибору `location`.

**Чим замінити:**

| Бажання | Замість `if` |
|---|---|
| файл є чи немає | `try_files` |
| інший домен | окремий `server` |
| різні значення за умовою | `map` |
| дозволити лише деякі методи | `limit_except GET POST { deny all; }` |
| інша поведінка за заголовком чи параметром | `location $variable` (1.31.5+) |

Дві умови разом складають через `map` із рядка:

```nginx
map "$request_method:$http_x_role" $blocked {
    default        0;
    "DELETE:guest" 1;
}
```

## 6. Кілька способів думати

- **Пошта.** `return 301` — «адресат переїхав, ось нова адреса»: лист повертається до відправника. `rewrite` — сортувальник тихо переклеює наліпку, відправник не знає.
- **Мінімальний засіб.** Питайте по черзі: чи вистачить окремого `server`? `location`? `return`? `try_files`? `map`? Лише потім `rewrite`, останнім — `if`.
- **Дві мови в одному файлі.** Більшість директив описують, *як має бути*. `set`, `if`, `rewrite`, `return` — маленька програма, що виконується згори вниз. Змішування двох мов і породжує сюрпризи.

## 7. Порядок обробки запиту

```text
server: rewrite, if, set, return
вибір location
location: rewrite, if, set, return      (нова адреса → вибір знову, не більше 10 разів)
обмеження: limit_req, limit_conn
доступ: allow/deny, auth_basic, auth_request
try_files
вміст: proxy_pass, статичний файл, index
журнал
```

Фази виконуються в такому порядку **незалежно** від порядку рядків. Тому `return` у `location` спрацює раніше за `deny` чи `auth_basic`:

```nginx
server {
    listen 85;
    location / {
        deny all;
        return 200 "return wins\n";
    }
}
```

```bash
nginx -s reload; curl -s http://127.0.0.1:85/
```

```text
return wins
```

## 8. Передбачте

1. `rewrite ^/old$ /new last;` і `location /new { rewrite ^ /old last; }`.

   *Міркування:* нескінченне коло. Після 10 внутрішніх переходів — 500.

2. `return 301 /new;` без домену. Що в `Location`?

   *Міркування:* nginx допише схему, ім'я та порт: `http://shop.test/new`. За зовнішнім проксі з HTTPS це дасть `http`. Допомагає `absolute_redirect off;`.

3. Форма надсилає POST на `http://`, сервер відповідає 301 на `https://`.

   *Міркування:* браузер повторить запит як GET, дані форми зникнуть. Потрібен 308 і виправлена адреса форми.

## 9. Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `return 301 https://$host$uri` | втрата параметрів, впровадження заголовків | `$request_uri` |
| Одразу 301 на пробу | браузери запам'ятали помилку | спершу 302 |
| `if` для наявності файлу | зайві перевірки, збої | `try_files` |
| Захист через `deny` разом з `return` | доступ відкритий | захищати блок із `proxy_pass` чи файлами |
| `rewrite … permanent` для всього | повільніше й нечитабельно | `return 301` |

## 10. Шпаргалка

```text
return 301 https://shop.test$request_uri;   усе на HTTPS
301/302                                      метод може змінитися
308/307                                      метод зберігається
rewrite … last                               шукати location знову
rewrite … break                              лишитися тут
$uri                                         розкодований, без ?args
$request_uri                                 як надіслав клієнт
absolute_redirect off;                       Location без домену
```

## 11. Задачі

**Рівень 1**

1. Чим 301 відрізняється від 302?
2. Який код зберігає метод POST назавжди?
3. Що робить `rewrite … last`?
4. Чому `$request_uri`, а не `$uri`?
5. Які дві дії безпечні в `if` усередині `location`?

**Рівень 2**

6. Перенаправте `/blog/ID` на `https://blog.test/posts/ID`.
7. Замініть без `if`: якщо файлу немає, віддати його з порту 3000.
8. Напишіть `map`, що переводить `/en/…` на `/…?lang=en`.
9. Чому `rewrite ^/x(.*)$ /y$1;` зберіг параметри, і як їх відкинути?
10. Дозвольте лише GET і HEAD для `/docs/`.

**Рівень 3**

11. Поясніть, чому `deny all; return 200;` пропускає всіх.
12. Сайт стоїть за балансувальником хмари з TLS і потрапляє в нескінченне перенаправлення на HTTPS. Чому і як виправити?
13. Перепишіть: `if ($host = 'www.shop.test') { rewrite ^/(.*)$ https://shop.test/$1 permanent; }`.
14. Чому тисяча рядків у `map` швидша за тисячу `rewrite`?
15. Як перевірити 400 перенаправлень після перенесення сайту?

## Відповіді

1. 301 постійний, браузер і пошуковик його запам'ятовують; 302 тимчасовий.
2. 308.
3. Змінює адресу й починає пошук `location` заново.
4. Зберігає параметри й кодування, не дає впровадити заголовки.
5. `return` і `rewrite … last`.
6. `location ~ ^/blog/(?<id>\d+)$ { return 301 https://blog.test/posts/$id; }`
7. `try_files $uri @app;` та `location @app { proxy_pass http://127.0.0.1:3000; }`.
8. `map $uri $en { ~^/en(/.*)$ $1?lang=en; }` і `if ($en) { return 301 $en; }`.
9. Nginx дописує старі параметри. `rewrite ^/x(.*)$ /y$1?;` їх відкидає.
10. `location /docs/ { limit_except GET { deny all; } }`: дозвіл GET охоплює і HEAD.
11. `return` виконується у фазі rewrite, а `deny` — у пізнішій фазі доступу, до якої запит не доходить.
12. Балансувальник звертається до nginx по HTTP, той щоразу бачить `$scheme = http`. Перевіряти `$http_x_forwarded_proto` або перенаправляти на самому балансувальнику.
13. `server { server_name www.shop.test; return 301 https://shop.test$request_uri; }`
14. `map` шукає точні рядки за хешем, `rewrite` перевіряє вирази по одному.
15. Скрипт, що читає список пар і порівнює `curl -s -o /dev/null -w '%{http_code} %{redirect_url}'` з очікуваним.
