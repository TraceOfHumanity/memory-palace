# Як адреса знаходить маршрут

`/users/new` і `/users/:id` обидва підходять до `/users/new`. Хто переможе? У багатьох бібліотеках — той, кого записали першим, і переставлений рядок ламає сайт. Vue Router рахує **бали**, і порядок майже не важить. Розберемо мову шаблонів, сам підрахунок і зворотну дію — з назви та параметрів скласти адресу.

Пов'язані нотатки: [01-vue-router-idea.md](01-vue-router-idea.md), [10-build-your-own-router.md](10-build-your-own-router.md), [url.md](../../browser/url.md), [[Регулярні вирази — зміст]], [[Vue Router — зміст]].

---

## 1. Мова шаблонів

```js
const router = createRouter({
  history: createMemoryHistory(),
  routes: ["/about", "/users/:id", "/orders/:id(\\d+)", "/files/:path+", "/docs/:path*", "/:lang(en|uk)?/news", "/v:major-:minor"].map((path) => ({ path, name: path, component: {} })),
});
for (const path of ["/about", "/users/ann", "/orders/12", "/files/a/b.txt", "/docs", "/docs/a/b", "/news", "/uk/news", "/v5-7"]) {
  const { name, params } = router.resolve(path);
  console.log(path.padEnd(15), name.padEnd(22), JSON.stringify(params));
}
```

```text
/about          /about                 {}
/users/ann      /users/:id             {"id":"ann"}
/orders/12      /orders/:id(\d+)       {"id":"12"}
/files/a/b.txt  /files/:path+          {"path":["a","b.txt"]}
/docs           /docs/:path*           {}
/docs/a/b       /docs/:path*           {"path":["a","b"]}
/news           /:lang(en|uk)?/news    {}
/uk/news        /:lang(en|uk)?/news    {"lang":"uk"}
/v5-7           /v:major-:minor        {"major":"5","minor":"7"}
```

| Запис | Значення | `params` |
|---|---|---|
| `:id` | один непорожній шматок без `/` | рядок |
| `:id(\\d+)` | те саме, але за виразом у дужках | рядок |
| `:path+` | один або більше шматків | **масив** |
| `:path*` | нуль або більше | масив |
| `:id?` | необов'язково | рядок або відсутній |

Подвійна риска в `\\d` — через JavaScript: у рядку одна зникла б.

Параметр не мусить займати весь шматок (`/v:major-:minor`), але стежте за роздільником: `:major` за замовчуванням жадібно бере все, крім `/`.

**Параметри завжди рядки.** Адреса — текст, і `/orders/12` не знає, що 12 — число. Вираз `\\d+` це не змінює: він лише **відсіює** нечислове. Перетворювати — вам ([03-views-and-links.md](03-views-and-links.md), §5).

## 2. Підрахунок балів

Кожен шаблон розрізають за `/`, і кожен шматок отримує бали. Орієнтовно:

| Шматок | Бали | Чому |
|---|---|---|
| сталий (`users`) | найбільше | точніше не буває |
| параметр із виразом (`:id(\\d+)`) | більше | звузили |
| параметр (`:id`) | середньо | |
| необов'язковий, повторний | штраф | розмитий |
| усе підряд (`:rest(.*)`) | великий штраф | підходить будь-що |

Порівнюють **шматок за шматком зліва направо**: перша різниця вирішує. Тому маршрути впорядковуються самі:

```js
const paths = ["/:rest(.*)*", "/users/:id", "/users/:id(\\d+)", "/users/new", "/users/:id?", "/:page", "/users"];
const order = (list) => createRouter({ history: createMemoryHistory(), routes: list.map((path) => ({ path, component: {} })) }).getRoutes().map(({ path }) => path);
const sorted = order(paths);
console.log(sorted.join("\n"));
console.log("order in the table matters:", order([...paths].reverse()).join() !== sorted.join());
```

```text
/users/new
/users/:id(\d+)
/users/:id
/users/:id?
/users
/:page
/:rest(.*)*
order in the table matters: false
```

