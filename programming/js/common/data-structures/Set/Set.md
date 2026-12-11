# Set — множина унікальних значень

`Set` — вбудована колекція унікальних значень з порядком додавання. Її головна сила — перевірка належності `has` за O(1) в середньому: там, де `array.includes` перебирає всі елементи, множина знаходить відповідь одразу. Плюс з ES2025 у `Set` є повна алгебра множин: об'єднання, перетин, різниця, перевірка підмножини. Множини — природний інструмент для дедуплікації, «відвіданих» вершин у графах, прав доступу, тегів, порівняння списків і будь-якого коду, де питання звучить як «чи є x серед…».

Пов'язані нотатки: [Map.md](../Map/Map.md), [Array.md](../Array/Array.md), [WeakSet.md](../WeakSet/WeakSet.md), [HashTable.md](../HashTable/HashTable.md), [iterator.md](../iterator/iterator.md), [Graph.md](../Graph/Graph.md).

## 1. API

| Операція | Повертає | Складність |
|---|---|---|
| `new Set(iterable)` | множину з унікальних елементів | O(n) |
| `set.add(value)` | саму множину (ланцюжок) | O(1) в середньому |
| `set.has(value)` | `boolean` | O(1) в середньому |
| `set.delete(value)` | `true`, якщо елемент був | O(1) в середньому |
| `set.clear()` | `undefined` | O(n) |
| `set.size` | кількість елементів | O(1) |
| `values()`, `keys()`, `entries()`, `[Symbol.iterator]` | ітератор | O(1) створення |
| `forEach((value, value2, set) => ...)` | `undefined` | O(n) |

```js
const tags = new Set(["js", "node"]);
tags.add("js").add("css");
console.log(tags, tags.size, tags.has("node"), tags.has("NODE"));
console.log(tags.delete("node"), tags.delete("node"), [...tags]);
console.log(new Set("hello"), new Set(), new Set([[1], [1]]).size);
```

```text
▶ Set(3) { 'js', 'node', 'css' } 3 true false
▶ true false [ 'js', 'css' ]
▶ Set(4) { 'h', 'e', 'l', 'o' } Set(0) {} 2
```

`Set` побудований на тій самій хеш-таблиці, що й `Map`, тільки без значень: усередині V8 це OrderedHashSet. Тому `keys()` і `values()` — один і той самий ітератор, а `entries()` повертає пари `[value, value]` для сумісності з `Map`. `forEach` теж передає значення двічі.

```js
const s = new Set(["a", "b"]);
console.log([...s.keys()], [...s.values()], [...s.entries()]);
s.forEach((v, k, set) => console.log(v, k, set === s));
```

```text
▶ [ 'a', 'b' ] [ 'a', 'b' ] [ [ 'a', 'a' ], [ 'b', 'b' ] ]
▶ a a true
▶ b b true
```

## 2. Унікальність: SameValueZero

Рівність елементів — **SameValueZero**: як `===`, але `NaN` дорівнює `NaN`, а `+0` і `-0` — один елемент. Об'єкти й масиви порівнюються за посиланням.

```js
const values = new Set([1, "1", NaN, NaN, 0, -0, null, undefined, undefined]);
console.log(values, values.size);
const objects = new Set([{ id: 1 }, { id: 1 }]);
const one = { id: 1 };
const same = new Set([one, one]);
console.log(objects.size, same.size, objects.has({ id: 1 }));
```

```text
▶ Set(6) { 1, '1', NaN, 0, null, undefined } 6
▶ 2 1 false
```

Множина не знає про «вміст» об'єктів: для дедуплікації об'єктів за полем використовують `Set` ключів або `Map` «ключ → об'єкт».

## 3. Порядок і зміна під час обходу

Елементи перебираються в порядку першого додавання. Повторний `add` наявного елемента не змінює його позиції, а `delete` + `add` переносить його в кінець.

Ітератори **живі**, як у `Map`: видалені ще не відвідані елементи пропускаються, додані під час обходу — відвідуються. Звідси пастка: якщо під час обходу видалити й знову додати поточний елемент, він опиниться в кінці й буде відвіданий знову — і так нескінченно.

```js
const live = new Set([1, 2, 3]);
for (const x of live) {
  if (x === 1) {
    live.delete(3);
    live.add(4);
  }
  console.log(x);
}

const loop = new Set([1, 2]);
let visits = 0;
for (const x of loop) {
  visits++;
  if (visits > 6) break;
  loop.delete(x);
  loop.add(x);
}
console.log("visits before break:", visits);
```

```text
▶ 1
▶ 2
▶ 4
▶ visits before break: 7
```

## 4. Перетворення й дедуплікація

| Задача | Код |
|---|---|
| прибрати дублікати масиву зі збереженням порядку | `[...new Set(arr)]` або `Array.from(new Set(arr))` |
| кількість унікальних | `new Set(arr).size` |
| унікальні за полем | `[...new Map(arr.map((x) => [x.id, x])).values()]` (останній виграє) |
| унікальні символи рядка | `new Set(str)` (кодові точки) |
| множина з `Map` ключів | `new Set(map.keys())` |
| JSON | `JSON.stringify([...set])` |

```js
const nums = [3, 1, 3, 2, 1];
console.log([...new Set(nums)], new Set(nums).size, JSON.stringify(new Set(nums)), JSON.stringify([...new Set(nums)]));
const people = [
  { id: 1, v: "first" },
  { id: 2, v: "x" },
  { id: 1, v: "second" },
];
console.log([...new Map(people.map((p) => [p.id, p])).values()].map((p) => p.v));
console.log(structuredClone(new Set([{ a: 1 }])));
```

```text
▶ [ 3, 1, 2 ] 3 {} [3,1,2]
▶ [ 'second', 'x' ]
▶ Set(1) { { a: 1 } }
```

