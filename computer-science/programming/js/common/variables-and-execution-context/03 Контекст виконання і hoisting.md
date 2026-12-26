# Контекст виконання і hoisting

Перед виставою актори проходять сцену: хто де стоїть, які є ролі. Реплік ще немає, але склад уже відомий. Рушій робить те саме: перш ніж виконати перший рядок функції, він **знайомиться з усіма іменами** в ній. Звідси «підняття» — жоден рядок нікуди не їде, просто імена відомі заздалегідь. А аркуш, на якому записано склад, місце дії та хто грає, зветься **контекстом виконання**.

Пов'язані нотатки: [[01 Змінні var, let і const|Змінні var, let і const]], [[02 Області видимості|Області видимості]], [this.md](../this.md), [asynchronous.md](../asynchronous/asynchronous.md), [цикл подій](../../performance/07.1-event-loop-and-async.md).

Приклади — файли CommonJS у Node.js **без** strict mode, якщо не сказано інше.

---

## 1. Три кроки до результату

1. **Розбір.** Увесь файл читають і перевіряють. Синтаксична помилка в останньому рядку — не виконається й перший.
2. **Створення контексту.** Рушій реєструє імена поточної функції або файла.
3. **Виконання.** Рядок за рядком: обчислення, присвоєння, виклики. Кожен виклик функції повторює кроки 2 і 3 для неї.

## 2. З чого складається контекст

| Частина | Відповідає на питання |
|---|---|
| **LexicalEnvironment** | де шукати `let`, `const`, `class` — змінюється на вході в кожен блок |
| **VariableEnvironment** | де живуть `var` — один на функцію |
| **`this`** | хто контекст виклику (у стрілки — немає, шукають зовні) |
| **Function** | яка функція виконується |
| **Realm** | чий набір `Array`, `Object`: у кожного `iframe` свій |

**Оточення** (*environment*) — це таблиця «ім'я → значення» плюс посилання на **зовнішнє** оточення. Ланцюг цих посилань і є ланцюжком областей видимості.

| Запис оточення | Для чого |
|---|---|
| декларативний | блоки, `catch`, `let`, `const` |
| функційний | виклик функції: ще й `this`, `super`, `new.target` |
| модульний | файл-модуль: ще й живі імпорти |
| об'єктний | `with`, об'єктна частина глобального |
| глобальний | об'єктний + декларативний разом |

Не плутайте: **область видимості** — частина **тексту**, одна назавжди; **контекст** — річ **часу виконання**, новий за кожного виклику.

## 3. Стек викликів

Активний контекст завжди один — верхній у стеку. Викликали функцію — поклали новий; вона завершилася — зняли.

```js
const depth = () => new Error().stack.split('\n').filter((line) => /at (first|second|third) /.test(line)).map((line) => line.trim().split(' ')[1]);
function third() {
  return depth();
}
function second() {
  return third();
}
function first() {
  return second();
}
console.log(first());

let calls = 0;
const endless = () => {
  calls++;
  endless();
};
try {
  endless();
} catch (error) {
  console.log(error.name, '-', error.message, calls > 1000);
}
```

```
[ 'third', 'second', 'first' ]
RangeError - Maximum call stack size exceeded true
```

Стек помилки — це **знімок стеку викликів**; читайте його згори: верхній рядок — де впало. Пам'ять під стек обмежена, тож рекурсія без виходу закінчується `RangeError`. Глибина залежить від розміру кадрів: зазвичай близько десяти тисяч.

Поки стек не порожній, цикл подій не візьме нічого: ні клацання, ні таймера. Тому довга синхронна функція «заморожує» сторінку.

## 4. Що саме роблять на вході у функцію

По порядку:

1. Створюють оточення, зв'язують `this`.
2. **Параметри** дістають значення аргументів; з'являється `arguments`.
3. **Імена `var`** отримують `undefined` (якщо такого імені ще немає).
4. **Оголошені функції** записують **цілком**, поверх однойменних параметрів і `var`.
5. **`let`, `const`, `class`** реєструють без значення — вони в TDZ.