`getRoutes()` показує таблицю саме в тому порядку, у якому її переглядають: перший, чий вираз підійшов, — переможець.

Коли порядок усе ж важить? За **однакових** балів: `/:id` і `/:slug` нерозрізненні, і перемагає доданий раніше. Але це вже не про порядок, а про помилку в таблиці: дві адреси з однаковим виглядом. Розрізніть їх виразом: `/:id(\\d+)` і `/:slug`.

Чому бали, а не порядок? Бо таблиця росте з кількох файлів, маршрути додають на ходу, і нікому не втримати в голові, що `new` має стояти вище за `:id`.

## 3. Зворотна дія: скласти адресу

`resolve` перетворює опис на готову адресу, нікуди не переходячи.

```js
const router = createRouter({
  history: createMemoryHistory(),
  routes: [{ path: "/shops/:shop/goods/:id(\\d+)?", name: "goods", component: {} }, { path: "/files/:path+", name: "file", component: {} }],
});
const show = (to) => {
  try {
    console.log(router.resolve(to).fullPath);
  } catch (error) {
    console.log("error:", error.message.split("\n")[0]);
  }
};
show({ name: "goods", params: { shop: "tea & co", id: 7 }, query: { sort: "price", tag: ["new", "sale"] }, hash: "#reviews" });
show({ name: "goods", params: { shop: "чай" } });
show({ name: "file", params: { path: ["a", "b c", "d/e"] } });
show({ name: "goods", params: {} });
show({ name: "nope" });
```

```text
/shops/tea%20&%20co/goods/7?sort=price&tag=new&tag=sale#reviews
/shops/%D1%87%D0%B0%D0%B9/goods
/files/a/b%20c/d%2Fe
error: Missing required param "shop"
error: No match for
```

Чому за назвою краще, ніж рядком `/shops/${shop}/goods/${id}`?

1. **Кодування.** `tea & co`, `d/e`, кирилиця — рядок зламався б, `resolve` кодує сам.
2. **Шлях можна змінити.** Посилання прив'язані до назви.
3. **Помилка видима.** Забутий параметр падає одразу, а не веде на `/shops/undefined`.

Параметри після розбору вже **розкодовані**: `route.params.shop` — це `tea & co`, а не `tea%20%26%20co`. Кодувати чи розкодовувати вручну не треба; хто робить — отримує `%2520`.

Є пастка: `{ path: "/users", params: { id: 1 } }` — параметри буде **проігноровано**, бо шлях уже готовий. Або `name` + `params`, або `path`.

## 4. Відносні й успадковані

Без `name` і `path` мова про поточний маршрут: `{ query: { page: 2 } }` лишає шлях і **замінює весь запит**. А перехід за назвою успадковує параметри, що вже є:

```js
const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: "/:lang/goods/:id", name: "goods", component: {} },
    { path: "/:lang/cart", name: "cart", component: {} },
  ],
});
await router.push("/uk/goods/7?sort=price");
for (const to of [{ name: "cart" }, { params: { id: 8 } }, { query: { page: 2 } }, { query: { ...router.currentRoute.value.query, page: 2 } }, "cart", "../cart"]) {
  console.log(JSON.stringify(to).padEnd(38), router.resolve(to).fullPath);
}
```

```text
{"name":"cart"}                        /uk/cart
{"params":{"id":8}}                    /uk/goods/8
{"query":{"page":2}}                   /uk/goods/7?page=2
{"query":{"sort":"price","page":2}}    /uk/goods/7?sort=price&page=2
"cart"                                 /uk/goods/cart
"../cart"                              /uk/cart
```

Перше зручне для мов: `:lang` не доводиться передавати в кожне посилання. Відносні рядки (`"cart"`) працюють за тими самими правилами, що й у браузері, і так само легко дивують — надійніше назви.

## 5. Строгість

За замовчуванням `/about`, `/about/` і `/ABOUT` — одне й те саме. Зручно людям, погано пошуковикам: три адреси, одна сторінка.

