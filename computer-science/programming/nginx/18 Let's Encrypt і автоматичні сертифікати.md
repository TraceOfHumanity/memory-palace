# Let's Encrypt і автоматичні сертифікати

Сертифікати колись купували на рік і забували поновити. Let's Encrypt видає їх безплатно, але на короткий строк, тож поновлення мусить робити програма. Протокол цієї розмови називається ACME, і зрозуміти його варто хоча б для того, щоб уміти полагодити.

Пов'язані нотатки: [[17 HTTPS і TLS у nginx]], [[03 Криптографія для розробника]], [[12 DNS — від імені до адреси]], [[13 TLS і сертифікати]], [[Nginx — зміст]].

---

## 1. Як центр перевіряє, що домен ваш

```text
1. клієнт ACME → центр:    хочу сертифікат на shop.test
2. центр → клієнт:         доведи: поклади цей текст за такою адресою
3. клієнт:                 кладе файл
4. центр → shop.test:80:   GET /.well-known/acme-challenge/ТОКЕН
5. збіглося → центр підписує сертифікат
```

Центр не перевіряє, хто ви й чи чесний сайт. Лише те, що ви керуєте доменом.

| Перевірка | Де доказ | Маска `*.` | Коли |
|---|---|---|---|
| HTTP-01 | файл на порту 80 | ні | звичайний сайт |
| DNS-01 | запис TXT `_acme-challenge` | **так** | маски, сервери без доступу з інтернету |
| TLS-ALPN-01 | особливий сертифікат на порту 443 | ні | порт 80 закрито |

**Строки.** Звичайний сертифікат Let's Encrypt діє 90 днів, є шестиденні. Галузь домовилася скорочувати строки для всіх центрів: 200 днів з березня 2026, 100 — з 2027, 47 — з 2029. Let's Encrypt переходить на 64 дні 2027 року й на 45 — 2028. Поновлювати руками стає неможливо.

**Обмеження.** Є ліміти на кількість сертифікатів для домену за тиждень і на невдалі спроби за годину. Тому налаштовують на **тестовому** центрі (staging), де ліміти великі, а сертифікатам браузери не вірять.

## 2. Certbot

```bash
sudo apt install certbot
sudo certbot certonly --webroot -w /var/www/acme -d shop.test -d www.shop.test --deploy-hook 'nginx -s reload'
```

| Режим | Що робить |
|---|---|
| `--webroot -w ТЕКА` | кладе файл, який віддає ваш nginx; конфігурації не чіпає |
| `--nginx` | сам змінює конфігурацію nginx |
| `--standalone` | піднімає власний сервер на порту 80, nginx треба зупинити |
| `--dns-…` | додає запис у DNS через API |

`--webroot` найпередбачуваніший: ваша конфігурація лишається вашою.

### Ключовий приклад: перший сертифікат від початку до кінця

Замість справжнього центру тут **Pebble** — тестовий сервер ACME від авторів Let's Encrypt. Він працює в сусідньому контейнері `pebble`, а решта така сама, як у житті.

Курка і яйце: блок `listen 443 ssl` не запуститься без сертифіката, а сертифікат не видадуть без працюючого nginx. Тому спершу лише порт 80:

`/etc/nginx/conf.d/shop.conf`:

```nginx
server {
    listen 80;
    server_name shop.test www.shop.test;

    location ^~ /.well-known/acme-challenge/ {
        root /var/www/acme;
    }

    location / {
        return 301 https://shop.test$request_uri;
    }
}
```


```bash
mkdir -p /var/www/acme
nginx -t -q && nginx -s reload
acme() { REQUESTS_CA_BUNDLE=/root/lab/pebble.minica.pem certbot "$@" --server https://pebble:14000/dir --agree-tos --register-unsafely-without-email -n 2>&1; }
acme certonly --webroot -w /var/www/acme -d shop.test -d www.shop.test | grep -E '^(Success|Cert.*saved|Key|This)'
ls /etc/letsencrypt/live/shop.test/
grep acme-challenge /var/log/nginx/access.log | cut -d'"' -f2,3,6 | cut -c1-60,85-120 | sort -u
```

```text
Successfully received certificate.
Certificate is saved at: /etc/letsencrypt/live/shop.test/fullchain.pem
Key is saved at:         /etc/letsencrypt/live/shop.test/privkey.pem
This certificate expires on 2027-01-04.
README
cert.pem
chain.pem
fullchain.pem
privkey.pem
GET /.well-known/acme-challenge/AWPrvdwJ89WpE8IfolpcV8vz89Lh" 200 87 "LetsEncrypt-Pebble-VA (lin
GET /.well-known/acme-challenge/FWv-el9VocEi39WfEF8Qmh8iVmz6" 200 87 "LetsEncrypt-Pebble-VA (lin
```

Тепер другий файл із HTTPS:

`/etc/nginx/conf.d/shop-tls.conf`:

```nginx
server {
    listen 443 ssl;
    server_name shop.test;
    ssl_certificate     /etc/letsencrypt/live/shop.test/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/shop.test/privkey.pem;

    location / { return 200 "secure\n"; }
}
```

```bash
nginx -t -q && nginx -s reload
curl -s --cacert pebble-root.pem https://shop.test/
```

```text
secure
```

1. **За протоколом.** У журналі видно запити центру до `/.well-known/acme-challenge/…`. Це і є доказ.
2. **За блоками.** Виняток `^~` стоїть поруч із перенаправленням. Без нього запит центру пішов би на HTTPS; Let's Encrypt таке перенаправлення приймає, але лише поки HTTPS справний.
3. **За файлами.** `live/…` — символічні посилання на останню версію в `archive/`. Шлях у nginx не змінюється ніколи.

**Урок:** порт 80 лишають відкритим назавжди, а шлях перевірки — поза всіма правилами доступу, перенаправленнями й застосунком.

## 3. Поновлення

Пакет certbot встановлює таймер systemd, який двічі на день запускає `certbot renew`. Поновлюється лише те, чому лишилося менше третини строку.

```bash
cat > /etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh <<'X'
#!/bin/sh
nginx -t -q && nginx -s reload
X
chmod +x /etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh
serial() { echo | openssl s_client -connect shop.test:443 -servername shop.test 2>/dev/null | openssl x509 -noout -serial; }
before=$(serial)
acme renew --force-renewal --no-random-sleep-on-renew | grep -iE 'success|fail'
sleep 1; [ "$before" != "$(serial)" ] && echo 'server uses the new certificate'
```

```text
  /etc/letsencrypt/live/shop.test/fullchain.pem (success)
server uses the new certificate
```

Гачок `deploy` обов'язковий: файл на диску новий, а nginx без `reload` тримає старий у пам'яті. Це найчастіша причина «сертифікат прострочено, хоча certbot працює».

Перевірка перед тим, як забути: `certbot renew --dry-run`. І незалежний моніторинг терміну, який дивиться на сайт ззовні.

## 4. Сертифікати всередині nginx

Офіційний модуль `ngx_http_acme_module` робить усе це без certbot:

```bash
sudo apt install nginx-module-acme
```

У `nginx.conf` на самому початку: `load_module modules/ngx_http_acme_module.so;`.

```nginx
resolver 127.0.0.11;

acme_issuer lab {
    uri https://pebble:14000/dir;
    ssl_trusted_certificate /root/lab/pebble.minica.pem;
    state_path /var/cache/nginx/acme-lab;
    accept_terms_of_service;
}

acme_shared_zone zone=ngx_acme_shared:1M;

server {
    listen 443 ssl;
    server_name api.shop.test;

    acme_certificate      lab;
    ssl_certificate       $acme_certificate;
    ssl_certificate_key   $acme_certificate_key;
    ssl_certificate_cache max=2;

    location / { return 200 "api secure\n"; }
}
```

```bash
sed -i '1i load_module modules/ngx_http_acme_module.so;' /etc/nginx/nginx.conf
nginx -t -q && nginx -s reload
for i in $(seq 15); do curl -s --cacert pebble-root.pem https://api.shop.test/ 2>/dev/null && break; sleep 1; done
ls /var/cache/nginx/acme-lab | sed 's/-[0-9a-f]\{8,\}/-…/'
```

```text
api secure
account.key
account.url
api.shop.test-….crt
api.shop.test-….key
```

Для справжнього центру: `uri https://acme-v02.api.letsencrypt.org/directory;` і без `ssl_trusted_certificate`.

- Курки і яйця немає: сервер запускається без сертифіката й отримує його за кілька секунд.
- `reload` після поновлення не потрібен.
- `state_path` зберігають між перезапусками, інакше кожен старт проситиме новий сертифікат і впреться в ліміт.
- Порт 80 має слухати хоч один `server`.
- Маски не підтримуються: немає DNS-01.

| | certbot | модуль ACME | Caddy, Traefik |
|---|---|---|---|
| Окрема програма й таймер | так | ні | ні |
| Маски | так, через DNS | ні | так |
| Кілька серверів nginx | складно | складно | спільне сховище |

## 5. Маски й кілька серверів

```bash
sudo certbot certonly --dns-cloudflare --dns-cloudflare-credentials ~/.secrets/cf.ini -d shop.test -d '*.shop.test'
```

Доступ до DNS — дуже потужний ключ: з ним можна отримати сертифікат на будь-що у вашій зоні. Видавайте токен лише на одну зону, права файлу `600`.

Якщо серверів кілька, HTTP-перевірка може прийти не на той, де лежить файл. Виходи: DNS-01; один сервер, що поновлює, та копіювання; TLS на балансувальнику хмари.

