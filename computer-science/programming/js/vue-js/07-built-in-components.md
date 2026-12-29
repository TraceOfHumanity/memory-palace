# Вбудовані компоненти: Transition, KeepAlive, Teleport, Suspense

П'ять компонентів, які не треба імпортувати. Вони роблять те, чого звичайний компонент не може: затримати зникнення вузла заради анімації, приспати замість знищити, намалювати в іншому місці сторінки, зачекати на дітей.

Пов'язані нотатки: [10-lifecycle-extra.md](composition/10-lifecycle-extra.md), [18-async-setup.md](composition/18-async-setup.md), [02-vue-templates.md](02-vue-templates.md).

## 1. `<Transition>`

Анімує **появу й зникнення** одного вузла (`v-if`, `v-show`, `:key`, `<component :is>`). Vue лише вчасно ставить класи; рух описує CSS:

**App.vue**

```vue
<script setup>
const on = ref(false);
</script>

<template>
  <button @click="on = !on">toggle</button>
  <Transition name="fade"><p v-if="on">hi</p></Transition>
</template>

<style>
.fade-enter-active,
.fade-leave-active {
  transition: opacity 60ms;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
```

```js
const classes = () => $("p")?.className ?? "gone";
const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
await mount(App);
await click("toggle");
console.log("start: ", classes());
await frame();
await sleep(5);
console.log("moving:", classes());
await sleep(150);
console.log("done:  ", JSON.stringify(classes()));
await click("toggle");
console.log("leave: ", classes().split(" ").includes("fade-leave-active"));
await sleep(200);
console.log("end:   ", classes());
```

```text
start:  fade-enter-from fade-enter-active
moving: fade-enter-active fade-enter-to
done:   ""
leave:  true
end:    gone
```

| Клас | Коли |
|---|---|
| `-enter-from` | перший кадр появи |
| `-enter-active` | увесь час появи: тут `transition` |
| `-enter-to` | кінцевий стан |
| `-leave-from`, `-leave-active`, `-leave-to` | те саме для зникнення |

Вузол лишається на сторінці, **доки** анімація не закінчиться, — чистим CSS цього не зробити.

- `mode="out-in"` — спершу зникає старий, потім з'являється новий.
- `appear` — анімувати й першу появу.
- `:css="false"` + `@enter(el, done)` — для бібліотек руху.
- Поважайте `prefers-reduced-motion`.

## 2. `<TransitionGroup>`

Те саме для списку, плюс **пересування**: клас `-move` на тих, хто змінив місце. Кожному потрібен `:key`.

**App.vue**

```vue
<script setup>
const items = ref([1, 2, 3]);
</script>

<template>
  <button @click="items.reverse()">reverse</button>
  <TransitionGroup name="list" tag="ul"
    ><li v-for="n in items" :key="n">{{ n }}</li></TransitionGroup
  >
</template>

<style>
.list-move {
  transition: transform 100ms;
}
</style>
```

```js
await mount(App);
await click("reverse");
console.log([...document.querySelectorAll("li")].map((li) => `${li.textContent} ${li.className}`));
```

```text
["3 list-move", "2 ", "1 list-move"]
```

Двійка посередині не рухалась. Прийом зветься FLIP: виміряли до й після, зсунули назад, відпустили.

## 3. `<KeepAlive>`

Не знищує, а присипляє — стан і DOM лишаються:

**Draft.vue**

```vue
<script setup>
defineOptions({ name: "Draft" });
const text = ref("");
</script>

<template><input v-model="text" /></template>
```

**Info.vue**

```vue
<script setup>
defineOptions({ name: "Info" });
</script>

<template><i>info</i></template>
```

```js
for (const include of [["Draft"], ["Info"]]) {
  const current = shallowRef(Draft);
  await mount({ setup: () => () => h(KeepAlive, { include }, () => h(current.value)) });
  await type("my text");
  current.value = Info;
  await nextTick();
  current.value = Draft;
  await nextTick();
  console.log(include, "→", JSON.stringify($("input").value));
}
```

