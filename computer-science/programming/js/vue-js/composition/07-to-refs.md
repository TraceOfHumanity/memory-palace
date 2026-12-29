# toRef, toRefs, toValue: не загубити зв'язок

Реактивний об'єкт — `state.count`, а функція чекає `ref`. Пропси хочеться розібрати на змінні. Composable має приймати і число, і `ref`, і геттер. Усе це — перетворення між трьома формами: **значення**, **`ref`**, **геттер**.

Пов'язані нотатки: [03-reactive.md](03-reactive.md), [13-props-and-emits.md](13-props-and-emits.md), [19-composables.md](19-composables.md).

## 1. `toRef`: одна властивість

```js
const state = reactive({ count: 1 });
const linked = toRef(state, "count");
const copied = ref(state.count);
linked.value++;
state.count++;
console.log(state.count, linked.value, copied.value);
```

```text
3 3 1
```

`toRef` нічого не зберігає: читає й пише **крізь** об'єкт. `ref(state.count)` — нова коробка з копією.

Працює і для властивості, якої ще немає; можна дати типове значення:

```js
const options = reactive({});
const size = toRef(options, "size", 10);
console.log(size.value, "size" in options);
size.value = 20;
console.log(options.size);
```

```text
10 false
20
```

## 2. `toRefs`: усі одразу

```js
const state = reactive({ x: 1, y: 2 });
const { x, y } = toRefs(state);
x.value = 10;
state.y = 20;
console.log(state.x, y.value);
state.z = 3;
console.log(Object.keys(toRefs(state)));
```

```text
10 20
["x", "y", "z"]
```

Бере ключі, які є **зараз**. Пізніші — лише через `toRef`.

Головний ужиток — повернути з composable `reactive`-стан так, щоб його можна було розібрати:

```js
const useMouse = () => {
  const state = reactive({ x: 0, y: 0 });
  const move = (event) => Object.assign(state, { x: event.clientX, y: event.clientY });
  onMounted(() => window.addEventListener("pointermove", move));
  onUnmounted(() => window.removeEventListener("pointermove", move));
  return toRefs(state);
};
const App = {
  setup() {
    const { x, y } = useMouse();
    return { x, y };
  },
  template: `{{ x }}:{{ y }}`,
};
await mount(App);
window.dispatchEvent(new PointerEvent("pointermove", { clientX: 5, clientY: 7 }));
await nextTick();
console.log(text());
```

```text
5:7
```

## 3. `toRef` від геттера

`toRef(() => props.id)` — `ref` лише для читання, що **щоразу** викликає геттер. На відміну від `computed` — без пам'яті й майже без ціни:

```js
const props = reactive({ user: { id: 1 } });
let runs = 0;
const id = toRef(() => (runs++, props.user.id));
id.value;
id.value;
props.user = { id: 2 };
console.log(id.value, runs, isRef(id));
```

```text
2 3 true
```

## 4. `toValue`: прийняти будь-що

```js
const count = ref(1);
console.log([5, count, () => count.value * 10].map(toValue));
console.log(unref(() => 1));
```

```text
[5, 1, 10]
[Function]
```

`toValue` = `unref` + виклик функції. На ньому тримається правило доброго composable: **приймай значення, `ref` або геттер**.

```js
const useTitle = (source) => watchEffect(() => (document.title = toValue(source)));
const user = reactive({ name: "Ann" });
const seen = [];
for (const source of ["fixed", toRef(user, "name"), () => `${user.name}!`]) {
  user.name = "Ann";
  const { stop } = useTitle(source);
  const first = document.title;
  user.name = "Bob";
  await nextTick();
  seen.push(`${first} → ${document.title}`);
  stop();
}
console.log(seen);
```

```text
["fixed → fixed", "Ann → Bob", "Ann! → Bob!"]
```

Важливо викликати `toValue` **усередині** ефекту чи `computed`: читання має статися там, де його слухають.

## 5. Пропси

Розбирання `defineProps` збирач робить живим сам:

**Child.vue**

```vue
<script setup>
const { count = 5 } = defineProps(["count"]);
const double = computed(() => count * 2);
watch(
  () => count,
  (now) => console.log("saw", now),
);
</script>

<template>{{ count }}/{{ double }}</template>
```

```js
await mount(Child);
await update({ count: 7 });
console.log(text());
```

```text
saw 7
7/14
```

Насправді `count` перетворюється на `__props.count`. Тому в `watch` і у функції все одно передають геттер: `watch(count, …)` збирач відхилить.

З `props` як об'єктом — `toRef(props, "count")` чи `() => props.count`. Запис у такий `ref` дасть попередження: пропси лише для читання.

## Кілька способів зрозуміти

**1. Ярлик на стільниці.** `toRef` — ярлик на файл: відкрили ярлик — відкрили файл. `ref(state.x)` — копія файлу.

**2. Три способи відповісти на «котра година».** Значення — «була 10:00». `ref` — годинник. Геттер — «глянь сам».

### Ключовий приклад: дні до дати — трьома способами

