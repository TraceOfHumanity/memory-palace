# Readable: джерело

`stream.on("data", …)` — і дані потекли. `stream.pause()` — і спинилися, хоч не одразу. `stream.read()` — іноді шматок, іноді `null`, який **не** означає кінця. Поведінка здається примхливою, доки не побачиш, що всередині: один масив-буфер, одна мітка рівня й кілька прапорців. Побудуємо цю картину — і всі режими стануть її наслідками.

Пов'язані нотатки: [01-streams-overview.md](01-streams-overview.md), [03-writable-streams.md](03-writable-streams.md), [08-async-iteration-and-helpers.md](08-async-iteration-and-helpers.md), [10-build-your-own-streams.md](10-build-your-own-streams.md), [[Потоки Node.js — зміст]].

---

## 1. Дві сторони одного буфера

У кожному `Readable` є черга шматків. З одного боку її **наповнює** реалізація, з другого — **спорожнює** споживач.

```text
_read(size)  ──►  push(chunk)  ──►  [ c1 | c2 | c3 ]  ──►  read() / "data" / for await
  «дай ще»         «ось»                буфер                  «беру»
```

Працює це так:

1. Споживач захотів даних.
2. Потік бачить, що в буфері менше за `highWaterMark`, і викликає `_read()` — «добудь ще».
3. Реалізація добуває (з диска, мережі, пам'яті) і кладе через `this.push(chunk)`.
4. `push` повертає `false`, коли буфер досяг мітки, — «поки досить». Потік не викличе `_read`, доки місця не стане.
5. `this.push(null)` — «більше не буде».

Ключове: **`_read` викликає потік, а не ви**. Ви описуєте, як добути, а коли — вирішує він. Це і є протитиск на боці джерела: немає попиту — немає роботи.

```js
import { Readable } from "node:stream";

const log = [];
let next = 1;
const numbers = new Readable({
  highWaterMark: 6,
  read() {
    log.push(`read called, buffered ${this.readableLength}`);
    const more = this.push(`n${next++};`);
    if (!more) log.push("push said: enough");
    if (next > 5) this.push(null);
  },
});
numbers.read(0);
await null;
await null;
await new Promise(setImmediate);
console.log(log.join("\n"));
console.log("nobody reads, so buffered:", numbers.readableLength, "bytes");
```

```text
read called, buffered 0
read called, buffered 3
push said: enough
nobody reads, so buffered: 6 bytes
```

Ніхто нічого не спожив, а потік добув рівно два шматки — до мітки — і зупинився. Якби джерелом був файл на терабайт, сталося б те саме.

## 2. `highWaterMark`: мітка, а не стіна

| Де | Типово |
|---|---|
| байтовий потік | 64 КіБ |
| `fs.createReadStream` | 64 КіБ |
| об'єктний режим | 16 **об'єктів** |

Про мітку варто знати три речі.

**Її можна перевищити.** `push` приймає все; `false` — прохання, а не відмова. Джерело, що не зважає, заб'є пам'ять.

**Для файлу вона ж — розмір шматка.** `createReadStream` просить у системи рівно стільки за раз. Це збіг двох ролей, а не загальне правило: сокет віддає скільки прийшло.

**Більше — не завжди швидше.** Удвічі більший шматок — удвічі менше звертань до системи, але після певної межі ця частка вже мізерна, а пам'ять і затримка ростуть. Вимірювання — в [11-stream-performance.md](11-stream-performance.md).

## 3. Три стани: чому `null`, `true`, `false`

Буфер може спорожнюватися двома способами. Потік пам'ятає, яким саме, у `readableFlowing`:

| Значення | Стан | Хто керує |
|---|---|---|
| `null` | споживача ще немає | ніхто: дані чекають |
| `true` | тече (flowing) | потік: віддає щойно з'явиться |
| `false` | спинено (paused) | ви: через `read()` |

Навіщо третій, `null`? Щоб дані **не пропали**. Якби новий потік одразу тік, то шматки, що прийшли до вашого `.on("data")`, нікому було б отримати. `null` означає «ще не вирішено — тримай».

Переходи:

- `.on("data")`, `.resume()`, `.pipe()` → тече;
- `.pause()`, `.on("readable")` → спинено;
- зняти слухача `data` **не** спиняє потік: він тектиме далі, викидаючи дані.

```js
import { Readable } from "node:stream";

const make = () => Readable.from(["a", "b", "c"]);
const tick = () => new Promise(setImmediate);

const stream = make();
const states = [stream.readableFlowing];
const keep = () => {};
stream.on("data", keep);
states.push(stream.readableFlowing);
stream.pause();
states.push(stream.readableFlowing);
console.log(states);

const lossy = make();
lossy.resume();
await tick();
const got = [];
lossy.on("data", (chunk) => got.push(chunk));
await tick();
console.log("listener added after resume():", got);

const safe = make();
await tick();
for await (const chunk of safe) got.push(chunk);
console.log("listener added later, no resume:", got);
```

```text
[ null, true, false ]
listener added after resume(): []
listener added later, no resume: [ 'a', 'b', 'c' ]
```

`resume()` без слухача — це «злити в каналізацію». Часом саме це й потрібно: щоб прочитати тіло відповіді HTTP, яке вас не цікавить, і звільнити з'єднання.

## 4. Режим течії та `pause()`

`data` — найпростіше й найпідступніше. Потік віддає так швидко, як може, і **не чекає** на ваш обробник, якщо той асинхронний:

```js
import { Readable } from "node:stream";
import { setTimeout as sleep } from "node:timers/promises";

const run = async (name, attach) => {
  let active = 0;
  let peak = 0;
  const work = async () => {
    peak = Math.max(peak, ++active);
    await sleep(5);
    active--;
  };
  await attach(Readable.from(Array.from({ length: 50 }, (_, i) => i)), work);
  console.log(name.padEnd(15), "at once:", peak);
};
await run("async on data", (stream, work) => new Promise((done) => stream.on("data", async () => await work()).on("end", () => setTimeout(done, 50))));
await run("pause and resume", (stream, work) =>
  new Promise((done) => {
    stream.on("data", async () => {
      stream.pause();
      await work();
      stream.resume();
    });
    stream.on("end", done);
  }),
);
await run("for await", async (stream, work) => {
  for await (const _ of stream) await work();
});
```

```text
async on data   at once: 50
pause and resume at once: 1
for await       at once: 1
```

`async` в обробнику `data` нічого не сповільнює: `EventEmitter` не дивиться на повернений проміс. П'ятдесят робіт стартували водночас; для мільйона рядків це мільйон запитів до бази одразу. Ще й `end` прийде раніше, ніж роботи закінчаться.

`pause()` допомагає, але з дрібницею: те, що вже читається з диска, однаково доїде в буфер. Спиняється **видача**, а не миттєво джерело.

## 5. Режим на вимогу: `readable` і `read()`

Тут ви кажете, **коли** і **скільки**. `read()` повертає все, що в буфері; `read(n)` — рівно `n` байтів або `null`, якщо стільки ще немає.

`null` — найбільше джерело непорозумінь. Він означає «**зараз** немає», а не «кінець». Кінець — подія `end`.

Навіщо цей режим, якщо є `for await`? Заради `read(n)`: двійкові формати, де спершу чотири байти довжини, а потім рівно стільки даних.

```js
import { Readable } from "node:stream";

const frame = (text) => {
  const body = Buffer.from(text);
  const head = Buffer.alloc(4);
  head.writeUInt32BE(body.length);
  return Buffer.concat([head, body]);
};
const wire = Buffer.concat([frame("hello"), frame("потік"), frame("")]);
const pieces = Array.from({ length: Math.ceil(wire.length / 3) }, (_, i) => wire.subarray(i * 3, i * 3 + 3));
const stream = new Readable({ read() {} });
const messages = [];
let size = null;
stream.on("readable", () => {
  while (true) {
    if (size === null) {
      const head = stream.read(4);
      if (!head) return;
      size = head.readUInt32BE();
    }
    const body = size === 0 ? Buffer.alloc(0) : stream.read(size);
    if (!body) return;
    messages.push(body.toString());
    size = null;
  }
});
for (const piece of pieces) {
  stream.push(piece);
  await new Promise(setImmediate);
}
stream.push(null);
console.log("pieces of 3 bytes:", pieces.length, "→", messages);
```

```text
pieces of 3 bytes: 9 → [ 'hello', 'потік', '' ]
```

Дані приходили трійками байтів, що різали і довжину, і літери, — а `read(n)` склав усе сам. Тримати хвости вручну не довелося.

Правило режиму: у слухачі `readable` **читайте в циклі до `null`**. Прочитали раз і вийшли — подія може більше не прийти, і потік зависне.

## 6. Текст: `setEncoding`

Шматок — це байти, і межа між ними проходить де завгодно, зокрема посеред літери:

```js
import { Readable } from "node:stream";

const bytes = Buffer.from("їжак");
const halves = () => Readable.from([bytes.subarray(0, 3), bytes.subarray(3)], { objectMode: false });
let naive = "";
for await (const chunk of halves()) naive += chunk.toString();
console.log("toString:   ", naive);
let right = "";
for await (const chunk of halves().setEncoding("utf8")) right += chunk;
console.log("setEncoding:", right);
```

```text
toString:    ї��ак
setEncoding: їжак
```

Кирилична літера — два байти; межа потрапила між ними, і кожна половина стала знаком заміни `�`. Дані зіпсовано безповоротно, а на коротких тестах цього не видно: там усе в одному шматку.

`setEncoding("utf8")` ставить усередину `StringDecoder`: незавершений хвіст він притримує до наступного шматка. Викликайте **до** читання. Не ставте, якщо передаєте байти далі (файл, gzip): зайве перекодування ще й зламає двійкове.

## 7. Звідки взяти `Readable`

**Із готового:** `fs.createReadStream`, запит на сервері, `child.stdout`, `process.stdin`.

**З ітерованого:** `Readable.from(iterable)` — масив, генератор, асинхронний генератор. Типово в об'єктному режимі. Найчастіше це найкраща відповідь: генератор і так видає на вимогу.

```js
import { Readable } from "node:stream";

const log = [];
const pages = async function* () {
  try {
    for (let page = 1; page <= 100; page++) {
      log.push(`request page ${page}`);
      yield* [`${page}a`, `${page}b`];
    }
  } finally {
    log.push("cleanup");
  }
};
const items = [];
for await (const item of Readable.from(pages(), { highWaterMark: 1 })) {
  items.push(item);
  if (items.length === 3) break;
}
console.log(items, log);
```

```text
[ '1a', '1b', '2a' ] [ 'request page 1', 'request page 2', 'cleanup' ]
```

Сто сторінок не завантажено: лише стільки, скільки спитали (та одна про запас). А `break` дійшов аж до `finally` у генераторі — там закривають з'єднання.

Рядок для `Readable.from("text")` — виняток: він стане **одним** шматком, а не потоком літер.

**Клас або опції** з `read()` — коли джерело подієве чи низькорівневе. Повний вигляд:

```js
import { open, rm, writeFile } from "node:fs/promises";
import { Readable } from "node:stream";

class FileReader extends Readable {
  #handle;
  #path;
  #position = 0;
  constructor(path, options) {
    super(options);
    this.#path = path;
  }
  async _construct(done) {
    try {
      this.#handle = await open(this.#path);
      done();
    } catch (error) {
      done(error);
    }
  }
  async _read(size) {
    try {
      const { bytesRead, buffer } = await this.#handle.read(Buffer.alloc(size), 0, size, this.#position);
      this.#position += bytesRead;
      this.push(bytesRead ? buffer.subarray(0, bytesRead) : null);
    } catch (error) {
      this.destroy(error);
    }
  }
  async _destroy(error, done) {
    await this.#handle?.close();
    done(error);
  }
}
await writeFile("data.txt", "0123456789");
for await (const chunk of new FileReader("data.txt", { highWaterMark: 4 })) console.log(String(chunk));
await rm("data.txt");
await new FileReader("none.txt").toArray().catch((error) => console.log(error.code));
```

```text
0123
4567
89
ENOENT
```

Чотири обов'язки джерела: відкрити (`_construct`), добути один раз на виклик (`_read`), повідомити про помилку (`destroy(error)`), звільнити ресурс **за будь-якого кінця** (`_destroy`).

## 8. Подієве джерело

А якщо джерело штовхає саме — датчик, веб-сокет, стара бібліотека — і не питає? Тоді `_read` нічого не добуває, а лише знімає паузу:

```js
const fromEvents = (sensor) =>
  new Readable({
    objectMode: true,
    construct(done) {
      sensor.on("value", (value) => {
        if (!this.push(value)) sensor.stop();
      });
      sensor.once("end", () => this.push(null));
      done();
    },
    read() {
      sensor.start();
    },
    destroy(error, done) {
      sensor.close();
      done(error);
    },
  });
```

Якщо джерело **не вміє** спинятися (курс валют, рух миші), протитиск неможливий, і вибір інший: викидати старе, викидати нове, злити кілька в одне або впасти з помилкою. Це рішення предметної області, і прийняти його мусите ви: потік без `stop()` просто накопичуватиме.

## 9. Порядок кінця

```js
import { Readable } from "node:stream";

const log = [];
const stream = new Readable({ read() {} });
for (const name of ["end", "close"]) stream.on(name, () => log.push(name));
stream.push("x");
stream.push(null);
await new Promise(setImmediate);
log.push(`nobody read yet, ended: ${stream.readableEnded}`);
stream.on("data", () => log.push("data"));
await new Promise(setImmediate);
log.push(`ended: ${stream.readableEnded}, destroyed: ${stream.destroyed}`);
console.log(log.join("\n"));
```

```text
nobody read yet, ended: false
data
end
close
ended: true, destroyed: true
```

`push(null)` — ще не `end`. Подія `end` означає «споживач забрав **усе**». Потік, якого ніхто не читає, не закінчиться ніколи — і ніколи не закриє файл. Забутий непрочитаний потік — звичайна причина витоку дескрипторів.

## 10. Коли саме приходять події

Події потоку майже ніколи не випускаються посеред вашого рядка. `push` кладе шматок, а сповіщення ставить у чергу `process.nextTick`. Причина — передбачуваність: якби `data` приходила синхронно просто з `new Readable()`, слухача ще не було б.

```js
import { Readable } from "node:stream";

const log = [];
const stream = new Readable({ read() {} });
stream.on("readable", () => log.push(`readable, buffered ${stream.readableLength}`));
stream.push("a");
log.push("after first push");
stream.push("b");
log.push("after second push");
setImmediate(() => {
  log.push("immediate");
  console.log(log.join("\n"));
});
```

```text
after first push
after second push
readable, buffered 2
immediate
```

Два `push` дали **одну** подію: потік помітив, що сповіщення вже заплановано. Звідси правило «у `readable` читати до `null`»: подія каже «щось змінилося», а не «ось один шматок».

Кілька інших тонкощів того самого механізму:

- `read(0)` нічого не бере, лише підштовхує `_read` — так можна розігріти буфер.
- `push()` у відповідь на `_read` може прийти будь-коли пізніше; до того другого `_read` не буде.
- `readable.readableDidRead` відповідає на питання «чи хтось уже брав»: якщо так, віддавати потік комусь іншому пізно.
- `unshift(chunk)` кладе **назад, на початок**: узяли зайве, розбираючи заголовок, — поверніть, і наступний споживач почне з нього.

```js
import { once } from "node:events";
import { Readable } from "node:stream";

const take = async (stream) => {
  while (true) {
    const chunk = stream.read();
    if (chunk !== null || stream.readableEnded) return chunk;
    await Promise.race([once(stream, "readable"), once(stream, "end")]);
  }
};
const readHeader = async (stream) => {
  let seen = Buffer.alloc(0);
  while (true) {
    const chunk = await take(stream);
    if (chunk === null) throw new Error("the stream ended inside the header");
    seen = Buffer.concat([seen, chunk]);
    const at = seen.indexOf("\n\n");
    if (at < 0) continue;
    stream.unshift(seen.subarray(at + 2));
    return seen.subarray(0, at).toString();
  }
};
const stream = Readable.from(["type: te", "xt\n\nbody st", "arts here"].map((part) => Buffer.from(part)), { objectMode: false });
console.log(await readHeader(stream));
let body = "";
for await (const chunk of stream) body += chunk;
console.log(body);
```

```text
type: text
body starts here
```

Зверніть увагу на `take`: він чекає **або** на `readable`, **або** на `end`. Чекали б лише на перше — обірваний заголовок підвісив би програму.

Так роблять сервери протоколів: один код читає заголовок, другий — тіло, і жоден байт між ними не губиться.

## 11. Чий це `Buffer`

Шматок, що прийшов, — це **посилання** на ділянку пам'яті, і в нього можуть бути інші власники. Два наслідки.

`chunk.subarray(0, 10)` не копіює: десять байтів тримають у пам'яті весь шматок на 64 КіБ. Складаєте в `Map` мільйон коротких ключів — тримаєте мільйон шматків. Копію робить `Buffer.from(chunk.subarray(0, 10))`.

Змінювати шматок «на місці» небезпечно: другий слухач або друга труба побачить змінене. Можна лише тоді, коли ви — єдиний споживач і знаєте про це.

## Ключовий приклад: сума чисел, розрізаних шматками

У файлі мільйон чисел через пропуск. Порахувати суму.

**Спосіб 1 — наївний.** `chunk.toString().split(" ").map(Number)`. Число `123` на межі стане `12` і `3`.

**Спосіб 2 — тримати хвіст.** Остання частина кожного шматка може бути неповною: віднімаємо її й додаємо до наступного.

**Спосіб 3 — накопичувати цифри.** Іти байтами: цифра — `value = value * 10 + digit`, пропуск — додати до суми. Хвіст — це просто `value`, що живе між шматками. Жодного рядка не створено.

```js
import { createReadStream } from "node:fs";
import { rm, writeFile } from "node:fs/promises";

const numbers = Array.from({ length: 20_000 }, (_, i) => i);
await writeFile("numbers.txt", numbers.join(" "));
const expected = numbers.reduce((a, b) => a + b);
const open = () => createReadStream("numbers.txt", { highWaterMark: 1000 });

let naive = 0;
for await (const chunk of open()) naive += String(chunk).split(" ").map(Number).reduce((a, b) => a + b);

let withTail = 0;
let tail = "";
for await (const chunk of open().setEncoding("utf8")) {
  const parts = (tail + chunk).split(" ");
  tail = parts.pop();
  for (const part of parts) withTail += Number(part);
}
withTail += Number(tail);

let byDigits = 0;
let value = 0;
for await (const chunk of open()) {
  for (const byte of chunk) {
    if (byte === 32) {
      byDigits += value;
      value = 0;
    } else value = value * 10 + byte - 48;
  }
}
byDigits += value;
console.log({ naive: naive === expected, withTail: withTail === expected, byDigits: byDigits === expected });
await rm("numbers.txt");
```

```text
{ naive: false, withTail: true, byDigits: true }
```

**Урок:** шматок — випадковий відрізок. Усе, що має форму (число, рядок, літера), треба **скласти** самому, і для цього між шматками щось мусить жити: хвіст або стан. І не забути останнє — після циклу.

## Кілька способів зрозуміти

- **Кавомат.** Горнятко під краном — буфер. Натиснули (`read`) — млинок запрацював (`_read`). Горнятко повне — млинок стоїть, скільки б зерен не було.
- **Газетний кіоск і поштова скринька.** `data` — листоноша кидає газети під двері, вдома ви чи ні. `readable` — скринька: прапорець піднято, забирайте, коли схочете.
- **Генератор із запасом.** `for await` над потоком — той самий генератор, лише з кількома наперед приготованими значеннями.

## Передбачте

1. Додали і `data`, і `readable`. Хто перемагає?

*Міркування:* `readable`: потік не тече, `data` приходить лише на ваш `read()`.

2. `_read` нічого не поклав і не викличе `push` згодом.

*Міркування:* потік зависне: він чекає на обіцяне й нового `_read` не дасть.

3. `push("")` у байтовому режимі.

*Міркування:* порожній шматок не потрапляє до споживача, але рахується як «відповідь на `_read`». Кінець — лише `null`.

4. Два слухачі `data` на одному потоці.

*Міркування:* обидва отримають кожен шматок — той самий `Buffer`. Змінив один — побачить другий.

5. Два цикли `for await` на одному потоці.

*Міркування:* поділять шматки між собою або другий отримає помилку: потік — не масив.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `on("data", async …)` | усе водночас, `end` зарано | `for await` |
| `read()` один раз у `readable` | зависання | цикл до `null` |
| `null` = кінець | обірвані дані | подія `end` |
| `chunk.toString()` | побиті літери | `setEncoding` |
| `push` у циклі без перевірки | пам'ять | один шматок на `_read` |
| Не дочитати й забути | відкритий файл | `destroy()` |

## Шпаргалка

- `_read` викликає потік; `push(chunk)`, `push(null)`.
- `readableFlowing`: `null` чекає, `true` тече, `false` на вимогу.
- `read(n)` — рівно `n` або `null` («ще ні»).
- Генератор → `Readable.from`.
- `end` — коли **прочитали**, а не коли закінчилося.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що покаже `readableFlowing` одразу після створення, після `on("data")`, після `pause()`?

**2.** Що означає `null` із `read()`, а що — `push(null)`?

**3.** Скільки шматків?

```js
import { Readable } from "node:stream";

console.log((await Readable.from("hello").toArray()).length, (await Readable.from(["h", "e"]).toArray()).length, (await Readable.from([..."hello"]).toArray()).length);
```

**4.** Чому `highWaterMark: 16` в об'єктному режимі не означає «16 байтів»?

### Рівень 2. Поведінка

**5.** Що виведе?

```js
import { Readable } from "node:stream";

const stream = new Readable({ read() {} });
stream.push("abcdef");
console.log(String(stream.read(2)), String(stream.read(10)), String(stream.read()));
```

**6.** Чому останні байти все ж виходять, хоча їх менше, ніж просили?

```js
import { Readable } from "node:stream";

const stream = new Readable({ read() {} });
stream.push("abc");
console.log(stream.read(10));
stream.push(null);
console.log(String(stream.read(10)));
```

**7.** Чи прийде `end`, якщо файл відкрили, але не читали?

**8.** Зняли слухача `data` через `off`. Що буде з даними?

```js
import { Readable } from "node:stream";

const stream = Readable.from(["a", "b", "c", "d"]);
const got = [];
const take = (chunk) => {
  got.push(chunk);
  stream.off("data", take);
};
stream.on("data", take);
await new Promise(setImmediate);
await new Promise(setImmediate);
console.log(got, stream.readableFlowing, stream.readableEnded);
```

### Рівень 3. Застосування

**9.** Напишіть джерело, що видає `n` випадкових байтів, не тримаючи їх усіх.

```js
import { randomBytes } from "node:crypto";
import { Readable } from "node:stream";

const random = (total) => {
  let left = total;
  return new Readable({
    read(size) {
      const count = Math.min(size, left);
      left -= count;
      this.push(count ? randomBytes(count) : null);
    },
  });
};
let bytes = 0;
let largest = 0;
for await (const chunk of random(1_000_000)) {
  bytes += chunk.length;
  largest = Math.max(largest, chunk.length);
}
console.log(bytes, largest);
```

**10.** Колега пише `stream.on("data", async (row) => { await db.insert(row) })` і дивується, що база відмовляє з «too many connections». Поясніть і виправте.

**11.** Зробіть `peek(stream)`, що показує перший шматок, не забираючи його.

```js
import { once } from "node:events";
import { Readable } from "node:stream";

const peek = async (stream) => {
  while (true) {
    const chunk = stream.read();
    if (chunk !== null) {
      stream.unshift(chunk);
      return chunk;
    }
    if (stream.readableEnded) return null;
    await Promise.race([once(stream, "readable"), once(stream, "end")]);
  }
};
const stream = Readable.from(["first", "second"]);
console.log(await peek(stream), await stream.toArray());
console.log(await peek(Readable.from([])));
```

### Відповіді

1. `null`, `true`, `false`: споживача ще немає → тече → явно спинено.

2. `read()` → «зараз стільки немає»; `push(null)` → «більше не буде». Однакове значення, протилежні боки буфера.

3. `1 2 5` — рядок — виняток: один шматок; масив — по елементу.

4. Об'єкт не має розміру в байтах, тому рахують штуки. Шістнадцять об'єктів по мегабайту — 16 МБ у буфері, хоча мітка «мала».

5. `ab null cdef` — два є; десяти немає → `null`, і нічого не втрачено; `read()` без числа забрав решту.

6. Вивід:

   ```text
   null
   abc
   ```

   Поки кінця не видно, може надійти ще; після `push(null)` чекати нема чого, і віддають, що лишилося. Тому після `read(n)` перевіряйте довжину.

7. Ні. `end` настає, коли **спожито** все. Непотрібний потік закривають через `destroy()`, а тіло відповіді HTTP — зливають `resume()`.

8. `[ 'a' ] true true` — потік тече далі й викидає решту. Потрібна була пауза — кличте `pause()`.

9. `1000000 65536` — `size` — підказка від потоку, скільки йому бракує; тримаємо її — шматки не більші за мітку.

10. `data` не чекає на проміс: усі вставки стартують одразу. `for await (const row of stream) await db.insert(row)`, а для швидкості — пачки ([03-writable-streams.md](03-writable-streams.md)) чи обмежена паралельність ([08-async-iteration-and-helpers.md](08-async-iteration-and-helpers.md)).

11. Вивід:

   ```text
   first [ 'first', 'second' ]
   null
   ```

   `unshift` повертає взяте на початок, а чекання ще й на `end` рятує від зависання на порожньому потоці. Так визначають вид файлу за першими байтами, не втративши їх.
