# NestJS: життєвий цикл запиту

Middleware, guards, interceptors, pipes, filters — кожен механізм окремо зрозумілий, але в реальному застосунку вони працюють разом: глобальні, на контролері, на методі, на параметрі. Ця нотатка складає їх в одну картину: **у якому порядку** все виконується, **що пропускається** при відмові чи помилці, **що бачить** кожен етап і **куди** класти яку логіку. Це підсумкова нотатка до блоку про конвеєр запиту.

Пов'язані нотатки: [NestJS — зміст](NestJS%20—%20зміст.md), [middleware.md](middleware.md), [guards.md](guards.md), [interceptors.md](interceptors.md), [pipes-and-validation.md](pipes-and-validation.md), [exception-filters.md](exception-filters.md), [custom-decorators-and-execution-context.md](custom-decorators-and-execution-context.md), [injection-scopes-and-module-ref.md](injection-scopes-and-module-ref.md).

Під прикладами стоїть блок результатів: `▶` — вивід у консоль, `GET /path` і `→ 200 …` — запит і відповідь (з окремими заголовками, якщо вони важливі), `💥` — виняток, `✗ рядок N, TSxxxx` — помилка компіляції TypeScript.

---

## 1. Загальна схема

```text
запит
  │
  ├─ 1. middleware: app.use() → модульні (@Global → кореневий → інші)
  ├─ 2. guards: глобальні → контролера → методу
  ├─ 3. interceptors «до»: глобальні → контролера → методу
  ├─ 4. pipes: глобальні → контролера → методу → параметра
  ├─ 5. обробник (і сервіси, які він викликає)
  ├─ 6. interceptors «після»: методу → контролера → глобальні
  │
  └─ помилка на будь-якому кроці → 7. exception filter: методу → контролера → глобальні (один)
відповідь
```

Три речі, які варто запам'ятати:

- до обробника все йде **ззовні всередину** (глобальне → контролер → метод), а interceptors на зворотному шляху — **зсередини назовні**;
- exception filters — єдиний механізм, де спершу перевіряється **найближчий** до обробника рівень;
- помилка на будь-якому кроці **зупиняє** решту прямого шляху; далі — лише interceptors «після» (якщо помилка виникла всередині `next.handle()`) і фільтр.

## 2. Повна трасa

Один застосунок, де кожен механізм є на кожному рівні й друкує своє ім'я:

```ts
import { ArgumentsHost, CallHandler, CanActivate, Catch, Controller, ExceptionFilter, ExecutionContext, Get, Injectable, MiddlewareConsumer, Module, NestInterceptor, NestModule, Param, PipeTransform, Query, UseFilters, UseGuards, UseInterceptors, UsePipes } from "@nestjs/common";
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE, NestFactory } from "@nestjs/core";
import type { NextFunction, Request, Response } from "express";
import { Observable, tap } from "rxjs";

const guard = (name: string) => {
  @Injectable()
  class G implements CanActivate {
    canActivate(context: ExecutionContext) {
      console.log("guard", name);
      return context.switchToHttp().getRequest<Request>().query.deny !== name;
    }
  }
  return G;
};

const interceptor = (name: string) => {
  @Injectable()
  class I implements NestInterceptor {
    intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
      console.log("interceptor before", name);
      return next.handle().pipe(tap(() => console.log("interceptor after", name)));
    }
  }
  return I;
};

const pipe = (name: string) => {
  @Injectable()
  class P implements PipeTransform {
    transform(value: unknown, meta: { type: string; data?: string }) {
      console.log("pipe", name, "→", meta.data ?? meta.type);
      return value;
    }
  }
  return P;
};

const filter = (name: string) => {
  @Catch()
  class F implements ExceptionFilter {
    catch(exception: Error, host: ArgumentsHost) {
      console.log("filter", name);
      host.switchToHttp().getResponse<Response>().status(500).json({ filter: name });
    }
  }
  return F;
};

@Controller("cats")
@UseGuards(guard("controller"))
@UseInterceptors(interceptor("controller"))
@UsePipes(pipe("controller"))
@UseFilters(filter("controller"))
class CatsController {
  @Get(":id")
  @UseGuards(guard("method"))
  @UseInterceptors(interceptor("method"))
  @UsePipes(pipe("method"))
  @UseFilters(filter("method"))
  findOne(@Param("id", pipe("param")) id: string, @Query("fail") fail?: string) {
    console.log("handler");
    if (fail) {
      throw new Error("handler failed");
    }
    return { id };
  }
}

@Module({
  controllers: [CatsController],
  providers: [
    { provide: APP_GUARD, useClass: guard("global") },
    { provide: APP_INTERCEPTOR, useClass: interceptor("global") },
    { provide: APP_PIPE, useClass: pipe("global") },
    { provide: APP_FILTER, useClass: filter("global") },
  ],
})
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply((req: Request, res: Response, next: NextFunction) => {
        console.log("module middleware");
        next();
      })
      .forRoutes("{*path}");
  }
}

const app = await NestFactory.create(AppModule, { logger: false });
app.use((req: Request, res: Response, next: NextFunction) => {
  console.log("app.use middleware");
  next();
});
await app.listen(3000);
```

```text
GET /cats/1
▶ app.use middleware
▶ module middleware
▶ guard global
▶ guard controller
▶ guard method
▶ interceptor before global
▶ interceptor before controller
▶ interceptor before method
▶ pipe global → fail
▶ pipe global → id
▶ pipe controller → fail
▶ pipe controller → id
▶ pipe method → fail
▶ pipe method → id
▶ pipe param → id
▶ handler
▶ interceptor after method
▶ interceptor after controller
▶ interceptor after global
→ 200 {"id":"1"}
```

Порядок pipes у цьому прикладі варто розібрати окремо:

- рівні йдуть як завжди: глобальні → контролера → методу, і лише потім pipes самого параметра (`@Param("id", P)`);
- на кожному рівні pipe обробляє **всі** параметри, починаючи з **останнього**: `fail`, потім `id`. Так виходить тому, що параметри обробляються паралельно (`Promise.all`), а кожен крок pipes — асинхронний, тож виклики різних параметрів перемежовуються рівень за рівнем;
- для асинхронних pipes, що чекають на щось різний час, порядок між параметрами вже не гарантований ([pipes-and-validation.md](pipes-and-validation.md)). Залежати від нього не варто: pipe має працювати з одним параметром незалежно від інших.

### Шлях помилки

Той самий застосунок, але обробник кидає виняток:

```ts
import { ArgumentsHost, CallHandler, CanActivate, Catch, Controller, ExceptionFilter, ExecutionContext, Get, Injectable, Module, NestInterceptor, Query, UseFilters, UseGuards, UseInterceptors } from "@nestjs/common";
import { APP_FILTER, APP_INTERCEPTOR } from "@nestjs/core";
import type { Request, Response } from "express";
import { Observable, tap } from "rxjs";

const interceptor = (name: string) => {
  @Injectable()
  class I implements NestInterceptor {
    intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
      console.log("interceptor before", name);
      return next.handle().pipe(
        tap({
          next: () => console.log("interceptor after", name),
          error: (err: Error) => console.log("interceptor saw error", name, "-", err.message),
        }),
      );
    }
  }
  return I;
};

const filter = (name: string) => {
  @Catch()
  class F implements ExceptionFilter {
    catch(exception: Error, host: ArgumentsHost) {
      console.log("filter", name);
      host.switchToHttp().getResponse<Response>().status(500).json({ filter: name, message: exception.message });
    }
  }
  return F;
};

@Injectable()
class DenyGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    console.log("guard");
    return context.switchToHttp().getRequest<Request>().query.deny !== "1";
  }
}

@Controller("cats")
@UseInterceptors(interceptor("controller"))
@UseFilters(filter("controller"))
@UseGuards(DenyGuard)
class CatsController {
  @Get()
  findAll(@Query("fail") fail?: string) {
    console.log("handler");
    if (fail) {
      throw new Error("handler failed");
    }
    return [];
  }
}

@Module({
  controllers: [CatsController],
  providers: [
    { provide: APP_INTERCEPTOR, useClass: interceptor("global") },
    { provide: APP_FILTER, useClass: filter("global") },
  ],
})
class AppModule {}
```

```text
GET /cats?fail=1
▶ guard
▶ interceptor before global
▶ interceptor before controller
▶ handler
▶ interceptor saw error controller - handler failed
▶ interceptor saw error global - handler failed
▶ filter controller
→ 500 {"filter":"controller","message":"handler failed"}
GET /cats?deny=1
▶ guard
▶ filter controller
→ 500 {"filter":"controller","message":"Forbidden resource"}
```

- Помилка обробника пройшла крізь interceptors у зворотному порядку (кожен міг її перехопити `catchError`), а потім потрапила в **найближчий** фільтр — контролера. Глобальний фільтр не викликався.
- Відмова guard сталася **до** interceptors: вони не запускалися взагалі, і помилку одразу отримав фільтр.

## 3. Що бачить кожен етап

| Етап | Знає обробник і метадані | Бачить тіло | Параметри | Бачить результат |
|---|---|---|---|---|
| middleware | ні | так (Express), ні (Fastify) | `req.params` — лише захоплення шаблону middleware, не маршруту | ні |
| guard | так (`ExecutionContext`) | так, сире | сирі рядки | ні |
| interceptor «до» | так | так, сире | сирі рядки | ні |
| pipe | лише тип і метатип параметра (`ArgumentMetadata`) | тільки свій параметр | перетворює | ні |
| обробник | — | після pipes | після pipes | — |
| interceptor «після» | так | — | — | так, до серіалізації |
| filter | ні (`ArgumentsHost`, обробник не заданий) | так | сирі | ні, лише виняток |

Звідси правила розміщення:

- **автентифікація** (розібрати токен) — guard або middleware; **авторизація** (ролі, політики) — guard;
- **валідація і перетворення вхідних даних** — pipes;
- **форма відповіді, кеш, тайм-аут, вимір часу обробника** — interceptor;
- **формат помилок, логування збоїв** — filter;
- **сирі HTTP-речі** (CORS, helmet, cookies, compression, id запиту, `AsyncLocalStorage`) — middleware.

## 4. Коли встановлюються статус і заголовки

