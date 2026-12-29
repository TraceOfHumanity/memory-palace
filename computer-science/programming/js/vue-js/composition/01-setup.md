# setup: місце, де живе компонент

У React функція компонента виконується на кожен рендер, і хуки щоразу «згадують» старе. У Vue `setup` виконується **один раз** — коли компонент народжується. Він створює стан, зв'язки й обробники, а далі працює реактивність. З цієї різниці випливає майже все інше.

Пов'язані нотатки: [02-ref.md](02-ref.md), [09-lifecycle.md](09-lifecycle.md), [19-composables.md](19-composables.md).

## 1. Один раз

**Counter.vue**

```vue
<script setup>
console.log("setup");
const count = ref(0);
const label = computed(() => `${count.value} clicks`);
</script>

<template>
  <button @click="count++">{{ label }}</button>
</template>
```

```js
await mount(Counter);
await click("0 clicks");
await click("1 clicks");
console.log(text());
```

```text
setup
2 clicks
```

Кнопка оновилася двічі, а `setup` — ні разу. Тому в ньому можна просто оголосити `let timer` чи створити екземпляр класу: ніщо не створиться повторно, і жодних `useMemo`, `useCallback` не треба.

Зворотний бік: усе, що ви **прочитали** тут звичайним чином, прочитано один раз. `const double = count.value * 2` назавжди лишиться нулем.

## 2. `<script setup>`

Це скорочення, яке збирач розгортає в звичайний `setup()`:

- усе, оголошене вгорі, видно в шаблоні;
- імпортований компонент уживається без реєстрації;
- `defineProps`, `defineEmits`, `defineModel`, `defineExpose`, `defineOptions`, `defineSlots` — **не функції**, а позначки для збирача: імпортувати їх не треба;
- назовні компонент **закритий**: батько бачить лише те, що віддав `defineExpose`.

Те саме вручну:

```js
const Counter = {
  props: { start: Number },
  emits: ["done"],
  setup(props, { emit, attrs, slots, expose }) {
    const count = ref(props.start);
    const add = () => (++count.value === 3 ? emit("done") : null);
    expose({ add });
    return { count, add };
  },
  template: `<button @click="add">{{ count }}</button>`,
};
await mount(Counter, { start: 1, onDone: () => console.log("done") });
await click("1");
await click("2");
console.log(text());
```

```text
done
3
```

Другий аргумент, `context`, — усе, що не пропси. `this` у `setup` немає: екземпляр ще не готовий.

Якщо `setup` повертає **функцію**, вона стає функцією рендеру:

```js
const Counter = {
  setup() {
    const count = ref(0);
    return () => h("button", { onClick: () => count.value++ }, count.value);
  },
};
await mount(Counter);
await click("0");
console.log(html());
```

```text
<button>1</button>
```

## 3. Що таке «хук» у Vue

У Vue це слово вживають для двох речей:

- **хуки життєвого циклу** — `onMounted`, `onUnmounted`…;
- розмовно — будь-яка функція **Composition API** (`ref`, `watch`, `inject`) та ваші [composables](19-composables.md) `useSomething`.

| | React | Vue |
|---|---|---|
| коли виконується | щорендеру | один раз |
| за умовою, у циклі | ні | можна |
| залежності | список вручну | відстежуються самі |
| застаріле замикання | часта біда | майже немає |
| ціна | нові функції щоразу | `.value` |

## 4. Єдине правило: синхронно

`onMounted`, `watch`, `inject`, `provide` мають знати, **чий** це компонент. Vue тримає «поточний екземпляр» у змінній — лише доки `setup` виконується:

```js
const App = {
  async setup() {
    console.log("before:", getCurrentInstance() !== null);
    await sleep(5);
    console.log("after: ", getCurrentInstance() !== null);
    onMounted(() => console.log("never"));
    return () => "ok";
  },
};
await mount({ render: () => h(Suspense, null, { default: () => h(App) }) });
await sleep(20);
console.log(text());
```

```text
before: true
after:  false
warning: [Vue warn]: onMounted is called when there is no active component instance to be associated with. Lifecycle injection APIs can only be used during execution of setup(). If you are using async setup(), make sure to register lifecycle hooks before the first await statement.
ok
```

