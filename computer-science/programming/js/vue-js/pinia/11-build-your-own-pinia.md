# Власна Pinia

Півтори сотні рядків — і зникає вся магія: чому `store.n` без `.value`, звідки `$patch` знає про одну зміну, як сховище знаходить свій корінь і чому неповернутий `ref` губиться. Пишемо з нуля, перевіряючи кожен крок на відомих уже дивинах.

Пов'язані нотатки: [04-setup-stores.md](04-setup-stores.md), [02-pinia-state.md](02-pinia-state.md), [17-effect-scope.md](../composition/17-effect-scope.md), [10-build-your-own-router.md](../router/10-build-your-own-router.md), [[Pinia — зміст]].

---

## 1. Корінь і реєстр

Почнімо з чотирьох речей: карта сховищ, дерево стану, область дії й спосіб знайти корінь.

```js
const key = Symbol("store root");
let active;
const createRoot = () => {
  const scope = effectScope(true);
  const root = { state: scope.run(() => ref({})), stores: new Map(), scope, install: (app) => ((active = root), app.provide(key, root)) };
  return root;
};
const define = (id, setup) => () => {
  const root = (hasInjectionContext() && inject(key, null)) || active;
  if (!root) throw new Error("no root");
  if (!root.stores.has(id)) root.stores.set(id, reactive(root.scope.run(setup)));
  return root.stores.get(id);
};
const useCart = define("cart", () => {
  const items = ref([]);
  return { items, size: computed(() => items.value.length), add: (name) => items.value.push(name) };
});
const Header = { setup: () => ({ cart: useCart() }), template: `<b>{{ cart.size }}</b>` };
const Goods = { setup: () => ({ cart: useCart() }), template: `<button @click="cart.add('tea')">buy</button>` };
await mount({ render: () => [h(Header), h(Goods)] }, {}, { plugins: [createRoot()] });
await click("buy");
console.log($("b").textContent);
```

```text
1
```

Менше двадцяти рядків — і це вже **робоче** сховище. `reactive` довкола об'єкта з `ref`-ами розгортає їх: ось і вся таємниця зниклого `.value`.

`effectScope(true)` — відокремлена область: `computed` і `watch` належать кореневі, а не компоненту, який прийшов першим.

Лишилося `root.state`: воно порожнє. Сховища працюють, але дерева немає — отже, ні сервера, ні збереження.

## 2. Повна версія

`own.js`

