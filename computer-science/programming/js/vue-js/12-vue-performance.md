# Швидкість Vue: що вже зроблено і що лишилося

Vue багато чого робить сам: перемальовує лише читачів, пропускає статичне, групує зміни. Тому «зайві рендери» тут — рідша біда, ніж у React. Лишаються інші: важкі обчислення, довгі списки, глибока реактивність на великих даних, завантаження.

Пов'язані нотатки: [04-reactivity.md](04-reactivity.md), [08-shallow-and-custom-ref.md](composition/08-shallow-and-custom-ref.md), [11-performance.md](../react-js/11-performance.md).

## 1. Спершу виміряти

- **LCP** — коли з'явилося головне, **INP** — чи скоро відгукується, **CLS** — чи не стрибає. Докладно — [у нотатці про React](../react-js/11-performance.md): метрики й завантаження однакові для всіх.
- **Vue DevTools** → часова шкала: які компоненти й скільки мілісекунд.
- `app.config.performance = true` — позначки компонентів у вкладці Performance.
- `onRenderTriggered` — що саме збудило.

Міряйте **робочу** збірку: розробча в кілька разів повільніша.

## 2. Сталі пропси

Кожен рядок отримує `activeId` — усі перемальовуються. Отримує `:active="item.id === activeId"` — лише два.

```js
const count = { id: 0, flag: 0 };
const ById = { props: ["id", "activeId"], setup: (p) => () => (count.id++, p.id === p.activeId ? "*" : "-") };
const ByFlag = { props: ["active"], setup: (p) => () => (count.flag++, p.active ? "*" : "-") };
const activeId = ref(0);
await mount({
  components: { ById, ByFlag },
  setup: () => ({ activeId }),
  template: `<ById v-for="n in 100" :key="n" :id="n" :active-id="activeId" /><ByFlag v-for="n in 100" :key="n" :active="n === activeId" />`,
});
activeId.value = 1;
await nextTick();
count.id = count.flag = 0;
activeId.value = 2;
await nextTick();
console.log(count);
```

```text
{ id: 100, flag: 2 }
```

Те саме з об'єктами: `:options="{ size: n }"` — щоразу новий. Винесіть у `computed`.

## 3. `computed` — і як кеш, і як фільтр

```js
let renders = 0;
const scroll = ref(0);
const View = (read) => ({
  setup: () => {
    const value = read();
    return () => (renders++, String(value()));
  },
});
const Direct = View(() => () => scroll.value > 100);
const Filtered = View(() => {
  const past = computed(() => scroll.value > 100);
  return () => past.value;
});
for (const [name, Page] of Object.entries({ Direct, Filtered })) {
  scroll.value = 0;
  await mount(Page);
  renders = 0;
  for (let y = 10; y <= 200; y += 10) {
    scroll.value = y;
    await nextTick();
  }
  console.log(name, renders);
}
```

```text
Direct 20
Filtered 1
```

Двадцять змін прокрутки — один рендер: далі йде лише **інший** результат.

## 4. Довгі списки

За порядком користі:

1. **Не малювати невидиме**: віртуальний список (`@tanstack/vue-virtual`, `vue-virtual-scroller`) або CSS `content-visibility: auto`.
2. **Сторінки** чи «показати ще».
3. **`v-memo`** — не порівнювати рядок, доки його залежності ті самі.

```js
const rows = Array.from({ length: 200 }, (_, id) => ({ id, name: `row ${id}` }));
let calls = 0;
const label = (row) => (calls++, row.name);
for (const memo of ["", `v-memo="[row.id === active]"`]) {
  const active = ref(1);
  await mount({
    setup: () => ({ rows, active, label }),
    template: `<p v-for="row in rows" :key="row.id" ${memo} :class="{ on: row.id === active }">{{ label(row) }}</p>`,
  });
  calls = 0;
  active.value = 2;
  await nextTick();
  console.log(memo ? "v-memo:" : "plain: ", calls, "| active:", $(".on").textContent);
}
```

```text
plain:  200 | active: row 2
v-memo: 2 | active: row 2
```

`v-memo` — гострий ніж: забута залежність дасть застарілий рядок. Лише після вимірів.

## 5. Мілка реактивність

Відповідь сервера на тисячі рядків — у `shallowRef`: без обгортки на кожен об'єкт. Чужі екземпляри — `markRaw`. Числа — у [08-shallow-and-custom-ref.md](composition/08-shallow-and-custom-ref.md).

