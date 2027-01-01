# Адреса як сховище стану

Відфільтрували товари: «чай, до 200, за ціною, друга сторінка» — і надіслали посилання. Друг відкрив і бачить усе підряд. Фільтр жив у пам'яті вашої вкладки. Якщо ж покласти його в `?q=tea&max=200&sort=price&page=2`, безплатно з'являються посилання, закладки, «назад», нова вкладка й підтримка («надішліть адресу» замість «що ви натискали?»). Натомість доведеться поводитися з адресою як з **чужим текстом**, а не як зі змінною.

Пов'язані нотатки: [02-route-matching.md](02-route-matching.md), [05-param-changes-and-data-loading.md](05-param-changes-and-data-loading.md), [url.md](../../browser/url.md), [02-pinia-state.md](../pinia/02-pinia-state.md), [[Vue Router — зміст]].

---

## 1. Де чому місце

| Стан | Місце | Чому |
|---|---|---|
| який товар | шлях `/goods/7` | це **що** показуємо |
| фільтр, сортування, сторінка, вкладка | запит `?…` | це **як** показуємо |
| розділ на сторінці | `#reviews` | куди прокрутити |
| звідки прийшли, позиція прокрутки | `history.state` | стосується запису історії, не діляться |
| кошик, користувач | сховище | однакове для всіх адрес |
| відкрите меню, фокус | компонент | миттєве |
| чернетка, пошта, токен | **не** адреса | адреса потрапляє в журнали, історію, заголовок `Referer` |

Межа між шляхом і запитом проста: приберіть — і сторінка лишиться тією самою за змістом? Тоді це запит.

## 2. Запит — це рядки, масиви й `null`

```js
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: {} }] });
for (const url of ["/?page=2&tag=new&tag=sale", "/?tag=new", "/?open", "/?open=", "/?q=a+b%26c", "/?max=abc"]) {
  console.log(url.padEnd(28), JSON.stringify(router.resolve(url).query));
}
for (const query of [{ page: 2, draft: undefined, open: null, empty: "", tag: ["a", "b"] }, { on: true, off: false }]) {
  console.log(router.resolve({ path: "/", query }).fullPath);
}
```

```text
/?page=2&tag=new&tag=sale    {"page":"2","tag":["new","sale"]}
/?tag=new                    {"tag":"new"}
/?open                       {"open":null}
/?open=                      {"open":""}
/?q=a+b%26c                  {"q":"a b&c"}
/?max=abc                    {"max":"abc"}
/?page=2&open&empty=&tag=a&tag=b
/?on=true&off=false
```

Пастки видно одразу:

- `tag` — то рядок, то масив, залежно від **кількості**. `route.query.tag.includes("new")` працює в обох випадках, але в рядка це пошук підрядка: `"newest"` теж підійде.
- `?open` дає `null`, `?open=` — порожній рядок.
- `undefined` зникає — зручно прибирати параметр; `false` стає словом `"false"`, а це істинний рядок.
- `max=abc` прийшло без жодних заперечень.

Отже, запит — **вхідні дані від незнайомця**: людина редагує адресу руками, старі посилання живуть роками. Його розбирають і перевіряють, як тіло запиту на сервері.

## 3. Схема: розібрати й скласти

Усе про фільтр — в одному місці: як прочитати, що за замовчуванням, як записати.

```js
const int = (fallback, { min = -Infinity, max = Infinity } = {}) => ({
  read: (raw) => (/^-?\d+$/.test(raw ?? "") ? Math.min(max, Math.max(min, Number(raw))) : fallback),
  write: (value) => (value === fallback ? undefined : String(value)),
});
const oneOf = (options, fallback = options[0]) => ({
  read: (raw) => (options.includes(raw) ? raw : fallback),
  write: (value) => (value === fallback ? undefined : value),
});
const string = (fallback = "") => ({ read: (raw) => raw ?? fallback, write: (value) => (value === fallback ? undefined : value) });
const list = () => ({ read: (raw, all) => all, write: (value) => (value.length ? value : undefined) });
const schema = { q: string(), max: int(1000, { min: 0 }), sort: oneOf(["name", "price"]), page: int(1, { min: 1 }), tag: list() };

const parse = (query) =>
  Object.fromEntries(Object.entries(schema).map(([key, { read }]) => {
    const all = [query[key] ?? []].flat().filter((item) => item !== null);
    return [key, read(all[0], all)];
  }));
const format = (state) => Object.fromEntries(Object.entries(schema).map(([key, { write }]) => [key, write(state[key])]));

const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: {} }] });
for (const url of ["/", "/?q=tea&max=200&sort=price&page=2&tag=new", "/?max=abc&sort=hack&page=-5&page=3"]) {
  const state = parse(router.resolve(url).query);
  console.log(JSON.stringify(state), "→", router.resolve({ path: "/", query: format(state) }).fullPath);
}
```

