# HTTPS і TLS у nginx

HTTPS — звичайний HTTP усередині зашифрованого з'єднання. Nginx тримає сертифікат, розшифровує запит і далі працює з ним як зі звичайним. Увімкнути це просто; складніше зробити так, щоб не лишилося застарілих протоколів, незахищених адрес і забутих сертифікатів.

Пов'язані нотатки: [[03 Криптографія для розробника]], [[13 TLS і сертифікати]], [[18 Let's Encrypt і автоматичні сертифікати]], [[19 HTTP2 і HTTP3 у nginx]], [[Nginx — зміст]].

---

## 1. Що дає TLS

Як двоє домовляються про ключ при свідках, хто ручається за сертифікат і що коштує рукостискання — у [[13 TLS і сертифікати]]. Тут — що з цього налаштовують у nginx.

| Властивість | Від чого захищає |
|---|---|
| Шифрування | сусід у Wi-Fi читає паролі |
| Цілісність | провайдер вставляє рекламу |
| Автентичність | підроблений сервер видає себе за ваш |

Не захищає: від зламаного сервера, від помилок застосунку, від того, хто бачить, **з якою адресою** ви з'єднуєтесь. Замок у браузері означає «з'єднання захищене», а не «сайт чесний».

## 2. Сертифікат і ланцюжок

```text
кореневий центр (у браузері) ─підписав─► проміжний ─підписав─► shop.test
```

Файл `fullchain.pem` містить сертифікат сайту **і** проміжні, у цьому порядку. Кореневий не додають. Приватний ключ `privkey.pem` лишається на сервері, права `600`.

Створімо власний навчальний центр із проміжною ланкою:

```bash
mkdir -p /etc/nginx/tls && cd /etc/nginx/tls
key() { openssl ecparam -genkey -name prime256v1 -noout -out "$1.key"; }
key root; openssl req -x509 -new -key root.key -days 3650 -subj '/CN=Lab Root' -out root.crt
sign() { openssl req -new -key "$1.key" -subj "/CN=$2" | openssl x509 -req -CA "$3.crt" -CAkey "$3.key" -CAcreateserial -days 90 -extfile <(printf "$4") -out "$1.crt" 2>/dev/null; }
key inter; sign inter 'Lab Intermediate' root 'basicConstraints=critical,CA:TRUE'
key shop;  sign shop shop.test inter 'subjectAltName=DNS:shop.test,DNS:www.shop.test'
cat shop.crt inter.crt > shop.fullchain.crt
chmod 600 *.key; cd /root/lab
```

### Ключовий приклад: «у мене працює, у клієнта ні»

`/etc/nginx/conf.d/shop.conf`:

```nginx
server {
    listen 443 ssl;
    server_name shop.test;
    ssl_certificate     tls/shop.fullchain.crt;
    ssl_certificate_key tls/shop.key;

    location / { return 200 "secure, $ssl_protocol $ssl_cipher\n"; }
}

server {
    listen 8443 ssl;
    server_name shop.test;
    ssl_certificate     tls/shop.crt;
    ssl_certificate_key tls/shop.key;

    location / { return 200 "secure\n"; }
}
```

```bash
nginx -t -q && nginx -s reload
CA=/etc/nginx/tls/root.crt
curl -s --cacert $CA https://shop.test/
curl -s --cacert $CA https://shop.test:8443/ 2>&1 | head -1
chain() { openssl s_client -connect shop.test:$1 -servername shop.test -CAfile $CA </dev/null 2>/dev/null | grep -E '^ [0-9] s:|Verify return'; }
echo '--- 443'; chain 443; echo '--- 8443'; chain 8443
```

```text
secure, TLSv1.3 TLS_AES_256_GCM_SHA384
curl: (60) SSL certificate problem: unable to get local issuer certificate
--- 443
 0 s:CN=shop.test
 1 s:CN=Lab Intermediate
Verify return code: 0 (ok)
    Verify return code: 0 (ok)
    Verify return code: 0 (ok)
--- 8443
 0 s:CN=shop.test
Verify return code: 21 (unable to verify the first certificate)
    Verify return code: 21 (unable to verify the first certificate)
    Verify return code: 21 (unable to verify the first certificate)
```

