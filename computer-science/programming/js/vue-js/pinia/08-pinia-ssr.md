# Сховища на сервері

На сервері кожне слово «один» перевіряють двічі: одне сховище — на кого? Одна змінна модуля показала нам чужий кошик ще в першій нотатці. Pinia дає корінь на кожен запит, але помилитися можна й з нею: після `await`, у спільному клієнті запитів, у самому тексті сторінки. Пройдемо весь шлях стану: народився на сервері → став текстом → ожив у браузері.

Пов'язані нотатки: [01-pinia-idea.md](01-pinia-idea.md), [04-setup-stores.md](04-setup-stores.md), [11-vue-ssr.md](../11-vue-ssr.md), [11-vue-router-testing-and-server.md](../router/11-vue-router-testing-and-server.md), [[Безпека JavaScript — зміст]], [[Pinia — зміст]].

---

## 1. Шлях стану

```text
запит → новий застосунок + нова Pinia
      → сховища наповнюються даними
      → renderToString
      → JSON стану в сторінку
браузер → нова Pinia, state = той JSON → сховища підхоплюють → оживлення
```

Навіщо передавати стан, якщо HTML уже готовий? Бо браузер малює сторінку **ще раз** і порівнює. Без тих самих даних він намалює порожній кошик поверх повного — і повідомить про розбіжність.

`shop.js`

```js
import { createPinia, defineStore } from "pinia";
import { createSSRApp, h, onServerPrefetch, ref } from "vue";

export const createShop = (api) => {
  const useGoods = defineStore("goods", () => {
    const list = ref([]);
    const load = async () => {
      if (!list.value.length) list.value = await api.goods();
    };
    return { list, load };
  });
  const App = {
    setup() {
      const goods = useGoods();
      onServerPrefetch(goods.load);
      return () => h("p", goods.list.join(", ") || "empty");
    },
  };
  const pinia = createPinia();
  return { app: createSSRApp(App).use(pinia), pinia, useGoods };
};
```

`main.js`

```js
import { renderToString } from "vue/server-renderer";
import { createShop } from "./shop.js";

const calls = [];
const api = (who) => ({ goods: async () => (calls.push(who), ["tea", `for ${who}`]) });
const server = createShop(api("Ann"));
const html = await renderToString(server.app);
const state = JSON.stringify(server.pinia.state.value);
console.log(html, state);
for (const hydrate of [false, true]) {
  const browser = createShop(api("browser"));
  if (hydrate) browser.pinia.state.value = JSON.parse(state);
  console.log(hydrate ? "with state:   " : "without state:", browser.useGoods(browser.pinia).list);
}
console.log(calls);
```

```bash
node main.js
```

```text
<p>tea, for Ann</p> {"goods":{"list":["tea","for Ann"]}}
without state: []
with state:    [ 'tea', 'for Ann' ]
[ 'Ann' ]
```

`onServerPrefetch` каже рендеру: зачекай на цей проміс. Він не виконується в браузері; там дані вже приїхали, а якщо сторінку відкрито переходом — їх завантажить `onMounted` або маршрут. Умова `if (!list.value.length)` не дає просити двічі.

`pinia.state.value = …` присвоюють **до** першого виклику будь-якого сховища: саме під час створення воно шукає свою гілку.

## 2. Чий корінь активний

`useGoods()` без аргументу в `setup` знаходить корінь через `inject` — безпечно. Поза `setup` береться «активний останній», а на сервері останніх багато водночас:

`race.js`

```js
import { createPinia, defineStore, setActivePinia } from "pinia";
import { ref } from "vue";

const useUser = defineStore("user", () => ({ name: ref("") }));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const careless = async (name, ms) => {
  const pinia = createPinia();
  setActivePinia(pinia);
  useUser().name = name;
  await wait(ms);
  return `${name} sees ${useUser().name}`;
};
const careful = async (name, ms) => {
  const pinia = createPinia();
  useUser(pinia).name = name;
  await wait(ms);
  return `${name} sees ${useUser(pinia).name}`;
};
for (const handle of [careless, careful]) console.log(handle.name, await Promise.all([handle("Ann", 20), handle("Bob", 5)]));
```

```bash
node race.js
```

```text
careless [ 'Ann sees Bob', 'Bob sees Bob' ]
careful [ 'Ann sees Ann', 'Bob sees Bob' ]
```

Локально, одним запитом, обидва працюють. Помилка з'являється під навантаженням і показує **чужі дані** — найгірший вид вади. Правила:

- `useX()` — до першого `await`;
- поза компонентом — `useX(pinia)` явно;
- інші сховища беріть на початку опису, а не в дії після очікування.

