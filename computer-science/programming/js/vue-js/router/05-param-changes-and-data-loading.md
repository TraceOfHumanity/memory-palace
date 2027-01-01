# Зміна параметра й дані для сторінки

З товару 1 перейшли на товар 2 — адреса нова, а товар старий. Це найвідоміша вада застосунків на Vue, і вона випливає з того, що робить Vue швидким: він не перестворює компонент, якщо той самий. За нею — ширше питання: **хто, коли й звідки** завантажує дані сторінки, що людина бачить тим часом і хто переможе, якщо відповіді прийшли не в тому порядку.

Пов'язані нотатки: [04-navigation-pipeline.md](04-navigation-pipeline.md), [06-url-state.md](06-url-state.md), [06-pinia-async-and-server-state.md](../pinia/06-pinia-async-and-server-state.md), [[Composition API — зміст]], [[Vue Router — зміст]].

---

## 1. Чому компонент лишається

`RouterView` малює компонент із `route.matched`. Для `/goods/1` і `/goods/2` це **той самий** компонент на тому самому місці, і Vue робить те, що завжди: оновлює наявний екземпляр. `setup` удруге не виконується.

```js
const api = async (id) => (await sleep(5), `goods ${id}`);
const Once = {
  setup() {
    const goods = ref();
    api(useRoute().params.id).then((value) => (goods.value = value));
    return { goods };
  },
  template: `{{ $route.params.id }}: {{ goods }}`,
};
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/goods/:id", component: Once }] });
await router.push("/goods/1");
await mount({ template: `<RouterView />` }, {}, { plugins: [router] });
await sleep(20);
await router.push("/goods/2");
await sleep(20);
console.log(text());
```

```text
2: goods 1
```

Номер оновився: шаблон читає `$route` реактивно. Дані — ні: їх запитали раз, у `setup`.

Чому Vue не перестворює «про всяк випадок»? Бо тоді зміна `?page=2` у великій таблиці вбивала б усе: фокус, прокрутку, відкриті рядки. Повторне використання — правильне за замовчуванням; наша справа — сказати, що саме залежить від параметра.

## 2. Три способи реагувати

```js
const api = async (id) => (await sleep(5), `goods ${id}`);
const born = [];
const Watched = {
  setup() {
    born.push("watch");
    const route = useRoute();
    const goods = ref();
    watch(() => route.params.id, async (id) => (goods.value = await api(id)), { immediate: true });
    return { goods };
  },
  template: `{{ goods }}`,
};
const Guarded = {
  setup() {
    born.push("guard");
    const goods = ref();
    const load = async (id) => {
      goods.value = await api(id);
    };
    load(useRoute().params.id);
    onBeforeRouteUpdate((to) => load(to.params.id));
    return { goods };
  },
  template: `{{ goods }}`,
};
const Keyed = {
  setup() {
    born.push("key");
    const goods = ref();
    api(useRoute().params.id).then((value) => (goods.value = value));
    return { goods };
  },
  template: `{{ goods }}`,
};
for (const [component, view] of [[Watched, `<RouterView />`], [Guarded, `<RouterView />`], [Keyed, `<RouterView v-slot="{ Component, route }"><component :is="Component" :key="route.path" /></RouterView>`]]) {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/goods/:id", component }] });
  await router.push("/goods/1");
  await mount({ template: view }, {}, { plugins: [router] });
  await sleep(20);
  await router.push("/goods/2");
  await sleep(20);
  console.log(text());
}
console.log(born);
```

```text
goods 2
goods 2
goods 2
["watch", "guard", "key", "key"]
```

| | Як працює | Коли |
|---|---|---|
| `watch` на параметр | компонент живе, дані міняються | за замовчуванням |
| `onBeforeRouteUpdate` | перехід **чекає** на дані | не показувати проміжного стану |
| `key` | новий екземпляр на кожну адресу | складна форма, де легше почати з чистого аркуша |

