# NestJS: middleware

**Middleware** — функція, яка отримує запит **до** того, як Nest вибере обробник маршруту. Вона бачить сирі об'єкти `req` і `res` платформи і функцію `next()`, що передає керування далі. Це найнижчий рівень конвеєра запиту в Nest: тут живуть логування запитів, CORS, `helmet`, парсинг cookies, сесії, id запиту, `AsyncLocalStorage`. Усе, що вище (guards, interceptors, pipes, filters), знає про контролер і обробник; middleware — ні. Розуміння цієї межі — головне в темі.

Пов'язані нотатки: [NestJS — зміст](NestJS%20—%20зміст.md), [controllers.md](controllers.md), [guards.md](guards.md), [interceptors.md](interceptors.md), [exception-filters.md](exception-filters.md), [request-lifecycle.md](request-lifecycle.md), [injection-scopes-and-module-ref.md](injection-scopes-and-module-ref.md).

Під прикладами стоїть блок результатів: `▶` — вивід у консоль, `GET /path` і `→ 200 …` — запит і відповідь (з окремими заголовками, якщо вони важливі), `💥` — виняток, `✗ рядок N, TSxxxx` — помилка компіляції TypeScript.

---

## 1. Що вміє middleware

Сигнатура та сама, що в Express: `(req, res, next)`. Middleware може:

- виконати будь-який код (логування, вимір часу);
- змінити `req` і `res` (додати `req.user`, заголовок відповіді);
- завершити цикл, відправивши відповідь самостійно;
- передати керування наступному — викликати `next()`. Якщо не викликати і не відповісти — запит «зависне».

### Клас-middleware

Клас з декоратором `@Injectable()` і методом `use()`, що реалізує інтерфейс `NestMiddleware`:

```ts
import { Controller, Get, Injectable, MiddlewareConsumer, Module, NestMiddleware, NestModule } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

@Injectable()
class LoggerMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction) {
    console.log(`--> ${req.method} ${req.originalUrl}`);
    next();
  }
}

@Controller("cats")
class CatsController {
  @Get()
  findAll() {
    console.log("handler");
    return ["Tom"];
  }
}

@Module({ controllers: [CatsController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(LoggerMiddleware).forRoutes("cats");
  }
}
```

```text
GET /cats
▶ --> GET /cats
▶ handler
→ 200 ["Tom"]
```

Middleware **не** реєструють у `@Module()`. Модуль реалізує `NestModule` і в методі `configure(consumer)` прив'язує middleware до маршрутів. `configure` може бути `async`.

### Функціональне middleware

Якщо залежностей немає, досить звичайної функції — це рекомендований варіант для простих випадків:

```ts
import { Controller, Get, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

function requestId(req: Request, res: Response, next: NextFunction) {
  const id = req.get("x-request-id") ?? "generated-id";
  res.setHeader("x-request-id", id);
  next();
}

@Controller()
class AppController {
  @Get()
  get() {
    return "ok";
  }
}

@Module({ controllers: [AppController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(requestId).forRoutes("{*path}");
  }
}
```

```text
GET /
→ 200 ok
  x-request-id: generated-id
GET /
X-Request-Id: abc
→ 200 ok
  x-request-id: abc
```

## 2. Впровадження залежностей

Клас-middleware — повноцінний учасник DI: він отримує провайдери, видимі **модулю, у якому його прив'язано**. Створюється один раз (одинак), як і провайдери:

```ts
import { Controller, Get, Injectable, MiddlewareConsumer, Module, NestMiddleware, NestModule, Req } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

@Injectable()
class ApiKeys {
  private readonly keys = new Map([["k-123", "mobile-app"]]);
  clientFor(key: string | undefined) {
    return key ? this.keys.get(key) : undefined;
  }
}

let instances = 0;

@Injectable()
class ClientMiddleware implements NestMiddleware {
  constructor(private readonly apiKeys: ApiKeys) {
    instances++;
  }
  use(req: Request & { client?: string }, res: Response, next: NextFunction) {
    req.client = this.apiKeys.clientFor(req.get("x-api-key")) ?? "anonymous";
    next();
  }
}

@Controller()
class AppController {
  @Get("who")
  who(@Req() req: Request & { client?: string }) {
    return { client: req.client, middlewareInstances: instances };
  }
}

@Module({ controllers: [AppController], providers: [ApiKeys] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(ClientMiddleware).forRoutes("{*path}");
  }
}
```

```text
GET /who
X-Api-Key: k-123
→ 200 {"client":"mobile-app","middlewareInstances":1}
GET /who
→ 200 {"client":"anonymous","middlewareInstances":1}
```

Додавати поля до `req` — стандартний спосіб передати дані від middleware до обробника. У TypeScript для цього розширюють тип (`Request & { client?: string }`) або доповнюють інтерфейс Express через `declare module "express-serve-static-core"`.

## 3. `forRoutes`: до яких маршрутів

`forRoutes()` приймає:

| Аргумент | Приклад | Що означає |
|---|---|---|
| рядок | `"cats"` | шлях і (в Express і `NodeAdapter`) його підшляхи |
| рядок з wildcard | `"cats/*splat"`, `"cats{/*splat}"` | лише підшляхи / шлях з підшляхами на будь-якому адаптері |
| `"*path"` | | усі шляхи, **крім кореня** `/` (wildcard вимагає хоча б один сегмент) |
| `"{*path}"` | | усі шляхи, включно з `/` |
| `RouteInfo` | `{ path: "cats", method: RequestMethod.POST }` | конкретний метод |
| клас контролера | `CatsController` | усі маршрути контролера (з урахуванням префіксів) |

```ts
import { Controller, Get, MiddlewareConsumer, Module, NestModule, Param, Post, RequestMethod } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

function tag(name: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    res.append("x-mw", name);
    next();
  };
}

@Controller("cats")
class CatsController {
  @Get()
  list() {
    return "list";
  }
  @Get(":id")
  one(@Param("id") id: string) {
    return `cat ${id}`;
  }
  @Post()
  create() {
    return "created";
  }
}

@Controller("dogs")
class DogsController {
  @Get()
  list() {
    return "dogs";
  }
}

@Module({ controllers: [CatsController, DogsController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(tag("string")).forRoutes("cats");
    consumer.apply(tag("post-only")).forRoutes({ path: "cats", method: RequestMethod.POST });
    consumer.apply(tag("controller")).forRoutes(DogsController);
    consumer.apply(tag("subpaths")).forRoutes("cats/*splat");
  }
}
```

```text
GET /cats
→ 200 list
  x-mw: string
GET /cats/7
→ 200 cat 7
  x-mw: string, subpaths
POST /cats
→ 201 created
  x-mw: string, post-only
GET /dogs
→ 200 dogs
  x-mw: controller
```

Важлива відмінність адаптерів: у Fastify рядок `"cats"` збігається **лише** з `/cats`, без підшляхів. Щоб поведінка була однаковою на всіх адаптерах, пишіть `"cats{/*splat}"` (шлях і всі підшляхи).

### Синтаксис шляхів (path-to-regexp 8)

- `*name` — іменований wildcard, обов'язково з ім'ям: `"*path"`, `"files/*splat"`;
- `{…}` — необов'язкова частина: `"cats{/*splat}"` збігається з `/cats` і `/cats/a/b`, а `"{*path}"` — з будь-яким шляхом, зокрема `/`;
- `:id` — параметр;
- старий запис `"*"` Nest досі приймає для сумісності і трактує як «усі шляхи», але в новому коді пишіть іменовані wildcard.

## 4. `exclude`: виключити маршрути

```ts
import { Controller, Get, MiddlewareConsumer, Module, NestModule, RequestMethod } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

function auth(req: Request, res: Response, next: NextFunction) {
  res.setHeader("x-auth-checked", "yes");
  next();
}

@Controller()
class AppController {
  @Get("health")
  health() {
    return "up";
  }
  @Get("health/ready")
  ready() {
    return "ready";
  }
  @Get("orders")
  orders() {
    return "orders";
  }
}

@Module({ controllers: [AppController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(auth).exclude("health", { path: "health/*splat", method: RequestMethod.GET }).forRoutes("{*path}");
  }
}
```

