# Диски, SSD і RAID

Один пристрій шукає дані механічною рукою, що літає над пластиною зі швидкістю автомобіля на трасі. Другий не має рухомих частин, зате не вміє **перезаписувати**. Обидва показують ядру однаковий інтерфейс: «прочитай блок номер N». За цією однаковістю ховаються закони, які визначили будову файлових систем, баз даних і ціну вашого сервера.

Пов'язані нотатки: [[14 Пристрої, переривання і драйвери]], [[16 Файлова система зсередини]], [10-large-files-and-speed.md](../programming/js/node/core-concepts/file-system/10-large-files-and-speed.md), [[02 Як влаштований рушій бази]], [[Операційні системи — зміст]].

---

## 1. Жорсткий диск: час — це рух

Пластини обертаються, голівка — на важелі. Щоб прочитати сектор:

$$t = t_{\text{пошук}} + t_{\text{оберт}} + \frac{\text{розмір}}{\text{швидкість}}$$

- **Пошук** — перевести важіль: 4–10 мс.
- **Оберт** — дочекатися сектора: у середньому **пів оберту**. За 7200 об/хв оберт триває 8,33 мс, отже 4,17.
- **Передача** — ~200 МБ/с.

```js
const time = (bytes, { seek = 8, rpm = 7200, speed = 200e6 } = {}) => seek + 30000 / rpm + (bytes / speed) * 1000;
for (const size of [4096, 2 ** 20, 2 ** 27]) {
  const ms = time(size);
  console.log(`${String(size).padStart(9)} bytes: ${ms.toFixed(1).padStart(6)} ms, ${((size / ms) / 1000).toFixed(1).padStart(6)} MB/s`);
}
console.log("random reads per second:", Math.round(1000 / time(4096)), "| 1 GB at random, 4 KB each:", ((1e9 / 4096) * time(4096) / 3.6e6).toFixed(2), "hours");
```

```text
     4096 bytes:   12.2 ms,    0.3 MB/s
  1048576 bytes:   17.4 ms,   60.2 MB/s
134217728 bytes:  683.3 ms,  196.4 MB/s
random reads per second: 82 | 1 GB at random, 4 KB each: 0.83 hours
```

4 КіБ випадково — 0,3 МБ/с; підряд — 200. Різниця в **шістсот разів** — і є причина, чому бази десятиліттями боролися за послідовний доступ.

## 2. Упорядкувати чергу

Раз дорогий рух, переставимо запити:

- **FCFS** — як прийшли;
- **SSTF** — найближчий: швидко, але далекі можуть голодувати;
- **SCAN** («ліфт») — іти в один бік до кінця, тоді назад;
- **C-SCAN** — завжди в один бік: рівномірніше чекання.

```js
const queue = [98, 183, 37, 122, 14, 124, 65, 67];
const start = 53;
const orders = {
  FCFS: () => queue,
  SSTF: () => {
    const left = [...queue];
    const order = [];
    for (let at = start; left.length; at = order.at(-1)) order.push(left.splice(left.indexOf(left.reduce((a, b) => (Math.abs(b - at) < Math.abs(a - at) ? b : a))), 1)[0]);
    return order;
  },
  LOOK: () => [...queue.filter((x) => x >= start).sort((a, b) => a - b), ...queue.filter((x) => x < start).sort((a, b) => b - a)],
  "C-LOOK": () => [...queue.filter((x) => x >= start).sort((a, b) => a - b), ...queue.filter((x) => x < start).sort((a, b) => a - b)],
};
for (const [name, make] of Object.entries(orders)) {
  const order = make();
  const path = order.reduce(([sum, at], next) => [sum + Math.abs(next - at), next], [0, start])[0];
  console.log(name.padEnd(6), String(path).padStart(4), order.join(" "));
}
```

```text
FCFS    640 98 183 37 122 14 124 65 67
SSTF    236 65 67 37 14 98 122 124 183
LOOK    299 65 67 98 122 124 183 37 14
C-LOOK  322 65 67 98 122 124 183 14 37
```

(LOOK — SCAN, що розвертається біля останнього запиту, а не краю.) Упорядковує і ядро, і сам диск — він краще знає, де сектор в оберті. Для SSD це не потрібно: планувальник ядра там часто вимикають.

## 3. SSD: не можна переписати

Комірка — заряд у пастці. Три дії різного розміру:

| Дія | Одиниця | Час |
|---|---|---|
| читання | **сторінка**, 4–16 КіБ | ~50 мкс |
| запис | сторінка, **лише стерта** | ~500 мкс |
| стирання | **блок**, сотні сторінок | ~3 мс |

Змінити один байт на місці неможливо: довелося б стерти весь блок із чужими даними. До того ж комірка витримує обмежену кількість стирань: тисячі (TLC), сотні-тисяча (QLC).

Тому всередині SSD — власна маленька «операційна система», **FTL** (flash translation layer): таблиця «логічна сторінка → фізична». Запис іде в **нове** стерте місце, стара сторінка стає сміттям. Коли вільних блоків мало, **збирач** бере блок, де найбільше сміття, переносить живі, стирає.

`ssd.mjs`

```js
export class SSD {
  constructor({ blocks, pages, spare }) {
    this.pages = pages;
    this.logical = (blocks - spare) * pages;
    this.map = new Array(this.logical).fill(null);
    this.blocks = Array.from({ length: blocks }, () => ({ live: new Map(), next: 0, erased: 0 }));
    this.free = this.blocks.slice(1);
    this.open = this.blocks[0];
    this.asked = 0;
    this.written = 0;
  }
  #put(page) {
    if (this.open.next === this.pages) this.open = this.free.shift();
    this.map[page]?.live.delete(page);
    this.open.live.set(page, true);
    this.open.next++;
    this.map[page] = this.open;
    this.written++;
  }
  write(page) {
    this.asked++;
    this.#put(page);
    while (this.free.length < 2) this.#collect();
  }
  trim(page) {
    this.map[page]?.live.delete(page);
    this.map[page] = null;
  }
  #collect() {
    const victim = this.blocks.filter((b) => b !== this.open && b.next === this.pages).reduce((a, b) => (b.live.size < a.live.size || (b.live.size === a.live.size && b.erased < a.erased) ? b : a));
    for (const page of [...victim.live.keys()]) this.#put(page);
    Object.assign(victim, { next: 0, erased: victim.erased + 1 });
    this.free.push(victim);
  }
  get amplification() {
    return (this.written / this.asked).toFixed(2);
  }
}
```

```js
import { SSD } from "./ssd.mjs";

const fill = (ssd) => {
  for (let i = 0; i < ssd.logical; i++) ssd.write(i);
  ssd.asked = ssd.written = 0;
  return ssd;
};
let seed = 13;
const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
for (const spare of [6, 12, 25]) {
  const [line, chaos] = [1, 2].map(() => fill(new SSD({ blocks: 100, pages: 64, spare })));
  for (let i = 0; i < 40_000; i++) {
    line.write(i % line.logical);
    chaos.write(random(chaos.logical));
  }
  console.log(`spare ${spare}%: sequential ×${line.amplification}, random ×${chaos.amplification}`);
}
```

```text
spare 6%: sequential ×1.00, random ×10.51
spare 12%: sequential ×1.00, random ×4.72
spare 25%: sequential ×1.00, random ×2.23
```

Це **посилення запису** (write amplification): попросили один — насправді записано кілька. Випадкові дрібні записи на майже повний диск і повільніші, і вбивають його швидше. Ліки видно з таблиці: **запас** (тому не забивайте SSD до краю) і послідовний запис (тому бази люблять LSM-дерева).

**TRIM**: файлова система каже «ці блоки мені не потрібні». Без неї SSD сумлінно переносить давно видалені файли.

```js
import { SSD } from "./ssd.mjs";

const run = (trim) => {
  const ssd = new SSD({ blocks: 100, pages: 64, spare: 6 });
  for (let i = 0; i < ssd.logical; i++) ssd.write(i);
  if (trim) for (let i = ssd.logical / 2; i < ssd.logical; i++) ssd.trim(i);
  ssd.asked = ssd.written = 0;
  let seed = 13;
  for (let i = 0; i < 40_000; i++) ssd.write((seed = (seed * 48271) % 2147483647) % (ssd.logical / 2));
  return ssd.amplification;
};
console.log("half of the files deleted: without TRIM ×" + run(false), "| with TRIM ×" + run(true));
```

```text
half of the files deleted: without TRIM ×6.07 | with TRIM ×1.20
```

**Вирівнювання зносу**: стирати блоки рівномірно, зокрема зрідка переносити й ті дані, що ніколи не змінюються, — вони займають найсвіжіші блоки.

