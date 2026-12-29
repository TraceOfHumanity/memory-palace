# Буфери тексту: проміжок, шматки, канат

Рядок у JavaScript незмінний. Вставити літеру в середину мегабайтного файла — це скопіювати мегабайт. На кожне натискання клавіші. Редактори так не роблять: вони зберігають текст у структурі, де правка торкається **невеликого шматка**.

Три класичні відповіді — **буфер із проміжком** (Emacs), **таблиця шматків** (VS Code, Word) і **канат** (Zed, Xi). Вони показують ту саму думку з різних боків: копіювати треба не дані, а **опис** того, як вони складені.

Пов'язані нотатки: [String.md](../String/String.md), [TypedArray.md](../Array/TypedArray.md), [LinkedList-variants.md](../LinkedList/LinkedList-variants.md), [Persistent.md](../Persistent/Persistent.md), [BinaryTree-AVL.md](../BinaryTree/BinaryTree-AVL.md), [Stack.md](../Stack/Stack.md).

## 1. Скільки коштує звичайний рядок

```js
const costOfTyping = (length, keys) => {
  let copied = 0;
  for (let i = 0; i < keys; i++) copied += length + i;
  return copied;
};
for (const length of [1000, 1_000_000]) console.log(length, "chars, 100 keys, copied:", costOfTyping(length, 100));
```

```text
▶ 1000 chars, 100 keys, copied: 104950
▶ 1000000 chars, 100 keys, copied: 100004950
```

Для повідомлення в чаті тисяча символів — ніщо. Для журналу на сто мегабайтів кожна літера коштувала б помітної паузи.

(V8 трохи хитрує: `a + b` часто не копіює, а створює вузол «ліве + праве» — маленький канат усередині рушія. Та щойно рядок прочитають за індексом, його розгорнуть у суцільний.)

## 2. Буфер із проміжком

Люди правлять текст **там, де курсор**, і довго там лишаються. Тож тримаємо масив із **порожнечею біля курсора**: вставка просто заповнює її.

```js
class GapBuffer {
  #data;
  #start = 0;
  #end;
  moved = 0;
  constructor(capacity = 8) {
    this.#data = new Uint16Array(capacity);
    this.#end = capacity;
  }
  get length() {
    return this.#data.length - (this.#end - this.#start);
  }
  #moveTo(position) {
    if (position < this.#start) {
      const count = this.#start - position;
      this.#data.copyWithin(this.#end - count, position, this.#start);
      this.#start -= count;
      this.#end -= count;
      this.moved += count;
    } else if (position > this.#start) {
      const count = position - this.#start;
      this.#data.copyWithin(this.#start, this.#end, this.#end + count);
      this.#start += count;
      this.#end += count;
      this.moved += count;
    }
  }
  #grow(needed) {
    const free = this.#end - this.#start;
    if (free >= needed) return;
    const bigger = new Uint16Array(Math.max(this.#data.length * 2, this.length + needed));
    const tail = this.#data.length - this.#end;
    bigger.set(this.#data.subarray(0, this.#start));
    bigger.set(this.#data.subarray(this.#end), bigger.length - tail);
    this.#end = bigger.length - tail;
    this.#data = bigger;
  }
  insert(position, text) {
    if (position < 0 || position > this.length) throw new RangeError("Position is outside the text");
    this.#moveTo(position);
    this.#grow(text.length);
    for (let i = 0; i < text.length; i++) this.#data[this.#start++] = text.charCodeAt(i);
  }
  delete(position, count) {
    if (position < 0 || position + count > this.length) throw new RangeError("Range is outside the text");
    this.#moveTo(position);
    this.#end += count;
  }
  toString() {
    const decode = (part) => {
      let out = "";
      for (let i = 0; i < part.length; i += 8192) out += String.fromCharCode(...part.subarray(i, i + 8192));
      return out;
    };
    return decode(this.#data.subarray(0, this.#start)) + decode(this.#data.subarray(this.#end));
  }
  get picture() {
    return [...this.#data].map((code, i) => (i >= this.#start && i < this.#end ? "_" : String.fromCharCode(code))).join("");
  }
}
const buffer = new GapBuffer(12);
buffer.insert(0, "helo");
console.log(buffer.picture);
buffer.insert(3, "l");
console.log(buffer.picture);
buffer.delete(0, 1);
buffer.insert(0, "J");
console.log(buffer.picture, String(buffer));

const big = new GapBuffer();
big.insert(0, "x".repeat(100_000));
big.moved = 0;
for (let i = 0; i < 1000; i++) big.insert(50_000 + i, "a");
console.log("typing in one place moves", big.moved);
big.moved = 0;
for (let i = 0; i < 10; i++) big.insert(i % 2 ? 0 : big.length, "b");
console.log("jumping end to end moves", big.moved);
```

```text
▶ helo________
▶ hell_______o
▶ J_______ello Jello
▶ typing in one place moves 50000
▶ jumping end to end moves 959041
```

- **Набір поспіль** — O(1): проміжок уже тут. Тисяча літер зрушила текст один раз.
- **Стрибок** — O(відстані). Два курсори на різних кінцях файла роблять структуру повільною.
- **Видалення** нічого не стирає: проміжок просто розширюється.

Це застібка з двох стеків, складена в один масив ([LinkedList-variants.md](../LinkedList/LinkedList-variants.md)).

## 3. Таблиця шматків

