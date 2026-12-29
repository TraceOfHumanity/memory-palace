# watchEffect: зробити й слухати, що прочитано

`watch` вимагає назвати джерело. `watchEffect` просто **виконує** функцію й сам записує, що вона прочитала. Зміниться будь-що з прочитаного — виконає знову. Коротко, але менш явно.

Пов'язані нотатки: [05-watch.md](05-watch.md), [17-effect-scope.md](17-effect-scope.md), [04-reactivity.md](../04-reactivity.md).

## 1. Одразу й за потреби

```js
const id = ref(1);
const tab = ref("info");
watchEffect(() => console.log(`load ${id.value} ${tab.value}`));
id.value = 2;
tab.value = "photos";
await nextTick();
```

```text
load 1 info
load 2 photos
```

Перший раз — негайно (інакше не було б чого слухати), далі — групами, перед оновленням екрана.

| | `watch` | `watchEffect` |
|---|---|---|
| джерело | явне | усе прочитане |
| перший запуск | ні (або `immediate`) | так |
| старе значення | є | немає |
| `deep` | так | читає лише те, що читає |
| коли брати | дія залежить від **одного**, а читає багато | читає рівно те, від чого залежить |

## 2. Залежності — з останнього запуску

```js
const on = ref(false);
const text = ref("a");
let runs = 0;
watchEffect(() => (on.value && text.value, runs++), { flush: "sync" });
text.value = "b";
console.log("off, text changed:", runs);
on.value = true;
text.value = "c";
console.log("on, text changed:", runs);
```

```text
off, text changed: 1
on, text changed: 3
```

Не дійшло до читання — не залежність. Зазвичай це саме те, що треба. Пастка — ранній вихід:

```js
const el = { ready: false };
const size = ref(1);
let runs = 0;
watchEffect(
  () => {
    runs++;
    if (!el.ready) return;
    size.value;
  },
  { flush: "sync" },
);
el.ready = true;
size.value = 2;
size.value = 3;
console.log(runs);
```

```text
1
```

Нереактивна умова закрила дорогу — і ефект не прокинеться ніколи. Умова теж має бути реактивною, або читайте залежності вгорі.

## 3. Після `await` — глухо

```js
const a = ref(1);
const b = ref(1);
let runs = 0;
watchEffect(async () => {
  runs++;
  a.value;
  await null;
  b.value;
});
await nextTick();
b.value = 2;
await nextTick();
console.log("b changed:", runs);
a.value = 2;
await nextTick();
console.log("a changed:", runs);
```

```text
b changed: 1
a changed: 2
```

Vue слухає, лише доки функція виконується **синхронно**. Прочитайте все потрібне до першого `await`.

## 4. Прибирання

```js
const room = ref("tea");
const connect = (name) => (console.log("+", name), () => console.log("-", name));
const { stop } = watchEffect((onCleanup) => onCleanup(connect(room.value)));
room.value = "mug";
await nextTick();
stop();
```

```text
+ tea
- tea
+ mug
- mug
```

Це `useEffect` зі світу React, але без списку залежностей. `onWatcherCleanup` дає те саме з глибини чужих функцій:

```js
const useSignal = () => {
  const controller = new AbortController();
  onWatcherCleanup(() => controller.abort());
  return controller.signal;
};
const id = ref(1);
const signals = [];
watchEffect(() => {
  id.value;
  signals.push(useSignal());
});
id.value = 2;
await nextTick();
console.log(signals.map((signal) => signal.aborted));
```

```text
[true, false]
```

## 5. DOM: `watchPostEffect`

Перший запуск — у `setup`, вузлів ще немає:

**App.vue**

```vue
<script setup>
const items = ref(["a"]);
const list = useTemplateRef("list");
watchEffect(() => console.log("pre: ", items.value.length, list.value?.children.length));
watchPostEffect(() => console.log("post:", items.value.length, list.value?.children.length));
</script>

<template>
  <ul ref="list">
    <li v-for="item in items" :key="item">{{ item }}</li>
  </ul>
  <button @click="items.push('b')">add</button>
</template>
```

