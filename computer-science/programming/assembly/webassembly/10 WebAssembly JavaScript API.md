# WebAssembly JavaScript API

Глобальний об'єкт `WebAssembly` — це міст між JavaScript і модулем. Ця нотатка розбирає весь шлях: завантажити, скомпілювати, з'єднати з імпортами, викликати, поділитися пам'яттю, передати модуль у worker і правильно обробити помилки.

Пов'язані нотатки: [[02 Інструменти і перший модуль|Перший модуль]], [[11 Рядки й структури між JS і Wasm|Рядки й структури]], [[16 Потоки й атомарні операції|Потоки]], [[WebAssembly — зміст]].

---

## 1. Кілька способів зрозуміти API

### Креслення, верстат, виріб

`fetch` приносить креслення (байти). `compile` будує за ним верстат (`Module`). `Instance` — виріб із власним станом. Верстат роблять один раз, виробів — скільки треба.

### Клас і об'єкти

`Module` — клас без стану. `new WebAssembly.Instance(module, imports)` — конструктор з аргументами. `exports` — публічні методи.

### Дошка з роз'ємами

Імпорти — роз'єми, у які треба щось увімкнути, інакше прилад не запуститься. Експорти — роз'єми, до яких можна під'єднатися.

### Ключовий приклад чотирма способами

**counter.wat**

```wat
(module
  (import "env" "onChange" (func $onChange (param i32)))
  (global $value (mut i32) (i32.const 0))
  (func (export "add") (param $step i32) (result i32)
    (global.set $value (i32.add (global.get $value) (local.get $step)))
    (call $onChange (global.get $value))
    (global.get $value)))
```

```js
import { readFile } from 'node:fs/promises';
import { assemble } from './wat.mjs';

const bytes = assemble(await readFile('counter.wat', 'utf8'));
const module = await WebAssembly.compile(bytes);

const create = (label) =>
  new WebAssembly.Instance(module, {
    env: { onChange: (value) => console.log(`${label}: ${value}`) },
  }).exports;

const left = create('left');
const right = create('right');
left.add(5);
left.add(2);
right.add(1);
```

```text
left: 5
left: 7
right: 1
```

1. **Верстат і вироби**: один `module`, два екземпляри.
2. **Клас**: стан у `left` і `right` окремий.
3. **Роз'єми**: кожен екземпляр отримав власну `onChange`.
4. **Ціна**: компіляція одна, другий екземпляр майже безкоштовний.

## 2. Як завантажити

| Спосіб | Коли |
|---|---|
| `instantiateStreaming(fetch(url), imports)` | браузер, типовий випадок |
| `compileStreaming(fetch(url))` | потрібен `Module`, щоб створювати багато екземплярів чи віддати у worker |
| `instantiate(bytes, imports)` | байти вже є: Node.js, тест, вбудований модуль |
| `instantiate(module, imports)` | модуль уже скомпільовано |
| `new WebAssembly.Module(bytes)` | синхронно; у головному потоці браузера V8 дозволяє так лише малі модулі |

**Перша пастка API**: `instantiate` повертає різне. З байтами — `{ module, instance }`, з модулем — одразу `Instance`.

```js
import { assemble } from './wat.mjs';

const bytes = assemble('(module (func (export "f") (result i32) (i32.const 1)))');
const pair = await WebAssembly.instantiate(bytes);
const instance = await WebAssembly.instantiate(pair.module);
console.log(Object.keys(pair), instance instanceof WebAssembly.Instance);
```

```text
[ 'module', 'instance' ] true
```

Надійне завантаження в браузері: потоково, а якщо сервер віддав не той тип — звичайним шляхом:

```js
export const loadModule = async (url, imports) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const type = response.headers.get('content-type') ?? '';
  if (type.startsWith('application/wasm')) {
    return (await WebAssembly.instantiateStreaming(response, imports)).instance;
  }
  return (await WebAssembly.instantiate(await response.arrayBuffer(), imports)).instance;
};
```

