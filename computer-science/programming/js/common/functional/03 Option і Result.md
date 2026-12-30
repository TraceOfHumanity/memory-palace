# Option і Result

`TypeError: Cannot read properties of undefined` — це не помилка в рядку, де впало. Це функція десь раніше **не сказала**, що результату може не бути. `Option` і `Result` кажуть це в самому значенні: далі не пройти, не вирішивши, що робити з невдачею.

Пов'язані нотатки: [[05 Композиція і функції вищого порядку]] (ланцюг успіхів), [помилки](../errors.md), [[01 Функціональне мислення]], [[04 Моноїди, функтори, монади]], [[Функціональне програмування — зміст]].

---

## 1. Два роди невдач

- **Очікувана**: користувача немає, пошта з помилкою, картку відхилено. Це **відповідь**, її повертають.
- **Несподівана**: база впала, у коді помилка. Це **виняток**, його кидають і ловлять на краю.

`throw` не видно в описі функції. Повернене значення — видно, і його важко не помітити.

## 2. Result

```js
const ok = (value) => ({ ok: true, value });
const err = (error) => ({ ok: false, error });
const parseAge = (text) => {
  const n = Number(text);
  if (text.trim() === "" || !Number.isInteger(n)) return err({ type: "not-a-number", text });
  if (n < 0 || n > 150) return err({ type: "out-of-range", n });
  return ok(n);
};
for (const t of ["30", "abc", "200"]) {
  const r = parseAge(t);
  console.log(r.ok ? `age ${r.value}` : r.error);
}
```

```text
age 30
{ type: 'not-a-number', text: 'abc' }
{ type: 'out-of-range', n: 200 }
```

Помилка — теж **варіант** із полем `type`, а не рядок: інтерфейс сам вибере текст і мову.

Для більшості проєктів цього об'єкта й `if (!r.ok) return r` вистачає. Методи додають, коли ланцюгів багато:

```js
class Result {
  #ok;
  #value;
  constructor(ok, value) {
    this.#ok = ok;
    this.#value = value;
  }
  static ok = (v) => new Result(true, v);
  static err = (e) => new Result(false, e);
  map(f) { return this.#ok ? Result.ok(f(this.#value)) : this; }
  mapErr(f) { return this.#ok ? this : Result.err(f(this.#value)); }
  andThen(f) { return this.#ok ? f(this.#value) : this; }
  orElse(f) { return this.#ok ? this : f(this.#value); }
  match({ ok, err }) { return this.#ok ? ok(this.#value) : err(this.#value); }
}
const users = new Map([["ann", { name: "Ann", managerId: "bo" }], ["bo", { name: "Bo" }]]);
const find = (id) => (users.has(id) ? Result.ok(users.get(id)) : Result.err(`no user ${id}`));
const managerName = (id) => find(id).andThen((u) => find(u.managerId)).map((u) => u.name).match({ ok: (n) => n, err: (e) => `(${e})` });
console.log(managerName("ann"), managerName("bo"), managerName("eve"));
```

```text
Bo (no user undefined) (no user eve)
```

- `map` — функція **не може** провалитися.
- `andThen` — функція сама повертає `Result`.
- `match` — єдиний вихід, і обидва випадки доведеться назвати.

## 3. Option

Коли причина не важлива: просто є або немає. У JavaScript цю роль грають `undefined`, `?.` і `??`:

```js
const city = (user) => user?.address?.city?.toUpperCase() ?? "unknown";
console.log(city({ address: { city: "Kyiv" } }), city(null), city({}));
const first = (list, test) => list.find(test);
console.log(first([1, undefined, 3], (x) => x === undefined), first([1], (x) => x > 5));
```

```text
KYIV unknown unknown
undefined undefined
```

Останній рядок показує межу: «знайдено `undefined`» і «не знайдено» нерозрізненні. Там, де `undefined` — законне значення, потрібна справжня коробка:

```js
const some = (value) => ({ some: true, value });
const none = { some: false };
const findOption = (list, test) => {
  const i = list.findIndex(test);
  return i === -1 ? none : some(list[i]);
};
console.log(findOption([1, undefined], (x) => x === undefined), findOption([1], (x) => x > 5));
```

```text
{ some: true, value: undefined } { some: false }
```

Ітератори роблять саме так: `{ done, value }`. А для решти вбудованого `undefined` досить.

## 4. Зібрати всі помилки

`andThen` зупиняється на **першій**. Формі потрібні всі:

```js
const ok = (value) => ({ ok: true, value });
const err = (...errors) => ({ ok: false, errors });
const all = (fields) => {
  const entries = Object.entries(fields);
  const errors = entries.flatMap(([k, r]) => (r.ok ? [] : r.errors.map((e) => `${k}: ${e}`)));
  return errors.length ? err(...errors) : ok(Object.fromEntries(entries.map(([k, r]) => [k, r.value])));
};
const text = (s) => (s.trim() ? ok(s.trim()) : err("is empty"));
const integer = (s) => (/^\d+$/.test(s) ? ok(Number(s)) : err("must be a number"));
const parseForm = (f) => all({ name: text(f.name), age: integer(f.age) });
console.log(parseForm({ name: " Ann ", age: "30" }));
console.log(parseForm({ name: "", age: "x" }));
```

