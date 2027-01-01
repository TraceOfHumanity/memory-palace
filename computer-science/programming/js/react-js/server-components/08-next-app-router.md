# Next.js: маршрутизатор `app`

У [03-mini-rsc-framework.md](03-mini-rsc-framework.md) ми зробили каркас на сто рядків і список того, чого йому бракує. Next.js — це той список, доведений до продукту: папки як адреси, вкладені макети, що не перемальовуються, заглушки, помилки, 404, попереднє завантаження. Розберемо не «які є файли», а **яке дерево React із них складається**: тоді решта виводиться сама.

Пов'язані нотатки: [06-streaming-ssr-and-hydration.md](06-streaming-ssr-and-hydration.md), [09-next-caching.md](09-next-caching.md), [15-ecosystem-and-architecture.md](../15-ecosystem-and-architecture.md), [[Серверні компоненти — зміст]].

---

## 1. Папки — це дерево компонентів

Старі маршрутизатори зіставляли адресу зі **сторінкою**. Але сторінки одного розділу мають спільне меню, спільний стан прокрутки, спільні дані — і при переході між ними викидати все це шкода. Тому одиниця в `app` — не сторінка, а **сегмент** адреси, і кожен сегмент може додати свою обгортку.

```text
app/
  layout.jsx            <html>, шапка
  page.jsx              /
  shop/
    layout.jsx          меню розділу
    loading.jsx         заглушка розділу
    page.jsx            /shop
    [id]/
      page.jsx          /shop/7
      not-found.jsx
      error.jsx
```

Для `/shop/7` Next.js складає (спрощено) таке:

```jsx
<RootLayout>
  <ShopLayout>
    <Suspense fallback={<ShopLoading />}>
      <ErrorBoundary fallback={ProductError}>
        <NotFoundBoundary fallback={<ProductNotFound />}>
          <ProductPage params={…} searchParams={…} />
        </NotFoundBoundary>
      </ErrorBoundary>
    </Suspense>
  </ShopLayout>
</RootLayout>
```

З цього одразу видно правила, які зазвичай завчають:

- `loading.jsx` не покаже заглушки для **свого** `layout.jsx`: той зовні межі. Повільний запит у макеті спинить усе.
- `error.jsx` не зловить помилки макета **того самого** сегмента: межа всередині нього. Її зловить вищий `error.jsx`. Для кореневого макета є окремий `global-error.jsx`, що малює власний `<html>`.
- Перехід `/shop/7` → `/shop/8` міняє лише нижню частину: `RootLayout` і `ShopLayout` лишаються тими самими екземплярами зі станом і прокруткою.

| Файл | Роль |
|---|---|
| `page` | робить адресу доступною |
| `layout` | обгортка, що переживає переходи |
| `template` | обгортка, що на кожному переході створюється наново |
| `loading` | `Suspense` |
| `error` | межа помилок (клієнтський компонент) |
| `not-found` | результат `notFound()` |
| `route` | обробник HTTP замість сторінки |
| `default` | вміст паралельного слота, коли збігу немає |

Решта файлів у папках адресами **не стають**: компоненти можна тримати поруч.

## 2. Види сегментів

| Запис | Збіг | `params` |
|---|---|---|
| `shop` | `/shop` | |
| `[id]` | `/7` | `{ id: "7" }` |
| `[...path]` | `/a/b` | `{ path: ["a", "b"] }` |
| `[[...path]]` | ще й сам `/` | `{}` або масив |
| `(admin)` | не додає нічого | групує макети |
| `@modal` | слот | пропс макета |
| `_lib` | приватна, не маршрут | |

`params` і `searchParams` — **проміси**. Це не примха: значення відомі лише під час запиту, а каркас хоче намалювати оболонку заздалегідь. Проміс дозволяє передати параметр униз, не чекаючи на нього, і зупинити лише ту гілку, що його справді прочитає.

Значення завжди рядки й завжди від користувача: `"7"`, `"abc"`, `"7 OR 1=1"`.

