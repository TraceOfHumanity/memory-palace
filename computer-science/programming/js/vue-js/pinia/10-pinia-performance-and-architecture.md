# Швидкість і будова

«Pinia гальмує» — майже завжди не Pinia. Сховище саме нічого не малює: воно лише сповіщає тих, хто **прочитав**. Гальмує те, що читають забагато, обчислюють повторно або поклали в реактивне те, що ніколи не зміниться. Друга половина нотатки — про інше сповільнення: коли через рік ніхто не розуміє, де що лежить.

Пов'язані нотатки: [02-pinia-state.md](02-pinia-state.md), [05-stores-together.md](05-stores-together.md), [12-vue-performance.md](../12-vue-performance.md), [15-vue-ecosystem.md](../15-vue-ecosystem.md), [[Pinia — зміст]].

---

## 1. Хто перемалюється

Vue стежить за кожною прочитаною **властивістю**, а не за сховищем. Компонент, що читає `cart.coupon`, не помітить зміни `cart.items`:

```js
const renders = {};
const count = (name) => (renders[name] = (renders[name] ?? 0) + 1);
const useCart = defineStore("cart", () => {
  const items = ref([{ id: 1, count: 1 }, { id: 2, count: 1 }]);
  const coupon = ref("");
  return { items, coupon, size: computed(() => items.value.length) };
});
const view = (name, read) => ({ setup() { const cart = useCart(); return () => (count(name), h("i", read(cart))); } });
const views = {
  coupon: view("coupon", (cart) => cart.coupon),
  "size getter": view("size getter", (cart) => cart.size),
  "whole list": view("whole list", (cart) => JSON.stringify(cart.items)),
  "$state": view("$state", (cart) => JSON.stringify(cart.$state)),
};
await mount({ render: () => Object.values(views).map((component) => h(component)) }, {}, { plugins: [createPinia()] });
const cart = useCart();
const change = async (label, run) => {
  Object.keys(renders).forEach((name) => (renders[name] = 0));
  run();
  await nextTick();
  console.log(label.padEnd(15), Object.entries(renders).filter(([, times]) => times).map(([name]) => name).join(", "));
};
await change("coupon", () => (cart.coupon = "SALE"));
await change("count of one", () => cart.items[0].count++);
await change("new item", () => cart.items.push({ id: 3, count: 1 }));
await change("list replaced", () => (cart.items = [...cart.items]));
```

```text
coupon          coupon, $state
count of one    whole list, $state
new item        size getter, whole list, $state
list replaced   whole list, $state
```

Останній рядок — найповчальніший. Масив замінили таким самим за змістом: `size` перерахувався, дістав те саме число — і компонент **не** перемалювався. Геттер працює фільтром: гасить зміни, які для читача нічого не змінюють.

Тому `const cart = useCart()` у кожному рядку таблиці не коштує майже нічого. Селекторів, як у Redux, не потрібно: їхню роботу робить реактивність.

## 2. Вибраний рядок

Класика: тисяча рядків, кожен порівнює себе з `store.selectedId`. Вибір змінився — перемалювалася **тисяча**.

```js
let renders = 0;
const useTable = defineStore("table", () => {
  const selected = ref(0);
  const flags = shallowRef(new Map());
  const flag = (id) => {
    if (!flags.value.has(id)) flags.value.set(id, ref(id === selected.value));
    return flags.value.get(id);
  };
  const select = (id) => {
    flag(selected.value).value = false;
    flag(id).value = true;
    selected.value = id;
  };
  return { selected, select, flag };
});
const rows = {
  "compare in render": { props: ["id"], setup(props) { const table = useTable(); return () => (renders++, h("i", table.selected === props.id ? "x" : "")); } },
  "computed in row": { props: ["id"], setup(props) { const table = useTable(); const on = computed(() => table.selected === props.id); return () => (renders++, h("i", on.value ? "x" : "")); } },
  "flag per row": { props: ["id"], setup(props) { const on = useTable().flag(props.id); return () => (renders++, h("i", on.value ? "x" : "")); } },
};
for (const [name, Row] of Object.entries(rows)) {
  await mount({ render: () => Array.from({ length: 1000 }, (_, id) => h(Row, { id, key: id })) }, {}, { plugins: [createPinia()] });
  renders = 0;
  useTable().select(500);
  await nextTick();
  console.log(name.padEnd(18), "renders:", renders);
}
```

```text
compare in render  renders: 1000
computed in row    renders: 2
flag per row       renders: 2
```

`computed` у рядку — правильна відповідь майже завжди: тисяча дешевих порівнянь замість тисячі рендерів. Прапорець на рядок прибирає й порівняння, але це вже власний механізм, який треба супроводжувати. Вживайте, коли виміряли, а не про всяк випадок.

