# Типи й тести сховищ

Сховище — місце, де живуть правила, тож саме його варто перевіряти найретельніше, а його типи бачить увесь застосунок. Добра новина: і те, й те майже безплатне. Погана: «майже» — це порожній масив, що став `never[]`, і підставне сховище, у якому тест перевіряє сам себе.

Пов'язані нотатки: [04-setup-stores.md](04-setup-stores.md), [13-vue-typescript.md](../13-vue-typescript.md), [15-vue-ecosystem.md](../15-vue-ecosystem.md), [[TypeScript — зміст]], [[Vitest — зміст]], [[Pinia — зміст]].

---

## 1. Типи виводяться

```ts
import { defineStore } from "pinia";
import { computed, ref } from "vue";

const useCart = defineStore("cart", () => {
  const items = ref([]);
  const coupon = ref(null);
  const total = computed(() => items.value.length);
  return { items, coupon, total };
});
const cart = useCart();
cart.items.push({ id: 1 });
cart.coupon = "SALE";
cart.total = 5;
```

```text
11: Argument of type '{ id: number; }' is not assignable to parameter of type 'never'.
12: Type '"SALE"' is not assignable to type 'null'.
13: Cannot assign to 'total' because it is a read-only property.
```

Компілятор вивів тип із **початкового** значення: порожній масив — «масив нічого», `null` — завжди `null`. Тому порожнє підписують:

```ts
import { defineStore, storeToRefs } from "pinia";
import { computed, ref } from "vue";

interface Item {
  id: number;
  name: string;
  price: number;
  count: number;
}

const useCart = defineStore("cart", () => {
  const items = ref<Item[]>([]);
  const coupon = ref<string | null>(null);
  const total = computed(() => items.value.reduce((sum, { price, count }) => sum + price * count, 0));
  const add = (item: Omit<Item, "count">, count = 1) => void items.value.push({ ...item, count });
  return { items, coupon, total, add };
});
type CartStore = ReturnType<typeof useCart>;

const cart = useCart();
cart.add({ id: 1, name: "tea", price: 50 });
cart.add({ id: 1, name: "tea" });
const { total } = storeToRefs(cart);
total.value.toFixed(2);
const showTotal = (store: Pick<CartStore, "total">) => store.total.toFixed(2);
showTotal({ total: 5 });
```

```text
22: Argument of type '{ id: number; name: string; }' is not assignable to parameter of type 'Omit<Item, "count">'.
```

Останні рядки — корисна звичка: функція просить не все сховище, а **частину**, яку вживає. У тесті їй досить `{ total: 5 }`.

У стилі об'єкта є дві пастки: геттер, що читає інший через `this`, мусить **вказати тип результату** — інакше компілятор ходить по колу; а стан із порожніми полями підписують через інтерфейс:

```ts
import { defineStore } from "pinia";

interface State {
  prices: number[];
}
const useCart = defineStore("cart", {
  state: (): State => ({ prices: [] }),
  getters: {
    sum: (state) => state.prices.reduce((a, b) => a + b, 0),
    label(): string {
      return `${this.sum.toFixed(2)} UAH`;
    },
  },
  actions: {
    add(price: number) {
      this.prices.push(price);
      this.total = 1;
    },
  },
});
useCart().label.toUpperCase();
```

```text
17: Property 'total' does not exist on type '{ add(price: number): void; } & { prices: number[]; }  …
```

## 2. Типи для додатків

Додаток додав властивість — TypeScript про неї не знає. Розширюють три інтерфейси: властивості, стан і власні поля опису:

```ts
import { createPinia, defineStore, type PiniaPluginContext } from "pinia";
import { ref, type Ref } from "vue";

declare module "pinia" {
  export interface PiniaCustomProperties {
    createdAt: number;
  }
  export interface DefineStoreOptionsBase<S, Store> {
    persist?: { pick: (keyof S)[] };
  }
}
const plugin = ({ options }: PiniaPluginContext) => {
  options.persist?.pick.forEach((name) => String(name));
  return { createdAt: Date.now() };
};
createPinia().use(plugin);
const useA = defineStore("a", { state: () => ({ n: 0, token: "" }), persist: { pick: ["n"] } });
useA().createdAt.toFixed();
const useB = defineStore("b", { state: () => ({ n: 0 }), persist: { pick: ["m"] } });
```

```text
19: No overload matches this call.
```

`keyof S` ловить одруківку в назві поля — ту саму, через яку кошик «інколи не зберігався».

Оголошення глобальне: `createdAt` матимуть **усі** сховища в типах, навіть якщо додаток пропустив якесь. Якщо властивість є не завжди — пишіть її необов'язковою.

