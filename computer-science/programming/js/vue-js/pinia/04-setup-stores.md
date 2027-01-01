# Сховище-функція зсередини

`defineStore("cart", () => { … })` виглядає як composable — і майже ним є. «Майже» ховає кілька несподіванок: неповернутий `ref` ламає сервер, `inject` працює не завжди, маршрут у сховищі завмирає, а гаряча заміна коду стирає стан. Усе стає очевидним, якщо простежити, що Pinia робить із поверненим об'єктом.

Пов'язані нотатки: [01-pinia-idea.md](01-pinia-idea.md), [19-composables.md](../composition/19-composables.md), [17-effect-scope.md](../composition/17-effect-scope.md), [11-build-your-own-pinia.md](11-build-your-own-pinia.md), [[Pinia — зміст]].

---

## 1. Як Pinia сортує повернене

Функція повернула звичайний об'єкт. Pinia обходить ключі й питає про кожен:

```text
ref або reactive, але не computed  →  стан: кладе в pinia.state.value[id]
computed                           →  геттер: лишає як є
функція                            →  дія: загортає для $onAction
решта                              →  просто властивість
```

```js
setActivePinia(createPinia());
const useDemo = defineStore("demo", () => {
  const n = ref(1);
  const hidden = ref("secret");
  return { n, form: reactive({ name: "" }), double: computed(() => n.value * 2), add: () => n.value++, limit: 10, view: readonly(hidden) };
});
const store = useDemo();
console.log("state:", Object.keys(store.$state));
console.log("storeToRefs:", Object.keys(storeToRefs(store)));
console.log("plain:", store.limit, "| hidden:", store.hidden);
```

```text
state: ["n", "form", "view"]
storeToRefs: ["n", "form", "double", "view"]
plain: 10 | hidden: undefined
```

`limit` — не реактивне й не стан: для справжніх сталих годиться. Якщо згодом захочеться його змінити, ніхто не помітить.

А `readonly(hidden)` потрапив до **стану**: це теж реактивна річ. Запам'ятайте, у §2 це стане важливим.

## 2. Чому треба повертати весь стан

Спокуса: «`token` — внутрішнє, не поверну». У браузері працює. Але `pinia.state` про нього не знає, отже:

- сервер його не передасть, і браузер почне з порожнього;
- збереження й відновлення пропустять;
- інструменти не покажуть;
- гаряча заміна втратить.

`app.mjs`

```js
import { createPinia, defineStore } from "pinia";
import { computed, createSSRApp, ref } from "vue";

const useUser = defineStore("user", () => {
  const name = ref("");
  const token = ref("");
  const signIn = () => {
    name.value = "Ann";
    token.value = "t1";
  };
  return { name, signIn, ready: computed(() => Boolean(name.value && token.value)) };
});
const server = createPinia();
createSSRApp({}).use(server);
useUser(server).signIn();
const sent = JSON.stringify(server.state.value);
const browser = createPinia();
browser.state.value = JSON.parse(sent);
console.log(sent, "| ready on server:", useUser(server).ready, "| ready in browser:", useUser(browser).ready);
```

```bash
node app.mjs
```

```text
{"user":{"name":"Ann"}} | ready on server: true | ready in browser: false
```

Ім'я приїхало, жетон — ні, і `ready` розійшлося. Якщо щось справді **не повинно** залишити сервер — це правильна поведінка, але тоді й обчислене з нього не має впливати на вигляд.

Як же зробити «не чіпати ззовні»? Три способи, від найпростішого:

1. **Домовленість**: `_token` або коментар у типі. Часто досить.
2. **Два сховища**: внутрішнє з повним станом і зовнішнє, що віддає `computed`. Чесно й видимо інструментам.
3. **Звичайні змінні** (`let timer`) для того, що не є станом: таймери, лічильники, проміси. Це не порушення: вони й не повинні подорожувати.

## 3. Composables усередині

Ось заради чого цей стиль існує: логіка збирається з готових частин.

```js
const useStorage = (key, initial) => {
  const value = ref(JSON.parse(localStorage.getItem(key)) ?? initial);
  watch(value, (now) => localStorage.setItem(key, JSON.stringify(now)), { deep: true, flush: "sync" });
  return value;
};
const useToggle = (initial) => {
  const on = ref(initial);
  return [on, () => (on.value = !on.value)];
};
const useSettings = defineStore("settings", () => {
  const theme = useStorage("theme", "light");
  const [compact, toggleCompact] = useToggle(false);
  return { theme, compact, toggleCompact };
});
localStorage.clear();
setActivePinia(createPinia());
useSettings().theme = "dark";
setActivePinia(createPinia());
const again = useSettings();
again.toggleCompact();
console.log(again.theme, again.compact, localStorage.getItem("theme"));
```