Перевірка `response.ok` дає зрозумілу помилку замість `expected magic word`.

**Кеш.** Браузер зберігає не лише файл, а й скомпільований код, якщо модуль завантажено потоково зі звичайним HTTP-кешем. Самому зберігати `Module` в IndexedDB не потрібно.

## 3. Імпорти

Об'єкт імпортів має два рівні: модуль і ім'я. Дозволено п'ять видів:

| Вид | Що передати |
|---|---|
| `func` | будь-яку функцію JavaScript або експорт іншого модуля |
| `memory` | `WebAssembly.Memory` |
| `table` | `WebAssembly.Table` |
| `global` | `WebAssembly.Global`; для незмінної числової — просто число |
| `tag` | `WebAssembly.Tag` |

Зайві імена не заважають. Відсутні або не того виду дають `LinkError`. Функції JavaScript сигнатура не перевіряється: аргументи прийдуть числами, а результат буде перетворено до оголошеного типу.

```js
import { assemble } from './wat.mjs';

const bytes = assemble(`(module
  (import "env" "f" (func $f (param i32 f64) (result i32)))
  (import "env" "base" (global $base i32))
  (func (export "run") (result i32)
    (i32.add (global.get $base) (call $f (i32.const 7) (f64.const 0.5)))))`);

const run = async (f) => {
  const { instance } = await WebAssembly.instantiate(bytes, { env: { f, base: 100 } });
  return instance.exports.run();
};
console.log(await run((a, b) => a * b), await run(() => '20'), await run(() => {}));
```

```text
103 120 100
```

3,5 стало 3, рядок `'20'` — числом, а `undefined` — нулем. Функція, що забула `return`, не дасть помилки.

`this` усередині імпортованої функції — `undefined`. Метод об'єкта треба прив'язати: `log: (n) => logger.log(n)`.

Модулі зв'язують між собою так само: експорти одного стають імпортами іншого. Виклик тоді йде напряму, без JavaScript посередині.

## 4. Експорти

`instance.exports` — заморожений об'єкт без прототипу. Функції в ньому справжні: їх можна передати далі, зберегти в змінній, викликати без об'єкта.

```js
import { load } from './wat.mjs';

const exports = await load('counter.wat', { env: { onChange: () => {} } });
const { add } = exports;
console.log(add(3), add.length, add.name, Object.isFrozen(exports), Object.getPrototypeOf(exports));
```

```text
3 1 1 true null
```

`name` — індекс функції в модулі (0 — це імпорт), `length` — кількість параметрів.

| Напрям | `i32`, `f32`, `f64` | `i64` | `externref` | `funcref` | `v128` |
|---|---|---|---|---|---|
| JS → Wasm | через `Number(…)` | лише `BigInt` або те, що ним стає | будь-що | експортована функція або `null` | `TypeError` |
| Wasm → JS | `Number` | `BigInt` | те саме значення | функція або `null` | `TypeError` |

## 5. Memory, Table, Global

```js
const memory = new WebAssembly.Memory({ initial: 1, maximum: 10 });
const table = new WebAssembly.Table({ element: 'externref', initial: 1 });
const counter = new WebAssembly.Global({ value: 'i64', mutable: true }, 5n);

table.set(0, { id: 1 });
counter.value += 1n;
const before = memory.buffer;
memory.grow(1);
console.log(before.byteLength, memory.buffer.byteLength, table.get(0), counter.value);
```

```text
0 131072 { id: 1 } 6n
```

Коли створювати пам'ять у JavaScript, а коли — в модулі? У модулі простіше: він знає, скільки йому треба. У JavaScript — коли пам'ять ділять кілька модулів або потоків чи потрібне власне обмеження.

`memory.grow` у JavaScript кидає `RangeError`, а не повертає −1, як у Wasm.

## 6. Помилки