```text
{"q":"","max":1000,"sort":"name","page":1,"tag":[]} → /
{"q":"tea","max":200,"sort":"price","page":2,"tag":["new"]} → /?q=tea&max=200&sort=price&page=2&tag=new
{"q":"","max":1000,"sort":"name","page":1,"tag":[]} → /
```

Дві властивості, заради яких це робилося:

1. **Читання ніколи не падає.** Зіпсоване значення стає типовим — не порожнім екраном.
2. **Типові значення не пишуться.** `/` коротше й краще за `/?q=&max=1000&sort=name&page=1`. І в однієї сторінки — одна адреса.

## 4. Двобічний зв'язок

Тепер зв'яжемо поле з адресою. Найпростіше — `computed` із читанням і записом: джерело правди одне, копії немає.

```js
const useQuery = (name, fallback = "") => {
  const route = useRoute();
  const router = useRouter();
  return computed({
    get: () => route.query[name] ?? fallback,
    set: (value) => router.replace({ query: { ...route.query, [name]: value === fallback ? undefined : value } }),
  });
};
const Page = { setup: () => ({ sort: useQuery("sort", "name"), view: useQuery("view", "list") }), template: `<button @click="sort = 'price'">sort</button><button @click="sort = 'price'; view = 'grid'">both</button>{{ sort }} {{ view }}` };
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: Page }] });
for (const label of ["sort", "both"]) {
  await router.push("/?page=2");
  await mount({ template: `<RouterView />` }, {}, { plugins: [router] });
  await click(label);
  await sleep(5);
  console.log(label, router.currentRoute.value.fullPath);
  await router.push("/");
}
```

```text
sort /?page=2&sort=price
both /?page=2&view=grid
```

`sort` спрацював, а `both` **загубив** сортування. Чому? Перехід асинхронний: друге присвоєння прочитало `route.query` ще без `sort` і переписало все. До того ж перший перехід скасовано.

Ліки — накопичити зміни й записати раз:

```js
const createQueryWriter = (router) => {
  let pending;
  return (patch, { push = false } = {}) => {
    if (pending) return Object.assign(pending, patch);
    pending = { ...patch };
    queueMicrotask(() => {
      const query = { ...router.currentRoute.value.query, ...pending };
      pending = undefined;
      router[push ? "push" : "replace"]({ query });
    });
  };
};
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: {} }] });
await router.push("/?page=2");
const write = createQueryWriter(router);
write({ sort: "price" });
write({ view: "grid", page: undefined });
await sleep(5);
console.log(router.currentRoute.value.fullPath);
```

```text
/?sort=price&view=grid
```

Тут же видно правило, яке забувають: **зміна фільтра скидає сторінку**. Людина на сьомій сторінці обрала «до 200», знайшлося 5 товарів — і бачить порожнечу.

## 5. Поле пошуку: адреса не встигає за пальцями

Якщо прив'язати поле прямо до адреси, кожна літера — перехід. Історія, вартові, запити. Тому поле має **свою** копію, а адреса отримує її із затримкою. З'являються два джерела, і потрібне правило, хто головний:

```js
const useSearch = (name, ms = 30) => {
  const route = useRoute();
  const router = useRouter();
  const draft = ref(route.query[name] ?? "");
  let timer;
  const save = () => {
    clearTimeout(timer);
    if (draft.value !== (route.query[name] ?? "")) router.replace({ query: { ...route.query, [name]: draft.value || undefined, page: undefined } });
  };
  watch(draft, () => {
    clearTimeout(timer);
    timer = setTimeout(save, ms);
  });
  watch(() => route.query[name] ?? "", (value) => {
    if (value !== draft.value) draft.value = value;
  });
  onScopeDispose(() => clearTimeout(timer));
  return { draft, save };
};
const Page = { setup: () => useSearch("q"), template: `<form @submit.prevent="save"><input v-model="draft"></form>` };
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: Page }] });
const moves = [];
router.afterEach((to) => moves.push(to.fullPath));
await router.push("/?page=3");
await mount({ template: `<RouterView />` }, {}, { plugins: [router] });
for (const value of ["t", "te", "tea"]) await type(value, "input");
await sleep(60);
console.log(moves);
await router.push("/?q=cup");
await settle();
console.log($("input").value);
```

```text
["/?page=3", "/?q=tea"]
cup
```

Три літери — один перехід. Адреса змінилася ззовні («назад», посилання) — поле підхопило. Enter зберігає негайно, не чекаючи таймера.

`onScopeDispose` тут обов'язковий: людина набрала й одразу клацнула на товар. Без нього таймер спрацював би вже на сторінці товару й додав їй `?q=tea`.

## 6. `push` чи `replace`

Питання не технічне, а людське: **чи очікує людина, що «назад» поверне саме це?**

- Друкування в полі, повзунок — `replace`. Ніхто не хоче повертатися по літері.
- Номер сторінки, вкладка, вибір категорії — `push`. Це окремі кроки.
- Відкрите вікно, де на телефоні тиснуть «назад», щоб закрити, — `push`, а кнопка «закрити» робить `back()`.

Компроміс для пошуку: перша літера — `push` (щоб «назад» повернув до списку без пошуку), решта — `replace`.

## 7. `history.state`: те, що не діляться

До запису історії можна прикріпити дані, не показуючи їх в адресі. Вони переживуть оновлення сторінки й «назад», але не потраплять у надіслане посилання.

```js
const router = createRouter({ history: createWebHistory(), routes: [{ path: "/list", component: { template: "list" } }, { path: "/goods/:id", component: { template: "goods" } }, { path: "/:rest(.*)*", component: { template: "-" } }] });
await router.push("/list?sort=price");
await router.push({ path: "/goods/7", state: { from: "/list?sort=price" } });
console.log(history.state.from);
await router.push("/list");
router.back();
await sleep(60);
console.log(location.pathname, history.state.from);
```

```text
/list?sort=price
/goods/7 /list?sort=price
```

Придатне для «повернутися до результатів» і для вікна поверх списку ([03-views-and-links.md](03-views-and-links.md)). Дані мають бути простими: їх **клонують**, функції й реактивні об'єкти спричинять помилку. І це підказка, а не істина: прямий захід не матиме жодного `state`.

## 8. Чи є куди «назад»

Кнопка «← До списку» часто робить `router.back()`. Для людини, яка прийшла за прямим посиланням, це вихід **із сайту**. Маршрутизатор записує в `history.state` сусідів: `back` — попередня адреса **вашого** застосунку або `null`.

```js
const routes = ["/list", "/goods/7", "/:rest(.*)*"].map((path) => ({ path, component: { template: "-" } }));
const router = createRouter({ history: createWebHistory(), routes });
const goBack = async (fallback) => {
  if (history.state?.back) {
    router.back();
    await sleep(40);
  } else {
    await router.replace(fallback);
  }
  return router.currentRoute.value.fullPath;
};
await router.replace("/goods/7");
console.log("direct visit:", history.state.back, "→", await goBack("/list"));
await router.push("/list?page=3");
await router.push("/goods/7");
console.log("from the list:", history.state.back, "→", await goBack("/list"));
```

```text
direct visit: null → /list
from the list: /list?page=3 → /list?page=3
```

Другий випадок повернув і фільтр: справжнє «назад» завжди краще за посилання на голий список. Перший — запасний шлях, і там `replace`, щоб «назад» браузера не повернув на товар.

## 9. Складні значення

Чи можна покласти в адресу об'єкт? `?filter=%7B%22price%22%3A…` — JSON у закодованому вигляді працює, але:

- адресу не прочитати й не виправити руками;
- зміна порядку ключів дає іншу адресу тієї самої сторінки;
- розбір кидає виняток на зіпсованому тексті;
- довгі адреси (кілька тисяч символів) обрізають сервери й месенджери.

Краще пласкі назви: `?price.min=10&price.max=200`. А якщо стан справді великий (дошка, схема), збережіть його на сервері й покладіть в адресу номер: `/boards/8fa2`.

Формат усього запиту можна замінити: `createRouter({ parseQuery, stringifyQuery })` приймає власні функції, наприклад для `a[]=1&a[]=2`, якого чекає сервер. Це змінює **всі** адреси застосунку; для одного параметра досить схеми з §3.

## Ключовий приклад: каталог із фільтрами

Фільтр у трьох місцях одночасно: у формі, в адресі, у списку. Хто головний?

**Спосіб 1 — головний `ref`, адреса — копія.** `watch(filter, пиши в адресу)`. «Назад» змінює адресу, а фільтр — ні.

**Спосіб 2 — дві синхронізації.** `watch` туди й `watch` назад. Працює, доки вони не почнуть ганятися один за одним.

**Спосіб 3 — головна адреса.** Стан — `computed` від `route.query`; зміна — перехід. Копії немає, розходитися нічому.

```js
const goods = [["tea", 50], ["cup", 120], ["tea set", 900], ["teapot", 180]].map(([name, price]) => ({ name, price }));
const useFilter = {
  "ref first": () => {
    const route = useRoute();
    const router = useRouter();
    const max = ref(Number(route.query.max ?? 1000));
    watch(max, (value) => router.push({ query: { max: value } }));
    return { max, set: (value) => (max.value = value) };
  },
  "address first": () => {
    const route = useRoute();
    const router = useRouter();
    return { max: computed(() => Number(route.query.max ?? 1000)), set: (value) => router.push({ query: { max: value } }) };
  },
};
for (const [name, use] of Object.entries(useFilter)) {
  const Page = {
    setup() {
      const { max, set } = use();
      return { set, found: computed(() => goods.filter(({ price }) => price <= max.value).map((item) => item.name)) };
    },
    template: `<button @click="set(200)">cheap</button><p>{{ found.join() }}</p>`,
  };
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: Page }] });
  await router.push("/");
  await mount({ template: `<RouterView />` }, {}, { plugins: [router] });
  await click("cheap");
  await sleep(5);
  router.back();
  await sleep(10);
  console.log(name.padEnd(14), router.currentRoute.value.fullPath, $("p").textContent);
}
```

```text
ref first      / tea,cup,teapot
address first  / tea,cup,tea set,teapot
```

Перший спосіб показує відфільтроване під адресою без фільтра: посилання бреше.

**Урок:** у кожного стану один власник. Якщо стан є в адресі, власник — адреса, а решта обчислюється.

## Кілька способів зрозуміти

- **Квитанція.** Адреса — запис усього, що потрібно, аби відтворити екран. Забули рядок — не відтворите.
- **Вхід функції.** Запит — аргументи командного рядка сторінки: текст, який треба розібрати, перевірити й доповнити типовими значеннями.
- **Спільна змінна з затримкою.** Запис в адресу — повідомлення, а не присвоєння: прочитати одразу після запису ще зарано.

## Передбачте

1. `router.push({ query: { page: 2 } })` на `/?sort=price`.

*Міркування:* `/?page=2`: запит замінюють, а не доповнюють.

2. `route.query.page + 1`, де `?page=2`.

*Міркування:* `"21"`: рядок.

3. `router.replace({ query: route.query })`.

*Міркування:* нічого: адреса та сама, невдача `duplicated`.

4. `/?q=tea#reviews` і `push({ query: { q: "cup" } })`.

*Міркування:* `#reviews` зникне: `hash` не успадковується. Потрібен — передайте.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `{ query: { page } }` без `...route.query` | інші фільтри зникли | злити |
| Два записи підряд | перший загублено | один перехід |
| Фільтр без скидання сторінки | порожній список | `page: undefined` |
| `if (query.flag)` для `"false"` | завжди істина | `=== "true"` або наявність |
| Пошта чи токен в адресі | журнали, `Referer`, історія | тіло запиту, сховище |

## Шпаргалка