```js
import { computed, effectScope, hasInjectionContext, inject, isReactive, isRef, markRaw, nextTick, reactive, ref, toRaw, toRef, watch } from "vue";

const rootKey = Symbol("store root");
let active;

const isState = (value) => (isRef(value) && !value.effect) || (isReactive(value) && !isRef(value));
const isPlain = (value) => Object.prototype.toString.call(value) === "[object Object]" && !isRef(value);

const merge = (target, patch) => {
  for (const [name, value] of Object.entries(patch)) {
    if (isPlain(target[name]) && isPlain(value)) merge(target[name], value);
    else target[name] = value;
  }
};

export const setActive = (root) => (active = root);

export const createRoot = () => {
  const scope = effectScope(true);
  const plugins = [];
  const root = markRaw({
    state: scope.run(() => ref({})),
    stores: new Map(),
    plugins,
    scope,
    app: undefined,
    use: (plugin) => (plugins.push(plugin), root),
    install(app) {
      root.app = app;
      setActive(root);
      app.provide(rootKey, root);
    },
  });
  return root;
};

const fromOptions = ({ state = () => ({}), getters = {}, actions = {} }, id) => (root) => {
  root.state.value[id] ??= state();
  const refs = Object.fromEntries(Object.keys(root.state.value[id]).map((name) => [name, toRef(root.state.value[id], name)]));
  const self = () => root.stores.get(id);
  const computeds = Object.fromEntries(Object.entries(getters).map(([name, get]) => [name, computed(() => get.call(self(), self()))]));
  return { ...refs, ...computeds, ...actions };
};

const createStore = (id, setup, root, options) => {
  const saved = root.state.value[id];
  const subscribers = new Set();
  const actionSubscribers = new Set();
  let scope;
  let listening = false;
  let ticket;

  const wrap = (name, run) =>
    function (...args) {
      setActive(root);
      const after = [];
      const failed = [];
      actionSubscribers.forEach((listen) => listen({ name, args, store, after: (fn) => after.push(fn), onError: (fn) => failed.push(fn) }));
      const succeed = (value) => (after.forEach((fn) => fn(value)), value);
      const fail = (error) => {
        failed.forEach((fn) => fn(error));
        throw error;
      };
      let result;
      try {
        result = run.apply(store, args);
      } catch (error) {
        fail(error);
      }
      return result instanceof Promise ? result.then(succeed, fail) : succeed(result);
    };

  const store = reactive({
    $id: id,
    $patch(change) {
      listening = false;
      if (typeof change === "function") change(root.state.value[id]);
      else merge(root.state.value[id], change);
      const mine = (ticket = Symbol());
      nextTick(() => mine === ticket && (listening = true));
      subscribers.forEach((listen) => listen({ storeId: id, type: typeof change === "function" ? "patch function" : "patch object" }, root.state.value[id]));
    },
    $subscribe(listen, { flush } = {}) {
      subscribers.add(listen);
      const stop = scope.run(() => watch(() => root.state.value[id], (state) => listening && listen({ storeId: id, type: "direct" }, state), { deep: true, flush }));
      return () => (subscribers.delete(listen), stop());
    },
    $onAction: (listen) => (actionSubscribers.add(listen), () => actionSubscribers.delete(listen)),
    $dispose() {
      scope.stop();
      subscribers.clear();
      actionSubscribers.clear();
      root.stores.delete(id);
    },
  });
  root.stores.set(id, store);

  const inApp = (run) => (root.app ? root.app.runWithContext(run) : run());
  const result = inApp(() => root.scope.run(() => (scope = effectScope()).run(() => setup(root))));
  root.state.value[id] ??= {};
  for (const [name, value] of Object.entries(result)) {
    if (typeof value === "function") result[name] = wrap(name, value);
    else if (isState(value)) {
      if (saved && !options && name in saved) {
        if (isRef(value)) value.value = saved[name];
        else merge(value, saved[name]);
      }
      if (!options) root.state.value[id][name] = value;
    }
  }
  Object.assign(toRaw(store), result);
  Object.defineProperty(store, "$state", { get: () => root.state.value[id], set: (state) => store.$patch((current) => Object.assign(current, state)) });
  if (options) store.$reset = () => store.$patch((state) => Object.assign(state, options.state()));
  for (const plugin of root.plugins) Object.assign(store, scope.run(() => plugin({ store, root, options })));
  listening = true;
  return store;
};

export const defineOwnStore = (id, definition) => {
  const options = typeof definition === "function" ? undefined : definition;
  return (given) => {
    const root = given ?? (hasInjectionContext() ? inject(rootKey, null) : null) ?? active;
    if (!root) throw new Error(`No active root for "${id}"`);
    setActive(root);
    return root.stores.get(id) ?? createStore(id, options ? fromOptions(options, id) : definition, root, options);
  };
};

export const toRefsOf = (store) => Object.fromEntries(Object.entries(toRaw(store)).filter(([, value]) => isRef(value) || isReactive(value)).map(([name]) => [name, toRef(store, name)]));
```

Перевірмо обидва стилі, дерево й підписки:

```js
import { createRoot, defineOwnStore, toRefsOf } from "./own.js";
const root = createRoot();
createApp({}).use(root);
const useCart = defineOwnStore("cart", () => {
  const items = ref([]);
  const form = reactive({ coupon: "" });
  return { items, form, size: computed(() => items.value.length), add: async (name) => (await sleep(1), items.value.push(name)) };
});
const useCounter = defineOwnStore("counter", { state: () => ({ n: 1 }), getters: { double: (state) => state.n * 2, next() { return this.double + 1; } }, actions: { add() { this.n++; } } });
const cart = useCart();
const counter = useCounter();
const log = [];
cart.$onAction(({ name, args, after }) => after((result) => log.push(`${name}(${args}) → ${result}`)));
cart.$subscribe(({ type }, state) => log.push(`${type}: ${state.items.length}`));
await cart.add("tea");
await nextTick();
cart.$patch({ form: { coupon: "SALE" } });
cart.$patch((state) => state.items.push("cup", "pot"));
await nextTick();
console.log(log);
counter.add();
console.log(counter.n, counter.double, counter.next, JSON.stringify(root.state.value));
counter.$reset();
const { size } = toRefsOf(cart);
cart.$state = { items: ["only"] };
console.log(counter.n, size.value, Object.keys(toRefsOf(cart)));
```

```text
["direct: 1", "add(tea) → 1", "patch object: 1", "patch function: 3"]
2 4 5 {"cart":{"items":["tea","cup","pot"],"form":{"coupon":"SALE"}},"counter":{"n":2}}
1 1 ["items", "form", "size"]
```

## 3. Рішення, варті уваги

**Один `ref` у двох місцях.** `root.state.value[id][name] = value` кладе в дерево **сам `ref`**, а не його значення; `reactive` його розгортає. Тому `store.items`, `store.$state.items` і `root.state.value.cart.items` — ті самі двері. Синхронізувати нічого.

**Дія ставить свій корінь активним.** `setActive(root)` на початку — захист для сервера: сховище, викликане всередині дії, візьме правильний корінь. Після `await` — вже ні, і це не виправити ззовні ([08-pinia-ssr.md](08-pinia-ssr.md)).

**`listening` і `ticket`.** `$patch` сповіщає сам і має не дати `watch` сповістити вдруге про те саме. Вимикаємо слухання, вмикаємо в наступному такті — але лише якщо за цей час не було новішого `$patch`. Той самий прийом «чи я ще останній», що й у маршрутизаторі.

**У карту — до опису.** `root.stores.set(id, store)` стоїть **перед** `setup`. Саме тому коло залежностей не зациклюється, а дає порожнє сховище ([05-stores-together.md](05-stores-together.md)).

**`isState`.** `computed` — теж `ref`; відрізняємо за внутрішнім полем `effect`. Справжня Pinia робить майже те саме.

## 4. Перевірка дивинами

Найкращий тест копії — ті самі пастки:

```js
import { createRoot, defineOwnStore, setActive } from "./own.js";
const pairs = {
  pinia: { make: () => { const pinia = createPinia(); createApp({}).use(pinia); return { use: pinia, state: pinia.state }; }, define: defineStore },
  own: { make: () => { const root = createRoot(); createApp({}).use(root); return { use: root, state: root.state }; }, define: defineOwnStore },
};
for (const [name, { make, define }] of Object.entries(pairs)) {
  const answers = [];
  const root = make();
  const useA = define("a", () => { const hidden = ref(1); const n = ref(0); return { n, sum: computed(() => hidden.value + n.value), add: () => (hidden.value++, n.value++) }; });
  const a = useA(root.use);
  const { n } = a;
  a.add();
  answers.push(n, a.sum, JSON.stringify(root.state.value));
  a.$dispose();
  const again = useA(root.use);
  answers.push(again === a, again.n, again.sum);
  const useLeft = define("left", () => { const right = useRight(); return { name: ref("L"), seen: right.name }; });
  const useRight = define("right", () => { const left = useLeft(); return { name: ref("R"), seen: String(left.name) }; });
  answers.push(useLeft(root.use).seen, useRight(root.use).seen);
  const next = make();
  next.state.value = { a: { n: 5 } };
  answers.push(useA(next.use).n);
  console.log(name.padEnd(6), answers.join(" | "));
}
```