```js
await mount(App);
console.log("---");
await click("add");
```

```text
pre:  1 undefined
post: 1 1
pre:  1 1
---
pre:  2 1
post: 2 2
```

`pre` спершу не має вузла, потім виконується ще раз, бо `list` з'явився. `post` бачить готовий екран. `watchSyncEffect` — негайно, на кожну зміну.

## 6. Не читати зайвого

Ефект, що **читає й пише** те саме, — підозрілий:

```js
const items = ref([1, 2]);
const history = ref([]);
let runs = 0;
const effect = watchEffect(
  () => {
    if (++runs > 5) return effect?.stop();
    history.value = [...history.value, items.value.length];
  },
  { flush: "pre" },
);
await nextTick();
console.log("runs:", runs);
```

```text
runs: 1
```

Vue не дає ефектові викликати себе самого під час виконання, тож тут обійшлося. Але два такі ефекти штовхатимуть один одного. Для запису за подією одного джерела беріть `watch`: усередині його функції читання **не** стають залежностями.

```js
const items = ref([1]);
const user = ref("Ann");
let withWatch = 0;
let withEffect = 0;
const save = () => `${user.value}:${items.value.length}`;
watch(
  () => items.value.length,
  () => (save(), withWatch++),
  { flush: "sync" },
);
watchEffect(() => (save(), withEffect++), { flush: "sync" });
user.value = "Bob";
console.log(withWatch, withEffect);
```

```text
0 2
```

Користувач змінився — зберігати кошик не треба. `watch` це знає, `watchEffect` — ні.

## Кілька способів зрозуміти

**1. Датчик руху й дверний дзвінок.** `watch` — дзвінок на певних дверях. `watchEffect` — датчик, що пам'ятає, де ви щойно проходили.

**2. Рендер — теж ефект.** Шаблон читає стан і перемальовується, коли той змінюється. `watchEffect` дає вам цей самий механізм для власної дії.

### Ключовий приклад: заголовок сторінки — трьома способами

```js
const check = async (name, start) => {
  document.title = "";
  const unread = ref(2);
  const user = ref("Ann");
  const stop = start(unread, user);
  const first = document.title;
  user.value = "Bob";
  await nextTick();
  console.log(name.padEnd(12), JSON.stringify(first), "→", JSON.stringify(document.title));
  stop();
};
const title = (unread, user) => `(${unread.value}) ${user.value}`;
await check("watch", (unread, user) => watch(unread, () => (document.title = title(unread, user))));
await check("watch, all", (unread, user) =>
  watch([unread, user], () => (document.title = title(unread, user)), { immediate: true }),
);
await check("watchEffect", (unread, user) => watchEffect(() => (document.title = title(unread, user))));
```

```text
watch        "" → ""
watch, all   "(2) Ann" → "(2) Bob"
watchEffect  "(2) Ann" → "(2) Bob"
```

- **Одне джерело** — забули `user` і `immediate`.
- **Усі джерела** ✓ — правильно, але список треба тримати в голові.
- **`watchEffect`** ✓ — залежності не розійдуться з кодом ніколи.

**Урок:** залежить від **усього, що читає**, — `watchEffect`. Від **частини** — `watch`.

### Передбачте

1. `watchEffect(() => console.log("hi"))`. 2. `watchEffect(() => console.log(state))`, далі `state.a = 2`. 3. `watchEffect(() => setTimeout(() => n.value, 0))`.

*Міркування:* 1 — раз і назавжди. 2 — передано лише посилання: ефект зазвичай не читає властивостей, тож не прокинеться. 3 — читання сталося пізніше: не залежність.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| читання після `await` | не залежність | прочитати до |
| ранній вихід через нереактивне | засинає назавжди | реактивна умова |
| функція читає зайве | зайві запуски | `watch` |
| DOM без `post` | `null` або старе | `watchPostEffect` |
| обчислення через ефект | мить неузгодженості | `computed` |

