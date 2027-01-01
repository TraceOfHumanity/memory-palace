# Writable: приймач і протитиск

`write()` завжди каже «прийняв» — і може повернути `false`. Це не помилка: шматок не загубиться. Це прохання, яке легко не помітити, бо без нього все працює… на малих даних. На великих — процес роздувається до гігабайтів і падає. Уся нотатка, по суті, про це одне `false`: звідки воно, чого просить і що буде, коли його не чути.

Пов'язані нотатки: [01-streams-overview.md](01-streams-overview.md), [02-readable-streams.md](02-readable-streams.md), [04-piping-and-backpressure.md](04-piping-and-backpressure.md), [06-stream-lifecycle-and-errors.md](06-stream-lifecycle-and-errors.md), [[Потоки Node.js — зміст]].

---

## 1. Що відбувається під час `write`

Приймач повільніший за вас майже завжди: диск, мережа, стиснення. Тому між `write()` і справжнім записом стоїть черга.

```text
write(chunk) ──►  [ черга ]  ──►  _write(chunk, encoding, done)  ──►  диск, мережа
   ◄── true/false                          done() — «готовий до наступного»
```

1. `write(chunk)` кладе шматок. Якщо приймач вільний, одразу викликає `_write`; якщо зайнятий — шматок чекає в черзі.
2. `_write` робить справжню роботу й кличе `done()`.
3. Лише після `done()` потік бере наступний. Отже, **`_write` ніколи не виконується паралельно сам із собою** — порядок гарантовано.
4. `write()` повертає: чи черга ще нижча за `highWaterMark`.

```js
import { Writable } from "node:stream";

const log = [];
const slow = new Writable({
  highWaterMark: 5,
  write(chunk, encoding, done) {
    log.push(`_write ${chunk}`);
    setTimeout(() => {
      log.push(`done ${chunk}`);
      done();
    }, 5);
  },
});
for (const word of ["ab", "cd", "ef"]) log.push(`write(${word}) → ${slow.write(word)}, queued ${slow.writableLength}`);
slow.end();
await new Promise((finish) => slow.on("finish", finish));
console.log(log.join("\n"));
```

```text
_write ab
write(ab) → true, queued 2
write(cd) → true, queued 4
write(ef) → false, queued 6
done ab
_write cd
done cd
_write ef
done ef
```

`queued` рахує і те, що **зараз** пишеться: шматок залишає чергу аж після `done()`. Третій `write` повернув `false` — і попри це `ef` записано: відмов не буває.

## 2. Що просить `false`

«Більше не давай, доки не скажу». Сигнал «давай» — подія `drain`: черга спорожніла **повністю**, і хтось перед тим отримав `false`.

Чому не зробити, щоб `write` просто чекав? Бо в JavaScript чекати синхронно не можна: це зупинило б увесь процес. Чому не кидати помилку? Бо перевищення — звичайна річ, а не збій. Лишається порадити — і порада працює, лише якщо ви її слухаєте.

Подивімося, що буде з обома:

```js
import { once } from "node:events";
import { Writable } from "node:stream";

const makeSlow = () => new Writable({ highWaterMark: 1000, write: (chunk, encoding, done) => setImmediate(done) });
const chunk = Buffer.alloc(100);
const copy = async (polite) => {
  const target = makeSlow();
  let peak = 0;
  let waits = 0;
  for (let i = 0; i < 10_000; i++) {
    const more = target.write(chunk);
    peak = Math.max(peak, target.writableLength);
    if (polite && !more) {
      waits++;
      await once(target, "drain");
    }
  }
  target.end();
  await once(target, "finish");
  return { peak, waits };
};
console.log("ignoring:", await copy(false));
console.log("polite:  ", await copy(true));
```

```text
ignoring: { peak: 1000000, waits: 0 }
polite:   { peak: 1000, waits: 1000 }
```

Мільйон байтів пройшов в обох випадках. Але неввічливий тримав у пам'яті **весь** мільйон, ввічливий — тисячу. Помножте на розмір справжнього файлу.

Чому цю ваду знаходять запізно? Тести малі, диск розробника швидкий, черга не встигає вирости. У продукті — повільний клієнт на мобільному зв'язку, і пам'ять тримає **весь** файл для нього. Сто таких клієнтів — і сервер падає, хоча жоден рядок коду не «зламався».

## 3. Правильний цикл запису

Один рядок робить увесь протитиск:

```js
for (const chunk of chunks) {
  if (!stream.write(chunk)) await once(stream, "drain");
}
```

