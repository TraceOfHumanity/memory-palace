# Геттери й дії

Геттер відповідає на питання про стан, дія — змінює його за правилом. Просто, доки не з'являється час: дія чекає на сервер, людина тисне кнопку вдруге, помилка губиться, а геттер, що рахував секунду, рахує її на кожен рендер. Розберемо, як обидва влаштовано і де проходить межа між ними.

Пов'язані нотатки: [02-pinia-state.md](02-pinia-state.md), [04-setup-stores.md](04-setup-stores.md), [06-pinia-async-and-server-state.md](06-pinia-async-and-server-state.md), [asynchronous.md](../../common/asynchronous/asynchronous.md), [[Pinia — зміст]].

---

## 1. Геттер — це `computed`

```js
setActivePinia(createPinia());
const runs = [];
const useCart = defineStore("cart", {
  state: () => ({ items: [{ price: 50, count: 2 }, { price: 10, count: 1 }], note: "" }),
  getters: {
    total: (state) => (runs.push("total"), state.items.reduce((sum, { price, count }) => sum + price * count, 0)),
    delivery() {
      return this.total >= 100 ? 0 : 20;
    },
  },
});
const cart = useCart();
console.log(cart.total, cart.total, cart.delivery, runs.length);
cart.note = "call me";
console.log(cart.total, runs.length);
cart.items[0].count = 1;
console.log(cart.total, cart.delivery, runs.length);
```

```text
110 110 0 1
110 1
60 20 2
```

Усі властивості `computed` на місці: рахує **ліниво**, пам'ятає, перераховує лише тоді, коли змінилося прочитане. Зміна `note` його не зачепила.

У стилі об'єкта інший геттер беруть через `this` — тому `delivery` не стрілка. Стрілка дістає стан аргументом, але `this` у неї немає.

Три заборони, що випливають із природи `computed`:

- **Не змінювати стан.** Геттер виконується, коли його читають: невідомо коли і скільки разів.
- **Не бути `async`.** Поверне проміс, а не значення.
- **Не читати нереактивне.** `Date.now()` чи `localStorage` не повідомлять про зміну: геттер завмре на першому значенні.

І одна пересторога: `computed` повертає **той самий** об'єкт. `cart.sorted.reverse()` переверне його для всіх. А `state.items.sort()` усередині геттера ще й змінить стан; беріть `toSorted`.

## 2. Геттер із параметром

«Товар за номером» — геттер, що повертає функцію. Кеш при цьому зникає: пам'ятається сама функція, а не її відповіді.

```js
setActivePinia(createPinia());
let scans = 0;
const useGoods = defineStore("goods", () => {
  const list = ref(Array.from({ length: 1000 }, (_, id) => ({ id, name: `g${id}` })));
  const find = computed(() => (id) => list.value.find((item) => (scans++, item.id === id)));
  const index = computed(() => new Map(list.value.map((item) => (scans++, [item.id, item]))));
  const get = (id) => index.value.get(id);
  return { list, find, index, get };
});
const goods = useGoods();
for (let i = 0; i < 100; i++) goods.find(900);
console.log("function in a getter:", scans);
scans = 0;
for (let i = 0; i < 100; i++) goods.get(900);
console.log("index in a getter:   ", scans);
```

```text
function in a getter: 90100
index in a getter:    1000
```

Кешувати треба не відповідь, а **підготовку**: покажчик `Map` будується раз, пошук миттєвий. А якщо параметр — властивість компонента, простіше `computed(() => goods.get(props.id))` у ньому самому.

## 3. Дія

Дія — функція, у якій живе правило. Не `cart.items[i].count--` у кнопці, а `cart.decrease(id)`, що знає: нуль — це вилучити.

```js
setActivePinia(createPinia());
const useCart = defineStore("cart", () => {
  const items = ref(new Map());
  const change = (id, by) => {
    const count = (items.value.get(id) ?? 0) + by;
    if (count > 0) items.value.set(id, Math.min(count, 99));
    else items.value.delete(id);
  };
  return { items, increase: (id) => change(id, 1), decrease: (id) => change(id, -1) };
});
const cart = useCart();
cart.increase("tea");
cart.increase("tea");
cart.decrease("cup");
console.log(cart.items);
cart.decrease("tea");
cart.decrease("tea");
console.log(cart.items);
```

```text
Map(1) {"tea" => 2}
Map(0) {}
```

Чому це цінно? Правило в одному місці; його перевіряють без компонента; інструменти показують «decrease(tea)», а не «щось змінилося».

