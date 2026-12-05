# NestJS: винятки та exception filters

Коли під час обробки запиту щось кидає виняток, його ловить **шар винятків** Nest і перетворює на відповідь клієнту. За замовчуванням це робить вбудований глобальний фільтр: `HttpException` стає відповіддю з його статусом і тілом, усе інше — 500 «Internal server error». **Exception filter** — клас, яким цей шар можна перевизначити: змінити формат помилок API, логувати, перекладати помилки бази даних у HTTP-статуси, по-різному відповідати для різних транспортів. Ця нотатка — про те, як кидати винятки правильно і як повністю контролювати, що з ними відбувається.

Пов'язані нотатки: [NestJS — зміст](NestJS%20—%20зміст.md), [controllers.md](controllers.md), [middleware.md](middleware.md), [guards.md](guards.md), [interceptors.md](interceptors.md), [request-lifecycle.md](request-lifecycle.md), [logging.md](logging.md), [custom-decorators-and-execution-context.md](custom-decorators-and-execution-context.md).

Під прикладами стоїть блок результатів: `▶` — вивід у консоль, `GET /path` і `→ 200 …` — запит і відповідь (з окремими заголовками, якщо вони важливі), `💥` — виняток, `✗ рядок N, TSxxxx` — помилка компіляції TypeScript.

---

## 1. Вбудований шар винятків

Що б не кинув обробник (а також middleware, guard, interceptor чи pipe), Nest перехоплює виняток і відповідає клієнту:

```ts
import { Controller, Get, HttpException, HttpStatus, Module } from "@nestjs/common";

@Controller("demo")
class DemoController {
  @Get("http")
  http() {
    throw new HttpException("Forbidden", HttpStatus.FORBIDDEN);
  }

  @Get("plain")
  plain() {
    throw new Error("database password is hunter2");
  }

  @Get("string")
  string() {
    throw "just a string";
  }

  @Get("async")
  async asyncError() {
    await Promise.resolve();
    throw new TypeError("Cannot read properties of undefined");
  }
}

@Module({ controllers: [DemoController] })
class AppModule {}
```

```text
GET /demo/http
→ 403 {"statusCode":403,"message":"Forbidden"}
GET /demo/plain
→ 500 {"statusCode":500,"message":"Internal server error"}
GET /demo/string
→ 500 {"statusCode":500,"message":"Internal server error"}
GET /demo/async
→ 500 {"statusCode":500,"message":"Internal server error"}
```

Тут видно головне правило безпеки: деталі непередбачених помилок клієнту **не** відправляються. Повідомлення з паролем лишилося на сервері — вбудований фільтр пише такі помилки в лог з контекстом `ExceptionsHandler` і стеком, а `HttpException` не логує взагалі: це очікувана частина роботи застосунку, а не збій.

```ts
import { Controller, Get, Module, NotFoundException } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Controller()
class AppController {
  @Get("expected")
  expected() {
    throw new NotFoundException();
  }

  @Get("unexpected")
  unexpected() {
    throw new Error("disk is full");
  }
}

@Module({ controllers: [AppController] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: ["error"] });
await app.listen(3000);
```

```text
GET /expected
→ 404 {"message":"Not Found","statusCode":404}
GET /unexpected
→ 500 {"statusCode":500,"message":"Internal server error"}
[Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [ExceptionsHandler] Error: disk is full
```

Технічно `HttpException` (як і `WsException` та `RpcException`) успадковує `IntrinsicException` з `@nestjs/common`: усе, що є `IntrinsicException`, вбудовані фільтри не логують.

### Помилки, що не доходять до шару винятків

Шар винятків обгортає **ланцюжок обробки запиту**. Він бачить усе, що кинуто синхронно або з `Promise`, який Nest очікує (повернутий з обробника, guard, pipe тощо). Він **не** бачить помилку з `setTimeout`, з обробника події, з `Promise`, який ніхто не чекає (`void this.mailer.send()`): така помилка вже не належить запиту і стає `uncaughtException` або `unhandledRejection` процесу. Їх обробляють на рівні процесу (`process.on(...)`), а у фонових задачах — власним `try/catch` з логуванням.

## 2. `HttpException`

Конструктор: `new HttpException(response, status, options?)`.

- `response` — **рядок**: стає полем `message` стандартного тіла `{ statusCode, message }`; **об'єкт**: стає тілом відповіді повністю, як є;
- `status` — HTTP-статус, зручно брати з enum `HttpStatus`;
- `options` — `{ cause, description, errorCode }`: `cause` — первинна помилка для логів (у відповідь не потрапляє), `description` — поле `error` у тілі вбудованих винятків, `errorCode` — машинний код помилки для клієнта.

```ts
import { BadRequestException, Controller, Get, HttpException, HttpStatus, Module } from "@nestjs/common";

@Controller("errors")
class ErrorsController {
  @Get("string")
  string() {
    throw new HttpException("Quota exceeded", HttpStatus.TOO_MANY_REQUESTS);
  }

  @Get("object")
  object() {
    throw new HttpException({ status: "fail", reasons: ["card declined"] }, HttpStatus.PAYMENT_REQUIRED);
  }

  @Get("cause")
  cause() {
    const dbError = new Error("duplicate key value violates unique constraint");
    throw new HttpException("Email is taken", HttpStatus.CONFLICT, { cause: dbError });
  }

  @Get("code")
  code() {
    throw new BadRequestException("Password is too weak", { errorCode: "WEAK_PASSWORD", description: "Validation" });
  }
}

@Module({ controllers: [ErrorsController] })
class AppModule {}
```

```text
GET /errors/string
→ 429 {"statusCode":429,"message":"Quota exceeded"}
GET /errors/object
→ 402 {"status":"fail","reasons":["card declined"]}
GET /errors/cause
→ 409 {"statusCode":409,"message":"Email is taken"}
GET /errors/code
→ 400 {"message":"Password is too weak","error":"Validation","statusCode":400,"errorCode":"WEAK_PASSWORD"}
```

`errorCode` вирішує стару проблему API: «невалідний email» і «слабкий пароль» — обидва 400, і клієнту доводилося розбирати текст повідомлення. Стабільний `errorCode` можна безпечно використовувати в коді клієнта, а текст — змінювати й перекладати.

### Методи `HttpException`

| Метод / поле | Що повертає |
|---|---|
| `getStatus()` | статус (`404`) |
| `getResponse()` | рядок або об'єкт тіла (те, що Nest відправить) |
| `message` | повідомлення: рядок з `response` або назва за статусом |
| `cause` | `options.cause` |
| `errorCode` | `options.errorCode` |

### Вбудовані винятки

Для типових статусів є готові класи — усі успадковують `HttpException` і мають сигнатуру `(message?, options?)`, де `message` — рядок або об'єкт:

| Клас | Статус |
|---|---|
| `BadRequestException` | 400 |
| `UnauthorizedException` | 401 |
| `ForbiddenException` | 403 |
| `NotFoundException` | 404 |
| `MethodNotAllowedException` | 405 |
| `NotAcceptableException` | 406 |
| `RequestTimeoutException` | 408 |
| `ConflictException` | 409 |
| `GoneException` | 410 |
| `PreconditionFailedException` | 412 |
| `PayloadTooLargeException` | 413 |
| `UnsupportedMediaTypeException` | 415 |
| `ImATeapotException` | 418 |
| `MisdirectedException` | 421 |
| `UnprocessableEntityException` | 422 |
| `InternalServerErrorException` | 500 |
| `NotImplementedException` | 501 |
| `BadGatewayException` | 502 |
| `ServiceUnavailableException` | 503 |
| `GatewayTimeoutException` | 504 |
| `HttpVersionNotSupportedException` | 505 |

Для 429 окремого класу немає — `new HttpException(msg, HttpStatus.TOO_MANY_REQUESTS)` (або `ThrottlerException` з `@nestjs/throttler`).

```ts
import { ConflictException, Controller, Get, Module, NotFoundException, UnprocessableEntityException } from "@nestjs/common";

@Controller("builtin")
class BuiltinController {
  @Get("a")
  a() {
    throw new NotFoundException();
  }

  @Get("b")
  b() {
    throw new ConflictException("Order already paid");
  }

  @Get("c")
  c() {
    throw new UnprocessableEntityException({ field: "date", problem: "in the past" });
  }

  @Get("d")
  d() {
    throw new NotFoundException("User 42 not found", { description: "Missing user" });
  }
}

@Module({ controllers: [BuiltinController] })
class AppModule {}
```

```text
GET /builtin/a
→ 404 {"message":"Not Found","statusCode":404}
GET /builtin/b
→ 409 {"message":"Order already paid","error":"Conflict","statusCode":409}
GET /builtin/c
→ 422 {"field":"date","problem":"in the past"}
GET /builtin/d
→ 404 {"message":"User 42 not found","error":"Missing user","statusCode":404}
```

Вбудовані винятки з рядком дають тіло `{ message, error, statusCode }`, де `error` — назва статусу (або `description`). Об'єкт замість рядка, як і в `HttpException`, стає тілом без змін.

### Помилки у форматі `http-errors`

Вбудований фільтр частково розуміє бібліотеку `http-errors` (її використовують Express і багато пакетів). Помилку не обов'язково робити `HttpException`, якщо вона має «підпис» `http-errors`: це `Error` з числовими `statusCode` і `status` (однаковими) і булевим `expose`. Тоді Nest відповідає з цим статусом, а повідомлення показує, лише якщо `expose` не `false`. Так само розпізнається не-`Error` об'єкт з `statusCode` 400–599 і непорожнім `message`.

```ts
import { Controller, Get, Module } from "@nestjs/common";

class LegacyHttpError extends Error {
  constructor(
    readonly statusCode: number,
    message: string,
    readonly expose = statusCode < 500,
  ) {
    super(message);
  }
  get status() {
    return this.statusCode;
  }
}

class HalfHttpError extends Error {
  readonly statusCode = 418;
}

@Controller()
class AppController {
  @Get("client")
  client() {
    throw new LegacyHttpError(418, "Legacy library refused");
  }

  @Get("server")
  server() {
    throw new LegacyHttpError(503, "Redis at 10.0.0.5 is down");
  }

  @Get("object")
  object() {
    throw { statusCode: 409, message: "Version conflict" };
  }

  @Get("half")
  half() {
    throw new HalfHttpError("Looks similar");
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```text
GET /client
→ 418 {"statusCode":418,"message":"Legacy library refused"}
GET /server
→ 503 {"statusCode":503,"message":"Service Unavailable"}
GET /object
→ 409 {"statusCode":409,"message":"Version conflict"}
GET /half
→ 500 {"statusCode":500,"message":"Internal server error"}
```

Для помилки 503 з `expose: false` клієнт отримав стандартну назву статусу замість внутрішнього повідомлення. `HalfHttpError` має лише `statusCode` без `status` і `expose` — для Nest це невідома помилка, тож 500.

## 3. Власні винятки

Власні винятки роблять **нащадками `HttpException`** — тоді вбудований шар розуміє їх без додаткових фільтрів. Ієрархія винятків предметної області робить код читабельним (`throw new InsufficientFundsException(balance)`) і дає фільтрам змогу ловити цілі групи.

```ts
import { Controller, Get, HttpException, HttpStatus, Module, Param } from "@nestjs/common";

class DomainException extends HttpException {}

