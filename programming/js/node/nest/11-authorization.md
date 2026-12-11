# NestJS: авторизація

Авторизація вирішує, **що** можна користувачу, якого вже впізнала автентифікація ([10-authentication.md](10-authentication.md)): чи може Аліса бачити це замовлення, чи може Сем повернути гроші за нього, чи може гість бачити чернетку товару. Нотатка показує, як такі правила виражають у Nest: спершу вручну — ролі через метадані й guard, перевірка власника в сервісі, — потім через офіційний пакет `@nestjs/authorization` (Nest 12), де правила живуть у класах-**політиках**, а перевірки типізовані. Окремо — куди ставити яку перевірку (маршрут, сервіс, запит до бази) і коли відповідати 401, 403 чи 404.

Пов'язані нотатки: [NestJS — зміст](NestJS%20—%20зміст.md), [10-authentication.md](10-authentication.md), [06.3-guards.md](06.3-guards.md), [07.2-custom-decorators-and-execution-context.md](07.2-custom-decorators-and-execution-context.md), [07.1-request-lifecycle.md](07.1-request-lifecycle.md), [09.1-database-typeorm.md](09.1-database-typeorm.md), [13-testing.md](13-testing.md).

Під прикладами стоїть блок результатів: `▶` — вивід `console.log`, `GET /path` і `→ 403 …` — запит і відповідь, `✗ рядок N, TSxxxx` — помилка компіляції TypeScript. У прикладах користувача задає заголовок `X-User` — це навчальна заміна справжнього входу, щоб запити було легко читати; у застосунку користувача дає кукі сесії чи токен.

---

## 1. Моделі прав доступу

| Модель | Питання | Приклад | Де жити перевірці |
|---|---|---|---|
| Ролі (RBAC) | «чи є в користувача роль?» | лише `staff` редагує каталог | на маршруті |
| Дозволи (permissions) | «чи є дозвіл на дію?» | `orders:refund` у ролі `support` | на маршруті |
| Атрибути (ABAC) | «чи дозволяє правило з огляду на користувача **і запис**?» | клієнт бачить **свої** замовлення; повернення — лише для оплачених і не більше ліміту | у сервісі, після завантаження запису |
| Зв'язки (ReBAC) | «чи пов'язаний користувач із ресурсом?» | учасник проєкту бачить його задачі | у сервісі або в запиті до бази |

Справжні застосунки поєднують усе: роль відкриває розділ, а атрибути вирішують про конкретний запис. Звідси три місця перевірки:

1. **Маршрут** (guard) — коли рішення залежить лише від користувача (і, можливо, параметра URL): «чи може взагалі створювати товари».
2. **Сервіс** — коли потрібен запис: його спершу завантажують, потім перевіряють. Сервіс викликають контролер, GraphQL-resolver, обробник черги — і всі отримують ті самі правила.
3. **Запит до бази** — для списків: «покажи замовлення, які можна бачити» — це `WHERE user_id = :me`, а не завантаження всіх рядків із перевіркою кожного (це і дорого, і ламає пагінацію).

Коди відповіді: **401** — гість, а правило вимагає користувача (вхід може змінити відповідь); **403** — користувач відомий, але не можна; **404** замість 403 — коли сам факт існування запису є таємницею (чужі замовлення з передбачуваними `id`).

## 2. Вручну: ролі через метадані

Класична схема з [06.3-guards.md](06.3-guards.md): декоратор записує вимогу в метадані, guard читає її і порівнює з `request.user`. Тут «автентифікація» — middleware, що ставить користувача із заголовка:

```ts
import { CanActivate, Controller, ExecutionContext, ForbiddenException, Get, Injectable, MiddlewareConsumer, Module, NestModule, Post, UnauthorizedException } from "@nestjs/common";
import { APP_GUARD, Reflector } from "@nestjs/core";

type Role = "customer" | "staff" | "admin";

const users: Record<string, { id: string; roles: Role[] }> = {
  alice: { id: "alice", roles: ["customer"] },
  sam: { id: "sam", roles: ["staff"] },
  ada: { id: "ada", roles: ["staff", "admin"] },
};

const Roles = Reflector.createDecorator<Role[]>();

@Injectable()
class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext) {
    const required = this.reflector.getAllAndOverride(Roles, [context.getHandler(), context.getClass()]);
    if (!required?.length) {
      return true;
    }
    const user = context.switchToHttp().getRequest().user;
    if (!user) {
      throw new UnauthorizedException();
    }
    if (!required.some((role) => user.roles.includes(role))) {
      throw new ForbiddenException(`Requires one of: ${required.join(", ")}`);
    }
    return true;
  }
}

@Controller("products")
@Roles(["staff"])
class ProductsController {
  @Get()
  @Roles([])
  list() {
    return ["kibble"];
  }

  @Post()
  create() {
    return "created";
  }

  @Post("purge")
  @Roles(["admin"])
  purge() {
    return "purged";
  }
}

@Module({ controllers: [ProductsController], providers: [{ provide: APP_GUARD, useClass: RolesGuard }] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply((req: { headers: Record<string, string>; user?: object }, _res: unknown, next: () => void) => {
        req.user = users[req.headers["x-user"]];
        next();
      })
      .forRoutes("*");
  }
}
```

```text
GET /products
→ 200 ["kibble"]
POST /products
→ 401 {"message":"Unauthorized","statusCode":401}
POST /products
X-User: alice
→ 403 {"message":"Requires one of: staff","error":"Forbidden","statusCode":403}
POST /products
X-User: sam
→ 201 created
POST /products/purge
X-User: sam
→ 403 {"message":"Requires one of: admin","error":"Forbidden","statusCode":403}
POST /products/purge
X-User: ada
→ 201 purged
```

Деталі, що мають значення:

- `getAllAndOverride` — метод **замінює** вимогу класу: `@Roles([])` на `list` відкриває його, а `@Roles(["admin"])` на `purge` вимагає саме `admin`, а не `staff` і `admin`. Якщо треба, щоб вимоги додавалися, беруть `getAllAndMerge` — тоді обидва рівні об'єднуються в один масив, а «відкрити» метод уже не вийде.
- Guard розрізняє гостя (401) і користувача без ролі (403).
- Маршрут без `@Roles` тут **відкритий**: guard повертає `true`, якщо вимог немає. Забутий декоратор відкриває маршрут. Нижче це виправляє пакет: він відмовляє за замовчуванням.
- Ролі — грубе знаряддя: «Аліса може бачити лише **своє** замовлення» ролями не виразити.

## 3. Вручну: правила про конкретний запис

Перевірку власника роблять **після завантаження** запису, у сервісі:

```ts
import { Controller, ForbiddenException, Get, Injectable, MiddlewareConsumer, Module, NestModule, NotFoundException, Param, Req } from "@nestjs/common";

interface User {
  id: string;
  roles: string[];
}

const users: Record<string, User> = { alice: { id: "alice", roles: [] }, bob: { id: "bob", roles: [] }, sam: { id: "sam", roles: ["staff"] } };
const orders = [
  { id: "1", userId: "alice", total: 25 },
  { id: "2", userId: "bob", total: 125 },
];

@Injectable()
class OrdersService {
  findAll(user: User) {
    return user.roles.includes("staff") ? orders : orders.filter((order) => order.userId === user.id);
  }

  findOne(user: User, id: string) {
    const order = orders.find((o) => o.id === id);
    if (!order) {
      throw new NotFoundException();
    }
    if (order.userId !== user.id && !user.roles.includes("staff")) {
      throw new ForbiddenException();
    }
    return order;
  }
}

@Controller("orders")
class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  findAll(@Req() req: { user: User }) {
    return this.orders.findAll(req.user).map((o) => o.id);
  }

  @Get(":id")
  findOne(@Req() req: { user: User }, @Param("id") id: string) {
    return this.orders.findOne(req.user, id);
  }
}

@Module({ controllers: [OrdersController], providers: [OrdersService] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply((req: { headers: Record<string, string>; user?: User }, _res: unknown, next: () => void) => {
        req.user = users[req.headers["x-user"]];
        next();
      })
      .forRoutes("*");
  }
}
```

```text
GET /orders
X-User: alice
→ 200 ["1"]
GET /orders
X-User: sam
→ 200 ["1","2"]
GET /orders/2
X-User: alice
→ 403 {"message":"Forbidden","statusCode":403}
GET /orders/2
X-User: sam
→ 200 {"id":"2","userId":"bob","total":125}
GET /orders/9
X-User: alice
→ 404 {"message":"Not Found","statusCode":404}
```

Працює, але правило «власник або персонал» уже записане **двічі** (у `findAll` і `findOne`), і з кожним новим правилом (повернення, скасування, експорт) розходитиметься по сервісах. Кнопці «Повернути гроші» на фронтенді знадобиться ще й третя копія. Цю проблему розв'язують **політики**: одне місце, де записано, що кому можна, і яке питають і guard, і сервіси, і код, що формує відповідь.

## 4. `@nestjs/authorization`: політики

Пакет підключають **після** `AuthenticationModule`: обидва реєструють глобальні guard'и, а Nest виконує їх у порядку сканування модулів, тож автентифікація мусить встигнути покласти `request.user`. Для прикладів нижче — маленький провайдер облікових даних на базовому класі `AuthenticationProvider`, що бере користувача з заголовка `X-User` (лише для навчання):

```ts
@Injectable()
class HeaderAuth extends AuthenticationProvider<User> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }

  authenticate(context: ExecutionContext) {
    const name = this.header(context, "x-user");
    return name && users[name] ? { user: users[name] } : null;
  }
}
```

**Політика** — клас із `@Policy()`. Кожен його метод, перший параметр якого — користувач, а результат — `boolean` чи `Promise<boolean>`, є **здатністю** (ability). Дозволяє лише буквальний `true`; будь-що інше, навіть «правдиве» значення, — відмова.

```ts
import { Controller, ExecutionContext, Get, Injectable, Module, NotFoundException, Param, Post } from "@nestjs/common";
import { Authenticate, AuthenticationModule, AuthenticationProvider, AuthenticationRegistry, CurrentUser } from "@nestjs/authentication";
import { AuthorizationModule, AuthorizationService, Can, Policy } from "@nestjs/authorization";

interface User {
  id: string;
  roles: string[];
}

interface Product {
  id: string;
  published: boolean;
}

const users: Record<string, User> = { alice: { id: "alice", roles: ["customer"] }, sam: { id: "sam", roles: ["staff"] } };
const products: Product[] = [
  { id: "kibble", published: true },
  { id: "heated-bed", published: false },
];

@Injectable()
class HeaderAuth extends AuthenticationProvider<User> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }
  authenticate(context: ExecutionContext) {
    const name = this.header(context, "x-user");
    return name && users[name] ? { user: users[name] } : null;
  }
}

const isStaff = (user: User | null) => !!user?.roles.includes("staff");

@Policy()
class ProductPolicy {
  view(user: User | null, product: Product) {
    return product.published || isStaff(user);
  }

  viewDrafts(user: User | null) {
    return isStaff(user);
  }

  create(user: User | null) {
    return isStaff(user);
  }
}

@Injectable()
class ProductsService {
  constructor(private readonly authorization: AuthorizationService) {}

  async findAll(user: User | null) {
    const drafts = await this.authorization.can(ProductPolicy, "viewDrafts", user);
    return products.filter((p) => p.published || drafts).map((p) => p.id);
  }

  async findOne(user: User | null, id: string) {
    const product = products.find((p) => p.id === id);
    if (!product) {
      throw new NotFoundException();
    }
    await this.authorization.authorize(ProductPolicy, "view", user, product);
    return product;
  }
}

@Controller("products")
class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @Get()
  @Authenticate({ optional: true })
  @Can.Anyone()
  findAll(@CurrentUser() user: User | null) {
    return this.products.findAll(user);
  }

  @Get(":id")
  @Authenticate({ optional: true })
  @Can.Anyone()
  findOne(@CurrentUser() user: User | null, @Param("id") id: string) {
    return this.products.findOne(user, id);
  }

  @Post()
  @Can(ProductPolicy, "create")
  create() {
    return "created";
  }

  @Get("stats/forgotten")
  forgotten() {
    return "no declaration";
  }
}

@Module({
  imports: [AuthenticationModule.forRoot({}), AuthorizationModule.forRoot()],
  controllers: [ProductsController],
  providers: [HeaderAuth, ProductPolicy, ProductsService],
})
class AppModule {}
```

```text
GET /products
→ 200 ["kibble"]
GET /products
X-User: sam
→ 200 ["kibble","heated-bed"]
GET /products/heated-bed
→ 401 {"message":"Unauthorized","statusCode":401}
GET /products/heated-bed
X-User: alice
→ 403 {"message":"Forbidden","statusCode":403}
GET /products/heated-bed
X-User: sam
→ 200 {"id":"heated-bed","published":false}
POST /products
→ 401 {"message":"Unauthorized","statusCode":401,"errorCode":"missing_credentials"}
POST /products
X-User: alice
→ 403 {"message":"Forbidden","statusCode":403}
POST /products
X-User: sam
→ 201 created
GET /products/stats/forgotten
X-User: sam
→ 403 {"message":"Forbidden","statusCode":403}
```

Що тут відбувається:

- **`@Can(Policy, "ability")`** на маршруті — guard викликає здатність з користувачем до обробника. Підходить для правил, яким не потрібен запис (`create`).
- **`AuthorizationService.authorize()`** у сервісі — для правил про запис: спершу завантажити, потім перевірити. Кидає `AuthorizationError`, який модуль перетворює на 401/403.
- **`AuthorizationService.can()`** — те саме питання, але повертає `true`/`false` і **ніколи** не кидає: для формування відповіді (показувати чернетки чи ні, прапорці на кшталт `canRefund`).
- **Відмова за замовчуванням.** Маршрут без жодної декларації (`stats/forgotten`) закритий навіть для персоналу, а на старті пакет пише в лог кожен такий обробник. Відкрити його можна лише явно: `@Can.Anyone()` («пускати всіх, кого пропустила автентифікація; перевірка — в сервісі») або `@Public()` з пакета автентифікації.
- **Гість і `optional`.** Чи пускати гостя, вирішує автентифікація (`@Authenticate({ optional: true })`), а не політика. Тоді користувач — `null`, і здатність із параметром `User | null` дає гостю справжню відповідь. Коли політика відмовляє гостю, відповідь — 401 (вхід може змінити рішення), коли відмовляє користувачу — 403.
- Тіло 403 не називає політику і здатність: клієнту не варто знати внутрішні правила. Подробиці — у подіях `AuthorizationEvents` для аудиту.

## 5. Типізація перевірок

`@Can()`, `can()` і `authorize()` типізуються з сигнатур здатностей. Опечатка в назві, зайвий чи відсутній аргумент, `null` там, де здатність приймає лише `User`, — помилки компіляції:

```ts
import { Injectable } from "@nestjs/common";
import { AuthorizationService, Can, Policy } from "@nestjs/authorization";

interface User {
  id: string;
}

interface Order {
  userId: string;
}

@Policy()
class OrderPolicy {
  view(user: User, order: Order) {
    return order.userId === user.id;
  }

  create(user: User | null) {
    return !!user;
  }
}

@Injectable()
class OrdersService {
  constructor(private readonly authorization: AuthorizationService) {}

  async show(user: User | null, order: Order) {
    await this.authorization.authorize(OrderPolicy, "veiw", user, order);
    await this.authorization.authorize(OrderPolicy, "view", user, order);
    await this.authorization.authorize(OrderPolicy, "view", user!);
    return this.authorization.can(OrderPolicy, "create", user);
  }
}

class OrdersController {
  @Can(OrderPolicy, "create")
  create() {}

  @Can(OrderPolicy, "view")
  view() {}
}
```

```text
✗ рядок 28, TS2345: Argument of type '"veiw"' is not assignable to parameter of type '"view" | "create"'.
✗ рядок 29, TS2345: Argument of type 'User | null' is not assignable to parameter of type 'User'.
✗ рядок 30, TS2554: Expected 4 arguments, but got 3.
✗ рядок 39, TS2345: Argument of type '"view"' is not assignable to parameter of type '"create"'.
```

Тип параметра користувача — рішення: `User | null` означає, що здатність запускається й для гостей і може дати їм відповідь. На маршруті (`@Can`) доступні лише здатності, що приймають `null`, бо guard не знає, чи буде користувач. Здатності з записом (`view`) на маршруті не скомпілюються: guard не має запису, тож їм місце в сервісі.

## 6. Параметр маршруту, `before()`, залежності

**Параметр URL.** Якщо правилу потрібен лише ідентифікатор з URL, а не завантажений запис, перевірку можна лишити на маршруті: третій аргумент `@Can()` — функція, що дістає аргументи з `ExecutionContext`. Вона виконується в guard'і, **до pipes**, тож отримує рядки як є, без валідації.

**`before()`.** Метод політики, що виконується перед кожною її здатністю: `true` — дозволити, `false` — відмовити, `undefined` — нехай вирішує здатність. Зручно для «адмін може все в каталозі». Але `before()` обходить **усі** здатності, зокрема правила, що мають діяти для всіх («ніхто не повертає гроші за відправлене замовлення»), тож у таких політиках його не ставлять або перевіряють назву здатності.

**Залежності.** Політика — провайдер, тож інжектує сервіси (ліміти, налаштування), і здатність може бути `async`. Політика мусить бути singleton'ом: request-scoped залежність зупиняє застосунок на старті.

```ts
import { Controller, ExecutionContext, Get, HttpCode, Injectable, Module, NotFoundException, Param, Post } from "@nestjs/common";
import { AuthenticationModule, AuthenticationProvider, AuthenticationRegistry, CurrentUser } from "@nestjs/authentication";
import { AuthorizationModule, AuthorizationService, Can, Policy, type PolicyBefore } from "@nestjs/authorization";

interface User {
  id: string;
  roles: string[];
}

interface Order {
  id: string;
  userId: string;
  total: number;
  status: "paid" | "shipped";
}

const users: Record<string, User> = {
  alice: { id: "alice", roles: [] },
  sam: { id: "sam", roles: ["staff"] },
  ada: { id: "ada", roles: ["staff", "admin"] },
};
const orders: Order[] = [
  { id: "1", userId: "alice", total: 2500, status: "paid" },
  { id: "2", userId: "alice", total: 1500, status: "shipped" },
  { id: "3", userId: "bob", total: 12500, status: "paid" },
];

@Injectable()
class HeaderAuth extends AuthenticationProvider<User> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }
  authenticate(context: ExecutionContext) {
    const name = this.header(context, "x-user");
    return name && users[name] ? { user: users[name] } : null;
  }
}

@Injectable()
class RefundLimits {
  async maxFor(user: User) {
    return user.roles.includes("admin") ? 100_000 : 10_000;
  }
}

@Policy()
class OrderPolicy implements PolicyBefore<User> {
  constructor(private readonly limits: RefundLimits) {}

  before(user: User | null, ability: string) {
    if (user?.roles.includes("admin") && ability !== "refund") {
      return true;
    }
  }

  listOf(user: User | null, customerId: string) {
    return !!user && (user.id === customerId || user.roles.includes("staff"));
  }

  async refund(user: User, order: Order) {
    if (!user.roles.includes("staff") || order.status !== "paid") {
      return false;
    }
    return order.total <= (await this.limits.maxFor(user));
  }
}

const param = (name: string) => (context: ExecutionContext) => [context.switchToHttp().getRequest().params[name] as string] as const;

@Controller()
class OrdersController {
  constructor(private readonly authorization: AuthorizationService) {}

  @Get("customers/:customerId/orders")
  @Can(OrderPolicy, "listOf", param("customerId"))
  list(@Param("customerId") customerId: string) {
    return orders.filter((o) => o.userId === customerId).map((o) => o.id);
  }

  @Post("orders/:id/refund")
  @HttpCode(200)
  @Can.Anyone()
  async refund(@CurrentUser() user: User, @Param("id") id: string) {
    const order = orders.find((o) => o.id === id);
    if (!order) {
      throw new NotFoundException();
    }
    await this.authorization.authorize(OrderPolicy, "refund", user, order);
    return `refunded ${id}`;
  }
}

@Module({
  imports: [AuthenticationModule.forRoot({}), AuthorizationModule.forRoot()],
  controllers: [OrdersController],
  providers: [HeaderAuth, OrderPolicy, RefundLimits],
})
class AppModule {}
```

```text
GET /customers/alice/orders
X-User: alice
→ 200 ["1","2"]
GET /customers/bob/orders
X-User: alice
→ 403 {"message":"Forbidden","statusCode":403}
GET /customers/bob/orders
X-User: sam
→ 200 ["3"]
GET /customers/bob/orders
→ 401 {"message":"Unauthorized","statusCode":401,"errorCode":"missing_credentials"}
POST /orders/1/refund
X-User: sam
→ 200 refunded 1
POST /orders/3/refund
X-User: sam
→ 403 {"message":"Forbidden","statusCode":403}
POST /orders/3/refund
X-User: ada
→ 200 refunded 3
POST /orders/2/refund
X-User: ada
→ 403 {"message":"Forbidden","statusCode":403}
```

`before()` тут пропускає адміністратора скрізь, **крім** `refund`: правило «лише оплачені» діє навіть для Ади, а її вищий ліміт приходить із `RefundLimits`, а не з обходу перевірки.

## 7. Помилки, події, тестування

`authorize()` кидає `AuthorizationError` з полями `reason` (`unauthenticated`/`forbidden`), `status`, `policy`, `ability`. Це не HTTP-виняток, бо той самий сервіс працює і в обробниках черги, і в WebSocket-шлюзах. Коли помилка залишає обробник, модуль перетворює її на `UnauthorizedException`/`ForbiddenException` (у WebSocket і мікросервісах — на `WsException`/`RpcException` зі статусом). **Поза обробником** — у власному guard'і чи middleware — помилку ніхто не перетворює, і клієнт отримує 500; там використовують `can()`.

Політику тестують без Nest — це звичайний клас; сервіс — з `AuthorizationModule` без HTTP; правила разом із 401/403 — через HTTP:

```ts
import { Injectable } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { AuthorizationError, AuthorizationEvents, AuthorizationModule, AuthorizationService, Policy } from "@nestjs/authorization";

interface User {
  id: string;
  roles: string[];
}

interface Doc {
  ownerId: string;
}

@Policy()
class DocPolicy {
  edit(user: User | null, doc: Doc) {
    return !!user && (user.id === doc.ownerId || user.roles.includes("editor"));
  }
}

@Injectable()
class DocsService {
  constructor(private readonly authorization: AuthorizationService) {}
  async edit(user: User | null, doc: Doc) {
    await this.authorization.authorize(DocPolicy, "edit", user, doc);
    return "saved";
  }
}

const ann = { id: "ann", roles: [] };
const doc = { ownerId: "bob" };
const policy = new DocPolicy();
console.log(policy.edit(ann, doc), policy.edit({ id: "bob", roles: [] }, doc), policy.edit(null, doc));

const moduleRef = await Test.createTestingModule({ imports: [AuthorizationModule.forRoot()], providers: [DocPolicy, DocsService] }).compile();
await moduleRef.init();
const denials: string[] = [];
moduleRef.get(AuthorizationEvents).events$.subscribe((event) => denials.push(`${event.policy}.${event.ability}:${event.reason}:${event.user ? (event.user as User).id : "guest"}`));

const service = moduleRef.get(DocsService);
for (const user of [ann, null, { id: "eve", roles: ["editor"] }]) {
  try {
    console.log(await service.edit(user, doc));
  } catch (error) {
    const e = error as AuthorizationError;
    console.log(e instanceof AuthorizationError, e.reason, e.status, e.policy, e.ability);
  }
}
console.log(await moduleRef.get(AuthorizationService).can(DocPolicy, "edit", ann, doc));
console.log(denials);
```

```text
▶ false true false
▶ true forbidden 403 DocPolicy edit
▶ true unauthenticated 401 DocPolicy edit
▶ saved
▶ false
▶ [
▶   'DocPolicy.edit:forbidden:ann',
▶   'DocPolicy.edit:unauthenticated:guest'
▶ ]
```

- Виклик здатності напряму (`policy.edit(...)`) обходить `before()`; щоб перевірити обидва разом — через `AuthorizationService`.
- `can()`, що повернув `false`, — не відмова: подій не генерує. Подія `denied` — лише від `@Can()` і `authorize()`.
- У великому тесті політику підмінюють як будь-який провайдер: `.overrideProvider(OrderPolicy).useValue(...)`.

## 8. Практики

- Відмова за замовчуванням: кожен маршрут явно декларує `@Can()`, `@Can.Anyone()` або `@Public()`; кожен `@Can.Anyone()` переглядають — чи справді його сервіс перевіряє права.
- Правила — в одному місці (політика), а не розкидані `if` по контролерах і сервісах. Фронтенд отримує прапорці (`canRefund`) з тих самих здатностей.
- Перевірка запису — у сервісі, після завантаження; списки — фільтром у запиті до бази.
- 401 для гостя, 403 для користувача, 404 — коли існування запису таємниця.
- Автентифікація перед авторизацією: `AuthenticationModule` імпортується раніше; власний guard автентифікації — через singleton `APP_GUARD`, а не `useGlobalGuards`.
- Політики без стану (вони singleton'и); дорогі перевірки (`can()` на кожен рядок) кешують або завантажують дані раз на запит.
- Перевірка — не захист від гонок: повернення грошей робить умовний запис (`UPDATE ... WHERE status = 'paid'`) і ідемпотентний ключ ([09.1-database-typeorm.md](09.1-database-typeorm.md)).
- Відповіді з перевіркою записів не кешують за URL ([09.4-caching-and-rate-limiting.md](09.4-caching-and-rate-limiting.md)): кеш відповів би до політики.
- Мікросервіси в гібридному застосунку підключають з `inheritAppConfig: true`, інакше глобальні guard'и на обробниках повідомлень не працюють ([12.3-microservices.md](12.3-microservices.md)).
- Аудит відмов через `AuthorizationEvents`.

## Кілька способів зрозуміти

**1. Як двері, шафа і папка.** Двері до відділу (маршрут) відкриває перепустка з потрібною роллю. Шафу всередині (запис) відкриває лише її власник або завідувач — для цього треба підійти до конкретної шафи, тобто спершу її знайти (завантажити). А «список моїх папок» складають не обходячи всі шафи будинку, а з реєстру (запит до бази з `WHERE`).

**2. Як закон і суди.** Політика — кодекс: одне місце, де записано правила. Guard, сервіс, обробник черги, фронтенд-прапорець — різні суди, що застосовують той самий кодекс. Якщо кожен суд пише власні правила (`if` у кожному методі), рішення неминуче розійдуться.

**3. Як «ні» за замовчуванням у брандмауері.** Брандмауер, що пропускає все, крім заборонених портів, ламається від першого забутого правила. Той, що забороняє все, крім дозволеного, від забутого правила лише незручний. `@nestjs/authorization` — другий тип: забутий `@Can()` закриває маршрут, а не відкриває.

**4. Через питання-функцію.** Здатність — чиста функція `(user, ...args) => boolean`. Тому її легко тестувати (жодного Nest), легко типізувати (компілятор знає, які аргументи потрібні) і легко викликати звідусіль. Усе інше — guard, `can()`, `authorize()`, мапінг у 401/403 — лише різні способи поставити те саме питання і по-різному відреагувати на «ні».

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| guard ролей повертає `true` без метаданих | забутий `@Roles` відкриває маршрут | відмова за замовчуванням (`@nestjs/authorization`) |
| `getAllAndMerge` там, де метод має відкрити маршрут | неможливо послабити вимогу класу | `getAllAndOverride` |
| перевірка власника в контролері через `@Param` | інші виклики сервісу (черга, GraphQL) правил не мають | `authorize()` у сервісі |
| завантажити всі рядки й відфільтрувати `can()` | повільно, ламається пагінація | `WHERE` у запиті; `can(…, "viewAll")` як перемикач |
| `AuthorizationModule` імпортовано перед `AuthenticationModule` | застосунок не стартує (з власним guard'ом — усі стають гостями) | автентифікація першою |
| `authorize()` у власному guard'і | 500 замість 401/403 | `can()` і власний виняток |
| `before()` з `return true` для адміна в політиці з бізнес-правилами | адмін обходить «не повертати відправлене» | перевіряти назву здатності або не ставити `before()` |
| request-scoped залежність у політиці | застосунок не стартує | передавати потрібне аргументами |
| 403 для чужого запису з послідовними `id` | перебором видно, які записи існують | `can()` і `NotFoundException` |
| кешування відповіді за URL на маршруті з перевіркою запису | чужі дані з кешу | кешувати нижче перевірки або за користувачем |

## Шпаргалка

```ts
imports: [AuthenticationModule.forRoot({ ... }), AuthorizationModule.forRoot()]

@Policy()
class OrderPolicy implements PolicyBefore<User> {
  constructor(private readonly limits: RefundLimits) {}
  before(user: User | null, ability: Ability<OrderPolicy>) { if (user?.roles.includes("admin") && ability !== "refund") return true; }
  viewAll(user: User) { return user.roles.includes("staff"); }
  view(user: User, order: Order) { return order.userId === user.id || user.roles.includes("staff"); }
  listOf(user: User | null, customerId: string) { return !!user && user.id === customerId; }
  async refund(user: User, order: Order) { return order.status === "paid" && order.total <= (await this.limits.maxFor(user)); }
}

@Can(ProductPolicy, "create")
@Can(OrderPolicy, "listOf", (ctx) => [ctx.switchToHttp().getRequest().params.customerId] as const)
@Can.Anyone()
@Authenticate({ optional: true })

await this.authorization.authorize(OrderPolicy, "view", user, order);
const canRefund = await this.authorization.can(OrderPolicy, "refund", user, order);

const Roles = Reflector.createDecorator<Role[]>();
this.reflector.getAllAndOverride(Roles, [context.getHandler(), context.getClass()]);
```

```text
маршрут: правило без запису (або лише з параметром URL) → @Can
сервіс:  правило про запис → завантажити, authorize()
список:  WHERE у запиті, can() лише як перемикач
без декларації → відмова (403 користувачу, 401 гостю)
гість + відмова → 401; користувач + відмова → 403; таємний запис → 404

## Задачі для закріплення

### Рівень 1. Ролі і guard вручну

**1.** Що поверне сервер? Той самий guard ролей, але з `getAllAndMerge`.

```ts
import { CanActivate, Controller, ExecutionContext, ForbiddenException, Get, Injectable, MiddlewareConsumer, Module, NestModule, Post } from "@nestjs/common";
import { APP_GUARD, Reflector } from "@nestjs/core";

const users: Record<string, { roles: string[] }> = { sam: { roles: ["staff"] }, ada: { roles: ["admin"] } };
const Roles = Reflector.createDecorator<string[]>();

@Injectable()
class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(context: ExecutionContext) {
    const required = this.reflector.getAllAndMerge(Roles, [context.getHandler(), context.getClass()]);
    const user = context.switchToHttp().getRequest().user;
    if (required.length && !required.some((role) => user?.roles.includes(role))) {
      throw new ForbiddenException(`needs ${JSON.stringify(required)}`);
    }
    return true;
  }
}

@Controller("products")
@Roles(["staff"])
class ProductsController {
  @Get()
  @Roles([])
  list() {
    return "list";
  }

  @Post("purge")
  @Roles(["admin"])
  purge() {
    return "purged";
  }
}

@Module({ controllers: [ProductsController], providers: [{ provide: APP_GUARD, useClass: RolesGuard }] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply((req: any, _res: unknown, next: () => void) => ((req.user = users[req.headers["x-user"]]), next())).forRoutes("*");
  }
}
```

```http
GET /products
POST /products/purge
X-User: sam
POST /products/purge
X-User: ada
```

**2.** Що поверне сервер? Два guard'и через `APP_GUARD`: ролі зареєстровано раніше за автентифікацію.

```ts
import { CanActivate, Controller, ExecutionContext, ForbiddenException, Get, Injectable, Module, UnauthorizedException } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";

@Injectable()
class AuthGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest();
    if (request.headers["x-user"] !== "ada") {
      throw new UnauthorizedException();
    }
    request.user = { name: "ada", roles: ["admin"] };
    return true;
  }
}

