# Cookie, сесії і CSRF

Ви ввійшли в банк і відкрили іншу вкладку з котиками. Сторінка з котиками надіслала форму в банк — і браузер **сам** додав вашу cookie. Банк бачить справжню сесію. Чужа воля, ваші повноваження.

Пов'язані нотатки: [[04 Захист вебзастосунків]], [[05 Токени і вхід через інших]], [адреса, `fetch`, CORS](../browser/url.md), [[09 Сховища браузера]], [[06 Вікна, рамки і чужі сторінки]].

---

## 1. Cookie, якій можна довіряти

```
Set-Cookie: __Host-session=8f3…; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=1209600
```

| Частина | Навіщо |
|---|---|
| `HttpOnly` | не прочитає скрипт |
| `Secure` | лише HTTPS |
| `SameSite=Lax` | не піде із чужої форми |
| `__Host-` | браузер вимагає `Secure`, `Path=/` і **без** `Domain`: сусідній піддомен не підкине своєї |
| без `Domain` | лише цей хост, а не всі піддомени |

```js
await fetch("/api/login");
console.log(document.cookie);
console.log((await (await fetch("/api/cookies")).json()).cookies);
```

```text
plain=1
[ 'lax', 'none', 'plain', 'strict' ]
```

`/api/login` ставить чотири cookie: `strict`, `lax` і `none` названо за їхнім `SameSite`, усі з `HttpOnly`; `plain` — без нього. `/api/cookies` повертає назви тих, що приїхали. Скрипт бачить лише `plain`, а запит везе всі.

## 2. Сайт і походження

- **Походження** (origin): протокол + хост + порт. За ним живуть `fetch`, `localStorage`, DOM.
- **Сайт** (site): протокол + зареєстрований домен. За ним живе `SameSite`.

`app.shop.example` і `blog.shop.example` — різні походження, але **один сайт**. Зламаний блог обійде `SameSite`. А `ann.github.io` і `bob.github.io` — різні сайти: `github.io` у списку публічних суфіксів.

Подивімося, що справді їде. `localhost` і `127.0.0.1` для браузера — різні сайти:

```js
await fetch("/api/login");
const other = `${location.origin.replace("localhost", "127.0.0.1")}/api/cookies`;
const show = async (url, options) => {
  const { cookies, site } = await (await fetch(url, options)).json();
  console.log(site, cookies);
};
await show("/api/cookies");
await show(other, { credentials: "include" });
await fetch(other.replace("cookies", "login"), { mode: "no-cors", credentials: "include" });
await show(other, { credentials: "include" });
```

```text
same-origin [ 'lax', 'none', 'plain', 'strict' ]
cross-site []
cross-site [ 'none' ]
```

Останній рядок: сервер на іншому сайті поставив усі чотири, та з чужої сторінки приймається й надсилається лише `SameSite=None`.

| | свої сторінки | посилання з чужого | чужа форма POST, `fetch`, рамка |
|---|---|---|---|
| `Strict` | так | ні | ні |
| `Lax` | так | так | ні |
| `None; Secure` | так | так | так, якщо браузер не блокує сторонніх |

`Strict` незручний: перехід із листа виглядає як «ви не ввійшли». Звичний вибір — `Lax`. Писати його **явно**: типове значення в різних браузерів різне.

## 3. Чому `Lax` не досить

- **GET, що змінює дані.** Перехід за посиланням cookie везе. `GET` ніколи нічого не змінює.
- **Піддомени** — той самий сайт.
- Комусь потрібне `None`: вбудований віджет.

Тому другий шар на сервері:

**Перевірити, звідки запит.** Браузер сам пише `Sec-Fetch-Site` та `Origin`, і скрипт їх не підробить:

```js
const isTrusted = ({ method, headers }, own) => {
  if (["GET", "HEAD", "OPTIONS"].includes(method)) return true;
  const site = headers["sec-fetch-site"];
  if (site) return site === "same-origin" || site === "none";
  if (headers.origin) return headers.origin === own;
  return false;
};
const own = "https://shop.example";
const check = (method, headers) => isTrusted({ method, headers }, own);
console.log(check("POST", { "sec-fetch-site": "same-origin" }), check("POST", { "sec-fetch-site": "cross-site" }), check("POST", { "sec-fetch-site": "same-site" }));
console.log(check("POST", { origin: "https://shop.example.other.test" }), check("POST", {}), check("GET", {}));
```

```text
true false false
false false true
```

Клієнти без браузера (`curl`, мобільний застосунок) цих заголовків не шлють; їм потрібен вхід без cookie, і CSRF їх не стосується.

**CSRF-токен** — класика для форм. Чужа сторінка може **надіслати** форму, але не може **прочитати** вашу, тож не знає токена:

```js
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
const secret = randomBytes(32);
const mac = (session, salt) => createHmac("sha256", secret).update(`${session}.${salt}`).digest("base64url");
const issue = (session) => {
  const salt = randomBytes(8).toString("base64url");
  return `${salt}.${mac(session, salt)}`;
};
const verify = (session, token) => {
  const [salt, given = ""] = String(token).split(".");
  const [a, b] = [Buffer.from(given), Buffer.from(mac(session, salt))];
  return a.length === b.length && timingSafeEqual(a, b);
};
const token = issue("session-ann");
console.log(verify("session-ann", token), verify("session-bob", token), verify("session-ann", undefined));
```

