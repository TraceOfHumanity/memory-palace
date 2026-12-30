# Цикл for…of

`for…of` каже: «дай мені кожен елемент по черзі». Йому однаково, масив це, рядок, `Map`, результат запиту чи ряд чисел, який ніколи не скінчиться. Він не знає про індекси й довжину, а лише просить: «наступний, будь ласка». Через це він працює з усім, що вміє відповідати на таке прохання.

Пов'язані нотатки: [iterator.md](../data-structures/iterator/iterator.md), [Generator.md](../data-structures/Generator/Generator.md), [[03 Цикл for…in]], [[05 Цикл чи метод масиву]], [[06 Асинхронні цикли]], [[Цикли у JavaScript — зміст]].

## 1. Що можна обходити

```js
for (const x of ["a", "b"]) console.log(x);
for (const ch of "я😀") console.log(ch);
for (const [key, value] of new Map([["tea", 10]])) console.log(key, value);
for (const x of new Set([1, 1, 2])) console.log(x);
```

```text
a
b
я
😀
tea 10
1
2
```

Рядок іде символами, а не половинками: емодзі лишилося цілим. `Map` дає пари, і їх одразу розкладає деструктуризація.

| Можна | Не можна напряму |
|---|---|
| масиви, типізовані масиви, `arguments` | звичайний об'єкт `{}` |
| рядки | число |
| `Map`, `Set` | `null`, `undefined` |
| `NodeList`, `URLSearchParams`, `Headers` | `WeakMap`, `WeakSet` |
| генератори й усе з `Symbol.iterator` | |

```js
try {
  for (const x of { a: 1 }) console.log(x);
} catch (e) {
  console.log(e.message);
}
for (const [k, v] of Object.entries({ a: 1 })) console.log(k, v);
```

```text
{(intermediate value)} is not iterable
a 1
```

## 2. Індекс, коли він потрібен

```js
const list = ["a", "b", "c"];
for (const [i, x] of list.entries()) console.log(i, x);
```

```text
0 a
1 b
2 c
```

`entries()` дає пари «номер — значення». Для решти послідовностей заведіть лічильник поруч.

## 3. Змінна циклу

`const` доречний: на кожен оберт змінна нова. Ліворуч від `of` може стояти будь-яка ціль для присвоєння, зокрема деструктуризація з типовими значеннями.

```js
const users = [{ name: "Ann", tags: ["x", "y"] }, { name: "Bob" }];
for (const { name, tags: [first = "none"] = [] } of users) console.log(name, first);
```

```text
Ann x
Bob none
```

**Переприсвоєння змінної не змінює масив.** Це копія значення:

```js
const nums = [1, 2, 3];
for (let n of nums) n *= 10;
console.log(nums);
for (const i of nums.keys()) nums[i] *= 10;
console.log(nums);

const items = [{ n: 1 }];
for (const item of items) item.n = 5;
console.log(items);
```

```text
[ 1, 2, 3 ]
[ 10, 20, 30 ]
[ { n: 5 } ]
```

Властивість об'єкта змінилася, бо змінна вказує на той самий об'єкт.

## 4. Що він робить насправді

Синтаксис розгортається приблизно в таке:

```js
const source = ["a", "b"];
const iterator = source[Symbol.iterator]();
let step = iterator.next();
while (!step.done) {
  const x = step.value;
  console.log(x);
  step = iterator.next();
}
console.log(step);
```

```text
a
b
{ value: undefined, done: true }
```

Три наслідки:

1. Вираз після `of` обчислюється **один раз**.
2. Наступний елемент просять лише тоді, коли попередній оброблено. Тому джерело може бути нескінченним.
3. Значення останнього кроку (`done: true`) цикл ігнорує, тож `return` у генераторі не потрапить у тіло.

```js
function* naturals() {
  let n = 1;
  while (true) yield n++;
}
for (const n of naturals()) {
  if (n * n > 50) {
    console.log(n);
    break;
  }
}
```

```text
8
```

## 5. Вихід і прибирання

`break`, `return` і помилка в тілі **закривають** ітератор: мова викликає його метод `return()`. Так файл чи з'єднання звільняються, навіть коли ви взяли один рядок із мільйона.

```js
function* rows() {
  console.log("open");
  try {
    yield 1;
    yield 2;
    yield 3;
  } finally {
    console.log("close");
  }
}
for (const row of rows()) {
  console.log(row);
  if (row === 2) break;
}
```

```text
open
1
2
close
```

Після `break` той самий генератор уже закритий, і другий цикл по ньому порожній. З масивом такого немає: кожен `for…of` просить у нього новий ітератор.

