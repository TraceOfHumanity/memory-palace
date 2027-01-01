# curl — запити з термінала

`curl` — програма, яка бере адресу, з'єднується із сервером, надсилає рівно те, що ви сказали, і показує рівно те, що прийшло. Браузер робить для вас сотню речей мовчки: додає cookies, йде за перенаправленнями, малює сторінку, ховає помилки. curl не робить нічого зайвого, і саме тому ним перевіряють API, налагоджують сервери, завантажують файли й пишуть скрипти. Хто читає вивід `curl -v`, той бачить HTTP таким, яким він є.

Пов'язані нотатки: [[09 Мережа, SSH і віддалене керування]], [[06 Потоки, перенаправлення і конвеєри]], [[14 HTTP — повідомлення]], [[22 Пошук несправностей у мережі]], [[28 Налагодження nginx]], [[Bash — зміст]], [[Термінал — зміст]].

---

## 1. Що таке curl

Назва читається «кьорл» і означає client for URL. Під нею дві речі:

- **curl** — команда в терміналі;
- **libcurl** — бібліотека, на якій вона стоїть. Її вбудовано в PHP, Git, телефони, телевізори, автомобілі. Коли `git clone https://…` пише помилку `curl 56`, це говорить вона.

Програма вже є в macOS, у Windows 10 і новіших та майже в кожному Linux. У мінімальних образах Docker її часто немає: `apt install curl` або `apk add curl`.

```bash
curl --version
```

```text
curl 8.7.1 (x86_64-apple-darwin26.0) libcurl/8.7.1 (SecureTransport) LibreSSL/3.3.6 zlib/1.2.12 nghttp2/1.69.0
Release-Date: 2024-03-27
Protocols: dict file ftp ftps gopher gophers http https imap imaps ipfs ipns ldap ldaps mqtt pop3 pop3s rtsp smb smbs smtp smtps telnet tftp
Features: alt-svc AsynchDNS GSS-API HSTS HTTP2 HTTPS-proxy IPv6 Kerberos Largefile libz MultiSSL NTLM SPNEGO SSL threadsafe UnixSockets
```

У виводі важливі три рядки: версія, список протоколів і список можливостей. Немає `HTTP3` серед можливостей — опція `--http3` не працюватиме, хоч у довідці вона є.

Версія в macOS відстає від поточної: на кінець 2026 року остання — 8.24.0. Опції, яких у 8.7.1 ще немає, позначені номером версії, що їх принесла; їх зібрано в розділі 21.

Довідка всередині програми:

```bash
curl --help
curl --help http
curl --help all
man curl
```

## 2. Лабораторія

Усі приклади звертаються до маленького сервера на вашому комп'ютері: він відповідає однаково, його можна ламати, і нічого не йде в інтернет. Потрібен лише Node.

```bash
mkdir curl-lab && cd curl-lab
openssl req -x509 -newkey rsa:2048 -nodes -days 30 -keyout key.pem -out cert.pem -subj "/CN=shop.test" -addext "subjectAltName=DNS:shop.test,DNS:localhost"
```

`server.mjs`:

```js
import http from 'node:http'
import http2 from 'node:http2'
import zlib from 'node:zlib'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'

const users = [{ id: 1, name: 'Olena' }, { id: 2, name: 'Taras' }]
const file = Buffer.alloc(1_000_000, '0123456789')
const hits = {}

async function handler(req, res) {
  const url = new URL(req.url, 'http://localhost')
  const path = url.pathname
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const body = Buffer.concat(chunks).toString()
  const send = (status, data, headers = {}) => {
    const text = typeof data === 'string' ? data : JSON.stringify(data) + '\n'
    const type = typeof data === 'string' ? 'text/plain' : 'application/json'
    res.writeHead(status, { 'content-type': type, 'content-length': Buffer.byteLength(text), ...headers })
    res.end(req.method === 'HEAD' ? undefined : text)
  }

  if (path === '/') return send(200, 'hello\n')
  if (path === '/echo') return send(200, { method: req.method, url: req.url, headers: req.headers, body })
  if (path === '/old') return send(301, 'moved\n', { location: '/echo' })
  if (path === '/keep') return send(307, 'moved\n', { location: '/echo' })
  if (path === '/away') return send(302, 'moved\n', { location: 'http://127.0.0.1:8080/echo' })
  if (path === '/loop') return send(302, 'again\n', { location: '/loop' })
  if (path === '/slow') return sleep(Number(url.searchParams.get('ms') ?? 3000)).then(() => send(200, 'done\n'))
  if (path === '/busy') return send(429, 'slow down\n', { 'retry-after': '1' })
  if (path === '/flaky') {
    const key = url.search
    hits[key] = (hits[key] ?? 0) + 1
    return hits[key] % 3 ? send(503, 'not ready\n') : send(200, `ready after ${hits[key]} tries\n`)
  }
  if (path === '/basic') {
    const ok = req.headers.authorization === 'Basic ' + btoa('olena:s3cret')
    return ok ? send(200, 'welcome\n') : send(401, 'who are you?\n', { 'www-authenticate': 'Basic realm="lab"' })
  }
  if (path === '/login') return send(200, 'ok\n', { 'set-cookie': ['sid=abc123; Path=/; HttpOnly', 'theme=dark; Path=/; Max-Age=3600'] })
  if (path === '/me') return req.headers.cookie?.includes('sid=abc123') ? send(200, { name: 'Olena' }) : send(401, { error: 'no session' })
  if (path === '/gzip') {
    const packed = zlib.gzipSync('compressed text\n'.repeat(100))
    res.writeHead(200, { 'content-type': 'text/plain', 'content-encoding': 'gzip', 'content-length': packed.length })
    return res.end(packed)
  }
  if (path === '/events') {
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    for (let i = 1; i <= 3; i++) {
      res.write(`data: tick ${i}\n\n`)
      await sleep(300)
    }
    return res.end()
  }
  if (path === '/file.bin') {
    const headers = { 'content-type': 'application/octet-stream', 'accept-ranges': 'bytes', etag: '"v1"', 'content-disposition': 'attachment; filename="report.bin"' }
    if (req.headers['if-none-match'] === '"v1"') return res.writeHead(304, headers).end()
    const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '')
    if (!range) return res.writeHead(200, { ...headers, 'content-length': file.length }).end(req.method === 'HEAD' ? undefined : file)
    const from = Number(range[1])
    const to = range[2] ? Number(range[2]) : file.length - 1
    if (from >= file.length) return res.writeHead(416, { 'content-range': `bytes */${file.length}` }).end()
    return res.writeHead(206, { ...headers, 'content-range': `bytes ${from}-${to}/${file.length}`, 'content-length': to - from + 1 }).end(file.subarray(from, to + 1))
  }
  if (path === '/users' && req.method === 'POST') {
    if (!req.headers['content-type']?.startsWith('application/json')) return send(415, { error: 'send application/json' })
    try {
      const { name } = JSON.parse(body)
      return name ? send(201, { id: 3, name }, { location: '/users/3' }) : send(422, { error: 'name is required' })
    } catch {
      return send(400, { error: 'invalid JSON' })
    }
  }
  if (path === '/users') return send(200, users)
  const user = users.find((u) => path === `/users/${u.id}`)
  if (user && req.method === 'DELETE') return res.writeHead(204).end()
  if (user) return send(200, user)
  send(404, { error: 'not found' })
}

http.createServer(handler).listen(8080)
rmSync('api.sock', { force: true })
http.createServer(handler).listen('api.sock')
if (existsSync('cert.pem')) {
  const tls = { key: readFileSync('key.pem'), cert: readFileSync('cert.pem'), allowHTTP1: true }
  http2.createSecureServer(tls, handler).listen(8443)
}
```

```bash
node server.mjs
```

Сервер займає цей термінал, команди curl набирайте в другому, у тій самій теці. Найкорисніший шлях — `/echo`: він повертає запит таким, яким його побачив сервер.

## 3. Анатомія команди

```text
curl  -sS  -X PUT  -H 'Accept: application/json'  'https://api.example.com/users?page=2'
      │    │       │                              │
      │    │       │                              └ адреса, завжди в лапках
      │    │       └ опція зі значенням, можна повторювати
      │    └ метод
      └ дві короткі опції без значень, склеєні
```

- Коротка опція — одна риска й літера, довга — дві риски й слово. `-s` і `--silent` — те саме.
- Короткі склеюють: `-sSL` = `-s -S -L`. Опція зі значенням може бути лише останньою: `-sSo file`.
- Порядок опцій і адреси довільний.
- Будь-яку перемикальну довгу опцію вимикає префікс `no-`: `--no-progress-meter`.
- У скриптах пишіть довгі імена: через рік `--fail-with-body` зрозуміліше за набір літер.

