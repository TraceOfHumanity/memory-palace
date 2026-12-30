# break, continue, мітки і вкладені цикли

Простий цикл іде від початку до кінця. Справжній — шукає, пропускає, здається на півдорозі, живе всередині іншого. Для цього є `break`, `continue`, мітки й `return`. Вони роблять код коротшим, коли відповідають на питання «більше немає сенсу», і плутанішим, коли ними латають погано поставлену умову.

Пов'язані нотатки: [[01 Цикли for, while і do…while]], [[04 Цикл for…of]], [[07 Як писати цикли без помилок]], [[Цикли у JavaScript — зміст]].

## 1. `break` — вийти

`break` завершує **найближчий** цикл або `switch`. Крок і умова вже не виконуються.

```js
const numbers = [4, 7, 10, 3];
let firstOdd;
let i = 0;
for (; i < numbers.length; i++) {
  if (numbers[i] % 2 === 1) {
    firstOdd = numbers[i];
    break;
  }
}
console.log(firstOdd, "at", i);
```

```text
7 at 1
```

Лічильник після `break` показує на знайдений елемент, а після повного обходу дорівнює довжині. Тому `i === numbers.length` означає «не знайшли».

## 2. `continue` — до наступного

`continue` пропускає решту тіла. Куди саме він веде, залежить від циклу:

| Цикл | Після `continue` |
|---|---|
| `for (A; B; C)` | крок `C`, потім умова |
| `while (B)` | одразу умова |
| `do … while (B)` | умова внизу |
| `for…of`, `for…in` | наступний елемент |

```js
for (let i = 0; i < 5; i++) {
  if (i % 2 === 0) continue;
  console.log("odd", i);
}
```

```text
odd 1
odd 3
```

У `while` це джерело зависань: якщо `i++` стоїть у кінці тіла, `continue` його перестрибне. Ставте зміну **до** перевірки:

```js
let k = 0;
const odd = [];
while (k < 5) {
  const current = k++;
  if (current % 2 === 0) continue;
  odd.push(current);
}
console.log(odd);
```

```text
[ 1, 3 ]
```

**Навіщо він потрібен.** `continue` працює як охоронець на вході: відсіює нецікаве, і основна логіка лишається без вкладеності.

```js
const orders = [
  { id: 1, paid: true, items: 2 },
  { id: 2, paid: false, items: 1 },
  { id: 3, paid: true, items: 0 },
];
for (const order of orders) {
  if (!order.paid) continue;
  if (order.items === 0) continue;
  console.log("ship", order.id);
}
```

```text
ship 1
```

## 3. `return` і `throw` — вийти з усього

У функції `return` завершує і цикл, і функцію. Часто це чистіше за `break` із прапорцем:

```js
const find = (list, test) => {
  for (const item of list) if (test(item)) return item;
  return null;
};
console.log(find([4, 7, 10], (x) => x > 5), find([], Boolean));
```

```text
7 null
```

З колбека `forEach` так не вийти: `return` завершує лише сам колбек ([[05 Цикл чи метод масиву]]).

## 4. Вкладені цикли

Внутрішній цикл проходить **повністю** на кожен оберт зовнішнього. Обертів — добуток.

```js
let log = "";
for (let row = 0; row < 3; row++) {
  for (let col = 0; col < 4; col++) log += `${row}${col} `;
  log += "| ";
}
console.log(log);
```

```text
00 01 02 03 | 10 11 12 13 | 20 21 22 23 |
```

**Трикутник.** Щоб узяти кожну пару один раз, другий індекс починають одразу після першого:

```js
const people = ["Ann", "Bob", "Cat", "Dan"];
const pairs = [];
for (let i = 0; i < people.length; i++) {
  for (let j = i + 1; j < people.length; j++) pairs.push(people[i] + "+" + people[j]);
}
console.log(pairs.length, pairs.join(" "));
```

```text
6 Ann+Bob Ann+Cat Ann+Dan Bob+Cat Bob+Dan Cat+Dan
```

Пар — `n(n − 1)/2`: для 4 це 6, для 1000 — уже 499 500. Квадрат росте швидко: удвічі більше даних — учетверо довше.

**Порядок вкладення.** Для таблиці `grid[row][col]` зовнішнім роблять рядок: елементи одного рядка лежать у пам'яті поруч.

## 5. Мітки

`break` виходить лише з одного циклу. Щоб вийти з обох, зовнішньому дають ім'я:

```js
const grid = [
  [1, 2, 3],
  [4, 0, 6],
  [7, 8, 0],
];
let where = null;
search: for (let r = 0; r < grid.length; r++) {
  for (let c = 0; c < grid[r].length; c++) {
    if (grid[r][c] === 0) {
      where = [r, c];
      break search;
    }
  }
}
console.log(where);
```

```text
[ 1, 1 ]
```

