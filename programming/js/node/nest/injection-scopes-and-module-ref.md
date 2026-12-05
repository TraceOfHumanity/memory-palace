# NestJS: області видимості провайдерів і `ModuleRef`

За замовчуванням кожен провайдер у Nest — **одинак**: один екземпляр на весь застосунок, створений під час запуску. Для більшості коду це саме те, що треба. Але інколи потрібен окремий екземпляр **на кожен запит** (поточний користувач, орендар у multi-tenant системі, кеш у межах запиту) або **на кожного споживача** (логер, який знає, хто його використовує). Для цього існують **області видимості** (scopes). А `ModuleRef` — «ручний» доступ до контейнера: дістати провайдер за токеном, створити екземпляр scoped-провайдера, інстанціювати клас поза реєстрацією.

Пов'язані нотатки: [NestJS — зміст](NestJS%20—%20зміст.md), [providers-and-dependency-injection.md](providers-and-dependency-injection.md), [modules.md](modules.md), [lifecycle-events.md](lifecycle-events.md), [middleware.md](middleware.md).

Під прикладами стоїть блок результатів: `▶` — вивід у консоль, `GET /path` і `→ 200 …` — запит і відповідь, `💥` — виняток, `✗ рядок N, TSxxxx` — помилка компіляції TypeScript.

---

## 1. Чому одинаки безпечні в Node.js

У Java чи C# із пулом потоків кожен запит обробляє окремий потік, і спільний об'єкт зі станом — джерело гонок. Node.js виконує JavaScript в **одному потоці**, тож два запити ніколи не виконують код одночасно — вони лише чергуються в точках `await`. Тому з'єднання з базою, клієнти HTTP, кеші конфігурації спокійно живуть одним екземпляром.

Небезпека в іншому: **стан запиту в полі одинака**. Поки перший запит чекає на `await`, другий перезаписує поле:

```ts
import { Controller, Get, Injectable, Module, Query } from "@nestjs/common";

@Injectable()
class GreetingService {
  private currentUser = "";

  async greet(user: string, delayMs: number) {
    this.currentUser = user;
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    return `Hello, ${this.currentUser}`;
  }
}

@Controller()
class AppController {
  constructor(private readonly greeting: GreetingService) {}

  @Get("greet")
  greet(@Query("user") user: string, @Query("delay") delay: string) {
    return this.greeting.greet(user, Number(delay));
  }
}

@Module({ controllers: [AppController], providers: [GreetingService] })
class AppModule {}
```

```text
GET /greet?user=ann&delay=50
→ 200 Hello, bob
GET /greet?user=bob&delay=10
→ 200 Hello, bob
```

Анна отримала привітання для Боба. Ліки — **не зберігати дані запиту в полях одинака**: передавати їх аргументами, або використати request-scoped провайдер чи `AsyncLocalStorage` (нижче).

## 2. Три області видимості

| `Scope` | Скільки екземплярів | Коли створюється |
|---|---|---|
| `DEFAULT` | один на застосунок | під час запуску |
| `REQUEST` | один на кожен вхідний запит | на початку обробки запиту, прибирається збирачем сміття після |
| `TRANSIENT` | окремий для кожного споживача | коли створюється споживач |

Область задають в `@Injectable()` або в розгорнутій формі провайдера:

```ts
@Injectable({ scope: Scope.REQUEST })
class CartService {}

const provider = { provide: "CACHE", useClass: MemoryCache, scope: Scope.TRANSIENT };
```

Для контролера — у `@Controller({ path, scope })`.

## 3. `Scope.REQUEST`

```ts
import { Controller, Get, Injectable, Module, Scope } from "@nestjs/common";

let created = 0;

@Injectable({ scope: Scope.REQUEST })
class RequestCounter {
  readonly id = ++created;
  hits = 0;
}

@Controller()
class AppController {
  constructor(private readonly a: RequestCounter, private readonly b: RequestCounter) {}

  @Get()
  handle() {
    this.a.hits++;
    this.b.hits++;
    return { id: this.a.id, sameInstance: this.a === this.b, hits: this.a.hits };
  }
}

@Module({ controllers: [AppController], providers: [RequestCounter] })
class AppModule {}
```

```text
GET /
→ 200 {"id":1,"sameInstance":true,"hits":2}
GET /
→ 200 {"id":2,"sameInstance":true,"hits":2}
GET /
→ 200 {"id":3,"sameInstance":true,"hits":2}
```

Кожен запит отримує свій `RequestCounter`; у межах одного запиту всі, хто його просить, отримують **той самий** екземпляр (тому `hits` дорівнює 2).

### Доступ до об'єкта запиту: `REQUEST`

Токен `REQUEST` з `@nestjs/core` дає об'єкт запиту платформи. Він сам по собі request-scoped, тому сервіс, що його інжектить, автоматично стає request-scoped:

```ts
import { Controller, Get, Inject, Injectable, Module } from "@nestjs/common";
import { REQUEST } from "@nestjs/core";
import type { Request } from "express";

@Injectable()
class TenantService {
  constructor(@Inject(REQUEST) private readonly request: Request) {}

  tenant() {
    return this.request.headers["x-tenant-id"] ?? "public";
  }
}

@Controller()
class AppController {
  constructor(private readonly tenants: TenantService) {}

  @Get("whoami")
  whoami() {
    return { tenant: this.tenants.tenant() };
  }
}

@Module({ controllers: [AppController], providers: [TenantService] })
class AppModule {}
```

```text
GET /whoami
X-Tenant-Id: acme
→ 200 {"tenant":"acme"}
GET /whoami
→ 200 {"tenant":"public"}
```

`TenantService` позначено просто `@Injectable()`, але він став request-scoped через залежність від `REQUEST`.

## 4. Спливання області вгору по ланцюжку

Область `REQUEST` **спливає**: усе, що залежить від request-scoped провайдера (прямо чи через інших), теж стає request-scoped. Ланцюжок `Controller ← Service ← Repository`: якщо `Service` request-scoped, то й контролер створюється на кожен запит, а `Repository` (від якого `Service` залежить, а не навпаки) лишається одинаком.

```ts
import { Controller, Get, Injectable, Module, Scope } from "@nestjs/common";

const counts = { controller: 0, service: 0, repository: 0 };

@Injectable()
class Repository {
  constructor() {
    counts.repository++;
  }
}

@Injectable({ scope: Scope.REQUEST })
class Service {
  constructor(readonly repo: Repository) {
    counts.service++;
  }
}

@Controller()
class AppController {
  constructor(readonly service: Service) {
    counts.controller++;
  }

  @Get()
  handle() {
    return counts;
  }
}

@Module({ controllers: [AppController], providers: [Service, Repository] })
class AppModule {}
```

```text
GET /
→ 200 {"controller":1,"service":1,"repository":1}
GET /
→ 200 {"controller":2,"service":2,"repository":1}
```

Наслідок: **один** request-scoped провайдер глибоко в графі (наприклад, логер з id запиту) може зробити request-scoped половину застосунку. Це головна причина, чому request scope треба застосовувати обережно.

### Як перевірити область

`app.get()` не працює для scoped-провайдерів — для них є `app.resolve()`:

```ts
import { Injectable, Module, Scope } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable({ scope: Scope.REQUEST })
class PerRequest {}

@Module({ providers: [PerRequest] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
try {
  app.get(PerRequest);
} catch (e) {
  console.log((e as Error).constructor.name);
}
const a = await app.resolve(PerRequest);
const b = await app.resolve(PerRequest);
console.log(a instanceof PerRequest, a === b);
await app.close();
```

```text
▶ InvalidClassScopeException
▶ true false
```

## 5. `Scope.TRANSIENT`

Транзієнтний провайдер не ділиться між споживачами: кожен клас, що його інжектить, отримує **свій** екземпляр. На відміну від `REQUEST`, область **не спливає**: споживач лишається одинаком.

```ts
import { Injectable, Module, Scope } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

let created = 0;

@Injectable({ scope: Scope.TRANSIENT })
class Logger {
  readonly id = ++created;
  context = "";
  log(message: string) {
    console.log(`[${this.context}#${this.id}] ${message}`);
  }
}

@Injectable()
class UsersService {
  constructor(private readonly logger: Logger) {
    this.logger.context = "UsersService";
  }
  create() {
    this.logger.log("user created");
  }
}

@Injectable()
class OrdersService {
  constructor(private readonly logger: Logger) {
    this.logger.context = "OrdersService";
  }
  create() {
    this.logger.log("order created");
  }
}

