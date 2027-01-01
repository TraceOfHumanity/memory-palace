# HTTP: кеш, cookie й з'єднання

Найшвидший запит — той, якого не було. Але варто відповісти зі старої копії не тому або невчасно — і людина бачить учорашню ціну, а то й чужий кошик. Кеш HTTP — кілька заголовків, які визначають, хто, скільки й для кого пам'ятає. Поруч — cookie, яка дала вебу пам'ять, а з нею й половину його проблем.

Пов'язані нотатки: [[14 HTTP — повідомлення]], [[17 CDN, проксі й балансування]], [[09 Сховища браузера]], [[15 Кешування в nginx]], [[Інтернет — зміст]].

---

## 1. Хто пам'ятає

- **Приватний** кеш — браузер однієї людини.
- **Спільний** — CDN, проксі: одна копія на всіх.

Питань до кожної відповіді два: чи можна **зберегти** і чи можна **віддати без питання**. Плутанина виникає, бо заголовки названо невдало:

| `Cache-Control` | Означає |
|---|---|
| `max-age=60` | 60 секунд віддавай не питаючи |
| `s-maxage=600` | те саме, лише для спільних; перемагає `max-age` |
| `no-cache` | зберігай, але **щоразу питай** |
| `no-store` | не зберігай **зовсім** |
| `private` | лише браузер |
| `public` | можна всім, навіть де зазвичай не можна |
| `must-revalidate` | застаріле не віддавай навіть у біді |
| `immutable` | не питай навіть при оновленні сторінки |
| `stale-while-revalidate=30` | ще 30 с віддавай старе, а нове неси у фоні |
| `stale-if-error=86400` | джерело впало — віддавай старе добу |

`no-cache` **не** забороняє кеш. Таємне — `no-store`.

А якщо не сказати нічого? Браузер **вигадає** строк сам — зазвичай десяту частину часу від останньої зміни. Файл, що не мінявся рік, житиме місяць. Тому «ми нічого не налаштовували» — найгірше з налаштувань.

## 2. Кеш власноруч

`cache.mjs`

```js
export const parse = (header = "") => Object.fromEntries(header.split(",").map((part) => part.trim().toLowerCase().split("=")).filter(([k]) => k).map(([k, v]) => [k, v === undefined ? true : Number(v)]));

export const createCache = ({ shared = true, now = () => 0, origin }) => {
  const store = new Map();
  const keyOf = (request, vary) => [request.url, ...vary.map((name) => `${name}=${request.headers?.[name] ?? ""}`)].join("|");
  const varies = new Map();
  const save = (request, response) => {
    const rule = parse(response.headers["cache-control"]);
    if (rule["no-store"] || (shared && (rule.private || (request.headers?.authorization && !rule.public && rule["s-maxage"] === undefined)))) return;
    const vary = (response.headers.vary ?? "").toLowerCase().split(",").map((s) => s.trim()).filter(Boolean);
    varies.set(request.url, vary);
    store.set(keyOf(request, vary), { response, at: now() });
  };
  return (request) => {
    const key = keyOf(request, varies.get(request.url) ?? []);
    const hit = store.get(key);
    if (hit) {
      const rule = parse(hit.response.headers["cache-control"]);
      const life = (shared && rule["s-maxage"]) || rule["max-age"] || 0;
      const age = now() - hit.at;
      if (age < life && !rule["no-cache"]) return { ...hit.response, from: `cache, age ${age}` };
      const fresh = origin({ ...request, headers: { ...request.headers, "if-none-match": hit.response.headers.etag } });
      if (fresh.status === 304) return (hit.at = now()), { ...hit.response, from: "asked, not changed" };
      if (fresh.status >= 500 && age < life + (rule["stale-if-error"] ?? 0)) return { ...hit.response, from: "origin is broken, old copy" };
      save(request, fresh);
      return { ...fresh, from: "asked, changed" };
    }
    const fresh = origin(request);
    save(request, fresh);
    return { ...fresh, from: "origin" };
  };
};
```

```js
import { createCache } from "./cache.mjs";

const world = { time: 0, version: 1, broken: false };
const origin = ({ headers }) => {
  if (world.broken) return { status: 503, headers: {}, body: "sorry" };
  const etag = `"v${world.version}"`;
  if (headers?.["if-none-match"] === etag) return { status: 304, headers: {} };
  return { status: 200, headers: { etag, "cache-control": "max-age=60, stale-if-error=600" }, body: `page ${world.version}` };
};
const get = createCache({ now: () => world.time, origin });
const visit = (label, change = {}) => {
  Object.assign(world, change);
  const { body, from } = get({ url: "/" });
  console.log(`${world.time}s`.padStart(5), label.padEnd(20), body.padEnd(7), from);
};
visit("first");
visit("soon", { time: 30 });
visit("page changed", { time: 50, version: 2 });
visit("expired", { time: 70 });
visit("expired again", { time: 140 });
visit("origin died", { time: 300, broken: true });
```

