# Серверні функції

Раніше «зберегти» означало: маршрут на сервері, розбір тіла, `fetch` у браузері, стан завантаження, обробка помилок, оновлення списку. П'ять файлів заради одного рядка в базі. Серверна функція — це виклик через мережу, схований за звичайним викликом. Сховано так добре, що легко забути головне: **це публічна адреса, яку може викликати хто завгодно і з чим завгодно**.

Пов'язані нотатки: [04-client-server-boundary.md](04-client-server-boundary.md), [02-flight-protocol.md](02-flight-protocol.md), [10-next-mutations-and-auth.md](10-next-mutations-and-auth.md), [15-useActionState.md](../hooks/15-useActionState.md), [[Серверні компоненти — зміст]].

---

## 1. Ідея: віддалений виклик

Думка стара: 1984 року її описали як RPC — виклик процедури на іншій машині так, ніби вона тут. І критика стара: мережа — не виклик. Вона повільна, рветься посередині, і після збою невідомо, чи функцію виконано. Серверні функції цього не скасовують; вони прибирають нудну частину (маршрут, серіалізацію, адресу) і лишають вам важливу (помилки, повтори, права).

Дві назви:

- **серверна функція** — будь-яка з `"use server"`;
- **дія** (Server Action) — серверна функція, викликана через механізм дій React: `<form action>`, `formAction` або перехід.

## 2. `"use server"` — теж двері, в інший бік

`"use client"` каже серверному графу: «тут посилання на клієнтський код». `"use server"` каже клієнтському: «тут посилання на серверний».

```jsx
"use server";

export const rename = async (id, name) => {
  await db.items.rename(id, name);
};
```

Позначка **не** означає «цей файл серверний» — серверне й так типове. Вона означає: «ці функції можна викликати з браузера». Поставити її «про всяк випадок» на файл із запитами — значить відкрити кожен експорт назовні.

Другий варіант — усередині функції в серверному компоненті:

```jsx
const Item = async ({ id }) => {
  const item = await db.items.get(id);
  const remove = async () => {
    "use server";
    await db.items.remove(id);
  };
  return <form action={remove}><button>{item.name}</button></form>;
};
```

Тут `id` — змінна замикання. Але функція виконається пізніше, в іншому запиті, можливо, в іншому процесі: замикання на той час немає. Тож `id` мусить **з'їздити в браузер і повернутися** разом із викликом.

## 3. Що їде до браузера

```jsx
import { PassThrough } from "node:stream";
import { registerServerReference, renderToPipeableStream } from "react-server-dom-webpack/server.node";

const remove = registerServerReference(async (id) => `removed ${id}`, "actions.js", "remove");
const stream = new PassThrough();
renderToPipeableStream(<form action={remove.bind(null, 7)}><button>delete</button></form>, {}).pipe(stream);
console.log((await stream.toArray()).join("").trimEnd());
```

```text
1:{"id":"actions.js#remove","bound":"$@2"}
0:["$","form",null,{"action":"$h1","children":["$","button",null,{"children":"delete"}]}]
2:[7]
```

Функція перетворилася на `{"id": "actions.js#remove", "bound": [7]}`: **адреса** і зв'язані аргументи. Коду немає. Вбудована функція із замиканням компілюється саме в такий `bind`: змінні стають першими аргументами.

Звідси два наслідки:

1. Зв'язані значення видно в браузері. Next.js їх шифрує, але React сам — ні. Секретові в замиканні не місце.
2. Їх можна **підмінити**. Користувач, що надішле `8` замість `7`, видалить чужий запис — якщо ви не перевірите права.

## 4. Що їде назад

Аргументи кодує `encodeReply` — майже той самий Flight, але у зворотному напрямку:

```jsx
globalThis.__webpack_require__ = () => ({});
const { encodeReply } = (await import("react-server-dom-webpack/client.browser")).default;
const show = (body) => (typeof body === "string" ? body : Array.from(body, ([name, value]) => `${name} = ${value instanceof File ? `file ${value.name}` : value}`).join("\n"));
console.log(show(await encodeReply([7, { at: new Date(0), tags: new Set(["a"]) }])));
console.log("---");
console.log(show(await encodeReply([new File(["hi"], "photo.png")])));
```

```text
1 = ["a"]
0 = [7,{"at":"$D1970-01-01T00:00:00.000Z","tags":"$W1"}]
---
1 = file photo.png
0 = ["$B1"]
```

