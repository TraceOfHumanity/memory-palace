# Двійкові формати: прочитати чужий, придумати свій

Ви вмієте прочитати число з байтів. А де воно лежить? Скільки їх? Що, як файл обірвано посередині або хтось навмисно написав «далі чотири мільярди записів»? Формат — це відповідь на ці запитання, дана наперед. Розберімо справжній PNG, а тоді збудуємо власний формат, який не соромно відкрити через десять років.

Пов'язані нотатки: [04-numbers-in-bytes.md](04-numbers-in-bytes.md), [05-buffer-operations-and-speed.md](05-buffer-operations-and-speed.md), [07-framing-and-parsing.md](../streams/07-framing-and-parsing.md), [08-buffer-project-tar-archive.md](08-buffer-project-tar-archive.md), [[Буфери Node.js — зміст]].

---

## 1. Навіщо двійковий, якщо є JSON

| | JSON | Двійковий |
|---|---|---|
| Прочитати оком | так | ні |
| Число 1234567 | 7 байтів, розбір | 4 байти, один крок |
| Картинка, хеш | base64, +33 % | як є |
| Дістати сотий запис | розібрати все | порахувати зсув |
| Змінити формат | легко | треба передбачити |

JSON — правильний вибір, доки не доведено протилежне. Двійковий беруть, коли даних багато, коли потрібен доступ за номером, коли формат уже чийсь.

## 2. Курсор: читач, що пам'ятає місце

Рахувати зсуви руками — джерело помилок. Нехай їх веде об'єкт, і він же стереже межі:

`reader.mjs`

```js
export class FormatError extends Error {
  name = "FormatError";
}

export class Reader {
  #bytes;
  at = 0;
  constructor(bytes) {
    this.#bytes = bytes;
  }
  get left() {
    return this.#bytes.length - this.at;
  }
  take(size, what = "data") {
    if (!Number.isSafeInteger(size) || size < 0 || size > this.left) throw new FormatError(`${what}: need ${size} bytes at ${this.at}, have ${this.left}`);
    this.at += size;
    return this.#bytes.subarray(this.at - size, this.at);
  }
  u8(what) {
    return this.take(1, what)[0];
  }
  u16(what) {
    return this.take(2, what).readUInt16BE();
  }
  u32(what) {
    return this.take(4, what).readUInt32BE();
  }
  text(size, what) {
    return new TextDecoder("utf-8", { fatal: true }).decode(this.take(size, what));
  }
  expect(bytes, what) {
    if (!this.take(bytes.length, what).equals(bytes)) throw new FormatError(`this is not ${what}`);
  }
}
```

Головне тут — `take`: **єдине** місце, де перевіряють довжину. Усі інші методи стоять на ньому, тож забути перевірку неможливо. Повідомлення каже, **що** читали й **де**: без цього обірваний файл шукають годинами.

## 3. Розбираємо PNG

Опис формату вміщується в кілька рядків:

```text
підпис 8 байтів: 89 50 4e 47 0d 0a 1a 0a
далі шматки:  довжина u32 | вид 4 літери | дані | CRC-32 (від виду й даних)
перший — IHDR: ширина u32, висота u32, глибина u8, колір u8, …
останній — IEND
```

Навіть підпис продумано: `89` поза ASCII — щоб не сплутали з текстом; `0d 0a` і `0a` — якщо програма «виправила» кінці рядків, підпис зламається **одразу**; `1a` зупиняв друк у старих системах.

Створімо картинку самі й прочитаймо:

`png.mjs`

