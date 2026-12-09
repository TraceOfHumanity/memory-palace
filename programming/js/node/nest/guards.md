# NestJS: guards

**Guard** — клас, який вирішує одне питання: **чи буде цей запит оброблено цим обробником**. Він отримує контекст виконання (який контролер, який метод, які в них метадані, який запит) і повертає `true` або `false`. На guards будують авторизацію: ролі, права, власність ресурсу, feature-флаги, перевірку API-ключів. Головна відмінність від middleware: guard **знає, що буде виконано далі**, і тому може читати декоратори обробника на кшталт `@Roles("admin")`.

Пов'язані нотатки: [NestJS — зміст](NestJS%20—%20зміст.md), [middleware.md](middleware.md), [interceptors.md](interceptors.md), [exception-filters.md](exception-filters.md), [request-lifecycle.md](request-lifecycle.md), [custom-decorators-and-execution-context.md](custom-decorators-and-execution-context.md), [authentication.md](authentication.md), [authorization.md](authorization.md).

Під прикладами стоїть блок результатів: `▶` — вивід у консоль, `GET /path` і `→ 200 …` — запит і відповідь (з окремими заголовками, якщо вони важливі), `💥` — виняток, `✗ рядок N, TSxxxx` — помилка компіляції TypeScript.

---

## 1. Найпростіший guard

Guard — клас з `@Injectable()`, що реалізує інтерфейс `CanActivate` з одним методом `canActivate(context)`. Метод повертає `boolean`, `Promise<boolean>` або `Observable<boolean>`:

- `true` — запит іде далі (до interceptors, pipes, обробника);
- `false` — Nest кидає `ForbiddenException`, і клієнт отримує 403.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, UseGuards } from "@nestjs/common";
import type { Request } from "express";

@Injectable()
class ApiKeyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    return req.headers["x-api-key"] === "secret";
  }
}

@Controller("reports")
@UseGuards(ApiKeyGuard)
class ReportsController {
  @Get()
  findAll() {
    return ["q1", "q2"];
  }
}

@Module({ controllers: [ReportsController] })
class AppModule {}
```

```text
GET /reports
→ 403 {"message":"Forbidden resource","error":"Forbidden","statusCode":403}
GET /reports
x-api-key: wrong
→ 403 {"message":"Forbidden resource","error":"Forbidden","statusCode":403}
GET /reports
x-api-key: secret
→ 200 ["q1","q2"]
```

Відповідь на `false` завжди однакова: `{"message":"Forbidden resource","error":"Forbidden","statusCode":403}`. Якщо потрібна інша відповідь (401 «не автентифіковано» замість 403 «заборонено», власне повідомлення), guard **кидає виняток сам**:

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, UnauthorizedException, UseGuards } from "@nestjs/common";
import type { Request } from "express";

@Injectable()
class ApiKeyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    const key = req.headers["x-api-key"];
    if (!key) {
      throw new UnauthorizedException("API key is missing");
    }
    return key === "secret";
  }
}

@Controller("reports")
@UseGuards(ApiKeyGuard)
class ReportsController {
  @Get()
  findAll() {
    return ["q1", "q2"];
  }
}

@Module({ controllers: [ReportsController] })
class AppModule {}
```

```text
GET /reports
→ 401 {"message":"API key is missing","error":"Unauthorized","statusCode":401}
GET /reports
x-api-key: wrong
→ 403 {"message":"Forbidden resource","error":"Forbidden","statusCode":403}
```

Виняток з guard обробляє звичайний шар винятків: глобальні фільтри, фільтри контролера й методу ([exception-filters.md](exception-filters.md)). Будь-яка помилка, що не є `HttpException`, дає 500.

### Що повертати: `true`, `false` чи виняток

| Ситуація | Що робити | Статус |
|---|---|---|
| усе гаразд | `return true` | — |
| користувач відомий, але прав не вистачає | `return false` або `throw new ForbiddenException(...)` | 403 |
| користувач невідомий (немає або невалідний токен) | `throw new UnauthorizedException()` | 401 |
| ресурсу не існує або його не можна показувати | `throw new NotFoundException()` | 404 |
| збій інфраструктури (БД недоступна) | не перехоплювати, хай летить | 500 |

Повертати truthy-значення замість `true` не варто: Nest перевіряє результат на істинність, але тип `CanActivate` вимагає `boolean`, і `return user` (об'єкт) — це помилка компіляції.

## 2. Місце guard у конвеєрі запиту

Guards виконуються **після всіх middleware**, але **до interceptors і pipes**. Тому:

- guard бачить те, що middleware поклало в `req` (`req.user`, `req.id`);
- якщо guard відмовив, interceptors, pipes і обробник **не виконуються** — валідація тіла не відбудеться, а запит у БД не піде;
- guard бачить **сирі** параметри: `req.params.id` — рядок, ще не перетворений `ParseIntPipe`.

```ts
import { CallHandler, CanActivate, Controller, ExecutionContext, Get, Injectable, MiddlewareConsumer, Module, NestInterceptor, NestModule, Param, ParseIntPipe, PipeTransform, UseGuards, UseInterceptors, UsePipes } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";
import { Observable } from "rxjs";

function logMiddleware(req: Request, res: Response, next: NextFunction) {
  console.log("middleware");
  next();
}

@Injectable()
class LogGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    console.log("guard, id =", JSON.stringify(req.params.id));
    return req.params.id !== "0";
  }
}

@Injectable()
class LogInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    console.log("interceptor");
    return next.handle();
  }
}

@Injectable()
class LogPipe implements PipeTransform {
  transform(value: unknown) {
    console.log("pipe");
    return value;
  }
}

@Controller("items")
class ItemsController {
  @Get(":id")
  @UseGuards(LogGuard)
  @UseInterceptors(LogInterceptor)
  @UsePipes(LogPipe)
  findOne(@Param("id", ParseIntPipe) id: number) {
    console.log("handler, id =", id);
    return { id };
  }
}

@Module({ controllers: [ItemsController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(logMiddleware).forRoutes("{*path}");
  }
}
```

```text
GET /items/7
▶ middleware
▶ guard, id = "7"
▶ interceptor
▶ pipe
▶ handler, id = 7
→ 200 {"id":7}
GET /items/0
▶ middleware
▶ guard, id = "0"
→ 403 {"message":"Forbidden resource","error":"Forbidden","statusCode":403}
```

Для `/items/0` після guard нічого не друкується: ні interceptor, ні pipe, ні обробник не запускалися. Повний порядок і всі нюанси — у [request-lifecycle.md](request-lifecycle.md).

## 3. `ExecutionContext`

`canActivate` отримує `ExecutionContext` — обгортку над аргументами поточного виклику, яка працює однаково для HTTP, WebSocket, мікросервісів і GraphQL. Головні методи:

| Метод | Що повертає |
|---|---|
| `getType()` | `"http"`, `"ws"`, `"rpc"` (або `"graphql"` з `GqlExecutionContext`) |
| `switchToHttp().getRequest()` | об'єкт запиту платформи (`req` Express) |
| `switchToHttp().getResponse()` | об'єкт відповіді (`res`) |
| `getHandler()` | функцію-обробник, яка буде викликана (`ReportsController.prototype.findAll`) |
| `getClass()` | клас контролера (`ReportsController`) |
| `getArgs()` | масив сирих аргументів (`[req, res, next]` для HTTP) |

`getHandler()` і `getClass()` — саме те, чого бракує middleware: з них читають метадані декораторів.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, UseGuards } from "@nestjs/common";
import type { Request } from "express";

@Injectable()
class InspectGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    console.log(context.getType(), context.getClass().name, context.getHandler().name, req.method, req.url);
    console.log("args:", context.getArgs().length);
    return true;
  }
}

@Controller("cats")
@UseGuards(InspectGuard)
class CatsController {
  @Get()
  findAll() {
    return [];
  }

  @Get(":id")
  findOne() {
    return {};
  }
}

@Module({ controllers: [CatsController] })
class AppModule {}
```

```text
GET /cats
▶ http CatsController findAll GET /cats
▶ args: 3
→ 200 []
GET /cats/5?full=1
▶ http CatsController findOne GET /cats/5?full=1
▶ args: 3
→ 200 {}
```

Детально про `ExecutionContext`, `ArgumentsHost` і роботу з різними транспортами — у [custom-decorators-and-execution-context.md](custom-decorators-and-execution-context.md).

## 4. Прив'язування: метод, контролер, глобально

Як і pipes, interceptors і filters, guards мають три рівні:

- **метод** — `@UseGuards(G)` над методом;
- **контролер** — `@UseGuards(G)` над класом: діє на всі його обробники;
- **глобально** — `app.useGlobalGuards(new G())` у `main.ts` або провайдер `APP_GUARD` у модулі.

`@UseGuards()` приймає кілька guards через кому; можна передати клас (екземпляр створить Nest з DI) або готовий екземпляр (`new G()`, без DI).

### Порядок виконання

Спершу глобальні (`APP_GUARD`, потім `useGlobalGuards`), потім контролера, потім методу. Усередині одного `@UseGuards(A, B)` — зліва направо. Перший guard, що повернув `false` або кинув виняток, **зупиняє ланцюг**: наступні не викликаються.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, UseGuards } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import type { Request } from "express";

function makeGuard(name: string) {
  @Injectable()
  class NamedGuard implements CanActivate {
    canActivate(context: ExecutionContext): boolean {
      const req = context.switchToHttp().getRequest<Request>();
      const deny = req.query.deny === name;
      console.log(name, deny ? "→ false" : "→ true");
      return !deny;
    }
  }
  return NamedGuard;
}

const GlobalGuard = makeGuard("global");
const ClassGuard = makeGuard("class");
const FirstGuard = makeGuard("method-1");
const SecondGuard = makeGuard("method-2");

@Controller("orders")
@UseGuards(ClassGuard)
class OrdersController {
  @Get()
  @UseGuards(FirstGuard, SecondGuard)
  findAll() {
    console.log("handler");
    return [];
  }
}

@Module({
  controllers: [OrdersController],
  providers: [{ provide: APP_GUARD, useClass: GlobalGuard }],
})
class AppModule {}
```

```text
GET /orders
▶ global → true
▶ class → true
▶ method-1 → true
▶ method-2 → true
▶ handler
→ 200 []
GET /orders?deny=class
▶ global → true
▶ class → false
→ 403 {"message":"Forbidden resource","error":"Forbidden","statusCode":403}
GET /orders?deny=method-1
▶ global → true
▶ class → true
▶ method-1 → false
→ 403 {"message":"Forbidden resource","error":"Forbidden","statusCode":403}
```

Звідси практичне правило: дешеві й загальні перевірки (автентифікація) — глобально і першими; специфічні (ролі, власність) — ближче до обробника.

### Кілька `@UseGuards` на одному рівні

Декоратор `@UseGuards` можна повторити; guards накопичуються. Декоратори застосовуються **знизу вгору**, тому нижній `@UseGuards` додає свої guards першим:

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, UseGuards } from "@nestjs/common";

