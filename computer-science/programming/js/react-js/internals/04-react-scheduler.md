# Планувальник: робота шматками

У браузера один головний потік. Якщо JavaScript зайняв його на 200 мс, то 200 мс не працює нічого: ні введення, ні прокрутка. React не може зробити роботу швидшою, але може робити її **порціями** й між ними питати: чи немає чогось важливішого?

Пов'язані нотатки: [05-react-lanes.md](05-react-lanes.md), [12-useTransition.md](../hooks/12-useTransition.md), [02-build-your-own-react.md](02-build-your-own-react.md), [[React зсередини — зміст]].

---

## 1. Чого хочемо

1. Виконувати завдання за **пріоритетом**, а не за чергою.
2. Після ~5 мс віддавати керування браузерові.
3. Нікого не залишити чекати вічно.

Пакет `scheduler` робить саме це. Про React він не знає нічого.

```jsx
import { unstable_scheduleCallback as schedule, unstable_IdlePriority as Idle, unstable_LowPriority as Low, unstable_NormalPriority as Normal, unstable_UserBlockingPriority as Blocking } from "scheduler";

const order = [];
schedule(Idle, () => order.push("idle"));
schedule(Low, () => order.push("low"));
schedule(Normal, () => order.push("normal 1"));
schedule(Blocking, () => order.push("blocking"));
schedule(Normal, () => order.push("normal 2"));
order.push("sync code");
await sleep(50);
console.log(order);
```

```text
["sync code", "blocking", "normal 1", "normal 2", "low", "idle"]
```

Слово `unstable_` — чесне попередження: це внутрішній пакет.

## 2. Строк замість числа

Якби черга впорядковувалася лише за пріоритетом, низькі могли б не дочекатися ніколи. Тому завдання отримує **строк**: зараз + запас, і черга — купа за строком.

| Пріоритет | Запас |
|---|---|
| Immediate | −1 мс (уже прострочено) |
| UserBlocking | 250 мс |
| Normal | 5 с |
| Low | 10 с |
| Idle | практично ніколи |

Нове термінове обганяє нове звичайне. Але звичайне, що чекає вже 4,8 с, обжене щойно додане термінове: 4,8 с тому + 5 с < зараз + 250 мс.

## 3. Чому `MessageChannel`

Щоб віддати керування, треба закінчити завдання браузера й попросити нове. Чим?

| Спосіб | Вада |
|---|---|
| `setTimeout(f, 0)` | після п'ятого вкладення — щонайменше 4 мс простою |
| `requestAnimationFrame` | мовчить у прихованій вкладці; прив'язаний до кадру |
| `requestIdleCallback` | надто рідко |
| мікрозадача (`Promise`) | браузер не дістає керування взагалі |
| **`MessageChannel`** | нове завдання негайно |

```jsx
const hops = async (jump) => {
  const start = performance.now();
  for (let i = 0; i < 50; i++) await new Promise(jump);
  return performance.now() - start;
};
const channel = new MessageChannel();
const byMessage = await hops((done) => {
  channel.port1.onmessage = done;
  channel.port2.postMessage(null);
});
const byTimeout = await hops((done) => setTimeout(done, 0));
console.log("50 messages under 25 ms:", byMessage < 25, "| 50 timeouts over 150 ms:", byTimeout > 150);
```

```text
50 messages under 25 ms: true | 50 timeouts over 150 ms: true
```

Новий `scheduler.postTask` робить подібне засобами браузера; `scheduler.yield()` — «віддай і поверни мене першим». Пакет React поки тримається свого: має працювати всюди.

## 4. Продовження

Довге завдання повертає **функцію** — «я ще не закінчив»:

```jsx
import { unstable_scheduleCallback as schedule, unstable_NormalPriority as Normal, unstable_UserBlockingPriority as Blocking, unstable_shouldYield as shouldYield } from "scheduler";

const busy = (ms) => {
  const end = performance.now() + ms;
  while (performance.now() < end);
};
const log = [];
let left = 40;
const long = () => {
  while (left > 0 && !shouldYield()) {
    busy(1);
    left--;
  }
  return left > 0 ? long : void log.push("long done");
};
schedule(Normal, long);
setTimeout(() => {
  log.push("timer got in");
  schedule(Blocking, () => log.push("urgent task"));
}, 8);
await sleep(120);
console.log(log);
```

