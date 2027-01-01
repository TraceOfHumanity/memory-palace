# Як влаштований Node

Один потік обслуговує десять тисяч з'єднань, а один невдалий `JSON.parse` зупиняє їх усі. Обидві половини цього речення — про ту саму будову. Зрозумійте її, і стане видно, що в Node швидко, що повільно й чому `setTimeout(f, 0)` не означає «зараз».

Пов'язані нотатки: [асинхронність](../../common/asynchronous/asynchronous.md), [[07.1-event-loop-and-async]], [[02 EventEmitter]], [[05 Потоки-воркери]], [файлова система](file-system/01-files-and-the-kernel.md), [модулі](../../common/modules.md).

---

## 1. З чого складається

- **V8** — виконує JavaScript і прибирає пам'ять.
- **libuv** — бібліотека на C: цикл подій, таймери, мережа, файли, група потоків.
- **Прив'язки** на C++ — містки між ними.
- **Стандартна бібліотека** (`node:fs`, `node:http`…) — переважно JavaScript.

Мова та сама, що в браузері, оточення інше: немає `document` і `window`, зате є `process`, файли, сокети й процеси. Спільне: `fetch`, `URL`, `AbortController`, `structuredClone`, `crypto`, `WebSocket`, таймери.

```js
console.log(typeof window, typeof process, globalThis === global, typeof fetch);
console.log(Object.keys(process.versions).filter((k) => ["v8", "uv", "node", "openssl"].includes(k)).sort());
```

```text
undefined object true function
[ 'node', 'openssl', 'uv', 'v8' ]
```

## 2. Хто насправді чекає

Ваш код іде в **одному** потоці. Чекають інші:

| Робота | Хто чекає |
|---|---|
| Мережа: TCP, HTTP | операційна система (epoll, kqueue, IOCP); потік не потрібен |
| Файли, `dns.lookup`, `zlib`, `crypto.pbkdf2`/`scrypt` | **група з 4 потоків** libuv |
| Ваші обчислення, `JSON.parse`, регулярні вирази | ніхто: головний потік зайнятий |

Групу видно на око. П'ять однакових важких обчислень, а потоків чотири:

```js
import { pbkdf2 } from "node:crypto";
import { promisify } from "node:util";
const hash = promisify(pbkdf2);
const measure = async (n) => {
  const start = performance.now();
  await Promise.all(Array.from({ length: n }, () => hash("p", "s", 300000, 64, "sha512")));
  return performance.now() - start;
};
await measure(1);
const [one, four, eight] = [await measure(1), await measure(4), await measure(8)];
console.log(four < one * 2.5, eight > four * 1.4);
```

```text
true true
```

Чотири разом — майже як одне, вісім — уже помітно довше. Розмір групи задає `UV_THREADPOOL_SIZE` **до** запуску. Практичний наслідок: десять повільних `dns.lookup` можуть зупинити читання файлів, бо черга спільна.

## 3. Цикл подій: фази

За один оберт libuv проходить фази по колу:

1. **timers** — настав час `setTimeout`, `setInterval`.
2. **pending callbacks** — деякі відкладені системні.
3. **poll** — нові дані з мережі та файлів. Нічого немає — тут і **спить**.
4. **check** — `setImmediate`.
5. **close callbacks** — `close` сокетів.

**Між кожним** колбеком — `process.nextTick`, потім мікрозавдання (проміси), обидві черги до дна.

`main.cjs`

```js
const fs = require("node:fs");
setTimeout(() => console.log("timeout"), 0);
fs.readFile(__filename, () => {
  setTimeout(() => console.log("timeout in io"), 0);
  setImmediate(() => console.log("immediate in io"));
  process.nextTick(() => console.log("tick in io"));
  Promise.resolve().then(() => console.log("promise in io"));
});
Promise.resolve().then(() => console.log("promise"));
process.nextTick(() => console.log("tick"));
console.log("sync");
```

```bash
node main.cjs
```

```text
sync
tick
promise
timeout
tick in io
promise in io
immediate in io
timeout in io
```

Усередині колбека вводу-виводу `setImmediate` **завжди** раніше за `setTimeout(0)`: після poll іде check. На верхньому рівні порядок між ними випадковий, бо залежить від того, чи минула мілісекунда.

В ES-модулі тіло саме є мікрозавданням, тож там проміс обжене `nextTick`:

```js
process.nextTick(() => console.log("tick"));
Promise.resolve().then(() => console.log("promise"));
```

```text
promise
tick
```

Не будуйте логіку на цих тонкощах. `nextTick` лишайте авторам бібліотек, для «потім» беріть `setImmediate`, для порядку — `await`.

**Голодування.** Рекурсивний `nextTick` чи нескінченні мікрозавдання не пустять цикл далі. `setImmediate` пускає: кожен наступний — в іншому оберті.

## 4. Чому процес живе й чому завершується

Node працює, поки є **незавершені справи**: таймер, сервер, відкрите з'єднання. Скінчилися — вихід сам собою.

