# Спільний стан: навіщо сховище

Кошик потрібен шапці, картці товару й сторінці оформлення. Вони в різних кінцях дерева і спільного батька мають лише в корені. Передавати кошик пропсами крізь п'ятнадцять байдужих компонентів? Тримати в глобальній змінній? Pinia — відповідь, що виросла з обох спроб. Щоб користуватися нею вільно, пройдемо цей шлях від початку і побачимо, яку саме біду лікує кожна її частина.

Пов'язані нотатки: [[Pinia — зміст]], [04-reactivity.md](../04-reactivity.md), [19-composables.md](../composition/19-composables.md), [15-provide-inject.md](../composition/15-provide-inject.md), [11-build-your-own-pinia.md](11-build-your-own-pinia.md).

---

## 1. Спершу — чи треба воно вам

Стан має **власника**, і найкращий власник — найближчий. Спускайтеся цим переліком і спиняйтеся на першому «так»:

1. Потрібен одному компоненту? → `ref` у ньому.
2. Батькові й кільком дітям? → `ref` у батька, пропси й події.
3. Усій гілці (форма, вкладки, таблиця)? → `provide` / `inject`.
4. Має пережити копіювання адреси? → адреса ([06-url-state.md](../router/06-url-state.md)).
5. Це копія даних сервера? → кеш запитів ([06-pinia-async-and-server-state.md](06-pinia-async-and-server-state.md)).
6. Належить **застосунку**: хто ввійшов, кошик, налаштування, чернетка між сторінками? → сховище.

Найчастіша вада сховищ — не технічна: у них кладуть усе. Відкрите меню, текст поля, номер вкладки стають глобальними, живуть після закриття сторінки й перетинаються, коли компонентів двоє.

## 2. Спроба перша: пропси

Кошик у корені, кожен проміжний компонент передає далі. Проміжним він не потрібен, але вони про нього **знають**: зміна форми кошика зачіпає п'ятнадцять файлів. Це зветься протягуванням пропсів, і лікують його не сховищем, а спершу слотами: корінь сам складає дерево й віддає кошик просто тому, кому треба. Сховище потрібне, коли споживачі справді далеко.

## 3. Спроба друга: модуль

У JavaScript модуль виконується раз. Отже, `ref` на верхньому рівні вже спільний:

```js
const items = ref([]);
const useCart = () => ({ items, add: (name) => items.value.push(name) });
const Header = { setup: () => useCart(), template: `<b>{{ items.length }}</b>` };
const Goods = { setup: () => useCart(), template: `<button @click="add('tea')">buy</button>` };
await mount({ render: () => [h(Header), h(Goods)] });
await click("buy");
console.log($("b").textContent);
```

```text
1
```

Працює, і в малому застосунку цього досить. Що не так?

- **Сервер.** Модуль один на процес, а відвідувачів тисяча. Кошик Ганни побачить Борис. Це не теорія, а найважча вада такого підходу.
- **Тести.** Стан лишається між ними: другий тест бачить товари першого.
- **Інструменти.** Ніхто, крім вас, про цей `ref` не знає: немає ні списку сховищ, ні історії змін, ні гарячої заміни коду зі збереженням стану.

`app.mjs`

```js
import { createSSRApp, ref } from "vue";
import { renderToString } from "vue/server-renderer";

const items = ref([]);
const page = (user, goods) => {
  const app = createSSRApp({
    async setup() {
      items.value.push(goods);
      await new Promise((resolve) => setTimeout(resolve, 5));
      return { items, user };
    },
    template: `{{ user }}: {{ items.join() }}`,
  });
  return renderToString(app);
};
console.log(await Promise.all([page("Ann", "tea"), page("Bob", "cup")]));
```

```bash
node app.mjs
```

```text
[ 'Ann: tea,cup', 'Bob: tea,cup' ]
```

Двоє людей, одна змінна — обоє бачать чуже.

## 4. Спроба третя: `provide` у корені

Створімо стан **разом із застосунком** і роздаймо через `provide`. Новий застосунок — новий стан. Сервер і тести врятовано.

```js
const cartKey = Symbol("cart");
const createCart = () => {
  const items = ref([]);
  return { items, add: (name) => items.value.push(name), install: (app) => app.provide(cartKey, { items, add: (name) => items.value.push(name) }) };
};
const Page = { setup: () => inject(cartKey), template: `<button @click="add('tea')">buy</button>{{ items.length }}` };
for (const attempt of [1, 2]) {
  await mount(Page, {}, { plugins: [createCart()] });
  await click("buy");
  console.log(attempt, text());
}
```