У довгому циклі не читайте `ref` на кожному кроці:

```js
const n = 300000;
const factor = ref(2);
const list = shallowRef(Array.from({ length: n }, (_, i) => i));
const time = (work) => {
  let best = Infinity;
  for (let i = 0; i < 5; i++) {
    const start = performance.now();
    work();
    best = Math.min(best, performance.now() - start);
  }
  return best;
};
const run = (work) => time(() => watchEffect(work, { flush: "sync" })());
const inside = run(() => {
  let sum = 0;
  for (let i = 0; i < n; i++) sum += list.value[i] * factor.value;
  return sum;
});
const outside = run(() => {
  const values = list.value;
  const k = factor.value;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += values[i] * k;
  return sum;
});
console.log("reading once is faster:", outside < inside);
```

```text
reading once is faster: true
```

## 6. Щокадрові зміни

Перетягування, прокрутка, анімація — повз рендер: CSS, змінна на вузлі, `requestAnimationFrame`. У `ref` — лише те, що змінює **розмітку**.

```js
let renders = 0;
const Drag = {
  setup() {
    onUpdated(() => renders++);
    const x = ref(0);
    return { x, move: (event) => event.currentTarget.style.setProperty("--x", `${event.clientX}px`) };
  },
  template: `<div id="a" @pointermove="x = $event.clientX" :style="{ '--x': x + 'px' }" /><div id="b" @pointermove="move" />`,
};
await mount(Drag);
for (const id of ["#a", "#b"]) {
  renders = 0;
  for (let x = 1; x <= 20; x++) {
    $(id).dispatchEvent(new PointerEvent("pointermove", { clientX: x, bubbles: true }));
    await nextTick();
  }
  console.log(id, $(id).style.getPropertyValue("--x"), "renders:", renders);
}
```

```text
#a 20px renders: 20
#b 20px renders: 0
```

## 7. Завантаження

- сторінки — `() => import(…)` у маршрутах;
- важкі віджети — `defineAsyncComponent`;
- запити — паралельно й до рендеру, а не ланцюгом компонентів;
- імпорт лише потрібного: Vue і його екосистема добре «струшуються»;
- склад збірки — `rollup-plugin-visualizer`;
- шаблони збирайте наперед: версія з компілятором важча на третину.

## 8. Чого не треба

- `computed` навколо `a.value + 1`: облік дорожчий за додавання.
- Дробити на компоненти заради швидкості: кожен екземпляр коштує. У рядку таблиці на десять тисяч — навпаки, менше обгорток.
- `v-once`, `v-memo`, `shallowRef` «про всяк випадок».

## Кілька способів зрозуміти

**1. Адресна доставка.** React обдзвонює весь під'їзд: «вам є лист?» Vue несе одразу в потрібну квартиру. Лишається не надсилати зайвих листів.

**2. Дві ціни.** Ціна **зміни** (кого збуджено) і ціна **читання** (облік і обгортки). Перша лікується `computed` і сталими пропсами, друга — `shallowRef`.

### Ключовий приклад: пошук у великому списку — трьома способами

```js
const goods = Array.from({ length: 3000 }, (_, id) => ({ id, name: `item ${id}`, tags: { a: id % 7 } }));
const check = async (name, make, limit) => {
  const list = make(goods.map((item) => ({ ...item, tags: { ...item.tags } })));
  const query = ref("");
  let wrapped = false;
  await mount({
    setup() {
      const found = computed(() => list.value.filter((item) => item.name.includes(query.value)));
      const shown = computed(() => found.value.slice(0, limit));
      return { query, shown, found };
    },
    template: `<input v-model="query"><b>{{ found.length }}</b><p v-for="item in shown" :key="item.id">{{ item.name }}</p>`,
  });
  wrapped = isReactive(list.value[0]);
  await type("99");
  console.log(
    name.padEnd(16),
    "found:",
    $("b").textContent,
    "| nodes:",
    document.querySelectorAll("p").length,
    "| wrapped:",
    wrapped,
  );
};
await check("everything", ref, Infinity);
await check("shallow", shallowRef, Infinity);
await check("shallow + limit", shallowRef, 20);
```

```text
everything       found: 57 | nodes: 57 | wrapped: true
shallow          found: 57 | nodes: 57 | wrapped: false
shallow + limit  found: 57 | nodes: 20 | wrapped: false
```

