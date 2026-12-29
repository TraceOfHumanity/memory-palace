# Події та форми: @ і v-model

Дві дії, з яких складається половина застосунку: **почути** користувача й **тримати** те, що він увів. У Vue для першого — `@подія` з модифікаторами, для другого — `v-model`, що сам знає, як влаштовано кожне поле.

Пов'язані нотатки: [14-v-model.md](composition/14-v-model.md), [02-vue-templates.md](02-vue-templates.md), [13-security-and-accessibility.md](../react-js/13-security-and-accessibility.md).

## 1. Обробник

**App.vue**

```vue
<script setup>
const n = ref(0);
const log = (...args) => console.log(...args.map((arg) => (arg instanceof Event ? arg.type : arg)));
</script>

<template>
  <button @click="n++">inline {{ n }}</button>
  <button @click="log">name</button>
  <button @click="log(5, $event)">call</button>
  <button @click="(event) => log(event, 7)">arrow</button>
</template>
```

```js
await mount(App);
for (const label of ["inline 0", "name", "call", "arrow"]) await click(label);
console.log($("button").textContent);
```

```text
click
5 click
click 7
inline 1
```

`@click="log"` — отримає подію. `@click="log(5)"` — виконається **під час кліку**, а не під час рендеру: збирач загорнув у функцію. (У React така сама пастка викликала б одразу.)

## 2. Модифікатори

| Модифікатор | Замість |
|---|---|
| `.prevent` | `event.preventDefault()` |
| `.stop` | `event.stopPropagation()` |
| `.self` | лише коли клікнули саме по цьому вузлу |
| `.once` | один раз |
| `.capture`, `.passive` | параметри слухача |
| `.enter`, `.esc`, `.ctrl`, `.exact` | клавіші |
| `.left`, `.right`, `.middle` | кнопки миші |

**App.vue**

```vue
<script setup>
const log = (what) => console.log(what);
</script>

<template>
  <div @click="log('outer')">
    <button @click.stop="log('stopped')">stop</button>
    <button @click.once="log('once')">once</button>
  </div>
  <form @submit.prevent="log('submit')"><button>send</button></form>
  <input @keydown.enter.exact="log('enter')" @keydown.ctrl.enter="log('ctrl+enter')" />
</template>
```

```js
await mount(App);
await click("stop");
await click("once");
await click("once");
await click("send");
const press = (options) =>
  $("input").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ...options }));
press({});
press({ ctrlKey: true });
```

```text
stopped
once
outer
outer
submit
enter
ctrl+enter
```

Порядок важить: `.self.prevent` скасовує лише на собі, `.prevent.self` — завжди.

Форму ловіть на `submit`, а не на `click` кнопки: інакше `Enter` у полі пройде повз.

## 3. Кожне поле

**App.vue**

```vue
<script setup>
const form = reactive({
  name: "",
  age: 5,
  bio: "",
  agree: false,
  tags: ["a"],
  size: "m",
  city: "",
  files: 0,
});
</script>

<template>
  <input v-model.trim="form.name" class="name" />
  <input v-model.number="form.age" type="number" class="age" />
  <textarea v-model="form.bio" />
  <input v-model="form.agree" type="checkbox" class="agree" />
  <input v-for="tag in ['a', 'b']" :key="tag" v-model="form.tags" type="checkbox" :value="tag" :class="tag" />
  <input
    v-for="size in ['s', 'm']"
    :key="size"
    v-model="form.size"
    type="radio"
    :value="size"
    :class="size"
  />
  <select v-model="form.city">
    <option disabled value="">choose</option>
    <option :value="{ id: 1 }">Kyiv</option>
  </select>
  <p>{{ form }}</p>
</template>
```

```js
await mount(App);
await type("  Ann ", ".name");
await type("7", ".age");
for (const selector of [".agree", ".b", ".s"]) $(selector).click();
$("select").selectedIndex = 1;
$("select").dispatchEvent(new Event("change"));
await settle();
console.log(JSON.stringify(JSON.parse($("p").textContent)));
```

```text
{"name":"Ann","age":7,"bio":"","agree":true,"tags":["a","b"],"size":"s","city":{"id":1},"files":0}
```

- Один прапорець — `true`/`false`; кілька з масивом — список значень.
- `:value` може бути **об'єктом** — не лише рядком.
- Початкове значення бере **стан**: атрибути `value`, `checked` у розмітці Vue ігнорує.

| Модифікатор | Дія |
|---|---|
| `.lazy` | на `change`, а не щолітери |
| `.number` | число, якщо вийде; порожнє — `""` |
| `.trim` | без пробілів по краях |

