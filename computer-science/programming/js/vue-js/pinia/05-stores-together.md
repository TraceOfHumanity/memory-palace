# Кілька сховищ разом

Кошик знає ціни товарів, ціни залежать від знижки людини, людина виходить — і все має очиститися. Малі сховища зручні, доки не починають кликати одне одного. Як ділити стан, хто від кого залежить, чому коло залежностей інколи «працює» і як вийти з облікового запису, нічого не забувши?

Пов'язані нотатки: [03-pinia-getters-and-actions.md](03-pinia-getters-and-actions.md), [04-setup-stores.md](04-setup-stores.md), [10-pinia-performance-and-architecture.md](10-pinia-performance-and-architecture.md), [[Pinia — зміст]].

---

## 1. Одне в іншому

```js
setActivePinia(createPinia());
const useUser = defineStore("user", () => ({ name: ref("Ann"), discount: ref(10) }));
const useCart = defineStore("cart", () => {
  const user = useUser();
  const items = ref([{ price: 100 }]);
  const total = computed(() => items.value.reduce((sum, { price }) => sum + price, 0) * (1 - user.discount / 100));
  return { items, total };
});
const cart = useCart();
console.log(cart.total);
useUser().discount = 50;
console.log(cart.total);
```

```text
90
50
```

Нічого особливого: сховище реактивне, `computed` читає його, як будь-що. Виклик `useUser()` стоїть **на початку** опису, до будь-якого `await`.

У стилі об'єкта інше сховище беруть усередині геттера чи дії.

`user` не повертаємо: воно не стан кошика. Повернути — означає покласти всю гілку людини ще й у гілку кошика, а з нею подвоїти передане з сервера.

## 2. Хто від кого залежить

Намалюйте стрілки: `cart → user`, `orders → cart`, `orders → user`. Якщо вони йдуть в один бік, сховища можна читати, перевіряти й видаляти по одному. Якщо коло — вони насправді одне.

```js
const log = [];
const build = (lazy) => {
  setActivePinia(createPinia());
  const useA = defineStore("a", () => {
    const b = useB();
    const name = ref("a");
    return { name, both: lazy ? computed(() => name.value + b.name) : name.value + b.name };
  });
  const useB = defineStore("b", () => {
    const a = useA();
    const name = ref("b");
    return { name, both: lazy ? computed(() => name.value + a.name) : name.value + a.name };
  });
  return [useA().both, useB().both];
};
console.log("read at once:", build(false));
console.log("read later:  ", build(true));
```

```text
read at once: ["ab", "bundefined"]
read later:   ["ab", "ba"]
```

Чому не зациклилося? Pinia кладе сховище в карту **до** виконання опису. Коли `b` просить `a`, дістає вже наявний, але ще **порожній** об'єкт. Прочитати одразу — `undefined`; прочитати згодом, у `computed` чи дії, — усе гаразд.

Тобто коло дозволене, але крихке: хтось перенесе читання на рядок вище — і дістане `bundefined`. Розв'язують його трьома способами:

- **Винести спільне** в третє сховище, від якого залежать обидва.
- **Підняти взаємодію**: функція `checkout()`, що кличе обидва, а вони одне про одного не знають.
- **Об'єднати**, якщо вони змінюються тільки разом.

## 3. Взаємодія — окремо

Оплата зачіпає кошик, замовлення й сповіщення. Чия це дія? Нічия з трьох. Дайте їй власне місце — звичайний composable:

```js
const useCart = defineStore("cart", () => { const items = ref(["tea"]); return { items, clear: () => (items.value = []) }; });
const useOrders = defineStore("orders", () => { const list = ref([]); return { list, place: async (items) => { await sleep(2); if (!items.length) throw new Error("empty cart"); const order = { id: list.value.length + 1, items: [...items] }; list.value.push(order); return order; } }; });
const useNotices = defineStore("notices", () => { const list = ref([]); return { list, show: (text) => list.value.push(text) }; });
const useCheckout = () => {
  const cart = useCart();
  const orders = useOrders();
  const notices = useNotices();
  return async () => {
    try {
      const order = await orders.place(cart.items);
      cart.clear();
      notices.show(`order ${order.id} placed`);
      return order;
    } catch (error) {
      notices.show(error.message);
    }
  };
};
setActivePinia(createPinia());
const checkout = useCheckout();
await checkout();
await checkout();
console.log(useOrders().list, useCart().items, useNotices().list);
```

```text
[{ id: 1, items: ["tea"] }] [] ["order 1 placed", "empty cart"]
```