@Injectable()
class AGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    console.log("A");
    return true;
  }
}

@Injectable()
class BGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    console.log("B");
    return true;
  }
}

@Controller()
class AppController {
  @Get()
  @UseGuards(AGuard)
  @UseGuards(BGuard)
  get() {
    return "ok";
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```text
GET /
▶ B
▶ A
→ 200 ok
```

Покладатися на такий порядок незручно; якщо порядок важливий, перелічуйте guards в одному `@UseGuards(A, B)`.

### Глобальні guards: `useGlobalGuards` чи `APP_GUARD`

```ts
const app = await NestFactory.create(AppModule);
app.useGlobalGuards(new AuthGuard());
```

`useGlobalGuards` приймає **екземпляри**, створені поза контейнером: впровадити `Reflector`, сервіс користувачів чи конфігурацію не вийде (хіба передати їх у конструктор вручну). Тому в реальних застосунках глобальний guard реєструють провайдером:

```ts
@Module({
  providers: [{ provide: APP_GUARD, useClass: AuthGuard }],
})
export class AuthModule {}
```

- такий guard глобальний, **у якому б модулі його не оголосили**, і отримує DI з цього модуля;
- `APP_GUARD` можна зареєструвати кілька разів (в одному чи різних модулях) — виконуються всі; в межах одного масиву `providers` — у порядку оголошення;
- `APP_GUARD` — псевдотокен: отримати guard через `app.get(APP_GUARD)` або впровадити деінде не можна;
- guards з `APP_GUARD` виконуються **раніше** за ті, що додані через `useGlobalGuards`: Nest реєструє `APP_GUARD` ще під час `NestFactory.create()`, а `useGlobalGuards` викликають пізніше й дописують у кінець списку.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module } from "@nestjs/common";
import { APP_GUARD, NestFactory } from "@nestjs/core";

@Injectable()
class Clock {
  now() {
    return "10:00";
  }
}

@Injectable()
class ProviderGuard implements CanActivate {
  constructor(private readonly clock: Clock) {}
  canActivate(context: ExecutionContext): boolean {
    console.log("APP_GUARD, clock =", this.clock.now());
    return true;
  }
}

class InstanceGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    console.log("useGlobalGuards");
    return true;
  }
}

@Controller()
class AppController {
  @Get()
  get() {
    return "ok";
  }
}

@Module({
  controllers: [AppController],
  providers: [Clock, { provide: APP_GUARD, useClass: ProviderGuard }],
})
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
app.useGlobalGuards(new InstanceGuard());
await app.listen(3000);
```

```text
GET /
▶ APP_GUARD, clock = 10:00
▶ useGlobalGuards
→ 200 ok
```

## 5. Метадані: ролі для кожного обробника

Guard стає по-справжньому корисним, коли поведінка залежить від **того, що написано над обробником**. Механізм — метадані: декоратор записує значення на метод або клас, guard читає його через `Reflector`.

### `Reflector.createDecorator`

```ts
import { CanActivate, Controller, Delete, ExecutionContext, Get, Injectable, Module, UseGuards } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";

const Roles = Reflector.createDecorator<string[]>();

@Injectable()
class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.get(Roles, context.getHandler());
    if (!roles) {
      return true;
    }
    const req = context.switchToHttp().getRequest<Request>();
    const userRoles = String(req.headers["x-roles"] ?? "").split(",");
    return roles.some((role) => userRoles.includes(role));
  }
}

@Controller("cats")
@UseGuards(RolesGuard)
class CatsController {
  @Get()
  findAll() {
    return ["Tom"];
  }

  @Delete(":id")
  @Roles(["admin"])
  remove() {
    return { removed: true };
  }
}

@Module({ controllers: [CatsController] })
class AppModule {}
```

```text
GET /cats
→ 200 ["Tom"]
DELETE /cats/1
x-roles: user
→ 403 {"message":"Forbidden resource","error":"Forbidden","statusCode":403}
DELETE /cats/1
x-roles: user,admin
→ 200 {"removed":true}
```

`Reflector.createDecorator<T>()` повертає типізований декоратор: `@Roles(["admin"])` перевіряється компілятором, а `reflector.get(Roles, ...)` повертає `string[] | undefined` без ручних приведень. `Reflector` — провайдер з `@nestjs/core`, доступний у будь-якому модулі без імпорту.

Декоратор можна зробити з перетворенням: `Reflector.createDecorator<string[], string>({ transform: (roles) => roles.join(",") })` приймає масив, а зберігає рядок. Також можна задати `key` — тоді метадані доступні під цим рядковим ключем.

### `SetMetadata`: низькорівневий спосіб

```ts
export const ROLES_KEY = "roles";
export const Roles = (...roles: string[]) => SetMetadata(ROLES_KEY, roles);

const roles = this.reflector.get<string[]>(ROLES_KEY, context.getHandler());
```

`SetMetadata(key, value)` пише значення під рядковим ключем. Це старіший підхід: тип при читанні доводиться вказувати вручну (`get<string[]>`), а помилка в ключі мовчки дає `undefined`. Перевага — варіативний синтаксис `@Roles("admin", "editor")`. У новому коді частіше беруть `createDecorator`, але обидва підходи сумісні: `reflector.get` приймає і декоратор, і рядковий ключ.

### Метадані на класі й на методі

Метадані можна ставити й на контролер. Guard тоді має вирішити, як поєднати значення з двох рівнів. `Reflector` має для цього три методи:

| Метод | Що повертає |
|---|---|
| `get(key, target)` | значення з однієї цілі (`getHandler()` **або** `getClass()`) |
| `getAllAndOverride(key, [handler, class])` | перше визначене значення: метод перекриває клас |
| `getAllAndMerge(key, [handler, class])` | об'єднання: масиви склеюються, об'єкти зливаються |

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, UseGuards } from "@nestjs/common";
import { Reflector } from "@nestjs/core";

const Roles = Reflector.createDecorator<string[]>();

@Injectable()
class ShowRolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    console.log(context.getHandler().name);
    console.log("  handler:", this.reflector.get(Roles, context.getHandler()));
    console.log("  class:", this.reflector.get(Roles, context.getClass()));
    console.log("  override:", this.reflector.getAllAndOverride(Roles, targets));
    console.log("  merge:", this.reflector.getAllAndMerge(Roles, targets));
    return true;
  }
}

@Controller("admin")
@Roles(["admin"])
@UseGuards(ShowRolesGuard)
class AdminController {
  @Get("stats")
  stats() {
    return "stats";
  }

  @Get("audit")
  @Roles(["auditor"])
  audit() {
    return "audit";
  }
}

@Module({ controllers: [AdminController] })
class AppModule {}
```

```text
GET /admin/stats
▶ stats
▶   handler: undefined
▶   class: [ 'admin' ]
▶   override: [ 'admin' ]
▶   merge: [ 'admin' ]
→ 200 stats
GET /admin/audit
▶ audit
▶   handler: [ 'auditor' ]
▶   class: [ 'admin' ]
▶   override: [ 'auditor' ]
▶   merge: [ 'auditor', 'admin' ]
→ 200 audit
```

Типовий вибір — `getAllAndOverride`: роль на методі уточнює роль контролера. `getAllAndMerge` доречний, коли вимоги накопичуються (наприклад, список потрібних дозволів).

## 6. Автентифікація + авторизація: класичний набір

У реальному застосунку майже завжди два guards:

1. **AuthGuard** (глобальний) — дістає токен, перевіряє його, кладе користувача в `req.user`; без токена — 401. Маршрути з `@Public()` пропускає.
2. **RolesGuard** (глобальний, після AuthGuard) — порівнює ролі користувача з `@Roles()` обробника; бракує ролі — 403.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, Req, UnauthorizedException } from "@nestjs/common";
import { APP_GUARD, Reflector } from "@nestjs/core";
import type { Request } from "express";

type User = { id: number; name: string; roles: string[] };
type AuthRequest = Request & { user?: User };

const Public = Reflector.createDecorator<boolean>({ transform: () => true });
const Roles = Reflector.createDecorator<string[]>();

@Injectable()
class TokenService {
  private readonly tokens = new Map<string, User>([
    ["t-ann", { id: 1, name: "Ann", roles: ["admin"] }],
    ["t-bob", { id: 2, name: "Bob", roles: ["user"] }],
  ]);

  async verify(token: string): Promise<User | undefined> {
    return this.tokens.get(token);
  }
}

@Injectable()
class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride(Public, [context.getHandler(), context.getClass()]);
    if (isPublic) {
      return true;
    }
    const req = context.switchToHttp().getRequest<AuthRequest>();
    const [type, token] = (req.headers.authorization ?? "").split(" ");
    const user = type === "Bearer" ? await this.tokens.verify(token) : undefined;
    if (!user) {
      throw new UnauthorizedException();
    }
    req.user = user;
    return true;
  }
}

@Injectable()
class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride(Roles, [context.getHandler(), context.getClass()]);
    if (!roles) {
      return true;
    }
    const { user } = context.switchToHttp().getRequest<AuthRequest>();
    return !!user && roles.some((role) => user.roles.includes(role));
  }
}

@Controller()
class AppController {
  @Get("health")
  @Public()
  health() {
    return "up";
  }

  @Get("me")
  me(@Req() req: AuthRequest) {
    return req.user;
  }

  @Get("admin")
  @Roles(["admin"])
  admin() {
    return "admin area";
  }
}

@Module({
  controllers: [AppController],
  providers: [TokenService, { provide: APP_GUARD, useClass: AuthGuard }, { provide: APP_GUARD, useClass: RolesGuard }],
})
class AppModule {}
```

```text
GET /health
→ 200 up
GET /me
→ 401 {"message":"Unauthorized","statusCode":401}
GET /me
Authorization: Bearer t-bob
→ 200 {"id":2,"name":"Bob","roles":["user"]}
GET /admin
Authorization: Bearer t-bob
→ 403 {"message":"Forbidden resource","error":"Forbidden","statusCode":403}
GET /admin
Authorization: Bearer t-ann
→ 200 admin area
```

Зверніть увагу на кілька рішень:

- `@Public()` зроблено через `transform: () => true`, тож його викликають без аргументів;
- `AuthGuard` асинхронний — `canActivate` може повертати `Promise<boolean>`;
- `RolesGuard` перевіряє `!!user`: якщо колись хтось зареєструє його раніше за `AuthGuard` або позначить маршрут `@Public()` разом з `@Roles()`, guard відмовить, а не впаде з `TypeError`;
- обидва guards зареєстровані через `APP_GUARD` в одному масиві — порядок у масиві і є порядком виконання.

Справжня перевірка JWT, Passport і політики доступу — у [authentication.md](authentication.md) (JWT, Passport) і [authorization.md](authorization.md) (ролі, політики).

## 7. Асинхронні guards і `Observable`

`canActivate` може бути `async` (найчастіше: запит у БД, перевірка токена) або повертати `Observable<boolean>` — Nest дочекається **завершення** потоку і візьме його **останнє** значення. Потік, що ніколи не завершується (`interval`, `Subject` без `complete()`), підвісить запит, тому для «нескінченних» джерел додавайте `take(1)`.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import { Observable, map, timer } from "rxjs";

@Injectable()
class FeatureFlagGuard implements CanActivate {
  canActivate(context: ExecutionContext): Observable<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    return timer(10).pipe(map(() => req.query.beta === "1"));
  }
}

@Controller("beta")
@UseGuards(FeatureFlagGuard)
class BetaController {
  @Get()
  get() {
    return "new ui";
  }
}

@Module({ controllers: [BetaController] })
class AppModule {}
```

