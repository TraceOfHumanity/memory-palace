# Вбудовані тести Node

Для тестів колись треба було обрати бібліотеку, налаштування й перетворювач. Тепер досить `node --test`: запуск, перевірки, підміни, час, покриття вже в коробці. Для бібліотеки, скрипта чи невеликої служби цього вистачає.

Пов'язані нотатки: [[Vitest — зміст]], [[01 Як влаштований Node]], [[03 Процес, аргументи і сигнали]], [[06 Як проєктувати функції]], [модулі](../../common/modules.md).

---

## 1. Перший тест

`sum.mjs`

```js
export const sum = (list) => list.reduce((a, b) => a + b, 0);
```

`sum.test.mjs`

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { sum } from "./sum.mjs";
test("adds numbers", () => {
  assert.equal(sum([1, 2, 3]), 6);
});
test("empty list is zero", () => assert.equal(sum([]), 0));
```

```text
$ node --test --test-reporter=dot
..
$ node --test --test-reporter=tap | grep -E "^(ok|not ok|# (tests|pass|fail))"
ok 1 - adds numbers
ok 2 - empty list is zero
# tests 2
# pass 2
# fail 0
```

Файли шукає сам: `*.test.js`, `*-test.js`, `test-*.js`, папка `test`. **Кожен файл — окремий процес**: глобальний стан одного не зіпсує іншого. Код завершення 1, якщо щось упало.

## 2. Перевірки

Завжди `node:assert/strict`: звичайний `assert.equal` порівнює через `==`.

```js
import assert from "node:assert/strict";
const message = (f) => {
  try {
    f();
    return "ok";
  } catch (e) {
    return e.message.split("\n")[0];
  }
};
console.log(message(() => assert.deepEqual({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] })));
console.log(message(() => assert.equal([1], [1])));
console.log(message(() => assert.partialDeepStrictEqual({ id: 1, name: "Ann" }, { name: "Ann" })));
console.log(message(() => assert.throws(() => { throw new RangeError("too big"); }, { name: "RangeError", message: /big/ })));
console.log(message(() => assert.throws(() => {})));
await assert.rejects(async () => { throw new Error("x"); }, /x/);
console.log(message(() => assert.match("order-15", /^order-\d+$/)));
```

```text
ok
Values have same structure but are not reference-equal:
ok
ok
Missing expected exception.
ok
```

`assert.rejects` повертає проміс: без `await` сам тест буде зеленим **завжди**, а пізню відмову Node запише окремо.

## 3. Групи, підготовка, вибір

`a.test.mjs`

```js
import { describe, it, before, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
describe("cart", () => {
  let cart;
  before(() => console.log("before"));
  beforeEach(() => { cart = []; });
  afterEach(() => console.log("size", cart.length));
  it("starts empty", () => assert.equal(cart.length, 0));
  it("adds", () => { cart.push(1); assert.equal(cart.length, 1); });
  it("later", { todo: true });
  it("not on this system", { skip: "needs linux" }, () => {});
});
```

```bash
node a.test.mjs | grep -vE "duration|^ℹ (suites|cancelled)|^$" | sed -E "s/ \([0-9.]+ms\)//"
```

```text
before
size 0
size 1
size 0
▶ cart
  ✔ starts empty
  ✔ adds
  ✔ later # TODO
  ﹣ not on this system # needs linux
✔ cart
ℹ tests 4
ℹ pass 2
ℹ fail 0
ℹ skipped 1
ℹ todo 1
```

Запустити частину: `--test-name-pattern="adds"`, `it.only` разом із `--test-only`. Стежити: `--test --watch`.

`t.after(f)` прибирає ресурс поруч із місцем, де його створено, навіть якщо тест упав.

## 4. Підміни

`a.test.mjs`

```js
import { test } from "node:test";
import assert from "node:assert/strict";
test("spy", (t) => {
  const send = t.mock.fn((to) => `sent ${to}`);
  assert.equal(send("ann"), "sent ann");
  assert.equal(send.mock.callCount(), 1);
  assert.deepEqual(send.mock.calls[0].arguments, ["ann"]);
});
test("replace a method", (t) => {
  const api = { rate: () => 41 };
  t.mock.method(api, "rate", () => 50);
  assert.equal(api.rate(), 50);
  t.mock.reset();
  assert.equal(api.rate(), 41);
});
test("time", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 0 });
  const f = t.mock.fn();
  setTimeout(f, 60000);
  t.mock.timers.tick(59999);
  assert.equal(f.mock.callCount(), 0);
  t.mock.timers.tick(1);
  assert.equal(f.mock.callCount(), 1);
  assert.equal(Date.now(), 60000);
});
```

```bash
node --test --test-reporter=tap | grep -E "^(ok|not ok)|^    (ok|not ok)"
```

```text
ok 1 - spy
ok 2 - replace a method
ok 3 - time
```

Хвилина минула миттєво. `t.mock` сам повертає все на місце після тесту; загальний `mock` — ні.

Підміна цілих модулів (`mock.module`) вимагає прапорця `--experimental-test-module-mocks`. Краще передати залежність параметром: [[06 Як проєктувати функції]].

## 5. Перевірити HTTP

Справжній сервер на випадковому порту — швидко й чесно:

`server.test.mjs`

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
const app = (req, res) => {
  res.statusCode = req.url === "/health" ? 200 : 404;
  res.end(JSON.stringify({ ok: req.url === "/health" }));
};
const start = async (t, handler) => {
  const server = createServer(handler).listen(0);
  t.after(() => server.close());
  await once(server, "listening");
  return `http://localhost:${server.address().port}`;
};
test("health", async (t) => {
  const url = await start(t, app);
  const r = await fetch(`${url}/health`);
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true });
  assert.equal((await fetch(`${url}/nope`)).status, 404);
});
```

```bash
node --test --test-reporter=tap | grep -E "^(ok|not ok)"
```

```text
ok 1 - health
```

## 6. Знімки й покриття

- `t.assert.snapshot(value)` — порівняти зі збереженим; оновити — `--test-update-snapshots`. Для великих сталих результатів, а не замість думки.
- `--experimental-test-coverage` — які рядки виконано. Показує **неперевірене**, але не доводить, що виконане перевірено.

`a.mjs`

```js
export const sign = (n) => {
  if (n < 0) return "minus";
  return "plus";
};
```

`a.test.mjs`

```js
import { test } from "node:test";
import { sign } from "./a.mjs";
test("runs", () => { sign(1); });
```

```bash
node --test --experimental-test-coverage --test-reporter=tap | grep -E "a.mjs|^ok"
```

```text
ok 1 - runs
# a.mjs     | 100.00 |    66.67 |  100.00 |
```

Тест не перевіряє **нічого**, а більшість рядків «покрито».

## 7. `node:test` чи Vitest

| | `node:test` | Vitest |
|---|---|---|
| Встановлення | ні | пакет |
| JSX, Vue, псевдоніми шляхів | ні | так, через Vite |
| DOM | самому | вбудовано |
| Підміна модулів | за прапорцем | зручна |
| Швидкий повтор | є | кращий |

Бібліотека, інструмент, служба на Node — `node:test`. Інтерфейс на React чи Vue — [[Vitest — зміст|Vitest]].

## Ключовий приклад: функція, що надсилає нагадування о дев'ятій

**Спосіб 1. Підмінити глобальний час** через `t.mock.timers`. Працює без зміни коду.

**Спосіб 2. Підмінити модуль пошти.** Крихко: тест знає, що й звідки імпортовано.

**Спосіб 3. Передати залежності:**

`remind.mjs`

```js
export const createReminder = ({ now, send }) => async (users) => {
  if (now().getUTCHours() !== 9) return 0;
  const results = await Promise.allSettled(users.map((u) => send(u.email, "Нагадування")));
  return results.filter((r) => r.status === "fulfilled").length;
};
```

`remind.test.mjs`

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { createReminder } from "./remind.mjs";
const at = (hour) => () => new Date(Date.UTC(2026, 0, 1, hour));
const users = [{ email: "a@example.com" }, { email: "b@example.com" }];
test("silent at other hours", async (t) => {
  const send = t.mock.fn();
  assert.equal(await createReminder({ now: at(8), send })(users), 0);
  assert.equal(send.mock.callCount(), 0);
});
test("one failure does not stop others", async (t) => {
  const send = t.mock.fn(async (to) => { if (to.startsWith("a")) throw new Error("bounced"); });
  assert.equal(await createReminder({ now: at(9), send })(users), 1);
  assert.equal(send.mock.callCount(), 2);
});
```

