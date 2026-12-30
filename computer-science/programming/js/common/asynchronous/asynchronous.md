# Асинхронний код у JavaScript

Кухар ставить воду на плиту й, доки вона гріється, ріже овочі. Кухар один, рук дві, а страви готуються три. Він не працює швидше — він **не стоїть над каструлею**. Уся асинхронність JavaScript саме про це: один потік, який ніколи не чекає без діла.

Пов'язані нотатки: [помилки](../errors.md), [callbacks.md](../callbacks/callbacks.md) (колбеки, події, фази Node), [iterator.md](../data-structures/iterator/iterator.md), [[03 Контекст виконання і hoisting|Контекст виконання]], [07.1-event-loop-and-async.md](../../performance/07.1-event-loop-and-async.md) (блокування й вартість), [url.md](../../browser/url.md) (`fetch`), [[06 Ввід-вивід і цикл подій|Ввід-вивід і цикл подій]] (що робить операційна система).

Приклади — файли CommonJS у Node.js; де потрібен ES-модуль, про це сказано.

---

## 1. Навіщо це потрібно

JavaScript має **один** потік, що виконує ваш код. Поки він зайнятий, не працює нічого: сторінка не прокручується, сервер не відповідає.

Програма ж переважно чекає. Якби одна інструкція процесора тривала секунду, відповідь сервера з іншого континенту йшла б **роки**. Стояти стільки біля каструлі безглуздо, тож очікування віддають комусь іншому:

| Що чекаємо | Хто чекає |
|---|---|
| Мережа | операційна система |
| Файли, `crypto`, стиснення в Node | пул потоків `libuv` |
| Таймер | цикл подій звіряє годинник |
| Клік | браузер |

Три слова, які плутають:

- **Асинхронно** — «результат буде згодом, не зараз».
- **Конкурентно** (*concurrency*) — кілька справ **у роботі** одночасно. Один кухар, три страви.
- **Паралельно** (*parallelism*) — кілька справ **виконуються** в ту саму мить. Три кухарі.

У JavaScript конкурентність є завжди, а паралельність вашого коду — лише з воркерами (розділ 17). Тому асинхронність прискорює **чекання**, але не **обчислення**.

```js
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const burn = (ms) => {
  const end = performance.now() + ms;
  while (performance.now() < end);
};
const measure = async (label, work) => {
  const start = performance.now();
  await Promise.all([work(), work(), work()]);
  console.log(label, Math.round((performance.now() - start) / 50) * 50, 'ms');
};

const main = async () => {
  await measure('three waits: ', async () => wait(100));
  await measure('three counts:', async () => burn(100));
};
main();
```

```
three waits:  100 ms
three counts: 300 ms
```

Три чекання наклалися одне на одне. Три обрахунки вишикувалися в чергу, хоч і загорнуті в `async`: **слово `async` не робить код паралельним**.

## 2. Цикл подій

Три місця, які треба тримати в голові:

- **Стек викликів** — що виконується просто зараз.
- **Черга мікрозадач** — продовження промісів, `await`, `queueMicrotask`, `MutationObserver`.
- **Черги задач** (*tasks*, їх ще звуть макрозадачами) — таймери, події, мережа, файли.

Алгоритм короткий, і з нього випливає весь порядок виконання:

1. Узяти **одну** задачу й виконати її до кінця. Перша задача — сам файл.
2. Стек порожній → виконати **всі** мікрозадачі, разом із тими, що додаються на ходу.
3. У браузері: за потреби намалювати кадр.
4. Повернутися до 1.

```js
console.log('1 code');
setTimeout(() => {
  console.log('6 task one');
  Promise.resolve().then(() => console.log('7 microtask of task one'));
});
setTimeout(() => console.log('8 task two'));
Promise.resolve()
  .then(() => console.log('3 microtask'))
  .then(() => console.log('5 its continuation'));
queueMicrotask(() => console.log('4 microtask'));
console.log('2 code');
```

```
1 code
2 code
3 microtask
4 microtask
5 its continuation
6 task one
7 microtask of task one
8 task two
```

Простежмо за чергами:

| Крок | Надруковано | Мікрозадачі після кроку | Задачі після кроку |
|---|---|---|---|
| файл | 1, 2 | `3`, `4` | `one`, `two` |
| мікрозадача 3 | 3 | `4`, `5` | `one`, `two` |
| мікрозадачі далі | 4, 5 | — | `one`, `two` |
| задача `one` | 6 | `7` | `two` |
| мікрозадача | 7 | — | `two` |
| задача `two` | 8 | — | — |

Рядок `5` став у чергу лише тоді, коли виконався `3`, тому опинився **після** `4`.

### 2.1. Виконання до кінця

Задачу ніхто не перерве посередині. Звідси дві новини. Добра: між двома рядками без `await` ніхто не змінить ваші дані. Погана: довгий цикл зупиняє все.

**`setTimeout(fn, 0)` — не «зараз»,** а «окремою задачею, щойно дійде черга». Браузер до того ж після кількох вкладених таймерів ставить щонайменше 4 мс, а у схованій вкладці сповільнює їх набагато дужче.

### 2.2. Мікрозадачі можуть заморозити програму

Чергу мікрозадач спорожнюють **повністю**, тож ланцюг, що безперервно додає нові, не пропустить нікого:

```js
let timerFired = false;
setTimeout(() => { timerFired = true; });

const spin = async (turns, pause) => {
  for (let i = 0; i < turns; i++) await pause();
  return timerFired;
};
const main = async () => {
  console.log('after 100000 microtasks:', await spin(100000, () => null));
  console.log('after one task:         ', await spin(1, () => new Promise((resolve) => setTimeout(resolve, 5))));
};
main();
```

```
after 100000 microtasks: false
after one task:          true
```

`await null` **не дає** перепочинку циклові подій. Щоб поступитися місцем, потрібна нова **задача**: `setTimeout`, у Node `setImmediate` або `scheduler.yield()` там, де він є.

### 2.3. Браузер: де малюють

Кадр малюють **між** задачами. Тому такий код ніколи не покаже «Loading»:

```js
status.textContent = 'Loading';
heavyWork();
status.textContent = 'Done';
```

Обидві зміни сталися в одній задачі, і до малювання дійшла лише остання. Не допоможе й `await null`: це мікрозадача, вона теж до малювання. Допоможе пауза, яка пропускає кадр:

```js
const nextPaint = () => new Promise((resolve) => {
  requestAnimationFrame(() => setTimeout(resolve));
});
status.textContent = 'Loading';
await nextPaint();
heavyWork();
```

`requestAnimationFrame` спрацьовує **перед** малюванням, а таймер із нього — вже після.

### 2.4. Node: ще дві черги

Node перед мікрозадачами спорожнює чергу `process.nextTick`, а задачі ділить на фази: таймери → ввід-вивід → `setImmediate`. Докладно — у [callbacks.md](../callbacks/callbacks.md), розділ 3.1. Для нового коду беріть `queueMicrotask`: він однаковий усюди.

## 3. Проміс: значення, якого ще немає

**Проміс** (*Promise*) — об'єкт-квитанція. Самого замовлення ще немає, але квитанцію вже можна передати, покласти в масив, показати кільком людям.

| Стан | Зміст |
|---|---|
| `pending` | чекаємо |
| `fulfilled` | є **значення** |
| `rejected` | є **причина** відмови |

Останні два разом звуть **завершеним** (*settled*). Завершений проміс більше не зміниться ніколи.

```js
const promise = new Promise((resolve, reject) => {
  console.log('executor');
  resolve('first');
  resolve('second');
  reject(new Error('late'));
  console.log('still running');
});
console.log('created');
promise.then((value) => console.log(value));
promise.then((value) => console.log(value, 'again'));
```

```
executor
still running
created
first
first again
```

- Функція в конструкторі (*executor*) виконується **одразу**, синхронно.
- Рахується перший виклик `resolve` або `reject`; решта мовчки ігнорується.
- `resolve` — не `return`: код після нього працює далі.
- Слухати один проміс можна скільки завгодно разів і навіть після завершення. Подію, на відміну від проміса, запізнившись, пропустиш.

**Проміс не запускає роботу й не вміє її зупинити.** Робота почалася, коли викликали функцію. Проміс лише повідомляє про кінець.

### 3.1. «Вирішений» — не означає «завершений»

`resolve` може отримати **інший проміс**. Тоді перший **прив'язується** до другого: його долю вирішено, але він ще чекає.

```js
const util = require('node:util');
const slow = new Promise((resolve) => setTimeout(resolve, 20, 'slow'));
const outer = new Promise((resolve, reject) => {
  resolve(slow);
  reject(new Error('ignored'));
});

setTimeout(() => console.log('10 ms:', util.inspect(outer)), 10);
setTimeout(() => console.log('40 ms:', util.inspect(outer)), 40);
```

```
10 ms: Promise { <pending> }
40 ms: Promise { 'slow' }
```

`reject` запізнився: проміс уже прив'язано (*resolved*), хоч він і `pending`. Прочитати стан із коду JavaScript не можна — `util.inspect` і консоль браузера показують його лише для налагодження.

### 3.2. Коли `new Promise` не потрібен

Конструктор потрібен там, де закінчується світ колбеків: таймер, подія, стара бібліотека. Якщо функція вже повертає проміс, обгортка зайва й шкідлива:

```js
const bad = (id) => new Promise((resolve) => {
  loadUser(id).then((user) => resolve(user.name));
});
const good = (id) => loadUser(id).then((user) => user.name);
```

`bad` загубить помилку: якщо `loadUser` відхилиться, зовнішній проміс **зависне назавжди**.

