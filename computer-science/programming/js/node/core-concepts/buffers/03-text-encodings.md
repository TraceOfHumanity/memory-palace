# Текст у байтах: кодування без магії

У базі лежить `Ð¿ÑÐ¸Ð²ÑÑ`, у назві файлу — `��`, а одне й те саме ім'я «Олексій» не знаходиться пошуком, хоча на екрані літера в літеру те саме. Три різні хвороби з одним коренем: текст — це **домовленість**, як числа стають байтами, і десь дорогою дві сторони домовилися про різне.

Пов'язані нотатки: [01-bytes-and-buffers.md](01-bytes-and-buffers.md), [07-framing-and-parsing.md](../streams/07-framing-and-parsing.md), [рядки](../../../common/data-structures/String/string.md), [[Буфери Node.js — зміст]].

---

## 1. Три поверхи

1. **Символ → номер.** Юнікод дає кожному знакові номер (code point): `A` — U+0041, `ї` — U+0457, 😀 — U+1F600. Місця — понад мільйон.
2. **Номер → байти.** Це й є кодування: UTF-8, UTF-16, windows-1251…
3. **Байти → файл, мережа.**

Змішують їх завжди на другому поверсі. Вислів «файл у Юнікоді» неповний: у **якому** кодуванні?

```js
for (const sign of ["A", "ї", "€", "😀"]) {
  console.log(sign, `U+${sign.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}`, "| utf8:", Buffer.from(sign).toString("hex"), "| utf16le:", Buffer.from(sign, "utf16le").toString("hex"), "| length:", sign.length);
}
```

```text
A U+0041 | utf8: 41 | utf16le: 4100 | length: 1
ї U+0457 | utf8: d197 | utf16le: 5704 | length: 1
€ U+20AC | utf8: e282ac | utf16le: ac20 | length: 1
😀 U+1F600 | utf8: f09f9880 | utf16le: 3dd800de | length: 2
```

## 2. UTF-8 власноруч

Номер до мільйона потребує 21 біта. Писати завжди чотири байти — марнотратно: англійський текст виріс би вчетверо. UTF-8 робить довжину змінною, а перший байт каже, **скільки** їх:

| Номери | Бітів | Байти |
|---|---|---|
| до U+007F | 7 | `0xxxxxxx` |
| до U+07FF | 11 | `110xxxxx 10xxxxxx` |
| до U+FFFF | 16 | `1110xxxx 10xxxxxx 10xxxxxx` |
| до U+10FFFF | 21 | `11110xxx 10xxxxxx 10xxxxxx 10xxxxxx` |

Візьмімо `ї` = U+0457 = `100 0101 0111`. Бітів 11: `10001` + `010111` → `110`**10001** `10`**010111** → `d1 97`.

```js
const encode = (point) => {
  if (point < 0x80) return [point];
  const count = point < 0x800 ? 2 : point < 0x10000 ? 3 : 4;
  const bytes = [];
  for (let i = 1; i < count; i++) {
    bytes.unshift(0x80 | (point & 0x3f));
    point >>>= 6;
  }
  return [((0xff00 >> count) & 0xff) | point, ...bytes];
};
const mine = Buffer.from([..."Aї€😀"].flatMap((sign) => encode(sign.codePointAt(0))));
console.log(mine, mine.equals(Buffer.from("Aї€😀")));
```

```text
<Buffer 41 d1 97 e2 82 ac f0 9f 98 80> true
```

Чому ця конструкція перемогла:

- **ASCII лишився собою.** Старі програми й протоколи працюють без змін.
- **Самосинхронізація.** Байт `10xxxxxx` — завжди продовження. Стали будь-де — відійдіть назад щонайбільше на три й знайдете початок літери.
- **Пошук у байтах чесний.** Жодна літера не є частиною іншої, тож `\n` чи `,` шукають, не декодуючи.
- **Порядок байтів збігається з порядком номерів.** `Buffer.compare` сортує так само, як за code point.
- Немає питання «старший чи молодший байт першим».

## 3. Чому в рядка довжина інша

Рядки JavaScript — UTF-16: одиниці по 16 бітів. Знаки понад U+FFFF займають **дві** (сурогатна пара). Тому в одного тексту чотири довжини:

