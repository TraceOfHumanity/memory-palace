# reactive: об'єкт, що чує кожну зміну

`reactive` загортає об'єкт у [`Proxy`](../../common/data-structures/Proxy/Proxy.md): читання й запис **кожної властивості**, на будь-якій глибині, стають видимими. Жодних `.value`. Ціна зручності — кілька пасток, і всі вони про одне: зв'язок тримається на **обгортці**.

Пов'язані нотатки: [02-ref.md](02-ref.md), [07-to-refs.md](07-to-refs.md), [08-shallow-and-custom-ref.md](08-shallow-and-custom-ref.md).

## 1. Точність до властивості

```js
const form = reactive({ name: "Ann", address: { city: "Kyiv" } });
const log = [];
watchEffect(() => log.push(`name ${form.name}`), { flush: "sync" });
watchEffect(() => log.push(`city ${form.address.city}`), { flush: "sync" });
form.name = "Bob";
form.address.city = "Lviv";
form.address = { city: "Odesa" };
form.age = 5;
console.log(log);
```

```text
["name Ann", "city Kyiv", "name Bob", "city Lviv", "city Odesa"]
```

Кожен ефект чує лише те, що читав. Новий ключ `age` нікого не потурбував, бо його ніхто не читав.

Але ключі теж відстежуються; `in` стежить за одним ключем і чує навіть зміну його значення:

```js
const stock = reactive({ tea: 1 });
const log = [];
watchEffect(() => log.push(Object.keys(stock).join()), { flush: "sync" });
watchEffect(() => log.push("mug" in stock), { flush: "sync" });
stock.mug = 2;
delete stock.tea;
stock.mug = 3;
console.log(log);
```

```text
["tea", false, "tea,mug", true, "mug", true]
```

## 2. Обгортка й оригінал

```js
const raw = { inner: {} };
const state = reactive(raw);
console.log(state === raw, reactive(raw) === state, reactive(state) === state);
console.log(state.inner === raw.inner, isReactive(state.inner), toRaw(state) === raw);
raw.inner.x = 1;
console.log(state.inner.x);
```

```text
false true true
false true true
1
```

- Одному оригіналу — одна обгортка.
- Вкладені загортаються, коли до них дійшли.
- Зміна через оригінал **змінює дані, але мовчить**. Забудьте про `raw` одразу після `reactive(raw)`.

## 3. Масиви, `Map`, `Set`

```js
const list = reactive([3, 1, 2]);
const map = reactive(new Map([["a", 1]]));
const log = [];
watchEffect(() => log.push(`sum ${list.reduce((a, b) => a + b, 0)}`), { flush: "sync" });
watchEffect(() => log.push(`a ${map.get("a")}, size ${map.size}`), { flush: "sync" });
list[0] = 10;
map.set("a", 2);
map.set("b", 5);
console.log(log);
```

```text
["sum 6", "a 1, size 1", "sum 13", "a 2, size 1", "a 2, size 2"]
```

Пошук об'єкта в масиві працює з обома — Vue шукає і обгортку, й оригінал:

```js
const item = { id: 1 };
const list = reactive([item]);
console.log(list.includes(item), list.indexOf(list[0]), list[0] === item);
```

```text
true 0 false
```

Не загортаються: `Date`, `RegExp`, `Promise`, вузли DOM, заморожені об'єкти. Екземпляри ваших класів — загортаються, а класи з приватними полями `#x` ламаються: обгортка не має доступу до них.

```js
class Money {
  #sum = 5;
  get sum() {
    return this.#sum;
  }
}
const wallet = reactive({ money: new Money(), safe: markRaw(new Money()) });
try {
  console.log(wallet.money.sum);
} catch (error) {
  console.log(error.constructor.name);
}
console.log(wallet.safe.sum);
```

```text
TypeError
5
```

`markRaw` позначає об'єкт: «ніколи не загортати».

## 4. Три пастки

**Деструктуризація.** Примітив скопіювався:

```js
const state = reactive({ count: 0, nested: { n: 0 } });
let { count, nested } = state;
count++;
nested.n++;
console.log(state.count, state.nested.n);
```

```text
0 1
```

