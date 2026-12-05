# NestJS: interceptors

**Interceptor** — клас, який **обгортає виклик обробника**: виконує код до нього, отримує його результат (або помилку) як потік RxJS і може цей результат змінити, замінити, затримати чи не викликати обробник зовсім. Це реалізація ідей аспектно-орієнтованого програмування в Nest: логування, вимір часу, обгортання відповідей у `{ data }`, кешування, тайм-аути, перетворення помилок, серіалізація — усе, що має бути «навколо» кожного обробника, але не всередині нього.

Пов'язані нотатки: [NestJS — зміст](NestJS%20—%20зміст.md), [guards.md](guards.md), [pipes-and-validation.md](pipes-and-validation.md), [exception-filters.md](exception-filters.md), [request-lifecycle.md](request-lifecycle.md), [serialization.md](serialization.md), [caching-and-rate-limiting.md](caching-and-rate-limiting.md).

Під прикладами стоїть блок результатів: `▶` — вивід у консоль, `GET /path` і `→ 200 …` — запит і відповідь (з окремими заголовками, якщо вони важливі), `💥` — виняток, `✗ рядок N, TSxxxx` — помилка компіляції TypeScript.

---

## 1. `intercept(context, next)`

Interceptor — клас з `@Injectable()`, що реалізує `NestInterceptor` з одним методом:

```ts
intercept(context: ExecutionContext, next: CallHandler): Observable<R> | Promise<Observable<R>>
```

- `context` — той самий `ExecutionContext`, що й у guards: запит, обробник, клас, метадані;
- `next.handle()` — **запускає решту конвеєра** (наступні interceptors, pipes, обробник) і повертає `Observable` з результатом обробника;
- те, що поверне `intercept`, і стане відповіддю.

Код **до** `next.handle()` виконується перед обробником, а оператори в `.pipe(...)` — після:

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, UseInterceptors } from "@nestjs/common";
import { Observable, tap } from "rxjs";

@Injectable()
class LoggingInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    console.log("before", context.getClass().name + "." + context.getHandler().name);
    return next.handle().pipe(tap((value) => console.log("after, value =", value)));
  }
}

@Controller("cats")
@UseInterceptors(LoggingInterceptor)
class CatsController {
  @Get()
  findAll() {
    console.log("handler");
    return ["Tom", "Kitty"];
  }
}

@Module({ controllers: [CatsController] })
class AppModule {}
```

```text
GET /cats
▶ before CatsController.findAll
▶ handler
▶ after, value = [ 'Tom', 'Kitty' ]
→ 200 ["Tom","Kitty"]
```

### Чому `Observable`

Обробник може повернути значення, `Promise` або `Observable` — Nest зводить усе до `Observable`, і interceptor працює з ним однаково. RxJS дає готові оператори для типових задач «після»:

| Оператор | Для чого |
|---|---|
| `tap(fn)` | побічна дія з результатом (лог, метрика), результат не змінюється |
| `map(fn)` | перетворити результат |
| `catchError(fn)` | перехопити помилку: замінити іншою або повернути запасне значення |
| `finalize(fn)` | виконати код і при успіху, і при помилці (вимір часу, звільнення ресурсу) |
| `timeout(ms)` | обірвати, якщо обробник не встиг |
| `of(value)` | повернути значення без виклику обробника |

### Обробник не викликається без `handle()`

`next.handle()` — це і є виклик обробника (лінивий: обробник стартує, коли Nest підпишеться на потік). Якщо interceptor не викликав `handle()` і повернув інший потік, обробник **не виконується** — так роблять кеш:

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, UseInterceptors } from "@nestjs/common";
import type { Request } from "express";
import { Observable, of } from "rxjs";

@Injectable()
class CacheInterceptor implements NestInterceptor {
  private readonly cache = new Map<string, unknown>([["/products", ["cached lamp"]]]);

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const url = context.switchToHttp().getRequest<Request>().url;
    if (this.cache.has(url)) {
      return of(this.cache.get(url));
    }
    return next.handle();
  }
}

@Controller()
@UseInterceptors(CacheInterceptor)
class AppController {
  @Get("products")
  products() {
    console.log("products handler");
    return ["lamp"];
  }

  @Get("orders")
  orders() {
    console.log("orders handler");
    return [];
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```text
GET /products
→ 200 ["cached lamp"]
GET /orders
▶ orders handler
→ 200 []
```

Справжній кеш з TTL і інвалідацією — `CacheInterceptor` з `@nestjs/cache-manager` ([caching-and-rate-limiting.md](caching-and-rate-limiting.md)).

## 2. Перетворення відповіді: `map`

Потік з `handle()` містить **значення, яке повернув обробник** (уже розгорнуте з `Promise`). `map` перетворює його, і клієнт отримує нове значення. Класичний приклад — єдиний формат відповідей API:

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, Param } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { Observable, map } from "rxjs";

type Envelope<T> = { data: T; meta: { path: string } };

@Injectable()
class EnvelopeInterceptor<T> implements NestInterceptor<T, Envelope<T>> {
  intercept(context: ExecutionContext, next: CallHandler<T>): Observable<Envelope<T>> {
    const path = context.switchToHttp().getRequest().originalUrl;
    return next.handle().pipe(map((data) => ({ data, meta: { path } })));
  }
}

@Controller("users")
class UsersController {
  @Get()
  async findAll() {
    return [{ id: 1, name: "Ann" }];
  }

  @Get(":id")
  findOne(@Param("id") id: string) {
    return null;
  }
}

@Module({ controllers: [UsersController], providers: [{ provide: APP_INTERCEPTOR, useClass: EnvelopeInterceptor }] })
class AppModule {}
```

```text
GET /users
→ 200 {"data":[{"id":1,"name":"Ann"}],"meta":{"path":"/users"}}
GET /users/5
→ 200 {"data":null,"meta":{"path":"/users/5"}}
```

`NestInterceptor<T, R>` — узагальнений інтерфейс: `T` — тип значень з `next.handle()`, `R` — тип значень, які повертає `intercept`. `CallHandler<T>` типізує сам `handle()`.

### `@Res()` вимикає перетворення

Якщо обробник впроваджує `@Res()` і відповідає сам (`res.json(...)`), відповідь уже відправлено до того, як результат дійде до interceptor: `map` нічого не змінить, а потік отримає `undefined`. Щоб і керувати відповіддю, і лишити роботу interceptors, використовуйте `@Res({ passthrough: true })` і **повертайте** значення:

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, Res, UseInterceptors } from "@nestjs/common";
import type { Response } from "express";
import { Observable, map } from "rxjs";

@Injectable()
class WrapInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(map((data) => ({ data })));
  }
}

@Controller()
@UseInterceptors(WrapInterceptor)
class AppController {
  @Get("manual")
  manual(@Res() res: Response) {
    res.json(["raw"]);
  }

  @Get("passthrough")
  passthrough(@Res({ passthrough: true }) res: Response) {
    res.setHeader("x-source", "db");
    return ["wrapped"];
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```text
GET /manual
→ 200 ["raw"]
GET /passthrough
→ 200 {"data":["wrapped"]}
  x-source: db
```

## 3. Порядок: «цибуля»

Interceptors вкладаються один в одного. Порядок **входу**: глобальні → контролера → методу; усередині `@UseInterceptors(A, B)` — зліва направо. **Вихід** (оператори в `.pipe`) — у зворотному порядку: найближчий до обробника отримує результат першим.

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, UseInterceptors } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { Observable, map } from "rxjs";

function makeInterceptor(name: string) {
  @Injectable()
  class NamedInterceptor implements NestInterceptor {
    intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
      console.log("in ", name);
      return next.handle().pipe(
        map((value) => {
          console.log("out", name);
          return `${name}(${value})`;
        }),
      );
    }
  }
  return NamedInterceptor;
}

@Controller()
@UseInterceptors(makeInterceptor("class"))
class AppController {
  @Get()
  @UseInterceptors(makeInterceptor("m1"), makeInterceptor("m2"))
  get() {
    console.log("handler");
    return "x";
  }
}

@Module({
  controllers: [AppController],
  providers: [{ provide: APP_INTERCEPTOR, useClass: makeInterceptor("global") }],
})
class AppModule {}
```

```text
GET /
▶ in  global
▶ in  class
▶ in  m1
▶ in  m2
▶ handler
▶ out m2
▶ out m1
▶ out class
▶ out global
→ 200 global(class(m1(m2(x))))
```

Результат читається як композиція функцій: `global(class(m1(m2(x))))`. Звідси правило: interceptor, що має бачити **остаточну** відповідь (наприклад, логування розміру відповіді), робіть глобальним; той, що працює з «сирим» результатом обробника (серіалізація конкретної сутності), — ближче до методу.

### Місце в конвеєрі запиту

middleware → guards → **interceptors (до)** → pipes → обробник → **interceptors (після)** → відповідь. Статус і заголовки з `@HttpCode`/`@Header` Nest ставить між guards і interceptors. Помилка на будь-якому кроці всередині `handle()` — у pipes чи обробнику — приходить в interceptor як помилка потоку, а далі в exception filters.

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, Param, ParseIntPipe, UseInterceptors } from "@nestjs/common";
import { Observable, tap } from "rxjs";

@Injectable()
class SpyInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    console.log("interceptor before");
    return next.handle().pipe(
      tap({
        next: () => console.log("interceptor: success"),
        error: (err) => console.log("interceptor: error", err.constructor.name),
      }),
    );
  }
}

@Controller("items")
@UseInterceptors(SpyInterceptor)
class ItemsController {
  @Get(":id")
  findOne(@Param("id", ParseIntPipe) id: number) {
    console.log("handler", id);
    return { id };
  }
}

@Module({ controllers: [ItemsController] })
class AppModule {}
```