@Module({ providers: [Logger, UsersService, OrdersService] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
app.get(UsersService).create();
app.get(OrdersService).create();
console.log(app.get(UsersService) === app.get(UsersService));
await app.close();
```

```text
▶ [UsersService#1] user created
▶ [OrdersService#2] order created
▶ true
```

Один споживач, що інжектить транзієнтний провайдер кілька разів (два параметри конструктора), отримує той самий екземпляр: ключ — пара «провайдер + споживач». Якби `Logger` був одинаком, `OrdersService` перезаписав би `context`, і обидва повідомлення вийшли б з `OrdersService`. Саме так влаштовано рекомендований патерн власного логера в Nest ([logging.md](logging.md)).

### `INQUIRER`: хто мене створив

Транзієнтний провайдер може дізнатися клас, який його інжектить, через токен `INQUIRER`:

```ts
import { Inject, Injectable, Module, Scope } from "@nestjs/common";
import { INQUIRER, NestFactory } from "@nestjs/core";

@Injectable({ scope: Scope.TRANSIENT })
class ContextLogger {
  constructor(@Inject(INQUIRER) private readonly parent: object) {}
  log(message: string) {
    console.log(`${this.parent?.constructor?.name}: ${message}`);
  }
}

@Injectable()
class PaymentsService {
  constructor(private readonly logger: ContextLogger) {}
  charge() {
    this.logger.log("charging card");
  }
}

@Module({ providers: [ContextLogger, PaymentsService] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
app.get(PaymentsService).charge();
await app.close();
```

```text
▶ PaymentsService: charging card
```

## 6. Ціна request scope і альтернатива: `AsyncLocalStorage`

Request-scoped контролер означає: на **кожен** запит Nest створює новий екземпляр контролера і всіх request-scoped провайдерів у його дереві. Документація оцінює накладні витрати в ~5% затримки для добре спроєктованого застосунку, але при спливанні через спільний логер чи «джерело даних» це швидко зростає. Є й функціональні обмеження:

- у request-scoped провайдерів **не викликаються** хуки `onModuleInit`/`onApplicationBootstrap` (вони існують лише під час запиту);
- деякі компоненти мусять бути одинаками: стратегії Passport, cron-задачі, обробники черг (там немає HTTP-запиту);
- `app.get()` не працює, потрібен `resolve()`.

Часто request scope беруть лише для того, щоб **прочитати** значення з поточного запиту: id користувача, орендаря, мову. Для цього краще `AsyncLocalStorage` з `node:async_hooks`: сховище, прив'язане до ланцюжка асинхронних викликів. Усі провайдери лишаються одинаками:

```ts
import { AsyncLocalStorage } from "node:async_hooks";
import { Controller, Get, Injectable, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";

interface RequestStore {
  requestId: string;
  user?: string;
}

const als = new AsyncLocalStorage<RequestStore>();

@Injectable()
class AuditService {
  record(action: string) {
    const store = als.getStore();
    return `${store?.requestId}:${store?.user ?? "anonymous"}:${action}`;
  }
}

@Controller()
class AppController {
  constructor(private readonly audit: AuditService) {}

  @Get("delete")
  async remove() {
    await new Promise((resolve) => setTimeout(resolve, 10));
    return this.audit.record("delete");
  }
}

let seq = 0;

@Module({ controllers: [AppController], providers: [AuditService] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply((req: any, _res: any, next: () => void) => {
        als.run({ requestId: `req-${++seq}`, user: req.headers["x-user"] }, () => next());
      })
      .forRoutes("*path");
  }
}
```

```text
GET /delete
X-User: ann
→ 200 req-1:ann:delete
GET /delete
→ 200 req-2:anonymous:delete
```

`als.run(store, callback)` робить `store` доступним усьому коду, який виконується всередині `callback` — зокрема після `await`. Готові рішення: пакет `nestjs-cls` або сховище, яке веде `@nestjs/observe` (`TracerService.setAttribute`/`getAttribute`).

## 7. Durable-провайдери: дерево на групу запитів

Multi-tenant застосунок з request-scoped «джерелом даних» перестворює піддерево DI на **кожен** запит, хоча орендарів, скажімо, 10. **Durable-провайдери** дозволяють тримати одне піддерево на **групу** запитів (на орендаря). Для цього реєструють стратегію `ContextIdStrategy`, яка за запитом повертає ідентифікатор контексту:

```ts
import { Controller, Get, Inject, Injectable, Module, Scope } from "@nestjs/common";
import { ContextId, ContextIdFactory, ContextIdStrategy, HostComponentInfo, REQUEST } from "@nestjs/core";

const tenants = new Map<string, ContextId>();

class TenantContextStrategy implements ContextIdStrategy {
  attach(contextId: ContextId, request: any) {
    const tenantId = (request.headers["x-tenant-id"] as string) ?? "public";
    let tenantContext = tenants.get(tenantId);
    if (!tenantContext) {
      tenantContext = ContextIdFactory.create();
      tenants.set(tenantId, tenantContext);
    }
    return {
      resolve: (info: HostComponentInfo) => (info.isTreeDurable ? tenantContext : contextId),
      payload: { tenantId },
    };
  }
}

ContextIdFactory.apply(new TenantContextStrategy());

let created = 0;

@Injectable({ scope: Scope.REQUEST, durable: true })
class TenantDataSource {
  readonly instance = ++created;
  constructor(@Inject(REQUEST) private readonly payload: { tenantId: string }) {}
  describe() {
    return `${this.payload.tenantId} (instance ${this.instance})`;
  }
}

@Controller()
class AppController {
  constructor(private readonly db: TenantDataSource) {}

  @Get()
  handle() {
    return this.db.describe();
  }
}

@Module({ controllers: [AppController], providers: [TenantDataSource] })
class AppModule {}
```

```text
GET /
X-Tenant-Id: acme
→ 200 acme (instance 1)
GET /
X-Tenant-Id: globex
→ 200 globex (instance 2)
GET /
X-Tenant-Id: acme
→ 200 acme (instance 1)
```

Третій запит (знову `acme`) отримав **той самий** екземпляр, що й перший. Зверніть увагу: з `payload` у стратегії токен `REQUEST` у durable-дереві дає саме `payload`, а не HTTP-запит — дерево спільне для багатьох запитів, тож конкретного запиту в ньому немає.

Обмеження: дерева зберігаються в `Map` назавжди, тому підхід годиться лише для **обмеженої** кількості груп.

## 8. `ModuleRef`

`ModuleRef` з `@nestjs/core` — посилання на поточний модуль, яке можна інжектити як звичайний провайдер. Через нього код сам звертається до контейнера.

### `get()`: одинаки за токеном

```ts
import { Injectable, Module, OnModuleInit } from "@nestjs/common";
import { ModuleRef, NestFactory } from "@nestjs/core";

@Injectable()
class PdfExporter {
  format = "pdf";
}

@Injectable()
class CsvExporter {
  format = "csv";
}

@Injectable()
class ExportService implements OnModuleInit {
  private exporters: Record<string, { format: string }> = {};
  constructor(private readonly moduleRef: ModuleRef) {}

  onModuleInit() {
    this.exporters = { pdf: this.moduleRef.get(PdfExporter), csv: this.moduleRef.get(CsvExporter) };
  }

  export(kind: string) {
    return this.exporters[kind]?.format ?? "unknown";
  }
}

@Module({ providers: [PdfExporter, CsvExporter, ExportService] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const service = app.get(ExportService);
console.log(service.export("pdf"), service.export("csv"), service.export("xml"));
await app.close();
```

```text
▶ pdf csv unknown
```

За замовчуванням `get()` шукає **в поточному модулі** (`strict: true`). Щоб знайти провайдер у будь-якому модулі, передають `{ strict: false }`:

```ts
import { Injectable, Module } from "@nestjs/common";
import { ModuleRef, NestFactory } from "@nestjs/core";

@Injectable()
class Mailer {
  name = "mailer";
}
@Module({ providers: [Mailer] })
class MailModule {}

@Injectable()
class Locator {
  constructor(readonly moduleRef: ModuleRef) {}
}
@Module({ imports: [MailModule], providers: [Locator] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const ref = app.get(Locator).moduleRef;
try {
  ref.get(Mailer);
} catch (e) {
  console.log((e as Error).constructor.name);
}
console.log(ref.get(Mailer, { strict: false }).name);
await app.close();
```

```text
▶ UnknownElementException
▶ mailer
```

`Mailer` навіть не експортовано, але `strict: false` його знаходить: `ModuleRef` обходить інкапсуляцію модулів. Користуйтеся цим рідко — це «чорний хід» повз явні залежності.

### `resolve()`: scoped-провайдери

Для транзієнтних і request-scoped провайдерів — асинхронний `resolve()`. Кожен виклик створює **нове піддерево** з власним ідентифікатором контексту, тому дає новий екземпляр. Щоб кілька викликів поділили одне піддерево, передають спільний `contextId`:

```ts
import { Injectable, Module, Scope } from "@nestjs/common";
import { ContextIdFactory, ModuleRef, NestFactory } from "@nestjs/core";

@Injectable({ scope: Scope.TRANSIENT })
class Draft {}

@Injectable({ scope: Scope.REQUEST })
class UnitOfWork {}

@Module({ providers: [Draft, UnitOfWork] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const moduleRef = app.get(ModuleRef);

const [d1, d2] = await Promise.all([moduleRef.resolve(Draft), moduleRef.resolve(Draft)]);
console.log("transient, no context:", d1 === d2);

const contextId = ContextIdFactory.create();
const [u1, u2] = await Promise.all([moduleRef.resolve(UnitOfWork, contextId), moduleRef.resolve(UnitOfWork, contextId)]);
console.log("request, same context:", u1 === u2);

const [t1, t2] = await Promise.all([moduleRef.resolve(Draft, contextId), moduleRef.resolve(Draft, contextId)]);
console.log("transient, same context:", t1 === t2);
await app.close();
```

```text
▶ transient, no context: false
▶ request, same context: true
▶ transient, same context: true
```

Останній рядок показує, що й транзієнтний провайдер, отриманий через `resolve()` з одним `contextId`, кешується в цьому піддереві: `resolve()` без споживача трактує контекст як ключ.

### Власне піддерево поза HTTP

У воркері черги чи cron-задачі HTTP-запиту немає, але request-scoped провайдер може бути потрібен. Тоді створюють контекст вручну і реєструють «запит» сами:

```ts
import { Inject, Injectable, Module, Scope } from "@nestjs/common";
import { ContextIdFactory, ModuleRef, NestFactory, REQUEST } from "@nestjs/core";

@Injectable({ scope: Scope.REQUEST })
class JobContext {
  constructor(@Inject(REQUEST) readonly request: { jobId: string } | undefined) {}
}

@Module({ providers: [JobContext] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const moduleRef = app.get(ModuleRef);

const plain = await moduleRef.resolve(JobContext, ContextIdFactory.create());
console.log(plain.request);

const contextId = ContextIdFactory.create();
moduleRef.registerRequestByContextId({ jobId: "job-42" }, contextId);
const withRequest = await moduleRef.resolve(JobContext, contextId);
console.log(withRequest.request);
await app.close();
```

```text
▶ undefined
▶ { jobId: 'job-42' }
```

### Поточне піддерево в межах запиту

Якщо request-scoped сервісу треба динамічно дістати інший request-scoped провайдер **того ж запиту**, контекст беруть з об'єкта запиту: `ContextIdFactory.getByRequest(request)`:

```ts
import { Controller, Get, Inject, Injectable, Module, Scope } from "@nestjs/common";
import { ContextIdFactory, ModuleRef, REQUEST } from "@nestjs/core";

let created = 0;

@Injectable({ scope: Scope.REQUEST })
class RequestCache {
  readonly id = ++created;
}

@Controller()
class AppController {
  constructor(
    private readonly moduleRef: ModuleRef,
    private readonly cache: RequestCache,
    @Inject(REQUEST) private readonly request: object,
  ) {}

  @Get()
  async handle() {
    const current = await this.moduleRef.resolve(RequestCache, ContextIdFactory.getByRequest(this.request));
    const fresh = await this.moduleRef.resolve(RequestCache);
    return { injected: this.cache.id, sameTree: current === this.cache, newTree: fresh === this.cache };
  }
}

@Module({ controllers: [AppController], providers: [RequestCache] })
class AppModule {}
```

```text
GET /
→ 200 {"injected":1,"sameTree":true,"newTree":false}
```

### `create()`: екземпляр незареєстрованого класу

`moduleRef.create(Class)` створює екземпляр класу, якого **немає** серед провайдерів, але з усіма його залежностями з контейнера. Кожен виклик — новий екземпляр. Так роблять «стратегії на вимогу»:

```ts
import { Injectable, Module, Type } from "@nestjs/common";
import { ModuleRef, NestFactory } from "@nestjs/core";

interface PaymentGateway {
  pay(): string;
}

@Injectable()
class Clock {
  now() {
    return "2026-12-05T10:00:00Z";
  }
}

@Injectable()
class StripeGateway implements PaymentGateway {
  constructor(private readonly clock: Clock) {}
  pay() {
    return `stripe @ ${this.clock.now()}`;
  }
}

@Injectable()
class PaypalGateway implements PaymentGateway {
  constructor(private readonly clock: Clock) {}
  pay() {
    return `paypal @ ${this.clock.now()}`;
  }
}

const gateways: Record<string, Type<PaymentGateway>> = { stripe: StripeGateway, paypal: PaypalGateway };

@Module({ providers: [Clock] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const moduleRef = app.get(ModuleRef);
for (const name of ["stripe", "paypal"]) {
  const gateway = await moduleRef.create(gateways[name]);
  console.log(gateway.pay());
}
await app.close();
```

```text
▶ stripe @ 2026-12-05T10:00:00Z
▶ paypal @ 2026-12-05T10:00:00Z
```

Шлюзи не зареєстровані в `providers`, але `@Injectable()` над ними потрібен: без декоратора TypeScript не згенерує метадані типів параметрів конструктора, і Nest не знатиме, що інжектити.

---

## Кілька способів зрозуміти

Ключовий приклад — `RequestCounter` з `Scope.REQUEST`, двічі інжектований у контролер.

**1. Як час життя об'єкта.** `DEFAULT` живе стільки, скільки застосунок; `REQUEST` — скільки запит; `TRANSIENT` — скільки його споживач. Обираючи область, ви відповідаєте на питання «до чого прив'язаний стан цього об'єкта?».

**2. Як ключ кешу контейнера.** Контейнер кешує екземпляри. Для одинака ключ — лише токен; для `REQUEST` — пара (токен, id контексту запиту); для `TRANSIENT` — (токен, споживач, контекст). Тому два інжекти `RequestCounter` в одному запиті дають один об'єкт (однаковий ключ), а в різних запитах — різні.

**3. Як «зараження» графа.** Request scope поширюється вгору: щоб передати споживачу новий екземпляр на кожен запит, споживача теж треба створювати на кожен запит. Транзієнтність не поширюється: споживач отримує свій екземпляр один раз і далі живе як одинак.

**4. Як альтернативу явному передаванню.** Request-scoped провайдер і `AsyncLocalStorage` вирішують одну задачу: зробити дані запиту доступними глибоко в коді без протягування через аргументи. Перший робить це, перестворюючи об'єкти; другий — прив'язуючи сховище до асинхронного ланцюжка, без нових об'єктів. Третій варіант, найпростіший і найпрозоріший, — просто передати значення аргументом.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| Дані запиту в полі одинака | запити перезаписують одне одного після `await` | аргументи, `AsyncLocalStorage` або `Scope.REQUEST` |
| Request-scoped логер, який інжектять усюди | пів застосунку стає request-scoped, падає продуктивність | транзієнтний логер + `AsyncLocalStorage` для id запиту |
| `app.get(RequestScoped)` | `InvalidClassScopeException` | `await app.resolve(...)` |
| Очікувати `onModuleInit` у request-scoped провайдері | хук не викликається | ініціалізація в конструкторі або одинак |
| Request-scoped залежність у стратегії Passport, cron-задачі | компонент перестає працювати як одинак | `ModuleRef.resolve` з власним `contextId` або ALS |
| `resolve()` двічі без `contextId` і очікування того самого екземпляра | два різні піддерева | спільний `ContextIdFactory.create()` або `getByRequest` |
| Чекати, що `TRANSIENT` зробить споживача транзієнтним | споживач лишається одинаком | позначити споживача явно |
| `moduleRef.get(X, { strict: false })` як звичний спосіб | прихованi залежності, обхід інкапсуляції | інжекція через конструктор і `exports` |
| Durable-дерева для тисяч орендарів | `Map` контекстів росте без меж | durable лише для обмеженої кількості груп |

## Шпаргалка

```ts
@Injectable({ scope: Scope.REQUEST })
@Injectable({ scope: Scope.TRANSIENT })
@Injectable({ scope: Scope.REQUEST, durable: true })
@Controller({ path: "cats", scope: Scope.REQUEST })
{ provide: TOKEN, useClass: X, scope: Scope.TRANSIENT }

constructor(@Inject(REQUEST) request: Request) {}
constructor(@Inject(INQUIRER) parent: object) {}

moduleRef.get(Token);
moduleRef.get(Token, { strict: false });
await moduleRef.resolve(Token);
await moduleRef.resolve(Token, contextId);
await moduleRef.create(UnregisteredClass);
const contextId = ContextIdFactory.create();
ContextIdFactory.getByRequest(request);
moduleRef.registerRequestByContextId(request, contextId);
ContextIdFactory.apply(new TenantStrategy());

await app.resolve(RequestScoped);
als.run(store, () => next());
als.getStore();
```

## Задачі для закріплення

### Рівень 1. Області видимості

**1.** Що надрукує програма?

```ts
import { Injectable, Module, Scope } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

let created = 0;

@Injectable({ scope: Scope.TRANSIENT })
class Helper {
  constructor() {
    created++;
  }
}

@Injectable()
class A {
  constructor(readonly h1: Helper, readonly h2: Helper) {}
}

@Injectable()
class B {
  constructor(readonly h: Helper) {}
}

@Module({ providers: [Helper, A, B] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const a = app.get(A);
console.log(created, a.h1 === a.h2, a.h1 === app.get(B).h);
await app.close();
```

**2.** Що надрукує програма? Один і той самий одинак-сервіс у двох запитах.

```ts
import { Controller, Get, Injectable, Module } from "@nestjs/common";

let created = 0;

@Injectable()
class Counter {
  readonly id = ++created;
  hits = 0;
}

@Controller()
class AppController {
  constructor(private readonly counter: Counter) {}

  @Get()
  handle() {
    return { id: this.counter.id, hits: ++this.counter.hits };
  }
}

@Module({ controllers: [AppController], providers: [Counter] })
class AppModule {}
```

```http
GET /
GET /
```

**3.** Що надрукує програма? Те саме, але `Counter` request-scoped.

```ts
import { Controller, Get, Injectable, Module, Scope } from "@nestjs/common";

let created = 0;

@Injectable({ scope: Scope.REQUEST })
class Counter {
  readonly id = ++created;
  hits = 0;
}

@Controller()
class AppController {
  constructor(private readonly counter: Counter) {}

  @Get()
  handle() {
    return { id: this.counter.id, hits: ++this.counter.hits };
  }
}

@Module({ controllers: [AppController], providers: [Counter] })
class AppModule {}
```

```http
GET /
GET /
```

**4.** Що надрукує програма? Скільки разів створено контролер?

```ts
import { Controller, Get, Injectable, Module, Scope } from "@nestjs/common";

let controllers = 0;

@Injectable({ scope: Scope.REQUEST })
class RequestScoped {}

@Injectable()
class Middle {
  constructor(readonly inner: RequestScoped) {}
}

@Controller()
class AppController {
  constructor(readonly middle: Middle) {
    controllers++;
  }

  @Get()
  handle() {
    return { controllers };
  }
}

@Module({ controllers: [AppController], providers: [Middle, RequestScoped] })
class AppModule {}
```

```http
GET /
GET /
GET /
```

**5.** Що надрукує програма? Контролер залежить від транзієнтного провайдера.

```ts
import { Controller, Get, Injectable, Module, Scope } from "@nestjs/common";

let controllers = 0;
let helpers = 0;

@Injectable({ scope: Scope.TRANSIENT })
class Helper {
  constructor() {
    helpers++;
  }
}

@Controller()
class AppController {
  constructor(readonly helper: Helper) {
    controllers++;
  }

  @Get()
  handle() {
    return { controllers, helpers };
  }
}

@Module({ controllers: [AppController], providers: [Helper] })
class AppModule {}
```

```http
GET /
GET /
```

**6.** Що надрукує програма? `app.get()` для транзієнтного провайдера.

```ts
import { Injectable, Module, Scope } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable({ scope: Scope.TRANSIENT })
class Tmp {}

@Module({ providers: [Tmp] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
try {
  app.get(Tmp);
  console.log("got it");
} catch (e) {
  console.log((e as Error).constructor.name);
}
await app.close();
```

**7.** Що надрукує програма? Хуки життєвого циклу і request scope.

```ts
import { Controller, Get, Injectable, Module, OnModuleInit, Scope } from "@nestjs/common";

@Injectable({ scope: Scope.REQUEST })
class PerRequest implements OnModuleInit {
  ready = false;
  onModuleInit() {
    this.ready = true;
    console.log("PerRequest init");
  }
}

@Injectable()
class Singleton implements OnModuleInit {
  onModuleInit() {
    console.log("Singleton init");
  }
}

@Controller()
class AppController {
  constructor(private readonly perRequest: PerRequest, readonly singleton: Singleton) {}

  @Get()
  handle() {
    return { ready: this.perRequest.ready };
  }
}

@Module({ controllers: [AppController], providers: [PerRequest, Singleton] })
class AppModule {}
```

```http
GET /
```

**8.** Що надрукує програма? Розгорнута форма провайдера з `scope`.

```ts
import { Inject, Injectable, Module, Scope } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

let n = 0;

@Injectable()
class A {
  constructor(@Inject("ID") readonly id: number) {}
}

@Injectable()
class B {
  constructor(@Inject("ID") readonly id: number) {}
}

@Module({ providers: [{ provide: "ID", useFactory: () => ++n, scope: Scope.TRANSIENT }, A, B] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(A).id, app.get(B).id);
await app.close();
```

**9.** Що надрукує програма? Request-scoped контролер.

```ts
import { Controller, Get, Module, Scope } from "@nestjs/common";

let created = 0;

@Controller({ path: "items", scope: Scope.REQUEST })
class ItemsController {
  private readonly id = ++created;

  @Get()
  list() {
    return { controllerInstance: this.id };
  }
}

@Module({ controllers: [ItemsController] })
class AppModule {}
```

```http
GET /items
GET /items
```

**10.** Чому в Node.js одинаки зі спільним станом безпечні, а в багатопотокових серверах — ні? Що все ж може піти не так у Node.js?

**11.** Що надрукує програма? Транзієнтний провайдер у request-scoped контролері.

```ts
import { Controller, Get, Injectable, Module, Scope } from "@nestjs/common";

let helpers = 0;

@Injectable({ scope: Scope.TRANSIENT })
class Helper {
  constructor() {
    helpers++;
  }
}

@Controller({ scope: Scope.REQUEST })
class AppController {
  constructor(readonly helper: Helper) {}

  @Get()
  handle() {
    return { helpers };
  }
}

@Module({ controllers: [AppController], providers: [Helper] })
class AppModule {}
```

```http
GET /
GET /
```

**12.** Що надрукує програма? Одинак-залежність request-scoped провайдера.

```ts
import { Injectable, Module, Scope } from "@nestjs/common";
import { ModuleRef, NestFactory } from "@nestjs/core";

@Injectable()
class Pool {}

@Injectable({ scope: Scope.REQUEST })
class Session {
  constructor(readonly pool: Pool) {}
}

@Module({ providers: [Pool, Session] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const ref = app.get(ModuleRef);
const s1 = await ref.resolve(Session);
const s2 = await ref.resolve(Session);
console.log(s1 === s2, s1.pool === s2.pool, s1.pool === app.get(Pool));
await app.close();
```

### Рівень 2. `REQUEST`, `INQUIRER` і `AsyncLocalStorage`

**13.** Що надрукує програма? Сервіс без явної області інжектить `REQUEST`.

```ts
import { Controller, Get, Inject, Injectable, Module } from "@nestjs/common";
import { REQUEST } from "@nestjs/core";

let created = 0;

@Injectable()
class LocaleService {
  readonly id = ++created;
  constructor(@Inject(REQUEST) private readonly request: { headers: Record<string, string> }) {}
  locale() {
    return this.request.headers["accept-language"] ?? "en";
  }
}

@Controller()
class AppController {
  constructor(private readonly locale: LocaleService) {}

  @Get()
  handle() {
    return { locale: this.locale.locale(), instance: this.locale.id };
  }
}

@Module({ controllers: [AppController], providers: [LocaleService] })
class AppModule {}
```

```http
GET /
Accept-Language: uk
GET /
```

**14.** Що надрукує програма? `REQUEST` у сервісі, який створено через `app.resolve()` без HTTP.

```ts
import { Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory, REQUEST } from "@nestjs/core";

@Injectable()
class NeedsRequest {
  constructor(@Inject(REQUEST) readonly request: unknown) {}
}

@Module({ providers: [NeedsRequest] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const service = await app.resolve(NeedsRequest);
console.log(service.request);
await app.close();
```

**15.** Що надрукує програма? `INQUIRER` для двох споживачів.

```ts
import { Inject, Injectable, Module, Scope } from "@nestjs/common";
import { INQUIRER, NestFactory } from "@nestjs/core";

@Injectable({ scope: Scope.TRANSIENT })
class Tagger {
  constructor(@Inject(INQUIRER) private readonly parent: object) {}
  tag(s: string) {
    return `[${this.parent.constructor.name}] ${s}`;
  }
}

@Injectable()
class Billing {
  constructor(readonly tagger: Tagger) {}
}

@Injectable()
class Shipping {
  constructor(readonly tagger: Tagger) {}
}

@Module({ providers: [Tagger, Billing, Shipping] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(Billing).tagger.tag("invoice"), "|", app.get(Shipping).tagger.tag("label"));
await app.close();
```

**16.** Що надрукує програма? `AsyncLocalStorage` поза `run()`.

```ts
import { AsyncLocalStorage } from "node:async_hooks";

const als = new AsyncLocalStorage<{ user: string }>();

function current() {
  return als.getStore()?.user ?? "nobody";
}

console.log(current());
als.run({ user: "ann" }, async () => {
  await new Promise((resolve) => setTimeout(resolve, 5));
  console.log(current());
});
console.log(current());
await new Promise((resolve) => setTimeout(resolve, 20));
```

**17.** Що надрукує програма? Паралельні запити з `AsyncLocalStorage`.

```ts
import { AsyncLocalStorage } from "node:async_hooks";
import { Controller, Get, Injectable, MiddlewareConsumer, Module, NestModule, Query } from "@nestjs/common";

const als = new AsyncLocalStorage<{ user: string }>();

@Injectable()
class GreetingService {
  async greet(delayMs: number) {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    return `Hello, ${als.getStore()?.user}`;
  }
}

@Controller()
class AppController {
  constructor(private readonly greeting: GreetingService) {}

  @Get("greet")
  greet(@Query("delay") delay: string) {
    return this.greeting.greet(Number(delay));
  }
}

@Module({ controllers: [AppController], providers: [GreetingService] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply((req: any, _res: any, next: () => void) => als.run({ user: req.query.user }, () => next())).forRoutes("*path");
  }
}
```

```http
GET /greet?user=ann&delay=50
GET /greet?user=bob&delay=10
```

**18.** Перепишіть `GreetingService` з §1 так, щоб він залишився одинаком, але паралельні запити не змішувалися, без `AsyncLocalStorage` і без request scope.

**19.** Напишіть request-scoped сервіс `RequestIdService` з полем `id`, яке береться з заголовка `x-request-id` (через `REQUEST`), а якщо його немає — `"none"`. Контролер на `GET /id` повертає `{ id }`.

**20.** У застосунку є `LoggerService`, який інжектять у 40 сервісів. Хтось зробив його `Scope.REQUEST`, щоб додавати id запиту до кожного рядка. Що станеться і як зробити краще?

**21.** Що надрукує програма? Транзієнтний провайдер, що інжектить request-scoped.

```ts
import { Controller, Get, Injectable, Module, Scope } from "@nestjs/common";

let controllers = 0;

@Injectable({ scope: Scope.REQUEST })
class Ctx {}

@Injectable({ scope: Scope.TRANSIENT })
class Helper {
  constructor(readonly ctx: Ctx) {}
}

@Controller()
class AppController {
  constructor(readonly helper: Helper) {
    controllers++;
  }

  @Get()
  handle() {
    return { controllers };
  }
}

@Module({ controllers: [AppController], providers: [Ctx, Helper] })
class AppModule {}
```

```http
GET /
GET /
```

**22.** Напишіть middleware-функцію в `AppModule.configure`, яка кладе в `AsyncLocalStorage` об'єкт `{ requestId }` з заголовка `x-request-id` (або `"generated"`, якщо його немає), і одинак-сервіс `Audit` з методом `who()`, що повертає `requestId` зі сховища. Контролер на `GET /audit` після `await` затримки 10 мс повертає `audit.who()`.

**23.** Durable-провайдер `A` залежить від durable `B` і від звичайного request-scoped `C`. Чи буде `A` durable? Що визначає durability неявно request-scoped провайдера?

### Рівень 3. `ModuleRef`

**24.** Що надрукує програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { ModuleRef, NestFactory } from "@nestjs/core";

@Injectable()
class Dep {
  value = 42;
}

@Injectable()
class Consumer {
  constructor(private readonly moduleRef: ModuleRef) {}
  read() {
    return this.moduleRef.get(Dep).value;
  }
}

@Module({ providers: [Dep, Consumer] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(Consumer).read());
await app.close();
```

**25.** Що станеться? `moduleRef.get()` для провайдера з іншого (експортованого й імпортованого!) модуля.

```ts
import { Injectable, Module } from "@nestjs/common";
import { ModuleRef, NestFactory } from "@nestjs/core";

@Injectable()
class Shared {
  value = "shared";
}
@Module({ providers: [Shared], exports: [Shared] })
class SharedModule {}

@Injectable()
class Consumer {
  constructor(private readonly moduleRef: ModuleRef) {}
  read() {
    try {
      return this.moduleRef.get(Shared).value;
    } catch (e) {
      return (e as Error).constructor.name;
    }
  }
}

@Module({ imports: [SharedModule], providers: [Consumer] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(Consumer).read());
await app.close();
```

**26.** Що надрукує програма? `ModuleRef` інжектовано в провайдер іншого модуля.

```ts
import { Injectable, Module } from "@nestjs/common";
import { ModuleRef, NestFactory } from "@nestjs/core";

@Injectable()
class Token {
  owner = "app";
}

@Injectable()
class Reader {
  constructor(readonly moduleRef: ModuleRef) {}
}
@Module({ providers: [Reader], exports: [Reader] })
class ReaderModule {}

@Module({ imports: [ReaderModule], providers: [Token] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const ref = app.get(Reader).moduleRef;
for (const strict of [true, false]) {
  try {
    console.log(strict, ref.get(Token, { strict }).owner);
  } catch (e) {
    console.log(strict, (e as Error).constructor.name);
  }
}
await app.close();
```

**27.** Що станеться? `moduleRef.get()` для request-scoped провайдера.

```ts
import { Injectable, Module, Scope } from "@nestjs/common";
import { ModuleRef, NestFactory } from "@nestjs/core";

@Injectable({ scope: Scope.REQUEST })
class Scoped {}

@Module({ providers: [Scoped] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
try {
  app.get(ModuleRef).get(Scoped);
} catch (e) {
  console.log((e as Error).constructor.name);
}
await app.close();
```

**28.** Що надрукує програма? `resolve()` для одинака.

```ts
import { Injectable, Module } from "@nestjs/common";
import { ModuleRef, NestFactory } from "@nestjs/core";

@Injectable()
class Single {}

@Module({ providers: [Single] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const ref = app.get(ModuleRef);
const a = await ref.resolve(Single);
const b = await ref.resolve(Single);
console.log(a === b, a === app.get(Single));
await app.close();
```

**29.** Що надрукує програма? Транзієнтний провайдер через `resolve()`.

```ts
import { Injectable, Module, Scope } from "@nestjs/common";
import { ContextIdFactory, ModuleRef, NestFactory } from "@nestjs/core";

@Injectable({ scope: Scope.TRANSIENT })
class T {}

@Module({ providers: [T] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const ref = app.get(ModuleRef);
const c1 = ContextIdFactory.create();
const c2 = ContextIdFactory.create();
const x = await ref.resolve(T, c1);
const y = await ref.resolve(T, c1);
const z = await ref.resolve(T, c2);
console.log(x === y, x === z);
await app.close();
```

**30.** Що надрукує програма? Request-scoped провайдер з залежністю в одному і різних контекстах.

```ts
import { Injectable, Module, Scope } from "@nestjs/common";
import { ContextIdFactory, ModuleRef, NestFactory } from "@nestjs/core";

@Injectable({ scope: Scope.REQUEST })
class Tx {}

@Injectable({ scope: Scope.REQUEST })
class UsersRepo {
  constructor(readonly tx: Tx) {}
}

@Injectable({ scope: Scope.REQUEST })
class OrdersRepo {
  constructor(readonly tx: Tx) {}
}

@Module({ providers: [Tx, UsersRepo, OrdersRepo] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const ref = app.get(ModuleRef);
const ctx = ContextIdFactory.create();
const users = await ref.resolve(UsersRepo, ctx);
const orders = await ref.resolve(OrdersRepo, ctx);
const otherOrders = await ref.resolve(OrdersRepo);
console.log(users.tx === orders.tx, users.tx === otherOrders.tx);
await app.close();
```

**31.** Що надрукує програма? `create()` двічі.

```ts
import { Injectable, Module } from "@nestjs/common";
import { ModuleRef, NestFactory } from "@nestjs/core";

@Injectable()
class Config {
  env = "test";
}

@Injectable()
class Job {
  constructor(readonly config: Config) {}
}

@Module({ providers: [Config] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const ref = app.get(ModuleRef);
const j1 = await ref.create(Job);
const j2 = await ref.create(Job);
console.log(j1.config.env, j1 === j2, j1.config === j2.config);
try {
  app.get(Job);
} catch (e) {
  console.log((e as Error).constructor.name);
}
await app.close();
```

**32.** Що надрукує програма? `registerRequestByContextId` і провайдер, що використовує `REQUEST`.

```ts
import { Inject, Injectable, Module } from "@nestjs/common";
import { ContextIdFactory, ModuleRef, NestFactory, REQUEST } from "@nestjs/core";

@Injectable()
class CurrentUser {
  constructor(@Inject(REQUEST) private readonly req: { user?: string } | undefined) {}
  name() {
    return this.req?.user ?? "system";
  }
}

@Module({ providers: [CurrentUser] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const ref = app.get(ModuleRef);
const ctx = ContextIdFactory.create();
ref.registerRequestByContextId({ user: "ann" }, ctx);
console.log((await ref.resolve(CurrentUser, ctx)).name(), (await ref.resolve(CurrentUser)).name());
await app.close();
```

**33.** Напишіть сервіс `NotificationService`, який через `ModuleRef` вибирає канал за назвою (`"email"` → `EmailChannel`, `"sms"` → `SmsChannel`; обидва — звичайні провайдери з методом `send(to)`, що повертає рядок `email to <to>` / `sms to <to>`). Невідомий канал → рядок `unknown channel`. Надрукуйте `notify("email", "ann")`, `notify("sms", "bob")`, `notify("push", "eve")`.

**34.** Напишіть «воркер», який обробляє дві задачі `["a", "b"]`. Для кожної задачі створіть окремий контекст, зареєструйте в ньому «запит» `{ jobId }` і через `moduleRef.resolve` отримайте request-scoped `JobLogger` з методом `log(msg)`, що друкує `[<jobId>] <msg>`. Двічі запитайте логер у межах однієї задачі й надрукуйте, чи це той самий екземпляр.

**35.** Чим відрізняються `moduleRef.get()`, `moduleRef.resolve()` і `moduleRef.create()`?

**36.** Чому `ModuleRef` вважають «чорним ходом» і коли його використання виправдане?

### Рівень 4. Durable і проєктування

**37.** Що надрукує програма? Стратегія групує запити за заголовком, провайдер — durable.

```ts
import { Controller, Get, Injectable, Module, Scope } from "@nestjs/common";
import { ContextId, ContextIdFactory, ContextIdStrategy, HostComponentInfo } from "@nestjs/core";

const groups = new Map<string, ContextId>();

class ByRegion implements ContextIdStrategy {
  attach(contextId: ContextId, request: any) {
    const region = request.headers["x-region"] ?? "eu";
    if (!groups.has(region)) groups.set(region, ContextIdFactory.create());
    return (info: HostComponentInfo) => (info.isTreeDurable ? groups.get(region)! : contextId);
  }
}
ContextIdFactory.apply(new ByRegion());

let created = 0;

@Injectable({ scope: Scope.REQUEST, durable: true })
class RegionClient {
  readonly id = ++created;
}

@Controller()
class AppController {
  constructor(private readonly client: RegionClient) {}

  @Get()
  handle() {
    return { client: this.client.id };
  }
}

@Module({ controllers: [AppController], providers: [RegionClient] })
class AppModule {}
```

```http
GET /
X-Region: us
GET /
GET /
X-Region: us
GET /
X-Region: eu
```

**38.** Що надрукує програма? Та сама стратегія, але провайдер не позначено як `durable`.

```ts
import { Controller, Get, Injectable, Module, Scope } from "@nestjs/common";
import { ContextId, ContextIdFactory, ContextIdStrategy, HostComponentInfo } from "@nestjs/core";

const groups = new Map<string, ContextId>();

class ByRegion implements ContextIdStrategy {
  attach(contextId: ContextId, request: any) {
    const region = request.headers["x-region"] ?? "eu";
    if (!groups.has(region)) groups.set(region, ContextIdFactory.create());
    return (info: HostComponentInfo) => (info.isTreeDurable ? groups.get(region)! : contextId);
  }
}
ContextIdFactory.apply(new ByRegion());

let created = 0;

@Injectable({ scope: Scope.REQUEST })
class RegionClient {
  readonly id = ++created;
}

@Controller()
class AppController {
  constructor(private readonly client: RegionClient) {}

  @Get()
  handle() {
    return { client: this.client.id };
  }
}

@Module({ controllers: [AppController], providers: [RegionClient] })
class AppModule {}
```

```http
GET /
X-Region: us
GET /
X-Region: us
```

**39.** Що надрукує програма? `REQUEST` у durable-провайдері, коли стратегія не передає `payload`.

```ts
import { Controller, Get, Inject, Injectable, Module, Scope } from "@nestjs/common";
import { ContextId, ContextIdFactory, ContextIdStrategy, HostComponentInfo, REQUEST } from "@nestjs/core";

const shared = ContextIdFactory.create();

class AllInOne implements ContextIdStrategy {
  attach(contextId: ContextId) {
    return (info: HostComponentInfo) => (info.isTreeDurable ? shared : contextId);
  }
}
ContextIdFactory.apply(new AllInOne());

@Injectable({ scope: Scope.REQUEST, durable: true })
class Durable {
  constructor(@Inject(REQUEST) readonly request: unknown) {}
}

@Controller()
class AppController {
  constructor(private readonly durable: Durable) {}

  @Get()
  handle() {
    return { hasRequest: this.durable.request !== undefined };
  }
}

@Module({ controllers: [AppController], providers: [Durable] })
class AppModule {}
```

```http
GET /
```

**40.** Коли варто обрати durable-провайдери, а коли `AsyncLocalStorage`?

**41.** Що надрукує програма? Request-scoped провайдер в одинаку через `resolve` з `getByRequest` у контролері, який не залежить від request-scoped напряму.

```ts
import { Controller, Get, Injectable, Module, Req, Scope } from "@nestjs/common";
import { ContextIdFactory, ModuleRef } from "@nestjs/core";

let controllers = 0;
let scoped = 0;

@Injectable({ scope: Scope.REQUEST })
class Basket {
  readonly id = ++scoped;
}

@Controller()
class AppController {
  constructor(private readonly moduleRef: ModuleRef) {
    controllers++;
  }

  @Get()
  async handle(@Req() req: object) {
    const ctx = ContextIdFactory.getByRequest(req);
    const a = await this.moduleRef.resolve(Basket, ctx);
    const b = await this.moduleRef.resolve(Basket, ctx);
    return { controllers, basket: a.id, same: a === b };
  }
}

@Module({ controllers: [AppController], providers: [Basket] })
class AppModule {}
```

```http
GET /
GET /
```

**42.** Що надрукує програма? Одинак, що отримує транзієнтний провайдер через `resolve` у `onModuleInit`.

```ts
import { Injectable, Module, OnModuleInit, Scope } from "@nestjs/common";
import { ModuleRef, NestFactory } from "@nestjs/core";

let created = 0;

@Injectable({ scope: Scope.TRANSIENT })
class Formatter {
  readonly id = ++created;
}

@Injectable()
class Reports implements OnModuleInit {
  formatter!: Formatter;
  constructor(private readonly moduleRef: ModuleRef, readonly injected: Formatter) {}
  async onModuleInit() {
    this.formatter = await this.moduleRef.resolve(Formatter);
  }
}

@Module({ providers: [Formatter, Reports] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const reports = app.get(Reports);
console.log(reports.injected.id, reports.formatter.id, created);
await app.close();
```

**43.** Що надрукує програма? Два контролери, один з них request-scoped.

```ts
import { Controller, Get, Injectable, Module, Scope } from "@nestjs/common";

const created: Record<string, number> = {};

@Injectable()
class Shared {
  constructor() {
    created.Shared = (created.Shared ?? 0) + 1;
  }
}

@Controller("a")
class AController {
  constructor(readonly shared: Shared) {
    created.A = (created.A ?? 0) + 1;
  }
  @Get()
  get() {
    return created;
  }
}

@Controller({ path: "b", scope: Scope.REQUEST })
class BController {
  constructor(readonly shared: Shared) {
    created.B = (created.B ?? 0) + 1;
  }
  @Get()
  get() {
    return created;
  }
}

@Module({ controllers: [AController, BController], providers: [Shared] })
class AppModule {}
```

```http
GET /a
GET /b
GET /b
```

**44.** Що покаже компілятор? Неіснуюче значення `Scope`.

```ts
import { Injectable, Scope } from "@nestjs/common";

@Injectable({ scope: Scope.SESSION })
class SessionService {}
```

**45.** Напишіть транзієнтний `PrefixedLogger`, який через `INQUIRER` бере ім'я класу-споживача і має метод `log(msg)`, що друкує `<ClassName>: <msg>`. Підключіть його в `UsersService` і `OrdersService`, кожен з яких у методі `run()` логує `"run"`.

**46.** Що надрукує програма? `Scope.DEFAULT` явно.

```ts
import { Injectable, Module, Scope } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable({ scope: Scope.DEFAULT })
class Explicit {}

@Module({ providers: [Explicit] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
console.log(app.get(Explicit) === app.get(Explicit), Scope.DEFAULT, Scope.TRANSIENT, Scope.REQUEST);
await app.close();
```

**47.** Що надрукує програма? Request-scoped провайдер у фабриці.

```ts
import { Controller, Get, Inject, Module, Scope } from "@nestjs/common";
import { REQUEST } from "@nestjs/core";

let calls = 0;

@Controller()
class AppController {
  constructor(@Inject("LANG") private readonly lang: string) {}

  @Get()
  handle() {
    return { lang: this.lang, calls };
  }
}

@Module({
  controllers: [AppController],
  providers: [
    {
      provide: "LANG",
      scope: Scope.REQUEST,
      useFactory: (req: { headers: Record<string, string> }) => {
        calls++;
        return req.headers["accept-language"]?.slice(0, 2) ?? "en";
      },
      inject: [REQUEST],
    },
  ],
})
class AppModule {}
```

```http
GET /
Accept-Language: uk-UA
GET /
```

**48.** Ви робите multi-tenant SaaS на 5 великих клієнтів, у кожного своя база. Запропонуйте, як організувати доступ до правильної бази, порівнявши три варіанти: request-scoped «джерело даних», durable-провайдер, одинак-реєстр з'єднань + `AsyncLocalStorage`.

**49.** Що надрукує програма? Транзієнтний провайдер, який інжектять у два транзієнтні провайдери.

```ts
import { Injectable, Module, Scope } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

let leaf = 0;

@Injectable({ scope: Scope.TRANSIENT })
class Leaf {
  readonly id = ++leaf;
}

@Injectable({ scope: Scope.TRANSIENT })
class Branch {
  constructor(readonly leaf: Leaf) {}
}

@Injectable()
class Root {
  constructor(readonly left: Branch, readonly right: Branch) {}
}

@Module({ providers: [Leaf, Branch, Root] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule);
const root = app.get(Root);
console.log(root.left === root.right, root.left.leaf.id, root.right.leaf.id);
await app.close();
```

**50.** Що надрукує програма? Request-scoped провайдер у двох місцях одного запиту — контролері і сервісі.

```ts
import { Controller, Get, Injectable, Module, Scope } from "@nestjs/common";

let created = 0;

@Injectable({ scope: Scope.REQUEST })
class Ctx {
  readonly id = ++created;
  tags: string[] = [];
}

@Injectable()
class Service {
  constructor(private readonly ctx: Ctx) {}
  work() {
    this.ctx.tags.push("service");
  }
}

@Controller()
class AppController {
  constructor(private readonly ctx: Ctx, private readonly service: Service) {}

  @Get()
  handle() {
    this.ctx.tags.push("controller");
    this.service.work();
    return this.ctx;
  }
}

@Module({ controllers: [AppController], providers: [Ctx, Service] })
class AppModule {}
```

```http
GET /
GET /
```

### Відповіді

1. `▶ 2 true false`

2. Результат:

   ```text
   GET /
   → 200 {"id":1,"hits":1}
   GET /
   → 200 {"id":1,"hits":2}
   ```

3. Результат:

   ```text
   GET /
   → 200 {"id":1,"hits":1}
   GET /
   → 200 {"id":2,"hits":1}
   ```

4. Результат:

   ```text
   GET /
   → 200 {"controllers":1}
   GET /
   → 200 {"controllers":2}
   GET /
   → 200 {"controllers":3}
   ```
   Область спливає через проміжний `Middle`: він залежить від request-scoped провайдера, тому сам стає request-scoped, а за ним і контролер.

5. Результат:

   ```text
   GET /
   → 200 {"controllers":1,"helpers":1}
   GET /
   → 200 {"controllers":1,"helpers":1}
   ```

6. `▶ InvalidClassScopeException`

7. Результат:

   ```text
   ▶ Singleton init
   GET /
   → 200 {"ready":false}
   ```

8. `▶ 1 2`. `scope` працює для будь-якої форми провайдера — тут фабрика викликається окремо для кожного споживача.

9. Результат:

   ```text
   GET /items
   → 200 {"controllerInstance":1}
   GET /items
   → 200 {"controllerInstance":2}
   ```

10. JavaScript у Node.js виконується в одному потоці, тож два запити ніколи не змінюють об'єкт одночасно: між рядками коду без `await` ніхто не втрутиться, гонок «посеред інструкції» немає. Проблема виникає, коли стан **конкретного запиту** зберігають у полі спільного об'єкта, а потім робиться `await`: поки перший запит чекає, другий перезаписує поле, і перший продовжує з чужими даними. Тому одинаки мають тримати лише спільний стан (з'єднання, кеш конфігурації), а дані запиту — в аргументах, `AsyncLocalStorage` або request-scoped провайдерах.

11. Результат:

   ```text
   GET /
   → 200 {"helpers":1}
   GET /
   → 200 {"helpers":2}
   ```
   Транзієнтний екземпляр належить споживачу. Споживач створюється на кожен запит, тож і `Helper` — теж.

12. `▶ false true true`. Нові піддерева створюють лише scoped-провайдери; одинаки в них підставляються ті самі, що й у застосунку.

13. Результат:

   ```text
   GET /
   Accept-Language: uk
   → 200 {"locale":"uk","instance":1}
   GET /
   → 200 {"locale":"en","instance":2}
   ```

14. `▶ undefined`

15. `▶ [Billing] invoice | [Shipping] label`

16. Результат:

   ```text
   ▶ nobody
   ▶ nobody
   ▶ ann
   ```
   Сховище видно лише коду, запущеному всередині `run()` (зокрема після `await` у ньому). Рядок після виклику `run()` вже поза ним.

17. Результат:

   ```text
   GET /greet?user=ann&delay=50
   → 200 Hello, ann
   GET /greet?user=bob&delay=10
   → 200 Hello, bob
   ```
   На відміну від поля одинака з §1, кожен асинхронний ланцюжок бачить своє сховище, тому паралельні запити не змішуються.

18. Один з розв'язків:

   ```ts
   import { Controller, Get, Injectable, Module, Query } from "@nestjs/common";
   
   @Injectable()
   class GreetingService {
     async greet(user: string, delayMs: number) {
       await new Promise((resolve) => setTimeout(resolve, delayMs));
       return `Hello, ${user}`;
     }
   }
   
   @Controller()
   class AppController {
     constructor(private readonly greeting: GreetingService) {}
   
     @Get("greet")
     greet(@Query("user") user: string, @Query("delay") delay: string) {
       return this.greeting.greet(user, Number(delay));
     }
   }
   
   @Module({ controllers: [AppController], providers: [GreetingService] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /greet?user=ann&delay=50
   → 200 Hello, ann
   GET /greet?user=bob&delay=10
   → 200 Hello, bob
   ```

19. Один з розв'язків:

   ```ts
   import { Controller, Get, Inject, Injectable, Module, Scope } from "@nestjs/common";
   import { REQUEST } from "@nestjs/core";
   
   @Injectable({ scope: Scope.REQUEST })
   class RequestIdService {
     readonly id: string;
     constructor(@Inject(REQUEST) request: { headers: Record<string, string | undefined> }) {
       this.id = request.headers["x-request-id"] ?? "none";
     }
   }
   
   @Controller()
   class AppController {
     constructor(private readonly requestId: RequestIdService) {}
   
     @Get("id")
     id() {
       return { id: this.requestId.id };
     }
   }
   
   @Module({ controllers: [AppController], providers: [RequestIdService] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /id
   X-Request-Id: abc-123
   → 200 {"id":"abc-123"}
   GET /id
   → 200 {"id":"none"}
   ```

20. Request scope спливає: усі 40 сервісів, а за ними й контролери, стануть request-scoped і створюватимуться на кожен запит — зросте затримка й навантаження на збирач сміття, перестануть викликатися `onModuleInit` у цих сервісах, зламаються компоненти, що мусять бути одинаками (cron, черги, Passport). Краще залишити логер одинаком (або транзієнтним — для контексту класу), а id запиту класти в `AsyncLocalStorage` у middleware і читати з нього в логері.

21. Результат:

   ```text
   GET /
   → 200 {"controllers":1}
   GET /
   → 200 {"controllers":2}
   ```
   Транзієнтність сама не спливає, але request scope спливає крізь будь-які проміжні ланки: `Helper` залежить від `Ctx`, тож контролер теж став request-scoped.

22. Один з розв'язків:

   ```ts
   import { AsyncLocalStorage } from "node:async_hooks";
   import { Controller, Get, Injectable, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
   
   const storage = new AsyncLocalStorage<{ requestId: string }>();
   
   @Injectable()
   class Audit {
     who() {
       return storage.getStore()?.requestId;
     }
   }
   
   @Controller()
   class AppController {
     constructor(private readonly audit: Audit) {}
   
     @Get("audit")
     async get() {
       await new Promise((resolve) => setTimeout(resolve, 10));
       return this.audit.who();
     }
   }
   
   @Module({ controllers: [AppController], providers: [Audit] })
   class AppModule implements NestModule {
     configure(consumer: MiddlewareConsumer) {
       consumer
         .apply((req: any, _res: any, next: () => void) => storage.run({ requestId: req.headers["x-request-id"] ?? "generated" }, () => next()))
         .forRoutes("*path");
     }
   }
   ```

   Перевірка:

   ```text
   GET /audit
   X-Request-Id: r-1
   → 200 r-1
   GET /audit
   → 200 generated
   ```

23. Ні. Провайдер, який став request-scoped неявно (через залежності), успадковує durability від них: він durable лише тоді, коли **всі** його request-scoped залежності durable. Тут `C` не durable, тому `A` перестворюється на кожен запит. Прапорець `durable` Nest читає лише в провайдерів, явно оголошених зі `Scope.REQUEST`.

24. `▶ 42`

25. `▶ UnknownElementException`. `strict: true` означає «лише провайдери, зареєстровані в цьому модулі». Імпортовані провайдери в нього не входять, навіть якщо їх можна інжектити через конструктор.

26. Результат:

   ```text
   ▶ true UnknownElementException
   ▶ false app
   ```
   `ModuleRef` — посилання на модуль **того провайдера, куди його інжектовано** (`ReaderModule`), а не на кореневий модуль.

27. `▶ InvalidClassScopeException`

28. `▶ true true`. Для одинака `resolve()` просто повертає вже створений екземпляр — нових піддерев не потрібно.

29. `▶ true false`

30. `▶ true false`. Спільний `contextId` — це «один запит»: усі request-scoped провайдери в ньому діляться екземплярами, як `Tx` у транзакції. Так роблять одиницю роботи у воркерах без HTTP.

31. Результат:

   ```text
   ▶ test false true
   ▶ UnknownElementException
   ```

32. `▶ ann system`

33. Один з розв'язків:

   ```ts
   import { Injectable, Module } from "@nestjs/common";
   import { ModuleRef, NestFactory } from "@nestjs/core";
   
   @Injectable()
   class EmailChannel {
     send(to: string) {
       return `email to ${to}`;
     }
   }
   
   @Injectable()
   class SmsChannel {
     send(to: string) {
       return `sms to ${to}`;
     }
   }
   
   const channels: Record<string, new (...args: any[]) => { send(to: string): string }> = { email: EmailChannel, sms: SmsChannel };
   
   @Injectable()
   class NotificationService {
     constructor(private readonly moduleRef: ModuleRef) {}
     notify(channel: string, to: string) {
       const type = channels[channel];
       return type ? this.moduleRef.get(type).send(to) : "unknown channel";
     }
   }
   
   @Module({ providers: [EmailChannel, SmsChannel, NotificationService] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule);
   const service = app.get(NotificationService);
   console.log(service.notify("email", "ann"));
   console.log(service.notify("sms", "bob"));
   console.log(service.notify("push", "eve"));
   await app.close();
   ```

34. Один з розв'язків:

   ```ts
   import { Inject, Injectable, Module, Scope } from "@nestjs/common";
   import { ContextIdFactory, ModuleRef, NestFactory, REQUEST } from "@nestjs/core";
   
   @Injectable({ scope: Scope.REQUEST })
   class JobLogger {
     constructor(@Inject(REQUEST) private readonly job: { jobId: string }) {}
     log(msg: string) {
       console.log(`[${this.job.jobId}] ${msg}`);
     }
   }
   
   @Module({ providers: [JobLogger] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule);
   const moduleRef = app.get(ModuleRef);
   for (const jobId of ["a", "b"]) {
     const contextId = ContextIdFactory.create();
     moduleRef.registerRequestByContextId({ jobId }, contextId);
     const first = await moduleRef.resolve(JobLogger, contextId);
     const second = await moduleRef.resolve(JobLogger, contextId);
     first.log("started");
     second.log(`same logger: ${first === second}`);
   }
   await app.close();
   ```

35. `get()` синхронно повертає вже створений **одинак** (контролер, провайдер, ін'єктабл) за токеном; для scoped-провайдерів кидає виняток. `resolve()` асинхронний і працює для будь-якої області: для одинака повертає його, для request-scoped/транзієнтного створює екземпляр у піддереві з вказаним `contextId` (без нього — в новому піддереві). `create()` створює новий екземпляр класу, який **не зареєстрований** провайдером, підставляючи його залежності з контейнера; кожен виклик — новий об'єкт.

36. Залежності, отримані через `moduleRef.get()`, не видно в конструкторі: їх не перевіряє Nest під час запуску (помилка з'явиться лише при виклику), їх важче підміняти в тестах, а `strict: false` ще й обходить інкапсуляцію модулів. Виправдане використання: вибір реалізації за значенням під час виконання (стратегії, плагіни), отримання scoped-провайдерів в одинаках (`resolve` з контекстом у воркерах, cron-задачах), створення незареєстрованих класів з DI (`create`), а також обхід циклічних залежностей, коли переробити дизайн неможливо.

37. Результат:

   ```text
   GET /
   X-Region: us
   → 200 {"client":1}
   GET /
   → 200 {"client":2}
   GET /
   X-Region: us
   → 200 {"client":1}
   GET /
   X-Region: eu
   → 200 {"client":2}
   ```

38. Результат:

   ```text
   GET /
   X-Region: us
   → 200 {"client":1}
   GET /
   X-Region: us
   → 200 {"client":2}
   ```
   Стратегія повертає спільний контекст лише для durable-дерев (`info.isTreeDurable`). Без `durable: true` дерево звичайне, і кожен запит отримує свій контекст.

39. Результат:

   ```text
   GET /
   → 200 {"hasRequest":false}
   ```
   Durable-дерево не належить жодному конкретному запиту, тому без `payload` у ньому немає значення для `REQUEST`.

40. Durable-провайдери — коли для групи запитів потрібен **окремий набір об'єктів**, створених один раз: власне з'єднання з базою на орендаря, клієнт до регіонального API. Груп має бути небагато, бо дерева кешуються назавжди. `AsyncLocalStorage` — коли треба лише **прочитати значення** запиту (id користувача, орендаря, мову) глибоко в коді, а всі об'єкти можуть лишатися одинаками; кількість запитів і орендарів тут не обмежена.

41. Результат:

   ```text
   GET /
   → 200 {"controllers":1,"basket":1,"same":true}
   GET /
   → 200 {"controllers":1,"basket":2,"same":true}
   ```
   Контролер лишається одинаком (`controllers` = 1), а request-scoped `Basket` створюється на запит і ділиться в межах запиту. Це спосіб уникнути спливання області, коли scoped-провайдер потрібен лише в одному місці.

42. `▶ 1 2 2`

43. Результат:

   ```text
   GET /a
   → 200 {"Shared":1,"A":1}
   GET /b
   → 200 {"Shared":1,"A":1,"B":1}
   GET /b
   → 200 {"Shared":1,"A":1,"B":2}
   ```
   Request-scoped контролер не робить request-scoped свої залежності: область спливає лише вгору (до тих, хто залежить), а не вниз.

44. `✗ рядок 3, TS2339: Property 'SESSION' does not exist on type 'typeof Scope'.`

45. Один з розв'язків:

   ```ts
   import { Inject, Injectable, Module, Scope } from "@nestjs/common";
   import { INQUIRER, NestFactory } from "@nestjs/core";
   
   @Injectable({ scope: Scope.TRANSIENT })
   class PrefixedLogger {
     private readonly prefix: string;
     constructor(@Inject(INQUIRER) parent: object) {
       this.prefix = parent?.constructor?.name ?? "Unknown";
     }
     log(msg: string) {
       console.log(`${this.prefix}: ${msg}`);
     }
   }
   
   @Injectable()
   class UsersService {
     constructor(private readonly logger: PrefixedLogger) {}
     run() {
       this.logger.log("run");
     }
   }
   
   @Injectable()
   class OrdersService {
     constructor(private readonly logger: PrefixedLogger) {}
     run() {
       this.logger.log("run");
     }
   }
   
   @Module({ providers: [PrefixedLogger, UsersService, OrdersService] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule);
   app.get(UsersService).run();
   app.get(OrdersService).run();
   await app.close();
   ```

46. `▶ true 0 1 2`

47. Результат:

   ```text
   GET /
   Accept-Language: uk-UA
   → 200 {"lang":"uk","calls":1}
   GET /
   → 200 {"lang":"en","calls":2}
   ```

48. Request-scoped джерело даних найпростіше, але робить request-scoped усі репозиторії, сервіси й контролери — дорого й ламає одинаки. Durable-провайдер з `ContextIdStrategy`, що групує за `x-tenant-id`, створює піддерево один раз на клієнта: для 5 клієнтів ідеально, бо дерев мало, а `payload` передає `tenantId`. Одинак-реєстр (`Map<tenantId, DataSource>`) + middleware, що кладе `tenantId` в `AsyncLocalStorage`, лишає все одинаками і масштабується на будь-яку кількість клієнтів; ціна — неявний контекст, який треба дисципліновано встановлювати і в HTTP, і в чергах. Для 5 клієнтів підходять обидва останні; при зростанні до сотень — реєстр + ALS.

49. `▶ true 1 1`. `Root` двічі інжектить транзієнтний `Branch`, але як один споживач отримує один екземпляр — і, відповідно, один `Leaf`.

50. Результат:

   ```text
   GET /
   → 200 {"id":1,"tags":["controller","service"]}
   GET /
   → 200 {"id":2,"tags":["controller","service"]}
   ```