```text
GET /health
→ 200 up
GET /health/ready
→ 200 ready
GET /orders
→ 200 orders
  x-auth-checked: yes
```

`"health/*splat"` не збігається з самим `/health`, тому `"health"` виключено окремо.

Ще один нюанс шляхів: Nest монтує middleware через `app.use(path, fn)`, тому, як і в Express, `req.path` і `req.url` усередині нього рахуються **від точки монтування** (для `"{*path}"` це часто просто `/`). Повний шлях запиту — у `req.originalUrl`. Шляхи в `exclude()` пишуть **без** глобального префікса.

## 5. Кілька middleware і порядок

`apply(a, b, c)` виконує middleware в переданому порядку. Окремі виклики `apply()` у `configure` виконуються в порядку виклику. Глобальне middleware з `app.use()` виконується **раніше** за все, прив'язане через `consumer`:

```ts
import { Controller, Get, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NextFunction, Request, Response } from "express";

const step = (name: string) => (req: Request, res: Response, next: NextFunction) => {
  console.log(name);
  next();
};

@Controller()
class AppController {
  @Get()
  get() {
    console.log("handler");
    return "ok";
  }
}

@Module({ controllers: [AppController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(step("module: first"), step("module: second")).forRoutes("{*path}");
    consumer.apply(step("module: third")).forRoutes("{*path}");
  }
}

const app = await NestFactory.create(AppModule);
app.use(step("global app.use"));
await app.listen(3000);
```

```text
GET /
▶ global app.use
▶ module: first
▶ module: second
▶ module: third
▶ handler
→ 200 ok
```

### Між модулями

Кожен модуль може мати свій `configure`. Middleware реєструються в порядку обходу модулів, починаючи з кореневого: middleware `AppModule` виконується раніше за middleware модуля, який він імпортує (задача нижче це показує). Це протилежно порядку хуків ініціалізації, тому покладатися на порядок між модулями не варто: якщо він важливий — тримайте пов'язані middleware в одному `apply()`.

## 6. Глобальне middleware: `app.use()` чи `forRoutes("{*path}")`

| | `app.use(fn)` у `main.ts` | `consumer.apply(X).forRoutes("{*path}")` |
|---|---|---|
| DI | немає (лише функції або готові екземпляри) | так, клас з залежностями |
| Хто обробляє помилки | шар винятків Nest (глобальні фільтри) | шар винятків Nest (глобальні фільтри) |
| Коли виконується | до всіх middleware Nest | у порядку модулів |
| Застосування | сторонні пакети: `helmet()`, `compression()`, `cookieParser()` | власне middleware з DI |

Сторонні Express-middleware підключаються будь-яким способом, адже це просто функції:

```ts
import helmet from "helmet";
import cookieParser from "cookie-parser";

const app = await NestFactory.create(AppModule);
app.use(helmet());
app.use(cookieParser());
```

## 7. Завершити запит у middleware

Middleware може відповісти самостійно й не кликати `next()` — обробник тоді не виконується. Але якщо працювати з `res` напряму, ви прив'язуєтеся до API платформи. Переносимий спосіб відхилити запит — **кинути виняток**:

```ts
import { Controller, Get, Injectable, MiddlewareConsumer, Module, NestMiddleware, NestModule, UnauthorizedException } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

@Injectable()
class AuthMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction) {
    if (!req.headers.authorization) throw new UnauthorizedException("missing token");
    next();
  }
}

function maintenance(req: Request, res: Response, next: NextFunction) {
  if (req.query.maintenance === "1") {
    res.status(503).json({ message: "maintenance" });
    return;
  }
  next();
}

@Controller()
class AppController {
  @Get("orders")
  orders() {
    return ["order-1"];
  }
}

@Module({ controllers: [AppController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(maintenance, AuthMiddleware).forRoutes("{*path}");
  }
}
```

```text
GET /orders
→ 401 {"message":"missing token","error":"Unauthorized","statusCode":401}
GET /orders
Authorization: Bearer t
→ 200 ["order-1"]
GET /orders?maintenance=1
→ 503 {"message":"maintenance"}
```

### Асинхронне middleware і помилки

Якщо `use()` асинхронний, Nest дочікується Promise і передає відхилення в шар винятків. Також можна викликати `next(error)`:

```ts
import { Controller, ForbiddenException, Get, Injectable, MiddlewareConsumer, Module, NestMiddleware, NestModule } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

@Injectable()
class TenantMiddleware implements NestMiddleware {
  async use(req: Request & { tenant?: string }, res: Response, next: NextFunction) {
    await new Promise((resolve) => setTimeout(resolve, 5));
    const tenant = req.get("x-tenant");
    if (tenant === "blocked") throw new ForbiddenException("tenant is blocked");
    if (!tenant) return next(new ForbiddenException("tenant header required"));
    req.tenant = tenant;
    next();
  }
}

@Controller()
class AppController {
  @Get()
  get() {
    return "ok";
  }
}

@Module({ controllers: [AppController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(TenantMiddleware).forRoutes("{*path}");
  }
}
```

```text
GET /
X-Tenant: acme
→ 200 ok
GET /
X-Tenant: blocked
→ 403 {"message":"tenant is blocked","error":"Forbidden","statusCode":403}
GET /
→ 403 {"message":"tenant header required","error":"Forbidden","statusCode":403}
```

Нюанс: middleware виконується **до** вибору обробника, тому винятки з нього ловлять лише **глобальні** фільтри винятків (`app.useGlobalFilters()` або `APP_FILTER`), а фільтри на контролері чи методі — ні ([exception-filters.md](exception-filters.md)).

## 8. Middleware і неіснуючі маршрути

Middleware прив'язується до шляхів, а не до обробників, тому `forRoutes("{*path}")` спрацьовує і для запитів, яким не відповідає жоден маршрут (а `forRoutes(SomeController)` — лише для маршрутів контролера):

```ts
import { Controller, Get, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

function trace(req: Request, res: Response, next: NextFunction) {
  console.log("middleware saw", req.originalUrl);
  next();
}

@Controller()
class AppController {
  @Get("exists")
  get() {
    return "ok";
  }
}

@Module({ controllers: [AppController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(trace).forRoutes("{*path}");
  }
}
```

```text
GET /exists
▶ middleware saw /exists
→ 200 ok
GET /missing
▶ middleware saw /missing
→ 404 {"message":"Cannot GET /missing","error":"Not Found","statusCode":404}
```

## 9. Middleware чи guard, interceptor, pipe?

Middleware не знає, **який** обробник буде викликано: немає доступу до метаданих (`@Roles("admin")`), до класу контролера, до результату обробника. Тому:

| Задача | Інструмент |
|---|---|
| логування сирих запитів, id запиту, `AsyncLocalStorage`, CORS, `helmet`, cookies, сесії | middleware |
| «чи можна цьому користувачу викликати цей обробник» (ролі, права) | guard ([guards.md](guards.md)) |
| перетворити відповідь, виміряти час обробника, кеш | interceptor ([interceptors.md](interceptors.md)) |
| перевірити й перетворити параметри | pipe ([pipes-and-validation.md](pipes-and-validation.md)) |

Повний порядок: middleware → guards → interceptors (до) → pipes → обробник → interceptors (після) → filters (при помилці). Детально — у [request-lifecycle.md](request-lifecycle.md).

## 10. Адаптери: Express, Node, Fastify

- **Express** (за замовчуванням) і **NodeAdapter** (`@nestjs/platform-node`, рекомендований з v12.3) мають однакову сигнатуру middleware і Express-хелпери на `req`/`res` (`res.status()`, `res.json()`, `req.get()`). Більшість Express-пакетів працюють з обома. У `NodeAdapter` шляхи чутливі до регістру.
- **Fastify** передає в middleware **сирі** об'єкти Node (`IncomingMessage`, `ServerResponse`): `res.status()` немає (виклик дасть 500), `req.body` і `req.params` — `undefined` (тіло ще не розібране). Перевірки, що потребують тіла, переносять у guard. Рядок у `forRoutes` збігається без підшляхів.

Висновок для переносимого коду: у middleware **кидайте винятки** замість ручних відповідей і не покладайтеся на `req.body`.

---

## Кілька способів зрозуміти