```text
["Draft"] → "my text"
["Info"] → ""
```

`include`, `exclude` — за **назвою** компонента (у `.vue` береться з імені файла); `max` — скільки тримати. Приспані й далі виконують таймери: [`onDeactivated`](composition/10-lifecycle-extra.md).

## 4. `<Teleport>`

Малює в іншому місці **сторінки**, лишаючись на своєму місці в **дереві компонентів**: пропси, події, `provide` — як завжди.

**App.vue**

```vue
<script setup>
const open = ref(false);
provide("theme", "dark");
const Hint = { setup: () => ({ theme: inject("theme") }), template: `<em>{{ theme }}</em>` };
</script>

<template>
  <div style="overflow: hidden">
    <button @click="open = true">open</button>
    <Teleport to="body"
      ><div v-if="open" id="modal"><Hint /></div
    ></Teleport>
  </div>
</template>
```

```js
await mount(App);
await click("open");
const modal = document.querySelector("#modal");
console.log(modal.parentElement.localName, modal.textContent, "| inside main:", Boolean($("#modal")));
unmount();
console.log("after unmount:", document.querySelector("#modal"));
```

```text
body dark | inside main: false
after unmount: null
```

Навіщо: вирватися з `overflow: hidden`, `transform`, чужого `z-index`. `disabled` вимикає перенесення, `defer` чекає на ціль, що з'явиться в тому ж рендері.

**Спершу спитайте платформу:** `<dialog>` із `showModal()` і атрибут `popover` самі виходять у верхній шар, а діалог ще й тримає фокус.

## 5. `<Suspense>`

Одна заглушка на кількох, хто чекає: асинхронні компоненти й `await` у `setup`. Докладно — [18-async-setup.md](composition/18-async-setup.md). Досі експериментальний.

## 6. Разом

Порядок вкладення для сторінок маршрутизатора:

```text
<RouterView v-slot="{ Component }">
  <Transition name="fade" mode="out-in">
    <KeepAlive :max="5">
      <component :is="Component" />
    </KeepAlive>
  </Transition>
</RouterView>
```

`<Transition>` потребує **одного** кореневого вузла: сторінка з двома коренями не анімується.

## Кілька способів зрозуміти

**1. Сцена.** `Transition` — куліси, що дають акторові гарно вийти. `KeepAlive` — гримерка. `Teleport` — вихід у зал: актор той самий, стоїть деінде.

**2. Дерево й сторінка — різні речі.** Зазвичай збігаються. Ці компоненти — для випадків, коли ні.

### Ключовий приклад: сховати панель зі станом — трьома способами

**Panel.vue**

```vue
<script setup>
const n = ref(0);
onMounted(() => console.log("  created"));
</script>

<template>
  <button @click="n++">n{{ n }}</button>
</template>
```

```js
const check = async (name, template) => {
  console.log(name);
  const on = ref(true);
  await mount({ components: { Panel }, setup: () => ({ on }), template });
  await click("n0");
  on.value = false;
  await nextTick();
  const hidden = $("button") ? "in the page" : "not in the page";
  on.value = true;
  await nextTick();
  console.log("  hidden:", hidden, "| back:", text());
};
await check("v-if", `<Panel v-if="on" />`);
await check("v-show", `<Panel v-show="on" />`);
await check("KeepAlive", `<KeepAlive><Panel v-if="on" /></KeepAlive>`);
```

```text
v-if
  created
  created
  hidden: not in the page | back: n0
v-show
  created
  hidden: in the page | back: n1
KeepAlive
  created
  hidden: not in the page | back: n1
```

- **`v-if`** — стан утрачено; найменше пам'яті.
- **`v-show`** ✓ — стан є, вузол лишається на сторінці, малюється навіть прихований.
- **`KeepAlive`** ✓ — стан є, сторінка чиста, перша поява лінива.