Гарна дія називає **намір** (`checkout`, `applyCoupon`), а не присвоєння (`setItems`, `setLoading`). Набір `setX` — ознака, що правила лишилися в компонентах.

У стилі об'єкта дії беруть стан через `this`, і тому стрілки там — помилка: `this` не буде сховищем. Чи можна дію передати окремо — `@click="cart.increase"`, `const { add } = cart`? Так: Pinia прив'язує `this` до сховища за вас.

## 4. Асинхронна дія

Типовий вигляд — три стани:

```js
setActivePinia(createPinia());
const api = { orders: async (fail) => { await sleep(5); if (fail) throw new Error("503"); return ["tea"]; } };
const useOrders = defineStore("orders", () => {
  const list = shallowRef([]);
  const status = ref("idle");
  const error = shallowRef(null);
  const load = async (fail) => {
    status.value = "loading";
    error.value = null;
    try {
      list.value = await api.orders(fail);
      status.value = "ready";
    } catch (reason) {
      error.value = reason;
      status.value = "failed";
    }
  };
  return { list, status, error, load };
});
const orders = useOrders();
for (const fail of [false, true]) {
  const going = orders.load(fail);
  const during = orders.status;
  await going;
  console.log(during, "→", orders.status, orders.list, orders.error?.message);
}
```

```text
loading → ready ["tea"] undefined
loading → failed ["tea"] 503
```

Один `status` замість трьох прапорців `isLoading`, `isError`, `isReady`: ті дозволяють вісім сполучень, із яких п'ять — нісенітниця.

Кому віддати помилку? Є дві чесні відповіді. **Зберегти** в стані, якщо її показує сторінка, — тоді дія не кидає. **Кинути далі**, якщо вирішує той, хто викликав: форма має знати, чи закриватися. Нечесна відповідь — `catch { console.log(e) }`: і сторінка мовчить, і викликач думає, що вдалося.

## 5. Двічі натиснуто

`load` із §4 має ті самі вади, що й будь-яке завантаження: два виклики — два запити, і переможе останній, хто **відповів**. Ліки залежать від змісту дії.

```js
setActivePinia(createPinia());
const calls = [];
const api = async (name, ms) => (calls.push(name), await sleep(ms), name);
const useDemo = defineStore("demo", () => {
  const result = ref("");
  let shared;
  const once = () => (shared ??= api("once", 10).finally(() => (shared = undefined)));
  let last = 0;
  const latest = async (name, ms) => {
    const ticket = ++last;
    const value = await api(name, ms);
    if (ticket === last) result.value = value;
  };
  let tail = Promise.resolve();
  const inOrder = (name, ms) => (tail = tail.then(() => api(name, ms)).then((value) => (result.value += value)));
  return { result, once, latest, inOrder };
});
const demo = useDemo();
await Promise.all([demo.once(), demo.once(), demo.once()]);
console.log("share:   ", calls.splice(0));
await Promise.all([demo.latest("slow", 20), demo.latest("fast", 2)]);
console.log("last one:", demo.result);
demo.result = "";
await Promise.all([demo.inOrder("a", 15), demo.inOrder("b", 2), demo.inOrder("c", 5)]);
console.log("in order:", demo.result);
```

```text
share:    ["once"]
last one: fast
in order: abc
```

| Дія | Правило |
|---|---|
| завантажити довідник | один спільний запит |
| пошук, фільтр | останній перемагає |
| оплатити | другий відкинути, кнопку вимкнути |
| зберегти чернетку | по черзі |

Зверніть увагу: `shared`, `last`, `tail` — звичайні змінні, а не `ref`. Це нутрощі механізму, показувати їх нікому. На сервері вони безпечні: замикання належить екземпляру сховища, а той — застосункові.

## 6. `$onAction`

Підписка на виклики дій: назва, аргументи, результат, помилка — і все без зміни самих дій.

```js
setActivePinia(createPinia());
const useBank = defineStore("bank", () => {
  const money = ref(100);
  return {
    money,
    pay: async (sum) => {
      await sleep(5);
      if (sum > money.value) throw new Error("not enough");
      return (money.value -= sum);
    },
  };
});
const bank = useBank();
const log = [];
const stop = bank.$onAction(({ name, args, store, after, onError }) => {
  const before = store.money;
  log.push(`${name}(${args})`);
  after((result) => log.push(`  ok ${before} → ${result}`));
  onError((error) => log.push(`  failed: ${error.message}`));
});
await bank.pay(30);
await bank.pay(500).catch(() => {});
stop();
await bank.pay(1);
console.log(log.join("\n"));
```