@Injectable()
class AdminGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const user = context.switchToHttp().getRequest().user;
    if (!user?.roles.includes("admin")) {
      throw new ForbiddenException(`user=${JSON.stringify(user ?? null)}`);
    }
    return true;
  }
}

@Controller("admin")
class AdminController {
  @Get()
  get() {
    return "admin area";
  }
}

@Module({
  controllers: [AdminController],
  providers: [
    { provide: APP_GUARD, useClass: AdminGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
class AppModule {}
```

```http
GET /admin
X-User: ada
```

**3.** Що поверне сервер? Guard ролей не перевіряє, чи є користувач.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, UseGuards } from "@nestjs/common";

@Injectable()
class StaffGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    return context.switchToHttp().getRequest().user.roles.includes("staff");
  }
}

@Controller("reports")
@UseGuards(StaffGuard)
class ReportsController {
  @Get()
  get() {
    return "reports";
  }
}

@Module({ controllers: [ReportsController] })
class AppModule {}
```

```http
GET /reports
```

**4.** Що поверне сервер? Дозволи замість ролей: роль розкривається в набір дозволів, маршрут вимагає **всіх** перелічених.

```ts
import { CanActivate, Controller, ExecutionContext, ForbiddenException, Injectable, MiddlewareConsumer, Module, NestModule, Post } from "@nestjs/common";
import { APP_GUARD, Reflector } from "@nestjs/core";

type Permission = "orders:read" | "orders:refund" | "products:write";

const rolePermissions: Record<string, Permission[]> = {
  support: ["orders:read", "orders:refund"],
  merchandiser: ["products:write", "orders:read"],
};
const users: Record<string, { roles: string[] }> = { sue: { roles: ["support"] }, max: { roles: ["merchandiser"] } };

const RequirePermissions = Reflector.createDecorator<Permission[]>();

@Injectable()
class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(context: ExecutionContext) {
    const required = this.reflector.get(RequirePermissions, context.getHandler()) ?? [];
    const user = context.switchToHttp().getRequest().user;
    const granted = new Set(user.roles.flatMap((role: string) => rolePermissions[role] ?? []));
    const missing = required.filter((p) => !granted.has(p));
    if (missing.length) {
      throw new ForbiddenException(`missing ${missing.join(", ")}`);
    }
    return true;
  }
}

@Controller("orders")
class OrdersController {
  @Post(":id/refund")
  @RequirePermissions(["orders:read", "orders:refund"])
  refund() {
    return "refunded";
  }
}

@Module({ controllers: [OrdersController], providers: [{ provide: APP_GUARD, useClass: PermissionsGuard }] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply((req: any, _res: unknown, next: () => void) => ((req.user = users[req.headers["x-user"]]), next())).forRoutes("*");
  }
}
```

```http
POST /orders/1/refund
X-User: sue
POST /orders/1/refund
X-User: max
```

**5.** Що поверне сервер? Метадані записано `SetMetadata` з одним ключем, а читаються з іншим.

```ts
import { CanActivate, Controller, ExecutionContext, ForbiddenException, Get, Injectable, Module, SetMetadata } from "@nestjs/common";
import { APP_GUARD, Reflector } from "@nestjs/core";

const Roles = (...roles: string[]) => SetMetadata("roles", roles);

@Injectable()
class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(context: ExecutionContext) {
    const required = this.reflector.get<string[]>("role", context.getHandler());
    if (!required) {
      return true;
    }
    throw new ForbiddenException();
  }
}

@Controller("admin")
class AdminController {
  @Get()
  @Roles("admin")
  get() {
    return "admin area";
  }
}

@Module({ controllers: [AdminController], providers: [{ provide: APP_GUARD, useClass: RolesGuard }] })
class AppModule {}
```

```http
GET /admin
```

**6.** Що поверне сервер? `PATCH /users/:id` перевіряє лише, що користувач увійшов.

```ts
import { Body, CanActivate, Controller, ExecutionContext, Injectable, Module, Param, Patch, UnauthorizedException, UseGuards } from "@nestjs/common";

const profiles: Record<string, { name: string }> = { alice: { name: "Alice" }, bob: { name: "Bob" } };

@Injectable()
class SignedIn implements CanActivate {
  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest();
    const name = request.headers["x-user"];
    if (!profiles[name]) {
      throw new UnauthorizedException();
    }
    request.user = { id: name };
    return true;
  }
}

@Controller("users")
@UseGuards(SignedIn)
class UsersController {
  @Patch(":id")
  update(@Param("id") id: string, @Body() body: { name: string }) {
    profiles[id].name = body.name;
    return profiles;
  }
}

@Module({ controllers: [UsersController] })
class AppModule {}
```

```http
PATCH /users/bob {"name":"pwned"}
X-User: alice
```

**7.** Чому ролі не варто класти в JWT як джерело правди для авторизації, і коли це прийнятно?

### Рівень 2. Політики: основи

**8.** Що поверне сервер? Здатність повертає «правдиве» значення, а не `true`.

```ts
import { Controller, ExecutionContext, Get, Injectable, Module } from "@nestjs/common";
import { AuthenticationModule, AuthenticationProvider, AuthenticationRegistry } from "@nestjs/authentication";
import { AuthorizationModule, Can, Policy } from "@nestjs/authorization";

interface User {
  id: string;
  roles: string[];
}

const users: Record<string, User> = { sam: { id: "sam", roles: ["staff"] } };

@Injectable()
class HeaderAuth extends AuthenticationProvider<User> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }
  authenticate(context: ExecutionContext) {
    const name = this.header(context, "x-user");
    return name && users[name] ? { user: users[name] } : null;
  }
}

@Policy()
class ReportPolicy {
  view(user: User | null) {
    return user?.roles.find((role) => role === "staff") as unknown as boolean;
  }

  export(user: User | null) {
    return user?.roles.includes("staff") === true;
  }
}

@Controller("reports")
class ReportsController {
  @Get()
  @Can(ReportPolicy, "view")
  view() {
    return "report";
  }

  @Get("export")
  @Can(ReportPolicy, "export")
  export() {
    return "csv";
  }
}

@Module({
  imports: [AuthenticationModule.forRoot({}), AuthorizationModule.forRoot()],
  controllers: [ReportsController],
  providers: [HeaderAuth, ReportPolicy],
})
class AppModule {}
```

```http
GET /reports
X-User: sam
GET /reports/export
X-User: sam
```

**9.** Що поверне сервер? Маршрути з різними деклараціями для гостя і користувача.

```ts
import { Controller, ExecutionContext, Get, Injectable, Module } from "@nestjs/common";
import { AuthenticationModule, AuthenticationProvider, AuthenticationRegistry, Public } from "@nestjs/authentication";
import { AuthorizationModule, Can } from "@nestjs/authorization";

interface User {
  id: string;
  roles: string[];
}

const users: Record<string, User> = { alice: { id: "alice", roles: [] } };

@Injectable()
class HeaderAuth extends AuthenticationProvider<User> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }
  authenticate(context: ExecutionContext) {
    const name = this.header(context, "x-user");
    return name && users[name] ? { user: users[name] } : null;
  }
}

@Controller()
class AppController {
  @Get("none")
  none() {
    return "none";
  }

  @Get("anyone")
  @Can.Anyone()
  anyone() {
    return "anyone";
  }

  @Get("public")
  @Public()
  open() {
    return "public";
  }
}

@Module({ imports: [AuthenticationModule.forRoot({}), AuthorizationModule.forRoot()], controllers: [AppController], providers: [HeaderAuth] })
class AppModule {}
```

```http
GET /none
GET /none
X-User: alice
GET /anyone
GET /anyone
X-User: alice
GET /public
```

**10.** Що поверне сервер? `@Can()` на класі й на методі.

```ts
import { Controller, ExecutionContext, Get, Injectable, Module } from "@nestjs/common";
import { AuthenticationModule, AuthenticationProvider, AuthenticationRegistry } from "@nestjs/authentication";
import { AuthorizationModule, Can, Policy } from "@nestjs/authorization";

interface User {
  id: string;
  roles: string[];
}

const users: Record<string, User> = { sam: { id: "sam", roles: ["staff"] }, ada: { id: "ada", roles: ["staff", "finance"] } };

@Injectable()
class HeaderAuth extends AuthenticationProvider<User> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }
  authenticate(context: ExecutionContext) {
    const name = this.header(context, "x-user");
    return name && users[name] ? { user: users[name] } : null;
  }
}

@Policy()
class BackofficePolicy {
  enter(user: User | null) {
    return !!user?.roles.includes("staff");
  }
  seeRevenue(user: User | null) {
    return !!user?.roles.includes("finance");
  }
}

@Controller("backoffice")
@Can(BackofficePolicy, "enter")
class BackofficeController {
  @Get()
  home() {
    return "home";
  }

  @Get("revenue")
  @Can(BackofficePolicy, "seeRevenue")
  revenue() {
    return "revenue";
  }

  @Get("status")
  @Can.Anyone()
  status() {
    return "status";
  }
}

@Module({
  imports: [AuthenticationModule.forRoot({}), AuthorizationModule.forRoot()],
  controllers: [BackofficeController],
  providers: [HeaderAuth, BackofficePolicy],
})
class AppModule {}
```

```http
GET /backoffice/revenue
X-User: sam
GET /backoffice/revenue
X-User: ada
GET /backoffice/status
X-User: alice
GET /backoffice/status
X-User: sam
```

**11.** Що станеться при запуску? `@Can()` посилається на політику, яку не зареєстровано провайдером.

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AuthenticationModule } from "@nestjs/authentication";
import { AuthorizationModule, Can, Policy } from "@nestjs/authorization";

@Policy()
class InvoicePolicy {
  view(user: object | null) {
    return !!user;
  }
}

@Controller("invoices")
class InvoicesController {
  @Get()
  @Can(InvoicePolicy, "view")
  list() {
    return [];
  }
}

@Module({ imports: [AuthenticationModule.forRoot({}), AuthorizationModule.forRoot()], controllers: [InvoicesController] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.init();
```

**12.** Що поверне сервер? Політика зареєстрована в іншому модулі і не експортується.

```ts
import { Controller, ExecutionContext, Get, Injectable, Module } from "@nestjs/common";
import { AuthenticationModule, AuthenticationProvider, AuthenticationRegistry } from "@nestjs/authentication";
import { AuthorizationModule, Can, Policy } from "@nestjs/authorization";

interface User {
  id: string;
  roles: string[];
}

const users: Record<string, User> = { sam: { id: "sam", roles: ["staff"] } };

@Injectable()
class HeaderAuth extends AuthenticationProvider<User> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }
  authenticate(context: ExecutionContext) {
    const name = this.header(context, "x-user");
    return name && users[name] ? { user: users[name] } : null;
  }
}

@Policy()
class CatalogPolicy {
  edit(user: User | null) {
    return !!user?.roles.includes("staff");
  }
}

@Module({ providers: [CatalogPolicy] })
class CatalogModule {}

@Controller("admin/catalog")
class AdminCatalogController {
  @Get()
  @Can(CatalogPolicy, "edit")
  get() {
    return "editor";
  }
}

@Module({ controllers: [AdminCatalogController] })
class AdminModule {}

@Module({
  imports: [AuthenticationModule.forRoot({}), AuthorizationModule.forRoot(), CatalogModule, AdminModule],
  providers: [HeaderAuth],
})
class AppModule {}
```

```http
GET /admin/catalog
X-User: sam
```

**13.** Що поверне сервер? `@Public()` на методі разом з `@Can()`.

```ts
import { Controller, ExecutionContext, Get, Injectable, Module } from "@nestjs/common";
import { AuthenticationModule, AuthenticationProvider, AuthenticationRegistry, Public } from "@nestjs/authentication";
import { AuthorizationModule, Can, Policy } from "@nestjs/authorization";

interface User {
  id: string;
  roles: string[];
}

const users: Record<string, User> = { alice: { id: "alice", roles: [] } };

@Injectable()
class HeaderAuth extends AuthenticationProvider<User> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }
  authenticate(context: ExecutionContext) {
    const name = this.header(context, "x-user");
    return name && users[name] ? { user: users[name] } : null;
  }
}

@Policy()
class PreviewPolicy {
  see(user: User | null) {
    return user !== null;
  }
}

@Controller("preview")
class PreviewController {
  @Get()
  @Public()
  @Can(PreviewPolicy, "see")
  get() {
    return "preview";
  }
}

@Module({
  imports: [AuthenticationModule.forRoot({}), AuthorizationModule.forRoot()],
  controllers: [PreviewController],
  providers: [HeaderAuth, PreviewPolicy],
})
class AppModule {}
```

```http
GET /preview
GET /preview
X-User: alice
```

**14.** Що надрукує компілятор? Перевірки зі здатностями, що приймають лише `User`.

```ts
import { Injectable } from "@nestjs/common";
import { AuthorizationService, Can, Policy } from "@nestjs/authorization";

interface User {
  id: string;
  roles: string[];
}

@Policy()
class TeamPolicy {
  viewAll(user: User) {
    return user.roles.includes("staff");
  }

  invite(user: User, email: string) {
    return user.roles.includes("owner") && email.includes("@");
  }
}

@Injectable()
class TeamService {
  constructor(private readonly authorization: AuthorizationService) {}

  async check(user: User, guest: User | null) {
    await this.authorization.can(TeamPolicy, "viewAll", user);
    await this.authorization.can(TeamPolicy, "viewAll", guest);
    await this.authorization.authorize(TeamPolicy, "invite", user, 42);
    await this.authorization.authorize(TeamPolicy, "invite", user, "a@x.com");
  }
}

class TeamController {
  @Can(TeamPolicy, "viewAll")
  list() {}
}
```

**15.** Чому кожен `@Can.Anyone()` в коді варто переглядати на code review, і що саме перевіряти?

### Рівень 3. Записи, списки і помилки

**16.** Що поверне сервер? Прапорець `canRefund` у списку.

```ts
import { Controller, ExecutionContext, Get, Injectable, Module } from "@nestjs/common";
import { AuthenticationModule, AuthenticationProvider, AuthenticationRegistry, CurrentUser } from "@nestjs/authentication";
import { AuthorizationModule, AuthorizationService, Can, Policy } from "@nestjs/authorization";

interface User {
  id: string;
  roles: string[];
}

interface Order {
  id: string;
  userId: string;
  status: "paid" | "shipped";
}

const users: Record<string, User> = { alice: { id: "alice", roles: [] }, sam: { id: "sam", roles: ["staff"] } };
const orders: Order[] = [
  { id: "1", userId: "alice", status: "paid" },
  { id: "2", userId: "alice", status: "shipped" },
  { id: "3", userId: "bob", status: "paid" },
];

@Injectable()
class HeaderAuth extends AuthenticationProvider<User> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }
  authenticate(context: ExecutionContext) {
    const name = this.header(context, "x-user");
    return name && users[name] ? { user: users[name] } : null;
  }
}

