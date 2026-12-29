# WASI

WebAssembly сам не вміє навіть надрукувати рядок. WASI — стандартний набір інтерфейсів до системи: файли, годинник, випадкові числа, мережа. Ця нотатка пояснює, чим він відрізняється від POSIX, як програма отримує лише видані їй права, як читати виклики WASI на рівні байтів і чим різняться версії 0.1, 0.2 та 0.3.

Пов'язані нотатки: [[12 C і C++ у Wasm|WASI SDK]], [[09 Валідація, пастки й безпека|Безпека]], [[20 Компонентна модель|Компонентна модель]], [[WebAssembly — зміст]].

---

## 1. Кілька способів зрозуміти WASI

### Розетка за стандартом

Прилад не знає, яка електростанція дає струм. WASI — форма розетки: програма однакова, а вставити її можна у Wasmtime, Node.js чи хмарний сервіс.

### Гість із ключами

У POSIX програма — мешканець, якому відчинені всі ваші кімнати. У WASI — гість: має ключі лише від виданих кімнат, а про інші навіть не може запитати.

### Список покупок

Імпорти модуля — перелік усього, що йому потрібно від системи. Прочитавши його, ви знаєте межі програми до запуску.

### Ключовий приклад чотирма способами

**lines.c**

```c
#include <errno.h>
#include <stdio.h>
#include <string.h>

int main(int argc, char **argv) {
  if (argc < 2) return 2;
  FILE *file = fopen(argv[1], "r");
  if (!file) {
    printf("%s: %s\n", argv[1], strerror(errno));
    return 1;
  }
  int count = 0;
  for (int c; (c = fgetc(file)) != EOF;) count += c == '\n';
  fclose(file);
  printf("%d lines\n", count);
  return 0;
}
```

```bash
mkdir -p data
printf 'one\ntwo\n' > data/list.txt
wasm32-wasip1-clang -O2 lines.c -o lines.wasm
```

**wasi.mjs**

```js
import { readFile } from 'node:fs/promises';
import { WASI } from 'node:wasi';

export const run = async (file, args = [], options = {}) => {
  const wasi = new WASI({ version: 'preview1', args: [file, ...args], ...options });
  const module = await WebAssembly.compile(await readFile(file));
  const instance = await WebAssembly.instantiate(module, wasi.getImportObject());
  return wasi.start(instance);
};
```

```js
import { run } from './wasi.mjs';

const preopens = { '/data': './data' };
console.log(await run('lines.wasm', ['/data/list.txt'], { preopens }));
console.log(await run('lines.wasm', ['/etc/passwd'], { preopens }));
console.log(await run('lines.wasm', ['/data/../lines.c'], { preopens }));
```

```text
2 lines
0
/etc/passwd: No such file or directory
1
/data/../lines.c: Capabilities insufficient
1
```

1. **Розетка**: звичайна програма на C, жодного слова про JavaScript.
2. **Ключі**: видано теку `/data`; `/etc` для програми не існує, а вийти через `..` не можна.
3. **Список**: серед імпортів — `path_open`, `fd_read`, `fd_write`, але немає жодного `socket`.
4. **Процес**: `start` повернув код завершення, як звичайна команда.

## 2. Права замість користувача

У звичайній системі програма діє від імені користувача: може все, що може він. Текстовий редактор здатен прочитати ключі SSH — просто не робить цього.

WASI використовує **права-об'єкти** (capabilities). Глобальної функції «відкрий будь-який шлях» немає. Є «відкрий шлях **відносно цієї теки**», а теки видає той, хто запускає програму. Не видали — звернутися нема до чого.

```bash
wasmtime run --dir ./data::/data --env LANG=uk lines.wasm /data/list.txt
```

Без `--dir` файлів немає, без `--env` — змінних середовища. Мережу теж дозволяють окремо.

Це захищає від шкідливих залежностей: бібліотека обробки зображень не відправить файл у мережу, якщо весь компонент не має мережі. Але дані, до яких доступ є, програма може зіпсувати.

Модуль `node:wasi` у Node.js, за словами власної документації, **не дає повної ізоляції** файлової системи. Для недовіреного коду беруть Wasmtime або окремий процес з обмеженнями.

## 3. WASI 0.1 на рівні байтів

Перша версія — близько 45 функцій у модулі `wasi_snapshot_preview1`. Аргументи — числа та адреси, результат — код помилки, де 0 — успіх.

**hello.wat**

