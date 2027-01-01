# TCP та UDP через nginx

Не все говорить HTTP: база, черга повідомлень, пошта, DNS, ігровий сервер. Для них nginx має блок `stream`. Він не розуміє змісту, а лише приймає з'єднання й пересилає байти, зате працює з будь-яким протоколом.

Пов'язані нотатки: [[12 Балансування навантаження в nginx]], [[17 HTTPS і TLS у nginx]], [[10 TCP — з'єднання й надійність]], [[17 CDN, проксі й балансування]], [[Nginx — зміст]].

---

## 1. Рівні 4 і 7

| | `stream` (рівень 4) | `http` (рівень 7) |
|---|---|---|
| Бачить | адреси, порти, байти | домен, шлях, заголовки |
| Розподіляє | з'єднання | запити |
| Уміє | TLS, балансування, обмеження | те саме, кеш, стиснення, переписування |
| Приклад | PostgreSQL, Redis, SSH, DNS | сайти, API |

Рівень 4 простіший і швидший, рівень 7 розумніший. Для сайту беруть 7, якщо немає причини не розшифровувати TLS.

## 2. Проксі TCP

`stream` стоїть **поруч** з `http`, а не всередині. Файли з `conf.d` підключено в `http`, тому потрібна окрема тека:

```bash
mkdir -p /etc/nginx/stream.d
echo 'stream { include /etc/nginx/stream.d/*.conf; }' >> /etc/nginx/nginx.conf
```

`echo.mjs` — сервер, що повертає рядки й називає себе:

```js
import net from 'node:net';

const [port, name] = process.argv.slice(2);

net.createServer((socket) => {
  socket.on('data', (data) => socket.write(`${name} got ${JSON.stringify(String(data))}\n`));
  socket.on('error', () => {});
}).listen(Number(port));
```

`/etc/nginx/stream.d/echo.conf`:

```nginx
upstream echo {
    zone echo 64k;
    least_conn;
    server 127.0.0.1:7001 max_fails=2 fail_timeout=10s;
    server 127.0.0.1:7002 max_fails=2 fail_timeout=10s;
}

log_format tcp '$remote_addr -> $upstream_addr $status in=$bytes_received out=$bytes_sent $session_time';

server {
    listen 7000;
    proxy_pass echo;
    proxy_connect_timeout 2s;
    proxy_timeout 10m;
    access_log /var/log/nginx/tcp.log tcp;
}
```

```bash
node echo.mjs 7001 A & node echo.mjs 7002 B & sleep .6
nginx -t -q && nginx -s reload
for i in 1 2 3; do (echo hi; sleep .2) | nc -w 2 127.0.0.1 7000; done
cat /var/log/nginx/tcp.log
```

```text
A got "hi\n"
B got "hi\n"
A got "hi\n"
127.0.0.1 -> 127.0.0.1:7001 200 in=3 out=13 2.204
127.0.0.1 -> 127.0.0.1:7002 200 in=3 out=13 2.189
127.0.0.1 -> 127.0.0.1:7001 200 in=3 out=13 2.202
```

- `proxy_timeout` — дозволена тиша, типово 10 хвилин. Довгі сесії бази обриваються саме тут.
- Розподіляються **з'єднання**. Якщо застосунок тримає пул із 10 з'єднань годинами, новий сервер бази не отримає нічого до перепід'єднання.
- Коли клієнт закриває свій напрямок, nginx розриває з'єднання повністю. Протоколам, що надсилають запит і одразу закривають запис, потрібен `proxy_half_close on;`.
- `$status` тут — 200, 502 тощо, хоча HTTP немає.

**Бази.** Балансувати можна читання з копій. Записи мусять іти на головний сервер, а nginx не знає, хто він: для цього є Patroni з HAProxy, PgBouncer чи Pgpool.

## 3. UDP

```nginx
server {
    listen 5353 udp;
    proxy_pass 127.0.0.1:5300;
    proxy_responses 1;
    proxy_timeout 2s;
}
```

`udp.mjs`:

```js
import dgram from 'node:dgram';

const socket = dgram.createSocket('udp4');
socket.on('message', (message, from) => socket.send(`pong ${message}`, from.port, from.address));
socket.bind(5300);
```

