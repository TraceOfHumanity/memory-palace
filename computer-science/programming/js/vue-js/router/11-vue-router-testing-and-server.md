# Тести, сервер і пошук причин

«У мене працює» про маршрути кажуть особливо часто: локальний сервер розробки пробачає все, що справжній — ні. Тут — три місця, де маршрутизатор живе без відвідувача: у тесті, на сервері й під лупою, коли щось не так.

Пов'язані нотатки: [04-navigation-pipeline.md](04-navigation-pipeline.md), [11-vue-ssr.md](../11-vue-ssr.md), [15-vue-ecosystem.md](../15-vue-ecosystem.md), [08-pinia-ssr.md](../pinia/08-pinia-ssr.md), [[Vue Router — зміст]].

---

## 1. Що перевіряти

| Рівень | Що | Чим |
|---|---|---|
| таблиця | яка адреса куди веде | `router.resolve`, без компонентів |
| вартові | кого куди пускають | функція або `push` у пам'яті |
| сторінка | реагує на параметри | компонент + справжній маршрутизатор |
| усе разом | клік, «назад», F5 | Playwright |

Найдешевше перевіряти таблицю: мілісекунда, жодного DOM.

```js
const routes = [
  { path: "/", name: "home", component: {} },
  { path: "/goods/:id(\\d+)", name: "goods", component: {} },
  { path: "/goods/:slug", name: "category", component: {} },
  { path: "/:rest(.*)*", name: "none", component: {} },
];
const cases = { "/": "home", "/goods/7": "goods", "/goods/tea": "category", "/goods/7/x": "none", "/goods": "none" };
const router = createRouter({ history: createMemoryHistory(), routes });
const failed = Object.entries(cases).filter(([path, name]) => router.resolve(path).name !== name);
console.log(failed.length ? failed : "all routes are right");
```

```text
all routes are right
```

Така табличка — ще й документація адрес, яка не може застаріти.

## 2. Справжній маршрутизатор чи підробка

Перше бажання — підставити `{ push: vi.fn() }`. Тест стане швидким і **брехливим**: він перевірить, що ви викликали `push("/cart")`, але не те, що така адреса існує, що вартовий пустить і що сторінка намалюється.

Справжній маршрутизатор з історією в пам'яті коштує стільки ж:

```js
import { flushPromises, mount, RouterLinkStub } from "@vue/test-utils";
const Goods = {
  setup() {
    const route = useRoute();
    const router = useRouter();
    return { route, next: () => router.push({ params: { id: Number(route.params.id) + 1 } }) };
  },
  template: `<h1>goods {{ route.params.id }}</h1><button @click="next">next</button><RouterLink to="/">home</RouterLink>`,
};
const routes = [{ path: "/", component: { template: "home" } }, { path: "/goods/:id", component: Goods }];
const render = async (path) => {
  const router = createRouter({ history: createMemoryHistory(), routes });
  await router.push(path);
  const page = mount({ template: "<RouterView />" }, { global: { plugins: [router] } });
  return { router, page };
};
const { router, page } = await render("/goods/7");
console.log(page.get("h1").text());
await page.get("button").trigger("click");
await flushPromises();
console.log(page.get("h1").text(), router.currentRoute.value.fullPath);
await page.get("a").trigger("click");
await flushPromises();
console.log(page.text());
page.unmount();
const card = mount({ template: `<article><RouterLink :to="{ name: 'goods', params: { id: 7 } }">tea</RouterLink></article>` }, { global: { stubs: { RouterLink: RouterLinkStub } } });
console.log(card.getComponent(RouterLinkStub).props("to"));
```

```text
goods 7
goods 8 /goods/8
home
{ name: "goods", params: { id: 7 } }
```

Чотири правила, кожне — з чийогось вечора:

1. **Новий маршрутизатор на кожен тест.** Спільний пам'ятає адресу попереднього.
2. **`await router.push(…)` до монтування.** Інакше `params` порожні.
3. **`flushPromises` після кліку**, а не `nextTick`: перехід — кілька мікрозадач.
4. **`RouterLinkStub`** — для картки, яку перевіряють саму, без таблиці.

А якщо сторінка приймає параметри **пропсами** — маршрутизатор їй не потрібен зовсім. Найлегший для перевірки код — той, що не знає про маршрути.

## 3. Вартові

Вартовий — функція `(to, from) → рішення`. Винесіть її з маршрутизатора — і перевіряйте таблицею:

```js
const createGuard = (session) => (to) => {
  if (to.meta.auth && !session.user) return { name: "login", query: { next: to.fullPath } };
  if (to.meta.role && session.user?.role !== to.meta.role) return { name: "denied" };
};
const people = { nobody: null, client: { role: "client" }, admin: { role: "admin" } };
const routes = ["/", "/login", "/denied"].map((path) => ({ path, name: path.slice(1) || "home", component: {} })).concat({ path: "/account", name: "account", component: {}, meta: { auth: true } }, { path: "/admin", name: "admin", component: {}, meta: { auth: true, role: "admin" } });
for (const [who, user] of Object.entries(people)) {
  const row = [];
  for (const path of ["/", "/account", "/admin"]) {
    const router = createRouter({ history: createMemoryHistory(), routes });
    router.beforeEach(createGuard({ user }));
    await router.push(path);
    row.push(`${path} → ${router.currentRoute.value.name}`);
  }
  console.log(who.padEnd(7), row.join(", "));
}
```

```text
nobody  / → home, /account → login, /admin → login
client  / → home, /account → account, /admin → denied
admin   / → home, /account → account, /admin → admin
```

Вивід — повна таблиця прав: її можна показати замовникові. Проходимо справжнім `push`, а не викликом функції: лише так видно кола й помилкові назви.

## 4. Маршрутизатор на сервері

На сервері немає вікна: адреса приходить із запиту, історія — в пам'яті, а сторінок одночасно малюється багато. Звідси головне правило: **на кожен запит — новий застосунок, новий маршрутизатор**. Спільний показав би Ганні сторінку Бориса.

`app.js`

```js
import { createSSRApp, h } from "vue";
import { createMemoryHistory, createRouter, createWebHistory, RouterView, useRoute } from "vue-router";

const Goods = { setup: () => { const route = useRoute(); return () => h("h1", `goods ${route.params.id}`); } };
const Missing = { render: () => h("h1", "not found") };

export const createShop = () => {
  const router = createRouter({
    history: typeof window === "undefined" ? createMemoryHistory() : createWebHistory(),
    routes: [
      { path: "/goods/:id(\\d+)", component: Goods },
      { path: "/old/:id", redirect: (to) => `/goods/${to.params.id}` },
      { path: "/:rest(.*)*", component: Missing, meta: { status: 404 } },
    ],
  });
  const app = createSSRApp({ render: () => h(RouterView) }).use(router);
  return { app, router };
};
```

`server.js`

```js
import { createServer } from "node:http";
import { renderToString } from "vue/server-renderer";
import { createShop } from "./app.js";

const server = createServer(async (request, response) => {
  const { app, router } = createShop();
  await router.push(request.url);
  await router.isReady();
  const route = router.currentRoute.value;
  if (route.redirectedFrom) return response.writeHead(301, { location: route.fullPath }).end();
  const html = await renderToString(app);
  response.writeHead(route.meta.status ?? 200, { "content-type": "text/html" }).end(`<div id="app">${html}</div>`);
});
await new Promise((done) => server.listen(0, done));
for (const path of ["/goods/7", "/old/7", "/nope"]) {
  const response = await fetch(`http://localhost:${server.address().port}${path}`, { redirect: "manual" });
  console.log(path.padEnd(9), response.status, response.headers.get("location") ?? (await response.text()));
}
server.close();
```

```bash
node server.js
```

```text
/goods/7  200 <div id="app"><h1>goods 7</h1></div>
/old/7    301 /goods/7
/nope     404 <div id="app"><h1>not found</h1></div>
```

Тепер «не знайдено» — справжній 404, а перенаправлення — справжній 301: сервер уміє те, чого не міг застосунок у браузері ([01-vue-router-idea.md](01-vue-router-idea.md), §6).

У браузері перед оживленням чекають: `await router.isReady(); app.mount("#app")`. Без цього Vue порівняє готову сторінку з порожнім `RouterView` і повідомить про розбіжність. Особливо якщо сторінка лінива: її код ще в дорозі.

Частина після `#` до сервера не доходить — будь-який вигляд, що залежить від `route.hash`, розійдеться завжди.

## 5. Під лупою

Коли перехід поводиться дивно, не гадайте — запишіть конвеєр:

```js
const trace = (router, log = console.log) => {
  router.beforeEach((to, from) => {
    log(`start   ${from.fullPath} → ${to.fullPath} [${to.matched.map(({ path }) => path).join(" > ") || "nothing matched"}]${to.redirectedFrom ? ` redirected from ${to.redirectedFrom.fullPath}` : ""}`);
  });
  router.beforeResolve((to) => log(`ready   ${to.fullPath}`));
  router.afterEach((to, from, failure) => log(`${failure ? `failed  ${failure.message.split("\n")[0]}` : `done    ${to.fullPath}`}`));
  router.onError((error, to) => log(`error   ${to.fullPath}: ${error.message}`));
};
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: {} }, { path: "/old", redirect: "/new" }, { path: "/new", component: {} }, { path: "/no", component: {}, beforeEnter: () => false }] });
await router.push("/");
trace(router);
for (const path of ["/old", "/no"]) await router.push(path);
```

```text
start   / → /new [/new] redirected from /old
ready   /new
done    /new
start   /new → /no [/no]
failed  Navigation aborted from "/new" to "/no" via a navigation guard.
```

Вісімдесят відсотків загадок розкриває одна деталь цього журналу:

| Бачите | Означає |
|---|---|
| немає `start` | клік не дійшов: `<a>` без `RouterLink`, накритий елемент |
| `start` без `ready` і `failed` | вартовий не завершився |
| `nothing matched` | таблиця; гляньте `getRoutes()` |
| `done`, а екран старий | немає `RouterView` на цьому рівні або дані в `setup` |
| два `start` поспіль | подвійний `push`: перехід і у вартовому, і в кліку |
| `done`, адреса є, після F5 — 404 | сервер |

Vue DevTools показують те саме стрічкою часу, плюс таблицю з балами й тим, що підійшло.

## 6. Лише в браузері

Чого не покаже жоден тест у пам'яті: справжнє «назад», прокрутку, фокус, нову вкладку, F5. Кілька перевірок Playwright на **зібраній** версії (не на сервері розробки) варті десятків дрібніших:

```js
test("deep link, reload and back", async ({ page }) => {
  await page.goto("/goods?sort=price");
  await page.getByRole("link", { name: "Tea" }).click();
  await expect(page).toHaveURL(/\/goods\/\d+$/);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Tea");
  await page.goBack();
  await expect(page).toHaveURL(/sort=price/);
});
```

`reload()` посередині й ловить найпоширенішу ваду розгортання. Цей фрагмент — зразок; курс про сам інструмент — [[Playwright — зміст]].

## 7. Робот, посилання й заголовок

Пошуковий робот ходить посиланнями, а не кліками. Він бачить `<a href>` і не бачить `@click="router.push()"`; просить адресу в сервера і судить за **відповіддю**. Звідси короткий перелік, який перевіряють разом із маршрутами:

- кожна сторінка досяжна посиланням, а не лише кнопкою;
- одна сторінка — одна адреса: `/goods` і `/goods?page=1` не мають бути двома (типове не пишемо — [06-url-state.md](06-url-state.md)); для неминучих копій — `<link rel="canonical">`;
- «не знайдено» — це 404, «переїхало» — 301;
- заголовок і опис є вже в HTML сервера, а не з'являються після скриптів.

Три останні без рендеру на сервері або наперед неможливі. Якщо сайт має знаходитися в пошуку, це питання вирішують **до** вибору маршрутизатора, а не після.

## Ключовий приклад: тест, що пройшов, а сторінка зламана

Кнопка веде в кошик: `router.push({ name: "cart" })`. Маршрут перейменували на `basket`.

**Спосіб 1 — підроблений `push`.** Викликано? Викликано. Зелений.

**Спосіб 2 — справжній маршрутизатор із таблицею тесту.** Таблицю в тесті теж не оновили: зелений.

**Спосіб 3 — справжній маршрутизатор зі справжньою таблицею.**

```js
const appRoutes = [{ path: "/", name: "home", component: {} }, { path: "/basket", name: "basket", component: {} }];
const testRoutes = [{ path: "/", name: "home", component: {} }, { path: "/cart", name: "cart", component: {} }];
const goToCart = (router) => router.push({ name: "cart" });
const attempt = async (label, run) => console.log(label.padEnd(16), await run().then(() => "green", (error) => `red: ${error.message.split("\n")[0]}`));
await attempt("fake push", async () => {
  const calls = [];
  await goToCart({ push: async (to) => calls.push(to) });
  if (calls[0].name !== "cart") throw new Error("wrong name");
});
for (const [label, routes] of [["table from test", testRoutes], ["table from app", appRoutes]]) {
  await attempt(label, async () => {
    const router = createRouter({ history: createMemoryHistory(), routes });
    await router.push("/");
    await goToCart(router);
  });
}
```

```text
fake push        green
table from test  green
table from app   red: No match for
```

**Урок:** підробка перевіряє ваші уявлення, а не застосунок. Таблиця маршрутів — чисті дані: імпортуйте справжню.

