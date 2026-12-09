# NestJS: мікросервіси й транспорти

Мікросервіс у Nest — застосунок, що отримує повідомлення не HTTP-запитами, а через **транспорт**: TCP-з'єднання, брокер повідомлень (Redis, NATS, RabbitMQ, Kafka, MQTT) чи gRPC. Обробники пишуться так само, як контролери: ті самі модулі, DI, pipes, guards, interceptors і фільтри, але замість маршрутів — **шаблони повідомлень** (patterns), а замість відповіді HTTP — відповідь через транспорт або нічого (для подій). Пакет `@nestjs/microservices` ховає відмінності між транспортами за двома операціями: «надіслати запит і дочекатися відповіді» (`send`) і «опублікувати подію» (`emit`). Ця нотатка — про обидва стилі, помилки, гібридні застосунки, gRPC, огляд брокерів, власний транспорт і про те, що змінюється, коли виклик функції стає мережевим повідомленням.

Пов'язані нотатки: [NestJS — зміст](NestJS%20—%20зміст.md), [controllers.md](controllers.md), [modules.md](modules.md), [pipes-and-validation.md](pipes-and-validation.md), [guards.md](guards.md), [interceptors.md](interceptors.md), [exception-filters.md](exception-filters.md), [injection-scopes-and-module-ref.md](injection-scopes-and-module-ref.md), [events-scheduling-and-queues.md](events-scheduling-and-queues.md), [websockets.md](websockets.md), [testing.md](testing.md).

Приклади запускають сервіс і клієнт у тій самій програмі. Під прикладами стоїть блок результатів: `▶` — вивід `console.log`, `[Nest] ... ERROR` — рядок логу Nest, `💥` — виняток, що завершив програму, `✗ рядок N, TSxxxx` — помилка компіляції TypeScript.

---

## 1. Транспорти й два стилі повідомлень

```bash
npm i @nestjs/microservices
```

| Транспорт | Що під ним | Доставка | Типове застосування |
|---|---|---|---|
| `Transport.TCP` | пряме TCP-з'єднання клієнт → сервіс | лише поки обидва онлайн | внутрішні виклики без брокера, прототипи |
| `Transport.REDIS` | Redis pub/sub | ніде не зберігається: нема підписника — повідомлення зникло | прості події між процесами |
| `Transport.NATS` | NATS, черги-групи | at-most-once (JetStream — з підтвердженнями) | швидкі запит-відповідь і події з балансуванням |
| `Transport.RMQ` | RabbitMQ, черги | at-least-once з підтвердженнями | задачі й події, що не можна загубити |
| `Transport.KAFKA` | Kafka, журнал з розділами | зберігається, читачі мають зсуви | потоки подій, аналітика, event sourcing |
| `Transport.MQTT` | MQTT-брокер | QoS 0/1/2 | IoT, пристрої |
| `Transport.GRPC` | HTTP/2 + protobuf | запит-відповідь, потоки | синхронні виклики між сервісами з контрактом |
| `strategy: new X()` | власний клас | як реалізуєте | Pub/Sub хмар, SQS, власні протоколи |

Обробники бувають двох видів:

- **`@MessagePattern(pattern)`** — запит-відповідь. Клієнт викликає `client.send(pattern, data)` і отримує Observable з відповіддю. Помилка обробника доходить до клієнта.
- **`@EventPattern(pattern)`** — подія. Клієнт викликає `client.emit(pattern, data)` і нічого не чекає. Обробників однієї події може бути кілька, усі виконуються. Помилка обробника лишається на стороні сервісу.

Різниця глибша за синтаксис. Запит-відповідь — це синхронна залежність: клієнт не може продовжити без відповіді, і якщо сервіс лежить, клієнт теж «лежить». Подія — повідомлення про факт, що вже стався («замовлення створено»): відправник не знає й не мусить знати, хто її обробить.

---

## 2. Перший мікросервіс і клієнт

Мікросервіс створюється `NestFactory.createMicroservice()` і запускається `listen()`. Обробники — методи **контролерів** (у провайдерах `@MessagePattern` ігнорується).

```ts
import { Controller, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ClientProxyFactory, Ctx, EventPattern, MessagePattern, MicroserviceOptions, Payload, TcpContext, Transport } from "@nestjs/microservices";
import { lastValueFrom } from "rxjs";

@Controller()
class PricingController {
  @MessagePattern({ cmd: "quote" })
  quote(@Payload() items: { sku: string; qty: number }[]) {
    return items.reduce((sum, item) => sum + item.qty * 10, 0);
  }

  @MessagePattern("pricing.currency")
  currency(@Payload("country") country: string, @Ctx() context: TcpContext) {
    return { country, currency: country === "UA" ? "UAH" : "EUR", pattern: context.getPattern() };
  }

  @EventPattern("order.created")
  orderCreated(@Payload() order: { id: number }) {
    console.log("pricing service saw order", order.id);
  }
}

@Module({ controllers: [PricingController] })
class PricingModule {}

const service = await NestFactory.createMicroservice<MicroserviceOptions>(PricingModule, {
  transport: Transport.TCP,
  options: { host: "127.0.0.1", port: 4401 },
});
await service.listen();

const client = ClientProxyFactory.create({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4401 } });
console.log("quote:", await lastValueFrom(client.send({ cmd: "quote" }, [{ sku: "A", qty: 2 }, { sku: "B", qty: 1 }])));
console.log("currency:", await lastValueFrom(client.send("pricing.currency", { country: "UA" })));
client.emit("order.created", { id: 42 });
await new Promise((resolve) => setTimeout(resolve, 50));
await client.close();
await service.close();
```

```text
▶ quote: 30
▶ currency: { country: 'UA', currency: 'UAH', pattern: 'pricing.currency' }
▶ pricing service saw order 42
```

- **Шаблон** — рядок чи об'єкт. Об'єктний шаблон зіставляється за ключами й значеннями (`{ cmd: "quote" }`), рядковий — за точним збігом. У рядкових шаблонах прийнято писати `домен.дія` (`pricing.currency`).
- `@Payload()` — дані повідомлення, `@Payload("country")` — одне поле. `@Ctx()` — контекст транспорту: `TcpContext`, `NatsContext`, `RmqContext`, `KafkaContext` тощо — з деталями, специфічними для транспорту (тема, заголовки, оригінальне повідомлення брокера).
- `send()` повертає Observable; `lastValueFrom` перетворює його на Promise.
- `ClientProxy` **лінивий**: з'єднання відкривається при першому виклику. `await client.connect()` у `onApplicationBootstrap` відкриває його під час старту — тоді недоступний сервіс помітно одразу, а не на першому запиті користувача.

**Клієнт як провайдер.** У застосунку клієнт реєструють через `ClientsModule` — ім'я стає токеном ін'єкції:

```ts
@Module({
  imports: [
    ClientsModule.registerAsync([
      {
        name: "PRICING",
        imports: [ConfigModule],
        inject: [ConfigService],
        useFactory: (config: ConfigService) => ({
          transport: Transport.TCP,
          options: { host: config.getOrThrow("PRICING_HOST"), port: config.getOrThrow<number>("PRICING_PORT") },
        }),
      },
    ]),
  ],
  providers: [CheckoutService],
})
class CheckoutModule {}

@Injectable()
class CheckoutService {
  constructor(@Inject("PRICING") private readonly pricing: ClientProxy) {}

  quote(items: CartItem[]) {
    return lastValueFrom(this.pricing.send<number>({ cmd: "quote" }, items).pipe(timeout(2_000)));
  }
}
```

Опції самого мікросервісу теж можна брати з DI: `createMicroservice(AppModule, { useFactory: (config: ConfigService) => ({ transport, options }), inject: [ConfigService] })`.

---

## 3. `send` і `emit`: холодний і гарячий Observable

```ts
import { Controller, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ClientProxyFactory, MessagePattern, MicroserviceOptions, Transport } from "@nestjs/microservices";
import { firstValueFrom, interval, lastValueFrom, map, take, timeout, toArray } from "rxjs";

let reserved = 0;

@Controller()
class StockController {
  @MessagePattern("stock.reserve")
  reserve() {
    reserved++;
    return reserved;
  }

  @MessagePattern("stock.levels")
  levels() {
    return interval(10).pipe(take(3), map((i) => ({ warehouse: `W${i + 1}`, qty: (i + 1) * 5 })));
  }

  @MessagePattern("stock.slow")
  async slow() {
    await new Promise((resolve) => setTimeout(resolve, 200));
    return "finally";
  }
}

@Module({ controllers: [StockController] })
class StockModule {}

const service = await NestFactory.createMicroservice<MicroserviceOptions>(StockModule, { transport: Transport.TCP, options: { host: "127.0.0.1", port: 4402 } });
await service.listen();
const client = ClientProxyFactory.create({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4402 } });

const reservation$ = client.send("stock.reserve", { sku: "A" });
await new Promise((resolve) => setTimeout(resolve, 50));
console.log("reserved before subscribe:", reserved);
await lastValueFrom(reservation$);
await lastValueFrom(reservation$);
console.log("reserved after two subscriptions:", reserved);

console.log("all levels:", await lastValueFrom(client.send("stock.levels", {}).pipe(toArray())));
console.log("last level:", await lastValueFrom(client.send("stock.levels", {})));
console.log("first level:", await firstValueFrom(client.send("stock.levels", {})));

try {
  await lastValueFrom(client.send("stock.slow", {}).pipe(timeout(50)));
} catch (e) {
  console.log("slow:", (e as Error).name);
}
await client.close();
await service.close();
```

```text
▶ reserved before subscribe: 0
▶ reserved after two subscriptions: 2
▶ all levels: [
▶   { warehouse: 'W1', qty: 5 },
▶   { warehouse: 'W2', qty: 10 },
▶   { warehouse: 'W3', qty: 15 }
▶ ]
▶ last level: { warehouse: 'W3', qty: 15 }
▶ first level: { warehouse: 'W1', qty: 5 }
▶ slow: TimeoutError
```

- `send()` — **холодний** Observable: без підписки повідомлення не надсилається взагалі, а кожна підписка надсилає його знову. Два `lastValueFrom` на одному Observable — два резервування. Результат `send` не зберігають «на потім» і не передають у кілька місць без `shareReplay`.
- `emit()` — **гарячий**: подія надсилається одразу, навіть без підписки. Підписка на результат `emit` лише повідомляє, що подію передано транспорту (для брокера — що брокер її прийняв), а не що її обробили.
- Обробник, що повертає Observable, відповідає кількома значеннями. `lastValueFrom` дасть останнє, `firstValueFrom` — перше (і відпише від решти), `toArray()` — усі.
- `send()` не має таймауту за замовчуванням. Без `timeout()` клієнт чекатиме, поки з'єднання не закриється. Таймаут на кожен мережевий виклик обов'язковий.
- Сервіс, що отримав таймаут від клієнта, своєї роботи не скасовує: `stock.slow` все одно відпрацював. Повторний запит після таймауту може виконати дію вдруге — звідси вимога ідемпотентності (розділ 12).

---

## 4. Помилки

Обробник кидає `RpcException` — клієнт отримує помилку з її змістом. Будь-який інший виняток (зокрема `HttpException`) стає `{ status: "error", message: "Internal server error" }`.

```ts
import { Controller, Module, NotFoundException } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ClientProxyFactory, EventPattern, MessagePattern, MicroserviceOptions, Payload, RpcException, Transport } from "@nestjs/microservices";
import { lastValueFrom } from "rxjs";

@Controller()
class UsersController {
  @MessagePattern("users.find")
  find(@Payload() id: number) {
    if (id === 1) throw new RpcException("user is blocked");
    if (id === 2) throw new RpcException({ code: "USER_NOT_FOUND", id });
    if (id === 3) throw new NotFoundException("user 3 not found");
    if (id === 4) throw new Error("connection to postgres://admin:secret@db lost");
    return { id, name: "ann" };
  }

  @EventPattern("users.deleted")
  deleted(@Payload() id: number) {
    throw new Error(`cleanup failed for user ${id}`);
  }
}

@Module({ controllers: [UsersController] })
class UsersModule {}

const service = await NestFactory.createMicroservice<MicroserviceOptions>(UsersModule, { transport: Transport.TCP, options: { host: "127.0.0.1", port: 4403 } });
await service.listen();
const client = ClientProxyFactory.create({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4403 } });

for (const id of [1, 2, 3, 4, 5]) {
  try {
    console.log(id, "→", JSON.stringify(await lastValueFrom(client.send("users.find", id))));
  } catch (e) {
    console.log(id, "→ error", JSON.stringify(e));
  }
}
try {
  await lastValueFrom(client.send("users.unknown", 1));
} catch (e) {
  console.log("unknown pattern →", JSON.stringify(e));
}
client.emit("users.deleted", 7);
client.emit("users.renamed", 7);
await new Promise((resolve) => setTimeout(resolve, 50));
await client.close();
await service.close();
```

```text
▶ 1 → error {"status":"error","message":"user is blocked"}
▶ 2 → error {"code":"USER_NOT_FOUND","id":2}
▶ 3 → error {"status":"error","message":"Internal server error"}
▶ 4 → error {"status":"error","message":"Internal server error"}
▶ 5 → {"id":5,"name":"ann"}
▶ unknown pattern → "There is no matching message handler defined in the remote service."
[Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [RpcExceptionsHandler] Error: connection to postgres://admin:secret@db lost
[Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [Server] There is no matching event handler defined in the remote service. Event pattern: users.renamed
[Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [RpcExceptionsHandler] Error: cleanup failed for user 7
```

- `RpcException("text")` → `{ status: "error", message }`; `RpcException(object)` → сам об'єкт. Клієнт отримує **не екземпляр `Error`**, а звичайне значення — `e instanceof Error` для нього хибне, стеку немає.
- `HttpException` у мікросервісі не перекладається — як і в шлюзах WebSocket. Сервіси, спільні для HTTP і мікросервісу, потребують фільтра-перекладача.
- Невідомий шаблон дає помилку-рядок «There is no matching message handler defined in the remote service.», а невідома подія лише логується на стороні сервісу.
- Помилка обробника події логується сервісом і **не** доходить до відправника: він не дізнається, що прибирання не відбулося. Надійна обробка подій — справа транспорту (повтори, черга «мертвих» повідомлень) і самого обробника.
- Звичайні помилки логуються з контекстом `RpcExceptionsHandler`, `HttpException` і `RpcException` — ні (це «очікувані» помилки).

**Фільтри.** Фільтр для мікросервісів повертає Observable — помилку, яку отримає клієнт:

```ts
import { ArgumentsHost, Catch, Controller, HttpException, Module, NotFoundException, RpcExceptionFilter, UseFilters } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { BaseRpcExceptionFilter, ClientProxyFactory, MessagePattern, MicroserviceOptions, Transport } from "@nestjs/microservices";
import { lastValueFrom, throwError } from "rxjs";

@Catch(HttpException)
class HttpToRpcFilter implements RpcExceptionFilter<HttpException> {
  catch(exception: HttpException, host: ArgumentsHost) {
    const rpc = host.switchToRpc();
    return throwError(() => ({ status: exception.getStatus(), message: exception.message, pattern: rpc.getContext().getPattern() }));
  }
}

@Catch()
class LoggingFilter extends BaseRpcExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    console.log("logged:", (exception as Error).message);
    return super.catch(exception, host);
  }
}

@Controller()
@UseFilters(LoggingFilter, HttpToRpcFilter)
class CatalogController {
  @MessagePattern("catalog.get")
  get() {
    throw new NotFoundException("sku A-1 is discontinued");
  }

  @MessagePattern("catalog.crash")
  crash() {
    throw new TypeError("cannot read properties of undefined");
  }
}

@Module({ controllers: [CatalogController] })
class CatalogModule {}

const service = await NestFactory.createMicroservice<MicroserviceOptions>(CatalogModule, { transport: Transport.TCP, options: { host: "127.0.0.1", port: 4404 } });
await service.listen();
const client = ClientProxyFactory.create({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4404 } });
for (const pattern of ["catalog.get", "catalog.crash"]) {
  try {
    await lastValueFrom(client.send(pattern, {}));
  } catch (e) {
    console.log(pattern, "→", JSON.stringify(e));
  }
}
await client.close();
await service.close();
```

```text
▶ catalog.get → {"status":404,"message":"sku A-1 is discontinued","pattern":"catalog.get"}
▶ logged: cannot read properties of undefined
▶ catalog.crash → {"status":"error","message":"Internal server error"}
```

Фільтри на одному рівні перевіряються з кінця списку: для `NotFoundException` спрацював `HttpToRpcFilter`, а `TypeError` дістався `LoggingFilter`, який залогував її й передав базовій логіці. Глобальні фільтри мікросервісу реєструють `service.useGlobalFilters()` чи `APP_FILTER` у його модулі.

---

## 5. Pipes, guards, interceptors і хуки перед запитом

Усе працює, як у HTTP, з тим самим правилом, що й у шлюзах: до клієнта доходить лише `RpcException`. `ValidationPipe` без `exceptionFactory` дає «Internal server error»; guard, що повернув `false`, — `RpcException("Forbidden resource")`. `ExecutionContext.getType()` — `"rpc"`, `switchToRpc()` дає `getData()` і `getContext()`.

```ts
import { CallHandler, CanActivate, Controller, ExecutionContext, Injectable, Module, NestInterceptor, UseGuards, UseInterceptors, UsePipes, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ClientProxyFactory, MessagePattern, MicroserviceOptions, Payload, RpcException, TcpContext, Transport } from "@nestjs/microservices";
import { IsInt, IsPositive, IsString } from "class-validator";
import { AsyncLocalStorage } from "node:async_hooks";
import { lastValueFrom, Observable, tap } from "rxjs";

const requestContext = new AsyncLocalStorage<{ correlationId: string }>();

class ChargeDto {
  @IsString()
  orderId: string;

  @IsInt()
  @IsPositive()
  amountCents: number;
}

@Injectable()
class InternalCallerGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    return context.switchToRpc().getContext<TcpContext>().getMetadata()?.["x-caller"] === "checkout";
  }
}

@Injectable()
class TimingInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    const pattern = context.switchToRpc().getContext<TcpContext>().getPattern();
    return next.handle().pipe(tap(() => console.log(`[${context.getType()}] ${pattern} done, correlation ${requestContext.getStore()?.correlationId}`)));
  }
}

@Controller()
@UseGuards(InternalCallerGuard)
@UseInterceptors(TimingInterceptor)
class PaymentsController {
  @MessagePattern("payments.charge")
  @UsePipes(new ValidationPipe({ exceptionFactory: (errors) => new RpcException(errors.flatMap((e) => Object.values(e.constraints ?? {}))) }))
  charge(@Payload() dto: ChargeDto) {
    return { charged: dto.amountCents, order: dto.orderId };
  }
}

@Module({ controllers: [PaymentsController], providers: [InternalCallerGuard] })
class PaymentsModule {}

const service = await NestFactory.createMicroservice<MicroserviceOptions>(PaymentsModule, { transport: Transport.TCP, options: { host: "127.0.0.1", port: 4405 } });
service.registerPreRequestHook((context, next) => {
  const correlationId = context.switchToRpc().getContext<TcpContext>().getMetadata()?.["x-correlation-id"] ?? "none";
  return new Observable((subscriber) => requestContext.run({ correlationId }, () => next().subscribe(subscriber)));
});
await service.listen();

const call = async (caller: string, data: object) => {
  const client = ClientProxyFactory.create({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4405 } });
  client.setOnDispatchHook((packet) => {
    packet.metadata = { "x-caller": caller, "x-correlation-id": `req-${caller}` };
  });
  try {
    console.log(caller, "→", JSON.stringify(await lastValueFrom(client.send("payments.charge", data))));
  } catch (e) {
    console.log(caller, "→ error", JSON.stringify(e));
  }
  await client.close();
};
await call("checkout", { orderId: "o-1", amountCents: 4999 });
await call("checkout", { orderId: "o-2", amountCents: -5 });
await call("reports", { orderId: "o-3", amountCents: 100 });
await service.close();
```

