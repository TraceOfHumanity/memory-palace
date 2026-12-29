# Власні директиви й додатки

Composables ділять логіку, компоненти — розмітку. Лишаються два випадки: та сама **дія над вузлом** у багатьох шаблонах — це директива; те саме **налаштування застосунку** в багатьох проєктах — це додаток.

Пов'язані нотатки: [12-template-refs.md](composition/12-template-refs.md), [02-vue-templates.md](02-vue-templates.md), [15-provide-inject.md](composition/15-provide-inject.md).

## 1. Директива

У `<script setup>` — будь-яка змінна `vНазва`:

**App.vue**

```vue
<script setup>
const vFocus = { mounted: (node) => node.focus() };
const vUpper = (node, { value }) => (node.textContent = value.toUpperCase());
const name = ref("tea");
</script>

<template>
  <input v-focus />
  <b v-upper="name" />
  <button @click="name = 'mug'">change</button>
</template>
```

```js
await mount(App);
console.log(document.activeElement.localName, $("b").textContent);
await click("change");
console.log($("b").textContent);
```

```text
input TEA
MUG
```

Об'єкт має ті самі миті, що й компонент: `created`, `beforeMount`, **`mounted`**, `beforeUpdate`, **`updated`**, `beforeUnmount`, **`unmounted`**. Просто функція — `mounted` і `updated` разом.

## 2. Що вона отримує

```js
const vShow2 = {
  mounted: (node, { value, arg, modifiers }) => console.log("mounted", value, arg, modifiers),
  updated: (node, { value, oldValue }) => console.log("updated", oldValue, "→", value),
};
const n = ref(1);
await mount({
  directives: { demo: vShow2 },
  setup: () => ({ n }),
  template: `<p v-demo:top.fast="n">{{ n }}</p>`,
});
n.value = 2;
await nextTick();
```

```text
mounted 1 top { fast: true }
updated 1 → 2
```

`updated` спрацьовує на **будь-яке** оновлення компонента. Порівнюйте `value` з `oldValue`, якщо дія дорога.

## 3. Почати й прибрати

Спільної пам'яті між митями немає, тож зберігайте в `WeakMap` за вузлом:

```js
const stops = new WeakMap();
const vOutside = {
  mounted(node, { value: handler }) {
    const listen = (event) => node.contains(event.target) || handler(event);
    document.addEventListener("click", listen);
    stops.set(node, () => document.removeEventListener("click", listen));
  },
  unmounted: (node) => stops.get(node)(),
};
let closed = 0;
await mount({
  directives: { outside: vOutside },
  setup: () => ({ close: () => closed++ }),
  template: `<div v-outside="close"><button>in</button></div>`,
});
await click("in");
document.body.click();
unmount();
document.body.click();
console.log(closed);
```

```text
1
```

Тут є тиха вада: `handler` узято раз. Якщо батько передасть нову функцію, слухач триматиме стару. Для сталих обробників байдуже, інакше оновлюйте в `updated`.

## 4. Директива, composable чи компонент

| Питання | Інструмент |
|---|---|
| дія над вузлом, без стану на екрані | **директива**: фокус, підказка, перетягування |
| є стан, який показують | **composable** |
| є розмітка | **компонент** |

Директиви погано діють на **компонентах**: чіпляються до кореневого вузла, а його може не бути. І вони не виконуються на сервері (для атрибутів є `getSSRProps`).

## 5. Додаток

Функція, що отримує застосунок:

```js
const i18n = {
  install(app, { locale, messages }) {
    const current = ref(locale);
    const t = (key) => messages[current.value][key] ?? key;
    app.config.globalProperties.$t = t;
    app.provide("i18n", { t, locale: current });
  },
};
const App = {
  setup: () => inject("i18n"),
  template: `<p>{{ $t("hello") }} {{ t("bye") }}</p><button @click="locale = 'uk'">uk</button>`,
};
const app = createApp(App);
app.use(i18n, { locale: "en", messages: { en: { hello: "Hello" }, uk: { hello: "Вітаю", bye: "Бувай" } } });
const host = document.body.appendChild(document.createElement("div"));
app.mount(host);
const first = host.querySelector("p").textContent;
host.querySelector("button").click();
await nextTick();
console.log(first, "→", host.querySelector("p").textContent);
```

```text
Hello bye → Вітаю Бувай
```

Що додаток може: `app.component`, `app.directive`, `app.provide`, `app.config.globalProperties`, `app.mixin` (не треба). Так влаштовані маршрутизатор і Pinia.

Краще `provide` + `useI18n()`, ніж `$t` на всіх: видно, звідки взялося, і працює в скрипті.

## 6. Налаштування застосунку

| `app.config.…` | Для чого |
|---|---|
| `errorHandler` | звіт про помилки |
| `warnHandler` | попередження розробки |
| `globalProperties` | доступне в кожному шаблоні |
| `performance` | позначки в профілі браузера |
| `idPrefix` | кілька застосунків із `useId` |
| `compilerOptions.isCustomElement` | «це веб-компонент, не шукай» |

`app.onUnmount(clean)` — прибрати за додатком.

## Кілька способів зрозуміти

**1. Директива — наліпка на вузлі.** «Ламке», «цією стороною догори»: каже, як поводитися, але не що всередині.

**2. Додаток — будівельна бригада.** Приходить раз, прокладає проводку на весь дім, іде.

### Ключовий приклад: довантажити, коли видно, — трьома способами

