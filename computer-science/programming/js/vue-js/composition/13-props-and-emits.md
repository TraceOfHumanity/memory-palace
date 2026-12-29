# defineProps і defineEmits: договір компонента

Дані йдуть **униз** пропсами, повідомлення — **вгору** подіями. Ці дві позначки описують увесь договір: що компонент приймає, що перевіряє, про що сповіщає. Решта — його особиста справа.

Пов'язані нотатки: [07-to-refs.md](07-to-refs.md), [14-v-model.md](14-v-model.md), [03-vue-components.md](../03-vue-components.md).

## 1. Оголосити пропси

**Card.vue**

```vue
<script setup>
const props = defineProps({
  title: { type: String, required: true },
  count: { type: Number, default: 1 },
  tone: { default: "plain", validator: (value) => ["plain", "loud"].includes(value) },
  tags: { type: Array, default: () => [] },
  open: Boolean,
});
console.log({ ...props });
</script>

<template><i /></template>
```

```js
await mount(Card, { title: "Tea", open: "" });
console.log("---");
await mount(Card, { count: "5", tone: "red" });
```

```text
{ title: "Tea", count: 1, tone: "plain", tags: [], open: true }
---
warning: [Vue warn]: Missing required prop: "title" 
warning: [Vue warn]: Invalid prop: type check failed for prop "count". Expected Number with value 5, got String with value "5". 
warning: [Vue warn]: Invalid prop: custom validator check failed for prop "tone". 
{ count: "5", tone: "red", tags: [], open: false, title: undefined }
```

- Порушення — **попередження** в розробці, а не помилка; значення пройде.
- `Boolean`: немає — `false` (а не `undefined`); `open=""` чи просто `<Card open>` — `true`.
- Масив і об'єкт за замовчуванням — функцією, щоб у кожного був свій.
- `count="5"` у шаблоні — **рядок**. Число: `:count="5"`.

У TypeScript — типом, а типові значення — просто в деструктуризації:

**Card.vue**

```vue
<script setup lang="ts">
const { title, count = 1 } = defineProps<{ title: string; count?: number }>();
</script>

<template>{{ title }} {{ count + 1 }}</template>
```

```js
await mount(Card, { title: "Tea" });
console.log(text());
```

```text
Tea 2
```

## 2. Живі, але чужі

**Child.vue**

```vue
<script setup>
const props = defineProps(["n"]);
const { n } = props;
const copy = ref(props.n);
const live = computed(() => props.n * 10);
const tryWrite = () => props.n++;
</script>

<template>
  <button @click="tryWrite">{{ n }} {{ copy }} {{ live }}</button>
</template>
```

```js
await mount(Child, { n: 1 });
await update({ n: 2 });
console.log(text());
await click("1 1 20");
```

```text
1 1 20
warning: [Vue warn] Set operation on key "n" failed: target is readonly. { n: 2 }
```

`const { n } = props` і `ref(props.n)` — копії. Розбирання **самого** `defineProps` збирач робить живим ([07-to-refs.md](07-to-refs.md)).

Писати в пропс не можна: батько все одно перезапише. Дві чесні потреби:

- **початкове значення** — `const text = ref(props.initial)`; назвіть так і пропс;
- **перетворення** — `computed`.

Вкладене змінити вийде, і попередження не буде. Але це правка чужих даних за спиною власника.

## 3. Події

**Search.vue**

```vue
<script setup>
const emit = defineEmits({
  search: (query) => typeof query === "string",
  clear: null,
});
const query = ref("");
</script>

<template>
  <input v-model="query" />
  <button @click="emit('search', query)">find</button>
  <button @click="$emit('clear')">clear</button>
</template>
```

**App.vue**

```vue
<template>
  <Search @search="(query) => log('search', query)" @clear.once="log('clear')" />
</template>

<script setup>
const log = (...args) => console.log(...args);
</script>
```

```js
await mount(App);
await type("tea");
await click("find");
await click("clear");
await click("clear");
```

```text
search tea
clear
```

- Подія йде **лише батькові**: не спливає вище, на відміну від DOM.
- Імена: у скрипті `updateName`, у шаблоні `@update-name` — Vue зводить одне до одного.
- Оголошуйте всі: неоголошений слухач потрапить на кореневий вузол і спрацює двічі, коли там справжня подія:

```js
const make = (emits) => ({ emits, template: `<button @click="$emit('click')">go</button>` });
for (const emits of [[], ["click"]]) {
  let calls = 0;
  await mount(make(emits), { onClick: () => calls++ });
  await click("go");
  console.log(JSON.stringify(emits), calls);
}
```

