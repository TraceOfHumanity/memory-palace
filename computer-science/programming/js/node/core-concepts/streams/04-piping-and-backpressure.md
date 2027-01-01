# `pipe`, `pipeline` і протитиск

Джерело вміє спинятися, приймач уміє просити. Лишилося з'єднати їх — і зробити це так, щоб помилка в одному не лишила другого навіки відкритим. `pipe` розв'язує першу половину задачі, `pipeline` — обидві. Різниця між ними коштувала не одному серверу ночі, тож розберемо її до дна.

Пов'язані нотатки: [02-readable-streams.md](02-readable-streams.md), [03-writable-streams.md](03-writable-streams.md), [06-stream-lifecycle-and-errors.md](06-stream-lifecycle-and-errors.md), [[Потоки Node.js — зміст]].

---

## 1. Протитиск як загальна ідея

Скрізь, де швидкий працює на повільного, є чотири можливі відповіді на «не встигаю»:

1. **Накопичувати.** Працює, поки не скінчиться місце.
2. **Викидати.** Годиться для відеодзвінка, не для платежів.
3. **Прискорити повільного.** Не завжди у ваших руках.
4. **Сповільнити швидкого.** Це і є протитиск.

Він має пройти **увесь ланцюг назад**. Клієнт на повільному зв'язку → буфер сокета повний → `res.write` каже `false` → стиснення перестає приймати → файл перестають читати. Ніхто не керує цим згори: кожна ланка лише просить попередню. TCP робить так само через розмір вікна, труби Unix — присипляючи процес.

Властивість, яку варто запам'ятати: **швидкість конвеєра дорівнює швидкості найповільнішої ланки**, а пам'ять — сумі буферів. Якщо хоч одна ланка не слухає, її буфер росте без меж — і стає тим самим «накопичувати».

```js
import { Readable, Transform, Writable } from "node:stream";
import { pipeline } from "node:stream/promises";

const log = [];
let made = 0;
const source = new Readable({
  objectMode: true,
  highWaterMark: 2,
  read() {
    this.push(made < 100 ? ++made : null);
  },
});
const middle = new Transform({ objectMode: true, highWaterMark: 2, transform: (x, _, done) => done(null, x) });
let received = 0;
const slow = new Writable({
  objectMode: true,
  highWaterMark: 2,
  write(x, _, done) {
    received++;
    if (received % 25 === 0) log.push({ received, ahead: made - received });
    setTimeout(done, 1);
  },
});
await pipeline(source, middle, slow);
console.log(log);
```

```text
[
  { received: 25, ahead: 4 },
  { received: 50, ahead: 5 },
  { received: 75, ahead: 4 },
  { received: 100, ahead: 0 }
]
```

Джерело могло видати всю сотню миттєво. Але воно випереджає приймач лише на кілька штук — рівно на суму буферів трьох потоків.

## 2. Що робить `pipe`

По суті — п'ять рядків:

```js
source.on("data", (chunk) => {
  if (!target.write(chunk)) source.pause();
});
target.on("drain", () => source.resume());
source.on("end", () => target.end());
```

Тепер зрозуміло, звідки його поведінка: протитиск є, кінець передається, повертає `target` — щоб писати ланцюгом. І видно, чого **немає**: жодного слова про `error` і `close`.

Тонкощі:

- Один потік можна під'єднати до двох приймачів. Піде темпом **повільнішого**.
- `unpipe()` від'єднує; джерело після цього спиняється.
- `{ end: false }` — не закривати приймач: потрібно, коли в нього підуть кілька джерел по черзі.

## 3. Чого `pipe` не робить

Уявімо `file.pipe(gzip).pipe(response)`. Клієнт закрив вкладку: `response` знищено. Що з файлом?

```js
import { createReadStream } from "node:fs";
import { rm, writeFile } from "node:fs/promises";
import { PassThrough, Writable, pipeline } from "node:stream";

await writeFile("video.bin", Buffer.alloc(5_000_000));
const settle = () => new Promise((done) => setTimeout(done, 50));
const makeResponse = () => new Writable({ highWaterMark: 1000, write: (chunk, encoding, done) => setTimeout(done, 1) });

for (const how of ["pipe", "pipeline"]) {
  const file = createReadStream("video.bin");
  const gzip = new PassThrough();
  const response = makeResponse();
  response.on("error", () => {});
  if (how === "pipe") file.pipe(gzip).pipe(response);
  else pipeline(file, gzip, response, () => {});
  await settle();
  response.destroy(new Error("client left"));
  await settle();
  console.log(how.padEnd(8), { fileClosed: file.closed, middleClosed: gzip.closed });
  file.destroy();
}
await rm("video.bin");
```