## 4. `then`, `catch`, `finally`

`then(onOk, onFail)` **завжди повертає новий проміс**. Його доля залежить від того, що зробив обробник:

| Обробник… | Новий проміс |
|---|---|
| повернув значення | виконаний цим значенням |
| нічого не повернув | виконаний `undefined` |
| повернув проміс | чекає на нього й повторить його долю |
| кинув виняток | відхилений цим винятком |
| відсутній або не функція | повторює долю попереднього |

```js
const later = (value) => new Promise((resolve) => setTimeout(resolve, 5, value));

Promise.resolve(1)
  .then((x) => x + 1)
  .then((x) => later(x * 10))
  .then((x) => { console.log(x); })
  .then((x) => { console.log(x); throw new Error('broken'); })
  .then(() => console.log('skipped'))
  .catch((error) => `fixed: ${error.message}`)
  .then((x) => console.log(x));
```

```
20
undefined
fixed: broken
```

Дві колії: **успіх** і **помилка**. Виняток переводить на колію помилки, усі `then` на ній пропускають, а `catch`, який нормально повернув значення, повертає на колію успіху. `catch(fn)` — це просто `then(undefined, fn)`.

### 4.1. Забутий `return`

```js
const later = (value) => new Promise((resolve) => setTimeout(resolve, 5, value));
Promise.resolve()
  .then(() => { later('data'); })
  .then((x) => console.log('without return:', x))
  .then(() => later('data'))
  .then((x) => console.log('with return:   ', x));
```

```
without return: undefined
with return:    data
```

Без `return` ланцюг **не чекає**, не отримує даних і не бачить помилок того проміса.

### 4.2. Ланцюг чи гілки

```js
const base = Promise.resolve(1);
base.then((x) => x + 1);
base.then((x) => console.log('branch:', x));
base.then((x) => x + 1).then((x) => console.log('chain: ', x));
```

```
branch: 1
chain:  2
```

`base.then(…)` не змінює `base`. Два `then` на одному промісі — дві незалежні гілки, і **кожній** потрібен свій `catch`.

### 4.3. `then(ok, fail)` проти `then(ok).catch(fail)`

```js
const show = (label) => (error) => console.log(label, error.message);
const buggy = () => { throw new Error('bug in ok'); };

Promise.resolve().then(buggy, show('second argument:')).catch(show('outer catch:    '));
Promise.resolve().then(buggy).catch(show('catch:          '));
```

```
outer catch:     bug in ok
catch:           bug in ok
```

Другий аргумент ловить лише те, що було **до** нього, а `catch` — ще й помилки самого `ok`. Відрізнити «мережа впала» від «я помилився в обробці» можна тільки першим способом.

### 4.4. `finally`

```js
const show = (label) => [(value) => console.log(label, value), (error) => console.log(label, error.message)];

Promise.resolve('data').finally(() => 'other').then(...show('value kept:    '));
Promise.reject(new Error('first')).finally(() => {}).then(...show('error kept:    '));
Promise.resolve('data').finally(() => { throw new Error('cleanup'); }).then(...show('error replaced:'));
```

```
error replaced: cleanup
value kept:     data
error kept:     first
```

`finally` нічого не отримує й результату не змінює — хіба що сам упаде. Проміс, який він поверне, буде дочекано. Його місце — прибирання: сховати індикатор, закрити файл.

## 5. Що таке `thenable` і скільки триває такт

Мова визнає промісом **будь-який об'єкт із методом `then`**. Завдяки цьому колись мирно зажили різні бібліотеки, а тепер так працюють, скажімо, конструктори запитів до баз даних.

```js
const query = {
  text: 'select 1',
  then(resolve) {
    console.log('run', this.text);
    resolve([1]);
  },
};
const main = async () => {
  console.log(await query);
  const native = Promise.resolve(5);
  console.log(Promise.resolve(native) === native);
};
main();
```

```
run select 1
[ 1 ]
true
```

Наслідок: не можна повернути з `async`-функції об'єкт, що випадково має метод `then`, — його викличуть.

### 5.1. Такти

**Такт** — одна мікрозадача в ланцюзі. Різні форми запису коштують різну кількість тактів:

```js
const log = [];
const ticks = async () => {
  for (let i = 1; i <= 4; i++) {
    await null;
    log.push(`tick ${i}`);
  }
};
const value = async () => 1;
const waited = async () => await Promise.resolve(1);
const returned = async () => Promise.resolve(1);

value().then(() => log.push('value'));
waited().then(() => log.push('return await'));
returned().then(() => log.push('return promise'));
ticks().then(() => console.log(log.join('\n')));
```

```
value
tick 1
return await
tick 2
return promise
tick 3
tick 4
```

Чому `return promise` найдовший? Прив'язування до чужого проміса — це окрема мікрозадача, яка викличе його `then`, ще одна — щоб той відповів, і лише потім ваш обробник. `await` рідного проміса обходиться без цього.

**Навіщо це знати?** Щоб зрозуміти чужу загадку на співбесіді й **ніколи** не будувати на цьому програму. Якщо порядок двох дій важливий, зв'яжіть їх явно.

## 6. `async` і `await`

`async`-функція **завжди** повертає проміс. `await` зупиняє **лише її**, а потік іде далі.

```js
const loadUser = async (id) => {
  console.log('2 before await');
  const user = await { id, name: 'Ann' };
  console.log('5 after await');
  return user.name;
};

console.log('1 call');
const promise = loadUser(1);
console.log('3', promise instanceof Promise);
promise.then((name) => console.log('6', name));
console.log('4 caller goes on');
```

```
1 call
2 before await
3 true
4 caller goes on
5 after await
6 Ann
```

До першого `await` функція виконується **синхронно**, як звичайна. Усе після — «решта функції», тобто колбек, який поставлять у чергу мікрозадач. `await` робить паузу **завжди**, навіть якщо значення вже готове й не є промісом.

Ту саму функцію можна записати так:

```js
const loadUser = (id) => {
  console.log('2 before await');
  return Promise.resolve({ id, name: 'Ann' }).then((user) => {
    console.log('5 after await');
    return user.name;
  });
};
```

Як рушій «зупиняє» функцію, показано в [callbacks.md](../callbacks/callbacks.md), розділ 18: ми збираємо `await` власноруч із генератора. Колись це робила бібліотека `co`.

### 6.1. `return await`: коли потрібен

```js
const fail = async () => { throw new Error('no network'); };

const without = async () => {
  try {
    return fail();
  } catch {
    return 'handled';
  }
};
const within = async () => {
  try {
    return await fail();
  } catch {
    return 'handled';
  }
};
without().catch((error) => console.log('without:', error.message));
within().then((value) => console.log('with:   ', value));
```

```
with:    handled
without: no network
```

`return fail()` віддає проміс і виходить із `try`; відхилення станеться вже надворі. Правило: **усередині `try` — завжди `return await`**. Поза `try` слово `await` необов'язкове, але лишає функцію у стеку помилки, тож зазвичай варте того.

### 6.2. `await` на верхньому рівні

Працює лише в ES-модулях:

```js
const settings = await Promise.resolve({ debug: true });
console.log(settings.debug);
export default settings;
```

```
true
```

Модулі, що імпортують цей, зачекають на нього. Тому один повільний запит на верхньому рівні затримає старт усієї програми, а два модулі, які чекають один на одного по колу, можуть зависнути.

## 7. Помилки

### 7.1. Куди летить виняток

| Де сталося | Хто зловить |
|---|---|
| Звичайна функція | `try/catch` вище у стеку |
| `async`-функція | `try/catch` навколо **`await`** або `catch` проміса |
| Обробник `then` | наступний `catch` |
| Executor, синхронно | проміс відхиляється |
| Executor, у колбеку таймера | **ніхто** — потрібен `reject` |
| Проміс без нагляду | `unhandledRejection` |

```js
process.on('uncaughtException', (error) => console.log('process:', error.message));

new Promise(() => { throw new Error('in executor'); })
  .catch((error) => console.log('caught:', error.message));

new Promise(() => { setTimeout(() => { throw new Error('in timer'); }); })
  .catch(() => console.log('never'));
```

```
caught: in executor
process: in timer
```

### 7.2. Необроблене відхилення

Відхилений проміс, у якого **до кінця черги мікрозадач** не з'явився обробник, вважають необробленим. Node завершує процес із кодом 1, браузер пише в консоль і створює подію `unhandledrejection`.

Найпідступніший випадок — запустили разом, а чекають по черзі:

```js
process.on('unhandledRejection', (error) => console.log('unhandled:', error.message));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const slow = async () => { await wait(20); return 'slow'; };
const quickFail = async () => { await wait(5); throw new Error('quick'); };

const main = async () => {
  const a = slow();
  const b = quickFail();
  try {
    await a;
    await b;
  } catch (error) {
    console.log('caught:', error.message);
  }
};
main();
```

```
unhandled: quick
caught: quick
```

`try/catch` є, помилку зловлено — але запізно. На 5-й мілісекунді `b` відхилився, а до `await b` ще не дійшли. Без глобального обробника Node **уже завершив би процес**. Ліки — `await Promise.all([a, b])`: він слухає всіх одразу.

Глобальний обробник існує, щоб **записати** помилку й завершитися, а не щоб працювати далі, ніби нічого не сталося.

### 7.3. Проміс без нагляду

`save();` без `await` зветься «випустив і забув» (*fire and forget*). Інколи так і треба, але скажіть про це явно:

```js
save().catch(report);
```

Правило `no-floating-promises` з `typescript-eslint` знаходить забуті `await` автоматично.

