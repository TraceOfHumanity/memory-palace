# Вимірювання і профілювання продуктивності

Оптимізація без вимірювання — вгадування. Інтуїція про те, «що повільно» в JavaScript, часто хибна: JIT-компілятор перетворює очевидно дорогий код на кілька машинних інструкцій, а невинний рядок виявляється гарячою точкою через деоптимізацію, алокації чи вимушений layout. Ця нотатка — фундамент усього курсу: як правильно міряти час і пам'ять, чому наївні мікробенчмарки брешуть, як читати CPU-профіль, як побачити оптимізації та деоптимізації V8 і як побудувати процес «гіпотеза — вимір — зміна — вимір».

Пов'язані нотатки: [02-v8-pipeline-and-speculation.md](02-v8-pipeline-and-speculation.md), [05.1-gc-patterns.md](05.1-gc-patterns.md), [05.2-memory-leaks.md](05.2-memory-leaks.md), [07.1-event-loop-and-async.md](07.1-event-loop-and-async.md), [03-arithmetic-time-zones-and-dst.md](../common/date/03-arithmetic-time-zones-and-dst.md).

## 1. Правила перед будь-якою оптимізацією

1. **Спершу визначте ціль.** «Швидше» — не ціль; ціль — «відповідь API до 100 мс на p95», «кадр до 16 мс», «імпорт файлу 1 ГБ за хвилину».
2. **Профілюйте весь сценарій**, а не окрему функцію: гаряча точка зазвичай не там, де здається.
3. **Закон Амдала:** прискорення частини, що займає 5 % часу, навіть у нескінченність дасть лише 5 %.
4. **Міряйте до і після** на однакових даних, у тому самому середовищі, кілька разів.
5. **Алгоритм важливіший за мікрооптимізації:** O(n²) → O(n log n) перемагає будь-який трюк з hidden classes.
6. **Не ламайте читабельність заради неперевіреної вигоди.**

```js
const amdahl = (fraction, speedup) => 1 / (1 - fraction + fraction / speedup);
console.log(amdahl(0.05, Infinity).toFixed(3), amdahl(0.5, 2).toFixed(3), amdahl(0.9, 10).toFixed(3), amdahl(0.9, Infinity).toFixed(1));
```

```text
▶ 1.053 1.333 5.263 10.0
```

## 2. Годинники

| Джерело | Тип | Монотонний | Роздільна здатність | Для чого |
|---|---|---|---|---|
| `Date.now()` | мс від епохи | ні (стрибки при зміні системного часу) | 1 мс | дата й час подій |
| `performance.now()` | мс від `timeOrigin`, дробові | так | мікросекунди (у браузері загрублена) | тривалості |
| `process.hrtime.bigint()` | наносекунди, `bigint` | так | наносекунди | точні виміри в Node.js |
| `performance.timeOrigin` | мс від епохи | — | — | перетворити `now()` в абсолютний час |

```js
const t0 = performance.now();
const n0 = process.hrtime.bigint();
let s = 0;
for (let i = 0; i < 1e6; i++) s += i;
const ms = performance.now() - t0;
const ns = process.hrtime.bigint() - n0;
console.log(typeof ms, typeof ns, ms > 0, ns > 0n, Math.abs(Number(ns) / 1e6 - ms) < 5, s);
console.log(performance.timeOrigin + performance.now() - Date.now() < 5);
```

```text
▶ number bigint true true true 499999500000
▶ true
```

Для тривалостей завжди беріть монотонний годинник: `Date.now()` може «відскочити» назад під час синхронізації часу, і вимір вийде від'ємним. У браузері роздільна здатність `performance.now()` навмисно загрублена (захист від атак за часом), тож дуже короткі операції треба повторювати в циклі.

## 3. Чому наївний мікробенчмарк бреше

```js
const t = performance.now();
for (let i = 0; i < 1e6; i++) Math.sqrt(i);
console.log(performance.now() - t);
```

У цьому коді щонайменше чотири проблеми:

| Проблема | Що відбувається |
|---|---|
| **Немає прогріву** | перші ітерації виконує інтерпретатор Ignition, потім Sparkplug, Maglev, TurboFan — вимір змішує всі рівні |
| **Усунення мертвого коду (DCE)** | результат `Math.sqrt` не використовується, компілятор може викинути виклик повністю |
| **Згортання констант** | якщо вхід сталий, обчислення виконується один раз під час компіляції |
| **Один вимір** | шум ОС, GC, частота процесора — без повторів і статистики число нічого не означає |

### Рівні JIT і прогрів

Функція спершу виконується в інтерпретаторі, а коли накопичує достатньо викликів і зворотного зв'язку про типи — компілюється оптимізуючими компіляторами ([02-v8-pipeline-and-speculation.md](02-v8-pipeline-and-speculation.md)). Перші вимірювання завжди повільніші.

```js
const work = (n) => {
  let s = 0;
  for (let i = 0; i < n; i++) s += i % 7;
  return s;
};
const times = [];
let sink = 0;
for (let round = 0; round < 30; round++) {
  const t = performance.now();
  sink += work(20000);
  times.push(performance.now() - t);
}
const first = times[0];
const lastAvg = times.slice(-10).reduce((a, b) => a + b, 0) / 10;
console.log(first > lastAvg, sink > 0);
```

```text
▶ true true
```

### Мертвий код і «стік» результату

Щоб компілятор не викинув обчислення, результат має «витекти» назовні: накопичуйте його у змінну, що використовується після вимірювання (sink), і подавайте змінні вхідні дані.

```js
const noSink = () => {
  for (let i = 0; i < 1e7; i++) Math.sqrt(i);
};
const withSink = () => {
  let acc = 0;
  for (let i = 0; i < 1e7; i++) acc += Math.sqrt(i);
  return acc;
};
const time = (f) => {
  f();
  const t = performance.now();
  const r = f();
  return [performance.now() - t, r];
};
const [a] = time(noSink);
const [b, r] = time(withSink);
console.log(a < b, r > 0);
```

```text
▶ true true
```

### Поліморфний харнес

Якщо один і той самий харнес викликає різні функції через один `fn()`, місце виклику стає поліморфним, і варіанти, які вимірюються пізніше, отримують гірший код. Тому кожен варіант або вимірюють в окремому процесі, або дають кожному власну копію харнесу, або чергують порядок і порівнюють.

## 4. Харнес бенчмарку

Мінімальний правильний харнес: прогрів, багато вибірок, стік результату, медіана й розкид, а не середнє.

```js
function bench(fn, { warmup = 50, samples = 30, inner = 200 } = {}) {
  let sink = 0;
  for (let i = 0; i < warmup; i++) sink += Number(fn(i)) || 0;
  const times = [];
  for (let s = 0; s < samples; s++) {
    const t = performance.now();
    for (let i = 0; i < inner; i++) sink += Number(fn(i)) || 0;
    times.push(((performance.now() - t) * 1e6) / inner);
  }
  times.sort((x, y) => x - y);
  const median = times[Math.floor(times.length / 2)];
  const mad = [...times.map((x) => Math.abs(x - median))].sort((x, y) => x - y)[Math.floor(times.length / 2)];
  return { median, mad, p95: times[Math.floor(times.length * 0.95)], sink };
}
```

`bench(fn)` повертає медіану і p95 часу одного виклику в наносекундах та медіанне абсолютне відхилення (MAD) — стійку міру розкиду, на яку не впливають поодинокі викиди від GC.

