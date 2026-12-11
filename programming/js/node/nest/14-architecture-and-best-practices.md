# NestJS: архітектура й практики

Nest дає будівельні блоки — модулі, провайдери, DI, enhancers, — але не вирішує, як з них скласти застосунок, що проживе роки і переживе зміну команди. Ця нотатка — про рішення, які лежать над окремими механізмами: як ділити код на модулі й шари, як тримати межі між ними, як інвертувати залежності від інфраструктури, як позбутися циклічних залежностей, як передавати контекст запиту без request scope, коли застосовувати CQRS і події, як будувати плагіни через DiscoveryService, ліниво завантажувати модулі, організовувати маршрути, і що має бути в застосунку перед виходом у production.

Пов'язані нотатки: [NestJS — зміст](NestJS%20—%20зміст.md), [04-modules.md](04-modules.md), [03-providers-and-dependency-injection.md](03-providers-and-dependency-injection.md), [05.1-dynamic-modules.md](05.1-dynamic-modules.md), [05.2-injection-scopes-and-module-ref.md](05.2-injection-scopes-and-module-ref.md), [05.3-lifecycle-events.md](05.3-lifecycle-events.md), [08.1-configuration.md](08.1-configuration.md), [08.2-logging.md](08.2-logging.md), [12.4-events-scheduling-and-queues.md](12.4-events-scheduling-and-queues.md), [12.3-microservices.md](12.3-microservices.md), [13-testing.md](13-testing.md), [15-reliability.md](15-reliability.md).

Під прикладами стоїть блок результатів: `▶` — вивід `console.log`, `[Nest] ... ERROR` — рядок логу Nest, `💥` — виняток, що завершив програму, `✗ рядок N, TSxxxx` — помилка компіляції TypeScript.

---

## 1. Модулі за можливостями, шари всередині

Типова помилка ранніх проєктів — структура за технічними типами: папки `controllers/`, `services/`, `entities/`, `dtos/`. Зміна однієї можливості («додати знижку до замовлення») торкається п'яти папок, а межі між частинами системи не видно. Nest заохочує інший поділ — **модуль на можливість** (feature module), а всередині — шари:

```text
src/
  main.ts
  app.module.ts
  config/                     конфігурація й валідація змінних середовища
  common/                     справді спільне: фільтри, interceptors, декоратори, утиліти
  orders/
    orders.module.ts          публічний API модуля — exports
    api/                      вхідний шар: контролери, резолвери, DTO, обробники повідомлень
      orders.controller.ts
      dto/create-order.dto.ts
    application/              сценарії: сервіси, команди й запити (use cases)
      place-order.service.ts
    domain/                   бізнес-правила без залежності від Nest і бази
      order.ts
      order-placed.event.ts
    infrastructure/           адаптери: репозиторії, клієнти зовнішніх API
      typeorm-orders.repository.ts
      orders.repository.ts    порт (абстрактний клас), від якого залежить application
  payments/
  users/
```

Залежності спрямовані всередину: `api` → `application` → `domain`; `infrastructure` реалізує порти, оголошені в `application`/`domain`, і про неї знає лише модуль, що зв'язує порт з реалізацією. Домен не імпортує ні `@nestjs/*`, ні TypeORM: правила «замовлення не можна оплатити двічі» тестуються простими юніт-тестами за мілісекунди.

Скільки шарів потрібно, залежить від складності. CRUD-модуль цілком може мати контролер, сервіс і репозиторій; повний поділ окуповується там, де бізнес-правила складні і змінюються часто. Важливіше за кількість шарів — **межі між модулями**: це вони визначають, чи можна змінити один модуль, не зламавши інші, і чи можна колись винести його в окремий сервіс.

---

## 2. Межі модулів: `exports` — публічний API

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class UsersRepository {
  private rows = [{ id: "u1", email: "ann@example.com", passwordHash: "$2b$..." }];

  findById(id: string) {
    return this.rows.find((r) => r.id === id);
  }
}

@Injectable()
class UsersService {
  constructor(private repo: UsersRepository) {}

  async getPublicProfile(id: string) {
    const user = this.repo.findById(id);
    return user ? { id: user.id, email: user.email } : null;
  }
}

@Module({ providers: [UsersRepository, UsersService], exports: [UsersService] })
class UsersModule {}

@Injectable()
class OrdersService {
  constructor(private users: UsersService) {}

  async describe(userId: string) {
    return { buyer: await this.users.getPublicProfile(userId) };
  }
}

@Injectable()
class SneakyReportService {
  constructor(private repo: UsersRepository) {}
}

@Module({ imports: [UsersModule], providers: [OrdersService] })
class OrdersModule {}

@Module({ imports: [UsersModule], providers: [SneakyReportService] })
class ReportsModule {}

const ok = await NestFactory.createApplicationContext(OrdersModule, { logger: false });
console.log(await ok.get(OrdersService).describe("u1"));
await ok.close();

try {
  await NestFactory.createApplicationContext(ReportsModule, { logger: false, abortOnError: false });
} catch (e) {
  console.log((e as Error).message.split("\n")[0]);
}
```

```text
▶ { buyer: { id: 'u1', email: 'ann@example.com' } }
▶ Nest can't resolve dependencies of the SneakyReportService (?). Please make sure that the argument UsersRepository at index [0] is available in the ReportsModule module.
```

- Провайдер, не перелічений у `exports`, — приватна деталь модуля: інші модулі не можуть його інжектити, навіть імпортувавши модуль. Тут `UsersRepository` (з хешем пароля) закритий, а назовні доступний лише `UsersService` з безпечним профілем. Nest перевіряє межі при старті, а не в рантаймі — порушення неможливо «не помітити».
- Експортуйте **сервіси-фасади**, а не репозиторії й сутності: інший модуль не повинен знати схему чужих таблиць. Коли кілька модулів читають таблицю `users` напряму, змінити її можна лише разом з усіма ними.
- Межа в DI не захищає від `import` файлу в TypeScript: хтось може імпортувати клас сутності чи функцію з `users/infrastructure/...`. Це обмежують правилами лінтера (заборона глибоких імпортів між модулями, `eslint-plugin-boundaries`, `dependency-cruiser`) і одним публічним входом модуля (`users/index.ts`).
- `@Global()` знімає потребу в імпорті і ховає залежність: з `imports` уже не видно, від чого залежить модуль. Глобальними роблять лише справді інфраструктурні речі (конфігурація, логер, клієнт бази), а не бізнес-модулі.

---

## 3. Інверсія залежностей: порти й адаптери

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

abstract class PaymentGateway {
  abstract charge(orderId: string, cents: number): Promise<{ reference: string }>;
}

@Injectable()
class StripeGateway extends PaymentGateway {
  async charge(orderId: string, cents: number) {
    return { reference: `stripe_${orderId}_${cents}` };
  }
}

@Injectable()
class FakeGateway extends PaymentGateway {
  readonly charges: string[] = [];

  async charge(orderId: string, cents: number) {
    this.charges.push(`${orderId}:${cents}`);
    return { reference: `fake_${this.charges.length}` };
  }
}

@Injectable()
class CheckoutService {
  constructor(private payments: PaymentGateway) {}

  async checkout(orderId: string, cents: number) {
    if (cents <= 0) throw new Error("Nothing to pay");
    const { reference } = await this.payments.charge(orderId, cents);
    return `order ${orderId} paid, ref ${reference}`;
  }
}

function paymentsModule(driver: string) {
  @Module({
    providers: [
      CheckoutService,
      StripeGateway,
      FakeGateway,
      { provide: PaymentGateway, useFactory: (stripe: StripeGateway, fake: FakeGateway) => (driver === "stripe" ? stripe : fake), inject: [StripeGateway, FakeGateway] },
    ],
  })
  class PaymentsModule {}
  return PaymentsModule;
}

for (const driver of ["stripe", "fake"]) {
  const app = await NestFactory.createApplicationContext(paymentsModule(driver), { logger: false });
  console.log(driver, "→", await app.get(CheckoutService).checkout("o-7", 1999));
  await app.close();
}
```

```text
▶ stripe → order o-7 paid, ref stripe_o-7_1999
▶ fake → order o-7 paid, ref fake_1
```

- `CheckoutService` залежить від **порту** — абстрактного класу `PaymentGateway`, а не від Stripe. Абстрактний клас (на відміну від `interface`) існує в рантаймі, тож сам є токеном DI і не потребує `@Inject("PAYMENT_GATEWAY")`.
- Конкретну реалізацію (**адаптер**) обирає модуль-«складальник»: за конфігурацією, середовищем чи в тестах (`overrideProvider(PaymentGateway).useClass(FakeGateway)`). Логіка оформлення замовлення тестується без мережі, а заміна провайдера платежів не торкається сценаріїв.
- Не варто обгортати портом усе: якщо реалізація одна й не зміниться (утиліта форматування дат), абстракція лише додає код. Порти потрібні на межах з тим, що повільне, ненадійне, платне чи може змінитися: бази, черги, зовнішні API, час (`Clock`), генератори ідентифікаторів.
- Для бібліотечних модулів той самий принцип оформлюють динамічним модулем: `PaymentsModule.forRoot({ driver })` ([05.1-dynamic-modules.md](05.1-dynamic-modules.md)).

---

## 4. Циклічні залежності

```ts
import { forwardRef, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

type Ref<T> = T;

@Injectable()
class InvoicesService {
  constructor(@Inject(forwardRef(() => CustomersService)) private customers: Ref<CustomersService>) {
    console.log("InvoicesService ctor, customers is", this.customers === undefined ? "undefined" : typeof this.customers);
  }

  invoicesFor(customerId: string) {
    return [`inv-1 for ${customerId}`];
  }

  summary(customerId: string) {
    return `${this.customers.name(customerId)}: ${this.invoicesFor(customerId).length} invoice(s)`;
  }
}

@Injectable()
class CustomersService {
  constructor(@Inject(forwardRef(() => InvoicesService)) private invoices: Ref<InvoicesService>) {}

  name(id: string) {
    return `Customer ${id}`;
  }

  profile(id: string) {
    return { name: this.name(id), invoices: this.invoices.invoicesFor(id) };
  }
}

@Module({ providers: [InvoicesService, CustomersService] })
class BillingModule {}

const app = await NestFactory.createApplicationContext(BillingModule, { logger: false });
console.log(app.get(InvoicesService).summary("c1"));
console.log(app.get(CustomersService).profile("c1"));
await app.close();
```

```text
▶ InvoicesService ctor, customers is object
▶ Customer c1: 1 invoice(s)
▶ { name: 'Customer c1', invoices: [ 'inv-1 for c1' ] }
```

- Цикл виникає, коли A залежить від B, а B від A — на рівні провайдерів чи модулів. Nest розриває його `forwardRef(() => X)` з обох боків. В ESM-проєкті з типом класу, оголошеного нижче, ще потрібна обгортка `type Ref<T> = T` у типі параметра: інакше метадані декоратора звертаються до класу до його оголошення ([03-providers-and-dependency-injection.md](03-providers-and-dependency-injection.md)).
- Тут обидва сервіси отримали одне одного, і методи працюють. Але порядок створення в циклі не гарантований, і один з учасників може отримати залежність, яка ще не завершила створення (а в деяких конфігураціях — `undefined` у конструкторі). Тому в циклі залежність використовують лише в методах, а не в конструкторі.
- `forwardRef` — пластир, а не рішення. Цикл майже завжди означає, що відповідальність розподілена неправильно. Способи розірвати його:
  - **винести спільне** в третій модуль чи сервіс, від якого залежать обидва (тут — `CustomerNamesService`, від якого залежать і рахунки, і клієнти);
  - **інвертувати напрям через події**: замість того щоб `OrdersService` викликав `NotificationsService`, а той — `OrdersService`, замовлення публікує `OrderPlaced`, а сповіщення на нього підписуються ([12.4-events-scheduling-and-queues.md](12.4-events-scheduling-and-queues.md));
  - **об'єднати** модулі, якщо вони насправді одна можливість;
  - для модулів — перевірити, чи потрібен імпорт взагалі (часто модуль імпортують заради одного провайдера, якого можна передати інакше).

---

## 5. Контекст запиту без request scope: AsyncLocalStorage

Request scope ([05.2-injection-scopes-and-module-ref.md](05.2-injection-scopes-and-module-ref.md)) створює ланцюжок екземплярів на кожен запит і «заражає» всіх, хто від нього залежить. Для даних «поточного запиту» — ідентифікатора кореляції, користувача, мовної версії, транзакції — є легший механізм: `AsyncLocalStorage` з Node.js. Значення, покладене в `als.run(store, fn)`, доступне в усьому асинхронному ланцюжку, що почався всередині `fn`, — через `await`, таймери, колбеки, — і не змішується з паралельними запитами.

```ts
import { Controller, Get, Injectable, MiddlewareConsumer, Module, NestMiddleware, NestModule } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AsyncLocalStorage } from "node:async_hooks";
import type { NextFunction, Request, Response } from "express";

type RequestContext = { requestId: string; userId?: string };

@Injectable()
class RequestContextService {
  private readonly als = new AsyncLocalStorage<RequestContext>();

  run<T>(context: RequestContext, fn: () => T) {
    return this.als.run(context, fn);
  }

  get requestId() {
    return this.als.getStore()?.requestId ?? "-";
  }
}

@Injectable()
class AppLogger {
  constructor(private context: RequestContextService) {}

  log(message: string) {
    console.log(`[${this.context.requestId}] ${message}`);
  }
}

@Injectable()
class RequestContextMiddleware implements NestMiddleware {
  constructor(private context: RequestContextService) {}

  use(req: Request, _res: Response, next: NextFunction) {
    this.context.run({ requestId: String(req.headers["x-request-id"] ?? "generated") }, next);
  }
}

@Injectable()
class StockService {
  constructor(private logger: AppLogger) {}

  async reserve(sku: string, delay: number) {
    this.logger.log(`reserving ${sku}`);
    await new Promise((resolve) => setTimeout(resolve, delay));
    this.logger.log(`reserved ${sku}`);
  }
}

@Controller("orders")
class OrdersController {
  constructor(private stock: StockService, private logger: AppLogger) {}

  @Get()
  async place() {
    this.logger.log("placing order");
    await this.stock.reserve("lamp", 30);
    setTimeout(() => this.logger.log("follow-up timer"), 5);
    return "ok";
  }
}

@Module({ controllers: [OrdersController], providers: [RequestContextService, AppLogger, StockService] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(RequestContextMiddleware).forRoutes("{*path}");
  }
}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = `${await app.getUrl()}/orders`;
await Promise.all(["req-A", "req-B"].map((id) => fetch(url, { headers: { "x-request-id": id } })));
await new Promise((resolve) => setTimeout(resolve, 20));
app.get(AppLogger).log("outside of any request");
await app.close();
```

```text
▶ [req-A] placing order
▶ [req-A] reserving lamp
▶ [req-B] placing order
▶ [req-B] reserving lamp
▶ [req-A] reserved lamp
▶ [req-B] reserved lamp
▶ [req-A] follow-up timer
▶ [req-B] follow-up timer
▶ [-] outside of any request
```

- Сервіси лишаються синглтонами: `AppLogger` і `StockService` створені один раз, але кожен виклик бачить контекст свого запиту. Паралельні запити не змішуються, а контекст переживає `await` і таймер.
- Контекст треба **встановити** на вході: middleware для HTTP (обгортає `next`), interceptor чи guard для мікросервісів і WebSocket, а для черг і cron — обгортка обробника. Поза `run` (`onModuleInit`, код верхнього рівня) `getStore()` дає `undefined`, тож код має мати поведінку за замовчуванням.
- Типові застосування: кореляційний ідентифікатор у кожному рядку логу й у вихідних запитах до інших сервісів; поточний користувач для аудиту (`createdBy`) без протягування параметра через десять функцій; «поточна транзакція» — репозиторії беруть менеджер транзакції з контексту, і сервіси не передають його явно.
- Пакет `nestjs-cls` оформлює те саме модулем з `ClsService`, автоматичним ідентифікатором запиту й підтримкою транзакцій для ORM. Зловживати контекстом не варто: залежності, видимі в сигнатурі, легше зрозуміти й протестувати, ніж «невидимі» значення з контексту.

