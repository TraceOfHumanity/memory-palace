# useSlots, useAttrs, useId та інші малі помічники

Кілька функцій, що дають доступ до того, що в шаблоні й так під рукою, — `$slots`, `$attrs` — і до того, чого там немає: сталих ідентифікаторів, класів модуля, вузла-господаря. Уживають рідко, та коли треба — нічим не замінити.

Пов'язані нотатки: [05-slots.md](../05-slots.md), [13-props-and-emits.md](13-props-and-emits.md), [11-vue-ssr.md](../11-vue-ssr.md).

## 1. `useSlots`

Що передав батько. У шаблоні — `$slots`, у скрипті — функція:

**Card.vue**

```vue
<script setup>
const slots = useSlots();
console.log(Object.keys(slots));
</script>

<template>
  <section>
    <header v-if="$slots.header"><slot name="header" /></header>
    <slot>empty</slot>
  </section>
</template>
```

**App.vue**

```vue
<template>
  <Card>text</Card>
  <Card><template #header>Title</template></Card>
</template>
```

```js
await mount(App);
console.log(html());
```

```text
["default"]
["header"]
<section><!--v-if-->text</section><section><header>Title</header>empty</section>
```

Без перевірки `v-if="$slots.header"` лишився б порожній `<header>` зі своїми відступами.

Слот — **функція**, що повертає вузли; викликайте її в рендері, а не в `setup`. У функції рендеру це основний спосіб:

```js
const List = {
  props: ["items"],
  setup(props) {
    const slots = useSlots();
    return () =>
      h(
        "ul",
        props.items.map((item, index) => h("li", { key: item }, slots.default({ item, index }))),
      );
  },
};
await mount({
  render: () => h(List, { items: ["tea", "mug"] }, { default: ({ item, index }) => `${index + 1}. ${item}` }),
});
console.log(html());
```

```text
<ul><li>1. tea</li><li>2. mug</li></ul>
```

Типи слотів описує `defineSlots<{ default(props: { item: string }): any }>()`.

## 2. `useAttrs`

Усе передане, що не оголошено пропсом чи подією:

**Button.vue**

```vue
<script setup>
defineOptions({ inheritAttrs: false });
defineProps(["tone"]);
const attrs = useAttrs();
const rest = computed(() => Object.keys(attrs));
</script>

<template>
  <span :class="[tone, $attrs.class]"
    ><button v-bind="{ ...$attrs, class: undefined }">{{ rest }}</button></span
  >
</template>
```

```js
await mount(Button, { tone: "loud", class: "big", title: "hint", onClick: () => console.log("clicked") });
$("button").click();
console.log(html().replaceAll("&quot;", "'"));
```

```text
clicked
<span class="loud big"><button title="hint">[
  "class",
  "title",
  "onClick"
]</button></span>
```

Клас — обгортці, решта — кнопці. Слухачі теж тут: `onClick`.

Реактивність у нього **груба**: Vue сповіщає «щось у `attrs` змінилося», без назви. Тому `computed` прокидається від чужого атрибута:

```js
const Child = {
  setup() {
    const attrs = useAttrs();
    const title = computed(() => (runs++, attrs.title));
    return () => title.value;
  },
};
let runs = 0;
await mount(Child, { title: "a", lang: "en" });
await update({ lang: "uk" });
console.log(text(), "| runs:", runs);
await update({ title: "b" });
console.log(text(), "| runs:", runs);
```

```text
a | runs: 2
b | runs: 3
```

Документація взагалі радить на цю реактивність не покладатися. Потрібно стежити — оголосіть пропсом: він точний і перевірений.

## 3. `useId`

Ідентифікатор, унікальний у застосунку й **однаковий** на сервері та в браузері:

**Field.vue**

```vue
<script setup>
const { label, error } = defineProps(["label", "error"]);
const id = useId();
</script>

<template>
  <label :for="id">{{ label }}</label>
  <input :id="id" :aria-describedby="error ? `${id}-error` : undefined" />
  <p v-if="error" :id="`${id}-error`">{{ error }}</p>
</template>
```

```js
await mount({ render: () => [h(Field, { label: "Email", error: "no @" }), h(Field, { label: "Name" })] });
const inputs = [...document.querySelectorAll("input")];
console.log(
  inputs.map((input) => input.labels[0].textContent),
  inputs[0].id !== inputs[1].id,
);
console.log(document.getElementById(inputs[0].getAttribute("aria-describedby")).textContent);
```