```js
const test = (options) => {
  const router = createRouter({ history: createMemoryHistory(), ...options, routes: [{ path: "/about", name: "about", component: {} }, { path: "/:rest(.*)*", name: "none", component: {} }] });
  return ["/about", "/about/", "/ABOUT"].map((path) => router.resolve(path).name).join(" ");
};
console.log("default:  ", test({}));
console.log("strict:   ", test({ strict: true }));
console.log("sensitive:", test({ sensitive: true }));
```

```text
default:   about about about
strict:    about none about
sensitive: about about none
```

Часто найкраще третє: приймати всі, але **вести** на одну — перенаправленням у вартовому або на сервері.

## 6. Перенаправлення й псевдоніми

`redirect` — «цієї адреси більше немає, іди туди»: адреса в рядку **зміниться**. `alias` — «та сама сторінка ще й тут»: адреса лишиться.

```js
const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: "/goods/:id", name: "goods", component: {}, alias: "/g/:id" },
    { path: "/item/:id", redirect: { name: "goods" } },
    { path: "/search/:text", redirect: (to) => ({ path: "/find", query: { q: to.params.text } }) },
    { path: "/find", component: {} },
  ],
});
for (const path of ["/item/7?from=mail", "/search/tea", "/g/7"]) {
  await router.push(path);
  const { fullPath, name, redirectedFrom } = router.currentRoute.value;
  console.log(path.padEnd(18), "→", fullPath.padEnd(20), name, redirectedFrom?.fullPath);
}
```

```text
/item/7?from=mail  → /goods/7?from=mail   goods /item/7?from=mail
/search/tea        → /find?q=tea          undefined /search/tea
/g/7               → /g/7                 goods undefined
```

`redirectedFrom` пам'ятає, куди йшли насправді: придатне для повідомлення «сторінку перенесено».

Вартові на маршруті з `redirect` **не спрацюють**: туди ніхто не заходить, перевіряють ціль.

Псевдонім спокусливий, але подвоює адреси: аналітика порахує окремо, пошуковик побачить копію. Тримайте його для справді рівноправних назв.

## 7. Таблиця, що змінюється

`addRoute` додає маршрут на ходу, `removeRoute` прибирає. Навіщо? Частини застосунку, які вантажаться окремо: адміністрування, додатки, сторінки, описані сервером.

```js
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", name: "home", component: { template: "home" } }, { path: "/:rest(.*)*", name: "none", component: { template: "none" } }] });
await router.push("/admin");
await mount({ template: `<RouterView />` }, {}, { plugins: [router] });
const seen = [text()];
const remove = router.addRoute({ path: "/admin", name: "admin", component: { template: "admin" } });
await settle();
seen.push(text());
await router.replace(router.currentRoute.value.fullPath);
await settle();
seen.push(text());
remove();
seen.push(router.hasRoute("admin"));
console.log(seen);
```

```text
["none", "none", "admin", false]
```

Додати маршрут — ще **не** перейти на нього: поточний уже знайдено, і він лишається старим. Тому після `addRoute` адресу розбирають ще раз через `replace`. Чому маршрутизатор не сказав «ви вже тут»? Він порівнює не рядки, а **знайдені записи**, параметри, запит і `#`; запис тепер інший. Якби й він був той самий, знадобилося б `force: true`.

Найпідступніше — додавати у вартовому. Маршрут, на який ідуть, знайдено **до** вартового, тож після `addRoute` треба повернути адресу, щоб розібрати її наново:

```js
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: {} }, { path: "/:rest(.*)*", name: "none", component: {} }] });
let loaded = false;
router.beforeEach(async (to) => {
  if (loaded || !to.path.startsWith("/admin")) return;
  loaded = true;
  await sleep(5);
  router.addRoute({ path: "/admin/:section", name: "admin", component: {} });
  return to.fullPath;
});
await router.push("/admin/users?page=2");
console.log(router.currentRoute.value.name, router.currentRoute.value.params, router.currentRoute.value.query);
```

```text
admin { section: "users" } { page: "2" }
```

Прапорець `loaded` обов'язковий: без нього вартовий повертав би адресу вічно.