```text
GET /items/1
▶ interceptor before
▶ handler 1
▶ interceptor: success
→ 200 {"id":1}
GET /items/abc
▶ interceptor before
▶ interceptor: error BadRequestException
→ 400 {"message":"Validation failed (numeric string is expected)","error":"Bad Request","statusCode":400}
```

Помилка `ParseIntPipe` пройшла крізь interceptor: pipes виконуються **всередині** `handle()`. А от відмова guard в interceptor не потрапить — guards виконуються раніше, і до interceptors справа не доходить.

## 4. Перетворення помилок: `catchError`

`catchError` перехоплює помилку потоку. З нього можна:

- кинути іншу помилку: `throwError(() => new BadGatewayException())`;
- повернути запасне значення: `of(fallback)` — клієнт отримає успішну відповідь;
- прокинути ту саму: `throwError(() => err)`.

```ts
import { BadGatewayException, CallHandler, Controller, ExecutionContext, Get, HttpException, Injectable, Module, NestInterceptor, NotFoundException, UseInterceptors } from "@nestjs/common";
import { Observable, catchError, throwError } from "rxjs";

class UpstreamError extends Error {}

@Injectable()
class UpstreamErrorsInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      catchError((err) => {
        if (err instanceof HttpException) {
          return throwError(() => err);
        }
        if (err instanceof UpstreamError) {
          return throwError(() => new BadGatewayException("Payment provider failed"));
        }
        return throwError(() => err);
      }),
    );
  }
}

@Controller("payments")
@UseInterceptors(UpstreamErrorsInterceptor)
class PaymentsController {
  @Get("upstream")
  async upstream() {
    throw new UpstreamError("timeout from provider");
  }

  @Get("missing")
  missing() {
    throw new NotFoundException("Payment not found");
  }
}

@Module({ controllers: [PaymentsController] })
class AppModule {}
```

```text
GET /payments/upstream
→ 502 {"message":"Payment provider failed","error":"Bad Gateway","statusCode":502}
GET /payments/missing
→ 404 {"message":"Payment not found","error":"Not Found","statusCode":404}
```

Коли брати interceptor, а коли exception filter? Interceptor — коли перетворення помилки прив'язане до **конкретних обробників** і має відбутися **до** фільтрів (перекласти помилку інфраструктури в HTTP-виняток, повернути запасне значення). Фільтр — коли треба **сформувати відповідь** для винятку, звідки б він не прийшов, зокрема з guards і middleware ([exception-filters.md](exception-filters.md)).

## 5. Вимір часу і `finalize`

`tap(() => ...)` спрацьовує лише на успішне значення. Щоб виміряти час і для помилок, беріть `finalize` — він виконується при будь-якому завершенні потоку:

```ts
import { BadRequestException, CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, Query, UseInterceptors } from "@nestjs/common";
import type { Request } from "express";
import { Observable, finalize, tap } from "rxjs";

@Injectable()
class TimingInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<Request>();
    const started = performance.now();
    return next.handle().pipe(
      tap(() => console.log("tap:", req.url)),
      finalize(() => {
        const ms = performance.now() - started;
        console.log("finalize:", req.url, ms >= 20 ? ">= 20ms" : "< 20ms");
      }),
    );
  }
}

@Controller()
@UseInterceptors(TimingInterceptor)
class AppController {
  @Get("work")
  async work(@Query("fail") fail?: string) {
    await new Promise((resolve) => setTimeout(resolve, 25));
    if (fail) {
      throw new BadRequestException();
    }
    return "done";
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```text
GET /work
▶ tap: /work
▶ finalize: /work >= 20ms
→ 200 done
GET /work?fail=1
▶ finalize: /work?fail=1 >= 20ms
→ 400 {"message":"Bad Request","statusCode":400}
```

## 6. Тайм-аути

Оператор `timeout(ms)` кидає `TimeoutError`, якщо потік не видав значення вчасно. Interceptor перекладає його в `RequestTimeoutException` (408):

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, RequestTimeoutException, UseInterceptors } from "@nestjs/common";
import { Observable, TimeoutError, catchError, throwError, timeout } from "rxjs";

@Injectable()
class TimeoutInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      timeout(50),
      catchError((err) => throwError(() => (err instanceof TimeoutError ? new RequestTimeoutException() : err))),
    );
  }
}

@Controller()
@UseInterceptors(TimeoutInterceptor)
class AppController {
  @Get("fast")
  async fast() {
    return "fast";
  }

  @Get("slow")
  async slow() {
    await new Promise((resolve) => setTimeout(resolve, 150));
    console.log("slow handler finished anyway");
    return "slow";
  }

  @Get("later")
  async later() {
    await new Promise((resolve) => setTimeout(resolve, 40));
    return "later";
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```text
GET /fast
→ 200 fast
GET /slow
→ 408 {"message":"Request Timeout","statusCode":408}
GET /later
→ 200 later
GET /later
▶ slow handler finished anyway
→ 200 later
```

Важливо: тайм-аут **не скасовує** роботу обробника. Клієнт отримав 408, а `slow()` продовжив і завершився у фоні — рядок у консолі з'явився вже під час наступних запитів. Запит у БД чи HTTP-виклик, уже запущені, так само доробляться. Для справжнього скасування передавайте в нижні шари `AbortSignal`.

## 7. Асинхронний `intercept`

`intercept` може бути `async`, якщо **до** виклику обробника треба щось дочекатися (прочитати кеш, отримати конфігурацію). Повертати він має `Observable` — `Promise<Observable>` теж підтримується:

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, UseInterceptors } from "@nestjs/common";
import { Observable, map } from "rxjs";

@Injectable()
class FlagsService {
  async load() {
    await new Promise((resolve) => setTimeout(resolve, 10));
    return { newPricing: true };
  }
}

@Injectable()
class FlagsInterceptor implements NestInterceptor {
  constructor(private readonly flags: FlagsService) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    const flags = await this.flags.load();
    return next.handle().pipe(map((data) => ({ data, flags })));
  }
}

@Controller("prices")
@UseInterceptors(FlagsInterceptor)
class PricesController {
  @Get()
  get() {
    return { lamp: 10 };
  }
}

@Module({ controllers: [PricesController], providers: [FlagsService] })
class AppModule {}
```

```text
GET /prices
→ 200 {"data":{"lamp":10},"flags":{"newPricing":true}}
```

Для асинхронної роботи **після** обробника використовуйте `mergeMap(async (data) => ...)` або `switchMap((data) => from(promise))`. `map(async ...)` кладе в потік `Promise`: Nest наприкінці сам розгорне його, але кожен наступний оператор і кожен зовнішній interceptor отримає `Promise` замість значення.

## 8. Прив'язування, DI і метадані

Як для guards:

- `@UseInterceptors(A, B)` на методі або контролері — клас (з DI) чи екземпляр (без DI);
- `app.useGlobalInterceptors(new A())` — глобально, без DI;
- `{ provide: APP_INTERCEPTOR, useClass: A }` — глобально, з DI модуля, де оголошено; таких реєстрацій може бути кілька.

Interceptor за замовчуванням — синглтон: не зберігайте стан запиту в полях. Поведінку для окремих обробників налаштовують метаданими: interceptor читає їх через `Reflector`.

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor } from "@nestjs/common";
import { APP_INTERCEPTOR, Reflector } from "@nestjs/core";
import { Observable, map } from "rxjs";

const RawResponse = Reflector.createDecorator<boolean>({ transform: () => true });

@Injectable()
class EnvelopeInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (this.reflector.getAllAndOverride(RawResponse, [context.getHandler(), context.getClass()])) {
      return next.handle();
    }
    return next.handle().pipe(map((data) => ({ data })));
  }
}

@Controller()
class AppController {
  @Get("users")
  users() {
    return ["Ann"];
  }

  @Get("health")
  @RawResponse()
  health() {
    return "up";
  }
}

@Module({ controllers: [AppController], providers: [{ provide: APP_INTERCEPTOR, useClass: EnvelopeInterceptor }] })
class AppModule {}
```

```text
GET /users
→ 200 {"data":["Ann"]}
GET /health
→ 200 up
```

## 9. Статус і заголовки з interceptor

Interceptor має доступ до `res` через `context.switchToHttp().getResponse()`. Nest виставляє код статусу (з `@HttpCode` або 200/201 за замовчуванням) і заголовки з `@Header()` одразу **після guards**, ще до interceptors. Тому все, що interceptor змінить у `res` — до `handle()` чи в `tap` після нього, — перекриває ці значення: відповідь відправляється лише тоді, коли потік interceptors видав результат.

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, UseInterceptors } from "@nestjs/common";
import type { Response } from "express";
import { Observable, tap } from "rxjs";

@Injectable()
class HeadersInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const res = context.switchToHttp().getResponse<Response>();
    res.setHeader("x-before", "1");
    return next.handle().pipe(
      tap(() => {
        res.setHeader("x-after", "1");
        res.status(202);
      }),
    );
  }
}

@Controller()
@UseInterceptors(HeadersInterceptor)
class AppController {
  @Get()
  get() {
    return "ok";
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```text
GET /
→ 202 ok
  x-before: 1
  x-after: 1