Ще простіше — порівнювати в батьку й передавати `:selected="id === table.selected"`: рядки, чий пропс не змінився, Vue пропустить.

## 3. Гаряча петля

Кожне читання крізь `reactive` проходить через Proxy. Раз — непомітно; мільйон разів у циклі — відчутно. Виймайте потрібне **до** циклу:

```js
setActivePinia(createPinia());
const useData = defineStore("data", () => ({ list: ref(Array.from({ length: 200000 }, (_, i) => ({ v: i % 7 }))), factor: ref(3) }));
const store = useData();
const ways = {
  "store in the loop": () => { let sum = 0; for (let i = 0; i < store.list.length; i++) sum += store.list[i].v * store.factor; return sum; },
  "values before": () => { const { factor } = store; const list = toRaw(store.list); let sum = 0; for (let i = 0; i < list.length; i++) sum += list[i].v * factor; return sum; },
};
const median = (run) => Array.from({ length: 9 }, () => { const start = performance.now(); run(); return performance.now() - start; }).sort((a, b) => a - b)[4];
const time = Object.fromEntries(Object.entries(ways).map(([name, run]) => [name, median(run)]));
console.log("same answer:", new Set(Object.values(ways).map((run) => run())).size === 1, "| at least 10 times faster:", time["store in the loop"] / time["values before"] > 10);
```

```text
same answer: true | at least 10 times faster: true
```

`toRaw` дає сирий масив: швидко, але читання **не відстежується**. У дії це саме те, що треба; у геттері — вада: він не дізнається про зміни. Там беріть `shallowRef` ([02-pinia-state.md](02-pinia-state.md)), і обидві проблеми зникнуть.

## 4. Багато змін поспіль

Тисяча `push` підряд — один рендер: Vue збирає їх до кінця такту. Але підписники `flush: "sync"`, глибокі `watch` і геттери, прочитані **між** змінами, рахуватимуть тисячу разів:

```js
setActivePinia(createPinia());
let runs = 0;
const useLog = defineStore("log", () => {
  const lines = ref([]);
  const errors = computed(() => (runs++, lines.value.filter(({ bad }) => bad).length));
  const slow = (list) => list.forEach((line) => errors.value < 100 && lines.value.push(line));
  const fast = (list) => {
    let free = 100 - errors.value;
    lines.value.push(...list.filter(({ bad }) => free > 0 && (free -= bad ? 1 : 0, true)));
  };
  return { lines, errors, slow, fast };
});
const incoming = Array.from({ length: 500 }, (_, i) => ({ bad: i % 2 === 1 }));
for (const name of ["slow", "fast"]) {
  setActivePinia(createPinia());
  runs = 0;
  const log = useLog();
  log[name](incoming);
  console.log(name, "lines:", log.lines.length, "| getter runs:", runs);
}
```

```text
slow lines: 200 | getter runs: 201
fast lines: 200 | getter runs: 1
```

Якщо потік приходить із мережі швидше, ніж малює екран, складайте в звичайний масив і переносьте в сховище раз на кадр.

## 5. Розмір і завантаження

Сховище потрапляє в той шматок коду, звідки його імпортують. Сховище звітів, яке вживає лише лінива сторінка звітів, приїде з нею. Доки хтось не збере всі в `stores/index.js` і не імпортує звідти кошик у шапку: одним рядком — усі сховища в головному файлі.

Збирач може викинути зайве, якщо файл не має побічних дій, але надійніше імпортувати **прямо**: `import { useCart } from "@/features/cart/store"`.

## 6. Будова папок

Тека `stores/` на сорок файлів каже про застосунок одне: у ньому є сховища. За змістом — каже, **про що** він:

```text
src/
  features/
    cart/
      store.ts
      api.ts
      CartPage.vue
      CartBadge.vue
      index.ts          → useCart, CartBadge
    session/
    orders/
  shared/               → кнопки, дати, клієнт запитів
```

Правила, на яких це тримається:

1. Чужу теку вживають лише через її `index.ts`: що там не названо — нутрощі.
2. `shared` не знає про `features`.
3. Стрілки між `features` — без кіл.

Їх перевіряє лінтер (`no-restricted-imports`, `import/no-cycle`), а не пам'ять рецензента.

## 7. Хто має право писати

Сховище відкрите: будь-хто може `cart.items = []`. У команді з трьох досить домовленості; у більшій — інструмент:

| Засіб | Строгість |
|---|---|
| домовленість «стан — діями» | на рецензії |
| додаток-попереджувач ([07-pinia-plugins.md](07-pinia-plugins.md)) | під час розробки |
| повертати `computed` замість `ref` + внутрішнє сховище | під час виконання |
| лінтер `pinia/…` чи власне правило | у CI |