1. **За ланцюгом.** На 8443 надіслано лише сертифікат сайту. Клієнт знає корінь, але не бачить, хто з'єднує їх.
2. **За клієнтом.** Браузери часто пам'ятають проміжні з інших сайтів або докачують їх, тож помилки немає. `curl`, мобільні застосунки й сервери цього не роблять.
3. **За перевіркою.** Кількість рядків `s:` має бути більшою за один, а `Verify return code` — `0 (ok)`.

**Урок:** у `ssl_certificate` завжди `fullchain`. «У моєму браузері працює» нічого не доводить; перевіряйте через `openssl s_client`.

## 3. Рукостискання

TLS 1.3 домовляється за один обмін, TLS 1.2 — за два; що саме пересилають, розібрано в [[13 TLS і сертифікати]].

На дорозі 100 мс перший запит через TLS 1.3 коштує близько 300 мс: TCP, TLS, сам запит. Тому важать повторне використання з'єднань і сесій.

- **SNI** — ім'я сайту в першому повідомленні. За ним nginx обирає сертифікат. Воно йде відкрито; приховує його лише ECH.
- **Пряма секретність** (forward secrecy): ключ сесії тимчасовий, тож викрадений згодом ключ сервера не розшифрує старих записів.

## 4. Сучасні параметри

`/etc/nginx/snippets/tls.conf`:

```nginx
ssl_protocols TLSv1.2 TLSv1.3;
ssl_ciphers ECDHE-ECDSA-AES128-GCM-SHA256:ECDHE-RSA-AES128-GCM-SHA256:ECDHE-ECDSA-AES256-GCM-SHA384:ECDHE-RSA-AES256-GCM-SHA384:ECDHE-ECDSA-CHACHA20-POLY1305:ECDHE-RSA-CHACHA20-POLY1305;
ssl_prefer_server_ciphers off;
ssl_session_cache shared:tls:10m;
ssl_session_timeout 1d;
ssl_session_tickets off;
```

- TLS 1.0 і 1.1 типово вимкнено з версії 1.27.3; у старіших їх треба прибрати самим.
- `ssl_ciphers` діє лише для TLS 1.2. Для 1.3 усі набори безпечні.
- `prefer_server_ciphers off`: телефон без апаратного AES сам обере швидший ChaCha20.
- Кеш сесій на 10 МБ — близько 40 000 сесій: повторний візит обходиться без повного рукостискання.
- Готові набори під різну сумісність дає генератор Mozilla SSL Configuration Generator.

```bash
sed -i 's|ssl_certificate_key tls/shop.key;|ssl_certificate_key tls/shop.key;\n    include snippets/tls.conf;|' /etc/nginx/conf.d/shop.conf
nginx -t -q && nginx -s reload
curl -s --cacert $CA https://shop.test/
curl -s --cacert $CA --tls-max 1.2 https://shop.test/
curl -s --cacert $CA --tls-max 1.1 https://shop.test/
```

```text
secure, TLSv1.3 TLS_AES_256_GCM_SHA384
secure, TLSv1.2 ECDHE-ECDSA-AES256-GCM-SHA384
curl: (35) TLS connect error: error:0A0000BF:SSL routines::no protocols available
```

### OCSP stapling

Раніше радили `ssl_stapling on`, щоб сервер сам додавав доказ, що сертифікат не відкликано. Let's Encrypt 2025 року вимкнув OCSP і перейшов на списки відкликання та короткі сертифікати. Для його сертифікатів директива лише дасть попередження `"ssl_stapling" ignored`.

## 5. Усе на HTTPS

```nginx
server {
    listen 80 default_server;
    server_name _;
    return 301 https://shop.test$request_uri;
}
```

Перший запит на `http://` усе одно йде відкрито, і його можна перехопити. **HSTS** каже браузеру: далі лише HTTPS, навіть якщо користувач набрав `http`.

```nginx
add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
```

Обережно вмикати поступово: `max-age=300` → день → місяць → рік. Поки строк не минув, повернути сайт на HTTP неможливо, а `includeSubDomains` зачепить і внутрішні піддомени без сертифіката. `preload` вписує домен у самі браузери; вийти звідти — місяці.

Заголовок має сенс лише у відповіді через HTTPS: по HTTP браузер його ігнорує.

