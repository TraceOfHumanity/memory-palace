# Замикання — функція, що пам'ятає, де народилася

Функція виходить у світ із рюкзаком. У ньому — змінні того місця, де її **написали**. Її можна передати в інший файл, викликати через годину, коли код, що її створив, давно завершився, — рюкзак із нею. Цей рюкзак і зветься замиканням. На ньому тримаються приватні дані, обробники подій, колбеки, хуки React, мемоізація, модулі — і добра частина витоків пам'яті.

Пов'язані нотатки: [[Функції у JavaScript — зміст]], [[02 Області видимості|Області видимості]] (ланцюжок областей, модулі, `eval`), [[03 Контекст виконання і hoisting|Контекст виконання]] (стек, TDZ), [this.md](this.md), [callbacks.md](callbacks/callbacks.md), [factory.md](../patterns/factory.md), [витоки пам'яті](../performance/05.2-memory-leaks.md).

Приклади — файли CommonJS у Node.js. Там, де викликають `gc()`, запускайте з `node --expose-gc`.

---

## 1. Що це таке

**Замикання** (*closure*) — функція разом із посиланням на **лексичне оточення**, у якому її створено. Оточення — це змінні навколо неї в коді.

```js
const makeGreeter = (greeting) => {
  return (name) => `${greeting}, ${name}!`;
};

const formal = makeGreeter('Good evening');
const casual = makeGreeter('Hi');
console.log(formal('Ann'));
console.log(casual('Bob'));
```

```text
Good evening, Ann!
Hi, Bob!
```

Внутрішня функція вживає дві змінні:

- `name` — **зв'язана**: це її параметр;
- `greeting` — **вільна**: у самій функції її не оголошено.

Вільні змінні треба десь узяти. JavaScript бере їх там, де функцію **написано**, а не там, звідки її викликають:

```js
const city = 'Kyiv';
const show = () => city;

const elsewhere = (callback) => {
  const city = 'Lviv';
  return callback();
};
console.log(elsewhere(show));
```

```text
Kyiv
```

Усередині `elsewhere` є власний `city`, та `show` про нього не знає. Правило зветься **лексичною** (статичною) областю видимості: відповідь видно з тексту програми, не запускаючи її.

**Замиканням є кожна функція.** Кожна отримує посилання на оточення, навіть якщо вільних змінних не має. Кажуть «це замикання» зазвичай тоді, коли функція **пережила** той виклик, у якому народилася.

---

## 2. Як це влаштовано

Під час виклику функції з'являється **запис оточення** — таблиця «ім'я → значення» і посилання на зовнішнє оточення. Під час створення функції в неї кладуть приховане поле `[[Environment]]` — посилання на **поточну** таблицю.

```js
const outer = (a) => {
  const b = 2;
  return (c) => a + b + c;
};
const inner = outer(1);
console.log(inner(10));
```

```text
13
```

Покроково:

1. `outer(1)` — нова таблиця `{ a: 1, b: 2 }`, її зовнішня — таблиця модуля.
2. Створюється стрілка; `[[Environment]]` → ця таблиця.
3. `outer` завершилася. Її кадр зі стека зник, але таблиця жива: на неї посилається `inner`.
4. `inner(10)` — нова таблиця `{ c: 10 }`, її **зовнішня** — та, що в `[[Environment]]`.
5. `c` знайдено одразу; `a`, `b` — на крок вище.

```text
inner ──[[Environment]]──► { a: 1, b: 2 } ──► { outer, inner } ──► глобальна
                                 ▲
виклик inner(10):  { c: 10 } ────┘
```

Отже, змінна живе не «доки виконується функція», а **доки до неї хтось може дістатися**. Звичайне правило збирача сміття, застосоване до змінних.

---

## 3. Замикається змінна, а не її значення

У рюкзаку лежить не фотокартка, а **сама змінна**. Змінили її — усі, хто тримає, бачать нове.

```js
let message = 'before';
const read = () => message;
message = 'after';
console.log(read());
```

```text
after
```

Працює в обидва боки: функція може й **змінювати**.

```js
const makeCounter = () => {
  let count = 0;
  return {
    up: () => ++count,
    reset: () => (count = 0),
    read: () => count,
  };
};
const counter = makeCounter();
counter.up();
counter.up();
console.log(counter.read());
counter.reset();
console.log(counter.read());
```

```text
2
0
```

Три функції — одна змінна. Так само бачать одна одну функції, що народилися в **тому самому виклику**.

### 3.1. Потрібен саме знімок

Скопіюйте значення в нову змінну, якої ніхто не чіпатиме:

```js
let price = 100;
const live = () => price;
const snapshot = (
  (fixed) => () =>
    fixed
)(price);
price = 200;
console.log(live(), snapshot());
```

```text
200 100
```

Параметр — теж змінна, але **нова на кожен виклик**. Найпростіше: `const fixed = price;` перед створенням функції.

### 3.2. `const` і об'єкти

`const` фіксує прив'язку, а не вміст. Знімок посилання — не знімок об'єкта:

```js
const user = { name: 'Ann' };
const { name } = user;
const byObject = () => user.name;
const byValue = () => name;
user.name = 'Bob';
console.log(byObject(), byValue());
```

```text
Bob Ann
```

### 3.3. Змінної ще немає

Замкнути можна й те, що оголошено **нижче**. Важить лише мить **виклику**:

```js
const early = () => later;
try {
  early();
} catch (error) {
  console.log(error.name);
}
const later = 'ready';
console.log(early());
```

```text
ReferenceError
ready
```

Завдяки цьому дві функції можуть викликати одна одну незалежно від порядку в файлі.

---

## 4. Скільки оточень існує

**Новий виклик — нове оточення.** Тож лічильники не заважають один одному:

```js
const makeCounter = () => {
  let count = 0;
  return () => ++count;
};
const a = makeCounter();
const b = makeCounter();
a();
a();
console.log(a(), b());
```

```text
3 1
```

Хто з ким ділить змінну, визначають два запитання: **де оголошено** і **скільки разів це місце виконалося**.

```js
let total = 0;
const makeAccount = () => {
  let own = 0;
  return () => [++own, ++total];
};
const ann = makeAccount();
const bob = makeAccount();
ann();
ann();
console.log(bob());
```

```text
[ 1, 3 ]
```

`own` — по одному на кожен виклик `makeAccount`; `total` — один на модуль.

### 4.1. Кілька поверхів

Функція тягне весь ланцюжок, а не лише найближче:

```js
const app = (host) => (path) => {
  let calls = 0;
  return (id) => `${host}/${path}/${id} #${++calls}`;
};
const api = app('shop.test');
const goods = api('goods');
const users = api('users');
goods(1);
console.log(goods(2));
console.log(users(7));
```

```text
shop.test/goods/2 #2
shop.test/users/7 #1
```

`host` спільний для обох, `path` і `calls` — у кожного свої.

### 4.2. Нове оточення — ще й кожен блок

```js
const readers = [];
{
  const x = 1;
  readers.push(() => x);
}
{
  const x = 2;
  readers.push(() => x);
}
console.log(readers.map((read) => read()));
```

```text
[ 1, 2 ]
```

---

## 5. Цикли

### 5.1. `var`: одна змінна на всіх

```js
const readers = [];
for (var i = 0; i < 3; i++) readers.push(() => i);
console.log(readers.map((read) => read()));
```

```text
[ 3, 3, 3 ]
```

`var` належить функції, а не ітерації. Змінна одна; коли її читають, цикл уже дійшов до 3. Річ **не** в асинхронності: `setTimeout` лише робить помилку помітною.

### 5.2. `let`: нова на кожну ітерацію

```js
const readers = [];
for (let i = 0; i < 3; i++) readers.push(() => i);
console.log(readers.map((read) => read()));
```

```text
[ 0, 1, 2 ]
```

Перед кожною ітерацією рушій створює **нову** `i` і **копіює** в неї значення попередньої, а тоді виконує `i++` уже над новою. Тому зміна в тілі доходить до наступної ітерації, а замикання лишається зі своєю:

```js
const readers = [];
for (let i = 0; i < 6; i++) {
  readers.push(() => i);
  i++;
}
console.log(readers.map((read) => read()));
```

```text
[ 1, 3, 5 ]
```

Функція прочитала `i` **після** зміни в тілі: 1, 3, 5.

### 5.3. Рідкісний кут: функція в заголовку

```js
const seen = [];
for (let i = 0, read = () => i; i < 3; i++) seen.push([i, read()]);
console.log(JSON.stringify(seen));
```

```text
[[0,0],[1,0],[2,0]]
```

`read` народилася в **найпершому** оточенні, ще до копіювання, — там `i` навіки 0.

### 5.4. `while` не допоможе

```js
const readers = [];
let i = 0;
while (i < 3) {
  const own = i;
  readers.push(() => [i, own]);
  i++;
}
console.log(JSON.stringify(readers.map((read) => read())));
```

```text
[[3,0],[3,1],[3,2]]
```

`i` оголошено зовні — вона одна. `own` — у блоці, тож нова щоразу.

`for…of`, `for…in`, `forEach`, `map` дають нову змінну самі. До `let` те саме робили негайно викликаною функцією: `(function (own) { … })(i)`.

---

## 6. Що саме можна замкнути

| Що | Замикається? |
|---|---|
| `let`, `const`, `var`, параметри, `function`, `class`, імпорти, змінна `catch` | так, як змінна |
| `this`, `arguments`, `super`, `new.target` | лише **стрілкою**: вона не має власних |
| властивості об'єкта | ні: замкнено змінну з об'єктом, а поле читають щоразу |

```js
const timer = {
  name: 'tea',
  arrow() {
    return () => this.name;
  },
  regular() {
    return function () {
      return this?.name;
    };
  },
};
console.log(timer.arrow()());
console.log(timer.regular()());
```

```text
tea
undefined
```

`this` звичайної функції задає **виклик**, а не місце написання. Докладно — [this.md](this.md).

### 6.1. Параметри — окреме оточення

Функція в типовому значенні бачить параметри, але не змінні тіла:

```js
const x = 'outer';
const show = (read = () => x) => {
  const x = 'body';
  return [read(), x];
};
console.log(show());
```

```text
[ 'outer', 'body' ]
```

### 6.2. `arguments` — живий, залишок — ні

Замикання на `...rest` тримає окремий масив: безпечно. `arguments` у несуворому режимі пов'язаний із параметрами — ще одна причина його не вживати.

### 6.3. Хто не замикає нічого

`new Function` бачить лише глобальну область:

```js
const secret = 'local';
const byText = new Function('return typeof secret');
const byArrow = () => typeof secret;
console.log(byText(), byArrow());
```

```text
undefined string
```

Непрямий `eval`, `setTimeout('рядок')` — так само.

### 6.4. Імпорти — живі

Імпортоване ім'я — не копія, а вікно до змінної **чужого** модуля:

```js
const source = 'export let n = 0; export const up = () => ++n;';
import(`data:text/javascript,${encodeURIComponent(source)}`).then((counter) => {
  const read = () => counter.n;
  counter.up();
  counter.up();
  console.log(read());
});
```

```text
2
```

Модуль — це велике замикання: його змінні живуть, доки живий застосунок, а назовні видно лише `export`.

---

## 7. Приватний стан

Змінну у функції ззовні не дістати ніяк: немає ні `Object.keys`, ні `obj['count']`, ні рефлексії.

```js
const createAccount = (initial = 0) => {
  let balance = initial;
  return {
    deposit(amount) {
      if (!(amount > 0)) throw new RangeError('amount must be positive');
      balance += amount;
      return balance;
    },
    withdraw(amount) {
      if (amount > balance) throw new RangeError('insufficient funds');
      balance -= amount;
      return balance;
    },
    get balance() {
      return balance;
    },
  };
};
const account = createAccount(50);
account.deposit(100);
account.balance = 1e6;
console.log(account.balance, Object.keys(account));
```

```text
150 [ 'deposit', 'withdraw', 'balance' ]
```

Правила живуть поруч із даними, і обійти їх нікому.

### 7.1. Пастка: повернути значення замість доступу

```js
const createCounter = () => {
  let count = 0;
  return { count, up: () => ++count };
};
const counter = createCounter();
counter.up();
counter.up();
console.log(counter.count, counter.up());
```

```text
0 3
```

`{ count }` скопіював нуль у властивість. Потрібен геттер: `get count() { return count; }`.

### 7.2. Пастка: віддати нутрощі

```js
const createCart = () => {
  const items = [];
  return {
    add: (item) => items.push(item),
    raw: () => items,
    list: () => [...items],
  };
};
const cart = createCart();
cart.add('tea');
cart.list().push('from list');
cart.raw().push('from raw');
console.log(cart.list());
```

```text
[ 'tea', 'from raw' ]
```

Приватна **змінна**, а не об'єкт у ній. Віддали посилання — віддали владу.

### 7.3. Фабрика чи клас

| | Замикання | Клас із `#полями` |
|---|---|---|
| приватність | змінна | `#balance` |
| `this` | не потрібен, методи можна відривати | губиться |
| методи | нові для кожного об'єкта | одні на прототипі |
| успадкування | ні (композиція) | `extends` |
| `instanceof` | ні | так |
| доступ до чужого приватного того самого типу | ні | так: `other.#balance` |
| у консолі | видно лише функції | видно поля |

Кілька об'єктів чи одна-дві дії — фабрика. Десятки тисяч екземплярів із багатьма методами — клас:

```js
const make = () => ({ up: () => 1 });
class Counter {
  up() {
    return 1;
  }
}
console.log(make().up === make().up);
console.log(new Counter().up === new Counter().up);
```

```text
false
true
```

Більше — [інкапсуляція](OOP/02-encapsulation.md).

### 7.4. Модуль на одному виклику

До появи `import` приватність цілого файла робили негайно викликаною функцією:

```js
const ids = (() => {
  let last = 0;
  return { next: () => `id-${++last}` };
})();
ids.next();
console.log(ids.next(), ids.last);
```

```text
id-2 undefined
```

Ви й досі зустрінете це у старому коді та у зібраних файлах. У новому це робить сам файл модуля.

---

## 8. Функції, що роблять функції

### 8.1. Налаштувати раз

```js
const discount = (percent) => (price) => price * (1 - percent / 100);
const student = discount(20);
const vip = discount(50);
console.log([100, 40].map(student), [100, 40].map(vip));
```

```text
[ 80, 32 ] [ 50, 20 ]
```

Замикання перетворює функцію від двох аргументів на функцію від одного — саме таку, яку чекає `map`.

### 8.2. Часткове застосування і каррінг

- **Часткове застосування**: закріпити кілька аргументів, решту дати потім.
- **Каррінг**: перетворити `f(a, b, c)` на `f(a)(b)(c)`.