```js
import { createServer } from "node:net";
const timer = setInterval(() => {}, 1000);
timer.unref();
const server = createServer().listen(0);
await new Promise((r) => server.once("listening", r));
console.log(process.getActiveResourcesInfo().filter((x) => x !== "TTYWrap" && x !== "PipeWrap"));
server.unref();
console.log("exits anyway");
```

```text
[ 'TCPServerWrap' ]
exits anyway
```

`unref()` — «не тримай процес заради мене». Доречно для прибирання кешу, метрик. Таймер усередині `AbortSignal.timeout(ms)` теж не тримає процес: якщо чекаєте лише на нього, програма вийде раніше.

Програма «висне» після роботи? Шукайте незакритий пул бази чи таймер: `process.getActiveResourcesInfo()`.

## 5. Не блокуйте цикл

Поки ваша функція рахує 200 мс, **усі** клієнти чекають 200 мс.

```js
import { monitorEventLoopDelay } from "node:perf_hooks";
const h = monitorEventLoopDelay({ resolution: 5 });
h.enable();
await new Promise((r) => setTimeout(r, 50));
const end = performance.now() + 150;
while (performance.now() < end) {}
await new Promise((r) => setTimeout(r, 50));
h.disable();
console.log(h.max / 1e6 > 100);
```

```text
true
```

Звичні винуватці:

- методи із `Sync` під час роботи сервера (на старті — можна);
- величезний `JSON.parse` / `stringify`;
- регулярний вираз із вибуховим перебором;
- сортування чи цикл по мільйону записів;
- `bcrypt` і стиснення синхронно.

Ліки за зростанням: зробити менше (сторінки, межі) → різати частинами з `setImmediate` → [[05 Потоки-воркери]] → окрема служба.

## 6. Коли Node, а коли ні

**Добре:** API, проксі, чати, потоки, інструменти командного рядка: багато очікування, мало рахунку. **Гірше:** навчання моделей, відео, важка математика — хіба що важке робить чужий код на C++ чи Rust.

## 7. Корисні прапорці

| Прапорець | Дія |
|---|---|
| `--watch` | перезапуск після змін |
| `--env-file=.env` | прочитати змінні |
| `--inspect` | налагоджувач Chrome |
| `--cpu-prof`, `--heap-prof` | профіль у файл |
| `--max-old-space-size=2048` | межа купи, МБ |
| `--test` | вбудовані тести |
| `--permission` | заборонити файли, процеси, воркери |

Файли `.ts` сучасний Node запускає прямо, **викидаючи** типи, але не перевіряючи їх:

`main.ts`

```ts
const add = (a: number, b: number): number => a + b;
console.log(add(2, "3" as unknown as number));
```

```bash
node main.ts
```

```text
23
```

## Ключовий приклад: сервер, що замовк через один запит

Маршрут `/report` рахує дві секунди. Тим часом не відповідає навіть `/health`, і балансувальник вважає сервер мертвим.

**Спосіб 1. Розрізати.**

```js
const sumTo = async (n) => {
  let sum = 0;
  for (let i = 1; i <= n; i++) {
    sum += i;
    if (i % 100000 === 0) await new Promise(setImmediate);
  }
  return sum;
};
let ticks = 0;
const timer = setInterval(() => ticks++, 1);
console.log(await sumTo(5000000), ticks > 3);
clearInterval(timer);
```

```text
12500002500000 true
```

Таймер устигав працювати між шматками. Загалом трохи довше, зате решта жива.

**Спосіб 2. Воркер.** Головний потік вільний зовсім. Найкраще для чистого рахунку.

**Спосіб 3. Черга.** Відповісти `202 Accepted`, рахувати в окремому процесі, результат віддати пізніше. Переживе й перезапуск.

**Урок:** спитайте не «скільки це триває», а «хто в цей час чекає».

## Кілька способів зрозуміти

- **Офіціант.** Один на весь зал, бо страв не готує: прийняв, передав на кухню, пішов далі. Змусьте його різати салат — зал завмре.
- **Кухня** — чотири кухарі libuv. П'ята страва чекає.
- **Коло з зупинками.** Автобус об'їжджає фази, а на **кожній** спершу виходять пасажири `nextTick` і промісів.

## Передбачте

`main.cjs`

```js
setImmediate(() => console.log("immediate"));
const tick = (n) => {
  if (n === 0) return;
  process.nextTick(() => {
    console.log("tick", n);
    tick(n - 1);
  });
};
tick(3);
```

```bash
node main.cjs
```

```text
tick 3
tick 2
tick 1
immediate
```

*Міркування:* кожен `nextTick` додає наступний у ту саму чергу, а вона спорожнюється до дна, перш ніж цикл рушить.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `readFileSync` в обробнику | чекають усі | `await readFile` |
| «async-функція не блокує» | рахунок усе одно тут | воркер, частини |
| Вірити порядку `timeout`/`immediate` | випадковість | `await` |
| `UV_THREADPOOL_SIZE` у коді | може бути запізно | змінна середовища |
| Програма не завершується | відкритий ресурс | `close()`, `unref()` |

## Шпаргалка