```js
import { deflateSync, crc32 } from "node:zlib";
import { Reader, FormatError } from "./reader.mjs";

const signature = Buffer.from("89504e470d0a1a0a", "hex");
const u32 = (n) => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
};
const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  return Buffer.concat([u32(data.length), body, u32(crc32(body))]);
};
export const makePng = (width, height, color) => {
  const row = Buffer.concat([Buffer.of(0), Buffer.alloc(width * 3, Buffer.from(color))]);
  const pixels = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([signature, chunk("IHDR", Buffer.concat([u32(width), u32(height), Buffer.of(8, 2, 0, 0, 0)])), chunk("IDAT", deflateSync(pixels)), chunk("IEND", Buffer.alloc(0))]);
};
export function* chunks(bytes) {
  const reader = new Reader(bytes);
  reader.expect(signature, "a PNG file");
  for (;;) {
    const size = reader.u32("chunk length");
    const body = reader.take(size + 4, "chunk");
    if (crc32(body) !== reader.u32("checksum")) throw new FormatError(`damaged chunk before ${reader.at}`);
    const type = body.toString("latin1", 0, 4);
    yield { type, data: body.subarray(4) };
    if (type === "IEND") return;
  }
}
```

```js
import { makePng, chunks } from "./png.mjs";
import { Reader } from "./reader.mjs";
import { inflateSync } from "node:zlib";

const png = makePng(40, 20, [255, 0, 0]);
for (const { type, data } of chunks(png)) {
  if (type === "IHDR") {
    const header = new Reader(data);
    console.log(type, header.u32("width"), "x", header.u32("height"), "depth", header.u8("depth"));
  } else if (type === "IDAT") console.log(type, data.length, "bytes, unpacked", inflateSync(data).length);
  else console.log(type);
}
const attempt = (name, bytes) => {
  try {
    console.log(name, [...chunks(bytes)].length, "chunks");
  } catch ({ name: kind, message }) {
    console.log(`${name}: ${kind}: ${message}`);
  }
};
attempt("half of it", png.subarray(0, 50));
const flipped = Buffer.from(png);
flipped[45] ^= 1;
attempt("one bit flipped", flipped);
attempt("a letter", Buffer.from("Dear friend, hello"));
```

```text
IHDR 40 x 20 depth 8
IDAT 36 bytes, unpacked 2420
IEND
half of it: FormatError: chunk: need 40 bytes at 37, have 13
one bit flipped: FormatError: damaged chunk before 81
a letter: FormatError: this is not a PNG file
```

Це справжній PNG: його відкриє будь-який переглядач.

Чотири рішення PNG варті запозичення:

1. **Підпис** — чуже впізнають відразу.
2. **Вид + довжина** на кожному шматку — незнайомий можна **пропустити**. Тому формат росте вже тридцять років.
3. **Контрольна сума на шматок** — помилку знаходять там, де вона є.
4. **Явний кінець** — відрізняє «все» від «обірвано».

## 4. Цілком чи частинами

Контрольну суму рахують, але вона захищає лише від **випадку**. Той, хто змінив дані навмисно, перерахує й суму. Від нього — підпис ключем (HMAC), [[10 Криптографія і стиснення]].

А ще перевірка стиснутого. Кілька кілобайтів можуть розпакуватися в гігабайти, тож чужому ставлять стелю:

```js
import { deflateSync, inflateSync } from "node:zlib";

const bomb = deflateSync(Buffer.alloc(50_000_000));
console.log(bomb.length, "bytes");
try {
  inflateSync(bomb, { maxOutputLength: 1_000_000 });
} catch ({ code }) {
  console.log(code);
}
```

```text
48610 bytes
ERR_BUFFER_TOO_LARGE
```

## 5. Недовіра до кожного числа

Файл — чужий вхід. Кожне число з нього може бути будь-яким:

| Поле | Напад чи збій | Захист |
|---|---|---|
| довжина 4 000 000 000 | `Buffer.alloc` з'їдає пам'ять | звірити із **залишком** до виділення |
| кількість записів 10⁹ | цикл на годину | `count * minSize <= left` |
| зсув на попереднє місце | безкінечний цикл | зсуви лише вперед, або стеля глибини |
| зсув за межу | чужі байти | перевірка в `take` |
| вид 250 | `undefined` у вашому коді | помилка або «пропустити» — свідомо |

```js
import { Reader } from "./reader.mjs";

const evil = Buffer.from("ffffffff01", "hex");
const naive = (bytes) => Array.from({ length: Math.min(bytes.readUInt32BE(0), 5_000_000) }, (_, i) => bytes[4 + i]).length;
console.log("naive parser built", naive(evil), "items from 5 bytes");
const careful = (bytes) => {
  const reader = new Reader(bytes);
  const count = reader.u32("count");
  if (count > reader.left) throw new RangeError(`${count} items cannot fit in ${reader.left} bytes`);
  return [...reader.take(count)];
};
try {
  careful(evil);
} catch ({ message }) {
  console.log(message);
}
```

