# `RouterView` і `RouterLink`

Дві невеликі компоненти, за якими — вкладені каркаси, кілька областей на сторінці, плавні переходи, збережений стан і посилання, що самі знають, чи вони поточні. Майже всі запитання «чому сторінка не оновилась» і «чому моргнуло» мають відповідь тут: у тому, **що саме** `RouterView` вважає тим самим компонентом.

Пов'язані нотатки: [02-route-matching.md](02-route-matching.md), [05-param-changes-and-data-loading.md](05-param-changes-and-data-loading.md), [05-slots.md](../05-slots.md), [07-built-in-components.md](../07-built-in-components.md), [[Vue Router — зміст]].

---

## 1. Вкладеність: один `RouterView` на рівень

Кабінет має бічне меню, і воно не повинно зникати під час переходів між розділами. У таблиці це виглядає як дерево:

```js
const page = (name) => ({ template: `<p>${name}</p>`, mounted: () => console.log("mounted", name), unmounted: () => console.log("unmounted", name) });
const Account = { ...page("account"), template: `<nav>menu</nav><RouterView />` };
const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: "/", component: page("home") },
    { path: "/account", component: Account, children: [
      { path: "", component: page("profile") },
      { path: "orders", component: page("orders") },
    ] },
  ],
});
await router.push("/account");
await mount({ template: `<RouterView />` }, {}, { plugins: [router] });
console.log("— to orders");
await router.push("/account/orders");
await settle();
console.log(html());
console.log("— to home");
await router.push("/");
await settle();
```

```text
mounted profile
mounted account
— to orders
unmounted profile
mounted orders
<nav>menu</nav><p>orders</p>
— to home
unmounted orders
unmounted account
mounted home
```

Перехід між розділами зачепив лише внутрішнє. Каркас живе: його стан, прокрутка меню, відкриті з'єднання — усе ціле.

Як це влаштовано? `route.matched` — ланцюг записів від батька до дитини. `RouterView` дізнається свою **глибину** через `inject`: зовнішній показує `matched[0]`, вкладений — `matched[1]`. Тому достатньо поставити `<RouterView />` — він сам знає, котрий він.

Два наслідки:

- Забули `<RouterView />` у батьку — дитина не з'явиться, і помилки не буде.
- Батько без `component` (лише `path` і `children`) не займає рівня: зручно, щоб згрупувати маршрути спільним `meta` чи вартовим.

## 2. Порожня дитина

`{ path: "", … }` — те, що показують на адресі самого батька. Без неї `/account` намалює меню й порожнечу.

Назву давайте **дитині**, а не батькові: посилання `{ name: "account" }` на батька прийде на каркас без вмісту, і маршрутизатор про це попередить.

## 3. Кілька областей

Іноді сторінка визначає не лише середину, а й бічну колонку. Тоді `RouterView` має ім'я, а маршрут — кілька компонентів:

```js
const part = (name) => ({ template: `<i>${name}</i>` });
const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: "/", components: { default: part("list"), side: part("filters") } },
    { path: "/about", component: part("about") },
  ],
});
await router.push("/");
await mount({ template: `<main><RouterView /></main><aside><RouterView name="side" /></aside>` }, {}, { plugins: [router] });
console.log(html());
await router.push("/about");
await settle();
console.log(html());
```

```text
<main><i>list</i></main><aside><i>filters</i></aside>
<main><i>about</i></main><aside><!----></aside>
```

Порожній `side` на другій сторінці нічого не малює. Альтернатива — каркас зі слотами, який сторінка вживає сама. Вона простіша для читання: видно з файлу сторінки, що де. Іменовані області виграють, коли частини мають **різні** маршрути всередині.

## 4. Слот `RouterView`: переходи, кеш, очікування

`RouterView` може віддати знайдений компонент вам — і ви вирішуєте, у що його загорнути:

```html
<RouterView v-slot="{ Component, route }">
  <Transition name="fade" mode="out-in">
    <KeepAlive :include="['GoodsList']">
      <component :is="Component" :key="route.meta.key?.(route) ?? route.matched[0]?.path" />
    </KeepAlive>
  </Transition>
</RouterView>
```

Чому не `<KeepAlive><RouterView /></KeepAlive>`? `KeepAlive` зберігає те, що **безпосередньо** в ньому, а там — сам `RouterView`, один на всіх. Потрібен саме компонент сторінки.

`KeepAlive` тут — найпростіша відповідь на «повернувся до списку, а фільтр і прокрутка зникли»:

```js
const List = { name: "GoodsList", setup: () => ({ n: ref(0) }), template: `<button @click="n++">clicked {{ n }}</button>` };
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: List }, { path: "/goods/:id", component: { name: "Goods", template: `<p>goods</p>` } }] });
const views = {
  plain: `<RouterView />`,
  kept: `<RouterView v-slot="{ Component }"><KeepAlive include="GoodsList"><component :is="Component" /></KeepAlive></RouterView>`,
};
for (const [name, template] of Object.entries(views)) {
  await router.push("/");
  await mount({ template }, {}, { plugins: [router] });
  await router.push("/");
  await settle();
  await click("clicked 0");
  await router.push("/goods/1");
  await settle();
  await router.push("/");
  await settle();
  console.log(name.padEnd(6), text());
}
```

```text
plain  clicked 0
kept   clicked 1
```

Ціна — пам'ять і застарілі дані: повернена сторінка не проходить `onMounted`, лише `onActivated`. Оновлення даних кладуть туди. І завжди `include` чи `max`: інакше кеш збиратиме всі сторінки.

## 5. Параметри пропсами

Сторінка, що читає `useRoute().params.id`, працює лише в маршруті з `:id`. Її не покажеш у вікні поверх списку й не перевіриш без маршрутизатора. `props` розриває цей зв'язок:

```js
const Goods = { props: { id: Number, compact: Boolean }, template: `<p>{{ typeof id }} {{ id }} {{ compact }}</p>` };
const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: "/goods/:id(\\d+)", component: Goods, props: (route) => ({ id: Number(route.params.id), compact: "compact" in route.query }) },
  ],
});
await router.push("/goods/7?compact");
await mount({ template: `<RouterView />` }, {}, { plugins: [router] });
console.log(text());
await mount(Goods, { id: 8 });
console.log(text());
```

```text
number 7 true
number 8 false
```

| `props` | Що отримає компонент |
|---|---|
| `true` | усі `params` рядками |
| об'єкт | сталі значення |
| функція | що завгодно з маршруту |

Функція — найкраще місце для перетворення типів: **на межі**, один раз. Далі всередині — звичайне число. Тримайте її чистою й дешевою: вона виконується на кожній зміні маршруту.

## 6. `RouterLink`: що він знає

```js
const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: "/", component: {} },
    { path: "/goods", component: { template: `<RouterView />` }, children: [{ path: "", component: {} }, { path: ":id", component: {} }] },
  ],
});
await router.push("/goods/7?sort=price");
await mount({ template: `<RouterLink v-for="to in ['/', '/goods', '/goods/7', '/goods/8']" :to>{{ to }}</RouterLink>` }, {}, { plugins: [router] });
for (const link of document.querySelectorAll("a")) console.log(link.textContent.padEnd(9), link.className.padEnd(44), link.ariaCurrent);
```

```text
/                                                      null
/goods    router-link-active                           null
/goods/7  router-link-active router-link-exact-active  page
/goods/8                                               null
```

- `router-link-active` — поточний маршрут **тут або всередині**. Підсвічує розділ меню.
- `router-link-exact-active` — саме тут. Разом з ним ставиться `aria-current="page"`, який чує читач екрана.

Порівнюються **записи таблиці та параметри**, а не початки рядків. Тому `/` не світиться скрізь, а `/goods` не світиться на `/goods-archive`. І тому запит на активність не впливає.

