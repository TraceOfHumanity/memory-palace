# Числа в байтах: порядок, знак і дріб

Датчик надсилає чотири байти: `00 00 48 42`. Одна програма читає 18 498, інша — 1 112 014 848, третя — 50 градусів. Усі три прочитали правильно. Число в байтах — це домовленість із чотирьох пунктів: скільки байтів, у якому порядку, чи є знак, чи це дріб. Помилитеся в одному — і помилки не буде, буде просто **інше число**.

Пов'язані нотатки: [01-bytes-and-buffers.md](01-bytes-and-buffers.md), [06-binary-formats.md](06-binary-formats.md), [типізовані масиви](../../../common/data-structures/Array/TypedArray.md), [[Буфери Node.js — зміст]].

---

## 1. Більше за 255

Байт — цифра в системі з основою 256. Двома можна записати до 65 535, чотирма — до 4 294 967 295:

$$n = b_0\cdot256^3+b_1\cdot256^2+b_2\cdot256+b_3$$

```js
const bytes = Buffer.from([0x12, 0x34, 0x56, 0x78]);
const byHand = ((bytes[0] * 256 + bytes[1]) * 256 + bytes[2]) * 256 + bytes[3];
console.log(byHand, bytes.readUInt32BE(0), byHand.toString(16));
console.log((bytes[0] << 24) | (bytes[1] << 16), (0xf0 << 24) | 0, (0xf0 << 24) >>> 0);
```

```text
305419896 305419896 12345678
305397760 -268435456 4026531840
```

Останні два числа — класична пастка: побітові дії JavaScript дають **знакове** 32-бітне. `>>> 0` повертає додатне.

## 2. Хто перший: порядок байтів

Писати можна від старшого — як люди пишуть числа — або від молодшого:

```js
const b = Buffer.alloc(8);
b.writeUInt32BE(0x12345678, 0);
b.writeUInt32LE(0x12345678, 4);
console.log(b.subarray(0, 4), b.subarray(4));
console.log(b.readUInt32LE(0) === 0x12345678, b.readUInt32LE(0).toString(16));
import { endianness } from "node:os";
console.log(endianness());
```

```text
<Buffer 12 34 56 78> <Buffer 78 56 34 12>
false 78563412
LE
```

- **BE** (big-endian, старший спереду) — мережеві протоколи, PNG, Java. Його дамп читається оком.
- **LE** (little-endian) — процесори x86 та ARM, ZIP, WAV, BMP, WebAssembly. Зручний залізу: молодший байт завжди за тією ж адресою, хоч скільки байтів у числі.

Жоден не кращий; важить лише, **який записано у форматі**. Методи з `BE`/`LE` у назві не залежать від комп'ютера. А `Uint32Array` бере порядок **процесора** — тому ним не читають файли й мережу.

Як упізнати за дампом: малі числа з нулями спереду `00 00 00 05` — BE, ззаду `05 00 00 00` — LE.

## 3. Знак: доповнення до двох

Як записати −1, коли є лише 0 і 1? Домовилися: старший біт має **від'ємну** вагу. Для байта: −128, 64, 32, …, 1.

```js
const b = Buffer.alloc(1);
for (const n of [127, -1, -128, -2]) {
  b.writeInt8(n);
  console.log(String(n).padStart(4), b[0].toString(2).padStart(8, "0"), "as unsigned:", b.readUInt8(0));
}
try {
  b.writeInt8(200);
} catch ({ code, message }) {
  console.log(code, message);
}
```

```text
 127 01111111 as unsigned: 127
  -1 11111111 as unsigned: 255
-128 10000000 as unsigned: 128
  -2 11111110 as unsigned: 254
ERR_OUT_OF_RANGE The value of "value" is out of range. It must be >= -128 and <= 127. Received 200
```

Чому саме так? Бо додавання працює **без жодних винятків**: `11111111 + 00000001` = `1 00000000`, зайвий біт випав, маємо 0. Процесору не треба знати, чи число зі знаком.

Практичний наслідок: прочитали байт температури як `UInt8` і маєте 254 градуси — насправді −2.

