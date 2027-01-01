# LSM-дерева

B⁺-дерево, щоб записати сто байтів, переписує сторінку на вісім тисяч — ще й у випадковому місці. Потік подій, сто тисяч записів за секунду, його доб'є. А якщо **ніколи не змінювати** записаного? Складати нове в пам'яті, скидати на диск відсортованим файлом, а лад наводити згодом, у тлі. Так народилося LSM — серце RocksDB, Cassandra, ScyllaDB, LevelDB. Записи стали дешевими. Рахунок прийде читачам — і тим, хто прибирає.

Пов'язані нотатки: [[09 B⁺-дерево на диску]], [[11 Стовпцеве зберігання]], [[35-project-key-value-store|сховище ключів і значень на C]], [[Теорія баз даних — зміст]].

---

Код спирається на файли з попередніх нотаток: `extendible.mjs` — [[10 Хеш, бітмапи й просторові індекси]].

## 1. Будова

1. Запис іде в **журнал** (на випадок збою) і в **memtable** — упорядковану структуру в пам'яті (список із пропусками, дерево).
2. Memtable заповнилася — стає незмінною, її скидають на диск **відсортованим файлом** (SSTable: sorted string table). Послідовний запис.
3. Файлів більшає. **Ущільнення** (compaction) зливає кілька в один, викидаючи застарілі версії.

Вилучити не можна — файли незмінні. Тож пишуть **надгробок** (tombstone): «ключа немає». Він перекриває старіші версії, і прибрати його можна, лише коли під ним не лишилося нічого.

**Читання**: memtable → файли від найновішого до найдавнішого; перше знайдене — правда. Ключ, якого немає, шукатимуть **скрізь**. Рятує **фільтр Блума** на кожен файл: «точно немає» або «мабуть, є».

Усередині файлу: блоки по кілька кілобайтів, **розріджений індекс** (перший ключ кожного блоку), фільтр. Один пошук у файлі — не більше одного читання блоку.

`lsm.mjs`

```js
import { hash } from "./extendible.mjs";

class Bloom {
  constructor(keys, perKey = 10) {
    this.bits = new Uint8Array(Math.max(8, Math.ceil((keys.length * perKey) / 8)));
    this.count = Math.max(1, Math.round(perKey * Math.LN2));
    for (const key of keys) for (const at of this.places(key)) this.bits[at >> 3] |= 1 << (at & 7);
  }
  *places(key) {
    const [a, b] = [hash(key), hash(`${key}#`) | 1];
    for (let i = 0; i < this.count; i++) yield (a + Math.imul(i, b) >>> 0) % (this.bits.length * 8);
  }
  has(key) {
    for (const at of this.places(key)) if (!(this.bits[at >> 3] & (1 << (at & 7)))) return false;
    return true;
  }
}
export const GONE = Symbol("gone");
class Table {
  constructor(rows) {
    Object.assign(this, { rows, low: rows[0][0], high: rows.at(-1)[0], bloom: new Bloom(rows.map(([k]) => k)) });
  }
  find(key) {
    let [low, high] = [0, this.rows.length - 1];
    while (low <= high) {
      const middle = (low + high) >> 1;
      if (this.rows[middle][0] === key) return this.rows[middle][1];
      if (this.rows[middle][0] < key) low = middle + 1;
      else high = middle - 1;
    }
  }
}
export const merge = (sources, { last }) => {
  const all = new Map();
  for (const rows of sources.toReversed()) for (const [key, value] of rows) all.set(key, value);
  return [...all].filter(([, value]) => !(last && value === GONE)).sort(([a], [b]) => (a < b ? -1 : 1));
};
export class Lsm {
  constructor({ memory = 100, ratio = 4, style = "leveled", bloom = true } = {}) {
    Object.assign(this, { memory, ratio, style, bloom, fresh: new Map(), levels: [], written: 0, put: 0, probes: 0 });
  }
  set(key, value) {
    this.put++;
    this.fresh.set(key, value);
    if (this.fresh.size >= this.memory) this.flush();
  }
  delete(key) {
    this.set(key, GONE);
  }
  add(level, rows) {
    if (!rows.length) return;
    this.written += rows.length;
    (this.levels[level] ??= []).unshift(new Table(rows));
  }
  flush() {
    const rows = [...this.fresh].sort(([a], [b]) => (a < b ? -1 : 1));
    this.fresh.clear();
    if (this.style === "leveled") return this.push(0, rows);
    this.add(0, rows);
    for (let i = 0; this.levels[i]?.length >= this.ratio; i++) {
      const sources = this.levels[i].map((t) => t.rows);
      this.levels[i] = [];
      this.add(i + 1, merge(sources, { last: !this.levels.slice(i + 1).some((l) => l?.length) }));
    }
  }
  push(level, rows) {
    const here = (this.levels[level] ?? []).map((t) => t.rows);
    this.levels[level] = [];
    const merged = merge([rows, ...here], { last: !this.levels.slice(level + 1).some((l) => l?.length) });
    this.add(level, merged);
    if (merged.length > this.memory * this.ratio ** (level + 1)) {
      this.levels[level] = [];
      this.push(level + 1, merged);
    }
  }
  get(key) {
    if (this.fresh.has(key)) return this.fresh.get(key) === GONE ? undefined : this.fresh.get(key);
    for (const level of this.levels) for (const table of level ?? []) {
      if (key < table.low || key > table.high || (this.bloom && !table.bloom.has(key))) continue;
      this.probes++;
      const value = table.find(key);
      if (value !== undefined) return value === GONE ? undefined : value;
    }
  }
  range(from, to) {
    const sources = [this.fresh, ...this.levels.flatMap((l) => l ?? []).map((t) => t.rows)];
    return merge(sources.map((rows) => [...rows].filter(([k]) => k >= from && k <= to)), { last: true });
  }
  get stored() {
    return this.levels.flat().reduce((sum, t) => sum + (t?.rows.length ?? 0), 0);
  }
  get shape() {
    return this.levels.map((l) => (l ?? []).map((t) => t.rows.length).join("+") || "-").join(" | ");
  }
}
```

```js
import { Lsm } from "./lsm.mjs";