`key` найпростіший і найдорожчий: зникає **весь** стан, разом із тим, що мало лишитися. Ставте `route.path`, а не `route.fullPath`, інакше зміна запиту теж усе знищить.

Фігурні дужки у `load` другого варіанта не для краси. Запис `async (id) => (goods.value = await api(id))` повернув би рядок `"goods 2"`, а для вартового повернений рядок — **адреса**: маршрутизатор пішов би на неї, і ще раз, і ще. Вартовий, що завантажує, не повинен нічого повертати.

Зауважте й форму `watch(() => route.params.id, …)`. Без функції, `watch(route.params.id, …)`, ви передали б рядок, а за рядком стежити нічого.

## 3. Хто прийде першим

`watch` із запитом має ваду, якої не видно на швидкому зв'язку. Клацнули товар 1, одразу товар 2; відповідь на перший затрималася й прийшла **останньою**.

```js
const delays = { 1: 30, 2: 5 };
const api = async (id, signal) => {
  await sleep(delays[id]);
  signal?.throwIfAborted();
  return `goods ${id}`;
};
const make = (effect) => ({
  setup() {
    const route = useRoute();
    const goods = ref("…");
    watch(() => route.params.id, effect(goods), { immediate: true });
    return { goods, route };
  },
  template: `address {{ route.params.id }}, shown {{ goods }}`,
});
const variants = {
  naive: (goods) => async (id) => (goods.value = await api(id)),
  cleanup: (goods) => async (id, _, onCleanup) => {
    const controller = new AbortController();
    onCleanup(() => controller.abort());
    try {
      goods.value = await api(id, controller.signal);
    } catch (error) {
      if (error.name !== "AbortError") throw error;
    }
  },
};
for (const [name, effect] of Object.entries(variants)) {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/goods/:id", component: make(effect) }] });
  await router.push("/goods/1");
  await mount({ template: `<RouterView />` }, {}, { plugins: [router] });
  await router.push("/goods/2");
  await sleep(60);
  console.log(name.padEnd(8), text());
}
```

```text
naive    address 2, shown goods 1
cleanup  address 2, shown goods 2
```

Наївний показує чужий товар під правильною адресою — і це не виправиться, доки людина кудись не піде. `onCleanup` виконується перед наступним запуском і при знищенні компонента: скасовує запит, і стара відповідь уже нікуди не запишеться.

Правило: **кожне** завантаження за параметром має або скасування, або перевірку «чи я ще останній».

## 4. До переходу чи після

Тут два світи, і жоден не кращий завжди.

**Після переходу** («каркас»): адреса й сторінка міняються одразу, дані — згодом. Людина бачить відгук миттєво, але й три стани: чекаємо, помилка, готово.

**До переходу** («зачекати»): стара сторінка лишається, доки все не готове. Сторінка простіша — дані завжди є. Але без смужки завантаження клік здається мертвим.

```js
const api = async (id) => {
  await sleep(20);
  if (id === "404") throw new Error("no such goods");
  return `goods ${id}`;
};
const After = {
  props: ["id"],
  setup(props) {
    const state = ref({ status: "loading" });
    watch(() => props.id, async (id) => {
      state.value = { status: "loading" };
      try {
        state.value = { status: "ready", goods: await api(id) };
      } catch (error) {
        state.value = { status: "failed", error: error.message };
      }
    }, { immediate: true });
    return { state };
  },
  template: `<i v-if="state.status === 'loading'">skeleton</i><b v-else-if="state.status === 'failed'">{{ state.error }}</b><p v-else>{{ state.goods }}</p>`,
};
const before = (to) => api(to.params.id).then((goods) => void (to.meta.goods = goods), () => ({ name: "none", params: { rest: to.path.slice(1).split("/") } }));
const Before = { setup: () => (onBeforeRouteUpdate(before), {}), template: `<p>{{ $route.meta.goods }}</p>` };
for (const [name, route] of [["after", { component: After, props: true }], ["before", { component: Before, beforeEnter: before }]]) {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: { template: "list" } }, { path: "/goods/:id", ...route }, { path: "/:rest(.*)*", name: "none", component: { template: "no such page" } }] });
  await router.push("/");
  await mount({ template: `<RouterView />` }, {}, { plugins: [router] });
  const seen = [];
  for (const id of ["1", "2", "404"]) {
    const going = router.push(`/goods/${id}`);
    await sleep(8);
    const during = text();
    await going;
    await sleep(40);
    seen.push(`${during} → ${text()}`);
  }
  console.log(name.padEnd(7), seen);
}
```