## 3. Тестувати саме сховище

Сховище — логіка без вигляду: компоненти не потрібні.

```js
const useCart = defineStore("cart", () => {
  const items = ref([]);
  const add = (id) => {
    const found = items.value.find((item) => item.id === id);
    if (found) found.count = Math.min(found.count + 1, 3);
    else items.value.push({ id, count: 1 });
  };
  return { items, add, size: computed(() => items.value.reduce((sum, { count }) => sum + count, 0)) };
});
const tests = {
  "adds a new item"(cart) {
    cart.add(1);
    return cart.size === 1;
  },
  "joins the same item"(cart) {
    cart.add(1);
    cart.add(1);
    return cart.items.length === 1 && cart.size === 2;
  },
  "stops at three"(cart) {
    for (let i = 0; i < 9; i++) cart.add(1);
    return cart.size === 3;
  },
};
const run = (beforeEach) => Object.entries(tests).map(([name, test]) => (beforeEach?.(), `${test(useCart()) ? "ok  " : "FAIL"} ${name}`));
setActivePinia(createPinia());
console.log(run().join("\n"));
console.log("— a new pinia before each —");
console.log(run(() => setActivePinia(createPinia())).join("\n"));
```

```text
ok   adds a new item
FAIL joins the same item
ok   stops at three
— a new pinia before each —
ok   adds a new item
ok   joins the same item
ok   stops at three
```

Уся підготовка — `beforeEach(() => setActivePinia(createPinia()))`. Без неї тести ділять один кошик, і результат залежить від порядку: перший запуск це й показав.

Що варто перевіряти: **правила** (межі, повтори, порожнє), переходи стану асинхронних дій, скидання. Що не варто: що `ref` — реактивний, а `n++` збільшує на один.

## 4. Підмінити запити

Найгірший спосіб — підміняти модулі. Найкращий — дати залежність ззовні ([04-setup-stores.md](04-setup-stores.md), §4):

```js
const useOrders = defineStore("orders", () => {
  const api = inject("api");
  const list = ref([]);
  const status = ref("idle");
  const load = async () => {
    status.value = "loading";
    try {
      list.value = await api.orders();
      status.value = "ready";
    } catch {
      status.value = "failed";
    }
  };
  return { list, status, load };
});
const setup = (api) => {
  const pinia = createPinia();
  createApp({}).provide("api", api).use(pinia);
  return useOrders(pinia);
};
let answer;
const held = setup({ orders: () => new Promise((resolve) => (answer = resolve)) });
const going = held.load();
const during = held.status;
answer(["tea"]);
await going;
console.log(during, "→", held.status, held.list);
const broken = setup({ orders: async () => { throw new Error("503"); } });
await broken.load();
console.log(broken.status);
```

```text
loading → ready ["tea"]
failed
```

Проміс, який виконує **тест**, робить проміжний стан видимим без жодних затримок. Тест, що чекає `setTimeout(50)`, колись упаде на повільній машині.

## 5. `createTestingPinia`: компонент без справжніх дій

Компонент показує кошик і кличе `checkout`. Справжня дія піде в мережу; нам важить лише, що її викликано. Пакет `@pinia/testing` дає корінь, де дії підмінено:

```js
import { createTestingPinia } from "@pinia/testing";
import { mount } from "@vue/test-utils";
const useCart = defineStore("cart", () => {
  const items = ref([]);
  const total = computed(() => items.value.length * 50);
  const checkout = async () => {
    throw new Error("network in a test");
  };
  return { items, total, checkout };
});
const CartPage = { setup: () => ({ cart: useCart() }), template: `<b>{{ cart.total }}</b><button :disabled="!cart.items.length" @click="cart.checkout()">pay</button>` };
const createSpy = (run) => {
  const spy = (...args) => (spy.calls.push(args), run?.(...args));
  spy.calls = [];
  return spy;
};
const render = (options) => mount(CartPage, { global: { plugins: [createTestingPinia({ createSpy, ...options })] } });
const empty = render();
console.log("empty:", empty.get("button").attributes("disabled") !== undefined);
const page = render({ initialState: { cart: { items: ["tea", "cup"] } } });
const cart = useCart();
console.log("total:", page.get("b").text());
await page.get("button").trigger("click");
console.log("checkout calls:", cart.checkout.calls.length);
cart.total = 999;
await nextTick();
console.log("getter overridden:", page.get("b").text());
```

```text
empty: true
total: 100
checkout calls: 1
getter overridden: 999
```

