# useTemplateRef: дістатися до справжнього вузла

Шаблон описує, **що** має бути. Та фокус, прокрутка, вимір, полотно, чужа бібліотека потребують самого вузла. Для цього — атрибут `ref` у шаблоні й `useTemplateRef` у скрипті.

Пов'язані нотатки: [02-ref.md](02-ref.md), [09-lifecycle.md](09-lifecycle.md), [11-next-tick.md](11-next-tick.md).

## 1. Вузол

**App.vue**

```vue
<script setup>
const field = useTemplateRef("email");
console.log("setup:  ", field.value);
onMounted(() => {
  console.log("mounted:", field.value);
  field.value.focus();
});
</script>

<template><input ref="email" type="email" /></template>
```

```js
await mount(App);
console.log(document.activeElement.type);
```

```text
setup:   null
mounted: <input>
email
```

Ім'я в `useTemplateRef("email")` збігається з `ref="email"`. Вузол є від `mounted` до зникнення.

До версії 3.5 писали `const email = ref(null)` — змінна мала зватися **так само**, як атрибут. Працює й досі, і такий код ви зустрінете. Новий спосіб не плутає стан із вузлом, тип виводиться сам, а ім'я можна брати динамічне.

## 2. `v-if`: то є, то немає

**App.vue**

```vue
<script setup>
const on = ref(false);
const box = useTemplateRef("box");
watch(box, (now, before) => console.log(before, "→", now));
</script>

<template>
  <button @click="on = !on">toggle</button>
  <p v-if="on" ref="box" />
</template>
```

```js
await mount(App);
await click("toggle");
await click("toggle");
```

```text
null → <p>
<p> → null
```

`ref` реактивний, тож за ним можна **спостерігати** — надійніше, ніж вгадувати мить через `nextTick`. `box.value?.focus()` — обов'язково зі знаком питання, коли вузол умовний.

## 3. У циклі

**App.vue**

```vue
<script setup>
const names = ref(["a", "b", "c"]);
const items = useTemplateRef("items");
const show = () => console.log(items.value.map((node) => node.textContent));
defineExpose({ show });
</script>

<template>
  <button @click="names.shift()">shift</button>
  <button @click="show">show</button>
  <i v-for="name in names" :key="name" ref="items">{{ name }}</i>
</template>
```

```js
await mount(App);
await click("show");
await click("shift");
await click("show");
```

```text
["a", "b", "c"]
["b", "c"]
```

Масив. **Порядок** не гарантовано таким, як у даних, після вставок і перестановок. Потрібна відповідність — функція:

**App.vue**

```vue
<script setup>
const names = ref(["a", "b"]);
const nodes = new Map();
const keep = (name) => (node) => (node ? nodes.set(name, node) : nodes.delete(name));
defineExpose({ names, nodes });
</script>

<template>
  <i v-for="name in names" :key="name" :ref="keep(name)">{{ name }}</i>
</template>
```

```js
const app = ref();
await mount({ render: () => h(App, { ref: app }) });
console.log([...app.value.nodes.keys()]);
app.value.names = ["c", "b"];
await nextTick();
console.log([...app.value.nodes.keys()].sort(), app.value.nodes.get("c").textContent);
```

```text
["a", "b"]
["b", "c"] c
```

`:ref` із функцією отримує вузол, а під час зникнення — `null`. Стрілка в шаблоні нова щорендеру, тож викликається часто: робіть її дешевою.

## 4. Компонент

`ref` на компоненті дає його екземпляр — лише те, що він відкрив:

**Field.vue**

```vue
<script setup>
const input = useTemplateRef("input");
const secret = ref(42);
defineExpose({
  focus: () => input.value.focus(),
  clear: () => (input.value.value = ""),
});
</script>

<template><input ref="input" value="tea" /></template>
```

**App.vue**

```vue
<script setup>
const field = useTemplateRef("field");
const run = () => {
  field.value.focus();
  field.value.clear();
  console.log("secret:", field.value.secret, "| root:", field.value.$el);
};
</script>

<template><Field ref="field" /><button @click="run">run</button></template>
```

