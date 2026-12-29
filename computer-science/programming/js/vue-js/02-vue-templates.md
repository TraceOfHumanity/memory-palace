# Шаблон: HTML, що знає про дані

Шаблон Vue — звичайний HTML плюс кілька позначок: `{{ }}` для тексту, `:` для атрибутів, `@` для подій, `v-…` для умов і циклів. Збирач читає його **наперед** і тому знає, що може змінитися. Уся мова — на одну сторінку.

Пов'язані нотатки: [06-forms-and-events.md](06-forms-and-events.md), [03-vue-components.md](03-vue-components.md), [08-directives-and-plugins.md](08-directives-and-plugins.md).

## 1. Текст і вирази

**App.vue**

```vue
<script setup>
const user = ref({ name: "Ann", tags: ["a", "b"] });
const evil = "<b>bold</b>";
</script>

<template>
  <p>{{ user.name.toUpperCase() }} {{ user.tags.length > 1 ? "many" : "few" }}</p>
  <p>{{ user.tags }}</p>
  <p>{{ null }}{{ undefined }}</p>
  <p>{{ evil }}</p>
  <p v-html="evil" />
</template>
```

```js
await mount(App);
console.log([...document.querySelectorAll("p")].map((p) => p.innerHTML.replace(/\s+/g, " ")));
```

```text
["ANN many", "[ \"a\", \"b\" ]", "", "&lt;b&gt;bold&lt;/b&gt;", "<b>bold</b>"]
```

- Лише **вираз**: `if` і `const` не можна.
- `null` та `undefined` — порожньо; об'єкт — JSON.
- Текст **екранується**. `v-html` — ні: лише для перевіреного вмісту, інакше XSS.
- Глобальне обмежено: `Math`, `Date`, `JSON` є, `window` — немає.

## 2. Атрибути

**App.vue**

```vue
<script setup>
const url = "/tea";
const off = ref(true);
const name = "title";
const rest = { id: "x", "data-n": 1 };
const id = "own";
</script>

<template>
  <a :href="url" :[name]="'hint'" v-bind="rest">tea</a>
  <button :disabled="off" :hidden="false" :data-off="false" :aria-busy="false" :title="null">b</button>
  <i :id />
</template>
```

```js
await mount(App);
console.log(html());
```

```text
<a href="/tea" title="hint" id="x" data-n="1">tea</a><button disabled="" data-off="false" aria-busy="false">b</button><i id="own"></i>
```

- Булевий атрибут (`disabled`, `hidden`) за `false` **зникає**. А `data-…` і `aria-…` лишаються рядком `"false"` — і це правильно.
- `null` прибирає будь-який.
- `:id` без значення — скорочення для `:id="id"`.

## 3. Клас і стиль

**App.vue**

```vue
<script setup>
const on = ref(true);
const size = "big";
const width = 40;
</script>

<template>
  <p
    class="card"
    :class="[size, { active: on, off: !on }]"
    :style="{ width: `${width}px`, '--gap': '4px' }"
  />
</template>
```

```js
await mount(App);
console.log(html());
```

```text
<p class="card big active" style="width: 40px; --gap: 4px;"></p>
```

Статичне й динамічне зливаються.

`<style scoped>` діє лише в цьому компоненті: збирач додає кожному вузлові позначку. Дотягтися до дитини — `:deep(.x)`, до вмісту слота — `:slotted(.x)`.

## 4. Умови

**App.vue**

```vue
<script setup>
const state = ref("loading");
</script>

<template>
  <p v-if="state === 'loading'">wait</p>
  <p v-else-if="state === 'error'">oops</p>
  <template v-else
    ><h1>Tea</h1>
    <p>50</p></template
  >
  <i v-show="state === 'done'">shown</i>
  <button @click="state = 'done'">go</button>
</template>
```

```js
await mount(App);
console.log(html());
await click("go");
console.log(html());
```

```text
<p>wait</p><i style="display: none;">shown</i><button>go</button>
<h1>Tea</h1><p>50</p><i style="">shown</i><button>go</button>
```

| | `v-if` | `v-show` |
|---|---|---|
| за `false` | вузла **немає** | `display: none` |
| стан усередині | зникає | живе |
| перша поява | дешевша, коли `false` | завжди малює |
| перемикання | дорожче | дешеве |

Типовий вибір — `v-if`. `<template>` групує без зайвого вузла.

## 5. Цикли

**App.vue**