За умовою — будь ласка, порядок не важить:

```js
const App = {
  props: { log: Boolean },
  setup(props) {
    if (props.log) onMounted(() => console.log("mounted"));
    for (const name of ["a", "b"]) onMounted(() => console.log(name));
    return () => "";
  },
};
await mount(App, { log: true });
```

```text
mounted
a
b
```

У `<script setup>` збирач сам відновлює екземпляр після `await` верхнього рівня; у звичайній `async setup` і у функціях із таймерів — ні. Докладно — [18-async-setup.md](18-async-setup.md).

## 5. Порядок народження

**Child.vue**

```vue
<script setup>
console.log("child setup");
onMounted(() => console.log("child mounted"));
</script>

<template><i /></template>
```

**App.vue**

```vue
<script setup>
console.log("parent setup");
onMounted(() => console.log("parent mounted"));
</script>

<template><Child /></template>
```

```js
await mount(App);
```

```text
parent setup
child setup
child mounted
parent mounted
```

`setup` — згори вниз, `mounted` — знизу вгору: коли з'явився батько, діти вже на сторінці.

## 6. Де класти код

```js
import { ref } from "vue";

const cache = new Map();

export const useThing = () => {
  const own = ref(0);
  return { own };
};
```

- **Поза `setup`** (угорі модуля) — спільне для всіх екземплярів і на сервері для **всіх відвідувачів**.
- **У `setup`** — своє в кожного екземпляра.
- У `.vue` спільний код пишуть в окремому звичайному `<script>` поруч: він виконується раз на модуль.

**Item.vue**

```vue
<script>
let created = 0;
</script>

<script setup>
const id = ++created;
</script>

<template>
  <b>{{ id }} </b>
</template>
```

**App.vue**

```vue
<template><Item /><Item /><Item /></template>
```

```js
await mount(App);
console.log(text());
```

```text
123
```

## 7. Composition чи Options API

Старіший стиль — об'єкт із `data`, `methods`, `computed`, `mounted`. Обидва працюють на тій самій реактивності, і їх можна змішати. Новий код пишіть через `<script setup>`: справа лежить цілою, логіка виноситься у функції, типи виводяться. Про переклад — [14-options-api-and-vue-2.md](../14-options-api-and-vue-2.md).

## Кілька способів зрозуміти

**1. React малює кадри, Vue складає механізм.** `setup` — день складання: з'єднали шестерні й відійшли. Далі крутиться саме.

**2. Як таблиця.** Формулу в клітинку пишуть раз. Числа міняються — формула та сама.

### Ключовий приклад: годинник — трьома способами

```js
const Clock = {
  props: { speed: Number },
  setup(props) {
    const first = props.speed;
    const live = computed(() => props.speed);
    return () => `${first} ${live.value} ${props.speed}`;
  },
};
await mount(Clock, { speed: 1 });
await update({ speed: 5 });
console.log(text());
```

```text
1 5 5
```

- **Копія в `setup`** — прочитано раз; назавжди `1`.
- **`computed`** ✓ — формула, а не число.
- **Читання в рендері** ✓ — рендер виконується знову й бере свіже.

**Урок:** у `setup` не беріть **значення** — беріть **зв'язок**: `ref`, `computed`, геттер `() => props.speed`.

### Передбачте

1. `setTimeout(() => onUnmounted(clean), 0)` у `setup`. 2. `const now = Date.now()` у `setup`, екран оновився сто разів. 3. Два екземпляри й `let n = 0` у `<script setup>`.

*Міркування:* 1 — попередження: екземпляра вже немає, прибирання не буде. 2 — той самий час. 3 — у кожного свій `n`.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| `const x = props.x` | значення застигло | `() => props.x`, `computed`, `toRef` |
| `onMounted` після `await` | не спрацює | реєструвати до `await` |
| стан угорі модуля «для зручності» | спільний для всіх, витік на сервері | усередині `setup` |
| `this` у `setup` | `undefined` | змінні |
| звичайна `let`, яку показує шаблон | екран не оновиться | `ref` |