**Лапки навколо адреси обов'язкові.** `&` для оболонки означає «запустити у фоні», `?` і `*` — шаблони імен файлів. Без лапок запит обріжеться на першому `&`:

```bash
curl -s http://localhost:8080/echo?page=2&sort=name
wait
```

```text
{"method":"GET","url":"/echo?page=2","headers":{"host":"localhost:8080","user-agent":"curl/8.7.1","accept":"*/*"},"body":""}
```

У полі `url` немає `sort`. Оболонка запустила curl у фоні, а `sort=name` вважала присвоєнням змінної. У zsh, типовій оболонці macOS, буде інакше: `no matches found`, бо `?` там — шаблон.

```bash
curl -s 'http://localhost:8080/echo?page=2&sort=name'
```

```text
{"method":"GET","url":"/echo?page=2&sort=name","headers":{"host":"localhost:8080","user-agent":"curl/8.7.1","accept":"*/*"},"body":""}
```

Одинарні лапки не чіпають нічого, подвійні підставляють змінні: `"$HOST/users"`. Докладно — [[02 Лапки й екранування]].

## 4. Що насправді відбувається: -v

`-v` — перша опція, до якої тягнеться рука, коли щось не так. `-s` поруч лише прибирає лічильник завантаження.

```bash
curl -sv http://localhost:8080/
```

```text
* Host localhost:8080 was resolved.
* IPv6: ::1
* IPv4: 127.0.0.1
*   Trying [::1]:8080...
* Connected to localhost (::1) port 8080
> GET / HTTP/1.1
> Host: localhost:8080
> User-Agent: curl/8.7.1
> Accept: */*
>
* Request completely sent off
< HTTP/1.1 200 OK
< content-type: text/plain
< content-length: 6
< Date: Wed, 30 Dec 2026 13:58:46 GMT
< Connection: keep-alive
< Keep-Alive: timeout=5
<
{ [6 bytes data]
* Connection #0 to host localhost left intact
hello
```

Перший символ рядка каже, хто говорить:

| Знак | Значення |
|---|---|
| `*` | коментар curl: DNS, з'єднання, TLS |
| `>` | те, що надіслано |
| `<` | те, що прийшло |
| `{` `}` | шматки даних |

Читайте згори вниз, і побачите всі етапи: ім'я → адреса → з'єднання → запит → порожній рядок → відповідь → заголовки → порожній рядок → тіло. Помилка завжди на якомусь одному з них.

curl сам додав три заголовки: `Host`, `User-Agent` і `Accept: */*`. Більше нічого він за вас не каже.

**Тіло йде в stdout, а все інше — в stderr.** Тому `curl -v url | jq .` працює: службові рядки не потрапляють у конвеєр. Щоб шукати в них, об'єднайте потоки:

```bash
curl -sv http://localhost:8080/ 2>&1 | grep '^[<>]'
```

```text
> GET / HTTP/1.1
> Host: localhost:8080
> User-Agent: curl/8.7.1
> Accept: */*
>
< HTTP/1.1 200 OK
< content-type: text/plain
< content-length: 6
< Date: Wed, 30 Dec 2026 13:58:46 GMT
< Connection: keep-alive
< Keep-Alive: timeout=5
<
```

Коли `-v` мало, є два глибші рівні. Їх вмикають замість `-v`, а не разом:

```bash
curl --trace-ascii trace.txt --trace-time http://localhost:8080/
curl --trace-config all http://localhost:8080/
```

Перший записує кожен байт, другий — ще й рішення внутрішніх частин curl.

> У виводі `-v` є `Authorization` і cookies. Перш ніж надсилати його комусь, замініть їх.

## 5. Куди подіти відповідь

| Опція | Дія |
|---|---|
| (нічого) | тіло на екран |
| `-o name` | тіло у файл `name` |
| `-O` | у файл з іменем з адреси |
| `-OJ` | з іменем, яке радить сервер у `Content-Disposition` |
| `--output-dir dir --create-dirs` | в теку, створивши її |
| `-o /dev/null` | викинути |
| `-i` | заголовки й тіло разом |
| `-I` | лише заголовки, запитом `HEAD` |
| `-D file` | заголовки окремо у файл, `-D -` — на екран |
| `-s` | без лічильника і **без повідомлень про помилки** |
| `-sS` | без лічильника, але з помилками |

```bash
curl -sSi http://localhost:8080/users/1
```

```text
HTTP/1.1 200 OK
content-type: application/json
content-length: 24
Date: Wed, 30 Dec 2026 13:58:46 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"id":1,"name":"Olena"}
```

```bash
curl -sI http://localhost:8080/file.bin
```

```text
HTTP/1.1 200 OK
content-type: application/octet-stream
accept-ranges: bytes
etag: "v1"
content-disposition: attachment; filename="report.bin"
content-length: 1000000
Date: Wed, 30 Dec 2026 13:58:46 GMT
Connection: keep-alive
Keep-Alive: timeout=5
```

**`-I` надсилає інший запит.** Це `HEAD`, а не `GET`, і деякі сервери відповідають на нього інакше або кодом 405. Щоб побачити заголовки справжнього `GET`, викиньте тіло:

```bash
curl -s -o /dev/null -D - http://localhost:8080/users/1
```

```text
HTTP/1.1 200 OK
content-type: application/json
content-length: 24
Date: Wed, 30 Dec 2026 13:58:47 GMT
Connection: keep-alive
Keep-Alive: timeout=5
```

**`-s` без `-S` — пастка скриптів.** Сервера немає, а на екрані тиша:

```bash
curl -s http://localhost:9999/ ; echo "exit $?"
curl -sS http://localhost:9999/ ; echo "exit $?"
```

```text
exit 7
curl: (7) Failed to connect to localhost port 9999 after 0 ms: Couldn't connect to server
exit 7
```

Візьміть за правило: завжди `-sS`, ніколи саме `-s`.

`-O` бере ім'я з адреси разом із тим, що там є, тож адреса без імені файла дає помилку. `-J` довіряє імені від сервера: у чужій теці так можна отримати файл із несподіваною назвою.

```bash
curl -sSOJ --output-dir downloads --create-dirs http://localhost:8080/file.bin
ls downloads
```

```text
report.bin
```

JSON зручно читати через `jq`:

```bash
curl -sS http://localhost:8080/users | jq -r '.[] | "\(.id) \(.name)"'
```

```text
1 Olena
2 Taras
```

## 6. Адреса: параметри, кодування, шаблони

Пробіли, кирилиця, `&` у значенні мають бути закодовані. Руками цього не роблять: `-G` переносить дані з `--data-urlencode` в адресу.

```bash
curl -sS -G http://localhost:8080/echo --data-urlencode 'q=кава & чай' -d page=2 | jq -r .url
```

```text
/echo?q=%d0%ba%d0%b0%d0%b2%d0%b0+%26+%d1%87%d0%b0%d0%b9&page=2
```

Новіший спосіб робить те саме й не плутається з тілом запиту, тож підходить і для `POST`:

```bash
curl -sS 'http://localhost:8080/echo?page=2' --url-query 'q=a&b' --json '{}' | jq -r '.method, .url'
```

```text
POST
/echo?page=2&q=a%26b
```

Форми `--data-urlencode`:

| Запис | Що вийде |
|---|---|
| `name=значення` | `name=` і закодоване значення |
| `=значення` | лише закодоване значення |
| `name@file` | `name=` і закодований вміст файла |

**Шаблони curl.** Дужки в адресі curl розкриває сам, без оболонки:

```bash
curl -sS 'http://localhost:8080/users/[1-3]'
```

```text
{"id":1,"name":"Olena"}
{"id":2,"name":"Taras"}
{"error":"not found"}
```

```bash
curl -sS 'http://localhost:8080/{users,echo}' -o 'out-#1.json'
ls out-*
```

```text
out-echo.json
out-users.json
```

`[1-100]`, `[001-100]` з нулями, `[a-z]`, `[0-100:10]` з кроком; `#1` у назві файла — значення першого шаблона. Зворотний бік: справжні дужки в адресі ламають запит. Тоді потрібна `-g`:

```bash
curl -sS 'http://localhost:8080/echo?filter[name]=a' ; echo "exit $?"
curl -sSg 'http://localhost:8080/echo?filter[name]=a' | jq -r .url
```

```text
curl: (3) bad range in URL position 35:
http://localhost:8080/echo?filter[name]=a
                                  ^
exit 3
/echo?filter[name]=a
```

Ще дві дрібниці. Частину після `#` curl на сервер не надсилає, як і браузер. Послідовність `/../` в адресі curl згортає до запиту; `--path-as-is` лишає її, і так перевіряють, чи сервер захищений від виходу за теку.

