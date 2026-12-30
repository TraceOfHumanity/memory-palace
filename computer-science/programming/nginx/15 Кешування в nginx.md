# Кешування в nginx

Сторінку каталогу застосунок складає 300 мс, а просять її тисячу разів на хвилину. Якщо nginx запам'ятає готову відповідь хоча б на секунду, застосунок виконає роботу раз замість сотні. Ціна — ризик показати застаріле або, гірше, чуже.

Пов'язані нотатки: [[14 Кеш браузера й nginx]], [[09 Зворотний проксі в nginx]], [[24 Продуктивність nginx]], [[Nginx — зміст]].

---

## 1. Мінімальна конфігурація

`/etc/nginx/conf.d/shop.conf`:

```nginx
proxy_cache_path /var/cache/nginx/shop levels=1:2 keys_zone=shop:10m max_size=1g inactive=60m use_temp_path=off;

server {
    listen 80;
    server_name shop.test;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_cache shop;
        proxy_cache_valid 200 2s;
        proxy_cache_valid 404 1s;
        add_header X-Cache $upstream_cache_status always;
    }
}
```

```bash
node app.mjs 3000 app > /dev/null & sleep .5
nginx -t -q && nginx -s reload
get() { curl -s -D - "$@" | tr -d '\r' | grep -E 'X-Cache|^app' | paste -sd' '; }
get http://shop.test/time; get http://shop.test/time; sleep 3.1; get http://shop.test/time
find /var/cache/nginx/shop -type f | head -1
```

```text
X-Cache: MISS app 2208088653965
X-Cache: HIT app 2208088653965
X-Cache: EXPIRED app 2211220057799
/var/cache/nginx/shop/a/a6/616287f1097ab947d0a00857359dea6a
```

| Параметр | Зміст |
|---|---|
| `levels=1:2` | розкладати файли по вкладених теках |
| `keys_zone=shop:10m` | ключі в пам'яті; 1 МБ — близько 8000 ключів |
| `max_size=1g` | межа на диску, найдавніші вилучає cache manager |
| `inactive=60m` | вилучити, якщо стільки часу ніхто не просив, навіть свіже |
| `use_temp_path=off` | писати відразу в теку кешу |

`inactive` і `proxy_cache_valid` — різні речі: перше про популярність, друге про свіжість.

| `$upstream_cache_status` | Значення |
|---|---|
| `MISS` | не було, взято із застосунку |
| `HIT` | з кешу |
| `EXPIRED` | застаріло, оновлено |
| `STALE` | застаріле віддано навмисно |
| `UPDATING` | віддано старе, хтось інший уже оновлює |
| `REVALIDATED` | застосунок підтвердив 304 |
| `BYPASS` | кеш обійдено за умовою |

## 2. Що кешується

Рішення складається за чергою:

1. метод: лише GET і HEAD (`proxy_cache_methods`);
2. відповідь із `Set-Cookie` — **ні**;
3. `X-Accel-Expires` від застосунку;
4. `Cache-Control` та `Expires` від застосунку: `no-store`, `no-cache`, `private` — ні, `max-age` і `s-maxage` — строк;
5. `proxy_cache_valid`, якщо застосунок нічого не сказав.

Отже, заголовки застосунку важливіші за конфігурацію. Якщо кеш «не працює», спершу дивіться їх: `curl -I` просто на порт застосунку.

`proxy_ignore_headers Set-Cookie Cache-Control;` скасовує цей захист. Використовувати лише для адрес, де точно немає особистого, і разом із `proxy_hide_header Set-Cookie`, інакше всі отримають одну й ту саму cookie.

## 3. Ключ

Типовий ключ близький до `$scheme$proxy_host$request_uri`, але адреса в ньому — та, що йде до застосунку, після заміни префікса в `proxy_pass`. Тому `/a/catalog` і `/b/catalog`, які ведуть на той самий `/catalog`, мають спільну копію. Однаковий ключ — однакова відповідь.

