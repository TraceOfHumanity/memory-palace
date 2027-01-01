# HTTP: повідомлення

Відкрийте з'єднання, надрукуйте два рядки руками — і вам відповість будь-який сайт планети. HTTP — найуспішніший протокол в історії не тому, що розумний, а тому, що його можна зрозуміти за вечір, а розширювати тридцять років. Напишемо сервер без жодної бібліотеки — і дізнаємося, де ця простота оманлива.

Пов'язані нотатки: [[10 TCP — з'єднання й надійність]], [[15 HTTP — кеш, cookie й з'єднання]], [[16 HTTP2, HTTP3 і QUIC]], [адреса в браузері](../../programming/js/browser/url.md), [[12 curl — запити з термінала]], [[Інтернет — зміст]].

---

## 1. Запит і відповідь

```text
GET /books?sort=new HTTP/1.1          ← метод, шлях, версія
Host: example.com                     ← заголовки
Accept: text/html
                                      ← порожній рядок: кінець заголовків
```

```text
HTTP/1.1 200 OK
Content-Type: text/html; charset=utf-8
Content-Length: 1270

<!doctype html>…
```

Рядки закінчуються `\r\n`. Клієнт **завжди** починає, сервер відповідає рівно раз. Ініціатива сервера неможлива — звідси всі хитрощі на кшталт WebSocket.

**Без стану:** кожен запит розповідає про себе все. Сервер не зобов'язаний пам'ятати попередній. Тому наступний запит може обробити інша машина, і сервіс росте простим додаванням машин. Пам'ять додали окремо — cookie ([[15 HTTP — кеш, cookie й з'єднання]]).

`Host` обов'язковий: на одній адресі багато сайтів, а до якого — в IP не видно.

Фрагмент `#chapter-2` не надсилають **ніколи**: це справа браузера.

## 2. Напишемо сервер

TCP — потік без меж. Отже, треба самим знайти, де кінчається запит:

`http.mjs`

```js
import net from "node:net";

const parseHead = (text) => {
  const [first, ...lines] = text.split("\r\n");
  const [method, target, version] = first.split(" ");
  const headers = {};
  for (const line of lines) {
    const colon = line.indexOf(":");
    if (colon < 1 || /\s/.test(line[colon - 1])) throw new Error("bad header");
    const name = line.slice(0, colon).toLowerCase();
    const value = line.slice(colon + 1).trim();
    headers[name] = headers[name] === undefined ? value : `${headers[name]}, ${value}`;
  }
  if (!version?.startsWith("HTTP/1.") || (version === "HTTP/1.1" && !headers.host)) throw new Error("bad request");
  return { method, target, version, headers };
};

export const serve = (handler) =>
  net.createServer((socket) => {
    let buffer = Buffer.alloc(0);
    let busy = Promise.resolve();
    const answer = ({ status = 200, reason = "OK", headers = {}, body = "" }, close) => {
      const bytes = Buffer.from(body);
      const head = Object.entries({ ...headers, "content-length": bytes.length, ...(close && { connection: "close" }) }).map(([k, v]) => `${k}: ${v}\r\n`).join("");
      socket.write(Buffer.concat([Buffer.from(`HTTP/1.1 ${status} ${reason}\r\n${head}\r\n`), bytes]));
      if (close) socket.end();
    };
    socket.on("error", () => {});
    socket.on("data", (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      while (true) {
        const end = buffer.indexOf("\r\n\r\n");
        if (end < 0) {
          if (buffer.length > 8192) answer({ status: 431, reason: "Headers Too Large" }, true);
          return;
        }
        let request;
        try {
          request = parseHead(buffer.toString("latin1", 0, end));
        } catch {
          buffer = Buffer.alloc(0);
          return answer({ status: 400, reason: "Bad Request" }, true);
        }
        const size = Number(request.headers["content-length"] ?? 0);
        if (buffer.length < end + 4 + size) return;
        request.body = buffer.toString("utf8", end + 4, end + 4 + size);
        buffer = buffer.subarray(end + 4 + size);
        const close = request.headers.connection === "close";
        busy = busy.then(async () => answer(await handler(request), close));
      }
    });
  });
```

