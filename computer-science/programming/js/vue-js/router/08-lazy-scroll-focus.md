# Ліниві сторінки, прокрутка, фокус

Браузер робив під час переходу багато непомітного: вантажив лише потрібне, повертав прокрутку, переводив фокус, читав уголос заголовок нової сторінки. Забравши в нього переходи, ми забрали й це. Нотатка про те, як повернути все назад, — і про помилку, яку побачать лише ті, хто не закривав вкладку під час вашого випуску.

Пов'язані нотатки: [04-navigation-pipeline.md](04-navigation-pipeline.md), [01-vue-router-idea.md](01-vue-router-idea.md), [07-built-in-components.md](../07-built-in-components.md), [12-vue-performance.md](../12-vue-performance.md), [[Vue Router — зміст]].

---

## 1. Код сторінки — тоді, коли треба

Застосунок на п'ятдесят сторінок в одному файлі змушує відвідувача головної завантажити звіти адміністратора. Досить замінити компонент функцією з `import()`:

```js
const routes = [
  { path: "/", component: Home },
  { path: "/reports", component: () => import("./pages/Reports.vue") },
];
```

Збирач бачить `import()` і виносить файл у окремий шматок. Маршрутизатор викличе функцію на кроці між `beforeEnter` і `beforeResolve` та **запам'ятає** результат:

```js
const calls = [];
const lazy = (name) => async () => (calls.push(name), await sleep(5), { default: { template: name } });
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: { template: "home" } }, { path: "/reports", component: lazy("reports") }, { path: "/admin", component: lazy("admin"), beforeEnter: () => false }] });
await router.push("/");
for (const path of ["/reports", "/", "/reports", "/admin"]) await router.push(path);
console.log(calls);
```

```text
["reports"]
```

Код закритої сторінки не завантажено: вартовий спрацював раніше.

Три правила:

- **Не `defineAsyncComponent`.** Він теж лінивий, але показує заглушку **після** переходу, а маршрутизатор чекає **до** нього. Разом вони лише заплутають.
- **Головну — одразу.** Її покажуть першою; відкладати — додати зайву мандрівку до сервера.
- **Не дрібніть.** Сторінка на 2 КБ окремим файлом коштує дорожче, ніж разом із сусідами. Логічна одиниця — розділ: усі сторінки кабінету часто відкривають разом.

Перевірити поділ можна лише збіркою: справжній `vite build` покаже шматки.

`index.html`

```js
<div id="app"></div>
<script type="module" src="/main.js"></script>
```

`main.js`

```js
import { createApp, h } from "vue";
import { createRouter, createWebHistory, RouterView } from "vue-router";

const routes = [
  { path: "/", component: () => h("p", "home") },
  { path: "/reports", component: () => import("./Reports.js") },
  { path: "/users", component: () => import("./Users.js") },
];
createApp({ render: () => h(RouterView) }).use(createRouter({ history: createWebHistory(), routes })).mount("#app");
```

`Reports.js`

```js
import { h } from "vue";

export default { render: () => h("p", "reports") };
```

`Users.js`

```js
import { h } from "vue";

export default { render: () => h("p", "users") };
```

```bash
vite build --logLevel error && ls dist/assets | sed -E 's/-[A-Za-z0-9_-]{8}\././' | sort
```

```text
index.js
Reports.js
Users.js
```

## 2. Завантажити наперед

Ліниві сторінки мають ціну: перший клік чекає мережу. Але між «навів мишу» й «клацнув» минає 100–300 мс — цього часто досить.

```js
const calls = [];
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: {} }, { path: "/reports", component: async () => (calls.push("loaded"), await sleep(30), { default: { template: "reports" } }) }] });
const prefetched = new Set();
const prefetch = (to) => {
  for (const record of router.resolve(to).matched) {
    const load = record.components?.default;
    if (typeof load !== "function" || prefetched.has(load)) continue;
    prefetched.add(load);
    load().catch(() => prefetched.delete(load));
  }
};
const PrefetchLink = { props: ["to"], setup: (props) => ({ warm: () => prefetch(props.to) }), template: `<RouterLink :to @pointerenter="warm" @focus="warm"><slot /></RouterLink>` };
await router.push("/");
await mount({ components: { PrefetchLink }, template: `<PrefetchLink to="/reports">reports</PrefetchLink>` }, {}, { plugins: [router] });
$("a").dispatchEvent(new PointerEvent("pointerenter"));
await sleep(5);
console.log(calls);
```

```text
["loaded"]
```

Справжній `import()` сам пам'ятає завантажене, тож маршрутизатор пізніше отримає той самий модуль миттєво. `@focus` — для тих, хто ходить клавіатурою.