## Шпаргалка

```text
setup — один раз на екземпляр, рендер — багато
реєструвати on…, watch, inject, provide синхронно
умова й цикл — можна
копія застигає;  ref / computed / геттер — живі
```

## Задачі для закріплення

### Рівень 1. Один раз

**1.** Скільки разів виконається `setup` і скільки рендер?

```js
let s = 0,
  r = 0;
const App = {
  setup() {
    s++;
    const n = ref(0);
    return () => {
      r++;
      return h("button", { onClick: () => n.value++ }, n.value);
    };
  },
};
await mount(App);
await click("0");
await click("1");
console.log(s, r);
```

**2.** Чому на екрані `0`?

```js
const App = {
  setup() {
    let n = 0;
    return { n, add: () => n++ };
  },
  template: `<button @click="add">{{ n }}</button>`,
};
await mount(App);
await click("0");
console.log(text());
```

**3.** Два екземпляри: спільне чи своє?

```js
const shared = ref(0);
const Item = {
  setup() {
    const own = ref(0);
    return { own, shared, add: () => (own.value++, shared.value++) };
  },
  template: `<button @click="add">{{ own }}/{{ shared }}</button>`,
};
await mount({ components: { Item }, template: `<Item /><Item />` });
$("button").click();
await settle();
console.log(text());
```

**4.** Порядок для батька й двох дітей.

```js
const K = {
  props: ["n"],
  setup(p) {
    console.log("setup", p.n);
    onMounted(() => console.log("mounted", p.n));
    return () => "";
  },
};
await mount({
  setup() {
    console.log("setup P");
    onMounted(() => console.log("mounted P"));
    return () => [h(K, { n: 1 }), h(K, { n: 2 })];
  },
});
```

### Рівень 2. Межі

**5.** Викличте `onMounted` поза компонентом.

```js
onMounted(() => {});
```

**6.** Зареєструйте хук із чужої функції. Чи спрацює?

```js
const useLog = (n) => onMounted(() => console.log(n));
await mount({
  setup() {
    useLog("a");
    useLog("b");
    return () => "";
  },
});
```

**7.** Поверніть із `setup` функцію рендеру, що читає пропс.

```js
await mount({ props: ["x"], setup: (p) => () => p.x * 2 }, { x: 2 });
await update({ x: 5 });
console.log(text());
```

**8.** Відкрийте батькові лише `focus`.

```js
const Child = {
  setup(_, { expose }) {
    expose({ focus: () => "ok" });
    return { secret: 1 };
  },
  template: `<i />`,
};
const c = ref();
await mount({ setup: () => () => h(Child, { ref: c }) });
console.log(c.value.focus(), c.value.secret);
```

### Рівень 3. Міркування

**9.** Чому Vue не потребує списків залежностей?

**10.** Чому у Vue немає застарілих замикань, а в React є?

**11.** Що гіршого у «виконується один раз»?

### Відповіді

1. `1 3`

2. `0`

   Звичайна змінна не повідомляє про зміни, та ще й скопійована під час `return`.

3. `1/10/1`

4. Результат:

   ```text
   setup P
   setup 1
   setup 2
   mounted 1
   mounted 2
   mounted P
   ```

5. `warning: [Vue warn]: onMounted is called when there is no active component instance to be associated with. Lifecycle injection APIs can only be used during execution of setup(). If you are using async setup(), make sure to register lifecycle hooks before the first await statement.`

6. Результат:

   ```text
   a
   b
   ```

   Так: функцію викликано синхронно, екземпляр той самий.

7. `10`

8. `ok undefined`

9. Він бачить самі читання: коли `computed`, `watchEffect` чи рендер читає `ref`, читання записується. Список складається сам — і щоразу правильний.

10. У Vue замикання тримає **посилання** на `ref` і читає `.value` тоді, коли виконується. У React воно тримає **значення** з певного рендеру.

11. Легко нечаянно взяти копію: `props.x` у змінну, деструктуризація `reactive`. React такої помилки не знає — там усе одно прочитають знову.
