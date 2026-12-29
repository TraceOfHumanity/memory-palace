# async setup: чекати, перш ніж показатися

У `<script setup>` можна написати `await` просто вгорі. Компонент тоді **асинхронний**: його показує `<Suspense>`, коли все готове. Зручно, та має ціну: без межі нічого не з'явиться, а порядок рядків раптом стає важливим.

Пов'язані нотатки: [01-setup.md](01-setup.md), [07-built-in-components.md](../07-built-in-components.md), [11-vue-ssr.md](../11-vue-ssr.md).

## 1. `await` і межа

**User.vue**

```vue
<script setup>
const { id } = defineProps(["id"]);
await sleep(20);
const user = { name: `user ${id}` };
</script>

<template>
  <b>{{ user.name }}</b>
</template>
```

**App.vue**

```vue
<template>
  <Suspense>
    <User :id="1" />
    <template #fallback>loading</template>
  </Suspense>
</template>
```

```js
await mount(App);
const first = text();
await sleep(50);
console.log(first, "→", text());
await mount(User, { id: 2 });
await sleep(50);
console.log("without Suspense:", JSON.stringify(text()));
```

```text
loading → user 1
warning: [Vue warn]: Component <User>: setup function returned a promise, but no <Suspense> boundary was found in the parent component tree. A component with async setup() must be nested in a <Suspense> in order to be rendered. 
without Suspense: ""
```

Без `<Suspense>` — попередження й порожнеча. `<Suspense>` досі позначено **експериментальним**; каркас Nuxt на ньому тримається, у власному коді будьте готові до змін.

## 2. Що можна після `await`

Збирач перетворює `await` верхнього рівня так, щоб повернути «поточний екземпляр». Тому в `<script setup>` хуки після `await` **працюють**:

**Child.vue**

```vue
<script setup>
await sleep(5);
onMounted(() => console.log("script setup: mounted"));
</script>

<template><i /></template>
```

```js
await mount({ render: () => h(Suspense, null, { default: () => h(Child) }) });
await sleep(20);
const Plain = {
  async setup() {
    await sleep(5);
    onMounted(() => console.log("plain setup: mounted"));
    return () => "";
  },
};
await mount({ render: () => h(Suspense, null, { default: () => h(Plain) }) });
await sleep(20);
```

```text
script setup: mounted
warning: [Vue warn]: onMounted is called when there is no active component instance to be associated with. Lifecycle injection APIs can only be used during execution of setup(). If you are using async setup(), make sure to register lifecycle hooks before the first await statement.
```

Не покладайтеся: винесете рядки у звичайну `async`-функцію — і магія зникне. **Правило:** спершу всі `ref`, `watch`, хуки, `provide`; потім `await`.

Composable, що сам чекає, теж мусить зареєструвати все **до** свого `await`.

## 3. Паралельно, а не ланцюгом

**Chain.vue**

```vue
<script setup>
const a = await sleep(150).then(() => "a");
const b = await sleep(150).then(() => "b");
</script>

<template>{{ a }}{{ b }}</template>
```

**Together.vue**

```vue
<script setup>
const [a, b] = await Promise.all([sleep(150).then(() => "a"), sleep(150).then(() => "b")]);
</script>

<template>{{ a }}{{ b }}</template>
```

```js
const time = async (Page) => {
  const start = performance.now();
  await mount({ render: () => h(Suspense, null, { default: () => h(Page) }) });
  while (text() !== "ab") await sleep(2);
  return performance.now() - start;
};
const chain = await time(Chain);
const together = await time(Together);
console.log("together is faster:", chain > together);
```

```text
together is faster: true
```

Такий самий водоспад — між батьком і дитиною: асинхронна дитина почне, лише коли батько дочекався. Сусіди в одній межі чекають **разом**.

## 4. Дані застигають

`setup` виконався раз. Змінився пропс — `await` не повториться:

**User.vue**

```vue
<script setup>
const { id } = defineProps(["id"]);
const name = await sleep(5).then(() => `user ${id}`);
</script>

<template>{{ id }}: {{ name }}</template>
```

```js
const id = ref(1);
const keyed = ref(false);
await mount({
  setup: () => () =>
    h(Suspense, null, { default: () => h(User, { id: id.value, key: keyed.value ? id.value : 0 }) }),
});
await sleep(20);
id.value = 2;
await sleep(20);
console.log("no key:", text());
keyed.value = true;
id.value = 3;
await sleep(30);
console.log("key:   ", text());
```