```text
dark true "dark"
```

Але не кожен composable годиться. Питання: **чи прив'язаний він до компонента?**

| Composable | У сховищі |
|---|---|
| `ref`, `computed`, `watch`, `useStorage`, `useOnline` | так |
| `onMounted`, `onUnmounted`, `useTemplateRef` | ні: компонента немає |
| `onScopeDispose` | так, спрацює на `$dispose()` |
| `inject` | лише надане **застосунком**, а не гілкою |
| `useRouter()` | так |
| `useRoute()` | так, але обережно (§4) |

```js
const useClock = defineStore("clock", () => {
  const ticks = ref(0);
  onMounted(() => (ticks.value = 100));
  const timer = setInterval(() => ticks.value++, 5);
  onScopeDispose(() => clearInterval(timer));
  return { ticks };
});
const Page = { setup: () => ({ clock: useClock() }), template: `{{ clock.ticks }}` };
await mount(Page, {}, { plugins: [createPinia()] });
console.log("first component triggered onMounted:", useClock().ticks >= 100);
await mount({ setup: () => ({ late: () => void useClock() }), template: `<button @click="late">x</button>` }, {}, { plugins: [createPinia()] });
await click("x");
console.log("created from a click:", useClock().ticks >= 100);
```

```text
first component triggered onMounted: true
warning: [Vue warn]: onMounted is called when there is no active component instance to be associated with.
created from a click: false
```

`onMounted` **випадково** спрацював: сховище вперше створив компонент у своєму `setup`, і гачок прилип до нього. Створене з обробника кліку — ні. Поведінка, що залежить від того, хто прийшов першим, — гірша за відмову.

## 4. Застосунок усередині: `inject`, маршрутизатор

Опис виконується в контексті застосунку, тож `app.provide(…)` видно:

```js
const apiKey = Symbol("api");
const useGoods = defineStore("goods", () => {
  const api = inject(apiKey);
  const router = useRouter();
  const route = useRoute();
  const list = ref([]);
  return { list, load: async () => (list.value = await api.goods()), open: (id) => router.push(`/goods/${id}`), current: computed(() => route.params.id) };
});
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: {} }, { path: "/goods/:id", component: {} }] });
await router.push("/");
const fake = { goods: async () => ["tea", "cup"] };
const Page = { setup: () => ({ goods: useGoods() }), template: `{{ goods.list }} {{ goods.current }}` };
await mount(Page, {}, { plugins: [{ install: (app) => app.provide(apiKey, fake) }, router, createPinia()] });
const goods = useGoods();
await goods.load();
await goods.open(7);
await settle();
console.log(text().replace(/\s+/g, " "));
```

```text
[ "tea", "cup" ] 7
```

Це гарний спосіб дати сховищу **залежності**: у тесті `provide` підставить інші запити, нічого не підмінюючи в модулях.

Читати `useRoute()` у сховищі — дозволено, але погано: сховище живе довше за сторінку й починає залежати від того, яка адреса відкрита. Передайте номер аргументом: `goods.load(route.params.id)`. Сховище, яке не знає про маршрути, можна вжити будь-де.

А якщо сховище створено до `app.use(router)`, `useRouter()` поверне `undefined` — назавжди: опис виконується раз.

## 5. Поза компонентом

`useCart()` шукає корінь так: переданий аргументом → наданий застосунком (`inject`) → **активний** останній. У `setup` працює друге, у діях — теж. А в модулі, що виконався до `createPinia()`, немає жодного:

```js
const useUser = defineStore("user", () => ({ name: ref("Ann") }));
try {
  useUser();
} catch (error) {
  console.log(error.message.split("\n")[0].slice(0, 60));
}
const pinia = createPinia();
createApp({}).use(pinia);
console.log(useUser().name);
const routes = [{ path: "/", component: {} }, { path: "/login", component: {} }];
const router = createRouter({ history: createMemoryHistory(), routes });
router.beforeEach((to) => (useUser().name || to.path === "/login" ? undefined : "/login"));
useUser().name = "";
await router.push("/");
console.log(router.currentRoute.value.path);
```

