# Composition API — зміст

Функції, з яких складають логіку компонентів Vue: стан, похідні значення, спостерігачі, життєвий цикл, зв'язок між компонентами. Те, що в React зветься хуками, — з однією великою різницею: `setup` виконується **раз**, тож порядок викликів і списки залежностей не потрібні.

Загальний курс — [Vue — зміст](../Vue%20—%20зміст.md).

## Порядок вивчення

**Стан**

- [01-setup.md](01-setup.md) — **setup**: що виконується раз, `<script setup>`, що бачить шаблон
- [02-ref.md](02-ref.md) — **ref**: коробка зі значенням, `.value`, розгортання
- [03-reactive.md](03-reactive.md) — **reactive**: обгортка об'єкта, `readonly`, `markRaw`, ідентичність
- [04-computed.md](04-computed.md) — **computed**: кеш, лінивість, запис, стабільність
- [07-to-refs.md](07-to-refs.md) — **toRef, toRefs**: не втратити зв'язок: `toValue`, `unref`
- [08-shallow-and-custom-ref.md](08-shallow-and-custom-ref.md) — **shallowRef, customRef**: мілка реактивність, `triggerRef`, власна коробка

**Дії та час**

- [05-watch.md](05-watch.md) — **watch**: джерело, `immediate`, `deep`, прибирання, перегони
- [06-watch-effect.md](06-watch-effect.md) — **watchEffect**: самостійне стеження, `flush`, `await`
- [09-lifecycle.md](09-lifecycle.md) — **життєвий цикл**: `onMounted`, `onUpdated`, `onUnmounted`, порядок
- [10-lifecycle-extra.md](10-lifecycle-extra.md) — **решта хуків життя**: `KeepAlive`, помилки, налагодження, сервер
- [11-next-tick.md](11-next-tick.md) — **nextTick**: черга оновлень, коли DOM готовий

**Зв'язок між компонентами**

- [12-template-refs.md](12-template-refs.md) — **useTemplateRef**: вузли, `defineExpose`, списки
- [13-props-and-emits.md](13-props-and-emits.md) — **defineProps, defineEmits**: дані вниз, події вгору
- [14-v-model.md](14-v-model.md) — **defineModel**: хто володіє значенням, модифікатори
- [15-provide-inject.md](15-provide-inject.md) — **provide, inject**: крізь дерево без пропсів
- [16-slots-attrs-id.md](16-slots-attrs-id.md) — **useSlots, useAttrs, useId**: малі помічники

**Зібрати разом**

- [17-effect-scope.md](17-effect-scope.md) — **effectScope**: область життя ефектів поза компонентом
- [18-async-setup.md](18-async-setup.md) — **async setup**: `await`, `<Suspense>`, асинхронні компоненти
- [19-composables.md](19-composables.md) — **composables**: власні функції зі станом

## Яка функція потрібна

| Потреба | Функція |
|---|---|
| значення, що змінюється | `ref` |
| великі дані, чужий екземпляр | `shallowRef`, `markRaw` |
| обчислити з іншого | `computed` |
| зробити щось, коли змінилося | `watch` |
| синхронізувати з усім прочитаним | `watchEffect` |
| передати поле, не втративши зв'язку | `toRef`, геттер |
| прийняти значення, `ref` або геттер | `toValue` |
| почати й припинити | `onMounted`, `onUnmounted` |
| дочекатися сторінки | `nextTick` |
| дістати вузол | `useTemplateRef` |
| двобічне значення | `defineModel` |
| крізь багато рівнів | `provide`, `inject` |
| ефекти поза компонентом | `effectScope` |
| поділити логіку | composable |

## Запуск прикладів

Приклади спираються на невеликий файл помічників `lab.js`:

```js
import { createApp, h, nextTick, shallowReactive } from "vue";

let app;
let host;
let input;

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const settle = async () => {
  await nextTick();
  await sleep(0);
  await nextTick();
};

export const mount = async (component, props = {}, { plugins = [], slots } = {}) => {
  if (app) unmount();
  host = document.body.appendChild(document.createElement("main"));
  input = shallowReactive({ ...props });
  app = createApp({ render: () => h(component, { ...input }, slots) });
  app.config.errorHandler = (error) => console.log("uncaught:", error.message);
  for (const plugin of plugins) app.use(plugin);
  app.mount(host);
  await settle();
};

export const update = async (props) => {
  Object.assign(input, props);
  await settle();
};

export const unmount = () => {
  app.unmount();
  host.remove();
  app = undefined;
};

export const $ = (selector) => host.querySelector(selector);

export const text = () => host.textContent;

export const html = () => host.innerHTML;

export const click = async (label) => {
  const buttons = [...host.querySelectorAll("button, summary, label, a")];
  buttons.find((button) => button.textContent.trim() === label).click();
  await settle();
};

export const type = async (value, selector = "input, textarea, select") => {
  const field = $(selector);
  field.value = value;
  field.dispatchEvent(new Event(field.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
  await settle();
};
```

У прикладах **опущено імпорти**. `ref`, `computed`, `watch`, `h`, `defineComponent` та інші — з `vue`; `renderToString` — із `vue/server-renderer`; `defineStore` — з `pinia`; `createRouter`, `useRoute` — з `vue-router`; `mount`, `click`, `text` — із `./lab.js`. Компонент у блоці `App.vue` доступний наступному прикладові за назвою.

- `mount(App, props)` показує компонент і чекає, доки сторінка оновиться; `update(props)` міняє пропси.
- `click("add")` натискає кнопку з точно таким текстом, `type("tea")` вводить у перше поле.
- Рядки `warning: [Vue warn]: …` — попередження Vue в режимі розробки, `uncaught: …` — неперехоплені помилки.
- Параметр `template` у звичайному об'єкті потребує версії Vue з компілятором: `vue/dist/vue.esm-bundler.js`.