```text
true false false
```

Токен **прив'язано до сесії**: чужий дійсний не підійде.

## 4. CORS тут ні до чого

CORS вирішує, чи може чужий скрипт **прочитати відповідь**. Простий запит (форма, `text/plain`) долетить і виконається.

`Content-Type: application/json` вимагає попереднього запиту `OPTIONS`, тож сервер, що **суворо** перевіряє тип, від чужої форми захищений. Але якщо він розбирає JSON з `text/plain`, захисту немає.

Найгірше налаштування — відбивати будь-який `Origin` разом із `Access-Control-Allow-Credentials: true`: кожен сайт читатиме дані від імені ваших людей.

```js
const allowed = new Set(["https://app.shop.example", "https://admin.shop.example"]);
const cors = (origin) => (allowed.has(origin) ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Credentials": "true", Vary: "Origin" } : { Vary: "Origin" });
console.log(cors("https://app.shop.example"));
console.log(cors("https://app.shop.example.other.test"), cors("null"));
```

```text
{
  'Access-Control-Allow-Origin': 'https://app.shop.example',
  'Access-Control-Allow-Credentials': 'true',
  Vary: 'Origin'
}
{ Vary: 'Origin' } { Vary: 'Origin' }
```

Походження `null` мають рамки в пісочниці: його не дозволяють ніколи. `Vary` потрібен, щоб кеш не віддав чужої відповіді.

## 5. Життя сесії

```js
import { randomBytes, createHash } from "node:crypto";
const digest = (id) => createHash("sha256").update(id).digest("hex");
const createSessions = ({ idleMs, maxMs, now }) => {
  const rows = new Map();
  const create = (userId) => {
    const id = randomBytes(32).toString("base64url");
    rows.set(digest(id), { userId, createdAt: now(), seenAt: now() });
    return id;
  };
  const read = (id) => {
    const row = rows.get(digest(String(id)));
    if (!row) return null;
    if (now() - row.seenAt > idleMs || now() - row.createdAt > maxMs) {
      rows.delete(digest(id));
      return null;
    }
    row.seenAt = now();
    return row.userId;
  };
  return {
    create,
    read,
    rotate: (id, userId) => {
      rows.delete(digest(String(id)));
      return create(userId);
    },
    revokeAll: (userId) => {
      for (const [k, r] of rows) if (r.userId === userId) rows.delete(k);
    },
  };
};
let time = 0;
const s = createSessions({ idleMs: 100, maxMs: 250, now: () => time });
const guest = s.create(null);
const ann = s.rotate(guest, "ann");
console.log(s.read(guest), s.read(ann), guest !== ann);
time = 90;
console.log(s.read(ann));
time = 180;
console.log(s.read(ann));
time = 260;
console.log(s.read(ann));
const again = s.create("ann");
s.revokeAll("ann");
console.log(s.read(again));
```

```text
null ann true
ann
ann
null
null
```

- **Новий номер після входу.** Інакше **фіксація**: нападник підкинув вам свій номер, ви з ним увійшли, і він теж усередині.
- **Дві межі:** без діла й загальна.
- У базі — **геш** номера.
- Вихід видаляє сесію **на сервері**, а не лише cookie.
- Зміна пароля закриває решту сесій.
- Важливе (пароль, пошта, виплата) — перепитати пароль чи passkey.

## Ключовий приклад: кнопка «Видалити акаунт»

**Спосіб 1.** `GET /account/delete` з cookie. Досить картинки `<img src="…/account/delete">` на чужому сайті, якщо cookie `None`, або посилання, якщо `Lax`.

**Спосіб 2.** `POST` і `SameSite=Lax`. Чужа форма приходить без cookie. Лишається вразливий піддомен.

**Спосіб 3.** `POST`, `Lax`, перевірка `Sec-Fetch-Site`, повторний пароль. Кожен шар закриває дірку іншого.

**Урок:** питайте не лише «хто це?», а й «чи справді він цього хотів?».

## Кілька способів зрозуміти

- **Печатка в чужих руках.** Cookie — печатка, яку браузер ставить на кожен лист до банку, не питаючи, хто його написав.
- **Пропуск і почерк.** Cookie — пропуск, CSRF-токен — почерк із сьогоднішньої форми.
- **Ключі після переїзду.** Новий номер сесії після входу — новий замок.

## Передбачте

```js
document.cookie = "theme=dark; path=/";
document.cookie = "session=fake; HttpOnly; path=/";
document.cookie = "__Host-a=1; Secure; path=/sub";
document.cookie = "__Host-b=1; Secure; path=/";
console.log(document.cookie);
```

```text
theme=dark; __Host-b=1
```

