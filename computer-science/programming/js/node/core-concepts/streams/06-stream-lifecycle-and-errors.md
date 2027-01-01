# Життя потоку: помилки, закриття, скасування

Потік, який працює, писати легко. Складне — усе інше: файл зник посередині, клієнт пішов, база відповіла «ні», оператор натиснув Ctrl+C. У кожному з цих випадків треба, щоб помилку **хтось почув**, ресурс **звільнили** і ніхто не лишився чекати вічно. Три вимоги, одна невелика машина станів.

Пов'язані нотатки: [04-piping-and-backpressure.md](04-piping-and-backpressure.md), [[02 EventEmitter]], [errors.md](../../../common/errors.md), [13-testing-and-debugging-streams.md](13-testing-and-debugging-streams.md), [[Потоки Node.js — зміст]].

---

## 1. Машина станів

```text
        construct            робота                    кінець
new ─────────────► відкрито ─────────► end / finish ─────────► destroy ──► "close"
        │                       │                                 ▲
        └──── помилка ──────────┴──── destroy(error) ─► "error" ──┘
```

Три правила, з яких виводиться решта:

1. **До `close` веде кожна дорога.** Успіх, збій, скасування — усі закінчуються знищенням.
2. **`error` буває не більш як раз**, і після нього не буде нічого, крім `close`.
3. **Знищення остаточне.** Потік не «перезапускають» — створюють новий.

`autoDestroy` (типово ввімкнено) означає: дійшли до природного кінця — потік знищить себе сам. Тому в щасливому випадку ви про прибирання не думаєте. У нещасливому теж — якщо помилка сталася **всередині** потоку. Думати доводиться про третій випадок: зламався **сусід**.

```js
import { Duplex, Readable, Writable } from "node:stream";

const watch = (name, stream) => {
  const log = [];
  for (const event of ["end", "finish", "error", "close"]) stream.on(event, () => log.push(event));
  return new Promise((done) => stream.on("close", () => done(`${name.padEnd(22)} ${log.join(" → ")}`)));
};
const readable = Readable.from(["x"]);
const watching = [watch("read to the end", readable)];
readable.resume();
const writable = new Writable({ write: (chunk, _, done) => done() });
watching.push(watch("written to the end", writable));
writable.end("x");
const failing = new Writable({ write: (chunk, _, done) => done(new Error("disk full")) });
watching.push(watch("write failed", failing));
failing.end("x");
const cancelled = Readable.from(["x"]);
watching.push(watch("destroy()", cancelled));
cancelled.destroy();
const half = new Duplex({ read() {}, write: (chunk, _, done) => done() });
watching.push(watch("duplex, both halves", half));
half.resume();
half.end();
setTimeout(() => half.push(null), 10);
console.log((await Promise.all(watching)).join("\n"));
```

```text
read to the end        end → close
written to the end     finish → close
write failed           error → close
destroy()              close
duplex, both halves    finish → end → close
```

Погляньте на четвертий рядок: `destroy()` без аргументу — це `close` **без** `end` і **без** `error`. Потік, який чекає лише на `end` і `error`, про скасування не дізнається ніколи. Саме тому ручні обгортки на кшталт `new Promise((done, fail) => stream.on("end", done).on("error", fail))` іноді зависають.

## 2. `destroy(error)`: єдиний правильний спосіб зламати

Чому не `stream.emit("error", …)`? Бо це лише **оголошення**. Потік не дізнається, що зламаний: файл відкритий, черга пишеться. `destroy(error)` змінює стан: зупиняє роботу, викликає `_destroy`, звільняє ресурс, а тоді випускає `error` і `close`.

Усередині реалізації помилку передають так:

| Де | Як |
|---|---|
| `_read` | `this.destroy(error)` |
| `_write`, `_transform`, `_final`, `_flush`, `_construct` | `done(error)` |
| генератор | `throw` |

`_destroy(error, done)` — місце для прибирання. Його викличуть рівно раз за **будь-якого** кінця; помилку треба передати далі: `done(error)`. Забули її — потік закриється мовчки, і про збій ніхто не дізнається.

## 3. `finished`: дочекатися чогось одного

`pipeline` потребує, щоб ви мали весь ланцюг. Коли потік один і дали його вам готовим, є `finished(stream)`: проміс, що виконається після справжнього кінця й відхилиться після помилки **або передчасного закриття**.

