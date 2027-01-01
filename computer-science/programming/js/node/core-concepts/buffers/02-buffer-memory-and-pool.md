# Пам'ять буферів: поза купою, у спільному запасі

Програма тримає в пам'яті тисячу коротких рядків-ідентифікаторів, а споживає вісім мегабайтів. Інша тримає десять гігабайтів, хоча межа купи V8 — чотири, і не падає. Третя одного дня надіслала незнайомцеві шматок чужого пароля. Усі три історії — про те, **де** живуть буфери й хто ще живе поруч.

Пов'язані нотатки: [01-bytes-and-buffers.md](01-bytes-and-buffers.md), [05-buffer-operations-and-speed.md](05-buffer-operations-and-speed.md), [11-stream-performance.md](../streams/11-stream-performance.md), [[Буфери Node.js — зміст]].

---

## 1. Дві пам'яті

Об'єкти JavaScript живуть у **купі** V8. Її переглядає й ущільнює збирач сміття, пересуваючи об'єкти. Байти буфера туди не кладуть: ядро пише в них за адресою, і пересунути їх посеред читання файлу було б катастрофою. До того ж копіювати мегабайти під час кожного прибирання дорого.

Тому в купі — лише маленький об'єкт-вікно, а байти — **ззовні**, у пам'яті, виділеній звичайним способом системи.

```js
const mb = (n) => `${Math.round(n / 2 ** 20)} MB`;
const before = process.memoryUsage();
const big = Buffer.alloc(200 * 2 ** 20, 1);
const after = process.memoryUsage();
for (const key of ["heapUsed", "external", "arrayBuffers", "rss"]) console.log(key.padEnd(13), mb(after[key] - before[key]));
console.log(big.length);
```

```text
heapUsed      0 MB
external      200 MB
arrayBuffers  200 MB
rss           200 MB
209715200
```

| Показник | Що рахує |
|---|---|
| `heapUsed` | об'єкти JavaScript |
| `arrayBuffers` | байти буферів |
| `external` | усе зовнішнє, про яке V8 знає (разом із `arrayBuffers`) |
| `rss` | скільки фізичної пам'яті займає процес |

Звідси два наслідки. Межа `--max-old-space-size` **не стосується** буферів: витік буферів не дасть звичного «JavaScript heap out of memory» — процес тихо роздується, доки його не вб'є система чи контейнер. І якщо `rss` росте, а `heapUsed` ні — першою перевірте `arrayBuffers`.

Коли звільняють? Коли збирач сміття знайде мертвим **вікно** в купі. Вікно крихітне, тож V8 окремо веде рахунок зовнішньої пам'яті, щоб прибирати частіше, коли її багато.

## 2. Спільний запас

Попросити пам'ять у системи — окрема робота. Для десятків тисяч буферів по 20 байтів це дорожче за самі дані. Тож Node бере одразу 8 КіБ і відрізає дрібні шматки підряд:

```text
ArrayBuffer 8192 байти
┌───────┬──────────┬───┬───────────────────────────┐
│ "cat" │ 20 байтів│ … │        вільно             │
└───────┴──────────┴───┴───────────────────────────┘
  ▲ byteOffset 0   ▲ byteOffset 8 (вирівняно до 8)
```

```js
const a = Buffer.from("cat");
const b = Buffer.allocUnsafe(20);
const c = Buffer.alloc(20);
const d = Buffer.allocUnsafe(Buffer.poolSize >>> 1);
console.log("pool size:", Buffer.poolSize);
console.log("a and b share memory:", a.buffer === b.buffer, "| gap:", b.byteOffset - a.byteOffset);
console.log("alloc:      ", c.buffer.byteLength, c.byteOffset);
console.log("half a pool:", d.buffer.byteLength, d.byteOffset);
```

```text
pool size: 8192
a and b share memory: true | gap: 8
alloc:       20 0
half a pool: 4096 0
```

Правила:

- із запасу беруть `allocUnsafe`, `from` (рядок, масив, інший буфер), `concat` — якщо розмір **менший за половину** запасу (4096);
- `alloc` — **ніколи**: йому потрібна чиста окрема пам'ять;
- початок вирівнюють до 8 байтів, щоб на ньому могло стати вікно чисел.

## 3. «Unsafe» — це про чуже

`allocUnsafe` не стирає. У пам'яті лишається те, що було:

```js
const secret = Buffer.from("password=qwerty12345");
const pool = secret.buffer;
const at = secret.byteOffset;
console.log(Buffer.from(pool, at, 20).toString());

let found = 0;
for (let i = 0; i < 20000; i++) Buffer.from("token-abcdef");
for (let i = 0; i < 20000; i++) if (Buffer.allocUnsafe(4000).includes("token-abcdef")) found++;
console.log("foreign data seen in new buffers:", found > 0);
```

```text
password=qwerty12345
foreign data seen in new buffers: true
```

Перший рядок доводить: маючи `buffer.buffer`, видно **всіх сусідів** по запасу. Другий — що вміст незаповненого буфера не завжди нулі; скільки разів пощастить — залежить від системи й моменту, тому надійся лише на найгірше.

Небезпечна не сама функція, а схема «узяв з запасом, заповнив не до кінця, надіслав цілком»:

```js
const reply = (name) => {
  const buffer = Buffer.allocUnsafe(32);
  const length = buffer.write(name);
  return { wrong: buffer, right: buffer.subarray(0, length) };
};
const { wrong, right } = reply("ann");
console.log(wrong.length, right.length, right.toString());
```

```text
32 3 ann
```

`wrong` надішле 29 байтів невідомо чого. Саме такою була суть славетної вади Heartbleed: сервер віддавав стільки, скільки попросили, а не скільки має.

Коли `allocUnsafe` доречний? Коли **наступним же кроком** його перезапишуть повністю й довжину звірять. Скрізь інше — `alloc`.

## 4. Утримання: три байти тримають гігабайт

Вікно не дає звільнити **весь** `ArrayBuffer` під ним.

`leak.mjs`

```js
const mb = () => Math.round(process.memoryUsage().arrayBuffers / 2 ** 20);
const settle = async () => {
  for (let i = 0; i < 3; i++) {
    globalThis.gc();
    await new Promise(setImmediate);
  }
};
const run = async (name, keep) => {
  const ids = [];
  for (let i = 0; i < 100; i++) ids.push(keep(Buffer.alloc(2 ** 20, 65)));
  await settle();
  console.log(name.padEnd(9), "keeps", ids.reduce((sum, { length }) => sum + length, 0), "bytes, memory:", mb(), "MB");
};
await run("subarray", (message) => message.subarray(0, 16));
await settle();
await run("copy", (message) => Buffer.from(message.subarray(0, 16)));
await run("string", (message) => message.toString("latin1", 0, 16));
```

```bash
node --expose-gc leak.mjs
```

```text
subarray  keeps 1600 bytes, memory: 100 MB
copy      keeps 1600 bytes, memory: 0 MB
string    keeps 1600 bytes, memory: 0 MB
```

Сто ідентифікаторів по 16 байтів тримають сто мегабайтів. Правило: **живе коротко — вікно, лишається надовго — копія**. Кеш, `Map`, черга, поле об'єкта — це «надовго».

Той самий ефект, лише дрібніший, має запас: один трибайтовий буфер у довгому кеші тримає цілі 8 КіБ. Для таких є `Buffer.allocUnsafeSlow` — окрема пам'ять без запасу. Його ставлять тоді, коли вимірювання показало потребу.

## 5. Зсув: найпідступніша помилка

`buffer.buffer` — **весь** шматок, не ваші дані. Код, написаний для браузера, часто про це забуває:

```js
const buffer = Buffer.from([1, 0, 2, 0]);
const wrong = new Uint16Array(buffer.buffer);
const right = new Uint16Array(buffer.buffer, buffer.byteOffset, buffer.length / 2);
console.log("wrong:", wrong.length, "numbers");
console.log("right:", [...right]);
try {
  const odd = buffer.subarray(1, 3);
  new Uint16Array(odd.buffer, odd.byteOffset, 1);
} catch ({ name, message }) {
  console.log(name, message);
}
const odd = buffer.subarray(1, 3);
console.log("DataView does not care:", new DataView(odd.buffer, odd.byteOffset, odd.length).getUint16(0, true));
```

```text
wrong: 4096 numbers
right: [ 1, 2 ]
RangeError start offset of Uint16Array should be a multiple of 2
DataView does not care: 512
```

Запам'ятайте трійку: `(b.buffer, b.byteOffset, b.length)`. Без неї — чужі дані, причому тести часто проходять: великий буфер має зсув 0.

