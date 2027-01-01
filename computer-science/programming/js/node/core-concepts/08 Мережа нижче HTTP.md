# Мережа нижче HTTP

HTTP — лише домовленість поверх труби з байтами. Redis, PostgreSQL, пошта, ігри мають власні домовленості на тій самій трубі. Попрацювавши з нею напряму, ви зрозумієте, чому «одне повідомлення» приходить трьома шматками і що насправді означає `ECONNRESET`.

Пов'язані нотатки: [[07 HTTP-сервер без фреймворку]], [потоки Duplex](streams/05-duplex-and-transform.md), [буфери](buffers/01-bytes-and-buffers.md), [[10 TCP — з'єднання й надійність]], [[09 Порти, сокети й UDP]], [[12 DNS — від імені до адреси]].

---

## 1. TCP: труба в обидва боки

```js
import net from "node:net";
import { once } from "node:events";
const server = net.createServer((socket) => {
  socket.on("error", () => {});
  socket.on("data", (chunk) => socket.write(chunk.toString().toUpperCase()));
  socket.on("end", () => socket.end("bye"));
});
await once(server.listen(0), "listening");
const socket = net.connect(server.address().port, "localhost");
await once(socket, "connect");
socket.write("hello");
console.log((await once(socket, "data")).toString());
socket.end();
console.log((await once(socket, "data")).toString());
await once(socket, "close");
server.close();
```

```text
HELLO
bye
```

`socket` — потік [Duplex](streams/05-duplex-and-transform.md). TCP обіцяє: байти дійдуть, у порядку, без повторів. Або з'єднання помре (як саме — [[10 TCP — з'єднання й надійність]]). **Не** обіцяє: межі повідомлень, швидкість, звістку про смерть.

`end()` — «я сказав усе», але слухати ще можу. `destroy()` — обірвати.

## 2. Головна пастка: меж немає

Написали тричі — могли отримати один шматок. Або п'ять:

```js
import net from "node:net";
import { once } from "node:events";
const server = net.createServer((socket) => {
  socket.write("one\n");
  socket.write("two\nthr");
  setTimeout(() => socket.end("ee\n"), 20);
});
await once(server.listen(0), "listening");
const chunks = [];
for await (const chunk of net.connect(server.address().port)) chunks.push(chunk.toString());
console.log(chunks.join("").trim().split("\n"));
console.log(chunks.some((c) => !c.endsWith("\n")));
server.close();
```

```text
[ 'one', 'two', 'three' ]
true
```

Зміст цілий, а шматки з повідомленнями не збігаються: один із них обірвався посеред слова.

Протокол мусить сам позначати кінець повідомлення:

| Спосіб | Хто так робить | Застереження |
|---|---|---|
| Роздільник | Redis, SMTP, NDJSON | екранувати його в даних |
| Довжина попереду | PostgreSQL, WebSocket, gRPC | межа довжини |
| Закрити з'єднання | старий HTTP | одне повідомлення |

**Довжина попереду:**

`frames.mjs`

```js
export const encode = (text) => {
  const body = Buffer.from(text);
  const head = Buffer.alloc(4);
  head.writeUInt32BE(body.length);
  return Buffer.concat([head, body]);
};
export async function* decode(source, max = 1e6) {
  let rest = Buffer.alloc(0);
  for await (const chunk of source) {
    rest = Buffer.concat([rest, chunk]);
    while (rest.length >= 4) {
      const length = rest.readUInt32BE(0);
      if (length > max) throw new RangeError("frame is too large");
      if (rest.length < 4 + length) break;
      yield rest.subarray(4, 4 + length).toString();
      rest = rest.subarray(4 + length);
    }
  }
  if (rest.length) throw new Error("connection closed in the middle of a frame");
}
```

`main.mjs`

```js
import { encode, decode } from "./frames.mjs";
const all = Buffer.concat(["hi", "Привіт", ""].map(encode));
const cut = (size) => Array.from({ length: Math.ceil(all.length / size) }, (_, i) => all.subarray(i * size, (i + 1) * size));
for (const size of [1, 5, 1000]) console.log(await Array.fromAsync(decode(cut(size))));
console.log(await Array.fromAsync(decode([all.subarray(0, 3)])).catch((e) => e.message));
```

