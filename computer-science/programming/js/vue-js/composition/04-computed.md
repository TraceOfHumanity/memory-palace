# computed: формула

Сума кошика, відфільтрований список, «форма правильна» — усе це **випливає** з інших даних. Зберігати його окремо — значить узгоджувати вручну. `computed` — формула: сама знає свої залежності, рахує, лише коли питають, і пам'ятає відповідь.

Пов'язані нотатки: [02-ref.md](02-ref.md), [05-watch.md](05-watch.md), [04-reactivity.md](../04-reactivity.md).

## 1. Ліниво й раз

```js
const price = ref(10);
const count = ref(2);
let runs = 0;
const total = computed(() => {
  runs++;
  return price.value * count.value;
});
console.log("created:", runs);
console.log(total.value, total.value, total.value, "| runs:", runs);
price.value = 20;
price.value = 30;
console.log("changed, not read:", runs);
console.log(total.value, "| runs:", runs);
```

```text
created: 0
20 20 20 | runs: 1
changed, not read: 1
60 | runs: 2
```

Не прочитали — не порахував. Прочитали тричі — порахував раз. Дві зміни між читаннями — одне обчислення.

**Метод** у шаблоні `{{ total() }}` рахує на **кожен** рендер, хоч би що змінилося. `computed` — лише коли змінилися його дані.

## 2. Зміна, що не дійшла

Якщо залежність змінилася, а **результат — ні**, далі нічого не йде:

**App.vue**

```vue
<script setup>
const count = ref(1);
const isBig = computed(() => count.value > 3);
let renders = 0;
const track = () => (renders++, "");
defineExpose({ count, renders: () => renders });
</script>

<template>
  <p>{{ isBig }}{{ track() }}</p>
</template>
```

```js
const app = ref();
await mount({ render: () => h(App, { ref: app }) });
for (const value of [2, 3, 4, 5]) {
  app.value.count = value;
  await nextTick();
}
console.log("4 changes, renders:", app.value.renders(), text());
```

```text
4 changes, renders: 2 true
```

Рендерів два: перший і той, де `false` стало `true`. Порівняння — `Object.is`, тому **новий масив чи об'єкт щоразу «інший»**:

```js
const items = ref([1, 5, 9]);
const min = ref(2);
let downstream = 0;
const big = computed(() => items.value.filter((n) => n > min.value));
const size = computed(() => big.value.length);
watch(big, () => downstream++, { flush: "sync" });
watch(size, () => (downstream += 100), { flush: "sync" });
min.value = 3;
min.value = 4;
console.log(downstream);
```

```text
2
```

Масив двічі новий, хоч уміст той самий, а число не змінилося жодного разу. Далі передавайте **примітиви**, де можна.

Функція отримує попередній результат першим аргументом — можна повернути його, якщо по суті нічого не змінилося:

```js
const items = ref([1, 5, 9]);
const min = ref(2);
let changes = 0;
const big = computed((old) => {
  const next = items.value.filter((n) => n > min.value);
  return old?.length === next.length && old.every((n, i) => n === next[i]) ? old : next;
});
watch(big, () => changes++, { flush: "sync" });
min.value = 3;
min.value = 6;
console.log(changes);
```

```text
1
```

## 3. Залежності живі

Записуються ті читання, що **справді сталися** останнього разу:

```js
const useSale = ref(false);
const price = ref(100);
const sale = ref(80);
let runs = 0;
const shown = computed(() => (runs++, useSale.value ? sale.value : price.value));
shown.value;
sale.value = 70;
shown.value;
console.log("sale is not used yet:", runs);
useSale.value = true;
shown.value;
price.value = 1;
shown.value;
console.log(shown.value, runs);
```

```text
sale is not used yet: 1
70 2
```

Наслідок: нереактивне — невидиме. `Date.now()`, `localStorage`, `window.innerWidth`, звичайна змінна не змусять перерахувати.

```js
const now = ref(0);
let plain = 1;
const cached = computed(() => plain);
cached.value;
plain = 2;
console.log(cached.value);
```

```text
1
```

## 4. Записуваний

```js
const first = ref("Ann");
const last = ref("Lee");
const full = computed({
  get: () => `${first.value} ${last.value}`,
  set: (value) => ([first.value, last.value] = value.split(" ")),
});
full.value = "Bob Ray";
console.log(first.value, "|", full.value);
```

```text
Bob | Bob Ray
```