```text
pipe     { fileClosed: false, middleClosed: false }
pipeline { fileClosed: true, middleClosed: true }
```

З `pipe` файл лишився **відкритим назавжди**: приймача немає, `drain` не прийде, джерело стоїть на паузі й чекає. Кожен клієнт, що пішов, — один загублений дескриптор. Через кілька тисяч — `EMFILE: too many open files`, і сервер не відкриє нічого, навіть нових з'єднань. Помилка виявиться не там, де причина.

У зворотний бік те саме: файл не прочитався — `pipe` **не** закриє відповідь, і клієнт чекатиме вічно.

Можна дописати обробники руками: `error` і `close` на кожному з N потоків, кожен знищує решту. Саме це й робить `pipeline`.

## 4. `pipeline`

```js
await pipeline(source, ...transforms, target);
```

Що гарантує:

1. Темп — як у `pipe`.
2. Помилка **будь-де** → усі потоки знищено → проміс відхилено з **цією** помилкою.
3. Передчасне закриття без помилки — теж помилка: `ERR_STREAM_PREMATURE_CLOSE`.
4. Проміс виконується, коли **все** закінчено, а не коли джерело спорожніло.
5. Скасування: `pipeline(…, { signal })`.

```js
import { Readable, Transform, Writable } from "node:stream";
import { pipeline } from "node:stream/promises";

const parts = (failAt) => {
  const step = (name) => (failAt === name ? new Error(`${name} failed`) : null);
  return [
    new Readable({ objectMode: true, read() { failAt === "source" ? this.destroy(step("source")) : this.push(Math.random() < 2 ? 1 : null); } }),
    new Transform({ objectMode: true, transform: (x, _, done) => done(step("middle"), x) }),
    new Writable({ objectMode: true, write: (x, _, done) => setImmediate(done, step("target")) }),
  ];
};
for (const failAt of ["source", "middle", "target"]) {
  const streams = parts(failAt);
  const error = await pipeline(streams).catch((reason) => reason);
  console.log(error.message.padEnd(14), "| destroyed:", streams.map((stream) => stream.destroyed));
}
const endless = parts();
const error = await pipeline(endless, { signal: AbortSignal.timeout(20) }).catch((reason) => reason);
console.log(error.name.padEnd(14), "| destroyed:", endless.map((stream) => stream.destroyed));
```

```text
source failed  | destroyed: [ true, true, true ]
middle failed  | destroyed: [ true, true, true ]
target failed  | destroyed: [ true, true, true ]
AbortError     | destroyed: [ true, true, true ]
```

Хоч би де впало — закрито все. Це і є причина писати `pipeline` **завжди**, а `pipe` — лише для одноразових скриптів.

Є два `pipeline`: з `node:stream/promises` (повертає проміс) і з `node:stream` (останній аргумент — колбек). Переплутали — або колбек сприйнято за потік, або `await` не чекає ні на що.

## 5. Не лише потоки

Ланкою може бути будь-яка функція: генератор як джерело, асинхронний генератор як перетворення, `async`-функція як приймач. Значення приймача-функції стає результатом:

```js
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const total = await pipeline(
  Readable.from(["3\n1", "0\n", "5"]),
  async function* (source) {
    let tail = "";
    for await (const chunk of source) {
      const lines = (tail + chunk).split("\n");
      tail = lines.pop();
      yield* lines;
    }
    if (tail) yield tail;
  },
  async function (lines) {
    let sum = 0;
    for await (const line of lines) sum += Number(line);
    return sum;
  },
);
console.log(total);
```

```text
18
```

Порівняйте з класом `Transform` на той самий розбір рядків: там `_transform`, `_flush`, поле для хвоста й колбек. Тут — звичайний цикл, де «після циклу» означає «наприкінці». Для більшості перетворень це найкращий вибір ([08-async-iteration-and-helpers.md](08-async-iteration-and-helpers.md)).

## 6. Особливості приймача, якого не можна закривати

`pipeline` **закриває** останній потік. Зазвичай саме це й треба, але не завжди:

- **Кілька джерел в один файл**: `pipeline(part, target, { end: false })` для всіх, крім останнього.
- **`process.stdout`** — `pipeline` знає про нього й не закриває.
- **Відповідь HTTP після помилки**: `pipeline` її **знищить**, і сторінку з кодом 500 вже не надіслати. Тому статус вирішують до початку: відкрити файл, переконатися, що він є, — і лише тоді з'єднувати.