Зверніть увагу й на помилку: `write…` **перевіряє** діапазон, тоді як `b[0] = 200` мовчить.

## 4. Незвичні розміри

Формати ощадять: 24-бітний звук, 48-бітний час. Для 1–6 байтів є `readUIntBE(offset, length)`:

```js
const b = Buffer.alloc(6);
b.writeUIntBE(Date.UTC(2027, 0, 1), 0, 6);
console.log(b, new Date(b.readUIntBE(0, 6)).toISOString());
const big = Buffer.alloc(8);
big.writeBigUInt64BE(2n ** 53n + 1n);
console.log(big.readBigUInt64BE(0), Number(big.readBigUInt64BE(0)));
```

```text
<Buffer 01 a2 ce 8b d4 00> 2027-01-01T00:00:00.000Z
9007199254740993n 9007199254740992
```

Чому до шести? 6 байтів = 48 бітів, що точно вміщуються в `number` (53 біти). Для восьми — лише `BigInt`: ідентифікатори баз і соцмереж, прочитані як `number`, псуються в останніх цифрах — другий рядок це показує.

## 5. Дроби

`double` (8 байтів) і `float` (4): знак, степінь, мантиса — наукова форма в двійковій системі.

```js
const b = Buffer.alloc(12);
b.writeDoubleBE(0.1, 0);
b.writeFloatBE(0.1, 8);
console.log(b.subarray(0, 8), b.subarray(8));
console.log(b.readDoubleBE(0), b.readFloatBE(8), Math.fround(0.1) === b.readFloatBE(8));
const sensor = Buffer.from([0x00, 0x00, 0x48, 0x42]);
console.log(sensor.readUInt32BE(0), sensor.readUInt32LE(0), sensor.readFloatLE(0));
```

```text
<Buffer 3f b9 99 99 99 99 99 9a> <Buffer 3d cc cc cd>
0.1 0.10000000149011612 true
18498 1112014848 50
```

`float` має близько семи правильних цифр. Число JavaScript, пройшовши через нього, виходить трохи іншим: 0.10000000149011612. Для координат на екрані це байдуже, для грошей — ні. Гроші пишуть **цілими** копійками.

Останній рядок — датчик зі вступу.

## 6. Біти: вісім прапорців в одному байті

```js
const flags = { read: 1 << 0, write: 1 << 1, hidden: 1 << 2, locked: 1 << 7 };
let state = flags.read | flags.locked;
console.log(state.toString(2).padStart(8, "0"), Boolean(state & flags.write), Boolean(state & flags.locked));
state |= flags.write;
state &= ~flags.read;
console.log(Object.keys(flags).filter((name) => state & flags[name]));
const color = 0b10101_110011_00111;
console.log({ red: color >> 11, green: (color >> 5) & 0b111111, blue: color & 0b11111 });
```

```text
10000001 false true
[ 'write', 'locked' ]
{ red: 21, green: 51, blue: 7 }
```

| Дія | Запис |
|---|---|
| увімкнути | `s \| f` |
| вимкнути | `s & ~f` |
| перевірити | `s & f` |
| дістати поле | `(s >> зсув) & маска` |

Саме так укладено заголовки IP і TCP, права файлів (`rwx`), кадри WebSocket.

## 7. Число змінної довжини

Чотири байти на кожну довжину — марнотратно, коли майже всі менші за 128. **Varint** бере по сім бітів, а восьмий каже «далі є ще»:

```js
const write = (n) => {
  const bytes = [];
  while (n > 127) {
    bytes.push((n % 128) | 128);
    n = Math.floor(n / 128);
  }
  return Buffer.from([...bytes, n]);
};
const read = (bytes, at = 0) => {
  let [value, scale] = [0, 1];
  for (let i = at; i < bytes.length; i++, scale *= 128) {
    if (i - at > 7) throw new RangeError("varint is too long");
    value += (bytes[i] & 127) * scale;
    if (bytes[i] < 128) {
      if (!Number.isSafeInteger(value)) throw new RangeError("varint is too big");
      return { value, next: i + 1 };
    }
  }
  return null;
};
for (const n of [5, 127, 128, 300, 2 ** 40]) console.log(n, write(n), read(write(n)).value === n);
console.log(read(write(300).subarray(0, 1)));
```

