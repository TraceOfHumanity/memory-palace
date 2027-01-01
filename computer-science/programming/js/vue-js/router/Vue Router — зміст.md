# Vue Router — зміст

Як одна сторінка вдає багато — і не губить того, що браузер умів сам: «назад», закладку, надіслане посилання, прокрутку. 12 нотаток і 109 задач: від адреси як рядка до власного маршрутизатора й готового каталогу.

Потрібна основа: [адреса й історія браузера](../../browser/url.md), [компоненти](../03-vue-components.md), [асинхронний код](../../common/asynchronous/asynchronous.md).

## 1. Основи

| Тема | Нотатка | Спирається на |
|---|---|---|
| Ідея: що робить браузер і що забирає застосунок, адреса → збіг → вигляд, види історії | [01-vue-router-idea.md](01-vue-router-idea.md) | — |
| Збіг адреси: параметри, вирази, повтори, бали, псевдоніми, мова в адресі, «не знайдено» | [02-route-matching.md](02-route-matching.md) | 01 |
| Вигляди й посилання: вкладеність, іменовані вигляди, пропси, `RouterLink` зсередини, вікно поверх тла | [03-views-and-links.md](03-views-and-links.md) | 02 |
| Шлях переходу: порядок вартових, скасування, невдачі й помилки, гонитва переходів | [04-navigation-pipeline.md](04-navigation-pipeline.md) | 02, 03 |

## 2. Справжні сторінки

| Тема | Нотатка | Спирається на |
|---|---|---|
| Зміна параметра й дані: той самий компонент, п'ять способів завантажити, гонитва відповідей | [05-param-changes-and-data-loading.md](05-param-changes-and-data-loading.md) | 04 |
| Адреса як стан: фільтри, розбір і перевірка, `push` чи `replace`, чи є куди «назад» | [06-url-state.md](06-url-state.md) | 04, 05 |
| Вхід і права: сесія на старті, повернення після входу, чому вартовий — не захист | [07-auth-and-access.md](07-auth-and-access.md) | 04 |
| Ліниві сторінки, прокрутка, фокус: частини коду, застарілі файли після випуску, доступність, витоки | [08-lazy-scroll-focus.md](08-lazy-scroll-focus.md) | 04 |

## 3. Глибше

| Тема | Нотатка | Спирається на |
|---|---|---|
| Типи й маршрути з файлів: `vue-router/vite`, `definePage`, типові назви, завантажувачі даних | [09-typed-and-file-routes.md](09-typed-and-file-routes.md) | 02, 05 |
| Збудувати самому: зіставлення, історія, конвеєр, `RouterView` — порівняння зі справжнім | [10-build-your-own-router.md](10-build-your-own-router.md) | 01–04 |
| Тести й сервер: історія в пам'яті, тести вартових, рендер на сервері, налаштування сервера | [11-vue-router-testing-and-server.md](11-vue-router-testing-and-server.md) | 04, 07 |

## 4. Майстерність

| Тема | Нотатка | Спирається на |
|---|---|---|
| **Проєкт**: каталог: фільтри в адресі, вікно товару, вхід, випуск, перевірка історій | [12-vue-router-project.md](12-vue-router-project.md) | 05–11 |

## Як іти

- **Поспіль:** 01–08 — одна розповідь; далі в будь-якому порядку.
- **Мало часу:** 02, 04, 05, 06.
- **Пишу кабінет із входом:** 04, 07, 11.
- **Таблиці й пошук:** 05, 06, 12.
- **Після випуску ламається:** 08, 11.
- **Співбесіда:** 01, 04, 05, 07, 10.
- **Перевірити себе:** напишіть 10 з пам'яті.

## Одна сторінка

- Адреса → збіг → вигляд; решта — час і порядок.
- Перемагає точніший маршрут, а не перший.
- Той самий маршрут з іншим параметром **не** створює компонент наново.
- Перехід асинхронний: `await router.push()`, новіший скасовує старіший.
- Вартовий повертає `false`, адресу або нічого — і жодних інших значень.
- Після кожного `await` питайте: чи я ще на тій сторінці?
- Що людина захоче надіслати чи оновити — в адресі.
- Рядок з адреси — чужі дані: розібрати, обмежити, мати запасне.
- Вартовий — ввічливість; права перевіряє сервер.
- Сервер віддає `index.html` на кожну адресу застосунку, але не на файли.

## Запуск прикладів

Vue 3.5, Vue Router 5, Pinia 4. Приклади виконуються в браузері; у них **опущено імпорти** з `vue`, `vue-router`, `pinia` та `./lab.js`. Блок із назвою файлу зберігають під цією назвою; файли спільні для цілої нотатки. У прикладах TypeScript текст під кодом — повідомлення компілятора з номером рядка.

`lab.js` — помічники для сторінки з порожнім `<div id="app">`:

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

- `mount(Component, props, { plugins: [router] })` показує компонент; `click("text")` натискає кнопку чи посилання з таким текстом; `type("text", "selector")` вводить у поле; `settle()` чекає, доки сторінка оновиться.

## Пов'язане

[[Vue — зміст]], [[Pinia — зміст]], [[Composition API — зміст]], [[Nginx — зміст]], [[Безпека JavaScript — зміст]].