```text
   0s first                page 1  origin
  30s soon                 page 1  cache, age 30
  50s page changed         page 1  cache, age 50
  70s expired              page 2  asked, changed
 140s expired again        page 2  asked, not changed
 300s origin died          page 2  origin is broken, old copy
```

На 50-й секунді людина побачила **стару** сторінку, і це не помилка: ви самі дозволили 60 секунд. Вибираючи `max-age`, ви відповідаєте на запитання «скільки часу неправда прийнятна?».

## 3. Запитати дешево

Копія застаріла, та може бути досі правильною. **Умовний запит**: «дай, якщо змінилося».

- `ETag: "abc"` → `If-None-Match: "abc"` → `304` без тіла.
- `Last-Modified` → `If-Modified-Since` — грубіше: з точністю до секунди.

Виграш — тіло. Подорож лишається, тож для малих файлів `304` майже не швидше за `200`.

`W/"abc"` — **слабка** мітка: «за змістом те саме, хоч байти різні».

Той самий механізм захищає **запис**: `If-Match: "v1"` → «зміни, якщо ніхто не змінив до мене», інакше `412`. Двоє редагують статтю — другий дізнається, а не затре ([[14 HTTP — повідомлення]] про `409`).

## 4. Дві стратегії, яких досить

**Файли зі змістом у назві** (`app.3f9a1c.js`): зміст змінився — змінилася назва. Отже, стара копія правильна вічно:

```text
Cache-Control: public, max-age=31536000, immutable
```

**Сторінка HTML**, що на них посилається, — назва стала, зміст плине:

```text
Cache-Control: no-cache
```

Разом: людина завжди отримує свіжий HTML одним коротким запитом, а все важке — з диска. Навпаки — біда: закешований HTML посилається на файли, яких уже немає, — білий екран після викладення. Тому старі файли ще якийсь час **не видаляють**.

Для спільних даних (новини, ціни) — `s-maxage=60, stale-while-revalidate=300` на CDN: ніхто не чекає, джерело бачить один запит на хвилину.

## 5. Vary: одна адреса, різні відповіді

Ключ кешу — метод і URL. Якщо відповідь залежить ще від чогось, про це **мусять** сказати:

```js
import { createCache } from "./cache.mjs";

const origin = (vary) => ({ headers }) => ({ status: 200, headers: { "cache-control": "max-age=60", ...(vary && { vary }) }, body: headers["accept-language"] === "uk" ? "Вітаю" : "Hello" });
for (const vary of [null, "Accept-Language"]) {
  const get = createCache({ origin: origin(vary) });
  const ask = (language) => get({ url: "/", headers: { "accept-language": language } }).body;
  console.log(`vary: ${vary}`.padEnd(22), ask("uk"), "|", ask("en"));
}
```

```text
vary: null             Вітаю | Вітаю
vary: Accept-Language  Вітаю | Hello
```

Без `Vary` англієць отримав українську. З мовою це кумедно; з особистою сторінкою — витік. Найстрашніша помилка кешування звучить так: відповідь, що залежить від cookie, зберегли в **спільному** кеші. Усе особисте — `private` або `no-store`, без винятків.

А `Vary: User-Agent` чи `Vary: Cookie` розбиває кеш на тисячі копій по одній людині: майже те саме, що без кешу.

## 6. Cookie

HTTP не пам'ятає. Сервер каже: «тримай цей папірець і показуй щоразу»:

```text
Set-Cookie: session=x7f…; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=86400
Cookie: session=x7f…
```

Слова після крапки з комою — кому й коли показувати:

| Атрибут | Навіщо |
|---|---|
| `HttpOnly` | не видно для JavaScript: чужий скрипт не вкраде |
| `Secure` | лише HTTPS |
| `SameSite=Lax` | не додавати до запитів з чужих сайтів, крім переходу посиланням |
| `SameSite=Strict` | не додавати навіть тоді |
| `SameSite=None; Secure` | додавати завжди (вбудовані сторінки) |
| `Domain=example.com` | **і всім піддоменам**; без нього — лише цьому імені |
| `Path` | куди додавати; **не захист** |
| `Max-Age` | без нього — до закриття браузера (а той любить «відновити сеанс») |

Префікс назви `__Host-` змушує браузер перевірити, що cookie `Secure`, без `Domain` і з `Path=/`: піддомен не підкладе своєї.