`continue` з міткою переходить до наступного оберту **зовнішнього** циклу — «цей рядок уже нецікавий»:

```js
const rows = [
  [1, 2],
  [3, -1],
  [5, 6],
];
const good = [];
nextRow: for (const row of rows) {
  for (const cell of row) if (cell < 0) continue nextRow;
  good.push(row);
}
console.log(good);
```

```text
[ [ 1, 2 ], [ 5, 6 ] ]
```

Правила:

- `break мітка` працює з будь-якого позначеного блоку, навіть не циклу; `continue мітка` — лише з циклу.
- Мітка не змінна: у неї свій простір імен, і передати її не можна.
- Через межу функції не перестрибнути: з колбека до зовнішньої мітки дороги немає.

Мітки рідкісні, але чесні. Прапорець `found` з перевіркою в обох циклах довший і легше ламається. Найчастіше обидва програють винесенню пошуку у функцію з `return`.

## 6. `break` у `switch` усередині циклу

```js
const commands = ["go", "stop", "go"];
let moves = 0;
for (const command of commands) {
  switch (command) {
    case "go":
      moves++;
      break;
    case "stop":
      break;
  }
}
console.log(moves);
```

```text
2
```

`break` у `case "stop"` вийшов зі `switch`, а не з циклу, і друге `go` враховано. Щоб спинити цикл, потрібна мітка або `return`. А от `continue` у `switch` стосується саме циклу: `switch` його не перехоплює.

## 7. `try…finally` у циклі

`finally` виконується за будь-якого виходу: і після `continue`, і після `break`, і після `return`.

```js
for (const n of [1, 2, 3]) {
  try {
    if (n === 1) continue;
    if (n === 2) break;
    console.log("body", n);
  } finally {
    console.log("cleanup", n);
  }
}
```

```text
cleanup 1
cleanup 2
```

**Де ставити `try`.** Всередині циклу — помилка одного елемента не зупиняє решту. Зовні — перша помилка зупиняє все. Це не питання стилю, а рішення про поведінку.

```js
const parse = (texts) => {
  const ok = [];
  const failed = [];
  for (const text of texts) {
    try {
      ok.push(JSON.parse(text));
    } catch {
      failed.push(text);
    }
  }
  return { ok, failed };
};
console.log(parse(["1", "{oops", "[2]"]));
```

```text
{ ok: [ 1, [ 2 ] ], failed: [ '{oops' ] }
```

Не пишіть `break`, `continue` чи `return` у самому `finally`: вони мовчки викинуть помилку, що летіла назовні.

```js
const swallow = () => {
  for (const n of [1]) {
    try {
      throw new Error("lost");
    } finally {
      continue;
    }
  }
  return "no error";
};
console.log(swallow());
```

```text
no error
```

## Ключовий приклад: чи є в таблиці від'ємне число

**Спосіб 1. Прапорець.**

```js
const table = [[1, 2], [3, -4], [5, 6]];
let found = false;
for (let r = 0; r < table.length && !found; r++) {
  for (let c = 0; c < table[r].length && !found; c++) {
    if (table[r][c] < 0) found = true;
  }
}
console.log(found);
```

```text
true
```

**Спосіб 2. Мітка.**

```js
const table = [[1, 2], [3, -4], [5, 6]];
let found = false;
outer: for (const row of table) {
  for (const cell of row) {
    if (cell < 0) {
      found = true;
      break outer;
    }
  }
}
console.log(found);
```

```text
true
```

**Спосіб 3. Назвати питання.**

```js
const table = [[1, 2], [3, -4], [5, 6]];
console.log(table.some((row) => row.some((cell) => cell < 0)));
```

```text
true
```

**Урок:** усі три спиняються на першій знахідці. Третій читається як саме питання. Мітка доречна, коли в тілі ще багато роботи, прапорець — майже ніколи.

## Кілька способів зрозуміти

- **Коридор із дверима.** `continue` — «у ці двері не заходжу, йду до наступних», `break` — «виходжу з коридору», `break` з міткою — «виходжу з будинку».
- **Годинник.** Хвилинна стрілка — внутрішній цикл, годинна — зовнішній: одна робить повне коло, щоб друга ступила на поділку.
- **Стрілка на папері.** Проведіть лінію від `break` чи `continue` туди, куди піде виконання. Якщо лінія перетинає `i++`, буде зависання.

## Передбачте

```js
let s = "";
a: for (let i = 0; i < 3; i++) {
  for (let j = 0; j < 3; j++) {
    if (j === i) continue a;
    s += `${i}${j} `;
  }
}
console.log(s);
```

```text
10 20 21
```

