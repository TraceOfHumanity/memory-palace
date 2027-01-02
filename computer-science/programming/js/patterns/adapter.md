# Adapter — патерн «перехідник»

Вилка не підходить до розетки. Змінити стіну не можна, змінити прилад дорого, тож купують перехідник за кілька гривень. У коді те саме: чужа бібліотека рахує в копійках, повертає `snake_case` і кличе колбек, а ваш код чекає гривень, `camelCase` і проміс. Питання не в тім, чи писати переклад, а **де** він житиме: в одному місці чи в двадцяти.

Пов'язані нотатки: [facade](facade.md), [decorator](decorator.md), [proxy](proxy.md), [repository](repository.md), [dependency injection](dependency-injection.md), [[03 Option і Result]], [[05-dependency-inversion]], [[Патерни — зміст]].

---

## 1. Що таке Adapter

Adapter — структурний патерн: обгортка, що перетворює **чужу** форму виклику на ту, якої чекає ваш код. Сама роботи не робить, лише перекладає.

Три учасники: **клієнт** (ваш код), **ціль** (угода, якої він чекає) і **чужий** об'єкт, який роботу вміє, але говорить інакше. Перехідник реалізує ціль, а всередині кличе чужого.

Чому не виправити самого чужого? Бо він не ваш (бібліотека, сервіс), або ним користуються інші, або його от-от замінять. Якщо ж обидва боки ваші й нікому більше не потрібні — перехідник зайвий, приведіть їх до однієї форми.

## 2. Проблема: чужа форма розповзається

Платіжний сервіс приймає копійки, повертає `snake_case` і код помилки числом. Якщо викликати його напряму з двадцяти місць, то всі двадцять знають про копійки. Новий постачальник — двадцять змін, і десь гроші помножать на 100 двічі.

## 3. Спершу своя угода, тоді перехідник

```js
const stripeLike = {
  createCharge: async ({ amount_minor, currency_code }) => ({
    charge_id: "ch_1",
    amount_minor,
    currency_code,
    state: "succeeded",
  }),
};
const payLike = { pay: (sum, cur, done) => done(null, { ref: 77, ok: 1 }) };

const viaStripe = (client) => ({
  async charge({ amount, currency }) {
    const r = await client.createCharge({
      amount_minor: Math.round(amount * 100),
      currency_code: currency.toLowerCase(),
    });
    return { id: r.charge_id, paid: r.state === "succeeded" };
  },
});
const viaPay = (client) => ({
  charge: ({ amount, currency }) =>
    new Promise((resolve, reject) => {
      client.pay(amount.toFixed(2), currency, (e, r) =>
        e ? reject(e) : resolve({ id: String(r.ref), paid: r.ok === 1 }),
      );
    }),
});
for (const payments of [viaStripe(stripeLike), viaPay(payLike)]) {
  console.log(await payments.charge({ amount: 19.99, currency: "UAH" }));
}
```

```text
{ id: 'ch_1', paid: true }
{ id: '77', paid: true }
```

Угоду `charge({ amount, currency }) → { id, paid }` диктує **ваш** застосунок, а не перший постачальник. Інакше другий доведеться прикидати під перший.

Перекладати треба чотири речі: **назви**, **одиниці** (копійки, секунди), **спосіб** (колбек, проміс, події) і **помилки**.

Приклад добре показує, навіщо починати з угоди. Якби її взяли з першого постачальника, в ній були б `amount_minor` і `state: "succeeded"`, і другий перехідник мусив би вигадувати «стан», якого в `payLike` немає. Угода, списана з чужої форми, — це та сама залежність, лише під вашим ім'ям.

Переклад одиниць — місце, де помилка коштує найдорожче. Погляньмо, чому там `Math.round`:

```js
console.log(19.99 * 100, 1.15 * 100, 4.35 * 100);
console.log(
  [19.99, 1.15, 4.35].map((x) => Math.round(x * 100)),
  [19.99, 1.15, 4.35].map((x) => Math.trunc(x * 100)),
);
```

```text
1998.9999999999998 114.99999999999999 434.99999999999994
[ 1999, 115, 435 ] [ 1998, 114, 434 ]
```