Cookie їде з **кожним** запитом на той домен, зокрема й по картинки. 4 КБ cookie × 100 запитів — зайві пів мегабайта **вгору**, де канал вужчий.

Застосування до входу, CSRF і сеансів — [[04 Захист вебзастосунків]], [[04 Cookie, сесії і CSRF]].

**Сторонні cookie**: сторінка A вбудувала лічильник від T. T ставить свою cookie, і те саме на сайті B, — T бачить, що це одна людина. Safari і Firefox їх відрізають або ділять за сайтом; Chrome — на вибір людини.

## 7. З'єднання живе далі

У HTTP/1.0 — одне з'єднання на запит: TCP, TLS, і повільний старт щоразу. HTTP/1.1 лишає його відкритим (**keep-alive**):

```js
import http from "node:http";
import { once } from "node:events";

const server = http.createServer((req, res) => res.end("ok"));
let connections = 0;
server.on("connection", () => connections++);
await once(server.listen(0), "listening");
const get = (agent) => new Promise((resolve) => http.get({ port: server.address().port, agent }, (res) => res.resume().on("end", resolve)));
for (const keepAlive of [false, true]) {
  const agent = new http.Agent({ keepAlive });
  connections = 0;
  for (let i = 0; i < 20; i++) await get(agent), await new Promise(setImmediate);
  console.log({ keepAlive, requests: 20, connections });
  agent.destroy();
}
server.close();
const cost = (requests, rtt, reuse) => (reuse ? 2 * rtt + requests * rtt : requests * 3 * rtt);
console.log("20 requests one after another, RTT 50 ms:", cost(20, 50, false), "ms vs", cost(20, 50, true), "ms");
```

```text
{ keepAlive: false, requests: 20, connections: 20 }
{ keepAlive: true, requests: 20, connections: 1 }
20 requests one after another, RTT 50 ms: 3000 ms vs 1100 ms
```

Є гонка, знайома кожному, хто тримав проксі: сервер закриває мовчазне з'єднання **тієї ж миті**, коли клієнт надсилає в нього новий запит. Клієнт бачить `ECONNRESET` «на рівному місці». Правило: **хто надсилає, має закривати раніше** — тайм-аут тиші в проксі менший, ніж у сервера за ним. У Node типово 5 секунд, у багатьох балансувальників 60 — і це джерело рідкісних `502`.

**Черга.** В одному з'єднанні HTTP/1.1 наступна відповідь чекає на попередню. Браузер відкриває до шести на домен. Розв'язання — [[16 HTTP2, HTTP3 і QUIC]].

## Ключовий приклад: ціна змінилася, а люди бачать стару

Сторінка товару: `Cache-Control: max-age=3600`. Ціну виправили; CDN очистили; декотрі однаково бачать стару.

**Спосіб 1 — пройти ланцюг.** Джерело — нове. CDN — очищено. Браузер — має копію ще до години, і **дістати її звідти не можна ніяк**.

**Спосіб 2 — розділити строки.** Тим, ким керуємо (CDN), — довго; тим, ким ні (браузер), — мало: `max-age=0, s-maxage=3600`. Після зміни — очистити CDN.

**Спосіб 3 — порівняти на числах.**

```js
import { createCache } from "./cache.mjs";

const run = (policy) => {
  const world = { time: 0, price: 100, hits: 0 };
  const origin = ({ headers }) => (world.hits++, headers?.["if-none-match"] === `"${world.price}"` ? { status: 304, headers: {} } : { status: 200, headers: { etag: `"${world.price}"`, "cache-control": policy }, body: world.price });
  const make = () => createCache({ now: () => world.time, origin });
  let cdn = make();
  const people = Array.from({ length: 50 }, () => createCache({ shared: false, now: () => world.time, origin: (request) => cdn(request).body === undefined ? { status: 304, headers: {} } : (() => { const r = cdn(request); return request.headers?.["if-none-match"] === r.headers.etag ? { status: 304, headers: {} } : r; })() }));
  let wrong = 0;
  for (; world.time < 7200; world.time += 60) {
    if (world.time === 3000) (world.price = 200), (cdn = make());
    people.forEach((get, i) => (world.time / 60 + i) % 10 === 0 && get({ url: "/item" }).body !== world.price && wrong++);
  }
  return { wrong, origin: world.hits };
};
for (const policy of ["max-age=3600", "max-age=0, s-maxage=3600", "no-store"]) console.log(policy.padEnd(26), run(policy));
```

```text
max-age=3600               { wrong: 50, origin: 2 }
max-age=0, s-maxage=3600   { wrong: 0, origin: 3 }
no-store                   { wrong: 0, origin: 1200 }
```

