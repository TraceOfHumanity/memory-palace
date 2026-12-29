# Vue Router: адреса як стан

У застосунку на одній сторінці браузер нічого не перевантажує, але адреса має жити: її копіюють, повертаються «назад», відкривають у новій вкладці. Маршрутизатор пов'язує **адресу** з **компонентом**.

Пов'язані нотатки: [url.md](../browser/url.md), [03-vue-components.md](03-vue-components.md), [10-pinia.md](10-pinia.md).

## 1. Найменший

```js
const Home = { template: `<p>home</p>` };
const Goods = {
  setup: () => ({ route: useRoute() }),
  template: `<p>goods {{ route.params.id }} {{ route.query.sort }}</p>`,
};
const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: "/", component: Home },
    { path: "/goods/:id(\\d+)", name: "goods", component: Goods },
    { path: "/:rest(.*)*", component: { template: `<p>not found</p>` } },
  ],
});
const App = {
  template: `<RouterLink to="/">home</RouterLink><RouterLink :to="{ name: 'goods', params: { id: 7 } }">tea</RouterLink><RouterView />`,
};
router.push("/");
await router.isReady();
await mount(App, {}, { plugins: [router] });
const show = () => console.log(router.currentRoute.value.fullPath.padEnd(18), $("p").textContent);
show();
for (const to of ["/goods/7?sort=price", "/goods/abc", { name: "goods", params: { id: 9 } }]) {
  await router.push(to);
  show();
}
console.log($("a:nth-of-type(2)").getAttribute("href"));
```

```text
/                  home
/goods/7?sort=price goods 7 price
/goods/abc         not found
/goods/9           goods 9 
/goods/7
```

- `<RouterView>` — місце для сторінки, `<RouterLink>` — справжнє `<a href>`: відкривається в новій вкладці.
- Посилайтеся **за назвою**: шлях зміниться — посилання вціліють.
- `useRoute()` — де ми (реактивний, лише читання); `useRouter()` — куди піти.
- `params` — завжди **рядки**.

У застосунку історія — `createWebHistory()`. Сервер має на будь-яку адресу віддавати `index.html`, інакше оновлення сторінки дасть 404. `createWebHashHistory()` (`/#/goods`) обходиться без цього, та пошуковим системам гірше.

## 2. Той самий компонент, інший параметр

`/users/1` → `/users/2`: компонент **не** створюється наново.

```js
const make = (name, setup) => ({ setup: () => setup(useRoute()), template: `<p>${name} {{ user }}</p>` });
const load = async (id) => (await sleep(5), `user ${id}`);
const Once = make("once ", (route) => {
  const user = ref();
  load(route.params.id).then((value) => (user.value = value));
  return { user };
});
const Watched = make("watch", (route) => {
  const user = ref();
  watch(
    () => route.params.id,
    async (id) => (user.value = await load(id)),
    { immediate: true },
  );
  return { user };
});
for (const component of [Once, Watched]) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/users/:id", component }],
  });
  await router.push("/users/1");
  await mount({ template: `<RouterView />` }, {}, { plugins: [router] });
  await sleep(20);
  await router.push("/users/2");
  await sleep(20);
  console.log(text());
}
```

```text
once user 1
watch user 2
```

Ліки: `watch` на параметр або `<RouterView :key="route.path" />` — тоді сторінка народжується щоразу.

Краще отримувати параметри **пропсами** — сторінка не залежить від маршрутизатора: `{ path: "/users/:id", component: User, props: true }`.

## 3. Вкладені маршрути

```js
const Layout = { template: `<section><h1>Account</h1><RouterView /></section>` };
const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    {
      path: "/account",
      component: Layout,
      children: [
        { path: "", component: { template: `<p>main</p>` } },
        { path: "orders", component: { template: `<p>orders</p>` }, meta: { title: "Orders" } },
      ],
    },
  ],
});
await router.push("/account/orders");
await mount({ template: `<RouterView />` }, {}, { plugins: [router] });
console.log(html(), router.currentRoute.value.matched.length, router.currentRoute.value.meta.title);
```

