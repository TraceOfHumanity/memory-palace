# Рядки й структури між JS і Wasm

Числа переходять межу самі, а рядок, масив чи об'єкт — ні: їх треба розкласти на байти. Ця нотатка показує, як це робити правильно: хто виділяє пам'ять і хто звільняє, як уникнути застарілих подань, як тримати об'єкти JavaScript через ручки і що насправді генерують інструменти на зразок `wasm-bindgen`.

Пов'язані нотатки: [[06 Лінійна пам'ять|Лінійна пам'ять]], [[10 WebAssembly JavaScript API|JavaScript API]], [[13 Rust, AssemblyScript та інші мови|Rust і AssemblyScript]], [[20 Компонентна модель|Компонентна модель]], [[WebAssembly — зміст]].

---

## 1. Кілька способів зрозуміти обмін даними

### Записка під двері

Сусід не розуміє вашої мови, але вміє читати букви. Ви кладете аркуш у домовлене місце й кажете: «комірка 1024, 12 знаків». Адреса й довжина — два числа, які проходять крізь стіну.

### Митна декларація

Об'єкт на кордоні розбирають, описують за спільною формою і збирають на іншому боці. Форма — це ABI: які поля, у якому порядку, якої ширини.

### Камера схову

Річ лишається у вас, а сусідові ви даєте номерок. Він повертає номерок, коли хоче щось зробити з річчю.

### Ключовий приклад чотирма способами

**text.wat**

```wat
(module
  (memory (export "memory") 1)
  (global $top (mut i32) (i32.const 1024))
  (func (export "alloc") (param $size i32) (result i32) (local $ptr i32)
    (local.set $ptr (global.get $top))
    (global.set $top (i32.and (i32.add (i32.add (local.get $ptr) (local.get $size)) (i32.const 7)) (i32.const -8)))
    (if (i32.gt_u (global.get $top) (i32.shl (memory.size) (i32.const 16)))
      (then (drop (memory.grow (i32.add (i32.shr_u (local.get $size) (i32.const 16)) (i32.const 1))))))
    (local.get $ptr))
  (func (export "reset") (global.set $top (i32.const 1024)))
  (func (export "countSpaces") (param $p i32) (param $n i32) (result i32) (local $end i32) (local $c i32)
    (local.set $end (i32.add (local.get $p) (local.get $n)))
    (block $done
      (loop $next
        (br_if $done (i32.ge_u (local.get $p) (local.get $end)))
        (local.set $c (i32.add (local.get $c) (i32.eq (i32.load8_u (local.get $p)) (i32.const 32))))
        (local.set $p (i32.add (local.get $p) (i32.const 1)))
        (br $next)))
    (local.get $c)))
```

```js
import { load } from './wat.mjs';

const { memory, alloc, reset, countSpaces } = await load('text.wat');
const encoder = new TextEncoder();

const withText = (value, action) => {
  const bytes = encoder.encode(value);
  const ptr = alloc(bytes.length);
  new Uint8Array(memory.buffer, ptr, bytes.length).set(bytes);
  try {
    return action(ptr, bytes.length);
  } finally {
    reset();
  }
};

console.log(withText('one two three', countSpaces));
console.log('Привіт'.length, encoder.encode('Привіт').length);
```

```text
2
6 12
```

1. **Записка**: `alloc` дає місце, у функцію йдуть адреса й довжина.
2. **Декларація**: домовленість — UTF-8, довжина в байтах.
3. **Камера схову**: тут не потрібна, бо модуль читає вміст.
4. **Порядок дій**: закодувати, виділити, **потім** створити подання, записати, викликати, звільнити.

Другий рядок виводу — причина половини помилок: 6 символів, але 12 байтів.

## 2. Рядки

| Мова | Рядок у пам'яті |
|---|---|
| JavaScript | UTF-16, незмінний, поза модулем |
| C | байти до нульового |
| Rust | UTF-8, адреса й довжина |
| AssemblyScript | UTF-16 із заголовком перед даними |