- Шлях — що, запит — як, `state` — звідки.
- Схема: `read` не падає, `write` пропускає типове.
- Адреса головна → `computed`; поле пошуку → копія із затримкою.
- Друк — `replace`, кроки — `push`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що в `query` для `/?a=1&a=2&b`?

**2.** Як прибрати один параметр, лишивши решту?

**3.** Куди покласти: мову сторінки, номер замовлення, «прийшов із пошуку»?

### Рівень 2. Розуміння

**4.** Чому `tag.includes("new")` небезпечне, коли тег один?

**5.** Чому типові значення не пишуть в адресу?

**6.** Навіщо `onScopeDispose` у пошуку з затримкою?

### Рівень 3. Застосування

**7.** Напишіть `useQueryState(schema)`: усі поля реактивні, кілька присвоєнь — один перехід.

```js
const field = (read, fallback) => ({ read: (raw) => (raw == null ? fallback : read(raw, fallback)), fallback });
const number = (fallback) => field((raw) => (Number.isFinite(Number(raw)) ? Number(raw) : fallback), fallback);
const word = (fallback) => field(String, fallback);
const useQueryState = (schema) => {
  const route = useRoute();
  const router = useRouter();
  let pending;
  const flush = () => {
    const query = { ...route.query, ...pending };
    pending = undefined;
    router.push({ query, hash: route.hash });
  };
  return reactive(Object.fromEntries(Object.entries(schema).map(([name, { read, fallback }]) => [name, computed({
    get: () => read([route.query[name]].flat()[0]),
    set: (value) => {
      if (!pending) queueMicrotask(flush);
      (pending ??= {})[name] = value === fallback ? undefined : String(value);
    },
  })])));
};
let state;
const Page = { setup: () => ((state = useQueryState({ page: number(1), sort: word("name") })), { state }), template: `{{ state }}` };
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: Page }] });
await router.push("/?page=x&utm=mail#top");
await mount({ template: `<RouterView />` }, {}, { plugins: [router] });
console.log(text().replace(/\s+/g, ""));
state.page = 3;
state.sort = "price";
await sleep(5);
console.log(router.currentRoute.value.fullPath);
state.page = 1;
await sleep(5);
console.log(router.currentRoute.value.fullPath);
```

**8.** Посилання «наступна сторінка» — кнопка чи `RouterLink`?

```js
const Pager = { setup: () => { const route = useRoute(); return { link: (page) => ({ query: { ...route.query, page: page === 1 ? undefined : page } }) }; }, template: `<RouterLink v-for="n in 3" :to="link(n)">{{ n }}</RouterLink>` };
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: Pager }] });
await router.push("/?sort=price");
await mount({ template: `<RouterView />` }, {}, { plugins: [router] });
console.log([...document.querySelectorAll("a")].map((a) => a.getAttribute("href")));
```

**9.** Чому після `state.page = 3; console.log(state.page)` виведеться старе?

### Відповіді

1. `{ a: ["1", "2"], b: null }`.

2. `router.replace({ query: { ...route.query, tag: undefined } })`: `undefined` не пишеться.

3. Мову — у шлях (`/uk/…`), номер — у шлях, «звідки» — у `state`.

4. Це рядок, і пошук буде підрядком: `"renewed"` пройде. Спершу `[tag].flat()`.

5. Одна сторінка — одна адреса: коротше, краще для кешу, активних посилань і порівняння. До того ж змінивши типове згодом, ви зміните його й для старих посилань — інколи це вада, тоді пишіть явно.

6. Таймер переживе сторінку й змінить адресу наступної.

7. Вивід:

   ```text
   {"page":1,"sort":"name"}
   /?page=3&utm=mail&sort=price#top
   /?utm=mail&sort=price#top
   ```

   Чужі параметри (`utm`) і `#top` збережено: адреса спільна, і стирати не своє не можна.

8. `["/?sort=price", "/?sort=price&page=2", "/?sort=price&page=3"]` — посилання: відкриється в новій вкладці, і робот пошуковика дійде до наступних сторінок. Активним стане кожне (запит не порівнюється) — поточну позначте самі.

9. Значення — функція адреси, а вона зміниться після переходу. Це плата за одного власника; якщо потрібно негайно, тримайте чернетку.