Не захоплюйтеся: вантажити **все** наперед — те саме, що не ділити. Гарні цілі — те, на що дивляться (`IntersectionObserver` для головних посилань), і те, на що показують. На повільному чи економному зв'язку (`navigator.connection?.saveData`) — нічого.

## 3. Зниклий шматок

Ви випустили нову версію. Файл `Reports-a1b2.js` замінено на `Reports-c3d4.js`. У людини вкладка відкрита зі вчора: вона клацає «Звіти», браузер просить `a1b2` — 404. Клік нічого не робить. У розробці цього не побачити ніколи.

```js
const reloads = [];
const reload = (path) => reloads.push(path);
const storage = new Map();
const isChunkError = (error) => /dynamically imported module|Importing a module script failed|error loading dynamically/i.test(error.message);
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: {} }, { path: "/reports", component: () => Promise.reject(new TypeError("Failed to fetch dynamically imported module: /assets/Reports-a1b2.js")) }, { path: "/broken", component: () => Promise.reject(new Error("bug in the page")) }] });
router.onError((error, to) => {
  if (!isChunkError(error)) return;
  if (storage.get("reloaded") === to.fullPath) return;
  storage.set("reloaded", to.fullPath);
  reload(to.fullPath);
});
await router.push("/");
for (const path of ["/reports", "/reports", "/broken"]) await router.push(path).catch(() => {});
console.log(reloads);
```

```text
["/reports"]
```

Повне перезавантаження **на цільову адресу** (`location.assign(to.fullPath)`) бере свіжий `index.html` із новими назвами. Запис у `sessionStorage` не дає зациклитися, якщо файлу справді немає.

Текст помилки в кожному браузері свій, тому вираз має кілька варіантів. У Vite є й готова подія `vite:preloadError` на `window`.

Дві обставини з боку сервера роблять це рідшим: зберігати файли **попереднього** випуску ще день-два і не кешувати `index.html` (`Cache-Control: no-cache`), тоді як файли з відбитком у назві — назавжди.

## 4. Прокрутка

Довгий список прокручено вниз; клік на товар — і сторінка товару відкрилася… посередині. Документ той самий, прокрутка теж.

```js
const tall = (name) => ({ template: `<div style="height: 3000px">${name}<h2 id="reviews" style="margin-top: 1500px">r</h2></div>` });
const router = createRouter({
  history: createWebHistory(),
  routes: [{ path: "/list", component: tall("list") }, { path: "/goods", component: tall("goods") }, { path: "/:rest(.*)*", component: {  template: "-" } }],
  scrollBehavior: (to, from, saved) => {
    if (saved) return saved;
    if (to.hash) return { el: to.hash, top: 60 };
    if (to.path !== from.path) return { top: 0 };
  },
});
await router.push("/list");
await mount({ template: `<RouterView />` }, {}, { plugins: [router] });
const at = async (label) => (await sleep(80), console.log(label.padEnd(8), Math.round(scrollY)));
scrollTo(0, 700);
await at("list");
await router.push("/goods");
await at("goods");
await router.push("/goods#reviews");
const box = document.querySelector("#reviews").getBoundingClientRect();
await at("hash");
console.log("heading is under the 60px header:", Math.round(document.querySelector("#reviews").getBoundingClientRect().top));
router.go(-2);
await at("back");
await router.push("/list?page=2");
await at("query");
```

```text
list     700
goods    0
hash     1466
heading is under the 60px header: 60
back     700
query    700
```

Чотири гілки — чотири різні очікування:

- **назад** → де був. `saved` є лише для рухів історією;
- **`#reviews`** → до елемента, з відступом на висоту липкої шапки;
- **нова сторінка** → на початок;
- **змінився лише запит** → не чіпати: людина натиснула фільтр, не втікайте з-під її очей.

Коли прокрутка «не працює», причина майже завжди одна: сторінка ще **низька**. Дані не прийшли, висота — 300 пікселів, прокрутити на 700 неможливо. Тому дані списку беруть із кешу миттєво ([05-param-changes-and-data-loading.md](05-param-changes-and-data-loading.md), §7), або `scrollBehavior` повертає **проміс** і чекає:

```js
const height = ref(100);
let arrived;
const data = new Promise((done) => (arrived = done));
const router = createRouter({
  history: createWebHistory(),
  routes: [{ path: "/a", component: { setup: () => ({ height }), template: `<div :style="{ height: height + 'px' }">a</div>` } }, { path: "/b", component: { template: `<div style="height:3000px">b</div>` } }, { path: "/:rest(.*)*", component: { template: "-" } }],
  scrollBehavior: async (to, from, saved) => {
    if (!saved) return { top: 0 };
    await data;
    await nextTick();
    return saved;
  },
});
height.value = 3000;
await router.push("/a");
await mount({ template: `<RouterView />` }, {}, { plugins: [router] });
scrollTo(0, 900);
await router.push("/b");
height.value = 100;
router.back();
await sleep(60);
const before = scrollY;
height.value = 3000;
arrived();
await sleep(60);
console.log(before, scrollY);
```

```text
0 900
```

Якщо прокручується не вікно, а внутрішній блок (`overflow: auto`), маршрутизатор про нього не знає: зберігайте `scrollTop` самі або тримайте сторінку в `KeepAlive` й відновлюйте в `onActivated`.

З плавними переходами (`<Transition mode="out-in">`) нова сторінка з'являється пізніше, і прокрутка спрацює на **старій**: її смикне вгору перед зникненням. Чекайте події `@before-enter` і виконуйте проміс у ній.

## 5. Фокус і голос

Закрийте очі й уявіть, що сторінку вам **читають**. Клацнули посилання — і тиша. Читач екрана говорить про нову сторінку тоді, коли вона завантажується, а тут нічого не завантажилося. Фокус лишився на посиланні, якого, може, вже немає.

```js
const titled = (title) => ({ template: `<h1 tabindex="-1">${title}</h1><p>text</p>` });
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: titled("Home"), meta: { title: "Home" } }, { path: "/cart", component: titled("Cart"), meta: { title: "Cart" } }] });
router.afterEach(async (to, from, failure) => {
  const first = from === START_LOCATION;
  if (failure || (!first && to.path === from.path)) return;
  document.title = `${to.meta.title} · Shop`;
  if (first) return;
  await nextTick();
  document.querySelector("h1")?.focus({ preventScroll: true });
});
await router.push("/");
await mount({ template: `<RouterLink to="/cart">open</RouterLink><RouterView />` }, {}, { plugins: [router] });
console.log(document.title, "|", document.activeElement.tagName);
$("a").focus();
await click("open");
console.log(document.title, "|", document.activeElement.tagName, document.activeElement.textContent);
```

```text
Home · Shop | BODY
Cart · Shop | H1 Cart
```

- `tabindex="-1"` дозволяє поставити фокус програмно, не додаючи заголовок до обходу клавішею Tab.
- `preventScroll` — прокруткою вже керує `scrollBehavior`.
- Порівняння шляхів не стосується першого переходу: порожній початковий маршрут теж має шлях `/`, і без `first` головна лишилася б без заголовка.
- Фокус на першому переході не чіпаємо: сторінку щойно завантажив браузер і прочитає її сам.
- Зміна лише запиту фокус **не** рухає: людина друкує у фільтрі.

Альтернатива — прихована область `aria-live="polite"`, куди пишуть заголовок. Вона повідомляє, але не переносить фокус; обидва підходи вживають, головне — не мовчати.

## 6. Плавні переходи

```js
const log = [];
const page = (name) => ({ template: `<p>${name}</p>`, mounted: () => log.push(`mounted ${name}`), unmounted: () => log.push(`unmounted ${name}`) });
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/a", component: page("a"), meta: { depth: 1 } }, { path: "/b", component: page("b"), meta: { depth: 2 } }] });
const name = ref("forward");
router.afterEach((to, from) => (name.value = (to.meta.depth ?? 0) >= (from.meta.depth ?? 0) ? "forward" : "back"));
await router.push("/a");
await mount({ setup: () => ({ name }), template: `<RouterView v-slot="{ Component }"><Transition :name="name" mode="out-in" :duration="20"><component :is="Component" /></Transition></RouterView>` }, {}, { plugins: [router] });
await router.push("/b");
await settle();
console.log(html().replace(/ style="[^"]*"/g, ""));
await sleep(80);
console.log(html(), log);
```

```text
<p class="forward-leave-from forward-leave-active">a</p><!---->
<p class="">b</p> ["mounted a", "unmounted a", "mounted b"]
```

Поки стара сторінка згасає, маршрут **уже новий**: якщо вона читає `$route.params`, то блимне чужими даними. Ще одна причина для пропсів.

Сторінка мусить мати **один** кореневий елемент: фрагмент `Transition` не анімує й мовчки втратить. А тим, хто просив менше руху (`prefers-reduced-motion`), анімацію вимикають у стилях.

Браузерний View Transitions API робить те саме без двох копій у дереві: `document.startViewTransition` огортає зміну DOM, а виклик зручно поставити в `beforeResolve`, повернувши проміс, що виконається на початку зміни.

