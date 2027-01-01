# Проєкт: каталог крамниці

Зберемо все: каталог, де фільтр живе в адресі; сторінка товару з даними до показу; кабінет за входом; заголовки, фокус, помилки. Ніякого справжнього сервера — його зіграє функція, — зате поведінку перевіримо всю: шлях уявної відвідувачки від прямого посилання до виходу.

Пов'язані нотатки: [05-param-changes-and-data-loading.md](05-param-changes-and-data-loading.md), [06-url-state.md](06-url-state.md), [07-auth-and-access.md](07-auth-and-access.md), [08-lazy-scroll-focus.md](08-lazy-scroll-focus.md), [[Vue Router — зміст]].

---

## 1. Вимоги

1. `/goods?q=&sort=&page=` — каталог. Посилання відтворює екран. Зламаний запит — типові значення.
2. `/goods/7` — товар. Немає товару — «не знайдено» на тій самій адресі.
3. `/account` — лише після входу, з поверненням.
4. Заголовок, фокус, смужка, зрозуміла помилка, коли сервер мовчить.
5. Швидкі кліки не показують чужого.

Перш ніж писати, розкладемо стан за власниками ([06-url-state.md](06-url-state.md), §1): фільтр — адреса; товар — дані переходу; людина — сесія; текст у полі пошуку — компонент. Якщо цей крок пропустити, решта перетвориться на синхронізацію копій.

## 2. Сервер

`api.js`

```js
const goods = Array.from({ length: 23 }, (_, i) => ({ id: i + 1, name: `${["tea", "cup", "pot"][i % 3]} ${i + 1}`, price: ((i * 37) % 90) + 10 }));
export const settings = { delay: 5, down: false, session: null, calls: [] };

const answer = async (path, signal, make) => {
  settings.calls.push(path);
  await new Promise((resolve) => setTimeout(resolve, settings.delay));
  signal?.throwIfAborted();
  if (settings.down) throw new Error("server is down");
  return make();
};

export const api = {
  list: ({ q, sort, page }, signal) =>
    answer("list", signal, () => {
      const found = goods.filter(({ name }) => name.includes(q)).sort((a, b) => (sort === "price" ? a.price - b.price : a.id - b.id));
      return { items: found.slice((page - 1) * 5, page * 5), pages: Math.max(1, Math.ceil(found.length / 5)) };
    }),
  one: (id, signal) => answer(`one ${id}`, signal, () => goods.find((item) => item.id === id) ?? null),
  me: () => answer("me", undefined, () => settings.session),
  signIn: (name) => answer("signIn", undefined, () => (settings.session = { name })),
  signOut: () => answer("signOut", undefined, () => (settings.session = null)),
};
```

## 3. Фільтр: одна схема туди й назад

`filter.js`

```js
const sorts = ["name", "price"];
const one = (value) => [value].flat()[0] ?? "";

export const readFilter = (query) => ({
  q: one(query.q).trim(),
  sort: sorts.includes(one(query.sort)) ? one(query.sort) : "name",
  page: /^[1-9]\d{0,3}$/.test(one(query.page)) ? Number(one(query.page)) : 1,
});

export const writeFilter = ({ q, sort, page }) => ({ q: q || undefined, sort: sort === "name" ? undefined : sort, page: page === 1 ? undefined : page });
```

Властивість, яку перевіряє тест: `readFilter(writeFilter(x))` дає `x`. Вона дорожча за десять прикладів.

## 4. Сесія

`session.js`

```js
import { shallowRef } from "vue";
import { api } from "./api.js";

export const createSession = () => {
  const user = shallowRef();
  let checking;
  return {
    user,
    ready: () => (checking ??= api.me().then((value) => (user.value = value), () => (user.value = null))),
    signIn: async (name) => (user.value = await api.signIn(name)),
    signOut: async () => {
      await api.signOut();
      user.value = null;
    },
  };
};
```

## 5. Сторінки

`Catalog.vue`