```text
{ ok: true, value: { name: 'Ann', age: 30 } }
{ ok: false, errors: [ 'name: is empty', 'age: must be a number' ] }
```

**Залежні** кроки — ланцюгом: другий потребує результату першого. **Незалежні** — разом. Так само `await` один за одним проти `Promise.all`.

## 5. Міст до винятків і промісів

```js
const attempt = (f, toError = (e) => e) => {
  try {
    return { ok: true, value: f() };
  } catch (e) {
    return { ok: false, error: toError(e) };
  }
};
console.log(attempt(() => JSON.parse('{"a":1}')));
console.log(attempt(() => JSON.parse("{"), () => "bad-json"));
const attemptAsync = async (f, expected) => {
  try {
    return { ok: true, value: await f() };
  } catch (error) {
    if (!expected(error)) throw error;
    return { ok: false, error };
  }
};
const isTimeout = (e) => e.name === "TimeoutError";
console.log((await attemptAsync(async () => { throw new DOMException("slow", "TimeoutError"); }, isTimeout)).ok);
await attemptAsync(async () => null.x, isTimeout).catch((e) => console.log("bug:", e.name));
```

```text
{ ok: true, value: { a: 1 } }
{ ok: false, error: 'bad-json' }
false
bug: TypeError
```

Перетворюйте на `Result` лише **очікуване**. Загорнути все підряд означає сховати справжні помилки в коді: `TypeError` тихо стане «не вдалося».

`async`-функція, що повертає `Result`, має три кінці: успіх, очікувана невдача, виняток. Це нормально, поки кожен має свій зміст.

## 6. Не забути випадок

```js
const unreachable = (x) => { throw new TypeError(`unhandled case ${JSON.stringify(x)}`); };
const message = (e) => {
  switch (e.type) {
    case "not-found": return `Немає товару ${e.id}`;
    case "sold-out": return `Лишилося ${e.left}`;
    default: return unreachable(e);
  }
};
console.log(message({ type: "sold-out", left: 2 }));
try {
  message({ type: "blocked" });
} catch (e) {
  console.log(e.message);
}
```

```text
Лишилося 2
unhandled case {"type":"blocked"}
```

У TypeScript параметр `unreachable` має тип `never`: забутий випадок не дасть зібрати програму.

## Ключовий приклад: замовити товар

Кроки: розібрати → знайти → перевірити залишок → оплатити.

**Спосіб 1. Винятки.** `throw new SoldOut()`. Щасливий шлях чистий, але з опису функції не видно, що саме вона кидає, а `catch` унизу ловить і чужі помилки.

**Спосіб 2. `null`.** Чотири різні причини — одна відповідь «не вийшло».

**Спосіб 3. `Result` з раннім поверненням:**

```js
const ok = (value) => ({ ok: true, value });
const err = (type, data) => ({ ok: false, error: { type, ...data } });
const products = new Map([["TEA", { price: 5, left: 3 }]]);
const parse = (b) => (typeof b.sku === "string" && Number.isInteger(b.count) && b.count > 0 ? ok(b) : err("invalid"));
const find = (sku) => (products.has(sku) ? ok(products.get(sku)) : err("not-found", { sku }));
const charge = async (sum) => (sum <= 10 ? ok({ id: "p1", sum }) : err("declined"));
const order = async (body) => {
  const input = parse(body);
  if (!input.ok) return input;
  const product = find(input.value.sku);
  if (!product.ok) return product;
  if (product.value.left < input.value.count) return err("sold-out", { left: product.value.left });
  return charge(product.value.price * input.value.count);
};
const status = { invalid: 400, "not-found": 404, "sold-out": 409, declined: 402 };
for (const b of [{ sku: "TEA", count: 2 }, { sku: "TEA" }, { sku: "X", count: 1 }, { sku: "TEA", count: 9 }, { sku: "TEA", count: 3 }]) {
  const r = await order(b);
  console.log(r.ok ? 201 : status[r.error.type]);
}
```

```text
201
400
404
409
402
```

Без жодної бібліотеки, і кожну причину видно.

**Урок:** `Result` — не про методи, а про чесний опис: «ось чим це може скінчитися».

## Кілька способів зрозуміти

- **Посилка з віконцем.** Видно, що всередині — річ чи повідомлення «немає на складі», — ще до відкриття.
- **Дві колії.** Успіх їде однією, невдача переходить на другу й далі не зупиняється.
- **Список щонайбільше з одного.** `Option` — масив довжини 0 або 1: `flatMap` на ньому поводиться як `andThen`.

## Передбачте

