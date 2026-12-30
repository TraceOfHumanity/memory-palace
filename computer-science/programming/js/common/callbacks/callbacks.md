# Колбеки — функція, яку викличе хтось інший

Ви лишаєте майстрові номер телефону: «зателефонуйте, коли буде готово». Далі ви вільні, а **коли**, **скільки разів** і **з якими словами** подзвонити — вирішує майстер. Номер — це колбек. Уся сила колбеків у тому, що чекати не треба, а вся біль — у тому, що керування тепер не у вас.

Пов'язані нотатки: [помилки](../errors.md), [[Функції у JavaScript — зміст]], [asynchronous.md](../asynchronous/asynchronous.md) (проміси, `async`/`await`, цикл подій), [this.md](../this.md), [closures.md](../closures.md), [observer](../../patterns/observer.md).

Приклади — файли CommonJS у Node.js.

---

## 1. Що це таке

**Колбек** (*callback*) — функція, яку передають іншій функції як аргумент, щоб та її викликала. Особливого синтаксису немає: функція в JavaScript — звичайне значення, як число чи рядок.

```js
function execute(callback) {
  console.log('before');
  callback('Alex');
  console.log('after');
}

execute((name) => console.log(`callback: ${name}`));
```

```
before
callback: Alex
after
```

Ролей завжди дві:

| Роль | Хто | Що вирішує |
|---|---|---|
| **Автор колбека** | ви | **що** робити |
| **Той, хто викликає** | `execute`, `map`, `setTimeout`, браузер | **коли**, **скільки разів**, **з якими аргументами** й `this`, що робити з результатом |

Функцію, яка приймає або повертає функцію, називають **функцією вищого порядку**.

### 1.1. `fn` чи `fn()`

```js
const load = () => {
  console.log('loading');
  return 'data';
};
const run = (callback) => typeof callback;

console.log(run(load));
console.log(run(load()));
console.log(run(() => load()));
```

```
function
loading
string
function
```

`load` — сама функція, **номер телефону**. `load()` — результат, **дзвінок просто зараз**. Тому `setTimeout(save(), 1000)` збереже негайно, а через секунду не зробить нічого. Треба передати аргумент — загорніть: `() => save(id)`.

## 2. Договір колбека

Перш ніж писати колбек, дайте відповіді на сім запитань. Їх бракує майже в кожній помилці з колбеками.

1. Які **аргументи** й у якому порядку?
2. Що означає **повернене значення**?
3. **Скільки разів** викличуть: рівно раз, жодного, багато?
4. Викличуть **одразу** чи **пізніше**?
5. Куди подінеться **помилка**?
6. Яким буде **`this`**?
7. Як **скасувати**?

| Функція | Аргументи | Результат | Разів | Коли |
|---|---|---|---|---|
| `map` | значення, індекс, масив | новий елемент | на кожен елемент | одразу |
| `filter`, `find`, `some`, `every` | ті самі | істинне чи хибне | `find`, `some`, `every` — до відповіді | одразу |
| `reduce` | накопичене, значення, індекс, масив | нове накопичене | на кожен | одразу |
| `sort` | `a`, `b` | від'ємне, 0, додатне | невідомо скільки | одразу |
| `replace(re, fn)` | збіг, групи, позиція, рядок | заміна | на кожен збіг | одразу |
| `new Promise(fn)` | `resolve`, `reject` | ігнорується | 1 | **одразу** |
| `then(fn)` | значення | наступне значення | 0 або 1 | пізніше |
| `setTimeout(fn, ms, …args)` | ваші `args` | ігнорується | 0 або 1 | пізніше |
| `addEventListener` | подія | ігнорується | скільки завгодно | пізніше |
| `fs.readFile(path, fn)` | `error`, `data` | ігнорується | 1 | пізніше |

### 2.1. Зайві й забуті аргументи

JavaScript не перевіряє кількість аргументів. Це зручно (`map((x) => x * 2)` ігнорує індекс) і небезпечно:

```js
console.log(['1', '2', '3'].map(parseInt));
console.log(['1', '2', '3'].map(Number));
console.log(['1', '2', '3'].map((text) => parseInt(text, 10)));

console.log([3, 1, 2].sort((a, b) => a > b));
console.log([3, 1, 2].sort((a, b) => a - b));
console.log([1, 2].map((x) => { x * 2; }));
```

```
[ 1, NaN, NaN ]
[ 1, 2, 3 ]
[ 1, 2, 3 ]
[ 3, 1, 2 ]
[ 1, 2, 3 ]
[ undefined, undefined ]
```

- `parseInt` приймає `(текст, основа)`, а `map` передав **індекс** як основу: `parseInt('2', 1)`. Не передавайте чужу функцію напряму, якщо вона має необов'язкові параметри.
- `sort` чекає **число**. `true` стає 1, `false` — 0, а «менше» не буває ніколи.
- Фігурні дужки стрілки потребують `return`.

### 2.2. Договір порівнювача

`sort` — приклад колбека, від якого вимагають не лише форми, а й **узгодженості**: якщо `a` раніше за `b`, то `b` пізніше за `a`; якщо `a` раніше за `b`, а `b` раніше за `c`, то `a` раніше за `c`; на ті самі пари — та сама відповідь.

```js
const people = [
  { name: 'Cat', age: 30 },
  { name: 'Ann', age: 30 },
  { name: 'Bob', age: 25 },
];
const byAgeThenName = (a, b) => a.age - b.age || a.name.localeCompare(b.name);
console.log(people.toSorted(byAgeThenName).map((p) => p.name).join(' '));

let calls = 0;
console.log([3, undefined, 1].sort((a, b) => { calls++; return a - b; }), calls);
```

```
Bob Ann Cat
[ 1, 3, undefined ] 1
```

- `||` дає другий критерій: різниця віку 0 — хибне значення, тож вирішує ім'я.
- `undefined` порівнювач не бачить ніколи: такі елементи завжди йдуть у кінець.
- `sort(() => Math.random() - 0.5)` порушує договір: відповіді суперечать одна одній, і перестановки виходять **не рівноймовірні**. Для перемішування є алгоритм Фішера — Єйтса.

### 2.3. Колбек змінює те, що обходять

```js
const items = [1, 2, 3];
items.forEach((x) => {
  console.log(x);
  if (x === 1) items.push(4);
  if (x === 2) items.shift();
});
console.log(items);
```

```
1
2
4
[ 2, 3, 4 ]
```

`forEach` запам'ятав **довжину** (3) на початку, але читає елементи **наживо**. Тому додане в кінець саме по собі не обійдуть, а після `shift` усе зсунулося: трійку пропущено, а четвірка потрапила на її місце. `for…of` довжини не запам'ятовує, і `push` у ньому може тривати вічно. Правило: не змінюйте масив, який обходите, — зберіть новий.

## 3. Синхронні й асинхронні

**Синхронний** колбек виконується, **поки** працює функція, яка його отримала. **Асинхронний** — після того, як поточний код повністю закінчиться.

```js
console.log('1 start');
setTimeout(() => console.log('6 timer'));
Promise.resolve().then(() => console.log('5 promise'));
process.nextTick(() => console.log('4 nextTick'));
[1].forEach(() => console.log('2 forEach'));
console.log('3 end');
```

```
1 start
2 forEach
3 end
4 nextTick
5 promise
6 timer
```

| | Синхронний | Асинхронний |
|---|---|---|
| Приклади | `map`, `sort`, `replace`, `new Promise(fn)` | таймери, події користувача, файли, `then` |
| `try/catch` навколо виклику | ловить | **не ловить** |
| Повільний колбек | блокує | теж блокує, коли дійде черга |
| Змінні зовні | видно одразу після | ще не готові |

**Колбек не робить код асинхронним.** Асинхронність дає середовище: таймер, мережа, диск. Важкий цикл у колбеку таймера заморозить сторінку так само, як і без нього.

**Асинхронне значення не повернеш назад:**

```js
const loadUser = (callback) => setTimeout(() => callback({ name: 'Ann' }), 5);

const wrong = () => {
  let user;
  loadUser((value) => { user = value; });
  return user;
};
console.log(wrong());
loadUser((user) => console.log(user.name));
```

```
undefined
Ann
```

`return` відпрацював раніше, ніж прийшли дані. Усе, що залежить від результату, має жити **всередині** колбека або після `await`.

### 3.1. Хто насправді чекає

JavaScript виконує ваш код в одному потоці. Чекає не він:

| Що чекаємо | Хто чекає |
|---|---|
| Мережа | операційна система; вона повідомить, що дані прийшли |
| Файли, `dns.lookup`, `crypto.pbkdf2`, стиснення | пул потоків `libuv` (типово 4 потоки) |
| Таймер | цикл подій звіряє годинник |
| Клік | браузер |

Готово — отже, колбек стає **в чергу**. Цикл подій бере його лише тоді, коли стек порожній. Самі колбеки ніколи не виконуються одночасно, тому двом колбекам не потрібен замок навколо `count += 1`. Але між **двома** колбеками світ може змінитися: перевірили залишок в одному, списали в іншому — і маєте гонку.

