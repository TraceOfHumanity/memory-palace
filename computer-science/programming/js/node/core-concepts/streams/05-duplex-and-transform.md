# Duplex і Transform

Посередині конвеєра стоїть те, що водночас приймає й віддає. Якщо ці дві половини живуть окремо — це `Duplex`: телефон, сокет. Якщо друга народжується з першої — `Transform`: архіватор, шифр, розбирач. Різниця в один абзац документації, а наслідків на цілу нотатку: два буфери, два кінці, дві помилки й питання «чому перетворення зависло».

Пов'язані нотатки: [04-piping-and-backpressure.md](04-piping-and-backpressure.md), [07-framing-and-parsing.md](07-framing-and-parsing.md), [08-async-iteration-and-helpers.md](08-async-iteration-and-helpers.md), [08 Мережа нижче HTTP](../08%20Мережа%20нижче%20HTTP.md), [[Потоки Node.js — зміст]].

---

## 1. Два потоки в одному об'єкті

`Duplex` — це `Readable` і `Writable`, що ділять один об'єкт, і майже нічого більше. У нього **два** буфери, **дві** мітки, **два** кінці:

| Половина читання | Половина запису |
|---|---|
| `readableHighWaterMark` | `writableHighWaterMark` |
| `push`, `read`, `data` | `write`, `_write`, `drain` |
| `end` | `finish` |
| `readableObjectMode` | `writableObjectMode` |

Кінець однієї половини не означає кінця другої. Клієнт сказав «я все» (`end()`) і ще читає відповідь — звичайна річ для TCP, і зветься вона напівзакритим з'єднанням. Опція `allowHalfOpen: false` цю свободу забирає: скінчилося читання — закриється й запис.

```js
import { createConnection, createServer } from "node:net";

const log = [];
const server = createServer({ allowHalfOpen: true }, async (socket) => {
  let question = "";
  for await (const chunk of socket.iterator({ destroyOnReturn: false })) question += chunk;
  log.push(`server: client finished asking: ${question}`);
  socket.end(`answer to ${question}`);
});
await new Promise((done) => server.listen(0, done));
const client = createConnection({ port: server.address().port });
client.end("2+2");
client.on("finish", () => log.push("client: my half is closed"));
let answer = "";
for await (const chunk of client) answer += chunk;
log.push(`client: still could read: ${answer}`);
console.log(log.join("\n"));
server.close();
```

```text
client: my half is closed
server: client finished asking: 2+2
client: still could read: answer to 2+2
```

## 2. Навіщо писати власний `Duplex`

Рідко. Переважно — щоб **обгорнути** справжній двобічний канал: сокет, послідовний порт, дочірній процес. Найчастіше досить `Duplex.from({ readable, writable })`: зшити дві готові половини.

```js
import { spawn } from "node:child_process";
import { Duplex, Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const program = (command, ...args) => {
  const child = spawn(command, args, { stdio: ["pipe", "pipe", "inherit"] });
  return Duplex.from({ readable: child.stdout, writable: child.stdin });
};
const result = await pipeline(Readable.from(["pear\n", "apple\n", "pear\n", "fig\n"]), program("sort"), program("uniq", "-c"), async (output) => {
  let text = "";
  for await (const chunk of output) text += chunk;
  return text.trim().split("\n").map((line) => line.trim());
});
console.log(result);
```

```text
[ '1 apple', '1 fig', '2 pear' ]
```

Програми Unix стали ланками нашого конвеєра: `sort` і `uniq` працюють в окремих процесах, протитиск іде крізь труби операційної системи.

## 3. Transform: один шматок усередину, скільки завгодно назовні

Реалізують `_transform(chunk, encoding, done)` і, за потреби, `_flush(done)` — дописати наприкінці.