Доречно для `v-model` на перетвореному значенні: прапорець «вибрати все», рядок ↔ число. Без `set` запис дасть попередження.

**App.vue**

```vue
<script setup>
const items = ref([
  { id: 1, on: true },
  { id: 2, on: false },
]);
const all = computed({
  get: () => items.value.every((item) => item.on),
  set: (value) => items.value.forEach((item) => (item.on = value)),
});
</script>

<template>
  <label><input v-model="all" type="checkbox" />all</label>
  <i>{{ items.map((item) => item.on) }}</i>
</template>
```

```js
await mount(App);
await click("all");
console.log($("i").textContent.replace(/\s/g, ""));
```

```text
[true,true]
```

## 5. Чистота

Геттер лише **рахує**. Жодних запитів, запису в стан, змін DOM: ви не керуєте, коли й скільки разів він виконається.

```js
const list = ref([3, 1, 2]);
const sorted = computed(() => list.value.sort());
sorted.value;
console.log("source spoiled:", list.value);
const list2 = ref([3, 1, 2]);
const sorted2 = computed(() => list2.value.toSorted());
sorted2.value;
console.log("source is fine:", list2.value);
```

```text
source spoiled: [1, 2, 3]
source is fine: [3, 1, 2]
```

`sort` і `reverse` міняють джерело. Копіюйте: `toSorted`, `toReversed`.

Результат — теж не для змін: `sorted.value.push(4)` зникне за наступного обчислення.

## 6. З параметром

`computed` не приймає аргументів. Варіанти:

- повернути функцію — та **без пам'яті** на кожен аргумент;
- одразу побудувати довідник;
- окремий компонент на кожен рядок зі своїм `computed`.

```js
const goods = ref([
  { id: 1, name: "tea" },
  { id: 2, name: "mug" },
]);
const byId = computed(() => new Map(goods.value.map((item) => [item.id, item])));
console.log(byId.value.get(2).name);
```

```text
mug
```

## 7. Налагодження

Чому рахує знову? Для розробки є гачки:

```js
const a = ref(1);
const b = ref(1);
const sum = computed(() => a.value + b.value, {
  onTrack: (event) => console.log("track", event.key),
  onTrigger: (event) => console.log("trigger", event.oldValue, "→", event.newValue),
});
watch(sum, () => {});
b.value = 5;
```

```text
track value
track value
trigger 1 → 5
track value
track value
```

Останнє спрацьовує, лише коли за `computed` хтось стежить: інакше він просто застарів і чекає.

## Кілька способів зрозуміти

**1. Клітинка з формулою.** `=A1*B1`. Число в неї не вписують.

**2. Студент, що рахує лише на запитання.** Умова змінилася — він занотував «застаріло» й далі дрімає. Спитали — порахував і записав відповідь.

### Ключовий приклад: сума кошика — трьома способами

```js
const log = {};
const cart = () => ref([{ price: 50, count: 2 }]);
const sum = (items) => items.reduce((total, item) => total + item.price * item.count, 0);
const run = async (name, setup, template) => {
  log[name] = 0;
  const other = ref(0);
  const items = cart();
  const parts = setup(items, () => log[name]++);
  await mount({ setup: () => ({ other, ...parts }), template });
  const first = text();
  items.value[0].count = 3;
  const immediately = parts.now();
  await nextTick();
  other.value++;
  await nextTick();
  console.log(
    name.padEnd(8),
    first,
    "→",
    text(),
    "| right after change:",
    immediately,
    "| computed:",
    log[name],
  );
};
await run(
  "method",
  (items, tick) => {
    const total = () => (tick(), sum(items.value));
    return { total, now: () => sum(items.value) };
  },
  `{{ total() }} {{ other }}`,
);
await run(
  "watch",
  (items, tick) => {
    const total = ref(0);
    watch(items, () => (tick(), (total.value = sum(items.value))), { deep: true, immediate: true });
    return { total, now: () => total.value };
  },
  `{{ total }} {{ other }}`,
);
await run(
  "computed",
  (items, tick) => {
    const total = computed(() => (tick(), sum(items.value)));
    return { total, now: () => total.value };
  },
  `{{ total }} {{ other }}`,
);
```

```text
method   100 0 → 150 1 | right after change: 150 | computed: 3
watch    100 0 → 150 1 | right after change: 100 | computed: 2
computed 100 0 → 150 1 | right after change: 150 | computed: 2
```

