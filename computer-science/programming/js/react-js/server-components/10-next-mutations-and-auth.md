# Next.js: зміни й права доступу

Кнопка «Зберегти» запускає ланцюг: перевірити людину, перевірити дані, змінити базу, оновити кеш, показати нове. У Next.js усе це — один запит і кілька рядків. Саме тому легко пропустити ланку. Побудуємо повний шлях і переконаємося прямими HTTP-запитами, що він тримається без браузера й без нашого інтерфейсу.

Пов'язані нотатки: [05-server-functions.md](05-server-functions.md), [09-next-caching.md](09-next-caching.md), [08-next-app-router.md](08-next-app-router.md), [[Серверні компоненти — зміст]].

---

## 1. Один рейс замість двох

Звичний шлях: `POST` змінив → клієнт отримав «ок» → `GET` по новий список. Два рейси, а між ними екран показує старе.

Серверна дія відповідає інакше. Якщо вона сказала «дані змінено» (`updateTag`, `revalidatePath`, `refresh`, запис cookie), Next.js **у тому самому запиті** малює поточну сторінку наново й кладе у відповідь обидва: результат функції та нове дерево. React зливає їх одним оновленням — список і форма змінюються разом.

Звідси наслідок, про який забувають: якщо дія нічого не сказала, екран не зміниться, хоч база вже інша.

## 2. Три місця для перевірки прав

Де перевіряти, чи людина увійшла? Можливих місць три, і вони не рівноцінні:

| Місце | Для чого годиться | Чому не досить |
|---|---|---|
| `proxy.js` | швидко відправити гостя на вхід | не знає, які дані читатимуть; обхід одного правила — і відкрито все |
| макет, сторінка | показати чи сховати | макет не перемальовується на переході; дію кличуть повз сторінку |
| **біля даних** | справжня перевірка | |

Третє — **шар доступу до даних** (Data Access Layer): невеликий набір функцій, через які йде все читання й запис. Кожна сама з'ясовує, хто питає, і повертає лише дозволене. Тоді байдуже, хто її покликав — сторінка, дія чи обробник маршруту: забути перевірку ніде.

Це застосування старого правила «перевіряй там, де ресурс, а не там, де двері». Дверей завжди виявляється більше, ніж здавалося.

## 3. Застосунок

Нотатки з власниками. Сесія — підписаний рядок у cookie; пароль і реєстрацію лишаємо осторонь ([04 Cookie, сесії і CSRF](../../security/04%20Cookie,%20сесії%20і%20CSRF.md), суть тут у правах).

`next.config.mjs`

```js
export default { cacheComponents: true, partialPrefetching: true };
```

`lib/session.js`

```js
import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

const secret = process.env.SESSION_SECRET ?? "only-for-local-development";
const sign = (value) => createHmac("sha256", secret).update(value).digest("base64url");

export const seal = (userId, now = Date.now()) => {
  const body = `${userId}.${now + 7 * 24 * 3600_000}`;
  return `${body}.${sign(body)}`;
};

const open = (token, now) => {
  const [userId, expires, signature] = String(token).split(".");
  const expected = Buffer.from(sign(`${userId}.${expires}`));
  const actual = Buffer.from(signature ?? "");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  return Number(expires) > now ? userId : null;
};

export const readUserId = async () => {
  const token = (await cookies()).get("session")?.value;
  return token ? open(token, Date.now()) : null;
};
```

`lib/notes.js`

```js
import "server-only";
import { cache } from "react";
import { readUserId } from "./session.js";

const db = (globalThis.db ??= {
  notes: new Map([
    [1, { id: 1, ownerId: "ann", text: "buy tea", audit: "ip 10.0.0.1" }],
    [2, { id: 2, ownerId: "bob", text: "secret plan", audit: "ip 10.0.0.2" }],
  ]),
});
const toView = ({ id, text }) => ({ id, text });

export const getCurrentUser = cache(readUserId);

export const listNotes = async () => {
  const userId = await getCurrentUser();
  if (!userId) return null;
  return [...db.notes.values()].filter((note) => note.ownerId === userId).map(toView);
};

export const updateNote = async (id, text) => {
  const userId = await getCurrentUser();
  const note = db.notes.get(id);
  if (!userId || note?.ownerId !== userId) return null;
  note.text = text;
  return toView(note);
};
```