```js
const partial =
  (fn, ...first) =>
  (...rest) =>
    fn(...first, ...rest);

const curry = (fn) => {
  const collect =
    (...args) =>
    (...more) => {
      const all = [...args, ...more];
      return all.length >= fn.length ? fn(...all) : collect(...all);
    };
  return collect();
};

const volume = (a, b, c) => a * b * c;
console.log(partial(volume, 2, 3)(4));
console.log(curry(volume)(2)(3)(4), curry(volume)(2, 3)(4));
```

```text
24
24 24
```

Кожен крок `collect` — нове замикання зі своїм `args`. Проміжну функцію можна вживати скільки завгодно разів: вона нічого не псує. `fn.length` не рахує `...rest` і параметрів із типовими значеннями.

`fn.bind(null, a)` теж закріплює аргументи, але заразом і `this`.

### 8.3. Скласти

```js
const pipe =
  (...steps) =>
  (value) =>
    steps.reduce((result, step) => step(result), value);

const slug = pipe(
  (text) => text.trim(),
  (text) => text.toLowerCase(),
  (text) => text.replaceAll(' ', '-'),
);
console.log(slug('  Green Tea  '));
```

```text
green-tea
```

---

## 9. Обгортки з пам'яттю

Функція, що приймає функцію й повертає її ж, але з новою поведінкою, — [декоратор](../patterns/decorator.md). Стан між викликами лежить у замиканні.

### 9.1. `once`

```js
const once = (fn) => {
  let done = false;
  let result;
  return function (...args) {
    if (!done) {
      result = fn.apply(this, args);
      done = true;
      fn = undefined;
    }
    return result;
  };
};
let connections = 0;
const connect = once(() => `connection ${++connections}`);
console.log(connect(), connect(), connections);
```

```text
connection 1 connection 1 1
```

- `function` і `apply` — щоб не загубити `this`.
- `done = true` стоїть **після** виклику: якщо `fn` кине помилку, можна спробувати ще.
- `fn = undefined` відпускає функцію та все, що вона тримала.

### 9.2. `memoize`

```js
const memoize = (fn, keyOf = (first) => first) => {
  const cache = new Map();
  return (...args) => {
    const key = keyOf(...args);
    if (!cache.has(key)) cache.set(key, fn(...args));
    return cache.get(key);
  };
};
let runs = 0;
const square = memoize((n) => (runs++, n * n));
square(5);
square(5);
square(6);
console.log(runs);

const area = memoize((w, h) => w * h);
console.log(area(2, 3), area(2, 10));
```

```text
2
6 6
```

Другий рядок — **помилка**: типовий ключ дивиться лише на перший аргумент. Ключ має враховувати **все**, від чого залежить відповідь:

| Ключ | Вада |
|---|---|
| перший аргумент | решту забуто |
| `JSON.stringify(args)` | порядок полів; `undefined`, функції, `NaN` → `null`; цикли кидають помилку |
| `Map` у `Map` за кожним аргументом | більше коду, зате точно |
| `WeakMap` за об'єктом | лише об'єкти, зате без витоку |

Кеш росте вічно, якщо його не обмежити. Готовий LRU — у [LRU-cache.md](data-structures/LRU-cache/LRU-cache.md).

**Асинхронне** зберігайте **промісом**, а не результатом — тоді одночасні виклики поділять один запит. Помилку викиньте з кешу:

```js
const memoizeAsync = (fn) => {
  const cache = new Map();
  return (key) => {
    if (!cache.has(key)) {
      const promise = fn(key);
      cache.set(key, promise);
      promise.catch(() => cache.delete(key));
    }
    return cache.get(key);
  };
};
let requests = 0;
const load = memoizeAsync(async (id) => {
  requests++;
  if (requests === 1) throw new Error('offline');
  return `user ${id}`;
});
const main = async () => {
  console.log(
    await Promise.allSettled([load(1), load(1)]).then((all) => all.map((one) => one.status)),
  );
  console.log(await load(1), await load(1), requests);
};
main();
```

```text
[ 'rejected', 'rejected' ]
user 1 user 1 2
```

### 9.3. `debounce` і `throttle`

`debounce` чекає тиші, `throttle` пропускає не частіше, ніж раз на проміжок. Обидва тримають у замиканні таймер:

```js
const debounce = (fn, ms) => {
  let timer;
  const wrapped = function (...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), ms);
  };
  wrapped.cancel = () => clearTimeout(timer);
  return wrapped;
};
const throttle = (fn, ms) => {
  let waiting = false;
  let last;
  return function (...args) {
    last = () => fn.apply(this, args);
    if (waiting) return;
    const fire = () => {
      waiting = Boolean(last);
      last?.();
      last = undefined;
      if (waiting) setTimeout(fire, ms);
    };
    fire();
  };
};
const log = [];
const search = debounce((text) => log.push(`search ${text}`), 20);
const scroll = throttle((y) => log.push(`scroll ${y}`), 20);
for (const text of ['t', 'te', 'tea']) search(text);
for (const y of [1, 2, 3]) scroll(y);
setTimeout(() => console.log(log), 120);
```

```text
[ 'scroll 1', 'search tea', 'scroll 3' ]
```

`throttle` віддав перший і **останній** виклики: інакше екран застряг би на проміжному положенні.

**Пастка:** `input.addEventListener('input', () => debounce(search, 300)())` — щоразу нова обгортка з новим таймером: скасувати попередній нікому, тож спрацюють **усі** виклики, лише згодом. Обгортку створюють **раз**.

---

## 10. Час: застаріле замикання

Функція може виконатися значно пізніше, ніж народилася. Що вона побачить — залежить від того, **яку** змінну замкнено.

### 10.1. Стало минулим

Компонент React — функція, яку викликають щоразу. Кожен виклик — нове оточення з власним `count`. Модель без React:

```js
let state = 0;
const render = () => {
  const count = state;
  return { alertLater: () => `count is ${count}` };
};
const first = render();
state = 5;
const second = render();
console.log(first.alertLater(), '|', second.alertLater());
```

```text
count is 0 | count is 5
```

Обробник із першого рендеру **назавжди** бачить перший `count`. Це зветься **застарілим замиканням** (*stale closure*). Не вада мови, а наслідок того, що змінних дві.

| Ліки | Коли |
|---|---|
| створити функцію наново | залежності `useEffect`, `useCallback` |
| не читати, а **перетворити** | `setCount((n) => n + 1)` |
| читати зі спільної коробки | `useRef`, `useEffectEvent` |

У Vue `setup` виконується раз, змінна одна — там цієї пастки немає, зате є протилежна: втратити зв'язок, скопіювавши значення.

Докладно — [useState](../react-js/hooks/02-useState.md), [useEffect](../react-js/hooks/05-useEffect.md).

### 10.2. Стало чужим

Навпаки: змінна **спільна**, а хотілося своєї.

```js
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let current;
const shared = async (id, ms) => {
  current = id;
  await sleep(ms);
  return `${id} sees ${current}`;
};
const own = async (id, ms) => {
  const mine = id;
  await sleep(ms);
  return `${id} sees ${mine}`;
};
const main = async () => {
  console.log(await Promise.all([shared('a', 20), shared('b', 10)]));
  console.log(await Promise.all([own('a', 20), own('b', 10)]));
};
main();
```

```text
[ 'a sees b', 'b sees b' ]
[ 'a sees a', 'b sees b' ]
```

На сервері так плутають **користувачів**: змінна на рівні модуля одна на всі запити.

### 10.3. Користь із різниці: чи я ще останній

