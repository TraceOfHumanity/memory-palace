# Дані сервера в сховищі

Список замовлень у сховищі — це **не** стан вашого застосунку. Це копія чужого, яка застаріла тієї миті, коли прийшла. Більшість складностей, які приписують сховищам, — насправді про неї: коли оновити, чи не просити двічі, що показати, поки чекаємо, як відкотити. Побудуємо такий кеш крок за кроком, щоб розуміти, що роблять готові бібліотеки й чому їх варто брати.

Пов'язані нотатки: [03-pinia-getters-and-actions.md](03-pinia-getters-and-actions.md), [05-param-changes-and-data-loading.md](../router/05-param-changes-and-data-loading.md), [08-pinia-ssr.md](08-pinia-ssr.md), [[Pinia — зміст]].

---

## 1. Два види стану

| | Стан застосунку | Копія сервера |
|---|---|---|
| Власник | ви | сервер |
| Приклад | тема, чернетка, кошик гостя | замовлення, товари, профіль |
| Чи застаріває | ні | завжди |
| Питання | хто й за яким правилом міняє | наскільки свіже, хто ще просить, що робити з помилкою |
| Інструмент | сховище | кеш запитів |

Поклавши друге в перше, ви отримуєте `orders`, `ordersLoading`, `ordersError`, `ordersLoadedAt` — і так для кожного списку. Це не стан, це **механізм**, і писати його треба раз.

## 2. Крок перший: ключ і один запит

Кожну відповідь позначимо ключем: що просили. Однакові ключі — одна відповідь і один запит у дорозі.

```js
setActivePinia(createPinia());
const calls = [];
const useQueries = defineStore("queries", () => {
  const entries = reactive({});
  const running = new Map();
  const fetchEntry = (key, load) => {
    const id = JSON.stringify(key);
    entries[id] ??= { data: undefined, error: undefined, updatedAt: 0 };
    if (!running.has(id)) {
      const task = load()
        .then((data) => Object.assign(entries[id], { data, error: undefined, updatedAt: Date.now() }))
        .catch((error) => (entries[id].error = error.message))
        .finally(() => running.delete(id));
      running.set(id, task);
    }
    return running.get(id);
  };
  return { entries, fetchEntry };
});
const queries = useQueries();
const load = (id) => async () => (calls.push(id), await sleep(5), `goods ${id}`);
await Promise.all([queries.fetchEntry(["goods", 1], load(1)), queries.fetchEntry(["goods", 1], load(1)), queries.fetchEntry(["goods", 2], load(2))]);
console.log(calls, Object.entries(queries.entries).map(([key, { data }]) => `${key}: ${data}`));
```

```text
[1, 2] ["[\"goods\",1]: goods 1", "[\"goods\",2]: goods 2"]
```

П'ять компонентів попросять той самий товар — запит один. `running` тримає проміси й тому не стан.

Ключ мусить містити **все**, від чого залежить відповідь: номер, фільтр, сторінку, мову, людину. Забули мову — побачите український опис після перемикання на англійську.

## 3. Крок другий: свіжість

Кеш, що не старіє, — брехня; кеш, що старіє миттєво, — не кеш. Домовмося: відповідь свіжа `staleTime` мілісекунд. Свіжу віддаємо без запиту; застарілу — **віддаємо одразу** й тихо оновлюємо.

```js
setActivePinia(createPinia());
let version = 0;
const calls = [];
const load = async () => (calls.push("request"), await sleep(5), `v${++version}`);
const useQueries = defineStore("queries", () => {
  const entries = reactive({});
  const ensure = async (id, loader, staleTime) => {
    entries[id] ??= { data: undefined, updatedAt: -Infinity };
    const entry = entries[id];
    if (Date.now() - entry.updatedAt < staleTime) return;
    const data = await loader();
    Object.assign(entry, { data, updatedAt: Date.now() });
  };
  return { entries, ensure };
});
const queries = useQueries();
const visit = async (label) => {
  const going = queries.ensure("list", load, 30);
  const shown = queries.entries.list.data ?? "skeleton";
  await going;
  console.log(label.padEnd(8), `${shown} → ${queries.entries.list.data}`, `requests: ${calls.length}`);
};
await visit("first");
await visit("at once");
await sleep(40);
await visit("later");
```