---

## 6. CQRS

CQRS (Command Query Responsibility Segregation) розділяє **команди** (змінюють стан, повертають мінімум — ідентифікатор чи нічого) і **запити** (читають, нічого не змінюють). Пакет `@nestjs/cqrs` дає три шини — `CommandBus`, `QueryBus`, `EventBus` — і обробники для кожного повідомлення, а також `AggregateRoot` для доменних моделей, що накопичують події, і саги — RxJS-потоки, які перетворюють події на нові команди.

```bash
npm i @nestjs/cqrs
```

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AggregateRoot, Command, CommandBus, CommandHandler, CqrsModule, EventPublisher, EventsHandler, ICommand, ICommandHandler, IEvent, IEventHandler, IQueryHandler, ofType, Query, QueryBus, QueryHandler, Saga, UnhandledExceptionBus } from "@nestjs/cqrs";
import { map, Observable } from "rxjs";

class OrderPlaced {
  constructor(readonly orderId: string, readonly totalCents: number) {}
}

class PlaceOrder extends Command<{ orderId: string }> {
  constructor(readonly totalCents: number) {
    super();
  }
}

class SendReceipt extends Command<void> {
  constructor(readonly orderId: string) {
    super();
  }
}

class GetOrder extends Query<{ id: string; totalCents: number; status: string } | undefined> {
  constructor(readonly id: string) {
    super();
  }
}

class Order extends AggregateRoot {
  status = "new";

  constructor(readonly id: string, readonly totalCents: number) {
    super();
  }

  place() {
    if (this.totalCents <= 0) throw new Error("Order total must be positive");
    this.status = "placed";
    this.apply(new OrderPlaced(this.id, this.totalCents));
  }
}

const table = new Map<string, { id: string; totalCents: number; status: string }>();

@CommandHandler(PlaceOrder)
class PlaceOrderHandler implements ICommandHandler<PlaceOrder> {
  constructor(private publisher: EventPublisher) {}

  async execute({ totalCents }: PlaceOrder) {
    const order = this.publisher.mergeObjectContext(new Order(`o${table.size + 1}`, totalCents));
    order.place();
    table.set(order.id, { id: order.id, totalCents, status: order.status });
    console.log("handler: saved, committing events");
    order.commit();
    console.log("handler: committed");
    return { orderId: order.id };
  }
}

@QueryHandler(GetOrder)
class GetOrderHandler implements IQueryHandler<GetOrder> {
  async execute({ id }: GetOrder) {
    return table.get(id);
  }
}

@EventsHandler(OrderPlaced)
class AnalyticsProjection implements IEventHandler<OrderPlaced> {
  handle(event: OrderPlaced) {
    console.log(`analytics: +${event.totalCents} cents`);
  }
}

@EventsHandler(OrderPlaced)
class LoyaltyHandler implements IEventHandler<OrderPlaced> {
  async handle(event: OrderPlaced) {
    throw new Error(`loyalty service down for ${event.orderId}`);
  }
}

@CommandHandler(SendReceipt)
class SendReceiptHandler implements ICommandHandler<SendReceipt> {
  async execute({ orderId }: SendReceipt) {
    console.log(`receipt sent for ${orderId}`);
  }
}

@Injectable()
class OrderSagas {
  @Saga()
  receipts = (events$: Observable<IEvent>): Observable<ICommand> => events$.pipe(ofType(OrderPlaced), map((event) => new SendReceipt(event.orderId)));
}

@Injectable()
class ErrorsWatcher {
  constructor(bus: UnhandledExceptionBus) {
    bus.subscribe(({ exception, cause }) => console.log(`unhandled in ${cause.constructor.name}: ${(exception as Error).message}`));
  }
}

@Module({
  imports: [CqrsModule.forRoot()],
  providers: [PlaceOrderHandler, GetOrderHandler, AnalyticsProjection, LoyaltyHandler, SendReceiptHandler, OrderSagas, ErrorsWatcher],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
const commands = app.get(CommandBus);
const queries = app.get(QueryBus);
const { orderId } = await commands.execute(new PlaceOrder(4200));
console.log("command result:", orderId);
await new Promise((resolve) => setTimeout(resolve, 20));
console.log("query result:", await queries.execute(new GetOrder(orderId)));
try {
  await commands.execute(new PlaceOrder(0));
} catch (e) {
  console.log("command failed:", (e as Error).message);
}
class Unregistered extends Command<void> {}
try {
  await commands.execute(new Unregistered());
} catch (e) {
  console.log((e as Error).constructor.name, (e as Error).message);
}
await app.close();
```

```text
▶ handler: saved, committing events
▶ analytics: +4200 cents
▶ receipt sent for o1
▶ handler: committed
▶ unhandled in OrderPlaced: loyalty service down for o1
▶ command result: o1
▶ query result: { id: 'o1', totalCents: 4200, status: 'placed' }
▶ command failed: Order total must be positive
▶ CommandHandlerNotFoundException No handler found for the command: "Unregistered".
```

- **Команда** — намір («розмістити замовлення»), один обробник, може відмовити (виняток доходить до того, хто викликав `execute`, і далі — до фільтрів). **Запит** — читання, один обробник, без побічних ефектів. **Подія** — факт, що вже стався («замовлення розміщено»), будь-яка кількість обробників, які не можуть «відмовити» команді.
- `Command<R>`/`Query<R>` задають тип результату: `execute()` повертає `Promise<R>`, а `ICommandHandler<PlaceOrder>` змушує обробник повертати саме його.
- `AggregateRoot.apply()` накопичує події в моделі, `commit()` публікує їх. Типовий порядок — спочатку зберегти зміни, потім `commit()`: подія не повинна з'явитися, якщо збереження впало. Стандартна шина в пам'яті запускає обробники й саги прямо всередині `commit()` (аналітика й квитанція надрукувалися до «committed»), але не чекає їхніх промісів: асинхронна робота й помилки обробників з'являються вже після того, як команда завершилась.
- Помилка в обробнику події не доходить до команди (вона вже успішна): вона потрапляє в `UnhandledExceptionBus` і лог. Обробники подій мають самі обробляти помилки, повторювати спробу чи публікувати компенсуючу подію.
- **Шина в пам'яті не надійна**: якщо процес впаде між збереженням і обробкою події, подія зникне. Для подій, що не можна втратити, — outbox і довготривалі workflows ([15-reliability.md](15-reliability.md)).
- Коли CQRS доречний: складний домен із багатьма сценаріями, різні моделі для читання й запису (денормалізовані проєкції для швидких списків), event sourcing, багато побічних реакцій на події. Коли ні: CRUD-модулі — шини додають непрямість (важче знайти, хто обробляє команду) без вигоди. Застосовувати можна вибірково — в одному складному модулі, а не в усьому застосунку.

---

## 7. Плагіни на метаданих: DiscoveryService

Багато пакетів Nest (`@nestjs/schedule`, `@nestjs/event-emitter`, `@nestjs/cqrs`) працюють однаково: декоратор позначає клас чи метод метаданими, а при старті сервіс-дослідник обходить усі провайдери, знаходить позначені й реєструє їх. Той самий прийом доступний у застосунку через `DiscoveryService`.

```ts
import { Injectable, Module, OnApplicationBootstrap } from "@nestjs/common";
import { DiscoveryModule, DiscoveryService, MetadataScanner, NestFactory } from "@nestjs/core";

const HealthIndicator = DiscoveryService.createDecorator<string>();
const Metric = DiscoveryService.createDecorator<{ name: string; unit: string }>();

@Injectable()
@HealthIndicator("database")
class DatabaseHealth {
  check() {
    return "up";
  }
}

@Injectable()
@HealthIndicator("cache")
class CacheHealth {
  check() {
    return "degraded";
  }
}

@Injectable()
class OrdersStats {
  @Metric({ name: "orders_open", unit: "count" })
  open() {
    return 12;
  }

  @Metric({ name: "orders_revenue", unit: "cents" })
  revenue() {
    return 99000;
  }

  helper() {
    return 0;
  }
}

@Injectable()
class Registry implements OnApplicationBootstrap {
  constructor(private discovery: DiscoveryService, private scanner: MetadataScanner) {}

  onApplicationBootstrap() {
    for (const wrapper of this.discovery.getProviders({ metadataKey: HealthIndicator.KEY })) {
      const name = this.discovery.getMetadataByDecorator(HealthIndicator, wrapper);
      console.log(`health "${name}" → ${(wrapper.instance as { check(): string }).check()}`);
    }
    for (const wrapper of this.discovery.getProviders()) {
      if (!wrapper.instance || !wrapper.metatype) continue;
      const instance = wrapper.instance as Record<string, () => number>;
      for (const method of this.scanner.getAllMethodNames(Object.getPrototypeOf(instance))) {
        const metric = this.discovery.getMetadataByDecorator(Metric, wrapper, method);
        if (metric) console.log(`metric ${metric.name} = ${instance[method]()} ${metric.unit}`);
      }
    }
  }
}

@Module({ imports: [DiscoveryModule], providers: [DatabaseHealth, CacheHealth, OrdersStats, Registry, MetadataScanner] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
await app.close();
```

```text
▶ health "database" → up
▶ health "cache" → degraded
▶ metric orders_open = 12 count
▶ metric orders_revenue = 99000 cents
```

- `DiscoveryService.createDecorator<T>()` створює декоратор з власним ключем метаданих і типом значення; він працює і на класах, і на методах. `getProviders({ metadataKey: D.KEY })` повертає лише класи, позначені цим декоратором, а для методів метадані читають `getMetadataByDecorator(D, wrapper, methodName)`.
- Обхід роблять у `onModuleInit`/`onApplicationBootstrap`, коли всі екземпляри вже створені. Request-scoped і transient провайдери не мають єдиного `instance` — їх або пропускають, або обробляють окремо.
- Такий підхід дозволяє додавати поведінку декларативно: модуль-реєстр не знає про конкретні класи, а нова «реєстрація» — це лише декоратор на новому класі.

---

## 8. Ліниві модулі й організація маршрутів

```ts
import { Controller, Get, Injectable, Module, OnModuleInit } from "@nestjs/common";
import { LazyModuleLoader, NestFactory, RouterModule } from "@nestjs/core";

@Injectable()
class PdfRenderer implements OnModuleInit {
  static instances = 0;

  constructor() {
    PdfRenderer.instances++;
  }

  onModuleInit() {
    console.log("PdfRenderer onModuleInit");
  }

  render(title: string) {
    return `%PDF ${title} (renderer #${PdfRenderer.instances})`;
  }
}

@Module({ providers: [PdfRenderer] })
class PdfModule {}

@Controller("invoices")
class InvoicesController {
  constructor(private lazy: LazyModuleLoader) {}

  @Get("pdf")
  async pdf() {
    const moduleRef = await this.lazy.load(() => PdfModule, { logger: false });
    return moduleRef.get(PdfRenderer).render("Invoice 42");
  }

  @Get()
  list() {
    return ["inv-1"];
  }
}

@Module({ controllers: [InvoicesController] })
class BillingModule {}

@Controller("users")
class AdminUsersController {
  @Get()
  list() {
    return ["ann"];
  }
}

@Module({ controllers: [AdminUsersController] })
class AdminModule {}

@Module({
  imports: [
    BillingModule,
    AdminModule,
    RouterModule.register([
      { path: "billing", module: BillingModule },
      { path: "admin", module: AdminModule },
    ]),
  ],
})
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = await app.getUrl();
console.log("renderers after start:", PdfRenderer.instances);
for (const path of ["/billing/invoices/pdf", "/billing/invoices/pdf", "/admin/users", "/users"]) {
  const res = await fetch(url + path);
  console.log(path, res.status, await res.text());
}
await app.close();
```

```text
▶ renderers after start: 0
▶ /billing/invoices/pdf 200 %PDF Invoice 42 (renderer #1)
▶ /billing/invoices/pdf 200 %PDF Invoice 42 (renderer #1)
▶ /admin/users 200 ["ann"]
▶ /users 404 {"message":"Cannot GET /users","error":"Not Found","statusCode":404}
```

- `LazyModuleLoader.load(() => Module)` створює модуль на першу вимогу й кешує його: другий виклик повертає той самий екземпляр. Користь — коротший старт (serverless-функції, CLI-команди), коли важкий модуль (генерація PDF, ML-модель, рідкісний звіт) потрібен не кожному виклику. В реальному коді модуль імпортують динамічно: `const { PdfModule } = await import("./pdf/pdf.module.js")`.
- Обмеження: **хуки життєвого циклу в лінивих модулях не викликаються** (`onModuleInit` тут не надрукувався), лінивий модуль не може бути глобальним, глобальні enhancers на нього не поширюються, а контролери, шлюзи й резолвери ліниво завантажити не можна — маршрути реєструються при старті.
- `RouterModule.register` задає префікси маршрутів на рівні модулів (з вкладеністю через `children`): контролери не знають, під яким шляхом їх змонтовано, і модуль можна перемістити, змінивши одне місце. Без префікса маршрут `/users` недоступний — він існує лише як `/admin/users`.

---

## 9. Перед production

Більшість пунктів детально розібрано в окремих нотатках; тут — список, який перевіряють перед першим розгортанням.

```ts
async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true, forceCloseConnections: true });
  app.useLogger(app.get(JsonLogger));
  app.enableShutdownHooks();
  app.use(helmet());
  app.enableCors({ origin: app.get(ConfigService).getOrThrow("CORS_ORIGINS").split(","), credentials: true });
  app.setGlobalPrefix("api", { exclude: ["health/(.*)"] });
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: "1" });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));
  const server = app.getHttpServer();
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  await app.listen(app.get(ConfigService).getOrThrow<number>("PORT"), "0.0.0.0");
}
```

**Конфігурація й секрети.** Усі змінні середовища валідуються схемою при старті — застосунок з неправильною конфігурацією має не запуститися, а не впасти о третій ночі на першому запиті ([08.1-configuration.md](08.1-configuration.md)). Секрети — із сховища секретів чи змінних оркестратора, не з образу й не з репозиторію.

**Вхідні дані й відповіді.** Глобальний `ValidationPipe` з `whitelist` і `forbidNonWhitelisted`; серіалізація відповідей через DTO чи `ClassSerializerInterceptor`, щоб внутрішні поля не витікали ([06.2-pipes-and-validation.md](06.2-pipes-and-validation.md), [09.2-serialization.md](09.2-serialization.md)). Ліміти розміру тіла й файлів.

**Безпека.** `helmet`, явний список CORS-джерел, обмеження частоти ([09.4-caching-and-rate-limiting.md](09.4-caching-and-rate-limiting.md)), guards за замовчуванням закриті (глобальний guard + `@Public()` для винятків), паролі — `argon2`/`bcrypt`, токени з коротким терміном дії ([10-authentication.md](10-authentication.md), [11-authorization.md](11-authorization.md)). Фільтр винятків не віддає стек і внутрішні повідомлення.

**Логи й спостережуваність.** Структуровані JSON-логи з рівнями, кореляційним ідентифікатором (розділ 5) і без персональних даних ([08.2-logging.md](08.2-logging.md)); метрики (час відповіді за маршрутом, кількість помилок, черги); розподілене трасування через OpenTelemetry, щоб бачити шлях запиту між сервісами; збирач помилок.

**Життєвий цикл процесу.** `enableShutdownHooks()` і коректні `onModuleDestroy`/`beforeApplicationShutdown`: при SIGTERM застосунок перестає приймати нові запити, дочікує поточні, закриває з'єднання з базою й чергами ([05.3-lifecycle-events.md](05.3-lifecycle-events.md)). Перевірки готовності (`/health/readiness`) і життєздатності (`/health/liveness`) для оркестратора ([15-reliability.md](15-reliability.md)). `keepAliveTimeout` сервера більший за таймаут балансувальника — інакше балансувальник час від часу отримує обірване з'єднання (502).

**Масштабування.** Процес Node використовує одне ядро для JavaScript: масштабують кількістю екземплярів (контейнери за балансувальником), а не `cluster` всередині контейнера. Тому застосунок **без стану в пам'яті**: сесії, кеш, rate limiting, WebSocket-адаптер, `PubSub`, блокування задач cron — у Redis чи базі; задачі за розкладом, що мають виконуватися один раз, захищені блокуванням ([15-reliability.md](15-reliability.md)).

**Продуктивність.** Уникати request scope на гарячих шляхах; DataLoader для GraphQL; кешування; пул з'єднань бази відповідно до кількості екземплярів; важка робота — у черги ([12.4-events-scheduling-and-queues.md](12.4-events-scheduling-and-queues.md)); Fastify-адаптер, якщо вимірювання показують, що вузьке місце — HTTP-шар, а не база.

**Збірка й розгортання.** Багатоетапний Docker-образ: залежності й збірка на першому етапі, на другому — лише `dist`, production-залежності й непривілейований користувач; `NODE_ENV=production`; міграції бази — окремим кроком розгортання, а не при старті кожного екземпляра; зворотно сумісні міграції (спочатку додати колонку, потім код, потім прибрати стару), бо старі й нові екземпляри працюють одночасно.

**Monorepo.** Nest CLI підтримує режим monorepo (`nest generate app`, `nest generate library`): кілька застосунків (API, воркер черг, cron) і спільні бібліотеки (`@app/common`, доменні модулі) в одному репозиторії з одним `nest-cli.json`. Розділення API й воркерів на окремі процеси з одного коду — поширений спосіб масштабувати їх незалежно.

---

## 10. Чеклист рев'ю

| Питання | Тривожний сигнал |
|---|---|
| Хто володіє даними? | кілька модулів пишуть в одну таблицю чи читають чужі репозиторії |
| Що експортує модуль? | експортовано репозиторії, сутності, «все про всяк випадок» |
| Чи є цикли? | `forwardRef` у новому коді |
| Де бізнес-правила? | у контролерах, у DTO-валідаторах, у SQL-запитах, розмазані між сервісами |
| Від чого залежить сценарій? | `new SomeClient()` всередині сервісу, `Date.now()` і `Math.random()` у правилах |
| Що буде при збої? | виклик зовнішнього API без таймауту, подія в пам'яті після запису в базу |
| Що буде при двох екземплярах? | стан у змінних модуля, cron без блокування, `PubSub` у пам'яті |
| Що бачить клієнт при помилці? | `error.message` з бази, стек, різні формати помилок у різних модулях |
| Як це тестується? | тест потребує справжньої бази для перевірки простого правила |
| Чи видно, що відбувається? | немає логів з контекстом, метрик, ідентифікатора запиту |

---

## Кілька способів зрозуміти

**1. Через вартість змін.** Архітектура — це те, що визначає, скільки коштує наступна зміна. Межі модулів, порти й події не потрібні застосунку, який ніколи не зміниться; вони окуповуються, коли зміна в одній можливості не вимагає чіпати десять файлів в інших. Тому кожне правило з цієї нотатки варто міряти питанням «що доведеться змінити, коли X зміниться?», а не «чи так роблять великі проєкти».

**2. Через напрям залежностей.** Стабільне (бізнес-правила, контракти) не повинно залежати від мінливого (бази, фреймворки, зовнішні API). DI в Nest — інструмент, що дозволяє розвернути стрілки: сценарій залежить від абстрактного порту, а адаптер — від порту й від бібліотеки. Цикли, глобальні модулі й експорт репозиторіїв — це стрілки, що вказують не туди.

**3. Через модульний моноліт як проміжну точку.** Між «великою купою коду» і мікросервісами є модульний моноліт: один процес і одна база, але модулі з чіткими публічними API, власними таблицями й спілкуванням через сервіси-фасади й події. Він дає більшість переваг мікросервісів (незалежна робота команд над модулями, зрозумілі межі) без розподілених транзакцій і мережевих збоїв, а винесення модуля в окремий сервіс стає заміною фасаду на клієнт ([12.3-microservices.md](12.3-microservices.md)).

**4. Через експлуатацію.** Код, який працює на ноутбуці, і код, який працює в production, відрізняються тим, що відбувається, коли щось іде не так: падає залежність, приходить SIGTERM посеред запиту, запускаються два екземпляри, приходить у сто разів більше трафіку. Практики з розділу 9 — це відповіді на ці ситуації, і їх простіше закласти з першого дня, ніж додати, коли інцидент уже стався.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| структура за типами (`controllers/`, `services/`) | зміна однієї можливості розкидана по проєкту | модуль на можливість, шари всередині |
| експорт репозиторіїв і сутностей | інші модулі залежать від схеми чужих таблиць | експортувати сервіси-фасади |
| бізнес-модуль з `@Global()` | залежності не видно в `imports` | глобальні — лише інфраструктура |
| `forwardRef` як звичне рішення | приховані цикли, `undefined` у конструкторах | винести спільне, події, об'єднати модулі |
| сервіс створює клієнтів через `new` | неможливо підмінити в тестах і конфігурації | порт + провайдер-адаптер |
| request scope для ідентифікатора запиту | ланцюжок екземплярів на кожен запит | AsyncLocalStorage |
| читання ALS поза запитом | `getStore()` повертає `undefined` | значення за замовчуванням, ініціалізація на вході |
| CQRS у CRUD-модулях | непрямість без користі | CQRS лише для складного домену |
| критичні події через шину в пам'яті | подія губиться при падінні процесу | outbox, workflows |
| помилка в обробнику події «падає» мовчки | лише лог і `UnhandledExceptionBus` | обробляти помилки в обробнику, повтори |
| `onModuleInit` у лінивому модулі | хук не викликається | ініціалізація в методі чи фабриці |
| стан у пам'яті процесу | розбіжності між екземплярами | Redis, база |
| міграції при старті кожного екземпляра | гонки міграцій при масштабуванні | окремий крок розгортання |
| `keepAliveTimeout` менший за балансувальник | випадкові 502 | збільшити `keepAliveTimeout` і `headersTimeout` |
| немає `enableShutdownHooks` | обірвані запити й з'єднання при розгортанні | shutdown hooks і закриття ресурсів |

## Шпаргалка

```ts
@Module({ imports: [UsersModule], providers: [OrdersService, { provide: OrdersRepository, useClass: TypeOrmOrdersRepository }], exports: [OrdersService] })
abstract class PaymentGateway { abstract charge(...): Promise<...> }   constructor(private payments: PaymentGateway)
@Inject(forwardRef(() => B)) private b: Ref<B>      type Ref<T> = T
const als = new AsyncLocalStorage<Ctx>(); als.run(ctx, next); als.getStore()
CqrsModule.forRoot()  commandBus.execute(new Cmd())  queryBus.execute(new Q())  eventBus.publish(new E())
@CommandHandler(Cmd) class H implements ICommandHandler<Cmd> { execute(cmd) {} }   class Cmd extends Command<Result> {}
@EventsHandler(E) class H implements IEventHandler<E> { handle(e) {} }   @Saga() s = (e$) => e$.pipe(ofType(E), map(...))
class Order extends AggregateRoot { place() { this.apply(new E()) } }   publisher.mergeObjectContext(order); order.commit()
const D = DiscoveryService.createDecorator<T>(); discovery.getProviders({ metadataKey: D.KEY }); discovery.getMetadataByDecorator(D, wrapper, method)
const ref = await lazyModuleLoader.load(() => Module); ref.get(Service)
RouterModule.register([{ path: "admin", module: AdminModule, children: [{ path: "users", module: UsersModule }] }])
app.enableShutdownHooks()  NestFactory.create(AppModule, { forceCloseConnections: true, bufferLogs: true })
```

```text
модуль на можливість; exports — публічний API; фасади, а не репозиторії
порти (абстрактні класи) на межах з інфраструктурою; адаптери обирає модуль
forwardRef — симптом; розривати цикли спільним модулем чи подіями
контекст запиту — AsyncLocalStorage, а не request scope
CQRS вибірково; шина в пам'яті не надійна; помилки подій не доходять до команди
лінивий модуль: кешується, без хуків життєвого циклу, без контролерів
production: валідація конфігурації, shutdown hooks, health, логи з кореляцією, без стану в пам'яті
```

## Задачі для закріплення

### Рівень 1. DI, модулі й межі

**1.** Що виведе програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Hasher {
  hash(value: string) {
    return `h(${value})`;
  }
}

@Module({ providers: [Hasher], exports: [Hasher] })
class CryptoModule {}

@Module({ imports: [CryptoModule], exports: [CryptoModule] })
class SecurityModule {}

@Module({ imports: [CryptoModule] })
class SilentModule {}

@Injectable()
class SignupService {
  constructor(private hasher: Hasher) {}

  register(password: string) {
    return this.hasher.hash(password);
  }
}

for (const imported of [SecurityModule, SilentModule]) {
  @Module({ imports: [imported], providers: [SignupService] })
  class AccountsModule {}

  try {
    const app = await NestFactory.createApplicationContext(AccountsModule, { logger: false, abortOnError: false });
    console.log(imported.name, "→", app.get(SignupService).register("secret"));
    await app.close();
  } catch (e) {
    console.log(imported.name, "→", (e as Error).message.split("\n")[0]);
  }
}
```