```js
const lengths = (text) => ({
  "units (length)": text.length,
  "code points": [...text].length,
  "what a human sees": [...new Intl.Segmenter("uk", { granularity: "grapheme" }).segment(text)].length,
  "utf8 bytes": Buffer.byteLength(text),
});
for (const text of ["cat", "їжак", "😀", "👨‍👩‍👧"]) console.log(text, lengths(text));
```

```text
cat {
  'units (length)': 3,
  'code points': 3,
  'what a human sees': 3,
  'utf8 bytes': 3
}
їжак {
  'units (length)': 4,
  'code points': 4,
  'what a human sees': 4,
  'utf8 bytes': 8
}
😀 {
  'units (length)': 2,
  'code points': 1,
  'what a human sees': 1,
  'utf8 bytes': 4
}
👨‍👩‍👧 {
  'units (length)': 8,
  'code points': 5,
  'what a human sees': 1,
  'utf8 bytes': 18
}
```

`Content-Length`, межа стовпця в байтах, розмір кадру — **байти**: `Buffer.byteLength`, яка рахує, не створюючи буфера. Обмеження «до 20 знаків» для людини — графеми.

Самотня половина пари — не символ, і в UTF-8 її записати нічим:

```js
const half = "😀".slice(0, 1);
console.log(half.isWellFormed(), Buffer.from(half), half.toWellFormed() === "\ufffd");
```

```text
false <Buffer ef bf bd> true
```

## 4. Коли байти неправильні

`toString()` ніколи не падає: що не розібрав — замінив на `�` (U+FFFD). Зручно для показу, згубно для даних. Якщо вхід **мусить** бути текстом, вимагайте цього:

```js
import { isUtf8 } from "node:buffer";

const broken = Buffer.from([0x68, 0x69, 0xd1]);
console.log(JSON.stringify(broken.toString()), isUtf8(broken));
try {
  new TextDecoder("utf-8", { fatal: true }).decode(broken);
} catch ({ name, code }) {
  console.log(name, code);
}
console.log(isUtf8(Buffer.from([0xc0, 0xaf])), "overlong slash is refused");
```

```text
"hi�" false
TypeError ERR_ENCODING_INVALID_ENCODED_DATA
false overlong slash is refused
```

Останній рядок — урок безпеки. `c0 af` — це `/`, записаний довше, ніж треба. Колись декодери таке приймали, а перевірка шляху шукала лише `2f`, — і заборонена риска проходила повз неї. Тому стандарт дозволяє кожному номерові **рівно один** запис, а перевіряти треба **після** декодування.

Шматок може розрізати літеру навпіл. `toString()` зіпсує обидві половини; `StringDecoder` притримає хвіст:

```js
import { StringDecoder } from "node:string_decoder";

const bytes = Buffer.from("їжак");
const parts = [bytes.subarray(0, 3), bytes.subarray(3)];
const decoder = new StringDecoder("utf8");
console.log(parts.map(String).join(""), "|", parts.map((part) => decoder.write(part)).join("") + decoder.end());
```

```text
ї��ак | їжак
```

## 5. Чуже кодування: як з'являються «кракозябри»

До Юнікоду кожна мова мала таблицю на 256 знаків. Той самий байт `ef` — `п` у windows-1251, `О` у koi8-u й `ï` у latin1. Прочитали не тією таблицею — дістали кашу:

```js
const text = "привіт";
const utf8 = Buffer.from(text);
console.log("utf8 read as latin1:", utf8.toString("latin1").slice(0, 4), "…");
console.log("utf8 read as 1251:  ", new TextDecoder("windows-1251").decode(utf8));
const old = Buffer.from([0xef, 0xf0, 0xe8, 0xe2, 0xb3, 0xf2]);
console.log("1251 read as utf8:  ", old.toString());
console.log("1251 read as 1251:  ", new TextDecoder("windows-1251").decode(old));
console.log("1251 read as koi8:  ", new TextDecoder("koi8-u").decode(old));
```

```text
utf8 read as latin1: Ð¿Ñ …
utf8 read as 1251:   РїСЂРёРІС–С‚
1251 read as utf8:   �����
1251 read as 1251:   привіт
1251 read as koi8:   ОПХБЁР
```

Вигляд каші видає хворобу:

| Бачите | Сталося | Чи можна врятувати |
|---|---|---|
| `Ð¿Ñ€Ð¸` | UTF-8 прочитали як latin1 | так: записати назад як latin1, прочитати як UTF-8 |
| `РїСЂРё` | UTF-8 прочитали як 1251 | зазвичай так |
| `������` | старе кодування прочитали як UTF-8 | **ні**, байти втрачено; треба первинний файл |
| `??????` | записали в кодування, де таких літер нема | ні |

```js
const mojibake = Buffer.from("привіт").toString("latin1");
console.log(Buffer.from(mojibake, "latin1").toString());
```

```text
привіт
```

Це спрацьовує, бо `latin1` — взаємно однозначна: 256 байтів ↔ перші 256 номерів, нічого не губиться. Кириличного кодування для **запису** в Node немає: `TextEncoder` уміє лише UTF-8, `TextDecoder` — читати багато які. Писати в 1251 — власною таблицею (задача наприкінці).

Якщо кодування невідоме: перевірте `isUtf8`. Випадковий текст у 1251 майже ніколи не буває правильним UTF-8, тож «так» — майже певність.

## 6. BOM і UTF-16

Файли з Windows часом починаються з `ef bb bf` — мітки UTF-8 (BOM), невидимої, але справжньої:

```js
import { writeFileSync, readFileSync } from "node:fs";

writeFileSync("config.json", Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('{"a":1}')]));
const text = readFileSync("config.json", "utf8");
console.log(text.length, text.charCodeAt(0).toString(16));
try {
  JSON.parse(text);
} catch ({ message }) {
  console.log(message);
}
console.log(JSON.parse(text.replace(/^\uFEFF/, "")), JSON.parse(new TextDecoder().decode(readFileSync("config.json"))));
```

```text
8 feff
Unexpected token '﻿', "﻿{"a":1}" is not valid JSON
{ a: 1 } { a: 1 }
```

Node мітку лишає, `TextDecoder` прибирає. «JSON не читається, а виглядає правильно» — перша підозра на неї. Так само перший стовпець CSV дістає ім'я `\uFEFFid`.

`ff fe` на початку — UTF-16LE. Node читає його як `"utf16le"`; кожен другий байт англійського тексту — нуль, за цим його й упізнають.

## 7. Однаково на екрані, різне в байтах

`й` можна записати одним знаком або двома: `и` + крапка зверху.

```js
const [one, two] = ["Олексій", "Олексій".normalize("NFD")];
console.log(one, two, one === two, one.length, two.length);
console.log(Buffer.from("й"), Buffer.from("й".normalize("NFD")));
console.log(one === two.normalize("NFC"));
```

```text
Олексій Олексій false 7 8
<Buffer d0 b9> <Buffer d0 b8 cc 86>
true
```

Обидва правильні. Звідки беруться: деякі файлові системи й клавіатури віддають розкладену форму. Правило: **нормалізуйте на вході** (`NFC`), зберігайте й порівнюйте вже нормалізоване. Більше — у [04-paths.md](../file-system/04-paths.md), де це боляче найчастіше.

## 8. Байти в тексті: hex і base64

Зворотна задача: передати довільні байти там, де дозволено лише текст — JSON, адреса, пошта.

| | Розмір | Алфавіт | Де |
|---|---|---|---|
| `hex` | ×2 | 0–9 a–f | хеші, налагодження |
| `base64` | ×4⁄3 | A–Z a–z 0–9 + / = | пошта, `data:`, JSON |
| `base64url` | ×4⁄3 | `-` і `_` замість `+` і `/`, без `=` | адреси, JWT |

Base64 бере по **три байти = 24 біти = чотири шістки**, і кожна шістка — один із 64 знаків:

```js
const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const toBase64 = (bytes) => {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const group = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    const signs = [18, 12, 6, 0].map((shift) => alphabet[(group >> shift) & 63]);
    out += signs.slice(0, Math.min(4, bytes.length - i + 1)).join("").padEnd(4, "=");
  }
  return out;
};
for (const text of ["M", "Ma", "Man", "кіт"]) console.log(text, toBase64(Buffer.from(text)), toBase64(Buffer.from(text)) === Buffer.from(text).toString("base64"));
```

```text
M TQ== true
Ma TWE= true
Man TWFu true
кіт 0LrRltGC true
```