```text
[🍍]: "getActivePinia()" was called but there was no active 
Ann
/login
```

Правило: кличте `useX()` **якнайпізніше** — у функції, а не на верхньому рівні модуля. У вартовому — всередині вартового.

На сервері «активний останній» небезпечний: поки дія чекала, активним став корінь іншого запиту. У `setup` — кличте до першого `await`, в інших місцях передавайте корінь явно: `useUser(pinia)` ([08-pinia-ssr.md](08-pinia-ssr.md)).

## 6. Життя і смерть

Сховище живе, доки живий застосунок. Завершити раніше — `$dispose()`: зупиняє спостерігачів, прибирає з карти. Але **стан лишається** в `pinia.state`, і наступний виклик підхопить його:

```js
const pinia = createPinia();
createApp({}).use(pinia);
const log = [];
const useEditor = defineStore("editor", () => {
  const text = ref("");
  watch(text, (value) => log.push(value), { flush: "sync" });
  onScopeDispose(() => log.push("disposed"));
  return { text };
});
const first = useEditor();
first.text = "a";
first.$dispose();
first.text = "b";
console.log(log, useEditor() === first, useEditor().text);
useEditor().$dispose();
delete pinia.state.value.editor;
console.log(JSON.stringify(useEditor().text));
```

```text
["a", "disposed", "b"] false b
""
```

Третій запис у журналі — `b` — зробило вже **нове** сховище: підхопивши стару гілку, воно присвоїло значення своєму `ref`, і синхронний `watch` почув це як зміну.

Потрібне рідко: редактор документа на мегабайти, додаток, який вимкнули. Якщо рука тягнеться до `$dispose` щодня — стан належав не застосункові, а сторінці: `provide` зробив би це сам.

## 7. Гаряча заміна

Ви виправили дію, зберегли файл — і кошик спорожнів? Щоб Vite замінив опис, **не** чіпаючи стану, в кінці файла додають:

```js
if (import.meta.hot) import.meta.hot.accept(acceptHMRUpdate(useCart, import.meta.hot));
```

Pinia створить нове сховище поруч, перенесе старий стан, підмінить дії й геттери в наявному об'єкті. Компоненти нічого не помітять. У збірці рядок зникає.

## Ключовий приклад: одне на застосунок чи своє для кожного

На сторінці дві дошки завдань. Сховище — одне, і обидві показують те саме.

**Спосіб 1 — масив у сховищі.** `boards[id]` і кожна дія з `id`. Чесно, якщо дошки потрібні всьому застосунку.

**Спосіб 2 — фабрика сховищ.** Назва залежить від номера: `useBoard(id)`.

**Спосіб 3 — `provide`.** Дошка належить гілці — не сховище взагалі.

```js
const definitions = new Map();
const useBoard = (id) => {
  if (!definitions.has(id)) definitions.set(id, defineStore(`board/${id}`, () => {
    const tasks = ref([]);
    return { tasks, add: (name) => tasks.value.push(name) };
  }));
  return definitions.get(id)();
};
const Board = { props: ["id"], setup: (props) => ({ board: useBoard(props.id) }), template: `<button @click="board.add(id)">{{ id }}</button><i>{{ board.tasks.length }}</i>` };
const pinia = createPinia();
await mount({ components: { Board }, template: `<Board id="a" /><Board id="b" />` }, {}, { plugins: [pinia] });
await click("a");
await click("a");
await click("b");
console.log([...document.querySelectorAll("i")].map((el) => el.textContent), Object.keys(pinia.state.value));
```

```text
["2", "1"] ["board/a", "board/b"]
```

Чому описи в карті, а не `defineStore` щоразу? Сховище й так знайшлося б за назвою; карта лише не множить функцій. Ціна фабрики — пам'ять: закриту дошку хтось має прибрати (`$dispose` і видалити гілку).

**Урок:** спитайте не «як зробити кілька», а «чиє це». Двох однакових на сторінці сховище не розрізняє за задумом.

## Кілька способів зрозуміти

- **Сортувальник пошти.** Pinia бере повернений об'єкт і розкладає: `ref` — до архіву (`state`), функції — під наглядом, решта — як є. Чого не віддали, того не існує.
- **Composable із пропискою.** Звичайний — гість у компонента; сховище — постійний мешканець застосунку, і гачки гостя йому не належать.

## Передбачте

1. `return { ...toRefs(state), save }`, де `state = reactive({…})`.