let seed = 5;
const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
for (const style of ["leveled", "tiered"]) {
  const [tree, model] = [new Lsm({ memory: 50, style }), new Map()];
  let wrong = 0;
  for (let i = 0; i < 20_000; i++) {
    const key = `k${random(3000)}`;
    random(5) ? (tree.set(key, i), model.set(key, i)) : (tree.delete(key), model.delete(key));
    if (i % 7 === 0 && tree.get(`k${i % 3000}`) !== model.get(`k${i % 3000}`)) wrong++;
  }
  const expected = [...model].filter(([k]) => k >= "k1" && k <= "k2").length;
  console.log(style.padEnd(8), "wrong:", wrong, "| range:", tree.range("k1", "k2").length === expected, "| levels:", tree.shape);
}
```

```text
leveled  wrong: 0 | range: true | levels: - | 466 | 2411
tiered   wrong: 0 | range: true | levels: - | 195+198+193 | - | 1941+1997 | 2334
```

## 2. Дві стратегії ущільнення

**Рівнями** (leveled): на кожному рівні — один відсортований набір, кожен наступний у T разів більший. Нове **зливають** із наявним. Читати мало, місця зайвого мало, переписувати багато.

**Ярусами** (tiered): на рівні до T файлів; назбиралося — злити всі в один на рівень нижче. Кожен запис переписується раз на рівень. Писати дешево, але читати — з багатьох файлів, а місця зайвого — до кількох разів.

Три «надлишки» (amplification):

- **запису**: скільки байтів пішло на диск на байт корисного;
- **читання**: скільки читань на запит;
- **місця**: скільки зайнято на байт живих даних.

```js
import { Lsm } from "./lsm.mjs";

const keys = 20_000;
let seed = 7;
const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
const id = (i) => String(i).padStart(6, "0");
for (const [style, ratio] of [["leveled", 4], ["leveled", 10], ["tiered", 4], ["tiered", 10]]) {
  const tree = new Lsm({ memory: 200, ratio, style });
  for (let i = 0; i < 100_000; i++) tree.set(id(random(keys)), i);
  const space = (tree.stored / keys).toFixed(2);
  const measure = (bloom) => {
    Object.assign(tree, { bloom, probes: 0 });
    for (let i = 0; i < 5000; i++) tree.get(id(random(keys)));
    return (tree.probes / 5000).toFixed(2);
  };
  console.log(style.padEnd(8), "ratio", String(ratio).padEnd(3), "write", (tree.written / tree.put).toFixed(1).padStart(4), "| read", measure(false), "with bloom", measure(true), "| space", space);
}
```

```text
leveled  ratio 4   write  8.2 | read 2.81 with bloom 1.01 | space 1.15
leveled  ratio 10  write 13.0 | read 1.96 with bloom 1.00 | space 1.01
tiered   ratio 4   write  3.7 | read 4.79 with bloom 1.02 | space 2.80
tiered   ratio 10  write  2.4 | read 12.93 with bloom 1.08 | space 3.46
```

Оце і є **теорема RUM** на ділі (Read, Update, Memory): зменшуючи два надлишки, збільшуєте третій. B⁺-дерево — одна точка цього простору, LSM дає **ручку**, якою можна їздити. «Чи не можна мати все?» — ні, можна лише обрати.

Справжні рівні не зливають цілком: рівень порізано на файли по десятки мегабайтів, і один файл згори зливають лише з тими, чиї ключі він **перекриває**.

## 3. Фільтр Блума

Скільки бітів на ключ? При b бітах і k ≈ 0,69·b хешах помилка ≈ 0,6185ᵇ: 10 бітів — близько 1 %. На мільярд ключів — 1,2 ГБ пам'яті, аби на відсутній ключ диска майже не торкатися.

```js
import { Lsm } from "./lsm.mjs";

