# Дані в серверних компонентах

`const user = await db.users.get(id)` прямо в компоненті — і не потрібні ні маршрут API, ні стан завантаження, ні бібліотека кешу. Здається, що все вирішено. Насправді старі питання лишилися, просто змінили обличчя: що завантажувати паралельно, як не сходити в базу двічі, хто чекає і хто бачить заглушку.

Пов'язані нотатки: [06-streaming-ssr-and-hydration.md](06-streaming-ssr-and-hydration.md), [04-client-server-boundary.md](04-client-server-boundary.md), [09-next-caching.md](09-next-caching.md), [14-use.md](../hooks/14-use.md), [[Серверні компоненти — зміст]].

---

## 1. Дані поруч із компонентом

Історія ходила по колу. Спершу шаблон отримував усе від контролера: зміна шаблону — зміна контролера. Потім компоненти самі робили `fetch` в ефектах: зручно поруч, але водоспад через мережу користувача. Потім завантажувачі маршрутів: швидко, але дані знову далеко від місця, де їх показують.

Серверний компонент повертає дані **поруч**, а водоспад переносить туди, де він коштує міліметри: між сервером і базою — частки мілісекунди, а не сотні, як від телефона до сервера. Один запит браузера — і всі походи за даними всередині нього.

Але «водоспад дешевий» не означає «безплатний». Десять послідовних запитів по 30 мс — 300 мс.

## 2. Водоспади: знайти й розірвати

Звідки береться послідовність:

**Два `await` поспіль**, що один від одного не залежать:

```jsx
const user = await getUser(id);
const posts = await getPosts(id);
```

**Вкладеність:** батько чекає, перш ніж повернути дітей, — діти ще не почалися.

Виміряймо обидва й ліки. Flight-рендер тут — лише спосіб виконати дерево:

`lab.js`

```js
import { PassThrough } from "node:stream";
import { renderToPipeableStream } from "react-server-dom-webpack/server.node";

export const after = (ms, value) => new Promise((done) => setTimeout(done, ms, value));
export const renderTree = async (tree) => {
  const stream = new PassThrough();
  renderToPipeableStream(tree, {}).pipe(stream);
  return (await stream.toArray()).join("").trimEnd();
};
export const time = async (name, tree) => {
  const start = performance.now();
  await renderTree(tree);
  console.log(name.padEnd(22), `about ${Math.round((performance.now() - start) / 200) * 200} ms`);
};
```

```jsx
import { Suspense } from "react";
import { after, renderTree, time } from "./lab.js";

await renderTree(<i />);
const get = (value) => after(400, value);
const Posts = async () => <p>{await get("posts")}</p>;

const Sequential = async () => {
  const user = await get("user");
  const posts = await get("posts");
  return <p>{user}{posts}</p>;
};
const Nested = async () => <main>{await get("user")}<Posts /></main>;
const Together = async () => {
  const [user, posts] = await Promise.all([get("user"), get("posts")]);
  return <p>{user}{posts}</p>;
};
const Name = async () => <b>{await get("user")}</b>;
const Siblings = () => <main><Name /><Posts /></main>;

await time("two awaits", <Sequential />);
await time("parent, then child", <Nested />);
await time("Promise.all", <Together />);
await time("siblings", <Siblings />);
```

```text
two awaits             about 800 ms
parent, then child     about 800 ms
Promise.all            about 400 ms
siblings               about 400 ms
```

**Сусіди йдуть паралельно**: React не чекає на першого, щоб почати другого. Тому часто досить **опустити** `await` із батька в окремий компонент — і водоспад зник, ще й межу `Suspense` можна поставити довкола кожного.

Справжня залежність («спершу користувач, потім пости його міста») — не вада, її не розпаралелити. Її можна лише сховати: в один запит із `JOIN`, або показати перше, поки їде друге.

## 3. `cache`: один запит на один рендер

Користувач потрібен шапці, меню й сторінці. Передавати пропсом крізь усе дерево? На сервері є простіше: нехай кожен питає сам, а функція запам'ятає відповідь.

```jsx
import { cache } from "react";
import { after, renderTree } from "./lab.js";

let queries = 0;
const load = async (id) => {
  queries++;
  return after(10, { id, name: "Ann" });
};
const getUser = cache(load);
const Name = async ({ get }) => <b>{(await get(1)).name}</b>;
const Page = ({ get }) => <main><Name get={get} /><Name get={get} /><Name get={get} /></main>;

await renderTree(<Page get={load} />);
console.log("plain:", queries);
queries = 0;
await renderTree(<Page get={getUser} />);
console.log("cache:", queries);
await renderTree(<Page get={getUser} />);
console.log("cache, second request:", queries);
```

```text
plain: 3
cache: 1
cache, second request: 2
```

