# provide і inject: крізь рівні

Тема, мова, сеанс, «чия це форма» потрібні десяткам компонентів на різній глибині. Передавати пропсом крізь усіх, кому байдуже, — нудно. Предок **надає**, будь-який нащадок **бере**.

Пов'язані нотатки: [13-props-and-emits.md](13-props-and-emits.md), [19-composables.md](19-composables.md), [01-pinia-idea.md](../pinia/01-pinia-idea.md).

## 1. Надати й узяти

**Deep.vue**

```vue
<script setup>
const theme = inject("theme");
const missing = inject("size", "medium");
</script>

<template>{{ theme }} {{ missing }}</template>
```

**Middle.vue**

```vue
<template>
  <section><Deep /></section>
</template>
```

**App.vue**

```vue
<script setup>
const theme = ref("dark");
provide("theme", theme);
</script>

<template><button @click="theme = 'light'">switch</button><Middle /></template>
```

```js
await mount(App);
const first = $("section").textContent;
await click("switch");
console.log(first, "→", $("section").textContent);
```

```text
dark medium → light medium
```

`Middle` про тему не знає. Надано **сам `ref`** — тому нащадок живий. `provide("theme", theme.value)` дало б знімок.

Оновлюються лише ті, хто справді читає значення: посередник не перемальовується.

## 2. Немає — що тоді

```js
const Child = {
  setup: () => ({ a: inject("a"), b: inject("b", 5), c: inject("c", () => "made", true) }),
  template: `{{ a }} {{ b }} {{ c }}`,
};
await mount(Child);
console.log(text());
```

```text
warning: [Vue warn]: injection "a" not found. 
 5 made
```

Без типового значення — попередження й `undefined`. Функція третього аргументу `true` створює значення лише за потреби.

Краще — помилка зі змістом, в одному місці:

```js
const FormKey = Symbol("form");
const useForm = () => {
  const form = inject(FormKey, null);
  if (!form) throw new Error("useForm needs <Form> above");
  return form;
};
await mount({ setup: () => (useForm(), () => "") });
```

```text
uncaught: useForm needs <Form> above
warning: [Vue warn]: Component is missing template or render function:  { setup: [Function: setup] } 
```

## 3. Ключ

Рядок `"theme"` може збігтися з чужим. `Symbol` — ні, а `InjectionKey` ще й несе тип:

```ts
type Theme = { name: Ref<string>; toggle: () => void };
const ThemeKey: InjectionKey<Theme> = Symbol("theme");
provide(ThemeKey, { name: ref("dark"), toggle: () => {} });
provide(ThemeKey, { name: "dark" });
const theme = inject(ThemeKey);
theme.toggle();
```

```text
line 4: Type 'string' is not assignable to type 'Ref<string, string>'.
line 6: 'theme' is possibly 'undefined'.
```

Обидві помилки корисні: неповне значення й те, що предка може не бути.

## 4. Хто може міняти

Надайте **читання** й **дії**, а не голий `ref`:

```js
const CartKey = Symbol("cart");
const provideCart = () => {
  const items = ref([]);
  const add = (name) => items.value.length < 2 && items.value.push(name);
  const cart = { items: readonly(items), add };
  provide(CartKey, cart);
  return cart;
};
const Buy = {
  setup() {
    const { items, add } = inject(CartKey);
    return { items, add, cheat: () => items.value.push("free car") };
  },
  template: `<button @click="add('tea')">buy</button><button @click="cheat">cheat</button><i>{{ items.length }}</i>`,
};
await mount({ setup: () => (provideCart(), () => h(Buy)) });
for (const label of ["buy", "buy", "buy", "cheat"]) await click(label);
console.log($("i").textContent);
```

```text
warning: [Vue warn] Set operation on key "2" failed: target is readonly. ["tea", "tea"]
warning: [Vue warn] Set operation on key "length" failed: target is readonly. ["tea", "tea"]
2
```

Правило «не більше двох» обійти не вдалося.

## 5. Найближчий перемагає

