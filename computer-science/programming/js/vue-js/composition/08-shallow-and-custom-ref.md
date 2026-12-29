# shallowRef, triggerRef, customRef: реактивність під контролем

`ref` загортає все до дна. Для десяти тисяч рядків, карти чи графіка це зайва робота, а часом і шкода. Тут — інструменти, що дають менше реактивності або **вашу власну**.

Пов'язані нотатки: [02-ref.md](02-ref.md), [03-reactive.md](03-reactive.md), [12-vue-performance.md](../12-vue-performance.md).

## 1. `shallowRef`: чує лише заміну

```js
const list = shallowRef([1, 2]);
let runs = 0;
watchEffect(() => (list.value.length, runs++), { flush: "sync" });
list.value.push(3);
console.log("push:   ", runs);
list.value = [...list.value, 4];
console.log("replace:", runs, "| wrapped:", isReactive(list.value));
```

```text
push:    1
replace: 2 | wrapped: false
```

Усередині — **ваш** об'єкт, без обгортки. Правило звідси як у React: не змінювати, а замінювати.

Коли:

- **великі дані лише для показу** — відповідь сервера, рядки таблиці;
- **чужі екземпляри** — карта, графік, редактор, `Worker`: обгортка ламає `this` і приватні поля;
- **незмінні структури** — Immer, сховища ззовні;
- **компонент у змінній** (`<component :is>`): обгортка на ньому марна, Vue навіть попередить.

```js
const size = 20000;
const rows = () => Array.from({ length: size }, (_, id) => ({ id, a: 1, b: 2 }));
const time = (make) => {
  const source = make(rows());
  const start = performance.now();
  watchEffect(() => source.value.reduce((sum, row) => sum + row.a + row.b, 0), { flush: "sync" })();
  return performance.now() - start;
};
const deep = time(ref);
const shallow = time(shallowRef);
console.log("shallow is at least 5 times faster:", deep / shallow > 5);
```

```text
shallow is at least 5 times faster: true
```

Ціна — не в самому `ref`, а в **читанні**: кожен рядок загортається, кожна властивість записується як залежність.

## 2. `triggerRef`: сказати самому

Змінили всередині й хочете оновити:

```js
const counts = shallowRef(new Map());
await mount({ setup: () => ({ counts }), template: `{{ counts.size }}` });
counts.value.set("tea", 1);
await nextTick();
const before = text();
triggerRef(counts);
await nextTick();
console.log(before, "→", text());
```

```text
0 → 1
```

Доречно, коли копіювати дорого, а змінюєте багато за раз. Для `ref` не потрібно.

## 3. `shallowReactive`, `shallowReadonly`

```js
const state = shallowReactive({ n: 1, deep: { n: 1 } });
let runs = 0;
watchEffect(() => (state.n, state.deep.n, runs++), { flush: "sync" });
state.deep.n = 2;
state.n = 2;
console.log(runs, isReactive(state.deep));
const view = shallowReadonly({ n: 1, deep: { n: 1 } });
view.n = 5;
view.deep.n = 5;
console.log(view.n, view.deep.n);
```

```text
2 false
warning: [Vue warn] Set operation on key "n" failed: target is readonly. { n: 1, deep: { n: 1 } }
1 5
```

`shallowReadonly` — саме так зроблено пропси. Не кладіть неглибокий об'єкт у глибокий: суміш важко передбачити.

## 4. `customRef`: своє читання й запис

Ви отримуєте `track` («мене прочитали») і `trigger` («я змінився») й вирішуєте, **коли** їх викликати:

```js
const debouncedRef = (value, ms) =>
  customRef((track, trigger) => {
    let timer;
    return {
      get: () => (track(), value),
      set: (next) => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          value = next;
          trigger();
        }, ms);
      },
    };
  });
const query = debouncedRef("", 30);
const seen = [];
watch(query, (value) => seen.push(value));
for (const value of ["t", "te", "tea"]) {
  query.value = value;
  await sleep(5);
}
await sleep(60);
console.log(seen);
```

```text
["tea"]
```

