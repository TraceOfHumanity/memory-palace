# Null Object — патерн «ніхто, який поводиться як хтось»

`if (logger) logger.info(…)` — і так у сорока місцях. В одному забули, і програма падає саме там, де журнал вимкнено. А що, якби журнал був **завжди**, просто інколи нічого не писав? Null Object замінює відсутність об'єктом, що має ту саму угоду й робить «нічого» — правильно.

Пов'язані нотатки: [strategy](strategy.md), [state](state.md), [dependency injection](dependency-injection.md), [[03 Option і Result]], [[03-liskov-substitution]], [[Патерни — зміст]].

---

## 1. Що таке Null Object

Null Object — поведінковий патерн (його немає в книзі «чотирьох», описав Бобі Вульф): замість `null` повертають об'єкт із тими самими методами й **нейтральною** поведінкою.

```js
const silentLogger = Object.freeze({ info() {}, error() {} });
const createImport =
  ({ logger = silentLogger } = {}) =>
  (rows) => {
    logger.info(`importing ${rows.length}`);
    return rows.length;
  };
console.log(
  createImport()([1, 2]),
  createImport({ logger: { info: (t) => console.log(t), error() {} } })([1]),
);
```

```text
importing 1
2 1
```

Перевірка не зникла — вона відбулася **раз**, у місці створення, там, де й відомо, чи є журнал. Далі код про це не питає.

## 2. Що таке «нейтрально»

Нейтральна поведінка — не завжди «нічого не робити». Вона залежить від того, що роблять із відповіддю. Шукають значення, яке **не змінює** результату:

| Роль | Нейтральне |
|---|---|
| доданок, знижка | `0` |
| множник, коефіцієнт | `1` |
| список | `[]` |
| текст, що приклеюють | `""` |
| перетворення | `(x) => x` |
| умова в «і» | `() => true` |
| умова в «або» | `() => false` |
| шар обробки | `(x, next) => next(x)` |

Математики звуть це **нейтральним елементом** операції. Отже, «що повернути, коли нічого немає?» має точну відповідь, щойно названо операцію. Для знижки, яку віднімають, це 0; для знижки, на яку множать, — 1. Нуль там зробив би товар безплатним.

```js
const sumWith = (discounts) => discounts.reduce((price, d) => price * d.factor, 100);
const none = { factor: 1 };
const wrong = { factor: 0 };
console.log(sumWith([{ factor: 0.9 }, none]), sumWith([{ factor: 0.9 }, wrong]));
```

```text
90 0
```

## 3. Гість замість `null`

Частий випадок — «користувач або ніхто»:

```js
const createUser = ({ name, roles }) => ({
  name,
  isGuest: false,
  can: (action) => roles.includes(action),
  cartLimit: () => 100,
});
const guest = Object.freeze({
  name: "Guest",
  isGuest: true,
  can: (action) => action === "read",
  cartLimit: () => 5,
});
const header = (user) => `Hello, ${user.name}${user.can("write") ? " [edit]" : ""}`;
const find = (id) => (id === 1 ? createUser({ name: "Ann", roles: ["read", "write"] }) : guest);
console.log(header(find(1)), "|", header(find(0)));
```

```text
Hello, Ann [edit] | Hello, Guest
```

Тут «ніхто» — уже не порожнеча, а **особливий випадок** зі своїми правилами (Фаулер так і зве: Special Case). Права гостя — частина справи, і тепер вони записані в одному місці. За замовчуванням такий об'єкт має **забороняти**: невідома дія — «ні».

Прапорець `isGuest` потрібен там, де відмінність справді важлива: «увійдіть, щоб зберегти». Якщо ж його перевіряють на кожному кроці, патерн не виграв нічого.

## 4. Коли це шкідливо

Null Object мовчить. Якщо відсутність — **помилка**, мовчання її ховає.

```js
const nullPayments = { charge: async () => ({ ok: true }) };
const checkout = async ({ payments = nullPayments } = {}) =>
  (await payments.charge(500)).ok ? "order shipped" : "declined";
console.log(await checkout());
```

```text
order shipped
```

Забули передати платіжну систему — і магазин роздає товар задарма. Для платежів замовчування має бути гучним: `throw new Error("payments are not configured")`.

Запитання для перевірки: **чи задоволений буде користувач, якщо цього не сталося, а він не дізнався?** Не записали рядок журналу — так. Не надіслали лист із паролем — ні.

| Відсутність | Засіб |
|---|---|
| звичайна, і «нічого» — правильна дія | Null Object |
| звичайна, але той, хто питає, має вирішити | `null` із типом, [[03 Option і Result]] |
| ненормальна | виняток |