### 7.4. Синхронний виняток у функції, що обіцяє проміс

```js
const risky = (text) => {
  const data = JSON.parse(text);
  return Promise.resolve(data);
};
try {
  risky('{').catch(() => console.log('never'));
} catch (error) {
  console.log('escaped synchronously:', error.name);
}
Promise.try(risky, '{').catch((error) => console.log('Promise.try:', error.name));
```

```
escaped synchronously: SyntaxError
Promise.try: SyntaxError
```

Функція, що повертає проміс, повинна повідомляти про помилки **лише** через нього. Найпростіше — оголосити її `async`. Чужу функцію вирівняє `Promise.try` (ES2025).

### 7.5. Додати зміст і не проковтнути зайвого

```js
const loadSettings = async () => {
  try {
    return await require('node:fs/promises').readFile('missing.json', 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return '{}';
    throw new Error('settings are broken', { cause: error });
  }
};
loadSettings().then(console.log);
```

```
{}
```

Обробляйте лише ту помилку, яку **розумієте**; решту передавайте далі з `cause`. Порожній `catch {}` ховає і збої мережі, і ваші описки.

## 8. Кілька промісів разом

| Комбінатор | Успіх | Відмова | Порожній список |
|---|---|---|---|
| `Promise.all` | усі успішні → масив | **перша** помилка | одразу `[]` |
| `Promise.allSettled` | завжди, коли всі завершені | ніколи | одразу `[]` |
| `Promise.race` | перший завершений успішний | перший завершений відхилений | **вічно чекає** |
| `Promise.any` | перший **успішний** | усі відхилені → `AggregateError` | одразу `AggregateError` |

```js
const wait = (ms, value) => new Promise((resolve) => setTimeout(resolve, ms, value));
const fail = (ms, text) => new Promise((_, reject) => setTimeout(reject, ms, new Error(text)));
const show = (label, promise) => promise.then(
  (value) => console.log(label, value),
  (error) => console.log(label, error.name, error.errors?.length ?? error.message),
);

const main = async () => {
  await show('all     ', Promise.all([wait(20, 'a'), wait(5, 'b'), 'c']));
  await show('all     ', Promise.all([wait(20, 'a'), fail(5, 'x')]));
  await show('race    ', Promise.race([wait(20, 'a'), fail(5, 'x')]));
  await show('any     ', Promise.any([wait(20, 'a'), fail(5, 'x')]));
  await show('any     ', Promise.any([fail(1, 'x'), fail(5, 'y')]));
  const settled = await Promise.allSettled([wait(5, 'a'), fail(5, 'x')]);
  for (const { status, value, reason } of settled) console.log(status, value ?? reason.message);
};
main();
```

```
all      [ 'a', 'b', 'c' ]
all      Error x
race     Error x
any      a
any      AggregateError 2
fulfilled a
rejected x
```

- Порядок у масиві — порядок **входу**, а не завершення.
- Значення, які не є промісами, теж приймають.
- Комбінатор **нічого не запускає** й **нічого не зупиняє**. Після відмови `all` решта запитів триває, їхні результати викинуть. Зупиняти — справа `AbortController` (розділ 12).
- Пізніші помилки «програлих» комбінатор тихо поглинає, `unhandledRejection` не буде.

**Що обрати?** Без будь-якого з результатів продовжувати немає сенсу — `all`. Кожен корисний окремо — `allSettled`. Кілька рівноцінних джерел — `any`. Змагання з часом чи скасуванням — `race`.

## 9. Послідовно чи разом

```js
const start = performance.now();
const stamp = () => `${Math.round((performance.now() - start) / 40) * 40} ms`;
const load = (name) => new Promise((resolve) => setTimeout(resolve, 40, name));

const main = async () => {
  const a = await load('a');
  const b = await load('b');
  console.log('one by one:', a, b, stamp());

  const [c, d] = await Promise.all([load('c'), load('d')]);
  console.log('together:  ', c, d, stamp());
};
main();
```

```
one by one: a b 80 ms
together:   c d 120 ms
```

Питання завжди одне: **чи потрібен цьому запитові результат попереднього?** Ні — запускайте разом. Послідовні `await` для незалежних запитів звуть **водоспадом**, і це найчастіша причина повільних сторінок.

Для складніших залежностей намалюйте граф. Замовлення й поради потребують користувача, а курс валют не потребує нікого:

```js
const [user, rate] = await Promise.all([loadUser(id), loadRate()]);
const [orders, tips] = await Promise.all([loadOrders(user), loadTips(user)]);
```

Тут `orders` чекає ще й на `rate`, хоча він йому не потрібен. Точніше — описати кожну залежність окремо:

```js
const userPromise = loadUser(id);
const [user, rate, orders, tips] = await Promise.all([
  userPromise,
  loadRate(),
  userPromise.then(loadOrders),
  userPromise.then(loadTips),
]);
```

### 9.1. Цикли

| Запис | Поведінка |
|---|---|
| `for (const x of xs) await f(x)` | по черзі, зупиниться на першій помилці |
| `await Promise.all(xs.map(f))` | усі разом |
| `xs.forEach(async …)` | усі разом, **ніхто не чекає**, помилки губляться |
| `xs.filter(async …)` | не фільтрує: проміс завжди істинний |
| `for await (const x of xs)` | читає по черзі; для асинхронних джерел (розділ 14) |

Асинхронний фільтр роблять у два кроки:

```js
const isActive = async (id) => id % 2 === 1;
const main = async () => {
  const ids = [1, 2, 3];
  const flags = await Promise.all(ids.map(isActive));
  console.log(ids.filter((_, index) => flags[index]));
};
main();
```

```
[ 1, 3 ]
```

По черзі йдуть навмисне, коли порядок важливий (міграції бази, повідомлення в чаті) або сервер просить не поспішати.

## 10. Обмежена одночасність

Тисяча `fetch` в одному `Promise.all` — це тисяча з'єднань, вичерпана пам'ять і відповідь «429 забагато запитів». Потрібне щось середнє: **кілька робітників розбирають спільний список**.

```js
const mapLimit = async (items, limit, work) => {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await work(items[index], index);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
};

let active = 0;
let peak = 0;
const download = async (n) => {
  peak = Math.max(peak, ++active);
  await new Promise((resolve) => setTimeout(resolve, 10 * (4 - n)));
  active--;
  return n * n;
};
mapLimit([1, 2, 3, 1, 2], 2, download).then((results) => console.log(results, 'peak', peak));
```

```
[ 1, 4, 9, 1, 4 ] peak 2
```

`const index = next++` безпечний: між читанням і збільшенням немає `await`, отже, ніхто не втрутиться. Різати список на пачки по N і чекати кожну через `Promise.all` простіше, але гірше: уся пачка чекає на найповільнішого.

Коли обмежити треба роботу з **різних** місць програми, потрібен **семафор** — лічильник дозволів:

```js
const createSemaphore = (permits) => {
  const waiting = [];
  const release = () => {
    const next = waiting.shift();
    if (next) next();
    else permits++;
  };
  return async (work) => {
    if (permits > 0) permits--;
    else await new Promise((resolve) => waiting.push(resolve));
    try {
      return await work();
    } finally {
      release();
    }
  };
};

const limit = createSemaphore(2);
const log = [];
const job = (name, ms) => limit(async () => {
  log.push(`+${name}`);
  await new Promise((resolve) => setTimeout(resolve, ms));
  log.push(`-${name}`);
});
Promise.all([job('a', 40), job('b', 10), job('c', 10)]).then(() => console.log(log.join(' ')));
```

```
+a +b -b +c -c -a
```

`release` передає дозвіл **прямо наступному**, не повертаючи його в лічильник: інакше хтось новий міг би проскочити поза чергою. `finally` поверне дозвіл навіть після помилки.

## 11. Гонки: один потік не рятує

«У JavaScript немає гонок, бо потік один» — небезпечна напівправда. Немає гонок **між двома `await`**. А кожен `await` — це двері, у які будь-хто може зайти.

```js
const wait = () => new Promise((resolve) => setTimeout(resolve, 5));
const db = { balance: 100 };
const read = async () => { await wait(); return db.balance; };
const write = async (value) => { await wait(); db.balance = value; };

const withdraw = async (amount) => {
  const balance = await read();
  if (balance < amount) return 'refused';
  await write(balance - amount);
  return 'paid';
};

const createLock = () => {
  let tail = Promise.resolve();
  return (work) => {
    const result = tail.then(work);
    tail = result.catch(() => {});
    return result;
  };
};

const main = async () => {
  console.log(await Promise.all([withdraw(80), withdraw(80)]), db.balance);

  db.balance = 100;
  const lock = createLock();
  console.log(await Promise.all([lock(() => withdraw(80)), lock(() => withdraw(80))]), db.balance);
};
main();
```

```
[ 'paid', 'paid' ] 20
[ 'paid', 'refused' ] 20
```

Обидва прочитали 100, обидва дозволили, видано 160 при балансі 100. Замок шикує роботу в чергу: кожен чекає на `tail` попереднього. `catch` на `tail` потрібен, щоб чужа помилка не зупинила чергу.

Замок у пам'яті захищає **один процес**. Якщо серверів кілька, рятує лише база: транзакція або `update … set balance = balance - 80 where balance >= 80`.

Непомітний різновид тієї самої помилки:

```js
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let total = 0;
const addWrong = async (n) => { total += await wait(1).then(() => n); };
const addRight = async (n) => { const value = await wait(1).then(() => n); total += value; };

const main = async () => {
  await Promise.all([1, 2, 3].map(addWrong));
  console.log('wrong:', total);
  total = 0;
  await Promise.all([1, 2, 3].map(addRight));
  console.log('right:', total);
};
main();
```