**З Wasm у JavaScript**: `new TextDecoder().decode(new Uint8Array(memory.buffer, ptr, len))`. `TextDecoder` копіює вміст, тож пам'ять після цього можна звільняти.

**З JavaScript у Wasm** є два шляхи. `encode` створює проміжний масив. `encodeInto` пише одразу в пам'ять модуля, але місце треба виділити із запасом: до 3 байтів на кожну одиницю UTF-16.

```js
import { load } from './wat.mjs';

const { memory, alloc } = await load('text.wat');
const value = 'Kyiv → Київ';
const ptr = alloc(value.length * 3);
const { read, written } = new TextEncoder().encodeInto(value, new Uint8Array(memory.buffer, ptr, value.length * 3));
console.log(value.length, read, written);
console.log(new TextDecoder().decode(new Uint8Array(memory.buffer, ptr, written)));
```

```text
11 11 17
Kyiv → Київ
```

**Рядок C** потребує нульового байта: виділіть `length + 1` і допишіть 0. Якщо нуль трапиться всередині рядка, C побачить лише початок.

**Самотні сурогати.** Рядок JavaScript може містити половину пари. `TextEncoder` замінить її на `U+FFFD`, і зворотне перетворення не відновить початкового рядка.

## 3. Повернути рядок назовні

Функція має повідомити два числа. Способи:

| Спосіб | Як виглядає | Коли |
|---|---|---|
| кілька результатів | `(result i32 i32)` → `[ptr, len]` | власний модуль, WAT |
| адреса для відповіді | JS дає місце, функція пише туди `ptr` і `len` | C, C++ |
| упакувати в `i64` | `ptr << 32 \| len` → `BigInt` | коли кілька результатів недоступні |
| нуль у кінці | повернути лише `ptr` | рядки C |

**greet2.wat**

```wat
(module
  (memory (export "memory") 1)
  (data (i32.const 0) "Hello, ")
  (func (export "greet") (param $p i32) (param $n i32) (result i32 i32)
    (memory.copy (i32.const 512) (i32.const 0) (i32.const 7))
    (memory.copy (i32.const 519) (local.get $p) (local.get $n))
    (memory.fill (i32.add (i32.const 519) (local.get $n)) (i32.const 33) (i32.const 1))
    (i32.const 512)
    (i32.add (local.get $n) (i32.const 8))))
```

```js
import { load } from './wat.mjs';

const { memory, greet } = await load('greet2.wat');
const bytes = new TextEncoder().encode('Ada');
new Uint8Array(memory.buffer, 1024).set(bytes);
const [ptr, length] = greet(1024, bytes.length);
console.log(new TextDecoder().decode(new Uint8Array(memory.buffer, ptr, length)));
```

```text
Hello, Ada!
```

## 4. Хто звільняє

Питання власності важливіше за формат. Три чесні домовленості:

1. **Хто виділив, той і звільняє.** JavaScript викликав `alloc` — він і викликає `free` у `finally`.
2. **Модуль віддає власність.** Результат звільняє той, хто отримав, через експортовану `free` **цього самого** модуля.
3. **Спільна арена.** Усе живе до `reset()` наприкінці запиту.

`finally` обов'язковий: пастка або виняток посередині інакше лишить витік. [[05.2-memory-leaks|Збирач сміття]] про лінійну пам'ять нічого не знає: для нього це один великий буфер.

Для довгоживучих об'єктів Wasm роблять клас-обгортку з явним звільненням. У сучасному JavaScript зручно через `using`:

```js
import { load } from './wat.mjs';

const { memory, alloc, reset } = await load('text.wat');

class Buffer32 {
  #ptr;
  #length;

  constructor(values) {
    this.#length = values.length;
    this.#ptr = alloc(values.length * 4);
    this.view.set(values);
  }

  get view() {
    if (this.#ptr === 0) throw new Error('already freed');
    return new Int32Array(memory.buffer, this.#ptr, this.#length);
  }

  [Symbol.dispose]() {
    this.#ptr = 0;
    reset();
  }
}

let escaped;
{
  using numbers = new Buffer32([1, 2, 3]);
  escaped = numbers;
  console.log(numbers.view.reduce((sum, value) => sum + value));
}
try {
  escaped.view;
} catch (error) {
  console.log(error.message);
}
```