Статус за замовчуванням (200, для `POST` — 201) або з `@HttpCode()`, а також заголовки з `@Header()` Nest записує в `res` **після guards і до interceptors**. Тіло відправляється після того, як потік interceptors видав значення. Тому interceptor може змінити статус і заголовки, а guard — ні (guard бачить ще «чистий» `res`, а його зміни статусу перезапише `@HttpCode` або значення за замовчуванням).

```ts
import { CallHandler, CanActivate, Controller, ExecutionContext, Header, HttpCode, Injectable, Module, NestInterceptor, Post, UseGuards, UseInterceptors } from "@nestjs/common";
import type { Response } from "express";
import { Observable } from "rxjs";

@Injectable()
class StatusGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const res = context.switchToHttp().getResponse<Response>();
    console.log("guard sees status", res.statusCode, "header", res.getHeader("x-source"));
    res.status(418);
    return true;
  }
}

@Injectable()
class StatusInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const res = context.switchToHttp().getResponse<Response>();
    console.log("interceptor sees status", res.statusCode, "header", res.getHeader("x-source"));
    return next.handle();
  }
}

@Controller("jobs")
class JobsController {
  @Post()
  @HttpCode(202)
  @Header("x-source", "decorator")
  @UseGuards(StatusGuard)
  @UseInterceptors(StatusInterceptor)
  create() {
    return { queued: true };
  }
}

@Module({ controllers: [JobsController] })
class AppModule {}
```

```text
POST /jobs
▶ guard sees status 200 header undefined
▶ interceptor sees status 202 header decorator
→ 202 {"queued":true}
  x-source: decorator
```

## 5. Request-scoped провайдери в циклі

Якщо контролер (або щось у його графі залежностей) request-scoped, Nest створює ці екземпляри **на кожен запит**, до того як запустити guards: guards, interceptors і pipes, оголошені класами, теж можуть бути request-scoped і отримувати `REQUEST`. Синглтони ж створюються один раз під час запуску.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Inject, Injectable, Module, Scope, UseGuards } from "@nestjs/common";
import { REQUEST } from "@nestjs/core";
import type { Request } from "express";

@Injectable({ scope: Scope.REQUEST })
class RequestContext {
  readonly user: string;
  constructor(@Inject(REQUEST) req: Request) {
    this.user = String(req.headers["x-user"] ?? "anonymous");
    console.log("RequestContext created for", this.user);
  }
}

@Injectable()
class LogGuard implements CanActivate {
  canActivate() {
    console.log("guard");
    return true;
  }
}

@Controller("me")
@UseGuards(LogGuard)
class MeController {
  constructor(private readonly ctx: RequestContext) {
    console.log("MeController created");
  }

  @Get()
  me() {
    console.log("handler");
    return { user: this.ctx.user };
  }
}

@Module({ controllers: [MeController], providers: [RequestContext] })
class AppModule {}
```

```text
GET /me
x-user: ann
▶ RequestContext created for ann
▶ MeController created
▶ guard
▶ handler
→ 200 {"user":"ann"}
GET /me
▶ RequestContext created for anonymous
▶ MeController created
▶ guard
▶ handler
→ 200 {"user":"anonymous"}
```

Ціну request scope видно: на кожен запит — новий граф об'єктів. Альтернативи — `AsyncLocalStorage` (`nestjs-cls`) або передача даних через `req` ([injection-scopes-and-module-ref.md](injection-scopes-and-module-ref.md)).

## 6. Після відповіді

Відповідь відправлено — цикл Nest завершено. Але код ще може виконуватися: асинхронна робота, яку обробник запустив без `await`, події `res.on("finish")`, тайм-аути interceptors, що не скасували роботу. Такий код уже не може змінити відповідь, а його помилки не потрапляють у фільтри.

```ts
import { Controller, Get, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

function timing(req: Request, res: Response, next: NextFunction) {
  res.on("finish", () => console.log("finish:", req.method, req.originalUrl, res.statusCode));
  next();
}

@Controller()
class AppController {
  @Get()
  get() {
    setTimeout(() => console.log("background work done"), 5);
    console.log("handler returns");
    return "ok";
  }
}

@Module({ controllers: [AppController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(timing).forRoutes("{*path}");
  }
}
```

```text
GET /
▶ handler returns
▶ finish: GET / 200
▶ background work done
→ 200 ok
GET /missing
▶ finish: GET /missing 404
→ 404 {"message":"Cannot GET /missing","error":"Not Found","statusCode":404}
```

`res.on("finish")` у middleware — надійний спосіб логувати **кожен** запит з остаточним статусом, включно з 404 і відмовами guards, яких interceptor не бачить.

---

## Кілька способів зрозуміти

Ключовий приклад — повна траса з розділу 2.

**1. Як аеропорт.** Middleware — вхід у термінал і рамка безпеки для всіх. Guards — контроль на гейті конкретного рейсу: перевіряють посадковий саме на цей рейс. Interceptors — бортпровідники: зустрічають до польоту і проводжають після. Pipes — перевірка й розкладання багажу перед посадкою. Обробник — сам політ. Filter — служба, яка розбирається з будь-якою проблемою, і звертаються до найближчої.

**2. Як вкладені функції.** `middleware(() => guards(() => interceptors(() => pipes(() => handler()))))`, а все разом — у `try/catch`, де `catch` — це фільтр. Код «до» виконується ззовні всередину, «після» — зсередини назовні.

**3. Через інформацію.** Кожен наступний етап знає більше: middleware — лише HTTP, guard — ще й обробник з метаданими, pipe — ще й тип параметра, обробник — уже валідні дані, interceptor «після» — ще й результат. Логіку кладуть на найраніший етап, якому вистачає інформації: так відмова коштує найменше.

**4. Через ціну відмови.** Відмова в middleware чи guard дешева: не створюються DTO, не йдуть запити в БД. Відмова в pipe — після роботи всіх guards і interceptors. Помилка в обробнику — після всього. Дешеві й загальні перевірки — раніше, дорогі й специфічні — пізніше.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| перевірка прав у pipe чи сервісі | неавторизований запит валідує тіло і, можливо, звертається до БД | guard |
| очікування, що interceptor залогує відмову guard чи 404 | interceptor не викликається | `res.on("finish")` у middleware або глобальний фільтр |
| очікування, що глобальний фільтр побачить помилку, яку вже обробив фільтр контролера | спрацьовує лише найближчий | спільний базовий клас фільтрів або логування в interceptor |
| `ParseIntPipe` і очікування числа в guard | у guard — рядок | `Number()` у guard або перевірка після pipes |
| зміна статусу в guard | перезаписується `@HttpCode`/значенням за замовчуванням | interceptor або `@HttpCode` |
| логіка «після відповіді» в `tap` interceptor для всіх запитів | не спрацьовує при відмові guard і 404 | `res.on("finish")` |
| request-scoped залежність у «гарячому» контролері без потреби | новий граф об'єктів на кожен запит | `AsyncLocalStorage`, дані в `req` |
| незавершена фонова робота без обробки помилок | `unhandledRejection` поза фільтрами | `await` або власний `catch` і лог |

## Шпаргалка

```text
1. app.use()            ─┐
2. consumer.apply()      │ middleware: сирі req/res, без обробника
3. guards               ─┤ global(APP_GUARD → useGlobalGuards) → controller → method
   status/@Header       ─┤ встановлюються тут
4. interceptors before  ─┤ global → controller → method
5. pipes                ─┤ global → controller → method → param, для кожного параметра
6. handler
7. interceptors after   ─┤ method → controller → global
8. filters (on error)   ─┘ method → controller → global, перший збіг; у межах рівня — з кінця
```

## Задачі для закріплення

### Рівень 1. Порядок

**1.** Що надрукує програма?

```ts
import { CallHandler, CanActivate, Controller, ExecutionContext, Get, Injectable, MiddlewareConsumer, Module, NestInterceptor, NestModule, PipeTransform, Query, UseGuards, UseInterceptors } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";
import { Observable, tap } from "rxjs";

@Injectable()
class G implements CanActivate {
  canActivate() {
    console.log("guard");
    return true;
  }
}

@Injectable()
class I implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    console.log("interceptor in");
    return next.handle().pipe(tap(() => console.log("interceptor out")));
  }
}

@Injectable()
class P implements PipeTransform {
  transform(value: unknown) {
    console.log("pipe");
    return value;
  }
}

@Controller()
class AppController {
  @Get()
  @UseInterceptors(I)
  @UseGuards(G)
  get(@Query("q", P) q: string) {
    console.log("handler");
    return q ?? "none";
  }
}

@Module({ controllers: [AppController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply((req: Request, res: Response, next: NextFunction) => (console.log("middleware"), next())).forRoutes("{*path}");
  }
}
```

```http
GET /
```

**2.** Що надрукує програма? Middleware з трьох модулів: кореневого, `@Global()` і звичайного.

```ts
import { Controller, Get, Global, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

const log = (name: string) => (req: Request, res: Response, next: NextFunction) => {
  console.log(name);
  next();
};

@Controller()
class AppController {
  @Get()
  get() {
    return "ok";
  }
}

@Module({})
class FeatureModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(log("feature")).forRoutes("{*path}");
  }
}

@Global()
@Module({})
class SharedModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(log("global module")).forRoutes("{*path}");
  }
}