```text
after   ["skeleton → goods 1", "skeleton → goods 2", "skeleton → no such goods"]
before  ["list → goods 1", "goods 1 → goods 2", "goods 2 → no such page"]
```

У другому варіанті обов'язкові **обидва** гачки: `beforeEnter` для входу зі списку і `onBeforeRouteUpdate` для переходу між товарами. Забудьте другий — і дістанете ваду з §1.

`to.meta` тут — зручна кишеня для даних одного переходу: об'єкт `meta` на кожен перехід новий, тож скасований перехід не зіпсує наступного.

Як вибрати? Питання одне: **чи має сторінка сенс без цих даних?** Кошик із заголовком і каркасом — має. Стаття, якої може не існувати, — ні: там краще зачекати й або показати, або відповісти «немає».

Є й проміжний шлях: зачекати до 200 мс, а тоді все ж перейти з каркасом. Більшість відповідей устигне, і блимання не буде.

## 5. Одне місце для правила

Завантаження в кожній сторінці — це двадцять копій того самого. Його можна винести в `meta` й виконувати загальним вартовим:

Тонкість — **коли** записати результат. Якщо зробити це у вартовому, стара сторінка на мить покаже нові дані, а скасований перехід зіпсує поточну. Тому вартовий складає дані біля об'єкта переходу, а показує їх `afterEach`, коли перехід підтверджено:

```js
const wait = (ms, value) => sleep(ms).then(() => value);
const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: "/", component: {} },
    { path: "/shops/:shop", component: {}, meta: { loaders: { shop: (to) => wait(20, `shop ${to.params.shop}`) } }, children: [
      { path: "goods/:id", component: {}, meta: { loaders: { goods: (to) => wait(20, `goods ${to.params.id}`), reviews: () => wait(20, ["good"]) } } },
    ] },
  ],
});
const pageData = shallowRef({});
const ready = new WeakMap();
router.beforeResolve(async (to) => {
  const tasks = to.matched.flatMap((record) => Object.entries(record.meta.loaders ?? {}));
  const values = await Promise.all(tasks.map(async ([name, load]) => [name, await load(to)]));
  ready.set(to, Object.fromEntries(values));
});
router.afterEach((to, from, failure) => {
  if (!failure) pageData.value = ready.get(to) ?? {};
});
await router.push("/");
const start = performance.now();
await router.push("/shops/tea/goods/7");
console.log(pageData.value, "| in parallel:", performance.now() - start < 55);
```

```text
{ shop: "shop tea", goods: "goods 7", reviews: ["good"] } | in parallel: true
```

Виграш не лише в охайності. Коли батько й дитина вантажать кожен своє в `setup`, дитина починає, **коли намалюється батько**: запити стають у чергу — «водоспад». Тут усі стартують разом: вартовий знає весь ланцюг `matched` наперед.

`WeakMap` прив'язує дані до об'єкта переходу: скасований ніхто не прочитає, і пам'ять звільниться сама.

## 6. Завантажувачі маршрутизатора

Саме це роблять **data loaders** Vue Router: `defineBasicLoader` описує завантаження поруч зі сторінкою, `DataLoaderPlugin` запускає всі разом у потрібний момент. Поки що частина `vue-router/experimental`: вигляд може змінитися.