```js
import { createReadStream, createWriteStream } from "node:fs";
import { readFile, rm, writeFile } from "node:fs/promises";
import { pipeline } from "node:stream/promises";

const names = ["part-1.txt", "part-2.txt", "part-3.txt"];
await Promise.all(names.map((name, i) => writeFile(name, `${name} ${"*".repeat(i + 1)}\n`)));
const target = createWriteStream("all.txt");
for (const [i, name] of names.entries()) await pipeline(createReadStream(name), target, { end: i === names.length - 1 });
console.log(await readFile("all.txt", "utf8"));
await Promise.all([...names, "all.txt"].map((name) => rm(name)));
```

```text
part-1.txt *
part-2.txt **
part-3.txt ***
```

Саме `for` із `await`, а не `Promise.all`: паралельні джерела перемішали б шматки.

## 7. Один у багато

Надіслати клієнтові й заразом зберегти на диск — дві труби з одного джерела:

```text
            ┌──► gzip ──► файл
upload ─────┤
            └──► sha256
```

`source.pipe(a); source.pipe(b)` працює темпом повільнішого. Але впав `a` — `b` чекатиме: знову бракує `pipeline`. Надійний вигляд — `PassThrough` на кожну гілку й `Promise.all` над конвеєрами. Упала гілка — `once` відхилить очікування, і помилка дійде до решти:

```js
import { createHash } from "node:crypto";
import { once } from "node:events";
import { PassThrough, Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const tee = (source, count) => {
  const branches = Array.from({ length: count }, () => new PassThrough());
  pipeline(source, async (chunks) => {
    for await (const chunk of chunks) {
      for (const branch of branches) if (!branch.write(chunk)) await once(branch, "drain");
    }
    for (const branch of branches) branch.end();
  }).catch((error) => branches.forEach((branch) => branch.destroy(error)));
  return branches;
};
const text = async (chunks) => (await Array.fromAsync(chunks)).join("");
const digest = async (chunks) => {
  const hash = createHash("sha256");
  for await (const chunk of chunks) hash.update(chunk);
  return hash.digest("hex").slice(0, 12);
};
const [first, second] = tee(Readable.from(["hello ", "streams"], { objectMode: false }), 2);
console.log(await Promise.all([pipeline(first, text), pipeline(second, digest)]));
```

```text
[ 'hello streams', '3021c148d68f' ]
```

Якщо друга гілка не потребує **окремого** потоку (сума, лічильник), ще простіше — порахувати дорогою в тому самому перетворенні, що пропускає шматок далі.

## 8. Протитиск крізь мережу

Найцікавіше те, що він **не зупиняється на межі процесу**. Ваш читач не читає → буфер приймального сокета повний → ядро оголошує відправнику «вікно нуль» → буфер відправного сокета повний → `write` на іншій машині повертає `false`. Ніхто з програмістів цього не писав.

```js
import { createConnection, createServer } from "node:net";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";

let sent = 0;
const server = createServer(async (socket) => {
  socket.on("error", () => {});
  const chunk = Buffer.alloc(64 * 1024);
  while (!socket.destroyed) {
    sent += chunk.length;
    if (!socket.write(chunk)) await once(socket, "drain").catch(() => {});
  }
});
await new Promise((done) => server.listen(0, done));
const client = createConnection({ port: server.address().port });
await once(client, "connect");
client.pause();
await sleep(300);
const first = sent;
await sleep(300);
console.log("client does not read, server stopped by itself:", sent === first, "| under 20 MB:", first < 20_000_000);
client.resume();
await sleep(100);
console.log("client reads again, server continued:", sent > first);
client.destroy();
server.close();
```

```text
client does not read, server stopped by itself: true | under 20 MB: true
client reads again, server continued: true
```

Сервер міг слати нескінченно, але зупинився, заповнивши буфери ядра з обох боків. Скільки саме вміститься — вирішує система: від сотень кілобайтів до мегабайтів.

Практичний наслідок: клієнт, що **навмисно** читає по байту, тримає ваше з'єднання й файл скільки схоче. Протитиск рятує пам'ять, але не час: для цього потрібні терміни очікування.

## 9. Половина файлу — це теж файл

`pipeline` прибирає потоки, але не **наслідки**. Запис обірвався на середині — на диску лежить половина звіту з правильним іменем. Наступна програма прочитає її й нічого не запідозрить.

Ліки — писати поруч і перейменовувати. `rename` у межах одного диска неподільний: читач бачить або старий файл, або повний новий.

