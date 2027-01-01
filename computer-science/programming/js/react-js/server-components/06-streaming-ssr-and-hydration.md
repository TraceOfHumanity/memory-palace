# Потоковий HTML і вибіркова гідратація

Класичний серверний рендер має три «усе або нічого»: отримай **усі** дані, перш ніж надіслати HTML; завантаж **увесь** код, перш ніж гідратувати; гідратуй **усю** сторінку, перш ніж щось натиснути. `Suspense` розбиває кожне з трьох на частини. Подивимося, як це зроблено в байтах: що саме їде мережею і хто вставляє запізнілий шматок на місце.

Пов'язані нотатки: [09-react-suspense-internals.md](../internals/09-react-suspense-internals.md), [10-react-event-system.md](../internals/10-react-event-system.md), [10-server.md](../10-server.md), [07-rsc-data-fetching.md](07-rsc-data-fetching.md), [[Серверні компоненти — зміст]].

---

## 1. Що заважало

HTTP здавна вміє віддавати тіло частинами, а браузер — малювати HTML, який ще не закінчився. PHP із `flush()` так і робив. Чому ж React довго віддавав усе разом?

Бо HTML лінійний, а дані приходять не по порядку. Якщо на другому місці сторінки — повільний блок, усе після нього чекає: надрукувати третій раніше за другий у суцільному тексті неможливо. Потрібен спосіб сказати: «тут буде щось потім», піти далі, а згодом **повернутися** назад. HTML такого не вміє — зате вміє крихітний скрипт.

## 2. Потік у байтах

```jsx
import { Suspense, use } from "react";
import { PassThrough } from "node:stream";
import { renderToPipeableStream } from "react-dom/server";

const after = (ms, value) => new Promise((done) => setTimeout(done, ms, value));
const Reviews = ({ data }) => <p>{use(data)}</p>;
const App = ({ reviews }) => (
  <main>
    <h1>Tea</h1>
    <Suspense fallback={<i>loading</i>}><Reviews data={reviews} /></Suspense>
    <footer>end</footer>
  </main>
);
const stream = new PassThrough();
const { pipe } = renderToPipeableStream(<App reviews={after(400, "good")} />, { onShellReady: () => pipe(stream) });
for await (const chunk of stream) console.log(String(chunk).replace(/\$R[A-Z]=function[\s\S]*?(?=\$RC\(")/, "…"), "\n---");
```

```text
<main><h1>Tea</h1><!--$?--><template id="B:0"></template><i>loading</i><!--/$--><footer>end</footer></main><script>requestAnimationFrame(function(){$RT=performance.now()});</script> 
---
<div hidden id="S:0"><p>good</p></div><script>$RB=[];…$RC("B:0","S:0")</script> 
---
```

Прочитаймо.

- **Оболонка** приїхала одразу: заголовок, заглушка, підвал — усе, що поза `Suspense`.
- `<!--$?-->` і `<template id="B:0">` — мітка «тут межа, вона чекає». Коментарі не впливають на вигляд і розмітку.
- Пізніше, вже після `</main>`, — `<div hidden id="S:0">` зі справжнім вмістом. Він стоїть у **кінці** документа: іншого місця в потоці вже немає.
- І скрипт: `$RC("B:0","S:0")` — «прибери заглушку межі 0 й перенеси туди вміст частини 0». Сама функція `$RC` (тут замінена на `…`) — кілька сотень байтів, їде раз.

Отже, сторінка «добудовується» **до** завантаження React: ні гідратації, ні вашого коду для цього не треба.

## 3. Три моменти: оболонка, все, помилка

| Подія | Коли | Що робити |
|---|---|---|
| `onShellReady` | усе поза межами готове | поставити статус, почати `pipe` |
| `onShellError` | впала сама оболонка | віддати 500 і просту сторінку |
| `onAllReady` | готове геть усе | для роботів, листів, статичних файлів |
| `onError` | будь-яка помилка | журнал, `digest` |

