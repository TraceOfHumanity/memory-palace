# Кадри: як знайти межі в потоці байтів

Відправили три повідомлення — прийшло два шматки: перше з половиною другого і решта. Ніхто не помилився: потік обіцяє **порядок і цілість байтів**, а про повідомлення не знає нічого. Навчити його — задача споживача, і зветься вона поділом на кадри (framing). За нею стоять усі протоколи й формати файлів, а способів лише чотири.

Пов'язані нотатки: [02-readable-streams.md](02-readable-streams.md), [05-duplex-and-transform.md](05-duplex-and-transform.md), [01-bytes-and-buffers.md](../buffers/01-bytes-and-buffers.md), [14-streams-project-log-analyzer.md](14-streams-project-log-analyzer.md), [[Потоки Node.js — зміст]].

---

## 1. Чотири способи позначити межу

| Спосіб | Приклад | Сильне | Слабке |
|---|---|---|---|
| **Роздільник** | рядки, NDJSON, CSV | читає людина, легко дописати | роздільник усередині даних |
| **Довжина попереду** | протоколи баз, кадри WebSocket | швидко, дані будь-які | довжину треба знати наперед; зіпсував одну — утратив усе |
| **Сталий розмір** | блоки диска, двійкові записи | доступ за номером | марнує місце |
| **Граматика** | JSON, XML | виразно | потрібен повний розбирач |

Життєві формати їх змішують. HTTP: заголовки — роздільником, тіло — довжиною або шматками, де кожен має власну довжину.

Хоч який спосіб, будова розбирача однакова:

```text
хвіст + новий шматок → вийняти всі повні кадри → решту в хвіст
кінець потоку → чи порожній хвіст? якщо ні — або останній кадр, або обрив
```

Чотири питання, на які мусить відповісти кожен: де межа? що робити з неповним? **яка найбільша довжина**? що означає кінець посередині?

## 2. Межа літери: `StringDecoder`

Перш ніж шукати рядки, треба правильно дістати літери. У UTF-8 кирилична займає два байти, емодзі — чотири, і шматок може розрізати їх будь-де.

```js
import { StringDecoder } from "node:string_decoder";

const bytes = Buffer.from("кіт 🐈");
const cut = (size) => Array.from({ length: Math.ceil(bytes.length / size) }, (_, i) => bytes.subarray(i * size, i * size + size));
const decoder = new StringDecoder("utf8");
console.log("naive:  ", JSON.stringify(cut(3).map((part) => part.toString())));
console.log("decoder:", JSON.stringify([...cut(3).map((part) => decoder.write(part)), decoder.end()]));
const web = new TextDecoder("utf-8", { fatal: true });
console.log("web:    ", JSON.stringify([...cut(3).map((part) => web.decode(part, { stream: true })), web.decode()]));
```

```text
naive:   ["к�","�т"," �","��"]
decoder: ["к","іт"," ","🐈",""]
web:     ["к","іт"," ","🐈",""]
```

Декодер притримує неповну літеру до наступного шматка. `end()` віддає, що лишилося; якщо це обрубок — знак заміни. `TextDecoder` із `fatal: true` натомість кине помилку: для даних, що мають бути правильними, це чесніше.

Є красива властивість UTF-8, яка дозволяє часто обійтися без декодера: **байти до 128 ніколи не трапляються всередині довших літер**. Тому шукати `\n` (10) чи `,` (44) можна просто в байтах, а перетворювати на текст уже цілий рядок.

## 3. Рядки

Три деталі, які відрізняють справжній розбирач від навчального: `\r\n`, останній рядок без `\n`, стеля довжини. І одна про швидкість: склеювати хвіст щоразу заново — **квадратично**, якщо рядок довгий, а шматки малі.