```wat
(module
  (import "wasi_snapshot_preview1" "fd_write"
    (func $fd_write (param $fd i32) (param $iovs i32) (param $count i32) (param $written i32) (result i32)))
  (memory (export "memory") 1)
  (data (i32.const 16) "Hello from WAT\n")
  (func (export "_start")
    (i32.store (i32.const 0) (i32.const 16))
    (i32.store (i32.const 4) (i32.const 15))
    (drop (call $fd_write (i32.const 1) (i32.const 0) (i32.const 1) (i32.const 8)))))
```

```bash
npx wat2wasm hello.wat -o hello.wasm
```

```js
import { run } from './wasi.mjs';

await run('hello.wasm');
```

```text
Hello from WAT
```

За адресою 0 лежить структура `iovec`: адреса буфера й довжина. Дескриптор 1 — стандартний вивід. Кількість записаних байтів з'явиться за адресою 8. Це та сама модель, що й `writev` у POSIX.

| Група | Функції |
|---|---|
| аргументи й середовище | `args_get`, `args_sizes_get`, `environ_get` |
| файли | `path_open`, `fd_read`, `fd_write`, `fd_seek`, `fd_close`, `fd_readdir` |
| видані теки | `fd_prestat_get`, `fd_prestat_dir_name` |
| час і випадковість | `clock_time_get`, `random_get` |
| процес | `proc_exit`, `poll_oneoff`, `sched_yield` |

Мережі майже немає: лише приймання на вже відкритому сокеті. Процесів і потоків немає зовсім.

## 4. Заглушка для браузера

Якщо бібліотеці потрібні лише друк, час і випадкові числа, достатньо кількох функцій:

**mini-wasi.mjs**

```js
export const createMiniWasi = (print) => {
  let memory;
  const view = () => new DataView(memory.buffer);
  const decoder = new TextDecoder();
  const known = {
    fd_write(fd, iovs, count, written) {
      let total = 0;
      let text = '';
      for (let i = 0; i < count; i++) {
        const ptr = view().getUint32(iovs + i * 8, true);
        const length = view().getUint32(iovs + i * 8 + 4, true);
        text += decoder.decode(new Uint8Array(memory.buffer, ptr, length), { stream: true });
        total += length;
      }
      view().setUint32(written, total, true);
      print(text);
      return 0;
    },
    clock_time_get(id, precision, out) {
      view().setBigUint64(out, BigInt(Math.round(Date.now() * 1e6)), true);
      return 0;
    },
    random_get(ptr, length) {
      crypto.getRandomValues(new Uint8Array(memory.buffer, ptr, length));
      return 0;
    },
    proc_exit(code) {
      throw new Error(`exit ${code}`);
    },
  };
  const notSupported = () => 52;
  return {
    attach: (exports) => { memory = exports.memory; },
    wasi_snapshot_preview1: new Proxy(known, { get: (all, name) => all[name] ?? notSupported }),
  };
};
```

```js
import { load } from './wat.mjs';
import { createMiniWasi } from './mini-wasi.mjs';

const lines = [];
const wasi = createMiniWasi((text) => lines.push(text));
const exports = await load('hello.wat', { wasi_snapshot_preview1: wasi.wasi_snapshot_preview1 });
wasi.attach(exports);
exports._start();
console.log(lines);
```

```text
[ 'Hello from WAT\n' ]
```

Код 52 — `ENOSYS`, «не підтримується»: програма дізнається про невдачу звичайним способом. Для повноцінної віртуальної файлової системи є готові пакети, наприклад `@bjorn3/browser_wasi_shim`.

## 5. Команда і реактор

| | Команда | Реактор |
|---|---|---|
| Експорт | `_start` | `_initialize` і ваші функції |
| Запуск у Node.js | `wasi.start(instance)` | `wasi.initialize(instance)` |
| Скільки викликів | один | багато |
| Схоже на | програму | бібліотеку |

Після завершення команди екземпляр викидають: `proc_exit` міг перервати її будь-де.

## 6. WASI 0.2: інтерфейси замість дескрипторів

Версія 0.1 описана числами й адресами, тож зручна лише для C. Версія 0.2 (січень 2024) побудована на [[20 Компонентна модель|компонентній моделі]] й описана мовою WIT:

```text
package wasi:random@0.2.12;

interface random {
  get-random-bytes: func(len: u64) -> list<u8>;
  get-random-u64: func() -> u64;
}
```