```js
const list = [1, 2, 3];
const gen = list.values();
for (const x of gen) if (x === 1) break;
console.log([...gen]);

const real = (function* () { yield* list; })();
for (const x of real) if (x === 1) break;
console.log([...real]);
```

```text
[ 2, 3 ]
[]
```

Ітератор масиву не має `return()`, тож продовжив із другого. Генератор закрився назавжди.

## 6. Зміни під час обходу

Ітератор масиву пам'ятає **номер** і щоразу дивиться на поточну довжину.

```js
const a = [1, 2, 3, 4];
for (const x of a) if (x % 2 === 0) a.splice(a.indexOf(x), 1);
console.log(a);

const b = [1, 2, 2, 3];
for (const x of b) if (x === 2) b.splice(b.indexOf(x), 1);
console.log(b);

const c = [1];
for (const x of c) if (c.length < 5) c.push(x + 1);
console.log(c);
```

```text
[ 1, 3 ]
[ 1, 2, 3 ]
[ 1, 2, 3, 4, 5 ]
```

Перший випадок працює випадково. У другому після видалення сусід зсунувся на місце, яке вже пройдено, і одна двійка вціліла. У третьому цикл побачив додане.

| Джерело | Видалити непройдене | Додати |
|---|---|---|
| Масив | зсув, пропуски | буде відвідано |
| `Set`, `Map` | не з'явиться, без пропусків | буде відвідано |

Надійно: `filter`, обхід копії `[...a]` або прохід із кінця. З `Set` і `Map` видаляти поточний елемент безпечно.

```js
const visited = [];
const queue = new Set(["start"]);
const links = { start: ["a", "b"], a: ["b", "c"], b: [], c: ["start"] };
for (const page of queue) {
  visited.push(page);
  for (const next of links[page]) queue.add(next);
}
console.log(visited);
```

```text
[ 'start', 'a', 'b', 'c' ]
```

Тут властивість використано навмисне: множина, що росте під час обходу, — це готовий обхід графа вшир без окремої черги.

## 7. Свій об'єкт у `for…of`

Досить методу `[Symbol.iterator]`. Найкоротше — генератором:

```js
class Range {
  constructor(from, to, step = 1) {
    Object.assign(this, { from, to, step });
  }
  *[Symbol.iterator]() {
    for (let x = this.from; x < this.to; x += this.step) yield x;
  }
}
for (const x of new Range(0, 10, 4)) console.log(x);
console.log(Math.max(...new Range(0, 5)));
```

```text
0
4
8
4
```

Один метод — і працюють також розгортання, деструктуризація, `Array.from`, `new Set`.

## 8. Кілька послідовностей разом

```js
const names = ["Ann", "Bob"];
const ages = [30, 25];
for (const [i, name] of names.entries()) console.log(name, ages[i]);

function* chunks(list, size) {
  for (let i = 0; i < list.length; i += size) yield list.slice(i, i + size);
}
for (const part of chunks([1, 2, 3, 4, 5], 2)) console.log(part);

function* pairs(source) {
  let previous;
  let started = false;
  for (const x of source) {
    if (started) yield [previous, x];
    previous = x;
    started = true;
  }
}
for (const [a, b] of pairs([3, 7, 12])) console.log(b - a);
```

```text
Ann 30
Bob 25
[ 1, 2 ]
[ 3, 4 ]
[ 5 ]
4
5
```

Генератор відділяє **як обходити** від **що робити**. Тіло циклу лишається простим, а спосіб обходу отримує назву. Готові операції `take`, `drop`, `map`, `filter` є в самих ітераторів ([iterator.md](../data-structures/iterator/iterator.md)).

## Ключовий приклад: перші три парні з довгого списку

**Спосіб 1. Звичайний цикл із виходом.**

```js
const source = Array.from({ length: 1000 }, (_, i) => i + 1);
const result = [];
let looked = 0;
for (const x of source) {
  looked++;
  if (x % 2 === 0) result.push(x);
  if (result.length === 3) break;
}
console.log(result, looked);
```

```text
[ 2, 4, 6 ] 6
```

**Спосіб 2. Методи масиву.**

```js
const source = Array.from({ length: 1000 }, (_, i) => i + 1);
let looked = 0;
const result = source.filter((x) => (looked++, x % 2 === 0)).slice(0, 3);
console.log(result, looked);
```

```text
[ 2, 4, 6 ] 1000
```

**Спосіб 3. Ліниві помічники.**

