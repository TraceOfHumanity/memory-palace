# Реактивність зсередини: хто кого читав

Ви змінюєте `count` — і сторінка, `computed`, спостерігачі оновлюються самі. Ніхто не сповіщав їх уручну. Увесь фокус — у двох діях: **записати**, хто прочитав, і **розбудити** саме їх, коли зміниться. Тут — як це влаштовано, від тридцяти рядків власного коду до справжнього рушія.

Пов'язані нотатки: [02-ref.md](composition/02-ref.md), [04-computed.md](composition/04-computed.md), [04-rendering.md](../react-js/04-rendering.md), [Proxy.md](../common/data-structures/Proxy/Proxy.md).

## 1. Найменший рушій

```js
let active;
const targets = new WeakMap();
const depOf = (target, key) => {
  if (!targets.has(target)) targets.set(target, new Map());
  const keys = targets.get(target);
  if (!keys.has(key)) keys.set(key, new Set());
  return keys.get(key);
};
const track = (target, key) => active && depOf(target, key).add(active);
const trigger = (target, key) => [...depOf(target, key)].forEach((run) => run());
const mini = (object) =>
  new Proxy(object, {
    get(target, key, receiver) {
      track(target, key);
      return Reflect.get(target, key, receiver);
    },
    set(target, key, value, receiver) {
      const changed = !Object.is(target[key], value);
      const done = Reflect.set(target, key, value, receiver);
      if (changed) trigger(target, key);
      return done;
    },
  });
const effectOf = (work) => {
  const run = () => {
    active = run;
    try {
      work();
    } finally {
      active = undefined;
    }
  };
  run();
};
const state = mini({ count: 0, other: 0 });
const log = [];
effectOf(() => log.push(state.count));
state.count++;
state.other++;
state.count++;
console.log(log);
```

```text
[0, 1, 2]
```

Структура: **об'єкт → ключ → хто читав**. `WeakMap` угорі — щоб об'єкт, який нікому не потрібен, міг зникнути.

- `active` — «хто зараз читає». Тому стежиться лише **синхронне**: після `await` змінна вже чужа.
- `other` нікого не розбудив: точність — до властивості.

## 2. Чого бракує

**Прибирання старих залежностей.** Умова змінилася — колишні читання мають зникнути:

```js
const on = ref(true);
const a = ref(1);
let runs = 0;
watchEffect(() => (runs++, on.value ? a.value : "off"), { flush: "sync" });
on.value = false;
a.value = 2;
a.value = 3;
console.log(runs);
```

```text
2
```

Перед кожним запуском рушій позначає старі зв'язки, а невжиті відкидає.

**Вкладеність.** Ефект усередині ефекту, `computed` у рендері — `active` треба відновити після внутрішнього.

**Захист від себе.** Ефект, що змінює прочитане ним самим, не запускає себе рекурсивно.

## 3. `computed` — і читач, і джерело

Він слухає свої залежності й водночас сам є залежністю. Зміна йде у два кроки:

1. **поштовх**: джерело каже всім униз — «можливо, застаріло»;
2. **тягнення**: той, кому справді треба, питає `computed`; той перераховує й порівнює.

```js
const n = ref(1);
const log = [];
const parity = computed(() => (log.push("parity"), n.value % 2));
const label = computed(() => (log.push("label"), parity.value ? "odd" : "even"));
watchEffect(() => log.push(`effect ${label.value}`), { flush: "sync" });
log.length = 0;
n.value = 3;
console.log(log);
log.length = 0;
n.value = 4;
console.log(log);
```

```text
["parity"]
["parity", "label", "effect even"]
```

За зміни 1 → 3 перерахувалося лише перше: парність та сама — далі нічого. Ніхто не порахувався двічі.

Звідси ж — **узгодженість**: немає миті, коли `label` старий, а `n` новий.

```js
const price = ref(10);
const count = ref(1);
const total = computed(() => price.value * count.value);
const text = computed(() => `${count.value} × ${price.value} = ${total.value}`);
const seen = [];
watchEffect(() => seen.push(text.value), { flush: "sync" });
count.value = 3;
console.log(seen);
```

```text
["1 × 10 = 10", "3 × 10 = 30"]
```

## 4. Черга

Реактивність синхронна, а дії — ні. Рендери й спостерігачі стають у чергу, де кожен один раз:

```js
const a = ref(1);
const b = ref(1);
let sync = 0;
let queued = 0;
watchEffect(() => (a.value + b.value, sync++), { flush: "sync" });
watchEffect(() => (a.value + b.value, queued++));
a.value++;
b.value++;
a.value++;
await nextTick();
console.log("sync:", sync, "| queued:", queued);
```

```text
sync: 4 | queued: 2
```

Порядок у черзі: `pre` → рендер (батьки раніше за дітей) → `post`. Батько перший, бо може прибрати дитину — тоді її рендер не потрібен. Докладно — [11-next-tick.md](composition/11-next-tick.md).

