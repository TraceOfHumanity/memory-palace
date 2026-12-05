# NestJS: власні декоратори та контекст виконання

Майже все в Nest оголошується декораторами: `@Controller`, `@Get`, `@Body`, `@UseGuards`, `@Roles`. Щоб упевнено ними користуватися і писати власні, треба розуміти три речі: **як працюють декоратори TypeScript** (що і коли вони роблять з класом), **як Nest зберігає й читає метадані** (`Reflector`, `SetMetadata`) і **що таке контекст виконання** (`ArgumentsHost`, `ExecutionContext`), через який guards, interceptors, filters і декоратори параметрів дістають запит незалежно від транспорту.

Пов'язані нотатки: [NestJS — зміст](NestJS%20—%20зміст.md), [guards.md](guards.md), [interceptors.md](interceptors.md), [exception-filters.md](exception-filters.md), [pipes-and-validation.md](pipes-and-validation.md), [providers-and-dependency-injection.md](providers-and-dependency-injection.md), [request-lifecycle.md](request-lifecycle.md).

Під прикладами стоїть блок результатів: `▶` — вивід у консоль, `GET /path` і `→ 200 …` — запит і відповідь (з окремими заголовками, якщо вони важливі), `💥` — виняток, `✗ рядок N, TSxxxx` — помилка компіляції TypeScript.

---

## 1. Що таке декоратор

Nest використовує «старі» декоратори TypeScript (`experimentalDecorators: true`). Декоратор — звичайна функція, яку TypeScript викликає **один раз під час оголошення класу**, а не під час кожного виклику методу. Вона отримує ціль і може:

- записати **метадані** (найчастіше — саме це робить Nest);
- замінити метод або клас.

| Вид | Сигнатура | Приклад у Nest |
|---|---|---|
| класу | `(target: Function) => void` | `@Controller()`, `@Injectable()`, `@Module()` |
| методу | `(target, key, descriptor) => void` | `@Get()`, `@UseGuards()`, `@HttpCode()` |
| властивості | `(target, key) => void` | `@Inject()` на полі |
| параметра | `(target, key, index) => void` | `@Body()`, `@Param()`, `@Inject()` у конструкторі |

`@Get(":id")` — це **фабрика**: виклик `Get(":id")` повертає власне декоратор.

### Порядок виконання

```ts
function log(name: string) {
  console.log("factory", name);
  return (...args: unknown[]) => {
    console.log("apply", name);
  };
}

@log("class 1")
@log("class 2")
class Demo {
  @log("method 1")
  @log("method 2")
  run(@log("param a") a: string, @log("param b") b: string) {}

  @log("property")
  value = 1;
}

console.log("class declared");
new Demo();
console.log("instance created");
```

```text
▶ factory method 1
▶ factory method 2
▶ factory param a
▶ factory param b
▶ apply param b
▶ apply param a
▶ apply method 2
▶ apply method 1
▶ factory property
▶ apply property
▶ factory class 1
▶ factory class 2
▶ apply class 2
▶ apply class 1
▶ class declared
▶ instance created
```

Правила, які звідси видно:

- фабрики викликаються **згори вниз**, а самі декоратори застосовуються **знизу вгору** (найближчий до цілі — першим);
- декоратори параметрів застосовуються раніше за декоратори свого методу, починаючи з **останнього** параметра;
- члени класу обробляються в порядку оголошення, а декоратори класу — **останніми**;
- усе відбувається один раз, при оголошенні класу; створення екземпляра декоратори не запускає.

### Метадані і `reflect-metadata`

Метадані зберігаються через API `Reflect.defineMetadata(key, value, target)` / `Reflect.getMetadata(key, target)` з пакета `reflect-metadata` (Nest підключає його сам). З `emitDecoratorMetadata: true` компілятор додатково записує типи: `design:paramtypes` (типи параметрів конструктора чи методу), `design:type`, `design:returntype`. Саме з `design:paramtypes` конструктора Nest дізнається, що впроваджувати, а з `design:paramtypes` методу `ValidationPipe` бере DTO-клас.

```ts
import { Body, Controller, Get, Injectable, Param, Post } from "@nestjs/common";

@Injectable()
class UsersService {}

class CreateUserDto {
  name: string;
}

@Controller("users")
class UsersController {
  constructor(private readonly users: UsersService) {}

  @Post()
  create(@Body() dto: CreateUserDto) {}

  @Get(":id")
  findOne(@Param("id") id: number) {}
}

const names = (types: Function[]) => types.map((t) => t.name);
console.log("ctor:", names(Reflect.getMetadata("design:paramtypes", UsersController)));
console.log("create:", names(Reflect.getMetadata("design:paramtypes", UsersController.prototype, "create")));
console.log("findOne:", names(Reflect.getMetadata("design:paramtypes", UsersController.prototype, "findOne")));
console.log("path:", Reflect.getMetadata("path", UsersController), Reflect.getMetadata("path", UsersController.prototype.findOne));
console.log("keys on findOne:", Reflect.getMetadataKeys(UsersController.prototype.findOne));
```

```text
▶ ctor: [ 'UsersService' ]
▶ create: [ 'CreateUserDto' ]
▶ findOne: [ 'Number' ]
▶ path: users :id
▶ keys on findOne: [ 'path', 'method' ]
```

Метадані маршруту (`path`, `method`) Nest записує прямо на функцію-обробник `UsersController.prototype.findOne`, а метадані параметрів — на клас за ключем `__routeArguments__`. Під час запуску Nest обходить контролери, читає ці метадані й будує маршрути.

`design:*` записується лише для типів, що існують під час виконання: класів і примітивів. Для інтерфейсу чи типу-об'єднання компілятор запише `Object` — тому DI за інтерфейсом без `@Inject(TOKEN)` неможливий, а DTO мають бути класами.

## 2. Вбудовані декоратори параметрів

| Декоратор | Що дає |
|---|---|
| `@Req()`, `@Request()` | об'єкт запиту платформи |
| `@Res()`, `@Response()` | об'єкт відповіді (вимикає автоматичну відповідь, якщо без `passthrough`) |
| `@Next()` | функцію `next` |
| `@Session()` | `req.session` |
| `@Param(key?)` | `req.params` або `req.params[key]` |
| `@Body(key?)` | `req.body` або його поле |
| `@Query(key?)` | `req.query` або його поле |
| `@Headers(name?)` | `req.headers` або один заголовок |
| `@Ip()` | `req.ip` |
| `@HostParam()` | `req.hosts` (параметри з `@Controller({ host })`) |

Про те, як ці декоратори поєднуються з pipes, — у [controllers.md](controllers.md) і [pipes-and-validation.md](pipes-and-validation.md).

## 3. `createParamDecorator`: власний декоратор параметра

Типова ситуація: guard автентифікації кладе користувача в `req.user`, і кожен обробник витягує його через `@Req() req` → `req.user`. Власний декоратор робить це декларативно і прибирає залежність обробника від об'єкта запиту:

```ts
import { CanActivate, Controller, createParamDecorator, ExecutionContext, Get, Injectable, Module, UseGuards } from "@nestjs/common";

type User = { id: number; firstName: string; email: string };

const CurrentUser = createParamDecorator((field: keyof User | undefined, ctx: ExecutionContext) => {
  const user: User | undefined = ctx.switchToHttp().getRequest().user;
  return field ? user?.[field] : user;
});

@Injectable()
class FakeAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    context.switchToHttp().getRequest().user = { id: 1, firstName: "Ann", email: "ann@example.com" };
    return true;
  }
}

@Controller("me")
@UseGuards(FakeAuthGuard)
class MeController {
  @Get()
  me(@CurrentUser() user: User) {
    return user;
  }

  @Get("greeting")
  greeting(@CurrentUser("firstName") name: string) {
    return `Hello, ${name}`;
  }
}

@Module({ controllers: [MeController] })
class AppModule {}
```

```text
GET /me
→ 200 {"id":1,"firstName":"Ann","email":"ann@example.com"}
GET /me/greeting
→ 200 Hello, Ann
```

Фабрика `createParamDecorator((data, ctx) => value)`:

- `data` — те, що передали в декоратор (`@CurrentUser("firstName")` → `"firstName"`); тип першого параметра фабрики стає типом аргументу декоратора;
- `ctx` — `ExecutionContext`: звідси запит, обробник і метадані;
- повернене значення стає аргументом обробника. Фабрика може бути `async` — тоді Nest дочекається значення.

Фабрика виконується **на кожен запит**, перед pipes цього параметра.

### Декоратори параметрів і pipes

Значення власного декоратора проходить через pipes так само, як `@Body()`: глобальні, контролера, методу і ті, що передані прямо в декоратор: `@CurrentUser(new ValidationPipe({ validateCustomDecorators: true }))`. `ValidationPipe` і `StandardSchemaValidationPipe` за замовчуванням **не** валідують власні декоратори — це вмикає опція `validateCustomDecorators: true`.

```ts
import { Controller, createParamDecorator, ExecutionContext, Get, Module, ValidationPipe } from "@nestjs/common";
import { IsInt, Max, Min } from "class-validator";
import { Type } from "class-transformer";

class Pagination {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number;

  @Type(() => Number)
  @IsInt()
  @Max(100)
  limit: number;
}

const PageQuery = createParamDecorator((data: unknown, ctx: ExecutionContext) => {
  const query = ctx.switchToHttp().getRequest().query;
  return { page: query.page ?? "1", limit: query.limit ?? "20" };
});

@Controller("posts")
class PostsController {
  @Get()
  list(@PageQuery(new ValidationPipe({ validateCustomDecorators: true, transform: true })) pagination: Pagination) {
    return pagination;
  }

  @Get("unchecked")
  unchecked(@PageQuery(new ValidationPipe({ transform: true })) pagination: Pagination) {
    return pagination;
  }
}

@Module({ controllers: [PostsController] })
class AppModule {}
```

