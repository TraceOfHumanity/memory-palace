# TypedArray — типізовані масиви, ArrayBuffer і DataView

Звичайний масив зберігає будь-які значення й може рости. Типізований масив — це «вікно» фіксованої довжини в блок сирих байтів (`ArrayBuffer`), де кожен елемент — число одного типу й розміру: 8-бітне ціле без знака, 32-бітне з плаваючою крапкою тощо. Так JavaScript працює з бінарними даними: файлами, мережевими пакетами, зображеннями, аудіо, буферами WebGL і WebAssembly, а також з великими числовими обчисленнями, де важать пам'ять і швидкість.

Пов'язані нотатки: [Array.md](Array.md), [String.md](../String/String.md), [iterator.md](../iterator/iterator.md), [06 Представлення чисел.md](../../../../../architecture/06%20Представлення%20чисел.md), [05.1-gc-patterns.md](../../../performance/05.1-gc-patterns.md), [06.1-loop-optimization.md](../../../performance/06.1-loop-optimization.md).

## 1. Три рівні: буфер, представлення, тип

| Рівень | Об'єкт | Що робить |
|---|---|---|
| пам'ять | `ArrayBuffer`, `SharedArrayBuffer` | неперервний блок байтів; сам по собі нічого не вміє читати |
| типізоване представлення | `Uint8Array`, `Float32Array`, … | читає й пише буфер як масив чисел одного типу |
| довільне представлення | `DataView` | читає й пише числа різних типів за довільними зсувами з явним порядком байтів |

Кілька представлень можуть дивитися в один буфер — тоді запис через одне видно через інше.

```js
const buffer = new ArrayBuffer(8);
const bytes = new Uint8Array(buffer);
const words = new Uint32Array(buffer);
const view = new DataView(buffer);

words[0] = 0x11223344;
console.log(bytes);
console.log(view.getUint32(0), view.getUint32(0, true).toString(16));
console.log(buffer.byteLength, bytes.length, words.length);
```

```text
▶ Uint8Array(8) [
▶   68, 51, 34, 17,
▶    0,  0,  0,  0
▶ ]
▶ 1144201745 11223344
▶ 8 8 2
```

На цьому прикладі видно порядок байтів (endianness): `Uint32Array` пише в порядку процесора, а на x86 і ARM це little-endian — молодший байт `0x44` іде першим. `DataView` за замовчуванням читає big-endian, тому без другого аргументу отримує інше число.

## 2. Типи елементів

| Тип | Байтів | Діапазон | Тип значення |
|---|---|---|---|
| `Int8Array` | 1 | −128…127 | number |
| `Uint8Array` | 1 | 0…255 | number |
| `Uint8ClampedArray` | 1 | 0…255 з обрізанням | number |
| `Int16Array` | 2 | −32768…32767 | number |
| `Uint16Array` | 2 | 0…65535 | number |
| `Int32Array` | 4 | −2^31…2^31−1 | number |
| `Uint32Array` | 4 | 0…2^32−1 | number |
| `Float16Array` | 2 | половинна точність | number |
| `Float32Array` | 4 | одинарна точність | number |
| `Float64Array` | 8 | подвійна точність (як `number`) | number |
| `BigInt64Array` | 8 | −2^63…2^63−1 | bigint |
| `BigUint64Array` | 8 | 0…2^64−1 | bigint |

```js
const types = [Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Float16Array, Float32Array, Float64Array, BigInt64Array];
console.log(types.map((T) => `${T.name}:${T.BYTES_PER_ELEMENT}`).join(" "));
```

```text
▶ Int8Array:1 Uint8Array:1 Uint8ClampedArray:1 Int16Array:2 Float16Array:2 Float32Array:4 Float64Array:8 BigInt64Array:8
```

Усі ці конструктори успадковують від одного абстрактного класу `TypedArray`, якого немає як глобального імені, але він доступний через прототип.

```js
const TypedArray = Object.getPrototypeOf(Int8Array);
console.log(TypedArray.name, new Float32Array(1) instanceof TypedArray, Array.isArray(new Uint8Array(1)));
```

```text
▶ TypedArray true false
```

## 3. Як значення перетворюються при записі

Записане значення спочатку перетворюється на число, а потім «вкладається» у тип:

- **цілі типи** відкидають дробову частину (у бік нуля) і беруть результат за модулем `2^bits`: `256` у `Uint8Array` стає `0`, `-1` — `255`, `128` в `Int8Array` — `-128`. `NaN` та `±Infinity` дають `0`.
- **`Uint8ClampedArray`** обрізає до `0…255` і округлює до найближчого цілого, а `.5` — до парного (`1.5` → `2`, `2.5` → `2`). `NaN` дає `0`. Тип створено для пікселів Canvas: переповнення яскравості не повинно «перескакувати» в темний колір.
- **числа з плаваючою крапкою** округлюються до найближчого представлення: у `Float32Array` число `0.1` стає `0.10000000149011612`.
- **`BigInt64Array`** приймає лише `bigint`; `number` кидає `TypeError`.

```js
const u8 = new Uint8Array(6);
u8.set([256, -1, 3.9, -3.9, NaN, "7"]);
console.log(u8);

const i8 = Int8Array.of(127, 128, 255, -129);
console.log(i8);

const clamped = Uint8ClampedArray.of(300, -5, 1.5, 2.5, NaN);
console.log(clamped);

const f32 = Float32Array.of(0.1, 16777217);
console.log(f32[0], f32[1], Math.fround(0.1) === f32[0]);

try {
  new BigInt64Array(1)[0] = 1;
} catch (e) {
  console.log(e.name, e.message);
}
```

```text
▶ Uint8Array(6) [ 0, 255, 3, 253, 0, 7 ]
▶ Int8Array(4) [ 127, -128, -1, 127 ]
▶ Uint8ClampedArray(5) [ 255, 0, 2, 2, 0 ]
▶ 0.10000000149011612 16777216 true
▶ TypeError Cannot convert 1 to a BigInt
```

Запис за індексом поза межами мовчки ігнорується, а читання повертає `undefined`. Нечислові властивості можна додати, але індекси — ні: типізований масив не має дірок і не росте.

```js
const fixed = new Uint8Array(2);
fixed[5] = 1;
fixed[-1] = 1;
fixed.extra = "x";
console.log(fixed, fixed.length, fixed[5], fixed.extra, Object.keys(fixed));
```

```text
▶ Uint8Array(2) [ 0, 0, extra: 'x' ] 2 undefined x [ '0', '1', 'extra' ]
```

## 4. Створення

| Виклик | Результат |
|---|---|
| `new Uint8Array(n)` | новий буфер на `n` елементів, усі нулі |
| `new Uint8Array(arrayOrIterable)` | копія значень з перетворенням типу |
| `new Uint8Array(typedArray)` | копія значень (новий буфер), з перетворенням |
| `new Uint8Array(buffer, byteOffset, length)` | представлення існуючого буфера без копіювання |
| `Uint8Array.of(...values)` | з переліку значень |
| `Uint8Array.from(iterable, mapFn)` | з iterable з функцією відображення |

```js
const source = new Float64Array([1.5, 2.5, 300]);
const copied = new Uint8Array(source);
copied[0] = 99;
console.log(copied, source);

const buf = new ArrayBuffer(8);
const tail = new Uint8Array(buf, 4);
const middle = new Uint8Array(buf, 2, 3);
tail[0] = 7;
console.log(new Uint8Array(buf), tail.byteOffset, middle.length);
console.log(Uint16Array.from("123", Number), Float32Array.from({ length: 3 }, (_, i) => i / 2));
```

```text
▶ Uint8Array(3) [ 99, 2, 44 ] Float64Array(3) [ 1.5, 2.5, 300 ]
▶ Uint8Array(8) [
▶   0, 0, 0, 0,
▶   7, 0, 0, 0
▶ ] 4 3
▶ Uint16Array(3) [ 1, 2, 3 ] Float32Array(3) [ 0, 0.5, 1 ]
```

`byteOffset` для багатобайтових типів має бути кратним розміру елемента, а довжина буфера мінус зсув — ділитися на розмір, якщо довжину не вказано. Інакше — `RangeError`.

```js
const raw = new ArrayBuffer(10);
for (const make of [() => new Uint32Array(raw, 2), () => new Uint32Array(raw), () => new Uint32Array(raw, 4, 2)]) {
  try {
    console.log("ok", make().length);
  } catch (e) {
    console.log(e.name, e.message);
  }
}
```

```text
▶ RangeError start offset of Uint32Array should be a multiple of 4
▶ RangeError byte length of Uint32Array should be a multiple of 4
▶ RangeError Invalid typed array length: 2
```

## 5. Методи: що є, чого немає, що інакше

Типізовані масиви мають майже всі незмінюючі довжину методи масиву: `at`, `map`, `filter`, `reduce`, `find`, `findLast`, `indexOf`, `includes`, `join`, `slice`, `fill`, `reverse`, `sort`, `copyWithin`, `toSorted`, `toReversed`, `with`, `entries`, `keys`, `values`. Немає методів, що змінюють довжину: `push`, `pop`, `shift`, `unshift`, `splice`, `concat`, а також `flat`, `flatMap`, `toSpliced`.

Відмінності:

- `sort()` без компаратора сортує **за числовим значенням**, а не як рядки.
- `map` повертає масив **того самого типу**, тому результат знову перетворюється: `Uint8Array.map((x) => x * 100)` переповнюється.
- `filter`, `slice`, `map` повертають новий буфер; `subarray` — нове представлення того самого буфера.
- Є власні методи `set(source, offset)` і `subarray(begin, end)`.

```js
const nums = Uint8Array.of(10, 9, 100, 1);
console.log(nums.toSorted(), [...nums].sort());
console.log(nums.map((x) => x * 3), Array.from(nums, (x) => x * 3));
console.log(typeof nums.push, typeof nums.concat, typeof nums.flat);
```

