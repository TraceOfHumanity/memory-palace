# Node у продакшні

Написати сервер — вечір. Зробити так, щоб він тижнями працював без вас, — окреме ремесло. Воно складається з нудних речей: межі всьому, ясна відмова, лагідний вихід, найменші права. Нудьга тут — ознака якості.

Пов'язані нотатки: [[03 Процес, аргументи і сигнали]], [[06 Cluster і масштабування]], [[09 Контекст запиту і спостережуваність]], [[05.2-memory-leaks]], [[24 Docker у продакшні]], [[Kubernetes — зміст]].

---

## 1. Перелік перед запуском

| Питання | Де |
|---|---|
| Налаштування перевіряються на старті? | [[03 Процес, аргументи і сигнали]] |
| `SIGTERM` завершує лагідно? | там само |
| У кожного зовнішнього виклику є межа часу? | розділ 2 |
| Повтори не доб'ють хворого сусіда? | розділ 3 |
| Є `/live` і `/ready`? | розділ 4 |
| Межа тіла запиту, межа черги? | [[07 HTTP-сервер без фреймворку]] |
| Журнал із `requestId`, метрики, сповіщення? | [[09 Контекст запиту і спостережуваність]] |
| Пам'ять обмежено? | розділ 5 |
| Найменші права? | розділ 6 |
| Замок, `npm ci`, підтримувана версія Node? | [[12 npm і package.json]] |

`NODE_ENV=production` вмикає швидкі шляхи в Express, React та інших. Сам Node на нього не зважає.

Беріть версії **LTS**: виправлення безпеки виходять роками.

## 2. Межа часу всьому

Без межі один завислий сусід поволі займе всі з'єднання. Спільний **термін** кращий за окремі межі: людина чекає 2 с загалом, а не по 2 с на кожен крок.

```js
import { setTimeout as sleep } from "node:timers/promises";
const step = (ms, signal) => sleep(ms, "ok", { signal });
const handle = async (ms) => {
  const signal = AbortSignal.timeout(ms);
  const done = [];
  try {
    for (const work of [10, 10, 100]) {
      await step(work, signal);
      done.push(work);
    }
  } catch (e) {
    return { failed: e.cause?.name ?? e.name, done };
  }
  return { done };
};
console.log(await handle(70));
```

```text
{ failed: 'TimeoutError', done: [ 10, 10 ] }
```

Сигнал передають у все: `fetch`, запит до бази, `sleep`. Робота, відповіді на яку вже не чекають, припиняється.

## 3. Повтор і запобіжник

Повтор рятує від випадкового збою і **добиває** перевантаженого. Умови: лише безпечні дії, пауза з випадковістю, мало спроб, і лише на **одному** рівні. Три рівні по три спроби — уже 27 запитів.

**Запобіжник** (circuit breaker): сусід упав — перестаньте питати на деякий час.

```js
const createBreaker = (call, { failures, resetMs, now }) => {
  let failed = 0;
  let openedAt = null;
  return async (...args) => {
    if (openedAt !== null && now() - openedAt < resetMs) throw new Error("circuit open");
    try {
      const result = await call(...args);
      failed = 0;
      openedAt = null;
      return result;
    } catch (error) {
      if (++failed >= failures) openedAt = now();
      throw error;
    }
  };
};
let time = 0;
let healthy = false;
let calls = 0;
const rate = createBreaker(async () => {
  calls++;
  if (!healthy) throw new Error("503");
  return 41;
}, { failures: 2, resetMs: 1000, now: () => time });
const attempt = () => rate().catch((e) => e.message);
console.log(await attempt(), await attempt(), await attempt(), await attempt(), calls);
time = 1500;
healthy = true;
console.log(await attempt(), calls);
```

```text
503 503 circuit open circuit open 2
41 3
```

Два запити замість чотирьох, швидка відмова, а через секунду — пробний. І думайте про **запасну відповідь**: старий курс із позначкою кращий за порожню сторінку.

## 4. Живий чи готовий

- **`/live`** — «процес не завис». Не питає базу: інакше вона впаде, і оркестратор перезапустить **усі** копії, що нічим не допоможе.
- **`/ready`** — «можна слати запити». Залежності доступні, прогрів скінчено, завершення не почалося.

```js
const createHealth = (checks) => {
  let stopping = false;
  return {
    stop: () => { stopping = true; },
    live: () => 200,
    ready: async () => {
      if (stopping) return 503;
      const results = await Promise.allSettled(checks.map((c) => c()));
      return results.every((r) => r.status === "fulfilled") ? 200 : 503;
    },
  };
};
let db = true;
const health = createHealth([async () => { if (!db) throw new Error("db"); }]);
console.log(await health.ready());
db = false;
console.log(health.live(), await health.ready());
db = true;
health.stop();
console.log(health.live(), await health.ready());
```

```text
200
200 503
200 503
```

## 5. Пам'ять