@Policy()
class OrderPolicy {
  viewAll(user: User) {
    return user.roles.includes("staff");
  }
  refund(user: User, order: Order) {
    return user.roles.includes("staff") && order.status === "paid";
  }
}

@Controller("orders")
class OrdersController {
  constructor(private readonly authorization: AuthorizationService) {}

  @Get()
  @Can.Anyone()
  async list(@CurrentUser() user: User) {
    const all = await this.authorization.can(OrderPolicy, "viewAll", user);
    const visible = all ? orders : orders.filter((o) => o.userId === user.id);
    return Promise.all(visible.map(async (o) => `${o.id}:${await this.authorization.can(OrderPolicy, "refund", user, o)}`));
  }
}

@Module({
  imports: [AuthenticationModule.forRoot({}), AuthorizationModule.forRoot()],
  controllers: [OrdersController],
  providers: [HeaderAuth, OrderPolicy],
})
class AppModule {}
```

```http
GET /orders
X-User: alice
GET /orders
X-User: sam
```

**17.** Що поверне сервер? Чужий запис — 404 замість 403.

```ts
import { Controller, ExecutionContext, Get, Injectable, Module, NotFoundException, Param } from "@nestjs/common";
import { AuthenticationModule, AuthenticationProvider, AuthenticationRegistry, CurrentUser } from "@nestjs/authentication";
import { AuthorizationModule, AuthorizationService, Can, Policy } from "@nestjs/authorization";

interface User {
  id: string;
  roles: string[];
}

const users: Record<string, User> = { alice: { id: "alice", roles: [] } };
const invoices = [
  { id: "100", userId: "alice" },
  { id: "101", userId: "bob" },
];

@Injectable()
class HeaderAuth extends AuthenticationProvider<User> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }
  authenticate(context: ExecutionContext) {
    const name = this.header(context, "x-user");
    return name && users[name] ? { user: users[name] } : null;
  }
}

@Policy()
class InvoicePolicy {
  view(user: User, invoice: { userId: string }) {
    return invoice.userId === user.id;
  }
}

@Controller("invoices")
class InvoicesController {
  constructor(private readonly authorization: AuthorizationService) {}

  @Get(":id")
  @Can.Anyone()
  async get(@CurrentUser() user: User, @Param("id") id: string) {
    const invoice = invoices.find((i) => i.id === id);
    if (!invoice || !(await this.authorization.can(InvoicePolicy, "view", user, invoice))) {
      throw new NotFoundException(`Invoice ${id} not found`);
    }
    return invoice;
  }
}

@Module({
  imports: [AuthenticationModule.forRoot({}), AuthorizationModule.forRoot()],
  controllers: [InvoicesController],
  providers: [HeaderAuth, InvoicePolicy],
})
class AppModule {}
```

```http
GET /invoices/100
X-User: alice
GET /invoices/101
X-User: alice
GET /invoices/102
X-User: alice
```

**18.** Що поверне сервер? `authorize()` у власному guard'і.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, UseGuards } from "@nestjs/common";
import { AuthenticationModule, AuthenticationProvider, AuthenticationRegistry } from "@nestjs/authentication";
import { AuthorizationModule, AuthorizationService, Can, Policy } from "@nestjs/authorization";

interface User {
  id: string;
  roles: string[];
}

const users: Record<string, User> = { alice: { id: "alice", roles: [] } };

@Injectable()
class HeaderAuth extends AuthenticationProvider<User> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }
  authenticate(context: ExecutionContext) {
    const name = this.header(context, "x-user");
    return name && users[name] ? { user: users[name] } : null;
  }
}

@Policy()
class BetaPolicy {
  use(user: User | null) {
    return !!user?.roles.includes("beta");
  }
}

@Injectable()
class BetaGuard implements CanActivate {
  constructor(private readonly authorization: AuthorizationService) {}
  async canActivate(context: ExecutionContext) {
    await this.authorization.authorize(BetaPolicy, "use", context.switchToHttp().getRequest().user ?? null);
    return true;
  }
}

@Injectable()
class BetaCanGuard implements CanActivate {
  constructor(private readonly authorization: AuthorizationService) {}
  canActivate(context: ExecutionContext) {
    return this.authorization.can(BetaPolicy, "use", context.switchToHttp().getRequest().user ?? null);
  }
}

@Controller("beta")
@Can.Anyone()
class BetaController {
  @Get("authorize")
  @UseGuards(BetaGuard)
  a() {
    return "a";
  }

  @Get("can")
  @UseGuards(BetaCanGuard)
  b() {
    return "b";
  }
}

@Module({
  imports: [AuthenticationModule.forRoot({}), AuthorizationModule.forRoot()],
  controllers: [BetaController],
  providers: [HeaderAuth, BetaPolicy],
})
class AppModule {}
```

```http
GET /beta/authorize
X-User: alice
GET /beta/can
X-User: alice
```

**19.** Що поверне сервер? Перевірка параметра маршруту порівнює з числом.

```ts
import { Controller, ExecutionContext, Get, Injectable, Module, Param, ParseIntPipe } from "@nestjs/common";
import { AuthenticationModule, AuthenticationProvider, AuthenticationRegistry } from "@nestjs/authentication";
import { AuthorizationModule, Can, Policy } from "@nestjs/authorization";

interface User {
  id: number;
  roles: string[];
}

const users: Record<string, User> = { alice: { id: 7, roles: [] } };

@Injectable()
class HeaderAuth extends AuthenticationProvider<User> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }
  authenticate(context: ExecutionContext) {
    const name = this.header(context, "x-user");
    return name && users[name] ? { user: users[name] } : null;
  }
}

@Policy()
class AccountPolicy {
  view(user: User | null, accountId: number) {
    return user?.id === accountId;
  }
  viewLoose(user: User | null, accountId: number) {
    return user?.id === Number(accountId);
  }
}

@Controller("accounts")
class AccountsController {
  @Get(":id")
  @Can(AccountPolicy, "view", (ctx) => [ctx.switchToHttp().getRequest().params.id as number] as const)
  get(@Param("id", ParseIntPipe) id: number) {
    return { id };
  }

  @Get(":id/loose")
  @Can(AccountPolicy, "viewLoose", (ctx) => [ctx.switchToHttp().getRequest().params.id as number] as const)
  loose(@Param("id", ParseIntPipe) id: number) {
    return { id };
  }
}

@Module({
  imports: [AuthenticationModule.forRoot({}), AuthorizationModule.forRoot()],
  controllers: [AccountsController],
  providers: [HeaderAuth, AccountPolicy],
})
class AppModule {}
```

```http
GET /accounts/7
X-User: alice
GET /accounts/7/loose
X-User: alice
GET /accounts/abc/loose
X-User: alice
```

**20.** Що поверне сервер? Функція аргументів кидає `BadRequestException`.

```ts
import { BadRequestException, Controller, ExecutionContext, Get, Injectable, Module, Query } from "@nestjs/common";
import { AuthenticationModule, AuthenticationProvider, AuthenticationRegistry } from "@nestjs/authentication";
import { AuthorizationModule, Can, Policy } from "@nestjs/authorization";

interface User {
  id: string;
  roles: string[];
}

const users: Record<string, User> = { alice: { id: "alice", roles: [] } };

@Injectable()
class HeaderAuth extends AuthenticationProvider<User> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }
  authenticate(context: ExecutionContext) {
    const name = this.header(context, "x-user");
    return name && users[name] ? { user: users[name] } : null;
  }
}

@Policy()
class ExportPolicy {
  export(user: User | null, tenant: string) {
    return !!user && tenant === "acme";
  }
}

const tenantFromQuery = (ctx: ExecutionContext) => {
  const tenant = ctx.switchToHttp().getRequest().query.tenant;
  if (typeof tenant !== "string") {
    throw new BadRequestException("tenant is required");
  }
  return [tenant] as const;
};

@Controller("export")
class ExportController {
  @Get()
  @Can(ExportPolicy, "export", tenantFromQuery)
  run(@Query("tenant") tenant: string) {
    return `export ${tenant}`;
  }
}

@Module({
  imports: [AuthenticationModule.forRoot({}), AuthorizationModule.forRoot()],
  controllers: [ExportController],
  providers: [HeaderAuth, ExportPolicy],
})
class AppModule {}
```

```http
GET /export?tenant=acme
X-User: alice
GET /export?tenant=globex
X-User: alice
GET /export
X-User: alice
```

**21.** Що надрукує програма? Дві паралельні спроби повернути гроші за одне замовлення.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AuthorizationModule, AuthorizationService, Policy } from "@nestjs/authorization";

interface Order {
  id: string;
  status: "paid" | "refunded";
}

const order: Order = { id: "1", status: "paid" };
const payouts: string[] = [];

@Policy()
class OrderPolicy {
  refund(_user: object, o: Order) {
    return o.status === "paid";
  }
}

@Injectable()
class RefundsService {
  constructor(private readonly authorization: AuthorizationService) {}

  async refund(o: Order) {
    await this.authorization.authorize(OrderPolicy, "refund", { id: "sam" }, o);
    await new Promise((resolve) => setTimeout(resolve, 10));
    payouts.push(o.id);
    o.status = "refunded";
  }
}

@Module({ imports: [AuthorizationModule.forRoot()], providers: [OrderPolicy, RefundsService] })
class AppModule {}

const service = (await NestFactory.createApplicationContext(AppModule)).get(RefundsService);
const results = await Promise.allSettled([service.refund(order), service.refund(order)]);
console.log(results.map((r) => r.status), payouts);
try {
  await service.refund(order);
} catch (error) {
  console.log((error as Error).constructor.name, (error as { reason: string }).reason);
}
```

**22.** Що поверне сервер? `before()` повертає `false`.

```ts
import { Controller, ExecutionContext, Get, Injectable, Module } from "@nestjs/common";
import { AuthenticationModule, AuthenticationProvider, AuthenticationRegistry } from "@nestjs/authentication";
import { AuthorizationModule, Can, Policy, type PolicyBefore } from "@nestjs/authorization";

interface User {
  id: string;
  roles: string[];
  suspended?: boolean;
}

const users: Record<string, User> = { sam: { id: "sam", roles: ["staff"] }, tom: { id: "tom", roles: ["staff"], suspended: true } };

@Injectable()
class HeaderAuth extends AuthenticationProvider<User> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }
  authenticate(context: ExecutionContext) {
    const name = this.header(context, "x-user");
    return name && users[name] ? { user: users[name] } : null;
  }
}

@Policy()
class CatalogPolicy implements PolicyBefore<User> {
  before(user: User | null) {
    if (user?.suspended) {
      return false;
    }
  }
  edit(user: User | null) {
    return !!user?.roles.includes("staff");
  }
}

@Controller("catalog")
class CatalogController {
  @Get("edit")
  @Can(CatalogPolicy, "edit")
  edit() {
    return "editing";
  }
}

@Module({
  imports: [AuthenticationModule.forRoot({}), AuthorizationModule.forRoot()],
  controllers: [CatalogController],
  providers: [HeaderAuth, CatalogPolicy],
})
class AppModule {}
```

```http
GET /catalog/edit
X-User: sam
GET /catalog/edit
X-User: tom
```

**23.** Чому перевірку «чи може користувач бачити це замовлення» не роблять у guard'і, завантаживши замовлення за `:id` з URL?

### Рівень 4. Порядок, налаштування, тестування

**24.** Що станеться при запуску? `AuthorizationModule` імпортовано перед `AuthenticationModule`.

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AuthenticationModule } from "@nestjs/authentication";
import { AuthorizationModule, Can, Policy } from "@nestjs/authorization";

@Policy()
class StaffPolicy {
  enter(user: object | null) {
    return !!user;
  }
}

@Controller("staff")
class StaffController {
  @Get()
  @Can(StaffPolicy, "enter")
  get() {
    return "staff";
  }
}

@Module({ imports: [AuthorizationModule.forRoot(), AuthenticationModule.forRoot({})], controllers: [StaffController], providers: [StaffPolicy] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.init();
```

**25.** Що поверне сервер? Власна автентифікація кладе користувача в `request.account`, а `getUser` підказує, де його шукати.