```text
warning: [Vue warn]: Component emitted event "click" but it is neither declared in the emits option nor as an "onClick" prop.
[] 2
["click"] 1
```

## 4. Подія чи пропс-функція

`:on-save="save"` теж працює — у Vue слухач і є пропсом `onSave`. Різниця: `emit` нічого не **повертає**. Треба дочекатися результату батька — пропс-функція:

**Form.vue**

```vue
<script setup>
const { save } = defineProps({ save: Function });
const status = ref("idle");
const submit = async () => {
  status.value = "saving";
  status.value = (await save()) ? "saved" : "failed";
};
</script>

<template>
  <button @click="submit">{{ status }}</button>
</template>
```

```js
await mount(Form, { save: async () => (await sleep(5), true) });
await click("idle");
const during = text();
await sleep(20);
console.log(during, "→", text());
```

```text
saving → saved
```

## 5. Решта атрибутів

`class`, `style`, `id`, неоголошені атрибути й слухачі самі потрапляють на **кореневий** вузол:

**Field.vue**

```vue
<script setup>
defineOptions({ inheritAttrs: false });
defineProps(["label"]);
</script>

<template>
  <label>{{ label }}<input v-bind="$attrs" /></label>
</template>
```

```js
await mount(Field, { label: "Email", type: "email", class: "wide", "data-id": 1 });
console.log(html());
```

```text
<label>Email<input type="email" class="wide" data-id="1"></label>
```

`inheritAttrs: false` + `v-bind="$attrs"` — покласти їх туди, де місце. Про `useAttrs` — [16-slots-attrs-id.md](16-slots-attrs-id.md).

## 6. Стабільні пропси

Дитина оновлюється, коли **її** пропс змінився. Передавайте готове, а не спільне:

```js
const renders = { shared: 0, own: 0 };
const Shared = {
  props: ["id", "active"],
  setup: (p) => () => (renders.shared++, p.id === p.active ? "*" : "-"),
};
const Own = { props: ["on"], setup: (p) => () => (renders.own++, p.on ? "*" : "-") };
const active = ref(0);
await mount({
  setup: () => () => [
    ...Array.from({ length: 50 }, (_, id) => h(Shared, { id, active: active.value })),
    ...Array.from({ length: 50 }, (_, id) => h(Own, { on: id === active.value })),
  ],
});
renders.shared = renders.own = 0;
active.value = 1;
await nextTick();
console.log(renders);
```

```text
{ shared: 50, own: 2 }
```

П'ятдесят оновлень проти двох.

## Кілька способів зрозуміти

**1. Ресторан.** Пропси — замовлення з кухні назовні: страву не переробляють за столом. Подія — дзвінок офіціантові: «ще хліба». Що робити, вирішує кухня.

**2. Функція.** Пропси — параметри, події — те, що вона повертає, лише багато разів.

### Ключовий приклад: рядок списку змінює кількість — трьома способами

**Mutate.vue**

```vue
<script setup>
const { item } = defineProps(["item"]);
</script>

<template>
  <button @click="item.count++">{{ item.count }}</button>
</template>
```

**Emit.vue**

```vue
<script setup>
defineProps(["item"]);
defineEmits(["add"]);
</script>

<template>
  <button @click="$emit('add', item.id)">{{ item.count }}</button>
</template>
```

**Values.vue**

```vue
<script setup>
defineProps({ count: Number });
defineEmits(["add"]);
</script>

<template>
  <button @click="$emit('add')">{{ count }}</button>
</template>
```

```js
const check = async (name, view) => {
  const items = ref([{ id: 1, count: 4 }]);
  const add = (id) => {
    const item = items.value.find((candidate) => candidate.id === id);
    if (item.count < 5) item.count++;
  };
  await mount({ setup: () => () => view(items.value[0], add) });
  await click("4");
  await click("5");
  console.log(name.padEnd(7), text());
};
await check("mutate", (item) => h(Mutate, { item }));
await check("emit", (item, add) => h(Emit, { item, onAdd: add }));
await check("values", (item, add) => h(Values, { count: item.count, onAdd: () => add(item.id) }));
```

```text
mutate  6
emit    5
values  5
```

- **Правка пропса** — межа «не більше п'яти» обійдена: власник про зміну не знав.
- **Подія** ✓ — правило в одному місці.
- **Прості значення** ✓ — компонент не знає навіть, що таке товар: його легко вжити деінде.

**Урок:** хто **володіє** даними, той і міняє. Решта просять.

### Передбачте

1. `<Card open>` за `open: Boolean`. 2. `emit("save")` у компоненті, який ніхто не слухає. 3. `<Card count="5" />`, `count + 1` у шаблоні.

