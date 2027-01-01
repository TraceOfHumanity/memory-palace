# Перехід зсередини

Клік на посилання — і між ним та новим екраном відбувається десяток кроків: спитати стару сторінку, спитати загальних вартових, завантажити код, дочекатися даних, змінити адресу. На кожному кроці перехід можна скасувати, спрямувати деінде або зламати. А ще людина може клацнути **вдруге**, не дочекавшись. Хто знає цей конвеєр, той не вгадує, куди поставити перевірку.

Пов'язані нотатки: [03-views-and-links.md](03-views-and-links.md), [05-param-changes-and-data-loading.md](05-param-changes-and-data-loading.md), [07-auth-and-access.md](07-auth-and-access.md), [asynchronous.md](../../common/asynchronous/asynchronous.md), [[Vue Router — зміст]].

---

## 1. Повний порядок

```js
const log = [];
const note = (name) => () => void log.push(name);
const page = (name) => ({
  setup() {
    log.push(`setup ${name}`);
    onBeforeRouteLeave(note(`leave ${name}`));
    onBeforeRouteUpdate(note(`update ${name}`));
    onMounted(note(`mounted ${name}`));
    onUnmounted(note(`unmounted ${name}`));
    return () => name;
  },
});
const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: "/", component: page("home") },
    { path: "/goods/:id", beforeEnter: note("beforeEnter"), component: async () => (log.push("load code"), page("goods")) },
  ],
});
router.beforeEach(note("beforeEach"));
router.beforeResolve(note("beforeResolve"));
router.afterEach(note("afterEach"));
await router.push("/");
await mount({ template: `<RouterView />` }, {}, { plugins: [router] });
for (const path of ["/goods/1", "/goods/2"]) {
  log.length = 0;
  await router.push(path);
  log.push("push resolved");
  await settle();
  console.log(`${path}\n  ${log.join("\n  ")}`);
}
```

```text
/goods/1
  leave home
  beforeEach
  beforeEnter
  load code
  beforeResolve
  afterEach
  setup goods
  unmounted home
  mounted goods
  push resolved
/goods/2
  beforeEach
  update goods
  beforeResolve
  afterEach
  push resolved
```

Порядок не довільний: від дешевого й місцевого до дорогого.

1. **`leave`** — чи відпускає стара сторінка? Якщо там незбережене, решту робити марно.
2. **`beforeEach`** — загальні правила: вхід, права, мова.
3. **`update`** — для компонентів, що **лишаються**.
4. **`beforeEnter`** — правила конкретного маршруту.
5. **Завантажити код** лінивої сторінки. Тому `beforeEach` спрацьовує **до** нього: незалогіненому не вантажать адмінку.
6. **`beforeResolve`** — усе готово, код є. Останнє місце для даних.
7. **Підтвердження**: адреса змінюється, `currentRoute` оновлюється.
8. **`afterEach`** — сповіщення: скасувати вже не можна.
9. Vue перемальовує.

Три спостереження з виводу. Під час `/goods/1 → /goods/2` не було ні `beforeEnter`, ні `setup`, ні `mounted` — лише `update`. `afterEach` прийшов **до** перемалювання: шукати в ньому елемент нової сторінки зарано, потрібен `nextTick`. А от `push` виконався вже після неї — та це лише збіг порядку мікрозадач, а не обіцянка: проміс обіцяє новий **маршрут**, не новий DOM. З плавним переходом `mode="out-in"` сторінки ще не буде.

## 2. Що повертає вартовий

