# Проєкт: кошик, що нічого не губить

Гість складає кошик, закриває вкладку, повертається завтра, входить — і кошик зливається з тим, що на сервері. Мережа зникає посеред зміни, у другій вкладці хтось виходить, товар закінчується. Звичайна крамниця — і всі теми курсу одразу. Будуємо чотири сховища, один додаток і перевіряємо кожну історію.

Пов'язані нотатки: [05-stores-together.md](05-stores-together.md), [06-pinia-async-and-server-state.md](06-pinia-async-and-server-state.md), [07-pinia-plugins.md](07-pinia-plugins.md), [09-pinia-typescript-and-testing.md](09-pinia-typescript-and-testing.md), [12-vue-router-project.md](../router/12-vue-router-project.md), [[Pinia — зміст]].

---

## 1. Історії й рішення

| Історія | Рішення |
|---|---|
| гість закрив вкладку | кошик гостя — у браузері, з версією |
| увійшов | злиття: більша кількість, не сума |
| швидко натискає «+» | показуємо бажане, на сервер — останнє |
| сервер відмовив | бажане зникає, лишається підтверджене, людина бачить чому |
| вийшов | кошик порожній, пізня відповідь ігнорується |
| ціна змінилася | кошик тримає номери, ціни — з товарів |

Чому «більша, а не сума»? Гість поклав 2 чаї, увійшов, вийшов і знову ввійшов: сума дала б 4, 6, 8. Більша — **ідемпотентна**: повтор нічого не змінює. Це найважливіше рішення проєкту, і воно не технічне.

## 2. Сервер

`server.js`

```js
export const createServer = () => {
  const stock = { 1: { id: 1, name: "tea", price: 50, left: 5 }, 2: { id: 2, name: "cup", price: 90, left: 2 }, 3: { id: 3, name: "pot", price: 300, left: 1 } };
  const carts = { ann: { 1: 1, 3: 1 } };
  const server = { delay: 2, offline: false, calls: [], stock, carts };
  const answer = async (name, run) => {
    server.calls.push(name);
    await new Promise((resolve) => setTimeout(resolve, server.delay));
    if (server.offline) throw Object.assign(new Error("no connection"), { code: "offline" });
    return structuredClone(run());
  };
  const put = (user, id, count) => {
    if (count > stock[id].left) throw Object.assign(new Error(`only ${stock[id].left} left`), { code: "stock" });
    carts[user] ??= {};
    if (count) carts[user][id] = count;
    else delete carts[user][id];
    return carts[user];
  };
  server.api = {
    goods: () => answer("goods", () => Object.values(stock)),
    signIn: (name) => answer("signIn", () => ({ name })),
    cart: (user) => answer("cart", () => carts[user] ?? {}),
    setCount: (user, id, count) => answer(`set ${id}=${count}`, () => put(user, id, count)),
    order: (user, lines) =>
      answer("order", () => {
        for (const [id, count] of Object.entries(lines)) if (count > stock[id].left) throw Object.assign(new Error(`only ${stock[id].left} left`), { code: "stock" });
        for (const [id, count] of Object.entries(lines)) {
          stock[id].left -= count;
          delete carts[user]?.[id];
        }
        return { id: 1, lines };
      }),
  };
  return server;
};
```

## 3. Сховища

`stores.js`