Дедуплікація через `Set` — O(n), а «класичний» `arr.filter((x, i) => arr.indexOf(x) === i)` — O(n²) і до того ж не знаходить `NaN`.

## 5. Алгебра множин (ES2025)

| Метод | Результат | Математично |
|---|---|---|
| `a.union(b)` | усі елементи обох | A ∪ B |
| `a.intersection(b)` | спільні | A ∩ B |
| `a.difference(b)` | є в `a`, немає в `b` | A \ B |
| `a.symmetricDifference(b)` | є рівно в одній | A △ B |
| `a.isSubsetOf(b)` | усі елементи `a` є в `b` | A ⊆ B |
| `a.isSupersetOf(b)` | усі елементи `b` є в `a` | A ⊇ B |
| `a.isDisjointFrom(b)` | спільних немає | A ∩ B = ∅ |

Методи повертають **нові** множини й не змінюють вихідні.

```js
const frontend = new Set(["js", "css", "html", "ts"]);
const backend = new Set(["js", "ts", "sql", "go"]);
console.log(frontend.union(backend));
console.log(frontend.intersection(backend), frontend.difference(backend), frontend.symmetricDifference(backend));
console.log(new Set(["js"]).isSubsetOf(frontend), frontend.isSupersetOf(new Set(["css", "go"])), frontend.isDisjointFrom(new Set(["go"])));
```

```text
▶ Set(6) { 'js', 'css', 'html', 'ts', 'sql', 'go' }
▶ Set(2) { 'js', 'ts' } Set(2) { 'css', 'html' } Set(4) { 'css', 'html', 'sql', 'go' }
▶ true false true
```

### Аргумент — «set-like», а не будь-який iterable

Аргумент цих методів має бути **схожим на множину**: мати числову властивість `size` і методи `has(value)` та `keys()`. `Set` і `Map` підходять (у `Map` беруться ключі), масив — ні, бо в нього немає `size`.

```js
const a = new Set([1, 2, 3]);
console.log(a.union(new Map([[9, "nine"]])), a.intersection(new Set([2, 3, 4])));
try {
  a.union([4, 5]);
} catch (e) {
  console.log(e.name, e.message);
}
console.log(a.union(new Set([4, 5])));
const evens = { size: Infinity, has: (x) => x % 2 === 0, keys: () => [].values() };
console.log(a.intersection(evens), a.isDisjointFrom(evens));
```

```text
▶ Set(4) { 1, 2, 3, 9 } Set(2) { 2, 3 }
▶ TypeError The .size property is NaN
▶ Set(5) { 1, 2, 3, 4, 5 }
▶ Set(1) { 2 } false
```

Останній приклад — «нескінченна множина» парних чисел, описана лише функцією `has`: `intersection` при меншій множині `this` перебирає її й питає `has` в аргументу. Алгоритми методів обирають, яку з двох множин перебирати, за розміром — тому вони ефективні навіть для дуже різних за розміром множин.

### Складність

| Операція | Складність |
|---|---|
| `union`, `symmetricDifference` | O(\|A\| + \|B\|) |
| `intersection` | O(min(\|A\|, \|B\|)) |
| `difference` | O(min(\|A\|, \|B\|)) переважно, але не гірше за O(\|A\|) |
| `isSubsetOf` | O(\|A\|), відразу `false`, якщо \|A\| > \|B\| |
| `isDisjointFrom` | O(min(\|A\|, \|B\|)) |

До ES2025 ці операції писали вручну: `new Set([...a].filter((x) => b.has(x)))` — той самий результат, але з проміжним масивом.

## 6. `Set` чи масив

| Критерій | `Set` | `Array` |
|---|---|---|
| унікальність | гарантована | вручну |
| перевірка належності | O(1) в середньому | O(n) |
| доступ за індексом | немає | O(1) |
| порядок | порядок вставки | довільний, сортування |
| дублікати | неможливі | дозволені |
| `map`, `filter`, `reduce` | немає напряму (через масив або ітератор) | є |
| пам'ять | більше на елемент | компактніше |
| JSON | вручну | напряму |

Типовий прийом — масив для порядку й відображення, `Set` поряд для швидких перевірок. Для малих колекцій (до кількох десятків елементів) різниця в швидкості незначна; важливіше, що `Set` виражає намір «множина без дублікатів».

```js
const allowed = ["read", "write", "delete"];
const allowedSet = new Set(allowed);
const requested = ["read", "admin", "write"];
console.log(requested.filter((p) => !allowedSet.has(p)), requested.every((p) => allowed.includes(p)));
```

```text
▶ [ 'admin' ] false
```

Методи ітераторів (ES2025) дають `map`/`filter` прямо на `set.values()` без проміжного масиву:

```js
const set = new Set([1, 2, 3, 4]);
console.log(new Set(set.values().filter((x) => x % 2).map((x) => x * 10)), set.values().reduce((a, b) => a + b, 0));
```

```text
▶ Set(2) { 10, 30 } 10
```

## 7. Типові застосування

- **Дедуплікація**: `[...new Set(items)]`.
- **«Відвідані»** вершини в BFS/DFS, обробленні id, захист від повторної обробки подій.
- **Права й ролі**: `user.permissions.has("write")`, перевірка `required.isSubsetOf(granted)`.
- **Порівняння списків**: що додали й що видалили між двома версіями (`difference` в обидва боки).
- **Теги, фільтри**: перетин множин документів за кількома тегами.
- **Зворотні виклики й підписники**: `Set` слухачів — без дублікатів, `delete` за O(1).

```js
const listeners = new Set();
const on = (fn) => (listeners.add(fn), () => listeners.delete(fn));
const emit = (e) => listeners.forEach((fn) => fn(e));
const log = (e) => console.log("got", e);
const off = on(log);
on(log);
emit("A");
off();
emit("B");
console.log(listeners.size);
```

