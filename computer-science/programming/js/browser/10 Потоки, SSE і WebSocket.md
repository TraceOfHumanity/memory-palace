# Потоки, SSE і WebSocket

Звичайний запит — це лист: спитали, дочекалися, прочитали. Але чат, курс валют, відповідь мовної моделі по словах — це розмова. Для неї є три інструменти, і вибір залежить від одного: хто говорить і як часто.

Пов'язані нотатки: [адреса, `fetch`, CORS](url.md), [асинхронність](../common/asynchronous/asynchronous.md), [JSON](../common/json.md), [[04 Події]], [[11 Воркери та повідомлення]], [[14 HTTP — повідомлення]].

---

## 1. Що обрати

| | Хто говорить | Коли |
|---|---|---|
| `fetch` раз на N секунд | сторінка питає | рідкі зміни, простота |
| Потік `fetch` | сервер, одну відповідь частинами | текст моделі, великі файли, журнал |
| SSE (`EventSource`) | лише сервер, довго | сповіщення, курси, стан завдання |
| WebSocket | обидва | чат, гра, спільне редагування |
| WebRTC | сторінка зі сторінкою | дзвінки, передача напряму |

Основи `fetch` — заголовки, помилки, CORS — у [нотатці про адресу](url.md).

## 2. Відповідь частинами

`response.body` — потік (`ReadableStream`). Його можна обходити `for await`:

```js
const response = await fetch("/api/bytes");
const total = Number(response.headers.get("content-length"));
let received = 0;
const seen = [];
const reader = response.body.getReader();
while (true) {
  const { done, value } = await reader.read();
  if (done) break;
  received += value.length;
  seen.push(Math.round((received / total) * 100));
}
console.log(seen.at(-1), received, seen.length > 1);
```

```text
100 30000 true
```

Так показують поступ завантаження. Якщо відповідь стиснено, `content-length` рахує стиснуті байти, а потік дає розпаковані, і відсотки брешуть.

**Рядки NDJSON** прилітають розрізаними посередині. Складаємо конвеєр:

```js
const lines = () => {
  let rest = "";
  return new TransformStream({
    transform(chunk, controller) {
      const parts = (rest + chunk).split("\n");
      rest = parts.pop();
      for (const p of parts) if (p) controller.enqueue(p);
    },
    flush(controller) {
      if (rest) controller.enqueue(rest);
    },
  });
};
const response = await fetch("/api/lines");
const rows = response.body.pipeThrough(new TextDecoderStream()).pipeThrough(lines());
for await (const line of rows) console.log(JSON.parse(line));
```

```text
{ id: 1 }
{ id: 2 }
{ id: 3 }
```

`TextDecoderStream` важливий: літера `ї` — два байти, і межа шматка може пройти крізь неї. Окреме `new TextDecoder().decode(chunk)` дасть `�`.

**Тіло читається раз.** Потрібно двічі — `response.clone()`:

```js
const r = await fetch("/api/user");
const copy = r.clone();
await r.json();
console.log(r.bodyUsed, (await copy.json()).name);
await r.json().catch((e) => console.log(e.name));
```

```text
true Ann
TypeError
```

**Свій потік і протитиск** (backpressure). `pull` кличуть лише тоді, коли споживач готовий:

```js
let made = 0;
const numbers = new ReadableStream({
  pull(controller) {
    made++;
    controller.enqueue(made);
  },
  cancel() {
    console.log("cancelled");
  },
}, { highWaterMark: 1 });
for await (const n of numbers) if (n === 3) break;
console.log(made <= 5);
```

```text
cancelled
true
```

Джерело нескінченне, але пам'ять не росте: виробник чекає.

## 3. Скасування

```js
const controller = new AbortController();
const request = fetch("/api/slow?ms=1000", { signal: controller.signal });
setTimeout(() => controller.abort(), 20);
await request.catch((e) => console.log(e.name));
await fetch("/api/slow?ms=1000", { signal: AbortSignal.timeout(30) }).catch((e) => console.log(e.name));
const both = AbortSignal.any([controller.signal, AbortSignal.timeout(1000)]);
console.log(both.aborted);
```

```text
AbortError
TimeoutError
true
```

`AbortError` — людина передумала, мовчіть. `TimeoutError` — скажіть і запропонуйте повторити.

**Пішли зі сторінки?** Звичайний запит обірветься. Аналітику надсилають так:

```js
console.log(navigator.sendBeacon("/api/echo", "bye"));
const r = await fetch("/api/echo", { method: "POST", body: "bye", keepalive: true });
console.log(await r.text());
```

```text
true
POST text/plain 3
```

Обсяг обмежено 64 КБ.

## 4. SSE: сервер розповідає

Звичайний HTTP, відповідь не закінчується. Формат текстовий:

```text
id: 1
data: {"n":1}

event: news
data: hello
data: world
```

Порожній рядок завершує повідомлення.

```js
const source = new EventSource("/api/events");
source.onopen = () => console.log("open");
source.onmessage = (e) => {
  console.log(e.lastEventId, JSON.parse(e.data));
  if (e.lastEventId === "4") source.close();
};
source.addEventListener("news", (e) => console.log("news", [e.data]));
source.onerror = () => console.log("lost", source.readyState === EventSource.CONNECTING);
await new Promise((r) => setTimeout(r, 400));
console.log(source.readyState === EventSource.CLOSED);
```

```text
open
1 { n: 1 }
2 { n: 2 }
news [ 'hello\nworld' ]
lost true
open
3 { n: 3 }
4 { n: 4 }
true
```

Сервер у прикладі надіслав два повідомлення, новину й обірвав з'єднання, а браузер **сам** під'єднався знову й надіслав `Last-Event-ID: 2`. Сервер продовжив з третього. Це головна перевага SSE.

Обмеження:

- лише від сервера, лише текст;
- `EventSource` не вміє власних заголовків і POST: сесія через cookie, або читайте потік `fetch` самі;
- з HTTP/1.1 не більше шести з'єднань на сайт **на весь браузер**; HTTP/2 знімає це;
- посередник може накопичувати відповідь: у Nginx вимкніть `proxy_buffering`, а раз на 15–30 секунд шліть порожній рядок `:`, щоб з'єднання не вважали мертвим.

## 5. WebSocket: розмова

Починається HTTP-запитом «перейдімо на інший протокол», а далі обидва боки пишуть, коли хочуть.

```js
const ws = new WebSocket("/ws");
console.log(ws.readyState);
ws.onopen = () => {
  ws.send("hello");
  ws.send(JSON.stringify({ type: "chat", text: "hi" }));
};
let count = 0;
ws.onmessage = (e) => {
  console.log(e.data);
  if (++count === 2) ws.close(1000, "bye");
};
ws.onclose = (e) => console.log(e.code, e.reason, e.wasClean);
```

```text
0
echo: hello
echo: {"type":"chat","text":"hi"}
1000 bye true
```

Чого він **не** робить сам:

1. **Не під'єднується знову.** Пишіть самі, з паузою, що росте, і випадковим зсувом: інакше після падіння сервера всі клієнти вдарять разом.
2. **Не помічає тихої смерті.** Wi-Fi зник — `close` може прийти за хвилини. Надсилайте `ping` на рівні застосунку й чекайте відповіді.
3. **Не доставить пропущене.** Після відновлення спитайте: «що було після № 57?»
4. **Не перевіряє CORS.** Чужий сайт може відкрити з'єднання з cookie вашого користувача. Сервер мусить перевірити заголовок `Origin`.
5. **Не гальмує.** Швидше пишете, ніж мережа бере, — росте `ws.bufferedAmount`.

```js
const delay = (attempt, random = Math.random) => Math.min(30000, 1000 * 2 ** attempt) * (0.5 + random() / 2);
console.log([0, 1, 2, 5, 10].map((n) => delay(n, () => 1)));
const connect = (open, { onMessage, wait }) => {
  let attempt = 0;
  let stopped = false;
  let socket;
  const start = () => {
    socket = open();
    socket.onopen = () => { attempt = 0; };
    socket.onmessage = onMessage;
    socket.onclose = () => {
      if (!stopped) setTimeout(start, wait(attempt++));
    };
  };
  start();
  return () => {
    stopped = true;
    socket.close();
  };
};
const sockets = [];
const fake = () => {
  const s = { close: () => s.onclose() };
  sockets.push(s);
  return s;
};
const stop = connect(fake, { onMessage: () => {}, wait: () => 5 });
sockets[0].close();
await new Promise((r) => setTimeout(r, 20));
sockets[1].close();
await new Promise((r) => setTimeout(r, 20));
stop();
await new Promise((r) => setTimeout(r, 20));
console.log(sockets.length);
```