```js
import { Transform } from "node:stream";

const splitLines = ({ maxBytes = 64 * 1024 } = {}) => {
  let parts = [];
  let held = 0;
  const take = (last) => {
    const line = parts.length ? Buffer.concat([...parts, last]) : last;
    parts = [];
    held = 0;
    return line.toString("utf8", 0, line.at(-1) === 13 ? line.length - 1 : line.length);
  };
  return new Transform({
    readableObjectMode: true,
    transform(chunk, _, done) {
      let from = 0;
      for (let at; (at = chunk.indexOf(10, from)) >= 0; from = at + 1) this.push(take(chunk.subarray(from, at)));
      const rest = chunk.subarray(from);
      held += rest.length;
      if (held > maxBytes) return done(new Error(`line is longer than ${maxBytes} bytes`));
      if (rest.length) parts.push(Buffer.from(rest));
      done();
    },
    flush(done) {
      if (held) this.push(take(Buffer.alloc(0)));
      done();
    },
  });
};
const run = (text, size, options) => {
  const lines = splitLines(options);
  const bytes = Buffer.from(text);
  for (let i = 0; i < bytes.length; i += size) lines.write(bytes.subarray(i, i + size));
  lines.end();
  return lines.toArray();
};
const text = "перший\r\nsecond\n\nостанній";
const results = new Set();
for (let size = 1; size <= 50; size++) results.add(JSON.stringify(await run(text, size)));
console.log([...results]);
console.log(await run("x".repeat(100), 10, { maxBytes: 50 }).catch((error) => error.message));
```

```text
[ '["перший","second","","останній"]' ]
line is longer than 50 bytes
```

П'ятдесят способів порізати — один результат. Хвіст тримаємо **списком** частин і склеюємо раз, коли рядок готовий.

`Buffer.from(rest)` — копія — тут навмисна: інакше кілька байтів хвоста тримали б у пам'яті весь шматок.

Готовий інструмент — `readline`:

```js
for await (const line of createInterface({ input, crlfDelay: Infinity })) …
```

Зручно й досить для більшості. Але стелі довжини в нього немає, тому для ненадійного входу потрібен власний розбирач.

## 4. NDJSON: найкращий формат для потоків

Звичайний JSON-масив незручний: поки не побачив `]`, не знаєш, чи він правильний; дописати в кінець не можна; обірваний файл нечитний цілком. NDJSON — **один JSON на рядок** — усе це лагодить: `\n` усередині JSON-рядка завжди записано як `\\n`, тож роздільник однозначний.

```js
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createInterface } from "node:readline";

const stringify = async function* (source) {
  for await (const value of source) yield `${JSON.stringify(value)}\n`;
};
const parse = (onBad) =>
  async function* (source) {
    let number = 0;
    for await (const line of createInterface({ input: Readable.from(source, { objectMode: false }), crlfDelay: Infinity })) {
      number++;
      if (!line.trim()) continue;
      let value;
      try {
        value = JSON.parse(line);
      } catch (error) {
        onBad(number, error);
        continue;
      }
      yield value;
    }
  };
const text = (await Array.fromAsync(stringify([{ id: 1, note: "two\nlines" }, { id: 2 }]))).join("");
console.log(text);
const bad = [];
console.log(await pipeline([text.slice(0, 12), text.slice(12), "{broken\n", '{"id":3}'], parse((line) => bad.push(line)), (rows) => Array.fromAsync(rows)), { bad });
```

```text
{"id":1,"note":"two\nlines"}
{"id":2}

[ { id: 1, note: 'two\nlines' }, { id: 2 }, { id: 3 } ] { bad: [ 3 ] }
```

Один зіпсований рядок коштує одного запису, а не всього файлу. Саме тому журнали серверів, вивантаження баз і відповіді мовних моделей частинами — майже завжди по рядках.

## 5. CSV: коли роздільник буває всередині

`line.split(",")` — правильно до першого клієнта на ім'я `Smith, John`. У CSV поле в лапках може містити кому, лапки (подвоєні) і навіть **перенесення рядка**. Отже, ділити на рядки наперед не можна: межу рядка визначає граматика. Потрібен скінченний автомат.

```text
             ,  → кінець поля
           ┌──────┐
 старт ──► поле ──┴─ \n → кінець запису
   │ "
   ▼
 у лапках ── " ──► щойно була лапка ── " ──► (це одна лапка) ──► у лапках
   ▲  будь-що                     └── , або \n ──► кінець поля чи запису
```