```vue
<script setup>
const goods = ref([
  { id: 1, name: "tea", stock: 3 },
  { id: 2, name: "mug", stock: 0 },
]);
const prices = { tea: 50, mug: 90 };
const available = computed(() => goods.value.filter((item) => item.stock > 0));
</script>

<template>
  <li v-for="(item, index) in available" :key="item.id">{{ index }} {{ item.name }}</li>
  <li v-for="(price, name) in prices" :key="name">{{ name }} {{ price }}</li>
  <li v-for="n in 3" :key="n">{{ n }}</li>
</template>
```

```js
await mount(App);
console.log([...document.querySelectorAll("li")].map((li) => li.textContent));
```

```text
["0 tea", "tea 50", "mug 90", "1", "2", "3"]
```

`n in 3` — від **одиниці**. `v-if` і `v-for` на одному вузлі не поєднуйте: `v-if` виконується першим і змінної циклу ще не бачить. Фільтр — у `computed`, умова на весь список — на обгортку.

**`:key`** — хто це. Без нього (чи з індексом) Vue перевикористовує вузли на місцях, і стан полів перебігає до чужого рядка:

```js
for (const key of ["index", "item"]) {
  const items = ref(["tea", "mug"]);
  await mount({
    setup: () => ({ items }),
    template: `<p v-for="(item, index) in items" :key="${key}">{{ item }}<input></p>`,
  });
  $("input").value = "note about tea";
  items.value.shift();
  await nextTick();
  console.log(key.padEnd(5), $("p").textContent, JSON.stringify($("input").value));
}
```

```text
index mug "note about tea"
item  mug ""
```

Нотатка про чай опинилася біля кухля. Ключ — ідентифікатор **даних**.

## 6. Рідкісні директиви

| Директива | Дія |
|---|---|
| `v-once` | намалювати раз і забути |
| `v-memo="[a, b]"` | не порівнювати, доки `a` і `b` ті самі; для дуже довгих списків |
| `v-pre` | не чіпати `{{ }}` усередині |
| `v-cloak` | сховати до оживлення (без збирача) |
| `v-text` | те саме, що `{{ }}` на весь вузол |

```js
const n = ref(1);
await mount({ setup: () => ({ n }), template: `<i v-once>{{ n }}</i><i>{{ n }}</i><i v-pre>{{ n }}</i>` });
n.value = 2;
await nextTick();
console.log(text());
```

```text
12{{ n }}
```

## 7. У що це перетворюється

Шаблон — функція, що повертає опис вузлів. Її можна написати й самому: `h(тег, пропси, діти)` або JSX.

```js
const Heading = (props, { slots }) => h(`h${props.level}`, { class: "title" }, slots.default());
Heading.props = ["level"];
await mount({ components: { Heading }, template: `<Heading :level="2">Tea</Heading>` });
console.log(html());
```

```text
<h2 class="title">Tea</h2>
```

Коли треба: тег залежить від даних, вузли будуються програмно, бібліотека компонентів. В інших випадках шаблон кращий — його збирач **оптимізує**.

## Кілька способів зрозуміти

**1. Бланк.** Друкований текст і порожні рядки. Vue пам'ятає, де рядки, і вписує лише в них.

**2. Дві дужки — вікно, двокрапка — дріт, равлик — дзвінок.** `{{ }}` показує, `:` підключає значення, `@` слухає.

### Ключовий приклад: таблиця з фільтром — трьома способами

```js
const goods = Array.from({ length: 200 }, (_, id) => ({ id, name: `item ${id}`, sale: id % 50 === 0 }));
let checks = 0;
const isSale = (item) => (checks++, item.sale);
const check = async (name, template, extra = {}) => {
  const other = ref(0);
  await mount({
    setup: () => ({ goods, isSale, other, ...extra }),
    template: `<u>{{ other }}</u>${template}`,
  });
  checks = 0;
  other.value++;
  await nextTick();
  const comments = html().split("<!--v-if-->").length - 1;
  console.log(
    name.padEnd(9),
    "rows:",
    document.querySelectorAll("li").length,
    "| checks on other change:",
    checks,
    "| empty marks:",
    comments,
  );
};
await check(
  "template",
  `<template v-for="item in goods" :key="item.id"><li v-if="isSale(item)">{{ item.name }}</li></template>`,
);
await check("method", `<li v-for="item in goods.filter(isSale)" :key="item.id">{{ item.name }}</li>`);
await check("computed", `<li v-for="item in sale" :key="item.id">{{ item.name }}</li>`, {
  sale: computed(() => goods.filter(isSale)),
});
```

