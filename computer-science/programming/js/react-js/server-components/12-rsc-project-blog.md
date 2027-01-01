# Проєкт: блог із коментарями

Зберемо все разом: оболонка з кешу, коментарі потоком, дія з перевіркою й захистом від повтору, права власника, стрічка RSS і тести, що ходять по HTTP. Проєкт невеликий, але кожне рішення в ньому — відповідь на питання з попередніх нотаток, і після коду ми пройдемося по цих рішеннях.

Пов'язані нотатки: [08-next-app-router.md](08-next-app-router.md), [09-next-caching.md](09-next-caching.md), [10-next-mutations-and-auth.md](10-next-mutations-and-auth.md), [11-rsc-testing-and-debugging.md](11-rsc-testing-and-debugging.md), [[Серверні компоненти — зміст]].

---

## 1. Вимоги й рішення до коду

| Частина | Хто бачить | Як часто міняється | Рішення |
|---|---|---|---|
| список статей | усі однаково | раз на день | `"use cache"`, мітка `articles` |
| стаття | усі однаково | зрідка | `"use cache"`, мітка `article:slug` |
| коментарі | усі, але кнопка «видалити» — автор | щохвилини | під `Suspense`, без кешу |
| форма | однакова | — | клієнтський острівець |
| «хто я» | кожен свій | — | cookie, під `Suspense` |

Таблицю складають **до** першого файлу: з неї випливає і де межі, і де двері в клієнт, і які мітки.

Клієнтським буде один компонент — форма. Усе інше, навіть видалення, обійдеться без коду в браузері.

## 2. Дані

`next.config.mjs`

```js
export default { cacheComponents: true, partialPrefetching: true };
```

Базу замінює об'єкт у пам'яті: щоб застосунок запускався без нічого. Межа та сама, що була б із PostgreSQL: увесь доступ — у цьому файлі.

`lib/data.js`

```js
import "server-only";
import { cache } from "react";
import { cacheLife, cacheTag } from "next/cache";
import { cookies } from "next/headers";

export const tags = { articles: "articles", article: (slug) => `article:${slug}` };

const db = (globalThis.blog ??= {
  articles: new Map([
    ["tea", { slug: "tea", title: "Tea & water", body: "Water first.\nThen leaves.", draft: false, notes: "LEAK-notes" }],
    ["jam", { slug: "jam", title: "Jam", body: "Sugar.", draft: true, notes: "LEAK-draft" }],
  ]),
  comments: [{ id: "c0", slug: "tea", author: "bob", text: "first" }],
  reads: 0,
});
const after = (ms) => new Promise((done) => setTimeout(done, ms));

export const listArticles = async () => {
  "use cache";
  cacheLife("days");
  cacheTag(tags.articles);
  return [...db.articles.values()].filter((article) => !article.draft).map(({ slug, title }) => ({ slug, title }));
};

export const getArticle = async (slug) => {
  "use cache";
  cacheLife("days");
  cacheTag(tags.article(slug));
  db.reads++;
  const article = db.articles.get(slug);
  return article && !article.draft ? { slug, title: article.title, body: article.body } : null;
};

export const getUser = cache(async () => {
  const name = (await cookies()).get("user")?.value;
  return /^[a-z]{2,20}$/.test(name ?? "") ? name : null;
});

export const listComments = async (slug) => {
  const [user] = await Promise.all([getUser(), after(150)]);
  return db.comments.filter((comment) => comment.slug === slug).map(({ id, author, text }) => ({ id, author, text, own: author === user }));
};

export const addComment = async ({ slug, text, attempt }) => {
  const author = await getUser();
  if (!author) return { error: "sign in to comment" };
  if (!(await getArticle(slug))) return { error: "no such article" };
  if (!db.comments.some((comment) => comment.id === attempt)) db.comments.push({ id: attempt, slug, author, text });
  return { error: null };
};

export const removeComment = async (id) => {
  const user = await getUser();
  const index = db.comments.findIndex((comment) => comment.id === id && comment.author === user);
  if (index >= 0) db.comments.splice(index, 1);
};

export const renameArticle = async (slug, title) => {
  db.articles.get(slug).title = title;
};
```