Дріб у двійковому записі неточний, і відкидання хвоста з'їдає копійку. Ще надійніше тримати гроші цілими копійками у **своєму** коді й не множити зовсім.

## 4. Помилки теж перекладають

```js
class PaymentDeclined extends Error {
  name = "PaymentDeclined";
}
const codes = { 402: "card declined", 51: "insufficient funds" };
const adapt = (client) => ({
  async charge(order) {
    try {
      return await client.send(order);
    } catch (e) {
      if (Object.hasOwn(codes, e.code)) throw new PaymentDeclined(codes[e.code], { cause: e });
      throw new Error("payment provider failed", { cause: e });
    }
  },
});
const failing = (code) => ({ send: async () => { throw Object.assign(new Error("raw"), { code }); } });
for (const code of [51, 500]) {
  await adapt(failing(code)).charge({}).catch((e) => console.log(e.name, "|", e.message, "|", e.cause.code));
}
```

```text
PaymentDeclined | insufficient funds | 51
Error | payment provider failed | 500
```

Якщо назовні вилітає `AxiosError`, ваш код знов залежить від чужої бібліотеки, просто непомітно.

Переклад помилок відповідає на одне питання: **що ваш код може з цим зробити?** Картку відхилено — попросити іншу. Сервіс лежить — повторити згодом. Запит складено неправильно — це ваша вада, повторювати марно. Тому корисно перекладати не кожен код окремо, а зводити їх до кількох **родів**, і позначати, чи є сенс повторювати:

```js
const kinds = [
  { test: (s) => s === 402, kind: "declined", retry: false },
  { test: (s) => s === 429 || s >= 500, kind: "unavailable", retry: true },
  { test: (s) => s >= 400, kind: "ourFault", retry: false },
];
const classify = (status) => kinds.find((k) => k.test(status)) ?? { kind: "unknown", retry: false };
for (const status of [402, 429, 503, 422, 302]) {
  const { kind, retry } = classify(status);
  console.log(status, kind, retry);
}
```

```text
402 declined false
429 unavailable true
503 unavailable true
422 ourFault false
302 unknown false
```

`cause` зберігає початкову помилку для журналу: назовні — зрозуміла, всередині — повна.

## 5. Перехідники в самій мові

| З чого | На що | Засіб |
|---|---|---|
| колбек | проміс | `util.promisify` |
| потік Node | потік Web | `Readable.toWeb`, `fromWeb` |
| події | асинхронний цикл | `events.on` |
| псевдомасив, ітератор | масив | `Array.from` |
| будь-що | для `for…of` | `[Symbol.iterator]` |

Останній — найвиразніший: додати метод, і чужа структура працює з `...`, `for…of`, `Array.from`, `new Set`:

```js
const node = (value, next = null) => ({ value, next });
const legacyList = { head: node(1, node(2, node(3))) };
const iterable = (list) => ({
  *[Symbol.iterator]() {
    for (let n = list.head; n; n = n.next) yield n.value;
  },
});
console.log([...iterable(legacyList)], Math.max(...iterable(legacyList)));
```

```text
[ 1, 2, 3 ] 3
```

## 6. Перехідник на межі даних

Відповідь сервера — теж чужа форма. Один перехід на вході:

```js
const toUser = (raw) => ({
  id: String(raw.user_id),
  name: [raw.first_name, raw.last_name].filter(Boolean).join(" "),
  createdAt: new Date(raw.created_ts * 1000),
  active: raw.status === "A",
});
console.log(toUser({ user_id: 5, first_name: "Ann", last_name: null, created_ts: 0, status: "A" }));
```

```text
{
  id: '5',
  name: 'Ann',
  createdAt: 1970-01-01T00:00:00.000Z,
  active: true
}
```

Сервер перейменував поле — міняєте один рядок. У великих системах це звуть **антикорупційним шаром**.

Перехід у `toUser` **вірить** серверові. Якщо `user_id` не прийде, `String(undefined)` дасть рядок `"undefined"`, і помилка спливе за три екрани звідси. Межа — найкраще місце, щоб перевірити форму: далі всередині вже можна нічого не перевіряти.

