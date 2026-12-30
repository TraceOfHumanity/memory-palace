# Змінні: var, let і const

Коробка з наліпкою — звична картина змінної, і вона ж псує розуміння. Змінна в JavaScript — не коробка, а **наліпка**: ім'я, прив'язане до значення. Наліпку можна переклеїти (`let`), можна приклеїти намертво (`const`), а на одній речі може висіти кілька наліпок одразу. З цього випливає майже все: чому `const`-масив змінюється, чому копія об'єкта не є копією і чому цикл із `var` друкує трійки.

Пов'язані нотатки: [[02 Області видимості|Області видимості]], [[03 Контекст виконання і hoisting|Контекст виконання і hoisting]], [closures.md](../closures.md), [Object.md](../data-structures/Object/Object.md).

Приклади — файли CommonJS у Node.js **без** strict mode, якщо не сказано інше.

---

## 1. Прив'язка: ім'я → значення

Зв'язок імені зі значенням звуть **прив'язкою** (*binding*). У її житті три події:

| Подія | Що відбувається | `let count = 1; count = 2;` |
|---|---|---|
| **Оголошення** | ім'я з'являється в області видимості | вхід у блок |
| **Ініціалізація** | ім'я вперше дістає значення | `let count = 1` |
| **Присвоєння** | ім'я перев'язують на інше значення | `count = 2` |

`var`, `let` і `const` різняться саме тим, **коли** стається кожна подія й чи дозволена третя.

| | `var` | `let` | `const` |
|---|---|---|---|
| Живе в межах | функції | блоку `{}` | блоку `{}` |
| До рядка оголошення | `undefined` | помилка (TDZ) | помилка (TDZ) |
| Оголосити вдруге | можна | `SyntaxError` | `SyntaxError` |
| Присвоїти знову | можна | можна | `TypeError` |
| Без значення | `undefined` | `undefined` | `SyntaxError` |
| Стає властивістю `globalThis` у `<script>` | так | ні | ні |
| Нова прив'язка на кожен оберт циклу | ні | так | так (`for…of`, `for…in`) |

**Правило на щодень:** `const` завжди; `let`, якщо справді переприсвоюєте; `var` — лише читати в чужому коді.

## 2. `var`: межа — функція

```js
function demo() {
  console.log(message);
  if (true) {
    var message = 'inside if';
  }
  for (var i = 0; i < 3; i++) {}
  var message;
  console.log(message, i);
}
demo();
```

```
undefined
inside if 3
```

Чотири особливості в одному прикладі: до оголошення — `undefined`; блок `if` не втримав; лічильник пережив цикл; повторне `var message;` без значення нічого не стерло.

Чому від `var` відмовилися? Він **мовчить** там, де мала б бути помилка: описка в повторному оголошенні, читання зарано, витік із блока.

## 3. `let` і `const`: межа — блок

```js
let price = 100;
{
  let price = 5;
  console.log(price);
}
console.log(price);

try {
  console.log(total);
} catch (error) {
  console.log(error.name, '-', error.message);
}
const total = 1;

try {
  total = 2;
} catch (error) {
  console.log(error.name, '-', error.message);
}
```

```
5
100
ReferenceError - Cannot access 'total' before initialization
TypeError - Assignment to constant variable.
```

Відтинок від початку блоку до рядка оголошення — **часова мертва зона** (*TDZ*): ім'я вже є, значення ще немає. Подробиці — у нотатці [[03 Контекст виконання і hoisting|Контекст виконання і hoisting]].

Повторне `let` помічають ще під час розбору, тому не виконається **жоден** рядок файла:

```js
const check = (code) => {
  try {
    new Function(code);
    return 'ok';
  } catch (error) {
    return `${error.name}: ${error.message}`;
  }
};
console.log(check('let a = 1; let a = 2;'));
console.log(check('let a = 1; var a = 2;'));
console.log(check('const a;'));
console.log(check('(a) => { let a; }'));
console.log(check('(a) => { var a; }'));
console.log(check('if (true) let a = 1;'));
```