Об'єкт усередині — теж обгортка, тому він лишився живим. Для примітивів — [`toRefs`](07-to-refs.md).

**Заміна цілого.**

```js
let state = reactive({ items: [] });
let runs = 0;
watchEffect(() => (state.items.length, runs++), { flush: "sync" });
state = reactive({ items: [1, 2] });
state.items.push(3);
console.log(runs);
```

```text
1
```

Ефект слухає стару обгортку. Замінюйте вміст: `Object.assign(state, next)` або `state.items = next`. Чи візьміть `ref` — у нього заміна природна.

**Передача примітива у функцію**: `useTitle(state.title)` — число або рядок, а не зв'язок. Геттер: `useTitle(() => state.title)`.

## 5. `readonly`

Обгортка лише для читання, глибока. Вміст змінюється через оригінал, і читачі це бачать:

```js
const state = reactive({ n: 1 });
const view = readonly(state);
view.n = 5;
state.n = 2;
console.log(view.n, isReadonly(view), isProxy(view));
```

```text
warning: [Vue warn] Set operation on key "n" failed: target is readonly. { n: 1 }
2 true true
```

Навіщо: віддати стан із [composable](19-composables.md) чи через [`provide`](15-provide-inject.md), лишивши право змінювати собі. Пропси — теж `readonly`, лише неглибокі.

## 6. `ref` чи `reactive`

| | `ref` | `reactive` |
|---|---|---|
| примітиви | так | ні |
| заміна цілого | `x.value = next` | ні |
| деструктуризація | ціла коробка | рве зв'язок |
| у функцію, з функції | так | з обережністю |
| видно, де реактивне читання | `.value` | ні |
| зручно | — | форма, група полів, що живуть разом |

Порада документації: `ref` — типовий вибір. `reactive` — для групи, яку ніколи не замінюють і не розбирають.

## Кілька способів зрозуміти

**1. Секретар біля дверей.** Усі ходять до об'єкта через секретаря, і той записує, хто що питав. Зайшли через чорний хід (оригінал) — секретар не знає.

**2. Вікно в кімнату.** Деструктуризація — сфотографувати крізь вікно. Фото не змінюється.

### Ключовий приклад: скинути форму — трьома способами

```js
const empty = () => ({ name: "", tags: [] });
const check = async (label, make) => {
  const { form, reset } = make();
  await mount({ setup: () => ({ form }), template: `<p>{{ form.name }}/{{ form.tags.length }}</p>` });
  const target = unref(form);
  target.name = "Ann";
  target.tags.push("x");
  await nextTick();
  const filled = text();
  reset();
  await nextTick();
  console.log(label.padEnd(8), filled, "→", text());
};
await check("replace", () => {
  let form = reactive(empty());
  return { form, reset: () => (form = reactive(empty())) };
});
await check("assign", () => {
  const form = reactive(empty());
  return { form, reset: () => Object.assign(form, empty()) };
});
await check("ref", () => {
  const form = ref(empty());
  return { form, reset: () => (form.value = empty()) };
});
```

```text
replace  Ann/1 → Ann/1
assign   Ann/1 → /0
ref      Ann/1 → /0
```

- **Заміна змінної** — шаблон дивиться на стару обгортку.
- **`Object.assign`** ✓ — та сама обгортка, новий вміст. Зайві ключі, додані пізніше, лишаться.
- **`ref`** ✓ — коробка та сама, вміст новий цілком.

**Урок:** питайте не «чи змінилися дані», а «чи той, хто слухає, дивиться **туди ж**».

### Передбачте

1. `reactive(5)` 2. `const { user } = reactive({ user: { age: 1 } }); user.age++` 3. `structuredClone(state)`.

*Міркування:* 1 — попередження, повернеться просто `5`. 2 — реактивно. 3 — помилка: `Proxy` не клонується; `structuredClone(toRaw(state))`.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| `let { n } = state` | копія | `toRefs`, `state.n` |
| `state = await load()` | зв'язок утрачено | `Object.assign` або `ref` |
| порівняння з оригіналом `===` | `false` | `toRaw` або порівнювати `id` |
| зміна оригіналу | мовчання | лише через обгортку |
| класи бібліотек у `reactive` | повільно або зламано | `markRaw`, `shallowRef` |