```text
<section><h1>Account</h1><p>orders</p></section> 2 Orders
```

Кожен рівень — свій `<RouterView>`. Каркас лишається, міняється лише вкладене.

## 4. Вартові

```js
const user = ref(null);
const log = [];
const page = (name) => ({ template: `<p>${name}</p>` });
const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: "/", component: page("home") },
    { path: "/login", name: "login", component: page("login") },
    {
      path: "/admin",
      component: page("admin"),
      meta: { needsUser: true },
      beforeEnter: () => void log.push("beforeEnter"),
    },
  ],
});
router.beforeEach((to) => {
  if (to.meta.needsUser && !user.value) return { name: "login", query: { next: to.fullPath } };
});
router.afterEach((to, from, failure) => log.push(`${from.path} → ${to.path}${failure ? " failed" : ""}`));
await router.push("/");
await router.push("/admin");
console.log(router.currentRoute.value.fullPath);
user.value = "Ann";
await router.push(router.currentRoute.value.query.next);
console.log(log);
```

```text
/login?next=/admin
["/ → /", "/ → /login", "beforeEnter", "/login → /admin"]
```

Вартовий повертає: нічого — далі; `false` — скасувати; адресу — перейти туди. `async` — маршрутизатор зачекає. У старому коді — третій параметр `next()`; тепер його не вживають.

Порядок: `onBeforeRouteLeave` → `beforeEach` → `onBeforeRouteUpdate` → `beforeEnter` → `beforeResolve` → перехід → `afterEach`.

**Це зручність, а не захист**: код сторінки однаково в браузері. Права перевіряє сервер. А перевіряючи `next`, дозволяйте лише свої адреси — інакше чуже посилання після входу заведе куди завгодно.

Не випустити з незбереженим:

```js
const dirty = ref(true);
const Edit = {
  setup() {
    onBeforeRouteLeave(() => !dirty.value);
    return () => "edit";
  },
};
const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: "/", component: Edit },
    { path: "/b", component: { template: "b" } },
  ],
});
await router.push("/");
await mount({ template: `<RouterView />` }, {}, { plugins: [router] });
const failure = await router.push("/b");
console.log(text(), Boolean(failure));
dirty.value = false;
await router.push("/b");
console.log(text());
```

```text
edit true
b
```

Закриття вкладки він не бачить: для неї — подія `beforeunload`.

## 5. Стан у запиті

Фільтри, сторінка, вкладка — в адресі: переживуть оновлення й копіювання.

```js
const useQueryParam = (name, fallback) => {
  const route = useRoute();
  const router = useRouter();
  return computed({
    get: () => route.query[name] ?? fallback,
    set: (value) =>
      router.replace({ query: { ...route.query, [name]: value === fallback ? undefined : value } }),
  });
};
const Page = {
  setup: () => ({ sort: useQueryParam("sort", "name") }),
  template: `<button @click="sort = sort === 'name' ? 'price' : 'name'">{{ sort }}</button>`,
};
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: Page }] });
await router.push("/?page=2");
await mount({ template: `<RouterView />` }, {}, { plugins: [router] });
await click("name");
await sleep(5);
console.log(router.currentRoute.value.fullPath, text());
await click("price");
await sleep(5);
console.log(router.currentRoute.value.fullPath, text());
```

```text
/?page=2&sort=price price
/?page=2 name
```

`replace` не засмічує історію; `push` — коли «назад» має повернути попередній фільтр.

## 6. Ліниві сторінки, прокрутка

```js
const router = createRouter({
  history: createWebHistory(),
  routes: [{ path: "/admin", component: () => import("./pages/Admin.vue") }],
  scrollBehavior: (to, from, saved) => saved ?? (to.hash ? { el: to.hash } : { top: 0 }),
});
```