```text
▶ got A
▶ 0
```

## 8. Пам'ять і посилання

`Set`, як і `Map`, тримає елементи **сильно**: поки множина жива, об'єкти в ній не можуть бути зібрані. Для позначок «цей об'єкт уже оброблено» без впливу на час життя існує [WeakSet.md](../WeakSet/WeakSet.md).

Підклас `Set` може додати поведінку; конструктор `Set` викликає `this.add` для початкових елементів, тож перевизначений `add` спрацює й на них.

```js
class LowerCaseSet extends Set {
  add(value) {
    return super.add(String(value).toLowerCase());
  }
  has(value) {
    return super.has(String(value).toLowerCase());
  }
}
const emails = new LowerCaseSet(["Ann@Mail.com", "ann@mail.com"]);
console.log(emails.size, emails.has("ANN@MAIL.COM"), emails.union(new Set(["x"])) instanceof LowerCaseSet);
```

```text
▶ 1 true false
```

Методи алгебри множин повертають звичайний `Set`, а не підклас: вони не використовують `Symbol.species`.

## Кілька способів зрозуміти

**1. Як мішок без повторів.** Що б ви туди не клали, кожне значення лежить лише раз, а питання «чи є воно в мішку» має миттєву відповідь. Ця модель пояснює дедуплікацію, `has` і те, чому кількість — `size`, а не довжина.

**2. Як `Map` без значень.** Усе, що відомо про `Map` (SameValueZero, порядок вставки, живі ітератори, сильні посилання, хеш-таблиця), справедливо для `Set`. `Set` — це `Map`, де нас цікавлять лише ключі.

**3. Як математична множина.** Об'єднання, перетин, різниця, підмножина — ті самі операції, що й у шкільній математиці чи SQL (`UNION`, `INTERSECT`, `EXCEPT`). Коли задача формулюється словами «спільні», «лише в першому», «хоча б в одному», це алгебра множин.

**4. Як індекс для масиву.** Масив зберігає порядок і дублікати, `Set` відповідає на «чи є». Часто вони живуть разом: масив — для показу, множина — для перевірок за O(1), так само як індекс у базі даних поруч із таблицею.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| `set.length` | `undefined` | `set.size` |
| `set[0]` | `undefined`: індексів немає | `[...set][0]` або `set.values().next().value` |
| `new Set(1, 2, 3)` | `TypeError`: число не iterable | `new Set([1, 2, 3])` |
| `new Set("hello")` як «множина з одного рядка» | множина літер | `new Set(["hello"])` |
| дедуплікація об'єктів через `Set` | однакові за вмістом об'єкти не зливаються | `Map` за ключем |
| `JSON.stringify(set)` | `"{}"` | `JSON.stringify([...set])` |
| `a.union([1, 2])` | `TypeError`: масив не set-like | `a.union(new Set([1, 2]))` |
| `delete` + `add` поточного елемента в циклі | нескінченний обхід | збирати зміни окремо |
| `filter` з `indexOf` для унікальних | O(n²), не знаходить `NaN` | `[...new Set(arr)]` |
| `includes` у циклі по великому масиву | O(n·m) | один `Set` і `has` |
| глобальна `Set` об'єктів-«оброблених» | витік пам'яті | `WeakSet` |
| очікувати підклас з `union` | повертається звичайний `Set` | обгорнути результат |

## Шпаргалка

```js
new Set(iterable)  set.add(v).add(w)  set.has(v)  set.delete(v)  set.clear()  set.size
for (const v of set)  set.forEach((v) => ...)  [...set]  Array.from(set, fn)  set.values().filter(fn).map(fn)
a.union(b)  a.intersection(b)  a.difference(b)  a.symmetricDifference(b)
a.isSubsetOf(b)  a.isSupersetOf(b)  a.isDisjointFrom(b)   b: { size, has, keys } (Set, Map; не масив)
[...new Set(arr)]  new Set(arr).size  JSON.stringify([...set])  structuredClone(set)
рівність: SameValueZero  порядок: перша вставка  посилання: сильні (WeakSet — слабкі)
```

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що виведе код?

```js
const s = new Set([1, 2, 2, 3, 3, 3]);
console.log(s, s.size, s.length, s[0]);
```

**2.** Що виведе код?

```js
const s = new Set();
console.log(s.add(1) === s, s.add(1).size, s.has(1), s.has("1"), s.delete(1), s.delete(1));
```

**3.** Що виведе код?

```js
console.log(new Set("banana"), new Set(["banana"]).size, new Set("😀😀").size, new Set().size);
```

**4.** Що виведе код?

```js
const s = new Set([NaN, NaN, 0, -0, "0", null, undefined, null]);
console.log(s.size, s.has(NaN), s.has(-0), [...s]);
```

**5.** Що виведе код?

```js
const a = { id: 1 };
const s = new Set([a, a, { id: 1 }, [1], [1]]);
console.log(s.size, s.has(a), s.has({ id: 1 }), s.has([1]));
```

**6.** Що виведе код?

```js
console.log([...new Set([3, 1, 3, 2, 1])], Array.from(new Set("aabbc")).join(""));
```

**7.** Що виведе код?

```js
const s = new Set(["x", "y"]);
console.log([...s.keys()], [...s.entries()], s.keys === s.values);
```

**8.** Що виведе код?

```js
const s = new Set([1]);
s.add(2).add(3).add(1);
console.log([...s]);
s.delete(1);
s.add(1);
console.log([...s]);
```

**9.** Що виведе код?

```js
const s = new Set([1, 2]);
console.log(JSON.stringify(s), JSON.stringify([...s]), String(s), s + "");
```

**10.** Що виведе код?

