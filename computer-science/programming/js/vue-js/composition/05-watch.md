# watch: коли змінилося — зробити

`computed` дає значення. `watch` виконує **дію**: надіслати запит, зберегти, намалювати на полотні, записати в журнал. Він каже: ось **джерело**, ось **що зробити**, коли воно стане іншим.

Пов'язані нотатки: [06-watch-effect.md](06-watch-effect.md), [04-computed.md](04-computed.md), [11-next-tick.md](11-next-tick.md).

## 1. Джерело, нове, старе

```js
const count = ref(0);
watch(count, (now, before) => console.log(before, "→", now));
count.value = 1;
count.value = 2;
count.value = 3;
console.log("still quiet");
await nextTick();
```

```text
still quiet
0 → 3
```

Три зміни — **один** виклик, після синхронного коду. Проміжних значень він не бачить. І не викликається на старті.

Повернулося до початкового — виклику немає взагалі:

```js
const count = ref(0);
watch(count, () => console.log("changed"));
count.value = 1;
count.value = 0;
await nextTick();
console.log("nothing");
```

```text
nothing
```

## 2. Що можна спостерігати

| Джерело | Приклад | Коли спрацює |
|---|---|---|
| `ref`, `computed` | `watch(count, …)` | інше `.value` |
| геттер | `watch(() => props.id, …)` | інший результат |
| `reactive` | `watch(state, …)` | будь-що всередині (сам глибокий) |
| масив джерел | `watch([a, () => b.id], …)` | будь-яке з них |

```js
const state = reactive({ id: 1, user: { name: "Ann" } });
const page = ref(1);
watch([() => state.id, page], ([id, p], [oldId, oldPage]) => console.log(`${oldId}/${oldPage} → ${id}/${p}`));
state.id = 2;
page.value = 5;
await nextTick();
watch(state.id, () => {});
```

```text
1/1 → 2/5
warning: [Vue warn]: Invalid watch source:  2 A watch source can only be a getter/effect function, a ref, a reactive object, or an array of these types.
```

Останнє — найчастіша помилка: передано **число**, а не джерело. Потрібен геттер.

## 3. Глибина

`ref` з об'єктом і геттер порівнюють **посилання**. Зміна всередині — не зміна:

```js
const user = ref({ name: "Ann", address: { city: "Kyiv" } });
const log = [];
const add = (name) => () => log.push(name);
watch(user, add("plain"), { flush: "sync" });
watch(user, add("deep"), { flush: "sync", deep: true });
watch(user, add("deep: 1"), { flush: "sync", deep: 1 });
watch(() => user.value.address, add("getter"), { flush: "sync" });
watch(() => user.value.name, add("name"), { flush: "sync" });
const step = (title, act) => {
  act();
  console.log(title.padEnd(8), log.splice(0));
};
step("name", () => (user.value.name = "Bob"));
step("city", () => (user.value.address.city = "Lviv"));
step("address", () => (user.value.address = { city: "Odesa" }));
step("all", () => (user.value = { name: "Bob", address: {} }));
```

```text
name     ["deep", "deep: 1", "name"]
city     ["deep"]
address  ["deep", "deep: 1", "getter"]
all      ["plain", "deep", "deep: 1", "getter"]
```

`deep` обходить **усе дерево** після кожної зміни — на великих даних дорого. Кращі ліки: спостерігати саме те поле, що потрібне; або `deep: 1` — на один рівень.

З глибоким спостереженням «старе» й «нове» — **той самий об'єкт**: змінювали ж на місці.

```js
const user = ref({ name: "Ann" });
watch(user, (now, before) => console.log(now === before, before.name), { deep: true });
user.value.name = "Bob";
await nextTick();
watch(
  () => ({ ...user.value }),
  (now, before) => console.log(before.name, "→", now.name),
);
user.value.name = "Cid";
await nextTick();
```

```text
true Bob
true Cid
Bob → Cid
```

Потрібне порівняння — віддавайте копію.

## 4. Коли виконати: `flush`

| | Коли | Для чого |
|---|---|---|
| `"pre"` (типово) | перед оновленням екрана цього компонента | більшість |
| `"post"` | після оновлення DOM | виміряти, прокрутити, фокус |
| `"sync"` | негайно, на кожну зміну | рідко: налагодження, крихітний зв'язок |

**App.vue**

```vue
<script setup>
const n = ref(0);
const box = useTemplateRef("box");
for (const flush of ["pre", "post", "sync"])
  watch(n, (value) => console.log(flush.padEnd(4), "n =", value, "screen:", box.value.textContent), {
    flush,
  });
const twice = () => {
  n.value++;
  n.value++;
};
</script>

<template>
  <b ref="box">{{ n }}</b
  ><button @click="twice">go</button>
</template>
```

```js
await mount(App);
await click("go");
```

```text
sync n = 1 screen: 0
sync n = 2 screen: 0
pre  n = 2 screen: 0
post n = 2 screen: 2
```

## 5. Одразу й один раз