```text
▶ Uint8Array(4) [ 1, 9, 10, 100 ] [ 1, 10, 100, 9 ]
▶ Uint8Array(4) [ 30, 27, 44, 3 ] [ 30, 27, 300, 3 ]
▶ undefined undefined undefined
```

### `slice` проти `subarray`

```js
const data = Uint8Array.of(1, 2, 3, 4, 5);
const copy = data.slice(1, 3);
const window = data.subarray(1, 3);
data[1] = 99;
console.log(copy, window, window.buffer === data.buffer, window.byteOffset);
```

```text
▶ Uint8Array(2) [ 2, 3 ] Uint8Array(2) [ 99, 3 ] true 1
```

`subarray` не копіює дані — це O(1), але вікно тримає весь буфер живим для збирача сміття. Маленький `subarray` від мегабайтного буфера не дає звільнити мегабайт.

### `set` — масове копіювання

`set(source, offset)` копіює масив або типізований масив у поточний, починаючи з `offset`. Якщо не вміщається — `RangeError`. Коли джерело і ціль ділять буфер, копіювання коректне навіть при перекритті (як `memmove`).

```js
const target = new Uint8Array(6);
target.set([1, 2, 3]);
target.set(Uint8Array.of(9, 9), 4);
console.log(target);
target.set(target.subarray(0, 3), 1);
console.log(target);
try {
  target.set([1, 2], 5);
} catch (e) {
  console.log(e.name, e.message);
}
```

```text
▶ Uint8Array(6) [ 1, 2, 3, 0, 9, 9 ]
▶ Uint8Array(6) [ 1, 1, 2, 3, 9, 9 ]
▶ RangeError offset is out of bounds
```

Конкатенація кількох типізованих масивів — через виділення буфера загальної довжини й `set` кожного шматка зі зсувом.

## 6. `ArrayBuffer`: розмір, копії, передача

`ArrayBuffer` не має індексів — до байтів дістаються лише через представлення. `buffer.slice(begin, end)` копіює байти в новий буфер.

### Змінюваний розмір (resizable)

Буфер, створений з `maxByteLength`, можна збільшувати й зменшувати через `resize` у межах максимуму. Представлення, створене **без** явної довжини, стежить за розміром буфера (length-tracking).

```js
const growable = new ArrayBuffer(2, { maxByteLength: 8 });
const tracking = new Uint8Array(growable);
const fixedView = new Uint8Array(growable, 0, 2);
growable.resize(6);
console.log(growable.resizable, growable.byteLength, tracking.length, fixedView.length);
growable.resize(1);
console.log(tracking.length, fixedView.length, fixedView[0]);
```

```text
▶ true 6 6 2
▶ 1 0 undefined
```

Якщо буфер зменшився так, що представлення фіксованої довжини виходить за його межі, таке представлення стає «поза межами»: його `length` дорівнює `0`.

### Передача (transfer) і від'єднання

`buffer.transfer()` переносить пам'ять у новий `ArrayBuffer` без копіювання, а старий стає **від'єднаним** (detached): довжина `0`, усі його представлення порожні, а `slice` чи створення нових представлень кидає `TypeError`. Те саме відбувається при передачі буфера в `postMessage(data, [buffer])` або `structuredClone(data, { transfer: [buffer] })`: потік-одержувач отримує пам'ять, а відправник втрачає доступ.

```js
const original = new Uint8Array([1, 2, 3]).buffer;
const view0 = new Uint8Array(original);
const moved = structuredClone(original, { transfer: [original] });
console.log(original.detached, original.byteLength, view0.length, new Uint8Array(moved));
try {
  original.slice(0);
} catch (e) {
  console.log(e.name);
}
```

```text
▶ true 0 0 Uint8Array(3) [ 1, 2, 3 ]
▶ TypeError
```

Передача робить обмін великими даними між потоками O(1) замість копіювання мегабайтів.

## 7. `DataView` і порядок байтів

`DataView` читає й пише числа будь-якого типу за довільним зсувом у байтах, без вимог вирівнювання. Останній аргумент `littleEndian` (за замовчуванням `false`, тобто big-endian). Мережеві протоколи традиційно використовують big-endian, а більшість файлових форматів (PNG — виняток), WebAssembly й процесори — little-endian.

```js
const packet = new ArrayBuffer(11);
const dv = new DataView(packet);
dv.setUint8(0, 1);
dv.setUint16(1, 513);
dv.setUint16(3, 513, true);
dv.setFloat32(5, 1.5);
dv.setInt16(9, -2);
console.log(new Uint8Array(packet));
console.log(dv.getUint8(0), dv.getUint16(1), dv.getUint16(3, true), dv.getFloat32(5), dv.getInt16(9), dv.getUint16(9));
try {
  dv.getUint32(9);
} catch (e) {
  console.log(e.name, e.message);
}
```

```text
▶ Uint8Array(11) [
▶     1,   2, 1, 1,   2,
▶    63, 192, 0, 0, 255,
▶   254
▶ ]
▶ 1 513 513 1.5 -2 65534
▶ RangeError Offset is outside the bounds of the DataView
```

Коли використовувати що:

- однорідні дані з порядком байтів процесора (пікселі, вершини, аудіо) — типізований масив;
- запис зі змішаними полями й фіксованим порядком байтів (заголовок файла, мережевий пакет) — `DataView`.

## 8. Текст і байти

Рядок у JS — послідовність кодів UTF-16. Щоб отримати байти UTF-8 (для файлів, мережі, хешування), використовують `TextEncoder`, а назад — `TextDecoder`. Кількість байтів UTF-8 не дорівнює `length` рядка.

```js
const encoder = new TextEncoder();
const encoded = encoder.encode("Київ €");
console.log(encoded.length, "Київ €".length, encoded.subarray(0, 4));
console.log(new TextDecoder().decode(encoded));
console.log(new TextDecoder().decode(encoded.subarray(0, 3)));
try {
  new TextDecoder("utf-8", { fatal: true }).decode(encoded.subarray(0, 3));
} catch (e) {
  console.log(e.name);
}
```

```text
▶ 12 6 Uint8Array(4) [ 208, 154, 208, 184 ]
▶ Київ €
▶ К�
▶ TypeError
```

Обрізаний посередині символу UTF-8 за замовчуванням декодується в `�` (`�`); з `fatal: true` — кидається `TypeError`. Для потокового декодування шматками використовують `decoder.decode(chunk, { stream: true })`, щоб символ на межі шматків не зламався.

У Node.js є `Buffer` — підклас `Uint8Array` з методами кодувань (`toString("hex")`, `"base64"`). Малі буфери Node виділяє з **спільного пулу** 8 КБ, тому `buf.buffer` — це не тільки ваші байти: при передачі `buf.buffer` деінде враховуйте `byteOffset` і `byteLength`.

```js
const b = Buffer.from("hi");
console.log(b instanceof Uint8Array, b.toString("hex"), b.toString("base64"), b.buffer.byteLength > b.length);
const exact = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
console.log(exact.byteLength);
```

```text
▶ true 6869 aGk= true
▶ 2
```

## 9. Спільна пам'ять: `SharedArrayBuffer` і `Atomics`

`SharedArrayBuffer` не передається, а **ділиться** між потоками (Web Workers, `worker_threads`): обидва бачать ті самі байти. Звичайні записи в таку пам'ять можуть перемежовуватися довільно, тому для лічильників і синхронізації використовують `Atomics`: `add`, `sub`, `compareExchange`, `load`, `store` виконуються атомарно, а `wait` / `notify` дозволяють заснути до зміни значення. У браузері `SharedArrayBuffer` доступний лише на сторінках з cross-origin isolation (заголовки COOP і COEP).

```js
import { Worker } from "node:worker_threads";

const shared = new SharedArrayBuffer(8);
const counter = new Int32Array(shared);
const code = `
  const { workerData } = require("node:worker_threads");
  const c = new Int32Array(workerData);
  for (let i = 0; i < 100000; i++) { Atomics.add(c, 0, 1); c[1]++; }
`;
await Promise.all(
  [1, 2, 3, 4].map(
    () =>
      new Promise((resolve) => {
        new Worker(code, { eval: true, workerData: shared }).on("exit", resolve);
      }),
  ),
);
console.log("atomic:", Atomics.load(counter, 0));
console.log("plain is exact:", counter[1] === 400000);
```

```text
▶ atomic: 400000
▶ plain is exact: false
```

`Atomics.add` дав точний результат, а звичайний `c[1]++` (читання, додавання й запис — три окремі кроки) втрачає оновлення, коли потоки перетинаються.

## 10. Продуктивність і графіка

Масив об'єктів `{ x, y, z }` на кожну частинку — це тисячі окремих об'єктів у купі, розкиданих пам'яттю, кожен з прихованим класом і заголовком. Один `Float32Array` довжиною `3n` («структура масивів» замість «масиву структур») зберігає ті самі дані суцільним блоком: 12 байтів на частинку, без тиску на збирач сміття, з послідовним доступом, який добре кешується процесором.

```js
const count = 4;
const positions = new Float32Array(count * 3);
const velocities = Float32Array.from({ length: count }, (_, i) => 0.5 + i * 0.25);
const step = () => {
  for (let i = 0; i < count; i++) {
    const y = i * 3 + 1;
    positions[y] -= velocities[i];
    if (positions[y] < -1) positions[y] = 10;
  }
};
step();
step();
step();
console.log(Array.from(positions.filter((_, i) => i % 3 === 1)));
```

```text
▶ [ 10, 9.25, 9, 7.5 ]
```

Саме такий формат очікують WebGL і бібліотеки на кшталт Three.js: `BufferAttribute(positions, 3)` описує, що кожні три числа — одна вершина, а після зміни буфера на місці достатньо позначити атрибут оновленим (`needsUpdate = true`), щоб дані знову пішли на GPU. Буфер виділяється один раз і перевикористовується щокадру — нуль алокацій в анімаційному циклі.