Кошик не знає про замовлення, замовлення — про сповіщення. Кожне перевіряється окремо, а послідовність читається згори вниз в одному місці. Порівняйте з `watch(() => orders.list, () => cart.clear())` десь у глибині: те саме відбувається, але ніхто не бачить чому.

Вийняти `cart.items` **до** `await` чи після? Тут `place` копіює їх після очікування — якщо людина тим часом додала товар, він потрапить у замовлення, не з'явившись на екрані підтвердження. Надійніше зняти копію на початку: що показали, те й замовили.

## 4. Нормалізація

Той самий товар — у каталозі, «нещодавніх» і кошику. Три копії; ціна змінилася в одній.

```js
setActivePinia(createPinia());
const useGoods = defineStore("goods", () => {
  const byId = ref({});
  const save = (...items) => items.forEach((item) => (byId.value[item.id] = { ...byId.value[item.id], ...item }));
  return { byId, save };
});
const useLists = defineStore("lists", () => {
  const goods = useGoods();
  const ids = ref({ catalog: [], recent: [] });
  const resolve = (name) => computed(() => ids.value[name].map((id) => goods.byId[id]).filter(Boolean));
  const fill = (name, items) => {
    goods.save(...items);
    ids.value[name] = items.map(({ id }) => id);
  };
  return { ids, catalog: resolve("catalog"), recent: resolve("recent"), fill };
});
const lists = useLists();
lists.fill("catalog", [{ id: 1, name: "tea", price: 50 }, { id: 2, name: "cup", price: 90 }]);
lists.fill("recent", [{ id: 1, name: "tea", price: 45 }]);
console.log(lists.catalog.map(({ price }) => price), lists.recent[0] === lists.catalog[0]);
useGoods().byId[1].price = 40;
console.log(lists.catalog[0].price, lists.recent[0].price);
```

```text
[45, 90] true
40 40
```

Правило баз даних: **факт записано один раз**, решта — посилання. `save` зливає, а не замінює: список міг прийти без опису, який сторінка товару вже завантажила.

Ціна — зайвий крок. Для даних, які показують в одному місці, нормалізація — церемонія. І якщо ви нормалізуєте **все** з сервера, ви пишете кеш запитів власноруч — погляньте на наступну нотатку.

## 5. Забути все

Людина вийшла. Сховищ двадцять; дописуючи двадцять перше, про очищення забудуть. Тому його роблять раз, через корінь:

```js
const resettable = ({ store, options, pinia }) => {
  const initial = JSON.stringify(store.$state);
  store.$reset = () => store.$patch((state) => Object.assign(state, JSON.parse(initial)));
  (pinia.resets ??= new Map()).set(store.$id, { reset: store.$reset, keep: options.keep });
};
const resetAll = (pinia) => pinia.resets.forEach(({ reset, keep }) => keep || reset());
const pinia = createPinia();
pinia.use(resettable);
createApp({}).use(pinia);
const useCart = defineStore("cart", () => ({ items: ref([]), coupon: ref("") }));
const useTheme = defineStore("theme", () => ({ name: ref("light") }), { keep: true });
useCart(pinia).items.push("tea");
useCart(pinia).coupon = "SALE";
useTheme(pinia).name = "dark";
resetAll(pinia);
console.log(JSON.stringify(pinia.state.value));
```

```text
{"cart":{"items":[],"coupon":""},"theme":{"name":"dark"}}
```

Тема лишилася: вона належить пристрою, а не людині. За замовчуванням — скидати; лишати — виняток, який пишуть явно.

Пастка: `initial` знімається під час створення. Якщо стан підхоплено з сервера, «початковий» уже містить дані людини. Тоді надійніше власний `$reset` у кожному сховищі, що **обчислює** початок, або найпростіше — перезавантажити сторінку ([07-auth-and-access.md](../router/07-auth-and-access.md), §6).

І чого скидання не зробить: не скасує запит, що вже летить. Відповідь прийде після виходу й запише дані попередньої людини в чисте сховище. Тому дії порівнюють, **для кого** почали:

```js
setActivePinia(createPinia());
const useUser = defineStore("user", () => ({ id: ref(1) }));
const useOrders = defineStore("orders", () => {
  const user = useUser();
  const list = ref([]);
  const load = async (careful) => {
    const owner = user.id;
    await sleep(10);
    if (careful && owner !== user.id) return;
    list.value = [`order of user ${owner}`];
  };
  return { list, load };
});
for (const careful of [false, true]) {
  useUser().id = 1;
  useOrders().list = [];
  const going = useOrders().load(careful);
  useUser().id = null;
  await going;
  console.log(careful ? "careful:" : "naive:  ", useOrders().list);
}
```

```text
naive:   ["order of user 1"]
careful: []
```

## 6. Як ділити

