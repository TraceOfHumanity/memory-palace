# Віртуальні хости в nginx

На одній машині з однією IP-адресою можуть жити десятки сайтів. Браузер надсилає ім'я сайту в заголовку `Host`, і nginx вибирає відповідний блок `server`. Коли відкривається «не той сайт», причина майже завжди в правилах цього вибору.

Пов'язані нотатки: [[02 Структура конфігурації nginx]], [[05 Location — вибір блоку]], [[17 HTTPS і TLS у nginx]], [[14 HTTP — повідомлення]], [[Nginx — зміст]].

---

## 1. Два кроки вибору

```text
з'єднання на 10.0.0.5:80, Host: shop.test
        │
        ▼
1. адреса й порт   → які server слухають саме тут (listen)
        │
        ▼
2. ім'я            → який із них має server_name = shop.test
        │
        └── ніхто  → типовий для цієї адреси й порту
```

Nginx **ніколи** не відмовляє через невідоме ім'я. Він віддає запит типовому `server`: тому, що має `default_server`, а якщо такого немає — першому за порядком у конфігурації.

### Ключовий приклад: чужий домен показує ваш сайт

`/etc/nginx/conf.d/sites.conf`:

```nginx
server {
    listen 80;
    server_name shop.test www.shop.test;
    return 200 "shop\n";
}

server {
    listen 80;
    server_name blog.test;
    return 200 "blog\n";
}
```

```bash
nginx -t -q && nginx -s reload
ask() { printf '%-15s ' "$1"; curl -s -H "Host: $1" http://127.0.0.1/; }
ask shop.test; ask blog.test; ask unknown.test
```

```text
shop.test       shop
blog.test       blog
unknown.test    shop
```

Чому `unknown.test` отримав магазин:

1. **За правилом.** Імені ніхто не має, `default_server` не вказано, отже перший блок.
2. **За порядком файлів.** Якби блоки лежали у двох файлах, першим був би `blog.conf`: файли `conf.d` ідуть за алфавітом. Додавання нового файлу може змінити типовий сайт.
3. **За наслідком.** Хтось спрямує свій домен на вашу адресу, і пошуковик побачить копію вашого сайту під чужим іменем.

Правильно мати явний типовий блок, який нічого не показує:

`/etc/nginx/conf.d/00-default.conf`:

```nginx
server {
    listen 80 default_server;
    server_name _;
    return 444;
}
```

```bash
nginx -t -q && nginx -s reload
ask shop.test; ask blog.test; ask unknown.test
echo "curl exit $?"
```

```text
shop.test       shop
blog.test       blog
unknown.test    curl: (52) Empty reply from server
curl exit 52
```

Код `444` — особливий: nginx закриває з'єднання без відповіді. Ім'я `_` не має магічного значення, це просто рядок, який не збігається з жодним справжнім доменом. Працює саме `default_server`.

**Урок:** типовий сайт є завжди. Або ви його призначили, або він призначився сам за алфавітом.

## 2. listen

| Запис | Значення |
|---|---|
| `listen 80;` | усі адреси IPv4, порт 80 |
| `listen [::]:80;` | усі адреси IPv6 |
| `listen 127.0.0.1:8080;` | лише з цієї машини |
| `listen unix:/run/app.sock;` | сокет у файловій системі |
| `listen 443 ssl;` | HTTPS |
| `listen 80 default_server;` | типовий для цього порту |
| `listen 80 reuseport;` | окрема черга на кожен робочий процес |

- `default_server` належить **порту**, а не сайту: для 443 призначають свій.
- Повний набір для сайту — два рядки: `listen 80; listen [::]:80;`. Без другого відвідувачі з IPv6 не пройдуть.
- Блок з конкретною адресою має перевагу: якщо є `listen 10.0.0.5:80`, запит на 10.0.0.5 навіть не розглядатиме блоки з `listen 80`.

```nginx
server {
    listen 127.0.0.1:80;
    server_name other.test;
    return 200 "specific address\n";
}
```

```bash
nginx -t -q && nginx -s reload
ask shop.test
```

```text
shop.test       specific address
```

Магазин зник, хоча його блок не змінювали: на `127.0.0.1:80` тепер є точніший `listen`, і він там єдиний. Це одна з найзаплутаніших поломок, тому всюди пишіть `listen` однаково.

```bash
rm /etc/nginx/conf.d/specific.conf; nginx -s reload
```

## 3. server_name

Порядок перевірки, перший збіг перемагає:

| Черга | Вид | Приклад |
|---|---|---|
| 1 | точне ім'я | `shop.test` |
| 2 | найдовша маска з `*` на початку | `*.shop.test` |
| 3 | найдовша маска з `*` наприкінці | `mail.*` |
| 4 | перший регулярний вираз у порядку файлу | `~^(?<user>.+)\.app\.test$` |
| 5 | типовий сервер | `default_server` |

```nginx
server { listen 81; server_name ~^(?<user>[a-z]+)\.app\.test$; return 200 "regex user=$user\n"; }
server { listen 81; server_name www.*;                         return 200 "mask www.*\n"; }
server { listen 81; server_name *.app.test;                    return 200 "mask *.app.test\n"; }
server { listen 81; server_name www.app.test;                  return 200 "exact\n"; }
server { listen 81; server_name *.eu.app.test;                 return 200 "mask *.eu.app.test\n"; }
server { listen 81; server_name ~^(?<user>[a-z]+)\.dev\.test$; return 200 "regex user=$user\n"; }
```

```bash
nginx -t -q && nginx -s reload
for h in www.app.test api.app.test a.eu.app.test www.other.test anna.dev.test app.test; do
  printf '%-16s ' $h; curl -s -H "Host: $h" http://127.0.0.1:81/
done
```

```text
www.app.test     exact
api.app.test     mask *.app.test
a.eu.app.test    mask *.eu.app.test
www.other.test   mask www.*
anna.dev.test    regex user=anna
app.test         regex user=
```

- Порядок блоків у файлі не вплинув на точні імена й маски: виграло правило, а не позиція.
- `*.app.test` не збігається з самим `app.test`. Запис `.app.test` охоплює обидва.
- Зірочка можлива лише скраю й лише цілою частиною: `w*.app.test` не дозволено.
- Регулярний вираз починається з `~`. Крапку екранують. Іменована група стає змінною.

Остання відповідь — це типовий сервер порту 81, перший у файлі. Змінна `$user` порожня, бо вираз не збігся.

## 4. Кілька способів зрозуміти

- **Пошта в під'їзді.** `listen` — адреса будинку, `server_name` — прізвище на скриньці. Лист без відомого прізвища листоноша кидає в призначену скриньку, а не повертає.
- **Таблиця пошуку.** Точні імена й маски лежать у хеш-таблицях, тому сто сайтів не повільніші за один. Регулярні вирази перевіряють по черзі, і тисяча виразів уже відчутна.
- **Дві вимоги.** Спершу адреса, потім ім'я. Блок із правильним іменем на іншій адресі не бере участі взагалі.

## 5. Перенаправлення між іменами

Один головний варіант адреси, решта ведуть на нього:

```nginx
server {
    listen 80;
    server_name www.shop.test;
    return 301 $scheme://shop.test$request_uri;
}
```

Окремий `server` кращий за перевірку `if ($host = www.shop.test)`: умова виконується на кожен запит, а окремий блок узагалі не торкається головного.

## 6. $host, $http_host, $server_name

| Змінна | Що містить |
|---|---|
| `$host` | ім'я з рядка запиту або `Host`, малими літерами, без порту; якщо порожньо — `server_name` |
| `$http_host` | заголовок `Host` як надійшов, із портом |
| `$server_name` | ім'я з конфігурації обраного блоку, перше у списку |

```nginx
server {
    listen 82;
    server_name main.test alt.test;
    return 200 "host=$host http_host=$http_host server_name=$server_name\n";
}
```

```bash
nginx -s reload
curl -s -H 'Host: ALT.test:82' http://127.0.0.1:82/
curl -s --http1.0 -H 'Host:' http://127.0.0.1:82/
```

```text
host=alt.test http_host=ALT.test:82 server_name=main.test
host=main.test http_host= server_name=main.test
```

`Host` пише клієнт, тому це **недовірені дані**. Посилання для скидання пароля, побудоване з довільного `Host`, поведе жертву на чужий сайт. Захист — типовий блок із `444`: невідомі імена не дійдуть до застосунку.

## 7. HTTPS: ім'я потрібне раніше

За HTTPS сертифікат обирають до першого HTTP-запиту, коли `Host` ще невідомий. Ім'я приходить у розширенні TLS **SNI**. За ним nginx знаходить блок `server` і його сертифікат. Для невідомих імен рукостискання можна відхилити:

```nginx
server {
    listen 443 ssl default_server;
    ssl_reject_handshake on;
}
```

Без цього відвідувач із невідомим іменем отримає сертифікат першого сайту й попередження браузера, а сканери дізнаються, які домени живуть на адресі.

