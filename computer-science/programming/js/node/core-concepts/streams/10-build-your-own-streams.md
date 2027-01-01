# Збудувати свої потоки

Найкраща перевірка розуміння — написати самому. За півтори сотні рядків отримаємо `Readable`, `Writable`, `Transform` і `pipeline`, що витримують перевірку справжніми сценаріями. Дорогою з'ясується, чому справжні зроблені саме так: майже кожна дивина виявиться відповіддю на ваду, яку ми спершу допустимо.

Пов'язані нотатки: [02-readable-streams.md](02-readable-streams.md), [03-writable-streams.md](03-writable-streams.md), [06-stream-lifecycle-and-errors.md](06-stream-lifecycle-and-errors.md), [[02 EventEmitter]], [[Потоки Node.js — зміст]].

---

## 1. Приймач

Почнімо з простішого. Потрібні черга, прапорець «зайнятий» і чотири обіцянки: порядок, один запис за раз, `false` вище мітки, `drain` на спорожнінні.

`writable.mjs`

```js
import { EventEmitter } from "node:events";

export class MiniWritable extends EventEmitter {
  #queue = [];
  #size = 0;
  #busy = false;
  #ending = false;
  #needDrain = false;
  #mark;
  destroyed = false;
  finished = false;

  constructor({ write, final, destroy, highWaterMark = 16 } = {}) {
    super();
    this.#mark = highWaterMark;
    if (write) this._write = write;
    if (final) this._final = final;
    if (destroy) this._destroy = destroy;
  }
  _final(done) {
    done();
  }
  _destroy(error, done) {
    done(error);
  }

  get length() {
    return this.#size;
  }

  write(chunk) {
    if (this.destroyed) return false;
    if (this.#ending) {
      this.destroy(new Error("write after end"));
      return false;
    }
    this.#queue.push(chunk);
    this.#size++;
    this.#work();
    const more = this.#size < this.#mark;
    if (!more) this.#needDrain = true;
    return more;
  }

  end(chunk) {
    if (chunk !== undefined) this.write(chunk);
    this.#ending = true;
    this.#work();
  }

  #work() {
    if (this.#busy || this.destroyed) return;
    if (this.#queue.length) {
      this.#busy = true;
      this._write(this.#queue.shift(), (error) => process.nextTick(() => this.#wrote(error)));
    } else if (this.#ending && !this.finished) {
      this.#busy = true;
      this._final((error) => {
        if (error) return this.destroy(error);
        this.finished = true;
        process.nextTick(() => {
          this.emit("finish");
          this.destroy();
        });
      });
    }
  }

  #wrote(error) {
    if (error) return this.destroy(error);
    if (this.destroyed) return;
    this.#busy = false;
    this.#size--;
    if (this.#size === 0 && this.#needDrain && !this.#ending) {
      this.#needDrain = false;
      this.emit("drain");
    }
    this.#work();
  }

  destroy(error) {
    if (this.destroyed) return this;
    this.destroyed = true;
    this.#queue = [];
    this._destroy(error ?? null, (reason) =>
      process.nextTick(() => {
        if (reason) this.emit("error", reason);
        this.emit("close");
      }),
    );
    return this;
  }
}
```

`try-writable.mjs`

```js
import { MiniWritable } from "./writable.mjs";

const log = [];
const stream = new MiniWritable({
  highWaterMark: 2,
  write(chunk, done) {
    log.push(`start ${chunk}`);
    setTimeout(() => (log.push(`done ${chunk}`), done()), 5);
  },
});
for (const event of ["drain", "finish", "close"]) stream.on(event, () => log.push(event));
log.push(stream.write("a"), stream.write("b"));
stream.once("drain", () => stream.end("c"));
stream.on("close", () => console.log(log.join(", ")));
```

```bash
node try-writable.mjs
```

```text
start a, true, false, done a, start b, done b, drain, start c, done c, finish, close
```

Прочитаймо рішення, які здаються дрібними.

**`size` зменшується після запису, а не коли шматок узяли з черги.** Інакше потік, що пише один величезний шматок, удавав би порожнього.

**`done` іде через `nextTick`.** Без нього синхронний `_write` викликав би `#work`, той — `_write`, той — `done`… Десять тисяч шматків у черзі дали б десять тисяч вкладених викликів і `Maximum call stack size exceeded`. Справжній потік робить хитріше: помічає, що `done` прийшов синхронно, і лише тоді відкладає.