Коло циклу подій у Node: **таймери → введення-виведення → `setImmediate` → закриття**. Після **кожного** колбека спорожнюють чергу `nextTick`, потім мікрозадачі.

```js
const fs = require('node:fs');

fs.readFile(__filename, () => {
  setTimeout(() => console.log('5 timeout'));
  setImmediate(() => console.log('4 immediate'));
  Promise.resolve().then(() => console.log('3 promise'));
  process.nextTick(() => console.log('2 nextTick'));
  console.log('1 file is ready');
});
```

```
1 file is ready
2 nextTick
3 promise
4 immediate
5 timeout
```

Усередині колбека файла `setImmediate` завжди випереджає таймер: його фаза — наступна. З головного файла їхній порядок не гарантований. Ще одна відмінність: в ES-модулі верхній рівень сам виконується як мікрозадача, тому там `promise` надрукується **раніше** за `nextTick`.

### 3.2. Повільний колбек затримує всіх

```js
const start = performance.now();
setTimeout(() => {
  const late = performance.now() - start;
  console.log('asked 10 ms, waited 100 or more:', late >= 100);
}, 10);
while (performance.now() - start < 100);
```

```
asked 10 ms, waited 100 or more: true
```

Для сервера це означає, що важкий обрахунок в одному запиті зупинив **усі** запити. Вихід — поділити роботу на шматки через `setImmediate` або винести у `Worker`.

## 4. Передати колбекові власні дані

Той, хто викликає, дає **свої** аргументи. Додати ваші можна чотирма способами:

```js
const greet = (greeting, name) => console.log(`${greeting}, ${name}`);
const call = (callback) => callback('Ann');

call((name) => greet('Hi', name));
call(greet.bind(null, 'Hello'));
const greetWith = (greeting) => (name) => greet(greeting, name);
call(greetWith('Hey'));
setTimeout(greet, 0, 'Bye', 'Ann');
```

```
Hi, Ann
Hello, Ann
Hey, Ann
Bye, Ann
```

Перший — **замикання** — найгнучкіший і найчитабельніший. Воно запам'ятовує **змінну**, а не її значення: класична пастка `var` у циклі розібрана в [closures.md](../closures.md).

**`this`.** Переданий метод губить об'єкт: `setTimeout(user.save)`. Ліки — `() => user.save()`; усі тонкощі в [this.md](../this.md), розділ 11.

## 5. `forEach` і асинхронність

```js
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const main = async () => {
  [1, 2].forEach(async (n) => {
    await wait(5);
    console.log('forEach', n);
  });
  console.log('after forEach');
  await wait(15);

  for (const n of [1, 2]) {
    await wait(1);
    console.log('for...of', n);
  }
  console.log('after for...of');

  console.log(await Promise.all([1, 2].map(async (n) => n * 10)));
  console.log([1, 2].filter(async () => false));
};
main();
```

```
after forEach
forEach 1
forEach 2
for...of 1
for...of 2
after for...of
[ 10, 20 ]
[ 1, 2 ]
```

`forEach` **ігнорує** повернене, а `async`-функція повертає проміс — його ніхто не чекає, і помилка в ньому стане необробленою. `filter`, `some`, `find` ще підступніші: проміс — об'єкт, отже завжди «істина». З `forEach` також не вийти достроково: `return` завершує лише один виклик, `break` заборонено. Потрібно вийти — `for…of`, `some` або `find`.

## 6. Домовленість Node.js: спершу помилка

```js
const fs = require('node:fs');

const readConfig = (path, callback) => {
  fs.readFile(path, 'utf8', (error, text) => {
    if (error) return callback(error);
    let config;
    try {
      config = JSON.parse(text);
    } catch (parseError) {
      return callback(parseError);
    }
    callback(null, config);
  });
};

readConfig('missing.json', (error, config) => {
  console.log(error.code, config);
});
```

```
ENOENT undefined
```

Правила:

1. Колбек — **останній** параметр.
2. Його перший аргумент — помилка або `null`.
3. Помилку перевіряють **першою** і роблять `return`, інакше код піде далі без даних.
4. Кличуть **рівно один раз**.
5. Кличуть **завжди асинхронно**.
6. Асинхронну помилку **передають**, а не кидають. Кидають лише за хибне використання: колбек — не функція.

## 7. Помилки

### 7.1. Чому `try/catch` не допоміг

```js
process.once('uncaughtException', (error) => console.log('process:', error.message));

try {
  [1].forEach(() => { throw new Error('sync'); });
} catch (error) {
  console.log('caught:', error.message);
}

try {
  setTimeout(() => { throw new Error('async'); });
} catch (error) {
  console.log('never');
}
console.log('try is over');
```

```
caught: sync
try is over
process: async
```

Виняток піднімається **стеком викликів**. Коли таймер спрацює, `try` давно закінчився, і під колбеком у стеку лише цикл подій. У Node необроблена помилка завершує процес. `try` має стояти **всередині** колбека.

### 7.2. Подвійний виклик

```js
const bad = (text, callback) => {
  try {
    callback(null, JSON.parse(text));
  } catch (error) {
    callback(error);
  }
};
const good = (text, callback) => {
  let value;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return callback(error);
  }
  callback(null, value);
};

const show = (error, value) => {
  console.log('called with', error ? error.message : value);
  if (!error) throw new Error('bug in callback');
};
bad('1', show);
try {
  good('1', show);
} catch (error) {
  console.log('outside:', error.message);
}
```

```
called with 1
called with bug in callback
called with 1
outside: bug in callback
```

У `bad` колбек викликано **двічі**: помилку самого колбека прийнято за помилку розбору. Уявіть, що там списання грошей. Правило: **виклик колбека — поза `try`**.

### 7.3. `async`-функція там, де її не чекають

```js
const { EventEmitter } = require('node:events');
process.on('unhandledRejection', (error) => console.log('unhandled:', error.message));

const plain = new EventEmitter();
plain.on('save', async () => { throw new Error('lost'); });
try {
  plain.emit('save');
} catch {
  console.log('never');
}

const careful = new EventEmitter({ captureRejections: true });
careful.on('error', (error) => console.log('error event:', error.message));
careful.on('save', async () => { throw new Error('delivered'); });
careful.emit('save');

const stuck = new Promise(async () => { throw new Error('executor'); });
const settled = Promise.race([stuck, new Promise((resolve) => setTimeout(resolve, 20, 'still pending'))]);
settled.then(console.log);
```

```
error event: delivered
unhandled: lost
unhandled: executor
still pending
```

`async`-функція **ніколи не кидає** — вона повертає відхилений проміс. Хто кличе колбек і не дивиться на результат, той помилки не побачить. Без обробника `unhandledRejection` Node завершив би процес. Те саме з `addEventListener`, `setInterval`, `forEach`, а `new Promise(async …)` ще й зависає назавжди. Тому в такому колбеку `try/catch` має охоплювати **все тіло**.

### 7.4. Збій чи помилка в коді

- **Збій** — файла немає, мережа впала, введено хибне. Його очікують і **передають** у колбек.
- **Помилка в коді** — `undefined.name`. Її не «обробляють»: хай падає, а процес перезапустять.

Передаючи збій нагору, додайте зміст і збережіть причину:

```js
const fs = require('node:fs');
const readSettings = (path, callback) => {
  fs.readFile(path, 'utf8', (error, text) => {
    if (error) return callback(new Error('settings are not available', { cause: error }));
    callback(null, text);
  });
};
readSettings('missing.json', (error) => console.log(error.message, '<-', error.cause.code));
```

```
settings are not available <- ENOENT
```

## 8. «То одразу, то потім»: Zalgo

Функція, що кличе колбек інколи синхронно, а інколи ні, — найпідступніша:

```js
const cache = new Map();
const zalgo = (key, callback) => {
  if (cache.has(key)) return callback(cache.get(key));
  setTimeout(() => {
    cache.set(key, key.toUpperCase());
    callback(cache.get(key));
  });
};
const steady = (key, callback) => {
  if (cache.has(key)) return queueMicrotask(() => callback(cache.get(key)));
  zalgo(key, callback);
};

const test = (name, fn, next) => {
  const order = [];
  fn('a', () => order.push('callback'));
  order.push('after');
  setTimeout(() => {
    console.log(name.padEnd(14), order.join(' > '));
    next?.();
  }, 5);
};
test('zalgo, first', zalgo, () => test('zalgo, cached', zalgo, () => test('steady, cached', steady)));
```

```
zalgo, first   after > callback
zalgo, cached  callback > after
steady, cached after > callback
```

Порядок залежав від кешу: у тестах працює, а в людей ні. **Завжди синхронно або завжди асинхронно.** Відкласти: `queueMicrotask(fn)`, у Node ще `process.nextTick(fn, …args)`. Проміси цю хворобу вилікували: `then` ніколи не кличе одразу.