```

## 10. Обробник, що повертає `Observable`

Обробник може сам повернути `Observable`. Nest чекає його **завершення** і відправляє **останнє** значення; interceptor же бачить у потоці **кожне** значення:

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, UseInterceptors } from "@nestjs/common";
import { Observable, of, tap } from "rxjs";

@Injectable()
class SpyInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(tap((value) => console.log("emitted", value)));
  }
}

@Controller()
@UseInterceptors(SpyInterceptor)
class AppController {
  @Get()
  get() {
    return of(1, 2, 3);
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```text
GET /
▶ emitted 1
▶ emitted 2
▶ emitted 3
→ 200 3
```

Виняток — SSE (`@Sse()`): там кожне значення потоку стає окремою подією, і interceptor з `map` перетворює кожну подію ([http-features.md](http-features.md)).

---

## Кілька способів зрозуміти

Ключовий приклад — `EnvelopeInterceptor` з розділу 8 з декоратором `@RawResponse()`.

**1. Як обгортка функції (декоратор у сенсі патерну).** Interceptor — функція вищого порядку: `wrapped = (args) => after(handler(before(args)))`. `next.handle()` — це виклик загорнутої функції. Кілька interceptors — це `global(class(method(handler)))`.

**2. Як цибуля.** Запит проходить шари ззовні всередину (код до `handle()`), відповідь — зсередини назовні (оператори `.pipe`). Найзовнішній шар бачить остаточний результат і будь-яку помилку зсередини.

**3. Як трубопровід RxJS.** Відповідь обробника — потік. Interceptor дописує до нього оператори: `map` змінює значення, `catchError` — помилки, `timeout` — час, `of` — підміняє потік повністю. Усе, що вміє RxJS, уміє й interceptor.

**4. Через межу відповідальності.** Interceptor не вирішує «чи можна» (це guard), не перевіряє параметри (pipe) і не формує відповідь з винятку (filter). Він відповідає за **те, що навколо обробника**: скільки тривав, у якій формі віддати результат, що робити з помилкою інфраструктури, чи можна взяти відповідь з кешу.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| не викликали `next.handle()` | обробник не виконується, клієнт отримує те, що повернув interceptor | завжди `return next.handle()...`, якщо не кеш |
| `tap` для виміру часу | при помилці лог не пишеться | `finalize` |
| `map(async (x) => ...)` | зовнішні interceptors і наступні оператори отримують `Promise` замість значення | `mergeMap(async ...)` / `switchMap` |
| `map` при `@Res()` | відповідь уже відправлена, перетворення не працює | `@Res({ passthrough: true })` |
| очікування, що `timeout` зупинить обробник | клієнт отримав 408, а робота триває | `AbortSignal` у нижні шари |
| `catchError(() => of(null))` для всього | 404 і 403 перетворюються на 200 | перехоплювати лише свої типи помилок |
| стан запиту в полях interceptor | запити перемішуються | локальні змінні, `req`, `AsyncLocalStorage` |
| `useGlobalInterceptors(new X())` з залежностями | `undefined` у полях, 500 | `APP_INTERCEPTOR` |
| очікування, що interceptor побачить відмову guard | guard виконується раніше | обробка в exception filter |
| `res.status(...)` в interceptor «для одного маршруту» | статус змінюється для всіх обробників, де стоїть interceptor | `@HttpCode()` на методі або метадані + `Reflector` |

## Шпаргалка

```ts
@Injectable()
export class XInterceptor<T> implements NestInterceptor<T, Envelope<T>> {
  constructor(private readonly reflector: Reflector) {}
  intercept(context: ExecutionContext, next: CallHandler<T>): Observable<Envelope<T>> {
    const started = performance.now();
    return next.handle().pipe(
      map((data) => ({ data })),
      catchError((err) => throwError(() => (err instanceof TimeoutError ? new RequestTimeoutException() : err))),
      timeout(5000),
      finalize(() => log(performance.now() - started)),
    );
  }
}

return of(cached);

@UseInterceptors(A, B)
{ provide: APP_INTERCEPTOR, useClass: A }
app.useGlobalInterceptors(new A());
```

Порядок: guards → interceptors «до» (global → controller → method) → pipes → handler → interceptors «після» (method → controller → global) → filters (при помилці).

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що надрукує програма?

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, UseInterceptors } from "@nestjs/common";
import type { Request } from "express";
import { Observable, of } from "rxjs";

@Injectable()
class ReadOnlyInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<Request>();
    if (req.query.dry === "1") {
      return of({ dryRun: true });
    }
    return next.handle();
  }
}

@Controller("jobs")
@UseInterceptors(ReadOnlyInterceptor)
class JobsController {
  @Get("run")
  run() {
    console.log("job executed");
    return { executed: true };
  }
}

@Module({ controllers: [JobsController] })
class AppModule {}
```

```http
GET /jobs/run?dry=1
GET /jobs/run
```

**2.** Що надрукує програма? `tap` повертає нове значення.

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, UseInterceptors } from "@nestjs/common";
import { Observable, tap } from "rxjs";

@Injectable()
class TapInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler<number>): Observable<number> {
    return next.handle().pipe(tap((value) => value * 100));
  }
}

@Controller()
@UseInterceptors(TapInterceptor)
class AppController {
  @Get()
  get() {
    return 5;
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /
```

**3.** Що поверне сервер? Interceptor замінює `null` і `undefined`.

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, UseInterceptors } from "@nestjs/common";
import { Observable, map } from "rxjs";

@Injectable()
class NullToEmptyInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(map((value) => (value === null ? "" : value)));
  }
}

@Controller()
@UseInterceptors(NullToEmptyInterceptor)
class AppController {
  @Get("null")
  getNull() {
    return null;
  }

  @Get("undefined")
  getUndefined() {
    return undefined;
  }

  @Get("zero")
  getZero() {
    return 0;
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /null
GET /undefined
GET /zero
```

**4.** Що надрукує програма? Обробник асинхронний.

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, UseInterceptors } from "@nestjs/common";
import { Observable, tap } from "rxjs";

@Injectable()
class TypeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(tap((value) => console.log(value instanceof Promise ? "promise" : typeof value, value)));
  }
}

@Controller()
@UseInterceptors(TypeInterceptor)
class AppController {
  @Get()
  async get() {
    await new Promise((resolve) => setTimeout(resolve, 5));
    return { ready: true };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /
```

**5.** Що поверне сервер? Interceptor кидає виняток **до** виклику обробника.

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, PreconditionFailedException, UseInterceptors } from "@nestjs/common";
import type { Request } from "express";
import { Observable } from "rxjs";

@Injectable()
class IfMatchInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<Request>();
    if (!req.headers["if-match"]) {
      throw new PreconditionFailedException("If-Match header is required");
    }
    return next.handle();
  }
}

@Controller("docs")
@UseInterceptors(IfMatchInterceptor)
class DocsController {
  @Get()
  get() {
    console.log("handler");
    return "doc";
  }
}

@Module({ controllers: [DocsController] })
class AppModule {}
```

```http
GET /docs
GET /docs
If-Match: "v1"
```

**6.** Що надрукує програма? `next.handle()` повернуто двічі через `concat`.

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, UseInterceptors } from "@nestjs/common";
import { Observable, concat, toArray } from "rxjs";

let calls = 0;

@Injectable()
class TwiceInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return concat(next.handle(), next.handle()).pipe(toArray());
  }
}

@Controller()
@UseInterceptors(TwiceInterceptor)
class AppController {
  @Get()
  get() {
    calls++;
    return calls;
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /
```

**7.** Що станеться при компіляції?

```ts
import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from "@nestjs/common";
import { Observable } from "rxjs";

@Injectable()
class BrokenInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    console.log("before");
    next.handle();
  }
}
```

**8.** Що поверне сервер? `map` повертає `undefined`.

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, UseInterceptors } from "@nestjs/common";
import { Observable, map } from "rxjs";

@Injectable()
class AuditInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      map((value) => {
        console.log("audit:", value);
      }),
    );
  }
}

@Controller()
@UseInterceptors(AuditInterceptor)
class AppController {
  @Get()
  get() {
    return { id: 1 };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /
```

**9.** Що поверне сервер? Обробник повертає `Observable` з кількома значеннями, а interceptor збирає їх.

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, UseInterceptors } from "@nestjs/common";
import { Observable, map, of, toArray } from "rxjs";

@Injectable()
class CollectInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler<number>): Observable<number[]> {
    return next.handle().pipe(
      map((n) => n * 10),
      toArray(),
    );
  }
}

@Controller()
class AppController {
  @Get("last")
  last() {
    return of(1, 2, 3);
  }

  @Get("all")
  @UseInterceptors(CollectInterceptor)
  all() {
    return of(1, 2, 3);
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /last
GET /all
```

**10.** Що станеться при компіляції? Interceptor оголошено з узагальненими параметрами.

```ts
import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from "@nestjs/common";
import { Observable, map } from "rxjs";

@Injectable()
class LengthInterceptor implements NestInterceptor<string, number> {
  intercept(context: ExecutionContext, next: CallHandler<string>): Observable<number> {
    return next.handle().pipe(map((value) => value.toUpperCase()));
  }
}
```

**11.** Навіщо interceptors побудовані на `Observable`, а не на простій функції `(result) => newResult`? Що це дає порівняно з middleware, яке теж може «обгорнути» запит?

### Рівень 2. Порядок і прив'язування

**12.** Що надрукує програма? Guard відмовляє.

```ts
import { CallHandler, CanActivate, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, UseGuards, UseInterceptors } from "@nestjs/common";
import { Observable, tap } from "rxjs";

@Injectable()
class LogInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    console.log("interceptor before");
    return next.handle().pipe(tap({ error: (err) => console.log("interceptor saw error", err.status) }));
  }
}

@Injectable()
class DenyGuard implements CanActivate {
  canActivate(): boolean {
    console.log("guard");
    return false;
  }
}

@Controller()
@UseInterceptors(LogInterceptor)
@UseGuards(DenyGuard)
class AppController {
  @Get()
  get() {
    return "ok";
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /
```

**13.** Що поверне сервер? Помилку валідації перехоплює `catchError`.

```ts
import { Body, CallHandler, Controller, ExecutionContext, Injectable, Module, NestInterceptor, Post, UseInterceptors, ValidationPipe } from "@nestjs/common";
import { IsInt } from "class-validator";
import { Observable, catchError, of } from "rxjs";

class RateDto {
  @IsInt()
  stars: number;
}

@Injectable()
class SwallowInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(catchError((err) => of({ ok: false, reason: err.message })));
  }
}

