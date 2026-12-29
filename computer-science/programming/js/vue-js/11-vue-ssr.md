# Vue на сервері: HTML і гідратація

Сторінка, намальована на сервері, показує вміст до того, як прийде JavaScript. Потім Vue має її **оживити**: пройти готовою розміткою й почепити обробники. Умова одна — розмітка мусить збігтися.

Пов'язані нотатки: [10-server.md](../react-js/10-server.md), [10-lifecycle-extra.md](composition/10-lifecycle-extra.md), [18-async-setup.md](composition/18-async-setup.md).

## 1. Рядок

**Page.vue**

```vue
<script setup>
const { name } = defineProps(["name"]);
const n = ref(1);
onMounted(() => console.log("never on the server"));
</script>

<template>
  <h1>Hi, {{ name }}</h1>
  <button @click="n++">{{ n }}</button>
</template>
```

```js
const app = createSSRApp(Page, { name: "<Ann>" });
console.log(await renderToString(app));
```

```text
<!--[--><h1>Hi, &lt;Ann&gt;</h1><button>1</button><!--]-->
```

`<!--[-->` позначає кілька кореневих вузлів. Обробника немає, текст екрановано, `onMounted` мовчить.

## 2. Оживлення

```js
const Counter = {
  setup() {
    const n = ref(0);
    return () => h("button", { onClick: () => n.value++ }, n.value);
  },
};
const host = document.body.appendChild(document.createElement("div"));
host.innerHTML = await renderToString(createSSRApp(Counter));
const button = host.querySelector("button");
button.click();
console.log("before:", button.textContent);
createSSRApp(Counter).mount(host);
button.click();
await nextTick();
console.log("after: ", button.textContent, "| same node:", button === host.querySelector("button"));
```

```text
before: 0
after:  1 | same node: true
```

`createSSRApp` замість `createApp`: він не малює наново, а привласнює.

## 3. Розбіжність

```js
const place = { server: true };
const hydrate = async (name, App) => {
  const host = document.body.appendChild(document.createElement("div"));
  place.server = true;
  host.innerHTML = await renderToString(createSSRApp(App));
  place.server = false;
  const first = host.textContent;
  createSSRApp(App).mount(host);
  await nextTick();
  console.log(name, first, "→", host.textContent);
};
await hydrate("broken:", { render: () => h("p", place.server ? "server" : "browser") });
await hydrate("fixed: ", {
  setup() {
    const where = ref("server");
    onMounted(() => (where.value = "browser"));
    return () => h("p", where.value);
  },
});
```

```text
warning: [Vue warn]: Hydration text content mismatch on <p> 
error: Hydration completed but contains mismatches.
broken: server → browser
fixed:  server → browser
```

Vue латає сторінку й попереджає в розробці. Винуватці: час, випадкове, часовий пояс, `window` у рендері, хибна вкладеність тегів. Ліки: [`useId`](composition/16-slots-attrs-id.md), показ після `onMounted`; коли різниця бажана — `data-allow-mismatch="text"` на вузлі.

## 4. Один застосунок на запит

У браузері відвідувач один. На сервері — тисячі в одній пам'яті.

```js
import { createSSRApp } from "vue";
import { createPinia } from "pinia";
import App from "./App.vue";
import { makeRouter } from "./router.js";

export const makeApp = () => {
  const app = createSSRApp(App);
  const pinia = createPinia();
  const router = makeRouter();
  app.use(pinia).use(router);
  return { app, pinia, router };
};
```

**Функція, що створює**, а не готовий екземпляр. Будь-який `ref` угорі модуля — спільний для всіх: чужий кошик, чуже ім'я.

## 5. Дані

Сервер завантажив — браузер не повинен вантажити вдруге. Стан передають разом зі сторінкою:

```js
let requests = 0;
const useGoods = defineStore("goods", () => {
  const name = ref(null);
  const load = async () => {
    requests++;
    await sleep(5);
    name.value = "tea";
  };
  return { name, load };
});
const App = {
  setup() {
    const goods = useGoods();
    onServerPrefetch(() => goods.load());
    onMounted(() => goods.name ?? goods.load());
    return () => h("p", goods.name ?? "loading");
  },
};
const serverPinia = createPinia();
const body = await renderToString(createSSRApp(App).use(serverPinia));
const state = JSON.stringify(serverPinia.state.value).replaceAll("<", "\\u003c");
console.log(body, state);

const host = document.body.appendChild(document.createElement("div"));
host.innerHTML = body;
const pinia = createPinia();
pinia.state.value = JSON.parse(state);
createSSRApp(App).use(pinia).mount(host);
await sleep(10);
console.log(host.innerHTML, "| requests:", requests);
```

```text
<p>tea</p> {"goods":{"name":"tea"}}
<p>tea</p> | requests: 1
```

Заміна `<` обов'язкова: рядок `</script>` у даних інакше закрив би тег і став кодом.

## 6. Потік

`renderToWebStream` віддає HTML частинами. Та Vue надсилає його **за порядком**: повільний блок затримує все після себе. React уміє дослати пізніше на місце заглушки; у Vue повільне краще завантажити вже в браузері.

## 7. Ліниве оживлення

Асинхронний компонент може чекати слушної миті, лишаючись видимим:

```js
let alive = 0;
const Button = {
  setup() {
    const n = ref(0);
    onMounted(() => alive++);
    return () => h("button", { onClick: () => n.value++ }, n.value);
  },
};
const Comments = defineAsyncComponent({
  loader: async () => Button,
  hydrate: hydrateOnInteraction("click"),
});
const App = { render: () => h("div", [h(Comments)]) };
const host = document.body.appendChild(document.createElement("div"));
host.innerHTML = await renderToString(createSSRApp(App));
createSSRApp(App).mount(host);
await sleep(20);
const quiet = alive;
host.querySelector("button").click();
await sleep(30);
console.log("alive:", quiet, "→", alive, "| text:", host.textContent);
```

```text
alive: 0 → 1 | text: 1
```

Є ще `hydrateOnVisible`, `hydrateOnIdle`, `hydrateOnMediaQuery`. Менше роботи на старті — швидший відгук.

## 8. Nuxt

Каркас, що бере все це на себе:

| Потреба | Nuxt |
|---|---|
| маршрути | файли в `pages/` |
| дані без подвійного запиту | `useFetch`, `useAsyncData` |
| спільний стан на запит | `useState` |
| сервер | `server/api/` |
| стратегія на сторінку | `routeRules`: SSR, статично, кеш, лише браузер |
| лише в браузері | `<ClientOnly>` |

Пишіть SSR вручну, лише щоб зрозуміти або вбудувати в наявний сервер.

Кому він узагалі потрібен: публічні сторінки, пошук, швидке перше відкриття. Кабінетові за входом — ні.

## Кілька способів зрозуміти

**1. Меблі, зібрані на фабриці.** Привезли готову шафу, лишилося почепити дверцята. Якщо креслення інше — розбирають і складають удома.

**2. Двоє рахують те саме.** Сервер і браузер незалежно виконують ту саму функцію. Однакові вхідні дані — однакова відповідь.

### Ключовий приклад: тема з налаштувань браузера — трьома способами

```js
localStorage.setItem("theme", "dark");
const onServer = { value: true };
const read = () => (onServer.value ? "light" : localStorage.getItem("theme"));
const warnings = [];
console.warn = (message) => warnings.push(String(message));
const check = async (name, App, before = () => {}) => {
  warnings.length = 0;
  const host = document.body.appendChild(document.createElement("div"));
  onServer.value = true;
  host.innerHTML = await renderToString(createSSRApp(App));
  onServer.value = false;
  before();
  const app = createSSRApp(App);
  app.mount(host);
  await nextTick();
  console.log(name.padEnd(8), host.textContent, "| mismatch:", warnings.length > 0);
};
await check("direct", { render: () => h("p", read()) });
await check("mounted", {
  setup() {
    const theme = ref("light");
    onMounted(() => (theme.value = read()));
    return () => h("p", theme.value);
  },
});
await check(
  "css",
  { render: () => h("p", { class: "themed" }, "same for all") },
  () => (document.documentElement.dataset.theme = read()),
);
console.log("html:", document.documentElement.dataset.theme);
```