```js
const data = Array.from({ length: 1000 }, (_, i) => i);
const viaLoop = () => {
  let s = 0;
  for (let i = 0; i < data.length; i++) s += data[i];
  return s;
};
const viaReduce = () => data.reduce((a, b) => a + b, 0);
const a = bench(viaLoop);
const b = bench(viaReduce);
console.log(a.median > 0, b.median > 0, a.mad < a.median, viaLoop() === viaReduce());
```

```text
▶ true true true true
```

### Статистика

- **Медіана** стійкіша за середнє: одна пауза GC на 20 мс зсуває середнє, але не медіану.
- **Перцентилі** (p95, p99) описують «хвіст» — те, що бачать найменш щасливі користувачі.
- **Розкид** (MAD, стандартне відхилення) показує, чи різниця між варіантами більша за шум.
- **ops/sec** = 1e9 / нс на операцію.

```js
const sample = [10, 11, 10, 12, 11, 10, 95, 11, 10, 12];
const mean = sample.reduce((a, b) => a + b, 0) / sample.length;
const sorted = [...sample].sort((a, b) => a - b);
const median = (sorted[4] + sorted[5]) / 2;
const pct = (p) => sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
console.log(mean, median, pct(50), pct(90), pct(99), Math.round(1e9 / median));
```

```text
▶ 19.2 11 11 12 95 90909091
```

### Готові інструменти

| Інструмент | Призначення |
|---|---|
| `tinybench`, `mitata`, `benchmark.js` | мікробенчмарки з прогрівом і статистикою |
| `hyperfine` | порівняння цілих команд (окремі процеси) |
| `autocannon`, `k6`, `wrk` | навантажувальне тестування HTTP |
| Chrome DevTools Performance | профіль браузера: JS, layout, paint |
| `node --cpu-prof`, `--prof` | CPU-профіль Node.js |
| `clinic`, `0x` | діагностика і flame graphs для Node.js |

## 5. `perf_hooks`: User Timing і гістограми

Node.js реалізує браузерний API User Timing (`performance.mark`, `performance.measure`) і додає власні інструменти.

```js
import { performance } from "node:perf_hooks";
performance.mark("parse:start");
const parsed = JSON.parse(JSON.stringify(Array.from({ length: 10000 }, (_, i) => ({ i }))));
performance.mark("parse:end");
const m = performance.measure("parse", "parse:start", "parse:end");
console.log(m.name, m.entryType, m.duration > 0, parsed.length, performance.getEntriesByType("mark").map((e) => e.name));
performance.clearMarks();
console.log(performance.getEntriesByType("mark").length);
```

```text
▶ parse measure true 10000 [ 'parse:start', 'parse:end' ]
▶ 0
```

`timerify` обгортає функцію так, що кожен виклик створює запис типу `function`; `PerformanceObserver` отримує записи асинхронно.

```js
import { performance, PerformanceObserver } from "node:perf_hooks";
const slow = performance.timerify(function slowSum(n) {
  let s = 0;
  for (let i = 0; i < n; i++) s += i;
  return s;
});
const obs = new PerformanceObserver((list) => {
  console.log(list.getEntries().map((e) => [e.name, e.entryType, e.duration >= 0]));
  obs.disconnect();
});
obs.observe({ entryTypes: ["function"] });
console.log(slow(1e5));
```

```text
▶ 4999950000
▶ [ [ 'slowSum', 'function', true ] ]
```

Гістограма записує значення і рахує перцентилі без зберігання всіх вибірок.

```js
import { createHistogram } from "node:perf_hooks";
const h = createHistogram();
for (const v of [5, 7, 6, 5, 8, 6, 7, 120, 6, 5]) h.record(v);
console.log(h.count, h.min, h.max, h.mean, h.percentile(50), h.percentile(90), h.percentile(100));
```

```text
▶ 10 5 120 17.5 6 8 120
```

### Затримка циклу подій

`monitorEventLoopDelay` вимірює, наскільки цикл подій запізнюється з обробкою таймерів, — головний індикатор того, що синхронний код блокує сервер ([07.1-event-loop-and-async.md](07.1-event-loop-and-async.md)). `eventLoopUtilization` показує частку часу, коли цикл був зайнятий.

```js
import { monitorEventLoopDelay, performance } from "node:perf_hooks";
const d = monitorEventLoopDelay({ resolution: 10 });
d.enable();
const elu0 = performance.eventLoopUtilization();
await new Promise((r) => setTimeout(r, 30));
const t = Date.now();
while (Date.now() - t < 150);
await new Promise((r) => setTimeout(r, 30));
d.disable();
const elu = performance.eventLoopUtilization(elu0);
console.log(d.max / 1e6 > 100, elu.utilization > 0.5);
```

```text
▶ true true
```

## 6. Пам'ять