**`drain` лише якщо хтось отримав `false`** і лише на порожній черзі. Інакше кожен дрібний запис породжував би подію.

**`destroy` ставить прапорець першим.** Далі все, що запізнилося, — `done` від уже розпочатого запису, друга помилка — наштовхується на нього й тихо зникає.

## 2. Джерело

Тут стану більше: буфер, «чи просили вже», «чи тече», «чи кінець».

`readable.mjs`

```js
import { EventEmitter } from "node:events";

export class MiniReadable extends EventEmitter {
  #buffer = [];
  #mark;
  #reading = false;
  #flowing = null;
  #ended = false;
  #scheduled = false;
  destroyed = false;
  errored = null;
  endEmitted = false;

  constructor({ read, destroy, highWaterMark = 16 } = {}) {
    super();
    this.#mark = highWaterMark;
    if (read) this._read = read;
    if (destroy) this._destroy = destroy;
  }
  _destroy(error, done) {
    done(error);
  }

  get length() {
    return this.#buffer.length;
  }

  push(chunk) {
    if (this.destroyed) return false;
    this.#reading = false;
    if (chunk === null) this.#ended = true;
    else this.#buffer.push(chunk);
    this.#schedule();
    return this.#buffer.length < this.#mark;
  }

  #fill() {
    if (this.#reading || this.#ended || this.destroyed || this.#buffer.length >= this.#mark) return;
    this.#reading = true;
    this._read();
  }

  #schedule() {
    if (this.#scheduled) return;
    this.#scheduled = true;
    process.nextTick(() => {
      this.#scheduled = false;
      if (this.destroyed) return;
      if (this.#flowing) this.#flow();
      else if (this.#buffer.length || this.#ended) this.emit("readable");
      this.#fill();
      this.#finish();
    });
  }

  #flow() {
    while (this.#flowing && this.#buffer.length && !this.destroyed) this.emit("data", this.#buffer.shift());
  }

  #finish() {
    if (!this.#ended || this.#buffer.length || this.endEmitted || this.destroyed || this.#flowing === null) return;
    this.endEmitted = true;
    this.emit("end");
    this.destroy();
  }

  read() {
    this.#flowing ??= false;
    const chunk = this.#buffer.shift() ?? null;
    this.#schedule();
    return chunk;
  }

  on(event, listener) {
    super.on(event, listener);
    if (event === "data" && this.#flowing === null) this.resume();
    if (event === "readable") {
      this.#flowing = false;
      this.#schedule();
    }
    return this;
  }
  pause() {
    this.#flowing = false;
    return this;
  }
  resume() {
    this.#flowing = true;
    this.#schedule();
    return this;
  }

  destroy(error) {
    if (this.destroyed) return this;
    this.destroyed = true;
    this.errored = error ?? null;
    this.#buffer = [];
    this._destroy(this.errored, (reason) =>
      process.nextTick(() => {
        if (reason) this.emit("error", reason);
        this.emit("close");
      }),
    );
    return this;
  }

  async *[Symbol.asyncIterator]() {
    let wake = () => {};
    for (const event of ["readable", "end", "error", "close"]) this.on(event, () => wake());
    try {
      while (true) {
        const waiting = new Promise((done) => (wake = done));
        const chunk = this.destroyed ? null : this.read();
        if (chunk !== null) yield chunk;
        else if (this.errored) throw this.errored;
        else if (this.endEmitted) return;
        else if (this.destroyed) throw new Error("premature close");
        else await waiting;
      }
    } finally {
      this.destroy();
    }
  }
}
```

`try-readable.mjs`

```js
import { MiniReadable } from "./readable.mjs";

const make = (last, highWaterMark = 2) => {
  let n = 0;
  return new MiniReadable({ highWaterMark, read() { this.push(n < last ? ++n : null); } });
};
const idle = make(100);
idle.read();
setTimeout(() => console.log("nobody reads, buffered:", idle.length), 10);

const flowing = [];
make(5).on("data", (x) => flowing.push(x)).on("end", () => console.log("data:", flowing));

const pulled = [];
for await (const x of make(1000)) {
  pulled.push(x);
  if (x === 3) break;
}
console.log("for await with break:", pulled);

const broken = new MiniReadable({ read() { setTimeout(() => this.destroy(new Error("bad disk")), 5); } });
try {
  for await (const _ of broken);
} catch (error) {
  console.log("caught:", error.message);
}
```

```bash
node try-readable.mjs
```

```text
data: [ 1, 2, 3, 4, 5 ]
for await with break: [ 1, 2, 3 ]
nobody reads, buffered: 2
caught: bad disk
```

