# WebSocket, SSE і gRPC через nginx

Звичайний запит живе мілісекунди. Чат, сповіщення, відповідь мовної моделі, що друкується по слову, живуть хвилини й години. Для них треба змінити три речі: передати перемикання протоколу, вимкнути буфер і подовжити паузи.

Пов'язані нотатки: [[09 Зворотний проксі в nginx]], [[14 HTTP — повідомлення]], [[10 Буфери, тайм-аути й великі запити]], [[19 HTTP2 і HTTP3 у nginx]], [[Nginx — зміст]].

---

## 1. Порівняння

| | WebSocket | SSE | gRPC |
|---|---|---|---|
| Напрямок | обидва | сервер → клієнт | обидва |
| Основа | HTTP/1.1 `Upgrade`, далі власні кадри | звичайна відповідь HTTP | HTTP/2 |
| Приклад | чат, гра, спільне редагування | сповіщення, поступ, відповідь LLM | між сервісами |
| Що потрібно в nginx | `Upgrade`, `Connection`, тайм-аут | вимкнути буфер, тайм-аут | `grpc_pass` |

## 2. WebSocket

Клієнт починає зі звичайного HTTP-запиту й просить змінити протокол:

```text
GET /ws HTTP/1.1
Connection: Upgrade            HTTP/1.1 101 Switching Protocols
Upgrade: websocket      ─►     Connection: Upgrade
Sec-WebSocket-Key: …           Upgrade: websocket
```

`Upgrade` і `Connection` — заголовки **одного з'єднання** (hop-by-hop). Проксі за правилами HTTP їх не передає. Тому їх треба додати явно.

`echo.py` (потрібен пакет `python3-websockets`):

```python
import asyncio
from websockets.asyncio.server import serve

async def echo(ws):
    async for message in ws:
        await ws.send(f"echo: {message}")

async def main():
    async with serve(echo, "127.0.0.1", 3002):
        await asyncio.Future()

asyncio.run(main())
```

`client.mjs`:

```js
const [url, pause = 0] = process.argv.slice(2);
const ws = new WebSocket(url);
const start = Date.now();
const seconds = () => ((Date.now() - start) / 1000).toFixed(1);

ws.onopen = () => setTimeout(() => ws.readyState === 1 && ws.send('hi'), Number(pause));
ws.onmessage = ({ data }) => { console.log(data); ws.close(); };
ws.onerror = () => console.log('handshake failed');
ws.onclose = ({ code }) => console.log(`closed ${code} after ${seconds()}s`);
```

### Ключовий приклад: без заголовків і з ними

`/etc/nginx/conf.d/ws.conf`:

```nginx
map $http_upgrade $connection_upgrade {
    default upgrade;
    ""      "";
}

server {
    listen 80;
    server_name shop.test;

    location /plain {
        proxy_pass http://127.0.0.1:3002;
    }

    location /ws {
        proxy_pass http://127.0.0.1:3002;
        proxy_set_header Host $host;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_read_timeout 1h;
    }

    location /short {
        proxy_pass http://127.0.0.1:3002;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_read_timeout 1s;
    }
}
```

```bash
python3 echo.py 2>/dev/null & sleep .7
nginx -t -q && nginx -s reload
echo "--- /plain"; node client.mjs ws://shop.test/plain
echo "--- /ws";    node client.mjs ws://shop.test/ws
echo "--- /short"; node client.mjs ws://shop.test/short 3000
```

```text
--- /plain
handshake failed
closed 1006 after 0.0s
--- /ws
echo: hi
closed 1005 after 0.0s
--- /short
handshake failed
closed 1006 after 1.0s
```

1. **За протоколом.** `/plain` дійшов до застосунку звичайним GET, без прохання змінити протокол. Рукостискання не відбулося.
2. **За ланцюгом.** `map` надсилає `Connection: upgrade` лише тоді, коли клієнт справді просив. Для звичайних запитів у тому ж блоці повторне використання з'єднань не ламається.
3. **За часом.** `/short` обірвався через секунду тиші. Код 1006 означає «з'єднання зникло без прощання».

**Урок:** два рядки перемикають протокол, третій (`proxy_read_timeout`) визначає, скільки тиші дозволено. Кожен проміжний вузол, включно з балансувальником хмари, має свій такий ліміт.

### Тиша й серцебиття

Чат може мовчати годину. Замість тайм-ауту на добу краще, щоб сервер надсилав **ping** кожні 20–30 с. Це водночас виявляє мертві з'єднання. Клієнт мусить уміти перепід'єднатися з паузою, що зростає: `reload` або збій усе одно колись обірвуть зв'язок.

### Кілька серверів