Не починайте з найсуворішого. Заборона прямого присвоєння коштує `setTheme`, `setLanguage`, `setCompact` — сорок рядків, які нічого не захищають, бо правила там немає.

## 8. Скільки коштує саме сховище

Чи варто ділити стан на дрібніші сховища заради швидкості? Виміряймо, за що взагалі платять:

```js
const count = 300;
const median = (run) => Array.from({ length: 7 }, () => { const start = performance.now(); run(); return performance.now() - start; }).sort((a, b) => a - b)[3];
const fields = (from, to) => Object.fromEntries(Array.from({ length: to - from }, (_, i) => [`f${from + i}`, ref(0)]));
const big = defineStore("big", () => fields(0, count));
const small = Array.from({ length: count }, (_, i) => defineStore(`small${i}`, () => fields(i, i + 1)));
const create = { "one big": () => big(createPinia()), "300 small": () => { const pinia = createPinia(); small.forEach((use) => use(pinia)); } };
const time = Object.fromEntries(Object.entries(create).map(([name, run]) => [name, median(run)]));
console.log("creating 300 small stores takes under 50 ms:", time["300 small"] < 50, "| one big is cheaper:", time["one big"] < time["300 small"]);
const pinia = createPinia();
const store = big(pinia);
const lookup = median(() => { for (let i = 0; i < 10000; i++) big(pinia); });
console.log("10000 lookups take under 20 ms:", lookup < 20, store.f0);
```

```text
creating 300 small stores takes under 50 ms: true | one big is cheaper: true
10000 lookups take under 20 ms: true 0
```

Навіть триста сховищ — непомітні на тлі одного рендеру. Отже, межі сховищ — питання **змісту**, а не продуктивності, і сперечатися про них варто мовою предмета, а не мілісекунд.

## 9. Пошук причин

| Симптом | Перше, що перевірити |
|---|---|
| завмерле значення | розібрали без `storeToRefs` |
| дві копії стану | дві версії Pinia у `node_modules`; різні назви |
| змінюється «саме» | `$onAction` і `$subscribe` у консолі; часопис у DevTools |
| сховище порожнє після F5 | це нормально: пам'ять |
| чужі дані | корінь після `await`, ключ без людини |
| зміна не перемальовує | `shallowRef` і зміна всередині; `toRaw` |

Найшвидший інструмент — два рядки в консолі розробника, де сховище виставлено на час пошуку:

```js
store.$onAction(({ name, args }) => console.trace(name, args));
store.$subscribe((mutation) => console.trace(mutation.type), { flush: "sync" });
```

`sync` — щоб слід (`trace`) вів до винуватця, а не до черги Vue.

## Ключовий приклад: повільна таблиця

Десять тисяч замовлень, фільтр набирають із клавіатури, кожна літера — пів секунди.

**Спосіб 1 — «переписати на іншу бібліотеку».** Три тижні; обчислення ті самі.

**Спосіб 2 — відкласти фільтр на 300 мс.** Симптом рідший, пів секунди лишилося.

**Спосіб 3 — виміряти частини.**

```js
setActivePinia(createPinia());
const make = () => Array.from({ length: 10000 }, (_, id) => ({ id, customer: { name: `Customer ${id}` }, total: id % 500 }));
const median = (run) => Array.from({ length: 7 }, () => { const start = performance.now(); run(); return performance.now() - start; }).sort((a, b) => a - b)[3];
const build = (box) => {
  const list = box(make());
  const query = ref("");
  const index = computed(() => list.value.map((order) => ({ order, text: order.customer.name.toLowerCase() })));
  return { list, query, plain: computed(() => list.value.filter(({ customer }) => customer.name.toLowerCase().includes(query.value))), indexed: computed(() => index.value.filter(({ text }) => text.includes(query.value)).map(({ order }) => order)) };
};
const deep = defineStore("deep", () => build(ref))();
const shallow = defineStore("shallow", () => build(shallowRef))();
let step = 0;
const typing = (store, getter) => median(() => { store.query = String(step++ % 10); store[getter].length; });
const time = { deep: typing(deep, "plain"), shallow: typing(shallow, "plain"), indexed: (shallow.indexed.length, typing(shallow, "indexed")) };
console.log("deep > shallow:", time.deep > time.shallow * 2, "| shallow > indexed:", time.shallow > time.indexed);
console.log("found:", shallow.indexed.length === shallow.plain.length);
```

```text
deep > shallow: true | shallow > indexed: true
found: true
```

Фільтр — найдешевше. Здебільшого платили за реактивні обгортки й за малювання десяти тисяч рядків. Лишається показувати лише видимі ([12-vue-performance.md](../12-vue-performance.md)).

**Урок:** спершу поділіть час на читання, обчислення й малювання. Лагодити варто найбільшу частину, а не найпомітнішу.