@Controller("ratings")
@UseInterceptors(SwallowInterceptor)
class RatingsController {
  @Post()
  rate(@Body(new ValidationPipe()) dto: RateDto) {
    return { ok: true, stars: dto.stars };
  }
}

@Module({ controllers: [RatingsController] })
class AppModule {}
```

```http
POST /ratings {"stars":5}
POST /ratings {"stars":"many"}
```

**14.** Що поверне сервер? Два interceptors з `map` на методі.

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, UseInterceptors } from "@nestjs/common";
import { Observable, map } from "rxjs";

@Injectable()
class WrapInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(map((data) => ({ data })));
  }
}

@Injectable()
class CountInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(map((items: unknown[]) => ({ items, count: items.length })));
  }
}

@Controller()
class AppController {
  @Get("a")
  @UseInterceptors(WrapInterceptor, CountInterceptor)
  a() {
    return ["x", "y"];
  }

  @Get("b")
  @UseInterceptors(CountInterceptor, WrapInterceptor)
  b() {
    return ["x", "y"];
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /a
GET /b
```

**15.** Що надрукує програма? Глобальні interceptors з `useGlobalInterceptors` і `APP_INTERCEPTOR`.

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor } from "@nestjs/common";
import { APP_INTERCEPTOR, NestFactory } from "@nestjs/core";
import { Observable } from "rxjs";

@Injectable()
class ProviderInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    console.log("APP_INTERCEPTOR");
    return next.handle();
  }
}

class InstanceInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    console.log("useGlobalInterceptors");
    return next.handle();
  }
}

@Controller()
class AppController {
  @Get()
  get() {
    return "ok";
  }
}

@Module({ controllers: [AppController], providers: [{ provide: APP_INTERCEPTOR, useClass: ProviderInterceptor }] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
app.useGlobalInterceptors(new InstanceInterceptor());
await app.listen(3000);
```

```http
GET /
```

**16.** Що поверне сервер? Interceptor передано екземпляром з параметром.

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, UseInterceptors } from "@nestjs/common";
import { Observable, map } from "rxjs";

class PrefixInterceptor implements NestInterceptor {
  constructor(private readonly prefix: string) {}
  intercept(context: ExecutionContext, next: CallHandler<string>): Observable<string> {
    return next.handle().pipe(map((value) => this.prefix + value));
  }
}

@Controller()
@UseInterceptors(new PrefixInterceptor("[api] "))
class AppController {
  @Get("a")
  a() {
    return "alpha";
  }

  @Get("b")
  @UseInterceptors(new PrefixInterceptor("[b] "))
  b() {
    return "beta";
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /a
GET /b
```

**17.** Що надрукує програма? Interceptor змінює `req.query` перед обробником.

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, Query, UseInterceptors } from "@nestjs/common";
import type { Request } from "express";
import { Observable } from "rxjs";

@Injectable()
class DefaultLimitInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<Request & { limit?: number }>();
    req.query.limit ??= "20";
    req.limit = Number(req.query.limit);
    return next.handle();
  }
}

@Controller("posts")
@UseInterceptors(DefaultLimitInterceptor)
class PostsController {
  @Get()
  list(@Query("limit") limit?: string) {
    return { limit: limit ?? null };
  }
}

@Module({ controllers: [PostsController] })
class AppModule {}
```

```http
GET /posts
GET /posts?limit=5
```

**18.** Що поверне сервер? `catchError` повертає значення, а на контролері є фільтр.

```ts
import { ArgumentsHost, CallHandler, Catch, Controller, ExceptionFilter, ExecutionContext, Get, Injectable, Module, NestInterceptor, NotFoundException, UseFilters, UseInterceptors } from "@nestjs/common";
import type { Response } from "express";
import { Observable, catchError, of } from "rxjs";

@Catch()
class LogFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    console.log("filter");
    host.switchToHttp().getResponse<Response>().status(500).json({ from: "filter" });
  }
}

@Injectable()
class FallbackInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(catchError(() => of({ from: "interceptor" })));
  }
}

@Controller()
@UseFilters(LogFilter)
@UseInterceptors(FallbackInterceptor)
class AppController {
  @Get()
  get() {
    throw new NotFoundException();
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /
```

**19.** Що надрукує програма? Скільки екземплярів interceptor створює Nest?

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, UseInterceptors } from "@nestjs/common";
import { Observable } from "rxjs";

let created = 0;

@Injectable()
class CountInterceptor implements NestInterceptor {
  readonly n = ++created;
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    console.log("interceptor #" + this.n);
    return next.handle();
  }
}

@Controller("a")
@UseInterceptors(CountInterceptor)
class AController {
  @Get()
  get() {
    return "a";
  }
}

@Controller("b")
@UseInterceptors(CountInterceptor)
class BController {
  @Get()
  @UseInterceptors(CountInterceptor)
  get() {
    return { created };
  }
}

@Module({ controllers: [AController, BController] })
class AppModule {}
```

```http
GET /a
GET /b
```

**20.** Ви хочете обгортати всі відповіді в `{ data }` і окремо серіалізувати сутності (прибирати пароль) через `ClassSerializerInterceptor`. Який з них має бути зовнішнім і як цього досягти?

### Рівень 3. Помилки, час і потоки

**21.** Що поверне сервер? `catchError` повертає запасне значення для будь-якої помилки.

```ts
import { CallHandler, Controller, ExecutionContext, ForbiddenException, Get, Injectable, Module, NestInterceptor, NotFoundException, Param, UseInterceptors } from "@nestjs/common";
import { Observable, catchError, of } from "rxjs";

@Injectable()
class EmptyOnErrorInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(catchError(() => of([])));
  }
}

@Controller("folders")
@UseInterceptors(EmptyOnErrorInterceptor)
class FoldersController {
  @Get(":id/files")
  files(@Param("id") id: string) {
    if (id === "secret") {
      throw new ForbiddenException();
    }
    if (id === "missing") {
      throw new NotFoundException();
    }
    return ["a.txt"];
  }
}

@Module({ controllers: [FoldersController] })
class AppModule {}
```

```http
GET /folders/home/files
GET /folders/secret/files
GET /folders/missing/files
```

**22.** Що поверне сервер? `map` з асинхронною функцією.

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, UseInterceptors } from "@nestjs/common";
import { Observable, map } from "rxjs";

async function loadAuthor(id: number) {
  return { id, name: "Ann" };
}

@Injectable()
class AuthorInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(map(async (post: { authorId: number }) => ({ ...post, author: await loadAuthor(post.authorId) })));
  }
}

@Controller("posts")
@UseInterceptors(AuthorInterceptor)
class PostsController {
  @Get()
  get() {
    return { title: "Hi", authorId: 1 };
  }
}

@Module({ controllers: [PostsController] })
class AppModule {}
```

```http
GET /posts
```

**23.** Що поверне сервер? `map` з асинхронною функцією і ще один interceptor назовні.

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, UseInterceptors } from "@nestjs/common";
import { Observable, map, mergeMap } from "rxjs";

async function loadAuthor(id: number) {
  return { id, name: "Ann" };
}

@Injectable()
class EnvelopeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(map((data) => ({ data })));
  }
}

@Injectable()
class MapAuthorInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(map(async (post: { authorId: number }) => ({ ...post, author: await loadAuthor(post.authorId) })));
  }
}

@Injectable()
class MergeMapAuthorInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(mergeMap(async (post: { authorId: number }) => ({ ...post, author: await loadAuthor(post.authorId) })));
  }
}

@Controller("posts")
@UseInterceptors(EnvelopeInterceptor)
class PostsController {
  @Get("map")
  @UseInterceptors(MapAuthorInterceptor)
  withMap() {
    return { title: "Hi", authorId: 1 };
  }

  @Get("merge-map")
  @UseInterceptors(MergeMapAuthorInterceptor)
  withMergeMap() {
    return { title: "Hi", authorId: 1 };
  }
}

@Module({ controllers: [PostsController] })
class AppModule {}
```

```http
GET /posts/map
GET /posts/merge-map
```

**24.** Що надрукує програма? `retry` і обробник, що падає перші два рази.

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, UseInterceptors } from "@nestjs/common";
import { Observable, retry } from "rxjs";

let attempts = 0;

@Injectable()
class RetryInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(retry(2));
  }
}

@Controller()
@UseInterceptors(RetryInterceptor)
class AppController {
  @Get()
  async get() {
    attempts++;
    console.log("attempt", attempts);
    if (attempts < 3) {
      throw new Error("flaky");
    }
    return { attempts };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /
```

**25.** Що поверне сервер? Обробник повертає `Observable` із затримкою, а interceptor ставить `timeout`.

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, RequestTimeoutException, UseInterceptors } from "@nestjs/common";
import { Observable, TimeoutError, catchError, delay, of, throwError, timeout } from "rxjs";

@Injectable()
class TimeoutInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      timeout(30),
      catchError((err) => throwError(() => (err instanceof TimeoutError ? new RequestTimeoutException("Too slow") : err))),
    );
  }
}

@Controller()
@UseInterceptors(TimeoutInterceptor)
class AppController {
  @Get("quick")
  quick() {
    return of("quick").pipe(delay(5));
  }

  @Get("slow")
  slow() {
    return of("slow").pipe(delay(80));
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /quick
GET /slow
```

**26.** Що надрукує програма? `tap`, `finalize` і помилка в обробнику.

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, UseInterceptors } from "@nestjs/common";
import { Observable, finalize, tap } from "rxjs";

@Injectable()
class TraceInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    console.log("start");
    return next.handle().pipe(
      tap({
        next: () => console.log("next"),
        error: () => console.log("error"),
        complete: () => console.log("complete"),
      }),
      finalize(() => console.log("finalize")),
    );
  }
}