```js
const parse = (s) => (Number.isNaN(Number(s)) ? [] : [Number(s)]);
console.log(["1", "x", "3"].flatMap(parse));
console.log([["1", "x"].flatMap(parse)].map((l) => l.length));
```

```text
[ 1, 3 ]
[ 1 ]
```

*Міркування:* порожній масив — «немає», масив з одного — «є». `flatMap` викинув невдачі й розгорнув решту.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Ловити все в `Result` | сховані `TypeError` | лише очікуване |
| `error: "щось не так"` | не розрізнити | варіант із `type` |
| Забули перевірити `ok` | `undefined` далі | типи, лінтер |
| `if (r.value)` | `0` і `""` — «невдача» | `if (r.ok)` |
| Ланцюг для форми | одна помилка за раз | зібрати всі |
| `Result` для помилок у коді | зайвий шум | виняток |

## Шпаргалка

| Треба | Засіб |
|---|---|
| Може не бути | `undefined`, `?.`, `??` |
| Може не вийти, причина важлива | `{ ok, value }` / `{ ok, error }` |
| Крок за кроком | раннє повернення або `andThen` |
| Усі помилки разом | зібрати й об'єднати |
| Готова бібліотека | `neverthrow`, `effect` |

## Задачі для закріплення

### Рівень 1. Основи

**1.** Виняток чи `Result`: неправильний пароль; обрив бази; `null` там, де його не може бути; купон прострочено?

**2.** `map` чи `andThen`: `parseInt` після успіху; запит, що може не знайти?

**3.** Що не так: `const age = parseAge(s).value ?? 18`?

### Рівень 2. Розібратися

**4.** Що виведе код?

```js
const ok = (value) => ({ ok: true, value });
const map = (r, f) => (r.ok ? ok(f(r.value)) : r);
const half = (n) => (n % 2 ? { ok: false, error: "odd" } : ok(n / 2));
console.log(map(ok(4), half));
```

**5.** Чому `Promise` — не зовсім `Result`?

**6.** `Promise.all` чи `Promise.allSettled`, щоб показати всі помилки форми?

**7.** Як повернути кілька результатів, частина з яких невдалі?

### Рівень 3. Написати

**8.** `partition(results)`.

**9.** Перетворити масив `Result` на `Result` з масивом: перша невдача перемагає.

**10.** «Do-запис» через генератор: писати ланцюг, наче звичайний код.

### Відповіді

1. `Result`; виняток; виняток; `Result`.

2. `map`, якщо крок завжди вдається; `andThen`, якщо він сам повертає `Result`.

3. Помилку проковтнуто: «abc» стало вісімнадцятьма. Замовчування доречне для **відсутнього**, а не для хибного.

4. `{ ok: true, value: { ok: true, value: 2 } }` — `Result` у `Result`. Тут потрібен `andThen`.

5. Причина відмови не має опису й може бути чим завгодно, зокрема помилкою в коді. І проміс — ще й про час.

6. `allSettled`: перше здається на першій відмові.

7. Розділити: `{ done: […], failed: […] }`. Одна невдача не має знищувати решту, якщо справи незалежні.

8. Один з розв'язків:

   ```js
   const partition = (results) => ({
     values: results.filter((r) => r.ok).map((r) => r.value),
     errors: results.filter((r) => !r.ok).map((r) => r.error),
   });
   console.log(partition([{ ok: true, value: 1 }, { ok: false, error: "x" }, { ok: true, value: 0 }]));
   ```

   ```text
   { values: [ 1, 0 ], errors: [ 'x' ] }
   ```

9. Один з розв'язків:

   ```js
   const sequence = (results) => {
     const failed = results.find((r) => !r.ok);
     return failed ?? { ok: true, value: results.map((r) => r.value) };
   };
   console.log(sequence([{ ok: true, value: 1 }, { ok: true, value: 2 }]), sequence([{ ok: true, value: 1 }, { ok: false, error: "x" }]), sequence([]));
   ```

   ```text
   { ok: true, value: [ 1, 2 ] } { ok: false, error: 'x' } { ok: true, value: [] }
   ```

10. Один з розв'язків:

   ```js
   const ok = (value) => ({ ok: true, value });
   const err = (error) => ({ ok: false, error });
   const run = (f) => {
     const it = f();
     let step = it.next();
     while (!step.done) {
       if (!step.value.ok) {
         it.return();
         return step.value;
       }
       step = it.next(step.value.value);
     }
     return ok(step.value);
   };
   const divide = (a, b) => (b === 0 ? err("division by zero") : ok(a / b));
   const calc = (a, b, c) => run(function* () {
     const x = yield divide(a, b);
     const y = yield divide(x, c);
     return x + y;
   });
   console.log(calc(8, 2, 2), calc(8, 0, 2));
   ```

   ```text
   { ok: true, value: 6 } { ok: false, error: 'division by zero' }
   ```
   Так само працює `await`: `yield` віддає коробку, а повертається вміст.