```js
import { Readable, Writable } from "node:stream";
import { finished } from "node:stream/promises";

const outcome = (stream) => finished(stream).then(() => "ok", (error) => error.code ?? error.message);
const good = Readable.from(["a"]);
const broken = new Readable({ read() { this.destroy(new Error("bad sector")); } });
const dropped = new Readable({ read() {} });
const unfinished = new Writable({ write: (chunk, _, done) => done() });
const results = Promise.all([good, broken, dropped, unfinished].map(outcome));
good.resume();
broken.resume();
dropped.destroy();
unfinished.write("x");
unfinished.destroy();
console.log(await results);
const late = Readable.from([]);
await late.toArray();
console.log("already over:", await outcome(late));
```

```text
[
  'ok',
  'bad sector',
  'ERR_STREAM_PREMATURE_CLOSE',
  'ERR_STREAM_PREMATURE_CLOSE'
]
already over: ok
```

`ERR_STREAM_PREMATURE_CLOSE` — помилка, якої ніхто не кидав: `finished` сам помітив, що `close` прийшов без кінця. Він працює й для потоку, який закінчився **раніше**, ніж ви спитали, — ще одне, чого не вміє ручний слухач.

На сервері це найкоротший спосіб дізнатися долю відповіді: `finished(response)` → «віддано» або «клієнт пішов».

## 4. Хто чує помилку

| Конструкція | Куди потрапляє помилка |
|---|---|
| `stream.on("error")` | лише цього потоку |
| `a.pipe(b)` | кожен сам по собі |
| `pipeline(…)` | проміс або колбек — звідусіль |
| `for await (… of stream)` | виняток у циклі |
| `stream.toArray()`, `.map()` | відхилений проміс |
| ніде | `uncaughtException`, процес падає |

Поширена плутанина: `try/catch` навколо `createReadStream`. Файл відкривають **асинхронно**, тож блок `try` давно скінчився, коли приходить `ENOENT`:

`outside.mjs`

```js
import { createReadStream } from "node:fs";

try {
  createReadStream("missing.txt").on("data", () => {});
  console.log("no exception here");
} catch {
  console.log("never printed");
}
```

```bash
node outside.mjs
```

```text
no exception here
Uncaught Error: ENOENT: no such file or directory, open 'missing.txt'
```

```js
import { createReadStream } from "node:fs";

try {
  for await (const _ of createReadStream("missing.txt"));
} catch (error) {
  console.log("caught:", error.code);
}
```

```text
caught: ENOENT
```

## 5. Слухач, якого можна додати запізно

Навіть з `for await` є щілина. Потік живе від **створення**, а не від першого читання. Між ними — помилка без слухача:

`gap.mjs`

```js
import { createReadStream } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const input = createReadStream("missing.txt");
await sleep(50);
try {
  for await (const _ of input);
} catch {
  console.log("never printed");
}
```

```bash
node gap.mjs
```

```text
Uncaught Error: ENOENT: no such file or directory, open 'missing.txt'
```

Поки чекали п'ятдесят мілісекунд (у житті — запит до бази), файл не відкрився, `error` нікому було почути, і процес упав. Правило: **створюйте потік там, де його одразу споживатимуть**. Спершу всі інші `await`, потім потік. Коли так не виходить, передавайте не потік, а функцію, що його створить: `() => createReadStream(path)`.

## 6. Скасування

Три причини зупинити потік іззовні: користувач передумав, сплив час, сервер вимикається. Для всіх трьох — `AbortSignal`:

```js
import { Readable, addAbortSignal } from "node:stream";
import { setTimeout as sleep } from "node:timers/promises";

const ticks = async function* (log) {
  try {
    for (let i = 1; ; i++) {
      await sleep(10);
      yield i;
    }
  } finally {
    log.push("source cleaned");
  }
};
for (const reason of ["timeout", "user"]) {
  const log = [];
  const controller = new AbortController();
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(reason === "timeout" ? 45 : 5000)]);
  const stream = addAbortSignal(signal, Readable.from(ticks(log)));
  if (reason === "user") setTimeout(() => controller.abort(new Error("user pressed stop")), 45);
  try {
    for await (const _ of stream);
  } catch (error) {
    log.push(`${error.name}, because: ${error.cause.name}: ${error.cause.message}`);
  }
  await sleep(20);
  console.log(log);
}
```

