# Життєвий цикл: від появи до зникнення

`setup` виконується, коли компонента ще немає на сторінці. Фокус, вимірювання, підписка, графік потребують **справжнього** вузла, а все розпочате треба закінчити. Хуки `on…` кажуть: «виконай це тоді-то».

Пов'язані нотатки: [01-setup.md](01-setup.md), [10-lifecycle-extra.md](10-lifecycle-extra.md), [12-template-refs.md](12-template-refs.md).

## 1. Увесь шлях

**App.vue**

```vue
<script setup>
const props = defineProps(["n"]);
const screen = () => document.querySelector("main p")?.textContent ?? "no node";
const log = (name) => () => console.log(name.padEnd(14), screen());
log("setup")();
onBeforeMount(log("beforeMount"));
onMounted(log("mounted"));
onBeforeUpdate(log("beforeUpdate"));
onUpdated(log("updated"));
onBeforeUnmount(log("beforeUnmount"));
onUnmounted(log("unmounted"));
</script>

<template>
  <p>{{ props.n }}</p>
</template>
```

```js
await mount(App, { n: 1 });
await update({ n: 2 });
unmount();
```

```text
setup          no node
beforeMount    no node
mounted        1
beforeUpdate   1
updated        2
beforeUnmount  2
unmounted      no node
```

| Хук | Сторінка | Для чого |
|---|---|---|
| `setup` | немає | стан, зв'язки, запит |
| `onBeforeMount` | немає | майже ніколи |
| **`onMounted`** | є | вузли, слухачі, бібліотеки |
| `onBeforeUpdate` | стара | запам'ятати прокрутку |
| `onUpdated` | нова | рідко; кращий `watch` із `post` |
| `onBeforeUnmount` | ще є | попрощатися з вузлом |
| **`onUnmounted`** | прибрано | зупинити розпочате |

## 2. Батько й діти

**Child.vue**

```vue
<script setup>
const props = defineProps(["n"]);
onBeforeMount(() => console.log("  child beforeMount"));
onMounted(() => console.log("  child mounted"));
onBeforeUpdate(() => console.log("  child beforeUpdate"));
onUpdated(() => console.log("  child updated"));
onBeforeUnmount(() => console.log("  child beforeUnmount"));
onUnmounted(() => console.log("  child unmounted"));
</script>

<template>{{ props.n }}</template>
```

**App.vue**

```vue
<script setup>
const props = defineProps(["n"]);
onBeforeMount(() => console.log("beforeMount"));
onMounted(() => console.log("mounted"));
onBeforeUpdate(() => console.log("beforeUpdate"));
onUpdated(() => console.log("updated"));
onBeforeUnmount(() => console.log("beforeUnmount"));
onUnmounted(() => console.log("unmounted"));
</script>

<template><Child :n="props.n" /></template>
```

```js
await mount(App, { n: 1 });
console.log("---");
await update({ n: 2 });
console.log("---");
unmount();
```

```text
beforeMount
  child beforeMount
  child mounted
mounted
---
beforeUpdate
  child beforeUpdate
  child updated
updated
---
beforeUnmount
  child beforeUnmount
  child unmounted
unmounted
```

«Перед» — згори вниз, «після» — знизу вгору. У `onMounted` батька діти готові — крім асинхронних.

Батько оновлюється, лише коли **його** шаблон читає змінене. Дитина, чиї пропси не змінилися, не оновлюється взагалі.

## 3. Пара: почати — закінчити

```js
const listeners = new Set();
const Widget = {
  setup() {
    const width = ref(innerWidth);
    const measure = () => (width.value = innerWidth);
    onMounted(() => {
      window.addEventListener("resize", measure);
      listeners.add(measure);
    });
    onUnmounted(() => {
      window.removeEventListener("resize", measure);
      listeners.delete(measure);
    });
    return () => "";
  },
};
await mount(Widget);
console.log("on the page:", listeners.size);
unmount();
console.log("gone:", listeners.size);
```

```text
on the page: 1
gone: 0
```

Прибирати треба: слухачі на `window` і `document`, таймери, `ResizeObserver` та інші спостерігачі, з'єднання, екземпляри бібліотек. **Не** треба: `watch`, `computed`, слухачі `@click` у шаблоні — Vue зробить сам.

Хук можна зареєструвати поруч із тим, що він прибирає, — і справа лежить цілою:

```js
const useInterval = (work, ms) => {
  const timer = setInterval(work, ms);
  onUnmounted(() => (clearInterval(timer), console.log("cleared")));
};
await mount({
  setup() {
    useInterval(() => {}, 1000);
    useInterval(() => {}, 500);
    return () => "";
  },
});
unmount();
```