```
wrong: 3
right: 6
```

`total += await x` читає `total` **до** паузи, а записує після.

### 11.1. Перемагає останній

Користувач набрав `ca`, потім `cat`. Відповідь на `ca` прийшла пізніше й затерла правильну. Ліки: скасувати попередній запит.

```js
const request = (text, signal) => new Promise((resolve, reject) => {
  const timer = setTimeout(resolve, text === 'ca' ? 30 : 5, `results for ${text}`);
  signal.addEventListener('abort', () => {
    clearTimeout(timer);
    reject(signal.reason);
  }, { once: true });
});

let controller;
const search = async (text) => {
  controller?.abort();
  controller = new AbortController();
  try {
    console.log(await request(text, controller.signal));
  } catch (error) {
    if (error.name !== 'AbortError') throw error;
    console.log('cancelled', text);
  }
};
search('ca');
search('cat');
```

```
cancelled ca
results for cat
```

### 11.2. Один запит на всіх

Десять компонентів одночасно просять того самого користувача. Кешуйте **проміс**, а не результат:

```js
let requests = 0;
const loadUser = async (id) => {
  requests++;
  if (requests === 1) throw new Error('network');
  return `user ${id}`;
};

const cache = new Map();
const getUser = (id) => {
  if (!cache.has(id)) {
    const promise = loadUser(id);
    promise.catch(() => cache.delete(id));
    cache.set(id, promise);
  }
  return cache.get(id);
};

const main = async () => {
  const first = await Promise.allSettled([getUser(1), getUser(1)]);
  console.log(first.map((r) => r.status), 'requests', requests);
  console.log(await Promise.all([getUser(1), getUser(1)]), 'requests', requests);
};
main();
```

```
[ 'rejected', 'rejected' ] requests 1
[ 'user 1', 'user 1' ] requests 2
```

Якби кешували результат, обидва виклики не знайшли б його в кеші й пішли в мережу. А невдалий проміс треба **прибрати**, інакше помилка залишиться там назавжди.

## 12. Скасування

Проміс скасувати не можна: він лише квитанція. Скасовують **роботу**, а для цього їй передають **сигнал**.

- `AbortController` — кнопка. Є в того, хто вирішує.
- `signal` — лампочка. Її дають тим, хто працює.

```js
const sleep = (ms, { signal } = {}) => new Promise((resolve, reject) => {
  signal?.throwIfAborted();
  const onAbort = () => {
    clearTimeout(timer);
    reject(signal.reason);
  };
  const timer = setTimeout(() => {
    signal?.removeEventListener('abort', onAbort);
    resolve('slept');
  }, ms);
  signal?.addEventListener('abort', onAbort, { once: true });
});
const report = (label, promise) => promise.then(
  (value) => console.log(label, value),
  (error) => console.log(label, error.name ?? error),
);

const main = async () => {
  await report('finished:', sleep(5));
  const controller = new AbortController();
  setTimeout(() => controller.abort(), 5);
  await report('by hand: ', sleep(1000, { signal: controller.signal }));
  await report('too late:', sleep(5, { signal: controller.signal }));
  await report('timeout: ', sleep(1000, { signal: AbortSignal.timeout(5) }));
  const either = AbortSignal.any([new AbortController().signal, AbortSignal.timeout(5)]);
  await report('any:     ', sleep(1000, { signal: either }));
  await report('reason:  ', sleep(5, { signal: AbortSignal.abort('user left') }));
};
main();
```

```
finished: slept
by hand:  AbortError
too late: AbortError
timeout:  TimeoutError
any:      TimeoutError
reason:   user left
```

`throwIfAborted` кидає всередині конструктора, а той перетворює виняток на відхилення. Готовий `sleep` із сигналом є в `node:timers/promises`; `fetch`, `addEventListener`, `fs` і потоки теж приймають `signal`.

**Правила**

1. Приймаєте `signal` — передайте його **далі**, в усі внутрішні виклики.
2. У довгому циклі кличте `signal.throwIfAborted()` на кожному кроці.
3. `AbortError` — не збій: не показуйте його людині й не повторюйте запит.
4. Скасування в браузері не означає, що сервер нічого не зробив. Платіж міг пройти.

### 12.1. Одна впала — зупинити решту

`Promise.all` повідомить про помилку, але інші працюватимуть далі. **Структурована конкурентність** — правило «дочірня робота не переживає батьківську»:

```js
const { setTimeout: sleep } = require('node:timers/promises');

const allOrNothing = async (tasks) => {
  const controller = new AbortController();
  const running = tasks.map((task) => task(controller.signal));
  try {
    return await Promise.all(running);
  } catch (error) {
    controller.abort(error);
    await Promise.allSettled(running);
    throw error;
  }
};

const task = (name, ms, fails) => async (signal) => {
  try {
    await sleep(ms, null, { signal });
    if (fails) throw new Error(`${name} failed`);
    console.log(name, 'finished');
  } catch (error) {
    if (error.name === 'AbortError') console.log(name, 'stopped');
    throw error;
  }
};

allOrNothing([task('a', 5), task('b', 15, true), task('c', 1000)])
  .catch((error) => console.log(error.message));
```

```
a finished
c stopped
b failed
```

`allSettled` наприкінці важливий: функція повернеться лише тоді, коли **справді ніхто** вже не працює й не чіпає спільних даних.

## 13. Таймаути й повтори

**Таймаут** потрібен кожному мережевому запитові: без нього один завислий сервер забере всі ваші з'єднання. `Promise.race` з таймером годиться, коли роботу зупинити не можна; коли можна — `AbortSignal.timeout`.

```js
const withTimeout = (promise, ms) => {
  const { promise: timeout, reject } = Promise.withResolvers();
  const timer = setTimeout(() => reject(new Error(`no answer in ${ms} ms`)), ms);
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
};
const wait = (ms, value) => new Promise((resolve) => setTimeout(resolve, ms, value));

withTimeout(wait(5, 'in time'), 50).then(console.log);
withTimeout(wait(60, 'late'), 20).catch((error) => console.log(error.message));
```

```
in time
no answer in 20 ms
```

Без `clearTimeout` забутий таймер не дасть процесові Node завершитися.

**Повтор** лікує лише **тимчасові** збої:

```js
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const retry = async (work, { attempts = 4, base = 10, max = 1000, canRetry = () => true } = {}) => {
  for (let attempt = 1; ; attempt++) {
    try {
      return await work(attempt);
    } catch (error) {
      if (attempt === attempts || !canRetry(error)) throw error;
      const ceiling = Math.min(max, base * 2 ** (attempt - 1));
      await sleep(Math.random() * ceiling);
    }
  }
};

const canRetry = (error) => error.status === 429 || error.status >= 500;
const answer = (status) => Object.assign(new Error(`status ${status}`), { status });

const main = async () => {
  console.log(await retry(async (n) => { if (n < 3) throw answer(503); return `ok, attempt ${n}`; }, { canRetry }));
  let calls = 0;
  await retry(async () => { calls++; throw answer(404); }, { canRetry })
    .catch((error) => console.log(error.message, 'calls', calls));
};
main();
```

```
ok, attempt 3
status 404 calls 1
```

- Пауза **подвоюється**: якщо сервер перевантажений, часті спроби його доб'ють.
- **Випадкова частка** (*jitter*) розводить клієнтів у часі: інакше всі, хто впав разом, повернуться теж разом.
- Повторюють 429, 5xx, обрив мережі. Не повторюють 400, 401, 404: відповідь буде та сама.
- Повторюють лише **ідемпотентне** — те, що безпечно зробити двічі. Для платежу надсилають ключ ідемпотентності.
- Сервер прислав `Retry-After` — слухайтеся його.
- Обмежте і кожну спробу, і **загальний** час.

Якщо сервер лежить довго, повтори вже шкодять. **Запобіжник** (*circuit breaker*) після кількох збоїв поспіль якийсь час відмовляє одразу, а потім пускає одну пробну спробу.

## 14. Асинхронна ітерація

Проміс — **одне** значення згодом. **Багато** значень згодом — асинхронний ітератор.

| | Одне | Багато |
|---|---|---|
| Зараз | значення | ітератор, `for…of` |
| Згодом | проміс, `await` | асинхронний ітератор, `for await…of` |

Протокол: `Symbol.asyncIterator` повертає об'єкт, у якого `next()` дає проміс `{ value, done }`. Руками його майже не пишуть — є **асинхронні генератори**:

```js
const pages = { 1: { items: ['a', 'b'], next: 2 }, 2: { items: ['c'], next: 3 }, 3: { items: ['d'], next: null } };
const loadPage = async (number) => {
  console.log('load page', number);
  return pages[number];
};

async function* allItems() {
  let page = 1;
  try {
    while (page) {
      const { items, next } = await loadPage(page);
      yield* items;
      page = next;
    }
  } finally {
    console.log('clean up');
  }
}

const main = async () => {
  for await (const item of allItems()) {
    console.log(item);
    if (item === 'c') break;
  }
};
main();
```

```
load page 1
a
b
load page 2
c
clean up
```

Третю сторінку **не завантажено**: генератор лінивий, працює лише тоді, коли в нього просять. `break`, `return` чи виняток у циклі викликають `return()` генератора, тож `finally` прибере за собою.

Той, хто читає, задає темп, і **зворотний тиск** з'являється сам. Саме тому потоки Node читають через `for await`.

### 14.1. `for await` по масиву промісів — пастка

