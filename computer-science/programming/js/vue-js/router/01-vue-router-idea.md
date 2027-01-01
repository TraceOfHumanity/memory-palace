# Маршрутизатор: ідея

Застосунок на одній сторінці завантажився раз — і більше нічого не перевантажує. Зручно, поки людина не натисне «назад», не оновить сторінку чи не надішле другові посилання. Браузер тридцять років учив людей, що **адреса — це місце**, і ламати цю звичку не можна. Маршрутизатор повертає її: зв'язує адресу з тим, що на екрані, в обидва боки.

Пов'язані нотатки: [[Vue Router — зміст]], [url.md](../../browser/url.md), [01-what-is-vue.md](../01-what-is-vue.md), [04-reactivity.md](../04-reactivity.md), [10-build-your-own-router.md](10-build-your-own-router.md).

---

## 1. Що ламається без маршрутизатора

Спробуймо обійтися змінною: `page = "cart"`, а шаблон показує потрібне.

```js
const pages = { home: { template: `<p>home</p>` }, cart: { template: `<p>cart</p>` } };
const App = {
  setup() {
    const page = ref("home");
    return { page, pages };
  },
  template: `<button @click="page = 'cart'">open cart</button><component :is="pages[page]" />`,
};
const before = history.length;
await mount(App);
const address = location.pathname;
await click("open cart");
console.log($("p").textContent, "| address changed:", location.pathname !== address, "| history grew:", history.length > before);
```

```text
cart | address changed: false | history grew: false
```

Екран змінився, а браузер про це не знає. Наслідки:

- «Назад» веде не на головну, а **геть із сайту**.
- Оновлення сторінки повертає на початок.
- Посилання на кошик не існує: ні надіслати, ні відкрити в новій вкладці, ні зберегти в закладках.
- Пошуковик бачить одну сторінку замість тисячі.

Спільний корінь: стан «де я» лежить у пам'яті, а мав би лежати **в адресі**. Звідси головна ідея, на якій тримається весь курс:

> екран = функція(адреса)

Якщо вона виконується, усе перелічене працює саме. Кожна складність попереду — про випадки, коли її порушують.

## 2. Що дає браузер

Раніше змінити адресу без перезавантаження можна було лише після `#`: цю частину браузер серверу не надсилає. Звідси перші маршрутизатори з адресами на кшталт `/#/cart`. 2010 року з'явився History API:

| Засіб | Що робить |
|---|---|
| `history.pushState(state, "", url)` | новий запис в історії, адреса змінюється, **запиту немає** |
| `history.replaceState(…)` | переписати поточний запис |
| подія `popstate` | людина натиснула «назад» чи «вперед» |
| `history.state` | дані, прикріплені до запису |

Є асиметрія, яку легко проґавити: `popstate` приходить лише на рух **браузера**, а на ваш власний `pushState` — ні. Отже, маршрутизатор мусить оновлювати екран у двох місцях: сам після `push` і у відповідь на `popstate`.

## 3. Найменший маршрутизатор

Цих знань досить, щоб написати його самому. Реактивна змінна з поточною адресою — і все:

```js
const routes = { "/": { template: `<p>home</p>` }, "/cart": { template: `<p>cart</p>` } };
const path = ref("/");
const go = (to) => {
  history.pushState(null, "", to);
  path.value = to;
};
addEventListener("popstate", () => (path.value = location.pathname));
const View = { setup: () => () => h(routes[path.value] ?? { template: `<p>not found</p>` }) };
const Link = {
  props: ["to"],
  setup: (props, { slots }) => () =>
    h("a", { href: props.to, onClick: (event) => (event.preventDefault(), go(props.to)) }, slots.default()),
};
const App = { components: { View, Link }, template: `<Link to="/">home</Link><Link to="/cart">cart</Link><View />` };
go("/");
await mount(App);
const show = (label) => console.log(label.padEnd(12), location.pathname.padEnd(7), $("p").textContent);
await click("cart");
show("click");
history.back();
await sleep(50);
show("back");
go("/nowhere");
await settle();
show("unknown");
```

```text
click        /cart   cart
back         /       home
unknown      /nowhere not found
```

Півтора десятка рядків, і вже працює «назад». Реактивність Vue робить найважче: `View` прочитав `path`, тож перемалюється, хоч би хто її змінив.

Чого бракує? Параметрів (`/goods/7`), вкладених сторінок, дозволів, завантаження коду частинами, повернення прокрутки, скасування, коли клацнули двічі. Саме це й додає Vue Router. Але серце в нього те саме: реактивне посилання на поточний маршрут.

## 4. Vue Router: три частини