```js
import { defineStore } from "pinia";
import { computed, inject, ref, shallowRef } from "vue";

export const useNotices = defineStore("notices", () => {
  const list = ref([]);
  return { list, show: (text) => list.value.push(text) };
});

export const useSession = defineStore("session", () => {
  const api = inject("api");
  const user = shallowRef(null);
  const signIn = async (name) => (user.value = await api.signIn(name));
  const signOut = () => (user.value = null);
  return { user, signIn, signOut };
});

export const useGoods = defineStore("goods", () => {
  const api = inject("api");
  const byId = shallowRef({});
  let running;
  const load = () =>
    (running ??= api.goods().then((list) => (byId.value = Object.fromEntries(list.map((item) => [item.id, item])))).finally(() => (running = undefined)));
  return { byId, load };
});

export const useCart = defineStore(
  "cart",
  () => {
    const api = inject("api");
    const session = useSession();
    const goods = useGoods();
    const notices = useNotices();
    const guest = ref({});
    const confirmed = ref({});
    const wanted = ref({});
    const busy = new Set();

    const counts = computed(() => {
      const all = { ...(session.user ? confirmed.value : guest.value), ...wanted.value };
      return Object.fromEntries(Object.entries(all).filter(([, count]) => count > 0));
    });
    const lines = computed(() => Object.entries(counts.value).filter(([id]) => goods.byId[id]).map(([id, count]) => ({ ...goods.byId[id], count, sum: goods.byId[id].price * count })));
    const total = computed(() => lines.value.reduce((all, { sum }) => all + sum, 0));
    const saving = computed(() => Object.keys(wanted.value).length > 0);

    const sync = async (id) => {
      if (busy.has(id)) return;
      busy.add(id);
      const owner = session.user;
      try {
        while (owner === session.user && id in wanted.value && wanted.value[id] !== (confirmed.value[id] ?? 0)) {
          const answer = await api.setCount(owner.name, id, wanted.value[id]);
          if (owner === session.user) confirmed.value = answer;
        }
      } catch (error) {
        if (owner === session.user) notices.show(`${goods.byId[id]?.name}: ${error.message}`);
      } finally {
        if (owner === session.user) delete wanted.value[id];
        busy.delete(id);
      }
    };
    const setCount = (id, count) => {
      const value = Math.max(0, Math.min(count, 99));
      if (!session.user) {
        if (value) guest.value[id] = value;
        else delete guest.value[id];
        return;
      }
      wanted.value[id] = value;
      return sync(id);
    };
    const add = (id) => setCount(id, (counts.value[id] ?? 0) + 1);

    const adopt = async () => {
      const owner = session.user;
      const remote = await api.cart(owner.name);
      if (owner !== session.user) return;
      confirmed.value = remote;
      const mine = Object.entries(guest.value).filter(([id, count]) => count > (remote[id] ?? 0));
      guest.value = {};
      await Promise.all(mine.map(([id, count]) => setCount(id, count)));
    };
    const forget = () => {
      guest.value = {};
      confirmed.value = {};
      wanted.value = {};
    };
    return { guest, confirmed, wanted, counts, lines, total, saving, setCount, add, adopt, forget };
  },
  { persist: { version: 2, pick: ["guest"], migrate: { 1: ({ items }) => ({ guest: Object.fromEntries(items.map((id) => [id, 1])) }) } } },
);
```

Три шари кошика: `guest` — належить браузерові; `confirmed` — копія сервера; `wanted` — наміри, накладені зверху. Екран бачить лише `counts`. Повторювана думка: **нічого не виправляти назад** — наміри просто знімають.

`sync` — петля, а не виклик: поки летить «3», людина натиснула до «5». Після відповіді петля бачить розбіжність і шле «5»; проміжне «4» ніхто не надсилав.

`owner === session.user` стоїть після **кожного** `await`. Тут порівнюються об'єкти: той самий `Ann`, що вийшов і ввійшов, — інша сесія.

## 4. Послідовності з кількох сховищ

`shop.js`

```js
import { createPinia } from "pinia";
import { createApp } from "vue";
import { persist } from "./persist.js";
import { useCart, useGoods, useNotices, useSession } from "./stores.js";

export const createShop = ({ api, storage }) => {
  const pinia = createPinia().use(persist(storage));
  const app = createApp({ render: () => null }).provide("api", api).use(pinia);
  const [session, goods, cart, notices] = [useSession, useGoods, useCart, useNotices].map((use) => use(pinia));
  const signIn = async (name) => {
    await session.signIn(name);
    await cart.adopt();
  };
  const signOut = () => {
    session.signOut();
    cart.forget();
  };
  const checkout = async () => {
    if (!session.user) return notices.show("sign in first");
    if (cart.saving) return notices.show("still saving");
    const ordered = { ...cart.counts };
    try {
      await api.order(session.user.name, ordered);
      cart.confirmed = Object.fromEntries(Object.entries(cart.confirmed).filter(([id, count]) => count !== ordered[id]));
      notices.show("order placed");
    } catch (error) {
      notices.show(error.message);
    }
    await goods.load();
  };
  return { app, pinia, session, goods, cart, notices, signIn, signOut, checkout };
};
```

`persist.js`