```js
process.on('unhandledRejection', (error) => console.log('unhandled:', error.message));
const wait = (ms, value) => new Promise((resolve) => setTimeout(resolve, ms, value));
const fail = (ms, text) => new Promise((_, reject) => setTimeout(reject, ms, new Error(text)));

const main = async () => {
  try {
    for await (const value of [wait(20, 'slow'), fail(5, 'quick')]) console.log(value);
  } catch (error) {
    console.log('caught:', error.message);
  }
  console.log(await Array.fromAsync([wait(5, 1), 2, Promise.resolve(3)]));
};
main();
```

```
unhandled: quick
slow
caught: quick
[ 1, 2, 3 ]
```

Та сама біда, що в розділі 7.2: доки чекали першого, другий відхилився без нагляду. Для готового масиву промісів є `Promise.all`; `for await` — для **джерел**.

### 14.2. У порядку готовності

```js
const wait = (ms, value) => new Promise((resolve) => setTimeout(resolve, ms, value));

async function* asReady(promises) {
  const pending = new Map(promises.map((promise, index) => [index, promise.then((value) => ({ index, value }))]));
  while (pending.size > 0) {
    const { index, value } = await Promise.race(pending.values());
    pending.delete(index);
    yield value;
  }
}

const main = async () => {
  for await (const value of asReady([wait(60, 'slow'), wait(5, 'fast'), wait(30, 'middle')])) console.log(value);
};
main();
```

```
fast
middle
slow
```

## 15. Проміс, який завершують ззовні

```js
const createGate = () => {
  let { promise, resolve } = Promise.withResolvers();
  return {
    open: () => resolve(),
    close: () => { ({ promise, resolve } = Promise.withResolvers()); },
    pass: () => promise,
  };
};

const gate = createGate();
const visitor = async (name) => {
  await gate.pass();
  console.log(name, 'passed');
};
visitor('Ann');
visitor('Bob');
setTimeout(() => { console.log('open'); gate.open(); }, 5);
```

```
open
Ann passed
Bob passed
```

`Promise.withResolvers` (ES2024) віддає проміс разом із його кнопками. Він доречний там, де «почати чекати» і «дочекатися» живуть у різних місцях: відповідь із воркера, діалог підтвердження, «база готова». Подію в проміс перетворює `events.once`, потік подій у цикл — `events.on`: [callbacks.md](../callbacks/callbacks.md), розділ 12.

## 16. Прибирання: `await using`

З'єднання, файл, замок треба закрити за будь-якого кінця. `try/finally` працює, але вкладається й забувається. `await using` дає ресурсам область видимості:

```js
const connect = (name) => {
  console.log('open', name);
  return {
    name,
    async [Symbol.asyncDispose]() {
      await null;
      console.log('close', name);
    },
  };
};

const main = async () => {
  await using db = connect('db');
  await using file = connect('file');
  console.log('work with', db.name, file.name);
  throw new Error('broken');
};
main().catch((error) => console.log(error.message));
```

```
open db
open file
work with db file
close file
close db
broken
```

Закриття — у **зворотному** порядку й навіть після помилки. У Node 24 і Chrome це вже є, у старіших середовищах — через TypeScript.

## 17. Воркери: справжня паралельність

Коли треба не чекати, а **рахувати**, потрібен ще один кухар — окремий потік зі своїм циклом подій і своєю пам'яттю.

```js
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');

const countPrimes = (limit) => {
  let count = 0;
  for (let n = 2; n < limit; n++) {
    let prime = true;
    for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; }
    if (prime) count++;
  }
  return count;
};

if (isMainThread) {
  const inWorker = (limit) => new Promise((resolve, reject) => {
    const worker = new Worker(__filename, { workerData: limit });
    worker.once('message', resolve);
    worker.once('error', reject);
  });
  let ticks = 0;
  const timer = setInterval(() => ticks++, 1);
  inWorker(1000000).then((count) => {
    clearInterval(timer);
    console.log(count, 'main thread was alive:', ticks > 3);
  });
} else {
  parentPort.postMessage(countPrimes(workerData));
}
```

```
78498 main thread was alive: true
```

- Повідомлення **копіюють** (алгоритм структурованого клонування). Функції так не передаси.
- Великий `ArrayBuffer` можна **передати** (*transfer*) без копіювання: у відправника він спорожніє.
- `SharedArrayBuffer` справді спільний, і там уже є справжні гонки між потоками; для них існує `Atomics`.
- Запуск воркера коштує десятки мілісекунд. Тримайте пул, а не створюйте на кожну дію.
- У браузері це `new Worker(url)`; доступу до DOM немає.

Для мережі воркери **не потрібні**: чекати вміє й один потік.

## 18. `fetch` без ілюзій

```js
const http = require('node:http');
const server = http.createServer((request, response) => {
  if (request.url === '/slow') return setTimeout(() => response.end('{}'), 200);
  response.statusCode = request.url === '/user' ? 200 : 404;
  response.setHeader('content-type', 'application/json');
  response.end(JSON.stringify(response.statusCode === 200 ? { name: 'Ann' } : { error: 'not found' }));
});

const getJson = async (url, { signal, timeout = 5000 } = {}) => {
  const signals = [AbortSignal.timeout(timeout), signal].filter(Boolean);
  const response = await fetch(url, { signal: AbortSignal.any(signals) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
};

server.listen(0, '127.0.0.1', async () => {
  const base = `http://127.0.0.1:${server.address().port}`;
  const raw = await fetch(`${base}/missing`);
  console.log('404 is not an exception:', raw.ok, raw.status);
  await raw.text();
  await raw.text().catch((error) => console.log('second read:', error.name));

  console.log(await getJson(`${base}/user`));
  await getJson(`${base}/missing`).catch((error) => console.log(error.message));
  await getJson(`${base}/slow`, { timeout: 30 }).catch((error) => console.log(error.name));
  server.close();
  server.closeAllConnections();
});
```

```
404 is not an exception: false 404
second read: TypeError
{ name: 'Ann' }
HTTP 404
TimeoutError
```

- `fetch` відхиляється лише тоді, коли відповіді **немає**: мережа, CORS, скасування. На 404 і 500 — виконується. Перевіряйте `response.ok`.
- Чекань **два**: спершу заголовки, потім тіло. Обірватися може на обох.
- Тіло читають **раз**; потрібно двічі — `response.clone()`.
- Зручного типового таймауту немає — задавайте свій.

## 19. Напишімо проміс самі

Найкращий спосіб перестати боятися промісів — зібрати свій. Уся механіка вміщається в п'ятдесят рядків:

```js
class MyPromise {
  #state = 'pending';
  #value;
  #waiting = [];

  constructor(executor) {
    const { resolve, reject } = this.#createResolvers();
    try {
      executor(resolve, reject);
    } catch (error) {
      reject(error);
    }
  }

  #createResolvers() {
    let locked = false;
    const once = (fn) => (value) => {
      if (locked) return;
      locked = true;
      fn(value);
    };
    return {
      resolve: once((value) => this.#resolve(value)),
      reject: once((error) => this.#settle('rejected', error)),
    };
  }

  #resolve(value) {
    if (value === this) return this.#settle('rejected', new TypeError('promise waits for itself'));
    let then;
    try {
      then = Object(value) === value ? value.then : undefined;
    } catch (error) {
      return this.#settle('rejected', error);
    }
    if (typeof then !== 'function') return this.#settle('fulfilled', value);
    queueMicrotask(() => {
      const { resolve, reject } = this.#createResolvers();
      try {
        then.call(value, resolve, reject);
      } catch (error) {
        reject(error);
      }
    });
  }

  #settle(state, value) {
    this.#state = state;
    this.#value = value;
    for (const react of this.#waiting.splice(0)) queueMicrotask(react);
  }

