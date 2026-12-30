# Array — впорядкована колекція значень за індексом

`Array` — основна послідовна структура даних JavaScript: значення лежать одне за одним, доступ за номером позиції коштує O(1), а додавання й видалення в кінці — амортизовано O(1). Водночас масив у JS — це об'єкт з особливою поведінкою властивості `length`, тому він уміє мати «дірки», нечислові властивості й елементи різних типів. Щоб користуватися ним професійно, треба розуміти обидві сторони: і модель «список значень», і модель «об'єкт з ключами-індексами», а також те, як рушій V8 зберігає масиви в пам'яті.

Пов'язані нотатки: [Object.md](../Object/Object.md), [TypedArray.md](TypedArray.md), [iterator.md](../iterator/iterator.md), [Stack.md](../Stack/Stack.md), [Queue.md](../Queue/Queue.md), [Set.md](../Set/Set.md), [Map.md](../Map/Map.md).

## 1. Що таке масив у JavaScript

Масив — це об'єкт, ключі якого — рядки-індекси `"0"`, `"1"`, `"2"`…, плюс спеціальна властивість `length`. Специфікація називає такий об'єкт **exotic object**: при записі за індексом, більшим або рівним `length`, `length` автоматично збільшується, а зменшення `length` видаляє елементи з кінця.

```js
const items = [10, "two", true, { id: 4 }, [5]];
console.log(items.length);
console.log(typeof items);
console.log(Array.isArray(items));
console.log(Object.keys(items));
console.log(Object.getPrototypeOf(items) === Array.prototype);
console.log(Object.getPrototypeOf(Array.prototype) === Object.prototype);
```

```text
▶ 5
▶ object
▶ true
▶ [ '0', '1', '2', '3', '4' ]
▶ true
▶ true
```

`typeof` для масиву повертає `"object"`, тож для перевірки використовують `Array.isArray`. Він працює й для масивів з іншого «світу» (iframe, `vm`-контекст, worker), де `instanceof Array` повертає `false`, бо там інший конструктор `Array`.

```js
import vm from "node:vm";

const foreign = vm.runInNewContext("[1, 2, 3]");
console.log(foreign instanceof Array);
console.log(Array.isArray(foreign));
```

```text
▶ false
▶ true
```