```text
GET /beta
→ 403 {"message":"Forbidden resource","error":"Forbidden","statusCode":403}
GET /beta?beta=1
→ 200 new ui
```

Відхилений Promise або помилка в `Observable` — те саме, що кинутий виняток: його обробить шар винятків.

## 8. Guards і DI: скільки екземплярів

Guard, переданий у `@UseGuards` **класом**, Nest створює через контейнер модуля, якому належить контролер, і **кешує**: один екземпляр на модуль, хоч скільки контролерів його використовують. Тому guard має бути **без стану між запитами** — нічого не зберігайте в полях класу.

Залежності guard шукаються в модулі контролера, тому все, що впроваджує guard, має бути доступне цьому модулю (оголошене в ньому або імпортоване з експортом). Інакше застосунок не запуститься:

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, UseGuards } from "@nestjs/common";

@Injectable()
class UsersService {
  isBanned() {
    return false;
  }
}

@Injectable()
class NotBannedGuard implements CanActivate {
  constructor(private readonly users: UsersService) {}
  canActivate(context: ExecutionContext): boolean {
    return !this.users.isBanned();
  }
}

@Module({ providers: [UsersService], exports: [] })
class UsersModule {}

@Controller("posts")
@UseGuards(NotBannedGuard)
class PostsController {
  @Get()
  findAll() {
    return [];
  }
}

@Module({ imports: [UsersModule], controllers: [PostsController] })
class AppModule {}
```

```text
💥 UnknownDependenciesException: Nest can't resolve dependencies of the NotBannedGuard (?). Please make sure that the argument UsersService at index [0] is available in the AppModule module.
```

Помилка називає саме guard: Nest не може розв'язати залежності `NotBannedGuard` у контексті `AppModule`. Виправлення — `exports: [UsersService]`.

Guard, переданий **екземпляром** (`@UseGuards(new G())`), створюється один раз під час завантаження модуля і DI не отримує. Так роблять для guards з параметрами без залежностей: `@UseGuards(new ThrottleGuard(5))`. Якщо потрібні і параметр, і DI — замість параметра в конструкторі використовуйте метадані (`@Throttle(5)` + guard, що читає їх через `Reflector`).

Guard може бути request-scoped (`@Injectable({ scope: Scope.REQUEST })` або залежність від request-scoped провайдера) — тоді він створюється на кожен запит разом з контролером ([injection-scopes-and-module-ref.md](injection-scopes-and-module-ref.md)). Зазвичай це не потрібно: запит і так доступний через `ExecutionContext`.

## 9. Guards поза HTTP

`ExecutionContext` уніфікує доступ до аргументів, тому один guard можна застосувати до HTTP-контролерів, WebSocket-шлюзів і мікросервісних обробників. Для цього guard перевіряє `context.getType()`:

```ts
canActivate(context: ExecutionContext): boolean {
  if (context.getType() === "http") {
    return this.checkToken(context.switchToHttp().getRequest().headers.authorization);
  }
  if (context.getType() === "ws") {
    return this.checkToken(context.switchToWs().getClient().handshake.auth.token);
  }
  if (context.getType() === "rpc") {
    return this.checkToken(context.switchToRpc().getContext().getHeaders?.().authorization);
  }
  return false;
}
```

Відмінності: у WebSocket і мікросервісах `false` перетворюється не на HTTP 403, а на `WsException` / `RpcException` з повідомленням «Forbidden resource». У гібридному застосунку `useGlobalGuards` за замовчуванням **не** діє на підключені мікросервіси (потрібна опція `inheritAppConfig: true` у `connectMicroservice`). Деталі — у [websockets.md](websockets.md), [microservices.md](microservices.md), [graphql.md](graphql.md).

## 10. Guard, middleware чи interceptor

| Задача | Інструмент | Чому |
|---|---|---|
| розібрати токен і покласти користувача в `req` | guard (або middleware) | guard бачить `@Public()` і може пропустити маршрут |
| перевірити ролі / дозволи з декоратора | guard | лише guard має `getHandler()` і зупиняє обробку до pipes |
| перевірити, що ресурс належить користувачу | guard або сервіс | guard — якщо достатньо параметрів запиту; сервіс — якщо треба завантажити сутність |
| обмеження частоти (rate limit) | guard | `ThrottlerGuard` — guard ([caching-and-rate-limiting.md](caching-and-rate-limiting.md)) |
| змінити відповідь, логувати час обробника | interceptor | guard не бачить відповідь |
| валідувати тіло | pipe | guard бачить лише сире тіло |

Guard відповідає лише «так» або «ні». Він може збагатити `req` (покласти `user`), але не повинен перетворювати параметри чи відповідь.

---

## Кілька способів зрозуміти

Ключовий приклад — пара `AuthGuard` + `RolesGuard` з розділу 6.

**1. Як охоронець біля дверей кімнати.** Middleware — охоронець на вході в будівлю: бачить кожного, але не знає, у яку кімнату людина йде. Guard стоїть біля **конкретних дверей** і читає табличку на них (`@Roles("admin")`). Він не робить роботу всередині кімнати — лише пускає чи ні.

**2. Як предикат над контекстом.** Guard — функція `(контекст) → boolean`, де контекст = запит + обробник + клас + їхні метадані. Ланцюг guards — логічне «І»: обробник виконується, лише якщо всі повернули `true`, а обчислення коротке — до першого `false`.

**3. Як декларативна політика.** Код обробника не містить жодного `if (!user.isAdmin) throw ...`. Політика описана декораторами (`@Public()`, `@Roles(["admin"])`), а виконує її один guard. Змінити правило — значить змінити декоратор, а не шукати перевірки по сервісах.

**4. Через те, що guard зупиняє.** Відмова в guard означає, що далі не виконується нічого: interceptors, pipes, обробник, запити в БД. Тому перевірки доступу ставлять у guard, а не в pipe чи сервіс: неавторизований запит не повинен навіть валідувати тіло.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| `return false` для неавтентифікованого користувача | клієнт отримує 403 замість 401 | `throw new UnauthorizedException()` |
| `useGlobalGuards(new RolesGuard())` з `Reflector` у конструкторі | `reflector` — `undefined`, `TypeError` → 500 | `{ provide: APP_GUARD, useClass: RolesGuard }` |
| `reflector.get(Roles, context.getHandler())` при `@Roles` на класі | ролі контролера ігноруються, маршрут відкритий | `getAllAndOverride(Roles, [handler, class])` |
| глобальний `AuthGuard` без `@Public()` | `/health`, `/login` теж вимагають токен | метадані `Public` + перевірка в guard |
| `RolesGuard` зареєстровано раніше за `AuthGuard` | `req.user` ще немає, `TypeError` | порядок `APP_GUARD` у масиві; перевірка `!!user` |
| стан у полях guard (`this.user = ...`) | запити змішуються: guard — спільний синглтон | дані — в `req`, не в `this` |
| очікування, що `req.params.id` — число | у guard параметри ще сирі рядки | `Number(...)` у guard або перевірка в сервісі |
| guard впроваджує сервіс, якого модуль контролера не бачить | застосунок не стартує | `exports` у модулі сервісу |
| перевірка ролей у middleware | немає доступу до декораторів | guard |
| `@UseGuards(A) @UseGuards(B)` з розрахунком «A першим» | першим виконується B | `@UseGuards(A, B)` |

## Шпаргалка

```ts
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(context: ExecutionContext): boolean | Promise<boolean> | Observable<boolean> {
    const roles = this.reflector.getAllAndOverride(Roles, [context.getHandler(), context.getClass()]);
    if (!roles) return true;
    const { user } = context.switchToHttp().getRequest();
    return !!user && roles.some((r) => user.roles.includes(r));
  }
}

export const Roles = Reflector.createDecorator<string[]>();
export const Public = Reflector.createDecorator<boolean>({ transform: () => true });
export const LegacyRoles = (...roles: string[]) => SetMetadata("roles", roles);

@UseGuards(AuthGuard, RolesGuard)
@Roles(["admin"])

@Module({ providers: [{ provide: APP_GUARD, useClass: AuthGuard }, { provide: APP_GUARD, useClass: RolesGuard }] })

app.useGlobalGuards(new SimpleGuard());

throw new UnauthorizedException();
throw new ForbiddenException("Only owners can edit");
```

Порядок: middleware → **guards** (global `APP_GUARD` → `useGlobalGuards` → controller → method) → interceptors → pipes → handler.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що надрукує програма?

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, UseGuards } from "@nestjs/common";

@Injectable()
class ClosedGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    console.log("guard");
    return false;
  }
}

@Controller("shop")
class ShopController {
  @Get("open")
  open() {
    return "welcome";
  }

  @Get("closed")
  @UseGuards(ClosedGuard)
  closed() {
    console.log("handler");
    return "never";
  }
}

@Module({ controllers: [ShopController] })
class AppModule {}
```

```http
GET /shop/open
GET /shop/closed
```

**2.** Що поверне сервер? Guard кидає звичайну помилку JavaScript.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, UseGuards } from "@nestjs/common";

@Injectable()
class BrokenGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    throw new Error("db is down");
  }
}

@Controller()
@UseGuards(BrokenGuard)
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

**3.** Що поверне сервер? Guard кидає `HttpException` з власним тілом.

```ts
import { CanActivate, Controller, ExecutionContext, Get, HttpException, HttpStatus, Injectable, Module, UseGuards } from "@nestjs/common";

@Injectable()
class SubscriptionGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    throw new HttpException({ code: "SUBSCRIPTION_EXPIRED", renewUrl: "/billing" }, HttpStatus.PAYMENT_REQUIRED);
  }
}

@Controller("premium")
@UseGuards(SubscriptionGuard)
class PremiumController {
  @Get()
  get() {
    return "content";
  }
}

@Module({ controllers: [PremiumController] })
class AppModule {}
```

```http
GET /premium
```

**4.** Що надрукує програма? Guard повертає `Promise`.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, UseGuards } from "@nestjs/common";
import type { Request } from "express";

@Injectable()
class SlowGuard implements CanActivate {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    console.log("guard start", req.url);
    await new Promise((resolve) => setTimeout(resolve, 20));
    console.log("guard end", req.url);
    return req.url !== "/b";
  }
}

