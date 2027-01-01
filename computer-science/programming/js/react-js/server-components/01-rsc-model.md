# Серверні компоненти: модель

Стаття на п'ять екранів, одна кнопка «подобається». Навіщо браузерові код, що вміє малювати статтю? Її вже намальовано, вона не зміниться. Серверні компоненти — це можливість сказати: **ця частина дерева виконується на сервері, і до браузера їде лише результат**.

Пов'язані нотатки: [10-server.md](../10-server.md), [02-flight-protocol.md](02-flight-protocol.md), [01-react-internals-map.md](../internals/01-react-internals-map.md), [[Серверні компоненти — зміст]].

---

## 1. Три різні речі

Їх плутають постійно:

| | Що на вході | Що на виході | Де |
|---|---|---|---|
| **RSC** — серверний рендер | серверні компоненти | дерево: вузли + «сюди клієнтський компонент» | сервер, збірка |
| **SSR** — рендер у HTML | те дерево + клієнтські компоненти | HTML для першого показу | сервер |
| **гідратація** | те саме дерево + код клієнтських | жива сторінка | браузер |

RSC не замінює SSR: він стоїть **перед** ним. І може працювати без нього.

```text
RSC-шар                   SSR-шар                 браузер
Page, Article   ──дерево──►  LikeButton → HTML  ──►  показ
(async, база)        │
                     └──────────то саме дерево──────►  гідратація LikeButton
```

«Шари» — буквально: один файл `react` у RSC-шарі інший. Там немає `useState`: пакет віддає різні файли за **умовою** `react-server`.

```sh
node -p "Object.keys(require('react')).filter((name) => /^use[A-Z]/.test(name)).length + ' hooks'"
node --conditions react-server -p "Object.keys(require('react')).filter((name) => /^use/.test(name)).join()"
```

```text
$ node -p "Object.keys(require('react')).filter((name) => /^use[A-Z]/.test(name)).length + ' hooks'"
18 hooks
$ node --conditions react-server -p "Object.keys(require('react')).filter((name) => /^use/.test(name)).join()"
use,useCallback,useDebugValue,useId,useMemo
```

## 2. Серверний компонент виконано — його немає

`render.js`

```js
import { PassThrough } from "node:stream";
import { renderToPipeableStream } from "react-server-dom-webpack/server.node";

export const renderToText = async (tree, clientManifest = {}, options) => {
  const stream = new PassThrough();
  renderToPipeableStream(tree, clientManifest, options).pipe(stream);
  return (await stream.toArray()).join("").trimEnd();
};
```

```jsx
import { renderToText } from "./render.js";

const database = { 7: { title: "Tea", text: "Green or black" } };
const Title = ({ children }) => <h1>{children}</h1>;
const Article = async ({ id }) => {
  const article = database[id];
  return <article><Title>{article.title}</Title><p>{article.text}</p></article>;
};
console.log(await renderToText(<Article id={7} />));
```

```text
0:["$","article",null,{"children":[["$","h1",null,{"children":"Tea"}],["$","p",null,{"children":"Green or black"}]]}]
```

Ні `Article`, ні `Title`, ні `database` у відповіді немає — лише `article`, `h1`, `p`. Бібліотека розмітки чи підсвічування коду, вжита в `Article`, додала б браузерові **нуль** байтів.

Порівняйте з SSR: HTML теж готовий, але код `Article` все одно їде — бо React мусить **повторити** рендер, щоб оживити.

## 3. Клієнтський компонент лишається посиланням

```jsx
import { registerClientReference } from "react-server-dom-webpack/server.node";
import { renderToText } from "./render.js";

const LikeButton = registerClientReference(() => {}, "like.js", "LikeButton");
const manifest = { "like.js#LikeButton": { id: "like.js", chunks: ["like-chunk.js"], name: "LikeButton" } };
const Page = async () => <main><p>Long article</p><LikeButton initial={5} /></main>;
console.log(await renderToText(<Page />, manifest));
```