```text
["timer got in", "urgent task", "long done"]
```

`long` — це і є React: `performWorkOnRoot` повертає себе, якщо `workLoopConcurrent` спинився через `shouldYield()`.

## 5. Написати свій

`my-scheduler.js`

```js
const heap = [];
const less = (a, b) => a.expires - b.expires || a.id - b.id;

const push = (task) => {
  let i = heap.push(task) - 1;
  while (i > 0) {
    const parent = (i - 1) >> 1;
    if (less(heap[parent], task) <= 0) break;
    heap[i] = heap[parent];
    i = parent;
  }
  heap[i] = task;
};

const pop = () => {
  const top = heap[0];
  const last = heap.pop();
  if (heap.length === 0) return top;
  let i = 0;
  while (true) {
    let child = 2 * i + 1;
    if (child >= heap.length) break;
    if (child + 1 < heap.length && less(heap[child + 1], heap[child]) < 0) child++;
    if (less(last, heap[child]) <= 0) break;
    heap[i] = heap[child];
    i = child;
  }
  heap[i] = last;
  return top;
};

let id = 0;
let running = false;
let deadline = 0;
const channel = new MessageChannel();

export const shouldYield = () => performance.now() >= deadline;

export const schedule = (delay, run) => {
  const task = { id: id++, expires: performance.now() + delay, run };
  push(task);
  if (!running) {
    running = true;
    channel.port2.postMessage(null);
  }
  return task;
};

export const cancel = (task) => {
  task.run = null;
};

channel.port1.onmessage = () => {
  deadline = performance.now() + 5;
  while (heap.length) {
    const task = heap[0];
    if (task.expires > performance.now() && shouldYield()) break;
    const { run } = task;
    task.run = null;
    const rest = run?.(task.expires <= performance.now());
    if (typeof rest === "function") task.run = rest;
    else if (task === heap[0]) pop();
  }
  running = heap.length > 0;
  if (running) channel.port2.postMessage(null);
};
```

```jsx
import { schedule, cancel, shouldYield } from "./my-scheduler.js";

const log = [];
schedule(5000, () => log.push("normal"));
schedule(250, () => log.push("blocking"));
const gone = schedule(-1, () => log.push("never"));
cancel(gone);
schedule(10_000, (expired) => void log.push(`low, expired: ${expired}`));
let steps = 0;
const long = () => {
  while (steps < 30 && !shouldYield()) {
    const end = performance.now() + 1;
    while (performance.now() < end);
    steps++;
  }
  return steps < 30 ? long : void log.push("long");
};
schedule(5000, long);
await sleep(150);
console.log(log);
```

```text
["blocking", "normal", "long", "low, expired: false"]
```

- Скасування не шукає завдання в купі, а стирає функцію: O(1).
- `task === heap[0]` після виконання: завдання могло додати ще терміновіше, і вершина вже інша. У цьому разі порожнє завдання зніметься, коли саме опиниться на вершині.
- Прострочене виконують навіть після межі 5 мс.

## 6. Що з цього бере React

- Звичайні оновлення й переходи йдуть **через планувальник** шматками по 5 мс.
- Клік і введення — **повз нього**: у мікрозадачі відразу після події, суцільно.
- Фіксація — завжди суцільна.
- Один **компонент** React не розірве: межа — між волокнами. Функція на 100 мс — це 100 мс тиші.

```jsx
const busy = (ms) => {
  const end = performance.now() + ms;
  while (performance.now() < end);
};
const Row = ({ cost }) => {
  busy(cost);
  return null;
};
const longest = async (rows, cost) => {
  let worst = 0;
  let last = performance.now();
  let on = true;
  const channel = new MessageChannel();
  channel.port1.onmessage = () => {
    const now = performance.now();
    worst = Math.max(worst, now - last);
    last = now;
    if (on) channel.port2.postMessage(null);
  };
  channel.port2.postMessage(null);
  await sleep(5);
  worst = 0;
  const App = () => Array.from({ length: rows }, (_, i) => <Row key={i} cost={cost} />);
  startTransition(() => void render(<App key={rows} />));
  await sleep(250);
  on = false;
  return worst;
};
const many = await longest(50, 2);
const one = await longest(1, 100);
console.log("50 × 2 ms: pause under 30 ms:", many < 30, "| 1 × 100 ms: pause over 90 ms:", one > 90);
```