## Шпаргалка

```text
reactive(obj)  — глибоко, лише об'єкти, одна обгортка на оригінал
readonly(x)    — заборона запису, читання живе
toRaw(x)       — оригінал (клонувати, передати бібліотеці)
markRaw(obj)   — не загортати ніколи
не деструктурувати · не замінювати · не міняти оригінал
```

## Задачі для закріплення

### Рівень 1. Зв'язок

**1.** Що надрукує?

```js
const s = reactive({ n: 1, l: [1] });
const { n, l } = s;
s.n = 2;
s.l.push(2);
console.log(n, l.length);
```

**2.** Скільки запусків?

```js
const s = reactive({ a: { b: 1 }, c: 1 });
let r = 0;
watchEffect(() => (s.a.b, r++), { flush: "sync" });
s.c = 2;
s.a.b = 2;
s.a = { b: 2 };
console.log(r);
```

**3.** `reactive` від примітива.

```js
console.log(reactive(5));
```

**4.** Чи реактивна дата всередині?

```js
const s = reactive({ d: new Date(0) });
console.log(isReactive(s.d), isReactive(s));
```

### Рівень 2. Робота

**5.** Клон реактивного стану.

```js
const s = reactive({ a: { b: 1 } });
try {
  structuredClone(s);
} catch (e) {
  console.log(e.name);
}
const c = structuredClone(toRaw(s));
c.a.b = 2;
console.log(s.a.b);
```

**6.** Знайдіть елемент за об'єктом і видаліть.

```js
const x = { id: 1 },
  l = reactive([x, { id: 2 }]);
l.splice(l.indexOf(x), 1);
console.log(l.length, l[0].id);
```

**7.** Віддайте стан лише для читання.

```js
const use = () => {
  const s = reactive({ n: 0 });
  return { s: readonly(s), add: () => s.n++ };
};
const { s, add } = use();
add();
s.n = 9;
console.log(s.n);
```

**8.** Скинути форму так, щоб зникли й додані ключі.

```js
const f = reactive({ a: 1, extra: 2 }),
  init = { a: 0 };
for (const k of Object.keys(f)) if (!(k in init)) delete f[k];
Object.assign(f, init);
console.log(JSON.stringify(f));
```

**9.** `Set` вибраних id: лічильник на екрані.

```js
const s = reactive(new Set());
await mount({ setup: () => ({ s }), template: `{{ s.size }}{{ s.has(2) }}` });
s.add(1);
s.add(2);
s.add(2);
await nextTick();
console.log(text());
```

### Рівень 3. Глибше

**10.** Чому `Proxy`, а не `Object.defineProperty`, як у Vue 2?

**11.** Чи поверхневий `readonly` у пропсів?

```js
const C = {
  props: ["u"],
  setup(p) {
    p.u.n = 5;
    return () => p.u.n;
  },
};
const u = { n: 1 };
await mount(C, { u });
console.log(u.n);
```

**12.** Тисяча рядків у `reactive`, показуємо таблицю лише для читання. Що покращити?

### Відповіді

1. `1 2`

2. `3`

   Останнє теж рахується: ефект читав і `a`, а його замінено — хоч `b` і те саме.

3. Результат:

   ```text
   warning: [Vue warn] value cannot be made reactive: 5
   5
   ```

4. `false true`

   Замінюйте цілком: `s.d = new Date()`.

5. Результат:

   ```text
   DataCloneError
   1
   ```

6. `1 2`

7. Результат:

   ```text
   warning: [Vue warn] Set operation on key "n" failed: target is readonly. { n: 1 }
   1
   ```

8. `{"a":0}`

9. `2true`

10. `defineProperty` бачить лише відомі наперед ключі: нові властивості, `delete`, `arr[i] = x` і `length` проходили повз. `Proxy` перехоплює самі операції, та ще й ліниво.

11. `5`

   Вкладене змінити вдалося — і це погано: дитина непомітно міняє дані батька. Просіть подією.

12. `shallowRef` із заміною масиву: не створюються обгортки на кожен рядок і не записуються тисячі залежностей.
