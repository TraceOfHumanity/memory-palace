# Pinia: спільний стан застосунку

Кошик потрібен шапці, сторінці товару й оформленню. Стан, що належить **застосунку**, а не гілці дерева, кладуть у сховище. Pinia — офіційне: по суті composable, який виконується один раз, з іменем, інструментами й підтримкою сервера.

Пов'язані нотатки: [19-composables.md](composition/19-composables.md), [15-provide-inject.md](composition/15-provide-inject.md), [17-effect-scope.md](composition/17-effect-scope.md).

## 1. Сховище

```js
const useCart = defineStore("cart", () => {
  const items = ref([]);
  const total = computed(() => items.value.reduce((sum, item) => sum + item.price * item.count, 0));
  const add = (goods) => {
    const found = items.value.find((item) => item.id === goods.id);
    if (found) found.count++;
    else items.value.push({ ...goods, count: 1 });
  };
  return { items, total, add };
});
const Header = { setup: () => ({ cart: useCart() }), template: `<b>{{ cart.total }}</b>` };
const Goods = {
  setup: () => ({ cart: useCart() }),
  template: `<button @click="cart.add({ id: 1, price: 50 })">buy</button>`,
};
await mount({ render: () => [h(Header), h(Goods)] }, {}, { plugins: [createPinia()] });
await click("buy");
await click("buy");
console.log($("b").textContent);
```

```text
100
```

`ref` — стан, `computed` — геттери, функції — дії. Перше `useCart()` створює, решта отримують те саме. Живе у [відокремленій області](composition/17-effect-scope.md): не зникне з компонентом.

**Поверніть увесь стан**: `ref`, що не потрапив у `return`, не побачать ні інструменти, ні сервер, ні додатки.

Другий стиль — об'єктом:

```js
setActivePinia(createPinia());
const useCounter = defineStore("counter", {
  state: () => ({ n: 0 }),
  getters: { double: (state) => state.n * 2 },
  actions: {
    add(by = 1) {
      this.n += by;
    },
  },
});
const counter = useCounter();
counter.add(5);
console.log(counter.n, counter.double);
counter.$reset();
console.log(counter.n);
```

```text
5 10
0
```

Коротший для простого, а `$reset` є лише в ньому. Перший гнучкіший: усередині можна `watch` і будь-який composable.

## 2. Розібрати

Сховище — `reactive`-об'єкт. Отже, та сама пастка:

```js
setActivePinia(createPinia());
const useUser = defineStore("user", () => {
  const name = ref("Ann");
  const rename = (value) => (name.value = value);
  return { name, rename };
});
const user = useUser();
const { name: copy, rename } = user;
const { name } = storeToRefs(user);
rename("Bob");
console.log(copy, name.value, user.name);
```

```text
Ann Bob Bob
```

Стан і геттери — через `storeToRefs`, дії — напряму. Або просто `user.name` скрізь.

## 3. Змінювати

```js
setActivePinia(createPinia());
const useForm = defineStore("form", () => ({ a: ref(1), b: ref(1), list: ref([]) }));
const form = useForm();
let calls = 0;
form.$subscribe((mutation, state) => (calls++, console.log(mutation.type, JSON.stringify(state))), {
  flush: "sync",
});
form.a = 2;
form.$patch({ a: 3, b: 3 });
form.$patch((state) => {
  state.list.push("x");
  state.b++;
});
```

```text
direct {"a":2,"b":1,"list":[]}
patch object {"a":3,"b":3,"list":[]}
patch function {"a":3,"b":4,"list":["x"]}
```

Можна прямо, можна `$patch` — одна подія на кілька змін. Краще — **дією** зі змістовною назвою: правила в одному місці, а в інструментах видно «addToCart», а не «items змінилося».

`$onAction` стежить за діями — для журналу, заміру, показу помилок:

```js
setActivePinia(createPinia());
const useApi = defineStore("api", () => ({
  load: async (id) => {
    await sleep(5);
    if (!id) throw new Error("no id");
    return `goods ${id}`;
  },
}));
const api = useApi();
api.$onAction(({ name, args, after, onError }) => {
  console.log("start", name, args);
  after((result) => console.log("done", result));
  onError((error) => console.log("failed", error.message));
});
await api.load(5);
await api.load(0).catch(() => {});
```

```text
start load [5]
done goods 5
start load [0]
failed no id
```

## 4. Одне сховище в іншому

```js
setActivePinia(createPinia());
const useUser = defineStore("user", () => ({ discount: ref(0.5) }));
const useCart = defineStore("cart", () => {
  const user = useUser();
  const sum = ref(100);
  const total = computed(() => sum.value * (1 - user.discount));
  return { sum, total };
});
console.log(useCart().total);
useUser().discount = 0.1;
console.log(useCart().total);
```