```js
export const persist = (storage) => ({ store, options }) => {
  if (!options.persist) return;
  const { version, pick, migrate = {} } = options.persist;
  const key = `shop:${store.$id}`;
  try {
    let { version: from, state } = JSON.parse(storage.getItem(key)) ?? { version, state: {} };
    for (; from < version; from++) state = migrate[from](state);
    store.$patch((current) => pick.forEach((name) => state[name] && (current[name] = state[name])));
  } catch {
    storage.removeItem(key);
  }
  store.$subscribe(
    (_, state) => {
      try {
        storage.setItem(key, JSON.stringify({ version, state: Object.fromEntries(pick.map((name) => [name, state[name]])) }));
      } catch {
        storage.removeItem(key);
      }
    },
    { detached: true },
  );
};
```

Чому `signIn` не дія сесії? Вона зачіпає кошик, а сесія про нього не знає — інакше стрілки замкнулися б: кошик уже залежить від сесії.

## 5. Гість стає покупцем

```js
import { createServer } from "./server.js";
import { createShop } from "./shop.js";
localStorage.clear();
const server = createServer();
const open = async () => {
  const shop = createShop({ api: server.api, storage: localStorage });
  await shop.goods.load();
  return shop;
};
const show = (label, { cart }) => console.log(label.padEnd(14), JSON.stringify(cart.counts), cart.total);
const first = await open();
first.cart.add(1);
first.cart.add(1);
first.cart.add(2);
await nextTick();
show("guest", first);
const second = await open();
show("next day", second);
await second.signIn("ann");
show("signed in", second);
await nextTick();
console.log("on server:", JSON.stringify(server.carts.ann), "| guest copy:", localStorage.getItem("shop:cart"));
second.signOut();
show("signed out", second);
await second.signIn("ann");
show("again", second);
```

```text
guest          {"1":2,"2":1} 190
next day       {"1":2,"2":1} 190
signed in      {"1":2,"2":1,"3":1} 490
on server: {"1":2,"2":1,"3":1} | guest copy: {"version":2,"state":{"guest":{}}}
signed out     {} 0
again          {"1":2,"2":1,"3":1} 490
```

Чай: 2 у гостя, 1 на сервері → 2. Горщик був лише на сервері — лишився. Повторний вхід нічого не подвоїв.

## 6. Швидкі пальці й погана мережа

```js
import { createServer } from "./server.js";
import { createShop } from "./shop.js";
const server = createServer();
server.carts.ann = { 1: 1 };
const shop = createShop({ api: server.api, storage: localStorage });
const { cart, notices } = shop;
await shop.goods.load();
await shop.signIn("ann");
server.calls.length = 0;
server.delay = 15;
const going = cart.add(1);
cart.add(1);
cart.add(1);
console.log("at once:", cart.counts, "saving:", cart.saving);
await going;
console.log("settled:", cart.counts, "saving:", cart.saving, server.calls);
await cart.setCount(1, 9);
console.log("too many:", cart.counts, notices.list);
server.offline = true;
await Promise.all([cart.add(2), cart.setCount(1, 1)]);
console.log("offline:", cart.counts, notices.list.slice(1));
server.offline = false;
const late = cart.setCount(1, 2);
shop.signOut();
await late;
console.log("late answer after sign-out:", cart.counts, cart.confirmed);
```

```text
at once: { 1: 4 } saving: true
settled: { 1: 4 } saving: false ["set 1=2", "set 1=4"]
too many: { 1: 4 } ["tea: only 5 left"]
offline: { 1: 4 } ["cup: no connection", "tea: no connection"]
late answer after sign-out: {} {}
```

Три натискання — два запити: перший полетів одразу, два наступні злилися в один.

## 7. Оформлення

```js
import { createServer } from "./server.js";
import { createShop } from "./shop.js";
localStorage.clear();
const server = createServer();
const shop = createShop({ api: server.api, storage: localStorage });
const { cart, notices } = shop;
await shop.goods.load();
await shop.checkout();
await shop.signIn("ann");
server.stock[3].left = 0;
await shop.checkout();
console.log(notices.list, cart.counts, "pot left:", shop.goods.byId[3].left);
await cart.setCount(3, 0);
const paying = shop.checkout();
await cart.add(2);
await paying;
console.log(notices.list.at(-1), cart.counts, "tea left:", shop.goods.byId[1].left);
```

```text
["sign in first", "only 0 left"] { 1: 1, 3: 1 } pot left: 0
order placed { 2: 1 } tea left: 4
```