`app/actions.js`

```js
"use server";

import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { updateNote } from "../lib/notes.js";
import { seal } from "../lib/session.js";

export const saveNote = async (previous, formData) => {
  const id = Number(formData.get("id"));
  const text = formData.get("text");
  if (!Number.isInteger(id) || typeof text !== "string") return { error: "bad request" };
  const value = text.trim();
  if (!value || value.length > 100) return { error: "1–100 characters", text };
  const note = await updateNote(id, value);
  if (!note) return { error: "note not found" };
  refresh();
  return { error: null };
};

export const signIn = async (formData) => {
  const name = formData.get("name");
  if (name !== "ann" && name !== "bob") redirect("/?error=unknown");
  (await cookies()).set("session", seal(name), { httpOnly: true, sameSite: "lax", secure: true, path: "/" });
  redirect("/");
};
```

`app/NoteForm.jsx`

```jsx
"use client";

import { useActionState } from "react";
import { saveNote } from "./actions.js";

export const NoteForm = ({ note }) => {
  const [state, action, pending] = useActionState(saveNote, { error: null });
  return (
    <form action={action}>
      <input type="hidden" name="id" value={note.id} />
      <input name="text" defaultValue={state.text ?? note.text} aria-invalid={Boolean(state.error)} />
      <button disabled={pending}>save</button>
      {state.error && <p role="alert">{state.error}</p>}
    </form>
  );
};
```

`app/page.jsx`

```jsx
import { Suspense } from "react";
import { signIn } from "./actions.js";
import { NoteForm } from "./NoteForm.jsx";
import { listNotes } from "../lib/notes.js";

const Notes = async () => {
  const notes = await listNotes();
  if (!notes) return <form action={signIn}><input name="name" /><button>sign in</button></form>;
  return notes.map((note) => <article key={note.id}><h2>{note.text}</h2><NoteForm note={note} /></article>);
};

export default function Page() {
  return <main><h1>Notes</h1><Suspense fallback={<i>loading</i>}><Notes /></Suspense></main>;
}
```

## 4. Перевірка без браузера

Форма має працювати як звичайна HTML-форма — отже, її можна надіслати `fetch`-ем. Беремо приховані поля зі сторінки, як зробив би браузер без JavaScript:

```js
const fieldsOf = (form) => {
  const data = new FormData();
  for (const [input] of form.matchAll(/<input[^>]*>/g)) {
    const attribute = (name) => input.match(new RegExp(` ${name}="([^"]*)"`))?.[1].replaceAll("&quot;", '"').replaceAll("&amp;", "&");
    if (attribute("name")) data.set(attribute("name"), attribute("value") ?? "");
  }
  return data;
};
const formOf = (html) => fieldsOf(html.match(/<form[\s\S]*?<\/form>/)[0]);
const post = (data, cookie = "", headers = {}) => fetch(base, { method: "POST", body: data, headers: { cookie, ...headers }, redirect: "manual" });
const signIn = async (name) => {
  const data = formOf(await get("/"));
  data.set("name", name);
  const response = await post(data);
  return { status: response.status, cookie: response.headers.get("set-cookie") };
};

const { status, cookie } = await signIn("ann");
console.log("sign in:", status, cookie.replace(/session=[^;]+/, "session=…").replace(/Expires=[^;]+; /, ""));
const ann = cookie.split(";")[0];
const page = await get("/", { headers: { cookie: ann } });
console.log("sees own:", page.includes("buy tea"), "| sees other:", page.includes("secret plan"), "| audit leaked:", page.includes("10.0.0.1"));