@Controller()
@UseInterceptors(TraceInterceptor)
class AppController {
  @Get("ok")
  ok() {
    return "ok";
  }

  @Get("fail")
  fail() {
    throw new Error("boom");
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /ok
GET /fail
```

**27.** Що поверне сервер? Помилка виникає в `map` уже після обробника.

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, UseInterceptors } from "@nestjs/common";
import { Observable, map } from "rxjs";

@Injectable()
class UpperInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(map((value: { name: string }) => ({ name: value.name.toUpperCase() })));
  }
}

@Controller("users")
@UseInterceptors(UpperInterceptor)
class UsersController {
  @Get("ann")
  ann() {
    console.log("handler ann");
    return { name: "Ann" };
  }

  @Get("ghost")
  ghost() {
    console.log("handler ghost");
    return {};
  }
}

@Module({ controllers: [UsersController] })
class AppModule {}
```

```http
GET /users/ann
GET /users/ghost
```

**28.** Що поверне сервер? Interceptor обмежує потік першим значенням.

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, UseInterceptors } from "@nestjs/common";
import { Observable, interval, map, take } from "rxjs";

@Injectable()
class FirstInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(take(1));
  }
}

@Controller()
@UseInterceptors(FirstInterceptor)
class AppController {
  @Get()
  ticks() {
    return interval(5).pipe(map((i) => ({ tick: i })));
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /
```

**29.** Що поверне сервер? `catchError` прокидає не-HTTP помилку далі.

```ts
import { BadGatewayException, CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, UseInterceptors } from "@nestjs/common";
import { Observable, catchError, throwError } from "rxjs";

class DbError extends Error {}
class UpstreamError extends Error {}

@Injectable()
class UpstreamInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(catchError((err) => throwError(() => (err instanceof UpstreamError ? new BadGatewayException() : err))));
  }
}

@Controller()
@UseInterceptors(UpstreamInterceptor)
class AppController {
  @Get("db")
  db() {
    throw new DbError("connection lost");
  }

  @Get("upstream")
  upstream() {
    throw new UpstreamError("503 from provider");
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /db
GET /upstream
```

### Рівень 4. DI, метадані і контекст

**30.** Що поверне сервер? Interceptor і `@Header()` встановлюють той самий заголовок.

```ts
import { CallHandler, Controller, ExecutionContext, Get, Header, Injectable, Module, NestInterceptor, UseInterceptors } from "@nestjs/common";
import type { Response } from "express";
import { Observable } from "rxjs";

@Injectable()
class CacheControlInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    context.switchToHttp().getResponse<Response>().setHeader("cache-control", "no-store");
    return next.handle();
  }
}

@Controller()
@UseInterceptors(CacheControlInterceptor)
class AppController {
  @Get()
  @Header("cache-control", "max-age=60")
  get() {
    return "ok";
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET / #h=cache-control
```

**31.** Що поверне сервер? `@HttpCode(204)` і interceptor з `map`.

```ts
import { CallHandler, Controller, Delete, ExecutionContext, HttpCode, Injectable, Module, NestInterceptor, UseInterceptors } from "@nestjs/common";
import { Observable, map } from "rxjs";

@Injectable()
class WrapInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(map((data) => ({ data })));
  }
}

@Controller("items")
@UseInterceptors(WrapInterceptor)
class ItemsController {
  @Delete(":id")
  @HttpCode(204)
  remove() {
    return { removed: true };
  }
}

@Module({ controllers: [ItemsController] })
class AppModule {}
```

```http
DELETE /items/1
```

**32.** Що надрукує програма? Interceptor зі станом у полі класу.

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, UseInterceptors } from "@nestjs/common";
import type { Request } from "express";
import { Observable, map } from "rxjs";

@Injectable()
class RequestNameInterceptor implements NestInterceptor {
  private url = "";

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    this.url = context.switchToHttp().getRequest<Request>().url;
    return next.handle().pipe(map((data) => ({ data, url: this.url })));
  }
}

@Controller()
@UseInterceptors(RequestNameInterceptor)
class AppController {
  @Get("slow")
  async slow() {
    await new Promise((resolve) => setTimeout(resolve, 30));
    return "slow";
  }

  @Get("fast")
  fast() {
    return "fast";
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /slow
GET /fast
```

**33.** Що поверне сервер? Глобальний interceptor через `useGlobalInterceptors` залежить від сервісу.

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Observable, map } from "rxjs";

@Injectable()
class VersionService {
  readonly version = "1.4.0";
}

@Injectable()
class VersionInterceptor implements NestInterceptor {
  constructor(private readonly versions: VersionService) {}
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(map((data) => ({ data, version: this.versions.version })));
  }
}

@Controller()
class AppController {
  @Get()
  get() {
    return "ok";
  }
}

@Module({ controllers: [AppController], providers: [VersionService] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
app.useGlobalInterceptors(new VersionInterceptor(app.get(VersionService)));
await app.listen(3000);
```

```http
GET /
```

**34.** Що поверне сервер? `@Res()` без `passthrough` і interceptor.

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, Res, UseInterceptors } from "@nestjs/common";
import type { Response } from "express";
import { Observable, tap } from "rxjs";

@Injectable()
class SpyInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(tap((value) => console.log("interceptor got:", value)));
  }
}

@Controller()
@UseInterceptors(SpyInterceptor)
class AppController {
  @Get()
  get(@Res() res: Response) {
    res.status(200).json({ manual: true });
    return { ignored: true };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /
```

**35.** Що надрукує програма? Interceptor бачить метадані обробника.

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, SetMetadata, UseInterceptors } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { Observable, tap } from "rxjs";

const Audit = (action: string) => SetMetadata("audit", action);

@Injectable()
class AuditInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const action = this.reflector.get<string | undefined>("audit", context.getHandler());
    if (!action) {
      return next.handle();
    }
    return next.handle().pipe(tap(() => console.log("audit:", action)));
  }
}

@Controller("users")
@UseInterceptors(AuditInterceptor)
class UsersController {
  @Get()
  list() {
    return [];
  }

  @Get("export")
  @Audit("users.export")
  export() {
    return "csv";
  }
}

@Module({ controllers: [UsersController] })
class AppModule {}
```

```http
GET /users
GET /users/export
```

**36.** Що поверне сервер? Асинхронний `intercept` кидає виняток до `handle()`.

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, ServiceUnavailableException, UseInterceptors } from "@nestjs/common";
import { Observable } from "rxjs";

@Injectable()
class WarmupInterceptor implements NestInterceptor {
  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    await new Promise((resolve) => setTimeout(resolve, 5));
    throw new ServiceUnavailableException("Cache is warming up");
  }
}

@Controller()
@UseInterceptors(WarmupInterceptor)
class AppController {
  @Get()
  get() {
    console.log("handler");
    return "ok";
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /
```

**37.** Що надрукує програма? Request-scoped interceptor.

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, Scope, UseInterceptors } from "@nestjs/common";
import { Observable } from "rxjs";

let created = 0;

@Injectable({ scope: Scope.REQUEST })
class ScopedInterceptor implements NestInterceptor {
  readonly n = ++created;
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    console.log("interceptor #" + this.n);
    return next.handle();
  }
}

@Controller()
@UseInterceptors(ScopedInterceptor)
class AppController {
  @Get()
  get() {
    return { created };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /
GET /
```

**38.** Що надрукує програма? Interceptor читає статус відповіді до виклику обробника.

```ts
import { CallHandler, Controller, ExecutionContext, Get, HttpCode, Injectable, Module, NestInterceptor, Post, UseInterceptors } from "@nestjs/common";
import type { Response } from "express";
import { Observable } from "rxjs";

@Injectable()
class StatusInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    console.log(context.getHandler().name, "status before handler:", context.switchToHttp().getResponse<Response>().statusCode);
    return next.handle();
  }
}

@Controller()
@UseInterceptors(StatusInterceptor)
class AppController {
  @Get("read")
  read() {
    return "r";
  }

  @Post("create")
  create() {
    return "c";
  }

