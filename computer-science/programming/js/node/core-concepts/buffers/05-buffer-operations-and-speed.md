# Шукати, порівнювати, складати — і не копіювати зайвого

Зібрати файл із тисячі шматків можна за 5 мілісекунд, а можна за 5 секунд, і обидва варіанти виглядають розумно. Пошук у байтах буває вдесятеро швидшим за пошук у рядках — або майже таким самим, залежно від однієї літери. Ця нотатка про щоденні дії з буферами та про те, що коштує справжніх грошей: зайве копіювання й зайві об'єкти.

Пов'язані нотатки: [02-buffer-memory-and-pool.md](02-buffer-memory-and-pool.md), [04-numbers-in-bytes.md](04-numbers-in-bytes.md), [11-stream-performance.md](../streams/11-stream-performance.md), [[Буфери Node.js — зміст]].

---

## 1. Знайти

```js
const log = Buffer.from("GET /a 200\nGET /b 500\nPOST /b 200\n");
console.log(log.indexOf("500"), log.indexOf(10), log.lastIndexOf("GET"), log.includes("DELETE"));
console.log(log.indexOf(Buffer.from([0x0a]), 11), log.indexOf(""));
const count = (bytes, what) => {
  let [n, at] = [0, -1];
  while ((at = bytes.indexOf(what, at + 1)) !== -1) n++;
  return n;
};
console.log(count(log, "/b"), count(Buffer.from("aaaa"), "aa"));
```

```text
18 10 11 false
21 0
2 3
```

`indexOf` приймає рядок, число (один байт) або буфер; другий параметр — звідки. Повертає зсув у **байтах**. Реалізація рідна: мільйони байтів за долі мілісекунди. Цикл на JavaScript повільніший у рази, тож шукайте роздільник методом, а не власним `for`.

`count` рахує накладені збіги: в `aaaa` їх три. Без накладань — переступайте на довжину зразка.

## 2. Порівняти

```js
import { timingSafeEqual } from "node:crypto";

const [a, b] = [Buffer.from("abc"), Buffer.from("abd")];
console.log(a.equals(Buffer.from("abc")), Buffer.compare(a, b), a.compare(b, 0, 2, 0, 2));
console.log([b, a, Buffer.from("ab"), Buffer.from("B")].sort(Buffer.compare).map(String));
console.log(timingSafeEqual(a, b));
try {
  timingSafeEqual(a, Buffer.from("ab"));
} catch ({ code }) {
  console.log(code);
}
```

```text
true -1 0
[ 'B', 'ab', 'abc', 'abd' ]
false
ERR_CRYPTO_TIMING_SAFE_EQUAL_LENGTH
```

`compare` порівнює **байти**, зліва направо; коротший, що є початком довшого, — менший. Тому `"B"` раніше за `"ab"`. Для людського порядку — `Intl.Collator`. А для ключів у базі, індексу на диску, двійкового пошуку порядок байтів найкращий: він швидкий і однаковий усюди.

`equals` зупиняється на першій розбіжності. Для таємниць це вада: час відповіді підказує, скільки байтів угадано. Тому підписи й токени порівнюють `timingSafeEqual`, а він вимагає рівних довжин — звідси звичка порівнювати **хеші** ([[10 Криптографія і стиснення]]).

## 3. Скопіювати й заповнити

```js
const source = Buffer.from("0123456789");
const target = Buffer.alloc(6, ".");
console.log(source.copy(target, 1, 2, 5), target.toString());
target.set(source.subarray(8), 4);
console.log(target.toString());
source.copyWithin(0, 5);
console.log(source.toString());
```

```text
3 .234..
.23489
5678956789
```

`copy(куди, зсув там, звідки, доки)` повертає кількість справді скопійованого і **мовчки обрізає**, якщо не влізло. `set` натомість кидає `RangeError`. `copyWithin` зсуває всередині одного буфера й правильно діє з накладанням.

## 4. Скласти: квадрат проти лінії

```js
const piece = Buffer.alloc(1000, 1);
const measure = (name, work) => {
  const start = performance.now();
  const size = work().length;
  return { name, size, ms: performance.now() - start };
};
const grow = (n) => {
  let all = Buffer.alloc(0);
  for (let i = 0; i < n; i++) all = Buffer.concat([all, piece]);
  return all;
};
const once = (n) => Buffer.concat(Array.from({ length: n }, () => piece));
once(100);
const slow = measure("concat in a loop", () => grow(8000));
const fast = measure("one concat", () => once(8000));
console.log(slow.size === fast.size, "the loop is more than 20 times slower:", slow.ms > fast.ms * 20);
console.log("bytes copied:", ((8000 * 8001) / 2 * 1000) / 1e9, "GB against", 8000 * 1000 / 1e9, "GB");
```