```text
1 buy1
2 buy1
```

Лишилося три незручності: треба наперед перелічити всі сховища в корені; вони не можуть легко користуватися одне одним; інструменти досі сліпі. Зробімо **одне** сховище сховищ, що роздається з кореня і створює решту на першу вимогу, за назвою. Це і є Pinia.

## 5. Pinia

```js
const useCart = defineStore("cart", () => {
  const items = ref([]);
  const total = computed(() => items.value.reduce((sum, { price, count }) => sum + price * count, 0));
  const add = (goods) => {
    const found = items.value.find(({ id }) => id === goods.id);
    if (found) found.count++;
    else items.value.push({ ...goods, count: 1 });
  };
  return { items, total, add };
});
const Header = { setup: () => ({ cart: useCart() }), template: `<b>{{ cart.total }}</b>` };
const Goods = { setup: () => ({ cart: useCart() }), template: `<button @click="cart.add({ id: 1, price: 50 })">buy</button>` };
const pinia = createPinia();
await mount({ render: () => [h(Header), h(Goods)] }, {}, { plugins: [pinia] });
await click("buy");
await click("buy");
console.log($("b").textContent, JSON.stringify(pinia.state.value));
```

```text
100 {"cart":{"items":[{"id":1,"price":50,"count":2}]}}
```

Розгляньмо по частинах.

- `createPinia()` — корінь. Тримає карту «назва → сховище» і **весь стан одним деревом** `pinia.state`. Один на застосунок.
- `defineStore("cart", …)` нічого не створює: повертає функцію `useCart`.
- Перший виклик `useCart()` у цьому застосунку виконує опис, решта отримують той самий об'єкт.
- `"cart"` — назва в дереві. Має бути унікальна: дві однакові назви — одне сховище, і переможе те, що викликали першим.

Саме дерево `state` пояснює решту можливостей: його можна серіалізувати на сервері й підняти в браузері, зберегти, показати в інструментах, порівняти до й після.

## 6. Два стилі

Той самий кошик об'єктом:

```js
const useCounter = defineStore("counter", {
  state: () => ({ n: 0, step: 1 }),
  getters: {
    double: (state) => state.n * 2,
  },
  actions: {
    add() {
      this.n += this.step;
    },
  },
});
setActivePinia(createPinia());
const counter = useCounter();
counter.step = 5;
counter.add();
console.log(counter.n, counter.double);
counter.$reset();
console.log(counter.n, counter.step);
```

```text
5 10
0 1
```

| | Об'єктом (option) | Функцією (setup) |
|---|---|---|
| Стан | `state: () => ({…})` | `ref`, `reactive` |
| Обчислене | `getters` | `computed` |
| Дії | `actions`, через `this` | звичайні функції |
| `$reset()` | є | пишете самі |
| Усередині `watch`, інші composables | незручно | природно |
| Приватне | немає | можна, обережно ([04-setup-stores.md](04-setup-stores.md)) |

Другий стиль — звичайний composable, і нового вчити нічого. Перший коротший для простого й не дає забути щось повернути. Обирайте один на проєкт; далі в курсі здебільшого другий, а відмінності першого зазначено.

`state` — **функція**, а не об'єкт, з тієї самої причини, що в §3: кожен застосунок мусить дістати власну копію.

## 7. Звідки це взялося

2014 року Facebook описав **Flux**: дані течуть по колу — дія, сховище, вигляд, — і ніколи назад. Redux додав: стан незмінний, зміна — чиста функція. Vuex переніс це у Vue: `state`, `getters`, `mutations`, `actions`, `modules`.

Правило «міняти лише мутацією» мало причину: інструментам потрібна точка, де видно, **хто** і **що** змінив, а стежити за довільними присвоєннями тодішня реактивність не вміла. Ціна — кожна зміна тричі: дія кличе мутацію, мутація міняє поле, а зв'язує їх рядок `"cart/ADD_ITEM"`, у якому помиляються.

Реактивність Vue 3 бачить будь-яке присвоєння, і церемонія втратила сенс. Pinia прибрала мутації, рядкові назви й вкладені модулі; типи тепер виводяться самі.

| Vuex | Pinia |
|---|---|
| одне сховище з модулями | багато пласких сховищ |
| `commit("cart/ADD", item)` | `cart.add(item)` |
| `mutations` | просто зміна в дії або `$patch` |
| `rootState`, `rootGetters` | викликати інше сховище |
| `namespaced: true` | назва в `defineStore` |
| динамічні модулі | усі ліниві |

