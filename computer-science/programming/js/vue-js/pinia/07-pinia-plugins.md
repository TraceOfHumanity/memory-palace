# Додатки

Зберегти три сховища в браузері, записати в журнал кожну дію, дати всім доступ до клієнта запитів, синхронізувати вкладки. Усе це не про кошик і не про людину — це про **кожне** сховище. Додаток — функція, яку Pinia викликає раз на кожне сховище під час створення. П'ять рядків коду — і сила змінити все; тому важливо знати, що додаток бачить і коли.

Пов'язані нотатки: [04-setup-stores.md](04-setup-stores.md), [02-pinia-state.md](02-pinia-state.md), [08-pinia-ssr.md](08-pinia-ssr.md), [[Браузер — зміст]], [[Pinia — зміст]].

---

## 1. Коли й що

```js
const log = [];
const pinia = createPinia();
pinia.use(({ store, options, app, pinia: root }) => {
  log.push(`${store.$id}: state ${Object.keys(store.$state)}, actions ${Object.keys(options.actions)}, root ${root === pinia}`);
  return { createdAt: 1 };
});
log.push("plugin registered");
const useA = defineStore("a", () => ({ n: ref(0), add() {} }));
createApp({}).use(pinia);
log.push("app uses pinia");
const a = useA();
useA();
log.push(`createdAt: ${a.createdAt}, in state: ${"createdAt" in a.$state}`);
console.log(log.join("\n"));
```

```text
plugin registered
app uses pinia
a: state n, actions add, root true
createdAt: 1, in state: false
```

Факти, з яких випливає решта:

- Викликається **раз** на сховище, **після** опису: стан, дії й геттери вже є.
- Виконується в області сховища: `watch` і `$subscribe` звідси спиняться разом із ним.
- `options` — третій аргумент `defineStore` (або весь опис у стилі об'єкта): так сховище просить додаток про щось.
- Повернений об'єкт додається до сховища.
- Сховища, створені **до** `pinia.use`, додатка не отримають. І поки `app.use(pinia)` не викликано, додатки лише чекають у черзі.

Останнє — часта причина «у тесті додаток не працює»: там застосунку немає, і потрібен `createApp({}).use(pinia)`.

## 2. Додати властивість

Чого **не** можна — повернути голий об'єкт, створений зовні, і чекати, що він лишиться собою: сховище — `reactive`, і все всередині обгортається. Для клієнта запитів, маршрутизатора, екземплярів класів — `markRaw`:

```js
class Api {
  #token = "t1";
  get token() {
    return this.#token;
  }
}
const pinia = createPinia();
pinia.use(({ store }) => {
  store.wrapped = new Api();
  store.raw = markRaw(new Api());
});
createApp({}).use(pinia);
const store = defineStore("a", () => ({}))();
for (const name of ["wrapped", "raw"]) {
  try {
    console.log(name, store[name].token);
  } catch (error) {
    console.log(name, error.constructor.name);
  }
}
```

```text
wrapped TypeError
raw t1
```

Приватні поля не переживають обгортки: `this` усередині — уже не той об'єкт. Без `markRaw` половина сторонніх бібліотек ламається саме так, загадковими помилками.

## 3. Додати стан

Властивість — не стан: вона не поїде з сервера й не збережеться. Щоб додати справжній стан, його кладуть у **два** місця — у гілку й у сховище:

```js
const pinia = createPinia();
pinia.use(({ store }) => {
  if (!Object.hasOwn(store.$state, "touched")) store.$state.touched = ref(0);
  store.touched = toRef(store.$state, "touched");
  store.$onAction(({ after }) => after(() => store.touched++));
});
createApp({}).use(pinia);
const useA = defineStore("a", () => { const n = ref(0); return { n, add: () => n.value++ }; });
const a = useA();
a.add();
a.add();
console.log(a.touched, JSON.stringify(a.$state));
const next = createPinia();
next.state.value = JSON.parse(JSON.stringify(pinia.state.value));
next.use(({ store }) => {
  if (!Object.hasOwn(store.$state, "touched")) store.$state.touched = ref(0);
  store.touched = toRef(store.$state, "touched");
});
createApp({}).use(next);
console.log(useA(next).touched);
```

```text
2 {"n":2,"touched":2}
2
```

Перевірка `hasOwn` — для стану, що приїхав із сервера: без неї додаток затер би його нулем.

## 4. Зберегти в браузері

Найпотрібніший додаток, і в його наївному вигляді — п'ять вад. Почнімо з нього:

```js
pinia.use(({ store }) => {
  store.$patch(JSON.parse(localStorage.getItem(store.$id)));
  store.$subscribe(() => localStorage.setItem(store.$id, JSON.stringify(store.$state)));
});
```

1. Зберігає **все**, зокрема й жетони та сповіщення.
2. Зіпсований запис — виняток під час створення, білий екран, і F5 не допоможе.
3. Змінили форму стану — старий запис зіллється з новою й дасть суміш.
4. Переповнене сховище браузера кидає помилку посеред дії.
5. Кожна літера — повний запис.

```js
const persist = ({ storage, wait = 10, onError = () => {} }) => ({ store, options }) => {
  const settings = options.persist;
  if (!settings) return;
  const { version = 1, pick = Object.keys(store.$state), migrate = {}, check = () => true } = settings;
  const key = `app:${store.$id}`;
  const read = () => {
    const saved = JSON.parse(storage.getItem(key));
    if (!saved) return;
    let { state, version: from } = saved;
    for (; from < version; from++) {
      if (!migrate[from]) return;
      state = migrate[from](state);
    }
    return from === version && check(state) ? state : undefined;
  };
  try {
    const state = read();
    if (state) store.$patch((target) => pick.forEach((name) => name in state && (target[name] = state[name])));
  } catch (error) {
    onError(error);
    storage.removeItem(key);
  }
  let timer;
  const write = () => {
    clearTimeout(timer);
    timer = undefined;
    try {
      storage.setItem(key, JSON.stringify({ version, state: Object.fromEntries(pick.map((name) => [name, store.$state[name]])) }));
    } catch (error) {
      onError(error);
    }
  };
  store.$subscribe(() => (timer ??= setTimeout(write, wait)), { detached: true });
  addEventListener("pagehide", () => timer && write());
};

const open = (setup, options, storage) => {
  const errors = [];
  const pinia = createPinia();
  pinia.use(persist({ storage, onError: (error) => errors.push(error.name) }));
  createApp({}).use(pinia);
  return { store: defineStore("cart", setup, options)(pinia), errors };
};
localStorage.clear();
const v1 = () => ({ items: ref([]), token: ref("") });
const first = open(v1, { persist: { pick: ["items"] } }, localStorage).store;
first.items.push("tea");
first.items.push("cup");
first.token = "secret";
await sleep(30);
console.log(localStorage.getItem("app:cart"));
const v2 = () => ({ goods: ref([]) });
const options = { persist: { version: 2, migrate: { 1: ({ items }) => ({ goods: items.map((name) => ({ name, count: 1 })) }) }, check: ({ goods }) => Array.isArray(goods) } };
console.log("migrated:", JSON.stringify(open(v2, options, localStorage).store.goods));
localStorage.setItem("app:cart", "{broken");
const broken = open(v2, options, localStorage);
console.log("broken:", JSON.stringify(broken.store.goods), broken.errors, localStorage.getItem("app:cart"));
```

```text
{"version":1,"state":{"items":["tea","cup"]}}
migrated: [{"name":"tea","count":1},{"name":"cup","count":1}]
broken: [] ["SyntaxError"] null
```

Кожна вада закрита окремою частиною: `pick` — що зберігати; `try` із видаленням — зіпсоване; `version` і `migrate` — зміни форми; `onError` — переповнення; таймер і `pagehide` — частота без утрат.

Зверніть увагу: **за замовчуванням не зберігаємо нічого**. Сховище просить явно: `persist: { pick: [...] }`.

Чого не зберігати ніколи: жетони (їх прочитає будь-який скрипт на сторінці), чужі дані на спільному комп'ютері, копії сервера без терміну. Готовий додаток `pinia-plugin-persistedstate` уміє більшість із цього; тепер ви знаєте, що в нього спитати.

## 5. Кілька вкладок

Кошик у двох вкладках розійдеться. Повідомляти одна одну можна через `BroadcastChannel`; важко лише одне — не відповісти на власне відлуння:

```js
const share = (names) => ({ store }) => {
  if (!names.includes(store.$id)) return;
  const channel = new BroadcastChannel(`store:${store.$id}`);
  let receiving = false;
  channel.onmessage = ({ data }) => {
    receiving = true;
    store.$patch((state) => Object.assign(state, data));
    receiving = false;
  };
  store.$subscribe((_, state) => {
    if (!receiving) channel.postMessage(JSON.parse(JSON.stringify(state)));
  }, { detached: true, flush: "sync" });
  onScopeDispose(() => channel.close());
};
const useCart = defineStore("cart", () => ({ items: ref([]) }));
const openTab = () => {
  const pinia = createPinia();
  pinia.use(share(["cart"]));
  createApp({}).use(pinia);
  return useCart(pinia);
};
const [one, two] = [openTab(), openTab()];
one.items.push("tea");
await sleep(20);
console.log(JSON.stringify(two.items));
two.items.push("cup");
await sleep(20);
console.log(JSON.stringify(one.items));
one.$dispose();
two.$dispose();
```

```text
["tea"]
["tea","cup"]
```

`flush: "sync"` тут потрібен не для швидкості: прапорець `receiving` піднято лише на час синхронного `$patch`, і відкладений підписник уже не побачив би його.

`JSON.parse(JSON.stringify(…))` знімає реактивні обгортки: канал уміє клонувати лише прості дані.

Це копіює стан **цілком**: якщо обидві вкладки змінили одночасно, останній затре першого. Для кошика зійде; для спільного редагування — ні, там передають зміни, а не стан.

## 6. Дії під наглядом

Додаток бачить усі дії всіх сховищ: час, помилки, аналітика — в одному місці.

```js
const report = [];
const watchActions = ({ store }) => {
  store.$onAction(({ name, args, after, onError }) => {
    const label = `${store.$id}.${name}`;
    const start = performance.now();
    after(() => performance.now() - start > 15 && report.push(`slow: ${label}`));
    onError((error) => report.push(`failed: ${label} (${args.length} args) ${error.message}`));
  }, true);
};
const pinia = createPinia();
pinia.use(watchActions);
createApp({}).use(pinia);
const s = defineStore("orders", () => ({ load: () => sleep(20), pay: async () => { throw new Error("503"); } }))();
await s.load();
await s.pay("4242").catch(() => {});
console.log(report);
```

```text
["slow: orders.load", "failed: orders.pay (1 args) 503"]
```

У звіт іде **кількість** аргументів, а не вони самі: у `signIn(email, password)` аргументи — таємниця, і журнал — не місце для неї.

Другий параметр `true` означає «не знімати разом із компонентом». Без нього нагляд зник би, щойно знищиться компонент, який створив сховище першим.

## 7. Типові додатки під руку

Три маленькі, які доводиться писати найчастіше. Перший дає всім сховищам клієнта запитів, другий малює зміни в консолі, третій відкладає дію, що викликається занадто часто, — на прохання самого сховища.

```js
const withApi = (api) => () => ({ $api: markRaw(api) });
const logger = (write) => ({ store }) => {
  let before = JSON.parse(JSON.stringify(store.$state));
  store.$subscribe(({ type }, state) => {
    const now = JSON.parse(JSON.stringify(state));
    for (const name of Object.keys(now)) if (JSON.stringify(now[name]) !== JSON.stringify(before[name])) write(`${store.$id}.${name}: ${JSON.stringify(before[name])} → ${JSON.stringify(now[name])} (${type})`);
    before = now;
  }, { detached: true });
};
const debounced = ({ store, options }) => {
  for (const [name, ms] of Object.entries(options.debounce ?? {})) {
    const run = store[name];
    let timer;
    store[name] = (...args) => {
      clearTimeout(timer);
      timer = setTimeout(run, ms, ...args);
    };
  }
};
const lines = [];
const pinia = createPinia().use(withApi({ find: async (q) => `found ${q}` })).use(logger((line) => lines.push(line))).use(debounced);
createApp({}).use(pinia);
const useSearch = defineStore("search", {
  state: () => ({ result: "" }),
  actions: { async find(q) { this.result = await this.$api.find(q); } },
  debounce: { find: 10 },
});
const search = useSearch();
for (const q of ["t", "te", "tea"]) search.find(q);
await sleep(40);
console.log(lines);
```

```text
["search.result: \"\" → \"found tea\" (direct)"]
```

`$api` видно через `this` у стилі об'єкта. У сховищі-функції його ще немає: опис виконується **до** додатків. Там залежність беруть через `inject` ([04-setup-stores.md](04-setup-stores.md), §4).

Відкладена дія більше не повертає проміс: той, хто писав `await search.find()`, отримає `undefined`. Це типова ціна обгорток — вони міняють угоду, і про це слід написати в самому описі сховища.

## 8. Чого додатком не робити

- **Логіку застосунку.** «Після виходу очистити кошик» у додатку — чаклунство: причини не знайти.
- **Змінювати поведінку тихо.** Додаток, що обгортає всі дії повторами, колись повторить оплату.
- **Покладатися на порядок.** Додатки виконуються в порядку `use`; якщо другий залежить від першого — напишіть це в коді, а не сподівайтеся.

Кожен додаток множиться на кількість сховищ і їхніх змін. Глибокий `$subscribe` із `JSON.stringify` на двадцяти сховищах — відчутна ціна кожного натискання.

## Ключовий приклад: запам'ятати тему

**Спосіб 1 — у компоненті.** `onMounted` читає, `watch` пише. Тему видно лише там, де цей компонент; при завантаженні блимне світлим.

**Спосіб 2 — composable `useStorage` у сховищі.** Просто, явно, видно в самому сховищі. Для одного-двох полів — найкраще.

**Спосіб 3 — додаток.** Для десятка сховищ із версіями.

```js
const useStorage = (key, initial, { options }) => {
  const read = () => {
    const saved = localStorage.getItem(key);
    return options.includes(saved) ? saved : initial;
  };
  const value = ref(read());
  watch(value, (now) => localStorage.setItem(key, now), { flush: "sync" });
  const sync = (event) => event.key === key && (value.value = read());
  addEventListener("storage", sync);
  onScopeDispose(() => removeEventListener("storage", sync));
  return value;
};
const useTheme = defineStore("theme", () => ({ name: useStorage("theme", "light", { options: ["light", "dark"] }) }));
const visit = () => useTheme(createPinia());
localStorage.clear();
const store = visit();
store.name = "dark";
console.log(visit().name);
localStorage.setItem("theme", "<script>");
console.log(visit().name);
dispatchEvent(new StorageEvent("storage", { key: "theme" }));
console.log("other tab wrote garbage:", store.name);
```

```text
dark
light
other tab wrote garbage: light
```

Блимання жоден не лікує: скрипт застосунку виконується після першого малювання. Тему ставить крихітний скрипт у `<head>`, ще до Vue.

**Урок:** починайте з найвужчого. Додаток виправданий, коли те саме просять **багато** сховищ.

## Кілька способів зрозуміти

- **Санітарний огляд при вселенні.** Кожне нове сховище проходить через додаток раз. Хто оселився раніше — не пройшов.
- **Декоратор для сховищ.** Бере готове, додає, віддає. Сховище про це не знає.

## Передбачте

1. `pinia.use(plugin)` після першого `useCart()`.

*Міркування:* кошик без додатка, решта — з ним.

2. Додаток повернув `{ items: [] }` сховищу, що має `items`.

*Міркування:* затре: `assign(store, extensions)`. Стан у `$state` і властивість розійдуться.

3. `persist` на сервері.

*Міркування:* `localStorage` немає — помилка. Додаток має перевіряти середовище, а прочитане в браузері **після** оживлення, інакше розбіжність.

4. Збережений стан прочитано, а сервер передав свій.

*Міркування:* хто пізніший, той переміг. Вирішіть свідомо: для кошика гостя — браузер, для профілю — сервер.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Екземпляр класу без `markRaw` | `TypeError` про приватне поле | `markRaw` |
| Зберігати все | жетони, сміття | `pick` |
| Без версії | суміш старого й нового | `version`, `migrate` |
| Відлуння між вкладками | нескінченна луна | прапорець + `sync` |
| Аргументи дій у журналі | паролі в журналі | назва й кількість |

## Шпаргалка

- `pinia.use(({ store, options, app, pinia }) => …)` — раз на сховище, після опису.
- Властивість — повернути; стан — ще й у `$state`.
- Третій аргумент `defineStore` — прохання до додатка.
- `{ detached: true }`, `$onAction(…, true)`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чому в тесті без застосунку додаток не спрацював?

**2.** Як сховищу відмовитися від додатка?

**3.** Де видно `options.persist` у стилі об'єкта?

### Рівень 2. Розуміння

**4.** Чому новий стан треба покласти і в `$state`, і у сховище?

**5.** Чому `$subscribe` у додатку має `detached`?

**6.** Навіщо `pagehide`, якщо запис відкладено лише на 10 мс?

### Рівень 3. Застосування

**7.** Напишіть додаток, що в розробці попереджає про зміну стану поза діями.

```js
const strict = ({ store }) => {
  let depth = 0;
  store.$onAction(({ after, onError }) => {
    depth++;
    const leave = () => depth--;
    after(leave);
    onError(leave);
  }, true);
  store.$subscribe(({ type }) => !depth && warnings.push(`${store.$id}: ${type} outside an action`), { detached: true, flush: "sync" });
};
const warnings = [];
const pinia = createPinia();
pinia.use(strict);
createApp({}).use(pinia);
const s = defineStore("cart", () => { const n = ref(0); return { n, add: () => n.value++ }; })();
s.add();
s.n = 5;
console.log(warnings);
```

**8.** Дайте кожному сховищу `store.$dirty` — чи змінено його від створення.

```js
const dirty = ({ store }) => {
  const initial = JSON.stringify(store.$state);
  return { $dirty: computed(() => JSON.stringify(store.$state) !== initial) };
};
const pinia = createPinia();
pinia.use(dirty);
createApp({}).use(pinia);
const s = defineStore("form", () => ({ name: ref("") }))();
const seen = [s.$dirty];
s.name = "tea";
seen.push(s.$dirty);
s.name = "";
seen.push(s.$dirty);
console.log(seen);
```

**9.** Зібрали сховище зі збереженням, а в людей із минулою версією — білий екран. Що забули?

### Відповіді

1. До `app.use(pinia)` додатки стоять у черзі. Потрібен `createApp({}).use(pinia)` або `fakeApp: true`.

2. Домовтеся про поле в `options`, наприклад `{ log: false }`, і перевіряйте його в додатку.

3. Поруч зі `state` й `actions`, у тому самому описі.

4. `$state` подорожує й зберігається, а читають через сховище. `toRef` робить їх одним.

5. Сховище вперше створює компонент; прив'язана підписка померла б разом із ним.

6. З реальною паузою в сотні мілісекунд остання зміна перед закриттям губилася б — і саме її пам'ятає людина.

7. `["cart: direct outside an action"]` — для асинхронних дій межа розмита: поки дія чекає, чужа зміна теж «усередині». Досить, щоб привчити команду.

8. `[false, true, false]` — `computed` лінивий: доки ніхто не питає, порівняння не виконується.

9. Міграцію або перевірку форми: старий запис підійшов за ключем, але не за виглядом. Перевіряйте тест «відкрити з минулорічним записом».