Ключовий приклад — `ClientMiddleware`, що визначає клієнта за `x-api-key` і кладе його в `req.client`.

**1. Як конвеєр.** Запит проходить трубою з секцій; кожна секція може його змінити, затримати або відкинути. `next()` — «передати далі по трубі». Middleware — перші секції труби, вони стоять ще до розвилки на маршрути.

**2. Як Express усередині Nest.** Під капотом Nest реєструє ваше middleware в Express через `app.use(path, fn)`. Тому і поведінка шляхів, і сигнатура, і робота зі сторонніми пакетами — як в Express. Nest додає лише DI для класів, зручне прив'язування в модулях і обробку винятків.

**3. Через те, чого middleware не бачить.** Обробник ще не вибраний: невідомі контролер, метод, декоратори, параметри маршруту (у Fastify — навіть тіло). Тому все, що залежить від «що саме викликається», — не для middleware.

**4. Як місце для «контексту запиту».** Middleware — найраніша точка, де можна створити контекст: id запиту, `AsyncLocalStorage.run()`, визначення клієнта. Решта конвеєра вже бачить цей контекст.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| Забули `next()` | запит зависає до таймауту клієнта | завжди `next()`, відповідь або виняток |
| `next()` після відправки відповіді | помилка «headers already sent» | `return` після відповіді |
| Перевірка ролей у middleware | немає доступу до `@Roles()` обробника | guard |
| Клас-middleware в `app.use()` | DI не працює | `consumer.apply(X).forRoutes("{*path}")` |
| `forRoutes("cats")` і очікування підшляхів у Fastify | middleware не спрацьовує на `/cats/1` | `"cats{/*splat}"` |
| `forRoutes("*path")` для «усіх маршрутів» | корінь `/` не покривається | `"{*path}"` |
| `req.path` у middleware | шлях від точки монтування, часто `/` | `req.originalUrl` |
| `req.body` у Fastify-middleware | `undefined` | перевірку тіла — в guard або pipe |
| `@UseFilters` для винятків з middleware | фільтр не спрацьовує | глобальний фільтр |
| `exclude("api/health")` з глобальним префіксом `api` | виключення не працює | `exclude("health")` |
| `res.status().json()` для відмови | прив'язка до Express | `throw new UnauthorizedException()` |

## Шпаргалка

```ts
@Injectable()
export class LoggerMiddleware implements NestMiddleware {
  constructor(private readonly dep: Dep) {}
  async use(req: Request, res: Response, next: NextFunction) {
    next();
  }
}

export function requestId(req: Request, res: Response, next: NextFunction) {
  next();
}

@Module({})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(requestId, LoggerMiddleware)
      .exclude("health", { path: "metrics", method: RequestMethod.GET })
      .forRoutes("{*path}");
    consumer.apply(AuthMiddleware).forRoutes(OrdersController, { path: "admin{/*splat}", method: RequestMethod.ALL });
  }
}

app.use(helmet());
```

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що надрукує програма?

```ts
import { Controller, Get, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

function a(req: Request, res: Response, next: NextFunction) {
  console.log("a before");
  next();
  console.log("a after");
}

@Controller()
class AppController {
  @Get()
  get() {
    console.log("handler");
    return "ok";
  }
}

@Module({ controllers: [AppController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(a).forRoutes("{*path}");
  }
}
```

```http
GET /
```

**2.** Що надрукує програма? Middleware додає поле до `req`.

```ts
import { Controller, Get, MiddlewareConsumer, Module, NestModule, Req } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

type WithStart = Request & { startedAt?: string };

function stamp(req: WithStart, res: Response, next: NextFunction) {
  req.startedAt = "2026-12-05T10:00:00Z";
  next();
}

@Controller()
class AppController {
  @Get("a")
  a(@Req() req: WithStart) {
    return { startedAt: req.startedAt };
  }
  @Get("b")
  b(@Req() req: WithStart) {
    return { startedAt: req.startedAt ?? null };
  }
}

@Module({ controllers: [AppController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(stamp).forRoutes("a");
  }
}
```

```http
GET /a
GET /b
```

**3.** Що надрукує програма? Скільки разів створюється клас-middleware?

```ts
import { Controller, Get, Injectable, MiddlewareConsumer, Module, NestMiddleware, NestModule } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

let created = 0;
let calls = 0;

@Injectable()
class CountMiddleware implements NestMiddleware {
  constructor() {
    created++;
  }
  use(req: Request, res: Response, next: NextFunction) {
    calls++;
    next();
  }
}

@Controller()
class AppController {
  @Get()
  get() {
    return { created, calls };
  }
}

@Module({ controllers: [AppController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(CountMiddleware).forRoutes("{*path}");
  }
}
```

```http
GET /
GET /
GET /
```

**4.** Що станеться? Клас-middleware залежить від провайдера, якого модуль не бачить.

```ts
import { Controller, Get, Injectable, MiddlewareConsumer, Module, NestMiddleware, NestModule } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

@Injectable()
class Metrics {
  hit() {}
}

@Injectable()
class MetricsMiddleware implements NestMiddleware {
  constructor(private readonly metrics: Metrics) {}
  use(req: Request, res: Response, next: NextFunction) {
    this.metrics.hit();
    next();
  }
}

@Controller()
class AppController {
  @Get()
  get() {
    return "ok";
  }
}

@Module({ controllers: [AppController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(MetricsMiddleware).forRoutes("{*path}");
  }
}
```

**5.** Що надрукує програма? Middleware відповідає саме і не кличе `next()`.

```ts
import { Controller, Get, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

function shortCircuit(req: Request, res: Response, next: NextFunction) {
  if (req.query.cached) {
    res.json({ from: "middleware" });
    return;
  }
  next();
}

@Controller()
class AppController {
  @Get("data")
  get() {
    console.log("handler called");
    return { from: "handler" };
  }
}

@Module({ controllers: [AppController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(shortCircuit).forRoutes("data");
  }
}
```

```http
GET /data?cached=1
GET /data
```

**6.** Що надрукує програма? Порядок у `apply()` і між викликами `apply()`.

```ts
import { Controller, Get, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

const mw = (name: string) => (req: Request, res: Response, next: NextFunction) => {
  res.append("x-order", name);
  next();
};

@Controller()
class AppController {
  @Get()
  get() {
    return "ok";
  }
}

@Module({ controllers: [AppController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(mw("3")).forRoutes("{*path}");
    consumer.apply(mw("1"), mw("2")).forRoutes("{*path}");
  }
}
```

```http
GET / #h=x-order
```

**7.** Що надрукує програма? Middleware з імпортованого модуля і кореневого.

```ts
import { Controller, Get, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

const mw = (name: string) => (req: Request, res: Response, next: NextFunction) => {
  res.append("x-order", name);
  next();
};

@Controller("users")
class UsersController {
  @Get()
  get() {
    return "users";
  }
}

@Module({ controllers: [UsersController] })
class UsersModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(mw("users-module")).forRoutes("{*path}");
  }
}

@Module({ imports: [UsersModule] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(mw("app-module")).forRoutes("{*path}");
  }
}
```

```http
GET /users #h=x-order
```

**8.** Що надрукує програма? Middleware модуля застосовується і до маршрутів інших модулів.

```ts
import { Controller, Get, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

function mark(req: Request, res: Response, next: NextFunction) {
  res.setHeader("x-from-users-module", "1");
  next();
}

@Controller("users")
class UsersController {
  @Get()
  get() {
    return "users";
  }
}
@Module({ controllers: [UsersController] })
class UsersModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(mark).forRoutes("{*path}");
  }
}

@Controller("orders")
class OrdersController {
  @Get()
  get() {
    return "orders";
  }
}
@Module({ controllers: [OrdersController] })
class OrdersModule {}

@Module({ imports: [UsersModule, OrdersModule] })
class AppModule {}
```

```http
GET /users #h=x-from-users-module
GET /orders #h=x-from-users-module
```

**9.** Чим функціональне middleware відрізняється від класового і коли яке обирати?

### Рівень 2. Маршрути

**10.** Що надрукує програма? Рядковий шлях і підшляхи в Express.