```text
GET /posts?page=2
→ 200 {"page":2,"limit":20}
GET /posts?limit=500
→ 400 {"message":["limit must not be greater than 100"],"error":"Bad Request","statusCode":400}
GET /posts/unchecked?limit=500
→ 200 {"page":"1","limit":"500"}
```

Без `validateCustomDecorators` `ValidationPipe` пропустив значення як є: ні перевірки, ні перетворення рядків на числа.

Декоратори параметрів приймають і опцію `schema` для `StandardSchemaValidationPipe`: `@CurrentUser("email", { schema: z.email() })` ([pipes-and-validation.md](pipes-and-validation.md)).

## 4. `applyDecorators`: композиція

Коли той самий набір декораторів повторюється над багатьма обробниками, його збирають в один через `applyDecorators(...decorators)`. Результат — звичайний декоратор, який можна ставити на метод або клас (залежно від того, які декоратори всередині).

```ts
import { applyDecorators, CanActivate, Controller, ExecutionContext, Get, HttpCode, Injectable, Module, SetMetadata, UseGuards } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";

@Injectable()
class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(context: ExecutionContext) {
    const roles = this.reflector.get<string[]>("roles", context.getHandler()) ?? [];
    const role = String(context.switchToHttp().getRequest<Request>().headers["x-role"]);
    return roles.length === 0 || roles.includes(role);
  }
}

function Auth(...roles: string[]) {
  return applyDecorators(SetMetadata("roles", roles), UseGuards(RolesGuard));
}

function AdminAction() {
  return applyDecorators(Auth("admin"), HttpCode(202));
}

@Controller("admin")
class AdminController {
  @Get("users")
  @Auth("admin", "support")
  users() {
    return ["Ann"];
  }

  @Get("reindex")
  @AdminAction()
  reindex() {
    return { started: true };
  }
}

@Module({ controllers: [AdminController] })
class AppModule {}
```

```text
GET /admin/users
x-role: support
→ 200 ["Ann"]
GET /admin/reindex
x-role: support
→ 403 {"message":"Forbidden resource","error":"Forbidden","statusCode":403}
GET /admin/reindex
x-role: admin
→ 202 {"started":true}
```

Композиції можна вкладати (`AdminAction` використовує `Auth`). Так з'являються «словники» застосунку: `@Auth()`, `@PublicEndpoint()`, `@AdminAction()`, які описують намір, а не механіку.

### Власний декоратор класу

Так само збирають декоратор контролера: `@Controller` + guards + метадані.

```ts
import { applyDecorators, CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, UseInterceptors } from "@nestjs/common";
import { Observable, map } from "rxjs";

@Injectable()
class EnvelopeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(map((data) => ({ data })));
  }
}

function ApiController(prefix: string) {
  return applyDecorators(Controller(`api/${prefix}`), UseInterceptors(EnvelopeInterceptor));
}

@ApiController("books")
class BooksController {
  @Get()
  list() {
    return ["Dune"];
  }
}

@Module({ controllers: [BooksController] })
class AppModule {}
```

```text
GET /api/books
→ 200 {"data":["Dune"]}
```

## 5. Власні декоратори методу: що можна, а що ламає Nest

Іноді хочеться декоратор, що **обгортає** метод (логування, кеш, повтори) прямо в TypeScript, без interceptor:

```ts
function Measure(): MethodDecorator {
  return (target, key, descriptor: PropertyDescriptor) => {
    const original = descriptor.value;
    descriptor.value = async function (...args: unknown[]) {
      const started = performance.now();
      try {
        return await original.apply(this, args);
      } finally {
        console.log(String(key), performance.now() - started);
      }
    };
  };
}
```

Підступ: метадані Nest записані **на саму функцію** (`descriptor.value`). Якщо `@Measure()` замінює функцію новою, метадані, що вже були на старій, лишаються на старій. Результат залежить від **порядку** декораторів:

```ts
import { Controller, Get, Module } from "@nestjs/common";

function Wrap(): MethodDecorator {
  return (target, key, descriptor: PropertyDescriptor) => {
    const original = descriptor.value;
    descriptor.value = function (this: unknown, ...args: unknown[]) {
      console.log("wrapped", String(key));
      return original.apply(this, args);
    };
  };
}

@Controller()
class AppController {
  @Get("below")
  @Wrap()
  below() {
    return "below";
  }

  @Wrap()
  @Get("above")
  above() {
    return "above";
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```text
GET /below
▶ wrapped below
→ 200 below
GET /above
→ 404 {"message":"Cannot GET /above","error":"Not Found","statusCode":404}
```

- `@Wrap()` **нижче** `@Get`: спершу підмінено функцію, потім `@Get` записав метадані на нову — маршрут працює і обгортка спрацьовує;
- `@Wrap()` **вище** `@Get`: `@Get` записав метадані на оригінал, а `@Wrap` замінив його функцією без метаданих — Nest не бачить маршруту, 404.

Тому обгортаючі декоратори або ставлять найнижче, або копіюють метадані зі старої функції на нову (`Reflect.getMetadataKeys(original).forEach(...)`). Для наскрізної логіки довкола обробників краще interceptors — вони не втручаються в метадані.

## 6. `ArgumentsHost` і `ExecutionContext`

Guards, interceptors, filters і декоратори параметрів не отримують `req` напряму: Nest передає їм **обгортку над аргументами** поточного виклику. Це дозволяє одному компоненту працювати з різними транспортами:

| Транспорт | `getType()` | `getArgs()` |
|---|---|---|
| HTTP | `"http"` | `[req, res, next]` |
| WebSocket | `"ws"` | `[client, data, ...]` |
| мікросервіси | `"rpc"` | `[data, context]` |
| GraphQL | `"graphql"` (через `GqlExecutionContext`) | `[root, args, context, info]` |

`ArgumentsHost` (у filters) дає:

- `getType()`, `getArgs()`, `getArgByIndex(i)`;
- `switchToHttp()` → `getRequest()`, `getResponse()`, `getNext()`;
- `switchToWs()` → `getClient()`, `getData()`, `getPattern()`;
- `switchToRpc()` → `getData()`, `getContext()`.

`ExecutionContext` (у guards, interceptors, декораторах параметрів) розширює його двома методами:

- `getHandler()` — функція-обробник, яку буде викликано;
- `getClass()` — клас контролера (шлюзу, резолвера).

```ts
import { createParamDecorator, Controller, ExecutionContext, Get, Module } from "@nestjs/common";
import type { Request } from "express";

const Where = createParamDecorator((data: unknown, ctx: ExecutionContext) => {
  const req = ctx.switchToHttp().getRequest<Request>();
  return {
    type: ctx.getType(),
    controller: ctx.getClass().name,
    handler: ctx.getHandler().name,
    args: ctx.getArgs().length,
    sameReq: ctx.getArgByIndex(0) === req,
  };
});

@Controller("orders")
class OrdersController {
  @Get()
  list(@Where() where: unknown) {
    return where;
  }
}