```text
[ 1000, 2000, 4000, 30000, 30000 ]
3
```

**Повідомлення** оформлюйте однаково: `{ type, id, data }`. `type` обирає обробник, `id` поєднує запитання з відповіддю.

## 6. Чи є мережа

`navigator.onLine === true` означає лише «є якесь з'єднання», зокрема з роутером без інтернету. Вірити можна тільки `false`. Справжня перевірка — запит, що вдався. Події `online`/`offline` — добрий привід спробувати знову.

## Ключовий приклад: стан довгого завдання на сервері

Відео обробляється хвилину. Як показати відсотки?

**Спосіб 1. Опитування.** Просто, переживе будь-що, але із запізненням:

```js
const poll = async (check, { every, signal }) => {
  while (!signal?.aborted) {
    const state = await check();
    console.log(state);
    if (state.done) return;
    await new Promise((r) => setTimeout(r, every));
  }
};
let progress = 0;
await poll(async () => ({ progress: (progress += 50), done: progress >= 100 }), { every: 10 });
```

```text
{ progress: 50, done: false }
{ progress: 100, done: true }
```

Не `setInterval`: повільна відповідь призвела б до накладання запитів.

**Спосіб 2. SSE.** Говорить лише сервер, з'єднання відновиться саме. Найкраще пасує.

**Спосіб 3. WebSocket.** Спрацює, але відновлення, пінг і другий протокол на сервері — задля одного напрямку.

**Урок:** беріть найпростіший інструмент, що покриває напрямок розмови.

## Кілька способів зрозуміти

- **Пошта, радіо, телефон.** `fetch` — лист, SSE — радіостанція, WebSocket — телефонна розмова.
- **Кран і відро.** `await r.text()` чекає повного відра. Потік дає пити з крана.
- **Перерваний дзвінок.** Після «алло, пропав зв'язок» обидва мають домовитися, на чому зупинилися.

## Передбачте

```js
const r = await fetch("/nope");
console.log(r.ok, r.status);
await fetch("http://localhost:1/").catch((e) => console.log(e.name));
```

```text
false 404
TypeError
```

*Міркування:* 404 — успішна доставка поганої новини, проміс виконано. Помилку дає лише мережа.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `JSON.parse(chunk)` | шматок обірвано | накопичувати рядки |
| Новий `TextDecoder` на шматок | `�` | `TextDecoderStream` |
| WebSocket без відновлення | мовчить після сну | повтор із паузою |
| Відновлення без випадковості | удар по серверу | зсув |
| WebSocket для сповіщень | зайва складність | SSE |
| Не перевірити `Origin` | чужий сайт читає | перевірка на сервері |
| Вірити `onLine` | «є мережа», а її немає | спробувати запит |

## Шпаргалка

| Треба | Запис |
|---|---|
| Частинами | `for await (const c of response.body)` |
| Текст із байтів | `.pipeThrough(new TextDecoderStream())` |
| Час вийшов | `AbortSignal.timeout(ms)` |
| Після закриття сторінки | `sendBeacon`, `keepalive: true` |
| Слухати сервер | `new EventSource(url)` |
| Розмовляти | `new WebSocket(url)` |

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що обрати: курс валют раз на секунду для всіх відвідувачів?

**2.** Що обрати для спільного малювання?

**3.** Чому `response.json()` вдруге кидає помилку?

**4.** Чим `AbortError` відрізняється від `TimeoutError`?

**5.** Що надійде, якщо в SSE рядок `data:` повторено двічі перед порожнім?

### Рівень 2. Розібратися

**6.** Що виведе код?

```js
const bytes = new TextEncoder().encode("їжа");
const parts = [bytes.slice(0, 1), bytes.slice(1)];
console.log(parts.map((p) => new TextDecoder().decode(p)).join(""));
const d = new TextDecoder();
console.log(parts.map((p) => d.decode(p, { stream: true })).join(""));
```

**7.** SSE працює локально, а за Nginx повідомлення приходять пачками. Чому?

**8.** Сьома вкладка з SSE не завантажується. Чому?

**9.** Чому після падіння сервера клієнти не повинні під'єднуватися рівно через секунду?

**10.** Чому `setInterval` з `fetch` усередині ризикований?