@Controller()
@UseGuards(SlowGuard)
class AppController {
  @Get("a")
  a() {
    console.log("handler a");
    return "a";
  }
  @Get("b")
  b() {
    console.log("handler b");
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

**5.** Що надрукує програма? Запит до неіснуючого маршруту.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";

@Injectable()
class LogGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    console.log("guard");
    return true;
  }
}

@Controller()
class AppController {
  @Get("exists")
  get() {
    return "ok";
  }
}

@Module({ controllers: [AppController], providers: [{ provide: APP_GUARD, useClass: LogGuard }] })
class AppModule {}
```

```http
GET /exists
GET /missing
```

**6.** Що надрукує програма? Guard бачить тіло POST-запиту.

```ts
import { Body, CanActivate, Controller, ExecutionContext, Injectable, Module, Post, UseGuards } from "@nestjs/common";
import type { Request } from "express";

@Injectable()
class NoAdminFlagGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    console.log("guard body:", req.body);
    return req.body?.isAdmin !== true;
  }
}

@Controller("users")
class UsersController {
  @Post()
  @UseGuards(NoAdminFlagGuard)
  create(@Body() body: { name: string }) {
    return { created: body.name };
  }
}

@Module({ controllers: [UsersController] })
class AppModule {}
```

```http
POST /users {"name":"Ann"}
POST /users {"name":"Eve","isAdmin":true}
```

**7.** Що поверне сервер? Тіло невалідне, і guard теж відмовляє.

```ts
import { Body, CanActivate, Controller, ExecutionContext, Injectable, Module, Post, UseGuards, ValidationPipe } from "@nestjs/common";
import { IsString, MinLength } from "class-validator";

class CreatePostDto {
  @IsString()
  @MinLength(3)
  title: string;
}

@Injectable()
class DenyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    return false;
  }
}

@Controller("posts")
class PostsController {
  @Post()
  @UseGuards(DenyGuard)
  create(@Body(new ValidationPipe()) dto: CreatePostDto) {
    return dto;
  }
}

@Module({ controllers: [PostsController] })
class AppModule {}
```

```http
POST /posts {"title":1}
```

**8.** Що надрукує програма? Guard читає параметр маршруту, для якого в обробнику стоїть `ParseIntPipe`.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, Param, ParseIntPipe, UseGuards } from "@nestjs/common";
import type { Request } from "express";

@Injectable()
class EvenIdGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const id = String(context.switchToHttp().getRequest<Request>().params.id);
    console.log(typeof id, id + 1);
    return Number(id) % 2 === 0;
  }
}

@Controller("items")
class ItemsController {
  @Get(":id")
  @UseGuards(EvenIdGuard)
  findOne(@Param("id", ParseIntPipe) id: number) {
    console.log(typeof id, id + 1);
    return { id };
  }
}

@Module({ controllers: [ItemsController] })
class AppModule {}
```

```http
GET /items/4
GET /items/5
```

**9.** Що станеться при компіляції?

```ts
import { CanActivate, ExecutionContext, Injectable } from "@nestjs/common";

type User = { id: number };

@Injectable()
class UserGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const user: User | undefined = context.switchToHttp().getRequest().user;
    return user;
  }
}
```

**10.** Чому для авторизації в Nest беруть guard, а не middleware, якщо обидва виконуються до обробника і обидва можуть відхилити запит?

### Рівень 2. Прив'язування і порядок

**11.** Що надрукує програма? Той самий guard стоїть на контролері і на методі.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, UseGuards } from "@nestjs/common";

let calls = 0;

@Injectable()
class CountGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    calls++;
    return true;
  }
}

@Controller()
@UseGuards(CountGuard)
class AppController {
  @Get()
  @UseGuards(CountGuard)
  get() {
    return { calls };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /
GET /
```

**12.** Що надрукує програма? Два `APP_GUARD`: один у кореневому модулі, другий в імпортованому.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";

@Injectable()
class RootGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    console.log("root guard");
    return true;
  }
}

@Injectable()
class FeatureGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    console.log("feature guard");
    return true;
  }
}

@Controller()
class AppController {
  @Get()
  get() {
    return "ok";
  }
}

@Module({ providers: [{ provide: APP_GUARD, useClass: FeatureGuard }] })
class FeatureModule {}

@Module({
  imports: [FeatureModule],
  controllers: [AppController],
  providers: [{ provide: APP_GUARD, useClass: RootGuard }],
})
class AppModule {}
```

```http
GET /
```

**13.** Що надрукує програма? Guards асинхронні, з різною тривалістю.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, UseGuards } from "@nestjs/common";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

@Injectable()
class SlowGuard implements CanActivate {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    console.log("slow start");
    await sleep(30);
    console.log("slow end");
    return true;
  }
}

@Injectable()
class FastGuard implements CanActivate {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    console.log("fast start");
    await sleep(5);
    console.log("fast end");
    return true;
  }
}

@Controller()
class AppController {
  @Get()
  @UseGuards(SlowGuard, FastGuard)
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

**14.** Що надрукує програма? Guard передано екземпляром і класом.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, UseGuards } from "@nestjs/common";

@Injectable()
class Config {
  readonly mode = "strict";
}

@Injectable()
class ModeGuard implements CanActivate {
  constructor(private readonly config: Config) {}
  canActivate(context: ExecutionContext): boolean {
    console.log("mode:", this.config?.mode);
    return true;
  }
}

@Controller()
class AppController {
  @Get("class")
  @UseGuards(ModeGuard)
  byClass() {
    return "ok";
  }

  @Get("instance")
  @UseGuards(new ModeGuard(undefined as unknown as Config))
  byInstance() {
    return "ok";
  }
}

@Module({ controllers: [AppController], providers: [Config] })
class AppModule {}
```

```http
GET /class
GET /instance
```

**15.** Що надрукує програма? Глобальний guard через `useGlobalGuards` залежить від `Reflector`.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module } from "@nestjs/common";
import { NestFactory, Reflector } from "@nestjs/core";

const Roles = Reflector.createDecorator<string[]>();

@Injectable()
class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.get(Roles, context.getHandler());
    console.log("roles:", roles);
    return true;
  }
}

@Controller()
class AppController {
  @Get()
  @Roles(["admin"])
  get() {
    return "ok";
  }
}

@Module({ controllers: [AppController] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
app.useGlobalGuards(new (RolesGuard as unknown as new () => RolesGuard)());
await app.listen(3000);
```

```http
GET /
```

**16.** Що надрукує програма? Скільки екземплярів guard створює Nest?

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, UseGuards } from "@nestjs/common";

let created = 0;

@Injectable()
class CountGuard implements CanActivate {
  readonly n = ++created;
  canActivate(context: ExecutionContext): boolean {
    console.log("guard #" + this.n, context.getClass().name);
    return true;
  }
}

@Controller("a")
@UseGuards(CountGuard)
class AController {
  @Get()
  get() {
    return "a";
  }
}

@Controller("b")
@UseGuards(CountGuard)
class BController {
  @Get()
  get() {
    return "b";
  }
}

@Controller("c")
@UseGuards(CountGuard)
class CController {
  @Get()
  get() {
    return { created };
  }
}

@Module({ controllers: [CController] })
class OtherModule {}

@Module({ imports: [OtherModule], controllers: [AController, BController] })
class AppModule {}
```

```http
GET /a
GET /b
GET /c
GET /a
```

**17.** Що поверне сервер? Guard у WebSocket-стилі перевіряє тип контексту.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, UseGuards } from "@nestjs/common";

@Injectable()
class WsOnlyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    console.log("type:", context.getType());
    return context.getType() === "ws";
  }
}

@Controller()
@UseGuards(WsOnlyGuard)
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

**18.** Що надрукує програма? Guards глобальні, контролера і методу, а відмовляє глобальний.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, UseGuards } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import type { Request } from "express";

@Injectable()
class MaintenanceGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const maintenance = context.switchToHttp().getRequest<Request>().headers["x-maintenance"] === "on";
    console.log("maintenance:", maintenance);
    return !maintenance;
  }
}

@Injectable()
class ExpensiveGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    console.log("expensive check");
    return true;
  }
}

@Controller("data")
@UseGuards(ExpensiveGuard)
class DataController {
  @Get()
  get() {
    return "data";
  }
}

@Module({ controllers: [DataController], providers: [{ provide: APP_GUARD, useClass: MaintenanceGuard }] })
class AppModule {}
```

```http
GET /data
GET /data
x-maintenance: on
```

**19.** Чим `app.useGlobalGuards(new AuthGuard())` відрізняється від `{ provide: APP_GUARD, useClass: AuthGuard }`? Що обрати в застосунку і чому?

**20.** Чому порядок guards важливий не лише для коректності, а й для продуктивності? Як його контролювати?

### Рівень 3. Метадані і Reflector

**21.** Що надрукує програма? Метадані поставлено на клас, а guard читає лише обробник.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, UseGuards } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";

const Roles = Reflector.createDecorator<string[]>();

@Injectable()
class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.get(Roles, context.getHandler());
    if (!roles) {
      return true;
    }
    const role = context.switchToHttp().getRequest<Request>().headers["x-role"];
    return roles.includes(String(role));
  }
}

@Controller("admin")
@Roles(["admin"])
@UseGuards(RolesGuard)
class AdminController {
  @Get("users")
  users() {
    return ["Ann", "Bob"];
  }

  @Get("logs")
  @Roles(["admin"])
  logs() {
    return ["boot"];
  }
}

@Module({ controllers: [AdminController] })
class AppModule {}
```

```http
GET /admin/users
x-role: guest
GET /admin/logs
x-role: guest
```

**22.** Що надрукує програма? Помилка в рядковому ключі метаданих.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, SetMetadata, UseGuards } from "@nestjs/common";
import { Reflector } from "@nestjs/core";

const Roles = (...roles: string[]) => SetMetadata("roles", roles);

@Injectable()
class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.get<string[]>("role", context.getHandler());
    console.log("required:", roles);
    return !roles || roles.includes("guest");
  }
}

@Controller()
@UseGuards(RolesGuard)
class AppController {
  @Get("danger")
  @Roles("admin")
  danger() {
    return "deleted everything";
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /danger
```

**23.** Що станеться при компіляції?

```ts
import { Controller, Get } from "@nestjs/common";
import { Reflector } from "@nestjs/core";

const Roles = Reflector.createDecorator<string[]>();

@Controller()
class AppController {
  @Get()
  @Roles("admin")
  get() {
    return "ok";
  }
}
```

**24.** Що надрукує програма? Декоратор з `transform` і `key`.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, UseGuards } from "@nestjs/common";
import { Reflector } from "@nestjs/core";

const Scopes = Reflector.createDecorator<string, string[]>({
  key: "scopes",
  transform: (value) => value.split(" ").filter(Boolean),
});

@Injectable()
class ScopesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(context: ExecutionContext): boolean {
    console.log(this.reflector.get(Scopes, context.getHandler()));
    console.log(this.reflector.get("scopes", context.getHandler()));
    console.log(Scopes.KEY);
    return true;
  }
}

