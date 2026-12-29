# Options API і Vue 2: читати старий код

До 2020 року компонент Vue був об'єктом із розділами: `data`, `methods`, `computed`, `watch`, `mounted`. Так і досі написано безліч проєктів, а сам стиль у Vue 3 **не застарів**. Треба вміти його читати, перекладати й знати, де він кусає.

Пов'язані нотатки: [01-setup.md](composition/01-setup.md), [19-composables.md](composition/19-composables.md), [this.md](../common/this.md).

## 1. Той самий компонент двічі

```js
const Old = {
  props: { step: { type: Number, default: 1 } },
  emits: ["done"],
  data() {
    return { n: 0 };
  },
  computed: {
    double() {
      return this.n * 2;
    },
  },
  watch: {
    n(now, before) {
      console.log("watch", before, "→", now);
    },
  },
  mounted() {
    console.log("mounted", this.$el.localName);
  },
  methods: {
    add() {
      this.n += this.step;
      if (this.n > 3) this.$emit("done", this.n);
    },
  },
  template: `<button @click="add">{{ double }}</button>`,
};
await mount(Old, { step: 2, onDone: (n) => console.log("done", n) });
await click("0");
await click("4");
console.log(text());
```

```text
mounted button
watch 0 → 2
done 4
watch 2 → 4
8
```

| Options | Composition |
|---|---|
| `data()` | `ref`, `reactive` |
| `computed: { x() {} }` | `computed(() => …)` |
| `methods` | функції |
| `watch: { x() {} }` | `watch(x, …)` |
| `mounted()` | `onMounted` |
| `created()` | просто код у `setup` |
| `this.$emit` | `emit` |
| `this.$refs.x` | `useTemplateRef("x")` |
| `this.$nextTick` | `nextTick` |
| `provide`, `inject` | однойменні функції |
| `mixins` | composables |
| `name`, `inheritAttrs` | `defineOptions` |

## 2. `this`

Усе лежить на одному об'єкті, тому **звичайні методи, не стрілки**:

```js
const App = {
  data: () => ({ n: 1 }),
  methods: {
    good() {
      return this.n;
    },
    bad: () => typeof this,
    later() {
      return [1].map(() => this.n)[0];
    },
  },
  template: `{{ good() }} {{ bad() }} {{ later() }}`,
};
await mount(App);
console.log(text());
```

```text
1 undefined 1
```

Стрілка **всередині** методу — гаразд, **замість** методу — ні. `const { add } = this` теж працює: методи Vue прив'язує сам.

`data` — функція, що повертає **новий** об'єкт: інакше всі екземпляри ділили б один.

## 3. Чому придумали інше

Одна справа — у п'яти розділах. Дві справи — перемішані. Поділити між компонентами можна було лише **міксином**:

```js
const mouse = { data: () => ({ x: 1, loading: "mouse" }) };
const fetching = {
  data: () => ({ data: "goods", loading: "fetch" }),
  created: () => console.log("hidden work"),
};
await mount({ mixins: [mouse, fetching], template: `{{ x }} {{ data }} {{ loading }}` });
console.log(text());
```

```text
hidden work
1 goods fetch
```

Звідки `x`? Чий `loading`? Останній тихо переміг. Composable каже обидва: `const { loading: mouseLoading } = useMouse()`.

Ще дві причини: типи (`this`, складений з розділів, виводити важко) і менша збірка.

## 4. Обидва разом

```js
const App = {
  setup() {
    const n = ref(1);
    return { n };
  },
  data: () => ({ m: 10 }),
  computed: {
    sum() {
      return this.n + this.m;
    },
  },
  template: `<button @click="n++">{{ sum }}</button>`,
};
await mount(App);
await click("11");
console.log(text());
```

```text
12
```

`this` бачить те, що повернув `setup`; навпаки — ні: `setup` виконується першим. Так можна переводити **потроху**: нова справа — composable, решта чекає.

## 5. Vue 2: чого вже немає

