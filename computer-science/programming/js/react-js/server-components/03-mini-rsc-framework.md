# Власний каркас на серверних компонентах

Next.js здається чарами, доки не зробиш те саме на сто рядків: прочитати `"use client"`, намалювати дерево, перетворити його на HTML, оживити в браузері. Зробимо — без збирача, самим Node.js.

Пов'язані нотатки: [02-flight-protocol.md](02-flight-protocol.md), [05-server-functions.md](05-server-functions.md), [06-streaming-ssr-and-hydration.md](06-streaming-ssr-and-hydration.md), [[Серверні компоненти — зміст]].

---

## 1. Що робить збирач

Одна й та сама стрічка `import { Like } from "./Like.jsx"` означає різне:

| Хто імпортує | `"use client"` файл стає | `"use server"` файл стає |
|---|---|---|
| RSC-шар | посиланням на модуль | справжніми функціями з номером |
| SSR-шар і браузер | справжнім кодом | функцією, що шле запит |

Node.js дозволяє втрутитися в завантаження модулів. Отже, ось увесь наш «збирач»:

`loader.mjs`

```js
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { transformSync } from "esbuild";

const isServerLayer = process.execArgv.includes("react-server");

const proxy = (source, id) => {
  const names = [...source.matchAll(/export const (\w+)/g)].map((match) => match[1]);
  return [
    'import { registerClientReference } from "react-server-dom-webpack/server.node";',
    ...names.map((name) => `export const ${name} = registerClientReference(() => {}, "${id}", "${name}");`),
  ].join("\n");
};

registerHooks({
  load(url, context, next) {
    if (!url.endsWith(".jsx")) return next(url, context);
    const source = readFileSync(new URL(url), "utf8");
    const id = `.${url.slice(url.lastIndexOf("/"))}`;
    const isClient = /^\s*"use client"/.test(source);
    const code = isClient && isServerLayer ? proxy(source, id) : transformSync(source, { loader: "jsx", jsx: "automatic" }).code;
    return { format: "module", source: code, shortCircuit: true };
  },
});
```

Код клієнтського файлу в RSC-шар **не потрапляє взагалі** — навіть якщо там помилка на першому рядку.

## 2. Застосунок

`Like.jsx`

```jsx
"use client";

import { useState } from "react";

export const Like = ({ initial }) => {
  const [likes, setLikes] = useState(initial);
  return <button onClick={() => setLikes(likes + 1)}>{likes}</button>;
};
```

`Page.jsx`

```jsx
import { Suspense } from "react";
import { Like } from "./Like.jsx";

const articles = { tea: { title: "Tea", likes: 5 }, jam: { title: "Jam", likes: 2 } };
const after = (ms, value) => new Promise((done) => setTimeout(done, ms, value));

const Reviews = async ({ id }) => <p>reviews of {await after(50, id)}</p>;

export const Page = async ({ id }) => {
  const article = articles[id];
  return (
    <main>
      <h1>{article.title}</h1>
      <Like initial={article.likes} />
      <Suspense fallback={<i>loading</i>}>
        <Reviews id={id} />
      </Suspense>
    </main>
  );
};
```

## 3. RSC-шар

Окремий процес із умовою `react-server`. Бере адресу — віддає Flight.

`rsc.jsx`

```jsx
import { renderToPipeableStream } from "react-server-dom-webpack/server.node";
import { Page } from "./Page.jsx";

const clientModules = new Proxy({}, {
  get: (_, key) => {
    const [id, name] = String(key).split("#");
    return { id, name, chunks: [] };
  },
});
renderToPipeableStream(<Page id={process.argv[2]} />, clientModules).pipe(process.stdout);
```

```sh
node --conditions react-server --import ./loader.mjs rsc.jsx tea
```

```text
1:I["./Like.jsx",[],"Like"]
2:"$Sreact.suspense"
0:["$","main",null,{"children":[["$","h1",null,{"children":"Tea"}],["$","$L1",null,{"initial":5}],["$","$2",null,{"fallback":["$","i",null,{"children":"loading"}],"children":"$L3"}]]}]
3:["$","p",null,{"children":["reviews of ","tea"]}]
```

У справжньому каркасі список клієнтських модулів готує збирач: який шматок коду за якою адресою.

## 4. SSR-шар

Читає Flight, підставляє **справжні** клієнтські компоненти й друкує HTML.

`ssr.jsx`

