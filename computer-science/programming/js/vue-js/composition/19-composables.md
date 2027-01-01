# Composables: власні «хуки»

Функція, що користується `ref`, `watch` чи `onMounted` і повертає щось корисне. Не нова можливість, а **домовленість**: логіку зі станом можна винести, назвати й ужити вдруге. Правил менше, ніж у React, та кілька звичок відрізняють добрий composable від ламкого.

Пов'язані нотатки: [07-to-refs.md](07-to-refs.md), [17-effect-scope.md](17-effect-scope.md), [15-provide-inject.md](15-provide-inject.md).

## 1. Винести

```js
const useMouse = () => {
  const x = ref(0);
  const y = ref(0);
  const move = (event) => {
    x.value = event.clientX;
    y.value = event.clientY;
  };
  onMounted(() => window.addEventListener("pointermove", move));
  onUnmounted(() => window.removeEventListener("pointermove", move));
  return { x, y };
};
const App = {
  setup() {
    const { x, y } = useMouse();
    const far = computed(() => x.value + y.value > 100);
    return { x, y, far };
  },
  template: `{{ x }}:{{ y }} {{ far }}`,
};
await mount(App);
window.dispatchEvent(new PointerEvent("pointermove", { clientX: 80, clientY: 40 }));
await nextTick();
console.log(text());
```

```text
80:40 true
```

Кожен виклик — **свій** стан. Ділиться логіка, а не дані.

## 2. П'ять звичок

1. **Назва `useX`**: видно, що всередині реактивність і викликати треба в `setup`.
2. **Приймати будь-що**: значення, `ref`, геттер — через [`toValue`](07-to-refs.md) усередині ефекту.
3. **Повертати об'єкт із `ref`**: розбирається без утрат.
4. **Прибирати за собою**: [`onScopeDispose`](17-effect-scope.md) — працює і в компоненті, і поза ним.
5. **Реєструвати синхронно**, до першого `await`.

```js
const useEventListener = (target, name, handler) => {
  watchEffect(
    (onCleanup) => {
      const node = toValue(target);
      if (!node) return;
      node.addEventListener(name, handler);
      onCleanup(() => node.removeEventListener(name, handler));
    },
    { flush: "post" },
  );
};
let clicks = 0;
const on = ref(true);
await mount({
  setup() {
    const box = useTemplateRef("box");
    useEventListener(box, "click", () => clicks++);
    useEventListener(window, "ping", () => (clicks += 10));
    return { on };
  },
  template: `<p v-if="on" ref="box" key="a" /><p v-else ref="box" key="b" />`,
});
$("p").click();
on.value = false;
await nextTick();
$("p").click();
window.dispatchEvent(new Event("ping"));
unmount();
window.dispatchEvent(new Event("ping"));
console.log(clicks);
```

```text
12
```

Вузол змінився — слухач перейшов на новий. Компонент зник — слухачів немає.

## 3. Складати

```js
const useStorage = (key, initial) => {
  const state = ref(JSON.parse(localStorage.getItem(key)) ?? initial);
  watch(state, (value) => localStorage.setItem(key, JSON.stringify(value)), { deep: true, flush: "sync" });
  return state;
};
const useToggle = (initial = false) => {
  const on = isRef(initial) ? initial : ref(initial);
  const toggle = (value) => (on.value = typeof value === "boolean" ? value : !on.value);
  return [on, toggle];
};
const useDark = () => {
  const [dark, toggle] = useToggle(useStorage("dark", false));
  watchEffect(() => document.documentElement.classList.toggle("dark", dark.value));
  return { dark, toggle };
};
const { dark, toggle } = useDark();
toggle();
await nextTick();
console.log(dark.value, localStorage.getItem("dark"), document.documentElement.className);
```

```text
true true dark
```

Три маленькі дають четвертий. `useToggle` приймає готовий `ref` — тому поєднався зі сховищем.

## 4. Запит

```js
const useFetch = (source, load) => {
  const data = shallowRef(null);
  const error = shallowRef(null);
  const pending = ref(false);
  const run = async (onCleanup) => {
    const input = toValue(source);
    const controller = new AbortController();
    onCleanup?.(() => controller.abort());
    pending.value = true;
    error.value = null;
    try {
      const next = await load(input, controller.signal);
      if (!controller.signal.aborted) data.value = next;
    } catch (caught) {
      if (!controller.signal.aborted) error.value = caught;
    } finally {
      if (!controller.signal.aborted) pending.value = false;
    }
  };
  watchEffect(run);
  return { data, error, pending, refresh: () => run() };
};
const load = async (id) => {
  await sleep(id === 1 ? 50 : 10);
  if (id === 3) throw new Error("not found");
  return `user ${id}`;
};
const id = ref(1);
const { data, error, pending } = useFetch(id, load);
const show = () =>
  console.log("id", id.value, "|", data.value, "|", error.value?.message, "|", pending.value);
show();
id.value = 2;
await sleep(80);
show();
id.value = 3;
await sleep(30);
show();
```