```text
[
  'source cleaned',
  'AbortError, because: TimeoutError: The operation was aborted due to timeout'
]
[ 'source cleaned', 'AbortError, because: Error: user pressed stop' ]
```

Помилка завжди `AbortError`, а справжня причина — у `cause`. У журнал пишіть її: «AbortError» сам по собі нічого не пояснює.

Термін «на все» рідко відповідає потребі: файл на 10 ГБ законно їде годину. Потрібен термін **бездіяльності** — «жодного шматка за 30 секунд». Його роблять таймером, який кожен шматок відсуває:

```js
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { setTimeout as sleep } from "node:timers/promises";

const idleTimeout = (ms) => {
  let timer;
  const arm = (stream) => {
    clearTimeout(timer);
    timer = setTimeout(() => stream.destroy(new Error(`silence for ${ms} ms`)), ms);
  };
  return new Transform({
    objectMode: true,
    construct(done) {
      arm(this);
      done();
    },
    transform(chunk, _, done) {
      arm(this);
      done(null, chunk);
    },
    flush(done) {
      clearTimeout(timer);
      done();
    },
    destroy(error, done) {
      clearTimeout(timer);
      done(error);
    },
  });
};
const source = async function* (pauses) {
  for (const pause of pauses) {
    await sleep(pause);
    yield pause;
  }
};
const run = (pauses) => pipeline(Readable.from(source(pauses)), idleTimeout(60), (chunks) => Array.fromAsync(chunks));
console.log(await run([30, 30, 30, 30]));
console.log(await run([30, 30, 200]).catch((error) => error.message));
```

```text
[ 30, 30, 30, 30 ]
silence for 60 ms
```

Перший потік тривав 120 мс — удвічі довше за термін — і дожив, бо не мовчав.

## 7. `using`: прибирання, про яке не забути

Мова має засіб для «звільнити за будь-якого виходу»: `await using`. Потоки його підтримують — на виході з блоку потік знищать:

```js
import { createReadStream } from "node:fs";
import { rm, writeFile } from "node:fs/promises";

await writeFile("data.txt", "first line\nsecond line\n");
const firstBytes = async (path, count, keep) => {
  await using stream = createReadStream(path, { highWaterMark: count });
  keep.push(stream);
  for await (const chunk of stream.iterator({ destroyOnReturn: false })) return String(chunk);
};
const seen = [];
console.log(await firstBytes("data.txt", 5, seen), "| destroyed:", seen[0].destroyed);
await rm("data.txt");
```

```text
first | destroyed: true
```

Потрібно рідко: `pipeline` і звичайний `for await` прибирають самі. Але там, де потік беруть і передають через кілька функцій, `using` робить намір видимим.

## 8. Повторити спробу

Потік одноразовий, тож повторюють не його, а **створення**. І головне питання не «як», а «звідки»: з початку чи з місця обриву?

```js
import { Readable } from "node:stream";
import { setTimeout as sleep } from "node:timers/promises";

const data = Buffer.from("abcdefghijklmnopqrstuvwxyz");
const attempts = [];
const flakyOpen = (start) => {
  attempts.push(start);
  const failAfter = attempts.length < 3 ? 10 : Infinity;
  return Readable.from(
    (async function* () {
      for (let at = start; at < data.length; at += 5) {
        if (at - start >= failAfter) throw new Error("connection reset");
        yield data.subarray(at, at + 5);
      }
    })(),
    { objectMode: false },
  );
};
const resumable = async function* (open, { retries = 5 } = {}) {
  let position = 0;
  let failures = 0;
  while (true) {
    try {
      for await (const chunk of open(position)) {
        position += chunk.length;
        failures = 0;
        yield chunk;
      }
      return;
    } catch (error) {
      if (++failures > retries) throw error;
      await sleep(2 ** failures);
    }
  }
};
let text = "";
for await (const chunk of resumable(flakyOpen)) text += chunk;
console.log(text, attempts);
```

```text
abcdefghijklmnopqrstuvwxyz [ 0, 10, 20 ]
```

Споживач обривів не помітив: генератор пам'ятає, скільки **віддав**, і просить далі. Для файлу це `start`, для HTTP — заголовок `Range`, для черги — номер останнього підтвердженого.