@Module({ controllers: [OrdersController] })
class AppModule {}
```

```text
GET /orders
→ 200 {"type":"http","controller":"OrdersController","handler":"list","args":3,"sameReq":true}
```

Компонент для кількох транспортів спершу перевіряє `getType()` і лише потім обирає `switchToHttp()` / `switchToWs()` / `switchToRpc()`. Звертатися до аргументів за індексом (`getArgByIndex(0)`) можна, але це прив'язує код до конкретного транспорту.

## 7. `Reflector` докладно

`Reflector` — провайдер з `@nestjs/core`, доступний для впровадження в будь-якому модулі. Він читає метадані, записані `SetMetadata` або декораторами з `Reflector.createDecorator`.

| Метод | Повертає |
|---|---|
| `get(decoratorOrKey, target)` | значення з однієї цілі |
| `getAll(decoratorOrKey, targets)` | масив значень з кожної цілі (з `undefined`) |
| `getAllAndOverride(decoratorOrKey, targets)` | перше значення, що не `undefined` |
| `getAllAndMerge(decoratorOrKey, targets)` | масиви склеєні, об'єкти злиті, скаляри зібрані в масив |

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, UseGuards } from "@nestjs/common";
import { Reflector } from "@nestjs/core";

const Tags = Reflector.createDecorator<string[]>();

@Injectable()
class ShowGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(context: ExecutionContext) {
    const targets = [context.getHandler(), context.getClass()];
    console.log("get handler:", this.reflector.get(Tags, context.getHandler()));
    console.log("getAll:", this.reflector.getAll(Tags, targets));
    console.log("override:", this.reflector.getAllAndOverride(Tags, targets));
    console.log("merge:", this.reflector.getAllAndMerge(Tags, targets));
    return true;
  }
}

@Controller()
@Tags(["catalog"])
@UseGuards(ShowGuard)
class AppController {
  @Get("a")
  a() {
    return "a";
  }

  @Get("b")
  @Tags(["beta"])
  b() {
    return "b";
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```text
GET /a
▶ get handler: undefined
▶ getAll: [ undefined, [ 'catalog' ] ]
▶ override: [ 'catalog' ]
▶ merge: [ 'catalog' ]
→ 200 a
GET /b
▶ get handler: [ 'beta' ]
▶ getAll: [ [ 'beta' ], [ 'catalog' ] ]
▶ override: [ 'beta' ]
▶ merge: [ 'beta', 'catalog' ]
→ 200 b
```

Метадані можна читати і **поза запитом**: під час запуску, наприклад, щоб знайти всі обробники з `@Cron()` чи `@OnEvent()`. Для цього `DiscoveryService` з `@nestjs/core` перелічує провайдери й контролери, а `Reflector` читає метадані їхніх методів — так працюють `@nestjs/schedule` і `@nestjs/event-emitter` ([events-scheduling-and-queues.md](events-scheduling-and-queues.md)).

---

## Кілька способів зрозуміти

Ключовий приклад — `@CurrentUser()` і `@Auth()` з розділів 3 і 4.

**1. Як наклейки на коробках.** Декоратори нічого не виконують під час запиту — вони наклеюють на класи й методи наклейки з написами (`path: "users"`, `roles: ["admin"]`). Nest під час запуску читає наклейки й будує маршрути, а guards під час запиту читають наклейки потрібного обробника. `Reflector` — це той, хто читає наклейки.

**2. Як дві фази.** Фаза оголошення: декоратори виконуються один раз і записують метадані. Фаза запиту: guards, interceptors і фабрики `createParamDecorator` виконуються на кожен запит і **читають** записане. Плутанина фаз — головне джерело помилок («чому мій `console.log` у декораторі спрацював один раз?»).

**3. Як словник предметної області.** `@CurrentUser()`, `@Auth("admin")`, `@PublicEndpoint()` — це мова застосунку. Обробник читається як опис наміру, а механіка (який guard, який ключ метаданих, як дістати користувача) захована в одному місці.

**4. Як адаптер транспорту.** `ExecutionContext` — єдиний інтерфейс до «аргументів виклику» для HTTP, WebSocket, RPC і GraphQL. Компонент, що працює через `getType()` і `switchTo*()`, не прив'язаний до Express, і той самий guard захищає і REST-ендпоінт, і подію WebSocket.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| `@Req() req` і `req.user` у кожному обробнику | дублювання, обробник залежить від Express | `@CurrentUser()` |
| очікування, що `ValidationPipe` перевірить власний декоратор | значення проходить без перевірки | `validateCustomDecorators: true` |
| обгортаючий декоратор методу над `@Get` | маршрут зникає (404) | ставити нижче або копіювати метадані; краще interceptor |
| `@SetMetadata("roles", ...)` прямо в обробниках | рядкові ключі розкидані по коду, легко помилитися | власний декоратор або `Reflector.createDecorator` |
| інтерфейс як тип параметра конструктора | у `design:paramtypes` — `Object`, DI не працює | клас або `@Inject(TOKEN)` |
| `ctx.switchToHttp()` у компоненті, що працює і для WebSocket | у WS `getRequest()` повертає клієнта, логіка ламається | перевірка `ctx.getType()` |
| побічна дія в тілі декоратора (а не у фабриці `createParamDecorator`) | виконується один раз при оголошенні класу | логіка запиту — у guard, interceptor чи фабриці декоратора параметра |
| `applyDecorators` з декоратором класу над методом | помилка виконання або тиха відсутність ефекту | композиції для методів і для класів окремо |

## Шпаргалка

```ts
export const CurrentUser = createParamDecorator((field: keyof User | undefined, ctx: ExecutionContext) => {
  const user = ctx.switchToHttp().getRequest().user;
  return field ? user?.[field] : user;
});

@Get() me(@CurrentUser() user: User, @CurrentUser("email", new ValidationPipe({ validateCustomDecorators: true })) email: string) {}

export const Roles = Reflector.createDecorator<string[]>();
export const Public = Reflector.createDecorator<boolean>({ transform: () => true });
export const LegacyRoles = (...roles: string[]) => SetMetadata("roles", roles);

export const Auth = (...roles: string[]) => applyDecorators(Roles(roles), UseGuards(AuthGuard, RolesGuard));
export const ApiController = (prefix: string) => applyDecorators(Controller(`api/${prefix}`), UseInterceptors(EnvelopeInterceptor));

ctx.getType(); ctx.getClass(); ctx.getHandler(); ctx.getArgs();
ctx.switchToHttp().getRequest(); ctx.switchToWs().getClient(); ctx.switchToRpc().getData();

reflector.get(Roles, ctx.getHandler());
reflector.getAllAndOverride(Roles, [ctx.getHandler(), ctx.getClass()]);
reflector.getAllAndMerge(Roles, [ctx.getHandler(), ctx.getClass()]);
```

## Задачі для закріплення

### Рівень 1. Декоратори TypeScript

**1.** Що надрукує програма?

```ts
function mark(name: string): MethodDecorator & ClassDecorator {
  console.log("factory", name);
  return () => {
    console.log("apply", name);
  };
}

@mark("C")
class Service {
  @mark("A")
  @mark("B")
  first() {}

  @mark("D")
  second() {}
}

console.log("done");
```

**2.** Що надрукує програма? Скільки разів спрацює декоратор?

```ts
let applied = 0;

function Count(): MethodDecorator {
  return () => {
    applied++;
  };
}

class Worker {
  @Count()
  run() {
    return "ran";
  }
}

const a = new Worker();
const b = new Worker();
a.run();
b.run();
a.run();
console.log("applied:", applied);
```

**3.** Що надрукує програма? Які типи потрапляють у `design:paramtypes`?

```ts
import { Injectable } from "@nestjs/common";

interface Mailer {
  send(to: string): void;
}

type Id = string | number;

class Logger {}

@Injectable()
class Service {
  constructor(
    logger: Logger,
    mailer: Mailer,
    id: Id,
    createdAt: Date,
    tags: string[],
    name: string,
    retries?: number,
  ) {}
}

console.log(Reflect.getMetadata("design:paramtypes", Service).map((t: Function) => t.name));
```

**4.** Що надрукує програма? Метадані, які Nest записує на контролер.

```ts
import { Body, Controller, Get, HttpCode, Param, Post, UseGuards } from "@nestjs/common";

class AnyGuard {
  canActivate() {
    return true;
  }
}

@Controller("cats")
@UseGuards(AnyGuard)
class CatsController {
  @Post()
  @HttpCode(202)
  create(@Body() body: object) {}

  @Get(":id")
  findOne(@Param("id") id: string) {}
}

console.log("class keys:", Reflect.getMetadataKeys(CatsController).filter((k: string) => !k.startsWith("design:")));
console.log("create keys:", Reflect.getMetadataKeys(CatsController.prototype.create).filter((k: string) => !k.startsWith("design:")));
console.log("http code:", Reflect.getMetadata("__httpCode__", CatsController.prototype.create));
const args = Reflect.getMetadata("__routeArguments__", CatsController, "findOne");
console.log("findOne args:", JSON.stringify(args));
```

**5.** Що станеться при компіляції? Декоратор параметра на властивості класу.

```ts
import { Body } from "@nestjs/common";

class CreateCatDto {
  @Body()
  name: string;
}
```

**6.** Що надрукує програма? `design:returntype` асинхронного методу.

```ts
import { Controller, Get } from "@nestjs/common";

@Controller()
class AppController {
  @Get("a")
  async a(): Promise<string> {
    return "a";
  }

  @Get("b")
  b(): string {
    return "b";
  }

  @Get("c")
  c() {
    return 1;
  }
}

for (const key of ["a", "b", "c"] as const) {
  console.log(key, Reflect.getMetadata("design:returntype", AppController.prototype, key)?.name);
}
```

**7.** Що поверне сервер? Контролер-нащадок перевизначає метод без декораторів.

```ts
import { Controller, Get, Module } from "@nestjs/common";

class BaseController {
  @Get("info")
  info() {
    return "base info";
  }

  @Get("version")
  version() {
    return "1.0";
  }
}

@Controller("v2")
class V2Controller extends BaseController {
  override info() {
    return "v2 info";
  }
}

@Module({ controllers: [V2Controller] })
class AppModule {}
```

```http
GET /v2/info
GET /v2/version
```

**8.** Що надрукує програма? Декоратор класу повертає новий клас.

```ts
function WithCreatedAt<T extends new (...args: any[]) => object>(Base: T) {
  return class extends Base {
    readonly createdAt = "2026-12-05";
  };
}

@WithCreatedAt
class Report {
  constructor(readonly title: string) {}
}

const report = new Report("Q4");
console.log(report.title, (report as Report & { createdAt: string }).createdAt);
console.log(Report.name, Object.getPrototypeOf(Report).name);
```

**9.** Що станеться при компіляції? Декоратор параметра з типізованим `data`.

```ts
import { Controller, createParamDecorator, ExecutionContext, Get } from "@nestjs/common";

type User = { id: number; email: string };

const CurrentUser = createParamDecorator((field: keyof User | undefined, ctx: ExecutionContext) => {
  const user: User = ctx.switchToHttp().getRequest().user;
  return field ? user[field] : user;
});

@Controller()
class AppController {
  @Get()
  get(@CurrentUser("password") password: string) {
    return password;
  }
}
```

**10.** Чому DTO в Nest мають бути класами, а не інтерфейсами чи типами? Що конкретно зламається з інтерфейсом?

### Рівень 2. Декоратори параметрів

**11.** Що поверне сервер? Декоратор з `data` і без.

```ts
import { Controller, createParamDecorator, ExecutionContext, Get, Module } from "@nestjs/common";

const Header = createParamDecorator((name: string | undefined, ctx: ExecutionContext) => {
  const headers = ctx.switchToHttp().getRequest().headers;
  return name ? headers[name.toLowerCase()] ?? null : Object.keys(headers).length;
});