Не чіпаймо початковий файл **ніколи**. Усе набране дописуймо в кінець другого буфера. А документ — це **список шматків**: «звідки, від якого місця, скільки».

```js
class PieceTable {
  constructor(original) {
    this.buffers = { file: original, added: "" };
    this.pieces = original ? [{ from: "file", start: 0, length: original.length }] : [];
    this.undoStack = [];
  }
  get length() {
    return this.pieces.reduce((sum, piece) => sum + piece.length, 0);
  }
  #cut(position) {
    let offset = 0;
    for (const [i, piece] of this.pieces.entries()) {
      if (position === offset) return [this.pieces.slice(0, i), this.pieces.slice(i)];
      if (position < offset + piece.length) {
        const left = position - offset;
        return [
          [...this.pieces.slice(0, i), { ...piece, length: left }],
          [{ ...piece, start: piece.start + left, length: piece.length - left }, ...this.pieces.slice(i + 1)],
        ];
      }
      offset += piece.length;
    }
    if (position !== offset) throw new RangeError("Position is outside the text");
    return [this.pieces, []];
  }
  replace(position, removed, text) {
    const [before, rest] = this.#cut(position);
    this.undoStack.push(this.pieces);
    this.pieces = rest;
    const [, after] = this.#cut(removed);
    const start = this.buffers.added.length;
    this.buffers.added += text;
    const last = before.at(-1);
    const extendsLast = last?.from === "added" && last.start + last.length === start;
    const middle = !text ? [] : extendsLast ? [] : [{ from: "added", start, length: text.length }];
    const head = text && extendsLast ? [...before.slice(0, -1), { ...last, length: last.length + text.length }] : before;
    this.pieces = [...head, ...middle, ...after];
  }
  undo() {
    this.pieces = this.undoStack.pop() ?? this.pieces;
  }
  toString() {
    return this.pieces.map(({ from, start, length }) => this.buffers[from].slice(start, start + length)).join("");
  }
}
const doc = new PieceTable("the brown fox");
doc.replace(4, 0, "quick ");
console.log(String(doc), doc.pieces.map((p) => `${p.from}[${p.start},${p.length}]`).join(" "));
doc.replace(0, 3, "a");
console.log(String(doc), "|", JSON.stringify(doc.buffers.added));
doc.undo();
console.log(String(doc));
doc.undo();
console.log(String(doc), doc.pieces.length);

const typed = new PieceTable("");
for (const letter of "hello") typed.replace(typed.length, 0, letter);
console.log(typed.pieces.length, "piece for five keystrokes");
```

```text
▶ the quick brown fox file[0,4] added[0,6] file[4,9]
▶ a quick brown fox | "quick a"
▶ the quick brown fox
▶ the brown fox 1
▶ 1 piece for five keystrokes
```

- **Скасування майже безкоштовне**: старий список шматків досі правильний, бо буфери лише дописують.
- **Великий файл відкривається миттєво**: один шматок на весь файл.
- **Набір поспіль** подовжує останній шматок, тож список не росте на кожну літеру.
- Лінійний список шматків повільний, коли правок тисячі. Тому VS Code зберігає їх у **червоно-чорному дереві**, де кожен вузол знає довжину й кількість рядків у піддереві.

## 4. Канат

**Канат** (rope) — двійкове дерево, де листки містять короткі рядки, а кожен вузол пам'ятає **загальну довжину**. Вставка: розрізати дерево навпіл і склеїти три частини.

```js
const LEAF = 8;
const leaf = (text) => ({ text, length: text.length, height: 1, lines: text.split("\n").length - 1 });
const height = (n) => n?.height ?? 0;
const node = (left, right) => ({ left, right, length: left.length + right.length, lines: left.lines + right.lines, height: 1 + Math.max(left.height, right.height) });
const rotate = (n) => {
  const { left, right } = n;
  if (height(left) > height(right) + 1) {
    if (height(left.left) >= height(left.right)) return node(left.left, node(left.right, right));
    return node(node(left.left, left.right.left), node(left.right.right, right));
  }
  if (height(right) > height(left) + 1) {
    if (height(right.right) >= height(right.left)) return node(node(left, right.left), right.right);
    return node(node(left, right.left.left), node(right.left.right, right.right));
  }
  return n;
};
const join = (a, b) => {
  if (!a?.length) return b;
  if (!b?.length) return a;
  if (a.text !== undefined && b.text !== undefined && a.length + b.length <= LEAF) return leaf(a.text + b.text);
  if (height(a) > height(b) + 1) return rotate(node(a.left, join(a.right, b)));
  if (height(b) > height(a) + 1) return rotate(node(join(a, b.left), b.right));
  return node(a, b);
};
const split = (n, at) => {
  if (!n || at <= 0) return [null, n];
  if (at >= n.length) return [n, null];
  if (n.text !== undefined) return [leaf(n.text.slice(0, at)), leaf(n.text.slice(at))];
  if (at < n.left.length) {
    const [a, b] = split(n.left, at);
    return [a, join(b, n.right)];
  }
  const [a, b] = split(n.right, at - n.left.length);
  return [join(n.left, a), b];
};
const from = (text) => {
  if (text.length <= LEAF) return leaf(text);
  const middle = text.length >> 1;
  return node(from(text.slice(0, middle)), from(text.slice(middle)));
};
const insert = (n, at, text) => {
  const [a, b] = split(n, at);
  return join(join(a, from(text)), b);
};
const remove = (n, at, count) => {
  const [a, rest] = split(n, at);
  return join(a, split(rest, count)[1]);
};
const read = (n) => (!n ? "" : n.text ?? read(n.left) + read(n.right));
const lineStart = (n, line) => {
  if (line === 0) return 0;
  if (n.text !== undefined) {
    let at = -1;
    for (let i = 0; i < line; i++) at = n.text.indexOf("\n", at + 1);
    return at + 1;
  }
  return line <= n.left.lines ? lineStart(n.left, line) : n.left.length + lineStart(n.right, line - n.left.lines);
};
const v1 = from("one\ntwo\nthree\nfour");
const v2 = insert(v1, 8, "NEW\n");
console.log(JSON.stringify(read(v2)), "|", JSON.stringify(read(v1)));
console.log(lineStart(v2, 0), lineStart(v2, 2), lineStart(v2, 4), v2.lines);

let seed = 9;
const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
let rope = from("");
let model = "";
for (let i = 0; i < 5000; i++) {
  if (random(3) && model.length) {
    const at = random(model.length);
    const text = "abc\n".slice(random(4)).repeat(1 + random(3));
    rope = insert(rope, at, text);
    model = model.slice(0, at) + text + model.slice(at);
  } else if (model.length > 20) {
    const at = random(model.length - 10);
    rope = remove(rope, at, 5);
    model = model.slice(0, at) + model.slice(at + 5);
  } else {
    rope = insert(rope, 0, "start");
    model = `start${model}`;
  }
}
const starts = [0, ...[...model].flatMap((c, i) => (c === "\n" ? [i + 1] : []))];
console.log(read(rope) === model, rope.length > 5000, "height below 20:", rope.height < 20);
console.log([10, 100, 500].every((line) => lineStart(rope, line) === starts[line]));
```

