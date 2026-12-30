# Змінні, map і geo в nginx

Коли поведінка залежить від країни, пристрою, методу чи cookie, перша думка — написати кілька `if`. У nginx для цього є кращий інструмент: таблиця, яка перетворює одне значення на інше. Одна змінна на вході, одна на виході, жодних умов.

Пов'язані нотатки: [[02 Структура конфігурації nginx]], [[07 Return, rewrite та if у nginx]], [[20 Журнали nginx]], [[Nginx — зміст]].

---

## 1. Вбудовані змінні

| Група | Змінна | Приклад |
|---|---|---|
| Запит | `$request_method`, `$scheme`, `$server_protocol` | `GET`, `https`, `HTTP/2.0` |
| Адреса | `$request_uri`, `$uri`, `$args`, `$is_args` | `/a%20b?x=1`, `/a b`, `x=1`, `?` |
| Ім'я | `$host`, `$server_name`, `$server_port` | `shop.test`, `443` |
| Клієнт | `$remote_addr`, `$http_user_agent`, `$remote_user` | `203.0.113.7` |
| За іменем | `$arg_page`, `$cookie_sid`, `$http_x_token` | параметр, cookie, заголовок |
| Відповідь | `$status`, `$body_bytes_sent`, `$sent_http_content_type` | `200` |
| Час | `$request_time`, `$msec`, `$time_iso8601` | `0.012` |
| Застосунок | `$upstream_addr`, `$upstream_status`, `$upstream_response_time` | `127.0.0.1:3000` |
| Різне | `$request_id`, `$connection`, `$pid` | 32 шістнадцяткові цифри |

Заголовок `X-Request-ID` стає `$http_x_request_id`: малі літери, `-` стає `_`.

Змінні обчислюються **ліниво**: доки ніхто не прочитав, роботи немає. Тому сотня `map` на рівні `http` нічого не коштує запитам, які їх не використовують.

## 2. set

```nginx
set $app_root /srv/app;
```

`set` — частина мови `rewrite`: виконується у своїй фазі для кожного запиту. Для сталих він марний, для умов є `map`.

## 3. map

```nginx
map ДЖЕРЕЛО $результат {
    default   значення;
    рядок     значення;
    ~вираз    значення;
}
```

Блок пишуть на рівні `http`, поза `server`.

### Ключовий приклад: формат відповіді, кеш і доступ

`/etc/nginx/conf.d/00-maps.conf`:

```nginx
map $sent_http_content_type $cache_time {
    default                  "no-store";
    ~image/                  "public, max-age=2592000";
    text/css                 "public, max-age=86400";
}

map $http_user_agent $client {
    default      desktop;
    ~*bot        bot;
    ~*(iphone|android) mobile;
}

map "$request_method:$client" $deny_reason {
    default      "";
    ~^POST:bot$  "bots cannot post";
}
```

`/etc/nginx/conf.d/shop.conf`:

```nginx
server {
    listen 80;
    server_name shop.test;
    root /var/www/shop;
    add_header Cache-Control $cache_time;

    if ($deny_reason) {
        return 403 "$deny_reason\n";
    }

    location = /who {
        return 200 "$client\n";
    }
}
```

```bash
mkdir -p /var/www/shop; cd /var/www/shop; echo a > a.png; echo a > a.css; echo a > index.html; cd - >/dev/null
nginx -t -q && nginx -s reload
for f in a.png a.css index.html; do printf '%-11s ' $f; curl -sI http://shop.test/$f | grep -i cache-control; done
curl -s http://shop.test/who; curl -s -A 'Mozilla/5.0 (iPhone)' http://shop.test/who; curl -s -A 'Googlebot/2.1' http://shop.test/who
curl -s -A 'Googlebot/2.1' -X POST http://shop.test/who
```

```text
a.png       Cache-Control: public, max-age=2592000
a.css       Cache-Control: public, max-age=86400
index.html  Cache-Control: no-store
desktop
mobile
bot
bots cannot post
```

Одну задачу «різний кеш для різних файлів» можна розв'язати трьома способами:

1. **Кілька `location` з виразами.** Працює, але вирази перемагають префікси й ламають інші правила.
2. **Ланцюжок `if`.** Кожен створює прихований блок, результати не складаються.
3. **`map`.** Таблиця поза запитом. Жоден `location` не змінено, правило в одному місці.

**Урок:** `map` відокремлює *рішення* від *дії*. Таблиця обчислює значення, директива його застосовує. Дві умови поєднують, склеївши змінні в один рядок.

### Правила вибору

| Черга | Що |
|---|---|
| 1 | точний рядок (регістр не важливий) |
| 2 | маски з `hostnames`: `*.shop.test` |
| 3 | вирази `~` (регістр важливий) та `~*` у порядку файлу |
| 4 | `default`; якщо його немає — порожній рядок |

- Порожнє значення `""` — природне «ні»: `if ($x)` і `limit_req` за порожнім ключем не спрацьовують, `add_header` і `proxy_set_header` з порожнім значенням не надсилаються.
- Групи з виразу доступні у значенні: `~^/u/(?<id>\d+) $id;`.
- `volatile` забороняє запам'ятовувати результат на час запиту.

## 4. geo

`geo` — той самий `map`, але за IP-адресою і з підмережами:

```nginx
geo $network {
    default          internet;
    127.0.0.0/8      local;
    10.0.0.0/8       office;
    10.20.0.0/16     vpn;
}

server {
    listen 81;
    set_real_ip_from 127.0.0.1;
    real_ip_header X-Real-IP;
    return 200 "$remote_addr is $network\n";
}
```

```bash
nginx -t -q && nginx -s reload
curl -s http://127.0.0.1:81/
for ip in 10.1.2.3 10.20.0.5 203.0.113.9; do curl -s -H "X-Real-IP: $ip" http://127.0.0.1:81/; done
```

```text
127.0.0.1 is local
10.1.2.3 is office
10.20.0.5 is vpn
203.0.113.9 is internet
```

Перемагає найточніша підмережа, незалежно від порядку. Країну визначає модуль `geoip` з базою MaxMind; за адресою визначають приблизне місце, а не особу.

## 5. split_clients: частка відвідувачів

```nginx
split_clients "$arg_user" $variant {
    10%     new;
    *       old;
}

server {
    listen 82;
    return 200 "$variant\n";
}
```

```bash
nginx -t -q && nginx -s reload
for i in $(seq 400); do curl -s "http://127.0.0.1:82/?user=$i"; done | sort | uniq -c
for i in 1 2 3; do curl -s "http://127.0.0.1:82/?user=42"; done | sort | uniq -c
```

```text
     38 new
    362 old
      3 old
```

Відсотки приблизні, а той самий користувач завжди потрапляє в ту саму групу: вирішує хеш ключа, а не випадок. Ключ обирають сталий: cookie чи номер користувача, не `$request_id`.

## 6. json_set

З версії 1.31.5 поле JSON можна витягти в змінну. Для тіла запиту потрібне раннє читання:

```nginx
map $content_type $is_json {
    ~application/json 1;
}

json_set $rpc_method $request_body method;
json_set $first_tag  $request_body params.tags[0];

server {
    listen 83;
    client_body_early_read $is_json;
    client_max_body_size 16k;
    client_body_buffer_size 16k;
    return 200 "method=$rpc_method tag=$first_tag\n";
}
```

```bash
nginx -t -q && nginx -s reload
curl -s -H 'Content-Type: application/json' -d '{"method":"orders.list","params":{"tags":["new","paid"]}}' http://127.0.0.1:83/
curl -s -H 'Content-Type: application/json' -d 'not json' http://127.0.0.1:83/
```

```text
method=orders.list tag=new
method= tag=
```

Застосування: окремий ліміт для дорогих методів JSON-RPC чи GraphQL, де адреса завжди однакова. Тіло має вміщатися в буфер.

## 7. Кілька способів думати

- **Таблиця відповідності.** `map` — як аркуш у бухгалтера: ліворуч код, праворуч ставка. Аркуш не ухвалює рішень про оплату.
- **Чиста функція.** `$client = f($http_user_agent)`: без побічних дій, без порядку виконання, обчислюється на вимогу.
- **Ланцюг.** Результат однієї таблиці — вхід іншої: `$http_user_agent → $client → $deny_reason`.