@Module({ imports: [FeatureModule, SharedModule], controllers: [AppController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(log("root")).forRoutes("{*path}");
  }
}
```

```req
GET /
```why: Модульні middleware Nest реєструє в такому порядку: спершу з `@Global()`-модулів, потім з кореневого, потім з інших модулів. Порядок `imports` на це не впливає. Якщо одне middleware залежить від іншого (id запиту → логер), надійніше прив'язати їх в одному `consumer.apply(a, b)`.

**3.** Що надрукує програма? Глобальні й локальні interceptors з `map`.

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, UseInterceptors } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { Observable, map } from "rxjs";

const wrap = (key: string) => {
  @Injectable()
  class W implements NestInterceptor {
    intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
      return next.handle().pipe(map((value) => ({ [key]: value })));
    }
  }
  return W;
};

@Controller()
@UseInterceptors(wrap("controller"))
class AppController {
  @Get()
  @UseInterceptors(wrap("method"))
  get() {
    return "x";
  }
}

@Module({ controllers: [AppController], providers: [{ provide: APP_INTERCEPTOR, useClass: wrap("global") }] })
class AppModule {}
```

```http
GET /
```

**4.** Що надрукує програма? Pipes на трьох рівнях і два параметри.

```ts
import { Controller, Get, Injectable, Module, PipeTransform, Query, UsePipes } from "@nestjs/common";
import { APP_PIPE } from "@nestjs/core";

const pipe = (name: string) => {
  @Injectable()
  class P implements PipeTransform {
    transform(value: unknown, meta: { data?: string }) {
      console.log(name, meta.data);
      return value;
    }
  }
  return P;
};

@Controller()
@UsePipes(pipe("controller"))
class AppController {
  @Get()
  get(@Query("a") a: string, @Query("b", pipe("param-b")) b: string) {
    return { a, b };
  }
}

@Module({ controllers: [AppController], providers: [{ provide: APP_PIPE, useClass: pipe("global") }] })
class AppModule {}
```

```http
GET /?a=1&b=2
```

**5.** Що надрукує програма? Pipes і декоратор параметра `@Req()`.

```ts
import { Controller, Get, Injectable, Module, PipeTransform, Query, Req, UsePipes } from "@nestjs/common";
import type { Request } from "express";

@Injectable()
class LogPipe implements PipeTransform {
  transform(value: unknown, meta: { type: string; data?: string }) {
    console.log("pipe for", meta.type, meta.data ?? "");
    return value;
  }
}

@Controller()
@UsePipes(LogPipe)
class AppController {
  @Get()
  get(@Req() req: Request, @Query("page") page: string) {
    return { url: req.url, page };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /?page=3
```

**6.** Що надрукує програма? Middleware через `app.use` і через модуль.

```ts
import { Controller, Get, MiddlewareConsumer, Module, NestModule } from "@nestjs/common";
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
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply((req: Request, res: Response, next: NextFunction) => (console.log("module"), next())).forRoutes("{*path}");
  }
}

const app = await NestFactory.create(AppModule, { logger: false });
app.use((req: Request, res: Response, next: NextFunction) => (console.log("app.use 1"), next()));
app.use((req: Request, res: Response, next: NextFunction) => (console.log("app.use 2"), next()));
await app.listen(3000);
```

```http
GET /
```

**7.** Що надрукує програма? Guards з `useGlobalGuards`, `APP_GUARD`, контролера і методу.

```ts
import { CanActivate, Controller, Get, Injectable, Module, UseGuards } from "@nestjs/common";
import { APP_GUARD, NestFactory } from "@nestjs/core";

const guard = (name: string) => {
  @Injectable()
  class G implements CanActivate {
    canActivate() {
      console.log(name);
      return true;
    }
  }
  return G;
};

@Controller()
@UseGuards(guard("controller"))
class AppController {
  @Get()
  @UseGuards(guard("method"))
  get() {
    return "ok";
  }
}

@Module({ controllers: [AppController], providers: [{ provide: APP_GUARD, useClass: guard("APP_GUARD") }] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
app.useGlobalGuards(new (guard("useGlobalGuards"))());
await app.listen(3000);
```

```http
GET /
```

**8.** Що надрукує програма? Глобальний `ValidationPipe` і pipe параметра.

```ts
import { Controller, Get, Injectable, Module, Param, PipeTransform, ValidationPipe } from "@nestjs/common";
import { APP_PIPE } from "@nestjs/core";

@Injectable()
class SpyPipe implements PipeTransform {
  transform(value: unknown) {
    console.log("param pipe got", typeof value, value);
    return value;
  }
}

@Controller("items")
class ItemsController {
  @Get(":id")
  findOne(@Param("id", SpyPipe) id: number) {
    return { id, type: typeof id };
  }
}

@Module({ controllers: [ItemsController], providers: [{ provide: APP_PIPE, useValue: new ValidationPipe({ transform: true }) }] })
class AppModule {}
```

```http
GET /items/42
```

**9.** Що надрукує програма? Interceptor змінює `req` до pipes.

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, PipeTransform, Req, UseInterceptors } from "@nestjs/common";
import type { Request } from "express";
import { Observable } from "rxjs";

type TaggedRequest = Request & { tag?: string };

@Injectable()
class TagInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    context.switchToHttp().getRequest<TaggedRequest>().tag = "from-interceptor";
    return next.handle();
  }
}

@Controller()
@UseInterceptors(TagInterceptor)
class AppController {
  @Get()
  get(@Req() req: TaggedRequest) {
    return { tag: req.tag };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /
```

**10.** Що надрукує програма? Асинхронні guard і interceptor.

```ts
import { CallHandler, CanActivate, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, UseGuards, UseInterceptors } from "@nestjs/common";
import { Observable, tap } from "rxjs";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

@Injectable()
class SlowGuard implements CanActivate {
  async canActivate() {
    console.log("guard start");
    await sleep(20);
    console.log("guard end");
    return true;
  }
}

@Injectable()
class SlowInterceptor implements NestInterceptor {
  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    console.log("interceptor start");
    await sleep(20);
    console.log("interceptor end");
    return next.handle().pipe(tap(() => console.log("interceptor after")));
  }
}

@Controller()
@UseGuards(SlowGuard)
@UseInterceptors(SlowInterceptor)
class AppController {
  @Get()
  async get() {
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

**11.** Що надрукує програма? Два запити паралельно.

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, Param, UseInterceptors } from "@nestjs/common";
import { Observable, tap } from "rxjs";

@Injectable()
class LogInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const id = context.switchToHttp().getRequest().params.id;
    console.log("in", id);
    return next.handle().pipe(tap(() => console.log("out", id)));
  }
}

@Controller("jobs")
@UseInterceptors(LogInterceptor)
class JobsController {
  @Get(":id")
  async run(@Param("id") id: string) {
    await new Promise((resolve) => setTimeout(resolve, id === "slow" ? 40 : 5));
    return id;
  }
}

@Module({ controllers: [JobsController] })
class AppModule {}
```

```http
GET /jobs/slow
GET /jobs/fast
```

**12.** Що надрукує програма? Обробник з `@Res()` і interceptor «після».

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, Res, UseInterceptors } from "@nestjs/common";
import type { Response } from "express";
import { Observable, tap } from "rxjs";

@Injectable()
class AfterInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const res = context.switchToHttp().getResponse<Response>();
    return next.handle().pipe(tap(() => console.log("after, headersSent =", res.headersSent)));
  }
}

@Controller()
@UseInterceptors(AfterInterceptor)
class AppController {
  @Get("auto")
  auto() {
    return "auto";
  }

  @Get("manual")
  manual(@Res() res: Response) {
    res.send("manual");
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /auto
GET /manual
```

**13.** Що надрукує програма? Interceptor на контролері, guard на методі.

```ts
import { CallHandler, CanActivate, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, UseGuards, UseInterceptors } from "@nestjs/common";
import { Observable } from "rxjs";

@Injectable()
class MethodGuard implements CanActivate {
  canActivate() {
    console.log("method guard");
    return true;
  }
}

@Injectable()
class ControllerInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    console.log("controller interceptor");
    return next.handle();
  }
}

@Controller()
@UseInterceptors(ControllerInterceptor)
class AppController {
  @Get()
  @UseGuards(MethodGuard)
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

**14.** Що надрукує програма? `@UsePipes(A, B)` і два pipes на параметрі.

```ts
import { Controller, Get, Injectable, Module, PipeTransform, Query, UsePipes } from "@nestjs/common";

const append = (suffix: string) => {
  @Injectable()
  class P implements PipeTransform {
    transform(value: string) {
      console.log(suffix, "got", value);
      return value + suffix;
    }
  }
  return P;
};

@Controller()
class AppController {
  @Get()
  @UsePipes(append("A"), append("B"))
  get(@Query("q", append("C"), append("D")) q: string) {
    return q;
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /?q=x
```

**15.** Що надрукує програма? `APP_PIPE` і `useGlobalPipes`.

```ts
import { Controller, Get, Injectable, Module, PipeTransform, Query } from "@nestjs/common";
import { APP_PIPE, NestFactory } from "@nestjs/core";

const pipe = (name: string) => {
  @Injectable()
  class P implements PipeTransform {
    transform(value: unknown) {
      console.log(name);
      return value;
    }
  }
  return P;
};

@Controller()
class AppController {
  @Get()
  get(@Query("q") q: string) {
    return "ok";
  }
}

@Module({ controllers: [AppController], providers: [{ provide: APP_PIPE, useClass: pipe("APP_PIPE") }] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
app.useGlobalPipes(new (pipe("useGlobalPipes"))());
await app.listen(3000);
```

```http
GET /?q=1
```

**16.** Що поверне сервер? Interceptor кладе дані в `req`, а guard їх читає.

```ts
import { CallHandler, CanActivate, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, UseGuards, UseInterceptors } from "@nestjs/common";
import type { Request } from "express";
import { Observable } from "rxjs";

type TenantRequest = Request & { tenant?: string };

@Injectable()
class TenantInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    context.switchToHttp().getRequest<TenantRequest>().tenant = "acme";
    return next.handle();
  }
}

@Injectable()
class TenantGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const tenant = context.switchToHttp().getRequest<TenantRequest>().tenant;
    console.log("guard sees tenant:", tenant);
    return tenant !== undefined;
  }
}

@Controller()
@UseInterceptors(TenantInterceptor)
@UseGuards(TenantGuard)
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

**17.** Опишіть своїми словами, чому в Nest interceptors на зворотному шляху виконуються у зворотному порядку, а exception filters перевіряються від методу до глобальних — тобто теж «зсередини назовні».

### Рівень 2. Відмови і помилки

**18.** Що надрукує програма? Pipe відхиляє параметр.