const tree = new Lsm({ memory: 5000, style: "tiered", ratio: 100 });
for (let i = 0; i < 50_000; i++) tree.set(`k${i}`, i);
const [table] = tree.levels[0];
let yes = 0;
for (let i = 0; i < 100_000; i++) if (table.bloom.has(`no${i}`)) yes++;
console.log("false positives:", (yes / 1000).toFixed(2), "% | theory:", (100 * 0.6185 ** 10).toFixed(2), "%");
```

```text
false positives: 0.86 % | theory: 0.82 %
```

Діапазон фільтр не рятує: про «чи є щось між a і b» він не знає. Тому діапазони в LSM дорожчі: злиття всіх файлів на льоту. (Для коротких діапазонів є окремі фільтри — префіксні, SuRF.)

## 4. Що болить у житті

- **Затримки запису.** Ущільнення не встигає — файлів більшає — базі доводиться **гальмувати** письменників. Середнє чудове, найгірші секунди жахливі.
- **Надгробки.** Видалили мільйон рядків, і `SELECT … LIMIT 1` з початку діапазону переступає мільйон надгробків. Черга поверх LSM — класична антисхема.
- **Повернення з мертвих.** У розподіленій базі надгробок прибрали раніше, ніж про нього дізналася копія, що була вимкнена, — і видалене ожило. Тому надгробки живуть «пільговий строк».
- **Читання перед записом** вбиває перевагу: `UPDATE x = x + 1` мусить прочитати. Лікують **операцією злиття**: писати «+1», а скласти під час ущільнення.
- **Великі значення** переписують знову й знову. WiscKey: значення — в окремий журнал, у дереві лише вказівник.

```js
import { Lsm } from "./lsm.mjs";