```text
true the loop is more than 20 times slower: true
bytes copied: 32.004 GB against 0.008 GB
```

Кожен `concat` у циклі копіює все накопичене. Сума 1 + 2 + … + n — це n²/2: для восьми мегабайтів перекопійовано тридцять два **гігабайти**. Складайте шматки в масив, склейте один раз.

Якщо розмір **відомий** (`Content-Length`, `stat`) — виділіть одразу й пишіть на місце. Якщо невідомий, а писати треба дрібно, — буфер, що росте **вдвічі**:

`writer.mjs`

```js
export class Writer {
  #buffer;
  #length = 0;
  copied = 0;
  constructor(size = 64) {
    this.#buffer = Buffer.allocUnsafe(size);
  }
  #room(need) {
    const total = this.#length + need;
    if (total > this.#buffer.length) {
      const bigger = Buffer.allocUnsafe(Math.max(total, this.#buffer.length * 2));
      this.copied += this.#buffer.copy(bigger, 0, 0, this.#length);
      this.#buffer = bigger;
    }
    const at = this.#length;
    this.#length = total;
    return at;
  }
  bytes(data) {
    const at = this.#room(data.length);
    this.#buffer.set(data, at);
    return this;
  }
  text(value) {
    const size = Buffer.byteLength(value);
    const at = this.#room(size);
    this.#buffer.write(value, at);
    return this;
  }
  u32(value) {
    const at = this.#room(4);
    this.#buffer.writeUInt32BE(value, at);
    return this;
  }
  get length() {
    return this.#length;
  }
  done() {
    return Buffer.from(this.#buffer.subarray(0, this.#length));
  }
}
```

```js
import { Writer } from "./writer.mjs";

console.log(new Writer(4).u32(5).text("кіт").bytes(Buffer.from([255])).done());
const writer = new Writer();
for (let i = 0; i < 100000; i++) writer.u32(i);
console.log(writer.length, "written,", writer.copied, "copied while growing");
```

```text
<Buffer 00 00 00 05 d0 ba d1 96 d1 82 ff>
400000 written, 524224 copied while growing
```

Чому подвоєння лінійне? Копії — 64 + 128 + … + остання — разом менші за подвоєний підсумок. Так само росте звичайний масив.

`done` робить копію: інакше назовні пішло б вікно, за яким видно незаповнений хвіст.

## 5. Писати дрібно чи гуртом

Кожен `write` у файл чи сокет — системний виклик. Десять тисяч записів по десять байтів дорожчі за один на сто тисяч не через байти, а через **виклики**:

```js
import { openSync, writeSync, closeSync, statSync } from "node:fs";

const line = Buffer.from("0123456789");
const time = (work) => {
  const start = performance.now();
  work();
  return performance.now() - start;
};
const a = openSync("many", "w");
const many = time(() => {
  for (let i = 0; i < 50000; i++) writeSync(a, line);
});
const b = openSync("one", "w");
const one = time(() => writeSync(b, Buffer.concat(Array.from({ length: 50000 }, () => line))));
closeSync(a);
closeSync(b);
console.log(statSync("many").size === statSync("one").size, "one call is more than 5 times faster:", many > one * 5);
```

```text
true one call is more than 5 times faster: true
```

Середній шлях, коли шматки вже готові, — `writev`: система приймає **список** буферів одним викликом, і склеювати не треба. Так робить потік запису під навантаженням ([03-writable-streams.md](../streams/03-writable-streams.md)).

## 6. Байти чи рядок

Порахуймо в журналі на триста тисяч рядків невдалі запити двома способами: зробити рядок і `split` — або шукати в байтах, не створюючи нічого.

```js
const log = Buffer.from(Array.from({ length: 300000 }, (_, i) => `2027-01-01 GET /items/${i} ${i % 100 ? "200" : "500 FAILED"} ${i % 1000}ms`).join("\n") + "\n");
const byText = (what) => log.toString().split("\n").filter((line) => line.includes(what)).length;
const byBytes = (what) => {
  let found = 0;
  for (let at = log.indexOf(what); at !== -1; at = log.indexOf(what, at)) {
    found++;
    at = log.indexOf(10, at);
  }
  return found;
};
const best = (work) => Math.min(...Array.from({ length: 7 }, () => {
  const start = performance.now();
  work();
  return performance.now() - start;
}));
console.log(byText("FAILED"), byBytes("FAILED"), byBytes(" 500 "));
const [text, rare, frequent] = [best(() => byText("FAILED")), best(() => byBytes("FAILED")), best(() => byBytes(" 500 "))];
console.log("bytes are more than 8 times faster:", text > rare * 8);
console.log("but a needle that starts with a space is 5 times slower:", frequent > rare * 5);
```