```js
const Show = { setup: () => ({ depth: inject("depth", 0) }), template: `<i>{{ depth }}</i>` };
const Box = {
  setup(_, { slots }) {
    provide("depth", inject("depth", 0) + 1);
    return () => slots.default();
  },
};
await mount({ render: () => [h(Show), h(Box, () => [h(Show), h(Box, () => h(Show))])] });
console.log(text());
```

```text
012
```

Кожен бере від батька й дає на одиницю більше: так роблять рівні заголовків, вкладені меню, дерева. Свій власний `provide` компонент **не бачить** — `inject` іде до предків.

На весь застосунок: `app.provide(key, value)` — для додатків і налаштувань.

## 6. Складений компонент

Частини, що працюють разом, але розкладені як завгодно:

**Tabs.vue**

```vue
<script setup>
const active = defineModel();
provide("tabs", { active, select: (name) => (active.value = name) });
</script>

<template>
  <div role="tablist"><slot /></div>
</template>
```

**Tab.vue**

```vue
<script setup>
const { name } = defineProps(["name"]);
const { active, select } = inject("tabs");
</script>

<template>
  <button role="tab" :aria-selected="active === name" @click="select(name)"><slot /></button>
</template>
```

**App.vue**

```vue
<script setup>
const tab = ref("info");
</script>

<template>
  <Tabs v-model="tab"
    ><Tab name="info">Info</Tab>
    <p><Tab name="photos">Photos</Tab></p></Tabs
  >
</template>
```

```js
const selected = () => $('[aria-selected="true"]').textContent;
await mount(App);
const first = selected();
await click("Photos");
console.log(first, "→", selected());
```

```text
Info → Photos
```

## 7. Що обрати

| Потреба | Інструмент |
|---|---|
| один-два рівні | пропси |
| посередники лише передають розмітку | слоти |
| піддерево: форма, вкладки, тема | **`provide`** |
| увесь застосунок, складні дії, інструменти | **Pinia** |
| дані сервера | бібліотека запитів |

Ціна `provide`: з шаблону не видно, звідки взялося. Тому ховайте його в пару `provideX` / `useX` в одному файлі.

## Кілька способів зрозуміти

**1. Водогін у будинку.** Стояк проходить крізь усі поверхи; кран ставить, хто хоче. Пропси — носити воду відрами через сусідів.

**2. Область видимості.** Як змінна в JavaScript: шукаємо в батька, далі в діда. Ближча затуляє дальшу.

### Ключовий приклад: змінна мова — трьома способами

```js
const words = { en: "Hello", uk: "Вітаю" };
const check = async (name, give, read) => {
  const language = ref("en");
  const Leaf = { setup: () => ({ text: read(inject("language")) }), template: `{{ text }}` };
  const Parent = { setup: () => (provide("language", give(language)), () => h(Leaf)) };
  await mount(Parent);
  const first = text();
  language.value = "uk";
  await nextTick();
  console.log(name.padEnd(8), first, "→", text());
};
await check(
  "snapshot",
  (language) => language.value,
  (value) => words[value],
);
await check(
  "ref",
  (language) => language,
  (value) => computed(() => words[value.value]),
);
await check(
  "function",
  (language) => (key) => words[language.value],
  (translate) => computed(() => translate("hello")),
);
```

```text
snapshot Hello → Hello
ref      Hello → Вітаю
function Hello → Вітаю
```

- **Знімок** — мова застигла.
- **`ref`** ✓ — кожен перекладає сам.
- **Функція** ✓ — `t("hello")`: споживач не знає навіть, що мова — `ref`. Так роблять бібліотеки перекладів.

**Урок:** надавайте не значення, а **можливість**: прочитати свіже й попросити змінити.

### Передбачте

1. `inject` в обробнику кліку. 2. `provide` після `await` у `setup`. 3. Два сусіди: один надав, другий бере.