```bash
curl -sS 'http://localhost:8080/a/../echo#part' | jq -r .url
curl -sS --path-as-is 'http://localhost:8080/a/../echo' -v 2>&1 | grep '^> GET'
```

```text
/echo
> GET /a/../echo HTTP/1.1
```

## 7. Метод і тіло запиту

Метод зазвичай не вказують: curl виводить його з інших опцій.

| Опція | Метод | `Content-Type` |
|---|---|---|
| (нічого) | `GET` | — |
| `-I` | `HEAD` | — |
| `-d`, `--data-*` | `POST` | `application/x-www-form-urlencoded` |
| `--json` | `POST` | `application/json` |
| `-F` | `POST` | `multipart/form-data` |
| `-T file` | `PUT` | — |

`-X` лише **замінює слово** в першому рядку запиту, нічого більше. Він потрібен для `PUT`, `PATCH`, `DELETE`:

```bash
curl -sS -X DELETE -i http://localhost:8080/users/1
curl -sS -X PATCH --json '{"name":"Oksana"}' http://localhost:8080/echo | jq -c '[.method, .body]'
```

```text
HTTP/1.1 204 No Content
Date: Wed, 30 Dec 2026 13:58:47 GMT
Connection: keep-alive
Keep-Alive: timeout=5

["PATCH","{\"name\":\"Oksana\"}"]
```

`-X POST` поруч із `-d` зайвий, а з перенаправленнями ще й шкідливий (розділ 9). `-X HEAD` змушує curl чекати тіло, якого не буде, аж до тайм-ауту: для цього є `-I`.

### JSON

```bash
curl -sS --json '{"name":"Marko"}' http://localhost:8080/users
```

```text
{"id":3,"name":"Marko"}
```

`--json` — це скорочення трьох опцій: `--data-binary`, `Content-Type: application/json` і `Accept: application/json`. До версії 7.82 їх писали окремо, і ви ще побачите це в документації багатьох API. Найчастіша помилка новачка — забути заголовок:

```bash
curl -sS -d '{"name":"Marko"}' http://localhost:8080/users
curl -sS -d '{"name":"Marko"}' -H 'Content-Type: application/json' http://localhost:8080/users
```

```text
{"error":"send application/json"}
{"id":3,"name":"Marko"}
```

Тіло з файла чи зі stdin:

```bash
echo '{"name":"Iryna"}' > user.json
curl -sS --json @user.json http://localhost:8080/users
jq -n --arg name "Д'Артаньян \"М\"" '{name: $name}' | curl -sS --json @- http://localhost:8080/users
```

```text
{"id":3,"name":"Iryna"}
{"id":3,"name":"Д'Артаньян \"М\""}
```

Останній рядок — правильний спосіб підставити змінну в JSON. Склеювання `"{\"name\":\"$NAME\"}"` ламається на першій же лапці в імені.

### Чотири варіанти --data

| Опція | `@file` | Нові рядки у файлі | Кодування |
|---|---|---|---|
| `-d` | читає файл | **видаляє** | ні |
| `--data-binary` | читає файл | зберігає | ні |
| `--data-raw` | `@` — звичайний символ | — | ні |
| `--data-urlencode` | читає файл | зберігає | так |

```bash
printf 'id,name\n1,Olena\n2,Taras\n' > users.csv
curl -sS -d @users.csv http://localhost:8080/echo | jq .body
curl -sS --data-binary @users.csv http://localhost:8080/echo | jq .body
```

```text
"id,name1,Olena2,Taras"
"id,name\n1,Olena\n2,Taras\n"
```

Перший запит склеїв усю таблицю в один рядок. Файли надсилайте через `--data-binary` або `-T`.

Кілька `-d` з'єднуються через `&`, як у HTML-формі:

```bash
curl -sS -d name=Olena -d 'city=Kyiv' http://localhost:8080/echo | jq -r '.headers["content-type"], .body'
```

```text
application/x-www-form-urlencoded
name=Olena&city=Kyiv
```

### Форми з файлами

```bash
curl -sS -F title=Report -F 'doc=@users.csv;type=text/csv;filename=people.csv' http://localhost:8080/echo | jq -r .body
```

```text
--------------------------QEgrWddxYDPaYRL16UD2Xq
Content-Disposition: form-data; name="title"

Report
--------------------------QEgrWddxYDPaYRL16UD2Xq
Content-Disposition: form-data; name="doc"; filename="people.csv"
Content-Type: text/csv

id,name
1,Olena
2,Taras

--------------------------QEgrWddxYDPaYRL16UD2Xq--
```

`@` прикріплює файл, `<` вставляє його вміст як звичайне поле. Не пишіть `Content-Type: multipart/form-data` власноруч: curl додає туди `boundary`, межу між частинами, а ваш заголовок його витре, і сервер не розбере тіло. Чужий текст, який може починатися з `@` або `<`, передавайте через `--form-string`.

### Завантажити файл на сервер

```bash
curl -sS -T users.csv http://localhost:8080/uploads/ | jq -c .
curl -sS -T users.csv http://localhost:8080/echo | jq -r '.method, .headers["content-length"]'
```

```text
{"error":"not found"}
PUT
24
```

Риска в кінці адреси означає «додай ім'я файла»: перший запит пішов на `/uploads/users.csv`, якого тут немає.

## 8. Заголовки

```bash
curl -sS -H 'Accept-Language: uk' -H 'X-Request-Id: 42' -A 'shop-bot/1.0' -e 'https://example.com/' http://localhost:8080/echo | jq .headers
```

```text
{
  "host": "localhost:8080",
  "user-agent": "shop-bot/1.0",
  "accept": "*/*",
  "referer": "https://example.com/",
  "accept-language": "uk",
  "x-request-id": "42"
}
```

`-A` — скорочення для `User-Agent`, `-e` — для `Referer`. Три форми `-H`:

| Запис | Результат |
|---|---|
| `-H 'X-Name: value'` | додати або замінити |
| `-H 'Accept:'` | прибрати заголовок, який curl додає сам |
| `-H 'X-Empty;'` | надіслати порожній |

```bash
curl -sS -H 'User-Agent:' -H 'Accept:' -H 'X-Empty;' http://localhost:8080/echo | jq -c .headers
```

```text
{"host":"localhost:8080","x-empty":""}
```

`-H @headers.txt` читає заголовки з файла, по одному на рядок. Так секрети не потрапляють у командний рядок.

## 9. Перенаправлення

curl показує відповідь 301 чи 302 і зупиняється. Іти далі велить `-L`:

```bash
curl -sS -i http://localhost:8080/old
curl -sSL http://localhost:8080/old | jq -r .url
```

```text
HTTP/1.1 301 Moved Permanently
content-type: text/plain
content-length: 6
location: /echo
Date: Wed, 30 Dec 2026 13:58:47 GMT
Connection: keep-alive
Keep-Alive: timeout=5

moved
/echo
```

**Що стається з методом.** Після 301, 302 і 303 `POST` перетворюється на `GET` без тіла: так історично роблять браузери. 307 і 308 вимагають зберегти метод і тіло.

```bash
curl -sSL -d a=1 http://localhost:8080/old | jq -c '[.method, .body]'
curl -sSL -d a=1 http://localhost:8080/keep | jq -c '[.method, .body]'
curl -sSL -X POST -d a=1 http://localhost:8080/old | jq -c '[.method, .body]'
```

```text
["GET",""]
["POST","a=1"]
["POST",""]
```

Третій рядок — та сама пастка `-X`: слово `POST` примусово стоїть у кожному запиті ланцюга, а тіла вже немає. Без `-X` усе було правильно. Для справді потрібного власного методу версія 8.16 дала `--follow`: він поводиться так, як велить код відповіді.

**Що стається із секретами.** Логін із `-u` та заголовки `Authorization` і `Cookie` не йдуть на інший хост. Інший порт чи схема теж рахуються іншим місцем:

```bash
curl -sSL -H 'Authorization: Bearer token' -H 'X-Api-Key: key' http://localhost:8080/away | jq -c .headers
curl -sSL -b 'sid=abc123' http://localhost:8080/away | jq -c .headers
```

```text
{"host":"127.0.0.1:8080","user-agent":"curl/8.7.1","accept":"*/*","x-api-key":"key"}
{"host":"127.0.0.1:8080","user-agent":"curl/8.7.1","accept":"*/*","cookie":"sid=abc123"}
```

`Authorization` зник, а власний `X-Api-Key` пішов на чужий хост: curl не знає, що це секрет. Так само пішла cookie, задана рядком у `-b`: її curl додає до кожного запиту. Cookies з файла прив'язані до домену, тому безпечні. `--location-trusted` вимикає захист зовсім, і потрібен він украй рідко.