```text
▶ [rpc] payments.charge done, correlation req-checkout
▶ checkout → {"charged":4999,"order":"o-1"}
▶ checkout → error ["amountCents must be a positive number"]
▶ reports → error {"status":"error","message":"Forbidden resource"}
```

- **Метадані** — значення поза тілом повідомлення (ідентифікатор кореляції, хто викликає, тенант, мова). Клієнт додає їх у `setOnDispatchHook`, сервіс читає `context.getMetadata()`. TCP і Redis передають їх у пакеті, NATS, Kafka, RabbitMQ, MQTT 5 і gRPC — у заголовках.
- **Хуки перед запитом** (`registerPreRequestHook`) — аналог middleware для мікросервісів: виконуються до guards, глобально для всіх обробників, реєструються до `listen()`. Типове застосування — `AsyncLocalStorage` з ідентифікатором кореляції, доступним у guards, сервісах і логах.
- Guard тут перевіряє, хто викликає, за метаданими. Це не автентифікація: метадані може підставити будь-хто, хто має доступ до мережі сервісу. Справжній захист внутрішніх викликів — мережева ізоляція, TLS (з взаємною перевіркою сертифікатів), підписані токени сервісів.

---

## 6. Scope запиту й контекст

Request-scoped провайдер у мікросервісі створюється на кожне повідомлення. Токен `CONTEXT` дає `RequestContext` з шаблоном, даними й контекстом транспорту.

```ts
import { Controller, Inject, Injectable, Module, Scope } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ClientProxyFactory, CONTEXT, MessagePattern, MicroserviceOptions, type RequestContext, TcpContext, Transport } from "@nestjs/microservices";
import { lastValueFrom } from "rxjs";

let created = 0;

@Injectable({ scope: Scope.REQUEST })
class TenantContext {
  readonly instance = ++created;

  constructor(@Inject(CONTEXT) private readonly request: RequestContext<unknown, TcpContext>) {}

  get tenant() {
    return this.request.getContext().getMetadata()?.tenant ?? "default";
  }
}

@Controller()
class ReportsController {
  constructor(private readonly tenant: TenantContext) {}

  @MessagePattern("reports.daily")
  daily() {
    return { tenant: this.tenant.tenant, instance: this.tenant.instance };
  }
}

@Module({ controllers: [ReportsController], providers: [TenantContext] })
class ReportsModule {}

const service = await NestFactory.createMicroservice<MicroserviceOptions>(ReportsModule, { transport: Transport.TCP, options: { host: "127.0.0.1", port: 4406 } });
await service.listen();
const client = ClientProxyFactory.create({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4406 } });
for (const tenant of ["acme", "globex"]) {
  client.setOnDispatchHook((packet) => {
    packet.metadata = { tenant };
  });
  console.log(await lastValueFrom(client.send("reports.daily", {})));
}
await client.close();
await service.close();
```

```text
▶ { tenant: 'acme', instance: 1 }
▶ { tenant: 'globex', instance: 2 }
```

---

## 7. Гібридний застосунок

Один процес може обслуговувати HTTP і кілька транспортів одночасно: `app.connectMicroservice()` додає слухача до HTTP-застосунку. Контролер може мати і маршрути, і шаблони повідомлень.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Inject, Injectable, Module } from "@nestjs/common";
import { APP_GUARD, NestFactory } from "@nestjs/core";
import { ClientProxy, ClientsModule, MessagePattern, Transport } from "@nestjs/microservices";
import { lastValueFrom } from "rxjs";

@Injectable()
class AuditGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    console.log("  guard for", context.getType());
    return true;
  }
}

@Controller("inventory")
class InventoryController {
  constructor(@Inject("INVENTORY") private readonly client: ClientProxy) {}

  @Get("count")
  count() {
    return lastValueFrom(this.client.send("inventory.count", {}));
  }

  @MessagePattern("inventory.count")
  rpcCount() {
    return { items: 128 };
  }
}

@Module({
  imports: [ClientsModule.register([{ name: "INVENTORY", transport: Transport.TCP, options: { host: "127.0.0.1", port: 4407 } }])],
  controllers: [InventoryController],
  providers: [{ provide: APP_GUARD, useClass: AuditGuard }],
})
class AppModule {}

for (const inheritAppConfig of [false, true]) {
  console.log("inheritAppConfig:", inheritAppConfig);
  const app = await NestFactory.create(AppModule);
  app.connectMicroservice({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4407 } }, { inheritAppConfig });
  await app.listen(0);
  await app.startAllMicroservices();
  const res = await fetch(`${await app.getUrl()}/inventory/count`);
  console.log("  http:", res.status, await res.text());
  await app.close();
}
```

```text
▶ inheritAppConfig: false
▶   guard for http
▶   http: 200 {"items":128}
▶ inheritAppConfig: true
▶   guard for http
▶   guard for rpc
▶   http: 200 {"items":128}
```

- Глобальні pipes, guards, interceptors і фільтри HTTP-застосунку (і `useGlobal*`, і `APP_*`) **не** застосовуються до підключених мікросервісів, якщо не вказати `inheritAppConfig: true`. Без цього прапорця guard, що захищає HTTP, не захищає ті самі дані через TCP. `useGlobal*()` треба викликати до `connectMicroservice()`.
- Порядок важливий: `startAllMicroservices()` до `listen()`/`init()` починає приймати повідомлення ще до завершення хуків життєвого циклу (`onModuleInit`, `onApplicationBootstrap`). Тут спочатку `listen()`, потім мікросервіси.
- У гібриді з кількома транспортами обробник прив'язують до одного з них другим аргументом: `@MessagePattern("time.us", Transport.NATS)`.

---

## 8. gRPC

gRPC — RPC поверх HTTP/2 з контрактом у `.proto`-файлі: сервіси, методи й типи повідомлень описано схемою, дані кодуються бінарним protobuf. На відміну від інших транспортів, тут контракт явний і перевіряється на обох боках, а клієнти можна генерувати для будь-якої мови.

```bash
npm i @grpc/grpc-js @grpc/proto-loader
```

Файл `catalog.proto`:

Файл `catalog.proto`:

```proto
syntax = "proto3";

package catalog;

service ProductsService {
  rpc FindOne (ProductById) returns (Product);
  rpc ListByCategory (Category) returns (stream Product);
  rpc Import (stream Product) returns (ImportSummary);
}

message ProductById {
  int32 id = 1;
}

message Category {
  string name = 1;
}

message Product {
  int32 id = 1;
  string name = 2;
  int64 price_cents = 3;
  bool in_stock = 4;
  repeated string tags = 5;
}

message ImportSummary {
  int32 imported = 1;
}
```

```ts
import { Controller, Inject, Injectable, Module, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ClientGrpc, ClientsModule, GrpcExceptionFilter, GrpcMethod, GrpcNotFoundException, GrpcStreamMethod, MicroserviceOptions, Transport } from "@nestjs/microservices";
import { Metadata } from "@grpc/grpc-js";
import { join } from "node:path";
import { count, from, lastValueFrom, map, Observable, ReplaySubject, toArray } from "rxjs";

interface Product {
  id: number;
  name: string;
  priceCents: number | string;
  inStock: boolean;
  tags: string[];
}

const products: Product[] = [
  { id: 1, name: "Keyboard", priceCents: 4999, inStock: true, tags: ["usb"] },
  { id: 2, name: "Mouse", priceCents: 1999, inStock: false, tags: [] },
];

@Controller()
class ProductsController {
  @GrpcMethod("ProductsService", "FindOne")
  findOne(data: { id: number }, metadata: Metadata) {
    console.log("server: tenant", metadata.get("x-tenant")[0] ?? "-");
    const product = products.find((p) => p.id === data.id);
    if (!product) throw new GrpcNotFoundException(`product ${data.id} not found`);
    return product;
  }

  @GrpcMethod("ProductsService")
  listByCategory() {
    return from(products);
  }

  @GrpcStreamMethod("ProductsService")
  import(stream: Observable<Product>) {
    return stream.pipe(count(), map((imported) => ({ imported })));
  }
}

interface ProductsService {
  findOne(data: { id: number }, metadata?: Metadata): Observable<Product>;
  listByCategory(data: { name: string }): Observable<Product>;
  import(stream: Observable<Partial<Product>>): Observable<{ imported: number }>;
}

const grpcOptions = { package: "catalog", protoPath: join(import.meta.dirname, "catalog.proto"), url: "127.0.0.1:50061" };

@Module({ controllers: [ProductsController] })
class CatalogServiceModule {}

@Injectable()
class CatalogClient implements OnModuleInit {
  products: ProductsService;

  constructor(@Inject("CATALOG") private readonly client: ClientGrpc) {}

  onModuleInit() {
    this.products = this.client.getService<ProductsService>("ProductsService");
  }
}

@Module({
  imports: [ClientsModule.register([{ name: "CATALOG", transport: Transport.GRPC, options: grpcOptions }])],
  providers: [CatalogClient],
})
class StorefrontModule {}

const server = await NestFactory.createMicroservice<MicroserviceOptions>(CatalogServiceModule, { transport: Transport.GRPC, options: grpcOptions });
server.useGlobalFilters(new GrpcExceptionFilter());
await server.listen();

const storefront = await NestFactory.createApplicationContext(StorefrontModule);
const catalog = storefront.get(CatalogClient).products;
const metadata = new Metadata();
metadata.set("x-tenant", "acme");

console.log("one:", await lastValueFrom(catalog.findOne({ id: 1 }, metadata)));
try {
  await lastValueFrom(catalog.findOne({ id: 7 }));
} catch (e) {
  const err = e as { code: number; details: string };
  console.log("missing: code", err.code, "details:", err.details);
}
console.log("list:", (await lastValueFrom(catalog.listByCategory({ name: "all" }).pipe(toArray()))).map((p) => `${p.name}: ${p.tags ? `${p.tags.length} tags` : "no tags field"}`));
const upload = new ReplaySubject<Partial<Product>>();
upload.next({ id: 3, name: "Monitor" });
upload.next({ id: 4, name: "Webcam" });
upload.complete();
console.log("import:", await lastValueFrom(catalog.import(upload)));
await storefront.close();
await server.close();
```

```text
▶ server: tenant acme
▶ one: {
▶   id: 1,
▶   name: 'Keyboard',
▶   priceCents: Long { low: 4999, high: 0, unsigned: false },
▶   inStock: true,
▶   tags: [ 'usb' ]
▶ }
▶ server: tenant -
▶ missing: code 5 details: product 7 not found
▶ list: [ 'Keyboard: 1 tags', 'Mouse: no tags field' ]
▶ import: { imported: 2 }
```

- `@GrpcMethod(service, method)` прив'язує обробник до методу з `.proto`. Без другого аргументу ім'я методу береться з імені обробника з великої літери (`listByCategory` → `ListByCategory`). `@MessagePattern` для gRPC не використовується.
- Клієнт — `ClientGrpc` з `getService<T>(name)`: методи в camelCase, кожен повертає Observable. Інтерфейс сервісу на TypeScript пишуть вручну або генерують з `.proto` (`ts-proto`).
- **Поля**: `price_cents` став `priceCents` (proto-loader за замовчуванням перетворює імена; `keepCase: true` залишає як є). `int64` за замовчуванням приходить об'єктом `Long` (`{ low, high, unsigned }`), а не числом — тому що JavaScript-число не вміщує всі 64-бітні значення. Опція `loader: { longs: String }` (або `Number`, якщо значення гарантовано малі) робить його рядком.
- **Порожні повторювані поля зникають**: у protobuf 3 порожній `repeated` не кодується, і без `loader: { arrays: true }` клієнт отримує об'єкт без цього поля — у «Mouse» немає `tags` зовсім, і `product.tags.length` падає. Так само `0`, `""` і `false` на дроті не відрізнити від «не задано»: для «немає значення» в контракті використовують `optional` чи обгортки.
- **Помилки**: `GrpcNotFoundException` з `GrpcExceptionFilter` дає справжній статус gRPC (`5`, NOT_FOUND). Простий `RpcException` і будь-які інші винятки — статус `2` (UNKNOWN), що клієнт не може осмислено обробити.
- **Потоки**: обробник, що повертає Observable з кількох значень, — серверний потік (`returns (stream Product)`); `@GrpcStreamMethod` отримує Observable вхідних повідомлень — клієнтський чи двонаправлений потік. `@GrpcStreamCall` дає сирий потік gRPC.
- **Метадані** gRPC — аналог заголовків: другий аргумент методу клієнта і другий параметр обробника.
- Нумерація полів (`= 1`, `= 2`) — частина контракту: поля додають з новими номерами, старі номери не використовують повторно. Так старі й нові версії сервісів читають повідомлення одне одного.

---

## 9. Брокери повідомлень: що важливо знати

Приклади вище використовують TCP і gRPC, бо вони працюють без зовнішнього сервера. З брокерами код обробників той самий — змінюються опції транспорту й, головне, гарантії доставки.

```ts
NestFactory.createMicroservice(AppModule, {
  transport: Transport.RMQ,
  options: {
    urls: ["amqp://localhost:5672"],
    queue: "orders",
    queueOptions: { durable: true },
    noAck: false,
    prefetchCount: 10,
  },
});