```js
const s = new Set(["a"]);
s.forEach((value, key, set) => console.log(value, key, set.size));
const c = s.clear();
console.log(c, s.size);
```

### Рівень 2. Алгебра множин

**11.** Що виведе код?

```js
const a = new Set([1, 2, 3, 4]);
const b = new Set([3, 4, 5]);
console.log(a.union(b), a.intersection(b), a.difference(b), b.difference(a), a.symmetricDifference(b));
```

**12.** Що виведе код?

```js
const a = new Set([1, 2]);
const b = new Set([1, 2, 3]);
console.log(a.isSubsetOf(b), b.isSubsetOf(a), b.isSupersetOf(a), a.isSubsetOf(a), new Set().isSubsetOf(a), a.isDisjointFrom(new Set([3])));
```

**13.** Що виведе код?

```js
const a = new Set([1, 2, 3]);
const u = a.union(new Set([4]));
console.log(a.size, u.size, u === a);
a.intersection([1, 2]);
```

**14.** Що виведе код?

```js
const a = new Set(["k1", "k3"]);
const m = new Map([["k1", "v1"], ["k2", "v2"]]);
console.log(a.intersection(m), a.union(m), a.difference(m));
```

**15.** Що виведе код?

```js
const small = new Set([1, 2, 3, 4, 5, 6]);
const odd = { size: Infinity, has: (x) => x % 2 === 1, keys: () => [].values() };
console.log(small.intersection(odd), small.difference(odd), small.isDisjointFrom(odd));
```

**16.** Що виведе код?

```js
const v1 = new Set(["a", "b", "c"]);
const v2 = new Set(["b", "c", "d", "e"]);
console.log("added:", [...v2.difference(v1)], "removed:", [...v1.difference(v2)], "kept:", [...v1.intersection(v2)]);
```

**17.** Що виведе код?

```js
const a = new Set([3, 1]);
const b = new Set([2, 1]);
console.log([...a.union(b)], [...b.union(a)], [...a.intersection(b)]);
```

**18.** Що виведе код?

```js
const required = new Set(["read", "write"]);
const userA = new Set(["read", "write", "admin"]);
const userB = new Set(["read"]);
console.log(required.isSubsetOf(userA), required.isSubsetOf(userB), [...required.difference(userB)]);
```

### Рівень 3. Ітерація й поведінка

**19.** Що виведе код?

```js
const s = new Set([1, 2, 3]);
for (const x of s) {
  if (x === 1) {
    s.delete(2);
    s.add(4);
  }
  console.log(x);
}
```

**20.** Що виведе код?

```js
const s = new Set([1, 2]);
let n = 0;
for (const x of s) {
  if (++n > 5) break;
  s.delete(x);
  s.add(x);
}
console.log(n, [...s]);
```

**21.** Що виведе код?

```js
const s = new Set([1, 2, 3]);
const it = s.values();
console.log(it.next().value);
s.delete(2);
s.add(5);
console.log([...it]);
```

**22.** Що виведе код?

```js
const s = new Set([5, 1, 4]);
const sorted = new Set([...s].sort((a, b) => a - b));
console.log([...s], [...sorted], s.values().map((x) => x * 2).toArray());
```

**23.** Що виведе код?

```js
const arr = [1, NaN, 2, NaN, 1];
console.log(arr.filter((x, i) => arr.indexOf(x) === i), [...new Set(arr)]);
```

**24.** Що виведе код?

```js
const s = new Set([{ a: 1 }]);
const shallow = new Set(s);
const deep = structuredClone(s);
[...shallow][0].a = 2;
console.log([...s][0].a, [...deep][0].a, shallow === s);
```

**25.** Що виведе код?

```js
class TrimSet extends Set {
  add(v) {
    return super.add(typeof v === "string" ? v.trim() : v);
  }
}
const t = new TrimSet([" a", "a ", "b"]);
console.log(t.size, [...t], t.union(new Set(["c"])) instanceof TrimSet, t.has(" a"));
```

**26.** Що виведе код?

```js
const words = "the cat and the hat and the bat".split(" ");
const seen = new Set();
const dupes = new Set();
for (const w of words) (seen.has(w) ? dupes : seen).add(w);
console.log([...seen], [...dupes]);
```

**27.** Що виведе код?

```js
const s = new Set([1, 2, 3]);
const [first, ...rest] = s;
const { size } = s;
console.log(first, rest, size, Math.max(...s), [...s].at(-1));
```

**28.** Що виведе код?

```js
const listeners = new Set();
const handler = () => {};
listeners.add(handler).add(handler).add(() => {}).add(() => {});
console.log(listeners.size, listeners.delete(handler), listeners.delete(() => {}), listeners.size);
```

**29.** Що виведе код?

```js
const s = new Set([1, 2, 3]);
console.log(s.has(2), s.has([2]), new Set([[1, 2]]).has([1, 2]), new Set([1, 2]).size);
new Set(1, 2, 3);
```

**30.** Що виведе код?

```js
const ids = new Set([3, 1, 2]);
const asArray = [...ids];
console.log(asArray.indexOf(2), [...ids].includes(1), ids.values().next().value, [...ids].reverse());
```

### Рівень 4. Питання

**31.** Чому `set.has(x)` швидший за `array.includes(x)` і коли ця різниця не важлива?

**32.** Які вимоги до аргументу методів `union`, `intersection` та інших і навіщо так зроблено?

**33.** Чим `Set` відрізняється від `WeakSet` і коли кожну використовувати?

**34.** Як дедуплікувати масив об'єктів за полем і чому `new Set(objects)` не допомагає?

**35.** Що станеться, якщо під час обходу `Set` видаляти й додавати елементи?

**36.** Як обчислити, що змінилося між двома версіями списку (додано, видалено, залишилося)?

### Рівень 5. Практика