### Ключовий приклад: чужий кабінет

`cabinet.mjs` відповідає залежно від cookie, але забув про `Cache-Control`:

```js
import http from 'node:http';

http.createServer((req, res) => {
  const user = req.headers.cookie?.match(/user=(\w+)/)?.[1] ?? 'guest';
  res.end(`Hello, ${user}\n`);
}).listen(3001);
```

```nginx
server {
    listen 81;

    location / {
        proxy_pass http://127.0.0.1:3001;
        proxy_cache shop;
        proxy_cache_valid 200 1m;
    }
}

server {
    listen 82;

    location / {
        proxy_pass http://127.0.0.1:3001;
        proxy_cache shop;
        proxy_cache_key safe$request_uri;
        proxy_cache_valid 200 1m;
        proxy_cache_bypass $cookie_user $http_authorization;
        proxy_no_cache $cookie_user $http_authorization;
    }
}
```

```bash
node cabinet.mjs & sleep .5
nginx -t -q && nginx -s reload
for port in 81 82; do
  echo "--- $port"
  curl -s -b user=anna http://127.0.0.1:$port/cabinet
  curl -s -b user=bohdan http://127.0.0.1:$port/cabinet
  curl -s http://127.0.0.1:$port/cabinet
done
```

```text
--- 81
Hello, anna
Hello, anna
Hello, anna
--- 82
Hello, anna
Hello, bohdan
Hello, guest
```

Богдан і гість побачили сторінку Анни. Три пояснення однієї помилки:

1. **Ключ.** Він не містить того, від чого залежить відповідь. Відповідь = f(адреса, cookie), а ключ = адреса.
2. **Функція з пам'яттю.** Запам'ятовувати можна лише чисту функцію від ключа. Cookie — прихований аргумент.
3. **Мовчання застосунку.** Він не сказав `private`, а `proxy_cache_valid` дозволив зберігати все.

Два рядки захисту: `proxy_cache_bypass` — не **читати** з кешу, `proxy_no_cache` — не **писати** в нього. Потрібні обидва: лише з першим Анна не побачить чужого, але її сторінка потрапить у кеш.

**Урок:** перед увімкненням кешу перелічіть усе, від чого залежить відповідь. Кожен пункт має бути або в ключі, або в умові обходу. Найбезпечніше вмикати кеш на окремі `location`, а не на весь сайт.

## 4. Натовп перед порожнім кешем

Популярна сторінка застаріла, і 100 запитів водночас ідуть до застосунку (cache stampede).

```nginx
proxy_cache_lock on;
proxy_cache_lock_timeout 5s;
proxy_cache_use_stale updating error timeout http_500 http_502 http_503 http_504;
proxy_cache_background_update on;
```

```nginx
server {
    listen 83;
    access_log off;
    location /naive/ {
        proxy_pass http://127.0.0.1:3002/;
        proxy_cache shop; proxy_cache_valid 200 10s;
    }
    location /locked/ {
        proxy_pass http://127.0.0.1:3002/;
        proxy_cache shop; proxy_cache_valid 200 10s;
        proxy_cache_lock on;
    }
}
```

`counter.mjs` рахує звернення:

```js
import http from 'node:http';

let calls = 0;

http.createServer((req, res) => {
  if (req.url === '/calls') {
    res.setHeader('Cache-Control', 'no-store');
    res.end(`${calls}\n`);
    calls = 0;
    return;
  }
  calls += 1;
  setTimeout(() => res.end('catalog\n'), 300);
}).listen(3002);
```

```bash
node counter.mjs & sleep .5
nginx -t -q && nginx -s reload
for kind in naive locked; do
  seq 50 | xargs -P 50 -I{} curl -s -o /dev/null http://127.0.0.1:83/$kind/$kind-catalog
  echo "$kind: 50 clients, app calls = $(curl -s http://127.0.0.1:3002/calls)"
done
```