```js
function demo(a, b) {
  console.log(typeof a, b, c, typeof d, typeof e);
  try {
    f;
  } catch (error) {
    console.log(error.message);
  }
  var c = 3;
  function d() {}
  var e = function () {};
  let f = 6;
  function a() {}
  console.log(typeof a, b, c, typeof d, typeof e, f);
}
demo(1, 2);
```

```
function 2 undefined function undefined
Cannot access 'f' before initialization
function 2 3 function function 6
```

Перший рядок показує стан **після знайомства**: `a` передали як число 1, але однойменна функція його замінила ще до початку.

## 5. Підняття: таблиця

| Оголошення | Ім'я відоме від | До свого рядка | Якщо звернутися зарано |
|---|---|---|---|
| `var x = 1` | початку функції | `undefined` | `undefined` |
| `function f() {}` | початку функції або блоку | готова функція | **працює** |
| `let`, `const` | початку блоку | без значення | `ReferenceError` |
| `class A {}` | початку блоку | без значення | `ReferenceError` |
| `var f = () => {}` | початку функції | `undefined` | `TypeError: f is not a function` |
| `const f = () => {}` | початку блоку | без значення | `ReferenceError` |
| `import { x }` | до запуску модуля | готовий зв'язок | працює (крім кіл) |

```js
console.log(declared());
for (const get of [() => expression(), () => arrow(), () => new Late()]) {
  try {
    get();
  } catch (error) {
    console.log(error.name, '-', error.message);
  }
}
function declared() {
  return 'works';
}
var expression = function () {};
const arrow = () => {};
class Late {}
```

```
works
TypeError - expression is not a function
ReferenceError - Cannot access 'arrow' before initialization
ReferenceError - Cannot access 'Late' before initialization
```

**Навіщо підіймати функції?** Щоб дві функції могли кликати одна одну, а файл читався згори: спершу головне, деталі нижче.

**Чому `let` не дає `undefined`?** Бо це приховувало б помилку. А для `const` було б ще гірше: стала мала б два значення.

## 6. TDZ — про час, а не про місце

```js
const read = () => value;
try {
  read();
} catch (error) {
  console.log(error.message);
}
let value = 'ready';
console.log(read());

let outer = 'outer';
{
  try {
    outer;
  } catch (error) {
    console.log(error.message);
  }
  let outer = 'inner';
}

const check = (fn) => {
  try {
    return fn();
  } catch (error) {
    return error.name;
  }
};
console.log(check(() => { let x = x; }));
console.log(check(() => { typeof y; let y; }));
console.log(check(() => typeof undeclared));
console.log(check(() => ((a = b, b = 1) => a)()));
```

```
Cannot access 'value' before initialization
ready
Cannot access 'outer' before initialization
ReferenceError
ReferenceError
undefined
ReferenceError
```

`read` написано **вище** за `value`, але це не заважає: важить, коли її **викликали**. Другий випадок доводить, що `let` таки «піднімається»: інакше блок побачив би зовнішню `outer`.

**Ім'я може лишитися в TDZ назавжди.** Якщо ініціалізація в класичному скрипті або консолі впала (`let data = load()` з помилкою), `data` не матиме значення вже ніколи, а оголосити вдруге не дадуть. Допоможе лише перезавантаження сторінки (консоль DevTools робить для себе виняток).

## 7. Коли імена зіткнулися

```js
console.log(typeof same);
var same = 'text';
function same() {}
console.log(typeof same);

console.log(twice());
function twice() { return 'first'; }
function twice() { return 'second'; }

function withParam(x) {
  var x;
  return x;
}
function withValue(x) {
  var x = 'new';
  return x;
}
console.log(withParam('kept'), withValue('lost'));
```

```
function
string
second
kept new
```

- Функція сильніша за `var` **на старті**; далі діють звичайні присвоєння.
- З двох однойменних функцій виживає **остання**. На верхньому рівні модуля це `SyntaxError`.
- `var x` без значення параметр не чіпає.

## 8. Глобальний контекст: усе або нічого

Перед запуском класичного `<script>` рушій перевіряє **всі** його імена на зіткнення. Є хоч одне — не виконується нічого.

