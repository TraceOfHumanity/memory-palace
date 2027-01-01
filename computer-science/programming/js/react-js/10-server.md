# React на сервері: HTML до JavaScript

Застосунок, що малюється лише в браузері, починає з порожньої сторінки: завантажити HTML, потім код, виконати його, піти по дані — і аж тоді щось показати. Сервер може надіслати **готовий HTML** одразу. Але тоді ту саму сторінку треба ще й «оживити», і тут з'являються нові правила.

Пов'язані нотатки: [08-suspense-and-errors.md](08-suspense-and-errors.md), [14-use.md](hooks/14-use.md), [13-security-and-accessibility.md](13-security-and-accessibility.md).

## 1. Чотири стратегії

| | Коли малюється HTML | Для чого |
|---|---|---|
| **CSR** — у браузері | після завантаження коду | кабінет, редактор за входом |
| **SSG** — під час збірки | раз на розгортання | документація, блог |
| **SSR** — на запит | щоразу | стрічка, пошук, особисте |
| **RSC** — серверні компоненти | на сервері, а їхній код **не йде** в браузер | поєднується з SSG і SSR |

Це вибір **для сторінки**, а не для всього застосунку. Каркаси (Next.js, React Router) дають змішувати.

Що виграє користувач: раніше бачить вміст, пошукові системи й перегляди посилань отримують текст. Чого не виграє: сторінка не стає **живою** раніше, доки не прийде код.

## 2. Намалювати в рядок

```jsx
const Page = ({ name }) => (
  <>
    <h1>Hi, {name}</h1>
    <button onClick={() => alert("hi")}>go</button>
  </>
);
console.log(renderToString(<Page name="<Ann>" />));
```

```text
<h1>Hi, <!-- -->&lt;Ann&gt;</h1><button>go</button>
```

Обробника немає: функцію в HTML не запишеш. Текст екрановано. `<!-- -->` розділяє сусідні текстові вузли, щоб браузер не склеїв їх.

На сервері **не виконуються** ефекти, немає `window`, `document`, `localStorage`. Стан — лише початковий.

## 3. Гідратація

У браузері React проходить готовий HTML, викликає ті самі компоненти й **привласнює** наявні вузли, чіпляючи обробники:

```jsx
const Counter = () => {
  const [n, setN] = useState(0);
  return <button onClick={() => setN(n + 1)}>{n}</button>;
};
const box = document.body.appendChild(document.createElement("div"));
box.innerHTML = renderToString(<Counter />);
const button = box.querySelector("button");
button.click();
console.log("before:", button.textContent);
hydrateRoot(box, <Counter />);
await settle();
button.click();
await settle();
console.log("after: ", button.textContent, "| same node:", button === box.querySelector("button"));
```

```text
before: 0
after:  1 | same node: true
```

Перший клік пропав: сторінку видно, але вона ще нежива. Менше коду — коротша ця прогалина.

Клік, що стався під час гідратації, React із `Suspense` вміє відтворити й оживити той блок першим.

## 4. Розбіжність

Перший рендер у браузері має дати **той самий** HTML. Інакше React викидає серверну частину й малює наново:

```jsx
const hydrate = async (App) => {
  const reports = [];
  const box = document.body.appendChild(document.createElement("div"));
  globalThis.isServer = true;
  box.innerHTML = renderToString(<App />);
  globalThis.isServer = false;
  const before = box.innerHTML;
  const node = box.firstChild;
  hydrateRoot(box, <App />, {
    onRecoverableError: (error) => reports.push(error.message.split(".")[0].slice(0, 16)),
  });
  await settle();
  await sleep(50);
  console.log(App.name, "|", before, "→", box.innerHTML, "| kept the node:", node === box.firstChild);
  if (reports.length) console.log("  ", reports[0]);
};
console.error = () => {};
const Broken = () => <p>{globalThis.isServer ? "server" : "browser"}</p>;
const Later = () => {
  const [where, setWhere] = useState("server");
  useEffect(() => setWhere("browser"), []);
  return <p>{where}</p>;
};
await hydrate(Broken);
await hydrate(Later);
```