## 9. Піраміда й порядок дій

Три залежні кроки — і код повзе праворуч:

```js
getUser(id, (error, user) => {
  if (error) return done(error);
  getOrders(user, (error, orders) => {
    if (error) return done(error);
    getDetails(orders[0], (error, details) => {
      if (error) return done(error);
      done(null, details);
    });
  });
});
```

Лихо не у відступах. Перевірка помилки повторюється на кожному рівні, а `for`, `try`, `return` більше не працюють. Ліки за силою: винести кроки в **названі функції**; узяти помічника нижче; перейти на проміси.

### 9.1. Послідовно, паралельно, з обмеженням

```js
const series = (tasks, done) => {
  const results = [];
  const next = (index) => {
    if (index === tasks.length) return done(null, results);
    tasks[index]((error, value) => {
      if (error) return done(error);
      results.push(value);
      next(index + 1);
    });
  };
  next(0);
};

const parallel = (tasks, limit, done) => {
  const results = [];
  let started = 0;
  let finished = 0;
  let failed = false;
  if (tasks.length === 0) return done(null, results);
  const start = () => {
    if (failed || started === tasks.length) return;
    const index = started++;
    tasks[index]((error, value) => {
      if (failed) return;
      if (error) {
        failed = true;
        return done(error);
      }
      results[index] = value;
      if (++finished === tasks.length) return done(null, results);
      start();
    });
  };
  for (let i = 0; i < Math.min(limit, tasks.length); i++) start();
};

const log = [];
const task = (name, ms) => (callback) => {
  log.push(`+${name}`);
  setTimeout(() => {
    log.push(`-${name}`);
    callback(null, name);
  }, ms);
};
const fail = (callback) => setTimeout(callback, 5, new Error('no network'));
const make = () => [task('a', 60), task('b', 20), task('c', 5)];

series(make(), (error, results) => {
  console.log('series  ', log.splice(0).join(' '), results);
  parallel(make(), 2, (error, results) => {
    console.log('limit 2 ', log.splice(0).join(' '), results);
    parallel([task('a', 20), fail], 2, (error, results) => console.log('failure ', error.message, results));
  });
});
```

```
series   +a -a +b -b +c -c [ 'a', 'b', 'c' ]
limit 2  +a +b -b +c -c -a [ 'a', 'b', 'c' ]
failure  no network undefined
```

Три ідеї варті того, щоб написати це руками бодай раз:

- результат кладуть за **індексом**, бо закінчать у довільному порядку;
- кінець упізнають за **лічильником**, а не за останнім завданням;
- прапорець `failed` береже від другого виклику `done`. Решта завдань при цьому **не скасовується**.

### 9.2. Черга з обмеженням

`parallel` знає всі завдання наперед. На практиці вони надходять поступово:

```js
const createQueue = (worker, limit) => {
  const waiting = [];
  let active = 0;
  const next = () => {
    while (active < limit && waiting.length > 0) {
      const { item, callback } = waiting.shift();
      active++;
      worker(item, (error, value) => {
        active--;
        queueMicrotask(next);
        callback(error, value);
      });
    }
  };
  return {
    push(item, callback) {
      waiting.push({ item, callback });
      next();
      return waiting.length;
    },
  };
};

let now = 0;
let peak = 0;
const download = (name, callback) => {
  peak = Math.max(peak, ++now);
  setTimeout(() => {
    now--;
    callback(null, name.toUpperCase());
  }, 10);
};
const queue = createQueue(download, 2);
const results = [];
for (const name of ['a', 'b', 'c', 'd', 'e']) {
  const size = queue.push(name, (error, value) => {
    results.push(value);
    if (results.length === 5) console.log(results.join(''), 'peak', peak);
  });
  console.log(name, 'waiting', size);
}
```

```
a waiting 0
b waiting 0
c waiting 1
d waiting 2
e waiting 3
ABCDE peak 2
```

`next` заплановано **до** виклику `callback`: якщо той кине виняток, черга не зупиниться. А число, яке повертає `push`, — це **зворотний тиск** (*backpressure*): коли воно росте, джерело має сповільнитися, інакше черга з'їсть пам'ять.

## 10. Недовіра: колбек у чужих руках

Віддавши функцію чужому коду, ви сподіваєтеся, що її викличуть. А її можуть викликати двічі, ніколи, запізно, без помилки. Це **інверсія керування**. Захист — обгортки:

```js
const once = (fn) => {
  let called = false;
  let result;
  return function (...args) {
    if (called) return result;
    called = true;
    result = fn.apply(this, args);
    return result;
  };
};
const withTimeout = (fn, ms) => {
  const safe = once(fn);
  const timer = setTimeout(() => safe(new Error('timeout')), ms);
  return (...args) => {
    clearTimeout(timer);
    safe(...args);
  };
};

const show = (error, value) => console.log(error ? error.message : value);
const twice = (callback) => { callback(null, 'paid'); callback(null, 'paid'); };
const silent = () => {};
const quick = (callback) => setTimeout(callback, 1, null, 'quick');

twice(once(show));
silent(withTimeout(show, 30));
quick(withTimeout(show, 200));
```

```
paid
quick
timeout
```

Проміс дає це задарма: завершується **раз**, завжди асинхронно, помилку не губить, і — головне — **повертає керування**: ви отримуєте об'єкт і самі вирішуєте, що з ним робити.

## 11. Колбек ↔ проміс

```js
const util = require('node:util');

const divide = (a, b, callback) => {
  setTimeout(() => (b === 0 ? callback(new RangeError('zero')) : callback(null, a / b)));
};
const promisify = (fn) => function (...args) {
  return new Promise((resolve, reject) => {
    fn.call(this, ...args, (error, value) => (error ? reject(error) : resolve(value)));
  });
};
const callbackify = (fn) => (...args) => {
  const callback = args.pop();
  fn(...args).then(
    (value) => process.nextTick(callback, null, value),
    (error) => process.nextTick(callback, error),
  );
};

const main = async () => {
  console.log(await promisify(divide)(6, 3));
  await promisify(divide)(1, 0).catch((error) => console.log(error.name));
  console.log(await util.promisify(divide)(8, 2));

  class Store {
    value = 5;
    read(callback) { callback(null, this.value); }
  }
  const store = new Store();
  await util.promisify(store.read)().catch((error) => console.log(error.message));
  console.log(await util.promisify(store.read).call(store));
  console.log(await util.promisify((callback) => callback(null, 'first', 'second'))());

  callbackify(async (x) => x * 2)(21, (error, value) => console.log(error, value));
};
main();
```

```
2
RangeError
4
Cannot read properties of undefined (reading 'value')
5
first
null 42
```

Пастки: метод губить `this`; `promisify` бере лише **перше** значення; годиться він тільки для «помилка першою» й **одного** виклику. Події й `setInterval` у проміс не загортають: проміс завершується раз. У Node спершу шукайте готове: `node:fs/promises`, `node:timers/promises`, `events.once`.

Чому в `callbackify` стоїть `nextTick`? Щоб помилка **всередині колбека** не стала відхиленням проміса, а впала як звичайний виняток.

**Проміси не скасували колбеків:** `then` приймає саме їх. Змінилося те, хто гарантує правила.

## 12. Події: колбек, який кличуть багато разів

```js
const { EventEmitter, once } = require('node:events');

const emitter = new EventEmitter();
const onSave = (id) => console.log('saved', id);
emitter.on('save', onSave);
emitter.once('save', () => console.log('only first time'));

console.log('before emit');
emitter.emit('save', 1);
console.log('after emit');
emitter.emit('save', 2);
emitter.off('save', onSave);
console.log('has listeners:', emitter.emit('save', 3));

try {
  emitter.emit('error', new Error('nobody listens'));
} catch (error) {
  console.log(error.message);
}

once(emitter, 'ready').then(([value]) => console.log('ready', value));
emitter.emit('ready', 42);
```

```
before emit
saved 1
only first time
after emit
saved 2
has listeners: false
nobody listens
ready 42
```

- `emit` кличе слухачів **синхронно**, у порядку додавання.
- Подія `'error'` без слухача **кидає** виняток.
- Якщо слухач `EventEmitter` упав, наступні не виконаються. У DOM інакше: помилку покажуть, а решта слухачів спрацює.
- Зняти можна лише **ту саму** функцію. Стрілку, написану на місці, не знімеш.

У браузері найзручніше знімати сигналом — одним рухом усі:

```js
const controller = new AbortController();
const { signal } = controller;
button.addEventListener('click', save, { signal });
window.addEventListener('resize', layout, { signal });
input.addEventListener('focus', hint, { once: true, signal });
controller.abort();
```

**Витік пам'яті:** доки слухач або `setInterval` живий, живе й усе його замикання. Компонент зник, а слухач на `window` лишився — пам'ять не звільниться. `MaxListenersExceededWarning` у Node (понад 10 слухачів однієї події) зазвичай каже саме про це.

### 12.1. Об'єкт замість функції