```ts
import { CallHandler, CanActivate, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, Param, ParseIntPipe, UseGuards, UseInterceptors } from "@nestjs/common";
import { Observable, tap } from "rxjs";

@Injectable()
class G implements CanActivate {
  canActivate() {
    console.log("guard");
    return true;
  }
}

@Injectable()
class I implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    console.log("interceptor in");
    return next.handle().pipe(tap({ next: () => console.log("interceptor ok"), error: () => console.log("interceptor error") }));
  }
}

@Controller("users")
@UseGuards(G)
@UseInterceptors(I)
class UsersController {
  @Get(":id")
  findOne(@Param("id", ParseIntPipe) id: number) {
    console.log("handler");
    return { id };
  }
}

@Module({ controllers: [UsersController] })
class AppModule {}
```

```http
GET /users/abc
```

**19.** Що надрукує програма? Middleware кидає виняток.

```ts
import { CanActivate, Controller, Get, Injectable, MiddlewareConsumer, Module, NestModule, UnauthorizedException, UseGuards } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

@Injectable()
class G implements CanActivate {
  canActivate() {
    console.log("guard");
    return true;
  }
}

@Controller()
@UseGuards(G)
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
    consumer
      .apply((req: Request, res: Response, next: NextFunction) => {
        console.log("middleware");
        if (!req.headers.authorization) {
          throw new UnauthorizedException();
        }
        next();
      })
      .forRoutes("{*path}");
  }
}
```

```http
GET /
GET /
Authorization: Bearer x
```

**20.** Що поверне сервер? Фільтри на методі й глобально, а помилку кидає guard.

```ts
import { ArgumentsHost, CanActivate, Catch, Controller, ExceptionFilter, ForbiddenException, Get, Injectable, Module, UseFilters, UseGuards } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import type { Response } from "express";

const filter = (name: string) => {
  @Catch()
  class F implements ExceptionFilter {
    catch(exception: unknown, host: ArgumentsHost) {
      host.switchToHttp().getResponse<Response>().status(403).json({ filter: name });
    }
  }
  return F;
};

@Injectable()
class DenyGuard implements CanActivate {
  canActivate(): boolean {
    throw new ForbiddenException();
  }
}

@Controller()
class AppController {
  @Get()
  @UseGuards(DenyGuard)
  @UseFilters(filter("method"))
  get() {
    return "ok";
  }
}

@Module({ controllers: [AppController], providers: [{ provide: APP_FILTER, useClass: filter("global") }] })
class AppModule {}
```

```http
GET /
```

**21.** Що надрукує програма? Помилка в interceptor «до».

```ts
import { BadRequestException, CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, PipeTransform, Query, UseInterceptors } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { Observable, tap } from "rxjs";

@Injectable()
class OuterInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    console.log("outer in");
    return next.handle().pipe(tap({ error: (err: Error) => console.log("outer saw", err.message) }));
  }
}

@Injectable()
class StrictInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    console.log("strict in");
    if (!context.switchToHttp().getRequest().query.v) {
      throw new BadRequestException("version is required");
    }
    return next.handle();
  }
}

@Injectable()
class P implements PipeTransform {
  transform(value: unknown) {
    console.log("pipe");
    return value;
  }
}

@Controller()
@UseInterceptors(StrictInterceptor)
class AppController {
  @Get()
  get(@Query("v", P) v: string) {
    console.log("handler");
    return v;
  }
}

@Module({ controllers: [AppController], providers: [{ provide: APP_INTERCEPTOR, useClass: OuterInterceptor }] })
class AppModule {}
```

```http
GET /
```

**22.** Що поверне сервер? Interceptor перетворює помилку pipe на значення.

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, Param, ParseUUIDPipe, UseInterceptors } from "@nestjs/common";
import { Observable, catchError, of } from "rxjs";

@Injectable()
class SoftInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(catchError(() => of({ found: false })));
  }
}

@Controller("docs")
@UseInterceptors(SoftInterceptor)
class DocsController {
  @Get(":id")
  findOne(@Param("id", ParseUUIDPipe) id: string) {
    return { found: true, id };
  }
}

@Module({ controllers: [DocsController] })
class AppModule {}
```

```http
GET /docs/not-a-uuid
GET /docs/0f8fad5b-d9cb-469f-a165-70867728950e
```

**23.** Що надрукує програма? Обробник ловить помилку сервісу сам.

```ts
import { ArgumentsHost, Catch, Controller, ExceptionFilter, Get, Injectable, Module } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import type { Response } from "express";

@Catch()
class GlobalFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    console.log("filter");
    host.switchToHttp().getResponse<Response>().status(500).json({ filter: true });
  }
}

@Injectable()
class RatesService {
  load(): number {
    throw new Error("rates API down");
  }
}

@Controller("rates")
class RatesController {
  constructor(private readonly rates: RatesService) {}

  @Get()
  get() {
    try {
      return { usd: this.rates.load() };
    } catch {
      console.log("fallback");
      return { usd: null };
    }
  }
}

@Module({ controllers: [RatesController], providers: [RatesService, { provide: APP_FILTER, useClass: GlobalFilter }] })
class AppModule {}
```

```http
GET /rates
```

**24.** Що надрукує програма? Помилка в `@Body` pipe і у фоновому завданні.

```ts
import { Body, Controller, Module, Post, ValidationPipe } from "@nestjs/common";
import { IsString } from "class-validator";

class NoteDto {
  @IsString()
  text: string;
}

@Controller("notes")
class NotesController {
  @Post()
  create(@Body(new ValidationPipe()) dto: NoteDto) {
    setTimeout(() => {
      try {
        throw new Error("indexing failed");
      } catch (err) {
        console.log("background:", (err as Error).message);
      }
    }, 5);
    return { saved: dto.text };
  }
}

@Module({ controllers: [NotesController] })
class AppModule {}
```

```http
POST /notes {"text":42}
POST /notes {"text":"hi"}
POST /notes {"text":"hi again"}
```

**25.** Що поверне сервер? Фільтр методу ловить лише `NotFoundException`, а помилку кинув глобальний guard.

```ts
import { ArgumentsHost, CanActivate, Catch, Controller, ExceptionFilter, Get, Injectable, Module, NotFoundException, UnauthorizedException, UseFilters } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import type { Response } from "express";

@Injectable()
class AuthGuard implements CanActivate {
  canActivate(): boolean {
    throw new UnauthorizedException("Token expired");
  }
}

@Catch(NotFoundException)
class NotFoundFilter implements ExceptionFilter {
  catch(exception: NotFoundException, host: ArgumentsHost) {
    host.switchToHttp().getResponse<Response>().status(404).json({ friendly: true });
  }
}

@Controller()
class AppController {
  @Get()
  @UseFilters(NotFoundFilter)
  get() {
    throw new NotFoundException();
  }
}

@Module({ controllers: [AppController], providers: [{ provide: APP_GUARD, useClass: AuthGuard }] })
class AppModule {}
```

```http
GET /
```

**26.** Що надрукує програма? `res.on("finish")` і відмова guard.

```ts
import { CallHandler, CanActivate, Controller, ExecutionContext, Get, Injectable, MiddlewareConsumer, Module, NestInterceptor, NestModule, Query, UseGuards, UseInterceptors } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";
import { Observable, finalize } from "rxjs";

function accessLog(req: Request, res: Response, next: NextFunction) {
  res.on("finish", () => console.log("access log:", req.originalUrl, res.statusCode));
  next();
}

@Injectable()
class G implements CanActivate {
  canActivate(context: ExecutionContext) {
    return context.switchToHttp().getRequest<Request>().query.ok === "1";
  }
}

@Injectable()
class I implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(finalize(() => console.log("interceptor log")));
  }
}

@Controller()
@UseGuards(G)
@UseInterceptors(I)
class AppController {
  @Get()
  get(@Query("ok") ok: string) {
    return ok;
  }
}

@Module({ controllers: [AppController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(accessLog).forRoutes("{*path}");
  }
}
```

```http
GET /?ok=1
GET /?ok=0
```

**27.** Що надрукує програма? Request-scoped контролер і відмова guard.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, Scope, UseGuards } from "@nestjs/common";
import type { Request } from "express";

@Injectable()
class G implements CanActivate {
  canActivate(context: ExecutionContext) {
    console.log("guard");
    return context.switchToHttp().getRequest<Request>().query.ok === "1";
  }
}

@Controller({ path: "reports", scope: Scope.REQUEST })
@UseGuards(G)
class ReportsController {
  constructor() {
    console.log("controller created");
  }

  @Get()
  get() {
    return "report";
  }
}

@Module({ controllers: [ReportsController] })
class AppModule {}
```

```http
GET /reports?ok=0
GET /reports?ok=1
```

**28.** Що поверне сервер? Catch-all фільтри на контролері й глобальний.

```ts
import { ArgumentsHost, Catch, Controller, ExceptionFilter, Get, Module, UseFilters } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import type { Response } from "express";

const filter = (name: string) => {
  @Catch()
  class F implements ExceptionFilter {
    catch(exception: unknown, host: ArgumentsHost) {
      host.switchToHttp().getResponse<Response>().status(500).json({ filter: name });
    }
  }
  return F;
};

@Controller()
@UseFilters(filter("controller"))
class AppController {
  @Get()
  get() {
    throw new Error("x");
  }
}

@Module({ controllers: [AppController], providers: [{ provide: APP_FILTER, useClass: filter("global") }] })
class AppModule {}
```

```http
GET /
GET /unknown
```

**29.** Чому помилка, кинута в `setTimeout` чи в `Promise` без `await` всередині обробника, не потрапляє в exception filter? Що з нею відбувається і як це виправити?

### Рівень 3. Що бачить кожен етап

**30.** Що надрукує програма? Middleware, guard і обробник читають параметр маршруту.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, MiddlewareConsumer, Module, NestModule, Param, ParseIntPipe, UseGuards } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

@Injectable()
class G implements CanActivate {
  canActivate(context: ExecutionContext) {
    console.log("guard params:", JSON.stringify(context.switchToHttp().getRequest<Request>().params));
    return true;
  }
}

@Controller("users")
@UseGuards(G)
class UsersController {
  @Get(":id")
  findOne(@Param("id", ParseIntPipe) id: number) {
    console.log("handler id:", id, typeof id);
    return { id };
  }
}