```js
import net from "node:net";
import { once } from "node:events";
import { serve } from "./http.mjs";

const server = serve(({ method, target, body }) => ({ headers: { "content-type": "text/plain" }, body: `${method} ${target} ${JSON.stringify(body)}` }));
await once(server.listen(0), "listening");
const { port } = server.address();
const talk = async (...pieces) => {
  const socket = net.connect(port);
  let text = "";
  socket.on("data", (d) => (text += d));
  const finished = once(socket, "end");
  for (const piece of pieces) socket.write(piece), await new Promise((r) => setTimeout(r, 10));
  await finished;
  return text;
};
console.log(await talk("GET /a HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n"));
console.log("— in three pieces, two requests in one connection —");
console.log((await talk("POST /b HTTP/1.1\r\nHo", "st: x\r\nContent-Length: 5\r\n\r\nhe", "lloGET /c HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n")).match(/(POST|GET) \/\S+ "[^"]*"/g));
console.log("— no Host —");
console.log((await talk("GET / HTTP/1.1\r\n\r\n")).split("\r\n")[0]);
console.log("fetch agrees:", await (await fetch(`http://localhost:${port}/real`)).text());
server.closeAllConnections?.();
server.close();
process.exit();
```

```text
HTTP/1.1 200 OK
content-type: text/plain
content-length: 9
connection: close

GET /a ""
— in three pieces, two requests in one connection —
[ 'POST /b "hello"', 'GET /c ""' ]
— no Host —
HTTP/1.1 400 Bad Request
fetch agrees: GET /real ""
```

`fetch` не помітив, що говорить із саморобкою. Ось чому протокол поширився.

## 3. Де кінчається тіло

Три способи, і від них залежить і правильність, і безпека:

1. **`Content-Length`** — рівно стільки **байтів** (не символів: `"Ї"` — два).
2. **`Transfer-Encoding: chunked`** — шматками, кожен зі своєю довжиною; нульовий — кінець. Для того, чого розмір наперед невідомий.
3. Закрити з'єднання — спадок HTTP/1.0. Обрив не відрізнити від кінця.

```js
const unchunk = (text) => {
  let [at, out] = [0, ""];
  while (true) {
    const line = text.indexOf("\r\n", at);
    const size = parseInt(text.slice(at, line), 16);
    if (!size) return { out, rest: text.slice(line + 4) };
    out += text.slice(line + 2, line + 2 + size);
    at = line + 2 + size + 2;
  }
};
console.log(unchunk("7\r\nhello, \r\n5\r\nworld\r\n0\r\n\r\nGET /next"));
```

```text
{ out: 'hello, world', rest: 'GET /next' }
```

А якщо прийшли **обидва**, і вони суперечать? Проксі повірить одному, сервер за ним — другому. Тоді хвіст одного запиту стане початком **чужого** — це контрабанда запитів (request smuggling):

```js
const message = "0\r\n\r\nGET /admin";
const byLength = (length) => ({ body: message.slice(0, length), rest: message.slice(length) });
console.log("proxy, Content-Length 15:", byLength(15));
console.log("server, chunked:         ", { body: "", rest: message.slice(5) });
```

```text
proxy, Content-Length 15: { body: '0\r\n\r\nGET /admin', rest: '' }
server, chunked:          { body: '', rest: 'GET /admin' }
```

Проксі вважає, що переслав один запит. Сервер побачив початок другого й приклеїть до нього наступного відвідувача. Тому стандарт каже: суперечить — **відмовити**, а не вгадувати. Це загальне правило для всього, що розбирають двоє.

## 4. Методи

| Метод | Значення | Безпечний | Повторюваний |
|---|---|---|---|
| `GET` | дай | так | так |
| `HEAD` | дай лише заголовки | так | так |
| `OPTIONS` | що можна? | так | так |
| `PUT` | хай тут буде ось це | ні | так |
| `DELETE` | хай тут нічого не буде | ні | так |
| `POST` | опрацюй | ні | **ні** |
| `PATCH` | зміни частину | ні | залежить |

**Безпечний** — нічого не змінює на прохання клієнта. На це розраховують усі: браузер завантажує наперед, пошуковик ходить посиланнями, кеш зберігає. `GET /delete?id=5` колись спорожнить вам базу — робот пройдеться списком.

**Повторюваний** (ідемпотентний) — двічі те саме, що раз. Після обриву такий запит повторюють не вагаючись. `POST` — ні, тож браузер перепитує «надіслати ще раз?», а оплата потребує власного номера ([[10 TCP — з'єднання й надійність]]).

## 5. Коди

Перша цифра каже, **хто й що** має робити далі:

- **1xx** — чекай ще. `101` — перейшли на інший протокол, `103` — поки думаю, завантажуй оце.
- **2xx** — вдалося. `201` створено, `204` без тіла, `206` частина.
- **3xx** — піди деінде. `301/308` назавжди, `302/307` тимчасово, `303` — тепер `GET` туди, `304` — у тебе вже є.
- **4xx** — **твоя** помилка, не повторюй те саме. `400` незрозуміло, `401` хто ти?, `403` знаю, але ні, `404`, `409` суперечить стану, `422` зрозуміло, та неправильно, `429` зачасто.
- **5xx** — **моя** помилка, можна повторити. `500`, `502` той, хто за мною, відповів нісенітницю, `503` не зараз, `504` той, хто за мною, мовчить.

Плутають пари:

- **`301` і `308`.** Перший історично перетворює `POST` на `GET`; другий зберігає метод. До того ж обидва **запам'ятовують назавжди**: помилковий `301` живе в браузерах людей, і забрати його важко. Сумніваєтеся — `302`/`307`.
- **`401` і `403`.** Увійди — і не допоможе.
- **`502` і `504`.** Відмовив чи мовчить ([[22 Пошук несправностей у мережі]]).

Відповідь «200 і `{"error": …}`» обманює всіх посередині: кеш збереже помилку, моніторинг покаже зелене, бібліотека не повторить.

## 6. Заголовки — місце для росту

Незнайомий заголовок **ігнорують**. Одне це правило дозволило додавати нове тридцять років без нової версії.

Групи, що варто знати:

- **Про тіло:** `Content-Type`, `Content-Length`, `Content-Encoding`.
- **Домовленість:** `Accept: text/html;q=1, application/json;q=0.5`, `Accept-Language`, `Accept-Encoding`. Сервер обирає й каже у `Vary`, на що зважав.
- **Кеш, умови, cookie** — наступна нотатка.
- **Безпека:** `Strict-Transport-Security`, `Content-Security-Policy` ([[04 Захист вебзастосунків]]).
- **Дорогою:** `Forwarded`, `X-Forwarded-For`, `Via` ([[17 CDN, проксі й балансування]]).

Назви не зважають на регістр, значення — здебільшого зважають.

**Ніколи не вставляйте чужого тексту в заголовок без перевірки.** `\r\n` у ньому почне новий заголовок або нову відповідь. Node відмовить:

```js
import http from "node:http";