```ts
import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { AuthorizationModule, Can, Policy } from "@nestjs/authorization";

interface Account {
  id: string;
  plan: "free" | "pro";
}

const accounts: Record<string, Account> = { a1: { id: "a1", plan: "free" }, a2: { id: "a2", plan: "pro" } };

@Injectable()
class AccountGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest();
    request.account = accounts[request.headers["x-account"]] ?? null;
    return true;
  }
}

@Policy()
class FeaturePolicy {
  exportCsv(account: Account | null) {
    return account?.plan === "pro";
  }
}

@Controller("reports")
class ReportsController {
  @Get("csv")
  @Can(FeaturePolicy, "exportCsv")
  csv() {
    return "a,b,c";
  }
}

@Module({
  imports: [AuthorizationModule.forRoot({ getUser: (context) => context.switchToHttp().getRequest().account })],
  controllers: [ReportsController],
  providers: [{ provide: APP_GUARD, useClass: AccountGuard }, FeaturePolicy],
})
class AppModule {}
```

```http
GET /reports/csv
X-Account: a2
GET /reports/csv
X-Account: a1
GET /reports/csv
```

**26.** Що надрукує програма? Події відмов для маршруту без декларації і для `@Can()`.

```ts
import { Controller, ExecutionContext, Get, Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AuthenticationModule, AuthenticationProvider, AuthenticationRegistry } from "@nestjs/authentication";
import { AuthorizationEvents, AuthorizationModule, Can, Policy } from "@nestjs/authorization";

interface User {
  id: string;
  roles: string[];
}

const users: Record<string, User> = { alice: { id: "alice", roles: [] } };

@Injectable()
class HeaderAuth extends AuthenticationProvider<User> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }
  authenticate(context: ExecutionContext) {
    const name = this.header(context, "x-user");
    return name && users[name] ? { user: users[name] } : null;
  }
}

@Policy()
class AdminPolicy {
  enter(user: User | null) {
    return !!user?.roles.includes("admin");
  }
}

@Controller()
class AppController {
  @Get("admin")
  @Can(AdminPolicy, "enter")
  admin() {
    return "admin";
  }

  @Get("forgotten")
  forgotten() {
    return "forgotten";
  }
}

@Module({
  imports: [AuthenticationModule.forRoot({}), AuthorizationModule.forRoot()],
  controllers: [AppController],
  providers: [HeaderAuth, AdminPolicy],
})
class AppModule {}

const app = await NestFactory.create(AppModule);
app.get(AuthorizationEvents).events$.subscribe((e) => console.log(e.type, e.policy, e.ability, e.reason, e.handler, (e.user as User | null)?.id ?? null));
await app.listen(0);
const url = await app.getUrl();
for (const path of ["/admin", "/forgotten"]) {
  console.log(path, (await fetch(url + path, { headers: { "x-user": "alice" } })).status);
}
await app.close();
```

**27.** Що надрукує програма? Підміна політики в тесті.

```ts
import { Controller, ExecutionContext, Get, Injectable, Module } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { AuthenticationModule, AuthenticationProvider, AuthenticationRegistry } from "@nestjs/authentication";
import { AuthorizationModule, Can, Policy } from "@nestjs/authorization";

interface User {
  id: string;
  roles: string[];
}

const users: Record<string, User> = { alice: { id: "alice", roles: [] } };

@Injectable()
class HeaderAuth extends AuthenticationProvider<User> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }
  authenticate(context: ExecutionContext) {
    const name = this.header(context, "x-user");
    return name && users[name] ? { user: users[name] } : null;
  }
}

@Policy()
class BillingPolicy {
  view(user: User | null) {
    return !!user?.roles.includes("finance");
  }
}

@Controller("billing")
class BillingController {
  @Get()
  @Can(BillingPolicy, "view")
  view() {
    return "billing";
  }
}

@Module({
  imports: [AuthenticationModule.forRoot({}), AuthorizationModule.forRoot()],
  controllers: [BillingController],
  providers: [HeaderAuth, BillingPolicy],
})
class AppModule {}

for (const override of [false, true]) {
  const builder = Test.createTestingModule({ imports: [AppModule] });
  if (override) {
    builder.overrideProvider(BillingPolicy).useValue({ view: () => true });
  }
  const app = (await builder.compile()).createNestApplication({ logger: false });
  await app.listen(0);
  const res = await fetch(`${await app.getUrl()}/billing`, { headers: { "x-user": "alice" } });
  console.log(override ? "overridden" : "real", res.status);
  await app.close();
}
```

**28.** Що надрукує програма? Unit-тест політики з підміненою залежністю.

```ts
import { Injectable } from "@nestjs/common";
import { Policy } from "@nestjs/authorization";

interface User {
  id: string;
  roles: string[];
}

@Injectable()
class LimitsService {
  async maxDiscount(_user: User) {
    return 10;
  }
}

@Policy()
class DiscountPolicy {
  constructor(private readonly limits: LimitsService) {}

  async apply(user: User, percent: number) {
    return user.roles.includes("sales") && percent <= (await this.limits.maxDiscount(user));
  }
}

const limits = new LimitsService();
const policy = new DiscountPolicy(limits);
const sue = { id: "sue", roles: ["sales"] };
console.log(await policy.apply(sue, 10), await policy.apply(sue, 15), await policy.apply({ id: "x", roles: [] }, 1));
limits.maxDiscount = async () => 20;
console.log(await policy.apply(sue, 15));
```

**29.** Що станеться при запуску? Політика залежить від request-scoped провайдера.

```ts
import { Injectable, Module, Scope } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AuthorizationModule, Policy } from "@nestjs/authorization";

@Injectable({ scope: Scope.REQUEST })
class RequestInfo {
  ip = "";
}

@Policy()
class GeoPolicy {
  constructor(private readonly info: RequestInfo) {}
  access(_user: object | null) {
    return this.info.ip.startsWith("10.");
  }
}

@Module({ imports: [AuthorizationModule.forRoot()], providers: [RequestInfo, GeoPolicy] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.init();
```

**30.** Що надрукує програма? `can()` з політикою, якої немає в застосунку.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AuthorizationModule, AuthorizationService, MissingPolicyError, Policy } from "@nestjs/authorization";

@Policy()
class GhostPolicy {
  see(_user: object | null) {
    return true;
  }
}

@Module({ imports: [AuthorizationModule.forRoot()] })
class AppModule {}

const authorization = (await NestFactory.createApplicationContext(AppModule)).get(AuthorizationService);
try {
  console.log(await authorization.can(GhostPolicy, "see", null));
} catch (error) {
  console.log(error instanceof MissingPolicyError, (error as Error).message.split(".")[0]);
}
```

**31.** Чому глобальний `CacheInterceptor` (кешування відповідей за URL) небезпечний на маршрутах, де права перевіряються для конкретного запису?

**32.** Що поверне сервер? `before()` повертає `true` для адміністратора.

```ts
import { Controller, ExecutionContext, Get, Injectable, Module } from "@nestjs/common";
import { AuthenticationModule, AuthenticationProvider, AuthenticationRegistry } from "@nestjs/authentication";
import { AuthorizationModule, Can, Policy, type PolicyBefore } from "@nestjs/authorization";

interface User {
  id: string;
  roles: string[];
}

interface Order {
  id: string;
  status: "paid" | "shipped";
}

const users: Record<string, User> = { ada: { id: "ada", roles: ["admin"] }, sam: { id: "sam", roles: ["staff"] } };
const orders: Record<string, Order> = { "1": { id: "1", status: "paid" }, "2": { id: "2", status: "shipped" } };

@Injectable()
class HeaderAuth extends AuthenticationProvider<User> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }
  authenticate(context: ExecutionContext) {
    const name = this.header(context, "x-user");
    return name && users[name] ? { user: users[name] } : null;
  }
}

@Policy()
class OrderPolicy implements PolicyBefore<User> {
  before(user: User | null) {
    if (user?.roles.includes("admin")) {
      return true;
    }
  }
  refund(user: User | null, orderId: string) {
    return !!user?.roles.includes("staff") && orders[orderId]?.status === "paid";
  }
}

@Controller("orders")
class OrdersController {
  @Get(":id/refund")
  @Can(OrderPolicy, "refund", (ctx) => [ctx.switchToHttp().getRequest().params.id as string] as const)
  refund() {
    return "refunded";
  }
}

@Module({
  imports: [AuthenticationModule.forRoot({}), AuthorizationModule.forRoot()],
  controllers: [OrdersController],
  providers: [HeaderAuth, OrderPolicy],
})
class AppModule {}
```

```http
GET /orders/1/refund
X-User: sam
GET /orders/2/refund
X-User: sam
GET /orders/2/refund
X-User: ada
```

**33.** Що поверне сервер? Здатність кидає помилку.

```ts
import { Controller, ExecutionContext, Get, Injectable, Module } from "@nestjs/common";
import { AuthenticationModule, AuthenticationProvider, AuthenticationRegistry } from "@nestjs/authentication";
import { AuthorizationModule, Can, Policy } from "@nestjs/authorization";

interface User {
  id: string;
  roles: string[];
}

const users: Record<string, User> = { ann: { id: "ann", roles: [] } };

@Injectable()
class HeaderAuth extends AuthenticationProvider<User> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }
  authenticate(context: ExecutionContext) {
    const name = this.header(context, "x-user");
    return name && users[name] ? { user: users[name] } : null;
  }
}

@Injectable()
class QuotaService {
  async remaining(_userId: string): Promise<number> {
    throw new Error("quota service unavailable");
  }
}

@Policy()
class UploadPolicy {
  constructor(private readonly quota: QuotaService) {}

  async upload(user: User | null) {
    return !!user && (await this.quota.remaining(user.id)) > 0;
  }
}

@Controller("uploads")
class UploadsController {
  @Get()
  @Can(UploadPolicy, "upload")
  upload() {
    return "uploaded";
  }
}

@Module({
  imports: [AuthenticationModule.forRoot({}), AuthorizationModule.forRoot()],
  controllers: [UploadsController],
  providers: [HeaderAuth, QuotaService, UploadPolicy],
})
class AppModule {}
```

```http
GET /uploads
X-User: ann
```

**34.** Що поверне сервер? `@Can()` на класі і `@Public()` на методі.

```ts
import { Controller, ExecutionContext, Get, Injectable, Module } from "@nestjs/common";
import { AuthenticationModule, AuthenticationProvider, AuthenticationRegistry, Public } from "@nestjs/authentication";
import { AuthorizationModule, Can, Policy } from "@nestjs/authorization";

interface User {
  id: string;
  roles: string[];
}

const users: Record<string, User> = { ann: { id: "ann", roles: [] } };
const calls: string[] = [];

@Injectable()
class HeaderAuth extends AuthenticationProvider<User> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }
  authenticate(context: ExecutionContext) {
    const name = this.header(context, "x-user");
    return name && users[name] ? { user: users[name] } : null;
  }
}

@Policy()
class DocsPolicy {
  read(user: User | null) {
    calls.push(user?.id ?? "guest");
    return !!user;
  }
}

@Controller("docs")
@Can(DocsPolicy, "read")
class DocsController {
  @Get()
  list() {
    return "docs";
  }

  @Get("status")
  @Public()
  status() {
    return calls;
  }
}

@Module({
  imports: [AuthenticationModule.forRoot({}), AuthorizationModule.forRoot()],
  controllers: [DocsController],
  providers: [HeaderAuth, DocsPolicy],
})
class AppModule {}
```

```http
GET /docs
X-User: ann
GET /docs/status
GET /docs/status
X-User: ann
```

**35.** Що поверне сервер? `authorize()` в обробнику з необов'язковою автентифікацією.

```ts
import { Controller, ExecutionContext, Get, Injectable, Module, Param } from "@nestjs/common";
import { AuthenticationModule, AuthenticationProvider, AuthenticationRegistry, Authenticate, CurrentUser } from "@nestjs/authentication";
import { AuthorizationModule, AuthorizationService, Can, Policy } from "@nestjs/authorization";

interface User {
  id: string;
  roles: string[];
}

const users: Record<string, User> = { ann: { id: "ann", roles: [] }, bob: { id: "bob", roles: [] } };
const posts: Record<string, { authorId: string; draft: boolean }> = { "1": { authorId: "ann", draft: false }, "2": { authorId: "ann", draft: true } };

@Injectable()
class HeaderAuth extends AuthenticationProvider<User> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }
  authenticate(context: ExecutionContext) {
    const name = this.header(context, "x-user");
    return name && users[name] ? { user: users[name] } : null;
  }
}

@Policy()
class PostPolicy {
  view(user: User | null, post: { authorId: string; draft: boolean }) {
    return !post.draft || post.authorId === user?.id;
  }
}

@Controller("posts")
class PostsController {
  constructor(private readonly authorization: AuthorizationService) {}

  @Get(":id")
  @Authenticate({ optional: true })
  @Can.Anyone()
  async get(@CurrentUser() user: User | null, @Param("id") id: string) {
    await this.authorization.authorize(PostPolicy, "view", user, posts[id]);
    return id;
  }
}

@Module({
  imports: [AuthenticationModule.forRoot({}), AuthorizationModule.forRoot()],
  controllers: [PostsController],
  providers: [HeaderAuth, PostPolicy],
})
class AppModule {}
```

```http
GET /posts/1
GET /posts/2
GET /posts/2
X-User: bob
GET /posts/2
X-User: ann
```

### Рівень 5. Практика

**36.** Напишіть guard ролей, що **відмовляє за замовчуванням**: маршрут має мати або `@Roles(...)`, або `@AnyRole()`; інакше 403 `"No access rule declared"`. Гість — 401. Метод перекриває клас. Перевірте на контролері з `@Roles(["staff"])` на класі: `GET /reports` без власних декларацій, `GET /reports/public` з `@AnyRole()`, `GET /reports/admin` з `@Roles(["admin"])`, і `GET /other` в іншому контролері без декларацій, для користувача `sam` (`staff`).

**37.** Напишіть `ProjectPolicy` для проєктів із учасниками (ReBAC): `view` — учасник або власник, `edit` — лише власник, `delete` — власник, і лише якщо в проєкті немає відкритих задач. Членство дає інжектований `MembershipService.roleIn(userId, projectId)` (`"owner" | "member" | null`). Маршрути: `GET /projects/:id`, `PATCH /projects/:id`, `DELETE /projects/:id`, перевірки — у сервісі після завантаження проєкту; чужий проєкт — 404.

**38.** Напишіть `OrdersRepository.findVisible(user)` на TypeORM: персонал (`can(OrderPolicy, "viewAll")`) бачить усі замовлення, інші — лише свої; фільтр — у SQL, а не в JavaScript. Порахуйте SQL-запити для кожного випадку і надрукуйте `id` замовлень.

**39.** Перепишіть повернення грошей так, щоб дві паралельні спроби не могли обидві пройти: політика перевіряє право (`staff`, статус `paid`), а сам запис — умовний `UPDATE ... WHERE status = 'paid'` на TypeORM; якщо `affected === 0`, сервіс кидає `ConflictException("Already refunded")`. Запустіть дві паралельні спроби і третю після них, надрукуйте результати.

**40.** Напишіть `before()` для `DocumentPolicy`, що пропускає адміністратора в усіх здатностях, **крім** `publish` (публікація завжди вимагає, щоб документ пройшов рецензію). Назву здатності типізуйте як `Ability<DocumentPolicy>`, щоб опечатка у виключенні не компілювалася. Перевірте через `AuthorizationService.can` для адміністратора і звичайного автора.

**41.** Опишіть, як побудувати авторизацію в multi-tenant SaaS (організації, у кожній — учасники з ролями; користувач може належати до кількох організацій).

**42.** Як приховати окремі поля відповіді залежно від прав (наприклад, `costPrice` товару бачить лише персонал)? Де живе рішення і хто його застосовує?

**43.** Чим `@nestjs/authorization` відрізняється від підходу з CASL (`@casl/ability`), і коли який обрати?

**44.** Що треба врахувати, щоб авторизація працювала для WebSocket-шлюзів і мікросервісних обробників так само, як для HTTP?

**45.** Як організувати аудит відмов в авторизації, не перетворивши лог на смітник і не порушивши приватність?

**46.** Що поверне сервер? Перевірка в сервісі з `can()` і маршрут без `@Authenticate({ optional })` для гостя.

```ts
import { Controller, ExecutionContext, Get, Injectable, Module } from "@nestjs/common";
import { AuthenticationModule, AuthenticationProvider, AuthenticationRegistry, CurrentUser } from "@nestjs/authentication";
import { AuthorizationModule, AuthorizationService, Can, Policy } from "@nestjs/authorization";