```text
▶ "one\ntwo\nNEW\nthree\nfour" | "one\ntwo\nthree\nfour"
▶ 0 8 18 4
▶ true true height below 20: true
▶ true
```

Стара версія `v1` ціла: канат тут **персистентний**, тож скасування — це старий корінь. Другий тест — п'ять тисяч випадкових правок проти звичайного рядка.

**Доповнення вузла** — головна сила: довжина дає пошук місця, `lines` — «перейти до рядка 5000» за O(log n). Так само додають довжину в байтах, у графемах, наявність помилок. Умова одна: значення вузла складається зі значень дітей.

## 5. Рядки й позиції

Редактор щомиті перекладає «рядок 120, стовпець 8» у зміщення й назад. Для незмінного тексту досить таблиці початків і двійкового пошуку:

```js
const createIndex = (text) => {
  const starts = [0];
  for (let i = text.indexOf("\n"); i !== -1; i = text.indexOf("\n", i + 1)) starts.push(i + 1);
  return {
    toOffset: (line, column) => starts[line] + column,
    toPosition(offset) {
      let low = 0;
      let high = starts.length;
      while (low < high) {
        const middle = (low + high) >> 1;
        if (starts[middle] <= offset) low = middle + 1;
        else high = middle;
      }
      return [low - 1, offset - starts[low - 1]];
    },
  };
};
const index = createIndex("let a;\nlet b;\n\nend");
console.log(index.toOffset(1, 4), index.toPosition(11), index.toPosition(14), index.toPosition(0));
```

```text
▶ 11 [ 1, 4 ] [ 2, 0 ] [ 0, 0 ]
```

Так роблять компілятори: усередині — лише зміщення, а рядок і стовпець рахують, коли треба показати помилку. Але після **кожної** правки всі початки нижче зсуваються, тому в редакторі цю роботу виконує дерево.

## 6. Як вижити двом курсорам

Двоє правлять той самий документ. Позиція «10» у першого вже не та, коли другий вставив три літери на початку. Правку треба **перенести**:

```js
const apply = (text, { at, remove = 0, insert = "" }) => text.slice(0, at) + insert + text.slice(at + remove);
const movePoint = (point, edit, stick) => {
  const { at, remove = 0, insert = "" } = edit;
  if (point < at || (point === at && stick === "left")) return point;
  if (point >= at + remove) return point - remove + insert.length;
  return at + insert.length;
};
const transform = (edit, other, stick) => {
  const at = movePoint(edit.at, other, stick);
  const end = movePoint(edit.at + (edit.remove ?? 0), other, "left");
  return { ...edit, at, remove: Math.max(0, end - at) };
};
const text = "tea and cake";
const ann = { at: 0, insert: "hot " };
const bob = { at: 8, remove: 4, insert: "pie" };
const annFirst = apply(apply(text, ann), transform(bob, ann, "right"));
const bobFirst = apply(apply(text, bob), transform(ann, bob, "left"));
console.log(annFirst, "|", bobFirst, "|", annFirst === bobFirst);
const same = [{ at: 4, insert: "A" }, { at: 4, insert: "B" }];
console.log(apply(apply(text, same[0]), transform(same[1], same[0], "right")) === apply(apply(text, same[1]), transform(same[0], same[1], "left")));
```

```text
▶ hot tea and pie | hot tea and pie | true
▶ true
```

Обидва порядки дали той самий текст — це й називають **збіжністю**. Коли вставляють в одне місце, хтось мусить поступитися: `stick` вирішує, чия літера ляже ліворуч, і рішення має бути однаковим для всіх. Ідея зветься **операційними перетвореннями** (Google Docs). Повна версія враховує ще ланцюжки правок; інший підхід — CRDT, де кожна літера має власний сталий номер і позиції зсувати не доводиться.