Ділять за **змістом**, а не за сторінками й не за видом даних.

- Погано: `useHomePage`, `useProductPage` — стан сторінки живе довше за неї; дві сторінки потребують одного — копія.
- Погано: `useApi`, `useUi`, `useModals` — у кожному все про все.
- Добре: `useCart`, `useSession`, `useSettings` — назва — іменник, про який говорить замовник.

Перевірка на розмір: чи можете ви одним реченням без «і» сказати, за що відповідає сховище? Чи змінюються його частини з однієї причини? Якщо половина полів ніколи не трапляється в одній дії з другою половиною — це два сховища.

## 7. Події сервера

З'єднання одне (WebSocket, SSE), а стосується воно багатьох: нове замовлення, зміна ціни, повідомлення. Якщо кожне сховище відкриє своє, їх буде десять. Якщо одне сховище-диспетчер знатиме про всіх — усі стрілки зійдуться в ньому.

Розв'язок — перевернути залежність: транспорт нічого не знає про сховища, вони **підписуються** на нього самі.

```js
const createBus = () => {
  const handlers = new Map();
  return {
    on(type, handle) {
      handlers.set(type, (handlers.get(type) ?? new Set()).add(handle));
      return () => handlers.get(type).delete(handle);
    },
    receive: ({ type, ...data }) => handlers.get(type)?.forEach((handle) => handle(data)),
  };
};
const usePrices = defineStore("prices", () => {
  const byId = ref({ 1: { price: 50, version: 1 } });
  onScopeDispose(inject("bus").on("price", ({ id, price, version }) => {
    if (version > (byId.value[id]?.version ?? 0)) byId.value[id] = { price, version };
  }));
  return { byId };
});
const useInbox = defineStore("inbox", () => {
  const unread = ref(0);
  onScopeDispose(inject("bus").on("message", () => unread.value++));
  return { unread };
});
const bus = createBus();
const pinia = createPinia();
createApp({}).provide("bus", bus).use(pinia);
const [prices, inbox] = [usePrices(pinia), useInbox(pinia)];
bus.receive({ type: "price", id: 1, price: 70, version: 3 });
bus.receive({ type: "price", id: 1, price: 60, version: 2 });
bus.receive({ type: "message" });
console.log(prices.byId[1], inbox.unread);
prices.$dispose();
bus.receive({ type: "price", id: 1, price: 1, version: 9 });
console.log(prices.byId[1].price);
```

```text
{ price: 70, version: 3 } 1
70
```

Друга подія прийшла пізніше, але була **старішою**: мережа порядку не обіцяє. `version` від сервера вирішує, що новіше; час прибуття — ні.

Сховища ліниві, тож `inbox` почне слухати лише тоді, коли хтось його викличе. Тому після підключення чи розриву стан спершу **перечитують**, а вже потім покладаються на події: пропущене ніхто не повторить.

## Ключовий приклад: знижка залежить від людини

Кошик має рахувати ціну зі знижкою. Знижка змінюється при вході.

**Спосіб 1 — копія.** `watch(user.discount, (d) => cart.discount = d)`. Другий власник; до першого спрацювання — хибне.

**Спосіб 2 — аргумент.** `cart.total(user.discount)`. Чисто, але кожен викликач мусить пам'ятати.

**Спосіб 3 — кошик читає людину.** `computed` від двох сховищ.

```js
const useUser = defineStore("user", () => ({ discount: ref(0) }));
const useCopy = defineStore("copy", () => {
  const user = useUser();
  const discount = ref(0);
  watch(() => user.discount, (value) => (discount.value = value));
  return { discount, total: computed(() => 100 - discount.value) };
});
const useRead = defineStore("read", () => {
  const user = useUser();
  return { total: computed(() => 100 - user.discount) };
});
setActivePinia(createPinia());
useUser().discount = 20;
console.log("created after sign-in:", useCopy().total, useRead().total);
useUser().discount = 50;
console.log("right after a change: ", useCopy().total, useRead().total);
await nextTick();
console.log("a tick later:         ", useCopy().total, useRead().total);
```

```text
created after sign-in: 100 80
right after a change:  100 50
a tick later:          50 50
```

Копія помилилася двічі: коли створена пізніше і коли прочитана зарано.

**Урок:** зв'язок «завжди дорівнює» — це `computed`. `watch` — для «коли сталося, зроби щось **назовні**».

## Кілька способів зрозуміти

- **Відділи установи.** Кожен має свою шафу. Просять через віконце (дії), у чужу шафу не лізуть, а накази, що стосуються кількох, видає керівник (`checkout`).
- **Таблиці бази.** `cart` посилається на `goods` номером. Каскадне видалення — `resetAll`.
- **Граф.** Вершини — сховища, ребра — `useX()` усередині. Без кіл його можна обійти від листя до кореня — і в тому ж порядку вивчати чужий код.

