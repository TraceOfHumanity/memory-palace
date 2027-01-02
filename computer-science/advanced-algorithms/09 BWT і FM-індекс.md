# BWT і FM-індекс

Стиснений файл зазвичай німий: щоб щось у ньому знайти, треба розпакувати. А тепер неймовірне: є стиснене подання, у якому пошук **швидший**, ніж в оригіналі, — час залежить лише від довжини зразка. На ньому тримаються `bzip2` і програми, що шукають уривки в людському геномі, три мільярди літер якого вміщуються в пам'ять ноутбука.

Пов'язані нотатки: [[07 Суфіксний масив]], [[12 Теорія інформації]], [коди Гаффмана](../algorithms/greedy/huffman-coding.md), [[10 Хеш, бітмапи й просторові індекси]].

---

## 1. Перетворення Барроуза — Вілера

Дописуємо до тексту знак кінця `$`, менший за всі літери. Виписуємо всі **циклічні зсуви**, сортуємо, беремо **останній стовпець**:

```text
перший F       останній L
   $ banana       $banan a
   a $banan       a$bana n
   a na$ban       ana$ba n
   a nana$b       anana$ b
   b anana$       banana $
   n a$bana       na$ban a
   n ana$ba       nana$b a
```

BWT(`banana`) = `annb$aa`. Зсуви, впорядковані за початком, — це хвости, тож L[i] — літера **перед** хвостом SA[i]. Отже, будуємо з суфіксного масиву за один прохід.

**Навіщо.** L — перестановка тих самих літер, але згрупована за тим, **що йде після** них. Перед `he ` майже завжди стоїть `t`, інколи `s` чи пробіл. Тому в L — довгі серії однакових літер, і вона чудово стискається.

```js
const transform = (text) => {
  const s = `${text}\u0000`;
  const sa = suffixArray(s);
  return { sa, last: Array.from(sa, (i) => s[i ? i - 1 : s.length - 1]).join("") };
};
const show = (s) => s.replaceAll("\u0000", "$");
```

```js
console.log(show(transform("banana").last));
const text = "the cat and the hat and the bat ate the rat on the mat ".repeat(20);
const runs = (s) => [...s].filter((c, i) => c !== s[i - 1]).length;
console.log("runs of equal letters:", runs(text), "→", runs(transform(text).last), "of", text.length);
```

```text
annb$aa
runs of equal letters: 1100 → 31 of 1100
```

## 2. Дивовижна властивість: назад без додаткових даних

Здається, перестановка знищила порядок. Але його можна відновити із самої L. Ключ — **LF-відповідність**:

> k-та за рахунком літера c у стовпці L — це **та сама** літера тексту, що k-та літера c у стовпці F.

Чому? Візьмімо рядки, що **починаються** з c: вони впорядковані за тим, що йде після c. Рядки, що **закінчуються** на c: вони впорядковані за своїм початком, а це — циклічно — те саме, що йде після c. Порядок однаковий.

F відновити легко: це відсортовані літери L. Досить знати C[c] — скільки літер, менших за c. Тоді

$$LF(i)=C[L[i]]+\text{(скільки літер } L[i] \text{ у } L \text{ до місця } i)$$

LF(i) — рядок, що починається літерою L[i], тобто крок по тексту **на одну назад**. Від рядка з `$` ідемо й виписуємо текст від кінця.

```js
const tables = (last) => {
  const counts = new Map();
  const before = Int32Array.from(last, (c) => {
    const k = counts.get(c) ?? 0;
    counts.set(c, k + 1);
    return k;
  });
  const smaller = new Map();
  let total = 0;
  for (const c of [...counts.keys()].sort()) {
    smaller.set(c, total);
    total += counts.get(c);
  }
  return { before, smaller, counts };
};
const restore = (last) => {
  const { before, smaller } = tables(last);
  const out = [];
  for (let i = 0; last[i] !== "\u0000"; i = smaller.get(last[i]) + before[i]) out.push(last[i]);
  return out.reverse().join("");
};
```

```js
console.log(restore("annb\u0000aa"));
let seed = 21;
const random = (n) => Array.from({ length: n }, () => String.fromCharCode(97 + ((seed = (seed * 48271) % 2147483647) % 4))).join("");
console.log("500 random texts restored:", Array.from({ length: 500 }, (_, i) => random(1 + (i % 50))).every((t) => restore(transform(t).last) === t));
```

```text
banana
500 random texts restored: true
```