Що тут варте уваги:

**`#reading`** не дає просити двічі. Без нього повільне джерело отримало б сотню одночасних `_read`, і шматки прийшли б не в тому порядку.

**`#schedule` склеює** кілька `push` в одне сповіщення — звідси «одна подія `readable` на два `push`».

**`readable` — лише коли є що взяти** або настав кінець. Прибрати цю умову здається безневинним, але тоді порожній `read()` породжував би подію, подія — новий `read()`, і коло `nextTick` крутилося б вічно, не пускаючи жодного таймера: процес завис би зі стовідсотковим процесором.

**`#finish` вимагає порожнього буфера.** Саме тому `end` — «прочитано», а не «джерело скінчилося».

**Три значення `#flowing`** потрібні й тут: з двома дані, що прийшли до першого слухача, витекли б у нікуди.

## 3. Перетворення

`Transform` поєднує обидва. Уся його хитрість — одна відкладена функція: `done` приймача тримають, доки у вихідному буфері немає місця.

`transform.mjs`

```js
import { MiniReadable } from "./readable.mjs";
import { MiniWritable } from "./writable.mjs";

export const miniTransform = ({ transform, flush = (push, done) => done(), highWaterMark = 2 }) => {
  let resume = null;
  const readable = new MiniReadable({
    highWaterMark,
    read() {
      const go = resume;
      resume = null;
      go?.();
    },
  });
  let room = true;
  const push = (chunk) => (room = readable.push(chunk));
  const writable = new MiniWritable({
    highWaterMark,
    write(chunk, done) {
      room = readable.length < highWaterMark;
      transform(chunk, push, (error) => {
        if (error || room) done(error);
        else resume = done;
      });
    },
    final(done) {
      flush(push, (error) => {
        if (!error) readable.push(null);
        done(error);
      });
    },
  });
  writable.on("error", (error) => readable.destroy(error));
  readable.on("close", () => writable.finished || writable.destroy());
  return { readable, writable };
};
```

Це пояснює «завислий» `Transform` із [05-duplex-and-transform.md](05-duplex-and-transform.md): `resume` чекає на `_read`, а той станеться, лише коли хтось прочитає.

Ми пішли шляхом веб-потоків — пара `{ readable, writable }`. У Node.js обидва живуть в одному об'єкті, і заради цього `Duplex` успадковує `Readable`, а методи `Writable` до нього домішано: двох батьків у JavaScript не буває.

## 4. `pipeline`

`pipeline.mjs`

```js
const end = (stream, writable) =>
  new Promise((done, fail) => {
    stream.on("error", fail);
    stream.on("close", () => ((writable ? stream.finished : stream.endEmitted) ? done() : fail(new Error("premature close"))));
  });

const connect = async (source, target) => {
  for await (const chunk of source) {
    if (target.destroyed) return;
    if (!target.write(chunk)) await new Promise((done) => target.once("drain", done).once("close", done));
  }
  target.end();
};

export const miniPipeline = async (source, ...rest) => {
  const target = rest.pop();
  const sources = [source, ...rest.map(({ readable }) => readable)];
  const targets = [...rest.map(({ writable }) => writable), target];
  const all = [...sources, ...targets];
  const ends = [...sources.map((stream) => end(stream, false)), ...targets.map((stream) => end(stream, true))];
  const links = sources.map((stream, i) => connect(stream, targets[i]));
  try {
    await Promise.all([...ends, ...links]);
  } catch (error) {
    for (const stream of all) stream.destroy();
    await Promise.allSettled([...ends, ...links]);
    throw error;
  }
};
```

`try-pipeline.mjs`

```js
import { miniPipeline } from "./pipeline.mjs";
import { MiniReadable } from "./readable.mjs";
import { miniTransform } from "./transform.mjs";
import { MiniWritable } from "./writable.mjs";

const scenario = async (name, { failSource, failMiddle, failTarget } = {}) => {
  let made = 0;
  let ahead = 0;
  const out = [];
  const source = new MiniReadable({
    highWaterMark: 2,
    read() {
      if (made === failSource) return this.destroy(new Error("source failed"));
      this.push(made < 50 ? ++made : null);
    },
  });
  const double = miniTransform({ transform: (x, push, done) => (push(x * 2), done(x === failMiddle ? new Error("middle failed") : null)) });
  const target = new MiniWritable({
    highWaterMark: 2,
    write(x, done) {
      ahead = Math.max(ahead, made - out.length);
      out.push(x);
      setImmediate(done, out.length === failTarget ? new Error("target failed") : null);
    },
  });
  const result = await miniPipeline(source, double, target).then(() => "ok", (error) => error.message);
  console.log(name.padEnd(7), result.padEnd(14), "| written", out.length, "| ahead at most", ahead, "| all destroyed:", [source, double.readable, double.writable, target].every((stream) => stream.destroyed));
};
await scenario("success");
await scenario("source", { failSource: 10 });
await scenario("middle", { failMiddle: 10 });
await scenario("target", { failTarget: 10 });
```

