# Location — вибір блоку

Блок `location` визначає, що робити з певними адресами сайту. Збігтися можуть одразу кілька блоків, а працює один. Правила вибору короткі, але неочевидні, і саме на них спотикаються і в роботі, і на співбесідах.

Пов'язані нотатки: [[04 Віртуальні хости в nginx]], [[06 Статичні файли в nginx]], [[07 Return, rewrite та if у nginx]], [[Регулярні вирази — зміст]], [[Nginx — зміст]].

---

## 1. Види

| Запис | Назва | Коли збігається |
|---|---|---|
| `location = /login` | точний | адреса дорівнює рядку |
| `location ^~ /static/` | префікс без виразів | починається з рядка; вирази не перевіряти |
| `location ~ \.php$` | регулярний вираз | збіг з урахуванням регістру |
| `location ~* \.(png\|jpg)$` | регулярний вираз | збіг без урахування регістру |
| `location $variable` | предикат (1.31.5) | змінна непорожня й не `0` |
| `location /api/` | префікс | починається з рядка |
| `location @fallback` | іменований | лише внутрішні переходи |

Порівнюють **шлях без параметрів** (`$uri`): уже розкодований, зі згорнутими `//` та опрацьованими `..`. За `?page=2` вибрати `location` виразом не можна.

## 2. Алгоритм

```text
1. є точний (=)?                          → він, кінець
2. знайти НАЙДОВШИЙ префікс, запам'ятати
3. він позначений ^~ ?                    → він, кінець
4. регулярні вирази у порядку файлу       → перший збіг, кінець
5. предикати у порядку файлу              → перший істинний, кінець
6. інакше                                 → запам'ятаний префікс
```

Дві несподіванки: порядок префіксів у файлі **не** важливий, а порядок виразів важливий; і вираз перемагає навіть довший префікс.

### Ключовий приклад: хто обслужить картинку

`/etc/nginx/conf.d/shop.conf`:

```nginx
server {
    listen 80;
    server_name shop.test;

    location /                    { return 200 "A  prefix /\n"; }
    location = /                  { return 200 "B  exact /\n"; }
    location /docs/               { return 200 "C  prefix /docs/\n"; }
    location ^~ /static/          { return 200 "D  no-regex prefix /static/\n"; }
    location ~* \.(png|jpg)$      { return 200 "E  regex images\n"; }
    location ~ ^/docs/.*\.png$    { return 200 "F  regex docs png\n"; }
    location /docs/api/           { return 200 "G  prefix /docs/api/\n"; }
}
```

```bash
nginx -t -q && nginx -s reload
for p in / /about /docs/intro /docs/api/v1 /docs/api/logo.png /static/logo.png /logo.PNG /static '/docs/a.png?x=1'; do
  printf '%-22s ' "$p"; curl -s "http://shop.test$p"
done
```

```text
/                      B  exact /
/about                 A  prefix /
/docs/intro            C  prefix /docs/
/docs/api/v1           G  prefix /docs/api/
/docs/api/logo.png     E  regex images
/static/logo.png       D  no-regex prefix /static/
/logo.PNG              E  regex images
/static                A  prefix /
/docs/a.png?x=1        E  regex images
```

Розберімо `/docs/api/logo.png` трьома способами:

1. **За алгоритмом.** Точного немає. Найдовший префікс — G, без `^~`. Далі вирази по черзі: E збігся, кінець.
2. **Методом виключення.** G міг би виграти лише з `^~`. F теж збігається, але стоїть нижче за E. A та C коротші.
3. **Експериментом.** Поміняйте E та F місцями, і відповість F. Допишіть `^~` до G, і відповість G. Поміняйте місцями A та C, і не зміниться нічого.

**Урок:** серед префіксів перемагає довжина, серед виразів — порядок, а між ними — вираз, якщо його не заборонено через `^~`.

Зверніть увагу на `/static`: без косої риски наприкінці це вже не `/static/`, тож спрацював блок A.

## 3. Кілька способів зрозуміти

- **Адреса на конверті.** Спершу шукають точну квартиру (`=`), далі найдокладнішу адресу (префікс), а потім перевіряють список особливих вказівок (вирази), які її перекривають. `^~` — напис «особливі вказівки не застосовувати».
- **CSS навпаки.** У CSS точніший селектор перемагає. Тут довгий точний префікс програє короткому виразу.
- **Код.** `exact ?? (prefix.noRegex ? prefix : regexes.find(match) ?? predicates.find(truthy) ?? prefix)`.