```text
error: Hydration completed but contains mismatches.
direct   dark | mismatch: true
mounted  dark | mismatch: false
css      same for all | mismatch: false
html: dark
```

- **Прямо** — розбіжність.
- **Після появи** ✓ — правильно, але людина побачить спалах світлої теми.
- **Атрибут на `<html>` і CSS** ✓ — крихітний скрипт у `<head>` ставить його до першого малювання: ні розбіжності, ні спалаху.

**Урок:** сервер не знає браузера. Найкраща розмітка — та, що **від нього не залежить**; решту вирішує CSS.

### Передбачте

1. `window.innerWidth` у `setup`. 2. `watch` на сервері. 3. `const cart = ref([])` угорі модуля.

*Міркування:* 1 — помилка на сервері. 2 — не спрацює: рендер один, змін ніхто не чекає. 3 — спільний для всіх відвідувачів.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| `createApp` замість `createSSRApp` | сторінку перемальовано | `createSSRApp` |
| стан у модулі | витік між людьми | фабрика, Pinia |
| таймер у `setup` | не зупиниться на сервері | `onMounted` |
| `JSON.stringify` просто в `<script>` | XSS | екранувати `<` |
| запит і там, і там | подвійна робота | передати стан |

## Шпаргалка

```text
сервер:  renderToString(createSSRApp(App).use(…))   — нове на кожен запит
браузер: createSSRApp(App).mount("#app")            — той самий HTML
на сервері: setup, onServerPrefetch;  немає: onMounted, window
стан: JSON з екранованим < → pinia.state.value
звичайний шлях — Nuxt
```

## Задачі для закріплення

### Рівень 1

**1.** Що у HTML?

```js
const A = {
  setup() {
    const n = ref(1);
    onMounted(() => (n.value = 2));
    return () => h("p", n.value);
  },
};
console.log(await renderToString(createSSRApp(A)));
```

**2.** Чи зачекає сервер на `await` у `setup`?

```js
const A = {
  async setup() {
    await sleep(5);
    return () => h("p", "ready");
  },
};
console.log(await renderToString(createSSRApp(A)));
```

**3.** `v-if` за `false`.

```js
const A = { render: compile(`<div><p v-if="false" /></div>`) };
console.log(await renderToString(createSSRApp(A)));
```

**4.** Екрануйте стан.

```js
const s = JSON.stringify({ n: "</script><b>" }).replaceAll("<", "\\u003c");
console.log(s, JSON.parse(s).n);
```

### Рівень 2

**5.** Компонент лише для браузера.

```js
const Only = {
  setup(_, { slots }) {
    const on = ref(false);
    onMounted(() => (on.value = true));
    return () => (on.value ? slots.default() : slots.fallback?.());
  },
};
const A = { render: () => h("div", h(Only, null, { default: () => "map", fallback: () => "…" })) };
const s = await renderToString(createSSRApp(A));
await mount(A);
console.log(s, text());
```

**6.** Передайте з компонента заголовок сторінки серверові.

```js
const A = {
  setup() {
    const c = useSSRContext();
    c.title = "Tea";
    return () => "";
  },
};
const c = {};
await renderToString(createSSRApp(A), c);
console.log(`<title>${c.title}</title>`);
```

**7.** Чому сервер поволі з'їдає пам'ять?

### Рівень 3

**8.** Блог, магазин, адмінка. Яка стратегія кожному?

**9.** Сторінка «видима, але мертва» дві секунди. Що робити?

### Відповіді

1. `<p>1</p>`

2. `<p>ready</p>`

   Так: на сервері асинхронний `setup` чекають і без `<Suspense>`.

3. `<div><!--v-if--></div>`

4. `{"n":"\u003c/script>\u003cb>"} </script><b>`

5. `<div><!--[-->…<!--]--></div> map`

6. `<title>Tea</title>`

7. `setInterval`, підписка чи `watch` поза компонентом у коді, що виконується на кожен запит: `onUnmounted` на сервері не викликається.

8. Блог — статично під час збірки. Магазин — SSR або статично з оновленням, кошик у браузері. Адмінка — лише браузер.

9. Менше коду: ліниве оживлення блоків нижче екрана, поділ за сторінками, важке — на вимогу. Острівні каркаси (Astro) оживляють лише позначене.
