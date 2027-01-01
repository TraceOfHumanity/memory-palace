# Стан: читати, міняти, стежити

`const { n } = useCounter()` — і лічильник завмер. `store.items = []` — і хтось продовжує тримати старий масив. `$subscribe` спрацював раз на три зміни. Усі ці історії — про одне: сховище — це `reactive`-об'єкт, крізь який видно `ref`-и, і хто пам'ятає цю будову, тому правила вчити не доводиться.

Пов'язані нотатки: [01-pinia-idea.md](01-pinia-idea.md), [03-pinia-getters-and-actions.md](03-pinia-getters-and-actions.md), [04-reactivity.md](../04-reactivity.md), [06-url-state.md](../router/06-url-state.md), [[Pinia — зміст]].

---

## 1. З чого складається сховище

```js
setActivePinia(createPinia());
const useCart = defineStore("cart", () => {
  const items = ref(["tea"]);
  const count = computed(() => items.value.length);
  return { items, count, clear: () => (items.value = []) };
});
const cart = useCart();
console.log(isReactive(cart), isRef(cart.items), isRef(toRaw(cart).items));
console.log(cart.$state.items === cart.items, Object.keys(cart.$state));
```

```text
true false true
true ["items"]
```

Три факти:

1. `cart` — `reactive`. Тому `cart.items` без `.value`: `reactive` розгортає вкладені `ref`.
2. Під обгорткою лежить справжній `ref`.
3. `$state` — лише **стан**: без геттерів і дій. Це той самий об'єкт, що й гілка `pinia.state.value.cart`, а не копія.

## 2. Чому розбирання вбиває

`const { n } = store` читає `store.n` **один раз** і кладе число в змінну. Зв'язок обірвано: змінна — просто число. Та сама причина, що й із пропсами та `route.params`.

```js
setActivePinia(createPinia());
const useCounter = defineStore("counter", () => {
  const n = ref(0);
  const user = ref({ name: "Ann" });
  return { n, user, double: computed(() => n.value * 2), add: () => n.value++ };
});
const store = useCounter();
const { n, user, add } = store;
const refs = storeToRefs(store);
add();
user.name = "Bob";
console.log("copied:", n, "| refs:", refs.n.value, refs.double.value, "| nested object:", store.user.name);
console.log(Object.keys(refs));
store.user = { name: "Eve" };
console.log("replaced:", user.name, refs.user.value.name);
```

```text
copied: 0 | refs: 1 2 | nested object: Bob
["n", "user", "double"]
replaced: Bob Eve
```

`storeToRefs` дає по `ref` на кожне поле **стану й геттер**, оминаючи дії: вони — звичайні функції, їх можна брати напряму.

Підступний рядок — `user`. Об'єкт скопіювався за посиланням, тому зміни всередині видно… доки хтось не **замінить** його цілим. Такий код працює місяцями.

Чому не `toRefs(store)`? Він обгорнув би й дії, і службові поля. Чому не розібрати взагалі ніколи? Можна й так: `cart.total` у шаблоні читається добре, одразу видно, звідки значення, і помилитися ніде. Багато команд саме так і домовляються.

## 3. Змінювати

Чотири способи, від найпростішого:

```js
setActivePinia(createPinia());
const useCart = defineStore("cart", () => ({ items: ref([]), coupon: ref(""), note: ref("") }));
const cart = useCart();
const log = [];
cart.$subscribe((mutation) => log.push(mutation.type), { flush: "sync" });
cart.coupon = "SALE";
cart.items.push({ id: 1 });
console.log(log.splice(0));
cart.$patch({ coupon: "", note: "fast" });
console.log(log.splice(0));
cart.$patch((state) => {
  state.items.push({ id: 2 }, { id: 3 });
  state.note = "";
});
console.log(log.splice(0), cart.items.length);
cart.$state = { coupon: "X" };
console.log(log.splice(0), cart.coupon, cart.items.length);
```