```js
import { Transform } from "node:stream";

const feed = async (transform, chunks) => {
  for (const chunk of chunks) transform.write(chunk);
  transform.end();
  return transform.toArray();
};
const object = (transform, flush) => new Transform({ objectMode: true, transform, flush });

console.log("one to one: ", await feed(object((x, _, done) => done(null, x * 2)), [1, 2, 3]));
console.log("one to many:", await feed(object(function (x, _, done) { for (let i = 0; i < x; i++) this.push(x); done(); }), [1, 2, 3]));
console.log("filter:     ", await feed(object((x, _, done) => (x % 2 ? done(null, x) : done())), [1, 2, 3]));
const sum = () => {
  let total = 0;
  return object((x, _, done) => ((total += x), done()), (done) => done(null, total));
};
console.log("many to one:", await feed(sum(), [1, 2, 3]));
```

```text
one to one:  [ 2, 4, 6 ]
one to many: [ 1, 2, 2, 3, 3, 3 ]
filter:      [ 1, 3 ]
many to one: [ 6 ]
```

Чотири форми — і всі перетворення складаються з них. `done(null, value)` — скорочення для `push(value); done()`.

## 4. Чому `done` обов'язковий і що він означає

`done()` каже: «із цим шматком я закінчив, давай наступний». Не «я видав результат», а саме «готовий приймати». Із цього випливає все інше:

- **Фільтр** викликає `done()` без значення. Забули — конвеєр стоїть на першому ж відкинутому шматку.
- **Асинхронна робота** — `done` після неї. Порядок збережено: одночасно обробляється один шматок.
- **Паралельна обробка** через звичайний `Transform` неможлива: саме `done` і є межею. Потрібне інше ([08-async-iteration-and-helpers.md](08-async-iteration-and-helpers.md)).

Є й підступне: `done` викликано, але **вихід** не читають. `Transform` притримає виклик `_transform`, доки місце на виході не з'явиться, — і зупиниться вхід. Це правильний протитиск, але виглядає як зависання:

```js
import { once } from "node:events";
import { PassThrough } from "node:stream";

const pass = new PassThrough({ highWaterMark: 10 });
let accepted = 0;
while (pass.write("x")) accepted++;
const drained = await Promise.race([once(pass, "drain").then(() => "drained"), new Promise((done) => setTimeout(done, 50, "stuck"))]);
console.log({ accepted, drained, waitingOutside: pass.readableLength, waitingInside: pass.writableLength });
pass.resume();
await once(pass, "drain");
console.log("somebody reads: drained");
```

```text
{
  accepted: 18,
  drained: 'stuck',
  waitingOutside: 10,
  waitingInside: 10
}
somebody reads: drained
```

Запам'ятайте симптом: «`pipeline` не завершується, помилок немає» — шукайте `Transform`, виходу якого ніхто не читає, або `done`, якого не викликали.

## 5. `_flush` і стан між шматками

Перетворення з пам'яттю — найцікавіші. Між шматками живе хвіст, сума, словник, стан шифру. Три місця, де з ним помиляються:

1. **Забути `_flush`** — останній рядок без `\n`, останню пачку, кінцівку gzip.
2. **Створити стан поза фабрикою** — один на всі потоки: два клієнти змішали хвости.
3. **Дозволити йому рости.** Рядок без кінця від зловмисника — хвіст на гігабайти. Потрібна межа.

```js
import { Transform } from "node:stream";

const splitLines = ({ maxLength = 1000 } = {}) => {
  let tail = "";
  return new Transform({
    readableObjectMode: true,
    construct(done) {
      this.setDefaultEncoding("utf8");
      done();
    },
    decodeStrings: false,
    transform(chunk, _, done) {
      const lines = (tail + chunk).split("\n");
      tail = lines.pop();
      if (tail.length > maxLength) return done(new Error(`line is longer than ${maxLength}`));
      for (const line of lines) this.push(line);
      done();
    },
    flush(done) {
      if (tail) this.push(tail);
      done();
    },
  });
};
const run = async (options, ...chunks) => {
  const lines = splitLines(options);
  for (const chunk of chunks) lines.write(chunk);
  lines.end();
  return lines.toArray().catch((error) => error.message);
};
console.log(await run({}, "one\ntw", "o\nthr", "ee"));
console.log(await run({ maxLength: 10 }, "x".repeat(8), "x".repeat(8)));
```