`once` з `node:events` ще й відхилить проміс, якщо замість `drain` прийде `error`. Саме тому він кращий за саморобний `new Promise((resolve) => stream.once("drain", resolve))`: той після збою чекав би вічно.

Є прихована умова: **нехай пише хтось один**. Якщо у той самий потік пишуть двадцять незалежних функцій, кожна ввічлива окремо, то після `drain` прокинуться всі двадцять. Загальну чергу тоді ставлять попереду.

А найкраще — не писати циклу взагалі: `pipeline(source, stream)` робить те саме ([04-piping-and-backpressure.md](04-piping-and-backpressure.md)). Цикл потрібен, коли дані народжуються в коді, — і тоді варіант із генератором коротший:

```js
import { createWriteStream } from "node:fs";
import { readFile, rm } from "node:fs/promises";
import { pipeline } from "node:stream/promises";

const rows = function* () {
  yield "id,square\n";
  for (let i = 1; i <= 50_000; i++) yield `${i},${i * i}\n`;
};
await pipeline(rows, createWriteStream("squares.csv"));
const text = await readFile("squares.csv", "utf8");
console.log(text.split("\n").length - 1, text.trimEnd().split("\n").at(-1));
await rm("squares.csv");
```

```text
50001 50000,2500000000
```

## 4. Кінець: `end`, `finish`, `close`

`end(chunk?)` каже «більше не буде». Далі:

```text
end() → дописати чергу → _final() → "finish" → _destroy() → "close"
```

- **`_final`** — останній шанс дописати: хвіст, контрольну суму, закривальну дужку масиву.
- **`finish`** — усе передано реалізації. Для файлу це означає «віддано операційній системі», а **не** «лежить на диску»: живлення зникне — може зникнути й хвіст. Для справжньої певності потрібен `fsync` (опція `flush: true`).
- **`close`** — дескриптор закрито. Перейменувати чи видалити файл безпечно лише тепер.

Дві класичні помилки. **Забути `end()`**: `finish` не прийде ніколи, файл лишиться відкритим, клієнт HTTP чекатиме вічно. **`write()` після `end()`**: `ERR_STREAM_WRITE_AFTER_END` — зазвичай через асинхронну роботу, що запізнилася.

## 5. Свій приймач

Найпростіше — опції. `write` отримує **байти** (рядки перетворено), якщо не сказати `decodeStrings: false`.

```js
import { once } from "node:events";
import { Writable } from "node:stream";

class BatchInsert extends Writable {
  #rows = [];
  #insert;
  #size;
  constructor({ insert, size = 3 }) {
    super({ objectMode: true, highWaterMark: size });
    this.#insert = insert;
    this.#size = size;
  }
  async #flush(done) {
    const batch = this.#rows;
    this.#rows = [];
    try {
      if (batch.length) await this.#insert(batch);
      done();
    } catch (error) {
      done(error);
    }
  }
  _write(row, encoding, done) {
    this.#rows.push(row);
    if (this.#rows.length < this.#size) done();
    else this.#flush(done);
  }
  _final(done) {
    this.#flush(done);
  }
}
const batches = [];
const target = new BatchInsert({ insert: async (batch) => batches.push(batch) });
for (let id = 1; id <= 7; id++) if (!target.write(id)) await once(target, "drain");
target.end();
await once(target, "finish");
console.log(batches);
```

```text
[ [ 1, 2, 3 ], [ 4, 5, 6 ], [ 7 ] ]
```

Сім рядків — три вставки замість семи. Прочитайте обов'язки, сховані тут:

- **`done` кличуть рівно раз на кожен `_write`**: забули — потік завис назавжди; двічі — `ERR_MULTIPLE_CALLBACK`.
- Поки триває вставка, `done` не викликано — отже, нових рядків не буде. Протитиск бази сам дійшов до джерела.
- `_final` дописує неповну пачку. Без нього сьомий рядок зник би тихо.

Чому `_write` не зробили `async`-функцією? API старше за проміси. Якщо напишете `async _write`, пам'ятайте: відхилений проміс ніхто не почує, тож `try/catch` усередині обов'язковий.

## 6. Кілька шматків одним махом: `_writev` і `cork`

Кожне звертання до системи має сталу ціну. Тисяча записів по десять байтів значно дорожча за один на десять тисяч. Приймач може сказати «дай усе, що назбиралося»: метод `_writev(chunks, done)`.

Файли й сокети його мають: поки перший шматок пишеться, решта чекає — і наступним заходом іде разом. Але **перший** завжди сам. `cork()` затикає горло, доки ви не складете все, `uncork()` — випускає:

```js
import { Writable } from "node:stream";

const run = async (corked) => {
  const calls = [];
  const target = new Writable({
    write(chunk, encoding, done) {
      calls.push(1);
      setImmediate(done);
    },
    writev(chunks, done) {
      calls.push(chunks.length);
      setImmediate(done);
    },
  });
  if (corked) {
    target.cork();
    process.nextTick(() => target.uncork());
  }
  for (const part of ["HTTP/1.1 200 OK\r\n", "Content-Length: 2\r\n", "\r\n", "ok"]) target.write(part);
  target.end();
  await new Promise((finish) => target.on("finish", finish));
  return calls;
};
console.log("plain: ", await run(false));
console.log("corked:", await run(true));
```

```text
plain:  [ 1, 3 ]
corked: [ 4 ]
```

`uncork` через `nextTick` — звичний прийом: усе, написане в цьому такті, піде разом. Так робить і сам `http`: заголовки й тіло їдуть одним пакетом, а не двома.

## 7. Відповідь сервера — теж `Writable`

Із цього випливає кілька речей, які інакше доводиться запам'ятовувати:

- `res.write()` повертає `false`, коли **клієнт** повільний. Сервер, що не зважає, тримає все в пам'яті.
- Клієнт пішов — `close` без `finish`. Саме так відрізняють «віддали» від «обірвалося».
- Заголовки їдуть із першим `write`. Після нього `res.statusCode = 500` нічого не змінить: помилку посередині тіла можна показати лише розривом.
- Забутий `res.end()` — запит, що висить.

## 8. `process.stdout`: особливий

Здається звичайним потоком, але:

- його не можна закрити (`end()` кине помилку);
- чи чекає програма на запис, залежить від того, **куди** спрямовано вивід і яка система: у файл — чекає, а в трубу може лише поставити в чергу. Тому `process.exit()` одразу після великого `write` здатен обрізати вивід у `node app.js | less`, хоча в терміналі все ціле;
- читач може піти першим: `node gen.js | head -1` — `head` узяв рядок і вийшов, наступний запис дає `EPIPE`. Без обробника програма впаде з некрасивим слідом.

`lines.mjs`

```js
process.stdout.on("error", (error) => process.exit(error.code === "EPIPE" ? 0 : 1));
const print = () => {
  for (let i = 0; i < 1000; i++) process.stdout.write(`line ${i}\n`);
  setImmediate(print);
};
print();
```

```bash
node lines.mjs | head -2
```

```text
line 0
line 1
```

Нескінченна програма чемно завершилася, щойно її перестали слухати.

## 9. Спостерігати: що потік каже про себе

Потік не мовчазний: у нього можна спитати, де він зараз.

| Властивість | Відповідь на питання |
|---|---|
| `writableLength` | скільки чекає, разом із тим, що пишеться |
| `writableNeedDrain` | чи хтось отримав `false` і ще чекає |
| `writableCorked` | скільки разів затиснули `cork` |
| `writableEnded` | чи викликано `end()` |
| `writableFinished` | чи вже був `finish` |
| `destroyed`, `errored` | чи знищено і чим |

Між `writableEnded` і `writableFinished` може минути багато часу: «більше не буде» сказано, а черга ще пишеться. Процес, який у цю мить викличе `process.exit()`, хвіст утратить:

`exit.mjs`

```js
import { createWriteStream } from "node:fs";

const stream = createWriteStream("report.txt");
for (let i = 0; i < 100_000; i++) stream.write(`row ${i}\n`);
stream.end();
if (process.argv[2] === "hurry") process.exit();
```

```text
$ node exit.mjs hurry; cat report.txt 2>/dev/null | wc -l | tr -d " "
0
$ node exit.mjs; wc -l < report.txt | tr -d " "
100000
```

Програмі не треба казати «кінець»: вона завершиться сама, коли не лишиться роботи. Якщо потрібен код завершення — `process.exitCode = 1`, а не `process.exit(1)`.

## 10. Протитиск, який ви створюєте самі

`false` від `write` — лише видима частина. Насправді місце, де накопичується зайве, може бути **поза** потоком, і тоді жоден лічильник його не покаже:

- масив «надішлю потім»;
- проміси, яких ніхто не чекає: кожен тримає свої дані;
- черга в пам'яті між двома частинами програми;
- `EventEmitter`, на який підписано повільного.

Загальне правило: **усе, що може рости, має межу й відповідь на питання «а якщо повна?»**. Потік цю відповідь уже має — і це головна причина пропускати дані через нього, а не через саморобну чергу.

Як упізнати проблему в живому процесі: пам'ять росте разом із навантаженням і **повертається**, коли воно спадає, — найімовірніше, протитиск. Росте й не повертається — витік. Допомагає вивести `writableLength` найповільнішого приймача: якщо воно в рази вище за мітку, хтось не слухає.

