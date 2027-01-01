# Вхід і права

«Сторінку адміністратора сховано — отже, захищено». Ні: увесь код сторінки вже в браузері, і кожен може його прочитати. Вартовий маршрутизатора — не замок, а **швейцар**: чемно показує, куди йти. Замок стоїть на сервері. Але й швейцар може нашкодити: зациклитися, впустити через старе посилання на чужий сайт, викинути людину посеред роботи.

Пов'язані нотатки: [04-navigation-pipeline.md](04-navigation-pipeline.md), [02-route-matching.md](02-route-matching.md), [[Безпека JavaScript — зміст]], [04-setup-stores.md](../pinia/04-setup-stores.md), [[Vue Router — зміст]].

---

## 1. Чому це не захист

Вартовий — код на комп'ютері відвідувача. Його обходять без жодних хитрощів: відкрити консоль, прочитати файл сторінки, надіслати запит повз застосунок. Тому:

- **дані** захищає сервер: кожен запит перевіряє, хто питає й чи можна;
- **вартовий** дбає про зручність: не показати порожню сторінку, привести до входу, повернути назад.

Перевірка проста: уявіть, що всіх вартових вимкнено. Людина побачить каркас адмінки з відповідями 403 замість даних? Усе гаразд. Побачить чужі замовлення? Діра на сервері, і маршрутизатор тут ні до чого.

З цього випливає й друге: у файлах застосунку не має бути таємниць. «Прихований» маршрут `/secret-sale` знайде кожен, хто прочитає таблицю.

## 2. Правило в `meta`, перевірка в одному місці

```js
const user = ref(null);
const view = { template: `<RouterView />` };
const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: "/", component: {} },
    { path: "/login", name: "login", component: {}, meta: { guest: true } },
    { path: "/account", component: view, meta: { auth: true }, children: [{ path: "orders", component: {} }] },
    { path: "/admin", component: view, meta: { auth: true, role: "admin" }, children: [{ path: "users", component: {} }] },
    { path: "/denied", name: "denied", component: {} },
  ],
});
router.beforeEach((to) => {
  if (to.meta.guest && user.value) return "/";
  if (to.meta.auth && !user.value) return { name: "login", query: { next: to.fullPath } };
  if (to.meta.role && to.meta.role !== user.value.role) return { name: "denied" };
});
const visit = async (path) => (await router.push(path), router.currentRoute.value.fullPath);
console.log(await visit("/account/orders"));
user.value = { role: "client" };
console.log(await visit(router.currentRoute.value.query.next), await visit("/admin/users"), await visit("/login"));
user.value = { role: "admin" };
console.log(await visit("/admin/users"));
```

```text
/login?next=/account/orders
/account/orders /denied /
/admin/users
```

Чому `meta`, а не `beforeEnter` на кожному? Правило видно в таблиці; дитина **успадковує** його від батька, і новий розділ кабінету захищено одразу. Забути стає важче — а це й є мета.

Ще надійніше перевернути: усе закрито, крім позначеного `public: true`. Забудете позначку — людина побачить вхід і поскаржиться. За протилежного правила забудькуватість відкриє сторінку, і не поскаржиться ніхто.

Дві різні відмови не плутайте: «не знаю, хто ви» → вхід; «знаю, але не можна» → пояснення. Відправити на вхід того, хто вже ввійшов, — коло без виходу.

## 3. Хто я? Перше завантаження

Після F5 пам'ять порожня. Сесія ціла — у cookie, якої JavaScript не бачить, — але застосунок про це ще не знає. Якщо вартовий спитає `user.value` одразу, людину з дійсною сесією викине на вхід на кожному оновленні.

Тому «не знаю ще» й «точно ніхто» — різні стани, і вартовий має **дочекатися** відповіді, причому рівно раз:

```js
const calls = [];
const api = { me: async () => (calls.push("me"), await sleep(10), { name: "Ann" }) };
const createAuth = () => {
  const user = ref();
  let checking;
  const ready = () =>
    (checking ??= api.me().then(
      (value) => (user.value = value),
      () => (user.value = null),
    ));
  return { user, ready };
};
const build = (wait) => {
  const auth = createAuth();
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/login", component: {} }, { path: "/a", component: {}, meta: { auth: true } }, { path: "/b", component: {}, meta: { auth: true } }] });
  router.beforeEach(async (to) => {
    if (wait) await auth.ready();
    if (to.meta.auth && !auth.user.value) return "/login";
  });
  return router;
};
for (const wait of [false, true]) {
  const router = build(wait);
  await router.push("/a");
  const first = router.currentRoute.value.path;
  await router.push("/b");
  console.log(wait ? "waits" : "hurries", first, router.currentRoute.value.path, calls.length);
}
```