```ts
import { Controller, Get, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

function hit(req: Request, res: Response, next: NextFunction) {
  res.setHeader("x-hit", "1");
  next();
}

@Controller("cats")
class CatsController {
  @Get()
  all() {
    return "all";
  }
  @Get("breeds/:name")
  breed() {
    return "breed";
  }
}

@Controller("catsitters")
class SittersController {
  @Get()
  all() {
    return "sitters";
  }
}

@Module({ controllers: [CatsController, SittersController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(hit).forRoutes("cats");
  }
}
```

```http
GET /cats #h=x-hit
GET /cats/breeds/persian #h=x-hit
GET /catsitters #h=x-hit
```

**11.** Що надрукує програма? Wildcard без необов'язкових дужок.

```ts
import { Controller, Get, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

function hit(req: Request, res: Response, next: NextFunction) {
  res.setHeader("x-hit", "1");
  next();
}

@Controller("files")
class FilesController {
  @Get()
  root() {
    return "root";
  }
  @Get("*path")
  nested() {
    return "nested";
  }
}

@Module({ controllers: [FilesController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(hit).forRoutes("files/*splat");
  }
}
```

```http
GET /files #h=x-hit
GET /files/a/b.txt #h=x-hit
```

**12.** Що надрукує програма? `"*path"` і `"{*path}"` для кореня.

```ts
import { Controller, Get, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

const mw = (name: string) => (req: Request, res: Response, next: NextFunction) => {
  res.append("x-mw", name);
  next();
};

@Controller()
class AppController {
  @Get()
  root() {
    return "root";
  }
  @Get("items")
  items() {
    return "items";
  }
}

@Module({ controllers: [AppController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(mw("star-path")).forRoutes("*path");
    consumer.apply(mw("optional-star-path")).forRoutes("{*path}");
  }
}
```

```http
GET / #h=x-mw
GET /items #h=x-mw
```

**13.** Що надрукує програма? `RouteInfo` з методом.

```ts
import { Controller, Delete, Get, MiddlewareConsumer, Module, NestModule, RequestMethod } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

function audit(req: Request, res: Response, next: NextFunction) {
  console.log("audit", req.method, req.path);
  next();
}

@Controller("posts")
class PostsController {
  @Get(":id")
  get() {
    return "post";
  }
  @Delete(":id")
  remove() {
    return "deleted";
  }
}

@Module({ controllers: [PostsController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(audit).forRoutes({ path: "posts/:id", method: RequestMethod.DELETE });
  }
}
```

```http
GET /posts/1
DELETE /posts/1
```

**14.** Що надрукує програма? `forRoutes(Controller)` з глобальним префіксом і версією шляху в контролері.

```ts
import { Controller, Get, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NextFunction, Request, Response } from "express";

function hit(req: Request, res: Response, next: NextFunction) {
  res.setHeader("x-hit", "1");
  next();
}

@Controller("reports")
class ReportsController {
  @Get()
  list() {
    return "reports";
  }
}

@Controller("other")
class OtherController {
  @Get()
  list() {
    return "other";
  }
}

@Module({ controllers: [ReportsController, OtherController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(hit).forRoutes(ReportsController);
  }
}

const app = await NestFactory.create(AppModule);
app.setGlobalPrefix("api");
await app.listen(3000);
```

```http
GET /api/reports #h=x-hit
GET /api/other #h=x-hit
```

**15.** Що надрукує програма? `exclude` з глобальним префіксом.

```ts
import { Controller, Get, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NextFunction, Request, Response } from "express";

function hit(req: Request, res: Response, next: NextFunction) {
  res.setHeader("x-hit", "1");
  next();
}

@Controller()
class AppController {
  @Get("status")
  status() {
    return "status";
  }
  @Get("items")
  items() {
    return "items";
  }
}

@Module({ controllers: [AppController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(hit).exclude("status").forRoutes("{*path}");
  }
}

const app = await NestFactory.create(AppModule);
app.setGlobalPrefix("v1");
await app.listen(3000);
```

```http
GET /v1/status #h=x-hit
GET /v1/items #h=x-hit
```

**16.** Що надрукує програма? `exclude` з префіксом у шляху (помилка).

```ts
import { Controller, Get, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NextFunction, Request, Response } from "express";

function hit(req: Request, res: Response, next: NextFunction) {
  res.setHeader("x-hit", "1");
  next();
}

@Controller()
class AppController {
  @Get("status")
  status() {
    return "status";
  }
}

@Module({ controllers: [AppController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(hit).exclude("v1/status").forRoutes("{*path}");
  }
}

const app = await NestFactory.create(AppModule);
app.setGlobalPrefix("v1");
await app.listen(3000);
```

```http
GET /v1/status #h=x-hit
```

**17.** Що надрукує програма? `forRoutes(Controller)` і неіснуючий шлях з префіксом контролера.

```ts
import { Controller, Get, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

function hit(req: Request, res: Response, next: NextFunction) {
  res.setHeader("x-hit", "1");
  next();
}

@Controller("cats")
class CatsController {
  @Get()
  list() {
    return "cats";
  }
}

@Module({ controllers: [CatsController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(hit).forRoutes(CatsController);
  }
}
```

```http
GET /cats #h=x-hit
GET /cats/unknown #h=x-hit
```

**18.** Що надрукує програма? `req.path`, `req.url` і `req.originalUrl` у middleware.

```ts
import { Controller, Get, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

function show(req: Request, res: Response, next: NextFunction) {
  console.log({ path: req.path, url: req.url, originalUrl: req.originalUrl });
  next();
}

@Controller("shop")
class ShopController {
  @Get("items")
  items() {
    return "items";
  }
}

@Module({ controllers: [ShopController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(show).forRoutes("shop{/*rest}");
  }
}
```

```http
GET /shop/items?page=2
```

**19.** Що надрукує програма? Middleware для неіснуючого маршруту з винятком.

```ts
import { Controller, Get, MiddlewareConsumer, Module, NestModule, UnauthorizedException } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

function auth(req: Request, res: Response, next: NextFunction) {
  if (!req.headers.authorization) throw new UnauthorizedException();
  next();
}

@Controller()
class AppController {
  @Get("me")
  me() {
    return "me";
  }
}

@Module({ controllers: [AppController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(auth).forRoutes("{*path}");
  }
}
```

```http
GET /nope
GET /nope
Authorization: x
```

**20.** Що надрукує програма? `req.params` у middleware, прив'язаному до шляху з параметром.

```ts
import { Controller, Get, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

function show(req: Request, res: Response, next: NextFunction) {
  console.log("params in middleware:", req.params);
  next();
}

@Controller("users")
class UsersController {
  @Get(":id")
  get() {
    return "user";
  }
}

@Module({ controllers: [UsersController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(show).forRoutes("users/:id");
  }
}
```

```http
GET /users/42
```

**21.** Напишіть функціональне middleware `poweredBy`, яке додає заголовок `x-powered-by-team: platform` до всіх відповідей, крім маршрутів `GET /health`. Контролер має `GET /health` → `"up"` і `GET /data` → `"data"`.

### Рівень 3. Помилки і контекст

**22.** Що надрукує програма? Виняток у middleware і фільтр на контролері.

```ts
import { ArgumentsHost, Catch, Controller, ExceptionFilter, ForbiddenException, Get, MiddlewareConsumer, Module, NestModule, UseFilters } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

@Catch()
class ControllerFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    host.switchToHttp().getResponse<Response>().status(418).json({ caughtBy: "controller filter" });
  }
}

function deny(req: Request, res: Response, next: NextFunction) {
  if (req.query.deny) throw new ForbiddenException("denied in middleware");
  next();
}

@Controller()
@UseFilters(ControllerFilter)
class AppController {
  @Get()
  get() {
    throw new ForbiddenException("denied in handler");
  }
}

@Module({ controllers: [AppController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(deny).forRoutes("{*path}");
  }
}
```

```http
GET /?deny=1
GET /
```

**23.** Що надрукує програма? Те саме, але фільтр глобальний.