`addEventListener` приймає не лише функцію, а й об'єкт із методом `handleEvent`. Тоді `this` — сам об'єкт, нічого прив'язувати не треба, а зняти слухача легко:

```js
class Counter {
  count = 0;
  handleEvent(event) {
    this.count++;
    console.log(event.type, this.count);
  }
}
const target = new EventTarget();
const counter = new Counter();
target.addEventListener('tick', counter);
target.addEventListener('tick', counter);
target.dispatchEvent(new Event('tick'));
target.removeEventListener('tick', counter);
target.dispatchEvent(new Event('tick'));
```

```
tick 1
```

Додали двічі, а спрацювало раз: `EventTarget` не повторює того самого слухача. `EventEmitter` у Node **повторює**.

### 12.2. Події як цикл

Потік подій можна не слухати, а **читати** — асинхронним ітератором:

```js
const { EventEmitter, on } = require('node:events');

const source = new EventEmitter();
setTimeout(() => {
  source.emit('data', 'a');
  source.emit('data', 'b');
  source.emit('end');
}, 5);

const main = async () => {
  for await (const [chunk] of on(source, 'data', { close: ['end'] })) {
    console.log('got', chunk);
  }
  console.log('finished');
};
main();
```

```
got a
got b
finished
```

Повернулися `for`, `break` і `try/catch`. Слухачів ітератор зніме сам. Події, які прийшли, поки ви обробляли попередню, чекають у буфері — він не обмежений.

### 12.3. Зворотний тиск у потоках

```js
const { Writable } = require('node:stream');

const slow = new Writable({
  highWaterMark: 4,
  write(chunk, encoding, callback) {
    setTimeout(() => {
      console.log('written', chunk.toString());
      callback();
    }, 5);
  },
});
console.log('room left:', slow.write('ab'));
console.log('room left:', slow.write('cd'));
slow.once('drain', () => console.log('drain: continue'));
```

```
room left: true
room left: false
written ab
written cd
drain: continue
```

Тут два колбеки в різні боки. `callback()` усередині `write` каже потокові «готовий до наступного шматка». `false` від `slow.write` і подія `drain` кажуть вам «зачекайте» і «можна далі». Забудете `callback()` — потік замовкне без жодної помилки. Писати це руками рідко треба: `pipeline` з `node:stream/promises` усе узгодить сам.

## 13. Таймери

- `setTimeout(fn, ms)` — «**не раніше** ніж через `ms`», а не «рівно».
- `setInterval` не чекає на асинхронну роботу всередині: повільні запити накладуться. Надійніше — наступний `setTimeout` наприкінці попереднього кроку.
- Затримка понад 2³¹−1 мс (близько 24,8 доби) переповнюється: колбек спрацює майже одразу.
- `clearTimeout` до спрацювання — колбека не буде ніколи.

```js
const poll = (work, ms) => {
  let timer;
  let stopped = false;
  const step = () => {
    work((again) => {
      if (again && !stopped) timer = setTimeout(step, ms);
    });
  };
  step();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
};

let count = 0;
poll((done) => {
  setTimeout(() => {
    console.log('tick', ++count);
    done(count < 3);
  }, 5);
}, 1);
```

```
tick 1
tick 2
tick 3
```

### 13.1. Рідше викликати: debounce і throttle

- **Debounce** — «коли заспокоїться»: пошук під час друкування.
- **Throttle** — «не частіше ніж»: прокрутка, рух миші.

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
  let last = -Infinity;
  return function (...args) {
    const now = performance.now();
    if (now - last < ms) return;
    last = now;
    fn.apply(this, args);
  };
};

const search = debounce((text) => console.log('search', text), 30);
const scroll = throttle((y) => console.log('scroll', y), 1000);
for (const text of ['c', 'ca', 'cat']) search(text);
for (const y of [0, 10, 20]) scroll(y);
```

```
scroll 0
search cat
```

## 14. Довгі ланцюги: стек і цикл подій

Стиль, у якому результат не повертають, а передають далі, зветься **CPS** (*continuation-passing style*): `add(1, 2, (sum) => …)`. Синхронний колбек, що запускає наступний крок, щоразу поглиблює стек:

```js
const each = (total, step, done) => {
  const next = (i) => (i === total ? done(i) : step(i, () => next(i + 1)));
  next(0);
};

try {
  each(100000, (i, callback) => callback(), () => console.log('never'));
} catch (error) {
  console.log(error.name);
}

each(100000, (i, callback) => (i % 1000 === 0 ? setImmediate(callback) : callback()), (n) => console.log('done', n));
```

```
RangeError
done 100000
```

Відкладений виклик починає **новий** стек. `setImmediate` і `setTimeout` ще й дають циклові подій обслужити інших. А `queueMicrotask` стек рятує, але чергу не відпускає: нескінченний ланцюг мікрозадач заморозить сторінку.

**Контекст запиту.** У стеку асинхронного колбека немає того, хто його замовив. У Node «чий це запит» проносить `AsyncLocalStorage`:

```js
const { AsyncLocalStorage } = require('node:async_hooks');
const request = new AsyncLocalStorage();
const log = (text) => console.log(`[${request.getStore().id}] ${text}`);

for (const id of ['A', 'B']) {
  request.run({ id }, () => {
    log('start');
    setTimeout(() => log('end'), 5);
  });
}
```

```
[A] start
[B] start
[A] end
[B] end
```

### 14.1. Коли контекст губиться

`AsyncLocalStorage` іде за тим, хто **запланував** колбек. Якщо ви складаєте колбеки у власний масив, а потім кличете всі разом, контекст буде від останнього:

```js
const { AsyncLocalStorage } = require('node:async_hooks');
const request = new AsyncLocalStorage();

const batch = [];
const add = (callback) => {
  batch.push(callback);
  if (batch.length === 2) setTimeout(() => batch.splice(0).forEach((fn) => fn()));
};
const report = (label) => () => console.log(label, request.getStore());

request.run('A', () => add(report('A sees')));
request.run('B', () => add(report('B sees')));

setTimeout(() => {
  request.run('A', () => add(AsyncLocalStorage.bind(report('bound A sees'))));
  request.run('B', () => add(AsyncLocalStorage.bind(report('bound B sees'))));
}, 10);
```

```
A sees B
B sees B
bound A sees A
bound B sees B
```

`AsyncLocalStorage.bind` запам'ятовує контекст у мить, коли колбек **віддали**. Це потрібно в пулах з'єднань, чергах і групуванні запитів.

## 15. TypeScript, React, Vue

**TypeScript.** Описуйте договір типом:

```ts
type Callback<T> = (error: Error | null, value?: T) => void;
declare function each<T>(items: T[], fn: (item: T, index: number) => void): void;

each(['a'], (item) => item.length);
each(['a'], () => 1);
```

- Колбек може мати **менше** параметрів, ніж дають, — це не помилка.
- Тип `() => void` означає «результат **проігнорують**», тож функція, яка щось повертає, підходить.
- Не робіть параметри колбека необов'язковими «про запас»: `(item: T, index?: number)` каже, що індексу може **не бути**, і всім доведеться це перевіряти.

**React.** Дитина повідомляє батькові колбеком: `<Search onChange={setQuery} />`.

- `onClick={save()}` викличе під час малювання; треба `onClick={save}` або `onClick={() => save(id)}`.
- **Застаріле замикання:** колбек `setInterval` бачить `count` з того малювання, коли його створено. Ліки: `setCount((c) => c + 1)`.
- `useEffect` повертає колбек **прибирання**: там знімають слухачів і таймери.
- `useCallback` зберігає **ту саму** функцію між малюваннями. Потрібен, коли її порівнюють: `memo`, залежності ефекту.

**Vue.** Замість передавання функції дитина кличе `emit('save', id)`, а батько пише `@save="onSave"`.

## 16. `next`: колбек, що веде ланцюг

У вебсерверах (Express та подібних) кожен обробник отримує `next` — колбек «передай далі». Обробник сам вирішує: продовжити, зупинити чи повідомити про помилку.

```js
const createApp = () => {
  const handlers = [];
  return {
    use: (handler) => handlers.push(handler),
    handle(request, done) {
      const run = (index, error) => {
        const handler = handlers[index];
        if (!handler) return done(error);
        const next = (nextError) => run(index + 1, nextError);
        const isErrorHandler = handler.length === 4;
        if (Boolean(error) !== isErrorHandler) return run(index + 1, error);
        try {
          if (error) handler(error, request, console.log, next);
          else handler(request, console.log, next);
        } catch (thrown) {
          next(thrown);
        }
      };
      run(0);
    },
  };
};

const app = createApp();
app.use((request, send, next) => { request.user = request.token === 'ok' ? 'Ann' : null; next(); });
app.use((request, send, next) => (request.user ? next() : next(new Error('401'))));
app.use((request, send, next) => send(`hello ${request.user}`));
app.use((error, request, send, next) => send(`failed ${error.message}`));