**37.** Напишіть `uniqueBy(items, keyFn)`, що зберігає перше входження кожного ключа й порядок, і `lastUniqueBy`, що зберігає останнє входження на місці першого ключа.

**38.** Напишіть `hasDuplicates(arr)`, що завершується на першому повторі (не будуючи множину з усього масиву), і `firstDuplicate(arr)`, що повертає перше значення, яке трапилось удруге, або `undefined`.

**39.** Напишіть `longestUniqueSubstring(s)` — довжину найдовшого підрядка без повторюваних символів (кодових точок) за O(n) технікою ковзного вікна з `Set`.

**40.** Напишіть `longestConsecutive(nums)` — довжину найдовшої послідовності сусідніх цілих чисел (у будь-якому порядку в масиві) за O(n) через `Set`: починати рахунок лише з чисел, для яких `x - 1` немає в множині.

**41.** Напишіть `diffLists(prev, next, keyFn)`, що повертає `{ added, removed, kept }` — масиви об'єктів, визначені через множини ключів і методи `difference` та `intersection`.

**42.** Напишіть `findByTags(docs, tags)`, що повертає документи, які мають **усі** задані теги, побудувавши індекс `Map` тег → `Set` id і перетинаючи множини від найменшої.

**43.** Реалізуйте функції `union`, `intersection`, `difference`, `isSubset` для множин **без** нових методів ES2025 (через ітерацію й `has`) і порівняйте результати з вбудованими методами на кількох парах.

**44.** Напишіть `countIslands(grid)` для сітки з `"1"` (суша) і `"0"` (вода), використовуючи `Set` рядкових ключів `"r,c"` для відвіданих клітинок і обхід у ширину.

**45.** Напишіть `isValidSudoku(rows)`, що перевіряє 9×9 судоку (рядки, стовпці й квадрати 3×3 без повторів цифр, `"."` — порожньо) за один прохід, використовуючи одну `Set` рядкових ключів на кшталт `"r0:5"`, `"c3:5"`, `"b4:5"`.

**46.** Напишіть `EventBus` з методами `on(event, fn)` (повертає функцію відписки), `once(event, fn)` і `emit(event, payload)`, де слухачі кожної події зберігаються в `Set`. Покажіть, що повторна підписка тієї самої функції не дублює виклики, а відписка під час `emit` не ламає обхід.

**47.** Напишіть `powerSet(set)`, що повертає масив усіх підмножин (як `Set`) множини розміру до 10, перебираючи бітові маски, і перевірте, що кількість дорівнює `2^n`, а кожна підмножина — `isSubsetOf` вихідної.

**48.** Напишіть `topoSortDetectCycle(graph)` для орієнтованого графа (`Map` вершина → масив сусідів), що повертає топологічний порядок або кидає `Error` з вершиною циклу, використовуючи дві множини: «в обробці» і «готові».

**49.** Порівняйте час перевірки 5000 значень на належність до списку з 20 000 рядків через `Array.prototype.includes` і через `Set.prototype.has` (з урахуванням часу побудови множини). Виведіть, чи результати однакові, і чи `Set` разом з побудовою швидша.

**50.** Напишіть `jaccard(a, b)` — коефіцієнт Жаккара (|A ∩ B| / |A ∪ B|) для множин слів двох текстів і `similarTexts(texts, threshold)`, що повертає пари індексів текстів зі схожістю не нижче порогу.

### Відповіді

1. `▶ Set(3) { 1, 2, 3 } 3 undefined undefined`

2. `▶ true 1 true false true false`

3. `▶ Set(3) { 'b', 'a', 'n' } 1 1 0`

4. `▶ 5 true true [ NaN, 0, '0', null, undefined ]`

5. `▶ 4 true false false`

6. `▶ [ 3, 1, 2 ] abc`

7. `▶ [ 'x', 'y' ] [ [ 'x', 'x' ], [ 'y', 'y' ] ] true`

8. Результат:

   ```text
   ▶ [ 1, 2, 3 ]
   ▶ [ 2, 3, 1 ]
   ```

9. `▶ {} [1,2] [object Set] [object Set]`

10. Результат:

   ```text
   ▶ a a 1
   ▶ undefined 0
   ```

11. `▶ Set(5) { 1, 2, 3, 4, 5 } Set(2) { 3, 4 } Set(2) { 1, 2 } Set(1) { 5 } Set(3) { 1, 2, 5 }`

12. `▶ true false true true true true`

13. Результат:

   ```text
   ▶ 3 4 false
   💥 TypeError: The .size property is NaN
   ```

14. `▶ Set(1) { 'k1' } Set(3) { 'k1', 'k3', 'k2' } Set(1) { 'k3' }`

15. `▶ Set(3) { 1, 3, 5 } Set(3) { 2, 4, 6 } false`

16. `▶ added: [ 'd', 'e' ] removed: [ 'a' ] kept: [ 'b', 'c' ]`

17. `▶ [ 3, 1, 2 ] [ 2, 1, 3 ] [ 1 ]`

18. `▶ true false [ 'write' ]`

19. Результат:

   ```text
   ▶ 1
   ▶ 3
   ▶ 4
   ```

20. `▶ 6 [ 2, 1 ]`

21. Результат:

   ```text
   ▶ 1
   ▶ [ 3, 5 ]
   ```

22. `▶ [ 5, 1, 4 ] [ 1, 4, 5 ] [ 10, 2, 8 ]`

23. `▶ [ 1, 2 ] [ 1, NaN, 2 ]`

24. `▶ 2 1 false`

25. `▶ 2 [ 'a', 'b' ] false false`

26. `▶ [ 'the', 'cat', 'and', 'hat', 'bat' ] [ 'the', 'and' ]`

27. `▶ 1 [ 2, 3 ] 3 3 3`