## 7. Порівняння

| | Рядок | Проміжок | Шматки (дерево) | Канат |
|---|---|---|---|---|
| набір поспіль | O(n) | O(1) | O(1) | O(log n) |
| правка деінде | O(n) | O(відстані) | O(log p) | O(log n) |
| символ за індексом | O(1) | O(1) | O(log p) | O(log n) |
| відкрити файл | O(1) | O(n) копія | O(1) | O(n) побудова |
| скасування | копія | журнал правок | старі шматки | старий корінь |
| багато курсорів | погано | погано | добре | добре |
| пам'ять | найменше | + проміжок | + усе набране | + вузли |

`n` — довжина тексту, `p` — кількість шматків.

**У веборзробці** власний буфер потрібен рідко: `<textarea>`, CodeMirror, Monaco вже мають свій. Але знати різницю корисно: чому не варто класти мегабайтний документ у `useState` рядком, і чому редактори дають правки як `{ from, to, insert }`, а не новий текст.

## Кілька способів зрозуміти

**1. Як книжкова полиця.** Рядок — книжки впритул: щоб уставити одну, посуньте всі праворуч. Буфер із проміжком лишає порожнє місце там, де ви стоїте.

**2. Як монтаж фільму.** Плівку не ріжуть: монтажний лист каже «з першого запису хвилини 0–4, потім з другого 0–1». Це таблиця шматків.

**3. Як дерево сум.** Канат — дерево, де в кожному вузлі «скільки літер нижче». Знайти сьомисотий символ — те саме, що знайти k-й елемент.

**4. Як відкладене копіювання.** Рядок копіює **відразу**, решта — лише коли попросять увесь текст.

### Ключовий приклад: застосувати сто правок до тексту — трьома способами

Правки не перетинаються, позиції — відносно **початкового** тексту.

```js
const text = "abcdefghij".repeat(1000);
const edits = Array.from({ length: 100 }, (_, i) => ({ from: i * 100 + 5, to: i * 100 + 7, insert: `<${i}>` }));

let shifted = text;
let shift = 0;
let copied = 0;
for (const { from, to, insert } of edits) {
  shifted = shifted.slice(0, from + shift) + insert + shifted.slice(to + shift);
  shift += insert.length - (to - from);
  copied += shifted.length;
}
console.log("with shift:   copied", copied);

let backwards = text;
for (const { from, to, insert } of edits.toReversed()) backwards = backwards.slice(0, from) + insert + backwards.slice(to);
console.log("from the end: same", backwards === shifted);

const parts = [];
let last = 0;
for (const { from, to, insert } of edits) {
  parts.push(text.slice(last, from), insert);
  last = to;
}
parts.push(text.slice(last));
const joined = parts.join("");
console.log("pieces:       same", joined === shifted, "copied", joined.length);
```

```text
▶ with shift:   copied 1009145
▶ from the end: same true
▶ pieces:       same true copied 10190
```

- **Зі зсувом** ✓ — працює, але зсув легко порахувати неправильно.
- **З кінця** ✓ — позиції попереду не змінюються, тож зсуву не треба. Найпростіший правильний варіант для кількох правок.
- **Шматками** ✓ — один прохід, O(n) замість O(n · правок). Так працюють форматери й перетворювачі коду.

**Урок:** коли дії псують координати одна одній, шукайте **порядок**, у якому не псують, — або збирайте результат збоку.

### Передбачте

1. Буфер із проміжком: курсор у кінці, видалили перший символ. Скільки зрушили? 2. Таблиця шматків: один шматок, вставка в середину. Скільки стало шматків? 3. Чи зменшиться пам'ять таблиці шматків, коли видалити весь текст?

*Міркування:* 1 — увесь текст: проміжок їде на початок. 2 — три. 3 — ні: буфери лише ростуть; видалено тільки посилання на них.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| ставити курсор між половинками емодзі | зіпсований символ | рухатися графемами ([String.md](../String/String.md)) |
| вважати `\r\n` двома рядками | номери з'їжджають | нормалізувати або рахувати парою |
| зберігати позиції після правки без перенесення | підсвітка «пливе» | переносити кожну позицію |
| канат без балансування | дерево стає палицею | обертання або `join` за висотою |
| листки каната по одному символу | десятки байтів на літеру | листки на сотні символів |
| писати свій редактор заради поля форми | місяці роботи | `<textarea>` або готовий редактор |

## Шпаргалка

```js
проміжок:  [текст ліворуч][____][текст праворуч];   вставка заповнює ____
шматки:    документ = [{ from, start, length }, …];   буфери лише дописують
канат:     вузол = { left, right, length, lines };   insert = split + join + join
правки з одного тексту: застосовувати З КІНЦЯ або збирати шматками
позиція після правки: point >= at + removed ? point - removed + inserted : point
```

## Задачі для закріплення

### Рівень 1. Правки рядка

**1.** Напишіть `edit(text, from, to, insert)`.

```js
const edit = (t, from, to, insert) => t.slice(0, from) + insert + t.slice(to);
console.log(edit("hello", 1, 4, "ipp"), edit("abc", 3, 3, "!"), edit("abc", 0, 0, ">"));
```

**2.** Обернена правка: що треба, щоб повернути текст?

