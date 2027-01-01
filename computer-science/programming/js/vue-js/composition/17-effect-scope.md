# effectScope: зупинити все разом

Спостерігачі й `computed` компонента зникають разом із ним. А якщо реактивний код живе **поза** компонентом — у сховищі, у спільному composable, у бібліотеці? Там прибрати нікому. `effectScope` збирає все створене в коробку, яку можна закрити одним рухом.

Пов'язані нотатки: [06-watch-effect.md](06-watch-effect.md), [19-composables.md](19-composables.md), [04-setup-stores.md](../pinia/04-setup-stores.md).

## 1. Коробка

```js
const n = ref(1);
const log = [];
const scope = effectScope();
const double = scope.run(() => {
  const result = computed(() => n.value * 2);
  watch(result, (value) => log.push(`watch ${value}`), { flush: "sync" });
  watchEffect(() => log.push(`effect ${n.value}`), { flush: "sync" });
  onScopeDispose(() => log.push("disposed"));
  return result;
});
n.value = 2;
scope.stop();
n.value = 3;
console.log(log, scope.active);
```

```text
["effect 1", "watch 4", "effect 2", "disposed"] false
```

`run` повертає те, що повернула функція. Після `stop` тиша. `pause()` і `resume()` — тимчасово.

## 2. Компонент — теж коробка

Під час `setup` поточна область — область компонента. Тому все прибирається саме, а створене **пізніше** — ні:

```js
const n = ref(0);
const seen = [];
await mount({
  setup() {
    watch(n, () => seen.push("in setup"), { flush: "sync" });
    onMounted(() => setTimeout(() => watch(n, () => seen.push("in timer"), { flush: "sync" }), 0));
    return () => "";
  },
});
await sleep(5);
unmount();
n.value++;
console.log(seen);
```

```text
["in timer"]
```

Спостерігач із таймера пережив компонент — витік. Ліки: створювати в `setup`, зберегти `stop`, або взяти область і запустити в ній:

```js
const n = ref(0);
const seen = [];
await mount({
  setup() {
    const scope = getCurrentScope();
    setTimeout(() => scope.run(() => watch(n, () => seen.push("late"), { flush: "sync" })), 0);
    return () => "";
  },
});
await sleep(5);
n.value++;
unmount();
n.value++;
console.log(seen);
```

```text
["late"]
```

## 3. `onScopeDispose` замість `onUnmounted`

`onUnmounted` вимагає компонента. `onScopeDispose` працює в **будь-якій** області — у компоненті, у сховищі, в тесті. Для composable це кращий вибір:

```js
const useNow = (ms) => {
  const ticks = ref(0);
  const timer = setInterval(() => ticks.value++, ms);
  onScopeDispose(() => (clearInterval(timer), console.log("timer cleared")));
  return ticks;
};
await mount({ setup: () => (useNow(1000), () => "") });
unmount();
const scope = effectScope();
scope.run(() => useNow(1000));
scope.stop();
```

```text
timer cleared
timer cleared
```

Поза областю він попереджає; `getCurrentScope() && onScopeDispose(…)` або другий аргумент `true` — щоб мовчав.

## 4. Вкладені й відокремлені

```js
const log = [];
const outer = effectScope();
let detached;
outer.run(() => {
  effectScope().run(() => onScopeDispose(() => log.push("child")));
  detached = effectScope(true);
  detached.run(() => onScopeDispose(() => log.push("detached")));
  onScopeDispose(() => log.push("outer"));
});
outer.stop();
log.push("---");
detached.stop();
console.log(log);
```

```text
["outer", "child", "---", "detached"]
```

Звичайна дитина зупиняється з батьком. `effectScope(true)` — **відокремлена**: живе, доки не зупините самі. На ній тримається Pinia: сховище створив один компонент, а живе воно весь час.

## 5. Спільний composable

Десять компонентів слухають мишу. Десять слухачів чи один?

```js
let listeners = 0;
const useMouse = () => {
  const x = ref(0);
  const move = (event) => (x.value = event.clientX);
  window.addEventListener("pointermove", move);
  listeners++;
  onScopeDispose(() => {
    window.removeEventListener("pointermove", move);
    listeners--;
  });
  return x;
};
const shared = (make) => {
  let users = 0;
  let scope;
  let state;
  return () => {
    if (users++ === 0) {
      scope = effectScope(true);
      state = scope.run(make);
    }
    onScopeDispose(() => {
      if (--users === 0) scope.stop();
    });
    return state;
  };
};
const useSharedMouse = shared(useMouse);
const Reader = { setup: () => ({ x: useSharedMouse() }), template: `<i>{{ x }} </i>` };
const count = ref(3);
await mount({ setup: () => () => Array.from({ length: count.value }, (_, i) => h(Reader, { key: i })) });
window.dispatchEvent(new PointerEvent("pointermove", { clientX: 7 }));
await nextTick();
console.log(text(), "| listeners:", listeners);
count.value = 1;
await nextTick();
console.log("one reader left:", listeners);
count.value = 0;
await nextTick();
console.log("nobody:", listeners);
```

```text
777 | listeners: 1
one reader left: 1
nobody: 0
```

Перший створює, останній вимикає світло. Область відокремлена, бо інакше зникла б разом із **першим** компонентом, хоч решта ще слухає.

## 6. У тестах

Composable без компонента:

```js
const useCounter = () => {
  const n = ref(0);
  const big = computed(() => n.value > 2);
  return { n, big };
};
const scope = effectScope();
const { n, big } = scope.run(useCounter);
n.value = 5;
console.log(big.value);
scope.stop();
```