```text
5 <Buffer 05> true
127 <Buffer 7f> true
128 <Buffer 80 01> true
300 <Buffer ac 02> true
1099511627776 <Buffer 80 80 80 80 80 20> true
null
```

Множимо, а не зсуваємо, бо `<<` зламається після 31 біта. Стеля довжини обов'язкова: без неї нескінченний ряд `ff ff ff…` тримав би цикл доти, доки є дані. `null` — «ще не все прийшло», це не помилка.

Від'ємні спершу **переплітають** (zigzag): 0, −1, 1, −2, 2 → 0, 1, 2, 3, 4. Інакше −1 було б величезним. Так роблять Protocol Buffers і WebAssembly.

## 8. Чим читати: методи, `DataView`, вікна

| | Порядок | Вирівнювання | Межі | Коли |
|---|---|---|---|---|
| `buffer.readUInt32BE` | у назві | байдуже | помилка | Node, поля заголовків |
| `DataView` | параметр, **типово BE** | байдуже | помилка | код і для браузера |
| `Uint32Array` на пам'яті | процесора | кратно 4 | `undefined` | великі однорідні ряди власних даних |

```js
const b = Buffer.from([0, 0, 0, 1]);
const view = new DataView(b.buffer, b.byteOffset, b.length);
console.log(view.getUint32(0), view.getUint32(0, true), b.readUInt32BE(0));
try {
  b.readUInt32BE(1);
} catch ({ code, message }) {
  console.log(code, message);
}
```

```text
1 16777216 1
ERR_OUT_OF_RANGE The value of "offset" is out of range. It must be >= 0 and <= 0. Received 1
```

Коли з мережі прийшов великий ряд чисел у «чужому» порядку, є `swap16`, `swap32`, `swap64` — перевертають на місці.

## Ключовий приклад: датчик показує 65 516 градусів

Улітку все працювало, узимку — дурниці. Пакет: `ff ec`.

**Спосіб 1 — запитати межу.** 65 516 близько до 65 536. Великі числа біля степеня двійки — майже завжди від'ємні, прочитані без знака: 65 516 − 65 536 = −20.

**Спосіб 2 — розібрати біти.** Старший біт `ff` — одиниця. Його вага −32 768; решта 32 748. Сума −20.

**Спосіб 3 — перебрати прочитання й обрати розумне.**

```js
const packet = Buffer.from([0xff, 0xec]);
for (const method of ["readUInt16BE", "readUInt16LE", "readInt16BE", "readInt16LE"]) console.log(method.padEnd(13), packet[method](0));
console.log(((packet.readUInt16BE(0) << 16) >> 16));
```

```text
readUInt16BE  65516
readUInt16LE  60671
readInt16BE   -20
readInt16LE   -4865
-20
```

Лише одне число схоже на зимову температуру.

**Урок:** помилка прочитання не кричить. Звіряйте з **відомим** значенням, і неодмінно — з від'ємним: літні тести знак не перевірили.

## Кілька способів зрозуміти

- **Число — слово, байти — літери.** Одні читають зліва направо, інші — справа наліво. Літери ті самі.
- **Одометр.** Відмотайте з нуля назад: 999 999. Це й є −1 у доповненні.
- **Анкета.** Формат — графи: «з 4-го по 7-й байт — вік». Самі байти граф не підписують.

## Передбачте

1. `Buffer.from([1, 0]).readUInt16LE(0)`.

*Міркування:* молодший перший: 1.

2. `writeUInt16BE(70000, 0)`.

*Міркування:* `ERR_OUT_OF_RANGE`, а не мовчазне обрізання.

3. Найменше `Int8` — −128, найбільше — 127. Чому несиметрично?

*Міркування:* нуль теж займає місце — з боку невід'ємних.

## Типові помилки