Пам'ять живе **рівно один рендер**. Це не кеш у звичному сенсі (не зберігає між запитами), а спільна пам'ять запиту. Саме тому вона безпечна: дані одного користувача не дістануться іншому.

Тонкощі, через які `cache` «не працює»:

```jsx
import { cache } from "react";
import { renderTree } from "./lab.js";

const counted = (calls = []) => cache((argument) => void calls.push(argument) ?? calls.length);
const check = async (name, use) => {
  const calls = [];
  const get = counted(calls);
  const Probe = () => void use(get);
  await renderTree(<Probe />);
  console.log(name.padEnd(28), "calls:", calls.length);
};
await check("same primitive", (get) => [get(1), get(1)]);
await check("number and string", (get) => [get(1), get("1")]);
await check("equal objects", (get) => [get({ id: 1 }), get({ id: 1 })]);
const same = { id: 1 };
await check("the same object", (get) => [get(same), get(same)]);
const outside = [];
const get = counted(outside);
get(1);
get(1);
console.log("outside of a render".padEnd(28), "calls:", outside.length);
```

```text
same primitive               calls: 1
number and string            calls: 2
equal objects                calls: 2
the same object              calls: 1
outside of a render          calls: 2
```

- Ключ — аргументи через `Object.is`. Передавайте прості значення, а не об'єкти-параметри.
- `cache(load)` викликайте **раз**, на рівні модуля. `cache` усередині компонента щоразу створює нову пам'ять.
- Поза рендером пам'яті немає.
- Помилка теж запам'ятовується: повторний виклик у тому самому рендері кине її ж.

## 4. Почати раніше: попереднє завантаження

`cache` дає ще один прийом: **почати** запит, не чекаючи на нього. Нижчий компонент згодом викличе ту саму функцію й отримає вже запущений проміс.

```jsx
import { cache } from "react";
import { after, renderTree, time } from "./lab.js";

await renderTree(<i />);
const getArticle = cache((id) => after(400, id));
const getReviews = cache((id) => after(400, id));
const Reviews = async ({ id }) => <p>{await getReviews(id)}</p>;
const Slow = async ({ id }) => <main>{await getArticle(id)}<Reviews id={id} /></main>;
const Fast = async ({ id }) => {
  getReviews(id);
  return <main>{await getArticle(id)}<Reviews id={id} /></main>;
};
await time("nested", <Slow id={1} />);
await time("nested with preload", <Fast id={2} />);
```

```text
nested                 about 800 ms
nested with preload    about 400 ms
```

Один рядок без `await`. `Reviews` нічого не знає: лишається самодостатнім. Але зважте на відхилення: якщо `getReviews` впаде, поки на нього ніхто не чекає (стаття не знайшлася, і `Reviews` не намалювали), Node.js побачить необроблений проміс. Запобіжник — `void getReviews(id).catch(() => {})`.

## 5. Не чекати взагалі: проміс униз

Серверний компонент може передати **незавершений проміс** клієнтському. Той прочитає його через `use` під своєю межею:

```jsx
export const Page = async ({ id }) => {
  const article = await getArticle(id);
  const comments = getComments(id);
  return (
    <main>
      <Article article={article} />
      <Suspense fallback={<Skeleton />}>
        <Comments promise={comments} />
      </Suspense>
    </main>
  );
};
```

```jsx
"use client";

export const Comments = ({ promise }) => {
  const comments = use(promise);
  const [open, setOpen] = useState(false);
  return <button onClick={() => setOpen(!open)}>{open ? comments.join() : comments.length}</button>;
};
```

Сторінка не чекає, запит почався на сервері, компонент інтерактивний. Проміс їде рядком `$@N`, а значення — коли буде.

Коли що обрати:

| | `await` у серверному | проміс у клієнтський |
|---|---|---|
| вміст лише показують | так | зайвий код у браузері |
| потрібна взаємодія з даними | передати готове | так, якщо повільні |
| дані великі, видно частину | так, з відбором | поїдуть усі |

## 6. Гарячі точки

**Запит у циклі (N+1).** Сто рядків, у кожному `await getAuthor(row.authorId)`. `cache` об'єднає однакових авторів, але різних — ні. Потрібне **збирання в пачку**: усі виклики, зроблені за один такт, ідуть одним запитом `WHERE id IN (…)`.

```jsx
import { cache } from "react";
import { renderTree } from "./lab.js";

const queries = [];
const findAuthors = async (ids) => {
  queries.push(`WHERE id IN (${ids})`);
  return new Map(ids.map((id) => [id, `author ${id}`]));
};
const createLoader = (batch) => {
  let waiting = [];
  const flush = async () => {
    const group = waiting;
    waiting = [];
    try {
      const found = await batch(group.map(({ id }) => id));
      for (const { id, resolve } of group) resolve(found.get(id));
    } catch (error) {
      for (const { reject } of group) reject(error);
    }
  };
  return (id) =>
    new Promise((resolve, reject) => {
      if (!waiting.length) setImmediate(flush);
      waiting.push({ id, resolve, reject });
    });
};
const requestLoader = cache(() => createLoader(findAuthors));
const getAuthor = cache((id) => requestLoader()(id));
const Row = async ({ authorId }) => <li>{await getAuthor(authorId)}</li>;
await renderTree(<ul>{[1, 2, 1, 3, 2].map((id, i) => <Row key={i} authorId={id} />)}</ul>);
console.log(queries);
```