(Вхід тут — просто ім'я в cookie, щоб не відволікатися. Справжня підписана сесія — у [10-next-mutations-and-auth.md](10-next-mutations-and-auth.md); змінити довелося б лише `getUser`.)

## 3. Дії

`app/actions.js`

```js
"use server";

import { refresh } from "next/cache";
import { addComment, removeComment } from "../lib/data.js";

export const comment = async (previous, formData) => {
  const slug = formData.get("slug");
  const attempt = formData.get("attempt");
  const text = formData.get("text");
  if ([slug, attempt, text].some((value) => typeof value !== "string") || !/^[\w-]{1,40}$/.test(attempt)) return { error: "bad request" };
  const value = text.trim();
  if (!value || value.length > 300) return { error: "1–300 characters", text, sent: previous.sent };
  const { error } = await addComment({ slug, text: value, attempt });
  if (error) return { error, text, sent: previous.sent };
  refresh();
  return { error: null, sent: previous.sent + 1 };
};

export const remove = async (id) => {
  if (typeof id !== "string") return;
  await removeComment(id);
  refresh();
};
```

## 4. Інтерфейс

`app/layout.jsx`

```jsx
import Link from "next/link";

export const metadata = { title: { default: "Blog", template: "%s — Blog" } };

export default function RootLayout({ children }) {
  return <html lang="en"><body><header><Link href="/">Blog</Link></header>{children}</body></html>;
}
```

`app/page.jsx`

```jsx
import Link from "next/link";
import { listArticles } from "../lib/data.js";

export default async function Home() {
  const articles = await listArticles();
  return <ul>{articles.map(({ slug, title }) => <li key={slug}><Link href={`/${slug}`}>{title}</Link></li>)}</ul>;
}
```

`app/CommentForm.jsx`

```jsx
"use client";

import { useActionState, useId } from "react";
import { comment } from "./actions.js";

export const CommentForm = ({ slug, attempt }) => {
  const [state, action, pending] = useActionState(comment, { error: null, sent: 0 });
  const errorId = useId();
  return (
    <form action={action}>
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="attempt" value={`${attempt}-${state.sent}`} />
      <label>
        Comment <textarea name="text" defaultValue={state.text} aria-invalid={Boolean(state.error)} aria-describedby={errorId} />
      </label>
      <button disabled={pending}>{pending ? "Sending…" : "Send"}</button>
      <p id={errorId} role="alert">{state.error}</p>
    </form>
  );
};
```

`app/[slug]/page.jsx`

```jsx
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getArticle, getUser, listArticles, listComments } from "../../lib/data.js";
import { remove } from "../actions.js";
import { CommentForm } from "../CommentForm.jsx";

export const generateStaticParams = async () => (await listArticles()).map(({ slug }) => ({ slug }));

export const generateMetadata = async ({ params }) => ({ title: (await getArticle((await params).slug))?.title });

const Comments = async ({ slug }) => {
  const comments = await listComments(slug);
  return (
    <ol>
      {comments.map(({ id, author, text, own }) => (
        <li key={id}>
          <b>{author}</b>: {text}
          {own && <form action={remove.bind(null, id)}><button>delete</button></form>}
        </li>
      ))}
    </ol>
  );
};

const Reply = async ({ slug }) => ((await getUser()) ? <CommentForm slug={slug} attempt={crypto.randomUUID()} /> : <p>Sign in to comment</p>);

export default async function ArticlePage({ params }) {
  const { slug } = await params;
  const article = await getArticle(slug);
  if (!article) notFound();
  return (
    <main>
      <h1>{article.title}</h1>
      {article.body.split("\n").map((line, i) => <p key={i}>{line}</p>)}
      <Suspense fallback={<p>Loading comments…</p>}><Comments slug={slug} /></Suspense>
      <Suspense><Reply slug={slug} /></Suspense>
    </main>
  );
}
```

`app/feed.xml/route.js`

```js
import { listArticles } from "../../lib/data.js";

const escape = (text) => text.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const GET = async (request) => {
  const items = (await listArticles()).map(({ slug, title }) => `<item><title>${escape(title)}</title><link>https://blog.example/${slug}</link></item>`);
  return new Response(`<?xml version="1.0"?><rss version="2.0"><channel><title>Blog</title>${items.join("")}</channel></rss>`, {
    headers: { "Content-Type": "application/rss+xml" },
  });
};
```

`app/hooks/rename/route.js`

```js
import { revalidateTag } from "next/cache";
import { renameArticle, tags } from "../../../lib/data.js";

