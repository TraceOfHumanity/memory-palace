# Рідкісні хуки: сон, помилки, сервер, налагодження

Окрім появи й зникнення, компонент може **заснути** в кеші, **спіймати чужу помилку**, **готуватися на сервері** чи розповісти, **чому** перемалювався. Хуків для цього лише п'ять, і кожен має одну вузьку справу.

Пов'язані нотатки: [09-lifecycle.md](09-lifecycle.md), [07-built-in-components.md](../07-built-in-components.md), [11-vue-ssr.md](../11-vue-ssr.md).

## 1. `onActivated`, `onDeactivated`

`<KeepAlive>` не знищує прихований компонент, а виймає зі сторінки разом зі станом:

**Tab.vue**

```vue
<script setup>
const props = defineProps(["name"]);
const text = ref("");
const log = (what) => () => console.log(props.name, what);
onMounted(log("mounted"));
onActivated(log("activated"));
onDeactivated(log("deactivated"));
onUnmounted(log("unmounted"));
</script>

<template><input v-model="text" /></template>
```

**App.vue**

```vue
<script setup>
const tab = ref("a");
</script>

<template>
  <button v-for="name in ['a', 'b']" :key="name" @click="tab = name">{{ name }}</button>
  <KeepAlive><Tab :key="tab" :name="tab" /></KeepAlive>
</template>
```

```js
await mount(App);
await type("draft");
console.log("---");
await click("b");
console.log("---");
await click("a");
console.log("kept:", $("input").value);
```

```text
a mounted
a activated
---
a deactivated
b mounted
b activated
---
b deactivated
a activated
kept: draft
```

`onActivated` спрацьовує і першого разу, одразу після `mounted`.

**Важливо:** сон — не смерть. Таймери, з'єднання, слухачі на `window` працюють і далі, хоч компонента не видно. Їх зупиняють у `onDeactivated`:

```js
const useWhileVisible = (start) => {
  let stop;
  const on = () => (stop ??= start());
  const off = () => (stop?.(), (stop = undefined));
  onMounted(on);
  onActivated(on);
  onDeactivated(off);
  onUnmounted(off);
};
const Live = {
  setup() {
    useWhileVisible(() => (console.log("start"), () => console.log("stop")));
    return () => "live";
  },
};
const on = ref(true);
await mount({ setup: () => () => h(KeepAlive, null, () => (on.value ? h(Live) : null)) });
on.value = false;
await nextTick();
on.value = true;
await nextTick();
unmount();
```

```text
start
stop
start
stop
```

`??=` захищає від подвійного старту: перша поява викликає обидва хуки.

## 2. `onErrorCaptured`

Ловить помилки **нащадків**: із `setup`, рендеру, хуків, спостерігачів, обробників у шаблоні.

**Bomb.vue**

```vue
<script setup>
const props = defineProps(["when"]);
if (props.when === "setup") throw new Error("in setup");
const boom = async () => {
  throw new Error("in handler");
};
</script>

<template><button @click="boom">boom</button></template>
```

**Boundary.vue**

```vue
<script setup>
const error = ref(null);
onErrorCaptured((caught, instance, info) => {
  console.log("caught:", caught.message, "|", info);
  error.value = caught;
  return false;
});
const retry = () => (error.value = null);
</script>

<template>
  <p v-if="error">Something broke <button @click="retry">retry</button></p>
  <slot v-else />
</template>
```

```js
await mount({ render: () => h(Boundary, null, () => h(Bomb, { when: "setup" })) });
console.log(text());
await mount({ render: () => h(Boundary, null, () => h(Bomb)) });
await click("boom");
console.log(text());
await click("retry");
console.log(text());
```

```text
caught: in setup | setup function
warning: [Vue warn]: Component is missing template or render function:  { __name: "Bomb", props: ["when"], setup: [Function: setup] } 
Something broke retry
caught: in handler | native event handler
Something broke retry
boom
```

Попередження посередині слушне: `setup` упав, тож малювати нащадка нічим — межа має показати щось своє.

- `return false` — «розібрався», далі не йде. Інакше піднімається до вищих меж і до `app.config.errorHandler`.
- На відміну від React, ловить і обробники, і `async`-функції з них (якщо повернуто проміс).
- **Не ловить**: `setTimeout`, проміси, яких ніхто не повернув, власні помилки цього ж компонента.
- Показати щось інше мусите самі: без цього зламаний нащадок просто не намалюється.