Порівняти **свою** змінну зі **спільною** — і зрозуміти, що відповідь запізнилася:

```js
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const createSearch = (request) => {
  let latest = 0;
  return async (text) => {
    const mine = ++latest;
    const answer = await request(text);
    return mine === latest ? answer : 'ignored';
  };
};
const search = createSearch(async (text) => {
  await sleep(text === 't' ? 40 : 10);
  return `results for ${text}`;
});
Promise.all([search('t'), search('tea')]).then((all) => console.log(all));
```

```text
[ 'ignored', 'results for tea' ]
```

`latest` — одна на пошук, `mine` — своя в кожного виклику. Увесь прийом — у тому, **де** оголошено.

### 10.4. Прочитали до `await`

```js
let balance = 100;
const slow = async (amount) => {
  const before = balance;
  await null;
  balance = before - amount;
};
const safe = async (amount) => {
  await null;
  balance -= amount;
};
const main = async () => {
  await Promise.all([slow(10), slow(20)]);
  console.log(balance);
  balance = 100;
  await Promise.all([safe(10), safe(20)]);
  console.log(balance);
};
main();
```

```text
80
70
```

`before` — знімок, що встиг застаріти. Після кожного `await` читайте спільне **заново**.

---

## 11. Тотожність: щоразу нова функція

Однаковий текст — різні функції. Кожне виконання виразу `() => …` створює новий об'єкт із новим `[[Environment]]`:

```js
const make = () => () => 1;
console.log(make() === make());

const target = new EventTarget();
let clicks = 0;
target.addEventListener('click', () => clicks++);
target.removeEventListener('click', () => clicks++);
target.dispatchEvent(new Event('click'));
console.log(clicks);
```

```text
false
1
```

Не зняли: просили зняти **іншу** функцію. Ліки — тримати посилання або віддати зупинку одразу:

```js
const listen = (target, type, handler) => {
  target.addEventListener(type, handler);
  return () => target.removeEventListener(type, handler);
};
const target = new EventTarget();
let clicks = 0;
const stop = listen(target, 'click', () => clicks++);
target.dispatchEvent(new Event('click'));
stop();
target.dispatchEvent(new Event('click'));
console.log(clicks);
```

```text
1
```

«Повернути функцію, що все скасує» — чи не найкорисніша форма замикання: воно **саме** пам'ятає, що і звідки знімати. Так влаштоване прибирання в `useEffect`. Для кількох слухачів — `AbortController` і `{ signal }`.

---

## 12. Генератори, ітератори, автомати

Ітератор — замикання зі своїм місцем у послідовності:

```js
const range = (from, to) => ({
  [Symbol.iterator]() {
    let current = from;
    return {
      next: () =>
        current <= to ? { value: current++, done: false } : { value: undefined, done: true },
    };
  },
});
const numbers = range(1, 3);
const first = numbers[Symbol.iterator]();
first.next();
console.log(first.next().value, [...numbers]);
```

```text
2 [ 1, 2, 3 ]
```

`current` оголошено **всередині** `[Symbol.iterator]`, тож кожен обхід — з початку. Винесіть на рівень вище — і другий обхід буде порожнім.

Генератор — те саме, лише змінні зберігає мова: `function* () { for (let n = from; n <= to; n++) yield n; }`.

Стан можна зберігати навіть **самою функцією**:

```js
const machine = () => {
  const red = () => ((current = green), 'red');
  const green = () => ((current = yellow), 'green');
  const yellow = () => ((current = red), 'yellow');
  let current = red;
  return () => current();
};
const light = machine();
console.log([light(), light(), light(), light()]);
```

```text
[ 'red', 'green', 'yellow', 'red' ]
```

Жодної умови: змінна тримає, **що робити далі**.

---

## 13. Пам'ять

### 13.1. Скільки живе змінна

Доки живе хоч одна функція, що може її прочитати:

```js
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const gone = async (ref) => {
  await sleep(5);
  gc();
  return ref.deref() === undefined;
};
const main = async () => {
  let read;
  const ref = (() => {
    const big = { data: new Array(1000).fill(0) };
    read = () => big.data.length;
    return new WeakRef(big);
  })();
  console.log('held by the closure, gone:', await gone(ref), read());
  read = undefined;
  console.log('closure dropped, gone:    ', await gone(ref));
};
main();
```

```text
held by the closure, gone: false 1000
closure dropped, gone:     true
```

### 13.2. Що саме тримається

За специфікацією — усе оточення. Рушій V8 ощадніший: під час компіляції він дивиться, які змінні вживає **хоч одна** внутрішня функція, і лише їх кладе в об'єкт у купі — **контекст**. Решта зникає разом із кадром.

Але контекст **один на область**. Його ділять усі функції, народжені там:

```js
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const alone = () => {
  const big = { data: new Array(1000).fill(0) };
  const size = big.data.length;
  return { keep: () => size, ref: new WeakRef(big) };
};
const withSibling = () => {
  const big = { data: new Array(1000).fill(0) };
  const size = big.data.length;
  const unused = () => big;
  return { keep: () => size, ref: new WeakRef(big) };
};
const inBlock = () => {
  let size;
  let ref;
  {
    const big = { data: new Array(1000).fill(0) };
    const unused = () => big;
    size = big.data.length;
    ref = new WeakRef(big);
  }
  return { keep: () => size, ref };
};
const main = async () => {
  for (const make of [alone, withSibling, inBlock]) {
    const { keep, ref } = make();
    await sleep(5);
    gc();
    console.log(make.name.padEnd(12), keep(), '| big is alive:', ref.deref() !== undefined);
  }
};
main();
```

```text
alone        1000 | big is alive: false
withSibling  1000 | big is alive: true
inBlock      1000 | big is alive: false
```

- `alone` — `big` ніхто не замкнув.
- `withSibling` — `keep` не згадує `big`, але сусідка згадує. Контекст спільний, тож `big` живе, доки живе `keep`.
- `inBlock` — у `big` **власна** область і власний контекст: із `keep` вони не пов'язані.

Прямий `eval` усередині змушує тримати **все**: рушій не знає, що знадобиться.

### 13.3. Звідки витоки

Замикання саме по собі не тече. Тече **довгоживучий власник**, у якого його забули забрати:

| Власник | Ліки |
|---|---|
| `setInterval` | `clearInterval` |
| слухач на `window`, `document`, шині | `removeEventListener`, `{ signal }`, `{ once: true }` |
| масив підписників | повернути «відписатися» |
| кеш у замиканні | межа розміру, `WeakMap` |
| проміс, що ніколи не завершиться | межа часу |

Слухач на вузлі, який самі прибираєте зі сторінки, знімати не обов'язково: вузол і функція підуть разом.