```jsx
import { use } from "react";
import { renderToPipeableStream } from "react-dom/server";

const modules = { "./Like.jsx": await import("./Like.jsx") };
globalThis.__webpack_require__ = (id) => modules[id];
const { createFromNodeStream } = await import("react-server-dom-webpack/client.node");

const moduleMap = new Proxy({}, { get: (_, id) => new Proxy({}, { get: (_, name) => ({ id, name, chunks: [] }) }) });
const tree = createFromNodeStream(process.stdin, { moduleMap, serverModuleMap: null, moduleLoading: null });
const Root = () => use(tree);

const { pipe } = renderToPipeableStream(<html><body><Root /></body></html>, {
  onAllReady: () => pipe(process.stdout),
});
```

```sh
node --conditions react-server --import ./loader.mjs rsc.jsx tea | node --import ./loader.mjs ssr.jsx
```

```text
<!DOCTYPE html><html><head></head><body><main><h1>Tea</h1><button>5</button><!--$--><p>reviews of <!-- -->tea</p><!--/$--></main></body></html>
```

Два процеси й труба. У Next.js обидва шари живуть в одному процесі, у двох окремих графах модулів, — і потоки з'єднано так само.

## 5. Браузер

Отримує HTML (щоб показати) і той самий Flight (щоб оживити). Каркаси вшивають рядки Flight у HTML маленькими `<script>`. Перехід на іншу сторінку — запит лише по Flight:

```jsx
import { Like } from "./Like.jsx";

globalThis.__webpack_require__ = (id) => ({ "./Like.jsx": { Like } })[id];
const { createFromReadableStream } = await import("react-server-dom-webpack/client.browser");

const answers = {
  tea: '1:I["./Like.jsx",[],"Like"]\n0:["$","main",null,{"children":[["$","h1","h",{"children":"Tea"}],["$","$L1","l",{"initial":5}]]}]\n',
  jam: '1:I["./Like.jsx",[],"Like"]\n0:["$","main",null,{"children":[["$","h1","h",{"children":"Jam"}],["$","$L1","l",{"initial":2}]]}]\n',
};
const fetchTree = async (id) => {
  await sleep(50);
  return new Response(answers[id]).body;
};

const cache = new Map();
const load = (id) => cache.get(id) ?? cache.set(id, createFromReadableStream(await_(fetchTree(id)))).get(id);
const await_ = (promise) =>
  new ReadableStream({
    async start(controller) {
      for await (const chunk of await promise) controller.enqueue(chunk);
      controller.close();
    },
  });

let navigate;
const Router = () => {
  const [id, setId] = useState("tea");
  const [pending, start] = useTransition();
  navigate = (next) => start(() => setId(next));
  return <div data-pending={pending}>{use(load(id))}</div>;
};
await render(<Suspense><Router /></Suspense>);
await sleep(400);
$("button").click();
await settle();
console.log(text());
navigate("jam");
await settle();
console.log(text(), "| pending:", $("div").dataset.pending);
await sleep(200);
console.log(text());
```

```text
Tea6
Tea6 | pending: true
Jam6
```

Ось увесь маршрутизатор: адреса → дерево, перехід → старий екран живий, поки нове в дорозі.

Але погляньте на останній рядок: статтю змінили, а лайків 6, а не 2. `Like` на тому самому місці — **той самий** екземпляр, і `useState(initial)` нового значення не бачить. Ліки звичні: `key={id}` на сторінці.

## 6. Чого бракує до справжнього

| Справа | Навіщо |
|---|---|
| збирач із двома графами | шматки коду, стилі, хеші в назвах |
| маршрути з вкладеними макетами | перемалювати лише змінену гілку |
| попереднє завантаження | перехід без очікування |
| кеш на сервері й у браузері | [09-next-caching.md](09-next-caching.md) |
| межі помилок, 404, переадресація | HTTP-статуси в потоці |
| серверні функції | [05-server-functions.md](05-server-functions.md) |
| гаряча заміна | обидва шари |

## 7. Чому модулі — серце справи

Здається, головне в RSC — рендер. Насправді рендер майже той самий, а нове — **система модулів**: одна адреса файла дає різний вміст залежно від того, хто питає.

Ідея не нова. Умовні експорти в `package.json` (`"browser"`, `"node"`, `"react-server"`) уже роками віддають різні файли різним споживачам. RSC додав другий крок: різне не лише для **середовища**, а й для **шару** в тому самому середовищі. SSR-шар і RSC-шар працюють в одному Node.js, але для першого `react` — повний, для другого — урізаний.