## 3. Робочий застосунок

`next.config.mjs`

```js
export default { cacheComponents: true, partialPrefetching: true };
```

`app/shop/data.js`

```js
import { cache } from "react";

const products = { 7: { name: "Green tea", price: 120 }, 8: { name: "Jam", price: 90 } };
const after = (ms, value) => new Promise((done) => setTimeout(done, ms, value));

export const findProduct = cache(async (id) => after(30, Object.hasOwn(products, id) ? products[id] : null));
export const findReviews = async (id) => after(300, [`review of ${id}`]);
```

`app/shop/layout.jsx`

```jsx
import Link from "next/link";

export default function ShopLayout({ children }) {
  return <section><nav><Link href="/shop/7">tea</Link> <Link href="/shop/8">jam</Link></nav>{children}</section>;
}
```

`app/shop/[id]/page.jsx`

```jsx
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { findProduct, findReviews } from "../data.js";

export const generateMetadata = async ({ params }) => {
  const product = await findProduct((await params).id);
  return { title: product?.name ?? "Not found" };
};

const Reviews = async ({ id }) => (await findReviews(id)).map((review) => <p key={review}>{review}</p>);

const Product = async ({ params }) => {
  const { id } = await params;
  const product = await findProduct(id);
  if (!product) notFound();
  return (
    <>
      <h1>{product.name}</h1>
      <Suspense fallback={<i>loading reviews</i>}><Reviews id={id} /></Suspense>
    </>
  );
};

export default function Page({ params }) {
  return <Suspense fallback={<i>loading product</i>}><Product params={params} /></Suspense>;
}
```

`app/shop/[id]/not-found.jsx`

```jsx
export default function ProductNotFound() {
  return <p>no such product</p>;
}
```

`app/api/products/[id]/route.js`

```js
import { findProduct } from "../../../shop/data.js";

export const GET = async (request, { params }) => {
  const product = await findProduct((await params).id);
  return product ? Response.json(product) : Response.json({ error: "not found" }, { status: 404 });
};
```

`app/page.jsx`

```jsx
export default function Home() {
  return <h1>Home</h1>;
}
```

```js
const response = await fetch(`${base}/shop/7`);
const decoder = new TextDecoder();
let html = "";
const stages = [];
for await (const chunk of response.body) {
  html += decoder.decode(chunk, { stream: true });
  for (const word of ["loading product", "Green tea</h1>", "review of"]) if (html.includes(word) && !stages.includes(word)) stages.push(word);
}
console.log(response.status, stages.join(" → "), "| title in html:", /<title>Green tea/.test(html));
const missing = await fetch(`${base}/shop/99`);
console.log("missing product:", missing.status, (await missing.text()).includes("no such product"));
console.log("unknown address:", (await fetch(`${base}/nothing`)).status);
for (const id of [8, 99]) {
  const api = await fetch(`${base}/api/products/${id}`);
  console.log("api:", api.status, await api.text());
}
```

```text
Route (app)
┌ ○ /
├ ○ /_not-found
├ ƒ /api/products/[id]
└   /shop/[id]
  └ ◐ /shop/[id]

○  (Static)             prerendered as static content
◐  (Partial Prerender)  prerendered as static HTML with dynamic server-streamed content
ƒ  (Dynamic)            server-rendered on demand
200 loading product → Green tea</h1> → review of | title in html: true
missing product: 200 true
unknown address: 404
api: 200 {"name":"Jam","price":90}
api: 404 {"error":"not found"}
```

Зверніть увагу на рядок про відсутній товар. Сторінка правильна, а статус — 200: оболонку вже надіслано, коли з'ясувалося, що товару немає. Next.js у такому разі додає `<meta name="robots" content="noindex">`, щоб пошуковик не взяв сторінку. Коли потрібен саме код 404 — відповідь має вирішитися **до** першого байта: перевіркою в `proxy.js` або сторінкою без оболонки.

## 4. Перехід: що насправді відбувається