const save = async (label, changes, sender = ann, headers) => {
  const data = formOf(page);
  for (const [name, value] of Object.entries(changes)) data.set(name, value);
  const response = await post(data, sender, headers);
  const html = await response.text();
  console.log(label.padEnd(15), response.status, html.match(/role="alert">([^<]*)/)?.[1] ?? html.match(/<h2>([^<]*)/)?.[1] ?? "no notes");
};
await save("valid", { text: "buy green tea" });
await save("empty", { text: "  " });
await save("someone else's", { id: "2", text: "hacked" });
await save("no session", { text: "hacked" }, "");
await save("forged session", { text: "hacked" }, `session=ann.${Date.now() + 1e9}.forged`);
await save("other origin", { text: "hacked" }, ann, { origin: "https://evil.example" });
const bob = (await signIn("bob")).cookie.split(";")[0];
console.log("bob's note is intact:", (await get("/", { headers: { cookie: bob } })).includes("secret plan"));
```

```text
sign in: 303 session=…; Path=/; Secure; HttpOnly; SameSite=lax
sees own: true | sees other: false | audit leaked: false
valid           200 buy green tea
empty           200 1–100 characters
someone else's  200 note not found
no session      200 no notes
forged session  200 no notes
other origin    500 no notes
bob's note is intact: true
```

Жоден із цих запитів не пройшов через наш інтерфейс — і кожен отримав правильну відповідь, бо перевірка стоїть біля даних. Чуже джерело відхилив сам Next.js, зіставивши `Origin` із `Host`.

## 5. Розбір рішень

**Чому `updateNote` повертає `null` і для чужої, і для відсутньої нотатки.** Різні відповіді дозволили б перебрати номери й дізнатися, які існують.

**Чому `text` повертається разом із помилкою.** Після невдалої відправки форма не повинна забути введене. Без JavaScript сторінка перезавантажується, і єдине місце, де текст міг зберегтися, — стан дії.

**Чому `refresh()`, а не `updateTag`.** Список нотаток не закешовано: він особистий і читається щоразу. Знімати мітку нема з чого, треба лише перемалювати. Якби `listNotes` мав `"use cache"` із ключем `userId`, було б `updateTag(`notes:${userId}`)`.

**Чому `signIn` не клієнтська.** Форма без стану; `redirect` після успіху не дає повторити відправку оновленням сторінки — старий прийом Post/Redirect/Get.

**Чому cookie `httpOnly`, `sameSite`, `secure`.** Перше ховає її від скриптів сторінки, друге не дає прикласти до чужої форми, третє не випускає без шифрування.

**Чому порівняння через `timingSafeEqual`.** Звичайне `===` зупиняється на першій різній літері; за часом відповіді підпис можна було б підбирати поступово.

Чого тут свідомо немає: паролів, обмеження кількості спроб входу, відкликання сесій. Підписану cookie не можна скасувати до кінця строку; для цього сесії тримають у базі, а в cookie — лише випадковий номер.

## 6. Особисті дані й кеш

Найгірша помилка поєднання теми 9 з темою 10 — закешувати особисте під спільним ключем. Модель Next.js заважає зробити це випадково: `cookies()` усередині `"use cache"` — помилка. Але можна зробити **навмисно й неправильно**:

```jsx
const getNotes = async () => {
  "use cache";
  return db.notes.all();
};
```

Якщо відбір за власником зроблено вже потім, у компоненті, — у кеші лежить **усе**, а безпека тримається на одному `filter`. Права мають бути частиною ключа: `getNotes(userId)`, де `userId` узято з перевіреної сесії.

## 7. Очікувані й неочікувані збої

| Вид | Приклад | Як повідомити |
|---|---|---|
| очікуваний, у формі | порожній текст | значення зі стану дії |
| очікуваний, немає сторінки | чужий номер | `notFound()` |
| немає входу | гість | `redirect("/login")` або `unauthorized()` |
| немає права | не адміністратор | `forbidden()` |
| несподіваний | база впала | виняток → `error.jsx` + журнал |

Мірило: чи може **користувач** щось зробити, щоб стало добре? Може — поверніть пояснення. Не може — киньте.

## 8. Після відповіді

Лист, запис у журнал, прогрів кешу — не причина тримати людину. `after(() => …)` з `next/server` виконує роботу після відправлення відповіді. Але процес може впасти саме тоді: те, що **мусить** статися (оплата, лист із чеком), кладіть у чергу в тій самій транзакції, що й зміну.

## Ключовий приклад: «лайк», який не можна накрутити

**Спосіб 1 — дія `like(postId, count + 1)`.** Клієнт диктує число: пришле мільйон.

**Спосіб 2 — дія `like(postId)`, сервер додає одиницю.** Числа не підробити, але можна викликати тисячу разів.

**Спосіб 3 — дія `setLiked(postId, true)`, сервер зберігає **факт** «Ann вподобала 7».** Повтор нічого не змінює, число — кількість фактів. Заразом вирішено подвійний клік і повтор після обриву.

```js
const facts = new Set();
const setLiked = (userId, postId, liked) => {
  const fact = `${userId}:${postId}`;
  liked ? facts.add(fact) : facts.delete(fact);
  return [...facts].filter((entry) => entry.endsWith(`:${postId}`)).length;
};
console.log(Array.from({ length: 1000 }, () => setLiked("ann", 7, true)).at(-1));
console.log(setLiked("bob", 7, true), setLiked("ann", 7, false), setLiked("ann", 7, false));
```

```text
1
2 1 1
```

**Урок:** нехай клієнт каже, чого **хоче** («має бути вподобано»), а не що **зробити** («додай один»). Бажаний стан повторювати безпечно. У базі — унікальний індекс на пару.

## Кілька способів зрозуміти

- **Банк.** Охоронець на вході (`proxy`) пускає будь-кого з карткою. Рахунок же відкриває касир, і він перевіряє документ щоразу.
- **Один рейс.** Дія — не «команда», а «команда й новий знімок світу після неї».

## Передбачте

1. Кнопку «Видалити» показано лише адміністраторам; дія не перевіряє роль.

*Міркування:* видалити може кожен, хто знає номер дії, — а він є в коді сторінки, яку хоч раз віддали адміністраторові, або в будь-якій спільній збірці.

2. Дія змінила базу й не викликала нічого. Що на екрані?

*Міркування:* старий список; після ручного оновлення — новий.

3. Дві вкладки: у першій вийшли. У другій натиснули «Зберегти».

*Міркування:* cookie спільна й уже порожня: дія відповість «не знайдено». Добре було б відрізнити «увійдіть знову».

4. `redirect` у дії після `updateTag`.

*Міркування:* нова сторінка прийде вже зі свіжими даними в тій самій відповіді.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Перевірка лише в `proxy.js` | дію й `route.js` обходять | біля даних |
| `ownerId` у прихованому полі | підміна | із сесії |
| `Object.fromEntries(formData)` у запит до бази | зайві поля (`role`) | перелічити поля |
| `useActionState` без `text` у відповіді | введене зникло | повернути разом із помилкою |
| Кешувати до перевірки прав | чуже в кеші | `userId` — у ключ |

## Шпаргалка

- Дія: сесія → розбір → право → запис → сигнал → результат.
- Сигнал: `refresh` (без кешу), `updateTag` (кеш), `redirect`.
- DAL + DTO + `server-only`.
- Факт замість лічильника, бажаний стан замість команди.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чому `getCurrentUser` обгорнуто в `cache`, а не в `"use cache"`?

**2.** Який статус і чому в рядку `sign in`?

### Рівень 2. Знайти помилку

**3.** Що зайвого й небезпечного?

```jsx
"use server";