```js
const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: "/", component: { template: `<p>home</p>` } },
    { path: "/goods/:id", component: { template: `<p>goods {{ $route.params.id }}</p>` } },
    { path: "/:rest(.*)*", component: { template: `<p>not found</p>` } },
  ],
});
await router.push("/");
await mount({ template: `<RouterLink to="/goods/7">tea</RouterLink><RouterView />` }, {}, { plugins: [router] });
await click("tea");
console.log(location.pathname, $("p").textContent);
await router.push("/no/such/page");
console.log(location.pathname, $("p").textContent);
```

```text
/goods/7 goods 7
/no/such/page not found
```

- **Таблиця** `routes` — що показувати за якою адресою. Дані, а не код: її можна обійти, надрукувати, згенерувати.
- **Історія** `history` — звідки брати адресу й куди писати.
- **Компоненти**: `RouterView` — місце для сторінки, `RouterLink` — посилання.

І дві функції, які плутають через схожі назви:

| | `useRoute()` | `useRouter()` |
|---|---|---|
| Питання | **де** я | **куди** йти |
| Що це | поточний маршрут: `path`, `params`, `query`, `meta` | сам маршрутизатор: `push`, `replace`, `resolve` |
| Змінюється | так, реактивно | ні, один на застосунок |

`RouterLink` малює справжній `<a href>`. Це не дрібниця: середня кнопка миші, «копіювати посилання», читач екрана, робот пошуковика — усе це знає лише `<a>`. Кнопка з `router.push` їх усіх позбавляє.

## 5. Три історії

| | Адреса | Сервер | Коли |
|---|---|---|---|
| `createWebHistory()` | `/goods/7` | потребує налаштування | майже завжди |
| `createWebHashHistory()` | `/#/goods/7` | нічого не потребує | статичний хостинг без налаштувань, файл із диска |
| `createMemoryHistory()` | лише в пам'яті | — | тести, сервер |

Чому вибір історії окремий від таблиці? Бо маршрути ті самі в усіх трьох світах. Тест не має справжнього рядка адреси, сервер — тим паче, а перевірити треба ту саму логіку.

```js
const routes = [{ path: "/goods/:id", component: {} }];
for (const create of [createWebHistory, createWebHashHistory, createMemoryHistory]) {
  const router = createRouter({ history: create(), routes });
  console.log(router.resolve("/goods/7?sort=price").href);
}
console.log(createRouter({ history: createWebHistory("/shop/"), routes }).resolve("/goods/7").href);
```

```text
/goods/7?sort=price
#/goods/7?sort=price
/goods/7?sort=price
/shop/goods/7
```

Аргумент — **основа**: застосунок живе в теці `/shop/`, а в маршрутах її не пишуть. Вона мусить збігатися з `base` у Vite, інакше сторінки відкриються, а скрипти — ні.

## 6. Чому оновлення сторінки дає 404

Найчастіше питання після першого розгортання. Натиснули посилання — працює; натиснули F5 — 404 від сервера.

Причина — у першому розділі: коли ви клацаєте, запиту немає, маршрутизатор усе робить у браузері. А F5 — це звичайний запит `GET /goods/7`, і сервер чесно шукає такий файл. Його немає: є один `index.html`.

Ліки: сервер на будь-яку невідому адресу віддає `index.html`, а вже він розбереться.

`server.mjs`