```text
["direct", "direct"]
["patch object"]
["patch function"] 3
["patch function"] X 3
```

- **Присвоїти** — найпростіше. У Pinia це дозволено навмисно: мутацій, як у Vuex, немає.
- **`$patch(об'єкт)`** — кілька полів як **одна** зміна. Вкладені об'єкти зливаються, масиви замінюються.
- **`$patch(функція)`** — те саме для змін, які не виразити об'єктом: додати, видалити, переставити.
- **`$state = …`** — не заміна, а теж злиття верхнього рівня: неназвані поля лишилися. Назва обманює.

Чи варто змінювати стан просто з компонента? Технічно — будь ласка. Але тоді правило «кількість не менша за одиницю» живе в кожній кнопці окремо. Домовтеся: **компоненти читають стан і кличуть дії**; просте присвоєння лишіть для простих налаштувань (`settings.theme = "dark"`, `v-model`).

## 4. Злиття у `$patch`

```js
setActivePinia(createPinia());
const useA = defineStore("a", () => ({ filter: ref({ q: "tea", price: { min: 1, max: 9 } }), tags: ref(["a", "b", "c"]), seen: ref(new Set([1])) }));
const store = useA();
store.$patch({ filter: { price: { max: 5 } }, tags: ["x"] });
console.log(JSON.stringify(store.$state.filter), store.tags);
store.$patch({ seen: new Set([2]) });
console.log(store.seen);
```

```text
{"q":"tea","price":{"min":1,"max":5}} ["x"]
Set(1) {2}
```

Вглиб зливаються лише **прості об'єкти**; усе інше — масиви, `Set`, `Map`, дати — замінюється цілим. Чому не зливати й масиви? Бо незрозуміло як: за індексом чи додати в кінець. Видалити ключ об'єкта злиттям неможливо: для цього — функція.

## 5. `$subscribe`: стежити за всім станом

```js
setActivePinia(createPinia());
const useCart = defineStore("cart", () => ({ items: ref([]), note: ref("") }));
const cart = useCart();
const log = [];
cart.$subscribe((mutation, state) => log.push(`${mutation.storeId} ${mutation.type}: ${state.items.length}`));
cart.items.push(1);
cart.items.push(2);
cart.note = "x";
console.log(log);
await nextTick();
console.log(log.splice(0));
cart.$patch((state) => state.items.push(3));
console.log(log.splice(0));
await nextTick();
console.log(log);
```

```text
[]
["cart direct: 2"]
["cart patch function: 3"]
[]
```

Під капотом — глибокий `watch` на гілку стану плюс сповіщення від `$patch`. Звідси поведінка:

- прямі присвоєння збираються, і підписник почує **раз** за такт (`flush: "pre"`);
- `$patch` сповіщає **одразу** і лише раз;
- `{ flush: "sync" }` — на кожну зміну окремо: дорого, для налагодження.

Чим це краще за `watch(() => cart.$state, …, { deep: true })`? Знає сховище, вид зміни й те, що передали в `$patch` (`mutation.payload`). Для стеження за **одним** полем беріть звичайний `watch(() => cart.note, …)`.

Підписка належить компоненту, де її створено, і зникне з ним. Потрібна довша — `{ detached: true }`:

```js
const pinia = createPinia();
const useA = defineStore("a", () => ({ n: ref(0) }));
const log = [];
const Page = {
  setup() {
    const store = useA();
    store.$subscribe(() => log.push("bound"));
    store.$subscribe(() => log.push("detached"), { detached: true });
    return () => "";
  },
};
const shown = ref(true);
await mount({ setup: () => () => (shown.value ? h(Page) : null) }, {}, { plugins: [pinia] });
shown.value = false;
await settle();
useA(pinia).n++;
await settle();
console.log(log);
```

```text
["detached"]
```

`detached` у компоненті, який відкривають десять разів, — десять підписок. Таке місце — у додатку ([07-pinia-plugins.md](07-pinia-plugins.md)) або в самому сховищі.