## Шпаргалка

```text
watchEffect((onCleanup) => { читаю → роблю })
слухає лише синхронно прочитане останнього разу
watchPostEffect — після DOM · watchSyncEffect — негайно
залежить від усього — effect · від частини — watch
```

## Задачі для закріплення

### Рівень 1

**1.** Скільки запусків?

```js
const a = ref(1),
  b = ref(1);
let r = 0;
watchEffect(() => (a.value + b.value, r++));
a.value++;
b.value++;
await nextTick();
console.log(r);
```

**2.** Що надрукує?

```js
const n = ref(1);
watchEffect(() => console.log(n.value > 5));
n.value = 2;
await nextTick();
n.value = 9;
await nextTick();
```

**3.** Застосуйте тему до `<html>`.

```js
const t = ref("dark");
watchEffect(() => (document.documentElement.dataset.theme = t.value));
t.value = "light";
await nextTick();
console.log(document.documentElement.dataset.theme);
```

**4.** Чи стежить за елементами масиву?

```js
const l = ref([1, 2]);
let r = 0;
watchEffect(() => (l.value.forEach((x) => x), r++), { flush: "sync" });
l.value[1] = 5;
console.log(r);
```

### Рівень 2

**5.** Таймер, що перезапускається зі зміною швидкості.

```js
const ms = ref(5),
  n = ref(0);
const { stop } = watchEffect((c) => {
  const t = setInterval(() => n.value++, ms.value);
  c(() => clearInterval(t));
});
await sleep(60);
ms.value = 1000;
await nextTick();
const x = n.value;
await sleep(40);
console.log(x > 3, n.value === x);
stop();
```

**6.** Прочитайте `b`, не залежачи від нього.

```js
const a = ref(1),
  b = ref(1),
  log = [];
watch(a, () => log.push(a.value + b.value), { immediate: true, flush: "sync" });
b.value = 10;
a.value = 2;
console.log(log);
```

**7.** Завантаження зі скасуванням.

```js
const id = ref(1),
  out = ref();
watchEffect(async (c) => {
  const x = id.value;
  let off = false;
  c(() => (off = true));
  await sleep(x === 1 ? 30 : 5);
  if (!off) out.value = x;
});
await sleep(5);
id.value = 2;
await sleep(50);
console.log(out.value);
```

**8.** Зупиніть себе після третьої зміни.

```js
const n = ref(0);
const h2 = watchEffect(
  () => {
    if (n.value === 3) queueMicrotask(() => h2.stop());
    console.log(n.value);
  },
  { flush: "sync" },
);
for (let i = 0; i < 2; i++) n.value++;
n.value++;
await null;
n.value++;
```

### Рівень 3

**9.** Чому `watchEffect` виконується негайно, а `watch` — ні?

**10.** Команда замінила всі `watch` на `watchEffect` «бо коротше». Ризики?

**11.** Ефект слухає `store.items`, а користується лише довжиною. Покращте.

### Відповіді

1. `2`

2. Результат:

   ```text
   false
   false
   true
   ```

   Ефект виконується від зміни `n`, хоч відповідь та сама. З `computed` усередині другого разу не було б.

3. `light`

4. `2`

5. `true true`

6. `[2, 12]`

   У `watchEffect` «тихого» читання немає. Для цього й існує `watch`: слухає джерело, а функція читає що завгодно.

7. `2`

8. Результат:

   ```text
   0
   1
   2
   3
   ```

9. Перший дізнається залежності лише виконавшись. Другий бере їх із джерела, а дію лишає на справжню зміну.

10. Помічник усередині почав читати ще одне поле — і запит іде частіше. Зникло старе значення. Залежності не видно під час рев'ю.

11. Винесіть `computed(() => store.items.length)` і читайте його: ефект прокидатиметься лише зі зміною числа.