- Код сторінки вантажиться під час першого переходу. Збірка поділилася сама.
- `saved` — місце, де людина була, коли натиснула «назад».
- Після розгортання старі шматки зникають, і відкрита вкладка впаде на переході: ловіть у `router.onError` і перевантажуйте сторінку.
- Після переходу переведіть фокус на заголовок і змініть `document.title`: читач екрана інакше мовчить.

П'ята версія ще й уміє будувати маршрути **з файлів** (`pages/users/[id].vue`) із типами для назв і параметрів.

## Кілька способів зрозуміти

**1. Диспетчер.** Адреса — номер рейсу; таблиця каже, з якого виходу. `<RouterView>` — сам вихід.

**2. Функція.** `сторінка = f(адреса)`. Тож усе, що має пережити оновлення сторінки, мусить бути **в адресі**.

### Ключовий приклад: дані для сторінки — трьома способами

```js
const load = async (id) => {
  await sleep(20);
  if (id === "0") throw new Error("no such goods");
  return `goods ${id}`;
};
const check = async (name, route) => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/", component: { template: "list" } },
      route,
      { path: "/404", component: { template: "404" } },
    ],
  });
  await router.push("/");
  await mount({ template: `<RouterView />` }, {}, { plugins: [router] });
  const steps = [];
  for (const id of ["1", "2", "0"]) {
    const moving = router.push(`/goods/${id}`);
    await sleep(8);
    const during = text();
    await moving;
    await sleep(30);
    steps.push(`${during || "blank"} → ${text()}`);
  }
  console.log(name.padEnd(8), steps);
};
await check("created", {
  path: "/goods/:id",
  component: {
    setup() {
      const goods = ref("…");
      load(useRoute().params.id).then(
        (value) => (goods.value = value),
        () => {},
      );
      return { goods };
    },
    template: `{{ goods }}`,
  },
});
await check("watch", {
  path: "/goods/:id",
  props: true,
  component: {
    props: ["id"],
    setup(props) {
      const goods = ref("");
      watch(
        () => props.id,
        async (id) => {
          goods.value = "…";
          goods.value = await load(id).catch((error) => error.message);
        },
        { immediate: true },
      );
      return { goods };
    },
    template: `{{ goods }}`,
  },
});
const fetched = shallowRef();
await check("before", {
  path: "/goods/:id",
  component: { setup: () => ({ fetched }), template: `{{ fetched }}` },
  beforeEnter: async (to) => {
    try {
      fetched.value = await load(to.params.id);
    } catch {
      return "/404";
    }
  },
});
```

```text
created  ["… → goods 1", "goods 1 → goods 1", "goods 1 → goods 1"]
watch    ["… → goods 1", "… → goods 2", "… → no such goods"]
before   ["list → goods 1", "goods 1 → goods 1", "goods 1 → goods 1"]
```

- **Раз у `setup`** — другий товар не завантажився.
- **`watch`** ✓ — сторінка одразу, дані згодом, усі випадки покрито.
- **До переходу** — стара сторінка чекає, немає товару — інша адреса. Та `beforeEnter` **не спрацьовує**, коли міняється лише параметр: другий і третій лишилися старими. Потрібен ще й `beforeResolve` або `onBeforeRouteUpdate`.

**Урок:** зміна параметра — не новий візит. Перевіряйте перехід **між двома товарами**, а не лише зі списку.

### Передбачте

1. `useRoute()` в обробнику кліку. 2. `router.push` на ту саму адресу. 3. `/goods/5`, `typeof route.params.id`.

*Міркування:* 1 — не можна: візьміть у `setup`. 2 — нічого, повернеться «дубль». 3 — `"string"`.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| завантаження лише в `setup` | старі дані | `watch`, `key`, `props` |
| `<a href="/x">` | повне перезавантаження | `<RouterLink>` |
| 404 після оновлення сторінки | сервер не знає адреси | віддавати `index.html` |
| `const { id } = route.params` | копія | `() => route.params.id` |
| вхід лише через вартового | обійдуть | перевірка на сервері |

