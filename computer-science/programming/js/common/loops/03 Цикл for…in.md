# Цикл for…in

`for…in` перебирає **ключі** об'єкта: назви властивостей, а не значення. Він старший за решту способів, уміє більше, ніж зазвичай треба, і саме через це дивує: заглядає в прототипи, дає рядки замість чисел, має свій порядок. Знати його слід, щоб читати чужий код і розуміти, чому в новому майже завжди пишуть `Object.entries`.

Пов'язані нотатки: [[04 Цикл for…of]], [[01 Цикли for, while і do…while]], [Object.md](../data-structures/Object/Object.md), [Symbol.md](../data-structures/Symbol/Symbol.md), [[Цикли у JavaScript — зміст]].

## 1. Що він дає

```js
const user = { name: "Olena", age: 30 };
for (const key in user) console.log(key, user[key], typeof key);
```

```text
name Olena string
age 30 string
```

Змінна отримує **рядок**. Значення беруть через дужки: `user[key]`. Запис `user.key` шукав би властивість із назвою `key`.

## 2. Хто потрапляє в обхід

Три умови: ключ — рядок, властивість **перелічувана**, і вона є в самому об'єкті **або десь у прототипах**.

```js
const base = { inherited: 1 };
const o = Object.create(base);
o.own = 2;
o[Symbol("s")] = 3;
Object.defineProperty(o, "hidden", { value: 4, enumerable: false });
const seen = [];
for (const key in o) seen.push(key);
console.log(seen, Object.keys(o), Reflect.ownKeys(o));
```

```text
[ 'own', 'inherited' ] [ 'own' ] [ 'own', 'hidden', Symbol(s) ]
```

| Спосіб | Власні | Успадковані | Неперелічувані | Символи |
|---|---|---|---|---|
| `for…in` | так | **так** | ні | ні |
| `Object.keys`, `values`, `entries` | так | ні | ні | ні |
| `Object.getOwnPropertyNames` | так | ні | так | ні |
| `Object.getOwnPropertySymbols` | так | ні | так | лише вони |
| `Reflect.ownKeys` | так | ні | так | так |

Методи класу в обхід не потрапляють: вони неперелічувані. А от метод, дописаний у прототип присвоєнням, — потрапляє:

```js
class Modern { method() {} }
function Old() {}
Old.prototype.method = function () {};
const count = (o) => { let n = 0; for (const _ in o) n++; return n; };
console.log(count(new Modern()), count(new Old()));
```

```text
0 1
```

## 3. Лише власні ключі

```js
const defaults = { theme: "light" };
const settings = Object.assign(Object.create(defaults), { lang: "uk" });
for (const key in settings) {
  if (!Object.hasOwn(settings, key)) continue;
  console.log(key);
}
for (const [key, value] of Object.entries(settings)) console.log(key, value);
```

```text
lang
lang uk
```

Перший варіант — класична форма з перевіркою, другий — сучасна заміна. `Object.hasOwn` надійніший за `settings.hasOwnProperty(key)`: працює для об'єктів без прототипу і для тих, що мають власну властивість із такою назвою.

## 4. Порядок

Спершу ключі, схожі на індекси, за зростанням, потім решта рядків у порядку додавання. Після власних ідуть ключі прототипу, без тих, що вже були.

```js
const o = { b: 1, 10: 1, a: 1, 2: 1, "-1": 1, "01": 1 };
const keys = [];
for (const k in o) keys.push(k);
console.log(keys);
```

```text
[ '2', '10', 'b', 'a', '-1', '01' ]
```

`"-1"` і `"01"` — звичайні рядки: індексом вважається лише запис невід'ємного цілого без зайвих знаків. Тому словник із числовими ідентифікаторами «сам сортується», і порядок вставки в ньому втрачено. Потрібен порядок — беріть `Map`.

## 5. Чому не для масивів

```js
const list = ["a", "b"];
list.extra = "oops";
Array.prototype.customLast = function () { return this.at(-1); };
for (const i in list) console.log(i, typeof i, i + 1);
delete Array.prototype.customLast;
```

```text
0 string 01
1 string 11
extra string extra1
customLast string customLast1
```