Індекс — це ключ, що є канонічним записом цілого числа від `0` до `2^32 - 2`. Будь-який інший ключ (від'ємне число, дробове, рядок) — звичайна властивість об'єкта: вона не входить у `length` і не бачать її методи масиву.

```js
const list = [1, 2, 3];
list[-1] = "minus one";
list["1.5"] = "fraction";
list.label = "numbers";
list["2"] = 30;
console.log(list.length);
console.log(list);
console.log(list.map((x) => x));
```

```text
▶ 3
▶ [ 1, 2, 30, '-1': 'minus one', '1.5': 'fraction', label: 'numbers' ]
▶ [ 1, 2, 30 ]
```

Числові ключі однаково стають рядками: `list[2]` і `list["2"]` — та сама властивість.

## 2. Створення масивів

| Спосіб | Приклад | Коли |
|---|---|---|
| літерал | `[1, 2, 3]` | майже завжди |
| `Array.of(...items)` | `Array.of(7)` → `[7]` | коли аргументи — елементи, навіть один |
| `Array.from(iterable, mapFn)` | `Array.from({ length: 3 }, (_, i) => i)` | з iterable, array-like, генерація за формулою |
| `Array(n)` / `new Array(n)` | `new Array(3)` → 3 дірки | лише коли справді потрібна довжина без значень |
| spread | `[...set]`, `[...str]` | з будь-якого iterable |
| `Array.fromAsync` | `await Array.fromAsync(asyncIterable)` | з асинхронного iterable |

Конструктор `Array` має пастку: один числовий аргумент означає довжину, а не елемент. Один нечисловий аргумент — елемент. Дробове або від'ємне число — `RangeError`.

```js
console.log(new Array(3));
console.log(new Array("3"));
console.log(new Array(1, 2));
console.log(Array.of(3));
try {
  new Array(2.5);
} catch (e) {
  console.log(e.name, e.message);
}
```

```text
▶ [ <3 empty items> ]
▶ [ '3' ]
▶ [ 1, 2 ]
▶ [ 3 ]
▶ RangeError Invalid array length
```

`Array.from` приймає будь-що з `Symbol.iterator` або об'єкт з `length` (array-like). Другий аргумент — функція відображення, яка викликається з `(value, index)`.

```js
console.log(Array.from("héllo"));
console.log(Array.from(new Set([3, 1, 3, 2])));
console.log(Array.from(new Map([["a", 1]])));
console.log(Array.from({ length: 4 }, (_, i) => i * i));
console.log(Array.from({ length: 2, 0: "x", 1: "y" }));
console.log(await Array.fromAsync((async function* () { yield 1; yield 2; })()));
```

```text
▶ [ 'h', 'é', 'l', 'l', 'o' ]
▶ [ 3, 1, 2 ]
▶ [ [ 'a', 1 ] ]
▶ [ 0, 1, 4, 9 ]
▶ [ 'x', 'y' ]
▶ [ 1, 2 ]
```

`fill` кладе в кожну комірку **те саме** значення. Для об'єктів це одне посилання на всі комірки — класична помилка при створенні двовимірних масивів.

```js
const wrong = new Array(3).fill([]);
wrong[0].push("x");
console.log(wrong);

const right = Array.from({ length: 3 }, () => []);
right[0].push("x");
console.log(right);
```

```text
▶ [ [ 'x' ], [ 'x' ], [ 'x' ] ]
▶ [ [ 'x' ], [], [] ]
```

## 3. `length` і дірки

`length` — це «індекс останнього елемента плюс один», а не кількість наявних значень. Запис за далеким індексом робить масив **розрідженим** (sparse): між старим кінцем і новим елементом з'являються дірки — позиції, яких як властивостей немає зовсім.

```js
const a = [1, 2, 3];
a[6] = 7;
console.log(a.length);
console.log(a);
console.log(3 in a, a[3]);

a.length = 2;
console.log(a);
a.length = 4;
console.log(a);
```

```text
▶ 7
▶ [ 1, 2, 3, <3 empty items>, 7 ]
▶ false undefined
▶ [ 1, 2 ]
▶ [ 1, 2, <2 empty items> ]
```

Дірка — це не `undefined`. `undefined` — значення, яке зберігається в комірці; дірка — відсутність комірки. Різниця видна через `in`, `Object.keys`, `hasOwn` і в поведінці методів.

```js
const withUndefined = [undefined, undefined];
const withHoles = [, ,];
console.log(withUndefined.length, withHoles.length);
console.log(0 in withUndefined, 0 in withHoles);
console.log(Object.keys(withUndefined), Object.keys(withHoles));
console.log(withUndefined, withHoles);
```

```text
▶ 2 2
▶ true false
▶ [ '0', '1' ] []
▶ [ undefined, undefined ] [ <2 empty items> ]
```

Дірки з'являються через `Array(n)`, літерал з пропуском `[1, , 3]`, запис за індексом за межами, збільшення `length` і `delete arr[i]`. Методи масиву ставляться до дірок по-різному — це історична спадщина ES5 і ES6:

| Поведінка | Методи |
|---|---|
| пропускають дірки, колбек не викликається | `forEach`, `map`, `filter`, `reduce`, `some`, `every`, `indexOf`, `lastIndexOf`, `for...in`, `Object.keys` |
| `map` зберігає дірку на тому самому місці | `map` |
| бачать дірку як `undefined` | `for...of`, spread, `Array.from`, `includes`, `find`, `findIndex`, `findLast`, `findLastIndex`, `entries`, `keys`, `values`, `at` |
| перетворюють дірку на `undefined` у результаті | `toSorted`, `toReversed`, `toSpliced`, `with`, `Array.from`, spread |
| дірка стає порожнім рядком | `join`, `toString` |
| `sort` переносить дірки в кінець, після `undefined` | `sort` |

```js
const sparse = [1, , 3];
let calls = 0;
sparse.forEach(() => calls++);
console.log("forEach calls:", calls);
console.log(sparse.map((x) => x * 10));
console.log([...sparse]);
console.log(sparse.indexOf(undefined), sparse.includes(undefined));
console.log(sparse.join("-"));
console.log(sparse.toReversed());
console.log([3, undefined, , 1].sort());
```

```text
▶ forEach calls: 2
▶ [ 10, <1 empty item>, 30 ]
▶ [ 1, undefined, 3 ]
▶ -1 true
▶ 1--3
▶ [ 3, undefined, 1 ]
▶ [ 1, 3, undefined, <1 empty item> ]
```

Практичний висновок: не створюйте дірки навмисно. Масив з дірками повільніший (див. розділ 11) і поводиться непередбачувано. Для «масиву з n значень» використовуйте `Array.from({ length: n }, ...)` або `new Array(n).fill(value)`.

Максимальна довжина масиву — `2^32 - 1`. Більша довжина — `RangeError`.

```js
try {
  [].length = 2 ** 32;
} catch (e) {
  console.log(e.name, e.message);
}
```

```text
▶ RangeError Invalid array length
```

## 4. Доступ до елементів

`arr[i]` повертає елемент або `undefined`, якщо індекс за межами — без помилки. `at(i)` приймає від'ємні індекси й рахує з кінця. Звичайний `arr[-1]` шукає властивість з ключем `"-1"`.

```js
const letters = ["a", "b", "c"];
console.log(letters[0], letters[2], letters[3]);
console.log(letters.at(-1), letters.at(-3), letters.at(-4));
console.log(letters[-1]);
console.log(letters.at("1"), letters.at(1.9));
```

```text
▶ a c undefined
▶ c a undefined
▶ undefined
▶ b b
```

Деструктуризація читає елементи за позицією через ітератор, тому працює з будь-яким iterable, підтримує значення за замовчуванням (лише для `undefined`) і rest-елемент.

```js
const [first, , third = "default", ...rest] = [1, 2, undefined, 4, 5];
console.log(first, third, rest);

let x = 1;
let y = 2;
[x, y] = [y, x];
console.log(x, y);
```

```text
▶ 1 default [ 4, 5 ]
▶ 2 1
```

## 5. Методи, що змінюють масив

### Кінець і початок: `push`, `pop`, `unshift`, `shift`

`push` і `unshift` повертають **нову довжину**, `pop` і `shift` — вилучений елемент (або `undefined` для порожнього масиву). Робота з кінцем — амортизовано O(1). Робота з початком — O(n): усі елементи зсуваються на одну позицію.

```js
const arr = [2, 3];
console.log(arr.push(4, 5), arr);
console.log(arr.unshift(0, 1), arr);
console.log(arr.pop(), arr.shift(), arr);
console.log([].pop(), [].shift());
```

```text
▶ 4 [ 2, 3, 4, 5 ]
▶ 6 [ 0, 1, 2, 3, 4, 5 ]
▶ 5 0 [ 1, 2, 3, 4 ]
▶ undefined undefined
```

### `splice(start, deleteCount, ...items)`

Універсальна операція: видаляє `deleteCount` елементів з позиції `start`, вставляє `items` і повертає масив видалених. Від'ємний `start` рахується з кінця. Без `deleteCount` видаляє все до кінця.

```js
const nums = [1, 2, 3, 4, 5];
console.log(nums.splice(1, 2), nums);
console.log(nums.splice(1, 0, "a", "b"), nums);
console.log(nums.splice(-2, 1, "z"), nums);
console.log(nums.splice(2), nums);
```

```text
▶ [ 2, 3 ] [ 1, 4, 5 ]
▶ [] [ 1, 'a', 'b', 4, 5 ]
▶ [ 4 ] [ 1, 'a', 'b', 'z', 5 ]
▶ [ 'b', 'z', 5 ] [ 1, 'a' ]
```

### `sort(compareFn)`

Без компаратора `sort` перетворює елементи на рядки й порівнює їх за кодами UTF-16. Тому `10` іде раніше за `9`. `undefined` завжди переноситься в кінець без виклику компаратора, дірки — після них.

```js
console.log([10, 9, 1, 100].sort());
console.log([10, 9, 1, 100].sort((a, b) => a - b));
console.log(["b", "a", "B", "á"].sort());
console.log(["b", "a", "B", "á"].sort((a, b) => a.localeCompare(b)));
```

```text
▶ [ 1, 10, 100, 9 ]
▶ [ 1, 9, 10, 100 ]
▶ [ 'B', 'a', 'b', 'á' ]
▶ [ 'a', 'á', 'b', 'B' ]
```

Компаратор має повертати **число**: від'ємне — `a` раніше, додатне — `b` раніше, `0` — порядок збережеться. Він має бути послідовним: для тих самих `a` і `b` завжди однаковий знак, і транзитивним. Компаратор, що повертає `boolean`, — помилка: `false` перетворюється на `0` («рівні»), і результат залежить від алгоритму.

```js
console.log([3, 1, 4, 1, 5, 9, 2, 6].sort((a, b) => a > b));
console.log([3, 1, 4, 1, 5, 9, 2, 6].sort((a, b) => a - b));
```

```text
▶ [
▶   3, 1, 4, 1,
▶   5, 9, 2, 6
▶ ]
▶ [
▶   1, 1, 2, 3,
▶   4, 5, 6, 9
▶ ]
```

Тут масив з «булевим» компаратором узагалі не відсортувався: `false` перетворюється на `0`, тобто «рівні», і результат залежить від того, в якому порядку алгоритм передає пари.

Починаючи з ES2019 сортування **стабільне**: елементи з рівним ключем зберігають взаємний порядок. Завдяки цьому сортування за кількома ключами можна робити послідовно або одним компаратором із ланцюжком `||`.

```js
const people = [
  { name: "Ann", age: 30 },
  { name: "Bob", age: 25 },
  { name: "Cid", age: 30 },
  { name: "Dan", age: 25 },
];
console.log(people.toSorted((a, b) => a.age - b.age).map((p) => p.name));
console.log(people.toSorted((a, b) => b.age - a.age || a.name.localeCompare(b.name)).map((p) => p.name));
```

```text
▶ [ 'Bob', 'Dan', 'Ann', 'Cid' ]
▶ [ 'Ann', 'Cid', 'Bob', 'Dan' ]
```

`sort` повертає **той самий** масив, а не копію. V8 використовує TimSort: O(n log n) у гіршому випадку й близько O(n) на майже відсортованих даних.

### `reverse`, `fill`, `copyWithin`

```js
const r = [1, 2, 3];
console.log(r.reverse() === r, r);
console.log([1, 2, 3, 4, 5].fill(0, 1, 3));
console.log([1, 2, 3, 4, 5].copyWithin(0, 3));
console.log([1, 2, 3, 4, 5].copyWithin(1, 0, 2));
```

```text
▶ true [ 3, 2, 1 ]
▶ [ 1, 0, 0, 4, 5 ]
▶ [ 4, 5, 3, 4, 5 ]
▶ [ 1, 1, 2, 4, 5 ]
```

`copyWithin(target, start, end)` копіює діапазон `[start, end)` у позицію `target` усередині того самого масиву, не змінюючи довжину. Найкорисніший він для типізованих масивів (зсув буфера).

## 6. Методи, що повертають новий масив або значення

### Копіюючі версії мутуючих методів (ES2023)

| Мутує | Повертає копію |
|---|---|
| `sort(fn)` | `toSorted(fn)` |
| `reverse()` | `toReversed()` |
| `splice(start, n, ...items)` | `toSpliced(start, n, ...items)` |
| `arr[i] = v` | `with(i, v)` |

```js
const original = [3, 1, 2];
console.log(original.toSorted(), original.toReversed(), original.toSpliced(1, 1, "x"), original.with(-1, 9));
console.log(original);
try {
  original.with(3, 0);
} catch (e) {
  console.log(e.name, e.message);
}
```

```text
▶ [ 1, 2, 3 ] [ 2, 1, 3 ] [ 3, 'x', 2 ] [ 3, 1, 9 ]
▶ [ 3, 1, 2 ]
▶ RangeError Invalid index : 3
```

`with` кидає `RangeError` для індексу поза межами — на відміну від `arr[i] = v`, яке мовчки розширить масив. `toSpliced` повертає новий масив, а не видалені елементи.

### `slice`, `concat`, `join`

`slice(start, end)` — копія діапазону `[start, end)`; від'ємні індекси рахуються з кінця. `slice()` без аргументів — неглибока копія.

`concat` розгортає аргументи-масиви на один рівень, а решту додає як є. Об'єкт з `Symbol.isConcatSpreadable: true` теж розгортається.

```js
console.log([1, 2, 3, 4, 5].slice(1, -1), [1, 2, 3].slice(5));
console.log([1].concat(2, [3, [4]], { length: 1, 0: "obj" }));
console.log([1].concat({ length: 2, 0: "a", 1: "b", [Symbol.isConcatSpreadable]: true }));
console.log([1, null, undefined, [2, 3], {}].join("|"));
console.log(String([1, [2, [3, [4]]]]));
```

```text
▶ [ 2, 3, 4 ] []
▶ [ 1, 2, 3, [ 4 ], { '0': 'obj', length: 1 } ]
▶ [ 1, 'a', 'b' ]
▶ 1|||2,3|[object Object]
▶ 1,2,3,4
```

`join` перетворює `null` і `undefined` на порожній рядок, вкладені масиви — через їхній `toString` (тобто теж через `join(",")`).

### `flat` і `flatMap`

`flat(depth = 1)` розгортає вкладені масиви на `depth` рівнів і прибирає дірки. `flatMap(fn)` — це `map(fn).flat(1)` за один прохід; він розгортає лише **один** рівень. Повернення `[]` з `flatMap` — ідіоматичний спосіб одночасно фільтрувати й перетворювати.

```js
const nested = [1, [2, [3, [4]]], , 5];
console.log(nested.flat());
console.log(nested.flat(Infinity));
console.log(["a b", "c"].flatMap((s) => s.split(" ")));
console.log([1, 2, 3, 4].flatMap((n) => (n % 2 ? [] : [n, n * 10])));
console.log([[1], [[2]]].flatMap((x) => x));
```

```text
▶ [ 1, 2, [ 3, [ 4 ] ], 5 ]
▶ [ 1, 2, 3, 4, 5 ]
▶ [ 'a', 'b', 'c' ]
▶ [ 2, 20, 4, 40 ]
▶ [ 1, [ 2 ] ]
```

## 7. Пошук і перевірки

| Метод | Повертає | Порівняння | `NaN` | Дірка |
|---|---|---|---|---|
| `indexOf(v, from)` | індекс або `-1` | `===` | не знаходить | пропускає |
| `lastIndexOf(v, from)` | індекс або `-1` | `===` | не знаходить | пропускає |
| `includes(v, from)` | `boolean` | SameValueZero | знаходить | як `undefined` |
| `find(fn)` / `findLast(fn)` | елемент або `undefined` | предикат | — | як `undefined` |
| `findIndex(fn)` / `findLastIndex(fn)` | індекс або `-1` | предикат | — | як `undefined` |
| `some(fn)` / `every(fn)` | `boolean` | предикат | — | пропускає |

```js
const values = [1, NaN, -0, "2"];
console.log(values.indexOf(NaN), values.includes(NaN));
console.log(values.indexOf(0), values.includes(0));
console.log(values.indexOf(2), values.includes("2"));
console.log([1, 2, 3, 2].indexOf(2, 2), [1, 2, 3, 2].lastIndexOf(2, 2));
```

```text
▶ -1 true
▶ 2 true
▶ -1 true
▶ 3 1
```

`find` повертає перший елемент, для якого предикат дав truthy, і зупиняється. `some` зупиняється на першому `true`, `every` — на першому `false`. На порожньому масиві `some` дає `false`, а `every` — `true` (твердження «всі елементи задовольняють умову» істинне, коли елементів немає).

```js
const users = [
  { id: 1, active: false },
  { id: 2, active: true },
  { id: 3, active: true },
];
console.log(users.find((u) => u.active), users.findLast((u) => u.active));
console.log(users.findIndex((u) => u.id === 9), users.find((u) => u.id === 9));
console.log([].some(() => true), [].every(() => false));

let checked = 0;
[5, 6, 7, 8].some((n) => (checked++, n > 5));
console.log("checked:", checked);
```

```text
▶ { id: 2, active: true } { id: 3, active: true }
▶ -1 undefined
▶ false true
▶ checked: 2
```

Для частих перевірок «чи є значення» у великому масиві `includes` — це O(n). Якщо перевірок багато, побудуйте `Set` один раз: кожна перевірка стане O(1) в середньому.

## 8. Обхід і перетворення

### `forEach`, `map`, `filter`

Колбек отримує `(element, index, array)`. Другий аргумент методу задає `this` для звичайної (не стрілкової) функції. `forEach` завжди повертає `undefined` і не переривається: `return` у колбеку лише завершує поточний виклик. Для дострокового виходу — `for...of` з `break`, `some`/`every` або `find`.

```js
const out = [];
[1, 2, 3, 4].forEach((n) => {
  if (n === 2) return;
  out.push(n);
});
console.log(out);

for (const n of [1, 2, 3, 4]) {
  if (n === 3) break;
  console.log("for...of", n);
}
```

```text
▶ [ 1, 3, 4 ]
▶ for...of 1
▶ for...of 2
```

Межі обходу фіксуються **на початку**: елементи, додані під час обходу, не відвідуються; змінені до відвідування — відвідуються з новим значенням; видалені — пропускаються.

```js
const live = [1, 2, 3];
live.forEach((n, i) => {
  if (i === 0) {
    live.push(99);
    live[2] = 30;
  }
  console.log(n);
});
console.log(live);
```

```text
▶ 1
▶ 2
▶ 30
▶ [ 1, 2, 30, 99 ]
```

`forEach` не чекає асинхронних колбеків: він викликає їх по черзі й одразу повертається. Для послідовного виконання — `for...of` з `await`, для паралельного — `Promise.all(arr.map(async ...))`.

```js
const log = [];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
[30, 10].forEach(async (ms) => {
  await wait(ms);
  log.push(ms);
});
log.push("after forEach");
await wait(50);
console.log(log);

const results = await Promise.all([30, 10].map(async (ms) => (await wait(ms), ms)));
console.log(results);
```

```text
▶ [ 'after forEach', 10, 30 ]
▶ [ 30, 10 ]
```

### `reduce` і `reduceRight`

`reduce(fn, initial)` згортає масив в одне значення. Колбек — `(acc, element, index, array)`. Без `initial` акумулятором стає перший елемент, а обхід починається з другого. На порожньому масиві без `initial` — `TypeError`. Тому `initial` передають майже завжди: так тип результату явний, а код не падає.

```js
console.log([1, 2, 3, 4].reduce((sum, n) => sum + n, 0));
console.log([[1, 2], [3]].reduce((acc, part) => acc.concat(part)));
console.log(["a", "b", "c"].reduceRight((acc, s) => acc + s));
try {
  [].reduce((a, b) => a + b);
} catch (e) {
  console.log(e.name, e.message);
}
```

```text
▶ 10
▶ [ 1, 2, 3 ]
▶ cba
▶ TypeError Reduce of empty array with no initial value
```

`reduce` зручний для агрегування (сума, максимум, побудова об'єкта), але не для всього: ланцюжок `filter().map()` часто читається легше, а групування тепер є окремими функціями.

### Групування: `Object.groupBy` і `Map.groupBy`

```js
const orders = [
  { id: 1, status: "paid", total: 30 },
  { id: 2, status: "new", total: 10 },
  { id: 3, status: "paid", total: 15 },
];
const byStatus = Object.groupBy(orders, (o) => o.status);
console.log(Object.keys(byStatus), byStatus.paid.map((o) => o.id));

const bySize = Map.groupBy(orders, (o) => (o.total >= 15 ? "big" : "small"));
console.log([...bySize.keys()], bySize.get("big").length);
```

```text
▶ [ 'paid', 'new' ] [ 1, 3 ]
▶ [ 'big', 'small' ] 2
```

`Object.groupBy` повертає об'єкт з прототипом `null` і ключами-рядками. `Map.groupBy` зберігає ключі будь-якого типу (наприклад, об'єкти).

### Ітератори: `keys`, `values`, `entries`

```js
for (const [i, v] of ["a", "b"].entries()) console.log(i, v);
console.log([...[, "x"].keys()], Object.keys([, "x"]));
```

```text
▶ 0 a
▶ 1 b
▶ [ 0, 1 ] [ '1' ]
```

`for...in` перебирає **рядкові ключі**, включно з нечисловими властивостями й успадкованими перелічуваними властивостями прототипу. Для масивів його не використовують.

```js
const arr2 = [10, 20];
arr2.note = "extra";
for (const k in arr2) console.log(k, typeof k);
for (const v of arr2) console.log(v);
```

```text
▶ 0 string
▶ 1 string
▶ note string
▶ 10
▶ 20
```

## 9. Копіювання й порівняння

Масив — посилальний тип. Присвоєння копіює посилання, а не вміст. `const` забороняє перевизначити змінну, але не змінювати масив.

```js
const base = [1, [2, 3]];
const alias = base;
const shallow = [...base];
const deep = structuredClone(base);
alias.push(4);
shallow[1].push("shared");
console.log(base);
console.log(shallow);
console.log(deep);
console.log([1, 2] === [1, 2], base === alias);
```

```text
▶ [ 1, [ 2, 3, 'shared' ], 4 ]
▶ [ 1, [ 2, 3, 'shared' ] ]
▶ [ 1, [ 2, 3 ] ]
▶ false true
```

| Спосіб | Глибина | Примітки |
|---|---|---|
| `[...arr]`, `arr.slice()`, `Array.from(arr)` | неглибока | дірки: spread і `from` дають `undefined`, `slice` зберігає дірки |
| `structuredClone(arr)` | глибока | копіює `Map`, `Set`, `Date`, циклічні посилання; не копіює функції (кидає `DataCloneError`) й прототипи класів |
| `JSON.parse(JSON.stringify(arr))` | глибока | втрачає `undefined` (стає `null`), `Date` стає рядком, `NaN` → `null` |

Порівняння масивів за вмістом треба писати самому: поелементно для пласких масивів або рекурсивно для вкладених. Порівнювати через `JSON.stringify` ненадійно: `[undefined]` і `[null]` дають однаковий рядок.

```js
const sameArray = (a, b) => a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
console.log(sameArray([1, NaN], [1, NaN]), sameArray([1, 2], [1, 2, 3]));
console.log(JSON.stringify([undefined]) === JSON.stringify([null]));
```

```text
▶ true false
▶ true
```

## 10. Масивоподібні об'єкти й підкласи

**Array-like** — об'єкт з `length` і числовими ключами, але без методів масиву: `arguments`, `NodeList`, `HTMLCollection`, рядок. Методи масиву **узагальнені** (generic): вони працюють з будь-яким об'єктом, що має `length`, якщо викликати їх через `call`. Але простіше перетворити на справжній масив.

```js
const arrayLike = { 0: "a", 1: "b", length: 2 };
console.log(Array.prototype.map.call(arrayLike, (s) => s.toUpperCase()));
console.log(Array.from(arrayLike), Array.isArray(arrayLike));

function args() {
  return [typeof arguments.map, Array.from(arguments)];
}
console.log(args(1, 2));
```

```text
▶ [ 'A', 'B' ]
▶ [ 'a', 'b' ] false
▶ [ 'undefined', [ 1, 2 ] ]
```

Від `Array` можна наслідуватися. Методи, що створюють новий масив (`map`, `filter`, `slice`, `concat`, `flat`), повертають екземпляр **підкласу** — вони беруть конструктор через `Symbol.species`. Копіюючі методи ES2023 (`toSorted`, `with` тощо) завжди повертають звичайний `Array`.

```js
class Stack extends Array {
  peek() {
    return this.at(-1);
  }
}
const s = Stack.from([1, 2, 3]);
const doubled = s.map((n) => n * 2);
console.log(doubled instanceof Stack, doubled.peek());
console.log(s.toSorted() instanceof Stack, s.filter(Boolean).constructor.name);
```

```text
▶ true 6
▶ false Stack
```

## 11. Як V8 зберігає масиви

V8 відстежує **вид елементів** (elements kind) кожного масиву й обирає найкомпактніше представлення:

| Вид | Що зберігає | Приклад |
|---|---|---|
| `PACKED_SMI_ELEMENTS` | малі цілі числа (31 біт) без дірок | `[1, 2, 3]` |
| `PACKED_DOUBLE_ELEMENTS` | числа з плаваючою крапкою, «розпаковані» в окремий буфер | `[1, 2.5]` |
| `PACKED_ELEMENTS` | будь-які значення (посилання) | `[1, "a", {}]` |
| `HOLEY_*` | те саме, але з можливими дірками | `[1, , 3]`, `new Array(3)` |
| `DICTIONARY_ELEMENTS` | хеш-таблиця замість суцільного буфера | дуже розріджений масив |

Переходи йдуть лише в один бік: SMI → DOUBLE → ELEMENTS і PACKED → HOLEY. Масив, у який один раз потрапив рядок або дірка, не повернеться до швидшого виду, навіть якщо прибрати це значення. На дірявих масивах кожне читання мусить перевірити, чи немає дірки, і піти в прототип, якщо є. Тому в «гарячому» коді тримайте масиви однорідними й без дірок.

```js
const kind = (a) =>
  %HasDictionaryElements(a) ? "DICTIONARY" : `${%HasHoleyElements(a) ? "HOLEY" : "PACKED"}_${%HasSmiElements(a) ? "SMI" : %HasDoubleElements(a) ? "DOUBLE" : "ELEMENTS"}`;

const a = [1, 2, 3];
console.log(kind(a));
a.push(4.5);
console.log(kind(a));
a.push("x");
console.log(kind(a));
a.pop();
a.pop();
console.log(kind(a));
console.log(kind(new Array(3)), kind(new Array(3).fill(0)), kind(Array.from({ length: 3 }, () => 0)));
const huge = [];
huge[50_000_000] = 1;
console.log(kind(huge));
```

```text
▶ PACKED_SMI
▶ PACKED_DOUBLE
▶ PACKED_ELEMENTS
▶ PACKED_ELEMENTS
▶ HOLEY_SMI PACKED_SMI PACKED_SMI
▶ DICTIONARY
```

Наслідки для практики:

- Нарощуйте масиви через `push`, а не записом за індексом поза межами.
- `new Array(n)` створює `HOLEY`-масив назавжди, навіть після заповнення; `Array.from({ length: n }, ...)` дає `PACKED`.
- `delete arr[i]` залишає дірку — для видалення використовуйте `splice` або `filter`.
- Не змішуйте числа й об'єкти в одному масиві, якщо масив великий і використовується в обчисленнях; для чисел є [TypedArray.md](TypedArray.md).

Масив у V8 має запас ємності (capacity): `push` у більшості випадків просто пише в наступну комірку, а коли місце закінчується, буфер перевиділяється приблизно в 1,5 раза більшим. Звідси амортизоване O(1) для `push`.

## 12. Складність операцій

| Операція | Складність |
|---|---|
| `arr[i]`, `arr[i] = v`, `at`, `length` | O(1) |
| `push`, `pop` | O(1) амортизовано |
| `shift`, `unshift` | O(n) |
| `splice`, `toSpliced` у середині | O(n) |
| `indexOf`, `includes`, `find`, `some` | O(n) |
| `slice`, `concat`, `map`, `filter`, `flat` | O(n) розміру результату чи входу |
| `sort`, `toSorted` | O(n log n) |
| `reverse`, `fill` | O(n) |

Черга на масиві через `push` + `shift` коштує O(n) на кожне вилучення. Для черг див. [Queue.md](../Queue/Queue.md), для частих пошуків — [Set.md](../Set/Set.md) і [Map.md](../Map/Map.md).

## 13. Динамічний масив власноруч

Пам'ять процесора — довга стрічка комірок, а виділений блок рости не вміє: поруч уже лежить чуже. Тому «масив, що росте» — це блок із запасом і дві цифри: **довжина** (скільки зайнято) і **ємність** (скільки є місця).

```js
class DynamicArray {
  #store = new Array(1).fill(null);
  #length = 0;
  copies = 0;
  constructor(grow = (capacity) => capacity * 2) {
    this.grow = grow;
  }
  get length() {
    return this.#length;
  }
  get capacity() {
    return this.#store.length;
  }
  push(value) {
    if (this.#length === this.capacity) this.#resize(this.grow(this.capacity));
    this.#store[this.#length++] = value;
    return this.#length;
  }
  pop() {
    if (this.#length === 0) return undefined;
    const value = this.#store[--this.#length];
    this.#store[this.#length] = null;
    if (this.#length > 0 && this.#length === this.capacity >> 2) this.#resize(this.capacity >> 1);
    return value;
  }
  #resize(capacity) {
    const next = new Array(capacity).fill(null);
    for (let i = 0; i < this.#length; i++) next[i] = this.#store[i];
    this.copies += this.#length;
    this.#store = next;
  }
}

const fill = (grow, n) => {
  const list = new DynamicArray(grow);
  for (let i = 0; i < n; i++) list.push(i);
  return [list.copies, list.capacity];
};
const n = 10_000;
console.log("x2", ...fill((c) => c * 2, n));
console.log("x1.5", ...fill((c) => Math.ceil(c * 1.5) + 1, n));
console.log("+100", ...fill((c) => c + 100, n));
```

```text
▶ x2 16383 16384
▶ x1.5 24218 12135
▶ +100 495100 10001
```

Подвоєння на десять тисяч вставок зробило менше ніж два копіювання на елемент. Збільшення «на сто» — близько п'ятдесяти, і зі зростанням `n` це число лише росте.

### Доведення амортизованого O(1)

За подвоєння копіювали на розмірах `1, 2, 4, …`, останній із них менший за `n`. Сума `1 + 2 + 4 + … < 2n`. Отже, `n` вставок коштують менше ніж `n + 2n = 3n` дій, тобто **до трьох на вставку в середньому**, хоч окрема вставка буває O(n).

Те саме через **банківський рахунок**: за кожен `push` беремо 3 монети. Одна йде на сам запис, дві відкладаємо. Коли блок із `c` комірок заповнився, від часу минулого копіювання додалося `c/2` елементів, вони відклали `c` монет — рівно стільки, скільки коштує перенести всі `c`. Рахунок ніколи не йде в мінус.

За збільшення на сталу `k` копіювань буде `n/k`, у середньому по `n/2` елементів: `n²/(2k)`. Це O(n) на вставку, хоч яке велике `k`.

**Чому зменшувати на чверті, а не на половині.** Якби блок різали навпіл щойно він напівпорожній, то `push`, `pop`, `push`, `pop` на межі щоразу копіювали б усе. Зменшення на чверті лишає між подіями щонайменше `c/4` дешевих дій.

**Чому дехто росте в 1,5 раза.** За подвоєння новий блок завжди більший за всі попередні разом (`1 + 2 + 4 < 8`), тож звільнене місце ніколи не підійде. За множника, меншого за золотий перетин (≈1,618), старі шматки з часом можна використати знову. Плата — трохи більше копіювань.

## 14. Що специфікація робить за вас: `map` по кроках

Методи масиву описано як звичайні алгоритми. Варто один раз пройти такий, і всі дивні випадки стають очевидними:

```js
function specMap(source, callback, thisArg) {
  const object = Object(source);
  const length = Math.min(Math.max(Math.trunc(Number(object.length)) || 0, 0), Number.MAX_SAFE_INTEGER);
  if (typeof callback !== "function") throw new TypeError(`${callback} is not a function`);
  const result = new Array(length);
  for (let k = 0; k < length; k++) {
    if (k in object) result[k] = callback.call(thisArg, object[k], k, object);
  }
  return result;
}

console.log(specMap([1, , 3], (x) => x * 2));
console.log(specMap("abc", (c) => c.toUpperCase()));
console.log(specMap({ length: 2, 0: "x", 1: "y" }, (v, i) => v + i));

const growing = [1, 2];
console.log(specMap(growing, (x) => (growing.push(x), x)), growing);
console.log(specMap(["10", "10", "10"], parseInt));
```

```text
▶ [ 2, <1 empty item>, 6 ]
▶ [ 'A', 'B', 'C' ]
▶ [ 'x0', 'y1' ]
▶ [ 1, 2 ] [ 1, 2, 1, 2 ]
▶ [ 10, NaN, 2 ]
```

- `k in object` — звідси пропуск дірок. Методи ES6 цього рядка не мають і тому бачать `undefined`.
- `length` прочитано **один раз на початку** — звідси «додані під час обходу не відвідуються».
- `Object(source)` — звідси узагальненість: підійде рядок і будь-що з `length`.
- Колбек отримує **три** аргументи — звідси пастка з `parseInt`: індекс став основою числення.

Справжній `map` створює результат через `Symbol.species`, тому підклас дає підклас.

## 15. Як працює `sort`: TimSort

Правило досить сказати одним реченням: **знайди вже впорядковані шматки й злий їх.** Реальні дані рідко бувають випадковими: журнал майже за часом, до відсортованого списку додали кілька рядків.

1. Іти зліва й шукати **серії** (*runs*): неспадні відрізки; строго спадні розвернути.
2. Короткі серії дотягнути вставками до мінімуму (приблизно 32–64).
3. Зливати сусідні серії, стежачи, щоб розміри були схожі.

```js
const countCompares = (list) => {
  let compares = 0;
  list.toSorted((a, b) => (compares++, a - b));
  return compares;
};
const n = 1 << 12;
let seed = 1;
const random = () => (seed = (seed * 48271) % 2147483647);
const sorted = Array.from({ length: n }, (_, i) => i);
const almost = sorted.with(100, 3000).with(3000, 100);
const shuffled = sorted.map(random);

console.log("sorted  ", countCompares(sorted) < n);
console.log("reversed", countCompares(sorted.toReversed()) < n);
console.log("almost  ", countCompares(almost) < 4 * n);
console.log("shuffled", countCompares(shuffled) > 10 * n, countCompares(shuffled) < 12 * n);
```

```text
▶ sorted   true
▶ reversed true
▶ almost   true
▶ shuffled true true
```

На впорядкованому масиві вистачає `n − 1` порівнянь. На випадковому їх близько `n·log₂ n − 1,4n`, і менше неможливо в принципі: `n` елементів мають `n!` порядків, кожне порівняння відсікає щонайбільше половину, тож потрібно щонайменше `log₂(n!)` питань. Це **нижня межа** для будь-якого сортування порівняннями.

### Злиття — серце алгоритму

```js
const merge = (left, right, compare) => {
  const out = [];
  let i = 0;
  let j = 0;
  while (i < left.length && j < right.length) {
    out.push(compare(left[i], right[j]) <= 0 ? left[i++] : right[j++]);
  }
  while (i < left.length) out.push(left[i++]);
  while (j < right.length) out.push(right[j++]);
  return out;
};
const mergeRuns = (list, compare) => {
  let runs = [];
  for (const x of list) {
    const run = runs.at(-1);
    if (run && compare(run.at(-1), x) <= 0) run.push(x);
    else runs.push([x]);
  }
  while (runs.length > 1) {
    const next = [];
    for (let i = 0; i < runs.length; i += 2) next.push(i + 1 < runs.length ? merge(runs[i], runs[i + 1], compare) : runs[i]);
    runs = next;
  }
  return runs[0] ?? [];
};
const byAge = (a, b) => a.age - b.age;
const people = [{ n: "Ann", age: 30 }, { n: "Bob", age: 25 }, { n: "Cat", age: 30 }, { n: "Dan", age: 25 }];
console.log(mergeRuns(people, byAge).map((p) => p.n).join(" "));
console.log(mergeRuns([1, 2, 9, 3, 4, 0], (a, b) => a - b));
```

```text
▶ Bob Dan Ann Cat
▶ [ 0, 1, 2, 3, 4, 9 ]
```

Стабільність тримається на одному символі: `<= 0`. За рівності беремо **лівий**, тобто того, хто стояв раніше. Напишіть `< 0` — і рівні поміняються місцями.

### Договір компаратора

Компаратор має бути узгодженим: `f(a, a) = 0`; `f(a, b)` і `f(b, a)` протилежні; з `a < b` і `b < c` випливає `a < c`. Порушення не дає помилки — дає **тихо неправильний** порядок:

```js
const list = [3, NaN, 1, 2];
console.log(list.toSorted((a, b) => a - b));
const numbersLast = (a, b) => Number.isNaN(a) - Number.isNaN(b) || a - b;
console.log(list.toSorted(numbersLast));
console.log([2 ** 53, 1, Infinity, Infinity].toSorted((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
```

```text
▶ [ 3, NaN, 1, 2 ]
▶ [ 1, 2, 3, NaN ]
▶ [ 1, 9007199254740992, Infinity, Infinity ]
```

`NaN` «дорівнює» всьому (`3 - NaN` дає `NaN`, а це читають як `0`), і транзитивність зникає. Те саме з `Infinity - Infinity`. Звідси друга форма компаратора через `<` і `>`. А `() => Math.random() - 0.5` — і не перемішування, і не сортування: рівномірно перемішує лише Фішер—Єйтс ([fisher-yates.md](../../../../../algorithms/misc/fisher-yates.md)).

## 16. Операції на місці, які варто вміти

```js
const removeUnordered = (list, i) => {
  const last = list.pop();
  if (i < list.length) list[i] = last;
};
const keepIf = (list, predicate) => {
  let write = 0;
  for (let read = 0; read < list.length; read++) if (predicate(list[read])) list[write++] = list[read];
  list.length = write;
  return list;
};
const reverseRange = (list, i, j) => {
  while (i < j) [list[i++], list[j--]] = [list[j], list[i]];
};
const rotateLeft = (list, k) => {
  const n = list.length;
  if (n === 0) return list;
  k = ((k % n) + n) % n;
  reverseRange(list, 0, k - 1);
  reverseRange(list, k, n - 1);
  reverseRange(list, 0, n - 1);
  return list;
};
const lowerBound = (sorted, x) => {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (sorted[mid] < x) low = mid + 1;
    else high = mid;
  }
  return low;
};

const units = ["a", "b", "c", "d"];
removeUnordered(units, 1);
console.log(units, keepIf([1, 2, 3, 4, 5, 6], (x) => x % 2 === 0));
console.log(rotateLeft([1, 2, 3, 4, 5], 2), rotateLeft([1, 2, 3], -1));
const sorted = [1, 3, 3, 7];
console.log(lowerBound(sorted, 3), lowerBound(sorted, 4), lowerBound(sorted, 99));
```

```text
▶ [ 'a', 'd', 'c' ] [ 2, 4, 6 ]
▶ [ 3, 4, 5, 1, 2 ] [ 3, 1, 2 ]
▶ 1 3 4
```

| Прийом | Замість | Виграш |
|---|---|---|
| **Видалення обміном** | `splice(i, 1)` | O(1) замість O(n), якщо порядок байдужий |
| **Два вказівники** (читання, запис) | `splice` у циклі | O(n) замість O(n²) |
| **Три розвороти** | `push(shift())` `k` разів | O(n) часу й O(1) пам'яті |
| **Нижня межа** | `findIndex` у впорядкованому | O(log n) |

Чому три розвороти повертають масив: `AB` після розвороту частин дає `AʳBʳ`, а розворот цілого — `(AʳBʳ)ʳ = BA`.

Інваріант `lowerBound`: усе лівіше від `low` менше за `x`, усе від `high` праворуч — не менше. Проміжок звужується, доки не стане порожнім, і тоді `low` — рівно межа. Докладно — [binary-search.md](../../../../../algorithms/searching/binary-search.md).

## 17. Таблиці: два виміри в одному

`rows[y][x]` — це масив **посилань** на рядки, розкидані в пам'яті. Плаский масив кладе все поспіль, а координати стають формулою `y * width + x`:

```js
class Grid {
  constructor(width, height, fill = 0) {
    this.width = width;
    this.height = height;
    this.cells = new Array(width * height).fill(fill);
  }
  get(x, y) {
    return x >= 0 && x < this.width && y >= 0 && y < this.height ? this.cells[y * this.width + x] : undefined;
  }
  set(x, y, value) {
    this.cells[y * this.width + x] = value;
    return this;
  }
  position(index) {
    return { x: index % this.width, y: Math.floor(index / this.width) };
  }
  transpose() {
    const out = new Grid(this.height, this.width);
    for (let y = 0; y < this.height; y++) for (let x = 0; x < this.width; x++) out.set(y, x, this.get(x, y));
    return out;
  }
  toString() {
    return Array.from({ length: this.height }, (_, y) => this.cells.slice(y * this.width, (y + 1) * this.width).join(" ")).join("\n");
  }
}
const grid = new Grid(3, 2);
grid.cells.forEach((_, i) => (grid.cells[i] = i));
console.log(`${grid}`);
console.log(`${grid.transpose()}`);
console.log(grid.position(5), grid.get(3, 0), grid.cells[0 * 3 + 3]);
```

```text
▶ 0 1 2
▶ 3 4 5
▶ 0 3
▶ 1 4
▶ 2 5
▶ { x: 2, y: 1 } undefined 3
```

Останній рядок — головна пастка плаского подання: `x = 3` за межами рядка, але індекс `3` існує — це вже початок наступного. Тому `get` перевіряє координати, а не індекс.

**Чому поспіль швидше.** Процесор читає пам'ять рядками по 64 байти: взяли один елемент — сусіди приїхали задарма. Обхід «рядок за рядком» іде по сусідах, а «стовпець за стовпцем» на великій таблиці щоразу стрибає. Обидва O(n), а час може різнитися в рази.

Коли заповнено одиниці клітинок із мільйона, вигідніша **розріджена** таблиця: `Map` із ключем `y * width + x`.

## 18. Передати масив аргументами

```js
const big = Array.from({ length: 200_000 }, (_, i) => i);
const attempt = (label, action) => {
  try {
    console.log(label, action());
  } catch (error) {
    console.log(label, error.name);
  }
};
attempt("spread into Math.max:", () => Math.max(...big));
attempt("spread into push:", () => [].push(...big));
attempt("reduce:", () => big.reduce((a, b) => (a > b ? a : b), -Infinity));
attempt("concat:", () => [].concat(big).length);
```

```text
▶ spread into Math.max: RangeError
▶ spread into push: RangeError
▶ reduce: 199999
▶ concat: 200000
```

`f(...list)` кладе кожен елемент у стек викликів, а він скінченний. На тестових десятьох рядках усе працює, а на реальних двохстах тисячах падає. Для даних невідомого розміру — цикл, `reduce` або `concat`.

## 19. Рідкісні куточки: `toLocaleString` і `Symbol.unscopables`

`toLocaleString` викликає однойменний метод **кожного елемента** й склеює результати роздільником мови. Для чисел і дат це готове форматування, але роздільник вибрати не можна:

```js
const prices = [1234.5, 20];
console.log(prices.toString(), "|", prices.toLocaleString("en-US", { style: "currency", currency: "USD" }));
console.log(new Intl.ListFormat("uk").format(["яблука", "груші", "сливи"]));
```

```text
▶ 1234.5,20 | $1,234.50,$20.00
▶ яблука, груші і сливи
```

Для списку слів потрібен `Intl.ListFormat`: він знає й про сполучник.

`Array.prototype[Symbol.unscopables]` — слід одного старого конфлікту. Оператор `with` (заборонений у strict mode) робить властивості об'єкта змінними. Коли в масивів з'явилися `keys`, `values`, `find`, код `with (list) { values }` раптом побачив метод замість своєї змінної, і сайти зламалися. Відтоді нові імена методів додають до списку винятків:

```js
const hidden = Array.prototype[Symbol.unscopables];
console.log(Object.getPrototypeOf(hidden), hidden.values, hidden.at, hidden.map);
```

```text
▶ null true true undefined
```

`map` у списку немає: він старший за проблему. Користуватися цим не доведеться, але історія пояснює, чому метод називається `includes`, а не `contains`, і `flat`, а не `flatten`: назви змінювали, щоб не зламати старі бібліотеки.

## Кілька способів зрозуміти

**1. Як список.** Послідовність значень з позиціями `0..length-1`. Головні операції — «взяти за номером», «додати в кінець», «пройти по всіх». Ця модель пояснює, чому `push` дешевий, а вставка в середину дорога: решта елементів мусить зсунутися.

**2. Як об'єкт.** Масив — це об'єкт з ключами `"0"`, `"1"`… і властивістю `length`, яка автоматично стежить за найбільшим індексом. Ця модель пояснює дірки, `arr[-1]`, `for...in`, `delete arr[i]` і те, що `typeof [] === "object"`.

**3. Як буфер у пам'яті.** Рушій тримає суцільний блок комірок однакового виду й запас місця. Ця модель пояснює, чому однорідні масиви без дірок швидші, чому `new Array(n)` гірший за `Array.from`, і чому `push` амортизовано O(1).

**4. Як дві родини методів.** Одні методи змінюють масив на місці (`push`, `splice`, `sort`, `reverse`, `fill`), інші повертають новий (`map`, `filter`, `slice`, `concat`, `toSorted`, `with`). Перше питання перед викликом методу: «чи зміниться оригінал і що метод повертає?» Це запобігає половині помилок зі станом (React, Redux, спільні масиви).

### Ключовий приклад: прибрати прострочені завдання — трьома способами

```js
const create = () => [{ id: 1, due: 5 }, { id: 2, due: 1 }, { id: 3, due: 2 }, { id: 4, due: 9 }];
const now = 4;
const ids = (list) => list.map((task) => task.id).join();

const broken = create();
broken.forEach((task, i) => {
  if (task.due < now) broken.splice(i, 1);
});
console.log("broken:", ids(broken));

const backwards = create();
for (let i = backwards.length - 1; i >= 0; i--) if (backwards[i].due < now) backwards.splice(i, 1);
console.log("backwards:", ids(backwards));

console.log("filter:", ids(create().filter((task) => task.due >= now)));

const shared = create();
let write = 0;
for (const task of shared) if (task.due >= now) shared[write++] = task;
shared.length = write;
console.log("two pointers:", ids(shared));
```

```text
▶ broken: 1,3,4
▶ backwards: 1,4
▶ filter: 1,4
▶ two pointers: 1,4
```

Перша спроба лишила завдання 3: після видалення сусід з'їхав на звільнене місце, а індекс пішов далі.

- **Назад зі `splice`** ✓ — зсуваються лише вже перевірені. Але O(n²) на масовому видаленні.
- **`filter`** ✓ — O(n), старий масив цілий. Вибір за замовчуванням.
- **Два вказівники** ✓ — O(n) без нової пам'яті, усі власники масиву бачать зміну.

**Урок:** не змінюйте довжину того, по чому йдете вперед. Або йдіть назад, або пишіть у нове місце — навіть якщо це «нове місце» є початком того самого масиву.

### Передбачте

1. `[3, 1, 2].sort().map((x, i, a) => a.length)`. 2. `Array.from({ length: 2 }, () => []).map((x) => x.push(1))`. 3. Скільки копіювань зробить масив із подвоєнням, якщо покласти 9 елементів, почавши з ємності 1?

*Міркування:* 1 — `[3, 3, 3]`: третій аргумент — сам масив. 2 — `[1, 1]`: `push` повертає довжину, а не масив. 3 — `1 + 2 + 4 + 8 = 15`.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| `[10, 9, 1].sort()` для чисел | сортування як рядків: `[1, 10, 9]` | `sort((a, b) => a - b)` |
| компаратор повертає `boolean` | невизначений порядок | повертати число |
| `const b = a; b.push(x)` | змінюється і `a` | `[...a, x]` |
| `new Array(3).fill([])` | одна спільна вкладена структура | `Array.from({ length: 3 }, () => [])` |
| `arr.indexOf(NaN)` | `-1` | `includes` або `findIndex(Number.isNaN)` |
| `arr.reduce(fn)` на можливо порожньому масиві | `TypeError` | передавати початкове значення |
| `forEach(async ...)` | цикл не чекає | `for...of` з `await` або `Promise.all` |
| `return` чи `break` у `forEach` | не зупиняє обхід | `for...of`, `some`, `find` |
| `for...in` по масиву | рядкові ключі, зайві властивості | `for...of` або `entries()` |
| `delete arr[i]` | дірка, `length` не змінюється | `splice(i, 1)` або `filter` |
| `["1", "2", "3"].map(parseInt)` | `[1, NaN, NaN]`: індекс стає основою числення | `map(Number)` або `map((s) => parseInt(s, 10))` |
| `shift()` у циклі по великій черзі | O(n²) | індекс голови або справжня черга |
| `arr.sort()` там, де оригінал потрібен далі | оригінал зіпсовано | `toSorted()` |
| `arr[arr.length - 1]` на порожньому масиві | `undefined` без помилки, легко пропустити | `at(-1)` і явна перевірка `length` |
| `arr.length === 0` для array-like замість масиву | методи масиву відсутні | `Array.from` перед роботою |
| порівняння масивів через `===` | порівнюються посилання | поелементне порівняння |

## Шпаргалка

```js
[1, 2, 3]  Array.of(x)  Array.from(iterable | { length: n }, (v, i) => ...)  [...iterable]  await Array.fromAsync(asyncIt)
arr[i]  arr.at(-1)  arr.length = n  Array.isArray(x)  i in arr  const [a, , c = 0, ...rest] = arr

push pop unshift shift splice sort reverse fill copyWithin
toSorted toReversed toSpliced with  slice concat flat flatMap join
indexOf lastIndexOf includes  find findIndex findLast findLastIndex  some every
forEach map filter reduce reduceRight  keys values entries
Object.groupBy(arr, fn)  Map.groupBy(arr, fn)  structuredClone(arr)

sort((a, b) => a - b)  sort((a, b) => a.name.localeCompare(b.name))  sort((a, b) => a.x - b.x || a.y - b.y)
O(1): [i] at push pop length   O(n): shift unshift splice includes indexOf   O(n log n): sort
```

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що виведе код?

```js
const a = [1, 2, 3];
a[5] = 6;
console.log(a.length, a, 4 in a);
```

**2.** Що виведе код?

```js
console.log(new Array(3).length, new Array("3").length, Array.of(3).length, [3].length);
```

**3.** Що виведе код?

```js
console.log(typeof [], Array.isArray([]), [] instanceof Object, Array.isArray({ length: 0 }));
```

**4.** Що виведе код?

```js
const a = [1, 2, 3, 4, 5];
a.length = 2;
console.log(a);
a.length = 4;
console.log(a, a[3], 3 in a);
```

**5.** Що виведе код?

```js
const a = ["x", "y", "z"];
console.log(a.at(-1), a[-1], a.at(5), a.at(-5));
```

**6.** Що повертають ці методи?

```js
const a = [1];
console.log(a.push(2, 3), a.unshift(0), a.pop(), a.shift(), a);
console.log([].pop(), [].shift(), [].push());
```

**7.** Що виведе код?

```js
const a = [1, 2, 3, 4, 5];
const s = a.slice(1, 3);
const p = a.splice(1, 3);
console.log(s, p, a);
```

**8.** Що виведе код?

```js
console.log([1, null, undefined, 2].join("-"));
console.log(String([1, [2, [3]]]), JSON.stringify([] + ""), [[]].length);
```

**9.** Що виведе код?

```js
const list = [];
list.push("a");
list[2] = "c";
list.extra = true;
console.log(list.length, Object.keys(list), list);
```

**10.** Що виведе код?

```js
const [a, , b = 10, ...rest] = [1, 2, undefined, 4, 5];
const [c = 1] = [null];
console.log(a, b, rest, c);
```

### Рівень 2. Методи

**11.** Що виведе код?

```js
console.log([10, 9, 1, 100].sort());
console.log([10, 9, 1, 100].sort((a, b) => b - a));
console.log(["b", "C", "a"].sort());
```

**12.** Що виведе код?

```js
const a = [3, 1, 2];
const b = a.sort();
console.log(a === b, a);
const c = a.toReversed();
console.log(a === c, a, c);
```

**13.** Що виведе код?

```js
console.log([1, 2, 3, 4].reduce((acc, n) => acc + n));
console.log([[1, 2], [3]].reduce((acc, x) => acc.concat(x), []));
console.log([].reduce((acc, n) => acc + n, "empty"));
[].reduce((acc, n) => acc + n);
```

**14.** Що виведе код?

```js
const v = [1, NaN, -0, "2"];
console.log(v.indexOf(NaN), v.includes(NaN), v.indexOf(0), v.includes(0), v.includes(2));
```

**15.** Що виведе код?

```js
console.log([[1, [2]], [3]].flatMap((x) => x));
console.log([1, [2, [3, [4]]]].flat(2));
console.log([1, 2, 3].flatMap((n) => (n === 2 ? [] : [[n]])));
```

**16.** Що виведе код?

```js
const a = [3, 1, 2];
console.log(a.with(-1, 9), a.toSpliced(0, 1), a);
try {
  a.with(3, 0);
} catch (e) {
  console.log(e.name);
}
```

**17.** Що виведе код?

```js
const a = [1, 2, 3, 4, 5];
console.log(a.splice(-2, 1, "x", "y"), a);
console.log(a.splice(1), a);
```

**18.** Що виведе код?

```js
console.log([].some((x) => x), [].every((x) => x), [0].some((x) => x), [1, 2].every(Boolean));
```

**19.** Що виведе код?

```js
console.log(["1", "2", "3"].map(parseInt));
console.log(["1", "2", "3"].map(Number));
```

**20.** Що виведе код?

```js
console.log([1].concat(2, [3, [4]]));
console.log([1].concat({ length: 1, 0: "x", [Symbol.isConcatSpreadable]: true }));
```

**21.** Що виведе код?

```js
const pets = [
  { name: "Rex", kind: "dog" },
  { name: "Tom", kind: "cat" },
  { name: "Ace", kind: "dog" },
];
const g = Object.groupBy(pets, (p) => p.kind);
console.log(Object.keys(g), g.dog.map((p) => p.name), Object.getPrototypeOf(g));
```

**22.** Що виведе код?

```js
const users = [
  { id: 1, ok: false },
  { id: 2, ok: true },
  { id: 3, ok: true },
];
console.log(users.find((u) => u.ok).id, users.findLast((u) => u.ok).id, users.findIndex((u) => u.id > 5), users.find((u) => u.id > 5));
```

### Рівень 3. Дірки, посилання й обхід

**23.** Що виведе код?

```js
const a = [1, , 3];
console.log(a.map((x) => x * 2), a.indexOf(undefined), a.includes(undefined), Object.keys(a));
```

**24.** Скільки разів виконається кожен колбек?

```js
const a = [, "a", , "b"];
let forEachCalls = 0;
let ofCalls = 0;
a.forEach(() => forEachCalls++);
for (const x of a) ofCalls++;
console.log(forEachCalls, ofCalls, [...a].length, a.filter(() => true).length);
```

**25.** Що виведе код?

```js
const grid = new Array(3).fill([]);
grid[0].push(1);
console.log(grid);
const grid2 = Array.from({ length: 3 }, () => []);
grid2[0].push(1);
console.log(grid2);
```

**26.** Що виведе код?

```js
const a = [1, 2, 3];
delete a[1];
console.log(a.length, a, 1 in a);
a.splice(1, 1);
console.log(a.length, a);
```

**27.** Що виведе код?

```js
const a = [1, 2, 3];
a.forEach((x, i) => {
  if (i === 0) {
    a.push(4);
    a[1] = 20;
  }
  console.log(x);
});
console.log(a.length);
```

**28.** Що виведе код?

```js
const a = [{ n: 1 }, { n: 2 }];
const b = [...a];
const c = structuredClone(a);
b[0].n = 100;
b.push({ n: 3 });
console.log(a, c[0].n);
```

**29.** Що виведе код?

```js
Array.prototype.extra = function () {};
const a = ["x", "y"];
a.label = "L";
const keys = [];
for (const k in a) keys.push(k);
console.log(keys);
delete Array.prototype.extra;
```

**30.** Що виведе код?

```js
console.log([3, undefined, 1, , 2].sort());
console.log([3, undefined, 1, , 2].toSorted());
```

**31.** Що виведе код?

```js
class List extends Array {
  sum() {
    return this.reduce((a, b) => a + b, 0);
  }
}
const l = List.of(1, 2, 3);
console.log(l.map((x) => x * 2).sum(), l.filter((x) => x > 1) instanceof List, l.toReversed() instanceof List, l.length);
```

**32.** Що виведе код?

```js
const s = "a👍🏽";
console.log(s.length, s.split("").length, Array.from(s).length, [...s]);
```

**33.** Що виведе код?

```js
console.log([1, 2] === [1, 2], [1, 2] == "1,2", [0] == false, [] == false);
```

**34.** Що виведе код?

```js
const order = [];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
[20, 5].forEach(async (ms) => {
  await wait(ms);
  order.push(ms);
});
order.push("sync");
await wait(40);
for (const ms of [20, 5]) {
  await wait(ms);
  order.push(ms);
}
console.log(order);
```

### Рівень 4. Питання

**35.** Чому `shift()` на масиві коштує O(n), а `pop()` — O(1)? Що використовувати для черги з мільйоном операцій?

**36.** Чим дірка в масиві відрізняється від елемента `undefined` і чому дірок варто уникати?

**37.** Що таке «вид елементів» (elements kind) у V8 і як він впливає на код?

**38.** Коли вибирати мутуючі методи (`sort`, `splice`, `push`), а коли копіюючі (`toSorted`, `toSpliced`, spread)?

**39.** Яким вимогам має відповідати компаратор для `sort` і що буде, якщо їх порушити?

**40.** Коли замість масиву варто взяти `Set`, `Map` чи типізований масив?

### Рівень 5. Практика

**41.** Напишіть `chunk(arr, size)`, що ділить масив на частини довжини `size` (остання може бути коротшою). Для `size < 1` кидайте `RangeError`. Виведіть результат для `[1..7]` з розміром 3, для порожнього масиву й помилку для `size = 0`.

**42.** Напишіть `zip(...arrays)`, що повертає масив кортежів довжини найкоротшого масиву: `zip([1, 2, 3], ["a", "b"])` → `[[1, "a"], [2, "b"]]`. Без аргументів — порожній масив.

**43.** Напишіть `uniqueBy(arr, keyFn)`, що прибирає дублікати за ключем і зберігає **перше** входження та вихідний порядок. Складність — O(n).

**44.** Напишіть немутуючу `rotate(arr, k)`: додатне `k` зсуває елементи праворуч, від'ємне — ліворуч, `k` може бути більшим за довжину. Оригінал не змінюється.

**45.** Напишіть `range(start, end, step = 1)` як у Python: `end` не включається, крок може бути від'ємним, `step = 0` — `RangeError`.

**46.** Напишіть `partition(arr, predicate)`, що за один прохід повертає `[passed, failed]`.

**47.** Напишіть `flattenDeep(arr)` без `flat` і без рекурсії (через явний стек), що зберігає порядок елементів і пропускає дірки.

**48.** Напишіть `insertSorted(sorted, value)`, що повертає **новий** відсортований масив зі вставленим значенням. Позицію шукайте бінарним пошуком (рівні значення вставляйте після наявних).

**49.** Напишіть немутуючу `moveItem(arr, from, to)`, яка переносить елемент з позиції `from` на позицію `to` (підтримує від'ємні індекси) і кидає `RangeError` для індексів поза межами.

**50.** Напишіть `sortBy(arr, ...keys)`, де кожен ключ — рядок з назвою поля, а префікс `-` означає спадання. Масив не змінюється, рядки порівнюються через `localeCompare`, числа — відніманням.

### Рівень 6. Глибше

**51.** Поясніть, чому збільшення ємності на 1000 комірок не дає амортизованого O(1).

**52.** Скільки разів `push` перевиділить блок для 1000 вставок за подвоєння з ємності 1? Порахуйте кодом.

```js
let capacity = 1,
  moves = 0,
  resizes = 0;
for (let length = 0; length < 1000; length++)
  if (length === capacity) {
    moves += length;
    capacity *= 2;
    resizes++;
  }
console.log(resizes, moves, capacity);
```

**53.** Напишіть `specFilter`, що пропускає дірки й читає `length` один раз.

```js
const specFilter = (source, predicate) => {
  const out = [];
  const length = source.length;
  for (let i = 0; i < length; i++) if (i in source && predicate(source[i], i, source)) out.push(source[i]);
  return out;
};
const list = [1, , undefined, 4];
console.log(
  specFilter(list, () => true),
  list.filter(() => true).length,
);
```

**54.** Чи стабільне сортування, якщо у злитті написати `< 0` замість `<= 0`?

```js
const merge = (l, r, ok) => {
  const out = [];
  while (l.length && r.length) out.push(ok(l[0].k - r[0].k) ? l.shift() : r.shift());
  return [...out, ...l, ...r];
};
const L = () => [{ k: 1, s: "left" }],
  R = () => [{ k: 1, s: "right" }];
console.log(
  merge(L(), R(), (d) => d <= 0).map((x) => x.s),
  merge(L(), R(), (d) => d < 0).map((x) => x.s),
);
```

**55.** Відсортуйте об'єкти за важким ключем, обчисливши його один раз на елемент.

```js
let calls = 0;
const slowKey = (word) => (calls++, [...word].reduce((sum, c) => sum + c.codePointAt(0), 0));
const words = ["pear", "fig", "apple", "kiwi", "plum", "date"];
const sorted = words
  .map((word) => [slowKey(word), word])
  .sort((a, b) => a[0] - b[0])
  .map(([, word]) => word);
console.log(sorted, calls);
```

**56.** Вставте число у впорядкований масив, не сортуючи заново.

```js
const insertSorted = (list, x) => {
  let lo = 0,
    hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (list[mid] <= x) lo = mid + 1;
    else hi = mid;
  }
  list.splice(lo, 0, x);
  return list;
};
console.log(insertSorted([1, 3, 3, 9], 3), insertSorted([], 1), insertSorted([1], 0));
```

**57.** Поверніть квадратну таблицю на 90° за годинниковою стрілкою.

```js
const rotate = (rows) => rows[0].map((_, x) => rows.map((row) => row[x]).reverse());
console.log(
  rotate([
    [1, 2, 3],
    [4, 5, 6],
  ]),
);
```

**58.** Обійдіть таблицю спіраллю.

```js
const spiral = (rows) => {
  const m = rows.map((r) => [...r]);
  const out = [];
  while (m.length) {
    out.push(...m.shift());
    for (const r of m) if (r.length) out.push(r.pop());
    if (m.length) out.push(...m.pop().reverse());
    for (let i = m.length - 1; i >= 0; i--) if (m[i].length) out.push(m[i].shift());
  }
  return out;
};
console.log(
  spiral([
    [1, 2, 3],
    [4, 5, 6],
    [7, 8, 9],
  ]).join(" "),
);
```

**59.** Наступна перестановка за абеткою — на місці.

```js
const next = (a) => {
  let i = a.length - 2;
  while (i >= 0 && a[i] >= a[i + 1]) i--;
  if (i >= 0) {
    let j = a.length - 1;
    while (a[j] <= a[i]) j--;
    [a[i], a[j]] = [a[j], a[i]];
  }
  return [...a.slice(0, i + 1), ...a.slice(i + 1).reverse()];
};
console.log(next([1, 2, 3]).join(""), next([1, 3, 2]).join(""), next([3, 2, 1]).join(""));
```

**60.** Знайдіть пропущене число серед `0…n` за O(1) пам'яті.

```js
const missing = (list) => list.reduce((acc, x, i) => acc ^ x ^ i, list.length);
console.log(missing([3, 0, 1]), missing([0, 1, 2]));
```

**61.** Чому `Math.max(...list)` небезпечний для даних із бази?

**62.** Що виведе код?

```js
console.log([1, null, undefined, [2, 3]].toLocaleString("en-US"));
```

### Відповіді

1. `▶ 6 [ 1, 2, 3, <2 empty items>, 6 ] false`

2. `▶ 3 1 1 1`

3. `▶ object true true false`

4. Результат:

   ```text
   ▶ [ 1, 2 ]
   ▶ [ 1, 2, <2 empty items> ] undefined false
   ```

5. `▶ z undefined undefined undefined`

6. Результат:

   ```text
   ▶ 3 4 3 0 [ 1, 2 ]
   ▶ undefined undefined 0
   ```

7. `▶ [ 2, 3 ] [ 2, 3, 4 ] [ 1, 5 ]`

8. Результат:

   ```text
   ▶ 1---2
   ▶ 1,2,3 "" 1
   ```

9. `▶ 3 [ '0', '2', 'extra' ] [ 'a', <1 empty item>, 'c', extra: true ]`

10. `▶ 1 10 [ 4, 5 ] null`

11. Результат:

   ```text
   ▶ [ 1, 10, 100, 9 ]
   ▶ [ 100, 10, 9, 1 ]
   ▶ [ 'C', 'a', 'b' ]
   ```

12. Результат:

   ```text
   ▶ true [ 1, 2, 3 ]
   ▶ false [ 1, 2, 3 ] [ 3, 2, 1 ]
   ```

13. Результат:

   ```text
   ▶ 10
   ▶ [ 1, 2, 3 ]
   ▶ empty
   💥 TypeError: Reduce of empty array with no initial value
   ```

14. `▶ -1 true 2 true false`

15. Результат:

   ```text
   ▶ [ 1, [ 2 ], 3 ]
   ▶ [ 1, 2, 3, [ 4 ] ]
   ▶ [ [ 1 ], [ 3 ] ]
   ```

16. Результат:

   ```text
   ▶ [ 3, 1, 9 ] [ 1, 2 ] [ 3, 1, 2 ]
   ▶ RangeError
   ```

17. Результат:

   ```text
   ▶ [ 4 ] [ 1, 2, 3, 'x', 'y', 5 ]
   ▶ [ 2, 3, 'x', 'y', 5 ] [ 1 ]
   ```

18. `▶ false true false true`

19. Результат:

   ```text
   ▶ [ 1, NaN, NaN ]
   ▶ [ 1, 2, 3 ]
   ```

20. Результат:

   ```text
   ▶ [ 1, 2, 3, [ 4 ] ]
   ▶ [ 1, 'x' ]
   ```

21. `▶ [ 'dog', 'cat' ] [ 'Rex', 'Ace' ] null`

22. `▶ 2 3 -1 undefined`

23. `▶ [ 2, <1 empty item>, 6 ] -1 true [ '0', '2' ]`

24. `▶ 2 4 4 2`

25. Результат:

   ```text
   ▶ [ [ 1 ], [ 1 ], [ 1 ] ]
   ▶ [ [ 1 ], [], [] ]
   ```

26. Результат:

   ```text
   ▶ 3 [ 1, <1 empty item>, 3 ] false
   ▶ 2 [ 1, 3 ]
   ```

27. Результат:

   ```text
   ▶ 1
   ▶ 20
   ▶ 3
   ▶ 4
   ```

28. `▶ [ { n: 100 }, { n: 2 } ] 1`

29. `▶ [ '0', '1', 'label', 'extra' ]`

30. Результат:

   ```text
   ▶ [ 1, 2, 3, undefined, <1 empty item> ]
   ▶ [ 1, 2, 3, undefined, undefined ]
   ```

31. `▶ 12 true false 3`

32. `▶ 5 5 3 [ 'a', '👍', '🏽' ]`

33. `▶ false true true true`

34. `▶ [ 'sync', 5, 20, 20, 5 ]`

35. Масив зберігає елементи в суцільному буфері, а позиція елемента — його індекс. `pop()` лише зменшує `length` і читає останню комірку. `shift()` мусить вилучити першу комірку й зсунути всі решту на одну позицію ліворуч, щоб індекси знову починалися з `0`: це n переміщень. Цикл з `shift()` по черзі з n елементів коштує O(n²). Для черги тримають індекс голови (`head++` замість `shift`, з періодичним стисканням), кільцевий буфер або зв'язний список — усі дають O(1) на операцію (див. Queue.md). V8 інколи оптимізує `shift` для невеликих масивів, переносячи початок буфера, але покладатися на це не можна.

36. `undefined` — це значення, що зберігається в комірці: `i in arr` дає `true`, індекс є в `Object.keys`. Дірка — відсутність властивості з цим індексом: `i in arr` дає `false`, а читання повертає `undefined` лише тому, що властивості немає (рушій ще й мусить перевірити прототип). Методи ставляться до дірок непослідовно: `forEach`, `map`, `filter`, `reduce`, `indexOf` їх пропускають, `for...of`, spread, `includes`, `find` бачать як `undefined`, `join` дає порожній рядок, `sort` переносить у кінець. Крім того, масив з діркою назавжди переходить у повільніший вид `HOLEY` у V8. Тому масиви створюють через `Array.from({ length: n }, fn)` або `fill`, а видаляють через `splice`/`filter`, а не `delete`.

37. V8 запам'ятовує, що лежить у масиві, і обирає представлення: `PACKED_SMI` (малі цілі), `PACKED_DOUBLE` (числа в окремому буфері без упаковки), `PACKED_ELEMENTS` (будь-які посилання), їхні `HOLEY`-варіанти й `DICTIONARY` (хеш-таблиця для дуже розріджених масивів). Переходи йдуть лише до загальнішого виду: один рядок у масиві чисел або одна дірка роблять масив повільнішим назавжди, навіть після видалення цього елемента. Чим конкретніший вид, тим менше перевірок у кожній операції й тим краще працюють inline-кеші. Практичні правила: однорідні значення, без дірок, ріст через `push`, `Array.from` замість `new Array(n)`, великі числові дані — у `TypedArray`.

38. Копіюючі методи потрібні, коли масив належить комусь іншому або важлива його незмінність: стан React чи Redux (зміна на місці не змінить посилання, тож рендер не відбудеться), аргументи функції (виклик не повинен псувати дані того, хто викликав), спільні кеші, значення за замовчуванням. Мутуючі методи підходять для локальних масивів, які функція сама створила, і для гарячих циклів: вони не виділяють пам'ять під копію. Правило: не змінюйте те, чого не створювали. У сучасному коді `toSorted`, `toReversed`, `toSpliced` і `with` замінюють прийом «скопіювати, потім змінити».

39. Компаратор `(a, b)` повертає число: від'ємне, якщо `a` має йти раніше, додатне — якщо пізніше, `0` — якщо елементи рівні за ключем. Він має бути послідовним (той самий результат для тієї самої пари), антисиметричним (`cmp(a, b)` і `cmp(b, a)` протилежних знаків) і транзитивним. Якщо порушити ці вимоги (повернути `boolean`, випадкове число, `a > b`, порівнювати різнотипні значення через `-`, що дає `NaN`), специфікація не визначає порядок: результат залежить від алгоритму й розміру масиву. Без компаратора елементи порівнюються як рядки, тому числа сортуються неправильно. Сортування стабільне, тож рівні елементи зберігають вихідний порядок, і для кількох ключів зручно писати `a.x - b.x || a.y - b.y`.

40. Масив — для впорядкованої послідовності з доступом за позицією і проходом по всіх елементах. `Set` — коли потрібна унікальність і часті перевірки належності: `has` в середньому O(1) проти O(n) в `includes`. `Map` — коли елементи шукають за ключем (id → об'єкт): `get` O(1) замість `find` за O(n), і ключі можуть бути будь-якого типу. Типізований масив (`Float64Array`, `Uint8Array`) — для великих числових даних фіксованого типу: компактна пам'ять, немає упаковки чисел, обмін із WebGL, WebAssembly, файлами й мережею. Частий прийом — зберігати впорядкований масив і поруч індекс `Map` для швидкого пошуку.

41. Один з розв'язків:

   ```js
   function chunk(arr, size) {
     if (!Number.isInteger(size) || size < 1) throw new RangeError("size must be a positive integer");
     return Array.from({ length: Math.ceil(arr.length / size) }, (_, i) => arr.slice(i * size, i * size + size));
   }

   console.log(chunk([1, 2, 3, 4, 5, 6, 7], 3));
   console.log(chunk([], 2));
   try {
     chunk([1], 0);
   } catch (e) {
     console.log(e.name, e.message);
   }
   ```

   Перевірка:

   ```text
   ▶ [ [ 1, 2, 3 ], [ 4, 5, 6 ], [ 7 ] ]
   ▶ []
   ▶ RangeError size must be a positive integer
   ```

42. Один з розв'язків:

   ```js
   function zip(...arrays) {
     if (arrays.length === 0) return [];
     const length = Math.min(...arrays.map((a) => a.length));
     return Array.from({ length }, (_, i) => arrays.map((a) => a[i]));
   }

   console.log(zip([1, 2, 3], ["a", "b"]));
   console.log(zip([1, 2], [3, 4], [5, 6]));
   console.log(zip());
   ```

   Перевірка:

   ```text
   ▶ [ [ 1, 'a' ], [ 2, 'b' ] ]
   ▶ [ [ 1, 3, 5 ], [ 2, 4, 6 ] ]
   ▶ []
   ```

43. Один з розв'язків:

   ```js
   function uniqueBy(arr, keyFn) {
     const seen = new Set();
     return arr.filter((item) => {
       const key = keyFn(item);
       if (seen.has(key)) return false;
       seen.add(key);
       return true;
     });
   }

   const users = [
     { id: 2, name: "Bob" },
     { id: 1, name: "Ann" },
     { id: 2, name: "Bobby" },
     { id: 3, name: "Cid" },
     { id: 1, name: "Anna" },
   ];
   console.log(uniqueBy(users, (u) => u.id).map((u) => u.name));
   console.log(uniqueBy([1, "1", 1, NaN, NaN], (x) => x));
   ```

   Перевірка:

   ```text
   ▶ [ 'Bob', 'Ann', 'Cid' ]
   ▶ [ 1, '1', NaN ]
   ```

44. Один з розв'язків:

   ```js
   function rotate(arr, k) {
     const n = arr.length;
     if (n === 0) return [];
     const shift = ((k % n) + n) % n;
     return [...arr.slice(n - shift), ...arr.slice(0, n - shift)];
   }

   const data = [1, 2, 3, 4, 5];
   console.log(rotate(data, 2), rotate(data, -1), rotate(data, 12), rotate([], 3), data);
   ```

   Перевірка:

   ```text
   ▶ [ 4, 5, 1, 2, 3 ] [ 2, 3, 4, 5, 1 ] [ 4, 5, 1, 2, 3 ] [] [ 1, 2, 3, 4, 5 ]
   ```

45. Один з розв'язків:

   ```js
   function range(start, end, step = 1) {
     if (step === 0) throw new RangeError("step must not be 0");
     const length = Math.max(0, Math.ceil((end - start) / step));
     return Array.from({ length }, (_, i) => start + i * step);
   }

   console.log(range(0, 5), range(1, 10, 3), range(5, 0, -2), range(3, 3), range(0, 1, 0.25));
   try {
     range(0, 1, 0);
   } catch (e) {
     console.log(e.name);
   }
   ```

   Перевірка:

   ```text
   ▶ [ 0, 1, 2, 3, 4 ] [ 1, 4, 7 ] [ 5, 3, 1 ] [] [ 0, 0.25, 0.5, 0.75 ]
   ▶ RangeError
   ```

46. Один з розв'язків:

   ```js
   function partition(arr, predicate) {
     const passed = [];
     const failed = [];
     arr.forEach((item, i) => (predicate(item, i) ? passed : failed).push(item));
     return [passed, failed];
   }

   const [even, odd] = partition([1, 2, 3, 4, 5, 6], (n) => n % 2 === 0);
   console.log(even, odd);
   console.log(partition([], Boolean));
   ```

   Перевірка:

   ```text
   ▶ [ 2, 4, 6 ] [ 1, 3, 5 ]
   ▶ [ [], [] ]
   ```

47. Один з розв'язків:

   ```js
   function flattenDeep(arr) {
     const stack = [[arr, 0]];
     const result = [];
     while (stack.length) {
       const top = stack.at(-1);
       const [source, index] = top;
       if (index >= source.length) {
         stack.pop();
         continue;
       }
       top[1]++;
       if (!(index in source)) continue;
       const value = source[index];
       if (Array.isArray(value)) stack.push([value, 0]);
       else result.push(value);
     }
     return result;
   }

   console.log(flattenDeep([1, [2, [3, [4, , 5]]], [], 6]));
   const deep = [];
   let cur = deep;
   for (let i = 0; i < 100000; i++) {
     const next = [];
     cur.push(i, next);
     cur = next;
   }
   console.log(flattenDeep(deep).length);
   ```

   Перевірка:

   ```text
   ▶ [ 1, 2, 3, 4, 5, 6 ]
   ▶ 100000
   ```

48. Один з розв'язків:

   ```js
   function insertSorted(sorted, value) {
     let lo = 0;
     let hi = sorted.length;
     while (lo < hi) {
       const mid = (lo + hi) >>> 1;
       if (sorted[mid] <= value) lo = mid + 1;
       else hi = mid;
     }
     return sorted.toSpliced(lo, 0, value);
   }

   const s = [1, 3, 3, 7];
   console.log(insertSorted(s, 3), insertSorted(s, 0), insertSorted(s, 10), insertSorted([], 5), s);
   ```

   Перевірка:

   ```text
   ▶ [ 1, 3, 3, 3, 7 ] [ 0, 1, 3, 3, 7 ] [ 1, 3, 3, 7, 10 ] [ 5 ] [ 1, 3, 3, 7 ]
   ```

49. Один з розв'язків:

   ```js
   function moveItem(arr, from, to) {
     const n = arr.length;
     const f = from < 0 ? n + from : from;
     const t = to < 0 ? n + to : to;
     if (f < 0 || f >= n || t < 0 || t >= n) throw new RangeError("index out of range");
     const item = arr[f];
     return arr.toSpliced(f, 1).toSpliced(t, 0, item);
   }

   const tasks = ["a", "b", "c", "d"];
   console.log(moveItem(tasks, 0, 2), moveItem(tasks, -1, 0), moveItem(tasks, 1, 1), tasks);
   try {
     moveItem(tasks, 4, 0);
   } catch (e) {
     console.log(e.name);
   }
   ```

   Перевірка:

   ```text
   ▶ [ 'b', 'c', 'a', 'd' ] [ 'd', 'a', 'b', 'c' ] [ 'a', 'b', 'c', 'd' ] [ 'a', 'b', 'c', 'd' ]
   ▶ RangeError
   ```

50. Один з розв'язків:

   ```js
   function sortBy(arr, ...keys) {
     const rules = keys.map((k) => (k.startsWith("-") ? { field: k.slice(1), dir: -1 } : { field: k, dir: 1 }));
     const compare = (a, b) => (typeof a === "string" && typeof b === "string" ? a.localeCompare(b) : a - b);
     return arr.toSorted((x, y) => {
       for (const { field, dir } of rules) {
         const c = compare(x[field], y[field]);
         if (c !== 0) return c * dir;
       }
       return 0;
     });
   }

   const staff = [
     { name: "Ola", dept: "ops", salary: 30 },
     { name: "Ivan", dept: "dev", salary: 40 },
     { name: "Anna", dept: "dev", salary: 40 },
     { name: "Petro", dept: "ops", salary: 50 },
   ];
   console.log(sortBy(staff, "dept", "-salary", "name").map((p) => p.name));
   console.log(sortBy(staff, "-salary").map((p) => p.name));
   console.log(staff[0].name);
   ```

   Перевірка:

   ```text
   ▶ [ 'Anna', 'Ivan', 'Petro', 'Ola' ]
   ▶ [ 'Petro', 'Ivan', 'Anna', 'Ola' ]
   ▶ Ola
   ```

51. Копіювань буде `n / 1000`, кожне в середньому переносить `n / 2` елементів. Разом `n² / 2000`, тобто на одну вставку припадає `n / 2000` — число, що росте разом з `n`. Множник, на відміну від доданка, робить копіювання дедалі рідшими.

52. `▶ 10 1023 1024`

   Десять перевиділень і 1023 копіювання: приблизно одне на елемент.

53. `▶ [ 1, undefined, 4 ] 3`

54. `▶ [ 'left', 'right' ] [ 'right', 'left' ]`

   За `< 0` рівний елемент справа вийде першим: порядок рівних змінився.

55. `▶ [ 'fig', 'date', 'pear', 'kiwi', 'plum', 'apple' ] 6`

   Прийом «загорнути — відсортувати — розгорнути». У звичайному компараторі ключ рахували б двічі на кожне порівняння.

56. `▶ [ 1, 3, 3, 3, 9 ] [ 1 ] [ 0, 1 ]`

   Пошук O(log n), зсув O(n). Порівняння з `<=` ставить нове після рівних.

57. `▶ [ [ 4, 1 ], [ 5, 2 ], [ 6, 3 ] ]`

58. `▶ 1 2 3 6 9 8 7 4 5`

59. `▶ 132 213 123`

   Знаходимо справа перший спад, міняємо з найменшим більшим і розвертаємо хвіст: він спадав, стане зростати.

60. `▶ 2 3`

   Кожне наявне число трапиться двічі й знищиться: `x ^ x = 0`.

61. Кожен елемент стає аргументом і лягає у стек викликів. На великому масиві буде `RangeError`, причому поріг залежить від рушія й глибини стека. Безпечно — `reduce` або цикл.

62. `▶ 1,,,2,3`

   `null` і `undefined` стають порожніми рядками, вкладений масив — своїм `toLocaleString`.