| Набір | Що дає |
|---|---|
| `wasi:cli` | аргументи, середовище, стандартні потоки, код завершення |
| `wasi:filesystem` | файли відносно виданих тек |
| `wasi:sockets` | TCP, UDP, імена вузлів |
| `wasi:http` | клієнт і сервер HTTP |
| `wasi:clocks`, `wasi:random`, `wasi:io` | час, випадковість, потоки й очікування |

**Світ** (`world`) перелічує, що компонент імпортує й експортує. `wasi:cli/command` — звичайна програма. `wasi:http/proxy` — обробник запитів: такий компонент не має файлів узагалі, бо їх немає у світі.

```bash
wasm32-wasip2-clang -O2 lines.c -o lines.component.wasm
strings -n 8 lines.component.wasm | grep -oE 'wasi:[a-z-]+/[a-z-]+@[0-9.]+' | sort -u | head -6
```

```text
wasi:cli/environment@0.2.12
wasi:cli/exit@0.2.12
wasi:cli/run@0.2.12
wasi:cli/stderr@0.2.12
wasi:cli/stdin@0.2.12
wasi:cli/stdout@0.2.12
```

Той самий файл `lines.c`, інша ціль — і замість функцій із числами компонент імпортує названі інтерфейси.

## 7. WASI 0.3: асинхронність

У 0.2 очікування робили через `pollable`: два компоненти, з'єднані між собою, не могли чекати разом. Версія 0.3 (червень 2026) додає до самої компонентної моделі `async`-функції, типи `future<T>` та `stream<T>`.

```text
interface handler {
  handle: async func(request: request) -> result<response, error-code>;
}
```

Чекає не компонент, а рантайм: він відкладає завдання й виконує інше. Синхронний компонент може викликати асинхронний і навпаки — мова програмування вирішує, як показати це у коді: `await` у Rust, звичайний виклик у Go.

| Версія | Основа | Стан |
|---|---|---|
| 0.1 (preview1) | функції з числами | застигла, підтримується всюди |
| 0.2 | компоненти, WIT | стабільна |
| 0.3 | те саме з `async` | нова, рантайми та мови підтягуються |
| 1.0 | — | ще не вийшла |

Адаптер перетворює модуль 0.1 на компонент 0.2, тож старі програми не треба переписувати.

## 8. Де це застосовують

- **Хмара й край мережі**: екземпляр стартує за частки мілісекунди, тож його створюють на кожен запит (Fastly Compute, Spin).
- **Плагіни**: редактори, бази даних і проксі (Envoy) виконують чужий код із відомими межами.
- **Командні утиліти**: один файл для всіх платформ.
- **Контейнери**: `containerd` запускає Wasm поруч зі звичайними образами.

Поки що незручно: готові програми, яким потрібні процеси, сигнали, повний набір POSIX або зрілі бібліотеки з потоками.

## 9. Типові помилки в розумінні

| Думка | Як насправді |
|---|---|
| «WASI — частина браузера» | браузери його не реалізують, потрібна заглушка |
| «WASI — це POSIX» | схожі назви в 0.1, але права інші; 0.2 має власні інтерфейси |
| «Файл не відкрився — отже, його немає» | можливо, теку не видано |
| «Компонент 0.2 запуститься через `WebAssembly.instantiate`» | це інший формат, потрібен `jco` або Wasmtime |
| «WASI сам усе захищає» | захищає рантайм; `node:wasi` повної ізоляції не обіцяє |
| «Після `proc_exit` можна викликати інші експорти» | стан не визначено, екземпляр треба викинути |

## 10. Шпаргалка

| Потрібно | Команда або код |
|---|---|
| зібрати програму | `wasm32-wasip1-clang a.c -o a.wasm` |
| зібрати компонент | `wasm32-wasip2-clang a.c -o a.wasm` |
| видати теку | `wasmtime run --dir ./data::/data a.wasm` |
| змінна середовища | `--env NAME=value` |
| сервер HTTP | `wasmtime serve app.wasm` |
| Node.js | `new WASI({ version: 'preview1', args, env, preopens })` |
| подивитися потреби | `npx wasm-objdump -x -j Import a.wasm` |

## Задачі для закріплення

### Рівень 1. Поняття

**1.** Навіщо потрібен WASI?

**2.** Що таке право-об'єкт (capability)?

**3.** Що таке preopen?

**4.** Що повертають функції WASI 0.1?

**5.** Що таке `iovec`?

**6.** Як називається модуль імпортів WASI 0.1?

**7.** Чим WASI 0.2 відрізняється основою від 0.1?

**8.** Що додає 0.3?

**9.** Що таке світ?

**10.** Чи реалізують WASI браузери?