```text
3000 3000 3000
bytes are more than 8 times faster: true
but a needle that starts with a space is 5 times slower: true
```

Перша перевага байтів — **більшість рядків ніколи не стали об'єктами**. А третє число вчить, як працює сам пошук: рідний код мчить блоками, шукаючи **перший байт** зразка, і зупиняється на кожному кандидаті. `F` у журналі рідкісна, пробіл — на кожному кроці. Тож обирайте зразок, що починається з рідкісного.

Якщо ж вам однаково потрібен кожен рядок цілком, рядковий спосіб не гірший: V8 оптимізував рядки краще за все інше. Питання не «що швидше», а «скільки даних можна **не чіпати**».

| Буфери | Рядки |
|---|---|
| потрібна дрібка з великого | потрібне все |
| двійковий формат | регулярні вирази, заміни |
| передати далі без змін | показати людині |

## 7. Повторне використання — і його пастка

Читаючи великий файл, беруть **один** буфер і наповнюють знов і знов: збирач сміття нічого не робить.

```js
import { openSync, readSync, writeFileSync } from "node:fs";

writeFileSync("data", "aaaabbbbcccc");
const file = openSync("data");
const buffer = Buffer.alloc(4);
const [kept, copied] = [[], []];
while (readSync(file, buffer) > 0) {
  kept.push(buffer.subarray());
  copied.push(Buffer.from(buffer));
}
console.log(kept.map(String), copied.map(String));
```

```text
[ 'cccc', 'cccc', 'cccc' ] [ 'aaaa', 'bbbb', 'cccc' ]
```

Усі збережені вікна показують **останній** шматок. Правило: буфер, який перевикористовують, дійсний лише до наступного читання. Хто хоче лишити — копіює.

## Ключовий приклад: прийняти тіло запиту

Прийшли шматки по 64 КБ, разом до 100 МБ. Як зібрати?

**Спосіб 1 — `concat` у циклі.** 1600 шматків, середня копія 50 МБ: 80 ГБ копіювання. Сервер «зависає» на кожному завантаженні.

**Спосіб 2 — масив і один `concat`.** 100 МБ копіювання, але в мить склеювання в пам'яті **двічі** по 100.

**Спосіб 3 — наперед за `Content-Length`.** Одна ділянка, кожен шматок одразу на місце. Але довжину називає клієнт: перевірте стелю й справжню кількість.

```js
const collect = (chunks, declared, limit = 1000) => {
  if (!Number.isSafeInteger(declared) || declared < 0 || declared > limit) return "413 or 400";
  const body = Buffer.allocUnsafe(declared);
  let at = 0;
  for (const chunk of chunks) {
    if (at + chunk.length > declared) return "longer than promised";
    at += chunk.copy(body, at);
  }
  return at === declared ? body.toString() : "shorter than promised";
};
const chunks = ["hel", "lo"].map((text) => Buffer.from(text));
console.log(collect(chunks, 5), "|", collect(chunks, 9), "|", collect(chunks, 2), "|", collect(chunks, 1e9));
```

```text
hello | shorter than promised | longer than promised | 413 or 400
```

Звірка «shorter» тут не дрібниця: без неї назовні пішов би незаповнений `allocUnsafe`.

**Урок:** рахуйте не операції, а **скопійовані байти**. І не вірте чужій довжині.

## Кілька способів зрозуміти

- **Переїзд.** `concat` у циклі — купувати щоразу квартиру на одну кімнату більшу й перевозити все.
- **Один рейс вантажівки** замість тисячі пішки — про системні виклики.
- **Дошка в аудиторії.** Буфер, що перевикористовується: хто не переписав, той утратив.

## Передбачте

1. `Buffer.concat([])`.

*Міркування:* порожній буфер, не помилка.

2. `Buffer.concat([a, b], 3)`, де разом 10 байтів.

*Міркування:* обріже до трьох. Другий параметр — не підказка, а розмір результату.

3. `log.indexOf("ї")` за мільйон байтів без жодної `ї`.

*Міркування:* частки мілісекунди: рідний код шукає рідкісний байт цілими блоками.

## Типові помилки

| Помилка | Наслідок |
|---|---|
| `concat` у циклі | квадратичний час |
| зберегти вікно буфера, що перевикористовується | усюди останні дані |
| `equals` для токенів | час видає збіг |
| `toString()` «щоб пошукати» | подвійна пам'ять і час |
| заміряти один раз без розігріву | вимір компілятора, а не коду |

## Шпаргалка

- Шукати — `indexOf`; порядок — `compare`; таємниці — `timingSafeEqual`.
- Шматки → масив → один `concat`.
- Росте невідомо як — подвоювати.
- Менше викликів, менше копій, менше об'єктів.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що поверне `Buffer.from("abcabc").indexOf("c", 3)`?