```js
const fields = {
  id: (raw) => (Number.isInteger(raw.user_id) ? String(raw.user_id) : undefined),
  createdAt: (raw) => (Number.isFinite(raw.created_ts) ? new Date(raw.created_ts * 1000) : undefined),
  active: (raw) => ({ A: true, D: false })[raw.status],
};
const toUser = (raw) => {
  const user = Object.fromEntries(Object.entries(fields).map(([name, read]) => [name, read(raw)]));
  const bad = Object.keys(user).filter((name) => user[name] === undefined);
  if (bad.length) throw new Error(`user response: bad ${bad.join(", ")}`);
  return user;
};
console.log(toUser({ user_id: 5, created_ts: 0, status: "A" }));
try {
  toUser({ userId: 5, created_ts: 0, status: "X" });
} catch (e) {
  console.log(e.message);
}
```

```text
{ id: '5', createdAt: 1970-01-01T00:00:00.000Z, active: true }
user response: bad id, active
```

Зверніть увагу на `status: "X"`: сервер додав новий стан, про який ви не знаєте. `raw.status === "A"` мовчки зробив би з нього «не активний».

## 7. Коли форми не збігаються по суті

Назви й одиниці перекласти легко. Важче, коли розходиться сам **характер** виклику. Чотири поширені випадки:

| Чужий | Вам треба | Що робить перехідник |
|---|---|---|
| сторінки з курсором | один потік записів | асинхронний генератор |
| події | один проміс | підписка, перша подія, відписка |
| по одному запису | пачками | збирає виклики за мить і шле разом |
| опитування «готово?» | проміс | цикл із паузою й межею часу |

Перший — найкорисніший. Той, хто читає, взагалі не знає, що є сторінки:

```js
const api = {
  calls: 0,
  list(cursor = 0) {
    this.calls++;
    const all = ["a", "b", "c", "d", "e"];
    return Promise.resolve({
      items: all.slice(cursor, cursor + 2),
      next: cursor + 2 < all.length ? cursor + 2 : null,
    });
  },
};
async function* records(client) {
  let cursor;
  do {
    const page = await client.list(cursor);
    yield* page.items;
    cursor = page.next;
  } while (cursor !== null);
}
const firstThree = [];
for await (const r of records(api)) {
  firstThree.push(r);
  if (firstThree.length === 3) break;
}
console.log(firstThree, "requests:", api.calls);
```

```text
[ 'a', 'b', 'c' ] requests: 2
```

Генератор лінивий: третьої сторінки ніхто не просив, і запиту не було.

Третій (збирання в пачку) показує, що перехідник іноді мусить мати **пам'ять**:

```js
const batching = (loadMany) => {
  let waiting = null;
  return (id) => {
    if (!waiting) {
      const batch = (waiting = { ids: [], result: null });
      batch.result = new Promise((resolve) => queueMicrotask(resolve)).then(() => {
        waiting = null;
        return loadMany(batch.ids);
      });
    }
    const index = waiting.ids.push(id) - 1;
    return waiting.result.then((rows) => rows[index]);
  };
};
let requests = 0;
const loadUser = batching(async (ids) => { requests++; return ids.map((id) => `user-${id}`); });
console.log(await Promise.all([loadUser(1), loadUser(2), loadUser(3)]), "requests:", requests);
```

```text
[ 'user-1', 'user-2', 'user-3' ] requests: 1
```

Три виклики по одному стали одним запитом. Це серце бібліотеки DataLoader, якою лікують хворобу «N + 1 запит».

## 8. Найменший спільний знаменник

Угода на двох постачальників часто вироджується в те, що вміють **обидва**. Один має повторювані платежі, інший ні — і ви їх втратили. Є три виходи.

1. **Спільне ядро й окремі можливості.** `payments.charge` є в усіх, а `payments.subscriptions` — лише там, де вміють; код питає `if (payments.subscriptions)`.
2. **Домалювати відсутнє.** Немає повторюваних — перехідник веде розклад сам. Це вже не чистий переклад, а робота, і її треба так само перевіряти.
3. **Визнати різницю.** Якщо заради можливості й обрали постачальника, не ховайте її за угодою, яка робить усіх однаковими.