Рядок 0 починається з `$`, тож його L — остання літера тексту. Звідти й рушаємо.

## 3. Стискання: BWT + посунь наперед + Гаффман

Самі серії ще треба використати. **Move-to-front:** тримаємо список літер; кожну замінюємо її номером у списку й переносимо наперед. Повтор дає 0, нещодавня літера — мале число. Тепер розподіл чисел **дуже** перекошений, і звичайний код Гаффмана чи арифметичний його добре стискає.

```js
const text = ("she sells sea shells on the sea shore the shells she sells are sea shells for sure " + "if she sells shells on the shore then the shells are sea shore shells ").repeat(6);
const mtf = (s) => {
  const list = [...new Set(s)].sort();
  return Array.from(s, (c) => {
    const i = list.indexOf(c);
    list.unshift(...list.splice(i, 1));
    return i;
  });
};
const entropy = (items) => {
  const counts = new Map();
  for (const x of items) counts.set(x, (counts.get(x) ?? 0) + 1);
  return [...counts.values()].reduce((h, c) => h - (c / items.length) * Math.log2(c / items.length), 0);
};
const { last } = transform(text);
console.log("bits per letter | plain:", entropy([...text]).toFixed(2), "| after BWT the same:", entropy([...last]).toFixed(2), "| BWT + MTF:", entropy(mtf(last)).toFixed(2), "| zeros:", (mtf(last).filter((x) => !x).length / last.length).toFixed(2));
```

```text
bits per letter | plain: 3.10 | after BWT the same: 3.11 | BWT + MTF: 0.55 | zeros: 0.93
```

BWT сама **нічого** не стискає — ентропія літер та сама (соту додав знак кінця). Вона перетворює **далекі** закономірності (контекст) на **близькі** (сусідство), які вже видно простому кодувальнику. Так працює `bzip2`, блоками до 900 КБ.

Порівняйте з `gzip`: той пам'ятає вікно 32 КБ і посилається назад. BWT бачить увесь блок, тому для тексту стискає краще, але повільніше.

## 4. Пошук назад

Ось головне. Зразок P шукаємо **з кінця**. Тримаємо відрізок рядків [lo, hi), що починаються з уже прочитаного хвоста зразка. Додаємо зліва літеру c. Які з цих рядків мають c **перед** собою? Ті, де L = c. А LF переводить їх у рядки, що починаються з c + хвіст, і вони лягають поруч:

$$lo' = C[c]+rank_c(lo),\qquad hi' = C[c]+rank_c(hi)$$

де rank_c(i) — скільки літер c у L до місця i. Два звертання на літеру — і після m кроків hi − lo дорівнює **кількості входжень**. Текст не потрібен зовсім!

```js
class FMIndex {
  constructor(text, { block = 64, sample = 32 } = {}) {
    const { sa, last } = transform(text);
    this.last = last;
    this.block = block;
    const letters = [...new Set(last)].sort();
    this.code = new Map(letters.map((c, i) => [c, i]));
    this.letters = letters.length;
    this.marks = new Uint32Array((Math.floor(last.length / block) + 1) * this.letters);
    const seen = new Uint32Array(this.letters);
    for (let i = 0; i <= last.length; i++) {
      if (i % block === 0) this.marks.set(seen, (i / block) * this.letters);
      if (i < last.length) seen[this.code.get(last[i])]++;
    }
    this.smaller = [0];
    for (let c = 0; c < this.letters; c++) this.smaller.push(this.smaller[c] + seen[c]);
    this.sampled = new Map();
    sa.forEach((position, row) => position % sample === 0 && this.sampled.set(row, position));
  }
  rank(c, i) {
    const b = Math.floor(i / this.block);
    let r = this.marks[b * this.letters + this.code.get(c)];
    for (let j = b * this.block; j < i; j++) r += this.last[j] === c;
    return r;
  }
  rows(pattern) {
    let [lo, hi] = [0, this.last.length];
    for (let k = pattern.length - 1; k >= 0 && lo < hi; k--) {
      const c = pattern[k];
      if (!this.code.has(c)) return [0, 0];
      const base = this.smaller[this.code.get(c)];
      [lo, hi] = [base + this.rank(c, lo), base + this.rank(c, hi)];
    }
    return [lo, hi];
  }
  count(pattern) {
    const [lo, hi] = this.rows(pattern);
    return Math.max(0, hi - lo);
  }
  locate(row) {
    let steps = 0;
    while (!this.sampled.has(row)) {
      const c = this.last[row];
      row = this.smaller[this.code.get(c)] + this.rank(c, row);
      steps++;
    }
    return this.sampled.get(row) + steps;
  }
  find(pattern) {
    const [lo, hi] = this.rows(pattern);
    return Array.from({ length: Math.max(0, hi - lo) }, (_, k) => this.locate(lo + k)).sort((a, b) => a - b);
  }
}
```