export const POST = async (request) => {
  if (request.headers.get("authorization") !== `Bearer ${process.env.HOOK_TOKEN ?? "test-token"}`) return new Response(null, { status: 401 });
  const { slug, title } = await request.json();
  await renameArticle(slug, title);
  revalidateTag(tags.article(slug), { expire: 0 });
  revalidateTag(tags.articles, { expire: 0 });
  return Response.json({ reads: globalThis.blog.reads });
};
```

## 5. Тести

Запущений застосунок, справжні запити, жодного моку:

```js
import assert from "node:assert/strict";

const check = async (name, run) => {
  await run();
  console.log("ok", name);
};
const as = (user) => ({ headers: user ? { cookie: `user=${user}` } : {} });
const decode = (value) => value.replaceAll("&quot;", '"').replaceAll("&amp;", "&").replaceAll("&#x27;", "'");
const forms = (html) =>
  [...html.matchAll(/<form[\s\S]*?<\/form>/g)].map(([form]) => {
    const data = new FormData();
    for (const [input] of form.matchAll(/<input[^>]*>/g)) data.set(decode(input.match(/ name="([^"]*)"/)[1]), decode(input.match(/ value="([^"]*)"/)?.[1] ?? ""));
    return { html: form, data };
  });
const commentForm = async (user) => forms(await get("/tea", as(user))).find(({ html }) => html.includes("textarea")).data;
const send = async (data, user) => (await fetch(`${base}/tea`, { method: "POST", body: data, ...as(user) })).text();
const comments = async (user) => [...(await get("/tea", as(user))).matchAll(/<li><b>(\w+)<\/b>: (?:<!-- -->)?([^<]*)/g)].map(([, author, text]) => `${author}: ${decode(text)}`);

await check("home and feed list only published", async () => {
  const [home, feed] = [await get("/"), await get("/feed.xml")];
  assert.match(home, /Tea &amp; water/);
  assert.doesNotMatch(home + feed, /Jam/);
  assert.match(feed, /Tea &#38; water/);
});
await check("article arrives before comments", async () => {
  const response = await fetch(`${base}/tea`);
  let html = "";
  let early;
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    html += chunk;
    early ??= html.includes("Water first.") && !html.includes("<b>bob</b>");
  }
  assert.ok(early);
  assert.match(html, /<b>bob<\/b>/);
});
await check("drafts are not reachable", async () => assert.doesNotMatch(await get("/jam"), /Sugar/));
await check("internal notes never leave the server", async () => {
  for (const path of ["/", "/tea", "/jam", "/feed.xml"])
    for (const headers of [{}, { RSC: "1" }]) assert.doesNotMatch(await get(path, { headers }), /LEAK/);
});
await check("guest sees no form and cannot post", async () => {
  assert.doesNotMatch(await get("/tea"), /textarea/);
  const data = await commentForm("ann");
  data.set("text", "from a guest");
  await send(data);
  assert.deepEqual(await comments(), ["bob: first"]);
});
await check("empty text is explained and nothing is saved", async () => {
  const data = await commentForm("ann");
  data.set("text", "   ");
  assert.match(await send(data, "ann"), /1–300 characters/);
  assert.equal((await comments()).length, 1);
});
await check("markup is shown as text", async () => {
  const data = await commentForm("ann");
  data.set("text", "<img src=x onerror=alert(1)>");
  assert.match(await send(data, "ann"), /&lt;img src=x/);
});
await check("a repeated request adds nothing", async () => {
  const data = await commentForm("ann");
  data.set("text", "once");
  await Promise.all([send(data, "ann"), send(data, "ann"), send(data, "ann")]);
  assert.equal((await comments()).filter((text) => text === "ann: once").length, 1);
});
await check("only the author can delete", async () => {
  const own = forms(await get("/tea", as("ann"))).filter(({ html }) => html.includes("delete"));
  assert.equal(own.length, 2);
  await send(own[0].data, "bob");
  assert.equal((await comments()).length, 3);
  await send(own[0].data, "ann");
  assert.deepEqual(await comments(), ["bob: first", "ann: once"]);
});
await check("rename reaches page, list and feed", async () => {
  const rename = (token) => fetch(`${base}/hooks/rename`, { method: "POST", headers: { authorization: `Bearer ${token}` }, body: JSON.stringify({ slug: "tea", title: "Green" }) });
  assert.equal((await rename("wrong")).status, 401);
  assert.equal((await rename("test-token")).status, 200);
  const eventually = async (path) => {
    for (let i = 0; i < 20; i++) {
      if (/Green/.test(await get(path))) return true;
      await sleep(100);
    }
    return false;
  };
  for (const path of ["/tea", "/", "/feed.xml"]) assert.ok(await eventually(path), path);
});
```

```text
Route (app)        Revalidate  Expire
┌ ○ /                      1d      1w
├ ○ /_not-found
├   /[slug]
│ ├ ◐ /[slug]
│ └ ◐ /tea                 1d      1w
├ ○ /feed.xml              1d      1w
└ ƒ /hooks/rename