Чотири біди в одному прикладі:

- індекс — рядок, тож `i + 1` склеює: `"0" + 1 → "01"`;
- в обхід потрапляють сторонні властивості масиву;
- і те, що хтось дописав у `Array.prototype`;
- дірки пропускаються, а не дають `undefined`.

Для масивів — `for…of`, а якщо потрібен індекс, `list.entries()`.

## 6. Рядки, числа, порожнеча

```js
for (const i in "hi") console.log(i);
for (const k in 42) console.log("never", k);
for (const k in null) console.log("never", k);
for (const k in undefined) console.log("never", k);
console.log("done");
```

```text
0
1
done
```

`for…in` мовчки пропускає `null` і `undefined`, а `for…of` на них падає. Зручно, але ховає помилку: замість «даних немає» програма поводиться, ніби дані порожні.

## 7. Зміни під час обходу

- Видалений ключ, до якого ще не дійшли, **не з'явиться**.
- Доданий ключ **може** з'явитися, а може й ні: стандарт цього не обіцяє.
- Змінити чи видалити **поточний** ключ безпечно.

```js
const o = { a: 1, b: 2, c: 3 };
const visited = [];
for (const k in o) {
  visited.push(k);
  if (k === "a") delete o.b;
}
console.log(visited, o);
```

```text
[ 'a', 'c' ] { a: 1, c: 3 }
```

Коли змін більше, спочатку зніміть копію ключів: `for (const k of Object.keys(o))`.

## 8. Де він справді доречний

- **Налагодження:** показати все, що видно на об'єкті разом зі спадком.
- **Старі бібліотеки й об'єкти середовища**, де властивості лежать у прототипі геттерами: наприклад, `for (const k in performance.timing)`; `Object.keys` там порожній.
- **«Чи є хоч щось»** без створення масиву:

```js
const isEmpty = (o) => {
  for (const key in o) if (Object.hasOwn(o, key)) return false;
  return true;
};
console.log(isEmpty({}), isEmpty({ a: 1 }), isEmpty(Object.create({ inherited: 1 })));
```

```text
true false true
```

`Object.keys(o).length === 0` простіше й для звичайних об'єктів не гірше.

## Ключовий приклад: подвоїти всі ціни

Дано `{ tea: 10, cake: 25 }`, треба новий об'єкт із подвоєними значеннями.

**Спосіб 1. `for…in`.**

```js
const prices = { tea: 10, cake: 25 };
const doubled = {};
for (const key in prices) if (Object.hasOwn(prices, key)) doubled[key] = prices[key] * 2;
console.log(doubled, prices);
```

```text
{ tea: 20, cake: 50 } { tea: 10, cake: 25 }
```

**Спосіб 2. `for…of` по парах.**

```js
const prices = { tea: 10, cake: 25 };
const doubled = {};
for (const [name, price] of Object.entries(prices)) doubled[name] = price * 2;
console.log(doubled);
```

```text
{ tea: 20, cake: 50 }
```

**Спосіб 3. Перетворення.**

```js
const prices = { tea: 10, cake: 25 };
console.log(Object.fromEntries(Object.entries(prices).map(([name, price]) => [name, price * 2])));
```

```text
{ tea: 20, cake: 50 }
```

**Урок:** у першому способі треба пам'ятати про прототип, у другому пам'ятати нічого. Третій зручний, коли перетворення одне й коротке.

## Кілька способів зрозуміти

- **Бейджі на дверях.** `for…in` читає таблички на кабінетах, `for…of` заходить усередину. Табличка завжди напис, навіть якщо на ній число.
- **Сімейний альбом.** Обхід показує ваші фото, а потім — батьків, бо не питає, чиї вони.
- **Мнемоніка.** *in* — «які ключі **в** об'єкті» (як оператор `in`), *of* — «елементи **з** послідовності».

## Передбачте

```js
const o = { x: 1 };
Object.prototype.y = 2;
const inLoop = [];
for (const k in o) inLoop.push(k);
delete Object.prototype.y;
console.log(inLoop, "toString" in o);
```