Звідси — головна складність для збирачів. Звичайний збирач має одну точку входу й один граф. Тут графи ростуть один з одного:

```text
1. Почати з page.jsx у серверному графі
2. Натрапили на "use client" → запам'ятати файл, підставити посилання
3. Усі такі файли → точки входу клієнтського графа
4. У ньому натрапили на "use server" → ці файли мають бути й у серверному графі
5. Повторювати, доки з'являється нове
```

Чому це не можна зробити «на льоту» в продукті? Тому що браузерові треба сказати **адресу** шматка з кодом `Like`, а її знає лише завершена збірка. Список «модуль → шматок» і є маніфестом, який рендерер отримує другим аргументом.

## 8. Один React чи два

У процесі сервера завантажено два примірники React: повний і серверний. Це зазвичай смертельна помилка («Invalid hook call»), а тут — норма. Чому не ламається?

Хук шукає диспетчер у **своєму** примірникові пакета. Серверні компоненти викликає серверний рендерер — обидва зі свого шару; клієнтські під час SSR викликає `react-dom/server` — теж зі свого. Примірники не зустрічаються: між ними лише текст Flight.

Ламається тоді, коли пакет із хуками потрапив не в той граф. Тому бібліотека, яку каркас лишив «зовнішньою» (не пропустив через збирач), може отримати не той `react`, — і помилка звучить, ніби винні ви. У Next.js на це впливає `serverExternalPackages`.

## 9. Від іграшки до каркаса: що з чого виростає

| В іграшці | У Next.js | Чому складніше |
|---|---|---|
| `registerHooks` і регулярний вираз | плагіни Turbopack/webpack із розбором дерева | `export *`, стилі, карти коду |
| окремий процес на запит | обидва шари в одному процесі | сотні мілісекунд на запуск |
| `Map` дерев у браузері | кеш сегментів зі строком | оновити лише змінене |
| `key` на сторінку | дерево сегментів | макети мусять вижити |
| `{ tea, jam }` | маршрути з параметрами | попередній рендер частини |

Кожен рядок правої колонки можна зрозуміти з лівого. Це й був намір вправи: не замінити каркас, а перестати бачити в ньому чари.

## Ключовий приклад: чому клієнтський компонент не імпортує серверного

```jsx
"use client";
import { Reviews } from "./Reviews.jsx";
```

**Пояснення 1 — через шари.** Файл, що його імпортує клієнтський, потрапляє в клієнтський граф. `Reviews` став би клієнтським — разом із запитом до бази.

**Пояснення 2 — через час.** Коли клієнтський компонент працює, серверний рендер уже закінчився. Викликати нікого.

**Пояснення 3 — через Flight.** Сервер описав `Like` посиланням і всередину не заходив. Дізнатися, що там потрібні `Reviews`, він не може — хіба їх **дали** йому ззовні:

`Tabs.jsx`

```jsx
"use client";

import { useState } from "react";

export const Tabs = ({ children }) => {
  const [open, setOpen] = useState(true);
  return <div><button onClick={() => setOpen(!open)}>toggle</button>{open && children}</div>;
};
```

`compose.jsx`

```jsx
import { renderToPipeableStream } from "react-server-dom-webpack/server.node";
import { Tabs } from "./Tabs.jsx";

const Reviews = async () => <p>from the database</p>;
const manifest = { "./Tabs.jsx#Tabs": { id: "./Tabs.jsx", name: "Tabs", chunks: [] } };
renderToPipeableStream(<Tabs><Reviews /></Tabs>, manifest).pipe(process.stdout);
```

```sh
node --conditions react-server --import ./loader.mjs compose.jsx
```

```text
1:I["./Tabs.jsx",[],"Tabs"]
0:["$","$L1",null,{"children":"$L2"}]
2:["$","p",null,{"children":"from the database"}]
```

`children` клієнтського компонента — готова розмітка. `Reviews` виконано на сервері, навіть якщо вкладку ніхто не відкриє.

**Урок:** «імпортувати» — питання модулів, «бути всередині» — питання дерева. Це різні речі.

## Кілька способів зрозуміти

- **Конвеєр оболонки.** `rsc | ssr | browser`: кожен читає текст і пише текст.
- **Два словники.** Слово `Like` у серверному словнику — «див. модуль №1», у клієнтському — саме тлумачення.

## Передбачте

1. У `Like.jsx` на верхньому рівні — `window.x = 1`. Чи впаде RSC-шар?

*Міркування:* ні: файла там немає. Впаде SSR.