```text
6
already freed
```

`view` — властивість, а не збережене поле: щоразу береться свіжий `memory.buffer`. `FinalizationRegistry` годиться лише як страховка: коли вона спрацює, невідомо ([[WeakRef|про слабкі посилання]]).

## 5. Масиви чисел

Типізований масив — найдешевший шлях: `set` копіює блоком.

```js
const process = (samples) => {
  const ptr = alloc(samples.length * 4);
  new Float32Array(memory.buffer, ptr, samples.length).set(samples);
  exports.normalize(ptr, samples.length);
  return new Float32Array(memory.buffer, ptr, samples.length).slice();
};
```

- Зсув має бути кратний розміру елемента, тож `alloc` мусить вирівнювати.
- `slice()` копіює результат, `subarray()` — ні: його вміст зіпсує наступний виклик.
- Якщо дані й так народжуються у JavaScript щокадру, тримайте в пам'яті модуля постійний буфер і пишіть одразу в нього.

## 6. Структури

Домовтеся про зсуви й читайте через `DataView`, завжди з `true` — порядок від молодшого байта:

```js
const POINT = { size: 24, x: 0, y: 8, id: 16 };

const writePoint = (view, ptr, point) => {
  view.setFloat64(ptr + POINT.x, point.x, true);
  view.setFloat64(ptr + POINT.y, point.y, true);
  view.setInt32(ptr + POINT.id, point.id, true);
};

const readPoint = (view, ptr) => ({
  x: view.getFloat64(ptr + POINT.x, true),
  y: view.getFloat64(ptr + POINT.y, true),
  id: view.getInt32(ptr + POINT.id, true),
});

const memory = new WebAssembly.Memory({ initial: 1 });
const view = new DataView(memory.buffer);
writePoint(view, 64 + POINT.size, { x: 1.5, y: -2, id: 7 });
console.log(readPoint(view, 64 + POINT.size));
```

```text
{ x: 1.5, y: -2, id: 7 }
```

Зсуви для C дає сам компілятор: `offsetof(struct Point, y)`. Переписувати їх руками у двох місцях ризиковано: додане поле зсуне решту. Тому таблицю генерують або перевіряють тестом.

Для складних вкладених даних часто простіше передати один буфер у готовому форматі: JSON, MessagePack, FlatBuffers. JSON повільніший, зате без власного ABI.

## 7. Об'єкти JavaScript: ручки й посилання

Модуль не читає об'єкт, але може тримати його номер. Ручки з повторним використанням місць:

```js
class Handles {
  #items = [];
  #free = [];

  add(value) {
    const id = this.#free.pop() ?? this.#items.length;
    this.#items[id] = value;
    return id;
  }

  get(id) {
    return this.#items[id];
  }

  take(id) {
    const value = this.#items[id];
    this.#items[id] = undefined;
    this.#free.push(id);
    return value;
  }
}

const handles = new Handles();
const first = handles.add({ tag: 'div' });
const second = handles.add({ tag: 'p' });
handles.take(first);
console.log(first, second, handles.add({ tag: 'a' }), handles.get(0).tag);
```

```text
0 1 0 a
```

Номер 0 дістався новому об'єкту. Якщо модуль досі тримає старий номер, він звернеться до чужого об'єкта — та сама проблема, що й використання після звільнення. Ліки — покоління: старші біти ручки містять лічильник, який змінюється з кожним звільненням.

Із `externref` масив ручок не потрібен: посилання передається напряму ([[07 Таблиці й непрямі виклики|про externref]]).

## 8. Скільки це коштує

Порядки величин для сучасного ноутбука:

| Дія | Приблизно |
|---|---|
| виклик функції з числами | кілька наносекунд |
| `TextEncoder` + `TextDecoder` для короткого рядка | десяті частки мікросекунди |
| копія 1 МБ через `set` | десятки мікросекунд |
| JSON на 1 МБ в один бік | мілісекунди |

Висновок: рахуйте не виклики, а **байти й перетворення**. Тисяча рядків одним буфером із таблицею зсувів дешевша за тисячу окремих викликів.

## 9. Що роблять генератори

`wasm-bindgen` (Rust), Embind (C++) і `jco` (компоненти) пишуть саме той код, який ви щойно бачили: `alloc`, `encodeInto`, свіже подання, виклик, `decode`, `free`. Знання основ потрібне, щоб читати їхні помилки й бачити, де копіюється зайве.

## 10. Типові помилки в розумінні

| Думка | Як насправді |
|---|---|
| «Довжина рядка — `value.length`» | потрібна кількість байтів UTF-8 |
| «Подання можна створити раз і зберегти» | після росту пам'яті воно порожнє |
| «`subarray` — копія» | подання на ту саму пам'ять; копія — `slice` |
| «Збирач сміття звільнить пам'ять модуля» | ні, потрібен явний `free` |
| «Можна звільнити рядок `free` з іншого модуля» | кожен модуль має власний розподілювач |
| «Номер ручки після звільнення безпечний» | він може вказувати вже на інший об'єкт |

## 11. Шпаргалка

| Потрібно | Код |
|---|---|
| рядок → пам'ять | `encodeInto(value, new Uint8Array(memory.buffer, ptr, value.length * 3))` |
| пам'ять → рядок | `decoder.decode(new Uint8Array(memory.buffer, ptr, len))` |
| рядок C → JS | знайти 0: `u8.indexOf(0, ptr)` |
| масив → пам'ять | `new Float32Array(memory.buffer, ptr, n).set(values)` |
| копія назовні | `.slice()` |
| число зі структури | `new DataView(memory.buffer).getFloat64(ptr + 8, true)` |
| розпакувати `i64` | `Number(v >> 32n)`, `Number(v & 0xffffffffn)` |

## Задачі для закріплення

### Рівень 1. Поняття

**1.** Чому рядок не можна передати в `(param i32)` напряму?

**2.** Які два числа описують ділянку пам'яті?

**3.** Чим `encodeInto` кращий за `encode`?

**4.** Скільки байтів UTF-8 може зайняти одна одиниця UTF-16?

**5.** Чим закінчується рядок C?

**6.** Що таке ABI в цьому контексті?

**7.** Чому `DataView` викликають з останнім аргументом `true`?

**8.** Чим `slice` відрізняється від `subarray`?

**9.** Що таке ручка?

**10.** Навіщо `finally` навколо виклику?

### Рівень 2. Передбачте

**11.** Байти й символи.

```js
const size = (value) => new TextEncoder().encode(value).length;
console.log(size('abc'), size('їжак'), size('€'), size('😀'), '😀'.length);
```

**12.** Самотній сурогат.

```js
const lone = '\ud83d';
const back = new TextDecoder().decode(new TextEncoder().encode(lone));
console.log(back === lone, back.codePointAt(0).toString(16));
```

**13.** Подання й копія.

```js
const memory = new WebAssembly.Memory({ initial: 1 });
const all = new Uint8Array(memory.buffer);
all.set([1, 2, 3]);
const view = all.subarray(0, 3);
const copy = all.slice(0, 3);
all[0] = 9;
console.log(view[0], copy[0]);
```

**14.** Ріст пам'яті.

```js
const memory = new WebAssembly.Memory({ initial: 1 });
const view = new Uint8Array(memory.buffer);
const copy = view.slice(0, 4);
memory.grow(1);
console.log(view.length, copy.length);
```

**15.** Порядок байтів у `DataView`.