```ts
import { ArgumentsHost, Catch, Controller, ExceptionFilter, ForbiddenException, Get, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import type { NextFunction, Request, Response } from "express";

@Catch()
class GlobalFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    host.switchToHttp().getResponse<Response>().status(418).json({ caughtBy: "global filter", message: (exception as Error).message });
  }
}

function deny(req: Request, res: Response, next: NextFunction) {
  throw new ForbiddenException("denied in middleware");
}

@Controller()
class AppController {
  @Get()
  get() {
    return "ok";
  }
}

@Module({ controllers: [AppController], providers: [{ provide: APP_FILTER, useClass: GlobalFilter }] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(deny).forRoutes("{*path}");
  }
}
```

```http
GET /
```

**24.** Що надрукує програма? Звичайна `Error` у middleware.

```ts
import { Controller, Get, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

function broken(req: Request, res: Response, next: NextFunction) {
  throw new Error("database password leaked in message");
}

@Controller()
class AppController {
  @Get()
  get() {
    return "ok";
  }
}

@Module({ controllers: [AppController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(broken).forRoutes("{*path}");
  }
}
```

```http
GET /
```

**25.** Що надрукує програма? `next(error)` з `HttpException`.

```ts
import { BadRequestException, Controller, Get, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

function requireLocale(req: Request, res: Response, next: NextFunction) {
  if (!req.query.locale) return next(new BadRequestException("locale query param is required"));
  next();
}

@Controller()
class AppController {
  @Get()
  get() {
    return "ok";
  }
}

@Module({ controllers: [AppController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(requireLocale).forRoutes("{*path}");
  }
}
```

```http
GET /
GET /?locale=uk
```

**26.** Що надрукує програма? Асинхронне middleware з відхиленим Promise.

```ts
import { Controller, Get, Injectable, MiddlewareConsumer, Module, NestMiddleware, NestModule, ServiceUnavailableException } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

@Injectable()
class FeatureFlagMiddleware implements NestMiddleware {
  async use(req: Request, res: Response, next: NextFunction) {
    const enabled = await Promise.resolve(req.query.flag === "on");
    if (!enabled) throw new ServiceUnavailableException("feature disabled");
    next();
  }
}

@Controller()
class AppController {
  @Get("beta")
  beta() {
    return "beta feature";
  }
}

@Module({ controllers: [AppController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(FeatureFlagMiddleware).forRoutes("beta");
  }
}
```

```http
GET /beta
GET /beta?flag=on
```

**27.** Що надрукує програма? Виняток у глобальному `app.use()`.

```ts
import { Controller, Get, Module, UnauthorizedException } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NextFunction, Request, Response } from "express";

@Controller()
class AppController {
  @Get()
  get() {
    return "ok";
  }
}

@Module({ controllers: [AppController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.use((req: Request, res: Response, next: NextFunction) => {
  next(new UnauthorizedException());
});
await app.listen(3000);
```

```http
GET /
```

**28.** Що надрукує програма? `AsyncLocalStorage` у middleware і сервіс-одинак.

```ts
import { AsyncLocalStorage } from "node:async_hooks";
import { Controller, Get, Injectable, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

const context = new AsyncLocalStorage<{ correlationId: string }>();

@Injectable()
class OrdersService {
  async list() {
    await new Promise((resolve) => setTimeout(resolve, 5));
    return { correlationId: context.getStore()?.correlationId, orders: [] };
  }
}

@Controller("orders")
class OrdersController {
  constructor(private readonly orders: OrdersService) {}
  @Get()
  list() {
    return this.orders.list();
  }
}

@Module({ controllers: [OrdersController], providers: [OrdersService] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply((req: Request, res: Response, next: NextFunction) => context.run({ correlationId: req.get("x-correlation-id") ?? "none" }, next))
      .forRoutes("{*path}");
  }
}
```

```http
GET /orders
X-Correlation-Id: c-77
GET /orders
```

**29.** Що надрукує програма? Middleware вимірює повний час через `res.on("finish")`.

```ts
import { Controller, Get, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

function timing(req: Request, res: Response, next: NextFunction) {
  const start = Date.now();
  res.on("finish", () => {
    const ms = Date.now() - start;
    console.log(`${req.method} ${req.originalUrl} ${res.statusCode} slow=${ms >= 30}`);
  });
  next();
}

@Controller()
class AppController {
  @Get("slow")
  async slow() {
    await new Promise((resolve) => setTimeout(resolve, 40));
    return "slow";
  }
  @Get("fast")
  fast() {
    return "fast";
  }
}

@Module({ controllers: [AppController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(timing).forRoutes("{*path}");
  }
}
```

```http
GET /slow
GET /fast
GET /missing
```

**30.** Напишіть клас-middleware `ApiKeyMiddleware`, що залежить від сервісу `KeyStore` (метод `isValid(key)` повертає `true` лише для `"secret"`). Якщо заголовок `x-api-key` відсутній або невалідний — кинути `UnauthorizedException("invalid api key")`. Застосуйте його лише до `ReportsController` (`GET /reports` → `["r1"]`), а `GET /public` (інший контролер) лишити відкритим.

**31.** Чому перевірку ролей (`@Roles("admin")`) не роблять у middleware?

### Рівень 4. Глобальне middleware і адаптери

**32.** Що надрукує програма? `app.use()` і middleware з модуля.

```ts
import { Controller, Get, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NextFunction, Request, Response } from "express";

const mw = (name: string) => (req: Request, res: Response, next: NextFunction) => {
  res.append("x-order", name);
  next();
};

@Controller()
class AppController {
  @Get()
  get() {
    return "ok";
  }
}

@Module({ controllers: [AppController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(mw("module")).forRoutes("{*path}");
  }
}

const app = await NestFactory.create(AppModule);
app.use(mw("global-1"));
app.use(mw("global-2"));
await app.listen(3000);
```

```http
GET / #h=x-order
```

**33.** Що надрукує програма? `req.body` у middleware на Express.

```ts
import { Body, Controller, MiddlewareConsumer, Module, NestModule, Post } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

function inspect(req: Request, res: Response, next: NextFunction) {
  console.log("body in middleware:", req.body);
  next();
}

@Controller()
class AppController {
  @Post("echo")
  echo(@Body() body: unknown) {
    return body;
  }
}

@Module({ controllers: [AppController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(inspect).forRoutes("{*path}");
  }
}
```

```http
POST /echo {"name":"Ann"}
```

**34.** Що надрукує програма? `NodeAdapter` і регістр шляху в middleware.

```ts
import { Controller, Get, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { NodeAdapter } from "@nestjs/platform-node";
import type { NextFunction, Request, Response } from "express";

function hit(req: Request, res: Response, next: NextFunction) {
  res.setHeader("x-hit", "1");
  next();
}

@Controller("Reports")
class ReportsController {
  @Get()
  get() {
    return "reports";
  }
}

@Module({ controllers: [ReportsController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(hit).forRoutes("Reports");
  }
}

const app = await NestFactory.create(AppModule, new NodeAdapter());
await app.listen(3000);
```

```http
GET /Reports #h=x-hit
GET /reports #h=x-hit
```

**35.** Що надрукує програма? Помилка з `app.use()` і глобальний фільтр.

```ts
import { ArgumentsHost, Catch, Controller, ExceptionFilter, Get, Module } from "@nestjs/common";
import { APP_FILTER, NestFactory } from "@nestjs/core";
import type { NextFunction, Request, Response } from "express";

@Catch()
class GlobalFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    host.switchToHttp().getResponse<Response>().status(418).json({ caughtBy: "global filter", message: (exception as Error).message });
  }
}

@Controller()
class AppController {
  @Get()
  get() {
    return "ok";
  }
}

@Module({ controllers: [AppController], providers: [{ provide: APP_FILTER, useClass: GlobalFilter }] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.use((req: Request, res: Response, next: NextFunction) => next(new Error("rejected by app.use")));
await app.listen(3000);
```

```http
GET /
```

**36.** Що надрукує програма? `NodeAdapter`: шлях у `forRoutes` іншим регістром, ніж маршрут.

```ts
import { Controller, Get, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { NodeAdapter } from "@nestjs/platform-node";
import type { NextFunction, Request, Response } from "express";

function hit(req: Request, res: Response, next: NextFunction) {
  res.setHeader("x-hit", "1");
  next();
}

@Controller("Reports")
class ReportsController {
  @Get()
  get() {
    return "reports";
  }
}

@Module({ controllers: [ReportsController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(hit).forRoutes("reports");
  }
}

const app = await NestFactory.create(AppModule, new NodeAdapter());
await app.listen(3000);
```