- `initialState` — стан за назвами сховищ.
- Дії — шпигуни, що нічого не роблять. `stubActions: false` — виконуються, але рахуються; можна перелічити, які підмінити.
- Геттери можна **присвоїти** — лише в тестовому корені; `undefined` поверне обчислення.
- У Vitest і Jest із глобальними функціями `createSpy` не потрібен; інакше передайте `createSpy: vi.fn`.

Коли справжнє, а коли підставне? Підставне — перевірити **компонент**: що показав, що викликав. Але такий тест не знає, чи робить дія щось розумне. Якщо дія дешева — беріть справжнє сховище з підставними **запитами**: один тест охопить і вигляд, і правило. Підміняють межу із зовнішнім світом, а не власний код.

## 6. Властивості замість прикладів

У сховищі є твердження, істинні **завжди**: кількість не від'ємна, сума дорівнює сумі рядків, скасування повертає попереднє. Їх перевіряють випадковими послідовностями дій:

```js
const create = (buggy) => defineStore("cart", () => {
  const items = ref({});
  const size = ref(0);
  const add = (id) => {
    items.value[id] = (items.value[id] ?? 0) + 1;
    size.value++;
  };
  const remove = (id) => {
    if (!buggy && !items.value[id]) return;
    size.value--;
    if (--items.value[id] === 0) delete items.value[id];
  };
  const clear = () => ((items.value = {}), (size.value = 0));
  return { items, size, add, remove, clear };
})(createPinia());
const random = (seed) => () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
const check = (buggy) => {
  for (let seed = 1; seed <= 200; seed++) {
    const next = random(seed);
    const cart = create(buggy);
    const steps = [];
    for (let i = 0; i < 20; i++) {
      const name = ["add", "remove", "clear"][Math.floor(next() * 2.1)];
      const id = Math.floor(next() * 3);
      cart[name](id);
      steps.push(`${name}(${name === "clear" ? "" : id})`);
      const counts = Object.values(cart.items);
      if (counts.some((count) => !(count > 0)) || counts.reduce((a, b) => a + b, 0) !== cart.size) return `seed ${seed}: ${steps.slice(-3).join(", ")}`;
    }
  }
  return "200 runs are fine";
};
console.log(check(true));
console.log(check(false));
```

```text
seed 1: add(0), remove(2)
200 runs are fine
```

`seed` робить випадковість відтворюваною: невдалий прогін можна повторити й налагодити. Жоден із написаних руками прикладів не вилучав товару, якого немає, — а люди з двома вкладками роблять це щодня.

До речі, сама вада підказує кращу будову: `size` — обчислюване, і як `computed` воно не могло б розійтися.

## Ключовий приклад: «додати в кошик» — три тести

Кнопка на картці товару додає його, шапка показує кількість.

**Спосіб 1 — підставна дія.** Кнопка викликала `add(7)`. Чи зросла кількість — невідомо.

**Спосіб 2 — лише сховище.** `add(7)` збільшує. Чи викликає її кнопка — невідомо.

**Спосіб 3 — справжнє сховище, два компоненти, жодної підміни.**

```js
import { createTestingPinia } from "@pinia/testing";
import { mount } from "@vue/test-utils";
const useCart = defineStore("cart", () => {
  const ids = ref([]);
  return { ids, size: computed(() => ids.value.length), add: (id) => ids.value.push(id) };
});
const Card = { props: ["id"], setup: () => ({ cart: useCart() }), template: `<button @click="cart.add(id)">add</button>` };
const BrokenCard = { ...Card, template: `<button @click="cart.add">add</button>` };
const Header = { setup: () => ({ cart: useCart() }), template: `<b>{{ cart.size }} {{ cart.ids[0] }}</b>` };
const spy = () => Object.assign((...args) => spy.calls.push(args), {});
spy.calls = [];
for (const component of [Card, BrokenCard]) {
  const name = component === Card ? "good card:  " : "broken card:";
  spy.calls = [];
  const alone = mount(component, { props: { id: 7 }, global: { plugins: [createTestingPinia({ createSpy: spy })] } });
  await alone.get("button").trigger("click");
  const both = mount({ render: () => [h(component, { id: 7 }), h(Header)] }, { global: { plugins: [createPinia()] } });
  await both.get("button").trigger("click");
  console.log(name, "called:", spy.calls.length === 1, "| header:", both.get("b").text() === "1 7");
}
```

```text
good card:   called: true | header: true
broken card: called: true | header: false
```

Зламана картка передала в `add` **подію** замість номера: перевірка «викликано» цього не помітила.

**Урок:** підміна перевіряє, що ви покликали; справжнє — що подіяло. Якщо справжнє дешеве, підміна лише ховає помилки.