## 4. Коса риска наприкінці

| Блок | `/api` | `/api/` | `/api/users` | `/apiary` |
|---|---|---|---|---|
| `location /api` | так | так | так | **так** |
| `location /api/` | ні | так | так | ні |
| `location = /api` | так | ні | ні | ні |

`location /api` несподівано захоплює `/apiary` та `/api-old`. Тому пишуть `/api/`, а для адреси без риски додають точний блок або покладаються на автоматичне перенаправлення: якщо в `location /api/` стоїть `proxy_pass`, запит `/api` отримає 301 на `/api/`.

## 5. Вкладені блоки

```nginx
server {
    listen 81;

    location ^~ /files/ {
        add_header X-Zone files;

        location ~* \.pdf$ {
            return 200 "pdf\n";
        }
        return 200 "file\n";
    }

    location ~* \.pdf$ {
        return 200 "outer pdf\n";
    }
}
```

```bash
nginx -t -q && nginx -s reload
for p in /files/a.txt /files/a.pdf /a.pdf; do printf '%-14s ' $p; curl -s http://127.0.0.1:81$p; done
```

```text
/files/a.txt   file
/files/a.pdf   pdf
/a.pdf         outer pdf
```

Вкладений вираз діє лише всередині свого префікса. Це найчистіший спосіб сказати «особливе правило для PDF, але тільки тут». `^~` зовні забороняє загальні вирази, вкладені перевіряються далі.

## 6. Предикати

З версії 1.31.5 `location` приймає змінну. Блок обирається, коли вона непорожня й не дорівнює `0`. Раніше вибір за методом, заголовком чи параметром робили через `if`.

```nginx
map $http_accept $wants_json {
    ~application/json 1;
}

server {
    listen 82;

    location $wants_json {
        return 200 "{\"format\":\"json\"}\n";
    }

    location $arg_debug {
        return 200 "debug view\n";
    }

    location /items/ {
        return 200 "html view\n";
    }

    location = /health {
        return 200 "ok\n";
    }
}
```

```bash
nginx -t -q && nginx -s reload
curl -s http://127.0.0.1:82/items/
curl -s -H 'Accept: application/json' http://127.0.0.1:82/items/
curl -s 'http://127.0.0.1:82/items/?debug=1'
curl -s 'http://127.0.0.1:82/items/?debug=0'
curl -s -H 'Accept: application/json' http://127.0.0.1:82/health
```

```text
html view
{"format":"json"}
debug view
html view
ok
```

Точний блок виграв навіть в істинного предиката. У старіших версіях такий файл не запуститься, тож перевіряйте `nginx -v`.

## 7. Іменовані й внутрішні блоки

`location @name` не доступний ззовні. До нього переходять `try_files` та `error_page`:

```nginx
server {
    listen 83;
    root /var/www/shop;

    location / {
        try_files $uri @app;
    }

    location @app {
        return 200 "app handles $uri\n";
    }

    location /private/ {
        internal;
        return 200 "private\n";
    }

    location = /door {
        rewrite ^ /private/room last;
    }
}
```

```bash
mkdir -p /var/www/shop; echo 'static file' > /var/www/shop/a.txt
nginx -t -q && nginx -s reload
curl -s http://127.0.0.1:83/a.txt
curl -s http://127.0.0.1:83/orders/7
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:83/private/room
curl -s http://127.0.0.1:83/door
```

```text
static file
app handles /orders/7
404
private
```

`internal` віддає 404 на прямі запити й пускає лише внутрішні переходи. Після внутрішнього переходу пошук `location` починається **заново** з новою адресою.

## 8. Регулярні вирази

- Діалект PCRE2, як у PHP. Краще якорити: `^/user/\d+$`, а не `/user/\d+`.
- Вираз із `{` або `}` беруть у лапки: `location ~ "^/\d{4}/"`.
- Групи доступні як `$1`, `$2`; іменовані `(?<id>\d+)` — як `$id`. Іменовані надійніші: наступний вираз перезапише `$1`.

```nginx
server {
    listen 84;

    location ~ "^/(?<year>\d{4})/(?<slug>[a-z-]+)$" {
        return 200 "year=$year slug=$slug\n";
    }
}
```