```text
50
90
```

Два, що читають одне одного під час створення, — коло. Викликайте `useOther()` всередині дії або винесіть спільне в третє.

## 5. Поза компонентом

`useCart()` мусить знати, **яка** це Pinia. У компоненті — від застосунку; у модулі, що виконався раніше за `app.use(pinia)`, — нізвідки. Тому викликайте всередині функцій, а не вгорі файла:

```js
const useAuth = defineStore("auth", () => ({ user: ref(null) }));
try {
  useAuth();
} catch (error) {
  console.log(error.message.split("\n")[0]);
}
const guard = () => useAuth().user !== null;
setActivePinia(createPinia());
console.log(guard());
```

```text
[🍍]: "getActivePinia()" was called but there was no active Pinia. Are you trying to use a store before calling "app.use(pinia)"?
false
```

## 6. Додаток: зберегти в браузері

```js
const persist = ({ store, options }) => {
  if (!options.persist) return;
  const saved = localStorage.getItem(store.$id);
  if (saved) store.$patch(JSON.parse(saved));
  store.$subscribe((mutation, state) => localStorage.setItem(store.$id, JSON.stringify(state)), {
    flush: "sync",
  });
};
const useTheme = defineStore("theme", () => ({ dark: ref(false) }), { persist: true });
const visit = () => {
  const pinia = createPinia().use(persist);
  createApp({}).use(pinia);
  setActivePinia(pinia);
  return useTheme();
};
visit().dark = true;
console.log("next visit:", visit().dark);
```

```text
next visit: true
```

Не зберігайте токенів і чужих персональних даних, а разом зі станом пишіть **версію**: після оновлення форма зміниться.

## 7. Тест

```js
const useCounter = defineStore("counter", () => {
  const n = ref(0);
  return { n, add: () => n.value++ };
});
for (const label of ["first", "second"]) {
  setActivePinia(createPinia());
  const counter = useCounter();
  counter.add();
  console.log(label, counter.n);
}
```

```text
first 1
second 1
```

Свіжа Pinia перед кожним тестом — і вони не заважають одне одному. Для компонентів — `createTestingPinia` з `@pinia/testing`.

## 8. Чи потрібне сховище

| Стан | Дім |
|---|---|
| одного компонента | `ref` у ньому |
| батька й дітей | пропси, події |
| піддерева: форма, вкладки | `provide` |
| сторінка, фільтр | адреса |
| **дані сервера** | бібліотека запитів (TanStack Query, Pinia Colada) |
| кошик, сеанс, налаштування | **Pinia** |

Товари зі списку в сховищі — це саморобний кеш: доведеться самому вигадувати, коли він застарів.

## Кілька способів зрозуміти

**1. Дошка оголошень у під'їзді.** Бачать усі, пише той, хто має дозвіл (дія). У квартирі — своя.

**2. Composable з пам'яттю.** `useMouse()` щоразу новий, `useCart()` — один на застосунок. Різниця лише в цьому.

### Ключовий приклад: спільний лічильник — трьома способами

```js
const moduleCount = ref(0);
const useModule = () => ({ n: moduleCount, add: () => moduleCount.value++ });
const useStore = defineStore("n", () => {
  const n = ref(0);
  return { n, add: () => n.value++ };
});
const Provided = Symbol("n");
const visitor = async (name, setup, plugins = []) => {
  const Leaf = { setup, template: `<button @click="add">{{ n }}</button>` };
  const app = createApp({
    setup() {
      const n = ref(0);
      provide(Provided, { n, add: () => n.value++ });
      return () => h(Leaf);
    },
  });
  plugins.forEach((plugin) => app.use(plugin));
  const host = document.createElement("div");
  app.mount(host);
  const before = host.textContent;
  host.querySelector("button").click();
  await nextTick();
  return `${name}: ${before} → ${host.textContent}`;
};
const fromStore = () => {
  const store = useStore();
  return { ...storeToRefs(store), add: store.add };
};
for (const name of ["Ann", "Bob"]) {
  console.log(
    await visitor(`module  ${name}`, useModule),
    "|",
    await visitor(`provide ${name}`, () => inject(Provided)),
    "|",
    await visitor(`pinia   ${name}`, fromStore, [createPinia()]),
  );
}
```

```text
module  Ann: 0 → 1 | provide Ann: 0 → 1 | pinia   Ann: 0 → 1
module  Bob: 1 → 2 | provide Bob: 0 → 1 | pinia   Bob: 0 → 1
```

Уявіть, що це сервер, а Анна й Боб — два відвідувачі.