```js
const source = Array.from({ length: 1000 }, (_, i) => i + 1);
let looked = 0;
const result = source.values().filter((x) => (looked++, x % 2 === 0)).take(3).toArray();
console.log(result, looked);
```

```text
[ 2, 4, 6 ] 6
```

**Урок:** другий прочитав усю тисячу заради трьох чисел. Третій виглядає як другий, а працює як перший: зупиняється, щойно вистачило.

## Кілька способів зрозуміти

- **Каса.** Ви не знаєте, скільки людей у черзі. Кажете «наступний» і обслуговуєте, доки хтось підходить. `break` — каса зачинена, і це почують (`return()`).
- **Стрічка конвеєра.** Деталь виготовляють, коли ви простягли руку, а не наперед.
- **Договір.** Цикл і джерело домовилися про одне слово `next`. Хто його знає, той сумісний.

## Передбачте

```js
function* g() {
  yield 1;
  yield 2;
  return 3;
}
for (const x of g()) console.log(x);
console.log([...g()], g().next());
```

```text
1
2
[ 1, 2 ] { value: 1, done: false }
```

*Міркування:* `return 3` приходить разом із `done: true`, і цикл його відкидає. Розгортання теж.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `for…of` по `{}` | `not iterable` | `Object.entries` |
| Обійти генератор двічі | другий раз порожньо | створити новий |
| `x = …` у тілі, щоб змінити масив | масив той самий | індекс або `map` |
| `splice` під час обходу | пропуски | `filter`, копія, з кінця |
| Розгорнути нескінченне: `[...naturals()]` | зависання | `take(n)` |
| Забути `entries()` | немає індексу | `[i, x] of list.entries()` |

## Коротко

| Треба | Запис |
|---|---|
| Елементи | `for (const x of list)` |
| З номером | `for (const [i, x] of list.entries())` |
| Об'єкт | `for (const [k, v] of Object.entries(o))` |
| Перші `n` | `it.take(n)` або `break` |
| Зробити своє | `*[Symbol.iterator]() { … }` |
| Без змін під час обходу | `for (const x of [...list])` |

## Задачі для закріплення

### Рівень 1. Прочитати

**1.** Що виведе код?

```js
const list = [5, , 7];
for (const x of list) console.log(x);
```

**2.** Що виведе код?

```js
for (const [i, ch] of [..."ok"].entries()) console.log(i + ch);
```

**3.** Що виведе код?

```js
const m = new Map([["a", 1], ["b", 2]]);
let s = 0;
for (const [, v] of m) s += v;
console.log(s);
```

**4.** Що виведе код?

```js
const list = [1, 2, 3];
for (const x of list) {
  if (x === 1) list.pop();
  console.log(x);
}
```

**5.** Що виведе код?

```js
let calls = 0;
const get = () => (calls++, [1, 2, 3]);
for (const x of get()) x;
console.log(calls);
```

### Рівень 2. Зрозуміти

**6.** Чому `const` дозволено в `for…of`, але не в `for (const i = 0; …; i++)`?

**7.** Що виведе код?

```js
const s = new Set([1, 2, 3]);
for (const x of s) {
  s.delete(x);
  if (x < 3) s.add(x + 10);
}
console.log([...s]);
```

**8.** Що виведе код?

```js
const it = [1, 2, 3, 4][Symbol.iterator]();
for (const x of it) {
  console.log(x, it.next().value);
}
```

**9.** Що виведе код?

```js
const source = {
  [Symbol.iterator]() {
    let n = 0;
    return {
      next: () => ({ value: n, done: n++ === 2 }),
      return: () => (console.log("closed"), {}),
    };
  },
};
for (const x of source) console.log(x);
for (const x of source) break;
```

**10.** Чому `for…of` по `WeakSet` неможливий?

**11.** Чим `for…of` по рядку відрізняється від `for` з індексом?

### Рівень 3. Написати

**12.** Генератор `range(from, to, step)`, що вміє йти і вниз.

**13.** `enumerate(source, start)` для будь-якої послідовності.

**14.** Найбільше й найменше за один прохід, не читаючи джерело двічі.

**15.** Обійдіть дерево `{ value, children }` і видайте всі значення.

**16.** Групуйте сусідні однакові: `aabccc` → `a2 b1 c3`.

**17.** Видаліть із масиву на місці всі елементи, що не проходять перевірку, за один прохід.

### Рівень 4. Глибше

**18.** Що виведе код?

```js
function* g() {
  try {
    yield 1;
  } finally {
    throw new Error("from finally");
  }
}
try {
  for (const x of g()) throw new Error("from body");
} catch (e) {
  console.log(e.message);
}
```