@EventPattern("order.created")
async handle(@Payload() order: OrderCreated, @Ctx() context: RmqContext) {
  await this.orders.project(order);
  context.getChannelRef().ack(context.getMessage());
}
```

**RabbitMQ.** Повідомлення лежить у черзі, доки його не підтвердять. `noAck: false` вмикає ручне підтвердження: обробник викликає `ack()` після успішної обробки; якщо процес упав до `ack`, брокер віддасть повідомлення іншому споживачеві. Це доставка **хоча б раз** (at-least-once): те саме повідомлення може прийти двічі, тож обробник має бути ідемпотентним. `prefetchCount` обмежує кількість непідтверджених повідомлень на споживача. `durable` черги й постійні повідомлення переживають перезапуск брокера. Невдалі повідомлення через `nack` без повторної постановки йдуть у чергу «мертвих» повідомлень (dead-letter exchange), налаштовану на черзі.

**Kafka.** Не черга, а журнал: повідомлення зберігаються незалежно від того, хто їх прочитав, кожна група споживачів має власні зсуви (offsets). Тема ділиться на розділи (partitions); порядок гарантовано лише в межах розділу, а розділ обирається за ключем повідомлення — тож події одного замовлення з ключем `orderId` обробляються по черзі. Кількість паралельних споживачів у групі обмежена кількістю розділів. Запит-відповідь у Kafka реалізовано через окремі теми відповідей — це дорого; Kafka природна для подій. Зсув фіксується після обробки (автоматично чи вручну `commitOffsets`), тож при збоях — знову at-least-once.

**NATS.** Дуже швидкий pub/sub з вбудованим запит-відповідь. Базовий NATS не зберігає повідомлення: немає підписника — повідомлення зникло (at-most-once). **Черги-групи** (`queue: "workers"`) розподіляють повідомлення між екземплярами сервісу, без групи кожен екземпляр отримує копію. JetStream додає збереження й підтвердження.

**Redis.** Транспорт на pub/sub: повідомлення отримують лише підписники, що онлайн в момент публікації; кожен екземпляр сервісу отримує копію (балансування немає). Підходить для некритичних подій; для надійних задач — черги (BullMQ, [events-scheduling-and-queues.md](events-scheduling-and-queues.md)).

**MQTT.** Протокол для пристроїв з поганим зв'язком: рівні QoS (0 — щонайбільше раз, 1 — хоча б раз, 2 — рівно раз між клієнтом і брокером), «заповіти» (повідомлення при обриві), збережені повідомлення.

Спільне для всіх: **«рівно один раз» наскрізно не гарантує жоден брокер** — між «обробив» і «підтвердив» завжди може статися збій. Практична відповідь — at-least-once + ідемпотентні обробники.

---

## 10. Власний транспорт

Транспорт — пара класів: сервер (наслідує `Server`) отримує повідомлення й викликає зареєстровані обробники, клієнт (наслідує `ClientProxy`) надсилає їх. Ось транспорт у пам'яті процесу — найкоротший спосіб побачити, що Nest робить усередині:

```ts
import { Controller, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { BaseRpcContext, ClientProxy, CustomTransportStrategy, EventPattern, MessagePattern, Payload, ReadPacket, Server, WritePacket } from "@nestjs/microservices";
import { EventEmitter } from "node:events";
import { lastValueFrom } from "rxjs";

const bus = new EventEmitter();

class InMemoryServer extends Server implements CustomTransportStrategy {
  listen(callback: () => void) {
    console.log("registered patterns:", [...this.messageHandlers.keys()]);
    bus.on("packet", (packet: ReadPacket & { id?: string }, reply: (response: WritePacket) => void) => this.onPacket(packet, reply));
    callback();
  }

  private async onPacket(packet: ReadPacket & { id?: string }, reply: (response: WritePacket) => void) {
    const pattern = this.normalizePattern(packet.pattern);
    const context = new BaseRpcContext([pattern]);
    const handler = this.getHandlerByPattern(pattern);
    if (!handler) return reply({ err: `no handler for ${pattern}`, isDisposed: true });
    if (handler.isEventHandler) return this.handleEvent(pattern, packet, context);
    const response$ = this.transformToObservable(await handler(packet.data, context));
    this.send(response$, reply);
  }

  close() {
    bus.removeAllListeners("packet");
  }

  on() {
    throw new Error("not supported");
  }

  unwrap<T>(): T {
    return bus as T;
  }
}

class InMemoryClient extends ClientProxy {
  async connect() {
    return bus;
  }

  async close() {}

  unwrap<T>(): T {
    return bus as T;
  }

  protected publish(packet: ReadPacket, callback: (packet: WritePacket) => void) {
    bus.emit("packet", this.assignPacketId(packet), callback);
    return () => {};
  }

  protected async dispatchEvent<T>(packet: ReadPacket) {
    bus.emit("packet", packet, () => {});
    return undefined as T;
  }
}

@Controller()
class GreetingsController {
  @MessagePattern("greet")
  greet(@Payload() name: string) {
    return `hello, ${name}`;
  }

  @EventPattern("greeted")
  greeted(@Payload() name: string) {
    console.log("event: greeted", name);
  }
}

@Module({ controllers: [GreetingsController] })
class AppModule {}

const service = await NestFactory.createMicroservice(AppModule, { strategy: new InMemoryServer() });
await service.listen();
const client = new InMemoryClient();
console.log(await lastValueFrom(client.send("greet", "ann")));
client.emit("greeted", "ann");
try {
  await lastValueFrom(client.send("missing", 1));
} catch (e) {
  console.log("error:", e);
}
await service.close();
```

```text
▶ registered patterns: [ 'greet', 'greeted' ]
▶ hello, ann
▶ event: greeted ann
▶ error: no handler for missing
```

Що видно зсередини: `messageHandlers` — мапа шаблон → обробник (вже загорнутий у pipes, guards, interceptors і фільтри); обробник повертає значення чи Observable, а `Server.send` перетворює потік на пакети відповіді з `isDisposed` на останньому; клієнт присвоює запиту `id`, щоб зіставити відповідь. Справжній транспорт робить те саме, але між процесами: серіалізує пакет, відправляє через брокер, підписується на канал відповідей.

---

## 11. Формат пакетів і сумісність

Пакети TCP і Redis мають фіксований формат, тож з сервісом Nest може говорити програма без `@nestjs/microservices`:

```text
запит:     { "pattern": "sum", "data": [1, 2], "id": "b7e1c0" }
відповідь: { "id": "b7e1c0", "response": 3, "isDisposed": true }
помилка:   { "id": "b7e1c0", "err": { "status": "error", "message": "..." } }
подія:     { "pattern": "user.created", "data": { "id": 42 } }
```

TCP-транспорт додає перед JSON довжину тексту й `#` (`25#{"pattern":...}`); довжина — у символах UTF-16, а не байтах. Без `isDisposed` у відповіді клієнт Nest отримає значення, але `send()` ніколи не завершиться. Серіалізацію можна замінити (`serializer`/`deserializer` в опціях) — наприклад, щоб говорити з наявною системою в її форматі.

Дані повідомлення проходять через JSON (для gRPC — protobuf): `Date` стає рядком, `Map` і `Set` — порожнім об'єктом, класи втрачають прототип. Контракт повідомлень — це DTO з простими типами, які обидві сторони валідують.

---

## 12. Надійність розподілених викликів

Коли виклик функції стає мережевим повідомленням, з'являються нові режими збою: сервіс недоступний, повідомлення загублено, відповідь загублено (а дію виконано), повідомлення прийшло двічі, повідомлення прийшли не в тому порядку. Кожен з них треба врахувати явно.

```ts
import { Controller, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ClientProxyFactory, MessagePattern, MicroserviceOptions, Payload, Transport } from "@nestjs/microservices";
import { catchError, lastValueFrom, of, retry, timeout } from "rxjs";

const processed = new Map<string, { chargeId: string }>();
let attempts = 0;

@Controller()
class BillingController {
  @MessagePattern("billing.charge")
  async charge(@Payload() request: { idempotencyKey: string; amount: number }) {
    attempts++;
    const existing = processed.get(request.idempotencyKey);
    if (existing) return { ...existing, replay: true };
    const result = { chargeId: `ch-${processed.size + 1}` };
    processed.set(request.idempotencyKey, result);
    if (attempts === 1) await new Promise((resolve) => setTimeout(resolve, 150));
    return { ...result, replay: false };
  }
}

@Module({ controllers: [BillingController] })
class BillingModule {}

const client = ClientProxyFactory.create({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4408 } });
try {
  await lastValueFrom(client.send("billing.charge", { idempotencyKey: "k", amount: 1 }).pipe(timeout(100)));
} catch (e) {
  console.log("service down:", (e as Error).message || (e as { code?: string }).code);
}

const service = await NestFactory.createMicroservice<MicroserviceOptions>(BillingModule, { transport: Transport.TCP, options: { host: "127.0.0.1", port: 4408 } });
await service.listen();
const charge = (idempotencyKey: string) =>
  lastValueFrom(
    client.send("billing.charge", { idempotencyKey, amount: 4999 }).pipe(
      timeout(100),
      retry({ count: 2, delay: 20 }),
      catchError((e) => of({ failed: (e as Error).name })),
    ),
  );
console.log("order-77:", await charge("order-77"));
console.log("handler calls:", attempts, "charges created:", processed.size);
await client.close();
await service.close();
```

```text
▶ service down: connect ECONNREFUSED 127.0.0.1:4408
▶ order-77: { chargeId: 'ch-1', replay: true }
▶ handler calls: 2 charges created: 1
```

Перший виклик тривав довше за таймаут — клієнт повторив запит, хоча сервіс уже створив платіж. Ключ ідемпотентності перетворив повтор на безпечне повернення наявного результату: обробник викликано двічі, платіж — один.

- **Таймаут** на кожен виклик — щоб недоступний сервіс не тримав запити користувачів (і пам'ять) вічно.
- **Повтори** — лише для ідемпотентних операцій, з затримкою, що зростає (`retry({ count, delay })`), і обмеженою кількістю: інакше повтори від тисяч клієнтів добивають сервіс, що й так перевантажений.
- **Ідемпотентність** — ключ запиту (від клієнта, з ідентифікатора замовлення) і таблиця оброблених ключів на сервісі; для подій — ідентифікатор події й перевірка «вже оброблено» в тій самій транзакції, що й зміна даних.
- **Запобіжник (circuit breaker)** — після серії збоїв перестати викликати сервіс на якийсь час і одразу повертати запасний результат.
- **Outbox** — щоб «зберегти замовлення» й «опублікувати `order.created`» не розійшлися (база оновилась, а подія загубилася, чи навпаки), подію записують у таблицю `outbox` у тій самій транзакції, а окремий процес публікує її в брокер і позначає відправленою.
- **Саги** — бізнес-операція через кілька сервісів (оплата → резерв складу → доставка) без розподіленої транзакції: кожен крок має компенсацію (повернути гроші, зняти резерв), яку запускають при збої наступного кроку.
- **Кореляція** — ідентифікатор, що проходить метаданими через усі виклики й логи (розділ 5), щоб відновити шлях запиту між сервісами.

---

## 13. Тестування

Обробник мікросервісу — метод контролера: модульні тести викликають його напряму, підміняючи залежності. `ClientProxy` у сервісах, що викликають інші сервіси, підмінюють об'єктом з `send`/`emit`, що повертають Observable. Інтеграційний тест піднімає мікросервіс на справжньому транспорті й надсилає повідомлення справжнім клієнтом.

```ts
import { Controller, Inject, Injectable, Module } from "@nestjs/common";
import { ClientProxy, ClientProxyFactory, ClientsModule, MessagePattern, MicroserviceOptions, Payload, Transport } from "@nestjs/microservices";
import { Test } from "@nestjs/testing";
import { lastValueFrom, of } from "rxjs";

@Injectable()
class ShippingService {
  constructor(@Inject("PRICING") private readonly pricing: ClientProxy) {}

  async estimate(weightKg: number) {
    const rate = await lastValueFrom(this.pricing.send<number>("pricing.rate", { weightKg }));
    return { weightKg, cost: rate * weightKg };
  }
}

@Controller()
class ShippingController {
  constructor(private readonly shipping: ShippingService) {}

  @MessagePattern("shipping.estimate")
  estimate(@Payload("weightKg") weightKg: number) {
    return this.shipping.estimate(weightKg);
  }
}

@Module({
  imports: [ClientsModule.register([{ name: "PRICING", transport: Transport.TCP, options: { port: 4999 } }])],
  controllers: [ShippingController],
  providers: [ShippingService],
})
class ShippingModule {}

const sent: unknown[] = [];
const moduleRef = await Test.createTestingModule({ imports: [ShippingModule] })
  .overrideProvider("PRICING")
  .useValue({
    send: (pattern: string, data: unknown) => {
      sent.push({ pattern, data });
      return of(3);
    },
  })
  .compile();

console.log("unit:", await moduleRef.get(ShippingController).estimate(2));
console.log("pricing called with:", sent);

const service = moduleRef.createNestMicroservice<MicroserviceOptions>({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4409 } });
await service.listen();
const client = ClientProxyFactory.create({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4409 } });
console.log("e2e:", await lastValueFrom(client.send("shipping.estimate", { weightKg: 5 })));
await client.close();
await service.close();
```

```text
▶ unit: { weightKg: 2, cost: 6 }
▶ pricing called with: [ { pattern: 'pricing.rate', data: { weightKg: 2 } } ]
▶ e2e: { weightKg: 5, cost: 15 }
```

`moduleRef.createNestMicroservice()` створює мікросервіс з тестового модуля, з усіма підмінами. Для контрактів між командами корисні контрактні тести: споживач фіксує, які повідомлення надсилає й яких відповідей чекає, а постачальник перевіряє, що їм відповідає.

---

## Кілька способів зрозуміти

**1. Як контролери без HTTP.** Мікросервіс у Nest — той самий застосунок: модулі, провайдери, контролери. Замість `@Get("users/:id")` — `@MessagePattern("users.find")`, замість `@Body()` — `@Payload()`, замість `Request` — `@Ctx()`. Pipes, guards, interceptors і фільтри працюють за тими самими правилами, лише `HttpException` замінено на `RpcException`, а тип контексту — `"rpc"`. Тому один код бізнес-логіки можна викликати через HTTP, TCP, Kafka й gRPC — змінюється лише вхідний шар.

**2. Через питання «хто чекає?».** `send` — дзвінок: клієнт тримає слухавку, поки не відповіли; сервіс-адресат мусить бути живий зараз. `emit` — лист у поштову скриньку: відправник пішов далі, а коли й хто прочитає — справа скриньки (брокера). Більшість архітектурних рішень — це вибір між ними: синхронні виклики прості, але зв'язують доступність сервісів; події розв'язують сервіси, але вимагають думати про порядок, дублікати й узгодженість, що настає пізніше.

**3. Через вісім помилок розподілених обчислень.** Мережа ненадійна, затримка не нульова, пропускна здатність не безмежна, топологія змінюється. Звідси обов'язкові таймаути, обмежені повтори, ідемпотентність, кореляційні ідентифікатори й готовність до того, що «відповідь не прийшла» не означає «дію не виконано». Мікросервіси перетворюють виклики функцій на мережеві повідомлення — і кожна з цих помилок стає вашою.

**4. Через межі відповідальності.** Мікросервіси — передусім організаційна межа: окремі команди, окремі розгортання, окремі бази. Якщо сервіси розгортаються разом і ділять базу, це розподілений моноліт — гірший за звичайний. Nest дозволяє почати з модульного моноліту (чіткі модулі, спілкування через інтерфейси й події) і винести модуль в окремий сервіс, коли для цього з'явиться причина — замінивши виклик сервісу на `ClientProxy` і подію в пам'яті на подію брокера.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| `@MessagePattern` у провайдері | обробник не реєструється, «no matching message handler» | лише в контролерах |
| `client.send()` без підписки | повідомлення не надсилається | `lastValueFrom`, `subscribe` |
| два `lastValueFrom` на одному `send()` | запит надсилається двічі | один виклик, або `shareReplay` |
| `send()` без `timeout()` | запит висить до обриву з'єднання | `timeout(ms)` на кожен виклик |
| повтори неідемпотентної операції | подвійні платежі, дублікати | ключ ідемпотентності на сервісі |
| `HttpException` у мікросервісі | клієнт отримує «Internal server error» | `RpcException` чи фільтр-перекладач |
| `ValidationPipe` без `exceptionFactory` | деталі валідації губляться | `exceptionFactory` з `RpcException` |
| `e instanceof Error` на клієнті | помилка — звичайний об'єкт | перевіряти поля (`status`, `code`) |
| очікувати помилку від `emit` | помилка обробника події лише логується | повтори й DLQ у брокері |
| глобальні guards HTTP у гібриді | мікросервіс не захищений | `inheritAppConfig: true` |
| `startAllMicroservices()` до `listen()` | повідомлення до завершення `onModuleInit` | спочатку `listen()`/`init()` |
| два `@MessagePattern` з однаковим шаблоном | виконується лише останній зареєстрований | унікальні шаблони |
| gRPC `int64` як число | приходить об'єкт `Long` | `loader: { longs: String }` |
| gRPC порожній `repeated` | поле відсутнє, `.length` падає | `loader: { arrays: true }` |
| простий `RpcException` у gRPC | статус UNKNOWN | `Grpc*Exception` + `GrpcExceptionFilter` |
| `Date`/`Map`/класи в повідомленні | приходять рядком, `{}`, простим об'єктом | прості DTO, перетворення на межі |
| запис у базу і публікація події окремо | подія губиться чи публікується без змін | outbox |
| довіра до метаданих як до автентифікації | будь-хто в мережі підставить заголовок | mTLS, підписані токени сервісів |

## Шпаргалка

```ts
NestFactory.createMicroservice<MicroserviceOptions>(AppModule, { transport: Transport.TCP, options: { host, port } })
NestFactory.createMicroservice(AppModule, { useFactory: (config) => ({ transport, options }), inject: [ConfigService] })
app.connectMicroservice(options, { inheritAppConfig: true }); await app.listen(port); await app.startAllMicroservices();
@MessagePattern("domain.action") handler(@Payload() data, @Payload("id") id, @Ctx() ctx: TcpContext)
@EventPattern("domain.happened")
ClientsModule.register([{ name: "TOKEN", transport, options }])  @Inject("TOKEN") client: ClientProxy
lastValueFrom(client.send(pattern, data).pipe(timeout(2_000), retry({ count: 2, delay: 100 })))
client.emit(pattern, data)  client.connect()  client.close()  client.setOnDispatchHook((packet) => { packet.metadata = {...} })
throw new RpcException("msg" | object)
@Catch() class F extends BaseRpcExceptionFilter { catch(e, host) { return super.catch(e, host) } }
class F implements RpcExceptionFilter { catch(e, host) { return throwError(() => payload) } }
service.registerPreRequestHook((ctx, next) => next())
@Inject(CONTEXT) ctx: RequestContext
@GrpcMethod("Service", "Method")  @GrpcStreamMethod()  client.getService<T>("Service")  GrpcExceptionFilter  GrpcNotFoundException
options: { package, protoPath, url, loader: { keepCase, longs: String, defaults: true, arrays: true } }
class S extends Server implements CustomTransportStrategy { listen(cb) {} close() {} }   createMicroservice(M, { strategy: new S() })
moduleRef.createNestMicroservice(options)
```

```text
send = запит-відповідь, холодний Observable; emit = подія, гарячий
лише RpcException доходить до клієнта зі змістом; помилки подій лише логуються
до клієнта — не Error, а простий об'єкт чи рядок
таймаут на кожен виклик; повтори лише ідемпотентних операцій
брокери: at-least-once → ідемпотентні обробники; outbox для «записати + опублікувати»
гібрид: глобальні enhancers не успадковуються без inheritAppConfig
gRPC: int64 → Long, порожній repeated зникає (arrays: true), статуси через Grpc*Exception
```

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що виведе програма?

```ts
import { Controller, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ClientProxyFactory, MessagePattern, MicroserviceOptions, Transport } from "@nestjs/microservices";
import { lastValueFrom } from "rxjs";

@Injectable()
class HealthService {
  @MessagePattern("health.check")
  check() {
    return "ok";
  }
}

@Controller()
class InfoController {
  @MessagePattern("info.version")
  version() {
    return "1.4.2";
  }
}

@Module({ controllers: [InfoController], providers: [HealthService] })
class AppModule {}

const service = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, { transport: Transport.TCP, options: { host: "127.0.0.1", port: 4410 } });
await service.listen();
const client = ClientProxyFactory.create({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4410 } });
for (const pattern of ["info.version", "health.check"]) {
  try {
    console.log(pattern, "→", await lastValueFrom(client.send(pattern, {})));
  } catch (e) {
    console.log(pattern, "→", e);
  }
}
await client.close();
await service.close();
```

**2.** Що виведе програма?

```ts
import { Controller, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ClientProxyFactory, MessagePattern, MicroserviceOptions, Transport } from "@nestjs/microservices";
import { lastValueFrom } from "rxjs";

@Controller()
class ReportsController {
  @MessagePattern({ service: "reports", cmd: "build" })
  build() {
    return "built";
  }
}

@Module({ controllers: [ReportsController] })
class AppModule {}

const service = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, { transport: Transport.TCP, options: { host: "127.0.0.1", port: 4411 } });
await service.listen();
const client = ClientProxyFactory.create({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4411 } });
for (const pattern of [{ service: "reports", cmd: "build" }, { cmd: "build", service: "reports" }, { cmd: "build" }, '{"cmd":"build","service":"reports"}']) {
  try {
    console.log(JSON.stringify(pattern), "→", await lastValueFrom(client.send(pattern, {})));
  } catch {
    console.log(JSON.stringify(pattern), "→ no handler");
  }
}
await client.close();
await service.close();
```

**3.** Що виведе програма?

```ts
import { Controller, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ClientProxyFactory, EventPattern, MessagePattern, MicroserviceOptions, Payload, Transport } from "@nestjs/microservices";
import { lastValueFrom } from "rxjs";

@Controller()
class OrdersController {
  @MessagePattern("orders.total")
  totalV1() {
    return "v1";
  }

  @MessagePattern("orders.total")
  totalV2() {
    return "v2";
  }
}

@Controller()
class NotificationsController {
  @EventPattern("orders.paid")
  email(@Payload() id: number) {
    console.log("email for order", id);
  }
}

@Controller()
class AnalyticsController {
  @EventPattern("orders.paid")
  track(@Payload() id: number) {
    console.log("analytics for order", id);
  }
}

@Module({ controllers: [OrdersController, NotificationsController, AnalyticsController] })
class AppModule {}

const service = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, { transport: Transport.TCP, options: { host: "127.0.0.1", port: 4412 } });
await service.listen();
const client = ClientProxyFactory.create({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4412 } });
console.log("total:", await lastValueFrom(client.send("orders.total", {})));
client.emit("orders.paid", 7);
await new Promise((resolve) => setTimeout(resolve, 50));
await client.close();
await service.close();
```

**4.** Що виведе програма?

```ts
import { Controller, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ClientProxyFactory, MessagePattern, MicroserviceOptions, Payload, Transport } from "@nestjs/microservices";
import { lastValueFrom } from "rxjs";

class Money {
  constructor(public amount: number, public currency: string) {}

  format() {
    return `${this.amount} ${this.currency}`;
  }
}

@Controller()
class InspectController {
  @MessagePattern("inspect")
  inspect(@Payload() data: { when: Date; tags: Set<string>; price: Money; missing: undefined; ratio: number }) {
    return {
      when: typeof data.when,
      tags: JSON.stringify(data.tags),
      priceHasFormat: typeof (data.price as Money).format,
      hasMissing: "missing" in data,
      ratio: data.ratio,
    };
  }
}

@Module({ controllers: [InspectController] })
class AppModule {}

const service = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, { transport: Transport.TCP, options: { host: "127.0.0.1", port: 4413 } });
await service.listen();
const client = ClientProxyFactory.create({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4413 } });
console.log(await lastValueFrom(client.send("inspect", { when: new Date(0), tags: new Set(["a"]), price: new Money(5, "EUR"), missing: undefined, ratio: NaN })));
await client.close();
await service.close();
```

**5.** Що виведе програма?

```ts
import { Controller, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ClientProxyFactory, MessagePattern, MicroserviceOptions, Transport } from "@nestjs/microservices";
import { EMPTY, lastValueFrom, toArray } from "rxjs";

@Controller()
class LookupController {
  @MessagePattern("lookup.undefined")
  none() {
    return undefined;
  }

  @MessagePattern("lookup.null")
  nothing() {
    return null;
  }

  @MessagePattern("lookup.empty")
  empty() {
    return EMPTY;
  }
}

@Module({ controllers: [LookupController] })
class AppModule {}

const service = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, { transport: Transport.TCP, options: { host: "127.0.0.1", port: 4414 } });
await service.listen();
const client = ClientProxyFactory.create({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4414 } });
for (const pattern of ["lookup.undefined", "lookup.null", "lookup.empty"]) {
  console.log(pattern, "values:", JSON.stringify(await lastValueFrom(client.send(pattern, {}).pipe(toArray()))));
  try {
    console.log(pattern, "lastValueFrom:", await lastValueFrom(client.send(pattern, {})));
  } catch (e) {
    console.log(pattern, "lastValueFrom:", (e as Error).name);
  }
}
await client.close();
await service.close();
```

**6.** Що виведе програма?

```ts
import { Controller, Inject, Injectable, Module, OnApplicationBootstrap } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ClientProxy, ClientsModule, Transport } from "@nestjs/microservices";

@Injectable()
class InventoryClient implements OnApplicationBootstrap {
  constructor(@Inject("INVENTORY") private readonly client: ClientProxy) {}

  async onApplicationBootstrap() {
    await this.client.connect();
    console.log("connected to inventory");
  }
}

@Module({
  imports: [ClientsModule.register([{ name: "INVENTORY", transport: Transport.TCP, options: { host: "127.0.0.1", port: 4415 } }])],
  providers: [InventoryClient],
})
class AppModule {}

try {
  await NestFactory.createApplicationContext(AppModule);
  console.log("started");
} catch (e) {
  console.log("startup failed:", (e as Error).message);
}
```

**7.** Що виведе програма?

```ts
import { Controller, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ClientProxyFactory, MessagePattern, MicroserviceOptions, Payload, Transport } from "@nestjs/microservices";
import { lastValueFrom } from "rxjs";

@Controller()
class EchoController {
  @MessagePattern("echo.id")
  id(@Payload("id") id: unknown, @Payload() whole: unknown) {
    return { id: id ?? "missing", whole };
  }
}

@Module({ controllers: [EchoController] })
class AppModule {}

const service = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, { transport: Transport.TCP, options: { host: "127.0.0.1", port: 4416 } });
await service.listen();
const client = ClientProxyFactory.create({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4416 } });
console.log(await lastValueFrom(client.send("echo.id", { id: 5 })));
console.log(await lastValueFrom(client.send("echo.id", 5)));
console.log(await lastValueFrom(client.send("echo.id", [5])));
await client.close();
await service.close();
```

**8.** Що виведе програма?

```ts
import { Controller, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ClientProxyFactory, MessagePattern, MicroserviceOptions, Transport } from "@nestjs/microservices";
import { lastValueFrom, take, interval, map, toArray } from "rxjs";

let produced = 0;

@Controller()
class FeedController {
  @MessagePattern("feed.pages")
  pages() {
    return interval(20).pipe(
      take(5),
      map((i) => {
        produced++;
        return `page-${i + 1}`;
      }),
    );
  }
}

@Module({ controllers: [FeedController] })
class AppModule {}

const service = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, { transport: Transport.TCP, options: { host: "127.0.0.1", port: 4417 } });
await service.listen();
const client = ClientProxyFactory.create({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4417 } });
console.log(await lastValueFrom(client.send("feed.pages", {}).pipe(take(2), toArray())));
await new Promise((resolve) => setTimeout(resolve, 150));
console.log("pages produced on server:", produced);
await client.close();
await service.close();
```

### Рівень 2. Помилки й enhancers

**9.** Що виведе програма?

```ts
import { Controller, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ClientProxyFactory, MessagePattern, MicroserviceOptions, Payload, RpcException, Transport } from "@nestjs/microservices";
import { lastValueFrom } from "rxjs";

class InsufficientFundsError extends Error {
  constructor(readonly missing: number) {
    super(`missing ${missing} cents`);
  }
}

@Controller()
class WalletController {
  @MessagePattern("wallet.pay")
  pay(@Payload() variant: string) {
    if (variant === "error") throw new RpcException(new InsufficientFundsError(250));
    if (variant === "plain") throw new RpcException({ code: "INSUFFICIENT_FUNDS", missing: 250 });
    throw new RpcException(`missing 250 cents`);
  }
}

@Module({ controllers: [WalletController] })
class AppModule {}

const service = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, { transport: Transport.TCP, options: { host: "127.0.0.1", port: 4420 } });
await service.listen();
const client = ClientProxyFactory.create({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4420 } });
for (const variant of ["error", "plain", "string"]) {
  try {
    await lastValueFrom(client.send("wallet.pay", variant));
  } catch (e) {
    console.log(variant, "→", JSON.stringify(e), e instanceof Error);
  }
}
await client.close();
await service.close();
```

**10.** Що виведе програма?

```ts
import { Controller, Module, UsePipes, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ClientProxyFactory, MessagePattern, MicroserviceOptions, Payload, RpcException, Transport } from "@nestjs/microservices";
import { Type } from "class-transformer";
import { IsDate, IsString } from "class-validator";
import { lastValueFrom } from "rxjs";

class ScheduleDto {
  @IsString()
  title: string;

  @Type(() => Date)
  @IsDate()
  at: Date;
}

const rpcValidation = (transform: boolean) =>
  new ValidationPipe({ transform, whitelist: true, exceptionFactory: (errors) => new RpcException(errors.flatMap((e) => Object.values(e.constraints ?? {}))) });

@Controller()
class CalendarController {
  @MessagePattern("calendar.raw")
  @UsePipes(rpcValidation(false))
  raw(@Payload() dto: ScheduleDto) {
    return { isDto: dto instanceof ScheduleDto, atType: typeof dto.at, keys: Object.keys(dto) };
  }

  @MessagePattern("calendar.transformed")
  @UsePipes(rpcValidation(true))
  transformed(@Payload() dto: ScheduleDto) {
    return { isDto: dto instanceof ScheduleDto, year: dto.at.getUTCFullYear(), keys: Object.keys(dto) };
  }
}

@Module({ controllers: [CalendarController] })
class AppModule {}

const service = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, { transport: Transport.TCP, options: { host: "127.0.0.1", port: 4421 } });
await service.listen();
const client = ClientProxyFactory.create({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4421 } });
const event = { title: "standup", at: "2026-12-08T09:00:00Z", internal: true };
console.log("raw:", await lastValueFrom(client.send("calendar.raw", event)));
console.log("transformed:", await lastValueFrom(client.send("calendar.transformed", event)));
try {
  await lastValueFrom(client.send("calendar.transformed", { title: "x", at: "tomorrow" }));
} catch (e) {
  console.log("invalid:", e);
}
await client.close();
await service.close();
```

**11.** Що виведе програма?

```ts
import { ArgumentsHost, Catch, Controller, Module, RpcExceptionFilter } from "@nestjs/common";
import { APP_FILTER, NestFactory } from "@nestjs/core";
import { ClientProxyFactory, MessagePattern, MicroserviceOptions, Transport } from "@nestjs/microservices";
import { lastValueFrom, throwError } from "rxjs";

@Catch()
class AllErrorsFilter implements RpcExceptionFilter {
  catch(exception: Error, host: ArgumentsHost) {
    return throwError(() => ({ code: "INTERNAL", type: exception.constructor.name, via: host.getType() }));
  }
}

@Controller()
class TaxController {
  @MessagePattern("tax.rate")
  rate() {
    throw new RangeError("unknown region");
  }
}

@Module({ controllers: [TaxController], providers: [{ provide: APP_FILTER, useClass: AllErrorsFilter }] })
class AppModule {}

const service = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, { transport: Transport.TCP, options: { host: "127.0.0.1", port: 4422 } });
await service.listen();
const client = ClientProxyFactory.create({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4422 } });
try {
  await lastValueFrom(client.send("tax.rate", { region: "XX" }));
} catch (e) {
  console.log(e);
}
await client.close();
await service.close();
```

**12.** Що виведе програма?

```ts
import { Controller, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ClientProxyFactory, MessagePattern, MicroserviceOptions, Transport } from "@nestjs/microservices";
import { lastValueFrom, tap } from "rxjs";

@Controller()
class PingController {
  @MessagePattern("ping")
  ping() {
    return "pong";
  }
}

@Module({ controllers: [PingController] })
class AppModule {}

const service = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, { transport: Transport.TCP, options: { host: "127.0.0.1", port: 4423 } });
service.registerPreRequestHook((context, next) => next().pipe(tap(() => console.log("hook A saw a response"))));
await service.listen();
service.registerPreRequestHook((context, next) => next().pipe(tap(() => console.log("hook B saw a response"))));
const client = ClientProxyFactory.create({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4423 } });
console.log(await lastValueFrom(client.send("ping", {})));
await client.close();
await service.close();
```

**13.** Що виведе програма?

```ts
import { CallHandler, CanActivate, Controller, ExecutionContext, Injectable, Module, NestInterceptor, PipeTransform, UseGuards, UseInterceptors, UsePipes } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ClientProxyFactory, MessagePattern, MicroserviceOptions, Payload, Transport } from "@nestjs/microservices";
import { lastValueFrom, tap } from "rxjs";

@Injectable()
class StepGuard implements CanActivate {
  canActivate() {
    console.log("2 guard");
    return true;
  }
}

@Injectable()
class StepInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler) {
    console.log("3 interceptor before");
    return next.handle().pipe(tap(() => console.log("6 interceptor after")));
  }
}

@Injectable()
class StepPipe implements PipeTransform {
  transform(value: unknown) {
    console.log("4 pipe");
    return value;
  }
}

@Controller()
class FlowController {
  @MessagePattern("flow")
  @UseGuards(StepGuard)
  @UseInterceptors(StepInterceptor)
  @UsePipes(StepPipe)
  flow(@Payload() data: unknown) {
    console.log("5 handler");
    return data;
  }
}

@Module({ controllers: [FlowController], providers: [StepGuard] })
class AppModule {}

const service = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, { transport: Transport.TCP, options: { host: "127.0.0.1", port: 4424 } });
service.registerPreRequestHook((_context, next) => {
  console.log("1 pre-request hook");
  return next().pipe(tap(() => console.log("7 hook after")));
});
await service.listen();
const client = ClientProxyFactory.create({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4424 } });
console.log("client got", await lastValueFrom(client.send("flow", "x")));
await client.close();
await service.close();
```

**14.** Що виведе програма?

```ts
import { ArgumentsHost, Catch, Controller, ExceptionFilter, Module, UseFilters } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ClientProxyFactory, EventPattern, MicroserviceOptions, Payload, Transport } from "@nestjs/microservices";

const deadLetters: unknown[] = [];

@Catch()
class DeadLetterFilter implements ExceptionFilter {
  catch(exception: Error, host: ArgumentsHost) {
    deadLetters.push({ event: host.switchToRpc().getContext().getPattern(), data: host.switchToRpc().getData(), reason: exception.message });
  }
}

@Controller()
class ProjectionsController {
  @EventPattern("invoice.issued")
  @UseFilters(DeadLetterFilter)
  project(@Payload() invoice: { id: number }) {
    if (invoice.id === 2) throw new Error("projection table locked");
  }

  @EventPattern("invoice.voided")
  void(@Payload() invoice: { id: number }) {
    throw new Error(`cannot void ${invoice.id}`);
  }
}

@Module({ controllers: [ProjectionsController] })
class AppModule {}

const service = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, { transport: Transport.TCP, options: { host: "127.0.0.1", port: 4425 } });
await service.listen();
const client = ClientProxyFactory.create({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4425 } });
client.emit("invoice.issued", { id: 1 });
client.emit("invoice.issued", { id: 2 });
client.emit("invoice.voided", { id: 3 });
await new Promise((resolve) => setTimeout(resolve, 100));
console.log("dead letters:", deadLetters);
await client.close();
await service.close();
```

**15.** Що виведе програма?

```ts
import { CallHandler, Controller, ExecutionContext, Injectable, Module, NestInterceptor, UseInterceptors } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ClientProxyFactory, MessagePattern, MicroserviceOptions, Payload, RpcException, Transport } from "@nestjs/microservices";
import { catchError, lastValueFrom, map, of } from "rxjs";

@Injectable()
class ResultEnvelopeInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler) {
    return next.handle().pipe(
      map((data) => ({ ok: true, data })),
      catchError((error) => of({ ok: false, error: error instanceof RpcException ? error.getError() : "internal" })),
    );
  }
}

@Controller()
@UseInterceptors(ResultEnvelopeInterceptor)
class CouponsController {
  @MessagePattern("coupons.apply")
  apply(@Payload() code: string) {
    if (code === "EXPIRED") throw new RpcException({ code: "COUPON_EXPIRED" });
    if (code === "BUG") throw new Error("null pointer");
    return { discount: 15 };
  }
}

@Module({ controllers: [CouponsController] })
class AppModule {}

const service = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, { transport: Transport.TCP, options: { host: "127.0.0.1", port: 4426 } });
await service.listen();
const client = ClientProxyFactory.create({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4426 } });
for (const code of ["SALE15", "EXPIRED", "BUG"]) console.log(code, "→", JSON.stringify(await lastValueFrom(client.send("coupons.apply", code))));
await client.close();
await service.close();
```

### Рівень 3. Гібрид, gRPC, протокол

**16.** Що виведе програма?

```ts
import { Controller, Get, Inject, Module, ParseIntPipe, Query } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ClientProxy, ClientsModule, MessagePattern, Payload, Transport } from "@nestjs/microservices";
import { lastValueFrom } from "rxjs";

@Controller()
class TimeController {
  constructor(@Inject("SELF") private readonly client: ClientProxy) {}

  @Get("call")
  async call(@Query("pattern") pattern: string) {
    try {
      return await lastValueFrom(this.client.send(pattern, {}));
    } catch (e) {
      return { error: e };
    }
  }

  @MessagePattern("time.tcp", Transport.TCP)
  tcp() {
    return "tcp handler";
  }

  @MessagePattern("time.nats", Transport.NATS)
  nats() {
    return "nats handler";
  }

  @MessagePattern("time.any")
  any() {
    return "any transport";
  }
}

@Module({
  imports: [ClientsModule.register([{ name: "SELF", transport: Transport.TCP, options: { host: "127.0.0.1", port: 4430 } }])],
  controllers: [TimeController],
})
class AppModule {}

const app = await NestFactory.create(AppModule);
app.connectMicroservice({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4430 } });
await app.listen(0);
await app.startAllMicroservices();
for (const pattern of ["time.tcp", "time.nats", "time.any"]) {
  const res = await fetch(`${await app.getUrl()}/call?pattern=${pattern}`);
  console.log(pattern, "→", await res.text());
}
await app.close();
```

**17.** Що виведе програма?

```ts
import { CanActivate, Controller, ExecutionContext, Get, Inject, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ClientProxy, ClientsModule, MessagePattern, Transport } from "@nestjs/microservices";
import { lastValueFrom } from "rxjs";

@Injectable()
class MaintenanceGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    console.log("maintenance guard:", context.getType());
    return true;
  }
}

@Controller()
class AdminController {
  constructor(@Inject("SELF") private readonly client: ClientProxy) {}

  @Get("purge")
  purge() {
    return lastValueFrom(this.client.send("admin.purge", {}));
  }

  @MessagePattern("admin.purge")
  rpcPurge() {
    return "purged";
  }
}

@Module({
  imports: [ClientsModule.register([{ name: "SELF", transport: Transport.TCP, options: { host: "127.0.0.1", port: 4431 } }])],
  controllers: [AdminController],
})
class AppModule {}

const app = await NestFactory.create(AppModule);
app.connectMicroservice({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4431 } }, { inheritAppConfig: true });
app.useGlobalGuards(new MaintenanceGuard());
await app.listen(0);
await app.startAllMicroservices();
const res = await fetch(`${await app.getUrl()}/purge`);
console.log("http:", res.status, await res.text());
await app.close();
```

**18.** Що виведе програма?

Файл `billing.proto`:

```proto
syntax = "proto3";

package billing;

service InvoicesService {
  rpc Get (InvoiceRequest) returns (Invoice);
}

message InvoiceRequest {
  int32 id = 1;
}

message Invoice {
  int32 id = 1;
  int64 total_cents = 2;
  bool paid = 3;
  repeated string lines = 4;
  string note = 5;
}
```

```ts
import { Controller, Inject, Injectable, Module, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ClientGrpc, ClientsModule, GrpcMethod, MicroserviceOptions, Transport } from "@nestjs/microservices";
import { join } from "node:path";
import { lastValueFrom, Observable } from "rxjs";

@Controller()
class InvoicesController {
  @GrpcMethod("InvoicesService")
  get(data: { id: number }) {
    return { id: data.id, totalCents: 12_000, paid: false, lines: [], note: "" };
  }
}

interface InvoicesService {
  get(data: { id: number }): Observable<unknown>;
}

const protoPath = join(import.meta.dirname, "billing.proto");

@Injectable()
class Clients implements OnModuleInit {
  plain: InvoicesService;
  tuned: InvoicesService;

  constructor(@Inject("PLAIN") private readonly plainClient: ClientGrpc, @Inject("TUNED") private readonly tunedClient: ClientGrpc) {}

  onModuleInit() {
    this.plain = this.plainClient.getService<InvoicesService>("InvoicesService");
    this.tuned = this.tunedClient.getService<InvoicesService>("InvoicesService");
  }
}

@Module({
  imports: [
    ClientsModule.register([
      { name: "PLAIN", transport: Transport.GRPC, options: { package: "billing", protoPath, url: "127.0.0.1:50071" } },
      { name: "TUNED", transport: Transport.GRPC, options: { package: "billing", protoPath, url: "127.0.0.1:50071", loader: { longs: String, defaults: true, arrays: true } } },
    ]),
  ],
  providers: [Clients],
})
class ClientModule {}

@Module({ controllers: [InvoicesController] })
class ServerModule {}

const server = await NestFactory.createMicroservice<MicroserviceOptions>(ServerModule, { transport: Transport.GRPC, options: { package: "billing", protoPath, url: "127.0.0.1:50071" } });
await server.listen();
const clientApp = await NestFactory.createApplicationContext(ClientModule);
const clients = clientApp.get(Clients);
console.log("plain:", await lastValueFrom(clients.plain.get({ id: 1 })));
console.log("tuned:", await lastValueFrom(clients.tuned.get({ id: 1 })));
await clientApp.close();
await server.close();
```

**19.** Що виведе програма?

Файл `accounts.proto`:

```proto
syntax = "proto3";

package accounts;

service AccountsService {
  rpc Find (AccountRequest) returns (Account);
}

message AccountRequest {
  int32 id = 1;
}

message Account {
  int32 id = 1;
  string owner = 2;
}
```

```ts
import { Controller, Inject, Injectable, Module, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ClientGrpc, ClientsModule, GrpcException, GrpcExceptionFilter, GrpcMethod, GrpcPermissionDeniedException, GrpcStatus, MicroserviceOptions, RpcException, Transport } from "@nestjs/microservices";
import { join } from "node:path";
import { lastValueFrom, Observable } from "rxjs";

@Controller()
class AccountsController {
  @GrpcMethod("AccountsService")
  find(data: { id: number }) {
    if (data.id === 1) throw new GrpcPermissionDeniedException("not your account");
    if (data.id === 2) throw new RpcException({ code: GrpcStatus.NOT_FOUND, message: "account 2 not found" });
    if (data.id === 3) throw new GrpcException("too many lookups", GrpcStatus.RESOURCE_EXHAUSTED);
    if (data.id === 4) throw new RpcException("plain rpc exception");
    throw new Error("database timeout");
  }
}

interface AccountsService {
  find(data: { id: number }): Observable<unknown>;
}

const options = { package: "accounts", protoPath: join(import.meta.dirname, "accounts.proto"), url: "127.0.0.1:50072" };

@Injectable()
class AccountsClient implements OnModuleInit {
  service: AccountsService;

  constructor(@Inject("ACCOUNTS") private readonly client: ClientGrpc) {}

  onModuleInit() {
    this.service = this.client.getService<AccountsService>("AccountsService");
  }
}

@Module({ imports: [ClientsModule.register([{ name: "ACCOUNTS", transport: Transport.GRPC, options }])], providers: [AccountsClient] })
class ClientModule {}

@Module({ controllers: [AccountsController] })
class ServerModule {}

const server = await NestFactory.createMicroservice<MicroserviceOptions>(ServerModule, { transport: Transport.GRPC, options });
server.useGlobalFilters(new GrpcExceptionFilter());
await server.listen();
const clientApp = await NestFactory.createApplicationContext(ClientModule);
const accounts = clientApp.get(AccountsClient).service;
for (const id of [1, 2, 3, 4, 5]) {
  try {
    await lastValueFrom(accounts.find({ id }));
  } catch (e) {
    const err = e as { code: number; details: string };
    console.log(id, "→", GrpcStatus[err.code], "|", err.details);
  }
}
await clientApp.close();
await server.close();
```

**20.** Що виведе програма?

Файл `greeter.proto`:

```proto
syntax = "proto3";

package greeter;

service GreeterService {
  rpc SayHello (HelloRequest) returns (HelloReply);
  rpc SayBye (HelloRequest) returns (HelloReply);
}

message HelloRequest {
  string name = 1;
  int32 times = 2;
}

message HelloReply {
  string message = 1;
}
```

```ts
import { Controller, Inject, Injectable, Module, OnModuleInit } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ClientGrpc, ClientsModule, GrpcMethod, MicroserviceOptions, Transport } from "@nestjs/microservices";
import { join } from "node:path";
import { lastValueFrom, Observable } from "rxjs";

@Controller()
class GreeterService {
  @GrpcMethod()
  sayHello(data: { name: string; times: number }) {
    return { message: `hello ${data.name} x${data.times}`, extra: "dropped" };
  }
}

interface Greeter {
  sayHello(data: object): Observable<unknown>;
  sayBye(data: object): Observable<unknown>;
}

const options = { package: "greeter", protoPath: join(import.meta.dirname, "greeter.proto"), url: "127.0.0.1:50073" };

@Injectable()
class GreeterClient implements OnModuleInit {
  greeter: Greeter;

  constructor(@Inject("GREETER") private readonly client: ClientGrpc) {}

  onModuleInit() {
    this.greeter = this.client.getService<Greeter>("GreeterService");
  }
}

@Module({ imports: [ClientsModule.register([{ name: "GREETER", transport: Transport.GRPC, options }])], providers: [GreeterClient] })
class ClientModule {}

@Module({ controllers: [GreeterService] })
class ServerModule {}

const server = await NestFactory.createMicroservice<MicroserviceOptions>(ServerModule, { transport: Transport.GRPC, options });
await server.listen();
const clientApp = await NestFactory.createApplicationContext(ClientModule);
const greeter = clientApp.get(GreeterClient).greeter;
console.log(await lastValueFrom(greeter.sayHello({ name: "ann", times: "3", admin: true })));
try {
  await lastValueFrom(greeter.sayBye({ name: "ann" }));
} catch (e) {
  console.log("sayBye:", (e as { details: string }).details);
}
await clientApp.close();
await server.close();
```

**21.** Що виведе програма?

```ts
import { Controller, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ClientProxyFactory, MessagePattern, MicroserviceOptions, Transport } from "@nestjs/microservices";
import { lastValueFrom } from "rxjs";

@Controller()
class StatusController {
  @MessagePattern("status")
  status() {
    return "up";
  }
}

@Module({ controllers: [StatusController] })
class AppModule {}

const client = ClientProxyFactory.create({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4432 } });
client.status.subscribe((status) => console.log("client status:", status));
const call = async (label: string) => {
  try {
    console.log(label, "→", await lastValueFrom(client.send("status", {})));
  } catch (e) {
    console.log(label, "→ failed:", (e as { code?: string }).code);
  }
};
await call("before start");
const service = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, { transport: Transport.TCP, options: { host: "127.0.0.1", port: 4432 } });
await service.listen();
await call("after start");
await client.close();
await call("after close()");
await service.close();
await new Promise((resolve) => setTimeout(resolve, 50));
await call("after stop");
await client.close();
```

**22.** Що виведе програма?

```ts
import { Controller, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { EventPattern, MessagePattern, MicroserviceOptions, Payload, Transport } from "@nestjs/microservices";
import { connect } from "node:net";

@Controller()
class MathController {
  @MessagePattern("sum")
  sum(@Payload() numbers: number[]) {
    return numbers.reduce((a, b) => a + b, 0);
  }

  @EventPattern("log")
  log(@Payload() text: string) {
    console.log("service logged:", text);
  }
}

@Module({ controllers: [MathController] })
class AppModule {}

const service = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, { transport: Transport.TCP, options: { host: "127.0.0.1", port: 4433 } });
await service.listen();

const socket = connect({ host: "127.0.0.1", port: 4433 });
socket.setEncoding("utf8");
socket.on("data", (chunk: string) => console.log("raw reply:", chunk));
const write = (packet: object) => {
  const json = JSON.stringify(packet);
  socket.write(`${json.length}#${json}`);
};
await new Promise((resolve) => socket.once("connect", resolve));
write({ pattern: "sum", data: [1, 2, 3], id: "req-1" });
write({ pattern: "log", data: "from a python worker" });
write({ pattern: "missing", data: null, id: "req-2" });
await new Promise((resolve) => setTimeout(resolve, 100));
socket.destroy();
await service.close();
```

**23.** Що виведе програма?

```ts
import { Controller, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ClientProxyFactory, MessagePattern, MicroserviceOptions, Payload, Transport } from "@nestjs/microservices";
import { lastValueFrom } from "rxjs";

@Controller()
class UploadController {
  @MessagePattern("upload")
  upload(@Payload() data: string) {
    return data.length;
  }
}

@Module({ controllers: [UploadController] })
class AppModule {}

const service = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, { transport: Transport.TCP, options: { host: "127.0.0.1", port: 4434, maxBufferSize: 1_000 } });
await service.listen();
const client = ClientProxyFactory.create({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4434 } });
for (const size of [100, 5_000, 100]) {
  try {
    console.log(size, "→", await lastValueFrom(client.send("upload", "x".repeat(size))));
  } catch (e) {
    console.log(size, "→ failed:", (e as Error).message);
  }
}
await client.close();
await service.close();
```

### Рівень 4. Питання

**24.** Коли варто розділяти застосунок на мікросервіси, а коли — ні?

**25.** Чим відрізняються синхронна (запит-відповідь) і асинхронна (події) взаємодія сервісів, і як обирати?

**26.** Що таке at-most-once, at-least-once і exactly-once доставка, і як писати обробники для реальних брокерів?

**27.** Яку проблему вирішує патерн outbox і як його реалізувати?

**28.** Що таке сага і чим хореографія відрізняється від оркестрації?

**29.** Як змінювати контракти повідомлень між сервісами, не ламаючи інших?

**30.** Який транспорт обрати для конкретної задачі?

### Рівень 5. Практика

**31.** Напишіть мікросервіс-калькулятор на TCP: `math.sum` повертає суму масиву, `math.divide` з `{ a, b }` повертає частку, а при `b === 0` кидає `RpcException({ code: "DIVISION_BY_ZERO" })`. Клієнт викликає обидва з таймаутом 500 мс і друкує результат чи код помилки.

**32.** Напишіть HTTP-шлюз (гібридний застосунок), що перекладає відповіді мікросервісу в HTTP: `GET /products/:id` викликає `products.find` з таймаутом 100 мс. Помилку `{ status: 404, message }` від мікросервісу перекладіть у `NotFoundException`, таймаут — у `GatewayTimeoutException`, решту — у `BadGatewayException`. Мікросервіс: id 1 — товар, id 2 — `RpcException({ status: 404, message: "product 2 not found" })`, id 3 — відповідає через 300 мс, id 4 — кидає `Error`.

**33.** Напишіть ідемпотентного споживача події `payment.captured` з полями `{ eventId, orderId, amount }`: обробник зберігає оброблені `eventId` і пропускає повтори, а сума надходжень за замовленням рахується лише один раз. Опублікуйте ту саму подію тричі (як після повторної доставки брокером) і ще одну нову, потім запитом `ledger.balance` отримайте баланс замовлення.

**34.** Реалізуйте outbox: функція `placeOrder` в одній «транзакції» (масиви `orders` і `outbox`) зберігає замовлення й запис події `order.placed`. Окремий `OutboxRelay.flush()` публікує невідправлені записи через `ClientProxy.emit` і позначає їх відправленими; перша спроба публікації падає (симулюйте збій), друга — проходить. Споживач на TCP друкує отримані події. Покажіть стан outbox після кожного `flush`.

**35.** Передайте ідентифікатор кореляції через межу сервісів: HTTP-контролер читає заголовок `x-request-id` і кладе його в `AsyncLocalStorage`; хук клієнта (`setOnDispatchHook`) додає його в метадані кожного повідомлення; мікросервіс у хуку перед запитом кладе значення з метаданих у власне `AsyncLocalStorage`, а сервіс мікросервісу логує повідомлення з цим ідентифікатором. Зробіть два HTTP-запити з різними `x-request-id` паралельно.

**36.** Напишіть запобіжник `CircuitBreaker` для викликів через `ClientProxy`: після 2 послідовних невдач він «розмикається» на 200 мс і одразу повертає запасне значення, не надсилаючи запитів; після паузи пропускає пробний запит і при успіху «замикається». Мікросервіс `rates.get` падає перші 3 виклики, потім працює. Зробіть серію викликів з паузою й надрукуйте стан запобіжника та кількість запитів, що дійшли до сервісу.

**37.** Реалізуйте сагу з оркестратором: `OrderSaga.place(order)` послідовно викликає `payments.charge`, `inventory.reserve` і `shipping.schedule`; при помилці кроку виконує компенсації вже зроблених кроків у зворотному порядку (`inventory.release`, `payments.refund`) і повертає `{ status: "cancelled", failedAt }`. Склад не має товару `"rare"`. Запустіть сагу для звичайного й рідкісного товару й надрукуйте журнал викликів сервісів.

**38.** Напишіть gRPC-сервіс з серверним потоком: `.proto` з `rpc Watch (WatchRequest) returns (stream PriceTick)`, де `WatchRequest` має `repeated string symbols` і `int32 ticks`, а `PriceTick` — `string symbol`, `double price`, `int64 seq`. Обробник повертає Observable з `ticks` значень для кожного символу. Клієнт з `longs: Number` збирає потік у масив і друкує його.

Файл `market.proto`:

```proto
syntax = "proto3";