**Змішаний вміст.** Сторінка на HTTPS просить `http://…/a.js` — браузер блокує. Виправляють адреси; тимчасово допомагає `Content-Security-Policy: upgrade-insecure-requests`.

## 6. Кілька сайтів і сертифікатів

Кожен `server` має власну пару. Маска `*.shop.test` охоплює один рівень: `api.shop.test`, але не `a.b.shop.test` і не сам `shop.test`.

Два види ключів водночас: сучасним клієнтам швидкий ECDSA, старим RSA:

```nginx
ssl_certificate     tls/ecdsa.crt;
ssl_certificate_key tls/ecdsa.key;
ssl_certificate     tls/rsa.crt;
ssl_certificate_key tls/rsa.key;
```

Невідоме ім'я краще відхилити ще до сертифіката:

```nginx
server {
    listen 443 ssl default_server;
    ssl_reject_handshake on;
}
```

```bash
nginx -t -q && nginx -s reload
curl -s -k --connect-to unknown.test:443:127.0.0.1:443 https://unknown.test/
curl -s --cacert $CA https://shop.test/
```

```text
curl: (35) TLS connect error: error:0A000458:SSL routines::tlsv1 unrecognized name
secure, TLSv1.3 TLS_AES_256_GCM_SHA384
```

## 7. Сертифікат клієнта (mTLS)

Сервер теж може вимагати сертифікат. Так захищають внутрішні API й адмінки:

```bash
cd /etc/nginx/tls; key anna; sign anna anna root 'extendedKeyUsage=clientAuth'; cd /root/lab
```

```nginx
server {
    listen 9443 ssl;
    server_name shop.test;
    ssl_certificate         tls/shop.fullchain.crt;
    ssl_certificate_key     tls/shop.key;
    ssl_client_certificate  tls/root.crt;
    ssl_verify_client       optional;

    location / {
        if ($ssl_client_verify != SUCCESS) { return 403 "certificate required\n"; }
        return 200 "hello $ssl_client_s_dn\n";
    }
}
```

```bash
nginx -t -q && nginx -s reload
curl -s --cacert $CA https://shop.test:9443/
curl -s --cacert $CA --cert /etc/nginx/tls/anna.crt --key /etc/nginx/tls/anna.key https://shop.test:9443/
```

```text
certificate required
hello CN=anna
```

`ssl_verify_client on` відхиляє всіх без сертифіката з кодом 400, `optional` лишає рішення вам. Застосунку передають `$ssl_client_s_dn` у заголовку, перезаписуючи те, що надіслав клієнт.

## 8. Перевірка й терміни

```bash
openssl x509 -in /etc/nginx/tls/shop.crt -noout -subject -issuer -enddate -ext subjectAltName
openssl x509 -in /etc/nginx/tls/shop.crt -noout -checkend $((30*86400)) && echo 'more than 30 days left'
diff <(openssl x509 -in /etc/nginx/tls/shop.crt -noout -pubkey) <(openssl pkey -in /etc/nginx/tls/shop.key -pubout) && echo 'key matches certificate'
```

```text
subject=CN=shop.test
issuer=CN=Lab Intermediate
notAfter=Mar 29 21:40:20 2027 GMT
X509v3 Subject Alternative Name:
    DNS:shop.test, DNS:www.shop.test
Certificate will not expire
more than 30 days left
key matches certificate
```

`-checkend` зручний для моніторингу. Перевіряйте **те, що віддає сервер**, а не файл: після заміни файлу без `reload` nginx тримає старий сертифікат у пам'яті.

Зовнішня оцінка: SSL Labs, `testssl.sh`.

| Повідомлення | Причина |
|---|---|
| `key values mismatch` | ключ від іншого сертифіката |
| `cannot load certificate … no such file` | шлях або права |
| `NET::ERR_CERT_COMMON_NAME_INVALID` | домену немає в `subjectAltName` |
| `unable to get local issuer certificate` | немає проміжного |
| `The plain HTTP request was sent to HTTPS port` | `http://` на порт 443 |
| `wrong version number` | навпаки, HTTPS на порт без `ssl` |

## 9. Кілька способів думати

