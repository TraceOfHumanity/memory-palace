# Next.js: кеш

Кеш у Next.js довго лякав: чотири шари, запити кешувалися самі, і ніхто не знав, чому дані старі. Нинішня модель (Cache Components) навпаки: **нічого не кешується, доки ви не скажете**, а каркас стежить, щоб про кожне повільне місце ви щось вирішили. Розберемо її від питання «що взагалі можна намалювати заздалегідь» до помилок узгодженості.

Пов'язані нотатки: [07-rsc-data-fetching.md](07-rsc-data-fetching.md), [08-next-app-router.md](08-next-app-router.md), [10-next-mutations-and-auth.md](10-next-mutations-and-auth.md), [[Серверні компоненти — зміст]].

---

## 1. Коли відома відповідь

Будь-яку частину сторінки можна порахувати в один із трьох моментів:

| Коли | Що відомо | Приклад | Швидкість |
|---|---|---|---|
| збірка | код і спільні дані | шапка, стаття | миттєво, з CDN |
| зрідка, потім з кешу | спільні дані, що старіють | ціни, стрічка | миттєво, зрідка в тлі |
| кожен запит | **хто** питає | ім'я, кошик | мережа й база |

Раніше момент обирали для цілої сторінки: одне читання cookie в шапці — і весь маршрут «динамічний», хоча дев'яносто відсотків його однакові для всіх. Тепер одиниця — **компонент**. Сторінка складається зі статичної оболонки, готової заздалегідь, і дірок, які заповнюються під час запиту в тій самій відповіді. Це звуть частковим попереднім рендером (PPR).

Отже, каркас під час збірки просто **малює** вашу сторінку й дивиться, де застряг:

- звичайний код — намалював, іде в оболонку;
- `"use cache"` — виконав, запам'ятав, іде в оболонку;
- дані без кешу чи cookie — зупинився. Є вище `Suspense`? Його заглушка йде в оболонку, решта — під час запиту. Немає? **Помилка збірки**: вся сторінка чекала б на це місце.

Остання вимога й прибирає несподіванки. Про кожне повільне місце треба вибрати: **закешувати** або **показати заглушку**.

## 2. Подивитися на три види

`next.config.mjs`

```js
export default { cacheComponents: true, partialPrefetching: true };
```

`lib/db.js`

```js
globalThis.queries ??= 0;
globalThis.price ??= 100;

export const readPrice = async () => {
  globalThis.queries++;
  await new Promise((done) => setTimeout(done, 50));
  return globalThis.price;
};
```

`app/page.jsx`

```jsx
import { Suspense } from "react";
import { cookies } from "next/headers";
import { cacheLife, cacheTag } from "next/cache";
import { readPrice } from "../lib/db.js";

const Price = async () => {
  "use cache";
  cacheLife("hours");
  cacheTag("price");
  return <p>price {await readPrice()}</p>;
};

const Hello = async () => <p>hello {(await cookies()).get("name")?.value ?? "guest"}</p>;

export default function Page() {
  return (
    <main>
      <h1>Shop</h1>
      <Price />
      <Suspense fallback={<i>who are you</i>}><Hello /></Suspense>
    </main>
  );
}
```

`app/change/route.js`

```js
import { revalidateTag } from "next/cache";

export const POST = async (request) => {
  const { price, mode } = await request.json();
  globalThis.price = price;
  if (mode) revalidateTag("price", mode === "now" ? { expire: 0 } : mode);
  return Response.json({ queries: globalThis.queries });
};
```

```js
const visit = async (name) => text(await get("/", { headers: { cookie: `name=${name}` } }));
const change = async (price, mode) => (await fetch(`${base}/change`, { method: "POST", body: JSON.stringify({ price, mode }) })).json();
console.log(await visit("Ann"));
console.log(await visit("Bob"));
await change(200);
console.log("changed, no signal:", await visit("Ann"));
await change(300, "max");
console.log("tag, mode max:     ", await visit("Ann"));
await sleep(500);
console.log("a moment later:    ", await visit("Ann"));
await change(400, "now");
console.log("expired at once:   ", await visit("Ann"));
```