```text
1:I["like.js",["like-chunk.js"],"LikeButton"]
0:["$","main",null,{"children":[["$","p",null,{"children":"Long article"}],["$","$L1",null,{"initial":5}]]}]
```

Рядок `I` — «ось модуль, завантаж його». `$L1` — «тут компонент із рядка 1» з пропсами `{"initial":5}`. Серверний рендер **не заходить** у клієнтський компонент: для нього це чорна скринька.

`registerClientReference` ви не пишете: його підставляє збирач, побачивши `"use client"`.

## 4. Що можна й чого не можна

| | Серверний | Клієнтський |
|---|---|---|
| `async` / `await` у тілі | так | ні (`use`) |
| база, файли, секрети | так | ні |
| `useState`, `useEffect`, події | ні | так |
| контекст | ні | так |
| `cache`, `use`, `useId`, `useMemo` | так | так (крім `cache`) |
| скільки разів виконується | раз на запит або збірку | багато |
| перемальовується від стану | ніколи | так |

Чому серверний не має стану: після відповіді його **немає ніде** — нікому пам'ятати.

Чому може бути `async`: його не треба відновлювати зі старим станом чи переривати ([09-react-suspense-internals.md](../internals/09-react-suspense-internals.md)) — можна просто чекати.

## 5. Оновлення

Серверне дерево можна **попросити знову** — для іншої адреси або після зміни даних. Приходить нове дерево, React порівнює його зі старим як завжди. Клієнтські компоненти на тому самому місці **зберігають стан**:

```jsx
const LikeButton = ({ likes }) => {
  const [mine, setMine] = useState(false);
  return <button onClick={() => setMine(true)}>{likes + (mine ? 1 : 0)}</button>;
};
const fromServer = (text, likes) => <main><p>{text}</p><LikeButton likes={likes} /></main>;
await render(fromServer("old text", 5));
$("button").click();
await settle();
console.log(text());
await render(fromServer("new text", 8));
console.log(text());
```

```text
old text6
new text9
```

Звичайний браузерний перехід стер би все. HTML-фрагменти (`htmx`) — стан усередині заміненої частини. Тут змінюється дерево, а не сторінка: ось чому дані їдуть **описом**, а не HTML.

## 6. Ціна

- Потрібен каркас: збирач мусить розділити два графи модулів.
- Дерево їде **двічі** на першому показі: як HTML і як дані для гідратації. Стиснення рятує, але великий статичний вміст — не безплатний.
- Кожен перехід — запит до сервера.
- Дві мови мислення в одному проєкті: «де це виконується?» — питання до кожного файлу.
- Пошук чи фільтр на кожну літеру через сервер — повільно. Це робота клієнта.

## 7. Чому ця ідея з'явилася

Серверні компоненти — відповідь на три роздратування, що накопичилися за десятиліття односторінкових застосунків.

**Код росте разом із вмістом.** Кожен новий вигляд статті, кожен формат дати, кожна мова підсвічування — це код, який мусить завантажити кожен читач, навіть якщо вигляд остаточний уже на сервері. Ділення на частини (`lazy`) відкладає, але не скасовує.

**Дані далеко.** Компонентові потрібні поля, отже, потрібен API; API має власну форму, тож або забагато полів, або забагато запитів. GraphQL розв'язує це ще одним шаром.

**Два світи.** Дані читають однією мовою, показують іншою, а між ними — рукописний договір, що тихо розходиться.

Відповідь React: компонент — чиста функція, тож її **можна виконати деінде**. Не весь застосунок, як у SSR, а окремі функції. І якщо результат — той самий опис дерева, що й завжди, узгоджувачеві байдуже, звідки він узявся.

Схожі думки були раніше: Phoenix LiveView тримає стан на сервері й шле різницю; Hotwire шле HTML; Astro лишає острівці. Відмінність React — стан **у браузері**, на своєму місці, посеред серверного дерева.

## 8. Три осі, які не варто змішувати