```text
[ 'one', 'two', 'three' ]
line is longer than 10
```

`readableObjectMode: true` за байтового входу — найпоширеніша форма розбирача: усередину текст, назовні готові рядки. Без цього прапорця сусідні рядки злилися б знову в байти. (Для байтового входу з кирилицею ще потрібен `StringDecoder`: [07-framing-and-parsing.md](07-framing-and-parsing.md).)

## 6. Помилка в перетворенні

`done(error)` знищує потік і випускає `error`. Виняток, кинутий **синхронно** всередині `_transform`, — гірший: він вилітає крізь `write()` до того, хто писав, а не стає подією. Тому ризиковане — у `try`:

```js
transform(line, _, done) {
  let value;
  try {
    value = JSON.parse(line);
  } catch (cause) {
    return done(new Error(`bad line: ${line.slice(0, 50)}`, { cause }));
  }
  done(null, value);
}
```

Чому не `try { done(null, JSON.parse(line)) } catch (e) { done(e) }`? Бо `done` запускає подальший код; якщо впаде **він**, ви викличете `done` удруге — `ERR_MULTIPLE_CALLBACK`.

Інше питання — чи має один поганий рядок валити все. Часто краще: порахувати, записати до окремого файлу й іти далі, а падати, коли поганих більше за певну частку.

## 7. Готові перетворення

| Модуль | Потоки |
|---|---|
| `node:zlib` | `createGzip`, `createGunzip`, `createBrotliCompress`, `createZstdCompress` |
| `node:crypto` | `createCipheriv`, `createDecipheriv`, `createHash`, `createHmac` |
| `node:stream` | `PassThrough` |

`PassThrough` нічого не робить — і цим корисний: точка спостереження (порахувати байти, виміряти час), розгалуження, місце, куди можна писати, поки справжній приймач ще не готовий.

Порядок у ланцюгу має значення: **спершу стиснути, потім шифрувати**. Шифр робить дані випадковими на вигляд, і стискати стане нічого. (Виняток — коли зловмисник може підмішати власний текст поряд із секретом: тоді розмір стисненого видає вміст, і стиснення вимикають.)

```js
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { Readable } from "node:stream";
import { createGunzip, createGzip } from "node:zlib";

const key = randomBytes(32);
const iv = randomBytes(16);
const cipher = () => createCipheriv("aes-256-ctr", key, iv);
const size = async (...steps) => Buffer.concat(await steps.reduce((stream, step) => stream.pipe(step), Readable.from(["some text ".repeat(5000)], { objectMode: false })).toArray());
const right = await size(createGzip(), cipher());
const wrong = await size(cipher(), createGzip());
console.log("gzip then encrypt under 1 kB:", right.length < 1000, "| encrypt then gzip over 50 kB:", wrong.length > 50_000);
const back = Buffer.concat(await Readable.from([right], { objectMode: false }).pipe(createDecipheriv("aes-256-ctr", key, iv)).pipe(createGunzip()).toArray());
console.log("restored:", back.length, back.subarray(0, 9).toString());
```

```text
gzip then encrypt under 1 kB: true | encrypt then gzip over 50 kB: true
restored: 50000 some text
```

## 8. Зібрати кілька в один: `compose`

Ланцюг із трьох кроків хочеться назвати одним іменем і вживати як одну ланку. `stream.compose(a, b, c)` повертає `Duplex`: пишете в нього — потрапляє в `a`, читаєте — з `c`. Помилка всередині стане помилкою складеного.