```js
import { DataLoaderPlugin } from "vue-router/experimental";
import { defineBasicLoader } from "vue-router/experimental";
const calls = [];
const useGoods = defineBasicLoader(async (to, { signal }) => {
  calls.push(to.params.id);
  await sleep(10);
  signal?.throwIfAborted();
  return { title: `goods ${to.params.id}` };
});
const Goods = {
  setup() {
    const { data, isLoading, error, reload } = useGoods();
    return { data, isLoading, error, reload };
  },
  template: `<p>{{ data.title }}</p><button @click="reload()">reload</button>`,
};
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: { template: "home" } }, { path: "/goods/:id", component: Goods, meta: { loaders: [useGoods] } }] });
await router.push("/");
await mount({ template: `<RouterView />` }, {}, { plugins: [[DataLoaderPlugin, { router }]].map(([plugin, options]) => ({ install: (app) => app.use(plugin, options) })).concat(router) });
await router.push("/goods/1");
await settle();
console.log($("p").textContent);
await router.push("/goods/2");
await settle();
console.log($("p").textContent);
await click("reload");
await sleep(20);
console.log(calls);
```

```text
goods 1
goods 2
["1", "2", "2"]
```

Порівняйте з §5: та сама думка, тільки дані читає composable, а скасування й повтори вже враховано. У сторінці `data` завжди готова — перехід її дочекався. Для повільних даних є `lazy: true`: не чекати.

Додаток ставлять **до** маршрутизатора: він має повісити свого вартового раніше, ніж почнеться перший перехід.

## 7. Кеш: чому «назад» має бути миттєвим

Людина переглянула товар і повернулася до списку. Список щойно був — навіщо його вантажити знову? Найпростіше: показати збережене **одразу** й тихо оновити.

```js
const calls = [];
const api = async (key) => (calls.push(key), await sleep(10), `${key} v${calls.length}`);
const cache = reactive(new Map());
const useCached = (key) => {
  watch(key, async (now) => cache.set(now, await api(now)), { immediate: true });
  return computed(() => cache.get(key()) ?? "skeleton");
};
const page = { setup: () => { const route = useRoute(); return { data: useCached(() => route.path) }; }, template: `{{ data }}` };
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/list", component: page }, { path: "/goods/:id", component: { ...page } }] });
await router.push("/list");
await mount({ template: `<RouterView />` }, {}, { plugins: [router] });
const seen = [];
const look = async () => {
  await settle();
  const first = text();
  await sleep(30);
  seen.push(`${first} → ${text()}`);
};
await look();
await router.push("/goods/1");
await look();
router.back();
await sleep(1);
await look();
console.log(seen);
```

```text
["skeleton → /list v1", "skeleton → /goods/1 v2", "/list v1 → /list v3"]
```

Третій перехід обійшовся без каркаса. Це «показати старе, поки перевіряємо» — основа всіх бібліотек запитів. Чого тут бракує (термін свіжості, спільні запити, скасування, інвалідація) — у [06-pinia-async-and-server-state.md](../pinia/06-pinia-async-and-server-state.md); у справжньому проєкті беруть Pinia Colada чи TanStack Query.

## Ключовий приклад: товар, якого немає

`/goods/404`: сервер відповів «немає». Що побачить людина?

**Спосіб 1 — повідомлення на місці.** Сторінка сама малює помилку. Просто, але кожна сторінка робить це по-своєму.

**Спосіб 2 — перенаправити на `/404`.** Адреса губиться, «назад» веде знов на зламану сторінку й знову на 404.

**Спосіб 3 — та сама адреса, інша сторінка.** `{ name: "none", params: { rest: … } }`: адреса лишається, вигляд — спільний.