## 5. Рендер — теж ефект

Кожен компонент — ефект довкола своєї функції рендеру. Прочитав у шаблоні — підписався. Тому межа компонента — це межа **перемальовування**:

```js
const s = reactive({ a: 1, b: 1 });
const count = { A: 0, B: 0 };
const make = (name, key) => ({ setup: () => () => (count[name]++, s[key]) });
const A = make("A", "a");
const B = make("B", "b");
await mount({ render: () => [h(A), h(B)] });
s.b = 2;
await nextTick();
console.log(count);
```

```text
{ A: 1, B: 2 }
```

## 6. Що бачить `Proxy`

| Дія | Кого будить |
|---|---|
| `o.x` | читачів `x` |
| `o.new = 1`, `delete o.x` | читачів `x` і тих, хто **перелічував** ключі |
| `"x" in o` | читачів `x` |
| `arr.push` | `length`, нові індекси, перебір |
| `map.set(k, v)` | `get(k)`, `has(k)`; новий ключ — ще `size` і перебір |

```js
const list = reactive([1, 2, 3]);
const log = [];
watchEffect(() => log.push(`first ${list[0]}`), { flush: "sync" });
watchEffect(() => log.push(`length ${list.length}`), { flush: "sync" });
watchEffect(() => log.push(`joined ${list.join("")}`), { flush: "sync" });
log.length = 0;
list[1] = 9;
list.push(4);
console.log(log);
```

```text
["joined 193", "length 4", "joined 1934"]
```

## 7. Де зв'язок рветься

Усі пастки — одна: **читання сталося не там або не тоді**.

| Код | Чому |
|---|---|
| `const { x } = state` | прочитано раз, поза ефектом |
| `useX(props.id)` | передано значення |
| `await …; b.value` | `active` уже чужий |
| `raw.x = 1` | повз обгортку |
| `computed(() => Date.now())` | нереактивне джерело |
| `state = reactive({})` | нова обгортка, читачі біля старої |

Перевіряйте себе запитанням: **хто читає і в чиєму ефекті?**

## 8. Подивитися на власні очі

```js
const a = ref(1);
const b = reactive({ x: 1 });
const { stop } = watchEffect(() => a.value + b.x, {
  flush: "sync",
  onTrack: ({ key, type }) => console.log("track  ", type, key),
  onTrigger: ({ key, type, newValue }) => console.log("trigger", type, key, newValue),
});
console.log("---");
b.x = 5;
stop();
```

```text
track   get value
track   get x
---
trigger set x 5
track   get value
track   get x
```

У компонентах — `onRenderTracked`, `onRenderTriggered`. Vue DevTools показує дерево, стан і часову шкалу.

## 9. Сигнали і React

Коробка, що знає своїх читачів, зветься **сигналом**. Так влаштовані `ref` у Vue, Solid, Angular, Svelte 5, Preact Signals.

| | Vue | React |
|---|---|---|
| питання | «хто це читав?» | «що зміниться, якщо виконати ще раз?» |
| стан | змінюється на місці | новий об'єкт |
| одиниця оновлення | читач | компонент з усім піддеревом |
| оптимізація | сама | `memo` або компілятор |
| ціна | обгортка й облік читань | зайві виконання |
| типова помилка | загублений зв'язок | застаріле замикання |

Версія 3.6 несе новий рушій — та сама модель, менше пам'яті й роботи на зв'язок. **Vapor** іде далі: ефект на кожне **місце** в шаблоні, без віртуального DOM.

## Кілька способів зрозуміти

**1. Бібліотека.** На кожній книжці — картка читачів. Вийшло нове видання — листи лише їм.

**2. Таблиця.** `C1 = A1 + B1`. Програма знає, що C1 залежить від A1, бо **бачила, як та її читала**.

**3. Проти подій.** Подія: «я сталася, хто слухає?» — підписуєтеся самі. Реактивність: підписка — це саме читання.

### Ключовий приклад: чому не оновлюється — трьома способами

```js
const useGreeting = (name) => computed(() => `Hi, ${toValue(name)}`);
const check = async (label, pass) => {
  const state = reactive({ user: { name: "Ann" } });
  const greeting = useGreeting(pass(state));
  const first = greeting.value;
  state.user = { name: "Bob" };
  console.log(label.padEnd(7), first, "→", greeting.value);
};
await check("value", (state) => state.user.name);
await check("toRef", (state) => toRef(state.user, "name"));
await check("getter", (state) => () => state.user.name);
```

```text
value   Hi, Ann → Hi, Ann
toRef   Hi, Ann → Hi, Ann
getter  Hi, Ann → Hi, Bob
```

- **Значення** — прочитано до виклику, поза `computed`.
- **`toRef`** — `name` живий, але `state.user` прочитано раз: дивимося на старого користувача.
- **Геттер** ✓ — **увесь** шлях читається всередині `computed`, щоразу.