| Повернув | Значення |
|---|---|
| нічого, `true` | далі |
| `false` | скасувати, лишитися |
| адресу (рядок, об'єкт) | перейти туди замість цього |
| кинув помилку | перехід зламано → `router.onError` |
| проміс | дочекатися і глянути на результат |

У старому коді бачитимете третій параметр `next`. Від нього відмовилися з причини: `next()` треба викликати **рівно раз**, і забутий або подвійний виклик давав найпідступніші вади. Повернене значення такої помилки не допускає.

Але одна небезпека лишилася: вартовий, який **нічого не повернув і не завершився** (проміс, що не виконається), зупиняє перехід назавжди. Клацаєш — і тиша. Запит у вартовому мусить мати термін.

## 3. Чим закінчується `push`

`push` повертає проміс, і він виконується **навіть тоді, коли перехід не відбувся**. Скасування — не помилка, а один із результатів:

```js
const router = createRouter({
  history: createMemoryHistory(),
  routes: ["/", "/a", "/closed", "/slow", "/broken", "/moved"].map((path) => ({ path, component: {} })),
});
router.beforeEach(async (to) => {
  if (to.path === "/closed") return false;
  if (to.path === "/slow") await sleep(20);
  if (to.path === "/broken") throw new Error("guard broke");
  if (to.path === "/moved") return "/a";
});
router.onError(() => {});
await router.push("/");
const kind = (failure) => Object.keys(NavigationFailureType).find((name) => isNavigationFailure(failure, NavigationFailureType[name])) ?? "no failure";
const report = async (label, going) => console.log(label.padEnd(8), (await going.then(kind, (error) => `rejected: ${error.message}`)).padEnd(24), router.currentRoute.value.path);
await report("/a", router.push("/a"));
await report("/a", router.push("/a"));
await report("/closed", router.push("/closed"));
await report("/broken", router.push("/broken"));
await router.push("/");
await report("/moved", router.push("/moved"));
const slow = router.push("/slow");
await router.push("/");
await report("/slow", slow);
```

```text
/a       no failure               /a
/a       duplicated               /a
/closed  aborted                  /a
/broken  rejected: guard broke    /a
/moved   no failure               /a
/slow    cancelled                /
```

Отже:

- **`duplicated`** — уже тут;
- **`aborted`** — вартовий сказав `false`;
- **`cancelled`** — почався **новіший** перехід;
- перенаправлення — **не** невдача: `push` чекає на кінцеву адресу;
- лише справжня помилка відхиляє проміс.

Наслідок для коду: `await router.push("/cart"); closeMenu();` закриє меню й тоді, коли перехід скасовано. Якщо важливо — перевіряйте результат: `if (!(await router.push(to))) closeMenu()`.

## 4. Двоє водночас

Людина клацнула «повільна», а тоді «швидка». Повільна відповідь прийде **пізніше**, і наївний код показав би її поверх швидкої. Маршрутизатор цього не допустить, і ось як:

```text
pendingLocation = остання ціль
після кожного кроку:  чи ціль досі та сама?  ні → «cancelled», вийти
```

Не потрібно нічого зупиняти: старий перехід просто помічає, що застарів. Це загальний прийом проти гонитви — **порівняти себе з останнім**, — і він стане в пригоді в кожному вашому завантаженні.

```js
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: {} }, { path: "/reports", component: {} }, { path: "/cart", component: {} }] });
const log = [];
router.beforeEach(async (to) => {
  if (to.path !== "/reports") return;
  await sleep(20);
  log.push("report data arrived");
});
router.beforeResolve((to) => void log.push(`beforeResolve ${to.path}`));
await router.push("/");
log.length = 0;
router.push("/reports");
await sleep(5);
await router.push("/cart");
await sleep(30);
console.log(log, router.currentRoute.value.path);
```

```text
["beforeResolve /cart", "report data arrived"] /cart
```

До `beforeResolve` повільний не дійшов. Проте **сама робота** завершилася: дані прийшли, запит не скасовано. Якщо вартовий пише в сховище, він запише й після скасування. Писати варто в `beforeResolve` чи після перевірки.

## 5. Помилки

`router.onError` ловить усе, що зламалося під час переходу: виняток у вартовому, невдале завантаження коду. Людина при цьому лишається на **старій** сторінці, а адреса не змінюється (або повертається, якщо тиснули «назад»).

Без обробника помилка потрапить у консоль, а людина побачить, що «кнопка не працює». Мінімум — повідомлення; для зниклого файлу коду — перезавантаження ([08-lazy-scroll-focus.md](08-lazy-scroll-focus.md)).

```js
const message = ref("");
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: { template: "home" } }, { path: "/a", component: () => Promise.reject(new Error("network")) }] });
router.onError((error, to) => (message.value = `could not open ${to.fullPath}: ${error.message}`));
await router.push("/");
await mount({ setup: () => ({ message }), template: `<RouterView /><p role="alert">{{ message }}</p>` }, {}, { plugins: [router] });
await router.push("/a").catch(() => {});
await settle();
console.log(router.currentRoute.value.path, $("[role=alert]").textContent);
```

```text
/ could not open /a: network
```

Помилка в `setup` нової сторінки — **інша** річ: перехід уже завершено, адреса нова. Її ловить `onErrorCaptured` чи `app.config.errorHandler`.

## 6. Показати, що триває

Між кліком і зміною сторінки буває порожня секунда: вантажиться код чи дані. Екран старий, жодного відгуку — людина клацне ще раз. Смужка згори живе на трьох гачках:

```js
const useProgress = (router, delay = 30) => {
  const visible = ref(false);
  let timer;
  const stop = () => {
    clearTimeout(timer);
    visible.value = false;
  };
  router.beforeEach(() => {
    clearTimeout(timer);
    timer = setTimeout(() => (visible.value = true), delay);
  });
  router.afterEach(stop);
  router.onError(stop);
  return visible;
};
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: {} }, { path: "/quick", component: {} }, { path: "/slow", component: async () => (await sleep(80), {}) }] });
await router.push("/");
const visible = useProgress(router);
const seen = [];
watch(visible, (value) => seen.push(value), { flush: "sync" });
await router.push("/quick");
console.log("quick:", seen);
await router.push("/slow");
console.log("slow: ", seen);
```

```text
quick: []
slow:  [true, false]
```

Затримка не прикраса: смужка, що блимає на кожному швидкому переході, дратує дужче за її відсутність. `afterEach` спрацьовує і на невдачі, тож смужка не зависне.

Тонкість: якщо перший перехід скасовано другим, `afterEach` **першого** сховає смужку, хоча другий триває. Надійніше рахувати останню ціль — задача в кінці.

## 7. Кнопка «назад» — особливий випадок

Коли клацають посилання, маршрутизатор спершу питає вартових і лише тоді змінює адресу. «Назад» натискає браузер: адреса змінюється **спочатку**, а вже тоді нам про це кажуть. Отже, якщо вартовий відмовить, маршрутизатор мусить повернути історію вперед.

```js
const router = createRouter({ history: createWebHistory(), routes: [{ path: "/", component: { template: "home" } }, { path: "/edit", component: { template: "edit" } }] });
await router.push("/");
await router.push("/edit");
await mount({ template: `<RouterView />` }, {}, { plugins: [router] });
let locked = true;
const attempts = [];
router.beforeEach((to, from) => {
  attempts.push(`${from.path} → ${to.path}, address already: ${location.pathname}`);
  return !locked;
});
history.back();
await sleep(60);
console.log(attempts, "| now:", location.pathname);
locked = false;
history.back();
await sleep(60);
console.log(location.pathname);
```

```text
["/edit → /, address already: /"] | now: /edit
/
```

Людина на мить бачить в адресі чужий шлях — і він повертається. Це обмеження браузера, а не вада.

## 8. Де що робити

| Задача | Місце | Чому не інше |
|---|---|---|
| вхід, права | `beforeEach` + `meta` | одне місце на всі маршрути, до завантаження коду |
| незбережені зміни | `onBeforeRouteLeave` | знає стан компонента |
| дані, без яких сторінки немає | `beforeEnter` + `update` або `beforeResolve` | перехід зачекає |
| дані, які можна дочекатися на місці | компонент | сторінка з'явиться одразу |
| заголовок, аналітика | `afterEach` | лише за успіху: `if (!failure)` |
| фокус | `afterEach` + `nextTick` | елемент уже є |

Вартові виконуються в контексті застосунку, тож `inject()` і сховища Pinia в них доступні. А `useRoute()` у вартовому дасть **старий** маршрут — беріть аргумент `to`.

## Ключовий приклад: «зберегти зміни?»

Не випустити з форми, доки людина не погодиться.

**Спосіб 1 — `window.confirm`.** Один рядок, працює, вигляд — системний.

**Спосіб 2 — власне вікно.** Вартовий повертає проміс, який виконає кнопка.

**Спосіб 3 — зберігати чернетку й не питати.** Найкраще для людини: нічого не губиться, тож і питати нема про що.

```js
const asking = shallowRef(null);
const ask = () => new Promise((answer) => (asking.value = (value) => ((asking.value = null), answer(value))));
const Edit = {
  setup() {
    const draft = ref("");
    onBeforeRouteLeave(() => !draft.value || ask());
    return { draft, asking };
  },
  template: `<input v-model="draft"><div v-if="asking"><button @click="asking(false)">stay</button><button @click="asking(true)">leave</button></div>`,
};
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/edit", component: Edit }, { path: "/", component: { template: "home" } }] });
await router.push("/edit");
await mount({ template: `<RouterView />` }, {}, { plugins: [router] });
await type("text", "input");
for (const answer of ["stay", "leave"]) {
  const going = router.push("/");
  await sleep(5);
  await click(answer);
  await going;
  console.log(answer, "→", router.currentRoute.value.path);
}
```

```text
stay → /edit
leave → /
```

Жоден із трьох не побачить закриття вкладки: там діє лише `beforeunload`, і текст вікна обирає браузер.

**Урок:** вартовий уміє **чекати**. Будь-яке питання до людини, сервера чи сховища — це проміс, який він поверне.

## Кілька способів зрозуміти

- **Турнікети.** Кожен питає своє; перший, хто сказав «ні», зупиняє. Після останнього — платформа, назад уже не пустять.
- **Транзакція.** Кроки до підтвердження можна відкотити; `afterEach` — після запису.
- **Гонитва з одним призом.** Бігти можуть кілька переходів, фінішує останній, хто стартував.

## Передбачте

1. `beforeEach` без `return`, усередині `router.push("/login")`.

*Міркування:* два переходи водночас: перший стане `cancelled`. Працює випадково; правильно — `return "/login"`.

2. Вартовий повернув `undefined` через забутий `return` перед адресою.

*Міркування:* «далі»: пустить туди, куди не мав. Найтихіша з вад дозволів.

3. `afterEach` повернув `false`.

*Міркування:* нічого: результат ігнорують.

4. Перенаправлення `/a → /b → /a`.

*Міркування:* коло; у розробці маршрутизатор зупиниться після кількох десятків із помилкою «Infinite redirect», у продукті — зависне.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `try/catch` навколо `push`, щоб упіймати скасування | не впіймає | перевірити результат |
| `beforeEnter` для зміни параметра | не спрацює | `onBeforeRouteUpdate` |
| Запит без терміну у вартовому | клік «не працює» | `AbortSignal.timeout` |
| Фокус у `afterEach` без `nextTick` | елемента ще немає | `await nextTick()` |
| Аналітика без `if (!failure)` | рахує скасовані | перевірка |

## Шпаргалка

```text
leave → beforeEach → update → beforeEnter → код → beforeResolve → адреса → afterEach → DOM
```

- Нічого — далі, `false` — ні, адреса — туди, `throw` — `onError`.
- `push` → `undefined` або невдача: `duplicated`, `aborted`, `cancelled`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Який гачок спрацює для `/goods/1 → /goods/2` у компоненті товару?

**2.** Чому `beforeEach` іде до завантаження коду?

**3.** Що виведе?

```js
const r = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: {} }, { path: "/x", component: {}, beforeEnter: () => false }] });
await r.push("/");
const result = await r.push("/x");
console.log(isNavigationFailure(result), isNavigationFailure(result, NavigationFailureType.aborted), result.to.path, r.currentRoute.value.path);
```

### Рівень 2. Розуміння

**4.** Вартовий зробив запит, а людина вже пішла деінде. Чи скасується запит?

**5.** Чому повернення значення краще за `next()`?

**6.** Чому після відмови вартового на «назад» адреса на мить змінюється?

**7.** `await router.push("/a")` завершився, а `document.querySelector("#a-title")` — `null`. Чому таке буває?

### Рівень 3. Застосування

**8.** Виправте смужку з §6, щоб скасований перехід її не ховав.

```js
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: {} }, ...["/a", "/b"].map((path) => ({ path, component: async () => (await sleep(40), {}) }))] });
await router.push("/");
const visible = ref(false);
let current;
router.beforeEach((to) => {
  current = to;
  visible.value = true;
});
router.afterEach((to) => {
  if (to === current) visible.value = false;
});
const log = [];
router.push("/a").then(() => log.push(`a finished, visible: ${visible.value}`));
await sleep(20);
await router.push("/b");
log.push(`b finished, visible: ${visible.value}`);
console.log(log);
```

**9.** Напишіть `withTimeout(guard, ms)`, що не дає вартовому зависнути.

```js
const withTimeout = (guard, ms) => async (...args) => {
  let timer;
  const late = new Promise((_, fail) => (timer = setTimeout(fail, ms, new Error(`guard took over ${ms} ms`))));
  try {
    return await Promise.race([guard(...args), late]);
  } finally {
    clearTimeout(timer);
  }
};
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: {} }, { path: "/a", component: {} }] });
await router.push("/");
router.onError(() => {});
router.beforeEach(withTimeout(() => new Promise(() => {}), 20));
console.log(await router.push("/a").catch((error) => error.message), router.currentRoute.value.path);
```

**10.** Аналітика рахує перегляди. Напишіть так, щоб не рахувала скасованих і повторів через зміну запиту.

```js
const views = [];
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: {} }, { path: "/a", component: {} }, { path: "/no", component: {}, beforeEnter: () => false }] });
router.afterEach((to, from, failure) => {
  if (!failure && to.path !== from.path) views.push(to.path);
});
for (const path of ["/", "/a", "/a?sort=price", "/no"]) await router.push(path);
console.log(views);
```

### Відповіді

1. `onBeforeRouteUpdate`. Ні `leave`, ні `beforeEnter`, ні `onMounted`.

2. Щоб не вантажити сторінку, на яку не пустять.

3. `true true /x /` — невдача знає, куди йшли й звідки.

4. Ні, лише перехід. Запит спиняють окремо через `AbortController`.

5. Функція повертає рівно раз; забути чи повторити неможливо, а TypeScript перевірить вигляд.

6. Браузер рухає історію до того, як повідомить. Маршрутизатор може лише повернути її.

7. Проміс обіцяє маршрут, а не розмітку. Стара сторінка може ще згасати (`out-in`), а нова — показувати каркас до приходу даних. Чекайте на сам елемент або робіть справу в `onMounted` сторінки.

8. `["a finished, visible: true", "b finished, visible: false"]` — той самий прийом «порівняти себе з останнім».

9. `guard took over 20 ms /` — тиша перетворилася на помилку, яку `onError` може показати.

10. `["/a"]` — перший перехід `from` має шлях `/` і `START_LOCATION`, тому головна не порахувалася: порівняйте ще й `from === START_LOCATION`.