```
SyntaxError: Identifier 'a' has already been declared
SyntaxError: Identifier 'a' has already been declared
SyntaxError: Missing initializer in const declaration
SyntaxError: Identifier 'a' has already been declared
ok
SyntaxError: Lexical declaration cannot appear in a single-statement context
```

## 4. `const` фіксує прив'язку, а не значення

```js
const user = { name: 'Ann', tags: ['new'] };
user.name = 'Bob';
user.tags.push('vip');
console.log(user);

try {
  user = {};
} catch (error) {
  console.log(error.message);
}

const frozen = Object.freeze({ name: 'Ann', tags: ['new'] });
frozen.name = 'Bob';
frozen.tags.push('vip');
console.log(frozen);
```

```
{ name: 'Bob', tags: [ 'new', 'vip' ] }
Assignment to constant variable.
{ name: 'Ann', tags: [ 'new', 'vip' ] }
```

Наліпка приклеєна намертво, але річ під нею живе своїм життям. Незмінність **вмісту** дає `Object.freeze` — і лише на один рівень: масив усередині змінився. У strict mode запис у заморожений об'єкт кидає `TypeError`, без нього — мовчки ігнорується.

То навіщо `const`? Він каже читачеві: «далі це ім'я завжди означає **те саме**». Менше стежити — менше помилок.

## 5. Цикли

```js
const withVar = [];
for (var i = 0; i < 3; i++) withVar.push(() => i);
const withLet = [];
for (let j = 0; j < 3; j++) withLet.push(() => j);
const withConst = [];
for (const item of ['a', 'b']) withConst.push(() => item);
const call = (fns) => fns.map((f) => f());
console.log(call(withVar), call(withLet), call(withConst));

const seen = [];
try {
  for (const k = 0; k < 3; k++) seen.push(k);
} catch (error) {
  console.log(seen, error.message);
}

const tricky = [];
for (let n = 0; n < 3; n++) {
  tricky.push(() => n);
  n++;
}
console.log(call(tricky));
```

```
[ 3, 3, 3 ] [ 0, 1, 2 ] [ 'a', 'b' ]
[ 0 ] Assignment to constant variable.
[ 1, 3 ]
```

- `var` — **одна** прив'язка на весь цикл; коли функції викликали, у ній уже 3.
- `let` — **нова прив'язка на кожен оберт**: значення копіюється в наступну, і вже там виконується `j++`.
- `const` у звичайному `for` доходить лише до першого `k++`. У `for…of` і `for…in` лічильника немає, тож `const` доречний.
- Останній рядок доводить копіювання: зміна `n` у тілі видна функції цього ж оберту.

Усе про самі цикли — у курсі [[Цикли у JavaScript — зміст]].

## 6. Копіюється значення чи посилання?

Присвоєння **завжди** копіює те, що лежить за ім'ям. Для примітива це саме значення, для об'єкта — **посилання** на нього.

```js
let a = 1;
let b = a;
b = 2;
console.log(a, b);

const first = { n: 1 };
const second = first;
second.n = 2;
console.log(first.n, first === second);

const change = (object, number) => {
  object.n = 100;
  object = { n: 0 };
  number = 0;
  return object.n;
};
const count = 7;
console.log(change(first, count), first.n, count);
```

```
1 2
2 true
0 100 7
```

У функцію теж іде **копія наліпки**: можна змінити спільний об'єкт (`object.n = 100`), але переклеїти чужу наліпку (`object = …`) неможливо.

Потрібна справжня копія: `{ ...first }` — один рівень, `structuredClone(first)` — уся глибина (без функцій).

## 7. Деструктуризація

```js
const { name, address: { city = 'Kyiv' } = {}, ...rest } = { name: 'Ann', age: 30, admin: false };
console.log(name, city, rest);

let x = 1;
let y = 2;
[x, y] = [y, x];
({ x, extra: y = 9 } = { x: 5 });
console.log(x, y);

const { missing = 'default', empty = 'default' } = { missing: undefined, empty: null };
console.log(missing, empty);
```