```text
[ 'WHERE id IN (1,2,3)' ]
```

П'ять рядків, троє авторів, один запит. `cache(() => createLoader(…))` без аргументів — спосіб мати **один об'єкт на запит**: те, що в інших каркасах звуть «контекстом запиту». Так само тримають сесію чи журнал із номером запиту.

**Зайвий шлях через власний API.** `fetch("http://localhost/api/posts")` із серверного компонента — зайва мережа, серіалізація й загублені cookie. Викличте ту саму функцію напряму. API лишіть для чужих клієнтів: мобільного застосунку, партнерів.

**Вікно для читання чужого.** `id` з адреси — ввід користувача. Серверний компонент перевіряє права так само, як і обробник запиту.

## 7. Коли серверних компонентів не досить

- **Нескінченна прокрутка, пошук на кожну літеру, опитування, живі дані** — клієнт із TanStack Query або SWR. Перші дані сервер може передати як початкові.
- **Оновити, коли вікно знову у фокусі**, спільний кеш між сторінками — теж туди.
- **Веб-сокет** — лише клієнт.

Звичний розподіл: сервер дає **перший стан** сторінки, клієнт веде **живу частину**.

## Ключовий приклад: профіль із трьома запитами

Користувач (100), пости (300), друзі (500). Пости потребують `user.id`, який і так є в адресі.

**Спосіб 1 — послідовно.** 900 мс до першого байта.

**Спосіб 2 — `Promise.all`.** 500 мс, але швидке чекає на повільне.

**Спосіб 3 — окремі компоненти під межами.** Кожен — коли готовий, ще й код розпався на самодостатні частини.

```jsx
import { Suspense } from "react";
import { PassThrough } from "node:stream";
import { renderToPipeableStream } from "react-server-dom-webpack/server.node";
import { after, renderTree } from "./lab.js";

await renderTree(<i />);
const part = (name, ms) => async () => <p>{await after(ms, name)}</p>;
const [User, Posts, Friends] = [part("user", 200), part("posts", 600), part("friends", 1000)];
const One = async () => <main><p>{await after(200, "user")}</p><p>{await after(600, "posts")}</p><p>{await after(1000, "friends")}</p></main>;
const All = async () => <main>{(await Promise.all([after(200, "user"), after(600, "posts"), after(1000, "friends")])).map((name) => <p key={name}>{name}</p>)}</main>;
const Split = () => <main>{[User, Posts, Friends].map((Part, i) => <Suspense key={i} fallback="..."><Part /></Suspense>)}</main>;
for (const [name, Page] of Object.entries({ One, All, Split })) {
  const start = performance.now();
  const stream = new PassThrough();
  const seen = {};
  renderToPipeableStream(<Page />, {}).pipe(stream);
  for await (const chunk of stream) for (const word of ["user", "posts", "friends"]) if (String(chunk).includes(`"${word}"`)) seen[word] ??= Math.round((performance.now() - start) / 200) * 200;
  console.log(name.padEnd(5), seen);
}
```

```text
One   { user: 1800, posts: 1800, friends: 1800 }
All   { user: 1000, posts: 1000, friends: 1000 }
Split { user: 200, posts: 600, friends: 1000 }
```

**Урок:** спершу зробіть запити паралельними, тоді вирішіть, хто на кого **має** чекати на екрані. Це два різні питання: перше — про швидкість, друге — про вигляд.

## Кілька способів зрозуміти

- **Покупки списком.** Водоспад — ходити в крамницю за кожним продуктом. `Promise.all` — один похід. `cache` — записка на холодильнику «молоко вже купують». Пачка — сусід збирає замовлення з усього під'їзду.
- **Дерево викликів.** Компоненти — функції; де стоїть `await`, там і стоїть усе піддерево.

## Передбачте

1. `await Promise.all([a(), b()])`, `b` падає за 10 мс, `a` триває секунду. Коли побачимо помилку?

*Міркування:* за 10 мс. `a` триватиме марно. Потрібні обидва результати попри збій — `Promise.allSettled`.

2. `cache` навколо функції, що **змінює** базу.

*Міркування:* другий виклик із тими самими аргументами не виконається. Лише для читання.

3. Компонент прочитав користувача через `cache`, а вкладений змінив його в базі й читає знову.