```js
const id = ref(1);
watch(id, (now, before) => console.log("immediate:", before, "→", now), { immediate: true });
watch(id, (now) => console.log("once:", now), { once: true });
id.value = 2;
await nextTick();
id.value = 3;
await nextTick();
```

```text
immediate: undefined → 1
immediate: 1 → 2
once: 2
immediate: 2 → 3
```

`immediate` — «завантажити зараз і щоразу, коли зміниться». Старе значення першого разу — `undefined`.

## 6. Прибрати за собою

Новий запит почався, старий ще летить. Відповіді можуть прийти навпаки:

```js
const load = async (id, signal) => {
  await sleep(id === 1 ? 60 : 10);
  signal?.throwIfAborted();
  return `user ${id}`;
};
const run = async (name, watcher) => {
  const id = ref(0);
  const shown = ref("");
  const stop = watch(id, watcher(shown));
  id.value = 1;
  await nextTick();
  id.value = 2;
  await sleep(100);
  console.log(name, "→", shown.value);
  stop();
};
await run("careless", (shown) => async (id) => (shown.value = await load(id)));
await run("cleanup", (shown) => async (id, before, onCleanup) => {
  const controller = new AbortController();
  onCleanup(() => controller.abort());
  try {
    shown.value = await load(id, controller.signal);
  } catch (error) {
    if (error.name !== "AbortError") throw error;
  }
});
```

```text
careless → user 1
cleanup → user 2
```

Прибирання виконується перед наступним запуском і під час зупинки. Те саме окремою функцією — `onWatcherCleanup`, зручно у вкладених помічниках, але лише **до** першого `await`.

## 7. Зупинити, призупинити

Спостерігач, створений у `setup` синхронно, зупиниться разом із компонентом. Створений у таймері чи після `await` — ні: зупиняйте самі.

```js
const n = ref(0);
const { stop, pause, resume } = watch(n, (value) => console.log("saw", value), { flush: "sync" });
n.value = 1;
pause();
n.value = 2;
n.value = 3;
resume();
n.value = 4;
stop();
n.value = 5;
```

```text
saw 1
saw 3
saw 4
```

Після `resume` пропущене надолужено одним викликом.

## 8. Коло

Спостерігач, що міняє своє джерело, викликає себе знову:

```js
const n = ref(0);
watch(n, (value) => {
  if (value < 3) n.value++;
});
n.value = 1;
await nextTick();
console.log(n.value);
const endless = ref(0);
watch(endless, () => endless.value++);
endless.value = 1;
await nextTick();
console.log("stopped by Vue at", endless.value > 50);
```

```text
3
warning: [Vue warn]: Unhandled error during execution of app errorHandler
uncaught: Uncaught Maximum recursive updates exceeded. This means you have a reactive effect that is mutating its own dependencies and thus recursively triggering itself. Possible sources include component template, render function, updated hook or watcher source function.
```

Перше збігається (наприклад, обмеження діапазону), друге Vue обриває після сотні повторів.

## Кілька способів зрозуміти

**1. Сторож біля однієї дверей.** Ви кажете, **які** двері (джерело), і що зробити. `watchEffect` — сторож, що сам обходить усі, якими ходили.

**2. Підписка на зміну ціни.** Лист приходить, коли ціна **інша**, а не щогодини.

### Ключовий приклад: пошук із затримкою — трьома способами

```js
let requests = 0;
const search = async (query) => {
  requests++;
  await sleep(5);
  return `found ${query}`;
};
const write = async (query) => {
  for (const value of ["t", "te", "tea"]) {
    query.value = value;
    await sleep(8);
  }
  await sleep(80);
};
const check = async (name, start) => {
  requests = 0;
  const query = ref("");
  const result = ref("");
  const stop = start(query, result);
  await write(query);
  console.log(name.padEnd(8), result.value, "| requests:", requests);
  stop();
};
await check("each", (query, result) => watch(query, async (value) => (result.value = await search(value))));
await check("cleanup", (query, result) =>
  watch(query, (value, before, onCleanup) => {
    const timer = setTimeout(async () => (result.value = await search(value)), 30);
    onCleanup(() => clearTimeout(timer));
  }),
);
const useDebounced = (source, ms) => {
  const late = ref(toValue(source));
  watch(source, (value, before, onCleanup) => {
    const timer = setTimeout(() => (late.value = value), ms);
    onCleanup(() => clearTimeout(timer));
  });
  return readonly(late);
};
await check("composed", (query, result) =>
  watch(useDebounced(query, 30), async (value) => (result.value = await search(value))),
);
```

```text
each     found tea | requests: 3
cleanup  found tea | requests: 1
composed found tea | requests: 1
```

- **На кожну літеру** — три запити.
- **Прибирання таймера** ✓ — один; затримка й запит сплетені.
- **Затримане джерело** ✓ — дві прості речі, кожну можна вжити окремо.

**Урок:** часто кращий спостерігач — той самий простий, але над **іншим джерелом**.