const response = new http.ServerResponse({ method: "GET" });
for (const value of ["/home", "/home\r\nSet-Cookie: admin=1"]) {
  try {
    response.setHeader("Location", value);
    console.log("accepted", JSON.stringify(value));
  } catch ({ code }) {
    console.log(code, JSON.stringify(value));
  }
}
```

```text
accepted "/home"
ERR_INVALID_CHAR "/home\r\nSet-Cookie: admin=1"
```

## 7. Стиснення й частини

`Content-Encoding: gzip | br | zstd` — тіло стиснуто. Виграш величезний на тексті й нульовий на вже стиснутому:

```js
import { brotliCompressSync, gzipSync, zstdCompressSync } from "node:zlib";
import { randomBytes } from "node:crypto";

const json = Buffer.from(JSON.stringify(Array.from({ length: 2000 }, (_, id) => ({ id, name: `user ${id}`, active: id % 3 === 0, city: ["Kyiv", "Lviv", "Odesa"][id % 3] }))));
const image = randomBytes(100000);
for (const [name, data] of [["json", json], ["photo-like", image]]) console.log(name.padEnd(11), data.length, { gzip: gzipSync(data).length, br: brotliCompressSync(data).length, zstd: zstdCompressSync(data).length });
```

```text
json        117780 { gzip: 11601, br: 4872, zstd: 6131 }
photo-like  100000 { gzip: 100053, br: 100005, zstd: 100012 }
```

Не стискайте разом **таємницю** й те, що підказує стороння людина: за розміром відповіді її вгадують по літері (BREACH).

**Частини:** `Range: bytes=1000-1999` → `206` і `Content-Range`. На цьому стоять перемотування відео, докачування й завантаження в кілька потоків.

## 8. Коли сервер хоче сказати першим

| Спосіб | Як | Коли |
|---|---|---|
| опитування | `GET` щокілька секунд | рідко й просто |
| довге опитування | сервер **тримає** відповідь, доки є що сказати | сумісність |
| **SSE** | відповідь, що не закінчується: `data: …\n\n` | лише від сервера; саме відновлюється |
| **WebSocket** | `101`, далі — власні кадри в обидва боки | чат, гра |
| **WebTransport** | потоки й датаграми поверх HTTP/3 | де загублене не шкода |

WebSocket починається як звичайний HTTP, щоб пройти крізь файрволи:

```js
import { createHash } from "node:crypto";
const accept = (key) => createHash("sha1").update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");
console.log(accept("dGhlIHNhbXBsZSBub25jZQ=="));
```

```text
s3pPLMBiTxaQ9kYGzzhZRbK+xOo=
```

Це не захист, а доказ, що на тому боці справді вміють WebSocket, а не кеш повторив давню відповідь. Докладніше про практику — [[10 Потоки, SSE і WebSocket]].

## Ключовий приклад: чому завис клієнт

Сервер віддає `{"city":"Київ"}` і ставить `Content-Length: body.length`. Клієнт отримує обрізаний JSON. В іншого — навпаки, чекає вічно.

**Спосіб 1 — порахувати.** Символів 15, байтів 19: кожна кирилична літера — два. Сказано 15 — прочитано 15 байтів, решта лишилася в потоці й **зіпсує наступну відповідь**.

**Спосіб 2 — навпаки.** Якщо сказано більше, ніж надіслано, клієнт чесно чекає на решту, якої не буде.

**Спосіб 3 — дослід.**

```js
import net from "node:net";
import { once } from "node:events";