*Міркування:* для `i = 0` одразу `j === 0`, нічого. Для 1 встигає `10`, для 2 — `20` і `21`. Вийшов нижній трикутник таблиці.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `continue` у `while` перед `i++` | зависання | крок на початку тіла |
| `break` у `switch` замість циклу | цикл триває | мітка або `return` |
| `return` у `forEach` | лише пропуск | `for…of`, `some`, `find` |
| Той самий `i` в обох циклах через `var` | зовнішній збивається | `let` і різні імена |
| `j = 0` замість `i + 1` | кожна пара двічі й сам із собою | трикутник |
| `try` зовні, коли треба всередині | одна помилка губить усе | вирішити, що робити з поганим елементом |

## Коротко

| Запис | Дія |
|---|---|
| `break` | вийти з найближчого циклу чи `switch` |
| `continue` | наступний оберт |
| `break name` | вийти з позначеного |
| `continue name` | наступний оберт позначеного циклу |
| `return` | вийти з функції |
| `finally` | виконається за будь-якого виходу |

## Задачі для закріплення

### Рівень 1. Прочитати

**1.** Що виведе код?

```js
for (let i = 0; i < 5; i++) {
  if (i === 1) continue;
  if (i === 3) break;
  console.log(i);
}
```

**2.** Що виведе код?

```js
let count = 0;
for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (i !== j) count++;
console.log(count);
```

**3.** Що виведе код?

```js
let n = 0;
for (let i = 0; i < 3; i++) {
  for (let j = 0; j < 10; j++) {
    if (j === 2) break;
    n++;
  }
}
console.log(n);
```

**4.** Що виведе код?

```js
box: {
  console.log("in");
  if (true) break box;
  console.log("never");
}
console.log("out");
```

**5.** Що виведе код?

```js
for (const x of [1, 2, 3]) {
  switch (x) {
    case 2:
      continue;
  }
  console.log(x);
}
```

**6.** Чому дорівнює лічильник після `for (; i < 10; i++) if (i === 4) break;`, якщо `i` починалося з 0?

### Рівень 2. Зрозуміти

**7.** Чому цей цикл зависне: `while (i < 5) { if (i === 2) continue; i++; }`?

**8.** Скільки обертів внутрішнього тіла: `for i < n`, `for j = i; j < n`?

**9.** Що виведе код?

```js
const f = () => {
  for (const x of [1, 2]) {
    try {
      return x;
    } finally {
      console.log("finally", x);
    }
  }
};
console.log(f());
```

**10.** Що виведе код?

```js
const out = [];
[1, 2, 3].forEach((x) => {
  if (x === 2) return;
  out.push(x);
});
console.log(out);
```

**11.** Чому `break` у колбеку `forEach` — синтаксична помилка, а не помилка виконання?

**12.** Коли мітка краща за окрему функцію з `return`?

### Рівень 3. Написати

**13.** Перше число, що повторилося в масиві, двома вкладеними циклами. Потім за один прохід.

**14.** Усі прості числа до `n` решетом Ератосфена.

**15.** Бульбашкове сортування, що спиняється, коли обмінів не було.

**16.** Рядки таблиці, де всі числа парні, через `continue` з міткою.

**17.** Обійдіть квадратну таблицю по спіралі.

**18.** Обробіть список завдань так, щоб помилка одного не спинила решту, але після трьох помилок робота припинилася.

### Рівень 4. Глибше

**19.** Що виведе код?

```js
const g = () => {
  for (const x of [1, 2, 3]) {
    try {
      return x;
    } finally {
      if (x < 3) continue;
    }
  }
  return "end";
};
console.log(g());
```

**20.** Два вкладені цикли по `n`, але внутрішній щоразу зменшує спільний `j`, який не скидається. Яка складність?

**21.** Чому вихід із циклу `for…of` через `break` може викликати чужий код?

**22.** Замініть вкладені цикли «для кожного замовлення знайти клієнта» одним проходом.

**23.** Чому `continue` з міткою не працює на блоці, а `break` працює?

### Відповіді

1. Вивід:

   ```text
   0
   2
   ```

2. `6` — дев'ять пар без трьох на діагоналі.

3. `6` — внутрішній `break` не чіпає зовнішнього циклу.

4. Вивід:

   ```text
   in
   out
   ```

   Мітка працює і на звичайному блоці.

5. Вивід:

   ```text
   1
   3
   ```

   `continue` пройшов крізь `switch` до циклу.

6. 4: після `break` крок не виконується.

7. Коли `i` дорівнює 2, `continue` веде до умови повз `i++`, і 2 лишається назавжди.

8. `n(n + 1)/2`: пари разом із діагоналлю.

9. Вивід:

   ```text
   finally 1
   1
   ```

   Значення вже обчислено, але функція завершиться лише після `finally`.

10. `[ 1, 3 ]` — у `forEach` `return` поводиться як `continue`.

11. `break` мусить стояти всередині циклу тієї самої функції. Колбек — інша функція, циклу в ній немає, і це видно ще під час розбору коду.

