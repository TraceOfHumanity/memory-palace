# nextTick: коли екран наздожене стан

Стан змінюється одразу. Екран — трохи згодом: Vue складає всі зміни й малює один раз. Між цими двома митями стан уже новий, а сторінка стара. `nextTick` — спосіб дочекатися другої.

Пов'язані нотатки: [05-watch.md](05-watch.md), [12-template-refs.md](12-template-refs.md), [мікрозадачі](../../common/asynchronous/asynchronous.md).

## 1. Проміжок

**App.vue**

```vue
<script setup>
const n = ref(0);
const add = async () => {
  n.value++;
  console.log("state", n.value, "| screen", text());
  await nextTick();
  console.log("state", n.value, "| screen", text());
};
</script>

<template>
  <button @click="add">{{ n }}</button>
</template>
```

```js
await mount(App);
await click("0");
```

```text
state 1 | screen 0
state 1 | screen 1
```

`nextTick()` повертає проміс; можна й функцію: `nextTick(() => …)`.

## 2. Навіщо збирати

```js
const items = ref([]);
let renders = 0;
await mount({ setup: () => () => (renders++, items.value.length) });
for (let i = 0; i < 1000; i++) items.value.push(i);
await nextTick();
console.log(text(), "| renders:", renders);
```

```text
1000 | renders: 2
```

Тисяча змін — один рендер. І ніхто не побачить половини роботи.

## 3. Черга зсередини

Зміна ставить завдання в чергу (кожне — раз) і планує її виконання **мікрозадачею**:

```text
ваш синхронний код
  └ мікрозадача:  1. watch "pre"    2. рендер: батьки, потім діти    3. watch "post", mounted, updated
nextTick — після всього цього
браузер малює пікселі — ще пізніше
```

```js
const n = ref(0);
await mount({
  setup() {
    onUpdated(() => console.log("updated"));
    return () => (n.value && console.log("render"), n.value);
  },
});
watch(n, () => console.log("post"), { flush: "post" });
watch(n, () => console.log("pre"));
n.value++;
nextTick(() => console.log("nextTick"));
Promise.resolve().then(() => console.log("promise"));
setTimeout(() => console.log("timeout"));
console.log("sync");
await sleep(5);
```

```text
sync
pre
render
post
updated
promise
nextTick
timeout
```

Уся черга — одна мікрозадача, тож `Promise.then`, поставлений після зміни, теж побачить новий екран. Не покладайтеся на це: `nextTick` каже намір прямо.

Викликали `nextTick` **до** зміни? Черги ще немає — чекати нічого:

```js
const n = ref(0);
await mount({ setup: () => () => n.value });
const early = nextTick(() => text());
n.value = 1;
const late = nextTick(() => text());
console.log("early:", await early, "| late:", await late);
```

```text
early: 0 | late: 1
```

## 4. Для чого

**Фокус на щойно створеному:**

**App.vue**

```vue
<script setup>
const editing = ref(false);
const input = useTemplateRef("input");
const edit = async () => {
  editing.value = true;
  console.log("before:", input.value);
  await nextTick();
  input.value.focus();
};
</script>

<template>
  <input v-if="editing" ref="input" />
  <button v-else @click="edit">edit</button>
</template>
```

```js
await mount(App);
await click("edit");
console.log("focused:", document.activeElement === $("input"));
```

```text
before: null
focused: true
```

Ще: виміряти після зміни, прокрутити до нового рядка, передати вузол бібліотеці; у тестах — перед перевіркою.

**Не потрібен**, щоб прочитати стан: `ref` і `computed` свіжі одразу.

```js
const n = ref(1);
const double = computed(() => n.value * 2);
n.value = 5;
console.log(double.value);
```

```text
10
```

## 5. Не пікселі

`nextTick` — DOM змінено, але браузер іще **не намалював**. Для розмірів досить: читання `offsetHeight` змусить порахувати розкладку. Щоб людина встигла побачити «Завантаження…» перед довгим обчисленням, потрібен кадр:

```js
const painted = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
let frames = 0;
const count = () => (frames++, requestAnimationFrame(count));
requestAnimationFrame(count);
await sleep(50);
let before = frames;
await nextTick();
console.log("frames during nextTick:", frames - before);
before = frames;
await painted();
console.log("a frame during painted:", frames > before);
```

```text
frames during nextTick: 0
a frame during painted: true
```

## 6. Часто є краще

| Хочу | Замість `nextTick` |
|---|---|
| щось робити щоразу після зміни `x` | `watch(x, …, { flush: "post" })` |
| фокус, коли елемент з'явився | власна директива `v-focus` або `ref`-функція |
| інший стан після зміни | `computed` |

`nextTick`, розставлені «щоб запрацювало», часто ховають справжню причину: стан змінено не там або не тоді.

## Кілька способів зрозуміти

**1. Офіціант.** Не біжить на кухню після кожного слова, а записує все замовлення. `nextTick` — «скажіть, коли принесете».

**2. Чернетка й друк.** Правите скільки завгодно, друкується раз.

### Ключовий приклад: прокрутити до нового повідомлення — трьома способами