```text
naive: 50 clients, app calls = 50
locked: 50 clients, app calls = 1
```

- `proxy_cache_lock` — перший іде до застосунку, решта чекає.
- `use_stale updating` з `background_update` — ніхто не чекає: усі отримують трохи старе, а оновлення йде у фоні.
- `use_stale error timeout http_5xx` — застосунок упав, а сайт далі показує збережене. Часто заради цього кеш і вмикають.

```nginx
server {
    listen 84;
    location / {
        proxy_pass http://127.0.0.1:3003;
        proxy_cache shop;
        proxy_cache_valid 200 1s;
        proxy_cache_use_stale error timeout updating;
        add_header X-Cache $upstream_cache_status always;
    }
}
```

```bash
node app.mjs 3003 app > /dev/null & app=$!; sleep .5
nginx -t -q && nginx -s reload
get http://127.0.0.1:84/page
kill $app; sleep 2.1
get http://127.0.0.1:84/page
```

```text
X-Cache: MISS app: GET /page
X-Cache: STALE app: GET /page
```

## 5. Мікрокеш

Кеш на **одну секунду** для сторінок, що здаються надто живими:

```nginx
proxy_cache_valid 200 1s;
proxy_cache_lock on;
proxy_cache_use_stale updating;
```

За 500 запитів на секунду застосунок отримує близько одного. Дані відстають не більш як на секунду-дві, і цього ніхто не помічає.

```bash
cat > /etc/nginx/conf.d/micro.conf <<'X'
server {
    listen 85; access_log off;
    location /no/  { proxy_pass http://127.0.0.1:3000/; }
    location /yes/ { proxy_pass http://127.0.0.1:3000/; proxy_cache shop; proxy_cache_valid 200 1s; proxy_cache_lock on; proxy_cache_use_stale updating; }
}
X
nginx -t -q && nginx -s reload
for p in no yes; do printf '%-4s' $p; wrk -t2 -c50 -d3s http://127.0.0.1:85/$p/slow/20 | grep Requests/sec; done
```

```text
no  Requests/sec:   2162.31
yes Requests/sec:  61217.18
```

## 6. Оновлення й очищення

Команда `proxy_cache_purge` є лише в NGINX Plus або сторонньому модулі. Що можна без неї:

| Спосіб | Як |
|---|---|
| короткий строк | найпростіше й найнадійніше |
| примусове оновлення | `proxy_cache_bypass $http_x_refresh;`: запит із заголовком візьме нове й **перезапише** кеш |
| версія в ключі | `proxy_cache_key "$cache_version$request_uri"` і зміна числа |
| видалити файли | `rm -rf /var/cache/nginx/shop/*` — безпечно, nginx побачить MISS |

Заголовок оновлення закривають від сторонніх (`geo` або секретне значення).

`proxy_cache_revalidate on;` — застарілу копію перевіряти умовним запитом: застосунок відповість 304 без тіла.

## 7. Кілька способів думати

- **Конспект.** Кеш — відповідь, записана на полях. Чи можна дати конспект іншому? Лише якщо питання точно те саме.
- **Баланс.** Частка влучань × заощаджена робота проти ціни застарілого. Каталог: секунди не шкода. Залишок на складі під час покупки: шкода.
- **Шари.** Браузер → CDN → nginx → Redis → база. Що ближче до клієнта, то швидше й то важче очистити.

## 8. Передбачте

1. Застосунок шле `Set-Cookie: sid=…` на кожну відповідь. `X-Cache`?

   *Міркування:* завжди MISS. Виправляти слід застосунок, а не ігнорувати заголовок.

2. `/catalog?utm_source=mail` і `/catalog`.

   *Міркування:* різні ключі, дві копії. Рекламні мітки прибирають із ключа: ключ із `$uri` та потрібними `$arg_…`.