### Рівень 2. Передбачте

**11.** Програма `lines.wasm` запущена без `preopens` з аргументом `/data/list.txt`. Що вона надрукує?

**12.** `preopens: { '/input': './data' }`. Який шлях відкриє файл `./data/list.txt`?

**13.** Що поверне `wasi.start(instance)`, якщо `main` закінчився `return 3`?

**14.** У `hello.wat` довжину 15 замінили на 5. Що надрукується?

**15.** Перший аргумент `fd_write` замінили з 1 на 2.

**16.** Що станеться з `fd_write` на дескриптор 99?

**17.** Чи створить `wasm32-wasip2-clang` файл, який прийме `WebAssembly.compile`?

**18.** Два екземпляри отримали одну теку. Чи побачить другий файл, який записав перший?

**19.** Програма читає `getenv("HOME")` у Node.js із `new WASI({ version: 'preview1' })`.

**20.** Реактор викликали через `wasi.start`.

### Рівень 3. Діагноз

**21.** `TypeError [ERR_INVALID_ARG_TYPE]: The "options.version" property must be of type string`.

**22.** `LinkError: … module="wasi_snapshot_preview1" … module is not an object or function`.

**23.** `Capabilities insufficient` для шляху з `..`.

**24.** У Wasmtime: `failed to find a pre-opened file descriptor through which "a.txt" could be opened`.

**25.** У браузері перший же `printf` падає: `Cannot read properties of undefined (reading 'buffer')`.

**26.** Програма в хмарі працює, але час завжди однаковий протягом запиту.

**27.** `unknown import: wasi:http/types@0.2.x has not been defined`.

**28.** Програма на 0.1 не може відкрити з'єднання з базою даних.

**29.** Вивід з'являється лише наприкінці.

**30.** Другий виклик `wasi.start` з тим самим об'єктом дає помилку.

### Рівень 4. Напишіть

**31.** Модуль, що завершується кодом 7 через `proc_exit`.

**32.** Функцію WAT, що повертає випадкове 32-бітне число через `random_get`.

**33.** Програму на C, що друкує аргументи по одному в рядку.

**34.** Запуск у Node.js з аргументом, змінною `MODE=test` і текою `./out` як `/out`.

**35.** Ту саму команду для Wasmtime.

**36.** Команду, що показує, які функції системи потрібні модулю 0.1.

**37.** Опис WIT світу, який імпортує лише випадкові числа й експортує `roll: func() -> u32`.

**38.** Заглушку `args_sizes_get` для програми без аргументів.

**39.** Реалізацію `clock_time_get` зі сталим часом для тестів.

**40.** План запуску чужого плагіна з обмеженнями.

### Рівень 5. Поясніть

**41.** Чому права-об'єкти безпечніші за список заборон?

**42.** Чому WASI не повторив увесь POSIX?

**43.** Чому `node:wasi` не годиться для недовіреного коду?

**44.** Чому 0.2 зручніша для мов, відмінних від C?

**45.** Чому обробник HTTP без доступу до файлів — перевага?

**46.** Чому Wasm стартує швидше за контейнер?

**47.** Чому `fd_write` приймає масив буферів, а не один?

**48.** Коли краще написати власні імпорти замість WASI?

**49.** Чому асинхронність перенесли в компонентну модель?

**50.** Чи замінить WASI Docker?

### Відповіді