```js
const check = async (name, wire) => {
  const messages = ref(["a", "b", "c"]);
  const list = ref();
  let send;
  await mount({
    setup() {
      send = wire(messages, () => (list.value.scrollTop = list.value.scrollHeight));
      return { messages, list };
    },
    template: `<ul ref="list" style="height: 40px; overflow: auto; margin: 0"><li v-for="m in messages" style="height: 20px">{{ m }}</li></ul>`,
  });
  await send("d");
  await nextTick();
  const own = list.value.scrollTop;
  messages.value.push("from server");
  await sleep(5);
  console.log(name.padEnd(9), "after mine:", own, "| after theirs:", list.value.scrollTop);
};
await check("at once", (messages, scroll) => (value) => {
  messages.value.push(value);
  scroll();
});
await check("nextTick", (messages, scroll) => async (value) => {
  messages.value.push(value);
  await nextTick();
  scroll();
});
await check("watch", (messages, scroll) => {
  watch(() => messages.value.length, scroll, { flush: "post" });
  return (value) => messages.value.push(value);
});
```

```text
at once   after mine: 20 | after theirs: 20
nextTick  after mine: 40 | after theirs: 40
watch     after mine: 40 | after theirs: 60
```

Рядків п'ять по 20, видно 40: дно списку після «d» — 40, наприкінці — 60.

- **Одразу** — прокрутили старий список, без останнього рядка.
- **`nextTick`** ✓ — для власної дії.
- **`watch` після DOM** ✓ — для будь-якого джерела змін.

**Урок:** `nextTick` прив'язує до **дії**, `watch` із `post` — до **зміни**.

### Передбачте

1. `await nextTick()` без жодної зміни. 2. Дві зміни й два `nextTick` між ними. 3. `n.value++` усередині `nextTick`-функції.

*Міркування:* 1 — просто мікрозадача. 2 — два рендери: чекання дало черзі виконатися. 3 — новий оберт: щоб побачити, потрібен ще один `nextTick`.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| читати DOM одразу після зміни | старе | `nextTick`, `post` |
| `setTimeout(…, 0)` замість нього | випадкова затримка, миготіння | `nextTick` |
| `nextTick` перед зміною | нічого не чекає | після |
| `await nextTick()` у циклі | рендер на кожному кроці | змінити все, тоді чекати |

## Шпаргалка

```text
зміна → [черга: pre → рендер → post] → nextTick → кадр браузера
await nextTick()  — DOM новий, пікселі ще ні
щоразу після x → watch(x, …, { flush: "post" })
```

## Задачі для закріплення

### Рівень 1

**1.** Що на екрані в кожну мить?

```js
const n = ref(1);
await mount({ setup: () => () => n.value });
n.value = 2;
const a = text();
await nextTick();
console.log(a, text());
```

**2.** Скільки рендерів?

```js
const n = ref(0);
let r = 0;
await mount({ setup: () => () => (r++, n.value) });
n.value++;
n.value++;
await nextTick();
n.value++;
await nextTick();
console.log(r);
```

**3.** Чому тест бачить старий текст після кліку?

**4.** Виміряйте висоту після додавання рядка.

```js
const l = ref([1]);
await mount({
  setup: () => ({ l }),
  template: `<ul style="margin:0"><li v-for="x in l" style="height:10px">x</li></ul>`,
});
l.value.push(2);
const a = $("ul").offsetHeight;
await nextTick();
console.log(a, $("ul").offsetHeight);
```

### Рівень 2

**5.** Фокус на наступному полі після додавання.

```js
const l = ref([1]),
  box = ref();
await mount({
  setup: () => ({ l, box }),
  template: `<div ref="box"><input v-for="x in l" :key="x" :id="'i' + x"></div>`,
});
l.value.push(2);
await nextTick();
box.value.lastElementChild.focus();
console.log(document.activeElement.id);
```

**6.** Директива `v-focus` замість `nextTick`.

```js
const on = ref(false);
await mount({
  directives: { focus: { mounted: (el) => el.focus() } },
  setup: () => ({ on }),
  template: `<input v-if="on" v-focus>`,
});
on.value = true;
await nextTick();
console.log(document.activeElement.localName);
```

**7.** Напишіть найменшу чергу з групуванням.

```js
const q = new Set();
let p;
const queue = (f) => {
  q.add(f);
  p ??= Promise.resolve().then(() => {
    p = undefined;
    const l = [...q];
    q.clear();
    l.forEach((x) => x());
  });
  return p;
};
let n = 0;
const job = () => n++;
queue(job);
queue(job);
await queue(job);
console.log(n);
```

### Рівень 3

**8.** Чому Vue обрав мікрозадачу, а не `requestAnimationFrame`?

**9.** Код має п'ять `await nextTick()` поспіль. Про що це каже?

### Відповіді

1. `1 2`

2. `3`

3. Клік змінив стан, а рендер — у черзі. `await nextTick()`; `await wrapper.trigger("click")` з Vue Test Utils чекає сам.

4. `10 20`

5. `i2`

6. `input`

7. `1`

8. Вона виконується раніше за малювання, тож людина не бачить старого, і працює в неактивній вкладці, де кадрів немає.

9. Компоненти передають щось одне одному через ланцюг оновлень. Підніміть стан або обчисліть його одразу.