const body = '{"city":"Київ"}';
const attempt = async (length) => {
  const server = net.createServer((s) => {
    s.on("error", () => {});
    s.once("data", () => s.write(`HTTP/1.1 200 OK\r\ncontent-length: ${length}\r\n\r\n${body}`));
  });
  await once(server.listen(0), "listening");
  const result = await fetch(`http://localhost:${server.address().port}`, { signal: AbortSignal.timeout(300) }).then((r) => r.text()).catch((e) => e.name);
  server.close();
  return result;
};
console.log("characters", body.length, "→", await attempt(body.length));
console.log("bytes     ", Buffer.byteLength(body), "→", await attempt(Buffer.byteLength(body)));
console.log("too many  ", 30, "→", await attempt(30));
process.exit();
```

```text
characters 15 → {"city":"Киї
bytes      19 → {"city":"Київ"}
too many   30 → TimeoutError
```

**Урок:** протокол говорить **байтами**. І «завис» часто означає «мені пообіцяли більше, ніж дали».

## Кілька способів зрозуміти

- **Лист із конвертом.** Перший рядок — чого хочу, заголовки — на конверті, порожній рядок — конверт розкрито, далі зміст.
- **Виклик функції через мережу.** Метод — дієслово, шлях — об'єкт, заголовки — іменовані аргументи, код — чим закінчилося.
- **Вікно реєстратури.** Вас щоразу бачать уперше: покажіть талон.

## Передбачте

1. `HEAD` на файл 5 ГБ. Скільки прийде?

*Міркування:* самі заголовки, зокрема й `Content-Length: 5…`. Тіла немає — клієнт мусить це знати й не чекати.

2. Два однакові заголовки `Set-Cookie`.

*Міркування:* єдиний, який не можна склеїти комою: у датах cookie є коми.

3. Сервер відповів, не дочитавши тіла завантаження.

*Міркування:* клієнт може отримати обрив замість відповіді ([[10 TCP — з'єднання й надійність]], RST). Тому великі запити починають з `Expect: 100-continue`: «чи надсилати?».

4. API повертає `404` і на «немає такого маршруту», і на «немає такого користувача».

*Міркування:* клієнтові не відрізнити помилку в коді від порожнього результату. Розрізняйте тілом.

## Типові помилки

| Помилка | Насправді |
|---|---|
| Довжина в символах | у байтах |
| Зміни через `GET` | робот і кеш їх повторять |
| `301` «на спробу» | запам'ятають назавжди |
| `200` з помилкою в тілі | обманює кеш і моніторинг |
| Один `data` — один запит | потік: збирайте до `\r\n\r\n` |

## Шпаргалка

- Рядок, заголовки, порожній рядок, тіло.
- Кінець тіла: `Content-Length` або `chunked`, не обидва.
- Безпечний — читає; повторюваний — можна ще раз.
- 4xx — зміни запит, 5xx — спробуй пізніше.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Який код: а) створено запис; б) треба ввійти; в) забагато запитів; г) сервер за проксі не відповідає?

**2.** Які методи можна повторити після обриву не думаючи?

**3.** Чому в HTTP/1.1 потрібен `Host`?

### Рівень 2. Розуміння

**4.** Чому після `POST` форми відповідають `303`, а не сторінкою?

**5.** Навіщо `Vary: Accept-Encoding`?

**6.** Чому відсутність стану — перевага, якщо всі однаково додають cookie?

### Рівень 3. Застосування

**7.** Оберіть мову за `Accept-Language`.

```js
const choose = (header, have) => header.split(",").map((item) => {
  const [tag, q] = item.trim().split(";q=");
  return { tag: tag.toLowerCase(), q: q === undefined ? 1 : Number(q) };
}).sort((a, b) => b.q - a.q).map(({ tag, q }) => q > 0 && (tag === "*" ? have[0] : have.find((h) => h === tag) ?? have.find((h) => h === tag.split("-")[0]))).find(Boolean) ?? have[0];
console.log(choose("uk-UA,uk;q=0.9,en;q=0.5", ["en", "uk"]), choose("de, en;q=0.1", ["en", "uk"]), choose("*", ["en", "uk"]), choose("fr", ["en", "uk"]));
```

**8.** Напишіть розбір `Range: bytes=…` для файлу на 1000 байтів.

```js
const range = (header, size) => {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2])) return "200, whole";
  const [a, b] = match.slice(1);
  const start = a ? Number(a) : Math.max(0, size - Number(b));
  const end = a && b ? Math.min(Number(b), size - 1) : size - 1;
  return start > end ? `416, bytes */${size}` : `206, bytes ${start}-${end}/${size}, length ${end - start + 1}`;
};
for (const h of ["bytes=0-99", "bytes=900-", "bytes=-100", "bytes=990-5000", "bytes=2000-", "pages=1"]) console.log(h.padEnd(15), range(h, 1000));
```

**9.** Напишіть потік SSE і прочитайте його.

```js
import http from "node:http";
import { once } from "node:events";