@Module({ controllers: [UsersController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply((req: Request, res: Response, next: NextFunction) => {
        console.log("middleware params:", JSON.stringify(req.params));
        next();
      })
      .forRoutes("{*path}");
  }
}
```

```http
GET /users/7
```

**31.** Що надрукує програма? Guard, interceptor і pipe дивляться на тіло.

```ts
import { Body, CallHandler, CanActivate, Controller, ExecutionContext, Injectable, Module, NestInterceptor, Post, UseGuards, UseInterceptors, ValidationPipe } from "@nestjs/common";
import { Type } from "class-transformer";
import { IsDate } from "class-validator";
import { Observable } from "rxjs";

class EventDto {
  @Type(() => Date)
  @IsDate()
  at: Date;
}

@Injectable()
class G implements CanActivate {
  canActivate(context: ExecutionContext) {
    const at = context.switchToHttp().getRequest().body.at;
    console.log("guard:", typeof at);
    return true;
  }
}

@Injectable()
class I implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    console.log("interceptor:", context.switchToHttp().getRequest().body.constructor.name);
    return next.handle();
  }
}

@Controller("events")
@UseGuards(G)
@UseInterceptors(I)
class EventsController {
  @Post()
  create(@Body(new ValidationPipe({ transform: true })) dto: EventDto) {
    console.log("handler:", dto.constructor.name, dto.at instanceof Date);
    return { year: dto.at.getUTCFullYear() };
  }
}

@Module({ controllers: [EventsController] })
class AppModule {}
```

```http
POST /events {"at":"2026-12-05T10:00:00Z"}
```

**32.** Що надрукує програма? Interceptor «після» і `ClassSerializerInterceptor`-подібна серіалізація.

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, UseInterceptors } from "@nestjs/common";
import { Observable, tap } from "rxjs";

class User {
  constructor(
    readonly id: number,
    readonly password: string,
  ) {}
  toJSON() {
    return { id: this.id };
  }
}

@Injectable()
class SpyInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(tap((value) => console.log("interceptor sees:", value)));
  }
}

@Controller("users")
@UseInterceptors(SpyInterceptor)
class UsersController {
  @Get()
  get() {
    return new User(1, "secret");
  }
}

@Module({ controllers: [UsersController] })
class AppModule {}
```

```http
GET /users
```

**33.** Що надрукує програма? Фільтр і `getHandler`.

```ts
import { ArgumentsHost, Catch, Controller, ExceptionFilter, ExecutionContext, Get, Module, UseFilters } from "@nestjs/common";
import type { Response } from "express";

@Catch()
class InspectFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    console.log("handler:", (host as ExecutionContext).getHandler?.());
    host.switchToHttp().getResponse<Response>().status(500).json({});
  }
}

@Controller()
@UseFilters(InspectFilter)
class AppController {
  @Get()
  get() {
    throw new Error("x");
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /
```

**34.** Що надрукує програма? Власний декоратор параметра і pipes.

```ts
import { Controller, createParamDecorator, ExecutionContext, Get, Injectable, Module, PipeTransform, UsePipes } from "@nestjs/common";
import type { Request } from "express";

const Locale = createParamDecorator((data: unknown, ctx: ExecutionContext) => {
  console.log("decorator factory");
  return String(ctx.switchToHttp().getRequest<Request>().headers["accept-language"] ?? "en").slice(0, 2);
});

@Injectable()
class UpperPipe implements PipeTransform {
  transform(value: unknown) {
    console.log("pipe got", value);
    return typeof value === "string" ? value.toUpperCase() : value;
  }
}

@Controller()
@UsePipes(UpperPipe)
class AppController {
  @Get()
  get(@Locale() locale: string) {
    return { locale };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /
Accept-Language: uk-UA,uk;q=0.9
```

**35.** Що надрукує програма? Guard і interceptor отримують той самий об'єкт контексту?

```ts
import { CallHandler, CanActivate, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, UseGuards, UseInterceptors } from "@nestjs/common";
import { Observable } from "rxjs";

let seen: ExecutionContext | undefined;
let seenReq: unknown;

@Injectable()
class G implements CanActivate {
  canActivate(context: ExecutionContext) {
    seen = context;
    seenReq = context.switchToHttp().getRequest();
    return true;
  }
}

@Injectable()
class I implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    console.log("same context:", context === seen);
    console.log("same request:", context.switchToHttp().getRequest() === seenReq);
    console.log("same handler:", context.getHandler() === seen?.getHandler());
    return next.handle();
  }
}

@Controller()
@UseGuards(G)
@UseInterceptors(I)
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

**36.** Що надрукує програма? Interceptor бачить помилку, яку потім обробить фільтр.

```ts
import { ArgumentsHost, CallHandler, Catch, Controller, ExceptionFilter, ExecutionContext, Get, Injectable, Module, NestInterceptor, NotFoundException, UseFilters, UseInterceptors } from "@nestjs/common";
import type { Response } from "express";
import { Observable, tap } from "rxjs";

@Injectable()
class MetricsInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const name = context.getHandler().name;
    return next.handle().pipe(tap({ error: (err) => console.log("metric:", name, err.constructor.name) }));
  }
}

@Catch(NotFoundException)
class F implements ExceptionFilter {
  catch(exception: NotFoundException, host: ArgumentsHost) {
    console.log("filter");
    host.switchToHttp().getResponse<Response>().status(404).json({ missing: true });
  }
}

@Controller("files")
@UseFilters(F)
@UseInterceptors(MetricsInterceptor)
class FilesController {
  @Get()
  download() {
    throw new NotFoundException();
  }
}

@Module({ controllers: [FilesController] })
class AppModule {}
```

```http
GET /files
```

**37.** Що надрукує програма? Скільки разів створюються синглтони і коли.

```ts
import { CanActivate, Controller, Get, Injectable, Module, UseGuards } from "@nestjs/common";

@Injectable()
class G implements CanActivate {
  constructor() {
    console.log("guard created");
  }
  canActivate() {
    console.log("guard runs");
    return true;
  }
}

@Controller()
@UseGuards(G)
class AppController {
  constructor() {
    console.log("controller created");
  }

  @Get()
  get() {
    return "ok";
  }
}

@Module({ controllers: [AppController] })
class AppModule {}

console.log("before bootstrap");
```

```http
GET /
GET /
```

**38.** Що поверне сервер? Глобальний interceptor і `@Res({ passthrough: true })`.

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, Res } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import type { Response } from "express";
import { Observable, map } from "rxjs";

@Injectable()
class WrapInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(map((data) => ({ data })));
  }
}

@Controller()
class AppController {
  @Get()
  get(@Res({ passthrough: true }) res: Response) {
    res.cookie("seen", "1");
    res.status(203);
    return "hello";
  }
}

@Module({ controllers: [AppController], providers: [{ provide: APP_INTERCEPTOR, useClass: WrapInterceptor }] })
class AppModule {}
```

```http
GET / #h=set-cookie
```

**39.** Чому валідацію тіла роблять у pipe, а не в guard, хоча guard теж бачить `req.body`? І навпаки: чому перевірку «користувач — власник ресурсу» часто роблять у guard, а не в pipe?

### Рівень 4. Практика

**40.** Напишіть застосунок, у якому глобальний interceptor вимірює «час обробника» лише для успішних відповідей і друкує `ok <url>`, а middleware через `res.on("finish")` друкує `done <url> <status>` для **всіх** запитів. Маршрути: `GET /ok` → `"ok"`, `GET /secret` під guard, що завжди відмовляє. Перевірте `GET /ok`, `GET /secret`, `GET /nope`.

**41.** Побудуйте ланцюжок автентифікації через різні етапи: middleware кладе в `req.token` значення з `Authorization: Bearer <token>`; guard перевіряє, що токен є в мапі `{ "t-1": "ann" }`, і кладе `req.user`; декоратор `@CurrentUser()` віддає `req.user` обробнику `GET /me` → `{ user }`. Без токена — 401, з невідомим токеном — 401 з повідомленням `"Unknown token"`.

**42.** Напишіть «трасувальник» запиту: middleware створює в `req.trace` масив і додає `"mw"`; глобальний guard додає `"guard"`; глобальний interceptor додає `"in"` до і `"out"` після обробника; глобальний pipe для параметра `@Query("x")` додає `"pipe"`; обробник додає `"handler"` і повертає `"ok"`. Глобальний interceptor після обробника замінює відповідь на `req.trace.join(">")`. Маршрут `GET /t?x=1`.

**43.** Напишіть `IdempotencyInterceptor` для `POST /payments`: заголовок `idempotency-key` обов'язковий (без нього — 400 з повідомленням `"idempotency-key header is required"` ще до валідації тіла); повторний запит з тим самим ключем повертає збережену відповідь без виклику обробника. Обробник друкує `"charging <amount>"` і повертає `{ charged: amount }`. Тіло валідуйте `ValidationPipe` з DTO `{ @IsPositive() amount }`.

**44.** Напишіть guard `PlanGuard`, що читає метадані `@RequiresPlan("pro")` і план користувача з заголовка `x-plan`; при невідповідності кидає `ForbiddenException` з `errorCode: "PLAN_REQUIRED"`. Глобальний фільтр перетворює **лише** винятки з `errorCode === "PLAN_REQUIRED"` на 402 `{ upgradeUrl: "/billing" }`, а решту обробляє стандартно (через `BaseExceptionFilter`). Маршрути: `GET /export` з `@RequiresPlan("pro")` → `"csv"`, `GET /missing-route` не існує.

**45.** Напишіть `AuditInterceptor`, який після **успішного** виконання обробника друкує `audit <user> <Controller.method>`, де `user` поклав у `req.user` guard `HeaderUserGuard` (з заголовка `x-user`, без нього — 401). Маршрути контролера `DocsController`: `DELETE /docs/:id` → `{ deleted: id }`, `DELETE /docs/locked/:id` кидає `ConflictException`.

**46.** Напишіть застосунок, де guard `NoAdminFieldGuard` відхиляє (403) сире тіло з полем `role` (захист від підміни ролі), глобальний `TrimPipe` обрізає пробіли в усіх рядкових полях тіла, а обробник `POST /profile` повертає отримане тіло. Перевірте: `{"name":"  Ann  "}` і `{"name":"Eve","role":"admin"}`.

**47.** Команда хоче кешувати відповіді `GET /reports` і пропонує зробити це в middleware, бо «так швидше — відповідь віддається ще до Nest». Чим це небезпечно і де розмістити кеш?