## 6. Кілька способів думати

- **Ключ під килимком.** Центр каже: «Якщо це ваш дім, покладіть під килимок записку з цим словом». Знайшов — довів. Хто в домі живе, його не обходить.
- **Орендований, а не куплений.** Короткий строк — не незручність, а захист: викрадений ключ марний уже за кілька тижнів, і поломка поновлення виявляється швидко.
- **Три незалежні частини.** Довести → отримати файл → застосувати. Коли щось не працює, з'ясуйте, яка з трьох.

## 7. Коли не виходить

| Повідомлення | Причина |
|---|---|
| `Connection refused` / `Timeout during connect` | закрито порт 80, неправильний запис A, зайвий AAAA |
| `Invalid response … 404` | запит потрапив в інший `server` або `location` |
| `unauthorized … 403` | правило `location ~ /\.` закрило `.well-known` |
| `too many certificates already issued` | ліміт; чекати, далі пробувати на staging |
| `CAA record prevents issuance` | запис CAA у DNS дозволяє інший центр |

Перевірити самому, як це зробить центр:

```bash
mkdir -p /var/www/acme/.well-known/acme-challenge
echo ok > /var/www/acme/.well-known/acme-challenge/test
curl -s -w '%{http_code}\n' http://shop.test/.well-known/acme-challenge/test
```

```text
ok
200
```

## 8. Передбачте

1. Закрили порт 80 у фаєрволі «для безпеки». Коли з'явиться проблема?

   *Міркування:* за один-два місяці, коли настане поновлення. Найгірший вид поломки: причину вже забули.

2. Правило `location ~ /\. { deny all; }` і HTTP-01.

   *Міркування:* `.well-known` починається з крапки. Рятує `^~` у блоці перевірки.

3. Контейнер із модулем ACME без тому для `state_path`.

   *Міркування:* кожне розгортання просить новий сертифікат; кілька випусків за день — і ліміт.

## 9. Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Немає гачка `deploy` | старий сертифікат у пам'яті | `reload` після поновлення |
| Спроби на справжньому центрі | блокування на годину чи тиждень | `--test-cert`, `--dry-run` |
| Копіювати файли з `live` вручну | вони старіють | вказувати шлях напряму |
| Запис AAAA на неіснуючу адресу | перевірка йде через IPv6 і падає | виправити DNS |
| Немає зовнішнього моніторингу | дізнаєтесь від клієнтів | перевірка терміну щодня |

## 10. Задачі

**Рівень 1**

1. Що доводить перевірка HTTP-01?
2. Скільки діє звичайний сертифікат Let's Encrypt?
3. Яка перевірка потрібна для `*.shop.test`?
4. Чому порт 80 лишають відкритим?
5. Навіщо `reload` після поновлення?

**Рівень 2**

6. Напишіть блок nginx для перевірки, який не зачепить жодне інше правило.
7. Чим `--webroot` кращий за `--standalone`?
8. Як перевірити поновлення, не витрачаючи ліміту?
9. Що таке `live` та `archive`?
10. Як розв'язує проблему першого запуску модуль ACME?

**Рівень 3**

11. Сервер у приватній мережі без доступу ззовні. Як отримати довірений сертифікат?
12. Чому скорочення строку до 47 днів підвищує безпеку, хоча роботи більше?
13. Два сервери за балансувальником, HTTP-01 проходить через раз. Поясніть і виправте.
14. Чи може зловмисник отримати сертифікат на ваш домен? Як це помітити й ускладнити?
15. Сертифікат на диску дійсний ще 60 днів, а браузер каже «прострочено». Послідовність перевірок?

## Відповіді

1. Що ви керуєте вмістом сайту за цим доменом на порту 80.
2. 90 днів.
3. DNS-01.
4. Для перенаправлення на HTTPS і для перевірок під час поновлення.
5. Nginx читає файл лише під час завантаження конфігурації.
6. `location ^~ /.well-known/acme-challenge/ { root /var/www/acme; }`
7. Не треба зупиняти nginx.
8. `certbot renew --dry-run`.
9. `archive` містить усі версії, `live` — посилання на останню.
10. Адреса сертифіката — змінна: сервер стартує без нього й отримує згодом.
11. DNS-01: центр дивиться лише на запис TXT.
12. Викрадений ключ і помилково виданий сертифікат діють недовго, а поновлення перевіряється часто.
13. Файл лежить на одному сервері, а запит центру потрапляє на інший. DNS-01, спільна тека або проксі шляху перевірки на один сервер.
14. Якщо захопить DNS або сервер. Помітити — журнали Certificate Transparency; ускладнити — запис CAA і захист облікового запису DNS.
15. Що віддає сервер (`s_client`) → чи був `reload` → чи той шлях у конфігурації → чи не стоїть попереду CDN зі своїм сертифікатом.