- **Паспорт і конверт.** Сертифікат — паспорт із печаткою установи, якій довіряють. Шифрування — запечатаний конверт. Конверт без паспорта можна вручити шахраєві.
- **Відкритий ключ і секрет сесії.** Повільна асиметрична математика потрібна раз, щоб домовитися про ключ. Далі працює швидка симетрична.
- **Межа довіри.** TLS закінчується на nginx. Чи безпечна ділянка до застосунку? На одній машині — так; через мережу дата-центру — питання, і там шифрують теж.

## 10. Передбачте

1. Замінили файли сертифіката, `reload` не зробили.

   *Міркування:* nginx віддає старий, поки він не закінчиться, і одного ранку сайт перестає відкриватися.

2. Сертифікат на `*.shop.test`, відкрили `https://shop.test`.

   *Міркування:* помилка імені. Маска не охоплює головний домен.

3. `ssl_protocols TLSv1.3;` і старий платіжний термінал.

   *Міркування:* не з'єднається. Лишайте TLS 1.2, якщо серед клієнтів є не лише браузери.

## 11. Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `cert.pem` замість `fullchain.pem` | мобільні й `curl` не працюють | `fullchain` |
| HSTS одразу на рік із піддоменами | внутрішні сервіси недоступні | поступово |
| Немає `reload` після поновлення | прострочений сертифікат | гачок після поновлення |
| Ключ у Git або права 644 | підробка сайту | 600, сховище секретів |
| `curl -k`, `verify=False` «щоб працювало» | захисту немає | виправити ланцюг |

## 12. Шпаргалка

```text
listen 443 ssl; http2 on;
ssl_certificate      fullchain
ssl_protocols        TLSv1.2 TLSv1.3
перевірка            openssl s_client -connect h:443 -servername h
термін               openssl x509 -checkend
невідоме ім'я        ssl_reject_handshake on
HSTS                 max-age поступово
```

## 13. Задачі

**Рівень 1**

1. Які три властивості дає TLS?
2. Що містить `fullchain.pem`?
3. Для чого SNI?
4. Які версії протоколу лишити?
5. Що робить HSTS?

**Рівень 2**

6. Перенаправте весь HTTP на HTTPS, лишивши шлях і параметри.
7. Як дізнатися, коли закінчується сертифікат працюючого сайту?
8. Чи охоплює `*.shop.test` адресу `v1.api.shop.test`?
9. Чому HSTS вмикають поступово?
10. Що означає `key values mismatch`?

**Рівень 3**

11. У Chrome сайт відкривається, а застосунок для Android каже `Trust anchor not found`. Причина й перевірка?
12. Чим пряма секретність корисна, якщо ключ сервера викрали через рік?
13. Порахуйте час до першого байта на новому з'єднанні за дороги 80 мс для TLS 1.2 і 1.3.
14. Навіщо вимикати `ssl_session_tickets` на кількох серверах або чим це замінити?
15. Чому перенаправлення з HTTP на HTTPS саме по собі не захищає від перехоплення?

## Відповіді

1. Шифрування, цілісність, автентичність.
2. Сертифікат сайту й проміжні.
3. Щоб сервер вибрав сертифікат до того, як побачить `Host`.
4. TLS 1.2 і 1.3.
5. Змушує браузер ходити лише через HTTPS до кінця строку.
6. `server { listen 80; server_name shop.test; return 301 https://shop.test$request_uri; }`
7. `openssl s_client -connect shop.test:443 -servername shop.test </dev/null | openssl x509 -noout -enddate`.
8. Ні: маска охоплює лише один рівень.
9. Помилку не скасувати, доки не мине строк у браузерах.
10. Приватний ключ не від цього сертифіката.
11. Не надіслано проміжного сертифіката. `openssl s_client` покаже одну ланку.
12. Записаний раніше трафік розшифрувати не вдасться: ключі сесій були тимчасові й знищені.
13. TLS 1.3: TCP 80 + TLS 80 + запит 80 = 240 мс. TLS 1.2: 320 мс.
14. Ключ квитків довго живе в пам'яті: його викрадення послаблює пряму секретність, а на різних серверах він різний, і відновлення не працює. Заміна — спільний файл `ssl_session_ticket_key`, який регулярно міняють.
15. Перший запит іде відкрито: зловмисник може перехопити його й не пустити далі. Закриває HSTS, а для найпершого візиту — `preload`.