Чесна перевірка: чи справді буде другий? Угода для одного постачальника корисна тестам і чистоті меж, але «щоб колись замінити базу» — слабка причина: міняють їх рідко, а платять за шар щодня.

## 9. Перевірити перехідник

Решту програми перевіряють із простою підробкою вашої угоди. А сам перехідник такою підробкою не перевірити: помилка саме в тому, **як він розуміє чужого**. Для нього беруть записані справжні відповіді, а ті самі вимоги ставлять і до підробки — інакше вона розійдеться з дійсністю:

```js
import assert from "node:assert/strict";
const contract = async (name, make) => {
  const store = make();
  assert.equal(await store.get("missing"), null);
  await store.set("a", { n: 1 });
  assert.deepEqual(await store.get("a"), { n: 1 });
  (await store.get("a")).n = 99;
  assert.deepEqual(await store.get("a"), { n: 1 }, "returned value must be a copy");
  return `${name}: ok`;
};
const textClient = () => {
  const data = {};
  return { getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = String(v); } };
};
const viaText = (client) => ({
  get: async (key) => JSON.parse(client.getItem(key)),
  set: async (key, value) => client.setItem(key, JSON.stringify(value)),
});
const fake = () => {
  const map = new Map();
  return { get: async (k) => map.get(k) ?? null, set: async (k, v) => { map.set(k, v); } };
};
console.log(await contract("text storage", () => viaText(textClient())));
console.log(await contract("fake", fake).catch((e) => `fake: ${e.message.split("\n")[0]}`));
```

```text
text storage: ok
fake: returned value must be a copy
```

Підробка виявилася «добрішою» за справжнє сховище: вона віддає той самий об'єкт, а не копію. Код, що ненавмисно міняє отримане, з нею проходив би тести, а в роботі — ні.

## 10. Adapter і схожі

| Патерн | Виклик | Навіщо |
|---|---|---|
| **Adapter** | **інший** | сумісність |
| [Decorator](decorator.md) | той самий | додати поведінку |
| [Proxy](proxy.md) | той самий | контролювати доступ |
| [Facade](facade.md) | новий, простіший | сховати багато частин |

**Не треба**, коли бібліотека вже дає зручну форму й змінювати її не збираються. Обгортка `get = (url) => axios.get(url)` нічого не перекладає, а лише ховає документацію.

## Ключовий приклад: три служби погоди

Одна повертає градуси Фаренгейта через колбек, друга — Кельвіни промісом, третя — рядок `"21C"`.

```js
const usa = { fetchTemp: (city, done) => done(null, { temp_f: 69.8 }) };
const lab = { read: async ({ place }) => ({ place, kelvin: 294.15 }) };
const old = { weather: (city) => `${city}:21C` };
```

**Спосіб 1. Розбирати на місці.**

```js
const show = async (source, city) => {
  let t;
  if (source === usa)
    t = await new Promise((ok, no) =>
      usa.fetchTemp(city, (e, r) => (e ? no(e) : ok(((r.temp_f - 32) * 5) / 9))),
    );
  else if (source === lab) t = (await lab.read({ place: city })).kelvin - 273.15;
  else t = Number.parseFloat(old.weather(city).split(":")[1]);
  return `${city} ${t.toFixed(0)}°`;
};
console.log(await show(usa, "Kyiv"), await show(lab, "Kyiv"), await show(old, "Kyiv"));
```

```text
Kyiv 21° Kyiv 21° Kyiv 21°
```

Показ погоди знає про три чужі форми. Другий екран, якому треба порада «візьміть парасолю», повторить усе.

**Спосіб 2. Перехідник на кожну службу.**

```js
const fromUsa = (client) => ({
  celsius: (city) =>
    new Promise((ok, no) =>
      client.fetchTemp(city, (e, r) => (e ? no(e) : ok(((r.temp_f - 32) * 5) / 9))),
    ),
});
const fromLab = (client) => ({
  celsius: async (place) => (await client.read({ place })).kelvin - 273.15,
});
const fromOld = (client) => ({
  celsius: async (city) => Number.parseFloat(client.weather(city).split(":")[1]),
});
const show = async (weather, city) => `${city} ${(await weather.celsius(city)).toFixed(0)}°`;
for (const w of [fromUsa(usa), fromLab(lab), fromOld(old)]) console.log(await show(w, "Kyiv"));
```