```bash
node main.mjs
```

```text
[ 'hi', 'Привіт', '' ]
[ 'hi', 'Привіт', '' ]
[ 'hi', 'Привіт', '' ]
connection closed in the middle of a frame
```

Хоч по байту, хоч усе разом — результат однаковий. Саме так і перевіряють розбирач.

## 3. Що означають помилки

| Код | Зміст |
|---|---|
| `ECONNREFUSED` | машина є, порт ніхто не слухає |
| `ETIMEDOUT` | тиша: брандмауер, машина вимкнена |
| `ECONNRESET` | той бік обірвав грубо |
| `EPIPE` | пишете у вже закрите |
| `ENOTFOUND` | ім'я не розпізнано |
| `EADDRINUSE` | порт зайнятий |
| `EACCES` | порт до 1024 без прав |

```js
import net from "node:net";
import { once } from "node:events";
const code = (promise) => promise.then(() => "ok", (e) => e.code);
console.log(await code(once(net.connect(1, "127.0.0.1"), "connect")));
const a = net.createServer().listen(0);
await once(a, "listening");
const b = net.createServer().listen(a.address().port);
console.log(await code(once(b, "listening")));
a.close();
```

```text
ECONNREFUSED
EADDRINUSE
```

**Тиха смерть.** Висмикнули кабель — жодної події. `socket.setTimeout(ms)` повідомить про мовчання (але не закриє сам), `setKeepAlive(true)` перевіряє на рівні системи рідко, тож протоколи мають власний `ping`.

`setNoDelay(true)` вимикає алгоритм Нейґла, що збирає дрібні записи: менша затримка, більше пакетів. HTTP-сервер Node робить це за вас.

## 4. Протитиск

Клієнт читає повільно, ви пишете швидко — дані збираються у **вашій** пам'яті. `write()` повертає `false`: зачекайте `drain`, або довірте це `pipeline`:

```js
import net from "node:net";
import { once } from "node:events";
const server = net.createServer(async (socket) => {
  socket.on("error", () => {});
  let waits = 0;
  for (let i = 0; i < 200; i++) if (!socket.write(Buffer.alloc(65536))) {
    waits++;
    await once(socket, "drain");
  }
  socket.end();
  console.log(waits > 0);
});
await once(server.listen(0), "listening");
let bytes = 0;
for await (const chunk of net.connect(server.address().port)) bytes += chunk.length;
console.log(bytes === 200 * 65536);
server.close();
```

```text
true
true
```

## 5. Сокет Unix і порти

Програми на одній машині можуть говорити через файл: швидше, без порту, з правами файлової системи. Так Nginx говорить із PHP, а Docker — зі своєю службою.

```js
import net from "node:net";
import path from "node:path";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
const dir = await mkdtemp(path.join(tmpdir(), "s-"));
const file = path.join(dir, "a.sock");
const server = net.createServer((s) => s.end("via file"));
await once(server.listen(file), "listening");
console.log((await once(net.connect(file), "data")).toString());
server.close();
await rm(dir, { recursive: true });
```

```text
via file
```

**На якій адресі слухати?** `127.0.0.1` — лише ця машина. `0.0.0.0` — усі мережі. У контейнері потрібне друге, для бази на вашому ноутбуці — перше.

## 6. UDP

Листівки замість телефону: без з'єднання, можуть загубитися, продублюватися, переплутатися. Зате є межі повідомлень і немає очікування. DNS, відеозв'язок, ігри, метрики.

```js
import dgram from "node:dgram";
import { once } from "node:events";
const server = dgram.createSocket("udp4");
server.bind(0, "127.0.0.1");
await once(server, "listening");
const client = dgram.createSocket("udp4");
client.send("temp:21", server.address().port, "127.0.0.1");
const [message, from] = await once(server, "message");
console.log(message.toString(), from.address);
client.close();
server.close();
```

```text
temp:21 127.0.0.1
```

## 7. DNS

Шлях від імені до адреси — [[12 DNS — від імені до адреси]]. У Node важить інше: **кого** саме ви питаєте.

