# Власний маршрутизатор

Найнадійніший спосіб перестати боятися бібліотеки — написати її. Не заради вжитку: за дві сотні рядків з'ясовується, чому маршрути рахують бали, звідки беруться `cancelled`, як вкладений `RouterView` знає свою глибину і чому «назад» — найважча кнопка. Будуємо знизу вгору, кожен шар перевіряємо окремо.

Пов'язані нотатки: [01-vue-router-idea.md](01-vue-router-idea.md), [02-route-matching.md](02-route-matching.md), [04-navigation-pipeline.md](04-navigation-pipeline.md), [15-provide-inject.md](../composition/15-provide-inject.md), [[Vue Router — зміст]].

---

## 1. Шлях → регулярний вираз

Шаблон розрізаємо за `/`. Кожен шматок дає частину виразу й бал.

`matcher.js`

```js
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const compile = (path) => {
  const keys = [];
  const scores = [];
  const source = path.split("/").filter(Boolean).map((segment) => {
    const found = /^:(\w+)(?:\((.+)\))?([?*])?$/.exec(segment);
    if (!found) {
      scores.push(4);
      return `/${escape(segment)}`;
    }
    const [, name, pattern, mark] = found;
    keys.push({ name, many: mark === "*" });
    scores.push(mark === "*" ? 0 : mark === "?" ? 1 : pattern ? 3 : 2);
    if (mark === "*") return `(?:/(${pattern ?? "[^/]+"}(?:/${pattern ?? "[^/]+"})*))?`;
    return mark === "?" ? `(?:/(${pattern ?? "[^/]+"}))?` : `/(${pattern ?? "[^/]+"})`;
  }).join("");
  return { re: new RegExp(`^${source || ""}/?$`, "i"), keys, scores };
};

const compare = (a, b) => {
  for (let i = 0; i < Math.max(a.scores.length, b.scores.length); i++) {
    const difference = (b.scores[i] ?? 1.5) - (a.scores[i] ?? 1.5);
    if (difference) return difference;
  }
  return 0;
};

export const createMatcher = (routes) => {
  const flat = [];
  const visit = (route, parent) => {
    const path = route.path.startsWith("/") || !parent ? route.path : `${parent.path.replace(/\/$/, "")}/${route.path}`;
    const record = { ...route, path, parent, leaveGuards: new Set(), ...compile(path) };
    for (const child of route.children ?? []) visit(child, record);
    flat.push(record);
  };
  routes.forEach((route) => visit(route));
  flat.sort(compare);
  const byName = new Map(flat.filter(({ name }) => name).map((record) => [name(record), record]));

  const describe = (record, path, params) => {
    const matched = [];
    for (let current = record; current; current = current.parent) matched.unshift(current);
    return { path, params, name: record?.name, matched, meta: Object.assign({}, ...matched.map(({ meta }) => meta)) };
  };
  return {
    flat,
    match(path) {
      for (const record of flat) {
        const found = record.re.exec(path);
        if (!found) continue;
        const params = {};
        record.keys.forEach(({ name, many }, i) => {
          const raw = found[i + 1];
          if (raw !== undefined) params[name] = many ? raw.split("/").map(decodeURIComponent) : decodeURIComponent(raw);
        });
        return describe(record, path, params);
      }
      return describe(undefined, path, {});
    },
    build(target, params = {}) {
      const record = byName.get(target);
      if (!record) throw new Error(`No route named "${target}"`);
      const path = record.path.split("/").filter(Boolean).flatMap((segment) => {
        const [, key, , mark] = /^:(\w+)(?:\((.+)\))?([?*])?$/.exec(segment) ?? [];
        if (!key) return segment;
        if (params[key] == null && !mark) throw new Error(`Missing param "${key}"`);
        return [params[key] ?? []].flat().map(encodeURIComponent);
      });
      return `/${path.join("/")}`;
    },
  };
};

const name = (record) => record.name;
```