app.handle({ token: 'ok' }, () => {});
app.handle({ token: 'no' }, () => {});
```

```
hello Ann
failed 401
```

- Немає `next()` і немає відповіді — запит **зависне**. Це найчастіша помилка.
- Після `next()` функція **триває**. Забутий `return` — і відповідь надішлють двічі.
- Обробник помилок упізнають за **чотирма параметрами**: `length` функції стає частиною договору.
- `try` тут охоплює і виклик `next`, тож виняток із `done` запустив би ланцюг помилок удруге. Тому `done` не повинен кидати.

Якщо `next` повертає проміс, виходить «цибуля» (Koa): код після `await next()` виконується на зворотному шляху.

```js
const compose = (layers) => (context) => {
  const run = async (index) => {
    if (index < layers.length) await layers[index](context, () => run(index + 1));
  };
  return run(0);
};

compose([
  async (context, next) => { console.log('> log'); await next(); console.log('< log', context.body); },
  async (context, next) => { console.log('  > auth'); await next(); console.log('  < auth'); },
  async (context) => { context.body = 'page'; console.log('    page'); },
])({});
```

```
> log
  > auth
    page
  < auth
< log page
```

## 17. Скасування

«Не викликай мене більше» — запитання 7 з договору. Сучасна відповідь — `AbortSignal`:

```js
const delay = (ms, { signal }, callback) => {
  if (signal?.aborted) return queueMicrotask(() => callback(signal.reason));
  const onAbort = () => {
    clearTimeout(timer);
    callback(signal.reason);
  };
  const timer = setTimeout(() => {
    signal?.removeEventListener('abort', onAbort);
    callback(null, 'done');
  }, ms);
  signal?.addEventListener('abort', onAbort, { once: true });
};

const show = (label) => (error, value) => console.log(label, error ? error.name : value);
const controller = new AbortController();
delay(5, {}, show('no signal:'));
delay(1000, { signal: controller.signal }, show('by hand:'));
delay(1000, { signal: AbortSignal.timeout(40) }, show('by time:'));
setTimeout(() => controller.abort(), 20);
```

```
no signal: done
by hand: AbortError
by time: TimeoutError
```

Чотири обов'язки: перевірити, чи не скасовано **ще до початку**; зупинити саму роботу; викликати колбек **один** раз; зняти слухача після успіху, бо сигнал може жити довше за операцію.

**Застаріла відповідь.** Якщо зупинити роботу не можна, ігноруйте її результат:

```js
const answers = { ca: 30, cat: 5 };
const request = (text, callback) => setTimeout(callback, answers[text], `results for ${text}`);

let latest = 0;
const search = (text) => {
  const mine = ++latest;
  request(text, (result) => console.log(mine === latest ? `show ${result}` : `skip ${result}`));
};
search('ca');
search('cat');
```

```
show results for cat
skip results for ca
```

Без перевірки пізня відповідь на `ca` затерла б правильну.

## 18. Від колбека до `await`

`await` — той самий колбек, тільки пише його рушій: «решта функції» стає продовженням. Доведімо це, зробивши `await` власноруч із генератора:

```js
const run = (makeGenerator) => new Promise((resolve, reject) => {
  const iterator = makeGenerator();
  const step = (method, input) => {
    let result;
    try {
      result = iterator[method](input);
    } catch (error) {
      return reject(error);
    }
    if (result.done) return resolve(result.value);
    Promise.resolve(result.value).then(
      (value) => step('next', value),
      (error) => step('throw', error),
    );
  };
  step('next');
});

const later = (value) => new Promise((resolve) => setTimeout(resolve, 5, value));

run(function* () {
  const a = yield later(2);
  const b = yield later(3);
  try {
    yield Promise.reject(new Error('oops'));
  } catch (error) {
    console.log('caught', error.message);
  }
  return a * b;
}).then(console.log);
```

```
caught oops
6
```

`yield` зупиняє функцію й віддає проміс. `step` чекає на нього звичайним колбеком і повертає значення всередину. `throw` заносить помилку туди, де стоїть `yield`, — тому `try/catch` знову працює. Еволюція така: **колбек → проміс → генератор із помічником → `async`/`await`**, і кожен крок ховає ту саму «решту програми».

Коли `resolve` треба викликати ззовні конструктора, є `Promise.withResolvers()`:

```js
const { EventEmitter } = require('node:events');
const socket = new EventEmitter();
const { promise, resolve, reject } = Promise.withResolvers();
socket.once('open', resolve);
socket.once('error', reject);
promise.then((id) => console.log('connected', id));
socket.emit('open', 7);
```

```
connected 7
```

## 19. Колбеки браузера

| Функція | Коли кличе | Для чого |
|---|---|---|
| `requestAnimationFrame` | перед наступним малюванням, раз | анімація |
| `requestIdleCallback` | коли браузер вільний; дає залишок часу | неважливе; у Safari може не бути |
| `MutationObserver` | мікрозадача, пакет змін | змінився DOM |
| `ResizeObserver` | після розкладки, перед малюванням | змінився розмір елемента |
| `IntersectionObserver` | асинхронно, пакетом; **і одразу після `observe`** | елемент з'явився на екрані |

Спостерігачі дають **масив** записів, а не один, і знімаються через `disconnect()`. Для `touchstart` і `wheel` вказуйте `{ passive: true }`: ви обіцяєте не кликати `preventDefault`, і прокрутка не чекає на ваш колбек.

**Один клік — два порядки.** На кнопці два слухачі, кожен ставить мікрозадачу:

```js
button.addEventListener('click', () => {
  console.log('A');
  queueMicrotask(() => console.log('micro A'));
});
button.addEventListener('click', () => {
  console.log('B');
  queueMicrotask(() => console.log('micro B'));
});
```

| Хто натиснув | Порядок |
|---|---|
| Людина | `A`, `micro A`, `B`, `micro B` |
| `button.click()` | `A`, `B`, `micro A`, `micro B` |

Мікрозадачі виконуються, щойно **стек порожній**. Після справжнього кліку він порожніє між слухачами. А `button.click()` сам лежить у стеку, доки не відпрацюють обидва. Тому тест через `click()` здатен не помітити помилку, яку побачить людина.

## 20. Перевіряти колбеки в тестах

Тест, у якому твердження стоїть **усередині** колбека, буде зеленим і тоді, коли колбек не викликали. Перевіряйте **кількість викликів** і не чекайте справжнього часу:

```js
const { mock } = require('node:test');
const debounce = (fn, ms) => {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(fn, ms, ...args);
  };
};

mock.timers.enable({ apis: ['setTimeout'] });
const spy = mock.fn();
const search = debounce(spy, 300);
search('c');
mock.timers.tick(299);
search('ca');
mock.timers.tick(299);
console.log(spy.mock.callCount());
mock.timers.tick(1);
console.log(spy.mock.callCount(), spy.mock.calls[0].arguments);
mock.timers.reset();
```

```
0
1 [ 'ca' ]
```

Що перевірити у функції з колбеком: успіх, помилка, порожній вхід, рівно один виклик, асинхронність (колбек **не** спрацював до `after`), скасування.

## 21. Налагодження, швидкодія, безпека

**Імена.** Від безіменного колбека в стеку викликів лишається тільки шлях до файла й номер рядка. Назвіть функцію, і стек стане читабельним:

```js
const firstLine = (error) => error.stack.split('\n')[1].trim().split(' (')[0].replace(/\/.*/, 'file');
[1].forEach(function checkPrice() { console.log(firstLine(new Error())); });
[1].forEach(() => { console.log(firstLine(new Error())); });
```

```
at checkPrice
at file
```

**Швидкодія.** Виклик колбека коштує наносекунди, а рушій часто вбудовує його в цикл. Замінювати `map` на `for` варто лише тоді, коли профілювальник показав саме це місце. Справжні витрати інші: мільйон таймерів замість одного, слухач на кожному рядку таблиці замість одного на таблиці, робота в кожній події прокрутки без `throttle`.

**Пам'ять.** Живий колбек тримає своє замикання. Не тягніть у довговічний слухач великий об'єкт, якщо потрібне лише його поле.

**Рядок замість функції.** У браузері `setTimeout('save()', 100)` виконає текст як код, тобто це `eval`: чужі дані в рядку стають чужим кодом. Node такого не приймає:

```js
try {
  setTimeout('save()', 100);
} catch (error) {
  console.log(error.name, error.code);
}
```

```
TypeError ERR_INVALID_ARG_TYPE
```

**JSONP** — старий прийом: сервер відповідав скриптом `callback({...})`, щоб обійти заборону запитів між сайтами. Сторінка виконувала **будь-який** код чужого сервера. Тепер для цього є CORS.

## 22. Як спроєктувати власну функцію з колбеком

1. Один результат у майбутньому? → **поверніть проміс**, колбек не потрібен.
2. Багато разів? → подія або асинхронний ітератор.
3. Частину поведінки обирає той, хто користується? → синхронний колбек, як у `sort`.
4. Завжди або синхронно, або асинхронно.
5. Перевірте одразу: `if (typeof callback !== 'function') throw new TypeError('callback must be a function')`.
6. Опишіть аргументи, кількість викликів, помилки.
7. Дайте спосіб відписатися: поверніть функцію або прийміть `signal`.
8. Понад два-три аргументи — передайте об'єкт.

## 23. Кілька способів думати

| Модель | Картина |
|---|---|
| **Номер телефону** | лишили — і вільні; дзвонить інша сторона |
| **Пропуск у реченні** | `sort` — речення з пропуском «хто менший?», колбек його заповнює |
| **Решта програми** | асинхронний колбек — усе, що мало бути «на наступному рядку» |
| **Договір** | сім запитань із розділу 2 |

## 24. Ключовий приклад: імена трьох користувачів у правильному порядку — трьома способами

```js
const users = { 1: ['Ann', 15], 2: ['Bob', 5], 3: ['Cat', 10] };
const getUser = (id, callback) => {
  setTimeout(() => (users[id] ? callback(null, users[id][0]) : callback(new Error(`no user ${id}`))), users[id]?.[1] ?? 1);
};