Останній рубіж — для звіту на сервер:

```js
app.config.errorHandler = (error, instance, info) => report(error, info);
```

## 3. `onRenderTracked`, `onRenderTriggered`

Чому перемалювалося? Лише в розробці:

**App.vue**

```vue
<script setup>
const a = ref(1);
const b = ref(1);
onRenderTracked((event) => console.log("reads  ", event.type, event.key));
onRenderTriggered((event) =>
  console.log("because", event.type, event.key, event.oldValue, "→", event.newValue),
);
</script>

<template>
  <button @click="b++">{{ a + b }}</button>
</template>
```

```js
await mount(App);
console.log("---");
await click("2");
```

```text
reads   get value
reads   get value
---
because set value 1 → 2
reads   get value
reads   get value
```

Поставте `debugger` в `onRenderTriggered` — і стек покаже рядок, що змінив стан. `computed` і `watch` мають свої `onTrack`, `onTrigger`.

## 4. `onServerPrefetch`

На сервері рендер не чекає промісів — окрім тих, що повернув цей хук:

```js
const App = {
  setup() {
    const user = ref(null);
    const load = async () => {
      await sleep(5);
      user.value = "Ann";
    };
    onServerPrefetch(load);
    onMounted(() => user.value ?? load());
    return () => h("p", user.value ?? "loading");
  },
};
console.log(await renderToString(h(App)));
```

```text
<p>Ann</p>
```

Браузер цього хука не викликає. Дані ще треба **передати** клієнтові, інакше він почне з «loading», і розмітка розійдеться. Каркаси (Nuxt) роблять усе це за вас.

## 5. Хто викличе на сервері

| | Сервер | Браузер |
|---|---|---|
| `setup` | так | так |
| `onServerPrefetch` | так | ні |
| `onMounted`, `onUnmounted`, `onUpdated` | **ні** | так |
| `watchEffect` | виконається раз | так |

Тому таймер у `setup` на сервері не зупинить ніхто: `onUnmounted` там не буває. Запускайте в `onMounted`.

## Кілька способів зрозуміти

**1. Актор за лаштунками.** `v-if` — актора звільнено. `KeepAlive` — чекає за лаштунками в костюмі. Телефон йому краще вимкнути.

**2. Межа помилок — запобіжник.** Згорів один — темно в кімнаті, а не в будинку. Тож ставте кілька.

### Ключовий приклад: вкладка з опитуванням сервера — трьома способами

```js
const makeTab = (wire, total) => ({
  setup() {
    const polls = ref(0);
    let timer;
    wire({
      start: () => (timer ??= setInterval(() => (polls.value++, total.count++), 10)),
      stop: () => (clearInterval(timer), (timer = undefined)),
    });
    return () => (polls.value > 2 ? "data" : "wait");
  },
});
const check = async (name, wire) => {
  const total = { count: 0 };
  const Tab = makeTab(wire, total);
  const on = ref(true);
  await mount({ setup: () => () => h(KeepAlive, null, () => (on.value ? h(Tab) : null)) });
  await sleep(60);
  on.value = false;
  await nextTick();
  total.count = 0;
  await sleep(60);
  const hidden = total.count > 0;
  on.value = true;
  await nextTick();
  await sleep(60);
  unmount();
  total.count = 0;
  await sleep(40);
  console.log(name.padEnd(9), "polls while hidden:", hidden, "| after the end:", total.count > 0);
};
await check("mounted", ({ start }) => onMounted(start));
await check("unmounted", ({ start, stop }) => (onMounted(start), onUnmounted(stop)));
await check(
  "all four",
  ({ start, stop }) => (onActivated(start), onDeactivated(stop), onMounted(start), onUnmounted(stop)),
);
```

```text
mounted   polls while hidden: true | after the end: true
unmounted polls while hidden: true | after the end: false
all four  polls while hidden: false | after the end: false
```

- **Лише старт** — опитує вічно.
- **Старт і кінець** — прихована вкладка марно смикає сервер.
- **Усі чотири** ✓ — працює і в `KeepAlive`, і без нього.

**Урок:** composable не знає, чи його приспатимуть. Хороший готовий до обох життів.

### Передбачте

1. `onActivated` без `<KeepAlive>`. 2. `throw` усередині `setTimeout` нащадка: чи спіймає межа? 3. `onErrorCaptured` без `return false`, а вище нічого немає.