Самі дії Pinia захищає частково: на старті дії вона робить активним свій корінь. Але після `await` усередині — вже ні.

## 3. Запити від імені людини

На сервері `fetch("/api/orders")` не має cookie відвідувача: браузера немає. Їх беруть із запиту й передають клієнтові, створеному **для цього запиту**:

`client.js`

```js
import { createPinia, defineStore } from "pinia";
import { createSSRApp, h, inject, onServerPrefetch, ref } from "vue";
import { renderToString } from "vue/server-renderer";

const orders = { a1: ["tea"], b2: ["cup", "pot"] };
const backend = async (path, { cookie }) => orders[cookie.replace("session=", "")] ?? [];
const createApi = ({ cookie }) => ({ orders: () => backend("/orders", { cookie }) });
const useOrders = defineStore("orders", () => {
  const api = inject("api");
  const list = ref([]);
  return { list, load: async () => (list.value = await api.orders()) };
});
const App = { setup: () => { const store = useOrders(); onServerPrefetch(store.load); return () => h("p", store.list.join()); } };
const handle = (request) => renderToString(createSSRApp(App).provide("api", createApi(request)).use(createPinia()));
console.log(await Promise.all([handle({ cookie: "session=a1" }), handle({ cookie: "session=b2" })]));
```

```bash
node client.js
```

```text
[ '<p>tea</p>', '<p>cup,pot</p>' ]
```

Спільний клієнт із «поточним» cookie у змінній — та сама гонитва, що в §2.

Пересилаючи cookie, пильнуйте, **куди**: лише власному серверові. Клієнт, який додає їх до кожної адреси, віддасть сесію першому ж сторонньому API.

## 4. Стан стає текстом

Стан вкладають у сторінку всередину `<script>`. `JSON.stringify` для цього **не досить**: назва товару може містити `</script>`.

`escape.js`

```js
const state = { goods: [{ name: "</script><script>alert(1)</script>" }], at: new Date(0), seen: new Set([1]), none: undefined };
const naive = `<script>window.__STATE__=${JSON.stringify(state)}</script>`;
const safe = (value) => JSON.stringify(value).replace(/[<\u2028\u2029]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`);
const scripts = (html) => html.match(/<script>.*?<\/script>/g);
console.log("naive scripts:", scripts(naive).length);
const page = `<script>window.__STATE__=${safe(state)}</script>`;
console.log("safe scripts: ", scripts(page).length);
const back = JSON.parse(safe(state));
console.log(back.goods[0].name === state.goods[0].name, typeof back.at, back.seen, "none" in back);
```

```bash
node escape.js
```

```text
naive scripts: 2
safe scripts:  1
true string {} false
```

Браузер закриває скрипт на першому `</script>`, не зважаючи на лапки, — і решта рядка виконується. Це вставлення чужого коду через назву товару. Заміна `<` на `\u003c` безпечна: після розбору рядок той самий.

Другий рядок виводу — про втрати: дата стала рядком, `Set` — порожнім об'єктом, `undefined` зник. Або тримайте в стані просте, або беріть серіалізатор, який знає ці типи (`devalue`; Nuxt робить це за вас).

Третє: **усе, що в `pinia.state`, побачить кожен, хто відкриє код сторінки**. Службові поля, собівартість, чужа пошта в замовленні — усе. Кладіть у сховище лише те, що показуєте.

## 5. Чого сервер не знає

Тема з `localStorage`, ширина вікна, час на годиннику людини. Сервер намалює світлу, браузер — темну: розбіжність. Сховище підхопить серверне «light» і затре збережене «dark». Для таких полів — `skipHydrate`:

```js
localStorage.setItem("theme", "dark");
const useStorage = (key, initial) => ref(typeof localStorage === "undefined" ? initial : localStorage.getItem(key) ?? initial);
const open = (setup) => {
  const pinia = createPinia();
  pinia.state.value = { settings: { theme: "light", city: "Kyiv" } };
  return defineStore("settings", setup)(pinia);
};
const plain = open(() => ({ theme: useStorage("theme", "light"), city: ref("") }));
const skipped = open(() => ({ theme: skipHydrate(useStorage("theme", "light")), city: ref("") }));
console.log(plain.theme, plain.city, "|", skipped.theme, skipped.city);
```

```text
light Kyiv | dark Kyiv
```

Значення правильне, але HTML із сервера однаково світлий. Без блимання можна двома шляхами: тема в cookie (сервер знатиме) або застосувати її після `onMounted` — тоді перше малювання збігається з серверним, а зміна приходить другим.

У стилі об'єкта є `hydrate(state, initialState)`: там вирішують, що взяти з приїжджого.

## 6. Чого не робити на сервері

- **`setInterval`, `addEventListener`, підписки** в описі сховища: компонентів не знищують, `onUnmounted` на сервері не буває, і таймер кожного запиту житиме вічно. Тримайте за `typeof window !== "undefined"` або починайте з дії, яку кличе `onMounted`.
- **Кеш у змінній модуля** — лише для **однакового для всіх** (довідник міст), із терміном. Усе особисте — у корені запиту.
- **Сховище, що пам'ятає помилку.** `error` поїде в браузер; об'єкт `Error` стане `{}`. Кладіть код і текст.

`leak.js`

```js
import { createPinia, defineStore } from "pinia";
import { createSSRApp, h, ref } from "vue";
import { renderToString } from "vue/server-renderer";