class InsufficientFundsException extends DomainException {
  constructor(balance: number, required: number) {
    super({ errorCode: "INSUFFICIENT_FUNDS", balance, required }, HttpStatus.UNPROCESSABLE_ENTITY);
  }
}

class AccountFrozenException extends DomainException {
  constructor() {
    super("Account is frozen", HttpStatus.LOCKED, { errorCode: "ACCOUNT_FROZEN" });
  }
}

@Controller("accounts")
class AccountsController {
  @Get(":id/withdraw")
  withdraw(@Param("id") id: string) {
    if (id === "frozen") {
      throw new AccountFrozenException();
    }
    throw new InsufficientFundsException(30, 100);
  }
}

@Module({ controllers: [AccountsController] })
class AppModule {}
```

```text
GET /accounts/1/withdraw
→ 422 {"errorCode":"INSUFFICIENT_FUNDS","balance":30,"required":100}
GET /accounts/frozen/withdraw
→ 423 {"statusCode":423,"message":"Account is frozen","errorCode":"ACCOUNT_FROZEN"}
```

Альтернативний підхід — домен кидає **звичайні** помилки (`class InsufficientFundsError extends Error`), нічого не знаючи про HTTP, а фільтр перекладає їх у статуси. Це чистіше для бізнес-логіки, яку використовують і HTTP, і черги, і мікросервіси (розділ 6).

## 4. Exception filter

Фільтр — клас з декоратором `@Catch(...типи)`, що реалізує `ExceptionFilter<T>` з методом `catch(exception, host)`. `host` — `ArgumentsHost`: через `host.switchToHttp()` фільтр дістає `req` і `res` і **сам формує відповідь**.

```ts
import { ArgumentsHost, Catch, Controller, ExceptionFilter, Get, HttpException, Module, NotFoundException, UseFilters } from "@nestjs/common";
import type { Request, Response } from "express";

@Catch(HttpException)
class HttpExceptionFilter implements ExceptionFilter<HttpException> {
  catch(exception: HttpException, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request>();
    const res = ctx.getResponse<Response>();
    const status = exception.getStatus();
    res.status(status).json({
      ok: false,
      status,
      path: req.originalUrl,
      message: exception.message,
    });
  }
}

@Controller("cats")
@UseFilters(HttpExceptionFilter)
class CatsController {
  @Get(":id")
  findOne() {
    throw new NotFoundException("Cat not found");
  }

  @Get()
  findAll() {
    throw new Error("unexpected");
  }
}

@Module({ controllers: [CatsController] })
class AppModule {}
```

```text
GET /cats/7
→ 404 {"ok":false,"status":404,"path":"/cats/7","message":"Cat not found"}
GET /cats
→ 500 {"statusCode":500,"message":"Internal server error"}
```

Фільтр ловить лише типи з `@Catch`: `Error` з `findAll` він пропустив, і відповів вбудований фільтр. `@Catch()` без аргументів ловить **усе**.

### Обов'язок фільтра — відповісти

Фільтр, що спіймав виняток, повністю відповідає за відповідь. Якщо він нічого не відправив, клієнт чекатиме до тайм-ауту. Якщо фільтр сам кинув помилку, вона виходить у зовнішній шар винятків, і глобальні фільтри обробляють її ще раз як новий виняток; не знайшовся відповідний — вбудований фільтр логує її і відповідає 500. А якщо й там упаде фільтр, відповідатиме вже сама платформа (Express — HTML-сторінкою помилки, поза production — зі стеком). Тому фільтри пишуть максимально простими й надійними.

## 5. Прив'язування і вибір фільтра

Рівні ті самі, що в guards і interceptors:

- метод: `@UseFilters(F)` над методом;
- контролер: `@UseFilters(F)` над класом;
- глобально: `app.useGlobalFilters(new F())` (без DI) або `{ provide: APP_FILTER, useClass: F }` (з DI).

Як Nest обирає фільтр: збирає список **метод → контролер → глобальні** і бере **перший**, чий `@Catch` збігається з винятком (через `instanceof`). Виконується **рівно один** фільтр — ланцюга, як у guards чи interceptors, немає. Якщо не збігся жоден — працює вбудований.

```ts
import { ArgumentsHost, BadRequestException, Catch, Controller, ExceptionFilter, Get, HttpException, Module, NotFoundException, UseFilters } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import type { Response } from "express";

function makeFilter(name: string, ...types: (new (...args: never[]) => unknown)[]) {
  @Catch(...types)
  class NamedFilter implements ExceptionFilter {
    catch(exception: HttpException, host: ArgumentsHost) {
      host.switchToHttp().getResponse<Response>().status(exception.getStatus()).json({ handledBy: name });
    }
  }
  return NamedFilter;
}

@Controller()
@UseFilters(makeFilter("controller", BadRequestException))
class AppController {
  @Get("not-found")
  @UseFilters(makeFilter("method", NotFoundException))
  notFound() {
    throw new NotFoundException();
  }

  @Get("bad")
  @UseFilters(makeFilter("method", NotFoundException))
  bad() {
    throw new BadRequestException();
  }

  @Get("conflict")
  conflict() {
    throw new HttpException("x", 409);
  }
}

@Module({ controllers: [AppController], providers: [{ provide: APP_FILTER, useClass: makeFilter("global") }] })
class AppModule {}
```

```text
GET /not-found
→ 404 {"handledBy":"method"}
GET /bad
→ 400 {"handledBy":"controller"}
GET /conflict
→ 409 {"handledBy":"global"}
```

### Кілька фільтрів на одному рівні

У межах одного рівня Nest перевіряє фільтри **з кінця**: останній у `@UseFilters(A, B)` чи останній зареєстрований `APP_FILTER` перевіряється першим. Тому catch-all фільтр оголошують **першим**, а специфічні — після нього: інакше catch-all перехопить усе.

```ts
import { ArgumentsHost, Catch, Controller, ExceptionFilter, Get, Module, NotFoundException } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import type { Response } from "express";

@Catch()
class CatchAllFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    host.switchToHttp().getResponse<Response>().status(500).json({ filter: "catch-all" });
  }
}

@Catch(NotFoundException)
class NotFoundFilter implements ExceptionFilter {
  catch(exception: NotFoundException, host: ArgumentsHost) {
    host.switchToHttp().getResponse<Response>().status(404).json({ filter: "not-found" });
  }
}

@Controller()
class AppController {
  @Get("missing")
  missing() {
    throw new NotFoundException();
  }

  @Get("broken")
  broken() {
    throw new Error("x");
  }
}

@Module({
  controllers: [AppController],
  providers: [
    { provide: APP_FILTER, useClass: CatchAllFilter },
    { provide: APP_FILTER, useClass: NotFoundFilter },
  ],
})
class AppModule {}
```

```text
GET /missing
→ 404 {"filter":"not-found"}
GET /broken
→ 500 {"filter":"catch-all"}
```

### Глобальні фільтри і винятки поза обробником

Лише **глобальні** фільтри бачать винятки з middleware і запити до неіснуючих маршрутів (вбудований 404 — теж `NotFoundException`). Фільтри методу й контролера прив'язані до обробника, якого в цих випадках ще немає.

```ts
import { ArgumentsHost, Catch, Controller, ExceptionFilter, Get, HttpException, Module } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import type { Request, Response } from "express";

@Catch(HttpException)
class JsonErrorsFilter implements ExceptionFilter {
  catch(exception: HttpException, host: ArgumentsHost) {
    const req = host.switchToHttp().getRequest<Request>();
    host.switchToHttp().getResponse<Response>().status(exception.getStatus()).json({ error: exception.message, path: req.originalUrl });
  }
}

@Controller()
class AppController {
  @Get()
  get() {
    return "ok";
  }
}

@Module({ controllers: [AppController], providers: [{ provide: APP_FILTER, useClass: JsonErrorsFilter }] })
class AppModule {}
```

```text
GET /nope
→ 404 {"error":"Cannot GET /nope","path":"/nope"}
```

## 6. Фільтр для доменних помилок

Поширений патерн: доменний шар кидає власні класи помилок, а один глобальний фільтр перекладає їх у HTTP. Сервіси нічого не знають про HTTP, а мапінг статусів — в одному місці.

```ts
import { ArgumentsHost, Catch, Controller, ExceptionFilter, Get, HttpStatus, Injectable, Module, Param } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import type { Response } from "express";

class DomainError extends Error {}
class EntityNotFoundError extends DomainError {
  constructor(entity: string, id: string) {
    super(`${entity} ${id} not found`);
  }
}
class BusinessRuleError extends DomainError {}

@Catch(DomainError)
class DomainErrorFilter implements ExceptionFilter {
  private readonly statuses = new Map<Function, number>([
    [EntityNotFoundError, HttpStatus.NOT_FOUND],
    [BusinessRuleError, HttpStatus.UNPROCESSABLE_ENTITY],
  ]);

  catch(exception: DomainError, host: ArgumentsHost) {
    const status = this.statuses.get(exception.constructor) ?? HttpStatus.BAD_REQUEST;
    host.switchToHttp().getResponse<Response>().status(status).json({
      statusCode: status,
      error: exception.constructor.name,
      message: exception.message,
    });
  }
}

@Injectable()
class OrdersService {
  cancel(id: string) {
    if (id === "404") {
      throw new EntityNotFoundError("Order", id);
    }
    throw new BusinessRuleError("Shipped orders cannot be cancelled");
  }
}

@Controller("orders")
class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get(":id/cancel")
  cancel(@Param("id") id: string) {
    return this.orders.cancel(id);
  }
}

@Module({
  controllers: [OrdersController],
  providers: [OrdersService, { provide: APP_FILTER, useClass: DomainErrorFilter }],
})
class AppModule {}
```

```text
GET /orders/404/cancel
→ 404 {"statusCode":404,"error":"EntityNotFoundError","message":"Order 404 not found"}
GET /orders/7/cancel
→ 422 {"statusCode":422,"error":"BusinessRuleError","message":"Shipped orders cannot be cancelled"}
```

## 7. `BaseExceptionFilter`: змінити лише частину поведінки

Щоб додати логіку (наприклад, логування чи звіт у систему моніторингу) і **лишити стандартну відповідь**, фільтр успадковують від `BaseExceptionFilter` і викликають `super.catch(exception, host)`:

```ts
import { ArgumentsHost, Catch, Controller, Get, Module, NotFoundException } from "@nestjs/common";
import { APP_FILTER, BaseExceptionFilter } from "@nestjs/core";

@Catch()
class ReportingFilter extends BaseExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const name = exception instanceof Error ? exception.constructor.name : typeof exception;
    console.log("report to monitoring:", name);
    super.catch(exception, host);
  }
}

@Controller()
class AppController {
  @Get("missing")
  missing() {
    throw new NotFoundException();
  }

  @Get("crash")
  crash() {
    throw new RangeError("index out of range");
  }
}

@Module({ controllers: [AppController], providers: [{ provide: APP_FILTER, useClass: ReportingFilter }] })
class AppModule {}
```

```text
GET /missing
▶ report to monitoring: NotFoundException
→ 404 {"message":"Not Found","statusCode":404}
GET /crash
▶ report to monitoring: RangeError
→ 500 {"statusCode":500,"message":"Internal server error"}
```

`BaseExceptionFilter` потребує HTTP-адаптер. Через `APP_FILTER` або `@UseFilters(Class)` Nest передасть його сам. Глобально через `useGlobalFilters` — вручну: `new ReportingFilter(app.get(HttpAdapterHost).httpAdapter)`. Фільтри методу й контролера, що успадковують `BaseExceptionFilter`, не створюйте через `new`.

## 8. Платформонезалежний фільтр: `HttpAdapterHost`

`res.status().json()` — API Express. У Fastify немає `json()`, там `res.code().send()`. Щоб фільтр працював з будь-яким адаптером, відповідь відправляють через `httpAdapter.reply(res, body, status)`:

```ts
import { ArgumentsHost, Catch, Controller, ExceptionFilter, Get, HttpException, HttpStatus, Module } from "@nestjs/common";
import { APP_FILTER, HttpAdapterHost } from "@nestjs/core";