```js
const invert = (t, { from, to, insert }) => ({ from, to: from + insert.length, insert: t.slice(from, to) });
const apply = (t, { from, to, insert }) => t.slice(0, from) + insert + t.slice(to);
const e = { from: 1, to: 3, insert: "XYZ" };
console.log(invert("abcd", e), apply(apply("abcd", e), invert("abcd", e)));
```

**3.** Що виведе код?

```js
const t = "abc";
try {
  t[1] = "X";
} catch (error) {
  console.log(error.name);
}
console.log(t);
```

**4.** Чому сто вставок у рядок на мільйон символів коштують сто мільйонів копіювань?

**5.** Найменша правка між двома текстами (спільний початок і кінець).

```js
const diff = (a, b) => {
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let e = 0;
  while (e < a.length - s && e < b.length - s && a.at(-1 - e) === b.at(-1 - e)) e++;
  return { from: s, to: a.length - e, insert: b.slice(s, b.length - e) };
};
console.log(diff("hello world", "hello brave world"), diff("aaa", "aa"), diff("x", "x"));
```

**6.** Чи можна застосувати правки у довільному порядку, якщо їхні позиції — з одного тексту?

**7.** Перевірте, що правки не перетинаються.

```js
const ok = (edits) =>
  edits.toSorted((a, b) => a.from - b.from).every((e, i, all) => i === 0 || all[i - 1].to <= e.from);
console.log(
  ok([
    { from: 5, to: 7 },
    { from: 0, to: 5 },
  ]),
  ok([
    { from: 0, to: 6 },
    { from: 5, to: 7 },
  ]),
);
```

**8.** Згорніть набір поспіль в одну правку для скасування.

```js
const merge = (list) =>
  list.reduce((out, e) => {
    const l = out.at(-1);
    if (l && e.from === e.to && l.from + l.insert.length === e.from) l.insert += e.insert;
    else out.push({ ...e });
    return out;
  }, []);
console.log(
  merge([
    { from: 0, to: 0, insert: "h" },
    { from: 1, to: 1, insert: "i" },
    { from: 9, to: 9, insert: "!" },
  ]).map((e) => e.insert),
);
```

### Рівень 2. Проміжок

**9.** Два стеки як буфер із проміжком: `insert`, `left`, `right`.

```js
const b = { l: [], r: [] };
const type = (s) => b.l.push(...s),
  left = () => b.l.length && b.r.push(b.l.pop()),
  right = () => b.r.length && b.l.push(b.r.pop());
type("helo");
left();
type("l");
right();
type("!");
console.log(b.l.join("") + b.r.toReversed().join(""));
```

**10.** Символ за індексом у буфері з проміжком.

```js
const data = [..."ab___cd"],
  start = 2,
  end = 5;
const at = (i) => data[i < start ? i : i + (end - start)];
console.log([0, 1, 2, 3].map(at).join(""));
```

**11.** Скільки зрушень: курсор на 100, правка на 70, далі на 75?

```js
console.log(Math.abs(100 - 70) + Math.abs(70 - 75));
```

**12.** Чому проміжок збільшують удвічі, а не на сталу?

**13.** Коли буфер із проміжком гірший за рядок?

**14.** Видаліть слово ліворуч від курсора.

```js
const l = [..."big red fox "];
while (l.at(-1) === " ") l.pop();
while (l.length && l.at(-1) !== " ") l.pop();
console.log(JSON.stringify(l.join("")));
```

### Рівень 3. Шматки

**15.** Прочитайте документ зі шматків.

```js
const buffers = { file: "the brown fox", added: "quick lazy " };
const pieces = [
  ["file", 0, 4],
  ["added", 0, 6],
  ["file", 4, 9],
];
console.log(pieces.map(([b, s, n]) => buffers[b].slice(s, s + n)).join(""));
```

**16.** Знайдіть символ за індексом без збирання всього тексту.

```js
const buffers = { a: "hello", b: "XY" };
const pieces = [
  ["a", 0, 2],
  ["b", 0, 2],
  ["a", 2, 3],
];
const at = (i) => {
  for (const [b, s, n] of pieces) {
    if (i < n) return buffers[b][s + i];
    i -= n;
  }
};
console.log([0, 2, 3, 6, 7].map(at));
```

**17.** Прискорте пошук шматка: префіксні суми й двійковий пошук.

```js
const lengths = [4, 6, 9, 1];
const ends = [];
lengths.reduce((s, n) => (ends.push(s + n), s + n), 0);
const find = (i) => {
  let a = 0,
    b = ends.length;
  while (a < b) {
    const m = (a + b) >> 1;
    if (ends[m] <= i) a = m + 1;
    else b = m;
  }
  return a;
};
console.log(ends, [0, 3, 4, 18, 19].map(find));
```

**18.** Скільки шматків щонайбільше після `k` вставок?

```js
console.log([0, 1, 2, 10].map((k) => 2 * k + 1));
```

**19.** Чому таблиця шматків чудова для скасування?

**20.** Чому вставлений і одразу видалений мегабайт лишається в пам'яті?

**21.** Збережіть документ, не склеюючи його в один рядок.

```js
const buffers = { f: "abcdef", a: "XYZ" };
const save = function* (pieces, size) {
  for (const [b, s, n] of pieces)
    for (let i = 0; i < n; i += size) yield buffers[b].slice(s + i, s + Math.min(n, i + size));
};
console.log([
  ...save(
    [
      ["f", 0, 4],
      ["a", 0, 3],
    ],
    3,
  ),
]);
```