**19.** А якщо замість помилки в тілі стоїть `break`?

**20.** Чому в `for…of` метод `next` дістають з ітератора один раз на початку?

**21.** Чому обхід масиву через `for…of` лишається швидким, хоча кожен крок створює `{ value, done }`?

### Відповіді

1. Вивід:

   ```text
   5
   undefined
   7
   ```

   Дірка дає `undefined`.

2. Вивід:

   ```text
   0o
   1k
   ```

3. `3`

4. Вивід:

   ```text
   1
   2
   ```

   Довжину перевіряють на кожному кроці, тож до трійки не дійшло.

5. `1` — вираз після `of` обчислено один раз.

6. У `for…of` змінна кожного оберту нова, і їй лише дають початкове значення. У `for` та сама змінна змінюється кроком.

7. `[]` — видалене зникає, додане стає в кінець і теж відвідується: 11 і 12 теж видалено, а нових вони не додали.

8. Вивід:

   ```text
   1 2
   3 4
   ```

   Тіло саме забирає кожен другий елемент.

9. Вивід:

   ```text
   0
   1
   closed
   ```

   Після повного обходу `return()` не кличуть, лише після дострокового виходу.

10. Елементи може будь-коли прибрати збирач сміття, і результат залежав би від випадку. Мова не дає такого обходу навмисне.

11. Перший іде кодовими точками, другий — одиницями UTF-16. Емодзі другий розріже навпіл.

12. Один з розв'язків:

   ```js
   function* range(from, to, step = from < to ? 1 : -1) {
     if (step === 0) throw new RangeError("step must not be 0");
     for (let x = from; step > 0 ? x < to : x > to; x += step) yield x;
   }
   console.log([...range(0, 3)], [...range(3, 0)], [...range(0, 10, 4)]);
   ```

   ```text
   [ 0, 1, 2 ] [ 3, 2, 1 ] [ 0, 4, 8 ]
   ```

13. Один з розв'язків:

   ```js
   function* enumerate(source, start = 0) {
     for (const x of source) yield [start++, x];
   }
   for (const [n, x] of enumerate(new Set(["a", "b"]), 1)) console.log(n, x);
   ```

   ```text
   1 a
   2 b
   ```

14. Один з розв'язків:

   ```js
   const minMax = (source) => {
     let min = Infinity;
     let max = -Infinity;
     for (const x of source) {
       if (x < min) min = x;
       if (x > max) max = x;
     }
     return { min, max };
   };
   console.log(minMax([3, -1, 8]), minMax([]));
   ```

   ```text
   { min: -1, max: 8 } { min: Infinity, max: -Infinity }
   ```

15. Один з розв'язків:

   ```js
   function* walk(node) {
     yield node.value;
     for (const child of node.children ?? []) yield* walk(child);
   }
   const tree = { value: 1, children: [{ value: 2, children: [{ value: 3 }] }, { value: 4 }] };
   console.log([...walk(tree)]);
   ```

   ```text
   [ 1, 2, 3, 4 ]
   ```

16. Один з розв'язків:

   ```js
   function* runs(source) {
     let current;
     let count = 0;
     for (const x of source) {
       if (count && x !== current) {
         yield [current, count];
         count = 0;
       }
       current = x;
       count++;
     }
     if (count) yield [current, count];
   }
   console.log([...runs("aabccc")].map(([x, n]) => x + n).join(" "), [...runs("")]);
   ```

   ```text
   a2 b1 c3 []
   ```
   Рядок після циклу обов'язковий: остання група не має кого «виштовхнути».

17. Один з розв'язків:

   ```js
   const keep = (list, test) => {
     let write = 0;
     for (const x of list) if (test(x)) list[write++] = x;
     list.length = write;
     return list;
   };
   console.log(keep([1, 2, 2, 3, 4], (x) => x % 2));
   ```

   ```text
   [ 1, 3 ]
   ```
   Запис ніколи не обганяє читання, тому нічого не губиться.

18. `from body` — коли тіло кинуло помилку, вона головніша за ту, що виникла під час закриття.

19. Тоді назовні вилетить `from finally`: іншої помилки, яку вона могла б затінити, немає.

20. Так вимагає специфікація: пошук властивості виноситься з циклу. Підміна `it.next` усередині тіла вже нічого не змінить.

21. Рушій упізнає незмінений ітератор масиву й об'єктів не створює. Якщо хтось підмінив `Array.prototype[Symbol.iterator]`, це припиняється.