12. Коли тіло змінює багато локальних змінних зовнішньої функції й винесення потягло б їх усі параметрами.

13. Один з розв'язків:

   ```js
   const slow = (list) => {
     for (let i = 0; i < list.length; i++) for (let j = 0; j < i; j++) if (list[i] === list[j]) return list[i];
   };
   const fast = (list) => {
     const seen = new Set();
     for (const x of list) {
       if (seen.has(x)) return x;
       seen.add(x);
     }
   };
   console.log(slow([3, 5, 1, 5, 3]), fast([3, 5, 1, 5, 3]), fast([1]));
   ```

   ```text
   5 5 undefined
   ```

14. Один з розв'язків:

   ```js
   const primes = (n) => {
     const crossed = new Uint8Array(n + 1);
     const result = [];
     for (let p = 2; p <= n; p++) {
       if (crossed[p]) continue;
       result.push(p);
       for (let m = p * p; m <= n; m += p) crossed[m] = 1;
     }
     return result;
   };
   console.log(primes(30).join(" "));
   ```

   ```text
   2 3 5 7 11 13 17 19 23 29
   ```

15. Один з розв'язків:

   ```js
   const bubble = (input) => {
     const list = [...input];
     let passes = 0;
     for (let end = list.length - 1; end > 0; end--) {
       let swapped = false;
       passes++;
       for (let i = 0; i < end; i++) {
         if (list[i] > list[i + 1]) {
           [list[i], list[i + 1]] = [list[i + 1], list[i]];
           swapped = true;
         }
       }
       if (!swapped) break;
     }
     return { list, passes };
   };
   console.log(bubble([3, 1, 2]), bubble([1, 2, 3, 4]).passes);
   ```

   ```text
   { list: [ 1, 2, 3 ], passes: 2 } 1
   ```

16. Один з розв'язків:

   ```js
   const evenRows = (table) => {
     const result = [];
     rows: for (const row of table) {
       for (const x of row) if (x % 2) continue rows;
       result.push(row);
     }
     return result;
   };
   console.log(evenRows([[2, 4], [1, 2], []]));
   ```

   ```text
   [ [ 2, 4 ], [] ]
   ```
   Порожній рядок теж пройшов: у ньому немає непарного.

17. Один з розв'язків:

   ```js
   const spiral = (grid) => {
     const out = [];
     let [top, left, bottom, right] = [0, 0, grid.length - 1, grid[0].length - 1];
     while (top <= bottom && left <= right) {
       for (let c = left; c <= right; c++) out.push(grid[top][c]);
       top++;
       for (let r = top; r <= bottom; r++) out.push(grid[r][right]);
       right--;
       if (top > bottom || left > right) break;
       for (let c = right; c >= left; c--) out.push(grid[bottom][c]);
       bottom--;
       for (let r = bottom; r >= top; r--) out.push(grid[r][left]);
       left++;
     }
     return out;
   };
   console.log(spiral([[1, 2, 3], [4, 5, 6], [7, 8, 9]]).join(" "), "|", spiral([[1, 2, 3]]).join(" "));
   ```

   ```text
   1 2 3 6 9 8 7 4 5 | 1 2 3
   ```

18. Один з розв'язків:

   ```js
   const runAll = (jobs, maxErrors = 3) => {
     let errors = 0;
     const done = [];
     for (const job of jobs) {
       try {
         done.push(job());
       } catch {
         if (++errors === maxErrors) break;
       }
     }
     return { done, errors };
   };
   const bad = () => { throw new Error("x"); };
   console.log(runAll([() => 1, bad, () => 2, bad, bad, () => 3]));
   ```

   ```text
   { done: [ 1, 2 ], errors: 3 }
   ```

19. `3` — `continue` у `finally` двічі скасував `return`; третій раз він не виконався, і повернулося 3. Ось чому так не пишуть.

20. O(n), а не O(n²): `j` за весь час змінюється не більше `n` разів. Рахувати треба сумарну роботу, а не рівень вкладеності. Так працює ковзне вікно.

21. Мова закриває ітератор: викликає його `return()`, якщо він є. У генераторі це запускає `finally` ([[04 Цикл for…of]]).

22. Один з розв'язків:

   ```js
   const clients = [{ id: 1, name: "Ann" }, { id: 2, name: "Bob" }];
   const orders = [{ client: 2, sum: 5 }, { client: 1, sum: 7 }];
   const byId = new Map(clients.map((c) => [c.id, c.name]));
   console.log(orders.map((o) => `${byId.get(o.client)}: ${o.sum}`));
   ```

   ```text
   [ 'Bob: 5', 'Ann: 7' ]
   ```
   Було O(n·m), стало O(n + m).

23. `break` означає «опинитися після цього місця» — сенс є для будь-якої конструкції. `continue` означає «почати новий оберт», а в блоку обертів немає.