```text
[ 'x', 'y' ] true
```

*Міркування:* `y` перелічувана, бо дописана присвоєнням, і тепер вона в кожному `for…in` програми. `toString` теж успадкована, але неперелічувана, тому оператор `in` її бачить, а цикл — ні.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `for…in` по масиву | рядкові індекси, зайві ключі | `for…of`, `entries()` |
| `o.key` замість `o[key]` | `undefined` | дужки |
| Без `Object.hasOwn` | ключі прототипу | `Object.entries` |
| Покладатися на порядок чисел | сортуються самі | `Map` |
| Чекати символів | їх немає | `Reflect.ownKeys` |
| Дописувати в `Object.prototype` | ламає всі обходи | `defineProperty` з `enumerable: false`, а краще не робити |

## Коротко

| Треба | Запис |
|---|---|
| Ключі | `for (const k of Object.keys(o))` |
| Ключі й значення | `for (const [k, v] of Object.entries(o))` |
| Разом зі спадком | `for (const k in o)` |
| Усе власне | `Reflect.ownKeys(o)` |
| Чи порожній | `Object.keys(o).length === 0` |

## Задачі для закріплення

### Рівень 1. Прочитати

**1.** Що виведе код?

```js
for (const x in ["a", "b"]) console.log(x);
```

**2.** Що виведе код?

```js
let sum = 0;
for (const i in [10, 20, 30]) sum += i;
console.log(sum);
```

**3.** Що виведе код?

```js
const keys = [];
for (const k in { c: 1, 1: 1, b: 1, 0: 1 }) keys.push(k);
console.log(keys.join());
```

**4.** Що виведе код?

```js
const list = [1, , 3];
let turns = 0;
for (const _ in list) turns++;
let of = 0;
for (const _ of list) of++;
console.log(turns, of);
```

**5.** Що станеться з `for (const k in null) {}` і `for (const k of null) {}`?

**6.** Що виведе код?

```js
class A { x = 1; get y() { return 2; } }
const keys = [];
for (const k in new A()) keys.push(k);
console.log(keys);
```

### Рівень 2. Зрозуміти

**7.** Чому `for (const k in new Map([["a", 1]]))` не дає нічого?

**8.** Що виведе код?

```js
const parent = { a: 1, b: 1 };
const child = Object.create(parent, { a: { value: 2, enumerable: false } });
const keys = [];
for (const k in child) keys.push(k);
console.log(keys);
```

**9.** Чому бібліотеки, що дописують методи в `Array.prototype`, ламали чужі сайти?

**10.** Що виведе код?

```js
const o = { a: 1 };
for (const k in o) o[k + "!"] = 1;
console.log(Object.keys(o).length);
```

**11.** Чим `Object.hasOwn(o, k)` кращий за `o.hasOwnProperty(k)`?

**12.** Чи однаковий порядок у `for…in` і `Object.keys` для власних ключів?

### Рівень 3. Написати

**13.** Порахуйте суму значень об'єкта трьома способами.

**14.** Обміняйте ключі й значення місцями.

**15.** Перелічіть усі ключі разом зі спадком і скажіть, звідки кожен.

**16.** Поверніть різницю двох плоских об'єктів: які ключі додано, видалено, змінено.

**17.** Розгорніть вкладений об'єкт у шляхи: `{ a: { b: 1 } }` → `{ "a.b": 1 }`.

### Рівень 4. Глибше

**18.** Що виведе код?

```js
const p = new Proxy({ a: 1, b: 2 }, {
  ownKeys: () => ["a", "b", "ghost"],
  getOwnPropertyDescriptor: (t, k) => (k === "a" ? undefined : Reflect.getOwnPropertyDescriptor(t, k)),
});
const seen = [];
for (const k in p) seen.push(k);
console.log(seen, Object.keys(p));
```

**19.** Чому рушій робить `for…in` швидким для звичайних об'єктів?

**20.** Чому в `for…in` не з'являються символи?

**21.** Як зробити обхід ключів, на який не впливає забруднений прототип, якщо даних не контролюєте?

### Відповіді

1. Вивід:

   ```text
   0
   1
   ```

   Індекси, до того ж рядками.

