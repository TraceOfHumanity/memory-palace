# Компоненти Vue: межа, договір, склад

Компонент — шматок сторінки зі своєю логікою, розміткою та стилями. Ззовні видно лише **договір**: пропси, події, слоти. Уся майстерність — провести межі так, щоб договір був коротким.

Пов'язані нотатки: [13-props-and-emits.md](composition/13-props-and-emits.md), [05-slots.md](05-slots.md), [04-reactivity.md](04-reactivity.md).

## 1. Договір

**Stepper.vue**

```vue
<script setup>
const { max = 10 } = defineProps({ max: Number });
const count = defineModel({ default: 0 });
const emit = defineEmits(["limit"]);
const add = () => (count.value < max ? count.value++ : emit("limit"));
</script>

<template>
  <button @click="add"><slot>+</slot> {{ count }}</button>
</template>
```

**App.vue**

```vue
<script setup>
const cups = ref(1);
const note = ref("");
</script>

<template>
  <Stepper v-model="cups" :max="2" @limit="note = 'enough'">cups</Stepper>
  <p>{{ cups }} {{ note }}</p>
</template>
```

```js
await mount(App);
await click("cups 1");
await click("cups 2");
console.log($("p").textContent);
```

```text
2 enough
```

| Канал | Напрям | Для чого |
|---|---|---|
| **пропси** | вниз | дані |
| **події** | вгору | намір |
| **`v-model`** | обидва | одне значення, що редагують |
| **слоти** | вниз | розмітка |
| **`provide`** | крізь рівні | спільне для піддерева |
| **`defineExpose`** | вгору | рідкісний наказ (`focus`) |

## 2. Імена й реєстрація

У `<script setup>` досить імпорту. Імена — **кілька слів** (`UserCard`), щоб не збігтися з тегами HTML. У шаблоні `.vue` — `<UserCard />`; у шаблоні просто на сторінці HTML — `<user-card></user-card>`, бо браузер сам переводить теги в малі літери.

Глобально (`app.component("BaseButton", …)`) — лише десяток базових: інакше не видно, хто чим користується, і невжите лишається у збірці.

## 3. Хто перемалюється

Компонент оновлюється, коли змінилося те, що **він** читає, або його пропси. Батькове оновлення дитини не чіпає:

```js
const renders = { parent: 0, child: 0, reader: 0 };
const count = ref(0);
const Child = { props: ["label"], setup: (props) => () => (renders.child++, props.label) };
const Reader = { setup: () => () => (renders.reader++, count.value) };
await mount({ setup: () => () => (renders.parent++, [count.value, h(Child, { label: "same" }), h(Reader)]) });
for (let i = 0; i < 3; i++) {
  count.value++;
  await nextTick();
}
console.log(renders);
```

```text
{ parent: 4, child: 1, reader: 4 }
```

У React `Child` перемалювався б тричі без `memo`. Тут захист уже є — **доки пропси ті самі**. Новий об'єкт чи функція щоразу його знімає:

```js
let renders = 0;
const Child = { props: ["options"], setup: () => () => (renders++, "") };
const count = ref(0);
const stable = { size: 1 };
for (const options of [() => ({ size: 1 }), () => stable]) {
  renders = 0;
  await mount({ setup: () => () => [count.value, h(Child, { options: options() })] });
  count.value++;
  await nextTick();
  console.log(renders);
}
```

```text
2
1
```

У шаблоні сталий об'єкт збирач підійме сам, а обробник `@click="…"` закешує.

## 4. Динамічний компонент

**App.vue**

```vue
<script setup>
const Info = { template: "<b>info</b>" };
const Photos = { template: "<i>photos</i>" };
const tabs = { Info, Photos };
const current = ref("Info");
</script>

<template>
  <button v-for="(tab, name) in tabs" :key="name" @click="current = name">{{ name }}</button>
  <component :is="tabs[current]" />
</template>
```

```js
await mount(App);
await click("Photos");
console.log(html().match(/<(i|b)>.*/)[0]);
```

```text
<i>photos</i>
```