```
Ann Kyiv { age: 30, admin: false }
5 9
default null
```

- `address: { … }` — це шлях, а не змінна: `address` не оголошено.
- Значення за замовчуванням спрацьовує лише для `undefined`, не для `null`.
- Присвоєння в об'єктному вигляді беруть у дужки: рядок із `{` на початку — блок.
- Рядок перед `[` мусить закінчуватися крапкою з комою, інакше квадратні дужки «приклеяться» до нього.

## 8. Чотири різні «порожньо»

| Стан | Що бачимо | Чому |
|---|---|---|
| **Не оголошено** | `ReferenceError: x is not defined` | такого імені немає ніде |
| **TDZ** | `ReferenceError: Cannot access 'x' before initialization` | ім'я є, значення ще ні |
| **`undefined`** | `undefined` | значення не дали |
| **`null`** | `null` | хтось навмисно сказав «нічого» |

```js
console.log(typeof nowhere);
try {
  typeof later;
} catch (error) {
  console.log(error.name);
}
let later;
console.log(later, typeof null);

function leak() {
  oops = 5;
}
leak();
console.log(globalThis.oops, delete globalThis.oops);

function strict() {
  'use strict';
  oops = 5;
}
try {
  strict();
} catch (error) {
  console.log(error.message);
}
```

```
undefined
ReferenceError
undefined object
5 true
oops is not defined
```

Присвоєння неоголошеному імені без strict mode **створює глобальну змінну**: одна описка в назві — і маєте тиху помилку. Модулі, класи й `'use strict'` роблять її гучною.

## 9. Імена

- Можна: літери будь-якої мови, цифри (не першою), `_`, `$`. Регістр важливий.
- Не можна: зарезервовані слова (`class`, `return`, `new`). У модулях ще `await`; у strict — `let`, `static`, `yield`, `eval` і `arguments` як імена.
- Домовленості: `camelCase` для змінних і функцій, `PascalCase` для класів і компонентів, `UPPER_CASE` для сталих, відомих до запуску. Для справді прихованого поля є `#name`, а не `_name`.
- Ім'я відповідає на «**що це**»: `activeUsers`, а не `data2`; логічні — питанням: `isOpen`, `hasAccess`; одиниці — в імені: `timeoutMs`.

## 10. `using`: змінна, що прибирає за собою

Файл закрити, з'єднання повернути, таймер зняти — зазвичай пишуть `try/finally`. Оголошення `using` робить це саме, коли блок закінчився, хоч би й через помилку:

```js
const open = (name) => {
  console.log('open', name);
  return { name, [Symbol.dispose]: () => console.log('close', name) };
};
{
  using first = open('A');
  using second = open('B');
  console.log('work', first.name, second.name);
}
console.log('after block');
```

```
open A
open B
work A B
close B
close A
after block
```

Прибирають у **зворотному** порядку. Для асинхронного прибирання — `await using` і `Symbol.asyncDispose`. Прив'язка, як у `const`, незмінна. Можливість нова: перевіряйте підтримку браузерів або компілюйте TypeScript.

## 11. «Примітиви на стеку, об'єкти в купі» — чи так?

Це спрощення, а не правило мови. Стандарт не згадує ні стеку, ні купи. У V8 рядки лежать у купі, малі цілі зберігаються просто на місці посилання, а змінна, яку захопило замикання, теж живе в купі, бо має пережити функцію. Для розуміння **поведінки** досить двох фактів: примітиви незмінні, об'єкти доступні за посиланням.

## 12. Кілька способів думати

| Модель | Картина |
|---|---|
| **Наліпка** | присвоєння переклеює ім'я, а не змінює річ |
| **Стрілка** | кілька змінних можуть показувати на один об'єкт |
| **Обіцянка** | `const` — «більше не переклею» |
| **Аркуш на кожен оберт** | `let` у циклі бере новий, `var` пише на одному |

## 13. Ключовий приклад: знижка за статусом — трьома способами