```js
import { createMatcher } from "./matcher.js";
const matcher = createMatcher([
  { path: "/:rest(.*)*", name: "none" },
  { path: "/users/:id", name: "user" },
  { path: "/users/new", name: "new" },
  { path: "/users/:id(\\d+)", name: "number" },
  { path: "/shop", name: "shop", children: [{ path: "", name: "list" }, { path: "goods/:id", name: "goods", meta: { title: "Goods" } }] },
]);
console.log(matcher.flat.map(({ name }) => name));
for (const path of ["/users/new", "/users/7", "/users/ann", "/shop", "/shop/goods/a%20b", "/x/y"]) {
  const { name, params, matched } = matcher.match(path);
  console.log(path.padEnd(18), name.padEnd(7), JSON.stringify(params), matched.length);
}
console.log(matcher.build("goods", { id: "a b" }));
```

```text
["goods", "new", "number", "user", "list", "shop", "none"]
/users/new         new     {} 1
/users/7           number  {"id":"7"} 1
/users/ann         user    {"id":"ann"} 1
/shop              list    {} 2
/shop/goods/a%20b  goods   {"id":"a b"} 2
/x/y               none    {"rest":["x","y"]} 1
/shop/goods/a%20b
```

Розгляньмо рішення, які довелося прийняти.

- **Дітей додаємо раніше за батька.** У `/shop` і порожньої дитини однакові бали; сортування стійке, тож перемагає перша додана — дитина. Це й робить «порожню дитину» сторінкою за замовчуванням.
- **1.5 замість відсутнього шматка.** `/users` має бути вищим за `/users/:id?` (1), але нижчим за `/users/:id` (2): довший точніший, доки довжина не з необов'язкових частин.
- **Пласке дерево.** Вкладеність лишилася лише в посиланні `parent`. Пошук — простий перебір, ланцюг відновлюємо в кінці.
- **Розкодовуємо після пошуку.** Навпаки — і `a%2Fb` розпалося б на два шматки.

Перебір лінійний: сто маршрутів — сто виразів. Для таблиць людського розміру це мікросекунди; сервери з тисячами маршрутів беруть префіксне дерево.

## 2. Історія

Маршрутизаторові байдуже, звідки адреса, тож сховаємо браузер за п'ятьма методами. Пам'ять — масив і вказівник:

`history.js`

```js
export const createMemory = () => {
  const entries = ["/"];
  const listeners = new Set();
  let index = 0;
  return {
    get location() {
      return entries[index];
    },
    push: (to) => entries.splice(++index, Infinity, to),
    replace: (to) => (entries[index] = to),
    go(delta, { silent = false } = {}) {
      const next = Math.min(entries.length - 1, Math.max(0, index + delta));
      const moved = next - index;
      index = next;
      if (moved && !silent) listeners.forEach((listener) => listener(entries[index], moved));
    },
    listen: (listener) => (listeners.add(listener), () => listeners.delete(listener)),
  };
};

export const createWeb = () => {
  const listeners = new Set();
  const current = () => location.pathname + location.search + location.hash;
  let position = history.state?.position ?? 0;
  let silent = false;
  history.replaceState({ ...history.state, position }, "");
  addEventListener("popstate", ({ state }) => {
    const moved = (state?.position ?? 0) - position;
    position += moved;
    if (silent) return void (silent = false);
    listeners.forEach((listener) => listener(current(), moved));
  });
  return {
    get location() {
      return current();
    },
    push: (to) => history.pushState({ position: ++position }, "", to),
    replace: (to) => history.replaceState({ position }, "", to),
    go(delta, options = {}) {
      silent = options.silent ?? false;
      history.go(delta);
    },
    listen: (listener) => (listeners.add(listener), () => listeners.delete(listener)),
  };
};
```

`push` у пам'яті відрізає все попереду: так само робить браузер, коли після «назад» ви клацаєте нове посилання.

Найцікавіше — `position`. Подія `popstate` каже «щось змінилося», але не каже, **на скільки** й у який бік. Без цього не можна скасувати «назад»: невідомо, як повернути. Тому кожен запис нумеруємо в `history.state`. Vue Router робить так само — загляньте в `history.state` будь-якого застосунку.

## 3. Переходи

`router.js`