## Кілька способів зрозуміти

- **Макет і міст.** Підроблений `push` — макет моста: вантажівка по ньому не поїде, скільки б разів ви не показали на нього пальцем.
- **Сервер — натовп, браузер — одна людина.** Усе спільне на сервері стає спільним **між людьми**.
- **Чорна скринька.** Журнал конвеєра після аварії відповідає на «де зупинилося», а не «хто винен».

## Передбачте

1. Тест без `await router.push`, із `app.use(router)`.

*Міркування:* у jsdom чи браузері маршрутизатор сам піде на поточну адресу історії, тобто `/`, але пізніше за монтування.

2. Сервер: один `router` у змінній модуля, два одночасні запити.

*Міркування:* другий `push` скасує перший; обидва намалюють другу адресу.

3. `renderToString` без `isReady`, сторінка лінива.

*Міркування:* порожній HTML: коду ще немає.

4. `flushPromises` замінили на `nextTick`.

*Міркування:* то зелено, то червоно — залежно від кількості вартових.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Спільний маршрутизатор у тестах | залежать від порядку | створювати щоразу |
| Спільний на сервері | чужі сторінки | на запит |
| 200 на «не знайдено» | пошуковик індексує сміття | `meta.status` |
| E2E лише на сервері розробки | F5 зламано в продукті | `vite preview` |
| `mount` до `isReady` | розбіжність при оживленні | дочекатися |

## Шпаргалка

- Таблиця → `resolve`; вартові → `push` у пам'яті; сторінка → пропси.
- SSR: новий `app` + `router`, `push(url)`, `isReady`, `renderToString`.
- Журнал: `beforeEach`, `beforeResolve`, `afterEach`, `onError`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Яка історія в тесті й на сервері?

**2.** Навіщо `await router.isReady()` на сервері після `push`?

**3.** Коли доречний `RouterLinkStub`?

### Рівень 2. Розуміння

**4.** Чому сервер розробки Vite ховає помилку з F5?

**5.** Тести по одному зелені, разом червоні. Перша підозра?

**6.** Чому статус 404 кладуть у `meta`, а не визначають за назвою компонента?

### Рівень 3. Застосування

**7.** Напишіть перевірку, що всі рядкові посилання в тексті сторінок ведуть на наявні маршрути.

```js
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: {} }, { path: "/goods/:id(\\d+)", component: {} }, { path: "/:rest(.*)*", name: "none", component: {} }] });
const sources = { "Home.vue": `<RouterLink to="/goods/7">`, "Footer.vue": `<RouterLink to="/abuot"><RouterLink to="/">` };
const broken = Object.entries(sources).flatMap(([file, source]) => [...source.matchAll(/<RouterLink[^>]* to="([^"]+)"/g)].filter(([, path]) => router.resolve(path).name === "none").map(([, path]) => `${file}: ${path}`));
console.log(broken);
```

**8.** Перевірте, що швидкий другий клік перемагає повільний перший.

```js
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: {} }, { path: "/slow", component: {}, beforeEnter: () => sleep(20) }, { path: "/quick", component: {} }] });
await router.push("/");
const first = router.push("/slow");
await sleep(1);
const second = router.push("/quick");
const [failure] = await Promise.all([first, second]);
console.log(router.currentRoute.value.path, isNavigationFailure(failure, NavigationFailureType.cancelled));
```

**9.** На сервері вартовий робить запит «хто я». Звідки він візьме cookie?

### Відповіді

1. `createMemoryHistory()`: вікна немає або воно спільне.

2. Дочекатися лінивих сторінок і вартових; для звичайного `push` це підстрахування, обов'язкове, коли перехід почав `app.use`.

3. Коли перевіряють сам компонент і досить знати, куди веде посилання, без таблиці.

4. Він на кожну невідому сторінку віддає `index.html`. Справжній сервер робить це, лише якщо налаштовано.

5. Спільний стан: маршрутизатор або `createWebHistory` на одному вікні.

6. Сервер читає таблицю, а не вигляд. До того ж статус може поставити й вартовий.

7. `["Footer.vue: /abuot"]` — мале статичне правило замість відвідування всіх сторінок. Посилання за назвою перевірить TypeScript.

8. `/quick true` — перевіряємо і підсумок, і причину: інакше тест пройшов би й тоді, коли повільний просто зламався.

9. Із запиту, для якого створено цей застосунок: передайте їх у `createShop({ cookie })` і далі в клієнт запитів. Спільного клієнта з cookie на сервері бути не може.