2. `Page.jsx` імпортує `lodash` і той не вжито в клієнтських. Скільки його в браузері?

*Міркування:* нуль.

3. Чи можна запустити RSC без SSR?

*Міркування:* так: браузер отримає порожню сторінку й сам попросить Flight. Буде повільніший перший показ.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Новий проміс дерева щорендеру | безкінечний `Suspense` | кеш за адресою |
| Змінити адресу не в переході | блимає заглушка | `startTransition` |
| `initial` і чекати оновлень | старе значення | `key` або керований пропс |
| Два примірники React між шарами SSR | збій хуків | один на шар |

## Шпаргалка

- `"use client"` у RSC → `registerClientReference`.
- RSC → Flight → (SSR → HTML) + (браузер → гідратація).
- Серверне в клієнтське — лише через `children`/пропси.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Скільки разів на один перший показ виконаються `Page`, `Reviews`, `Like`?

### Рівень 2. Знайти

**2.** У `loader.mjs` імена шукають виразом `export const`. Що зламається?

### Рівень 3. Написати

**3.** Додайте `"use server"`: у RSC-шарі — зареєструвати функції, у клієнтському — підставити ті, що шлють запит.

**4.** HTTP-сервер для нашого каркаса: `/tea` → HTML, `/tea` із заголовком `RSC: 1` → Flight.

### Рівень 4. Глибше

**5.** Чому SSR-шар не може просто взяти дерево з пам'яті RSC-шару, без перетворення в текст?

### Відповіді

1. `Page` і `Reviews` — по разу, у RSC. `Like` — двічі: у SSR і в браузері.

2. `export default`, `export { A }`, `export function`, `export * from`. Справжні збирачі розбирають дерево коду. А `"use client"` шукаємо на початку файлу — і це правильно: позначка діє лише перед імпортами.

3. Один з розв'язків:

   ```js
   const serverFile = (source, id) => {
     const names = [...source.matchAll(/export const (\w+)/g)].map((match) => match[1]);
     return isServerLayer
       ? `${source}\nimport { registerServerReference } from "react-server-dom-webpack/server.node";\n` +
           names.map((name) => `registerServerReference(${name}, "${id}", "${name}");`).join("\n")
       : 'import { createServerReference } from "react-server-dom-webpack/client";\n' +
           names.map((name) => `export const ${name} = createServerReference("${id}#${name}", globalThis.callServer);`).join("\n");
   };
   ```
   Сервер **дописує** до коду, клієнт код **замінює**. Запущений приклад — у [05-server-functions.md](05-server-functions.md).

4. `serve.mjs`

   ```js
   import { spawn } from "node:child_process";
   import { createServer } from "node:http";

   const layer = (file, flags, args = []) => spawn("node", [...flags, "--import", "./loader.mjs", file, ...args], { stdio: ["pipe", "pipe", "inherit"] });

   const server = createServer((request, response) => {
     const id = request.url.slice(1);
     if (!["tea", "jam"].includes(id)) return response.writeHead(404).end("not found");
     const rsc = layer("rsc.jsx", ["--conditions", "react-server"], [id]);
     response.setHeader("Vary", "RSC");
     if (request.headers.rsc) {
       response.setHeader("Content-Type", "text/x-component");
       return rsc.stdout.pipe(response);
     }
     response.setHeader("Content-Type", "text/html");
     const ssr = layer("ssr.jsx", []);
     rsc.stdout.pipe(ssr.stdin);
     ssr.stdout.pipe(response);
   });

   server.listen(0, async () => {
     const base = `http://localhost:${server.address().port}`;
     const html = await (await fetch(`${base}/jam`)).text();
     const flight = await (await fetch(`${base}/jam`, { headers: { RSC: "1" } })).text();
     console.log(html.includes("<h1>Jam</h1>"), html.includes("reviews of"), flight.startsWith("1:I"), (await fetch(`${base}/etc`)).status);
     server.close();
     server.closeAllConnections();
   });
   ```

   ```sh
   node serve.mjs
   ```

   ```text
   true true true 404
   ```
   `Vary: RSC` — щоб кеш не віддав Flight замість HTML: адреса та сама. Список дозволених `id` — бо рядок від користувача йде аргументом у процес.

5. У пам'яті — елементи з посиланнями замість клієнтських компонентів, створені **іншим** примірником React. Текст — чітка межа: SSR отримує рівно те, що й браузер, тож їхні результати збігаються, і гідратація не знайде розбіжностей. Помилка серіалізації теж видна одразу, а не лише в браузері.