*Міркування:* скрипт не може створити `HttpOnly`. Префікс `__Host-` із неправильним шляхом браузер відкинув мовчки.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `GET` змінює дані | CSRF посиланням | `POST`, `DELETE` |
| «У нас CORS, тож CSRF немає» | запит виконується | `SameSite`, `Sec-Fetch-Site` |
| Той самий номер після входу | фіксація | новий |
| `Domain=shop.example` | бачать усі піддомени | `__Host-` |
| Відбивати `Origin` | чужі читають дані | список |
| `origin.startsWith(…)` | `shop.example.other.test` | точна рівність |

## Шпаргалка

| Треба | Запис |
|---|---|
| Сесія | `__Host-session=…; Path=/; Secure; HttpOnly; SameSite=Lax` |
| Видалити | та сама назва й `Path`, `Max-Age=0` |
| Звідки запит | `Sec-Fetch-Site`, `Origin` |
| Номер | `randomBytes(32).toString("base64url")` |

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чому API, де вхід через заголовок `Authorization`, не має CSRF?

**2.** `HttpOnly` захищає від CSRF?

**3.** Чи один сайт: `https://a.shop.example` і `https://b.shop.example`? А `http://` і `https://`?

**4.** Чому вихід має видалити сесію на сервері?

### Рівень 2. Розібратися

**5.** Людина відкриває посилання з пошти й бачить «увійдіть», хоча ввійшла. Після оновлення все гаразд. Чому?

**6.** Вхід працює на `localhost`, а в рамці на сайті партнера — ні.

**7.** Чи може форма входу мати CSRF, якщо сесії ще немає?

**8.** Який сервер уразливий: що приймає `POST` лише з `application/json` чи що викликає `JSON.parse` для будь-якого типу?

### Рівень 3. Написати

**9.** Скласти рядок `Set-Cookie`, не давши розірвати його значенням.

**10.** Прочитати заголовок `Cookie` безпечно.

**11.** Проміжний обробник, що не пускає чужих запитів, які змінюють дані.

### Відповіді

1. Браузер не додає цього заголовка сам. Його додає ваш скрипт, а чужа сторінка токена не знає.

2. Ні: cookie однаково їде з запитом. Це захист від читання скриптом.

3. Перші — один сайт, різні походження. Другі для сучасного `SameSite` — різні сайти.

4. Скопійована раніше cookie інакше працюватиме далі.

5. `SameSite=Strict`: перехід із чужого сайту без cookie, а оновлення — вже свій запит. Візьміть `Lax`.

6. Сторонній контекст: потрібне `SameSite=None; Secure`, і навіть тоді браузер може блокувати сторонні cookie. Атрибут `Partitioned` дає окрему копію для кожного сайту-власника.

7. Так: вас непомітно ввійдуть у **чужий** акаунт, і ви впишете туди свою картку. Перевіряйте походження й на вході.

8. Другий: форма з `enctype="text/plain"` не потребує попереднього запиту.

9. Один з розв'язків:

   ```js
   const setCookie = (name, value, { maxAge, sameSite = "Lax" } = {}) => {
     if (!/^[\w-]+$/.test(name)) throw new TypeError("bad name");
     const parts = [`${name}=${encodeURIComponent(value)}`, "Path=/", "Secure", "HttpOnly", `SameSite=${sameSite}`];
     if (maxAge !== undefined) parts.push(`Max-Age=${Math.trunc(maxAge)}`);
     return parts.join("; ");
   };
   console.log(setCookie("__Host-s", "a; Domain=other.test", { maxAge: 60 }));
   ```

   ```text
   __Host-s=a%3B%20Domain%3Dother.test; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=60
   ```

10. Один з розв'язків:

   ```js
   const parseCookies = (header = "") => {
     const map = new Map();
     for (const pair of header.split(";")) {
       const i = pair.indexOf("=");
       if (i === -1) continue;
       const name = pair.slice(0, i).trim();
       if (map.has(name)) continue;
       try {
         map.set(name, decodeURIComponent(pair.slice(i + 1).trim()));
       } catch {}
     }
     return map;
   };
   const c = parseCookies("a=1; b=%D1%97; a=2; broken=%; __proto__=x");
   console.log(c.get("a"), c.get("b"), c.has("broken"), c.size);
   ```

   ```text
   1 ї false 3
   ```
   `Map` не боїться `__proto__`, а зіпсоване кодування не кладе сервер.

11. Один з розв'язків:

   ```js
   import { createServer } from "node:http";
   import { once } from "node:events";
   const guard = (handler) => (req, res) => {
     const site = req.headers["sec-fetch-site"];
     if (!["GET", "HEAD"].includes(req.method) && !["same-origin", "none"].includes(site)) return res.writeHead(403).end("cross-site request");
     return handler(req, res);
   };
   const server = createServer(guard((req, res) => res.end("done")));
   await once(server.listen(0), "listening");
   const url = `http://localhost:${server.address().port}`;
   for (const site of ["same-origin", "cross-site"]) {
     const r = await fetch(url, { method: "POST", headers: { "Sec-Fetch-Site": site } });
     console.log(site, r.status);
   }
   server.close();
   ```

   ```text
   same-origin 200
   cross-site 403
   ```