| Vue 2 | Vue 3 |
|---|---|
| `new Vue({ el, render })` | `createApp(App).mount(el)` |
| `Vue.component`, `Vue.use` — глобально | `app.component`, `app.use` |
| `Vue.set(obj, "k", v)`, `Vue.delete` | просто присвоїти: `Proxy` бачить |
| `arr[i] = x` не помічало | помічає |
| фільтри `{{ x \| money }}` | функція, `computed` |
| `beforeDestroy`, `destroyed` | `beforeUnmount`, `unmounted` |
| `v-model`: `value` + `input` | `modelValue` + `update:modelValue` |
| `:x.sync` | `v-model:x` |
| `$on`, `$off` — «шина подій» | `mitt`, сховище |
| `$listeners` | у складі `$attrs` |
| один кореневий вузол | скільки завгодно |
| `v-if` + `v-for`: `v-for` головніший | `v-if` головніший |
| `slot="x" slot-scope="p"` | `#x="p"` |
| Vuex | Pinia |
| Vue CLI (webpack) | Vite |

Найнебезпечніше — те, що **не падає**, а поводиться інакше: порядок `v-if`/`v-for`, `attrs` із класами, `watch` масиву:

```js
const App = {
  data: () => ({ list: [1] }),
  watch: {
    list: () => console.log("replaced"),
  },
  methods: {
    push() {
      this.list.push(2);
    },
    replace() {
      this.list = [5];
    },
  },
  template: `<button @click="push">push</button><button @click="replace">replace</button>`,
};
await mount(App);
await click("push");
await click("replace");
```

```text
replaced
```

У Vue 2 спрацювало б і на `push`; у Vue 3 — лише з `deep: true`.

## 6. Перехід із 2 на 3

1. Оновити до **2.7**: там уже є `setup` і composables.
2. Замінити те, чого немає в 3: фільтри, шину подій, `.sync`; прибрати попередження.
3. Перевірити **бібліотеки** — зазвичай саме вони найдовша частина.
4. Збірка сумісності `@vue/compat`: Vue 3, що поводиться як 2 і попереджає про кожну відмінність.
5. Vite, Pinia, Vue Router — окремими кроками.
6. `<script setup>` — **потім** і потроху: для переходу він не потрібен.

Без тестів на головні сценарії — не починати.

## 7. Чи перекладати Options на Composition

Не заради моди. Варто, коли компонент великий і справи переплетені, коли логіку треба поділити, коли потрібні типи. Маленькому й робочому — ні.

Порядок: пропси й події → `data` у `ref` → `computed` → методи → `watch` → життєвий цикл → прибрати `this`. Потім — розкласти **за справами**.

## Кілька способів зрозуміти

**1. Шафа і валізи.** Options — шафа: сорочки до сорочок. Composition — валізи: у кожній усе для однієї подорожі.

**2. Формуляр і чистий аркуш.** Формуляр підкаже новачкові, що куди. Аркуш не обмежує, але порядок наводите самі.

### Ключовий приклад: таймер — трьома способами

```js
const live = new Set();
const start = (work) => {
  const timer = setInterval(work, 5);
  live.add(timer);
  return timer;
};
const stop = (timer) => (live.delete(timer), clearInterval(timer));
const Options = {
  data: () => ({ ticks: 0 }),
  created() {
    this.timer = start(() => this.ticks++);
  },
  unmounted() {
    stop(this.timer);
  },
  template: `{{ ticks > 2 }}`,
};
const timerMixin = () => ({
  data: () => ({ ticks: 0 }),
  created() {
    this.timer = start(() => this.ticks++);
  },
  unmounted() {
    stop(this.timer);
  },
});
const useTicks = () => {
  const ticks = ref(0);
  const timer = start(() => ticks.value++);
  onScopeDispose(() => stop(timer));
  return ticks;
};
const check = async (name, component) => {
  await mount(component);
  await sleep(50);
  const seen = text();
  const during = live.size;
  unmount();
  console.log(name.padEnd(10), seen, "| timers:", during, "→", live.size);
  live.forEach(stop);
};
await check("options", Options);
await check("two mixins", { mixins: [timerMixin(), timerMixin()], template: `{{ ticks > 2 }}` });
await check("composable", {
  setup: () => ({ a: useTicks(), b: useTicks() }),
  template: `{{ a > 2 && b > 2 }}`,
});
```

```text
options    true | timers: 1 → 0
two mixins true | timers: 2 → 1
composable true | timers: 2 → 0
```

- **Options** ✓ — добре для одного.
- **Два міксини** — обидва пишуть у `this.timer`: перший таймер загублено, і він не зупиниться ніколи.
- **Composable** ✓ — два таймери, дві назви, обидва прибрано.