| API | Що показує |
|---|---|
| `process.memoryUsage()` | `rss` (уся пам'ять процесу), `heapTotal`, `heapUsed` (купа V8), `external`, `arrayBuffers` |
| `v8.getHeapStatistics()` | розміри купи, ліміт `heap_size_limit` |
| `v8.getHeapSpaceStatistics()` | розміри просторів: new, old, code, large object |
| `global.gc()` | примусовий GC (лише з `--expose-gc`) |
| `v8.writeHeapSnapshot()` | знімок купи для Chrome DevTools |

```js
const mb = (x) => x / 1024 / 1024;
gc();
const before = process.memoryUsage().heapUsed;
let keep = Array.from({ length: 200000 }, (_, i) => ({ id: i, name: "item" + i }));
const during = process.memoryUsage().heapUsed;
keep = null;
gc();
const after = process.memoryUsage().heapUsed;
console.log(mb(during - before) > 5, mb(after - before) < 2);
```

```text
▶ true true
```

Вимірювати пам'ять без `gc()` перед кожним зняттям ненадійно: купа містить і живі, і ще не зібрані об'єкти.

Ліміт купи задає `--max-old-space-size=<МБ>`, але він стосується лише старого покоління: `heap_size_limit` більший, бо включає ще й молоде покоління. Коли купа впирається в ліміт, процес завершується з помилкою `JavaScript heap out of memory`.

```js
import v8 from "node:v8";
const stats = v8.getHeapStatistics();
const spaces = v8.getHeapSpaceStatistics().map((s) => s.space_name);
console.log(stats.used_heap_size < stats.heap_size_limit, spaces.includes("new_space"), spaces.includes("old_space"), spaces.includes("large_object_space"));
```

```text
▶ true true true true
```

Знімок купи — файл `.heapsnapshot`, який відкривають у вкладці Memory Chrome DevTools. Порівняння двох знімків показує, які об'єкти накопичуються ([05.2-memory-leaks.md](05.2-memory-leaks.md)).

```js
import v8 from "node:v8";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const file = v8.writeHeapSnapshot(path.join(os.tmpdir(), `snap-${process.pid}.heapsnapshot`));
const head = fs.readFileSync(file, "utf8").slice(0, 200);
console.log(path.extname(file), fs.statSync(file).size > 100000, head.startsWith('{"snapshot":'));
fs.unlinkSync(file);
```

```text
▶ .heapsnapshot true true
```

## 7. CPU-профілювання

### `--cpu-prof`

Node.js записує профіль у форматі `.cpuprofile`, який відкривається в Chrome DevTools (вкладка Performance або JavaScript Profiler) чи у speedscope.

```bash
node --cpu-prof --cpu-prof-dir=./prof app.js
node --cpu-prof --cpu-prof-interval 100 app.js
```

```js
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "prof-"));
execFileSync("node", ["--cpu-prof", "--cpu-prof-dir", dir, "-e", "function hot(n){let s=0;for(let i=0;i<n;i++)s+=Math.sqrt(i);return s} hot(3e7)"]);
const [file] = fs.readdirSync(dir);
const profile = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
const names = new Set(profile.nodes.map((n) => n.callFrame.functionName));
console.log(path.extname(file), Object.keys(profile).sort(), names.has("hot"));
fs.rmSync(dir, { recursive: true });
```

```text
▶ .cpuprofile [ 'endTime', 'nodes', 'samples', 'startTime', 'timeDeltas' ] true
```

Профіль — це вибірки: кожні ~1 мс записується стек викликів. Функція з великою кількістю вибірок «на вершині стеку» (self time) — гаряча точка; велика кількість вибірок «будь-де в стеку» (total time) означає, що повільний хтось із її нащадків.

### Читання flame graph

- **Ширина** прямокутника — частка часу, коли функція була в стеку.
- **Висота** — глибина викликів, корінь знизу (flame) або зверху (icicle).
- **Широкі «плато» вгорі** — функції з великим власним часом: кандидати на оптимізацію.
- **Широкі вузькі вежі** — глибокі ланцюжки викликів; шукайте, де ширина різко зменшується.
- `(garbage collector)`, `(program)`, `(idle)` — службові вузли: багато GC означає надмір алокацій.

```js
const samples = ["main>parse>tokenize", "main>parse>tokenize", "main>parse", "main>render>layout", "main>render>layout", "main>render>layout", "main>render"];
const self = {};
const total = {};
for (const s of samples) {
  const stack = s.split(">");
  self[stack.at(-1)] = (self[stack.at(-1)] ?? 0) + 1;
  for (const f of new Set(stack)) total[f] = (total[f] ?? 0) + 1;
}
console.log(self, total);
```

```text
▶ { tokenize: 2, parse: 1, layout: 3, render: 1 } { main: 7, parse: 3, tokenize: 2, render: 4, layout: 3 }
```

### `--prof` і tick processor

Старіший механізм: V8 пише лог `isolate-*.log`, а `node --prof-process` перетворює його на текстовий звіт з розділами `[JavaScript]`, `[C++]`, `[Summary]` і `[Bottom up (heavy) profile]`.

```bash
node --prof app.js
node --prof-process isolate-0x*.log > profile.txt
```

### Інспектор

`node --inspect app.js` (або `--inspect-brk` для зупинки на першому рядку) відкриває протокол Chrome DevTools: у `chrome://inspect` доступні профілювальник CPU, знімки купи, таймлайн алокацій. Модуль `node:inspector` дає той самий протокол програмно.

```js
import { Session } from "node:inspector/promises";
const session = new Session();
session.connect();
await session.post("Profiler.enable");
await session.post("Profiler.start");
function busy() {
  let s = 0;
  for (let i = 0; i < 5e6; i++) s += i % 3;
  return s;
}
busy();
const { profile } = await session.post("Profiler.stop");
session.disconnect();
console.log(Array.isArray(profile.nodes), profile.samples.length > 0, profile.endTime > profile.startTime);
```

```text
▶ true true true
```

## 8. Що робить V8: трасування оптимізацій

Прапорці V8 показують, які функції компілюються оптимізуючими компіляторами і чому деоптимізуються.

| Прапорець | Що показує |
|---|---|
| `--trace-opt` | позначення і завершення оптимізації (Maglev, TurboFan) |
| `--trace-deopt` | деоптимізації з причиною (`not a Smi`, `wrong map`, `Insufficient type feedback`) |
| `--trace-ic` | зміни станів inline caches (для `--prof-process --ic`) |
| `--allow-natives-syntax` | вбудовані функції `%…` для тестів рушія |
| `--no-opt`, `--max-maglev`, `--no-maglev` | вимкнути рівні оптимізації для експерименту |

```js
import { execFileSync } from "node:child_process";
const code = "function add(a,b){return a+b} for(let i=0;i<2e5;i++) add(i,1); add('x','y');";
const out = execFileSync("node", ["--trace-deopt", "-e", code], { encoding: "utf8" });
const line = out.split("\n").find((l) => l.includes("<JSFunction add"));
console.log(/deopt-eager/.test(line), line.match(/reason: ([^)]*)/)[1]);
```

```text
▶ true not a Smi
```

### Natives syntax

З `--allow-natives-syntax` доступні внутрішні функції V8. Вони не для продакшну, але незамінні для навчання й тестів: можна примусово оптимізувати функцію і перевірити її стан.

| Функція | Значення |
|---|---|
| `%PrepareFunctionForOptimization(f)` | дозволити збирати зворотний зв'язок для оптимізації |
| `%OptimizeFunctionOnNextCall(f)` | оптимізувати TurboFan при наступному виклику |
| `%OptimizeMaglevOnNextCall(f)` | оптимізувати Maglev |
| `%NeverOptimizeFunction(f)` | заборонити оптимізацію |
| `%GetOptimizationStatus(f)` | бітова маска стану |
| `%HaveSameMap(a, b)` | чи однакова прихована класа (map) |
| `%HasFastProperties(o)` | чи об'єкт у швидкому режимі властивостей |
| `%DebugPrint(o)` | внутрішнє представлення об'єкта |

```js
const status = (f) => {
  const s = %GetOptimizationStatus(f);
  return s & 64 ? "turbofan" : s & 32 ? "maglev" : s & 128 ? "interpreted" : "other";
};
function add(a, b) {
  return a + b;
}
%PrepareFunctionForOptimization(add);
add(1, 2);
add(3, 4);
console.log(status(add));
%OptimizeFunctionOnNextCall(add);
add(5, 6);
console.log(status(add));
add("a", "b");
console.log(status(add));
%OptimizeMaglevOnNextCall(add);
add(1, 2);
console.log(status(add));
```

```text
▶ interpreted
▶ turbofan
▶ interpreted
▶ maglev
```

Біти маски `%GetOptimizationStatus` у V8 13: 1 — це функція, 16 — оптимізована, 32 — Maglev, 64 — TurboFan, 128 — інтерпретується. Точні значення можуть змінюватися між версіями V8, тому в тестах рушія їх перевіряють через допоміжні функції.

## 9. Браузер

- **Performance panel** у DevTools: запис сценарію, головний потік з JS, стилями, layout, paint і compositing; червоні позначки — довгі задачі (понад 50 мс).
- **Performance Insights / Lighthouse**: Core Web Vitals — LCP (найбільший вміст), INP (відгук на взаємодію), CLS (зсуви макета).
- **`PerformanceObserver`** з типами `longtask`, `event`, `largest-contentful-paint`, `layout-shift` — моніторинг у реальних користувачів (RUM).
- **Memory panel**: знімки купи, таймлайн алокацій, пошук від'єднаних DOM-вузлів.

```js
new PerformanceObserver((list) => {
  for (const e of list.getEntries()) if (e.duration > 50) console.log("long task", e.duration);
}).observe({ type: "longtask", buffered: true });
```

## 10. Методологія

1. **Відтворіть проблему** на реалістичних даних і зафіксуйте метрику (час, p95, пам'ять, FPS).
2. **Профілюйте** весь сценарій і знайдіть гарячу точку.
3. **Сформулюйте гіпотезу**: «повільно через деоптимізацію в `parse`», «через алокації в циклі».
4. **Перевірте гіпотезу** вузьким експериментом: трасування V8, мікробенчмарк, знімок купи.
5. **Змініть одну річ** і повторіть вимір на тих самих даних.
6. **Зафіксуйте результат** бенчмарком у CI, щоб регресія не повернулася.

```js
const compare = (a, b, noise = 0.05) => {
  const ratio = b.median / a.median;
  const spread = (a.mad + b.mad) / a.median;
  if (Math.abs(ratio - 1) <= Math.max(noise, spread)) return "no significant difference";
  return ratio < 1 ? `B faster ×${(1 / ratio).toFixed(2)}` : `A faster ×${ratio.toFixed(2)}`;
};
console.log(compare({ median: 100, mad: 2 }, { median: 50, mad: 1 }), compare({ median: 100, mad: 2 }, { median: 103, mad: 3 }), compare({ median: 100, mad: 20 }, { median: 115, mad: 10 }), compare({ median: 50, mad: 1 }, { median: 100, mad: 1 }));
```

```text
▶ B faster ×2.00 no significant difference no significant difference A faster ×2.00
```

## Кілька способів зрозуміти

**1. Як лікар і діагностика.** Не призначають лікування без аналізів: профіль — це аналіз, гіпотеза — діагноз, зміна — лікування, повторний вимір — контроль. Оптимізація «на око» — самолікування, яке часто шкодить.

**2. Як фізичний експеримент.** Бенчмарк — експеримент з шумом: ОС, GC, частота процесора, стан JIT. Як у фізиці, потрібні повтори, контроль умов, статистика і перевірка, що ефект більший за похибку.

**3. Як спостерігач, що змінює систему.** Сам вимір впливає на результат: харнес може зробити виклик поліморфним, `console.log` у циклі — домінувати над часом, профілювальник — сповільнити код. Добрий вимір мінімізує втручання.

**4. Як карта і територія.** Мікробенчмарк — карта: спрощена модель, де JIT може поводитися інакше, ніж у реальному коді з іншими типами і обсягами даних. Остаточна правда — профіль справжнього сценарію.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| `Date.now()` для тривалостей | 1 мс точності, стрибки годинника | `performance.now()`, `process.hrtime.bigint()` |
| вимір без прогріву | змішуються рівні JIT | прогрів перед вибірками |
| результат не використовується | компілятор викидає код | стік результату |
| один вимір | шум більший за ефект | багато вибірок, медіана, розкид |
| середнє замість медіани | викиди GC спотворюють | медіана, перцентилі |
| усі варіанти через один харнес | поліморфне місце виклику | окремі процеси або копії харнесу |
| сталі вхідні дані | згортання констант | змінні дані з реалістичним розподілом |
| пам'ять без `gc()` | змішані живі й мертві об'єкти | `--expose-gc` і `gc()` перед зняттям |
| оптимізація без профілю | прискорено не те | профіль усього сценарію |
| natives syntax у продакшні | нестабільний внутрішній API | лише в тестах і навчанні |
| `console.log` у вимірюваному циклі | вивід домінує над часом | збирати дані, друкувати після |

## Шпаргалка

```js
тривалість:  performance.now()   process.hrtime.bigint()      НЕ Date.now()
бенчмарк:    прогрів → N вибірок × M викликів → медіана, p95, MAD; стік результату; змінні дані
User Timing: performance.mark("a") … mark("b"); performance.measure("x", "a", "b")
             performance.timerify(fn) + PerformanceObserver({ entryTypes: ["function"] })
гістограма:  createHistogram(); h.record(v); h.percentile(99)
цикл подій:  monitorEventLoopDelay().enable(); performance.eventLoopUtilization()
пам'ять:     process.memoryUsage(); v8.getHeapStatistics(); node --expose-gc → gc(); v8.writeHeapSnapshot()
CPU:         node --cpu-prof (DevTools/speedscope); node --prof + --prof-process; node --inspect
V8:          --trace-opt --trace-deopt; --allow-natives-syntax: %OptimizeFunctionOnNextCall, %GetOptimizationStatus, %HaveSameMap
процес:      ціль → профіль → гіпотеза → одна зміна → вимір → бенчмарк у CI
```

## Задачі для закріплення

У задачах доступна `bench(fn, options)` — медіана, p95 і MAD часу одного виклику в наносекундах.

### Рівень 1. Закон Амдала і цілі

**1.** Що виведе код?

```js
const amdahl = (p, s) => 1 / (1 - p + p / s);
console.log(amdahl(0.2, 2).toFixed(2), amdahl(0.2, 100).toFixed(2), amdahl(0.8, 2).toFixed(2), amdahl(0.8, 100).toFixed(2));
```

**2.** Що виведе код?

```js
const profile = { parse: 120, validate: 30, render: 600, save: 50 };
const total = Object.values(profile).reduce((a, b) => a + b, 0);
const share = Object.fromEntries(Object.entries(profile).map(([k, v]) => [k, Math.round((v / total) * 100)]));
const best = Object.entries(profile).sort((a, b) => b[1] - a[1])[0][0];
console.log(total, share, best, (total - profile.validate / 2) / total < 0.99);
```

**3.** Що виведе код?

```js
const budgetMs = 16.7;
const frame = { script: 9, style: 2, layout: 4, paint: 3 };
const used = Object.values(frame).reduce((a, b) => a + b, 0);
console.log(used, used > budgetMs, Math.round(1000 / used), Math.floor(1000 / budgetMs));
```

### Рівень 2. Годинники

**4.** Що виведе код?

```js
const a = performance.now();
const b = performance.now();
const h1 = process.hrtime.bigint();
const h2 = process.hrtime.bigint();
console.log(b >= a, h2 >= h1, Number.isInteger(a), typeof (h2 - h1), Number.isInteger(Date.now()));
```

**5.** Що виведе код?

```js
const [s, ns] = process.hrtime();
const big = process.hrtime.bigint();
console.log(Array.isArray([s, ns]), ns < 1e9, typeof big, big > BigInt(s) * 1_000_000_000n);
```

**6.** Що виведе код?

```js
const t0 = performance.now();
await new Promise((r) => setTimeout(r, 50));
const elapsed = performance.now() - t0;
console.log(elapsed >= 49, elapsed < 500, Math.abs(performance.timeOrigin + performance.now() - Date.now()) < 5);
```

**7.** Що виведе код?

```js
const toMs = (ns) => Number(ns) / 1e6;
const start = process.hrtime.bigint();
let x = 0;
for (let i = 0; i < 1e6; i++) x += i & 1;
const d = process.hrtime.bigint() - start;
console.log(x, typeof toMs(d), toMs(d) > 0, d / 1000n >= 0n, String(1500000n / 1000000n));
```

### Рівень 3. Пастки мікробенчмарків

**8.** Що виведе код?

```js
const f = (n) => {
  let s = 0;
  for (let i = 0; i < n; i++) s += i;
  return s;
};
const t = [];
for (let k = 0; k < 20; k++) {
  const s = performance.now();
  f(50000);
  t.push(performance.now() - s);
}
console.log(t[0] > Math.min(...t.slice(10)), t.length);
```

**9.** Що виведе код?

```js
const runs = [12.1, 11.9, 12.0, 48.7, 12.2, 11.8, 12.1, 12.0, 12.3, 11.9];
const mean = runs.reduce((a, b) => a + b, 0) / runs.length;
const sorted = [...runs].sort((a, b) => a - b);
const median = (sorted[4] + sorted[5]) / 2;
console.log(mean.toFixed(2), median.toFixed(2), sorted.at(-1), sorted[0]);
```

**10.** Що виведе код?

```js
const values = [100, 102, 98, 101, 99, 250, 100];
const sorted = [...values].sort((a, b) => a - b);
const med = sorted[3];
const mad = [...values.map((v) => Math.abs(v - med))].sort((a, b) => a - b)[3];
const sd = Math.sqrt(values.reduce((s, v) => s + (v - values.reduce((a, b) => a + b) / values.length) ** 2, 0) / values.length);
console.log(med, mad, sd > 40, mad < 5);
```

**11.** Що виведе код?

```js
const pct = (arr, p) => {
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
};
const lat = Array.from({ length: 100 }, (_, i) => (i < 95 ? 10 : 200 + i));
console.log(pct(lat, 50), pct(lat, 95), pct(lat, 96), pct(lat, 99), pct(lat, 100));
```

**12.** Що виведе код?

```js
const opsPerSec = (nsPerOp) => Math.round(1e9 / nsPerOp);
const nsPerOp = (totalMs, ops) => (totalMs * 1e6) / ops;
console.log(opsPerSec(250), opsPerSec(nsPerOp(20, 1e6)), nsPerOp(1, 1000), opsPerSec(1e9));
```

**13.** Що виведе код?

```js
const inputs = [1, 2, 3];
const constIn = () => Math.sqrt(16) * 2;
const varIn = (i) => Math.sqrt(inputs[i % 3]) * 2;
let sink = 0;
for (let i = 0; i < 1e5; i++) sink += constIn() + varIn(i);
console.log(constIn(), varIn(3) === varIn(0), Number.isFinite(sink), sink > 1e6);
```

**14.** Що виведе код?

```js
const r1 = bench(() => 1 + 1);
const r2 = bench((i) => {
  let s = 0;
  for (let k = 0; k < 2000; k++) s += k * i;
  return s;
});
console.log(r2.median > r1.median * 5, r1.p95 >= r1.median, Object.keys(r1));
```

### Рівень 4. perf_hooks

**15.** Що виведе код?

```js
import { performance } from "node:perf_hooks";
performance.mark("A");
performance.mark("B");
const m = performance.measure("A→B", "A", "B");
console.log(m.name, m.entryType, m.duration >= 0, performance.getEntriesByName("A")[0].entryType, performance.getEntriesByType("measure").length);
```

**16.** Що виведе код?

```js
import { performance } from "node:perf_hooks";
performance.mark("x", { detail: { step: 1 } });
const m = performance.measure("total", { start: "x", detail: "meta" });
console.log(performance.getEntriesByName("x")[0].detail, m.detail, m.startTime === performance.getEntriesByName("x")[0].startTime);
performance.clearMarks("x");
performance.clearMeasures();
console.log(performance.getEntries().filter((e) => e.entryType !== "function").length);
```

**17.** Що виведе код?

```js
import { createHistogram } from "node:perf_hooks";
const h = createHistogram();
for (let i = 1; i <= 100; i++) h.record(i);
console.log(h.count, h.min, h.max, h.mean, h.percentile(50), h.percentile(99));
h.reset();
console.log(h.count, h.max);
```

**18.** Що виведе код?

```js
import { performance, PerformanceObserver } from "node:perf_hooks";
const names = [];
const obs = new PerformanceObserver((list) => names.push(...list.getEntries().map((e) => e.name)));
obs.observe({ entryTypes: ["mark"] });
performance.mark("one");
performance.mark("two");
console.log(names.length);
await new Promise((r) => setTimeout(r, 10));
console.log(names);
obs.disconnect();
```

**19.** Що виведе код?

```js
import { performance, PerformanceObserver } from "node:perf_hooks";
const square = performance.timerify((x) => x * x);
const seen = [];
const obs = new PerformanceObserver((l) => seen.push(...l.getEntries().map((e) => e.entryType)));
obs.observe({ entryTypes: ["function"] });
console.log(square(3), square(4));
await new Promise((r) => setTimeout(r, 10));
console.log(seen);
obs.disconnect();
```

**20.** Що виведе код?

```js
import { performance } from "node:perf_hooks";
await new Promise((r) => setTimeout(r, 10));
const e1 = performance.eventLoopUtilization();
const t = Date.now();
while (Date.now() - t < 100);
const busy = performance.eventLoopUtilization(e1);
await new Promise((r) => setTimeout(r, 100));
const idle = performance.eventLoopUtilization(performance.eventLoopUtilization(), e1);
console.log(busy.utilization > 0.8, Object.keys(busy).sort(), idle.idle > 50);
```

### Рівень 5. Пам'ять

**21.** Що виведе код?

```js
const m = process.memoryUsage();
console.log(Object.keys(m), m.heapUsed <= m.heapTotal, m.rss > m.heapUsed, typeof process.memoryUsage.rss());
```

**22.** Що виведе код?

```js
gc();
const base = process.memoryUsage().heapUsed;
const big = new Array(1e6).fill(0).map((_, i) => i * 1.5);
const grown = process.memoryUsage().heapUsed - base;
const ab = new ArrayBuffer(50 * 1024 * 1024);
const m = process.memoryUsage();
console.log(grown > 8e6, m.arrayBuffers >= 50 * 1024 * 1024, big.length, ab.byteLength / 1024 / 1024);
```

**23.** Що виведе код?

```js
const cache = [];
const sizes = [];
for (let round = 0; round < 3; round++) {
  for (let i = 0; i < 100000; i++) cache.push({ round, i });
  gc();
  sizes.push(process.memoryUsage().heapUsed);
}
console.log(sizes[1] > sizes[0], sizes[2] > sizes[1], cache.length);
```

**24.** Що виведе код?

```js
import v8 from "node:v8";
const s = v8.getHeapStatistics();
console.log(s.heap_size_limit > 1e8, s.used_heap_size > 0, "number_of_native_contexts" in s, s.malloced_memory >= 0);
```

### Рівень 6. Профілювання CPU

**25.** Що виведе код?

```js
const samples = ["a>b>c", "a>b>c", "a>b", "a>d", "a>d>c"];
const self = {};
const total = {};
for (const s of samples) {
  const st = s.split(">");
  self[st.at(-1)] = (self[st.at(-1)] ?? 0) + 1;
  for (const f of new Set(st)) total[f] = (total[f] ?? 0) + 1;
}
console.log(self, total);
```

**26.** Що виведе код?

```js
const intervalMs = 1;
const samples = 2500;
const hits = { parse: 1500, gc: 400, render: 600 };
console.log(samples * intervalMs, Object.fromEntries(Object.entries(hits).map(([k, v]) => [k, `${((v / samples) * 100).toFixed(0)}%`])));
```

**27.** Що виведе код?

```js
const nodes = [
  { id: 1, callFrame: { functionName: "(root)" }, children: [2, 3] },
  { id: 2, callFrame: { functionName: "main" }, children: [4] },
  { id: 3, callFrame: { functionName: "(garbage collector)" }, children: [] },
  { id: 4, callFrame: { functionName: "hot" }, children: [] },
];
const samples = [4, 4, 4, 2, 3, 4, 3];
const byName = {};
for (const id of samples) {
  const name = nodes.find((n) => n.id === id).callFrame.functionName;
  byName[name] = (byName[name] ?? 0) + 1;
}
console.log(byName, Object.entries(byName).sort((a, b) => b[1] - a[1])[0]);
```

**28.** Що виведе код?

```js
import { execFileSync } from "node:child_process";
const limitMb = (mb) => Number(execFileSync("node", [`--max-old-space-size=${mb}`, "-p", "require('v8').getHeapStatistics().heap_size_limit / 1048576"], { encoding: "utf8" }));
const args = execFileSync("node", ["--max-old-space-size=256", "-p", "JSON.stringify(process.execArgv[0])"], { encoding: "utf8" }).trim();
console.log(limitMb(256) > 256, limitMb(512) > limitMb(256), args);
```

### Рівень 7. V8 і natives syntax

**29.** Що виведе код?

```js
const st = (f) => (%GetOptimizationStatus(f) & 64 ? "TF" : %GetOptimizationStatus(f) & 32 ? "ML" : "I");
function sq(x) {
  return x * x;
}
%PrepareFunctionForOptimization(sq);
sq(2);
sq(3);
const before = st(sq);
%OptimizeFunctionOnNextCall(sq);
sq(4);
const after = st(sq);
sq(1.5);
const afterDouble = st(sq);
sq("7");
console.log(before, after, afterDouble, st(sq));
```

**30.** Що виведе код?

```js
function f(x) {
  return x + 1;
}
%NeverOptimizeFunction(f);
for (let i = 0; i < 1e5; i++) f(i);
function g(x) {
  return x + 1;
}
for (let i = 0; i < 1e5; i++) g(i);
const optimized = (fn) => (%GetOptimizationStatus(fn) & (32 | 64)) !== 0;
console.log(optimized(f), optimized(g));
```

**31.** Що виведе код?

```js
console.log(%HaveSameMap({ a: 1, b: 2 }, { a: 3, b: 4 }), %HaveSameMap({ a: 1, b: 2 }, { b: 2, a: 1 }), %HaveSameMap({ a: 1 }, { a: "x" }), %HasFastProperties({ a: 1 }));
```

**32.** Що виведе код?

```js
import { execFileSync } from "node:child_process";
const code = "function get(o){return o.x} for(let i=0;i<2e5;i++) get({x:i}); get({y:1,x:2});";
const out = execFileSync("node", ["--trace-deopt", "-e", code], { encoding: "utf8" });
const line = out.split("\n").find((l) => l.includes("<JSFunction get"));
console.log(line !== undefined, line?.match(/kind: ([\w-]+)/)?.[1], line?.match(/reason: ([^)]*)/)?.[1]);
```

**33.** Що виведе код?

```js
import { execFileSync } from "node:child_process";
const code = "function hot(n){let s=0;for(let i=0;i<n;i++)s+=i;return s} for(let i=0;i<1e4;i++) hot(100);";
const opt = execFileSync("node", ["--trace-opt", "-e", code], { encoding: "utf8" });
const noOpt = execFileSync("node", ["--trace-opt", "--no-opt", "--no-maglev", "-e", code], { encoding: "utf8" });
console.log(/JSFunction hot/.test(opt), /JSFunction hot.*TURBOFAN|completed optimizing.*hot|TURBOFAN.*hot/s.test(opt), /JSFunction hot/.test(noOpt));
```

**34.** Що виведе код?

```js
const fmt = (ns) => (ns >= 1e9 ? `${(ns / 1e9).toFixed(2)} s` : ns >= 1e6 ? `${(ns / 1e6).toFixed(2)} ms` : ns >= 1e3 ? `${(ns / 1e3).toFixed(2)} µs` : `${ns} ns`);
console.log([850, 12_500, 3_400_000, 2_100_000_000].map(fmt));
```

**35.** Що виведе код?

```js
const a = [1, 2, 3, 4, 5, 6, 7, 8, 9, 100];
const trimmed = (arr, k) => [...arr].sort((x, y) => x - y).slice(k, arr.length - k);
const mean = (arr) => arr.reduce((s, v) => s + v, 0) / arr.length;
console.log(mean(a), mean(trimmed(a, 1)), trimmed(a, 2));
```

**36.** Що виведе код?

```js
console.log(%HasSmiElements([1, 2, 3]), %HasDoubleElements([1.5, 2]), %HasObjectElements([1, "a"]), %HasHoleyElements([1, , 3]));
```

### Рівень 8. Методологія

**37.** Що виведе код?

```js
const compare = (a, b, noise = 0.05) => {
  const ratio = b.median / a.median;
  const spread = (a.mad + b.mad) / a.median;
  if (Math.abs(ratio - 1) <= Math.max(noise, spread)) return "same";
  return ratio < 1 ? "B" : "A";
};
console.log(compare({ median: 200, mad: 4 }, { median: 150, mad: 5 }), compare({ median: 200, mad: 30 }, { median: 170, mad: 20 }), compare({ median: 10, mad: 0 }, { median: 10.4, mad: 0 }), compare({ median: 10, mad: 0 }, { median: 12, mad: 0 }));
```

**38.** Що виведе код?

```js
const baseline = { p50: 40, p95: 120 };
const current = { p50: 42, p95: 180 };
const regress = (b, c, tol) => Object.keys(b).filter((k) => c[k] > b[k] * (1 + tol));
console.log(regress(baseline, current, 0.1), regress(baseline, current, 0.6), regress(baseline, { p50: 30, p95: 100 }, 0));
```

**39.** Що виведе код?

```js
const before = { n: 1000, ms: 20 };
const after = { n: 4000, ms: 320 };
const growth = Math.log(after.ms / before.ms) / Math.log(after.n / before.n);
console.log(growth.toFixed(2), growth > 1.5 ? "quadratic-ish" : "linear-ish", Math.log(80 / 20) / Math.log(4));
```

**40.** Що виведе код?

```js
const quadratic = (arr) => arr.filter((x, i) => arr.indexOf(x) === i);
const linear = (arr) => [...new Set(arr)];
const data = Array.from({ length: 20000 }, (_, i) => i % 5000);
const t1 = performance.now();
const a = quadratic(data);
const t2 = performance.now();
const b = linear(data);
const t3 = performance.now();
console.log(a.length, b.length, t2 - t1 > (t3 - t2) * 10);
```

**41.** Що виведе код?

```js
let logs = 0;
const quiet = () => {
  let s = 0;
  for (let i = 0; i < 2e5; i++) s += i;
  return s;
};
const noisy = () => {
  let s = 0;
  for (let i = 0; i < 2e5; i++) {
    s += i;
    if (i % 1000 === 0) logs += String(s).length;
  }
  return s;
};
console.log(quiet() === noisy(), logs > 0, bench(noisy, { samples: 10, inner: 5 }).median > bench(quiet, { samples: 10, inner: 5 }).median);
```

### Рівень 9. Питання

**42.** Чому мікробенчмарки в JavaScript особливо ненадійні і як зробити їх чеснішими?

**43.** Чим self time відрізняється від total time у CPU-профілі і як це використовувати?

**44.** Як правильно виміряти пам'ять, яку займає структура даних, у Node.js?

**45.** Навіщо потрібні прапорці `--trace-opt`, `--trace-deopt` і `--allow-natives-syntax`?

**46.** Опишіть процес роботи над продуктивністю від скарги «повільно» до виправлення.

### Рівень 10. Практика

**47.** Напишіть `compareFns(variants, input)` — порівняння кількох реалізацій: кожну перевірте на однаковий результат з першою, виміряйте харнесом з прогрівом (окрема копія харнесу для кожного варіанта через `new Function`, щоб уникнути поліморфного місця виклику), поверніть таблицю з медіаною, відносною швидкістю до найшвидшого і позначкою, чи різниця перевищує шум.

**48.** Напишіть `profileSections(fn)` — «ручний профілювальник»: функція отримує об'єкт `span(name, cb)`, який вимірює вкладені секції через `performance.now()` і будує дерево з total і self часом кожної секції (self = total мінус сума дітей). Поверніть дерево і назву секції з найбільшим self. Час подавайте лише як порівняння.

**49.** Напишіть `leakCheck(fn, rounds)` — перевірку на зростання пам'яті: викликайте `fn` по черзі `rounds` разів, після кожного раунду робіть `gc()` і записуйте `heapUsed`; поверніть нахил лінійної регресії (байтів на раунд) і висновок `"leak"` або `"stable"` за порогом. Перевірте на функції, що накопичує дані в замиканні, і на функції без накопичення (запуск з `--expose-gc`).

**50.** Напишіть `findDeopts(code)` — запуск фрагмента коду в окремому процесі Node.js з `--trace-deopt` і розбір виводу: поверніть масив `{ fn, kind, reason }` для кожної деоптимізації іменованих функцій (анонімні пропускайте), без дублікатів. Перевірте на коді, де функція отримує спершу цілі числа, потім дробові, потім рядки.

### Відповіді

1. `▶ 1.11 1.25 1.67 4.81`

2. `▶ 800 { parse: 15, validate: 4, render: 75, save: 6 } render true`

3. `▶ 18 true 56 59`

4. `▶ true true false bigint true`

5. `▶ true true bigint true`

6. `▶ true true true`

7. `▶ 500000 number true true 1`

8. `▶ true 20`

9. `▶ 15.70 12.05 48.7 11.8`

10. `▶ 100 1 true true`

11. `▶ 10 10 295 298 299`

12. `▶ 4000000 50000000 1000 1`

13. `▶ 8 true true true`

14. `▶ true true [ 'median', 'mad', 'p95', 'sink' ]`

15. `▶ A→B measure true mark 1`

16. Результат:

   ```text
   ▶ { step: 1 } meta true
   ▶ 0
   ```

17. Результат:

   ```text
   ▶ 100 1 100 50.5 50 99
   ▶ 0 0
   ```

18. Результат:

   ```text
   ▶ 0
   ▶ [ 'one', 'two' ]
   ```

19. Результат:

   ```text
   ▶ 9 16
   ▶ [ 'function', 'function' ]
   ```

20. `▶ true [ 'active', 'idle', 'utilization' ] true`

21. `▶ [ 'rss', 'heapTotal', 'heapUsed', 'external', 'arrayBuffers' ] true true number`

22. `▶ true true 1000000 50`

23. `▶ true true 300000`

24. `▶ true true true true`

25. `▶ { c: 3, b: 1, d: 1 } { a: 5, b: 3, c: 3, d: 2 }`

26. `▶ 2500 { parse: '60%', gc: '16%', render: '24%' }`

27. `▶ { hot: 4, main: 1, '(garbage collector)': 2 } [ 'hot', 4 ]`

28. `▶ true true "--max-old-space-size=256"`

29. `▶ I TF I I`

30. `▶ false true`

31. `▶ true false true true`

32. `▶ true deopt-eager wrong map`

33. `▶ true true false`

34. `▶ [ '850 ns', '12.50 µs', '3.40 ms', '2.10 s' ]`

35. `▶ 14.5 5.5 [ 3, 4, 5, 6, 7, 8 ]`

36. `▶ true true true true`

37. `▶ B same same A`

38. `▶ [ 'p95' ] [] []`

39. `▶ 2.00 quadratic-ish 1`

40. `▶ 5000 5000 true`

41. `▶ true true true`

42. Код у JavaScript виконується JIT-рушієм, який змінює поведінку під час роботи: спершу функція інтерпретується, потім компілюється базовим компілятором, потім оптимізуючими (у V8 — Maglev і TurboFan) на основі спостережених типів, а при порушенні припущень деоптимізується. Мікробенчмарк, що вимірює кілька перших викликів, міряє інтерпретатор; бенчмарк, де результат ніде не використовується, може виміряти порожній цикл, бо оптимізатор усуне мертвий код; сталий вхід дозволяє згорнути обчислення в константу; спільний харнес робить місце виклику поліморфним і погіршує код для варіантів, виміряних пізніше. До цього додаються паузи GC, планування ОС, зміна частоти процесора. Чесніший бенчмарк має прогрів, багато вибірок з медіаною і мірою розкиду, змінні реалістичні вхідні дані, стік результату, ізоляцію варіантів (окремі процеси або однакові умови з чергуванням порядку) і перевірку, що різниця більша за шум. Але навіть тоді мікробенчмарк лише перевіряє гіпотезу; остаточний аргумент — профіль реального сценарію.

43. CPU-профілювальник періодично (зазвичай кожну мілісекунду) записує стек викликів. Self time функції — частка вибірок, у яких вона була на вершині стеку, тобто процесор виконував саме її власний код. Total time (inclusive) — частка вибірок, у яких функція була будь-де в стеку, включно з часом її нащадків. Функція з великим total і малим self — «диспетчер»: повільний хтось із тих, кого вона викликає, і треба спускатися по дереву. Функція з великим self — справжня гаряча точка, де варто оптимізувати сам код: алгоритм, алокації, деоптимізації. На flame graph total відповідає ширині прямокутника, а self — частині ширини, над якою нічого немає. Окремо варто дивитися на службові вузли: великий `(garbage collector)` вказує на надмір алокацій, `(program)` — на час у нативному коді рушія, `(idle)` — на очікування вводу-виводу, яке CPU-профіль не пояснює. Для асинхронного коду CPU-профіль доповнюють вимірами затримки циклу подій і трасуванням запитів.

44. Купа V8 у будь-який момент містить і живі, і вже непотрібні, але ще не зібрані об'єкти, тому просто порівняти `heapUsed` до і після створення структури ненадійно — різниця може бути завищеною або навіть від'ємною, якщо між вимірами пройшов GC. Правильніше запустити Node.js з `--expose-gc`, викликати `gc()` перед першим виміром, створити структуру, тримаючи на неї посилання, знову викликати `gc()` і лише тоді виміряти `process.memoryUsage().heapUsed`; різниця — пам'ять, яку утримує структура. Повторіть кілька разів і для великої кількості елементів, щоб нівелювати накладні витрати й шум, і поділіть на кількість елементів. Пам'ять буферів (`ArrayBuffer`, `Buffer`) лежить поза купою і видна в `external` та `arrayBuffers`. Для детального аналізу «хто що утримує» використовують знімки купи (`v8.writeHeapSnapshot`, вкладка Memory DevTools) з колонками shallow size (розмір самого об'єкта) і retained size (скільки звільниться, якщо об'єкт стане недосяжним), а також порівняння двох знімків для пошуку накопичення.

45. Вони відкривають внутрішню роботу оптимізуючого компілятора, яку інакше видно лише опосередковано через час. `--trace-opt` друкує, які функції позначено для оптимізації і якими компіляторами (Maglev, TurboFan) їх скомпільовано; так видно, чи гаряча функція взагалі оптимізується. `--trace-deopt` показує кожну деоптимізацію з видом (eager, lazy, soft) і причиною — `not a Smi`, `wrong map`, `Insufficient type feedback`, `out of bounds` — і місцем у байткоді; повторювані деоптимізації в гарячому коді часто пояснюють «загадкову» повільність. `--allow-natives-syntax` дозволяє викликати внутрішні функції V8 (`%OptimizeFunctionOnNextCall`, `%GetOptimizationStatus`, `%HaveSameMap`, `%HasFastProperties`, `%DebugPrint`) — так можна детерміновано перевірити гіпотезу: чи мають два об'єкти однакову приховану класу, чи масив зберігає подвійні числа, чи функція після певного виклику деоптимізувалася. Це інструменти діагностики й навчання: їхній вивід і семантика змінюються між версіями V8, тож у продакшн-коді на них не покладаються.

46. Спершу проблему перетворюють на вимірювану ціль: який сценарій, на яких даних, яка метрика і яке значення прийнятне (наприклад, p95 відповіді ендпоінта до 200 мс на типовому запиті). Потім відтворюють проблему в контрольованому середовищі й фіксують базові значення. Далі профілюють увесь сценарій — CPU-профіль, затримку циклу подій, пам'ять, у браузері — таймлайн Performance — і знаходять, де насправді витрачається час. На основі профілю формулюють конкретну гіпотезу (зайвий квадратичний алгоритм, деоптимізація через змішані типи, алокації в гарячому циклі, синхронний JSON.parse великого файлу, layout thrashing) і перевіряють її вузьким експериментом: трасуванням V8, мікробенчмарком, знімком купи. Після цього змінюють одну річ, повторюють вимірювання на тих самих даних і порівнюють з урахуванням шуму. Якщо ціль досягнуто — зупиняються, щоб не ускладнювати код без потреби, і додають бенчмарк або перевірку бюджету в CI, щоб регресія не повернулася. Якщо ні — повертаються до профілю, бо гаряча точка могла зміститися.

47. Один з розв'язків:

   ```js
   function makeHarness() {
     return new Function(
       "fn",
       "input",
       `let sink = 0;
        for (let i = 0; i < 20; i++) sink += fn(input);
        const times = [];
        for (let s = 0; s < 25; s++) {
          const t = performance.now();
          for (let i = 0; i < 20; i++) sink += fn(input);
          times.push((performance.now() - t) / 20);
        }
        times.sort((a, b) => a - b);
        const median = times[12];
        const mad = times.map((x) => Math.abs(x - median)).sort((a, b) => a - b)[12];
        return { median, mad, sink };`,
     );
   }

   function compareFns(variants, input) {
     const entries = Object.entries(variants);
     const expected = JSON.stringify(entries[0][1](input));
     const rows = entries.map(([name, fn]) => {
       if (JSON.stringify(fn(input)) !== expected) throw new Error(`${name} returns a different result`);
       const { median, mad } = makeHarness()(fn, input);
       return { name, median, mad };
     });
     const fastest = Math.min(...rows.map((r) => r.median));
     const best = rows.find((r) => r.median === fastest);
     return rows.map((r) => ({
       name: r.name,
       relative: Number((r.median / fastest).toFixed(1)),
       significant: r === best ? null : r.median - fastest > 3 * (r.mad + best.mad),
     }));
   }

   const input = Array.from({ length: 3000 }, (_, i) => (i * 7919) % 1000);
   const table = compareFns(
     {
       setUnique: (a) => [...new Set(a)].length,
       indexOfUnique: (a) => a.filter((x, i) => a.indexOf(x) === i).length,
       objectUnique: (a) => {
         const seen = {};
         let n = 0;
         for (const x of a) if (!seen[x]) (seen[x] = true), n++;
         return n;
       },
     },
     input,
   );
   const slow = table.find((r) => r.name === "indexOfUnique");
   console.log(table.map((r) => r.name), slow.relative > 5, slow.significant);
   try {
     compareFns({ a: (x) => x.length, b: (x) => x.length + 1 }, input);
   } catch (e) {
     console.log(e.message);
   }
   ```

   Перевірка:

   ```text
   ▶ [ 'setUnique', 'indexOfUnique', 'objectUnique' ] true true
   ▶ b returns a different result
   ```

48. Один з розв'язків:

   ```js
   function profileSections(fn) {
     const root = { name: "root", total: 0, children: [] };
     const stack = [root];
     const span = (name, cb) => {
       const node = { name, total: 0, children: [] };
       stack.at(-1).children.push(node);
       stack.push(node);
       const t = performance.now();
       try {
         return cb();
       } finally {
         node.total = performance.now() - t;
         stack.pop();
       }
     };
     const t0 = performance.now();
     fn(span);
     root.total = performance.now() - t0;
     const all = [];
     const walk = (n) => {
       n.self = n.total - n.children.reduce((s, c) => s + c.total, 0);
       all.push(n);
       n.children.forEach(walk);
     };
     walk(root);
     const hottest = all.filter((n) => n !== root).sort((a, b) => b.self - a.self)[0].name;
     const shape = (n) => ({ name: n.name, children: n.children.map(shape) });
     return { tree: shape(root), hottest };
   }

   const spin = (ms) => {
     const t = performance.now();
     while (performance.now() - t < ms);
   };
   const result = profileSections((span) => {
     span("load", () => {
       span("read", () => spin(5));
       span("parse", () => spin(40));
     });
     span("render", () => spin(10));
   });
   console.log(JSON.stringify(result.tree), result.hottest);
   ```

   Перевірка:

   ```text
   ▶ {"name":"root","children":[{"name":"load","children":[{"name":"read","children":[]},{"name":"parse","children":[]}]},{"name":"render","children":[]}]} parse
   ```

49. Один з розв'язків:

   ```js
   function leakCheck(fn, rounds = 10, threshold = 100_000) {
     for (let i = 0; i < 3; i++) fn();
     gc();
     const ys = [];
     for (let r = 0; r < rounds; r++) {
       fn();
       gc();
       ys.push(process.memoryUsage().heapUsed);
     }
     const n = ys.length;
     const xMean = (n - 1) / 2;
     const yMean = ys.reduce((a, b) => a + b, 0) / n;
     let num = 0;
     let den = 0;
     ys.forEach((y, x) => {
       num += (x - xMean) * (y - yMean);
       den += (x - xMean) ** 2;
     });
     const slope = num / den;
     return { slope: Math.round(slope), verdict: slope > threshold ? "leak" : "stable" };
   }

   const store = [];
   const leaky = () => {
     for (let i = 0; i < 20000; i++) store.push({ i, payload: "x" + i });
   };
   const clean = () => {
     const tmp = [];
     for (let i = 0; i < 20000; i++) tmp.push({ i, payload: "x" + i });
     return tmp.length;
   };
   const a = leakCheck(leaky);
   const b = leakCheck(clean);
   console.log(a.verdict, b.verdict, a.slope > 500_000, store.length);
   ```

   Перевірка:

   ```text
   ▶ leak stable true 260000
   ```

50. Один з розв'язків:

   ```js
   import { execFileSync } from "node:child_process";

   function findDeopts(code) {
     const out = execFileSync("node", ["--trace-deopt", "-e", code], { encoding: "utf8" });
     const seen = new Set();
     const result = [];
     for (const m of out.matchAll(/\[bailout \(kind: (?<kind>[\w-]+), reason: (?<reason>[^)]*)\): begin\. deoptimizing [^<]*<JSFunction (?<fn>[\w$]+)/g)) {
       const key = `${m.groups.fn}|${m.groups.kind}|${m.groups.reason}`;
       if (seen.has(key)) continue;
       seen.add(key);
       result.push({ fn: m.groups.fn, kind: m.groups.kind, reason: m.groups.reason });
     }
     return result;
   }

   const code = `
   function scale(x) { return x * 3; }
   let s = 0;
   for (let i = 0; i < 2e5; i++) s += scale(i);
   for (let i = 0; i < 2e5; i++) s += scale(i + 0.5);
   for (let i = 0; i < 1e3; i++) s += scale("4").length ?? 0;
   `;
   const deopts = findDeopts(code);
   console.log(deopts.length > 0, deopts.every((d) => d.fn === "scale"), deopts.some((d) => /Smi|number|NumberOrOddball/i.test(d.reason)));
   ```

   Перевірка:

   ```text
   ▶ true true true
   ```