```js
const { runInThisContext: script } = require('node:vm');
const attempt = (code) => {
  try {
    return script(code);
  } catch (error) {
    return `${error.name}: ${error.message}`;
  }
};
console.log(attempt('let theme = "dark"; theme'));
console.log(attempt('globalThis.touched = true; var theme = "light";'));
console.log(globalThis.touched);
console.log(attempt('hoisted(); function hoisted() { return "ok"; }'));
console.log(attempt('typeof fromNext'), attempt('function fromNext() {}; typeof fromNext'));
```

```
dark
SyntaxError: Identifier 'theme' has already been declared
undefined
ok
undefined function
```

Підняття діє **в межах одного скрипта**: функцію з наступного `<script>` попередній не побачить, доки той не завантажиться.

**Модулі й кола.** `import` піднято: модуль, від якого ми залежимо, виконається першим, де б рядок не стояв. Якщо ж A імпортує B, а B імпортує A, один із них почне раніше й застане чужі `const` у TDZ. Ліки: винести спільне в третій модуль або звертатися до імпорту всередині функції, а не на верхньому рівні.

## 9. Асинхронність: контекст, що чекає

`await` і `yield` **знімають** контекст зі стеку, не знищуючи. Згодом його повертають на місце, з усіма змінними:

```js
const work = async () => {
  const id = 7;
  console.log('start', id);
  await null;
  console.log('resumed', id, new Error().stack.includes('main'));
};
function main() {
  work();
  console.log('main goes on');
}
main();
```

```
start 7
main goes on
resumed 7 false
```

Після `await` функції `main` у стеку вже немає: хто кликав, той давно пішов. Саме тому `try/catch` у `main` без `await` не зловить пізнішої помилки.

## 10. Під капотом V8

Стандарт описує поведінку, а рушій вільний економити:

- Змінні, яких **не захопило** жодне замикання, живуть у регістрах кадру стеку й зникають разом із ним.
- **Захоплені** змінні лягають в об'єкт `Context` у купі. Він **один на область**: якщо одна функція захопила велике, а друга мале, доки жива друга, може жити й велике.
- Невикористане рушій не зберігає. Тому в налагоджувачі буває `ReferenceError` для змінної, яку видно в коді: її просто не захопили.
- Функції, які ще не викликали, розбирають поверхнево: лише шукають синтаксичні помилки. Повний розбір — за першого виклику.

## 11. Глибока рекурсія

```js
const sum = (n) => (n === 0 ? 0 : n + sum(n - 1));
const sumLoop = (n) => {
  let total = 0;
  for (; n > 0; n--) total += n;
  return total;
};
const bounce = (fn) => (...args) => {
  let result = fn(...args);
  while (typeof result === 'function') result = result();
  return result;
};
const sumBounce = bounce(function step(n, total = 0) {
  return n === 0 ? total : () => step(n - 1, total + n);
});

try {
  sum(1e6);
} catch (error) {
  console.log(error.name);
}
console.log(sum(100), sumLoop(1e6), sumBounce(1e6));
```

```
RangeError
5050 500000500000 500000500000
```

Кожен незавершений виклик тримає свій контекст. Ліки: цикл, власний масив-стек у купі або **трамплін** — функція повертає «зроби наступний крок», а цикл його робить. Хвостові виклики стандарт дозволяє не накопичувати, але з великих рушіїв це вміє лише JavaScriptCore (Safari).

## 12. Побачити на власні очі

1. Поставте `debugger;` першим рядком функції й відкрийте DevTools (або `node inspect file.js`).
2. Панель **Scope** показує стан після знайомства: `var` — `undefined`, функції готові, `let` ще без значення.
3. Панель **Call Stack** — стек; клацніть нижчий рядок і побачите змінні того, хто викликав.
4. Крокуйте й дивіться, як у Scope з'являються й зникають блоки.

Спробуйте на цьому прикладі:

```js
function scoreTracker() {
  debugger;
  var score;
  var addPoints = function (count) {
    score += count;
    return score;
  };
  function resetScore() {
    score = 0;
    return score;
  }
  resetScore();
  const total = addPoints(10);
  debugger;
  return total;
}
console.log(scoreTracker());
```