Друга пастка — **вирівнювання**: `Uint16Array` починається лише з парної адреси, `Float64Array` — з кратної 8. Після `subarray` це випадкове. Виходи: `DataView` (йому байдуже) або копія.

## 6. Передати, від'єднати, змінити розмір

`ArrayBuffer` можна **передати** іншому власникові без копіювання: старий після цього порожній.

```js
const source = new ArrayBuffer(8);
const window = new Uint8Array(source).fill(7);
const moved = source.transfer(16);
console.log(source.detached, window.length, moved.byteLength, new Uint8Array(moved));

const elastic = new ArrayBuffer(4, { maxByteLength: 16 });
const view = new Uint8Array(elastic);
elastic.resize(8);
console.log(view.length, elastic.resizable);

const pooled = Buffer.from("small");
try {
  structuredClone(pooled.buffer, { transfer: [pooled.buffer] });
  console.log("moved");
} catch ({ name, message }) {
  console.log(name, message.slice(0, 60));
}
```

```text
true 0 16 Uint8Array(16) [
  7, 7, 7, 7, 7, 7,
  7, 7, 0, 0, 0, 0,
  0, 0, 0, 0
]
8 true
DataCloneError Cannot transfer object of unsupported type.
```

Передати пам'ять запасу Node не дозволить: разом із вашими байтами зникли б чужі буфери. Тому воркеру передають буфер, створений окремо (`alloc`), а дрібний просто копіюють ([07-buffers-blobs-and-workers.md](07-buffers-blobs-and-workers.md)).

## 7. Межі

```js
import { constants } from "node:buffer";

console.log("longest buffer:", constants.MAX_LENGTH, "| longest string:", constants.MAX_STRING_LENGTH);
try {
  Buffer.alloc(constants.MAX_STRING_LENGTH + 1).toString("latin1");
} catch ({ code, message }) {
  console.log(code, message);
}
```

```text
longest buffer: 9007199254740991 | longest string: 536870888
ERR_STRING_TOO_LONG Cannot create a string longer than 0x1fffffe8 characters
```

Буфер обмежує лише пам'ять машини, рядок — близько пів гігабайта. Тому `readFile(path, "utf8")` великого журналу падає, навіть коли пам'яті досить, а `readFile(path)` — ні.

## Ключовий приклад: сервер росте на гігабайт за добу

Сервер приймає повідомлення й пам'ятає ідентифікатор кожного з останніх ста тисяч клієнтів. `heapUsed` рівний, `rss` росте.

**Спосіб 1 — за показниками.** Купа стала → не об'єкти. `arrayBuffers` росте разом із `rss` → буфери.

**Спосіб 2 — арифметикою.** 100 000 ідентифікаторів × 16 байтів = 1,6 МБ. А тримає гігабайт, тобто ~10 КБ на кожен. Це розмір **повідомлення**, не ідентифікатора. Отже, десь лишилися вікна.

**Спосіб 3 — запитати сам буфер.**

```js
const message = Buffer.alloc(10240);
message.write("client-000000042");
const waste = (buffer) => `uses ${buffer.length} of ${buffer.buffer.byteLength}`;
const id = message.subarray(0, 16);
console.log(waste(id), "|", waste(Buffer.from(id)), "|", waste(Buffer.copyBytesFrom(id)));
console.log(typeof id.toString("latin1"));
```

```text
uses 16 of 10240 | uses 16 of 8192 | uses 16 of 8192
string
```

Копія `Buffer.from` потрапила в спільний запас: 16 з 8192. Якщо всі сусіди теж ідентифікатори — запас заповнений корисним, і це добре. Найпростіше ж для ключа — рядок: він живе в купі й нікого не тримає.

**Урок:** довжина буфера каже, скільки ви **бачите**, а не скільки **тримаєте**. Запитуйте `buffer.buffer.byteLength`.

## Кілька способів зрозуміти

- **Ключ від квартири тримає весь будинок.** Доки хтось має ключ хоч від комірчини, будинку не знесуть.
- **Відріз тканини.** Дрібні латки ріжуть з одного сувою, велике замовлення — окремим.
- **Готельний номер без прибирання.** Заселяють швидко, але в шухляді може лежати чужий лист.

## Передбачте

1. `Buffer.from("a").buffer.byteLength`.

*Міркування:* 8192: це весь запас.