```text
naive parser built 5000000 items from 5 bytes
4294967295 items cannot fit in 1 bytes
```

Стелю в п'ять мільйонів наївний розбирач дістав лише тут, щоб приклад дожив до кінця: без неї він просив би чотири мільярди. Правило: **виділяй не більше, ніж уже маєш**.

## 6. Власний формат

Збережімо виміри датчиків: час, номер, температура, примітка. Рішення по черзі:

```text
"SNSR"  версія u8  кількість u32
запис:  час u48 | датчик u16 | температура×100 i16 | довжина примітки u8 | примітка UTF-8
CRC-32 усього попереднього
```

- Порядок — BE: читабельний дамп, сортується.
- Температура цілим у сотих: 2 байти замість 8, без похибок дробу.
- Версія — **одразу**. Додати її потім неможливо: старі читачі про неї не знають.

`sensors.mjs`

```js
import { crc32 } from "node:zlib";
import { Reader, FormatError } from "./reader.mjs";

const magic = Buffer.from("SNSR");
export const encode = (records) => {
  const parts = [magic, Buffer.of(1)];
  const count = Buffer.alloc(4);
  count.writeUInt32BE(records.length);
  parts.push(count);
  for (const { time, sensor, celsius, note = "" } of records) {
    const text = Buffer.from(note);
    if (text.length > 255) throw new RangeError("note is longer than 255 bytes");
    const fixed = Buffer.alloc(11);
    fixed.writeUIntBE(time, 0, 6);
    fixed.writeUInt16BE(sensor, 6);
    fixed.writeInt16BE(Math.round(celsius * 100), 8);
    fixed.writeUInt8(text.length, 10);
    parts.push(fixed, text);
  }
  const body = Buffer.concat(parts);
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE(crc32(body));
  return Buffer.concat([body, sum]);
};
export const decode = (bytes) => {
  if (bytes.length < 13) throw new FormatError("too short");
  const reader = new Reader(bytes.subarray(0, -4));
  reader.expect(magic, "a sensor file");
  const version = reader.u8("version");
  if (version !== 1) throw new FormatError(`version ${version} is newer than this program`);
  if (crc32(bytes.subarray(0, -4)) !== bytes.readUInt32BE(bytes.length - 4)) throw new FormatError("damaged file");
  const count = reader.u32("count");
  if (count * 11 > reader.left) throw new FormatError(`${count} records do not fit`);
  const records = Array.from({ length: count }, () => {
    const time = reader.take(6, "time").readUIntBE(0, 6);
    const sensor = reader.u16("sensor");
    const celsius = reader.take(2, "temperature").readInt16BE() / 100;
    return { time, sensor, celsius, note: reader.text(reader.u8("note length"), "note") };
  });
  if (reader.left) throw new FormatError(`${reader.left} extra bytes`);
  return records;
};
```

```js
import { isDeepStrictEqual } from "node:util";
import { encode, decode } from "./sensors.mjs";

const records = Array.from({ length: 1000 }, (_, i) => ({ time: 1798761600000 + i * 60000, sensor: i % 7, celsius: Math.round(Math.sin(i / 50) * 2000) / 100, note: i % 100 ? "" : "перевірка" }));
const bytes = encode(records);
console.log("round trip:", isDeepStrictEqual(decode(bytes), records), "| size:", bytes.length, "| JSON:", Buffer.byteLength(JSON.stringify(records)));
console.log(bytes.subarray(0, 24));
const outcomes = {};
for (let at = 0; at < 400; at++) {
  const bad = Buffer.from(bytes);
  bad[at] ^= 1 << at % 8;
  try {
    decode(bad);
    outcomes.accepted = (outcomes.accepted ?? 0) + 1;
  } catch ({ name }) {
    outcomes[name] = (outcomes[name] ?? 0) + 1;
  }
}
console.log("one flipped bit, 400 places:", outcomes);
const cuts = Array.from({ length: bytes.length }, (_, size) => bytes.subarray(0, size)).filter((part) => {
  try {
    return decode(part);
  } catch ({ name }) {
    return name !== "FormatError";
  }
});
console.log("cut anywhere, silently accepted or crashed otherwise:", cuts.length);
```