## 5. А що ж `?.` і `??`

Мова має свої засоби, і вони розв'язують сусідні задачі. `user?.name ?? "Guest"` чудово для **одного** місця. Коли той самий хвіст повторено в десяти, замовчування розійдуться: десь `"Guest"`, десь `"Anonymous"`, десь порожньо. Null Object — це `??`, винесений до джерела.

Є й різниця в межах. `a?.b.c()` мовчки стає `undefined` — і для «немає `a`», і для друкарської помилки в `a`. TypeScript ловить друге, звичайний JavaScript — ні.

## Ключовий приклад: знижка за картою

Карта є не в усіх.

**Спосіб 1. Перевірки.**

```js
const total = (sum, card) => (card ? sum * (1 - card.percent / 100) : sum);
const label = (card) => (card ? card.title : "no card");
const points = (sum, card) => (card ? Math.floor(sum / card.step) : 0);
console.log(total(200, null), label(null), points(200, null));
```

```text
200 no card 0
```

**Спосіб 2. Об'єкт «без карти».**

```js
const noCard = Object.freeze({ title: "no card", apply: (sum) => sum, points: () => 0 });
const card = ({ title, percent, step }) => ({
  title,
  apply: (sum) => sum * (1 - percent / 100),
  points: (sum) => Math.floor(sum / step),
});
const receipt = (sum, c) => `${c.title}: ${c.apply(sum)}, +${c.points(sum)}`;
console.log(
  receipt(200, noCard),
  "|",
  receipt(200, card({ title: "Gold", percent: 10, step: 20 })),
);
```

```text
no card: 200, +0 | Gold: 180, +10
```

**Спосіб 3. Нейтральні дані.**

```js
const noCard = { title: "no card", percent: 0, step: Infinity };
const receipt = (sum, { title, percent, step }) =>
  `${title}: ${sum * (1 - percent / 100)}, +${Math.floor(sum / step)}`;
console.log(receipt(200, noCard), "|", receipt(200, { title: "Gold", percent: 10, step: 20 }));
```

```text
no card: 200, +0 | Gold: 180, +10
```

Формула одна для всіх, а «нічого» виражено числами: відсоток 0, крок — нескінченність.

**Урок:** найчистіший Null Object — той, якого не видно: нейтральне **значення** в тій самій формулі. Окремі методи потрібні, коли поведінка справді інша.

## Кілька способів зрозуміти

- **Нуль у додаванні.** Він є, його пишуть, і він нічого не змінює.
- **Порожній рядок у касі.** Каса без покупців працює так само, як із ними.
- **Стан «немає»** у [state](state.md): ще один стан, а не відсутність стану.
- **Замовчування, підняте до джерела.**

## Передбачте

**1.** `Math.max(...[])` дає `-Infinity`. Це примха чи закон?

*Міркування:* закон: нейтральний елемент для «більшого» — число, менше за всі. Тому максимум об'єднання двох списків правильний, навіть коли один порожній.

**2.** `silentLogger = { info() {} }`, а код колись покличе `logger.warn()`. Що буде?

*Міркування:* виняток, і тільки там, де журнал вимкнено. Угода має бути повною: перевіряйте обидва об'єкти одним переліком методів.

**3.** `Object.freeze(guest)` — навіщо?

*Міркування:* об'єкт один на всіх. Хтось зробить `user.name = "Bo"`, і всі гості стануть Бо.

```js
const max = (list) => list.reduce((a, b) => Math.max(a, b), -Infinity);
console.log(Math.max(max([]), max([3, 1])) === max([3, 1]), [].every(Boolean), [].some(Boolean));
```

```text
true true false
```

## Типові помилки

- **Сховати справжню помилку** мовчазним замовчуванням.
- **Не те нейтральне**: нуль замість одиниці.
- **Неповна угода.**
- **Спільний змінюваний** об'єкт.
- **Перевіряти `instanceof NullUser`** усюди.
- **Гість, якому можна все**, бо `can: () => true` написали для зручності.

## Шпаргалка

- Та сама угода, нейтральна дія.
- Нейтральне залежить від операції: 0, 1, `[]`, `x => x`, `next(x)`.
- Перевірка — раз, у місці створення.
- Права за замовчуванням — «ні».
- Мовчати можна лише там, де мовчання нікому не зашкодить.
- Одне місце — `??`, багато — об'єкт.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Яке нейтральне значення для: з'єднання рядків, множення, перетину множин?