Дві умови, без яких це небезпечно. Джерело не мало змінитися між спробами (у HTTP перевіряють `ETag` через `If-Range`), інакше склеїте половини різних файлів. І повторюють лише те, що може минути: «немає такого файлу» повторювати нема чого.

## Ключовий приклад: скопіювати й прибрати за собою

Копіюємо файл; приймач падає на середині. Що лишиться?

**Спосіб 1 — `pipe` і слухачі вручну.** Треба чотири: `error` на обох, `close` на обох, плюс прапорець, щоб не відповісти двічі.

**Спосіб 2 — `pipeline`.** Один рядок, усе закрито.

**Спосіб 3 — `for await` + `write` + `finally`.** Видно кожен крок.

```js
import { once } from "node:events";
import { Readable, Writable } from "node:stream";
import { finished, pipeline } from "node:stream/promises";

const parts = () => {
  let written = 0;
  return [Readable.from(["a", "b", "c", "d"]), new Writable({ objectMode: true, write: (x, _, done) => setImmediate(() => done(++written === 2 ? new Error("disk full") : null)) })];
};
const byHand = (source, target) =>
  new Promise((done, fail) => {
    const stop = (error) => {
      source.destroy();
      target.destroy();
      fail(error);
    };
    source.on("error", stop);
    target.on("error", stop);
    target.on("finish", done);
    target.on("close", () => target.writableFinished || stop(new Error("closed too early")));
    source.on("close", () => source.readableEnded || stop(new Error("source closed too early")));
    source.pipe(target);
  });
const byLoop = async (source, target) => {
  const end = finished(target);
  end.catch(() => {});
  try {
    for await (const chunk of source) if (!target.write(chunk)) await once(target, "drain");
    target.end();
    await end;
  } finally {
    target.destroy();
  }
};
for (const [name, copy] of Object.entries({ byHand, pipeline, byLoop })) {
  const [source, target] = parts();
  const error = await copy(source, target).catch((reason) => reason);
  console.log(name.padEnd(8), error.message, "|", source.destroyed, target.destroyed);
}
```

```text
byHand   disk full | true true
pipeline disk full | true true
byLoop   disk full | true true
```

**Урок:** усі три правильні, але перший і третій — це те, що ви **напишете з помилкою** о третій ночі. Пишіть другий, а решту знайте, щоб розуміти, що він робить.

## Кілька способів зрозуміти

- **Виїзд із готелю.** `end` — ви зібрали речі; `close` — ключ здано. Ключ здають і тоді, коли ви нічого не збирали, а втекли від пожежі.
- **Естафета.** Якщо один бігун упав, решта мусить дізнатися, інакше вони стоятимуть із простягнутою рукою. `pipeline` — суддя зі свистком.
- **Стан, а не подія.** Не питайте «чи була помилка?», питайте «в якому ти стані?»: `destroyed`, `errored`, `readableEnded`, `writableFinished`.

## Передбачте

1. `stream.destroy(); stream.destroy(new Error("x"))`.

*Міркування:* друга спроба нічого не змінить: помилки ніхто не почує.

2. `pipeline` відхилив проміс. Чи треба ще викликати `destroy` на потоках?

*Міркування:* ні, вже зроблено.

3. У `_destroy` написали `done()` замість `done(error)`.

*Міркування:* `close` без `error`: збій став тишею.

4. `break` у `for await` над файлом.

*Міркування:* файл закриється: вихід із циклу знищує потік.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `emit("error")` | ресурс не звільнено | `destroy(error)` |
| Чекати лише `end` і `error` | зависання при скасуванні | `finished` |
| `await` між створенням і читанням | процес падає | створити останнім |
| Загальний термін на великий файл | обрив справного | термін бездіяльності |
| Повтор із початку в той самий приймач | подвоєні дані | місце обриву |

## Шпаргалка

- Кожна дорога веде до `close`; `error` — щонайбільше раз.
- `destroy(error)` — зламати; `finished` — дочекатися; `signal` — скасувати.
- Причина скасування — в `error.cause`.
- Не тримайте створений потік без споживача.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Які події прийдуть після `destroy()` без помилки?

**2.** Що означає `ERR_STREAM_PREMATURE_CLOSE`?