```text
true
```

`onMounted` тут не спрацює: для нього потрібен справжній компонент.

## Кілька способів зрозуміти

**1. Подовжувач із вимикачем.** Увімкнули в нього лампу, радіо, чайник. Вимикач один.

**2. Орендований офіс.** Компонент — кімната: виїхали, і меблі вивезли. Відокремлена область — власний склад: закриваєте самі.

### Ключовий приклад: модуль на сторінці без Vue — трьома способами

Віджет стежить за станом, його вмикають і вимикають.

```js
let calls = 0;
const parts = (state) => {
  watch(state, () => calls++, { flush: "sync" });
  watchEffect(() => (state.value, calls++), { flush: "sync" });
};
const check = (name, start) => {
  const state = ref(0);
  const stop = start(state);
  stop();
  calls = 0;
  state.value++;
  console.log(name.padEnd(8), "calls after stop:", calls);
};
check("nothing", (state) => {
  parts(state);
  return () => {};
});
check("by hand", (state) => {
  const stops = [
    watch(state, () => calls++, { flush: "sync" }),
    watchEffect(() => (state.value, calls++), { flush: "sync" }),
  ];
  return () => stops.forEach((stop) => stop());
});
check("scope", (state) => {
  const scope = effectScope();
  scope.run(() => parts(state));
  return () => scope.stop();
});
```

```text
nothing  calls after stop: 2
by hand  calls after stop: 0
scope    calls after stop: 0
```

- **Нічого** — слухає вічно.
- **Вручну** ✓ — свої зупинено, та кожен новий треба дописати до списку, а чужий composable своїх `stop` не віддасть.
- **Область** ✓ — зловить усе, хоч би що створили всередині.

**Урок:** хто **створив**, той і відповідає за кінець. Область робить цю відповідальність видимою.

### Передбачте

1. `scope.run()` після `stop()`. 2. `computed` із зупиненої області, прочитаний після зміни. 3. `onScopeDispose` у звичайній функції з кліку.

*Міркування:* 1 — попередження, не виконається. 2 — `computed` і далі рахує на запит: він лінивий і нічого не слухає. 3 — попередження: активної області немає.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| `watch` у модулі без області | вічний | `effectScope`, `stop` |
| спільний стан у невідокремленій області | зник із першим компонентом | `effectScope(true)` |
| `onUnmounted` у composable для сховища | попередження | `onScopeDispose` |
| область «про всяк випадок» у компоненті | зайве | `setup` уже має свою |

## Шпаргалка

```text
const scope = effectScope()       effectScope(true) — відокремлена
scope.run(() => …)  scope.stop()  scope.pause() / resume()
getCurrentScope()   onScopeDispose(clean)
```

## Задачі для закріплення

### Рівень 1

**1.** Що надрукує?

```js
const s = effectScope();
console.log(
  s.run(() => 5),
  s.active,
);
s.stop();
console.log(s.active);
```

**2.** Пауза.

```js
const n = ref(0),
  l = [],
  s = effectScope();
s.run(() => watchEffect(() => l.push(n.value), { flush: "sync" }));
s.pause();
n.value = 1;
n.value = 2;
s.resume();
console.log(l);
```

**3.** Порядок прибирання.

```js
const s = effectScope();
s.run(() => {
  onScopeDispose(() => console.log(1));
  onScopeDispose(() => console.log(2));
});
s.stop();
```

**4.** Чи є область в обробнику кліку?

```js
await mount({
  setup: () => ({ f: () => console.log(getCurrentScope() === undefined) }),
  template: `<button @click="f">x</button>`,
});
await click("x");
```

### Рівень 2

**5.** `useInterval`, придатний і поза компонентом.

```js
const useInterval = (f, ms) => {
  const t = setInterval(f, ms);
  onScopeDispose(() => clearInterval(t), true);
};
let n = 0;
const s = effectScope();
s.run(() => useInterval(() => n++, 5));
await sleep(30);
s.stop();
const a = n;
await sleep(30);
console.log(a > 0, n === a);
```

**6.** Найменше сховище у стилі Pinia.

```js
const store = (f) => {
  let s;
  return () => (s ??= effectScope(true).run(f));
};
const useCart = store(() => {
  const n = ref(0);
  return { n, add: () => n.value++ };
});
useCart().add();
useCart().add();
console.log(useCart().n.value);
```

**7.** Перезапустіть усе за зміни ключа.

```js
const id = ref(1),
  l = [];
watch(
  id,
  (v, _, clean) => {
    const s = effectScope(true);
    s.run(() => {
      l.push(`+${v}`);
      onScopeDispose(() => l.push(`-${v}`));
    });
    clean(() => s.stop());
  },
  { immediate: true, flush: "sync" },
);
id.value = 2;
console.log(l);
```

### Рівень 3

**8.** Коли у звичайному застосунку вам знадобиться `effectScope`?

**9.** Чому `computed` не потребує прибирання, а `watch` — так?

### Відповіді

1. Результат:

   ```text
   5 true
   false
   ```

2. `[0, 2]`

3. Результат:

   ```text
   1
   2
   ```

4. `true`

5. `true true`

6. `2`

7. `["+1", "-1", "+2"]`

8. Майже ніколи напряму: компоненти й Pinia роблять це за вас. Знадобиться у спільному composable, бібліотеці або реактивному коді без компонентів.

9. `computed` без читачів ні на що не підписаний: його забере збирач сміття. `watch` тримає джерело — воно тримає його.