```text
pinia  0 | 3 | {"a":{"n":1}} | false | 1 | 2 | R | undefined | 5
own    0 | 3 | {"a":{"n":1}} | false | 1 | 2 | R | undefined | 5
```

Рядки однакові — копія відтворила й завмерле розбирання, і загублений `hidden` (сума після повторного створення почалася з 1), і порожнього сусіда в колі.

## 5. Додатки за десять рядків

```js
import { createRoot, defineOwnStore } from "./own.js";
const storage = new Map();
const persist = ({ store }) => {
  const saved = storage.get(store.$id);
  if (saved) store.$patch(JSON.parse(saved));
  store.$subscribe((_, state) => storage.set(store.$id, JSON.stringify(state)));
  return { $saved: Boolean(saved) };
};
const open = () => {
  const root = createRoot().use(persist);
  createApp({}).use(root);
  return defineOwnStore("cart", () => ({ items: ref([]) }))(root);
};
const first = open();
first.items.push("tea");
await nextTick();
const second = open();
console.log(first.$saved, second.$saved, JSON.stringify(second.items));
```

```text
false true ["tea"]
```

## 6. Чого бракує

| Наша | Pinia |
|---|---|
| `skipHydrate`, `hydrate` | є |
| гаряча заміна, DevTools | половина її коду — саме це |
| `$subscribe` знімається з компонентом | є, `detached` — виняток |
| `$onAction` знімається з компонентом | є |
| помічник `action` | є |
| типи | найскладніша частина всієї бібліотеки |

Остання — чесне нагадування: сама ідея вміщається на сторінку, а вивести тип сховища з опису так, щоб `this` у діях знав про геттери, — місяці праці.

## Ключовий приклад: один `ref` чи копія

Як покласти стан у дерево?

**Спосіб 1 — скопіювати значення.** `state[id][name] = value.value`. Число в дереві завмерло.

**Спосіб 2 — копія і `watch` в обидва боки.** Відстає на такт, а якщо за цей такт змінили обидва боки — одну зміну буде втрачено мовчки.

**Спосіб 3 — сам `ref`.**

```js
const ways = {
  copy: (tree, name, source) => (tree[name] = source.value),
  watch: (tree, name, source) => {
    tree[name] = source.value;
    watch(source, (value) => (tree[name] = value));
    watch(() => tree[name], (value) => (source.value = value));
  },
  "same ref": (tree, name, source) => (tree[name] = source),
};
for (const [name, link] of Object.entries(ways)) {
  const tree = reactive({});
  const n = ref(1);
  link(tree, "n", n);
  n.value = 2;
  const forward = tree.n;
  tree.n = 3;
  const back = n.value;
  await nextTick();
  console.log(name.padEnd(9), "store → tree:", forward, "| tree → store:", back, "| a tick later:", tree.n, n.value);
}
```

```text
copy      store → tree: 1 | tree → store: 2 | a tick later: 3 2
watch     store → tree: 1 | tree → store: 2 | a tick later: 2 2
same ref  store → tree: 2 | tree → store: 3 | a tick later: 3 3
```

**Урок:** не синхронізуйте дві копії, якщо можна покласти **ту саму** річ у два місця. Це коротше, і розійтися нічому.

## Кілька способів зрозуміти

- **Реєстр із фабриками.** `defineStore` — рецепт, корінь — комора: перший раз готують, далі беруть готове.
- **Фасад.** `store` — зручна обкладинка; під нею `ref`-и, дерево й область. `$patch`, `$subscribe`, `$onAction` — три способи звернутися до обкладинки.

## Передбачте

1. `effectScope()` без `true` у корені, `createRoot()` усередині компонента.

*Міркування:* корінь помре разом із компонентом.

2. `Object.assign(store, result)` замість `toRaw(store)`.

*Міркування:* `ref`-и ляжуть так само, а от із полів `reactive({…})` запис крізь обгортку зніме реактивність: `toRefsOf` не впізнав би `form`. Pinia саме тому присвоює ще й сирому об'єктові.