```text
template  rows: 4 | checks on other change: 200 | empty marks: 196
method    rows: 4 | checks on other change: 200 | empty marks: 0
computed  rows: 4 | checks on other change: 0 | empty marks: 0
```

- **Умова в циклі** — перевірки на кожен рендер і мітка на місці кожного прихованого.
- **Фільтр у шаблоні** — без міток, та перевірки ті самі.
- **`computed`** ✓ — чужа зміна не коштує нічого.

**Урок:** шаблон **показує**, `computed` **готує**. Щойно вираз довший за один крок — винесіть.

### Передбачте

1. `<p :class="null">`. 2. `<img src="{{ url }}">`. 3. `<li v-for="x in 0">`.

*Міркування:* 1 — без класу. 2 — помилка збірки: дужки не діють в атрибутах, потрібне `:src`. 3 — нічого.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| `v-for` без `key` або з індексом | стан у чужому рядку | `item.id` |
| `v-if` разом із `v-for` | змінної ще немає | `computed` |
| `v-html` з чужим текстом | XSS | `{{ }}` |
| довгий вираз у шаблоні | не прочитати, не перевірити | `computed` |
| `count="5"` | рядок | `:count="5"` |

## Шпаргалка

```text
{{ expr }}   :attr="expr"   @event="…"   v-model   #slot
v-if / v-else-if / v-else   v-show   v-for="(x, i) in list" :key="x.id"
:class="[a, { b: on }]"   :style="{ width: w + 'px' }"
v-html — лише довірене;   v-once, v-memo — рідко
```

## Задачі для закріплення

### Рівень 1

**1.** Що намалюється?

```js
await mount({
  setup: () => ({ a: 0, b: "", c: false }),
  template: `{{ a }}|{{ b }}|{{ c }}|{{ a || "none" }}`,
});
console.log(text());
```

**2.** Смугаста таблиця.

```js
await mount({ template: `<p v-for="n in 3" :class="{ odd: n % 2 }" />` });
console.log(html());
```

**3.** Індекс чи число?

```js
await mount({ template: `<i v-for="(n, i) in 2">{{ n }}{{ i }} </i>` });
console.log(text());
```

**4.** `v-show` і початковий вигляд.

```js
await mount({ template: `<p v-show="false" style="display: flex" />` });
console.log(html());
```

**5.** Динамічна подія.

```js
await mount({
  setup: () => ({ e: "click", f: () => console.log("yes") }),
  template: `<button @[e]="f">x</button>`,
});
await click("x");
```

### Рівень 2

**6.** Порожній список із повідомленням.

```js
await mount({
  setup: () => ({ l: [] }),
  template: `<ul v-if="l.length"><li v-for="x in l" :key="x" /></ul><p v-else>empty</p>`,
});
console.log(text());
```

**7.** Скиньте стан компонента зміною ключа.

```js
const C = { setup: () => ({ n: ref(0) }), template: `<button @click="n++">{{ n }}</button>` };
const k = ref(1);
await mount({ components: { C }, setup: () => ({ k }), template: `<C :key="k" />` });
await click("0");
k.value++;
await nextTick();
console.log(text());
```

**8.** Два рядки на елемент без обгортки.

```js
await mount({
  template: `<dl><template v-for="n in 2" :key="n"><dt>{{ n }}</dt><dd>{{ n * n }}</dd></template></dl>`,
});
console.log(html());
```

**9.** `v-memo`: коли оновиться?

```js
const n = ref(1),
  s = ref(false);
await mount({ setup: () => ({ n, s }), template: `<p v-memo="[s]">{{ n }}</p>` });
n.value = 2;
await nextTick();
const a = text();
s.value = true;
await nextTick();
console.log(a, text());
```

### Рівень 3

**10.** Чому Vue компілює шаблони, а не просто виконує JSX?

**11.** Коли все ж узяти JSX чи `h`?

### Відповіді

1. `0||false|none`

2. `<p class="odd"></p><p class=""></p><p class="odd"></p>`

3. `1021`

4. `<p style="display: none;"></p>`

5. `yes`

6. `empty`

7. `0`

8. `<dl><dt>1</dt><dd>1</dd><dt>2</dt><dd>4</dd></dl>`

9. `1 2`

10. Обмежену мову легше аналізувати: збирач бачить статичне, підіймає його з рендеру, позначає, що саме може змінитися, і пропускає решту порівнянь.

11. Коли структура справді обчислюється: рівень заголовка, дерево довільної глибини, обгортка над чужими вузлами. І в тестах — для коротких обгорток.