*Міркування:* 1 — ніколи. 2 — ні. 3 — дійде до `app.config.errorHandler`, а без нього — у консоль.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| `KeepAlive` і лише `onUnmounted` | робота в тіні | додати `onDeactivated` |
| оновлення даних в `onMounted` кешованої сторінки | повернулися — старе | `onActivated` |
| межа без запасного вигляду | порожнє місце | стан `error` і повтор |
| таймер у `setup` за SSR | витік на сервері | `onMounted` |

## Шпаргалка

```text
onActivated / onDeactivated  — KeepAlive: прокинувся / заснув
onErrorCaptured(error, instance, info) → false  — далі не пускати
onRenderTracked / onRenderTriggered  — чому рендер (розробка)
onServerPrefetch(async)  — сервер зачекає
```

## Задачі для закріплення

### Рівень 1

**1.** Скільки разів `mounted`, скільки `activated`?

```js
let m = 0,
  a = 0;
const C = {
  setup() {
    onMounted(() => m++);
    onActivated(() => a++);
    return () => "c";
  },
};
const on = ref(true);
await mount({ setup: () => () => h(KeepAlive, null, () => (on.value ? h(C) : null)) });
for (let i = 0; i < 4; i++) {
  on.value = !on.value;
  await nextTick();
}
console.log(m, a);
```

**2.** Чи ловить компонент власну помилку?

```js
await mount({
  setup() {
    onErrorCaptured(() => {
      console.log("me");
      return false;
    });
    return () => {
      throw new Error("own");
    };
  },
});
```

**3.** Дві межі: хто спіймає?

```js
const Bad = {
  render() {
    throw new Error("x");
  },
};
const B = (n, stop) => ({
  setup(_, { slots }) {
    onErrorCaptured(() => {
      console.log(n);
      return !stop;
    });
    return () => slots.default();
  },
});
await mount({ render: () => h(B("outer", true), null, () => h(B("inner", false), null, () => h(Bad))) });
```

**4.** Чи спіймано помилку спостерігача?

```js
const n = ref(0);
const C = {
  setup() {
    watch(n, () => {
      throw new Error("w");
    });
    return () => "";
  },
};
await mount({
  setup() {
    onErrorCaptured((e, _, i) => {
      console.log(e.message, i);
      return false;
    });
    return () => h(C);
  },
});
n.value++;
await nextTick();
```

### Рівень 2

**5.** Обмежте кеш двома вкладками. Який стан загубиться?

```js
const C = (n) => ({
  name: n,
  setup() {
    onUnmounted(() => console.log("lost", n));
    return () => n;
  },
});
const T = { A: C("A"), B: C("B"), C: C("C") },
  t = ref("A");
await mount({ setup: () => () => h(KeepAlive, { max: 2 }, () => h(T[t.value])) });
for (const x of ["B", "A", "C"]) {
  t.value = x;
  await nextTick();
}
```

**6.** Рахуйте зайві рендери компонента.

```js
let r = 0;
const s = reactive({ a: 1, b: 1 });
await mount({
  setup() {
    onUpdated(() => r++);
    return () => s.a;
  },
});
s.b++;
await nextTick();
s.a++;
await nextTick();
console.log(r);
```

**7.** Оновлюйте дані щоразу, коли вкладку відкрили знову, але не першого разу.

```js
let first = true,
  log = [];
const C = {
  setup() {
    onActivated(() => {
      if (first) {
        first = false;
        return;
      }
      log.push("refresh");
    });
    return () => "";
  },
};
const on = ref(true);
await mount({ setup: () => () => h(KeepAlive, null, () => (on.value ? h(C) : null)) });
on.value = false;
await nextTick();
on.value = true;
await nextTick();
console.log(log);
```

### Рівень 3

**8.** Де ставити межі помилок?

**9.** Чи кешувати всі сторінки через `<KeepAlive>`?

### Відповіді

1. `1 3`

2. `uncaught: own`

3. Результат:

   ```text
   inner
   outer
   ```

4. `w watcher callback`

5. `lost B`

   Витісняється та, яку не відкривали найдовше.

6. `1`

7. `["refresh"]`

8. Одна біля кореня, далі навколо самостійних частин: віджет, вкладка, рядок стрічки. Чим дрібніша, тим менше зникає.

9. Ні: пам'ять, застарілі дані, приховані слухачі. Кешуйте там, де повертаються часто й дорого втратити стан: список із прокруткою, чернетка.