```js
const today = 10;
const useDays = {
  snapshot: (date) => ref(date - today),
  onlyRef: (date) => computed(() => date.value - today),
  anything: (date) => computed(() => toValue(date) - today),
};
const event = reactive({ day: 15 });
const make = (hook, source) => {
  try {
    return useDays[hook](source);
  } catch (error) {
    return ref(error.message);
  }
};
const cases = {
  snapshot: [make("snapshot", event.day)],
  onlyRef: [make("onlyRef", toRef(event, "day")), make("onlyRef", 30)],
  anything: [
    make("anything", toRef(event, "day")),
    make("anything", 30),
    make("anything", () => event.day + 1),
  ],
};
event.day = 20;
for (const [name, results] of Object.entries(cases))
  console.log(
    name.padEnd(9),
    results.map((result) => String(result.value)),
  );
```

```text
snapshot  ["5"]
onlyRef   ["10", "NaN"]
anything  ["10", "20", "11"]
```

- **Знімок** — 5, хоч подію перенесли.
- **Лише `ref`** — з простим числом дає `NaN`.
- **Будь-що** ✓ — той, хто викликає, не мусить нічого загортати.

**Урок:** приймайте широко (`toValue`), повертайте `ref`. Тоді частини складаються без перехідників.

### Передбачте

1. `const { a } = toRefs({ a: 1 })`, звичайний об'єкт. 2. `toRefs(ref({ a: 1 }))`. 3. `const v = toValue(source)` на початку composable.

*Міркування:* 1 — попередження: `ref` буде, та реактивності немає. 2 — теж попередження: потрібно `toRefs(r.value)`. 3 — знімок: зв'язок утрачено одразу.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| `ref(props.x)` для «живого» | копія | `toRef(() => props.x)` |
| `toValue` поза ефектом | знімок | усередині `computed`, `watch` |
| `watch(toValue(source))` | значення замість джерела | `watch(() => toValue(source))` |
| `toRefs` і новий ключ | `undefined` | `toRef(state, "key")` |

## Шпаргалка

```text
toRef(obj, "k")     — вікно у властивість, читає й пише
toRefs(obj)         — такі вікна для всіх нинішніх ключів
toRef(() => expr)   — геттер у вигляді ref, без пам'яті
toValue(x)          — значення | ref | геттер → значення
unref(x)            — значення | ref → значення
```

## Задачі для закріплення

### Рівень 1

**1.** Що надрукує?

```js
const s = reactive({ a: 1 });
const a = toRef(s, "a"),
  b = ref(s.a);
s.a = 5;
console.log(a.value, b.value);
```

**2.** Замініть вкладений об'єкт: чи живий `toRef`?

```js
const s = reactive({ u: { n: 1 } });
const n = toRef(s.u, "n");
s.u = { n: 2 };
console.log(n.value);
```

**3.** Порівняйте з геттером.

```js
const s = reactive({ u: { n: 1 } });
const n = toRef(() => s.u.n);
s.u = { n: 2 };
console.log(n.value);
```

**4.** `toRefs` звичайного об'єкта.

```js
const { a } = toRefs({ a: 1 });
console.log(a.value);
```

**5.** `toRefs` масиву.

```js
const [x, y] = toRefs(reactive([1, 2]));
x.value = 9;
console.log(x.value, y.value);
```

### Рівень 2

**6.** Composable, що множить будь-яке джерело.

```js
const useTimes = (s, k) => computed(() => toValue(s) * toValue(k));
const k = ref(2),
  r = useTimes(() => k.value + 1, k);
k.value = 5;
console.log(r.value);
```

**7.** Віддайте з `reactive` лише дві властивості.

```js
const s = reactive({ a: 1, b: 2, c: 3 });
const pick = (o, ...ks) => Object.fromEntries(ks.map((x) => [x, toRef(o, x)]));
const { a, b } = pick(s, "a", "b");
s.a = 7;
console.log(a.value, b.value);
```

**8.** `v-model` на полі об'єкта через `toRef`.

```js
const f = reactive({ name: "a" });
await mount({ setup: () => ({ name: toRef(f, "name") }), template: `<input v-model="name">` });
await type("bob");
console.log(f.name);
```

**9.** Запис у `ref` від геттера.

```js
const r = toRef(() => 1);
try {
  r.value = 2;
} catch (e) {
  console.log(e.name);
}
console.log(r.value);
```

### Рівень 3

**10.** Чому `watch(count, …)` на розібраному пропсі — помилка збірки, а не тиша?

**11.** Коли `computed(() => props.x)`, а коли `toRef(() => props.x)`?

**12.** Навіщо composable повертає об'єкт із `ref`, а не `reactive`?

### Відповіді

1. `5 1`

2. `1`

   `toRef` тримає **старий** `s.u`. Тут потрібен геттер: `toRef(() => s.u.n)`.

3. `2`

4. Результат:

   ```text
   warning: [Vue warn] toRefs() expects a reactive object but received a plain one.
   1
   ```

5. `9 2`

6. `30`

7. `7 2`

8. `bob`

9. Результат:

   ```text
   TypeError
   1
   ```

   У модулях — помилка: властивість має лише читання. Потрібен запис — `computed` із `set`.

10. Збирач знає, що `count` стане `__props.count`, тобто значенням. Він зупиняє вас раніше, ніж спостерігач мовчки не спрацює.

11. Якщо лише передати далі — `toRef`: нічого не зберігає. Якщо всередині обчислення або треба, щоб однаковий результат не йшов далі, — `computed`.

12. Об'єкт можна розібрати без утрат. Хто хоче без `.value`, загорне сам: `reactive(useMouse())`.
