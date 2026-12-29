# Хуки React — зміст

**Хук** — функція, що дає компоненту те, чого звичайна функція не має: пам'ять між викликами, зв'язок зі світом, місце в черзі рендерів. Усі вони стоять на одній ідеї: компонент викликають знову й знову, а React зберігає поруч **список комірок**.

Тло — [React — зміст](../React%20—%20зміст.md), передусім [04-rendering.md](../04-rendering.md): як React вирішує, що перемалювати.

## Порядок вивчення

**Основа**

1. [01-rules-of-hooks.md](01-rules-of-hooks.md) — список комірок, чому порядок викликів сталий, чистий рендер
2. [02-useState.md](02-useState.md) — знімок рендеру, черга оновлень, незмінність, `key`
3. [03-useReducer.md](03-useReducer.md) — події замість присвоєнь, неможливі стани
4. [04-useRef.md](04-useRef.md) — коробка поза рендером, вузли DOM, функція-`ref`

**Світ поза React**

5. [05-useEffect.md](05-useEffect.md) — почати й припинити, залежності, перегони, коли ефект не потрібен
6. [06-useLayoutEffect.md](06-useLayoutEffect.md) — виміряти до малювання; `useInsertionEffect`
7. [07-useEffectEvent.md](07-useEffectEvent.md) — свіже значення без перезапуску

**Швидкість і доставка**

8. [08-useMemo.md](08-useMemo.md) — запам'ятати обчислення або посилання
9. [09-useCallback.md](09-useCallback.md) — та сама функція, пара до `memo`
10. [10-useContext.md](10-useContext.md) — значення крізь дерево
11. [11-useSyncExternalStore.md](11-useSyncExternalStore.md) — сховища й події браузера

**Конкурентність і дані**

12. [12-useTransition.md](12-useTransition.md) — нетермінові оновлення, дії
13. [13-useDeferredValue.md](13-useDeferredValue.md) — значення, що може спізнитися
14. [14-use.md](14-use.md) — проміс і контекст, `Suspense`
15. [15-useActionState.md](15-useActionState.md) — форма як редуктор; `useFormStatus`
16. [16-useOptimistic.md](16-useOptimistic.md) — показати раніше, ніж станеться

**Решта**

17. [17-useId.md](17-useId.md) — номер, однаковий на сервері й у браузері
18. [18-useImperativeHandle.md](18-useImperativeHandle.md) — що побачить той, хто взяв `ref`
19. [19-useDebugValue.md](19-useDebugValue.md) — підпис для DevTools
20. [20-custom-hooks.md](20-custom-hooks.md) — власні хуки

Обов'язкові — 1, 2, 4, 5, 20. Із ними вже можна писати застосунки; решту беріть, коли постане її питання.

## Який хук узяти

| Питання | Відповідь |
|---|---|
| Можна обчислити з наявного? | жодного: порахувати в рендері |
| Запам'ятати й показати? | `useState`; багато пов'язаних переходів — `useReducer` |
| Запам'ятати, але не показувати? | `useRef` |
| Реакція на клік чи введення? | жодного: обробник події |
| Підписка, таймер, чужа бібліотека? | `useEffect` |
| Прочитати змінне поза React? | `useSyncExternalStore` |
| Виміряти й поправити до малювання? | `useLayoutEffect` |
| Те саме значення багатьом глибоко? | `useContext` |
| Виміряно повільне обчислення? | `useMemo` |
| Введення гальмує через важкий вигляд? | `useTransition`, `useDeferredValue` |
| Надіслати форму? | `useActionState` |
| Показати результат, не чекаючи? | `useOptimistic` |
| Показати дані з проміса? | `use` і `<Suspense>` |
| Зв'язати підпис із полем? | `useId` |
| Та сама логіка у двох місцях? | власний хук |

## Споріднене

| Пара | Різниця |
|---|---|
| `useState` / `useRef` | зміна малює / не малює |
| `useEffect` / `useLayoutEffect` | після малювання / до |
| `useMemo` / `useCallback` | результат функції / сама функція |
| `useTransition` / `useDeferredValue` | позначити зміну / позначити споживача |
| `useReducer` / `useActionState` | синхронно й чисто / асинхронно, з чергою |
| `useContext` / `use` | лише на верхньому рівні / і за умовою, і проміси |

## Як запускати приклади

Версія — React 19.3. Потрібен порожній застосунок:

```bash
npm create vite@latest hooks-lab -- --template react
```

Покладіть у `src/lab.jsx` помічників, а приклад — у `src/main.jsx`. Результати дивіться в консолі браузера.

```jsx
import { createRoot } from "react-dom/client";

let host;
let root;

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const settle = async () => {
  for (let i = 0; i < 3; i++) await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
};

export const render = async (element) => {
  if (!root) {
    host = document.body.appendChild(document.createElement("main"));
    root = createRoot(host, { onUncaughtError: (error) => console.log("uncaught:", error.message) });
  }
  root.render(element);
  await settle();
};

export const unmount = async () => {
  root.unmount();
  root = undefined;
  await settle();
};

export const $ = (selector) => host.querySelector(selector);

export const text = () => host.textContent;

export const html = () => host.innerHTML;

export const click = async (label) => {
  const buttons = [...host.querySelectorAll("button, summary, label, a")];
  buttons.find((button) => button.textContent === label).click();
  await settle();
};

export const type = async (value, selector = "input, textarea, select") => {
  const field = $(selector);
  const { set } = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value");
  set.call(field, value);
  field.dispatchEvent(new Event(field.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
  await settle();
};
```

У прикладах **опущено імпорти**. Хуки, `memo`, `Suspense`, `createContext` — із `react`; `flushSync`, `createPortal`, `useFormStatus` — із `react-dom`; `createRoot`, `hydrateRoot` — із `react-dom/client`; `renderToString` — із `react-dom/server`; `render`, `click`, `type`, `text`, `sleep` та інші помічники — із `./lab.jsx`.

- `render(<App />)` малює і чекає, доки React закінчить; повторний виклик оновлює те саме дерево.
- `click("add")` натискає кнопку з точно таким текстом, `type("tea")` вводить у перше поле.
- `<StrictMode>` увімкнено лише там, де він у коді, — інакше кожен рендер і ефект у розробці повторювався б двічі.