```text
["Email", "Name"] true
no @
```

`Math.random()` чи лічильник модуля на сервері й у браузері розійшлися б. Не для `:key` у списках: там потрібен ідентифікатор **даних**. Два застосунки на сторінці розрізняє `app.config.idPrefix`.

## 4. `useCssModule`

Класи з `<style module>` мають власні, неповторні імена. У шаблоні — `$style`, у скрипті:

```vue
<script setup>
import { useCssModule } from "vue";

const style = useCssModule();
const names = { on: style.active, off: style.idle };
</script>

<template><p :class="$style.active">hi</p></template>

<style module>
.active {
  color: green;
}
</style>
```

А стан у CSS передає `v-bind` просто в стилях — змінна оновлюється без нового рендеру правил:

**Bar.vue**

```vue
<script setup>
const { percent } = defineProps(["percent"]);
</script>

<template><div class="bar" /></template>

<style scoped>
.bar {
  width: v-bind("percent + 'px'");
}
</style>
```

```js
await mount(Bar, { percent: 40 });
const first = $(".bar").offsetWidth;
await update({ percent: 90 });
await sleep(5);
console.log(first, "→", $(".bar").offsetWidth);
```

```text
40 → 90
```

## 5. `useHost`, `useShadowRoot`

Для компонентів, зібраних у **веб-компоненти** через `defineCustomElement`:

```js
const Badge = defineCustomElement({
  props: { label: String },
  setup() {
    const host = useHost();
    const root = useShadowRoot();
    onMounted(() => console.log(host.localName, root.innerHTML));
    return () => h("b", "new");
  },
  styles: [`b { color: red }`],
});
customElements.define("my-badge", Badge);
document.body.append(new Badge({ label: "x" }));
await settle();
```

```text
my-badge <style>b { color: red }</style><b>new</b>
```

Такий елемент працює на будь-якій сторінці, без Vue довкола.

## 6. `getCurrentInstance` і `useSSRContext`

`getCurrentInstance()` дає внутрішній екземпляр. Для авторів бібліотек: перевірити, чи ми взагалі в компоненті. У застосунку — не треба: `proxy`, `ctx` можуть змінитися будь-коли.

`useSSRContext()` — об'єкт поточного **запиту** на сервері: заголовки, стан для клієнта. У браузері його немає.

```js
const Page = {
  setup() {
    const context = useSSRContext();
    context.title = "Tea";
    return () => h("p", "page");
  },
};
const context = {};
const body = await renderToString(h(Page), context);
console.log(body, context.title);
```

```text
<p>page</p> Tea
```

## Кілька способів зрозуміти

**1. Посилка.** Пропси — те, що в накладній. `attrs` — решта, що поклали в коробку. Слоти — креслення, за якими доробите самі.

**2. Номерок у гардеробі.** `useId` дає номерок речі; важливо лише, що в гардеробника і у вас він однаковий.

### Ключовий приклад: обгортка над полем — трьома способами

**Listed.vue**

```vue
<script setup>
defineProps(["label", "type"]);
</script>

<template>
  <label>{{ label }}<input :type="type" /></label>
</template>
```

**Falls.vue**

```vue
<script setup>
defineProps(["label"]);
</script>

<template>
  <label>{{ label }}<input /></label>
</template>
```

**Passed.vue**

```vue
<script setup>
defineOptions({ inheritAttrs: false });
defineProps(["label"]);
</script>

<template>
  <label :class="$attrs.class">{{ label }}<input v-bind="{ ...$attrs, class: undefined }" /></label>
</template>
```

```js
for (const Field of [Listed, Falls, Passed]) {
  await mount(Field, { label: "Age", type: "number", min: 0, class: "wide" });
  const input = $("input");
  console.log(
    Field.__name.padEnd(6),
    "| type:",
    input.type,
    "| min:",
    JSON.stringify(input.min),
    "| class on label:",
    $("label").className === "wide",
  );
}
```

```text
Listed | type: text | min: "" | class on label: true
Falls  | type: text | min: "" | class on label: true
Passed | type: number | min: "0" | class on label: true
```