```text
Route (app)      Revalidate  Expire
┌ ◐ /                    1h      1d
├ ○ /_not-found
└ ƒ /change

○  (Static)             prerendered as static content
◐  (Partial Prerender)  prerendered as static HTML with dynamic server-streamed content
ƒ  (Dynamic)            server-rendered on demand
Shop price 100 who are you hello Ann
Shop price 100 who are you hello Bob
changed, no signal: Shop price 100 who are you hello Ann
tag, mode max:      Shop price 100 who are you hello Ann
a moment later:     Shop price 300 who are you hello Ann
expired at once:    Shop price 400 who are you hello Ann
```

У журналі збірки `◐` — частково готова сторінка: оболонка є, одна дірка лишилася. (Слова «who are you» у тексті — заглушка: вона в оболонці, а справжнє ім'я скрипт переносить на її місце.)

Читаймо ціни знизу вгору:

- Змінили базу, нікому не сказали — кеш не знає, стоїть `100`. Він і не повинен здогадатися.
- `revalidateTag("price", "max")` — позначити застарілим: **наступний відвідувач ще бачить старе**, а в тлі готується нове. Це «застаріле, поки оновлюється» (stale-while-revalidate): ніхто не чекає.
- `{ expire: 0 }` — викинути: наступний чекає на свіже.

## 3. `"use cache"` зблизька

Директива перетворює функцію на «подивись у сховищі, інакше виконай». Від звичайного запам'ятовування її відрізняє ключ. У ньому:

1. номер функції;
2. аргументи (для компонента — пропси), серіалізовані;
3. **змінні замикання** — компілятор знаходить їх сам;
4. версія коду: нова збірка — нові записи.

Третій пункт рятує від класичної помилки: «забув додати `userId` до ключа — показав чужі дані». Тут забути не можна.

З природи ключа й сховища випливають обмеження:

- **Аргументи серіалізуються.** Клас чи функцію ключем не зробиш.
- **Усередині немає `cookies()` і `headers()`.** Інакше результат залежав би від того, чого немає в ключі. Прочитайте **зовні** й передайте аргументом.
- **`children` і серверні функції можна передати наскрізь**, не зазираючи: кешується оболонка, а «дірка» лишається діркою.
- **Повертаються дані або JSX** — кешувати можна готову розмітку.

```jsx
const Shell = async ({ children }) => {
  "use cache";
  const menu = await loadMenu();
  return <div><Menu items={menu} />{children}</div>;
};
```

`Shell` закешовано, а те, що в `children`, — хоч і особисте — виконується окремо.

Не плутайте з `cache` із React ([07-rsc-data-fetching.md](07-rsc-data-fetching.md)):

| | `cache()` | `"use cache"` |
|---|---|---|
| живе | один рендер | хвилини, дні |
| спільне для | компонентів запиту | усіх користувачів |
| навіщо | не питати двічі зараз | не питати знову потім |

## 4. Строк: три числа

`cacheLife` приймає назву профілю або об'єкт:

| Число | Питання |
|---|---|
| `stale` | скільки браузер може показувати, не питаючи сервера |
| `revalidate` | після якого віку сервер оновить у тлі |
| `expire` | після якого віку старе показувати вже не можна |

```text
вік:  0 ───────── revalidate ───────────────── expire ─────►
      свіже: віддати │ старе: віддати й оновити  │ чекати на нове
```

Навіщо два пороги, а не один? З одним наступний відвідувач після строку **чекав** би. З двома на нове чекає лише той, хто прийшов після довгої тиші.

| Профіль | `revalidate` | `expire` | Для чого |
|---|---|---|---|
| `seconds` | 1 с | 1 хв | котирування |
| `minutes` | 1 хв | 1 год | стрічка |
| `hours` | 1 год | 1 день | ціни |
| `days` | 1 день | 1 тиждень | блог |
| `weeks` | 1 тиждень | 30 днів | довідка |
| `max` | 30 днів | 1 рік | те, що оновлюють міткою |

Дуже коротке (`seconds`) в оболонку не потрапляє: доки збірка доїде до користувача, воно застаріє, — тож стає діркою й потребує `Suspense`.

Строк вкладеного впливає на зовнішнє: сторінка на `days`, усередині якої ціна на `minutes`, не може бути свіжішою за свою найкоротшу частину, — тож береться менше, якщо зовні строку не задано явно.

## 5. Мітки: оновити, коли змінилося

Строк — здогад. Краще знати точно: хто змінив, той і сказав. `cacheTag("price")` чіпляє мітку; сигнал знімає все з цією міткою.

| Виклик | Де | Що бачить наступний |
|---|---|---|
| `updateTag("x")` | лише серверні дії | свіже, чекає |
| `revalidateTag("x", "max")` | дії, `route.js` | старе, нове в тлі |
| `revalidatePath("/p")` | дії, `route.js` | свіже для цієї адреси |
| `refresh()` | дії | те саме з кешу, решта — наново |

Вибір між першими двома — питання «хто дивиться». Автор, що натиснув «Зберегти», мусить побачити **власну** зміну негайно: `updateTag` («читай, що написав»). Решта світу переживе кілька секунд старого: `revalidateTag`.

Мітки називайте за **даними**, а не за сторінками: `product:7`, `products`. Зміна товару знає, який товар змінила, але не знає, на яких двадцяти сторінках його показано.

## 6. Час, випадок і збірка

`Date.now()` у серверному компоненті: чий це час? Якщо сторінку намальовано під час збірки — торішній. Тому з Cache Components такі виклики вимагають рішення:

- потрібен час **запиту** — `await io()` перед ним, під `Suspense`;
- досить часу **кешування** («оновлено о 12:00») — усередині `"use cache"`.

`app/time/page.jsx`

```jsx
import { Suspense } from "react";
import { cacheLife, io } from "next/cache";

const Cached = async () => {
  "use cache";
  cacheLife("hours");
  return <b>cached {Date.now()}</b>;
};
const Fresh = async () => {
  await io();
  return <i>fresh {Date.now()}</i>;
};

export default function Page() {
  return <main><Cached /><Suspense fallback="..."><Fresh /></Suspense></main>;
}
```

```js
const read = async () => {
  const html = await get("/time");
  return ["cached", "fresh"].map((word) => html.replace(/<!--.*?-->/g, "").match(new RegExp(`${word} (\\d+)`))[1]);
};
const first = await read();
await sleep(20);
const second = await read();
console.log("cached is the same:", first[0] === second[0], "| fresh is the same:", first[1] === second[1]);
```

```text
cached is the same: true | fresh is the same: false
```

## 7. Скільки всього кешів

Коли дані старі, корисно пройти ланцюг від бази до ока:

| Шар | Що тримає | Як скинути |
|---|---|---|
| React `cache` | результати одного рендеру | сам |
| `"use cache"` | дані й розмітку | мітка, строк |
| сторінка на сервері | HTML + Flight разом | разом із частинами |
| CDN | відповіді | за заголовками |
| браузер Next.js | дерева відвіданих і наперед завантажених сторінок | дія, `router.refresh()`, `stale` |
| HTTP-кеш браузера | файли з хешем у назві | не треба |

Найпідступніший — передостанній: сервер уже знає нове, а відкрита вкладка показує дерево, завантажене хвилину тому. Серверна дія з `updateTag` чистить і його; зміна, зроблена **повз** Next.js (інший сервіс, чиясь інша вкладка), — ні, доки не сплине `stale`.

## 8. Кілька серверів

Типове сховище — пам'ять процесу. Один сервер — чудово. Три за балансувальником — три незалежні кеші: `revalidateTag` на першому не чують інші два, і користувач бачить то нову ціну, то стару, залежно від того, куди потрапив.

Ліки — спільне сховище (`cacheHandlers` із Redis) із двома обов'язками: записати подію «мітку знято о такій-то» і прочитати чужі події перед запитом. У безсерверному середовищі пам'ять процесу взагалі живе недовго: там `"use cache"` корисний здебільшого під час збірки, а для решти є `"use cache: remote"`.

## Ключовий приклад: сторінка товару

Опис міняють раз на місяць, ціну — щогодини, залишок — щохвилини, кошик — особистий.

**Спосіб 1 — усе свіже.** Кожна частина під `Suspense`. Правильно й просто, але база працює на кожен показ, а перший екран — самі скелети.

**Спосіб 2 — закешувати сторінку цілком на хвилину.** Швидко, але опис перераховується даремно, а кошик узагалі неможливий.

**Спосіб 3 — кожному своє:**

```jsx
const Description = async ({ id }) => {
  "use cache";
  cacheLife("max");
  cacheTag(`product:${id}`);
  return <Markdown text={await db.description(id)} />;
};
const Price = async ({ id }) => {
  "use cache";
  cacheLife("hours");
  cacheTag(`product:${id}`, "prices");
  return <b>{format(await db.price(id))}</b>;
};
const Stock = async ({ id }) => <p>{await db.stock(id)}</p>;
const Cart = async () => <CartIcon count={await countItems((await cookies()).get("cart")?.value)} />;
```

Опис і ціна — в оболонці; залишок і кошик — дірки. Одна зміна товару знімає `product:7`, масова переоцінка — `prices`.

Перед оплатою ціну й залишок читають **з бази**, повз будь-який кеш.

**Урок:** питання не «кешувати чи ні», а «наскільки старим може бути саме це, і хто постраждає». Показ пробачає, рішення — ні.

## Кілька способів зрозуміти

- **Газета й дошка.** Оболонка — надрукована газета; дірки — дошка оголошень біля неї, де пишуть крейдою.
- **Молоко.** `revalidate` — «спожити до»: ще можна, але вже купуй нове. `expire` — зіпсувалося.
- **Чиста функція.** `"use cache"` — обіцянка: результат залежить лише від аргументів (і часу). Усі обмеження — про те, щоб обіцянка була правдою.

## Передбачте

1. `"use cache"` і всередині `(await cookies()).get("name")`.

*Міркування:* помилка: cookie немає в ключі, і перший відвідувач подарував би своє ім'я всім.

2. Сторінка з кешованим списком товарів, зламана база під час **оновлення в тлі**.

*Міркування:* відвідувачі бачать старе: оновлення не вдалося, старий запис ще не `expire`. Кеш заразом і запас міцності.

3. Кешована функція дістає об'єкт `{ id: 7, now: Date.now() }`.

*Міркування:* ключ щоразу новий — кеш росте й ніколи не влучає.

4. `cacheTag` викликано з даними, відомими лише після запиту: `cacheTag(`author:${post.authorId}`)`.

*Міркування:* можна: мітку чіпляють до запису наприкінці, а не до ключа.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Ключ із чимось унікальним (сесія, час) | кеш без влучань | винести назовні |
| `revalidateTag("x", "max")` після власної зміни | автор бачить старе | `updateTag` |
| Мітка за назвою сторінки | десь забудуть | за сутністю |
| Кеш у пам'яті на кількох серверах | то нове, то старе | спільне сховище |
| Кешувати, бо повільний запит без індексу | повільно кожному першому | спершу індекс |

## Шпаргалка

- Типово нічого не кешується; повільне → `"use cache"` або `Suspense`.
- Ключ: функція + аргументи + замикання + збірка.
- `stale` / `revalidate` / `expire`: браузер / тло / кінець.
- Собі — `updateTag`, світові — `revalidateTag(…, "max")`.
- Рішення приймають за базою, не за кешем.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що покаже відвідувач, коли вік запису: а) 30 хв, б) 5 год, в) 2 дні — для профілю `hours`?