Простий випадок — рядок JSON; з файлами й складними типами — `FormData`, де частини посилаються одна на одну. Формат відрізняється від серверного одним суттєвим: браузер **не може** прислати функцію чи елемент. Він може лише повернути посилання, яке йому дали.

Зберімо повне коло: клієнт → HTTP → сервер → відповідь.

`server.mjs`

```js
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { decodeReply, registerServerReference, renderToPipeableStream } from "react-server-dom-webpack/server.node";

const items = new Map([[7, "tea"]]);
const rename = registerServerReference(async (id, name) => {
  if (typeof name !== "string" || !name.trim()) return { ok: false, error: "empty name" };
  items.set(id, name.trim());
  return { ok: true, item: items.get(id), at: new Date(0) };
}, "actions.js", "rename");

const manifest = { "actions.js#rename": { id: "actions.js", name: "rename", chunks: [] } };
const functions = { "actions.js#rename": rename };
globalThis.__webpack_require__ = () => ({ rename });

const server = createServer(async (request, response) => {
  const run = functions[request.headers["rsc-action"]];
  if (request.method !== "POST" || !run) return response.writeHead(404).end();
  const args = await decodeReply((await request.toArray()).join(""), manifest);
  renderToPipeableStream(await run(...args), {}).pipe(response);
});
server.listen(0, () => {
  spawn("node", ["client.mjs", server.address().port], { stdio: "inherit" }).on("close", () => server.close());
});
```

`client.mjs`

```js
globalThis.__webpack_require__ = () => ({});
const { createFromFetch, createServerReference, encodeReply } = (await import("react-server-dom-webpack/client.browser")).default;

const base = `http://localhost:${process.argv[2]}`;
const callServer = async (id, args) => {
  const body = await encodeReply(args);
  return createFromFetch(fetch(base, { method: "POST", headers: { "rsc-action": id }, body }));
};
const rename = createServerReference("actions.js#rename", callServer);

console.log(await rename(7, " green tea "));
console.log(await rename(7, "  "));
const raw = await fetch(base, { method: "POST", headers: { "rsc-action": "actions.js#rename" }, body: '[7,{"admin":true}]' });
console.log("raw request:", (await raw.text()).trimEnd());
```

```sh
node --conditions react-server server.mjs
```

```text
{ ok: true, item: 'green tea', at: 1970-01-01T00:00:00.000Z }
{ ok: false, error: 'empty name' }
raw request: 0:{"ok":false,"error":"empty name"}
```

Двадцять рядків — і весь механізм. Останній виклик зроблено звичайним `fetch`: клієнтський код для цього не потрібен. Типи аргументів, які ви бачите в редакторі, **не існують** для того, хто пише запит руками.

## 5. Безпека: що ви мусите робити самі

Кожна серверна функція — публічна кінцева точка. У ній мають бути чотири кроки, і саме в цьому порядку:

| Крок | Питання | Чому всередині функції, а не на сторінці |
|---|---|---|
| 1. Хто | чи є сесія? | сторінку можна обійти прямим запитом |
| 2. Що прислали | чи той тип, довжина, формат? | TypeScript перевіряє ваш код, а не чужий запит |
| 3. Чи можна | чи цей запис належить цій людині? | `id` прийшов із браузера |
| 4. Що повернути | лише потрібне | відповідь видно повністю |

```js
const db = {
  sessions: { s1: { userId: 1 }, s2: { userId: 2 } },
  notes: new Map([[10, { id: 10, ownerId: 1, text: "mine", shareKey: "k-991" }]]),
};
const parse = (input) => {
  const id = Number(input?.id);
  const text = input?.text;
  if (!Number.isInteger(id)) return { error: "bad id" };
  if (typeof text !== "string" || text.length < 1 || text.length > 200) return { error: "bad text" };
  return { value: { id, text } };
};
const editNote = async (session, input) => {
  const user = db.sessions[session];
  if (!user) return { ok: false, error: "sign in" };
  const { value, error } = parse(input);
  if (error) return { ok: false, error };
  const note = db.notes.get(value.id);
  if (!note || note.ownerId !== user.userId) return { ok: false, error: "not found" };
  note.text = value.text;
  return { ok: true, note: { id: note.id, text: note.text } };
};
console.log(await editNote(undefined, { id: 10, text: "x" }));
console.log(await editNote("s1", { id: 10, text: { $gt: "" } }));
console.log(await editNote("s2", { id: 10, text: "stolen" }));
console.log(await editNote("s1", { id: "10", text: "updated" }));
```

```text
{ ok: false, error: "sign in" }
{ ok: false, error: "bad text" }
{ ok: false, error: "not found" }
{ ok: true, note: { id: 10, text: "updated" } }
```

Деталі, за якими стоїть причина:

- Чужий запис — «not found», а не «forbidden»: інакше відповідь підтверджує, що запис із таким номером існує.
- Об'єкт замість рядка (`{ $gt: "" }`) — звична спроба обдурити запит до бази. Перевірка `typeof` спиняє її до бази.
- `shareKey` назад не їде: повертаємо нову форму, а не сам запис.

Від міжсайтових запитів захищають `POST`, `SameSite` у cookie та звірка `Origin` з `Host`: останнє робить каркас. Але якщо пишете власний — про це подбати вам.

## 6. Форма без JavaScript

Дія у формі працює навіть до гідратації. React малює приховане поле з адресою функції, і браузер сам надсилає звичайну форму:

```jsx
import { renderToStaticMarkup } from "react-dom/server";