Чому повертаємо `to.fullPath`, а не `to`? Об'єкт `to` несе назву вже знайденого маршруту (`none`), і маршрутизатор знайшов би його ще раз — за назвою.

## 8. Як складаються дочірні шляхи

Дитина не має власної таблиці: усе дерево розгортають в один плаский список, де шлях дитини приклеєно до батьківського. Звідси корисні наслідки.

```js
const view = {};
const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: "/shops/:shop", component: view, meta: { area: "shop", title: "Shop" }, children: [{ path: "goods/:id", component: view, meta: { title: "Goods" } }] },
    { path: "/account", component: view, meta: { area: "account" }, children: [{ path: "/help", component: view }] },
  ],
});
console.log(router.getRoutes().map(({ path }) => path));
for (const path of ["/shops/tea/goods/7", "/help"]) {
  const { matched, params, meta } = router.resolve(path);
  console.log(path, matched.map(({ path }) => path), params, meta);
}
```

```text
["/shops/:shop/goods/:id", "/shops/:shop", "/help", "/account"]
/shops/tea/goods/7 ["/shops/:shop", "/shops/:shop/goods/:id"] { shop: "tea", id: "7" } { area: "shop", title: "Goods" }
/help ["/account", "/help"] {} { area: "account" }
```

Параметри батька й дитини зливаються в один об'єкт — тому **не називайте обидва `:id`**: маршрутизатор у розробці попередить, а батьківський ви втратите. `meta` теж зливається, дитина має перевагу. А шлях із косою рискою на початку відриває адресу від батька, але не компонент: `/help` намалюється всередині каркаса кабінету, хоч `/account` в адресі й немає. Якщо ж у батька є параметр, така дитина мусить містити його теж: інакше каркас лишився б без свого `:shop`.

## 9. Мова в адресі

`/uk/goods` і `/en/goods` — дві адреси, одна таблиця. Найпростіше — спільний батько з обмеженим параметром:

```js
const languages = ["uk", "en"];
const view = { template: `<RouterView />` };
const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: `/:lang(${languages.join("|")})`, component: view, children: [
      { path: "", name: "home", component: {} },
      { path: "goods/:id", name: "goods", component: {} },
      { path: ":rest(.*)*", name: "missing", component: {} },
    ] },
    { path: "/:rest(.*)*", redirect: (to) => `/${languages.find((code) => navigator.language.startsWith(code)) ?? "uk"}${to.path}` },
  ],
});
const visit = async (to) => (await router.push(to), `${router.currentRoute.value.fullPath} ${String(router.currentRoute.value.name)}`);
console.log(await visit("/uk/goods/7"));
console.log(await visit({ params: { lang: "en" } }));
console.log(await visit({ name: "home" }));
console.log(await visit("/en/nope"));
console.log(/^\/(uk|en)\/goods\/7 goods$/.test(await visit("/goods/7")));
```

```text
/uk/goods/7 goods
/en/goods/7 goods
/en home
/en/nope missing
true
```

- **Перемкнути мову** — `{ params: { lang: "en" } }`: решта параметрів лишається, людина на тій самій сторінці.
- **Посилання за назвами** мови не згадують: вона успадковується.
- Адресу **без** мови ведемо на мову браузера. Це єдине місце, де мову вгадують; далі її каже адреса, а не cookie, — інакше надіслане посилання відкриється іншою мовою.

Вираз `(uk|en)` тут обов'язковий: без нього `/goods/7` прочиталося б як мова `goods`.

## 10. «Не знайдено» — два різні випадки

Адреса, якої **немає в таблиці**, — справа `/:rest(.*)*`. А `/goods/999999`, де маршрут є, а товару немає, таблиця не відрізнить: про це знає лише сервер. Показати ту саму сторінку, **не змінюючи адреси**, дозволяє `:rest` з параметрами:

```js
const goods = { 7: "tea" };
const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: "/goods/:id", component: { template: `goods` }, beforeEnter: (to) => goods[to.params.id] ? undefined : { name: "none", params: { rest: to.path.slice(1).split("/") }, query: to.query, hash: to.hash } },
    { path: "/:rest(.*)*", name: "none", component: { template: `no page {{ $route.path }}` } },
  ],
});
await router.push("/goods/999?from=mail");
await mount({ template: `<RouterView />` }, {}, { plugins: [router] });
console.log(text(), "|", router.currentRoute.value.fullPath);
```

```text
no page /goods/999 | /goods/999?from=mail
```

Навіщо зберігати адресу? Щоб людина побачила, де помилилася, й виправила. Перенаправлення на `/404` стирає доказ і псує «назад».

Помітьте зірочку в `(.*)*`: з нею `rest` — масив шматків, і косі риски складаються правильно. Без неї `resolve` закодував би їх у `%2F`.

## Ключовий приклад: адреса з двома значеннями

`/blog/12` — стаття за номером, `/blog/vue-router` — рубрика. Як розрізнити?

**Спосіб 1 — один маршрут, `if` усередині.** Сторінка знає про дві різні речі, дозволи й завантаження спільні.

**Спосіб 2 — вираз у таблиці.** Бали поставлять числовий вище.

**Спосіб 3 — різні адреси** `/blog/12` і `/blog/topics/vue-router`. Не покладається на правило, якого читач адреси не знає.

```js
const routes2 = [{ path: "/blog/:topic", name: "topic", component: {} }, { path: "/blog/:id(\\d+)", name: "post", component: {} }];
const routes3 = [{ path: "/blog/topics/:topic", name: "topic", component: {} }, { path: "/blog/:id(\\d+)", name: "post", component: {} }];
const names = (routes, paths) => {
  const router = createRouter({ history: createMemoryHistory(), routes });
  return paths.map((path) => `${path} → ${router.resolve(path).name}`);
};
console.log(names(routes2, ["/blog/12", "/blog/vue-router", "/blog/2026"]));
console.log(names(routes3, ["/blog/12", "/blog/topics/2026"]));
```

```text
["/blog/12 → post", "/blog/vue-router → topic", "/blog/2026 → post"]
["/blog/12 → post", "/blog/topics/2026 → topic"]
```

Рубрика на ім'я `2026` у другому способі стане недосяжною. Таких випадків не видно, поки хтось її не створить.

**Урок:** вираз у таблиці розв'язує неоднозначність, краща адреса — не створює її.

## Кілька способів зрозуміти

- **Сито.** Шаблони впорядковано від найдрібнішого до найгрубшого; адреса падає, доки не застрягне.
- **Функція й обернена.** `resolve("/goods/7")` → назва й параметри; `resolve({ name, params })` → адреса. Справна таблиця дозволяє ходити туди й назад без утрат.
- **Поштова адреса.** «Київ, Хрещатик, 1» точніша за «Київ»: лист принесуть туди, де збіглося більше.

## Передбачте

1. `/users/:id` і адреса `/users/`.

*Міркування:* не підійде: параметр не буває порожнім. Підійде `/users/:id?`.

2. `params: { id: 0 }`.

*Міркування:* `/…/0`: нуль стає рядком, це не «порожньо».

3. `{ name: "goods", params: { id: 7, color: "red" } }`, а `:color` у шляху немає.

*Міркування:* зайве відкинуть із попередженням. Передати дані повз адресу так не можна: після F5 їх не було б.

4. Дитина `{ path: "orders" }` і дитина `{ path: "/orders" }` у батька `/account`.

*Міркування:* `/account/orders` і просто `/orders`: коса риска на початку означає «від кореня», а вкладеність компонентів лишається.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `"\d+"` з однією рискою | шукає літеру `d` | `"\\d+"` |
| `path` разом із `params` | параметри зникли | `name` + `params` |
| `/:rest(.*)` без `*` | `%2F` в адресі | `/:rest(.*)*` |
| `addRoute` у вартовому без повернення | «не знайдено» | `return to.fullPath` |
| `encodeURIComponent` вручну | подвійне кодування | `resolve` сам |

## Шпаргалка