| Треба | Засіб |
|---|---|
| Після вводу-виводу | `setImmediate` |
| Не тримати процес | `.unref()` |
| Що тримає | `process.getActiveResourcesInfo()` |
| Затримка циклу | `monitorEventLoopDelay` |
| Більше потоків libuv | `UV_THREADPOOL_SIZE=8 node app.js` |

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чи створює Node потік на кожного клієнта?

**2.** Що з цього займає групу libuv: `fetch`, `fs.readFile`, `setTimeout`, `zlib.gzip`?

**3.** Який порядок?

`a.cjs`

```js
setTimeout(() => console.log(1));
Promise.resolve().then(() => console.log(2));
process.nextTick(() => console.log(3));
console.log(4);
```

```bash
node a.cjs
```

**4.** Чому ця програма завершиться одразу?

```js
const t = setTimeout(() => console.log("never"), 1000);
t.unref();
console.log("end");
```

**5.** Чи перевіряє Node типи у `.ts`?

### Рівень 2. Розібратися

**6.** Чому `await` у циклі по мільйону елементів масиву не розвантажує сервер, якщо чекають уже готове значення?

**7.** Доведіть це.

```js
const run = async (pause) => {
  let ticks = 0;
  const timer = setInterval(() => ticks++, 1);
  const end = performance.now() + 60;
  while (performance.now() < end) await pause();
  clearInterval(timer);
  return ticks;
};
console.log(await run(() => Promise.resolve()), (await run(() => new Promise(setImmediate))) > 5);
```

**8.** Вхід користувачів (scrypt) гальмує читання файлів. Чому?

**9.** Чому `/health` відповідає 3 секунди, хоча нічого не робить?

**10.** Чи допоможе `Promise.all` для чотирьох важких синхронних функцій?

### Рівень 3. Написати

**11.** `mapInSlices(list, f, ms)`: обробляти, віддаючи хід, щойно минуло `ms`.

**12.** Сторож, що попереджає, коли цикл стояв довше за поріг.

**13.** Обмежити кількість одночасних важких завдань, щоб не зайняти всю групу libuv.

### Відповіді

1. Ні. Сокети стереже операційна система, а колбеки виконує один потік.

2. `fs.readFile` і `zlib.gzip`. `fetch` зачепить її хіба що пошуком адреси через `dns.lookup`.

3. Вивід:

   ```text
   4
   3
   2
   1
   ```

   Спершу код, далі `nextTick`, проміси, таймер.

4. `end` — таймер є, але процес він не тримає.

5. Ні, лише викидає. Перевіряє `tsc --noEmit`.

6. Готовий проміс — мікрозавдання. Черга мікрозавдань спорожнюється перед наступною фазою, і мережа не отримає ходу. Потрібен `setImmediate`.

7. `0 true` — з мікрозавданнями таймер не спрацював жодного разу.

8. Обидва стоять у спільній черзі до чотирьох потоків. Збільште `UV_THREADPOOL_SIZE` або винесіть гешування.

9. Хтось інший блокує цикл. Шукати профілем (`--cpu-prof`) або `monitorEventLoopDelay`.

10. Ні. Вони виконаються одна за одною в тому самому потоці.

11. Один з розв'язків:

   ```js
   const mapInSlices = async (list, f, ms = 10) => {
     const out = [];
     let start = performance.now();
     for (const x of list) {
       out.push(f(x));
       if (performance.now() - start > ms) {
         await new Promise(setImmediate);
         start = performance.now();
       }
     }
     return out;
   };
   const r = await mapInSlices(Array.from({ length: 100000 }, (_, i) => i), (x) => x * 2, 1);
   console.log(r.length, r.at(-1));
   ```

   ```text
   100000 199998
   ```

12. Один з розв'язків:

   ```js
   const watchdog = (limit, report, every = 10) => {
     let last = performance.now();
     const timer = setInterval(() => {
       const now = performance.now();
       const lag = now - last - every;
       if (lag > limit) report(lag);
       last = now;
     }, every);
     timer.unref();
     return () => clearInterval(timer);
   };
   const stop = watchdog(50, (lag) => console.log("blocked", lag > 80));
   await new Promise((r) => setTimeout(r, 30));
   const end = performance.now() + 120;
   while (performance.now() < end) {}
   await new Promise((r) => setTimeout(r, 30));
   stop();
   ```

   ```text
   blocked true
   ```

13. Один з розв'язків:

   ```js
   const limit = (max) => {
     let active = 0;
     const queue = [];
     return async (task) => {
       if (active >= max) await new Promise((r) => queue.push(r));
       else active++;
       try {
         return await task();
       } finally {
         if (queue.length) queue.shift()();
         else active--;
       }
     };
   };
   const run = limit(2);
   let now = 0;
   let peak = 0;
   await Promise.all([1, 2, 3, 4, 5].map(() => run(async () => {
     peak = Math.max(peak, ++now);
     await new Promise((r) => setTimeout(r, 5));
     now--;
   })));
   console.log(peak);
   ```

   ```text
   2
   ```
   Місце передають наступному напряму, тож межу не перевищити.