interface User {
  id: string;
  roles: string[];
}

const users: Record<string, User> = { sam: { id: "sam", roles: ["staff"] } };

@Injectable()
class HeaderAuth extends AuthenticationProvider<User> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }
  authenticate(context: ExecutionContext) {
    const name = this.header(context, "x-user");
    return name && users[name] ? { user: users[name] } : null;
  }
}

@Policy()
class CatalogPolicy {
  viewDrafts(user: User | null) {
    return !!user?.roles.includes("staff");
  }
}

@Controller("catalog")
class CatalogController {
  constructor(private readonly authorization: AuthorizationService) {}

  @Get()
  @Can.Anyone()
  async list(@CurrentUser() user: User | null) {
    return (await this.authorization.can(CatalogPolicy, "viewDrafts", user)) ? ["kibble", "draft-bed"] : ["kibble"];
  }
}

@Module({
  imports: [AuthenticationModule.forRoot({}), AuthorizationModule.forRoot()],
  controllers: [CatalogController],
  providers: [HeaderAuth, CatalogPolicy],
})
class AppModule {}
```

```http
GET /catalog
X-User: sam
GET /catalog
```

**47.** Що надрукує програма? `AuthenticationContext` і `AuthorizationService` у фоновій задачі.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AuthenticationContext, AuthenticationModule } from "@nestjs/authentication";
import { AuthorizationError, AuthorizationModule, AuthorizationService, Policy } from "@nestjs/authorization";

interface User {
  id: string;
  roles: string[];
}

@Policy()
class ExportPolicy {
  run(user: User | null) {
    return !!user?.roles.includes("analyst");
  }
}

@Injectable()
class ExportJob {
  constructor(private readonly context: AuthenticationContext<User>, private readonly authorization: AuthorizationService) {}

  async execute() {
    await this.authorization.authorize(ExportPolicy, "run", this.context.user);
    return `export by ${this.context.requireUser().id}`;
  }
}

@Module({ imports: [AuthenticationModule.forRoot({}), AuthorizationModule.forRoot()], providers: [ExportPolicy, ExportJob] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
const context = app.get(AuthenticationContext);
const job = app.get(ExportJob);
for (const result of [null, { user: { id: "bob", roles: [] } }, { user: { id: "ann", roles: ["analyst"] } }]) {
  try {
    console.log(await context.run(result, () => job.execute()));
  } catch (error) {
    console.log(error instanceof AuthorizationError, (error as AuthorizationError).reason, (error as AuthorizationError).status);
  }
}
```

**48.** Адміністратор забрав у Сема роль `staff`, але Сем ще годину може повертати гроші. Чому так стається і як це виправити?

**49.** Як систематично тестувати авторизацію, щоб нова кінцева точка не з'явилася без перевірки прав?

**50.** Фронтенд ховає кнопку «Повернути гроші» для тих, кому не можна. Чи вистачає цього, і як фронтенд має дізнаватися, що показувати?

### Відповіді

1. Результат:

   ```text
   GET /products
   → 403 {"message":"needs [\"staff\"]","error":"Forbidden","statusCode":403}
   POST /products/purge
   X-User: sam
   → 201 purged
   POST /products/purge
   X-User: ada
   → 201 purged
   ```
   `getAllAndMerge` об'єднує масиви методу й класу: `list` усе одно вимагає `staff` (порожній масив нічого не скасовує), а `purge` вимагає `staff` **або** `admin` — саме через `some`. Так легко отримати права ширші, ніж задумано. Для «метод уточнює клас» потрібен `getAllAndOverride`.

2. Результат:

   ```text
   GET /admin
   X-User: ada
   → 403 {"message":"user=null","error":"Forbidden","statusCode":403}
   ```
   Глобальні guard'и з `APP_GUARD` виконуються в порядку реєстрації провайдерів, тож перевірка ролі бачить ще порожній `request.user`. Автентифікацію реєструють першою — або в окремому модулі, імпортованому раніше.

3. Результат:

   ```text
   GET /reports
   → 500 {"statusCode":500,"message":"Internal server error"}
   ```
   `TypeError` у guard'і — не `HttpException`, тож гість отримує 500 замість 401, а лог заповнюється «збоями сервера». Guard авторизації мусить окремо обробити відсутнього користувача.

4. Результат:

   ```text
   POST /orders/1/refund
   X-User: sue
   → 201 refunded
   POST /orders/1/refund
   X-User: max
   → 403 {"message":"missing orders:refund","error":"Forbidden","statusCode":403}
   ```
   Код перевіряє **дозволи**, а відповідність «роль → дозволи» живе в даних. Нову роль чи зміну її прав додають без змін у контролерах, а маршрут описує, що йому потрібно, а не хто ним може користуватися.

5. Результат:

   ```text
   GET /admin
   → 200 admin area
   ```
   Рядкові ключі не перевіряються компілятором: `"roles"` і `"role"` — різні метадані, guard не бачить вимоги й пропускає всіх. `Reflector.createDecorator<string[]>()` створює декоратор і ключ разом, тож розійтися вони не можуть, а тип значення відомий.

6. Результат:

   ```text
   PATCH /users/bob {"name":"pwned"}
   X-User: alice
   → 200 {"alice":{"name":"Alice"},"bob":{"name":"pwned"}}
   ```
   Це IDOR (insecure direct object reference) — найпоширеніша вразливість авторизації в API: автентифікація є, а перевірки «чи твій це запис» немає, і будь-який користувач змінює будь-кого, підставивши `id` в URL. Кожен маршрут з ідентифікатором у шляху потребує перевірки права на **цей** запис.

7. Токен — знімок на момент видачі. Якщо роль у токені, то відкликання ролі (звільнений співробітник, помилково видане `admin`) не діє, доки живе access token, а з refresh-токенами, що копіюють claims, — до кінця всієї сім'ї. До того ж роль у токені — дані, які ніхто не перевіряє при кожному запиті, і помилка у видачі токенів (наприклад, ролі з тіла запиту) стає ескалацією привілеїв. Тому користувача з ролями завантажують на кожен запит (`validate()`) і кешують коротко. Прийнятно, коли токени видає зовнішній identity provider для багатьох сервісів, access token живе кілька хвилин, а ризик кількох хвилин застарілих прав свідомо прийнято; тоді ролі — це `scope`/групи, які перевіряє і сам провайдер.

8. Результат:

   ```text
   GET /reports
   X-User: sam
   → 403 {"message":"Forbidden","statusCode":403}
   GET /reports/export
   X-User: sam
   → 200 csv
   ```
   Дозволяє лише буквальний `true`. Здатність, що випадково повертає рядок, об'єкт чи число, **відмовляє**: помилка в правилі закриває доступ, а не відкриває його.

9. Результат:

   ```text
   GET /none
   → 401 {"message":"Unauthorized","statusCode":401,"errorCode":"missing_credentials"}
   GET /none
   X-User: alice
   → 403 {"message":"Forbidden","statusCode":403}
   GET /anyone
   → 401 {"message":"Unauthorized","statusCode":401,"errorCode":"missing_credentials"}
   GET /anyone
   X-User: alice
   → 200 anyone
   GET /public
   → 200 public
   ```
   Без декларації маршрут закритий для всіх. `@Can.Anyone()` пускає всіх, кого пропустила автентифікація, — а без `optional` вона гостя не пропускає (401 від автентифікації, з `missing_credentials`). `@Public()` відкриває маршрут і для автентифікації, і для авторизації.

10. Результат:

   ```text
   GET /backoffice/revenue
   X-User: sam
   → 403 {"message":"Forbidden","statusCode":403}
   GET /backoffice/revenue
   X-User: ada
   → 200 revenue
   GET /backoffice/status
   X-User: alice
   → 401 {"message":"Unauthorized","statusCode":401,"errorCode":"missing_credentials"}
   GET /backoffice/status
   X-User: sam
   → 200 status
   ```
   Вимоги класу і методу **складаються**: `revenue` вимагає і `enter`, і `seeRevenue`. `@Can.Anyone()` на методі знімає вимогу класу. Невідомий `X-User: alice` — гість, і `@Can.Anyone()` не допомагає: маршрут усе одно вимагає автентифікації.

11. `💥 MissingPolicyError: @Can(InvoicePolicy, 'view') on InvoicesController.list: InvoicePolicy is not registered. Add it to the providers of a module, or to AuthorizationModule.forRoot({ policies }).`. Перевірка відбувається під час ініціалізації застосунку (`init()`, який викликає й `listen()`), коли модуль авторизації обходить усі маршрути: помилка називає обробник і пропонує два способи виправлення. Забута реєстрація не доживе до першого запиту.

12. Результат:

   ```text
   GET /admin/catalog
   X-User: sam
   → 200 editor
   ```
   Модуль авторизації сам знаходить усі провайдери з `@Policy()` у застосунку, незалежно від `exports`. Але інжектувати політику в сервіс іншого модуля напряму звичайні правила DI вже не дозволять — і не треба: сервіси питають через `AuthorizationService`.

13. Результат:

   ```text
   GET /preview
   → 401 {"message":"Unauthorized","statusCode":401}
   GET /preview
   X-User: alice
   → 401 {"message":"Unauthorized","statusCode":401}
   ```
   `@Public()` знімає автентифікацію (облікові дані навіть не читаються), але явний `@Can()` на методі все одно виконується — з користувачем `null`. Тому навіть Аліса тут гість і отримує 401: для маршруту «гостю одне, користувачу інше» потрібен `@Authenticate({ optional: true })`, а не `@Public()`.

14. Результат:

   ```text
   ✗ рядок 26, TS2345: Argument of type 'User | null' is not assignable to parameter of type 'User'.
   ✗ рядок 27, TS2345: Argument of type 'number' is not assignable to parameter of type 'string'.
   ✗ рядок 33, TS2345: Argument of type '"viewAll"' is not assignable to parameter of type '"no ability of this policy works in @Can(): its user parameter must be typed User | null"'.
   ```
   Здатності приймають лише `User`, тож маршрутна перевірка (`@Can`) для них неможлива — guard не гарантує користувача. Це підштовхує до правильного рішення: або параметр `User | null`, якщо правило має сенс для гостя, або перевірка в сервісі, де користувач уже точно є.

15. `@Can.Anyone()` — це свідоме «ця перевірка не на маршруті»: guard пускає всіх, кого пропустила автентифікація. Безпечно це лише в двох випадках: маршрут справді не потребує прав (профіль самого користувача, публічний каталог для залогінених), або сервіс, який він викликає, **сам** виконує `authorize()`/фільтрує запит. Типова помилка — поставити `@Can.Anyone()`, щоб «прибрати 403», і забути перевірку в сервісі: тоді маршрут відкритий кожному користувачу (класичний IDOR). На review перевіряють: чи кожен шлях сервісу, що повертає чи змінює запис, викликає `authorize()` з цим записом; чи списки фільтруються в запиті; чи є тест, де чужий користувач отримує 403/404. Перевірку параметра URL (`customerId`) надійніше лишити на маршруті через третій аргумент `@Can()`: подальша правка обробника не зможе її «загубити».

16. Результат:

   ```text
   GET /orders
   X-User: alice
   → 200 ["1:false","2:false"]
   GET /orders
   X-User: sam
   → 200 ["1:true","2:false","3:true"]
   ```
   Прапорець обчислено тією самою здатністю, яку перевіряє маршрут повернення, тож кнопка на фронтенді і сервер не розійдуться. Ціна — виклик здатності на кожен рядок: асинхронну роботу в ній (ліміти з бази) кешують.

17. Результат:

   ```text
   GET /invoices/100
   X-User: alice
   → 200 {"id":"100","userId":"alice"}
   GET /invoices/101
   X-User: alice
   → 404 {"message":"Invoice 101 not found","error":"Not Found","statusCode":404}
   GET /invoices/102
   X-User: alice
   → 404 {"message":"Invoice 102 not found","error":"Not Found","statusCode":404}
   ```
   Відповіді для «чужого» і «неіснуючого» однакові, тож перебором послідовних номерів не дізнатися, скільки рахунків існує і які з них є. 403 доречний, коли існування запису не таємниця (публічні проєкти, товари).

18. Результат:

   ```text
   GET /beta/authorize
   X-User: alice
   → 500 {"statusCode":500,"message":"Internal server error"}
   GET /beta/can
   X-User: alice
   → 403 {"message":"Forbidden resource","error":"Forbidden","statusCode":403}
   ```
   `AuthorizationError` перетворюється на 401/403 лише тоді, коли залишає **обробник** (через interceptor модуля). Guard виконується раніше, тож помилка доходить до вбудованого фільтра як невідома — 500. У власних guard'ах і middleware — `can()`; а ще краще — `@Can()` на маршруті.

19. Результат:

   ```text
   GET /accounts/7
   X-User: alice
   → 403 {"message":"Forbidden","statusCode":403}
   GET /accounts/7/loose
   X-User: alice
   → 200 {"id":7}
   GET /accounts/abc/loose
   X-User: alice
   → 403 {"message":"Forbidden","statusCode":403}
   ```
   Функція аргументів виконується в guard'і, **до** pipes: `params.id` ще рядок `"7"`, і `as number` лише обманює компілятор. Строге `7 === "7"` — `false`, тож власниця отримала 403. Значення з URL у функції аргументів перетворюють і перевіряють самі; для `abc` здатність відмовила раніше, ніж `ParseIntPipe` дав би 400.

20. Результат:

   ```text
   GET /export?tenant=acme
   X-User: alice
   → 200 export acme
   GET /export?tenant=globex
   X-User: alice
   → 403 {"message":"Forbidden","statusCode":403}
   GET /export
   X-User: alice
   → 400 {"message":"tenant is required","error":"Bad Request","statusCode":400}
   ```