```text
id 1 | null | undefined | true
id 2 | user 2 | undefined | false
id 3 | user 2 | not found | false
```

Перегонів немає, помилка окремо, зміна `id` запускає сама. Для застосунку беріть TanStack Query: там ще кеш, повтори й спільні запити.

## 5. Спільний стан

Один рядок вирішує, чий він:

```js
const useOwn = () => {
  const n = ref(0);
  return { n, add: () => n.value++ };
};
const shared = ref(0);
const useShared = () => ({ n: shared, add: () => shared.value++ });
for (const hook of [useOwn, useShared]) {
  const a = hook();
  const b = hook();
  a.add();
  console.log(b.n.value);
}
```

```text
0
1
```

Стан угорі модуля — найпростіше сховище. Для застосунку в браузері годиться. На сервері він **спільний для всіх відвідувачів** — там [Pinia](../pinia/01-pinia-idea.md) або `provide`.

## 6. Перевірити

Без життєвого циклу — просто викликати. З ним — крихітний компонент:

```js
const withSetup = (hook) => {
  let result;
  const app = createApp({ setup: () => ((result = hook()), () => "") });
  app.mount(document.createElement("div"));
  return [result, () => app.unmount()];
};
const useOnline = () => {
  const online = ref(true);
  const set = () => (online.value = false);
  onMounted(() => window.addEventListener("offline", set));
  onUnmounted(() => window.removeEventListener("offline", set));
  return online;
};
const [online, unmountIt] = withSetup(useOnline);
window.dispatchEvent(new Event("offline"));
console.log(online.value);
unmountIt();
```

```text
false
```

## 7. Коли не треба

- **Немає реактивності** — звичайна функція, без `use`.
- **Повторюється розмітка** — компонент.
- **Один ужиток на три рядки** — лишіть на місці.
- **Уже є**: бібліотека VueUse має понад двісті, з прибиранням і типами.

А ось поділити **великий** компонент на `useCart`, `useFilters` в тому ж файлі корисно й без повторного вжитку.

## Кілька способів зрозуміти

**1. Прилад у щитку.** Ззовні — циферблати (`ref`) й кнопки (функції). Дроти всередині. Два прилади — два різні покази.

**2. Компонент без шаблону.** Стан, життєвий цикл, пропси-аргументи, а замість розмітки — `return`.

### Ключовий приклад: пошук із затримкою — трьома способами

```js
let requests = 0;
const find = async (query) => (requests++, await sleep(5), `found ${query}`);
const check = async (name, setup) => {
  requests = 0;
  await mount({ setup, template: `<input v-model="query"><p>{{ result }}</p>` });
  for (const value of ["t", "te", "tea"]) {
    await type(value);
    await sleep(5);
  }
  await sleep(80);
  console.log(name.padEnd(9), $("p").textContent, "| requests:", requests);
};
await check("inline", () => {
  const query = ref("");
  const result = ref("");
  let timer;
  watch(query, (value) => {
    clearTimeout(timer);
    timer = setTimeout(async () => (result.value = await find(value)), 30);
  });
  onUnmounted(() => clearTimeout(timer));
  return { query, result };
});
const useSearch = () => {
  const query = ref("");
  const result = ref("");
  watch(query, (value, before, onCleanup) => {
    const timer = setTimeout(async () => (result.value = await find(value)), 30);
    onCleanup(() => clearTimeout(timer));
  });
  return { query, result };
};
await check("one hook", useSearch);
const useDebounced = (source, ms) => {
  const late = ref(toValue(source));
  watch(
    () => toValue(source),
    (value, before, onCleanup) => {
      const timer = setTimeout(() => (late.value = value), ms);
      onCleanup(() => clearTimeout(timer));
    },
  );
  return late;
};
const useAsync = (source, load) => {
  const result = ref("");
  watch(source, async (value) => (result.value = await load(value)));
  return result;
};
await check("pieces", () => {
  const query = ref("");
  return { query, result: useAsync(useDebounced(query, 30), find) };
});
```

```text
inline    found tea | requests: 1
one hook  found tea | requests: 1
pieces    found tea | requests: 1
```

- **На місці** — працює, та вдруге доведеться копіювати.
- **Один composable** ✓ — сховано, але вміє лише пошук.
- **Дві цеглинки** ✓ — затримка знадобиться деінде, завантаження — теж.

**Урок:** добрий composable робить **одну** річ і приймає те, що повертає інший.

### Передбачте

1. `useMouse()` в обробнику кліку. 2. `const { x } = reactive(useMouse())`. 3. Composable повертає `x.value`.