Мови з набором через підказки (японська, китайська): `v-model` чекає завершення слова. Потрібно щолітери — `:value` + `@input`.

`<input type="file">` — лише читання: `@change="files = [...$event.target.files]"`.

## 4. Перевірка

Перший шар — **браузер**: `required`, `type="email"`, `min`, `pattern`. Другий — ваші правила; третій, обов'язковий, — сервер.

**App.vue**

```vue
<script setup>
const form = reactive({ email: "", age: "" });
const touched = reactive({});
const rules = {
  email: (value) => (/^\S+@\S+$/.test(value) ? null : "need an @"),
  age: (value) => (value >= 18 ? null : "18 or more"),
};
const errors = computed(() =>
  Object.fromEntries(Object.entries(rules).map(([key, rule]) => [key, rule(form[key])])),
);
const valid = computed(() => Object.values(errors.value).every((error) => !error));
const submit = () => {
  for (const key in rules) touched[key] = true;
  if (valid.value) console.log("sent", { ...form });
};
</script>

<template>
  <form novalidate @submit.prevent="submit">
    <template v-for="(_, key) in rules" :key="key">
      <input
        v-model="form[key]"
        :name="key"
        :aria-invalid="Boolean(touched[key] && errors[key])"
        @blur="touched[key] = true"
      />
      <small v-if="touched[key] && errors[key]">{{ errors[key] }}; </small>
    </template>
    <button>send</button>
  </form>
</template>
```

```js
await mount(App);
console.log("fresh:", JSON.stringify(text()));
await click("send");
console.log("tried:", text());
await type("a@b", "[name=email]");
await type("20", "[name=age]");
await click("send");
```

```text
fresh: "send"
tried: need an @; 18 or more; send
sent { email: "a@b", age: "20" }
```

Помилки — `computed`, вони **випливають** з полів. Стан — лише «чи торкалися»: сварити до першої спроби нечемно.

Довгі форми: VeeValidate, FormKit; правила — схемою (Zod, Valibot), спільною із сервером.

## 5. Надіслати

**App.vue**

```vue
<script setup>
const { save } = defineProps(["save"]);
const status = ref("idle");
const submit = async (event) => {
  if (status.value === "pending") return;
  status.value = "pending";
  try {
    await save(Object.fromEntries(new FormData(event.target)));
    status.value = "done";
  } catch {
    status.value = "failed";
  }
};
</script>

<template>
  <form @submit.prevent="submit">
    <input name="title" value="tea" /><button :disabled="status === 'pending'">save</button>
    <output>{{ status }}</output>
  </form>
</template>
```

```js
const calls = [];
const save = async (data) => {
  calls.push(data);
  await sleep(10);
  if (calls.length > 1) throw new Error("offline");
};
await mount(App, { save });
await click("save");
await click("save");
const during = $("output").textContent;
await sleep(30);
const after = $("output").textContent;
await click("save");
await sleep(30);
console.log(during, after, $("output").textContent, "| calls:", calls.length);
```

```text
pending done failed | calls: 2
```

`FormData` забирає поля без жодного `v-model` — для простих форм досить. Один стан `status` замість трьох прапорців не дасть «завантажується й помилка водночас».

## Кілька способів зрозуміти

**1. `v-model` — дзеркало з двох боків.** Поле показує стан, стан повторює поле.

**2. Модифікатор — позначка на конверті.** `.prevent`, `.once` — інструкція пошті, а лист (ваш обробник) лишається про справу.

### Ключовий приклад: поле ціни в копійках — трьома способами

```js
const check = async (name, setup, template) => {
  const cents = ref(1250);
  await mount({ setup: () => ({ ...setup(cents) }), template });
  const first = $("input").value;
  await type("9");
  const early = $("input").value;
  for (const value of ["9.", "9.9", "9.99"]) await type(value);
  $("input").dispatchEvent(new Event("change"));
  $("input").dispatchEvent(new Event("blur"));
  await settle();
  console.log(name.padEnd(9), first, "→", JSON.stringify(cents.value), "| after typing 9:", early);
};
await check("raw", (cents) => ({ cents }), `<input v-model="cents">`);
const money = (cents) =>
  computed({
    get: () => (cents.value / 100).toFixed(2),
    set: (value) => (cents.value = Math.round(Number(value) * 100)),
  });
await check("computed", (cents) => ({ price: money(cents) }), `<input v-model="price">`);
await check("lazy", (cents) => ({ price: money(cents) }), `<input v-model.lazy="price">`);
```

```text
raw       1250 → "9.99" | after typing 9: 9
computed  12.50 → 999 | after typing 9: 9.00
lazy      12.50 → 999 | after typing 9: 9
```