  @Post("accept")
  @HttpCode(202)
  accept() {
    return "a";
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /read
POST /create
POST /accept
```

**39.** Обробник має кинути 404, якщо сутність не знайдено, але сервіси повертають `null`. Розробник пропонує глобальний interceptor «`null` → `NotFoundException`». Які плюси й мінуси такого рішення?

### Рівень 5. Практика

**40.** Напишіть `LoggingInterceptor`, який для кожного запиту друкує `→ METHOD url`, а після обробки — `← METHOD url ok` або `← METHOD url error ErrorClass`, не змінюючи відповіді і помилки. Маршрути: `GET /ok` → `"fine"`, `GET /bad` кидає `BadRequestException`.

**41.** Напишіть `PaginationInterceptor`: обробники повертають `{ items, total }`, а клієнт має отримати `{ data: items, meta: { total, page, perPage } }`, де `page` і `perPage` — з query (`page`, за замовчуванням 1; `perPage`, за замовчуванням 10). Маршрут `GET /books?page=2&perPage=2` повертає з обробника `{ items: ["C", "D"], total: 5 }`.

**42.** Напишіть `TimeoutInterceptor` з декоратором `@Timeout(ms)`: за замовчуванням ліміт 100 мс, а метод з `@Timeout(20)` має свій. При перевищенні — 408 з повідомленням `"Timed out after N ms"`. Маршрути: `GET /report` (чекає 50 мс) → `"report"`, `GET /quick` з `@Timeout(20)` (чекає 50 мс) → `"quick"`.

**43.** Напишіть `HttpCacheInterceptor`, що кешує відповіді лише `GET`-запитів за `originalUrl` у сервісі `CacheStore` (Map), а для інших методів завжди викликає обробник. Маршрути: `GET /rates` друкує `"computing rates"` і повертає `{ usd: 41 }`; `POST /rates` друкує `"posting"` і повертає `"posted"`.

**44.** Напишіть `NotFoundInterceptor`: якщо обробник повернув `null` або `undefined`, клієнт отримує 404 з повідомленням `"<Entity> not found"`, де назву сутності задає декоратор `@Entity("User")` на контролері. Маршрут `GET /users/:id` повертає `{ id: 1, name: "Ann" }` для `1` і `null` для інших.

**45.** Напишіть `DeprecationInterceptor` з декоратором `@Deprecated(sunsetDate)`: для позначених обробників у відповідь додаються заголовки `deprecation: true` і `sunset: <дата>`, для решти — нічого. Маршрути: `GET /v1/users` з `@Deprecated("2027-01-01")` → `["Ann"]`, `GET /v2/users` → `["Ann"]`.

**46.** Напишіть `RetryInterceptor`, який повторює обробник до двох разів лише для помилок класу `TransientError`, а якщо й третя спроба невдала — віддає 503 з повідомленням `"Upstream unavailable"`. Інші помилки прокидаються без повторів. Маршрути: `GET /flaky` падає `TransientError` двічі, потім повертає `"ok after N"`; `GET /down` завжди падає `TransientError`; `GET /broken` кидає `BadRequestException`. Друкуйте номер спроби в кожному обробнику.

**47.** Напишіть `SnakeCaseInterceptor`, який рекурсивно перетворює ключі відповіді з camelCase на snake_case (в об'єктах і масивах; значення не чіпати). Маршрут `GET /profile` повертає `{ firstName: "Ann", lastLogin: { ipAddress: "10.0.0.1" }, recentOrders: [{ orderId: 1 }] }`.

**48.** Напишіть глобальний interceptor, що додає до кожної відповіді заголовок `x-handler` у форматі `Controller.method` (наприклад, `OrdersController.findAll`). Контролер `OrdersController` має `GET /orders` → `[]` і `POST /orders` → `{ id: 1 }`.

**49.** Опишіть, як ви побудуєте в застосунку наскрізне логування з id запиту: де генерувати id, як він потрапить у логи сервісів і в заголовок відповіді, і яку роль тут відіграють middleware та interceptor.

**50.** Як протестувати interceptor юніт-тестом, не піднімаючи HTTP-сервер?

### Відповіді

1. Результат:

   ```text
   GET /jobs/run?dry=1
   → 200 {"dryRun":true}
   GET /jobs/run
   ▶ job executed
   → 200 {"executed":true}
   ```

2. Результат:

   ```text
   GET /
   → 200 5
   ```
   `tap` викликає функцію заради побічної дії і ігнорує її результат — значення в потоці лишається тим самим. Змінювати значення має `map`.

3. Результат:

   ```text
   GET /null
   → 200
   GET /undefined
   → 200
   GET /zero
   → 200 0
   ```

4. Результат:

   ```text
   GET /
   ▶ object { ready: true }
   → 200 {"ready":true}
   ```

5. Результат:

   ```text
   GET /docs
   → 412 {"message":"If-Match header is required","error":"Precondition Failed","statusCode":412}
   GET /docs
   If-Match: "v1"
   ▶ handler
   → 200 doc
   ```

6. Результат:

   ```text
   GET /
   → 200 [1,2]
   ```
   `next.handle()` повертає «холодний» потік: обробник викликається при кожній підписці. `concat` підписався двічі, тож обробник виконався двічі. Це основа для `retry` (повторити обробник при помилці), але й джерело випадкових подвійних викликів.

7. `✗ рядок 6, TS2355: A function whose declared type is neither 'undefined', 'void', nor 'any' must return a value.`. Тип повернення оголошено як `Observable`, а функція нічого не повертає. Без явного типу компілятор вивів би `void`, і помилка була б уже в невідповідності інтерфейсу `NestInterceptor`. Це найчастіша помилка в interceptors: забутий `return`.

8. Результат:

   ```text
   GET /
   ▶ audit: { id: 1 }
   → 200
   ```
   Функція в `map` нічого не повертає, тож значенням стає `undefined`, і клієнт отримує порожнє тіло зі статусом 200. Для логування беріть `tap`.

9. Результат:

   ```text
   GET /last
   → 200 3
   GET /all
   → 200 [10,20,30]
   ```

10. `✗ рядок 7, TS2322: Type 'Observable<string>' is not assignable to type 'Observable<number>'.`. `NestInterceptor<string, number>` обіцяє, що interceptor отримує рядки і віддає числа, а `map` повертає рядок. Узагальнені параметри не впливають на роботу Nest, але ловлять такі розбіжності між задумом і кодом; правильно — `map((value) => value.length)`.

11. `Observable` однаково представляє синхронний результат, `Promise` і потік з кількома значеннями (SSE, мікросервіси), а також помилку і завершення. Тому interceptor може не лише змінити значення (`map`), а й перехопити помилку (`catchError`), поставити тайм-аут (`timeout`), повторити виклик (`retry`, бо потік холодний), виконати код при будь-якому завершенні (`finalize`) або підмінити потік повністю (`of`) — простою функцією «після» цього не зробити. Middleware ж бачить лише сирі `req`/`res`: код після `next()` не чекає асинхронного обробника, а результат обробника йому недоступний взагалі (лише вже серіалізована відповідь через перехоплення `res.write`). Interceptor отримує значення до серіалізації, знає обробник і його метадані і працює однаково для HTTP, WebSocket і мікросервісів.

12. Результат:

   ```text
   GET /
   ▶ guard
   → 403 {"message":"Forbidden resource","error":"Forbidden","statusCode":403}
   ```
   Guards виконуються раніше за interceptors, і відмова guard не входить у потік `next.handle()` — interceptor навіть не запускається. Порядок декораторів над класом на це не впливає: етапи конвеєра фіксовані.

13. Результат:

   ```text
   POST /ratings {"stars":5}
   → 201 {"ok":true,"stars":5}
   POST /ratings {"stars":"many"}
   → 201 {"ok":false,"reason":"Bad Request Exception"}
   ```
   Pipes виконуються всередині `next.handle()`, тому `BadRequestException` від `ValidationPipe` приходить в interceptor як помилка потоку. `catchError` з `of(...)` перетворив її на звичайне значення, і клієнт отримав 201, хоча дані невалідні. Ковтати всі помилки підряд — небезпечно.

14. Результат:

   ```text
   GET /a
   → 200 {"data":{"items":["x","y"],"count":2}}
   GET /b
   → 200 {"items":{"data":["x","y"]}}
   ```
   Правий interceptor найближчий до обробника і першим отримує результат. У `/b` першим спрацював `WrapInterceptor`, і `CountInterceptor` отримав об'єкт `{ data }` замість масиву: `items.length` — `undefined`, тож поле `count` зникло з JSON.

15. Результат:

   ```text
   GET /
   ▶ APP_INTERCEPTOR
   ▶ useGlobalInterceptors
   → 200 ok
   ```
   `APP_INTERCEPTOR` Nest додає до глобальних ще під час `NestFactory.create()`, а `useGlobalInterceptors` викликається пізніше і дописує свої в кінець списку — тому провайдер виявився зовнішнім.

16. Результат:

   ```text
   GET /a
   → 200 [api] alpha
   GET /b
   → 200 [api] [b] beta
   ```

17. Результат:

   ```text
   GET /posts
   → 200 {"limit":null}
   GET /posts?limit=5
   → 200 {"limit":"5"}
   ```
   В Express 5 `req.query` — геттер, який при кожному зверненні розбирає рядок запиту заново, тож запис у нього губиться. Значення за замовчуванням задавайте в pipe (`DefaultValuePipe`) або в DTO, а додаткові дані кладіть в окреме поле `req`.

18. Результат:

   ```text
   GET /
   → 200 {"from":"interceptor"}
   ```
   Фільтри отримують помилку лише тоді, коли вона вийшла з усіх interceptors. Якщо interceptor перетворив помилку на значення, для Nest запит успішний і фільтр не викликається.

19. Результат:

   ```text
   GET /a
   ▶ interceptor #1
   → 200 a
   GET /b
   ▶ interceptor #1
   ▶ interceptor #1
   → 200 {"created":1}
   ```

20. Серіалізатор має працювати з «сирим» результатом обробника — екземплярами класів із `@Exclude()`, тому він повинен бути ближчим до обробника, тобто **внутрішнім**, а обгортка `{ data }` — **зовнішньою**. Якщо обгортка спрацює раніше, серіалізатор отримає звичайний об'єкт `{ data: user }`; `ClassSerializerInterceptor` обходить вкладені значення, тож пароль, найімовірніше, все одно зникне, але покладатися на це не варто, а для власних серіалізаторів порядок критичний. Досягають так: обгортку реєструють глобально (`APP_INTERCEPTOR` або `useGlobalInterceptors`) — глобальні interceptors завжди зовнішні; серіалізатор — теж глобально, але після обгортки в порядку реєстрації (наступний у списку вкладається глибше), або на рівні контролера/методу. Порядок виходу завжди зворотний до порядку входу.

21. Результат:

   ```text
   GET /folders/home/files
   → 200 ["a.txt"]
   GET /folders/secret/files
   → 200 []
   GET /folders/missing/files
   → 200 []
   ```

22. Результат:

   ```text
   GET /posts
   → 200 {"title":"Hi","authorId":1,"author":{"id":1,"name":"Ann"}}
   ```
   У потоці опинився `Promise`, але перед відправкою Nest чекає на значення, якщо воно є `Promise`, тож клієнт отримав правильну відповідь. Працює це лише тому, що `AuthorInterceptor` — останній оператор на шляху до клієнта.

23. Результат:

   ```text
   GET /posts/map
   → 200 {"data":{}}
   GET /posts/merge-map
   → 200 {"data":{"title":"Hi","authorId":1,"author":{"id":1,"name":"Ann"}}}
   ```
   Зовнішній `EnvelopeInterceptor` отримав від `map(async ...)` сам `Promise` і загорнув його в `{ data }`; Nest розгортає лише верхній рівень відповіді, а `JSON.stringify(promise)` дає `{}`. `mergeMap` підписується на `Promise` і передає далі вже значення, тому працює за будь-якого порядку interceptors.

24. Результат:

   ```text
   GET /
   ▶ attempt 1
   ▶ attempt 2
   ▶ attempt 3
   → 200 {"attempts":3}
   ```
   Потік з `next.handle()` холодний, тож `retry` при помилці підписується знову, а кожна підписка — новий виклик обробника (разом з pipes). Повторювати можна лише ідемпотентні операції: повтор `POST`, який встиг частково записати дані, створить дублікати.

25. Результат:

   ```text
   GET /quick
   → 200 quick
   GET /slow
   → 408 {"message":"Too slow","error":"Request Timeout","statusCode":408}
   ```

26. Результат:

   ```text
   GET /ok
   ▶ start
   ▶ next
   ▶ complete
   ▶ finalize
   → 200 ok
   GET /fail
   ▶ start
   ▶ error
   ▶ finalize
   → 500 {"statusCode":500,"message":"Internal server error"}
   ```

27. Результат:

   ```text
   GET /users/ann
   ▶ handler ann
   → 200 {"name":"ANN"}
   GET /users/ghost
   ▶ handler ghost
   → 500 {"statusCode":500,"message":"Internal server error"}
   ```

28. Результат:

   ```text
   GET /
   → 200 {"tick":0}
   ```
   Нескінченний `interval` сам по собі ніколи не завершився б, і запит зависнув би: для звичайного HTTP-обробника Nest чекає завершення потоку. `take(1)` завершує потік після першого значення, і Nest відправляє його.

29. Результат:

   ```text
   GET /db
   → 500 {"statusCode":500,"message":"Internal server error"}
   GET /upstream
   → 502 {"message":"Bad Gateway","statusCode":502}
   ```

30. Результат:

   ```text
   GET /
   → 200 ok
     cache-control: no-store
   ```
   Заголовки з `@Header()` і статус з `@HttpCode()` Nest встановлює одразу після guards, до interceptors. Interceptor записав той самий заголовок пізніше і перезаписав значення декоратора.

31. Результат:

   ```text
   DELETE /items/1
   → 204
   ```
   Статус 204 «No Content» за протоколом HTTP не має тіла, тож Node відкидає те, що Nest намагається записати, хоч би що повернув обробник чи interceptor.

32. Результат:

   ```text
   GET /slow
   → 200 {"data":"slow","url":"/fast"}
   GET /fast
   → 200 {"data":"fast","url":"/fast"}
   ```
   Interceptor — спільний синглтон. Поки `/slow` чекав, `/fast` перезаписав `this.url`, і відповідь першого запиту отримала чужий URL. Значення, потрібні в `.pipe(...)`, зберігайте в локальних змінних `intercept` — замикання збереже їх для свого запиту.

33. Результат:

   ```text
   GET /
   → 200 {"data":"ok","version":"1.4.0"}
   ```
   Поза контейнером залежності можна передати вручну через `app.get(...)` — це працює для синглтонів. Але так interceptor не потрапить у тестові модулі автоматично, а request-scoped залежності взагалі недоступні; `APP_INTERCEPTOR` надійніший.

34. Результат:

   ```text
   GET /
   ▶ interceptor got: { ignored: true }
   → 200 {"manual":true}
   ```
   Interceptor бачить значення, яке повернув обробник, але з `@Res()` Nest не відправляє його клієнту: відповідь уже сформовано вручну. Тому `map` у такому обробнику марний, а повернуте значення — мертвий код.

35. Результат:

   ```text
   GET /users
   → 200 []
   GET /users/export
   ▶ audit: users.export
   → 200 csv
   ```

36. Результат:

   ```text
   GET /
   → 503 {"message":"Cache is warming up","error":"Service Unavailable","statusCode":503}
   ```

37. Результат:

   ```text
   GET /
   ▶ interceptor #1
   → 200 {"created":1}
   GET /
   ▶ interceptor #2
   → 200 {"created":2}
   ```

38. Результат:

   ```text
   GET /read
   ▶ read status before handler: 200
   → 200 r
   POST /create
   ▶ create status before handler: 201
   → 201 c
   POST /accept
   ▶ accept status before handler: 202
   → 202 a
   ```
   Статус за замовчуванням (200 для `GET`, 201 для `POST`) або з `@HttpCode` уже встановлено в `res` до запуску interceptors. Тому interceptor може його прочитати (наприклад, для логів) і перевизначити.

39. Плюси: обробники стають коротшими (`return this.users.findOne(id)` без перевірок), поведінка однакова для всього API, і її легко ввімкнути одним `APP_INTERCEPTOR`. Мінуси: interceptor не розрізняє «не знайдено» і «законно порожній результат» — маршрути, де `null` є нормальною відповіддю (`GET /me/avatar` без аватара, налаштування за замовчуванням), почнуть віддавати 404, тож знадобиться метадана-виняток (`@AllowNull()`); повідомлення про помилку буде загальним, без назви сутності й id; логіка «чого саме бракує» сховалася від читача обробника. Компроміс: застосовувати interceptor не глобально, а на контролерах типу CRUD, або кидати `NotFoundException` у сервісі чи репозиторії (`findOneOrFail`), де відомо, що саме шукали.

40. Один з розв'язків:

   ```ts
   import { BadRequestException, CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor } from "@nestjs/common";
   import { APP_INTERCEPTOR } from "@nestjs/core";
   import type { Request } from "express";
   import { Observable, tap } from "rxjs";
   
   @Injectable()
   class LoggingInterceptor implements NestInterceptor {
     intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
       const { method, url } = context.switchToHttp().getRequest<Request>();
       console.log(`→ ${method} ${url}`);
       return next.handle().pipe(
         tap({
           next: () => console.log(`← ${method} ${url} ok`),
           error: (err: Error) => console.log(`← ${method} ${url} error ${err.constructor.name}`),
         }),
       );
     }
   }
   