21. Результат:

   ```text
   ▶ [ 'fulfilled', 'fulfilled' ] [ '1', '1' ]
   ▶ AuthorizationError forbidden
   ```
   Перевірка прав і запис — два кроки, між якими стан може змінитися: обидва запити побачили `paid` і обидва виплатили гроші. Авторизація не замінює атомарності: сам запис має бути умовним (`UPDATE orders SET status = 'refunded' WHERE id = :id AND status = 'paid'`, перевірити `affected`), а платіжному провайдеру передають ідемпотентний ключ.

22. Результат:

   ```text
   GET /catalog/edit
   X-User: sam
   → 200 editing
   GET /catalog/edit
   X-User: tom
   → 403 {"message":"Forbidden","statusCode":403}
   ```
   `before()` вирішує за всі здатності політики: `false` — відмова незалежно від них, `undefined` — нехай вирішує здатність. Зручно для глобальних заборон (заблокований обліковий запис). Але блокування краще робити ще раніше, в автентифікації (`validate()` повертає `null`): тоді заблокований не проходить жоден маршрут, а не лише маршрути цієї політики.

23. Guard виконується до обробника й до pipes. Щоб перевірити запис, guard мусив би його завантажити, а потім обробник завантажив би його вдруге: подвійний запит до бази і ризик, що між ними запис змінився. До того ж для неіснуючого `id` guard відповів би 403 (немає запису — немає права) раніше, ніж обробник відповів би 404, а невалідний `id` дійшов би до бази раніше, ніж `ParseIntPipe` відповів би 400. Нарешті, перевірка в guard'і прив'язана до HTTP-маршруту: той самий сервіс, викликаний з GraphQL-resolver'а чи обробника черги, лишився б без перевірки. Тому на маршруті перевіряють лише те, що не потребує запису (роль, ідентифікатор з URL як рядок), а запис — у сервісі після завантаження, через `authorize()`.

24. `💥 Error: AuthorizationGuard runs before AuthenticationGuard, so @Can() on StaffController.get would see every caller as a guest. Nest runs global guards in module import order: import AuthenticationModule before AuthorizationModule.`. Nest виконує глобальні guard'и в порядку імпорту модулів, тож guard авторизації спрацював би раніше за автентифікацію і бачив би кожного як гостя: персонал отримував би 401. Пакет розпізнає `AuthenticationGuard` за міткою і відмовляється стартувати, якщо той другий. З чужим guard'ом автентифікації (Passport) він може судити лише з назви класу і лише пише помилку в лог — тому порядок варто покрити e2e-тестом.

25. Результат:

   ```text
   GET /reports/csv
   X-Account: a2
   → 200 a,b,c
   GET /reports/csv
   X-Account: a1
   → 403 {"message":"Forbidden","statusCode":403}
   GET /reports/csv
   → 401 {"message":"Unauthorized","statusCode":401}
   ```
   Пакет авторизації не залежить від `@nestjs/authentication`: йому потрібен лише «поточний користувач», за замовчуванням з `request.user`. «Користувачем» може бути будь-що — обліковий запис, тенант, API-клієнт. Власний guard, що встановлює користувача, мусить виконатися раніше за guard авторизації; пакет перевіряє порядок лише для `AuthenticationGuard`, тож для власних guard'ів його покривають e2e-тестом.

26. Результат:

   ```text
   ▶ denied AdminPolicy enter forbidden AppController.admin alice
   ▶ /admin 403
   ▶ denied null null forbidden AppController.forgotten alice
   ▶ /forgotten 403
   ```
   Подія `denied` з'являється і для явного `@Can()`, і для маршруту без декларації — там `policy` і `ability` дорівнюють `null`. Тож підписник на події одразу бачить забуті декларації в продакшні: відмова з `policy: null` — це майже завжди помилка розробника, а не спроба зламу.

27. Результат:

   ```text
   ▶ real 403
   ▶ overridden 200
   ```
   Підміна діє на всі перевірки — і `@Can()` на маршрутах, і `authorize()` у сервісах, бо вони питають той самий провайдер. Так тестують обробник окремо від правил; самі правила — окремими unit-тестами політики.

28. Результат:

   ```text
   ▶ true false false
   ▶ true
   ```
   Політика — звичайний клас, тож для unit-тесту не потрібні ні Nest, ні HTTP: створюють екземпляр із підробленою залежністю і викликають здатність напряму. Такі тести швидкі й перебирають усі комбінації ролі, стану й лімітів. Лише `before()` при прямому виклику не виконується, тож політики з `before()` тестують через `AuthorizationService`.

29. `💥 Error: GeoPolicy depends on a request-scoped provider. Policies must be singletons: pass what varies per request to the ability as an argument.`. Політики — singleton'и, спільні для всіх запитів; request-scoped залежність зробила б політику request-scoped неявно ([05.2-injection-scopes-and-module-ref.md](05.2-injection-scopes-and-module-ref.md)), і перевірки залежали б від прихованого стану. Усе, що стосується запиту (IP, тенант), передають аргументами здатності — через третій аргумент `@Can()` або з сервісу.

30. `▶ true GhostPolicy is not registered`. Маршрутні `@Can()` перевіряються на старті, а виклики в сервісах — лише під час виконання, тож забута реєстрація політики, що використовується лише в сервісі, проявиться першим запитом. `can()` не «тихо повертає `false`», а кидає: помилку конфігурації не можна сплутати з відмовою.

31. `CacheInterceptor` повертає збережену відповідь **до** виклику обробника, а саме в обробнику (у сервісі) відбувається `authorize()` для запису. Перший запит Боба до `GET /orders/42` кладе в кеш його замовлення за ключем URL; наступний запит Аліси на той самий URL отримує відповідь із кешу, і політика взагалі не виконується. Те саме з відповідями, що залежать від користувача (прапорці `canRefund`, чернетки для персоналу). Рішення: не кешувати такі маршрути на рівні HTTP; кешувати нижче перевірки (дані запису в сервісі, після `authorize()`); або включати в ключ кешу ідентифікатор користувача, розуміючи, що це множить записи в кеші ([09.4-caching-and-rate-limiting.md](09.4-caching-and-rate-limiting.md)).

32. Результат:

   ```text
   GET /orders/1/refund
   X-User: sam
   → 200 refunded
   GET /orders/2/refund
   X-User: sam
   → 403 {"message":"Forbidden","statusCode":403}
   GET /orders/2/refund
   X-User: ada
   → 200 refunded
   ```
   `before()` з `true` вирішує замість здатності, і вона навіть не викликається. Тому адміністратор «повертає гроші» за відправлене замовлення, хоча бізнес-правило «лише оплачені» мало б діяти для всіх. Обхід у `before()` доречний лише для політик без таких правил; інакше перевіряють назву здатності або дають адміністратору вищі ліміти всередині самої здатності.

33. Результат:

   ```text
   GET /uploads
   X-User: ann
   → 500 {"statusCode":500,"message":"Internal server error"}
   ```
   Виняток у здатності — не відмова, а збій: він проходить крізь guard до фільтра винятків, і клієнт отримує 500, а не 403. Так і має бути: «не вдалося перевірити» не можна видавати ні за «дозволено», ні за «заборонено», інакше збій залежності маскується під бізнес-рішення. Якщо треба деградувати м'яко (наприклад, дозволити завантаження при недоступному сервісі квот), це рішення пишуть у здатності явно, з `try/catch` і логом.

34. Результат:

   ```text
   GET /docs
   X-User: ann
   → 200 docs
   GET /docs/status
   → 200 ["ann"]
   GET /docs/status
   X-User: ann
   → 200 ["ann"]
   ```
   `@Public()` на методі відкриває маршрут повністю: автентифікація облікових даних не читає, а вимога `@Can()` з класу на нього не поширюється — політика не викликалася жодного разу, крім запиту до `/docs`. Це відрізняється від `@Public()` разом із `@Can()` на **тому самому методі**, де перевірка виконується з `null`. Тож публічний ендпоінт у захищеному контролері — свідома дірка в класовій вимозі, і його варто тримати в окремому контролері.

35. Результат:

   ```text
   GET /posts/1
   → 200 1
   GET /posts/2
   → 401 {"message":"Unauthorized","statusCode":401}
   GET /posts/2
   X-User: bob
   → 403 {"message":"Forbidden","statusCode":403}
   GET /posts/2
   X-User: ann
   → 200 2
   ```
   Відмова для гостя — 401 («увійдіть, можливо, тоді можна»), для користувача — 403 («вам не можна»). `AuthorizationError` сам обирає статус за тим, чи є користувач, тож у сервісі не треба розрізняти ці випадки вручну. Для чернеток, існування яких не слід розкривати, замість `authorize()` беруть `can()` і кидають 404.

36. Один з розв'язків:

   ```ts
   import { CanActivate, Controller, ExecutionContext, ForbiddenException, Get, Injectable, MiddlewareConsumer, Module, NestModule, UnauthorizedException } from "@nestjs/common";
   import { APP_GUARD, Reflector } from "@nestjs/core";
   
   const users: Record<string, { roles: string[] }> = { sam: { roles: ["staff"] } };
   
   const Roles = Reflector.createDecorator<string[]>();
   const AnyRole = Reflector.createDecorator<true>({ transform: () => true });
   
   @Injectable()
   class RolesGuard implements CanActivate {
     constructor(private readonly reflector: Reflector) {}
   
     canActivate(context: ExecutionContext) {
       const targets = [context.getHandler(), context.getClass()];
       const user = context.switchToHttp().getRequest().user;
       if (!user) {
         throw new UnauthorizedException();
       }
       for (const target of targets) {
         if (this.reflector.get(AnyRole, target)) {
           return true;
         }
         const required = this.reflector.get(Roles, target);
         if (required) {
           if (required.some((role) => user.roles.includes(role))) {
             return true;
           }
           throw new ForbiddenException(`Requires one of: ${required.join(", ")}`);
         }
       }
       throw new ForbiddenException("No access rule declared");
     }
   }
   
   @Controller("reports")
   @Roles(["staff"])
   class ReportsController {
     @Get()
     list() {
       return "reports";
     }
   
     @Get("public")
     @AnyRole()
     open() {
       return "public";
     }
   
     @Get("admin")
     @Roles(["admin"])
     admin() {
       return "admin";
     }
   }
   
   @Controller("other")
   class OtherController {
     @Get()
     get() {
       return "other";
     }
   }
   
   @Module({ controllers: [ReportsController, OtherController], providers: [{ provide: APP_GUARD, useClass: RolesGuard }] })
   class AppModule implements NestModule {
     configure(consumer: MiddlewareConsumer) {
       consumer.apply((req: any, _res: unknown, next: () => void) => ((req.user = users[req.headers["x-user"]]), next())).forRoutes("*");
     }
   }
   ```

   Перевірка:

   ```text
   GET /reports
   X-User: sam
   → 200 reports
   GET /reports/public
   X-User: sam
   → 200 public
   GET /reports/admin
   X-User: sam
   → 403 {"message":"Requires one of: admin","error":"Forbidden","statusCode":403}
   GET /other
   X-User: sam
   → 403 {"message":"No access rule declared","error":"Forbidden","statusCode":403}
   GET /reports
   → 401 {"message":"Unauthorized","statusCode":401}
   ```

37. Один з розв'язків:

   ```ts
   import { Controller, Delete, ExecutionContext, Get, HttpCode, Injectable, Module, NotFoundException, Param, Patch } from "@nestjs/common";
   import { AuthenticationModule, AuthenticationProvider, AuthenticationRegistry, CurrentUser } from "@nestjs/authentication";
   import { AuthorizationModule, AuthorizationService, Can, Policy } from "@nestjs/authorization";
   
   interface User {
     id: string;
   }
   
   interface Project {
     id: string;
     openTasks: number;
   }
   
   const users: Record<string, User> = { olga: { id: "olga" }, max: { id: "max" }, eve: { id: "eve" } };
   const projects: Project[] = [
     { id: "p1", openTasks: 0 },
     { id: "p2", openTasks: 3 },
   ];
   const memberships: Record<string, Record<string, "owner" | "member">> = { p1: { olga: "owner", max: "member" }, p2: { olga: "owner" } };
   
   @Injectable()
   class HeaderAuth extends AuthenticationProvider<User> {
     constructor(registry: AuthenticationRegistry) {
       super();
       registry.registerProvider(this);
     }
     authenticate(context: ExecutionContext) {
       const name = this.header(context, "x-user");
       return name && users[name] ? { user: users[name] } : null;
     }
   }
   
   @Injectable()
   class MembershipService {
     async roleIn(userId: string, projectId: string) {
       return memberships[projectId]?.[userId] ?? null;
     }
   }
   
   @Policy()
   class ProjectPolicy {
     constructor(private readonly memberships: MembershipService) {}
   
     async view(user: User, project: Project) {
       return (await this.memberships.roleIn(user.id, project.id)) !== null;
     }
   
     async edit(user: User, project: Project) {
       return (await this.memberships.roleIn(user.id, project.id)) === "owner";
     }
   
     async delete(user: User, project: Project) {
       return (await this.edit(user, project)) && project.openTasks === 0;
     }
   }
   
   @Injectable()
   class ProjectsService {
     constructor(private readonly authorization: AuthorizationService) {}
   
     private async load(user: User, id: string) {
       const project = projects.find((p) => p.id === id);
       if (!project || !(await this.authorization.can(ProjectPolicy, "view", user, project))) {
         throw new NotFoundException();
       }
       return project;
     }
   
     async get(user: User, id: string) {
       return this.load(user, id);
     }
   
     async rename(user: User, id: string) {
       const project = await this.load(user, id);
       await this.authorization.authorize(ProjectPolicy, "edit", user, project);
       return `renamed ${id}`;
     }
   
     async remove(user: User, id: string) {
       const project = await this.load(user, id);
       await this.authorization.authorize(ProjectPolicy, "delete", user, project);
     }
   }
   
   @Controller("projects")
   @Can.Anyone()
   class ProjectsController {
     constructor(private readonly projects: ProjectsService) {}
   
     @Get(":id")
     get(@CurrentUser() user: User, @Param("id") id: string) {
       return this.projects.get(user, id);
     }
   
     @Patch(":id")
     rename(@CurrentUser() user: User, @Param("id") id: string) {
       return this.projects.rename(user, id);
     }
   
     @Delete(":id")
     @HttpCode(204)
     remove(@CurrentUser() user: User, @Param("id") id: string) {
       return this.projects.remove(user, id);
     }
   }
   
   @Module({
     imports: [AuthenticationModule.forRoot({}), AuthorizationModule.forRoot()],
     controllers: [ProjectsController],
     providers: [HeaderAuth, MembershipService, ProjectPolicy, ProjectsService],
   })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /projects/p1
   X-User: max
   → 200 {"id":"p1","openTasks":0}
   PATCH /projects/p1
   X-User: max
   → 403 {"message":"Forbidden","statusCode":403}
   GET /projects/p1
   X-User: eve
   → 404 {"message":"Not Found","statusCode":404}
   DELETE /projects/p2
   X-User: olga
   → 403 {"message":"Forbidden","statusCode":403}
   DELETE /projects/p1
   X-User: olga
   → 204
   ```