## Кілька способів зрозуміти

- **Тип — креслення, тест — випробування.** Креслення скаже, що деталь не тієї форми; що міст тримає — лише вантаж.
- **Шов.** Підміняти треба там, де ваш код торкається чужого: мережа, час, сховище браузера. Усередині швів немає — нема чого й розпорювати.

## Передбачте

1. `setActivePinia` раз на файл, а не перед кожним тестом.

*Міркування:* тести пов'язані порядком; `test.only` поводитиметься інакше, ніж увесь набір.

2. `createTestingPinia()` і тест самої дії `checkout`.

*Міркування:* перевіряєте порожню підміну. Потрібно `stubActions: false` або звичайний корінь.

3. `const store = useCart()` у тесті **до** монтування.

*Міркування:* залежить: `createTestingPinia` робить себе активним одразу, звичайний корінь — лише через `app.use` або `setActivePinia`.

4. `ref<Item[]>()` без значення.

*Міркування:* тип `Item[] | undefined`: кожне читання вимагатиме перевірки.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `ref([])` у TypeScript | `never[]` | `ref<Item[]>([])` |
| Один корінь на всі тести | залежність від порядку | `beforeEach` |
| Підмінити все | тест самого себе | підміняти мережу |
| Чекати `setTimeout` | то зелено, то червоно | керований проміс |
| Геттер через `this` без типу | помилка компілятора по колу | `label(): string` |

## Шпаргалка

- `ReturnType<typeof useCart>` — тип сховища; `Pick` — частина.
- `PiniaCustomProperties`, `DefineStoreOptionsBase` — для додатків.
- Сховище: `setActivePinia(createPinia())`; компонент: `createTestingPinia({ initialState })`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Як описати тип стану «товар або ще немає»?

**2.** Що робить `stubActions: false`?

**3.** Який рядок підготовки потрібен тестові сховища без компонентів?

### Рівень 2. Розуміння

**4.** Чому краще `Pick<CartStore, "total">`, ніж `CartStore`, у параметрі функції?

**5.** Тест компонента з підставними діями зелений, а в продукті кнопка не діє. Як таке можливо?

**6.** Навіщо випадковим тестам відоме зерно?

### Рівень 3. Застосування

**7.** Опишіть стан завантаження так, щоб неможливі поєднання не компілювалися.

```ts
type Loaded<T> = { status: "idle" } | { status: "loading" } | { status: "ready"; data: T } | { status: "failed"; message: string };
const show = (state: Loaded<string[]>) => {
  if (state.status === "ready") return state.data.join();
  if (state.status === "failed") return state.data;
  return "…";
};
const wrong: Loaded<string[]> = { status: "loading", message: "503" };
```

**8.** Перевірте, що `$reset` справді повертає початковий стан після будь-яких дій.

```js
const make = (shared) => {
  const initial = { tags: ["new"] };
  const fresh = () => (shared ? { ...initial } : structuredClone(initial));
  return defineStore("f", () => { const data = ref(fresh()); return { data, tag: (name) => data.value.tags.push(name), $reset: () => (data.value = fresh()) }; })(createPinia());
};
for (const shared of [true, false]) {
  const store = make(shared);
  const before = JSON.stringify(store.$state);
  store.tag("x");
  store.$reset();
  console.log(shared ? "shared object:" : "fresh object: ", JSON.stringify(store.$state) === before);
}
```

**9.** Як перевірити додаток збереження?

### Відповіді

1. `ref<Item | null>(null)`.

2. Дії виконуються насправді, але за ними стежать шпигуни.

3. `setActivePinia(createPinia())` перед кожним.

4. Видно, що саме потрібно, і в тесті досить простого об'єкта.

5. Підміна прийняла будь-які аргументи. Перевіряйте їх або беріть справжню дію.

6. Щоб повторити невдачу й закріпити її звичайним тестом.

7. Вивід:

   ```text
   4: Property 'data' does not exist on type '{ status: "failed"; message: string; }'.
   7: Object literal may only specify known properties, and 'message' does not exist in type '{ status: "loading"; }'.
   ```

   Об'єднання за `status`: даних у невдачі немає, і компілятор це знає.

8. Вивід:

   ```text
   shared object: false
   fresh object:  true
   ```

   Неглибока копія ділить масив `tags`: скидання повертає зіпсований зразок.

9. Справжній корінь із `createApp({}).use(pinia)`, підставне сховище браузера (об'єкт із `getItem`, `setItem`, `removeItem`), і випадки: порожньо, зіпсовано, стара версія, запис кидає помилку.