```js
import { createWriteStream } from "node:fs";
import { readFile, readdir, rename, rm } from "node:fs/promises";
import { pipeline } from "node:stream/promises";

const writeWhole = async (path, source) => {
  const draft = `${path}.${process.pid}.tmp`;
  try {
    await pipeline(source, createWriteStream(draft, { flush: true }));
    await rename(draft, path);
  } catch (error) {
    await rm(draft, { force: true });
    throw error;
  }
};
await writeWhole("report.txt", ["version 1\n"]);
await writeWhole("report.txt", async function* () {
  yield "version 2, first half\n";
  throw new Error("database went away");
}).catch((error) => console.log(error.message));
console.log(JSON.stringify(await readFile("report.txt", "utf8")), await readdir("."));
await rm("report.txt");
```

```text
database went away
"version 1\n" [ 'main.mjs', 'report.txt' ]
```

Те саме питання ставте до кожного приймача: що побачить решта світу, якщо ми зупинимося **тут**? Для бази відповідь — транзакція, для черги повідомлень — підтвердження після обробки, для HTTP — `Content-Length`, за яким клієнт помітить нестачу.

## Ключовий приклад: віддати файл по HTTP

**Спосіб 1 — `readFile` + `end`.** Коротко; пам'ять = файл × клієнти.

**Спосіб 2 — `createReadStream(path).pipe(res)`.** Пам'ять стала. Немає файлу — процес падає. Клієнт пішов — дескриптор утрачено.

**Спосіб 3 — відкрити, перевірити, `pipeline`.**

```js
import { createServer, get } from "node:http";
import { open, rm, writeFile } from "node:fs/promises";
import { pipeline } from "node:stream/promises";

await writeFile("movie.bin", Buffer.alloc(8_000_000, 1));
const outcomes = [];
const server = createServer(async (request, response) => {
  let handle;
  try {
    handle = await open(`.${new URL(request.url, "http://x").pathname}`);
  } catch {
    return response.writeHead(404).end("not found");
  }
  const { size } = await handle.stat();
  response.writeHead(200, { "Content-Length": size });
  const file = handle.createReadStream();
  file.on("close", () => outcomes.push("file closed"));
  await pipeline(file, response).then(
    () => outcomes.push("sent"),
    (error) => outcomes.push(error.code),
  );
});
await new Promise((done) => server.listen(0, done));
const url = (path) => `http://localhost:${server.address().port}${path}`;
console.log((await fetch(url("/none.bin"))).status);
console.log((await (await fetch(url("/movie.bin"))).arrayBuffer()).byteLength);
await new Promise((done) => get(url("/movie.bin"), (response) => response.once("data", () => (response.destroy(), setTimeout(done, 100)))));
console.log(outcomes);
server.close();
await rm("movie.bin");
```

```text
404
8000000
[ 'file closed', 'sent', 'file closed', 'ERR_STREAM_PREMATURE_CLOSE' ]
```

Три випадки — три правильні відповіді: немає файлу, успіх, клієнт пішов. В останньому файл закрито, а код `ERR_STREAM_PREMATURE_CLOSE` каже, що це не наша вада: у журнал як помилку її не пишуть.

**Урок:** щасливий шлях однаковий в усіх трьох. Різниця — у тому, що буває, коли щось іде не так, а на сервері це буває щохвилини.

## Кілька способів зрозуміти

- **Шланги й хомути.** `pipe` надягає шланг на шланг. `pipeline` ще й ставить хомути й кран, що перекриває все, якщо десь прорвало.
- **Альпіністи на мотузці.** Темп — найповільнішого; зірвався один — спиняються всі.
- **`try/finally` для ланцюга.** `pipeline` — те саме, що `finally { close() }`, тільки для N ресурсів, які живуть одночасно.

## Передбачте

1. `a.pipe(b).pipe(c)`, помилка в `b`, слухач лише на `c`.

*Міркування:* процес упаде: `error` у `b` ніхто не слухає.

2. У `pipeline` середній `Transform` не викликає `done`.

*Міркування:* зависне без помилки: темп найповільнішого — нуль. Допоможе лише `signal`.

3. Три `gzip` у ланцюгу замість одного. Чи зросте пам'ять?

*Міркування:* так, на буфери двох зайвих ланок, але не на розмір даних.

4. Останній у `pipeline` — `Transform`, і ніхто не читає його виходу.

*Міркування:* зависне, щойно буфер заповниться. Останній мусить **споживати**.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `pipe` на сервері | витік дескрипторів | `pipeline` |
| `pipeline` без `await` і колбека | помилка губиться | `stream/promises` |
| Статус після початку `pipeline` | клієнт бачить 200 і обрив | перевірити до |
| `Promise.all` пише в один потік | перемішані шматки | по черзі |
| Ловити `ERR_STREAM_PREMATURE_CLOSE` як аварію | шум у журналі | окремий випадок |

## Шпаргалка

- Темп — найповільнішої ланки; пам'ять — сума буферів.
- `pipe` = темп + кінець. `pipeline` = + помилки + прибирання + проміс + скасування.
- Ланка — потік, генератор або функція.
- `{ end: false }` — не закривати приймач.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що повертає `a.pipe(b)` і навіщо?

**2.** Назвіть, що `pipeline` робить понад `pipe`.

**3.** Швидкості ланок: читання 500 МБ/с, gzip 80 МБ/с, мережа 120 МБ/с. Яка швидкість конвеєра (за вхідними даними)?

**4.** Що виведе?

```js
import { pipeline } from "node:stream/promises";