### Рівень 3. Написати

**11.** Запит–відповідь поверх WebSocket із `id`.

**12.** Розібрати текст SSE в повідомлення.

**13.** Порахувати слова у величезному файлі, не тримаючи його в пам'яті.

**14.** Черга повідомлень, поки з'єднання ще не відкрите.

### Відповіді

1. SSE: говорить лише сервер, текст, відновлення вбудоване.

2. WebSocket: обидва боки, часто, мала затримка.

3. Тіло — потік, його вже прочитано. `clone()` до першого читання.

4. Перше — скасували `abort()`, друге — спрацював `AbortSignal.timeout`.

5. Одне повідомлення, рядки з'єднано через `\n`.

6. Вивід:

   ```text
   ��жа
   їжа
   ```

   Перша літера складається з двох байтів, розрізаних між шматками. `stream: true` пам'ятає хвіст.

7. Проксі накопичує відповідь. `proxy_buffering off` або заголовок `X-Accel-Buffering: no`.

8. HTTP/1.1 дозволяє шість з'єднань на сайт, і всі зайняті потоками. HTTP/2 або одне з'єднання на всі вкладки через `SharedWorker`.

9. Тисячі разом покладуть його знову. Потрібна зростаюча пауза з випадковим зсувом.

10. Відповідь довша за проміжок — запити накладаються, і стара може прийти після нової. Чекайте відповіді, потім паузу.

11. Один з розв'язків:

   ```js
   const createRpc = (send) => {
     const waiting = new Map();
     let id = 0;
     return {
       call: (method, params) =>
         new Promise((resolve, reject) => {
           waiting.set(++id, { resolve, reject });
           send(JSON.stringify({ id, method, params }));
         }),
       receive(text) {
         const { id: key, result, error } = JSON.parse(text);
         const w = waiting.get(key);
         waiting.delete(key);
         if (error) w?.reject(new Error(error));
         else w?.resolve(result);
       },
     };
   };
   const rpc = createRpc((text) => {
     const { id, method, params } = JSON.parse(text);
     const reply = method === "add" ? { result: params[0] + params[1] } : { error: "unknown" };
     setTimeout(() => rpc.receive(JSON.stringify({ id, ...reply })), id === 1 ? 20 : 5);
   });
   console.log(await Promise.all([rpc.call("add", [1, 2]), rpc.call("add", [3, 4])]));
   console.log(await rpc.call("nope").catch((e) => e.message));
   ```

   ```text
   [ 3, 7 ]
   unknown
   ```

12. Один з розв'язків:

   ```js
   const parse = (text) =>
     text.split("\n\n").filter(Boolean).map((block) => {
       const message = { event: "message", data: [] };
       for (const line of block.split("\n")) {
         if (line.startsWith(":")) continue;
         const [, field, value] = /^(\w+): ?(.*)$/.exec(line);
         if (field === "data") message.data.push(value);
         else message[field] = value;
       }
       return { ...message, data: message.data.join("\n") };
     });
   console.log(parse('id: 1\ndata: a\ndata: b\n\nevent: news\ndata: {"x":1}\n\n'));
   ```

   ```text
   [ { event: 'message', data: 'a\nb', id: '1' }, { event: 'news', data: '{"x":1}' } ]
   ```

13. Один з розв'язків:

   ```js
   const file = new Blob(["one two th", "ree four\n", "five"]);
   let count = 0;
   let inWord = false;
   for await (const text of file.stream().pipeThrough(new TextDecoderStream())) {
     for (const c of text) {
       const letter = /\S/.test(c);
       if (letter && !inWord) count++;
       inWord = letter;
     }
   }
   console.log(count);
   ```

   ```text
   5
   ```
   Стан `inWord` переживає межу шматка.

14. Один з розв'язків:

   ```js
   const createSender = (socket) => {
     const queue = [];
     socket.addEventListener("open", () => {
       while (queue.length) socket.send(queue.shift());
     });
     return (text) => (socket.readyState === WebSocket.OPEN ? socket.send(text) : queue.push(text));
   };
   const ws = new WebSocket("/ws");
   const send = createSender(ws);
   send("early");
   ws.onmessage = (e) => {
     console.log(e.data);
     ws.close();
   };
   await new Promise((r) => { ws.onclose = r; });
   ```

   ```text
   echo: early
   ```