```vue
<script setup>
import { onScopeDispose, ref, shallowRef, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { api } from "./api.js";
import { readFilter, writeFilter } from "./filter.js";

const route = useRoute();
const router = useRouter();
const result = shallowRef({ items: [], pages: 1 });
const failed = ref(false);
const draft = ref(readFilter(route.query).q);
let timer;

const link = (patch) => ({ name: "goods", query: { ...route.query, ...writeFilter({ ...readFilter(route.query), ...patch }) } });
const search = () => {
  clearTimeout(timer);
  if (draft.value.trim() !== readFilter(route.query).q) router.replace(link({ q: draft.value.trim(), page: 1 }));
};
const load = async (filter, _, onCleanup) => {
  const controller = new AbortController();
  onCleanup?.(() => controller.abort());
  try {
    result.value = await api.list(filter, controller.signal);
    failed.value = false;
  } catch (error) {
    if (!controller.signal.aborted) failed.value = true;
  }
};

watch(draft, () => {
  clearTimeout(timer);
  timer = setTimeout(search, 20);
});
watch(() => readFilter(route.query).q, (q) => {
  if (q !== draft.value.trim()) draft.value = q;
});
watch(() => JSON.stringify(readFilter(route.query)), (_, __, onCleanup) => load(readFilter(route.query), _, onCleanup), { immediate: true });
onScopeDispose(() => clearTimeout(timer));
</script>

<template>
  <h1 tabindex="-1">Goods</h1>
  <form role="search" @submit.prevent="search"><input v-model="draft" aria-label="Search" /></form>
  <RouterLink :to="link({ sort: 'price', page: 1 })">by price</RouterLink>
  <p v-if="failed" role="alert">Could not load. <button @click="load(readFilter(route.query))">retry</button></p>
  <ul v-else>
    <li v-for="item in result.items" :key="item.id"><RouterLink :to="{ name: 'item', params: { id: item.id } }">{{ item.name }}</RouterLink></li>
  </ul>
  <nav aria-label="Pages"><RouterLink v-for="n in result.pages" :key="n" :to="link({ page: n })">{{ n }}</RouterLink></nav>
</template>
```

`Item.vue`

```vue
<script setup>
defineProps({ item: { type: Object, required: true } });
</script>

<template>
  <h1 tabindex="-1">{{ item.name }}</h1>
  <p>{{ item.price }}</p>
</template>
```

`link` доповнює чинний запит, а не будує новий: чужа мітка `utm` має вціліти, а типове значення з `undefined` зітре застаріле.

Зауважте рядок із `JSON.stringify(readFilter(…))`. Стежимо не за `route.query`, а за **змістом** фільтра: чужий `?utm=mail` чи зламана `page=abc` запит не повторять.

`Item` про маршрути не знає нічого — отримує готовий товар. Вікно «швидкий перегляд» вжиє його без змін.

## 6. Маршрути й правила

`shop.js`