## Шпаргалка

```text
{ path: "/goods/:id(\\d+)", name, component: () => import(…), props: true, meta, children }
route = useRoute()  — де;    router = useRouter()  — куди
push / replace / back      <RouterLink :to="{ name, params, query }">
beforeEach((to) => false | "/адреса" | undefined)
/users/1 → /users/2: компонент той самий
```

## Задачі для закріплення

### Рівень 1

**1.** Яка адреса?

```js
const r = createRouter({
  history: createMemoryHistory(),
  routes: [{ path: "/u/:id?", name: "u", component: {} }],
});
console.log(
  r.resolve({ name: "u" }).fullPath,
  r.resolve({ name: "u", params: { id: 5 }, query: { a: 1 }, hash: "#x" }).fullPath,
);
```

**2.** Перенаправлення.

```js
const r = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: "/old/:id", redirect: (t) => `/new/${t.params.id}` },
    { path: "/new/:id", component: {} },
  ],
});
await r.push("/old/3");
console.log(r.currentRoute.value.path);
```

**3.** Активне посилання.

```js
const r = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: "/", component: {} },
    { path: "/a", component: {} },
  ],
});
await r.push("/a");
await mount(
  { template: `<RouterLink to="/">h</RouterLink><RouterLink to="/a">a</RouterLink>` },
  {},
  { plugins: [r] },
);
console.log(
  [...document.querySelectorAll("a")].map((x) => x.className),
  $("a:last-child").ariaCurrent,
);
```

**4.** Необов'язкові та повторні частини.

```js
const r = createRouter({ history: createMemoryHistory(), routes: [{ path: "/f/:p+", component: {} }] });
console.log(r.resolve("/f/a/b/c").params.p);
```

### Рівень 2

**5.** Заголовок сторінки з `meta`.

```js
const r = createRouter({
  history: createMemoryHistory(),
  routes: [{ path: "/", component: {}, meta: { title: "Home" } }],
});
r.afterEach((to) => (document.title = to.meta.title ?? "Shop"));
await r.push("/");
console.log(document.title);
```

**6.** Захистіть усі дочірні маршрути одним `meta`.

```js
const r = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: "/in", component: {} },
    { path: "/a", meta: { auth: true }, children: [{ path: "b", component: {} }] },
  ],
});
r.beforeEach((to) => (to.meta.auth ? "/in" : undefined));
await r.push("/a/b");
console.log(r.currentRoute.value.path);
```

**7.** Безпечний `next` після входу.

```js
const safe = (n) => (typeof n === "string" && n.startsWith("/") && !n.startsWith("//") ? n : "/");
console.log(["/cart", "//evil.test", "https://evil.test", undefined].map(safe));
```

**8.** Безкінечне перенаправлення: як з'являється і як уникнути?

### Рівень 3

**9.** Що класти в адресу, а що ні?

**10.** Сторінка блимає каркасом на 80 мс перед даними. Варіанти?

### Відповіді

1. `/u /u/5?a=1#x`

2. `/new/3`

3. `["", "router-link-active router-link-exact-active"] page`

4. `["a", "b", "c"]`

5. `Home`

6. `/in`

   `to.meta` уже злите з батьківських.

7. `["/cart", "/", "/", "/"]`

8. `beforeEach`, що завжди повертає `/login`, діє й на сам `/login`. Умова має виключати ціль: `to.name !== "login"`.

9. Те, чим діляться і що має пережити оновлення: сторінка, фільтр, вкладка, пошук. Не класти: чернетки, відкриті меню, особисті дані, токени.

10. Почати завантаження під час наведення на посилання; кеш запитів; показувати каркас лише після 200 мс; перехід лишає попередню сторінку, доки нова не готова.