```text
no key: 2: user 1
key:    3: user 3
```

Або `:key`, або — частіше — `ref` + `watch` із `immediate`.

## 5. Помилка

`<Suspense>` не ловить помилок. Потрібна межа вище:

```js
const Bad = {
  async setup() {
    await sleep(5);
    throw new Error("no network");
  },
  render: () => "",
};
const Boundary = {
  setup(_, { slots }) {
    const error = ref(null);
    onErrorCaptured((caught) => ((error.value = caught.message), false));
    return () => (error.value ? h("p", error.value) : slots.default());
  },
};
await mount({
  render: () =>
    h(Boundary, null, () => h(Suspense, null, { default: () => h(Bad), fallback: () => "loading" })),
});
const first = text();
await sleep(20);
console.log(first, "→", text());
```

```text
loading → no network
```

## 6. Повторне очікування

Коли в межі з'являється **новий** асинхронний вміст, старий типово лишається, доки готується новий; `timeout` каже, коли показати заглушку. Події `@pending`, `@fallback`, `@resolve` повідомляють про стан.

```js
const Page = (name) => ({
  name,
  async setup() {
    await sleep(40);
    return () => name;
  },
});
const pages = { one: markRaw(Page("one")), two: markRaw(Page("two")) };
for (const timeout of [undefined, 0]) {
  const current = ref("one");
  await mount({
    setup: () => () =>
      h(Suspense, { timeout }, { default: () => h(pages[current.value]), fallback: () => "loading" }),
  });
  await sleep(80);
  current.value = "two";
  await nextTick();
  await sleep(10);
  const during = text();
  await sleep(80);
  console.log("timeout", timeout, "|", during, "→", text());
}
```

```text
timeout undefined | one → two
timeout 0 | loading → two
```

## 7. Коли це брати

| | `await` у `setup` | `ref` + завантаження |
|---|---|---|
| код компонента | прямий, без `v-if="user"` | три стани вручну |
| заглушка | у батька, одна на кількох | своя |
| зміна параметра | `:key` | `watch` |
| повтор, кеш | самі | бібліотека запитів |
| стабільність | експериментальне | звичайне |

Для застосунку — бібліотека запитів або засоби каркаса (`useFetch` у Nuxt). `await` у `setup` — для сторінок і того, без чого показувати нема чого.

## Кілька способів зрозуміти

**1. Ресторан.** Звичайний компонент садить гостя й несе страви по одній. Асинхронний тримає біля входу, доки стіл не накрито; `<Suspense>` — швейцар, що каже «зачекайте».

**2. Пауза в народженні.** `setup` — пологи. `await` їх спиняє, і компонента просто ще **немає**.

### Ключовий приклад: сторінка товару — трьома способами

**Await.vue**

```vue
<script setup>
const { id } = defineProps(["id"]);
const goods = await load(id);
</script>

<script>
export const load = async (id) => (await sleep(15), `goods ${id}`);
</script>

<template>{{ goods }}</template>
```

**Mounted.vue**

```vue
<script setup>
const { id } = defineProps(["id"]);
const goods = ref("…");
onMounted(async () => (goods.value = await sleep(15).then(() => `goods ${id}`)));
</script>

<template>{{ goods }}</template>
```

**Watched.vue**

```vue
<script setup>
const { id } = defineProps(["id"]);
const goods = ref("…");
watch(
  () => id,
  async (now, before, onCleanup) => {
    let stale = false;
    onCleanup(() => (stale = true));
    goods.value = "…";
    const next = await sleep(15).then(() => `goods ${now}`);
    if (!stale) goods.value = next;
  },
  { immediate: true },
);
</script>

<template>{{ goods }}</template>
```

```js
for (const Page of [Await, Mounted, Watched]) {
  const id = ref(1);
  await mount({
    setup: () => () => h(Suspense, null, { default: () => h(Page, { id: id.value }), fallback: () => "…" }),
  });
  await sleep(40);
  const first = text();
  id.value = 2;
  await sleep(40);
  console.log(Page.__name.padEnd(7), first, "→", text());
}
```

```text
Await   goods 1 → goods 1
Mounted goods 1 → goods 1
Watched goods 1 → goods 2
```