@Controller()
class AppController {
  @Get()
  get(@Header("X-Tenant") tenant: string | null, @Header() count: number) {
    return { tenant, count };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /
x-tenant: acme
```

**12.** Що поверне сервер? Асинхронна фабрика декоратора.

```ts
import { Controller, createParamDecorator, ExecutionContext, Get, Module } from "@nestjs/common";

const Settings = createParamDecorator(async (data: unknown, ctx: ExecutionContext) => {
  await new Promise((resolve) => setTimeout(resolve, 5));
  return { theme: ctx.switchToHttp().getRequest().query.theme ?? "light" };
});

@Controller()
class AppController {
  @Get()
  get(@Settings() settings: { theme: string }) {
    return { type: settings instanceof Promise ? "promise" : "value", settings };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /?theme=dark
```

**13.** Що поверне сервер? Фабрика декоратора кидає виняток.

```ts
import { Controller, createParamDecorator, ExecutionContext, Get, Module, UnauthorizedException } from "@nestjs/common";

const RequiredUser = createParamDecorator((data: unknown, ctx: ExecutionContext) => {
  const user = ctx.switchToHttp().getRequest().user;
  if (!user) {
    throw new UnauthorizedException("Login required");
  }
  return user;
});

@Controller()
class AppController {
  @Get()
  get(@RequiredUser() user: unknown) {
    console.log("handler");
    return user;
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /
```

**14.** Що надрукує програма? Що бачить pipe для власного декоратора.

```ts
import { ArgumentMetadata, Controller, createParamDecorator, ExecutionContext, Get, Injectable, Module, PipeTransform, UsePipes } from "@nestjs/common";

class Locale {
  constructor(readonly code: string) {}
}

const RequestLocale = createParamDecorator((fallback: string, ctx: ExecutionContext) => ctx.switchToHttp().getRequest().headers["accept-language"] ?? fallback);

@Injectable()
class SpyPipe implements PipeTransform {
  transform(value: unknown, meta: ArgumentMetadata) {
    console.log(meta.type, JSON.stringify(meta.data), meta.metatype?.name, JSON.stringify(value));
    return value;
  }
}

@Controller()
@UsePipes(SpyPipe)
class AppController {
  @Get()
  get(@RequestLocale("en") locale: Locale) {
    return "ok";
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /
```

**15.** Що поверне сервер? Глобальний `ValidationPipe` і власний декоратор.

```ts
import { Controller, createParamDecorator, ExecutionContext, Get, Module, ValidationPipe } from "@nestjs/common";
import { APP_PIPE } from "@nestjs/core";
import { IsEmail } from "class-validator";

class Contact {
  @IsEmail()
  email: string;
}

const ContactFromQuery = createParamDecorator((data: unknown, ctx: ExecutionContext) => ({ email: ctx.switchToHttp().getRequest().query.email }));

@Controller()
class AppController {
  @Get()
  get(@ContactFromQuery() contact: Contact) {
    return contact;
  }
}

@Module({ controllers: [AppController], providers: [{ provide: APP_PIPE, useValue: new ValidationPipe() }] })
class AppModule {}
```

```http
GET /?email=not-an-email
```

**16.** Що надрукує програма? Скільки разів виконується фабрика декоратора.

```ts
import { Controller, createParamDecorator, ExecutionContext, Get, Module } from "@nestjs/common";

let calls = 0;

const Counted = createParamDecorator((data: string, ctx: ExecutionContext) => {
  calls++;
  return `${data}#${calls}`;
});

@Controller()
class AppController {
  @Get()
  get(@Counted("a") a: string, @Counted("b") b: string) {
    return { a, b };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /
GET /
```

**17.** Що поверне сервер? Декоратор параметра читає метадані обробника.

```ts
import { Controller, createParamDecorator, ExecutionContext, Get, Module, SetMetadata } from "@nestjs/common";

const DefaultSort = (field: string) => SetMetadata("defaultSort", field);

const Sort = createParamDecorator((data: unknown, ctx: ExecutionContext) => {
  const fromQuery = ctx.switchToHttp().getRequest().query.sort;
  return fromQuery ?? Reflect.getMetadata("defaultSort", ctx.getHandler()) ?? "id";
});

@Controller()
class AppController {
  @Get("users")
  @DefaultSort("name")
  users(@Sort() sort: string) {
    return { sort };
  }

  @Get("orders")
  orders(@Sort() sort: string) {
    return { sort };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /users
GET /users?sort=age
GET /orders
```

**18.** Що поверне сервер? Декоратор повертає `undefined`, а на параметрі є `DefaultValuePipe`.

```ts
import { Controller, createParamDecorator, DefaultValuePipe, ExecutionContext, Get, Module, ParseIntPipe } from "@nestjs/common";

const PageSize = createParamDecorator((data: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest().headers["x-page-size"]);

@Controller()
class AppController {
  @Get()
  get(@PageSize(new DefaultValuePipe(25), ParseIntPipe) size: number) {
    return { size, type: typeof size };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /
GET /
x-page-size: 50
```

**19.** Коли варто написати власний декоратор параметра, а коли — pipe? Наведіть приклади для обох.

### Рівень 3. Композиція і обгортки

**20.** Що поверне сервер? Той самий ключ метаданих задано двічі.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, Req, SetMetadata, UseGuards } from "@nestjs/common";
import { Reflector } from "@nestjs/core";

@Injectable()
class ShowGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(context: ExecutionContext) {
    context.switchToHttp().getRequest().roles = this.reflector.get("roles", context.getHandler());
    return true;
  }
}

@Controller()
@UseGuards(ShowGuard)
class AppController {
  @Get()
  @SetMetadata("roles", ["top"])
  @SetMetadata("roles", ["bottom"])
  get(@Req() req: { roles: string[] }) {
    return req.roles;
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /
```

**21.** Що поверне сервер? Обгортаючий декоратор між `@Get` і `@UseGuards`.

```ts
import { CanActivate, Controller, Get, Injectable, Module, UseGuards } from "@nestjs/common";

@Injectable()
class DenyGuard implements CanActivate {
  canActivate() {
    return false;
  }
}

function Trace(): MethodDecorator {
  return (target, key, descriptor: PropertyDescriptor) => {
    const original = descriptor.value;
    descriptor.value = function (this: unknown, ...args: unknown[]) {
      console.log("trace", String(key));
      return original.apply(this, args);
    };
  };
}

@Controller()
class AppController {
  @Get("secret")
  @Trace()
  @UseGuards(DenyGuard)
  secret() {
    return "top secret";
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /secret
```

**22.** Що поверне сервер? `applyDecorators` зі збиранням метаданих і guard.

```ts
import { applyDecorators, CanActivate, Controller, ExecutionContext, Get, Injectable, Module, UseGuards } from "@nestjs/common";
import { Reflector } from "@nestjs/core";

const Feature = Reflector.createDecorator<string>();

@Injectable()
class FeatureGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(context: ExecutionContext) {
    const feature = this.reflector.getAllAndOverride(Feature, [context.getHandler(), context.getClass()]);
    const enabled = String(context.switchToHttp().getRequest().headers["x-features"] ?? "").split(",");
    return !feature || enabled.includes(feature);
  }
}

const RequiresFeature = (name: string) => applyDecorators(Feature(name), UseGuards(FeatureGuard));

@Controller("reports")
@RequiresFeature("reports")
class ReportsController {
  @Get()
  list() {
    return ["r1"];
  }

  @Get("ai")
  @RequiresFeature("ai-summary")
  ai() {
    return "summary";
  }
}

@Module({ controllers: [ReportsController] })
class AppModule {}
```

```http
GET /reports
x-features: reports
GET /reports/ai
x-features: reports
GET /reports/ai
x-features: reports,ai-summary
```

**23.** Що поверне сервер? Декоратор класу, зібраний через `applyDecorators`, і наслідування.

```ts
import { applyDecorators, Controller, Get, Header, Module } from "@nestjs/common";

const Versioned = (version: string) => applyDecorators(Header("x-api-version", version));

class BaseController {
  @Get("ping")
  @Versioned("1")
  ping() {
    return "pong";
  }
}

@Controller("v1")
class V1Controller extends BaseController {}

@Controller("v2")
class V2Controller extends BaseController {
  @Get("ping")
  @Versioned("2")
  override ping() {
    return "pong 2";
  }
}

@Module({ controllers: [V1Controller, V2Controller] })
class AppModule {}
```

```http
GET /v1/ping #h=x-api-version
GET /v2/ping #h=x-api-version
```

**24.** Що надрукує програма? Обгортаючий декоратор копіює метадані.

```ts
import { CanActivate, Controller, Get, Injectable, Module, UseGuards } from "@nestjs/common";

@Injectable()
class LogGuard implements CanActivate {
  canActivate() {
    console.log("guard");
    return true;
  }
}

function Trace(): MethodDecorator {
  return (target, key, descriptor: PropertyDescriptor) => {
    const original = descriptor.value;
    const wrapped = function (this: unknown, ...args: unknown[]) {
      console.log("trace", String(key));
      return original.apply(this, args);
    };
    for (const metaKey of Reflect.getMetadataKeys(original)) {
      Reflect.defineMetadata(metaKey, Reflect.getMetadata(metaKey, original), wrapped);
    }
    Object.defineProperty(wrapped, "name", { value: original.name });
    descriptor.value = wrapped;
  };
}

@Controller()
class AppController {
  @Trace()
  @Get("data")
  @UseGuards(LogGuard)
  data() {
    return "data";
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /data
```

**25.** Що поверне сервер? `applyDecorators` з `@Header` і `@HttpCode`.

```ts
import { applyDecorators, Controller, Header, HttpCode, Module, Post } from "@nestjs/common";

const Accepted = (location: string) => applyDecorators(HttpCode(202), Header("location", location));

@Controller("exports")
class ExportsController {
  @Post()
  @Accepted("/exports/42")
  create() {
    return { id: 42, status: "queued" };
  }
}

@Module({ controllers: [ExportsController] })
class AppModule {}
```

```http
POST /exports #h=location
```

**26.** Що поверне сервер? `SetMetadata` на класі і методі, а guard читає `getAll`.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, SetMetadata, UseGuards } from "@nestjs/common";
import { Reflector } from "@nestjs/core";

const Owner = (team: string) => SetMetadata("owner", team);

@Injectable()
class OwnerHeaderGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(context: ExecutionContext) {
    const owners = this.reflector.getAll<string[]>("owner", [context.getHandler(), context.getClass()]);
    context.switchToHttp().getResponse().setHeader("x-owners", owners.map((o) => o ?? "-").join(","));
    return true;
  }
}

@Controller()
@Owner("platform")
@UseGuards(OwnerHeaderGuard)
class AppController {
  @Get("a")
  a() {
    return "a";
  }

  @Get("b")
  @Owner("billing")
  b() {
    return "b";
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /a #h=x-owners
GET /b #h=x-owners
```

**27.** Чому для наскрізної логіки (логування, кеш, повтори) довкола обробників у Nest зазвичай пишуть interceptor, а не власний декоратор методу, що обгортає функцію?

### Рівень 4. Контекст виконання і Reflector

**28.** Що поверне сервер? `getArgs` і `getArgByIndex` в HTTP.

```ts
import { Controller, createParamDecorator, ExecutionContext, Get, Module } from "@nestjs/common";

const Args = createParamDecorator((data: unknown, ctx: ExecutionContext) => {
  const [req, res, next] = ctx.getArgs();
  return {
    count: ctx.getArgs().length,
    req: req.constructor.name,
    res: res.constructor.name,
    next: typeof next,
    resByIndex: ctx.getArgByIndex(1) === ctx.switchToHttp().getResponse(),
  };
});

@Controller()
class AppController {
  @Get()
  get(@Args() args: unknown) {
    return args;
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /
```

**29.** Що поверне сервер? HTTP-запит, а компонент викликає `switchToWs()`.

```ts
import { Controller, createParamDecorator, ExecutionContext, Get, Module } from "@nestjs/common";

const WsClient = createParamDecorator((data: unknown, ctx: ExecutionContext) => {
  const client = ctx.switchToWs().getClient();
  const payload = ctx.switchToWs().getData();
  return { type: ctx.getType(), client: client.constructor.name, payload: payload?.constructor.name };
});

@Controller()
class AppController {
  @Get()
  get(@WsClient() info: unknown) {
    return info;
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /
```

**30.** Що надрукує програма? `getAllAndMerge` для скалярних значень і `undefined`.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, UseGuards } from "@nestjs/common";
import { Reflector } from "@nestjs/core";

const Weight = Reflector.createDecorator<number>();

@Injectable()
class ShowGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(context: ExecutionContext) {
    const targets = [context.getHandler(), context.getClass()];
    console.log(context.getHandler().name, this.reflector.getAllAndMerge(Weight, targets), this.reflector.getAllAndOverride(Weight, targets));
    return true;
  }
}

@Controller()
@UseGuards(ShowGuard)
class AppController {
  @Get("a")
  a() {
    return "a";
  }

  @Get("b")
  @Weight(0)
  b() {
    return "b";
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /a
GET /b
```

**31.** Що надрукує програма? `DiscoveryService` шукає методи з метаданими під час запуску.

```ts
import { Controller, Get, Injectable, Module, OnApplicationBootstrap } from "@nestjs/common";
import { DiscoveryModule, DiscoveryService, MetadataScanner, Reflector } from "@nestjs/core";

const Audited = Reflector.createDecorator<string>();

@Controller("users")
class UsersController {
  @Get()
  list() {
    return [];
  }

  @Get("export")
  @Audited("users.export")
  export() {
    return "csv";
  }
}

@Controller("billing")
class BillingController {
  @Get("refund")
  @Audited("billing.refund")
  refund() {
    return "ok";
  }
}

@Injectable()
class AuditRegistry implements OnApplicationBootstrap {
  constructor(
    private readonly discovery: DiscoveryService,
    private readonly scanner: MetadataScanner,
    private readonly reflector: Reflector,
  ) {}

  onApplicationBootstrap() {
    for (const wrapper of this.discovery.getControllers()) {
      const proto = Object.getPrototypeOf(wrapper.instance);
      for (const method of this.scanner.getAllMethodNames(proto)) {
        const action = this.reflector.get(Audited, proto[method]);
        if (action) {
          console.log(`${wrapper.name}.${method} → ${action}`);
        }
      }
    }
  }
}

@Module({ imports: [DiscoveryModule], controllers: [UsersController, BillingController], providers: [AuditRegistry] })
class AppModule {}
```

```http
GET /users
```

**32.** Що поверне сервер? `Reflector.createDecorator` без `key` і читання за рядком.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, UseGuards } from "@nestjs/common";
import { Reflector } from "@nestjs/core";

const Roles = Reflector.createDecorator<string[]>();

@Injectable()
class ShowGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(context: ExecutionContext) {
    const res = context.switchToHttp().getResponse();
    res.setHeader("x-by-decorator", String(this.reflector.get(Roles, context.getHandler())));
    res.setHeader("x-by-string", String(this.reflector.get("Roles", context.getHandler())));
    return true;
  }
}

@Controller()
@UseGuards(ShowGuard)
class AppController {
  @Get()
  @Roles(["admin"])
  get() {
    return "ok";
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET / #h=x-by-decorator,x-by-string
```

**33.** Що поверне сервер? Декоратор параметра для різних типів контексту.

```ts
import { Controller, createParamDecorator, ExecutionContext, Get, Module } from "@nestjs/common";

const Actor = createParamDecorator((data: unknown, ctx: ExecutionContext) => {
  switch (ctx.getType()) {
    case "http":
      return ctx.switchToHttp().getRequest().headers["x-actor"] ?? "anonymous";
    case "ws":
      return ctx.switchToWs().getClient().data?.actor ?? "anonymous";
    case "rpc":
      return ctx.switchToRpc().getData()?.actor ?? "system";
    default:
      return "unknown";
  }
});

@Controller()
class AppController {
  @Get()
  get(@Actor() actor: string) {
    return { actor };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /
GET /
x-actor: ann
```

**34.** Чим `ArgumentsHost` відрізняється від `ExecutionContext` і чому фільтри отримують саме `ArgumentsHost`?

### Рівень 5. Практика

**35.** Напишіть декоратор `@ClientIp()`, який повертає перший IP із заголовка `x-forwarded-for` (обрізавши пробіли), а якщо заголовка немає — рядок `"unknown"`. Маршрут `GET /ip` повертає `{ ip }`.

**36.** Напишіть декоратор `@Pagination({ maxLimit })`, що повертає `{ skip, take }` з query `page` (за замовчуванням 1) і `limit` (за замовчуванням 10, не більше `maxLimit`, за замовчуванням 50). Невалідні значення (не цілі або менші за 1) дають 400 `"Invalid pagination"`. Маршрути: `GET /items` з `@Pagination()` і `GET /logs` з `@Pagination({ maxLimit: 200 })`.

**37.** Напишіть композицію `@AdminEndpoint()`, яка одночасно: записує метадані `Roles(["admin"])` (через `Reflector.createDecorator`), підключає `RolesGuard` (роль з заголовка `x-role`) і додає заголовок відповіді `cache-control: no-store`. Маршрут `GET /admin/stats` → `{ users: 3 }`.

**38.** Напишіть обгортаючий декоратор `@LogCall()`, який друкує `call <method>(<args JSON>)` перед викликом і **не ламає** метадані Nest незалежно від того, де стоїть (скопіюйте метадані й ім'я функції). Перевірте на `@LogCall()` над `@Get("sum")`, де обробник `sum(@Query("a") a, @Query("b") b)` повертає `Number(a) + Number(b)`.

**39.** Напишіть декоратор `@TenantId({ required })`: повертає значення заголовка `x-tenant-id`; якщо `required: true` і заголовка немає — 400 `"x-tenant-id header is required"`; якщо `required: false` — `null`. Маршрути: `GET /projects` (обов'язковий) → `{ tenant }`, `GET /public` (необов'язковий) → `{ tenant }`.

**40.** Напишіть декоратор методу `@Deprecated(sunset)` (через `Reflector.createDecorator<string>()`) і сервіс `DeprecationsService`, який під час запуску через `DiscoveryService` і `MetadataScanner` збирає всі позначені обробники контролерів у список `{ handler: "Controller.method", sunset }`. Маршрут `GET /deprecations` повертає цей список. Позначте `UsersController.legacyList` (`"2027-01-01"`) і `OrdersController.oldExport` (`"2027-03-01"`).

**41.** Ви бачите в кодовій базі десятки обробників з однаковою «шапкою»: `@UseGuards(AuthGuard, RolesGuard)`, `@SetMetadata("roles", [...])`, `@ApiBearerAuth()`, `@ApiForbiddenResponse()`, і в кожному — `@Req() req` з `req.user`. Як би ви це відрефакторили?

**42.** Як протестувати власний декоратор параметра, створений через `createParamDecorator`?

### Рівень 6. Поглиблення

**43.** Що поверне сервер? `@Req()` разом із власним декоратором, що змінює запит.

```ts
import { Controller, createParamDecorator, ExecutionContext, Get, Module, Req } from "@nestjs/common";

const Stamp = createParamDecorator((data: unknown, ctx: ExecutionContext) => {
  const req = ctx.switchToHttp().getRequest();
  req.stamped = true;
  return "stamp";
});

@Controller()
class AppController {
  @Get()
  get(@Req() req: { stamped?: boolean }, @Stamp() stamp: string) {
    return { stamp, stamped: req.stamped ?? false };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /
```

**44.** Що поверне сервер? Метод з двома декораторами маршруту.

```ts
import { Controller, Get, Module } from "@nestjs/common";

@Controller()
class AppController {
  @Get("old")
  @Get("new")
  get() {
    return "same";
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /new
GET /old
```

**45.** Що поверне сервер? Масив шляхів у `@Get`.

```ts
import { Controller, Get, Module, Req } from "@nestjs/common";
import type { Request } from "express";

@Controller()
class AppController {
  @Get(["old", "new"])
  get(@Req() req: Request) {
    return { path: req.path };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /old
GET /new
```

**46.** Що надрукує програма? Guard на класі бачить, який метод виконується.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, Post, UseGuards } from "@nestjs/common";

@Injectable()
class WhoGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    console.log(`${context.getClass().name}.${context.getHandler().name}`, context.getType());
    return true;
  }
}

@Controller("cats")
@UseGuards(WhoGuard)
class CatsController {
  @Get()
  findAll() {
    return [];
  }

  @Post()
  create() {
    return "created";
  }
}

@Module({ controllers: [CatsController] })
class AppModule {}
```

```http
GET /cats
POST /cats
```

**47.** Що поверне сервер? `getAllAndOverride` з порядком `[клас, метод]`.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, UseGuards } from "@nestjs/common";
import { Reflector } from "@nestjs/core";

const Timeout = Reflector.createDecorator<number>();

@Injectable()
class ShowGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(context: ExecutionContext) {
    const res = context.switchToHttp().getResponse();
    res.setHeader("x-method-first", String(this.reflector.getAllAndOverride(Timeout, [context.getHandler(), context.getClass()])));
    res.setHeader("x-class-first", String(this.reflector.getAllAndOverride(Timeout, [context.getClass(), context.getHandler()])));
    return true;
  }
}

@Controller()
@Timeout(5000)
@UseGuards(ShowGuard)
class AppController {
  @Get()
  @Timeout(30000)
  get() {
    return "ok";
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET / #h=x-method-first,x-class-first
```

**48.** Що поверне сервер? Наслідування метаданих класу.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, SetMetadata, UseGuards } from "@nestjs/common";
import { Reflector } from "@nestjs/core";

@Injectable()
class AreaGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(context: ExecutionContext) {
    context.switchToHttp().getResponse().setHeader("x-area", String(this.reflector.get("area", context.getClass())));
    return true;
  }
}

@SetMetadata("area", "admin")
@UseGuards(AreaGuard)
class AdminBase {}

@Controller("users")
class UsersController extends AdminBase {
  @Get()
  list() {
    return [];
  }
}

@Module({ controllers: [UsersController] })
class AppModule {}
```

```http
GET /users #h=x-area
```

**49.** Що поверне сервер? Декоратор параметра в маршруті з `@Res({ passthrough: true })`.

```ts
import { Controller, createParamDecorator, ExecutionContext, Get, Module, Res } from "@nestjs/common";
import type { Response } from "express";

const RequestId = createParamDecorator((data: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest().headers["x-request-id"] ?? "generated-1");

@Controller()
class AppController {
  @Get()
  get(@RequestId() id: string, @Res({ passthrough: true }) res: Response) {
    res.setHeader("x-request-id", id);
    return { id };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET / #h=x-request-id
GET / #h=x-request-id
x-request-id: abc
```

**50.** Чому `Reflector.createDecorator` краще за `SetMetadata` з рядковим ключем у великому проєкті?

### Відповіді

1. Результат:

   ```text
   ▶ factory A
   ▶ factory B
   ▶ apply B
   ▶ apply A
   ▶ factory D
   ▶ apply D
   ▶ factory C
   ▶ apply C
   ▶ done
   ```

2. `▶ applied: 1`. Декоратор — частина оголошення класу: він виконується один раз, коли JavaScript обчислює `class Worker`, а не при створенні екземплярів чи викликах методу.

3. Результат:

   ```text
   ▶ [
   ▶   'Logger', 'Object',
   ▶   'Object', 'Date',
   ▶   'Array',  'String',
   ▶   'Number'
   ▶ ]
   ```
   Під час виконання інтерфейсів і об'єднань типів не існує, тож компілятор записує `Object`. Тому Nest не може впровадити залежність за інтерфейсом без `@Inject(TOKEN)`, а `ValidationPipe` не перевірить параметр, тип якого — інтерфейс чи `type`.

4. Результат:

   ```text
   ▶ class keys: [
   ▶   '__guards__',
   ▶   '__controller__',
   ▶   'path',
   ▶   'host',
   ▶   'scope:options',
   ▶   '__version__'
   ▶ ]
   ▶ create keys: [ '__httpCode__', 'path', 'method' ]
   ▶ http code: 202
   ▶ findOne args: {"5:0":{"index":0,"data":"id","pipes":[]}}
   ```
   Внутрішні ключі на кшталт `__guards__` чи `__routeArguments__` — деталь реалізації, і читати їх у своєму коді не варто. Але знати, що всі декоратори Nest — це лише записи метаданих, корисно для розуміння: `@UseGuards` нічого не «вмикає», його читає роутер під час запуску.

5. `✗ рядок 4, TS1240: Unable to resolve signature of property decorator when called as an expression.`

6. Результат:

   ```text
   ▶ a Promise
   ▶ b String
   ▶ c undefined
   ```
   Тип повернення записується, лише якщо його вказано явно: для `c()` з виведеним типом метаданих немає. `Promise<string>` під час виконання — просто `Promise`.

7. Результат:

   ```text
   GET /v2/info
   → 404 {"message":"Cannot GET /v2/info","error":"Not Found","statusCode":404}
   GET /v2/version
   → 200 1.0
   ```
   Метадані маршруту лежать на функції, а не на назві методу. `override info()` — нова функція без `path` і `method`, тож Nest не вважає її обробником, і маршрут зникає. `version()` не перевизначено: Nest бачить успадковану функцію з її метаданими. Перевизначаючи метод базового контролера, повторюйте декоратори маршруту.

8. Результат:

   ```text
   ▶ Q4 2026-12-05
   ▶  Report
   ```
   Декоратор класу може повернути заміну класу — і саме вона опиниться під ім'ям `Report`. Заміна тут — анонімний клас, тому `Report.name` порожній, а `Report` видно лише як ім'я батька. Nest-декоратори (`@Injectable`, `@Controller`) так не роблять: вони лише записують метадані, тому клас лишається тим самим і DI-токен не змінюється.

9. `✗ рядок 13, TS2345: Argument of type '"password"' is not assignable to parameter of type 'keyof User | ParameterDecoratorOptions | PipeTransform<any, any> | Type<PipeTransform<any, any>> | undefined'.`. Тип першого параметра фабрики стає типом аргументу декоратора, тож опечатки в назвах полів ловить компілятор.

10. Інтерфейси й `type` існують лише під час компіляції і зникають з JavaScript. З `emitDecoratorMetadata` компілятор записує в `design:paramtypes` посилання на реальні конструктори; для інтерфейсу там буде `Object`. `ValidationPipe` отримує цей `Object` як `metatype`, не знаходить декораторів `class-validator` і пропускає дані без перевірки; `transform: true` не створить екземпляр, `whitelist` не прибере зайві поля; `@nestjs/swagger` не побудує схему. Клас — це і тип для компілятора, і значення під час виконання, до якого прив'язані метадані валідації, трансформації й документації.

11. Результат:

   ```text
   GET /
   x-tenant: acme
   → 200 {"tenant":"acme","count":3}
   ```

12. Результат:

   ```text
   GET /?theme=dark
   → 200 {"type":"value","settings":{"theme":"dark"}}
   ```

13. Результат:

   ```text
   GET /
   → 401 {"message":"Login required","error":"Unauthorized","statusCode":401}
   ```
   Фабрика виконується на етапі параметрів (перед pipes), тож її виняток зупиняє запит до обробника і проходить звичайний шар винятків. Але перевірку доступу краще робити в guard: декоратор спрацює лише там, де його не забули поставити.

14. Результат:

   ```text
   GET /
   ▶ custom "en" Locale "en"
   → 200 ok
   ```
   Для власних декораторів `meta.type` — `"custom"`, `meta.data` — аргумент декоратора, а `metatype` — тип параметра з `design:paramtypes`. Зверніть увагу: тип `Locale` у сигнатурі нічого не перетворює — значення лишилося рядком; щоб отримати екземпляр, потрібен pipe.

15. Результат:

   ```text
   GET /?email=not-an-email
   → 200 {"email":"not-an-email"}
   ```
   `ValidationPipe` за замовчуванням пропускає параметри типу `"custom"`, тож невалідна адреса дійшла до обробника. Потрібно `new ValidationPipe({ validateCustomDecorators: true })` — глобально або прямо в декораторі: `@ContactFromQuery(new ValidationPipe({ validateCustomDecorators: true }))`.

16. Результат:

   ```text
   GET /
   → 200 {"a":"a#2","b":"b#1"}
   GET /
   → 200 {"a":"a#4","b":"b#3"}
   ```
   Nest обчислює параметри обробника, починаючи з останнього, тож фабрика для `b` викликається першою. Фабрики виконуються на кожен запит заново, тому лічильник росте. Не покладайтеся на порядок виклику фабрик і не робіть у них побічних ефектів.

17. Результат:

   ```text
   GET /users
   → 200 {"sort":"name"}
   GET /users?sort=age
   → 200 {"sort":"age"}
   GET /orders
   → 200 {"sort":"id"}
   ```
   `Reflector` у фабрику не впровадити (це не клас-провайдер), але метадані можна прочитати напряму через `Reflect.getMetadata` з `ctx.getHandler()` — `Reflector.get` робить те саме.

18. Результат:

   ```text
   GET /
   → 200 {"size":25,"type":"number"}
   GET /
   x-page-size: 50
   → 200 {"size":50,"type":"number"}
   ```

19. Декоратор параметра відповідає на питання «**звідки** взяти значення»: з `req.user`, з кількох заголовків, з поєднання query і метаданих обробника, з `AsyncLocalStorage`. Приклади: `@CurrentUser()`, `@ClientIp()` (з `x-forwarded-for` або `req.ip`), `@Tenant()`, `@Pagination()` (зібрати `page` і `limit` в об'єкт). Pipe відповідає на питання «**що** з цим значенням зробити»: перевірити, перетворити, завантажити сутність за id: `ParseIntPipe`, `ValidationPipe`, `UserByIdPipe`, `TrimPipe`. Вони добре поєднуються: декоратор дістає сирі дані, pipes їх валідують і перетворюють (`@Pagination(new ValidationPipe({ validateCustomDecorators: true }))`). Якщо логіка — це і «звідки», і перевірка, краще розділити: так pipe перевикористовується з `@Query`, `@Body` і власними декораторами.

20. Результат:

   ```text
   GET /
   → 200 ["top"]
   ```
   Декоратори застосовуються знизу вгору, тож верхній `SetMetadata` записує значення останнім і перезаписує нижнє. На відміну від `@UseGuards`, який накопичує guards, `SetMetadata` під тим самим ключем просто замінює значення.

21. Результат:

   ```text
   GET /secret
   ▶ trace secret
   → 200 top secret
   ```
   `@UseGuards` (найнижчий) записав guard на оригінальну функцію, `@Trace` підмінив її, а `@Get` записав маршрут уже на нову функцію без guard. Маршрут працює, але захист тихо зник — це діра в безпеці, а не просто баг. Обгортаючі декоратори мають копіювати метадані або стояти найнижче.

22. Результат:

   ```text
   GET /reports
   x-features: reports
   → 200 ["r1"]
   GET /reports/ai
   x-features: reports
   → 403 {"message":"Forbidden resource","error":"Forbidden","statusCode":403}
   GET /reports/ai
   x-features: reports,ai-summary
   → 200 summary
   ```
   Ту саму композицію поставлено і на клас, і на метод, тож для `/reports/ai` `FeatureGuard` виконується двічі, але обидва рази читає `getAllAndOverride` — функцію методу. Ознака `reports` контролера для `ai()` перекрита; якщо потрібні обидві, читайте через `getAllAndMerge` і перевіряйте всі.

23. Результат:

   ```text
   GET /v1/ping
   → 200 pong
     x-api-version: 1
   GET /v2/ping
   → 200 pong 2
     x-api-version: 2
   ```

24. Результат:

   ```text
   GET /data
   ▶ guard
   ▶ trace data
   → 200 data
   ```
   Метадані перенесено зі старої функції на нову, тож і маршрут, і guard збереглися незалежно від порядку декораторів. Ім'я функції теж скопійовано — його використовують логи й `context.getHandler().name`.

25. Результат:

   ```text
   POST /exports
   → 202 {"id":42,"status":"queued"}
     location: /exports/42
   ```

26. Результат:

   ```text
   GET /a
   → 200 a
     x-owners: -,platform
   GET /b
   → 200 b
     x-owners: billing,platform
   ```

27. Обгортаючий декоратор замінює функцію, на якій Nest зберігає метадані маршруту, guards, interceptors, pipes і власні декорації; залежно від порядку декораторів можна тихо втратити маршрут або, гірше, guard. Interceptor нічого не підміняє: він підключається через метадані і отримує `ExecutionContext` (обробник, клас, запит), DI (логер, кеш-сервіс), а також RxJS-потік з результатом і помилками. Його можна ввімкнути глобально, на контролері чи методі, налаштувати метаданими й легко підмінити в тестах (`overrideInterceptor`). Обгортаючі декоратори доречні для звичайних класів поза конвеєром Nest (сервісів), і то з копіюванням метаданих; для обробників — interceptor.

28. Результат:

   ```text
   GET /
   → 200 {"count":3,"req":"IncomingMessage","res":"ServerResponse","next":"function","resByIndex":true}
   ```

29. Результат:

   ```text
   GET /
   → 200 {"type":"http","client":"IncomingMessage","payload":"ServerResponse"}
   ```
   `switchTo*()` не перевіряє тип контексту — він лише по-іншому називає ті самі аргументи за індексами: «клієнт» у WS — це нульовий аргумент, тобто HTTP-запит, а «дані» — перший, тобто відповідь. Помилки немає, але логіка тихо працює з не тими об'єктами. Тому компонент для кількох транспортів спершу перевіряє `getType()`.

30. Результат:

   ```text
   GET /a
   ▶ a [] undefined
   → 200 a
   GET /b
   ▶ b [ 0 ] 0
   → 200 b
   ```

31. Результат:

   ```text
   ▶ UsersController.export → users.export
   ▶ BillingController.refund → billing.refund
   GET /users
   → 200 []
   ```

32. Результат:

   ```text
   GET /
   → 200 ok
     x-by-decorator: admin
     x-by-string: undefined
   ```
   Без `key` декоратор зберігає метадані під згенерованим унікальним ключем (`Roles.KEY`), а не під назвою змінної. Тому читати їх треба за самим декоратором. Якщо метадані мають читати сторонні бібліотеки за рядком, задайте `key` явно.

33. Результат:

   ```text
   GET /
   → 200 {"actor":"anonymous"}
   GET /
   x-actor: ann
   → 200 {"actor":"ann"}
   ```

34. `ArgumentsHost` — абстракція над аргументами виклику: `getType()`, `getArgs()`, `getArgByIndex()` і `switchToHttp()/switchToWs()/switchToRpc()`. `ExecutionContext` розширює його двома методами — `getHandler()` і `getClass()`, тобто знає, **що саме** виконується. Guards, interceptors і декоратори параметрів працюють у контексті конкретного обробника, тому отримують `ExecutionContext` і можуть читати його метадані. Фільтри ж мають обробляти помилки і там, де обробника немає або він ще не визначений: у middleware, при неіснуючому маршруті, у глобальному шарі винятків. Тому їхній контракт — лише `ArgumentsHost`; навіть коли технічно передається той самий клас, обробник у ньому може бути не заданий.

35. Один з розв'язків:

   ```ts
   import { Controller, createParamDecorator, ExecutionContext, Get, Module } from "@nestjs/common";
   import type { Request } from "express";
   
   const ClientIp = createParamDecorator((data: unknown, ctx: ExecutionContext) => {
     const forwarded = ctx.switchToHttp().getRequest<Request>().headers["x-forwarded-for"];
     const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(",")[0]?.trim();
     return first || "unknown";
   });
   
   @Controller()
   class AppController {
     @Get("ip")
     ip(@ClientIp() ip: string) {
       return { ip };
     }
   }
   
   @Module({ controllers: [AppController] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /ip
   x-forwarded-for: 203.0.113.7, 10.0.0.1
   → 200 {"ip":"203.0.113.7"}
   GET /ip
   → 200 {"ip":"unknown"}
   ```
   Довіряти `x-forwarded-for` можна лише за власним проксі, який його перезаписує: клієнт може надіслати будь-яке значення. В Express для цього є налаштування `trust proxy`, і тоді правильне значення дає `req.ip`.

36. Один з розв'язків:

   ```ts
   import { BadRequestException, Controller, createParamDecorator, ExecutionContext, Get, Module } from "@nestjs/common";
   
   const Pagination = createParamDecorator((options: { maxLimit?: number } | undefined, ctx: ExecutionContext) => {
     const query = ctx.switchToHttp().getRequest().query;
     const page = Number(query.page ?? 1);
     const limit = Number(query.limit ?? 10);
     if (!Number.isInteger(page) || !Number.isInteger(limit) || page < 1 || limit < 1) {
       throw new BadRequestException("Invalid pagination");
     }
     const take = Math.min(limit, options?.maxLimit ?? 50);
     return { skip: (page - 1) * take, take };
   });
   
   @Controller()
   class AppController {
     @Get("items")
     items(@Pagination() p: { skip: number; take: number }) {
       return p;
     }
   
     @Get("logs")
     logs(@Pagination({ maxLimit: 200 }) p: { skip: number; take: number }) {
       return p;
     }
   }
   
   @Module({ controllers: [AppController] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /items
   → 200 {"skip":0,"take":10}
   GET /items?page=3&limit=1000
   → 200 {"skip":100,"take":50}
   GET /logs?page=2&limit=150
   → 200 {"skip":150,"take":150}
   GET /items?page=0
   → 400 {"message":"Invalid pagination","error":"Bad Request","statusCode":400}
   ```

37. Один з розв'язків:

   ```ts
   import { applyDecorators, CanActivate, Controller, ExecutionContext, Get, Header, Injectable, Module, UseGuards } from "@nestjs/common";
   import { Reflector } from "@nestjs/core";
   
   const Roles = Reflector.createDecorator<string[]>();
   
   @Injectable()
   class RolesGuard implements CanActivate {
     constructor(private readonly reflector: Reflector) {}
     canActivate(context: ExecutionContext) {
       const roles = this.reflector.getAllAndOverride(Roles, [context.getHandler(), context.getClass()]);
       if (!roles) {
         return true;
       }
       return roles.includes(String(context.switchToHttp().getRequest().headers["x-role"]));
     }
   }
   
   const AdminEndpoint = () => applyDecorators(Roles(["admin"]), UseGuards(RolesGuard), Header("cache-control", "no-store"));
   
   @Controller("admin")
   class AdminController {
     @Get("stats")
     @AdminEndpoint()
     stats() {
       return { users: 3 };
     }
   }
   
   @Module({ controllers: [AdminController] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /admin/stats
   x-role: user
   → 403 {"message":"Forbidden resource","error":"Forbidden","statusCode":403}
   GET /admin/stats
   x-role: admin
   → 200 {"users":3}
     cache-control: no-store
   ```
   При відмові guard заголовка з `@Header()` немає: Nest встановлює заголовки декораторів лише після того, як guards пропустили запит.

38. Один з розв'язків:

   ```ts
   import { Controller, Get, Module, Query } from "@nestjs/common";
   
   function LogCall(): MethodDecorator {
     return (target, key, descriptor: PropertyDescriptor) => {
       const original = descriptor.value;
       const wrapped = function (this: unknown, ...args: unknown[]) {
         console.log(`call ${String(key)}(${JSON.stringify(args)})`);
         return original.apply(this, args);
       };
       for (const metaKey of Reflect.getMetadataKeys(original)) {
         Reflect.defineMetadata(metaKey, Reflect.getMetadata(metaKey, original), wrapped);
       }
       Object.defineProperty(wrapped, "name", { value: original.name });
       descriptor.value = wrapped;
     };
   }
   
   @Controller()
   class AppController {
     @LogCall()
     @Get("sum")
     sum(@Query("a") a: string, @Query("b") b: string) {
       return Number(a) + Number(b);
     }
   }
   
   @Module({ controllers: [AppController] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /sum?a=2&b=3
   ▶ call sum(["2","3"])
   → 200 5
   ```

39. Один з розв'язків:

   ```ts
   import { BadRequestException, Controller, createParamDecorator, ExecutionContext, Get, Module } from "@nestjs/common";
   
   const TenantId = createParamDecorator((options: { required: boolean }, ctx: ExecutionContext) => {
     const value = ctx.switchToHttp().getRequest().headers["x-tenant-id"];
     if (typeof value === "string" && value) {
       return value;
     }
     if (options.required) {
       throw new BadRequestException("x-tenant-id header is required");
     }
     return null;
   });
   
   @Controller()
   class AppController {
     @Get("projects")
     projects(@TenantId({ required: true }) tenant: string) {
       return { tenant };
     }
   
     @Get("public")
     publicInfo(@TenantId({ required: false }) tenant: string | null) {
       return { tenant };
     }
   }
   
   @Module({ controllers: [AppController] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /projects
   → 400 {"message":"x-tenant-id header is required","error":"Bad Request","statusCode":400}
   GET /projects
   x-tenant-id: acme
   → 200 {"tenant":"acme"}
   GET /public
   → 200 {"tenant":null}
   ```

40. Один з розв'язків:

   ```ts
   import { Controller, Get, Injectable, Module, OnApplicationBootstrap } from "@nestjs/common";
   import { DiscoveryModule, DiscoveryService, MetadataScanner, Reflector } from "@nestjs/core";
   
   const Deprecated = Reflector.createDecorator<string>();
   
   @Controller("users")
   class UsersController {
     @Get("legacy")
     @Deprecated("2027-01-01")
     legacyList() {
       return [];
     }
   
     @Get()
     list() {
       return [];
     }
   }
   
   @Controller("orders")
   class OrdersController {
     @Get("old-export")
     @Deprecated("2027-03-01")
     oldExport() {
       return "csv";
     }
   }
   
   @Injectable()
   class DeprecationsService implements OnApplicationBootstrap {
     readonly items: { handler: string; sunset: string }[] = [];
   
     constructor(
       private readonly discovery: DiscoveryService,
       private readonly scanner: MetadataScanner,
       private readonly reflector: Reflector,
     ) {}
   
     onApplicationBootstrap() {
       for (const wrapper of this.discovery.getControllers()) {
         const proto = Object.getPrototypeOf(wrapper.instance);
         for (const method of this.scanner.getAllMethodNames(proto)) {
           const sunset = this.reflector.get(Deprecated, proto[method]);
           if (sunset) {
             this.items.push({ handler: `${wrapper.name}.${method}`, sunset });
           }
         }
       }
     }
   }
   
   @Controller("deprecations")
   class DeprecationsController {
     constructor(private readonly deprecations: DeprecationsService) {}
   
     @Get()
     list() {
       return this.deprecations.items;
     }
   }
   
   @Module({
     imports: [DiscoveryModule],
     controllers: [UsersController, OrdersController, DeprecationsController],
     providers: [DeprecationsService],
   })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /deprecations
   → 200 [{"handler":"UsersController.legacyList","sunset":"2027-01-01"},{"handler":"OrdersController.oldExport","sunset":"2027-03-01"}]
   ```

41. Зібрав би «шапку» в композицію `@Auth(...roles)` через `applyDecorators(Roles(roles), UseGuards(AuthGuard, RolesGuard), ApiBearerAuth(), ApiForbiddenResponse())`, де `Roles` — типізований `Reflector.createDecorator<string[]>()` замість рядкового `SetMetadata("roles", ...)`. Ще краще — зробити `AuthGuard` і `RolesGuard` глобальними через `APP_GUARD`, а відкриті маршрути позначати `@Public()`: тоді `@Auth` лишається лише для ролей, і новий обробник не може випадково залишитися незахищеним. `@Req() req` → `req.user` замінив би декоратором `@CurrentUser(field?)` з `createParamDecorator`, типізованим за `User`. У результаті обробник містить лише намір (`@Auth("admin")`, `@CurrentUser() user`), механіку змінюють в одному місці, а тести guards і декораторів пишуться окремо від контролерів.

42. Фабрика, передана в `createParamDecorator`, недоступна напряму через сам декоратор, тому є два підходи. Перший — винести фабрику в окрему експортовану функцію `(data, ctx) => ...` і тестувати її як звичайну функцію, підробивши `ExecutionContext` об'єктом зі `switchToHttp: () => ({ getRequest: () => ({ user }) })` і, за потреби, `getType`, `getHandler`. Другий — дістати фабрику з метаданих: застосувати декоратор до параметра тестового класу і прочитати `Reflect.getMetadata(ROUTE_ARGS_METADATA, TestClass, "method")` — там лежить об'єкт з полем `factory`, яку можна викликати з підробленим контекстом. Інтеграційно ж декоратор перевіряють e2e-тестом: маленький контролер у тестовому модулі, `supertest` і перевірка відповіді, включно з помилками (401/400) і роботою разом з pipes ([testing.md](testing.md)).

43. Результат:

   ```text
   GET /
   → 200 {"stamp":"stamp","stamped":true}
   ```
   `@Req()` передає посилання на той самий об'єкт запиту, тож зміна, зроблена фабрикою, видна обробнику незалежно від порядку параметрів. Але покладатися на такі побічні ефекти не варто: декоратор параметра має лише повертати значення.

44. Результат:

   ```text
   GET /new
   → 404 {"message":"Cannot GET /new","error":"Not Found","statusCode":404}
   GET /old
   → 200 same
   ```
   Обидва `@Get` пишуть у той самий ключ `path` на функції, і верхній, застосований останнім, перезаписує нижній. Щоб один обробник відповідав на кілька шляхів, передайте масив: `@Get(["old", "new"])`.

45. Результат:

   ```text
   GET /old
   → 200 {"path":"/old"}
   GET /new
   → 200 {"path":"/new"}
   ```

46. Результат:

   ```text
   GET /cats
   ▶ CatsController.findAll http
   → 200 []
   POST /cats
   ▶ CatsController.create http
   → 201 created
   ```

47. Результат:

   ```text
   GET /
   → 200 ok
     x-method-first: 30000
     x-class-first: 5000
   ```
   `getAllAndOverride` повертає перше значення, що не `undefined`, у порядку цілей. Порядок `[handler, class]` — «метод уточнює контролер»; зворотний означає «контролер має останнє слово», що іноді потрібно для примусових налаштувань.

48. Результат:

   ```text
   GET /users
   → 200 []
     x-area: admin
   ```
   `Reflect.getMetadata` шукає ключ і в ланцюжку прототипів, а для класу прототип — батьківський клас. Тому і guard, і метадані з базового класу діють на нащадка. Це зручно для «базових контролерів», але може і здивувати: прибрати успадковану метадату нащадок може лише перезаписавши ключ.

49. Результат:

   ```text
   GET /
   → 200 {"id":"generated-1"}
     x-request-id: generated-1
   GET /
   x-request-id: abc
   → 200 {"id":"abc"}
     x-request-id: abc
   ```

50. `SetMetadata("roles", value)` не пов'язує ключ з типом: `reflector.get("roles", ...)` повертає `any`, і помилка в назві ключа (`"role"`) чи типі значення (`"admin"` замість `["admin"]`) виявиться лише під час виконання, часто як тихо відкритий маршрут. `Reflector.createDecorator<string[]>()` створює і декоратор, і ключ водночас: `@Roles(["admin"])` перевіряється компілятором, `reflector.get(Roles, handler)` повертає `string[] | undefined`, а згенерований унікальний ключ не конфліктує з ключами інших модулів чи бібліотек. Можна також передати `transform`, щоб нормалізувати значення. Рядковий ключ доречний лише тоді, коли метадані мають читати сторонні інструменти — тоді задайте `key` явно.
