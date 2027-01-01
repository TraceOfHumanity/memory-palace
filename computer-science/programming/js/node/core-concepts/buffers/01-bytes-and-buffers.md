# Байти й Buffer: з чого складається все

Відкрийте картинку в текстовому редакторі — побачите сміття. Та для комп'ютера картинка, пісня, програма й цей текст **однакові**: ряди чисел від 0 до 255. Різниця лише в домовленості, як їх читати. JavaScript народився для тексту й довго не мав чим тримати сирі байти; Node мусив читати файли й мережу, тож завів `Buffer`. Хто розуміє його, той розуміє, що насправді лежить у файлі, у пакеті й у базі.

Пов'язані нотатки: [02-buffer-memory-and-pool.md](02-buffer-memory-and-pool.md), [03-text-encodings.md](03-text-encodings.md), [типізовані масиви](../../../common/data-structures/Array/TypedArray.md), [01-streams-overview.md](../streams/01-streams-overview.md), [[Буфери Node.js — зміст]].

---

## 1. Байт і його три записи

**Байт** — вісім перемикачів, 2⁸ = 256 станів. Ним можна назвати число від 0 до 255. Записувати його зручно по-різному:

| Число | Двійковий | Шістнадцятковий | Якщо читати як літеру |
|---|---|---|---|
| 0 | `00000000` | `00` | службовий |
| 65 | `01000001` | `41` | `A` |
| 255 | `11111111` | `ff` | окремо в UTF-8 не буває |

Чому всі дивляться на байти саме в **шістнадцятковому** записі? Одна така цифра — рівно чотири біти, тож байт — завжди дві цифри, і межі видно. У десятковому `1 2 3` і `12 3` без пробілів не розрізнити.

```js
const show = (n) => `${String(n).padStart(3)}  ${n.toString(2).padStart(8, "0")}  ${n.toString(16).padStart(2, "0")}`;
for (const n of [0, 10, 65, 127, 128, 255]) console.log(show(n));
console.log(0x41, 0b01000001, 65, parseInt("ff", 16));
```

```text
  0  00000000  00
 10  00001010  0a
 65  01000001  41
127  01111111  7f
128  10000000  80
255  11111111  ff
65 65 65 255
```

Сам байт **не має типу**. `41` — це число 65, літера `A`, чверть більшого числа або відтінок червоного. Відповідь не в байті, а в тому, хто читає.

## 2. Чому не звичайний масив і не рядок

Дані можна було б тримати в масиві чисел. Але масив JavaScript — загальна скриня: елементи бувають різні, він росте, має дірки. Операційна система цього не розуміє: їй потрібен **суцільний шматок пам'яті**, куди мережева карта покладе байти.

Рядок теж не годиться: це послідовність 16-бітних одиниць, а не байтів, і змінити його не можна. Перетворити довільні байти на рядок UTF-8 і назад — **зіпсувати їх**:

```js
const picture = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0xff, 0x00]);
const back = Buffer.from(picture.toString());
console.log(picture, picture.length);
console.log(back, back.length);
```

```text
<Buffer 89 50 4e 47 ff 00> 6
<Buffer ef bf bd 50 4e 47 ef bf bd 00> 10
```

Байти `89` і `ff` не є правильним UTF-8. Їх замінено знаком `�`, і початкового вмісту вже не відновити. Це найчастіша причина «битих» завантажених файлів: десь дорогою хтось написав `+ chunk`, і буфер тихо став рядком.

## 3. Три дійові особи

```text
ArrayBuffer      сирий шматок пам'яті. Читати напряму не можна
   ▲
   │ дивиться на нього
Uint8Array       вікно: «це байти від 0 до 255, починаючи з такого-то місця»
   ▲
   │ успадковує
Buffer           те саме вікно + методи Node: toString, write, readUInt32BE, concat…
```

```js
const buffer = Buffer.from("cat");
console.log(buffer instanceof Uint8Array, Buffer.isBuffer(buffer), Buffer.isBuffer(new Uint8Array(3)));
console.log(buffer, buffer.length, buffer[0]);
console.log(buffer.buffer instanceof ArrayBuffer, buffer.buffer.byteLength > buffer.length);
console.log([...buffer], buffer.map((byte) => byte - 32).toString());
```

```text
true true false
<Buffer 63 61 74> 3 99
true true
[ 99, 97, 116 ] CAT
```

Отже, буфер уміє все, що [масив](../../../common/data-structures/Array/array.md) чисел: індекси, `for…of`, `map`, `filter`, `every`. Відмінності важливі:

- **довжина стала** — `push` немає;
- елемент — завжди ціле 0–255;
- `map` і `filter` повертають знову **буфер**, а не масив.

Останній рядок третього виводу дивний: пам'ять під буфером **більша** за сам буфер. Це загальний запас, про нього — [наступна нотатка](02-buffer-memory-and-pool.md).

Чому тоді взагалі є `Buffer`, якщо є `Uint8Array`? Історія: Node з'явився 2009 року, типізовані масиви в мові — пізніше. 2015-го `Buffer` переробили на підклас `Uint8Array`, тож сьогодні будь-яка функція, що приймає `Uint8Array`, прийме й буфер. Для коду, що має працювати і в браузері, беріть `Uint8Array`.

## 4. Як створити

```js
console.log("zeros:      ", Buffer.alloc(4));
console.log("filled:     ", Buffer.alloc(5, "ab"));
console.log("from bytes: ", Buffer.from([72, 105, 300, -1, 1.9, "7", "x"]));
console.log("from text:  ", Buffer.from("кіт"));
console.log("from hex:   ", Buffer.from("cafe01", "hex"));
console.log("from base64:", Buffer.from("SGk=", "base64"));
try {
  Buffer.from(5);
} catch ({ code, message }) {
  console.log(code, message.slice(0, 70));
}
```

```text
zeros:       <Buffer 00 00 00 00>
filled:      <Buffer 61 62 61 62 61>
from bytes:  <Buffer 48 69 2c ff 01 07 00>
from text:   <Buffer d0 ba d1 96 d1 82>
from hex:    <Buffer ca fe 01>
from base64: <Buffer 48 69>
ERR_INVALID_ARG_TYPE The first argument must be of type string or an instance of Buffer, Ar
```

Рядок `from bytes` вартий зупинки. Число беруть **за модулем 256**: 300 → 44 (`2c`), −1 → 255, дріб відкидають, `"x"` → 0. Помилки немає. Так працює кожне вікно `Uint8`: лишаються молодші вісім бітів.

`Buffer.from(5)` заборонено навмисно. Колись `new Buffer(5)` створював п'ять **незаповнених** байтів, а `new Buffer("5")` — текст. Якщо сервер чекав рядок, а зловмисник надсилав у JSON число, сервер віддавав шматок власної пам'яті з чужими даними. Тому конструктор визнано застарілим, а намір тепер пишуть явно: `alloc` або `from`.

## 5. Читати й змінювати

```js
const b = Buffer.alloc(4);
b[0] = 255;
b[1] = 256;
b[2] = -1;
b[9] = 7;
console.log(b, b[9], b.at(-1), 9 in b);
console.log(b.fill(0xee, 1, 3));
console.log(b.write("Привіт"), b, JSON.stringify(b.toString()));
```

```text
<Buffer ff 00 ff 00> undefined 0 false
<Buffer ff ee ee 00>
4 <Buffer d0 9f d1 80> "Пр"
```

Запис за межу мовчки зникає, читання за межею дає `undefined`. Жодної помилки — на відміну від методів `write…`/`read…`, які межі перевіряють ([04-numbers-in-bytes.md](04-numbers-in-bytes.md)).

`write` повертає, скільки **байтів** записав. Влізло дві літери з шести. Половини літери він не пише: якби буфер мав п'ять байтів, було б записано так само чотири.

## 6. Вікно чи копія

Головне запитання до кожного методу. **Вікно** дивиться в ту саму пам'ять, **копія** має свою.

```js
const original = Buffer.from("hello world");
const view = original.subarray(0, 5);
const copy = Buffer.from(original);
view[0] = 72;
console.log(original.toString(), "|", view.toString(), "|", copy.toString());

const plain = new Uint8Array([1, 2, 3]);
plain.slice(0, 1)[0] = 99;
const node = Buffer.from([1, 2, 3]);
node.slice(0, 1)[0] = 99;
console.log(plain, node);
```

```text
Hello world | Hello | hello world
Uint8Array(3) [ 1, 2, 3 ] <Buffer 63 02 03>
```