```http
GET /Reports #h=x-hit
GET /reports #h=x-hit
```

**37.** Що надрукує програма? Fastify: рядковий шлях без підшляхів.

```ts
import { Controller, Get, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { FastifyAdapter } from "@nestjs/platform-fastify";

function hit(req: any, res: any, next: () => void) {
  res.setHeader("x-hit", "1");
  next();
}

@Controller("cats")
class CatsController {
  @Get()
  all() {
    return "all";
  }
  @Get(":id")
  one() {
    return "one";
  }
}

@Module({ controllers: [CatsController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(hit).forRoutes("cats");
  }
}

const app = await NestFactory.create(AppModule, new FastifyAdapter());
await app.listen(3000);
```

```http
GET /cats #h=x-hit
GET /cats/1 #h=x-hit
```

**38.** Виправте попередню задачу так, щоб middleware спрацьовувало і для `/cats`, і для `/cats/1` на Fastify.

**39.** Що надрукує програма? Fastify: Express-хелпер `res.status()` у middleware.

```ts
import { Controller, Get, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { FastifyAdapter } from "@nestjs/platform-fastify";

function block(req: any, res: any, next: () => void) {
  res.status(403).json({ message: "blocked" });
}

@Controller()
class AppController {
  @Get()
  get() {
    return "ok";
  }
}

@Module({ controllers: [AppController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(block).forRoutes("{*path}");
  }
}

const app = await NestFactory.create(AppModule, new FastifyAdapter());
await app.listen(3000);
```

```http
GET /
```

**40.** Що надрукує програма? Те саме на Fastify, але з винятком.

```ts
import { Controller, ForbiddenException, Get, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { FastifyAdapter } from "@nestjs/platform-fastify";

function block(req: any, res: any, next: () => void) {
  throw new ForbiddenException("blocked");
}

@Controller()
class AppController {
  @Get()
  get() {
    return "ok";
  }
}

@Module({ controllers: [AppController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(block).forRoutes("{*path}");
  }
}

const app = await NestFactory.create(AppModule, new FastifyAdapter());
await app.listen(3000);
```

```http
GET /
```

**41.** Що надрукує програма? Fastify: `req.body` у middleware.

```ts
import { Body, Controller, MiddlewareConsumer, Module, NestModule, Post } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { FastifyAdapter } from "@nestjs/platform-fastify";

function inspect(req: any, res: any, next: () => void) {
  console.log("body in middleware:", req.body);
  next();
}

@Controller()
class AppController {
  @Post("echo")
  echo(@Body() body: unknown) {
    return body;
  }
}

@Module({ controllers: [AppController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(inspect).forRoutes("{*path}");
  }
}

const app = await NestFactory.create(AppModule, new FastifyAdapter());
await app.listen(3000);
```

```http
POST /echo {"name":"Ann"}
```

**42.** Чому `app.use(new LoggerMiddleware(...))` або передача класу в `app.use()` — погана ідея, і як підключити клас-middleware глобально?

### Рівень 5. Практика

**43.** Що надрукує програма? Middleware переписує URL до маршрутизації.

```ts
import { Controller, Get, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

function legacyRedirect(req: Request, res: Response, next: NextFunction) {
  if (req.url.startsWith("/old-users")) req.url = req.url.replace("/old-users", "/users");
  next();
}

@Controller("users")
class UsersController {
  @Get()
  list() {
    return "users list";
  }
}

@Module({ controllers: [UsersController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(legacyRedirect).forRoutes("{*path}");
  }
}
```

```http
GET /old-users
```

**44.** Перенесіть переписування `/old-users` → `/users` з попередньої задачі так, щоб воно працювало: використайте глобальне middleware в `main`-коді.

**45.** Що надрукує програма? `configure` асинхронний.

```ts
import { Controller, Get, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

@Controller()
class AppController {
  @Get()
  get() {
    return "ok";
  }
}

@Module({ controllers: [AppController] })
class AppModule implements NestModule {
  async configure(consumer: MiddlewareConsumer) {
    const blocked = await Promise.resolve(["10.0.0.1"]);
    consumer
      .apply((req: Request, res: Response, next: NextFunction) => {
        res.setHeader("x-blocklist-size", String(blocked.length));
        next();
      })
      .forRoutes("{*path}");
  }
}
```

```http
GET / #h=x-blocklist-size
```

**46.** Що надрукує програма? Middleware залежить від request-scoped провайдера.

```ts
import { Controller, Get, Injectable, MiddlewareConsumer, Module, NestMiddleware, NestModule, Scope } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

let scoped = 0;
let middlewares = 0;

@Injectable({ scope: Scope.REQUEST })
class RequestContext {
  readonly id = ++scoped;
}

@Injectable()
class ContextMiddleware implements NestMiddleware {
  constructor(private readonly ctx: RequestContext) {
    middlewares++;
  }
  use(req: Request, res: Response, next: NextFunction) {
    res.setHeader("x-ctx", String(this.ctx.id));
    next();
  }
}

@Controller()
class AppController {
  @Get()
  get() {
    return { scoped, middlewares };
  }
}

@Module({ controllers: [AppController], providers: [RequestContext] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(ContextMiddleware).forRoutes("{*path}");
  }
}
```

```http
GET / #h=x-ctx
GET / #h=x-ctx
```

**47.** Що надрукує програма? `next()` викликано двічі.

```ts
import { Controller, Get, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

let handlerCalls = 0;

function twice(req: Request, res: Response, next: NextFunction) {
  next();
  next();
}

@Controller()
class AppController {
  @Get()
  get() {
    handlerCalls++;
    console.log("handler call", handlerCalls);
    return "ok";
  }
}

@Module({ controllers: [AppController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(twice).forRoutes("{*path}");
  }
}
```

```http
GET /
```

**48.** Напишіть функціональне middleware `cors`, яке для всіх маршрутів ставить `access-control-allow-origin: https://app.example.com`, а на `OPTIONS`-запити відповідає 204 без виклику `next()`. Контролер: `GET /items` → `["a"]`.

**49.** Напишіть клас-middleware `RequestLogger`, що для кожного запиту після завершення відповіді друкує `<METHOD> <url> -> <status>`. Застосуйте його до всіх маршрутів; контролер має `GET /ok` → `"ok"` і `GET /fail`, що кидає `NotFoundException`.

**50.** Ви підключаєте `helmet`, `cookie-parser`, власне middleware з id запиту (без залежностей) і власне `TenantMiddleware`, якому потрібен `TenantsService`. Як і де підключити кожне, щоб помилки коректно оброблялися?

### Відповіді

1. Результат:

   ```text
   GET /
   ▶ a before
   ▶ handler
   ▶ a after
   → 200 ok
   ```
   `next()` синхронно запускає наступні шари, і синхронний обробник встигає виконатися до повернення з `next()`. Але `next()` не повертає Promise і не чекає на асинхронну роботу: якби обробник мав `await`, рядок «a after» надрукувався б раніше за відповідь. Тому код після `next()` — не місце для вимірювання часу обробника; для цього слухають `res.on("finish")` або використовують interceptor.

2. Результат:

   ```text
   GET /a
   → 200 {"startedAt":"2026-12-05T10:00:00Z"}
   GET /b
   → 200 {"startedAt":null}
   ```

3. Результат:

   ```text
   GET /
   → 200 {"created":1,"calls":1}
   GET /
   → 200 {"created":1,"calls":2}
   GET /
   → 200 {"created":1,"calls":3}
   ```

4. `💥 UnknownDependenciesException: Nest can't resolve dependencies of the MetricsMiddleware (?). Please make sure that the argument Metrics at index [0] is available in the AppModule module.`. Middleware отримує залежності за тими самими правилами видимості, що й провайдери модуля, у `configure` якого його прив'язано.

5. Результат:

   ```text
   GET /data?cached=1
   → 200 {"from":"middleware"}
   GET /data
   ▶ handler called
   → 200 {"from":"handler"}
   ```

6. Результат:

   ```text
   GET /
   → 200 ok
     x-order: 3, 1, 2
   ```