Це **не шифрування**: прочитає кожен. І декодер Node поблажливий: сміття пропускає, на обрубок не скаржиться.

```js
console.log(Buffer.from("SGk=", "base64").toString(), Buffer.from("S G!k", "base64").toString(), Buffer.from("zz", "hex").length, Buffer.from("abc", "hex").length);
const strict = (text) => {
  const bytes = Buffer.from(text, "base64");
  if (bytes.toString("base64") !== text) throw new TypeError("not base64");
  return bytes;
};
console.log(strict("SGk=").toString());
try {
  strict("S G!k");
} catch ({ message }) {
  console.log(message);
}
```

```text
Hi Hi 0 1
Hi
not base64
```

Перевірка «закодуй назад і порівняй» — найпростіший спосіб дізнатися, чи вхід був справжнім.

## Ключовий приклад: пошук не знаходить «Київ»

Таблиця міст прийшла файлом. `rows.find((r) => r.city === "Київ")` — нічого, хоч у консолі рядок видно.

**Спосіб 1 — порівняти довжини.** `"Київ".length` — 4, а в рядка з файлу — 5. Отже, є щось невидиме.

**Спосіб 2 — подивитися номери знаків.**

```js
const fromFile = ["\uFEFFКиїв", "Київ".normalize("NFD"), "Kиїв", "Київ\u00a0"];
for (const city of fromFile) console.log(city.length, [...city].map((sign) => sign.codePointAt(0).toString(16).padStart(4, "0")).join(" "));
```

```text
5 feff 041a 0438 0457 0432
5 041a 0438 0456 0308 0432
4 004b 0438 0457 0432
5 041a 0438 0457 0432 00a0
```

Чотири різні причини: BOM, розкладена `ї`, латинська `K`, нерозривний пробіл.

**Спосіб 3 — привести вхід до одного вигляду.**

```js
const fromFile = ["\uFEFFКиїв", "Київ".normalize("NFD"), "Kиїв", "Київ\u00a0"];
const clean = (text) => text.normalize("NFC").trim();
console.log(fromFile.map((city) => clean(city) === "Київ"));
```

```text
[ true, true, false, true ]
```

`trim` прибирає й BOM, і нерозривний пробіл. Латинську `K` не вилікує жодна нормалізація: це **інша літера**, і знайти її може лише правило «літери двох абеток в одному слові».

**Урок:** коли однакові рядки нерівні — дивіться не на екран, а на номери знаків.

## Кілька способів зрозуміти

- **Кодування — шифр без таємниці.** Відправник і одержувач мусять мати ту саму таблицю.
- **UTF-8 — потяг.** Перший вагон каже, скільки вагонів, і кожен наступний позначено «причіпний».
- **Base64 — перекласти цеглу в коробки іншого розміру:** три по вісім стають чотирма по шість.

## Передбачте

1. `Buffer.from("ї", "latin1")`.

*Міркування:* номер U+0457 не вміщується в байт, лишаються молодші вісім бітів: `57` — літера `W`. Мовчки.

2. `"€".length`, `Buffer.byteLength("€")`.

*Міркування:* 1 і 3.

3. Чи можна обрізати UTF-8 до 100 байтів через `subarray(0, 100)`?

*Міркування:* можна розрізати літеру. Відступіть назад, поки байт має вигляд `10xxxxxx`.

## Типові помилки

| Помилка | Наслідок |
|---|---|
| `Content-Length: text.length` | відповідь обрізано на кирилиці |
| `chunk.toString()` у потоці | `�` на межах |
| `"binary"`/`"ascii"` для кирилиці | втрата даних |
| «полагодити» вже збережені `�` | неможливо |
| base64 як захист | читає кожен |

## Шпаргалка

- UTF-8: `0…`, `110…`, `1110…`, `11110…`, продовження `10…`.
- Байти — `Buffer.byteLength`; графеми — `Intl.Segmenter`.
- Суворо — `TextDecoder(…, { fatal: true })`, `isUtf8`.
- На вході — `normalize("NFC")`; BOM — прибрати.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Скільки байтів у UTF-8 займає слово `Юля`?

**2.** Закодуйте `Ж` (U+0416) руками.

**3.** Байт `b5` — початок літери?

### Рівень 2. Розуміння

**4.** Чому англійський текст у UTF-16 удвічі більший, а китайський — менший, ніж у UTF-8?