### Рівень 4. Канат

**22.** Символ за індексом у канаті.

```js
const at = (n, i) =>
  n.text !== undefined ? n.text[i] : i < n.left.length ? at(n.left, i) : at(n.right, i - n.left.length);
const leaf = (text) => ({ text, length: text.length }),
  node = (left, right) => ({ left, right, length: left.length + right.length });
const r = node(node(leaf("he"), leaf("ll")), leaf("o!"));
console.log([0, 3, 4, 5].map((i) => at(r, i)).join(""));
```

**23.** Уривок каната `[from, to)` без збирання всього.

```js
const leaf = (text) => ({ text, length: text.length }),
  node = (left, right) => ({ left, right, length: left.length + right.length });
const cut = (n, a, b) =>
  a >= b || a >= n.length || b <= 0
    ? ""
    : n.text !== undefined
      ? n.text.slice(Math.max(0, a), b)
      : cut(n.left, a, b) + cut(n.right, a - n.left.length, b - n.left.length);
console.log(cut(node(leaf("hello "), node(leaf("brave "), leaf("world"))), 4, 14));
```

**24.** Чому листки каната тримають сотні символів, а не один?

**25.** Порахуйте слова так, щоб відповідь вузла складалася з дітей.

```js
const leaf = (t) => ({
  words: t.split(/\s+/).filter(Boolean).length,
  starts: /^\S/.test(t),
  ends: /\S$/.test(t),
});
const join = (a, b) => ({
  words: a.words + b.words - (a.ends && b.starts ? 1 : 0),
  starts: a.starts,
  ends: b.ends,
});
console.log(join(leaf("the qui"), leaf("ck fox")).words, join(leaf("a "), leaf("b")).words);
```

**26.** Чи можна зберігати у вузлі «найдовший рядок»? Що ще треба?

```js
const leaf = (t) => {
  const l = t.split("\n").map((x) => x.length);
  return { first: l[0], last: l.at(-1), best: Math.max(...l), whole: l.length === 1 };
};
const join = (a, b) => ({
  first: a.whole ? a.first + b.first : a.first,
  last: b.whole ? a.last + b.last : b.last,
  best: Math.max(a.best, b.best, a.last + b.first),
  whole: a.whole && b.whole,
});
console.log(join(leaf("ab\ncde"), leaf("fgh\ni")));
```

**27.** Конкатенація двох великих канатів — чому не O(n)?

**28.** Чому канат зручний для фонового збереження?

### Рівень 5. Позиції

**29.** Початки рядків.

```js
const starts = (t) => [0, ...[...t.matchAll(/\n/g)].map((m) => m.index + 1)];
console.log(starts("a\nbc\n\nd"));
```

**30.** Зміщення → рядок і стовпець (з одиниці, як у редакторі).

```js
const pos = (t, i) => {
  const before = t.slice(0, i).split("\n");
  return `${before.length}:${before.at(-1).length + 1}`;
};
console.log(pos("let a\nlet b", 0), pos("let a\nlet b", 10), pos("let a\nlet b", 5));
```

**31.** Чи однакова довжина рядка з `\r\n` і `\n`?

```js
console.log(
  "a\r\nb".split("\n").map((l) => l.length),
  "a\r\nb".split(/\r?\n/).map((l) => l.length),
);
```

**32.** Перенесіть закладку після правки.

```js
const move = (p, { from, to, insert }) => (p <= from ? p : p >= to ? p + insert.length - (to - from) : from);
const e = { from: 5, to: 8, insert: "X" };
console.log([3, 5, 6, 8, 20].map((p) => move(p, e)));
```

**33.** Перенесіть виділення `[a, b]`, щоб воно не «поглинало» вставлене на краях.

```js
const move = (p, at, n, right) => (p > at || (p === at && right) ? p + n : p);
const sel = ([a, b], at, n) => [move(a, at, n, true), move(b, at, n, false)];
console.log(sel([5, 9], 5, 2), sel([5, 9], 9, 2), sel([5, 9], 7, 2));
```

**34.** Двоє вставили в одне місце. Покажіть, що без правила тексти розійдуться.

```js
const ins = (t, at, s) => t.slice(0, at) + s + t.slice(at);
console.log(ins(ins("ab", 1, "X"), 1, "Y"), ins(ins("ab", 1, "Y"), 1, "X"));
```

**35.** Послідовність із незмінними номерами: вставка «після елемента `id`».

```js
const list = [
  { id: "a1", c: "H" },
  { id: "a2", c: "i" },
];
const insert = (l, after, item) => {
  let i = l.findIndex((x) => x.id === after) + 1;
  while (i < l.length && l[i].after === after && l[i].id > item.id) i++;
  return l.toSpliced(i, 0, { ...item, after });
};
const x = { id: "b3", c: "!" },
  y = { id: "c3", c: "?" };
const one = insert(insert(list, "a2", x), "a2", y),
  two = insert(insert(list, "a2", y), "a2", x);
console.log(one.map((e) => e.c).join(""), two.map((e) => e.c).join(""));
```

### Рівень 6. Вибір

**36.** Поле коментаря до 500 символів. Яка структура?

**37.** Перегляд журналу на 2 ГБ без правок.

**38.** Спільний документ із десятьма курсорами.