7. Результат:

   ```text
   GET /users
   → 200 users
     x-order: app-module, users-module
   ```

8. Результат:

   ```text
   GET /users
   → 200 users
     x-from-users-module: 1
   GET /orders
   → 200 orders
     x-from-users-module: 1
   ```
   Модуль визначає лише, які провайдери бачить middleware, а не «свої» маршрути: шлях `*path` глобальний. Щоб обмежити middleware маршрутами модуля, передавайте в `forRoutes` його контролери.

9. Функціональне — звичайна функція `(req, res, next)`, без DI; підходить для простої логіки без залежностей і для сторонніх пакетів, і його можна передати і в `consumer.apply()`, і в `app.use()`. Класове — `@Injectable()` клас з методом `use()`: Nest створює його один раз, впроваджує залежності з модуля, у якому його прив'язано; потрібне, коли middleware використовує сервіси (конфігурацію, перевірку ключів, метрики). Класове не можна передати в `app.use()` — там немає DI.

10. Результат:

   ```text
   GET /cats
   → 200 all
     x-hit: 1
   GET /cats/breeds/persian
   → 200 breed
     x-hit: 1
   GET /catsitters
   → 200 sitters
   ```

11. Результат:

   ```text
   GET /files
   → 200 root
   GET /files/a/b.txt
   → 200 nested
     x-hit: 1
   ```

12. Результат:

   ```text
   GET /
   → 200 root
     x-mw: optional-star-path
   GET /items
   → 200 items
     x-mw: star-path, optional-star-path
   ```
   Іменований wildcard вимагає хоча б один сегмент шляху, тому `/` під нього не потрапляє. Фігурні дужки роблять його необов'язковим.

13. Результат:

   ```text
   GET /posts/1
   → 200 post
   DELETE /posts/1
   ▶ audit DELETE /posts/1
   → 200 deleted
   ```

14. Результат:

   ```text
   GET /api/reports
   → 200 reports
     x-hit: 1
   GET /api/other
   → 200 other
   ```

15. Результат:

   ```text
   GET /v1/status
   → 200 status
   GET /v1/items
   → 200 items
     x-hit: 1
   ```

16. Результат:

   ```text
   GET /v1/status
   → 200 status
     x-hit: 1
   ```

17. Результат:

   ```text
   GET /cats
   → 200 cats
     x-hit: 1
   GET /cats/unknown
   → 404 {"message":"Cannot GET /cats/unknown","error":"Not Found","statusCode":404}
   ```
   З класом контролера Nest прив'язує middleware до конкретних маршрутів контролера, а не до префікса шляху.

18. Результат:

   ```text
   GET /shop/items?page=2
   ▶ { path: '/', url: '/?page=2', originalUrl: '/shop/items?page=2' }
   → 200 items
   ```

19. Результат:

   ```text
   GET /nope
   → 401 {"message":"Unauthorized","statusCode":401}
   GET /nope
   Authorization: x
   → 404 {"message":"Cannot GET /nope","error":"Not Found","statusCode":404}
   ```
   Middleware спрацьовує за шляхом, навіть коли маршруту немає, тому неавторизований запит на неіснуючу адресу отримує 401, а не 404. Це може «розкривати» менше інформації про API, але й заплутує при налагодженні.

20. Результат:

   ```text
   GET /users/42
   ▶ params in middleware: [Object: null prototype] { id: '42' }
   → 200 user
   ```

21. Один з розв'язків:

   ```ts
   import { Controller, Get, MiddlewareConsumer, Module, NestModule, RequestMethod } from "@nestjs/common";
   import type { NextFunction, Request, Response } from "express";
   
   function poweredBy(req: Request, res: Response, next: NextFunction) {
     res.setHeader("x-powered-by-team", "platform");
     next();
   }
   
   @Controller()
   class AppController {
     @Get("health")
     health() {
       return "up";
     }
     @Get("data")
     data() {
       return "data";
     }
   }
   
   @Module({ controllers: [AppController] })
   class AppModule implements NestModule {
     configure(consumer: MiddlewareConsumer) {
       consumer.apply(poweredBy).exclude({ path: "health", method: RequestMethod.GET }).forRoutes("{*path}");
     }
   }
   ```

   Перевірка:

   ```text
   GET /health
   → 200 up
   GET /data
   → 200 data
     x-powered-by-team: platform
   ```

22. Результат:

   ```text
   GET /?deny=1
   → 403 {"message":"denied in middleware","error":"Forbidden","statusCode":403}
   GET /
   → 418 {"caughtBy":"controller filter"}
   ```

23. Результат:

   ```text
   GET /
   → 418 {"caughtBy":"global filter","message":"denied in middleware"}
   ```

24. Результат:

   ```text
   GET /
   → 500 {"statusCode":500,"message":"Internal server error"}
   ```
   Невідомі винятки шар винятків Nest перетворює на загальну 500 без тексту помилки — деталі не потрапляють до клієнта.

25. Результат:

   ```text
   GET /
   → 400 {"message":"locale query param is required","error":"Bad Request","statusCode":400}
   GET /?locale=uk
   → 200 ok
   ```

26. Результат:

   ```text
   GET /beta
   → 503 {"message":"feature disabled","error":"Service Unavailable","statusCode":503}
   GET /beta?flag=on
   → 200 beta feature
   ```

27. Результат:

   ```text
   GET /
   → 401 {"message":"Unauthorized","statusCode":401}
   ```
   `app.use()` реєструє функцію прямо в Express, повз `MiddlewareModule` Nest, але Nest 12 ставить в Express власний обробник помилок, тому і `next(err)`, і синхронний `throw` з такого middleware доходять до шару винятків і глобальних фільтрів. Відмінність від `consumer` лише в DI і порядку.

28. Результат:

   ```text
   GET /orders
   X-Correlation-Id: c-77
   → 200 {"correlationId":"c-77","orders":[]}
   GET /orders
   → 200 {"correlationId":"none","orders":[]}
   ```

29. Результат:

   ```text
   GET /slow
   ▶ GET /slow 200 slow=true
   → 200 slow
   GET /fast
   ▶ GET /fast 200 slow=false
   → 200 fast
   GET /missing
   ▶ GET /missing 404 slow=false
   → 404 {"message":"Cannot GET /missing","error":"Not Found","statusCode":404}
   ```

30. Один з розв'язків:

   ```ts
   import { Controller, Get, Injectable, MiddlewareConsumer, Module, NestMiddleware, NestModule, UnauthorizedException } from "@nestjs/common";
   import type { NextFunction, Request, Response } from "express";
   
   @Injectable()
   class KeyStore {
     isValid(key: string | undefined) {
       return key === "secret";
     }
   }
   
   @Injectable()
   class ApiKeyMiddleware implements NestMiddleware {
     constructor(private readonly keys: KeyStore) {}
     use(req: Request, res: Response, next: NextFunction) {
       if (!this.keys.isValid(req.get("x-api-key"))) throw new UnauthorizedException("invalid api key");
       next();
     }
   }
   
   @Controller("reports")
   class ReportsController {
     @Get()
     list() {
       return ["r1"];
     }
   }
   
   @Controller("public")
   class PublicController {
     @Get()
     get() {
       return "public";
     }
   }
   
   @Module({ controllers: [ReportsController, PublicController], providers: [KeyStore] })
   class AppModule implements NestModule {
     configure(consumer: MiddlewareConsumer) {
       consumer.apply(ApiKeyMiddleware).forRoutes(ReportsController);
     }
   }
   ```

   Перевірка:

   ```text
   GET /reports
   → 401 {"message":"invalid api key","error":"Unauthorized","statusCode":401}
   GET /reports
   X-Api-Key: secret
   → 200 ["r1"]
   GET /public
   → 200 public
   ```

31. Middleware виконується до того, як Nest вибере обробник, тому не має доступу до контексту виконання: не знає класу контролера, методу і їхніх метаданих (декораторів на кшталт `@Roles`). Можна лише вгадувати за шляхом, що дублює маршрутизацію і ламається при змінах. Guard отримує `ExecutionContext` з `getHandler()`/`getClass()` і читає метадані через `Reflector`, тому перевірка прав — завдання guard. Middleware при цьому може підготувати дані (розпізнати користувача з токена і покласти в `req.user`).