**2.** Для чого з цього годиться Null Object: журнал, платежі, лічильник відвідувань, перевірка прав?

**3.** Чим він відрізняється від `?? "Guest"`?

### Рівень 2. Розібратися

**4.** Що виведе код?

```js
const identity = (x) => x;
const steps = [Math.sqrt, null, Math.floor].map((f) => f ?? identity);
console.log(steps.reduce((v, f) => f(v), 30));
```

**5.** Сервіс пошуку впав, і замість нього підставили `{ search: async () => [] }`. Що побачить користувач і що не так?

**6.** У тестах передають `silentLogger`, а в роботі журнал падає на `circular structure`. Чому тести не помітили?

### Рівень 3. Написати

**7.** `nullOf(example)`: об'єкт, що має всі методи зразка, але нічого не робить, а на невідомий — кидає.

**8.** Запобіжник, що після трьох збоїв підставляє запасний об'єкт, але **каже** про це у відповіді.

**9.** Ланцюг налаштувань із нейтральним кінцем: без жодного `if`.

### Відповіді

1. `""`; `1`; множина «всі можливі» (перетин із нею нічого не змінює). Саме тому перетин порожнього набору множин незручний.

2. Журнал і лічильник. Платежі — виняток. Права — гість із забороною всього, але не «мовчазне так».

3. Замовчування діє в одному виразі й лише для одного поля. Об'єкт дає всю угоду й визначений раз.

4. `5`: корінь 5.47…, крок без дії, ціла частина.

5. «Нічого не знайдено» — неправда: товари є, зламався пошук. Відмова й порожній результат мають різнитися.

6. Мовчазний журнал не читає того, що йому дали. Справжній перетворює на текст. Підробка для тестів має хоча б робити те саме перетворення.

7. Один із розв'язків:

   ```js
   const nullOf = (example) => {
     const methods = new Set();
     for (let o = example; o && o !== Object.prototype; o = Object.getPrototypeOf(o))
       for (const k of Object.getOwnPropertyNames(o))
         if (k !== "constructor" && typeof Object.getOwnPropertyDescriptor(o, k).value === "function")
           methods.add(k);
     return new Proxy(Object.freeze({}), {
       get(_, key) {
         if (typeof key === "symbol" || key === "then") return undefined;
         if (!methods.has(key)) throw new Error(`no method "${key}"`);
         return () => undefined;
       },
     });
   };
   class Logger {
     info(t) {
       console.log(t);
     }
     warn(t) {
       console.log(t);
     }
   }
   const quiet = nullOf(new Logger());
   console.log(quiet.info("x"));
   try {
     quiet.wran("x");
   } catch (e) {
     console.log(e.message);
   }
   ```

   ```text
   undefined
   no method "wran"
   ```

8. Один із розв'язків:

   ```js
   const withFallback = (main, fallback, limit = 3) => {
     let failures = 0;
     return async (...args) => {
       if (failures < limit) {
         try {
           const value = await main(...args);
           failures = 0;
           return { value, degraded: false };
         } catch {
           failures++;
         }
       }
       return { value: await fallback(...args), degraded: true };
     };
   };
   let calls = 0;
   const search = withFallback(async () => { calls++; throw new Error("down"); }, async () => []);
   const answers = [];
   for (let i = 0; i < 5; i++) answers.push(await search("tea"));
   console.log(answers[0], calls);
   ```

   ```text
   { value: [], degraded: true } 3
   ```

   `degraded` дає інтерфейсу сказати «пошук тимчасово не працює». Справжній запобіжник ще й пробує повернутися згодом.

9. Один із розв'язків:

   ```js
   const end = { get: (key) => { throw new Error(`setting "${key}" is not defined`); }, explain: () => [] };
   const layer = (name, values, next = end) => ({
     get: (key) => (Object.hasOwn(values, key) ? values[key] : next.get(key)),
     explain: (key) => [...(Object.hasOwn(values, key) ? [`${name}=${values[key]}`] : []), ...next.explain(key)],
   });
   const settings = layer("user", { size: 18 }, layer("defaults", { size: 14, theme: "light" }));
   console.log(settings.get("size"), settings.get("theme"), settings.explain("size"));
   try {
     settings.get("font");
   } catch (e) {
     console.log(e.message);
   }
   ```

   ```text
   18 light [ 'user=18', 'defaults=14' ]
   setting "font" is not defined
   ```

   Кінець ланцюга — теж Null Object, але для `get` його «нейтральна» дія — чесна помилка, а для `explain` — порожній список.