## 7. Пам'ять: сторінка пішла, а робота лишилася

Повне перезавантаження прибирало за нами все. Тепер кожен `setInterval`, `addEventListener` на `window`, з'єднання чи спостерігач, створений сторінкою, переживе її, якщо не сказати інакше.

```js
const ticks = { Leaky: 0, Clean: 0 };
const Leaky = { setup: () => { const timer = setInterval(() => ticks.Leaky++, 5); return { timer }; }, template: "leaky" };
const Clean = { setup: () => { const timer = setInterval(() => ticks.Clean++, 5); onScopeDispose(() => clearInterval(timer)); }, template: "clean" };
for (const [name, component] of Object.entries({ Leaky, Clean })) {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: { template: "home" } }, { path: "/page", component }] });
  await router.push("/");
  await mount({ template: `<RouterView />` }, {}, { plugins: [router] });
  for (let i = 0; i < 5; i++) {
    await router.push("/page");
    await router.push("/");
  }
  await settle();
  ticks[name] = 0;
  await sleep(60);
  console.log(name, ticks[name] > 20 ? "keeps working after leaving" : ticks[name]);
}
```

```text
Leaky keeps working after leaving
Clean 0
```

П'ять відвідин — п'ять таймерів. Симптом у житті: що довше відкрита вкладка, то вона повільніша, а після F5 «минається». Шукають це так: відкрити сторінку й піти з неї десять разів, зняти знімок пам'яті, порівняти кількість її об'єктів. Зросла вдесятеро — хтось їх тримає.

Звичка: усе, що починають у `setup`, там-таки й закінчують — через `onScopeDispose`, `AbortController` або composable, який робить це сам.

## Ключовий приклад: список → товар → назад

Людина прокрутила список до 40-го товару, відкрила його й повернулася.

**Спосіб 1 — нічого.** Список вантажиться наново, сторінка низька, прокрутка — вгорі. Шукайте знову.

**Спосіб 2 — `saved` і кеш даних.** Дані є одразу, висота справжня, прокрутка повертається.

**Спосіб 3 — `KeepAlive`.** Ціла сторінка жива: ще й фільтр, розгорнуті рядки. Пам'ять і свіжість — ваша турбота.

```js
const api = async () => (await sleep(30), Array.from({ length: 60 }, (_, i) => i));
const cache = shallowRef();
const makeList = (cached) => ({
  name: "List",
  setup() {
    const items = cached ? cache : shallowRef();
    api().then((value) => (items.value = value));
    return { items };
  },
  template: `<div><p v-for="i in items" style="height: 40px; margin: 0">{{ i }}</p></div>`,
});
const views = { nothing: [false, `<RouterView />`], cache: [true, `<RouterView />`], "keep-alive": [false, `<RouterView v-slot="{ Component }"><KeepAlive include="List"><component :is="Component" /></KeepAlive></RouterView>`] };
for (const [name, [cached, template]] of Object.entries(views)) {
  const router = createRouter({ history: createWebHistory(), routes: [{ path: "/list", component: makeList(cached) }, { path: "/goods", component: { template: "<div>goods</div>" } }, { path: "/:rest(.*)*", component: { template: "-" } }], scrollBehavior: (to, from, saved) => saved ?? { top: 0 } });
  await router.push("/list");
  await mount({ template }, {}, { plugins: [router] });
  await sleep(60);
  scrollTo(0, 1200);
  await sleep(20);
  await router.push("/goods");
  await sleep(20);
  router.back();
  await sleep(100);
  console.log(name.padEnd(11), scrollY);
}
```

```text
nothing     0
cache       1200
keep-alive  1200
```

**Урок:** прокрутка — наслідок висоти, а висота — наслідок даних. Лагодити треба причину.

## Кілька способів зрозуміти

- **Борг.** Кожен перехід без перезавантаження бере в браузера в борг п'ять дрібниць: код, прокрутку, фокус, заголовок, пам'ять. Цей розділ — список боргу.
- **Книга, що друкується по розділах.** Ліниві сторінки — розділи, які приносять, коли до них дійшли. Новий наклад — старі розділи зникли зі складу.
- **Театральний перехід.** Світло гасне (стара сторінка), міняють декорації (маршрут), світло вмикають (нова). Хто говорить у темряві — говорить уже чужим текстом.

## Передбачте

1. Ліниву сторінку відкрили без мережі, мережа з'явилася, клацнули ще раз.

*Міркування:* маршрутизатор викличе функцію знову: невдачу він не запам'ятовує. А от браузер може пам'ятати невдалий `import()` тієї самої адреси — тоді допоможе перезавантаження.

2. `scrollBehavior` повернув `undefined`.