export const getNotes = async (userId) => db.notes.byOwner(userId);
```

**4.** `updateProfile(Object.fromEntries(formData))`, а в базі є поле `isAdmin`. Чим скінчиться?

### Рівень 3. Написати

**5.** Обмеження частоти: не більше трьох спроб на 10 секунд на ключ, плавне вікно.

**6.** Оптимістичний список, що переживає помилку сервера: елемент зникає, а причину видно.

### Рівень 4. Глибше

**7.** Next.js шифрує номери дій і замикання. Чому документація все одно каже перевіряти права?

### Відповіді

1. Перше — щоб раз за запит перевіряти підпис, скільки б компонентів не спитали. Друге поділило б користувача між запитами (і cookie там заборонені).

2. 303: «подивися іншу адресу методом GET». Оновлення сторінки тоді не повторить `POST`.

3. Читання через дію; `userId` від клієнта — отже, нотатки будь-кого; немає сесії; повний запис.

4. Хтось додасть до форми поле `isAdmin=true`. Це звуть масовим присвоєнням. Перелічіть дозволені поля явно.

5. Один з розв'язків:

   ```js
   const createLimiter = (limit, windowMs, now) => {
     const attempts = new Map();
     return (key) => {
       const recent = (attempts.get(key) ?? []).filter((time) => time > now() - windowMs);
       const allowed = recent.length < limit;
       if (allowed) recent.push(now());
       attempts.set(key, recent);
       return { allowed, retryAfter: allowed ? 0 : Math.ceil((recent[0] + windowMs - now()) / 1000) };
     };
   };
   let clock = 0;
   const check = createLimiter(3, 10_000, () => clock);
   for (const time of [0, 1000, 2000, 3000, 10_500]) {
     clock = time;
     console.log(time, check("ann"));
   }
   console.log(check("bob"));
   ```

   ```text
   0 { allowed: true, retryAfter: 0 }
   1000 { allowed: true, retryAfter: 0 }
   2000 { allowed: true, retryAfter: 0 }
   3000 { allowed: false, retryAfter: 7 }
   10500 { allowed: true, retryAfter: 0 }
   { allowed: true, retryAfter: 0 }
   ```
   Для кількох серверів — те саме в Redis. Ключ для входу — і обліковий запис, і адреса: інакше можна заблокувати чужий вхід.

6. Один з розв'язків:

   ```jsx
   const saveOnServer = async (text) => {
     await sleep(40);
     if (text === "bad") return { error: "rejected" };
     return { error: null };
   };
   const List = () => {
     const [items, setItems] = useState(["tea"]);
     const [shown, add] = useOptimistic(items, (now, text) => [...now, `${text}?`]);
     const [error, submit] = useActionState(async (previous, formData) => {
       const text = formData.get("text");
       add(text);
       const result = await saveOnServer(text);
       if (!result.error) setItems((now) => [...now, text]);
       return result.error;
     }, null);
     return <form action={submit}><input name="text" /><p>{shown.join()} {error}</p></form>;
   };
   await render(<List />);
   for (const value of ["jam", "bad"]) {
     $("input").value = value;
     $("form").requestSubmit();
     await sleep(15);
     const during = $("p").textContent;
     await sleep(120);
     console.log(during, "→", $("p").textContent);
   }
   ```

   ```text
   tea,jam?  → tea,jam 
   tea,jam,bad?  → tea,jam rejected
   ```
   Відкочувати руками не треба: оптимістичний шар живе рівно стільки, скільки дія.

7. Шифр ховає **назви** й значення, але не заважає повторити запит: номер, узятий із законно відкритої сторінки, працює й для того, кому її не показували. Це захист від читання й угадування, а не дозвіл. Права — відповідь на питання «хто зараз просить і про що», її знає лише код у мить виконання.