```text
cleared
cleared
```

Однойменних хуків може бути скільки завгодно: виконаються за порядком.

## 4. Де брати дані

Запит можна почати просто в `setup` — чекати `onMounted` нема чого:

```js
const App = {
  setup() {
    const user = ref(null);
    const start = performance.now();
    const load = async () => {
      await sleep(10);
      user.value = "Ann";
    };
    load();
    return { user };
  },
  template: `<p>{{ user ?? "loading" }}</p>`,
};
await mount(App);
const first = text();
await sleep(30);
console.log(first, "→", text());
```

```text
loading → Ann
```

Але на **сервері** `setup` теж виконується, а `onMounted` — ні. Запит лише для браузера — у `onMounted`; спільний — засобами каркаса ([11-vue-ssr.md](../11-vue-ssr.md)).

Залежить від пропса — не хук, а `watch(() => props.id, load, { immediate: true })`: інакше після зміни `id` лишаться старі дані.

## 5. `onUpdated` — рідко

Він не каже, **що** змінилося, і спрацьовує на будь-що. Зміна стану в ньому викликає ще один рендер:

```js
const App = {
  setup() {
    const n = ref(0);
    const other = ref(0);
    onUpdated(() => console.log("updated because of … something"));
    watch(n, () => console.log("n changed"), { flush: "post" });
    return { n, other };
  },
  template: `<button @click="n++">n{{ n }}</button><button @click="other++">o{{ other }}</button>`,
};
await mount(App);
await click("n0");
await click("o0");
```

```text
n changed
updated because of … something
updated because of … something
```

## 6. Коли компонент справді зникає

- `v-if` стало `false`;
- змінився `:key` — старий зник, новий з'явився;
- пішов батько;
- змінилася сторінка маршрутизатора.

`v-show` і `<KeepAlive>` — не зникнення: перше лише ховає, друге присипляє ([10-lifecycle-extra.md](10-lifecycle-extra.md)).

```js
const Child = {
  props: ["id"],
  setup(props) {
    console.log("setup", props.id);
    onUnmounted(() => console.log("unmounted"));
    return () => "";
  },
};
await mount({ props: ["id"], components: { Child }, template: `<Child :key="id" :id="id" />` }, { id: 1 });
await update({ id: 2 });
```

```text
setup 1
setup 2
unmounted
```

Маршрут `/users/1` → `/users/2` ключа **не** міняє: компонент той самий, `onMounted` не повториться.

## Кілька способів зрозуміти

**1. Орендована кімната.** `setup` — складаєте речі. `mounted` — ключі в руках, можна вішати картини. `unmounted` — здаєте порожньою.

**2. Дужки.** Кожне «відкрити» в `onMounted` має «закрити» в `onUnmounted`. Незакрита дужка — витік.

### Ключовий приклад: розмір блоку — трьома способами

```js
const live = { observers: 0 };
class Observer extends ResizeObserver {
  observe(node) {
    live.observers++;
    super.observe(node);
  }
  disconnect() {
    live.observers--;
    super.disconnect();
  }
}
const template = `<div ref="box" style="width: 50px">{{ width }}</div>`;
const check = async (name, setup) => {
  await mount({ setup, template });
  await sleep(40);
  const first = text();
  $("div").style.width = "80px";
  await sleep(60);
  const later = text();
  unmount();
  console.log(name.padEnd(8), first, "→", later, "| left behind:", live.observers);
  live.observers = 0;
};
await check("setup", () => {
  const box = useTemplateRef("box");
  return { width: ref(box.value?.offsetWidth ?? "no node") };
});
await check("mounted", () => {
  const box = useTemplateRef("box");
  const width = ref(0);
  onMounted(() => new Observer(([entry]) => (width.value = entry.contentRect.width)).observe(box.value));
  return { width };
});
await check("paired", () => {
  const box = useTemplateRef("box");
  const width = ref(0);
  const observer = new Observer(([entry]) => (width.value = entry.contentRect.width));
  onMounted(() => observer.observe(box.value));
  onUnmounted(() => observer.disconnect());
  return { width };
});
```

```text
setup    no node → no node | left behind: 0
mounted  50 → 80 | left behind: 1
paired   50 → 80 | left behind: 0
```

- **`setup`** — вузла ще немає.
- **`onMounted` без пари** — працює, але спостерігач лишився.
- **Пара** ✓.

**Урок:** спершу допишіть `onUnmounted`, потім решту `onMounted`.