```js
const withLet = (status) => {
  let discount = 0;
  if (status === 'gold') {
    discount = 20;
  } else if (status === 'silver') {
    discount = 10;
  }
  return discount;
};

const withReturn = (status) => {
  if (status === 'gold') return 20;
  if (status === 'silver') return 10;
  return 0;
};

const DISCOUNTS = new Map([['gold', 20], ['silver', 10]]);
const withTable = (status) => DISCOUNTS.get(status) ?? 0;

for (const f of [withLet, withReturn, withTable]) console.log(['gold', 'silver', 'none'].map(f));
```

```
[ 20, 10, 0 ]
[ 20, 10, 0 ]
[ 20, 10, 0 ]
```

**Спосіб 1 — `let` і присвоєння** ✓. Щоб знати значення, треба простежити всі гілки.

**Спосіб 2 — функція з `return`** ✓. Кожна гілка завершена, змінної немає.

**Спосіб 3 — таблиця** ✓. Правила стали **даними**: їх можна читати з налаштувань.

**Урок:** багато `let` — підказка, що код можна перетворити на **вираз**. Менше переклеювань — менше станів у голові.

## Передбачте

1. `const a = [1]; const b = a; b.push(2); console.log(a.length)`? 2. `let x = x;` — що станеться? 3. `for (var i = 0; i < 2; i++) setTimeout(() => console.log(i))`?

*Міркування:* 1 — 2: дві наліпки на одному масиві. 2 — `ReferenceError`: праворуч `x` ще в TDZ. 3 — двічі 2: прив'язка одна, а цикл скінчився раніше за таймери.

## Типові помилки

| Помилка | Правильно |
|---|---|
| «`const` робить об'єкт незмінним» | лише прив'язку; вміст — `Object.freeze` |
| `const copy = original` | `{ ...original }` або `structuredClone` |
| `for (const i = 0; …; i++)` | `let` |
| `count = 0` без оголошення | `let count = 0`, strict mode |
| «Функція змінить мою змінну» | змінить лише вміст переданого об'єкта |
| `let` «про всяк випадок» | `const`, доки не знадобиться |
| `const { a } = null` | `const { a } = value ?? {}` |

## Коротко

- Змінна — наліпка на значенні.
- `var` — функція, `undefined` зарано, повтор дозволено; `let` і `const` — блок, TDZ, повтор заборонено.
- `const` забороняє переклеїти, а не змінити.
- `let` у `for` дає нову прив'язку щооберту.
- Присвоєння копіює примітив або посилання.
- Типовий вибір — `const`.

---

## Задачі для закріплення

50 задач від простих до складних. Спершу дайте відповідь, потім запустіть. Де не сказано інше, код — файл CommonJS у Node.js 24 без strict mode.

### Рівень 1. Основи

**1.** Що надрукує?

```js
var a = 1;
var a = 2;
console.log(a);
```

**2.** Що надрукує?

```js
let n;
console.log(n);
```

**3.** Блок і `let`?

```js
let x = 1;
{ let x = 2; }
console.log(x);
```

**4.** Блок і `var`?

```js
var x = 1;
{ var x = 2; }
console.log(x);
```

**5.** Присвоєння в `const`?

```js
const a = 1;
try { a = 2; } catch (e) { console.log(e.message); }
```

**6.** `push` у `const`-масив?

```js
const a = [1];
a.push(2);
console.log(a);
```

**7.** Копія примітива?

```js
let a = 1;
let b = a;
a = 5;
console.log(b);
```

**8.** «Копія» об'єкта?

```js
const a = { n: 1 };
const b = a;
b.n = 5;
console.log(a.n);
```

**9.** `typeof` неоголошеного?

```js
console.log(typeof ghost);
```

**10.** Чи видно `i` після `for (let i …)`?

```js
for (let i = 0; i < 2; i++);
console.log(typeof i);
```

### Рівень 2. Деталі

**11.** Чи видно `i` після `for (var i …)`?

```js
for (var i = 0; i < 3; i++);
console.log(i);
```

**12.** `var` у гілці, що не виконалась?

```js
if (false) { var never = 1; }
console.log(never);
```