2. `0012` — число плюс рядок дає рядок: `0`, потім `"00"`, `"001"`, `"0012"`.

3. `0,1,c,b`

4. `2 3` — `for…in` пропускає дірку, `for…of` дає замість неї `undefined`.

5. Перший мовчки не виконає жодного оберту, другий кине `TypeError`.

6. `[ 'x' ]` — поле — власна властивість, геттер лежить у прототипі й неперелічуваний.

7. Записи `Map` — не властивості об'єкта, а внутрішні дані. Потрібен `for…of`.

8. `[ 'b' ]` — неперелічувана `a` нащадка затінює батьківську, тож її немає зовсім.

9. Дописаний присвоєнням метод перелічуваний і з'являється в кожному `for…in` по масивах.

10. `2` — у V8 додані ключі не відвідуються, інакше цикл був би вічним. Стандарт цього не гарантує.

11. Працює для `Object.create(null)`, де методу немає, і коли об'єкт має власний ключ `hasOwnProperty`.

12. Так, стандарт вимагає збігу.

13. Один з розв'язків:

   ```js
   const o = { a: 1, b: 2, c: 3 };
   let s1 = 0;
   for (const k in o) if (Object.hasOwn(o, k)) s1 += o[k];
   let s2 = 0;
   for (const v of Object.values(o)) s2 += v;
   const s3 = Object.values(o).reduce((a, b) => a + b, 0);
   console.log(s1, s2, s3);
   ```

   ```text
   6 6 6
   ```

14. Один з розв'язків:

   ```js
   const invert = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [v, k]));
   console.log(invert({ a: 1, b: 2 }));
   ```

   ```text
   { '1': 'a', '2': 'b' }
   ```
   Однакові значення злилися б: переможе останнє.

15. Один з розв'язків:

   ```js
   const origins = (o) => {
     const result = {};
     for (const k in o) {
       let owner = o;
       let depth = 0;
       while (!Object.hasOwn(owner, k)) {
         owner = Object.getPrototypeOf(owner);
         depth++;
       }
       result[k] = depth;
     }
     return result;
   };
   console.log(origins(Object.create({ a: 1, b: 1 }, { c: { value: 1, enumerable: true } })));
   ```

   ```text
   { c: 0, a: 1, b: 1 }
   ```

16. Один з розв'язків:

   ```js
   const diff = (before, after) => {
     const result = { added: [], removed: [], changed: [] };
     for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
       if (!Object.hasOwn(before, k)) result.added.push(k);
       else if (!Object.hasOwn(after, k)) result.removed.push(k);
       else if (!Object.is(before[k], after[k])) result.changed.push(k);
     }
     return result;
   };
   console.log(diff({ a: 1, b: 2, c: 3 }, { a: 1, b: 5, d: 4 }));
   ```

   ```text
   { added: [ 'd' ], removed: [ 'c' ], changed: [ 'b' ] }
   ```

17. Один з розв'язків:

   ```js
   const flatten = (o, prefix = "", out = {}) => {
     for (const [k, v] of Object.entries(o)) {
       const path = prefix ? `${prefix}.${k}` : k;
       if (v !== null && typeof v === "object") flatten(v, path, out);
       else out[path] = v;
     }
     return out;
   };
   console.log(flatten({ a: { b: 1, c: { d: 2 } }, e: null }));
   ```

   ```text
   { 'a.b': 1, 'a.c.d': 2, e: null }
   ```

18. `[ 'b' ] [ 'b' ]` — цикл питає про кожен ключ дескриптор. Для `a` його приховали, для `ghost` немає, лишився `b`.

19. Перелік ключів зберігається разом із прихованим класом (enum cache). Об'єкти однакової форми беруть готовий список; словниковий режим або перелічувані властивості в прототипі вимикають це.

20. Символи задумано як ключі, що не заважають старому коду. Якби старі обходи їх бачили, додавання протоколів (`Symbol.iterator`) ламало б програми.

21. `Object.keys` або `Reflect.ownKeys`, а словник із чужими ключами тримати в `Map` чи `Object.create(null)`.