```js
const memory = new WebAssembly.Memory({ initial: 1 });
new Int32Array(memory.buffer)[0] = 1;
const view = new DataView(memory.buffer);
console.log(view.getInt32(0), view.getInt32(0, true));
```

**16.** Невирівняний зсув.

```js
const memory = new WebAssembly.Memory({ initial: 1 });
new Float64Array(memory.buffer, 12, 1);
```

**17.** Розрізаний символ.

```js
const bytes = new TextEncoder().encode('Київ');
console.log(new TextDecoder().decode(bytes.subarray(0, 3)).length);
```

**18.** Рядок C із нулем усередині.

```js
const bytes = new TextEncoder().encode('ab\0cd\0');
console.log(new TextDecoder().decode(bytes.subarray(0, bytes.indexOf(0))));
```

**19.** Пакування двох чисел в `i64`.

```js
const packed = (1024n << 32n) | 12n;
console.log(packed, Number(packed >> 32n), Number(packed & 0xffffffffn));
```

**20.** BOM на початку.

```js
const bytes = new Uint8Array([0xef, 0xbb, 0xbf, 0x61]);
console.log(new TextDecoder().decode(bytes).length, new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes).length);
```

### Рівень 3. Діагноз

**21.** Англійський текст передається правильно, а українському бракує кінця.

**22.** Рядок із модуля інколи містить сміття після правильного тексту.

**23.** Після сотого виклику `RangeError: offset is out of bounds` або `TypeError` про від'єднаний буфер.

**24.** Результат двох викликів однаковий, хоча дані різні.

**25.** Поле структури читається як `1.2e-311`.

**26.** Вкладка споживає дедалі більше пам'яті, а профіль купи JavaScript рівний.

**27.** Після переходу на нову версію модуля в таблиці з'явилися чужі імена.

**28.** `free(ptr)` падає з пасткою.

**29.** Клік обробляє не той елемент списку.

**30.** Обробка тисячі рядків повільніша, ніж на чистому JavaScript.

### Рівень 4. Напишіть

**31.** `readCString(memory, ptr)`.

**32.** `writeCString(memory, ptr, value, capacity)`, що не виходить за місткість.

**33.** Упакуйте масив рядків в один буфер: таблиця зсувів і байти.

**34.** Прочитайте масив із `n` структур `{ id: i32, score: f32 }`.

**35.** Функцію Wasm, що шукає байт у рядку, з викликом через `withText`.

**36.** Ручки з поколіннями: старий номер після звільнення має бути недійсним.

**37.** Обгортку `withArray(exports, values, action)` для `Float64Array`, яка звільняє пам'ять навіть у разі помилки.

**38.** Функцію Wasm, що рахує символи Unicode в UTF-8.

**39.** Безпечне читання рядка від недовіреного модуля.

**40.** Тест, що ловить розбіжність зсувів між C і JavaScript.

### Рівень 5. Поясніть

**41.** Чому подання слід створювати після `alloc`, а не до нього?

**42.** Чому AssemblyScript обрав UTF-16, а Rust — UTF-8?

**43.** Коли доречно передати JSON замість структур?

**44.** Чому `FinalizationRegistry` не можна робити єдиним способом звільнення?

**45.** Чому виклик із двома числами швидкий, а з рядком — повільний?

**46.** Навіщо повертати власність «тим самим модулем»?

**47.** Як зменшити копіювання для відео, що обробляється покадрово?

**48.** Що не так із `new TextDecoder().decode(memory.buffer)`?

**49.** Чому помилку довжини в символах важко помітити?

**50.** Що змінює `js-string` порівняно з копіюванням?

### Відповіді

