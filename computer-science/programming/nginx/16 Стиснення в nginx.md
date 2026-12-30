# Стиснення в nginx

Текст стискається в чотири-десять разів: HTML, CSS, JavaScript і JSON повторюють ті самі слова. Кілька рядків конфігурації економлять більшість трафіку сайту. Але стискати все підряд і на найвищому рівні — марна робота процесора.

Пов'язані нотатки: [[14 Кеш браузера й nginx]], [[24 Продуктивність nginx]], [[huffman-coding]], [[Nginx — зміст]].

---

## 1. Домовленість

```text
запит:      Accept-Encoding: gzip, br, zstd
відповідь:  Content-Encoding: gzip
            Vary: Accept-Encoding
```

Клієнт перелічує, що вміє, сервер обирає. Якщо заголовка немає, відповідь іде нестисненою.

## 2. gzip

`/etc/nginx/conf.d/00-gzip.conf`:

```nginx
gzip on;
gzip_comp_level 5;
gzip_min_length 1024;
gzip_vary on;
gzip_proxied any;
gzip_types text/css text/plain text/xml application/javascript application/json application/xml application/manifest+json image/svg+xml;
```

| Директива | Типово | Коментар |
|---|---|---|
| `gzip` | `off` | |
| `gzip_types` | лише `text/html` | HTML стискається завжди, решту перелічують |
| `gzip_comp_level` | 1 | 4–6 — розумна середина |
| `gzip_min_length` | 20 | дрібне від стиснення росте |
| `gzip_proxied` | `off` | **запити через інший проксі** (з `Via`) не стискати |
| `gzip_vary` | `off` | додає `Vary` |

### Ключовий приклад: який рівень обрати

```nginx
server {
    listen 80;
    server_name shop.test;
    root /var/www/shop;
}
```

```bash
mkdir -p /var/www/shop
python3 -c "import json;print(json.dumps([{'id':i,'title':f'Product {i*7919%1000}','price':i*31%997,'inStock':i%3==0,'tags':['new','sale'][:i%3]} for i in range(20000)]))" > /var/www/shop/data.json
cp /usr/sbin/nginx /var/www/shop/binary.png
nginx -t -q && nginx -s reload
size() { curl -s -o /dev/null -w '%{size_download}' -H "Accept-Encoding: $2" http://shop.test/$1; }
echo "plain $(size data.json identity)"
for level in 1 5 9; do
  sed -i "s/gzip_comp_level .*/gzip_comp_level $level;/" /etc/nginx/conf.d/00-gzip.conf; nginx -s reload
  t0=$(date +%s%N); for i in $(seq 10); do s=$(size data.json gzip); done
  echo "level $level: $s bytes, $(( ($(date +%s%N) - t0) / 10000000 )) ms"
done
```

```text
plain 1757809
level 1: 232847 bytes, 15 ms
level 5: 187777 bytes, 19 ms
level 9: 174257 bytes, 105 ms
```

1. **За розміром.** Рівень 1 уже дає більшу частину виграшу. Між 5 і 9 різниця мала.
2. **За часом.** Рівень 9 коштує в кілька разів дорожче. Процесор спільний для всіх клієнтів.
3. **За загальним часом.** На каналі 10 Мбіт/с мегабайт іде 0,8 с. Стиснення відбирає мілісекунди й повертає сотні мілісекунд. У швидкій локальній мережі виграш зникає.

**Урок:** рівень 4–6 для відповідей на льоту. Максимальний — лише коли стискають один раз наперед.

## 3. Стиснуто наперед

Файли сайту не змінюються між випусками, тож їх стискають під час збирання на найвищому рівні:

```bash
echo 'gzip_static on;' > /etc/nginx/conf.d/01-static.conf
gzip -9 -k /var/www/shop/data.json
brotli -q 11 -k /var/www/shop/data.json
nginx -t -q && nginx -s reload
```