```text
Kyiv 21°
Kyiv 21°
Kyiv 21°
```

**Спосіб 3. Перехідники й спільна поведінка поверх угоди.**

```js
const fromLab = (client) => ({
  celsius: async (place) => (await client.read({ place })).kelvin - 273.15,
});
const fromOld = (client) => ({
  celsius: async (city) => Number.parseFloat(client.weather(city).split(":")[1]),
});
const firstAlive = (...sources) => ({
  async celsius(city) {
    const errors = [];
    for (const s of sources) {
      try {
        return await s.celsius(city);
      } catch (e) {
        errors.push(e);
      }
    }
    throw new AggregateError(errors, "no weather source");
  },
});
const broken = {
  read: async () => {
    throw new Error("offline");
  },
};
const weather = firstAlive(fromLab(broken), fromOld(old));
console.log(await weather.celsius("Kyiv"));
```

```text
21
```

Щойно всі говорять однаково, їх можна поєднувати: запасне джерело, середнє з трьох, кеш — і жодного слова про Фаренгейт.

**Урок:** перехідник дає не лише чистоту. Він робить чужі речі **взаємозамінними**, а взаємозамінне можна складати.

## Кілька способів зрозуміти

- **Перекладач на переговорах.** Говорить за інших, сам нічого не вирішує. Перекладач, що почав торгуватися, — вже не перекладач.
- **Митниця.** Усередину потрапляє лише те, що перевірене й записане за вашими правилами.
- **Функція між двома формами.** `чуже → своє` на виході й `своє → чуже` на вході: перехідник завжди пара перекладів.
- **Карта відповідностей.** Усе, що ви знаєте про чужий сервіс, — на одній сторінці.

## Передбачте

**1.** Чужий повертає час як `1700000000`. Перехідник робить `new Date(ts)`. Який рік вийде?

*Міркування:* `Date` чекає мілісекунд, а прийшли секунди. Це 1970-й, приблизно двадцятий день. Одиниці — частина угоди.

**2.** Перехідник повертає `{ id, paid, raw }`, де `raw` — вихідна відповідь «про всяк випадок». Чого чекати?

*Міркування:* за місяць хтось напише `payment.raw.charge_id`, і заміна постачальника знову торкнеться всього коду. Якщо поле потрібне, додайте його до угоди.

**3.** `const get = client.get` передано як ціль. Клієнт — клас. Чи працюватиме?

*Міркування:* метод відірвано від об'єкта, `this` загублено. Перехідник має кликати `client.get(...)`.

```js
console.log(new Date(1700000000).getFullYear(), new Date(1700000000 * 1000).getFullYear());
```

```text
1970 2023
```

## Типові помилки

- **Угода, списана з першого постачальника.**
- **Помилки чужої бібліотеки назовні** без перекладу.
- **Правила всередині перехідника**: знижки, дозволи. Вони мають бути однакові для всіх постачальників, тож їм місце вище.
- **`raw`, `getClient()`** — потаємні двері повз угоду.
- **Ігнорувати невідомі значення.** Нове `status` має бути помітним.
- **Перехідник до бібліотеки, яка й так зручна**, лише «для незалежності».

## Шпаргалка

- Угоду диктує ваш код; постачальників підганяють під неї.
- Перекладайте назви, одиниці, спосіб виклику й помилки.
- Чужі типи й винятки не мають просочуватися.
- У тестах — справжній перехідник проти записаних відповідей, а решта коду — проти простої підробки за своєю угодою.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чи робить перехідник якусь роботу?

**2.** Хто визначає форму угоди?

**3.** Чому `setTimeout` незручний для `await` і чим його адаптовано?

### Рівень 2. Розібратися

**4.** Що виведе код?

```js
console.log(["10", "10", "10"].map(parseInt));
console.log(["10", "10", "10"].map((s) => parseInt(s, 10)));
```