```bash
node try-pipeline.mjs
```

```text
success ok             | written 50 | ahead at most 5 | all destroyed: true
source  source failed  | written 7 | ahead at most 5 | all destroyed: true
middle  middle failed  | written 7 | ahead at most 5 | all destroyed: true
target  target failed  | written 10 | ahead at most 5 | all destroyed: true
```

Чотири сценарії, і в кожному: правильна помилка, усе закрито, джерело не втекло вперед. Це й є весь зміст слова «протитиск» і слова «`pipeline`».

## 5. Чого бракує нашим

Порівняння з оригіналом — найкорисніша частина вправи:

- **Байтовий режим**: `length` у байтах, `read(n)` ріже й склеює шматки, `setEncoding`.
- **`_construct`**: відкласти роботу, доки ресурс відкривається.
- **`_writev`, `cork`**: пачки.
- **Кільцевий буфер**: наш `shift()` на довгому масиві повільний, оригінал рухає індекс.
- **Синхронний `done`** без `nextTick` щоразу — помітно швидше.
- **Сумісність**: п'ятнадцять років чужого коду, який покладається на порядок подій. Звідси — більшість дивних умов у джерельному коді.

Прочитайте тепер справжні `lib/internal/streams/readable.js` і `writable.js`: назви `reading`, `needReadable`, `emittedReadable`, `needDrain`, `bufferProcessing` стануть знайомими. Це ті самі прапорці, упаковані в біти одного числа заради пам'яті.

## Ключовий приклад: прибрати один рядок

Що зламається, якщо в `push` не скинути `#reading`?

**Спосіб 1 — міркувати.** `#fill` виходить, поки `#reading` істинне. Після першого `_read` воно таким і лишиться. Отже, другого `_read` не буде.

**Спосіб 2 — зіставити з поведінкою.** Симптом: прийшов один шматок, далі тиша, помилки немає. Саме так поводиться справжній потік, коли `_read` не викликав `push`.

**Спосіб 3 — перевірити.**

`broken.mjs`

```js
import { Readable } from "node:stream";

const silent = new Readable({
  objectMode: true,
  read() {
    this.calls = (this.calls ?? 0) + 1;
    if (this.calls === 1) this.push("first");
  },
});
const got = [];
silent.on("data", (x) => got.push(x));
setTimeout(() => console.log(got, "read was called", silent.calls, "times"), 30);
```

```bash
node broken.mjs
```

```text
[ 'first' ] read was called 2 times
```

**Урок:** `_read` і `push` — договір «питання — відповідь». Потік не повторює питання, на яке ще не відповіли.

## Кілька способів зрозуміти

- **Машина станів.** Кожен прапорець — відповідь на «що буде, якщо це станеться **двічі** або **запізно**?».
- **Договори.** `_read` ↔ `push`; `_write` ↔ `done`; `false` ↔ `drain`; `destroy` ↔ `close`. Кожне ліве зобов'язує до правого рівно раз.
- **Насос із двома поплавками.** Верхній вимикає (`highWaterMark`), нижній — вмикає (порожньо).

## Передбачте

1. Прибрати `nextTick` у `done` і записати 100 000 шматків синхронним `_write`.

*Міркування:* якщо вони вже в черзі — переповнення стека.

2. Випускати `drain` на кожному зменшенні, а не на порожній черзі.

*Міркування:* правильно, але джерело вмикатиметься заради одного шматка: більше перемикань, менші пачки.

3. У `destroy` не очищати буфер.

*Міркування:* знищений потік тримав би дані, доки на нього хтось посилається.

4. Не перевіряти `destroyed` у `push`.

*Міркування:* запізніла відповідь диска оживила б мертвий потік: `data` після `close`.

## Типові помилки