**2.** Куди: `"use cache"`, `Suspense` чи ні те ні те — а) текст «Про нас» у коді; б) рейтинг із бази; в) список замовлень користувача?

### Рівень 2. Знайти помилку

**3.** Чому після зміни імені в профілі шапка показує старе ще годину?

```jsx
const getProfile = async (userId) => {
  "use cache";
  cacheLife("hours");
  return db.users.get(userId);
};
```

**4.** Дві сторінки показують різну ціну того самого товару. Кеш є в обох. Як так?

### Рівень 3. Написати

**5.** Реалізуйте кеш із `revalidate`, `expire` і мітками; одночасні запити мають виконати роботу раз.

### Рівень 4. Глибше

**6.** Попередня модель Next.js кешувала `fetch` сама. Чому від цього відмовилися, хоча «швидко за замовчуванням» звучить добре?

### Відповіді

1. а) свіже; б) старе, нове готується; в) чекатиме на нове.

2. а) нічого: звичайний код і так в оболонці; б) `"use cache"`; в) `Suspense`.

3. Немає мітки, тож дія не має чого зняти. Додати `cacheTag(`user:${userId}`)` і `updateTag` у дії. Ще й повертається повний запис.

4. Дві **різні** кешовані функції заповнилися в різний час. Ціну має читати одна спільна функція, а мітка — бути на ній.