## 8. Практичні рецепти

**Перемикання WebSocket:**

```nginx
map $http_upgrade $connection_upgrade {
    default upgrade;
    ""      "";
}
```

**Дозволені джерела CORS:**

```nginx
map $http_origin $cors_origin {
    default                        "";
    ~^https://([a-z]+\.)?shop\.test$ $http_origin;
}
```

**Не писати в журнал перевірки стану:**

```nginx
map $request_uri $loggable {
    default  1;
    /health  0;
}
access_log /var/log/nginx/access.log main if=$loggable;
```

**Режим обслуговування для всіх, крім офісу:**

```nginx
map "$network" $maintenance {
    default 1;
    office  0;
}
```

## 9. Передбачте

1. `map $arg_x $y { a 1; }`, запит без `x`. Чому дорівнює `$y`?

   *Міркування:* немає `default`, тож порожній рядок.

2. Два вирази в `map` збігаються. Який переможе?

   *Міркування:* перший у порядку файлу, як у `location`.

3. `split_clients "$request_id" …`. Що побачить користувач, оновлюючи сторінку?

   *Міркування:* варіант стрибатиме, бо `$request_id` щоразу новий.

## 10. Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `map` усередині `server` | `"map" directive is not allowed here` | рівень `http` |
| Рядок-вираз без `~` | шукається точний текст | `~^/api` |
| Пробіл у виразі без лапок | `invalid number of the map parameters` | `"~*Mobile Safari"` |
| Немає `default` | несподівано порожньо | задавати явно |
| `geo` за проксі | усі клієнти з адресою проксі | `real_ip_header` ([[22 Безпека nginx]]) |

## 11. Задачі

**Рівень 1**

1. Як прочитати cookie `theme`?
2. На якому рівні пишуть `map`?
3. Що буде без `default`?
4. Яка змінна містить повний час обробки?
5. Чим `geo` відрізняється від `map`?

**Рівень 2**

6. Напишіть `map`, що з `$http_accept_language` робить `uk`, `pl` або `en`.
7. Визначте `$is_write` = 1 для POST, PUT, PATCH, DELETE.
8. Як застосувати правило лише для POST **і** з офісу?
9. Чому сотня `map` не сповільнює запити?
10. Віддайте 5 % користувачів з cookie `uid` у нову версію.

**Рівень 3**

11. Перепишіть трьома рядками `map` п'ять `if`, які задають `$limit` за тарифом із заголовка `X-Plan`.
12. Чому `add_header X-Bot $is_bot;` не з'являється для людей, якщо `$is_bot` порожня?
13. Як показати технічну сторінку всім, крім адреси 203.0.113.7?
14. Чому `$sent_http_content_type` у `map` працює, хоча під час розбору запиту відповіді ще немає?
15. Змінну `$1` з `location` використано після `map` з виразом, і вона змінилася. Чому і як уникнути?

## Відповіді

1. `$cookie_theme`.
2. `http`, поза `server`.
3. Порожній рядок.
4. `$request_time`.
5. Шукає за IP і підмережею, перемагає найточніша.
6. `map $http_accept_language $lang { default en; ~*^uk uk; ~*^pl pl; }`
7. `map $request_method $is_write { default 0; ~^(POST|PUT|PATCH|DELETE)$ 1; }`
8. `map "$request_method:$network" $rule { default 0; "POST:office" 1; }`
9. Вони обчислюються лише тоді, коли змінну хтось читає.
10. `split_clients "$cookie_uid" $v { 5% new; * old; }`
11. `map $http_x_plan $limit { default 10; pro 100; business 1000; }`
12. Порожнє значення означає «заголовка не надсилати».
13. `geo $maintenance { default 1; 203.0.113.7 0; }`, далі `if ($maintenance) { return 503; }` і `error_page 503`.
14. Обчислення ліниве: змінну читають у момент надсилання заголовків, коли тип уже відомий.
15. Обчислення `map` з виразом перезаписує нумеровані групи. Використовуйте іменовані: `(?<id>…)`.