2. `Buffer.from("x".repeat(5000)).buffer.byteLength`.

*Міркування:* 5000: більше за половину запасу, тож окремо.

3. Змінили байт через `new Uint8Array(buffer.buffer)[0]`.

*Міркування:* зіпсовано чийсь буфер — можливо, зовсім не ваш.

## Типові помилки

| Помилка | Наслідок |
|---|---|
| `b.buffer` без зсуву | чужі байти, інша довжина |
| `subarray` у довгий кеш | пам'ять не звільняється |
| `allocUnsafe` і надіслати цілком | витік таємниць |
| шукати витік буферів у знімку купи | там лише крихітні вікна |
| `--max-old-space-size` проти буферів | не діє на них |

## Шпаргалка

- Байти поза купою: `arrayBuffers`, `rss`.
- Запас 8 КіБ для < 4 КіБ; `alloc` — завжди окремо.
- Надовго — копія або рядок.
- `(b.buffer, b.byteOffset, b.length)`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Який метод гарантує нулі?

**2.** Де лежать байти буфера — у купі V8 чи поза нею?

**3.** Чому `Buffer.alloc(20)` не бере із запасу?

### Рівень 2. Розуміння

**4.** Контейнеру дали 512 МБ, Node — `--max-old-space-size=400`. Чому його все одно вбивають?

**5.** Чому запас вирівнює початок до 8?

**6.** Чим `Buffer.copyBytesFrom(words)` відрізняється від `Buffer.from(words)` для `Uint16Array`?

```js
const words = new Uint16Array([1, 258]);
console.log(Buffer.from(words), Buffer.copyBytesFrom(words));
```

### Рівень 3. Застосування

**7.** Напишіть `compact(buffer)`: повертає сам буфер, якщо він займає більшість своєї пам'яті, інакше — копію.

```js
const compact = (buffer, share = 0.5) => (buffer.length >= buffer.buffer.byteLength * share ? buffer : Buffer.from(Uint8Array.from(buffer).buffer));
const big = Buffer.alloc(1000);
console.log(compact(big) === big, compact(big.subarray(0, 10)).buffer.byteLength);
```

**8.** Порахуйте, скільки окремих шматків пам'яті стоїть за тисячею буферів по 100 байтів, створених `from` і `alloc`.

```js
const count = (make) => new Set(Array.from({ length: 1000 }, make).map(({ buffer }) => buffer)).size;
console.log(count(() => Buffer.from("x".repeat(100))), count(() => Buffer.alloc(100)));
```

**9.** Напишіть запас власноруч: `take(size)` ріже один `ArrayBuffer`, поки є місце.

```js
const createPool = (size = 1024) => {
  let [memory, used] = [new ArrayBuffer(size), 0];
  return (need) => {
    if (need > size / 2) return Buffer.from(new ArrayBuffer(need));
    if (used + need > size) [memory, used] = [new ArrayBuffer(size), 0];
    const piece = Buffer.from(memory, used, need);
    used = Math.ceil((used + need) / 8) * 8;
    return piece;
  };
};
const take = createPool();
const pieces = [take(10), take(10), take(600), take(500), take(500)];
console.log(pieces.map(({ byteOffset, buffer }) => `${byteOffset}/${buffer.byteLength}`).join(" "));
```

### Відповіді

1. `Buffer.alloc`.

2. Поза нею; у купі лише об'єкт-вікно.

3. Довелося б стирати шматок, а пам'ять була б спільною. `alloc` обіцяє чисту й окрему.

4. Прапорець обмежує лише купу. Буфери, стеки потоків, сам код — понад це, і разом вони перевищили 512.

5. Щоб на буфер можна було одразу накласти `Float64Array` чи `BigInt64Array`. Та після `subarray(1)` це вже не гарантовано.

6. `<Buffer 01 02> <Buffer 01 00 02 01>` — перша бере числа й обрізає, друга копіює справжні байти.

7. `true 10` — `Uint8Array.from` створює окрему пам'ять рівно за розміром, поза запасом.

8. `14 1000` — із запасу беруть по 104 байти (вирівнювання), тобто 78 у кожні 8 КіБ: вийшло б 13 шматків, та перший запас уже був початий.

9. `0/1024 16/1024 0/600 32/1024 0/1024` — звільняти нічого не треба: збирач прибере запас, коли зникнуть усі його шматки. Саме тому один довгожитель тримає весь.