```js
const routes = (missing) => [
  { path: "/", component: { template: "home" } },
  { path: "/goods/:id", component: { template: "goods" }, beforeEnter: (to) => (to.params.id === "404" ? missing(to) : undefined) },
  { path: "/404", component: { template: "nothing" } },
  { path: "/:rest(.*)*", name: "none", component: { template: "nothing" } },
];
const variants = {
  redirect: () => "/404",
  "keep address": (to) => ({ name: "none", params: { rest: to.path.slice(1).split("/") } }),
};
for (const [name, missing] of Object.entries(variants)) {
  const router = createRouter({ history: createMemoryHistory(), routes: routes(missing) });
  await router.push("/");
  await router.push("/goods/404");
  console.log(name.padEnd(13), router.currentRoute.value.fullPath);
}
```

```text
redirect      /404
keep address  /goods/404
```

**Урок:** «немає такої адреси» і «немає такого товару» — різні причини з однаковим наслідком. Покажіть однаково, але адресу збережіть.

## Кілька способів зрозуміти

- **Орендар, а не дім.** Компонент — квартира, параметр — орендар. Орендар змінився, стіни ті самі; старі меблі (дані) самі не виїдуть.
- **Функція від параметра.** `goods = f(id)`. Усе, що залежить від `id`, має перерахуватися, коли `id` змінився. `watch` — це асинхронний `computed`.
- **Офіціант.** «Після» — посадити й принести меню; «до» — тримати біля дверей, доки стіл не накрито. Перше чемніше, якщо чекати довго; друге — якщо хвилину.

## Передбачте

1. Той самий компонент у **двох різних** маршрутах: `/new` і `/edit/:id`.

*Міркування:* перехід між ними теж повторно використає екземпляр: для Vue це той самий компонент на тому самому місці. Поля форми «редагувати» залишаться у «створити».

2. `watch(() => route.params.id, load)` без `immediate`.

*Міркування:* перше відкриття — порожньо: параметр ще не **змінювався**.

3. Перехід із `/goods/2` на `/` у сторінці з `watch(() => route.params.id, load, { immediate: true })`.

*Міркування:* параметр стане `undefined`, і до знищення компонента може піти зайвий запит `/goods/undefined`. Тому краще стежити за пропсом: його йдучи не змінюють.

4. Два переходи підряд, обидва чекають даних у `beforeResolve`.

*Міркування:* запити підуть обидва, адресу змінить лише другий.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Завантаження лише в `setup` | старі дані | `watch`, `immediate` |
| Без скасування | чужий товар під адресою | `onCleanup` + `AbortController` |
| Лише `beforeEnter` | не спрацює між товарами | ще й `onBeforeRouteUpdate` |
| `key="$route.fullPath"` | фільтр знищує сторінку | `route.path` або `watch` |
| Запис даних у вартовому | скасований перехід теж запише | `afterEach` без `failure` |

## Шпаргалка

- Той самий компонент → той самий екземпляр.
- `watch(() => props.id, load, { immediate: true })` + скасування.
- До переходу — коли без даних немає сторінки; після — в решті випадків.
- Паралельно, а не водоспадом: вартовий бачить увесь `matched`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чому шаблон із `$route.params.id` оновлюється, а дані — ні?

**2.** Який гачок покриває `/goods/1 → /goods/2`, якщо дані вантажать до переходу?

**3.** Чим `:key="route.path"` кращий за `:key="route.fullPath"`?

### Рівень 2. Розуміння

**4.** Чому скасування через `onCleanup` надійніше за прапорець `loading`?

**5.** Сторінка й три її частини вантажать кожна своє в `setup`; частини показують, коли є дані батька. Час — 4 запити підряд. Як скоротити?

**6.** Коли `to.meta` годиться для даних, а коли ні?

### Рівень 3. Застосування

**7.** Напишіть `useRouteData(load)`: реагує на параметри, скасовує, повідомляє про стан.

