# defineModel: двобічний зв'язок

`v-model` — не магія, а скорочення: «передай значення вниз і слухай, коли дитина попросить його змінити». На полях Vue робить це сам, у власному компоненті — `defineModel`.

Пов'язані нотатки: [13-props-and-emits.md](13-props-and-emits.md), [06-forms-and-events.md](../06-forms-and-events.md), [04-computed.md](04-computed.md).

## 1. Одне й те саме тричі

**Short.vue**

```vue
<script setup>
const model = defineModel();
</script>

<template><input v-model="model" /></template>
```

**Long.vue**

```vue
<script setup>
defineProps(["modelValue"]);
defineEmits(["update:modelValue"]);
</script>

<template><input :value="modelValue" @input="$emit('update:modelValue', $event.target.value)" /></template>
```

**App.vue**

```vue
<script setup>
const a = ref("tea");
const b = ref("mug");
</script>

<template>
  <Short v-model="a" />
  <Long :model-value="b" @update:model-value="(value) => (b = value)" />
  <p>{{ a }} {{ b }}</p>
</template>
```

```js
await mount(App);
await type("green tea");
await type("big mug", "input:nth-of-type(2)");
console.log($("p").textContent);
```

```text
green tea big mug
```

`defineModel()` повертає `ref`: читання — пропс, запис — подія. Його можна передати далі в `v-model`, стежити, віддати composable.

## 2. Хто власник

**Field.vue**

```vue
<script setup>
const model = defineModel({ default: "own" });
</script>

<template>
  <input v-model="model" /><i>{{ model }}</i>
</template>
```

```js
await mount(Field);
await type("free");
console.log("no v-model:   ", $("i").textContent);
await mount(Field, { modelValue: "fixed" });
await type("try");
console.log("value only:   ", $("i").textContent);
await mount(Field, {
  modelValue: "fixed",
  "onUpdate:modelValue": (value) => console.log("asked for", value),
});
await type("try");
console.log("parent silent:", $("i").textContent);
```

```text
no v-model:    free
value only:    try
asked for try
parent silent: fixed
```

- Батько нічого не дав або дав **лише значення** — компонент живе **сам**, від цього значення.
- Дав значення **і слухача** — головний батько: без його згоди нічого не зміниться.

Один компонент працює і керованим, і самостійним. У React для цього пишуть окремий хук.

Після запису значення не свіже одразу, якщо власник — батько: `model.value = 5; model.value` поверне старе до наступного оновлення.

**Child.vue**

```vue
<script setup>
const model = defineModel();
const go = () => {
  model.value++;
  model.value++;
  console.log("right after:", model.value);
};
</script>

<template>
  <button @click="go">{{ model }}</button>
</template>
```

```js
const n = ref(0);
await mount({
  setup: () => () => h(Child, { modelValue: n.value, "onUpdate:modelValue": (value) => (n.value = value) }),
});
await click("0");
console.log("parent has:", n.value);
```

```text
right after: 0
parent has: 1
```

Дві зміни дали +1. Рахуйте в локальну змінну й пишіть раз.

## 3. Кілька й з іменем

**Range.vue**

```vue
<script setup>
const from = defineModel("from", { type: Number });
const to = defineModel("to", { type: Number });
</script>

<template>
  <button @click="from--">from {{ from }}</button>
  <button @click="to++">to {{ to }}</button>
</template>
```

**App.vue**

```vue
<script setup>
const range = reactive({ from: 3, to: 5 });
</script>

<template>
  <Range v-model:from="range.from" v-model:to="range.to" />
  <p>{{ range }}</p>
</template>
```

```js
await mount(App);
await click("from 3");
await click("to 5");
console.log(JSON.stringify(JSON.parse($("p").textContent)));
```

```text
{"from":2,"to":6}
```

## 4. Перетворити на межі

`get` і `set` — усередині показуємо одне, назовні віддаємо інше:

**Price.vue**

```vue
<script setup>
const model = defineModel({
  get: (cents) => (cents / 100).toFixed(2),
  set: (text) => Math.round(Number(text) * 100),
});
</script>

<template><input v-model.lazy="model" /></template>
```

```js
const cents = ref(1250);
await mount({
  setup: () => () =>
    h(Price, { modelValue: cents.value, "onUpdate:modelValue": (value) => (cents.value = value) }),
});
const field = $("input");
const shown = field.value;
field.value = "9.99";
field.dispatchEvent(new Event("change"));
await settle();
console.log(shown, "→", cents.value);
```