```js
import { createServer } from "node:http";

const files = { "/index.html": "<app>", "/app.js": "code" };
const respond = (fallback) => (request, response) => {
  const path = request.url === "/" ? "/index.html" : request.url;
  const wantsPage = request.headers.accept?.includes("text/html");
  const body = files[path] ?? (fallback && wantsPage ? files["/index.html"] : undefined);
  response.writeHead(body ? 200 : 404).end(body ?? "no such file");
};
for (const fallback of [false, true]) {
  const server = createServer(respond(fallback));
  await new Promise((done) => server.listen(0, done));
  const get = async (path, accept) => {
    const response = await fetch(`http://localhost:${server.address().port}${path}`, { headers: { accept } });
    return `${response.status} ${await response.text()}`;
  };
  console.log(fallback ? "with fallback:   " : "without fallback:", await get("/goods/7", "text/html"), "|", await get("/old.js", "*/*"));
  server.close();
}
```

```bash
node server.mjs
```

```text
without fallback: 404 no such file | 404 no such file
with fallback:    200 <app> | 404 no such file
```

Зверніть увагу на другу колонку. Найпростіше правило «усе невідоме → `index.html`» віддасть HTML і замість зниклого `old.js`, і браузер скаже загадкове `Unexpected token '<'`. Тому підміняти варто лише запити на **сторінки**. У nginx це `try_files $uri $uri/ /index.html` для сторінок і окремий блок для `/assets/`, де 404 лишається 404 ([[Nginx — зміст]]).

Є й зворотний бік: сервер тепер відповідає 200 на **будь-яку** адресу, навіть безглузду. Сторінку «не знайдено» малює застосунок, а пошуковик бачить «усе гаразд». Кому це важливо, тому потрібен рендер на сервері ([11-vue-ssr.md](../11-vue-ssr.md)).

## 7. Перший перехід — теж перехід

Маршрутизатор починає з особливого порожнього місця `START_LOCATION` і **асинхронно** переходить на адресу з рядка браузера. До того часу `RouterView` порожній, а `route.params` — без параметрів.

```js
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/goods/:id", component: { template: `<p>goods</p>` } }] });
console.log("start:", router.currentRoute.value === START_LOCATION, JSON.stringify(router.currentRoute.value.params));
const going = router.push("/goods/7");
console.log("right after push:", JSON.stringify(router.currentRoute.value.params));
await going;
console.log("after await:", JSON.stringify(router.currentRoute.value.params));
```

```text
start: true {}
right after push: {}
after await: {"id":"7"}
```

Звідси два правила. У тестах і на сервері: `await router.push(…)` або `await router.isReady()` **до** монтування. У застосунку: якщо кореневий компонент читає `route.params` одразу, він побачить порожнечу. Або чекайте `isReady()` перед `app.mount`, або будьте готові до проміжного стану.

## 8. Коли маршрутизатор не потрібен

Застосунок на одній сторінці — не єдиний спосіб. Порівняймо, хто вирішує, що показати:

| | Хто вирішує | Перехід | Ціна |
|---|---|---|---|
| Сайт із окремих сторінок | сервер | повне завантаження | стан у пам'яті гине, зате код простий |
| Застосунок на одній сторінці | браузер | миттєво, лише дані | перше завантаження, усі турботи цього курсу |
| Гібрид (Nuxt) | сервер уперше, далі браузер | перший — готовий HTML | два середовища для одного коду |

Блог, довідка, вітрина з кількох сторінок — перше: браузер уже вміє все, що ми тут відбудовуємо, — «назад», прокрутку, фокус, заголовок. Редактор, кабінет, карта, пошта — друге: стан великий, і губити його на кожному кліку дорого. Віджет на чужій сторінці маршрутизатора не повинен мати взагалі: адреса належить господареві сторінки, і двоє господарів одного рядка битимуться.

Корисно тримати в голові перелік того, що браузер робив сам, а тепер робите ви:

- змінити адресу й історію — зробить маршрутизатор;
- повернути прокрутку — зробить, якщо попросити ([08-lazy-scroll-focus.md](08-lazy-scroll-focus.md));
- змінити заголовок вкладки — **ви**;
- перевести фокус і сповістити читача екрана — **ви**;
- показати, що завантаження триває, — **ви** ([04-navigation-pipeline.md](04-navigation-pipeline.md));
- звільнити пам'ять попередньої сторінки — **ви**: таймери, підписки, з'єднання. Витік, який раніше лікувався кожним кліком, тепер накопичується весь день.

Останній пункт недооцінюють найчастіше: вкладку з таким застосунком не закривають тижнями.

## Ключовий приклад: вкладка, що переживає оновлення

Сторінка товару має вкладки «опис» і «відгуки». Де тримати, яка відкрита?

**Спосіб 1 — `ref` у компоненті.** Найкоротше. Оновили сторінку — знову «опис»; посилання на відгуки не надіслати.

**Спосіб 2 — `sessionStorage`.** Оновлення переживе. Посилання — ні, і дві вкладки браузера почнуть плутатися.

**Спосіб 3 — адреса.** Працює все, зокрема «назад».

```js
const tab = ref("about");
const Local = { setup: () => ({ tab: ref("about") }), template: `<button @click="tab = 'reviews'">reviews</button><p>{{ tab }}</p>` };
const InAddress = {
  setup: () => ({ route: useRoute() }),
  template: `<RouterLink :to="{ query: { tab: 'reviews' } }">reviews</RouterLink><p>{{ route.query.tab ?? "about" }}</p>`,
};
for (const [name, component] of Object.entries({ Local, InAddress })) {
  let address = "/";
  const open = async () => {
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component }] });
    await router.push(address);
    await mount({ template: `<RouterView />` }, {}, { plugins: [router] });
    return router;
  };
  const router = await open();
  await click("reviews");
  await sleep(5);
  const shown = $("p").textContent;
  address = router.currentRoute.value.fullPath;
  await open();
  console.log(name.padEnd(9), shown, "→ reload →", $("p").textContent, "|", address);
}
```

```text
Local     reviews → reload → about | /
InAddress reviews → reload → reviews | /?tab=reviews
```

**Урок:** спитайте про кожен стан: «якщо людина скопіює адресу, чи має він скопіюватися разом із нею?». Так — місце йому в адресі.

## Кілька способів зрозуміти

- **Функція.** Екран — результат обчислення над адресою. Маршрутизатор — таблиця цієї функції.
- **Зміст книжки.** Розділ на сторінці 40 знайде кожен, хоч би з якого боку він розгорнув книгу. Змінна `page` — це закладка, яку тримаєте лише ви.
- **Дві сцени, один сценарій.** Сервер теж мав маршрути: адреса → файл. Тепер той самий вибір робить браузер, а сервер лише вручає сценарій.

## Передбачте

1. `location.href = "/cart"` замість `router.push("/cart")`.

*Міркування:* повне перезавантаження: увесь стан у пам'яті зникне, скрипти завантажаться знову.

2. `history.pushState(null, "", "/cart")` повз маршрутизатор.

*Міркування:* адреса зміниться, екран — ні: `popstate` не прийде, `currentRoute` старий.

3. Натиснули `RouterLink` із затиснутим Ctrl.

*Міркування:* нова вкладка: `RouterLink` перехоплює лише звичайний лівий клік.

4. `createWebHistory()`, файл відкрито з диска (`file://`).