**3.** Чому `try/catch` навколо `createReadStream(path)` не ловить відсутній файл?

**4.** Що виведе?

```js
import { Writable } from "node:stream";

const stream = new Writable({ write: (chunk, _, done) => done() });
stream.on("error", (error) => console.log(error.code));
stream.destroy();
stream.write("x", (error) => console.log("callback:", error.code));
await new Promise(setImmediate);
console.log(stream.destroyed, stream.errored);
```

### Рівень 2. Розуміння

**5.** Сервер після тижня роботи каже `EMFILE`. З чого почнете?

**6.** Чому передавати в функцію `() => createReadStream(path)` краще, ніж сам потік?

**7.** `_construct` упав. Чи викличуть `_destroy`?

```js
import { Readable } from "node:stream";

const log = [];
const stream = new Readable({
  construct: (done) => done(new Error("cannot open")),
  read() {
    log.push("read");
  },
  destroy(error, done) {
    log.push(`destroy with ${error.message}`);
    done(error);
  },
});
stream.on("error", (error) => log.push(`error ${error.message}`));
stream.on("close", () => console.log([...log, "close"]));
stream.resume();
```

**8.** Чим термін бездіяльності кращий за загальний і коли потрібні обидва?

### Рівень 3. Застосування

**9.** Напишіть `onSuccess(stream, action)`, що виконає дію лише після повного успіху.

```js
import { Readable } from "node:stream";
import { finished } from "node:stream/promises";

const onSuccess = async (stream, action) => {
  try {
    await finished(stream);
  } catch {
    return false;
  }
  await action();
  return true;
};
const log = [];
const full = Readable.from(["a", "b"]);
const cut = Readable.from(["a", "b"]);
const results = [onSuccess(full, () => log.push("full")), onSuccess(cut, () => log.push("cut"))];
full.resume();
cut.destroy();
console.log(await Promise.all(results), log);
```

**10.** Перевірте, що `break` закриває файл.

```js
import { createReadStream } from "node:fs";

const stream = createReadStream(process.argv[1], { highWaterMark: 10 });
const closed = new Promise((done) => stream.once("close", done));
stream.on("error", (error) => console.log("listener heard:", error.name));
for await (const _ of stream) break;
await closed;
console.log(stream.destroyed, stream.readableEnded);
```

**11.** Лагідне вимкнення сервера: нові запити не приймати, поточним передаванням дати 10 секунд. Опишіть через `AbortSignal`.

### Відповіді

1. Лише `close`. Ні `end`, ні `finish`, ні `error`.

2. Потік закрився, не дійшовши кінця, і ніхто не пояснив чому. Найчастіше — з'єднання розірвали з того боку.

3. Відкриття асинхронне; помилка прийде подією, коли `try` уже позаду.

4. Вивід:

   ```text
   callback: ERR_STREAM_DESTROYED
   true null
   ```

   Колбек `write` дізнався, подія — ні: потік уже знищено без помилки, і другого `error` не буде.

5. Шукати `pipe` без `pipeline`, потоки, які створюють і не дочитують, та ранній `return` між відкриттям і читанням. Кожен такий шлях лишає дескриптор.

6. Потік живе від створення: може впасти до споживання, його не можна повторити, і неясно, хто закриває. Функція відкладає створення до моменту, коли є слухач, і дає другу спробу.

7. `[ 'destroy with cannot open', 'error cannot open', 'close' ]` — так, а `_read` — ні. Тому в `_destroy` ресурсу може **не бути**: `this.handle?.close()`.

8. Бездіяльність не карає довгу, але живу роботу. Загальний додають проти клієнта, що навмисно шле по байту на 29-й секунді.

9. `[ true, false ] [ 'full' ]` — на сервері так рахують **завершені** завантаження, а не початі.

10. Вивід:

   ```text
   listener heard: AbortError
   true false
   ```

   Знищено, хоч і не дочитано. Вихід із циклу не кидає винятку, але сторонній слухач `error` почує `AbortError`: потік зламали до кінця. Якщо такий слухач пише в журнал аварії, відфільтруйте це ім'я.

11. Один `AbortController` на сервер; його `signal` передають у кожен `pipeline`. За `SIGTERM`: `server.close()`, за 10 с — `controller.abort()`. Усі конвеєри закриють файли самі, процес завершиться природно.