```text
pay(30)
  ok 100 → 70
pay(500)
  failed: not enough
```

`after` чекає на проміс дії. Тут природно живуть журнал, аналітика, вимірювання часу, загальний показ помилок. Логіка застосунку — ні: «після оплати очистити кошик» мусить бути видно **в коді** оплати, а не в підписнику, якого ніхто не шукатиме.

Чи почує `$onAction` виклик однієї дії з іншої? У стилі об'єкта — так: `this.other()` іде через сховище. У стилі функції `other()` — звичайний виклик повз обгортку:

```js
setActivePinia(createPinia());
const A = defineStore("a", { actions: { outer() { this.inner(); }, inner() {} } });
const B = defineStore("b", () => { const inner = () => {}; return { inner, outer: () => inner() }; });
const C = defineStore("c", ({ action }) => { const inner = action(() => {}, "inner"); return { inner, outer: () => inner() }; });
for (const use of [A, B, C]) {
  const store = use();
  const names = [];
  store.$onAction(({ name }) => names.push(name));
  store.outer();
  console.log(store.$id, names);
}
```

```text
a ["outer", "inner"]
b ["outer"]
c ["outer", "inner"]
```

Третій варіант загортає дію явно: опис отримує помічника `action`. Потрібно це рідко — для журналу, де важить кожен внутрішній крок, і для тестів, що підміняють внутрішню дію.

## 7. Дія чи геттер, дія чи composable