Контейнеру дали 512 МБ, а купа V8 розраховує на більше, — і ядро вбиває процес (`OOMKilled`, код 137) без жодного рядка в журналі. Сучасний Node враховує межу контейнера, але певніше сказати прямо: `--max-old-space-size` близько 75 % пам'яті, решта — буферам, стекам, рідному коду.

`main.mjs`

```js
import v8 from "node:v8";
const limit = () => v8.getHeapStatistics().heap_size_limit / 1024 / 1024;
console.log(limit() >= 100, limit() < 400);
```

```bash
node --max-old-space-size=100 main.mjs
```

```text
true true
```

**Витік** видно не з одного числа, а з нахилу: після кожного збирання дно купи вище. Звичні причини — кеш без межі, слухачі, замикання в глобальному списку: [[05.2-memory-leaks]].

```js
const createLru = (max) => {
  const map = new Map();
  return {
    get(key) {
      if (!map.has(key)) return undefined;
      const value = map.get(key);
      map.delete(key);
      map.set(key, value);
      return value;
    },
    set(key, value) {
      map.delete(key);
      map.set(key, value);
      if (map.size > max) map.delete(map.keys().next().value);
    },
    keys: () => [...map.keys()],
  };
};
const cache = createLru(2);
cache.set("a", 1);
cache.set("b", 2);
cache.get("a");
cache.set("c", 3);
console.log(cache.keys());
```

```text
[ 'a', 'c' ]
```

## 6. Найменші права

- Не запускайте від `root`: у Dockerfile `USER node`.
- Файлова система лише для читання, окрема папка для тимчасового.
- Користувач бази без права міняти схему.
- Node сам уміє обмежити себе:

`main.mjs`

```js
import { readFile, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
console.log((await readFile("data.txt", "utf8")).trim());
await writeFile("out.txt", "x").catch((e) => console.log(e.code, e.permission));
try {
  spawn("ls");
} catch (e) {
  console.log(e.code, e.permission);
}
console.log(process.permission.has("fs.read", "/etc/passwd"));
```

`data.txt`

```text
allowed
```

```bash
node --permission --allow-fs-read=. main.mjs
```

```text
allowed
ERR_ACCESS_DENIED FileSystemWrite
ERR_ACCESS_DENIED ChildProcess
false
```

Це пасок безпеки для **вашого** коду й випадкових дір, а не пісочниця для чужого.

**Що ще ламають у Node:** ін'єкції в SQL і команди ([[04 Дочірні процеси]]), вихід за межі папки, SSRF, забруднення прототипу, вибухові регулярні вирази, застарілі пакети.

## 7. Випуск

1. **Один образ** для всіх середовищ, різні лише налаштування.
2. Копії міняють по черзі; нова має пройти `/ready`.
3. **Міграції бази сумісні назад**, бо стара й нова версії хвилину працюють разом: спершу додати колонку, перейти на неї, і лише наступним випуском прибрати стару.
4. Відкотитися має бути швидше, ніж виправити.

## Ключовий приклад: курс валют від чужої служби

**Спосіб 1. `await fetch(url)`.** Вона зависне — зависнете й ви.

**Спосіб 2. Межа часу й повтори.** Випадкові збої непомітні, але за тривалої відмови кожен запит чекатиме повну межу.

**Спосіб 3. Кеш, що переживає відмову:**

```js
const createRate = ({ load, ttl, now }) => {
  let saved = null;
  let loading = null;
  return async () => {
    if (saved && now() - saved.at < ttl) return { value: saved.value, stale: false };
    try {
      loading ??= load().finally(() => { loading = null; });
      saved = { value: await loading, at: now() };
      return { value: saved.value, stale: false };
    } catch (error) {
      if (saved) return { value: saved.value, stale: true };
      throw error;
    }
  };
};
let time = 0;
let calls = 0;
let broken = false;
const rate = createRate({ load: async () => { calls++; if (broken) throw new Error("down"); return 41; }, ttl: 100, now: () => time });
console.log(await Promise.all([rate(), rate(), rate()]), calls);
time = 200;
broken = true;
console.log(await rate());
```

```text
[
  { value: 41, stale: false },
  { value: 41, stale: false },
  { value: 41, stale: false }
] 1
{ value: 41, stale: true }
```

Три одночасні запити — одне звернення. Служба впала — віддали старе, чесно позначивши.

**Урок:** питання не «чи впаде сусід», а «що побачить людина, коли він упаде».

## Кілька способів зрозуміти

- **Корабель із перегородками.** Пробоїна затоплює відсік, а не судно. Межі часу, черг і з'єднань — перегородки.
- **Електрощиток.** Запобіжник вимикає лінію, щоб не згорів будинок.
- **Чергування.** Програма має так поводитися, щоб о третій ночі вас не будили, а якщо будили — щоб було видно чому.

## Передбачте

```js
const retry = async (f, n) => {
  try {
    return await f();
  } catch (e) {
    if (n <= 1) throw e;
    return retry(f, n - 1);
  }
};
let calls = 0;
const db = async () => { calls++; throw new Error("overloaded"); };
const service = () => retry(db, 3);
const api = () => retry(service, 3);
await retry(api, 3).catch(() => {});
console.log(calls);
```