```js
import { Transform } from "node:stream";

const parseCsv = () => {
  let row = [];
  let field = "";
  let quoted = false;
  let afterQuote = false;
  let started = false;
  return new Transform({
    readableObjectMode: true,
    construct(done) {
      this.decoder = new TextDecoder();
      done();
    },
    transform(chunk, _, done) {
      for (const char of this.decoder.decode(chunk, { stream: true })) {
        if (quoted && !afterQuote) {
          if (char === '"') afterQuote = true;
          else field += char;
          continue;
        }
        if (afterQuote) {
          afterQuote = false;
          if (char === '"') {
            field += char;
            continue;
          }
          quoted = false;
        }
        if (char === '"' && field === "") quoted = started = true;
        else if (char === ",") {
          row.push(field);
          field = "";
          started = true;
        } else if (char === "\n") {
          this.push([...row, field]);
          row = [];
          field = "";
          started = false;
        } else if (char !== "\r") {
          field += char;
          started = true;
        }
      }
      done();
    },
    flush(done) {
      if (quoted && !afterQuote) return done(new Error("quoted field is not closed"));
      if (started) this.push([...row, field]);
      done();
    },
  });
};
const run = (text, size = 1) => {
  const csv = parseCsv();
  const bytes = Buffer.from(text);
  for (let i = 0; i < bytes.length; i += size) csv.write(bytes.subarray(i, i + size));
  csv.end();
  return csv.toArray();
};
const text = 'name,note\n"Smith, John","says ""hi"""\r\nОля,"two\nlines"';
console.log(await run(text));
const same = await Promise.all(Array.from({ length: 60 }, async (_, i) => JSON.stringify(await run(text, i + 1))));
console.log("any cut gives the same:", new Set(same).size === 1);
console.log(await run('a,"never closed').catch((error) => error.message));
```

```text
[
  [ 'name', 'note' ],
  [ 'Smith, John', 'says "hi"' ],
  [ 'Оля', 'two\nlines' ]
]
any cut gives the same: true
quoted field is not closed
```

Помітьте `afterQuote`: лапка на самому **кінці шматка** ще нічого не означає — може, за нею друга. Стан доживає до наступного шматка. Саме на цій деталі ламаються розбирачі, що «заглядають на символ уперед»: уперед може не бути нічого.

## 6. Довжина попереду

Двійкові протоколи кладуть перед повідомленням його розмір. Роздільник не потрібен, дані — будь-які байти, а пам'ять можна виділити одразу.

```js
import { Duplex, Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const encode = async function* (messages) {
  for await (const message of messages) {
    const body = Buffer.from(message);
    const head = Buffer.alloc(4);
    head.writeUInt32BE(body.length);
    yield Buffer.concat([head, body]);
  }
};
const decode = (maxLength = 1024) =>
  async function* (source) {
    let held = Buffer.alloc(0);
    for await (const chunk of source) {
      held = Buffer.concat([held, chunk]);
      while (held.length >= 4) {
        const length = held.readUInt32BE();
        if (length > maxLength) throw new Error(`frame of ${length} bytes, the limit is ${maxLength}`);
        if (held.length < 4 + length) break;
        yield held.subarray(4, 4 + length);
        held = held.subarray(4 + length);
      }
    }
    if (held.length) throw new Error(`cut in the middle of a frame, ${held.length} bytes left`);
  };
const chop = (size) =>
  async function* (source) {
    for await (const chunk of source) for (let i = 0; i < chunk.length; i += size) yield chunk.subarray(i, i + size);
  };
const strings = async (frames) => (await Array.fromAsync(frames)).map(String);
console.log(await pipeline(["hi", "", "line\nbreak"], encode, chop(3), decode(), strings));
console.log(await pipeline([Buffer.from("GET / HTTP/1.1\r\n")], decode(), strings).catch((error) => error.message));
console.log(await pipeline([Buffer.from([0, 0, 0, 9, 1, 2])], decode(), strings).catch((error) => error.message));
```

```text
[ 'hi', '', 'line\nbreak' ]
frame of 1195725856 bytes, the limit is 1024
cut in the middle of a frame, 6 bytes left
```