1. `i32` — число. Рядок перетвориться через `Number(…)`, а не скопіюється.
2. Адреса початку й довжина в байтах або елементах.
3. Пише одразу в пам'ять модуля без проміжного масиву.
4. До трьох.
5. Нульовим байтом.
6. Домовленість про розташування даних і порядок параметрів на межі двох сторін.
7. Пам'ять Wasm зберігає молодший байт першим, а `DataView` за замовчуванням читає навпаки.
8. `slice` копіює дані, `subarray` дає подання на ту саму пам'ять.
9. Число, за яким JavaScript знаходить свій об'єкт у таблиці.
10. Звільнити пам'ять, навіть якщо виклик завершився пасткою.
11. `3 8 3 4 2`
12. `false fffd`
13. `9 1`
14. `0 4`
15. `16777216 1`
16. `RangeError: start offset of Float64Array should be a multiple of 8`
17. `2`. Перша літера займає два байти, третій байт — половина другої; вона стає `U+FFFD`.
18. `ab`
19. `4398046511116n 1024 12`
20. `1 2`. За замовчуванням `TextDecoder` прибирає позначку порядку байтів, тож довжина не збігається з очікуваною.
21. Передали `value.length` замість кількості байтів.
22. Довжину не передали або не записали нульового байта; читання йде за кінець рядка.
23. Зберегли подання, а пам'ять зросла.
24. Повернули `subarray`: обидва результати дивляться на той самий буфер. Копіювати через `slice`.
25. Неправильний зсув: 8 байтів узято з меж двох полів або забуто вирівнювання.
26. Витік у лінійній пам'яті: виділене не звільняють.
27. У структурі додали поле, а зсуви в JavaScript лишилися старими.
28. Подвійне звільнення, адреса з іншого модуля або зсунутий вказівник.
29. Ручку звільнили, номер дістався новому об'єкту, а модуль користується старим.
30. Тисяча кодувань, виділень і декодувань. Передати все одним буфером.
31.

   ```js
   const readCString = (memory, ptr) => {
     const bytes = new Uint8Array(memory.buffer);
     return new TextDecoder().decode(bytes.subarray(ptr, bytes.indexOf(0, ptr)));
   };
   const memory = new WebAssembly.Memory({ initial: 1 });
   new Uint8Array(memory.buffer).set(new TextEncoder().encode('one\0two\0'), 8);
   console.log(readCString(memory, 8), readCString(memory, 12));
   ```
32. Залишити байт під нуль; `encodeInto` не розріже символу посередині.

   ```js
   const writeCString = (memory, ptr, value, capacity) => {
     const target = new Uint8Array(memory.buffer, ptr, capacity);
     const { written } = new TextEncoder().encodeInto(value, target.subarray(0, capacity - 1));
     target[written] = 0;
     return written;
   };
   const memory = new WebAssembly.Memory({ initial: 1 });
   console.log(writeCString(memory, 0, 'Київ', 6), writeCString(memory, 0, 'Київ', 20));
   ```
33.

   ```js
   const packStrings = (values) => {
     const chunks = values.map((value) => new TextEncoder().encode(value));
     const offsets = new Uint32Array(values.length + 1);
     chunks.forEach((chunk, index) => {
       offsets[index + 1] = offsets[index] + chunk.length;
     });
     const bytes = new Uint8Array(offsets.at(-1));
     chunks.forEach((chunk, index) => bytes.set(chunk, offsets[index]));
     return { offsets, bytes };
   };
   const { offsets, bytes } = packStrings(['Kyiv', 'Львів', '']);
   console.log([...offsets], bytes.length);
   ```
34.

   ```js
   const readScores = (memory, ptr, count) => {
     const view = new DataView(memory.buffer, ptr, count * 8);
     return Array.from({ length: count }, (_, index) => ({
       id: view.getInt32(index * 8, true),
       score: view.getFloat32(index * 8 + 4, true),
     }));
   };
   const memory = new WebAssembly.Memory({ initial: 1 });
   new Int32Array(memory.buffer)[2] = 5;
   new Float32Array(memory.buffer)[3] = 0.5;
   console.log(readScores(memory, 0, 2));
   ```