На першому `debugger` змінні `score` і `addPoints` — `undefined`, `resetScore` — уже функція, а `total` ще без значення. На другому готові всі: `score` і `total` дорівнюють 10. Без відкритого налагоджувача `debugger` нічого не робить.

## 13. Кілька способів думати

| Модель | Картина |
|---|---|
| **Репетиція** | склад відомий до першої репліки |
| **Стос тарілок** | працюємо лише з верхньою |
| **Аркуш на кожен виклик** | та сама функція, нові змінні |
| **Стілець із табличкою «зайнято»** | TDZ: місце підписано, людини ще немає |

## 14. Ключовий приклад: що надрукує код? — трьома способами

```js
var a = 1;
function run() {
  console.log(a, typeof b);
  var a = 2;
  function b() {}
  a = 3;
  console.log(a);
}
run();
console.log(a);
```

```
undefined function
3
1
```

**Спосіб 1 — таблиця фаз** ✓. Вхід у `run`: `a` — `undefined`, `b` — функція. Виконання: друк → `a = 2` → `a = 3` → друк. Зовнішня `a` не торкана.

**Спосіб 2 — переписати, ніби рядки поїхали вгору** ✓. `function b() {}`, `var a;`, `console.log(a, typeof b)`, `a = 2`, … Гарний прийом для паперу, доки пам'ятаєте, що це вигадка. Для `let` він бреше.

**Спосіб 3 — запитати про кожне ім'я: «чиє воно?»** ✓. У `run` є своя `a` — отже, усі `a` всередині її. Лишилося простежити її значення.

**Урок:** спершу **чиє** ім'я (область), потім **чи готове** воно (фаза), і лише тоді — **яке** значення.

## Передбачте

1. `f(); var f = () => 1;` 2. `console.log(typeof f); { function f() {} }` у звичайному файлі. 3. Функція `outer` викликає `inner`, та кидає помилку. Чий рядок у стеку вгорі?

*Міркування:* 1 — `TypeError`: `f` — `undefined`, а не функція. 2 — `undefined`: ім'я відоме, але функція «витече» лише після проходу блоку. 3 — `inner`: там і впало.

## Типові помилки

| Помилка | Правильно |
|---|---|
| «Рядки переїжджають угору» | імена відомі заздалегідь |
| «`let` не піднімається» | піднімається без значення |
| «TDZ — це рядки вище в тексті» | час до ініціалізації |
| «Контекст і область — те саме» | виконання проти тексту |
| Кликати стрілку до оголошення | оголошена функція або порядок |
| Покладатися на функцію в блоці | `const f = …` |
| Код на верхньому рівні з коловими імпортами | звертатися всередині функцій |

## Коротко

- Перед виконанням рушій реєструє всі імена: функції — готові, `var` — `undefined`, `let`, `const`, `class` — без значення.
- TDZ — час від входу в блок до ініціалізації.
- Контекст = оточення + `this` + функція; новий за кожного виклику.
- Контексти лежать у стеку; виконується верхній.
- `await` відкладає контекст, замикання зберігає оточення.
- Аналізуючи код: чиє ім'я → чи готове → яке значення.

---

## Задачі для закріплення

50 задач від простих до складних. Спершу дайте відповідь, потім запустіть. Де не сказано інше, код — файл CommonJS у Node.js 24 без strict mode.

### Рівень 1. Основи

**1.** Виклик до оголошення?

```js
console.log(f());
function f() { return 'hoisted'; }
```

**2.** `var` до присвоєння?

```js
console.log(v);
var v = 1;
```

**3.** `let` до оголошення?

```js
try { l; } catch (e) { console.log(e.name); }
let l = 1;
```

**4.** Функція у `var` зарано?

```js
try { fe(); } catch (e) { console.log(e.name, e.message); }
var fe = function () {};
```

**5.** Стрілка в `const` зарано?

```js
try { ar(); } catch (e) { console.log(e.name); }
const ar = () => 1;
```

**6.** Клас зарано?

```js
try { new K(); } catch (e) { console.log(e.name); }
class K {}
```

**7.** Функція після `return`?

```js
const f = () => { return h(); function h() { return 42; } };
console.log(f());
```

**8.** `typeof` неоголошеного?