```bash
node udp.mjs & sleep .5
nginx -t -q && nginx -s reload
printf ping | nc -u -w 1 127.0.0.1 5353; echo
```

```text
pong ping
```

У UDP немає з'єднань, тож nginx вигадує «сеанс»: `proxy_responses 1` каже, що після однієї відповіді сеанс можна закрити.

## 4. TLS

```text
завершення:  клієнт ══TLS══► nginx ──відкрито──► сервер
проходження: клієнт ══TLS═══════════════════════► сервер   (nginx бачить лише SNI)
```

### Ключовий приклад: один порт 443, два власники сертифікатів

Сайт обслуговує цей nginx, а `vpn.shop.test` — окрема програма зі своїм сертифікатом. Порт один. `ssl_preread` читає ім'я з першого пакета, не розшифровуючи нічого:


```nginx
map $ssl_preread_server_name $target {
    vpn.shop.test  127.0.0.1:9443;
    default        127.0.0.1:8443;
}

server {
    listen 443;
    ssl_preread on;
    proxy_pass $target;
    proxy_protocol on;
}
```

`/etc/nginx/conf.d/backends.conf` (другий `server` грає роль чужої програми):

```nginx
server {
    listen 127.0.0.1:8443 ssl proxy_protocol;
    set_real_ip_from 127.0.0.1;
    real_ip_header proxy_protocol;
    ssl_certificate     tls/shop.crt;
    ssl_certificate_key tls/shop.key;
    return 200 "website, client $remote_addr\n";
}

server {
    listen 127.0.0.1:9443 ssl proxy_protocol;
    ssl_certificate     tls/vpn.crt;
    ssl_certificate_key tls/vpn.key;
    return 200 "vpn app\n";
}
```

```bash
nginx -t -q && nginx -s reload
for h in shop.test vpn.shop.test; do
  curl -sk --connect-to $h:443:127.0.0.1:443 -w '%{certs}' https://$h/ | grep -E '^Subject:|website|vpn app'
done
```

```text
website, client 127.0.0.1
Subject:CN = shop.test
vpn app
Subject:CN = vpn.shop.test
```

1. **За ключами.** Nginx на 443 не має жодного ключа. Кожен клієнт отримав сертифікат своєї програми.
2. **За видимістю.** Йому доступне лише ім'я. Шляху, cookie, коду відповіді він не побачить, тож ні кешу, ні правил за адресою.
3. **За порядком.** Рішення треба ухвалити до першого байта відповіді, маючи лише ClientHello.

**Урок:** проходження TLS зберігає таємницю від проксі, але й позбавляє його всіх можливостей HTTP. Беріть його, коли ключ справді не має потрапити на nginx.

Ім'я в SNI пише клієнт, а сам nginx його не перевіряє. Для розмежування доступу воно не підходить.

## 5. PROXY protocol

На рівні 4 немає заголовків, тому адресу клієнта передають окремим рядком на початку з'єднання:

```text
PROXY TCP4 203.0.113.7 10.0.0.5 51234 443
```

- **Надсилає:** `proxy_protocol on;` у `stream`.
- **Приймає:** `listen … proxy_protocol;` і змінна `$proxy_protocol_addr`.
- Обидві сторони мають домовитися. Якщо надсилає лише одна, друга побачить сміття: `broken header while reading PROXY protocol` або обрив TLS.
- Так само передають адресу балансувальники хмар (AWS NLB, Hetzner, DigitalOcean).
- Приймати його можна лише від відомих адрес, інакше клієнт вигадає будь-яку.

## 6. TLS для протоколу без TLS

Стара програма говорить відкрито, а назовні потрібне шифрування:

```nginx
server {
    listen 6380 ssl;
    ssl_certificate     tls/shop.crt;
    ssl_certificate_key tls/shop.key;
    ssl_client_certificate tls/clients-ca.crt;
    ssl_verify_client on;
    proxy_pass 127.0.0.1:6379;
}
```

Redis доступний лише клієнтам із сертифікатом. Для бази краще її власний TLS і приватна мережа; відкривати базу в інтернет не варто навіть так.