```js
import { assemble } from './wat.mjs';

const kinds = { compile: 'CompileError', link: 'LinkError', runtime: 'RuntimeError' };
const stage = (error) =>
  Object.keys(kinds).find((key) => error instanceof WebAssembly[kinds[key]]) ?? 'other';

const attempt = async (action) => {
  try {
    await action();
  } catch (error) {
    console.log(stage(error), '|', error.message);
  }
};

await attempt(() => WebAssembly.instantiate(new Uint8Array(8)));
await attempt(() => WebAssembly.instantiate(assemble('(module (import "a" "b" (global i64)))'), { a: { b: 1 } }));
await attempt(() => WebAssembly.instantiate(assemble('(module (func $f unreachable) (start $f))')));
await attempt(() => WebAssembly.instantiate(assemble('(module (import "a" "b" (func)))'), {}));
```

```text
compile | WebAssembly.instantiate(): expected magic word 00 61 73 6d, found 00 00 00 00 @+0
link | WebAssembly.instantiate(): Import #0 "a" "b": global import must be a number, valid Wasm reference, or WebAssembly.Global object
runtime | unreachable
other | WebAssembly.instantiate(): Import #0 "a": module is not an object or function
```

Функція `start` виконується під час створення екземпляра, тому навіть `instantiate` може кинути `RuntimeError`.

## 7. Модуль у worker-і

Довге обчислення блокує сторінку, тож його виносять у worker. `Module` можна передати через `postMessage`: байти не копіюються й не компілюються вдруге.

```js
import { Worker } from 'node:worker_threads';
import { assemble } from './wat.mjs';

const module = await WebAssembly.compile(assemble(`(module
  (func (export "sum") (param $n i32) (result i64) (local $i i64) (local $s i64)
    (loop $next
      (local.set $s (i64.add (local.get $s) (local.get $i)))
      (local.set $i (i64.add (local.get $i) (i64.const 1)))
      (br_if $next (i64.le_u (local.get $i) (i64.extend_i32_u (local.get $n)))))
    (local.get $s)))`));

const source = `
  const { parentPort } = require('node:worker_threads');
  parentPort.once('message', ({ module, n }) => {
    const { sum } = new WebAssembly.Instance(module).exports;
    parentPort.postMessage(sum(n));
  });
`;

const worker = new Worker(source, { eval: true });
const result = new Promise((resolve) => worker.once('message', resolve));
worker.postMessage({ module, n: 10_000_000 });
console.log(await result);
await worker.terminate();
```

```text
50000005000000n
```

У браузері те саме: `new Worker(url, { type: 'module' })` і `worker.postMessage(module)`. Великі буфери передавайте списком передачі: `postMessage(data, [data.buffer])`, щоб не копіювати. Пам'ять самого модуля передати так не можна: `memory.buffer` не від'єднується на вимогу JavaScript.

## 8. Модулі ES

Пропозиція ESM Integration дозволяє імпортувати `.wasm`, як звичайний модуль:

```js
import { add } from './add.wasm';
```

Імпорти `.wasm` рушій шукає як модулі: `(import "./env.js" "log" …)`. Є й варіант `import source module from './add.wasm'`, який дає `WebAssembly.Module` без створення екземпляра. Станом на кінець 2026 року пропозиція на третій фазі, тож у браузері для неї поки потрібен збирач. Vite дає це як `./add.wasm?init`, а `?url` повертає адресу файлу.

## 9. Вбудовані рядкові функції

Модулям, що працюють із рядками JavaScript, доводилося імпортувати обгортки над `length` чи `charCodeAt`. Тепер рушій може надати їх сам і вбудувати в машинний код:

```js
import { assemble } from './wat.mjs';

const bytes = assemble(`(module
  (import "wasm:js-string" "length" (func $length (param externref) (result i32)))
  (import "wasm:js-string" "charCodeAt" (func $at (param externref i32) (result i32)))
  (func (export "count") (param $s externref) (param $code i32) (result i32) (local $i i32) (local $n i32)
    (block $done
      (loop $next
        (br_if $done (i32.ge_u (local.get $i) (call $length (local.get $s))))
        (local.set $n
          (i32.add (local.get $n)
            (i32.eq (call $at (local.get $s) (local.get $i)) (local.get $code))))
        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br $next)))
    (local.get $n)))`);

const { instance } = await WebAssembly.instantiate(bytes, {}, { builtins: ['js-string'] });
console.log(instance.exports.count('banana', 'a'.charCodeAt(0)));
```

```text
3
```

Рядок не копіюється в лінійну пам'ять. Найбільше це дає мовам зі збирачем сміття: їхній рядок — це справжній рядок JavaScript.

## 10. Типові помилки в розумінні

| Думка | Як насправді |
|---|---|
| «`instantiate` завжди повертає `{ module, instance }`» | для готового `Module` — лише екземпляр |
| «Імпорт перевіряє сигнатуру функції JS» | ні; значення просто перетворюються |
| «`async`-функцію можна імпортувати як звичайну» | модуль отримає проміс, перетворений на число, тобто 0; потрібен JSPI ([[17 Винятки, хвостові виклики і JSPI\|про нього]]) |
| «`exports` можна доповнити своїми функціями» | об'єкт заморожений |
| «Виклик Wasm дорогий» | кілька наносекунд; дорого коштує копіювання й кодування даних |
| «Треба кешувати модуль в IndexedDB» | потокове завантаження вже користується кешем браузера |

## 11. Шпаргалка

| Потрібно | Код |
|---|---|
| завантажити | `await WebAssembly.instantiateStreaming(fetch(url), imports)` |
| перевірити байти | `WebAssembly.validate(bytes)` |
| список імпортів | `WebAssembly.Module.imports(module)` |
| спільна пам'ять | `new WebAssembly.Memory({ initial, maximum })` |
| стан на запит | `new WebAssembly.Instance(module, imports)` |
| відправити у worker | `worker.postMessage(module)` |
| чи є розширення | `WebAssembly.validate(` мінімальний модуль із ним `)` |

## Задачі для закріплення

### Рівень 1. Поняття

**1.** Чим `compile` відрізняється від `instantiate`?

**2.** Що повертає `WebAssembly.instantiate(bytes)`?

**3.** Що повертає `WebAssembly.instantiate(module)`?

**4.** Які п'ять видів імпортів існують?

**5.** Коли виникає `LinkError`?

**6.** Навіщо `Module` окремо від екземпляра?

**7.** Який тип вмісту потрібен для потокових функцій?

**8.** Що робить `WebAssembly.validate`?

**9.** Чому дорівнює `name` експортованої функції?

**10.** Що таке `builtins: ['js-string']`?

### Рівень 2. Передбачте

**11.** Дві форми результату.

```js
import { assemble } from './wat.mjs';
const bytes = assemble('(module)');
const a = await WebAssembly.instantiate(bytes);
const b = await WebAssembly.instantiate(a.module);
console.log('instance' in a, 'instance' in b, 'exports' in b);
```

**12.** Стан екземплярів.

```js
import { assemble } from './wat.mjs';
const module = new WebAssembly.Module(assemble('(module (global (export "g") (mut i32) (i32.const 1)))'));
const a = new WebAssembly.Instance(module).exports;
const b = new WebAssembly.Instance(module).exports;
a.g.value = 50;
console.log(a.g.value, b.g.value);
```

**13.** Імпорт повертає не число.

```js
import { assemble } from './wat.mjs';
const bytes = assemble('(module (import "e" "f" (func $f (result i32))) (func (export "g") (result i32) (call $f)))');
for (const f of [() => 3.99, () => '0x10', () => null, () => ({}), async () => 5]) {
  const { instance } = await WebAssembly.instantiate(bytes, { e: { f } });
  console.log(instance.exports.g());
}
```

**14.** Імпорт повертає `BigInt` для `i32`.