```text
first    skeleton → v1 requests: 1
at once  v1 → v1 requests: 1
later    v1 → v2 requests: 2
```

«Показати старе, поки оновлюємо» — найкорисніша думка всього розділу. Людина рідко помічає, що список трисекундної давності; каркас замість списку помічає завжди.

Скільки ставити? Довідник міст — година, каталог — хвилина, залишок на складі — нуль. Це рішення про **зміст**, а не про техніку.

## 4. Крок третій: composable для сторінки

```js
const calls = [];
const useQueryStore = defineStore("queries", () => {
  const entries = reactive({});
  const running = new Map();
  const refresh = (id, loader) => {
    entries[id] ??= { data: undefined, error: undefined, updatedAt: -Infinity, pending: false };
    const entry = entries[id];
    if (running.has(id)) return running.get(id);
    entry.pending = true;
    const task = (async () => {
      try {
        Object.assign(entry, { data: await loader(), error: undefined, updatedAt: Date.now() });
      } catch (error) {
        entry.error = error;
      } finally {
        entry.pending = false;
        running.delete(id);
      }
    })();
    running.set(id, task);
    return task;
  };
  const invalidate = (prefix) => Object.entries(entries).filter(([id]) => id.startsWith(JSON.stringify(prefix).slice(0, -1))).forEach(([, entry]) => (entry.updatedAt = -Infinity));
  return { entries, refresh, invalidate };
});
const useQuery = ({ key, load, staleTime = 1000 }) => {
  const store = useQueryStore();
  const id = computed(() => JSON.stringify(toValue(key)));
  const entry = computed(() => store.entries[id.value]);
  watch([id, () => entry.value?.updatedAt === -Infinity], () => {
    if (!entry.value || Date.now() - entry.value.updatedAt >= staleTime) store.refresh(id.value, () => load(toValue(key)));
  }, { immediate: true });
  return { data: computed(() => entry.value?.data), error: computed(() => entry.value?.error), pending: computed(() => entry.value?.pending ?? true) };
};
const api = async (path) => (calls.push(path), await sleep(5), `${path} #${calls.length}`);
const Goods = { props: ["id"], setup: (props) => useQuery({ key: () => ["goods", props.id], load: ([, id]) => api(`goods/${id}`) }), template: `<p>{{ data ?? "skeleton" }}</p>` };
const id = ref(1);
const pinia = createPinia();
await mount({ components: { Goods }, setup: () => ({ id }), template: `<Goods :id /><Goods :id />` }, {}, { plugins: [pinia] });
const seen = [text()];
await sleep(20);
seen.push(text());
id.value = 2;
await sleep(20);
id.value = 1;
await settle();
seen.push(text());
useQueryStore(pinia).invalidate(["goods", 1]);
await sleep(20);
seen.push(text());
console.log(seen, calls);
```

```text
["skeletonskeleton", "goods/1 #1goods/1 #1", "goods/1 #1goods/1 #1", "goods/1 #3goods/1 #3"] ["goods/1", "goods/2", "goods/1"]
```

Тут уже видно обриси справжньої бібліотеки: ключ → запис у сховищі → composable, що стежить за ключем. Компонент не знає ні про сховище, ні про прапорці.

Тонкість, на якій легко втратити вечір: `const entry = (entries[id] ??= {…})` дав би **сирий** об'єкт — значенням присвоєння є те, що праворуч, а не реактивна обгортка. Дані записалися б, а сторінка лишилася б із каркасом. Тому спершу записуємо, тоді читаємо назад крізь `entries`.

`invalidate` не видаляє, а **позначає застарілим**: сторінки, де це видно, перезапитають; решта — коли відкриють. Префікс `["goods"]` позначить усі товари разом — ось навіщо ключ складений, а не суцільний рядок.

## 5. Зміна на сервері

Після `POST` копії застаріли. Є три рівні дбайливості:

1. **Позначити застарілим** і перезапитати. Найпростіше й завжди правильно; людина бачить зміну через один запит.
2. **Записати відповідь.** Сервер повернув оновлений об'єкт — кладемо його в кеш.
3. **Оптимістично**: показати результат до відповіді й повернути, якщо не вдалося.

Третє оманливо просте. Наївний відкат — «запам'ятати весь список і повернути» — стирає все, що сталося тим часом:

```js
const server = async (id) => {
  await sleep(id === 1 ? 20 : 5);
  if (id === 1) throw new Error("conflict");
};
const variants = {
  snapshot: (items) => async (id) => {
    const before = [...items.value];
    items.value = items.value.filter((item) => item.id !== id);
    await server(id).catch(() => (items.value = before));
  },
  overlay: (items, removing) => async (id) => {
    removing.value = new Set(removing.value).add(id);
    try {
      await server(id);
      items.value = items.value.filter((item) => item.id !== id);
    } catch {
    } finally {
      const next = new Set(removing.value);
      next.delete(id);
      removing.value = next;
    }
  },
};
for (const [name, make] of Object.entries(variants)) {
  const store = defineStore(name, () => {
    const items = ref([1, 2, 3].map((id) => ({ id })));
    const removing = ref(new Set());
    return { items, removing, visible: computed(() => items.value.filter(({ id }) => !removing.value.has(id))), remove: make(items, removing) };
  })(createPinia());
  const both = Promise.all([store.remove(1), store.remove(2)]);
  const during = store.visible.map(({ id }) => id);
  await both;
  console.log(name.padEnd(8), during, "→", store.visible.map(({ id }) => id));
}
```

```text
snapshot [3] → [1, 2, 3]
overlay  [3] → [1, 3]
```

Знімок зняли до того, як зник товар 2, і невдача з товаром 1 **воскресила** другий. Накладка тримає окремо підтверджене (`items`) і намір (`removing`), а показує різницю. Скасувати намір — просто прибрати його: решти він не чіпає.

Коли оптимізм доречний? Дія майже завжди вдається, її легко відкотити, і затримка дратує: вподобайка, позначка, переставлення. Оплата — ніколи: «оплачено… ой, ні» гірше за секунду чекання.

## 6. Прибирання й живлення

Кеш росте: людина переглянула триста товарів. Записи, які ніхто не показує, треба забувати. Бібліотеки рахують, скільки компонентів стежить за ключем, і коли нуль — видаляють через кілька хвилин (`gcTime`), щоб «назад» ще був миттєвим.

Коли оновлювати без прохання?

- повернулися до вкладки (`visibilitychange`) — найпомітніше й найдешевше;
- з'явилася мережа (`online`);
- за часом — лише для того, що справді змінюється саме, і ніколи у схованій вкладці;
- сервер сказав сам (SSE, WebSocket): прийшла подія — `invalidate(ключ)`. Не намагайтеся латати кеш із події: позначити застарілим завжди правильно, латати — лише коли подія повна й упорядкована.

## 7. Взяти готове

Ми написали сто рядків і не дійшли до повторів із затримкою, скасування, сторінок, рендеру на сервері, інструментів. Це чужа робота, вже зроблена:

| | Що це |
|---|---|
| **Pinia Colada** | `useQuery`, `useMutation` поверх Pinia; стан видно в тих самих інструментах, працює разом із завантажувачами маршрутизатора |
| **TanStack Query** | те саме для багатьох фреймворків, найбільше можливостей |
| `useFetch` Nuxt | якщо ви вже там |

Вигляд — той самий, що в нашого composable:

```js
const { data, error, isPending } = useQuery({
  key: () => ["goods", props.id],
  query: ({ signal }) => api.goods(props.id, { signal }),
  staleTime: 60_000,
});
```

Після цього в сховищах лишається дивовижно мало: сесія, кошик, налаштування, чернетки. Це нормально. Сховище на три поля — ознака, що все на своїх місцях.

## Ключовий приклад: лічильник непрочитаних

Число в шапці, список на сторінці. Прочитали лист — обидва мають змінитися.

**Спосіб 1 — два запити, два стани.** Прочитали — зменшили одне, забули друге.

**Спосіб 2 — одне сховище, число — геттер від списку.** Правильно, доки список повний. Але він посторінковий: у ньому 20 листів із 300.

**Спосіб 3 — дві відповіді сервера з ключами, дія позначає обидві застарілими.**

```js
const mailbox = { unread: new Set([1, 2, 3, 40, 50]) };
const api = { page: async () => [1, 2, 3].map((id) => ({ id, unread: mailbox.unread.has(id) })), count: async () => mailbox.unread.size, read: async (id) => mailbox.unread.delete(id) };
setActivePinia(createPinia());
const useDerived = defineStore("derived", () => {
  const list = ref([]);
  return { list, count: computed(() => list.value.filter(({ unread }) => unread).length), load: async () => (list.value = await api.page()) };
});
const useKeyed = defineStore("keyed", () => {
  const cache = reactive({});
  const loaders = { "mail/page": api.page, "mail/count": api.count };
  const refresh = (prefix) => Promise.all(Object.keys(loaders).filter((key) => key.startsWith(prefix)).map(async (key) => (cache[key] = await loaders[key]())));
  return { cache, refresh, read: async (id) => (await api.read(id), refresh("mail/")) };
});
await useDerived().load();
await useKeyed().refresh("mail/");
console.log("unread on server:", mailbox.unread.size, "| derived:", useDerived().count, "| keyed:", useKeyed().cache["mail/count"]);
await useKeyed().read(1);
console.log("after reading:", useKeyed().cache["mail/count"], useKeyed().cache["mail/page"][0].unread);
```

```text
unread on server: 5 | derived: 3 | keyed: 5
after reading: 4 false
```

**Урок:** обчислювати можна лише з **повних** даних. Якщо в браузері частина — питайте того, хто має все.

## Кілька способів зрозуміти

- **Фотографія.** Копія сервера — знімок із датою. Питання не «чи правда», а «чи не застарий для цієї потреби».
- **Меню на дверях кав'ярні.** Показуємо вчорашнє, поки дописують сьогоднішнє, — а не тримаємо людей перед порожньою дошкою.
- **Дві дошки.** На одній — підтверджене, на другій — наміри. Глядач бачить накладені, і зняти намір можна, не чіпаючи решти.

## Передбачте

1. Ключ `["orders"]`, людина вийшла, увійшла інша.

*Міркування:* побачить чужі замовлення з кешу. Людина — частина ключа, або весь кеш забувають на виході.

2. `staleTime: Infinity` для залишку на складі.

*Міркування:* можна продати те, чого немає. Сервер відмовить, але людина вже розчарована.

3. `invalidate` під час запиту, що вже летить.

*Міркування:* відповідь прийде й позначить запис свіжим, хоча почата до зміни. Бібліотеки скасовують запит, який летів, і починають новий.

4. Оптимістичне **додавання**: номера від сервера ще немає.

*Міркування:* тимчасовий номер із браузера; відповідь замінить запис. Редагувати до відповіді — заборонити або чекати.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Копія сервера як власний стан | застаріває непомітно | кеш із ключем і часом |
| Неповний ключ | чужа мова, чужа людина | усе, від чого залежить |
| Відкат знімком | воскрешає інші зміни | накладка |
| Каркас на кожне оновлення | блимання | старе, поки нове в дорозі |
| Опитування у схованій вкладці | зайві запити | `visibilityState` |

## Шпаргалка

- Ключ → запис `{ data, error, updatedAt }` → composable.
- Свіже — без запиту; старе — показати й оновити.
- Після зміни: позначити → записати → оптимістично.
- У справжньому проєкті — Pinia Colada або TanStack Query.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Стан застосунку чи копія сервера: мова, список міст, чернетка, залишок, вибрані рядки?

**2.** Чому `invalidate` позначає, а не видаляє?

**3.** Що має бути в ключі сторінки пошуку?

### Рівень 2. Розуміння

**4.** Чому спільний запит тримають як проміс, а не прапорець?

**5.** Список і картка товару: після зміни ціни в картці список старий. Два розв'язки?

**6.** Чому оптимістична оплата — погана думка?

### Рівень 3. Застосування

**7.** Оптимістична вподобайка, що витримує швидкі натискання.

```js
const sent = [];
const api = async (liked) => { sent.push(liked); await sleep(10); return liked; };
const useLike = defineStore("like", () => {
  const confirmed = ref(false);
  const wanted = ref(null);
  let busy = false;
  const sync = async () => {
    if (busy) return;
    busy = true;
    while (wanted.value !== null && wanted.value !== confirmed.value) {
      try {
        confirmed.value = await api(wanted.value);
      } catch {
        break;
      }
    }
    wanted.value = null;
    busy = false;
  };
  const liked = computed(() => wanted.value ?? confirmed.value);
  return { confirmed, wanted, liked, toggle: () => ((wanted.value = !liked.value), sync()) };
});
setActivePinia(createPinia());
const like = useLike();
const first = like.toggle();
like.toggle();
like.toggle();
const during = like.liked;
await first;
console.log(during, like.liked, sent);
```

**8.** Повторюйте невдалий запит тричі з подвоєнням паузи, але не на 404.

```js
const retry = async (load, { times = 3, wait = 2 } = {}) => {
  for (let attempt = 0; ; attempt++) {
    try {
      return await load(attempt);
    } catch (error) {
      if (attempt >= times || (error.status >= 400 && error.status < 500)) throw error;
      await sleep(wait * 2 ** attempt);
    }
  }
};
const tries = { flaky: 0, missing: 0 };
console.log(await retry(async () => { if (++tries.flaky < 3) throw Object.assign(new Error(), { status: 503 }); return "ok"; }));
await retry(async () => { tries.missing++; throw Object.assign(new Error("gone"), { status: 404 }); }).catch((error) => console.log(error.message));
console.log(tries);
```

**9.** Сховище проєкту має 40 полів `xList`, `xLoading`, `xError`. План переходу?

### Відповіді

1. Застосунок; сервер; застосунок; сервер; компонент.

2. Видалення показало б каркас. Позначене старе лишається на екрані, доки не прийде нове.

3. Текст, фільтри, сортування, номер сторінки — і мова, якщо сервер від неї залежить.

4. Другий прохач має **дочекатися** тієї самої відповіді; прапорець лише скаже «зайнято».

5. Позначити застарілим `["goods"]` разом із картками або нормалізувати. Перше простіше й вистачає майже завжди.

6. Невдача трапляється, наслідок важливий, а помилкове «готово» змусить людину піти. Чесне очікування краще.

7. `true true [true]` — три натискання — один запит: важить останнє бажання, а не кожен крок. Помилка поверне до підтвердженого.

8. Вивід:

   ```text
   ok
   gone
   { flaky: 3, missing: 1 }
   ```

   4xx — наша помилка, повтор її не виправить. Повторювати `POST` можна лише з ключем повтору.

9. Поставити бібліотеку запитів поруч; переносити по одному списку, починаючи з того, де найбільше скарг на застаріле; сховище лишити для власного стану; видалити порожнє.