```js
import dns from "node:dns/promises";
const local = await dns.lookup("localhost", { all: true });
console.log(local.every((a) => ["127.0.0.1", "::1"].includes(a.address)), local[0].family === 4 || local[0].family === 6);
```

```text
true true
```

- `dns.lookup` питає систему, як усі програми: враховує `/etc/hosts`, але займає потік групи libuv.
- `dns.resolve4`, `resolveMx`… питають DNS-сервер напряму, через мережу.
- `localhost` може бути `::1` **або** `127.0.0.1`. Сервер слухає одну, клієнт іде в другу — `ECONNREFUSED`. Node пробує обидві по черзі, інші програми — не завжди.

## 8. TLS

Як працює саме шифрування — [[13 TLS і сертифікати]].

`node:tls` — той самий сокет, загорнутий у шифрування. `https` — HTTP поверх нього. Зазвичай TLS знімає проксі (Nginx, балансувальник), а Node говорить звичайним HTTP усередині.

`rejectUnauthorized: false` і `NODE_TLS_REJECT_UNAUTHORIZED=0` вимикають **перевірку**, з ким ви говорите: шифр є, а співрозмовник — хтозна-хто. Правильно — додати свій кореневий сертифікат: `NODE_EXTRA_CA_CERTS=ca.pem`.

## Ключовий приклад: маленький Redis

**Спосіб 1. Кожен `data` — команда.** Працює на вашій машині, ламається в мережі.

**Спосіб 2. Рядки з роздільником:**

```js
import net from "node:net";
import { createInterface } from "node:readline";
import { once } from "node:events";
const store = new Map();
const commands = {
  SET: (key, ...value) => (store.set(key, value.join(" ")), "OK"),
  GET: (key) => store.get(key) ?? "(nil)",
  DEL: (key) => String(Number(store.delete(key))),
};
const server = net.createServer(async (socket) => {
  socket.on("error", () => {});
  for await (const line of createInterface({ input: socket })) {
    const [name, ...args] = line.trim().split(/\s+/);
    const command = Object.hasOwn(commands, name) ? commands[name] : () => "ERR unknown command";
    socket.write(`${command(...args)}\n`);
  }
});
await once(server.listen(0), "listening");
const socket = net.connect(server.address().port);
const replies = createInterface({ input: socket })[Symbol.asyncIterator]();
socket.write("SET name Ann B\nGET na");
setTimeout(() => socket.write("me\nDEL name\nGET name\nEVAL x\n"), 10);
for (let i = 0; i < 5; i++) console.log((await replies.next()).value);
socket.end();
server.close();
```

```text
OK
Ann B
1
(nil)
ERR unknown command
```

Кілька команд одним записом (pipelining) і команда, розрізана навпіл, пройшли однаково добре.

**Спосіб 3. Довжина попереду,** як у справжньому протоколі Redis: у значенні можуть бути переноси рядків і будь-які байти.

**Урок:** спершу вирішіть, де кінчається повідомлення. Решта протоколу — дрібниці.

## Кілька способів зрозуміти

- **Водопровід.** Налили три склянки — з крана тече просто вода. Меж склянок там немає.
- **Телефон і листівки.** TCP і UDP.
- **Цибуля протоколів.** HTTP → TLS → TCP → IP. Кожен шар не знає, що несе.

## Передбачте

```js
import net from "node:net";
import { once } from "node:events";
const server = net.createServer((s) => {
  s.on("error", () => {});
  s.write("a");
  s.write("b");
  s.write("c");
  s.end();
});
await once(server.listen(0), "listening");
let text = "";
for await (const chunk of net.connect(server.address().port)) text += chunk;
console.log(text);
server.close();
```

```text
abc
```

*Міркування:* текст завжди `abc`, а от **скільки** було подій `data` — невідомо. Код, що рахує події, помиляється.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Один `data` = одне повідомлення | ламається в мережі | накопичувати, шукати межу |
| Сокет без `error` | процес гине | слухач |
| Без межі довжини | пам'ять | відмовити |
| Ігнорувати `write() === false` | пам'ять росте | `drain`, `pipeline` |
| `rejectUnauthorized: false` | підслуховування | свій CA |
| Слухати `127.0.0.1` у контейнері | ззовні недоступно | `0.0.0.0` |