Чашку додали, поки оформлювалося замовлення, — і вона лишилася. Замовили те, що людина бачила, коли натиснула.

Перевірка на сервері обов'язкова: браузер показав «є», а за хвилину горщик купили. Кошик нічого не бронює.

## 8. Вигляд

Після такого сховища компонент майже порожній:

`CartPage.vue`

```vue
<script setup>
import { useCart } from "./stores.js";

const cart = useCart();
defineEmits(["checkout"]);
</script>

<template>
  <ul>
    <li v-for="line in cart.lines" :key="line.id">
      {{ line.name }} × {{ line.count }}
      <button :aria-label="`more ${line.name}`" @click="cart.add(line.id)">+</button>
    </li>
  </ul>
  <p v-if="!cart.lines.length">empty</p>
  <b :aria-busy="cart.saving">{{ cart.total }}</b>
  <button :disabled="!cart.lines.length || cart.saving" @click="$emit('checkout')">order</button>
</template>
```

```js
import { createServer } from "./server.js";
import { createShop } from "./shop.js";
localStorage.clear();
const server = createServer();
const shop = createShop({ api: server.api, storage: localStorage });
await shop.goods.load();
await mount({ components: { CartPage }, setup: () => ({ order: shop.checkout }), template: `<CartPage @checkout="order" />` }, {}, { plugins: [shop.pinia] });
console.log($("p").textContent, $("button").disabled);
shop.cart.add(2);
await settle();
await click("+");
console.log($("li").textContent.trim().replace(/\s+/g, " "), "|", $("b").textContent);
```

```text
empty true
cup × 2 + | 180
```

## Ключовий приклад: злиття кошиків

**Спосіб 1 — замінити.** Взяти серверний: гість утратив вибране. Взяти гостевий: зник горщик, покладений учора з телефона.

**Спосіб 2 — скласти.** Кожен новий вхід подвоює.

**Спосіб 3 — взяти більше.** Не губить і не множить.

```js
const ways = {
  replace: (remote, guest) => ({ ...guest }),
  sum: (remote, guest) => Object.fromEntries([...new Set([...Object.keys(remote), ...Object.keys(guest)])].map((id) => [id, (remote[id] ?? 0) + (guest[id] ?? 0)])),
  max: (remote, guest) => Object.fromEntries([...new Set([...Object.keys(remote), ...Object.keys(guest)])].map((id) => [id, Math.max(remote[id] ?? 0, guest[id] ?? 0)])),
};
const remote = { tea: 1, pot: 1 };
const guest = { tea: 2 };
for (const [name, join] of Object.entries(ways)) {
  const once = join(remote, guest);
  const twice = join(once, guest);
  console.log(name.padEnd(8), JSON.stringify(once), "| repeated:", JSON.stringify(twice) === JSON.stringify(once) ? "same" : JSON.stringify(twice), "| pot kept:", "pot" in once);
}
```

```text
replace  {"tea":2} | repeated: same | pot kept: false
sum      {"tea":3,"pot":1} | repeated: {"tea":5,"pot":1} | pot kept: true
max      {"tea":2,"pot":1} | repeated: same | pot kept: true
```

**Урок:** якщо подія може статися двічі — а вхід, повтор запиту й друга вкладка таки стануться, — обирайте дію, для якої двічі дорівнює разу.

## Кілька способів зрозуміти

- **Кальки.** Підтверджене — креслення; наміри — калька зверху. Відмовили — зняли кальку.
- **Касир і каса.** Кошик записує, що ви хочете; каса (сервер) вирішує, що продано. Плутати їх — обіцяти те, чого немає.

## Передбачте

1. `wanted` теж у `persist`.

*Міркування:* після F5 наміри є, а `sync` ніхто не запустив: «зберігаємо» навічно. Або не зберігати, або відновлювати петлю.

2. Дві вкладки змінюють кількість одного товару.

*Міркування:* останній запис переможе на сервері; перша вкладка не знатиме, доки не перечитає. Виправить `BroadcastChannel` або оновлення під час повернення до вкладки.

3. `setCount` без `busy`.

*Міркування:* два запити в дорозі можуть дійти до сервера навпаки: останнім запишеться старіше бажання. Екран і сервер збіжаться — на хибному числі.

4. Товар прибрали з продажу.