const queue = new Lsm({ memory: 100, style: "tiered", ratio: 50 });
const id = (i) => String(i).padStart(6, "0");
for (let i = 0; i < 4000; i++) {
  queue.set(id(i), "job");
  if (i >= 5) queue.delete(id(i - 5));
}
const live = queue.range("000000", "999999").length;
const stored = queue.stored + queue.fresh.size;
console.log("live jobs:", live, "| entries a scan from the start walks over:", stored);
```

```text
live jobs: 5 | entries a scan from the start walks over: 4252
```

## 5. LSM чи B⁺-дерево

| | B⁺-дерево | LSM |
|---|---|---|
| запис | випадкові сторінки | послідовно, пачками |
| точкове читання | 1 читання | 1–кілька, з фільтром ≈ 1 |
| діапазон | швидко | злиття кількох |
| місце | 69 % заповнення | щільно + старі версії |
| стиснення | по сторінці | чудове: блоки незмінні |
| передбачуваність | рівна | сплески від ущільнення |

Загальне правило: записів багато або дані більші за пам'ять — LSM; читань і діапазонів більше, важлива рівна затримка — B⁺. А незмінні файли — ще й подарунок для копій, знімків і зберігання в об'єктному сховищі, де файл не можна змінити взагалі.

## Ключовий приклад: скільки разів перепишеться запис?

10 ГБ даних, memtable 64 МБ, T = 10.

**Спосіб 1 — рівнями.** Рівнів: log₁₀(10 000 / 64) ≈ 2,2 → 3. На кожному запис переписується в середньому до T, але не щоразу повний рівень: близько T/2. Разом 3 · 5 + 1 ≈ 16.

**Спосіб 2 — ярусами.** Раз на рівень: 3 + 1 ≈ 4.

**Спосіб 3 — B⁺-дерево.** Запис на 100 байтів, сторінка 8 КіБ, кожна зміна в окрему сторінку: 82 рази, плюс журнал. Але якщо сторінка до скидання прийме 20 змін — лише 4.

```js
const levels = Math.ceil(Math.log10(10_000 / 64));
console.log("leveled:", levels * 5 + 1, "| tiered:", levels + 1, "| b-tree, cold:", Math.round(8192 / 100), "| b-tree, 20 changes per page:", Math.round(8192 / 100 / 20));
```

```text
leveled: 16 | tiered: 4 | b-tree, cold: 82 | b-tree, 20 changes per page: 4
```

**Урок:** «LSM пише менше» — правда за **випадкових** записів у велику базу. Якщо гарячі сторінки живуть у пам'яті, B⁺-дерево не програє.

## Кілька способів зрозуміти

- **Пошта на столі:** нові листи — зверху на купу; раз на тиждень розкладаєте купу в теки; раз на рік теки — в архів.
- **Злиттям сортування, розтягнуте в часі:** ті самі проходи, лише вони відбуваються, поки дані вживають.
- **Борг:** запис бере в кредит, ущільнення сплачує тіло, читання — відсотки.

## Передбачте

1. Видалили 90 % ключів. Місце на диску?

*Міркування:* спершу **зросло**: додалися надгробки. Звільниться після ущільнення найнижчого рівня.

2. Вимкнули фільтри Блума, усі запитані ключі існують і лежать на найнижчому рівні.

*Міркування:* зайве читання на кожному рівні вище. Фільтр корисний не лише для відсутніх ключів.

3. Ключі завжди зростають (час).

*Міркування:* файли не перекриваються, зливати нічого; розумна база просто опускає їх рівнем нижче.

## Типові помилки

| Помилка | Правильно |
|---|---|
| черга з вилученням у LSM | інша структура або розділи за часом |
| «записи безплатні» | надлишок запису з'їсть ресурс SSD |
| читати перед кожним записом | сліпий запис або злиття |
| міряти лише середню затримку | дивитися 99,9-й процентиль під час ущільнення |

## Шпаргалка

- Журнал + memtable → SSTable → ущільнення. Вилучення — надгробок.
- Рівні: мало читань, багато записів. Яруси — навпаки.
- Блум: 10 бітів ≈ 1 %. Діапазонам не допомагає.
- RUM: оберіть два.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чому SSTable можна записати швидко, навіть коли ключі прийшли врозкид?

**2.** У яких трьох місцях може бути значення ключа, і яке правильне?

**3.** Скільки рівнів потрібно для 1 ТБ при memtable 128 МБ і T = 10?

```js
console.log(Math.ceil(Math.log10(1e12 / 128e6)));
```

### Рівень 2. Розуміння

**4.** Чому надгробок не можна викинути під час злиття двох верхніх рівнів?

**5.** Чому в рівневій стратегії зайвого місця близько 1/T?

**6.** Чому читання з LSM не потребує блокувань?

### Рівень 3. Застосування

**7.** Покажіть, що передчасне прибирання надгробка повертає видалене.

```js
import { GONE, merge } from "./lsm.mjs";

const [fresh, middle, old] = [[["a", 2]], [["b", GONE]], [["b", 1]]];
const early = merge([fresh, middle], { last: true });
const right = merge([fresh, middle], { last: false });
const final = (top) => merge([top, old], { last: true }).map((r) => r.join("=")).join(" ");
console.log("dropped early:", final(early), "| kept:", final(right));
```

**8.** Лічильники без читання: операція злиття.

```js
const files = [[["a", 1], ["b", 1]], [["a", 1]], [["a", 1], ["c", 1]]];
const total = new Map();
for (const file of files) for (const [key, add] of file) total.set(key, (total.get(key) ?? 0) + add);
console.log(Object.fromEntries(total));
```

**9.** Порівняйте рівні й яруси на читанні діапазону: скільки джерел треба злити?

```js
import { Lsm } from "./lsm.mjs";

let seed = 3;
const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
for (const style of ["leveled", "tiered"]) {
  const tree = new Lsm({ memory: 200, ratio: 8, style });
  for (let i = 0; i < 90_000; i++) tree.set(String(random(20_000)).padStart(6, "0"), i);
  console.log(style, tree.levels.flat().filter(Boolean).length);
}
```

### Відповіді

1. Їх упорядковано в пам'яті, на диск ідуть поспіль.

2. memtable, новіші й старіші файли; правильне — найновіше.

3. `4` — кожен рівень удесятеро більший: 1,28 ГБ, 12,8, 128, 1280.

4. Нижче може лежати стара версія; без надгробка вона «оживе».

5. Найнижчий рівень містить майже всі дані, а всі верхні разом — близько 1/T від нього; застарілим може бути лише стільки.

6. Файли незмінні: досить утримувати список файлів, чинний на мить початку.

7. `dropped early: a=2 b=1 | kept: a=2` — прапор `last` дозволено лише тоді, коли нижче нічого немає.

8. `{ a: 3, b: 1, c: 1 }` — працює для сполучних операцій: порядок групування файлів не впливає на суму.

9. Вивід:

   ```text
   leveled 3
   tiered 20
   ```

   Яруси мають більше файлів, що перекриваються, — кожен діапазон дорожчий.