`:is` приймає компонент або назву тега. Зручно й для «посилання чи кнопка»: `<component :is="href ? 'a' : 'button'">`.

## 5. Рекурсія

Файл `Tree.vue` може вжити `<Tree>` сам у собі:

**Tree.vue**

```vue
<script setup>
defineProps(["node"]);
</script>

<template>
  <li>
    {{ node.name }}
    <ul v-if="node.children">
      <Tree v-for="child in node.children" :key="child.name" :node="child" />
    </ul>
  </li>
</template>
```

```js
const node = { name: "a", children: [{ name: "b", children: [{ name: "c" }] }, { name: "d" }] };
await mount(Tree, { node });
console.log(document.querySelectorAll("li").length, text().replace(/\s+/g, " ").trim());
```

```text
4 a b c d
```

## 6. Асинхронний

Код важкого компонента завантажиться, коли він знадобиться:

```js
const Chart = defineAsyncComponent(() => import("./Chart.vue"));
```

Є повна форма: `loadingComponent`, `errorComponent`, `delay` (типово 200 мс, щоб заглушка не блимала), `timeout`.

```js
let tries = 0;
const Flaky = defineAsyncComponent({
  loader: async () => {
    await sleep(5);
    if (++tries < 3) throw new Error("network");
    return { template: "loaded" };
  },
  onError: (error, retry, fail, attempts) => (attempts < 5 ? retry() : fail()),
});
await mount({ render: () => h(Flaky) });
await sleep(60);
console.log(text(), "| tries:", tries);
```

```text
loaded | tries: 3
```

## 7. Де провести межу

Виносьте в окремий, коли:

- є **власний стан**, що нікому більше не потрібен;
- є **назва** зі світу задачі: `PriceTag`, `UserAvatar`;
- щось змінюється **часто** поруч із важким, що не змінюється;
- вжито тричі.

Не виносьте лише через довжину файла: десять пропсів у договорі гірші за сто рядків.

Корисний поділ: **сторінка** знає, звідки дані; **вигляд** отримує пропси й шле події — його легко показати, перевірити, вжити деінде.

## Кілька способів зрозуміти

**1. Побутовий прилад.** Кнопки й екран назовні, схема всередині. Щоб користуватися мікрохвильовкою, схеми не вчать.

**2. Функція.** Пропси — параметри, події — колбеки, слоти — теж параметри, лише розміткою.

### Ключовий приклад: кнопка з варіаціями — трьома способами

**Flags.vue**

```vue
<script setup>
defineProps({ text: String, icon: String, loading: Boolean, iconRight: Boolean });
</script>

<template>
  <button :disabled="loading">
    <i v-if="icon && !iconRight">{{ icon }}</i>{{ loading ? "…" : text
    }}<i v-if="icon && iconRight">{{ icon }}</i>
  </button>
</template>
```

**Slotted.vue**

```vue
<script setup>
defineProps({ loading: Boolean });
</script>

<template>
  <button :disabled="loading"><template v-if="loading">…</template><slot v-else /></button>
</template>
```

**Delete.vue**

```vue
<template>
  <Slotted><i>x</i>Delete</Slotted>
</template>
```

```js
const shape = () => $("button").textContent.trim();
await mount(Flags, { text: "Delete", icon: "x" });
console.log("flags:  ", shape(), "| title passes:", $("button").title === "hint");
await mount({ render: () => h(Slotted, { title: "hint" }, () => [h("i", "x"), "Delete", h("b", "3")]) });
console.log("slot:   ", shape(), "| title passes:", $("button").title === "hint");
await mount(Delete, { title: "hint" });
console.log("special:", shape(), "| title passes:", $("button").title === "hint");
```

```text
flags:   xDelete | title passes: false
slot:    xDelete3 | title passes: true
special: xDelete | title passes: true
```

- **Прапорці** — лічильник поруч із текстом уже не додати: потрібен ще один пропс.
- **Слот** ✓ — усередині що завгодно.
- **Спеціальний над загальним** ✓ — готове рішення для частого випадку, без копії.