3. Прибрати `ticket`.

*Міркування:* два `$patch` у сусідніх тактах: перший увімкне слухання зарано, і друга зміна прийде двічі.

4. Назва `"__proto__"` для сховища.

*Міркування:* `state.value["__proto__"]` — прототип, а не власне поле. Від чужих рядків у назвах — `Object.create(null)` або `Map`.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Значення в дереві замість `ref` | розійдеться | сам `ref` |
| `setup` до запису в карту | нескінченна рекурсія в колі | спершу в карту |
| `computed` у стані | приїде з сервера числом | відрізнити |
| Одна область на всі сховища | `$dispose` спинить усе | своя вкладена |

## Шпаргалка

- Корінь = карта + дерево + область.
- `reactive({ n: ref })` → `store.n`.
- Сортування: функція → обгорнути; `ref` → у дерево.
- `$patch` → змінити, сповістити, приглушити `watch`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чому `store.n` не потребує `.value`?

**2.** Навіщо корінь передають через `provide`, якщо є змінна `active`?

**3.** Що зміниться без `scope.run` навколо `setup`?

### Рівень 2. Розуміння

**4.** Чому в стилі об'єкта стан кладуть у дерево **раніше**, ніж роблять `ref`-и?

**5.** Чому `$subscribe` робить і `watch`, і запис у `subscribers`?

**6.** Чим `wrap` допоможе знайти ваду «хто викликав»?

### Рівень 3. Застосування

**7.** Додайте `$reset` сховищам-функціям, не змінюючи `own.js`.

```js
import { createRoot, defineOwnStore } from "./own.js";
const resettable = ({ store }) => {
  if (store.$reset) return;
  const initial = JSON.stringify(store.$state);
  return { $reset: () => store.$patch((state) => Object.assign(state, JSON.parse(initial))) };
};
const root = createRoot().use(resettable);
createApp({}).use(root);
const store = defineOwnStore("a", () => ({ list: ref(["x"]) }))();
store.list.push("y");
store.$reset();
console.log(JSON.stringify(store.list));
```

**8.** Зробіть, щоб підписка зникала разом із компонентом.

```js
import { createRoot, defineOwnStore } from "./own.js";
const subscribeHere = (store, listen) => {
  const stop = store.$subscribe(listen);
  if (getCurrentScope()) onScopeDispose(stop);
  return stop;
};
const root = createRoot();
const useA = defineOwnStore("a", () => ({ n: ref(0) }));
let heard = 0;
const shown = ref(true);
const Child = { setup: () => (subscribeHere(useA(), () => heard++), () => "") };
await mount({ setup: () => () => (shown.value ? h(Child) : null) }, {}, { plugins: [root] });
useA(root).n++;
await settle();
shown.value = false;
await settle();
useA(root).n++;
await settle();
console.log(heard);
```

**9.** Чому вивести типи для стилю об'єкта складніше, ніж для функції?

### Відповіді

1. `store` — `reactive`, а він розгортає `ref`-и у властивостях.

2. Два застосунки на сторінці чи багато запитів на сервері: `active` один на всіх, `provide` — свій у кожного.

3. `computed` і `watch` прив'яжуться до компонента, який покликав першим, і спиняться з ним.

4. `toRef` дивиться в дерево: джерело — воно. У стилі функції навпаки: джерело — ваш `ref`, його кладуть у дерево.

5. Прямі зміни ловить `watch`, згруповані `$patch` сповіщає сам — одразу й з позначкою виду.

6. Усі виклики йдуть крізь одну точку: `console.trace` у `$onAction` покаже слід кожного.

7. `["x"]` — додаток бачить сховище одразу після створення — найкраща мить для знімка.

8. `1` — `getCurrentScope` відрізняє виклик у компоненті від виклику будь-де. Так само робить Pinia.

9. У функції тип — просто тип результату. В об'єкті `this` у діях має знати стан, геттери й самі дії, які ще описуються: потрібне `ThisType` і виведення по частинах.