- **Перелічити** — `min` упав на `<label>`; кожен новий атрибут треба дописувати.
- **Нічого не робити** — усе на `<label>`, поле нічого не отримало.
- **Передати далі** ✓ — будь-який атрибут працює, а вигляд керується класом зовні.

**Урок:** обгортка над тегом має поводитися **як тег**: приймати все, що приймає він.

### Передбачте

1. `useAttrs().class` після зміни класу батьком. 2. Компонент із двома кореневими вузлами й `class="x"`. 3. `useId()` двічі в одному компоненті.

*Міркування:* 1 — свіже; та коли треба стежити, кращий пропс. 2 — Vue не знає, куди покласти: попередження, доки не вкажете `v-bind="$attrs"`. 3 — два різні.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| будувати логіку на `attrs.x` | груба реактивність, немає перевірки | пропс |
| `slots.default()` у `setup` | попередження, не оновлюється | у рендері |
| `useId` як `key` | усе перестворюється | id даних |
| забути `inheritAttrs: false` | атрибут двічі | вимкнути |
| `getCurrentInstance().proxy` замість `this` | ламається | пропси, `emit`, `ref` |

## Шпаргалка

```text
$slots.name / useSlots()   — чи передали, викликати в рендері
$attrs / useAttrs()        — решта; стежити — лише за пропсами
defineOptions({ inheritAttrs: false, name })
useId()                    — for, aria-*;  не key
v-bind("expr") у <style>   — стан у CSS
```

## Задачі для закріплення

### Рівень 1

**1.** Чи порожній слот?

```js
const C = {
  setup() {
    const s = useSlots();
    return () => (s.default ? "yes" : "no");
  },
};
await mount({ components: { C }, template: `<C /><C>x</C>` });
console.log(text());
```

**2.** Куди потрапить `data-x`?

```js
const C = { template: `<div><b /></div>` };
await mount(C, { "data-x": 1 });
console.log(html());
```

**3.** Два корені.

```js
const C = { template: `<i /><b />` };
await mount(C, { title: "t" });
console.log(html());
```

**4.** Злиття класів і слухачів.

```js
let n = 0;
const C = { setup: () => ({ own: () => n++ }), template: `<button class="a" @click="own">x</button>` };
await mount(C, { class: "b", onClick: () => n++ });
await click("x");
console.log($("button").className, n);
```

### Рівень 2

**5.** Обгортка, що додає всім дітям слота рядок.

```js
const W = {
  setup(_, { slots }) {
    return () => slots.default().map((v) => h("li", null, [v]));
  },
};
await mount({
  render: () =>
    h(
      "ul",
      h(W, () => [h("b", 1), h("b", 2)]),
    ),
});
console.log(html());
```

**6.** Об'єднайте пропси з кількох джерел.

```js
let n = 0;
const p = mergeProps({ class: "a", onClick: () => n++ }, { class: "b", id: "x", onClick: () => n++ });
await mount({ render: () => h("button", p, "go") });
await click("go");
console.log(html(), n);
```

**7.** Пов'яжіть підказку з кнопкою.

```js
const T = {
  setup() {
    const id = useId();
    return { id };
  },
  template: `<button :aria-describedby="id">?</button><span :id="id" role="tooltip">help</span>`,
};
await mount(T);
console.log(document.getElementById($("button").getAttribute("aria-describedby")).textContent);
```

### Рівень 3

**8.** Чому `attrs` не зробили точно реактивним, як пропси?

**9.** Бібліотека кнопок: пропси чи `attrs` для `disabled`, `type`, `aria-label`?

### Відповіді

1. `noyes`

2. `<div data-x="1"><b></b></div>`

3. Результат:

   ```text
   warning: [Vue warn]: Extraneous non-props attributes (title) were passed to component but could not be automatically inherited because component renders fragment or text or teleport root nodes. 
   <i></i><b></b>
   ```

4. `a b 2`

5. `<ul><li><b>1</b></li><li><b>2</b></li></ul>`

6. `<button class="a b" id="x">go</button> 2`

7. `help`

8. Заради швидкості: будь-яка зміна від батька й так перемальовує дитину. Кому потрібна точність, оголошує пропс.

9. `attrs`: це властивості тега, їх не треба повторювати. Пропсами — лише своє: розмір, вигляд, стан завантаження.