```js
await mount(App);
await click("run");
console.log(document.activeElement === $("input"), JSON.stringify($("input").value));
```

```text
secret: undefined | root: <input>
true ""
```

`<script setup>` закритий; Options API — навпаки, відкритий увесь. Відкривайте **дії** (`focus`, `open`), а не стан: стан іде пропсами й подіями. `$el` чужого компонента — крихко: змінять розмітку — зламається.

## 5. Чужа бібліотека

**Chart.vue**

```vue
<script setup>
const { points } = defineProps(["points"]);
const canvas = useTemplateRef("canvas");
let chart;
const createChart = (node, data) => {
  const draw = (next) => (node.dataset.points = next.join());
  draw(data);
  return { update: draw, destroy: () => console.log("destroyed") };
};
onMounted(() => (chart = createChart(canvas.value, points)));
watch(
  () => points,
  (now) => chart.update(now),
);
onUnmounted(() => chart.destroy());
</script>

<template><canvas ref="canvas" /></template>
```

```js
await mount(Chart, { points: [1, 2] });
await update({ points: [3, 4] });
console.log($("canvas").dataset.points);
unmount();
```

```text
3,4
destroyed
```

Чотири кроки для будь-якої: створити в `onMounted`, оновити у `watch`, знищити в `onUnmounted`, екземпляр тримати у звичайній змінній. Нутрощі вузла лишіть бібліотеці: не малюйте в ньому нічого шаблоном.

## 6. Чого не робити вузлом

Клас, текст, показ, стиль — це шаблон. Змінене вручну Vue перезапише, коли дійде черга, або не помітить зовсім.

## Кілька способів зрозуміти

**1. Номер телефону актора.** Сценарій (шаблон) каже, що грати. Номер потрібен, щоб сказати «підійди ближче» — і лише після початку вистави.

**2. Аварійний вихід.** Є завжди, користуються рідко.

### Ключовий приклад: відкрити вікно — трьома способами

**Exposed.vue**

```vue
<script setup>
const dialog = useTemplateRef("dialog");
defineExpose({ open: () => dialog.value.showModal() });
</script>

<template><dialog ref="dialog">exposed</dialog></template>
```

**Declared.vue**

```vue
<script setup>
const open = defineModel("open");
const dialog = useTemplateRef("dialog");
watchPostEffect(() => (open.value ? dialog.value.showModal() : dialog.value.close()));
</script>

<template><dialog ref="dialog" @close="open = false">declared</dialog></template>
```

```js
const isOpen = () => $("dialog").open;
await mount({ template: `<dialog>raw</dialog>` });
$("dialog").open = true;
console.log("raw attribute | open:", isOpen(), "| modal:", $("dialog").matches(":modal"));

const exposed = ref();
await mount({ render: () => h(Exposed, { ref: exposed }) });
exposed.value.open();
console.log("exposed       | open:", isOpen(), "| modal:", $("dialog").matches(":modal"));

const open = ref(false);
await mount({
  setup: () => () => h(Declared, { open: open.value, "onUpdate:open": (value) => (open.value = value) }),
});
open.value = true;
await nextTick();
const modal = $("dialog").matches(":modal");
$("dialog").close();
await sleep(20);
console.log("declared      | modal:", modal, "| state after Escape-like close:", open.value);
```

```text
raw attribute | open: true | modal: false
exposed       | open: true | modal: true
declared      | modal: true | state after Escape-like close: false
```

- **Атрибут** — відкрите, але не модальне: немає тла й пастки фокуса.
- **`defineExpose`** ✓ — просто, коли відкривають з однієї кнопки.
- **Через `v-model`** ✓ — стан видно батькові, закриття клавішею теж туди повертається.

**Урок:** назовні — **стан**, всередині — виклик вузла. Наказовий бік ховайте в один компонент.

### Передбачте

1. `useTemplateRef("a")`, а в шаблоні `ref="b"`. 2. `ref` на компоненті без `defineExpose`. 3. `box.value.remove()`.