## Ключовий приклад: мільйон рядків у файл

**Спосіб 1 — `await handle.write(line)` на кожен рядок.** Пам'ять мала, але мільйон подорожей у групу потоків: найповільніше.

**Спосіб 2 — `stream.write(line)` у циклі без перевірки.** Швидко стартує, але цикл синхронний: жоден запис не почнеться, доки він не скінчиться, — увесь мільйон осідає в черзі.

**Спосіб 3 — `stream.write` + `drain`.** Малі рядки збираються в буфер і їдуть пачками, пам'ять стала.

```js
import { once } from "node:events";
import { createWriteStream } from "node:fs";
import { open, rm } from "node:fs/promises";

const count = 100_000;
const time = async (run) => {
  const start = performance.now();
  const peak = await run();
  return { ms: performance.now() - start, peak };
};
const one = await time(async () => {
  const handle = await open("out.txt", "w");
  for (let i = 0; i < count; i++) await handle.write(`${i}\n`);
  await handle.close();
  return 10;
});
const viaStream = (polite) => async () => {
  const stream = createWriteStream("out.txt");
  let peak = 0;
  for (let i = 0; i < count; i++) {
    const more = stream.write(`${i}\n`);
    peak = Math.max(peak, stream.writableLength);
    if (polite && !more) await once(stream, "drain");
  }
  stream.end();
  await once(stream, "close");
  return peak;
};
const two = await time(viaStream(false));
const three = await time(viaStream(true));
console.log("2 queued everything:", two.peak > 500_000, "| 3 queued about 64 kB:", three.peak < 70_000);
console.log("3 is over 5 times faster than 1:", one.ms > three.ms * 5);
await rm("out.txt");
```

```text
2 queued everything: true | 3 queued about 64 kB: true
3 is over 5 times faster than 1: true
```

**Урок:** потік — це буфер із дисципліною. Буфер дає швидкість, дисципліна (`drain`) — сталу пам'ять. Без другої лишається лише відкладена аварія.

## Кілька способів зрозуміти

- **Раковина.** `write` — кран, `_write` — злив, `highWaterMark` — лінія «закрий кран». Вода не зникає, коли лінію перейдено: вона просто ллється через край, на підлогу — у пам'ять.
- **Каса в крамниці.** Один касир, черга. `false` — «станьте, будь ласка, за тією лінією». Лінія намальована, охоронця немає.
- **Домовленість дорослих.** Потік не змушує, а просить. `pipeline` — дорослий, який завжди чує.

## Передбачте

1. `highWaterMark: 10`, пишемо один шматок на мегабайт.

*Міркування:* прийме й поверне `false`. Мітка не ріже шматків.

2. Записали `false`-шматок і одразу `end()`. Чи прийде `drain`?

*Міркування:* ні: після `end` просити «давай ще» нема кого. Прийде `finish`. Хто чекав на `drain`, чекатиме вічно — ще один аргумент за `once`/`pipeline`.

3. `_write` викликає `done()` синхронно.

*Міркування:* можна: потік подбає, щоб не поглибити стек на мільйоні шматків.

4. `write()` на знищеному потоці.

*Міркування:* поверне `false` і `ERR_STREAM_DESTROYED` у колбеку; `drain` не прийде.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Ігнорувати `false` | пам'ять росте | `drain` або `pipeline` |
| Повторити `write` після `false` | шматок двічі | він уже прийнятий |
| `done()` не на всіх гілках | зависання | `try/catch` навколо всього |
| `res.write` без `res.end` | запит висить | `end` у кожній гілці |
| Читати файл після `finish` | часом ще не закрито | після `close` |

## Шпаргалка

- `write` → `true`/`false`; `false` ≠ відмова.
- Один `_write` за раз; `done()` рівно раз.
- `end` → `_final` → `finish` → `close`.
- `_writev` + `cork` — менше звертань.

## Задачі для закріплення

### Рівень 1. Основи

**1.** `write` повернув `false`. Чи треба записати шматок ще раз?

**2.** Коли приходить `drain`: щойно стало нижче за мітку чи коли черга порожня?

```js
import { Writable } from "node:stream";

const log = [];
const stream = new Writable({ objectMode: true, highWaterMark: 3, write: (x, _, done) => setImmediate(() => (log.push(`left after ${x}: ${stream.writableLength - 1}`), done())) });
stream.on("drain", () => log.push("drain"));
for (let i = 1; i <= 5; i++) stream.write(i);
await new Promise((done) => stream.once("drain", done));
console.log(log.join("\n"));
```