| Помилка | Симптом | Ліки |
|---|---|---|
| `push` двічі на один `_read` без потреби | буфер вищий за мітку | цикл із перевіркою `push` |
| Не відповісти на `_read` | тиша | `push`, `push(null)` або `destroy` |
| Кинути виняток у `_read` | у справжніх — `error`, у своїх — будь-де | `try` і `destroy(error)` |
| Прибрати в `end`, а не в `_destroy` | витік при збої | `_destroy` |

## Шпаргалка

- Приймач: черга, `busy`, `needDrain`, `ending`.
- Джерело: буфер, `reading`, `flowing`, `ended`, `scheduled`.
- Transform: притриманий `done`.
- `pipeline`: з'єднати, дочекатися всіх, знищити всіх.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Навіщо приймачу прапорець `busy`?

**2.** Який прапорець робить `end` подією «прочитано», а не «скінчилося»?

**3.** Чому `destroyed = true` ставлять до `_destroy`, а не після?

### Рівень 2. Розуміння

**4.** Чому `push` не випускає `data` одразу, а планує?

**5.** У `connect` чекають `drain` **або** `close`. Що буде без `close`?

**6.** Чому в `miniPipeline` після помилки ще раз чекають на всі `ends`?

**7.** Чому `Duplex` у Node.js успадковує `Readable`, а не навпаки?

### Рівень 3. Застосування

**8.** Додайте в `MiniWritable` пачки: якщо є `_writev`, віддати всю чергу разом. Накресліть зміну.

**9.** Напишіть `fromEvents(emitter, name, { limit })`, що викидає **найстаріше**, коли споживач не встигає.

```js
import { EventEmitter } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";

const latest = async function* (emitter, name, { limit, signal }) {
  const buffer = [];
  let dropped = 0;
  let wake = () => {};
  const add = (value) => {
    if (buffer.length === limit) {
      buffer.shift();
      dropped++;
    }
    buffer.push(value);
    wake();
  };
  const stop = () => wake();
  emitter.on(name, add);
  signal.addEventListener("abort", stop);
  try {
    while (true) {
      const waiting = new Promise((done) => (wake = done));
      if (buffer.length) yield { value: buffer.shift(), dropped };
      else if (signal.aborted) return;
      else await waiting;
    }
  } finally {
    emitter.off(name, add);
    signal.removeEventListener("abort", stop);
  }
};
const prices = new EventEmitter();
const stop = new AbortController();
const reading = Array.fromAsync(latest(prices, "price", { limit: 2, signal: stop.signal }));
await sleep(0);
for (let i = 1; i <= 5; i++) prices.emit("price", i);
await sleep(0);
stop.abort();
console.log(await reading, prices.listenerCount("price"));
```

**10.** Перевірте, що справжній `Writable` не переповнює стек на синхронному `_write`.

```js
import { Writable } from "node:stream";

let written = 0;
const stream = new Writable({ objectMode: true, write: (x, _, done) => (written++, done()) });
stream.cork();
for (let i = 0; i < 200_000; i++) stream.write(i);
stream.uncork();
stream.end();
await new Promise((done) => stream.on("finish", done));
console.log(written);
```

### Відповіді

1. Щоб `_write` не почався, доки попередній не завершився: порядок і один запис за раз.

2. Перевірка порожнього буфера в `#finish` разом з `#ended`.

3. `_destroy` асинхронний. Поки він закриває файл, можуть прийти `push`, `done` чи друга помилка; прапорець їх відсіє.

4. Щоб порядок був передбачуваний: слухач не спрацює всередині вашого `push`, кілька `push` склеяться, а рекурсія `push → data → read → push` не виросте.

5. Приймач упав — `drain` не прийде, з'єднання висітиме вічно, а з ним і весь `miniPipeline`, бо `allSettled` чекає на всіх.

6. Щоб повернути керування, коли ресурси **справді** закрито, і щоб жоден із промісів не лишився відхиленим без обробника.

7. Батько може бути один; другу половину домішують. `instanceof Writable` для нього працює завдяки окремій перевірці (`Symbol.hasInstance`).

8. У `#work`: якщо черга довша за один і є `_writev`, узяти `const batch = this.#queue.splice(0)`, викликати `this._writev(batch, done)`, а в `#wrote` зменшити `#size` на `batch.length`. Перший шматок усе одно піде сам: коли він прийшов, черга була порожня.

9. `[ { value: 4, dropped: 3 }, { value: 5, dropped: 3 } ] 0` — для курсів важливе останнє, тож старе викидають і **рахують** викинуте. Для платежів така стратегія неприпустима.

10. `200000` — черга на двісті тисяч спорожніла без рекурсії.