```text
round trip: true | size: 11193 | JSON: 60160
<Buffer 53 4e 53 52 01 00 00 03 e8 01 a2 ce 8b d4 00 00 00 00 00 12 d0 bf d0 b5>
one flipped bit, 400 places: { FormatError: 400 }
cut anywhere, silently accepted or crashed otherwise: 0
```

Такі перевірки — **частина формату**: туди й назад; зіпсуй кожне місце; обріж у кожному місці. Вони знаходять більше за десяток придуманих прикладів.

## 7. Як формат старіє

- **Нове поле** у записі зламає старого читача. Звідси прийом PNG і Protocol Buffers: кожне поле несе **вид і довжину**, незнайоме пропускають.
- **Важливе чи ні?** У PNG велика перша літера виду означає «без цього не показуй», мала — «можна пропустити». Без такого знака старий читач не знає, чи має право мовчати.
- **Не використовуйте номер поля вдруге.** Старі файли лежать.
- **Опис — частина коду.** Формат без документа через рік не прочитає й автор.

## Ключовий приклад: файл відкривається в нас і не відкривається в клієнта

`FormatError: chunk: need 218103808 bytes at 12`.

**Спосіб 1 — розкласти число.** 218 103 808 = `0d 00 00 00`. Це ж 13 (`0d`), записане задом наперед!

**Спосіб 2 — дамп.** `89 50 4e 47 … 0d 00 00 00 49 48 44 52`. IHDR завжди має довжину 13; старший байт мав бути останнім.

**Спосіб 3 — перевірити здогад.**

```js
const field = Buffer.from("0d000000", "hex");
console.log(field.readUInt32BE(0), field.readUInt32LE(0), field.readUInt32BE(0).toString(16));
```

```text
218103808 13 d000000
```

Програма клієнта записала довжину в порядку свого процесора. Винен записувач, а не читач.

**Урок:** неймовірно велике число в помилці спершу покажіть шістнадцятково. Майже завжди видно, що воно **перевернуте**, **від'ємне** або це **чотири літери тексту**.

## Кілька способів зрозуміти

- **Квиток.** Місце поля важить більше, ніж його вигляд: «17» — це ряд чи місце, залежно де надруковано.
- **Валіза з написом ваги.** «Вид і довжина» дозволяє переставити чужу валізу, не відкриваючи.
- **Договір із майбутнім.** Версія — єдине, що можна сказати програмі, якої ще немає.

## Передбачте

1. У PNG дописали нуль після IEND.

*Міркування:* наш читач зупиниться на IEND і не помітить. Суворіший поскаржився б. Обидва рішення законні, але обирати треба свідомо.

2. Довжина примітки — 255 **байтів**. Скільки це українських літер?

*Міркування:* 127.

3. CRC збігся. Чи файл від нас?

*Міркування:* невідомо: суму вміє порахувати кожен.

## Типові помилки

| Помилка | Наслідок |
|---|---|
| немає версії | перша зміна ламає все |
| виділити пам'ять за чужим числом | падіння від п'яти байтів |
| зсуви руками по всьому коду | зміна одного поля зсуває решту |
| перевіряти суму після розбору | розбирали зіпсоване |
| пропускати незнайоме мовчки | втрачено важливе |

## Шпаргалка

- Підпис · версія · вид+довжина · сума · кінець.
- Одне місце для перевірки меж.
- Не виділяти більше, ніж лишилося.
- Тести: туди-назад, кожен біт, кожен розріз.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Навіщо файлові підпис, якщо є розширення?

**2.** Чим «вид + довжина» краще за самий «вид»?

**3.** Чому дробову температуру записано цілим?

### Рівень 2. Розуміння

**4.** Чому версію перевіряють **до** контрольної суми?