```js
import { h, nextTick, ref } from "vue";
import { createRouter, RouterView, START_LOCATION } from "vue-router";
import { api } from "./api.js";
import Catalog from "./Catalog.vue";
import Item from "./Item.vue";
import { createSession } from "./session.js";

const heading = (text) => ({ render: () => h("h1", { tabindex: -1 }, text) });
const missing = (to) => ({ name: "missing", params: { rest: to.path.slice(1).split("/") }, query: to.query, hash: to.hash });
const inside = (router, next) => (typeof next === "string" && /^\/(?![/\\])/.test(next) && router.resolve(next).name !== "login" ? next : "/goods");

export const createShop = ({ history }) => {
  const session = createSession();
  const busy = ref(false);
  const problem = ref("");
  let latest;

  const loadItem = async (to) => {
    const item = await api.one(Number(to.params.id));
    if (!item) return missing(to);
    to.meta.item = item;
    to.meta.title = item.name;
  };

  const routes = [
    { path: "/", redirect: { name: "goods" } },
    { path: "/goods", name: "goods", component: Catalog, meta: { title: "Goods" } },
    { path: "/goods/:id(\\d+)", name: "item", component: Item, props: (route) => ({ item: route.meta.item }), meta: { load: loadItem } },
    { path: "/login", name: "login", component: heading("Sign in"), meta: { title: "Sign in" } },
    { path: "/account", component: RouterView, meta: { auth: true }, children: [{ path: "", name: "account", component: heading("Account"), meta: { title: "Account" } }] },
    { path: "/:rest(.*)*", name: "missing", component: heading("Not found"), meta: { title: "Not found" } },
  ];
  const router = createRouter({ history, routes, scrollBehavior: (to, from, saved) => saved ?? (to.path === from.path ? undefined : { top: 0 }) });

  router.beforeEach((to) => {
    latest = to;
    busy.value = true;
    problem.value = "";
  });
  router.beforeEach(async (to) => {
    if (!to.meta.auth && to.name !== "login") return;
    await session.ready();
    if (to.meta.auth && !session.user.value) return { name: "login", query: { next: to.fullPath } };
    if (to.name === "login" && session.user.value) return inside(router, to.query.next);
  });
  router.beforeResolve((to) => to.meta.load?.(to));
  router.afterEach(async (to, from, failure) => {
    if (to !== latest) return;
    busy.value = false;
    const first = from === START_LOCATION;
    if (failure || (!first && to.path === from.path)) return;
    document.title = `${to.meta.title} · Shop`;
    if (first) return;
    await nextTick();
    document.querySelector("h1")?.focus({ preventScroll: true });
  });
  router.onError((error, to) => {
    if (to !== latest) return;
    busy.value = false;
    problem.value = `Could not open ${to.fullPath}`;
  });

  const signIn = async (name) => {
    await session.signIn(name);
    await router.replace(inside(router, router.currentRoute.value.query.next));
  };
  const signOut = async () => {
    await session.signOut();
    if (router.currentRoute.value.meta.auth) await router.replace({ name: "goods" });
  };
  const App = { render: () => [problem.value && h("p", { role: "alert" }, problem.value), h("main", { "aria-busy": busy.value }, h(RouterView))] };
  return { App, router, session, signIn, signOut, busy, problem };
};
```

Чому `loadItem` у `beforeResolve`, а не в `beforeEnter`? `beforeEnter` не спрацює між товарами, а `beforeResolve` спрацьовує на **кожному** переході, тож другий гачок не потрібен. Зворотний бік: на зміну `#reviews` він теж завантажить товар ще раз — вдячне місце для кешу.

`to.meta` — новий об'єкт на кожен перехід, тому дані скасованого просто зникнуть разом із ним.

## 7. Прогулянка

```js
import { api, settings } from "./api.js";
import { createShop } from "./shop.js";
const shop = createShop({ history: createMemoryHistory() });
const { router } = shop;
await router.push("/goods?sort=price&page=2&page=x&utm=mail");
await mount(shop.App, {}, { plugins: [router] });
const items = () => [...document.querySelectorAll("li")].map((li) => li.textContent).join(", ");
const show = async (label) => (await sleep(40), console.log(`${label.padEnd(15)} ${router.currentRoute.value.fullPath.padEnd(34)} ${document.title} | ${items() || $("h1").textContent}`));
await show("deep link");
await type("tea", "input");
await show("search");
const before = settings.calls.length;
await router.push({ query: { ...router.currentRoute.value.query, utm: "x" } });
await show(`utm, +${settings.calls.length - before} calls`);
await router.push("/goods/4");
await show("item");
console.log("focus:", document.activeElement.textContent);
await router.push("/goods/5");
await show("next item");
await router.push("/goods/99?a=1");
await show("no such item");
await router.push("/account");
await show("guard");
await shop.signIn("Ann");
await show("signed in");
await shop.signOut();
await show("signed out");
```