**48.** Чому `ThrottlerGuard` з `@nestjs/throttler` зроблено guard, а не middleware чи interceptor?

**49.** Розкладіть вимоги до ендпоінта `POST /orders` по етапах конвеєра і поясніть вибір: (1) id запиту в логах; (2) лише автентифіковані користувачі; (3) лише з роллю `buyer`; (4) тіло — валідний `CreateOrderDto`; (5) відповідь у форматі `{ data }`; (6) тайм-аут 5 с; (7) помилки БД «duplicate key» → 409; (8) логування кожного запиту з остаточним статусом.

**50.** Як переконатися, що ваш застосунок справді виконує компоненти в очікуваному порядку, і як це закріпити тестами?

### Відповіді

1. Результат:

   ```text
   GET /
   ▶ middleware
   ▶ guard
   ▶ interceptor in
   ▶ pipe
   ▶ handler
   ▶ interceptor out
   → 200 none
   ```
   Порядок декораторів над методом не важливий: етапи конвеєра фіксовані (middleware → guards → interceptors → pipes → обробник), а декоратори лише кажуть, що на якому етапі виконати.

2. Нічого не виводить

3. Результат:

   ```text
   GET /
   → 200 {"global":{"controller":{"method":"x"}}}
   ```

4. Результат:

   ```text
   GET /?a=1&b=2
   ▶ global b
   ▶ global a
   ▶ controller b
   ▶ controller a
   ▶ param-b b
   → 200 {"a":"1","b":"2"}
   ```

5. Результат:

   ```text
   GET /?page=3
   ▶ pipe for query page
   → 200 {"url":"/?page=3","page":"3"}
   ```
   Pipes не застосовуються до `@Req()`, `@Res()` і `@Next()`: це сирі об'єкти платформи, а не дані запиту. Тому для `req` pipe не викликався.

6. Результат:

   ```text
   GET /
   ▶ app.use 1
   ▶ app.use 2
   ▶ module
   → 200 ok
   ```

7. Результат:

   ```text
   GET /
   ▶ APP_GUARD
   ▶ useGlobalGuards
   ▶ controller
   ▶ method
   → 200 ok
   ```

8. Результат:

   ```text
   GET /items/42
   ▶ param pipe got number 42
   → 200 {"id":42,"type":"number"}
   ```
   Глобальний `ValidationPipe` з `transform: true` виконується раніше за pipe параметра і вже перетворив рядок `"42"` на число за типом `number` з метаданих. Pipe параметра отримав результат попереднього pipe — pipes утворюють ланцюжок.

9. Результат:

   ```text
   GET /
   → 200 {"tag":"from-interceptor"}
   ```

10. Результат:

   ```text
   GET /
   ▶ guard start
   ▶ guard end
   ▶ interceptor start
   ▶ interceptor end
   ▶ handler
   ▶ interceptor after
   → 200 ok
   ```

11. Результат:

   ```text
   ▶ in slow
   ▶ in fast
   ▶ out fast
   ▶ out slow
   GET /jobs/slow
   → 200 slow
   GET /jobs/fast
   → 200 fast
   ```
   Node обробляє запити конкурентно в одному потоці: поки `slow` чекає таймер, цикл подій приймає `fast` і проводить його крізь увесь конвеєр. Етапи одного запиту йдуть строго по черзі, але етапи різних запитів перемежовуються — саме тому стан запиту не можна тримати в полях синглтонів.

12. Результат:

   ```text
   GET /auto
   ▶ after, headersSent = false
   → 200 auto
   GET /manual
   ▶ after, headersSent = true
   → 200 manual
   ```

13. Результат:

   ```text
   GET /
   ▶ method guard
   ▶ controller interceptor
   → 200 ok
   ```
   Рівень (глобальний, контролер, метод) визначає порядок лише **всередині** одного етапу. Між етапами порядок фіксований: усі guards, навіть методні, виконуються раніше за будь-які interceptors.

14. Результат:

   ```text
   GET /?q=x
   ▶ A got x
   ▶ B got xA
   ▶ C got xAB
   ▶ D got xABC
   → 200 xABCD
   ```

15. Результат:

   ```text
   GET /?q=1
   ▶ APP_PIPE
   ▶ useGlobalPipes
   → 200 ok
   ```

16. Результат:

   ```text
   GET /
   ▶ guard sees tenant: undefined
   → 403 {"message":"Forbidden resource","error":"Forbidden","statusCode":403}
   ```
   Guard виконався раніше за interceptor, тож поля ще немає. Дані, потрібні guards, готують у middleware або в попередньому guard.

17. Обидва механізми — обгортки навколо обробника. Interceptor загортає виклик `next.handle()`: глобальний загортає контролерний, той — методний, а методний — обробник. Результат обробника першим бачить найближча обгортка, і далі він «спливає» назовні, як повернення з вкладених викликів функцій. Фільтри — це `catch` навколо обробки: найближчий до обробника фільтр — найвнутрішній `try/catch`, і саме він першим має шанс обробити виняток; зовнішні (глобальні) отримують лише те, що не підійшло внутрішнім. Різниця в тому, що interceptors на зворотному шляху виконуються всі по черзі, а з фільтрів спрацьовує лише один — перший, чий `@Catch` підійшов, бо фільтр не передає виняток далі, а відповідає.

18. Результат:

   ```text
   GET /users/abc
   ▶ guard
   ▶ interceptor in
   ▶ interceptor error
   → 400 {"message":"Validation failed (numeric string is expected)","error":"Bad Request","statusCode":400}
   ```

19. Результат:

   ```text
   GET /
   ▶ middleware
   → 401 {"message":"Unauthorized","statusCode":401}
   GET /
   Authorization: Bearer x
   ▶ middleware
   ▶ guard
   ▶ handler
   → 200 ok
   ```

20. Результат:

   ```text
   GET /
   → 403 {"filter":"method"}
   ```
   Guards виконуються вже в контексті обробника, тож їхні винятки бачать фільтри методу й контролера. Лише middleware і неіснуючі маршрути обслуговують тільки глобальні фільтри.

21. Результат:

   ```text
   GET /
   ▶ outer in
   ▶ strict in
   ▶ outer saw version is required
   → 400 {"message":"version is required","error":"Bad Request","statusCode":400}
   ```
   Виняток, кинутий синхронно з внутрішнього interceptor, для зовнішнього — помилка всередині його `next.handle()`, тож зовнішній interceptor її бачить. Pipes і обробник не виконуються.

22. Результат:

   ```text
   GET /docs/not-a-uuid
   → 200 {"found":false}
   GET /docs/0f8fad5b-d9cb-469f-a165-70867728950e
   → 200 {"found":true,"id":"0f8fad5b-d9cb-469f-a165-70867728950e"}
   ```

23. Результат:

   ```text
   GET /rates
   ▶ fallback
   → 200 {"usd":null}
   ```
   Фільтри бачать лише ті винятки, що вийшли з конвеєра. Помилку, оброблену `try/catch` в обробнику чи сервісі, Nest не помічає.

24. Результат:

   ```text
   POST /notes {"text":42}
   → 400 {"message":["text must be a string"],"error":"Bad Request","statusCode":400}
   POST /notes {"text":"hi"}
   ▶ background: indexing failed
   → 201 {"saved":"hi"}
   POST /notes {"text":"hi again"}
   ▶ background: indexing failed
   → 201 {"saved":"hi again"}
   ```
   Перший запит зупинився на pipe — обробник і фонова робота не запускалися. Для решти фонове завдання завершилося вже після відправки відповіді; помилки в ньому треба ловити власним `try/catch`, бо запит, якому належали б фільтри, уже закінчився.

25. Результат:

   ```text
   GET /
   → 401 {"message":"Token expired","error":"Unauthorized","statusCode":401}
   ```

26. Результат:

   ```text
   GET /?ok=1
   ▶ interceptor log
   ▶ access log: /?ok=1 200
   → 200 1
   GET /?ok=0
   ▶ access log: /?ok=0 403
   → 403 {"message":"Forbidden resource","error":"Forbidden","statusCode":403}
   ```

27. Результат:

   ```text
   GET /reports?ok=0
   ▶ controller created
   ▶ guard
   → 403 {"message":"Forbidden resource","error":"Forbidden","statusCode":403}
   GET /reports?ok=1
   ▶ controller created
   ▶ guard
   → 200 report
   ```
   Для request-scoped контролера Nest створює екземпляр на початку обробки маршруту, ще до guards, — тож навіть відхилений запит платить за побудову графа. Ще одна причина не робити контролери request-scoped без потреби.

28. Результат:

   ```text
   GET /
   → 500 {"filter":"controller"}
   GET /unknown
   → 500 {"filter":"global"}
   ```

29. Шар винятків Nest — це `try/catch` (і обробка відхилених `Promise`) навколо виклику ланцюжка обробки конкретного запиту. Колбек `setTimeout` виконується пізніше, в іншому стеку викликів, коли обробник уже повернув результат; `Promise` без `await` ніхто з конвеєра не очікує. Тому їхні помилки «вилітають» за межі запиту: синхронний `throw` у таймері стає `uncaughtException`, а відхилений `Promise` — `unhandledRejection`, що в сучасному Node за замовчуванням аварійно завершує процес. Виправлення: якщо результат потрібен для відповіді — `await`; якщо це справді фонова робота — обгорнути її в `try/catch` або `.catch(err => logger.error(...))`, а краще винести в чергу ([events-scheduling-and-queues.md](events-scheduling-and-queues.md)); додатково — глобальні `process.on("unhandledRejection")` для логування як остання лінія.

30. Результат:

   ```text
   GET /users/7
   ▶ middleware params: {"path":["users","7"]}
   ▶ guard params: {"id":"7"}
   ▶ handler id: 7 number
   → 200 {"id":7}
   ```
   Middleware монтується на шаблон `{*path}`, а не на маршрут обробника, тож `req.params` містить лише захоплення цього шаблону (`path`). Параметри маршруту `:id` з'являються, коли запит дійшов до маршруту: guard бачить рядок `"7"`, а число з'являється лише після pipes.