| Помилка | Наслідок |
|---|---|
| `Uint32Array` для файлу | порядок процесора, зсув, вирівнювання |
| `a << 24` без `>>> 0` | від'ємне число |
| 8-байтовий id у `number` | останні цифри зіпсовано |
| `DataView` без `true` для LE | перевернуте число |
| гроші у `float` | копійки зникають |

## Шпаргалка

- BE — мережа, LE — процесори; дивіться в опис формату.
- Від'ємне = беззнакове − 2ⁿ.
- ≤ 6 байтів — `readUIntBE`; 8 — `BigInt`.
- Прапорці: `|`, `& ~`, `&`.
- Varint: 7 бітів + «далі ще».

## Задачі для закріплення

### Рівень 1. Основи

**1.** `01 02` як `UInt16` — у BE і в LE?

**2.** Запишіть −3 одним байтом.

**3.** Найбільше беззнакове число на три байти?

### Рівень 2. Розуміння

**4.** Чому у форматі не можна покладатися на `os.endianness()`?

**5.** Час зберігають як `Int32` секунд від 1970 року. Коли він скінчиться?

```js
console.log(new Date((2 ** 31 - 1) * 1000).toISOString(), new Date(-(2 ** 31) * 1000).toISOString());
```

**6.** `float` точно тримає цілі лише до 16 777 216. Чому?

```js
console.log(Math.fround(16777216), Math.fround(16777217), 2 ** 24);
```

### Рівень 3. Застосування

**7.** Розберіть перші байти заголовка IPv4: версія, довжина заголовка, загальна довжина, TTL, адреси.

```js
const packet = Buffer.from("4500003c1c4640004006b1e6c0a80068c0a80001", "hex");
console.log({ version: packet[0] >> 4, header: (packet[0] & 15) * 4, total: packet.readUInt16BE(2), ttl: packet[8], protocol: packet[9], from: packet.subarray(12, 16).join("."), to: packet.subarray(16, 20).join(".") });
```

**8.** Напишіть zigzag для малих цілих.

```js
const zigzag = (n) => (n < 0 ? -2 * n - 1 : 2 * n);
const back = (z) => (z % 2 ? -(z + 1) / 2 : z / 2);
console.log([0, -1, 1, -2, 2, -64].map(zigzag), [0, -1, 1, -2, 2, -64].every((n) => back(zigzag(n)) === n));
```

**9.** Запишіть 1000 зростаючих часових міток якомога коротше.

```js
const varint = (n) => {
  const bytes = [];
  for (; n > 127; n = Math.floor(n / 128)) bytes.push((n % 128) | 128);
  return [...bytes, n];
};
const times = Array.from({ length: 1000 }, (_, i) => 1798761600000 + i * 1000 + (i % 7));
const text = Buffer.byteLength(JSON.stringify(times));
const plain = times.length * 8;
const deltas = Buffer.from(times.flatMap((time, i) => varint(i ? time - times[i - 1] : time)));
console.log({ text, plain, deltas: deltas.length });
```

### Відповіді

1. 258 і 513.

2. 256 − 3 = 253 = `fd`.

3. 2²⁴ − 1 = 16 777 215.

4. Файл запишуть на одній машині, прочитають на іншій. Порядок мусить бути сталою частиною формату.

5. `2038-01-19T03:14:07.000Z 1901-12-13T20:45:52.000Z` — наступної секунди лічильник стрибне в 1901 рік. Тому час пишуть 48 чи 64 бітами.

6. `16777216 16777216 16777216` — мантиса має 24 значущі біти. Наступне ціле потребує двадцять п'ятого.

7. Вивід:

   ```text
   {
     version: 4,
     header: 20,
     total: 60,
     ttl: 64,
     protocol: 6,
     from: '192.168.0.104',
     to: '192.168.0.1'
   }
   ```

   Перший байт містить два поля по чотири біти. Навіщо кожне поле — [[02 Шари та інкапсуляція]].

8. `[ 0, 1, 2, 3, 4, 127 ] true` — `-64` стає 127 і ще вміщується в один байт varint.

9. `{ text: 14001, plain: 8000, deltas: 2004 }` — зберігають різницю з попереднім: вона мала. Так стискають журнали й часові ряди.