Найважливіше — **статус відповіді**. Заголовки HTTP їдуть перед тілом, тому після `onShellReady` змінити 200 на 404 чи 500 уже не можна. Звідси порядок проєктування: те, від чого залежить статус (чи є стаття? чи є права?), дізнавайтеся **в оболонці**, а не під `Suspense`.

```jsx
import { Suspense } from "react";
import { createServer } from "node:http";
import { renderToPipeableStream } from "react-dom/server";

const Broken = () => {
  throw new Error("database is down");
};
const pages = {
  "/inside": <main><h1>Tea</h1><Suspense fallback="no reviews"><Broken /></Suspense></main>,
  "/shell": <main><Broken /></main>,
};
const server = createServer((request, response) => {
  let failed = false;
  const { pipe } = renderToPipeableStream(pages[request.url], {
    onError: () => {
      failed = true;
      return "E-7";
    },
    onShellReady: () => {
      response.writeHead(200, { "Content-Type": "text/html" });
      pipe(response);
    },
    onShellError: () => response.writeHead(500).end("<h1>Something went wrong</h1>"),
  });
});
await new Promise((done) => server.listen(0, done));
for (const path of Object.keys(pages)) {
  const response = await fetch(`http://localhost:${server.address().port}${path}`);
  console.log(path, response.status, await response.text());
}
server.close();
server.closeAllConnections();
```

```text
/inside 200 <main><h1>Tea</h1><!--$!--><template data-dgst="E-7"></template>no reviews<!--/$--></main>
/shell 500 <h1>Something went wrong</h1>
```

Помилка під межею не зіпсувала сторінки: сервер віддав заглушку з міткою `<!--$!-->` і `digest`, а браузер **спробує відмалювати цей шматок сам**. Помилка оболонки — чесний 500.

## 4. Гідратація частинами

`hydrateRoot` не чекає на кінець потоку. Кожна межа `Suspense` гідратується **окремою роботою** з низьким пріоритетом, тож між ними браузер встигає обробити ввід. Межу, вміст якої ще не приїхав, React пропускає й повертається до неї, коли скрипт перенесе вміст.

А якщо користувач натиснув на те, що ще не живе? React ловить клік на корені, бачить, що межа мертва, і **піднімає її пріоритет**: гідратує негайно, а клік програє знову.

```jsx
const { hydrateRoot } = await import("react-dom/client");
const busy = (ms) => {
  const end = performance.now() + ms;
  while (performance.now() < end);
};
const order = [];
const Panel = ({ name }) => {
  const [n, setN] = useState(0);
  busy(20);
  useEffect(() => void order.push(name), []);
  return <button id={name} onClick={() => setN(n + 1)}>{name}{n}</button>;
};
const names = ["a", "b", "c", "d"];
const App = () => names.map((name) => <Suspense key={name}><Panel name={name} /></Suspense>);
const html = names.map((name) => `<!--$--><button id="${name}">${name}<!-- -->0</button><!--/$-->`).join("");

