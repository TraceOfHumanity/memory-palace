# Екосистема, устрій, перевірка й налагодження

Ядро Vue — компоненти й реактивність. Довкола — офіційні маршрутизатор, сховище, каркас, інструменти. Рішень менше, ніж у React, та лишаються ті самі питання: що взяти, де що лежить, як перевіряти й куди дивитися, коли зламалося.

Пов'язані нотатки: [09-vue-router.md](09-vue-router.md), [10-pinia.md](10-pinia.md), [15-ecosystem-and-architecture.md](../react-js/15-ecosystem-and-architecture.md).

## 1. Типовий набір

| Потреба | Офіційне або типове |
|---|---|
| старт і збірка | `npm create vue@latest`, Vite |
| каркас із сервером | Nuxt |
| маршрути | Vue Router |
| спільний стан | Pinia |
| дані сервера | TanStack Query, Pinia Colada |
| готові composables | VueUse |
| форми | VeeValidate, FormKit; схеми — Zod, Valibot |
| доступні віджети | Reka UI, Nuxt UI; повні набори — Vuetify, PrimeVue, Element Plus |
| переклади | vue-i18n |
| тести | Vitest, Vue Test Utils або Testing Library, Playwright |
| типи | `vue-tsc` |
| лінтер | `eslint-plugin-vue` |

Перед встановленням: чи вміє **платформа**; скільки важить; чи підтримує нинішню версію; чи легко викинути.

## 2. Теки

Малий: `components/`, `composables/`, `pages/`, `stores/`. Росте — **за справами**:

```text
src/
  app/            main.js  router.js  App.vue
  pages/          CartPage.vue
  features/
    cart/         CartList.vue  useCart.js  cart.store.js  cart.api.js  cart.test.js  index.js
    catalog/
  shared/
    ui/           AppButton.vue  AppDialog.vue
    lib/          money.js  dates.js
```

`features` беруть зі `shared`, ніколи навпаки; назовні — лише те, що в `index.js`. Видалити справу = видалити теку.

## 3. Шари

**сторінка** (що завантажити) → **компонент** (що показати) → **composable** (стан, життя) → **звичайні функції** (правила).

```js
const lineTotal = ({ price, count }) => price * count * (count >= 3 ? 0.9 : 1);
const useCart = (items) => ({
  total: computed(() => toValue(items).reduce((sum, item) => sum + lineTotal(item), 0)),
});
const CartTotal = {
  props: ["items"],
  setup: (props) => useCart(() => props.items),
  template: `<output>{{ total }}</output>`,
};
console.log(lineTotal({ price: 100, count: 3 }));
console.log(useCart([{ price: 100, count: 1 }]).total.value);
await mount(CartTotal, {
  items: [
    { price: 100, count: 3 },
    { price: 50, count: 1 },
  ],
});
console.log(text());
```

```text
270
100
320
```

Три рівні — три прості перевірки. Правило знижки не знає про Vue.

## 4. Тести

```js
import { mount } from "@vue/test-utils";
import { expect, it } from "vitest";
import Stepper from "./Stepper.vue";

it("asks to stop at the limit", async () => {
  const wrapper = mount(Stepper, { props: { modelValue: 2, max: 2 } });
  await wrapper.get("button").trigger("click");
  expect(wrapper.emitted("limit")).toHaveLength(1);
  expect(wrapper.text()).toContain("2");
});
```

- `trigger`, `setValue`, `setProps` повертають проміс `nextTick`: **чекайте** їх.
- Перевіряйте договір: пропси та дії → текст і події. Не `wrapper.vm.внутрішнє`.
- Pinia — свіжа щоразу; маршрутизатор — з `createMemoryHistory`; мережа — MSW.
- `shallowMount` ховає помилки складання: беріть рідко.

Докладно — [Vitest — зміст](../../testing/vitest/Vitest%20—%20зміст.md), [Playwright — зміст](../../testing/playwright/Playwright%20—%20зміст.md).

## 5. Повідомлення й причини

| Повідомлення | Причина |
|---|---|
| `Property "x" was accessed during render but is not defined` | помилка в назві або не повернуто з `setup` |
| `Failed to resolve component: X` | не імпортовано; веб-компонент — `isCustomElement` |
| `Extraneous non-props attributes` | кілька коренів: куди класти атрибути? |
| `… is called when there is no active component instance` | хук після `await` чи в обробнику |
| `Invalid watch source` | передано значення: потрібен геттер |
| `Set operation on key … failed: target is readonly` | запис у пропс або `readonly` |
| `Maximum recursive updates exceeded` | зміна стану в рендері чи спостерігач міняє своє джерело |
| `injection "x" not found` | немає предка з `provide` |
| `Hydration … mismatch` | сервер і браузер намалювали різне |
| `Vue received a Component that was made a reactive object` | компонент у `ref`: `shallowRef`, `markRaw` |