З'єднання прив'язане до одного сервера, поки живе. Повідомлення для користувача на сервері B, яке надійшло на сервер A, передають через спільну шину (Redis Pub/Sub, NATS). Липкі сесії ([[12 Балансування навантаження в nginx]]) потрібні лише бібліотекам, що починають зі звичайних запитів, як-от Socket.IO.

Нові з'єднання зручно ділити через `least_conn`: після перезапуску одного сервера всі клієнти опиняються на інших, і кругова черга цього не виправить.

## 3. Server-Sent Events

SSE — звичайна відповідь із типом `text/event-stream`, яка не закінчується. Заважає буфер, але не завжди, і через це поломка здається випадковою.

```nginx
proxy_cache_path /var/cache/nginx/pages keys_zone=pages:1m;

server {
    listen 81;

    location /default/ {
        proxy_pass http://127.0.0.1:3000/;
    }

    location /http10/ {
        proxy_http_version 1.0;
        proxy_pass http://127.0.0.1:3000/;
    }

    location /cached/ {
        proxy_cache pages;
        proxy_cache_valid 200 1m;
        proxy_pass http://127.0.0.1:3000/;
    }

    location /live/ {
        proxy_pass http://127.0.0.1:3000/;
        proxy_buffering off;
        proxy_read_timeout 1h;
    }
}
```

```bash
node app.mjs 3000 app >/dev/null & sleep .5
nginx -t -q && nginx -s reload
show() { curl -s -N "$1" | while read -r line; do echo "$(( ($(date +%s%N) - t0) / 100000000 ))00ms  $line"; done; }
for kind in default http10 cached live; do echo "--- $kind"; t0=$(date +%s%N); show http://127.0.0.1:81/$kind/stream; done
```

```text
--- default
000ms  part 1
300ms  part 2
600ms  part 3
--- http10
900ms  part 1
900ms  part 2
900ms  part 3
--- cached
900ms  part 1
900ms  part 2
900ms  part 3
--- live
000ms  part 1
300ms  part 2
600ms  part 3
```

| Випадок | Що сталося |
|---|---|
| типово, HTTP/1.1 (з версії 1.29.7) | застосунок шле дані частинами (`chunked`), nginx передає кожну одразу |
| HTTP/1.0 до застосунку (типово до 1.29.7) | меж частин немає, усе чекає кінця відповіді |
| увімкнено кеш | відповідь спершу збирається |
| `proxy_buffering off` | частини йдуть одразу за будь-яких умов |

Тому той самий SSE «працює локально» на новій версії й мовчить на сервері зі старою. Рядок `proxy_buffering off` прибирає залежність від версії. Для потоку від мовної моделі саме це відрізняє «друкує по слову» від «мовчить пів хвилини й вивалює все».

Застосунок може вимкнути буфер сам, надіславши `X-Accel-Buffering: no`. Це зручніше: налаштування живе поруч із кодом. Стиснення `gzip` теж накопичує дані, але `text/event-stream` не входить до типового списку `gzip_types`, тож його не чіпають.

**Ліміт браузера.** За HTTP/1.1 браузер відкриває не більше шести з'єднань до домену. Шість вкладок із SSE — і сайт завмирає. За HTTP/2 ліміт стосується потоків, їх близько сотні.

## 4. gRPC

gRPC працює поверх HTTP/2 і має власну директиву:

```nginx
upstream orders_grpc {
    server 127.0.0.1:50051;
    server 127.0.0.1:50052;
}

server {
    listen 8443;
    http2 on;

    location /shop.Orders/ {
        grpc_pass grpc://orders_grpc;
        grpc_read_timeout 1h;
        error_page 502 = @grpc_unavailable;
    }

    location @grpc_unavailable {
        internal;
        default_type application/grpc;
        add_header grpc-status 14;
        add_header grpc-message "unavailable";
        return 204;
    }
}
```

```bash
nginx -t -q && nginx -s reload
curl -s --http2-prior-knowledge -X POST -H 'content-type: application/grpc' -D - http://127.0.0.1:8443/shop.Orders/List | tr -d '\r' | grep -iE 'http|grpc'
```

```text
HTTP/2 204
grpc-status: 14
grpc-message: unavailable
```

- Адреса методу — `/пакет.Сервіс/Метод`, тому маршрут задають звичайним `location`.
- Помилки gRPC живуть у `grpc-status`, а не в коді HTTP. Без блоку `@grpc_unavailable` клієнт отримає незрозумілу HTML-сторінку 502.
- `grpcs://` — до застосунку через TLS.
- Nginx ділить **запити** gRPC між серверами, хоча клієнт тримає одне з'єднання. Балансувальник рівня TCP цього не вміє: усе піде на один сервер.
- Браузер не говорить справжнім gRPC. Для нього є gRPC-Web або Connect.

## 5. HTTP/2 до застосунку

З версії 1.29.4 звичайний `proxy_pass` уміє HTTP/2:

```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 2;
}
```