**Урок:** строк у браузері — обіцянка, яку не забрати назад. Довгий `max-age` давайте лише тому, чия назва змінюється разом зі змістом.

## Кілька способів зрозуміти

- **Молоко в холодильнику.** `max-age` — строк на пляшці. `no-cache` — понюхай щоразу. `no-store` — не купуй про запас.
- **Бібліотечний квиток.** Cookie — номер, за яким знайдуть картку. Сама картка — у бібліотеці.
- **Домовленість про неправду.** Кеш — згода бачити трохи застаріле в обмін на швидкість. Питання лише, скільки й кому.

## Передбачте

1. Відповідь із `Set-Cookie: session=…` потрапила до спільного кешу.

*Міркування:* наступний відвідувач отримає **чужий сеанс**. CDN зазвичай такого не зберігають, але вмикач «кешувати все» це обходить.

2. Користувач натиснув «оновити».

*Міркування:* браузер питає умовно для самої сторінки, а файли з `immutable` не чіпає. Ctrl+Shift+R оминає кеш цілком.

3. `ETag` побудовано з номера файла на диску, серверів два.

*Міркування:* мітки різні, і `304` випадає через раз. Беріть хеш змісту.

4. Cookie для `example.com` без `Domain`. Чи побачить її `api.example.com`?

*Міркування:* ні. З `Domain=example.com` — так, як і кожен піддомен, зокрема чийсь забутий.

## Типові помилки

| Помилка | Насправді |
|---|---|
| `no-cache` = не зберігати | `no-store` |
| Нічого не вказати | браузер вигадає |
| Довгий `max-age` на HTML | білий екран після викладення |
| Особисте в CDN | `private` |
| `Path` захищає cookie | ні |
| Кеш проксі-тайм-аут більший за серверний | рідкісні `502` |

## Шпаргалка

- Хеш у назві → рік, `immutable`; HTML → `no-cache`.
- Особисте → `private`/`no-store`; спільне → `s-maxage` + `stale-while-revalidate`.
- `ETag` + `If-None-Match` → `304`; `If-Match` → `412`.
- Cookie: `HttpOnly; Secure; SameSite=Lax`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Які заголовки поставити: а) `logo.8fa2.svg`; б) сторінка «мої замовлення»; в) головна новин?

**2.** Що заощаджує `304`, а що ні?

**3.** Яка cookie недоступна для `document.cookie`?

### Рівень 2. Розуміння

**4.** Чому `max-age` у браузері небезпечніший за `s-maxage` у CDN?

**5.** Після викладення частина людей бачить білий екран. Чому, якщо `index.html` — `no-cache`?

**6.** Чому тайм-аут тиші в сервера має бути більшим, ніж у проксі?

### Рівень 3. Застосування

**7.** Обчисліть, чи свіжа відповідь: `Age: 50`, `max-age=60`, отримано 15 с тому.

```js
const fresh = ({ age = 0, maxAge, since }) => age + since < maxAge;
console.log(fresh({ age: 50, maxAge: 60, since: 15 }), fresh({ maxAge: 60, since: 15 }));
```

**8.** Напишіть захист від «затирання» через `If-Match`.

```js
let page = { text: "draft", version: 1 };
const put = (ifMatch, text) => {
  if (ifMatch === undefined) return 428;
  if (ifMatch !== `"${page.version}"`) return 412;
  page = { text, version: page.version + 1 };
  return 200;
};
console.log(put('"1"', "Ann's edit"), put('"1"', "Bob's edit"), put(undefined, "blind"), page);
```

**9.** Скільки витрачає сайт на cookie 2 КБ: 60 запитів на сторінку, мільйон переглядів на день?

```js
console.log((2000 * 60 * 1e6) / 1e9, "GB a day upstream");
```

### Відповіді

1. А) `public, max-age=31536000, immutable`; б) `private, no-store`; в) `max-age=0, s-maxage=60, stale-while-revalidate=300`.

2. Тіло — так, подорож — ні.

3. З `HttpOnly`.

4. CDN можна очистити командою, браузер людини — ні.

5. У них відкрита стара сторінка, яка ліниво довантажує частину з назвою, вже видаленою. Тримайте старі файли кілька днів.

6. Тоді з'єднання закриває той, хто надсилає, і не трапиться запиту в щойно закрите.

7. `false true` — вік у CDN рахується теж. Забудете `Age` — копія житиме вдвічі довше, ніж дозволено.

8. `200 412 428 { text: "Ann's edit", version: 2 }` — `428` — «спершу прочитай». Боб мусить перечитати й об'єднати.

9. `120 GB a day upstream` — статику тримають на іншому домені або зменшують cookie до номера сеансу. HTTP/2 стискає повтори й знімає більшу частину болю.