1. Дати програмам Wasm однаковий доступ до системи в різних рантаймах.
2. Значення, володіння яким і є дозволом: дескриптор теки, сокет. Без нього звернутися до ресурсу неможливо.
3. Тека, яку хост відкрив і передав програмі до старту.
4. Код помилки; 0 — успіх. Дані записуються за переданими адресами.
5. Пара «адреса буфера, довжина», що описує шматок даних для читання чи запису.
6. `wasi_snapshot_preview1`.
7. Описаний мовою WIT і працює з компонентами, а не з числами й адресами.
8. Асинхронні функції, `future` і `stream` на рівні компонентної моделі.
9. Опис усіх імпортів та експортів компонента.
10. Ні; функції дають на JavaScript.
11. `/data/list.txt: No such file or directory`: жодної теки не видано, тож шлях ні до чого прив'язати.
12. `/input/list.txt`: ліворуч — назва для програми, праворуч — справжня тека.
13. 3 — код завершення.
14. `Hello` без переведення рядка.
15. Текст піде у стандартний потік помилок.
16. Повернеться код помилки `EBADF`; пастки не буде, і без перевірки програма цього не помітить.
17. Ні: компонент має інший заголовок версії, `0d 00 01 00`.
18. Так: файл спільний, на відміну від пам'яті екземплярів.
19. Отримає `NULL`: середовище не передано.
20. Виняток: у нього немає експорту `_start`; потрібен `wasi.initialize`.
21. Не вказано версію. Додати `version: 'preview1'`.
22. Не передано об'єкт імпортів. Використати `wasi.getImportObject()` або заглушку.
23. Програма намагається вийти за межі виданої теки. Видати потрібну теку окремо або виправити шлях.
24. Немає `--dir`. Додати `--dir .`.
25. Заглушці не передали `memory` екземпляра до виклику.
26. Рантайм навмисно зупиняє годинник під час виконання: захист від вимірювання побічних каналів.
27. Рантайм запущено без підтримки HTTP. Для Wasmtime — `wasmtime serve` або `-S http`.
28. У 0.1 немає вихідних сокетів. Перейти на 0.2 або дати функцію хоста.
29. Бібліотека C буферизує вивід, якщо це не термінал. Викликати `fflush` або `setvbuf`.
30. Один об'єкт `WASI` — один запуск. Створити новий об'єкт і новий екземпляр.
31.

   ```js
   import { WASI } from 'node:wasi';
   import { assemble } from './wat.mjs';

   const bytes = assemble(`(module
     (import "wasi_snapshot_preview1" "proc_exit" (func $exit (param i32)))
     (memory (export "memory") 1)
     (func (export "_start") (call $exit (i32.const 7))))`);
   const wasi = new WASI({ version: 'preview1' });
   const { instance } = await WebAssembly.instantiate(bytes, wasi.getImportObject());
   console.log(wasi.start(instance));
   ```
32.

   ```js
   import { WASI } from 'node:wasi';
   import { assemble } from './wat.mjs';

   const bytes = assemble(`(module
     (import "wasi_snapshot_preview1" "random_get" (func $random (param i32 i32) (result i32)))
     (memory (export "memory") 1)
     (func (export "_initialize"))
     (func (export "next") (result i32)
       (if (call $random (i32.const 0) (i32.const 4)) (then (unreachable)))
       (i32.load (i32.const 0))))`);
   const wasi = new WASI({ version: 'preview1' });
   const { instance } = await WebAssembly.instantiate(bytes, wasi.getImportObject());
   wasi.initialize(instance);
   const seen = new Set(Array.from({ length: 5 }, () => instance.exports.next()));
   console.log(seen.size > 1);
   ```
33. `int main(int argc, char **argv) { for (int i = 1; i < argc; i++) puts(argv[i]); return 0; }`
34. `new WASI({ version: 'preview1', args: ['app', 'input'], env: { MODE: 'test' }, preopens: { '/out': './out' } })`
35. `wasmtime run --env MODE=test --dir ./out::/out app.wasm input`
36. `npx wasm-objdump -x -j Import app.wasm | grep wasi`
37. `world dice { import wasi:random/random@0.2.12; export roll: func() -> u32; }`
38. `args_sizes_get(count, size) { view().setUint32(count, 0, true); view().setUint32(size, 0, true); return 0; }`
39. `clock_time_get: (id, precision, out) => { view().setBigUint64(out, 1700000000000000000n, true); return 0; }`
40. Окремий рантайм; видати лише теку з копією вхідних даних; без мережі та середовища; межа пам'яті й «пального» або часу; новий екземпляр на кожен виклик; перевірити результат.
41. Заборони треба передбачити всі. Тут заборонено все, доки щось не видано.
42. `fork`, сигнали й глобальний простір шляхів суперечать ізоляції та не потрібні більшості компонентів.
43. Документація прямо не обіцяє захисту від усіх способів виходу з виданих тек, а процес має всі права користувача.
44. Рядки, списки, результати й ресурси описано типами, тож генератор робить природні функції для кожної мови.
45. Межі видно з типу компонента: навіть зламаний код не прочитає диск.
46. Не треба створювати процес, простори імен і файлову систему: досить виділити пам'ять і взяти вже скомпільований код.
47. Можна записати кілька шматків одним викликом без копіювання в спільний буфер.
48. Коли модулю потрібні одна-дві функції предметної області: вузький інтерфейс простіший і безпечніший.
49. Щоб чекання працювало крізь межі компонентів: рантайм бачить усі завдання й може їх чергувати.
50. Для невеликих сервісів і плагінів може. Для програм, що залежать від ядра Linux, пакетів і процесів, контейнер лишається потрібним.