**2.** Скільки байтів перекопіює `concat` у циклі для ста шматків по 1 КБ?

**3.** Чому `["10", "9"]` у буферах відсортується як `10, 9`?

### Рівень 2. Розуміння

**4.** Чому BE, а не LE, для ключів, які сортують як байти?

```js
const key = (n, method) => {
  const b = Buffer.alloc(4);
  b[method](n);
  return b;
};
for (const method of ["writeUInt32BE", "writeUInt32LE"]) console.log(method, [300, 2, 256].map((n) => key(n, method)).sort(Buffer.compare).map((b) => (method.endsWith("BE") ? b.readUInt32BE(0) : b.readUInt32LE(0))));
```

**5.** Чому зберігати `chunk` із події `data` безпечно, а з власного `readSync` у спільний буфер — ні?

**6.** Коли подвоєння буфера — погана думка?

### Рівень 3. Застосування

**7.** Замініть усі входження послідовності байтів на іншу.

```js
const replaceAll = (bytes, what, by) => {
  const parts = [];
  let from = 0;
  for (let at = bytes.indexOf(what); at !== -1; at = bytes.indexOf(what, from)) {
    parts.push(bytes.subarray(from, at), by);
    from = at + what.length;
  }
  return Buffer.concat([...parts, bytes.subarray(from)]);
};
console.log(replaceAll(Buffer.from("a\r\nb\r\nc"), Buffer.from("\r\n"), Buffer.from("\n")));
```

**8.** Зробіть кільцевий буфер: пам'ятає останні N байтів.

```js
class Ring {
  #data;
  #total = 0;
  constructor(size) {
    this.#data = Buffer.alloc(size);
  }
  push(bytes) {
    const tail = bytes.subarray(-this.#data.length);
    const at = (this.#total + bytes.length - tail.length) % this.#data.length;
    const first = tail.copy(this.#data, at);
    tail.copy(this.#data, 0, first);
    this.#total += bytes.length;
  }
  read() {
    const size = this.#data.length;
    if (this.#total < size) return Buffer.from(this.#data.subarray(0, this.#total));
    const at = this.#total % size;
    return Buffer.concat([this.#data.subarray(at), this.#data.subarray(0, at)]);
  }
}
const ring = new Ring(8);
for (const text of ["abc", "defgh", "ij", "0123456789XYZ"]) {
  ring.push(Buffer.from(text));
  console.log(ring.read().toString());
}
```

**9.** Знайдіть двійковим пошуком запис у файлі зі сталим розміром запису.

```js
const records = Buffer.concat(Array.from({ length: 1000 }, (_, i) => {
  const record = Buffer.alloc(12);
  record.writeUInt32BE(i * 7, 0);
  record.write(`n${i}`, 4);
  return record;
}));
const find = (id) => {
  let [low, high, steps] = [0, records.length / 12 - 1, 0];
  while (low <= high) {
    steps++;
    const middle = (low + high) >> 1;
    const key = records.readUInt32BE(middle * 12);
    if (key === id) return { name: records.toString("utf8", middle * 12 + 4, middle * 12 + 12).replace(/\0+$/, ""), steps };
    if (key < id) low = middle + 1;
    else high = middle - 1;
  }
  return { name: null, steps };
};
console.log(find(3500), find(3501));
```

### Відповіді

1. 5.

2. Приблизно 100·101/2 ≈ 5050 КБ замість 100.

3. Порівнюють байти: `31` < `39`. Щоб байтовий порядок збігався з числовим, пишуть числа сталої довжини в BE.

4. Вивід:

   ```text
   writeUInt32BE [ 2, 256, 300 ]
   writeUInt32LE [ 256, 2, 300 ]
   ```

   У BE перший байт найважливіший, як і в порівнянні. На цьому стоять ключі в LevelDB, FoundationDB та інших сховищах.

5. Потік на кожне читання дає окремий шматок пам'яті; у вашому циклі пам'ять одна.

6. Коли розмір відомий наперед, або коли пам'яті обмаль: перед самим подвоєнням живі обидва, тобто втричі більше за старий.

7. `<Buffer 61 0a 62 0a 63>` — жодної зайвої копії: вікна й одне склеювання.

8. Вивід:

   ```text
   abc
   abcdefgh
   cdefghij
   56789XYZ
   ```

   Пам'ять стала, хоч скільки даних пройде. Так тримають «останні рядки журналу перед падінням».

9. `{ name: 'n500', steps: 9 } { name: null, steps: 10 }` — десять кроків на тисячу записів, і жодного розбору. Заради цього й потрібен сталий розмір.