Якщо два маршрути не вкладено один в одного, посилання на перший не стане активним на другому, хоч би якими схожими були адреси. Дивує тих, хто звик до порівняння початків: відповідь — зробити один дитиною другого.

## 7. Власне посилання

Кнопка вашої бібліотеки, картка, пункт меню — усе це має поводитися як посилання. Логіку віддає `useLink` або слот із `custom`:

`AppLink.vue`

```vue
<script setup>
const props = defineProps({ to: { type: [String, Object], required: true } });
const outside = computed(() => typeof props.to === "string" && /^https?:/.test(props.to));
</script>
<template>
  <a v-if="outside" :href="to" target="_blank" rel="noopener"><slot /> ↗</a>
  <RouterLink v-else v-slot="{ href, navigate, isExactActive }" :to custom>
    <a :href :class="{ here: isExactActive }" @click="navigate"><slot /></a>
  </RouterLink>
</template>
```

```js
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: {} }, { path: "/a", component: {} }] });
await router.push("/");
await mount({ components: { AppLink }, template: `<AppLink to="/">home</AppLink><AppLink to="/a">a</AppLink><AppLink to="https://vuejs.org">docs</AppLink>` }, {}, { plugins: [router] });
console.log(html().replaceAll("<!--[-->", "").replaceAll("<!--]-->", ""));
await click("a");
console.log(router.currentRoute.value.path, $(".here").textContent);
```

```text
<a href="/" class="here">home</a><a href="/a" class="">a</a><a href="https://vuejs.org" target="_blank" rel="noopener">docs ↗</a>
/a a
```

`navigate` сам вирішує, чи втрутитися: Ctrl, середня кнопка, `target="_blank"` він пропускає до браузера. Тому передавайте йому подію: `@click="navigate"`, а не `@click="navigate()"`.

## 8. Каркас залежно від сторінки

Сторінка входу не має меню. Три способи, за зростанням гнучкості:

1. **Вкладеність**: усі звичайні сторінки — діти `MainLayout`, вхід — поза ним. Каркас не перестворюється між сторінками. Найкраще за замовчуванням.
2. **`meta.layout`**: `<component :is="layouts[route.meta.layout ?? 'main']"><RouterView /></component>`. Зручно, якщо каркасів багато; зміна каркаса перестворить сторінку.
3. **Сторінка вживає каркас сама**: `<MainLayout>…</MainLayout>`. Найгнучкіше (слоти), але каркас народжується щоразу.

```js
const Main = { template: `<nav>menu</nav><RouterView />`, mounted: () => console.log("layout mounted") };
const Wrap = { template: `<nav>menu</nav><slot />`, mounted: () => console.log("layout mounted") };
const p = (name) => ({ template: `<p>${name}</p>` });
const own = (name) => ({ components: { Wrap }, template: `<Wrap><p>${name}</p></Wrap>` });
const tables = {
  nested: [{ path: "/", component: Main, children: [{ path: "a", component: p("a") }, { path: "b", component: p("b") }] }],
  "page uses layout": [{ path: "/a", component: own("a") }, { path: "/b", component: own("b") }],
};
for (const [name, routes] of Object.entries(tables)) {
  console.log(name);
  const router = createRouter({ history: createMemoryHistory(), routes });
  await router.push("/a");
  await mount({ template: `<RouterView />` }, {}, { plugins: [router] });
  await router.push("/b");
  await settle();
}
```

```text
nested
layout mounted
page uses layout
layout mounted
layout mounted
```

## 9. `RouterView` із чужим маршрутом

`RouterView` приймає пропс `route`: показати не поточний маршрут, а вказаний. Дивна на вигляд можливість розв'язує справжню задачу: **тло** під вікном. Адреса вже `/goods/7`, а під вікном має лишатися те, звідки прийшли, — список, пошук чи головна.