- **Усе** — три тисячі обгорток і три тисячі вузлів на старті.
- **Мілко** — обгорток немає, та вузли — головна ціна — ті самі.
- **Мілко й двадцять рядків** ✓ — людина однаково не прочитає більше.

**Урок:** найдорожче у веб — **вузли**. Спершу менше малювати, потім дешевше рахувати.

### Передбачте

1. Батько рендериться щосекунди, дитина має сталі пропси. 2. `:style="{ color: 'red' }"` — чи новий об'єкт шкодить? 3. `v-for` на 50 рядків гальмує?

*Міркування:* 1 — дитина спить. 2 — ні: сталий об'єкт збирач виносить. 3 — ні; шукайте, що **в** рядку.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| фільтр методом у шаблоні | щорендеру | `computed` |
| `activeId` усім рядкам | рендер усіх | прапорець |
| 5000 рядків без віртуалізації | секунди | малювати видиме |
| глибокий `ref` на відповідь API | зайві обгортки | `shallowRef` |
| `watch` із `deep` на сховищі | обхід щоразу | конкретне поле |

## Шпаргалка

```text
виміряти → менше вузлів → сталі пропси → computed як фільтр → shallowRef → v-memo
щокадру — CSS і вузол, не ref
import() для сторінок і віджетів
```

## Задачі для закріплення

### Рівень 1

**1.** Скільки рендерів дитини за три зміни?

```js
let r = 0;
const n = ref(1);
const C = { props: ["o"], setup: () => () => (r++, "") };
await mount({ components: { C }, setup: () => ({ n }), template: `<C :o="{ a: 1 }" />{{ n }}` });
for (let i = 0; i < 3; i++) {
  n.value++;
  await nextTick();
}
console.log(r);
```

**2.** …а так?

```js
let r = 0;
const n = ref(1);
const C = { props: ["o"], setup: () => () => (r++, "") };
await mount({ components: { C }, setup: () => ({ n }), template: `<C :o="{ a: n > 100 }" />{{ n }}` });
for (let i = 0; i < 3; i++) {
  n.value++;
  await nextTick();
}
console.log(r);
```

**3.** Виправте.

```js
let r = 0;
const n = ref(1);
const C = { props: ["o"], setup: () => () => (r++, "") };
await mount({
  components: { C },
  setup() {
    const big = computed(() => n.value > 100);
    return { n, o: computed(() => ({ a: big.value })) };
  },
  template: `<C :o="o" />{{ n }}`,
});
for (let i = 0; i < 3; i++) {
  n.value++;
  await nextTick();
}
console.log(r);
```

### Рівень 2

**4.** Приберіть n² у таблиці «замовлення — клієнт».

```js
const us = ref([{ id: 1, n: "ann" }]),
  os = [{ u: 1 }, { u: 1 }];
let f = 0;
const by = computed(() => (f++, new Map(us.value.map((u) => [u.id, u]))));
console.log(
  os.map((o) => by.value.get(o.u).n),
  f,
);
```

**5.** Оновлюйте лічильник прокрутки не частіше кадру.

```js
const y = ref(0);
let raw = 0,
  q,
  set = 0;
const on = (v) => {
  raw = v;
  q ??= requestAnimationFrame(() => {
    q = undefined;
    set++;
    y.value = raw;
  });
};
for (let i = 1; i <= 100; i++) on(i);
await sleep(50);
console.log(y.value, set);
```

**6.** Чи допоможе розділити сторінку на компоненти?

```js
let p = 0;
const n = ref(0);
const T = { setup: () => ({ n }), template: `{{ n }}` };
await mount({ components: { T }, setup: () => ({ heavy: () => (p++, "") }), template: `<T />{{ heavy() }}` });
n.value++;
await nextTick();
console.log(p);
```

### Рівень 3

**7.** Панель оновлюється 50 разів на секунду із сокета. План?

**8.** Що дасть Vapor?

### Відповіді

1. `4`

2. `4`

3. `1`

   Або просто передати примітив: `:big="n > 100"`.

4. `["ann", "ann"] 1`

5. `100 1`

6. `1`

   Так: те, що часто змінюється, читає окремий компонент — важке сусідство не чіпається.

7. Складати повідомлення у звичайний буфер і раз на кадр (чи 200 мс) класти в `shallowRef`; малювати лише видиме; графік — на полотні, повз шаблон.

8. Немає дерева описів і порівняння: менше пам'яті й роботи на оновлення. Не допоможе проти тисяч вузлів, важких обчислень і повільних запитів.