```bash
curl -sSL --max-redirs 3 http://localhost:8080/loop ; echo "exit $?"
```

```text
curl: (47) Maximum (3) redirects followed
exit 47
```

Типова межа — 50 переходів.

## 10. Вхід: паролі й токени

```bash
curl -sS -w '%{http_code}\n' http://localhost:8080/basic
curl -sS -w '%{http_code}\n' -u olena:s3cret http://localhost:8080/basic
```

```text
who are you?
401
welcome
200
```

| Схема | Команда |
|---|---|
| Basic | `-u user:password` |
| Bearer-токен | `-H "Authorization: Bearer $TOKEN"` або `--oauth2-bearer "$TOKEN"` |
| Ключ API | `-H "X-Api-Key: $KEY"` |
| Digest | `--digest -u user:password` |
| Підпис AWS | `--aws-sigv4 'aws:amz:eu-central-1:s3' -u "$KEY_ID:$SECRET"` |
| Клієнтський сертифікат | `--cert client.pem --key client.key` |

Basic — це не шифрування: `user:password` лише перекодовано в base64. Без HTTPS його читає кожен на шляху.

**Де ховати секрет.** Пароль у командному рядку лишається в історії оболонки, а ще його на мить видно в списку процесів. Від кращого до гіршого:

1. Файл `~/.netrc` з правами `600` й опція `-n`.
2. Файл опцій `-K secret.conf` або заголовок `-H @file`.
3. `-u olena` без пароля: curl спитає його сам.
4. Змінна середовища: в історії її немає, у списку процесів — є.
5. Пароль прямо в команді.

```bash
printf 'machine localhost\nlogin olena\npassword s3cret\n' > ~/.netrc
chmod 600 ~/.netrc
curl -sS -n http://localhost:8080/basic
rm ~/.netrc
```

```text
welcome
```

```bash
export TOKEN=abc
curl -sS -H @<(printf 'Authorization: Bearer %s\n' "$TOKEN") http://localhost:8080/echo | jq -r .headers.authorization
```

```text
Bearer abc
```

Другий приклад тримає токен поза аргументами: `printf` — вбудована команда Bash, окремого процесу з токеном у списку не буде.

## 11. Cookies

curl не пам'ятає cookies, поки не попросити. `-c` записує їх у файл наприкінці, `-b` читає на початку. Сесії потрібні обидві:

```bash
curl -sS -c jar.txt http://localhost:8080/login
curl -sS -b jar.txt http://localhost:8080/me
curl -sS http://localhost:8080/me
```

```text
ok
{"name":"Olena"}
{"error":"no session"}
```

```bash
grep -v '^# ' jar.txt | cut -f1-4,6-
```

```text

localhost	FALSE	/	FALSE	theme	dark
#HttpOnly_localhost	FALSE	/	FALSE	sid	abc123
```

Колонки: домен, чи для піддоменів, шлях, чи лише HTTPS, строк (тут вирізано), ім'я, значення. Ставитися до нього треба як до пароля: у ньому жива сесія.

Нюанси:

- `-b 'sid=abc123'` зі знаком `=` надсилає рядок як є, `-b jar.txt` без нього — читає файл.
- `-b ''` вмикає пам'ять лише на час однієї команди; досить, коли `-L` веде через вхід.
- `-j` відкидає сесійні cookies із файла, ніби браузер перезапустили.

```bash
curl -sS -b '' http://localhost:8080/login http://localhost:8080/me
```

```text
ok
{"name":"Olena"}
```

## 12. HTTPS і сертифікати

Як влаштовано ланцюжок довіри — у [[13 TLS і сертифікати]].

curl перевіряє дві речі: чи підписав сертифікат той, кому довіряє система, і чи є в ньому ім'я з адреси. Сертифікат лабораторії підписав сам себе, тож:

```bash
curl -sS https://localhost:8443/ 2>&1 | head -1
curl -sS --cacert cert.pem https://localhost:8443/
curl -sS --cacert cert.pem https://127.0.0.1:8443/ 2>&1 | head -1
```

```text
curl: (60) SSL certificate problem: self signed certificate
hello
curl: (60) SSL: no alternative certificate subject name matches target ipv4 address '127.0.0.1'
```

Перша помилка — невідомий підписувач, третя — сертифікат є, але в ньому немає `127.0.0.1`. Це різні хвороби з різним лікуванням.

| Симптом | Причина | Що робити |
|---|---|---|
| `self signed certificate` | сервер підписав себе сам | `--cacert` з його сертифікатом |
| `unable to get local issuer certificate` | сервер не надсилає проміжний сертифікат або бракує кореневого | виправити ланцюг на сервері; у контейнері поставити `ca-certificates` |
| `no alternative certificate subject name matches` | сертифікат на інше ім'я | звернутися за правильним ім'ям, `--resolve` |
| `certificate has expired` | строк минув | поновити; перевірити годинник машини |

**`-k` вимикає перевірку зовсім.** З'єднання шифроване, але невідомо з ким: той, хто став посередині, підсуне свій сертифікат, і curl віддасть йому пароль. Допустимо на хвилину, щоб відділити проблему сертифіката від решти. У скрипті `-k` — дірка.

Побачити сертифікат і версії:

```bash
curl -svo /dev/null --cacert cert.pem https://localhost:8443/ 2>&1 | grep -E 'SSL connection|ALPN: server|subject:|expire|issuer|verify'
```

```text
* (304) (IN), TLS handshake, CERT verify (15):
* SSL connection using TLSv1.3 / AEAD-AES256-GCM-SHA384 / [blank] / UNDEF
* ALPN: server accepted h2
*  subject: CN=shop.test
*  expire date: Jan 29 13:54:07 2027 GMT
*  issuer: CN=shop.test
*  SSL certificate verify ok.
```

Обмежити версії TLS: `--tlsv1.2` — не нижче 1.2, `--tls-max 1.2` — не вище. `--tlsv1.3` системний curl у macOS не підтримує й повертає код 4, хоча сам домовляється про 1.3. Перші дві опції разом вони перевіряють, чи приймає сервер саме одну версію:

```bash
curl -sS -o /dev/null -w '%{http_code}\n' --cacert cert.pem --tlsv1.2 --tls-max 1.2 https://localhost:8443/
```

```text
200
```

## 13. Помилки: коди виходу, -f, тайм-аути, повтори

**curl вважає успіхом будь-яку отриману відповідь.** Сервер сказав 404 чи 500 — розмова відбулася, код виходу 0. Це найважливіше речення нотатки для тих, хто пише скрипти.

```bash
curl -sS http://localhost:8080/none ; echo "exit $?"
curl -sS -f http://localhost:8080/none ; echo "exit $?"
curl -sS --fail-with-body http://localhost:8080/none ; echo "exit $?"
```

```text
{"error":"not found"}
exit 0
curl: (22) The requested URL returned error: 404
exit 22
curl: (22) The requested URL returned error: 404
{"error":"not found"}
exit 22
```

`-f` ховає тіло, `--fail-with-body` (з 7.76) показує його й теж повертає 22. Для API потрібен другий: пояснення помилки саме в тілі.

| Код | Значення | Де шукати |
|---|---|---|
| 0 | відповідь отримано | — |
| 3 | адреса написана неправильно | дужки, пробіли |
| 6 | ім'я не знайдено | DNS, друкарська помилка |
| 7 | не вдалося з'єднатися | сервер не запущено, порт, брандмауер |
| 18 | прийшло менше, ніж обіцяно | обрив |
| 22 | код 400+ разом із `-f` | відповідь сервера |
| 23 | не вдалося записати | диск, права, закритий конвеєр |
| 28 | вийшов час | мережа, повільний сервер |
| 35 | TLS не домовився | версії, порт без TLS |
| 47 | забагато перенаправлень | цикл |
| 52 | порожня відповідь | сервер упав або порт не HTTP |
| 56 | обрив під час читання | мережа, проксі |
| 60 | сертифікат не пройшов перевірку | розділ 12 |

```bash
curl -sS http://no-such-host.invalid/ ; echo "exit $?"
curl -sS https://localhost:8080/ ; echo "exit $?"
curl -sS http://localhost:8443/ ; echo "exit $?"
```

```text
curl: (6) Could not resolve host: no-such-host.invalid
exit 6
curl: (35) LibreSSL/3.3.6: error:1404B42E:SSL routines:ST_CONNECT:tlsv1 alert protocol version
exit 35
curl: (52) Empty reply from server
exit 52
```

**Тайм-аути.** Типово curl може чекати відповіді без кінця. У скрипті завжди ставте обидва:

```bash
curl -sS --connect-timeout 3 --max-time 1 http://localhost:8080/slow ; echo "exit $?"
```

```text
curl: (28) Operation timed out after 1002 milliseconds with 0 bytes received
exit 28
```

`--connect-timeout` — на з'єднання, `--max-time` — на все разом. Для великих файлів загальний час незручний; краще «обірвати, якщо 30 секунд повільніше за 1000 байтів на секунду»: `--speed-limit 1000 --speed-time 30`.

**Повтори.**

```bash
curl -sS --retry 4 --retry-delay 1 'http://localhost:8080/flaky?demo'
```

```text
not ready
not ready
ready after 3 tries
```

`--retry` спрацьовує лише на те, що може минути саме: тайм-аут і коди 408, 429, 500, 502, 503, 504, 522, 524. Пауза — 1 секунда, далі подвоюється, а заголовок `Retry-After` має перевагу. Без `-f` чи `-o` на екран потрапляють і тіла невдалих спроб, як тут. Відмова у з'єднанні сюди не входить, їй потрібен `--retry-connrefused`: ним чекають, поки підніметься сервер.

```bash
curl -sS --retry 30 --retry-delay 1 --retry-connrefused -o /dev/null http://localhost:8080/
```

`--retry-all-errors` повторює все підряд. З `POST` це може створити два замовлення: сервер виконав перший запит, а відповідь загубилася. Повторюйте лише те, що безпечно повторити, або надсилайте ключ ідемпотентності.

`--max-time` стосується кожної спроби, `--retry-max-time` — усіх разом.

## 14. -w: виміряти й розібрати відповідь

`-w` друкує дані про запит після його завершення.

```bash
curl -sS -o /dev/null -w 'code=%{http_code} type=%{content_type} size=%{size_download} ip=%{remote_ip} v=%{http_version}\n' http://localhost:8080/users
```

```text
code=200 type=application/json size=50 ip=::1 v=1.1
```

Час — головне застосування. Збережіть шаблон у файл:

```bash
cat > time.txt <<'END'
dns      %{time_namelookup}\n
connect  %{time_connect}\n
tls      %{time_appconnect}\n
wait     %{time_starttransfer}\n
total    %{time_total}\n
END
curl -sS -o /dev/null -w @time.txt --cacert cert.pem 'https://localhost:8443/slow?ms=400'
```

```text
dns      0.000015
connect  0.000285
tls      0.002008
wait     0.406090
total    0.406903
```

Кінець рядка позначають `\n`: справжні нові рядки з файла curl викидає. Усі числа — секунди **від початку**, а не тривалість етапу. Тривалість — різниця сусідніх:

```text
0        dns        connect        tls         wait               total
├─ DNS ──┼─── TCP ───┼───── TLS ────┼─ сервер думає ─┼─ передавання ─┤
```

Тут від `tls` до `wait` минуло близько 0,4 секунди: сервер думав. Велике `dns` — проблема з іменами, велике `connect − dns` — відстань до сервера, велике `total − wait` — розмір відповіді або канал.

Корисні змінні: `url_effective` (де опинилися після `-L`), `num_redirects`, `redirect_url`, `ssl_verify_result`, `num_connects`, `exitcode`, `errormsg`, `%header{name}` з 7.84, а `%{json}` віддає все разом:

```bash
curl -sS -o /dev/null -w '%{json}' http://localhost:8080/users | jq '{http_code, time_total, num_connects}'
curl -sS -o /dev/null -w '%header{etag}\n' http://localhost:8080/file.bin
curl -sSL -o /dev/null -w '%{num_redirects} %{url_effective}\n' http://localhost:8080/old
```

```text
{
  "http_code": 200,
  "time_total": 0.001470,
  "num_connects": 1
}
"v1"
1 http://localhost:8080/echo
```

## 15. Завантаження файлів

```bash
curl -fL -O https://example.com/tool.tar.gz
```

Три літери тут мають значення. Без `-L` ви збережете сторінку перенаправлення, без `-f` — сторінку помилки під назвою `tool.tar.gz`. Розпакування потім скаже `not in gzip format`, і шукатимуть не там.

**Докачати після обриву:**

```bash
curl -sS -r 0-399999 -o big.bin http://localhost:8080/file.bin ; wc -c < big.bin
curl -sS -C - -o big.bin -w '%{http_code} %{size_download}\n' http://localhost:8080/file.bin ; wc -c < big.bin
```

```text
  400000
206 600000
 1000000
```

`-C -` сам дивиться на розмір файла і просить решту. Код 206 означає, що сервер погодився. Файл уже повний — сервер відповість 416, а curl завершиться успішно. Якщо файл на сервері за цей час змінився, вийде суміш двох версій, тож перевіряйте контрольну суму.

**Не качати незмінене:**

```bash
curl -sS --etag-save tag.txt -o fresh.bin -w '%{http_code} %{size_download}\n' http://localhost:8080/file.bin
curl -sS --etag-compare tag.txt --etag-save tag.txt -o fresh.bin -w '%{http_code} %{size_download}\n' http://localhost:8080/file.bin
```

```text
200 1000000
304 0
```

304 — «у вас уже є останнє». Старий спосіб за датою — `-z file -o file`.

**Не лишати уламків:** `--remove-on-error` видаляє недокачаний файл, `--no-clobber` не перезаписує наявний, а додає `.1`.

**Обмежити швидкість і частоту:**

```bash
curl -sS --limit-rate 1M -o /dev/null -w '%{time_total}\n' http://localhost:8080/file.bin
```

```text
0.908433
```

`--limit-rate` стримує байти, `--rate 10/m` — кількість запитів за хвилину.

**Багато файлів одразу.** Звичайно адреси йдуть одна за одною через те саме з'єднання. `-Z` пускає їх паралельно:

```bash
curl -sS -w '%{num_connects} ' -o /dev/null -o /dev/null -o /dev/null 'http://localhost:8080/users/[1-3]' ; echo
time curl -sS 'http://localhost:8080/slow?ms=500&n=[1-4]'
time curl -sS -Z 'http://localhost:8080/slow?ms=500&n=[1-4]'
time curl -sS -Z --parallel-immediate 'http://localhost:8080/slow?ms=500&n=[1-4]'
```

```text
1 0 0
done
done
done
done

real	0m2.029s
user	0m0.006s
sys	0m0.006s
done
done
done
done

real	0m1.031s
user	0m0.009s
sys	0m0.010s
done
done
done
done

real	0m0.514s
user	0m0.004s
sys	0m0.006s
```

`1 0 0` — нове з'єднання знадобилося лише раз. Далі — дві секунди, одна й пів. `-Z` спершу чекає перше з'єднання: раптом це HTTP/2 і всі запити вмістяться в нього. Тут HTTP/1.1, тож чекання марне, і його прибирає `--parallel-immediate`. Одночасних передавань типово до 50, межу ставить `--parallel-max`.

Повторне використання з'єднань економить DNS, TCP і TLS, тому один curl з десятьма адресами швидший за цикл із десяти curl.

**Кожній адресі — свій `-o`.** Коли адрес більше, ніж `-o`, решта йде на екран.

**Контрольна сума** — обов'язковий крок для програм:

```bash
curl -fsSLO https://example.com/tool.tar.gz
curl -fsSLO https://example.com/tool.tar.gz.sha256
shasum -a 256 -c tool.tar.gz.sha256
```

У Linux — `sha256sum -c`. Сума з того самого сайту захищає від пошкодження, а не від зламу сайту; від нього захищає підпис.

## 16. Куди з'єднуватися: DNS, Host, сокети, проксі

Ім'я в запиті та адреса, до якої йдуть пакети, — різні речі, і curl дозволяє їх розділити.

**`--resolve` — «вважай, що це ім'я має таку адресу».** Нею перевіряють новий сервер до зміни DNS:

```bash
curl -sS --cacert cert.pem --resolve shop.test:8443:127.0.0.1 https://shop.test:8443/echo | jq -r '.headers[":authority"]'
```

```text
shop.test:8443
```

Ім'я лишилося справжнім для всього: TLS, сертифіката, заголовка. Порівняйте з підміною лише заголовка:

```bash
curl -sS -H 'Host: shop.test' http://localhost:8080/echo | jq -r .headers.host
```

```text
shop.test
```

Для HTTP цього досить. Для HTTPS — ні: під час TLS сервер бачить ім'я з адреси і може віддати не той сертифікат.

`--connect-to shop.test:443:localhost:8443` робить те саме, але змінює і порт.

**Сокет Unix.** Деякі програми слухають файл, а не порт; найвідоміша — Docker:

```bash
curl -sS --unix-socket api.sock http://localhost/users/1
```