`v-model="query"` на такому `ref` працює без жодної зміни шаблону. Одна незручність: доки таймер іде, `query.value` віддає старе, тож перерендер компонента поверне в поле старий текст. Для поля краще тримати два значення: миттєве й затримане.

Ще приклад — стан, що живе у сховищі браузера:

```js
const storedRef = (key, fallback) =>
  customRef((track, trigger) => {
    window.addEventListener("storage", (event) => event.key === key && trigger());
    return {
      get: () => (track(), JSON.parse(localStorage.getItem(key)) ?? fallback),
      set: (value) => {
        localStorage.setItem(key, JSON.stringify(value));
        trigger();
      },
    };
  });
const theme = storedRef("theme", "light");
const seen = [];
watchEffect(() => seen.push(theme.value), { flush: "sync" });
theme.value = "dark";
console.log(seen, localStorage.getItem("theme"));
```

```text
["light", "dark"] "dark"
```

## 5. `markRaw` проти `shallowRef`

`markRaw(obj)` — властивість **об'єкта**: де б він не опинився, його не загорнуть. `shallowRef` — властивість **коробки**: що б не поклали, не загорне.

```js
class Chart {
  #points = 0;
  add() {
    return ++this.#points;
  }
}
const broken = ref(new Chart());
const inBox = shallowRef(new Chart());
const marked = ref({ chart: markRaw(new Chart()) });
try {
  broken.value.add();
} catch (error) {
  console.log("ref:", error.constructor.name);
}
console.log("shallowRef:", inBox.value.add(), "| markRaw:", marked.value.chart.add());
```

```text
ref: TypeError
shallowRef: 1 | markRaw: 1
```

А ще простіше — не робити екземпляр реактивним узагалі: `let chart` у `setup`.

## Кілька способів зрозуміти

**1. Сигналізація.** `ref` — датчик на кожній полиці. `shallowRef` — лише на дверях. `triggerRef` — кнопка «тривога» в руці.

**2. Глибина проти ціни.** Скільки читань — стільки записів. На десяти полях непомітно, на ста тисячах — уже пауза.

### Ключовий приклад: оновити один рядок великого списку — трьома способами

```js
const check = async (name, make, change) => {
  const rows = make([
    { id: 1, n: 1 },
    { id: 2, n: 2 },
  ]);
  await mount({ setup: () => ({ rows }), template: `<i v-for="row in rows" :key="row.id">{{ row.n }} </i>` });
  change(rows);
  await nextTick();
  console.log(name.padEnd(8), text().trim(), "| wrapped rows:", isReactive(rows.value[0]));
};
await check("ref", ref, (rows) => (rows.value[1].n = 9));
await check(
  "replace",
  shallowRef,
  (rows) => (rows.value = rows.value.map((row) => (row.id === 2 ? { ...row, n: 9 } : row))),
);
await check("trigger", shallowRef, (rows) => {
  rows.value[1].n = 9;
  triggerRef(rows);
});
```

```text
ref      19 | wrapped rows: true
replace  19 | wrapped rows: false
trigger  19 | wrapped rows: false
```

- **`ref`** ✓ — найпростіше; для звичайних розмірів досить.
- **Заміна** ✓ — дешеве читання, стара версія лишається (скасування, порівняння).
- **`triggerRef`** ✓ — без копій, та легко забути.

**Урок:** глибока реактивність — зручність, за яку платить **читання**. Відмовляйтеся від неї там, де виміряли.

### Передбачте

1. `shallowRef({ n: 1 })`, далі `x.value.n++` у шаблонному обробнику. 2. `triggerRef(ref(1))` без зміни. 3. `customRef` без `track()`.

*Міркування:* 1 — екран не зміниться. 2 — ефекти виконаються все одно. 3 — ніхто не дізнається про зміни: залежність не записано.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| `push` у `shallowRef` | тиша | заміна або `triggerRef` |
| `shallowRef` «про всяк випадок» | незрозуміло, чому не оновлюється | лише після вимірів чи для чужих об'єктів |
| бібліотечний екземпляр у `ref` | `TypeError`, повільно | `shallowRef`, `markRaw`, `let` |
| слухач у `customRef` без прибирання | витік | composable з [`onScopeDispose`](17-effect-scope.md) |