- **Просто `v-model`** — у стані рядок, та ще й у гривнях.
- **`computed`** — підсумок правильний, але на кожній літері поле перемальовується: `9` миттю стає `9.00`, і людина не може дописати.
- **`computed` + `.lazy`** ✓ — перетворення після завершення.

**Урок:** доки людина пише, поле належить **їй**. Перетворюйте, коли вона закінчила.

### Передбачте

1. `<input v-model="x" value="hi">`, `x = ""`. 2. `.number` і введене `abc`. 3. `@click="save()"` і `@click="save"` — різниця?

*Міркування:* 1 — порожнє: стан головний. 2 — рядок `"abc"`. 3 — друге отримає подію першим аргументом.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| `@click` замість `@submit` | `Enter` не працює | `@submit.prevent` |
| кнопка у формі без `type="button"` | надсилає форму | вказати тип |
| `type="number"` без `.number` | рядок | `v-model.number` |
| окремий `ref` на помилку | розбіжність | `computed` |
| вимкнена кнопка «поки не правильно» | незрозуміло чому | дозволити й показати помилки |

## Шпаргалка

```text
@event.prevent.stop.once="handler"      @keydown.enter
v-model[.lazy|.number|.trim]
checkbox: boolean або масив · radio: value · select[multiple]: масив
<form @submit.prevent>   new FormData(event.target)
помилки — computed;  стан — «торкалися» і status
```

## Задачі для закріплення

### Рівень 1

**1.** Що в `v`?

```js
await mount({ setup: () => ({ v: ref("") }), template: `<input v-model.number="v"><i>{{ typeof v }}</i>` });
await type("12");
const a = $("i").textContent;
await type("x");
console.log(a, $("i").textContent);
```

**2.** Прапорець зі своїми значеннями.

```js
await mount({
  setup: () => ({ v: ref("no") }),
  template: `<input type="checkbox" v-model="v" true-value="yes" false-value="no"><i>{{ v }}</i>`,
});
$("input").click();
await settle();
console.log($("i").textContent);
```

**3.** Множинний вибір.

```js
await mount({
  setup: () => ({ v: ref([]) }),
  template: `<select multiple v-model="v"><option>a</option><option>b</option></select><i>{{ v.join() }}</i>`,
});
for (const o of $("select").options) o.selected = true;
$("select").dispatchEvent(new Event("change"));
await settle();
console.log($("i").textContent);
```

**4.** Закрийте вікно лише кліком по тлу.

```js
let n = 0;
await mount({
  setup: () => ({ c: () => n++ }),
  template: `<div id="bg" @click.self="c"><button>in</button></div>`,
});
await click("in");
$("#bg").click();
console.log(n);
```

### Рівень 2

**5.** Динамічні рядки форми.

```js
const l = ref([{ id: 1, v: "a" }]);
let id = 1;
await mount({
  setup: () => ({ l, add: () => l.value.push({ id: ++id, v: "" }), del: (i) => l.value.splice(i, 1) }),
  template: `<p v-for="(x, i) in l" :key="x.id"><input v-model="x.v"><button @click="del(i)">del</button></p><button @click="add">add</button>`,
});
await click("add");
await type("b", "p:nth-child(2) input");
await click("del");
console.log(JSON.stringify(l.value));
```

**6.** Чи є незбережене?

```js
const saved = ref({ a: 1 }),
  f = ref({ a: 1 });
const dirty = computed(() => JSON.stringify(f.value) !== JSON.stringify(saved.value));
f.value.a = 2;
const x = dirty.value;
saved.value = { ...f.value };
console.log(x, dirty.value);
```

**7.** Комбінація клавіш на всій сторінці.

```js
let n = 0;
await mount({
  setup() {
    const f = (e) => {
      if (e.ctrlKey && e.key === "k") {
        e.preventDefault();
        n++;
      }
    };
    onMounted(() => window.addEventListener("keydown", f));
    onUnmounted(() => window.removeEventListener("keydown", f));
    return () => "";
  },
});
window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true }));
unmount();
window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true }));
console.log(n);
```

### Рівень 3

**8.** Коли форма без `v-model`?

**9.** Двічі натиснули «Купити». Чи досить `disabled`?

### Відповіді

1. `number string`

2. `yes`

3. `a,b`

4. `1`

5. `[{"id":2,"v":"b"}]`

6. `true false`

7. `1`

8. Коли значення потрібні лише під час надсилання: `FormData` менше коду й жодного рендеру на літеру. `v-model` — коли поля впливають на екран: підказки, залежні поля, підсумок.

9. Для зручності — так, для правильності — ні: сервер має розпізнати повтор за ключем ідемпотентності.