`<Link>` малює звичайний `<a href>` — без JavaScript працює як завжди. З JavaScript:

1. Посилання потрапило на екран → у фоні завантажується **оболонка** маршруту (лише в продукті).
2. Клік → зміна адреси через History API в переході React. Оболонка вже в пам'яті, тож показ миттєвий.
3. Запит по решту: та сама адреса із заголовком `RSC: 1`; відповідь — Flight.
4. React порівнює дерева: спільні макети не чіпає, нове вставляє.

Перший крок і пояснює, чому такі переходи здаються швидшими за можливе: мережу оплачено заздалегідь. Ціна — запити за посиланнями, по яких не підуть; для довгих списків є `prefetch={false}`.

```js
const flight = await fetch(`${base}/shop/7`, { headers: { RSC: "1" } });
const body = await flight.text();
console.log(flight.headers.get("content-type"), "| html:", body.includes("<h1>"), "| has name:", body.includes("Green tea"));
console.log("vary:", flight.headers.get("vary").split(", ").includes("rsc"));
```

```text
text/x-component | html: false | has name: true
vary: true
```

Програмний перехід — `useRouter().push()`, на сервері — `redirect()`. Обидва — для випадків, коли переходу справді передує дія. Для звичайного «перейти» — завжди посилання: його можна відкрити в новій вкладці, його бачить читач екрана.

## 5. Стан переживає перехід

Макети — зрозуміло: екземпляр той самий. Але з `cacheComponents` Next.js береже й самі сторінки: попередні кілька маршрутів не знімаються, а ховаються в `<Activity>`. Повернулися — поле з недописаним текстом і прокрутка на місці; ефекти схованої сторінки тим часом прибрано.

Це змінює звичне припущення «пішов зі сторінки — стан зник». Випадне меню, відкрите в мить переходу, зустріне вас відкритим. Тимчасове закривайте в прибиранні ефекту або скидайте через `key`.

## 6. Адреса як стан

Фільтри, сортування, номер сторінки, вибрана вкладка — усе це краще тримати в адресі: посиланням можна поділитися, «Назад» працює, сервер одразу малює потрібне.

```jsx
"use client";

export const Filter = () => {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const change = (event) => {
    const next = new URLSearchParams(search);
    next.set("sort", event.target.value);
    next.delete("page");
    startTransition(() => router.replace(`${pathname}?${next}`, { scroll: false }));
  };
  return <select aria-busy={pending} value={search.get("sort") ?? "name"} onChange={change}>…</select>;
};
```

Чому `replace`, а не `push`: десяток змін фільтра не має ставати десятком кроків «Назад». Чому `delete("page")`: після зміни порядку п'ята сторінка втрачає зміст. Чому перехід: старий список лишається на екрані, поки їде новий.

## 7. Паралельні й перехоплені маршрути

**Слот** `@name` — ще одна незалежна гілка в тому самому макеті: зі своїм завантаженням і помилками. Макет отримує її пропсом поруч із `children`.

**Перехоплення** `(.)photo/[id]` — показати інший вміст, якщо на адресу прийшли **зсередини** застосунку. Разом вони дають «фото у вікні»: з галереї `/photo/5` відкривається поверх стрічки, а оновлення сторінки чи чуже посилання показує повну сторінку. Адреса одна, вигляд залежить від шляху.

Без цих засобів те саме роблять станом `selectedPhoto` — але тоді вікно не має адреси. Це й є критерій: **чи потрібна цьому вигляду адреса?**

## 8. `proxy.js`

Код, що виконується **перед** маршрутом: переадресації, мова за `Accept-Language`, заголовки. Раніше файл звався `middleware`; нова назва чесніша: це проксі на вході, а не місце для логіки.

Робити там повну перевірку прав не варто з двох причин. Він не знає, які дані прочитає сторінка, а запит до бази на **кожен** перехід, включно з попереднім завантаженням, дорогий. Годиться лише швидка перевірка «чи є cookie сесії взагалі?», щоб одразу відправити на вхід. Справжня — біля даних ([10-next-mutations-and-auth.md](10-next-mutations-and-auth.md)).