```text
deep link       /goods?sort=price&page=2&page=x&utm=mail Goods · Shop | pot 21, tea 4, pot 9, cup 14, tea 19
search          /goods?sort=price&utm=mail&q=tea   Goods · Shop | tea 1, tea 16, tea 4, tea 19, tea 7
utm, +0 calls   /goods?sort=price&utm=x&q=tea      Goods · Shop | tea 1, tea 16, tea 4, tea 19, tea 7
item            /goods/4                           tea 4 · Shop | tea 4
focus: tea 4
next item       /goods/5                           cup 5 · Shop | cup 5
no such item    /goods/99?a=1                      Not found · Shop | Not found
guard           /login?next=/account               Sign in · Shop | Sign in
signed in       /account                           Account · Shop | Account
signed out      /goods                             Goods · Shop | tea 1, cup 2, pot 3, tea 4, cup 5
```

## 8. Негода

```js
import { settings } from "./api.js";
import { createShop } from "./shop.js";
const shop = createShop({ history: createMemoryHistory() });
const { router } = shop;
router.onError(() => {});
await router.push("/goods");
await mount(shop.App, {}, { plugins: [router] });
await sleep(30);
settings.delay = 40;
const slow = router.push("/goods/1");
await sleep(5);
settings.delay = 5;
await router.push("/goods/2");
await slow;
await sleep(50);
console.log("fast clicks:", $("h1").textContent, router.currentRoute.value.path, "busy:", shop.busy.value);
settings.down = true;
await router.push("/goods/3").catch(() => {});
await settle();
console.log("server down:", router.currentRoute.value.path, "|", $("[role=alert]").textContent, "| busy:", shop.busy.value);
await router.push("/goods");
await sleep(20);
console.log("list down:", $("[role=alert]").textContent);
settings.down = false;
await click("retry");
await sleep(20);
console.log("after retry:", document.querySelectorAll("li").length);
const login = createShop({ history: createMemoryHistory() });
settings.session = null;
await login.router.push("/login?next=//evil.test");
await login.signIn("Ann");
console.log("bad next:", login.router.currentRoute.value.fullPath);
```

```text
fast clicks: cup 2 /goods/2 busy: false
server down: /goods/2 | Could not open /goods/3 | busy: false
list down: Could not load. retry
after retry: 5
bad next: /goods
```

Два різні види помилок, і це навмисно. Товар без даних не має сенсу — перехід не відбувся, людина лишилася, де була, з повідомленням. Каталог без даних має: заголовок, пошук, кнопка «ще раз».

## Ключовий приклад: «назад» у каталог

Людина на третій сторінці пошуку відкрила товар і повернулася. Що буде з прокруткою й запитом?

**Спосіб 1 — як є.** Адреса відтворить фільтр (це вже половина справи), список завантажиться знову, прокрутка — ні: він низький.

**Спосіб 2 — `KeepAlive` навколо каталогу.** Усе лишається, але спостерігачі живуть: каталог, схований у пам'яті, реагуватиме на чужий `route.query` і робитиме запити, поки ви на товарі.

**Спосіб 3 — кеш результатів за ключем фільтра.** Список з'являється миттєво, висота справжня, оновлення — тихо.

```js
import { api, settings } from "./api.js";
import { readFilter } from "./filter.js";
const cache = new Map();
const cached = async (filter, show) => {
  const key = JSON.stringify(filter);
  if (cache.has(key)) show(cache.get(key), "cache");
  const fresh = await api.list(filter);
  cache.set(key, fresh);
  show(fresh, "server");
};
const log = [];
const open = (query) => cached(readFilter(query), ({ items }, from) => log.push(`${from}: ${items.length}`));
await open({ q: "tea" });
const going = open({ q: "tea", utm: "x" });
console.log(log);
await going;
console.log(log);
```

```text
["server: 5", "cache: 5"]
["server: 5", "cache: 5", "server: 5"]
```

**Урок:** адреса відтворює **що** показати, кеш — **як швидко**. Тому ключем кешу стає саме розібраний фільтр.

## Кілька способів зрозуміти

- **Три власники.** Адреса володіє виглядом, перехід — товаром, сесія — людиною. Кожна вада проєкту під час розробки була спробою дати чомусь двох.
- **Ворота за воротами.** Вартовий прав → завантаження → показ: що ближче до кінця, то дорожче, і зупинятися варто якнайраніше.