**Урок:** «сховати» має три значення: **знищити**, **зробити невидимим**, **відкласти**. Виберіть потрібне свідомо.

### Передбачте

1. `<Transition>` довкола `<p>` без `v-if`. 2. Подія кліку з `<Teleport>`: чи дійде до батька у **DOM**? 3. `<KeepAlive>` довкола `<div>`.

*Міркування:* 1 — нічого не станеться. 2 — ні: DOM-подія спливає деревом сторінки, тобто до `body` (у React — навпаки). 3 — не діє: він кешує компоненти.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| `TransitionGroup` з індексом-ключем | рухаються не ті | id |
| без `transition` у `-active` | зникає миттєво | додати |
| `KeepAlive` на всьому | пам'ять, старі дані | `include`, `max` |
| `Teleport` у ціль, якої ще немає | попередження | `defer` |
| модальне без керування фокусом | недоступне | `<dialog>` |

## Шпаргалка

```text
<Transition name="x" mode="out-in" appear>       x-enter-from / -active / -to, x-leave-…
<TransitionGroup tag="ul">                        + x-move
<KeepAlive :include="['A']" :max="5">             onActivated / onDeactivated
<Teleport to="body" :disabled defer>
<Suspense> #default #fallback
```

## Задачі для закріплення

### Рівень 1

**1.** Події переходу.

```js
await mount({
  setup: () => ({ on: ref(false), l: (x) => console.log(x) }),
  template: `<button @click="on = !on">t</button><Transition :css="false" @enter="(e, d) => (l('enter'), d())" @after-enter="l('after')"><p v-if="on" /></Transition>`,
});
await click("t");
```

**2.** Подія з телепорта через дерево компонентів.

```js
const C = {
  emits: ["ok"],
  template: `<Teleport to="body"><button id="tp" @click="$emit('ok')">x</button></Teleport>`,
};
await mount(C, { onOk: () => console.log("heard") });
document.querySelector("#tp").click();
```

**3.** Вимкнений телепорт.

```js
await mount({ template: `<Teleport to="body" disabled><b>x</b></Teleport>` });
console.log(Boolean($("b")));
```

### Рівень 2

**4.** Плавна зміна числа через `:key`.

```js
const n = ref(1);
await mount({ setup: () => ({ n }), template: `<Transition name="s"><b :key="n">{{ n }}</b></Transition>` });
n.value = 2;
await nextTick();
console.log(document.querySelectorAll("b").length);
```

**5.** Скільки екземплярів тримає `max`?

```js
let live = 0;
const mk = (n) => ({
  name: n,
  setup() {
    live++;
    onUnmounted(() => live--);
    return () => n;
  },
});
const c = ["P1", "P2", "P3", "P4"].map(mk),
  i = ref(0);
await mount({ setup: () => () => h(KeepAlive, { max: 2 }, () => h(c[i.value])) });
for (const x of [1, 2, 3]) {
  i.value = x;
  await nextTick();
}
console.log(live);
```

**6.** Повідомлення-підказка у верхньому шарі без телепорта.

```js
await mount({ template: `<button popovertarget="p">?</button><div id="p" popover>help</div>` });
$("button").click();
console.log($("#p").matches(":popover-open"));
```

### Рівень 3

**7.** Модальне вікно: `<Teleport>` чи `<dialog>`?

**8.** Перехід сторінок інколи «зависає» на порожньому екрані. Підозрюваний?

### Відповіді

1. Результат:

   ```text
   enter
   after
   ```

2. `heard`

3. `true`

4. `2`

   Мить, коли на сторінці обидва: старий іде, новий приходить. `mode="out-in"` розвів би їх у часі.

5. `2`

6. `true`

7. `<dialog>`: верхній шар, фокус, клавіша виходу, недоступне тло — задарма. `<Teleport>` — для того, що не діалог: підказки в старих браузерах, вміст у чужому контейнері.

8. `mode="out-in"` і сторінка з кількома коренями або з коментарем угорі: перехід не бачить завершення. Один кореневий вузол.