```js
import { Readable, compose } from "node:stream";

const words = async function* (source) {
  for await (const chunk of source) yield* String(chunk).split(" ");
};
const long = async function* (source) {
  for await (const word of source) if (word.length > 4) yield word;
};
const upper = async function* (source) {
  for await (const word of source) yield word.toUpperCase();
};
const longWords = () => compose(words, long, upper);
console.log(await Readable.from(["a stream flows", "under the bridge"]).pipe(longWords()).toArray());
```

```text
[ 'STREAM', 'FLOWS', 'UNDER', 'BRIDGE' ]
```

## 9. Пастка: `for await` закриває обидві половини

У першому розділі сервер читав запитання через `socket.iterator({ destroyOnReturn: false })`, а не просто `for await (… of socket)`. Чому? Бо ітератор, закінчивши, **знищує весь об'єкт** — а разом із читанням і запис, якого ще не було.

```js
import { once } from "node:events";
import { createConnection, createServer } from "node:net";

const ask = async (read) => {
  const server = createServer({ allowHalfOpen: true }, async (socket) => {
    for await (const _ of read(socket));
    if (!socket.destroyed) socket.end("answer");
  });
  server.listen(0);
  await once(server, "listening");
  const client = createConnection({ port: server.address().port });
  client.end("question");
  const answer = (await client.toArray()).join("");
  server.close();
  return answer || "nothing";
};
console.log("for await of socket:    ", await ask((socket) => socket));
console.log("destroyOnReturn: false: ", await ask((socket) => socket.iterator({ destroyOnReturn: false })));
```

```text
for await of socket:     nothing
destroyOnReturn: false:  answer
```

Для файлу ця поведінка бажана: прочитали — закрили. Для двобічного каналу — ні. Із HTTP такої біди немає: там `request` і `response` — **різні** об'єкти, хоча сокет під ними один.

## 10. Дві мітки й вибір режиму

Половини Transform налаштовують окремо, і це має сенс, бо одиниці різні: на вході байти, на виході об'єкти.

```js
new Transform({
  writableHighWaterMark: 256 * 1024,
  readableObjectMode: true,
  readableHighWaterMark: 100,
  transform,
});
```

Як міркувати про вихідну мітку: скільки готових результатів готові тримати, поки приймач зайнятий? Розбирач, що з одного шматка робить тисячу рядків, перевищить будь-яку мітку — **усередині одного** `_transform` його ніхто не спинить. Протитиск діє між викликами. Тому справжня стеля пам'яті — не мітка, а «найбільше, що може народитися з одного шматка». Якщо це багато (розпакування «бомби»: кілобайт стає гігабайтом), перетворення треба писати генератором: кожен `yield` чекає на споживача.

```js
import { Readable, Transform, Writable, compose } from "node:stream";
import { pipeline } from "node:stream/promises";

const run = async (makeExpand) => {
  let made = 0;
  let taken = 0;
  let ahead = 0;
  const slow = new Writable({
    objectMode: true,
    write(x, _, done) {
      taken++;
      ahead = Math.max(ahead, made - taken);
      setImmediate(done);
    },
  });
  await pipeline(Readable.from([1000]), makeExpand(() => made++), slow);
  return ahead;
};
const asTransform = (count) =>
  new Transform({
    objectMode: true,
    transform(n, _, done) {
      for (let i = 0; i < n; i++) this.push(count());
      done();
    },
  });
const asGenerator = (count) =>
  async function* (source) {
    for await (const n of source) for (let i = 0; i < n; i++) yield count();
  };
console.log("Transform ran ahead by about 1000:", (await run(asTransform)) > 900);
console.log("generator ran ahead by under 50:  ", (await run(asGenerator)) < 50);
```

```text
Transform ran ahead by about 1000: true
generator ran ahead by under 50:   true
```

## Ключовий приклад: замінити слово в потоці

Замінити кожне `cat` на `dog`. Підступ: слово може лягти на межу шматків — `ca` + `t`.

**Спосіб 1 — `replaceAll` у кожному шматку.** Межу пропустить.

**Спосіб 2 — тримати хвіст** довжиною `слово − 1`: коротший не може містити цілого збігу, довший не потрібен.

