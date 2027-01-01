# Vue — зміст

Vue — каркас, у якому дані самі знають, хто їх читає. Цей курс — про застосунок загалом: шаблони, компоненти, маршрути, сховище, сервер, випуск. Поруч окремі курси: [Composition API](composition/Composition%20API%20—%20зміст.md) — кожна функція глибоко, [[Vue Router — зміст]] і [[Pinia — зміст]].

## Порядок вивчення

**Компонент**

- [01-what-is-vue.md](01-what-is-vue.md) — **що таке Vue**: застосунок, компонент, `.vue`, збирач
- [02-vue-templates.md](02-vue-templates.md) — **шаблони**: вставки, директиви, `v-if`, `v-for`, `key`, класи
- [03-vue-components.md](03-vue-components.md) — **компоненти**: пропси, події, межі, реєстрація, стилі
- [04-reactivity.md](04-reactivity.md) — **реактивність зсередини**: власний рушій, черга, `computed`, порівняння з React
- [05-slots.md](05-slots.md) — **слоти**: іменовані, із даними, без вигляду

**Взаємодія**

- [06-forms-and-events.md](06-forms-and-events.md) — **події та форми**: модифікатори, кожне поле, перевірка, надсилання
- [07-built-in-components.md](07-built-in-components.md) — **вбудовані компоненти**: `Transition`, `KeepAlive`, `Teleport`, `Suspense`
- [08-directives-and-plugins.md](08-directives-and-plugins.md) — **директиви й додатки**: дія над вузлом, `app.use`, налаштування

**Справжній застосунок**

- **Vue Router** — окремий курс на 12 нотаток: [[Vue Router — зміст]]
- **Pinia** — окремий курс на 12 нотаток: [[Pinia — зміст]]
- [11-vue-ssr.md](11-vue-ssr.md) — **сервер**: HTML, гідратація, передача стану, Nuxt
- [12-vue-performance.md](12-vue-performance.md) — **швидкість**: виміряти, вузли, сталі пропси, `v-memo`
- [13-vue-typescript.md](13-vue-typescript.md) — **TypeScript**: пропси, події, загальні компоненти, composables
- [14-options-api-and-vue-2.md](14-options-api-and-vue-2.md) — **Options API і Vue 2**: читати, перекладати, переходити
- [15-vue-ecosystem.md](15-vue-ecosystem.md) — **екосистема**: набір, теки, тести, повідомлення, безпека

Разом із Composition API: 01–03 → composition 01–09 → 04–08 → решта composition → Vue Router 01–08 → Pinia 01–06 → 11–15.

## Найважливіше на одній сторінці

- **`setup` виконується раз.** Далі живуть лише зв'язки.
- **Читання — це підписка.** Не оновлюється — шукайте, де й коли прочитано.
- **`ref` — для всього**, `reactive` — за бажанням.
- **`computed` для значень, `watch` для дій.**
- **Розібрали об'єкт — утратили зв'язок.** Геттер, `toRefs`, `storeToRefs`.
- **Пропси вниз, події вгору**, `v-model` — обидва разом.
- **DOM оновиться згодом**: `await nextTick()`.
- **`key` — хто це, а не де.**
- **Те, що ділять, — composable; те, що на весь застосунок, — Pinia; те, що копіюють, — адреса.**
- **`v-html`, чужі шаблони й адреси** — двері для XSS.

## Vue і React поруч

| | Vue | React |
|---|---|---|
| компонент виконується | раз | щорендеру |
| стан | змінюють на місці | замінюють |
| залежності | самі | список |
| логіка | composables | хуки |
| розмітка | шаблон | JSX |
| маршрути, сховище | офіційні | на вибір |

Курс про React — [React — зміст](../react-js/React%20—%20зміст.md).

## Запуск прикладів

Vue 3.5, Vue Router 5, Pinia 4. Помічники `mount`, `update`, `click`, `type`, `text`, `html`, `sleep` та правило про опущені імпорти описано в [змісті Composition API](composition/Composition%20API%20—%20зміст.md). У прикладах TypeScript текст під кодом — повідомлення компілятора з номером рядка.