**5.** Чому `�` у базі означає втрату, а `Ð¿` — ні?

**6.** Скільки займе 1 МБ картинки в JSON через base64, а скільки — через `JSON.stringify(buffer)`?

```js
import { randomBytes } from "node:crypto";

const image = randomBytes(1_000_000);
console.log((JSON.stringify(image.toString("base64")).length / 1e6).toFixed(2), (JSON.stringify(image).length / 1e6).toFixed(2));
```

### Рівень 3. Застосування

**7.** Обріжте текст до N байтів, не розрізавши літери.

```js
const cut = (text, max) => {
  const bytes = Buffer.from(text);
  if (bytes.length <= max) return text;
  let end = max;
  while ((bytes[end] & 0xc0) === 0x80) end--;
  return bytes.toString("utf8", 0, end);
};
console.log([3, 4, 5, 8, 9].map((max) => cut("її😀", max)));
```

**8.** Напишіть запис у windows-1251.

```js
const decoder = new TextDecoder("windows-1251");
const table = new Map(Array.from({ length: 256 }, (_, byte) => [decoder.decode(Uint8Array.of(byte)), byte]));
const to1251 = (text) => Buffer.from(Array.from(text, (sign) => table.get(sign) ?? 63));
console.log(to1251("Привіт, ґанок 😀"), decoder.decode(to1251("Привіт, ґанок 😀")));
```

**9.** Напишіть декодер UTF-8, що кидає помилку на неправильному.

```js
const decode = (bytes) => {
  let text = "";
  for (let i = 0; i < bytes.length; ) {
    const first = bytes[i];
    const size = first < 0x80 ? 1 : first >= 0xc2 && first < 0xe0 ? 2 : first >= 0xe0 && first < 0xf0 ? 3 : first >= 0xf0 && first < 0xf5 ? 4 : 0;
    if (!size || i + size > bytes.length) throw new RangeError(`bad byte at ${i}`);
    let point = size === 1 ? first : first & (0x7f >> size);
    for (let k = 1; k < size; k++) {
      if ((bytes[i + k] & 0xc0) !== 0x80) throw new RangeError(`bad byte at ${i + k}`);
      point = (point << 6) | (bytes[i + k] & 0x3f);
    }
    const least = [0, 0, 0x80, 0x800, 0x10000][size];
    if (point < least || point > 0x10ffff || (point >= 0xd800 && point < 0xe000)) throw new RangeError(`bad point at ${i}`);
    text += String.fromCodePoint(point);
    i += size;
  }
  return text;
};
const attempt = (bytes) => {
  try {
    return decode(bytes);
  } catch ({ message }) {
    return message;
  }
};
console.log(attempt(Buffer.from("Aї€😀")), "|", attempt(Buffer.from([65, 0xc0, 0xaf])), "|", attempt(Buffer.from([0xe0, 0x80, 0xaf])), "|", attempt(Buffer.from([0xed, 0xa0, 0x80])));
```

### Відповіді

1. 6: кожна кирилична літера — два.

2. `100 0001 0110` → `10000` і `010110` → `11010000 10010110` → `d0 96`.

3. Ні: `10110101` починається з `10`, це продовження.

4. Англійська: 2 байти проти 1. Китайські ієрогліфи: 2 проти 3.

5. `�` стоїть замість **багатьох різних** байтів, зворотного перетворення нема. `Ð¿` — ті самі байти, лише показані не тією таблицею.

6. `1.33 3.57` — другий записує кожен байт десятковим числом із комою.

7. `[ 'ї', 'її', 'її', 'її😀', 'її😀' ]` — дивляться на перший байт **після** розрізу: якщо він — продовження, розріз усередині літери. Емодзі зі складених частин це однаково може розділити: для них — `Intl.Segmenter`.

8. `<Buffer cf f0 e8 e2 b3 f2 2c 20 b4 e0 ed ee ea 20 3f> Привіт, ґанок ?` — таблицю не переписують руками: її дає сам декодер. Чого в таблиці нема, стає `?` (63).

9. `Aї€😀 | bad byte at 1 | bad point at 0 | bad point at 0` — три окремі заборони: зайві байти в записі (`c0 af`, `e0 80 af`), половини сурогатних пар (`ed a0 80`) і номери понад U+10FFFF.