```js
import { h, inject, provide, reactive, shallowRef, computed, onScopeDispose } from "vue";
import { createMatcher } from "./matcher.js";

const routerKey = Symbol("router");
const routeKey = Symbol("route");
const depthKey = Symbol("depth");
const start = { path: "/", fullPath: "/", params: {}, query: {}, hash: "", matched: [], meta: {} };

export const createOwnRouter = ({ history, routes }) => {
  const matcher = createMatcher(routes);
  const current = shallowRef(start);
  const before = new Set();
  const after = new Set();
  let pending;

  const resolve = (to) => {
    const target = typeof to === "string" ? to : to.path ?? matcher.build(to.name, to.params);
    const url = new URL(target, `http://x${current.value.path}`);
    for (const [key, value] of Object.entries(to.query ?? {})) if (value !== undefined) url.searchParams.set(key, value);
    const fullPath = url.pathname + url.search + url.hash;
    return { ...matcher.match(url.pathname), query: Object.fromEntries(url.searchParams), hash: url.hash, fullPath };
  };

  const check = async (to, from) => {
    const leaving = from.matched.filter((record) => !to.matched.includes(record));
    const entering = to.matched.filter((record) => !from.matched.includes(record));
    const steps = [
      () => leaving.reverse().flatMap((record) => [...record.leaveGuards]),
      () => [...before],
      () => entering.flatMap((record) => record.beforeEnter ?? []),
      () => entering.filter((record) => typeof record.component === "function").map((record) => async () => {
        const module = await record.component();
        record.component = module.default ?? module;
      }),
    ];
    for (const step of steps) {
      for (const guard of step()) {
        const answer = await guard(to, from);
        if (pending !== to) return { type: "cancelled" };
        if (answer === false) return { type: "aborted" };
        if (answer && answer !== true) return { type: "redirect", to: answer };
      }
    }
  };

  const navigate = async (raw, commit, hops = 0) => {
    const to = resolve(raw);
    const from = current.value;
    pending = to;
    if (hops > 10) throw new Error("Redirect loop");
    if (from !== start && to.fullPath === from.fullPath) return { type: "duplicated" };
    const failure = await check(to, from);
    if (failure?.type === "redirect") return navigate(failure.to, (path) => history.replace(path), hops + 1);
    if (!failure) {
      commit(to.fullPath);
      current.value = to;
    }
    after.forEach((hook) => hook(to, from, failure));
    return failure;
  };

  const stop = history.listen(async (path, delta) => {
    const failure = await navigate(path, () => {});
    if (failure?.type === "aborted") history.go(-delta, { silent: true });
  });

  const router = {
    current,
    resolve,
    push: (to) => navigate(to, (path) => (current.value === start ? history.replace(path) : history.push(path))),
    replace: (to) => navigate(to, history.replace),
    back: () => history.go(-1),
    beforeEach: (guard) => (before.add(guard), () => before.delete(guard)),
    afterEach: (hook) => (after.add(hook), () => after.delete(hook)),
    stop,
    install(app) {
      app.provide(routerKey, router);
      app.provide(routeKey, reactive(Object.fromEntries(Object.keys(start).map((key) => [key, computed(() => current.value[key])]))));
      app.component("RouterView", OwnView);
      app.component("RouterLink", OwnLink);
      router.push(history.location);
    },
  };
  return router;
};

export const useOwnRouter = () => inject(routerKey);
export const useOwnRoute = () => inject(routeKey);

const recordKey = Symbol("record");

export const onLeave = (guard) => {
  const record = inject(recordKey).value;
  record.leaveGuards.add(guard);
  onScopeDispose(() => record.leaveGuards.delete(guard));
};

const OwnView = {
  setup() {
    const router = inject(routerKey);
    const depth = inject(depthKey, 0);
    const record = computed(() => router.current.value.matched[depth]);
    provide(depthKey, depth + 1);
    provide(recordKey, record);
    return () => record.value?.component && h(record.value.component, record.value.props ? router.current.value.params : {});
  },
};