package market;

service MarketService {
  rpc Watch (WatchRequest) returns (stream PriceTick);
}

message WatchRequest {
  repeated string symbols = 1;
  int32 ticks = 2;
}

message PriceTick {
  string symbol = 1;
  double price = 2;
  int64 seq = 3;
}
```

**39.** Захистіть gRPC-сервіс guard'ом, що читає метадані: `ApiKeyGuard` перевіряє `metadata.get("x-api-key")[0] === "secret"` і інакше кидає `GrpcUnauthenticatedException`. Зареєструйте `GrpcExceptionFilter` і перевірте виклик з ключем, з неправильним ключем і без ключа, друкуючи назву статусу.

Файл `vault.proto`:

```proto
syntax = "proto3";

package vault;

service VaultService {
  rpc Read (SecretRequest) returns (Secret);
}

message SecretRequest {
  string name = 1;
}

message Secret {
  string value = 1;
}
```

**40.** Зробіть так, щоб помилки мікросервісу на клієнті були справжніми `Error`: напишіть клас `RemoteError extends Error` з полем `code` і клієнт `TypedErrorsClient extends ClientTCP`, що перевизначає `serializeError` і перетворює отриману помилку (`{ code, message }` чи `{ status, message }`) на `RemoteError`. Зареєструйте його провайдером-фабрикою (`useFactory: () => new TypedErrorsClient({ host, port })`) і перевірте `instanceof`.

**41.** Напишіть функцію `callWithRetry(client, pattern, data)`, що повторює запит до 3 разів з затримкою 20, 40, 80 мс, але лише для тимчасових помилок (`{ code: "UNAVAILABLE" }` або `TimeoutError`); помилки валідації (`{ code: "INVALID" }`) не повторюються. Мікросервіс `geo.lookup` для `"flaky"` двічі повертає `UNAVAILABLE`, потім відповідає; для `"bad"` завжди `INVALID`. Надрукуйте результат і кількість викликів обробника для кожного запиту.

**42.** Напишіть потокову відповідь з обмеженням на стороні сервісу: `audit.export` з `{ limit }` повертає Observable записів журналу сторінками по 2 (кожна сторінка — окреме значення потоку), але не більше `limit` записів загалом. Журнал — 7 записів. Клієнт збирає всі сторінки через `toArray()` для `limit: 5` і для `limit: 100`.

**43.** Напишіть модульний тест сервісу `RecommendationsService`, що викликає `ClientProxy` з токеном `"CATALOG"` (`catalog.popular`) і при помилці чи таймауті (100 мс) повертає запасний список `["bestseller"]`. Через `Test.createTestingModule` з `overrideProvider("CATALOG")` перевірте три сценарії: успішна відповідь, помилка (`throwError`), відповідь, що ніколи не приходить (`NEVER`).

**44.** Підтримайте дві версії контракту одночасно: `users.create.v1` приймає `{ name: "Ann Smith" }`, `users.create.v2` — `{ firstName, lastName }`. Логіка одна — в `UsersService.create(firstName, lastName)`; обробник v1 адаптує старий формат. Обидва повертають `{ id, fullName }`, а v1 ще й поле `deprecated: true`. Викличте обидві версії.

**45.** Напишіть HTTP-маршрут `GET /health`, що паралельно перевіряє дві залежності-мікросервіси (`inventory` на одному порту і `pricing`, який не запущено) повідомленням `health.ping` з таймаутом 100 мс і повертає `{ status: "ok" | "degraded", checks: { inventory: "up" | "down", pricing: ... } }` зі статусом 200 чи 503.

**46.** Опублікуйте одну подію кільком незалежним сервісам без брокера: сервіси `email` і `analytics` слухають `user.registered` на різних портах; `EventPublisher` тримає список клієнтів і надсилає подію кожному, а недоступний третій сервіс (`crm`, не запущений) не має зламати публікацію для інших — його помилку треба залогувати. Надрукуйте, хто отримав подію.

**47.** Напишіть guard обмеження частоти для мікросервісу: `CallerRateGuard` читає `x-caller` з метаданих TCP і дозволяє кожному викликачу не більше 3 запитів за 1 секунду; понад ліміт кидає `RpcException({ code: "RATE_LIMITED", retryAfterMs })`. Два викликачі (`checkout` і `reports`) роблять по 4 запити.

**48.** Обмежте кількість одночасних запитів клієнта до повільного сервісу (патерн bulkhead): надішліть 6 запитів `reports.render` через `from(ids).pipe(mergeMap(call, 2))`, де обробник триває 30 мс і відстежує максимальну кількість одночасних викликів. Порівняйте з `Promise.all` без обмеження.

**49.** Напишіть сервіс без `@nestjs/microservices`, що розуміє TCP-протокол Nest: сервер на `node:net` читає пакети формату `<довжина>#<json>`, для шаблону `"upper"` відповідає `{ id, response: data.toUpperCase(), isDisposed: true }`, для інших — `{ id, err: "unsupported" }`. Викличте його звичайним `ClientProxy` з Nest.