Другий рядок виводу повчальний: хтось надіслав HTTP на порт двійкового протоколу. Перші чотири байти `GET ` — це число 1 195 725 856. Без межі сервер спробував би виділити більше за гігабайт. Перевірка довжини **до** виділення пам'яті — не прикраса.

А третій — різниця між «кінець» і «обрив»: потік скінчився, а обіцяних дев'яти байтів немає. Розбирач мусить про це сказати, інакше обірване завантаження виглядатиме як успішне.

## 7. Граматика: JSON, що не вміщується

Масив на мільйон записів однією відповіддю, і формат змінити не можна. Повний потоковий розбирач JSON великий, але для окремого випадку — масив об'єктів на верхньому рівні — досить рахувати глибину дужок, пам'ятаючи про рядки й екранування:

```js
import { pipeline } from "node:stream/promises";

const arrayItems = async function* (source) {
  const decoder = new TextDecoder();
  let item = "";
  let depth = 0;
  let inString = false;
  let escaped = false;
  for await (const chunk of source) {
    for (const char of decoder.decode(Buffer.from(chunk), { stream: true })) {
      if (depth >= 2) item += char;
      if (inString) {
        if (escaped) escaped = false;
        else if (char === "\\") escaped = true;
        else if (char === '"') inString = false;
        continue;
      }
      if (char === '"') inString = true;
      else if (char === "[" || char === "{") {
        if (++depth === 2) item = char;
      } else if (char === "]" || char === "}") {
        if (--depth === 1) {
          yield JSON.parse(item);
          item = "";
        }
      }
    }
  }
  if (depth) throw new Error("JSON ended too early");
};
const json = JSON.stringify([{ id: 1, tags: ["a", "}"] }, { id: 2, text: 'quote " and ]' }, { id: 3, in: { deep: [1] } }]);
const bytes = Buffer.from(json);
const pieces = Array.from({ length: Math.ceil(bytes.length / 7) }, (_, i) => bytes.subarray(i * 7, i * 7 + 7));
console.log(await pipeline(pieces, arrayItems, (items) => Array.fromAsync(items)));
console.log(await pipeline([json.slice(0, 40)], arrayItems, (items) => Array.fromAsync(items)).catch((error) => error.message));
```

```text
[
  { id: 1, tags: [ 'a', '}' ] },
  { id: 2, text: 'quote " and ]' },
  { id: 3, in: { deep: [Array] } }
]
JSON ended too early
```

Межу кожного елемента знаходить лічильник, а сам елемент розбирає справжній `JSON.parse`. Пам'ять — на один запис. Обмеження чесно назвіть: числа й рядки просто в масиві цей код пропустить. Для всього іншого беріть готову бібліотеку.

## 8. Який формат вибрати, якщо вирішуєте ви

- Читатиме людина або командний рядок → NDJSON.
- Двійкові дані, багато дрібних повідомлень → довжина попереду.
- Обмін із таблицями → CSV, але з **готовим** розбирачем і на читання, і на запис.
- Один великий об'єкт → не потік.

І подумайте про **відновлення**. У рядковому форматі після пошкодження можна знайти наступний `\n` і йти далі. У форматі з довжинами загублений байт зсуває все: далі самий шум. Тому серйозні двійкові формати додають мітку початку кадру й контрольну суму.

## Ключовий приклад: розрізаний рядок

`id=7;name=Оля\nid=8;name=Ян\n`, шматки по 9 байтів. Дістати записи.

**Спосіб 1 — зібрати все, потім ділити.** Правильно й просто; пам'ять = дані. Для запиту до мегабайта — найкраще.

**Спосіб 2 — рядковий хвіст із декодером.**

**Спосіб 3 — шукати `\n` у байтах, декодувати готовий рядок.** Декодер не потрібен: `\n` не буває всередині літери.