const result = await pipeline(
  [1, 2, 3],
  async function* (source) {
    for await (const x of source) yield x * x;
  },
  async (source) => (await Array.fromAsync(source)).join("+"),
);
console.log(result);
```

### Рівень 2. Розуміння

**5.** Клієнт закрив вкладку під час `file.pipe(res)`. Опишіть стан `file`.

**6.** Чи можна після відмови `pipeline(file, res)` надіслати клієнтові сторінку помилки?

**7.** Конвеєр завис, помилки немає. Назвіть три імовірні причини.

**8.** Один `source.pipe(fast); source.pipe(slow)`. Яким темпом піде `fast`?

### Рівень 3. Застосування

**9.** Напишіть `pipeline`-крок, що рахує байти й повідомляє кожні 25 %, не змінюючи даних.

```js
import { Readable, Transform, Writable } from "node:stream";
import { pipeline } from "node:stream/promises";

const progress = (total, report) => {
  let bytes = 0;
  let next = 25;
  return new Transform({
    transform(chunk, _, done) {
      bytes += chunk.length;
      while (next <= 100 && bytes >= (total * next) / 100) {
        report(next);
        next += 25;
      }
      done(null, chunk);
    },
  });
};
const chunks = Array.from({ length: 10 }, () => Buffer.alloc(100));
const seen = [];
await pipeline(Readable.from(chunks), progress(1000, (percent) => seen.push(percent)), new Writable({ write: (c, _, done) => done() }));
console.log(seen);
```

**10.** Скасуйте копіювання через 30 мс і доведіть, що джерело закрито.

```js
import { Readable, Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { setTimeout as sleep } from "node:timers/promises";

let cleaned = false;
const endless = async function* () {
  try {
    while (true) {
      await sleep(5);
      yield "tick";
    }
  } finally {
    cleaned = true;
  }
};
await pipeline(Readable.from(endless()), new Writable({ write: (c, _, done) => done() }), { signal: AbortSignal.timeout(30) }).catch((error) => console.log(error.name));
await sleep(20);
console.log({ cleaned });
```

**11.** Чому `await Promise.all(files.map((f) => pipeline(createReadStream(f), target, { end: false })))` псує результат?

**12.** Обробник завантаження виконує `await pipeline(req, createWriteStream(path))`. Клієнт обірвав на половині. Що на диску й як виправити?

### Відповіді

1. `b` — щоб писати `a.pipe(b).pipe(c)`.

2. Збирає помилки звідусіль, знищує всі потоки, помічає передчасне закриття, дає проміс і скасування через `signal`.

3. 80 МБ/с. Навіть менше навантаження на мережу: після gzip даних поменшало.

4. `1+4+9` — результат останньої функції стає результатом `pipeline`.

5. Стоїть на паузі й чекає на `drain` від знищеного потоку. Дескриптор відкрито, доки живе процес.

6. Ні: `res` знищено, та й заголовок 200 уже поїхав. Усе, що може не вдатися, перевіряйте до першого байта.

7. Перетворення не викликало `done`; останній потік — `Transform`, якого не читають; джерело не викликало `push(null)`.

8. Темпом `slow`: пауза джерела спільна для всіх.

9. `[ 25, 50, 75, 100 ]` — пропускає той самий `Buffer` без копіювання, тому майже безплатний.

10. Вивід:

   ```text
   AbortError
   { cleaned: true }
   ```

   Скасування знищило потік, а той закрив генератор — спрацював `finally`.

11. Усі пишуть у `target` одночасно, і шматки різних файлів чергуються. Порядок дає лише послідовний `for … await`.

12. Половина файлу з остаточним іменем. Писати в тимчасовий і `rename` після успіху; у `catch` — видалити чернетку.