| Вікно (миттєво, зміни спільні) | Копія (час і пам'ять) |
|---|---|
| `buffer.subarray()` | `Buffer.from(buffer)` |
| `Buffer.from(arrayBuffer)` | `Buffer.from(typedArray)`, `Buffer.from([…])` |
| `buffer.slice()` — **пастка**, застаріле | `uint8Array.slice()`, `Buffer.concat` |

`slice` у `Uint8Array` копіює, а в `Buffer` — ні, хоч один успадковує другого. Тому в коді Node пишуть лише `subarray`: назва однозначна.

Навіщо вікна взагалі? Розібрати пакет на заголовок і тіло, не скопіювавши жодного байта. Розплата — спільні зміни й утримання пам'яті, про які далі.

## 7. Де ви його зустрінете

```js
import { readFileSync, writeFileSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";

writeFileSync("a.bin", Buffer.from([1, 2, 3]));
console.log("file:  ", readFileSync("a.bin"));
console.log("hash:  ", createHash("sha256").update("x").digest().length, "bytes");
console.log("random:", randomBytes(16).length, "bytes");
const answer = await fetch("data:application/octet-stream;base64,AQID");
console.log("fetch: ", await answer.arrayBuffer());
console.log("base64:", Buffer.from("user:secret").toString("base64"));
```

```text
file:   <Buffer 01 02 03>
hash:   32 bytes
random: 16 bytes
fetch:  ArrayBuffer { [Uint8Contents]: <01 02 03>, [byteLength]: 3 }
base64: dXNlcjpzZWNyZXQ=
```

Правило, що заощаджує години: **не вказали кодування — отримали `Buffer`; вказали — рядок**. Якщо дані не текст, кодування не вказують ніколи.

## Ключовий приклад: чому завантажена картинка зіпсована

Сервер приймає файл так:

```js
let body = "";
request.on("data", (chunk) => (body += chunk));
request.on("end", () => writeFile("photo.png", body));
```

Тексти доходять, картинки — ні. Знайдемо причину трьома способами.

**Спосіб 1 — порівняти розміри.** Байтів більше, ніж було. Отже, щось **додає**, а не губить.

**Спосіб 2 — подивитися на байти.** У зіпсованому файлі раз у раз `ef bf bd`. Це UTF-8 знака `�`: сюди потрапило те, що не було текстом.

**Спосіб 3 — відтворити й виправити.**

```js
const photo = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0xd8, 0xff, 0x10]);
const chunks = [photo.subarray(0, 3), photo.subarray(3)];
const wrong = Buffer.from(chunks.reduce((text, chunk) => text + chunk, ""));
const right = Buffer.concat(chunks);
console.log("sent: ", photo, photo.length);
console.log("wrong:", wrong, wrong.length);
console.log("right:", right.equals(photo));
```

```text
sent:  <Buffer 89 50 4e 47 d8 ff 10> 7
wrong: <Buffer ef bf bd 50 4e 47 ef bf bd ef bf bd 10> 13
right: true
```

`+` викликає `toString()`, а той читає байти як UTF-8. Правильно — складати шматки в масив і склеїти `Buffer.concat`, або взагалі не тримати файл у пам'яті: `pipeline(request, createWriteStream(path))`.

**Урок:** байти стають текстом лише тоді, коли ви **знаєте**, що це текст, і знаєте його кодування. Перетворення «про всяк випадок» руйнує дані мовчки.

## Кілька способів зрозуміти

- **Стрічка з клітинками**, у кожній число до 255. Довжину визначили, коли відрізали.
- **Вікно в стіні.** Буфер — не стіна, а рамка. Дві рамки можуть дивитися на ту саму цеглу.
- **Ноти без назви інструмента.** Ті самі знаки зіграє й скрипка, і труба. Інструмент — це кодування чи формат.
- **Вантажний контейнер.** Порту байдуже, що всередині. Відкриває той, хто має накладну.

## Передбачте

1. `Buffer.from("10").length` і `Buffer.from([10]).length`.

*Міркування:* 2 (цифри `1` і `0`) та 1. У файлі число 1000000 текстом займе сім байтів, а двійково — чотири.

2. `Buffer.from("a") == "a"`.

*Міркування:* `true`: об'єкт зводиться до рядка через `toString`. `===` дасть `false`. Покладатися на перше не варто.

3. Буфер передали у функцію, а вона зробила `b[0] = 0`.

*Міркування:* змінився й ваш. Буфер — об'єкт, копії не робилося.

## Типові помилки

| Помилка | Наслідок |
|---|---|
| `text += chunk` | зіпсовані картинки й розрізані літери |
| `buffer.length` як кількість літер | «кіт» — 6 |
| `new Buffer(...)` | застаріло, небезпечно |
| `slice` «для копії» | зміна зіпсує оригінал |
| `b1 === b2` | порівняли об'єкти, не вміст; треба `equals` |

## Шпаргалка

- `Buffer` ⊂ `Uint8Array` → вікно на `ArrayBuffer`.
- `alloc(n)` нулі · `from(data)` копія · `subarray` вікно.
- Без кодування — байти, з кодуванням — рядок.
- Байт лише 0–255, зайве відрізають мовчки.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Скільки різних значень має байт і скільки — два байти?

**2.** Запишіть 200 шістнадцятково, не користуючись комп'ютером.

**3.** Що виведе `Buffer.from([256, 257, -2])`?

```js
console.log(Buffer.from([256, 257, -2]));
```

### Рівень 2. Розуміння

**4.** Чому `buffer.map(x => x * 2)` може дати «неправильні» числа?

**5.** `Buffer.from(new Uint16Array([1, 258]))` — скільки байтів?

```js
const words = new Uint16Array([1, 258]);
console.log(Buffer.from(words), Buffer.from(words.buffer));
```

**6.** Чому рядок не можна змінити на місці, а буфер можна, і що з того?

### Рівень 3. Застосування

**7.** Напишіть `hexdump`: зсув, шістнадцяткові байти, праворуч — друковані літери.

```js
const hexdump = (bytes, width = 16) => {
  const lines = [];
  for (let at = 0; at < bytes.length; at += width) {
    const row = bytes.subarray(at, at + width);
    const hex = Array.from(row, (b) => b.toString(16).padStart(2, "0")).join(" ");
    const text = Array.from(row, (b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : ".")).join("");
    lines.push(`${at.toString(16).padStart(6, "0")}  ${hex.padEnd(width * 3 - 1)}  ${text}`);
  }
  return lines.join("\n");
};
console.log(hexdump(Buffer.from("GIF89a\x01\x00 hello, bytes! \xff")));
```

**8.** Розпізнайте вид файлу за першими байтами.

```js
const signatures = { png: "89504e470d0a1a0a", jpeg: "ffd8ff", gif: "47494638", pdf: "25504446", zip: "504b0304", gzip: "1f8b" };
const kind = (bytes) => Object.keys(signatures).find((name) => bytes.subarray(0, signatures[name].length / 2).toString("hex") === signatures[name]) ?? "unknown";
console.log(["89504e470d0a1a0a00", "ffd8ffe0", "504b030414", "68690a"].map((hex) => kind(Buffer.from(hex, "hex"))));
```

**9.** Зашифруйте повідомлення операцією XOR з ключем і поверніть назад. Чому це не захист?

```js
const xor = (data, key) => data.map((byte, i) => byte ^ key[i % key.length]);
const key = Buffer.from("key");
const secret = xor(Buffer.from("attack at dawn"), key);
console.log(secret.toString("hex"));
console.log(xor(secret, key).toString());
console.log(xor(secret, Buffer.from("attack")).subarray(0, 6).toString());
```

### Відповіді

1. 256 і 65 536.

2. 200 = 12·16 + 8 → `c8`.

3. `<Buffer 00 01 fe>` — остача від ділення на 256; від'ємні рахують від 256 назад.

4. Результат — теж буфер, і 200·2 = 400 обріжеться до 144. Потрібні числа — `Array.from(buffer, x => x * 2)`.

5. `<Buffer 01 02> <Buffer 01 00 02 01>` — перший бере **елементи** й обрізає кожен до байта, другий бачить справжню пам'ять.

6. Рядок безпечно роздавати: ніхто не зіпсує. Буфер після передачі комусь або не чіпають, або передають копію.

7. Вивід:

   ```text
   000000  47 49 46 38 39 61 01 00 20 68 65 6c 6c 6f 2c 20  GIF89a.. hello, 
   000010  62 79 74 65 73 21 20 c3 bf                       bytes! ..
   ```

   Так само показують `xxd` і `hexdump -C`. Зверніть увагу: `\xff` став двома байтами `c3 bf` — рядок пройшов через UTF-8.

8. `[ 'png', 'jpeg', 'zip', 'unknown' ]` — розширення в назві може збрехати. Та й підпис — лише підказка: `.docx` теж zip, а довести, що файл справний, може тільки повний розбір.

9. Вивід:

   ```text
   0a110d0a06124b040d4b01181c0b
   attack at dawn
   keykey
   ```

   Двічі XOR з тим самим повертає початкове. Знаєте початок повідомлення — дізналися ключ: третій рядок. Справжнє шифрування — [[10 Криптографія і стиснення]].