Переходять поступово: обидва живуть поруч, модуль за модулем. Спершу ті, від яких ніхто не залежить.

У компонентах старого стилю (Options API) сховища беруть помічниками: `...mapState(useCart, ["total"])` у `computed`, `...mapActions(useCart, ["add"])` у `methods`, `mapWritableState` — для `v-model`.

```js
const useCart = defineStore("cart", () => { const items = ref([]); return { items, note: ref(""), total: computed(() => items.value.length), add: (name) => items.value.push(name) }; });
const Legacy = {
  computed: { ...mapState(useCart, { amount: "total", first: (store) => store.items[0] ?? "none" }), ...mapWritableState(useCart, ["note"]) },
  methods: mapActions(useCart, ["add"]),
  template: `<input v-model="note"><button @click="add('tea')">buy</button>{{ amount }} {{ first }} {{ note }}`,
};
await mount(Legacy, {}, { plugins: [createPinia()] });
await click("buy");
await type("fast", "input");
console.log(text());
```

```text
buy1 tea fast
```

## 8. Що сховище робить за вас

```js
const useCart = defineStore("cart", () => {
  const items = ref([]);
  watch(items, () => log.push("watcher ran"), { deep: true });
  return { items };
});
const log = [];
const Page = { setup: () => ({ cart: useCart() }), template: `{{ cart.items.length }}` };
const shown = ref(true);
await mount({ setup: () => ({ shown }), components: { Page }, template: `<Page v-if="shown" />` }, {}, { plugins: [createPinia()] });
const cart = useCart();
shown.value = false;
await settle();
cart.items.push("tea");
await settle();
console.log(log);
```

```text
["watcher ran"]
```

Сховище вперше викликав компонент, якого вже немає, — а `watch` усередині живий. Звичайний composable завмер би разом із компонентом. Pinia створює сховище у **власній** [області дії](../composition/17-effect-scope.md), прив'язаній до застосунку. Зручно й підступно водночас: підписку, яку ніхто не зніме, сховище триматиме вічно.

## 9. Чотири ознаки, що сховище справжнє

Перш ніж створити файл, дайте відповідь письмово:

1. **Назва-іменник.** `cart`, `session`. Якщо виходить «стан головної сторінки» — це компонент.
2. **Двоє далеких читачів.** Не «можливо колись», а сьогодні.
3. **Є правило.** Кількість не більша за залишок; після виходу порожньо. Стан без правил — змінна.
4. **Відомий кінець.** Коли він порожніє? «Ніколи» — чесна відповідь для теми й тривожна для всього іншого.

Четверте питання найчастіше викриває помилку. Компонент прибирає за собою сам, а сховищу кінець треба **призначити**: вихід людини, оплата, закриття документа. Стан без призначеного кінця — це вада, яку знайдуть через місяць, коли хтось побачить учорашнє.

Корисно й протилежне: сховище, яке вживає одна сторінка, переносять назад у неї. Сховища легко додають і майже ніколи не прибирають; раз на пів року перегляньте список і спитайте про кожне ті самі чотири речі.

## Ключовий приклад: вікно сповіщень

Будь-який компонент має вміти сказати «збережено».

**Спосіб 1 — подія вгору.** Кнопка → форма → сторінка → корінь. Кожен проміжний передає чуже.

**Спосіб 2 — модуль із `ref`.** Просто й працює в браузері; на сервері сповіщення Ганни прочитає Борис.

**Спосіб 3 — сховище.**

```js
const useNotices = defineStore("notices", () => {
  const list = ref([]);
  let id = 0;
  const close = (target) => (list.value = list.value.filter((notice) => notice.id !== target));
  const show = (text, ms = 3000) => {
    const notice = { id: ++id, text };
    list.value.push(notice);
    if (ms) setTimeout(close, ms, notice.id);
    return notice.id;
  };
  return { list, show, close };
});
const Notices = { setup: () => ({ notices: useNotices() }), template: `<output>{{ notices.list.map(({ text }) => text).join(" | ") }}</output>` };
const Form = { setup: () => ({ save: () => useNotices().show("saved", 20) }), template: `<button @click="save">save</button>` };
await mount({ render: () => [h(Form), h("section", h(Notices))] }, {}, { plugins: [createPinia()] });
await click("save");
await click("save");
console.log($("output").textContent);
await sleep(40);
console.log(JSON.stringify($("output").textContent));
```

```text
saved | saved
""
```

**Урок:** сповіщення справді належать застосунку: вони не стосуються місця, звідки їх надіслано. Це і є перевірка на сховище — стан, який не має природного місця в дереві.