@Catch()
class CatchEverythingFilter implements ExceptionFilter {
  constructor(private readonly adapterHost: HttpAdapterHost) {}

  catch(exception: unknown, host: ArgumentsHost) {
    const { httpAdapter } = this.adapterHost;
    const ctx = host.switchToHttp();
    const status = exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    httpAdapter.reply(
      ctx.getResponse(),
      {
        statusCode: status,
        path: httpAdapter.getRequestUrl(ctx.getRequest()),
        method: httpAdapter.getRequestMethod(ctx.getRequest()),
      },
      status,
    );
  }
}

@Controller()
class AppController {
  @Get("boom")
  boom() {
    throw new Error("x");
  }
}

@Module({ controllers: [AppController], providers: [{ provide: APP_FILTER, useClass: CatchEverythingFilter }] })
class AppModule {}
```

```text
GET /boom
→ 500 {"statusCode":500,"path":"/boom","method":"GET"}
POST /boom
→ 404 {"statusCode":404,"path":"/boom","method":"POST"}
```

`POST /boom` теж пройшов через фільтр: маршруту немає, і вбудований 404 — звичайний `NotFoundException`, який бачать глобальні фільтри.

## 9. Фільтри поза HTTP

`ArgumentsHost` має `getType()` і `switchToRpc()` / `switchToWs()`. Один catch-all фільтр може обслуговувати кілька транспортів, перевіряючи тип. У WebSocket і мікросервісах діють власні базові класи (`BaseWsExceptionFilter`, `BaseRpcExceptionFilter`) і винятки (`WsException`, `RpcException`), а `useGlobalFilters` не налаштовує фільтри для шлюзів і гібридних застосунків. Деталі — у [websockets.md](websockets.md) і [microservices.md](microservices.md).

---

## Кілька способів зрозуміти

Ключовий приклад — `DomainErrorFilter` з розділу 6.

**1. Як `try/catch` навколо всього запиту.** Nest загортає ланцюжок middleware → guards → interceptors → pipes → обробник у великий `try/catch`. Фільтр — це тіло `catch`, а `@Catch(Type)` — умова `if (err instanceof Type)`. Найближчий до обробника фільтр — найвнутрішній `catch`.

**2. Як перекладач.** Код говорить мовою предметної області (`EntityNotFoundError`, `BusinessRuleError`), клієнт — мовою HTTP (404, 422). Фільтр — словник між ними. Нове правило мапінгу — один рядок у словнику, а не правки в десятках обробників.

**3. Як контракт API.** Формат помилок — така сама частина API, як формат успішних відповідей. Глобальний фільтр гарантує, що кожна помилка, звідки б вона не прийшла (guard, pipe, 404 маршрутизатора), має однакову форму, яку клієнт може розібрати.

**4. Як межа безпеки.** Усе, що не є очікуваним `HttpException`, зупиняється на фільтрі: клієнт отримує загальне 500, а деталі (стек, SQL, шляхи файлів) ідуть лише в лог. Фільтр, що бездумно віддає `exception.message` для будь-якої помилки, цю межу руйнує.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| `throw new Error("Not found")` в обробнику | клієнт отримує 500 | `throw new NotFoundException()` або доменна помилка + фільтр |
| `@Catch()` фільтр віддає `exception.message` для всього | у відповідь витікають деталі внутрішніх помилок | для не-`HttpException` — загальне повідомлення, деталі в лог |
| фільтр нічого не відправив | запит зависає | завжди `res.status().json()` / `httpAdapter.reply()` |
| catch-all `APP_FILTER` оголошено останнім | специфічні глобальні фільтри ніколи не спрацьовують | catch-all першим у списку |
| `@UseFilters` для помилок middleware чи 404 | фільтр не викликається | глобальний фільтр |
| `res.json()` у фільтрі з Fastify | `TypeError` | `HttpAdapterHost` + `httpAdapter.reply()` |
| `new MyFilter()` для нащадка `BaseExceptionFilter` на методі | немає HTTP-адаптера, падіння | передати клас: `@UseFilters(MyFilter)` |
| `new HttpException(err, 500)` з `Error` | тіло — стандартне, деталі `err` втрачено для логів | `{ cause: err }` в опціях |
| розбір `message` на клієнті, щоб відрізнити помилки | ламається при зміні тексту | `errorCode` |
| `void promise` без `catch` в обробнику | помилка не потрапляє у фільтр, `unhandledRejection` | `await` або власна обробка |

## Шпаргалка

```ts
throw new NotFoundException("User not found", { cause: err, errorCode: "USER_NOT_FOUND", description: "Missing" });
throw new HttpException({ any: "body" }, HttpStatus.PAYMENT_REQUIRED);

@Catch(HttpException, DomainError)
export class ApiErrorFilter implements ExceptionFilter {
  constructor(private readonly adapterHost: HttpAdapterHost) {}
  catch(exception: HttpException | DomainError, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    this.adapterHost.httpAdapter.reply(ctx.getResponse(), body, status);
  }
}

@Catch()
export class ReportingFilter extends BaseExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    report(exception);
    super.catch(exception, host);
  }
}

@UseFilters(ApiErrorFilter)
{ provide: APP_FILTER, useClass: CatchAllFilter }
{ provide: APP_FILTER, useClass: SpecificFilter }
app.useGlobalFilters(new ReportingFilter(app.get(HttpAdapterHost).httpAdapter));
```

Вибір фільтра: метод → контролер → глобальні; у межах рівня — з кінця списку; виконується перший, чий `@Catch` збігся.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що поверне сервер? Тіло-об'єкт містить власний `statusCode`.

```ts
import { Controller, Get, HttpException, HttpStatus, Module } from "@nestjs/common";