```js
const f = new FMIndex("banana", { block: 4, sample: 2 });
const names = ["a", "na", "ana"];
for (const p of names) console.log(p.padEnd(4), "rows", `[${f.rows(p).join(", ")})`, "| count", f.count(p), "| at", f.find(p).join(", "));
let seed = 33;
const int = (n) => (seed = (seed * 48271) % 2147483647) % n;
const random = (n) => Array.from({ length: n }, () => String.fromCharCode(97 + int(3))).join("");
let same = true;
for (let r = 0; r < 200; r++) {
  const text = random(150);
  const index = new FMIndex(text, { block: 16, sample: 8 });
  for (let k = 0; k < 20; k++) {
    const p = random(1 + int(5));
    const slow = [...text].map((_, i) => i).filter((i) => text.startsWith(p, i));
    same &&= slow.join() === index.find(p).join();
  }
}
console.log("4000 random searches agree with a naive one:", same);
```

```text
a    rows [1, 4) | count 3 | at 1, 3, 5
na   rows [5, 7) | count 2 | at 2, 4
ana  rows [2, 4) | count 2 | at 1, 3
4000 random searches agree with a naive one: true
```

Прослідкуймо `ana` у L = `annb$aa`, де C[a] = 1, C[n] = 5. Остання літера `a`: рядки [1, 4). Додаємо `n`: до місця 1 у L їх нуль, до місця 4 — дві, отже, [5 + 0, 5 + 2) = [5, 7). Додаємо `a`: до 5 — одна, до 7 — три, отже, [1 + 1, 1 + 3) = [2, 4). Два рядки — два входження.

## 5. Пам'ять: два важелі

**Перший — rank.** Таблиця «скільки c до кожного i» забрала б n · |Σ| чисел. Тому зберігають **позначки** раз на 64 місця, а решту долічують у блоці. У справжніх реалізаціях блок — бітова маска, і рахує його одна інструкція процесора (popcount).

**Другий — позиції.** Повний SA — те, чого ми хотіли позбутися. Зберігають лише кожну 32-гу позицію **тексту**. Потрібна інша? Ідемо LF-кроками назад, доки не потрапимо на збережену: k кроків — отже, позиція = збережена + k. Найбільше 31 крок.

```js
const words = ["sea", "shell", "shore", "ship", "sand", "sun", "sail", "storm", "stone", "star"];
let seed = 77;
const text = Array.from({ length: 30_000 }, () => words[(seed = (seed * 48271) % 2147483647) % 10]).join(" ");
const index = new FMIndex(text);
const n = text.length;
const bits = (x) => Math.ceil(Math.log2(x));
const suffix = n * 32;
const fm = n * bits(index.letters) + index.marks.length * 32 + index.sampled.size * 32;
console.log("letters:", n, "| suffix array + text:", ((suffix + n * 8) / n).toFixed(1), "bits per letter | FM-index:", (fm / n).toFixed(1));
const p = "star shore sea";
console.log("count:", index.count(p), "=", text.split(p).length - 1, "| the first place:", index.find(p)[0], "=", text.indexOf(p));
```

```text
letters: 156040 | suffix array + text: 40.0 bits per letter | FM-index: 13.0
count: 31 = 31 | the first place: 6669 = 6669
```

`sampled` у нас — `Map`, який насправді важить більше; у рахунку — те, що зберігала б щільна реалізація з бітовим масивом позначених рядків.

Обидва важелі — той самий обмін: рідші позначки — менше пам'яті, довший пошук.

## 6. Великий алфавіт: хвильове дерево

Для ДНК літер чотири, для тексту — сотні, і таблиця позначок розростається. **Хвильове дерево** розкладає rank на бітові запитання: «літера з першої половини алфавіту чи з другої?» — рядок бітів; далі кожна половина окремо. rank_c — log |Σ| запитів до бітових масивів, а пам'ять — n·log |Σ| бітів, як у самого тексту.