```js
const live = { observers: 0 };
const watchNode = (node, seen) => {
  const observer = new IntersectionObserver(([entry]) => entry.isIntersecting && seen());
  observer.observe(node);
  live.observers++;
  return () => (observer.disconnect(), live.observers--);
};
const cleanups = new WeakMap();
const vVisible = {
  mounted: (node, { value }) => cleanups.set(node, watchNode(node, value)),
  unmounted: (node) => cleanups.get(node)(),
};
const useVisible = (target) => {
  const visible = ref(false);
  watchPostEffect(
    (onCleanup) => target.value && onCleanup(watchNode(target.value, () => (visible.value = true))),
  );
  return visible;
};
const Lazy = {
  setup(_, { slots }) {
    const box = ref();
    const visible = useVisible(box);
    return () => h("div", { ref: box }, visible.value ? slots.default() : "…");
  },
};
const check = async (name, component) => {
  await mount(component);
  await sleep(80);
  const seen = text();
  unmount();
  console.log(name.padEnd(10), seen, "| observers left:", live.observers);
};
await check("directive", {
  directives: { visible: vVisible },
  setup: () => ({ state: ref("waiting") }),
  template: `<p v-visible="() => (state = 'loaded')">{{ state }}</p>`,
});
await check("composable", {
  setup() {
    const box = ref();
    return { box, visible: useVisible(box) };
  },
  template: `<p ref="box">{{ visible ? "loaded" : "waiting" }}</p>`,
});
await check("component", { components: { Lazy }, template: `<Lazy>loaded</Lazy>` });
```

```text
directive  loaded | observers left: 0
composable loaded | observers left: 0
component  loaded | observers left: 0
```

- **Директива** ✓ — найкоротше в шаблоні: «коли видно — зроби».
- **Composable** ✓ — дає **стан**: можна показати, поєднати, спостерігати.
- **Компонент** ✓ — ховає все, разом із заглушкою.

**Урок:** ядро (`watchNode`) — звичайна функція. Директива, composable, компонент — лише три різні **ручки** до неї.

### Передбачте

1. `v-focus` на `<MyInput>`. 2. Директива-функція: скільки разів виконається за три оновлення? 3. `app.use(plugin)` двічі.

*Міркування:* 1 — фокус отримає кореневий вузол, який може не бути полем. 2 — чотири: поява й три оновлення. 3 — вдруге пропуститься.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| без `unmounted` | витік | прибрати |
| дорога дія в кожному `updated` | гальма | порівняти `oldValue` |
| стан у `node.dataset` чи полях вузла | крихко | `WeakMap` |
| усе в `globalProperties` | невидимі зв'язки | `provide` + `useX` |

## Шпаргалка

```text
const vName = { mounted(el, { value, arg, modifiers }), updated, unmounted }
v-name:arg.mod="value"
const plugin = { install(app, options) { app.provide(…) } }     app.use(plugin, options)
вузол → директива · стан → composable · розмітка → компонент
```

## Задачі для закріплення

### Рівень 1

**1.** `v-color:bg="'red'"`.

```js
const c = (e, { arg, value }) => (e.style[arg === "bg" ? "background" : "color"] = value);
await mount({ directives: { c }, template: `<p v-c:bg="'red'" />` });
console.log($("p").style.background);
```

**2.** Скільки викликів?

```js
let r = 0;
const n = ref(0);
await mount({ directives: { x: () => r++ }, setup: () => ({ n }), template: `<p v-x>{{ n }}</p>` });
for (let i = 0; i < 3; i++) {
  n.value++;
  await nextTick();
}
console.log(r);
```

**3.** Додаток, що реєструє компонент.

```js
const p = { install: (a) => a.component("XTag", { template: "<b>x</b>" }) };
await mount({ template: `<XTag />` }, {}, { plugins: [p] });
console.log(html());
```

### Рівень 2

**4.** `v-long-press`.

```js
const lp = {
  mounted(e, { value }) {
    let t;
    e.addEventListener("pointerdown", () => (t = setTimeout(value, 20)));
    e.addEventListener("pointerup", () => clearTimeout(t));
  },
};
let n = 0;
await mount({ directives: { lp }, setup: () => ({ f: () => n++ }), template: `<button v-lp="f">x</button>` });
const ev = (x) => $("button").dispatchEvent(new PointerEvent(x));
ev("pointerdown");
ev("pointerup");
await sleep(30);
const a = n;
ev("pointerdown");
await sleep(40);
console.log(a, n);
```

**5.** Приберіть вузол, якщо немає права.

```js
const can = { mounted: (e, { value }) => value || e.remove() };
await mount({ directives: { can }, template: `<p><b v-can="false">admin</b></p>` });
console.log(html());
```

**6.** Додаток із типовими налаштуваннями й `useX`.

```js
const K = Symbol();
const log = (o = {}) => ({ install: (a) => a.provide(K, { prefix: "app", ...o }) });
await mount(
  { setup: () => ({ p: inject(K).prefix }), template: `{{ p }}` },
  {},
  { plugins: [log({ level: 1 })] },
);
console.log(text());
```

### Рівень 3

**7.** Команда має 30 директив. Чи добре це?

**8.** Чому `app.mixin` не радять?

### Відповіді

1. `red`

2. `4`

3. `<b>x</b>`

4. `0 1`

   Слухачі на самому вузлі прибирати не треба: зникне вузол — зникнуть і вони.

5. `<p></p>`

   Погана думка: Vue не знає, що вузла немає, а вміст уже був на сторінці. `v-if="can('edit')"`, а справжню перевірку — на сервері.

6. `app`

7. Ознака, що ховають стан у вузлах. Лишіть ті, що справді про вузол; решту перепишіть composables чи компонентами.

8. Він міняє **кожен** компонент, і чужі теж. Звідки взялася поведінка, не видно ніде.