## 6. `$reset`

У стилі об'єкта `$reset()` викликає `state()` знову й накладає результат. У стилі функції початкового стану **немає де взяти**, тож метод кидає помилку в розробці, а в продукті мовчки нічого не робить. Пишіть свій:

```js
setActivePinia(createPinia());
const useForm = defineStore("form", () => {
  const initial = () => ({ name: "", tags: [] });
  const data = ref(initial());
  const $reset = () => (data.value = initial());
  return { data, $reset };
});
const useBare = defineStore("bare", () => ({ n: ref(1) }));
const form = useForm();
form.data.name = "tea";
form.data.tags.push("new");
form.$reset();
console.log(JSON.stringify(form.data));
try {
  useBare().$reset();
} catch (error) {
  console.log(error.message);
}
```

```text
{"name":"","tags":[]}
🍍: Store "bare" is built using the setup syntax and does not implement $reset().
```

`initial` — функція, а не сталий об'єкт: інакше `tags.push` зіпсував би сам зразок, і другий `$reset` повернув би сміття.

Скидає `$reset` у стилі об'єкта накладанням: поля, додані пізніше поза `state`, не зникнуть.

## 7. Звідки взялася `$state`: одне дерево

Гілки всіх сховищ висять на одному `ref`. Це дає дії, яких окремі змінні не вміють: зняти знімок усього застосунку, порівняти, повернути.

```js
const pinia = createPinia();
createApp({}).use(pinia);
const useCart = defineStore("cart", () => ({ items: ref(["tea"]) }));
const useUser = defineStore("user", () => ({ name: ref("Ann") }));
useCart();
useUser();
const snapshot = JSON.stringify(pinia.state.value);
useCart().items.push("cup");
useUser().name = "Bob";
console.log(JSON.stringify(pinia.state.value));
for (const [id, state] of Object.entries(JSON.parse(snapshot))) pinia._s.get(id)?.$patch(state);
console.log(JSON.stringify(pinia.state.value));
const fresh = createPinia();
fresh.state.value = JSON.parse(snapshot);
createApp({}).use(fresh);
console.log(useUser(fresh).name);
```

```text
{"cart":{"items":["tea","cup"]},"user":{"name":"Bob"}}
{"cart":{"items":["tea"]},"user":{"name":"Ann"}}
Ann
```

Останні рядки — те, на чому тримається рендер на сервері: якщо гілка вже є, нове сховище **підхоплює** її замість власних початкових значень. Це ж пояснює загадку «я видалив сховище, а стан повернувся».

`pinia._s` — внутрішня карта сховищ; у справжньому коді замість неї тримайте власний список або додаток. Вона тут, щоб показати будову.

## 8. Що класти в стан

**Не кладіть обчислюване.** `total` поруч із `items` — два факти, які розійдуться. Це геттер.

**Кладіть просте.** Дата, `Map`, `Set` працюють у пам'яті, але втратяться при переході через JSON (сервер, збереження). Екземпляри класів, вузли DOM, з'єднання — не стан узагалі: з них не можна зробити копію.

**Велике — неглибоко.** Глибока реактивність обгортає кожен вкладений об'єкт, до якого торкнулися. Каталог на десять тисяч товарів, який лише читають і замінюють цілим, — `shallowRef`:

```js
setActivePinia(createPinia());
const make = () => Array.from({ length: 20000 }, (_, id) => ({ id, price: { value: id } }));
const stores = { ref: defineStore("deep", () => ({ goods: ref(make()) })), shallowRef: defineStore("shallow", () => ({ goods: shallowRef(make()) })) };
const time = {};
for (const [name, use] of Object.entries(stores)) {
  const store = use();
  const runs = Array.from({ length: 7 }, () => {
    store.goods = make();
    const start = performance.now();
    let sum = 0;
    for (const item of store.goods) sum += item.price.value;
    return performance.now() - start;
  });
  time[name] = runs.sort((a, b) => a - b)[3];
}
console.log("shallow is at least 3 times faster:", time.ref / time.shallowRef > 3);
const shallow = stores.shallowRef();
let updates = 0;
watch(() => shallow.goods, () => updates++, { flush: "sync" });
shallow.goods[0].price.value = 5;
shallow.goods = [...shallow.goods];
console.log("updates:", updates);
```