  then(onOk, onFail) {
    return new MyPromise((resolve, reject) => {
      const react = () => {
        const ok = this.#state === 'fulfilled';
        const handler = ok ? onOk : onFail;
        if (typeof handler !== 'function') return ok ? resolve(this.#value) : reject(this.#value);
        try {
          resolve(handler(this.#value));
        } catch (error) {
          reject(error);
        }
      };
      if (this.#state === 'pending') this.#waiting.push(react);
      else queueMicrotask(react);
    });
  }

  catch(onFail) {
    return this.then(undefined, onFail);
  }
}

const scenario = (P) => new Promise((finish) => {
  const log = [];
  const make = (value) => new P((resolve) => resolve(value));
  make(1).then((x) => { log.push(x); throw new Error('e'); }).then(() => log.push('skip')).catch((e) => log.push(e.message));
  make().then(() => make('inner')).then((x) => log.push(x));
  make(make('nested')).then((x) => log.push(x));
  let tick = make();
  for (let i = 1; i <= 6; i++) tick = tick.then(() => log.push(`t${i}`));
  new P((resolve) => setTimeout(resolve, 5, 'timer')).then((x) => log.push(x));
  setTimeout(() => finish(log.join(' ')), 20);
});

const main = async () => {
  const mine = await scenario(MyPromise);
  console.log(mine);
  console.log('same order as native:', mine === await scenario(Promise));
  console.log(await new MyPromise((resolve) => resolve('await works too')));
};
main();
```

```
1 t1 t2 e nested t3 inner t4 t5 t6 timer
same order as native: true
await works too
```

Де тут правила з попередніх розділів:

- `once` — «завершується раз» і «прив'язаний назавжди» (розділ 3);
- `#waiting` — кілька слухачів одного проміса;
- `queueMicrotask(react)` — обробник **ніколи** не спрацює одразу;
- `then` повертає новий `MyPromise`, а `try/catch` у ньому переводить виняток на колію помилки (розділ 4);
- мікрозадача в `#resolve` — зайві такти за чужий проміс (розділ 5).

## 20. TypeScript, React, Vue

```ts
const loadUser = async (id: number): Promise<{ name: string }> => ({ name: `user ${id}` });
type User = Awaited<ReturnType<typeof loadUser>>;

const pair = async () => {
  const [user, count] = await Promise.all([loadUser(1), Promise.resolve(3)]);
  return user.name.length + count;
};
```

- `Promise.all` зберігає тип **кожного** місця кортежу.
- `Awaited<T>` дістає значення з проміса, хоч би скільки їх вкладено.
- У `catch (error)` тип `unknown`: спершу перевірте `error instanceof Error`. Тип помилки в `Promise<T>` не записати.

**React.** Ефект не може бути `async`-функцією: він має повернути прибирання, а не проміс. Прибирання й розв'язує гонку:

```js
useEffect(() => {
  const controller = new AbortController();
  loadUser(id, { signal: controller.signal })
    .then(setUser)
    .catch((error) => {
      if (error.name !== 'AbortError') setError(error);
    });
  return () => controller.abort();
}, [id]);
```

**Vue.** Те саме робить `watch` з `onCleanup`. Після `await` у `setup` екземпляр компонента вже невідомий, тому `onMounted` та подібні викликають **до** першого `await` (у `<script setup>` про це дбає компілятор).

## 21. Тести й налагодження

**Повертайте проміс із тесту** або робіть його `async`. Забутий `await` перед твердженням дасть зелений тест, який нічого не перевіряє.

Час підробляють. Але між стрибками треба дати виконатися мікрозадачам:

```js
const { mock } = require('node:test');
mock.timers.enable({ apis: ['setTimeout'] });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const flush = () => new Promise((resolve) => setImmediate(resolve));

const log = [];
const work = async () => {
  await sleep(1000);
  log.push('one');
  await sleep(1000);
  log.push('two');
};
const main = async () => {
  work();
  mock.timers.tick(2000);
  await flush();
  console.log('one big jump:  ', log);
  mock.timers.tick(1000);
  await flush();
  console.log('one more jump: ', log);
};
main();
```

```
one big jump:   [ 'one' ]
one more jump:  [ 'one', 'two' ]
```

Стрибок одразу на 2000 мс не допоміг: другого таймера **ще не існувало**, бо його створює продовження після `await`.

**Стек.** Після `await` справжнього стека вже немає, але V8 відновлює його для `async`-функцій — рядки `at async`. Для голих `then` такого ланцюга немає:

```js
const fail = async () => { await null; throw new Error('x'); };
const callers = (error) => error.stack.split('\n').slice(1).map((line) => line.trim().split(' (')[0]);

const withAwait = async () => { await fail(); };
const withThen = () => Promise.resolve().then(() => fail());

const main = async () => {
  await withAwait().catch((error) => console.log(callers(error)));
  await withThen().catch((error) => console.log(callers(error).some((line) => line.includes('withThen'))));
};
main();
```

```
[ 'at fail', 'at async withAwait', 'at async main' ]
false
```

**Програма мовчки завершилася.** Проміс, який нікого не чекає, **не тримає** процес живим. Node виходить, коли немає таймерів, з'єднань і файлів у роботі. Якщо це сталося під час `await` на верхньому рівні ES-модуля, код виходу 13 — «чекання, яке ніхто не завершить».

**Програма не завершується.** Навпаки, щось живе: незачищений таймер, відкритий сервер. Таймерові, який не повинен тримати процес, кажуть `timer.unref()`.

## 22. Вартість і пам'ять

- Один `await` коштує частки мікросекунди. Для запиту це ніщо, для мільйона елементів у циклі — відчутно: обробляйте пачками.
- Довгий синхронний шматок страшніший за будь-яку кількість промісів. Як ділити роботу — [07.1-event-loop-and-async.md](../../performance/07.1-event-loop-and-async.md).
- Вічний `pending` сам по собі збирач сміття прибере, якщо на нього **ніхто не посилається**. Але слухач чи таймер, який тримає його `resolve`, триматиме й усе замикання.
- `Promise.race([short, forever])` у циклі додає до `forever` нових слухачів на кожному колі, і вони накопичуються. Довговічний сигнал краще слухати через `addEventListener` і **знімати** слухача.

## 23. Кілька способів думати

| Модель | Картина |
|---|---|
| **Кухар** | один потік, багато страв; погано лише стояти над каструлею |
| **Квитанція** | проміс — не робота, а право отримати результат |
| **Дві колії** | успіх і помилка; `throw` переводить на одну, `catch` повертає на іншу |
| **Двері** | кожен `await` — місце, де світ може змінитися |
| **Граф** | стрілки «потребує результату»; усе без стрілки між собою — разом |
| **Дерево** | хто запустив роботу, той відповідає за її кінець і скасування |

## 24. Ключовий приклад: сторінка з чотирьох запитів — трьома способами

Користувач (40 мс) потрібен замовленням (40 мс) і порадам (200 мс). Курс (40 мс) не залежить ні від кого. Поради — приємна дрібниця, без них сторінка жива.

```js
const { setTimeout: sleep } = require('node:timers/promises');
const load = async (name, ms, signal) => {
  await sleep(ms, null, { signal });
  return name;
};
const user = () => load('user', 40);
const rate = () => load('rate', 40);
const orders = () => load('orders', 40);
const tips = (signal) => load('tips', 200, signal);

const oneByOne = async () => [await user(), await rate(), await orders(), await tips()];

const byGraph = async () => {
  const userPromise = user();
  return Promise.all([userPromise, rate(), userPromise.then(() => orders()), userPromise.then(() => tips())]);
};

const withOptional = async () => {
  const userPromise = user();
  const optional = userPromise.then(() => tips(AbortSignal.timeout(40))).catch(() => 'no tips');
  return Promise.all([userPromise, rate(), userPromise.then(() => orders()), optional]);
};

const main = async () => {
  for (const way of [oneByOne, byGraph, withOptional]) {
    const start = performance.now();
    const result = await way();
    console.log(way.name.padEnd(13), `~${Math.floor((performance.now() - start) / 40) * 40} ms`, result.join(', '));
  }
};
main();
```

```
oneByOne      ~320 ms user, rate, orders, tips
byGraph       ~240 ms user, rate, orders, tips
withOptional  ~80 ms user, rate, orders, no tips
```

**Спосіб 1 — по черзі** ✓. Правильно, але час — **сума** всіх запитів.

**Спосіб 2 — за графом** ✓. Час — **найдовший шлях**: користувач → поради.

**Спосіб 3 — обов'язкове й бажане** ✓. Поради мають свій ліміт часу і свій `catch`; сторінка більше не залежить від найповільнішого.

**Урок:** спершу малюйте **стрілки залежностей**, тоді питайте про кожен запит: «що буде, якщо він забариться або впаде?» Код — лише запис відповідей.

## Передбачте

1. `const a = f(); const b = g(); await a; await b;` — чи виконуються `f` і `g` одночасно? 2. Скільки мілісекунд чекатиме `await Promise.all([sleep(10), sleep(30)])`? 3. Чи зупинить `Promise.race([load(), timeout])` запит, який програв? 4. `await undefined` — чи є пауза?

*Міркування:* 1 — чекання так, але відхилення `b` до `await b` стане необробленим. 2 — 30: час найдовшого. 3 — ні, лише перестане його слухати. 4 — є: один такт, далі код піде мікрозадачею.

## Типові помилки

| Помилка | Правильно |
|---|---|
| Забутий `await` | правило `no-floating-promises` |
| `await` по черзі для незалежного | `Promise.all` |
| `Promise.all` на тисячу запитів | `mapLimit`, семафор |
| `forEach(async …)` | `for…of` або `all` + `map` |
| `return promise` усередині `try` | `return await promise` |
| `new Promise(async …)` | звичайна `async`-функція |
| `then` без `return` | `return` або `await` |
| `total += await x` | спершу `await`, потім `+=` |
| Перевірка, `await`, дія | замок або транзакція |
| Кеш результату | кеш проміса |
| `fetch` без `response.ok` | перевірити й кинути |
| Повтор усіх помилок одразу | лише тимчасові, з паузою й випадковістю |
| Порожній `catch {}` | обробити відоме, решту кинути далі |
| «`async` робить код паралельним» | лише чекання; рахує воркер |

## Коротко

- Один потік, задача виконується до кінця, після неї — **всі** мікрозадачі, потім наступна задача.
- Проміс — квитанція: завершується раз, роботу не запускає й не зупиняє.
- `then` повертає новий проміс; `return` і `throw` в обробнику вирішують його долю.
- `await` зупиняє функцію, а не потік; до першого `await` усе синхронно.
- Незалежне запускайте разом, залежне — за графом, багато — з обмеженням.
- Кожен `await` — місце можливої гонки.
- Скасовують роботу, а не проміс: `AbortController`, сигнал передають углиб.
- Кожному запитові — таймаут; повтор — лише для тимчасового й ідемпотентного.
- Багато значень у часі — `async function*` і `for await`.
- Рахувати — у воркер.

---

## Задачі для закріплення

70 задач від простих до складних. Спершу дайте відповідь, потім запустіть. Код — файл CommonJS у Node.js 24. Свої спроби зручно писати в `practice.js` поруч.

### Рівень 1. Порядок виконання

**1.** У якому порядку?

```js
setTimeout(() => console.log('timer'));
Promise.resolve().then(() => console.log('then'));
console.log('code');
```

**2.** Коли працює executor?

```js
new Promise(() => console.log('executor'));
console.log('after');
```

**3.** Що до `await`, а що після?

```js
const f = async () => { console.log('a'); await null; console.log('b'); };
f();
console.log('c');
```

**4.** Дві функції впереміш.

```js
const f = async (name) => { console.log(name, 1); await null; console.log(name, 2); };
f('a');
f('b');
```

**5.** Мікрозадача в таймері.

```js
setTimeout(() => { console.log('t1'); Promise.resolve().then(() => console.log('m')); });
setTimeout(() => console.log('t2'));
```

**6.** Два ланцюги.

```js
Promise.resolve().then(() => console.log('a1')).then(() => console.log('a2'));
Promise.resolve().then(() => console.log('b1')).then(() => console.log('b2'));
```

**7.** `nextTick` і проміс?

```js
Promise.resolve().then(() => console.log('promise'));
process.nextTick(() => console.log('tick'));
```

**8.** Що поверне `await` для числа?

```js
(async () => console.log(await 5))();
```

**9.** Чи блокує `await` потік?

```js
const f = async () => { await new Promise((r) => setTimeout(r, 5)); console.log('late'); };
f();
console.log('free');
```

**10.** Чи спрацює таймер вчасно?

```js
const start = performance.now();
setTimeout(() => console.log(performance.now() - start >= 50));
while (performance.now() - start < 50);
```

### Рівень 2. Проміси

**11.** Повторне завершення?

```js
new Promise((resolve, reject) => { resolve(1); resolve(2); reject(new Error('x')); }).then(console.log);
```

**12.** Повернути проміс із `then`.

```js
Promise.resolve(1).then((x) => new Promise((r) => setTimeout(r, 5, x + 1))).then(console.log);
```

**13.** Кинути й зловити.

```js
Promise.resolve().then(() => { throw new Error('x'); }).then(() => 'skipped').catch((e) => `caught ${e.message}`).then(console.log);
```

**14.** `then` з нефункцією?

```js
Promise.resolve('keep').then(null).then(42).then(console.log);
```

**15.** `Promise.resolve` від проміса?

```js
const p = Promise.resolve(1);
console.log(Promise.resolve(p) === p, new Promise((r) => r(p)) === p);
```

**16.** Що змінить `finally`?

```js
Promise.resolve('v').finally(() => 'other').then(console.log);
```

**17.** Об'єкт із `then`.

```js
(async () => console.log(await { then(resolve) { resolve('thenable'); } }))();
```

**18.** Проміс чекає сам на себе.

```js
const p = new Promise((resolve) => setTimeout(() => resolve(p)));
p.catch((e) => console.log(e.name));
```

**19.** `then(ok, fail)`: чи зловить `fail` помилку з `ok`?

```js
Promise.resolve().then(() => { throw new Error('x'); }, () => console.log('fail')).catch(() => console.log('outer'));
```

**20.** Скільки разів виконається робота?

```js
let runs = 0;
const p = new Promise((r) => { runs++; r(); });
Promise.all([p, p, p]).then(() => console.log(runs));
```

### Рівень 3. Комбінатори й помилки

**21.** `all` і порядок.

```js
Promise.all([new Promise((r) => setTimeout(r, 20, 'slow')), 'fast']).then(console.log);
```

**22.** `allSettled`.

```js
Promise.allSettled([1, Promise.reject(2)]).then((r) => console.log(r.map((x) => `${x.status} ${x.value ?? x.reason}`)));
```

**23.** `any`, коли всі впали.

```js
Promise.any([Promise.reject(1), Promise.reject(2)]).catch((e) => console.log(e.name, e.errors));
```

**24.** Порожні списки.

```js
Promise.all([]).then(console.log);
Promise.any([]).catch((e) => console.log(e.name));
Promise.race([]).then(() => console.log('never'));
```

**25.** `race` з готовим значенням.

```js
Promise.race([new Promise((r) => setTimeout(r, 5, 'timer')), 'ready']).then(console.log);
```

**26.** Чи зупиняє `all` інших?

```js
const job = (ms, ok) => new Promise((resolve, reject) => setTimeout(() => { console.log('done', ms); ok ? resolve() : reject(new Error('x')); }, ms));
Promise.all([job(5, false), job(20, true)]).catch(() => console.log('failed'));
```

**27.** `try` без `await`.

```js
const f = async () => { throw new Error('x'); };
try { f().catch(() => console.log('by catch')); } catch { console.log('by try'); }
```

**28.** `return` без `await` у `try`.

```js
const bad = async () => { try { return Promise.reject(new Error('x')); } catch { return 'inside'; } };
bad().then(console.log, (e) => console.log('outside', e.message));
```

**29.** `finally` і `return`.

```js
const f = async () => { try { return await 'try'; } finally { console.log('finally'); } };
f().then(console.log);
```

**30.** Необроблене відхилення.

```js
process.on('unhandledRejection', (e) => console.log('unhandled', e.message));
Promise.reject(new Error('lost'));
console.log('code');
```

### Рівень 4. Цикли, гонки, скасування

**31.** `forEach` з `async`.

```js
const out = [];
[1, 2].forEach(async (x) => { await null; out.push(x); });
console.log(out.length);
```

**32.** `filter` з `async`.

```js
console.log([1, 2, 3].filter(async () => false).length);
```

**33.** По черзі через `reduce`.

```js
const work = async (x) => { console.log(x); };
[1, 2, 3].reduce((chain, x) => chain.then(() => work(x)), Promise.resolve());
```

**34.** Загублене додавання.

```js
let n = 0;
const add = async () => { const old = n; await null; n = old + 1; };
Promise.all([add(), add(), add()]).then(() => console.log(n));
```

**35.** Те саме без `await` посередині.

```js
let n = 0;
const add = async () => { await null; n = n + 1; };
Promise.all([add(), add(), add()]).then(() => console.log(n));
```

**36.** Назва помилки скасування.

```js
const c = new AbortController();
c.abort();
console.log(c.signal.reason.name, AbortSignal.abort('mine').reason);
```

**37.** Таймаут-сигнал.

```js
const { setTimeout: sleep } = require('node:timers/promises');
sleep(1000, null, { signal: AbortSignal.timeout(5) }).catch((e) => console.log(e.name, e.cause.name));
```

**38.** Скасувати двічі.

```js
const c = new AbortController();
c.signal.addEventListener('abort', () => console.log('event'));
c.abort();
c.abort();
```

**39.** `throwIfAborted` у циклі.

```js
const c = new AbortController();
const work = async () => { for (let i = 1; ; i++) { c.signal.throwIfAborted(); console.log(i); if (i === 2) c.abort(); await null; } };
work().catch((e) => console.log(e.name));
```

**40.** `break` у `for await`.

```js
async function* g() { try { yield 1; yield 2; } finally { console.log('closed'); } }
(async () => { for await (const x of g()) { console.log(x); break; } })();
```

### Рівень 5. Напишіть

**41.** `sleep(ms)`.

```js
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const start = performance.now();
sleep(20).then(() => console.log(performance.now() - start >= 19));
```

**42.** `timeout(promise, ms)`.

```js
const timeout = (promise, ms) => { let timer; return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(reject, ms, new Error('timeout')); })]).finally(() => clearTimeout(timer)); };
timeout(new Promise((r) => setTimeout(r, 40)), 5).catch((e) => console.log(e.message));
```

**43.** `retry(fn, times)`.

```js
const retry = async (fn, times) => { for (let i = 1; ; i++) { try { return await fn(i); } catch (error) { if (i === times) throw error; } } };
retry(async (i) => { if (i < 3) throw new Error('fail'); return `ok ${i}`; }, 5).then(console.log);
```

**44.** `mapSeries(items, fn)`.

```js
const mapSeries = async (items, fn) => { const out = []; for (const item of items) out.push(await fn(item)); return out; };
mapSeries([1, 2], async (x) => x * 2).then(console.log);
```

**45.** `promisify(fn)`.

```js
const promisify = (fn) => (...args) => new Promise((resolve, reject) => fn(...args, (error, value) => (error ? reject(error) : resolve(value))));
promisify((a, b, callback) => callback(null, a + b))(2, 3).then(console.log);
```

**46.** `once(fn)`: спільний проміс.

```js
const once = (fn) => { let promise; return () => promise ??= fn(); };
let n = 0;
const init = once(async () => ++n);
Promise.all([init(), init()]).then((r) => console.log(r, n));
```

**47.** `all` власноруч.

```js
const all = (items) => new Promise((resolve, reject) => { const list = [...items]; const out = []; let left = list.length; if (left === 0) resolve(out); list.forEach((item, i) => Promise.resolve(item).then((value) => { out[i] = value; if (--left === 0) resolve(out); }, reject)); });
all([1, new Promise((r) => setTimeout(r, 5, 2))]).then(console.log);
all([Promise.reject(new Error('x'))]).catch((e) => console.log(e.message));
```

**48.** `allSettled` через `all`.

```js
const settled = (items) => Promise.all(items.map((p) => Promise.resolve(p).then((value) => ({ status: 'fulfilled', value }), (reason) => ({ status: 'rejected', reason }))));
settled([1, Promise.reject(2)]).then((r) => console.log(r.map((x) => x.status)));
```

**49.** `any` власноруч.

```js
const any = (items) => new Promise((resolve, reject) => { const errors = []; let left = items.length; items.forEach((p, i) => Promise.resolve(p).then(resolve, (e) => { errors[i] = e; if (--left === 0) reject(new AggregateError(errors)); })); });
any([Promise.reject(1), 2]).then(console.log);
```

**50.** `race` власноруч.

```js
const race = (items) => new Promise((resolve, reject) => { for (const p of items) Promise.resolve(p).then(resolve, reject); });
race([new Promise((r) => setTimeout(r, 20, 'slow')), new Promise((r) => setTimeout(r, 1, 'fast'))]).then(console.log);
```

### Рівень 6. Складніші

**51.** `debounce`, у якому старі виклики не зависають.

```js
const debounce = (fn, ms) => { let timer; let waiting = []; return (...args) => new Promise((resolve, reject) => { waiting.push({ resolve, reject }); clearTimeout(timer); timer = setTimeout(() => { const list = waiting; waiting = []; Promise.try(fn, ...args).then((v) => list.forEach((w) => w.resolve(v)), (e) => list.forEach((w) => w.reject(e))); }, ms); }); };
const search = debounce(async (text) => `found ${text}`, 10);
Promise.all([search('c'), search('cat')]).then(console.log);
```

**52.** `mapLimit(items, limit, fn)`.

```js
const mapLimit = async (items, limit, fn) => { const out = []; let next = 0; const worker = async () => { while (next < items.length) { const i = next++; out[i] = await fn(items[i]); } }; await Promise.all(Array.from({ length: limit }, worker)); return out; };
let now = 0; let peak = 0;
mapLimit([1, 2, 3, 4], 2, async (x) => { peak = Math.max(peak, ++now); await new Promise((r) => setTimeout(r, 5)); now--; return x * x; }).then((r) => console.log(r, peak));
```

**53.** Замок.

```js
const createLock = () => { let tail = Promise.resolve(); return (work) => { const result = tail.then(work); tail = result.catch(() => {}); return result; }; };
const lock = createLock();
let n = 0;
const add = () => lock(async () => { const old = n; await null; n = old + 1; });
Promise.all([add(), add(), add()]).then(() => console.log(n));
```

**54.** Кеш проміса з терміном життя.

```js
const cached = (fn, ms) => { let entry; return () => { if (!entry || performance.now() > entry.until) entry = { promise: fn(), until: performance.now() + ms }; return entry.promise; }; };
let n = 0;
const get = cached(async () => ++n, 20);
(async () => { console.log(await get(), await get()); await new Promise((r) => setTimeout(r, 40)); console.log(await get()); })();
```

**55.** Асинхронний `pipe`.

```js
const pipe = (...fns) => (x) => fns.reduce((promise, fn) => promise.then(fn), Promise.resolve(x));
pipe((x) => x + 1, async (x) => x * 2, String)(4).then(console.log);
```

**56.** Асинхронний генератор лічби.

```js
async function* count(n) { for (let i = 1; i <= n; i++) { await null; yield i; } }
Array.fromAsync(count(3), (x) => x * 10).then(console.log);
```

**57.** `take(source, n)` для асинхронного джерела.

```js
async function* take(source, n) { if (n <= 0) return; for await (const x of source) { yield x; if (--n === 0) return; } }
async function* forever() { let i = 0; try { while (true) yield i++; } finally { console.log('stopped'); } }
Array.fromAsync(take(forever(), 3)).then(console.log);
```

**58.** Черга, з якої читають через `for await`.

```js
const createChannel = () => { const items = []; let wake = Promise.withResolvers(); let closed = false; return { push(x) { items.push(x); wake.resolve(); }, close() { closed = true; wake.resolve(); }, async *[Symbol.asyncIterator]() { while (true) { while (items.length) yield items.shift(); if (closed) return; await wake.promise; wake = Promise.withResolvers(); } } }; };
const channel = createChannel();
(async () => { for await (const x of channel) console.log(x); console.log('end'); })();
channel.push('a');
setTimeout(() => { channel.push('b'); channel.close(); }, 5);
```

**59.** Запобіжник: після двох збоїв — відмова без виклику.

```js
const breaker = (fn, limit, ms) => { let fails = 0; let until = 0; return async () => { if (performance.now() < until) throw new Error('open'); try { const value = await fn(); fails = 0; return value; } catch (error) { if (++fails >= limit) until = performance.now() + ms; throw error; } }; };
let calls = 0;
const call = breaker(async () => { calls++; throw new Error('down'); }, 2, 1000);
(async () => { for (let i = 0; i < 4; i++) await call().catch((e) => console.log(e.message)); console.log(calls); })();
```

**60.** Групування запитів одного такту.

```js
const createLoader = (loadMany) => { let batch; return (key) => { if (!batch) { const current = batch = { keys: [] }; current.promise = Promise.resolve().then(() => { batch = undefined; return loadMany(current.keys); }); } const { promise, keys } = batch; const index = keys.push(key) - 1; return promise.then((values) => values[index]); }; };
const load = createLoader(async (keys) => { console.log('query', keys); return keys.map((k) => k * 10); });
Promise.all([load(1), load(2)]).then(console.log);
```

### Рівень 7. Поясніть

**61.** Чому `async` не прискорить сортування мільйона чисел?

**62.** Чому `await null` у довгому циклі не розморожує сторінку?

**63.** `const a = f(); const b = g(); await a; await b;` — що небезпечно?

**64.** Чому кешують проміс, а не результат?

**65.** Чому в повторах потрібна випадкова пауза?

**66.** Чому платіж не можна просто повторити після таймауту?

**67.** Чому `fetch` на 500 не потрапив у `catch`?

**68.** Ефект у React завантажує дані за `id`, який швидко змінюється. Що піде не так?

**69.** Чому `new Promise(async (resolve) => …)` — погана ідея?

**70.** Замок у пам'яті працює на одному сервері. Чому гроші знову списано двічі після запуску другого?

### Відповіді

1. `code; then; timer` — код, мікрозадачі, задачі
2. `executor; after` — одразу, синхронно
3. `a; c; b` — до першого `await` усе синхронно
4. `a 1; b 1; a 2; b 2` — продовження стають у чергу по порядку
5. `t1; m; t2` — після кожної задачі — всі мікрозадачі
6. `a1; b1; a2; b2` — `a2` стає в чергу лише після `a1`
7. `tick; promise` — у Node черга `nextTick` перша
8. `5` — значення не змінюється, але пауза є
9. `free; late` — зупинилася лише `f`
10. `true` — чекав, доки звільниться стек
11. `1` — рахується перше
12. `2` — ланцюг чекає
13. `caught x` — після `catch` знову колія успіху
14. `keep` — значення проходить наскрізь
15. `true false` — перший віддає той самий, другий створює новий
16. `v` — нічого
17. `thenable`.
18. `TypeError` — інакше чекав би вічно
19. `outer` — ні, лише те, що було раніше
20. `1` — проміс — квитанція, а не робота
21. `[ 'slow', 'fast' ]` — порядок входу
22. `[ 'fulfilled 1', 'rejected 2' ]`.
23. `AggregateError [ 1, 2 ]`.
24. `[]; AggregateError` — `race([])` не завершиться ніколи
25. `ready`.
26. `done 5; failed; done 20` — друга робота тривала далі
27. `by catch` — `async`-функція не кидає, а відхиляє
28. `outside x` — потрібен `return await`
29. `finally; try`.
30. `code; unhandled lost` — перевіряють, коли спорожніє черга мікрозадач
31. `0` — ніхто не чекав
32. `3` — проміс істинний
33. `1; 2; 3` — те саме, що `for…of` з `await`
34. `1` — усі прочитали 0
35. `3` — між читанням і записом немає дверей
36. `AbortError mine`.
37. `AbortError TimeoutError` — причина лежить у `cause`
38. `event` — сигнал спрацьовує раз
39. `1; 2; AbortError`.
40. `1; closed` — `finally` генератора виконано
41. `true`.
42. `timeout`.
43. `ok 3`.
44. `[ 2, 4 ]`.
45. `5`.
46. `[ 1, 1 ] 1`.
47. `x; [ 1, 2 ]`.
48. `[ 'fulfilled', 'rejected' ]`.
49. `2`.
50. `fast` — зайві виклики `resolve` ігноруються
51. `[ 'found cat', 'found cat' ]` — усі отримують останню відповідь
52. `[ 1, 4, 9, 16 ] 2`.
53. `3`.
54. `1 1; 2`.
55. `10`.
56. `[ 10, 20, 30 ]`.
57. `stopped; [ 0, 1, 2 ]` — `return` закрив нескінченне джерело
58. `a; b; end`.
59. `down; down; open; open; 2`.
60. `query [ 1, 2 ]; [ 10, 20 ]` — один запит на двох
61. Сортування — це обчислення, а не чекання. Воно так само займе єдиний потік. Допоможе воркер.
62. Продовження — мікрозадача, а малювання й події чекають, доки черга мікрозадач спорожніє. Потрібна нова задача.
63. Якщо `b` відхилиться, поки чекаємо на `a`, обробника ще немає: Node завершить процес. Використайте `Promise.all`.
64. Одночасні виклики ще не мають результату, і кожен пішов би в мережу. Проміс існує одразу. Відхилений треба прибрати з кешу.
65. Усі клієнти, які впали разом, інакше повернуться теж разом і знову покладуть сервер.
66. Таймаут означає «відповіді немає», а не «дії не було». Потрібен ключ ідемпотентності, за яким сервер упізнає повтор.
67. Відповідь прийшла, отже запит удався. Перевіряйте `response.ok`.
68. Пізня відповідь на старий `id` затре нову. У прибиранні ефекту викличте `controller.abort()`.
69. Виняток в `async`-функції відхилить її власний проміс, а не ваш. Ваш зависне, а помилка стане необробленою.
70. У кожного процесу своя пам'ять і свій замок. Перевірку й запис має виконати база: транзакцією або одним умовним `update`.