@Controller()
@UseGuards(ScopesGuard)
class AppController {
  @Get()
  @Scopes("orders:read  orders:write")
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

**25.** Що надрукує програма? `getAllAndOverride` з `@Public()` на класі.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, UnauthorizedException } from "@nestjs/common";
import { APP_GUARD, Reflector } from "@nestjs/core";
import type { Request } from "express";

const Public = Reflector.createDecorator<boolean>({ transform: () => true });

@Injectable()
class AuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride(Public, [context.getHandler(), context.getClass()]);
    if (isPublic) {
      return true;
    }
    if (!context.switchToHttp().getRequest<Request>().headers.authorization) {
      throw new UnauthorizedException();
    }
    return true;
  }
}

@Controller("docs")
@Public()
class DocsController {
  @Get()
  index() {
    return "docs";
  }
}

@Controller("account")
class AccountController {
  @Get()
  me() {
    return "me";
  }

  @Get("signup")
  @Public()
  signup() {
    return "signup form";
  }
}

@Module({ controllers: [DocsController, AccountController], providers: [{ provide: APP_GUARD, useClass: AuthGuard }] })
class AppModule {}
```

```http
GET /docs
GET /account
GET /account/signup
```

**26.** Що надрукує програма? `getAllAndOverride` і `false` на методі.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, SetMetadata, UseGuards } from "@nestjs/common";
import { Reflector } from "@nestjs/core";

const Cached = (enabled: boolean) => SetMetadata("cached", enabled);

@Injectable()
class ShowGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    console.log(context.getHandler().name, this.reflector.getAllAndOverride<boolean>("cached", targets), this.reflector.getAllAndMerge<boolean[]>("cached", targets));
    return true;
  }
}

@Controller()
@Cached(true)
@UseGuards(ShowGuard)
class AppController {
  @Get("a")
  a() {
    return "a";
  }

  @Get("b")
  @Cached(false)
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

**27.** Що надрукує програма? `getAllAndMerge` для об'єктів.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, UseGuards } from "@nestjs/common";
import { Reflector } from "@nestjs/core";

const Limits = Reflector.createDecorator<Record<string, number>>();

@Injectable()
class ShowGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(context: ExecutionContext): boolean {
    console.log(this.reflector.getAllAndMerge(Limits, [context.getHandler(), context.getClass()]));
    return true;
  }
}

@Controller()
@Limits({ perMinute: 60, burst: 10 })
@UseGuards(ShowGuard)
class AppController {
  @Get()
  @Limits({ perMinute: 5 })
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

**28.** Що надрукує програма? Guard на контролері-нащадку.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, UseGuards } from "@nestjs/common";
import { Reflector } from "@nestjs/core";

const Roles = Reflector.createDecorator<string[]>();

@Injectable()
class ShowGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(context: ExecutionContext): boolean {
    console.log(context.getClass().name, context.getHandler().name, this.reflector.getAllAndOverride(Roles, [context.getHandler(), context.getClass()]));
    return true;
  }
}

@UseGuards(ShowGuard)
@Roles(["user"])
class BaseController {
  @Get()
  @Roles(["admin"])
  list() {
    return "list";
  }
}

@Controller("users")
class UsersController extends BaseController {}

@Controller("teams")
@Roles(["manager"])
class TeamsController extends BaseController {}

@Module({ controllers: [UsersController, TeamsController] })
class AppModule {}
```

```http
GET /users
GET /teams
```

**29.** Що поверне `reflector.get(Roles, context.getClass())` і чому `getHandler()` повертає саме функцію, а не її назву? Навіщо Nest дає обидві цілі?

### Рівень 4. DI, винятки і контекст

**30.** Що поверне сервер? Фільтр на контролері і виняток з guard.

```ts
import { ArgumentsHost, CanActivate, Catch, Controller, ExceptionFilter, ExecutionContext, ForbiddenException, Get, Injectable, Module, UseFilters, UseGuards } from "@nestjs/common";
import type { Response } from "express";

@Catch(ForbiddenException)
class ForbiddenToNotFoundFilter implements ExceptionFilter {
  catch(exception: ForbiddenException, host: ArgumentsHost) {
    host.switchToHttp().getResponse<Response>().status(404).json({ message: "Not here" });
  }
}

@Injectable()
class HiddenGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    return false;
  }
}

@Controller("secret")
@UseFilters(ForbiddenToNotFoundFilter)
@UseGuards(HiddenGuard)
class SecretController {
  @Get()
  get() {
    return "secret";
  }
}

@Module({ controllers: [SecretController] })
class AppModule {}
```

```http
GET /secret
```

**31.** Що поверне сервер? Guard встановлює заголовок відповіді і відмовляє.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, UseGuards } from "@nestjs/common";
import type { Response } from "express";

@Injectable()
class HintGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    context.switchToHttp().getResponse<Response>().setHeader("x-required-plan", "pro");
    return false;
  }
}

@Controller("export")
@UseGuards(HintGuard)
class ExportController {
  @Get()
  get() {
    return "csv";
  }
}

@Module({ controllers: [ExportController] })
class AppModule {}
```

```http
GET /export #h=x-required-plan
```

**32.** Що надрукує програма? Guard кладе користувача в запит, а обробник читає його через власний декоратор параметра.

```ts
import { CanActivate, Controller, createParamDecorator, ExecutionContext, Get, Injectable, Module, UseGuards } from "@nestjs/common";
import type { Request } from "express";

type User = { id: number; name: string };

const CurrentUser = createParamDecorator((field: keyof User | undefined, ctx: ExecutionContext) => {
  const user = ctx.switchToHttp().getRequest<Request & { user: User }>().user;
  return field ? user[field] : user;
});

@Injectable()
class FakeAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request & { user?: User }>();
    req.user = { id: 7, name: "Ann" };
    return true;
  }
}

@Controller("me")
@UseGuards(FakeAuthGuard)
class MeController {
  @Get()
  me(@CurrentUser() user: User, @CurrentUser("name") name: string) {
    return { user, name };
  }
}

@Module({ controllers: [MeController] })
class AppModule {}
```

```http
GET /me
```

**33.** Що надрукує програма? `Observable`, що випускає кілька значень.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, UseGuards } from "@nestjs/common";
import { Observable, of, tap } from "rxjs";

@Injectable()
class ManyGuard implements CanActivate {
  canActivate(context: ExecutionContext): Observable<boolean> {
    return of(true, false, false).pipe(tap((v) => console.log("emit", v)));
  }
}

@Controller()
@UseGuards(ManyGuard)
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

**34.** Що поверне сервер? `Observable` завершується, нічого не випустивши.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, UseGuards } from "@nestjs/common";
import { EMPTY, Observable } from "rxjs";

@Injectable()
class EmptyGuard implements CanActivate {
  canActivate(context: ExecutionContext): Observable<boolean> {
    return EMPTY;
  }
}

@Controller()
@UseGuards(EmptyGuard)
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

**35.** Що поверне сервер? Guard через приведення типу повертає не `boolean`.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, UseGuards } from "@nestjs/common";
import type { Request } from "express";

@Injectable()
class LooseGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const header = context.switchToHttp().getRequest<Request>().headers["x-allow"];
    return header as unknown as boolean;
  }
}

@Controller()
@UseGuards(LooseGuard)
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
GET /
x-allow: no
GET /
x-allow: 0
```

**36.** Що поверне сервер? Guard повертає відхилений `Promise` з `HttpException`.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, ServiceUnavailableException, UseGuards } from "@nestjs/common";

@Injectable()
class UpstreamGuard implements CanActivate {
  canActivate(context: ExecutionContext): Promise<boolean> {
    return Promise.reject(new ServiceUnavailableException("Auth server is unavailable"));
  }
}

@Controller()
@UseGuards(UpstreamGuard)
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

**37.** Що надрукує програма? Guard зі станом у полі класу.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, Req, UseGuards } from "@nestjs/common";
import type { Request } from "express";

@Injectable()
class StatefulGuard implements CanActivate {
  private user?: string;

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request & { user?: string }>();
    this.user = String(req.headers["x-user"]);
    await new Promise((resolve) => setTimeout(resolve, req.headers["x-user"] === "ann" ? 30 : 5));
    req.user = this.user;
    return true;
  }
}

@Controller("me")
@UseGuards(StatefulGuard)
class MeController {
  @Get()
  me(@Req() req: Request & { user?: string }) {
    return { user: req.user };
  }
}

@Module({ controllers: [MeController] })
class AppModule {}
```

```http
GET /me
x-user: ann
GET /me
x-user: bob
```

**38.** Що надрукує програма? Guard з `Scope.REQUEST`.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, Scope, UseGuards } from "@nestjs/common";

let created = 0;

@Injectable({ scope: Scope.REQUEST })
class PerRequestGuard implements CanActivate {
  readonly n = ++created;
  canActivate(context: ExecutionContext): boolean {
    console.log("guard #" + this.n);
    return true;
  }
}

@Controller()
@UseGuards(PerRequestGuard)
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

**39.** Що надрукує програма? Guard впроваджує сервіс через експорт іншого модуля.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, UseGuards } from "@nestjs/common";
import type { Request } from "express";

@Injectable()
class BansService {
  private readonly banned = new Set(["eve"]);
  isBanned(user: string) {
    return this.banned.has(user);
  }
}

@Module({ providers: [BansService], exports: [BansService] })
class BansModule {}

@Injectable()
class NotBannedGuard implements CanActivate {
  constructor(private readonly bans: BansService) {}
  canActivate(context: ExecutionContext): boolean {
    const user = String(context.switchToHttp().getRequest<Request>().headers["x-user"]);
    return !this.bans.isBanned(user);
  }
}

@Controller("comments")
@UseGuards(NotBannedGuard)
class CommentsController {
  @Get()
  list() {
    return ["nice post"];
  }
}

@Module({ imports: [BansModule], controllers: [CommentsController] })
class CommentsModule {}

@Module({ imports: [CommentsModule] })
class AppModule {}
```

```http
GET /comments
x-user: ann
GET /comments
x-user: eve
```

**40.** Guard відмовив з 403. Як зробити, щоб клієнт отримав `{"error":"ACCESS_DENIED","reason":"role admin required"}` з кодом 403, не змінюючи інших guards застосунку? Назвіть два способи.

### Рівень 5. Практика

**41.** Напишіть `OwnerGuard` для `PUT /posts/:id`: пости зберігаються в `PostsService` (`{ 1: { authorId: "ann" }, 2: { authorId: "bob" } }`), користувач — у заголовку `x-user`. Немає поста — 404, чужий пост — 403 з повідомленням `"Only the author can edit this post"`, свій — обробник повертає `{ updated: id }`.

**42.** Напишіть глобальний `ApiKeyGuard` (через `APP_GUARD`), який вимагає заголовок `x-api-key: k-123` і без нього кидає 401, та декоратор `@Public()`, що відкриває маршрут або весь контролер. Контролер `StatusController` (`GET /status` → `"ok"`) — публічний повністю; `ReportsController` має закритий `GET /reports` → `["r1"]` і публічний `GET /reports/sample` → `["demo"]`.