```bash
ls -l /var/www/shop | awk '/data/{print $5, $9}'
curl -sI -H 'Accept-Encoding: gzip' http://shop.test/data.json | grep -iE 'content-(enc|len)'
```

```text
1757809 data.json
63058 data.json.br
174229 data.json.gz
Content-Length: 174229
Content-Encoding: gzip
```

`gzip_static on;` шукає поруч файл `.gz` і віддає його через `sendfile` без роботи процесора. Обидва файли мусять мати однаковий час зміни й оновлюватися разом: забутий старий `.gz` показуватиме стару версію.

## 4. Brotli і Zstandard

| | Розмір тексту | Швидкість | У nginx |
|---|---|---|---|
| gzip | базовий | швидкий | вбудовано |
| brotli | на 15–25 % менший | повільний на високих рівнях | сторонній модуль `ngx_brotli` |
| zstd | близький до brotli | дуже швидкий | сторонній модуль |

Браузери приймають brotli лише через HTTPS. Без стороннього модуля готові файли `.br` можна віддати через `map` і `try_files`:

```nginx
map $http_accept_encoding $br {
    default "";
    ~*\bbr\b br;
}

map $br $br_suffix {
    default "";
    br      .br;
}

server {
    listen 81;
    root /var/www/shop;

    location ~ \.json$ {
        types { }
        default_type application/json;
        gzip off;
        add_header Content-Encoding $br;
        add_header Vary Accept-Encoding;
        try_files $uri$br_suffix =404;
    }
}
```

```bash
nginx -t -q && nginx -s reload
curl -s -o /dev/null -D - -H 'Accept-Encoding: br' http://127.0.0.1:81/data.json | grep -iE 'HTTP|content-(enc|len|type)'
curl -s --compressed http://127.0.0.1:81/data.json | cut -c1-60
```

```text
HTTP/1.1 200 OK
Content-Type: application/json
Content-Length: 63058
Content-Encoding: br
[{"id": 0, "title": "Product 0", "price": 0, "inStock": true
```

Порожнє значення `$br` означає, що заголовок не надсилається, тож один блок обслуговує обидва випадки. Умова: збирання створює `.br` для **кожного** такого файлу. `types { }` потрібен, бо тип визначається за останнім розширенням, а `.br` у таблиці немає. Якщо є CDN, brotli зазвичай робить він.

## 5. Чого не стискати

- JPEG, PNG, WebP, AVIF, MP4, WOFF2, ZIP — уже стиснуті. Друге стиснення додає роботи й кілька байтів.
- Менше за кілобайт: заголовки пакета однаково займають один пакет.
- SVG та ICO — навпаки, стискаються добре, про них забувають.
- Сторінки, де в одній відповіді є секрет (токен CSRF) і текст із запиту. За розміром стисненої відповіді секрет можна вгадувати по символу (атака BREACH). Захист: маскувати токен випадковим значенням щоразу, це роблять фреймворки.

## 6. Стиснення й проксі

- Якщо застосунок уже стиснув відповідь, nginx її не чіпає. Стискати має хтось один: зазвичай nginx.
- `proxy_set_header Accept-Encoding "";` просить у застосунку нестиснене. Потрібно для `sub_filter` і щоб у кеші лежала одна копія.
- `gunzip on;` розпаковує збережене `.gz` для клієнта, який не вміє gzip.
- Стиснення перетворює сильний `ETag` на слабкий (`W/"…"`) і прибирає `Content-Length`: довжина наперед невідома.

```bash
curl -s -o /dev/null -D - -H 'Accept-Encoding: identity' http://127.0.0.1:81/data.json | grep -iE 'etag|length|transfer'
rm /var/www/shop/data.json.gz
curl -s -o /dev/null -D - -H 'Accept-Encoding: gzip' http://shop.test/data.json | grep -iE 'etag|length|transfer|vary'
```

```text
Content-Length: 1757809
ETag: "6b3428c4-1ad271"
Transfer-Encoding: chunked
Vary: Accept-Encoding
ETag: W/"6b3428c4-1ad271"
```