### Передбачте

1. `onMounted` дитини під `v-if="false"`. 2. `await` в `onMounted` батька: чи чекатимуть діти? 3. Скільки разів `onMounted` за життя компонента?

*Міркування:* 1 — не виконається, доки не з'явиться. 2 — ні: хуки не чекають промісів. 3 — один.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| вузол у `setup` | `null` | `onMounted` |
| слухач без прибирання | витік, подвійні дії | `onUnmounted` |
| `document` у `setup` за SSR | помилка на сервері | `onMounted` |
| `onMounted(load)` при змінному `id` | старі дані | `watch` з `immediate` |
| логіка в `onUpdated` | зайві запуски, коло | `watch` із `flush: "post"` |

## Шпаргалка

```text
setup → beforeMount → mounted → (beforeUpdate → updated)* → beforeUnmount → unmounted
before… — згори вниз;  …ed — знизу вгору
onMounted ↔ onUnmounted: завжди парою
сервер: лише setup (і onServerPrefetch)
```

## Задачі для закріплення

### Рівень 1

**1.** Порядок двох `onMounted`.

```js
await mount({
  setup() {
    onMounted(() => console.log(1));
    onMounted(() => console.log(2));
    return () => "";
  },
});
```

**2.** Поставте фокус після появи.

```js
await mount({
  setup() {
    const i = useTemplateRef("i");
    onMounted(() => i.value.focus());
  },
  template: `<input ref="i">`,
});
console.log(document.activeElement === $("input"));
```

**3.** `v-if` чи `v-show`: скільки `setup`?

```js
let s = 0;
const C = {
  setup() {
    s++;
    return () => "c";
  },
};
const on = ref(true);
await mount({
  components: { C },
  setup: () => ({ on }),
  template: `<C v-if="on" /><p v-show="on"><C /></p>`,
});
on.value = false;
await nextTick();
on.value = true;
await nextTick();
console.log(s);
```

**4.** Чи оновиться батько?

```js
let u = 0;
const C = { props: ["n"], template: `{{ n.value }}` };
const n = ref(1),
  box = { value: n };
await mount({
  setup() {
    onUpdated(() => u++);
    return () => h({ render: () => n.value });
  },
});
n.value = 2;
await nextTick();
console.log(u, text());
```

### Рівень 2

**5.** Подвійний слухач через `key`: скільки лишилось?

```js
let live = 0;
const C = {
  setup() {
    onMounted(() => live++);
    onUnmounted(() => live--);
    return () => "";
  },
};
const k = ref(0);
await mount({ setup: () => () => h(C, { key: k.value }) });
for (let i = 0; i < 5; i++) {
  k.value++;
  await nextTick();
}
console.log(live);
```

**6.** `useEventListener` з прибиранням.

```js
const useOn = (t, e, f) => {
  onMounted(() => t.addEventListener(e, f));
  onUnmounted(() => t.removeEventListener(e, f));
};
let n = 0;
await mount({
  setup() {
    useOn(window, "ping", () => n++);
    return () => "";
  },
});
dispatchEvent(new Event("ping"));
unmount();
dispatchEvent(new Event("ping"));
console.log(n);
```

**7.** Годинник, що оновлюється, лише доки сторінку видно. Які події?

**8.** Чи скасується запит після зникнення?

```js
const c = new AbortController();
await mount({
  setup() {
    onUnmounted(() => c.abort());
    return () => "";
  },
});
unmount();
console.log(c.signal.aborted);
```

### Рівень 3

**9.** Чому `mounted` дітей раніше за батьківський?

**10.** Сторінка `/users/:id` показує старого користувача після переходу. Два ліки?

**11.** Чим це відрізняється від `useEffect(…, [])` у React?

### Відповіді

1. Результат:

   ```text
   1
   2
   ```

2. `true`

3. `3`

4. `0 2`

   Читає лише внутрішній компонент — він і оновився.

5. `1`

6. `1`

7. `visibilitychange` на `document`: приховано — `clearInterval`, видно — оновити час і запустити знову; і все це зняти в `onUnmounted`.

8. `true`

9. Батько вставляється на сторінку разом з усім своїм умістом. Доки діти не готові, його дерево неповне.

10. `watch` на параметр маршруту з `immediate`, або `:key="route.params.id"` на компоненті сторінки: тоді він народжується щоразу.

11. `onMounted` лише про появу, прибирання — окремо, і подвійного запуску `StrictMode` немає. Зате забуту пару ніхто не викриє — перевіряйте самі.