Багато суперечок зникає, якщо тримати окремо три питання про кожен шматок:

| Вісь | Варіанти |
|---|---|
| **Де** виконується | лише сервер / сервер і браузер |
| **Коли** | збірка / запит / взаємодія |
| **Чи кешується** | ні / на запит / надовго |

«Серверний» не означає «динамічний»: серверний компонент може виконатися під час **збірки** й жити як файл. «Клієнтський» не означає «без SSR»: його HTML теж приходить із сервера. «Статична сторінка» може містити жваві клієнтські острівці.

Назви, на жаль, підштовхують до плутанини: «клієнтський компонент» — це **звичайний** компонент React, яким він був завжди, а новинка — лише серверний.

## 9. Як мислити під час написання

Корисна послідовність для нового екрана:

1. Намалюйте дерево й позначте, що **змінюється без перезавантаження**. Зазвичай це 5–15 % вузлів.
2. Навколо кожного такого місця — найменший клієнтський компонент. Сусідні, що ділять стан, об'єднайте.
3. Решта — серверна; дані читає той, хто їх показує.
4. Позначте повільне — туди `Suspense`.
5. Перегляньте кожні пропси на межі: чи все це можна показати чужій людині?

Порівняйте зі старою звичкою «спершу API, потім стан, потім компоненти». Тут спершу вигляд і його життя, а API може не знадобитися взагалі.

## Ключовий приклад: сторінка з Markdown

Вміст — у файлі; бібліотека розбору — 40 КБ.

**Спосіб 1 — клієнт.** Завантажити код, бібліотеку, потім `fetch` тексту. Три кроки до вмісту.

**Спосіб 2 — SSR.** HTML одразу, але бібліотека все одно їде: компонент мусить повторитися.

**Спосіб 3 — серверний компонент.** HTML одразу, бібліотека лишилася на сервері.

Порахуймо, що їде, на маленькій моделі:

```jsx
import { buildSync } from "esbuild";
import { writeFileSync } from "node:fs";
import { renderToText } from "./render.js";

writeFileSync("markdown.js", `
const words = ${JSON.stringify(Array.from({ length: 3000 }, (_, i) => `rule${i}`))};
export const parse = (text) => text.split("\\n").map((line) => (line.startsWith("# ") ? ["h1", line.slice(2)] : ["p", line])).filter(() => words.length);
`);
writeFileSync("Article.jsx", `
import { parse } from "./markdown.js";
export const Article = ({ text }) => parse(text).map(([Tag, line], i) => <Tag key={i}>{line}</Tag>);
`);
const text = "# Tea\nGreen or black";
const bundle = buildSync({ entryPoints: ["Article.jsx"], bundle: true, minify: true, write: false, jsx: "automatic", external: ["react"], format: "esm" }).outputFiles[0].contents.length;
const { parse } = await import(`${process.cwd()}/markdown.js`);
const Article = () => parse(text).map(([Tag, line], i) => <Tag key={i}>{line}</Tag>);
const payload = (await renderToText(<Article />)).length;
console.log("client or SSR, over 30 kB of code:", bundle > 30_000);
console.log("server component:", payload, "bytes of result");
```

```text
client or SSR, over 30 kB of code: true
server component: 81 bytes of result
```

**Урок:** питайте не «чи великий компонент», а «чи зміниться він у браузері». Ні — серверний.

## Кілька способів зрозуміти

- **Ресторан і кухня.** Гостеві несуть страву, а не кухню. Клієнтський компонент — фондю: прилад на стіл, бо готує гість.
- **Компіляція.** Серверні компоненти — макроси: розгортаються до запуску. Лишається те, що справді працює.
- **Дві програми, одне дерево.** Раніше: сервер дає JSON, клієнт — компоненти. Тепер межа проходить по дереву, а не між проєктами.

## Передбачте

1. `console.log` у серверному компоненті. Де дивитися?

*Міркування:* у терміналі сервера. (У розробці каркаси показують і в браузері.)