## Передбачте

1. `useUser()` у дії кошика **після** `await` на сервері.

*Міркування:* активним міг стати корінь іншого запиту. Беріть сховище на початку опису.

2. `return { ...storeToRefs(user), items }`.

*Міркування:* чужий стан потрапить у гілку кошика й приїде двічі; до того ж `$reset` кошика зачепить людину.

3. `cart.$subscribe` у сховищі замовлень.

*Міркування:* працює, але порядок створення раптом важить: замовлення слухають, лише якщо їх хтось викликав.

4. Сховище створили, але ніхто не користується.

*Міркування:* не створили: вони ліниві. Ті, що мусять жити від початку (сесія), викликайте явно в корені.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Читати інше сховище одразу в колі | `undefined` | третє сховище |
| `watch`, щоб тримати рівність | відстає на такт | `computed` |
| Сховище на сторінку | копії | за змістом |
| Скидання списком руками | забудуть нове | через корінь |
| Відповідь після виходу | чужі дані | порівняти власника |

## Шпаргалка

- Інше сховище — на початку опису, не повертати.
- Стрілки в один бік.
- Послідовність із кількох — окрема функція.
- Факт — раз, решта — номери.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Де викликати `useUser()` у сховищі-функції, а де — у сховищі-об'єкті?

**2.** Кошик і бажане мають спільну дію «перенести». Де вона?

**3.** Чому коло з `computed` працює?

### Рівень 2. Розуміння

**4.** Чому `watch` для «очистити кошик після замовлення» гірший за явний виклик?

**5.** Сховище на 900 рядків. З чого почати ділити?

**6.** Коли нормалізація шкодить?

### Рівень 3. Застосування

**7.** Знайдіть кола залежностей автоматично.

```js
const sources = {
  user: `defineStore("user", () => {})`,
  cart: `defineStore("cart", () => { const user = useUser(); const orders = useOrders(); })`,
  orders: `defineStore("orders", () => { const cart = useCart(); })`,
};
const graph = Object.fromEntries(Object.entries(sources).map(([name, code]) => [name, [...code.matchAll(/use([A-Z]\w*)\(/g)].map(([, found]) => found.toLowerCase())]));
const cycles = new Set();
const visit = (name, path) => {
  const seen = path.indexOf(name);
  if (seen >= 0) return void cycles.add([...path.slice(seen)].sort().join(" ↔ "));
  graph[name]?.forEach((next) => visit(next, [...path, name]));
};
Object.keys(graph).forEach((name) => visit(name, []));
console.log(graph, [...cycles]);
```

**8.** Переробіть оплату з §3 так, щоб замовлялося те, що людина бачила, а товар, доданий під час запиту, лишився в кошику.

```js
setActivePinia(createPinia());
const useCart = defineStore("cart", () => { const items = ref([{ id: 1 }, { id: 2 }]); return { items, remove: (ids) => (items.value = items.value.filter(({ id }) => !ids.includes(id))) }; });
const cart = useCart();
const sent = [];
const checkout = async () => {
  const ids = cart.items.map(({ id }) => id);
  await sleep(5);
  sent.push(ids);
  cart.remove(ids);
};
const going = checkout();
cart.items.push({ id: 3 });
await going;
console.log(sent, cart.items);
```

**9.** Дві вкладки браузера мають різні кошики. Чия це турбота?

### Відповіді

1. На початку опису; усередині геттера чи дії.

2. У третьому місці — функції, що кличе обидва, — або в тому, звідки переносять, якщо залежність уже є.

3. Читання відкладено до моменту, коли обидва описи завершено.

4. Причина й наслідок у різних файлах; порядок і помилки не видно; спрацює й тоді, коли список змінився з іншої причини, наприклад завантажився.

5. Випишіть, які поля змінює кожна дія. Групи, що не перетинаються, — майбутні сховища.

6. Дані показують в одному місці, не змінюють, вони приходять цілими: покажчики лише додають кроків і місць для помилки.

7. `{ user: [], cart: ["user", "orders"], orders: ["cart"] } ["cart ↔ orders"]` — у проєкті те саме зробить правило лінтера про циклічні імпорти, якщо кожне сховище у своєму файлі.

8. `[[1, 2]] [{ id: 3 }]` — копія на початку й прибирання **саме цих** номерів, а не `clear()`.

9. Не сховищ: їхня пам'ять окрема. Потрібен спільний власник — сервер або сховище браузера зі сповіщенням ([07-pinia-plugins.md](07-pinia-plugins.md)).
