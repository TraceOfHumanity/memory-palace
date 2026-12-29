# Слоти: місце для чужої розмітки

Пропсом зручно передати рядок. А якщо в заголовку має бути іконка, посилання й лічильник? Слот — **отвір** у компоненті: батько вставляє туди власну розмітку, а компонент вирішує, де й коли її показати.

Пов'язані нотатки: [03-vue-components.md](03-vue-components.md), [16-slots-attrs-id.md](composition/16-slots-attrs-id.md), [15-provide-inject.md](composition/15-provide-inject.md).

## 1. Типовий, іменовані, запасний вміст

**Card.vue**

```vue
<template>
  <section>
    <header><slot name="title">Untitled</slot></header>
    <slot />
    <footer v-if="$slots.actions"><slot name="actions" /></footer>
  </section>
</template>
```

**App.vue**

```vue
<template>
  <Card>
    <template #title><b>Tea</b> 50</template>
    <p>Green</p>
    <template #actions><button>buy</button></template>
  </Card>
  <Card>plain</Card>
</template>
```

```js
await mount(App);
console.log(html());
```

```text
<section><header><b>Tea</b> 50</header><p>Green</p><footer><button>buy</button></footer></section><section><header>Untitled</header>plain<!--v-if--></section>
```

`#title` — скорочення для `v-slot:title`. Усе поза іменованими — типовий слот. `$slots.actions` — чи взагалі передали.

## 2. Чиї дані

Вміст слота бачить дані **того, хто його написав**, а не компонента, куди вставлено:

```js
const Inner = { setup: () => ({ name: "inner" }), template: `<slot />` };
await mount({
  components: { Inner },
  setup: () => ({ name: "outer" }),
  template: `<Inner>{{ name }}</Inner>`,
});
console.log(text());
```

```text
outer
```

Як звичайна функція: замикання — за місцем написання.

## 3. Слот із даними

Компонент може **віддати** щось у слот:

**List.vue**

```vue
<script setup>
const { items } = defineProps(["items"]);
</script>

<template>
  <ul>
    <li v-for="(item, index) in items" :key="item.id">
      <slot name="item" :item="item" :last="index === items.length - 1">{{ item.name }}</slot>
    </li>
  </ul>
</template>
```

**App.vue**

```vue
<script setup>
const goods = [
  { id: 1, name: "tea", price: 50 },
  { id: 2, name: "mug", price: 90 },
];
</script>

<template>
  <List :items="goods">
    <template #item="{ item, last }">{{ item.name }}: {{ item.price }}{{ last ? "." : "," }}</template>
  </List>
  <List :items="goods" />
</template>
```

```js
await mount(App);
console.log(html());
```

```text
<ul><li>tea: 50,</li><li>mug: 90.</li></ul><ul><li>tea</li><li>mug</li></ul>
```

Компонент знає, **як перебрати** (і міг би вміти прокрутку, вибір, перетягування), а батько — **як показати**. Лише типовий слот — можна коротко: `<List v-slot="{ item }">`.

## 4. Компонент без вигляду

Крайній випадок: лише логіка, жодного власного тега.

**Toggle.vue**

```vue
<script setup>
const on = ref(false);
const toggle = () => (on.value = !on.value);
</script>

<template><slot :on="on" :toggle="toggle" /></template>
```

**App.vue**

```vue
<template>
  <Toggle v-slot="{ on, toggle }"
    ><button @click="toggle">{{ on ? "hide" : "show" }}</button>
    <p v-if="on">text</p></Toggle
  >
</template>
```

```js
await mount(App);
await click("show");
console.log(html());
```

```text
<button>hide</button><p>text</p>
```

Сьогодні це частіше [composable](composition/19-composables.md): `const { on, toggle } = useToggle()`. Слот кращий, коли логіка прив'язана до **місця в дереві** — рядок списку, вузол, що прокручується.

## 5. Коли перемальовується

Слот — функція, і викликає її **дитина**. Тому дані, прочитані в слоті, підписують дитину, а не батька:

```js
const renders = { parent: 0, box: 0 };
const n = ref(1);
const Box = {
  setup:
    (_, { slots }) =>
    () => (renders.box++, h("div", slots.default())),
};
await mount({
  components: { Box },
  setup() {
    onUpdated(() => renders.parent++);
    return { n };
  },
  template: `<Box>{{ n }}</Box>`,
});
renders.parent = renders.box = 0;
n.value = 2;
await nextTick();
console.log(renders, text());
```

```text
{ parent: 0, box: 1 } 2
```

Батько не ворухнувся. Це задарма, доки слоти **сталі**; `v-if` чи `v-for` на самому `<template #name>` змушує оновлювати й батька.

## 6. Складати

Загальна рамка, а над нею — готові:

**Frame.vue**

```vue
<template>
  <article>
    <h2><slot name="title" /></h2>
    <slot />
  </article>
</template>
```

**Alert.vue**

```vue
<script setup>
defineProps(["title"]);
</script>

<template>
  <Frame
    ><template #title>! {{ title }}</template
    ><slot
  /></Frame>
</template>
```

```js
await mount({ render: () => h(Alert, { title: "Oops" }, () => "try again") });
console.log(html());
```

```text
<article><h2>! Oops</h2>try again</article>
```

Переслати всі слоти далі:

```text
<template v-for="(_, name) in $slots" #[name]="props"><slot :name="name" v-bind="props ?? {}" /></template>
```

## Кілька способів зрозуміти

**1. Рамка для фото.** Рамку зробив столяр, фото ваше. Столяр може додати напис «тут буде фото» — це запасний вміст.

**2. Функція як параметр.** `items.map((item) => …)`: `map` перебирає, ви кажете, що з кожним зробити. Слот із даними — саме це.

### Ключовий приклад: таблиця з особливою колонкою — трьома способами

**Formats.vue**

```vue
<script setup>
defineProps(["rows", "columns", "format"]);
</script>

<template>
  <tr v-for="row in rows" :key="row.id">
    <td v-for="name in columns" :key="name">{{ format?.[name]?.(row) ?? row[name] }}</td>
  </tr>
</template>
```

**Html.vue**

```vue
<script setup>
defineProps(["rows", "columns", "format"]);
</script>

<template>
  <tr v-for="row in rows" :key="row.id">
    <td v-for="name in columns" :key="name" v-html="format?.[name]?.(row) ?? row[name]" />
  </tr>
</template>
```

**Slots.vue**

```vue
<script setup>
defineProps(["rows", "columns"]);
</script>

<template>
  <tr v-for="row in rows" :key="row.id">
    <td v-for="name in columns" :key="name">
      <slot :name="name" :row="row">{{ row[name] }}</slot>
    </td>
  </tr>
</template>
```

```js
const rows = [{ id: 1, name: "<i>tea</i>", stock: 0 }];
const columns = ["name", "stock"];
const table = (body) => ({ render: () => h("table", h("tbody", body())) });
const format = { stock: (row) => (row.stock ? row.stock : "<b>none</b>") };
const cells = () => [...document.querySelectorAll("td")].map((td) => td.innerHTML);
await mount(table(() => h(Formats, { rows, columns, format })));
console.log("functions:", cells());
await mount(table(() => h(Html, { rows, columns, format })));
console.log("html:     ", cells());
await mount(
  table(() => h(Slots, { rows, columns }, { stock: ({ row }) => (row.stock ? row.stock : h("b", "none")) })),
);
console.log("slots:    ", cells());
```

```text
functions: ["&lt;i&gt;tea&lt;/i&gt;", "&lt;b&gt;none&lt;/b&gt;"]
html:      ["<i>tea</i>", "<b>none</b>"]
slots:     ["&lt;i&gt;tea&lt;/i&gt;", "<b>none</b>"]
```