const byCounter = (ids, done) => {
  const names = [];
  let left = ids.length;
  let failed = false;
  if (left === 0) return queueMicrotask(() => done(null, names));
  ids.forEach((id, index) => getUser(id, (error, name) => {
    if (failed) return;
    if (error) {
      failed = true;
      return done(error);
    }
    names[index] = name;
    if (--left === 0) done(null, names);
  }));
};

const getUserAsync = require('node:util').promisify(getUser);
const byPromise = (ids) => Promise.all(ids.map((id) => getUserAsync(id)));

const byEvents = (ids, onUser) => ids.forEach((id) => getUser(id, (error, name) => onUser(error ?? name)));

byCounter([1, 2, 3], (error, names) => {
  console.log('counter', names);
  byCounter([1, 9], (error) => {
    console.log('counter', error.message);
    byPromise([1, 2, 3]).then((names) => {
      console.log('promise', names);
      byEvents([1, 2, 3], (name) => console.log('event  ', name));
    });
  });
});
```

```
counter [ 'Ann', 'Bob', 'Cat' ]
counter no user 9
promise [ 'Ann', 'Bob', 'Cat' ]
event   Bob
event   Cat
event   Ann
```

**Спосіб 1 — лічильник** ✓. Видно механіку: індекс, лічильник, прапорець, окремо порожній список.

**Спосіб 2 — проміси** ✓. Той самий зміст в одному рядку: усі чотири турботи взяв на себе `Promise.all`.

**Спосіб 3 — колбек на кожного** ✓. Порядок довільний, зате перше ім'я видно вже за 5 мс.

**Урок:** питання не «колбек чи проміс», а «**скільки результатів і коли вони потрібні**». Один — проміс. Багато — колбек події. Налаштувати чужий алгоритм — синхронний колбек.

## Передбачте

1. `setTimeout(console.log('hi'), 1000)` — коли з'явиться `hi`? 2. `const n = [1, 2, 3].forEach((x) => x * 2)` — що в `n`? 3. Слухача додали як `() => save()`, а знімають через `removeEventListener('click', () => save())`. Чи знімуть?

*Міркування:* 1 — одразу: це виклик, а таймер отримав `undefined`. 2 — `undefined`: `forEach` нічого не повертає. 3 — ні: дві однакові на вигляд стрілки — різні функції.

## Типові помилки

| Помилка | Правильно |
|---|---|
| `onClick={save()}` | `onClick={save}` або `() => save()` |
| `return` із колбека в надії повернути з функції | `await` або робота всередині |
| `if (error) callback(error);` без `return` | `return callback(error)` |
| `callback` усередині `try` | спершу результат, виклик — після |
| `try` навколо `setTimeout` | `try` всередині колбека |
| `async` у `forEach`, `filter` | `for…of`, `Promise.all` + `map` |
| `map(parseInt)` | `map(Number)` |
| Слухач без зняття | `signal`, `once`, `off` |
| `async`-колбек у `on`, `setInterval`, `new Promise` без `try` | `try/catch` на все тіло |
| `next()` без `return` | `return next()` |
| Змінювати масив усередині `forEach` | збирати новий |
| `sort(() => Math.random() - 0.5)` | Фішер — Єйтс |
| Показати пізню відповідь на старий запит | номер запиту або `AbortSignal` |
| `assert` лише всередині колбека | перевірити кількість викликів |
| «Колбек означає асинхронно» | залежить від того, хто кличе |

## Коротко

- Колбек — функція, яку викличе хтось інший; ви вирішуєте **що**, він — **коли**, **скільки** й **з чим**.
- `fn` — передати, `fn()` — викликати.
- Синхронний — під час роботи функції, асинхронний — після поточного коду; `try/catch` ловить лише перший.
- Node: помилка перша, `return` після неї, один виклик, завжди асинхронно.
- Паралельна робота = індекс + лічильник + прапорець.
- Один майбутній результат — проміс; багато — події; налаштування алгоритму — синхронний колбек.
- Кожен слухач і таймер треба вміти зняти.
- Після кожного колбека виконуються всі мікрозадачі, і лише потім — наступний колбек.
- `async`-функція не кидає, а повертає відхилений проміс: якщо його ніхто не чекає, помилка загублена.
- Коли джерело швидше за споживача, потрібен зворотний тиск.
- `await` — це «решта функції», оформлена як колбек.

---

## Задачі для закріплення

80 задач від простих до складних. Спершу дайте відповідь, потім запустіть. Де не сказано інше, код — файл CommonJS у Node.js 24.

### Рівень 1. Основи

**1.** Що надрукує код?

```js
const run = (callback) => callback(2, 3);
run((a, b) => console.log(a + b));
```

**2.** У якому порядку?

```js
const run = (callback) => { console.log('a'); callback(); console.log('b'); };
run(() => console.log('c'));
```

**3.** Що отримає `run`?

```js
const run = (callback) => console.log(typeof callback);
const f = () => 'text';
run(f);
run(f());
```

**4.** Що повертає `forEach`?

```js
console.log([1, 2].forEach((x) => x * 2));
```

**5.** Які три аргументи дає `map`?

```js
['a'].map((...args) => console.log(args));
```

**6.** Чому `undefined`?

```js
console.log([1, 2].map((x) => { x + 1; }));
```

**7.** Що раніше?

```js
setTimeout(() => console.log('timer'), 0);
console.log('code');
```

**8.** Як передати аргумент у `setTimeout` без стрілки?

```js
setTimeout(console.log, 0, 'a', 'b');
```

**9.** Скільки разів `some` викличе колбек?

```js
let n = 0;
[1, 2, 3, 4].some((x) => { n++; return x === 2; });
console.log(n);
```

**10.** Чи синхронний колбек у `new Promise`?

```js
new Promise(() => console.log('in'));
console.log('out');
```

### Рівень 2. Аргументи й результат

**11.** Що вийде?

```js
console.log(['1', '2', '3'].map(parseInt));
```

**12.** Сортування без колбека?

```js
console.log([10, 9, 1].sort());
```

**13.** Відсортуйте за довжиною.

```js
console.log(['ccc', 'a', 'bb'].sort((a, b) => a.length - b.length));
```

**14.** Функція в `replace`?

```js
console.log('a1b2'.replace(/\d/g, (d) => d * 2));
```

**15.** Другий аргумент `Array.from`?

```js
console.log(Array.from({ length: 3 }, (_, i) => i * i));
```

**16.** Функція в `JSON.stringify`?

```js
console.log(JSON.stringify({ name: 'Ann', password: 'x' }, (key, value) => (key === 'password' ? undefined : value)));
```

**17.** Чому нічого не відфільтровано?

```js
console.log([1, 2].filter(async (x) => x > 5));
```

**18.** Чи викличе `map` колбек для дірки в масиві?

```js
let n = 0;
[1, , 3].map(() => n++);
console.log(n);
```

**19.** `reduce` на порожньому масиві без початкового значення?

```js
try { [].reduce((a, b) => a + b); } catch (error) { console.log(error.name); }
```

**20.** Що дає `return` у `forEach`?

```js
[1, 2, 3].forEach((x) => { if (x === 2) return; console.log(x); });
```

### Рівень 3. Час і помилки

**21.** Порядок?

```js
setTimeout(() => console.log('timer'));
Promise.resolve().then(() => console.log('promise'));
process.nextTick(() => console.log('tick'));
console.log('sync');
```

**22.** Чи зловить `try` помилку в `map`?

```js
try { [1].map(() => { throw new Error('x'); }); } catch (error) { console.log('caught', error.message); }
```

**23.** Чи зловить `try` помилку в `setTimeout`?

```js
process.once('uncaughtException', () => console.log('uncaught'));
try { setTimeout(() => { throw new Error('x'); }); } catch { console.log('caught'); }
```

**24.** Що надрукує цикл із `var`?

```js
for (var i = 0; i < 3; i++) setTimeout(() => console.log(i));
```

**25.** А з `let`?

```js
for (let i = 0; i < 3; i++) setTimeout(() => console.log(i));
```

**26.** Що надрукує?

```js
let data = 'empty';
setTimeout(() => { data = 'ready'; });
console.log(data);
```

**27.** Скільки разів викличуть `callback`?

```js
const f = (error, callback) => { if (error) callback('error'); callback('ok'); };
f(true, console.log);
```

**28.** Чи спрацює колбек?

```js
const timer = setTimeout(() => console.log('late'), 5);
clearTimeout(timer);
console.log('cleared');
```

**29.** Чи синхронний `emit`?

```js
const { EventEmitter } = require('node:events');
const e = new EventEmitter();
e.on('x', () => console.log('listener'));
e.emit('x');
console.log('after');
```

**30.** Подія `'error'` без слухача?

```js
const { EventEmitter } = require('node:events');
try { new EventEmitter().emit('error', new Error('alone')); } catch (error) { console.log(error.message); }
```

### Рівень 4. Напишіть

**31.** `myMap(array, fn)`.

```js
const myMap = (array, fn) => { const out = []; for (let i = 0; i < array.length; i++) out.push(fn(array[i], i, array)); return out; };
console.log(myMap([1, 2], (x, i) => x * 10 + i));
```

**32.** `myFilter(array, fn)`.

```js
const myFilter = (array, fn) => { const out = []; for (let i = 0; i < array.length; i++) if (fn(array[i], i, array)) out.push(array[i]); return out; };
console.log(myFilter([1, 2, 3, 4], (x) => x % 2 === 0));
```

**33.** `myReduce(array, fn, start)`.

```js
const myReduce = (array, fn, start) => { let acc = start; for (let i = 0; i < array.length; i++) acc = fn(acc, array[i], i, array); return acc; };
console.log(myReduce([1, 2, 3], (a, x) => a + x, 0));
```

**34.** `repeat(n, fn)`.

```js
const repeat = (n, fn) => { for (let i = 0; i < n; i++) fn(i); };
repeat(3, console.log);
```

**35.** `once(fn)`.

```js
const once = (fn) => { let called = false; let value; return (...args) => { if (!called) { called = true; value = fn(...args); } return value; }; };
let n = 0;
const init = once(() => ++n);
console.log(init(), init(), n);
```

**36.** `compose(f, g)`.

```js
const compose = (f, g) => (x) => f(g(x));
console.log(compose((x) => x + 1, (x) => x * 2)(5));
```

**37.** `promisify` для «помилка першою».

```js
const promisify = (fn) => (...args) => new Promise((resolve, reject) => fn(...args, (error, value) => (error ? reject(error) : resolve(value))));
promisify((x, callback) => callback(null, x + 1))(1).then(console.log);
```

**38.** `groupBy(array, fn)`.

```js
const groupBy = (array, fn) => array.reduce((out, x) => { (out[fn(x)] ??= []).push(x); return out; }, {});
console.log(groupBy(['a', 'bb', 'c'], (s) => s.length));
```

**39.** Підписку, що повертає функцію відписки.

```js
const createBus = () => { const set = new Set(); return { on: (fn) => { set.add(fn); return () => set.delete(fn); }, emit: (x) => [...set].forEach((fn) => fn(x)) }; };
const bus = createBus();
const off = bus.on((x) => console.log('got', x));
bus.emit(1);
off();
bus.emit(2);
```

**40.** `debounce(fn, ms)`.

```js
const debounce = (fn, ms) => { let timer; return (...args) => { clearTimeout(timer); timer = setTimeout(fn, ms, ...args); }; };
const say = debounce(console.log, 20);
say('a');
say('b');
```

### Рівень 5. Складніші

**41.** `waterfall`: результат кожного кроку — вхід наступного.

```js
const waterfall = (steps, start, done) => { const next = (i, value) => (i === steps.length ? done(null, value) : steps[i](value, (error, result) => (error ? done(error) : next(i + 1, result)))); next(0, start); };
waterfall([(x, cb) => cb(null, x + 1), (x, cb) => cb(null, x * 10)], 1, (error, value) => console.log(value));
```

**42.** `race`: перемагає перший.

```js
const race = (tasks, done) => { let over = false; tasks.forEach((task) => task((...args) => { if (over) return; over = true; done(...args); })); };
const task = (name, ms) => (callback) => setTimeout(callback, ms, null, name);
race([task('slow', 60), task('fast', 5)], (error, name) => console.log(name));
```

**43.** `retry(task, times, done)`.

```js
const retry = (task, times, done) => task((error, value) => (error && times > 1 ? retry(task, times - 1, done) : done(error, value)));
let n = 0;
retry((callback) => (++n < 3 ? callback(new Error('fail')) : callback(null, `ok after ${n}`)), 5, (error, value) => console.log(value));
```

**44.** Об'єднайте одночасні однакові запити.

```js
const share = (load) => { const waiting = new Map(); return (key, callback) => { if (waiting.has(key)) return waiting.get(key).push(callback); waiting.set(key, [callback]); load(key, (...args) => { const list = waiting.get(key); waiting.delete(key); list.forEach((fn) => fn(...args)); }); }; };
let requests = 0;
const get = share((key, callback) => { requests++; setTimeout(callback, 5, null, key); });
get('a', () => {});
get('a', (error, value) => console.log(value, requests));
```

**45.** Чому помилка в `onSuccess` потрапляє в `catch`?

```js
const load = (ok, fail) => Promise.resolve(1).then(ok).catch(fail);
load(() => { throw new Error('ui bug'); }, (error) => console.log('network failed?', error.message));
```

**46.** Числа Фібоначчі в стилі CPS.

```js
const fib = (n, k) => (n < 2 ? k(n) : fib(n - 1, (a) => fib(n - 2, (b) => k(a + b))));
fib(10, console.log);
```

**47.** Навіщо `queueMicrotask` у функції з кешем?

**48.** Чому `setInterval(async () => { await load(); }, 1000)` небезпечний, якщо `load` триває 3 с?

**49.** Коли колбек кращий за проміс?

**50.** Чому слухач на `window` у зниклому компоненті тримає пам'ять?

### Рівень 6. Професійний

**51.** Обхід і `push` усередині.

```js
const a = [1, 2];
a.forEach((x) => a.push(x * 10));
console.log(a);
```

**52.** Другий аргумент `forEach`?

```js
[1].forEach(function () { console.log(this.name); }, { name: 'ctx' });
```

**53.** Що дає `||` у порівнювачі?

```js
console.log([['b', 1], ['a', 1], ['c', 0]].sort((x, y) => x[1] - y[1] || x[0].localeCompare(y[0])).join(' '));
```

**54.** Скільки разів порівнювач побачить `undefined`?

```js
let n = 0;
[undefined, 2, undefined, 1].sort((a, b) => { if (a === undefined || b === undefined) n++; return a - b; });
console.log(n);
```

**55.** Порядок у колбеку файла?

```js
require('node:fs').stat('.', () => { setTimeout(() => console.log('timeout')); setImmediate(() => console.log('immediate')); });
```

**56.** Мікрозадача проти таймера?

```js
setTimeout(() => { console.log('t1'); queueMicrotask(() => console.log('m')); });
setTimeout(() => console.log('t2'));
```

**57.** `nextTick` усередині мікрозадачі?

```js
queueMicrotask(() => { console.log('m1'); process.nextTick(() => console.log('tick')); queueMicrotask(() => console.log('m2')); });
```

**58.** Чи зловить `try` помилку `async`-колбека?

```js
process.once('unhandledRejection', () => console.log('unhandled'));
try { [1].forEach(async () => { throw new Error('x'); }); } catch { console.log('caught'); }
console.log('after');
```

**59.** Кілька однакових слухачів в `EventEmitter`?

```js
const { EventEmitter } = require('node:events');
const e = new EventEmitter();
const f = () => console.log('hit');
e.on('x', f).on('x', f);
e.off('x', f);
e.emit('x');
```

**60.** А в `EventTarget`?

```js
const t = new EventTarget();
const f = () => console.log('hit');
t.addEventListener('x', f);
t.addEventListener('x', f);
t.dispatchEvent(new Event('x'));
```

**61.** Слухач зняв іншого під час `emit`.

```js
const { EventEmitter } = require('node:events');
const e = new EventEmitter();
const b = () => console.log('b');
e.on('x', () => { console.log('a'); e.off('x', b); });
e.on('x', b);
e.emit('x');
e.emit('x');
```

**62.** А в `EventTarget`?

```js
const t = new EventTarget();
const b = () => console.log('b');
t.addEventListener('x', () => { console.log('a'); t.removeEventListener('x', b); });
t.addEventListener('x', b);
t.dispatchEvent(new Event('x'));
```

**63.** `length` колбека?

```js
console.log(((a, b) => 0).length, ((a, b = 1) => 0).length, ((...args) => 0).length);
```

**64.** Скасований наперед сигнал?

```js
const signal = AbortSignal.abort();
const t = new EventTarget();
t.addEventListener('x', () => console.log('hit'), { signal });
t.dispatchEvent(new Event('x'));
console.log(signal.aborted);
```

**65.** Причина помилки?

```js
const error = new Error('no settings', { cause: new Error('ENOENT') });
console.log(error.cause.message);
```

**66.** Напишіть `mapSeries(items, fn, done)`.

```js
const mapSeries = (items, fn, done) => { const out = []; const next = (i) => (i === items.length ? done(null, out) : fn(items[i], (error, value) => { if (error) return done(error); out.push(value); next(i + 1); })); next(0); };
mapSeries([1, 2, 3], (x, cb) => setTimeout(cb, 5 - x, null, x * 2), (error, out) => console.log(out));
```

**67.** Напишіть `allSettled` на колбеках.

```js
const allSettled = (tasks, done) => { const out = []; let left = tasks.length; if (!left) return queueMicrotask(() => done(out)); tasks.forEach((task, i) => task((error, value) => { out[i] = error ? `failed ${error.message}` : `ok ${value}`; if (--left === 0) done(out); })); };
allSettled([(cb) => setTimeout(cb, 5, null, 1), (cb) => cb(new Error('x'))], console.log);
```

**68.** Повтор зі зростанням паузи.

```js
const retry = (task, delays, done) => task((error, value) => { if (!error || delays.length === 0) return done(error, value); setTimeout(retry, delays[0], task, delays.slice(1), done); });
let n = 0;
retry((cb) => cb(++n < 3 ? new Error('busy') : null, n), [1, 2, 4], (error, value) => console.log(error, value));
```

**69.** Напишіть `debounce` з викликом на початку.

```js
const leading = (fn, ms) => { let timer; return (...args) => { if (!timer) fn(...args); clearTimeout(timer); timer = setTimeout(() => { timer = null; }, ms); }; };
const save = leading(console.log, 20);
save('first'); save('second');
setTimeout(save, 60, 'third');
```

**70.** `throttle`, що не губить останній виклик.

```js
const throttle = (fn, ms) => { let timer = null; let last = null; const tick = () => { timer = null; if (last) { const args = last; last = null; fn(...args); timer = setTimeout(tick, ms); } }; return (...args) => { if (timer) { last = args; return; } fn(...args); timer = setTimeout(tick, ms); }; };
const move = throttle(console.log, 10);
move(1); move(2); move(3);
```

**71.** Напишіть `pipe` з довільної кількості функцій.

```js
const pipe = (...fns) => (x) => fns.reduce((value, fn) => fn(value), x);
console.log(pipe((x) => x + 1, (x) => x * 2, String)(4));
```

**72.** Батут: довга рекурсія без переповнення стека.

```js
const trampoline = (step) => { while (typeof step === 'function') step = step(); return step; };
const sum = (n, total = 0) => (n === 0 ? total : () => sum(n - 1, total + n));
console.log(trampoline(sum(100000)));
```

**73.** Проміс першої події з помилкою.

```js
const { EventEmitter, once } = require('node:events');
const e = new EventEmitter();
once(e, 'ready').catch((error) => console.log('rejected', error.message));
e.emit('error', new Error('down'));
```

**74.** `callbackify` від Node, якщо відхилити без причини?

```js
require('node:util').callbackify(() => Promise.reject(null))((error) => console.log(error.code));
```

**75.** Групуйте ключі, запитані за один такт.

```js
const createLoader = (loadMany) => { let batch = []; return (key, callback) => { if (batch.push({ key, callback }) > 1) return; process.nextTick(() => { const current = batch; batch = []; loadMany(current.map((x) => x.key), (error, values) => current.forEach((x, i) => x.callback(error, values?.[i]))); }); }; };
const load = createLoader((keys, cb) => { console.log('query', keys); cb(null, keys.map((k) => k * 10)); });
load(1, (error, value) => console.log(value));
load(2, (error, value) => console.log(value));
```

**76.** Чому `setInterval` у вкладці, яку сховали, спрацьовує рідше, ніж просили?

**77.** Два колбеки: перший перевірив залишок, другий списав гроші. Де гонка, якщо потік один?

**78.** Чому `next()` без `return` небезпечний?

**79.** Тест зелений, хоча `assert` у колбеку хибний. Як таке можливо?

**80.** Чому тест із `button.click()` може пройти, а людина побачить помилку?

### Відповіді

1. `5`.
2. `a; c; b` — колбек синхронний
3. `function; string` — функція та її результат
4. `undefined`.
5. `[ 'a', 0, [ 'a' ] ]` — значення, індекс, масив
6. `[ undefined, undefined ]` — фігурні дужки без `return`
7. `code; timer` — таймер чекає кінця поточного коду
8. `a b`.
9. `2` — зупиняється на першій істині
10. `in; out` — так
11. `[ 1, NaN, NaN ]` — індекс став основою числення
12. `[ 1, 10, 9 ]` — порівнює як рядки
13. `[ 'a', 'bb', 'ccc' ]`.
14. `a2b4`.
15. `[ 0, 1, 4 ]`.
16. `{"name":"Ann"}` — `undefined` прибирає поле
17. `[ 1, 2 ]` — проміс завжди істинний
18. `2` — дірку пропущено
19. `TypeError`.
20. `1; 3` — лише пропускає один виклик
21. `sync; tick; promise; timer`.
22. `caught x` — колбек синхронний
23. `uncaught` — `try` уже закінчився
24. `3; 3; 3` — одна змінна на всі колбеки
25. `0; 1; 2`.
26. `empty` — колбек ще не виконано
27. `error; ok` — бракує `return`
28. `cleared` — ні
29. `listener; after` — так
30. `alone` — `emit` кидає виняток
31. `[ 10, 21 ]`.
32. `[ 2, 4 ]`.
33. `6`.
34. `0; 1; 2`.
35. `1 1 1`.
36. `11` — спершу `g`
37. `2`.
38. `{ '1': [ 'a', 'c' ], '2': [ 'bb' ] }`.
39. `got 1`.
40. `b` — лише останній виклик
41. `20`.
42. `fast`.
43. `ok after 3`.
44. `a 1` — один запит на двох
45. `network failed? ui bug` — `catch` стоїть після `ok`; розділіть: `.then(ok, fail)`
46. `55`.
47. Щоб колбек завжди спрацьовував після поточного коду, а не «одразу, якщо є в кеші».
48. Інтервал не чекає на проміс: одночасно йтимуть близько трьох запитів, і відповіді можуть прийти не по черзі.
49. Коли викликів багато (події, поступ завантаження) або коли він синхронно налаштовує алгоритм (`sort`, `map`).
50. `window` посилається на слухача, той — на своє замикання, а замикання — на дані компонента. Збирач сміття вважає їх потрібними.
51. `[ 1, 2, 10, 20 ]` — довжину запам'ятали на початку
52. `ctx` — `this` для звичайної функції; стрілка його проігнорує
53. `c,0 a,1 b,1` — спершу число, за рівності — літера
54. `0` — жодного: вони одразу йдуть у кінець
55. `immediate; timeout` — фаза `setImmediate` ближча
56. `t1; m; t2` — мікрозадачі виконують після кожного колбека
57. `m1; m2; tick` — спершу спорожнюють чергу мікрозадач
58. `after; unhandled` — функція повернула відхилений проміс, якого ніхто не чекає
59. `hit` — додано двічі, знято один раз
60. `hit` — повтор проігноровано
61. `a; b; a` — перший `emit` працює зі списком, який був на його початку
62. `a` — знятий слухач уже не спрацює
63. `2 1 0` — лічать параметри до першого типового значення; решту не лічать
64. `true` — слухача навіть не додали
65. `ENOENT` — зміст угорі, причина збережена
66. `[ 2, 4, 6 ]`.
67. `[ 'ok 1', 'failed x' ]`.
68. `null 3` — третя спроба вдала
69. `first; third` — пауза минула — знову можна
70. `1; 3`.
71. `10`.
72. `5000050000` — крок не викликають усередині, а повертають
73. `rejected down` — `events.once` сам стежить за `error`
74. `ERR_FALSY_VALUE_REJECTION` — `null` означав би успіх, тому його загорнуто в помилку
75. `query [ 1, 2 ]; 10; 20` — один запит замість двох
76. Браузер сповільнює таймери фонових вкладок, щоб берегти батарею. Рахуйте час за годинником, а не за кількістю викликів.
77. Між ними встигає виконатися чужий колбек, який теж пройшов перевірку. Перевірка й списання мають бути однією дією: в одному синхронному шматку або в транзакції бази.
78. Функція після нього триває: код нижче може надіслати другу відповідь або працювати з уже завершеним запитом.
79. Колбек не викликали або викликали вже після кінця тесту. Перевіряйте кількість викликів або поверніть проміс.
80. За справжнього кліку мікрозадачі виконуються між слухачами, а за `click()` — після всіх. Код, що залежить від цього порядку, поводиться по-різному.