```js
const bytes = Buffer.from("id=7;name=Оля\nid=8;name=Ян\n");
const chunks = Array.from({ length: Math.ceil(bytes.length / 9) }, (_, i) => bytes.subarray(i * 9, i * 9 + 9));
const record = (line) => Object.fromEntries(line.split(";").map((pair) => pair.split("=")));

const whole = Buffer.concat(chunks).toString().trimEnd().split("\n").map(record);

const decoder = new TextDecoder();
const byText = [];
let tail = "";
for (const chunk of chunks) {
  const lines = (tail + decoder.decode(chunk, { stream: true })).split("\n");
  tail = lines.pop();
  byText.push(...lines.map(record));
}

const byBytes = [];
let held = Buffer.alloc(0);
for (const chunk of chunks) {
  held = Buffer.concat([held, chunk]);
  for (let at; (at = held.indexOf("\n")) >= 0; held = held.subarray(at + 1)) byBytes.push(record(held.toString("utf8", 0, at)));
}
console.log(byBytes);
console.log(new Set([whole, byText, byBytes].map((rows) => JSON.stringify(rows))).size === 1);
```

```text
[ { id: '7', name: 'Оля' }, { id: '8', name: 'Ян' } ]
true
```

**Урок:** спершу спитайте, на якому рівні шукати межу — у байтах чи в літерах. У байтах — менше роботи й менше способів зіпсувати.

## Кілька способів зрозуміти

- **Телеграфна стрічка.** Літери йдуть суцільно, а речення видно лише завдяки слову STOP. Роздільник — домовленість, а не властивість дроту.
- **Потяг без вагонів.** Байти — суцільна стрічка; кадри — фарба на ній. Ножиці (шматки) ріжуть, не дивлячись на фарбу.
- **Автомат.** Розбирач — це стан плюс правило «стан і символ дають новий стан». Межа шматка автомата не обходить: він просто чекає наступного символу.

## Передбачте

1. Рядок закінчується рівно на межі шматка. Чи буде зайвий порожній?

*Міркування:* ні, якщо порожній хвіст у `flush` не видавати.

2. `\r` в одному шматку, `\n` у наступному.

*Міркування:* `\r` чекає в хвості й прибирається, коли рядок готовий. Розбирач, що ділить за `/\r?\n/` у кожному шматку окремо, його залишить.

3. Довжину кадру записали числом літер, а не байтів.

*Міркування:* з латиницею працює, з першою кириличною літерою все зсунеться.

4. NDJSON-файл обірвався посеред рядка.

*Міркування:* усі записи, крім останнього, цілі. Останній — помилка розбору, і її видно.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `split("\n")` у шматку | розрізані рядки | хвіст |
| Немає стелі довжини | пам'ять закінчилася | `maxLength` |
| `split(",")` для CSV | поля з комою | автомат або бібліотека |
| Мовчати про хвіст наприкінці | обрив = успіх | помилка у `flush` |
| `Buffer.concat` на кожен малий шматок | квадратичний час | список частин |

## Шпаргалка

- Межа: роздільник, довжина, сталий розмір, граматика.
- Хвіст + шматок → кадри + новий хвіст.
- `\n` безпечно шукати в байтах UTF-8.
- Перевірка: той самий вхід, порізаний усіма способами.

## Задачі для закріплення

### Рівень 1. Основи

**1.** TCP доставив `"PIN"` і `"GPING"`. Скільки повідомлень надіслали?

**2.** Чому NDJSON безпечно ділити за `\n`, хоча в тексті записів бувають перенесення?

**3.** Чому шукати кому в байтах UTF-8 безпечно, а в UTF-16 — ні?

**4.** Скільки нечитних знаків дасть наївне `toString`, якщо `"Оля"` порізати по одному байту?

```js
const naive = [...Buffer.from("Оля")].map((byte) => Buffer.from([byte]).toString()).join("");
console.log(naive.length, naive === "\ufffd".repeat(6));
```

### Рівень 2. Розуміння

**5.** Розбирач рядків пройшов усі тести, але тести подають текст одним шматком. Чого вони не перевіряють?

**6.** Чому після пошкодження двійкового формату з довжинами неможливо «пропустити один запис»?

**7.** Сервер приймає рядки без стелі довжини. Опишіть атаку.