```text
hurries /login /login 0
waits /a /b 1
```

`checking ??=` зберігає **проміс**, а не результат: якщо двоє спитають одночасно, запит усе одно один.

А де токен? Найкраще — ніде: сервер ставить cookie `HttpOnly; Secure; SameSite=Lax`, і жоден скрипт, зокрема й чужий, його не прочитає. Токен у `localStorage` зручний, але будь-яка вставлена стороння стрічка коду забере його. Докладніше — у [[Безпека JavaScript — зміст]].

## 4. Повернути туди, куди йшли

`/login?next=/account/orders` — чемно. І небезпечно: `next` може написати хто завгодно. Посилання `https://shop.example/login?next=https://evil.test` веде на **справжній** сайт, людина вводить пароль — і опиняється на чужому, який просить «увійти ще раз».

```js
const naive = (next) => (next?.startsWith("/") ? next : "/");
const safe = (next) => {
  try {
    const url = new URL(next ?? "/", location.origin);
    return url.origin === location.origin ? url.pathname + url.search + url.hash : "/";
  } catch {
    return "/";
  }
};
for (const next of ["/cart?a=1", "https://evil.test/x", "//evil.test", "/\\evil.test", "javascript:alert(1)", undefined]) {
  console.log(String(next).padEnd(22), naive(next).padEnd(14), safe(next));
}
```

```text
/cart?a=1              /cart?a=1      /cart?a=1
https://evil.test/x    /              /
//evil.test            //evil.test    /
/\evil.test            /\evil.test    /
javascript:alert(1)    /              /
undefined              /              /
```

Перевірка `startsWith("/")` пропускає `//evil.test` і `/\evil.test`: для браузера це адреси **іншого сайту**. Довіряйте розбирачеві адрес, а не рядкам.

`router.push(next)` сам на чужий сайт не заведе — він працює лише всередині; небезпечний `location.href = next`. Але на одне покладатися не варто: завтра хтось замінить одне на інше.

Другий захист — `router.resolve(next)`: чи існує такий маршрут узагалі й чи не веде він знову на вхід.

## 5. Сесія закінчилась посеред роботи

Вартовий перевірив на вході, а через дві години запит повертає 401. Це головний випадок, бо переходу немає і вартового не покличуть. Слухати треба **запити**:

```js
const user = ref({ name: "Ann" });
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/login", name: "login", component: { template: "login" } }, { path: "/form", component: { template: "form" }, meta: { auth: true } }] });
const moves = [];
router.afterEach((to) => moves.push(to.fullPath));
const server = async () => ({ status: 401 });
const request = async (path) => {
  const response = await server(path);
  if (response.status === 401 && user.value) {
    user.value = null;
    const from = router.currentRoute.value;
    if (from.meta.auth) await router.push({ name: "login", query: { next: from.fullPath } });
  }
  return response;
};
await router.push("/form?step=2");
await Promise.all([request("/a"), request("/b"), request("/c")]);
console.log(moves, user.value);
```

```text
["/form?step=2", "/login?next=/form?step=2"] null
```

Три запити впали разом, перехід — один: прапорець `user.value` скидається синхронно, до `await`.

Але уявіть людину, що заповнювала довгу форму. Викинути її на вхід — знищити роботу. Краще показати вікно входу **поверх** сторінки, а після входу повторити запит. Якщо ж переходити — збережіть чернетку.

Межа: 401 — «хто ви?», 403 — «вам не можна». На 403 входити знову марно.

## 6. Вихід

Вийти — це не лише `user = null`:

1. Сказати серверу: cookie має зникнути **там**.
2. Забути **всі** дані людини: сховища, кеш запитів, чернетки. Інакше наступний за цим комп'ютером побачить чужі замовлення.
3. Піти з закритої сторінки.
4. Повідомити інші вкладки: у них людина досі «всередині».

```js
const channel = () => new BroadcastChannel("auth");
const openTab = async (path) => {
  const user = ref({ name: "Ann" });
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: {} }, { path: "/account", component: {}, meta: { auth: true } }, { path: "/about", component: {} }] });
  await router.push(path);
  const bus = channel();
  const forget = () => {
    user.value = null;
    if (router.currentRoute.value.meta.auth) return router.replace("/");
  };
  bus.onmessage = ({ data }) => data === "signed-out" && forget();
  return { router, user, signOut: () => (bus.postMessage("signed-out"), forget()), close: () => bus.close() };
};
const tabs = [await openTab("/account"), await openTab("/account"), await openTab("/about")];
await tabs[0].signOut();
await sleep(20);
console.log(tabs.map(({ router, user }) => `${router.currentRoute.value.path} ${user.value}`));
tabs.forEach((tab) => tab.close());
```