3. `keys_zone=shop:10m`, `max_size` не вказано.

   *Міркування:* межу ставить лише вільне місце на диску.

## 9. Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Кеш на весь сайт одразу | витік особистих сторінок | окремі `location` |
| Лише `bypass` без `no_cache` | особисте потрапляє в кеш | обидві директиви |
| `ignore_headers Set-Cookie` без `hide_header` | одна сесія на всіх | прибрати й заголовок |
| Кешувати 500 | помилка живе довше за причину | `proxy_cache_valid 200 …` |
| Ключ без `$host` на кількох доменах | чужий сайт | типовий ключ містить ім'я групи, а не домен: додати `$host` |

Останній рядок — тонкий: `$proxy_host` — це назва з `proxy_pass`, однакова для всіх доменів, що ведуть до одного застосунку.

## 10. Шпаргалка

```text
X-Cache $upstream_cache_status       завжди додавати
proxy_cache_valid 200 1s             мікрокеш
proxy_cache_lock on                  один замість натовпу
proxy_cache_use_stale … updating     старе краще за помилку
bypass = не читати, no_cache = не писати
не кешується: POST, Set-Cookie, private, no-store
```

## 11. Задачі

**Рівень 1**

1. Що означає `HIT`?
2. Чому відповідь із `Set-Cookie` не кешується?
3. Що таке ключ кешу?
4. Чим `inactive` відрізняється від `proxy_cache_valid`?
5. Що таке мікрокеш?

**Рівень 2**

6. Кешуйте `/api/products` на 30 с, але не для тих, хто має cookie `session`.
7. Чому `X-Cache` постійно `MISS`? Назвіть чотири причини.
8. Зробіть, щоб сайт працював із кешу, коли застосунок лежить.
9. Скільки ключів умістить `keys_zone` на 50 МБ?
10. Як оновити одну сторінку без NGINX Plus?

**Рівень 3**

11. 800 запитів на секунду, генерація 250 мс. Скільки працівників потрібно без кешу і з мікрокешем на 1 с?
12. Два домени ведуть до одного застосунку, і кеш віддає сторінку іншого домену. Чому?
13. Сторінка залежить від мови з `Accept-Language`. Як побудувати ключ?
14. Чим `proxy_cache_lock` відрізняється від `use_stale updating`? Коли потрібні обидва?
15. Чому не варто додавати `$http_accept_encoding` до ключа, якщо стискає сам nginx?

## Відповіді

1. Відповідь узято з кешу, застосунок не питали.
2. Вона створена для однієї людини; інші отримали б її cookie.
3. Рядок, за яким nginx вирішує, що запити однакові.
4. Перше — скільки лежить без запитів, друге — скільки вважається свіжим.
5. Кешування на 1–2 секунди.
6. `proxy_cache_valid 200 30s; proxy_cache_bypass $cookie_session; proxy_no_cache $cookie_session;`
7. `Set-Cookie`, `Cache-Control: private/no-store/no-cache`, немає `proxy_cache_valid`, метод POST, щоразу інша адреса.
8. `proxy_cache_use_stale error timeout http_500 http_502 http_503 http_504;` і великий `inactive`.
9. Близько 400 000.
10. `proxy_cache_bypass $http_x_refresh` і запит із цим заголовком.
11. Без кешу 800 × 0,25 = 200. З мікрокешем і блокуванням — один запит за секунду на адресу, вистачить одного.
12. У типовому ключі `$proxy_host` — назва групи, а не домен. Додати `$host`.
13. Звести заголовок до кількох значень через `map` ($lang) і додати `$lang` до ключа; сирий заголовок дав би тисячі варіантів.
14. Перше змушує чекати, коли копії ще немає; друге віддає стару, коли вона є. Обидва: перше для порожнього кешу, друге для застарілого.
15. Nginx зберігає нестиснену відповідь і стискає під час віддачі; ключ лише розмножив би копії.