**5.** Перехідник до сховища має метод `getRawClient()`. Чим це погано?

**6.** Чому `Math.round(amount * 100)`, а не просто `amount * 100`?

```js
console.log(19.99 * 100, Math.round(19.99 * 100));
```

**7.** Два постачальники: один уміє часткове повернення, інший — ні. Як записати в угоді?

### Рівень 3. Написати

**8.** Перетворити функцію з колбеком на проміс без `promisify`.

**9.** Одна угода сховища для `Map` і для «localStorage».

**10.** Події → асинхронний ітератор із чергою.

### Відповіді

1. Лише перекладає. Якщо з'явилися правила (знижки, повтори), їх місце — поза ним.

2. Код, який користується: лише те, що йому справді потрібно.

3. Він приймає колбек. `node:timers/promises` дає `setTimeout(ms)`, що повертає проміс.

4. Вивід:

   ```text
   [ 10, NaN, 2 ]
   [ 10, 10, 10 ]
   ```

   `map` передає ще й індекс, а `parseInt` приймає його за основу. Стрілка — крихітний перехідник між двома формами виклику.

5. Діра: хтось візьме справжній клієнт, і замінити постачальника знов не вийде.

6. `1998.9999999999998 1999` — дробові числа неточні. Ще краще тримати гроші цілими копійками всюди.

7. Чесно: `supports: { partialRefund: false }` або окрема угода. Метод, що кидає «не підтримується», — пастка для того, хто викликає.

8. Один з розв'язків:

   ```js
   const promisify =
     (f) =>
     (...args) =>
       new Promise((resolve, reject) => f(...args, (e, v) => (e ? reject(e) : resolve(v))));
   const divide = (a, b, done) => (b ? done(null, a / b) : done(new Error("zero")));
   const p = promisify(divide);
   console.log(await p(6, 3), await p(1, 0).catch((e) => e.message));
   ```

   ```text
   2 zero
   ```

9. Один з розв'язків:

   ```js
   const memory = (map = new Map()) => ({
     get: async (k) => structuredClone(map.get(k)),
     set: async (k, v) => void map.set(k, structuredClone(v)),
   });
   const web = (storage) => ({
     get: async (k) => {
       const s = storage.getItem(k);
       return s === null ? undefined : JSON.parse(s);
     },
     set: async (k, v) => storage.setItem(k, JSON.stringify(v)),
   });
   const fakeStorage = () => {
     const d = {};
     return { getItem: (k) => d[k] ?? null, setItem: (k, v) => { d[k] = String(v); } };
   };
   const contract = async (store) => {
     const value = { a: [1] };
     await store.set("k", value);
     value.a.push(2);
     return [await store.get("k"), await store.get("none")];
   };
   console.log(await contract(memory()), await contract(web(fakeStorage())));
   ```

   ```text
   [ { a: [ 1 ] }, undefined ] [ { a: [ 1 ] }, undefined ]
   ```
   Без `structuredClone` перша реалізація віддала б змінений об'єкт, а друга — ні: угода включає й поведінку.

10. Один з розв'язків:

   ```js
   import { EventEmitter } from "node:events";
   const stream = (emitter, name, end) => {
     const queue = [];
     let wake = null;
     let ended = false;
     const push = (v) => { queue.push(v); wake?.(); };
     const finish = () => { ended = true; wake?.(); };
     emitter.on(name, push);
     emitter.once(end, finish);
     return (async function* () {
       try {
         while (true) {
           while (queue.length) yield queue.shift();
           if (ended) return;
           await new Promise((r) => { wake = r; });
           wake = null;
         }
       } finally {
         emitter.off(name, push);
         emitter.off(end, finish);
       }
     })();
   };
   const e = new EventEmitter();
   const items = stream(e, "data", "end");
   e.emit("data", 1);
   setTimeout(() => { e.emit("data", 2); e.emit("end"); }, 5);
   console.log(await Array.fromAsync(items), e.listenerCount("data"));
   ```

   ```text
   [ 1, 2 ] 0
   ```
   Підписка почалася одразу, тож першу подію не загублено.