2. Клієнтський компонент виконується лише в браузері?

*Міркування:* ні: ще й на сервері під час SSR. `window` у його тілі — помилка.

3. Без `"use client"` файл — серверний?

*Міркування:* файл належить тому, хто його **імпортує**. Утиліта без позначки може бути в обох шарах.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `"use client"` на сторінці «щоб не сварилося» | усе поїхало в браузер | на листок дерева |
| `"use server"` на серверному компоненті | це про **функції**, які кличе клієнт | без позначки |
| RSC заради кабінету з таблицями | складність без вигоди | звичайний клієнт |
| `fetch("/api/…")` до себе з серверного | зайве коло мережею | викликати функцію |

## Шпаргалка

- RSC → дерево; SSR → HTML; гідратація → життя.
- Серверний: `async`, дані, без стану. Клієнтський: стан, події.
- Нове дерево — стан клієнтських живий.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Сервер чи клієнт: а) навігація з посиланнями; б) випадне меню; в) дата «3 хвилини тому», що цокає; г) підсвічений код; ґ) кошик у шапці?

### Рівень 2. Прокрутіть у голові

**2.** Що побачить браузер?

```jsx
import { renderToText } from "./render.js";

const secret = "s3cr3t";
const Check = ({ token }) => <b>{token === secret ? "yes" : "no"}</b>;
console.log(await renderToText(<Check token="abc" />));
```

**3.** А тут?

```jsx
import { registerClientReference } from "react-server-dom-webpack/server.node";
import { renderToText } from "./render.js";

const Card = registerClientReference(() => {}, "card.js", "Card");
const user = { name: "Ann", passwordHash: "x9f" };
console.log(await renderToText(<Card user={user} />, { "card.js#Card": { id: "card.js", chunks: [], name: "Card" } }));
```

### Рівень 3. Написати

**4.** Дерево з повільною частиною: покажіть, що сервер віддає швидке одразу.

### Рівень 4. Глибше

**5.** Чому не можна було просто дозволити `async` звичайним компонентам?

### Відповіді

1. а) сервер; б) клієнт (або `<details>` — і тоді сервер); в) клієнт; г) сервер: бібліотека велика, результат сталий; ґ) число — клієнт, шапка довкола — сервер.

2. `0:["$","b",null,{"children":"no"}]`. Ні `Check`, ні `token`, ні `secret`.

3. Результат:

   ```text
   1:I["card.js",[],"Card"]
   0:["$","$L1",null,{"user":{"name":"Ann","passwordHash":"x9f"}}]
   ```

   Увесь об'єкт разом із `passwordHash`. Пропси клієнтського — публічні, навіть якщо він їх не показує.

4. Один з розв'язків:

   ```jsx
   import { Suspense } from "react";
   import { PassThrough } from "node:stream";
   import { renderToPipeableStream } from "react-server-dom-webpack/server.node";

   const Slow = async () => {
     await new Promise((done) => setTimeout(done, 600));
     return <i>slow</i>;
   };
   const start = performance.now();
   const stream = new PassThrough();
   renderToPipeableStream(<main><h1>fast</h1><Suspense fallback="..."><Slow /></Suspense></main>).pipe(stream);
   for await (const chunk of stream) console.log(performance.now() - start < 400 ? "early" : "late ", String(chunk).trimEnd());
   ```

   ```text
   early 1:"$Sreact.suspense"
   0:["$","main",null,{"children":[["$","h1",null,{"children":"fast"}],["$","$1",null,{"fallback":"...","children":"$L2"}]]}]
   late  2:["$","i",null,{"children":"slow"}]
   ```
   `$L1` у першому шматку — обіцянка: рядок 1 прийде пізніше.

5. Клієнтський компонент виконується багато разів і має відновлюватися зі станом: новий проміс щорендеру означав би нове чекання. Серверний виконується раз, переривати його нема заради чого, і результат — дані, а не екземпляр. Одна синтаксична дрібниця спирається на зовсім інше життя компонента.