```text
["/ null", "/ null", "/about null"]
```

Найнадійніший спосіб забути все — повне перезавантаження: `location.assign("/")`. Грубо, зате пам'ять справді порожня. Для банку це правильний вибір.

`replace`, а не `push`: «назад» не має повертати на закриту сторінку.

## 7. Права тонші за ролі

`role === "admin"` розсипається, щойно з'являються «менеджер, що бачить замовлення, але не повертає гроші». Питайте не **хто**, а **що можна**:

```js
const grants = { client: [], manager: ["orders.read"], admin: ["orders.read", "orders.refund", "users.read"] };
const user = ref({ role: "manager" });
const can = (permission) => !permission || Boolean(user.value && grants[user.value.role].includes(permission));
const router = createRouter({ history: createMemoryHistory(), routes: [
  { path: "/", component: {}, meta: { title: "Home" } },
  { path: "/orders", component: {}, meta: { title: "Orders", needs: "orders.read" } },
  { path: "/users", component: {}, meta: { title: "Users", needs: "users.read" } },
] });
router.beforeEach((to) => (to.matched.every((record) => can(record.meta.needs)) ? undefined : "/"));
const Menu = { setup: () => ({ items: computed(() => router.getRoutes().filter(({ meta }) => can(meta.needs)).map(({ meta }) => meta.title)) }), template: `{{ items.join(" | ") }}` };
await mount(Menu, {}, { plugins: [router] });
console.log(text());
user.value = { role: "admin" };
await settle();
console.log(text());
```

```text
Home | Orders
Home | Orders | Users
```

Меню й вартовий користуються **тим самим** правилом із таблиці. Якби меню мало свій список, рано чи пізно з'явився б пункт, що веде на відмову.

Чому `to.matched.every`, а не `to.meta.needs`? Злиття `meta` лишає **останнє** значення: дитина зі своїм `needs` затулить батькове. Перебираючи записи, вимагаємо всіх дозволів ланцюга.

А список дозволів приходить із сервера разом із користувачем: там його й перевіряють.

## Ключовий приклад: коло перенаправлень

Після випуску частина людей бачить білу сторінку. Вартовий:

```js
const session = { user: { blocked: true } };
const build = (guard) => {
  const router = createRouter({ history: createMemoryHistory(), routes: ["/", "/login", "/home", "/blocked"].map((path) => ({ path, name: path.slice(1) || "root", component: {}, meta: { public: path === "/login" || path === "/blocked" } })) });
  let steps = 0;
  router.beforeEach((to) => {
    if (++steps > 20) throw new Error("loop");
    return guard(to);
  });
  router.onError(() => {});
  return router.push("/home").then(() => `${router.currentRoute.value.path} in ${steps} steps`, (error) => error.message);
};
const guards = {
  broken: (to) => {
    if (to.path === "/login" && session.user) return "/home";
    if (!session.user || session.user.blocked) return to.path === "/login" ? undefined : "/login";
  },
  exception: (to) => {
    if (to.path === "/login" && session.user && !session.user.blocked) return "/home";
    if (!session.user || session.user.blocked) return to.path === "/login" ? undefined : "/login";
  },
  states: (to) => {
    const home = !session.user ? "/login" : session.user.blocked ? "/blocked" : undefined;
    if (home) return to.path === home ? undefined : home;
    return to.path === "/login" ? "/home" : undefined;
  },
};
for (const [name, guard] of Object.entries(guards)) console.log(name.padEnd(10), await build(guard));
```

```text
broken     loop
exception  /login in 2 steps
states     /blocked in 2 steps
```

**Спосіб 1 — як було.** Заблокований: `/home → /login` (бо заблокований) `→ /home` (бо ввійшов) `→ …`.

**Спосіб 2 — виняток.** Ще одна умова в першому рядку. Працює, але наступний стан знову розірве рівновагу.

**Спосіб 3 — спершу стан людини, тоді одна ціль.** Кожен стан має рівно **одне** місце, і якщо ми вже там — спиняємось. Коло неможливе за побудовою.

**Урок:** вартовий, що перенаправляє, мусить мати нерухому точку: адресу, на якій він мовчить. Пишіть його від станів людини, а не від адрес.

## Кілька способів зрозуміти

- **Швейцар і сейф.** Швейцар чемний, обійти його можна через вікно. Гроші — у сейфі на сервері.
- **Таблиця рішень.** Рядки — стани людини (невідомо, ніхто, клієнт, заблокований), стовпці — види сторінок. Кожна клітинка має відповідь; порожня — вада.
- **Автомат.** Стани й переходи між ними. Коло — два стани, що посилають один на одного.

