# Service Worker і офлайн

Метро, тунель, мережа зникла — а сайт працює. Секрет у посереднику: між сторінкою і мережею стоїть ваш код і сам вирішує, відповісти зі шухляди чи послати запит. Сила велика, тож і помилка дорога: невдалий посередник може роками віддавати людям стару версію.

Пов'язані нотатки: [[11 Воркери та повідомлення]], [[09 Сховища браузера]], [[10 Потоки, SSE і WebSocket]], [адреса й запити](url.md), [модулі](../common/modules.md).

---

## 1. Що це

Воркер, який:

- не прив'язаний до вкладки: браузер **будить** його на подію і **присипляє** після;
- бачить кожен запит сторінок свого **обсягу** (папка, де лежить файл, і глибше);
- працює лише через HTTPS (і `localhost`);
- не має DOM і `localStorage`.

Присипляння означає: **глобальні змінні не живуть**. Стан — у IndexedDB чи Cache.

## 2. Життя

1. **Реєстрація.** Сторінка каже: ось файл.
2. **`install`.** Скачати потрібне в кеш.
3. **Очікування.** Є старий активний — новий чекає, доки закриють **усі** вкладки зі старим.
4. **`activate`.** Прибрати старі кеші.
5. **`fetch`, `push`, `sync`…** — робота.

`sw.js`

```js
const CACHE = "app-v1";
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(["app.css"])));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(self.clients.claim());
});
self.addEventListener("fetch", (e) => {
  const { pathname } = new URL(e.request.url);
  if (pathname.endsWith("/hello")) e.respondWith(new Response("from worker"));
  else e.respondWith(caches.match(e.request).then((hit) => hit ?? fetch(e.request)));
});
```

`app.css`

```css
body { color: black }
```

```js
console.log(navigator.serviceWorker.controller);
const controlled = new Promise((r) => navigator.serviceWorker.addEventListener("controllerchange", r));
const registration = await navigator.serviceWorker.register("sw.js");
await controlled;
console.log(navigator.serviceWorker.controller.state, new URL(registration.scope).pathname);
console.log(await (await fetch("hello")).text());
console.log(await caches.keys(), (await fetch("app.css")).ok, (await fetch("none.txt")).status);
```

```text
null
activating /
from worker
[ 'app-v1' ] true 404
```

Файла `hello` на сервері немає: відповів воркер.

- `waitUntil(promise)` — «не присипляй, доки не скінчу». Відхилений проміс в `install` скасовує встановлення.
- `respondWith` викликають **одразу**, синхронно; усередину дають проміс.
- `clients.claim()` бере під контроль уже відкриті сторінки. Без нього перше відвідування йде повз воркер.

## 3. Стратегії

| Стратегія | Порядок | Для чого |
|---|---|---|
| Спершу кеш | кеш → мережа | файли з хешем у назві, шрифти |
| Спершу мережа | мережа → кеш | сторінки, свіжі дані |
| Старе, поки оновлюється | кеш одразу, мережа тлом | аватарки, стрічка |
| Лише мережа | — | оплата, вхід, усе, крім GET |

Логіка не залежить від воркера, тож її можна перевірити окремо:

```js
const strategies = (cache, network) => {
  const refresh = async (key) => {
    const value = await network(key);
    cache.set(key, value);
    return value;
  };
  return {
    cacheFirst: async (key) => cache.get(key) ?? refresh(key),
    networkFirst: async (key) => {
      try {
        return await refresh(key);
      } catch (error) {
        if (cache.has(key)) return cache.get(key);
        throw error;
      }
    },
    staleWhileRevalidate: async (key) => {
      const fresh = refresh(key);
      if (!cache.has(key)) return fresh;
      fresh.catch(() => {});
      return cache.get(key);
    },
  };
};
let version = 1;
let online = true;
const cache = new Map();
const s = strategies(cache, async (key) => {
  if (!online) throw new TypeError("offline");
  return `${key} v${version}`;
});
console.log(await s.cacheFirst("a"));
version = 2;
console.log(await s.cacheFirst("a"), "|", await s.staleWhileRevalidate("a"), "|", await s.cacheFirst("a"));
version = 3;
online = false;
console.log(await s.networkFirst("a"), "|", await s.networkFirst("b").catch((e) => e.message));
```