## Кілька способів зрозуміти

- **Передплата.** Читач отримує лише ті газети, на які підписався читанням. Хто прочитав увесь `$state` — підписався на все.
- **Гребля.** Геттер стримує хвилю: угорі змінилося багато, донизу пройде, лише якщо змінився **результат**.
- **Місто.** Райони (features) з крамницями й школами, а не район усіх шкіл і район усіх крамниць.

## Передбачте

1. `storeToRefs(store)` у кожному з тисячі рядків.

*Міркування:* тисяча разів обходить усі ключі сховища. Читайте `store.x` або виймайте в батьку.

2. Геттер повертає новий масив щоразу, хоч вміст той самий.

*Міркування:* гребля не тримає: посилання інше, читачі перемалюються. Гасять лише примітиви.

3. `deep: true` на сховищі з 50 000 об'єктів.

*Міркування:* кожна зміна обходить усі. Стежте за довжиною, версією чи потрібним полем.

4. Одне сховище на все проти двадцяти малих — що швидше?

*Міркування:* малювання однаково: стежать за властивостями. Різниця — для людей і для розміру шматків.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Порівняння з вибраним у рендері рядка | усі рядки | `computed` або пропс |
| `ref` на великі незмінні дані | тисячі обгорток | `shallowRef` |
| `toRaw` у геттері | не оновиться | `shallowRef` |
| `stores/index.js` | усе в головному файлі | прямий імпорт |
| `setX` на кожне поле | правил немає, коду багато | пряма зміна або дія-намір |

## Шпаргалка

- Читаєш властивість — підписаний на неї.
- Геттер із примітивом гасить зайве.
- До циклу — витягти; велике — `shallowRef`.
- Папки за змістом, стрілки без кіл.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чи перемалюється компонент, що читає `cart.size`, коли змінили кількість одного товару?

**2.** Чому `useCart()` у сотні компонентів — не проблема?

**3.** Куди потрапить код сховища, яке вживає лише лінива сторінка?

### Рівень 2. Розуміння

**4.** Чому геттер-масив гасить гірше за геттер-число?

**5.** Колега пропонує `Object.freeze` для довідника в `ref`. Допоможе?

**6.** Чому в Pinia не потрібні селектори?

### Рівень 3. Застосування

**7.** Зберіть повідомлення з потоку й переносьте в сховище раз на кадр.

```js
setActivePinia(createPinia());
let updates = 0;
const useFeed = defineStore("feed", () => {
  const lines = shallowRef([]);
  let buffer = [];
  let frame;
  const flush = () => {
    frame = undefined;
    lines.value = [...lines.value, ...buffer].slice(-100);
    buffer = [];
  };
  const receive = (line) => {
    buffer.push(line);
    frame ??= requestAnimationFrame(flush);
  };
  onScopeDispose(() => cancelAnimationFrame(frame));
  return { lines, receive };
});
const feed = useFeed();
watch(() => feed.lines, () => updates++, { flush: "sync" });
for (let i = 0; i < 1000; i++) feed.receive(i);
await sleep(60);
console.log(updates, feed.lines.length, feed.lines.at(-1));
```

**8.** Порахуйте, скільки властивостей сховища читає компонент, щоб знайти «жадібні».

```js
const reads = new Set();
setActivePinia(createPinia());
const useA = defineStore("a", () => ({ one: ref(1), two: ref(2), three: ref(3) }));
const watched = (store) => new Proxy(store, { get: (target, key, receiver) => (typeof key === "string" && reads.add(key), Reflect.get(target, key, receiver)) });
const Page = { setup() { const store = watched(useA()); return () => h("p", store.one + store.three); } };
await mount(Page, {}, { plugins: [createPinia()] });
console.log([...reads]);
```

**9.** Запропонуйте межі сховищ для крамниці: товари, кошик, людина, адреси доставки, замовлення, обране, тема.

### Відповіді

1. Ні, якщо `size` рахує рядки: довжина та сама.

2. Це пошук у карті; сховище одне.

3. У шматок цієї сторінки.

4. Порівнюються посилання: новий масив завжди «інший», навіть із тим самим змістом.

5. Так: заморожені об'єкти Vue не обгортає. `shallowRef` каже те саме явніше.

6. Підписка йде на прочитані властивості, а не на все сховище; селектор відтворював би те, що вже є.

7. `1 100 999` — тисяча повідомлень — одне оновлення; старе відкидається, щоб пам'ять не росла.

8. `["one", "three"]` — для справжнього пошуку є `onRenderTracked` у самому Vue: він назве ще й причину.

9. Копії сервера (товари, адреси, замовлення, обране) — у кеш запитів. Сховища: сесія, кошик, налаштування (тема). Чернетка оформлення — окреме, коротке, зі збереженням.