**43.** Напишіть `PermissionsGuard` і декоратор `@Permissions(...perms)`, де дозволи з класу і методу **накопичуються**: щоб пройти, користувач (дозволи в заголовку `x-perms` через кому) має мати всі. Контролер `@Permissions("invoices:read")` з методами `GET /invoices` → `"list"` і `DELETE /invoices/:id` з `@Permissions("invoices:delete")` → `"deleted"`.

**44.** Напишіть фабрику guards `RoleGuard(role)` (mixin), яку використовують як `@UseGuards(RoleGuard("admin"))`, і яка при цьому отримує через DI `UsersService` з методом `rolesOf(name)` (`ann` → `["admin"]`, `bob` → `["user"]`). Користувач — у заголовку `x-user`. Маршрут `GET /admin` → `"panel"`.

**45.** Напишіть `TenantGuard`: заголовок `x-tenant` має бути одним із дозволених (`acme`, `globex`) у `TenantsService`; невідомий або відсутній тенант — 403 з повідомленням `"Unknown tenant"`. Guard кладе тенант у `req.tenant`, а обробник `GET /projects` повертає `{ tenant, projects: [...] }`, де проєкти беруться з об'єкта `{ acme: ["rocket"], globex: ["dome"] }`.

**46.** Напишіть `QuotaGuard`, що дозволяє кожному користувачу (заголовок `x-user`) не більше двох запитів; третій і далі отримують 429 з повідомленням `"Quota exceeded"`. Лічильники зберігайте в окремому `QuotaService`, а не в guard. Маршрут `GET /search` → `"results"`.

**47.** Напишіть `ScopesGuard` і декоратор `@RequireScopes("a", "b")` на основі `SetMetadata` з варіативними аргументами. Scopes користувача приходять у заголовку `x-scopes` через пробіл; потрібен **хоча б один** зі списку. Маршрут `GET /orders` вимагає `orders:read` або `orders:admin` і повертає `[]`.

**48.** Напишіть глобальний `MaintenanceGuard`, який читає прапорець з провайдера `MaintenanceState` (поле `enabled`) і, коли режим увімкнено, кидає 503 з повідомленням `"Maintenance in progress"` для всіх маршрутів, крім позначених `@AllowDuringMaintenance()`. Маршрути: `POST /maintenance/on` (дозволений під час обслуговування, вмикає режим) → `"enabled"`, `GET /catalog` → `["book"]`, `GET /health` (дозволений) → `"up"`.

**49.** Ви проєктуєте авторизацію для API з трьома видами маршрутів: публічні (`/health`, `/login`), для будь-якого автентифікованого користувача і для певних ролей. Опишіть, які guards і декоратори створите, як і в якому порядку їх зареєструєте і чому.

**50.** Як протестувати `RolesGuard` юніт-тестом без запуску HTTP-сервера? Що саме треба підробити?

### Відповіді

1. Результат:

   ```text
   GET /shop/open
   → 200 welcome
   GET /shop/closed
   ▶ guard
   → 403 {"message":"Forbidden resource","error":"Forbidden","statusCode":403}
   ```

2. Результат:

   ```text
   GET /
   → 500 {"statusCode":500,"message":"Internal server error"}
   ```
   Шар винятків перетворює на відповідь лише `HttpException`; усе інше — 500 «Internal server error» (а повідомлення «db is down» Nest пише в лог, не клієнту).

3. Результат:

   ```text
   GET /premium
   → 402 {"code":"SUBSCRIPTION_EXPIRED","renewUrl":"/billing"}
   ```

4. Результат:

   ```text
   GET /a
   ▶ guard start /a
   ▶ guard end /a
   ▶ handler a
   → 200 a
   GET /b
   ▶ guard start /b
   ▶ guard end /b
   → 403 {"message":"Forbidden resource","error":"Forbidden","statusCode":403}
   ```

5. Результат:

   ```text
   GET /exists
   ▶ guard
   → 200 ok
   GET /missing
   → 404 {"message":"Cannot GET /missing","error":"Not Found","statusCode":404}
   ```
   Guards прив'язані до обробників маршрутів. Для шляху без обробника Nest одразу віддає 404 — навіть глобальний guard не запускається. Middleware, на відміну від guards, на такий запит спрацювало б.

6. Результат:

   ```text
   POST /users {"name":"Ann"}
   ▶ guard body: { name: 'Ann' }
   → 201 {"created":"Ann"}
   POST /users {"name":"Eve","isAdmin":true}
   ▶ guard body: { name: 'Eve', isAdmin: true }
   → 403 {"message":"Forbidden resource","error":"Forbidden","statusCode":403}
   ```
   В Express тіло розбирає вбудоване middleware `body-parser`, а guards виконуються після всіх middleware — тому `req.body` уже готовий. Але це сирий JSON: ні DTO-класу, ні валідації ще не було.

7. Результат:

   ```text
   POST /posts {"title":1}
   → 403 {"message":"Forbidden resource","error":"Forbidden","statusCode":403}
   ```

8. Результат:

   ```text
   GET /items/4
   ▶ string 41
   ▶ number 5
   → 200 {"id":4}
   GET /items/5
   ▶ string 51
   → 403 {"message":"Forbidden resource","error":"Forbidden","statusCode":403}
   ```

9. `✗ рядок 7, TS2416: Property 'canActivate' in type 'UserGuard' is not assignable to the same property in base type 'CanActivate'.`. `canActivate` має повертати `boolean | Promise<boolean> | Observable<boolean>`, а тут виведений тип — `User | undefined`, тож клас не відповідає інтерфейсу. Правильно — `return !!user` або `return user !== undefined`.

10. Middleware не знає, який обробник буде викликано: у нього немає `ExecutionContext`, тож не можна прочитати метадані `@Roles()`/`@Public()` методу чи контролера, і правила доводиться прив'язувати до шляхів, дублюючи маршрутизацію. Guard отримує `getHandler()` і `getClass()`, читає декоратори через `Reflector` і реалізує декларативну політику прямо біля обробника. До того ж guard працює однаково для HTTP, WebSocket і мікросервісів, його винятки проходять через фільтри контролера, а middleware — лише HTTP і лише глобальні фільтри. Middleware при цьому лишається добрим місцем для підготовки даних (розібрати cookie, створити контекст запиту).

11. Результат:

   ```text
   GET /
   → 200 {"calls":2}
   GET /
   → 200 {"calls":4}
   ```
   Nest не прибирає дублікати: guards контролера й методу просто склеюються в один список, тому той самий guard виконується двічі на кожен запит.

12. Результат:

   ```text
   GET /
   ▶ root guard
   ▶ feature guard
   → 200 ok
   ```

13. Результат:

   ```text
   GET /
   ▶ slow start
   ▶ slow end
   ▶ fast start
   ▶ fast end
   → 200 ok
   ```
   Guards виконуються послідовно: наступний стартує лише після того, як попередній повернув `true`. Це дає коротке замикання (після `false` решта не запускаються), але й означає, що повільні перевірки додаються одна до одної — дешеві варто ставити першими.

14. Результат:

   ```text
   GET /class
   ▶ mode: strict
   → 200 ok
   GET /instance
   ▶ mode: undefined
   → 200 ok
   ```

15. Результат:

   ```text
   GET /
   → 500 {"statusCode":500,"message":"Internal server error"}
   ```
   Екземпляр створено поза контейнером, тож `this.reflector` — `undefined`, і виклик `get` кидає `TypeError`, який стає 500. Робочі варіанти: `app.useGlobalGuards(new RolesGuard(app.get(Reflector)))` або (краще) `{ provide: APP_GUARD, useClass: RolesGuard }` у модулі.

16. Результат:

   ```text
   GET /a
   ▶ guard #1 AController
   → 200 a
   GET /b
   ▶ guard #1 BController
   → 200 b
   GET /c
   ▶ guard #2 CController
   → 200 {"created":2}
   GET /a
   ▶ guard #1 AController
   → 200 a
   ```

17. Результат:

   ```text
   GET /
   ▶ type: http
   → 403 {"message":"Forbidden resource","error":"Forbidden","statusCode":403}
   ```

18. Результат:

   ```text
   GET /data
   ▶ maintenance: false
   ▶ expensive check
   → 200 data
   GET /data
   x-maintenance: on
   ▶ maintenance: true
   → 403 {"message":"Forbidden resource","error":"Forbidden","statusCode":403}
   ```

19. `useGlobalGuards` приймає готові екземпляри, створені поза контейнером: guard не отримує DI (ні `Reflector`, ні сервісів, ні конфігурації), а залежності доводиться передавати вручну, наприклад `app.get(Reflector)`. Він налаштовується в `main.ts`, тож у тестах з `Test.createTestingModule` його треба не забути підключити окремо. `APP_GUARD` — провайдер модуля: guard створює контейнер з DI модуля, де його оголошено, а діє він глобально; таких реєстрацій може бути кілька, у порядку оголошення, і вони виконуються раніше за guards з `useGlobalGuards` (ті дописуються в кінець списку глобальних після `NestFactory.create()`). У застосунку зазвичай обирають `APP_GUARD`: він отримує залежності, автоматично потрапляє в тестові модулі, що імпортують цей модуль, і тримає політику доступу поруч з кодом автентифікації.

20. Guards виконуються послідовно, і перший `false` чи виняток зупиняє ланцюг. Якщо дорогий guard (запит у БД, виклик зовнішнього сервісу) стоїть першим, він виконується навіть для запитів, які дешевий guard (немає токена, режим обслуговування) все одно відхилив би. Тому дешеві й загальні перевірки ставлять раніше: спершу `APP_GUARD` у порядку реєстрації, потім `useGlobalGuards`, потім guards контролера, потім методу; усередині `@UseGuards(A, B)` — зліва направо. Від коректності порядок теж залежить: `RolesGuard` має йти після guard, який кладе `req.user`.

21. Результат:

   ```text
   GET /admin/users
   x-role: guest
   → 200 ["Ann","Bob"]
   GET /admin/logs
   x-role: guest
   → 403 {"message":"Forbidden resource","error":"Forbidden","statusCode":403}
   ```
   `reflector.get(Roles, context.getHandler())` дивиться лише на метод, тому `users()` без власного `@Roles` вважається відкритим, хоча на контролері стоїть `@Roles(["admin"])`. Це тиха діра в безпеці; правильно читати `getAllAndOverride(Roles, [context.getHandler(), context.getClass()])`.

22. Результат:

   ```text
   GET /danger
   ▶ required: undefined
   → 200 deleted everything
   ```
   `SetMetadata` пише під ключем `"roles"`, а guard читає `"role"` — значення немає, guard вважає маршрут відкритим. Компілятор цього не бачить. `Reflector.createDecorator` прибирає рядковий ключ: guard читає метадані за самим декоратором, і помилитися в назві неможливо.