```js
import { assemble } from './wat.mjs';
const bytes = assemble('(module (import "e" "f" (func $f (result i32))) (func (export "g") (result i32) (call $f)))');
const { instance } = await WebAssembly.instantiate(bytes, { e: { f: () => 5n } });
instance.exports.g();
```

**15.** Кілька результатів.

```js
import { assemble } from './wat.mjs';
const bytes = assemble('(module (import "e" "f" (func $f (result i32 i32))) (func (export "g") (result i32) (i32.sub (call $f))))');
const { instance } = await WebAssembly.instantiate(bytes, { e: { f: () => [10, 4] } });
console.log(instance.exports.g());
```

**16.** Зв'язок двох модулів.

```js
import { assemble } from './wat.mjs';
const one = (await WebAssembly.instantiate(assemble('(module (func (export "inc") (param i32) (result i32) (i32.add (local.get 0) (i32.const 1))))'))).instance.exports;
const two = (await WebAssembly.instantiate(assemble('(module (import "one" "inc" (func $inc (param i32) (result i32))) (func (export "inc2") (param i32) (result i32) (call $inc (call $inc (local.get 0)))))'), { one })).instance.exports;
console.log(two.inc2(5));
```

**17.** Імпорт із неправильною сигнатурою від іншого модуля.

```js
import { assemble } from './wat.mjs';
const one = (await WebAssembly.instantiate(assemble('(module (func (export "f") (param i64)))'))).instance.exports;
await WebAssembly.instantiate(assemble('(module (import "one" "f" (func (param i32))))'), { one });
```

**18.** Спільна пам'ять двох екземплярів.

```js
import { assemble } from './wat.mjs';
const memory = new WebAssembly.Memory({ initial: 1 });
const module = new WebAssembly.Module(assemble(`(module (import "e" "memory" (memory 1))
  (func (export "set") (param i32) (i32.store (i32.const 0) (local.get 0)))
  (func (export "get") (result i32) (i32.load (i32.const 0))))`));
const a = new WebAssembly.Instance(module, { e: { memory } }).exports;
const b = new WebAssembly.Instance(module, { e: { memory } }).exports;
a.set(77);
console.log(b.get(), new Int32Array(memory.buffer)[0]);
```

**19.** Замала імпортована пам'ять.

```js
import { assemble } from './wat.mjs';
await WebAssembly.instantiate(assemble('(module (import "e" "m" (memory 2)))'), { e: { m: new WebAssembly.Memory({ initial: 1 }) } });
```

**20.** Зміна об'єкта експортів.

```js
import { assemble } from './wat.mjs';
const { instance } = await WebAssembly.instantiate(assemble('(module (func (export "f")))'));
instance.exports.g = () => 1;
```

### Рівень 3. Діагноз

**21.** `TypeError: WebAssembly.instantiate(): Import #0 "env": module is not an object or function`.

**22.** `const { instance } = await WebAssembly.instantiate(module)` дає `undefined`.

**23.** Імпортований `logger.log` кидає `Cannot read properties of undefined`.

**24.** Сторінка завмирає на дві секунди під час першого виклику.

**25.** На робочому сервері `instantiateStreaming` падає, а локально працює.

**26.** Після розгортання частина користувачів бачить `LinkError`.

**27.** `RangeError: WebAssembly.Compile is disallowed on the main thread, if the buffer size is larger than 8MB`.

**28.** `CompileError: … violates the following Content Security policy directive`.

**29.** Модуль викликає імпорт `readFile`, а отримує 0.

**30.** `memory.buffer` передали списком передачі у worker і отримали `DataCloneError`.

### Рівень 4. Напишіть

**31.** Перевірку, чи підтримує рушій SIMD.

**32.** Завантаження одного з двох файлів залежно від підтримки SIMD.

**33.** Обгортку, що завантажує модуль лише раз, навіть якщо її викликали кілька разів одночасно.