```js
const show = async (component) => {
  try {
    await mount(component);
  } catch (error) {
    console.log("error:", error.message);
  }
};
await show({ template: `<p>{{ usr }}</p>` });
await show({ template: `<MyThing />` });
await show({ setup: () => ({ view: ref({ template: "x" }) }), template: `<component :is="view" />` });
```

```text
warning: [Vue warn]: Property "usr" was accessed during render but is not defined on instance. 
warning: [Vue warn]: Failed to resolve component: MyThing
warning: [Vue warn]: Vue received a Component that was made a reactive object. This can lead to unnecessary performance overhead and should be avoided by marking the component with `markRaw` or using `shallowRef` instead of `ref`. 
```

## 6. Екран не оновлюється

Порядок пошуку:

1. **Дані змінилися?** DevTools чи `console.log(toRaw(x))`.
2. **Це реактивне?** Не звичайна `let`, не копія після розбирання.
3. **Хто читає?** Шаблон, `computed` — чи прочитано раз у `setup`.
4. **Мілке?** `shallowRef` і зміна всередині.
5. **Повз обгортку?** Змінено оригінал.
6. **`key`?** Компонент перевикористано зі старим станом.
7. **Ще рано?** DOM — після `nextTick`.

## 7. Безпека й доступність

Правила ті самі, що й скрізь: [13-security-and-accessibility.md](../react-js/13-security-and-accessibility.md). Особливе для Vue:

- `{{ }}` екранує, `v-html` — ні.
- **Ніколи не беріть шаблон від користувача**: `template: userText` — це виконання чужого коду. Так само небезпечно монтувати Vue на вузол, у який сервер уже вписав чужий текст: `{{ … }}` усередині нього виконається.
- `:href="userUrl"` перевіряйте: Vue **не блокує** `javascript:`.

```js
globalThis.hacked = false;
await mount({ setup: () => ({ url: "javascript:hacked=true" }), template: `<a :href="url">x</a>` });
$("a").click();
await sleep(20);
console.log("unchecked:", hacked);
hacked = false;
const safe = (value) =>
  ["http:", "https:"].includes(URL.parse(value, location.origin)?.protocol) ? value : undefined;
await mount({ setup: () => ({ url: safe("javascript:hacked=true") }), template: `<a :href="url">x</a>` });
$("a").click();
await sleep(20);
console.log("checked:  ", hacked);
```

```text
unchecked: true
checked:   false
```

## 8. Перед випуском

- `errorHandler` надсилає звіт; межі помилок довкола великих частин.
- `vue-tsc`, лінтер і тести в CI.
- Порожній, завантажувальний і хибний вигляд у кожного списку.
- Маршрути — ліниві; сервер віддає `index.html`.
- `Tab` крізь головний сценарій; телефон, повільна мережа, подвійний клік.
- Секретів у `VITE_…` немає: усе це публічне.
- Стара вкладка переживає нове розгортання (`router.onError`).

## Кілька способів зрозуміти

**1. Конструктор з інструкцією.** Офіційні частини підходять одна до одної без підпилювання. Чужу беріть, коли своєї немає.

**2. Лікар.** Симптом один — «не оновлюється», причин сім. Ідіть списком, а не навмання.

### Ключовий приклад: дані сервера для трьох компонентів — трьома способами

```js
let requests = 0;
let price = 50;
const api = async () => (requests++, await sleep(10), price);
const run = async (name, use, plugins = []) => {
  requests = 0;
  price = 50;
  const Price = { setup: use, template: `<b>{{ data }} </b>` };
  let refresh;
  const Root = {
    setup() {
      refresh = use().refresh;
      return () => [h(Price), h(Price), h(Price)];
    },
  };
  await mount(Root, {}, { plugins });
  await sleep(30);
  price = 45;
  await refresh();
  await nextTick();
  console.log(name.padEnd(6), text().trim(), "| requests:", requests);
};
await run("own", () => {
  const data = ref();
  const refresh = async () => (data.value = await api());
  onMounted(refresh);
  return { data, refresh };
});
const usePrice = defineStore("price", () => {
  const data = ref();
  const refresh = async () => (data.value = await api());
  refresh();
  return { data, refresh };
});
await run(
  "store",
  () => {
    const store = usePrice();
    return { ...storeToRefs(store), refresh: store.refresh };
  },
  [createPinia()],
);
const cache = new Map();
const useQuery = (key, load) => {
  if (!cache.has(key)) {
    const data = shallowRef();
    let going;
    const refresh = () => (going ??= load().then((value) => ((data.value = value), (going = undefined))));
    cache.set(key, { data, refresh });
    refresh();
  }
  return cache.get(key);
};
await run("query", () => useQuery("price", api));
```