5. Один з розв'язків:

   ```js
   const createCache = (now) => {
     const entries = new Map();
     const invalidated = new Map();
     const fill = (key, entry, load) => {
       entry.loading ??= (async () => {
         const startedAt = now();
         try {
           const value = await load();
           entries.set(key, { ...entry, value, at: startedAt, loading: null });
           return value;
         } catch (error) {
           entry.loading = null;
           throw error;
         }
       })();
       return entry.loading;
     };
     return {
       get: async (key, { revalidate, expire, tags = [] }, load) => {
         let entry = entries.get(key);
         if (!entry) entries.set(key, (entry = { at: -Infinity, tags }));
         const signals = entry.tags.map((tag) => invalidated.get(tag)).filter((signal) => signal && signal.at >= entry.at);
         const age = now() - entry.at;
         if (age >= expire || signals.some((signal) => signal.hard)) return fill(key, entry, load);
         if (age >= revalidate || signals.length) fill(key, entry, load).catch(() => {});
         return entry.value;
       },
       invalidate: (tag, hard) => invalidated.set(tag, { at: now(), hard }),
     };
   };
   let clock = 0;
   let version = 0;
   const cache = createCache(() => clock);
   const read = () => cache.get("price", { revalidate: 10, expire: 100, tags: ["price"] }, async () => `v${++version}`);
   const at = async (time, label) => {
     clock = time;
     console.log(String(time).padStart(3), label.padEnd(22), await read());
     await null;
   };
   console.log("  0 two at once           ", await Promise.all([read(), read()]));
   await at(5, "fresh");
   await at(20, "stale, refresh behind");
   await at(21, "refreshed");
   await at(200, "expired, wait");
   clock = 201;
   cache.invalidate("price", false);
   await at(202, "soft signal");
   await at(203, "after it");
   clock = 204;
   cache.invalidate("price", true);
   await at(205, "hard signal");
   ```

   ```text
     0 two at once            ["v1", "v1"]
     5 fresh                  v1
    20 stale, refresh behind  v1
    21 refreshed              v2
   200 expired, wait          v3
   202 soft signal            v3
   203 after it               v4
   205 hard signal            v5
   ```
   Час запису — час **початку** завантаження: якщо мітку зняли посеред роботи, результат уже застарів. Сигнал порівнюється з віком запису, а не видаляє записи — саме тому його можна розіслати кільком серверам.

6. Бо ціна помилок несиметрична. Забутий кеш — повільна сторінка: видно одразу, легко поміряти. Зайвий кеш — старі або чужі дані: видно не завжди й не всім. До того ж неявний кеш спрацьовував лише для `fetch`, а запит через клієнт бази — ні, і поведінка залежала від способу читання. Явна директива робить обіцянку видимою там, де її дано, а збірка нагадує про місця без рішення — швидкість лишилася, сюрпризи ні.