let running = 0;
const start = () => {
  running++;
  const timer = setInterval(() => {}, 1000);
  timer.unref();
};
const leaky = defineStore("leaky", () => (start(), { n: ref(0) }));
const guarded = defineStore("guarded", () => {
  if (typeof window !== "undefined") start();
  return { n: ref(0) };
});
for (const use of [leaky, guarded]) {
  running = 0;
  for (let i = 0; i < 100; i++) await renderToString(createSSRApp({ setup: () => (use(), () => h("p")) }).use(createPinia()));
  console.log(use.$id, running);
}
```

```bash
node leak.js
```

```text
leaky 100
guarded 0
```

## 7. Nuxt

У Nuxt усе з цієї нотатки зроблено: корінь на запит, передача стану, безпечна серіалізація. Лишається те, чого не зробить ніхто за вас: не тримати особистого в модулі, не кликати `useX()` після `await`, не класти в стан зайвого. Запити там роблять `useFetch` — він і дедуплікує, і передає результат; сховище — для власного стану.

## Ключовий приклад: лічильник відвідувачів

«Ви 1-й відвідувач сесії» — число в сховищі збільшує `setup`.

**Спосіб 1 — `n++` в `setup`.** Сервер: 1. Браузер підхопив 1 і збільшив до 2. Розбіжність.

**Спосіб 2 — лише в `onMounted`.** Сервер: 0, браузер: 0 → 1 після оживлення. Збіглося, число з'явиться на мить пізніше.

**Спосіб 3 — лише на сервері (`onServerPrefetch`).** Сервер: 1, браузер підхопив 1. Збіглося одразу.

`counter.js`

```js
import { createPinia, defineStore } from "pinia";
import { createSSRApp, h, onServerPrefetch, ref } from "vue";
import { renderToString } from "vue/server-renderer";