const server = http.createServer(async (req, res) => {
  res.writeHead(200, { "content-type": "text/event-stream" });
  for (let id = 1; id <= 3; id++) {
    res.write(`id: ${id}\ndata: tick ${id}\n\n`);
    await new Promise((r) => setTimeout(r, 10));
  }
  res.end();
});
await once(server.listen(0), "listening");
let rest = "";
for await (const text of (await fetch(`http://localhost:${server.address().port}`)).body.pipeThrough(new TextDecoderStream())) {
  const events = (rest + text).split("\n\n");
  rest = events.pop();
  for (const event of events) console.log(Object.fromEntries(event.split("\n").map((line) => line.split(": "))));
}
server.close();
```

### Відповіді

1. 201, 401, 429, 504.

2. GET, HEAD, OPTIONS, PUT, DELETE.

3. На одній адресі багато сайтів.

4. Браузер зробить `GET`, і оновлення сторінки повторить його, а не надсилання форми.

5. Кеш має зберегти окремо стиснутий і звичайний варіанти, інакше віддасть стиснуте тому, хто не вміє.

6. Стан винесено туди, де ним можна керувати: у запит і спільну базу. Самі сервери лишаються взаємозамінними.

7. `uk en en en` — `uk-UA` збіглося з `uk` за основою; невідоме отримує типове, а не помилку.

8. Вивід:

   ```text
   bytes=0-99      206, bytes 0-99/1000, length 100
   bytes=900-      206, bytes 900-999/1000, length 100
   bytes=-100      206, bytes 900-999/1000, length 100
   bytes=990-5000  206, bytes 990-999/1000, length 10
   bytes=2000-     416, bytes */1000
   pages=1         200, whole
   ```

   Кінець входить у діапазон — звідси `+1`. Незрозумілий діапазон ігнорують і віддають усе.

9. Вивід:

   ```text
   { id: '1', data: 'tick 1' }
   { id: '2', data: 'tick 2' }
   { id: '3', data: 'tick 3' }
   ```

   `id` потрібен, щоб після обриву браузер сказав `Last-Event-ID` і сервер продовжив звідти.