**34.** Імпорти-заглушки для будь-якого модуля, щоб його можна було запустити в тесті.

**35.** Функцію, що перевіряє аргументи перед викликом `resize(width, height)`.

**36.** Вимір часу 100 000 викликів порожньої функції Wasm.

**37.** Пам'ять 1 МіБ із можливістю зрости до 16 МіБ.

**38.** Глобальну змінну `f64`, яку змінює JavaScript, а читає модуль.

**39.** Пул із чотирьох worker-ів зі спільним модулем (опишіть кроки).

**40.** Завантаження модуля в Node.js із файлу поруч зі скриптом.

### Рівень 5. Поясніть

**41.** Чому потокове завантаження краще за `arrayBuffer()`?

**42.** Чому сигнатуру імпортованої функції JS не перевіряють?

**43.** Чому `i64` не приймає `Number`?

**44.** Чому об'єкт експортів заморожений?

**45.** Екземпляр на кожен запит чи один на всіх?

**46.** Чому передати `Module` у worker дешевше, ніж байти?

**47.** Коли функцію треба імпортувати, а коли повернути дані й обробити їх у JavaScript?

**48.** Чому не варто показувати користувачеві `error.message` рушія?

**49.** Навіщо перевіряти розширення через `validate`, а не за версією браузера?

**50.** Чому рядкові вбудовані функції швидші за імпорт `(s) => s.length`?

### Відповіді

1. Перша лише створює `Module`; друга ще й з'єднує його з імпортами та створює екземпляр.
2. Проміс об'єкта `{ module, instance }`.
3. Проміс самого `Instance`.
4. Функція, пам'ять, таблиця, глобальна змінна, мітка винятку.
5. Під час створення екземпляра, якщо імпорт відсутній або не того виду чи типу.
6. Компілюють один раз, а створюють багато екземплярів і передають модуль у worker-и.
7. `application/wasm`.
8. Повертає `true` або `false`: чи коректний модуль для цього рушія. Помилку не кидає.
9. Рядку з її індексом у модулі.
10. Прохання до рушія самому надати швидкі функції для роботи з рядками JavaScript.
11. `true false true`
12. `50 1`
13.

   ```text
   3
   16
   0
   0
   0
   ```

   Проміс, як і об'єкт, стає `NaN`, а той — нулем.
14. `TypeError: Cannot convert a BigInt value to a number`. `BigInt` не перетворюється на `Number` неявно.
15. `6`. Імпорт із кількома результатами повертає масив або інший ітерований об'єкт.
16. `7`
17. `LinkError: WebAssembly.instantiate(): Import #0 "one" "f": imported function does not match the expected type`. Функція Wasm має сигнатуру, і її звіряють; функцію JavaScript — ні.
18. `77 77`
19. `LinkError: WebAssembly.instantiate(): Import #0 "e" "m": memory import has 1 pages which is smaller than the declared initial of 2`
20. `TypeError: Cannot add property g, object is not extensible`. Об'єкт заморожений, а модулі ES завжди в суворому режимі.
21. У переданому об'єкті немає ключа `env`: імпорти передали без першого рівня.
22. Для готового модуля результат — сам екземпляр.
23. Функція втратила `this`. Передати `(n) => logger.log(n)`.
24. Обчислення йде в головному потоці. Винести у worker.
25. Сервер не віддає `application/wasm`. Додати тип або запасний шлях через `arrayBuffer`.
26. Нова JS-обгортка отримала старий `.wasm` з кешу, або навпаки. Додати хеш у назву файлу.
27. Синхронний `new WebAssembly.Module` для великого файлу. Використати `compileStreaming`.
28. Політика забороняє компіляцію. Додати `'wasm-unsafe-eval'` до `script-src`.
29. Функція асинхронна й повертає проміс. Прочитати файл заздалегідь або застосувати JSPI.
30. Буфер пам'яті Wasm не можна від'єднати. Скопіювати потрібну ділянку через `slice` або взяти спільну пам'ять.
31. Валідувати найменший модуль, який використовує одну інструкцію розширення.

   ```js
   const simd = new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, 1, 5, 1, 0x60, 0, 1, 0x7b, 3, 2, 1, 0,
     10, 10, 1, 8, 0, 0x41, 0, 0xfd, 0x0f, 0xfd, 0x62, 0x0b]);
   console.log(WebAssembly.validate(simd));
   ```