- **Стан у модулі** — Боб бачить натискання Анни. У браузері непомітно, на сервері — витік.
- **`provide`** ✓ — окремий на застосунок; без інструментів.
- **Pinia** ✓ — окремий на застосунок, з історією змін, додатками, тестами.

**Урок:** «спільний» завжди означає «спільний **для кого**».

### Передбачте

1. `const { total } = useCart()`. 2. Два `defineStore` з однаковим `id`. 3. `cart.total = 5`, де `total` — `computed`.

*Міркування:* 1 — копія числа. 2 — отримаєте те, що створено першим. 3 — попередження, без зміни.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| розбирання без `storeToRefs` | копія | `storeToRefs` |
| `useStore()` вгорі модуля | немає активної Pinia | усередині функції |
| `ref` не повернуто | губиться на сервері | повернути все |
| усе у сховищі | глобальна каша | найближчий дім |
| відповіді API в сховищі | ручний кеш | бібліотека запитів |

## Шпаргалка

```text
defineStore("id", () => { ref · computed · функції; return усе })
const { state } = storeToRefs(store)      const { action } = store
$patch · $reset (об'єктний стиль) · $subscribe · $onAction
app.use(createPinia())      тест: setActivePinia(createPinia())
```

## Задачі для закріплення

### Рівень 1

**1.** Чи те саме сховище?

```js
setActivePinia(createPinia());
const u = defineStore("a", () => ({ n: ref(0) }));
console.log(u() === u());
```

**2.** Улюблені товари.

```js
setActivePinia(createPinia());
const u = defineStore("fav", () => {
  const ids = ref(new Set());
  return { ids, toggle: (i) => ids.value.delete(i) || ids.value.add(i), has: (i) => ids.value.has(i) };
});
const f = u();
f.toggle(1);
f.toggle(2);
f.toggle(1);
console.log(f.has(1), f.has(2), f.ids.size);
```

**3.** `$reset` у функціональному стилі.

```js
setActivePinia(createPinia());
const u = defineStore("a", () => {
  const n = ref(0);
  return { n, $reset: () => (n.value = 0) };
});
const s = u();
s.n = 5;
s.$reset();
console.log(s.n);
```

**4.** Геттер з параметром.

```js
setActivePinia(createPinia());
const u = defineStore("g", () => {
  const l = ref([{ id: 1, n: "tea" }]);
  const by = computed(() => new Map(l.value.map((x) => [x.id, x])));
  return { l, get: (id) => by.value.get(id) };
});
console.log(u().get(1).n);
```

### Рівень 2

**5.** Оптимістичне видалення з поверненням.

```js
setActivePinia(createPinia());
const u = defineStore("l", () => {
  const l = ref([1, 2, 3]);
  const del = async (id, api) => {
    const old = l.value;
    l.value = old.filter((x) => x !== id);
    try {
      await api(id);
    } catch {
      l.value = old;
    }
  };
  return { l, del };
});
const s = u();
const p = s.del(2, async () => {
  await sleep(1);
  throw 0;
});
const a = [...s.l];
await p;
console.log(a, [...s.l]);
```

**6.** Скільки запитів, якщо п'ять компонентів просять одне?

```js
setActivePinia(createPinia());
let n = 0;
const u = defineStore("u", () => {
  const user = ref(null);
  let p;
  return {
    user,
    load: () =>
      (p ??= (async () => {
        n++;
        await sleep(5);
        user.value = "Ann";
      })()),
  };
});
await Promise.all(Array.from({ length: 5 }, () => u().load()));
console.log(n, u().user);
```

**7.** Вийти з облікового запису: очистити всі сховища.

```js
const p = createPinia();
setActivePinia(p);
const mk = (id) =>
  defineStore(id, () => {
    const n = ref(0);
    return { n, $reset: () => (n.value = 0) };
  });
const all = ["a", "b"].map((i) => mk(i)());
all.forEach((s) => (s.n = 5));
for (const s of all) s.$reset();
console.log(all.map((s) => s.n));
```

### Рівень 3

**8.** Vuex у старому проєкті. Чи переходити?

**9.** Одне велике сховище чи багато малих?

### Відповіді

1. `true`

2. `false true 1`

3. `0`

4. `tea`

5. `[1, 3] [1, 2, 3]`

6. `1 Ann`

7. `[0, 0]`

   Надійніше — перевантажити сторінку після виходу: у пам'яті точно нічого не лишиться.

8. Нові сховища — на Pinia, вони живуть поруч. Старі переносити тоді, коли їх і так міняєте: мутації зникають, модулі стають окремими сховищами.

9. Малі, за справами: кошик, сеанс, налаштування. Вони вантажаться з тими сторінками, яким потрібні, і їх легше перевіряти.