@Controller()
class AppController {
  @Get()
  get() {
    throw new HttpException({ statusCode: 200, message: "All good?" }, HttpStatus.BAD_REQUEST);
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /
```

**2.** Що надрукує програма?

```ts
import { BadRequestException, HttpException, NotFoundException } from "@nestjs/common";

const a = new NotFoundException();
const b = new BadRequestException("Name is required");
const c = new BadRequestException({ fields: ["name"] });
const d = new HttpException("Teapot", 418);

for (const e of [a, b, c, d]) {
  console.log(e.getStatus(), JSON.stringify(e.getResponse()), "|", e.message, "|", e.name);
}
```

**3.** Що поверне сервер? Як `response` передано екземпляр `Error`.

```ts
import { Controller, Get, HttpException, HttpStatus, Module } from "@nestjs/common";

@Controller()
class AppController {
  @Get()
  get() {
    const dbError = new Error("relation \"users\" does not exist");
    throw new HttpException(dbError, HttpStatus.INTERNAL_SERVER_ERROR);
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /
```

**4.** Що поверне сервер? Обробник кидає `null`.

```ts
import { Controller, Get, Module } from "@nestjs/common";

@Controller()
class AppController {
  @Get()
  get() {
    throw null;
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /
```

**5.** Що поверне сервер? Власний клас помилки має поле `status`, але не успадковує `HttpException`.

```ts
import { Controller, Get, Module } from "@nestjs/common";

class NotAllowedError extends Error {
  readonly status = 403;
}

@Controller()
class AppController {
  @Get()
  get() {
    throw new NotAllowedError("You shall not pass");
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /
```

**6.** Що поверне сервер? Власний виняток успадковує `NotFoundException`, а фільтр ловить `NotFoundException`.

```ts
import { ArgumentsHost, Catch, Controller, ExceptionFilter, Get, Module, NotFoundException, UseFilters } from "@nestjs/common";
import type { Response } from "express";

class UserNotFoundException extends NotFoundException {
  constructor(id: string) {
    super(`User ${id} not found`);
  }
}

@Catch(NotFoundException)
class NotFoundFilter implements ExceptionFilter {
  catch(exception: NotFoundException, host: ArgumentsHost) {
    host.switchToHttp().getResponse<Response>().status(404).json({ type: exception.constructor.name, message: exception.message });
  }
}

@Controller("users")
@UseFilters(NotFoundFilter)
class UsersController {
  @Get(":id")
  findOne() {
    throw new UserNotFoundException("42");
  }
}

@Module({ controllers: [UsersController] })
class AppModule {}
```

```http
GET /users/42
```

**7.** Що поверне сервер? `errorCode` і власний виняток з об'єктом-тілом.

```ts
import { Controller, Get, HttpException, HttpStatus, Module } from "@nestjs/common";

@Controller()
class AppController {
  @Get("string")
  string() {
    throw new HttpException("Account suspended", HttpStatus.FORBIDDEN, { errorCode: "ACCOUNT_SUSPENDED" });
  }

  @Get("object")
  object() {
    throw new HttpException({ message: "Account suspended" }, HttpStatus.FORBIDDEN, { errorCode: "ACCOUNT_SUSPENDED" });
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /string
GET /object
```

**8.** Що станеться при компіляції?

```ts
import { ArgumentsHost, Catch, ExceptionFilter } from "@nestjs/common";

@Catch()
class AllFilter implements ExceptionFilter {
  handle(exception: unknown, host: ArgumentsHost) {
    console.log(exception);
  }
}
```

**9.** Що поверне сервер? Помилка в асинхронному обробнику з `try/finally`.

```ts
import { Controller, Get, Module, ServiceUnavailableException } from "@nestjs/common";

@Controller()
class AppController {
  @Get()
  async get() {
    try {
      await Promise.reject(new Error("socket hang up"));
      return "ok";
    } catch {
      throw new ServiceUnavailableException("Payments are temporarily unavailable");
    } finally {
      console.log("cleanup");
    }
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /
```

**10.** Що поверне сервер? `HttpException` з опцією `description`.

```ts
import { Controller, Get, HttpException, Module } from "@nestjs/common";

@Controller()
class AppController {
  @Get()
  get() {
    throw new HttpException("Rate limit reached", 429, { description: "Slow down" });
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /
```

**11.** Що станеться при компіляції?

```ts
import { NotFoundException } from "@nestjs/common";

function findUser(id: number) {
  throw new NotFoundException(`User ${id} not found`, 404);
}
```

**12.** Що поверне сервер? Фільтр `@Catch(Error)`.

```ts
import { ArgumentsHost, Catch, Controller, ExceptionFilter, Get, Module, NotFoundException, UseFilters } from "@nestjs/common";
import type { Response } from "express";

@Catch(Error)
class ErrorFilter implements ExceptionFilter {
  catch(exception: Error, host: ArgumentsHost) {
    host.switchToHttp().getResponse<Response>().status(500).json({ filter: "Error", name: exception.name });
  }
}

@Controller()
@UseFilters(ErrorFilter)
class AppController {
  @Get("missing")
  missing() {
    throw new NotFoundException();
  }

  @Get("string")
  string() {
    throw "oops";
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /missing
GET /string
```

**13.** Що поверне сервер? Неіснуючий HTTP-статус.

```ts
import { Controller, Get, HttpException, Module } from "@nestjs/common";

@Controller()
class AppController {
  @Get()
  get() {
    throw new HttpException("Custom failure", 999);
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```req
GET /
```why: Ні Nest, ні Node не перевіряють, що статус стандартний: Node приймає будь-яке тризначне число від 100 до 999. Але проксі, браузери й HTTP-клієнти не знають, що означає 999, і можуть обробити його як помилку мережі. Беріть значення з `HttpStatus`.

**14.** Чому вбудований фільтр відповідає на будь-яку невідому помилку однаковим `{"statusCode":500,"message":"Internal server error"}`, а не показує `error.message`? Як тоді діагностувати проблему?

### Рівень 2. Вибір фільтра

**15.** Що поверне сервер? Два фільтри в одному `@UseFilters`, обидва підходять.

```ts
import { ArgumentsHost, Catch, Controller, ExceptionFilter, Get, HttpException, Module, NotFoundException, UseFilters } from "@nestjs/common";
import type { Response } from "express";

@Catch(HttpException)
class HttpFilter implements ExceptionFilter {
  catch(exception: HttpException, host: ArgumentsHost) {
    host.switchToHttp().getResponse<Response>().status(exception.getStatus()).json({ by: "HttpFilter" });
  }
}

@Catch(NotFoundException)
class NotFoundFilter implements ExceptionFilter {
  catch(exception: NotFoundException, host: ArgumentsHost) {
    host.switchToHttp().getResponse<Response>().status(404).json({ by: "NotFoundFilter" });
  }
}

@Controller()
class AppController {
  @Get("a")
  @UseFilters(HttpFilter, NotFoundFilter)
  a() {
    throw new NotFoundException();
  }

  @Get("b")
  @UseFilters(NotFoundFilter, HttpFilter)
  b() {
    throw new NotFoundException();
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /a
GET /b
```

**16.** Що поверне сервер? Catch-all `APP_FILTER` оголошено останнім.

```ts
import { ArgumentsHost, Catch, Controller, ExceptionFilter, Get, Module, NotFoundException } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import type { Response } from "express";

@Catch(NotFoundException)
class NotFoundFilter implements ExceptionFilter {
  catch(exception: NotFoundException, host: ArgumentsHost) {
    host.switchToHttp().getResponse<Response>().status(404).json({ filter: "not-found" });
  }
}

@Catch()
class CatchAllFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    host.switchToHttp().getResponse<Response>().status(500).json({ filter: "catch-all" });
  }
}

@Controller()
class AppController {
  @Get("missing")
  missing() {
    throw new NotFoundException();
  }
}

@Module({
  controllers: [AppController],
  providers: [
    { provide: APP_FILTER, useClass: NotFoundFilter },
    { provide: APP_FILTER, useClass: CatchAllFilter },
  ],
})
class AppModule {}
```

```http
GET /missing
```

**17.** Що поверне сервер? Помилка валідації і фільтр на контролері.

```ts
import { ArgumentsHost, BadRequestException, Body, Catch, Controller, ExceptionFilter, Module, Post, UseFilters, ValidationPipe } from "@nestjs/common";
import { IsEmail } from "class-validator";
import type { Response } from "express";

class SubscribeDto {
  @IsEmail()
  email: string;
}

@Catch(BadRequestException)
class ValidationFilter implements ExceptionFilter {
  catch(exception: BadRequestException, host: ArgumentsHost) {
    const body = exception.getResponse() as { message: string[] };
    host.switchToHttp().getResponse<Response>().status(422).json({ errors: body.message });
  }
}

@Controller("newsletter")
@UseFilters(ValidationFilter)
class NewsletterController {
  @Post()
  subscribe(@Body(new ValidationPipe()) dto: SubscribeDto) {
    return { subscribed: dto.email };
  }
}

@Module({ controllers: [NewsletterController] })
class AppModule {}
```

```http
POST /newsletter {"email":"ann@example.com"}
POST /newsletter {"email":"nope"}
```

**18.** Що поверне сервер? Фільтр перекидає виняток далі.

```ts
import { ArgumentsHost, Catch, Controller, ExceptionFilter, Get, HttpException, Module, NotFoundException, UseFilters } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import type { Response } from "express";

@Catch(HttpException)
class RethrowFilter implements ExceptionFilter {
  catch(exception: HttpException) {
    console.log("method filter, rethrowing");
    throw exception;
  }
}

@Catch()
class GlobalFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    console.log("global filter");
    host.switchToHttp().getResponse<Response>().status(418).json({ by: "global" });
  }
}

@Controller()
class AppController {
  @Get()
  @UseFilters(RethrowFilter)
  get() {
    throw new NotFoundException();
  }
}

@Module({ controllers: [AppController], providers: [{ provide: APP_FILTER, useClass: GlobalFilter }] })
class AppModule {}
```

```http
GET /
```

**19.** Що надрукує програма? Глобальні фільтри з `useGlobalFilters` і `APP_FILTER` ловлять той самий тип.

```ts
import { ArgumentsHost, Catch, Controller, ExceptionFilter, Get, HttpException, Module } from "@nestjs/common";
import { APP_FILTER, NestFactory } from "@nestjs/core";
import type { Response } from "express";

@Catch(HttpException)
class ProviderFilter implements ExceptionFilter {
  catch(exception: HttpException, host: ArgumentsHost) {
    host.switchToHttp().getResponse<Response>().status(exception.getStatus()).json({ by: "APP_FILTER" });
  }
}

@Catch(HttpException)
class InstanceFilter implements ExceptionFilter {
  catch(exception: HttpException, host: ArgumentsHost) {
    host.switchToHttp().getResponse<Response>().status(exception.getStatus()).json({ by: "useGlobalFilters" });
  }
}

@Controller()
class AppController {
  @Get()
  get() {
    throw new HttpException("x", 400);
  }
}

@Module({ controllers: [AppController], providers: [{ provide: APP_FILTER, useClass: ProviderFilter }] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
app.useGlobalFilters(new InstanceFilter());
await app.listen(3000);
```

```http
GET /
```

**20.** Що поверне сервер? Фільтр на контролері і виняток з middleware.

```ts
import { ArgumentsHost, Catch, Controller, ExceptionFilter, Get, HttpException, MiddlewareConsumer, Module, NestModule, UnauthorizedException, UseFilters } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

function requireKey(req: Request, res: Response, next: NextFunction) {
  if (!req.headers["x-key"]) {
    throw new UnauthorizedException();
  }
  next();
}

@Catch(HttpException)
class PrettyFilter implements ExceptionFilter {
  catch(exception: HttpException, host: ArgumentsHost) {
    host.switchToHttp().getResponse<Response>().status(exception.getStatus()).json({ pretty: true });
  }
}

@Controller("data")
@UseFilters(PrettyFilter)
class DataController {
  @Get()
  get() {
    throw new HttpException("x", 409);
  }
}

@Module({ controllers: [DataController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(requireKey).forRoutes("{*path}");
  }
}
```

```http
GET /data
GET /data
x-key: 1
```

**21.** Що надрукує програма? Фільтр з DI рахує помилки.

```ts
import { ArgumentsHost, Catch, Controller, ExceptionFilter, Get, HttpException, Injectable, Module } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import type { Response } from "express";

@Injectable()
class ErrorStats {
  readonly counts = new Map<number, number>();
  hit(status: number) {
    this.counts.set(status, (this.counts.get(status) ?? 0) + 1);
  }
}

@Catch(HttpException)
class StatsFilter implements ExceptionFilter {
  constructor(private readonly stats: ErrorStats) {}
  catch(exception: HttpException, host: ArgumentsHost) {
    const status = exception.getStatus();
    this.stats.hit(status);
    host.switchToHttp().getResponse<Response>().status(status).json({ status });
  }
}

@Controller()
class AppController {
  constructor(private readonly stats: ErrorStats) {}

  @Get("fail/:code")
  fail() {
    throw new HttpException("x", 400);
  }

  @Get("stats")
  getStats() {
    return Object.fromEntries(this.stats.counts);
  }
}

@Module({ controllers: [AppController], providers: [ErrorStats, { provide: APP_FILTER, useClass: StatsFilter }] })
class AppModule {}
```

```http
GET /fail/1
GET /fail/2
GET /nowhere
GET /stats
```

**22.** Що поверне сервер? Interceptor перетворює помилку, а фільтр ловить лише `BadGatewayException`.

```ts
import { ArgumentsHost, BadGatewayException, CallHandler, Catch, Controller, ExceptionFilter, ExecutionContext, Get, Injectable, Module, NestInterceptor, UseFilters, UseInterceptors } from "@nestjs/common";
import type { Response } from "express";
import { Observable, catchError, throwError } from "rxjs";

@Injectable()
class UpstreamInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(catchError(() => throwError(() => new BadGatewayException())));
  }
}

@Catch(BadGatewayException)
class GatewayFilter implements ExceptionFilter {
  catch(exception: BadGatewayException, host: ArgumentsHost) {
    host.switchToHttp().getResponse<Response>().status(502).json({ retryAfter: 30 });
  }
}

@Controller()
@UseFilters(GatewayFilter)
@UseInterceptors(UpstreamInterceptor)
class AppController {
  @Get()
  get() {
    throw new Error("ECONNRESET");
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /
```

**23.** Що поверне сервер? Один фільтр на кілька типів.

```ts
import { ArgumentsHost, Catch, Controller, ExceptionFilter, Get, Module, UseFilters } from "@nestjs/common";
import type { Response } from "express";

@Catch(TypeError, RangeError)
class ProgrammingErrorFilter implements ExceptionFilter {
  catch(exception: TypeError | RangeError, host: ArgumentsHost) {
    host.switchToHttp().getResponse<Response>().status(500).json({ bug: exception.constructor.name });
  }
}

@Controller()
@UseFilters(ProgrammingErrorFilter)
class AppController {
  @Get("type")
  type() {
    return (undefined as unknown as { x: number }).x;
  }

  @Get("range")
  range() {
    return new Array(-1);
  }

  @Get("syntax")
  syntax() {
    return JSON.parse("{");
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /type
GET /range
GET /syntax
```

**24.** Що поверне сервер? Асинхронний pipe кидає виняток, а фільтр стоїть на методі.

```ts
import { ArgumentsHost, Catch, Controller, ExceptionFilter, Get, Injectable, Module, NotFoundException, Param, PipeTransform, UseFilters } from "@nestjs/common";
import type { Response } from "express";

@Injectable()
class UserByIdPipe implements PipeTransform<string, Promise<{ id: string }>> {
  async transform(id: string) {
    await new Promise((resolve) => setTimeout(resolve, 5));
    if (id !== "1") {
      throw new NotFoundException(`User ${id} not found`);
    }
    return { id };
  }
}

@Catch(NotFoundException)
class FriendlyNotFoundFilter implements ExceptionFilter {
  catch(exception: NotFoundException, host: ArgumentsHost) {
    host.switchToHttp().getResponse<Response>().status(404).json({ hint: "Check the id", detail: exception.message });
  }
}

@Controller("users")
class UsersController {
  @Get(":id")
  @UseFilters(FriendlyNotFoundFilter)
  findOne(@Param("id", UserByIdPipe) user: { id: string }) {
    return user;
  }
}

@Module({ controllers: [UsersController] })
class AppModule {}
```

```http
GET /users/1
GET /users/2
```

**25.** Що поверне сервер? Асинхронний фільтр.

```ts
import { ArgumentsHost, Catch, Controller, ExceptionFilter, Get, HttpException, Module, UseFilters } from "@nestjs/common";
import type { Response } from "express";

@Catch(HttpException)
class AsyncFilter implements ExceptionFilter {
  async catch(exception: HttpException, host: ArgumentsHost) {
    await new Promise((resolve) => setTimeout(resolve, 10));
    host.switchToHttp().getResponse<Response>().status(exception.getStatus()).json({ delayed: true });
  }
}

@Controller()
@UseFilters(AsyncFilter)
class AppController {
  @Get()
  get() {
    throw new HttpException("x", 409);
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /
```

**26.** Коли кидати `HttpException` (і його нащадків) прямо з коду, а коли — власні доменні помилки, які перекладає фільтр?

**27.** Чому в Nest виконується лише один exception filter, а не ланцюжок, як guards чи interceptors? Як поєднати логування всіх помилок і різні формати відповідей для різних контролерів?

### Рівень 3. Логи, `BaseExceptionFilter` і контекст

**28.** Що станеться? Нащадок `BaseExceptionFilter` створено через `new` у `useGlobalFilters` без адаптера.

```ts
import { ArgumentsHost, Catch, Controller, Get, Module, NotFoundException } from "@nestjs/common";
import { BaseExceptionFilter, NestFactory } from "@nestjs/core";

@Catch()
class LoggingFilter extends BaseExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    console.log("caught", (exception as Error).constructor.name);
    super.catch(exception, host);
  }
}

@Controller()
class AppController {
  @Get()
  get() {
    throw new NotFoundException();
  }
}

@Module({ controllers: [AppController] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
app.useGlobalFilters(new LoggingFilter());
await app.listen(3000);
```

```http
GET /
```

**29.** Що поверне сервер? Той самий фільтр, але з HTTP-адаптером.

```ts
import { ArgumentsHost, Catch, Controller, Get, Module, NotFoundException } from "@nestjs/common";
import { BaseExceptionFilter, HttpAdapterHost, NestFactory } from "@nestjs/core";

@Catch()
class LoggingFilter extends BaseExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    console.log("caught", (exception as Error).constructor.name);
    super.catch(exception, host);
  }
}

@Controller()
class AppController {
  @Get()
  get() {
    throw new NotFoundException();
  }
}

@Module({ controllers: [AppController] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
app.useGlobalFilters(new LoggingFilter(app.get(HttpAdapterHost).httpAdapter));
await app.listen(3000);
```

```http
GET /
```

**30.** Що надрукує програма? Фільтр логує `cause`.

```ts
import { ArgumentsHost, Catch, ConflictException, Controller, ExceptionFilter, Get, HttpException, Module } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import type { Response } from "express";

@Catch(HttpException)
class CauseLoggingFilter implements ExceptionFilter {
  catch(exception: HttpException, host: ArgumentsHost) {
    if (exception.cause instanceof Error) {
      console.log("caused by:", exception.cause.message);
    }
    host.switchToHttp().getResponse<Response>().status(exception.getStatus()).json(exception.getResponse());
  }
}

@Controller()
class AppController {
  @Get()
  get() {
    try {
      throw new Error("duplicate key (email)=(ann@example.com)");
    } catch (err) {
      throw new ConflictException("Email is already registered", { cause: err });
    }
  }
}

@Module({ controllers: [AppController], providers: [{ provide: APP_FILTER, useClass: CauseLoggingFilter }] })
class AppModule {}
```

```http
GET /
```

**31.** Що поверне сервер? Обробник з `@Res()` уже відправив відповідь, а потім кинув виняток.

```ts
import { Controller, Get, Module, Res } from "@nestjs/common";
import type { Response } from "express";

@Controller()
class AppController {
  @Get()
  get(@Res() res: Response) {
    res.status(200).json({ sent: true });
    throw new Error("too late");
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /
```

**32.** Що надрукує програма? Фільтр дивиться на `ArgumentsHost`.

```ts
import { ArgumentsHost, Catch, Controller, ExceptionFilter, Get, HttpException, Module, UseFilters } from "@nestjs/common";
import type { Response } from "express";

@Catch(HttpException)
class InspectFilter implements ExceptionFilter {
  catch(exception: HttpException, host: ArgumentsHost) {
    console.log(host.getType(), host.getArgs().length, typeof host.getArgByIndex(2));
    host.switchToHttp().getResponse<Response>().status(exception.getStatus()).json({ ok: false });
  }
}

@Controller()
@UseFilters(InspectFilter)
class AppController {
  @Get()
  get() {
    throw new HttpException("x", 400);
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /
```

**33.** Що поверне сервер? Фільтр використовує `errorCode` винятку.

```ts
import { ArgumentsHost, BadRequestException, Catch, Controller, ExceptionFilter, Get, HttpException, Module } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import type { Response } from "express";

@Catch(HttpException)
class CodeFilter implements ExceptionFilter {
  catch(exception: HttpException, host: ArgumentsHost) {
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(exception.getStatus())
      .json({ code: exception.errorCode ?? `HTTP_${exception.getStatus()}` });
  }
}

@Controller()
class AppController {
  @Get("weak")
  weak() {
    throw new BadRequestException("Password is too weak", { errorCode: "WEAK_PASSWORD" });
  }

  @Get("plain")
  plain() {
    throw new BadRequestException();
  }
}

@Module({ controllers: [AppController], providers: [{ provide: APP_FILTER, useClass: CodeFilter }] })
class AppModule {}
```

```http
GET /weak
GET /plain
```

**34.** Що надрукує програма? Фільтр сам кидає помилку.

```ts
import { ArgumentsHost, Catch, Controller, ExceptionFilter, Get, HttpException, Module } from "@nestjs/common";
import { APP_FILTER, NestFactory } from "@nestjs/core";

@Catch(HttpException)
class BuggyFilter implements ExceptionFilter {
  catch(exception: HttpException, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse() as { send(body: string): void };
    (res as unknown as { jsonn(body: unknown): void }).jsonn({ broken: true });
  }
}

@Controller()
class AppController {
  @Get()
  get() {
    throw new HttpException("x", 400);
  }
}

@Module({ controllers: [AppController], providers: [{ provide: APP_FILTER, useClass: BuggyFilter }] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: ["error"] });
await app.listen(3000);
```

```http
GET /
```

**35.** Що поверне сервер? Глобальний фільтр обирає формат за заголовком `Accept`.

```ts
import { ArgumentsHost, Catch, Controller, ExceptionFilter, Get, HttpException, Module } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import type { Request, Response } from "express";

@Catch(HttpException)
class NegotiatingFilter implements ExceptionFilter {
  catch(exception: HttpException, host: ArgumentsHost) {
    const req = host.switchToHttp().getRequest<Request>();
    const res = host.switchToHttp().getResponse<Response>();
    res.status(exception.getStatus());
    if (req.accepts(["json", "html"]) === "html") {
      res.type("html").send(`<h1>${exception.getStatus()}</h1>`);
      return;
    }
    res.json({ status: exception.getStatus() });
  }
}

@Controller()
class AppController {
  @Get()
  get() {
    return "ok";
  }
}

@Module({ controllers: [AppController], providers: [{ provide: APP_FILTER, useClass: NegotiatingFilter }] })
class AppModule {}
```

```http
GET /missing
Accept: text/html
GET /missing
Accept: application/json
GET /missing
```

**36.** Що надрукує програма? `useGlobalFilters` з фільтром для `HttpException` і помилка guard.

```ts
import { ArgumentsHost, CanActivate, Catch, Controller, ExceptionFilter, Get, HttpException, Injectable, Module, UseGuards } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { Response } from "express";

@Injectable()
class TokenGuard implements CanActivate {
  canActivate(): boolean {
    return false;
  }
}

@Catch(HttpException)
class EnvelopeFilter implements ExceptionFilter {
  catch(exception: HttpException, host: ArgumentsHost) {
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(exception.getStatus())
      .json({ success: false, error: { status: exception.getStatus(), message: exception.message } });
  }
}

@Controller()
@UseGuards(TokenGuard)
class AppController {
  @Get()
  get() {
    return "ok";
  }
}

@Module({ controllers: [AppController] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
app.useGlobalFilters(new EnvelopeFilter());
await app.listen(3000);
```

```http
GET /
```

**37.** Що поверне сервер? Помилка в interceptor після обробника.

```ts
import { ArgumentsHost, CallHandler, Catch, Controller, ExceptionFilter, ExecutionContext, Get, Injectable, Module, NestInterceptor, UseFilters, UseInterceptors } from "@nestjs/common";
import type { Response } from "express";
import { Observable, map } from "rxjs";

@Injectable()
class StrictInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      map((value) => {
        if (value === undefined) {
          throw new TypeError("Handler returned nothing");
        }
        return value;
      }),
    );
  }
}

@Catch(TypeError)
class TypeErrorFilter implements ExceptionFilter {
  catch(exception: TypeError, host: ArgumentsHost) {
    host.switchToHttp().getResponse<Response>().status(500).json({ bug: exception.message });
  }
}

@Controller()
@UseFilters(TypeErrorFilter)
@UseInterceptors(StrictInterceptor)
class AppController {
  @Get("ok")
  ok() {
    return "ok";
  }

  @Get("empty")
  empty() {}
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /ok
GET /empty
```

**38.** Як зробити, щоб `HttpException` (наприклад, 404 і 401) теж потрапляли в логи, якщо вбудований фільтр їх свідомо не логує? Що варто логувати, а що ні?

### Рівень 4. Практика

**39.** Напишіть глобальний фільтр `ApiErrorFilter` з єдиним форматом помилок `{ error: { status, code, message } }`: для `HttpException` — статус винятку, `code` = `errorCode` або `HTTP_<status>`, `message` = повідомлення (для масиву повідомлень валідації — перше); для будь-чого іншого — 500, `INTERNAL`, `"Something went wrong"`. Маршрути: `GET /a` кидає `NotFoundException("No such item")`, `GET /b` кидає `TypeError`, `POST /c` з `ValidationPipe` і DTO `{ @IsInt() qty }`.

**40.** Напишіть фільтр `DbErrorFilter` для помилок бази даних: клас `DbError extends Error` з полем `code`; `"P2002"` (порушення унікальності) → 409 `{ message: "Already exists" }`, `"P2025"` (запис не знайдено) → 404 `{ message: "Not found" }`, інші коди → 500 `{ message: "Database error" }`. Сервіс `UsersService` кидає ці помилки залежно від `id`: `dup` → P2002, `gone` → P2025, решта → P1001.

**41.** Напишіть фільтр `ProblemDetailsFilter` у форматі RFC 9457 для `HttpException`: заголовок `content-type: application/problem+json`, тіло `{ type: "about:blank", title, status, detail, instance }`, де `title` — назва статусу з `http.STATUS_CODES`, `detail` — `exception.message`, `instance` — `originalUrl`. Маршрут `GET /orders/:id` кидає `NotFoundException("Order 7 does not exist")`.

**42.** Напишіть `ValidationErrorsFilter`, який перетворює помилки `ValidationPipe` на 422 з тілом `{ errors: { <поле>: [повідомлення] } }`. Підказка: створіть `ValidationPipe` з `exceptionFactory`, що кидає власний `ValidationFailedException` з масивом `ValidationError`, а фільтр ловить саме його. DTO `SignupDto`: `@IsEmail() email`, `@MinLength(8) password`.

**43.** Напишіть глобальний фільтр на основі `BaseExceptionFilter`, який додає до **кожної** відповіді з помилкою заголовок `x-request-id` (з вхідного заголовка або `"none"`) і для помилок 5xx друкує `error <id> <ClassName>`, лишаючи тіло відповіді стандартним. Маршрути: `GET /bad` кидає `BadRequestException`, `GET /crash` кидає `RangeError`.

**44.** Створіть ієрархію винятків для платежів: базовий `PaymentException extends HttpException`, від нього `CardDeclinedException(reason)` (402, тіло `{ code: "CARD_DECLINED", reason }`) і `PaymentProviderDownException` (503, тіло `{ code: "PROVIDER_DOWN" }`). Додайте фільтр `PaymentsFilter` на контролер, який до тіла будь-якого `PaymentException` додає поле `supportUrl: "/help/payments"`. Маршрути: `POST /payments/declined`, `POST /payments/down`, `POST /payments/other` (кидає `BadRequestException`).

**45.** Напишіть платформонезалежний глобальний фільтр `NotFoundJsonFilter`, що ловить лише `NotFoundException` і через `HttpAdapterHost` відповідає `{ statusCode: 404, message: "Route or resource not found", path }`. Перевірте на неіснуючому маршруті і на `GET /items/9`, що кидає `NotFoundException("Item 9")`.

**46.** Напишіть глобальний фільтр `MetricsFilter` (через `BaseExceptionFilter`), який рахує помилки за класами статусів (`4xx`, `5xx`) у сервісі `ErrorMetrics`, лишаючи стандартні відповіді. Маршрут `GET /metrics` повертає лічильники. Перевірте послідовністю: неіснуючий маршрут, `GET /boom` (кидає `Error`), `GET /forbidden` (кидає `ForbiddenException`), `GET /metrics`.

**47.** Напишіть глобальний фільтр `EnvAwareFilter`, що для невідомих помилок у середовищі `development` віддає 500 з `{ message, stack: true }` (де `message` — повідомлення помилки), а в `production` — загальне `{ message: "Internal server error" }`; `HttpException` обробляються стандартно (через `BaseExceptionFilter`). Середовище бере з провайдера `AppConfig` (`{ env }`). Перевірте на двох застосунках з різними `env` у циклі, маршрут `GET /crash` кидає `Error("pool exhausted")`, `GET /missing` — `NotFoundException`.

**48.** Напишіть фільтр `UpstreamTimeoutFilter`, що ловить `TimeoutError` з RxJS (наприклад, від `firstValueFrom(source.pipe(timeout(...)))` у сервісі) і відповідає 504 `{ message: "Upstream did not respond in time" }`. Сервіс `QuotesService.fetch()` звертається до «повільного джерела» `timer(100)` з тайм-аутом 20 мс.

**49.** Ви проєктуєте обробку помилок для нового API. Опишіть шари: які винятки кидає домен, які — контролери, які фільтри зареєструєте і в якому порядку, що потрапляє в лог і що бачить клієнт.

**50.** Як протестувати exception filter юніт-тестом?

### Відповіді

1. Результат:

   ```text
   GET /
   → 400 {"statusCode":200,"message":"All good?"}
   ```
   Статус відповіді завжди береться з другого аргументу. Об'єкт з першого аргументу відправляється як є, тому поле `statusCode` у тілі може суперечити реальному статусу — тримайте їх узгодженими.

2. Результат:

   ```text
   ▶ 404 {"message":"Not Found","statusCode":404} | Not Found | NotFoundException
   ▶ 400 {"message":"Name is required","error":"Bad Request","statusCode":400} | Name is required | BadRequestException
   ▶ 400 {"fields":["name"]} | Bad Request Exception | BadRequestException
   ▶ 418 "Teapot" | Teapot | HttpException
   ```

3. Результат:

   ```text
   GET /
   → 500 {"statusCode":500,"message":"Internal Server Error"}
   ```

4. Результат:

   ```text
   GET /
   → 500 {"statusCode":500,"message":"Internal server error"}
   ```

5. Результат:

   ```text
   GET /
   → 500 {"statusCode":500,"message":"Internal server error"}
   ```
   Вбудований фільтр розпізнає лише `HttpException` і повний «підпис» `http-errors` (`statusCode` = `status` і булеве `expose`). Одного поля `status` недостатньо, тож це невідома помилка і 500.

6. Результат:

   ```text
   GET /users/42
   → 404 {"type":"UserNotFoundException","message":"User 42 not found"}
   ```
   `@Catch` перевіряє `instanceof`, тому фільтр для базового класу ловить і всіх нащадків. Це і є головна користь ієрархії винятків.

7. Результат:

   ```text
   GET /string
   → 403 {"statusCode":403,"message":"Account suspended","errorCode":"ACCOUNT_SUSPENDED"}
   GET /object
   → 403 {"message":"Account suspended"}
   ```
   Вбудований фільтр додає `errorCode` лише тоді, коли сам будує стандартне тіло з рядка. Об'єкт-тіло він відправляє як є, тож `errorCode` треба покласти в об'єкт самостійно (або обробити у власному фільтрі через `exception.errorCode`).

8. `✗ рядок 4, TS2420: Class 'AllFilter' incorrectly implements interface 'ExceptionFilter<any>'.`

9. Результат:

   ```text
   GET /
   ▶ cleanup
   → 503 {"message":"Payments are temporarily unavailable","error":"Service Unavailable","statusCode":503}
   ```

10. Результат:

   ```text
   GET /
   → 429 {"statusCode":429,"message":"Rate limit reached"}
   ```
   Базовий `HttpException` з рядком будує лише `{ statusCode, message }`, а поле `error` з `description` додають тільки вбудовані нащадки (`BadRequestException` тощо). У `HttpException` опис зберігається, але в тіло не потрапляє.

11. `✗ рядок 4, TS2345: Argument of type '404' is not assignable to parameter of type 'string | HttpExceptionOptions | undefined'.`. Статус у вбудованих винятках уже зашитий у клас, і другий аргумент — це об'єкт опцій `{ cause, description, errorCode }` або рядок-опис. Число туди передати не можна.

12. Результат:

   ```text
   GET /missing
   → 500 {"filter":"Error","name":"NotFoundException"}
   GET /string
   → 500 {"statusCode":500,"message":"Internal server error"}
   ```
   `HttpException` успадковує `Error`, тож `@Catch(Error)` ловить і всі HTTP-винятки — і віддає 500 замість 404. Рядок `"oops"` не є `Error`, його фільтр пропустив. Щоб ловити «усе, крім HTTP», перевіряйте `instanceof HttpException` усередині catch-all фільтра.

13. Нічого не виводить

14. Повідомлення непередбачених помилок часто містять внутрішні деталі: SQL-запити й назви таблиць, шляхи файлів, адреси сервісів, іноді секрети з рядків підключення. Віддати їх клієнту — витік інформації, корисний атакувальнику. Тому межа проста: `HttpException` — свідомо сформульована помилка для клієнта, все інше — збій, про який клієнту достатньо знати, що він стався. Діагностують за логами: вбудований фільтр пише невідомі помилки з контекстом `ExceptionsHandler` і стеком; власний фільтр може додати id запиту, користувача, `cause`, відправити помилку в систему моніторингу, а клієнту повернути той самий id, щоб підтримка знайшла запис у логах.

15. Результат:

   ```text
   GET /a
   → 404 {"by":"NotFoundFilter"}
   GET /b
   → 404 {"by":"HttpFilter"}
   ```

16. Результат:

   ```text
   GET /missing
   → 500 {"filter":"catch-all"}
   ```
   Глобальні фільтри перевіряються з кінця, тож catch-all зголосився першим і забрав навіть `NotFoundException` — до того ж з неправильним статусом 500. Catch-all має стояти в списку першим.

17. Результат:

   ```text
   POST /newsletter {"email":"ann@example.com"}
   → 201 {"subscribed":"ann@example.com"}
   POST /newsletter {"email":"nope"}
   → 422 {"errors":["email must be an email"]}
   ```

18. Результат:

   ```text
   GET /
   ▶ method filter, rethrowing
   ▶ global filter
   → 418 {"by":"global"}
   ```
   Для одного винятку обирається один фільтр. Але помилка, кинута з самого фільтра методу, виходить за межі обробника, і зовнішній шар винятків обробляє її глобальними фільтрами як новий виняток. Перекидання працює, проте це неявна поведінка; явний спосіб «делегувати стандартну обробку» — успадкувати `BaseExceptionFilter` і викликати `super.catch()`.

19. Результат:

   ```text
   GET /
   → 400 {"by":"useGlobalFilters"}
   ```
   Глобальні фільтри перевіряються з кінця списку, а `useGlobalFilters` дописує свої після `APP_FILTER`, зареєстрованих під час `NestFactory.create()`. Тому фільтр з `useGlobalFilters` має пріоритет.

20. Результат:

   ```text
   GET /data
   → 401 {"message":"Unauthorized","statusCode":401}
   GET /data
   x-key: 1
   → 409 {"pretty":true}
   ```

21. Результат:

   ```text
   GET /fail/1
   → 400 {"status":400}
   GET /fail/2
   → 400 {"status":400}
   GET /nowhere
   → 404 {"status":404}
   GET /stats
   → 200 {"400":2,"404":1}
   ```

22. Результат:

   ```text
   GET /
   → 502 {"retryAfter":30}
   ```
   Фільтр отримує те, що вийшло з interceptors, а не первинну помилку. Interceptor замінив `Error` на `BadGatewayException`, тож спрацював фільтр для 502.

23. Результат:

   ```text
   GET /type
   → 500 {"bug":"TypeError"}
   GET /range
   → 500 {"bug":"RangeError"}
   GET /syntax
   → 500 {"statusCode":500,"message":"Internal server error"}
   ```

24. Результат:

   ```text
   GET /users/1
   → 200 {"id":"1"}
   GET /users/2
   → 404 {"hint":"Check the id","detail":"User 2 not found"}
   ```

25. Результат:

   ```text
   GET /
   → 409 {"delayed":true}
   ```
   `catch` може бути асинхронним: Nest не чекає на нього, але відповідь відправляє сам фільтр, тож клієнт отримує її, щойно `Promise` завершиться. Асинхронність корисна, наприклад, щоб дочекатися запису в систему моніторингу.

26. `HttpException` доречний там, де код і так належить HTTP-шару: контролери, guards, pipes, interceptors — помилка стосується саме запиту (немає параметра, невалідний токен, заборонений метод). У сервісах він допустимий у невеликих застосунках, де сервіси викликаються лише з контролерів: так простіше і без зайвого шару. Доменні помилки (`class OrderAlreadyShippedError extends Error`) кращі, коли бізнес-логіку використовують кілька транспортів — HTTP, черги, cron, мікросервіси, GraphQL: сервіс не повинен знати, що таке 409, а для черги «статус 409» взагалі не має сенсу. Тоді мапінг «доменна помилка → статус і формат» живе в одному фільтрі для HTTP і в іншому для RPC, тести сервісів перевіряють доменні помилки, а зміна HTTP-контракту не чіпає бізнес-логіки. Поширений компроміс — ієрархія доменних помилок з машинним кодом, яку один глобальний фільтр перекладає і в статус, і в `errorCode`.

27. Фільтр — це кінцева точка: його задача сформувати відповідь, а відповідь можна відправити лише один раз. Ланцюжок фільтрів означав би кілька спроб відповісти або складні правила «хто відповідає». Тому Nest бере найближчий фільтр, чий `@Catch` підходить (метод → контролер → глобальні, у межах рівня з кінця списку). Щоб логувати все й водночас мати різні формати, логування виносять туди, де помилку бачать незалежно від фільтра: у глобальний interceptor з `tap({ error })` (для помилок усередині обробника) або в базовий клас фільтра — спільний `AppBaseFilter`, від якого успадковуються локальні фільтри й catch-all і який у `catch` спершу логує, а потім будує відповідь. Альтернатива — локальні фільтри перетворюють помилку і викликають `super.catch()` з `BaseExceptionFilter`, де логування реалізовано один раз.

28. Фільтр спрацює для `NotFoundException` (надрукує «caught NotFoundException»), але `super.catch()` не має HTTP-адаптера і впаде з `TypeError: Cannot read properties of undefined (reading 'isHeadersSent')`. Ця помилка вийде у зовнішній шар винятків, де той самий глобальний фільтр отримає її ще раз (друге «caught TypeError») і знову впаде. Далі відповідає вже Express власним обробником: 500 і HTML-сторінка зі стеком викликів — з шляхами до файлів сервера. Виправлення: `new LoggingFilter(app.get(HttpAdapterHost).httpAdapter)` або реєстрація через `APP_FILTER`.

29. Результат:

   ```text
   GET /
   ▶ caught NotFoundException
   → 404 {"message":"Not Found","statusCode":404}
   ```

30. Результат:

   ```text
   GET /
   ▶ caused by: duplicate key (email)=(ann@example.com)
   → 409 {"message":"Email is already registered","error":"Conflict","statusCode":409}
   ```

31. Результат:

   ```text
   GET /
   → 200 {"sent":true}
   ```
   Перед відповіддю вбудований фільтр перевіряє, чи заголовки вже відправлено; якщо так — лише завершує відповідь і не намагається записати 500. Клієнт отримує те, що встиг відправити обробник, а помилка лишається тільки в лозі.

32. Результат:

   ```text
   GET /
   ▶ http 3 function
   → 400 {"ok":false}
   ```
   Для HTTP `ArgumentsHost` тримає `[req, res, next]`: тип `http`, три аргументи, третій — функція. У мікросервісах і WebSocket набір інший, тому фільтр, що обслуговує кілька транспортів, спершу перевіряє `getType()`.

33. Результат:

   ```text
   GET /weak
   → 400 {"code":"WEAK_PASSWORD"}
   GET /plain
   → 400 {"code":"HTTP_400"}
   ```

34. Результат:

   ```text
   GET /
   → 500 {"statusCode":500,"message":"Internal server error"}
   [Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [ExceptionsHandler] TypeError: res.jsonn is not a function
   ```

35. Результат:

   ```text
   GET /missing
   Accept: text/html
   → 404 <h1>404</h1>
   GET /missing
   Accept: application/json
   → 404 {"status":404}
   GET /missing
   → 404 {"status":404}
   ```

36. Результат:

   ```text
   GET /
   → 403 {"success":false,"error":{"status":403,"message":"Forbidden resource"}}
   ```

37. Результат:

   ```text
   GET /ok
   → 200 ok
   GET /empty
   → 500 {"bug":"Handler returned nothing"}
   ```

38. Потрібен власний фільтр: глобальний `@Catch()` через `APP_FILTER`, що успадковує `BaseExceptionFilter`, у `catch` логує і викликає `super.catch(exception, host)` — відповідь лишиться стандартною. Логер впроваджується через DI. Рівень логу варто залежати від статусу: 5xx і невідомі помилки — `error` зі стеком і `cause`; 4xx — `warn` або `debug` без стека, бо це здебільшого помилки клієнтів (невалідні дані, протухлий токен), і масові 404 від сканерів інакше засмітять логи; окремо корисно рахувати 401/403/429 як метрики безпеки. Не логують тіла запитів з паролями й токенами, заголовок `Authorization`, персональні дані — або маскують їх. Кожен запис доповнюють id запиту, методом, шляхом і користувачем, щоб їх можна було зв'язати з рештою логів.

39. Один з розв'язків:

   ```ts
   import { ArgumentsHost, Body, Catch, Controller, ExceptionFilter, Get, HttpException, Module, NotFoundException, Post, ValidationPipe } from "@nestjs/common";
   import { APP_FILTER } from "@nestjs/core";
   import { IsInt } from "class-validator";
   import type { Response } from "express";
   
   class OrderDto {
     @IsInt()
     qty: number;
   }
   
   @Catch()
   class ApiErrorFilter implements ExceptionFilter {
     catch(exception: unknown, host: ArgumentsHost) {
       const res = host.switchToHttp().getResponse<Response>();
       if (exception instanceof HttpException) {
         const status = exception.getStatus();
         const body = exception.getResponse();
         const raw = typeof body === "object" && "message" in body ? (body as { message: unknown }).message : exception.message;
         const message = Array.isArray(raw) ? raw[0] : String(raw);
         res.status(status).json({ error: { status, code: exception.errorCode ?? `HTTP_${status}`, message } });
         return;
       }
       res.status(500).json({ error: { status: 500, code: "INTERNAL", message: "Something went wrong" } });
     }
   }
   
   @Controller()
   class AppController {
     @Get("a")
     a() {
       throw new NotFoundException("No such item");
     }
   
     @Get("b")
     b() {
       throw new TypeError("x is undefined");
     }
   
     @Post("c")
     c(@Body(new ValidationPipe()) dto: OrderDto) {
       return dto;
     }
   }
   
   @Module({ controllers: [AppController], providers: [{ provide: APP_FILTER, useClass: ApiErrorFilter }] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /a
   → 404 {"error":{"status":404,"code":"HTTP_404","message":"No such item"}}
   GET /b
   → 500 {"error":{"status":500,"code":"INTERNAL","message":"Something went wrong"}}
   POST /c {"qty":"two"}
   → 400 {"error":{"status":400,"code":"HTTP_400","message":"qty must be an integer number"}}
   GET /zzz
   → 404 {"error":{"status":404,"code":"HTTP_404","message":"Cannot GET /zzz"}}
   ```

40. Один з розв'язків:

   ```ts
   import { ArgumentsHost, Catch, Controller, ExceptionFilter, Get, Injectable, Module, Param } from "@nestjs/common";
   import { APP_FILTER } from "@nestjs/core";
   import type { Response } from "express";
   
   class DbError extends Error {
     constructor(readonly code: string) {
       super(`Database error ${code}`);
     }
   }
   
   @Catch(DbError)
   class DbErrorFilter implements ExceptionFilter {
     private readonly mapping: Record<string, [number, string]> = {
       P2002: [409, "Already exists"],
       P2025: [404, "Not found"],
     };
   
     catch(exception: DbError, host: ArgumentsHost) {
       const [status, message] = this.mapping[exception.code] ?? [500, "Database error"];
       host.switchToHttp().getResponse<Response>().status(status).json({ message });
     }
   }
   
   @Injectable()
   class UsersService {
     save(id: string) {
       const code = id === "dup" ? "P2002" : id === "gone" ? "P2025" : "P1001";
       throw new DbError(code);
     }
   }
   
   @Controller("users")
   class UsersController {
     constructor(private readonly users: UsersService) {}
   
     @Get(":id/save")
     save(@Param("id") id: string) {
       return this.users.save(id);
     }
   }
   
   @Module({ controllers: [UsersController], providers: [UsersService, { provide: APP_FILTER, useClass: DbErrorFilter }] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /users/dup/save
   → 409 {"message":"Already exists"}
   GET /users/gone/save
   → 404 {"message":"Not found"}
   GET /users/x/save
   → 500 {"message":"Database error"}
   ```

41. Один з розв'язків:

   ```ts
   import { ArgumentsHost, Catch, Controller, ExceptionFilter, Get, HttpException, Module, NotFoundException, Param } from "@nestjs/common";
   import { APP_FILTER } from "@nestjs/core";
   import type { Request, Response } from "express";
   import { STATUS_CODES } from "node:http";
   
   @Catch(HttpException)
   class ProblemDetailsFilter implements ExceptionFilter {
     catch(exception: HttpException, host: ArgumentsHost) {
       const ctx = host.switchToHttp();
       const req = ctx.getRequest<Request>();
       const status = exception.getStatus();
       ctx
         .getResponse<Response>()
         .status(status)
         .type("application/problem+json")
         .send(
           JSON.stringify({
             type: "about:blank",
             title: STATUS_CODES[status],
             status,
             detail: exception.message,
             instance: req.originalUrl,
           }),
         );
     }
   }
   
   @Controller("orders")
   class OrdersController {
     @Get(":id")
     findOne(@Param("id") id: string) {
       throw new NotFoundException(`Order ${id} does not exist`);
     }
   }
   
   @Module({ controllers: [OrdersController], providers: [{ provide: APP_FILTER, useClass: ProblemDetailsFilter }] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /orders/7
   → 404 {"type":"about:blank","title":"Not Found","status":404,"detail":"Order 7 does not exist","instance":"/orders/7"}
     content-type: application/problem+json; charset=utf-8
   ```

42. Один з розв'язків:

   ```ts
   import { ArgumentsHost, Body, Catch, Controller, ExceptionFilter, Module, Post, UnprocessableEntityException, ValidationError, ValidationPipe } from "@nestjs/common";
   import { APP_FILTER } from "@nestjs/core";
   import { IsEmail, MinLength } from "class-validator";
   import type { Response } from "express";
   
   class SignupDto {
     @IsEmail()
     email: string;
   
     @MinLength(8)
     password: string;
   }
   
   class ValidationFailedException extends UnprocessableEntityException {
     constructor(readonly errors: ValidationError[]) {
       super("Validation failed");
     }
   }
   
   @Catch(ValidationFailedException)
   class ValidationErrorsFilter implements ExceptionFilter {
     catch(exception: ValidationFailedException, host: ArgumentsHost) {
       const errors = Object.fromEntries(exception.errors.map((e) => [e.property, Object.values(e.constraints ?? {})]));
       host.switchToHttp().getResponse<Response>().status(422).json({ errors });
     }
   }
   
   const validation = new ValidationPipe({ exceptionFactory: (errors) => new ValidationFailedException(errors) });
   
   @Controller("signup")
   class SignupController {
     @Post()
     signup(@Body(validation) dto: SignupDto) {
       return { email: dto.email };
     }
   }
   
   @Module({ controllers: [SignupController], providers: [{ provide: APP_FILTER, useClass: ValidationErrorsFilter }] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   POST /signup {"email":"ann@example.com","password":"long-enough"}
   → 201 {"email":"ann@example.com"}
   POST /signup {"email":"nope","password":"short"}
   → 422 {"errors":{"email":["email must be an email"],"password":["password must be longer than or equal to 8 characters"]}}
   ```

43. Один з розв'язків:

   ```ts
   import { ArgumentsHost, BadRequestException, Catch, Controller, Get, HttpException, Module } from "@nestjs/common";
   import { APP_FILTER, BaseExceptionFilter } from "@nestjs/core";
   import type { Request, Response } from "express";
   
   @Catch()
   class RequestIdFilter extends BaseExceptionFilter {
     catch(exception: unknown, host: ArgumentsHost) {
       const req = host.switchToHttp().getRequest<Request>();
       const res = host.switchToHttp().getResponse<Response>();
       const id = String(req.headers["x-request-id"] ?? "none");
       res.setHeader("x-request-id", id);
       const status = exception instanceof HttpException ? exception.getStatus() : 500;
       if (status >= 500) {
         console.log("error", id, exception instanceof Error ? exception.constructor.name : typeof exception);
       }
       super.catch(exception, host);
     }
   }
   
   @Controller()
   class AppController {
     @Get("bad")
     bad() {
       throw new BadRequestException();
     }
   
     @Get("crash")
     crash() {
       throw new RangeError("Invalid array length");
     }
   }
   
   @Module({ controllers: [AppController], providers: [{ provide: APP_FILTER, useClass: RequestIdFilter }] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /bad
   x-request-id: r-1
   → 400 {"message":"Bad Request","statusCode":400}
     x-request-id: r-1
   GET /crash
   x-request-id: r-2
   ▶ error r-2 RangeError
   → 500 {"statusCode":500,"message":"Internal server error"}
     x-request-id: r-2
   GET /crash
   ▶ error none RangeError
   → 500 {"statusCode":500,"message":"Internal server error"}
     x-request-id: none
   ```

44. Один з розв'язків:

   ```ts
   import { ArgumentsHost, BadRequestException, Catch, Controller, ExceptionFilter, HttpException, HttpStatus, Module, Post, UseFilters } from "@nestjs/common";
   import type { Response } from "express";
   
   class PaymentException extends HttpException {}
   
   class CardDeclinedException extends PaymentException {
     constructor(reason: string) {
       super({ code: "CARD_DECLINED", reason }, HttpStatus.PAYMENT_REQUIRED);
     }
   }
   
   class PaymentProviderDownException extends PaymentException {
     constructor() {
       super({ code: "PROVIDER_DOWN" }, HttpStatus.SERVICE_UNAVAILABLE);
     }
   }
   
   @Catch(PaymentException)
   class PaymentsFilter implements ExceptionFilter {
     catch(exception: PaymentException, host: ArgumentsHost) {
       const body = exception.getResponse() as Record<string, unknown>;
       host.switchToHttp().getResponse<Response>().status(exception.getStatus()).json({ ...body, supportUrl: "/help/payments" });
     }
   }
   
   @Controller("payments")
   @UseFilters(PaymentsFilter)
   class PaymentsController {
     @Post("declined")
     declined() {
       throw new CardDeclinedException("insufficient_funds");
     }
   
     @Post("down")
     down() {
       throw new PaymentProviderDownException();
     }
   
     @Post("other")
     other() {
       throw new BadRequestException();
     }
   }
   
   @Module({ controllers: [PaymentsController] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   POST /payments/declined
   → 402 {"code":"CARD_DECLINED","reason":"insufficient_funds","supportUrl":"/help/payments"}
   POST /payments/down
   → 503 {"code":"PROVIDER_DOWN","supportUrl":"/help/payments"}
   POST /payments/other
   → 400 {"message":"Bad Request","statusCode":400}
   ```

45. Один з розв'язків:

   ```ts
   import { ArgumentsHost, Catch, Controller, ExceptionFilter, Get, Module, NotFoundException, Param } from "@nestjs/common";
   import { APP_FILTER, HttpAdapterHost } from "@nestjs/core";
   
   @Catch(NotFoundException)
   class NotFoundJsonFilter implements ExceptionFilter {
     constructor(private readonly adapterHost: HttpAdapterHost) {}
     catch(exception: NotFoundException, host: ArgumentsHost) {
       const { httpAdapter } = this.adapterHost;
       const ctx = host.switchToHttp();
       httpAdapter.reply(ctx.getResponse(), { statusCode: 404, message: "Route or resource not found", path: httpAdapter.getRequestUrl(ctx.getRequest()) }, 404);
     }
   }
   
   @Controller("items")
   class ItemsController {
     @Get(":id")
     findOne(@Param("id") id: string) {
       throw new NotFoundException(`Item ${id}`);
     }
   }
   
   @Module({ controllers: [ItemsController], providers: [{ provide: APP_FILTER, useClass: NotFoundJsonFilter }] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /items/9
   → 404 {"statusCode":404,"message":"Route or resource not found","path":"/items/9"}
   GET /nothing/here
   → 404 {"statusCode":404,"message":"Route or resource not found","path":"/nothing/here"}
   ```

46. Один з розв'язків:

   ```ts
   import { ArgumentsHost, Catch, Controller, ForbiddenException, Get, HttpException, Injectable, Module } from "@nestjs/common";
   import { APP_FILTER, BaseExceptionFilter } from "@nestjs/core";
   
   @Injectable()
   class ErrorMetrics {
     readonly counts: Record<string, number> = { "4xx": 0, "5xx": 0 };
   }
   
   @Catch()
   class MetricsFilter extends BaseExceptionFilter {
     constructor(private readonly metrics: ErrorMetrics) {
       super();
     }
     catch(exception: unknown, host: ArgumentsHost) {
       const status = exception instanceof HttpException ? exception.getStatus() : 500;
       this.metrics.counts[status >= 500 ? "5xx" : "4xx"]++;
       super.catch(exception, host);
     }
   }
   
   @Controller()
   class AppController {
     constructor(private readonly metrics: ErrorMetrics) {}
   
     @Get("boom")
     boom() {
       throw new Error("x");
     }
   
     @Get("forbidden")
     forbidden() {
       throw new ForbiddenException();
     }
   
     @Get("metrics")
     getMetrics() {
       return this.metrics.counts;
     }
   }
   
   @Module({ controllers: [AppController], providers: [ErrorMetrics, { provide: APP_FILTER, useClass: MetricsFilter }] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /missing
   → 404 {"message":"Cannot GET /missing","error":"Not Found","statusCode":404}
   GET /boom
   → 500 {"statusCode":500,"message":"Internal server error"}
   GET /forbidden
   → 403 {"message":"Forbidden","statusCode":403}
   GET /metrics
   → 200 {"4xx":2,"5xx":1}
   ```
   Конструктор нащадка `BaseExceptionFilter` з власними залежностями викликає `super()` без адаптера: при реєстрації через `APP_FILTER` Nest сам підставить HTTP-адаптер перед першим використанням.

47. Один з розв'язків:

   ```ts
   import { ArgumentsHost, Catch, Controller, Get, HttpException, Module, NotFoundException } from "@nestjs/common";
   import { APP_FILTER, BaseExceptionFilter, NestFactory } from "@nestjs/core";
   import type { Response } from "express";
   
   class AppConfig {
     constructor(readonly env: "development" | "production") {}
   }
   
   @Catch()
   class EnvAwareFilter extends BaseExceptionFilter {
     constructor(private readonly config: AppConfig) {
       super();
     }
     catch(exception: unknown, host: ArgumentsHost) {
       if (exception instanceof HttpException) {
         return super.catch(exception, host);
       }
       const res = host.switchToHttp().getResponse<Response>();
       const message = exception instanceof Error ? exception.message : String(exception);
       res.status(500).json(this.config.env === "development" ? { message, stack: true } : { message: "Internal server error" });
     }
   }
   
   @Controller()
   class AppController {
     @Get("crash")
     crash() {
       throw new Error("pool exhausted");
     }
   
     @Get("missing")
     missing() {
       throw new NotFoundException();
     }
   }
   
   for (const env of ["development", "production"] as const) {
     @Module({
       controllers: [AppController],
       providers: [{ provide: AppConfig, useValue: new AppConfig(env) }, { provide: APP_FILTER, useClass: EnvAwareFilter }],
     })
     class AppModule {}
   
     console.log(env);
     const app = await NestFactory.create(AppModule, { logger: false });
     await app.listen(3000);
   }
   ```

   Перевірка:

   ```text
   ▶ development
   GET /crash
   → 500 {"message":"pool exhausted","stack":true}
   GET /missing
   → 404 {"message":"Not Found","statusCode":404}
   ▶ production
   GET /crash
   → 500 {"message":"Internal server error"}
   GET /missing
   → 404 {"message":"Not Found","statusCode":404}
   ```

48. Один з розв'язків:

   ```ts
   import { ArgumentsHost, Catch, Controller, ExceptionFilter, Get, Injectable, Module } from "@nestjs/common";
   import { APP_FILTER } from "@nestjs/core";
   import type { Response } from "express";
   import { TimeoutError, firstValueFrom, map, timeout, timer } from "rxjs";
   
   @Catch(TimeoutError)
   class UpstreamTimeoutFilter implements ExceptionFilter {
     catch(exception: TimeoutError, host: ArgumentsHost) {
       host.switchToHttp().getResponse<Response>().status(504).json({ message: "Upstream did not respond in time" });
     }
   }
   
   @Injectable()
   class QuotesService {
     fetch() {
       return firstValueFrom(
         timer(100).pipe(
           map(() => ({ quote: "Stay hungry" })),
           timeout(20),
         ),
       );
     }
   }
   
   @Controller("quotes")
   class QuotesController {
     constructor(private readonly quotes: QuotesService) {}
   
     @Get()
     get() {
       return this.quotes.fetch();
     }
   }
   
   @Module({ controllers: [QuotesController], providers: [QuotesService, { provide: APP_FILTER, useClass: UpstreamTimeoutFilter }] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /quotes
   → 504 {"message":"Upstream did not respond in time"}
   ```

49. Доменний шар (сервіси, сутності) кидає власні помилки без залежності від HTTP: `EntityNotFoundError`, `BusinessRuleError`, `ConflictError` з машинним кодом. Контролери й guards кидають `HttpException` там, де помилка суто HTTP-шна (невалідний параметр, немає токена), бажано з `errorCode`. Помилки інфраструктури (БД, черги, зовнішні API) перекладаються або в адаптерах репозиторіїв у доменні помилки, або окремим фільтром за кодами драйвера. Глобальні фільтри через `APP_FILTER`, у порядку: спершу catch-all на основі `BaseExceptionFilter` (логування 5xx зі стеком і id запиту, загальне 500 для клієнта), потім `DomainErrorFilter` (мапінг класів у статуси), потім за потреби `DbErrorFilter` — специфічніші стоять пізніше, бо перевіряються першими. Усі фільтри формують відповідь в одному форматі (наприклад, RFC 9457 або `{ error: { status, code, message } }`), з `errorCode` для клієнтського коду і без внутрішніх деталей. Логування: 5xx — `error` зі стеком і `cause`, 4xx — `warn`/`debug` або метрики. Фонові задачі й неочікувані відмови процесу покриваються `process.on("unhandledRejection")` і логуванням у самих задачах, бо фільтри їх не бачать.

50. Фільтр — звичайний клас із методом `catch(exception, host)`, тож тест створює його напряму (з підробленими залежностями) і викликає `catch`. `ArgumentsHost` підробляють об'єктом, у якого `switchToHttp()` повертає `{ getRequest: () => req, getResponse: () => res }`, де `res` — мок із `status: jest.fn().mockReturnThis()` і `json: jest.fn()` (або мок `httpAdapter.reply`, якщо фільтр платформонезалежний). Потім перевіряють, що `res.status` викликано з очікуваним статусом, а `json` — з очікуваним тілом, для кожного типу винятку: `HttpException` з рядком, з об'єктом, доменна помилка, невідома помилка. Для нащадків `BaseExceptionFilter` зручніше інтеграційний тест: модуль з `APP_FILTER`, контролер, що кидає потрібні винятки, і `supertest`, де перевіряється реальна відповідь ([testing.md](testing.md)).