## Передбачте

1. Вартовий `async`, забули `await auth.ready()`.

*Міркування:* `user` ще `undefined`, і людина з дійсною сесією йде на вхід — лише після F5, тож у розробці непомітно.

2. Права змінили на сервері, поки людина на сторінці.

*Міркування:* інтерфейс покаже старе, доки не оновить користувача; сервер відповість 403. Це нормально, якщо 403 оброблено.

3. `next` указує на `/login?next=…`.

*Міркування:* після входу — знову вхід, і `guest` перекине на головну. Не коло, але дивно: не записуйте `next`, якщо він веде на вхід.

4. Сторінку додано через `addRoute` лише для адміністратора.

*Міркування:* зручно, але захисту не більше: код однаково можна завантажити. Виграш — менший файл для решти.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Перевірка лише в браузері | дані доступні всім | сервер на кожен запит |
| `startsWith("/")` для `next` | `//evil.test` | `new URL` і порівняння `origin` |
| Не дочекатися сесії | викидає після F5 | один проміс `ready()` |
| `to.meta.needs` у вкладених | батькове затулено | `matched.every` |
| Вихід без очищення | чужі дані наступному | забути все, сповістити вкладки |

## Шпаргалка

- `meta` у таблиці, одна перевірка в `beforeEach`, за замовчуванням закрито.
- `undefined` — ще не знаю, `null` — ніхто.
- 401 → вхід, 403 → пояснення.
- `next` — чужий текст.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чому захищати лише маршрутом не можна?

**2.** Чим `user === undefined` відрізняється від `user === null`?

**3.** 401 чи 403: клієнт відкрив `/admin`?

### Рівень 2. Розуміння

**4.** Чому «закрито за замовчуванням» безпечніше?

**5.** Навіщо зберігати проміс перевірки, а не прапорець `checked`?

**6.** Чому після виходу краще `replace`?

### Рівень 3. Застосування

**7.** Перевірте тестом, що кожен маршрут поза списком публічних закрито.

```js
const routes = [
  { path: "/", component: {}, meta: { public: true } },
  { path: "/login", component: {}, meta: { public: true } },
  { path: "/account", component: {}, children: [{ path: "orders", component: {} }] },
  { path: "/promo", component: {}, meta: { public: true } },
];
const allowed = new Set(["/", "/login"]);
const router = createRouter({ history: createMemoryHistory(), routes });
const opened = router.getRoutes().filter(({ path }) => router.resolve(path).meta.public).map(({ path }) => path);
console.log("unexpectedly public:", opened.filter((path) => !allowed.has(path)));
```

**8.** П'ять запитів одночасно дістали 401; сесію можна поновити запитом `/refresh`. Поновіть раз і повторіть усі.

```js
let valid = false;
const log = [];
const server = async (path) => {
  log.push(path);
  await sleep(5);
  if (path === "/refresh") return (valid = true), { status: 200 };
  return valid ? { status: 200, body: path } : { status: 401 };
};
let refreshing;
const request = async (path) => {
  const response = await server(path);
  if (response.status !== 401) return response;
  refreshing ??= server("/refresh").finally(() => (refreshing = undefined));
  const renewed = await refreshing;
  return renewed.status === 200 ? server(path) : response;
};
const answers = await Promise.all(["/a", "/b", "/c", "/d", "/e"].map(request));
console.log(answers.map(({ body }) => body).join(), log.filter((path) => path === "/refresh").length, log.length);
```

**9.** Форму заповнювали годину, сесія закінчилась. Опишіть найкращу поведінку.

### Відповіді

1. Код і таблиця вже в браузері, а дані можна попросити повз застосунок.

2. «ще не питали» і «питали, ніхто». Перше — привід зачекати, друге — привід запросити увійти.

3. 403: ми знаємо, хто він. Повторний вхід нічого не змінить.

4. Забута позначка дає видиму незручність, а не тиху діру.

5. Під час перевірки прапорець ще `false`, і другий перехід надіслав би другий запит; проміс — спільний для всіх, хто чекає.

6. Закрита сторінка не лишиться попереднім записом, і «назад» не поверне на неї.

7. `unexpectedly public: ["/promo"]` — список дозволених живе в тесті: щоб відкрити сторінку, доведеться змінити два місця свідомо.

8. `/a,/b,/c,/d,/e 1 11` — повтор рівно один: якщо й після поновлення 401, віддаємо його нагору, а не крутимося.

9. Запит дістав 401 → вікно входу поверх форми, стан цілий → після входу запит повторюється сам → людина бачить «збережено». Паралельно чернетка в сховищі браузера на випадок, якщо вкладку закриють.