Ще кілька професійних прийомів:

- **пул буферів**: замість створення `new Float32Array(n)` на кожен кадр — одне виділення й `fill(0)` або перезапис;
- **`subarray` для «зрізів» без копій**: передати частину буфера в функцію чи на GPU;
- **виділення з запасом**: як у динамічного масиву, тримати ємність більшу за довжину й рости в 1,5–2 рази, копіюючи через `set` (або використати resizable `ArrayBuffer`);
- **`Float64Array` для обчислень, `Float32Array` для зберігання й GPU**: подвійна точність не повільніша на CPU, але займає вдвічі більше пам'яті.

## 11. Складність

| Операція | Складність |
|---|---|
| читання й запис `ta[i]` | O(1) |
| `subarray`, створення представлення буфера | O(1) |
| `slice`, `set`, `fill`, `map`, `filter`, конструктор-копія | O(n) |
| `sort`, `toSorted` | O(n log n) |
| `ArrayBuffer.prototype.transfer`, передача в `postMessage` | O(1) зазвичай |
| `resize` | O(1) у межах `maxByteLength` |

## 12. Структури в байтах: розкладка й вирівнювання

У C запис `struct { uint8 type; float32 x; float32 y; }` займає не 9, а 12 байтів: після `type` лишають три порожні, щоб `x` почався з адреси, кратної 4. Процесор читає вирівняне число за один раз. JavaScript вимагає того самого від `Float32Array`, а `DataView` — ні.

```js
const layout = (fields) => {
  const sizes = { uint8: 1, uint16: 2, uint32: 4, float32: 4, float64: 8 };
  let offset = 0;
  let align = 1;
  const offsets = {};
  for (const [name, type] of Object.entries(fields)) {
    const size = sizes[type];
    offset = Math.ceil(offset / size) * size;
    offsets[name] = offset;
    offset += size;
    align = Math.max(align, size);
  }
  return { offsets, size: Math.ceil(offset / align) * align };
};
console.log(layout({ type: "uint8", x: "float32", flag: "uint8", y: "float64" }));
console.log(layout({ y: "float64", x: "float32", type: "uint8", flag: "uint8" }));
```

```text
▶ { offsets: { type: 0, x: 4, flag: 8, y: 16 }, size: 24 }
▶ { offsets: { y: 0, x: 8, type: 12, flag: 13 }, size: 16 }
```

Ті самі поля в іншому порядку — 24 байти проти 16. Правило: **від більших до менших**. Для мільйона записів це вісім мегабайтів.

### Масив структур чи структура масивів

```js
const COUNT = 1000;
const interleaved = new Float32Array(COUNT * 4);
const separate = { x: new Float32Array(COUNT), y: new Float32Array(COUNT), z: new Float32Array(COUNT), mass: new Float32Array(COUNT) };
for (let i = 0; i < COUNT; i++) {
  interleaved.set([i, 0, 0, 2], i * 4);
  separate.x[i] = i;
  separate.mass[i] = 2;
}
let first = 0;
for (let i = 3; i < interleaved.length; i += 4) first += interleaved[i];
let second = 0;
for (const mass of separate.mass) second += mass;
console.log(first, second, interleaved.byteLength === 4 * separate.mass.byteLength);
```

```text
▶ 2000 2000 true
```

| | Масив структур `x y z m x y z m` | Структура масивів `x x x… m m m…` |
|---|---|---|
| Читаємо всі поля одного елемента | сусідні байти ✓ | чотири різні місця |
| Читаємо одне поле всіх елементів | три чверті зайвого | суцільний ряд ✓ |
| Приклад | вершини для GPU | фізика, аналітика, стовпцеві бази |

## 13. Число з рухомою комою зсередини

Один буфер, двоє окулярів — і видно, з чого складається `0.1`:

```js
const view = new DataView(new ArrayBuffer(8));
const parts = (x) => {
  view.setFloat64(0, x);
  const bits = view.getBigUint64(0);
  return { sign: Number(bits >> 63n), exponent: Number((bits >> 52n) & 0x7ffn) - 1023, fraction: (bits & 0xfffffffffffffn).toString(16).padStart(13, "0") };
};
console.log(parts(1), parts(-2.5));
console.log(parts(0.1));

const nextUp = (x) => {
  view.setFloat64(0, x);
  view.setBigUint64(0, view.getBigUint64(0) + 1n);
  return view.getFloat64(0);
};
console.log(nextUp(1) - 1 === Number.EPSILON, nextUp(2 ** 53) - 2 ** 53, nextUp(0) === Number.MIN_VALUE);
console.log(Math.fround(0.1) === 0.1, Math.fround(0.5) === 0.5, new Float32Array([16777217])[0]);
```

```text
▶ { sign: 0, exponent: 0, fraction: '0000000000000' } { sign: 1, exponent: 1, fraction: '4000000000000' }
▶ { sign: 0, exponent: -4, fraction: '999999999999a' }
▶ true 2 true
▶ false true 16777216
```

- Дріб `999…9a` — періодичний `0.1`, обрізаний і округлений: ось звідки `0.1 + 0.2 !== 0.3`.
- Сусідні `float64` мають **сусідні цілі** подання. Тому «наступне число» — це плюс один до бітів, і відстань між сусідами росте разом із числом.
- `Float32Array` точно зберігає цілі лише до 2²⁴: `16777217` стало `16777216`. Ідентифікатори туди класти не можна.

## 14. Числа змінної довжини

Чотири байти на число `5` — марнотратство. **Varint** бере по 7 бітів у байт, а старший біт каже «далі буде». Так пишуть Protocol Buffers, WebAssembly, SQLite (у своєму варіанті):

```js
const writeVarint = (out, n) => {
  while (n > 127) {
    out.push((n % 128) | 128);
    n = Math.floor(n / 128);
  }
  out.push(n);
};
const readVarint = (bytes, at) => {
  let value = 0;
  let scale = 1;
  let byte;
  do {
    if (at >= bytes.length) throw new RangeError("Truncated varint");
    byte = bytes[at++];
    value += (byte & 127) * scale;
    scale *= 128;
  } while (byte & 128);
  return [value, at];
};
const zigzag = (n) => (n < 0 ? -n * 2 - 1 : n * 2);
const unzigzag = (n) => (n % 2 ? -(n + 1) / 2 : n / 2);

const times = [1_700_000_000, 1_700_000_005, 1_700_000_003, 1_700_000_060];
const out = [];
times.reduce((previous, time) => (writeVarint(out, zigzag(time - previous)), time), 0);
const bytes = Uint8Array.from(out);
const decoded = [];
for (let at = 0, last = 0; at < bytes.length; ) {
  const [value, next] = readVarint(bytes, at);
  decoded.push((last += unzigzag(value)));
  at = next;
}
console.log(bytes.length, "bytes instead of", times.length * 4, decoded.join() === times.join());
console.log([-1, 1, -2, 2].map(zigzag));
```

```text
▶ 8 bytes instead of 16 true
▶ [ 1, 2, 3, 4 ]
```