32. `const url = WebAssembly.validate(simdProbe) ? '/app.simd.wasm' : '/app.wasm';`, далі звичайне `instantiateStreaming(fetch(url), imports)`.
33. Кешувати проміс, а не результат: `let ready; export const getModule = () => (ready ??= WebAssembly.compileStreaming(fetch('/app.wasm')));`. Після помилки проміс треба скинути.
34.

   ```js
   import { assemble } from './wat.mjs';

   const stubImports = (module, calls) => {
     const result = {};
     for (const { module: from, name, kind } of WebAssembly.Module.imports(module)) {
       if (kind !== 'function') continue;
       result[from] ??= {};
       result[from][name] = (...args) => {
         calls.push([name, ...args]);
         return 0;
       };
     }
     return result;
   };

   const module = new WebAssembly.Module(assemble(`(module
     (import "env" "log" (func $log (param i32)))
     (func (export "run") (call $log (i32.const 3)) (call $log (i32.const 4))))`));
   const calls = [];
   new WebAssembly.Instance(module, stubImports(module, calls)).exports.run();
   console.log(calls);
   ```
35.

   ```js
   export const createResize = (exports) => (width, height) => {
     for (const value of [width, height]) {
       if (!Number.isInteger(value) || value <= 0 || value > 16_384) throw new RangeError(`bad size: ${value}`);
     }
     return exports.resize(width, height);
   };
   ```
36. `const start = performance.now(); for (let i = 0; i < 1e5; i++) f(); console.log(performance.now() - start);` Перший мільйон викликів прогріває код, тому міряють після розігріву.
37. `new WebAssembly.Memory({ initial: 16, maximum: 256 })`: 1 МіБ — це 16 сторінок.
38. `const volume = new WebAssembly.Global({ value: 'f64', mutable: true }, 0.5)`; у модулі `(import "env" "volume" (global (mut f64)))`. Далі `volume.value = 0.8`.
39. Скомпілювати модуль один раз, створити чотири worker-и, надіслати кожному `module` через `postMessage`, у worker-і створити екземпляр, задачі роздавати вільним і чекати на відповіді з номером задачі.
40. `const bytes = await readFile(new URL('./app.wasm', import.meta.url)); const { instance } = await WebAssembly.instantiate(bytes, imports);`
41. Компіляція йде паралельно із завантаженням, байти не треба тримати окремою копією, а браузер може зберегти скомпільований код.
42. Функція JavaScript не має типів параметрів. Перевірити можна лише те, що це функція.
43. Число понад 2⁵³ втратило б біти непомітно. `TypeError` змушує вирішити це явно.
44. Рушій покладається на те, що експорт — саме та функція, і може викликати її напряму.
45. Окремий екземпляр дає чистий стан та ізоляцію між користувачами. Спільний дешевший у пам'яті, але стан і помилки стають спільними.
46. Скомпільований код незмінний, тож рушій ділить його між потоками замість копіювання й нової компіляції.
47. Імпорт — коли потрібна дія посеред обчислення. Якщо можна зібрати результати й повернути один раз, це менше переходів і простіший стан.
48. Тексти не стандартизовані: в Chrome, Firefox і Safari вони різні. Покладатися слід на клас помилки.
49. Перевірка дає пряму відповідь про цей рушій і цю збірку, зокрема з прапорцями та вбудованими переглядачами.
50. Рушій знає їхню поведінку й вставляє машинний код на місці виклику, без переходу в JavaScript.