const start = async (clickOn) => {
  order.length = 0;
  const box = document.body.appendChild(document.createElement("div"));
  box.innerHTML = html;
  hydrateRoot(box, <App />);
  await sleep(0);
  if (clickOn) box.querySelector(`#${clickOn}`).click();
  await sleep(400);
  console.log("hydrated:", order.join(" "), "|", box.textContent);
  box.remove();
};
await start();
await start("d");
```

```text
hydrated: a b c d | a0b0c0d0
hydrated: d a b c | a0b0c0d1
```

Без кліку — зверху вниз. Клік по `d`, що ще не ожив, перекинув його на початок черги — і не загубився: лічильник показує 1.

Так повторюють **дискретні** події (клік, натиск клавіші, надсилання форми), і то найближчу. Рухи миші не повторюють: застарілий `mousemove` нікому не потрібен.

## 5. Коли HTML і React не згодні

Гідратація припускає, що клієнт намалює **те саме**. Якщо ні:

- розбіжність тексту чи структури — React викидає серверний HTML до найближчої межі `Suspense` і малює на клієнті;
- розбіжність атрибута — у розробці попередження, у продукті лишається серверне значення.

```jsx
const { hydrateRoot } = await import("react-dom/client");
console.error = () => {};
const attempt = async (html, element) => {
  const box = document.body.appendChild(document.createElement("div"));
  box.innerHTML = html;
  const before = box.querySelector("p");
  const errors = [];
  hydrateRoot(box, element, { onRecoverableError: (error) => errors.push(error.message.split(/[.:]/)[0]) });
  await sleep(50);
  console.log(box.innerHTML, "| same node:", before === box.querySelector("p"), "|", errors[0] ?? "no errors");
};
await attempt("<p>10:00</p>", <p>10:00</p>);
await attempt("<p>10:00</p>", <p>10:01</p>);
await attempt("<p>10:00</p>", <p suppressHydrationWarning>10:01</p>);
```

```text
<p>10:00</p> | same node: true | no errors
<p>10:01</p> | same node: false | Hydration failed because the server rendered text didn't match the client
<p>10:00</p> | same node: true | no errors
```

Перший рядок — норма: вузол той самий, React його лише «підхопив». Другий — вузол створено наново: робота сервера марна, стан полів утрачено. Третій — ви пообіцяли, що різниця навмисна, і React лишив серверний текст.

Звідки береться різниця й що з нею робити:

| Причина | Ліки |
|---|---|
| `Date.now()`, `Math.random()` у рендері | порахувати на сервері й передати пропсом |
| часовий пояс, мова | явні `timeZone`, `locale`; або рядок із сервера |
| `typeof window`, `localStorage` | `useSyncExternalStore` із серверним знімком |
| номери елементів форми | `useId` |
| `<p><div/></p>` | правильна вкладеність: парсер HTML переставляє вузли |
| розширення браузера | не ваша провина; React здебільшого терпить |

## 6. Знімок, що різниться навмисно

Тема з `localStorage` на сервері невідома. Чесний шлях: спершу намалювати те, що знав сервер, а тоді, одразу після гідратації, — справжнє.

```jsx
const { hydrateRoot } = await import("react-dom/client");
localStorage.setItem("theme", "dark");
const shown = [];
const Theme = () => {
  const theme = useSyncExternalStore(() => () => {}, () => localStorage.getItem("theme"), () => "light");
  shown.push(theme);
  return <p>{theme}</p>;
};
const box = document.body.appendChild(document.createElement("div"));
box.innerHTML = "<p>light</p>";
const errors = [];
hydrateRoot(box, <Theme />, { onRecoverableError: (error) => errors.push(error) });
await sleep(50);
console.log(shown, box.textContent, "errors:", errors.length);
```

```text
["light", "dark"] dark errors: 0
```

Третій аргумент — знімок для сервера **й для гідратації**. Розбіжності немає, але буде мить світлого екрана. Для теми це помітно, тож її зазвичай ставить маленький синхронний скрипт у `<head>` — ще до першого малювання.

## 7. Що ще їде в потоці

- **Стилі.** `<link rel="stylesheet" precedence="default">` усередині повільної частини: React спершу дочекається стилю, а тоді покаже вміст, — без миготіння непоставленого.
- **Підказки.** `preload`, `preinit`, `preconnect` із `react-dom` ставлять завантаження в чергу, щойно компонент про нього дізнався.
- **Дані Flight.** У застосунку на RSC поряд із HTML їдуть рядки для гідратації.

## 8. Чому «потік не працює»

Найчастіша загадка: на своїй машині сторінка тече, а в продукті приходить суцільною. Між сервером і браузером хтось **накопичує**:

- nginx: `proxy_buffering off` або заголовок `X-Accel-Buffering: no`;
- стиснення без скидання буфера: gzip чекає, поки назбирає блок;
- безсерверне середовище, що віддає відповідь лише цілою;
- сам браузер притримує перші байти, якщо їх зовсім мало.

Перевірка — `curl -N`: якщо порції видно там, винен не React.

## Ключовий приклад: сторінка товару

Товар — 50 мс, відгуки — 800 мс, рекомендації — 1500 мс.

**Спосіб 1 — чекати на все.** Перший байт через 1500 мс. Статус завжди правильний. Добре для робота, погано для людини.

**Спосіб 2 — усе на клієнті.** Перший байт миттєво, але порожній: спершу код, потім запити.

**Спосіб 3 — потік.** Товар в оболонці (від нього залежить 404), решта — під двома межами.

```jsx
import { Suspense, use } from "react";
import { PassThrough } from "node:stream";
import { renderToPipeableStream } from "react-dom/server";