globalThis.__webpack_require__ = () => ({});
const { createServerReference } = (await import("react-server-dom-webpack/client.node")).default;
const save = createServerReference("actions.js#save", () => {});
console.log(renderToStaticMarkup(<form action={save}><input name="title" /><button>save</button></form>));
```

```text
<form action="" encType="multipart/form-data" method="POST"><input type="hidden" name="$ACTION_ID_actions.js#save"/><input name="title"/><button>save</button></form>
```

На сервері таку форму розпізнає `decodeAction`: знаходить `$ACTION_ID_…`, відшукує функцію, дає їй `FormData` без службових полів.

```jsx
import { decodeAction } from "react-server-dom-webpack/server.node";

const save = async (formData) => `saved ${formData.get("title")}, fields: ${[...formData.keys()]}`;
globalThis.__webpack_require__ = () => ({ save });
const formData = new FormData();
formData.set("$ACTION_ID_actions.js#save", "");
formData.set("title", "Tea");
const action = await decodeAction(formData, { "actions.js#save": { id: "actions.js", name: "save", chunks: [] } });
console.log(await action());
```

```text
saved Tea, fields: title
```

Це **поступове поліпшення**: спершу працює HTML, потім JavaScript робить приємніше (без перезавантаження, зі станом). Тому функцію для форми варто писати так, щоб її єдиним аргументом був `FormData`, а не об'єкт, зібраний у браузері.

## 7. Дія на клієнті: стан, помилки, оптимізм

Серверна функція — лише асинхронна функція; весь інструментарій React для дій до неї підходить. Сервер тут імітує затримка:

```jsx
const store = ["tea"];
const addItem = async (previous, formData) => {
  await sleep(60);
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return { error: "empty", items: previous.items };
  store.push(name);
  return { error: null, items: [...store] };
};
const Form = () => {
  const [state, action, pending] = useActionState(addItem, { error: null, items: [...store] });
  const [shown, addShown] = useOptimistic(state.items, (items, name) => [...items, `${name}?`]);
  const submit = (formData) => {
    if (formData.get("name")) addShown(formData.get("name"));
    return action(formData);
  };
  return (
    <form action={submit}>
      <input name="name" />
      <button>{pending ? "…" : "add"}</button>
      <output>{shown.join()} {state.error}</output>
    </form>
  );
};
await render(<Form />);
$("input").value = "jam";
$("form").requestSubmit();
await sleep(20);
console.log(text());
await sleep(150);
console.log(text(), "| input:", JSON.stringify($("input").value));
$("form").requestSubmit();
await sleep(150);
console.log(text());
```

```text
…tea,jam? 
addtea,jam  | input: ""
addtea,jam empty
```

`jam?` з'явилося одразу, стало `jam` після відповіді, поле очистилося саме: React скидає некеровану форму після успішної дії.

**Очікувані** помилки («порожня назва», «зайнято») — повертайте значенням: вони — частина результату. **Неочікувані** (база впала) — кидайте: їх покаже межа помилок, а текст у продукті сховає `digest`.

## 8. Мережа нікуди не поділася

- **Повтор.** Відповідь загубилася, користувач натиснув ще раз — функцію виконано двічі. Для платежів і створення записів потрібен **ключ ідемпотентності**: унікальний номер спроби в прихованому полі; другий запит із тим самим номером повертає готовий результат.
- **Порядок.** Два швидкі виклики — дві відповіді в довільному порядку. Каркаси шикують дії в чергу, але це властивість клієнта, а не гарантія сервера.
- **Версії.** Після викочування нової збірки старі вкладки мають старі адреси функцій. Помилку «функцію не знайдено» треба зустріти пропозицією оновити сторінку.
- **Читання.** Серверні функції — для **змін**. Їх не кешують, вони йдуть `POST` і шикуються в чергу; дані читайте в серверних компонентах.

```js
const done = new Map();
const charges = [];
const pay = async (key, amount) => {
  if (!done.has(key)) done.set(key, (async () => charges.push(amount) && `receipt ${charges.length}`)());
  return done.get(key);
};
console.log(await Promise.all([pay("attempt-1", 100), pay("attempt-1", 100), pay("attempt-2", 50)]), charges);
```

```text
["receipt 1", "receipt 1", "receipt 2"] [100, 50]
```

Записано саме **проміс**, а не результат: другий виклик, що прийшов посеред першого, теж чекає на нього. (У справжньому застосунку — унікальний індекс у базі, бо процесів багато.)

## Ключовий приклад: кнопка «Видалити» в рядку

**Спосіб 1 — обробник на клієнті.**

```jsx
<button onClick={() => startTransition(() => remove(item.id))}>delete</button>
```

Весь рядок або кнопка — клієнтські; без JavaScript не працює.

**Спосіб 2 — `bind` у серверному компоненті.**

```jsx
<form action={remove.bind(null, item.id)}><button>delete</button></form>
```

Клієнтського коду нуль, працює до гідратації. Номер їде зв'язаним аргументом.

**Спосіб 3 — приховане поле.**

```jsx
<form action={remove}><input type="hidden" name="id" value={item.id} /><button>delete</button></form>
```

Те саме, лише аргумент видно в HTML.

В усіх трьох `id` може підмінити користувач — тож різниця між ними не в безпеці, а в зручності. Перевірка «чи ваш це запис» потрібна в кожному.

**Урок:** зв'язування аргументу — спосіб передати, а не спосіб захистити.

## Кілька способів зрозуміти

- **Номерок у гардеробі.** Браузер тримає номерок, пальто — на сервері. Показав номерок — виконали дію. Але підробити номерок сусіда легко, тому гардеробник питає ще й документ.
- **Дві півкулі одного протоколу.** Flight вниз везе розмітку й номери функцій; reply вгору везе номер і аргументи.
- **Просто POST.** Усе, що ви знаєте про безпечний обробник `POST /api/…`, стосується й серверної функції. Змінився спосіб запису, не природа.

## Передбачте

1. Файл `db.js` із `getUser`, `deleteUser` позначили `"use server"`, «бо він серверний». Що сталося?

*Міркування:* обидві функції — якщо хоч один клієнтський файл на них посилається — стали публічними адресами. Правильна позначка там — `import "server-only"`.

2. `const secret = process.env.KEY` у компоненті й вбудована дія, що його вживає. Куди поїде `secret`?

*Міркування:* у браузер як зв'язаний аргумент (у Next.js — зашифрований). Читайте змінну середовища всередині дії.

3. Функція повертає `undefined`. Чи дізнається клієнт, що все гаразд?

*Міркування:* так: проміс виконано. Але для форми краще повернути стан.

4. Клієнт викликав дію і закрив вкладку.

*Міркування:* сервер, найімовірніше, завершить: запит уже прийнято.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Перевірка входу лише на сторінці | дію викликають напряму | у кожній функції |
| `userId` приходить аргументом | зміна чужого | із сесії |
| `return user` | зайві поля | нова форма |
| Кидати для «невірний пароль» | безлика помилка | повернути `{ error }` |
| Серверна функція, щоб **прочитати** список | черга, без кешу | серверний компонент |

## Шпаргалка

- `"use server"` = «можна кликати з браузера».
- Туди: `id` + `bound`; назад: `encodeReply`.
- Хто → що прислали → чи можна → що повернути.
- Форма: `FormData`, працює без JavaScript.
- Повтор → ключ ідемпотентності.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чим відрізняються `import "server-only"` і `"use server"`?

**2.** Чому серверна функція мусить бути `async`?

### Рівень 2. Знайти помилку

**3.** Що не так?

```jsx
"use server";