```text
shallow is at least 3 times faster: true
updates: 1
```

Плата: зміна всередині не помічена; потрібна заміна цілого.

**Нормалізуйте повторюване.** Один товар у трьох списках — три копії, які розійдуться. Тримайте `byId` і списки номерів ([05-stores-together.md](05-stores-together.md)).

## Ключовий приклад: поле, прив'язане до сховища

`<input v-model="…">` редагує ім'я в сховищі.

**Спосіб 1 — `v-model="profile.name"`.** Коротко. Кожна літера одразу видна всьому застосункові — шапка миготить недописаним іменем, скасувати нічого.

**Спосіб 2 — `computed` із записом через дію.** Правила в одному місці, але зміна так само миттєва.

**Спосіб 3 — чернетка.** Копія в компоненті, у сховище — за кнопкою.

```js
const useProfile = defineStore("profile", () => {
  const name = ref("Ann");
  return { name, rename: (value) => (name.value = value.trim().slice(0, 10) || name.value) };
});
const variants = {
  direct: { setup: () => ({ profile: useProfile() }), template: `<input v-model="profile.name"><button>save</button><b>{{ profile.name }}</b>` },
  action: { setup: () => { const profile = useProfile(); return { profile, name: computed({ get: () => profile.name, set: profile.rename }) }; }, template: `<input v-model="name"><button>save</button><b>{{ profile.name }}</b>` },
  draft: { setup: () => { const profile = useProfile(); const draft = ref(profile.name); return { profile, draft, save: () => profile.rename(draft.value) }; }, template: `<input v-model="draft"><button @click="save">save</button><b>{{ profile.name }}</b>` },
};
for (const [name, component] of Object.entries(variants)) {
  await mount(component, {}, { plugins: [createPinia()] });
  await type("  B", "input");
  const typing = JSON.stringify($("b").textContent);
  await click("save");
  console.log(name.padEnd(7), "while typing:", typing.padEnd(7), "after save:", JSON.stringify($("b").textContent));
}
```

```text
direct  while typing: "  B"   after save: "  B"
action  while typing: "B"     after save: "B"
draft   while typing: "Ann"   after save: "B"
```

**Урок:** недописане — не стан застосунку. Межа між чернеткою і сховищем — та сама, що між листом на столі й у скриньці.

## Кілька способів зрозуміти

- **Вікно, а не коробка.** `store.n` — погляд крізь вікно на `ref`. Розібрати — сфотографувати.
- **Гілка спільного дерева.** `pinia.state.value` — стовбур, `$state` — гілка; сховище — зручні двері до неї.
- **Журнал.** `$patch` — один запис у журналі «склали замовлення», три присвоєння — три записи, які ніхто не пов'яже.

## Передбачте

1. `watch(store.n, …)`.

*Міркування:* передано число. Потрібно `() => store.n` або `storeToRefs(store).n`.

2. `const cart = reactive({ ...useCart() })`.

*Міркування:* копія значень: нове життя, окреме від сховища.

3. `store.$patch({ items: [...store.items, x] })` у двох місцях одночасно після `await`.

*Міркування:* обидва прочитали старий масив — одне додавання загубиться. Функція читає свіже.

4. `delete store.user.name`.

*Міркування:* працює: вкладений об'єкт реактивний. `delete store.user` — ні, поле оголошене описом.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `const { n } = store` | завмерло | `storeToRefs` або `store.n` |
| `$state =` як заміна | старі поля лишилися | `$reset`, `$patch` функцією |
| `$reset` у стилі функції | помилка, у продукті — тиша | свій |
| Обчислюване в стані | розходиться | `computed` |
| `detached` у компоненті | підписки множаться | додаток |