```js
const build = (s, alphabet) => {
  if (alphabet.length === 1) return null;
  const half = alphabet.length >> 1;
  const right = new Set(alphabet.slice(half));
  const ones = [0];
  for (const c of s) ones.push(ones.at(-1) + right.has(c));
  return { ones, right, children: [build(s.filter((c) => !right.has(c)), alphabet.slice(0, half)), build(s.filter((c) => right.has(c)), alphabet.slice(half))] };
};
const rank = (t, c, i) => {
  let questions = 0;
  for (; t; questions++) {
    const side = Number(t.right.has(c));
    i = side ? t.ones[i] : i - t.ones[i];
    t = t.children[side];
  }
  return { i, questions };
};
const s = [..."the quick brown fox jumps over the lazy dog the end"];
const tree = build(s, [...new Set(s)].sort());
console.log("rank of e before 30:", rank(tree, "e", 30).i, "=", s.slice(0, 30).filter((c) => c === "e").length, "| questions:", rank(tree, "e", 30).questions, "| letters:", new Set(s).size);
```

```text
rank of e before 30: 2 = 2 | questions: 5 | letters: 27
```

## 7. Геном: пошук із помилками

Прилад видає мільярд уривків по 100–150 літер, кожен із можливою помилкою; треба знайти місце кожного в геномі з трьох мільярдів літер. Суфіксний масив — 12 ГБ і більше, FM-індекс — одиниці гігабайтів.

Помилки обробляють **перебором під час пошуку назад:** на кожному кроці пробують не лише літеру зразка, а й інші, витрачаючи «кредит» помилок. Порожній відрізок одразу обрубує гілку.

```js
const genome = (() => {
  let seed = 123;
  return Array.from({ length: 20_000 }, () => "ACGT"[(seed = (seed * 48271) % 2147483647) % 4]).join("");
})();
const index = new FMIndex(genome);
const near = (pattern, errors) => {
  const found = [];
  let visited = 0;
  const go = (k, lo, hi, left) => {
    visited++;
    if (k < 0) {
      for (let row = lo; row < hi; row++) found.push([index.locate(row), errors - left]);
      return;
    }
    for (const c of "ACGT") {
      const cost = c === pattern[k] ? 0 : 1;
      if (cost > left) continue;
      const base = index.smaller[index.code.get(c)];
      const [a, b] = [base + index.rank(c, lo), base + index.rank(c, hi)];
      if (a < b) go(k - 1, a, b, left - cost);
    }
  };
  go(pattern.length - 1, 0, index.last.length, errors);
  return { found, visited };
};
const original = genome.slice(7000, 7030);
const damaged = `${original.slice(0, 12)}${original[12] === "A" ? "C" : "A"}${original.slice(13, 25)}${original[25] === "G" ? "T" : "G"}${original.slice(26)}`;
console.log("exact:", index.find(damaged).length, "| with 2 errors:", JSON.stringify(near(damaged, 2).found), "| branches visited:", near(damaged, 2).visited, "of", 1 + 30 * 3 + (30 * 29 * 9) / 2, "variants");
```

```text
exact: 0 | with 2 errors: [[7000,2]] | branches visited: 669 of 4006 variants
```

Кожен варіант мав би по 30 літер, а ми обійшли сотні вузлів: спільні кінці перевірено раз, а нездійсненні гілки обірвалися самі.

## Ключовий приклад: скільки разів `an` у `banana` — трьома способами

**Спосіб 1 — прочитати.** Дві позиції: 1, 3. O(n) на кожне запитання.

**Спосіб 2 — суфіксний масив.** Двійковий пошук: рядки `ana$`, `anana$` — два. O(m log n), потрібні текст і масив.

**Спосіб 3 — назад по L = `annb$aa`.** `n`: рядки 5–6 (C[n] = 5). Перед ними (L[5], L[6]) — `a`, `a`. rank_a(5) = 1, rank_a(7) = 3 ⇒ рядки 1 + 1 … 1 + 3, тобто [2, 4): **2**.

**Урок:** третій спосіб не дивиться на текст і не порівнює рядків узагалі. Він **рахує літери** — а лічильники стискати легко.

## Кілька способів зрозуміти

- **Сортування за майбутнім.** Літери стоять поруч, якщо після них іде схоже.
- **Нитка Аріадни.** LF — крок назад; текст розмотується від кінця.
- **Звуження коридору.** Кожна літера зразка звужує відрізок рядків.
- **Суфіксний масив без масиву.** Порядок лишився, номери викинуто, а потрібний відновлюють кількома кроками.