### Передбачте

1. `watch(props.id, load)`. 2. `watch(() => [a.value, b.value], …)` змінили `c`. 3. `watch(list, save)`, `list.value.push(1)`.

*Міркування:* 1 — не стежить: передано значення. 2 — мовчить: геттер читає лише `a` і `b`. Зате після зміни `a` спрацює завжди, бо масив щоразу новий. 3 — ні: без `deep` посилання те саме.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| `watch(state.id, …)` | попередження, не працює | `() => state.id` |
| `watch` для обчислення | мить неузгодженості | [`computed`](04-computed.md) |
| `deep: true` на все сховище | повільно | конкретні поля |
| DOM у звичайному `watch` | старий екран | `flush: "post"` |
| `async` без скасування | перегони | `onCleanup` |
| `watch` в обробнику чи після `await` | витік | у `setup` або зберегти `stop` |

## Шпаргалка

```text
watch(джерело, (нове, старе, onCleanup) => …, { immediate, deep, flush, once })
джерело: ref · computed · () => obj.field · reactive · [кілька]
pre — до екрана · post — після · sync — негайно
stop() · pause() · resume()
```

## Задачі для закріплення

### Рівень 1. Коли

**1.** Скільки викликів?

```js
const n = ref(0);
let w = 0;
watch(n, () => w++);
n.value++;
n.value++;
await nextTick();
n.value++;
await nextTick();
console.log(w);
```

**2.** Чи спрацює?

```js
const l = ref([1]);
let w = 0;
watch(l, () => w++);
l.value.push(2);
await nextTick();
l.value = [...l.value];
await nextTick();
console.log(w);
```

**3.** Спостерігайте довжину, а не весь масив.

```js
const l = ref([1]);
watch(
  () => l.value.length,
  (n, o) => console.log(o, n),
);
l.value.push(2);
l.value[0] = 5;
await nextTick();
```

**4.** Старе значення з `immediate`.

```js
watch(ref(5), (n, o) => console.log(n, o), { immediate: true });
```

**5.** `reactive` напряму: чи глибоко?

```js
const s = reactive({ a: { b: 1 } });
watch(s, () => console.log("yes"));
s.a.b = 2;
await nextTick();
```

### Рівень 2. Вжиток

**6.** Зберігайте налаштування в `localStorage`.

```js
const s = reactive({ theme: "dark" });
watch(s, (v) => localStorage.setItem("s", JSON.stringify(v)));
s.theme = "light";
await nextTick();
console.log(localStorage.getItem("s"));
```

**7.** Прокрутіть чат униз після нового повідомлення. Який `flush`?

```js
const m = ref(["a"]),
  box = ref();
await mount({
  setup: () => ({ m, box }),
  template: `<div ref="box" style="height:20px;overflow:auto"><p v-for="x in m">{{ x }}</p></div>`,
});
watch(
  () => m.value.length,
  () => (box.value.scrollTop = box.value.scrollHeight),
  { flush: "post" },
);
m.value.push("b", "c", "d");
await nextTick();
console.log(box.value.scrollTop + box.value.clientHeight === box.value.scrollHeight);
```

**8.** Обмежте число до 0…10.

```js
const n = ref(5);
watch(n, (v) => (n.value = Math.min(10, Math.max(0, v))), { flush: "sync" });
n.value = 50;
console.log(n.value);
```

**9.** Дочекайтеся, доки стане `true`, промісом.

```js
const until = (s) =>
  new Promise((r) => {
    const stop = watch(
      s,
      (v) => {
        if (v) {
          r();
          queueMicrotask(() => stop());
        }
      },
      { immediate: true },
    );
  });
const ok = ref(false);
setTimeout(() => (ok.value = true), 10);
await until(ok);
console.log("ready");
```

**10.** Порядок прибирання.

```js
const n = ref(1);
const stop = watch(
  n,
  (v, _, c) => {
    console.log("run", v);
    c(() => console.log("clean", v));
  },
  { immediate: true, flush: "sync" },
);
n.value = 2;
stop();
```

### Рівень 3. Міркування

**11.** Чому типово не `sync`?

**12.** У формі 40 полів, треба позначати «є незбережене». Варіант дешевший за `deep`?

**13.** `watch` міняє стан, від якого залежить інший `watch`, а той — третій. Що не так?

### Відповіді

1. `2`

2. `1`

3. `1 2`

4. `5 undefined`

5. `yes`

6. `{"theme":"light"}`

7. `true`

8. `10`

9. `ready`

10. Результат:

   ```text
   run 1
   clean 1
   run 2
   clean 2
   ```

11. Десять змін поспіль дали б десять запитів і десять перемальовувань, а посередині — неузгоджені проміжні стани.

12. Геттер, що порівнює із збереженим знімком: `computed(() => JSON.stringify(form) !== saved.value)`; або позначка в обробнику `input` на самій формі.

13. Ланцюг причин прихований. Перенесіть логіку в один обробник події або опишіть похідні значення через `computed`.