31. Результат:

   ```text
   POST /events {"at":"2026-12-05T10:00:00Z"}
   ▶ guard: string
   ▶ interceptor: Object
   ▶ handler: EventDto true
   → 201 {"year":2026}
   ```

32. Результат:

   ```text
   GET /users
   ▶ interceptor sees: User { id: 1, password: 'secret' }
   → 200 {"id":1}
   ```
   Interceptor отримує значення до серіалізації — екземпляр класу з усіма полями. JSON (тут через `toJSON`) Nest робить уже при відправці. Тому логувати результат обробника «як є» небезпечно: у лог потрапить пароль.

33. Результат:

   ```text
   GET /
   ▶ handler: null
   → 500 {}
   ```
   Фільтр отримує `ArgumentsHost` — лише аргументи виклику: технічно це той самий клас, що й `ExecutionContext`, але обробник і клас у ньому не задані. Тому метадані (`@Roles`, `@Public`) з фільтра не прочитати; якщо формат помилки має залежати від обробника, цю інформацію заздалегідь кладуть у `req` (наприклад, interceptor або guard).

34. Результат:

   ```text
   GET /
   Accept-Language: uk-UA,uk;q=0.9
   ▶ decorator factory
   ▶ pipe got uk
   → 200 {"locale":"UK"}
   ```
   Значення власного декоратора параметра обчислюється безпосередньо перед pipes, і (на відміну від `@Req()`) pipes з `@UsePipes` до нього застосовуються. Для `StandardSchemaValidationPipe` і `ValidationPipe` є окремі опції, що вмикають чи вимикають перевірку власних декораторів.

35. Результат:

   ```text
   GET /
   ▶ same context: false
   ▶ same request: true
   ▶ same handler: true
   → 200 ok
   ```
   Кожен етап отримує власний об'єкт `ExecutionContext`, але всі вони обгортають ті самі `req`, `res` і обробник. Тому дані між етапами передають через `req` (або `AsyncLocalStorage`), а не через контекст.

36. Результат:

   ```text
   GET /files
   ▶ metric: download NotFoundException
   ▶ filter
   → 404 {"missing":true}
   ```

37. Результат:

   ```text
   ▶ before bootstrap
   ▶ guard created
   ▶ controller created
   GET /
   ▶ guard runs
   → 200 ok
   GET /
   ▶ guard runs
   → 200 ok
   ```

38. Результат:

   ```text
   GET /
   → 203 {"data":"hello"}
     set-cookie: seen=1; Path=/
   ```

39. Pipe прив'язаний до конкретного параметра і знає його метатип (DTO-клас), тож може валідувати й перетворювати дані декларативно, повернути вже типізований об'єкт обробнику і дати зрозумілу 400 з переліком полів; guard отримує сире тіло без типу і вміє лише сказати «так/ні» (403), не змінюючи даних. Крім того, валідацію логічно робити лише для авторизованих запитів — тобто після guards. Перевірка власності — питання доступу, а не формату даних: її відповідь — 403/404, і вона має спрацювати до будь-якої роботи з даними та до interceptors (кешу, логування). Guard бачить користувача з `req.user`, метадані обробника і параметри маршруту, тож може завантажити ресурс і порівняти власника. Якщо ж для перевірки потрібна повністю завантажена сутність, яка й так потрібна обробнику, часто перевіряють у сервісі, щоб не робити два запити в БД.

40. Один з розв'язків:

   ```ts
   import { CallHandler, CanActivate, Controller, ExecutionContext, Get, Injectable, MiddlewareConsumer, Module, NestInterceptor, NestModule, UseGuards } from "@nestjs/common";
   import { APP_INTERCEPTOR } from "@nestjs/core";
   import type { NextFunction, Request, Response } from "express";
   import { Observable, tap } from "rxjs";
   
   function done(req: Request, res: Response, next: NextFunction) {
     res.on("finish", () => console.log("done", req.originalUrl, res.statusCode));
     next();
   }
   
   @Injectable()
   class OkInterceptor implements NestInterceptor {
     intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
       const url = context.switchToHttp().getRequest<Request>().originalUrl;
       return next.handle().pipe(tap(() => console.log("ok", url)));
     }
   }
   
   @Injectable()
   class DenyGuard implements CanActivate {
     canActivate() {
       return false;
     }
   }
   
   @Controller()
   class AppController {
     @Get("ok")
     ok() {
       return "ok";
     }
   
     @Get("secret")
     @UseGuards(DenyGuard)
     secret() {
       return "secret";
     }
   }
   
   @Module({ controllers: [AppController], providers: [{ provide: APP_INTERCEPTOR, useClass: OkInterceptor }] })
   class AppModule implements NestModule {
     configure(consumer: MiddlewareConsumer) {
       consumer.apply(done).forRoutes("{*path}");
     }
   }
   ```

   Перевірка:

   ```text
   GET /ok
   ▶ ok /ok
   ▶ done /ok 200
   → 200 ok
   GET /secret
   ▶ done /secret 403
   → 403 {"message":"Forbidden resource","error":"Forbidden","statusCode":403}
   GET /nope
   ▶ done /nope 404
   → 404 {"message":"Cannot GET /nope","error":"Not Found","statusCode":404}
   ```

41. Один з розв'язків:

   ```ts
   import { CanActivate, Controller, createParamDecorator, ExecutionContext, Get, Injectable, MiddlewareConsumer, Module, NestModule, UnauthorizedException, UseGuards } from "@nestjs/common";
   import type { NextFunction, Request, Response } from "express";
   
   type AuthRequest = Request & { token?: string; user?: string };
   
   function extractToken(req: AuthRequest, res: Response, next: NextFunction) {
     const [type, token] = (req.headers.authorization ?? "").split(" ");
     if (type === "Bearer" && token) {
       req.token = token;
     }
     next();
   }
   
   @Injectable()
   class TokenGuard implements CanActivate {
     private readonly tokens: Record<string, string> = { "t-1": "ann" };
     canActivate(context: ExecutionContext) {
       const req = context.switchToHttp().getRequest<AuthRequest>();
       if (!req.token) {
         throw new UnauthorizedException();
       }
       const user = this.tokens[req.token];
       if (!user) {
         throw new UnauthorizedException("Unknown token");
       }
       req.user = user;
       return true;
     }
   }
   
   const CurrentUser = createParamDecorator((data: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<AuthRequest>().user);
   
   @Controller("me")
   @UseGuards(TokenGuard)
   class MeController {
     @Get()
     me(@CurrentUser() user: string) {
       return { user };
     }
   }
   
   @Module({ controllers: [MeController] })
   class AppModule implements NestModule {
     configure(consumer: MiddlewareConsumer) {
       consumer.apply(extractToken).forRoutes("{*path}");
     }
   }
   ```

   Перевірка:

   ```text
   GET /me
   → 401 {"message":"Unauthorized","statusCode":401}
   GET /me
   Authorization: Bearer t-9
   → 401 {"message":"Unknown token","error":"Unauthorized","statusCode":401}
   GET /me
   Authorization: Bearer t-1
   → 200 {"user":"ann"}
   ```

42. Один з розв'язків:

   ```ts
   import { CallHandler, CanActivate, Controller, ExecutionContext, Get, Inject, Injectable, MiddlewareConsumer, Module, NestInterceptor, NestModule, PipeTransform, Query, Req, Scope } from "@nestjs/common";
   import { APP_GUARD, APP_INTERCEPTOR, APP_PIPE, REQUEST } from "@nestjs/core";
   import type { NextFunction, Request, Response } from "express";
   import { Observable, map } from "rxjs";
   
   type TraceRequest = Request & { trace: string[] };
   
   function startTrace(req: TraceRequest, res: Response, next: NextFunction) {
     req.trace = ["mw"];
     next();
   }
   
   @Injectable()
   class TraceGuard implements CanActivate {
     canActivate(context: ExecutionContext) {
       context.switchToHttp().getRequest<TraceRequest>().trace.push("guard");
       return true;
     }
   }
   
   @Injectable()
   class TraceInterceptor implements NestInterceptor {
     intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
       const req = context.switchToHttp().getRequest<TraceRequest>();
       req.trace.push("in");
       return next.handle().pipe(
         map(() => {
           req.trace.push("out");
           return req.trace.join(">");
         }),
       );
     }
   }
   
   @Injectable({ scope: Scope.REQUEST })
   class TracePipe implements PipeTransform {
     constructor(@Inject(REQUEST) private readonly req: TraceRequest) {}
     transform(value: unknown, meta: { type: string }) {
       if (meta.type === "query") {
         this.req.trace.push("pipe");
       }
       return value;
     }
   }
   
   @Controller()
   class AppController {
     @Get("t")
     t(@Req() req: TraceRequest, @Query("x") x: string) {
       req.trace.push("handler");
       return "ok";
     }
   }
   
   @Module({
     controllers: [AppController],
     providers: [
       { provide: APP_GUARD, useClass: TraceGuard },
       { provide: APP_INTERCEPTOR, useClass: TraceInterceptor },
       { provide: APP_PIPE, useClass: TracePipe },
     ],
   })
   class AppModule implements NestModule {
     configure(consumer: MiddlewareConsumer) {
       consumer.apply(startTrace).forRoutes("{*path}");
     }
   }
   ```

   Перевірка:

   ```text
   GET /t?x=1
   → 200 mw>guard>in>pipe>handler>out
   ```
   Pipe не отримує `req` через аргументи, тож тут він request-scoped і впроваджує `REQUEST`. У реальному коді таку потребу частіше закривають власним декоратором параметра, який читає `req` сам.