**5.** Файл на 10 ГБ. Що в нашому форматі заважає читати його частинами?

**6.** Чому CRC ловить усі поодинокі перевернуті біти, а проста сума байтів — не завжди переставлені?

```js
import { crc32 } from "node:zlib";

const sum = (b) => b.reduce((a, x) => (a + x) % 256, 0);
const [a, b] = [Buffer.from("abcd"), Buffer.from("abdc")];
console.log(sum(a) === sum(b), crc32(a) === crc32(b));
```

### Рівень 3. Застосування

**7.** Прочитайте розмір GIF і BMP.

```js
const size = (b) => {
  if (b.toString("latin1", 0, 3) === "GIF") return [b.readUInt16LE(6), b.readUInt16LE(8)];
  if (b.toString("latin1", 0, 2) === "BM") return [b.readInt32LE(18), Math.abs(b.readInt32LE(22))];
  throw new TypeError("unknown picture");
};
const gif = Buffer.from("474946383961800240010000", "hex");
const bmp = Buffer.alloc(54);
bmp.write("BM");
bmp.writeInt32LE(640, 18);
bmp.writeInt32LE(-480, 22);
console.log(size(gif), size(bmp));
```

**8.** Розберіть послідовність «вид u8, довжина u16, дані», пропускаючи незнайоме.

```js
import { Reader } from "./reader.mjs";

const known = { 1: (r) => ["name", r.text(r.left)], 2: (r) => ["age", r.u8()] };
const parse = (bytes) => {
  const reader = new Reader(bytes);
  const fields = [];
  while (reader.left) {
    const kind = reader.u8("kind");
    const body = new Reader(reader.take(reader.u16("length"), "field"));
    if (known[kind]) fields.push(known[kind](body));
  }
  return Object.fromEntries(fields);
};
console.log(parse(Buffer.from("010003416e6e" + "630002ffff" + "0200011e", "hex")));
```

**9.** Напишіть WAV: секунда тону 440 Гц, 8000 відліків, 16 бітів, моно.

```js
import { writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const rate = 8000;
const sound = Buffer.alloc(rate * 2);
for (let i = 0; i < rate; i++) sound.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 12000), i * 2);
const header = Buffer.alloc(44);
header.write("RIFF", 0);
header.writeUInt32LE(36 + sound.length, 4);
header.write("WAVEfmt ", 8);
header.writeUInt32LE(16, 16);
header.writeUInt16LE(1, 20);
header.writeUInt16LE(1, 22);
header.writeUInt32LE(rate, 24);
header.writeUInt32LE(rate * 2, 28);
header.writeUInt16LE(2, 32);
header.writeUInt16LE(16, 34);
header.write("data", 36);
header.writeUInt32LE(sound.length, 40);
writeFileSync("tone.wav", Buffer.concat([header, sound]));
console.log(execFileSync("file", ["tone.wav"]).toString().trim());
```

### Відповіді

1. Розширення міняють і гублять. Підпис — у самих даних.

2. Незнайоме можна перескочити.

3. Менше місця й точне десяткове значення; межа — ±327,67.

4. Нова версія може рахувати суму інакше. Тоді повідомлення «файл пошкоджено» збрехало б: насправді стара програма.

5. Одна сума на весь файл і кількість на початку: дописати чи перевірити частину не можна. Потрібні блоки зі своєю сумою.

6. `true false` — додавання не зважає на порядок. CRC — остача від ділення, у якій місце кожного біта має вагу.

7. `[ 640, 320 ] [ 640, 480 ]` — від'ємна висота BMP означає «рядки згори вниз» — знак тут несе зміст, тож читати треба саме `Int32`.

8. `{ name: 'Ann', age: 30 }` — вид `0x63` невідомий, але його довжина дозволяє рушити далі. Кожне поле читають власним обмеженим читачем: воно не вилізе на сусіднє.

9. `tone.wav: RIFF (little-endian) data, WAVE audio, Microsoft PCM, 16 bit, mono 8000 Hz` — чужа програма `file` упізнала наш звук. Порядок тут LE: формат народився на процесорах Intel.