- Питання без наслідків → геттер.
- Зміна спільного стану за правилом → дія.
- Запит, що нічого не кладе в стан («чи вільне ім'я?») → звичайна функція в модулі запитів. Сховище тут зайве.
- Показати вікно, перейти на сторінку → **компонент**. Дія, що кличе `router.push`, вирішує за всіх, хто її вживе: та сама `signIn` потрібна і сторінці, і вікну поверх неї. Поверніть результат — хай вирішує той, хто викликав.

## Ключовий приклад: знижка

`applyCoupon("SALE")`: перевірити на сервері, показати нову суму.

**Спосіб 1 — дія записує суму.** `total.value = total.value * 0.9`. Додали товар — сума стара.

**Спосіб 2 — компонент рахує.** Правило в шаблоні; сторінка оплати порахує інакше.

**Спосіб 3 — дія записує факт, геттер рахує.**

```js
const api = { coupon: async (code) => (await sleep(2), { SALE: 10 }[code]) };
const byAction = () => {
  const items = ref([100]);
  const total = ref(100);
  return { total, add: (price) => (items.value.push(price), (total.value += price)), apply: async (code) => (total.value *= 1 - (await api.coupon(code)) / 100) };
};
const byFact = () => {
  const items = ref([100]);
  const percent = ref(0);
  const total = computed(() => items.value.reduce((a, b) => a + b, 0) * (1 - percent.value / 100));
  const apply = async (code) => {
    const found = await api.coupon(code);
    if (!found) throw new Error("no such coupon");
    percent.value = found;
  };
  return { total, add: (price) => items.value.push(price), apply };
};
for (const [name, setup] of Object.entries({ byAction, byFact })) {
  const store = defineStore(name, setup)(createPinia());
  await store.apply("SALE");
  store.add(100);
  await store.apply("SALE");
  console.log(name.padEnd(9), store.total);
}
```

```text
byAction  171
byFact    180
```

Перший застосував знижку двічі до частини кошика.

**Урок:** дії записують **факти** (що сталося), геттери — **наслідки** (що з цього випливає). Наслідок, записаний як факт, старіє.

## Кілька способів зрозуміти

- **Електронна таблиця.** Клітинки — стан, формули — геттери, кнопка «імпорт» — дія. Ніхто не вписує суму руками поверх формули.
- **Команда й запит.** Питання не змінює світу, команда не відповідає на питання. Змішавши, втрачаєте право питати двічі.
- **Стійка реєстрації.** Дія — працівник за стійкою: знає правила, веде журнал. Присвоєння — відвідувач, що сам лізе в шухляду.

## Передбачте

1. Геттер `now: () => Date.now()`.

*Міркування:* назавжди перше значення.

2. `async`-дія без `try`, у компоненті `@click="store.load()"`.

*Міркування:* помилка стане необробленою відмовою промісу; Vue перехопить її для `errorHandler`, бо обробник повернув проміс. З `onClick: () => { store.load(); }` — ні.

3. Дія читає інше сховище **після** `await`.

*Міркування:* стан за цей час міг змінитися: прочитане до `await` вже не дійсне.

4. `$onAction` у компоненті.

*Міркування:* зніметься разом із ним; для загального — третій аргумент `true` або додаток.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `items.sort()` у геттері | змінює стан | `toSorted` |
| Стрілка в `actions` | `this` порожній | звичайний метод |
| `setLoading`, `setData` | правила в компонентах | намір |
| Три прапорці | неможливі стани | один `status` |
| `catch` із журналом | тиша для людини | зберегти або кинути |

## Шпаргалка

- Геттер = `computed`: лінивий, чистий, синхронний.
- Із параметром — кешуйте покажчик.
- Дія називає намір, записує факт.
- Повтори: спільний / останній / черга / відмова.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Скільки разів порахує?

```js
setActivePinia(createPinia());
let runs = 0;
const s = defineStore("s", () => { const a = ref(1); const b = ref(1); return { a, b, sum: computed(() => (runs++, a.value + 1)) }; })();
s.b = 5;
s.sum;
s.sum;
s.a = 2;
s.a = 1;
s.sum;
console.log(runs);
```

**2.** Чому `getters: { a: (s) => this.b }` не працює?

**3.** Що поверне `await store.pay(10)`, якщо дія нічого не повертає?

### Рівень 2. Розуміння

**4.** Чому «очистити кошик після оплати» не варто робити в `$onAction`?

**5.** Дія повертає проміс, а компонент показує `store.status`. Навіщо тоді проміс?

**6.** Чому `last` із §5 не `ref`?

### Рівень 3. Застосування

**7.** Напишіть загорнуту дію `useTask(fn)` зі станом і захистом від подвійного запуску.

```js
const useTask = (fn) => {
  const status = ref("idle");
  const error = shallowRef(null);
  const run = async (...args) => {
    if (status.value === "running") return { ok: false, reason: "busy" };
    status.value = "running";
    error.value = null;
    try {
      const value = await fn(...args);
      status.value = "done";
      return { ok: true, value };
    } catch (reason) {
      error.value = reason;
      status.value = "failed";
      return { ok: false, reason };
    }
  };
  return { status, error, run };
};
setActivePinia(createPinia());
const payments = [];
const useOrder = defineStore("order", () => {
  const { status, error, run } = useTask(async (sum) => (await sleep(5), payments.push(sum), sum));
  return { status, error, pay: run };
});
const order = useOrder();
const answers = await Promise.all([order.pay(50), order.pay(50)]);
console.log(answers.map(({ ok, reason }) => reason ?? ok), payments, order.status);
```

**8.** Виміряйте час кожної дії в усіх сховищах, не чіпаючи їх.

```js
const timing = [];
const pinia = createPinia();
pinia.use(({ store }) => {
  store.$onAction(({ name, after, onError }) => {
    const start = performance.now();
    const save = () => timing.push({ name: `${store.$id}.${name}`, slow: performance.now() - start > 15 });
    after(save);
    onError(save);
  }, true);
});
createApp({}).use(pinia);
const s = defineStore("s", () => ({ quick: () => 1, slow: () => sleep(20) }))(pinia);
s.quick();
await s.slow();
console.log(timing);
```

**9.** Кошик має геттер `discount(userId)`, що звертається до сервера. Переробіть.

### Відповіді

1. `2` — `b` не читали. Двічі змінене `a` спричинило один перерахунок під час читання, хоч значення й повернулося.

2. У стрілки немає власного `this`; пишіть `a() { return this.b; }`.

3. `undefined`, але дочекається завершення.

4. Наслідок стає невидимим у коді оплати. Підписники — для того, без чого застосунок працював би так само: журнал, виміри.

5. Викликач дізнається, що **його** виклик завершився: закрити вікно, перейти далі. `status` спільний для всіх.

6. Його ніхто не малює; реактивність лише додала б зайвих залежностей і потрапила б у стан.

7. `[true, "busy"] [50] done` — захист у браузері — лише зручність; справжній захист від подвійної оплати — ключ повтору на сервері.

8. `[{ name: "s.quick", slow: false }, { name: "s.slow", slow: true }]` — додаток бачить кожне сховище під час створення — детальніше в [07-pinia-plugins.md](07-pinia-plugins.md).

9. Знижка — дані, а не обчислення: дія завантажує її у стан за номером людини, геттер читає зі стану. Поки немає — чесне «ще не знаємо».