**8.** Що не так: `held = Buffer.concat([held, chunk])` для кадру на 100 МБ і шматків по 64 КіБ?

### Рівень 3. Застосування

**9.** Напишіть генератор кадрів сталого розміру, що повідомляє про обрив.

```js
import { pipeline } from "node:stream/promises";

const fixed = (size) =>
  async function* (source) {
    let held = Buffer.alloc(0);
    for await (const chunk of source) {
      held = Buffer.concat([held, chunk]);
      while (held.length >= size) {
        yield held.subarray(0, size);
        held = held.subarray(size);
      }
    }
    if (held.length) throw new Error(`${held.length} bytes left`);
  };
const run = (...parts) => pipeline(parts.map((part) => Buffer.from(part)), fixed(4), async (frames) => (await Array.fromAsync(frames)).map(String));
console.log(await run("ab", "cdef", "gh"));
console.log(await run("abcde").catch((error) => error.message));
```

**10.** Розберіть події сервера (Server-Sent Events): блоки через порожній рядок, поля `event:` і `data:`.

```js
import { createInterface } from "node:readline";
import { Readable } from "node:stream";

const events = async function* (source) {
  let event = { type: "message", data: [] };
  for await (const line of createInterface({ input: Readable.from(source, { objectMode: false }), crlfDelay: Infinity })) {
    if (line === "") {
      if (event.data.length) yield { type: event.type, data: event.data.join("\n") };
      event = { type: "message", data: [] };
      continue;
    }
    const [, name, value] = /^([^:]*):? ?(.*)$/.exec(line);
    if (name === "data") event.data.push(value);
    if (name === "event") event.type = value;
  }
};
console.log(await Array.fromAsync(events(["event: pri", "ce\ndata: 10\n\n: comment\nda", "ta: a\ndata: b\n\ndata: cut"])));
```

**11.** Напишіть `toCsv` — перетворення об'єктів на CSV з правильними лапками.

```js
import { pipeline } from "node:stream/promises";

const cell = (value) => {
  const text = value == null ? "" : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};
const toCsv = async function* (rows) {
  let columns;
  for await (const row of rows) {
    if (!columns) {
      columns = Object.keys(row);
      yield `${columns.map(cell).join(",")}\n`;
    }
    yield `${columns.map((column) => cell(row[column])).join(",")}\n`;
  }
};
console.log(await pipeline([{ id: 1, note: 'a "b", c' }, { id: 2, note: null }], toCsv, async (lines) => (await Array.fromAsync(lines)).join("")));
```

### Відповіді

1. Невідомо: може, два `PING`. Без домовленості про межу питання не має відповіді.

2. `JSON.stringify` записує їх як `\n` із двох символів; справжнього байта 10 всередині не буває.

3. В UTF-8 усі байти довших літер ≥ 128. В UTF-16 байт 44 може бути половиною іншої літери.

4. `6 true` — шість: кожна з трьох літер — два байти, і кожна половина стала знаком заміни.

5. Саме того, заради чого розбирач писали: хвостів, розрізаних літер, `\r|\n` на межі.

6. Довжина зіпсованого невідома, тож невідомо, де починається наступний. Потрібна мітка синхронізації.

7. Надсилати байти без `\n`. Хвіст росте, доки не скінчиться пам'ять. Стеля й термін бездіяльності закривають обидві вади.

8. 1600 склеювань, кожне копіює все накопичене: близько 80 ГБ копіювання. Список частин і одне склеювання — 100 МБ.

9. Вивід:

   ```text
   [ 'abcd', 'efgh' ]
   1 bytes left
   ```

   Сталий розмір — найпростіший із кадрів: межу видно з арифметики.

10. `[ { type: 'price', data: '10' }, { type: 'message', data: 'a\nb' } ]` — незавершений останній блок викидають: за правилами формату подія настає лише після порожнього рядка.

11. Вивід:

   ```text
   id,note
   1,"a ""b"", c"
   2,
   ```

   Стовпці беруться з першого рядка. Для файлу, який відкриють у табличному редакторі, зважте й на клітинки, що починаються з `=`, `+`, `-`, `@`: редактор може прийняти їх за формулу.