Два прийоми разом: **дельта** (зберігати різницю із сусідом, а не саме число) і **зигзаг** (від'ємні поруч із додатними, щоб `-1` не став величезним). Замість `<<` тут множення: зсуви в JavaScript обрізають до 32 бітів.

## 15. Контрольна сума

Як дізнатися, що файл не пошкодився? **CRC32** ділить дані як многочлен на стандартний і лишає остачу. Один змінений біт завжди дає іншу остачу:

```js
const table = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
const crc32 = (bytes) => {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = table[(crc ^ byte) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};
const data = new TextEncoder().encode("123456789");
console.log(crc32(data).toString(16));
data[0] ^= 1;
console.log(crc32(data).toString(16));
```

```text
▶ cbf43926
▶ dc8f2d65
```

`cbf43926` — еталонне значення для рядка `123456789`; ним перевіряють будь-яку реалізацію. Таблиця — прийом «порахувати один раз на всі 256 байтів». Від **зловмисника** CRC не захищає: підібрати дані під суму легко, для цього є SHA-256.

## 16. Замок між потоками: `Atomics.wait` і `notify`

`Atomics.add` рятує один лічильник. Коли разом мають змінитися кілька значень, потрібен **замок**. У спільній пам'яті він — одне число: `0` вільно, `1` зайнято, `2` зайнято й хтось чекає.

```js
import { Worker, isMainThread } from "node:worker_threads";

const source = `
  const { workerData, parentPort } = require("node:worker_threads");
  const lock = new Int32Array(workerData, 0, 1);
  const pair = new Float64Array(workerData, 8, 2);
  const acquire = () => {
    let seen = Atomics.compareExchange(lock, 0, 0, 1);
    while (seen !== 0) {
      if (seen === 2 || Atomics.compareExchange(lock, 0, 1, 2) !== 0) Atomics.wait(lock, 0, 2);
      seen = Atomics.compareExchange(lock, 0, 0, 2);
    }
  };
  const release = () => {
    if (Atomics.exchange(lock, 0, 0) === 2) Atomics.notify(lock, 0, 1);
  };
  for (let i = 0; i < 20000; i++) {
    acquire();
    pair[0] += 1;
    pair[1] = pair[0] * 2;
    release();
  }
  parentPort.postMessage("done");
`;
const memory = new SharedArrayBuffer(24);
const workers = Array.from({ length: 4 }, () => new Worker(source, { eval: true, workerData: memory }));
await Promise.all(workers.map((worker) => new Promise((resolve, reject) => worker.once("message", resolve).once("error", reject))));
console.log([...new Float64Array(memory, 8, 2)], new Int32Array(memory, 0, 1)[0], isMainThread);
```

```text
▶ [ 80000, 160000 ] 0 true
```

Рівно 80 000 і рівно вдвічі більше поруч. `compareExchange` — «якщо там `0`, постав `1`, і скажи, що було»: перевірка й запис нерозривні. `wait` присипляє потік, не палячи процесор, — і прокидається, лише якщо значення досі те, яке він бачив.

У браузері головний потік `Atomics.wait` викликати не може: сторінка завмерла б. Там є `Atomics.waitAsync`.

## 17. Атомарні операції: увесь набір

`x[0]++` — це три дії: прочитати, додати, записати. Два потоки можуть прочитати одне й те саме число, і один крок загубиться. `Atomics` робить кожну трійку неподільною. Усі операції, крім `store`, повертають **старе** значення.

| Операція | Що записує |
|---|---|
| `load`, `store` | читання й запис, які не переставить компілятор |
| `add`, `sub` | сума, різниця |
| `and`, `or`, `xor` | побітові |
| `exchange` | нове значення без умови |
| `compareExchange(a, i, очікуване, нове)` | нове, лише якщо там очікуване |
| `wait`, `waitAsync`, `notify` | заснути й розбудити |
| `isLockFree(n)` | чи працює процесор із `n` байтами без замка |
| `pause()` | підказка процесорові: «я кручуся в очікуванні» |

```js
const READY = 0b001;
const BUSY = 0b010;
const flags = new Uint8Array(new SharedArrayBuffer(1));
console.log(Atomics.or(flags, 0, READY), Atomics.or(flags, 0, BUSY), flags[0]);
console.log(Atomics.and(flags, 0, ~BUSY & 0xff), flags[0]);
console.log(Atomics.xor(flags, 0, READY), flags[0], Atomics.isLockFree(4));
```

```text
▶ 0 1 3
▶ 3 1
▶ 1 0 true
```

Прапорці кількох потоків живуть в одному байті, і ніхто не затирає чужого.

**Будь-яку іншу операцію** збирають із `compareExchange`: прочитати, порахувати, записати, якщо ніхто не встиг раніше, інакше — спочатку.

```js
const atomicMax = (array, index, value) => {
  let seen = Atomics.load(array, index);
  while (value > seen) {
    const before = Atomics.compareExchange(array, index, seen, value);
    if (before === seen) return value;
    seen = before;
  }
  return seen;
};
const top = new Int32Array(new SharedArrayBuffer(4));
console.log(atomicMax(top, 0, 7), atomicMax(top, 0, 3), top[0]);
```

```text
▶ 7 7 7
```

## 18. Спільна пам'ять, що росте

`SharedArrayBuffer` теж уміє змінювати розмір, але лише **збільшуватися** методом `grow`: зменшення забрало б пам'ять з-під ніг іншого потоку. Представлення без явної довжини ростуть разом із буфером.

```js
const shared = new SharedArrayBuffer(4, { maxByteLength: 16 });
const view = new Uint8Array(shared);
shared.grow(8);
console.log(view.length, shared.growable, shared.maxByteLength);
try {
  shared.grow(2);
} catch (e) {
  console.log(e.name);
}
const resizable = new ArrayBuffer(4, { maxByteLength: 16 });
const fixed = resizable.transferToFixedLength();
console.log(resizable.detached, fixed.resizable, fixed.byteLength);
```

```text
▶ 8 true 16
▶ RangeError
▶ true false 4
```

`transferToFixedLength()` передає вміст новому буферу й водночас забороняє йому рости.

## 19. Байти в base64 і шістнадцятковий запис

Довго для цього вживали `btoa` з проміжним рядком або `Buffer` у Node. ES2026 дає методи самому `Uint8Array`; вони є в сучасних браузерах і в Node 25+.

```js
const bytes = new TextEncoder().encode("Привіт");
console.log(bytes.toBase64(), bytes.toHex());
console.log(bytes.toBase64({ alphabet: "base64url", omitPadding: true }));
const target = new Uint8Array(4);
console.log(target.setFromHex("cafebabe00"), target);
console.log(new TextDecoder().decode(Uint8Array.fromBase64("0J/RgNC40LLRltGC")));
```

```text
▶ 0J/RgNC40LLRltGC d09fd180d0b8d0b2d196d182
▶ 0J_RgNC40LLRltGC
▶ { read: 8, written: 4 } Uint8Array(4) [ 202, 254, 186, 190 ]
▶ Привіт
```

`setFromHex` і `setFromBase64` пишуть у готовий масив і кажуть, скільки прочитано й записано: так декодують довгий потік шматками. У Node 24 те саме робить `Buffer.from(text, "base64")`.

## 20. `DataView`: повний перелік

Кожен тип має пару `get…`/`set…`: `Int8`, `Uint8`, `Int16`, `Uint16`, `Int32`, `Uint32`, `BigInt64`, `BigUint64`, `Float16`, `Float32`, `Float64`. У багатобайтових останній аргумент `true` означає «молодший байт спершу», а без нього порядок **зворотний** до того, що вживають типізовані масиви на звичайних процесорах.

```js
const v = new DataView(new ArrayBuffer(16));
v.setInt8(0, -1);
v.setInt32(4, -2, true);
v.setBigInt64(8, -3n, true);
console.log(v.getUint8(0), v.getInt32(4, true), v.getInt32(4), v.getBigInt64(8, true));
```

```text
▶ 255 -2 -16777217 -3n
```

Методи пошуку (`findIndex`, `findLastIndex`, `lastIndexOf`, `some`, `reduceRight`) і `toLocaleString` у типізованих масивів працюють так само, як у звичайних.

## Кілька способів зрозуміти

**1. Як окуляри для байтів.** `ArrayBuffer` — це просто байти. Типізований масив — окуляри, крізь які ці байти видно як числа певного розміру. Можна надягти кілька пар окулярів на ті самі байти й побачити їх по-різному: як вісім `Uint8`, два `Uint32` чи один `Float64`.

**2. Як масив у C.** `Float32Array(n)` — те саме, що `float arr[n]` у C: фіксований розмір, один тип, суцільна пам'ять, переповнення цілих «загортається». `subarray` — це вказівник на середину масиву, `set` — `memmove`, `DataView` — читання полів структури з явним порядком байтів.

**3. Як контракт з «зовнішнім світом».** GPU, WebAssembly, файлові формати й мережеві протоколи говорять байтами, а не об'єктами JavaScript. Типізовані масиви — спосіб підготувати дані в тому вигляді, в якому їх чекає інша сторона, без перетворень.

**4. Як оптимізація пам'яті.** Мільйон дробових чисел у `Float64Array` займає рівно 8 МБ поза купою, у `Float32Array` — 4 МБ. Звичайний масив тих самих чисел займає близько 8 МБ лише доти, доки V8 тримає його як `PACKED_DOUBLE`: один рядок чи об'єкт — і кожне число стане окремим об'єктом у купі. Масив об'єктів `{ v }` на мільйон елементів займає близько 56 МБ. Коли даних багато й вони однорідні, типізований масив — найкомпактніше й найпередбачуваніше представлення.

### Ключовий приклад: тисяча вимірювань датчика — трьома способами

Час (секунди, зростає), температура з точністю 0,1 °C, код стану 0–3.

```js
const samples = Array.from({ length: 1000 }, (_, i) => ({ time: 1_700_000_000 + i * 10, temperature: Math.round(200 + 50 * Math.sin(i / 50)) / 10, state: i % 4 }));

const json = new TextEncoder().encode(JSON.stringify(samples));

const RECORD = 7;
const packed = new DataView(new ArrayBuffer(samples.length * RECORD));
samples.forEach(({ time, temperature, state }, i) => {
  packed.setUint32(i * RECORD, time);
  packed.setInt16(i * RECORD + 4, Math.round(temperature * 10));
  packed.setUint8(i * RECORD + 6, state);
});
const readPacked = (i) => ({ time: packed.getUint32(i * RECORD), temperature: packed.getInt16(i * RECORD + 4) / 10, state: packed.getUint8(i * RECORD + 6) });

const columns = { start: samples[0].time, step: 10, temperature: new Int8Array(samples.length), state: new Uint8Array(samples.length / 4), base: Math.round(samples[0].temperature * 10) };
samples.reduce((previous, { temperature, state }, i) => {
  const now = Math.round(temperature * 10);
  columns.temperature[i] = now - previous;
  columns.state[i >> 2] |= state << ((i & 3) * 2);
  return now;
}, columns.base);
const readColumns = () => {
  let t = columns.base;
  return samples.map((_, i) => ({ time: columns.start + i * columns.step, temperature: (t += columns.temperature[i]) / 10, state: (columns.state[i >> 2] >> ((i & 3) * 2)) & 3 }));
};
console.log("json:", json.length, "records:", packed.byteLength, "columns:", columns.temperature.byteLength + columns.state.byteLength);
console.log(JSON.stringify(samples.map((_, i) => readPacked(i))) === JSON.stringify(samples), JSON.stringify(readColumns()) === JSON.stringify(samples));
```

```text
▶ json: 48689 records: 7000 columns: 1250
▶ true true
```

- **JSON** ✓ — читає людина й будь-яка мова, легко додати поле. Найбільший.
- **Записи сталої довжини** ✓ — будь-який за O(1): зсув `i * 7`. Формат треба описати.
- **Стовпці з дельтами** ✓ — найменший, бо схоже лежить поруч. Зате дістати тисячний запис можна, лише пройшовши попередні, а стрибок понад 12,7 °C не вмістився б в `Int8`.

**Урок:** стискає не хитрий код, а **знання про дані**: крок сталий, сусіди близькі, станів чотири. І кожне таке знання — припущення, яке колись можуть порушити.

### Передбачте

1. `new Uint8Array([256, -1, 1.9])`. 2. `new Uint16Array(new Uint8Array([1, 2]))` — скільки елементів? 3. `new Uint16Array(new Uint8Array([1, 2]).buffer)`?

*Міркування:* 1 — `[0, 255, 1]`. 2 — два: скопійовано **значення**. 3 — один: перечитано **байти**, `513` на little-endian.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| записати `256` в `Uint8Array` | тихо стає `0` | обрати ширший тип або перевіряти діапазон |
| очікувати `push` | `TypeError: push is not a function` | виділити буфер потрібного розміру або рости вручну |
| `Uint8Array.map((x) => x * 2)` з великими результатами | переповнення в тому самому типі | `Array.from(ta, fn)` або ширший тип результату |
| змінити `subarray`, думаючи, що це копія | змінюється оригінал | `slice` для копії |
| тримати малий `subarray` від великого буфера | великий буфер не звільняється | `slice` для довгоживучих шматків |
| `new Uint32Array(buffer, 2)` | `RangeError` вирівнювання | `DataView` або кратний зсув |
| читати мережеві дані через `Uint16Array` | неправильний порядок байтів | `DataView` з явним `littleEndian` |
| `String.fromCharCode(...bytes)` для UTF-8 | зламана кирилиця, переповнення стека на великих масивах | `TextDecoder` |
| працювати з буфером після `postMessage(..., [buf])` | буфер від'єднаний, довжина 0 | передавати копію або більше не використовувати |
| `buf.buffer` у Node без `byteOffset` | захоплюються чужі байти з пулу | `buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)` |
| `c[i]++` у `SharedArrayBuffer` з кількох потоків | втрачені оновлення | `Atomics.add` |
| `Float32Array` для грошей чи точних обчислень | похибка вже в 7-му знаку | `Float64Array`, цілі в мінімальних одиницях або `BigInt64Array` |

## Шпаргалка

```js
new ArrayBuffer(bytes, { maxByteLength })  buf.resize(n)  buf.slice(a, b)  buf.transfer()  buf.detached
new Uint8Array(n | arrayLike | iterable | typedArray)  new Uint8Array(buffer, byteOffset, length)  T.of(...)  T.from(it, fn)
T.BYTES_PER_ELEMENT  ta.buffer  ta.byteOffset  ta.byteLength  ta.length
ta.set(source, offset)  ta.subarray(a, b)  ta.slice(a, b)  ta.fill(v)  ta.sort()  ta.toSorted()  ta.with(i, v)
new DataView(buffer, offset, length)  dv.getUint16(off, littleEndian)  dv.setFloat32(off, v, littleEndian)
new TextEncoder().encode(str)  new TextDecoder("utf-8", { fatal }).decode(bytes, { stream })
structuredClone(x, { transfer: [buf] })  postMessage(x, [buf])
new SharedArrayBuffer(n)  Atomics.add/sub/load/store/compareExchange/wait/notify
цілі: mod 2^bits   Clamped: 0..255, .5 → парне   Float32: Math.fround   BigInt64: лише bigint
```

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що виведе код?

```js
console.log([Int8Array, Uint16Array, Float32Array, Float64Array, BigUint64Array].map((T) => T.BYTES_PER_ELEMENT));
```

**2.** Що виведе код?

```js
const a = new Uint8Array(3);
a[0] = 256;
a[1] = -1;
a[2] = 257.9;
console.log(a);
```

**3.** Що виведе код?

```js
console.log(Uint8ClampedArray.of(300, -5, 1.5, 2.5, 3.5, 254.5));
```

**4.** Що виведе код?

```js
console.log(Int8Array.of(127, 128, 200, -129, -128));
```

**5.** Що виведе код?

```js
const t = new Float32Array(2);
t[0] = 0.1;
t[1] = 1 / 3;
console.log(t[0] === 0.1, t[0], Math.fround(1 / 3) === t[1]);
```

**6.** Що виведе код?

```js
const t = new Int16Array(2);
t[2] = 5;
t.push?.(1);
console.log(t.length, t[2], typeof t.push, Array.isArray(t), ArrayBuffer.isView(t));
```

**7.** Що виведе код?

```js
console.log(Uint8Array.of(10, 9, 100, 1).sort(), [10, 9, 100, 1].sort());
```

**8.** Що виведе код?

```js
const a = Uint8Array.of(100, 200);
console.log(a.map((x) => x * 2), Array.from(a, (x) => x * 2), [...a].map((x) => x * 2));
```

**9.** Що виведе код?

```js
const a = new Uint8Array([1.7, "3", null, undefined, true, [5], "x"]);
console.log(a);
```

**10.** Що виведе код?

```js
const big = new BigInt64Array(2);
big[0] = 2n ** 63n;
big[1] = -1n;
console.log(big, new BigUint64Array(big.buffer)[1]);
```

**11.** Що виведе код?

```js
console.log(Float16Array.of(1.0001, 0.1, 65504, 65520, 70000));
```

**12.** Що виведе код?

```js
const t = Uint8Array.of(1, 2);
const c = structuredClone(t);
c[0] = 9;
console.log(JSON.stringify(t), String(t), c.constructor.name, t[0]);
```

**13.** Що виведе код?

```js
console.log(new Uint8Array(3).fill(-1), Float64Array.of(NaN).includes(NaN), Float64Array.of(NaN).indexOf(NaN));
```

**14.** Що виведе код?

```js
console.log(Object.isFrozen(Object.freeze(new Uint8Array(0))));
Object.freeze(new Uint8Array(1));
```

### Рівень 2. Буфери й представлення

**15.** Що виведе код?

```js
const buf = new ArrayBuffer(4);
const u8 = new Uint8Array(buf);
const u32 = new Uint32Array(buf);
u8[0] = 1;
u8[3] = 1;
console.log(u32[0], u32[0].toString(16));
```

**16.** Що виведе код?

```js
const data = Uint8Array.of(1, 2, 3, 4);
const s = data.slice(1, 3);
const w = data.subarray(1, 3);
w[0] = 50;
s[1] = 60;
console.log(data, s, w, w.byteOffset);
```

**17.** Що виведе код?

```js
const buf = new ArrayBuffer(12);
for (const make of [() => new Float64Array(buf), () => new Float64Array(buf, 4), () => new Float64Array(buf, 0, 1), () => new Int32Array(buf, 4)]) {
  try {
    console.log(make().length);
  } catch (e) {
    console.log(e.name);
  }
}
```

**18.** Що виведе код?

```js
const t = new Uint8Array(5);
t.set([1, 2, 3]);
t.set(t.subarray(0, 3), 2);
console.log(t);
t.set([9], 4);
try {
  t.set([1, 2], 4);
} catch (e) {
  console.log(e.name);
}
console.log(t);
```

**19.** Що виведе код?

```js
const dv = new DataView(new ArrayBuffer(4));
dv.setUint16(0, 0x0102);
dv.setUint16(2, 0x0102, true);
console.log(new Uint8Array(dv.buffer), dv.getUint16(0, true), dv.getInt8(0), dv.getUint32(0).toString(16));
```

**20.** Що виведе код?

```js
const dv = new DataView(new ArrayBuffer(4));
dv.setInt16(0, -1);
console.log(dv.getUint16(0), dv.getInt8(1), dv.getUint8(1));
try {
  dv.getFloat32(1);
} catch (e) {
  console.log(e.name);
}
```

**21.** Що виведе код?

```js
const b = new ArrayBuffer(2, { maxByteLength: 6 });
const track = new Uint16Array(b);
const fixed = new Uint16Array(b, 0, 1);
b.resize(6);
track[2] = 7;
console.log(track.length, fixed.length, b.byteLength);
b.resize(0);
console.log(track.length, fixed.length);
```

**22.** Що виведе код?

```js
const buf = Uint8Array.of(1, 2, 3).buffer;
const view = new Uint8Array(buf);
const moved = buf.transfer();
console.log(buf.byteLength, buf.detached, view.length, new Uint8Array(moved));
```

**23.** Що виведе код?

```js
const a = Float32Array.of(1, 2);
const b = new Float64Array(a);
const c = new Float64Array(a.buffer);
b[0] = 9;
console.log(a, b, c.length);
```

**24.** Що виведе код?

```js
const enc = new TextEncoder().encode("ї€😀");
console.log(enc.length, "ї€😀".length, Array.from(enc.subarray(0, 2), (b) => b.toString(16)));
console.log(new TextDecoder().decode(enc.subarray(0, 4)).length);
```

**25.** Що виведе код?

```js
const parts = [Uint8Array.of(1, 2), Uint8Array.of(3), Uint8Array.of(4, 5, 6)];
const total = parts.reduce((n, p) => n + p.length, 0);
const out = new Uint8Array(total);
let offset = 0;
for (const p of parts) {
  out.set(p, offset);
  offset += p.length;
}
console.log(out, out.byteLength);
```

**26.** Що виведе код?

```js
const t = Int8Array.of(5, -3, 0);
console.log(t.toSorted(), t.with(0, 200), t.toReversed(), t.at(-1), t.join("|"));
console.log(t.toSorted().constructor.name, t.filter((x) => x).constructor.name);
```

**27.** Що виведе код?

```js
const buf = Uint8Array.of(1, 2, 3, 4).buffer;
const copy = buf.slice(1, 3);
new Uint8Array(copy)[0] = 99;
console.log(new Uint8Array(buf), new Uint8Array(copy), copy.byteLength);
```

**28.** Що виведе код?

```js
const all = Uint8Array.of(1, 2, 3, 4, 5, 6);
const part = all.subarray(2, 4);
console.log(new Uint8Array(part.buffer).length, new Uint8Array(part.buffer, part.byteOffset, part.length));
console.log(new DataView(part.buffer, part.byteOffset).getUint8(0));
```

**29.** Що виведе код?

```js
const a = Buffer.from("ab");
const b = Buffer.from("cd");
const c = Buffer.alloc(2);
console.log(a.buffer === b.buffer, a.buffer === c.buffer, b.byteOffset - a.byteOffset, a.buffer.byteLength);
```

**30.** Що виведе код?

```js
const t = Uint16Array.of(1, 2, 3);
const u8 = new Uint8Array(t.buffer);
console.log(u8.length, t.byteLength, t.length, new Uint16Array(u8).length);
```

### Рівень 3. Питання

**31.** Чим `ArrayBuffer` відрізняється від типізованого масиву і навіщо розділяти ці поняття?

**32.** Коли використовувати `DataView`, а коли типізований масив?

**33.** Що таке порядок байтів (endianness) і коли про нього треба думати?

**34.** Чому `subarray` може спричинити витік пам'яті, а `slice` — ні?

**35.** Що відбувається з буфером при передачі через `postMessage(data, [buffer])` і навіщо це?

**36.** Чому `c[i]++` у `SharedArrayBuffer` з кількох потоків дає неправильний результат і що робить `Atomics`?

### Рівень 4. Практика

**37.** Напишіть `concatTyped(...arrays)`, що об'єднує типізовані масиви одного типу в новий масив того самого типу. Для порожнього виклику — `TypeError`.

**38.** Напишіть клас `GrowableFloat64` з методами `push(value)`, `at(i)`, властивістю `length` і геттером `view`, що повертає `subarray` заповненої частини. Ємність починається з 2 і подвоюється при заповненні. Виведіть ємність після кожного `push` для 5 значень.

**39.** Напишіть `toHex(bytes)` і `fromHex(str)` для `Uint8Array` без `Buffer`. `fromHex` кидає `SyntaxError` для непарної довжини або нешістнадцяткових символів.

**40.** Опишіть заголовок повідомлення бінарного протоколу: `version` (Uint8), `type` (Uint8), `length` (Uint32, big-endian), `timestamp` (Float64, little-endian). Напишіть `encodeHeader(obj)` і `decodeHeader(buffer)` через `DataView` та перевірте, що розкодування повертає вихідний об'єкт.

**41.** Напишіть `invert(pixels)`, що інвертує кольори RGBA-зображення в `Uint8ClampedArray` (`255 - канал` для R, G, B; альфа без змін) на місці, і `brighten(pixels, delta)`, що повертає новий масив з доданою яскравістю (переповнення обрізається завдяки типу).

**42.** Реалізуйте кільцевий буфер `RingBuffer` для чисел на `Float64Array` фіксованої ємності: `push(v)` перезаписує найстаріше значення, коли буфер повний; `toArray()` повертає значення від найстарішого до найновішого; `average()` — середнє. Покажіть роботу для ємності 3 і п'яти значень.

**43.** Напишіть `utf8ByteLength(str)`, що рахує кількість байтів UTF-8 без `TextEncoder` (за кодовими точками: до `0x7F` — 1, до `0x7FF` — 2, до `0xFFFF` — 3, інакше 4), і перевірте результат порівнянням з `TextEncoder` на кількох рядках.

**44.** Напишіть `histogram(bytes)`, що повертає `Uint32Array(256)` з кількістю входжень кожного значення байта, і `mostCommon(bytes)` — найчастіший байт. Перевірте на байтах UTF-8 рядка `"banana"`.

**45.** Напишіть `swapEndian16(u16)`, що на місці міняє порядок байтів у кожному елементі `Uint16Array` (через `Uint8Array` на тому самому буфері), і порівняйте результат з читанням через `DataView`.

**46.** Напишіть `packBits(bools)`, що пакує масив булевих значень у `Uint8Array` (8 значень на байт, біт 0 — перший елемент), і `unpackBits(bytes, length)`. Перевірте на 10 значеннях.

**47.** Порівняйте пам'ять для мільйона чисел у трьох формах: `Float64Array`, звичайний масив чисел і масив об'єктів `{ v }`. Для типізованого масиву вимірюйте приріст `process.memoryUsage().arrayBuffers`, для решти — `heapUsed` після збирання сміття (запуск з `--expose-gc`). Виведіть округлені мегабайти.

**48.** Порахуйте атомарно в `SharedArrayBuffer` кількість простих чисел до 200 000, розділивши діапазон між чотирма воркерами: кожен воркер додає свою кількість через `Atomics.add`. Виведіть результат і чи дорівнює він 17 984.

**49.** Напишіть `readUtf8Stream(chunks)`, що декодує масив шматків `Uint8Array`, які можуть розрізати символ UTF-8 навпіл, через один `TextDecoder` з `{ stream: true }`. Порівняйте з наївним декодуванням кожного шматка окремо для рядка `"Привіт, світ"`, розрізаного по 3 байти.

**50.** Реалізуйте `movingAverage(values, window)` для `Float64Array`, що повертає новий `Float64Array` довжини `values.length - window + 1` за O(n) (ковзна сума замість підсумовування кожного вікна).

### Рівень 5. Глибше

**51.** Скільки байтів займе `{ a: uint8, b: uint32, c: uint8 }` з вирівнюванням і скільки в кращому порядку?

```js
const size = (list) => {
  let o = 0;
  for (const s of list) o = Math.ceil(o / s) * s + s;
  const m = Math.max(...list);
  return Math.ceil(o / m) * m;
};
console.log(size([1, 4, 1]), size([4, 1, 1]));
```

**52.** Чи little-endian цей процесор?

```js
console.log(new Uint8Array(Uint16Array.of(1).buffer)[0] === 1);
```

**53.** Прочитайте розміри PNG із перших 24 байтів.

```js
const png = Uint8Array.from([
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 2, 128, 0, 0, 1, 224,
]);
const info = (bytes) => {
  const v = new DataView(bytes.buffer, bytes.byteOffset);
  if (v.getUint32(0) !== 0x89504e47) throw new Error("Not a PNG");
  return [v.getUint32(16), v.getUint32(20)];
};
console.log(info(png));
```

**54.** Чому `new DataView(bytes.buffer)` у Node часто читає не те?

```js
const pool = new Uint8Array([9, 9, 1, 2]);
const part = pool.subarray(2);
console.log(
  new DataView(part.buffer).getUint8(0),
  new DataView(part.buffer, part.byteOffset, part.byteLength).getUint8(0),
);
```

**55.** Чи відрізняє `Float64Array` `-0` від `0` і що з `NaN`?

```js
const f = Float64Array.of(-0, NaN);
console.log(Object.is(f[0], -0), f.includes(NaN), f.indexOf(NaN), new Int32Array(f).join());
```

**56.** Перемішайте канали: RGBA → BGRA на місці через `Uint32Array`.

```js
const px = Uint8Array.of(1, 2, 3, 255, 4, 5, 6, 255);
const w = new Uint32Array(px.buffer);
for (let i = 0; i < w.length; i++) {
  const v = w[i];
  w[i] = (v & 0xff00ff00) | ((v & 0xff) << 16) | ((v >>> 16) & 0xff);
}
console.log(px.join());
```

**57.** Скільки байтів займе varint для 127, 128, 16383, 16384?

```js
const len = (n) => {
  let c = 1;
  while (n > 127) {
    n = Math.floor(n / 128);
    c++;
  }
  return c;
};
console.log([127, 128, 16383, 16384].map(len));
```

**58.** Base64 власноруч для `Uint8Array`.

```js
const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const base64 = (b) => {
  let s = "";
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    s +=
      A[n >> 18] +
      A[(n >> 12) & 63] +
      (i + 1 < b.length ? A[(n >> 6) & 63] : "=") +
      (i + 2 < b.length ? A[n & 63] : "=");
  }
  return s;
};
const bytes = new TextEncoder().encode("Tea!");
console.log(base64(bytes), base64(bytes) === Buffer.from(bytes).toString("base64"));
```

**59.** Навіщо в замку третій стан «хтось чекає»?

**60.** Що виведе код?

```js
const a = new Int32Array(new SharedArrayBuffer(4));
console.log(Atomics.add(a, 0, 5), Atomics.sub(a, 0, 2), Atomics.exchange(a, 0, 9), Atomics.compareExchange(a, 0, 1, 7), a[0]);
```

**61.** Чому `SharedArrayBuffer` не можна зменшити?

### Відповіді

1. `▶ [ 1, 2, 4, 8, 8 ]`

2. `▶ Uint8Array(3) [ 0, 255, 1 ]`

3. `▶ Uint8ClampedArray(6) [ 255, 0, 2, 2, 4, 254 ]`

4. `▶ Int8Array(5) [ 127, -128, -56, 127, -128 ]`

5. `▶ false 0.10000000149011612 true`

6. `▶ 2 undefined undefined false true`

7. `▶ Uint8Array(4) [ 1, 9, 10, 100 ] [ 1, 10, 100, 9 ]`

8. `▶ Uint8Array(2) [ 200, 144 ] [ 200, 400 ] [ 200, 400 ]`

9. Результат:

   ```text
   ▶ Uint8Array(7) [
   ▶   1, 3, 0, 0,
   ▶   1, 5, 0
   ▶ ]
   ```

10. `▶ BigInt64Array(2) [ -9223372036854775808n, -1n ] 18446744073709551615n`

11. `▶ Float16Array(5) [ 1, 0.0999755859375, 65504, Infinity, Infinity ]`

12. `▶ {"0":1,"1":2} 1,2 Uint8Array 1`

13. `▶ Uint8Array(3) [ 255, 255, 255 ] true -1`

14. Результат:

   ```text
   ▶ true
   💥 TypeError: Cannot freeze array buffer views with elements
   ```

15. `▶ 16777217 1000001`

16. `▶ Uint8Array(4) [ 1, 50, 3, 4 ] Uint8Array(2) [ 2, 60 ] Uint8Array(2) [ 50, 3 ] 1`

17. Результат:

   ```text
   ▶ RangeError
   ▶ RangeError
   ▶ 1
   ▶ 2
   ```

18. Результат:

   ```text
   ▶ Uint8Array(5) [ 1, 2, 1, 2, 3 ]
   ▶ RangeError
   ▶ Uint8Array(5) [ 1, 2, 1, 2, 9 ]
   ```

19. `▶ Uint8Array(4) [ 1, 2, 2, 1 ] 513 1 1020201`

20. Результат:

   ```text
   ▶ 65535 -1 255
   ▶ RangeError
   ```

21. Результат:

   ```text
   ▶ 3 1 6
   ▶ 0 0
   ```

22. `▶ 0 true 0 Uint8Array(3) [ 1, 2, 3 ]`

23. `▶ Float32Array(2) [ 1, 2 ] Float64Array(2) [ 9, 2 ] 1`

24. Результат:

   ```text
   ▶ 9 4 [ 'd1', '97' ]
   ▶ 2
   ```

25. `▶ Uint8Array(6) [ 1, 2, 3, 4, 5, 6 ] 6`

26. Результат:

   ```text
   ▶ Int8Array(3) [ -3, 0, 5 ] Int8Array(3) [ -56, -3, 0 ] Int8Array(3) [ 0, -3, 5 ] 0 5|-3|0
   ▶ Int8Array Int8Array
   ```

27. `▶ Uint8Array(4) [ 1, 2, 3, 4 ] Uint8Array(2) [ 99, 3 ] 2`

28. Результат:

   ```text
   ▶ 6 Uint8Array(2) [ 3, 4 ]
   ▶ 3
   ```

29. `▶ true false 8 8192`

30. `▶ 6 6 3 6`

31. `ArrayBuffer` — це лише блок байтів без інтерпретації: у нього немає індексів, він не знає, що в ньому лежить. Типізований масив — представлення (view), яке трактує байти буфера як числа одного типу: його `buffer`, `byteOffset` і `length` задають, яку частину буфера й як читати. Розділення дає змогу дивитися на ті самі дані по-різному без копіювання (заголовок через `DataView`, тіло через `Float32Array`), передавати буфер між потоками чи в WebAssembly, вирізати частину через `subarray` за O(1) й читати файли та мережеві пакети, де в одному блоці лежать поля різних типів.

32. Типізований масив — для однорідних даних (масив пікселів, вершин, семплів): швидкий доступ за індексом, вирівняна пам'ять, порядок байтів процесора (на практиці little-endian). `DataView` — для структур зі змішаними полями й довільними зсувами: заголовки файлів (BMP, WAV, ZIP), мережеві протоколи, бінарна серіалізація. У нього кожне читання явно вказує тип, зсув у байтах і порядок байтів, а вирівнювання не потрібне. Типова комбінація: розібрати заголовок через `DataView`, а дані після нього — через типізований масив на тому самому буфері.

33. Багатобайтове число можна записати старшим байтом уперед (big-endian, «мережевий порядок») або молодшим (little-endian, як у x86 і ARM). Типізовані масиви використовують порядок процесора, тож усередині однієї машини проблем немає. Думати про порядок треба, коли байти приходять ззовні або йдуть назовні: мережеві протоколи, файлові формати, обмін з іншими платформами. Там формат визначає порядок явно, і читати слід через `DataView` з потрібним прапорцем `littleEndian`. Читання таких даних через `Uint16Array` чи `Uint32Array` дасть правильний результат лише випадково.

34. `subarray` створює нове представлення того самого `ArrayBuffer`: це O(1) і без копіювання, але представлення посилається на весь буфер. Поки живе хоч одне представлення, збирач сміття не може звільнити буфер, навіть якщо використовується лише кілька байтів з мегабайта. Так буває, коли з великого файла чи мережевого пакета зберігають маленький шматок у кеші. `slice` копіює потрібні байти в новий маленький буфер, і великий можна звільнити. Правило: `subarray` для тимчасової роботи всередині функції, `slice` для того, що зберігається надовго.

35. Буфер у списку передачі (transfer list) не копіюється, а переходить у власність одержувача: потік-одержувач отримує новий `ArrayBuffer` на тій самій пам'яті, а в відправника буфер стає від'єднаним (`detached`): `byteLength` дорівнює 0, представлення мають довжину 0, `slice` кидає `TypeError`. Так великі обсяги (кадри відео, аудіо, результати обчислень) передаються між головним потоком і воркерами за O(1) без копіювання й без подвоєння пам'яті. Якщо дані потрібні обом потокам одночасно, використовують `SharedArrayBuffer` з `Atomics`, а якщо потрібна незалежна копія — передають без transfer list (тоді працює структурне клонування).

36. `c[i]++` — це три кроки: прочитати значення, додати одиницю, записати. Якщо два потоки одночасно прочитали `5`, обидва запишуть `6`, і одне оновлення втратиться. Крім того, без синхронізації процесор і компілятор можуть переставляти операції з пам'яттю, тож інший потік може бачити записи в неочікуваному порядку. `Atomics.add`, `sub`, `compareExchange`, `exchange` виконують читання-зміну-запис як одну неподільну операцію, а `load` і `store` гарантують видимість і порядок. `Atomics.wait` і `notify` дозволяють потоку заснути до зміни значення (замки, черги між потоками).

37. Один з розв'язків:

   ```js
   function concatTyped(...arrays) {
     if (arrays.length === 0) throw new TypeError("at least one array is required");
     const Type = arrays[0].constructor;
     const out = new Type(arrays.reduce((n, a) => n + a.length, 0));
     let offset = 0;
     for (const a of arrays) {
       out.set(a, offset);
       offset += a.length;
     }
     return out;
   }

   console.log(concatTyped(Float32Array.of(1.5), Float32Array.of(2, 3)), concatTyped(new Uint8Array(0)));
   try {
     concatTyped();
   } catch (e) {
     console.log(e.name);
   }
   ```

   Перевірка:

   ```text
   ▶ Float32Array(3) [ 1.5, 2, 3 ] Uint8Array(0) []
   ▶ TypeError
   ```

38. Один з розв'язків:

   ```js
   class GrowableFloat64 {
     #data = new Float64Array(2);
     #length = 0;

     push(value) {
       if (this.#length === this.#data.length) {
         const next = new Float64Array(this.#data.length * 2);
         next.set(this.#data);
         this.#data = next;
       }
       this.#data[this.#length++] = value;
       return this.#length;
     }

     at(i) {
       const index = i < 0 ? this.#length + i : i;
       return index >= 0 && index < this.#length ? this.#data[index] : undefined;
     }

     get length() {
       return this.#length;
     }

     get capacity() {
       return this.#data.length;
     }

     get view() {
       return this.#data.subarray(0, this.#length);
     }
   }

   const g = new GrowableFloat64();
   const caps = [];
   for (const v of [1.5, 2, 3, 4, 5]) {
     g.push(v);
     caps.push(g.capacity);
   }
   console.log(caps, g.length, g.at(-1), g.at(9), g.view);
   ```

   Перевірка:

   ```text
   ▶ [ 2, 2, 4, 4, 8 ] 5 5 undefined Float64Array(5) [ 1.5, 2, 3, 4, 5 ]
   ```

39. Один з розв'язків:

   ```js
   function toHex(bytes) {
     return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
   }

   function fromHex(str) {
     if (str.length % 2 !== 0 || /[^0-9a-f]/i.test(str)) throw new SyntaxError("invalid hex string");
     const out = new Uint8Array(str.length / 2);
     for (let i = 0; i < out.length; i++) out[i] = parseInt(str.slice(i * 2, i * 2 + 2), 16);
     return out;
   }

   const bytes = Uint8Array.of(0, 15, 16, 255);
   console.log(toHex(bytes), fromHex("000f10ff"), fromHex("ABcd"));
   for (const bad of ["abc", "zz"]) {
     try {
       fromHex(bad);
     } catch (e) {
       console.log(e.name);
     }
   }
   ```

   Перевірка:

   ```text
   ▶ 000f10ff Uint8Array(4) [ 0, 15, 16, 255 ] Uint8Array(2) [ 171, 205 ]
   ▶ SyntaxError
   ▶ SyntaxError
   ```

40. Один з розв'язків:

   ```js
   const HEADER_SIZE = 14;

   function encodeHeader({ version, type, length, timestamp }) {
     const buffer = new ArrayBuffer(HEADER_SIZE);
     const dv = new DataView(buffer);
     dv.setUint8(0, version);
     dv.setUint8(1, type);
     dv.setUint32(2, length);
     dv.setFloat64(6, timestamp, true);
     return buffer;
   }

   function decodeHeader(buffer) {
     const dv = new DataView(buffer);
     return {
       version: dv.getUint8(0),
       type: dv.getUint8(1),
       length: dv.getUint32(2),
       timestamp: dv.getFloat64(6, true),
     };
   }

   const header = { version: 2, type: 7, length: 70000, timestamp: 1765411200.25 };
   const encoded = encodeHeader(header);
   console.log(Array.from(new Uint8Array(encoded, 0, 6)));
   console.log(decodeHeader(encoded));
   ```

   Перевірка:

   ```text
   ▶ [ 2, 7, 0, 1, 17, 112 ]
   ▶ { version: 2, type: 7, length: 70000, timestamp: 1765411200.25 }
   ```

41. Один з розв'язків:

   ```js
   function invert(pixels) {
     for (let i = 0; i < pixels.length; i += 4) {
       pixels[i] = 255 - pixels[i];
       pixels[i + 1] = 255 - pixels[i + 1];
       pixels[i + 2] = 255 - pixels[i + 2];
     }
     return pixels;
   }

   function brighten(pixels, delta) {
     const out = new Uint8ClampedArray(pixels.length);
     for (let i = 0; i < pixels.length; i++) out[i] = i % 4 === 3 ? pixels[i] : pixels[i] + delta;
     return out;
   }

   const img = Uint8ClampedArray.of(0, 100, 250, 255, 10, 20, 30, 128);
   console.log(brighten(img, 20));
   console.log(invert(img));
   ```

   Перевірка:

   ```text
   ▶ Uint8ClampedArray(8) [
   ▶   20, 120, 255, 255,
   ▶   30,  40,  50, 128
   ▶ ]
   ▶ Uint8ClampedArray(8) [
   ▶   255, 155,   5, 255,
   ▶   245, 235, 225, 128
   ▶ ]
   ```

42. Один з розв'язків:

   ```js
   class RingBuffer {
     #data;
     #start = 0;
     #size = 0;

     constructor(capacity) {
       this.#data = new Float64Array(capacity);
     }

     push(value) {
       const capacity = this.#data.length;
       if (this.#size < capacity) {
         this.#data[(this.#start + this.#size) % capacity] = value;
         this.#size++;
       } else {
         this.#data[this.#start] = value;
         this.#start = (this.#start + 1) % capacity;
       }
     }

     toArray() {
       return Array.from({ length: this.#size }, (_, i) => this.#data[(this.#start + i) % this.#data.length]);
     }

     average() {
       return this.#size === 0 ? NaN : this.toArray().reduce((a, b) => a + b, 0) / this.#size;
     }
   }

   const rb = new RingBuffer(3);
   for (const v of [10, 20, 30, 40, 50]) {
     rb.push(v);
     console.log(rb.toArray(), rb.average());
   }
   ```

   Перевірка:

   ```text
   ▶ [ 10 ] 10
   ▶ [ 10, 20 ] 15
   ▶ [ 10, 20, 30 ] 20
   ▶ [ 20, 30, 40 ] 30
   ▶ [ 30, 40, 50 ] 40
   ```

43. Один з розв'язків:

   ```js
   function utf8ByteLength(str) {
     let bytes = 0;
     for (const ch of str) {
       const cp = ch.codePointAt(0);
       bytes += cp <= 0x7f ? 1 : cp <= 0x7ff ? 2 : cp <= 0xffff ? 3 : 4;
     }
     return bytes;
   }

   const encoder = new TextEncoder();
   for (const s of ["abc", "Київ", "€", "😀a", ""]) {
     console.log(JSON.stringify(s), utf8ByteLength(s), utf8ByteLength(s) === encoder.encode(s).length);
   }
   ```

   Перевірка:

   ```text
   ▶ "abc" 3 true
   ▶ "Київ" 8 true
   ▶ "€" 3 true
   ▶ "😀a" 5 true
   ▶ "" 0 true
   ```

44. Один з розв'язків:

   ```js
   function histogram(bytes) {
     const counts = new Uint32Array(256);
     for (const b of bytes) counts[b]++;
     return counts;
   }

   function mostCommon(bytes) {
     const counts = histogram(bytes);
     let best = 0;
     for (let b = 1; b < 256; b++) if (counts[b] > counts[best]) best = b;
     return best;
   }

   const bytes = new TextEncoder().encode("banana");
   const h = histogram(bytes);
   console.log(h["a".charCodeAt(0)], h["n".charCodeAt(0)], h["b".charCodeAt(0)], String.fromCharCode(mostCommon(bytes)));
   ```

   Перевірка:

   ```text
   ▶ 3 2 1 a
   ```

45. Один з розв'язків:

   ```js
   function swapEndian16(u16) {
     const bytes = new Uint8Array(u16.buffer, u16.byteOffset, u16.byteLength);
     for (let i = 0; i < bytes.length; i += 2) [bytes[i], bytes[i + 1]] = [bytes[i + 1], bytes[i]];
     return u16;
   }

   const values = Uint16Array.of(0x0102, 0xabcd);
   const dv = new DataView(values.buffer);
   const bigEndianRead = [dv.getUint16(0), dv.getUint16(2)];
   swapEndian16(values);
   console.log(Array.from(values, (v) => v.toString(16)), bigEndianRead.map((v) => v.toString(16)));
   ```

   Перевірка:

   ```text
   ▶ [ '201', 'cdab' ] [ '201', 'cdab' ]
   ```

46. Один з розв'язків:

   ```js
   function packBits(bools) {
     const out = new Uint8Array(Math.ceil(bools.length / 8));
     bools.forEach((b, i) => {
       if (b) out[i >> 3] |= 1 << (i & 7);
     });
     return out;
   }

   function unpackBits(bytes, length) {
     return Array.from({ length }, (_, i) => (bytes[i >> 3] & (1 << (i & 7))) !== 0);
   }

   const flags = [true, false, true, true, false, false, false, true, true, false];
   const packed = packBits(flags);
   console.log(packed, unpackBits(packed, flags.length).every((b, i) => b === flags[i]));
   ```

   Перевірка:

   ```text
   ▶ Uint8Array(2) [ 141, 1 ] true
   ```

47. Один з розв'язків:

   ```js
   const mb = (bytes) => Math.round(bytes / 1e6);
   globalThis.gc();
   const m0 = process.memoryUsage();
   const typed = new Float64Array(1_000_000).fill(0.5);
   const m1 = process.memoryUsage();
   const plain = Array.from({ length: 1_000_000 }, () => 0.5);
   globalThis.gc();
   const m2 = process.memoryUsage();
   const objects = Array.from({ length: 1_000_000 }, () => ({ v: 0.5 }));
   globalThis.gc();
   const m3 = process.memoryUsage();
   console.log("Float64Array:", mb(m1.arrayBuffers - m0.arrayBuffers), "MB");
   console.log("number[]:", mb(m2.heapUsed - m1.heapUsed), "MB");
   console.log("{ v }[]:", mb(m3.heapUsed - m2.heapUsed), "MB");
   console.log(typed.length + plain.length + objects.length);
   ```

   Перевірка:

   ```text
   ▶ Float64Array: 8 MB
   ▶ number[]: 8 MB
   ▶ { v }[]: 56 MB
   ▶ 3000000
   ```

48. Один з розв'язків:

   ```js
   import { Worker } from "node:worker_threads";

   const shared = new SharedArrayBuffer(4);
   const total = new Int32Array(shared);
   const code = `
     const { workerData } = require("node:worker_threads");
     const [from, to, sab] = workerData;
     const isPrime = (n) => {
       if (n < 2) return false;
       for (let d = 2; d * d <= n; d++) if (n % d === 0) return false;
       return true;
     };
     let count = 0;
     for (let n = from; n < to; n++) if (isPrime(n)) count++;
     Atomics.add(new Int32Array(sab), 0, count);
   `;
   const limit = 200_000;
   const parts = 4;
   await Promise.all(
     Array.from({ length: parts }, (_, i) => {
       const from = Math.floor((limit * i) / parts);
       const to = Math.floor((limit * (i + 1)) / parts);
       return new Promise((resolve) => new Worker(code, { eval: true, workerData: [from, to, shared] }).on("exit", resolve));
     }),
   );
   console.log(Atomics.load(total, 0), Atomics.load(total, 0) === 17984);
   ```

   Перевірка:

   ```text
   ▶ 17984 true
   ```

49. Один з розв'язків:

   ```js
   function readUtf8Stream(chunks) {
     const decoder = new TextDecoder();
     let text = "";
     for (const chunk of chunks) text += decoder.decode(chunk, { stream: true });
     return text + decoder.decode();
   }

   const bytes = new TextEncoder().encode("Привіт, світ");
   const chunks = [];
   for (let i = 0; i < bytes.length; i += 3) chunks.push(bytes.subarray(i, i + 3));
   const naive = chunks.map((c) => new TextDecoder().decode(c)).join("");
   console.log(readUtf8Stream(chunks));
   console.log(naive.includes("�"), naive === "Привіт, світ");
   ```

   Перевірка:

   ```text
   ▶ Привіт, світ
   ▶ true false
   ```

50. Один з розв'язків:

   ```js
   function movingAverage(values, window) {
     if (window < 1 || window > values.length) throw new RangeError("bad window");
     const out = new Float64Array(values.length - window + 1);
     let sum = 0;
     for (let i = 0; i < window; i++) sum += values[i];
     out[0] = sum / window;
     for (let i = window; i < values.length; i++) {
       sum += values[i] - values[i - window];
       out[i - window + 1] = sum / window;
     }
     return out;
   }

   console.log(movingAverage(Float64Array.of(1, 2, 3, 4, 5, 6), 3));
   console.log(movingAverage(Float64Array.of(10, 20), 2));
   try {
     movingAverage(Float64Array.of(1), 2);
   } catch (e) {
     console.log(e.name);
   }
   ```

   Перевірка:

   ```text
   ▶ Float64Array(4) [ 2, 3, 4, 5 ]
   ▶ Float64Array(1) [ 15 ]
   ▶ RangeError
   ```

51. `▶ 12 8`

52. `▶ true`

   Молодший байт першим — little-endian. Так на x86 і на всіх звичних ARM.

53. `▶ [ 640, 480 ]`

   У PNG порядок big-endian, як за замовчуванням у `DataView`. `byteOffset` потрібен: масив може бути вікном у більший буфер.

54. `▶ 9 1`

   `Buffer` у Node нерідко є вікном у спільний буфер. Завжди передавайте `byteOffset` і `byteLength`.

55. `▶ true true -1 0,0`

56. `▶ 3,2,1,255,6,5,4,255`

   Чотири байти за одну дію. Код спирається на little-endian.

57. `▶ [ 1, 2, 2, 3 ]`

58. `▶ VGVhIQ== true`

   Три байти (24 біти) стають чотирма літерами по 6 бітів, тому текст довший на третину.

59. Щоб `release` не будив нікого даремно. `notify` — дорогий виклик операційної системи; якщо ніхто не чекає, досить записати нуль.

60. `▶ 0 5 3 9 9`

   Кожна операція повернула старе значення, а остання нічого не записала: там було 9, а не 1.

61. Інший потік може саме зараз читати кінець буфера. Зменшення вимагало б зупинити всі потоки; зростання нікому не шкодить.