28. `▶ 3 true false 2`

29. Результат:

   ```text
   ▶ true false false 2
   💥 TypeError: number 1 is not iterable (cannot read property Symbol(Symbol.iterator))
   ```

30. `▶ 2 true 3 [ 2, 1, 3 ]`

31. `Set` — хеш-таблиця: `has` обчислює хеш значення й перевіряє короткий ланцюжок записів з тим самим хешем, тож в середньому це O(1) незалежно від кількості елементів. `includes` перебирає масив від початку й порівнює кожен елемент — O(n). Різниця вирішальна, коли перевірок багато або масив великий: перевірити m значень у масиві з n елементів — O(n·m), а з побудованою множиною — O(n + m). Для маленьких колекцій (кілька десятків елементів) або разової перевірки масив не повільніший, а інколи й швидший: немає витрат на побудову множини й хешування. Також `Set` займає більше пам'яті на елемент.

32. Аргумент має бути set-like: мати числову властивість `size` (не `NaN`) і методи `has(value)` та `keys()`, що повертає ітератор. Масив не підходить (немає `size` і `has`), а `Set` і `Map` підходять (у `Map` беруться ключі). Методи не перетворюють аргумент на множину, а користуються його протоколом: залежно від розмірів вони або перебирають `this` і питають `other.has`, або перебирають `other.keys()` і питають `this.has`. Завдяки цьому вони ефективні для множин дуже різного розміру й працюють з будь-якими множиноподібними об'єктами: «нескінченними» множинами, заданими функцією `has`, обгортками над базою даних чи власними класами. Вимога явного `size` — щоб алгоритм міг обрати менший бік.

33. `Set` зберігає будь-які значення, тримає їх сильними посиланнями, має `size`, ітерується й підтримує алгебру множин. `WeakSet` зберігає лише об'єкти (і незареєстровані символи), тримає їх слабко (елемент зникає, коли об'єкт стає недосяжним деінде), і через це не має `size`, `clear`, ітерації — можна лише `add`, `has`, `delete`. `Set` — для даних, які треба перелічувати й рахувати: унікальні значення, відвідані вершини алгоритму, теги. `WeakSet` — для позначок на об'єктах, якими володіє хтось інший: «цей вузол уже ініціалізовано», «цей запит уже оброблено», брендування екземплярів класу — без ризику витоку пам'яті.

34. `Set` порівнює об'єкти за посиланням, тому два різні об'єкти з однаковим `id` — різні елементи, і `new Set(objects)` прибере лише буквально однакові посилання. Для дедуплікації за полем використовують ключ: `Set` уже бачених ключів з `filter` (`seen.has(o.id) ? false : (seen.add(o.id), true)`) залишає перше входження, а `new Map(objects.map((o) => [o.id, o]))` залишає останнє (бо `set` перезаписує значення) і зберігає позицію першого ключа. Для складених ключів формують рядок (`` `${o.type}:${o.id}` ``) чи вкладену структуру.

35. Ітератор `Set` живий: він іде по внутрішньому масиву записів у порядку вставки. Видалений ще не відвіданий елемент буде пропущено, а доданий новий — відвідано, бо він потрапляє в кінець. Якщо видалити й знову додати поточний елемент, він переїде в кінець і буде відвіданий ще раз, тож цикл, що робить це на кожному кроці, ніколи не закінчиться. Помилки «колекцію змінено» немає. Безпечні підходи: перебирати копію (`for (const x of [...set])`), збирати зміни в окремий масив і застосовувати після обходу, або будувати нову множину через `filter`/`map` ітератора.

36. Перетворити обидві версії на множини й використати алгебру множин: додано — `next.difference(prev)`, видалено — `prev.difference(next)`, залишилося — `prev.intersection(next)`, змінилося хоч щось — `prev.symmetricDifference(next).size > 0`. Це O(n + m) замість O(n·m) з `includes`. Для об'єктів множини будують з ідентифікаторів, а потім за потреби дістають самі об'єкти через `Map` «id → об'єкт». Якщо важливий порядок чи дублікати, множини не підходять: потрібен diff послідовностей (наприклад, через найдовшу спільну підпослідовність).

37. Один з розв'язків:

   ```js
   function uniqueBy(items, keyFn) {
     const seen = new Set();
     return items.filter((item) => {
       const key = keyFn(item);
       if (seen.has(key)) return false;
       seen.add(key);
       return true;
     });
   }

   function lastUniqueBy(items, keyFn) {
     return [...new Map(items.map((item) => [keyFn(item), item])).values()];
   }

   const rows = [
     { id: 1, v: "a" },
     { id: 2, v: "b" },
     { id: 1, v: "c" },
   ];
   console.log(uniqueBy(rows, (r) => r.id).map((r) => r.v), lastUniqueBy(rows, (r) => r.id).map((r) => r.v));
   ```

   Перевірка:

   ```text
   ▶ [ 'a', 'b' ] [ 'c', 'b' ]
   ```

38. Один з розв'язків:

   ```js
   function firstDuplicate(arr) {
     const seen = new Set();
     for (const x of arr) {
       if (seen.has(x)) return x;
       seen.add(x);
     }
     return undefined;
   }

   function hasDuplicates(arr) {
     const seen = new Set();
     for (const x of arr) {
       if (seen.has(x)) return true;
       seen.add(x);
     }
     return false;
   }

   console.log(firstDuplicate([2, 5, 1, 5, 2]), firstDuplicate([1, 2]), hasDuplicates([NaN, 1, NaN]), hasDuplicates([]));
   ```

   Перевірка:

   ```text
   ▶ 5 undefined true false
   ```