*Міркування:* отримає старе. Але рендер і не повинен нічого змінювати.

4. Чи поділяють пам'ять `cache` дві одночасні сторінки різних користувачів?

*Міркування:* ні: вона прив'язана до свого рендеру.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `await` у макеті | чекає вся сторінка | опустити в компонент під `Suspense` |
| `cache` усередині компонента | завжди порожня | на рівні модуля |
| Об'єкт-аргумент у `cache` | ніколи не збігається | прості значення |
| Глобальний `Map` як кеш користувача | чужі дані | `cache` |
| `fetch` до свого ж API | зайва мережа | спільна функція |

## Шпаргалка

- Сусіди паралельно; `await` у батька зупиняє дітей.
- `cache` = пам'ять одного рендеру, ключ — `Object.is`.
- Запустити без `await` → попереднє завантаження.
- Проміс пропсом + `use` → не чекати на сервері.
- N+1 → завантажувач пачками, один на запит.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Скільки триватиме: `A` (100 мс), усередині нього сусіди `B` (200) і `C` (300), у `C` — `D` (100)?

**2.** Чому не можна покласти користувача в змінну модуля?

### Рівень 2. Знайти помилку

**3.** Чому три запити замість одного?

```jsx
const Avatar = async ({ id }) => {
  const getUser = cache(loadUser);
  const user = await getUser(id);
  return <img src={user.avatar} alt={user.name} />;
};
```

**4.** Чому `Suspense` не допомагає: сторінка біла дві секунди?

```jsx
export const Page = async () => {
  const stats = await getStats();
  return <Suspense fallback={<Skeleton />}><Stats stats={stats} /></Suspense>;
};
```

### Рівень 3. Написати

**5.** `cache` власноруч через `AsyncLocalStorage`.

**6.** `withTimeout(promise, ms, fallback)` для необов'язкового блоку: за 50 мс не встиг — показуємо запасне.

### Рівень 4. Глибше

**7.** GraphQL і Relay розв'язують ту саму задачу — дані поруч із компонентом без водоспаду. Чим відрізняється підхід?

### Відповіді

1. 100 + 300 + 100 = 500 мс: найдовший ланцюг.

2. Модуль один на всі запити процесу. Два одночасні запити перезапишуть одне одного — і хтось побачить чуже.

3. Нова пам'ять у кожному екземплярі. Винести `getUser` за межі компонента.

4. Чекає сама `Page`, а вона **над** межею. `await` — усередину `Stats`.

5. Один з розв'язків:

   ```jsx
   import { AsyncLocalStorage } from "node:async_hooks";

   const requests = new AsyncLocalStorage();
   const cache = (load) => (...args) => {
     const memory = requests.getStore();
     if (!memory) return load(...args);
     if (!memory.has(load)) memory.set(load, { children: new Map() });
     let node = memory.get(load);
     for (const argument of args) {
       if (!node.children.has(argument)) node.children.set(argument, { children: new Map() });
       node = node.children.get(argument);
     }
     if (!("result" in node)) node.result = load(...args);
     return node.result;
   };
   let calls = 0;
   const get = cache(async (a, b) => `${a}${b}#${++calls}`);
   const request = () => requests.run(new Map(), async () => Promise.all([get(1, 2), get(1, 2), get(2, 1)]));
   console.log(await Promise.all([request(), request()]));
   ```

   ```text
   [ [ '12#1', '12#1', '21#2' ], [ '12#3', '12#3', '21#4' ] ]
   ```
   Дерево за аргументами, як і в React. Два одночасні запити не бачать пам'яті одне одного.

6. Один з розв'язків:

   ```jsx
   import { after, renderTree } from "./lab.js";

   const withTimeout = (promise, ms, fallback) => Promise.race([promise.catch(() => fallback), after(ms, fallback)]);
   const Ads = async ({ ms }) => <p>{await withTimeout(after(ms, "ads"), 100, "no ads")}</p>;
   console.log(await renderTree(<Ads ms={1} />));
   console.log(await renderTree(<Ads ms={400} />));
   ```

   ```text
   0:["$","p",null,{"children":"ads"}]
   0:["$","p",null,{"children":"no ads"}]
   ```
   Запит при цьому триває. Щоб справді його спинити, передайте `AbortSignal.timeout(100)` у `fetch`.

7. Relay збирає потреби **статично**: фрагменти всіх компонентів під час збірки зливаються в один запит, тож водоспад неможливий, але потрібні схема, компілятор і дисципліна фрагментів. Серверні компоненти дізнаються потреби **під час виконання**: що намалювали, те й спитали; це проста мова й будь-яке джерело, зате водоспади можливі, і зникають вони зусиллям (сусіди, попередній старт, пачки). Відстань теж різна: Relay економить рейси браузера, RSC робить рейси короткими. Великі команди поєднують обидва.