- **`await`** — найкоротше, але без `:key` не оновиться.
- **`onMounted`** — та сама хиба, ще й без межі.
- **`watch` з `immediate`** ✓ — перший раз і кожен наступний, без перегонів.

**Урок:** «завантажити» й «завантажувати, коли зміниться» — різні задачі. Спитайте, чи може параметр змінитися, доки компонент живе.

### Передбачте

1. `await` усередині `if` у `<script setup>`. 2. `watch` після `await` у звичайній `async setup`. 3. Дві асинхронні дитини в одній межі: 10 мс і 100 мс.

*Міркування:* 1 — компонент усе одно асинхронний. 2 — не прив'язаний до компонента: витік. 3 — заглушка 100 мс, з'являться разом.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| без `<Suspense>` | порожньо | межа |
| хуки після `await` у composable | не реєструються | до нього |
| кілька `await` поспіль | водоспад | `Promise.all` |
| очікувати оновлення за пропсом | застигле | `:key` або `watch` |
| помилка без межі | порожньо | `onErrorCaptured` |

## Шпаргалка

```text
спершу: ref, watch, on…, provide → потім await
<Suspense timeout="0"> #default #fallback   @pending @resolve
Promise.all — не ланцюг;   змінний id → :key або watch
помилки ловить onErrorCaptured, а не Suspense
```

## Задачі для закріплення

### Рівень 1

**1.** Що на екрані спершу й потім?

```js
const A = {
  async setup() {
    await sleep(10);
    return () => "ready";
  },
};
await mount({ render: () => h(Suspense, null, { default: () => h(A), fallback: () => "wait" }) });
const a = text();
await sleep(30);
console.log(a, text());
```

**2.** Двоє в одній межі.

```js
const A = (ms) => ({
  async setup() {
    await sleep(ms);
    return () => ms;
  },
});
const X = A(5),
  Y = A(400);
await mount({
  render: () => h(Suspense, null, { default: () => h("p", [h(X), h(Y)]), fallback: () => "wait" }),
});
await sleep(150);
const a = text();
await sleep(500);
console.log(a, text());
```

**3.** Кожен у своїй.

```js
const A = (ms) => ({
  async setup() {
    await sleep(ms);
    return () => ms;
  },
});
const S = (c) => h(Suspense, null, { default: () => h(c), fallback: () => "." });
const X = A(5),
  Y = A(400);
await mount({ render: () => [S(X), S(Y)] });
await sleep(150);
const a = text();
await sleep(500);
console.log(a, text());
```

### Рівень 2

**4.** Подія, коли все готове.

```js
const A = {
  async setup() {
    await sleep(5);
    return () => "";
  },
};
await mount({
  render: () =>
    h(
      Suspense,
      { onPending: () => console.log("pending"), onResolve: () => console.log("resolve") },
      { default: () => h(A) },
    ),
});
await sleep(20);
```

**5.** Composable з `await`, що не губить прибирання.

```js
let off = 0;
const useConn = async () => {
  const c = {};
  onUnmounted(() => off++);
  await sleep(5);
  c.ok = true;
  return c;
};
const A = {
  async setup() {
    const c = await useConn();
    return () => String(c.ok);
  },
};
await mount({ render: () => h(Suspense, null, { default: () => h(A) }) });
await sleep(20);
const t = text();
unmount();
console.log(t, off);
```

**6.** Асинхронний компонент із окремого файла.

```js
const Big = defineAsyncComponent({
  loader: async () => (await sleep(10), { template: "big" }),
  loadingComponent: { template: "…" },
  delay: 0,
});
await mount({ render: () => h(Big) });
const a = text();
await sleep(30);
console.log(a, text());
```

### Рівень 3

**7.** Сторінка з трьома незалежними блоками, один повільний. Скільки меж?

**8.** Чому після `await` губиться екземпляр?

### Відповіді

1. `wait ready`

2. `wait 5400`

3. `5. 5400`

4. Результат:

   ```text
   pending
   resolve
   ```

5. `true 1`

6. `… big`

   `defineAsyncComponent` ділить **код** і Suspense не потребує; `await` у `setup` чекає **дані**.

7. Одна на швидкі, окрема на повільний: він не затримає решту.

8. Він лежить у змінній модуля, доки виконується синхронна частина `setup`. Після `await` ваш код продовжується в мікрозадачі, коли Vue вже займається іншими компонентами.