*Міркування:* 1 — попередження, слухачів не буде. 2 — розібрали `reactive`: число, зв'язок утрачено. 3 — знімок.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| повернути `x.value` | застигле | `ref` |
| приймати лише значення | не реагує на зміни | `toValue` |
| `toValue` поза ефектом | знімок | усередині |
| без прибирання | витік | `onScopeDispose` |
| стан у модулі ненавмисно | спільний | усередині функції |
| один на все, 15 полів у відповіді | не вжити вдруге | поділити |

## Шпаргалка

```text
useX(source, options) → { state, action }
вхід: значення | ref | геттер → toValue в ефекті
вихід: об'єкт із ref
кінець: onScopeDispose
синхронно в setup, до await
```

## Задачі для закріплення

### Рівень 1

**1.** `useCounter` з межами.

```js
const useCounter = (min, max) => {
  const n = ref(min);
  return { n, add: () => (n.value = Math.min(max, n.value + 1)) };
};
const { n, add } = useCounter(0, 2);
add();
add();
add();
console.log(n.value);
```

**2.** `usePrevious`.

```js
const usePrevious = (s) => {
  const p = ref();
  watch(s, (_, o) => (p.value = o), { flush: "sync" });
  return p;
};
const n = ref(1),
  p = usePrevious(n);
n.value = 5;
n.value = 9;
console.log(p.value);
```

**3.** `useTitle`.

```js
const useTitle = (s) => watchEffect(() => (document.title = toValue(s)));
const n = ref(1);
useTitle(() => `(${n.value}) Mail`);
n.value = 3;
await nextTick();
console.log(document.title);
```

**4.** Що не так: `const useSum = (a, b) => ref(a + b)`?

### Рівень 2

**5.** `useMediaQuery`.

```js
const useMedia = (q) => {
  const m = matchMedia(q),
    ok = ref(m.matches),
    f = () => (ok.value = m.matches);
  m.addEventListener("change", f);
  onScopeDispose(() => m.removeEventListener("change", f), true);
  return readonly(ok);
};
console.log(useMedia("(min-width: 1px)").value, useMedia("print").value);
```

**6.** `useSelection` для списку.

```js
const useSelection = (items) => {
  const s = ref(new Set());
  return {
    s,
    toggle: (i) => s.value.delete(i) || s.value.add(i),
    all: computed({
      get: () => toValue(items).every((i) => s.value.has(i)),
      set: (v) => (s.value = new Set(v ? toValue(items) : [])),
    }),
  };
};
const { s, toggle, all } = useSelection(() => [1, 2]);
toggle(1);
const a = all.value;
toggle(2);
console.log(a, all.value, ((all.value = false), s.value.size));
```

**7.** `useHistory`: скасувати зміни.

```js
const useHistory = (s) => {
  const past = [];
  let skip = false;
  watch(s, (_, o) => skip || past.push(o), { flush: "sync" });
  return () => {
    if (!past.length) return;
    skip = true;
    s.value = past.pop();
    skip = false;
  };
};
const t = ref("a"),
  undo = useHistory(t);
t.value = "b";
t.value = "c";
undo();
undo();
undo();
console.log(t.value);
```

**8.** `useIntersection`: чи видно вузол.

```js
const useVisible = (el) => {
  const v = ref(false);
  watchEffect(
    (c) => {
      const n = toValue(el);
      if (!n) return;
      const o = new IntersectionObserver(([e]) => (v.value = e.isIntersecting));
      o.observe(n);
      c(() => o.disconnect());
    },
    { flush: "post" },
  );
  return v;
};
await mount({
  setup() {
    const b = useTemplateRef("b");
    return { v: useVisible(b) };
  },
  template: `<p ref="b">{{ v }}</p>`,
});
await sleep(80);
console.log(text());
```

### Рівень 3

**9.** Перекладіть із React: `useEffect(() => { const t = setInterval(tick, ms); return () => clearInterval(t); }, [ms])`.

```js
const useInterval = (f, ms) =>
  watchEffect((c) => {
    const t = setInterval(f, toValue(ms));
    c(() => clearInterval(t));
  });
let n = 0;
const ms = ref(1000);
useInterval(() => n++, ms);
ms.value = 5;
await sleep(50);
console.log(n > 2);
```

**10.** Три composables у компоненті мають поділити один `id`. Як?

**11.** Чому міксини (Vue 2) гірші?

### Відповіді

1. `2`

2. `5`

3. `(3) Mail`

4. Рахує раз і від значень. `computed(() => toValue(a) + toValue(b))`.

5. `true false`

6. `false true 0`

7. `a`

8. `true`

9. `true`

10. Компонент створює `id` і передає його кожному: `useUser(id)`, `usePosts(id)`. Не ховайте спільне в модулі.

11. Поля з'являються в `this` нізвідки, імена зіштовхуються, а аргументів не передати. У composable видно, що звідки прийшло, і можна перейменувати.