## Ключовий приклад: розділ кабінету з меню

Меню ліворуч показує ім'я користувача; праворуч — сторінки розділу.

**Спосіб 1 — `await getUser()` у макеті.** Весь розділ чекає на користувача, `loading.jsx` не допоможе: він нижче. З `cacheComponents` збірка ще й відмовиться: макет читає cookie поза `Suspense`.

**Спосіб 2 — меню клієнтське, ім'я через `fetch` в ефекті.** Макет швидкий, але ім'я блимає після гідратації, і потрібен окремий маршрут API.

**Спосіб 3 — серверний компонент `<UserName />` під власною межею в макеті.** Меню — миттєво, ім'я — коли буде, сторінка праворуч не чекає ні на кого.

Перевіримо, що збірка справді ловить перший:

`app/cabinet/layout.jsx`

```jsx
import { cookies } from "next/headers";

export default async function CabinetLayout({ children }) {
  const name = (await cookies()).get("name")?.value;
  return <section><nav>{name}</nav>{children}</section>;
}
```

`app/cabinet/page.jsx`

```jsx
export default function Cabinet() {
  return <h1>Cabinet</h1>;
}
```

```jsx
```

```text
Error: Route "/cabinet": Next.js encountered uncached or runtime data during prerendering.

`fetch(...)`, `cookies()`, `headers()`, `params`, `searchParams`, or `connection()` accessed outside of `<Suspense>` prevents the route from being prerendered, blocking the page load and leading to a slower user experience.

Ways to fix this:
  - [stream] Provide a placeholder with `<Suspense fallback={...}>` around the data access
  - [cache] For uncached data (`fetch`, database calls): cache the access with `"use cache"` (does not apply to `connection()`)
  - [block] Set `export const instant = false` to allow a blocking route
```

**Урок:** `await` у макеті — це `await` у всіх сторінок під ним. Опускайте читання до місця, де значення показують.

## Кілька способів зрозуміти

- **Матрьошка.** Кожен сегмент адреси — наступна лялька; міняючи найменшу, більших не чіпаєш.
- **Файли — це пропси.** `loading` — `fallback`, `error` — межа, `layout` — компонент із `children`. Немає жодного файлу, що робив би щось, чого не можна зробити самим React.

## Передбачте

1. У `app/shop/` є `layout.jsx`, але немає `page.jsx`. Що на `/shop`?

*Міркування:* 404: адресу створює лише `page` (або `route`). Макет без сторінки — тільки обгортка для нижчих.

2. Лічильник у `layout`, переходимо між сторінками розділу; лічильник у `template`.

*Міркування:* у макеті збережеться, у шаблоні почне з нуля.

3. У `page.jsx` звертаємося до `params.id` без `await`.

*Міркування:* `undefined`: це поле проміса, а не параметр. У розробці буде попередження.

4. `error.jsx` без `"use client"`.

*Міркування:* збірка впаде: межа помилок — клас зі станом, на сервері такого немає.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `useRouter` з `next/router` | не працює в `app` | `next/navigation` |
| `redirect()` у `try/catch` | перехід «проковтнуто» | поза `try`: він працює через виняток |
| `onClick={() => router.push()}` на `div` | не посилання | `<Link>` |
| `page.jsx` і `route.js` в одній папці | конфлікт | різні папки |
| Активний пункт меню в серверному макеті | не оновиться при переході | клієнтський компонент з `usePathname` |

## Шпаргалка

- Сегмент: `layout` > `loading` > `error` > `not-found` > `page`.
- `params`, `searchParams` — проміси рядків.
- Перехід = Flight тієї самої адреси + порівняння дерев.
- Стан, що має адресу, — в адресу.
- Статус вирішується до першого байта.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Які файли потрібні, щоб `/blog/2026/12` і `/blog` показував один компонент?

**2.** Як дати сторінкам входу інший макет, ніж решті, не змінивши адрес?