```text
12.50 → 999
```

Власні модифікатори: `v-model.upper` приходить другим елементом:

**Field.vue**

```vue
<script setup>
const [model, modifiers] = defineModel({
  set: (value) => (modifiers.upper ? value.toUpperCase() : value),
});
</script>

<template><input v-model="model" /></template>
```

**App.vue**

```vue
<script setup>
const code = ref("");
</script>

<template>
  <Field v-model.upper="code" />
  <p>{{ code }}</p>
</template>
```

```js
await mount(App);
await type("abc");
console.log($("p").textContent);
```

```text
ABC
```

## 5. Об'єкт у `v-model`

Форма з полів — спокуса писати `v-model="model.name"`. Це **зміна вкладеного**: подія не піде, власник не дізнається.

**Direct.vue**

```vue
<script setup>
const model = defineModel();
</script>

<template><input v-model="model.name" /></template>
```

**Copy.vue**

```vue
<script setup>
const model = defineModel();
const set = (key, value) => (model.value = { ...model.value, [key]: value });
</script>

<template><input :value="model.name" @input="set('name', $event.target.value)" /></template>
```

```js
for (const Form of [Direct, Copy]) {
  let events = 0;
  const user = ref({ name: "Ann", age: 5 });
  const change = (value) => (events++, (user.value = value));
  await mount({ setup: () => () => h(Form, { modelValue: user.value, "onUpdate:modelValue": change }) });
  await type("Bob");
  console.log(Form.__name.padEnd(6), JSON.stringify(user.value), "| events:", events);
}
```

```text
Direct {"name":"Bob","age":5} | events: 0
Copy   {"name":"Bob","age":5} | events: 1
```

Дані оновилися в обох, а подій у першому — нуль. Прийнятно, якщо форма — невід'ємна частина батька; погано, якщо батько перевіряє, зберігає історію чи дає скасувати. Частий компроміс — локальна **чернетка** й одна подія `save`.

## 6. `useModel`

Без `<script setup>` те саме робить `useModel(props, "modelValue")`, а пропс і подію оголошують вручну. Збирач розгортає `defineModel` саме в нього.

## Кілька способів зрозуміти

**1. Спільний документ.** Обидва бачать одне. Але правку вносить **власник**, коли ви натиснули «запропонувати».

**2. Телефонна розмова.** `:value` — вам кажуть, `@update` — ви відповідаєте. `v-model` — просто трубка, де є обидва боки.

### Ключовий приклад: лічильник від 1 до 5 — трьома способами

**Local.vue**

```vue
<script setup>
const { value } = defineProps(["value"]);
const n = ref(value);
</script>

<template>
  <button @click="n++">{{ n }}</button>
</template>
```

**Model.vue**

```vue
<script setup>
const n = defineModel();
</script>

<template>
  <button @click="n = Math.min(5, n + 1)">{{ n }}</button>
</template>
```

**Asks.vue**

```vue
<script setup>
defineProps(["value"]);
defineEmits(["more"]);
</script>

<template>
  <button @click="$emit('more')">{{ value }}</button>
</template>
```

```js
const check = async (name, view) => {
  const n = ref(4);
  await mount({ setup: () => () => view(n) });
  $("button").click();
  await settle();
  $("button").click();
  await settle();
  const seen = text();
  n.value = 1;
  await nextTick();
  console.log(name.padEnd(6), "child:", seen, "| after parent reset:", text());
};
await check("local", (n) => h(Local, { value: n.value }));
await check("model", (n) =>
  h(Model, { modelValue: n.value, "onUpdate:modelValue": (value) => (n.value = value) }),
);
await check("asks", (n) => h(Asks, { value: n.value, onMore: () => (n.value = Math.min(5, n.value + 1)) }));
```

```text
local  child: 6 | after parent reset: 6
model  child: 5 | after parent reset: 1
asks   child: 5 | after parent reset: 1
```

- **Копія** — два різні числа: батько скинув, дитина не помітила.
- **`defineModel`** ✓ — одне число; правило в дитини.
- **Подія** ✓ — одне число; правило в батька, а дитина лише повідомляє намір.

**Урок:** `v-model` — для **значення**, яке редагують. Для **дій** («купити», «видалити») — звичайні події.

### Передбачте

1. `v-model` на компоненті без `defineModel`. 2. `defineModel()` і батько без `v-model`. 3. `v-model="user.name"` на компоненті, `user` — `reactive`.