export const setRole = async (userId, role) => {
  const session = await getSession();
  if (!session) throw new Error("Unauthorized");
  await db.users.update(userId, { role });
};
```

**4.** Чому друга функція небезпечніша за першу, хоча код той самий?

```jsx
import "server-only";
export const findUser = (email) => db.users.find({ email });
```

```jsx
"use server";
export const findUser = async (email) => db.users.find({ email });
```

### Рівень 3. Написати

**5.** Обгортка `action({ input, run })`, яка робить кроки 1–2 за всіх і перетворює помилки на значення.

**6.** Клієнтський `callServer` з однією повторною спробою, безпечною для створення.

### Рівень 4. Глибше

**7.** 1994 року інженери Sun написали відому статтю проти прозорих віддалених викликів: локальне й віддалене надто різні, щоб удавати однакове. Чи не повторюють серверні функції цієї помилки?

### Відповіді

1. Перше — заборона: модуль не може потрапити в клієнтський граф. Друге — дозвіл: функції можна викликати з клієнта.

2. На клієнті її виклик — мережа, тобто завжди проміс. Вимога робить обидва боки однаковими.

3. Перевірено «хто», не перевірено «чи можна»: будь-який користувач із сесією зробить себе адміністратором. Ще й `role` — довільний рядок.

4. Друга — публічний пошук користувачів за поштою з повним записом у відповіді. Крім того, `email` може виявитися об'єктом-умовою.

5. Один з розв'язків:

   ```js
   const createAction = ({ getUser, input, run }) => async (raw) => {
     const user = await getUser();
     if (!user) return { ok: false, error: "sign in" };
     const problems = Object.entries(input).filter(([name, check]) => !check(raw?.[name])).map(([name]) => name);
     if (problems.length) return { ok: false, error: "invalid", fields: problems };
     const value = Object.fromEntries(Object.keys(input).map((name) => [name, raw[name]]));
     return { ok: true, data: await run({ user, value }) };
   };
   const isText = (max) => (value) => typeof value === "string" && value.length > 0 && value.length <= max;
   let user = null;
   const post = createAction({
     getUser: async () => user,
     input: { title: isText(20) },
     run: async ({ user, value }) => `${user.name}: ${JSON.stringify(value)}`,
   });
   console.log(await post({ title: "x" }));
   user = { name: "Ann" };
   console.log(await post({ title: "" }));
   console.log(await post({ title: "Tea", role: "admin" }));
   ```

   ```text
   { ok: false, error: "sign in" }
   { ok: false, error: "invalid", fields: ["title"] }
   { ok: true, data: "Ann: {\"title\":\"Tea\"}" }
   ```
   Зайве поле `role` не дійшло до `run`: беремо лише оголошене. Крок 3 — права на конкретний запис — лишається в `run`: загального правила для нього немає.

6. Один з розв'язків:

   ```js
   const received = [];
   const saved = new Map();
   let fail = true;
   const network = async ({ key, args }) => {
     received.push(key);
     if (!saved.has(key)) saved.set(key, `created ${args}`);
     if (fail) {
       fail = false;
       throw new TypeError("connection reset");
     }
     return saved.get(key);
   };
   const callOnce = async (...args) => {
     const key = crypto.randomUUID();
     try {
       return await network({ key, args });
     } catch (error) {
       if (!(error instanceof TypeError)) throw error;
       return network({ key, args });
     }
   };
   console.log(await callOnce("note"), "| requests:", received.length, "| created:", saved.size);
   ```

   ```text
   created note | requests: 2 | created: 1
   ```
   Відповідь загубилася **після** створення — найгірший випадок. Той самий ключ не дав створити вдруге.

7. Частково. Відмінності вони не ховають повністю: функція завжди `async`, аргументи мусять серіалізуватися, `pending` видно через перехід, а помилка потрапляє в межу помилок. Це межа, про яку нагадує сам API. Чого не видно з виклику — часткового збою (виконано, але відповіді немає) і того, що викликач — будь-хто. Саме ці дві речі й треба тримати в голові самому: ідемпотентність і права.