```text
50 × 2 ms: pause under 30 ms: true | 1 × 100 ms: pause over 90 ms: true
```

## 7. Скільки насправді коштує «відповісти вчасно»

Звідки беруться числа 5 мс, 250 мс, 5 с? За ними — вимірювання того, як сприймає людина:

| Затримка | Як відчувається |
|---|---|
| до 100 мс | «миттєво»: я натиснув — воно сталося |
| до 200 мс | поріг доброго INP (затримка взаємодії у Web Vitals) |
| до 1 с | помітно, але думка не перервана |
| понад 10 с | людина пішла |

А для руху межа інша: 60 кадрів на секунду — 16,7 мс на кадр, з яких браузерові самому потрібно кілька мілісекунд на стилі, розкладку й малювання. Якщо скрипт просить по 5 мс, то в кадр уміщається один-два шматки й лишається запас. Узяти 15 — будь-яка дрібниця зірве кадр; узяти 1 — завелика частка піде на перемикання.

250 мс для введення — «ще терпимо, але далі вже відмова», 5 с для звичайного — «якщо ми стільки не знайшли вільної миті, вільної не буде».

## 8. Кооперативне й витискальне

В операційних системах є два способи ділити процесор. **Витискальний**: ядро за таймером перериває програму будь-де, хоч посеред додавання. **Кооперативний**: програма сама віддає керування, коли їй зручно. Перший надійніший: зациклена програма не повісить решти. Другий простіший: не треба захищати дані від втручання посередині.

JavaScript дає лише другий: перервати функцію ззовні неможливо. Тому планувальник React — кооперативний, з усіма його властивостями:

- **Потрібна згода.** `shouldYield()` хтось мусить викликати. React робить це між волокнами; ваш `for` на мільйон кроків — ні.
- **Між поверненнями стан послідовний.** Не треба замків: поки шматок працює, ніхто не втрутиться.
- **Поки віддали керування, світ міг змінитися.** Тому, повернувшись, React перевіряє, чи та сама робота ще потрібна.

Справжня паралельність у браузері — `Worker`: окремий потік без доступу до DOM. Правило вибору: робота **ділиться** на шматки — планувальник; **не ділиться** або важка сама собою (розбір, стиснення, криптографія) — `Worker`.

## 9. Пошук винного в житті

Коли сторінка «підгальмовує», послідовність така:

1. Вкладка Performance, запис, повторити дію. Червоний кутик — завдання понад 50 мс.
2. Усередині нього: багато дрібних викликів компонентів — зменшувати їх кількість або перенести оновлення в перехід; один широкий прямокутник — шукати важку функцію.
3. Фіолетове після скрипта — стилі й розкладка: винен DOM, і планувальник React тут ні до чого.

Часта помилка — обгорнути важку **функцію** в `startTransition` і чекати дива. Перехід дозволяє перервати рендер **між** компонентами; функцію, що виконується в обробнику чи в одному компоненті, не перерве ніщо.

## Ключовий приклад: обробити 20 000 рядків, не заморозивши сторінки

**Спосіб 1 — цикл.** Сторінка мовчить увесь час.

**Спосіб 2 — порції з поверненням керування.**

**Спосіб 3 — Web Worker.** Інший потік: головний вільний зовсім, але дані треба переслати, а DOM там немає.

```jsx
const work = (i) => {
  let x = i;
  for (let k = 0; k < 2000; k++) x = (x * 31 + k) % 1000003;
  return x;
};
const pauses = async (job) => {
  let worst = 0;
  let last = performance.now();
  const timer = setInterval(() => {
    worst = Math.max(worst, performance.now() - last);
    last = performance.now();
  }, 1);
  await sleep(10);
  const result = await job();
  await sleep(10);
  clearInterval(timer);
  return [result, worst];
};
const N = 20_000;
const [a, blocked] = await pauses(async () => {
  let sum = 0;
  for (let i = 0; i < N; i++) sum += work(i);
  return sum;
});
const [b, sliced] = await pauses(async () => {
  let sum = 0;
  let end = performance.now() + 5;
  for (let i = 0; i < N; i++) {
    sum += work(i);
    if (performance.now() >= end) {
      await new Promise((done) => setTimeout(done));
      end = performance.now() + 5;
    }
  }
  return sum;
});
const source = `const work = ${work}; onmessage = ({ data }) => { let s = 0; for (let i = 0; i < data; i++) s += work(i); postMessage(s); }`;
const [c, other] = await pauses(
  () =>
    new Promise((done) => {
      const worker = new Worker(URL.createObjectURL(new Blob([source])));
      worker.onmessage = ({ data }) => done(data);
      worker.postMessage(N);
    }),
);
console.log("same result:", a === b && b === c);
console.log("longest pause: loop is the worst:", blocked > 2 * sliced && blocked > 2 * other);
```

