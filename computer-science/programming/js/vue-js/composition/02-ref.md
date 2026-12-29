# ref: значення в коробці

JavaScript не вміє повідомити, що змінна змінилася. `ref` кладе значення в об'єкт із єдиною властивістю `.value`, і вже **читання та запис цієї властивості** Vue бачить. Це основна цеглинка: більшість стану у Vue — `ref`.

Пов'язані нотатки: [03-reactive.md](03-reactive.md), [04-computed.md](04-computed.md), [04-reactivity.md](../04-reactivity.md).

## 1. Навіщо `.value`

```js
const count = ref(1);
const seen = [];
watchEffect(() => seen.push(count.value), { flush: "sync" });
count.value = 2;
count.value++;
count.value = 3;
console.log(seen);
```

```text
[1, 2, 3]
```

Запис того самого значення не запускає нічого: порівняння через `Object.is`.

Чому не просто змінна? Бо `count = 2` — це заміна змінної, а не дія над об'єктом: її неможливо перехопити. Коробку можна **передати у функцію** — і зв'язок збережеться:

```js
const double = (source) => computed(() => source.value * 2);
const price = ref(10);
const result = double(price);
price.value = 25;
console.log(result.value);
```

```text
50
```

## 2. Де `.value` не потрібен

**App.vue**

```vue
<script setup>
const count = ref(1);
const user = { age: ref(30) };
const list = ref([ref(7)]);
</script>

<template>
  <p>
    {{ count }} | {{ count + 1 }} | {{ user.age }} | {{ user.age + 1 }} | {{ user.age.value + 1 }} |
    {{ list[0] }}
  </p>
</template>
```

```js
await mount(App);
console.log(text());
```

```text
1 | 2 | 30 | [object Object]1 | 31 | 7
```

- `ref` **верхнього рівня** шаблон розгортає всюди.
- Вкладений у звичайний об'єкт — лише коли він сам є всім вмістом `{{ }}`. У виразі — об'єкт перетворено на рядок. Деструктуруйте: `const { age } = user`.

У реактивному **об'єкті** `ref` розгортається сам, у масиві чи `Map` — ні:

```js
const count = ref(1);
const state = reactive({ count, list: [ref(5)] });
state.count++;
console.log(count.value, state.count, isRef(state.list[0]), state.list[0].value);
```

```text
2 2 true 5
```

`state.count` і `count` — те саме значення: запис в одне видно в другому.

## 3. Об'єкти всередині

Об'єкт у `ref` стає глибоко реактивним: `.value` — це [`reactive`](03-reactive.md)-обгортка.

```js
const user = ref({ name: "Ann", tags: ["a"] });
let runs = 0;
watchEffect(() => (user.value.tags.length, runs++), { flush: "sync" });
user.value.tags.push("b");
user.value.name = "Bob";
user.value = { name: "Cid", tags: [] };
console.log(runs, isReactive(user.value));
```

```text
3 true
```

Запуск перший, додавання, заміна цілого — три. Зміна `name` не зачепила: цей ефект його не читав.

Можна **міняти на місці** — на відміну від React, копії не потрібні.

## 4. Коли екран оновиться

Не одразу: Vue збирає зміни й малює один раз ([11-next-tick.md](11-next-tick.md)).

**App.vue**

```vue
<script setup>
const count = ref(0);
let renders = 0;
const three = () => {
  count.value++;
  count.value++;
  count.value++;
  console.log("value:", count.value, "| screen:", text());
};
onUpdated(() => renders++);
defineExpose({ renders: () => renders });
</script>

<template>
  <button @click="three">{{ count }}</button>
</template>
```

```js
await mount(App);
await click("0");
console.log("screen:", text());
```

```text
value: 3 | screen: 0
screen: 3
```

Значення — вже нове, екран — старий. У React було б навпаки: там старе й значення.

## 5. `ref`, що не показують

Не все мусить бути `ref`. Таймер, контролер запиту, екземпляр карти — звичайна змінна в `setup`: вона живе стільки ж, скільки компонент.

**App.vue**

```vue
<script setup>
const seconds = ref(0);
let timer;
const start = () => {
  clearInterval(timer);
  timer = setInterval(() => seconds.value++, 20);
};
const stop = () => clearInterval(timer);
onUnmounted(stop);
</script>

<template>
  <button @click="start">start</button><button @click="stop">stop</button><b>{{ seconds > 1 }}</b>
</template>
```

```js
await mount(App);
await click("start");
await sleep(80);
await click("stop");
console.log($("b").textContent);
```

```text
true
```

У React тут потрібен `useRef`. У Vue слова збігаються, а змісти різні: **`ref` у Vue — це `useState`**, а `useRef` — просто `let`.

## 6. Перевірки

```js
const n = ref(1);
console.log(isRef(n), isRef(1), unref(n), unref(1), ref(n) === n);
```

```text
true false 1 1 true
```

`unref` віддає вміст, якщо це `ref`, інакше — саме значення. `ref(ref)` не загортає вдруге. Ширше — `toValue` ([07-to-refs.md](07-to-refs.md)).

## Кілька способів зрозуміти

**1. Поштова скринька з дзвінком.** Лист усередині можна міняти, а скринька — та сама. Хто заглядав, того сповістять.

**2. Клітинка таблиці.** `A1` — адреса (`ref`), `42` — вміст (`.value`). Формулам дають адресу.

### Ключовий приклад: передати стан у функцію — трьома способами