43. Один з розв'язків:

   ```ts
   import { BadRequestException, Body, CallHandler, Controller, ExecutionContext, Injectable, Module, NestInterceptor, Post, UseInterceptors, ValidationPipe } from "@nestjs/common";
   import { IsPositive } from "class-validator";
   import type { Request } from "express";
   import { Observable, of, tap } from "rxjs";
   
   class PaymentDto {
     @IsPositive()
     amount: number;
   }
   
   @Injectable()
   class IdempotencyInterceptor implements NestInterceptor {
     private readonly responses = new Map<string, unknown>();
   
     intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
       const key = context.switchToHttp().getRequest<Request>().headers["idempotency-key"];
       if (typeof key !== "string") {
         throw new BadRequestException("idempotency-key header is required");
       }
       if (this.responses.has(key)) {
         return of(this.responses.get(key));
       }
       return next.handle().pipe(tap((value) => this.responses.set(key, value)));
     }
   }
   
   @Controller("payments")
   class PaymentsController {
     @Post()
     @UseInterceptors(IdempotencyInterceptor)
     charge(@Body(new ValidationPipe()) dto: PaymentDto) {
       console.log("charging", dto.amount);
       return { charged: dto.amount };
     }
   }
   
   @Module({ controllers: [PaymentsController] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   POST /payments {"amount":-1}
   → 400 {"message":"idempotency-key header is required","error":"Bad Request","statusCode":400}
   POST /payments {"amount":10}
   idempotency-key: k1
   ▶ charging 10
   → 201 {"charged":10}
   POST /payments {"amount":10}
   idempotency-key: k1
   → 201 {"charged":10}
   POST /payments {"amount":-1}
   idempotency-key: k2
   → 400 {"message":["amount must be a positive number"],"error":"Bad Request","statusCode":400}
   ```
   Interceptor виконується до pipes, тому відсутній ключ дає 400 раніше за валідацію тіла. Мапа в полі interceptor тут — свідомий спільний стан між запитами (кеш), а не дані одного запиту; у кластері його переносять у Redis.

44. Один з розв'язків:

   ```ts
   import { ArgumentsHost, CanActivate, Catch, Controller, ExecutionContext, ForbiddenException, Get, HttpException, Injectable, Module, UseGuards } from "@nestjs/common";
   import { APP_FILTER, BaseExceptionFilter, Reflector } from "@nestjs/core";
   import type { Request, Response } from "express";
   
   const RequiresPlan = Reflector.createDecorator<string>();
   
   @Injectable()
   class PlanGuard implements CanActivate {
     constructor(private readonly reflector: Reflector) {}
     canActivate(context: ExecutionContext) {
       const plan = this.reflector.getAllAndOverride(RequiresPlan, [context.getHandler(), context.getClass()]);
       if (!plan || context.switchToHttp().getRequest<Request>().headers["x-plan"] === plan) {
         return true;
       }
       throw new ForbiddenException(`Plan ${plan} required`, { errorCode: "PLAN_REQUIRED" });
     }
   }
   
   @Catch()
   class PlanFilter extends BaseExceptionFilter {
     catch(exception: unknown, host: ArgumentsHost) {
       if (exception instanceof HttpException && exception.errorCode === "PLAN_REQUIRED") {
         host.switchToHttp().getResponse<Response>().status(402).json({ upgradeUrl: "/billing" });
         return;
       }
       super.catch(exception, host);
     }
   }
   
   @Controller()
   @UseGuards(PlanGuard)
   class AppController {
     @Get("export")
     @RequiresPlan("pro")
     export() {
       return "csv";
     }
   }
   
   @Module({ controllers: [AppController], providers: [{ provide: APP_FILTER, useClass: PlanFilter }] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /export
   x-plan: free
   → 402 {"upgradeUrl":"/billing"}
   GET /export
   x-plan: pro
   → 200 csv
   GET /missing-route
   → 404 {"message":"Cannot GET /missing-route","error":"Not Found","statusCode":404}
   ```

45. Один з розв'язків:

   ```ts
   import { CallHandler, CanActivate, ConflictException, Controller, Delete, ExecutionContext, Injectable, Module, NestInterceptor, Param, UnauthorizedException, UseGuards, UseInterceptors } from "@nestjs/common";
   import type { Request } from "express";
   import { Observable, tap } from "rxjs";
   
   type UserRequest = Request & { user?: string };
   
   @Injectable()
   class HeaderUserGuard implements CanActivate {
     canActivate(context: ExecutionContext) {
       const req = context.switchToHttp().getRequest<UserRequest>();
       const user = req.headers["x-user"];
       if (typeof user !== "string") {
         throw new UnauthorizedException();
       }
       req.user = user;
       return true;
     }
   }
   
   @Injectable()
   class AuditInterceptor implements NestInterceptor {
     intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
       const user = context.switchToHttp().getRequest<UserRequest>().user;
       const action = `${context.getClass().name}.${context.getHandler().name}`;
       return next.handle().pipe(tap(() => console.log("audit", user, action)));
     }
   }
   
   @Controller("docs")
   @UseGuards(HeaderUserGuard)
   @UseInterceptors(AuditInterceptor)
   class DocsController {
     @Delete("locked/:id")
     removeLocked() {
       throw new ConflictException("Document is locked");
     }
   
     @Delete(":id")
     remove(@Param("id") id: string) {
       return { deleted: id };
     }
   }
   
   @Module({ controllers: [DocsController] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   DELETE /docs/1
   → 401 {"message":"Unauthorized","statusCode":401}
   DELETE /docs/1
   x-user: ann
   ▶ audit ann DocsController.remove
   → 200 {"deleted":"1"}
   DELETE /docs/locked/2
   x-user: ann
   → 409 {"message":"Document is locked","error":"Conflict","statusCode":409}
   ```
   Interceptor читає `req.user` до `handle()` — guard уже відпрацював. Маршрут `locked/:id` оголошено раніше за `:id`, інакше `:id` перехопив би його.

46. Один з розв'язків:

   ```ts
   import { Body, CanActivate, Controller, ExecutionContext, Injectable, Module, PipeTransform, Post, UseGuards } from "@nestjs/common";
   import { APP_PIPE } from "@nestjs/core";
   import type { Request } from "express";
   
   @Injectable()
   class NoAdminFieldGuard implements CanActivate {
     canActivate(context: ExecutionContext) {
       return !("role" in (context.switchToHttp().getRequest<Request>().body ?? {}));
     }
   }
   
   @Injectable()
   class TrimPipe implements PipeTransform {
     transform(value: unknown, meta: { type: string }) {
       if (meta.type !== "body" || !value || typeof value !== "object") {
         return value;
       }
       return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, typeof v === "string" ? v.trim() : v]));
     }
   }
   
   @Controller("profile")
   class ProfileController {
     @Post()
     @UseGuards(NoAdminFieldGuard)
     update(@Body() body: Record<string, unknown>) {
       return body;
     }
   }
   
   @Module({ controllers: [ProfileController], providers: [{ provide: APP_PIPE, useClass: TrimPipe }] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   POST /profile {"name":"  Ann  "}
   → 201 {"name":"Ann"}
   POST /profile {"name":"Eve","role":"admin"}
   → 403 {"message":"Forbidden resource","error":"Forbidden","statusCode":403}
   ```

47. Middleware виконується до guards, тож кеш у middleware віддасть закешований звіт **будь-кому**, навіть без токена чи з чужою роллю: перевірки доступу просто не запустяться. Крім того, middleware не знає обробника й метаданих (не може вимкнути кеш через `@NoCache()`), не бачить результат обробника до серіалізації і не вміє розрізняти відповіді за користувачем без ручної логіки. Правильне місце — interceptor (як `CacheInterceptor` з `@nestjs/cache-manager`): він виконується після guards, тож закешована відповідь віддається лише тим, хто пройшов авторизацію, а ключ кешу можна будувати з урахуванням користувача чи тенанта. Виграш у швидкості від middleware мізерний порівняно з ризиком витоку даних.

48. Обмеження частоти має спрацювати якомога раніше, щоб відхилений запит нічого не коштував: не валідував тіло (pipes), не запускав кеш чи логування обробника (interceptors). Серед механізмів, що знають обробник, найраніший — guard. А знати обробник потрібно: ліміти задаються метаданими на контролері чи методі (`@Throttle({ default: { limit: 3, ttl: 60000 } })`, `@SkipThrottle()`), і їх читає `Reflector`; middleware цього не вміє. Guard також працює однаково для HTTP, WebSocket і GraphQL через `ExecutionContext` і кидає звичайний виняток (429), який проходить через фільтри ([caching-and-rate-limiting.md](caching-and-rate-limiting.md)).

49. (1) Middleware: генерує id, кладе в `req` і `AsyncLocalStorage`, ставить заголовок — найраніше, щоб id був у всіх наступних логах, навіть для 404. (2) Глобальний `AuthGuard` (`APP_GUARD`) з `@Public()` для винятків: дешева перевірка до будь-якої роботи, 401. (3) `RolesGuard` після `AuthGuard` з `@Roles(["buyer"])` на методі: потребує метаданих обробника, яких middleware не бачить; 403. (4) `ValidationPipe` (глобальний або на `@Body`): прив'язаний до параметра і його DTO, повертає типізований об'єкт, 400 — і виконується лише для авторизованих. (5) Глобальний interceptor з `map(data => ({ data }))`: бачить результат обробника до серіалізації. (6) Interceptor з `timeout` і перетворенням `TimeoutError` → 408 (на методі або глобально з метаданими `@Timeout`). (7) Фільтр (`APP_FILTER`) `@Catch(DbError)` з мапінгом коду драйвера на 409 — або переклад у доменну помилку в репозиторії; фільтр бачить помилку незалежно від того, де вона виникла. (8) Middleware з `res.on("finish")`: лише воно бачить остаточний статус для всіх випадків, включно з відмовами guards і 404, яких interceptor не бачить.

50. Найпростіше — e2e-тест з `Test.createTestingModule` і `supertest`, де в тестовому модулі є «шпигуни» на кожному рівні (або справжні компоненти з впровадженим spy-логером), а тест перевіряє послідовність записів для успішного запиту, відмови guard, помилки pipe і помилки обробника. Важливо підключати глобальні компоненти так само, як у `main.ts`: усе, що зареєстровано через `useGlobal*` у `main.ts`, у тестовому застосунку саме не з'явиться, тому глобальні guards/pipes/interceptors/filters краще реєструвати через `APP_*` у модулях або винести налаштування застосунку в спільну функцію `configureApp(app)`, яку викликають і `main.ts`, і тест. Окремими тестами фіксують «краї»: що interceptor не бачить відмови guard, що фільтр отримує вже перетворену interceptor помилку, що `@HttpCode` і заголовки встановлено. Для діагностики в живому застосунку допомагають логер з id запиту й Devtools/трасування ([testing.md](testing.md), [logging.md](logging.md)).