**Спосіб 3 — по рядках**, якщо формат рядковий: межа рядка природна, а слово через неї не переходить.

```js
import { Transform } from "node:stream";

const naive = () => new Transform({ transform: (chunk, _, done) => done(null, String(chunk).replaceAll("cat", "dog")) });
const replace = (from, to) => {
  let tail = "";
  return new Transform({
    transform(chunk, _, done) {
      const parts = (tail + chunk).split(from);
      const last = parts.pop();
      const keep = Math.min(from.length - 1, last.length);
      tail = last.slice(last.length - keep);
      done(null, [...parts, last.slice(0, last.length - keep)].join(to));
    },
    flush(done) {
      done(null, tail);
    },
  });
};
const run = async (transform, text, size) => {
  for (let i = 0; i < text.length; i += size) transform.write(text.slice(i, i + size));
  transform.end();
  return Buffer.concat(await transform.toArray()).toString();
};
const text = "cat, concatenate, caca-cat!";
console.log(await run(naive(), text, 4));
const results = new Set();
for (let size = 1; size <= text.length; size++) results.add(await run(replace("cat", "dog"), text, size));
console.log([...results], results.size === 1 && [...results][0] === text.replaceAll("cat", "dog"));
```

```text
dog, condogenate, caca-cat!
[ 'dog, condogenate, caca-dog!' ] true
```

Останній рядок — найважливіший **спосіб перевірки** потокового коду: пропустити той самий вхід шматками **кожного** розміру й вимагати однакового результату.

**Урок:** потокове перетворення правильне, якщо результат не залежить від того, де порізали.

## Кілька способів зрозуміти

- **Duplex — двосмугова дорога**, Transform — об'їзд через автомийку: заїхав брудний, виїхав чистий, той самий.
- **Перекладач-синхроніст** — Transform зі станом: мусить притримати початок речення, доки не почує дієслова, і договорити, коли промовець замовк (`flush`).
- **Функція над послідовністю.** Transform — це `map`, `filter`, `flatMap`, `reduce`, розтягнуті в часі.

## Передбачте

1. `done(null, null)`.

*Міркування:* `null` — кінець читання. Об'єктний потік не може передати `null` як значення.

2. `push` після `push(null)`.

*Міркування:* `ERR_STREAM_PUSH_AFTER_EOF`.

3. Gzip зробив із 64 КіБ шматок на 200 байтів. Хто тепер повільний?

*Міркування:* за байтами приймач отримує в 300 разів менше: вузьке місце — процесор у gzip.

4. `Transform`, що збирає **все** й віддає в `flush`.

*Міркування:* законно (сортування, підсумок), але потоковість утрачено: пам'ять знову = дані.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Фільтр без `done()` | зависання | `done()` завжди |
| Хвіст без `flush` | утрачено останнє | `flush` |
| Спільний стан | змішані клієнти | фабрика |
| `done` двічі | `ERR_MULTIPLE_CALLBACK` | `return done(…)` |
| Один `Transform` двом конвеєрам | `write after end` | новий щоразу |

## Шпаргалка

- Duplex: два буфери, два кінці. Transform: вхід → вихід.
- `done()` = «готовий до наступного».
- `readableObjectMode` для розбирачів.
- Перевірка: усі розміри шматка → один результат.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Наведіть по прикладу `Duplex` і `Transform` і поясніть різницю одним реченням.

**2.** Скільки буферів у `Transform`?

**3.** Що виведе?

```js
import { Transform } from "node:stream";

const pairs = new Transform({
  objectMode: true,
  transform(x, _, done) {
    if (this.held === undefined) this.held = x;
    else {
      this.push([this.held, x]);
      this.held = undefined;
    }
    done();
  },
  flush(done) {
    done(null, this.held === undefined ? undefined : [this.held]);
  },
});
for (const x of [1, 2, 3, 4, 5]) pairs.write(x);
pairs.end();
console.log(await pairs.toArray());
```