const after = (ms, value) => new Promise((done) => setTimeout(done, ms, value));
const Part = ({ data }) => <p>{use(data)}</p>;
const measure = async (name, event, build) => {
  const start = performance.now();
  const seen = {};
  const stream = new PassThrough();
  const { pipe } = renderToPipeableStream(build(), { [event]: () => pipe(stream) });
  for await (const chunk of stream) {
    for (const word of ["product", "reviews", "more"]) if (String(chunk).includes(word)) seen[word] ??= Math.round((performance.now() - start) / 250) * 250;
  }
  console.log(name, seen);
};
const page = () => {
  const [product, reviews, more] = [after(50, "product"), after(500, "reviews"), after(1000, "more")];
  return (
    <main>
      <Part data={product} />
      <Suspense fallback="..."><Part data={reviews} /></Suspense>
      <Suspense fallback="..."><Part data={more} /></Suspense>
    </main>
  );
};
await measure("wait for all", "onAllReady", page);
await measure("stream      ", "onShellReady", page);
```

```text
wait for all { product: 1000, reviews: 1000, more: 1000 }
stream       { product: 0, reviews: 500, more: 1000 }
```

(Час округлено до чверті секунди.)

**Урок:** межі `Suspense` — це рішення про **пріоритети сторінки**: що показати першим, що може почекати, а від чого залежить сама відповідь.

## Кілька способів зрозуміти

- **Газета з вклейкою.** Друкують полосу з порожньою рамкою «фото буде», а вклейку й клей везуть окремою машиною.
- **Ресторан.** Оболонка — стіл і закуска; гаряче несуть, щойно готове, і не обов'язково в порядку замовлення.
- **Черга з дзвінком.** Гідратація йде за списком, але хто натиснув дзвінок — того приймуть наступним.

## Передбачте

1. Увесь `App` загорнуто в один `Suspense` з `fallback={<Spinner/>}`. Що в оболонці?

*Міркування:* лише спінер. Статус завжди 200, навіть для неіснуючої сторінки.

2. JavaScript вимкнено. Чи побачить людина відгуки?

*Міркування:* ні: вміст приїде в прихованому `div`, переносити його нікому. Роботам тому віддають `onAllReady`.

3. Межу показано, а її код (`lazy`) ще не завантажено.

*Міркування:* HTML видно, межа чекає на код; решта сторінки вже жива.

4. Чи скорочує потік загальний час?

*Міркування:* ні. Він наближає перші частини, а останню лишає там, де була.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Перевірка «чи є товар» під `Suspense` | 200 замість 404 | в оболонці |
| Заглушка іншого розміру | сторінка стрибає | скелет у розмір вмісту |
| Двадцять дрібних меж | миготіння | група, що з'являється разом |
| `suppressHydrationWarning` скрізь | приховані вади | лише на свідомих різницях |
| `new Date().toLocaleString()` | розбіжність | явний пояс і мова |

## Шпаргалка

- `<!--$?-->` чекає, `<!--$-->` готово, `<!--$!-->` помилка; `$RC(межа, вміст)`.
- Статус вирішують до `onShellReady`.
- Клік по мертвій межі → гідратація поза чергою + повтор.
- Не тече — шукайте буфер по дорозі.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Назвіть три «усе або нічого» старого SSR і що кожне розбиває.

**2.** Чому заглушка й вміст не можуть бути з самого початку обидва в HTML на своєму місці?

### Рівень 2. Прокрутіть у голові

**3.** Що буде в тексті відповіді, якщо дані вже готові?

```jsx
import { Suspense } from "react";
import { renderToString } from "react-dom/server";