35.

   ```wat
   (module (memory (export "memory") 1) (data (i32.const 0) "a/b/c")
     (func (export "count") (param $p i32) (param $n i32) (param $b i32) (result i32) (local $c i32)
       (block $done
         (loop $next
           (br_if $done (i32.eqz (local.get $n)))
           (local.set $n (i32.sub (local.get $n) (i32.const 1)))
           (local.set $c
             (i32.add (local.get $c)
               (i32.eq (i32.load8_u (i32.add (local.get $p) (local.get $n))) (local.get $b))))
           (br $next)))
       (local.get $c)))
   ```
36. Молодші 16 бітів — місце, старші — покоління.

   ```js
   class SafeHandles {
     #items = [];
     #free = [];

     add(value) {
       const index = this.#free.pop() ?? this.#items.push({ generation: 0 }) - 1;
       this.#items[index].value = value;
       return (this.#items[index].generation << 16) | index;
     }

     #slot(id) {
       const slot = this.#items[id & 0xffff];
       if (!slot || slot.generation !== id >>> 16) throw new Error(`stale handle ${id}`);
       return slot;
     }

     get(id) {
       return this.#slot(id).value;
     }

     remove(id) {
       const slot = this.#slot(id);
       slot.value = undefined;
       slot.generation = (slot.generation + 1) & 0xffff;
       this.#free.push(id & 0xffff);
     }
   }
   const handles = new SafeHandles();
   const old = handles.add('a');
   handles.remove(old);
   const fresh = handles.add('b');
   console.log(old, fresh, handles.get(fresh));
   try {
     handles.get(old);
   } catch (error) {
     console.log(error.message);
   }
   ```
37.

   ```js
   export const withArray = ({ memory, alloc, free }, values, action) => {
     const ptr = alloc(values.length * 8);
     try {
       new Float64Array(memory.buffer, ptr, values.length).set(values);
       return action(ptr, values.length);
     } finally {
       free(ptr);
     }
   };
   ```
38. Байти продовження мають вигляд `10xxxxxx`; рахуємо всі, крім них.

   ```wat
   (module (memory (export "memory") 1) (data (i32.const 0) "a\d1\97\e2\82\ac")
     (func (export "chars") (param $p i32) (param $n i32) (result i32) (local $c i32)
       (block $done
         (loop $next
           (br_if $done (i32.eqz (local.get $n)))
           (local.set $n (i32.sub (local.get $n) (i32.const 1)))
           (local.set $c
             (i32.add (local.get $c)
               (i32.ne
                 (i32.and (i32.load8_u (i32.add (local.get $p) (local.get $n))) (i32.const 0xc0))
                 (i32.const 0x80))))
           (br $next)))
       (local.get $c)))
   ```
39. Перетворити `ptr` і `len` через `>>> 0`, перевірити ліміт довжини та `ptr + len <= byteLength`, декодувати з `{ fatal: true }`.
40. Експортувати з модуля `size_t point_y_offset(void) { return offsetof(struct Point, y); }` та `sizeof` і порівняти з константами JavaScript.
41. `alloc` може збільшити пам'ять, а це від'єднує попередній буфер.
42. AssemblyScript повторює індексацію рядків JavaScript. UTF-8 компактніший для латиниці й є форматом файлів і мережі.
43. Коли даних мало, форма часто змінюється, а розробка важливіша за мікросекунди.
44. Колбек може прийти пізно або взагалі не прийти, а рушій не бачить, скільки лінійної пам'яті тримає маленька обгортка.
45. Числа передаються регістрами. Рядок треба перекодувати, виділити місце, скопіювати, а результат — у зворотному порядку.
46. Кожен модуль має власні списки вільних блоків; чужа адреса для них безглузда.
47. Тримати в модулі постійні буфери входу й виходу, писати кадр одразу туди й віддавати `subarray` у `ImageData`, поки не почався наступний кадр.
48. Декодується вся пам'ять, а не рядок. До того ж для спільної пам'яті браузер може відмовити, тож потрібна копія.
49. Для ASCII символи й байти збігаються, тож тести англійською проходять.
50. Рядок лишається об'єктом JavaScript, модуль читає його посиланням. Немає кодування, виділення та звільнення.