```text
same result: true
longest pause: loop is the worst: true
```

**Урок:** порції рятують чуйність, а не час: загалом навіть трохи довше. Worker рятує і те, і те — ціною пересилання.

## Кілька способів зрозуміти

- **Касир у магазині.** Великий кошик пробиває частинами, пропускаючи людину з пляшкою води. Але строк є й у великого: пропускати вічно не можна.
- **Кооперативна багатозадачність.** Ніхто не відбирає процесор силоміць; завдання саме питає `shouldYield()`.

## Передбачте

1. Чи встигне браузер намалювати кадр між двома мікрозадачами?

*Міркування:* ні: мікрозадачі виконуються всі до кінця.

2. Компонент рахує 300 мс у `startTransition`. Чи відгукнеться введення?

*Міркування:* ні, поки не закінчиться ця функція.

3. Чому 5 мс, а не 16?

*Міркування:* кадр — 16,7 мс при 60 Гц і 8,3 при 120; у ньому ще мають поміститися стилі, розкладка, малювання й обробники.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Очікувати, що перехід прискорить | лише не блокує | менше роботи |
| Один гігантський компонент | не ділиться | багато малих рядків |
| `await Promise.resolve()` як пауза | браузер не дістає керування | `setTimeout`, `scheduler.yield` |
| Вживати пакет `scheduler` у продукті | `unstable_` | `scheduler.postTask` браузера |

## Шпаргалка

- Черга — купа за строком; строк = зараз + запас.
- 5 мс роботи → `MessageChannel` → далі.
- Функція-результат = «продовж потім».
- Межа розриву — між волокнами.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Завдання Normal чекає 4,9 с, щойно додали UserBlocking. Хто перший?

### Рівень 2. Прокрутіть у голові

**2.** У якому порядку?

```jsx
const out = [];
const channel = new MessageChannel();
channel.port1.onmessage = () => out.push("message");
channel.port2.postMessage(null);
Promise.resolve().then(() => out.push("micro 1")).then(() => out.push("micro 2"));
out.push("sync");
await sleep(20);
console.log(out);
```

### Рівень 3. Написати

**3.** `yieldy(items, fn)`: як `map`, але з паузами й можливістю скасувати.

### Рівень 4. Глибше

**4.** Навіщо React власні лейни, якщо планувальник уже має пріоритети?

### Відповіді

1. Normal: його строк — за 0,1 с, у нового — за 0,25 с.

2. `["sync", "micro 1", "micro 2", "message"]`. Повідомлення — нове завдання; мікрозадачі — ще в поточному.

3. Один з розв'язків:

   ```jsx
   const yieldy = async (items, fn, { signal, budget = 5 } = {}) => {
     const out = [];
     let end = performance.now() + budget;
     for (const item of items) {
       signal?.throwIfAborted();
       out.push(fn(item));
       if (performance.now() >= end) {
         await new Promise((done) => setTimeout(done));
         end = performance.now() + budget;
       }
     }
     return out;
   };
   const slow = (x) => {
     const end = performance.now() + 1;
     while (performance.now() < end);
     return x * 2;
   };
   console.log(await yieldy([1, 2, 3], slow));
   const controller = new AbortController();
   setTimeout(() => controller.abort(), 15);
   let done = 0;
   await yieldy(Array(500).fill(1), (x) => (done++, slow(x)), { signal: controller.signal }).catch((error) => console.log(error.name));
   console.log("stopped early:", done < 100);
   ```

   ```text
   [2, 4, 6]
   AbortError
   stopped early: true
   ```
   Скасування можливе лише завдяки паузам: без них таймер із `abort()` не спрацював би.

4. Планувальник упорядковує **завдання**, а React треба знати більше: які оновлення входять в один рендер, які пропустити й застосувати згодом, що робити з призупиненим. Один рендер обслуговує набір оновлень — множину, а не число. Тому всередині React — біти, а планувальникові передають лише підсумок.