**Урок:** загальний компонент дає **місце**, спеціальний — **рішення**. Прапорці намагаються бути обома.

### Передбачте

1. Батько змінив стан, якого дитина не отримує. 2. `:options="{ a: 1 }"` у шаблоні: чи новий об'єкт щоразу? 3. Подія дитини дитини: чи почує дідусь?

*Міркування:* 1 — дитина мовчить. 2 — ні: збирач виніс сталий об'єкт. А з `{ a: n }` — новий, коли рендериться батько. 3 — ні: події компонентів не спливають.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| пропс на кожен вигляд | 20 прапорців | слоти |
| правка об'єкта з пропса | непомітний зв'язок | подія |
| `$parent`, `$refs.child.data` | ламається від перестановки | договір |
| усе глобально | велика збірка | імпорт |
| однослівна назва `Header` | збіг із тегом | `AppHeader` |

## Шпаргалка

```text
договір: пропси ↓ · події ↑ · v-model ↕ · слоти (розмітка) · provide (крізь)
<component :is="X">   defineAsyncComponent(() => import(…))
дитина оновлюється, коли змінився ЇЇ пропс або прочитане нею
сторінка (дані) → вигляд (пропси, події)
```

## Задачі для закріплення

### Рівень 1

**1.** Посилання або кнопка.

```js
const L = {
  props: ["href"],
  template: `<component :is="href ? 'a' : 'button'" :href="href"><slot /></component>`,
};
await mount({ components: { L }, template: `<L href="/">a</L><L>b</L>` });
console.log(html());
```

**2.** Функціональний компонент.

```js
const Tag = (p) => h("b", `#${p.name}`);
Tag.props = ["name"];
await mount({ render: () => [h(Tag, { name: "a" }), h(Tag, { name: "b" })] });
console.log(text());
```

**3.** Скільки рендерів дитини?

```js
let r = 0;
const a = ref(1);
const C = { props: ["even"], setup: (p) => () => (r++, String(p.even)) };
await mount({ setup: () => () => h(C, { even: a.value % 2 === 0 }) });
for (const v of [3, 5, 6]) {
  a.value = v;
  await nextTick();
}
console.log(r);
```

**4.** Чому `<user-card />` у звичайному HTML-файлі ламає сторінку?

### Рівень 2

**5.** Перешліть усі слоти всередину.

```js
const In = { template: `<p><slot name="a" /><slot /></p>` };
const Out = {
  components: { In },
  template: `<In><template v-for="(_, n) in $slots" #[n]="p"><slot :name="n" v-bind="p ?? {}" /></template></In>`,
};
await mount({ components: { Out }, template: `<Out><template #a>A</template>B</Out>` });
console.log(html());
```

**6.** Батько відкриває вікно дитини двома способами. Який кращий?

**7.** Дерево з підрахунком вузлів (рекурсія без компонента).

```js
const T = (p) => h("ul", [h("li", p.n.v), ...(p.n.c ?? []).map((x) => h(T, { n: x }))]);
T.props = ["n"];
await mount({ render: () => h(T, { n: { v: 1, c: [{ v: 2 }, { v: 3, c: [{ v: 4 }] }] } }) });
console.log(document.querySelectorAll("li").length);
```

### Рівень 3

**8.** Компонент на 700 рядків. З чого почати?

**9.** Чому події не спливають, як у DOM?

### Відповіді

1. `<a href="/">a</a><button>b</button>`

2. `#a#b`

3. `2`

4. Браузер не знає самозакривних тегів: усе далі стане вмістом. Пишіть `<user-card></user-card>`.

5. `<p>AB</p>`

6. `v-model:open` — стан видно й ним можна керувати. `ref` і `open()` через `defineExpose` — коли відкриття є разовою дією й батькові байдуже до стану.

7. `4`

8. Винести composables за справами (дані, фільтри, вибір), потім — шматки з власним станом. Розмітку без стану виносити останньою.

9. Подія — частина договору саме цього компонента. Якби спливала, далекий предок залежав би від нутрощів, про які не знає.