23. `✗ рядок 9, TS2345: Argument of type 'string' is not assignable to parameter of type 'string[]'.`. Декоратор з `createDecorator<string[]>()` приймає саме `string[]`. Варіативний синтаксис `@Roles("admin", "editor")` дає лише `SetMetadata`-обгортка або `createDecorator` з `transform`.

24. Результат:

   ```text
   GET /
   ▶ [ 'orders:read', 'orders:write' ]
   ▶ [ 'orders:read', 'orders:write' ]
   ▶ scopes
   → 200 ok
   ```

25. Результат:

   ```text
   GET /docs
   → 200 docs
   GET /account
   → 401 {"message":"Unauthorized","statusCode":401}
   GET /account/signup
   → 200 signup form
   ```

26. Результат:

   ```text
   GET /a
   ▶ a true [ true ]
   → 200 a
   GET /b
   ▶ b false [ false, true ]
   → 200 b
   ```
   `getAllAndOverride` бере перше значення, яке не `undefined`, тому `false` з методу перекриває `true` з класу. `getAllAndMerge` для скалярів збирає їх у масив, а для масивів склеює.

27. Результат:

   ```text
   GET /
   ▶ { perMinute: 60, burst: 10 }
   → 200 ok
   ```
   Для об'єктів `getAllAndMerge` робить поверхневе злиття в порядку цілей, тож значення з **класу** (друга ціль) перезаписують однойменні поля методу: `perMinute: 5` загубилося. Якщо метод має перекривати клас, передайте цілі у зворотному порядку `[context.getClass(), context.getHandler()]` або злийте `get(...)` обох рівнів вручну.

28. Результат:

   ```text
   GET /users
   ▶ UsersController list [ 'admin' ]
   → 200 list
   GET /teams
   ▶ TeamsController list [ 'admin' ]
   → 200 list
   ```
   `@UseGuards` і метадані базового класу успадковуються: Nest знаходить їх через ланцюжок прототипів, тож обидва контролери отримали `ShowGuard`. Метод `list` теж успадкований разом зі своїм `@Roles(["admin"])`, а `getAllAndOverride` бере значення методу першим — тому `@Roles(["manager"])` на `TeamsController` нічого не змінив.

29. Декоратори TypeScript записують метадані на конкретний об'єкт: декоратор методу — на функцію `Controller.prototype.method`, декоратор класу — на сам клас. `Reflector` — тонка обгортка над `Reflect.getMetadata(key, target)`, тож йому потрібен саме цей об'єкт, а не рядок. `getHandler()` повертає функцію-обробник, `getClass()` — конструктор контролера; `reflector.get(Roles, context.getClass())` поверне ролі з декоратора на класі (або `undefined`). Обидві цілі потрібні, бо політику ставлять на двох рівнях: на весь контролер (`@Roles(["admin"])` для адмінки) і на окремий метод, який її уточнює чи скасовує (`@Public()`); `getAllAndOverride` і `getAllAndMerge` поєднують їх.

30. Результат:

   ```text
   GET /secret
   → 404 {"message":"Not here"}
   ```
   Відмова guard — це `ForbiddenException`, яку Nest кидає в тому самому контексті обробника, тож її бачать і фільтри методу та контролера, не лише глобальні. Прийом «403 → 404» приховує сам факт існування ресурсу від сторонніх.

31. Результат:

   ```text
   GET /export
   → 403 {"message":"Forbidden resource","error":"Forbidden","statusCode":403}
     x-required-plan: pro
   ```

32. Результат:

   ```text
   GET /me
   → 200 {"user":{"id":7,"name":"Ann"},"name":"Ann"}
   ```
   Декоратори параметрів обчислюються після guards (разом з pipes), тому все, що guard поклав у `req`, уже доступне. Це стандартна зв'язка: guard автентифікує, `@CurrentUser()` дістає результат.

33. Результат:

   ```text
   GET /
   ▶ emit true
   ▶ emit false
   ▶ emit false
   → 403 {"message":"Forbidden resource","error":"Forbidden","statusCode":403}
   ```
   Nest перетворює результат guard на Promise через `lastValueFrom`: він чекає `complete` і бере **останнє** значення. Тут це `false`, тож 403, хоча першим прийшло `true`. Якщо потрібне саме перше значення, додайте `take(1)` або `first()`.

34. Результат:

   ```text
   GET /
   → 500 {"statusCode":500,"message":"Internal server error"}
   ```
   `lastValueFrom` для потоку без жодного значення кидає `EmptyError` — це не `HttpException`, тож клієнт отримує 500. Порожній потік — типовий наслідок `filter(...)` чи `EMPTY` у `catchError`; у guards завершуйте ланцюжок `defaultIfEmpty(false)`.

35. Результат:

   ```text
   GET /
   → 403 {"message":"Forbidden resource","error":"Forbidden","statusCode":403}
   GET /
   x-allow: no
   → 200 ok
   GET /
   x-allow: 0
   → 200 ok
   ```
   Nest перевіряє результат на істинність (`if (result)`), а не на `=== true`. Заголовки — рядки, а будь-який непорожній рядок, зокрема `"no"` і `"0"`, істинний. Приведення `as unknown as boolean` сховало від компілятора саме ту помилку, яку він мав би знайти: порівнюйте явно (`header === "yes"`).

36. Результат:

   ```text
   GET /
   → 503 {"message":"Auth server is unavailable","error":"Service Unavailable","statusCode":503}
   ```

37. Результат:

   ```text
   GET /me
   x-user: ann
   → 200 {"user":"bob"}
   GET /me
   x-user: bob
   → 200 {"user":"bob"}
   ```
   Guard — синглтон, спільний для всіх запитів. Поки запит Ann чекав, запит Bob перезаписав `this.user`, і Ann отримала чужого користувача. Усе, що стосується конкретного запиту, зберігайте в локальних змінних або в `req`.

38. Результат:

   ```text
   GET /
   ▶ guard #1
   → 200 {"created":1}
   GET /
   ▶ guard #2
   → 200 {"created":2}
   ```

39. Результат:

   ```text
   GET /comments
   x-user: ann
   → 200 ["nice post"]
   GET /comments
   x-user: eve
   → 403 {"message":"Forbidden resource","error":"Forbidden","statusCode":403}
   ```

40. Перший — кидати виняток з потрібним тілом прямо з guard замість `return false`: `throw new ForbiddenException({ error: "ACCESS_DENIED", reason: "role admin required" })` — об'єкт, переданий у конструктор `HttpException`, стає тілом відповіді як є; так можна ще й підставити конкретну роль з метаданих. Другий — залишити `return false` і обробити `ForbiddenException` фільтром (`@Catch(ForbiddenException)`), прив'язаним до потрібного контролера чи методу через `@UseFilters`: відмова guard — звичайний виняток у контексті обробника, тож фільтри методу й контролера його бачать. Перший спосіб точніший (guard знає причину), другий — централізує формат помилок.

41. Один з розв'язків:

   ```ts
   import { CanActivate, Controller, ExecutionContext, ForbiddenException, Injectable, Module, NotFoundException, Param, ParseIntPipe, Put, UseGuards } from "@nestjs/common";
   import type { Request } from "express";
   
   @Injectable()
   class PostsService {
     private readonly posts = new Map<number, { authorId: string }>([
       [1, { authorId: "ann" }],
       [2, { authorId: "bob" }],
     ]);
     find(id: number) {
       return this.posts.get(id);
     }
   }
   
   @Injectable()
   class OwnerGuard implements CanActivate {
     constructor(private readonly posts: PostsService) {}
     canActivate(context: ExecutionContext): boolean {
       const req = context.switchToHttp().getRequest<Request>();
       const post = this.posts.find(Number(req.params.id));
       if (!post) {
         throw new NotFoundException();
       }
       if (post.authorId !== req.headers["x-user"]) {
         throw new ForbiddenException("Only the author can edit this post");
       }
       return true;
     }
   }
   
   @Controller("posts")
   class PostsController {
     @Put(":id")
     @UseGuards(OwnerGuard)
     update(@Param("id", ParseIntPipe) id: number) {
       return { updated: id };
     }
   }
   
   @Module({ controllers: [PostsController], providers: [PostsService] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   PUT /posts/9
   x-user: ann
   → 404 {"message":"Not Found","statusCode":404}
   PUT /posts/2
   x-user: ann
   → 403 {"message":"Only the author can edit this post","error":"Forbidden","statusCode":403}
   PUT /posts/1
   x-user: ann
   → 200 {"updated":1}
   ```

42. Один з розв'язків:

   ```ts
   import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, UnauthorizedException } from "@nestjs/common";
   import { APP_GUARD, Reflector } from "@nestjs/core";
   import type { Request } from "express";
   
   const Public = Reflector.createDecorator<boolean>({ transform: () => true });
   
   @Injectable()
   class ApiKeyGuard implements CanActivate {
     constructor(private readonly reflector: Reflector) {}
     canActivate(context: ExecutionContext): boolean {
       if (this.reflector.getAllAndOverride(Public, [context.getHandler(), context.getClass()])) {
         return true;
       }
       if (context.switchToHttp().getRequest<Request>().headers["x-api-key"] !== "k-123") {
         throw new UnauthorizedException("Invalid API key");
       }
       return true;
     }
   }
   
   @Controller("status")
   @Public()
   class StatusController {
     @Get()
     get() {
       return "ok";
     }
   }
   
   @Controller("reports")
   class ReportsController {
     @Get()
     list() {
       return ["r1"];
     }
   
     @Get("sample")
     @Public()
     sample() {
       return ["demo"];
     }
   }
   
   @Module({
     controllers: [StatusController, ReportsController],
     providers: [{ provide: APP_GUARD, useClass: ApiKeyGuard }],
   })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /status
   → 200 ok
   GET /reports
   → 401 {"message":"Invalid API key","error":"Unauthorized","statusCode":401}
   GET /reports
   x-api-key: k-123
   → 200 ["r1"]
   GET /reports/sample
   → 200 ["demo"]
   ```

43. Один з розв'язків:

   ```ts
   import { CanActivate, Controller, Delete, ExecutionContext, Get, Injectable, Module, UseGuards } from "@nestjs/common";
   import { Reflector } from "@nestjs/core";
   import type { Request } from "express";
   
   const Permissions = Reflector.createDecorator<string[], string[]>({ transform: (perms) => perms });
   
   @Injectable()
   class PermissionsGuard implements CanActivate {
     constructor(private readonly reflector: Reflector) {}
     canActivate(context: ExecutionContext): boolean {
       const required = this.reflector.getAllAndMerge(Permissions, [context.getHandler(), context.getClass()]);
       const owned = String(context.switchToHttp().getRequest<Request>().headers["x-perms"] ?? "").split(",");
       return required.every((perm) => owned.includes(perm));
     }
   }
   
   @Controller("invoices")
   @Permissions(["invoices:read"])
   @UseGuards(PermissionsGuard)
   class InvoicesController {
     @Get()
     list() {
       return "list";
     }
   
     @Delete(":id")
     @Permissions(["invoices:delete"])
     remove() {
       return "deleted";
     }
   }
   
   @Module({ controllers: [InvoicesController] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /invoices
   x-perms: invoices:read
   → 200 list
   DELETE /invoices/1
   x-perms: invoices:delete
   → 403 {"message":"Forbidden resource","error":"Forbidden","statusCode":403}
   DELETE /invoices/1
   x-perms: invoices:read,invoices:delete
   → 200 deleted
   ```
   `getAllAndMerge` склеює масиви з методу й класу, тож `DELETE` вимагає обидва дозволи. З `getAllAndOverride` дозвіл методу замінив би дозвіл класу.