39. Один з розв'язків:

   ```js
   function longestUniqueSubstring(s) {
     const chars = [...s];
     const window = new Set();
     let left = 0;
     let best = 0;
     for (let right = 0; right < chars.length; right++) {
       while (window.has(chars[right])) window.delete(chars[left++]);
       window.add(chars[right]);
       best = Math.max(best, right - left + 1);
     }
     return best;
   }

   console.log(longestUniqueSubstring("abcabcbb"), longestUniqueSubstring("bbbbb"), longestUniqueSubstring("pwwkew"), longestUniqueSubstring("😀a😀b"), longestUniqueSubstring(""));
   ```

   Перевірка:

   ```text
   ▶ 3 1 3 3 0
   ```

40. Один з розв'язків:

   ```js
   function longestConsecutive(nums) {
     const set = new Set(nums);
     let best = 0;
     for (const x of set) {
       if (set.has(x - 1)) continue;
       let length = 1;
       while (set.has(x + length)) length++;
       best = Math.max(best, length);
     }
     return best;
   }

   console.log(longestConsecutive([100, 4, 200, 1, 3, 2]), longestConsecutive([0, 3, 7, 2, 5, 8, 4, 6, 0, 1]), longestConsecutive([]), longestConsecutive([5, 5, 5]));
   ```

   Перевірка:

   ```text
   ▶ 4 9 0 1
   ```

41. Один з розв'язків:

   ```js
   function diffLists(prev, next, keyFn) {
     const prevById = new Map(prev.map((x) => [keyFn(x), x]));
     const nextById = new Map(next.map((x) => [keyFn(x), x]));
     const a = new Set(prevById.keys());
     const b = new Set(nextById.keys());
     return {
       added: [...b.difference(a)].map((k) => nextById.get(k)),
       removed: [...a.difference(b)].map((k) => prevById.get(k)),
       kept: [...a.intersection(b)].map((k) => nextById.get(k)),
     };
   }

   const before = [{ id: 1, n: "a" }, { id: 2, n: "b" }, { id: 3, n: "c" }];
   const after = [{ id: 2, n: "B" }, { id: 3, n: "c" }, { id: 4, n: "d" }];
   const d = diffLists(before, after, (x) => x.id);
   console.log(d.added.map((x) => x.n), d.removed.map((x) => x.n), d.kept.map((x) => x.n));
   ```

   Перевірка:

   ```text
   ▶ [ 'd' ] [ 'a' ] [ 'B', 'c' ]
   ```

42. Один з розв'язків:

   ```js
   function buildIndex(docs) {
     const index = new Map();
     for (const doc of docs) {
       for (const tag of doc.tags) {
         if (!index.has(tag)) index.set(tag, new Set());
         index.get(tag).add(doc.id);
       }
     }
     return index;
   }

   function findByTags(docs, tags) {
     const index = buildIndex(docs);
     const sets = tags.map((t) => index.get(t) ?? new Set()).sort((a, b) => a.size - b.size);
     if (sets.length === 0) return [];
     const ids = sets.slice(1).reduce((acc, s) => acc.intersection(s), sets[0]);
     return docs.filter((d) => ids.has(d.id)).map((d) => d.title);
   }

   const docs = [
     { id: 1, title: "Intro to JS", tags: ["js", "basics"] },
     { id: 2, title: "Node streams", tags: ["js", "node", "advanced"] },
     { id: 3, title: "CSS grid", tags: ["css", "basics"] },
     { id: 4, title: "Node basics", tags: ["js", "node", "basics"] },
   ];
   console.log(findByTags(docs, ["js", "basics"]), findByTags(docs, ["node"]), findByTags(docs, ["go"]), findByTags(docs, []));
   ```

   Перевірка:

   ```text
   ▶ [ 'Intro to JS', 'Node basics' ] [ 'Node streams', 'Node basics' ] [] []
   ```

43. Один з розв'язків:

   ```js
   const union = (a, b) => new Set([...a, ...b]);
   const intersection = (a, b) => {
     const [small, big] = a.size <= b.size ? [a, b] : [b, a];
     return new Set([...small].filter((x) => big.has(x)));
   };
   const difference = (a, b) => new Set([...a].filter((x) => !b.has(x)));
   const isSubset = (a, b) => a.size <= b.size && [...a].every((x) => b.has(x));

   const same = (x, y) => x.size === y.size && x.isSubsetOf(y);
   const pairs = [
     [new Set([1, 2, 3]), new Set([2, 3, 4])],
     [new Set(), new Set([1])],
     [new Set(["a"]), new Set(["a"])],
   ];
   for (const [a, b] of pairs) {
     console.log(same(union(a, b), a.union(b)), same(intersection(a, b), a.intersection(b)), same(difference(a, b), a.difference(b)), isSubset(a, b) === a.isSubsetOf(b));
   }
   ```

   Перевірка:

   ```text
   ▶ true true true true
   ▶ true true true true
   ▶ true true true true
   ```

44. Один з розв'язків:

   ```js
   function countIslands(grid) {
     const visited = new Set();
     let islands = 0;
     const rows = grid.length;
     const cols = grid[0]?.length ?? 0;
     for (let r = 0; r < rows; r++) {
       for (let c = 0; c < cols; c++) {
         if (grid[r][c] !== "1" || visited.has(`${r},${c}`)) continue;
         islands++;
         const queue = [[r, c]];
         visited.add(`${r},${c}`);
         for (let i = 0; i < queue.length; i++) {
           const [y, x] = queue[i];
           for (const [dy, dx] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
             const ny = y + dy;
             const nx = x + dx;
             const key = `${ny},${nx}`;
             if (ny < 0 || nx < 0 || ny >= rows || nx >= cols || grid[ny][nx] !== "1" || visited.has(key)) continue;
             visited.add(key);
             queue.push([ny, nx]);
           }
         }
       }
     }
     return islands;
   }

   console.log(countIslands(["11000", "11000", "00100", "00011"]), countIslands(["111", "101", "111"]), countIslands([]));
   ```

   Перевірка:

   ```text
   ▶ 3 1 0
   ```