   @Controller()
   class AppController {
     @Get("ok")
     ok() {
       return "fine";
     }
   
     @Get("bad")
     bad() {
       throw new BadRequestException();
     }
   }
   
   @Module({ controllers: [AppController], providers: [{ provide: APP_INTERCEPTOR, useClass: LoggingInterceptor }] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /ok
   ▶ → GET /ok
   ▶ ← GET /ok ok
   → 200 fine
   GET /bad
   ▶ → GET /bad
   ▶ ← GET /bad error BadRequestException
   → 400 {"message":"Bad Request","statusCode":400}
   ```

41. Один з розв'язків:

   ```ts
   import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, UseInterceptors } from "@nestjs/common";
   import type { Request } from "express";
   import { Observable, map } from "rxjs";
   
   type Page<T> = { items: T[]; total: number };
   type Paginated<T> = { data: T[]; meta: { total: number; page: number; perPage: number } };
   
   @Injectable()
   class PaginationInterceptor<T> implements NestInterceptor<Page<T>, Paginated<T>> {
     intercept(context: ExecutionContext, next: CallHandler<Page<T>>): Observable<Paginated<T>> {
       const query = context.switchToHttp().getRequest<Request>().query;
       const page = Number(query.page ?? 1);
       const perPage = Number(query.perPage ?? 10);
       return next.handle().pipe(map(({ items, total }) => ({ data: items, meta: { total, page, perPage } })));
     }
   }
   
   @Controller("books")
   @UseInterceptors(PaginationInterceptor)
   class BooksController {
     @Get()
     list() {
       return { items: ["C", "D"], total: 5 };
     }
   }
   
   @Module({ controllers: [BooksController] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /books?page=2&perPage=2
   → 200 {"data":["C","D"],"meta":{"total":5,"page":2,"perPage":2}}
   GET /books
   → 200 {"data":["C","D"],"meta":{"total":5,"page":1,"perPage":10}}
   ```

42. Один з розв'язків:

   ```ts
   import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, RequestTimeoutException } from "@nestjs/common";
   import { APP_INTERCEPTOR, Reflector } from "@nestjs/core";
   import { Observable, TimeoutError, catchError, throwError, timeout } from "rxjs";
   
   const Timeout = Reflector.createDecorator<number>();
   
   @Injectable()
   class TimeoutInterceptor implements NestInterceptor {
     constructor(private readonly reflector: Reflector) {}
     intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
       const ms = this.reflector.getAllAndOverride(Timeout, [context.getHandler(), context.getClass()]) ?? 100;
       return next.handle().pipe(
         timeout(ms),
         catchError((err) => throwError(() => (err instanceof TimeoutError ? new RequestTimeoutException(`Timed out after ${ms} ms`) : err))),
       );
     }
   }
   
   const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
   
   @Controller()
   class AppController {
     @Get("report")
     async report() {
       await wait(50);
       return "report";
     }
   
     @Get("quick")
     @Timeout(20)
     async quick() {
       await wait(50);
       return "quick";
     }
   }
   
   @Module({ controllers: [AppController], providers: [{ provide: APP_INTERCEPTOR, useClass: TimeoutInterceptor }] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /report
   → 200 report
   GET /quick
   → 408 {"message":"Timed out after 20 ms","error":"Request Timeout","statusCode":408}
   ```

43. Один з розв'язків:

   ```ts
   import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, Post, UseInterceptors } from "@nestjs/common";
   import type { Request } from "express";
   import { Observable, of, tap } from "rxjs";
   
   @Injectable()
   class CacheStore {
     readonly entries = new Map<string, unknown>();
   }
   
   @Injectable()
   class HttpCacheInterceptor implements NestInterceptor {
     constructor(private readonly store: CacheStore) {}
     intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
       const req = context.switchToHttp().getRequest<Request>();
       if (req.method !== "GET") {
         return next.handle();
       }
       const key = req.originalUrl;
       if (this.store.entries.has(key)) {
         return of(this.store.entries.get(key));
       }
       return next.handle().pipe(tap((value) => this.store.entries.set(key, value)));
     }
   }
   
   @Controller("rates")
   @UseInterceptors(HttpCacheInterceptor)
   class RatesController {
     @Get()
     rates() {
       console.log("computing rates");
       return { usd: 41 };
     }
   
     @Post()
     post() {
       console.log("posting");
       return "posted";
     }
   }
   
   @Module({ controllers: [RatesController], providers: [CacheStore] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /rates
   ▶ computing rates
   → 200 {"usd":41}
   GET /rates
   → 200 {"usd":41}
   POST /rates
   ▶ posting
   → 201 posted
   POST /rates
   ▶ posting
   → 201 posted
   ```

44. Один з розв'язків:

   ```ts
   import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, NotFoundException, Param, UseInterceptors } from "@nestjs/common";
   import { Reflector } from "@nestjs/core";
   import { Observable, map } from "rxjs";
   
   const Entity = Reflector.createDecorator<string>();
   
   @Injectable()
   class NotFoundInterceptor implements NestInterceptor {
     constructor(private readonly reflector: Reflector) {}
     intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
       const entity = this.reflector.getAllAndOverride(Entity, [context.getHandler(), context.getClass()]) ?? "Resource";
       return next.handle().pipe(
         map((value) => {
           if (value === null || value === undefined) {
             throw new NotFoundException(`${entity} not found`);
           }
           return value;
         }),
       );
     }
   }
   
   @Controller("users")
   @Entity("User")
   @UseInterceptors(NotFoundInterceptor)
   class UsersController {
     @Get(":id")
     findOne(@Param("id") id: string) {
       return id === "1" ? { id: 1, name: "Ann" } : null;
     }
   }
   
   @Module({ controllers: [UsersController] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /users/1
   → 200 {"id":1,"name":"Ann"}
   GET /users/2
   → 404 {"message":"User not found","error":"Not Found","statusCode":404}
   ```
   Виняток, кинутий усередині `map`, RxJS перетворює на помилку потоку, а Nest передає її у фільтри — окремий `throwError` не потрібен.

45. Один з розв'язків:

   ```ts
   import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor } from "@nestjs/common";
   import { APP_INTERCEPTOR, Reflector } from "@nestjs/core";
   import type { Response } from "express";
   import { Observable } from "rxjs";
   
   const Deprecated = Reflector.createDecorator<string>();
   
   @Injectable()
   class DeprecationInterceptor implements NestInterceptor {
     constructor(private readonly reflector: Reflector) {}
     intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
       const sunset = this.reflector.getAllAndOverride(Deprecated, [context.getHandler(), context.getClass()]);
       if (sunset) {
         const res = context.switchToHttp().getResponse<Response>();
         res.setHeader("deprecation", "true");
         res.setHeader("sunset", sunset);
       }
       return next.handle();
     }
   }
   
   @Controller()
   class UsersController {
     @Get("v1/users")
     @Deprecated("2027-01-01")
     v1() {
       return ["Ann"];
     }
   
     @Get("v2/users")
     v2() {
       return ["Ann"];
     }
   }
   
   @Module({ controllers: [UsersController], providers: [{ provide: APP_INTERCEPTOR, useClass: DeprecationInterceptor }] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /v1/users
   → 200 ["Ann"]
     deprecation: true
     sunset: 2027-01-01
   GET /v2/users
   → 200 ["Ann"]
   ```

46. Один з розв'язків:

   ```ts
   import { BadRequestException, CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, ServiceUnavailableException, UseInterceptors } from "@nestjs/common";
   import { Observable, catchError, retry, throwError } from "rxjs";
   
   class TransientError extends Error {}
   
   @Injectable()
   class RetryInterceptor implements NestInterceptor {
     intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
       return next.handle().pipe(
         retry({
           count: 2,
           delay: (err) => (err instanceof TransientError ? [0] : throwError(() => err)),
         }),
         catchError((err) => throwError(() => (err instanceof TransientError ? new ServiceUnavailableException("Upstream unavailable") : err))),
       );
     }
   }
   
   let flaky = 0;
   let down = 0;
   let broken = 0;
   
   @Controller()
   @UseInterceptors(RetryInterceptor)
   class AppController {
     @Get("flaky")
     flaky() {
       flaky++;
       console.log("flaky attempt", flaky);
       if (flaky < 3) {
         throw new TransientError();
       }
       return `ok after ${flaky}`;
     }
   
     @Get("down")
     down() {
       down++;
       console.log("down attempt", down);
       throw new TransientError();
     }
   
     @Get("broken")
     broken() {
       broken++;
       console.log("broken attempt", broken);
       throw new BadRequestException();
     }
   }
   
   @Module({ controllers: [AppController] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /flaky
   ▶ flaky attempt 1
   ▶ flaky attempt 2
   ▶ flaky attempt 3
   → 200 ok after 3
   GET /down
   ▶ down attempt 1
   ▶ down attempt 2
   ▶ down attempt 3
   → 503 {"message":"Upstream unavailable","error":"Service Unavailable","statusCode":503}
   GET /broken
   ▶ broken attempt 1
   → 400 {"message":"Bad Request","statusCode":400}
   ```
   `retry({ delay })` повторює підписку, коли `delay` повертає потік зі значенням (тут масив `[0]` — повтор одразу), і завершується з помилкою, коли `delay` повертає `throwError`. Так повторюються лише тимчасові збої.

47. Один з розв'язків:

   ```ts
   import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, UseInterceptors } from "@nestjs/common";
   import { Observable, map } from "rxjs";
   
   function toSnake(value: unknown): unknown {
     if (Array.isArray(value)) {
       return value.map(toSnake);
     }
     if (value && typeof value === "object" && value.constructor === Object) {
       return Object.fromEntries(Object.entries(value).map(([key, v]) => [key.replace(/[A-Z]/g, (c) => "_" + c.toLowerCase()), toSnake(v)]));
     }
     return value;
   }
   
   @Injectable()
   class SnakeCaseInterceptor implements NestInterceptor {
     intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
       return next.handle().pipe(map(toSnake));
     }
   }
   
   @Controller("profile")
   @UseInterceptors(SnakeCaseInterceptor)
   class ProfileController {
     @Get()
     get() {
       return { firstName: "Ann", lastLogin: { ipAddress: "10.0.0.1" }, recentOrders: [{ orderId: 1 }] };
     }
   }
   
   @Module({ controllers: [ProfileController] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /profile
   → 200 {"first_name":"Ann","last_login":{"ip_address":"10.0.0.1"},"recent_orders":[{"order_id":1}]}
   ```
   Перевірка `value.constructor === Object` залишає без змін `Date`, екземпляри класів і буфери: інакше `Date` перетворилася б на порожній об'єкт.

48. Один з розв'язків:

   ```ts
   import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, Post } from "@nestjs/common";
   import { APP_INTERCEPTOR } from "@nestjs/core";
   import type { Response } from "express";
   import { Observable } from "rxjs";
   
   @Injectable()
   class HandlerHeaderInterceptor implements NestInterceptor {
     intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
       const name = `${context.getClass().name}.${context.getHandler().name}`;
       context.switchToHttp().getResponse<Response>().setHeader("x-handler", name);
       return next.handle();
     }
   }
   
   @Controller("orders")
   class OrdersController {
     @Get()
     findAll() {
       return [];
     }
   
     @Post()
     create() {
       return { id: 1 };
     }
   }
   
   @Module({ controllers: [OrdersController], providers: [{ provide: APP_INTERCEPTOR, useClass: HandlerHeaderInterceptor }] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /orders
   → 200 []
     x-handler: OrdersController.findAll
   POST /orders
   → 201 {"id":1}
     x-handler: OrdersController.create
   ```

49. Id запиту генерують якомога раніше — у middleware (або `app.use`): беруть вхідний `x-request-id` чи створюють `randomUUID()`, кладуть у `req.id`, ставлять заголовок відповіді `x-request-id` і запускають решту обробки всередині `asyncLocalStorage.run({ requestId }, next)` — тоді логер у будь-якому сервісі дістає id зі сховища без передачі параметрами (або використовують `nestjs-cls`). Middleware тут потрібне тому, що воно бачить і запити, які не дійдуть до обробника (404, відмова guard), і найраніше створює контекст. Interceptor (глобальний, через `APP_INTERCEPTOR`) логує сам виклик обробника: назву контролера й методу з `ExecutionContext`, тривалість через `finalize`, успіх чи клас помилки через `tap({ next, error })`, і за потреби бере метадані (`@Audit`). Помилки, що не дійшли до interceptor (guards, middleware), логує глобальний exception filter, теж беручи id з контексту. Так кожен рядок логу має id, а клієнт отримує його в заголовку для звернень у підтримку.

50. Interceptor — звичайний клас: його створюють напряму (`new EnvelopeInterceptor(new Reflector())`) або з `Test.createTestingModule`. `ExecutionContext` підробляють об'єктом з потрібними методами (`switchToHttp().getRequest()`, `getHandler()`, `getClass()`), а `CallHandler` — об'єктом `{ handle: () => of(value) }` чи `{ handle: () => throwError(() => err) }`. Далі викликають `interceptor.intercept(ctx, handler)` і перевіряють потік: `await lastValueFrom(result$)` для значення або `await expect(lastValueFrom(result$)).rejects.toThrow(RequestTimeoutException)` для помилки; для тайм-аутів зручні фейкові таймери чи `TestScheduler` з RxJS. Окремо перевіряють, що `handle` не викликається (кеш) — через `jest.fn()`. Інтеграційно interceptor перевіряють e2e-тестом з `supertest`, а в інших тестах його можна підмінити через `overrideInterceptor(X).useValue(...)` ([testing.md](testing.md)).