```js
const makeLabel = {
  value: (n) => computed(() => `n = ${n}`),
  ref: (n) => computed(() => `n = ${n.value}`),
  getter: (n) => computed(() => `n = ${n()}`),
};
const count = ref(1);
const labels = {
  value: makeLabel.value(count.value),
  ref: makeLabel.ref(count),
  getter: makeLabel.getter(() => count.value),
};
count.value = 9;
for (const [name, label] of Object.entries(labels)) console.log(name.padEnd(6), label.value);
```

```text
value  n = 1
ref    n = 9
getter n = 9
```

- **Значення** — передано число, зв'язку немає.
- **`ref`** ✓ — передано коробку.
- **Геттер** ✓ — передано спосіб прочитати. Працює і для `() => props.id`, і для `() => a.value + b.value`.

**Урок:** `.value` — це **мить читання**. Де ви його написали, там і зроблено знімок.

### Передбачте

1. `const n = ref(0); n = 5` 2. `if (ref(false)) …` 3. `ref([1]).value.push(2)` — чи оновиться екран?

*Міркування:* 1 — помилка: `const`. А з `let` зв'язок зник би тихо. 2 — виконається: `ref` — об'єкт, а отже, істинний. 3 — так.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| забути `.value` у скрипті | `[object Object]1`, завжди істинно | `.value`; допоможе TypeScript |
| `.value` у шаблоні для верхнього рівня | `undefined` | без нього |
| `const { value } = count` | знімок | передавати `count` |
| велике незмінне дерево в `ref` | глибока обгортка марно | [`shallowRef`](08-shallow-and-custom-ref.md) |
| екземпляр класу карти чи графіка в `ref` | обгортка ламає його нутрощі | `shallowRef`, `markRaw` |

## Шпаргалка

```text
const n = ref(0)
скрипт:  n.value++          шаблон:  {{ n }}  @click="n++"
isRef(x)  unref(x)  toValue(x)
не для екрана (таймер, запит) — звичайна let
```

## Задачі для закріплення

### Рівень 1. Коробка

**1.** Що надрукує?

```js
const a = ref(1);
const b = a;
b.value = 5;
console.log(a.value, a === b);
```

**2.** А тут?

```js
const a = ref(1);
const b = ref(a.value);
b.value = 5;
console.log(a.value);
```

**3.** Скільки запусків?

```js
const a = ref(1);
let r = 0;
watchEffect(() => (a.value, r++), { flush: "sync" });
a.value = 1;
a.value = 2;
a.value = 2;
a.value = NaN;
a.value = NaN;
console.log(r);
```

**4.** Що покаже `ref(false) ? "yes" : "no"`?

```js
console.log(ref(false) ? "yes" : "no");
```

**5.** Зробіть перемикач на три стани по колу.

```js
const m = ["low", "mid", "high"],
  i = ref(0);
await mount({ setup: () => ({ m, i }), template: `<button @click="i = (i + 1) % 3">{{ m[i] }}</button>` });
await click("low");
await click("mid");
await click("high");
console.log(text());
```

### Рівень 2. Об'єкти

**6.** Чи однакові об'єкти?

```js
const raw = { a: 1 };
const r = ref(raw);
console.log(r.value === raw, toRaw(r.value) === raw);
```

**7.** Зміна через оригінал: чи помітить ефект?

```js
const raw = { a: 1 },
  r = ref(raw);
let n = 0;
watchEffect(() => (r.value.a, n++), { flush: "sync" });
raw.a = 2;
console.log(n, r.value.a);
```

**8.** `ref` у `reactive` та заміна.

```js
const n = ref(1),
  s = reactive({ n });
s.n = 2;
const other = ref(9);
s.n = other;
n.value = 100;
console.log(s.n, n.value, other.value);
```

**9.** Додайте й видаліть елемент списку на місці.

```js
const l = ref(["a", "b", "c"]);
await mount({ setup: () => ({ l }), template: `<i v-for="x in l" :key="x">{{ x }}</i>` });
l.value.push("d");
l.value.splice(1, 1);
await nextTick();
console.log(text());
```

### Рівень 3. Своє

**10.** Напишіть найменший `ref`.

```js
let active;
const mini = (v) => {
  const subs = new Set();
  return {
    get value() {
      if (active) subs.add(active);
      return v;
    },
    set value(n) {
      if (!Object.is(n, v)) {
        v = n;
        subs.forEach((f) => f());
      }
    },
  };
};
const eff = (f) => {
  active = f;
  f();
  active = undefined;
};
const n = mini(1),
  log = [];
eff(() => log.push(n.value));
n.value = 2;
n.value = 2;
console.log(log);
```

**11.** Чому `ref` для всього, а не `reactive`?

**12.** Чому шаблон розгортає лише верхній рівень?

### Відповіді

1. `5 true`

2. `1`

3. `3`

   Перший, на 2 і на NaN: `Object.is(NaN, NaN)` — істина.

4. `yes`

5. `low`

6. `false true`

7. `1 2`

   Значення змінилося, а сповіщення не було: пишіть лише через `r.value`.

8. `9 100 9`

   Звичайне значення пишеться всередину `ref`, а новий `ref` заміняє старий.

9. `acd`

10. `[1, 2]`

11. `ref` тримає будь-що, його можна замінити цілком, передати у функцію й повернути з неї, а `.value` показує, де реактивне читання. `reactive` — лише об'єкти, і зв'язок легко втратити.

12. Розгортання робить обгортка навколо того, що повернув `setup`: вона перехоплює читання своїх властивостей. Глибше вона не заглядає — там звичайні об'єкти.