```text
Broken | <p>server</p> → <p>browser</p> | kept the node: false
   Hydration failed
Later | <p>server</p> → <p>browser</p> | kept the node: true
```

Звичайні винуватці: `Date.now()`, `Math.random()`, часовий пояс і мова, `typeof window !== "undefined"` у рендері, хибний HTML (`<div>` у `<p>`), розширення браузера.

Ліки:

- номер — [`useId`](hooks/17-useId.md);
- значення браузера — [`useSyncExternalStore`](hooks/11-useSyncExternalStore.md) із серверним знімком;
- решта — показати після появи, у ефекті;
- один елемент, якому дозволено відрізнятися (час), — `suppressHydrationWarning`.

## 5. Потік

Не чекати на найповільніше: віддати каркас одразу, а повільне — дослати в тому ж з'єднанні:

```jsx
const slow = sleep(120).then(() => "reviews");
const Reviews = () => <p>{use(slow)}</p>;
const Page = () => (
  <main>
    <h1>Tea</h1>
    <Suspense fallback={<i>loading</i>}>
      <Reviews />
    </Suspense>
  </main>
);
const stream = await renderToReadableStream(<Page />);
const start = performance.now();
const decoder = new TextDecoder();
for await (const chunk of stream) {
  const html = decoder.decode(chunk);
  const late = performance.now() - start > 60;
  console.log(
    late ? "later:" : "first:",
    ["<h1>", "loading", "reviews", "<script"].filter((part) => html.includes(part)),
  );
}
```

```text
first: ["<h1>", "loading", "<script"]
later: ["reviews", "<script"]
```

Перший шматок — сторінка із заглушкою. Другий — вміст і крихітний скрипт, що ставить його на місце; навіть код самого React ще може не завантажитися. `Suspense` тут — позначка «це можна дослати».

## 6. Серверні компоненти

Тут — найважливіше; від протоколу до Next.js — у курсі [[Серверні компоненти — зміст]].

Компонент, що виконується **лише** на сервері. Може бути `async` і читати базу напряму:

```jsx
import { db } from "./db.js";
import { LikeButton } from "./LikeButton.jsx";

export const Product = async ({ id }) => {
  const product = await db.product(id);
  return (
    <article>
      <h1>{product.name}</h1>
      <LikeButton id={id} initial={product.likes} />
    </article>
  );
};
```

```jsx
"use client";

import { useState } from "react";

export const LikeButton = ({ id, initial }) => {
  const [likes, setLikes] = useState(initial);
  return <button onClick={() => setLikes(likes + 1)}>{likes}</button>;
};
```

| | Серверний | Клієнтський |
|---|---|---|
| позначка | немає (типовий) | `"use client"` угорі файла |
| `async`, база, секрети | так | ні |
| `useState`, `useEffect`, обробники | ні | так |
| код у браузері | **ні** | так |
| виконується | на сервері | на сервері (SSR) **і** в браузері |

Головне непорозуміння: `"use client"` не означає «лише в браузері». Це **межа**: звідси й глибше код надсилається клієнтові. Клієнтські компоненти теж малюються на сервері в HTML.

**Правила межі:**

- Серверний може вжити клієнтський і передати йому **серіалізоване**: рядки, числа, об'єкти, `Date`, `Map`, проміси, готові елементи. Звичайну функцію — ні.
- Клієнтський **не імпортує** серверний, але може отримати його готовим через `children`:

```jsx
<ClientTabs>
  <ServerArticle id={7} />
</ClientTabs>
```

- Ставте `"use client"` якнайнижче: на кнопку, а не на сторінку.

Серверні компоненти потребують каркаса — сам `react` із Vite їх не дає.

## 7. Серверні функції

```jsx
"use server";

export const addReview = async (previous, data) => {
  const user = await requireUser();
  const text = String(data.get("text") ?? "").trim();
  if (text.length < 3) return { error: "too short" };
  await db.reviews.insert({ userId: user.id, text });
  return { error: null };
};
```