```bash
nginx -t -q && nginx -s reload
curl -s http://127.0.0.1:84/2026/hello-world
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:84/26/hello
```

```text
year=2026 slug=hello-world
404
```

Пишіть якнайбільше префіксів і якнайменше виразів: їхня поведінка не залежить від порядку у файлі.

## 9. Як дізнатися, який блок спрацював

```nginx
location /docs/ {
    add_header X-Debug-Location docs always;
}
```

Або журнал налагодження (`error_log … debug;`), де є рядки `test location` та `using configuration`. Для складних файлів перший спосіб швидший.

## 10. Передбачте

1. `location /img/ { … }` і `location ~* \.png$ { return 403; }`. Що отримає `/img/a.png`?

   *Міркування:* вираз перемагає префікс, отже 403. Щоб тека перемогла — `^~ /img/`.

2. `location = /api` і запит `/api?x=1`.

   *Міркування:* параметри не беруть участі, збіг точний.

3. `location ~ /admin` і запит `/docs/admin-guide`.

   *Міркування:* вираз без `^` шукає підрядок, тому збігається. Потрібно `^/admin`.

## 11. Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `location /admin` для захисту, а нижче `location ~ \.php$` | `/admin/x.php` обминає захист | `location ^~ /admin/` із вкладеним виразом |
| Надія на порядок префіксів | «я ж поставив вище» | перемагає довжина |
| Вираз без `^` чи екранованої крапки | зайві збіги | `^/v1/`, `\.js$` |
| `location ~ \.(jpg)?id=` | ніколи не збігається | параметри — через `$arg_id` |
| `{4}` без лапок | помилка синтаксису | вираз у лапках |

Перший рядок таблиці — справжня вразливість багатьох сайтів на PHP.

## 12. Шпаргалка

```text
=     точний, найперший
^~    префікс, вирази не дивитися
~     вираз, регістр важливий
~*    вираз, регістр неважливий
$v    предикат, 1.31.5+
без   префікс, найдовший
@     іменований, лише зсередини
порядок у файлі важливий лише для виразів і предикатів
```

## 13. Задачі

**Рівень 1**

1. Який вид `location` перевіряють першим?
2. Що перемагає: `/images/` чи `/`?
3. Чи бачить `location` параметри запиту?
4. Чим `~` відрізняється від `~*`?
5. Для чого `internal`?

**Рівень 2**

Для задач 6–9: `location / {A}`, `location /api/ {B}`, `location ~ \.json$ {C}`, `location ^~ /assets/ {D}`, `location = /api/ping {E}`.

6. `/api/data.json`?
7. `/assets/data.json`?
8. `/api/ping`?
9. `/api`?
10. Перепишіть `location /user` так, щоб він не захоплював `/users`.

**Рівень 3**

11. Захистіть `/admin/` паролем так, щоб `/admin/tool.php` теж був захищений і виконувався PHP.
12. Чому заміна двох виразів місцями може змінити поведінку, а двох префіксів — ні?
13. Напишіть блок для `/2026/12/hello`, який дає змінні `$y`, `$m`, `$slug`.
14. Як без `if` віддати інший блок запитам з `?preview=1`?
15. Запит `//api///users/../ping`. З яким `$uri` працюватиме пошук?

## Відповіді

1. Точний `=`.
2. `/images/`, бо довший.
3. Ні, лише шлях.
4. `~*` не зважає на регістр.
5. Блок доступний лише внутрішнім переходам; ззовні 404.
6. C: вираз перемагає префікс B.
7. D: `^~` забороняє вирази.
8. E.
9. A: `/api` не починається з `/api/`. Якби в B був `proxy_pass`, прийшло б перенаправлення 301.
10. `location /user/` разом із `location = /user` або `location ~ ^/user(/|$)`.
11. `location ^~ /admin/ { auth_basic …; location ~ \.php$ { fastcgi_pass …; } }`: пароль успадковується вкладеним блоком.
12. Вирази перевіряють до першого збігу, а серед префіксів шукають найдовший.
13. `location ~ "^/(?<y>\d{4})/(?<m>\d{2})/(?<slug>[a-z0-9-]+)$"`.
14. `location $arg_preview { … }` (1.31.5+).
15. `/api/ping`: подвійні риски згорнуто, `..` прибрало `users`.