**39.** «Замінити все» у файлі на 100 МБ. Як?

```js
const replaceAll = (t, a, b) => {
  const parts = [];
  let i = 0,
    j;
  while ((j = t.indexOf(a, i)) !== -1) {
    parts.push(t.slice(i, j), b);
    i = j + a.length;
  }
  parts.push(t.slice(i));
  return parts.join("");
};
console.log(replaceAll("a-b-c", "-", "+"), replaceAll("aaaa", "aa", "b"));
```

**40.** Чому `text += chunk` у циклі у V8 швидкий, хоч рядки незмінні?

**41.** Чому React-редактор на `useState(text)` гальмує на великому тексті?

**42.** Де ще трапляється ідея «опис замість даних»?

**43.** Перевірте буфер випадковими правками проти рядка.

```js
let seed = 4;
const r = (n) => (seed = (seed * 48271) % 2147483647) % n;
const buf = { l: [], r: [] };
const go = (at) => {
  while (buf.l.length > at) buf.r.push(buf.l.pop());
  while (buf.l.length < at) buf.l.push(buf.r.pop());
};
let model = "",
  ok = true;
for (let i = 0; i < 2000; i++) {
  const at = r(model.length + 1);
  go(at);
  const c = "abc"[r(3)];
  if (r(4) || at === 0) {
    buf.l.push(c);
    model = model.slice(0, at) + c + model.slice(at);
  } else {
    buf.l.pop();
    model = model.slice(0, at - 1) + model.slice(at);
  }
  ok &&= buf.l.join("") + buf.r.toReversed().join("") === model;
}
console.log(ok, model.length > 500);
```

### Рівень 7. Складніші

**44.** Порахуйте висоту каната з мільйона символів за листків по 512.

```js
console.log(Math.ceil(Math.log2(1_000_000 / 512)) + 1);
```

**45.** Відновіть текст будь-якої версії за журналом правок.

```js
const apply = (t, [from, to, s]) => t.slice(0, from) + s + t.slice(to);
const log = [
  [0, 0, "tea"],
  [3, 3, " cup"],
  [0, 1, "T"],
];
const at = (v) => log.slice(0, v).reduce(apply, "");
console.log([0, 1, 2, 3].map(at));
```

**46.** Складіть дві послідовні правки в одну, якщо друга цілком усередині вставленого першою.

```js
const compose = (a, b) =>
  b.from >= a.from && b.to <= a.from + a.insert.length
    ? { ...a, insert: a.insert.slice(0, b.from - a.from) + b.insert + a.insert.slice(b.to - a.from) }
    : null;
console.log(
  compose({ from: 2, to: 4, insert: "hello" }, { from: 3, to: 7, insert: "i" }),
  compose({ from: 2, to: 4, insert: "hi" }, { from: 0, to: 1, insert: "" }),
);
```

**47.** Знайдіть слово, розрізане між шматками, не склеюючи всього тексту.

```js
const find = (parts, word) => {
  let tail = "",
    offset = 0;
  for (const p of parts) {
    const s = tail + p;
    const i = s.indexOf(word);
    if (i !== -1) return offset - tail.length + i;
    offset += p.length;
    tail = word.length > 1 ? s.slice(-(word.length - 1)) : "";
  }
  return -1;
};
console.log(find(["the qu", "ick fox"], "quick"), find(["a", "b", "c", "d"], "bcd"), find(["ab"], "z"));
```

**48.** Чи дорівнюють два канати різної форми тому самому тексту?

```js
const chars = function* (n) {
  if (typeof n === "string") yield* n;
  else {
    yield* chars(n[0]);
    yield* chars(n[1]);
  }
};
const same = (a, b) => {
  const x = chars(a),
    y = chars(b);
  for (;;) {
    const p = x.next(),
      q = y.next();
    if (p.done || q.done) return p.done === q.done;
    if (p.value !== q.value) return false;
  }
};
console.log(same([["he", "l"], "lo"], ["hel", "lo"]), same(["a", "b"], ["ab", "c"]));
```

**49.** Чому після вставки тексту треба перевіряти межі графем, а не лише кодових одиниць?

```js
const t = "e" + "\u0301";
console.log(t.length, [...new Intl.Segmenter("en", { granularity: "grapheme" }).segment(t)].length);
```

**50.** Коли зсув позицій за всіма правками варто робити одним проходом?

```js
const edits = [
  { from: 2, to: 2, n: 3 },
  { from: 10, to: 14, n: 1 },
];
const shift = (points) => {
  let i = 0,
    d = 0;
  return points.map((p) => {
    while (i < edits.length && edits[i].to <= p) {
      d += edits[i].n - (edits[i].to - edits[i].from);
      i++;
    }
    return p + d;
  });
};
console.log(shift([0, 2, 9, 14, 20]));
```

### Відповіді

1. `▶ hippo abc! >abc`

2. `▶ { from: 1, to: 4, insert: 'bc' } abcd`

3. Результат:

   ```text
   ▶ TypeError
   ▶ abc
   ```

   Рядок незмінний. У модулі (строгий режим) спроба кидає помилку, без нього — тихо ігнорується.

4. Кожна створює новий рядок. Для кількох правок це мілісекунди; для кожної клавіші у великому файлі — помітно.

5. `▶ { from: 6, to: 6, insert: 'brave ' } { from: 2, to: 3, insert: '' } { from: 1, to: 1, insert: '' }`

   Умова `- s` потрібна, щоб початок і кінець не перетнулися: `"aaa"` → `"aa"`.