Клієнт вживає її як звичайну: `useActionState(addReview, { error: null })`. Насправді це **POST-запит**, і викликати його може будь-хто з будь-чим. Тому щоразу всередині: хто це, чи має право, чи правильні дані. Те, що кнопку сховано, не захищає нічого.

## 8. Що обрати

- Застосунок за входом, багато взаємодії → **Vite, CSR**. Просто й досить.
- Магазин, медіа, публічні сторінки → каркас із **SSR/SSG**.
- Багато даних, мало взаємодії → **серверні компоненти** окупаються найбільше.
- Вагаєтеся — чесно спитайте, чи важать перше відкриття й пошук. Сервер — це ще одне місце, де щось ламається.

## Кілька способів зрозуміти

**1. Як меблі.** CSR: привезли інструмент і дошки. SSR: привезли готову шафу, а дверцята ще не відчиняються, доки не прикрутять завіси. Серверний компонент: шафа без інструкції — розбирати її не будете.

**2. Гідратація — як вселення.** Стіни стоять. Мешканець перевіряє, чи все за кресленням, і вмикає світло. Не за кресленням — кімнату перебудовують.

### Ключовий приклад: привітання за часом доби — трьома способами

Сервер у Києві о 23-й, у користувача — 8-ма.

```jsx
const clock = { hour: 23 };
const greet = (hour) => (hour < 12 ? "good morning" : hour < 18 ? "good day" : "good evening");
console.error = () => {};
const check = async (App) => {
  let mismatch = false;
  const box = document.body.appendChild(document.createElement("div"));
  clock.hour = 23;
  box.innerHTML = renderToString(<App />);
  const first = box.textContent;
  clock.hour = 8;
  hydrateRoot(box, <App />, { onRecoverableError: () => (mismatch = true) });
  await sleep(120);
  console.log(
    App.name.padEnd(8),
    JSON.stringify(first),
    "→",
    JSON.stringify(box.textContent),
    "| mismatch:",
    mismatch,
  );
};
const Direct = () => <p>{greet(clock.hour)}</p>;
await check(Direct);

const Effect = () => {
  const [text, setText] = useState("hello");
  useEffect(() => setText(greet(clock.hour)), []);
  return <p>{text}</p>;
};
await check(Effect);

const subscribe = () => () => {};
const Snapshot = () => (
  <p>
    {useSyncExternalStore(
      subscribe,
      () => greet(clock.hour),
      () => "hello",
    )}
  </p>
);
await check(Snapshot);
```

```text
Direct   "good evening" → "good morning" | mismatch: true
Effect   "hello" → "good morning" | mismatch: false
Snapshot "hello" → "good morning" | mismatch: false
```

- **Прямо** — сервер каже «добрий вечір» людині, що снідає, а React мусить усе перемалювати.
- **Ефект** ✓ — нейтральне слово, потім точне.
- **Знімок** ✓ — те саме, одним викликом і без зайвого стану.

**Урок:** сервер не знає **цього** користувача: годинника, екрана, теми. Показуйте спершу те, що правильне для всіх.

### Передбачте

1. `useEffect` у компоненті під час SSR. 2. `"use client"` на файлі: чи буде його HTML у відповіді сервера? 3. Чи можна передати `onClick` із серверного компонента в клієнтський?

*Міркування:* 1 — не виконається. 2 — так. 3 — ні, хіба що це серверна функція.

## Типові помилки

| Помилка | Що стається | Як правильно |
|---|---|---|
| `localStorage` у рендері | помилка на сервері | ефект, знімок |
| дата у рендері | розбіжність | однаковий пояс або після появи |
| `"use client"` на кожному файлі | увесь код у браузері | лише де взаємодія |
| секрет у клієнтському файлі | видно всім | серверний файл, пакет `server-only` |
| серверна функція без перевірки прав | діра | перевірити в кожній |
| модульна змінна зі станом користувача | витік між людьми | стан на запит |

## Шпаргалка

```text
CSR — порожньо, потім усе · SSG — наперед · SSR — на запит · RSC — без коду в браузері
гідратація: той самий HTML → оживити;   інший → перемалювати
"use client" — межа коду, а не «лише браузер»
вниз крізь межу: дані, проміси, елементи — не функції
серверна функція = відкритий POST: хто? чи можна? чи правильно?
```