- `:a` `:a(вираз)` `:a?` `:a+` `:a*`.
- Точніше перемагає; `getRoutes()` покаже порядок.
- `redirect` змінює адресу, `alias` — ні.
- Параметри — рядки, розкодовані.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Хто відповість на `/users/new`: `/users/:id`, `/users/new`, `/:a/:b`?

**2.** Що в `params`?

```js
const r = createRouter({ history: createMemoryHistory(), routes: [{ path: "/a/:x/:y*", component: {} }] });
console.log(r.resolve("/a/1").params, r.resolve("/a/1/2/3").params);
```

**3.** Запишіть шаблон для `/2027/01/15` з трьома числами.

```js
const r = createRouter({ history: createMemoryHistory(), routes: [{ path: "/:year(\\d{4})/:month(\\d{2})/:day(\\d{2})", name: "day", component: {} }, { path: "/:rest(.*)*", name: "none", component: {} }] });
console.log(r.resolve("/2027/01/15").params, r.resolve("/2027/1/15").name);
```

**4.** `redirect` чи `alias` для старої адреси, на яку ще ведуть чужі посилання?

### Рівень 2. Розуміння

**5.** Чому параметр із виразом має більше балів, ніж без нього?

**6.** Сайт перейшов на `/uk/…` і `/en/…`. Чи доведеться переписати посилання за назвами?

**7.** Чому зайві `params` відкидають, а не зберігають?

### Рівень 3. Застосування

**8.** Ведіть `/About/` на `/about`, зберігши запит.

```js
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/about", component: {} }] });
router.beforeEach((to) => {
  const path = to.path.toLowerCase().replace(/(.)\/+$/, "$1");
  if (path !== to.path) return { path, query: to.query, hash: to.hash, replace: true };
});
await router.push("/About/?a=1#x");
console.log(router.currentRoute.value.fullPath);
```

**9.** Перевірте в тесті, що кожен маршрут за назвою складається й розбирається назад.

```js
const routes = [{ path: "/", name: "home" }, { path: "/goods/:id(\\d+)", name: "goods" }, { path: "/files/:path+", name: "file" }].map((route) => ({ ...route, component: {} }));
const samples = { home: {}, goods: { id: "7" }, file: { path: ["a b", "ч"] } };
const router = createRouter({ history: createMemoryHistory(), routes });
for (const { name } of router.getRoutes()) {
  const there = router.resolve({ name, params: samples[name] });
  const back = router.resolve(there.fullPath);
  console.log(name, there.fullPath, back.name === name && JSON.stringify(back.params) === JSON.stringify(samples[name]));
}
```

**10.** Сервер описує сторінки даними: `[{ path, view }]`. Чому не можна передати `view` просто в `import()`?

### Відповіді

1. `/users/new`: обидва шматки сталі.

2. `{ x: "1" } { x: "1", y: ["2", "3"] }` — повторний параметр — масив, відсутній — його просто немає.

3. `{ year: "2027", month: "01", day: "15" } none` — вираз перевіряє вигляд, але не зміст: `/2027/99/99` теж підійде.

4. `redirect`: усі зберуться на новій. Справжній код 301 для роботів дасть лише сервер.

5. Він приймає менше адрес, тобто точніший. Якби було навпаки, `:topic` перехоплював би числа раніше за `:id(\\d+)`.

6. Ні: `:lang` успадковується з поточного маршруту. Рядкові — доведеться всі.

7. Бо екран — функція адреси. Те, чого в ній немає, зникло б після оновлення, і сторінка поводилася б по-різному.

8. `/about?a=1#x` — лише для сайтів, де в параметрах регістр не важить: `/users/Ann` теж стало б `/users/ann`.

9. Вивід:

   ```text
   goods /goods/7 true
   file /files/a%20b/%D1%87 true
   home / true
   ```

   Такий тест ловить перекриті маршрути: якби хтось перехопив адресу, `back.name` був би іншим.

10. Збирач має знати файли наперед, а чужий рядок не повинен вирішувати, який код виконати. Тримайте власний словник `{ name: () => import("./…") }` і беріть з нього; невідому назву — на сторінку помилки.