## 7. Обмеження

```nginx
limit_conn_zone $binary_remote_addr zone=tcp:1m;

server {
    listen 7000;
    allow 10.0.0.0/8;
    deny all;
    limit_conn tcp 10;
    proxy_download_rate 1m;
    proxy_pass echo;
}
```

## 8. Кілька способів думати

- **Комутатор і секретар.** `stream` з'єднує дві лінії й не слухає. `http` слухає, переказує своїми словами й може відповісти сам.
- **Одиниця розподілу.** Рівень 4 ділить з'єднання, рівень 7 — запити. Для довгих з'єднань (база, HTTP/2, gRPC) це зовсім різні речі.
- **Коли рішення ухвалюється.** Рівень 4 — за першим пакетом. Рівень 7 — після повного запиту. Звідси різниця і в можливостях, і у швидкості.

## 9. Передбачте

1. Чи можна в `stream` направити `/api` на інший сервер?

   *Міркування:* ні: шлях зашифровано або його просто ніхто не розбирає.

2. Файл `conf.d/db.conf` починається зі `stream {`.

   *Міркування:* `"stream" directive is not allowed here`: `conf.d` підключено в `http`.

3. Пул застосунку тримає 20 з'єднань, `proxy_timeout 10m`, вночі тихо.

   *Міркування:* зранку перші запити отримають `connection reset`. Потрібні keepalive на рівні TCP, менший час життя в пулі або довший тайм-аут.

## 10. Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `stream` у `conf.d` | не запускається | окрема тека, підключена в `main` |
| `proxy_protocol` лише з одного боку | обриви, сміття | обидва |
| Балансування записів бази | дані розходяться | лише читання |
| Порт бази назовні | злам | приватна мережа, `allow` |
| Довіра до SNI | обхід правил | перевірка на кінцевому сервері |

## 11. Задачі

**Рівень 1**

1. Де у файлі розміщують `stream`?
2. Що ділить балансувальник рівня 4?
3. Що таке `ssl_preread`?
4. Для чого PROXY protocol?
5. Що робить `proxy_responses 1`?

**Рівень 2**

6. Проксуйте PostgreSQL із двох копій лише для читання.
7. Чому новий сервер у групі не отримує навантаження від пулів?
8. Який тайм-аут обриває тихі сесії?
9. Чи можна кешувати відповіді в `stream`?
10. Чому `conf.d/tcp.conf` дає помилку?

**Рівень 3**

11. HTTPS-сайт і SSH на одному порту 443. Як їх розрізнити?
12. Коли краще проходження TLS, а коли завершення?
13. Після ввімкнення PROXY protocol на балансувальнику хмари сайт перестав відкриватися. Чому?
14. Чому gRPC через балансувальник рівня 4 ділиться нерівно?
15. Чому адреса клієнта для застосунку за `stream` завжди 127.0.0.1 і два способи це виправити?

## Відповіді

1. На рівні `main`, поруч з `http`.
2. З'єднання.
3. Читання імені сервера з ClientHello без розшифрування.
4. Передати справжню адресу клієнта там, де немає HTTP-заголовків.
5. Закриває сеанс UDP після однієї відповіді.
6. `upstream ro { zone ro 64k; server db1:5432; server db2:5432; } server { listen 5433; proxy_pass ro; }`
7. Пули тримають старі з'єднання; нові відкриваються рідко.
8. `proxy_timeout`, типово 10 хвилин.
9. Ні, nginx не знає меж запитів.
10. Файли `conf.d` підключено всередині `http`.
11. `map $ssl_preread_protocol $target { "" 127.0.0.1:22; default 127.0.0.1:8443; }`: для SSH протокол TLS порожній.
12. Проходження — коли ключ не можна дати проксі. Завершення — коли потрібні HTTP-можливості й один центр сертифікатів.
13. Nginx отримує рядок `PROXY …` замість запиту. Треба додати `proxy_protocol` до `listen`.
14. Клієнт відкриває одне з'єднання HTTP/2, і всі його запити йдуть на той самий сервер.
15. З'єднання відкриває nginx. PROXY protocol або `proxy_bind $remote_addr transparent` (потрібні права й маршрутизація).