```text
27
```

*Міркування:* повтори **множаться**: 3 × 3 × 3. Перевантажена база отримала у 27 разів більше.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Виклик без межі часу | усе зависає | `AbortSignal.timeout` |
| Повтори на кожному рівні | лавина | один рівень |
| `/live` питає базу | перезапуск усіх | лише `/ready` |
| Кеш без межі | `OOMKilled` | LRU, строк |
| Від `root` | більша шкода | `USER node` |
| Міграція, що ламає стару версію | помилки під час випуску | у два кроки |
| Стара версія Node | діри | LTS |

## Шпаргалка

| Треба | Запис |
|---|---|
| Термін | `AbortSignal.timeout(ms)`, передати далі |
| Межа купи | `--max-old-space-size=384` |
| Обмежити права | `--permission --allow-fs-read=/app` |
| Знімок купи перед падінням | `--heapsnapshot-near-heap-limit=1` |
| Готовність | `/ready` → 503 під час завершення |

## Задачі для закріплення

### Рівень 1. Основи

**1.** Контейнер перезапустився з кодом 137. Що це?

**2.** База недоступна. Що мають відповісти `/live` і `/ready`?

**3.** Чи можна повторити `POST /payments` після обриву?

**4.** Чи вмикає `NODE_ENV=production` щось у самому Node?

### Рівень 2. Розібратися

**5.** Кожен запит робить три послідовні виклики з межею 5 с, а клієнт чекає 6 с. Що не так?

**6.** Після відновлення бази вона знову падає за секунду. Чому?

**7.** Купа 200 МБ, а `rss` 900 МБ. Де решта?

**8.** Перейменували колонку одним випуском, і хвилину були помилки 500. Як слід?

### Рівень 3. Написати

**9.** Обмежити одночасні виклики до сусіда й довжину черги.

**10.** Ключ ідемпотентності: повтор повертає той самий результат.

**11.** Межа на всю операцію, з якої кожен крок бере, що лишилося.

### Відповіді

1. 128 + 9: `SIGKILL`. Найчастіше перевищено пам'ять, або не встигли завершитися після `SIGTERM`.

2. 200 і 503.

3. Лише з ключем ідемпотентності: можливо, перший уже пройшов.

4. Ні, на нього зважають бібліотеки.

5. Разом може бути 15 с, коли клієнт давно пішов. Один спільний термін.

6. Усі повторюють одночасно, черги повні. Пауза з випадковістю, запобіжник, межа одночасних.

7. Поза купою JavaScript: буфери (`external`), стеки, рідні модулі, роздрібнена пам'ять. `--max-old-space-size` їх не обмежує.

8. Додати нову, писати в обидві, перенести дані, читати нову, наступним випуском прибрати стару.

9. Один з розв'язків:

   ```js
   const bulkhead = (max, maxQueue) => {
     let active = 0;
     const queue = [];
     return async (work) => {
       if (active >= max) {
         if (queue.length >= maxQueue) throw new Error("rejected");
         await new Promise((r) => queue.push(r));
       } else active++;
       try {
         return await work();
       } finally {
         if (queue.length) queue.shift()();
         else active--;
       }
     };
   };
   const run = bulkhead(1, 1);
   const work = () => new Promise((r) => setTimeout(r, 5, "ok"));
   console.log((await Promise.allSettled([run(work), run(work), run(work)])).map((r) => r.value ?? r.reason.message));
   ```

   ```text
   [ 'ok', 'ok', 'rejected' ]
   ```

10. Один з розв'язків:

   ```js
   const idempotent = (work) => {
     const results = new Map();
     return (key, ...args) => {
       if (!results.has(key)) {
         const promise = work(...args);
         results.set(key, promise);
         promise.catch(() => results.delete(key));
       }
       return results.get(key);
     };
   };
   let charged = 0;
   const pay = idempotent(async (sum) => { charged += sum; return { id: 1, sum }; });
   console.log(await Promise.all([pay("k1", 100), pay("k1", 100)]), charged);
   ```

   ```text
   [ { id: 1, sum: 100 }, { id: 1, sum: 100 } ] 100
   ```
   У кількох копіях ключ зберігають у базі з унікальним обмеженням.

11. Один з розв'язків:

   ```js
   const deadline = (ms, now) => {
     const end = now() + ms;
     return { left: () => Math.max(0, end - now()), expired: () => now() >= end };
   };
   let time = 0;
   const d = deadline(100, () => time);
   const log = [];
   for (const cost of [30, 50, 40]) {
     if (d.expired()) break;
     log.push(Math.min(cost, d.left()));
     time += cost;
   }
   console.log(log, d.expired());
   ```

   ```text
   [ 30, 50, 20 ] true
   ```
   Залишок передають далі заголовком, щоб і сусід знав, скільки має.