## Шпаргалка

- `reactive` із `ref`-ів; `$state` — лише стан.
- `store.x = …` → `$patch({})` → `$patch((s) => …)`.
- `$subscribe` — раз за такт; `$patch` — одразу.
- Велике й незмінне — `shallowRef`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що з цього реактивне?

```js
setActivePinia(createPinia());
const use = defineStore("x", () => ({ a: ref(1), b: ref(2), c: ref(3) }));
const s = use();
const { a } = s;
const { b } = storeToRefs(s);
const c = () => s.c;
s.$patch({ a: 10, b: 20, c: 30 });
console.log(a, b.value, c());
```

**2.** Скільки разів спрацює підписник після трьох присвоєнь підряд?

**3.** Як видалити товар зі списку одним записом?

### Рівень 2. Розуміння

**4.** Чому дії можна брати розбиранням, а стан — ні?

**5.** Чому Pinia не вимагає мутацій, як Vuex?

**6.** Чому `$patch` зливає об'єкти, але замінює масиви?

### Рівень 3. Застосування

**7.** Напишіть `useHistory(store)`: скасувати й повторити зміни.

```js
const useHistory = (store) => {
  const copy = () => JSON.stringify(store.$state);
  const past = [];
  const future = [];
  let present = copy();
  let travelling = false;
  store.$subscribe(() => {
    if (travelling || copy() === present) return;
    past.push(present);
    future.length = 0;
    present = copy();
  }, { flush: "sync" });
  const travel = (from, to) => () => {
    if (!from.length) return;
    travelling = true;
    to.push(present);
    present = from.pop();
    store.$patch((state) => Object.assign(state, JSON.parse(present)));
    travelling = false;
  };
  return { undo: travel(past, future), redo: travel(future, past) };
};
setActivePinia(createPinia());
const store = defineStore("doc", () => ({ text: ref("") }))();
const { undo, redo } = useHistory(store);
for (const value of ["a", "ab", "abc"]) store.text = value;
undo();
undo();
console.log(store.text);
redo();
console.log(store.text);
store.text = "new";
redo();
console.log(store.text);
```

**8.** Зберігайте чернетку в `localStorage`, але не частіше, ніж раз на 30 мс.

```js
setActivePinia(createPinia());
const store = defineStore("draft", () => ({ text: ref("") }))();
const writes = [];
let timer;
store.$subscribe((_, state) => {
  clearTimeout(timer);
  timer = setTimeout(() => writes.push(state.text), 30);
});
for (const value of ["t", "te", "tea"]) {
  store.text = value;
  await sleep(5);
}
await sleep(60);
console.log(writes);
```

**9.** Чому ця підписка спричинить нескінченне коло: `store.$subscribe(() => store.$patch({ savedAt: Date.now() }))`?

### Відповіді

1. `1 20 30` — `a` — копія; `b` — той самий `ref`; `c` читає щоразу.

2. Один, у наступному такті.

3. `$patch((state) => { state.items = state.items.filter(…); })`.

4. Функція не змінюється, і вона замкнула в собі `ref`-и. Число — змінюється.

5. Вони були потрібні інструментам, щоб бачити, хто змінив. Реактивність Vue 3 і `$patch` дають це без зайвої церемонії.

6. У об'єкта ключ каже, що з чим зливати. У масиві неясно: за індексом чи додати. Бібліотека не вгадує; функція скаже точно.

7. Вивід:

   ```text
   a
   ab
   new
   ```

   Копія через JSON — проста й чесна для малого стану. Нова зміна після скасування стирає майбутнє.

8. `["tea"]` — лишився б ще запис при закритті вкладки: `pagehide` має зберегти негайно.

9. `$patch` сповіщає синхронно — підписник знову кличе `$patch`. Час збереження тримайте поза цим сховищем.