**50.** Відкрийте ту саму бізнес-операцію через HTTP і через мікросервіс з однаковою валідацією, але правильним форматом помилок для кожного транспорту: `POST /transfers` (помилка валідації — 400) і `transfers.create` (помилка — `RpcException` зі списком повідомлень). DTO: `from` і `to` — непорожні рядки, `amount` — ціле більше нуля. Логіка — у спільному `TransfersService`. Використайте гібридний застосунок і перевірте коректний і некоректний запит через обидва входи.

### Відповіді

1. Результат:

   ```text
   ▶ info.version → 1.4.2
   ▶ health.check → There is no matching message handler defined in the remote service.
   ```
   Nest шукає `@MessagePattern` і `@EventPattern` лише в контролерах — точках входу застосунку. Декоратор у провайдері не дає помилки при старті, але обробник не реєструється, і клієнт отримує «немає обробника». Обробник-контролер може делегувати роботу провайдеру.

2. Результат:

   ```text
   ▶ {"service":"reports","cmd":"build"} → built
   ▶ {"cmd":"build","service":"reports"} → built
   ▶ {"cmd":"build"} → no handler
   ▶ "{\"cmd\":\"build\",\"service\":\"reports\"}" → built
   ```
   Об'єктний шаблон перетворюється на рядок з ключами, відсортованими за алфавітом, тож порядок ключів неважливий, а об'єкт з частиною ключів — інший шаблон. Через цю нормалізацію рядок `{"cmd":"build","service":"reports"}` — той самий шаблон, що й об'єкт: усередині Nest зіставляє саме рядки.

3. Результат:

   ```text
   ▶ total: v2
   ▶ email for order 7
   ▶ analytics for order 7
   ```
   Для подій кілька обробників — нормальний сценарій: усі виконуються, кожен незалежно. Для запит-відповідь обробник може бути лише один, і другий з тим самим шаблоном мовчки замінює перший — без попередження при старті. Таке трапляється при копіюванні контролерів чи злитті гілок, тож шаблони варто тримати в константах.

4. Результат:

   ```text
   ▶ {
   ▶   when: 'string',
   ▶   tags: '{}',
   ▶   priceHasFormat: 'undefined',
   ▶   hasMissing: false,
   ▶   ratio: null
   ▶ }
   ```
   Повідомлення TCP-транспорту проходить через JSON. `Date` стає рядком, `Set` — порожнім об'єктом, екземпляр класу — простим об'єктом без методів, поле з `undefined` зникає, а `NaN` стає `null`. Повідомлення між сервісами — дані, а не об'єкти: контракт описують простими типами, а перетворення (дата з рядка, клас з полів) роблять на межі, наприклад `ValidationPipe` з `transform: true`.

5. Результат:

   ```text
   ▶ lookup.undefined values: []
   ▶ lookup.undefined lastValueFrom: EmptyError
   ▶ lookup.null values: [null]
   ▶ lookup.null lastValueFrom: null
   ▶ lookup.empty values: []
   ▶ lookup.empty lastValueFrom: EmptyError
   ```
   `undefined` не переживає JSON, тож відповідь приходить без значення — так само, як з порожнього Observable, і `lastValueFrom` на клієнті падає з `EmptyError`. `null` — звичайне значення, і клієнт його отримує. Обробник, що інколи нічого не знаходить (`array.find` повертає `undefined`!), має повертати явне значення (`null`, `{ found: false }`), а клієнт — передавати `lastValueFrom(x, { defaultValue })`, якщо порожня відповідь можлива.