**3.** Назвіть чотири кроки після `end()`.

**4.** Що буде, якщо `_write` двічі викличе `done`?

```js
import { Writable } from "node:stream";

const stream = new Writable({ write(chunk, _, done) { done(); done(); } });
stream.on("error", (error) => console.log(error.code));
stream.write("x");
```

### Рівень 2. Розуміння

**5.** Чому `_write` не отримає другого шматка, поки не завершив першого?

**6.** `once(stream, "drain")` чи `new Promise((done) => stream.once("drain", done))`?

**7.** Після `finish` файл одразу перейменували, а на старій мережевій теці отримали помилку. Чому?

**8.** Журнал пише в потік із двадцяти місць, і ніхто не зважає на `false`. Чи це погано?

### Рівень 3. Застосування

**9.** Напишіть приймач, що рахує байти й нічого не зберігає.

```js
import { Readable, Writable } from "node:stream";
import { pipeline } from "node:stream/promises";

const counter = () => {
  const stream = new Writable({
    write(chunk, _, done) {
      stream.bytes += chunk.length;
      done();
    },
  });
  return Object.assign(stream, { bytes: 0 });
};
const target = counter();
await pipeline(Readable.from(["abc", "їжак"], { objectMode: false }), target);
console.log(target.bytes);
```

**10.** Напишіть `writeAll(stream, iterable)`, що зважає на протитиск, дочікується кінця й не зависає після помилки.

```js
import { once } from "node:events";
import { Writable } from "node:stream";
import { finished } from "node:stream/promises";

const writeAll = async (stream, chunks) => {
  const end = finished(stream);
  const writing = (async () => {
    for await (const chunk of chunks) if (!stream.write(chunk)) await once(stream, "drain");
    stream.end();
  })();
  await Promise.all([end, writing]);
};
const out = [];
const make = (failAt) => new Writable({ highWaterMark: 2, write: (chunk, _, done) => setImmediate(() => (out.push(String(chunk)), done(out.length === failAt ? new Error("disk full") : null))) });
await writeAll(make(), ["ab", "cd", "ef"]);
console.log(out.join(" "));
await writeAll(make(5), ["gh", "ij", "kl"]).catch((error) => console.log(error.message, "after", out.length));
```

**11.** Чому дев'ять записів по одному байту в `createWriteStream` не дають дев'яти звертань до диска?

```js
import { createWriteStream } from "node:fs";
import fs from "node:fs";
import { rm } from "node:fs/promises";

const calls = [];
const spy = {
  ...fs,
  write: (...args) => (calls.push("write"), fs.write(...args)),
  writev: (fd, chunks, ...rest) => (calls.push(`writev ${chunks.length}`), fs.writev(fd, chunks, ...rest)),
};
const stream = createWriteStream("nine.txt", { fs: spy });
for (let i = 0; i < 9; i++) stream.write("x");
stream.end();
await new Promise((done) => stream.on("close", done));
console.log(calls);
await rm("nine.txt");
```

### Відповіді

1. Ні, його прийнято. Треба почекати на `drain` перед **наступним**.

2. Вивід:

   ```text
   left after 1: 4
   left after 2: 3
   left after 3: 2
   left after 4: 1
   left after 5: 0
   drain
   ```

   Лише коли порожня. Інакше потік смикав би джерело на кожному шматку.

3. Дописати чергу → `_final` → `finish` → знищення й `close`.

4. `ERR_MULTIPLE_CALLBACK` — потік вважає це вадою реалізації й знищує себе.

5. Щоб зберегти порядок. Якби записи йшли паралельно, коротший другий міг би закінчитися раніше за довгий перший.

6. Перше. Якщо потік упаде, `drain` не прийде; `once` відхилить проміс помилкою, саморобний — чекатиме вічно.

7. `finish` — дані передано, але дескриптор іще відкритий. Чекайте `close`.

8. Залежить. Якщо журналу мало, черга не виросте. Під навантаженням і з повільним диском — виросте. Відповідь для журналу зазвичай — **викидати** з лічильником викинутого, а не сповільнювати сервер.

9. `11` — 3 + 8: кирилична літера — два байти. У `_write` прийшли вже `Buffer`, тому `length` — у байтах.

10. Вивід:

   ```text
   ab cd ef
   disk full after 5
   ```

   `finished` ловить помилку, коли б вона не сталася. Коротше те саме — `pipeline(chunks, stream)`.

11. `[ 'writev 9' ]` — поки файл відкривався, усі дев'ять чекали в черзі й пішли разом через `_writev`.