```js
const useRouteData = (key, load) => {
  const data = shallowRef();
  const error = shallowRef();
  const pending = ref(false);
  watch(key, async (value, _, onCleanup) => {
    const controller = new AbortController();
    onCleanup(() => controller.abort());
    pending.value = true;
    error.value = undefined;
    try {
      const result = await load(value, controller.signal);
      if (!controller.signal.aborted) data.value = result;
    } catch (reason) {
      if (!controller.signal.aborted) error.value = reason;
    } finally {
      if (!controller.signal.aborted) pending.value = false;
    }
  }, { immediate: true });
  return { data, error, pending };
};
const Goods = { props: ["id"], setup: (props) => useRouteData(() => props.id, async (id) => { await sleep(id === "1" ? 30 : 5); if (id === "3") throw new Error("down"); return `goods ${id}`; }), template: `{{ pending }} {{ data }} {{ error?.message }}` };
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/goods/:id", component: Goods, props: true }] });
await router.push("/goods/1");
await mount({ template: `<RouterView />` }, {}, { plugins: [router] });
await router.push("/goods/2");
await sleep(50);
console.log(text());
await router.push("/goods/3");
await sleep(50);
console.log(text());
```

**8.** Форма `/new` і `/edit/:id` — один компонент. Як не дати полям перетекти?

```js
const Form = { props: ["id"], setup: () => ({ name: ref("") }), template: `<input v-model="name">` };
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/new", name: "new", component: Form }, { path: "/edit/:id", name: "edit", component: Form, props: true }] });
const views = [`<RouterView />`, `<RouterView v-slot="{ Component, route }"><component :is="Component" :key="String(route.name) + (route.params.id ?? '')" /></RouterView>`];
for (const template of views) {
  await router.push("/edit/1");
  await mount({ template }, {}, { plugins: [router] });
  await type("tea", "input");
  await router.push("/new");
  await settle();
  console.log(JSON.stringify($("input").value));
}
```

**9.** Сторінка чекає дані до 50 мс, а тоді відкривається з каркасом. Напишіть вартового.

```js
const wait = (ms) => async (to) => {
  const loading = (async () => { await sleep(ms); return `data for ${to.path}`; })();
  to.meta.loading = loading;
  await Promise.race([loading.then((value) => (to.meta.data = value)), sleep(50)]);
};
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: {} }, { path: "/fast", component: {}, beforeEnter: wait(10) }, { path: "/slow", component: {}, beforeEnter: wait(200) }] });
await router.push("/");
for (const path of ["/fast", "/slow"]) {
  await router.push(path);
  console.log(path, router.currentRoute.value.meta.data ?? "skeleton");
}
```

### Відповіді

1. Шаблон читає маршрут під час малювання й підписаний на нього. Запит у `setup` виконався раз, і ніщо його не повторює.

2. `onBeforeRouteUpdate`. `beforeEnter` діє лише при вході в маршрут.

3. Не реагує на запит і `#`: фільтр не перестворить сторінку.

4. Прапорець один на всі запити: другий поставить його знову, і перший, повернувшись, вимкне чуже. Скасування прив'язане до конкретного запуску.

5. Почати всі одразу: у завантажувачах маршруту, бо параметри відомі ще до малювання. Вийде час найдовшого.

6. Для даних одного переходу. Якщо їх треба змінювати чи ділити між сторінками — сховище.

7. Вивід:

   ```text
   false goods 2 
   false goods 2 down
   ```

   Перевірка `aborted` стоїть в усіх трьох місцях: забута у `finally` вимкнула б «чекаємо» чужого запиту. Після помилки лишаються старі дані — вирішіть, чи показувати їх разом із помилкою.

8. Вивід:

   ```text
   "tea"
   ""
   ```

   Для форми `key` — найкращий вибір: чистий аркуш тут і потрібен.

9. Вивід:

   ```text
   /fast data for /fast
   /slow skeleton
   ```

   Вартовий не скасовує запит, а лише перестає чекати; сторінка дочекається `meta.loading` сама.