○  (Static)             prerendered as static content
◐  (Partial Prerender)  prerendered as static HTML with dynamic server-streamed content
ƒ  (Dynamic)            server-rendered on demand
ok home and feed list only published
ok article arrives before comments
ok drafts are not reachable
ok internal notes never leave the server
ok guest sees no form and cannot post
ok empty text is explained and nothing is saved
ok markup is shown as text
ok a repeated request adds nothing
ok only the author can delete
ok rename reaches page, list and feed
```

## 6. Рішення й чому саме такі

**Форма й список — під різними межами.** Форма залежить лише від cookie, список — ще й від повільного запиту. Спільна межа змусила б форму чекати.

**`attempt` створює сервер.** Номер спроби народжується разом із формою, тому повторна відправка тієї самої форми — той самий номер. Після успіху `state.sent` збільшується, і наступний коментар — уже інша спроба. Три одночасні запити в тесті дали один запис.

**Номер спроби став ключем запису.** У справжній базі це був би унікальний індекс: перевірка «чи вже є» та вставка в коді JavaScript не захистила б, якби процесів було кілька.

**`own` рахує сервер.** Клієнтові не треба знати, хто він, щоб намалювати кнопку: рішення вже прийнято. Але дія перевіряє власника **знову**: кнопка — зручність, а не захист. Тест «only the author can delete» саме про це: Боб надсилає форму Ann.

**Відбір `draft` — у шарі даних.** Якби його робила сторінка, про нього забув би RSS. Так і сталося б: це вже третє місце, що читає статті.

**Мітки — з одного об'єкта `tags`.** Друкарську помилку в рядку знайде не користувач, а редактор коду.

**Перейменування приходить ззовні** (з редакційної системи), тож це `route.js` із токеном, а не дія. І `{ expire: 0 }`, бо редактор одразу відкриє сторінку перевірити.

**Тест перейменування чекає, а не перевіряє одразу.** У цій версії Next.js список і RSS показали нову назву з першого запиту, а сторінка статті (оболонка маршруту з параметром) ще раз віддала стару й оновилася з другого. Тож «негайно» в кеші сторінок варто розуміти як «найпізніше з наступного показу» — і не будувати на ньому нічого, що мусить бути точним.

**Безпека виводу — дарова:** React екранує текст. Але RSS ми складали рядком самі — і екранувати довелося самим.

## 7. Чого бракує до справжнього

Підписана сесія; сторінки по двадцять коментарів (курсором, а не зсувом); обмеження частоти; черга модерації; журнал із `digest`; спільний кеш, якщо серверів кілька; копія бази. Жодна з цих речей не змінить будови: кожна має своє місце — у шарі даних, у дії або в налаштуванні.

## Ключовий приклад: де поставити двері для форми

**Спосіб 1 — клієнтська вся сторінка.** Стаття, коментарі, розбір тексту — у браузері, плюс API для кожного.

**Спосіб 2 — клієнтська секція коментарів** (список + форма). Потрібна, якщо хочемо оптимістичний показ нового коментаря: список мусить знати про форму.

**Спосіб 3 — клієнтська лише форма.** Новий коментар прийде з відповіддю дії.

Обрано третій: одна поїздка до сервера й так малює новий список, а коментар, який сервер може відхилити, краще не показувати наперед. Захочеться оптимізму — двері піднімуться на один рівень, решта не зміниться.

**Урок:** починайте з найменшого клієнтського шматка. Розширити його легко; звузити — значить знову розплутувати.

## Кілька способів зрозуміти

- **Три швидкості.** Газета (оболонка), дошка (коментарі), розмова (форма). Кожна частина сторінки живе у своєму темпі.
- **Один вхід до даних.** `lib/data.js` — як каса: скільки б не було дверей у крамницю, гроші проходять через одне місце.

## Передбачте

1. `listComments` позначили `"use cache"`.

*Міркування:* збірка або запит впаде: усередині `getUser` читає cookie. Треба розділити: спільний список — у кеш, `own` — окремо.

2. У `addComment` прибрали перевірку `getArticle`.

*Міркування:* коментарі до чернеток і неіснуючих статей: сміття в базі, а чернетка отримає коментар до виходу.

3. JavaScript не завантажився. Що працює?

*Міркування:* читання, відправка, видалення, повідомлення про помилку: усе це звичайні форми.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `attempt` рахує клієнт щоразу при відправці | повтор = новий коментар | номер живе з формою |
| Помилка — `throw` у дії | форма зникає за межею помилок | повернути стан |
| Перевірка «чи мій» лише для показу кнопки | видалення чужого | у `removeComment` |
| Тест у режимі розробки | інша поведінка кешу | `next build` |

## Шпаргалка

- Таблиця «хто бачить × як часто» → межі, кеш, мітки.
- Двері — найнижче.
- Дані — один файл; дії — тонкі.
- Тести — по HTTP, гість і чужий обов'язково.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чому `/tea` у журналі збірки позначено `◐`, а `/` — `○`?

### Рівень 2. Змінити

**2.** Додайте «відредаговано N хвилин тому». Сервер чи клієнт?

**3.** Коментарів стало тисячі. Що зміниться?

### Рівень 3. Написати

**4.** Правила статті як чисту функцію: чи може `user` зробити `action` з коментарем, якщо є ще й модератори.

### Рівень 4. Глибше

**5.** Стаття стала популярною: мільйон читань на годину, коментарі читають усі. Що зламається перше й що робити?

### Відповіді

1. У списку немає нічого особистого: він увесь в оболонці. У статті дві дірки — коментарі й форма.

2. Сервер дає час як дату; «N хвилин тому» залежить від миті показу, і в кешованій сторінці застаріє. Клієнтський острівець, що рахує після гідратації, із датою в `<time dateTime>` як першим текстом.

3. `listComments(slug, { before, limit })`, курсор в адресі (`?before=c42`), посилання «Раніше» — без клієнтського коду. У базі — індекс `(slug, created_at, id)`.

4. Один з розв'язків:

   ```js
   const rules = {
     delete: ({ user, comment }) => user.role === "moderator" || comment.author === user.name,
     edit: ({ user, comment, now }) => comment.author === user.name && now - comment.at < 15 * 60_000,
     pin: ({ user }) => user.role === "moderator",
   };
   const can = (user, action, context) => Boolean(user && rules[action]?.({ user, ...context }));
   const comment = { author: "ann", at: 0 };
   const users = [null, { name: "ann" }, { name: "bob" }, { name: "eve", role: "moderator" }];
   for (const action of ["delete", "edit", "pin", "unknown"]) console.log(action.padEnd(8), users.map((user) => can(user, action, { comment, now: 60_000 })));
   console.log(can({ name: "ann" }, "edit", { comment, now: 3_600_000 }));
   ```

   ```text
   delete   [false, true, false, true]
   edit     [false, true, false, false]
   pin      [false, false, false, true]
   unknown  [false, false, false, false]
   false
   ```
   Одна функція і для показу кнопки, і для дії. Невідома дія — «не можна»: заборона за замовчуванням.

5. База на читанні коментарів: це єдина частина, що йде до неї щоразу. Спільний список — у `"use cache"` із міткою `comments:slug` та `updateTag` у дії; `own` відокремити: сервер віддає `author`, а позначку «моє» ставить маленький острівець або окрема дірка. Далі — оболонку на CDN. Зауважте: форма, дія й права не змінюються зовсім, бо рішення про кеш сидить в одному файлі.