```text
{"id":1,"name":"Olena"}
```

```bash
curl -sS --unix-socket /var/run/docker.sock http://localhost/containers/json | jq '.[].Names'
```

**Проксі.** `-x` надсилає запит посередникові. Для HTTP у першому рядку опиняється повна адреса:

```bash
curl -sS -x http://localhost:8080 http://shop.test/echo | jq -r .url
```

```text
http://shop.test/echo
```

Для HTTPS curl просить проксі `CONNECT host:443` і далі шифрує вже крізь нього. Проксі беруть і зі змінних: `http_proxy` (саме малими літерами), `HTTPS_PROXY`, `ALL_PROXY`, винятки — `NO_PROXY`. Коли curl поводиться дивно лише на робочому комп'ютері, перевірте `env | grep -i proxy` і спробуйте `--noproxy '*'`. Через SSH-тунель: `-x socks5h://localhost:1080`; літера `h` означає, що імена теж шукає дальній бік.

`-4` і `-6` вибирають версію IP. Якщо з `-4` швидко, а без неї curl спершу чекає, IPv6 у мережі зламано.

## 17. Версії HTTP, стиснення, потоки

Чим версії різняться — у [[16 HTTP2, HTTP3 і QUIC]].

```bash
curl -sS -o /dev/null -w '%{http_version}\n' --cacert cert.pem https://localhost:8443/
curl -sS -o /dev/null -w '%{http_version}\n' --cacert cert.pem --http1.1 https://localhost:8443/
```

```text
2
1.1
```

HTTP/2 вмикається сам, коли сервер погодиться під час TLS. `--http2-prior-knowledge` вмикає його без TLS, `--http3` пробує QUIC, `--http3-only` не дає відступити.

**Стиснення.** curl не просить стисненого й не розпаковує, доки не скажете:

```bash
curl -sS http://localhost:8080/gzip | head -c 4 | xxd
curl -sS --compressed http://localhost:8080/gzip | head -2
curl -sS --compressed -o /dev/null -w '%{size_download}\n' http://localhost:8080/gzip
```

```text
00000000: 1f8b 0800                                ....
compressed text
compressed text
50
```

Байти `1f 8b` — початок gzip. Якщо замість тексту «сміття», бракує `--compressed`. Останній рядок показує розмір у мережі: 1600 байтів тексту приїхали п'ятдесятьма.

**Потоки.** Сервер шле події роками, а curl збирає вивід у буфер. `-N` друкує одразу:

```bash
curl -sSN http://localhost:8080/events
```

```text
data: tick 1

data: tick 2

data: tick 3
```

Так перевіряють Server-Sent Events і потокові відповіді мовних моделей. WebSocket (`ws://`, `wss://`) curl підтримує, якщо зібраний із ним; для ручної розмови зручніший `websocat`.

## 18. Не лише HTTP

| Протокол | Приклад |
|---|---|
| Локальний файл | `curl file:///etc/hosts` |
| FTP | `curl -u user ftp://host/dir/` — список, `-T file` — покласти |
| SFTP | `curl -u user: --key ~/.ssh/id_ed25519 sftp://host/path/file -O` |
| SMTP | `curl --url smtps://mail.example.com -u user --mail-from a@example.com --mail-rcpt b@example.com -T letter.txt` |
| IMAP | `curl -u user 'imaps://mail.example.com/INBOX;MAILINDEX=1'` |
| Telnet | `curl telnet://localhost:5432` — чи відкрито порт |
| DICT | `curl dict://dict.org/d:curl` |
| MQTT | `curl mqtt://broker/topic` |

SFTP і SCP у curl з macOS немає: їх не видно серед `Protocols`. Для листа `letter.txt` починається із заголовків `From:`, `To:`, `Subject:` і порожнього рядка.

## 19. Файл налаштувань, змінні, кілька запитів

**`~/.curlrc`** читається перед кожним запуском. По опції на рядок, риски можна не писати:

```text
connect-timeout = 10
show-error
user-agent = "my-laptop"
```

Не кладіть туди `insecure`, `location-trusted` чи `retry-all-errors`: забудете, що вони є. У скриптах `-q` **першою** опцією вимикає цей файл, щоб на кожній машині було однаково.

**`-K file`** читає такі самі опції з указаного файла, `-K -` — зі stdin. Файл із секретом тримають поза Git:

```bash
cat > api.conf <<'END'
header = "Authorization: Bearer abc"
header = "Accept: application/json"
silent
show-error
END
curl -K api.conf http://localhost:8080/echo | jq -r .headers.authorization
```

```text
Bearer abc
```

**`--variable`** (з 8.3) вносить у curl змінні середовища й файли без допомоги оболонки. Підставляє їх префікс `--expand-`:

```bash
export SHOP_USER='Леся "Л"'
curl -sS --variable %SHOP_USER --expand-json '{"name":"{{SHOP_USER:json}}"}' http://localhost:8080/users
```

```text
{"id":3,"name":"Леся \"Л\""}
```

Функції після двокрапки: `trim`, `json`, `url`, `b64`.

**`--next`** починає новий запит із чистими опціями в тому самому з'єднанні:

```bash
curl -sS --json '{"name":"A"}' http://localhost:8080/users --next -sS http://localhost:8080/users/1
```

```text
{"id":3,"name":"A"}
{"id":1,"name":"Olena"}
```

Без `--next` тіло `POST` пішло б на обидві адреси.

## 20. curl у скриптах

`call.sh`:

```bash
#!/usr/bin/env bash
set -euo pipefail

base=${API_BASE:-http://localhost:8080}
body=$(mktemp)
trap 'rm -f "$body"' EXIT

call() {
  local method=$1 path=$2 code
  shift 2
  code=$(curl -q --silent --show-error \
    --connect-timeout 5 --max-time 20 \
    --request "$method" --output "$body" --write-out '%{http_code}' \
    "$@" "$base$path") || { echo "network error on $method $path" >&2; return 2; }
  if [ "$code" -ge 400 ]; then
    echo "$method $path -> $code: $(cat "$body")" >&2
    return 1
  fi
  cat "$body"
}

call GET /users/1
call POST /users --json '{"name":"Marko"}'
call POST /users --json '{}' || echo "code $?"
base=http://localhost:9999
call GET /users || echo "code $?"
```

```bash
bash call.sh
```

```text
{"id":1,"name":"Olena"}
{"id":3,"name":"Marko"}
POST /users -> 422: {"error":"name is required"}
code 1
curl: (7) Failed to connect to localhost port 9999 after 0 ms: Couldn't connect to server
network error on GET /users
code 2
```

Чому так, а не `curl -f`:

1. Код відповіді й тіло потрібні окремо. Тіло йде у файл, код — у змінну.
2. Мережева помилка і відповідь 422 — різні події: перше варто повторити, друге — ні.
3. `-q`, тайм-аути й довгі імена опцій роблять скрипт однаковим усюди.

Коли досить «усе або нічого», вистачить одного рядка:

```bash
curl --fail-with-body -sS --retry 3 --max-time 20 "$URL" -o data.json
```

**Конвеєр ховає помилку.** `curl … | jq .` повертає код `jq`. Допомагає `set -o pipefail` ([[06 Умови й коди завершення]]).

Дочекатися готовності сервісу:

```bash
until curl -fsS -o /dev/null --max-time 2 http://localhost:8080/ ; do sleep 1 ; done ; echo up
```

```text
up
```

У справжньому скрипті обмежте кількість спроб, інакше він чекатиме вічно.

## 21. Безпека й версії

**`curl … | sh`.** Команда виконує чужий код раніше, ніж ви його побачили, а в разі обриву — половину файла. Спокійніший шлях:

```bash
curl -fsSL https://example.com/install.sh -o install.sh
less install.sh
sh install.sh
```

**Адреса від користувача.** Якщо скрипт підставляє чужу адресу, вона може бути `file:///etc/passwd` або внутрішнім сервером. Дозвольте лише потрібні протоколи, і для перенаправлень теж:

```bash
curl -sS --proto '=https' http://localhost:8080/ ; echo "exit $?"
```

```text
curl: (1) Protocol "http" disabled
exit 1
```

`--proto '=https' --proto-redir '=https'` не захищає від внутрішніх адрес: їх треба відсіювати окремо. Адресу, що може починатися з риски, передавайте через `--url`.

**Оновлення.** curl розбирає чужі дані з мережі, і в ньому регулярно знаходять вразливості. Перелік за версіями — на `curl.se/docs/vulnerabilities.html`.

Що з'явилося і в якій версії:

| Версія | Опція | Навіщо |
|---|---|---|
| 7.76 | `--fail-with-body` | код помилки й тіло разом |
| 7.82 | `--json` | три опції в одній |
| 7.83 | `--remove-on-error`, `--no-clobber` | без уламків і перезапису |
| 7.84 | `%header{}`, `--rate` | заголовок у `-w`, частота запитів |
| 7.87 | `--url-query` | параметри без `-G` |
| 8.3 | `--variable` | змінні всередині curl |
| 8.10 | `--skip-existing` | не качати, якщо файл є |
| 8.16 | `--follow` | `-L` із правильною зміною методу |
| 8.16 | `--out-null` | замість `-o /dev/null`, однаково на всіх системах |
| 8.16 | `--parallel-max-host` | межа з'єднань на один сервер |

Новішу версію поруч із системною на macOS ставить `brew install curl`; вона не стає типовою, поки не додати її теку в `PATH`.

## 22. Поруч із curl

**Скопіювати запит із браузера.** DevTools → Network → права кнопка на запиті → Copy → Copy as cURL. Вийде повний запит із cookies вашої сесії: не публікуйте його. Далі викидайте заголовки по одному, доки працює, і дізнаєтеся, які з них важливі.

**Перекласти на C:** `--libcurl code.c` записує програму, яка робить те саме.

**Windows.** У старому PowerShell 5 слово `curl` — псевдонім іншої команди з іншими опціями. Пишіть `curl.exe`. У `cmd` немає одинарних лапок: `"{\"name\":\"Marko\"}"`, а простіше — `--json @user.json`.

| Інструмент | Коли кращий |
|---|---|
| `curl` | скрипти, точний контроль, діагностика, є всюди |
| `wget` | рекурсивно завантажити сайт, докачувати довго |
| HTTPie, `xh` | руками ходити по JSON API, кольори |
| Postman, Bruno | колекції запитів для команди |
| `k6`, `oha` | навантаження |

## 23. Ключовий приклад: «сайт відкривається довго»

Скарга: сторінка вантажиться три секунди. Знайдімо винного трьома способами. Замість справжнього сайту — `/slow`.

**Спосіб 1. Поміряти етапи.**

```bash
curl -sS -o /dev/null -w 'dns %{time_namelookup}\nconnect %{time_connect}\nwait %{time_starttransfer}\ntotal %{time_total}\n' 'http://localhost:8080/slow?ms=1500'
```

```text
dns 0.000011
connect 0.000240
wait 1.502937
total 1.503492
```

З'єднання миттєве, майже весь час — між `connect` і `wait`. Мережа ні до чого, думає сервер.

**Спосіб 2. Подивитися наживо з часом кожного рядка.**

```bash
curl -sv --trace-time -o /dev/null 'http://localhost:8080/slow?ms=1500' 2>&1 | grep -E 'Connected|> GET|sent off|< HTTP' | cut -c1-60
```

```text
15:58:58.358994 * Connected to localhost (::1) port 8080
15:58:58.359050 > GET /slow?ms=1500 HTTP/1.1
15:58:58.359125 * Request completely sent off
15:58:59.861115 < HTTP/1.1 200 OK
```

Розрив між «запит надіслано» і першим рядком відповіді видно очима.

**Спосіб 3. Прибирати шари.** Той самий запит через балансувальник, потім напряму до застосунку через `--resolve` або `--connect-to`, потім із самого сервера на `localhost`. Де час зник, там між двома останніми кроками й проблема.

```bash
curl -sS -o /dev/null -w '%{time_starttransfer}\n' https://shop.example.com/
curl -sS -o /dev/null -w '%{time_starttransfer}\n' --resolve shop.example.com:443:10.0.0.5 https://shop.example.com/
ssh app 'curl -sS -o /dev/null -w "%{time_starttransfer}\n" http://localhost:3000/'
```

**Урок:** «повільно» — не діагноз. Спершу поділіть час на DNS, з'єднання, TLS, очікування й передавання, і лише тоді шукайте, кого лагодити.

## 24. Кілька способів зрозуміти

- **Листоноша.** Адреса — на конверті, `-H` — позначки на ньому, `-d` — лист усередині, `-X` — печатка «рекомендований». Листоноша не читає листа й не засмучується, коли у відповіді відмова: 404 доставлено успішно. `-f` просить його засмучуватися.
- **Рентген.** Браузер показує пацієнта, curl — кістки. Коли в браузері не працює, а в curl працює, різниця в тому, що додав браузер: cookies, кеш, CORS, розширення.
- **Конструктор тексту.** HTTP/1.1 — звичайний текст. Його можна набрати руками, і видно, що саме робить за вас curl:

```bash
printf 'GET /users/1 HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n' | nc localhost 8080
```

```text
HTTP/1.1 200 OK
content-type: application/json
content-length: 24
Date: Wed, 30 Dec 2026 13:59:00 GMT
Connection: close

{"id":1,"name":"Olena"}
```

- **Три запитання.** Будь-яка опція відповідає на одне з трьох: *куди* з'єднатися, *що* сказати, *куди подіти* відповідь.

**CORS і curl.** «У curl працює, а в браузері — ні» майже завжди означає CORS. Сервер відповідає обом однаково, але браузер забороняє сторінці читати відповідь. curl сторінок не захищає, тож перевіряти треба заголовки, з якими прийшов би браузер: `-H 'Origin: https://site.com' -i`, і шукати `Access-Control-Allow-Origin`.

## 25. Передбачте

1. Що надрукує `curl -sS -o /dev/null -w '%{http_code}\n' http://localhost:9999/`, коли сервера немає?

*Міркування:* відповіді не було, тож код `000`, а в stderr — повідомлення з кодом виходу 7. Перевірка `[ "$code" -ge 400 ]` це пропустить.

```bash
curl -sS -o /dev/null -w '%{http_code}\n' http://localhost:9999/ ; echo "exit $?"
```

```text
curl: (7) Failed to connect to localhost port 9999 after 0 ms: Couldn't connect to server
000
exit 7
```

2. `curl -sS -d @users.csv url` і файл на 24 байти з трьома рядками. Скільки байтів прийде?

*Міркування:* `-d` викидає три символи нового рядка: 21.

```bash
curl -sS -d @users.csv http://localhost:8080/echo | jq -r '.headers["content-length"]'
```

```text
21
```

3. `curl -f url | tee page.html`, сервер відповів 500. Який код поверне рядок?

*Міркування:* нуль — це код `tee`. Без `pipefail` скрипт піде далі з порожнім файлом.

```bash
curl -fsS http://localhost:8080/none | tee page.html ; echo "exit $?"
```

```text
curl: (22) The requested URL returned error: 404
exit 0
```

## 26. Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| Адреса без лапок | `&` обрізає запит | `'…'` |
| `-s` без `-S` | помилки мовчать | `-sS` |
| Вважати код виходу 0 успіхом | 500 потрапляє в дані | `--fail-with-body` або `%{http_code}` |
| `-d` з JSON без заголовка | 415 або порожнє тіло | `--json` |
| `-d @file` для файла | зникають нові рядки | `--data-binary`, `-T` |
| `-X POST` разом із `-L` | `POST` без тіла після перенаправлення | прибрати `-X` |
| `-I`, щоб перевірити `GET` | інша відповідь | `-o /dev/null -D -` |
| Завантажувати без `-fL` | у файлі HTML | `-fLO` |
| `-k` назавжди | пароль отримає посередник | `--cacert` |
| Без `--max-time` | скрипт висить годинами | обидва тайм-аути |
| Склеювати JSON з `$NAME` | ламається на лапці | `jq -n --arg` |
| Свій `Content-Type` до `-F` | зникає `boundary` | не вказувати |
| `--retry-all-errors` із `POST` | подвійні записи | лише безпечні запити |

## 27. Шпаргалка

| Задача | Команда |
|---|---|
| Подивитися все | `curl -v url` |
| Заголовки справжнього `GET` | `curl -sS -o /dev/null -D - url` |
| Лише код | `curl -sS -o /dev/null -w '%{http_code}\n' url` |
| Завантажити | `curl -fLO url` |
| Докачати | `curl -fL -C - -O url` |
| Параметри | `curl -G url --data-urlencode 'q=a b'` |
| JSON | `curl --json '{"a":1}' url` |
| JSON методом `PATCH` | `curl -X PATCH --json @f.json url` |
| Форма | `curl -d a=1 -d b=2 url` |
| Файл у формі | `curl -F file=@photo.jpg url` |
| Токен | `curl -H "Authorization: Bearer $TOKEN" url` |
| Сесія | `curl -b jar -c jar url` |
| Інша адреса для імені | `curl --resolve host:443:IP https://host/` |
| Свій центр сертифікації | `curl --cacert ca.pem url` |
| Для скрипта | `curl -q -sS --fail-with-body --connect-timeout 5 --max-time 20 url` |
| Дочекатися сервера | `curl -sS --retry 30 --retry-delay 1 --retry-connrefused url` |
| Етапи часу | `curl -o /dev/null -sS -w @time.txt url` |