## Кілька способів зрозуміти

- **Composable, що виконується раз.** Більше нічого. Звідси випливають і властивості, і пастки.
- **Дошка оголошень під'їзду.** Бачать усі, пишуть через правила. У квартирі — своя.
- **База даних у пам'яті.** Одне дерево, назви-таблиці, дії-процедури, геттери-подання. І ті самі питання: нормалізація, повтори, хто має право писати.

## Передбачте

1. Два файли з `defineStore("cart", …)` і різним вмістом.

*Міркування:* хто викликаний першим, той і є; другий мовчки отримає чуже сховище без своїх полів.

2. `const useCart = defineStore(…)`, `useCart()` ніхто не викликав.

*Міркування:* у `pinia.state` порожньо: сховища створюються ліниво.

3. Дві `createPinia()` на одній сторінці, два застосунки.

*Міркування:* два незалежні кошики. Щоб спільний — передайте обом один корінь.

4. Компонент знищено. Стан?

*Міркування:* лишився. Наступне відкриття сторінки побачить старе — часто саме це й треба, а часто це вада.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Усе в сховищі | глобальні змінні з гарною назвою | найближчий власник |
| `ref` у модулі на сервері | чужі дані | сховище на застосунок |
| `state: { n: 0 }` без функції | помилка, спільний об'єкт | `() => ({ … })` |
| Однакові назви | дивне злиття | унікальні |
| Забути `app.use(pinia)` | `no active Pinia` | до `mount` і до маршрутизатора |

## Шпаргалка

- Одному — `ref`; гілці — `provide`; адресі — адреса; серверові — кеш; застосункові — сховище.
- `createPinia` — на застосунок, `defineStore` — опис, `useX()` — отримати.
- `ref` = стан, `computed` = геттер, функція = дія.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Куди покласти: відкритий рядок таблиці, мову інтерфейсу, сторінку списку, дані товару?

**2.** Скільки разів виконається опис?

```js
let runs = 0;
const useA = defineStore("a", () => (runs++, { n: ref(0) }));
const pinias = [createPinia(), createPinia()];
useA(pinias[0]);
useA(pinias[0]);
useA(pinias[1]);
console.log(runs, useA(pinias[0]) === useA(pinias[1]));
```

**3.** Чому `state` — функція?

### Рівень 2. Розуміння

**4.** Чим сховище відрізняється від `provide` у корені?

**5.** Чому `watch` у сховищі не спиняється зі сторінкою?

**6.** Сайт-візитка без сервера й тестів, два компоненти ділять тему. Чи потрібна Pinia?

### Рівень 3. Застосування

**7.** Напишіть сховище налаштувань обома стилями й переконайтеся, що вони однакові ззовні.

```js
const A = defineStore("a", { state: () => ({ theme: "light" }), getters: { dark: (state) => state.theme === "dark" }, actions: { toggle() { this.theme = this.dark ? "light" : "dark"; } } });
const B = defineStore("b", () => { const theme = ref("light"); const dark = computed(() => theme.value === "dark"); return { theme, dark, toggle: () => (theme.value = dark.value ? "light" : "dark") }; });
setActivePinia(createPinia());
for (const store of [A(), B()]) {
  store.toggle();
  console.log(store.theme, store.dark, JSON.stringify(store.$state));
}
```

**8.** Сторінка «новий відгук» зберігає чернетку в сховищі. Людина вийшла, увійшла інша. Що не так?

**9.** Як довести, що сховище справді потрібне, у наявному проєкті?

### Відповіді

1. Компонент; сховище; адреса; кеш запитів.

2. `2 false` — раз на кожен корінь.

3. Щоб кожен застосунок (тест, запит на сервері) отримав свій об'єкт.

4. Створюється на вимогу, не потребує реєстрації, може кликати інші сховища, видиме інструментам і має єдине дерево стану. Сама роздача всередині — той самий `provide`.

5. Він належить області сховища, а та — застосункові.

6. Ні: `ref` у модулі простіший. Її переваги — про сервер, тести, інструменти й ріст.

7. Вивід:

   ```text
   dark true {"theme":"dark"}
   dark true {"theme":"dark"}
   ```

   Компоненти не побачать різниці; переписати одне на інше можна поступово.

8. Чернетка лишилася: стан пережив і сторінку, і людину. Під час виходу сховища очищають ([05-stores-together.md](05-stores-together.md)).

9. Знайти проміжні компоненти, які передають пропс, не вживаючи його. Якщо їх не лікують слоти — потрібне.