```text
a v1
a v1 | a v1 | a v2
a v2 | offline
```

У самому воркері:

```js
self.addEventListener("fetch", (e) => {
  const { request } = e;
  if (request.method !== "GET") return;
  if (request.mode === "navigate") {
    e.respondWith(fetch(request).catch(() => caches.match("/offline.html")));
    return;
  }
  if (new URL(request.url).pathname.startsWith("/assets/")) e.respondWith(cacheFirst(request));
});
```

Не викликали `respondWith` — запит іде звичайним шляхом. Кладучи відповідь у кеш, беріть `response.clone()` і перевіряйте `response.ok`: інакше збережете сторінку помилки назавжди.

## 4. Оновлення — найболючіше місце

Браузер порівнює файл воркера **побайтно** під час переходів і щонайменше раз на добу. Змінився — встановлює новий, і той чекає.

`sw.js`

```js
self.addEventListener("message", (e) => { if (e.data === "skip") self.skipWaiting(); });
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
```

```js
const first = navigator.serviceWorker;
const changed = () => new Promise((r) => first.addEventListener("controllerchange", r, { once: true }));
const one = changed();
await first.register("sw.js?v=1");
await one;
const registration = await first.register("sw.js?v=2");
const next = registration.installing ?? registration.waiting;
await new Promise((r) => (next.state === "installed" ? r() : next.addEventListener("statechange", () => next.state === "installed" && r())));
console.log(registration.waiting === next, first.controller === next);
const two = changed();
next.postMessage("skip");
await two;
console.log(first.controller === next, next.state !== "installed");
```

```text
true false
true true
```

Новий воркер встановився, але **чекав**, доки йому не сказали `skipWaiting()`.

Два підходи:

- **Спитати людину:** «Є нова версія. Оновити?» → `skipWaiting` → після `controllerchange` перезавантажити. Безпечно.
- **`skipWaiting()` одразу в `install`.** Просто, але відкрита стара сторінка раптом говорить із новим воркером, і файли, яких вона чекає, уже стерто.

**Як не зробити вічно старий сайт:**

- HTML — «спершу мережа», а «спершу кеш» — лише файлам із хешем у назві (`app.3f9a.js`);
- сам `sw.js` віддавати з `Cache-Control: no-cache` і **не міняти його адреси**;
- старі кеші прибирати в `activate`;
- мати аварійний план: воркер, що робить `registration.unregister()` і чистить кеш.

```js
self.addEventListener("activate", (e) => {
  const keep = ["app-v2"];
  e.waitUntil(caches.keys().then((names) => Promise.all(names.filter((n) => !keep.includes(n)).map((n) => caches.delete(n)))));
});
```

## 5. Дії без мережі

Прочитати офлайн — півсправи. Натиснули «Надіслати» в тунелі:

1. записати дію в IndexedDB із власним ключем;
2. показати її одразу з позначкою «чекає»;
3. відправити, коли з'явиться мережа;
4. сервер за ключем відкидає повтор.

`registration.sync.register("outbox")` (Background Sync) розбудить воркер, навіть якщо вкладку закрили. Є лише в Chromium, тож запасний шлях — подія `online` і старт сторінки.

```js
const createOutbox = (send) => {
  const items = [];
  let running = null;
  const flush = () =>
    (running ??= (async () => {
      while (items.length) {
        await send(items[0]);
        items.shift();
      }
    })().finally(() => { running = null; }));
  return {
    add(action) {
      items.push({ key: crypto.randomUUID(), ...action });
      return flush().catch(() => {});
    },
    flush,
    size: () => items.length,
  };
};
let online = false;
const sent = [];
const outbox = createOutbox(async (item) => {
  if (!online) throw new Error("offline");
  sent.push(item.text);
});
await outbox.add({ text: "a" });
await outbox.add({ text: "b" });
console.log(outbox.size(), sent);
online = true;
await outbox.flush();
console.log(outbox.size(), sent);
```