**13.** Читання `let` зарано?

```js
try { v; } catch (e) { console.log(e.message); }
let v = 1;
```

**14.** `typeof` у TDZ?

```js
try { typeof t; } catch (e) { console.log(e.name); }
let t;
```

**15.** `const` без значення?

```js
try { eval('const a;'); } catch (e) { console.log(e.message); }
```

**16.** Повторний `let`?

```js
try { eval('let a = 1; let a = 2;'); } catch (e) { console.log(e.name); }
```

**17.** Поміняйте місцями без третьої змінної.

```js
let [a, b] = [1, 2];
[a, b] = [b, a];
console.log(a, b);
```

**18.** Значення за замовчуванням і `null`?

```js
const { a = 1, b = 1 } = { a: null };
console.log(a, b);
```

**19.** Перейменуйте під час деструктуризації.

```js
const { id: userId } = { id: 7 };
console.log(userId, typeof id);
```

**20.** `const` у `for…in`?

```js
const keys = [];
for (const k in { a: 1, b: 2 }) keys.push(k);
console.log(keys);
```

### Рівень 3. Цикли й посилання

**21.** Замикання й `var`?

```js
const f = [];
for (var i = 0; i < 3; i++) f.push(() => i);
console.log(f.map((g) => g()));
```

**22.** Замикання й `let`?

```js
const f = [];
for (let i = 0; i < 3; i++) f.push(() => i);
console.log(f.map((g) => g()));
```

**23.** `const` у `while`?

```js
const f = [];
let i = 0;
while (i < 3) { const j = i; f.push(() => j); i++; }
console.log(f.map((g) => g()));
```

**24.** А якщо `let i` оголошено перед `while`?

```js
const f = [];
let i = 0;
while (i < 3) { f.push(() => i); i++; }
console.log(f.map((g) => g()));
```

**25.** Функція й об'єкт?

```js
const set = (o) => { o.n = 2; o = { n: 3 }; };
const a = { n: 1 };
set(a);
console.log(a.n);
```

**26.** Функція й число?

```js
const inc = (n) => { n++; };
let n = 1;
inc(n);
console.log(n);
```

**27.** Поверхнева копія?

```js
const a = { in: { n: 1 } };
const b = { ...a };
b.in.n = 2;
console.log(a.in.n);
```

**28.** `structuredClone`?

```js
const a = { in: { n: 1 } };
const b = structuredClone(a);
b.in.n = 2;
console.log(a.in.n);
```

**29.** `fill` з об'єктом?

```js
const rows = Array(2).fill([]);
rows[0].push('x');
console.log(rows);
```

**30.** `freeze` і вкладеність?

```js
const o = Object.freeze({ in: { n: 1 } });
o.in.n = 2;
console.log(o.in.n);
```

### Рівень 4. Пастки

**31.** Неоголошена змінна без strict?

```js
(function () { leaked = 5; })();
console.log(globalThis.leaked);
```

**32.** А в strict?

```js
(function () { 'use strict'; try { leaked = 5; } catch (e) { console.log(e.message); } })();
```

**33.** Ланцюжок присвоєнь?

```js
(function () { let a = b = 1; })();
console.log(typeof a, typeof b);
```

**34.** `const` і `+=` для рядка?

```js
const s = 'a';
try { s += 'b'; } catch (e) { console.log(e.name); }
```

**35.** `arguments` без strict?

```js
(function (a) { a = 2; console.log(arguments[0]); })(1);
```

**36.** А в strict?

```js
(function (a) { 'use strict'; a = 2; console.log(arguments[0]); })(1);
```

**37.** `delete` для `var`?

```js
var v = 1;
console.log(delete v, v);
```

**38.** Параметр і `var` з тим самим ім'ям?

```js
((a) => { var a; console.log(a); })(5);
```

**39.** Тернарний ланцюг без `let`.

```js
const grade = (n) => (n >= 90 ? 'A' : n >= 75 ? 'B' : 'C');
console.log([95, 80, 10].map(grade).join(''));
```