6. Ні: перша зсуне решту. Або з кінця, або з урахуванням зсуву, або збиранням шматків.

7. `▶ true false`

8. `▶ [ 'hi', '!' ]`

   Тому Ctrl+Z скасовує слово, а не літеру.

9. `▶ hello!`

10. `▶ abcd`

11. `▶ 35`

   Якщо нічого не вставляли й не видаляли, проміжок їде рівно на відстань.

12. Як у динамічному масиві: подвоєння дає амортизоване O(1) на літеру, а сталий приріст — O(n²) на довгий набір.

13. Коли правки йдуть упереміш на різних кінцях великого тексту: щоразу зсувається майже все, та ще й тримаємо зайве місце. Наприклад, «замінити все» треба робити одним проходом зліва направо.

14. `▶ "big red "`

15. `▶ the quick brown fox`

16. `▶ [ 'h', 'X', 'Y', 'o', undefined ]`

17. `▶ [ 4, 10, 19, 20 ] [ 0, 0, 1, 2, 3 ]`

   Після правки суми треба перерахувати — O(p). Дерево з довжинами робить і це за O(log p).

18. `▶ [ 1, 3, 5, 21 ]`

   Вставка розрізає шматок навпіл і додає свій: плюс два.

19. Буфери ніколи не змінюються, тож старий список шматків і далі описує старий текст. Скасувати — повернути список.

20. Його текст дописано до буфера, а скасування ще може його попросити. Редактори інколи прибирають: збирають новий файл під час збереження.

21. `▶ [ 'abc', 'd', 'XYZ' ]`

   Шматки можна відразу писати в потік файла.

22. `▶ hlo!`

23. `▶ o brave wo`

24. Вузол коштує десятки байтів і стрибок пам'яттю. Один вузол на літеру збільшив би текст у десятки разів, а копіювати двісті символів — дрібниця.

25. `▶ 3 2`

   Просто додати не можна: слово могло розрізатися між листками. Тому вузол пам'ятає ще й краї.

26. `▶ { first: 2, last: 1, best: 6, whole: false }`

   Так: з довжиною першого й останнього рядка. Той самий прийом, що в найбільшій сумі відрізка на дереві відрізків.

27. Створюється один вузол (плюс балансування вздовж краю). Самі тексти ніхто не копіює.

28. Він незмінний: фоновий потік читає старий корінь, доки користувач править новий. Замикати нічого не треба.

29. `▶ [ 0, 2, 5, 6 ]`

30. `▶ 1:1 2:5 1:6`

31. `▶ [ 2, 1 ] [ 1, 1 ]`

32. `▶ [ 3, 5, 5, 6, 18 ]`

   Закладка всередині видаленого стрибає на його початок.

33. `▶ [ 7, 11 ] [ 5, 9 ] [ 5, 11 ]`

   Лівий край тікає праворуч, правий стоїть. Для **порожнього** виділення (курсора) потрібне інше правило, інакше краї поміняються.

34. `▶ aYXb aXYb`

   Кожен застосував чуже **після** свого в тій самій позиції. Потрібне однакове для всіх правило, хто лівіше, — наприклад, за номером учасника.

35. `▶ Hi?! Hi?!`

   Зародок CRDT: місце задає сусід, а не число, а змагання вирішує порівняння номерів. Повний алгоритм враховує ще й дітей пропущених сусідів.

36. Рядок. Усе інше — складність без вигоди.

37. Не завантажувати цілком: таблиця початків рядків (або кожного тисячного) і читання потрібної ділянки з файла.

38. Дерево (канат або дерево шматків) з номерами версій; правки передавати як `{ from, to, insert }`, а для збіжності — операційні перетворення або CRDT.

39. `▶ a+b+c bb`

   Один прохід і одне склеювання — те, що робить вбудований `replaceAll`.

40. Рушій будує дерево з'єднань (cons-рядок), тобто канат, і розгортає його раз — під час першого читання за індексом.

41. Кожна клавіша створює новий рядок, порівнює й перемальовує все дерево рядків документа. Лікують двома речами: структура з дешевою правкою і віртуальний список, що малює лише видиме.

42. Фрагменти `subarray` і `Blob.slice`, монтажні листи відео, шари зображень Docker, знімки файлових систем. Дані лежать нерухомо, змінюється лише перелік посилань.

43. `▶ true true`

   Проста модель + випадкові дії — найдешевший спосіб повірити у власну структуру.

44. `▶ 12`

   Дванадцять рівнів разом із листками, якщо дерево ідеальне. Збалансоване за висотою — щонайбільше в 1,44 раза вище.

45. `▶ [ '', 'tea', 'tea cup', 'Tea cup' ]`

   Щоб не програвати все спочатку, час від часу зберігають повний знімок.

46. `▶ { from: 2, to: 4, insert: 'hi' } null`

47. `▶ 4 1 -1`

   Досить пам'ятати хвіст завдовжки `word.length − 1`.

48. `▶ true false`

49. `▶ 2 1`

   Вставлений знак наголосу склеюється з літерою ліворуч: видимих символів стало стільки ж, а курсор мусить стрибати через обидва.

50. `▶ [ 0, 5, 12, 14, 20 ]`

   Коли впорядковані і точки, і правки: два вказівники дають O(точок + правок). Точки всередині видаленого тут не враховано.