## 7. Кілька способів думати

- **Валіза.** Одяг стискається, цегла — ні. Чим довша дорога (повільний канал), тим вигідніше витратити час на пакування.
- **Словник.** gzip замінює повтори посиланнями назад. JSON із тисячею однакових ключів — ідеальний випадок.
- **Одноразова й повторна праця.** Статика: стиснути раз на 11-му рівні. Динаміка: щоразу, тому дешево.

## 8. Передбачте

1. `gzip on;` без `gzip_types`. Чи стиснеться `main.js`?

   *Міркування:* ні. Типово лише `text/html`.

2. Nginx за балансувальником, що додає `Via`. Стиснення зникло.

   *Міркування:* `gzip_proxied off` забороняє стискати відповіді на запити через проксі. Потрібно `any`.

3. `gzip_types *;`

   *Міркування:* стискатиметься все, разом із картинками й відео. Процесор завантажено, користі немає.

## 9. Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Немає `gzip_types` | стискається лише HTML | перелік типів |
| `gzip_comp_level 9` | процесор завантажено заради 1–2 % | 5 |
| Немає `gzip_vary` | CDN віддає не той варіант | `gzip_vary on` |
| Старий `.gz` поруч із новим файлом | стара версія в частини клієнтів | стискати під час збирання |
| Стиснення і в застосунку, і в nginx | подвійне налаштування, плутанина | лише nginx |

## 10. Задачі

**Рівень 1**

1. Яким заголовком клієнт повідомляє про підтримку?
2. Який тип стискається без `gzip_types`?
3. Чому не стискають JPEG?
4. Що робить `gzip_static on`?
5. Навіщо `Vary: Accept-Encoding`?

**Рівень 2**

6. Перевірте командою, чи стиснуто `/main.js`, і порівняйте розміри.
7. Чому рівень 9 рідко виправданий на льоту?
8. JSON від API не стискається, хоча `gzip on`. Дві причини.
9. Коли відповідь після стиснення більша?
10. Чому зник `Content-Length`?

**Рівень 3**

11. Файл 900 КБ стискається до 180 КБ за 12 мс. Канал 20 Мбіт/с. Скільки часу заощаджено?
12. На якій швидкості каналу стиснення з попередньої задачі перестає бути вигідним?
13. Поясніть BREACH і чому маскування токена допомагає.
14. Налаштуйте збирання: файли `.gz` і `.br` готові, nginx віддає найкраще.
15. Чому стиснення погіршує `sendfile`?

## Відповіді

1. `Accept-Encoding`.
2. `text/html`.
3. Він уже стиснутий, виграшу немає.
4. Віддає готовий файл `.gz`, якщо він є.
5. Щоб кеші зберігали окремі копії для різних можливостей клієнтів.
6. `curl -s -o /dev/null -w '%{size_download}\n' -H 'Accept-Encoding: gzip' URL` і те саме з `identity`; `curl -sI` покаже `Content-Encoding`.
7. Кілька відсотків розміру за багаторазово більший час процесора.
8. `application/json` немає в `gzip_types`; відповідь менша за `gzip_min_length`; або запит прийшов через проксі.
9. Коли вона дуже мала або вже стиснута.
10. Розмір невідомий до кінця стиснення, тож відповідь іде частинами.
11. Без: 900 × 8 / 20 000 = 0,36 с. Зі стисненням: 0,072 + 0,012 = 0,084 с. Заощаджено близько 0,28 с.
12. Економія 720 КБ = 5760 Кбіт за 12 мс: 480 Мбіт/с.
13. Секрет і введений текст стискаються разом: збіг зменшує розмір, і зловмисник підбирає символи. Випадкова маска щоразу міняє вигляд секрету.
14. `gzip_static on;` і блок для `.br` з розділу 4 або модуль `ngx_brotli` з `brotli_static on;`.
15. `sendfile` копіює файл ядром без зміни; стиснення вимагає прочитати, обробити й записати в процесі nginx.