44. Один з розв'язків:

   ```ts
   import { CanActivate, Controller, ExecutionContext, Get, Injectable, mixin, Module, Type, UseGuards } from "@nestjs/common";
   import type { Request } from "express";
   
   @Injectable()
   class UsersService {
     private readonly roles: Record<string, string[]> = { ann: ["admin"], bob: ["user"] };
     rolesOf(name: string) {
       return this.roles[name] ?? [];
     }
   }
   
   function RoleGuard(role: string): Type<CanActivate> {
     @Injectable()
     class RoleGuardMixin implements CanActivate {
       constructor(private readonly users: UsersService) {}
       canActivate(context: ExecutionContext): boolean {
         const name = String(context.switchToHttp().getRequest<Request>().headers["x-user"]);
         return this.users.rolesOf(name).includes(role);
       }
     }
     return mixin(RoleGuardMixin);
   }
   
   @Controller("admin")
   class AdminController {
     @Get()
     @UseGuards(RoleGuard("admin"))
     panel() {
       return "panel";
     }
   }
   
   @Module({ controllers: [AdminController], providers: [UsersService] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /admin
   x-user: bob
   → 403 {"message":"Forbidden resource","error":"Forbidden","statusCode":403}
   GET /admin
   x-user: ann
   → 200 panel
   ```
   `mixin()` дає кожному згенерованому класу унікальне ім'я, і Nest створює його як звичайний injectable з DI модуля. Без `mixin` усі класи з фабрики мали б однакову назву й токен, і guards з різними ролями плуталися б між собою.

45. Один з розв'язків:

   ```ts
   import { CanActivate, Controller, ExecutionContext, ForbiddenException, Get, Injectable, Module, Req, UseGuards } from "@nestjs/common";
   import type { Request } from "express";
   
   type TenantRequest = Request & { tenant?: string };
   
   @Injectable()
   class TenantsService {
     private readonly projects: Record<string, string[]> = { acme: ["rocket"], globex: ["dome"] };
     exists(tenant: string) {
       return tenant in this.projects;
     }
     projectsOf(tenant: string) {
       return this.projects[tenant];
     }
   }
   
   @Injectable()
   class TenantGuard implements CanActivate {
     constructor(private readonly tenants: TenantsService) {}
     canActivate(context: ExecutionContext): boolean {
       const req = context.switchToHttp().getRequest<TenantRequest>();
       const tenant = req.headers["x-tenant"];
       if (typeof tenant !== "string" || !this.tenants.exists(tenant)) {
         throw new ForbiddenException("Unknown tenant");
       }
       req.tenant = tenant;
       return true;
     }
   }
   
   @Controller("projects")
   @UseGuards(TenantGuard)
   class ProjectsController {
     constructor(private readonly tenants: TenantsService) {}
   
     @Get()
     list(@Req() req: TenantRequest) {
       const tenant = req.tenant!;
       return { tenant, projects: this.tenants.projectsOf(tenant) };
     }
   }
   
   @Module({ controllers: [ProjectsController], providers: [TenantsService] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /projects
   → 403 {"message":"Unknown tenant","error":"Forbidden","statusCode":403}
   GET /projects
   x-tenant: initech
   → 403 {"message":"Unknown tenant","error":"Forbidden","statusCode":403}
   GET /projects
   x-tenant: globex
   → 200 {"tenant":"globex","projects":["dome"]}
   ```

46. Один з розв'язків:

   ```ts
   import { CanActivate, Controller, ExecutionContext, Get, HttpException, HttpStatus, Injectable, Module, UseGuards } from "@nestjs/common";
   import type { Request } from "express";
   
   @Injectable()
   class QuotaService {
     private readonly used = new Map<string, number>();
     consume(user: string, limit: number) {
       const next = (this.used.get(user) ?? 0) + 1;
       this.used.set(user, next);
       return next <= limit;
     }
   }
   
   @Injectable()
   class QuotaGuard implements CanActivate {
     constructor(private readonly quota: QuotaService) {}
     canActivate(context: ExecutionContext): boolean {
       const user = String(context.switchToHttp().getRequest<Request>().headers["x-user"]);
       if (!this.quota.consume(user, 2)) {
         throw new HttpException("Quota exceeded", HttpStatus.TOO_MANY_REQUESTS);
       }
       return true;
     }
   }
   
   @Controller("search")
   @UseGuards(QuotaGuard)
   class SearchController {
     @Get()
     search() {
       return "results";
     }
   }
   
   @Module({ controllers: [SearchController], providers: [QuotaService] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /search
   x-user: ann
   → 200 results
   GET /search
   x-user: ann
   → 200 results
   GET /search
   x-user: ann
   → 429 {"statusCode":429,"message":"Quota exceeded"}
   GET /search
   x-user: bob
   → 200 results
   ```
   Для справжнього rate limiting беруть `@nestjs/throttler` ([caching-and-rate-limiting.md](caching-and-rate-limiting.md)): він рахує в часових вікнах і вміє зберігати лічильники в Redis для кількох інстансів.

47. Один з розв'язків:

   ```ts
   import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, SetMetadata, UseGuards } from "@nestjs/common";
   import { Reflector } from "@nestjs/core";
   import type { Request } from "express";
   
   const SCOPES_KEY = "scopes";
   const RequireScopes = (...scopes: string[]) => SetMetadata(SCOPES_KEY, scopes);
   
   @Injectable()
   class ScopesGuard implements CanActivate {
     constructor(private readonly reflector: Reflector) {}
     canActivate(context: ExecutionContext): boolean {
       const required = this.reflector.getAllAndOverride<string[] | undefined>(SCOPES_KEY, [context.getHandler(), context.getClass()]);
       if (!required?.length) {
         return true;
       }
       const owned = String(context.switchToHttp().getRequest<Request>().headers["x-scopes"] ?? "").split(" ");
       return required.some((scope) => owned.includes(scope));
     }
   }
   
   @Controller("orders")
   @UseGuards(ScopesGuard)
   class OrdersController {
     @Get()
     @RequireScopes("orders:read", "orders:admin")
     list() {
       return [];
     }
   }
   
   @Module({ controllers: [OrdersController] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /orders
   x-scopes: profile
   → 403 {"message":"Forbidden resource","error":"Forbidden","statusCode":403}
   GET /orders
   x-scopes: profile orders:admin
   → 200 []
   ```

48. Один з розв'язків:

   ```ts
   import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, Post, ServiceUnavailableException } from "@nestjs/common";
   import { APP_GUARD, Reflector } from "@nestjs/core";
   
   const AllowDuringMaintenance = Reflector.createDecorator<boolean>({ transform: () => true });
   
   @Injectable()
   class MaintenanceState {
     enabled = false;
   }
   
   @Injectable()
   class MaintenanceGuard implements CanActivate {
     constructor(
       private readonly reflector: Reflector,
       private readonly state: MaintenanceState,
     ) {}
     canActivate(context: ExecutionContext): boolean {
       if (!this.state.enabled) {
         return true;
       }
       if (this.reflector.getAllAndOverride(AllowDuringMaintenance, [context.getHandler(), context.getClass()])) {
         return true;
       }
       throw new ServiceUnavailableException("Maintenance in progress");
     }
   }
   
   @Controller()
   class AppController {
     constructor(private readonly state: MaintenanceState) {}
   
     @Post("maintenance/on")
     @AllowDuringMaintenance()
     enable() {
       this.state.enabled = true;
       return "enabled";
     }
   
     @Get("catalog")
     catalog() {
       return ["book"];
     }
   
     @Get("health")
     @AllowDuringMaintenance()
     health() {
       return "up";
     }
   }
   
   @Module({
     controllers: [AppController],
     providers: [MaintenanceState, { provide: APP_GUARD, useClass: MaintenanceGuard }],
   })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /catalog
   → 200 ["book"]
   POST /maintenance/on
   → 201 enabled
   GET /catalog
   → 503 {"message":"Maintenance in progress","error":"Service Unavailable","statusCode":503}
   GET /health
   → 200 up
   ```

49. Два глобальні guards через `APP_GUARD` у модулі автентифікації, у порядку: спершу `AuthGuard`, потім `RolesGuard`. `AuthGuard` читає `@Public()` через `reflector.getAllAndOverride(Public, [handler, class])` і для публічних маршрутів одразу повертає `true`; інакше дістає й перевіряє токен, кладе користувача в `req.user`, а при відсутньому чи невалідному токені кидає `UnauthorizedException` (401). `RolesGuard` читає `@Roles([...])` теж через `getAllAndOverride` (метод уточнює контролер); без метаданих пропускає, інакше перевіряє `req.user` і ролі, бракує — 403. Глобальна реєстрація робить безпеку «закритою за замовчуванням»: новий контролер не стане публічним через забутий декоратор. Через `APP_GUARD`, а не `useGlobalGuards`, — щоб guards отримали `Reflector` і сервіси з DI. Дешевий `AuthGuard` перший, бо без користувача перевіряти ролі безглуздо, а `RolesGuard` додатково перевіряє `!!user`, щоб не впасти, якщо маршрут позначено і `@Public()`, і `@Roles()`. Поверх цього — `@CurrentUser()` для доступу до користувача в обробниках і окремі guards (наприклад `OwnerGuard`) на маршрутах, де права залежать від конкретного ресурсу.

50. Guard — звичайний клас, тож його створюють напряму: `new RolesGuard(new Reflector())` (або через `Test.createTestingModule`). Головне — підробити `ExecutionContext`: об'єкт з `getHandler()`, `getClass()` і `switchToHttp().getRequest()`, де `getHandler` повертає справжній метод контролера з декораторами (`AdminController.prototype.remove`), щоб `Reflector` знайшов метадані, а `getRequest` — об'єкт з потрібним `user`. Для зручності є `createMock<ExecutionContext>()` з `@golevelup/ts-jest` або ручний літерал з приведенням типу. Далі перевіряють три гілки: немає метаданих — `true`; є роль — `true`; немає ролі — `false` (або очікуваний виняток через `expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException)`). Інтеграційно ж guards перевіряють e2e-тестом з `supertest`, де можна підмінити guard через `overrideGuard(AuthGuard).useValue({ canActivate: () => true })` ([testing.md](testing.md)).
