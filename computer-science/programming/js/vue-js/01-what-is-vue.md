# Що таке Vue: шаблон, прив'язаний до даних

Vue — каркас, у якому ви описуєте сторінку **шаблоном**, а дані кладете в **реактивні** коробки. Далі він сам знає, яка частина сторінки від чого залежить, і оновлює лише її. Його називають прогресивним: можна оживити один куток старої сторінки, а можна побудувати весь застосунок.

Пов'язані нотатки: [02-vue-templates.md](02-vue-templates.md), [Composition API — зміст](composition/Composition%20API%20—%20зміст.md), [React — зміст](../react-js/React%20—%20зміст.md).

## 1. Один компонент

**Counter.vue**

```vue
<script setup>
const count = ref(0);
</script>

<template>
  <button @click="count++">clicks: {{ count }}</button>
</template>

<style scoped>
button {
  color: rgb(0, 128, 0);
}
</style>
```

```js
await mount(Counter);
await click("clicks: 0");
console.log(text(), "|", getComputedStyle($("button")).color);
```

```text
clicks: 1 | rgb(0, 128, 0)
```

Файл `.vue` — це **однофайловий компонент**: логіка, розмітка, стилі. Три частини, та одна справа. Браузер його не розуміє: збирач (Vite) перетворює на JavaScript і CSS.

## 2. Без Vue

```js
const button = document.body.appendChild(document.createElement("button"));
let count = 0;
const draw = () => (button.textContent = `clicks: ${count}`);
button.addEventListener("click", () => {
  count++;
  draw();
});
draw();
button.click();
console.log(button.textContent);
```

```text
clicks: 1
```

Тут `draw()` треба **не забути** викликати після кожної зміни. З одним лічильником легко, з сорока полями — ні. Vue прибирає саме це: стан змінився — сторінка наздогнала.

## 3. Що відбувається всередині

1. Збирач перетворює шаблон на **функцію рендеру**.
2. Функція виконується й **читає** стан. Vue записує, що саме вона прочитала.
3. Виходить дерево легких описів — **віртуальний DOM**; за ним створюють справжній.
4. Стан змінився → будяться лише ті компоненти, що його читали.
5. Нове дерево порівнюють зі старим і міняють відмінності. Збирач наперед позначив, які частини взагалі **можуть** змінитися, тож решту не порівнюють.

```js
const render = compile(`<div><h1>Title</h1><p>{{ n }}</p></div>`);
const tree = render({ n: 5 }, []);
console.log(tree.dynamicChildren.map((node) => `${node.type}: ${node.patchFlag}`));
```

```text
["p: 1"]
```

У списку «що може змінитися» — лише `<p>`, а прапорець `1` каже: «тільки текст». Заголовок і порівнювати не будуть.

## 4. Застосунок

```js
import { createApp } from "vue";
import App from "./App.vue";
import { router } from "./router.js";

createApp(App).use(router).mount("#app");
```

`createApp` — один застосунок із власними налаштуваннями: додатки (`use`), глобальні компоненти, директиви, `provide`, обробник помилок. На сторінці їх може бути кілька.

Почати новий:

```bash
npm create vue@latest
```

Vite, TypeScript, маршрутизатор, Pinia, тести — на вибір. Можна й без збирача — скрипт із CDN і шаблон у HTML: для маленької сторінки цього досить.

## 5. Vue і React

| | Vue | React |
|---|---|---|
| розмітка | шаблон (або JSX) | JSX |
| стан | змінюють на місці | замінюють новим |
| що перемальовується | хто читав | компонент і все нижче |
| логіка компонента | раз (`setup`) | щорендеру |
| залежності | самі | списки або компілятор |
| двобічний зв'язок | `v-model` | вручну |
| стилі | `<style scoped>` | на ваш вибір |
| маршрути, сховище | офіційні | на ваш вибір |
| ринок | менший, сильний у Європі й Азії | найбільший |

Не «краще — гірше»: обидва дають декларативний інтерфейс. Vue більше робить **за вас**, React менше **вигадує понад JavaScript**.

## 6. Версії

- **Vue 2** — без підтримки з кінця 2023 року; трапляється в старих проєктах ([14-options-api-and-vue-2.md](14-options-api-and-vue-2.md)).
- **Vue 3.5** — нинішня стабільна: `useTemplateRef`, розбирання пропсів, швидша реактивність.
- **3.6** — у підготовці: новий рушій реактивності та **Vapor** — режим без віртуального DOM, де шаблон збирається просто в точкові оновлення.

## 7. Чотири речі, які варто засвоїти одразу

1. **Дані — вниз, події — вгору.**
2. **`ref` — коробка**: у скрипті `.value`, у шаблоні без нього.
3. **Випливає з іншого — `computed`**, а не ще один `ref`.
4. **Екран оновлюється трохи згодом**: DOM чекають через `nextTick`.

## Кілька способів зрозуміти

**1. Таблиця.** Клітинки — `ref`, формули — `computed`, а сторінка — діаграма, що сама слідує за числами.

**2. Театр ляльок.** jQuery — ви смикаєте кожну нитку. Vue — ви кажете, яка сцена, а нитки вже прив'язані до сценарію.

### Ключовий приклад: список справ — трьома способами