```js
console.log(typeof ghost);
```

**9.** У якому порядку?

```js
const b = () => console.log('b');
const a = () => { console.log('a1'); b(); console.log('a2'); };
a();
```

**10.** Рекурсія без виходу?

```js
const f = () => f();
try { f(); } catch (e) { console.log(e.name); }
```

### Рівень 2. Деталі

**11.** Локальна `var` затінює?

```js
var a = 'global';
function f() { console.log(a); var a = 'local'; }
f();
```

**12.** Функція чи `var`?

```js
console.log(typeof a);
var a = 1;
function a() {}
```

**13.** А після присвоєння?

```js
var a = 1;
function a() {}
console.log(typeof a);
```

**14.** `var` без значення проти функції?

```js
var a;
function a() {}
console.log(typeof a);
```

**15.** Дві однойменні функції?

```js
console.log(f());
function f() { return 1; }
function f() { return 2; }
```

**16.** Параметр і функція?

```js
function f(x) { return typeof x; function x() {} }
console.log(f(1));
```

**17.** Параметр і `var x`?

```js
function f(x) { var x; return x; }
console.log(f(1));
```

**18.** `let` з іменем параметра?

```js
try { eval('((a) => { let a; })'); } catch (e) { console.log(e.name); }
```

**19.** `let x = x`?

```js
try { eval('let x = x;'); } catch (e) { console.log(e.name); }
```

**20.** `var x = x`?

```js
var x = x;
console.log(x);
```

### Рівень 3. Нюанси

**21.** Функція, що читає `let` пізніше?

```js
const get = () => late;
let late = 1;
console.log(get());
```

**22.** Доказ, що `let` піднімається?

```js
let x = 'outer';
{ try { console.log(x); } catch (e) { console.log(e.name); } let x; }
```

**23.** Функція в блоці до проходу?

```js
console.log(typeof g);
{ function g() {} }
console.log(typeof g);
```

**24.** `for (var …)` до циклу?

```js
console.log(i);
for (var i = 0; i < 1; i++);
console.log(i);
```

**25.** `class extends` із TDZ?

```js
try { class A extends B {} class B {} } catch (e) { console.log(e.message); }
```

**26.** Метод із класом, оголошеним нижче?

```js
class A { make() { return new B(); } }
class B {}
console.log(new A().make().constructor.name);
```

**27.** Обмін викликами між функціями?

```js
function even(n) { return n === 0 ? true : odd(n - 1); }
function odd(n) { return n === 0 ? false : even(n - 1); }
console.log(even(10));
```

**28.** Кожен виклик — нові змінні?

```js
function f() { var n = 0; return ++n; }
console.log(f(), f());
```

**29.** Синтаксична помилка нижче: чи надрукує `start`?

```js
try { new Function('console.log("start"); let a; let a;')(); } catch (e) { console.log(e.name); }
```

**30.** `arguments` у стрілці?

```js
function f() { return (() => arguments[0])(9); }
console.log(f(1));
```

### Рівень 4. Простежте

**31.** Що надрукує?

```js
var x = 1;
function f() { if (!x) { var x = 10; } console.log(x); }
f();
```

**32.** Що надрукує?

```js
var a = 1;
function b() { a = 10; return; function a() {} }
b();
console.log(a);
```

**33.** Що надрукує?

```js
console.log(typeof f, typeof g);
function f() {}
var g = () => {};
```

**34.** Що надрукує?

```js
let n = 1;
const f = () => { n++; return n; };
console.log(n, f(), n);
```

**35.** Що надрукує?

```js
const log = [];
const f = async () => { log.push(1); await null; log.push(3); };
f();
log.push(2);
setTimeout(() => console.log(log));
```

**36.** Що надрукує?

```js
function* g() { const x = yield 1; console.log(x); }
const it = g();
it.next();
it.next('back');
```

**37.** Скільки контекстів `f` у стеку в найглибшій точці?

```js
let depth = 0;
let max = 0;
const f = (n) => { depth++; max = Math.max(max, depth); if (n > 0) f(n - 1); depth--; };
f(4);
console.log(max);
```

**38.** Хто викликав? Дістаньте ім'я зі стеку.