*Міркування:* `goods.byId[id]` немає — рядок зникне з `lines`, але лишиться в `counts`. Покажіть «більше не продається», а не ховайте.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Ціна в кошику | застаріла | номер і кількість |
| Відкат знімком | губить сусідні зміни | шар намірів |
| `cart.clear()` після оплати | зникає додане тим часом | прибрати замовлене |
| Не перевіряти власника | чужий кошик | порівняти після `await` |

## Шпаргалка

- `guest` / `confirmed` / `wanted` → `counts`.
- Петля: доки бажане ≠ підтверджене.
- Злиття — ідемпотентне.
- Послідовності — поза сховищами.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чому `busy` — звичайний `Set`, а не `ref`?

**2.** Чому `byId` — `shallowRef`?

**3.** Що зберігається в браузері після входу?

### Рівень 2. Розуміння

**4.** Навіщо копія `ordered` на початку `checkout`?

**5.** Чому повідомлення про нестачу показує сховище кошика, а не сторінка?

**6.** Що станеться, якщо `signOut` спершу забуде кошик, а тоді скине людину?

### Рівень 3. Застосування

**7.** Перевірте випадковими діями дві речі: після затишшя екран і сервер збігаються, а без збоїв мережі перемагає **останнє** бажання.

```js
import { createServer } from "./server.js";
import { createShop } from "./shop.js";
const random = (seed) => () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
const storage = { getItem: () => null, setItem() {}, removeItem() {} };
const problems = { mismatch: 0, "lost wish": 0 };
await Promise.all(Array.from({ length: 40 }, async (_, i) => {
  const next = random(i + 1);
  const failures = i % 2 === 1;
  const server = createServer();
  Object.values(server.stock).forEach((item) => (item.left = 9));
  const shop = createShop({ api: server.api, storage });
  await shop.goods.load();
  await shop.signIn("ann");
  const last = { ...shop.cart.counts };
  const going = [];
  for (let step = 0; step < 25; step++) {
    server.delay = next() * 12;
    server.offline = failures && next() < 0.2;
    const id = 1 + Math.floor(next() * 3);
    last[id] = Math.floor(next() * 4);
    going.push(shop.cart.setCount(id, last[id]));
    if (next() < 0.5) await sleep(next() * 4);
  }
  await Promise.all(going);
  await sleep(20);
  const same = (a, b) => [1, 2, 3].every((id) => (a[id] ?? 0) === (b[id] ?? 0));
  if (!same(shop.cart.counts, server.carts.ann) || shop.cart.saving) problems.mismatch++;
  if (!failures && !same(shop.cart.counts, last)) problems["lost wish"]++;
}));
console.log(problems);
```

**8.** Відкрийте застосунок із записом першої версії та із зіпсованим.

```js
import { createServer } from "./server.js";
import { createShop } from "./shop.js";
for (const saved of [`{"version":1,"state":{"items":[1,2]}}`, `{"version":1,"state":{}}`, `{oops`]) {
  localStorage.setItem("shop:cart", saved);
  const shop = createShop({ api: createServer().api, storage: localStorage });
  await shop.goods.load();
  console.log(JSON.stringify(shop.cart.counts));
}
```

**9.** Як додати «обране», не чіпаючи кошика?

### Відповіді

1. Це внутрішній замок; його не малюють і не передають.

2. Товари замінюються цілим списком і не змінюються всередині.

3. Порожній `guest`: підтверджене належить серверові й у браузері не лишається.

4. Замовити й прибрати саме те, що людина бачила; додане під час запиту лишиться.

5. Зміну можна зробити з будь-якого місця; пояснення має бути всюди. Саме **показує** його компонент сповіщень.

6. Між рядками `await` немає, тож нічого. Якби був — `forget` очистив би, а пізня відповідь ще пройшла б перевірку власника.

7. `{ mismatch: 0, "lost wish": 0 }` — сорок різних негод — жодної розбіжності й жодного загубленого бажання. Приберіть рядок із `busy`: екран і сервер і далі збігатимуться, а от бажання почнуть губитися. Перша перевірка цього не помічає — тому їх дві.

8. Вивід:

   ```text
   {"1":1,"2":1}
   {}
   {}
   ```

   Стара версія перетворилася, зіпсовані — порожній кошик замість білого екрана.

9. Окреме сховище тієї самої будови; спільне — шар намірів із петлею — винести у composable `useOptimisticMap(send)`, коли користувачів стане двоє, а не раніше.