## 8. Перевірка без DNS

```bash
curl -H 'Host: shop.test' http://203.0.113.10/
curl --resolve shop.test:443:203.0.113.10 https://shop.test/
```

Другий спосіб правильний для HTTPS: ім'я потрапляє і в `Host`, і в SNI. Так перевіряють новий сервер до перемикання DNS.

## 9. Передбачте

1. Є `listen 80; server_name shop.test;` та `listen 8080 default_server;`. Хто відповість на `other.test:80`?

   *Міркування:* `default_server` на 8080 не стосується порту 80. На порту 80 один блок, він і типовий: відповість магазин.

2. `server_name *.shop.test` і `server_name api.shop.test`. Хто обслужить `api.shop.test`?

   *Міркування:* точне ім'я перевіряється раніше, незалежно від порядку.

3. Два блоки з однаковими `listen` та `server_name`.

   *Міркування:* запуститься з попередженням `conflicting server name … ignored`, працюватиме перший. Часта причина — забута копія файлу.

## 10. Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Немає явного типового блоку | чужі домени показують ваш сайт | `default_server` і `return 444` |
| Віра в особливість `server_name _` | невідоме ім'я йде в інший блок | `default_server` |
| `listen 10.0.0.5:80` в одному блоці, `listen 80` в інших | інші сайти зникають на цій адресі | однаковий `listen` |
| Забули `listen [::]:80` | частина відвідувачів не з'єднується | обидва рядки |
| `*.shop.test` замість `.shop.test` | головний домен не працює | `shop.test *.shop.test` |

## 11. Шпаргалка

```text
вибір              адреса:порт → точне → *.x → x.* → ~regex → default_server
default_server     окремо для кожного порту
return 444         закрити без відповіді
$host              безпечніший за $http_host, але однаково від клієнта
curl --resolve     перевірка без DNS
```

## 12. Задачі

**Рівень 1**

1. За яким заголовком nginx вибирає сайт?
2. Що станеться із запитом до невідомого домену?
3. Чи охоплює `*.shop.test` домен `shop.test`?
4. Що робить `return 444`?
5. Як слухати порт лише для цієї машини?

**Рівень 2**

6. Розташуйте за пріоритетом: `~^www\.`, `*.shop.test`, `www.shop.test`, `www.*`.
7. Напишіть блок, який переводить `www.shop.test` на `shop.test` зі збереженням шляху й параметрів.
8. Чому окремий `server` для `www` кращий за `if`?
9. Як перевірити новий сервер з HTTPS до зміни DNS?
10. Чим `$host` відрізняється від `$http_host`?

**Рівень 3**

11. Після додавання файлу `admin.conf` невідомі домени почали бачити адмінку замість магазину. Чому?
12. Напишіть `server_name`, який віддає кожному клієнту `NAME.app.test` теку `/srv/NAME`.
13. Чому за HTTPS без SNI сервер не може вибрати сертифікат?
14. Лист скидання пароля містить посилання на чужий домен. Як це сталося і де виправляти?
15. На порту 80 сайт працює з `curl -4` і не працює з `curl -6`. Що перевірити?

## Відповіді

1. `Host` (в HTTP/2 — псевдозаголовок `:authority`).
2. Його обслужить типовий `server` цього порту.
3. Ні.
4. Закриває з'єднання без відповіді.
5. `listen 127.0.0.1:8080;`.
6. `www.shop.test`, `*.shop.test`, `www.*`, `~^www\.`.
7. `server { listen 80; server_name www.shop.test; return 301 $scheme://shop.test$request_uri; }`
8. Не додає перевірки до кожного запиту головного сайту й читається однозначно.
9. `curl --resolve shop.test:443:АДРЕСА https://shop.test/`.
10. `$host` нормалізовано: малі літери, без порту, із запасним значенням. `$http_host` — сирий заголовок.
11. Явного `default_server` немає, а `admin.conf` за алфавітом раніше за `shop.conf`.
12. `server_name ~^(?<name>[a-z0-9-]+)\.app\.test$; root /srv/$name;` — вузький набір символів не дає підставити `..`.
13. Сертифікат надсилають під час рукостискання, до HTTP і заголовка `Host`.
14. Застосунок узяв домен із `Host`, який підставив зловмисник. Виправляють двічі: типовий блок із `444` і стала адреса сайту в налаштуваннях застосунку.
15. Чи є `listen [::]:80;`, чи має сервер адресу IPv6 і чи не застарів запис AAAA.