**Урок:** живий не об'єкт, а **читання**. Чим більша частина шляху відбувається всередині ефекту, тим менше може відірватися.

### Передбачте

1. Ефект прочитав `list.length`; зробили `list[0] = 5`. 2. `computed`, якого ніхто не читає, а джерело змінилося сто разів. 3. Ефект читає `state` без жодного поля.

*Міркування:* 1 — мовчить: довжина та сама. 2 — нуль обчислень. 3 — не залежить ні від чого.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| «просто додам `watch`» | ланцюг і неузгодженість | `computed` |
| читання після `await` | не залежність | прочитати до |
| копія поля | застигле | геттер, `toRef` |
| ефекти, що штовхають один одного | коло | одне джерело |
| глибока обгортка на мільйон полів | повільно | `shallowRef` |

## Шпаргалка

```text
get → track (хто active?)      set → trigger (кого збудити)
об'єкт → ключ → ефекти
computed: поштовх «застаріло», потім тягнення й порівняння
рендер = ефект;   черга: pre → рендер → post
не оновлюється? → де саме відбулося читання
```

## Задачі для закріплення

### Рівень 1

**1.** Скільки запусків?

```js
const s = reactive({ a: 1, b: 1 });
let r = 0;
watchEffect(() => (s.a, r++), { flush: "sync" });
s.a = 1;
s.b = 5;
s.a = 2;
console.log(r);
```

**2.** Нове поле й перебір.

```js
const s = reactive({ a: 1 }),
  l = [];
watchEffect(() => l.push(Object.keys(s).length), { flush: "sync" });
s.b = 1;
s.b = 2;
delete s.a;
console.log(l);
```

**3.** Хто прокинеться від `push`?

```js
const x = reactive([1]),
  l = [];
watchEffect(() => l.push(`i0 ${x[0]}`), { flush: "sync" });
watchEffect(() => l.push(`len ${x.length}`), { flush: "sync" });
l.length = 0;
x.push(2);
console.log(l);
```

**4.** Ланцюг `computed`: скільки обчислень?

```js
const n = ref(1);
let r = 0;
const a = computed(() => (r++, n.value > 0)),
  b = computed(() => ((r += 10), a.value ? "+" : "-"));
b.value;
n.value = 5;
b.value;
console.log(r);
```

### Рівень 2

**5.** Додайте в найменший рушій `ref`.

```js
let act;
const mref = (v) => {
  const d = new Set();
  return {
    get value() {
      act && d.add(act);
      return v;
    },
    set value(n) {
      if (Object.is(n, v)) return;
      v = n;
      [...d].forEach((f) => f());
    },
  };
};
const eff = (f) => {
  const r = () => {
    const p = act;
    act = r;
    f();
    act = p;
  };
  r();
};
const a = mref(1),
  l = [];
eff(() => {
  eff(() => a.value);
  l.push(a.value);
});
a.value = 2;
console.log(l.at(-1));
```

**6.** …і лінивий `computed`.

```js
let act;
const mref = (v) => {
  const d = new Set();
  return {
    get value() {
      act && d.add(act);
      return v;
    },
    set value(n) {
      v = n;
      [...d].forEach((f) => f());
    },
  };
};
const comp = (f) => {
  let v,
    dirty = true;
  const mark = () => (dirty = true);
  return {
    get value() {
      if (dirty) {
        const p = act;
        act = mark;
        v = f();
        act = p;
        dirty = false;
      }
      return v;
    },
  };
};
const n = mref(2);
let r = 0;
const sq = comp(() => (r++, n.value ** 2));
sq.value;
sq.value;
n.value = 3;
n.value = 4;
console.log(sq.value, r);
```

**7.** Знайдіть, чому мовчить: `watch(state.items.length, save)`.

**8.** Чи побачить ефект зміну через другу обгортку?

```js
const raw = { n: 1 },
  a = reactive(raw),
  b = readonly(a),
  l = [];
watchEffect(() => l.push(b.n), { flush: "sync" });
a.n = 2;
console.log(l);
```

### Рівень 3

**9.** Чому Vue може обійтися без `memo`, а React — ні?

**10.** Реактивність дрібна, а віртуальний DOM навіщо?

**11.** Коли обгортка дорожча за користь?

### Відповіді

1. `2`

2. `[1, 2, 1]`

3. `["len 2"]`

4. `12`

5. `2`

   `p` зберігає зовнішній ефект — без цього вкладений стер би `act`.

6. `16 2`

7. Передано число. `watch(() => state.items.length, save)`.

8. `[1, 2]`

9. Vue знає, хто читав, і будить лише його. React знає лише, де змінився стан, тож мусить виконати все нижче, доки йому не скажуть «пропси ті самі».

10. Одиниця підписки — компонент: усередині нього треба дізнатися, що саме змінити. Vapor підписує кожне місце й обходиться без дерева.

11. Багато даних, які лише показують: мільйон читань записується, а змін немає. `shallowRef`, `markRaw`, `Object.freeze`.