```text
2 []
0 [ 'a', 'b' ]
```

Важче питання — **конфлікт**: те саме змінили на двох пристроях. Останній перемагає, злиття полів, або спитати людину. Обирайте свідомо.

## 6. Сповіщення

Push приходить, коли сайт закрито. Сторінка просить дозвіл, підписується через `pushManager.subscribe`, сервер шле повідомлення службі браузера, та будить воркер подією `push`, а він показує `registration.showNotification(...)`.

Дозвіл просіть **після дії**, що його пояснює («Повідомити, коли надійде?»), а не з порога: відмову людина майже ніколи не змінить. На iPhone працює лише для сайту, встановленого на екран.

## 7. Встановлюваний застосунок (PWA)

Потрібен маніфест:

```json
{
  "name": "Notes",
  "start_url": "/",
  "display": "standalone",
  "icons": [{ "src": "/icon-512.png", "sizes": "512x512", "type": "image/png" }]
}
```

`<link rel="manifest" href="/app.webmanifest">` і HTTPS. Тоді браузер запропонує встановлення: власна іконка, вікно без адресного рядка.

## Ключовий приклад: «сторінка не оновлюється після випуску»

**Спосіб 1. Попросити людей очистити кеш.** Не попросите мільйон.

**Спосіб 2. `skipWaiting` і `claim` усюди.** Нове приходить одразу, але стара відкрита сторінка може просити вже стерті файли.

**Спосіб 3. HTML — завжди спершу з мережі, файли — з хешем, нова версія — за згодою.** Нова сторінка посилається на нові імена, старі файли живуть, поки живі старі вкладки.

**Урок:** кешуйте вічно те, що **ніколи не змінюється під своїм іменем**. Решту питайте в мережі.

## Кілька способів зрозуміти

- **Консьєрж.** Має ключі від шухляди з копіями. Питають — дає копію або йде по оригінал. Коли ніхто не питає, спить.
- **Зміна варти.** Новий стоїть біля дверей, доки старий не обслужить останнього гостя.
- **Проксі у вашому коді.** Усе, що вміє Nginx на сервері, — тут, у браузері.

## Передбачте

`sw.js`

```js
let count = 0;
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  if (e.request.url.endsWith("/count")) e.respondWith(new Response(String(++count)));
});
```

```js
const ready = new Promise((r) => navigator.serviceWorker.addEventListener("controllerchange", r));
await navigator.serviceWorker.register("sw.js");
await ready;
console.log(await (await fetch("count")).text(), await (await fetch("count")).text());
```

```text
1 2
```

*Міркування:* зараз 1 і 2. Але за хвилину спокою браузер зупинить воркер, і лічба почнеться з 1. Покладатися на `count` не можна.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| «Спершу кеш» для HTML | вічно стара версія | «спершу мережа» |
| Змінити адресу `sw.js` | стара сторінка тримає старий | стала адреса |
| Стан у змінних | зникає | IndexedDB |
| Без `waitUntil` | воркер заснув посеред роботи | обгорнути |
| Кешувати без `response.ok` | збережено помилку | перевірити |
| Кешувати особисте й не чистити після виходу | прочитає наступний | видаляти кеш під час виходу |
| `respondWith` після `await` | помилка | викликати синхронно |

## Шпаргалка

| Треба | Запис |
|---|---|
| Зареєструвати | `navigator.serviceWorker.register("/sw.js")` |
| Не засинати | `e.waitUntil(p)` |
| Відповісти | `e.respondWith(p)` |
| Замінити старого | `self.skipWaiting()` |
| Взяти відкриті сторінки | `self.clients.claim()` |
| Знайти в кеші | `caches.match(request)` |

Готові стратегії дає бібліотека Workbox.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чому Service Worker працює лише через HTTPS?

**2.** Файл лежить у `/js/sw.js`. Чи побачить він запити сторінки `/`?

**3.** Чому після першого відвідування сторінка без мережі не відкрилася?

**4.** Яка стратегія для `app.3f9a.js`? Для `/api/balance`?