## Передбачте

1. Прибрати `if (to !== latest)` в `afterEach`.

*Міркування:* скасований перехід вимкне смужку, хоча другий триває.

2. `watch(() => route.query, …)` замість рядка.

*Міркування:* об'єкт новий на кожен перехід: зайвий запит через `utm`.

3. `meta: { load }` на батькові й дитині.

*Міркування:* злиття лишить лише дитячий. Для кількох — перебирати `matched`.

4. Введено пошук і за 10 мс клацнуто на товар.

*Міркування:* таймер скасовано в `onScopeDispose`, адреса товару чиста.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Два власники фільтра | «назад» не працює | адреса |
| Завантаження у `beforeEnter` | товар 2 не завантажиться | `beforeResolve` |
| Спільне повідомлення для всіх помилок | людина не знає, що робити | перехід / на місці |
| `createShop` у модулі | тести й SSR діляться станом | функція |

## Шпаргалка

- Стан → власник → тоді код.
- `createShop({ history })` — нічого глобального.
- Порядок вартових: журнал → права → дані.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чому каталог посилається `link({ page: 1 })` під час зміни сортування?

**2.** Чому `App` повертає масив, а не один елемент?

**3.** Що покаже `/goods/abc`?

### Рівень 2. Розуміння

**4.** Навіщо два `beforeEach`, а не один?

**5.** Чому `inside` перевіряє ще й назву `login`?

**6.** Перевірка властивості: що ще варто довести про `readFilter`?

### Рівень 3. Застосування

**7.** Перевірте властивість «туди й назад» на випадкових фільтрах.

```js
import { readFilter, writeFilter } from "./filter.js";
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: {} }] });
const pick = (list) => list[Math.floor(Math.random() * list.length)];
let failures = 0;
for (let i = 0; i < 500; i++) {
  const filter = { q: pick(["", "tea", "a&b=c", "чай ☕", "50%", "#1 +2"]), sort: pick(["name", "price"]), page: 1 + Math.floor(Math.random() * 50) };
  const url = router.resolve({ path: "/", query: writeFilter(filter) }).fullPath;
  if (JSON.stringify(readFilter(router.resolve(url).query)) !== JSON.stringify(filter)) failures++;
}
const garbage = [{ q: null }, { page: ["x", "2"] }, { sort: "__proto__" }, { page: "1e3" }, { page: "-1" }];
console.log(failures, garbage.map((query) => JSON.stringify(readFilter(query))));
```

**8.** Додайте чернетку відгуку, що не губиться під час переходу.

**9.** Який один тест у справжньому браузері найцінніший для цього проєкту?

### Відповіді

1. П'ята сторінка старого порядку не має змісту в новому.

2. Фрагмент: повідомлення й `main` поруч. Анімувати корінь тут не потрібно.

3. «Not found»: вираз `\\d+` не пустив, і підійшов останній маршрут.

4. Різні обов'язки: перший — облік, працює завжди; другий — права, може перенаправити. Порядок реєстрації — порядок виконання.

5. `next=/login` після входу повів би на вхід, а той — знову сюди.

6. Не падає на будь-якому вході, і повторне застосування нічого не змінює: зламаний запит після читання й запису стає правильним.

7. `0 ["{\"q\":\"\",\"sort\":\"name\",\"page\":1}", "{\"q\":\"\",\"sort\":\"name\",\"page\":1}", "{\"q\":\"\",\"sort\":\"name\",\"page\":1}", "{\"q\":\"\",\"sort\":\"name\",\"page\":1}", "{\"q\":\"\",\"sort\":\"name\",\"page\":1}"]` — перевірка проходить через справжню адресу, тож охоплює й кодування.

8. `onBeforeRouteLeave` зберігає її в сховищі браузера за ключем товару; під час відкриття — відновити. Питати людину не треба: нічого не зникає.

9. Відкрити `/goods/7` напряму на зібраній версії, оновити, повернутися до каталогу з фільтром: перевіряє сервер, ліниві файли, історію й адресу одразу.