## Шпаргалка

| Треба | Запис |
|---|---|
| Сервер TCP | `net.createServer((socket) => …)` |
| Клієнт | `net.connect(port, host)` |
| По рядках | `readline.createInterface({ input: socket })` |
| Мовчання | `socket.setTimeout(ms)`, подія `timeout` |
| UDP | `dgram.createSocket("udp4")` |

## Задачі для закріплення

### Рівень 1. Основи

**1.** `ECONNREFUSED` чи `ETIMEDOUT`: сервер вимкнено, але машина працює?

**2.** Чим `end()` відрізняється від `destroy()`?

**3.** Чому `chunk.toString()` на кожному шматку небезпечний?

**4.** Коли UDP кращий?

### Рівень 2. Розібратися

**5.** Застосунок у контейнері слухає 3000, порт прокинуто, а з'єднання скидається. Чому?

**6.** Що не так: `if (chunk.toString().endsWith("\n")) handle(chunk)`?

**7.** База обірвала «сонне» з'єднання, а наш пул дізнався лише на запиті. Що робити?

### Рівень 3. Написати

**8.** Розбирач за роздільником, що працює з буферами.

**9.** Дізнатися, чи відкритий порт.

**10.** Проксі TCP: усе, що прийшло, — на інший порт.

### Відповіді

1. `ECONNREFUSED`: система відповіла «тут ніхто не слухає».

2. `end` дописує й чемно прощається, `destroy` кидає негайно, незаписане зникає.

3. Літеру з двох байтів може розрізати. Збирайте буфери або `socket.setEncoding("utf8")`.

4. Коли старе не потрібне: положення гравця, звук. Запізнілий пакет гірший за втрачений.

5. Слухає `127.0.0.1` усередині контейнера. Потрібно `0.0.0.0`.

6. У шматку може бути кілька повідомлень або кінець другого без початку. Треба буфер і цикл.

7. Строк життя без діла в пулі менший, ніж на сервері та брандмауері, перевірка перед видачею і повтор безпечного запиту.

8. Один з розв'язків:

   ```js
   async function* splitBy(source, byte) {
     let rest = Buffer.alloc(0);
     for await (const chunk of source) {
       rest = Buffer.concat([rest, chunk]);
       let i;
       while ((i = rest.indexOf(byte)) !== -1) {
         yield rest.subarray(0, i).toString();
         rest = rest.subarray(i + 1);
       }
     }
     if (rest.length) yield rest.toString();
   }
   const source = Buffer.from("їжа\nчай\nсік");
   const bytes = [...source].map((b) => Buffer.from([b]));
   console.log(await Array.fromAsync(splitBy(bytes, 10)));
   ```

   ```text
   [ 'їжа', 'чай', 'сік' ]
   ```

9. Один з розв'язків:

   ```js
   import net from "node:net";
   import { once } from "node:events";
   const isOpen = (port, host = "127.0.0.1", ms = 500) =>
     new Promise((resolve) => {
       const socket = net.connect({ port, host });
       const done = (answer) => {
         socket.destroy();
         resolve(answer);
       };
       socket.setTimeout(ms, () => done(false));
       socket.once("connect", () => done(true));
       socket.once("error", () => done(false));
     });
   const server = net.createServer().listen(0, "127.0.0.1");
   await once(server, "listening");
   const { port } = server.address();
   console.log(await isOpen(port));
   server.close();
   await once(server, "close");
   console.log(await isOpen(port));
   ```

   ```text
   true
   false
   ```

10. Один з розв'язків:

   ```js
   import net from "node:net";
   import { pipeline } from "node:stream/promises";
   import { once } from "node:events";
   const target = net.createServer((s) => s.end("from target"));
   await once(target.listen(0), "listening");
   const proxy = net.createServer((client) => {
     const upstream = net.connect(target.address().port);
     Promise.all([pipeline(client, upstream), pipeline(upstream, client)]).catch(() => {});
   });
   await once(proxy.listen(0), "listening");
   console.log((await once(net.connect(proxy.address().port), "data")).toString());
   proxy.close();
   target.close();
   ```

   ```text
   from target
   ```