*Міркування:* адреси на кшталт `/goods/7` означатимуть файли на диску. Для такого — історія з `#`.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `<a href="/cart">` | повне перезавантаження | `RouterLink` |
| `<div @click="push">` | не посилання: ні вкладки, ні клавіатури | `RouterLink` |
| Сервер без запасного `index.html` | 404 після F5 | `try_files` |
| `index.html` і на зниклі скрипти | `Unexpected token '<'` | лише для сторінок |
| Читати `params` до `isReady` | порожньо | `await router.isReady()` |

## Шпаргалка

- Екран = функція(адреса).
- `useRoute` — де; `useRouter` — куди.
- Web — звичайна, Hash — без сервера, Memory — тести й SSR.
- Перший перехід асинхронний.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чому `/#/cart` працює без налаштування сервера?

**2.** На що приходить `popstate`, а на що ні?

**3.** Що виведе?

```js
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: {} }, { path: "/a", component: {} }] });
await router.push("/");
await router.push("/a");
router.back();
console.log(router.currentRoute.value.path);
await sleep(10);
console.log(router.currentRoute.value.path);
```

### Рівень 2. Розуміння

**4.** Навіщо `RouterLink` має `href`, якщо клік однаково перехоплено?

**5.** Сайт у теці `/shop/`. Сторінки відкриваються, але скрипти дають 404. Де шукати?

**6.** Чому для тестів не беруть `createWebHistory`?

### Рівень 3. Застосування

**7.** Додайте до маршрутизатора з §3 `replace` і заголовок сторінки.

```js
const routes = { "/": "Home", "/cart": "Cart" };
const path = ref("/");
const move = (method) => (to) => {
  history[method](null, "", to);
  path.value = to;
};
const push = move("pushState");
const replace = move("replaceState");
watch(path, (to) => (document.title = routes[to] ?? "Not found"), { immediate: true, flush: "sync" });
push("/");
const length = history.length;
replace("/cart");
console.log(document.title, history.length - length);
push("/x");
console.log(document.title, history.length - length);
```

**8.** Які з цих станів класти в адресу: відкрите меню, сторінка списку, текст чернетки, вибраний товар, темна тема?

### Відповіді

1. Частину після `#` браузер серверу не надсилає: для нього це завжди запит на `/`.

2. На «назад», «вперед» і `history.go()`. На `pushState` і `replaceState` — ні.

3. Вивід:

   ```text
   /a
   /
   ```

   `back()` не повертає проміс і лише просить історію; перехід завершиться згодом.

4. Нова вкладка, копіювання адреси, підказка внизу вікна, клавіатура, читач екрана, роботи. Усе це читає `href`, а не ваш обробник.

5. `createWebHistory("/shop/")` задано, а `base: "/shop/"` у Vite — ні (чи навпаки). Перше — про адреси сторінок, друге — про адреси файлів.

6. Адреса одна на все вікно: тести псували б її один одному. Історія в пам'яті в кожного своя.

7. Вивід:

   ```text
   Cart 0
   Not found 1
   ```

   `replace` запису не додав. Заголовок — ще одна функція від адреси, тому природно живе у `watch`.

8. Сторінка списку й вибраний товар — так: їх копіюють. Меню — ні, воно миттєве. Чернетка — ні: приватна й довга, її місце в сховищі браузера. Тема — налаштування людини, а не місце.