**4.** Навіщо `PassThrough`, якщо він нічого не робить?

### Рівень 2. Розуміння

**5.** Чому фільтр, що забув `done()` для відкинутих, працює на тестах, де нічого не відкидають?

**6.** Чому шифрують після стиснення, а не навпаки?

**7.** `throw` усередині `_transform` — куди потрапить помилка?

```js
import { Transform } from "node:stream";

const bad = new Transform({ transform() { throw new Error("oops"); } });
bad.on("error", (error) => console.log("event:", error.message));
try {
  bad.write("x");
} catch (error) {
  console.log("thrown at the writer:", error.message);
}
```

**8.** Чому один екземпляр `Transform` не можна вжити у двох послідовних `pipeline`?

### Рівень 3. Застосування

**9.** Напишіть перетворення, що пропускає не більш як `limit` байтів, а далі падає.

```js
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

const atMost = (limit) => {
  let bytes = 0;
  return new Transform({
    transform(chunk, _, done) {
      bytes += chunk.length;
      done(bytes > limit ? Object.assign(new Error(`more than ${limit} bytes`), { code: "TOO_LARGE" }) : null, chunk);
    },
  });
};
const size = async (stream) => Buffer.concat(await Array.fromAsync(stream)).length;
const source = (n) => Readable.from(Array.from({ length: n }, () => Buffer.alloc(100)));
console.log(await pipeline(source(3), atMost(500), size));
console.log(await pipeline(source(9), atMost(500), size).catch((error) => error.code));
```

**10.** Зробіть `throttle(bytesPerSecond)`.

```js
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

const throttle = (bytesPerSecond) => {
  const start = performance.now();
  let bytes = 0;
  return new Transform({
    transform(chunk, _, done) {
      bytes += chunk.length;
      const due = start + (bytes / bytesPerSecond) * 1000;
      setTimeout(done, Math.max(0, due - performance.now()), null, chunk);
    },
  });
};
const start = performance.now();
await pipeline(Readable.from(Array.from({ length: 10 }, () => Buffer.alloc(1000))), throttle(50_000), async (source) => {
  for await (const _ of source);
});
const ms = performance.now() - start;
console.log("10 kB at 50 kB/s took about 200 ms:", ms > 190 && ms < 300);
```

**11.** Чому розпакування `gzip` від користувача без межі небезпечне, хоча вхід обмежено 1 МБ?

### Відповіді

1. Сокет і gzip: у `Duplex` прочитане не залежить від записаного, у `Transform` — зроблене з нього.

2. Два: на вхід і на вихід, кожен зі своєю міткою. Тому ланка додає до пам'яті конвеєра обидва.

3. `[ [ 1, 2 ], [ 3, 4 ], [ 5 ] ]` — без `flush` п'ятірка зникла б.

4. Виміряти, розгалузити, дати місце, куди писати, поки приймач не готовий, і перетворити «пишуть» на «читають».

5. `done` викликається лише на гілці «пропустити». Перший відкинутий шматок зупинить конвеєр назавжди, без помилки.

6. Стиснення живе з повторів, а шифр їх прибирає. Виняток — коли розмір стисненого може видати секрет.

7. `thrown at the writer: oops` — до того, хто писав, а не в подію. Тому `try/catch` і `done(error)`.

8. Після першого він закінчений і знищений. Тримайте фабрику — функцію, що створює новий.

9. Вивід:

   ```text
   300
   TOO_LARGE
   ```

   Рахує **до** передавання далі, тож зайве не пройде. Потрібне для кожного завантаження від користувача.

10. `10 kB at 50 kB/s took about 200 ms: true` — рахує від спільного початку, а не «пауза на шматок», тому похибки таймера не накопичуються. Протитиск зробить решту: джерело сповільниться саме.

11. Мегабайт стисненого може стати гігабайтом. Межу ставлять **після** розпакування: `pipeline(req, createGunzip(), atMost(limit), …)`.