*Міркування:* 1 — назавжди `null`. 2 — об'єкт без ваших полів, лише службове `$el`. 3 — вузол зник, а Vue цього не знає: далі можливі помилки.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| читати в `setup` | `null` | `onMounted`, `watch(box)` |
| без `?.` за `v-if` | `TypeError` | перевірити |
| покладатися на порядок у `v-for` | не той елемент | `Map` із ключем |
| відкривати стан через `defineExpose` | заплутаний потік | пропси, події |
| міняти DOM, яким керує Vue | перезапис, помилки | стан |

## Шпаргалка

```text
const el = useTemplateRef("name")      <input ref="name">
є від mounted до unmounted; v-if → null
v-for → масив;   :ref="(node) => …" → своя відповідність
на компоненті → лише defineExpose({ focus })
бібліотека: onMounted → watch → onUnmounted
```

## Задачі для закріплення

### Рівень 1

**1.** Виділіть текст поля після кліку.

```js
await mount({
  setup() {
    const i = useTemplateRef("i");
    return { pick: () => i.value.select() };
  },
  template: `<input ref="i" value="tea"><button @click="pick">go</button>`,
});
await click("go");
console.log($("input").selectionEnd - $("input").selectionStart);
```

**2.** Старий спосіб.

```js
await mount({
  setup() {
    const box = ref(null);
    onMounted(() => console.log(box.value.id));
    return { box };
  },
  template: `<p ref="box" id="x" />`,
});
```

**3.** Скільки вузлів у `v-for` із `v-if` усередині?

```js
await mount({
  setup() {
    const l = useTemplateRef("l");
    onMounted(() => console.log(l.value.length));
  },
  template: `<template v-for="n in 5"><i v-if="n % 2" ref="l" /></template>`,
});
```

**4.** Дізнайтеся, коли вузол з'явився.

```js
const on = ref(false);
await mount({
  setup() {
    const b = useTemplateRef("b");
    watch(b, (x) => x && console.log("here", x.isConnected), { flush: "post" });
    return { on };
  },
  template: `<b v-if="on" ref="b" />`,
});
on.value = true;
await nextTick();
```

### Рівень 2

**5.** Клік поза елементом.

```js
const useOutside = (el, f) => {
  const on = (e) => el.value?.contains(e.target) || f();
  onMounted(() => document.addEventListener("click", on));
  onUnmounted(() => document.removeEventListener("click", on));
};
let n = 0;
await mount({
  setup() {
    useOutside(useTemplateRef("m"), () => n++);
  },
  template: `<div ref="m"><button>in</button></div><button>out</button>`,
});
await click("in");
await click("out");
console.log(n);
```

**6.** Перший хибний рядок — у поле зору. Як знайти без порядку масиву?

**7.** Компонент відкриває всі методи `<video>`. Безпечний спосіб?

**8.** Зовнішня обгортка має віддати `ref` на внутрішній `<input>`.

```js
const Inner = {
  setup(_, { expose }) {
    const i = useTemplateRef("i");
    expose({
      get input() {
        return i.value;
      },
    });
  },
  template: `<input ref="i" id="deep">`,
};
const r = ref();
await mount({ render: () => h(Inner, { ref: r }) });
console.log(r.value.input.id);
```

### Рівень 3

**9.** Чому не `document.querySelector`?

**10.** Коли замість `ref` краща директива?

### Відповіді

1. `3`

2. `x`

3. `3`

4. `here true`

5. `1`

6. Тримати `Map` id → вузол через `:ref`-функцію; знайти перший хибний id у **даних** і взяти його вузол.

7. Відкрити лише потрібні: `defineExpose({ play: () => video.value.play(), pause: … })`. Решта лишається деталлю.

8. `deep`

9. Він шукає на всій сторінці: другий екземпляр компонента дасть чужий вузол. До того ж ламається від зміни класу чи `id`.

10. Коли та сама дія з вузлом повторюється в багатьох шаблонах: `v-focus`, `v-tooltip`. Докладно — [08-directives-and-plugins.md](../08-directives-and-plugins.md).