6. `▶ startup failed: connect ECONNREFUSED 127.0.0.1:4415`. `ClientProxy` лінивий, тож без явного `connect()` застосунок стартував би успішно, а недоступність сервісу проявилася б на першому запиті користувача. `connect()` у `onApplicationBootstrap` робить залежність перевіреною під час старту: застосунок не запускається, оркестратор бачить збій розгортання. Чи бажано це — залежить від того, чи критичний сервіс: падіння через некритичну залежність робить систему менш стійкою.

7. Результат:

   ```text
   ▶ { id: 5, whole: { id: 5 } }
   ▶ { id: 'missing', whole: 5 }
   ▶ { id: 'missing', whole: [ 5 ] }
   ```
   `@Payload("id")` читає властивість даних повідомлення. Якщо клієнт надіслав саме число, властивості `id` немає, і параметр — `undefined`, без жодної помилки. Невідповідність форми повідомлення — типова помилка між сервісами, які оновлюються окремо, тож дані повідомлення валідують DTO на стороні сервісу.

8. Результат:

   ```text
   ▶ [ 'page-1', 'page-2' ]
   ▶ pages produced on server: 5
   ```
   Клієнт відписався після двох сторінок, але сервіс про це не дізнається: TCP-транспорт не передає скасування, тож потік на сервері доходить до кінця, а зайві відповіді клієнт просто відкидає. Скасування не звільняє ресурси сервісу — довгі потоки краще обмежувати на стороні сервісу параметрами запиту (`limit`), а не оператором `take` на клієнті.

9. Результат:

   ```text
   ▶ error → {"status":"error","message":"Internal server error"} false
   ▶ plain → {"code":"INSUFFICIENT_FUNDS","missing":250} false
   ▶ string → {"status":"error","message":"missing 250 cents"} false
   ```
   `RpcException`, загорнутий навколо екземпляра `Error`, базовий фільтр вважає внутрішньою помилкою й не розкриває: клієнт отримує «Internal server error» без коду й суми. Зміст доходить лише з рядком чи простим об'єктом. Помилки, що мають дійти до іншого сервісу, описують простим об'єктом з кодом і даними, а не класом-винятком; на клієнті помилка ніколи не є `Error`.

10. Результат:

   ```text
   ▶ raw: { isDto: false, atType: 'object', keys: [ 'title', 'at' ] }
   ▶ transformed: { isDto: true, year: 2026, keys: [ 'title', 'at' ] }
   ▶ invalid: [ 'at must be a Date instance' ]
   ```
   Без `transform: true` обробник отримує не екземпляр DTO, а простий об'єкт. Але оскільки задано опції валідатора (`whitelist`), `ValidationPipe` повертає не вихідні дані, а перетворений назад у простий об'єкт екземпляр: невідоме поле `internal` уже прибране, а `at` — вже `Date` (тому `typeof` — `"object"`). Лише з `transform: true` обробник отримує справжній `ScheduleDto`. Для повідомлень між сервісами це та сама межа, що й для HTTP: DTO перетворює JSON на типізовані дані.

11. `▶ { code: 'INTERNAL', type: 'RangeError', via: 'rpc' }`. У самостійному мікросервісі глобальні фільтри через `APP_FILTER` працюють так само, як у HTTP-застосунку. Обмеження «не успадковуються» стосується лише гібридів: там `APP_FILTER` модуля належить HTTP-застосунку, і підключеному мікросервісу потрібен `inheritAppConfig`. Фільтр мікросервісу повертає Observable з помилкою — її значення отримує клієнт.

12. Результат:

   ```text
   [Nest] 12345  - 12/05/2026, 10:00:00 AM    WARN [NestMicroservice] Cannot apply global preRequest hooks: registration must occur before initialization. +0ms
   ▶ hook A saw a response
   ▶ pong
   ```
   Хуки перед запитом вбудовуються в обробники під час ініціалізації мікросервісу. Хук, зареєстрований після `listen()`, ігнорується — Nest лише попереджає в лозі. У гібридних застосунках `connectMicroservice()` ініціалізує мікросервіс одразу, тож хуки реєструють з `deferInitialization: true` у другому аргументі.

13. Результат:

   ```text
   ▶ 1 pre-request hook
   ▶ 2 guard
   ▶ 3 interceptor before
   ▶ 4 pipe
   ▶ 5 handler
   ▶ 6 interceptor after
   ▶ 7 hook after
   ▶ client got x
   ```
   Порядок той самий, що в HTTP, з хуком перед запитом на місці middleware: хук → guards → interceptors (до) → pipes → обробник → interceptors (після) → хук. Хук бачить весь потік, тож у ньому вимірюють тривалість обробки разом з guards і ставлять `AsyncLocalStorage`, доступний усім наступним етапам.

14. Результат:

   ```text
   ▶ dead letters: [
   ▶   {
   ▶     event: 'invoice.issued',
   ▶     data: { id: 2 },
   ▶     reason: 'projection table locked'
   ▶   }
   ▶ ]
   [Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [RpcExceptionsHandler] Error: projection table locked
   [Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [RpcExceptionsHandler] Error: cannot void 3
   ```
   Для подій фільтр — єдине місце, де помилку можна обробити: відповідати нікому. Фільтр отримав виняток разом з назвою події й даними, а TCP-сервер Nest після фільтрів однаково логує помилку обробника події. Без фільтра помилка лише потрапляє в лог. Відкладене повідомлення з даними й причиною дозволяє потім розібратися й повторити обробку.

15. Результат:

   ```text
   ▶ SALE15 → {"ok":true,"data":{"discount":15}}
   ▶ EXPIRED → {"ok":false,"error":{"code":"COUPON_EXPIRED"}}
   ▶ BUG → {"ok":false,"error":"internal"}
   ```
   Interceptor з `catchError` перетворює помилки обробника на звичайні відповіді, тож клієнт отримує один формат і для успіху, і для бізнес-помилок, без `try/catch` навколо кожного виклику. Помилки guards і хуків перед запитом виникають раніше за interceptor і цей конверт оминають. Бізнес-помилки в тілі відповіді — поширений стиль у gRPC і JSON-RPC; головне — обрати один стиль на всю систему.

16. Результат:

   ```text
   ▶ time.tcp → tcp handler
   ▶ time.nats → {"error":"There is no matching message handler defined in the remote service."}
   ▶ time.any → any transport
   ```
   Другий аргумент `@MessagePattern` прив'язує обробник до одного транспорту: у гібриді з TCP і NATS кожен слухач реєструє лише свої обробники й ті, що без транспорту. Тут NATS не підключено, тож `time.nats` не існує для TCP-клієнта. Так один контролер обслуговує різні транспорти з різними шаблонами — наприклад, внутрішні запити через TCP і події з Kafka.

17. Результат:

   ```text
   ▶ maintenance guard: http
   ▶ http: 200 purged
   ```
   `inheritAppConfig` копіює глобальні enhancers у момент `connectMicroservice()`: підключений мікросервіс одразу реєструє обробники. Guard, доданий `useGlobalGuards` пізніше, захищає лише HTTP, і той самий `admin.purge` через TCP проходить без перевірки. Спочатку `useGlobal*`, потім `connectMicroservice` — або `APP_GUARD` у модулі, що не залежить від порядку викликів.

18. Результат:

   ```text
   ▶ plain: {
   ▶   id: 1,
   ▶   totalCents: Long { low: 12000, high: 0, unsigned: false },
   ▶   paid: false,
   ▶   note: ''
   ▶ }
   ▶ tuned: { lines: [], id: 1, totalCents: '12000', paid: false, note: '' }
   ```
   Опції завантажувача `.proto` визначають, як повідомлення перетворюється на JavaScript-об'єкт, і діють на тій стороні, що читає. За замовчуванням `int64` — об'єкт `Long`, а порожнє повторюване поле (`lines`) зовсім відсутнє, тож `invoice.lines.length` на клієнті впаде. З `longs: String` і `arrays: true` клієнт отримує рядкову суму й порожній масив. Ці опції варто задати однаково на сервері й клієнтах — сервер теж читає вхідні повідомлення.

19. Результат:

   ```text
   ▶ 1 → PERMISSION_DENIED | not your account
   ▶ 2 → NOT_FOUND | account 2 not found
   ▶ 3 → RESOURCE_EXHAUSTED | too many lookups
   ▶ 4 → UNKNOWN | plain rpc exception
   ▶ 5 → UNKNOWN | Internal server error
   ```
   `GrpcExceptionFilter` переводить винятки в статуси gRPC: спеціальні класи (`GrpcPermissionDeniedException`, `GrpcException` зі статусом) і `RpcException` з числовим `code` дають відповідний статус. `RpcException` без коду — UNKNOWN зі своїм текстом, а будь-яка інша помилка — UNKNOWN з «Internal server error». Клієнти gRPC (зокрема в інших мовах) повторюють запит чи показують помилку за статусом, тож правильний статус — частина контракту.

20. Результат:

   ```text
   ▶ { message: 'hello ann x3' }
   ▶ sayBye: The server does not implement the method SayBye
   ```
   `@GrpcMethod()` без аргументів бере назву сервісу з імені класу (`GreeterService`), а метод — з імені обробника з великої літери (`SayHello`). Protobuf кодує лише поля зі схеми: невідомі поля (`admin`, `extra`) відкидаються в обидва боки, а рядок `"3"` для `int32` перетворюється на число. Метод, оголошений у `.proto`, але не реалізований, дає клієнту статус UNIMPLEMENTED — так сервер можна оновлювати раніше за контракт і навпаки.

21. Результат:

   ```text
   ▶ client status: disconnected
   ▶ before start → failed: ECONNREFUSED
   ▶ after start → failed: ECONNREFUSED
   ▶ client status: connected
   ▶ after close() → up
   ▶ client status: disconnected
   ▶ after stop → failed: ECONNREFUSED
   ```
   Невдала спроба з'єднання запам'ятовується: доки клієнт не закрито, кожен наступний виклик отримує ту саму помилку, навіть коли сервіс уже працює. `client.close()` скидає стан, і наступний виклик підключається заново. Інша річ — обрив робочого з'єднання: тоді клієнт пробує підключитися знову на наступному виклику. Тож обгортка над клієнтом, що закриває його після `ECONNREFUSED`, — простий спосіб пережити старт сервісів у довільному порядку; потік `status` показує `connected` і `disconnected` для метрик і перевірок готовності.

22. Результат:

   ```text
   ▶ service logged: from a python worker
   ▶ raw reply: 107#{"id":"req-2","status":"error","err":"There is no matching message handler defined in the remote service."}45#{"response":6,"isDisposed":true,"id":"req-1"}
   ```
   TCP-транспорт Nest — простий протокол: JSON-пакет з префіксом довжини й `#`. Запит з `id` отримує відповідь з тим самим `id`, `response` і `isDisposed`; пакет без `id` — подія, без відповіді; невідомий шаблон — пакет з `err`. Відповіді йдуть у порядку готовності, а не надходження, тож зіставляти їх треба за `id`. Тож сервіс на Nest можна викликати з будь-якої мови без `@nestjs/microservices`, а Nest-клієнт — направити на сервіс, що реалізує цей формат.

23. Результат:

   ```text
   ▶ 100 → 100
   ▶ 5000 → failed: Connection closed
   ▶ 100 → 100
   ```
   `maxBufferSize` обмежує розмір одного вхідного пакета: пакет, що оголошує більшу довжину, відхиляється ще до буферизації, а з'єднання розривається. Клієнт отримує «Connection closed», а не зрозумілу помилку, але наступний виклик відкриває нове з'єднання й працює. Ліміт за замовчуванням — 16 Мі символів; великі файли між сервісами передають посиланням на сховище, а не в тілі повідомлення.

24. Мікросервіси вирішують організаційні й операційні проблеми: незалежні команди з власним циклом розгортання, різні вимоги до масштабування чи надійності частин системи (обробка відео проти CRUD), ізоляція збоїв, різні технології. Ціна: мережеві виклики замість викликів функцій (затримки, часткові збої, таймаути, повтори), розподілені дані без спільних транзакцій (узгодженість, що настає згодом, саги, outbox), складніше тестування, розгортання, моніторинг (трасування між сервісами), дублювання інфраструктури. Не варто розділяти, коли команда одна й невелика, межі домену ще не зрозумілі (неправильна межа між сервісами набагато дорожча, ніж між модулями), сервіси мають ділити базу чи розгортатися разом — це розподілений моноліт з недоліками обох підходів. Практичний шлях у Nest — модульний моноліт: модулі з чіткими публічними інтерфейсами, без доступу до таблиць чужих модулів, спілкування через сервіси й події; модуль виносять в окремий сервіс, коли з'являється конкретна причина, і заміна обмежується вхідним шаром (контролер → `@MessagePattern`) і клієнтом (`ClientProxy` замість прямого виклику).