- **Метод** — завжди правильно, та рахує на кожен рендер, навіть через чужу зміну.
- **Спостерігач** — є мить, коли сума стара: 100 замість 150. Ще й `deep`.
- **`computed`** ✓ — завжди правильно, рахує рівно за потреби.

**Урок:** можна **обчислити** — не зберігайте. `watch` — для дій, `computed` — для значень.

### Передбачте

1. `computed(() => Date.now())`, прочитане двічі з паузою. 2. `computed` ніхто не читає. 3. `computed(async () => …)`.

*Міркування:* 1 — те саме число. 2 — не виконається ніколи. 3 — значенням буде проміс, і залежності після `await` не запишуться.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| `items.value.sort()` у геттері | зіпсоване джерело | `toSorted` |
| запит у `computed` | повтори, неочікувані миті | `watch` |
| `total.value = 5` | попередження | `set` або змінити джерело |
| `watch` + `ref` замість формули | мить неузгодженості | `computed` |
| `computed` навколо `a.value + 1` усюди | зайвий шум | вираз у шаблоні |

## Шпаргалка

```text
computed(() => price.value * count.value)
computed({ get, set })              записуваний
computed((old) => same ? old : next)
ліниво · пам'ятає · чисто · далі йде лише, коли результат інший
```

## Задачі для закріплення

### Рівень 1. Лінь і пам'ять

**1.** Скільки обчислень?

```js
const a = ref(1);
let r = 0;
const c = computed(() => (r++, a.value % 2));
c.value;
a.value = 3;
c.value;
a.value = 5;
a.value = 7;
c.value;
console.log(r);
```

**2.** Скільки разів спрацює спостерігач?

```js
const a = ref(1);
let w = 0;
const odd = computed(() => a.value % 2);
watch(odd, () => w++, { flush: "sync" });
a.value = 3;
a.value = 5;
a.value = 6;
console.log(w);
```

**3.** Рахунок непрочитаних.

```js
const m = ref([{ r: true }, { r: false }, { r: false }]);
const n = computed(() => m.value.filter((x) => !x.r).length);
m.value[1].r = true;
console.log(n.value);
```

**4.** Пошук без урахування регістру.

```js
const q = ref("TE"),
  l = ref(["tea", "mug", "latte"]);
const f = computed(() => l.value.filter((x) => x.includes(q.value.toLowerCase())));
console.log(f.value);
```

**5.** Чому не оновлюється: `computed(() => localStorage.getItem("theme"))`?

### Рівень 2. Запис і ланцюги

**6.** Градуси в обидва боки.

```js
const c = ref(0);
const f = computed({ get: () => c.value * 1.8 + 32, set: (v) => (c.value = (v - 32) / 1.8) });
f.value = 212;
console.log(c.value, f.value);
```

**7.** Запис без `set`.

```js
const c = computed(() => 1);
c.value = 2;
console.log(c.value);
```

**8.** Ланцюг: скільки разів виконається останній?

```js
const n = ref(1);
let r = 0;
const even = computed(() => n.value % 2 === 0);
const t = computed(() => (r++, even.value ? "even" : "odd"));
t.value;
n.value = 3;
t.value;
n.value = 5;
t.value;
console.log(r);
```

**9.** Згрупуйте за містом.

```js
const u = ref([
  { n: "a", c: "x" },
  { n: "b", c: "y" },
  { n: "c", c: "x" },
]);
const g = computed(() => Object.groupBy(u.value, (i) => i.c));
console.log(Object.keys(g.value), g.value.x.length);
```

### Рівень 3. Міркування

**10.** Асинхронне «обчислення»: ім'я за id. Як правильно?

**11.** Два `computed` залежать один від одного. Що буде?

**12.** Коли метод кращий?

### Відповіді

1. `3`

2. `1`

3. `1`

4. `["tea", "latte"]`

5. `localStorage` не реактивний. Тримайте значення в `ref` і пишіть у сховище через `watch`.

6. `100 212`

7. Результат:

   ```text
   warning: [Vue warn] Write operation failed: computed value is readonly
   1
   ```

8. `1`

9. `["x", "y"] 2`

10. `ref` для результату й `watch` на id зі скасуванням — або бібліотека запитів. `computed` має бути синхронним.

11. Коло: Vue поверне старе або `undefined`, а код — неправильний за змістом. Одне з двох мусить бути джерелом, друге — записуваним `computed`.

12. Коли потрібен аргумент, коли результат мусить бути свіжим щоразу або коли це дія, а не значення.