- **Функції, що дають рядки** — розмітки не вставити.
- **`v-html`** — вставили, та разом із чужим `<i>` з даних: діра.
- **Слоти** ✓ — справжня розмітка з кнопками й подіями, а дані екрановано.

**Урок:** треба передати **вигляд** — передавайте вигляд, а не його опис рядком.

### Передбачте

1. Два типові слоти в одному компоненті. 2. `<Card><!-- note --></Card>`: чи покаже запасний вміст? 3. Подія `@click` на `<slot>`.

*Міркування:* 1 — той самий вміст намалюється двічі. 2 — так: коментарі не рахуються. 3 — не діє: слот — не вузол. Передайте функцію в дані слота.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| пропс `titleHtml` | XSS, без подій | слот |
| порожня обгортка без перевірки | зайві відступи | `v-if="$slots.x"` |
| `v-slot` на компоненті й іменовані разом | помилка збірки | `<template #default>` |
| шукати дані компонента в слоті | `undefined` | дані слота |
| десять слотів | важко вжити | складені компоненти |

## Шпаргалка

```text
<slot>запасне</slot>   <slot name="x" :item="item" />
<template #x="{ item }">…</template>     <Comp v-slot="{ item }">
$slots.x — чи передали
вміст бачить дані автора;  дані компонента — лише через слот
```

## Задачі для закріплення

### Рівень 1

**1.** Що намалює?

```js
const C = { template: `[<slot>none</slot>]` };
await mount({ components: { C }, template: `<C /><C>a</C>` });
console.log(text());
```

**2.** Динамічна назва слота.

```js
const C = { template: `<slot name="a" />|<slot name="b" />` };
await mount({ components: { C }, setup: () => ({ n: "b" }), template: `<C><template #[n]>x</template></C>` });
console.log(text());
```

**3.** Віддайте з компонента лічильник.

```js
const C = { setup: () => ({ n: ref(1) }), template: `<slot :n="n" :add="() => n++" />` };
await mount({
  components: { C },
  template: `<C v-slot="{ n, add }"><button @click="add">{{ n }}</button></C>`,
});
await click("1");
console.log(text());
```

**4.** Типовий слот двічі.

```js
const C = { template: `<slot /><slot />` };
await mount({ components: { C }, template: `<C>x</C>` });
console.log(text());
```

### Рівень 2

**5.** Список із порожнім станом.

```js
const L = {
  props: ["items"],
  template: `<slot v-if="!items.length" name="empty">nothing</slot><p v-for="i in items" :key="i"><slot :item="i" /></p>`,
};
await mount({
  components: { L },
  template: `<L :items="[]"><template #empty>no tea</template></L><L :items="[1, 2]" v-slot="{ item }">{{ item * 10 }}</L>`,
});
console.log(html());
```

**6.** Слот у функції рендеру з запасним.

```js
const C = {
  setup:
    (_, { slots }) =>
    () =>
      h("p", slots.default?.() ?? "none"),
};
await mount({ render: () => [h(C), h(C, null, () => "a")] });
console.log(html());
```

**7.** Акордеон: кожна секція має назву й уміст.

```js
const S = { props: ["title"], template: `<details><summary>{{ title }}</summary><slot /></details>` };
await mount({ components: { S }, template: `<S title="A">text</S>` });
$("details").open = true;
console.log($("details").open, text());
```

### Рівень 3

**8.** Пропс чи слот: підпис кнопки; іконка; розмір; рядок таблиці; повідомлення про помилку?

**9.** Чим слот відрізняється від `children` у React?

### Відповіді

1. `[none][a]`

2. `|x`

3. `2`

4. `xx`

5. `no tea<!--v-if--><p>10</p><p>20</p>`

6. `<p>none</p><p>a</p>`

7. `true Atext`

8. Слот; слот; пропс; слот із даними; пропс, якщо завжди текст, інакше — пропс із можливістю замінити слотом.

9. Це функція, яку викликає дитина, тож читання в ній належать дитині. Кілька місць мають імена, а дані передаються без окремого прийому.