## Шпаргалка

```text
shallowRef(x)       — лише .value = …
triggerRef(r)       — «вважай, що змінилося»
shallowReactive(o)  — лише перший рівень
markRaw(o)          — ніколи не загортати
customRef((track, trigger) => ({ get, set }))
```

## Задачі для закріплення

### Рівень 1

**1.** Скільки запусків?

```js
const s = shallowRef({ n: 1 });
let r = 0;
watchEffect(() => (s.value.n, r++), { flush: "sync" });
s.value.n = 2;
s.value = { n: 2 };
triggerRef(s);
console.log(r);
```

**2.** Чи той самий об'єкт?

```js
const o = {};
console.log(ref(o).value === o, shallowRef(o).value === o);
```

**3.** Компонент у змінній: змініть вигляд.

```js
const A = { template: "A" },
  B = { template: "B" };
const v = shallowRef(A);
await mount({ setup: () => ({ v }), template: `<component :is="v" />` });
v.value = B;
await nextTick();
console.log(text());
```

**4.** `watch` за `shallowRef` з `deep`.

```js
const s = shallowRef({ n: 1 });
let w = 0;
watch(s, () => w++, { deep: true, flush: "sync" });
s.value.n = 2;
console.log(w);
```

### Рівень 2

**5.** `ref`, що обрізає пробіли.

```js
const trimmed = (v) =>
  customRef((t, g) => ({
    get: () => (t(), v),
    set: (n) => {
      v = n.trim();
      g();
    },
  }));
const r = trimmed("");
r.value = "  tea ";
console.log(JSON.stringify(r.value));
```

**6.** `ref` з історією.

```js
const hist = (v) => {
  const past = [];
  const r = customRef((t, g) => ({
    get: () => (t(), v),
    set: (n) => {
      past.push(v);
      v = n;
      g();
    },
  }));
  return {
    r,
    undo: () => {
      if (past.length) {
        r.value = past.pop();
        past.pop();
      }
    },
  };
};
const { r, undo } = hist(1);
r.value = 2;
r.value = 3;
undo();
undo();
console.log(r.value);
```

**7.** `ref`, що скидається через 20 мс («Скопійовано!»).

```js
const auto = (d, ms) =>
  customRef((t, g) => {
    let v = d,
      h;
    return {
      get: () => (t(), v),
      set: (n) => {
        v = n;
        g();
        clearTimeout(h);
        h = setTimeout(() => {
          v = d;
          g();
        }, ms);
      },
    };
  });
const c = auto(false, 20);
c.value = true;
const a = c.value;
await sleep(40);
console.log(a, c.value);
```

**8.** Кадрова пауза: оновлюйте екран не частіше кадру.

```js
const raf = (v) =>
  customRef((t, g) => {
    let q;
    return {
      get: () => (t(), v),
      set: (n) => {
        v = n;
        q ??= requestAnimationFrame(() => {
          q = undefined;
          g();
        });
      },
    };
  });
const x = raf(0);
let r = 0;
watch(x, () => r++, { flush: "sync" });
for (let i = 1; i <= 50; i++) x.value = i;
await sleep(60);
console.log(x.value, r);
```

### Рівень 3

**9.** Відповідь сервера на 5 МБ, показуємо таблицю з віртуальною прокруткою. Що взяти?

**10.** Чи прискорить `shallowRef` список на 50 рядків?

**11.** Чому заморожування `Object.freeze` теж «допомагає»?

### Відповіді

1. `3`

2. `false true`

3. `B`

4. `0`

   `deep` обходить лише реактивне, а вміст тут звичайний.

5. `"tea"`

6. `1`

7. `true false`

8. `50 1`

9. `shallowRef`: дані не змінюються на місці, загортати їх марно. Оновлення рядка — заміною.

10. Невідчутно. Ви лише втратите зручність зміни на місці.

11. Vue не загортає заморожені об'єкти. Дешевий спосіб сказати «це не зміниться», та ще й захищений рушієм.