32. Результат:

   ```text
   GET /
   → 200 ok
     x-order: global-1, global-2, module
   ```

33. Результат:

   ```text
   POST /echo {"name":"Ann"}
   ▶ body in middleware: { name: 'Ann' }
   → 201 {"name":"Ann"}
   ```
   В Express і `NodeAdapter` парсери тіла реєструються раніше за middleware Nest, тож тіло вже розібране. У Fastify тут було б `undefined`.

34. Результат:

   ```text
   GET /Reports
   → 200 reports
     x-hit: 1
   GET /reports
   → 404 {"message":"Cannot GET /reports","error":"Not Found","statusCode":404}
   ```

35. Результат:

   ```text
   GET /
   → 418 {"caughtBy":"global filter","message":"rejected by app.use"}
   ```

36. Результат:

   ```text
   GET /Reports
   → 200 reports
   GET /reports
   → 404 {"message":"Cannot GET /reports","error":"Not Found","statusCode":404}
     x-hit: 1
   ```
   У `NodeAdapter` і маршрути, і шляхи middleware чутливі до регістру: middleware висить на `/reports`, а маршрут — на `/Reports`. Запит `/reports` проходить middleware, але маршруту не знаходить.

37. Результат:

   ```text
   GET /cats
   → 200 all
     x-hit: 1
   GET /cats/1
   → 200 one
   ```

38. Один з розв'язків:

   ```ts
   import { Controller, Get, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { FastifyAdapter } from "@nestjs/platform-fastify";
   
   function hit(req: any, res: any, next: () => void) {
     res.setHeader("x-hit", "1");
     next();
   }
   
   @Controller("cats")
   class CatsController {
     @Get()
     all() {
       return "all";
     }
     @Get(":id")
     one() {
       return "one";
     }
   }
   
   @Module({ controllers: [CatsController] })
   class AppModule implements NestModule {
     configure(consumer: MiddlewareConsumer) {
       consumer.apply(hit).forRoutes("cats{/*splat}");
     }
   }
   
   const app = await NestFactory.create(AppModule, new FastifyAdapter());
   await app.listen(3000);
   ```

   Перевірка:

   ```text
   GET /cats
   → 200 all
     x-hit: 1
   GET /cats/1
   → 200 one
     x-hit: 1
   ```

39. Результат:

   ```text
   GET /
   → 500 {"statusCode":500,"message":"Internal server error"}
   ```

40. Результат:

   ```text
   GET /
   → 403 {"message":"blocked","error":"Forbidden","statusCode":403}
   ```
   Виняток — переносимий спосіб відхилити запит: однаково працює на Express, Node і Fastify.

41. Результат:

   ```text
   POST /echo {"name":"Ann"}
   ▶ body in middleware: undefined
   → 201 {"name":"Ann"}
   ```

42. `app.use()` — це API платформи (Express): він приймає функцію `(req, res, next)`, нічого не знає про DI Nest, тож клас не буде створено контейнером, а його залежності не впровадяться; створювати екземпляр вручну означає дублювати граф залежностей. Крім того, `app.use()`-middleware завжди виконується раніше за все з `consumer` і не обмежується маршрутами модулів. Глобально клас-middleware підключають у кореневому модулі: `consumer.apply(LoggerMiddleware).forRoutes("{*path}")` — Nest створить його з DI і передаватиме винятки у фільтри.

43. Результат:

   ```text
   GET /old-users
   → 404 {"message":"Cannot GET /old-users","error":"Not Found","statusCode":404}
   ```
   Middleware з `consumer` Express монтує на шлях, і зміна `req.url` усередині нього не впливає на подальший вибір маршруту. Переписування URL роблять у `app.use()` — до маршрутизації (задача нижче).

44. Один з розв'язків:

   ```ts
   import { Controller, Get, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import type { NextFunction, Request, Response } from "express";
   
   @Controller("users")
   class UsersController {
     @Get()
     list() {
       return "users list";
     }
   }
   
   @Module({ controllers: [UsersController] })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule);
   app.use((req: Request, res: Response, next: NextFunction) => {
     if (req.url.startsWith("/old-users")) req.url = req.url.replace("/old-users", "/users");
     next();
   });
   await app.listen(3000);
   ```

   Перевірка:

   ```text
   GET /old-users
   → 200 users list
   GET /old-users?page=2
   → 200 users list
   ```

45. Результат:

   ```text
   GET /
   → 200 ok
     x-blocklist-size: 1
   ```

46. Результат:

   ```text
   GET /
   → 200 {"scoped":1,"middlewares":1}
     x-ctx: 1
   GET /
   → 200 {"scoped":2,"middlewares":2}
     x-ctx: 2
   ```
   Request scope спливає і на middleware: воно теж створюється на кожен запит.

47. Результат:

   ```text
   GET /
   ▶ handler call 1
   → 404 {"message":"Cannot GET /","error":"Not Found","statusCode":404}
   ```
   Перший `next()` запускає обробник Nest, який відповідає асинхронно. Другий `next()` проводить запит повз маршрут до кінця ланцюжка — у стандартний обробник 404, який відповідає першим. Обробник уже виконав свої побічні ефекти, але клієнт отримав 404, а спроба Nest відправити справжню відповідь провалюється (заголовки вже надіслано). Подвійний `next()` — завжди помилка.

48. Один з розв'язків:

   ```ts
   import { Controller, Get, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
   import type { NextFunction, Request, Response } from "express";
   
   function cors(req: Request, res: Response, next: NextFunction) {
     res.setHeader("access-control-allow-origin", "https://app.example.com");
     if (req.method === "OPTIONS") {
       res.status(204).end();
       return;
     }
     next();
   }
   
   @Controller("items")
   class ItemsController {
     @Get()
     list() {
       return ["a"];
     }
   }
   
   @Module({ controllers: [ItemsController] })
   class AppModule implements NestModule {
     configure(consumer: MiddlewareConsumer) {
       consumer.apply(cors).forRoutes("{*path}");
     }
   }
   ```

   Перевірка:

   ```text
   OPTIONS /items
   → 204
     access-control-allow-origin: https://app.example.com
   GET /items
   → 200 ["a"]
     access-control-allow-origin: https://app.example.com
   ```

49. Один з розв'язків:

   ```ts
   import { Controller, Get, Injectable, MiddlewareConsumer, Module, NestMiddleware, NestModule, NotFoundException } from "@nestjs/common";
   import type { NextFunction, Request, Response } from "express";
   
   @Injectable()
   class RequestLogger implements NestMiddleware {
     use(req: Request, res: Response, next: NextFunction) {
       res.on("finish", () => console.log(`${req.method} ${req.originalUrl} -> ${res.statusCode}`));
       next();
     }
   }
   
   @Controller()
   class AppController {
     @Get("ok")
     ok() {
       return "ok";
     }
     @Get("fail")
     fail() {
       throw new NotFoundException();
     }
   }
   
   @Module({ controllers: [AppController] })
   class AppModule implements NestModule {
     configure(consumer: MiddlewareConsumer) {
       consumer.apply(RequestLogger).forRoutes("{*path}");
     }
   }
   ```

   Перевірка:

   ```text
   GET /ok
   ▶ GET /ok -> 200
   → 200 ok
   GET /fail
   ▶ GET /fail -> 404
   → 404 {"message":"Not Found","statusCode":404}
   ```

50. `helmet()` і `cookieParser()` — сторонні функції без DI, їх зручно підключити в `main.ts` через `app.use()` (їм не потрібен DI, а виконатися вони мають якомога раніше). Middleware з id запиту — функціональне, але краще прив'язати через `consumer.apply(requestId).forRoutes("{*path}")` у кореневому модулі (або теж `app.use`, якщо воно має виконатися найпершим). `TenantMiddleware` — клас з `@Injectable()`, обов'язково через `consumer.apply(TenantMiddleware).forRoutes("{*path}")` у модулі, який бачить `TenantsService`; відмови робити через `throw new ForbiddenException()`: шар винятків Nest перетворить їх на правильну відповідь, а глобальні фільтри зможуть їх перехопити.