```js
const page = (name) => ({ template: `<p>${name}</p>` });
const Goods = { props: ["id"], template: `<article>goods {{ id }}</article>` };
const router = createRouter({ history: createWebHistory(), routes: [{ path: "/list", component: page("list") }, { path: "/search", component: page("search") }, { path: "/goods/:id", component: Goods, props: true }, { path: "/:rest(.*)*", component: page("-") }] });
const App = {
  setup() {
    const route = useRoute();
    const background = computed(() => (route.fullPath, history.state.background ? router.resolve(history.state.background) : undefined));
    return { background };
  },
  template: `<RouterView :route="background" /><dialog v-if="background" open><RouterView /></dialog>`,
};
await router.push("/search");
await mount(App, {}, { plugins: [router] });
const show = (label) => console.log(label.padEnd(12), location.pathname.padEnd(9), html().replace(/<!--.*?-->/g, ""));
await router.push({ path: "/goods/7", state: { background: "/search" } });
await settle();
show("from search");
router.back();
await sleep(50);
await settle();
show("back");
await router.push("/goods/7");
await settle();
show("direct link");
```

```text
from search  /goods/7  <p>search</p><dialog open=""><article>goods 7</article></dialog>
back         /search   <p>search</p>
direct link  /goods/7  <article>goods 7</article>
```

З пошуку — вікно поверх пошуку, за прямим посиланням — повна сторінка. Той самий маршрут, той самий компонент; різницю зберігає запис історії, а не адреса: людина, якій надіслали посилання, чужого тла не побачить.

`route.fullPath` усередині `computed` прочитано навмисно: `history.state` — звичайний об'єкт браузера, і без реактивного сусіда обчислення не дізналося б про перехід.

## Ключовий приклад: вікно поверх списку

Клік на товар відкриває вікно **над** списком, але адреса — `/goods/7`, щоб її можна було надіслати.

**Спосіб 1 — лише стан.** `opened = 7`. Адреси немає, «назад» закриє не вікно, а сторінку.

**Спосіб 2 — вкладений маршрут.** Список — батько, вікно — дитина в його `RouterView`. Список живий, адреса є, «назад» закриває.

**Спосіб 3 — `history.state` і два вигляди.** З того самого посилання: з кліку — вікно, з прямого заходу — ціла сторінка. Гнучкіше й складніше.

```js
const List = { setup: () => ({ n: ref(0) }), template: `<button @click="n++">list {{ n }}</button><RouterView />` };
const Dialog = { props: ["id"], template: `<dialog open>goods {{ id }}</dialog>` };
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/goods", component: List, children: [{ path: ":id", component: Dialog, props: true }] }] });
await router.push("/goods");
await mount({ template: `<RouterView />` }, {}, { plugins: [router] });
await click("list 0");
await router.push("/goods/7");
await settle();
console.log(text());
router.back();
await sleep(10);
console.log(text(), router.currentRoute.value.path);
```

```text
list 1goods 7
list 1 /goods
```

Список зберіг свій лічильник: його не чіпали.

**Урок:** «поверх», «збоку», «всередині» — це про вкладеність. Якщо щось має пережити перехід, воно має бути **батьком** того, що змінюється.

## Кілька способів зрозуміти

- **Матрьошка.** Кожен `RouterView` відкриває наступну ляльку з `route.matched`.
- **Сцена й декорації.** Каркас — декорації: між діями міняють акторів, а не театр.
- **Слот, який заповнює адреса.** `RouterView` — це `<slot>`, вміст якого вирішує не батько, а рядок угорі вікна.

## Передбачте

1. Два `<RouterView />` без імен поруч.

*Міркування:* обидва покажуть те саме на тому самому рівні — двома окремими екземплярами.

2. `<RouterView :key="$route.fullPath" />` у корені.

*Міркування:* кожна зміна, навіть запиту, перестворить усю сторінку: надійно й марнотратно.

3. `/account/orders`, посилання на `/account` (порожня дитина). Активне?

*Міркування:* так, `active`, бо батько спільний; `exact` — ні.

4. `props: true` і параметр `:path+`.