*Міркування:* 1 — `true`. 2 — нічого. 3 — `51` і попередження про тип.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| `props.n++` | попередження, без зміни | `emit` або власний `ref` |
| `default: []` | попередження: спільний масив | `() => []` |
| `count="5"` | рядок | `:count="5"` |
| `const { n } = props` | копія | розібрати `defineProps` |
| неоголошена подія `click` | подвійний виклик | `defineEmits` |
| очікувати відповіді від `emit` | `undefined` | пропс-функція |

## Шпаргалка

```text
const { title, count = 1 } = defineProps<{ title: string; count?: number }>()
const emit = defineEmits<{ search: [query: string]; clear: [] }>()
@search="…" ↔ onSearch
вниз — дані, вгору — події; чуже не міняти
inheritAttrs: false + v-bind="$attrs"
```

## Задачі для закріплення

### Рівень 1

**1.** Що отримає компонент?

```js
const C = { props: { a: Boolean, b: Number, c: { default: 3 } }, setup: (p) => () => JSON.stringify(p) };
await mount({ components: { C }, template: `<C a /> <C b="2" /> <C :c="undefined" />` });
console.log(text());
```

**2.** Передайте всі поля об'єкта.

```js
const C = { props: ["a", "b"], template: `{{ a }}{{ b }}` };
await mount({ components: { C }, setup: () => ({ o: { a: 1, b: 2 } }), template: `<C v-bind="o" />` });
console.log(text());
```

**3.** Подія з двома аргументами.

```js
const C = { emits: ["pick"], template: `<button @click="$emit('pick', 1, 'a')">x</button>` };
await mount(C, { onPick: (...a) => console.log(a) });
await click("x");
```

**4.** `kebab-case` і `camelCase`.

```js
const C = {
  props: ["userName"],
  emits: ["nameChange"],
  template: `<button @click="$emit('nameChange')">{{ userName }}</button>`,
};
await mount({
  components: { C },
  setup: () => ({ log: () => console.log("ok") }),
  template: `<C user-name="Ann" @name-change="log" />`,
});
await click("Ann");
```

### Рівень 2

**5.** Початкове значення й скидання.

```js
const C = {
  props: { initial: Number },
  setup(p) {
    const n = ref(p.initial);
    return { n, reset: () => (n.value = p.initial) };
  },
  template: `<button @click="n++">{{ n }}</button><button @click="reset">reset</button>`,
};
await mount(C, { initial: 5 });
await click("5");
await click("6");
const a = $("button").textContent;
await click("reset");
console.log(a, $("button").textContent);
```

**6.** Пропс типу `[String, Number]` і порядок `Boolean`.

```js
const C = { props: { x: [Boolean, String], y: [String, Boolean] }, setup: (p) => () => JSON.stringify(p) };
await mount({ components: { C }, template: `<C x y />` });
console.log(text());
```

**7.** Чи дійде подія дідусеві?

```js
let n = 0;
const K = {
  emits: ["ping"],
  setup(_, { emit }) {
    emit("ping");
    return () => "";
  },
};
const P = { emits: ["ping"], render: () => h(K) };
await mount(P, { onPing: () => n++ });
console.log(n);
```

**8.** Перевірте аргументи події.

```js
const C = {
  emits: { save: (x) => x > 0 },
  setup(_, { emit }) {
    emit("save", -1);
    return () => "";
  },
};
await mount(C, { onSave: (x) => console.log("still called", x) });
```

### Рівень 3

**9.** Компонент має 18 пропсів. Що робити?

**10.** Чому Vue не забороняє змінювати вкладене в пропсах?

### Відповіді

1. Результат:

   ```text
   warning: [Vue warn]: Invalid prop: type check failed for prop "b". Expected Number with value 2, got String with value "2". 
   {"a":true,"c":3} {"b":"2","a":false,"c":3} {"a":false,"c":3}
   ```

2. `12`

3. `[1, "a"]`

4. `ok`

5. `7 5`

6. `{"x":true,"y":""}`

   Порожній рядок стає `true`, коли `Boolean` стоїть раніше за `String`.

7. `0`

   Проміжний мусить переслати: `@ping="$emit('ping')"`. Або [provide](15-provide-inject.md).

8. Результат:

   ```text
   warning: [Vue warn]: Invalid event arguments: event validation failed for event "save". 
   still called -1
   ```

9. Згрупувати: частину вигляду віддати слотам, пов'язані поля — одним об'єктом, прапорці вигляду — одним `variant`. Або розділити компонент.

10. Глибока перевірка дорога, а обгортка — та сама, що в батька. Домовленість підтримує лінтер: `vue/no-mutating-props`.