*Міркування:* 1 — значення й слухач упадуть на кореневий вузол як атрибути. 2 — власний стан. 3 — гаразд: у батька розгорнеться в `user.name = $event`.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| `const x = ref(props.modelValue)` | копія | `defineModel` |
| подвійна зміна поспіль | врахована одна | порахувати, записати раз |
| `v-model="model.field"` | зміна без події | копія або чернетка |
| `default` у `defineModel`, а в батька `undefined` | значення розійшлися | початкове дає батько |
| усе через `v-model` | намір губиться | події дій |

## Шпаргалка

```text
v-model="x"        =  :modelValue="x" @update:modelValue="x = $event"
v-model:title="t"  =  :title="t" @update:title="t = $event"
const m = defineModel()           const t = defineModel("title", { type: String })
const [m, mods] = defineModel({ get, set })
```

## Задачі для закріплення

### Рівень 1

**1.** Розгорніть `v-model:open.once="x"` подумки: які пропс і подія?

**2.** Прапорець як компонент (без `defineModel`).

```js
const C = {
  props: ["modelValue"],
  emits: ["update:modelValue"],
  template: `<button @click="$emit('update:modelValue', !modelValue)">{{ modelValue ? "on" : "off" }}</button>`,
};
await mount({ components: { C }, setup: () => ({ v: ref(false) }), template: `<C v-model="v" />` });
await click("off");
console.log(text());
```

**3.** `useModel` вручну.

```js
const C = {
  props: ["modelValue"],
  emits: ["update:modelValue"],
  setup(p) {
    const m = useModel(p, "modelValue");
    return { m };
  },
  template: `<input v-model="m">`,
};
const v = ref("a");
await mount({ components: { C }, setup: () => ({ v }), template: `<C v-model="v" />` });
await type("b");
console.log(v.value);
```

**4.** Записуваний `computed` замість `useModel`.

```js
const C = {
  props: ["modelValue"],
  emits: ["update:modelValue"],
  setup(p, { emit }) {
    return { m: computed({ get: () => p.modelValue, set: (x) => emit("update:modelValue", x) }) };
  },
  template: `<input v-model="m">`,
};
const v = ref("a");
await mount({ components: { C }, setup: () => ({ v }), template: `<C v-model="v" />` });
await type("c");
console.log(v.value);
```

### Рівень 2

**5.** Чернетка: зберегти або скасувати.

```js
const C = {
  props: ["u"],
  emits: ["save"],
  setup(p) {
    const d = ref({ ...p.u });
    return { d, cancel: () => (d.value = { ...p.u }) };
  },
  template: `<input v-model="d.name"><button @click="$emit('save', d)">save</button><button @click="cancel">cancel</button>`,
};
const u = ref({ name: "Ann" });
await mount({ components: { C }, setup: () => ({ u }), template: `<C :u="u" @save="u = $event" />` });
await type("Bob");
await click("cancel");
const a = $("input").value;
await type("Cid");
const b = u.value.name;
await click("save");
console.log(a, b, u.value.name);
```

**6.** Список рядків, кожен через `v-model`.

```js
const C = {
  props: ["modelValue"],
  emits: ["update:modelValue"],
  template: `<input :value="modelValue" @input="$emit('update:modelValue', $event.target.value)">`,
};
const l = ref(["a", "b"]);
await mount({
  components: { C },
  setup: () => ({ l }),
  template: `<C v-for="(_, i) in l" :key="i" v-model="l[i]" />`,
});
await type("z", "input:nth-of-type(2)");
console.log(l.value);
```

**7.** Чому числове поле з `defineModel({ type: Number })` попереджає після введення?

### Рівень 3

**8.** Дизайн-система: `Select`, `Input`, `Switch`. Який договір обрати?

**9.** Чим це відрізняється від «двобічного зв'язування», за яке критикували старі каркаси?

### Відповіді

1. Пропс `open`, подія `update:open`; модифікатор `once` потрапить у другий елемент `defineModel` як `{ once: true }`, без власної дії.

2. `on`

3. `b`

4. `c`

5. `Ann Ann Cid`

6. `["a", "z"]`

   Саме `l[i]`: змінна циклу `v-for="x in l"` — копія, у неї писати не можна.

7. `<input>` віддає рядок. Усередині — `v-model.number="model"`, або перетворення в `set`.

8. У всіх однаковий `v-model`, решта атрибутів — на внутрішній елемент. Хто вивчив один, знає всі.

9. Там зв'язок був прихований і довільний. Тут — явний пропс і явна подія: власник один і може відмовити.