*Міркування:* 1 — попередження: лише синхронно в `setup`. 2 — у `<script setup>` екземпляр відновлено, та надавати краще до `await`. 3 — не візьме: лише предки.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| `provide("x", x.value)` | знімок | сам `ref` або геттер |
| голий `ref` усім | міняє хто завгодно | `readonly` + дії |
| рядкові ключі в бібліотеці | збіги | `Symbol`, `InjectionKey` |
| усе через `provide` | незрозуміло звідки | пропси, слоти |
| `inject` у таймері | `undefined` | узяти в `setup` |

## Шпаргалка

```text
предок:   provide(key, { state: readonly(state), change })
нащадок:  const { state, change } = inject(key)
inject(key, fallback)   inject(key, () => make(), true)
app.provide(key, value) — усім
```

## Задачі для закріплення

### Рівень 1

**1.** Що побачить нащадок?

```js
const L = { setup: () => ({ x: inject("x") }), template: `{{ x }}` };
const M = {
  setup() {
    provide("x", 2);
    return () => h(L);
  },
};
await mount({
  setup() {
    provide("x", 1);
    return () => [h(L), h(M)];
  },
});
console.log(text());
```

**2.** Чи бачить компонент власне?

```js
await mount({
  setup() {
    provide("x", 1);
    return { x: inject("x", "none") };
  },
  template: `{{ x }}`,
});
console.log(text());
```

**3.** Надайте пропс живим.

```js
const L = { setup: () => ({ n: inject("n") }), template: `{{ n }}` };
const P = {
  props: ["n"],
  setup(p) {
    provide(
      "n",
      toRef(() => p.n),
    );
    return () => h(L);
  },
};
await mount(P, { n: 1 });
await update({ n: 5 });
console.log(text());
```

**4.** Чи перемалюється посередник?

```js
let m = 0;
const n = ref(1);
const L = { setup: () => ({ n: inject("n") }), template: `{{ n }}` };
const M = { setup: () => () => (m++, h(L)) };
await mount({
  setup() {
    provide("n", n);
    return () => h(M);
  },
});
n.value = 2;
await nextTick();
console.log(m, text());
```

### Рівень 2

**5.** Пара `provideCounter` / `useCounter`.

```js
const K = Symbol();
const provideCounter = () => {
  const n = ref(0);
  provide(K, { n: readonly(n), add: () => n.value++ });
};
const useCounter = () =>
  inject(K) ??
  (() => {
    throw new Error("no counter");
  })();
const B = { setup: useCounter, template: `<button @click="add">{{ n }}</button>` };
await mount({
  setup() {
    provideCounter();
    return () => [h(B), h(B)];
  },
});
await click("0");
console.log(text());
```

**6.** Поля реєструються у формі.

```js
const F = {
  setup(_, { slots }) {
    const s = reactive(new Set());
    provide("f", s);
    return () => [h("b", s.size), slots.default()];
  },
};
const I = {
  props: ["n"],
  setup(p) {
    const f = inject("f");
    f.add(p.n);
    onUnmounted(() => f.delete(p.n));
    return () => "";
  },
};
const on = ref(true);
await mount({ setup: () => () => h(F, () => [h(I, { n: "a" }), on.value ? h(I, { n: "b" }) : null]) });
const a = $("b").textContent;
on.value = false;
await nextTick();
await nextTick();
console.log(a, $("b").textContent);
```

**7.** Підмініть залежність у тесті.

```js
const U = { setup: () => ({ u: inject("api").name() }), template: `{{ u }}` };
await mount({
  setup() {
    provide("api", { name: () => "fake" });
    return () => h(U);
  },
});
console.log(text());
```

### Рівень 3

**8.** Чим це краще за React Context?

**9.** Чому не просто `export const theme = ref("dark")` у модулі?

### Відповіді

1. `12`

2. `none`

3. `5`

4. `1 2`

5. `11`

6. `2 1`

7. `fake`

   Ще одна причина для `provide`: у тесті легко дати інший сервіс.

8. Надається `ref`, а не значення: зміна будить лише тих, хто читає саме цю частину. Мемоізувати значення постачальника не треба.

9. Для одного на застосунок — можна. Але на сервері він спільний для всіх відвідувачів, у тестах тече між ними, і двох різних піддерев не зробити.