```js
function who() { return new Error().stack.split('\n')[2].trim().split(' ')[1]; }
function boss() { return who(); }
console.log(boss());
```

**39.** Порядок?

```js
const f = (a = console.log('default')) => console.log('body');
console.log('before');
f();
```

**40.** Порядок обчислення?

```js
const t = (x) => { console.log(x); return x; };
t(1) + t(2) * t(3);
```

### Рівень 5. Складніші

**41.** Рекурсивну суму масиву без рекурсії.

```js
const deep = (a) => { const stack = [...a]; let s = 0; while (stack.length) { const x = stack.pop(); if (Array.isArray(x)) stack.push(...x); else s += x; } return s; };
console.log(deep([1, [2, [3, [4]]]]));
```

**42.** Трамплін для перевірки парності 100 000.

```js
const bounce = (r) => { while (typeof r === 'function') r = r(); return r; };
const even = (n) => (n === 0 ? true : () => odd(n - 1));
const odd = (n) => (n === 0 ? false : () => even(n - 1));
console.log(bounce(even(100000)));
```

**43.** Чи зловить `try` без `await`?

```js
process.once('unhandledRejection', (e) => console.log('missed', e.message));
const f = async () => { await null; throw new Error('late'); };
try { f(); } catch { console.log('caught'); }
```

**44.** А помилка в `async` до першого `await`?

```js
const f = async () => { throw new Error('early'); };
try { f().catch((e) => console.log('promise', e.message)); } catch { console.log('caught'); }
```

**45.** Що надрукує?

```js
var f = () => 'outer';
{ console.log(f()); function f() { return 'block'; } }
console.log(f());
```

**46.** Чому `const` не може дати `undefined` до оголошення?

**47.** У чому різниця між областю видимості й контекстом виконання?

**48.** Чому сторінка не реагує під час довгого циклу?

**49.** A і B імпортують одне одного, на верхньому рівні A використовує `const` з B і падає. Два виправлення?

**50.** Після помилки в `let data = load()` у скрипті сторінки `data` недоступна. Чому?

### Відповіді

1. `hoisted`
2. `undefined`
3. `ReferenceError`
4. `TypeError fe is not a function`
5. `ReferenceError`
6. `ReferenceError`
7. `42`
8. `undefined`
9. `a1; b; a2` — стек: `b` завершується раніше
10. `RangeError`
11. `undefined`
12. `function`
13. `number`
14. `function`
15. `2`
16. `function` — функція замінила параметр
17. `1`
18. `SyntaxError`
19. `ReferenceError`
20. `undefined` — `x` уже є і дорівнює `undefined`
21. `1`
22. `ReferenceError`
23. `undefined; function` — без strict
24. `undefined; 1`
25. `Cannot access 'B' before initialization`
26. `B` — метод виконався пізніше
27. `true`
28. `1 1`
29. `SyntaxError` — ні: спершу розбір
30. `1` — стрілка бере зовнішній `arguments`
31. `10` — локальна `x` — `undefined`
32. `1` — `a` у `b` локальна
33. `function undefined`
34. `1 2 2` — аргументи обчислюються зліва направо
35. `[ 1, 2, 3 ]`
36. `back` — контекст зберігся між викликами
37. `5`
38. `boss` — лише для налагодження
39. `before; default; body`
40. `1; 2; 3` — операнди — зліва направо, хоч множення раніше
41. `10` — власний стек у купі
42. `true`
43. `missed late` — контекст `try` уже завершився
44. `promise early` — `async` завжди повертає проміс
45. `block; block` — функція блоку витекла назовні (без strict)
46. Тоді стала мала б два різні значення: спершу `undefined`, потім справжнє.
47. Область — частина тексту, визначена раз; контекст створюється за кожного виклику й містить значення, `this`, зв'язок із зовнішнім оточенням.
48. Стек викликів не порожній, тож цикл подій не може взяти наступну подію чи перемалювати сторінку.
49. Перенести спільне в третій модуль або звертатися до імпорту всередині функції, яку викличуть пізніше.
50. Ім'я зареєстровано, але ініціалізація не відбулася: воно назавжди в TDZ, а повторне оголошення заборонене.