38. Один з розв'язків:

   ```ts
   import { Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { InjectRepository, TypeOrmModule } from "@nestjs/typeorm";
   import { AuthorizationModule, AuthorizationService, Policy } from "@nestjs/authorization";
   import { AbstractLogger, Column, DataSource, Entity, PrimaryGeneratedColumn, Repository } from "typeorm";
   
   let queries = 0;
   
   class CountingLogger extends AbstractLogger {
     protected writeLog() {
       queries++;
     }
   }
   
   interface User {
     id: string;
     roles: string[];
   }
   
   @Entity()
   class Order {
     @PrimaryGeneratedColumn()
     id: number;
   
     @Column()
     userId: string;
   }
   
   @Policy()
   class OrderPolicy {
     viewAll(user: User) {
       return user.roles.includes("staff");
     }
   }
   
   @Injectable()
   class OrdersRepository {
     constructor(@InjectRepository(Order) private readonly orders: Repository<Order>, private readonly authorization: AuthorizationService) {}
   
     async findVisible(user: User) {
       const all = await this.authorization.can(OrderPolicy, "viewAll", user);
       return this.orders.find({ where: all ? {} : { userId: user.id }, order: { id: "ASC" } });
     }
   }
   
   @Module({
     imports: [
       TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Order], synchronize: true, logger: new CountingLogger(["query"]) }),
       TypeOrmModule.forFeature([Order]),
       AuthorizationModule.forRoot(),
     ],
     providers: [OrderPolicy, OrdersRepository],
   })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
   await app.get(DataSource).getRepository(Order).save([{ userId: "alice" }, { userId: "bob" }, { userId: "alice" }]);
   for (const user of [{ id: "alice", roles: [] }, { id: "sam", roles: ["staff"] }]) {
     queries = 0;
     const visible = await app.get(OrdersRepository).findVisible(user);
     console.log(user.id, visible.map((o) => o.id), "queries:", queries);
   }
   ```

39. Один з розв'язків:

   ```ts
   import { ConflictException, Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { InjectRepository, TypeOrmModule } from "@nestjs/typeorm";
   import { AuthorizationModule, AuthorizationService, Policy } from "@nestjs/authorization";
   import { Column, DataSource, Entity, PrimaryGeneratedColumn, Repository } from "typeorm";
   
   interface User {
     id: string;
     roles: string[];
   }
   
   @Entity()
   class Order {
     @PrimaryGeneratedColumn()
     id: number;
   
     @Column()
     status: string;
   }
   
   @Policy()
   class OrderPolicy {
     refund(user: User, order: Order) {
       return user.roles.includes("staff") && order.status === "paid";
     }
   }
   
   @Injectable()
   class RefundsService {
     constructor(@InjectRepository(Order) private readonly orders: Repository<Order>, private readonly authorization: AuthorizationService) {}
   
     async refund(user: User, id: number) {
       const order = await this.orders.findOneByOrFail({ id });
       await this.authorization.authorize(OrderPolicy, "refund", user, order);
       await new Promise((resolve) => setTimeout(resolve, 10));
       const result = await this.orders.update({ id, status: "paid" }, { status: "refunded" });
       if (!result.affected) {
         throw new ConflictException("Already refunded");
       }
       return "refunded";
     }
   }
   
   @Module({
     imports: [
       TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Order], synchronize: true }),
       TypeOrmModule.forFeature([Order]),
       AuthorizationModule.forRoot(),
     ],
     providers: [OrderPolicy, RefundsService],
   })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
   await app.get(DataSource).getRepository(Order).save({ status: "paid" });
   const service = app.get(RefundsService);
   const sam = { id: "sam", roles: ["staff"] };
   const results = await Promise.allSettled([service.refund(sam, 1), service.refund(sam, 1)]);
   console.log(results.map((r) => (r.status === "fulfilled" ? r.value : (r.reason as Error).message)));
   try {
     await service.refund(sam, 1);
   } catch (error) {
     console.log((error as Error).constructor.name, (error as { reason?: string }).reason);
   }
   ```
   Політика відповідає на питання «чи має право», а база — «чи ще можна»: друга паралельна спроба пройшла перевірку прав (статус ще `paid`), але програла на умовному записі. Третя вже бачить `refunded` і отримує відмову від політики.

40. Один з розв'язків:

   ```ts
   import { Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { AuthorizationModule, AuthorizationService, Policy, type Ability, type PolicyBefore } from "@nestjs/authorization";
   
   interface User {
     id: string;
     admin: boolean;
   }
   
   interface Doc {
     authorId: string;
     reviewed: boolean;
   }
   
   @Policy()
   class DocumentPolicy implements PolicyBefore<User, Ability<DocumentPolicy>> {
     before(user: User | null, ability: Ability<DocumentPolicy>) {
       if (user?.admin && ability !== "publish") {
         return true;
       }
     }
   
     edit(user: User, doc: Doc) {
       return doc.authorId === user.id;
     }
   
     publish(user: User, doc: Doc) {
       return doc.reviewed && (doc.authorId === user.id || user.admin);
     }
   }
   
   @Module({ imports: [AuthorizationModule.forRoot()], providers: [DocumentPolicy] })
   class AppModule {}
   
   const authorization = (await NestFactory.createApplicationContext(AppModule)).get(AuthorizationService);
   const admin = { id: "ada", admin: true };
   const author = { id: "ann", admin: false };
   const draft = { authorId: "ann", reviewed: false };
   const reviewed = { authorId: "ann", reviewed: true };
   for (const user of [admin, author]) {
     const row = [
       await authorization.can(DocumentPolicy, "edit", user, draft),
       await authorization.can(DocumentPolicy, "publish", user, draft),
       await authorization.can(DocumentPolicy, "publish", user, reviewed),
     ];
     console.log(user.id, row);
   }
   ```

41. Поточну організацію визначають явно: з URL (`/orgs/:orgId/...`), з claim'а токена, виданого для конкретної організації (перемикання — через `refresh()` з функцією `claims`), або з заголовка, але **завжди** перевіряють членство на сервері. Членство і роль у організації — дані (`memberships(user_id, org_id, role)`), а не ролі в токені. Маршрутний рівень: `@Can(OrgPolicy, "access", param("orgId"))` (хелпер `param` з розділу 6) — чи є користувач учасником; глобальні ролі на кшталт «підтримка платформи» — окрема здатність або `before()`. Рівень запису: кожен запис має `orgId`, і політика перевіряє `record.orgId === currentOrgId`, а репозиторії **завжди** фільтрують за організацією (базовий репозиторій або scope-функція, щоб забутий `WHERE org_id` не став витоком між клієнтами). Відповідь для запису іншої організації — 404. Кеш і черги несуть `orgId` у ключах і повідомленнях, а фонові задачі виконують від імені конкретної організації. Інтеграційні тести обов'язково містять сценарій «користувач організації A звертається до ресурсу організації B».

42. Рішення «чи можна бачити собівартість» — правило, тож воно живе в політиці (`ProductPolicy.viewCost(user)`), а не в шаблоні серіалізації. Застосовують його при формуванні відповіді: сервіс або маппер DTO викликає `can(ProductPolicy, "viewCost", user)` один раз на запит і будує відповідь із полем чи без нього; або повертає клас із `@Expose({ groups: ["staff"] })` і передає групи в `ClassSerializerInterceptor`, обчисливши їх тим самим `can()` ([09.2-serialization.md](09.2-serialization.md)). Важливо, щоб і запис (`PATCH`), і фільтри, і сортування за цим полем перевіряли те саме право: інакше поле ховається у відповіді, але дістається через `?sort=costPrice` чи помилку валідації. Для GraphQL — field middleware або перевірка в `@ResolveField()` з тією самою здатністю.

43. CASL описує права **декларативно** як набір правил «дія + предмет + умови» (`can("update", "Article", { authorId: user.id })`), які збирають в об'єкт ability для користувача. Його переваги: правила — дані (можна зберігати в базі, надсилати на фронтенд і перевіряти там тим самим кодом), а умови можна перетворити на фільтр запиту (`accessibleBy` для Mongoose/Prisma), тобто «що можна бачити» перекладається в `WHERE`. Ціна — правила для кожного запиту збирають заново, умови обмежені мовою на кшталт Mongo-запитів, а складні правила з асинхронними залежностями (ліміти з сервісу) виражаються незручно. `@nestjs/authorization` описує права **кодом**: здатність — функція з типізованими аргументами, політика інжектує сервіси, здатність може бути `async`, компілятор перевіряє назви й аргументи, а пакет дає відмову за замовчуванням, мапінг у 401/403 для всіх транспортів і події. Фільтри для списків там пишуть вручну. Обирають CASL, коли правила мають жити на фронтенді або налаштовуватися адміністраторами без деплою; `@nestjs/authorization` — коли правила є бізнес-логікою в коді, залежать від сервісів і мають бути типобезпечними. Їх можна поєднати: здатність політики всередині звертається до CASL-ability.

44. Глобальні guard'и пакета діють на всіх транспортах, але є умови. У гібридному застосунку мікросервіс підключають з `connectMicroservice(options, { inheritAppConfig: true })`, інакше глобальні guard'и та interceptor'и на обробниках повідомлень не виконуються, і `@Can()` там просто ігнорується, а `authorize()` дає «internal error» замість 401/403. Користувача для WebSocket `@nestjs/authentication` встановлює на кожне повідомлення (`WsAuthenticator`), а для RPC його треба передати в метаданих повідомлення і дістати через `getUser`. Помилки перетворюються на `WsException`/`RpcException` зі `statusCode`, тож клієнт розрізняє 401 і 403; у функції аргументів `@Can()` для цих транспортів кидають `WsException`/`RpcException`, бо `HttpException` з guard'а там стає внутрішньою помилкою. Аргументи для здатностей дістають з `switchToWs().getData()` / `switchToRpc().getData()`. Найнадійніше — тримати перевірки записів у сервісах: тоді HTTP-контролер, шлюз і обробник повідомлень викликають той самий метод з тим самим `authorize()` ([12.2-websockets.md](12.2-websockets.md), [12.3-microservices.md](12.3-microservices.md)).

45. Джерело — `AuthorizationEvents`: подія `denied` з політикою, здатністю, причиною, обробником, користувачем і аргументами (записом). Підписник (провайдер, що в `onModuleInit` підписується на `events$`) пише структурований запис: час, `userId` (не весь об'єкт користувача), `policy.ability`, `reason`, обробник, ідентифікатор запису (не весь запис з персональними даними), requestId для кореляції ([08.2-logging.md](08.2-logging.md)). Причини `unauthenticated` (гості) зазвичай шум, тож їх агрегують лічильником, а `forbidden` для відомих користувачів зберігають. Алерти — на сплески: один користувач отримує десятки 403 на різні `id` за хвилину (перебір, IDOR-сканування); 403 на адміністративних маршрутах; відмови після зміни прав (застарілий фронтенд). `can()`, що повернув `false`, не є відмовою і подій не генерує — це звичайне формування відповіді. Зберігають аудит окремо від прикладних логів, з обмеженим доступом і терміном зберігання.

46. Результат:

   ```text
   GET /catalog
   X-User: sam
   → 200 ["kibble","draft-bed"]
   GET /catalog
   → 401 {"message":"Unauthorized","statusCode":401,"errorCode":"missing_credentials"}
   ```
   Політика готова дати гостю відповідь (параметр `User | null`), але до неї гість не доходить: маршрут без `@Authenticate({ optional: true })` вимагає користувача, і 401 дає автентифікація. Чи пускати гостя — рішення автентифікації, а політика лише вирішує, що йому показати.

47. Результат:

   ```text
   ▶ true unauthenticated 401
   ▶ true forbidden 403
   ▶ export by ann
   ```
   Поза HTTP `AuthorizationError` нікуди не перетворюється — це звичайна помилка з `reason` і `status`, яку обробник черги може записати чи передати далі. Задача виконується від імені користувача, що її поставив (`run()`), і правила для неї ті самі, що й для HTTP.

48. Ролі потрапили в access-токен як claim, а політика читає їх з `request.user`, тобто з токена. Токен підписаний і дійсний до свого `exp`, тож зміна в базі на нього не впливає, доки його не оновлять. Варіанти: короткий термін access-токена (5–15 хв) з refresh, і при оновленні — свіжі ролі з бази; при зміні прав відкликати сесії й refresh-токени користувача (`revokeAll`), щоб наступне оновлення не відбулося; тримати в токені лише ідентифікатор і завантажувати ролі з бази (чи кешу з коротким TTL) у `validate()` / провайдері автентифікації — дорожче, але зміни діють одразу; для критичних дій (повернення грошей, зміна прав) перевіряти роль у базі всередині здатності незалежно від токена. Сесії на cookie з даними в сховищі не мають цієї проблеми, бо користувача читають зі сховища щоразу ([10-authentication.md](10-authentication.md)).

49. Три рівні. Unit-тести політик: здатність — чиста функція від користувача й запису, тож для кожної перебирають таблицю «роль × стан запису → очікуване рішення», підмінюючи залежності конструктора. E2e-матриця доступу: таблиця «маршрут × тип користувача (гість, власник, чужий, персонал, адміністратор) → статус», яку проганяють проти застосунку з реальними guard'ами; обов'язково з кейсом «користувач A звертається до ресурсу B» (IDOR) і для multi-tenant — «організація A до ресурсу B». Структурна перевірка: тест, що обходить усі маршрути через `DiscoveryService` і падає, якщо маршрут не має ні `@Can()`, ні `@Can.Anyone()`, ні `@Public()` (пакет і так відмовляє за замовчуванням і пише попередження, але тест перетворює попередження на червону збірку), а список маршрутів з `@Can.Anyone()` і `@Public()` зберігають як snapshot, щоб кожна зміна в ньому проходила рев'ю. Підміну політик (`overrideProvider`) використовують лише в тестах обробників, а не в тестах доступу.

50. Не вистачає: приховування кнопки — зручність інтерфейсу, а не захист, бо запит можна надіслати й без неї, тож бекенд перевіряє кожну дію незалежно. Щоб фронтенд не дублював правила (і не розходився з бекендом), бекенд повертає рішення разом з даними: прапорці дій у кожному записі (`{ id, status, actions: { refund: true, cancel: false } }`), обчислені тим самим `can()` з тієї самої політики, або окремий ендпоінт можливостей для поточного користувача (`GET /me/permissions` для глобальних прав). Прапорці — підказка на момент відповіді: якщо стан змінився, сервер усе одно відмовить, і фронтенд має коректно обробити 403/409. Перенесення правил на клієнт (CASL на обох боках) виправдане, коли інтерфейс має миттєво реагувати на зміни без запиту, але й тоді бекенд лишається остаточним арбітром.