*Міркування:* кожне поле — окремий `ref`, усе працює.

2. `return { items: items.value }`.

*Міркування:* масив `ref`-а реактивний, тож стане станом, але після `items.value = []` сховище триматиме старий.

3. Опис — `async () => { … }`.

*Міркування:* повернув проміс: ключів немає, сховище порожнє. Завантажуйте в дії.

4. `watch` у сховищі на сервері.

*Міркування:* `watch` на сервері не виконується, крім `immediate` і `sync`; `setInterval` — виконається й залишиться. Таймери — під перевіркою середовища.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Не повернути `ref` | гине між сервером і браузером | повертати весь стан |
| `onMounted` у сховищі | залежить від першого, хто прийшов | дія або `immediate` |
| `useX()` на рівні модуля | `no active Pinia` | у функції |
| `useRoute` у сховищі | прив'язка до сторінки | аргумент дії |
| Часте `$dispose` | стан не там | `provide` |

## Шпаргалка

- `ref`/`reactive` → стан; `computed` → геттер; функція → дія.
- Не стан (таймер, проміс) — звичайна змінна.
- Залежності — через `app.provide` + `inject`.
- `$dispose` спиняє, але стан лишає.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що потрапить у `$state`?

```js
setActivePinia(createPinia());
const s = defineStore("s", () => { const a = ref(1); const b = shallowRef(2); const c = computed(() => a.value); const d = reactive({}); return { a, b, c, d, e: 5, f() {} }; })();
console.log(Object.keys(s.$state));
```

**2.** Чому `setTimeout`-змінну не треба робити `ref`?

**3.** Де викликати `useUser()` у вартовому маршрутизатора?

### Рівень 2. Розуміння

**4.** Чому неповернутий `ref` помічають лише після ввімкнення рендеру на сервері?

**5.** `inject` у сховищі повернув `undefined`, хоча батьківський компонент робить `provide`. Чому?

**6.** Чому залежність від сервера краще передати через `app.provide`, ніж імпортувати?

### Рівень 3. Застосування

**7.** Напишіть сховище з внутрішнім і зовнішнім боком: міняти можна лише діями.

```js
const useInner = defineStore("wallet/inner", () => ({ money: ref(0) }));
const useWallet = defineStore("wallet", () => {
  const inner = useInner();
  return { money: computed(() => inner.money), put: (sum) => void (inner.money += Math.max(0, sum)) };
});
const pinia = createPinia();
setActivePinia(pinia);
const wallet = useWallet();
wallet.put(50);
wallet.put(-10);
wallet.money = 1000;
console.log(wallet.money, JSON.stringify(pinia.state.value));
```

**8.** Сховище слухає `online`/`offline`. Зробіть безпечним для сервера й для `$dispose`.

```js
const useNetwork = defineStore("network", () => {
  const online = ref(true);
  if (typeof window !== "undefined") {
    const update = () => (online.value = navigator.onLine);
    const controller = new AbortController();
    for (const name of ["online", "offline"]) window.addEventListener(name, update, { signal: controller.signal });
    update();
    onScopeDispose(() => controller.abort());
  }
  return { online };
});
setActivePinia(createPinia());
const network = useNetwork();
Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
window.dispatchEvent(new Event("offline"));
const first = network.online;
network.$dispose();
Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
window.dispatchEvent(new Event("online"));
console.log(first, network.online);
```

**9.** Колега повертає зі сховища `{ state: reactive({ … }), actions: { … } }`. Чим це шкодить?

### Відповіді

1. `["a", "b", "d"]` — усе реактивне, крім обчисленого.

2. Її ніхто не показує й не переносить; це нутрощі.

3. Усередині функції вартового: тоді корінь уже є.

4. У браузері замикання живе весь час. Між сервером і браузером подорожує лише `pinia.state`.

5. Сховище належить застосункові, а не гілці: воно бачить лише `app.provide`.

6. Тест підставить свою без підміни модулів, а на сервері кожен запит матиме власного клієнта з власними cookie.

7. Вивід:

   ```text
   warning: [Vue warn] Set operation on key "money" failed: target is readonly.
   50 {"wallet":{},"wallet/inner":{"money":50}}
   ```

   Запис у `computed` лише попереджає. Стан видимий інструментам і поїде з сервера.

8. `false false` — один контролер знімає всіх слухачів.

9. `actions` — звичайний об'єкт, а не функції: `$onAction`, тести й інструменти дій не побачать. Повертайте пласко.