**2.** Що виведе програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

interface Mailer {
  send(to: string): string;
}

@Injectable()
class SmtpMailer implements Mailer {
  send(to: string) {
    return `smtp → ${to}`;
  }
}

@Injectable()
class WelcomeService {
  constructor(private mailer: Mailer) {}

  greet(email: string) {
    return this.mailer.send(email);
  }
}

@Module({ providers: [WelcomeService, { provide: "Mailer", useClass: SmtpMailer }] })
class AppModule {}

try {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false, abortOnError: false });
  console.log(app.get(WelcomeService).greet("ann@x.dev"));
} catch (e) {
  console.log((e as Error).message.split("\n")[0]);
}
```

**3.** Що виведе програма?

```ts
import { Global, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Clock {
  now() {
    return "2026-12-08T10:00:00Z";
  }
}

@Injectable()
class IdGenerator {
  next() {
    return "id-1";
  }
}

@Global()
@Module({ providers: [Clock, IdGenerator], exports: [Clock] })
class CoreModule {}

@Injectable()
class AuditService {
  constructor(private clock: Clock) {}

  stamp() {
    return `audit at ${this.clock.now()}`;
  }
}

@Injectable()
class TicketService {
  constructor(private ids: IdGenerator) {}
}

@Module({ providers: [AuditService] })
class AuditModule {}

@Module({ providers: [TicketService] })
class TicketsModule {}

for (const feature of [AuditModule, TicketsModule]) {
  @Module({ imports: [CoreModule, feature] })
  class AppModule {}

  try {
    const app = await NestFactory.createApplicationContext(AppModule, { logger: false, abortOnError: false });
    console.log(feature.name, "ok", feature === AuditModule ? app.get(AuditService).stamp() : "");
    await app.close();
  } catch (e) {
    console.log(feature.name, (e as Error).message.split("\n")[0]);
  }
}
```

**4.** Що виведе програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

let created = 0;

@Injectable()
class ConnectionPool {
  readonly id = ++created;
}

@Module({ providers: [ConnectionPool], exports: [ConnectionPool] })
class DatabaseModule {}

@Injectable()
class UsersRepo {
  constructor(readonly pool: ConnectionPool) {}
}

@Injectable()
class OrdersRepo {
  constructor(readonly pool: ConnectionPool) {}
}

@Module({ imports: [DatabaseModule], providers: [UsersRepo], exports: [UsersRepo] })
class UsersModule {}

@Module({ imports: [DatabaseModule], providers: [OrdersRepo], exports: [OrdersRepo] })
class OrdersModule {}

@Module({ imports: [UsersModule, OrdersModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
console.log("pools created:", created);
console.log("same pool:", app.get(UsersRepo).pool === app.get(OrdersRepo).pool, app.get(UsersRepo).pool.id);
await app.close();
```

**5.** Що виведе програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class TokenService {
  sign() {
    return "jwt";
  }
}

@Module({ providers: [], exports: [TokenService] })
class AuthModule {}

try {
  await NestFactory.createApplicationContext(AuthModule, { logger: false, abortOnError: false });
  console.log("started");
} catch (e) {
  console.log((e as Error).message.split("\n")[0]);
}
```

**6.** Що виведе програма?

```ts
import { Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

abstract class Notifier {
  abstract readonly channel: string;
  abstract send(user: string, text: string): string;
}

@Injectable()
class EmailNotifier extends Notifier {
  readonly channel = "email";
  send(user: string, text: string) {
    return `email to ${user}: ${text}`;
  }
}

@Injectable()
class SmsNotifier extends Notifier {
  readonly channel = "sms";
  send(user: string, text: string) {
    return `sms to ${user}: ${text.slice(0, 10)}`;
  }
}

const NOTIFIERS = Symbol("NOTIFIERS");

@Injectable()
class AlertService {
  constructor(@Inject(NOTIFIERS) private notifiers: Notifier[]) {}

  alert(user: string, text: string, channels: string[]) {
    return this.notifiers.filter((n) => channels.includes(n.channel)).map((n) => n.send(user, text));
  }
}

@Module({
  providers: [EmailNotifier, SmsNotifier, AlertService, { provide: NOTIFIERS, useFactory: (...all: Notifier[]) => all, inject: [EmailNotifier, SmsNotifier] }],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
const alerts = app.get(AlertService);
console.log(alerts.alert("ann", "Server is down again", ["sms"]));
console.log(alerts.alert("bob", "Deploy finished", ["email", "sms", "push"]));
await app.close();
```

**7.** Що виведе програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

abstract class Clock {
  abstract now(): Date;
}

@Injectable()
class SystemClock extends Clock {
  now() {
    return new Date();
  }
}

class FixedClock extends Clock {
  constructor(private readonly iso: string) {
    super();
  }

  now() {
    return new Date(this.iso);
  }
}

@Injectable()
class SubscriptionPolicy {
  constructor(private clock: Clock) {}

  status(expiresAt: string) {
    const msLeft = new Date(expiresAt).getTime() - this.clock.now().getTime();
    if (msLeft <= 0) return "expired";
    return msLeft < 3 * 24 * 3600 * 1000 ? "expiring soon" : "active";
  }
}

for (const now of ["2026-12-01T00:00:00Z", "2026-12-29T12:00:00Z", "2027-01-02T00:00:00Z"]) {
  @Module({ providers: [SubscriptionPolicy, { provide: Clock, useValue: new FixedClock(now) }] })
  class TestModule {}

  const app = await NestFactory.createApplicationContext(TestModule, { logger: false });
  console.log(now.slice(0, 10), app.get(SubscriptionPolicy).status("2027-01-01T00:00:00Z"));
  await app.close();
}
console.log(new SystemClock() instanceof Clock);
```

**8.** Що виведе програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { Test } from "@nestjs/testing";

abstract class FxRates {
  abstract rate(from: string, to: string): Promise<number>;
}

@Injectable()
class HttpFxRates extends FxRates {
  async rate(): Promise<number> {
    throw new Error("network is not available in tests");
  }
}

@Injectable()
class PriceService {
  constructor(private fx: FxRates) {}

  async inCurrency(cents: number, currency: string) {
    if (currency === "USD") return cents;
    return Math.round(cents * (await this.fx.rate("USD", currency)));
  }
}

@Module({ providers: [PriceService, { provide: FxRates, useClass: HttpFxRates }] })
class PricingModule {}

const calls: string[] = [];
const moduleRef = await Test.createTestingModule({ imports: [PricingModule] })
  .overrideProvider(FxRates)
  .useValue({
    rate: async (from: string, to: string) => {
      calls.push(`${from}->${to}`);
      return 0.9;
    },
  })
  .compile();

const prices = moduleRef.get(PriceService);
console.log(await prices.inCurrency(1000, "USD"), await prices.inCurrency(1000, "EUR"), calls);
```

**9.** Що виведе програма?

```ts
import { DynamicModule, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

abstract class FileStorage {
  abstract save(name: string): string;
}

class LocalStorage extends FileStorage {
  constructor(private dir: string) {
    super();
  }

  save(name: string) {
    return `${this.dir}/${name}`;
  }
}

class S3Storage extends FileStorage {
  constructor(private bucket: string) {
    super();
  }

  save(name: string) {
    return `s3://${this.bucket}/${name}`;
  }
}

type StorageOptions = { driver: "local"; dir: string } | { driver: "s3"; bucket: string };

@Module({})
class StorageModule {
  static forRoot(options: StorageOptions): DynamicModule {
    return {
      module: StorageModule,
      global: true,
      providers: [{ provide: FileStorage, useFactory: () => (options.driver === "s3" ? new S3Storage(options.bucket) : new LocalStorage(options.dir)) }],
      exports: [FileStorage],
    };
  }
}

@Injectable()
class AvatarService {
  constructor(private storage: FileStorage) {}

  upload(userId: string) {
    return this.storage.save(`avatars/${userId}.png`);
  }
}

@Module({ providers: [AvatarService] })
class UsersModule {}

for (const options of [{ driver: "local", dir: "/tmp/uploads" }, { driver: "s3", bucket: "prod-media" }] as StorageOptions[]) {
  @Module({ imports: [StorageModule.forRoot(options), UsersModule] })
  class AppModule {}

  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  console.log(app.get(AvatarService).upload("u42"));
  await app.close();
}
```

**10.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { ModulesContainer, NestFactory } from "@nestjs/core";
import { Injectable } from "@nestjs/common";

@Injectable()
class UsersRepository {}

@Injectable()
class UsersService {}

@Injectable()
class OrdersRepository {}

@Injectable()
class OrdersService {}

@Module({ providers: [UsersRepository, UsersService], exports: [UsersService] })
class UsersModule {}

@Module({ imports: [UsersModule], providers: [OrdersRepository, OrdersService], exports: [OrdersService, OrdersRepository] })
class OrdersModule {}

@Module({ imports: [UsersModule, OrdersModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
const violations: string[] = [];
for (const moduleRef of app.get(ModulesContainer).values()) {
  for (const token of moduleRef.exports) {
    const name = typeof token === "function" ? token.name : String(token);
    if (name.endsWith("Repository")) violations.push(`${moduleRef.metatype.name} exports ${name}`);
  }
}
console.log(violations.length ? violations : "boundaries ok");
await app.close();
```

**11.** Що виведе програма?

```ts
import { Injectable, Module, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { EventEmitter2, EventEmitterModule, OnEvent } from "@nestjs/event-emitter";

@Injectable()
class OrdersService {
  constructor(private events: EventEmitter2) {}

  async place(id: string) {
    console.log(`orders: ${id} saved`);
    await this.events.emitAsync("order.placed", { id });
    return id;
  }
}

@Injectable()
class NotificationsService {
  @OnEvent("order.placed")
  onPlaced(event: { id: string }) {
    console.log(`notifications: email for ${event.id}`);
  }
}

@Injectable()
class LoyaltyService {
  @OnEvent("order.placed")
  async onPlaced(event: { id: string }) {
    console.log(`loyalty: points for ${event.id}`);
  }
}

@Module({ providers: [NotificationsService] })
class NotificationsModule {}

@Module({ providers: [LoyaltyService] })
class LoyaltyModule {}

@Module({ providers: [OrdersService], exports: [OrdersService] })
class OrdersModule {}

@Module({ imports: [EventEmitterModule.forRoot(), OrdersModule, NotificationsModule, LoyaltyModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
await app.init();
console.log("placed", await app.get(OrdersService).place("o-1"));
await app.close();
```

**12.** Що виведе програма?

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory, RouterModule } from "@nestjs/core";

@Controller("reports")
class ReportsController {
  @Get()
  list() {
    return "reports";
  }
}

@Controller()
class StatsController {
  @Get("stats")
  stats() {
    return "stats";
  }
}

@Module({ controllers: [ReportsController] })
class ReportsModule {}

@Module({ controllers: [StatsController] })
class StatsModule {}

@Module({
  imports: [
    ReportsModule,
    StatsModule,
    RouterModule.register([{ path: "admin", children: [{ path: "finance", module: ReportsModule, children: [{ path: "internal", module: StatsModule }] }] }]),
  ],
})
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
app.setGlobalPrefix("api");
await app.listen(0);
const url = await app.getUrl();
for (const path of ["/api/admin/finance/reports", "/api/admin/finance/internal/stats", "/api/admin/stats", "/admin/finance/reports"]) {
  console.log(path, (await fetch(url + path)).status);
}
await app.close();
```

### Рівень 2. Контекст, CQRS і плагіни

**13.** Що виведе програма?

```ts
import { AsyncLocalStorage } from "node:async_hooks";

const als = new AsyncLocalStorage<{ id: string }>();
const show = (label: string) => console.log(label, als.getStore()?.id ?? "none");

als.run({ id: "outer" }, () => {
  show("1");
  als.run({ id: "inner" }, () => {
    show("2");
    setTimeout(() => show("5"), 10);
  });
  show("3");
  Promise.resolve().then(() => show("4"));
});
show("0");
await new Promise((resolve) => setTimeout(resolve, 30));
show("6");
```

**14.** Що виведе програма?

```ts
import { AsyncLocalStorage } from "node:async_hooks";

type Ctx = { requestId: string; queries: string[] };
const als = new AsyncLocalStorage<Ctx>();

const repository = {
  async find(table: string) {
    await new Promise((resolve) => setTimeout(resolve, 5));
    als.getStore()?.queries.push(`SELECT ${table}`);
  },
};

async function handle(requestId: string, tables: string[]) {
  return als.run({ requestId, queries: [] }, async () => {
    await Promise.all(tables.map((t) => repository.find(t)));
    const ctx = als.getStore()!;
    return `${ctx.requestId}: ${ctx.queries.length} queries (${ctx.queries.join(", ")})`;
  });
}

console.log(await Promise.all([handle("r1", ["users", "orders"]), handle("r2", ["products"])]));
```

**15.** Що виведе програма?

```ts
import { Injectable, Module, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AsyncLocalStorage } from "node:async_hooks";

const als = new AsyncLocalStorage<{ tenant: string }>();

@Injectable()
class TenantAwareRepo implements OnModuleInit {
  tenant() {
    const store = als.getStore();
    if (!store) throw new Error("No tenant in context");
    return store.tenant;
  }

  onModuleInit() {
    try {
      console.log("init:", this.tenant());
    } catch (e) {
      console.log("init failed:", (e as Error).message);
    }
  }
}

@Module({ providers: [TenantAwareRepo] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
const repo = app.get(TenantAwareRepo);
console.log("request:", await als.run({ tenant: "acme" }, async () => repo.tenant()));
await app.close();
```

**16.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { CommandBus, CommandHandler, CqrsModule, ICommandHandler } from "@nestjs/cqrs";

class Archive {
  constructor(readonly id: string) {}
}

@CommandHandler(Archive)
class ArchiveHandler implements ICommandHandler<Archive> {
  async execute(command: Archive) {
    return `archived ${command.id}`;
  }
}

@CommandHandler(Archive)
class SoftArchiveHandler implements ICommandHandler<Archive> {
  async execute(command: Archive) {
    return `soft-archived ${command.id}`;
  }
}

for (const providers of [[ArchiveHandler, SoftArchiveHandler], [SoftArchiveHandler, ArchiveHandler]]) {
  @Module({ imports: [CqrsModule.forRoot()], providers })
  class AppModule {}

  try {
    const app = await NestFactory.createApplicationContext(AppModule, { logger: false, abortOnError: false });
    console.log(await app.get(CommandBus).execute(new Archive("doc-1")));
    await app.close();
  } catch (e) {
    console.log("error:", (e as Error).message);
  }
}
```

**17.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { CqrsModule, EventBus, EventsHandler, IEventHandler } from "@nestjs/cqrs";

class UserRegistered {
  constructor(readonly email: string) {}
}

class UserDeleted {
  constructor(readonly email: string) {}
}

@EventsHandler(UserRegistered, UserDeleted)
class AuditHandler implements IEventHandler<UserRegistered | UserDeleted> {
  handle(event: UserRegistered | UserDeleted) {
    console.log(`audit: ${event.constructor.name} ${event.email}`);
  }
}

@EventsHandler(UserRegistered)
class WelcomeHandler implements IEventHandler<UserRegistered> {
  handle(event: UserRegistered) {
    console.log(`welcome: ${event.email}`);
  }
}

@Module({ imports: [CqrsModule.forRoot()], providers: [AuditHandler, WelcomeHandler] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
const bus = app.get(EventBus);
bus.publish(new UserRegistered("ann@x.dev"));
bus.publish(new UserDeleted("bob@x.dev"));
bus.publishAll([new UserRegistered("cid@x.dev"), new UserRegistered("dan@x.dev")]);
console.log("published");
await app.close();
```

**18.** Що виведе програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AggregateRoot, CqrsModule, EventPublisher, EventsHandler, IEventHandler } from "@nestjs/cqrs";

class PriceChanged {
  constructor(readonly sku: string, readonly cents: number) {}
}

class Product extends AggregateRoot {
  constructor(readonly sku: string, public cents: number) {
    super();
  }

  changePrice(cents: number) {
    this.cents = cents;
    this.apply(new PriceChanged(this.sku, cents));
  }
}

@EventsHandler(PriceChanged)
class PriceIndexer implements IEventHandler<PriceChanged> {
  handle(event: PriceChanged) {
    console.log(`  indexed ${event.sku} at ${event.cents}`);
  }
}

@Injectable()
class Catalog {
  constructor(private publisher: EventPublisher) {}

  demo() {
    const plain = new Product("lamp", 1000);
    plain.changePrice(900);
    plain.commit();
    console.log("plain committed, uncommitted left:", plain.getUncommittedEvents().length);

    const merged = this.publisher.mergeObjectContext(new Product("desk", 5000));
    merged.changePrice(4500);
    merged.changePrice(4000);
    console.log("merged before commit, uncommitted:", merged.getUncommittedEvents().length);
    merged.commit();
    console.log("merged after commit, uncommitted:", merged.getUncommittedEvents().length);
    merged.commit();
  }
}

@Module({ imports: [CqrsModule.forRoot()], providers: [PriceIndexer, Catalog] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
app.get(Catalog).demo();
await app.close();
```

**19.** Що виведе програма?

```ts
import { Controller, Module, NotFoundException, Param, Post } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Command, CommandBus, CommandHandler, CqrsModule, ICommandHandler } from "@nestjs/cqrs";

class CancelOrder extends Command<{ status: string }> {
  constructor(readonly orderId: string) {
    super();
  }
}

const statuses = new Map([["o1", "placed"], ["o2", "shipped"]]);

@CommandHandler(CancelOrder)
class CancelOrderHandler implements ICommandHandler<CancelOrder> {
  async execute({ orderId }: CancelOrder) {
    const status = statuses.get(orderId);
    if (!status) throw new NotFoundException(`Order ${orderId} not found`);
    if (status === "shipped") throw new Error("Cannot cancel a shipped order");
    statuses.set(orderId, "cancelled");
    return { status: "cancelled" };
  }
}

@Controller("orders")
class OrdersController {
  constructor(private commands: CommandBus) {}

  @Post(":id/cancel")
  cancel(@Param("id") id: string) {
    return this.commands.execute(new CancelOrder(id));
  }
}

@Module({ imports: [CqrsModule.forRoot()], controllers: [OrdersController], providers: [CancelOrderHandler] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = await app.getUrl();
for (const id of ["o1", "o1", "o2", "o9"]) {
  const res = await fetch(`${url}/orders/${id}/cancel`, { method: "POST" });
  console.log(id, res.status, await res.text());
}
await app.close();
```

**20.** Що виведе програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Command, CommandHandler, CqrsModule, EventBus, ICommand, ICommandHandler, IEvent, ofType, Saga, UnhandledExceptionBus } from "@nestjs/cqrs";
import { map, Observable } from "rxjs";

class PaymentFailed {
  constructor(readonly orderId: string) {}
}

class CancelOrder extends Command<void> {
  constructor(readonly orderId: string) {
    super();
  }
}

@CommandHandler(CancelOrder)
class CancelOrderHandler implements ICommandHandler<CancelOrder> {
  async execute({ orderId }: CancelOrder) {
    if (orderId === "o-locked") throw new Error(`order ${orderId} is locked`);
    console.log(`cancelled ${orderId}`);
  }
}

@Injectable()
class PaymentSagas {
  @Saga()
  paymentFailed = (events$: Observable<IEvent>): Observable<ICommand> => events$.pipe(ofType(PaymentFailed), map((e) => new CancelOrder(e.orderId)));
}

@Injectable()
class Watcher {
  constructor(bus: UnhandledExceptionBus) {
    bus.subscribe(({ exception, cause }) => console.log(`unhandled from ${cause.constructor.name}: ${(exception as Error).message}`));
  }
}

@Module({ imports: [CqrsModule.forRoot()], providers: [CancelOrderHandler, PaymentSagas, Watcher] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
const events = app.get(EventBus);
for (const id of ["o-1", "o-locked", "o-2"]) {
  events.publish(new PaymentFailed(id));
  await new Promise((resolve) => setTimeout(resolve, 10));
}
await app.close();
```

**21.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { CqrsModule, EventBus, EventsHandler, IEventHandler } from "@nestjs/cqrs";

class StockLow {
  constructor(readonly sku: string) {}
}

const log: string[] = [];

@EventsHandler(StockLow)
class SlowSupplierHandler implements IEventHandler<StockLow> {
  async handle(event: StockLow) {
    await new Promise((resolve) => setTimeout(resolve, 20));
    log.push(`supplier notified about ${event.sku}`);
  }
}

@EventsHandler(StockLow)
class DashboardHandler implements IEventHandler<StockLow> {
  handle(event: StockLow) {
    log.push(`dashboard updated for ${event.sku}`);
  }
}

@Module({ imports: [CqrsModule.forRoot()], providers: [SlowSupplierHandler, DashboardHandler] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
const result = await app.get(EventBus).publish(new StockLow("lamp"));
log.push(`publish resolved with ${result}`);
await new Promise((resolve) => setTimeout(resolve, 40));
console.log(log);
await app.close();
```

**22.** Що виведе програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { LazyModuleLoader, NestFactory } from "@nestjs/core";

let configs = 0;

@Injectable()
class AppConfig {
  readonly id = ++configs;
}

@Module({ providers: [AppConfig], exports: [AppConfig] })
class ConfigModule {}

@Injectable()
class ExportService {
  constructor(readonly config: AppConfig) {}
}

@Module({ imports: [ConfigModule], providers: [ExportService] })
class ExportModule {}

@Module({ imports: [ConfigModule] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
const loader = app.get(LazyModuleLoader);
const first = await loader.load(() => ExportModule, { logger: false });
const second = await loader.load(() => ExportModule, { logger: false });
console.log("same module ref:", first === second);
console.log("config shared with eager graph:", first.get(ExportService).config === app.get(AppConfig), "configs created:", configs);
await app.close();
```

**23.** Що виведе програма?

```ts
import { Injectable, Module, OnApplicationBootstrap, Scope } from "@nestjs/common";
import { DiscoveryModule, DiscoveryService, NestFactory } from "@nestjs/core";

const Exporter = DiscoveryService.createDecorator<string>();

@Injectable()
@Exporter("csv")
class CsvExporter {}

@Injectable({ scope: Scope.REQUEST })
@Exporter("pdf")
class PdfExporter {}

@Injectable()
class JsonExporter {}

@Injectable()
class ExporterRegistry implements OnApplicationBootstrap {
  constructor(private discovery: DiscoveryService) {}

  onApplicationBootstrap() {
    for (const wrapper of this.discovery.getProviders({ metadataKey: Exporter.KEY })) {
      console.log(this.discovery.getMetadataByDecorator(Exporter, wrapper), wrapper.name, "static:", wrapper.isDependencyTreeStatic(), "instance:", wrapper.instance ? "yes" : "no");
    }
  }
}

@Module({ imports: [DiscoveryModule], providers: [CsvExporter, PdfExporter, JsonExporter, ExporterRegistry] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
await app.close();
```

### Рівень 3. Питання

**24.** Як ділити Nest-застосунок на модулі і за якими ознаками видно погані межі?

**25.** Що таке модульний моноліт і коли переходити від нього до мікросервісів?

**26.** Коли варто вводити порти й адаптери і чому в Nest для портів зручні абстрактні класи?

**27.** Як розірвати циклічну залежність між модулями чи сервісами?

**28.** Чим AsyncLocalStorage кращий за request scope для контексту запиту, і які в нього ризики?

**29.** Коли CQRS виправданий, а коли шкодить? Як з ним пов'язаний event sourcing?

**30.** Де мають жити бізнес-правила: у сервісах чи в доменних моделях?

**31.** Як організувати транзакцію, що охоплює кілька репозиторіїв і сервісів у межах одного процесу?

**32.** Як організувати конфігурацію для різних середовищ?

**33.** Як має завершуватися Nest-застосунок у Kubernetes чи іншому оркестраторі?

**34.** Що потрібно зробити, щоб Nest-застосунок можна було масштабувати горизонтально?

**35.** Як будувати набір тестів для Nest-застосунку?

### Рівень 4. Практика

**36.** Модуль користувачів має приватний `UsersRepository` (рядки з `id`, `firstName`, `lastName`, `passwordHash`) і публічний фасад `UsersFacade.displayName(id)`, що повертає «Ім'я П.» або `null`. Модуль замовлень використовує лише фасад для `OrdersService.receipt(orderId)`. Покажіть роботу квитанції і те, що спроба інжектити репозиторій у модулі замовлень зупиняє старт.

**37.** Зробіть контекст запиту на AsyncLocalStorage: middleware бере `x-user-id` (або `anonymous`) і відкриває контекст; `NotesRepository.create(text)` сам додає `createdBy` з контексту. Контролер `POST /notes` із затримкою перед збереженням. Надішліть паралельно запити від трьох користувачів і надрукуйте збережені записи.

**38.** Реалізуйте транзакції через AsyncLocalStorage. `Database` зберігає таблиці в пам'яті й має `transaction(fn)`: зміни пишуться в чернетку й застосовуються лише після успіху `fn`. Репозиторії `AccountsRepository` і `LedgerRepository` пишуть у транзакцію з контексту, якщо вона є, інакше — напряму. `TransferService.transfer(from, to, amount)` у транзакції знімає кошти, записує проводку й кидає помилку при недостатньому балансі. Покажіть успішний переказ і невдалий, після якого нічого не змінилося.

**39.** Побудуйте кошик на CQRS: команди `AddItem(cartId, sku, priceCents, qty)` і `RemoveItem(cartId, sku)` змінюють модель запису й публікують події `ItemAdded`/`ItemRemoved`; обробник подій оновлює окрему проєкцію для читання `{ items, totalCents }`; запит `GetCartSummary(cartId)` читає лише проєкцію. Виконайте кілька команд і надрукуйте зведення.

**40.** Опишіть сагу оформлення замовлення: `OrderPlaced` → команда `ReserveStock`; обробник резервування публікує `StockReserved` або `StockReservationFailed` (якщо товару немає); на `StockReservationFailed` сага надсилає компенсуючу команду `CancelOrder`, а на `StockReserved` — `ConfirmOrder`. Надрукуйте журнал кроків для замовлення з наявним і відсутнім товаром.

**41.** Напишіть міні-шину подій на `DiscoveryService`: декоратор методів `@Handles("event.name")` і сервіс `Dispatcher.dispatch(name, payload)`, що при старті знаходить усі позначені методи в провайдерах і викликає їх (з правильним `this`), повертаючи кількість обробників. Покажіть подію з двома обробниками, з одним і без обробників.

**42.** Створіть ієрархію доменних помилок: `DomainError` з полем `code` і підкласи `NotFoundError`, `ConflictError`, `RuleViolation`. Один глобальний фільтр перекладає їх у HTTP-статуси (404, 409, 422) з тілом `{ code, message }`, а інші помилки — у 500 з загальним повідомленням. Сервіс нічого не знає про HTTP. Перевірте чотири випадки.

**43.** Правило повернення: товар можна повернути протягом 14 днів з дати доставки, а товари категорії `hygiene` — не можна взагалі. Реалізуйте `ReturnPolicy` з портом `Clock`, а потім перевірте правило в тесті через `Test.createTestingModule` з фіксованим годинником на межах: 13 днів, рівно 14, 15 днів і категорія `hygiene`.

**44.** Напишіть антикорупційний адаптер: зовнішній сервіс доставки повертає `{ tracking_no, state_code, eta_unix, cost: "12.50" }`, де `state_code` — `1` (прийнято), `2` (в дорозі), `3` (доставлено). Порт `ShipmentsGateway.track(id)` повертає доменний об'єкт `{ trackingNumber, status: "accepted" | "in_transit" | "delivered", eta: Date, costCents }`; невідомий код стану — помилка адаптера. Сценарій `DeliveryInfoService.describe(id)` працює лише з доменним форматом. Зовнішній API імітуйте функцією.

**45.** Зробіть динамічний модуль `FeaturesModule.forRoot(flags)` з сервісом `Features.isOn(name)` і декоратором `@Feature("name")` для маршрутів; глобальний guard повертає 404 (а не 403), якщо функцію вимкнено, щоб її існування не було видно. Перевірте вимкнену й увімкнену функції та маршрут без прапорця.

**46.** Організуйте маршрути двох версій API модулями: `UsersV1Module` і `UsersV2Module` мають контролери `@Controller("users")` з різним форматом відповіді; через `RouterModule` вони змонтовані як `/v1/users` і `/v2/users`, а `HealthModule` — як `/health` поза версіями. Глобальний префікс `api` не застосовується до health. Надрукуйте відповіді на всі маршрути.

**47.** Покажіть коректне завершення: маршрут `GET /slow` відповідає через 200 мс; запит стартує, і через 50 мс викликається `app.close()`. Провайдер логує `beforeApplicationShutdown` і `onApplicationShutdown`. Надрукуйте порядок подій і переконайтеся, що запит завершився успішно, а новий запит після закриття вже не обслуговується.

**48.** Напишіть архітектурну перевірку циклів між модулями: обійдіть граф імпортів з `ModulesContainer` (пошук у глибину) і надрукуйте знайдені цикли іменами модулів. Побудуйте граф, де `CatalogModule` → `PricingModule` → `PromotionsModule` → `CatalogModule` (через `forwardRef`), а `UsersModule` не входить у цикл.

**49.** Створіть «багату» доменну модель `Order` без залежностей від Nest: `addItem(sku, priceCents, qty)` (не можна додавати після оплати, кількість додатна, той самий товар зливається), `pay()` (не можна оплатити порожнє чи вже оплачене), `cancel()` (не можна скасувати оплачене) і обчислюване `totalCents`. Перевірте правила через `node:assert` і надрукуйте `domain rules ok`.

**50.** Завантажуйте важкий модуль звітів ліниво з сервісу `ReportsFacade.generate(kind)`: модуль `AnalyticsModule` з `AnalyticsEngine` (лічильник створень) завантажується через `LazyModuleLoader` лише при першому виклику, а `ReportsFacade` кешує посилання на рушій. Перевірте, що до першого виклику рушій не створено, а після трьох викликів створено один раз.

### Відповіді

1. Результат:

   ```text
   ▶ SecurityModule → h(secret)
   ▶ SilentModule → Nest can't resolve dependencies of the SignupService (?). Please make sure that the argument Hasher at index [0] is available in the AccountsModule module.
   ```
   Модуль може **реекспортувати** імпортований модуль — тоді його публічні провайдери стають частиною публічного API реекспортера. `SecurityModule` так і робить, а `SilentModule` лише імпортує `CryptoModule` для себе: `Hasher` доступний усередині нього, але не тим, хто імпортує `SilentModule`. Імпорт не транзитивний — це й тримає межі.

2. `▶ Nest can't resolve dependencies of the WelcomeService (?). Please make sure that the argument at index [0] is available in the current module.`. Інтерфейс TypeScript зникає після компіляції, тож у метаданих параметра конструктора записано `Object` — Nest не має за чим шукати провайдер, і повідомлення навіть не містить імені аргументу. Рядковий токен `"Mailer"` ніяк не пов'язаний з типом параметра. Варіанти: абстрактний клас як токен (існує в рантаймі) або `@Inject("Mailer")` чи `@Inject(MAILER)` з символом.

3. Результат:

   ```text
   ▶ AuditModule ok audit at 2026-12-08T10:00:00Z
   ▶ TicketsModule Nest can't resolve dependencies of the TicketService (?). Please make sure that the argument IdGenerator at index [0] is available in the TicketsModule module.
   ```
   `@Global()` робить доступними без імпорту лише **експортовані** провайдери модуля: `Clock` видно всім, а `IdGenerator` лишається приватним навіть у глобальному модулі. Глобальний модуль усе одно треба імпортувати один раз (зазвичай у кореневому модулі), щоб він потрапив у граф.

4. Результат:

   ```text
   ▶ pools created: 1
   ▶ same pool: true 1
   ```
   Статичний модуль існує в графі в одному екземплярі, скільки б модулів його не імпортували, і його провайдери — синглтони. Тому `DatabaseModule` можна безпечно імпортувати в кожен модуль, якому потрібна база: пул з'єднань буде один. Інакше з динамічними модулями: два виклики `forRoot` з різними об'єктами опцій створюють два модулі ([05.1-dynamic-modules.md](05.1-dynamic-modules.md)).

5. `▶ Nest cannot export a provider/module that is not a part of the currently processed module (AuthModule). Please verify whether the exported TokenService is available in this particular context.`. Експортувати можна лише те, що модуль сам надає (`providers`) або імпортує (модулі для реекспорту). Nest перевіряє це при старті й зупиняється з поясненням — помилка межі модуля виявляється в момент запуску, а не на першому запиті.

6. Результат:

   ```text
   ▶ [ 'sms to ann: Server is ' ]
   ▶ [ 'email to bob: Deploy finished', 'sms to bob: Deploy fin' ]
   ```
   Nest не має вбудованих «мульти-провайдерів», але фабрика з `inject` збирає кілька реалізацій одного порту в масив під окремим токеном. Сценарій працює з колекцією, не знаючи конкретних каналів; новий канал — новий клас і рядок у `inject`. Канал `push` без реалізації просто не знаходиться.

7. Результат:

   ```text
   ▶ 2026-12-01 active
   ▶ 2026-12-29 expiring soon
   ▶ 2027-01-02 expired
   ▶ true
   ```
   Час — така сама зовнішня залежність, як база: правило, що викликає `new Date()` напряму, неможливо перевірити на межах («за три дні до кінця») без очікування чи підміни глобальних функцій. Порт `Clock` з фіксованою реалізацією робить сценарій детермінованим, а в production провайдером є `SystemClock`.

8. `▶ 1000 900 [ 'USD->EUR' ]`. Тест підміняє порт за його токеном (абстрактним класом), і реальний адаптер з мережею навіть не створюється. Сценарій тестується повністю — з логікою пропуску конвертації для USD, — а дублер заодно записує, з якими аргументами його викликали.

9. Результат:

   ```text
   ▶ /tmp/uploads/avatars/u42.png
   ▶ s3://prod-media/avatars/u42.png
   ```
   Динамічний модуль — порт і адаптер, упаковані для повторного використання: споживач (`AvatarService`) залежить лише від `FileStorage`, а вибір реалізації — рядок конфігурації в кореневому модулі. `global: true` для такого інфраструктурного модуля прибирає потребу імпортувати його в кожен модуль-споживач.

10. `▶ [ 'OrdersModule exports OrdersRepository' ]`. Граф модулів доступний у рантаймі через `ModulesContainer`, тож архітектурні правила можна перевіряти тестом: тут — «жоден модуль не експортує репозиторії». Такий тест у CI ловить порушення меж до рев'ю, і правило перестає залежати від пам'яті рецензента.

11. Результат:

   ```text
   ▶ orders: o-1 saved
   ▶ notifications: email for o-1
   ▶ loyalty: points for o-1
   ▶ placed o-1
   ```
   Модуль замовлень не імпортує ні сповіщення, ні лояльність — він публікує подію, а модулі, яким вона цікава, підписуються. Напрям залежностей розвернуто: нова реакція на замовлення — новий модуль з `@OnEvent`, без змін у `OrdersModule`, і цикл «замовлення ↔ сповіщення» неможливий. `emitAsync` дочікується асинхронних слухачів; подія лишається в пам'яті процесу з усіма наслідками для надійності.

12. Результат:

   ```text
   ▶ /api/admin/finance/reports 200
   ▶ /api/admin/finance/internal/stats 200
   ▶ /api/admin/stats 404
   ▶ /admin/finance/reports 404
   ```
   Дерево `RouterModule` додає префікси від кореня до модуля: `admin/finance` для звітів і `admin/finance/internal` для статистики, а глобальний префікс `api` стоїть перед усіма. Маршрут існує лише за повним шляхом. Перенести статистику в інше місце дерева можна однією зміною в `RouterModule.register`, не чіпаючи контролерів.

13. Результат:

   ```text
   ▶ 1 outer
   ▶ 2 inner
   ▶ 3 outer
   ▶ 0 none
   ▶ 4 outer
   ▶ 5 inner
   ▶ 6 none
   ```
   `run` встановлює сховище лише для синхронного виклику функції та всього асинхронного, що в ній почалося. Вкладений `run` перекриває значення, а після виходу з нього зовнішнє відновлюється. Мікрозадача й таймер, створені всередині, отримують те сховище, що діяло в момент створення, навіть якщо виконуються пізніше. Код поза `run` бачить `undefined`.

14. Результат:

   ```text
   ▶ [
   ▶   'r1: 2 queries (SELECT users, SELECT orders)',
   ▶   'r2: 1 queries (SELECT products)'
   ▶ ]
   ```
   Сховище — звичайний об'єкт: усі асинхронні гілки одного `run` бачать **той самий** об'єкт і можуть його змінювати, а паралельний запит має свій. Так збирають статистику запиту (кількість запитів до бази, час), щоб записати її в лог наприкінці.

15. Результат:

   ```text
   ▶ init failed: No tenant in context
   ▶ request: acme
   ```
   Хуки життєвого циклу, задачі за розкладом, обробники черг і код верхнього рівня виконуються поза будь-яким запитом, і контексту там немає. Код, що залежить від контексту, має або явно відмовляти (як тут — зрозумілою помилкою), або мати безпечну поведінку за замовчуванням; а точки входу, що не є HTTP-запитами, мають самі відкривати `run` з потрібним контекстом.

16. Результат:

   ```text
   ▶ soft-archived doc-1
   ▶ archived doc-1
   ```
   Команда має рівно одного виконавця, але `@nestjs/cqrs` не забороняє зареєструвати другий — останній зареєстрований тихо перекриває попередній, і результат залежить від порядку в `providers`. Дубльований обробник — помилка, яку бачать лише за поведінкою; тест «кожна команда має один обробник» або пошук `@CommandHandler(X)` у рев'ю захищає від неї.

17. Результат:

   ```text
   ▶ audit: UserRegistered ann@x.dev
   ▶ welcome: ann@x.dev
   ▶ audit: UserDeleted bob@x.dev
   ▶ audit: UserRegistered cid@x.dev
   ▶ welcome: cid@x.dev
   ▶ audit: UserRegistered dan@x.dev
   ▶ welcome: dan@x.dev
   ▶ published
   ```
   Одна подія може мати будь-яку кількість обробників, а один обробник — підписатися на кілька подій. Тип події визначається класом об'єкта (`constructor`), тому події — класи, а не прості об'єкти. Стандартна шина викликає синхронні обробники одразу під час `publish`, у порядку реєстрації, тож «published» друкується останнім.

18. Результат:

   ```text
   ▶ plain committed, uncommitted left: 0
   ▶ merged before commit, uncommitted: 2
   ▶   indexed desk at 4500
   ▶   indexed desk at 4000
   ▶ merged after commit, uncommitted: 0
   ```
   `AggregateRoot` лише накопичує події; публікувати їх уміє модель, до якої `EventPublisher` під'єднав шину (`mergeObjectContext`). Модель без цього «комітить» у нікуди: події зникають без помилки. Під'єднана модель публікує всі накопичені події одним `commit()` і очищає список, тож повторний `commit()` нічого не дублює.

19. Результат:

   ```text
   ▶ o1 201 {"status":"cancelled"}
   ▶ o1 201 {"status":"cancelled"}
   ▶ o2 500 {"statusCode":500,"message":"Internal server error"}
   ▶ o9 404 {"message":"Order o9 not found","error":"Not Found","statusCode":404}
   ```
   Команда виконується в межах запиту, тож її виняток проходить звичайним шляхом: `HttpException` стає відповіддю з його статусом, інші помилки — 500. Друга відміна `o1` теж успішна, бо обробник не перевіряє статус `cancelled`. Доменна помилка «не можна скасувати відправлене» як простий `Error` дає 500 — її варто зробити окремим класом і перекласти фільтром у 409 чи 422.

20. Результат:

   ```text
   ▶ cancelled o-1
   ▶ unhandled from CancelOrder: order o-locked is locked
   ▶ cancelled o-2
   ```
   Сага перетворює подію на команду, і шина команд виконує її без того, хто міг би отримати помилку: виняток обробника потрапляє в `UnhandledExceptionBus` з командою як причиною. Сага при цьому живе далі — наступна подія обробляється нормально, бо впала команда, а не потік саги. Компенсації, що можуть не вдатися, потребують повторів і нагляду, а не лише запису в лог.

21. Результат:

   ```text
   ▶ [
   ▶   'dashboard updated for lamp',
   ▶   'publish resolved with undefined',
   ▶   'supplier notified about lamp'
   ▶ ]
   ```
   Стандартний видавець подій нічого не повертає й не чекає обробників: `await publish()` завершується раніше, ніж повільний асинхронний обробник. Тож після `publish` не можна покладатися, що проєкції вже оновлені — читання одразу після команди може повернути старі дані. Якщо потрібна гарантія, обробку роблять частиною команди або використовують видавця, що чекає (наприклад, через outbox і workflows).

22. Результат:

   ```text
   ▶ same module ref: true
   ▶ config shared with eager graph: true configs created: 1
   ```
   Лінивий модуль приєднується до того самого графа, що й завантажені при старті: його імпорти (`ConfigModule`) не створюються вдруге, а беруться наявні, тож синглтони спільні. Повторне завантаження повертає кешоване посилання на модуль без повторного створення провайдерів.

23. Результат:

   ```text
   ▶ pdf PdfExporter static: false instance: yes
   ▶ csv CsvExporter static: true instance: yes
   ```
   `getProviders({ metadataKey })` знаходить лише класи з декоратором — `JsonExporter` без нього не потрапляє в список. У request-scoped провайдера `instance` теж є, але це лише заготовка на прототипі класу без виконаного конструктора й без залежностей — справжні екземпляри з'являються на кожен запит. Тому плагін, що викликає методи знайдених провайдерів, перевіряє `isDependencyTreeStatic()` і для нестатичних отримує екземпляр через `ModuleRef.resolve` у контексті конкретного запиту або пропускає їх.

24. Ділити за бізнес-можливостями (замовлення, платежі, каталог, користувачі), а не за технічними типами класів: модуль має володіти своїми даними (таблицями) й правилами та відкривати назовні вузький API — сервіси-фасади, події, DTO. Добра межа — та, через яку проходить мало викликів і мало знань: інші модулі питають «чи може користувач X купити товар Y», а не читають його таблиці. Ознаки поганих меж: зміна однієї функції постійно зачіпає кілька модулів; модулі імпортують одне одного по колу (`forwardRef`); експортуються репозиторії й сутності; кілька модулів пишуть в одну таблицю; модуль «common» чи «shared» розростається бізнес-логікою; для тестування одного модуля треба підняти половину застосунку; назви сервісів загальні (`DataService`, `HelperService`). Межі уточнюються з часом: дешевше почати з меншої кількості більших модулів і розділяти їх, коли з'являється чітка причина, ніж зливати неправильно розрізані.

25. Модульний моноліт — один процес, одне розгортання й зазвичай одна база, але з внутрішніми межами як у мікросервісів: модулі з публічними API, власними таблицями (чи схемами), без прямого доступу до чужих даних, з взаємодією через фасади й події. Він дає більшість організаційних переваг (незалежна робота над модулями, зрозумілі власники, менше зачеплень) без цін розподіленої системи: мережевих збоїв, розподілених транзакцій, складного розгортання і спостережуваності. Переходити до мікросервісів варто, коли з'являється конкретна причина: різні вимоги до масштабування чи надійності частини системи (обробка медіа, пошук), незалежні цикли розгортання для команд, які заважають одна одній, різні технології, ізоляція збоїв чи безпеки (платежі). Якщо межі модулів чисті, винесення модуля — заміна фасаду на клієнт (`ClientProxy`, HTTP, gRPC) і подій у пам'яті — на брокер з outbox; якщо межі брудні, мікросервіси перетворяться на розподілений моноліт.

26. Порт (абстракція, від якої залежить сценарій) потрібен на межах з тим, що повільне, ненадійне, платне, недетерміноване чи може змінитися: бази й репозиторії, черги й брокери, зовнішні API (платежі, пошта, SMS), файлові сховища, час, генератори ідентифікаторів і випадкових чисел. Виграш: сценарій тестується без інфраструктури, реалізацію можна замінити конфігурацією (локальне сховище ↔ S3), зовнішній формат не просочується в домен (адаптер перекладає). Не варто вводити порти для стабільних утиліт і для речей з однією реалізацією без побічних ефектів — це лише додатковий шар непрямості. В Nest абстрактний клас зручний тим, що існує в рантаймі і сам є токеном DI: метадані конструктора посилаються на нього, тож не потрібні `@Inject(TOKEN)` і окремі символи, а реалізація підставляється через `{ provide: Port, useClass: Adapter }` чи `overrideProvider(Port)` у тестах. Інтерфейс TypeScript зникає при компіляції і потребує окремого токена.

27. Спочатку зрозуміти, чому цикл з'явився: зазвичай два модулі знають один про одного занадто багато, або одна відповідальність розірвана навпіл. Способи, від кращого: 1) інвертувати один із напрямків через події — модуль, що «повідомляє» іншого (замовлення → сповіщення), публікує подію, а інший підписується, і залежність зникає; 2) винести спільну частину в третій модуль, від якого залежать обидва (наприклад, довідник цін, потрібний і каталогу, і кошику); 3) об'єднати модулі, якщо вони насправді одна можливість і завжди змінюються разом; 4) передавати потрібне значення параметром замість інжекції всього сервісу; 5) лише в крайньому разі — `forwardRef` з обох боків, з розумінням, що порядок створення не гарантований і залежність не можна використовувати в конструкторі. Цикли між файлами в ESM ще й ламають ініціалізацію класів (ReferenceError при зверненні до класу до його оголошення), тому інструменти на кшталт `madge --circular` у CI корисні незалежно від Nest.

28. Request scope створює новий екземпляр провайдера на кожен запит і поширюється вгору: усе, що від нього залежить, теж стає request-scoped, тож на кожен запит створюється ланцюжок об'єктів, повільнішає обробка, ускладнюється робота з синглтонами (cron, обробники подій, що не мають запиту). AsyncLocalStorage дозволяє лишити всі провайдери синглтонами, а «поточні» дані тримати в асинхронному контексті, що автоматично проходить через `await`, таймери й колбеки і не змішується між паралельними запитами; це ефективно й працює однаково для HTTP, черг і мікросервісів, якщо контекст відкрити на вході. Ризики: залежність стає неявною (сервіс читає користувача «з повітря», що важче побачити й протестувати — тести мають відкривати `run`); поза контекстом `getStore()` повертає `undefined`, і код має це обробляти; деякі бібліотеки з власними пулами чи чергами колбеків можуть губити контекст (тоді потрібна прив'язка через `AsyncResource.bind`); у сховище легко почати складати все підряд. Розумне використання — інфраструктурні дані запиту: кореляційний ідентифікатор, користувач для аудиту, тенант, поточна транзакція.

29. CQRS виправданий, коли моделі читання й запису помітно різні: запис проходить через складні бізнес-правила агрегатів, а читання потребує денормалізованих представлень (списки з фільтрами, дашборди, пошук), які дорого будувати з нормалізованої моделі; коли команд багато і вони мають явні назви з бізнесу; коли багато побічних реакцій на події. Тоді команди й запити розділяють код, а проєкції для читання оновлюються подіями (часто в іншому сховищі). Шкодить у CRUD-модулях: шини додають непрямість (виклик `commandBus.execute` не показує, хто його обробить), більше файлів на кожну дію, а проєкції, що оновлюються асинхронно, приносять узгодженість, що настає згодом, — користувач не бачить щойно збереженого. Event sourcing — окреме рішення: стан агрегату зберігається не як поточний рядок, а як послідовність подій, з яких він відновлюється; він дає повний аудит, «подорожі в часі» й нові проєкції з історії, але ускладнює зміну схеми подій, запити до поточного стану (потрібні проєкції) і видалення даних (GDPR). CQRS можна використовувати без event sourcing; event sourcing без CQRS майже неможливий.

30. «Анемічна» модель — сутності лише з полями, а вся логіка в сервісах — проста й поширена в Nest-проєктах; вона працює, поки правил мало. Коли правила ростуть, вони дублюються між сервісами (перевірка «чи можна скасувати замовлення» в трьох місцях), а інваріанти легко порушити, змінивши поле напряму. «Багата» модель тримає правила поруч з даними: `order.cancel()` сам перевіряє статус і змінює стан, `order.addItem()` перераховує суму; сервіс застосунку (use case) лише завантажує агрегат, викликає метод, зберігає й публікує події. Такі моделі не залежать від Nest і бази, тож тестуються звичайними юніт-тестами. Практичне правило: контролер — перетворення HTTP у виклик сценарію; сервіс застосунку — оркестрація (транзакція, репозиторії, події, виклики інших модулів); доменна модель — правила й інваріанти. Валідація DTO перевіряє форму вхідних даних, а не бізнес-правила: «сума більша за нуль» може бути і там, і там, а «не можна повернути товар через 30 днів» — лише в домені.

31. Транзакція має належати сценарію (сервісу застосунку), а не окремим репозиторіям: сценарій відкриває її, викликає репозиторії, і всі вони мають працювати через той самий менеджер з'єднання. Способи передати його: явно параметром (`repo.save(order, tx)`) — прозоро, але протягується через усі шари; через AsyncLocalStorage — сценарій відкриває транзакцію і кладе менеджер у контекст, репозиторії беруть його звідти, інакше працюють з пулом (так роблять `nestjs-cls` з `@nestjs-cls/transactional` і подібні); через Unit of Work — об'єкт, що збирає зміни й комітить їх одним кроком (так працюють MikroORM і частково TypeORM). Важливо: виклики зовнішніх систем (HTTP, брокер, пошта) не стають частиною транзакції бази — їх виносять за межі (після коміту) або роблять через outbox, що записується в ту саму транзакцію. Довгі транзакції тримають блокування й з'єднання з пулу, тому в них не роблять мережевих викликів і не чекають користувача. Між сервісами з різними базами транзакцій немає — там саги з компенсаціями.

32. Код один для всіх середовищ, відрізняється лише конфігурація, і вона приходить ззовні — змінними середовища чи сховищем секретів (принцип twelve-factor). На старті вся конфігурація валідується схемою (Joi, Zod, class-validator, Standard Schema) і перетворюється на типізовані об'єкти; застосунок з відсутньою чи неправильною змінною не запускається. Конфігурацію групують за областями (`database`, `auth`, `mail`) через `registerAs` і інжектять типізовано, а не читають `process.env` у довільних місцях. Значення за замовчуванням — лише безпечні й однакові для всіх середовищ (таймаут), а не «localhost для зручності», що потім випадково працює в production. `.env`-файли — лише для локальної розробки й не комітяться (комітиться `.env.example`); секрети не потрапляють у логи (маскування) і в образ контейнера. Прапорці можливостей (feature flags) — окремий механізм для поступового вмикання функцій без розгортання. Різниця між середовищами в поведінці (наприклад, детальні помилки в розробці) визначається явними параметрами конфігурації, а не перевірками `NODE_ENV` у бізнес-коді.

33. Послідовність при розгортанні чи масштабуванні вниз: оркестратор надсилає SIGTERM і (паралельно) прибирає под з балансування, але оновлення маршрутизації займає кілька секунд, тож нові запити ще можуть прийти. Тому: 1) `app.enableShutdownHooks()`, щоб Nest реагував на сигнал; 2) у `beforeApplicationShutdown` спочатку перевести readiness-перевірку в «не готовий» і почекати кілька секунд (або використати preStop-хук з затримкою), щоб балансувальник перестав надсилати трафік; 3) `app.close()` зупиняє прийом нових з'єднань і чекає завершення поточних запитів (`forceCloseConnections: true`, щоб не чекати на keep-alive з'єднання без активних запитів); 4) зупинити воркери черг і cron (дочекатися поточних задач, не брати нових), закрити WebSocket-з'єднання з повідомленням клієнтам; 5) в `onModuleDestroy`/`onApplicationShutdown` закрити пули бази, Redis, брокерів, скинути буфери логів і метрик. Усе це має вкластися в `terminationGracePeriodSeconds` (30 с за замовчуванням), після якого прийде SIGKILL. Liveness-перевірка не повинна залежати від зовнішніх систем, інакше збій бази перезапустить усі поди одночасно.

34. Кожен екземпляр має бути взаємозамінним і без локального стану. Перевірити: сесії й кеш — у Redis чи базі, а не в пам'яті; rate limiting — зі спільним сховищем, інакше ліміт множиться на кількість екземплярів; WebSocket — адаптер Redis (щоб `server.to(room)` доходив до клієнтів на інших екземплярах) і «липкі» сесії для Socket.IO з polling; GraphQL-підписки — `PubSub` через Redis; файли — в об'єктному сховищі, а не на локальному диску; задачі за розкладом — з розподіленим блокуванням або в окремому процесі-воркері, інакше кожен екземпляр виконає задачу; черги — спільний брокер, обробники ідемпотентні; кеш DataLoader — лише на запит. Міграції — окремим кроком, а не при старті кожного екземпляра. Пул з'єднань бази розраховують з урахуванням кількості екземплярів (10 екземплярів × 20 з'єднань = 200 — більше, ніж дозволяє база; часто потрібен PgBouncer). Логи — у stdout у структурованому вигляді з ідентифікатором екземпляра. Корисно розділити процеси за роллю (API, воркери черг, cron) з одного коду, щоб масштабувати їх окремо.

35. Основа — швидкі юніт-тести доменних правил і сценаріїв: доменні моделі тестуються без Nest узагалі, сервіси застосунку — через `Test.createTestingModule` з підміненими портами (фейкові репозиторії в пам'яті, фіксований годинник, фейкові шлюзи). Другий рівень — інтеграційні тести адаптерів з реальною інфраструктурою в контейнерах (Testcontainers): репозиторій проти справжньої бази з міграціями, клієнт черги проти брокера; саме тут ловляться помилки SQL, індексів, транзакцій. Третій — наскрізні тести застосунку через HTTP (supertest чи `fetch` на `app.listen(0)`): кілька ключових сценаріїв з повним ланцюжком middleware, guards, pipes, фільтрів і серіалізації, переважно з реальною базою. Окремо — контрактні тести між сервісами (Pact, перевірка схем OpenAPI/GraphQL на несумісні зміни) і архітектурні тести (межі модулів, відсутність циклів). Тести мають бути незалежними (кожен готує свої дані, транзакція з відкатом чи очищення), детермінованими (без реального часу, випадковості й мережі), а повільні — запускатися в CI паралельно. Мета — впевненість у змінах, а не відсоток покриття.

36. Один з розв'язків:

   ```ts
   import { Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   
   @Injectable()
   class UsersRepository {
     private rows = [{ id: "u1", firstName: "Anna", lastName: "Kovalenko", passwordHash: "$argon2id$..." }];
   
     findById(id: string) {
       return this.rows.find((r) => r.id === id);
     }
   }
   
   @Injectable()
   class UsersFacade {
     constructor(private repo: UsersRepository) {}
   
     displayName(id: string) {
       const user = this.repo.findById(id);
       return user ? `${user.firstName} ${user.lastName[0]}.` : null;
     }
   }
   
   @Module({ providers: [UsersRepository, UsersFacade], exports: [UsersFacade] })
   class UsersModule {}
   
   const orders = new Map([["o1", { userId: "u1", totalCents: 2599 }], ["o2", { userId: "u9", totalCents: 100 }]]);
   
   @Injectable()
   class OrdersService {
     constructor(private users: UsersFacade) {}
   
     receipt(orderId: string) {
       const order = orders.get(orderId)!;
       return `${this.users.displayName(order.userId) ?? "Unknown customer"}: ${(order.totalCents / 100).toFixed(2)} UAH`;
     }
   }
   
   @Module({ imports: [UsersModule], providers: [OrdersService] })
   class OrdersModule {}
   
   const app = await NestFactory.createApplicationContext(OrdersModule, { logger: false });
   console.log(app.get(OrdersService).receipt("o1"));
   console.log(app.get(OrdersService).receipt("o2"));
   await app.close();
   
   @Injectable()
   class LeakyOrdersService {
     constructor(private repo: UsersRepository) {}
   }
   
   @Module({ imports: [UsersModule], providers: [LeakyOrdersService] })
   class LeakyOrdersModule {}
   
   try {
     await NestFactory.createApplicationContext(LeakyOrdersModule, { logger: false, abortOnError: false });
   } catch (e) {
     console.log("boundary violation:", (e as Error).message.split("\n")[0]);
   }
   ```

37. Один з розв'язків:

   ```ts
   import { Body, Controller, Injectable, MiddlewareConsumer, Module, NestMiddleware, NestModule, Post } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { AsyncLocalStorage } from "node:async_hooks";
   import type { NextFunction, Request, Response } from "express";
   
   @Injectable()
   class RequestContext {
     private readonly als = new AsyncLocalStorage<{ userId: string }>();
   
     run(userId: string, fn: () => void) {
       this.als.run({ userId }, fn);
     }
   
     get userId() {
       return this.als.getStore()?.userId ?? "system";
     }
   }
   
   @Injectable()
   class ContextMiddleware implements NestMiddleware {
     constructor(private context: RequestContext) {}
   
     use(req: Request, _res: Response, next: NextFunction) {
       this.context.run(String(req.headers["x-user-id"] ?? "anonymous"), next);
     }
   }
   
   @Injectable()
   class NotesRepository {
     readonly rows: { text: string; createdBy: string }[] = [];
   
     constructor(private context: RequestContext) {}
   
     create(text: string) {
       const row = { text, createdBy: this.context.userId };
       this.rows.push(row);
       return row;
     }
   }
   
   @Controller("notes")
   class NotesController {
     constructor(private notes: NotesRepository) {}
   
     @Post()
     async create(@Body() body: { text: string; delay: number }) {
       await new Promise((resolve) => setTimeout(resolve, body.delay));
       return this.notes.create(body.text);
     }
   }
   
   @Module({ controllers: [NotesController], providers: [RequestContext, NotesRepository] })
   class AppModule implements NestModule {
     configure(consumer: MiddlewareConsumer) {
       consumer.apply(ContextMiddleware).forRoutes("{*path}");
     }
   }
   
   const app = await NestFactory.create(AppModule, { logger: false });
   await app.listen(0);
   const url = `${await app.getUrl()}/notes`;
   const send = (user: string | undefined, text: string, delay: number) =>
     fetch(url, { method: "POST", headers: { "content-type": "application/json", ...(user ? { "x-user-id": user } : {}) }, body: JSON.stringify({ text, delay }) });
   await Promise.all([send("ann", "slow note", 40), send("bob", "fast note", 5), send(undefined, "guest note", 20)]);
   app.get(NotesRepository).create("created by cron");
   console.log(app.get(NotesRepository).rows);
   await app.close();
   ```

38. Один з розв'язків:

   ```ts
   import { Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { AsyncLocalStorage } from "node:async_hooks";
   
   type Writes = Map<string, number>;
   
   @Injectable()
   class Database {
     readonly balances = new Map([["alice", 100], ["bob", 20]]);
     readonly ledger: string[] = [];
     private readonly als = new AsyncLocalStorage<{ balances: Writes; ledger: string[] }>();
   
     get current() {
       return this.als.getStore();
     }
   
     async transaction<T>(fn: () => Promise<T>) {
       const draft = { balances: new Map<string, number>(), ledger: [] as string[] };
       const result = await this.als.run(draft, fn);
       for (const [k, v] of draft.balances) this.balances.set(k, v);
       this.ledger.push(...draft.ledger);
       return result;
     }
   }
   
   @Injectable()
   class AccountsRepository {
     constructor(private db: Database) {}
   
     balance(id: string) {
       return this.db.current?.balances.get(id) ?? this.db.balances.get(id) ?? 0;
     }
   
     setBalance(id: string, value: number) {
       (this.db.current?.balances ?? this.db.balances).set(id, value);
     }
   }
   
   @Injectable()
   class LedgerRepository {
     constructor(private db: Database) {}
   
     record(entry: string) {
       (this.db.current?.ledger ?? this.db.ledger).push(entry);
     }
   }
   
   @Injectable()
   class TransferService {
     constructor(private db: Database, private accounts: AccountsRepository, private ledger: LedgerRepository) {}
   
     transfer(from: string, to: string, amount: number) {
       return this.db.transaction(async () => {
         this.accounts.setBalance(from, this.accounts.balance(from) - amount);
         this.ledger.record(`${from} -> ${to}: ${amount}`);
         this.accounts.setBalance(to, this.accounts.balance(to) + amount);
         if (this.accounts.balance(from) < 0) throw new Error(`Insufficient funds on ${from}`);
         return "ok";
       });
     }
   }
   
   @Module({ providers: [Database, AccountsRepository, LedgerRepository, TransferService] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
   const service = app.get(TransferService);
   const db = app.get(Database);
   const show = (label: string) => console.log(label, Object.fromEntries(db.balances), db.ledger);
   show("start:");
   console.log(await service.transfer("alice", "bob", 30));
   show("after ok:");
   try {
     await service.transfer("bob", "alice", 500);
   } catch (e) {
     console.log((e as Error).message);
   }
   show("after failed:");
   await app.close();
   ```

39. Один з розв'язків:

   ```ts
   import { Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { Command, CommandBus, CommandHandler, CqrsModule, EventBus, EventsHandler, ICommandHandler, IEventHandler, IQueryHandler, Query, QueryBus, QueryHandler } from "@nestjs/cqrs";
   
   class AddItem extends Command<void> {
     constructor(readonly cartId: string, readonly sku: string, readonly priceCents: number, readonly qty: number) {
       super();
     }
   }
   
   class RemoveItem extends Command<void> {
     constructor(readonly cartId: string, readonly sku: string) {
       super();
     }
   }
   
   class ItemAdded {
     constructor(readonly cartId: string, readonly sku: string, readonly priceCents: number, readonly qty: number) {}
   }
   
   class ItemRemoved {
     constructor(readonly cartId: string, readonly sku: string, readonly priceCents: number, readonly qty: number) {}
   }
   
   class GetCartSummary extends Query<{ items: number; totalCents: number }> {
     constructor(readonly cartId: string) {
       super();
     }
   }
   
   const writeModel = new Map<string, Map<string, { priceCents: number; qty: number }>>();
   const readModel = new Map<string, { items: number; totalCents: number }>();
   
   @CommandHandler(AddItem)
   class AddItemHandler implements ICommandHandler<AddItem> {
     constructor(private events: EventBus) {}
   
     async execute({ cartId, sku, priceCents, qty }: AddItem) {
       if (qty <= 0) throw new Error("Quantity must be positive");
       const cart = writeModel.get(cartId) ?? new Map();
       const line = cart.get(sku) ?? { priceCents, qty: 0 };
       line.qty += qty;
       cart.set(sku, line);
       writeModel.set(cartId, cart);
       this.events.publish(new ItemAdded(cartId, sku, priceCents, qty));
     }
   }
   
   @CommandHandler(RemoveItem)
   class RemoveItemHandler implements ICommandHandler<RemoveItem> {
     constructor(private events: EventBus) {}
   
     async execute({ cartId, sku }: RemoveItem) {
       const line = writeModel.get(cartId)?.get(sku);
       if (!line) return;
       writeModel.get(cartId)!.delete(sku);
       this.events.publish(new ItemRemoved(cartId, sku, line.priceCents, line.qty));
     }
   }
   
   @EventsHandler(ItemAdded, ItemRemoved)
   class CartSummaryProjection implements IEventHandler<ItemAdded | ItemRemoved> {
     handle(event: ItemAdded | ItemRemoved) {
       const sign = event instanceof ItemAdded ? 1 : -1;
       const summary = readModel.get(event.cartId) ?? { items: 0, totalCents: 0 };
       summary.items += sign * event.qty;
       summary.totalCents += sign * event.qty * event.priceCents;
       readModel.set(event.cartId, summary);
     }
   }
   
   @QueryHandler(GetCartSummary)
   class GetCartSummaryHandler implements IQueryHandler<GetCartSummary> {
     async execute({ cartId }: GetCartSummary) {
       return readModel.get(cartId) ?? { items: 0, totalCents: 0 };
     }
   }
   
   @Module({ imports: [CqrsModule.forRoot()], providers: [AddItemHandler, RemoveItemHandler, CartSummaryProjection, GetCartSummaryHandler] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
   const commands = app.get(CommandBus);
   const queries = app.get(QueryBus);
   await commands.execute(new AddItem("c1", "lamp", 1500, 2));
   await commands.execute(new AddItem("c1", "bulb", 300, 4));
   await commands.execute(new AddItem("c1", "lamp", 1500, 1));
   console.log("after adds:", await queries.execute(new GetCartSummary("c1")));
   await commands.execute(new RemoveItem("c1", "bulb"));
   console.log("after remove:", await queries.execute(new GetCartSummary("c1")));
   try {
     await commands.execute(new AddItem("c1", "desk", 9000, 0));
   } catch (e) {
     console.log("rejected:", (e as Error).message);
   }
   console.log("other cart:", await queries.execute(new GetCartSummary("c2")));
   await app.close();
   ```

40. Один з розв'язків:

   ```ts
   import { Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { Command, CommandHandler, CqrsModule, EventBus, ICommand, ICommandHandler, IEvent, ofType, Saga } from "@nestjs/cqrs";
   import { map, merge, Observable } from "rxjs";
   
   class OrderPlaced {
     constructor(readonly orderId: string, readonly sku: string) {}
   }
   
   class StockReserved {
     constructor(readonly orderId: string) {}
   }
   
   class StockReservationFailed {
     constructor(readonly orderId: string, readonly reason: string) {}
   }
   
   class ReserveStock extends Command<void> {
     constructor(readonly orderId: string, readonly sku: string) {
       super();
     }
   }
   
   class ConfirmOrder extends Command<void> {
     constructor(readonly orderId: string) {
       super();
     }
   }
   
   class CancelOrder extends Command<void> {
     constructor(readonly orderId: string, readonly reason: string) {
       super();
     }
   }
   
   const journal: string[] = [];
   const stock = new Map([["lamp", 3], ["desk", 0]]);
   
   @CommandHandler(ReserveStock)
   class ReserveStockHandler implements ICommandHandler<ReserveStock> {
     constructor(private events: EventBus) {}
   
     async execute({ orderId, sku }: ReserveStock) {
       journal.push(`${orderId}: reserve ${sku}`);
       const left = stock.get(sku) ?? 0;
       if (left === 0) return this.events.publish(new StockReservationFailed(orderId, `${sku} out of stock`));
       stock.set(sku, left - 1);
       this.events.publish(new StockReserved(orderId));
     }
   }
   
   @CommandHandler(ConfirmOrder)
   class ConfirmOrderHandler implements ICommandHandler<ConfirmOrder> {
     async execute({ orderId }: ConfirmOrder) {
       journal.push(`${orderId}: confirmed`);
     }
   }
   
   @CommandHandler(CancelOrder)
   class CancelOrderHandler implements ICommandHandler<CancelOrder> {
     async execute({ orderId, reason }: CancelOrder) {
       journal.push(`${orderId}: cancelled (${reason})`);
     }
   }
   
   @Injectable()
   class CheckoutSaga {
     @Saga()
     checkout = (events$: Observable<IEvent>): Observable<ICommand> =>
       merge(
         events$.pipe(ofType(OrderPlaced), map((e) => new ReserveStock(e.orderId, e.sku))),
         events$.pipe(ofType(StockReserved), map((e) => new ConfirmOrder(e.orderId))),
         events$.pipe(ofType(StockReservationFailed), map((e) => new CancelOrder(e.orderId, e.reason))),
       );
   }
   
   @Module({ imports: [CqrsModule.forRoot()], providers: [ReserveStockHandler, ConfirmOrderHandler, CancelOrderHandler, CheckoutSaga] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
   const events = app.get(EventBus);
   events.publish(new OrderPlaced("o1", "lamp"));
   events.publish(new OrderPlaced("o2", "desk"));
   await new Promise((resolve) => setTimeout(resolve, 30));
   console.log(journal);
   console.log("lamps left:", stock.get("lamp"));
   await app.close();
   ```

41. Один з розв'язків:

   ```ts
   import { Injectable, Module, OnApplicationBootstrap } from "@nestjs/common";
   import { DiscoveryModule, DiscoveryService, MetadataScanner, NestFactory } from "@nestjs/core";
   
   const Handles = DiscoveryService.createDecorator<string>();
   
   @Injectable()
   class Dispatcher implements OnApplicationBootstrap {
     private handlers = new Map<string, ((payload: unknown) => void)[]>();
   
     constructor(private discovery: DiscoveryService, private scanner: MetadataScanner) {}
   
     onApplicationBootstrap() {
       for (const wrapper of this.discovery.getProviders()) {
         if (!wrapper.instance || !wrapper.isDependencyTreeStatic()) continue;
         const instance = wrapper.instance as Record<string, (payload: unknown) => void>;
         for (const method of this.scanner.getAllMethodNames(Object.getPrototypeOf(instance))) {
           const event = this.discovery.getMetadataByDecorator(Handles, wrapper, method);
           if (!event) continue;
           const list = this.handlers.get(event) ?? [];
           list.push(instance[method].bind(instance));
           this.handlers.set(event, list);
         }
       }
     }
   
     dispatch(event: string, payload: unknown) {
       const list = this.handlers.get(event) ?? [];
       for (const handler of list) handler(payload);
       return list.length;
     }
   }
   
   @Injectable()
   class MailService {
     private sent = 0;
   
     @Handles("user.created")
     welcome(user: { email: string }) {
       this.sent++;
       console.log(`mail #${this.sent}: welcome ${user.email}`);
     }
   }
   
   @Injectable()
   class StatsService {
     @Handles("user.created")
     count() {
       console.log("stats: users +1");
     }
   
     @Handles("user.deleted")
     uncount() {
       console.log("stats: users -1");
     }
   }
   
   @Module({ imports: [DiscoveryModule], providers: [Dispatcher, MailService, StatsService, MetadataScanner] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
   const dispatcher = app.get(Dispatcher);
   console.log("handled by", dispatcher.dispatch("user.created", { email: "ann@x.dev" }));
   console.log("handled by", dispatcher.dispatch("user.deleted", { email: "bob@x.dev" }));
   console.log("handled by", dispatcher.dispatch("user.renamed", {}));
   await app.close();
   ```

42. Один з розв'язків:

   ```ts
   import { ArgumentsHost, Catch, Controller, ExceptionFilter, Get, HttpException, Injectable, Module, Param } from "@nestjs/common";
   import { APP_FILTER, NestFactory } from "@nestjs/core";
   import type { Response } from "express";
   
   class DomainError extends Error {
     constructor(readonly code: string, message: string) {
       super(message);
     }
   }
   
   class NotFoundError extends DomainError {}
   class ConflictError extends DomainError {}
   class RuleViolation extends DomainError {}
   
   const statusByType = new Map<Function, number>([[NotFoundError, 404], [ConflictError, 409], [RuleViolation, 422]]);
   
   @Catch()
   class DomainErrorFilter implements ExceptionFilter {
     catch(error: unknown, host: ArgumentsHost) {
       const res = host.switchToHttp().getResponse<Response>();
       if (error instanceof HttpException) return res.status(error.getStatus()).json(error.getResponse());
       if (error instanceof DomainError) {
         const status = statusByType.get(error.constructor) ?? 400;
         return res.status(status).json({ code: error.code, message: error.message });
       }
       return res.status(500).json({ code: "INTERNAL", message: "Internal server error" });
     }
   }
   
   @Injectable()
   class CouponsService {
     redeem(code: string) {
       if (code === "MISSING") throw new NotFoundError("COUPON_NOT_FOUND", `Coupon ${code} does not exist`);
       if (code === "USED") throw new ConflictError("COUPON_ALREADY_USED", "Coupon was already redeemed");
       if (code === "EXPIRED") throw new RuleViolation("COUPON_EXPIRED", "Coupon expired on 2026-11-30");
       if (code === "BUG") throw new TypeError("Cannot read properties of undefined (reading 'discount')");
       return { code, discountPercent: 10 };
     }
   }
   
   @Controller("coupons")
   class CouponsController {
     constructor(private coupons: CouponsService) {}
   
     @Get(":code/redeem")
     redeem(@Param("code") code: string) {
       return this.coupons.redeem(code);
     }
   }
   
   @Module({ controllers: [CouponsController], providers: [CouponsService, { provide: APP_FILTER, useClass: DomainErrorFilter }] })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule, { logger: false });
   await app.listen(0);
   const url = await app.getUrl();
   for (const code of ["WELCOME", "MISSING", "USED", "EXPIRED", "BUG"]) {
     const res = await fetch(`${url}/coupons/${code}/redeem`);
     console.log(code, res.status, await res.text());
   }
   await app.close();
   ```

43. Один з розв'язків:

   ```ts
   import { Injectable, Module } from "@nestjs/common";
   import { Test } from "@nestjs/testing";
   
   abstract class Clock {
     abstract now(): Date;
   }
   
   @Injectable()
   class SystemClock extends Clock {
     now() {
       return new Date();
     }
   }
   
   @Injectable()
   class ReturnPolicy {
     constructor(private clock: Clock) {}
   
     canReturn(item: { category: string; deliveredAt: string }) {
       if (item.category === "hygiene") return { allowed: false, reason: "hygiene items cannot be returned" };
       const days = (this.clock.now().getTime() - new Date(item.deliveredAt).getTime()) / 86_400_000;
       return days <= 14 ? { allowed: true } : { allowed: false, reason: `delivered ${Math.floor(days)} days ago` };
     }
   }
   
   @Module({ providers: [ReturnPolicy, { provide: Clock, useClass: SystemClock }], exports: [ReturnPolicy] })
   class ReturnsModule {}
   
   const deliveredAt = "2026-12-01T12:00:00Z";
   for (const now of ["2026-12-14T12:00:00Z", "2026-12-15T12:00:00Z", "2026-12-16T12:00:00Z"]) {
     const moduleRef = await Test.createTestingModule({ imports: [ReturnsModule] }).overrideProvider(Clock).useValue({ now: () => new Date(now) }).compile();
     const policy = moduleRef.get(ReturnPolicy);
     console.log(now.slice(0, 10), JSON.stringify(policy.canReturn({ category: "electronics", deliveredAt })), JSON.stringify(policy.canReturn({ category: "hygiene", deliveredAt })));
   }
   ```

44. Один з розв'язків:

   ```ts
   import { Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   
   type Shipment = { trackingNumber: string; status: "accepted" | "in_transit" | "delivered"; eta: Date; costCents: number };
   
   abstract class ShipmentsGateway {
     abstract track(id: string): Promise<Shipment>;
   }
   
   type CarrierResponse = { tracking_no: string; state_code: number; eta_unix: number; cost: string };
   
   const carrierApi = async (id: string): Promise<CarrierResponse> => {
     const data: Record<string, CarrierResponse> = {
       s1: { tracking_no: "NP-001", state_code: 2, eta_unix: 1797148800, cost: "12.50" },
       s2: { tracking_no: "NP-002", state_code: 3, eta_unix: 1796976000, cost: "0.99" },
       s3: { tracking_no: "NP-003", state_code: 9, eta_unix: 0, cost: "5.00" },
     };
     return data[id];
   };
   
   const statuses: Record<number, Shipment["status"]> = { 1: "accepted", 2: "in_transit", 3: "delivered" };
   
   @Injectable()
   class CarrierShipmentsGateway extends ShipmentsGateway {
     async track(id: string): Promise<Shipment> {
       const raw = await carrierApi(id);
       const status = statuses[raw.state_code];
       if (!status) throw new Error(`Carrier returned unknown state ${raw.state_code} for ${raw.tracking_no}`);
       return { trackingNumber: raw.tracking_no, status, eta: new Date(raw.eta_unix * 1000), costCents: Math.round(Number(raw.cost) * 100) };
     }
   }
   
   @Injectable()
   class DeliveryInfoService {
     constructor(private shipments: ShipmentsGateway) {}
   
     async describe(id: string) {
       const s = await this.shipments.track(id);
       const when = s.status === "delivered" ? "delivered" : `expected ${s.eta.toISOString().slice(0, 10)}`;
       return `${s.trackingNumber}: ${s.status.replace("_", " ")}, ${when}, shipping ${s.costCents} cents`;
     }
   }
   
   @Module({ providers: [DeliveryInfoService, { provide: ShipmentsGateway, useClass: CarrierShipmentsGateway }] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
   const info = app.get(DeliveryInfoService);
   for (const id of ["s1", "s2", "s3"]) {
     try {
       console.log(await info.describe(id));
     } catch (e) {
       console.log("adapter error:", (e as Error).message);
     }
   }
   await app.close();
   ```

45. Один з розв'язків:

   ```ts
   import { CanActivate, Controller, DynamicModule, ExecutionContext, Get, Injectable, Module, NotFoundException, SetMetadata } from "@nestjs/common";
   import { APP_GUARD, NestFactory, Reflector } from "@nestjs/core";
   
   const FEATURE_KEY = "feature";
   const Feature = (name: string) => SetMetadata(FEATURE_KEY, name);
   
   @Injectable()
   class Features {
     constructor(private readonly flags: Record<string, boolean>) {}
   
     isOn(name: string) {
       return this.flags[name] === true;
     }
   }
   
   @Injectable()
   class FeatureGuard implements CanActivate {
     constructor(private reflector: Reflector, private features: Features) {}
   
     canActivate(ctx: ExecutionContext) {
       const name = this.reflector.getAllAndOverride<string | undefined>(FEATURE_KEY, [ctx.getHandler(), ctx.getClass()]);
       if (name && !this.features.isOn(name)) throw new NotFoundException();
       return true;
     }
   }
   
   @Module({})
   class FeaturesModule {
     static forRoot(flags: Record<string, boolean>): DynamicModule {
       return {
         module: FeaturesModule,
         global: true,
         providers: [{ provide: Features, useValue: new Features(flags) }, { provide: APP_GUARD, useClass: FeatureGuard }],
         exports: [Features],
       };
     }
   }
   
   @Controller("checkout")
   class CheckoutController {
     @Get("v2")
     @Feature("newCheckout")
     v2() {
       return "new checkout";
     }
   
     @Get("wallet")
     @Feature("walletPayments")
     wallet() {
       return "wallet";
     }
   
     @Get()
     classic() {
       return "classic checkout";
     }
   }
   
   @Module({ imports: [FeaturesModule.forRoot({ newCheckout: true, walletPayments: false })], controllers: [CheckoutController] })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule, { logger: false });
   await app.listen(0);
   const url = await app.getUrl();
   for (const path of ["/checkout/v2", "/checkout/wallet", "/checkout"]) {
     const res = await fetch(url + path);
     console.log(path, res.status, await res.text());
   }
   await app.close();
   ```

46. Один з розв'язків:

   ```ts
   import { Controller, Get, Module } from "@nestjs/common";
   import { NestFactory, RouterModule } from "@nestjs/core";
   
   @Controller("users")
   class UsersV1Controller {
     @Get()
     list() {
       return [{ id: 1, name: "Ann Smith" }];
     }
   }
   
   @Controller("users")
   class UsersV2Controller {
     @Get()
     list() {
       return { data: [{ id: "u_1", firstName: "Ann", lastName: "Smith" }], nextCursor: null };
     }
   }
   
   @Controller()
   class HealthController {
     @Get()
     check() {
       return { status: "ok" };
     }
   }
   
   @Module({ controllers: [UsersV1Controller] })
   class UsersV1Module {}
   
   @Module({ controllers: [UsersV2Controller] })
   class UsersV2Module {}
   
   @Module({ controllers: [HealthController] })
   class HealthModule {}
   
   @Module({
     imports: [
       UsersV1Module,
       UsersV2Module,
       HealthModule,
       RouterModule.register([
         { path: "v1", module: UsersV1Module },
         { path: "v2", module: UsersV2Module },
         { path: "health", module: HealthModule },
       ]),
     ],
   })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule, { logger: false });
   app.setGlobalPrefix("api", { exclude: ["health"] });
   await app.listen(0);
   const url = await app.getUrl();
   for (const path of ["/api/v1/users", "/api/v2/users", "/health", "/api/health", "/v1/users"]) {
     const res = await fetch(url + path);
     console.log(path, res.status, res.status === 200 ? await res.text() : "");
   }
   await app.close();
   ```

47. Один з розв'язків:

   ```ts
   import { BeforeApplicationShutdown, Controller, Get, Injectable, Module, OnApplicationShutdown } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   
   const events: string[] = [];
   
   @Controller()
   class SlowController {
     @Get("slow")
     async slow() {
       events.push("handler started");
       await new Promise((resolve) => setTimeout(resolve, 200));
       events.push("handler finished");
       return "done";
     }
   }
   
   @Injectable()
   class Resources implements BeforeApplicationShutdown, OnApplicationShutdown {
     beforeApplicationShutdown() {
       events.push("beforeApplicationShutdown: stop accepting work");
     }
   
     onApplicationShutdown() {
       events.push("onApplicationShutdown: close pools");
     }
   }
   
   @Module({ controllers: [SlowController], providers: [Resources] })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule, { logger: false });
   await app.listen(0);
   const url = await app.getUrl();
   const inFlight = fetch(`${url}/slow`).then(async (res) => events.push(`response ${res.status} ${await res.text()}`));
   await new Promise((resolve) => setTimeout(resolve, 50));
   const closing = app.close().then(() => events.push("app.close() resolved"));
   await Promise.all([inFlight, closing]);
   try {
     await fetch(`${url}/slow`);
     events.push("late request served");
   } catch {
     events.push("late request refused");
   }
   console.log(events);
   ```

48. Один з розв'язків:

   ```ts
   import { forwardRef, Module } from "@nestjs/common";
   import { ModulesContainer, NestFactory } from "@nestjs/core";
   import type { Module as ModuleRef } from "@nestjs/core/injector/module.js";
   
   @Module({})
   class UsersModule {}
   
   @Module({ imports: [forwardRef(() => PricingModule), UsersModule] })
   class CatalogModule {}
   
   @Module({ imports: [forwardRef(() => PromotionsModule)] })
   class PricingModule {}
   
   @Module({ imports: [forwardRef(() => CatalogModule), UsersModule] })
   class PromotionsModule {}
   
   @Module({ imports: [CatalogModule, UsersModule] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
   const modules = [...app.get(ModulesContainer).values()].filter((m) => !m.metatype.name.startsWith("Internal"));
   const cycles = new Set<string>();
   const visit = (node: ModuleRef, path: ModuleRef[]) => {
     if (path.includes(node)) {
       const cycle = path.slice(path.indexOf(node)).map((m) => m.metatype.name);
       const start = cycle.indexOf([...cycle].sort()[0]);
       cycles.add([...cycle.slice(start), ...cycle.slice(0, start), cycle[start]].join(" -> "));
       return;
     }
     for (const next of node.imports) visit(next, [...path, node]);
   };
   for (const m of modules) visit(m, []);
   console.log(cycles.size ? [...cycles] : "no cycles");
   await app.close();
   ```

49. Один з розв'язків:

   ```ts
   import assert from "node:assert/strict";
   
   class DomainRuleError extends Error {}
   
   class Order {
     private lines = new Map<string, { priceCents: number; qty: number }>();
     private status: "draft" | "paid" | "cancelled" = "draft";
   
     constructor(readonly id: string) {}
   
     get state() {
       return this.status;
     }
   
     get totalCents() {
       let total = 0;
       for (const line of this.lines.values()) total += line.priceCents * line.qty;
       return total;
     }
   
     addItem(sku: string, priceCents: number, qty: number) {
       if (this.status !== "draft") throw new DomainRuleError(`Cannot change a ${this.status} order`);
       if (!Number.isInteger(qty) || qty <= 0) throw new DomainRuleError("Quantity must be a positive integer");
       const line = this.lines.get(sku);
       if (line && line.priceCents !== priceCents) throw new DomainRuleError(`Price of ${sku} changed`);
       this.lines.set(sku, { priceCents, qty: (line?.qty ?? 0) + qty });
     }
   
     pay() {
       if (this.status === "paid") throw new DomainRuleError("Order is already paid");
       if (this.status === "cancelled") throw new DomainRuleError("Cancelled order cannot be paid");
       if (this.lines.size === 0) throw new DomainRuleError("Cannot pay an empty order");
       this.status = "paid";
     }
   
     cancel() {
       if (this.status === "paid") throw new DomainRuleError("Paid order must be refunded, not cancelled");
       this.status = "cancelled";
     }
   }
   
   const order = new Order("o1");
   assert.throws(() => order.pay(), /empty order/);
   order.addItem("lamp", 1500, 2);
   order.addItem("lamp", 1500, 1);
   order.addItem("bulb", 300, 4);
   assert.equal(order.totalCents, 5700);
   assert.throws(() => order.addItem("bulb", 300, 0), /positive integer/);
   assert.throws(() => order.addItem("lamp", 1400, 1), /Price of lamp changed/);
   order.pay();
   assert.equal(order.state, "paid");
   assert.throws(() => order.addItem("desk", 9000, 1), /Cannot change a paid order/);
   assert.throws(() => order.pay(), /already paid/);
   assert.throws(() => order.cancel(), /refunded/);
   const draft = new Order("o2");
   draft.cancel();
   assert.throws(() => draft.pay(), /Cancelled order/);
   console.log("domain rules ok", order.totalCents, draft.state);
   ```

50. Один з розв'язків:

   ```ts
   import { Injectable, Module } from "@nestjs/common";
   import { LazyModuleLoader, NestFactory } from "@nestjs/core";
   
   @Injectable()
   class AnalyticsEngine {
     static created = 0;
   
     constructor() {
       AnalyticsEngine.created++;
     }
   
     run(kind: string) {
       return `${kind} report (engine #${AnalyticsEngine.created})`;
     }
   }
   
   @Module({ providers: [AnalyticsEngine] })
   class AnalyticsModule {}
   
   @Injectable()
   class ReportsFacade {
     private engine?: Promise<AnalyticsEngine>;
     loads = 0;
   
     constructor(private lazy: LazyModuleLoader) {}
   
     private getEngine() {
       this.engine ??= this.lazy.load(() => AnalyticsModule, { logger: false }).then((ref) => {
         this.loads++;
         return ref.get(AnalyticsEngine);
       });
       return this.engine;
     }
   
     async generate(kind: string) {
       return (await this.getEngine()).run(kind);
     }
   }
   
   @Module({ providers: [ReportsFacade] })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
   const reports = app.get(ReportsFacade);
   console.log("engines before:", AnalyticsEngine.created);
   console.log(await Promise.all([reports.generate("sales"), reports.generate("churn")]));
   console.log(await reports.generate("retention"));
   console.log("engines after:", AnalyticsEngine.created, "loads:", reports.loads);
   await app.close();
   ```