45. Один з розв'язків:

   ```js
   function isValidSudoku(rows) {
     const seen = new Set();
     for (let r = 0; r < 9; r++) {
       for (let c = 0; c < 9; c++) {
         const d = rows[r][c];
         if (d === ".") continue;
         const b = Math.floor(r / 3) * 3 + Math.floor(c / 3);
         const keys = [`r${r}:${d}`, `c${c}:${d}`, `b${b}:${d}`];
         if (keys.some((k) => seen.has(k))) return false;
         keys.forEach((k) => seen.add(k));
       }
     }
     return true;
   }

   const board = ["53..7....", "6..195...", ".98....6.", "8...6...3", "4..8.3..1", "7...2...6", ".6....28.", "...419..5", "....8..79"];
   const broken = [...board];
   broken[1] = "6..195..3";
   console.log(isValidSudoku(board), isValidSudoku(broken));
   ```

   Перевірка:

   ```text
   ▶ true false
   ```

46. Один з розв'язків:

   ```js
   class EventBus {
     #handlers = new Map();

     on(event, fn) {
       if (!this.#handlers.has(event)) this.#handlers.set(event, new Set());
       this.#handlers.get(event).add(fn);
       return () => this.#handlers.get(event)?.delete(fn);
     }

     once(event, fn) {
       const off = this.on(event, (payload) => {
         off();
         fn(payload);
       });
       return off;
     }

     emit(event, payload) {
       for (const fn of [...(this.#handlers.get(event) ?? [])]) fn(payload);
     }

     count(event) {
       return this.#handlers.get(event)?.size ?? 0;
     }
   }

   const bus = new EventBus();
   const log = [];
   const a = (p) => log.push(`a:${p}`);
   bus.on("x", a);
   bus.on("x", a);
   bus.once("x", (p) => log.push(`once:${p}`));
   const offB = bus.on("x", (p) => {
     log.push(`b:${p}`);
     offB();
   });
   bus.emit("x", 1);
   bus.emit("x", 2);
   console.log(log, bus.count("x"));
   ```

   Перевірка:

   ```text
   ▶ [ 'a:1', 'once:1', 'b:1', 'a:2' ] 1
   ```

47. Один з розв'язків:

   ```js
   function powerSet(set) {
     const items = [...set];
     if (items.length > 10) throw new RangeError("too many elements");
     const result = [];
     for (let mask = 0; mask < 1 << items.length; mask++) {
       result.push(new Set(items.filter((_, i) => mask & (1 << i))));
     }
     return result;
   }

   const base = new Set(["a", "b", "c"]);
   const all = powerSet(base);
   console.log(all.length, all.every((s) => s.isSubsetOf(base)), all.map((s) => [...s].join("") || "∅").join(" "));
   ```

   Перевірка:

   ```text
   ▶ 8 true ∅ a b ab c ac bc abc
   ```

48. Один з розв'язків:

   ```js
   function topoSort(graph) {
     const done = new Set();
     const inProgress = new Set();
     const order = [];
     const visit = (node) => {
       if (done.has(node)) return;
       if (inProgress.has(node)) throw new Error(`cycle at ${node}`);
       inProgress.add(node);
       for (const next of graph.get(node) ?? []) visit(next);
       inProgress.delete(node);
       done.add(node);
       order.push(node);
     };
     for (const node of graph.keys()) visit(node);
     return order.reverse();
   }

   const deps = new Map([["app", ["db", "auth"]], ["auth", ["db", "crypto"]], ["db", ["config"]], ["crypto", []], ["config", []]]);
   console.log(topoSort(deps));
   deps.get("config").push("app");
   try {
     topoSort(deps);
   } catch (e) {
     console.log(e.message);
   }
   ```

   Перевірка:

   ```text
   ▶ [ 'app', 'auth', 'crypto', 'db', 'config' ]
   ▶ cycle at app
   ```

49. Один з розв'язків:

   ```js
   const list = Array.from({ length: 20_000 }, (_, i) => `user${i}`);
   const queries = Array.from({ length: 5000 }, (_, i) => `user${(i * 37) % 40_000}`);

   let t = performance.now();
   const viaArray = queries.map((q) => list.includes(q));
   const arrayMs = performance.now() - t;

   t = performance.now();
   const set = new Set(list);
   const viaSet = queries.map((q) => set.has(q));
   const setMs = performance.now() - t;

   console.log(viaArray.every((v, i) => v === viaSet[i]), viaArray.filter(Boolean).length, setMs < arrayMs);
   ```

   Перевірка:

   ```text
   ▶ true 2701 true
   ```

50. Один з розв'язків:

   ```js
   const words = (text) => new Set(text.toLowerCase().match(/\p{L}+/gu) ?? []);
   const jaccard = (a, b) => (a.size === 0 && b.size === 0 ? 1 : a.intersection(b).size / a.union(b).size);

   function similarTexts(texts, threshold) {
     const sets = texts.map(words);
     const pairs = [];
     for (let i = 0; i < sets.length; i++) {
       for (let j = i + 1; j < sets.length; j++) {
         const score = jaccard(sets[i], sets[j]);
         if (score >= threshold) pairs.push([i, j, Number(score.toFixed(2))]);
       }
     }
     return pairs;
   }

   const texts = ["The quick brown fox", "the quick brown dog", "A lazy dog sleeps", "quick fox, brown fox!"];
   console.log(jaccard(words(texts[0]), words(texts[1])), similarTexts(texts, 0.5));
   ```

   Перевірка:

   ```text
   ▶ 0.6 [ [ 0, 1, 0.6 ], [ 0, 3, 0.75 ] ]
   ```