## Задачі для закріплення

### Рівень 1. Рядок і оживлення

**1.** Чи потрапить результат ефекту в HTML сервера?

```jsx
const A = () => {
  const [x, set] = useState("start");
  useEffect(() => set("effect"), []);
  return <p>{x}</p>;
};
console.log(renderToString(<A />));
```

**2.** Чим відрізняється `renderToStaticMarkup`?

```jsx
const A = () => <p>a{1}b</p>;
console.log(renderToString(<A />), renderToStaticMarkup(<A />));
```

**3.** Заглушка чи вміст у `renderToString`?

```jsx
const p = sleep(10).then(() => "data");
const A = () => <b>{use(p)}</b>;
console.log(
  renderToString(
    <Suspense fallback={<i>wait</i>}>
      <A />
    </Suspense>,
  ).includes("<i>wait</i>"),
);
```

**4.** Хибне вкладення: чому буде розбіжність?

```jsx
const box = document.createElement("div");
box.innerHTML = "<p>a<div>b</div></p>";
console.log(box.innerHTML);
```

**5.** Безпечно прочитайте ширину екрана.

```jsx
const useWide = () =>
  useSyncExternalStore(
    (n) => {
      addEventListener("resize", n);
      return () => removeEventListener("resize", n);
    },
    () => innerWidth > 100,
    () => false,
  );
const A = () => <p>{useWide() ? "wide" : "narrow"}</p>;
const box = document.body.appendChild(document.createElement("div"));
box.innerHTML = renderToString(<A />);
const s = box.textContent;
hydrateRoot(box, <A />);
await settle();
console.log(s, box.textContent);
```

### Рівень 2. Межа

**6.** Сервер чи клієнт: стаття; кнопка «копіювати»; меню, що розгортається; таблиця з бази; графік із бібліотекою; підвал?

**7.** Сторінка статті має темну тему з контекстом. Чи мусить усе стати клієнтським?

**8.** Чому форма із серверною функцією працює без JavaScript?

**9.** Серверний компонент двічі бере того самого користувача. Два запити до бази?

**10.** Проміс від сервера клієнтові: навіщо?

### Рівень 3. Рішення

**11.** Кабінет бухгалтера за входом, таблиці, фільтри. SSR?

**12.** Сторінка швидко з'являється, але кнопки мертві три секунди. Що робити?

**13.** Кеш сторінки товару: ціна змінилася, а сайт показує стару. Хто винен?

### Відповіді

1. `<p>start</p>`

2. `<p>a<!-- -->1<!-- -->b</p> <p>a1b</p>`

   Без службових позначок: для листів, а не для гідратації.

3. `true`

   `renderToString` не вміє чекати. Для даних — потік.

4. `<p>a</p><div>b</div><p></p>`

   Браузер сам «виправляє» HTML, і дерево вже не те, яке чекає React.

5. `narrow wide`

   Ще краще — медіазапит у CSS: тоді вигляд правильний одразу.

6. Сервер; клієнт; клієнт (або `<details>` без JavaScript); сервер; клієнт, а дані — від сервера; сервер.

7. Ні. Постачальник — клієнтський, а статтю він отримує як `children`: вона лишається серверною.

8. React виводить справжню `<form method="POST">` з адресою функції; браузер надсилає її сам.

9. Обгорніть читання в `cache(getUser)` з `react`: у межах одного запиту результат спільний.

10. Сервер не чекає повільного: сторінка вже показана, а клієнт читає дані через [`use`](hooks/14-use.md), коли вони прийдуть.

11. Здебільшого ні: пошуковій системі сторінка не потрібна, а взаємодії багато. CSR із розділеним кодом простіший.

12. Зменшити клієнтський код: серверні компоненти, `lazy` для важкого, відкласти аналітику; розставити `Suspense`, щоб оживлення йшло частинами.

13. Стратегія: HTML зроблено під час збірки або закешовано. Потрібне оновлення за подією (скинути кеш після зміни ціни) або ціна як окремий динамічний блок.