const OwnLink = {
  props: { to: { required: true } },
  setup(props, { slots }) {
    const router = inject(routerKey);
    const target = computed(() => router.resolve(props.to));
    const active = computed(() => router.current.value.matched.includes(target.value.matched.at(-1)));
    const click = (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.button) return;
      event.preventDefault();
      router.push(props.to);
    };
    return () => h("a", { href: target.value.fullPath, class: { active: active.value }, onClick: click }, slots.default?.());
  },
};
```

Тепер усе разом:

```js
import { createMemory } from "./history.js";
import { createOwnRouter, useOwnRoute, onLeave } from "./router.js";
const user = ref(null);
const Account = { template: `<nav>menu</nav><RouterView />` };
const Goods = { props: ["id"], setup: () => ({ route: useOwnRoute() }), template: `<p>goods {{ id }} {{ route.query.tab }}</p>` };
const router = createOwnRouter({
  history: createMemory(),
  routes: [
    { path: "/", component: { template: `<p>home</p>` } },
    { path: "/login", name: "login", component: { template: `<p>login</p>` } },
    { path: "/goods/:id", name: "goods", component: async () => ({ default: Goods }), props: true },
    { path: "/account", component: Account, meta: { auth: true }, children: [{ path: "", component: { template: `<p>profile</p>` } }, { path: "orders", component: { template: `<p>orders</p>` } }] },
    { path: "/:rest(.*)*", component: { template: `<p>not found</p>` } },
  ],
});
router.beforeEach((to) => (to.meta.auth && !user.value ? { name: "login", query: { next: to.fullPath } } : undefined));
await mount({ template: `<RouterLink :to="{ name: 'goods', params: { id: 7 }, query: { tab: 'reviews' } }">tea</RouterLink><RouterView />` }, {}, { plugins: [router] });
const show = async (label) => (await sleep(5), console.log(label.padEnd(9), router.current.value.fullPath.padEnd(28), [...document.querySelectorAll("nav, p")].map((el) => el.textContent).join(" / ")));
await show("start");
await click("tea");
await show("link");
await router.push("/account/orders");
await show("guard");
user.value = "Ann";
await router.push(router.current.value.query.next);
await show("nested");
router.back();
await show("back");
await router.push("/x/y");
await show("unknown");
```

```text
start     /                            home
link      /goods/7?tab=reviews         goods 7 reviews
guard     /login?next=%2Faccount%2Forders login
nested    /account/orders              menu / orders
back      /login?next=%2Faccount%2Forders login
unknown   /x/y                         not found
```

## 4. Що виявилося важливим

**Глибина через `provide`.** `RouterView` не отримує жодного пропса, а знає своє місце. Кожен каже дітям «ви на один глибші». Ось і вся вкладеність.

**`pending !== to` після кожного кроку.** Один рядок дає весь захист від гонитви. Перевірте: повільний перехід, перебитий швидким, зупиниться на найближчому кроці.

```js
import { createMemory } from "./history.js";
import { createOwnRouter } from "./router.js";
const view = { template: "x" };
const router = createOwnRouter({ history: createMemory(), routes: [{ path: "/", component: view }, { path: "/slow", component: view, beforeEnter: () => sleep(20) }, { path: "/quick", component: view }, { path: "/no", component: view, beforeEnter: () => false }, { path: "/loop", component: view, beforeEnter: () => "/loop" }] });
await router.push("/");
const slow = router.push("/slow");
const quick = router.push("/quick");
console.log(await slow, await quick, router.current.value.path);
console.log(await router.push("/no"), await router.push("/quick"));
console.log(await router.push("/loop").catch((error) => error.message));
```

```text
{ type: "cancelled" } undefined /quick
{ type: "aborted" } { type: "duplicated" }
Redirect loop
```

**«Назад» скасовують рухом уперед.** Відмовив вартовий — історія вже рушила, і ми повертаємо її на `-delta`, попросивши слухача промовчати (`silent`), інакше почнеться новий перехід.

```js
import { createMemory } from "./history.js";
import { createOwnRouter, onLeave } from "./router.js";
const dirty = ref(true);
const Edit = { setup: () => (onLeave(() => !dirty.value), {}), template: "edit" };
const history = createMemory();
const router = createOwnRouter({ history, routes: [{ path: "/", component: { template: "home" } }, { path: "/edit", component: Edit }] });
await mount({ template: `<RouterView />` }, {}, { plugins: [router] });
await router.push("/edit");
await settle();
for (const value of [true, false]) {
  dirty.value = value;
  router.back();
  const during = history.location;
  await sleep(5);
  console.log(`unsaved: ${value}, address during check: ${during}, after: ${history.location}, screen: ${text()}`);
}
```

```text
unsaved: true, address during check: /, after: /edit, screen: edit
unsaved: false, address during check: /, after: /, screen: home
```

**`shallowRef` для маршруту.** Об'єкт переходу не міняють — його замінюють. Глибока реактивність обгорнула б записи таблиці, і `matched.includes(record)` порівнював би обгортки з оригіналами. Той самий вибір зроблено у Vue Router.

**`reactive` з `computed` для `useOwnRoute`.** Компонент тримає один сталий об'єкт, а кожне поле реактивне **окремо**: хто читає лише `params`, не перемалюється через зміну `hash`… якщо `params` справді той самий об'єкт. У нас він щоразу новий, у Vue Router теж — тому `watch(() => route.params.id)` стежить за **значенням**.

## 5. Чого бракує

| Наш | Vue Router |
|---|---|
| немає `beforeRouteUpdate`, `beforeResolve` | повний конвеєр |
| один компонент на запис | іменовані області |
| лінивий компонент — будь-яка функція | відрізняє функціональні компоненти |
| `redirect`, `alias`, `addRoute` | є |
| прокрутка, `state` | є |
| «назад» двічі поспіль під час перевірки | обережніше, але й там є тонкі місця |
| помилка вартового летить із `push` | `onError`, повернення історії |

## Ключовий приклад: де сортувати

Бали порівнюють за кожного пошуку чи раз?

**Спосіб 1 — шукати всі підхожі й вибирати найкращий.** Просто, але кожна адреса перевіряє всю таблицю.

**Спосіб 2 — відсортувати раз і брати перший.** Додавання дорожче, пошук спиняється на першому.

**Спосіб 3 — вставляти на місце двійковим пошуком.** Для маршрутів, що додаються на ходу. Так зроблено у Vue Router.

```js
import { createMatcher } from "./matcher.js";
const routes = Array.from({ length: 300 }, (_, i) => ({ path: `/section${i}/:id`, name: `s${i}` }));
const { flat, match } = createMatcher([...routes, { path: "/section5/new", name: "new" }]);
let checks = 0;
const counted = flat.map((record) => ({ name: record.name, scores: record.scores, test: (path) => (checks++, record.re.test(path)) }));
const run = (label, find) => ((checks = 0), console.log(label.padEnd(12), find("/section5/new"), checks));
const weight = ({ scores }) => scores.reduce((sum, score) => sum * 10 + score, 0);
run("best of all", (path) => counted.filter((record) => record.test(path)).sort((a, b) => weight(b) - weight(a))[0].name);
run("first match", (path) => counted.find((record) => record.test(path)).name);
console.log(match("/section5/new").name);
```

```text
best of all  new 301
first match  new 1
new
```

**Урок:** якщо порядок не залежить від запиту, обчисліть його наперед — правильність та сама, робота зникає.

## Кілька способів зрозуміти

- **Чотири шари.** Таблиця (чиста функція) → історія (межа з браузером) → переходи (час і відмови) → компоненти (вигляд). Кожен перевіряється без наступного.
- **Сховище з одним полем.** Забудьте про адреси: `current` — стан, `push` — дія, вартові — проміжний шар. Маршрутизатор — це маленька Pinia.
- **Рукостискання.** Кожен перехід просить дозволу в тих, кого зачіпає, і лише тоді пише в історію.

## Передбачте

1. Прибрати `pending !== to`.

*Міркування:* повільний перехід завершиться останнім і поверне людину туди, звідки вона вже пішла.

2. У `install` не викликати `push(history.location)`.

*Міркування:* `matched` порожній, екран білий до першого кліку.

3. Розкодувати адресу до пошуку.

*Міркування:* `/files/a%2Fb` стане двома шматками й не підійде під `:name`.

4. `flat.push(record)` перед дітьми.

*Міркування:* `/shop` збіжиться з батьком, і `RouterView` усередині буде порожній.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Не екранувати сталі шматки | `/a.b` підійде під `/axb` | `escape` |
| `ref` замість `shallowRef` | обгортки ≠ оригінали | `shallowRef` |
| Слухач не знято | два маршрутизатори на одну адресу | `stop()` |
| Не нумерувати записи | «назад» не скасувати | `position` у `state` |
| Записати адресу до вартових | блимає, складно повернути | після |

## Шпаргалка

- Шаблон → вираз + бали → сортування → перший збіг.
- `pending` — хто останній.
- `provide(depth + 1)` — вкладеність.
- `state.position` — напрям руху.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Навіщо в `history` окремий метод `replace`?

**2.** Чому `compile` ігнорує регістр (`"i"`)?

**3.** Що станеться з записами попереду після `push`?

### Рівень 2. Розуміння

**4.** Чому історію винесено в окремий об'єкт, а не викликано `history.pushState` у маршрутизаторі?

**5.** Як `RouterView` дізнається, що `matched` змінився?

**6.** Чому після відмови на «назад» потрібен `silent`?

### Рівень 3. Застосування

**7.** Додайте `redirect` у таблицю.

```js
import { createMemory } from "./history.js";
import { createOwnRouter } from "./router.js";
const withRedirects = (routes) => routes.map(({ redirect, ...route }) => (redirect ? { ...route, component: {}, beforeEnter: (to) => (typeof redirect === "function" ? redirect(to) : redirect) } : route));
const router = createOwnRouter({ history: createMemory(), routes: withRedirects([{ path: "/", component: {} }, { path: "/old/:id", redirect: (to) => `/new/${to.params.id}` }, { path: "/new/:id", component: {} }]) });
await router.push("/");
await router.push("/old/3");
console.log(router.current.value.fullPath);
```

**8.** Додайте `beforeResolve`, не змінюючи `createOwnRouter`.

**9.** Перевірте, що маршрутизатор працює й у справжньому браузері з `createWeb`.

```js
import { createWeb } from "./history.js";
import { createOwnRouter } from "./router.js";
const page = (name) => ({ template: `<p>${name}</p>` });
const allow = ref(true);
const router = createOwnRouter({ history: createWeb(), routes: [{ path: "/a", component: page("a") }, { path: "/b", component: page("b") }, { path: "/:rest(.*)*", component: page("other") }] });
router.beforeEach(() => allow.value);
await mount({ template: `<RouterView />` }, {}, { plugins: [router] });
await router.push("/a");
await router.push("/b");
history.back();
await sleep(50);
console.log(location.pathname, text());
allow.value = false;
history.forward();
await sleep(80);
console.log(location.pathname, text());
```

### Відповіді

1. Перенаправлення й перший перехід не повинні лишати зайвого запису, інакше «назад» знову перенаправить.

2. Як і Vue Router за замовчуванням: людям байдуже. Для точності — прапорець `sensitive`.

3. Зникнуть: `splice` відрізає хвіст, як і браузер.

4. Той самий маршрутизатор працює в тесті, на сервері й у браузері. Межа з середовищем — п'ять методів.

5. Читає `router.current.value` усередині `computed`: звичайна реактивність, жодних подій.

6. Повернення — теж рух історією, і слухач почав би новий перехід, а вартовий — нову відмову.

7. `/new/3` — перенаправлення — це вартовий, що завжди відсилає. Справжній маршрутизатор робить це до решти вартових.

8. Не вийде: крок «усе завантажено» всередині `check`, і ззовні його не видно. Потрібен п'ятий елемент у `steps`: `() => [...resolveGuards]`. Добрий знак: конвеєр — масив, і новий крок коштує рядок.

9. Вивід:

   ```text
   /a a
   /a a
   ```

   Відмова на «вперед» теж повертається — у протилежний бік: `delta` має знак.