## 28. Задачі

Адреса `H` у задачах — `http://localhost:8080`.

### Рівень 1

1. Покажіть тіло `H/`.
2. Покажіть заголовки й тіло `H/users/2`.
3. Збережіть `H/users` у `users.json`.
4. Завантажте `H/file.bin` під його іменем з адреси.
5. Те саме, але під іменем, яке радить сервер.
6. Надрукуйте лише код відповіді `H/none`.
7. Перейдіть за перенаправленням із `H/old`.
8. Покажіть імена всіх користувачів через `jq`.
9. Видаліть користувача 2 і покажіть код.
10. Створіть користувача `Ivan` через `--json`.
11. Зробіть те саме без `--json`.
12. Надішліть на `H/echo` форму з полями `a=1`, `b=2`.
13. Представтеся програмою `lab/1.0`.
14. Увійдіть на `H/basic` як `olena` з паролем `s3cret`.
15. Чим відрізняються `-o` та `-O`?
16. Чому `-I` може показати не те, що `GET`?
17. Що означають `>`, `<`, `*` у виводі `-v`?

### Рівень 2

18. Надішліть на `H/echo` рядок `C++ & C#` у параметрі `q`.
19. Отримайте користувачів 1 і 2 однією командою.
20. Збережіть їх у `u1.json` та `u2.json` однією командою.
21. Увійдіть через `H/login` і прочитайте `H/me` двома командами.
22. Зробіть це однією командою без файла.
23. Обмежте `H/slow` двома секундами. Який код виходу?
24. Дочекайтеся успіху `H/flaky?z`.
25. Завантажте перші 10 байтів `H/file.bin`.
26. Завантажте решту файла після перших 1000 байтів.
27. Покажіть `H/gzip` текстом.
28. Скільки байтів `H/gzip` пройшло мережею?
29. Приберіть `User-Agent` із запиту.
30. Надішліть `users.csv` так, щоб рядки збереглися.
31. Надішліть його як файл форми з полем `doc`.
32. Прочитайте `H/users` через сокет `api.sock`.
33. Зверніться до `https://shop.test:8443/` без зміни `/etc/hosts` і без `-k`.
34. Покажіть кінцеву адресу після перенаправлень.
35. Покажіть лише заголовок `content-type` через `-w`.
36. Чому `curl url | jq .` у скрипті небезпечний?

### Рівень 3

37. Команда повернула код 6. А тепер 7. Чим відрізняється пошук причини?
38. `curl -L -X POST -d a=1 H/old` дає `POST` без тіла. Поясніть і виправте.
39. Складіть JSON з ім'ям зі змінної, де може бути лапка.
40. Чому скрипт із `-H "X-Api-Key: $KEY"` і `-L` може віддати ключ чужому серверу? Як захиститися?
41. `time_connect` 0,02, `time_appconnect` 0,05, `time_starttransfer` 1,9, `time_total` 2,0. Хто винен?
42. `time_starttransfer` 0,1, `time_total` 8. Хто винен?
43. Завантажте чотири повільні адреси паралельно й поясніть, скільки це триватиме.
44. Як не завантажувати файл, що не змінився?
45. Архів не розпаковується, `file` каже `HTML document`. Що сталося?
46. У контейнері `curl: (60) unable to get local issuer certificate`, а на ноутбуці все гаразд. Чому?
47. Перевірте, чи приймає сервер лише TLS 1.2.
48. Напишіть перевірку: сервіс живий, якщо код 200 і відповідь швидша за секунду.
49. Чому `--retry` не допоміг, коли сервер ще не запустився?
50. Запит працює в curl, а в браузері — помилка CORS. Що перевірити?

## Відповіді

1. `curl -sS H/`.
2. `curl -sSi H/users/2`.
3. `curl -sS -o users.json H/users`.
4. `curl -sSO H/file.bin`.
5. `curl -sSOJ H/file.bin` — файл `report.bin`.
6. `curl -sS -o /dev/null -w '%{http_code}\n' H/none` → 404.
7. `curl -sSL H/old`.
8. `curl -sS H/users | jq -r '.[].name'`.
9. `curl -sS -X DELETE -w '%{http_code}\n' H/users/2` → 204.
10. `curl -sS --json '{"name":"Ivan"}' H/users`.
11. `curl -sS -d '{"name":"Ivan"}' -H 'Content-Type: application/json' H/users`.
12. `curl -sS -d a=1 -d b=2 H/echo`.
13. `curl -sS -A lab/1.0 H/echo`.
14. `curl -sS -u olena:s3cret H/basic`.
15. `-o` приймає ваше ім'я, `-O` бере останню частину адреси.
16. Це запит `HEAD`; сервер може обробляти його окремо або не підтримувати.
17. Надіслано, отримано, коментар самого curl.
18. `curl -sS -G H/echo --data-urlencode 'q=C++ & C#'`. Плюс, `&` і `#` стануть `%2b`, `%26`, `%23`.
19. `curl -sS 'H/users/[1-2]'`.
20. `curl -sS 'H/users/[1-2]' -o 'u#1.json'`.
21. `curl -sS -c jar.txt H/login`, потім `curl -sS -b jar.txt H/me`.
22. `curl -sS -b '' H/login H/me`.
23. `curl -sS --max-time 2 H/slow` → 28.
24. `curl -sS --retry 5 'H/flaky?z'`.
25. `curl -sS -r 0-9 H/file.bin` → `0123456789`.
26. `curl -sS -r 1000- -o rest.bin H/file.bin` → 999000 байтів.
27. `curl -sS --compressed H/gzip`.
28. `curl -sS --compressed -o /dev/null -w '%{size_download}\n' H/gzip`.
29. `curl -sS -H 'User-Agent:' H/echo`.
30. `curl -sS --data-binary @users.csv H/echo` або `-T users.csv`.
31. `curl -sS -F doc=@users.csv H/echo`.
32. `curl -sS --unix-socket api.sock http://localhost/users`.
33. `curl -sS --cacert cert.pem --resolve shop.test:8443:127.0.0.1 https://shop.test:8443/`.
34. `curl -sSL -o /dev/null -w '%{url_effective}\n' H/old`.
35. `curl -sS -o /dev/null -w '%{content_type}\n' H/users` або `%header{content-type}`.
36. Код виходу — від `jq`, а порожній ввід для `jq` не помилка. Потрібні `pipefail` і `--fail-with-body`.
37. 6 — ім'я не перетворилося на адресу: DNS, друкарська помилка, VPN. 7 — адреса є, але порт не відповів: сервіс не запущено, слухає інший інтерфейс, брандмауер.
38. Після 301 curl відкинув тіло, а `-X` примусово лишив слово `POST`. Прибрати `-X`; якщо тіло має дійти, сервер мусить відповідати 307 або 308, або запит треба слати одразу на кінцеву адресу.
39. `jq -n --arg n "$NAME" '{name:$n}' | curl -sS --json @- H/users`.
40. curl береже лише `-u`, `Authorization` і `Cookie`; власний заголовок іде за кожним перенаправленням. Не вживати `-L` із ключами, дивитися `%{redirect_url}` і вирішувати самому.
41. Сервер: між TLS і першим байтом 1,85 с.
42. Передавання: велика відповідь або повільний канал. Перевірити `size_download` і стиснення.
43. `curl -sS -Z --parallel-immediate 'H/slow?ms=500&n=[1-4]'` — як найповільніша, близько пів секунди. Без другої опції — близько секунди: решта чекає на перше з'єднання.
44. `--etag-save` і `--etag-compare`, або `-z file`.
45. Збережено сторінку помилки чи входу. `-fL` показав би це відразу.
46. У мінімальному образі немає кореневих сертифікатів: пакет `ca-certificates`.
47. `curl --tlsv1.2 --tls-max 1.2 …` проходить, а `curl --tlsv1.3 …` — ні. На macOS для другої перевірки потрібен curl із Homebrew: системний на `--tlsv1.3` завжди відповідає кодом 4. Без нього дивіться рядок `SSL connection using` у `-v`.
48. `[ "$(curl -sS -o /dev/null --max-time 1 -w '%{http_code}' H/)" = 200 ]`.
49. Відмова у з'єднанні не входить до тимчасових помилок: `--retry-connrefused`.
50. `curl -i -H 'Origin: https://site.com' url` — чи є `Access-Control-Allow-Origin`; потім попередній запит: `curl -i -X OPTIONS -H 'Origin: …' -H 'Access-Control-Request-Method: PUT' url`.