Наслідок для безпеки: «перезаписати файл нулями» на SSD **не стирає** даних — вони в старій сторінці. Надійно — шифрувати весь диск і викинути ключ.

## 4. Паралельність

SSD — це десятки мікросхем. Один запит за раз завантажує одну. Тому продуктивність міряють із **глибиною черги**: одне читання за 80 мкс — 12 500 за секунду, а 64 водночас — сотні тисяч. Закон Літтла: *одночасних = потік × час*.

```js
for (const depth of [1, 8, 64, 256]) {
  const limit = 800_000;
  const ideal = depth / 80e-6;
  console.log(`depth ${String(depth).padStart(3)}: ${Math.round(Math.min(ideal, limit))} reads/s, latency ${(Math.max(80e-6, depth / limit) * 1e6).toFixed(0)} µs`);
}
```

```text
depth   1: 12500 reads/s, latency 80 µs
depth   8: 100000 reads/s, latency 80 µs
depth  64: 800000 reads/s, latency 80 µs
depth 256: 800000 reads/s, latency 320 µs
```

Після насичення глибша черга додає лише чекання. Інтерфейс SATA дозволяв 32 завдання в одній черзі; **NVMe** — десятки тисяч черг, по одній на ядро, без спільного замка.

## 5. RAID: багато дисків як один

| Рівень | Ідея | Корисна місткість (n дисків) | Переживе | Дрібний запис |
|---|---|---|---|---|
| **0** | смуги | n | жодного | ×1 |
| **1 / 10** | копії | n/2 | один (у парі) | ×2 |
| **5** | смуги + парність | n − 1 | один | ×4 |
| **6** | дві парності | n − 2 | два | ×6 |

**Парність** — XOR. P = A ⊕ B ⊕ C. Загинув B — B = A ⊕ C ⊕ P, бо x ⊕ x = 0:

```js
const xor = (...blocks) => blocks.reduce((a, b) => Buffer.from(a.map((byte, i) => byte ^ b[i])));
const [a, b, c] = ["disk", "data", "here"].map((text) => Buffer.from(text));
const parity = xor(a, b, c);
console.log("lost the second disk:", xor(a, c, parity).toString());
const changed = Buffer.from("DATA");
const quick = xor(parity, b, changed);
console.log("parity from two reads:", quick.equals(xor(a, changed, c)));
```

```text
lost the second disk: data
parity from two reads: true
```

Другий рядок пояснює «×4»: змінити один блок — прочитати **старий блок і стару парність**, записати обидва нові.

**Дірка запису.** Новий блок записано, парність — ні, світло зникло. Тепер вона не сходиться, і після загибелі іншого диска відновиться **сміття**. Ліки — журнал, батарея в контролері або копіювання під час запису (RAID-Z у ZFS).

**Чому RAID 5 на великих дисках небезпечний.** Відновлюючи, треба прочитати **всі** решту дисків без жодної помилки:

```js
const survive = (terabytes, disks, errorPerBits) => (1 - 1 / errorPerBits) ** ((disks - 1) * terabytes * 8e12);
for (const [size, rate] of [[1, 1e14], [12, 1e14], [12, 1e15]]) console.log(`${size} TB × 6, one error per ${rate.toExponential()} bits: rebuild succeeds ${(100 * survive(size, 6, rate)).toFixed(0)}%`);
```

```text
1 TB × 6, one error per 1e+14 bits: rebuild succeeds 67%
12 TB × 6, one error per 1e+14 bits: rebuild succeeds 1%
12 TB × 6, one error per 1e+15 bits: rebuild succeeds 62%
```

Паспортні числа песимістичні, але напрям правильний: тому на великих дисках беруть RAID 6 або 10.

**RAID — не резервна копія.** Видалений файл зникне з усіх дисків однаково швидко.

## 6. Тихі помилки

Диск інколи повертає **не те**, не кажучи про помилку: біт перевернувся, запис ліг не туди. RAID 1 побачить дві різні копії й не знатиме, котра правильна. Ліки — **контрольна сума, що лежить окремо** від даних: у ZFS і Btrfs вона в батьківському блоці. Тоді зіпсовану копію впізнають і виправлять із другої.

## Ключовий приклад: база робить 200 записів за секунду й не більше

Диск на 200 МБ/с, записи по 100 байтів. Чому 200, а не мільйон?