## Передбачте

1. BWT тексту `aaaa`. *Міркування:* `aaaa$`: кожному хвосту передує a, а перед цілим текстом стоїть `$`, і він останній за порядком.
2. Чи допоможе BWT випадковим літерам? *Міркування:* ні: контекст нічого не каже про сусіда, серій не більше, ніж було.
3. Пошук **уперед** тим самим індексом? *Міркування:* ні: LF веде лише назад. Двобічний індекс тримає ще й BWT перевернутого тексту.

## Типові помилки

- **Забути `$`.** Без нього зсуви не дорівнюють хвостам, і відновлення не знає, де почати.
- **Сортувати циклічні зсуви в лоб.** n рядків по n літер.
- **Вважати rank на один зсув хибно.** rank(c, i) рахує **до** i, не включно.
- **Уперед замість назад.** Перша оброблена літера — остання в зразку.
- **Зберігати кожен 32-й рядок, а не кожну 32-гу позицію тексту.** Тоді шлях до збереженого нічим не обмежений.
- **Чекати стискання від самої BWT.**

## Шпаргалка

| | |
|---|---|
| L[i] | літера перед хвостом SA[i] |
| LF(i) | C[L[i]] + rank(L[i], i) — крок назад по тексту |
| крок пошуку | lo, hi ← C[c] + rank(c, ·) |
| кількість | O(m) незалежно від n |
| одна позиція | ≤ sample кроків LF |
| пам'ять | ~ стиснений текст + позначки |
| `bzip2` | BWT → MTF → серії → Гаффман |

## Задачі для закріплення

### Рівень 1. Основи

**1.** Знайдіть BWT рядка `abab`.

**2.** Для L = `annb$aa` знайдіть LF(1).

**3.** Скільки звертань до rank треба, щоб порахувати входження зразка з 20 літер?

### Рівень 2. Розуміння

**4.** Чому k-та літера `a` в L і k-та в F — те саме місце тексту?

**5.** Чому стискання BWT краще на великому блоці?

**6.** Індекс зберігає кожну 32-гу позицію. Зразок має 10 000 входжень. Що дорожче: порахувати чи перелічити?

### Рівень 3. Застосування

**7.** Напишіть функцію, що витягає з FM-індексу останні k літер перед знайденим рядком (контекст), не маючи тексту.

**8.** Чому пошук із двома помилками швидкий для зразка з 30 літер ДНК, але повільний для зразка з 8?

**9.** Треба зберігати 200 ГБ сталих журналів із пошуком довільних підрядків. FM-індекс чи звичайний індекс слів?

### Відповіді

1. Хвости `$`, `ab$`, `abab$`, `b$`, `bab$`; перед ними b, b, $, a, a → **`bb$aa`**.

2. L[1] = n, раніше n не було, C[n] = 5 ⇒ **5**.

3. По два на літеру — **40**.

4. В обох випадках ці рядки впорядковано за тим, що йде **після** цієї літери: у F — явно, у L — бо зсув циклічний і рядок починається якраз наступною.

5. Більше повторів того самого контексту, довші серії. Ціна — пам'ять і час сортування.

6. Порахувати — 2m rank. Перелічити — 10 000 разів у середньому по ~16 кроків LF: у тисячі разів дорожче.

7. Один з розв'язків:

   ```js
   const contextBefore = (index, row, k) => {
     let out = "";
     while (out.length < k && index.last[row] !== "\u0000") {
       const c = index.last[row];
       out = c + out;
       row = index.smaller[index.code.get(c)] + index.rank(c, row);
     }
     return out;
   };
   ```
   Ті самі LF-кроки: L[row] — літера перед рядком. Контекст **після** так не дістати: потрібно знайти рядок пізнішої позиції й розмотати назад.

8. Короткі зразки майже завжди є в тексті з будь-якою заміною, тож гілки не обриваються й знахідок багато. Для довгих випадковий збіг неможливий: після ~7 літер у тексті на 20 000 відрізок зазвичай порожній.

9. Якщо шукають слова — індекс слів: простіший, оновлюється шматками, послідовно читається з диска. FM-індекс виграє для **довільних** підрядків (ідентифікатори, шматки шляхів), але його звертання — випадкові стрибки пам'яттю, тож тримати його слід в оперативній пам'яті, поділивши журнали на блоки.