25. Запит-відповідь (`send`, gRPC, HTTP): клієнт чекає результат, отримує його одразу й може реагувати на помилку; але доступність клієнта залежить від доступності сервісу (ланцюг з п'яти сервісів по 99.9% — 99.5%), затримки складаються, а перевантаження одного сервісу розходиться хвилею. Підходить для запитів, без яких не можна продовжити: прочитати дані для відповіді користувачу, перевірити права, отримати ціну. Події (`emit` через брокер): відправник фіксує факт і йде далі; споживачі обробляють у своєму темпі, можуть бути недоступні (брокер збереже), їх можна додавати без зміни відправника. Ціна — узгодженість настає пізніше (користувач може не побачити зміни одразу), потрібні ідемпотентність, обробка дублікатів і порядку, складніше відлагодження (немає стеку викликів, потрібне трасування). Підходить для побічних ефектів: листи, аналітика, проєкції, синхронізація даних між сервісами. Типова комбінація: команда користувача — синхронно до одного сервісу, що змінює свої дані й публікує подію; решта системи реагує на подію асинхронно.

26. At-most-once — повідомлення доставляється щонайбільше раз: підтвердження до обробки (або без підтверджень, як Redis pub/sub і базовий NATS), збій під час обробки губить повідомлення. At-least-once — щонайменше раз: підтвердження після обробки (RabbitMQ з ручним `ack`, зсуви Kafka після обробки), збій між обробкою й підтвердженням дає повторну доставку. Exactly-once наскрізно (від відправника до побічних ефектів у базі споживача) недосяжне на рівні брокера: Kafka має транзакції «прочитати-обробити-записати» в межах самої Kafka, але запис у вашу базу чи виклик платіжного API туди не входить. Практика: at-least-once + ідемпотентні обробники. Способи: природна ідемпотентність (встановити статус «оплачено», а не «додати оплату»); таблиця оброблених ідентифікаторів подій, що оновлюється в тій самій транзакції, що й дані (унікальний індекс відкидає повтор); ключ ідемпотентності для зовнішніх викликів; версії сутностей (ігнорувати подію зі старішою версією), що заодно вирішує проблему порядку.

27. Проблема подвійного запису: сервіс має зберегти зміну в базі й опублікувати подію в брокер. Ці дві операції не в одній транзакції: якщо зберегти, а публікація впала (брокер недоступний, процес упав), інші сервіси ніколи не дізнаються про зміну; якщо спочатку опублікувати, а транзакція відкотилася — вони дізнаються про зміну, якої не було. Outbox: у тій самій транзакції, що й зміна, записати подію в таблицю `outbox` (ідентифікатор, тип, дані, час, стан). Окремий процес (задача за розкладом, воркер черги чи читач журналу змін бази — CDC, наприклад Debezium) вибирає невідправлені записи по порядку, публікує їх у брокер і позначає відправленими. Публікація може повторитися (процес упав після публікації, до позначки), тож доставка — at-least-once, і споживачі ідемпотентні за ідентифікатором події. Порядок зберігається для подій однієї сутності, якщо публікувати їх послідовно з ключем сутності (Kafka — ключ розділу). Дзеркальний патерн для споживача — inbox: записати отриману подію в таблицю з унікальним ідентифікатором у транзакції обробки.

28. Сага — бізнес-транзакція через кілька сервісів, кожен з яких має власну базу, без розподіленої транзакції (двофазний коміт не масштабується й не підтримується більшістю брокерів). Сага — послідовність локальних транзакцій; для кожного кроку є компенсація, що семантично скасовує його (повернення коштів, зняття резерву, скасування доставки), і при збої виконуються компенсації вже зроблених кроків у зворотному порядку. Хореографія: кожен сервіс реагує на події інших («оплата пройшла» → склад резервує → «зарезервовано» → доставка планує), центрального координатора немає; просто для 2–3 кроків, але логіка процесу розмазана по сервісах, важко зрозуміти стан конкретної саги й легко отримати цикли подій. Оркестрація: окремий оркестратор (сервіс чи модуль з машиною станів, що зберігає стан у базі) надсилає команди учасникам і реагує на відповіді, явно знає крок і запускає компенсації; легше відлагоджувати й змінювати, але оркестратор — додаткова відповідальність. Обидва варіанти вимагають ідемпотентних кроків і компенсацій, таймаутів на кроки, і прийняття того, що проміжні стани видимі (замовлення «очікує оплати»).

29. Сервіси розгортаються незалежно, тож у будь-який момент старі й нові версії працюють одночасно, а в брокері лежать повідомлення старого формату. Правила сумісних змін: додавати поля можна (споживачі ігнорують невідомі, а нові поля опціональні з розумним значенням за замовчуванням); видаляти чи перейменовувати поле, змінювати його тип чи зміст — ні; перейменування робиться в кілька кроків (додати нове поле, писати обидва, перевести споживачів, прибрати старе). Для gRPC — не змінювати номери полів і не використовувати повторно номери видалених (`reserved`). Несумісні зміни — новий шаблон чи тема (`orders.created.v2`), і деякий час відправник публікує обидві версії або споживач обробляє обидві. Контракти тримають у спільному місці (пакет з DTO й константами шаблонів, `.proto`-файли, реєстр схем для Kafka), перевіряють валідацією на вході й контрактними тестами між споживачем і постачальником. Подія має бути самодостатньою (містити потрібні споживачам дані, а не лише id, за яким усі підуть до сервісу-джерела), але не віддавати внутрішню модель сервісу.

30. Синхронні внутрішні виклики з чітким контрактом і кількома мовами — gRPC (схема, генерація клієнтів, потоки, статуси, HTTP/2); прості внутрішні виклики між Nest-сервісами без брокера — TCP, але він не балансує навантаження між екземплярами сам і не зберігає повідомлення. Задачі й події, що не можна загубити, з повторами й чергою «мертвих» повідомлень — RabbitMQ (або черги на кшталт BullMQ, SQS). Потоки подій з високою пропускною здатністю, повторним читанням історії, кількома незалежними споживачами й порядком за ключем — Kafka (ціна — складність експлуатації, розділи визначають паралелізм). Низька затримка, запит-відповідь і балансування через черги-групи, прості події — NATS (з JetStream для збереження). Некритичні сповіщення між процесами при вже наявному Redis — Redis-транспорт. Пристрої й нестабільний зв'язок — MQTT. Критерії: чи потрібна відповідь; чи можна втратити повідомлення; чи потрібне повторне читання; порядок; пропускна здатність і затримка; хто ще (не Nest) читатиме ці повідомлення; що команда вміє експлуатувати.

31. Один з розв'язків:

   ```ts
   import { Controller, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ClientProxyFactory, MessagePattern, MicroserviceOptions, Payload, RpcException, Transport } from "@nestjs/microservices";
   import { lastValueFrom, timeout } from "rxjs";
   
   @Controller()
   class MathController {
     @MessagePattern("math.sum")
     sum(@Payload() numbers: number[]) {
       return numbers.reduce((a, b) => a + b, 0);
     }
   
     @MessagePattern("math.divide")
     divide(@Payload() { a, b }: { a: number; b: number }) {
       if (b === 0) throw new RpcException({ code: "DIVISION_BY_ZERO" });
       return a / b;
     }
   }
   
   @Module({ controllers: [MathController] })
   class AppModule {}
   
   const service = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, { transport: Transport.TCP, options: { host: "127.0.0.1", port: 4440 } });
   await service.listen();
   const client = ClientProxyFactory.create({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4440 } });
   const call = async (pattern: string, data: unknown) => {
     try {
       console.log(pattern, "→", await lastValueFrom(client.send(pattern, data).pipe(timeout(500))));
     } catch (e) {
       console.log(pattern, "→ error", (e as { code?: string }).code);
     }
   };
   await call("math.sum", [1, 2, 3, 4]);
   await call("math.divide", { a: 10, b: 4 });
   await call("math.divide", { a: 1, b: 0 });
   await client.close();
   await service.close();
   ```

32. Один з розв'язків:

   ```ts
   import { BadGatewayException, Controller, Get, GatewayTimeoutException, Inject, Module, NotFoundException, Param, ParseIntPipe } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ClientProxy, ClientsModule, MessagePattern, Payload, RpcException, Transport } from "@nestjs/microservices";
   import { catchError, lastValueFrom, throwError, timeout, TimeoutError } from "rxjs";
   
   @Controller()
   class ProductsRpcController {
     @MessagePattern("products.find")
     async find(@Payload() id: number) {
       if (id === 2) throw new RpcException({ status: 404, message: "product 2 not found" });
       if (id === 3) await new Promise((resolve) => setTimeout(resolve, 300));
       if (id === 4) throw new Error("db is down");
       return { id, name: "Lamp" };
     }
   }
   
   const toHttpError = (error: unknown) => {
     if (error instanceof TimeoutError) return new GatewayTimeoutException("products service timed out");
     const rpc = error as { status?: number; message?: string };
     if (rpc.status === 404) return new NotFoundException(rpc.message);
     return new BadGatewayException("products service failed");
   };
   
   @Controller("products")
   class ProductsHttpController {
     constructor(@Inject("PRODUCTS") private readonly products: ClientProxy) {}
   
     @Get(":id")
     find(@Param("id", ParseIntPipe) id: number) {
       return lastValueFrom(
         this.products.send("products.find", id).pipe(
           timeout(100),
           catchError((error) => throwError(() => toHttpError(error))),
         ),
       );
     }
   }
   
   @Module({
     imports: [ClientsModule.register([{ name: "PRODUCTS", transport: Transport.TCP, options: { host: "127.0.0.1", port: 4441 } }])],
     controllers: [ProductsHttpController, ProductsRpcController],
   })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule);
   app.connectMicroservice({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4441 } });
   await app.listen(0);
   await app.startAllMicroservices();
   for (const id of [1, 2, 3, 4]) {
     const res = await fetch(`${await app.getUrl()}/products/${id}`);
     console.log(id, res.status, await res.text());
   }
   await app.close();
   ```

33. Один з розв'язків:

   ```ts
   import { Controller, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ClientProxyFactory, EventPattern, MessagePattern, MicroserviceOptions, Payload, Transport } from "@nestjs/microservices";
   import { lastValueFrom } from "rxjs";
   
   interface PaymentCaptured {
     eventId: string;
     orderId: string;
     amount: number;
   }
   
   @Controller()
   class LedgerController {
     private readonly processed = new Set<string>();
     private readonly balances = new Map<string, number>();
   
     @EventPattern("payment.captured")
     captured(@Payload() event: PaymentCaptured) {
       if (this.processed.has(event.eventId)) {
         console.log("duplicate skipped:", event.eventId);
         return;
       }
       this.processed.add(event.eventId);
       this.balances.set(event.orderId, (this.balances.get(event.orderId) ?? 0) + event.amount);
     }
   
     @MessagePattern("ledger.balance")
     balance(@Payload() orderId: string) {
       return this.balances.get(orderId) ?? 0;
     }
   }
   
   @Module({ controllers: [LedgerController] })
   class AppModule {}
   
   const service = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, { transport: Transport.TCP, options: { host: "127.0.0.1", port: 4442 } });
   await service.listen();
   const client = ClientProxyFactory.create({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4442 } });
   const event = { eventId: "evt-1", orderId: "o-9", amount: 2500 };
   for (let i = 0; i < 3; i++) client.emit("payment.captured", event);
   client.emit("payment.captured", { eventId: "evt-2", orderId: "o-9", amount: 500 });
   await new Promise((resolve) => setTimeout(resolve, 50));
   console.log("balance:", await lastValueFrom(client.send("ledger.balance", "o-9")));
   await client.close();
   await service.close();
   ```

34. Один з розв'язків:

   ```ts
   import { Controller, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ClientProxy, ClientProxyFactory, EventPattern, MicroserviceOptions, Payload, Transport } from "@nestjs/microservices";
   import { lastValueFrom } from "rxjs";
   
   interface OutboxRecord {
     id: number;
     type: string;
     payload: unknown;
     sentAt: string | null;
   }
   
   const orders: { id: string; total: number }[] = [];
   const outbox: OutboxRecord[] = [];
   
   const placeOrder = (id: string, total: number) => {
     const orderSnapshot = orders.length;
     const outboxSnapshot = outbox.length;
     try {
       orders.push({ id, total });
       outbox.push({ id: outbox.length + 1, type: "order.placed", payload: { orderId: id, total }, sentAt: null });
     } catch (e) {
       orders.length = orderSnapshot;
       outbox.length = outboxSnapshot;
       throw e;
     }
   };
   
   class OutboxRelay {
     private failNext = true;
   
     constructor(private readonly client: ClientProxy) {}
   
     async flush() {
       for (const record of outbox.filter((r) => r.sentAt === null)) {
         try {
           if (this.failNext) {
             this.failNext = false;
             throw new Error("broker unavailable");
           }
           await lastValueFrom(this.client.emit(record.type, { eventId: record.id, ...(record.payload as object) }), { defaultValue: undefined });
           record.sentAt = "sent";
         } catch (e) {
           console.log(`relay: record ${record.id} not sent (${(e as Error).message})`);
           return;
         }
       }
     }
   }
   
   @Controller()
   class ShippingController {
     @EventPattern("order.placed")
     placed(@Payload() event: unknown) {
       console.log("shipping received:", event);
     }
   }
   
   @Module({ controllers: [ShippingController] })
   class ShippingModule {}
   
   const shipping = await NestFactory.createMicroservice<MicroserviceOptions>(ShippingModule, { transport: Transport.TCP, options: { host: "127.0.0.1", port: 4443 } });
   await shipping.listen();
   const client = ClientProxyFactory.create({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4443 } });
   const relay = new OutboxRelay(client);
   
   placeOrder("o-1", 120);
   placeOrder("o-2", 80);
   await relay.flush();
   console.log("after flush 1:", outbox.map((r) => `${r.id}:${r.sentAt ?? "pending"}`));
   await relay.flush();
   await new Promise((resolve) => setTimeout(resolve, 50));
   console.log("after flush 2:", outbox.map((r) => `${r.id}:${r.sentAt ?? "pending"}`));
   await client.close();
   await shipping.close();
   ```

35. Один з розв'язків:

   ```ts
   import { Controller, Get, Headers, Inject, Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ClientProxy, ClientsModule, MessagePattern, Payload, TcpContext, Transport } from "@nestjs/microservices";
   import { AsyncLocalStorage } from "node:async_hooks";
   import { lastValueFrom, Observable } from "rxjs";
   
   const correlation = new AsyncLocalStorage<string>();
   
   @Injectable()
   class AuditService {
     log(message: string) {
       console.log(`[${correlation.getStore() ?? "no-id"}] ${message}`);
     }
   }
   
   @Controller()
   class StockRpcController {
     constructor(private readonly audit: AuditService) {}
   
     @MessagePattern("stock.check")
     async check(@Payload() sku: string) {
       await new Promise((resolve) => setTimeout(resolve, sku === "A" ? 40 : 10));
       this.audit.log(`checked stock for ${sku}`);
       return { sku, available: 3 };
     }
   }
   
   @Controller("stock")
   class StockHttpController {
     constructor(@Inject("STOCK") private readonly stock: ClientProxy) {}
   
     @Get(":sku")
     get(@Headers("x-request-id") requestId: string, @Headers("x-sku") sku: string) {
       return correlation.run(requestId, () => lastValueFrom(this.stock.send("stock.check", sku)));
     }
   }
   
   @Module({
     imports: [ClientsModule.register([{ name: "STOCK", transport: Transport.TCP, options: { host: "127.0.0.1", port: 4444 } }])],
     controllers: [StockHttpController, StockRpcController],
     providers: [AuditService],
   })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule);
   app.get<ClientProxy>("STOCK").setOnDispatchHook((packet) => {
     const id = correlation.getStore();
     if (id) packet.metadata = { "x-request-id": id };
   });
   const ms = app.connectMicroservice({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4444 } }, { deferInitialization: true });
   ms.registerPreRequestHook((context, next) => {
     const id = context.switchToRpc().getContext<TcpContext>().getMetadata()?.["x-request-id"] ?? "unknown";
     return new Observable((subscriber) => correlation.run(id, () => next().subscribe(subscriber)));
   });
   await app.listen(0);
   await app.startAllMicroservices();
   const url = await app.getUrl();
   const results = await Promise.all(
     [["req-aaa", "A"], ["req-bbb", "B"]].map(async ([id, sku]) => (await fetch(`${url}/stock/x`, { headers: { "x-request-id": id, "x-sku": sku } })).json()),
   );
   console.log(results);
   await app.close();
   ```

36. Один з розв'язків:

   ```ts
   import { Controller, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ClientProxy, ClientProxyFactory, MessagePattern, MicroserviceOptions, RpcException, Transport } from "@nestjs/microservices";
   import { lastValueFrom, timeout } from "rxjs";
   
   let received = 0;
   
   @Controller()
   class RatesController {
     @MessagePattern("rates.get")
     get() {
       received++;
       if (received <= 3) throw new RpcException("rates provider down");
       return { usd: 41.2 };
     }
   }
   
   class CircuitBreaker {
     private failures = 0;
     private openedAt = 0;
     state: "closed" | "open" | "half-open" = "closed";
   
     constructor(private readonly client: ClientProxy, private readonly threshold = 2, private readonly coolDownMs = 200) {}
   
     async send<T>(pattern: string, data: unknown, fallback: T): Promise<T> {
       if (this.state === "open") {
         if (Date.now() - this.openedAt < this.coolDownMs) return fallback;
         this.state = "half-open";
       }
       try {
         const result = await lastValueFrom(this.client.send<T>(pattern, data).pipe(timeout(100)));
         this.failures = 0;
         this.state = "closed";
         return result;
       } catch {
         this.failures++;
         if (this.state === "half-open" || this.failures >= this.threshold) {
           this.state = "open";
           this.openedAt = Date.now();
         }
         return fallback;
       }
     }
   }
   
   @Module({ controllers: [RatesController] })
   class AppModule {}
   
   const service = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, { transport: Transport.TCP, options: { host: "127.0.0.1", port: 4445 } });
   await service.listen();
   const client = ClientProxyFactory.create({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4445 } });
   const breaker = new CircuitBreaker(client);
   const fallback = { usd: 41.0, cached: true };
   for (const pauseBefore of [0, 0, 0, 0, 250, 0, 250, 0]) {
     await new Promise((resolve) => setTimeout(resolve, pauseBefore));
     const result = await breaker.send("rates.get", {}, fallback);
     console.log(`${JSON.stringify(result)} state=${breaker.state} received=${received}`);
   }
   await client.close();
   await service.close();
   ```

37. Один з розв'язків:

   ```ts
   import { Controller, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ClientProxy, ClientProxyFactory, MessagePattern, MicroserviceOptions, Payload, RpcException, Transport } from "@nestjs/microservices";
   import { lastValueFrom, timeout } from "rxjs";
   
   const journal: string[] = [];
   
   @Controller()
   class ParticipantsController {
     @MessagePattern("payments.charge")
     charge(@Payload() order: { id: string }) {
       journal.push(`charge ${order.id}`);
       return true;
     }
   
     @MessagePattern("payments.refund")
     refund(@Payload() order: { id: string }) {
       journal.push(`refund ${order.id}`);
       return true;
     }
   
     @MessagePattern("inventory.reserve")
     reserve(@Payload() order: { id: string; sku: string }) {
       if (order.sku === "rare") throw new RpcException({ code: "OUT_OF_STOCK" });
       journal.push(`reserve ${order.id}`);
       return true;
     }
   
     @MessagePattern("inventory.release")
     release(@Payload() order: { id: string }) {
       journal.push(`release ${order.id}`);
       return true;
     }
   
     @MessagePattern("shipping.schedule")
     schedule(@Payload() order: { id: string }) {
       journal.push(`schedule ${order.id}`);
       return true;
     }
   }
   
   class OrderSaga {
     private readonly steps = [
       { action: "payments.charge", compensation: "payments.refund" },
       { action: "inventory.reserve", compensation: "inventory.release" },
       { action: "shipping.schedule", compensation: null },
     ];
   
     constructor(private readonly client: ClientProxy) {}
   
     private call(pattern: string, order: object) {
       return lastValueFrom(this.client.send(pattern, order).pipe(timeout(500)));
     }
   
     async place(order: { id: string; sku: string }) {
       const done: string[] = [];
       for (const step of this.steps) {
         try {
           await this.call(step.action, order);
           if (step.compensation) done.push(step.compensation);
         } catch {
           for (const compensation of done.reverse()) await this.call(compensation, order);
           return { status: "cancelled", failedAt: step.action };
         }
       }
       return { status: "placed" };
     }
   }
   
   @Module({ controllers: [ParticipantsController] })
   class AppModule {}
   
   const service = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, { transport: Transport.TCP, options: { host: "127.0.0.1", port: 4446 } });
   await service.listen();
   const client = ClientProxyFactory.create({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4446 } });
   const saga = new OrderSaga(client);
   console.log("o-1:", await saga.place({ id: "o-1", sku: "lamp" }));
   console.log("o-2:", await saga.place({ id: "o-2", sku: "rare" }));
   console.log(journal);
   await client.close();
   await service.close();
   ```

38. Один з розв'язків:

   ```ts
   import { Controller, Inject, Injectable, Module, OnModuleInit } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ClientGrpc, ClientsModule, GrpcMethod, MicroserviceOptions, Transport } from "@nestjs/microservices";
   import { join } from "node:path";
   import { from, lastValueFrom, Observable, toArray } from "rxjs";
   
   @Controller()
   class MarketController {
     @GrpcMethod("MarketService")
     watch(request: { symbols: string[]; ticks: number }) {
       const ticks = request.symbols.flatMap((symbol, s) =>
         Array.from({ length: request.ticks }, (_, i) => ({ symbol, price: 100 * (s + 1) + i * 0.5, seq: s * request.ticks + i + 1 })),
       );
       return from(ticks);
     }
   }
   
   interface MarketService {
     watch(request: { symbols: string[]; ticks: number }): Observable<{ symbol: string; price: number; seq: number }>;
   }
   
   const options = { package: "market", protoPath: join(import.meta.dirname, "market.proto"), url: "127.0.0.1:50080" };
   
   @Injectable()
   class MarketClient implements OnModuleInit {
     market: MarketService;
   
     constructor(@Inject("MARKET") private readonly client: ClientGrpc) {}
   
     onModuleInit() {
       this.market = this.client.getService<MarketService>("MarketService");
     }
   }
   
   @Module({ imports: [ClientsModule.register([{ name: "MARKET", transport: Transport.GRPC, options: { ...options, loader: { longs: Number } } }])], providers: [MarketClient] })
   class ClientModule {}
   
   @Module({ controllers: [MarketController] })
   class ServerModule {}
   
   const server = await NestFactory.createMicroservice<MicroserviceOptions>(ServerModule, { transport: Transport.GRPC, options });
   await server.listen();
   const clientApp = await NestFactory.createApplicationContext(ClientModule);
   const ticks = await lastValueFrom(clientApp.get(MarketClient).market.watch({ symbols: ["AAPL", "MSFT"], ticks: 2 }).pipe(toArray()));
   console.log(ticks);
   await clientApp.close();
   await server.close();
   ```

39. Один з розв'язків:

   ```ts
   import { CanActivate, Controller, ExecutionContext, Inject, Injectable, Module, OnModuleInit, UseGuards } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ClientGrpc, ClientsModule, GrpcExceptionFilter, GrpcMethod, GrpcStatus, GrpcUnauthenticatedException, MicroserviceOptions, Transport } from "@nestjs/microservices";
   import { Metadata } from "@grpc/grpc-js";
   import { join } from "node:path";
   import { lastValueFrom, Observable } from "rxjs";
   
   @Injectable()
   class ApiKeyGuard implements CanActivate {
     canActivate(context: ExecutionContext) {
       const metadata = context.switchToRpc().getContext<Metadata>();
       if (metadata.get("x-api-key")[0] !== "secret") throw new GrpcUnauthenticatedException("invalid api key");
       return true;
     }
   }
   
   @Controller()
   @UseGuards(ApiKeyGuard)
   class VaultController {
     @GrpcMethod("VaultService")
     read(request: { name: string }) {
       return { value: `value of ${request.name}` };
     }
   }
   
   interface VaultService {
     read(request: { name: string }, metadata?: Metadata): Observable<{ value: string }>;
   }
   
   const options = { package: "vault", protoPath: join(import.meta.dirname, "vault.proto"), url: "127.0.0.1:50081" };
   
   @Injectable()
   class VaultClient implements OnModuleInit {
     vault: VaultService;
   
     constructor(@Inject("VAULT") private readonly client: ClientGrpc) {}
   
     onModuleInit() {
       this.vault = this.client.getService<VaultService>("VaultService");
     }
   }
   
   @Module({ imports: [ClientsModule.register([{ name: "VAULT", transport: Transport.GRPC, options }])], providers: [VaultClient] })
   class ClientModule {}
   
   @Module({ controllers: [VaultController], providers: [ApiKeyGuard] })
   class ServerModule {}
   
   const server = await NestFactory.createMicroservice<MicroserviceOptions>(ServerModule, { transport: Transport.GRPC, options });
   server.useGlobalFilters(new GrpcExceptionFilter());
   await server.listen();
   const clientApp = await NestFactory.createApplicationContext(ClientModule);
   const vault = clientApp.get(VaultClient).vault;
   for (const key of ["secret", "wrong", null]) {
     const metadata = new Metadata();
     if (key) metadata.set("x-api-key", key);
     try {
       console.log(key, "→", await lastValueFrom(vault.read({ name: "db-password" }, metadata)));
     } catch (e) {
       console.log(key, "→", GrpcStatus[(e as { code: number }).code], (e as { details: string }).details);
     }
   }
   await clientApp.close();
   await server.close();
   ```

40. Один з розв'язків:

   ```ts
   import { Controller, Inject, Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ClientProxy, ClientTCP, MessagePattern, MicroserviceOptions, Payload, RpcException, Transport } from "@nestjs/microservices";
   import { lastValueFrom } from "rxjs";
   
   class RemoteError extends Error {
     constructor(message: string, readonly code: string) {
       super(message);
       this.name = "RemoteError";
     }
   }
   
   class TypedErrorsClient extends ClientTCP {
     serializeError(error: unknown) {
       const remote = error as { code?: string; status?: string; message?: string };
       return new RemoteError(remote.message ?? "remote failure", remote.code ?? remote.status ?? "UNKNOWN");
     }
   }
   
   @Controller()
   class AccountsController {
     @MessagePattern("accounts.close")
     close(@Payload() id: number) {
       if (id === 1) throw new RpcException({ code: "HAS_BALANCE", message: "account still has money" });
       throw new Error("unexpected");
     }
   }
   
   @Injectable()
   class AccountsGateway {
     constructor(@Inject("ACCOUNTS") private readonly client: ClientProxy) {}
   
     async close(id: number) {
       try {
         return await lastValueFrom(this.client.send("accounts.close", id));
       } catch (e) {
         return { isError: e instanceof Error, isRemote: e instanceof RemoteError, code: (e as RemoteError).code, message: (e as Error).message };
       }
     }
   }
   
   @Module({
     providers: [AccountsGateway, { provide: "ACCOUNTS", useFactory: () => new TypedErrorsClient({ host: "127.0.0.1", port: 4447 }) }],
   })
   class ClientModule {}
   
   @Module({ controllers: [AccountsController] })
   class ServerModule {}
   
   const server = await NestFactory.createMicroservice<MicroserviceOptions>(ServerModule, { transport: Transport.TCP, options: { host: "127.0.0.1", port: 4447 } });
   await server.listen();
   const clientApp = await NestFactory.createApplicationContext(ClientModule);
   const accounts = clientApp.get(AccountsGateway);
   console.log(await accounts.close(1));
   console.log(await accounts.close(2));
   await clientApp.close();
   await server.close();
   ```

41. Один з розв'язків:

   ```ts
   import { Controller, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ClientProxy, ClientProxyFactory, MessagePattern, MicroserviceOptions, Payload, RpcException, Transport } from "@nestjs/microservices";
   import { lastValueFrom, retry, throwError, timeout, TimeoutError, timer } from "rxjs";
   
   const calls = new Map<string, number>();
   
   @Controller()
   class GeoController {
     @MessagePattern("geo.lookup")
     lookup(@Payload() query: string) {
       const n = (calls.get(query) ?? 0) + 1;
       calls.set(query, n);
       if (query === "bad") throw new RpcException({ code: "INVALID" });
       if (query === "flaky" && n <= 2) throw new RpcException({ code: "UNAVAILABLE" });
       return { query, lat: 50.45, lon: 30.52 };
     }
   }
   
   const isTransient = (error: unknown) => error instanceof TimeoutError || (error as { code?: string }).code === "UNAVAILABLE";
   
   const callWithRetry = (client: ClientProxy, pattern: string, data: unknown) =>
     lastValueFrom(
       client.send(pattern, data).pipe(
         timeout(200),
         retry({ count: 3, delay: (error, attempt) => (isTransient(error) ? timer(20 * 2 ** (attempt - 1)) : throwError(() => error)) }),
       ),
     );
   
   @Module({ controllers: [GeoController] })
   class AppModule {}
   
   const service = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, { transport: Transport.TCP, options: { host: "127.0.0.1", port: 4448 } });
   await service.listen();
   const client = ClientProxyFactory.create({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4448 } });
   for (const query of ["kyiv", "flaky", "bad"]) {
     try {
       console.log(query, "→", await callWithRetry(client, "geo.lookup", query), "calls:", calls.get(query));
     } catch (e) {
       console.log(query, "→ failed", e, "calls:", calls.get(query));
     }
   }
   await client.close();
   await service.close();
   ```

42. Один з розв'язків:

   ```ts
   import { Controller, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ClientProxyFactory, MessagePattern, MicroserviceOptions, Payload, Transport } from "@nestjs/microservices";
   import { from, lastValueFrom, toArray } from "rxjs";
   
   const journal = Array.from({ length: 7 }, (_, i) => `entry-${i + 1}`);
   
   @Controller()
   class AuditController {
     @MessagePattern("audit.export")
     export(@Payload("limit") limit: number) {
       const rows = journal.slice(0, limit);
       const pages: string[][] = [];
       for (let i = 0; i < rows.length; i += 2) pages.push(rows.slice(i, i + 2));
       return from(pages);
     }
   }
   
   @Module({ controllers: [AuditController] })
   class AppModule {}
   
   const service = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, { transport: Transport.TCP, options: { host: "127.0.0.1", port: 4449 } });
   await service.listen();
   const client = ClientProxyFactory.create({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4449 } });
   for (const limit of [5, 100]) console.log(limit, "→", JSON.stringify(await lastValueFrom(client.send("audit.export", { limit }).pipe(toArray()))));
   await client.close();
   await service.close();
   ```

43. Один з розв'язків:

   ```ts
   import { Inject, Injectable, Module } from "@nestjs/common";
   import { ClientProxy, ClientsModule, Transport } from "@nestjs/microservices";
   import { Test } from "@nestjs/testing";
   import { catchError, lastValueFrom, NEVER, Observable, of, throwError, timeout } from "rxjs";
   
   @Injectable()
   class RecommendationsService {
     constructor(@Inject("CATALOG") private readonly catalog: ClientProxy) {}
   
     popular() {
       return lastValueFrom(
         this.catalog.send<string[]>("catalog.popular", {}).pipe(
           timeout(100),
           catchError(() => of(["bestseller"])),
         ),
       );
     }
   }
   
   @Module({
     imports: [ClientsModule.register([{ name: "CATALOG", transport: Transport.TCP, options: { port: 4998 } }])],
     providers: [RecommendationsService],
   })
   class RecommendationsModule {}
   
   const scenario = async (label: string, response: () => Observable<unknown>) => {
     const moduleRef = await Test.createTestingModule({ imports: [RecommendationsModule] })
       .overrideProvider("CATALOG")
       .useValue({ send: response })
       .compile();
     const started = Date.now();
     const result = await moduleRef.get(RecommendationsService).popular();
     console.log(label, "→", result, Date.now() - started >= 100 ? "(after timeout)" : "(immediate)");
   };
   
   await scenario("success", () => of(["lamp", "desk"]));
   await scenario("error", () => throwError(() => ({ status: "error", message: "boom" })));
   await scenario("hang", () => NEVER);
   ```

44. Один з розв'язків:

   ```ts
   import { Controller, Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ClientProxyFactory, MessagePattern, MicroserviceOptions, Payload, Transport } from "@nestjs/microservices";
   import { lastValueFrom } from "rxjs";
   
   const USERS_CREATE_V1 = "users.create.v1";
   const USERS_CREATE_V2 = "users.create.v2";
   
   @Injectable()
   class UsersService {
     private nextId = 1;
   
     create(firstName: string, lastName: string) {
       return { id: this.nextId++, fullName: `${firstName} ${lastName}`.trim() };
     }
   }
   
   @Controller()
   class UsersController {
     constructor(private readonly users: UsersService) {}
   
     @MessagePattern(USERS_CREATE_V1)
     createV1(@Payload("name") name: string) {
       const [firstName, ...rest] = name.split(" ");
       return { ...this.users.create(firstName, rest.join(" ")), deprecated: true };
     }
   
     @MessagePattern(USERS_CREATE_V2)
     createV2(@Payload() dto: { firstName: string; lastName: string }) {
       return this.users.create(dto.firstName, dto.lastName);
     }
   }
   
   @Module({ controllers: [UsersController], providers: [UsersService] })
   class AppModule {}
   
   const service = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, { transport: Transport.TCP, options: { host: "127.0.0.1", port: 4450 } });
   await service.listen();
   const client = ClientProxyFactory.create({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4450 } });
   console.log("v1:", await lastValueFrom(client.send(USERS_CREATE_V1, { name: "Ann Smith" })));
   console.log("v2:", await lastValueFrom(client.send(USERS_CREATE_V2, { firstName: "Bob", lastName: "Stone" })));
   await client.close();
   await service.close();
   ```

45. Один з розв'язків:

   ```ts
   import { Controller, Get, HttpException, Inject, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ClientProxy, ClientsModule, MessagePattern, MicroserviceOptions, Transport } from "@nestjs/microservices";
   import { catchError, lastValueFrom, map, of, timeout } from "rxjs";
   
   @Controller()
   class InventoryController {
     @MessagePattern("health.ping")
     ping() {
       return "pong";
     }
   }
   
   @Module({ controllers: [InventoryController] })
   class InventoryModule {}
   
   @Controller("health")
   class HealthController {
     constructor(@Inject("INVENTORY") private readonly inventory: ClientProxy, @Inject("PRICING") private readonly pricing: ClientProxy) {}
   
     private check(client: ClientProxy) {
       return lastValueFrom(
         client.send("health.ping", {}).pipe(
           timeout(100),
           map(() => "up"),
           catchError(() => of("down")),
         ),
       );
     }
   
     @Get()
     async health() {
       const [inventory, pricing] = await Promise.all([this.check(this.inventory), this.check(this.pricing)]);
       const checks = { inventory, pricing };
       const status = Object.values(checks).every((c) => c === "up") ? "ok" : "degraded";
       if (status !== "ok") throw new HttpException({ status, checks }, 503);
       return { status, checks };
     }
   }
   
   @Module({
     imports: [
       ClientsModule.register([
         { name: "INVENTORY", transport: Transport.TCP, options: { host: "127.0.0.1", port: 4451 } },
         { name: "PRICING", transport: Transport.TCP, options: { host: "127.0.0.1", port: 4452 } },
       ]),
     ],
     controllers: [HealthController],
   })
   class GatewayModule {}
   
   const inventory = await NestFactory.createMicroservice<MicroserviceOptions>(InventoryModule, { transport: Transport.TCP, options: { host: "127.0.0.1", port: 4451 } });
   await inventory.listen();
   const gateway = await NestFactory.create(GatewayModule);
   await gateway.listen(0);
   const res = await fetch(`${await gateway.getUrl()}/health`);
   console.log(res.status, await res.text());
   await gateway.close();
   await inventory.close();
   ```

46. Один з розв'язків:

   ```ts
   import { Controller, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ClientProxy, ClientProxyFactory, EventPattern, MicroserviceOptions, Payload, Transport } from "@nestjs/microservices";
   import { lastValueFrom } from "rxjs";
   
   const consumer = (name: string) => {
     @Controller()
     class ConsumerController {
       @EventPattern("user.registered")
       handle(@Payload() user: { email: string }) {
         console.log(`${name} got ${user.email}`);
       }
     }
   
     @Module({ controllers: [ConsumerController] })
     class ConsumerModule {}
   
     return ConsumerModule;
   };
   
   class EventPublisher {
     constructor(private readonly targets: Record<string, ClientProxy>) {}
   
     async publish(pattern: string, data: unknown) {
       const results = await Promise.allSettled(Object.values(this.targets).map((client) => lastValueFrom(client.emit(pattern, data), { defaultValue: undefined })));
       Object.keys(this.targets).forEach((name, i) => {
         const result = results[i];
         if (result.status === "rejected") console.log(`publish to ${name} failed: ${(result.reason as { code?: string }).code}`);
       });
     }
   }
   
   const tcp = (port: number) => ({ transport: Transport.TCP as const, options: { host: "127.0.0.1", port } });
   const services = [];
   for (const [name, port] of [["email", 4453], ["analytics", 4454]] as const) {
     const service = await NestFactory.createMicroservice<MicroserviceOptions>(consumer(name), tcp(port));
     await service.listen();
     services.push(service);
   }
   const clients = { email: ClientProxyFactory.create(tcp(4453)), analytics: ClientProxyFactory.create(tcp(4454)), crm: ClientProxyFactory.create(tcp(4455)) };
   await new EventPublisher(clients).publish("user.registered", { email: "ann@example.com" });
   await new Promise((resolve) => setTimeout(resolve, 50));
   for (const client of Object.values(clients)) await client.close();
   for (const service of services) await service.close();
   ```

47. Один з розв'язків:

   ```ts
   import { CanActivate, Controller, ExecutionContext, Injectable, Module, UseGuards } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ClientProxyFactory, MessagePattern, MicroserviceOptions, RpcException, TcpContext, Transport } from "@nestjs/microservices";
   import { lastValueFrom } from "rxjs";
   
   @Injectable()
   class CallerRateGuard implements CanActivate {
     private readonly windows = new Map<string, number[]>();
   
     canActivate(context: ExecutionContext) {
       const caller = context.switchToRpc().getContext<TcpContext>().getMetadata()?.["x-caller"] ?? "anonymous";
       const now = Date.now();
       const recent = (this.windows.get(caller) ?? []).filter((t) => now - t < 1_000);
       if (recent.length >= 3) throw new RpcException({ code: "RATE_LIMITED", retryAfterMs: 1_000 - (now - recent[0]) });
       recent.push(now);
       this.windows.set(caller, recent);
       return true;
     }
   }
   
   @Controller()
   @UseGuards(CallerRateGuard)
   class ReportsController {
     @MessagePattern("reports.sales")
     sales() {
       return "report";
     }
   }
   
   @Module({ controllers: [ReportsController], providers: [CallerRateGuard] })
   class AppModule {}
   
   const service = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, { transport: Transport.TCP, options: { host: "127.0.0.1", port: 4456 } });
   await service.listen();
   for (const caller of ["checkout", "reports"]) {
     const client = ClientProxyFactory.create({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4456 } });
     client.setOnDispatchHook((packet) => {
       packet.metadata = { "x-caller": caller };
     });
     const results = [];
     for (let i = 0; i < 4; i++) {
       try {
         results.push(await lastValueFrom(client.send("reports.sales", {})));
       } catch (e) {
         results.push((e as { code: string }).code);
       }
     }
     console.log(caller, results);
     await client.close();
   }
   await service.close();
   ```

48. Один з розв'язків:

   ```ts
   import { Controller, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ClientProxyFactory, MessagePattern, MicroserviceOptions, Payload, Transport } from "@nestjs/microservices";
   import { from, lastValueFrom, mergeMap, toArray } from "rxjs";
   
   let active = 0;
   let maxActive = 0;
   
   @Controller()
   class RenderController {
     @MessagePattern("reports.render")
     async render(@Payload() id: number) {
       active++;
       maxActive = Math.max(maxActive, active);
       await new Promise((resolve) => setTimeout(resolve, 30));
       active--;
       return `report-${id}`;
     }
   }
   
   @Module({ controllers: [RenderController] })
   class AppModule {}
   
   const service = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, { transport: Transport.TCP, options: { host: "127.0.0.1", port: 4457 } });
   await service.listen();
   const client = ClientProxyFactory.create({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4457 } });
   const ids = [1, 2, 3, 4, 5, 6];
   
   const limited = await lastValueFrom(from(ids).pipe(mergeMap((id) => client.send<string>("reports.render", id), 2), toArray()));
   console.log("limited:", limited.length, "max concurrent:", maxActive);
   
   maxActive = 0;
   const unlimited = await Promise.all(ids.map((id) => lastValueFrom(client.send<string>("reports.render", id))));
   console.log("unlimited:", unlimited.length, "max concurrent:", maxActive);
   await client.close();
   await service.close();
   ```

49. Один з розв'язків:

   ```ts
   import { ClientProxyFactory, Transport } from "@nestjs/microservices";
   import { createServer, Socket } from "node:net";
   import { lastValueFrom } from "rxjs";
   
   const server = createServer((socket: Socket) => {
     socket.setEncoding("utf8");
     let buffer = "";
     socket.on("data", (chunk: string) => {
       buffer += chunk;
       while (true) {
         const hash = buffer.indexOf("#");
         if (hash === -1) return;
         const length = Number(buffer.slice(0, hash));
         if (buffer.length < hash + 1 + length) return;
         const packet = JSON.parse(buffer.slice(hash + 1, hash + 1 + length));
         buffer = buffer.slice(hash + 1 + length);
         const reply = packet.pattern === "upper" ? { id: packet.id, response: String(packet.data).toUpperCase(), isDisposed: true } : { id: packet.id, err: "unsupported" };
         const json = JSON.stringify(reply);
         socket.write(`${json.length}#${json}`);
       }
     });
   });
   await new Promise<void>((resolve) => server.listen(4458, "127.0.0.1", resolve));
   
   const client = ClientProxyFactory.create({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4458 } });
   console.log(await lastValueFrom(client.send("upper", "hello from nest")));
   try {
     await lastValueFrom(client.send("lower", "X"));
   } catch (e) {
     console.log("error:", e);
   }
   await client.close();
   server.close();
   ```

50. Один з розв'язків:

   ```ts
   import { Body, Controller, Inject, Injectable, Module, Post, UsePipes, ValidationPipe } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ClientProxy, ClientsModule, MessagePattern, Payload, RpcException, Transport } from "@nestjs/microservices";
   import { IsInt, IsNotEmpty, IsPositive, IsString } from "class-validator";
   import { lastValueFrom } from "rxjs";
   
   class CreateTransferDto {
     @IsString()
     @IsNotEmpty()
     from: string;
   
     @IsString()
     @IsNotEmpty()
     to: string;
   
     @IsInt()
     @IsPositive()
     amount: number;
   }
   
   @Injectable()
   class TransfersService {
     private nextId = 1;
   
     create(dto: CreateTransferDto) {
       return { id: `tr-${this.nextId++}`, ...dto };
     }
   }
   
   @Controller("transfers")
   class TransfersHttpController {
     constructor(private readonly transfers: TransfersService) {}
   
     @Post()
     @UsePipes(new ValidationPipe({ transform: true }))
     create(@Body() dto: CreateTransferDto) {
       return this.transfers.create(dto);
     }
   }
   
   @Controller()
   class TransfersRpcController {
     constructor(private readonly transfers: TransfersService) {}
   
     @MessagePattern("transfers.create")
     @UsePipes(new ValidationPipe({ transform: true, exceptionFactory: (errors) => new RpcException(errors.flatMap((e) => Object.values(e.constraints ?? {}))) }))
     create(@Payload() dto: CreateTransferDto) {
       return this.transfers.create(dto);
     }
   }
   
   @Module({
     imports: [ClientsModule.register([{ name: "TRANSFERS", transport: Transport.TCP, options: { host: "127.0.0.1", port: 4459 } }])],
     controllers: [TransfersHttpController, TransfersRpcController],
     providers: [TransfersService],
   })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule);
   app.connectMicroservice({ transport: Transport.TCP, options: { host: "127.0.0.1", port: 4459 } });
   await app.listen(0);
   await app.startAllMicroservices();
   const client = app.get<ClientProxy>("TRANSFERS");
   const url = await app.getUrl();
   for (const body of [{ from: "acc-1", to: "acc-2", amount: 100 }, { from: "", to: "acc-2", amount: -5 }]) {
     const res = await fetch(`${url}/transfers`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
     console.log("http", res.status, await res.text());
     try {
       console.log("rpc ", JSON.stringify(await lastValueFrom(client.send("transfers.create", body))));
     } catch (e) {
       console.log("rpc  error", JSON.stringify(e));
     }
   }
   await app.close();
   ```