```bash
node --test --test-reporter=tap | grep -E "^(ok|not ok)"
```

```text
ok 1 - silent at other hours
ok 2 - one failure does not stop others
```

**Урок:** що легше подати залежність ззовні, то менше потрібно магії від тестового інструмента.

## Кілька способів зрозуміти

- **Репетиція.** Підміни — актори на заміну. Перевіряєте сцену, а не біографію актора.
- **Сітка під канатом.** Покриття каже, де сітки немає, а не наскільки вона міцна.
- **Тест — програма.** Дав вхід, порівняв вихід, код завершення сказав решту.

## Передбачте

`a.test.mjs`

```js
import { test } from "node:test";
import assert from "node:assert/strict";
test("forgotten await", () => {
  assert.rejects(async () => "no error at all");
});
test("with await", async () => {
  await assert.rejects(async () => "no error at all");
});
```

```bash
node --test --test-reporter=tap | grep -E "^(ok|not ok|    (ok|not ok)|# (pass|fail))"
```

```text
ok 1 - forgotten await
not ok 2 - with await
# pass 1
# fail 1
```

*Міркування:* без `await` перша перевірка провалюється **після** закінчення тесту. Node помічає таку пізню відмову й звітує про неї окремо, але сам тест позначено успішним.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `node:assert` без `strict` | `1 == "1"` | `node:assert/strict` |
| Немає `await` | тест зелений, помилка деінде | `await assert.rejects` |
| `equal` для об'єктів | завжди різні | `deepEqual` |
| Сталий порт | зіткнення | `listen(0)` |
| Спільні дані між тестами | залежність від порядку | `beforeEach` |
| Незакритий сервер | запуск висить | `t.after` |