**5.** Навіщо `waitUntil`?

### Рівень 2. Розібратися

**6.** Новий воркер «installed», але не працює. Чому?

**7.** Чому не можна кешувати відповідь і повернути її ж без `clone()`?

```js
const response = new Response("body");
const cache = await caches.open("t");
await cache.put("/x", response.clone());
console.log(await response.text(), await (await caches.match("/x")).text());
await cache.put("/y", response).catch((e) => console.log(e.name));
```

**8.** Після виходу сусід за комп'ютером бачить чужий профіль офлайн. Що забули?

**9.** Чому `cache.addAll` з одним неіснуючим файлом зламав усе?

### Рівень 3. Написати

**10.** «Мережа, але не довше ніж N мс, інакше кеш».

**11.** Обмежити кеш п'ятьма останніми записами.

**12.** Обрати стратегію за запитом.

### Відповіді

1. Він підміняє відповіді. Хто підсунув би його в незахищеній мережі, володів би сайтом і після виходу з неї.

2. Ні, обсяг — `/js/`. Покладіть у корінь або дозвольте заголовком `Service-Worker-Allowed`.

3. Перше завантаження відбулося до воркера. Потрібне заздалегідь кешування в `install`; `claim()` допомагає лише наступним запитам.

4. Перше — «спершу кеш»: під цим іменем вміст не зміниться. Друге — мережа; старий баланс без позначки вводить в оману.

5. Браузер вважає подію завершеною, коли повернувся обробник, і може приспати воркер. Проміс каже, що робота триває.

6. Чекає, доки закриють усі сторінки зі старим. Перезавантаження однієї вкладки не допоможе. `skipWaiting` або закрити.

7. Вивід:

   ```text
   body body
   TypeError
   ```

   Тіло — потік на одне читання.

8. Стерти кеш і IndexedDB під час виходу. `Clear-Site-Data` від сервера робить це одним заголовком.

9. Він діє за принципом «усе або нічого», `install` відхилено, воркер не встановився. Необов'язкове додавайте окремо з `catch`.

10. Один з розв'язків:

   ```js
   const networkOrCache = async (network, cached, ms) => {
     const timeout = new Promise((_, reject) => setTimeout(reject, ms, new Error("slow")));
     try {
       return await Promise.race([network(), timeout]);
     } catch {
       return cached;
     }
   };
   const after = (ms, value) => () => new Promise((r) => setTimeout(r, ms, value));
   console.log(await networkOrCache(after(5, "fresh"), "old", 30), await networkOrCache(after(60, "fresh"), "old", 30));
   ```

   ```text
   fresh old
   ```

11. Один з розв'язків:

   ```js
   const trim = async (name, max) => {
     const cache = await caches.open(name);
     const keys = await cache.keys();
     await Promise.all(keys.slice(0, Math.max(0, keys.length - max)).map((k) => cache.delete(k)));
   };
   const cache = await caches.open("img");
   for (let i = 0; i < 8; i++) await cache.put(`/i${i}`, new Response(String(i)));
   await trim("img", 5);
   console.log((await cache.keys()).map((r) => new URL(r.url).pathname));
   ```

   ```text
   [ '/i3', '/i4', '/i5', '/i6', '/i7' ]
   ```
   Ключі йдуть у порядку додавання.

12. Один з розв'язків:

   ```js
   const choose = ({ method, mode, url }) => {
     const { pathname } = new URL(url);
     if (method !== "GET" || pathname.startsWith("/api/pay")) return "network-only";
     if (mode === "navigate") return "network-first";
     if (/\.[0-9a-f]{8}\.(js|css|woff2)$/.test(pathname)) return "cache-first";
     return "stale-while-revalidate";
   };
   const u = (p) => `https://x.com${p}`;
   console.log(choose({ method: "POST", url: u("/a") }), choose({ method: "GET", mode: "navigate", url: u("/") }), choose({ method: "GET", url: u("/app.3f9a12bc.js") }), choose({ method: "GET", url: u("/avatar.png") }));
   ```

   ```text
   network-only network-first cache-first stale-while-revalidate
   ```