Як шукати — [витоки пам'яті](../performance/05.2-memory-leaks.md).

---

## 14. Швидкодія

- Створити замикання дешево: код функції компілюється **раз**, а новий об'єкт — кілька слів у пам'яті.
- Прочитати замкнену змінну — крок-два за посиланнями; оптимізувальний компілятор часто прибирає і їх.
- Дорожчає, коли їх **мільйони**: метод у кожному екземплярі замість одного на прототипі.
- Перевіряйте не «чи є замикання», а **що воно тримає** й **чи не створює його гарячий цикл**.

Винести функцію з циклу варто, коли вона нічого не замикає з ітерації, — передусім заради зрозумілості.

---

## 15. Побачити

- **DevTools → Sources**: зупинка всередині функції, панель Scope, розділи **Closure (makeCounter)** — по одному на кожне оточення.
- `console.dir(fn)` у браузері → `[[Scopes]]`.
- **Memory → Heap snapshot**: об'єкти `system / Context` — це контексти; «Retainers» покаже, яка функція тримає.
- Змінної немає в Scope, хоч у коді вона є? Її ніхто не вживає, і V8 її прибрав. Допишіть звернення.

З коду до замкнених змінних **не дістатися**: `fn.toString()` поверне текст, а не значення.

```js
const make = () => {
  const secret = 42;
  return () => secret;
};
console.log(make().toString());
```

```text
() => secret
```

### 15.1. Замикання не переслати

Функцію не можна скопіювати у воркер, `localStorage` чи JSON: текст без оточення — уже інша функція.

```js
try {
  structuredClone(() => 1);
} catch (error) {
  console.log(error.name);
}
console.log(JSON.stringify({ n: 1, f: () => 1 }));
```

```text
DataCloneError
{"n":1}
```

Через це `page.evaluate(() => …)` у Playwright і Puppeteer не бачить ваших змінних: туди їде **текст**. Дані передають аргументом.

---

## 16. Замикання вручну

Щоб зрозуміти до кінця, приберіть його. Компілятори мов без такої можливості роблять **перетворення замикань**: вільні змінні стають явним параметром.

```js
const counterCode = (env) => ++env.count;
const makeClosure = (code, env) => ({ code, env });
const call = (closure, ...args) => closure.code(closure.env, ...args);

const a = makeClosure(counterCode, { count: 0 });
const b = makeClosure(counterCode, { count: 10 });
call(a);
console.log(call(a), call(b), a.code === b.code);
```

```text
2 11 true
```

Ось і вся таємниця: **замикання = код + дані**. Код один, даних стільки, скільки викликів.

### 16.1. Об'єкт і замикання — те саме навиворіт

Об'єкт: дані, до яких причеплено функції. Замикання: функція, до якої причеплено дані. Одне легко виразити іншим:

```js
const makePoint = (x, y) => (message, value) => {
  switch (message) {
    case 'x':
      return x;
    case 'move':
      return makePoint(x + value, y);
    case 'show':
      return `(${x}, ${y})`;
  }
};
const point = makePoint(1, 2);
console.log(point('move', 5)('show'), point('show'));
```

```text
(6, 2) (1, 2)
```

### 16.2. Навіть дані — з самих замикань

```js
const pair = (a, b) => (pick) => pick(a, b);
const head = (p) => p((a) => a);
const tail = (p) => p((_, b) => b);
const list = pair(1, pair(2, pair(3, null)));
const sum = (l) => (l === null ? 0 : head(l) + sum(tail(l)));
console.log(sum(list));
```

```text
6
```

Жодного масиву чи об'єкта. На цьому стоїть **лямбда-числення** — модель обчислень, де немає нічого, крім функцій; замикання — те, що робить її реальною в пам'яті.

---

## 17. Інші мови

| Мова | Як замикає |
|---|---|
| JavaScript, Python, Ruby | саму змінну |
| Python | щоб **змінити** зовнішню — `nonlocal`; цикл не дає нової змінної, тож лямбди в циклі бачать останню |
| Java | копію значення; змінна мусить бути фактично незмінною |
| C++ | обираєте: `[=]` копія, `[&]` посилання (може повиснути) |
| Rust | позичання або `move`; компілятор не дасть пережити дані |
| Go | змінну; з версії 1.22 цикл дає нову на ітерацію — як `let` |
| Swift | змінну; список `[weak self]` проти циклів посилань |
| C | немає: передають функцію й окремо вказівник на дані — розділ 16 |

Рівно два питання до будь-якої мови: **змінна чи копія** і **хто відповідає за час життя**.

---

## 18. Коли не треба

- Функції вистачає аргументів — не читайте зовнішнього: `total(items, tax)` простіше перевірити, ніж `total()`, що бере `tax` невідомо звідки.
- Змінний стан на рівні модуля — глобальна змінна під іншою назвою: тести заважають один одному, запити сервера плутаються. Загорніть у фабрику.
- П'ять поверхів вкладених функцій — виносьте й передавайте.
- Стан цікавить багатьох і міняється часто — об'єкт чи сховище зрозуміліші за пучок функцій.

Корисна звичка: дивлячись на функцію, назвати вголос її **вільні змінні**. Не вдається — їх забагато.

---

## 19. Кілька способів думати

**1. Рюкзак.** Виходячи з місця, де народилася, функція бере із собою змінні, які вживає. Двоє з одного дому можуть нести **один** рюкзак удвох.

**2. Адреса, а не фотографія.** На папірці — адреса будинку. Перефарбували будинок — за адресою побачите новий колір.

**3. Код плюс дані.** Функція — це пара «що робити» і «над чим». Створити замикання — заповнити другу половину.

**4. Відкладені аргументи.** `discount(20)` — виклик, у якому частину аргументів уже дано, а решту чекають.

**5. Правило збирача сміття.** Змінна жива, доки до неї є шлях. Функція — один із таких шляхів.

---

## 20. Ключовий приклад: кнопки з номерами — трьома способами

Треба три обробники, кожен знає свій номер.

```js
const press = (handlers) => handlers.map((handler) => handler());

const broken = [];
for (var i = 1; i <= 3; i++) broken.push(() => `button ${i}`);
console.log(press(broken));

const byFactory = [];
const makeHandler = (number) => () => `button ${number}`;
for (var j = 1; j <= 3; j++) byFactory.push(makeHandler(j));
console.log(press(byFactory));

const byLet = [];
for (let k = 1; k <= 3; k++) byLet.push(() => `button ${k}`);
console.log(press(byLet));

const describe = (event) => `button ${event.target.dataset.number}`;
const events = [1, 2, 3].map((number) => ({ target: { dataset: { number } } }));
console.log(events.map(describe));
```

```text
[ 'button 4', 'button 4', 'button 4' ]
[ 'button 1', 'button 2', 'button 3' ]
[ 'button 1', 'button 2', 'button 3' ]
[ 'button 1', 'button 2', 'button 3' ]
```

**Невдало: `var`.** Три функції, одна змінна; після циклу в ній 4.

**Спосіб 1 — фабрика.** Кожен виклик `makeHandler` дає нову змінну `number`. Працює скрізь і завжди, а ще має назву.

**Спосіб 2 — `let`** ✓. Нову змінну на ітерацію дає сама мова. Звичайний вибір.

**Спосіб 3 — без замикання** ✓. Одна функція на всі кнопки, а номер лежить **у даних**: `data-number`. Найкраще для довгих списків — один слухач на батьківському вузлі.

**Урок:** щоб функції відрізнялися, їм потрібні **різні змінні** або **різні аргументи**. Третього немає.

---

## Передбачте

1. `let x = 1; const f = () => x; { let x = 2; console.log(f()); }`
2. Два виклики `makeCounter()`, але зі змінною `count` **поза** функцією.
3. `const f = make(); make = null;` — чи працює `f`?
4. Обробник тримає `user`; ви написали `user = null` у зовнішньому коді, де `user` — та сама змінна.

*Міркування:* 1 — `1`: `f` написано там, де видно зовнішній `x`. 2 — лічильник спільний. 3 — так: `f` тримає своє оточення, а не функцію, що його створила. 4 — обробник побачить `null`: змінна одна; а об'єкт зможе зникнути.

---

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| `var` у циклі з функціями | усі бачать останнє | `let` |
| думати, що замкнуто значення | сюрприз після зміни | це змінна; потрібен знімок — нова `const` |
| `return { count }` | застигла копія | геттер або функція |
| віддати приватний масив | його змінять ззовні | копія |
| `removeEventListener` з новою стрілкою | слухач лишився | зберегти посилання |
| `debounce(…)` усередині обробника | спрацюють усі виклики | створити раз |
| стан запиту в змінній модуля | користувачі плутаються | змінна у функції |
| старий обробник у React | застаріле значення | залежності, `set((n) => …)` |
| `memoize` з ключем за першим аргументом | чужа відповідь | повний ключ |
| кеш без межі | пам'ять росте | LRU, `WeakMap` |
| великий об'єкт поруч із живою функцією | утримується через сусідку | власний блок, `null` |
| `new Function` зі «своїми» змінними | `ReferenceError` | аргументи |

---

## Коротко

```text
замикання = код функції + посилання на оточення, де її НАПИСАНО
замкнуто змінну, а не значення        знімок → нова const або параметр
новий виклик / блок / ітерація let → нова змінна
хто ділить змінну: де оголошено × скільки разів виконано
стрілка замикає ще й this, arguments
приватне: змінна у фабриці;   назовні — геттери й копії
once · memoize · debounce · curry: стан між викликами — у замиканні
застаріле = змінних дві;   чуже = змінна одна на всіх
живе, доки до неї є шлях;   контекст V8 — один на область
прибрати: таймери, слухачі, підписки, кеші
```

---

## Задачі для закріплення

70 задач від простих до складних. Спершу дайте відповідь, потім запустіть. У задачах «Напишіть» код під умовою — перевірка вашої функції; можливий розв'язок — у відповідях.

### Рівень 1. Основи

**1.** Що надрукує?

```js
const outer = () => {
  const x = 10;
  return () => x;
};
console.log(outer()());
```

**2.** Де шукають вільну змінну?

```js
const a = 1;
const read = () => a;
const run = (f) => {
  const a = 2;
  return f();
};
console.log(run(read));
```

**3.** Змінна чи значення?

```js
let x = 1;
const f = () => x;
x = 2;
console.log(f());
```

**4.** Два лічильники.

```js
const make = () => {
  let c = 0;
  return () => ++c;
};
const a = make(),
  b = make();
a();
a();
console.log(a(), b());
```

**5.** …а якщо змінна зовні?

```js
let c = 0;
const make = () => () => ++c;
const a = make(),
  b = make();
a();
a();
console.log(a(), b());
```

**6.** Назвіть вільні змінні стрілки: `(a) => { const b = 1; return a + b + c + Math.max(d, 0); }`.

**7.** Чи вплине зміна об'єкта?

```js
const o = { v: 1 };
const f = () => o.v;
o.v = 99;
console.log(f());
```

**8.** А заміна об'єкта?

```js
let o = { v: 1 };
const f = () => o;
const old = o;
o = { v: 2 };
console.log(f().v, old.v);
```

**9.** Затінення.

```js
const x = 'outer';
const f = () => {
  const x = 'inner';
  return () => x;
};
console.log(f()(), x);
```

**10.** Змінна оголошена нижче.

```js
const f = () => later;
const later = 'ok';
console.log(f());
```

**11.** Скільки разів виконається тіло `make`?

```js
let made = 0;
const make = () => {
  made++;
  return () => 1;
};
const f = make();
f();
f();
f();
console.log(made);
```

**12.** Чи дістанете `n` ззовні?

```js
const counter = (() => {
  let n = 0;
  return { up: () => ++n };
})();
counter.n = 50;
console.log(counter.up(), counter.n);
```

### Рівень 2. Цикли й оточення

**13.** `var`.

```js
const fs = [];
for (var i = 0; i < 3; i++) fs.push(() => i);
console.log(fs.map((f) => f()));
```

**14.** `let`.

```js
const fs = [];
for (let i = 0; i < 3; i++) fs.push(() => i);
console.log(fs.map((f) => f()));
```

**15.** `var` і зміна після циклу.

```js
const fs = [];
for (var i = 0; i < 2; i++) fs.push(() => i);
i = 100;
console.log(fs.map((f) => f()));
```

**16.** `var` лічильник, `const` у тілі.

```js
const fs = [];
for (var i = 0; i < 3; i++) {
  const own = i;
  fs.push(() => own);
}
console.log(fs.map((f) => f()));
```

**17.** `var` лічильник, `var` у тілі.

```js
const fs = [];
for (var i = 0; i < 3; i++) {
  var own = i;
  fs.push(() => own);
}
console.log(fs.map((f) => f()));
```

**18.** Таймери.

```js
for (var i = 0; i < 3; i++) setTimeout((n) => console.log(n, i), 0, i);
```

**19.** Функція змінює змінну ітерації.

```js
const fs = [];
for (let i = 0; i < 3; i++) fs.push(() => (i += 10));
console.log(fs[0](), fs[0](), fs[1]());
```

**20.** `for…of` з `const`.

```js
const fs = [];
for (const n of [1, 2]) fs.push(() => n * 10);
console.log(fs.map((f) => f()));
```

**21.** Скільки разів виконається цикл?

```js
let runs = 0;
for (let i = 0; i < 10; i++) {
  const jump = () => (i += 4);
  jump();
  runs++;
}
console.log(runs);
```

**22.** Блок і `switch`.

```js
const fs = [];
switch (1) {
  case 1:
    let n = 1;
    fs.push(() => n);
  case 2:
    n = 2;
    fs.push(() => n);
}
console.log(fs.map((f) => f()));
```

### Рівень 3. Приватне, `this`, тотожність

**23.** Знайдіть помилку.

```js
const make = () => {
  let n = 0;
  return { n, up: () => ++n };
};
const c = make();
c.up();
console.log(c.n);
```

**24.** Виправте геттером.

```js
const make = () => {
  let n = 0;
  return {
    get n() {
      return n;
    },
    up: () => ++n,
  };
};
const c = make();
c.up();
console.log(c.n);
```

**25.** Приватний масив.

```js
const make = () => {
  const l = [1];
  return { all: () => l };
};
const s = make();
s.all().length = 0;
console.log(s.all().length);
```

**26.** Відірваний метод: фабрика проти класу.

```js
const make = () => {
  let n = 5;
  return { get: () => n };
};
class A {
  n = 5;
  get() {
    return this?.n;
  }
}
const { get } = make();
const { get: lost } = new A();
console.log(get(), lost());
```

**27.** Стрілка в полі класу.

```js
class A {
  #p = 7;
  get = () => this.#p;
}
const { get } = new A();
console.log(get());
```

**28.** Чи та сама функція?

```js
const make = () => {
  const f = () => 1;
  return [f, f, () => 1];
};
const [a, b, c] = make();
console.log(a === b, a === c);
```

**29.** `new Function`.

```js
const n = 1;
try {
  console.log(new Function('return n')());
} catch (e) {
  console.log(e.name);
}
```

**30.** Чи зніметься слухач?

```js
const t = new EventTarget();
let n = 0;
const f = () => n++;
t.addEventListener('x', f);
t.addEventListener('x', f);
t.removeEventListener('x', f);
t.dispatchEvent(new Event('x'));
console.log(n);
```

**31.** `arguments` у стрілці.

```js
const f = function () {
  return () => arguments[0];
};
console.log(f('outer')('inner'));
```

**32.** Чому в консолі об'єкт із фабрики показує лише функції, і чи це вада?

### Рівень 4. Напишіть

**33.** `once(fn)`: виконати раз, далі віддавати той самий результат.

```js
let n = 0;
const f = once((x) => (n++, x * 2));
console.log(f(5), f(9), n);
```

**34.** `limit(fn, times)`: лише перші `times` викликів.

```js
const f = limit((x) => x * 2, 2);
console.log(f(1), f(2), f(3));
```

**35.** `makeId(prefix)`: `u-1`, `u-2`, …

```js
const u = makeId('u'),
  o = makeId('o');
console.log(u(), u(), o());
```

**36.** `partial(fn, ...first)`.

```js
console.log(partial((a, b, c) => [a, b, c], 1, 2)(3));
```

**37.** `curry(fn)` за `fn.length`.

```js
const add = curry((a, b, c) => a + b + c);
console.log(add(1)(2)(3), add(1, 2)(3), add(1)(2, 3));
```

**38.** `compose` справа наліво.

```js
console.log(
  compose(
    (x) => x + 1,
    (x) => x * 2,
  )(5),
);
```

**39.** `toggle(...values)`: щоразу наступне по колу.

```js
const next = toggle('on', 'off');
console.log(next(), next(), next());
```

**40.** `createStore(initial)` з `get`, `set`, `subscribe`, що повертає відписку.

```js
const s = createStore(0),
  log = [];
const off = s.subscribe((v) => log.push(v));
s.set(1);
off();
s.set(2);
console.log(log, s.get());
```

**41.** `memoize` для кількох аргументів через вкладені `Map`.

```js
let n = 0;
const area = memoize((w, h) => (n++, w * h));
console.log(area(2, 3), area(2, 3), area(3, 2), n);
```

**42.** `undoable(initial)`: `set`, `undo`, `value`.

```js
const d = undoable('a');
d.set('b');
d.set('c');
d.undo();
console.log(d.value());
```

### Рівень 5. Час

**43.** Коли прочитано?

```js
let x = 1;
setTimeout(() => console.log(x));
setTimeout(console.log, 0, x);
x = 2;
```

**44.** Застаріле значення.

```js
let state = 0;
const render = () => {
  const n = state;
  return () => (state = n + 1);
};
const add = render();
add();
add();
add();
console.log(state);
```

**45.** …і ліки.

```js
let state = 0;
const set = (f) => (state = f(state));
const render = () => () => set((n) => n + 1);
const add = render();
add();
add();
add();
console.log(state);
```

**46.** Скільки буде?

```js
let n = 0;
const add = async () => {
  n = n + (await 1);
};
Promise.all([add(), add(), add()]).then(() => console.log(n));
```

**47.** `debounce(fn, ms)`.

```js
const f = debounce(console.log, 10);
f(1);
f(2);
f(3);
```

**48.** Чому п'ять швидких кліків збережуть п'ять разів: `button.onclick = () => debounce(save, 300)()`?

**49.** `sequence()`: завдання по одному, у порядку додавання.

```js
const run = sequence(),
  log = [];
const wait = (ms, x) => () => new Promise((ok) => setTimeout(() => ok(log.push(x)), ms));
Promise.all([run(wait(20, 'a')), run(wait(1, 'b'))]).then(() => console.log(log));
```

**50.** `latest(fn)`: застарілі відповіді стають `undefined`.

```js
const f = latest((ms) => new Promise((ok) => setTimeout(ok, ms, ms)));
Promise.all([f(30), f(5)]).then((all) => console.log(all));
```

**51.** `rateLimit(times, ms)` повертає, чи можна ще. Час передайте функцією.

```js
let t = 0;
const ok = rateLimit(2, 100, () => t);
const log = [ok(), ok(), ok()];
t = 100;
log.push(ok());
console.log(log);
```

### Рівень 6. Пам'ять і складніше

**52.** Чи збереться `big`?

```js
const wait = () => new Promise((ok) => setTimeout(ok, 5));
let keep;
const ref = (() => {
  const big = { a: 1 };
  const n = big.a;
  keep = () => n;
  return new WeakRef(big);
})();
wait().then(() => {
  gc();
  console.log(ref.deref() === undefined, keep());
});
```

**53.** …а з сусідкою?

```js
const wait = () => new Promise((ok) => setTimeout(ok, 5));
let keep;
const ref = (() => {
  const big = { a: 1 };
  const n = big.a;
  const other = () => big;
  keep = () => n;
  return new WeakRef(big);
})();
wait().then(() => {
  gc();
  console.log(ref.deref() === undefined, keep());
});
```

**54.** …а якщо змінну обнулити?

```js
const wait = () => new Promise((ok) => setTimeout(ok, 5));
let keep;
const ref = (() => {
  let big = { a: 1 };
  const r = new WeakRef(big);
  const other = () => big;
  keep = () => 1;
  big = null;
  return r;
})();
wait().then(() => {
  gc();
  console.log(ref.deref() === undefined);
});
```

**55.** Замикання в заголовку циклу.

```js
const l = [];
for (let i = 0, f = () => i; i < 2; i++) l.push(f());
console.log(l);
```

**56.** Типове значення параметра.

```js
const x = 'out';
const f = (a = 1, g = () => a) => {
  a = 2;
  return g();
};
console.log(f());
```

**57.** …а з `var a` у тілі?

```js
const f = (a = 1, g = () => a) => {
  var a = 2;
  return [g(), a];
};
console.log(f());
```

**58.** Числа з функцій (Черч).

```js
const two = (f) => (x) => f(f(x)),
  three = (f) => (x) => f(f(f(x)));
const mul = (a, b) => (f) => a(b(f));
console.log(mul(two, three)((n) => n + 1)(0));
```

**59.** Рекурсія без імені.

```js
const fix = (g) => ((x) => g((n) => x(x)(n)))((x) => g((n) => x(x)(n)));
console.log(fix((self) => (n) => (n < 2 ? 1 : n * self(n - 1)))(5));
```

**60.** Перетворіть на «код + дані» без замикання: `const add = (n) => (x) => x + n`.

```js
const code = (env, x) => x + env.n;
const add = (n) => ({ code, env: { n } });
const add5 = add(5);
console.log(add5.code(add5.env, 1));
```

**61.** Лінива послідовність: перші п'ять парних квадратів.

```js
const from = (n) => ({ head: n, tail: () => from(n + 1) });
const filter = (s, p) =>
  p(s.head) ? { head: s.head, tail: () => filter(s.tail(), p) } : filter(s.tail(), p);
const map = (s, f) => ({ head: f(s.head), tail: () => map(s.tail(), f) });
const take = (s, n) => (n ? [s.head, ...take(s.tail(), n - 1)] : []);
console.log(
  take(
    map(
      filter(from(1), (n) => n % 2 === 0),
      (n) => n * n,
    ),
    5,
  ),
);
```

**62.** Мініатюрна реактивність: `signal` і `effect`.

```js
let active;
const signal = (v) => {
  const subs = new Set();
  return [
    () => (active && subs.add(active), v),
    (n) => {
      v = n;
      subs.forEach((f) => f());
    },
  ];
};
const effect = (f) => {
  active = f;
  f();
  active = undefined;
};
const [n, setN] = signal(1),
  log = [];
effect(() => log.push(n() * 2));
setN(5);
console.log(log);
```

**63.** Мініатюрний `useState`.

```js
const cells = [];
let i = 0;
const useState = (first) => {
  const at = i++;
  cells[at] ??= first;
  return [cells[at], (v) => (cells[at] = v)];
};
const App = () => {
  i = 0;
  const [a, setA] = useState(1);
  const [b] = useState('x');
  return { a, b, setA };
};
App().setA(5);
console.log(App().a, App().b);
```

### Рівень 7. Співбесіда

**64.** Поясніть замикання одним реченням і одним прикладом.

**65.** Чим замикання відрізняється від області видимості?

**66.** `sum(1)(2)(3)`, що перетворюється на число.

```js
console.log(+sum(1)(2)(3), sum(1)(2) + 10);
```

**67.** Чи може замикання спричинити витік, якщо в коді немає глобальних змінних?

**68.** Замикання чи `class` для ста тисяч точок на мапі?

**69.** Сервер: `let user;` угорі модуля, `app.use((req, res, next) => { user = req.user; next(); })`. Що не так?

**70.** Колега написав усі функції з порожнім списком вільних змінних. Чи варто так завжди?

### Відповіді

1. `10`

2. `1`

3. `2`

4. `3 1`

5. `3 4`

6. `c`, `d` і `Math`. `a` — параметр, `b` — власна.

7. `99`

8. `2 1`

9. `inner outer`

10. `ok`

11. `1`

12. `1 50`

13. `[ 3, 3, 3 ]`

14. `[ 0, 1, 2 ]`

15. `[ 100, 100 ]`

16. `[ 0, 1, 2 ]`

17. `[ 2, 2, 2 ]`

18. Результат:

   ```text
   0 3
   1 3
   2 3
   ```

   Перше число — аргумент, переданий під час циклу; друге — спільна змінна.

19. `10 20 11`

20. `[ 10, 20 ]`

21. `2`

   Замикання змінює змінну **цієї** ітерації, а її значення скопіюється в наступну: 0 → 5 → 10.

22. `[ 2, 2 ]`

   Увесь `switch` — одна область, тож змінна одна.

23. `0`

24. `1`

25. `0`

26. `5 undefined`

27. `7`

28. `true false`

29. `ReferenceError`

30. `0`

   Ту саму функцію двічі не додають, тож знято єдину.

31. `outer`

32. Стан лежить не в об'єкті, а в оточенні. Для захисту — добре, для налагодження — незручно: додайте метод `toJSON` чи `[Symbol.for('nodejs.util.inspect.custom')]`.

33. `10 10 1`

   ```js
   const once = (fn) => {
     let done = false,
       result;
     return (...args) => {
       if (!done) {
         result = fn(...args);
         done = true;
       }
       return result;
     };
   };
   ```

34. `2 4 undefined`

   ```js
   const limit = (fn, times) => {
     let left = times;
     return (...args) => (left-- > 0 ? fn(...args) : undefined);
   };
   ```

35. `u-1 u-2 o-1`

   ```js
   const makeId = (prefix) => {
     let last = 0;
     return () => `${prefix}-${++last}`;
   };
   ```

36. `[ 1, 2, 3 ]`

   ```js
   const partial =
     (fn, ...first) =>
     (...rest) =>
       fn(...first, ...rest);
   ```

37. `6 6 6`

   ```js
   const curry = (fn, ...got) =>
     got.length >= fn.length ? fn(...got) : (...more) => curry(fn, ...got, ...more);
   ```

38. `11`

   ```js
   const compose =
     (...fns) =>
     (x) =>
       fns.reduceRight((value, fn) => fn(value), x);
   ```

39. `on off on`

   ```js
   const toggle = (...values) => {
     let i = -1;
     return () => values[(i = (i + 1) % values.length)];
   };
   ```

40. `[ 1 ] 2`

   ```js
   const createStore = (state) => {
     const listeners = new Set();
     return {
       get: () => state,
       set: (next) => {
         state = next;
         listeners.forEach((fn) => fn(state));
       },
       subscribe: (fn) => {
         listeners.add(fn);
         return () => listeners.delete(fn);
       },
     };
   };
   ```

41. `6 6 6 2`

   ```js
   const memoize = (fn) => {
     const root = new Map(),
       RESULT = Symbol();
     return (...args) => {
       let node = root;
       for (const arg of args) {
         if (!node.has(arg)) node.set(arg, new Map());
         node = node.get(arg);
       }
       if (!node.has(RESULT)) node.set(RESULT, fn(...args));
       return node.get(RESULT);
     };
   };
   ```

42. `b`

   ```js
   const undoable = (value) => {
     const past = [];
     return {
       set: (next) => {
         past.push(value);
         value = next;
       },
       undo: () => {
         if (past.length) value = past.pop();
       },
       value: () => value,
     };
   };
   ```

43. Результат:

   ```text
   2
   1
   ```

   Стрілка читає змінну потім, а аргумент обчислено одразу.

44. `1`

45. `3`

46. `1`

   `n` прочитано до `await`: усі троє запам'ятали 0. `const one = await 1; n += one;` дасть 3.

47. `3`

   ```js
   const debounce = (fn, ms) => {
     let timer;
     return (...args) => {
       clearTimeout(timer);
       timer = setTimeout(fn, ms, ...args);
     };
   };
   ```

48. Кожен клік створює нову обгортку з власним `timer`; скасувати попередній нікому. Створіть обгортку поза обробником.

49. `[ 'a', 'b' ]`

   ```js
   const sequence = () => {
     let tail = Promise.resolve();
     return (task) => {
       const result = tail.then(task);
       tail = result.catch(() => {});
       return result;
     };
   };
   ```

50. `[ undefined, 5 ]`

   ```js
   const latest = (fn) => {
     let last = 0;
     return async (...args) => {
       const mine = ++last;
       const result = await fn(...args);
       return mine === last ? result : undefined;
     };
   };
   ```

51. `[ true, true, false, true ]`

   ```js
   const rateLimit = (times, ms, now = Date.now) => {
     let stamps = [];
     return () => {
       const t = now();
       stamps = stamps.filter((s) => t - s < ms);
       return stamps.length < times && Boolean(stamps.push(t));
     };
   };
   ```

52. `true 1`

53. `false 1`

54. `true`

55. `[ 0, 0 ]`

56. `2`

   Тіло не оголошувало власної `a`, тож це той самий параметр.

57. `[ 1, 2 ]`

   `var` із назвою параметра створює **окрему** змінну тіла, бо є типові значення.

58. `6`

59. `120`

60. `6`

61. `[ 4, 16, 36, 64, 100 ]`

62. `[ 2, 10 ]`

63. `5 x`

   `at` — власна в кожного виклику, `cells` та `i` — спільні. Звідси й правило сталого порядку хуків.

64. Функція тримає посилання на змінні місця, де її написано, і може читати й змінювати їх після завершення зовнішньої функції. Приклад — `makeCounter`.

65. Область — правило, **де** ім'я видно в тексті. Замикання — функція під час роботи, що тримає конкретний екземпляр такої області.

66. `6 13`

   ```js
   const sum = (a) => {
     const f = (b) => sum(a + b);
     f[Symbol.toPrimitive] = () => a;
     return f;
   };
   ```

67. Так: його тримає довгоживучий власник — таймер, слухач на `window`, незавершений проміс, кеш модуля.

68. Клас (або навіть типізовані масиви): методи один раз на прототипі, форма об'єктів однакова. Замикання дало б по функції на кожен метод кожної точки.

69. Змінна одна на всі одночасні запити: після першого ж `await` обробник може побачити чужого користувача. Тримайте в `req`, передавайте аргументом або беріть `AsyncLocalStorage`.

70. Для обчислень — чудово: усе видно з аргументів. Для обробників, обгорток і приватного стану замикання простіше за протягування даних крізь усі виклики.