## Шпаргалка

| Треба | Запис |
|---|---|
| Запустити | `node --test` |
| Стежити | `node --test --watch` |
| За назвою | `--test-name-pattern="cart"` |
| Підмінити функцію | `t.mock.fn(impl)` |
| Керувати часом | `t.mock.timers.enable()`, `tick(ms)` |
| Покриття | `--experimental-test-coverage` |

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чим `assert.equal` з `node:assert` відрізняється від того ж із `strict`?

```js
import loose from "node:assert";
import strict from "node:assert/strict";
loose.equal(1, "1");
try {
  strict.equal(1, "1");
} catch (e) {
  console.log(e.code);
}
```

**2.** Чому тести в різних файлах не бачать глобальних змінних одне одного?

**3.** Який код завершення, якщо один тест упав?

`a.test.mjs`

```js
import { test } from "node:test";
test("bad", () => { throw new Error("x"); });
```

```bash
node --test > /dev/null; echo $?
```

**4.** Чи доводить 100 % покриття, що код правильний?

### Рівень 2. Розібратися

**5.** Тести проходять, а `node --test` не завершується. Чому?

**6.** Тест проходить сам і падає разом з іншими. Де шукати?

**7.** Навіщо `t.mock.method`, а не `api.rate = () => 50`?

### Рівень 3. Написати

**8.** Таблиця випадків одним циклом.

**9.** Перевірити `debounce` без справжнього очікування.

**10.** Властивість замість прикладів: `decode(encode(x))` дорівнює `x` для випадкових рядків.

### Відповіді

1. `ERR_ASSERTION` — перше порівнює через `==` і пропустило.

2. Кожен файл запускається окремим процесом.

3. `1` — за ним CI і зрозуміє невдачу.

4. Ні. Лише що рядки виконувалися. Перевірки могло не бути зовсім.

5. Лишився відкритий ресурс: сервер, пул, таймер. Закривати в `t.after`. `--test-force-exit` лише ховає біду.

6. Спільний стан: змінна модуля, підміна, яку не повернули, записи в базі, порядок.

7. Поверне оригінал сам, навіть коли тест упав, і рахує виклики.

8. Один з розв'язків:

   `slug.test.mjs`

   ```js
   import { test } from "node:test";
   import assert from "node:assert/strict";
   const slug = (s) => s.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
   for (const [input, expected] of [["Hello World", "hello-world"], ["  Їжак!! ", "їжак"], ["---", ""]]) {
     test(`slug(${JSON.stringify(input)})`, () => assert.equal(slug(input), expected));
   }
   ```
   ```bash
   node --test --test-reporter=tap | grep -E "^(ok|not ok)"
   ```

   ```text
   ok 1 - slug("Hello World")
   ok 2 - slug("  Їжак!! ")
   ok 3 - slug("---")
   ```

9. Один з розв'язків:

   `debounce.test.mjs`

   ```js
   import { test } from "node:test";
   import assert from "node:assert/strict";
   const debounce = (f, ms) => {
     let timer;
     return (...args) => {
       clearTimeout(timer);
       timer = setTimeout(f, ms, ...args);
     };
   };
   test("only the last call survives", (t) => {
     t.mock.timers.enable({ apis: ["setTimeout"] });
     const f = t.mock.fn();
     const d = debounce(f, 100);
     d(1);
     t.mock.timers.tick(99);
     d(2);
     t.mock.timers.tick(99);
     assert.equal(f.mock.callCount(), 0);
     t.mock.timers.tick(1);
     assert.deepEqual(f.mock.calls.map((c) => c.arguments), [[2]]);
   });
   ```
   ```bash
   node --test --test-reporter=tap | grep -E "^(ok|not ok)"
   ```

   ```text
   ok 1 - only the last call survives
   ```

10. Один з розв'язків:

   ```js
   import assert from "node:assert/strict";
   import { randomBytes, randomInt } from "node:crypto";
   const encode = (s) => Buffer.from(s, "utf8").toString("base64url");
   const decode = (s) => Buffer.from(s, "base64url").toString("utf8");
   for (let i = 0; i < 1000; i++) {
     const text = randomBytes(randomInt(0, 40)).toString("latin1");
     assert.equal(decode(encode(text)), text, `failed for ${JSON.stringify(text)}`);
   }
   console.log("1000 passed");
   ```

   ```text
   1000 passed
   ```
   Вхід, на якому впало, друкуємо, щоб повторити.