console.log(renderToString(<Suspense fallback="wait"><b>ready</b></Suspense>));
```

**4.** Лічильник у `useState(Math.random)` на сервері й клієнті — чи врятує `useId`?

### Рівень 3. Написати

**5.** Відтворіть `$RC`: функцію, що переносить прихований вміст на місце заглушки.

**6.** Сервер, що роботам віддає все, а людям — потік.

### Рівень 4. Глибше

**7.** «Острівці» (Astro) теж гідратують частини. Чим вибіркова гідратація React відрізняється?

### Відповіді

1. Дані → потоковий HTML; код → `lazy` під `Suspense`; гідратація → окремі межі з пріоритетами.

2. Вмісту ще немає, коли друкується це місце. А повернутися назад потік не вміє.

3. `<!--$--><b>ready</b><!--/$-->`. Вміст одразу на місці з міткою `<!--$-->`: межа завершена, але для гідратації все одно позначена.

4. Ні: `useId` дає **однаковий** рядок з обох боків, а не випадкове число. Для випадкового — порахувати на сервері й передати.

5. Один з розв'язків:

   ```jsx
   const complete = (boundaryId, contentId) => {
     const marker = document.getElementById(boundaryId);
     const content = document.getElementById(contentId);
     const opening = marker.previousSibling;
     content.remove();
     let node = marker;
     let depth = 0;
     while (node) {
       const next = node.nextSibling;
       if (node.nodeType === Node.COMMENT_NODE) {
         if (node.data === "/$" && depth === 0) break;
         depth += node.data === "/$" ? -1 : node.data.startsWith("$") ? 1 : 0;
       }
       node.remove();
       node = next;
     }
     while (content.firstChild) node.before(content.firstChild);
     opening.data = "$";
   };
   const box = document.body.appendChild(document.createElement("div"));
   box.innerHTML = '<h1>Tea</h1><!--$?--><template id="B:0"></template><i>loading</i><!--/$--><hr><div hidden id="S:0"><p>good</p></div>';
   complete("B:0", "S:0");
   console.log(box.innerHTML);
   ```

   ```text
   <h1>Tea</h1><!--$--><p>good</p><!--/$--><hr>
   ```
   `depth` потрібен, бо заглушка сама може містити межу.

6. Один з розв'язків:

   ```jsx
   import { Suspense, use } from "react";
   import { PassThrough } from "node:stream";
   import { renderToPipeableStream } from "react-dom/server";

   const Slow = ({ data }) => <p>{use(data)}</p>;
   const respond = async (userAgent) => {
     const isBot = /bot|crawler|spider/i.test(userAgent);
     const data = new Promise((done) => setTimeout(done, 100, "slow part"));
     const stream = new PassThrough();
     const { pipe } = renderToPipeableStream(<main><Suspense fallback="..."><Slow data={data} /></Suspense></main>, {
       [isBot ? "onAllReady" : "onShellReady"]: () => pipe(stream),
     });
     return (await stream.toArray()).join("");
   };
   for (const agent of ["Firefox", "ExampleBot/1.0"]) {
     const html = await respond(agent);
     console.log(agent.padEnd(15), "needs script:", html.includes("$RC("), "| content in place:", html.includes("<main><!--$--><p>slow part"));
   }
   ```

   ```text
   Firefox         needs script: true | content in place: false
   ExampleBot/1.0  needs script: false | content in place: true
   ```

7. В острівців решта сторінки — **не React узагалі**: код статичного не їде, але острівці не мають спільного дерева, контексту й переходів. У React гідратується все дерево клієнтських компонентів, лише порціями й за пріоритетом. Серверні компоненти наближають React до острівців: статичне не їде в браузер, але дерево лишається одне — зі спільним контекстом, `Suspense` і переходами. Платня — середовище виконання React, якого сторінці з одним острівцем могло б і не знадобитися.