**40.** `using` і помилка?

```js
try { using r = { [Symbol.dispose]: () => console.log('closed') }; throw new Error('boom'); } catch (e) { console.log(e.message); }
```

### Рівень 5. Складніші

**41.** `deepFreeze(object)`.

```js
const deepFreeze = (o) => { Object.values(o).forEach((v) => { if (typeof v === 'object' && v !== null && !Object.isFrozen(v)) deepFreeze(v); }); return Object.freeze(o); };
const o = deepFreeze({ a: { b: [1] } });
try { o.a.b.push(2); } catch (e) { console.log(e.name); }
```

**42.** Виправте цикл із `var`, не чіпаючи `var`.

```js
const f = [];
for (var i = 0; i < 3; i++) ((j) => f.push(() => j))(i);
console.log(f.map((g) => g()));
```

**43.** `let` і функція, що читає пізніше?

```js
const read = () => value;
let value = 'ready';
console.log(read());
```

**44.** Що надрукує?

```js
let i = 'outer';
for (let i = 0; i < 1; i++) { let i = 'body'; console.log(i); }
console.log(i);
```

**45.** Чи змінюється рядок?

```js
const s = 'cat';
s[0] = 'b';
console.log(s);
```

**46.** Замініть 3-й елемент, не змінюючи масив.

```js
const a = [1, 2, 3];
const b = a.with(2, 9);
console.log(a, b);
```

**47.** Згорніть накопичення в `const`.

```js
const total = [5, 10].reduce((s, x) => s + x, 0);
console.log(total);
```

**48.** Навіщо `const`, якщо об'єкт усе одно змінюється?

**49.** Чому `let` на верхньому рівні `<script>` не видно як `window.x`?

**50.** Код із `var` переписують на `let` автоматичною заміною. Що може зламатися?

### Відповіді

1. `2` — `var` можна повторити
2. `undefined`
3. `1`
4. `2` — блок не межа для `var`
5. `Assignment to constant variable.`
6. `[ 1, 2 ]`
7. `1`
8. `5` — об'єкт один
9. `undefined`
10. `undefined`
11. `3`
12. `undefined` — оголошення діє, присвоєння — ні
13. `Cannot access 'v' before initialization`
14. `ReferenceError`
15. `Missing initializer in const declaration`
16. `SyntaxError`
17. `2 1`
18. `null 1` — лише `undefined` вмикає запасне
19. `7 undefined`
20. `[ 'a', 'b' ]`
21. `[ 3, 3, 3 ]`
22. `[ 0, 1, 2 ]`
23. `[ 0, 1, 2 ]`
24. `[ 3, 3, 3 ]` — прив'язка одна
25. `2`
26. `1`
27. `2` — вкладений об'єкт спільний
28. `1`
29. `[ [ 'x' ], [ 'x' ] ]` — обидва рядки — той самий масив
30. `2`
31. `5`
32. `leaked is not defined`
33. `undefined number` — `b` не оголошено, тож стала глобальною
34. `TypeError` — це присвоєння
35. `2` — у sloppy `arguments` зв'язано з параметрами
36. `1`
37. `false 1` — змінну видалити не можна
38. `5` — повтор без значення нічого не змінює
39. `ABC`
40. `closed; boom` — спершу прибрали, потім зловили
41. `TypeError` — `push` завжди кидає помилку на замороженому масиві
42. `[ 0, 1, 2 ]` — виклик функції дає нову прив'язку
43. `ready` — важливий час виклику
44. `body; outer` — три різні `i`
45. `cat` — примітиви незмінні
46. `[ 1, 2, 3 ] [ 1, 2, 9 ]`
47. `15`
48. Ім'я гарантовано вказує на той самий об'єкт: читачеві не треба шукати переприсвоєння.
49. Глобальні `let` і `const` живуть в окремому записі глобального оточення, а не у властивостях `window`.
50. Читання до оголошення стане `ReferenceError`; зникне доступ із-поза блоку; повторні оголошення дадуть `SyntaxError`; зникнуть властивості `window`.