```text
own    505050 | requests: 5
store  454545 | requests: 2
query  454545 | requests: 2
```

- **Кожен сам** — п'ять запитів, а оновлення побачив лише той, хто просив.
- **Сховище** ✓ — один запит на всіх і ще один на оновлення; та коли дані застаріли, вирішуєте ви.
- **Кеш за ключем** ✓ — так само, для будь-якого ключа. Бібліотека запитів додасть термін придатності, повтори, скасування.

**Урок:** дані сервера — не ваш стан, а **позичена копія**. Потрібен той, хто стежить за її свіжістю.

### Передбачте

1. Тест: `trigger("click")` без `await`, далі `expect(text)`. 2. `console.log(state)` показує `Proxy(Object)`. 3. `ref`, якого немає в DevTools сховища.

*Міркування:* 1 — старий текст. 2 — це обгортка; `toRaw(state)`. 3 — не повернуто з `defineStore`.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| бібліотека на кожну дрібницю | вага, чужі помилки | VueUse, платформа |
| правила в шаблоні | не перевірити | звичайні функції |
| тест на `wrapper.vm` | ламається від переписування | видимий результат |
| попередження в консолі «потім» | справжні помилки губляться | нуль попереджень |
| шаблон із чужого тексту | виконання коду | лише дані |

## Шпаргалка

```text
Vite · Router · Pinia · VueUse · Query · Vitest · vue-tsc   (із сервером — Nuxt)
features/* → shared/*
сторінка → компонент → composable → функція
не оновлюється: змінилося? реактивне? хто читає? мілке? оригінал? key? nextTick?
```

## Задачі для закріплення

### Рівень 1

**1.** Знайдіть причину: `const { user } = storeToRefs(store); user.name` — `undefined`.

**2.** `Failed to resolve component: router-link`.

**3.** Чому попередження про `key` немає, а рядки плутаються?

**4.** Перевірте composable без компонента.

```js
const useTotal = (l) => computed(() => toValue(l).reduce((a, b) => a + b, 0));
const l = ref([1, 2]),
  t = useTotal(l);
l.value.push(3);
console.log(t.value);
```

### Рівень 2

**5.** Мініатюрний `mount` для тесту з подіями.

```js
const mini = (C, props = {}) => {
  const e = {};
  const el = document.createElement("div");
  const on = Object.fromEntries(
    (C.emits ?? []).map((n) => [`on${n[0].toUpperCase()}${n.slice(1)}`, (...a) => (e[n] ??= []).push(a)]),
  );
  createApp(C, { ...props, ...on }).mount(el);
  return { el, e };
};
const { el, e } = mini(
  { props: ["a"], emits: ["pick"], template: `<button @click="$emit('pick', a)">x</button>` },
  { a: 5 },
);
el.querySelector("button").click();
console.log(e.pick);
```

**6.** Чому це діра: `createApp({ template: "<p>" + comment + "</p>" })`?

```js
const comment = "{{ 6 * 7 }}";
await mount({ template: "<p>" + comment + "</p>" });
console.log(text());
```

**7.** Екран показує старе після `list.value[0].done = true`, де `list = shallowRef([...])`.

```js
const l = shallowRef([{ d: false }]);
await mount({ setup: () => ({ l }), template: `{{ l[0].d }}` });
l.value[0].d = true;
await nextTick();
const a = text();
l.value = l.value.map((x) => ({ ...x }));
await nextTick();
console.log(a, text());
```

### Рівень 3

**8.** Новий проєкт: внутрішня адмінка. Набір і перші три рішення?

**9.** У проєкті 90 попереджень у консолі. Чи витрачати час?

### Відповіді

1. `user` — `ref`: у скрипті `user.value.name`.

2. Не викликано `app.use(router)` або тест монтує компонент без маршрутизатора: додайте додаток чи заглушку.

3. Ключ є, та це індекс. Потрібен ідентифікатор даних.

4. `6`

5. `[[5]]`

6. `42`

   Чужі дужки стали **кодом**. Текст передають даними: `{{ comment }}`.

7. `false true`

8. `create vue` з TypeScript, Router, Pinia, Vitest; готовий набір віджетів; TanStack Query для даних. Рішення: теки за справами, один стиль компонентів, перевірка типів у CI.

9. Так, по кілька на день. Серед них — справжні помилки (загублений зв'язок, розбіжність типів), і поки їх 90, нової ніхто не помітить.