Користь невелика: всередині мережі з'єднання дешеві й тримаються відкритими. Потрібно, коли застосунок говорить лише HTTP/2.

## 6. Кілька способів думати

- **Телефонна розмова.** Звичайний запит — лист. WebSocket — дзвінок: оператор з'єднує й мовчки тримає лінію. Якщо обоє мовчать надто довго, оператор кладе слухавку. Ping — «ти ще тут?».
- **Труба.** Після відповіді 101 nginx перестає розуміти зміст і просто переливає байти. Тому `limit_req`, кеш і заголовки діють лише на перший запит.
- **Три запитання.** Чи дійшло прохання змінити протокол? Чи не тримає дані буфер? Чи не закоротка дозволена тиша?

## 7. Передбачте

1. WebSocket працює локально й рветься рівно через 60 с на сервері.

   *Міркування:* типовий `proxy_read_timeout 60s` або такий самий ліміт балансувальника.

2. `limit_req rate=10r/s` на `/ws`. Чи обмежить це 1000 повідомлень за секунду всередині одного з'єднання?

   *Міркування:* ні, для nginx це один запит. Обмежувати має застосунок.

3. Після `reload` старі процеси живуть годинами.

   *Міркування:* їх тримають відкриті WebSocket. Допоможе `worker_shutdown_timeout`.

## 8. Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Немає `Upgrade` і `Connection` | 400 або 426 замість 101 | два `proxy_set_header` і `map` |
| `Connection "upgrade"` для всього сайту | звичайні з'єднання не використовуються повторно | `map $http_upgrade` |
| Типовий тайм-аут 60 с | обрив щохвилини | ping і довший `proxy_read_timeout` |
| SSE з кешем або HTTP/1.0 до застосунку | усе приходить наприкінці | `proxy_buffering off` |
| Не перевіряти `Origin` | чужий сайт відкриває WebSocket від імені користувача | перевірка в застосунку або `map $http_origin` |

## 9. Шпаргалка

```text
WebSocket   Upgrade + Connection + proxy_read_timeout 1h + ping
SSE         proxy_buffering off  або  X-Accel-Buffering: no
gRPC        listen … http2, grpc_pass, помилки через grpc-status
101         успішне перемикання
1006        обрив без прощання: тайм-аут або збій
```

## 10. Задачі

**Рівень 1**

1. Який код означає успішне перемикання на WebSocket?
2. Чому nginx сам не передає `Upgrade`?
3. Що заважає SSE?
4. Якою директивою проксують gRPC?
5. Що таке ping і навіщо він?

**Рівень 2**

6. Навіщо `map` для `Connection`, якщо можна написати `"upgrade"`?
7. Чат рветься через 60 с тиші. Два рішення.
8. Де вимкнути буфер, якщо доступу до конфігурації nginx немає?
9. Чому сім вкладок із SSE зупиняють сайт на HTTP/1.1?
10. Чому `least_conn` кращий для WebSocket?

**Рівень 3**

11. Користувач A на сервері 1 пише користувачеві B на сервері 2. Як доставити?
12. Скільки з'єднань nginx витратить на 5000 клієнтів WebSocket і яке `worker_connections` потрібне при 4 процесах?
13. Чому балансування gRPC на рівні TCP дає перекіс?
14. Як розгортати нову версію чату без одночасного перепід'єднання 50 000 клієнтів?
15. Чому `Origin` перевіряють саме для WebSocket, хоча CORS існує?

## Відповіді

1. 101.
2. Це заголовок одного з'єднання; за правилами HTTP проксі його не пересилає.
3. Буфер відповіді: зі старим HTTP/1.0 до застосунку або з кешем він тримає дані до кінця.
4. `grpc_pass`.
5. Порожній кадр, що підтримує з'єднання живим і виявляє зниклих клієнтів.
6. Щоб звичайні запити не отримували `Connection: upgrade` і повторно використовували з'єднання.
7. Ping від сервера кожні 30 с; `proxy_read_timeout 1h`. Краще обидва.
8. У застосунку: заголовок `X-Accel-Buffering: no`.
9. Браузер тримає до шести з'єднань на домен, усі зайняті.
10. З'єднання довгі, тож важлива кількість поточних, а не черга нових.
11. Через спільну шину: сервер 1 публікує, сервер 2 підписаний і надсилає своєму клієнтові.
12. 10 000 (по два на клієнта), отже щонайменше 2500 на процес, із запасом 4096.
13. Клієнт відкриває одне з'єднання HTTP/2 і шле ним усі запити; балансувальник TCP прив'язує його до одного сервера.
14. Замінювати сервери по одному, закривати з'єднання поступово, а клієнти перепід'єднуються з випадковою паузою.
15. Браузер не застосовує CORS до WebSocket: чужа сторінка може відкрити з'єднання, і cookie надішлються.