const useVisits = defineStore("visits", () => {
  const n = ref(0);
  return { n, add: () => n.value++ };
});
const ways = {
  setup: (store) => store.add(),
  prefetch: (store) => onServerPrefetch(() => void store.add()),
};
for (const [name, run] of Object.entries(ways)) {
  const render = async (state) => {
    const pinia = createPinia();
    if (state) pinia.state.value = JSON.parse(state);
    const app = createSSRApp({ setup: () => { const store = useVisits(); run(store); return () => h("p", store.n); } }).use(pinia);
    const html = await renderToString(app);
    return { html, state: JSON.stringify(pinia.state.value) };
  };
  const server = await render();
  const pinia = createPinia();
  pinia.state.value = JSON.parse(server.state);
  const store = useVisits(pinia);
  if (name === "setup") run(store);
  console.log(name.padEnd(9), "server:", server.html, "browser starts with:", store.n);
}
```

```bash
node counter.js
```

```text
setup     server: <p>1</p> browser starts with: 2
prefetch  server: <p>1</p> browser starts with: 1
```

**Урок:** `setup` виконується **двічі** — на сервері й у браузері. Дія з наслідком мусить обрати одне з двох.

## Кілька способів зрозуміти

- **Переїзд.** Стан пакують у коробку (JSON), везуть, розкладають за назвами. Що не влізло в коробку (`Set`, функція) або не поклали (неповернутий `ref`) — не приїде.
- **Готель.** Номер на кожного гостя. Записка на рецепції (змінна модуля) — для всіх; особисте на рецепції не лишають.

## Передбачте

1. Забули `app.use(pinia)` на сервері, сховища беруть активний корінь.

*Міркування:* працює, доки запит один; далі — чужі дані.

2. У стані `Date`, геттер робить `date.getTime()`.

*Міркування:* на сервері гаразд, у браузері `getTime is not a function`: приїхав рядок.

3. Сховище викликано в браузері **до** `pinia.state.value = …`.

*Міркування:* воно вже створилося з порожнім, а присвоєння замінить дерево, про яке сховище не знає: зв'язок обірвано.

4. Сервер відповів за людину, а сторінку закешував проксі.

*Міркування:* разом зі станом усередині HTML: наступний побачить чуже. Особисті сторінки — `Cache-Control: private, no-store`.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `useX()` після `await` | чужий корінь | на початку або `useX(pinia)` |
| `JSON.stringify` у `<script>` | вставлення коду | екранувати `<` |
| Зайве в стані | видно всім у коді сторінки | лише показуване |
| Таймер в описі | витік на кожен запит | перевірка середовища |
| `localStorage` без `skipHydrate` | затерто серверним | `skipHydrate` |

## Шпаргалка

- Запит → `createPinia()` → `state` → екранований JSON → `state` у браузері до першого `useX`.
- `onServerPrefetch` — дочекатися даних.
- Клієнт запитів — на запит, через `provide`.
- Просте, показуване, повернуте — тільки таке подорожує.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Коли присвоювати `pinia.state.value` у браузері?

**2.** Чому `onMounted` на сервері не завантажить даних?

**3.** Чи можна покласти в сховище ключ до платіжного сервісу «лише для сервера»?

### Рівень 2. Розуміння

**4.** Чому ваду зі спільним коренем не знаходять у розробці?

**5.** Навіщо екранувати `<`, якщо назви товарів пишуть свої люди?

**6.** Чому `if (!list.value.length)` — не найкраща перевірка «вже завантажено»?

### Рівень 3. Застосування

**7.** Напишіть тест, що ловить чужий стан під навантаженням.

`test-isolation.js`

```js
import { createPinia, defineStore } from "pinia";
import { createSSRApp, h, onServerPrefetch, ref } from "vue";
import { renderToString } from "vue/server-renderer";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const useUser = defineStore("user", () => ({ id: ref(0) }));
const shared = ref(0);
const pages = {
  store: (id) => { const user = useUser(); onServerPrefetch(async () => { user.id = id; await wait(Math.random() * 10); }); return () => h("p", user.id); },
  module: (id) => { onServerPrefetch(async () => { shared.value = id; await wait(Math.random() * 10); }); return () => h("p", shared.value); },
};
for (const [name, setup] of Object.entries(pages)) {
  const answers = await Promise.all(Array.from({ length: 50 }, (_, id) => renderToString(createSSRApp({ setup: () => setup(id) }).use(createPinia()))));
  console.log(name, answers.every((html, id) => html === `<p>${id}</p>`) ? "isolated" : "leaks");
}
```

```bash
node test-isolation.js
```

**8.** Відправте в браузер стан із датами та `Set`, не втративши типів.

```js
const pack = (value) => JSON.stringify(value, function (key, item) {
  const raw = this[key];
  if (raw instanceof Date) return { $type: "date", value: raw.getTime() };
  if (raw instanceof Set) return { $type: "set", value: [...raw] };
  return item;
}).replace(/</g, "\\u003c");
const unpack = (text) => JSON.parse(text, (_, item) => (item?.$type === "date" ? new Date(item.value) : item?.$type === "set" ? new Set(item.value) : item));
const back = unpack(pack({ at: new Date(0), seen: new Set([1, 2]), name: "</script>" }));
console.log(back);
```

**9.** Кошик гостя — у `localStorage`, сторінка рендериться на сервері. Як показати без розбіжності?

### Відповіді

1. Одразу після `createPinia()`, до монтування й до будь-якого `useX`.

2. Він не виконується: монтування немає. Для сервера — `onServerPrefetch` або завантаження за маршрутом.

3. Ні: стан буде в коді сторінки.

4. Там один відвідувач. Щоб знайти, пустіть два запити одночасно з різною затримкою — як у §2.

5. Сьогодні свої, завтра — імпорт від постачальника. До того ж `</script>` у статті про HTML зламає сторінку й без зловмисника.

6. Порожній список — законна відповідь, і браузер проситиме знову. Тримайте окремо `loadedAt` або статус.

7. Вивід:

   ```text
   store isolated
   module leaks
   ```

   Випадкові затримки й багато одночасних запитів — мінімум, щоб побачити гонитву.

8. Вивід:

   ```text
   {
     at: 1970-01-01T00:00:00.000Z,
     seen: Set(2) { 1, 2 },
     name: '</script>'
   }
   ```

   `this[key]`, бо до функції дата приходить уже рядком: `toJSON` спрацьовує раніше. У проєкті візьміть `devalue`.

9. Сервер малює кошик «невідомим» (риска замість числа), браузер після `onMounted` читає й показує. Або кошик у cookie чи на сервері — тоді число є одразу.