*Міркування:* прокрутка лишиться, де була: для запиту — те, що треба, для нової сторінки — вада.

3. `{ el: "#1-intro" }`.

*Міркування:* спрацює: простий рядок із `#` шукають через `getElementById`. А от `#1-intro h2` — уже селектор CSS, і цифра на початку робить його недійсним.

4. `KeepAlive` без `include` і `max` на сайті з тисячею товарів.

*Міркування:* кожен відкритий товар лишиться в пам'яті разом зі своїми підписками.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Немає `onError` для шматків | «кнопка не працює» після випуску | перезавантажити на ціль |
| `{ top: 0 }` завжди | «назад» завжди вгору | `saved ??` |
| `index.html` у кеші | старі назви файлів тижнями | `no-cache` |
| Без фокуса й заголовка | читач екрана мовчить | `afterEach` |
| `Transition` і два корені | немає анімації | один корінь |

## Шпаргалка

- `component: () => import("./Page.vue")`, не `defineAsyncComponent`.
- `scrollBehavior`: `saved` → `hash` → інша сторінка → нічого.
- `afterEach`: заголовок, `nextTick`, фокус на `h1`.
- Зниклий файл → раз перезавантажити.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Коли маршрутизатор викликає `() => import(…)`?

**2.** Коли третій аргумент `scrollBehavior` не порожній?

**3.** Навіщо `tabindex="-1"` заголовкові?

### Рівень 2. Розуміння

**4.** Чому зміну запиту не супроводжують прокруткою вгору?

**5.** Після випуску частина людей скаржиться, що меню «завмерло», у вас усе гаразд. Перше припущення?

**6.** Чому прокрутка «назад» не повертається, хоча `saved` правильний?

### Рівень 3. Застосування

**7.** Зробіть так, щоб `?page=` прокручував до початку списку, а `?sort=` — ні.

```js
const behavior = (to, from, saved) => {
  if (saved) return saved;
  if (to.path !== from.path) return { top: 0 };
  if (to.query.page !== from.query.page) return { el: "#list", top: 80 };
};
const r = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: {} }, { path: "/x", component: {} }] });
const check = (to, from) => behavior(r.resolve(to), r.resolve(from), null);
console.log(check("/?page=2", "/"), check("/?sort=a", "/"), check("/x", "/"));
```

**8.** Наперед завантажте сторінки, посилання на які видно на екрані, коли браузер вільний.

```js
const loaded = [];
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: {} }, ...["near", "far"].map((name) => ({ path: `/${name}`, component: async () => (loaded.push(name), { default: {} }) }))] });
const observer = new IntersectionObserver((entries) => {
  for (const { isIntersecting, target } of entries) {
    if (!isIntersecting) continue;
    observer.unobserve(target);
    requestIdleCallback(() => router.resolve(target.getAttribute("href")).matched.forEach(({ components }) => components.default()));
  }
});
const vSeen = { mounted: (el) => observer.observe(el), unmounted: (el) => observer.unobserve(el) };
await router.push("/");
await mount({ directives: { seen: vSeen }, template: `<RouterLink v-seen to="/near">n</RouterLink><div style="height: 5000px"></div><RouterLink v-seen to="/far">f</RouterLink>` }, {}, { plugins: [router] });
await sleep(150);
console.log(loaded);
```

**9.** Чому зберігати файли попереднього випуску краще, ніж лише ловити помилку?

### Відповіді

1. Після вартових `beforeEach` і `beforeEnter`, перед `beforeResolve`; удруге — ні, результат збережено.

2. Під час руху історією — «назад», «вперед» — і першого відкриття (наприклад, після F5), якщо позицію збережено.

3. Щоб він міг отримати фокус із коду, не потрапляючи в обхід клавішею Tab.

4. Людина дивиться на фільтр і результати; стрибок забере їх з-під очей. Виняток — номер сторінки: там початок списку якраз потрібен.

5. Зниклі шматки старого випуску. Перевірте 404 на `/assets/` у журналі сервера.

6. Сторінка ще коротка: дані чи зображення не завантажилися. Кеш, сталі розміри зображень або проміс.

7. `{ el: "#list", top: 80 } undefined { top: 0 }` — `scrollBehavior` — звичайна функція двох маршрутів: перевіряється без браузера.

8. `["near"]` — директива на `RouterLink` потрапляє на його кореневий `<a>`. Не забудьте перевірити, що компонент — саме ліниве завантаження, а не готова функціональна сторінка.

9. Перезавантаження губить стан: недописану форму, прокрутку. Якщо старий файл ще є, людина нічого не помітить; обробник лишається на випадок дуже старих вкладок.