*Міркування:* пропс — масив; `String` у `defineProps` дасть попередження.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Немає `RouterView` у батьку | дитини не видно, тихо | додати |
| `<KeepAlive><RouterView/>` | не зберігає сторінок | слот `v-slot` |
| `@click="navigate()"` | Ctrl+клік не відкриє вкладку | `@click="navigate"` |
| Коса риска в дитини | адреса від кореня | `path: "orders"` |
| `Number(route.params.id)` у десяти місцях | десять шансів забути | `props`-функція |

## Шпаргалка

- `matched[глибина]` → свій `RouterView`.
- `v-slot="{ Component, route }"` → `Transition`, `KeepAlive`, `key`.
- `active` — тут або всередині, `exact-active` — саме тут.
- `props: (route) => ({ … })` — типи на межі.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що намалює `/account`, якщо порожньої дитини немає?

**2.** Який клас матиме посилання на `/goods` на сторінці `/goods/7`, якщо друга — дитина першої?

**3.** Чим `components` відрізняється від `component`?

### Рівень 2. Розуміння

**4.** Чому активність порівнюють за записами, а не за початком адреси?

**5.** Анімація `Transition` не спрацьовує між `/goods/1` і `/goods/2`. Чому?

**6.** Сторінка в `KeepAlive` показує старі дані після повернення. Що зробити?

### Рівень 3. Застосування

**7.** Побудуйте «хлібні крихти» з `matched` і `meta`.

```js
const view = { template: `<RouterView />` };
const router = createRouter({
  history: createMemoryHistory(),
  routes: [{ path: "/", component: view, meta: { crumb: () => "Home" }, children: [
    { path: "goods", component: view, meta: { crumb: () => "Goods" }, children: [{ path: ":id", component: {}, meta: { crumb: (route) => `#${route.params.id}` } }] },
  ] }],
});
const Crumbs = {
  setup() {
    const route = useRoute();
    return { crumbs: computed(() => route.matched.filter((record) => record.meta.crumb).map((record) => record.meta.crumb(route))) };
  },
  template: `{{ crumbs.join(" / ") }}`,
};
await router.push("/goods/7");
await mount(Crumbs, {}, { plugins: [router] });
console.log(text());
```

**8.** Напишіть `useLinkState(to)`, що каже, чи посилання поточне, для власного меню.

```js
const Item = {
  props: ["to"],
  setup(props) {
    const { href, isActive, navigate } = useLink(props);
    return () => h("li", { class: isActive.value ? "on" : "" }, h("a", { href: href.value, onClick: navigate }, props.to));
  },
};
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/a", component: {} }, { path: "/b", component: {} }] });
await router.push("/a");
await mount({ render: () => [h(Item, { to: "/a" }), h(Item, { to: "/b" })] }, {}, { plugins: [router] });
await click("/b");
console.log(html());
```

**9.** Коли каркас краще зробити дитячим `RouterView`, а коли — компонентом зі слотами?

### Відповіді

1. Каркас із порожнім місцем: `matched` має один запис, внутрішньому `RouterView` показувати нічого.

2. `router-link-active`, без `exact`.

3. Множина задає кілька областей за іменами `RouterView`; `component` — те саме, що `components: { default }`.

4. `/` — початок усього, а `/goods` — початок `/goods-archive`. Записи знають справжню вкладеність.

5. Компонент той самий, нічого не входить і не виходить. Потрібен `key` із параметром.

6. Оновити в `onActivated`; `onMounted` удруге не буде.

7. `Home / Goods / #7` — беремо `meta` кожного запису окремо: `route.meta` — уже злите, там вижив би лише останній.

8. `<li class=""><a href="/a">/a</a></li><li class="on"><a href="/b">/b</a></li>` — `useLink` — це нутрощі `RouterLink` без розмітки.

9. Дитячим — якщо він має жити між сторінками (меню, плеєр, чат). Слотами — якщо сторінка має наповнити кілька його частин: заголовок, кнопки, бічну колонку.