**Спосіб 1 — рух.** Кожен `fsync` чекає фізичного запису. Пошук 0 (журнал послідовний), але треба дочекатися **оберту**: 7200/60 = 120 обертів за секунду; кілька секторів за оберт — сотня-дві записів.

**Спосіб 2 — байти.** 200 × 100 Б = 20 КБ/с. Отже, пропускна здатність ні до чого.

**Спосіб 3 — групувати.** Один `fsync` на багато транзакцій:

```js
const perSecond = (group, flushMs = 8.3) => Math.floor((1000 / flushMs) * group);
console.log([1, 10, 100].map((group) => `group ${group}: ${perSecond(group)}`), "| SSD, 0.1 ms:", perSecond(1, 0.1));
```

```text
[ 'group 1: 120', 'group 10: 1204', 'group 100: 12048' ] | SSD, 0.1 ms: 10000
```

**Урок:** спитайте, **скільки разів** чекаємо на пристрій, а не скільки байтів пишемо.

## Кілька способів зрозуміти

- **Бібліотекар із драбиною** (HDD): переставити драбину довго, взяти сусідню книжку — мить.
- **Грифельна дошка без ганчірки** (SSD): стерти можна лише всю; тож пишемо на новій, а стару миємо, коли на ній майже нічого живого.
- **Парність — рівняння** з одним невідомим.

## Передбачте

1. Новий SSD швидкий, через пів року заповнений на 98 % — повільний. Чому?

*Міркування:* запасу мало; кожен запис тягне перенесення живих сторінок.

2. Чотири диски в RAID 0. Ризик втратити все проти одного диска?

*Міркування:* приблизно вчетверо більший: досить загибелі будь-якого.

3. Дефрагментація SSD.

*Міркування:* користі майже немає (пошук безплатний), а стирання витрачено.

## Типові помилки

| Помилка | Правильно |
|---|---|
| МБ/с із реклами — швидкість моєї бази | там важать IOPS і затримка `fsync` |
| RAID = резервна копія | захист від смерті диска, не від помилок |
| «стер нулями» на SSD | старі сторінки лишилися |
| великий SSD можна забити | запас — це швидкість і довголіття |

## Шпаргалка

- HDD: пошук + пів оберту + передача; ~80–100 випадкових/с.
- SSD: пише лише в стерте; FTL, збирач, посилення запису, TRIM.
- Глибина черги × час = потік.
- Парність — XOR; запис ×4; дірка запису.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Скільки в середньому чекати оберту на диску 15 000 об/хв?

```js
console.log(30000 / 15000, "ms");
```

**2.** Вісім дисків по 4 ТБ у RAID 6. Скільки місця?

**3.** Чому SSD не може просто змінити байт?

### Рівень 2. Розуміння

**4.** Чому послідовний запис майже не створює посилення?

**5.** Чому SSTF може морити голодом?

**6.** RAID 1, копії різні. Як дізнатися правильну?

### Рівень 3. Застосування

**7.** SSD на 1 ТБ витримує 600 ТБ записаного. База пише 50 ГБ на день із посиленням 4. На скільки років?

```js
console.log((600e12 / (50e9 * 4) / 365).toFixed(1));
```

**8.** Відновіть блок 3 із чотирьох дисків і парності в шістнадцятковому записі.

```js
const disks = [0x1f, 0xa0, null, 0x33];
const parity = 0x5c;
console.log(disks.reduce((a, b) => a ^ (b ?? 0), parity).toString(16));
```

**9.** Порівняйте: прочитати 10 000 випадкових блоків по 4 КіБ проти всього гігабайта підряд на HDD.

```js
console.log(((10_000 * 12.2) / 1000).toFixed(0), "s |", (1e9 / 200e6).toFixed(0), "s");
```

### Відповіді

1. `2 ms` — пів оберту.

2. 24 ТБ.

3. Запис можливий лише в стерту сторінку, а стирають цілим блоком.

4. Цілі блоки старіють одночасно: збирач бере блок, де живих немає, і переносити нічого.

5. Поки поруч із голівкою з'являються нові запити, далекий не дочекається.

6. Без зовнішньої суми — ніяк. Потрібна сума, записана окремо.

7. `8.2` — вісім років — якщо виробник не врахував посилення у своєму числі (зазвичай уже врахував частково).

8. `d0` — XOR усього, що лишилося.

9. `122 s | 5 s` — 122 с проти 5. Тому база інколи свідомо ігнорує індекс і читає все.