```js
const report = (name, root) => {
  const items = [...root.querySelectorAll("li")].map((li) => li.textContent);
  console.log(name.padEnd(12), items, "| left:", root.querySelector("b").textContent);
};
const plain = document.body.appendChild(document.createElement("section"));
plain.innerHTML = "<ul></ul><b>0</b>";
const addPlain = (name) => {
  const li = document.createElement("li");
  li.textContent = name;
  li.onclick = () => li.remove();
  plain.querySelector("ul").append(li);
  plain.querySelector("b").textContent = plain.querySelectorAll("li").length;
};
addPlain("tea");
addPlain("mug");
plain.querySelector("li").click();
report("by hand", plain);

const makeApp = (counter) => ({
  setup() {
    const items = ref(["tea", "mug"]);
    const left = ref(2);
    return { items, left, remove: (i) => items.value.splice(i, 1) };
  },
  template: `<ul><li v-for="(item, i) in items" :key="item" @click="remove(i)">{{ item }}</li></ul><b>{{ ${counter} }}</b>`,
});
await mount(makeApp("left"));
$("li").click();
await nextTick();
report("extra state", document.querySelector("main"));

await mount(makeApp("items.length"));
$("li").click();
await nextTick();
report("derived", document.querySelector("main"));
```

```text
by hand      ["mug"] | left: 2
extra state  ["mug"] | left: 2
derived      ["mug"] | left: 1
```

- **Вручну** — після видалення лічильник забули.
- **Зайвий стан** — та сама помилка, лише у Vue: каркас не знає, що `left` залежить від `items`.
- **Похідне** ✓ — помилитися ніде.

**Урок:** Vue рятує від забутого **малювання**, але не від забутого **стану**. Зберігайте найменше.

### Передбачте

1. Змінили `ref`, якого шаблон не читає. 2. Двічі `createApp(App)` в одному документі. 3. Відкрити `.vue` просто в браузері.

*Міркування:* 1 — рендеру немає. 2 — два незалежні застосунки. 3 — не спрацює: потрібен збирач.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| міняти DOM руками | Vue перепише | стан |
| вчити за статтями про Vue 2 | код не працює | документація версії 3 |
| мішати два стилі API в одному файлі | плутанина | `<script setup>` |
| окремий `ref` на кожну похідну | розбіжності | `computed` |

## Шпаргалка

```text
.vue = <script setup> + <template> + <style scoped>
стан → читання записано → зміна → перемальовано лише читачів
createApp(App).use(plugin).mount("#app")
npm create vue@latest
```

## Задачі для закріплення

### Рівень 1

**1.** Скільки рендерів після зміни непрочитаного?

```js
let r = 0;
const a = ref(1),
  b = ref(1);
await mount({ setup: () => () => (r++, a.value) });
b.value = 5;
await nextTick();
console.log(r);
```

**2.** Перемкніть текст кнопки.

```js
await mount({
  setup: () => ({ on: ref(false) }),
  template: `<button @click="on = !on">{{ on ? "on" : "off" }}</button>`,
});
await click("off");
console.log(text());
```

**3.** Два застосунки, спільний стан.

```js
const n = ref(0);
const A = { setup: () => ({ n }), template: `{{ n }}` };
const els = [1, 2].map(() => document.createElement("div"));
els.forEach((e) => createApp(A).mount(e));
n.value = 7;
await nextTick();
console.log(els.map((e) => e.textContent));
```

**4.** Чому `{{ count }}` не потребує виклику «перемалюй»?

### Рівень 2

**5.** Хто перемалюється: батько чи дитина?

```js
let p = 0,
  c = 0;
const n = ref(0);
const C = { setup: () => () => (c++, n.value) };
await mount({ setup: () => () => (p++, h(C)) });
n.value++;
await nextTick();
console.log(p, c);
```

**6.** Налаштуйте застосунок: глобальна властивість і обробник помилок.

```js
const app = createApp({ template: `{{ $money(5) }}` });
app.config.globalProperties.$money = (n) => `$${n}`;
const el = document.createElement("div");
app.mount(el);
console.log(el.textContent);
```

**7.** Оживіть лише частину готової сторінки.

```js
document.body.insertAdjacentHTML("beforeend", `<h1>Static</h1><div id="w">{{ n }}</div>`);
createApp({ setup: () => ({ n: 5 }) }).mount("#w");
console.log(document.querySelector("#w").textContent, document.querySelector("h1").textContent);
```

### Рівень 3

**8.** Команда з трьох людей, адмінка, швидко. Vue чи React?

**9.** Що означає «прогресивний»?

### Відповіді

1. `1`

2. `on`

3. `["7", "7"]`

4. Під час рендеру читання `count` записалося як залежність. Запис у `count` сам ставить рендер цього компонента в чергу.

5. `1 2`

   У React перемалювався б власник стану й усе під ним.

6. `$5`

7. `5 Static`

   Без шаблону Vue бере його з самого елемента. Потрібна збірка з компілятором.

8. Той, що команда вже знає. Якщо жоден — Vue дає менше рішень на старті: маршрути, сховище, стилі офіційні й узгоджені.

9. Складність додають потроху: скрипт на сторінці → компоненти → збирач → маршрути й сховище → сервер (Nuxt). Кожен крок необов'язковий.