### Рівень 2. Знайти помилку

**3.** Чому після `redirect` форма каже «щось пішло не так»?

```jsx
try {
  await save(formData);
  redirect("/done");
} catch {
  return { error: "something went wrong" };
}
```

**4.** Меню розділу підсвічує активний пункт за `params` у `layout.jsx`. Після переходу підсвітка стара. Чому?

### Рівень 3. Написати

**5.** Зіставлення адреси з папками: `match(routes, path)`, де точний сегмент важливіший за `[id]`, а той — за `[...rest]`.

**6.** Функція, що оновлює параметри адреси, прибираючи порожні й типові.

### Рівень 4. Глибше

**7.** Чому папки, а не масив маршрутів у коді, як у React Router?

### Відповіді

1. `app/blog/[[...path]]/page.jsx`: подвійні дужки роблять частину необов'язковою.

2. Групи: `app/(main)/layout.jsx` і `app/(auth)/layout.jsx`; дужки в адресу не потрапляють.

3. `redirect` кидає особливий виняток, і `catch` його з'їв. Винести після `try`.

4. Макет не перемальовується на переході. `usePathname` або `useSelectedLayoutSegment` у клієнтському компоненті.

5. Один з розв'язків:

   ```js
   const rank = (segment) => (segment.startsWith("[...") ? 2 : segment.startsWith("[") ? 1 : 0);
   const match = (tree, parts, params = {}) => {
     if (!parts.length) return tree.page ? { page: tree.page, params } : null;
     const [head, ...rest] = parts;
     const names = Object.keys(tree.children ?? {}).sort((a, b) => rank(a) - rank(b));
     for (const name of names) {
       const child = tree.children[name];
       const key = name.replace(/[[\].]/g, "");
       const found =
         rank(name) === 2 ? match(child, [], { ...params, [key]: parts })
         : rank(name) === 1 ? match(child, rest, { ...params, [key]: head })
         : name.startsWith("(") ? match(child, parts, params)
         : name === head ? match(child, rest, params)
         : null;
       if (found) return found;
     }
     return null;
   };
   const tree = {
     page: "home",
     children: {
       "(shop)": { children: { cart: { page: "cart" } } },
       blog: { page: "blog", children: { new: { page: "editor" }, "[slug]": { page: "post" } } },
       "[...rest]": { page: "fallback" },
     },
   };
   for (const path of ["/", "/cart", "/blog/new", "/blog/tea", "/x/y"]) console.log(path, match(tree, path.split("/").filter(Boolean)));
   ```

   ```text
   / { page: "home", params: {} }
   /cart { page: "cart", params: {} }
   /blog/new { page: "editor", params: {} }
   /blog/tea { page: "post", params: { slug: "tea" } }
   /x/y { page: "fallback", params: { rest: ["x", "y"] } }
   ```

6. Один з розв'язків:

   ```js
   const withParams = (search, changes, defaults = {}) => {
     const next = new URLSearchParams(search);
     for (const [name, value] of Object.entries(changes)) {
       if (value === "" || value == null || String(value) === String(defaults[name])) next.delete(name);
       else next.set(name, value);
     }
     next.sort();
     return next.size ? `?${next}` : "";
   };
   console.log(withParams("?page=3&sort=name", { sort: "price", page: 1 }, { page: 1 }));
   console.log(JSON.stringify(withParams("?q=tea", { q: "" })));
   ```

   ```text
   ?sort=price
   ""
   ```
   Сортування параметрів — щоб однаковий стан мав однакову адресу: це одна сторінка для кешу й пошуковика.

7. Папки дають каркасу знання **до виконання**: які є точки входу, де ділити код, що намалювати під час збірки, які типи в посилань. Масив у коді теж можна проаналізувати, але він може бути обчисленим. Ціна — менша гнучкість (перехоплення й слоти доводиться записувати в назвах папок) і дерево файлів із десятком `page.jsx`. React Router пішов серединою: конфігурація в окремому файлі, прочитана збирачем.