**Урок:** спільний об'єкт `this` — це глобальна змінна компонента. Composables повертають логіці **межі**.

### Передбачте

1. `data: { n: 0 }` без функції. 2. `this.timer = …` у `created`: чи реактивне? 3. `this.missing = 5`, потім у шаблоні `{{ missing }}`.

*Міркування:* 1 — попередження: у Vue 3 має бути функція. 2 — ні, просто поле екземпляра; і це саме те, що треба. 3 — не оновлюється: оголосіть у `data`.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| стрілка замість методу | `this` не той | звичайний метод |
| дія в `computed` | непередбачувано | `watch`, метод |
| нові міксини | конфлікти | composables |
| `Vue.set` у Vue 3 | немає такого | присвоєння |
| переклад усього одразу | нові помилки | потроху, під тестами |

## Шпаргалка

```text
data → ref · methods → функції · created → setup · mounted → onMounted
this — лише у звичайних методах
обидва стилі можна в одному компоненті: this бачить setup, setup не бачить this
Vue 2 → 2.7 → @vue/compat → 3 → (потім) script setup
```

## Задачі для закріплення

### Рівень 1

**1.** Перекладіть.

```js
const Old = {
  data: () => ({ q: "" }),
  computed: {
    up() {
      return this.q.toUpperCase();
    },
  },
  template: `<input v-model="q">{{ up }}`,
};
const New = {
  setup() {
    const q = ref("");
    return { q, up: computed(() => q.value.toUpperCase()) };
  },
  template: `<input v-model="q">{{ up }}`,
};
for (const C of [Old, New]) {
  await mount(C);
  await type("tea");
  console.log(text());
}
```

**2.** Порядок: `created`, `setup`, `mounted`.

```js
await mount({
  setup() {
    console.log("setup");
  },
  created() {
    console.log("created");
  },
  mounted() {
    console.log("mounted");
  },
  template: `<i />`,
});
```

**3.** `watch` з негайним запуском і глибиною.

```js
await mount({
  data: () => ({ u: { n: 1 } }),
  watch: {
    u: {
      handler(v) {
        console.log(v.n);
      },
      deep: true,
      immediate: true,
    },
  },
  template: `<button @click="u.n++">x</button>`,
});
await click("x");
```

**4.** Чому `created` не потрібен у Composition API?

### Рівень 2

**5.** Перекладіть міксин на composable.

```js
const useToggle = (v = false) => {
  const on = ref(v);
  return { on, toggle: () => (on.value = !on.value) };
};
await mount({
  setup() {
    const a = useToggle(),
      b = useToggle(true);
    return { a: a.on, t: a.toggle, b: b.on };
  },
  template: `<button @click="t">{{ a }} {{ b }}</button>`,
});
await click("false true");
console.log(text());
```

**6.** Вживіть composable у компоненті на Options API.

```js
const useN = () => {
  const n = ref(5);
  return { n };
};
await mount({
  setup: () => useN(),
  methods: {
    add() {
      this.n++;
    },
  },
  template: `<button @click="add">{{ n }}</button>`,
});
await click("5");
console.log(text());
```

**7.** Замініть фільтр `{{ price | money }}`.

```js
await mount({
  setup: () => ({
    money: (n) => new Intl.NumberFormat("en", { style: "currency", currency: "USD" }).format(n),
  }),
  template: `{{ money(1234.5) }}`,
});
console.log(text());
```

### Рівень 3

**8.** Команда звикла до Options API. Чи змушувати переходити?

**9.** Проєкт на Vue 2 без оновлень. Чим це загрожує?

### Відповіді

1. Результат:

   ```text
   TEA
   TEA
   ```

2. Результат:

   ```text
   setup
   created
   mounted
   ```

3. Результат:

   ```text
   1
   2
   ```

4. `setup` виконується в ту саму мить. Код просто пишуть у ньому.

5. `true true`

6. `6`

7. `$1,234.50`

8. Ні. Він підтримується. Домовтеся: нові спільні частини — composables, нові компоненти — одним стилем, а старі — коли їх і так переписують.

9. Виправлень безпеки немає, нові бібліотеки його не підтримують, знайти людей важче. Перехід варто планувати, поки він ще плановий.
