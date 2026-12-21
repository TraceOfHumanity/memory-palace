# NestJS: тестування

Головна перевага Nest для тестів — той самий контейнер залежностей, що й у продакшені. Тест збирає модуль із потрібних частин, підміняє лише те, що ходить назовні (база, пошта, платіжний шлюз, годинник), і перевіряє поведінку через справжні класи. Ця нотатка — про те, як це робити правильно: від ізольованого unit-тесту без Nest до e2e-тесту з HTTP-запитами, підміною глобальних guard'ів, перевіркою логів, request-scoped провайдерами і базою даних.

Пов'язані нотатки: [NestJS — зміст](NestJS%20—%20зміст.md), [03-providers-and-dependency-injection.md](03-providers-and-dependency-injection.md), [04-modules.md](04-modules.md), [05.1-dynamic-modules.md](05.1-dynamic-modules.md), [05.2-injection-scopes-and-module-ref.md](05.2-injection-scopes-and-module-ref.md), [05.3-lifecycle-events.md](05.3-lifecycle-events.md), [06.3-guards.md](06.3-guards.md), [08.2-logging.md](08.2-logging.md), [09.1-database-typeorm.md](09.1-database-typeorm.md), [07.1-request-lifecycle.md](07.1-request-lifecycle.md), [Vitest — зміст](../../../testing/vitest/Vitest%20—%20зміст.md).

Під прикладами стоїть блок результатів: `▶` — вивід `console.log`, `💥` — виняток, що завершив програму, `✗ рядок N, TSxxxx` — помилка компіляції TypeScript. Блоки `sh` — команди в каталозі проєкту, під ними — їхній вивід (час виконання тестів прибрано).

---

## 1. Які бувають тести в застосунку Nest

| Рівень | Що створюється | Що підміняється | Що перевіряє |
|---|---|---|---|
| ізольований unit | `new Service(fake)` без Nest | усі залежності | логіку класу |
| unit з DI | `Test.createTestingModule({ providers: [...] })` | зовнішні залежності | логіку класу + те, що його можна зібрати |
| інтеграційний | модуль із реальними сусідами, часто з реальною БД | лише зовнішні системи | взаємодію класів, SQL, транзакції |
| e2e | увесь `AppModule` + HTTP-застосунок | лише зовнішні системи | маршрути, guard'и, pipes, фільтри, формат відповіді |

Ізольовані тести найшвидші й найпростіші, але не помічають помилок зборки: забутий провайдер у модулі, неправильний токен, неекспортований сервіс. E2e-тести ловлять усе, але повільніші й гірше вказують на причину. Розумний баланс: бізнес-логіка — unit-тестами, кожен маршрут — хоча б одним e2e-тестом на щасливий шлях і основні відмови (401/403/400/404), запити до БД — інтеграційними тестами з реальною базою.

---

## 2. Vitest у проєкті Nest 12

Новий проєкт (`nest new`) у Nest 12 використовує Vitest. Конфігурація для unit-тестів — `vitest.config.ts`, для e2e — окремий `vitest.config.e2e.ts`, щоб їх можна було запускати окремо.

Файл `vitest.config.ts`:

```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    include: ["**/*.spec.ts"],
  },
});
```

`globals: true` робить `describe`, `it`, `expect`, `vi` глобальними, як у Jest; щоб TypeScript про них знав, у `tsconfig.json` додають `"types": ["vitest/globals", "node"]`. `resolve.tsconfigPaths` підхоплює псевдоніми шляхів із `tsconfig.json`. Скрипти шаблону: `test` (`vitest run`), `test:watch` (`vitest`), `test:cov` (`vitest run --coverage`), `test:e2e` (`vitest run --config ./vitest.config.e2e.ts`).

Vitest перетворює TypeScript через Vite (oxc), а не через `tsc`, і **не перевіряє типи**. Метадані декораторів (`emitDecoratorMetadata`) він видає, тож упровадження за типом параметра конструктора працює без `@Inject`. Помилки типів у тестах ловить окремий `tsc --noEmit` у CI.

Перший тест: сервіс і spec-файл поруч із ним.

Файл `src/cats.service.ts`:

```ts
import { Injectable } from "@nestjs/common";

export interface Cat {
  name: string;
  age: number;
}

@Injectable()
export class CatsRepository {
  async findAll(): Promise<Cat[]> {
    throw new Error("no database in this example");
  }
}

@Injectable()
export class CatsService {
  constructor(private readonly repo: CatsRepository) {}

  async adults(): Promise<string[]> {
    const cats = await this.repo.findAll();
    return cats.filter((c) => c.age >= 1).map((c) => c.name);
  }
}
```

Файл `src/cats.service.spec.ts`:

```ts
import { vi } from "vitest";
import { CatsRepository, CatsService } from "./cats.service.js";

describe("CatsService", () => {
  it("returns only adult cats", async () => {
    const repo = { findAll: vi.fn().mockResolvedValue([{ name: "Tom", age: 3 }, { name: "Kit", age: 0 }]) };
    const service = new CatsService(repo as unknown as CatsRepository);

    expect(await service.adults()).toEqual(["Tom"]);
    expect(repo.findAll).toHaveBeenCalledTimes(1);
  });

  it("propagates repository errors", async () => {
    const repo = { findAll: vi.fn().mockRejectedValue(new Error("db down")) };
    const service = new CatsService(repo as unknown as CatsRepository);

    await expect(service.adults()).rejects.toThrow("db down");
  });
});
```

```sh
vitest run --reporter=verbose
```

```text
 ✓ src/cats.service.spec.ts > CatsService > returns only adult cats
 ✓ src/cats.service.spec.ts > CatsService > propagates repository errors

 Test Files  1 passed (1)
      Tests  2 passed (2)
```

Це **ізольований** тест: Nest у ньому не бере участі, сервіс створено через `new`, залежність — звичайний об'єкт із `vi.fn()`. Такий тест не залежить від фреймворку й працює миттєво. Приведення `as unknown as CatsRepository` — плата за те, що підробка реалізує лише потрібний метод.

---

## 3. `Test.createTestingModule`

`Test.createTestingModule(metadata)` приймає той самий об'єкт, що й `@Module()`, і повертає будівельника (`TestingModuleBuilder`). `compile()` створює модуль і всі екземпляри — як `NestFactory.create`, але без HTTP-сервера. Результат — `TestingModule` з методами контексту застосунку: `get`, `resolve`, `select`, `init`, `close`. Метод `create()` з `ModuleRef` у нього немає — за потреби беруть `moduleRef.get(ModuleRef)`.

```ts
import { Injectable } from "@nestjs/common";
import { Test } from "@nestjs/testing";

@Injectable()
class PriceList {
  price(sku: string) {
    return sku === "book" ? 20 : 5;
  }
}

@Injectable()
class Cart {
  constructor(private readonly prices: PriceList) {}

  total(items: string[]) {
    return items.reduce((sum, sku) => sum + this.prices.price(sku), 0);
  }
}

const moduleRef = await Test.createTestingModule({ providers: [Cart, PriceList] }).compile();
const cart = moduleRef.get(Cart);
console.log(cart.total(["book", "pen", "pen"]));
console.log(moduleRef.get(Cart) === cart, await moduleRef.resolve(Cart) === cart);
```

```text
▶ 30
▶ true true
```

На відміну від ізольованого тесту, тут Nest сам збирає граф. Якщо провайдера бракує — `compile()` падає з тією самою помилкою, що й застосунок:

```ts
import { Injectable } from "@nestjs/common";
import { Test } from "@nestjs/testing";

@Injectable()
class PriceList {}

@Injectable()
class Cart {
  constructor(private readonly prices: PriceList) {}
}

await Test.createTestingModule({ providers: [Cart] }).compile();
```

```text
💥 UnknownDependenciesException: Nest can't resolve dependencies of the Cart (?). Please make sure that the argument PriceList at index [0] is available in the RootTestModule module.
```

Корінь графа в тесті називається `RootTestModule` — за цією назвою в повідомленні легко зрозуміти, що помилка в налаштуванні тесту, а не застосунку.

**`get` і `resolve`.** `get()` повертає singleton-екземпляри. Для request- і transient-провайдерів він кидає виняток; їх отримують через `resolve()`, і кожен виклик без `contextId` створює новий піддерево — нові екземпляри:

```ts
import { Injectable, Scope } from "@nestjs/common";
import { Test } from "@nestjs/testing";

@Injectable({ scope: Scope.REQUEST })
class RequestContext {
  readonly id = Math.random();
}

const moduleRef = await Test.createTestingModule({ providers: [RequestContext] }).compile();
const a = await moduleRef.resolve(RequestContext);
const b = await moduleRef.resolve(RequestContext);
console.log(a === b);
moduleRef.get(RequestContext);
```

```text
▶ false
💥 InvalidClassScopeException: RequestContext is marked as a scoped provider. Request and transient-scoped providers can't be used in combination with "get()" method. Please, use "resolve()" instead.
```

**`compile()` не викликає хуків життєвого циклу.** `onModuleInit` і `onApplicationBootstrap` спрацьовують лише після `init()` (модуля або застосунку), `onModuleDestroy` — після `close()`. Якщо сервіс щось готує в `onModuleInit` (кеш, підключення, підписку), unit-тест без `init()` перевіряє непідготовлений об'єкт.

```ts
import { Injectable, Module, OnApplicationBootstrap, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { Test } from "@nestjs/testing";

@Injectable()
class Warmup implements OnModuleInit, OnApplicationBootstrap, OnModuleDestroy {
  onModuleInit() {
    console.log("onModuleInit");
  }
  onApplicationBootstrap() {
    console.log("onApplicationBootstrap");
  }
  onModuleDestroy() {
    console.log("onModuleDestroy");
  }
}

@Module({ providers: [Warmup] })
class WarmupModule {}

const moduleRef = await Test.createTestingModule({ imports: [WarmupModule] }).compile();
console.log("compiled");
await moduleRef.init();
console.log("initialized");
await moduleRef.close();
```

```text
▶ compiled
▶ onModuleInit
▶ onApplicationBootstrap
▶ initialized
▶ onModuleDestroy
```

**`HttpAdapterHost` після `compile()` порожній.** HTTP-адаптер з'являється лише в `createNestApplication()`. Сервіс, що в конструкторі звертається до `httpAdapter`, у чистому `compile()` отримає `undefined`:

```ts
import { Injectable } from "@nestjs/common";
import { HttpAdapterHost } from "@nestjs/core";
import { Test } from "@nestjs/testing";

@Injectable()
class Cookies {
  constructor(readonly host: HttpAdapterHost) {}
}

const moduleRef = await Test.createTestingModule({ providers: [Cookies] }).compile();
console.log(moduleRef.get(Cookies).host.httpAdapter);
const app = moduleRef.createNestApplication();
console.log(moduleRef.get(Cookies).host.httpAdapter.getType());
await app.close();
```

```text
▶ undefined
▶ express
```

**`strict` і `select`.** За замовчуванням `get()` шукає по всьому графу, навіть неекспортовані провайдери вкладених модулів — у тестах це зручно. `get(X, { strict: true })` шукає лише в поточному модулі; разом із `select(SomeModule)` це спосіб дістати екземпляр саме з конкретного модуля, коли той самий клас зареєстровано в кількох.

---

## 4. Підміна залежностей

Є чотири способи дати тесту підробку замість справжньої залежності.

**1. Свій провайдер у `providers`.** Найпростіше для unit-тесту одного класу: реєструємо клас і підробки для кожної залежності.

```ts
import { Injectable } from "@nestjs/common";
import { Test } from "@nestjs/testing";

@Injectable()
class Mailer {
  send(to: string, text: string): Promise<void> {
    throw new Error("real SMTP in a test");
  }
}

@Injectable()
class Signup {
  constructor(private readonly mailer: Mailer) {}

  async register(email: string) {
    await this.mailer.send(email, "welcome");
    return { email };
  }
}

const sent: string[] = [];
const moduleRef = await Test.createTestingModule({
  providers: [Signup, { provide: Mailer, useValue: { send: async (to: string, text: string) => void sent.push(`${to}:${text}`) } }],
}).compile();

console.log(await moduleRef.get(Signup).register("ann@example.com"));
console.log(sent);
```

```text
▶ { email: 'ann@example.com' }
▶ [ 'ann@example.com:welcome' ]
```

**2. `overrideProvider(token)`.** Коли модуль імпортується цілком (`imports: [SignupModule]`) і змінювати його не хочеться, провайдер підміняють після опису: `.useValue(obj)`, `.useClass(Cls)` або `.useFactory({ factory, inject })`. Підміна діє **скрізь**, де цей токен використано, у тому числі у вкладених модулях.

```ts
import { Global, Injectable, Module } from "@nestjs/common";
import { Test } from "@nestjs/testing";

@Injectable()
class Clock {
  now() {
    return new Date();
  }
}

@Module({ providers: [Clock], exports: [Clock] })
class TimeModule {}

@Injectable()
class Report {
  constructor(private readonly clock: Clock) {}

  title() {
    return `Report for ${this.clock.now().toISOString().slice(0, 10)}`;
  }
}

@Module({ imports: [TimeModule], providers: [Report] })
class ReportModule {}

@Injectable()
class FixedDate {
  readonly value = new Date("2026-01-15T10:00:00Z");
}

@Global()
@Module({ providers: [FixedDate], exports: [FixedDate] })
class TestingSupportModule {}

const moduleRef = await Test.createTestingModule({ imports: [ReportModule, TestingSupportModule] })
  .overrideProvider(Clock)
  .useFactory({ factory: (fixed: FixedDate) => ({ now: () => fixed.value }), inject: [FixedDate] })
  .compile();

console.log(moduleRef.get(Report).title());
```

```text
▶ Report for 2026-01-15
```

`inject` у `useFactory` розв'язується в **модулі, де жив оригінальний провайдер** (тут — `TimeModule`), а не в корені тесту. Якби `FixedDate` був лише в `providers` тесту, збірка впала б: `TimeModule` його не бачить. Тому допоміжні провайдери для фабрик кладуть у `@Global()` модуль, як вище, або обходяться `useValue`.

**Підміна неіснуючого токена мовчить.** Якщо токена в графі немає (опечатка, інший клас з тією ж назвою, провайдер переїхав в інший модуль) — `overrideProvider` нічого не робить і не попереджає. Тест «зелений», а працює справжня реалізація:

```ts
import { Injectable } from "@nestjs/common";
import { Test } from "@nestjs/testing";

@Injectable()
class PaymentsGateway {
  charge() {
    return "REAL CHARGE";
  }
}

@Injectable()
class LegacyGateway {}

@Injectable()
class Checkout {
  constructor(private readonly gateway: PaymentsGateway) {}
  pay() {
    return this.gateway.charge();
  }
}

const moduleRef = await Test.createTestingModule({ providers: [Checkout, PaymentsGateway] })
  .overrideProvider(LegacyGateway)
  .useValue({ charge: () => "fake" })
  .compile();

console.log(moduleRef.get(Checkout).pay());
```

```text
▶ REAL CHARGE
```

Захист — перевіряти в тесті саму підробку (що її викликано), а не лише результат.

**3. Шпигун на справжньому екземплярі.** Singleton-провайдер у тестовому модулі — один екземпляр на всіх, тож заміна методу на об'єкті з `get()` видна всім, хто його впровадив. Саме так працює `vi.spyOn(service, "method")` з документації.

```ts
import { Injectable } from "@nestjs/common";
import { Test } from "@nestjs/testing";

@Injectable()
class Rates {
  usd() {
    return 41.5;
  }
}

@Injectable()
class Converter {
  constructor(private readonly rates: Rates) {}
  toUah(usd: number) {
    return usd * this.rates.usd();
  }
}

const moduleRef = await Test.createTestingModule({ providers: [Converter, Rates] }).compile();
console.log(moduleRef.get(Converter).toUah(10));
moduleRef.get(Rates).usd = () => 40;
console.log(moduleRef.get(Converter).toUah(10));
```

```text
▶ 415
▶ 400
```

Шпигун зручний, коли більшість методів має лишитися справжніми, а підмінити треба один. Мінус — стан тестового модуля змінюється, тому модуль створюють у `beforeEach` або відновлюють шпигунів (`vi.restoreAllMocks()`, опція `restoreMocks: true` у конфігурації Vitest).

**4. `useMocker` — автоматичні підробки.** Для класу з десятком залежностей реєструвати кожну вручну втомливо. `useMocker(factory)` викликається для кожного токена, якого бракує в графі, і повертає підробку.

```ts
import { Injectable } from "@nestjs/common";
import { Test } from "@nestjs/testing";

@Injectable()
class Users {
  find(id: number) {
    return { id, name: "real" };
  }
}

@Injectable()
class Audit {
  write(event: string) {}
}

@Injectable()
class Profile {
  constructor(private readonly users: Users, private readonly audit: Audit) {}

  show(id: number) {
    this.audit.write(`profile:${id}`);
    return this.users.find(id).name;
  }
}

const requested: string[] = [];
const moduleRef = await Test.createTestingModule({ providers: [Profile] })
  .useMocker((token) => {
    requested.push(typeof token === "function" ? token.name : String(token));
    if (token === Users) return { find: (id: number) => ({ id, name: "mocked" }) };
    return new Proxy({}, { get: (_target, key) => (key === "then" ? undefined : () => undefined) });
  })
  .compile();

console.log(requested);
console.log(moduleRef.get(Profile).show(7));
console.log(moduleRef.get(Users).find(1));
```

```text
▶ [ 'Users', 'Audit' ]
▶ mocked
▶ { id: 1, name: 'mocked' }
```

Фабрика **мусить** щось повернути: `undefined` означає «підробки немає», і `compile()` падає з `UnknownDependenciesException`. `Proxy`, що на будь-яку властивість повертає порожню функцію, — дешевий «підроби все інше». Виняток — властивість `then`: якщо вона теж функція, Nest вважає підробку промісом, чекає на неї, і `compile()` не завершується ніколи. Створені підробки можна дістати через `moduleRef.get(Users)`, як звичайних провайдерів. `REQUEST` і `INQUIRER` автоматично не підробляються: вони вже визначені контейнером.

---

## 5. Підміна guard'ів, interceptor'ів, pipes і фільтрів

Для класів-покращувачів є `overrideGuard`, `overrideInterceptor`, `overridePipe`, `overrideFilter` з тими самими `useValue`/`useClass`/`useFactory`. Вони підміняють покращувач, підключений **класом** (`@UseGuards(AuthGuard)`). Покращувач, підключений **екземпляром** (`@UseGuards(new AuthGuard())`), Nest не створює, тож і підмінити його нічим:

```ts
import { CanActivate, Controller, Get, Injectable, Module, UseGuards } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";

@Injectable()
class AuthGuard implements CanActivate {
  canActivate() {
    return false;
  }
}

@Controller()
class ReportsController {
  @Get("by-class")
  @UseGuards(AuthGuard)
  byClass() {
    return "ok";
  }

  @Get("by-instance")
  @UseGuards(new AuthGuard())
  byInstance() {
    return "ok";
  }
}

@Module({ controllers: [ReportsController] })
class ReportsModule {}

const moduleRef = await Test.createTestingModule({ imports: [ReportsModule] })
  .overrideGuard(AuthGuard)
  .useValue({ canActivate: () => true })
  .compile();
const app = moduleRef.createNestApplication();
await app.init();

const server = app.getHttpServer();
console.log((await request(server).get("/by-class")).status);
console.log((await request(server).get("/by-instance")).status);
await app.close();
```

```text
▶ 200
▶ 403
```

**Глобальні покращувачі через `APP_GUARD`.** Тут пастка: провайдер `{ provide: APP_GUARD, useClass: JwtAuthGuard }` має токен `APP_GUARD`, а не `JwtAuthGuard`, і `overrideGuard(JwtAuthGuard)` його не знаходить. Рішення з документації — зареєструвати guard звичайним провайдером і послатися на нього через `useExisting`; тоді підміняють **`overrideProvider`**:

```ts
import { CanActivate, Controller, Get, Injectable, Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { Test } from "@nestjs/testing";
import request from "supertest";

@Injectable()
class JwtAuthGuard implements CanActivate {
  canActivate() {
    return false;
  }
}

@Controller()
class HomeController {
  @Get()
  home() {
    return "home";
  }
}

@Module({ controllers: [HomeController], providers: [{ provide: APP_GUARD, useClass: JwtAuthGuard }] })
class WithUseClass {}

@Module({ controllers: [HomeController], providers: [{ provide: APP_GUARD, useExisting: JwtAuthGuard }, JwtAuthGuard] })
class WithUseExisting {}

const allowAll = { canActivate: () => true };
for (const [name, root] of [["useClass", WithUseClass], ["useExisting", WithUseExisting]] as const) {
  for (const method of ["overrideGuard", "overrideProvider"] as const) {
    const moduleRef = await Test.createTestingModule({ imports: [root] })[method](JwtAuthGuard).useValue(allowAll).compile();
    const app = moduleRef.createNestApplication();
    await app.init();
    const res = await request(app.getHttpServer()).get("/");
    console.log(name, method, res.status);
    await app.close();
  }
}
```

```text
▶ useClass overrideGuard 403
▶ useClass overrideProvider 403
▶ useExisting overrideGuard 403
▶ useExisting overrideProvider 200
```

Лише одна з чотирьох комбінацій працює: `useExisting` + `overrideProvider`. Те саме стосується `APP_INTERCEPTOR`, `APP_PIPE`, `APP_FILTER`. Покращувачі з `app.useGlobalGuards(...)` у `main.ts` у тестовий модуль не потрапляють узагалі (про це — у розділі 7).

---

## 6. Підміна модулів

`overrideModule(Module).useModule(Replacement)` замінює цілий імпорт — наприклад, модуль інтеграції з платіжною системою на модуль із підробками. Модулі зіставляються **за посиланням**. Для статичного модуля посилання — це клас. Для динамічного — об'єкт, який повернув `register()`/`forRoot()`; повторний виклик фабрики створює **інший** об'єкт, і підміна мовчки не спрацьовує:

```ts
import { DynamicModule, Inject, Injectable, Module } from "@nestjs/common";
import { Test } from "@nestjs/testing";

@Module({})
class StorageModule {
  static register(bucket: string): DynamicModule {
    return { module: StorageModule, providers: [{ provide: "BUCKET", useValue: bucket }], exports: ["BUCKET"] };
  }
}

@Module({ providers: [{ provide: "BUCKET", useValue: "test-bucket" }], exports: ["BUCKET"] })
class FakeStorageModule {}

export const storage = StorageModule.register("prod-bucket");

@Injectable()
class Uploads {
  constructor(@Inject("BUCKET") readonly bucket: string) {}
}

@Module({ imports: [storage], providers: [Uploads] })
class UploadsModule {}

const wrong = await Test.createTestingModule({ imports: [UploadsModule] })
  .overrideModule(StorageModule.register("prod-bucket"))
  .useModule(FakeStorageModule)
  .compile();

const right = await Test.createTestingModule({ imports: [UploadsModule] })
  .overrideModule(storage)
  .useModule(FakeStorageModule)
  .compile();

console.log(wrong.get(Uploads).bucket, right.get(Uploads).bucket);
```

```text
▶ prod-bucket test-bucket
```

Тому динамічні модулі, які доведеться підміняти в тестах, виносять у константу й експортують.

---

## 7. E2E-тести: застосунок і HTTP-запити

`moduleRef.createNestApplication()` створює повноцінний застосунок (за замовчуванням — Express), `app.init()` реєструє маршрути й викликає хуки. Слухати порт не обов'язково: Supertest приймає `app.getHttpServer()` і сам піднімає його на випадковому порту на час запиту.

Головна пастка e2e: **`main.ts` у тесті не виконується.** Усе, що налаштовано там — `useGlobalPipes`, `setGlobalPrefix`, `enableVersioning`, `useGlobalFilters`, `enableCors`, кукі, — у тестовому застосунку відсутнє. Тест перевіряє не той застосунок, що в продакшені:

```ts
import { Body, Controller, Module, Post } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { IsEmail } from "class-validator";
import request from "supertest";

class CreateUserDto {
  @IsEmail()
  email: string;
}

@Controller("users")
class UsersController {
  @Post()
  create(@Body() dto: CreateUserDto) {
    return { created: dto.email };
  }
}

@Module({ controllers: [UsersController] })
class UsersModule {}

const moduleRef = await Test.createTestingModule({ imports: [UsersModule] }).compile();
const app = moduleRef.createNestApplication();
await app.init();

const res = await request(app.getHttpServer()).post("/users").send({ email: "not-an-email" });
console.log(res.status, res.body);
await app.close();
```

```text
▶ 201 { created: 'not-an-email' }
```

Валідації немає — у продакшені `ValidationPipe` підключено в `main.ts`. Правильний підхід — винести налаштування в функцію і викликати її і в `main.ts`, і в тестах, **до** `app.init()`:

Файл `src/configure-app.ts`:

```ts
import { INestApplication, ValidationPipe } from "@nestjs/common";

export function configureApp(app: INestApplication) {
  app.setGlobalPrefix("api");
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
  return app;
}
```

Файл `src/users.module.ts`:

```ts
import { Body, Controller, Get, Injectable, Module, NotFoundException, Param, ParseIntPipe, Post } from "@nestjs/common";
import { IsEmail } from "class-validator";

export class CreateUserDto {
  @IsEmail()
  email: string;
}

@Injectable()
export class UsersRepository {
  private readonly rows = new Map<number, string>();

  insert(email: string) {
    const id = this.rows.size + 1;
    this.rows.set(id, email);
    return { id, email };
  }

  find(id: number) {
    const email = this.rows.get(id);
    return email ? { id, email } : null;
  }
}

@Controller("users")
export class UsersController {
  constructor(private readonly repo: UsersRepository) {}

  @Post()
  create(@Body() dto: CreateUserDto) {
    return this.repo.insert(dto.email);
  }

  @Get(":id")
  one(@Param("id", ParseIntPipe) id: number) {
    const user = this.repo.find(id);
    if (!user) throw new NotFoundException();
    return user;
  }
}

@Module({ controllers: [UsersController], providers: [UsersRepository] })
export class UsersModule {}
```

Файл `src/main.ts`:

```ts
import { NestFactory } from "@nestjs/core";
import { configureApp } from "./configure-app.js";
import { UsersModule } from "./users.module.js";

const app = await NestFactory.create(UsersModule);
configureApp(app);
await app.listen(process.env.PORT ?? 3000);
```

Файл `test/users.e2e-spec.ts`:

```ts
import { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { App } from "supertest/types.js";
import { configureApp } from "../src/configure-app.js";
import { UsersModule } from "../src/users.module.js";

describe("Users (e2e)", () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [UsersModule] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it("creates and reads a user", async () => {
    const created = await request(app.getHttpServer()).post("/api/users").send({ email: "ann@example.com" }).expect(201);
    expect(created.body).toEqual({ id: 1, email: "ann@example.com" });

    await request(app.getHttpServer()).get("/api/users/1").expect(200, { id: 1, email: "ann@example.com" });
  });

  it("rejects invalid and unknown fields", async () => {
    const res = await request(app.getHttpServer()).post("/api/users").send({ email: "x", role: "admin" }).expect(400);
    expect(res.body.message).toEqual(["property role should not exist", "email must be an email"]);
  });

  it("returns 404 for a missing user", () => {
    return request(app.getHttpServer()).get("/api/users/99").expect(404);
  });
});
```

Файл `vitest.config.e2e.ts`:

```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: "./",
    include: ["**/*.e2e-spec.ts"],
  },
});
```

```sh
vitest run --config ./vitest.config.e2e.ts --reporter=verbose
```

```text
 ✓ test/users.e2e-spec.ts > Users (e2e) > creates and reads a user
 ✓ test/users.e2e-spec.ts > Users (e2e) > rejects invalid and unknown fields
 ✓ test/users.e2e-spec.ts > Users (e2e) > returns 404 for a missing user

 Test Files  1 passed (1)
      Tests  3 passed (3)
```

Кілька деталей цього тесту:

- `beforeEach` створює **свіжий** застосунок для кожного тесту, тож репозиторій у пам'яті щоразу порожній і тести не залежать від порядку. Якщо збірка дорога, застосунок створюють у `beforeAll`, а стан чистять окремо.
- `afterEach`/`afterAll` з `app.close()` обов'язкові: без них лишаються відкриті з'єднання з БД, таймери й черги, і Vitest «висить» або скаржиться на незакриті ресурси.
- `.expect(status, body)` у Supertest порівнює тіло глибоко; для часткової перевірки беруть `res.body` і `expect(...)` раннера.

**Налаштування після `init()` не діють.** Маршрути реєструються в `init()`, і глобальні pipes чи префікс, додані пізніше, до них не потрапляють:

```ts
import { Body, Controller, Module, Post, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { IsInt } from "class-validator";
import request from "supertest";

class QtyDto {
  @IsInt()
  qty: number;
}

@Controller()
class OrdersController {
  @Post()
  create(@Body() dto: QtyDto) {
    return dto;
  }
}

@Module({ controllers: [OrdersController] })
class OrdersModule {}

const moduleRef = await Test.createTestingModule({ imports: [OrdersModule] }).compile();
const app = moduleRef.createNestApplication();
await app.init();
app.useGlobalPipes(new ValidationPipe());

console.log((await request(app.getHttpServer()).post("/").send({ qty: "many" })).status);
await app.close();
```

```text
▶ 201
```

**Без Supertest.** Node-адаптер і Fastify мають `app.inject()` — запит без мережі. Якщо застосунок працює на Node-адаптері, його треба передати в `createNestApplication`, інакше тест перевірятиме Express:

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestNodeApplication, NodeAdapter } from "@nestjs/platform-node";
import { Test } from "@nestjs/testing";

@Controller("health")
class HealthController {
  @Get()
  check() {
    return { status: "ok" };
  }
}

@Module({ controllers: [HealthController] })
class HealthModule {}

const moduleRef = await Test.createTestingModule({ imports: [HealthModule] }).compile();
const app = moduleRef.createNestApplication<NestNodeApplication>(new NodeAdapter());
await app.init();

const res = await app.inject({ method: "GET", url: "/health" });
console.log(res.statusCode, res.payload, res.json());
await app.close();
```

```text
▶ 200 {"status":"ok"} { status: 'ok' }
```

Для Fastify після `app.init()` додатково чекають `await app.getHttpAdapter().getInstance().ready()`. Ще один варіант — `await app.listen(0)` і звичайний `fetch` на `await app.getUrl()`: так перевіряють те, що проходить лише через справжній сокет (стиснення, потоки, keep-alive).

---

## 8. Перевірка логів: `CapturingLogger`

Логи — частина поведінки: попередження про повтор платежу, помилка з контекстом для чергового інженера. `CapturingLogger` з `@nestjs/testing` записує кожен виклик (і фреймворку, і всіх `Logger`) як структуровані записи замість друку:

```ts
import { Injectable, Logger } from "@nestjs/common";
import { CapturingLogger, Test } from "@nestjs/testing";

@Injectable()
class Payments {
  private readonly logger = new Logger(Payments.name);

  charge(orderId: string, attempt: number) {
    if (attempt > 1) this.logger.warn(`retrying charge for ${orderId}`, { attempt });
    return "charged";
  }
}

const logger = new CapturingLogger();
const moduleRef = await Test.createTestingModule({ providers: [Payments] }).setLogger(logger).compile();

console.log(logger.entries.map((e) => `${e.level} [${e.context}] ${e.message}`));
logger.clear();

moduleRef.get(Payments).charge("o-1", 2);
const entry = logger.assertLogged({ level: "warn", context: "Payments", message: /retrying/ });
console.log(entry.params);

try {
  logger.assertNotLogged({ level: "warn" });
} catch (e) {
  console.log((e as Error).message);
}
```

```text
▶ [ 'log [InstanceLoader] RootTestModule dependencies initialized' ]
▶ { attempt: 2 }
▶ Expected no log entry matching { level: 'warn' }, but 1 matched.
▶ Captured entries:
▶   WARN [Payments] retrying charge for o-1 { attempt: 2 }
```

- `setLogger()` ставить логер **до** `compile()`, тож потрапляють і системні записи (`InstanceLoader`). Тому перед дією, яку перевіряють, роблять `clear()`.
- Матчер — об'єкт або предикат: `level`; `context` (рядок — точний збіг, `RegExp` — перевірка); `message` (рядок — входження, `RegExp` — перевірка); `params` (глибока рівність вказаних ключів).
- `assertLogged` повертає перший збіг, `assertNotLogged` кидає `Error`, якщо щось знайшлося. Повідомлення помилки містить список записів, тож причину видно в звіті будь-якого раннера.
- Логер захоплює всі рівні незалежно від `NEST_LOG_LEVEL`; `logLevels` у конструкторі звужує, `print: true` додатково друкує для налагодження.

---

## 9. Request-scoped провайдери в e2e

Request-scoped екземпляр створюється на кожен запит і зникає після нього, тож перевірити його стан ззовні нема як. Прийом: заздалегідь створити `contextId` і змусити Nest використовувати його для всіх запитів, підмінивши `ContextIdFactory.getByRequest`. Тоді `moduleRef.resolve(X, contextId)` повертає той самий екземпляр, що бачили запити:

```ts
import { Controller, Get, Injectable, Module, Scope } from "@nestjs/common";
import { ContextIdFactory } from "@nestjs/core";
import { Test } from "@nestjs/testing";
import request from "supertest";

@Injectable({ scope: Scope.REQUEST })
class RequestStats {
  queries = 0;
}

@Controller("items")
class ItemsController {
  constructor(private readonly stats: RequestStats) {}

  @Get()
  list() {
    this.stats.queries += 2;
    return { queries: this.stats.queries };
  }
}

@Module({ controllers: [ItemsController], providers: [RequestStats] })
class ItemsModule {}

const moduleRef = await Test.createTestingModule({ imports: [ItemsModule] }).compile();
const app = moduleRef.createNestApplication();
await app.init();

const contextId = ContextIdFactory.create();
const original = ContextIdFactory.getByRequest;
ContextIdFactory.getByRequest = () => contextId;

await request(app.getHttpServer()).get("/items");
console.log((await request(app.getHttpServer()).get("/items")).body);
console.log((await moduleRef.resolve(RequestStats, contextId)).queries);

ContextIdFactory.getByRequest = original;
console.log((await request(app.getHttpServer()).get("/items")).body);
await app.close();
```

```text
▶ { queries: 4 }
▶ 4
▶ { queries: 2 }
```

Поки підміна діє, **усі** запити ділять одне піддерево — стан накопичується, як у singleton. У Vitest це робиться через `vi.spyOn(ContextIdFactory, "getByRequest").mockImplementation(() => contextId)` і відновлюється `vi.restoreAllMocks()`.

---

## 10. База даних у тестах

Є три стратегії, і зазвичай використовують усі три на різних рівнях.

**1. Підробка репозиторію.** Для unit-тесту сервісу репозиторій TypeORM підміняють за токеном `getRepositoryToken(Entity)` — саме його використовує `@InjectRepository(Entity)`:

```ts
import { Injectable } from "@nestjs/common";
import { InjectRepository, getRepositoryToken } from "@nestjs/typeorm";
import { Column, Entity, PrimaryGeneratedColumn, Repository } from "typeorm";
import { Test } from "@nestjs/testing";

@Entity()
class Order {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  status: string;
}

@Injectable()
class OrdersService {
  constructor(@InjectRepository(Order) private readonly orders: Repository<Order>) {}

  async pending() {
    return this.orders.count({ where: { status: "pending" } });
  }
}

const calls: unknown[] = [];
const moduleRef = await Test.createTestingModule({
  providers: [OrdersService, { provide: getRepositoryToken(Order), useValue: { count: async (opts: unknown) => (calls.push(opts), 3) } }],
}).compile();

console.log(await moduleRef.get(OrdersService).pending(), JSON.stringify(calls));
console.log(String(getRepositoryToken(Order)));
```

```text
▶ 3 [{"where":{"status":"pending"}}]
▶ OrderRepository
```

Якщо модуль імпортується цілком (з `TypeOrmModule.forFeature([Order])`), репозиторій підміняють через `overrideProvider(getRepositoryToken(Order))`. `forRoot` при цьому не потрібен: підмінений провайдер більше не залежить від `DataSource`. Мінус підробки репозиторію — вона нічого не знає про SQL: неправильна умова `where`, обмеження унікальності чи транзакція залишаються неперевіреними.

**2. Справжня база в пам'яті.** SQLite `:memory:` створюється за мілісекунди, `synchronize: true` будує схему з сутностей. Добре для перевірки логіки запитів і обмежень:

```ts
import { Injectable, Module } from "@nestjs/common";
import { InjectRepository, TypeOrmModule } from "@nestjs/typeorm";
import { Column, DataSource, Entity, PrimaryGeneratedColumn, Repository } from "typeorm";
import { Test } from "@nestjs/testing";

@Entity()
class Account {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ unique: true })
  email: string;
}

@Injectable()
class Accounts {
  constructor(@InjectRepository(Account) private readonly repo: Repository<Account>) {}

  open(email: string) {
    return this.repo.save(this.repo.create({ email }));
  }

  count() {
    return this.repo.count();
  }
}

@Module({ imports: [TypeOrmModule.forFeature([Account])], providers: [Accounts] })
class AccountsModule {}

const moduleRef = await Test.createTestingModule({
  imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Account], synchronize: true }), AccountsModule],
}).compile();

const accounts = moduleRef.get(Accounts);
await accounts.open("ann@example.com");
try {
  await accounts.open("ann@example.com");
} catch (e) {
  console.log((e as Error).constructor.name, (e as { driverError?: { code?: string } }).driverError?.code);
}
console.log(await accounts.count());

await moduleRef.get(DataSource).synchronize(true);
console.log(await accounts.count());

await moduleRef.close();
console.log(moduleRef.get(DataSource).isInitialized);
```

```text
▶ QueryFailedError SQLITE_CONSTRAINT_UNIQUE
▶ 1
▶ 0
▶ false
```

`synchronize(true)` перестворює схему — швидке очищення між тестами. `moduleRef.close()` закриває з'єднання (`isInitialized` стає `false`); без нього тестовий процес не завершиться на справжній базі.

Обмеження: SQLite — не PostgreSQL. Інші типи (`jsonb`, масиви, `timestamptz`), інша поведінка транзакцій і блокувань (у `better-sqlite3` одне з'єднання), немає `ON CONFLICT ... DO UPDATE` у тому самому вигляді. Тест «зелений» на SQLite не гарантує роботу на продакшен-базі.

**3. Справжня база того самого типу.** Для інтеграційних і e2e-тестів запускають ту саму СУБД, що й у продакшені: контейнер у CI (`services:` у GitHub Actions, Docker Compose локально) або Testcontainers, що піднімає контейнер прямо з тесту. Схему створюють **міграціями**, а не `synchronize`, — так тести заодно перевіряють міграції. Ізоляція тестів:

| Спосіб | Як | Плюси | Мінуси |
|---|---|---|---|
| очищення таблиць | `TRUNCATE ... RESTART IDENTITY CASCADE` у `beforeEach` | просто, працює з будь-яким кодом | повільніше на великій схемі |
| транзакція на тест | відкрити транзакцію в `beforeEach`, `ROLLBACK` в `afterEach` | дуже швидко | код має використовувати те саме з'єднання; власні транзакції коду ламають схему |
| окрема база на воркер | `test_${VITEST_POOL_ID}` | паралельні тести без конфліктів | треба створювати й мігрувати кожну |

Vitest запускає файли паралельно в кількох воркерах. Спільна база без ізоляції дає «плаваючі» тести, що падають лише разом. Або окрема база на воркер, або `fileParallelism: false` для інтеграційних тестів.

---

## 11. Практики

- Тестувати поведінку, а не реалізацію: «повертає лише дорослих котів», «кидає 409 при повторному email», а не «викликає `repo.find` з такими аргументами» — окрім випадків, коли виклик і є поведінкою (надіслати лист, списати гроші).
- Підробляти **межі системи** (HTTP-клієнти, пошта, платежі, черги, годинник, генератор id), а не власні сервіси. Підробка власного сервісу перевіряє підробку.
- Конфігурацію застосунку (`configureApp`) — одна функція для `main.ts` і тестів.
- Глобальні покращувачі — через `APP_*` з `useExisting`, якщо їх доведеться підміняти.
- Динамічні модулі, які підміняють, — у константах.
- Кожен тест створює свій стан або чистить спільний; порядок тестів не має значення.
- `app.close()`/`moduleRef.close()` у `afterEach`/`afterAll` — завжди.
- Час — через провайдер-годинник або `vi.useFakeTimers()`/`vi.setSystemTime()`; випадковість — через провайдер.
- Перевірка типів тестів — окремим `tsc --noEmit`, бо Vitest типів не перевіряє.
- Покриття (`vitest run --coverage`) — індикатор пропущених гілок, а не мета: 100% покриття без перевірок у `expect` нічого не гарантує.

---

## Кілька способів зрозуміти

**1. Як репетиція в театрі.** Unit-тест — актор репетирує монолог перед дзеркалом: партнерів нема, їхні репліки читає помічник (підробки). Тест із `createTestingModule` — репетиція сцени зі справжніми партнерами, але з бутафорським реквізитом. E2E — генеральна репетиція: усе по-справжньому, крім глядачів (зовнішніх систем). `main.ts` — це світло й звук: якщо на генеральній їх не ввімкнули, вона перевіряє не той спектакль.

**2. Через граф залежностей.** Тестовий модуль — той самий граф провайдерів, що й застосунок, з окремими вузлами, замінними перед збиранням. `overrideProvider` міняє вузол за токеном; якщо вузла з таким токеном немає — міняти нічого. `APP_GUARD` з `useClass` — вузол з токеном `APP_GUARD`, тому `JwtAuthGuard` у графі не знайти. Фабрика підміни отримує залежності з модуля, де стояв вузол. Майже всі «дивні» випадки пояснюються тим, що лежить у графі і де.

**3. Через межі.** Корисне правило вибору підробок: провести межу між «нашим кодом» і «світом» (мережа, диск, час, випадковість, сторонні API). Усередині межі — справжні класи, на межі — підробки з контрольованою поведінкою. Unit-тест має межу навколо одного класу, інтеграційний — навколо модуля з базою, e2e — навколо всього застосунку.

**4. Через швидкість зворотного зв'язку.** Тест цінний, коли швидко і точно вказує на поломку. Ізольований тест — мілісекунди і точне місце; e2e — секунди і «щось у ланцюжку». Тому логіки багато тестують unit-тестами, а e2e-тестів достатньо, щоб переконатися, що шматки з'єднані правильно: маршрут знайдено, guard стоїть, pipe валідує, фільтр формує відповідь.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| e2e без налаштувань з `main.ts` | немає валідації, префікса, фільтрів — тест перевіряє інший застосунок | спільна `configureApp(app)` |
| `useGlobalPipes`/`setGlobalPrefix` після `app.init()` | не діють | до `init()` |
| `overrideGuard(JwtAuthGuard)` для `APP_GUARD` з `useClass` | справжній guard працює далі | `useExisting` + `overrideProvider` |
| `@UseGuards(new Guard())` і `overrideGuard` | підміна не діє | підключати класом |
| `overrideProvider` з опечаткою чи не тим токеном | мовчки працює справжня реалізація | перевіряти, що підробку викликано |
| `overrideModule(Dyn.register(...))` | новий об'єкт, підміна не діє | константа з динамічним модулем |
| `useFactory` з `inject` токена лише з тесту | `UnknownDependenciesException` у модулі оригіналу | `@Global()` модуль або `useValue` |
| `useMocker` повертає `undefined` | `UnknownDependenciesException` | повертати підробку для кожного токена |
| `get()` для request-scoped провайдера | `InvalidClassScopeException` | `resolve()` (з `contextId`) |
| очікування `onModuleInit` після `compile()` | хуки не викликані | `moduleRef.init()` або `app.init()` |
| немає `app.close()` | відкриті з'єднання, тести висять | `afterEach`/`afterAll` |
| спільний стан між тестами | тести залежать від порядку | `beforeEach` або очищення |
| SQLite замість PostgreSQL для інтеграційних тестів | різниця типів і транзакцій | та сама СУБД у контейнері |
| тест на Express при Node/Fastify-адаптері | перевіряється інша платформа | передати адаптер у `createNestApplication` |
| довіра Vitest щодо типів | помилки типів у тестах непомічені | `tsc --noEmit` у CI |

## Шпаргалка

```ts
const moduleRef = await Test.createTestingModule({ imports: [UsersModule], providers: [...] })
  .overrideProvider(Mailer).useValue({ send: vi.fn() })
  .overrideProvider(Clock).useClass(FakeClock)
  .overrideProvider(getRepositoryToken(User)).useValue(repoMock)
  .overrideProvider(Cfg).useFactory({ factory: (x: X) => ..., inject: [X] })
  .overrideGuard(AuthGuard).useValue({ canActivate: () => true })
  .overrideInterceptor(I).useClass(J)  .overridePipe(P)...  .overrideFilter(F)...
  .overrideModule(storageModule).useModule(FakeStorageModule)
  .useMocker((token) => (token === Users ? usersMock : autoMock()))
  .setLogger(new CapturingLogger())
  .compile();

moduleRef.get(X)  await moduleRef.resolve(X, contextId)  moduleRef.select(M).get(X, { strict: true })
await moduleRef.init()  await moduleRef.close()

providers: [{ provide: APP_GUARD, useExisting: JwtAuthGuard }, JwtAuthGuard]

const app = configureApp(moduleRef.createNestApplication());
await app.init();
await request(app.getHttpServer()).post("/api/users").send(body).expect(201);
await app.inject({ method: "GET", url: "/health" });
await app.close();

logger.clear(); logger.assertLogged({ level: "warn", context: "Payments", message: /retry/ }); logger.assertNotLogged({ level: "error" });

vi.spyOn(ContextIdFactory, "getByRequest").mockImplementation(() => contextId);
```

```text
compile() — екземпляри без хуків; init() — хуки; close() — знищення
get — singleton; resolve — scoped (новий без contextId)
override* — за токеном/посиланням; немає збігу → мовчки нічого
APP_* useClass не підмінити; useExisting + overrideProvider — так
main.ts у тестах не виконується → configureApp до init()
HttpAdapterHost порожній до createNestApplication()
Vitest не перевіряє типи → tsc --noEmit
```

## Задачі для закріплення

### Рівень 1. Тестовий модуль

**1.** Що виведе програма?

```ts
import { Injectable } from "@nestjs/common";
import { Test } from "@nestjs/testing";

@Injectable()
class Counter {
  value = 0;
}

@Injectable()
class A {
  constructor(readonly counter: Counter) {}
}

@Injectable()
class B {
  constructor(readonly counter: Counter) {}
}

const moduleRef = await Test.createTestingModule({ providers: [A, B, Counter] }).compile();
moduleRef.get(A).counter.value++;
moduleRef.get(B).counter.value++;
console.log(moduleRef.get(Counter).value);

const second = await Test.createTestingModule({ providers: [A, B, Counter] }).compile();
console.log(second.get(Counter).value);
```

**2.** Що виведе програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { Test } from "@nestjs/testing";

@Injectable()
class Db {}

@Module({ providers: [Db] })
class DbModule {}

@Injectable()
class Users {
  constructor(private readonly db: Db) {}
}

@Module({ imports: [DbModule], providers: [Users] })
class UsersModule {}

await Test.createTestingModule({ imports: [UsersModule] }).compile();
console.log("compiled");
```

**3.** Що виведе програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { Test } from "@nestjs/testing";

@Injectable()
class Secret {
  value = "hidden";
}

@Module({ providers: [Secret] })
class VaultModule {}

const moduleRef = await Test.createTestingModule({ imports: [VaultModule] }).compile();
console.log(moduleRef.get(Secret).value);
try {
  moduleRef.get(Secret, { strict: true });
} catch (e) {
  console.log((e as Error).constructor.name);
}
console.log(moduleRef.select(VaultModule).get(Secret, { strict: true }).value);
```

**4.** Що виведе програма?

```ts
import { Injectable, OnModuleInit } from "@nestjs/common";
import { Test } from "@nestjs/testing";

@Injectable()
class Catalog implements OnModuleInit {
  private items: string[] = [];

  onModuleInit() {
    this.items = ["book", "pen"];
  }

  count() {
    return this.items.length;
  }
}

const moduleRef = await Test.createTestingModule({ providers: [Catalog] }).compile();
console.log(moduleRef.get(Catalog).count());
await moduleRef.init();
console.log(moduleRef.get(Catalog).count());
```

**5.** Що виведе програма?

```ts
import { Injectable, Scope } from "@nestjs/common";
import { ContextIdFactory } from "@nestjs/core";
import { Test } from "@nestjs/testing";

@Injectable({ scope: Scope.TRANSIENT })
class Tracker {
  readonly id = Math.random();
}

@Injectable()
class Service {
  constructor(readonly tracker: Tracker) {}
}

const moduleRef = await Test.createTestingModule({ providers: [Service, Tracker] }).compile();
const contextId = ContextIdFactory.create();
const a = await moduleRef.resolve(Tracker, contextId);
const b = await moduleRef.resolve(Tracker, contextId);
const c = await moduleRef.resolve(Tracker);
console.log(a === b, a === c, moduleRef.get(Service).tracker === a);
```

**6.** Що виведе програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { HttpAdapterHost } from "@nestjs/core";
import { Test } from "@nestjs/testing";

@Injectable()
class AdapterInfo {
  constructor(private readonly host: HttpAdapterHost) {}

  name() {
    return this.host.httpAdapter?.getType() ?? "none";
  }
}

@Module({ providers: [AdapterInfo] })
class InfoModule {}

const moduleRef = await Test.createTestingModule({ imports: [InfoModule] }).compile();
console.log(moduleRef.get(AdapterInfo).name());
const app = moduleRef.createNestApplication();
console.log(moduleRef.get(AdapterInfo).name());
await app.close();
```

**7.** Що виведе програма?

```ts
import { Injectable } from "@nestjs/common";
import { ModuleRef } from "@nestjs/core";
import { Test } from "@nestjs/testing";

@Injectable()
class Greeter {
  greet(name: string) {
    return `Hello, ${name}`;
  }
}

const moduleRef = await Test.createTestingModule({ providers: [Greeter] }).compile();
const viaCreate = await moduleRef.get(ModuleRef).create(Greeter);
console.log(viaCreate === moduleRef.get(Greeter), viaCreate.greet("Ann"));
```

**8.** Чому тест через `Test.createTestingModule` ловить більше помилок, ніж ізольований `new Service(fake)`, і чому ізольовані тести все одно потрібні?

### Рівень 2. Підміни

**9.** Що виведе програма?

```ts
import { Injectable } from "@nestjs/common";
import { Test } from "@nestjs/testing";

@Injectable()
class SmsSender {
  send(phone: string) {
    return `REAL SMS to ${phone}`;
  }
}

@Injectable()
class SmsSenderV2 {
  send(phone: string) {
    return `REAL V2 SMS to ${phone}`;
  }
}

@Injectable()
class Otp {
  constructor(private readonly sms: SmsSenderV2) {}
  request(phone: string) {
    return this.sms.send(phone);
  }
}

const moduleRef = await Test.createTestingModule({ providers: [Otp, SmsSenderV2] })
  .overrideProvider(SmsSender)
  .useValue({ send: () => "fake" })
  .compile();

console.log(moduleRef.get(Otp).request("+380000000000"));
```

**10.** Що виведе програма?

```ts
import { Injectable } from "@nestjs/common";
import { Test } from "@nestjs/testing";

@Injectable()
class Inventory {
  stock(sku: string) {
    return 0;
  }
}

@Injectable()
class Orders {
  constructor(private readonly inventory: Inventory) {}

  canOrder(sku: string) {
    return this.inventory.stock(sku) > 0;
  }
}

const moduleRef = await Test.createTestingModule({ providers: [Orders, Inventory] }).compile();
const orders = moduleRef.get(Orders);
console.log(orders.canOrder("pen"));

const inventory = moduleRef.get(Inventory);
const original = inventory.stock;
inventory.stock = (sku: string) => (sku === "pen" ? 5 : 0);
console.log(orders.canOrder("pen"), orders.canOrder("cup"));

inventory.stock = original;
console.log(orders.canOrder("pen"));
```

**11.** Що виведе програма?

```ts
import { Inject, Injectable } from "@nestjs/common";
import { Test } from "@nestjs/testing";

const API_URL = Symbol("API_URL");

@Injectable()
class Client {
  constructor(@Inject(API_URL) readonly url: string) {}
}

const moduleRef = await Test.createTestingModule({ providers: [Client] })
  .useMocker((token) => {
    if (token === API_URL) return "http://fake";
    return undefined;
  })
  .compile();

console.log(moduleRef.get(Client).url, moduleRef.get(API_URL));
```

**12.** Що виведе програма?

```ts
import { Injectable } from "@nestjs/common";
import { Test } from "@nestjs/testing";

@Injectable()
class Geo {}

@Injectable()
class Weather {}

@Injectable()
class Forecast {
  constructor(private readonly geo: Geo, private readonly weather: Weather) {}
}

await Test.createTestingModule({ providers: [Forecast] })
  .useMocker((token) => (token === Geo ? {} : undefined))
  .compile();
console.log("compiled");
```

**13.** Що виведе програма?

```ts
import { Global, Injectable, Module } from "@nestjs/common";
import { Test } from "@nestjs/testing";

@Injectable()
class Currency {
  code() {
    return "UAH";
  }
}

@Module({ providers: [Currency], exports: [Currency] })
class MoneyModule {}

@Injectable()
class Invoice {
  constructor(private readonly currency: Currency) {}
  label() {
    return `100 ${this.currency.code()}`;
  }
}

@Module({ imports: [MoneyModule], providers: [Invoice] })
class InvoiceModule {}

@Injectable()
class TestSettings {
  code = "EUR";
}

@Global()
@Module({ providers: [TestSettings], exports: [TestSettings] })
class TestSettingsModule {}

const moduleRef = await Test.createTestingModule({ imports: [InvoiceModule, TestSettingsModule] })
  .overrideProvider(Currency)
  .useFactory({ factory: (s: TestSettings) => ({ code: () => s.code }), inject: [TestSettings] })
  .compile();

console.log(moduleRef.get(Invoice).label());
```

**14.** Що виведе програма?

```ts
import { Injectable } from "@nestjs/common";
import { Test } from "@nestjs/testing";

@Injectable()
class Tax {
  rate() {
    return 0.2;
  }
}

class ZeroTax {
  rate() {
    return 0;
  }
}

@Injectable()
class Pricing {
  constructor(private readonly tax: Tax) {}
  gross(net: number) {
    return net * (1 + this.tax.rate());
  }
}

const moduleRef = await Test.createTestingModule({ providers: [Pricing, Tax] })
  .overrideProvider(Tax)
  .useClass(ZeroTax)
  .compile();

console.log(moduleRef.get(Pricing).gross(100), moduleRef.get(Tax) instanceof ZeroTax, moduleRef.get(Tax) instanceof Tax);
```

**15.** Що поверне сервер на кожен запит?

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, UseInterceptors } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { map } from "rxjs";
import request from "supertest";

@Injectable()
class WrapInterceptor implements NestInterceptor {
  intercept(_ctx: ExecutionContext, next: CallHandler) {
    return next.handle().pipe(map((data) => ({ data })));
  }
}

@Controller()
@UseInterceptors(WrapInterceptor)
class AppController {
  @Get()
  hello() {
    return "hi";
  }
}

@Module({ controllers: [AppController] })
class HelloModule {}

const moduleRef = await Test.createTestingModule({ imports: [HelloModule] })
  .overrideInterceptor(WrapInterceptor)
  .useValue({ intercept: (_ctx: ExecutionContext, next: CallHandler) => next.handle().pipe(map((data) => ({ test: data }))) })
  .compile();
const app = moduleRef.createNestApplication();
await app.init();
const res = await request(app.getHttpServer()).get("/");
console.log(res.body);
await app.close();
```

**16.** Що виведе програма?

```ts
import { CanActivate, Controller, Get, Injectable, Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { Test } from "@nestjs/testing";
import request from "supertest";

@Injectable()
class ApiKeyGuard implements CanActivate {
  canActivate() {
    return false;
  }
}

@Controller()
class StatusController {
  @Get()
  status() {
    return "up";
  }
}

@Module({ controllers: [StatusController], providers: [{ provide: APP_GUARD, useClass: ApiKeyGuard }] })
class StatusModule {}

const moduleRef = await Test.createTestingModule({ imports: [StatusModule] })
  .overrideProvider(APP_GUARD)
  .useValue({ canActivate: () => true })
  .compile();
const app = moduleRef.createNestApplication();
await app.init();
console.log((await request(app.getHttpServer()).get("/")).status);
await app.close();
```

**17.** Що виведе програма?

```ts
import { DynamicModule, Inject, Injectable, Module } from "@nestjs/common";
import { Test } from "@nestjs/testing";

@Module({})
class MailModule {
  static forRoot(from: string): DynamicModule {
    return { module: MailModule, providers: [{ provide: "FROM", useValue: from }], exports: ["FROM"] };
  }
}

@Module({ providers: [{ provide: "FROM", useValue: "test@local" }], exports: ["FROM"] })
class FakeMailModule {}

@Injectable()
class Notifier {
  constructor(@Inject("FROM") readonly from: string) {}
}

const a = await Test.createTestingModule({ imports: [MailModule.forRoot("noreply@shop.com")], providers: [Notifier] })
  .overrideModule(MailModule)
  .useModule(FakeMailModule)
  .compile();
console.log(a.get(Notifier).from);
```

**18.** Що виведе програма?

```ts
import { Injectable, PipeTransform, Controller, Get, Module, Query, UsePipes } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";

@Injectable()
class TrimPipe implements PipeTransform {
  transform(value: unknown) {
    return typeof value === "string" ? value.trim() : value;
  }
}

@Controller()
class SearchController {
  @Get()
  search(@Query("q", TrimPipe) q: string) {
    return `[${q}]`;
  }
}

@Module({ controllers: [SearchController] })
class SearchModule {}

const moduleRef = await Test.createTestingModule({ imports: [SearchModule] })
  .overridePipe(TrimPipe)
  .useValue({ transform: (v: string) => v.toUpperCase() })
  .compile();
const app = moduleRef.createNestApplication();
await app.init();
console.log((await request(app.getHttpServer()).get("/?q=%20cat%20")).text);
await app.close();
```

### Рівень 3. E2E

**19.** Що поверне сервер?

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";

@Controller("cats")
class CatsController {
  @Get()
  list() {
    return ["Tom"];
  }
}

@Module({ controllers: [CatsController] })
class CatsModule {}

const moduleRef = await Test.createTestingModule({ imports: [CatsModule] }).compile();
const app = moduleRef.createNestApplication();
await app.init();
const server = app.getHttpServer();
console.log((await request(server).get("/api/cats")).status, (await request(server).get("/cats")).status);
await app.close();
```

**20.** Що виведе програма?

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";

@Controller("cats")
class CatsController {
  @Get()
  list() {
    return ["Tom"];
  }
}

@Module({ controllers: [CatsController] })
class CatsModule {}

const moduleRef = await Test.createTestingModule({ imports: [CatsModule] }).compile();
const app = moduleRef.createNestApplication();
await app.init();
app.setGlobalPrefix("api");
const server = app.getHttpServer();
console.log((await request(server).get("/api/cats")).status, (await request(server).get("/cats")).status);
await app.close();
```

**21.** Що виведе програма?

```ts
import { Controller, Get, HttpException, Module, NotFoundException, Param } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";

@Controller("books")
class BooksController {
  @Get(":id")
  one(@Param("id") id: string) {
    if (id === "1") return { id: 1, title: "Dune" };
    throw new NotFoundException(`Book ${id} not found`);
  }
}

@Module({ controllers: [BooksController] })
class BooksModule {}

const moduleRef = await Test.createTestingModule({ imports: [BooksModule] }).compile();
const app = moduleRef.createNestApplication();
await app.init();
const server = app.getHttpServer();

const ok = await request(server).get("/books/1").expect(200).expect("Content-Type", /json/);
console.log(ok.body);

try {
  await request(server).get("/books/2").expect(200);
} catch (e) {
  console.log((e as Error).message);
}
await app.close();
```

**22.** Що виведе програма?

```ts
import { Controller, Get, Injectable, Module, OnModuleDestroy } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";

@Injectable()
class Connection implements OnModuleDestroy {
  open = true;
  onModuleDestroy() {
    this.open = false;
    console.log("connection closed");
  }
}

@Controller()
class PingController {
  @Get()
  ping() {
    return "pong";
  }
}

@Module({ controllers: [PingController], providers: [Connection] })
class PingModule {}

const moduleRef = await Test.createTestingModule({ imports: [PingModule] }).compile();
const app = moduleRef.createNestApplication();
await app.init();
console.log((await request(app.getHttpServer()).get("/")).text);
const conn = app.get(Connection);
await app.close();
console.log(conn.open);
```

**23.** Що виведе програма?

```ts
import { Body, Controller, Module, Post, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { IsString, MinLength } from "class-validator";
import request from "supertest";

class LoginDto {
  @IsString()
  @MinLength(8)
  password: string;
}

@Controller("auth")
class AuthController {
  @Post("login")
  login(@Body() dto: LoginDto) {
    return { ok: true };
  }
}

@Module({ controllers: [AuthController] })
class AuthModule {}

const moduleRef = await Test.createTestingModule({ imports: [AuthModule] }).compile();
const app = moduleRef.createNestApplication();
app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
await app.init();
const server = app.getHttpServer();

const short = await request(server).post("/auth/login").send({ password: "123" });
console.log(short.status, short.body.message);
const extra = await request(server).post("/auth/login").send({ password: "12345678", admin: true });
console.log(extra.status, extra.body.message);
const good = await request(server).post("/auth/login").send({ password: "12345678" });
console.log(good.status, good.body);
await app.close();
```

**24.** Що виведе програма?

```ts
import { Controller, Get, Module, Query } from "@nestjs/common";
import { NestNodeApplication, NodeAdapter } from "@nestjs/platform-node";
import { Test } from "@nestjs/testing";

@Controller("sum")
class SumController {
  @Get()
  sum(@Query("a") a: string, @Query("b") b: string) {
    return { result: Number(a) + Number(b) };
  }
}

@Module({ controllers: [SumController] })
class SumModule {}

const moduleRef = await Test.createTestingModule({ imports: [SumModule] }).compile();
const app = moduleRef.createNestApplication<NestNodeApplication>(new NodeAdapter());
await app.init();
const res = await app.inject({ method: "GET", url: "/sum?a=2&b=40" });
console.log(res.statusCode, res.json());
const missing = await app.inject({ method: "GET", url: "/nope" });
console.log(missing.statusCode, missing.json());
await app.close();
```

**25.** Що виведе програма?

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { Test } from "@nestjs/testing";

@Controller()
class TimeController {
  @Get("time")
  time() {
    return { iso: "2026-01-01T00:00:00.000Z" };
  }
}

@Module({ controllers: [TimeController] })
class TimeModule {}

const moduleRef = await Test.createTestingModule({ imports: [TimeModule] }).compile();
const app = moduleRef.createNestApplication();
await app.listen(0);
const url = await app.getUrl();
const res = await fetch(`${url}/time`);
console.log(res.status, res.headers.get("content-type"), await res.json());
console.log(/^http:\/\/(127\.0\.0\.1|\[::1\]):\d+$/.test(url));
await app.close();
```

**26.** Чому e2e-тест має створювати застосунок через ту саму функцію налаштування, що й `main.ts`, і що в неї класти?

### Рівень 4. Логи, scope, база

**27.** Що виведе програма?

```ts
import { Injectable, Logger } from "@nestjs/common";
import { CapturingLogger, Test } from "@nestjs/testing";

@Injectable()
class Importer {
  private readonly logger = new Logger(Importer.name);

  run(rows: string[]) {
    let skipped = 0;
    for (const row of rows) {
      if (!row.includes("@")) {
        skipped++;
        this.logger.warn("invalid row", { row });
      }
    }
    this.logger.log(`imported ${rows.length - skipped} rows`);
  }
}

const logger = new CapturingLogger();
const moduleRef = await Test.createTestingModule({ providers: [Importer] }).setLogger(logger).compile();
logger.clear();

moduleRef.get(Importer).run(["a@x.io", "broken", "b@x.io", "oops"]);
console.log(logger.filter({ level: "warn" }).map((e) => e.params));
console.log(logger.find({ message: /imported/ })?.message);
console.log(logger.entries.length);
```

**28.** Що виведе програма?

```ts
import { Injectable, Logger } from "@nestjs/common";
import { CapturingLogger, Test } from "@nestjs/testing";

@Injectable()
class Billing {
  private readonly logger = new Logger(Billing.name);

  charge(amount: number) {
    try {
      if (amount <= 0) throw new Error("amount must be positive");
      return "ok";
    } catch (e) {
      this.logger.error("charge failed", (e as Error).stack);
      return "failed";
    }
  }
}

const logger = new CapturingLogger();
const moduleRef = await Test.createTestingModule({ providers: [Billing] }).setLogger(logger).compile();
logger.clear();

console.log(moduleRef.get(Billing).charge(0));
const entry = logger.assertLogged({ level: "error", context: "Billing" });
console.log(entry.message, entry.stack?.split("\n")[0]);
try {
  logger.assertNotLogged({ level: "error", context: /Bill/ });
} catch (e) {
  console.log((e as Error).message.split("\n")[0]);
}
```

**29.** Що виведе програма?

```ts
import { Controller, Get, Injectable, Module, Scope } from "@nestjs/common";
import { ContextIdFactory } from "@nestjs/core";
import { Test } from "@nestjs/testing";
import request from "supertest";

@Injectable({ scope: Scope.REQUEST })
class Cart {
  items: string[] = [];
}

@Controller("cart")
class CartController {
  constructor(private readonly cart: Cart) {}

  @Get("add")
  add() {
    this.cart.items.push("pen");
    return this.cart.items.length;
  }
}

@Module({ controllers: [CartController], providers: [Cart] })
class CartModule {}

const moduleRef = await Test.createTestingModule({ imports: [CartModule] }).compile();
const app = moduleRef.createNestApplication();
await app.init();
const server = app.getHttpServer();

console.log((await request(server).get("/cart/add")).text, (await request(server).get("/cart/add")).text);

const contextId = ContextIdFactory.create();
const original = ContextIdFactory.getByRequest;
ContextIdFactory.getByRequest = () => contextId;
console.log((await request(server).get("/cart/add")).text, (await request(server).get("/cart/add")).text);
console.log((await moduleRef.resolve(Cart, contextId)).items);
ContextIdFactory.getByRequest = original;
await app.close();
```

**30.** Що виведе програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { InjectRepository, TypeOrmModule, getRepositoryToken } from "@nestjs/typeorm";
import { Column, Entity, PrimaryGeneratedColumn, Repository } from "typeorm";
import { Test } from "@nestjs/testing";

@Entity()
class Product {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  title: string;
}

@Injectable()
class Products {
  constructor(@InjectRepository(Product) private readonly repo: Repository<Product>) {}

  titles() {
    return this.repo.find().then((rows) => rows.map((r) => r.title));
  }
}

@Module({ imports: [TypeOrmModule.forFeature([Product])], providers: [Products] })
class ProductsModule {}

const moduleRef = await Test.createTestingModule({ imports: [ProductsModule] })
  .overrideProvider(getRepositoryToken(Product))
  .useValue({ find: async () => [{ id: 1, title: "Lamp" }] })
  .compile();

console.log(await moduleRef.get(Products).titles());
```

**31.** Що виведе програма?

```ts
import { Injectable } from "@nestjs/common";
import { InjectRepository, getRepositoryToken } from "@nestjs/typeorm";
import { Column, Entity, PrimaryGeneratedColumn, Repository } from "typeorm";
import { Test } from "@nestjs/testing";

@Entity()
class Note {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  text: string;
}

@Injectable()
class Notes {
  constructor(@InjectRepository(Note) private readonly repo: Repository<Note>) {}
}

await Test.createTestingModule({ providers: [Notes, { provide: Note, useValue: {} }] }).compile();
console.log("compiled");
```

**32.** Що виведе програма?

```ts
import { Injectable, Module } from "@nestjs/common";
import { InjectRepository, TypeOrmModule } from "@nestjs/typeorm";
import { Column, Entity, PrimaryGeneratedColumn, Repository } from "typeorm";
import { Test } from "@nestjs/testing";

@Entity()
class Task {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  title: string;

  @Column({ default: false })
  done: boolean;
}

@Injectable()
class Tasks {
  constructor(@InjectRepository(Task) private readonly repo: Repository<Task>) {}

  add(title: string) {
    return this.repo.save(this.repo.create({ title }));
  }

  open() {
    return this.repo.find({ where: { done: false }, order: { id: "ASC" } });
  }

  async complete(id: number) {
    await this.repo.update(id, { done: true });
  }
}

@Module({ imports: [TypeOrmModule.forFeature([Task])], providers: [Tasks] })
class TasksModule {}

const moduleRef = await Test.createTestingModule({
  imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Task], synchronize: true }), TasksModule],
}).compile();
const tasks = moduleRef.get(Tasks);

const first = await tasks.add("write tests");
await tasks.add("ship");
await tasks.complete(first.id);
console.log((await tasks.open()).map((t) => [t.id, t.title, t.done]));
await moduleRef.close();
```

**33.** Чим небезпечне тестування з SQLite в пам'яті, якщо в продакшені PostgreSQL, і як організувати інтеграційні тести з тією самою СУБД?

**34.** Що виведе програма?

```ts
import { Injectable } from "@nestjs/common";
import { Test } from "@nestjs/testing";

@Injectable()
class Clock {
  now() {
    return new Date();
  }
}

@Injectable()
class Subscription {
  constructor(private readonly clock: Clock) {}

  isActive(until: Date) {
    return this.clock.now() < until;
  }
}

const fixed = { now: () => new Date("2026-03-01T00:00:00Z") };
const moduleRef = await Test.createTestingModule({ providers: [Subscription, { provide: Clock, useValue: fixed }] }).compile();
const sub = moduleRef.get(Subscription);
console.log(sub.isActive(new Date("2026-02-28T23:59:59Z")), sub.isActive(new Date("2026-03-01T00:00:01Z")));
```

### Рівень 5. Питання

**35.** Що з'являється в графі при `{ provide: APP_GUARD, useClass: JwtAuthGuard }` і чому `overrideGuard(JwtAuthGuard)` не діє? Як зробити guard замінним?

**36.** Що варто підробляти в тестах сервісу, а що — ні? Наведіть приклади.

**37.** Чим відрізняються `beforeEach` і `beforeAll` для створення тестового застосунку? Коли що обирати?

**38.** Vitest не перевіряє типи. Які проблеми це створює в тестах Nest і як їх закрити?

**39.** Як протестувати, що маршрут захищено guard'ом, не підміняючи сам guard?

**40.** Що таке «плаваючий» тест у контексті Nest-застосунку і які типові причини його появи?

### Рівень 6. Практика

**41.** Напишіть unit-тест (як програму, без раннера) для `TransferService.transfer(from, to, amount)`, що:
- кидає `BadRequestException`, якщо `amount <= 0`;
- кидає `ConflictException`, якщо на рахунку `from` недостатньо коштів;
- інакше викликає `accounts.debit(from, amount)` і `accounts.credit(to, amount)` саме в цьому порядку.

`AccountsRepository` (методи `balance`, `debit`, `credit`) підмініть через `useValue` з журналом викликів. Перевірте три випадки (`amount` 0; 500 при балансі 100; 50 при балансі 100) і виведіть назву винятку або журнал.

**42.** Напишіть e2e-тест (як програму) для `NotesController` з `POST /notes` (тіло `{ text }`, `@IsString() @IsNotEmpty()`) і `GET /notes`. Налаштування застосунку — функція `configureApp(app)`, що ставить префікс `api` і `ValidationPipe` з `whitelist: true`. Застосуйте її до тестового застосунку до `init()`. Перевірте Supertest'ом: створення нотатки (статус і тіло), порожній `text` (статус), список (тіло), запит без префікса (статус).

**43.** Застосунок реєструє глобальний `ApiKeyGuard` (пропускає лише запити із заголовком `x-api-key: secret`) так, щоб у тестах його можна було підмінити. Напишіть програму, яка:
1. збирає застосунок **без** підміни й показує статуси `GET /orders` без ключа і з ключем;
2. збирає застосунок, де guard підмінено на «пропускати все», і показує статус без ключа.

**44.** Напишіть фабрику для `useMocker`, що для **будь-якого** класу створює підробку, у якій кожен метод прототипу — функція-журнал: записує `"<Class>.<method>(<args JSON>)"` у спільний масив і повертає `undefined`. Перевірте на `ReportService`, що залежить від `Mailer` (метод `send(to, subject)`) і `Storage` (метод `put(key, body)`) і в `publish(id)` викликає `storage.put(\`reports/${id}\`, "...")`, потім `mailer.send("team@x.io", \`Report ${id}\`)`. Виведіть журнал після `publish(7)`.

**45.** Напишіть тест логів для `RetryingClient.fetchWithRetry(fn, attempts)`: при кожній невдалій спробі він пише `warn` «attempt N failed» з параметром `{ attempt: N }`, а після вичерпання спроб — `error` «giving up». Перевірте через `CapturingLogger`: функцію, що падає двічі й тоді повертає `"ok"`, при `attempts = 3` (результат, кількість `warn`, `assertNotLogged` для `error` не кидає) і функцію, що падає завжди, при `attempts = 2` (повідомлення помилки, `assertLogged` для `error`).

**46.** Модуль `NotificationsModule` імпортує динамічний `SmtpModule.forRoot({ host })`, що надає `MAIL_TRANSPORT` з методом `send(to)`, який повертає `` `sent via ${host} to ${to}` ``. Перебудуйте код так, щоб у тесті `SmtpModule` можна було замінити на `FakeMailModule` (надає `MAIL_TRANSPORT`, що повертає `` `fake to ${to}` ``), і покажіть результат `Notifications.notify("ann")` у звичайному модулі й у тестовому з підміною.

**47.** Напишіть інтеграційний тест для `UsersService.register(email)` на SQLite в пам'яті. Сервіс зберігає користувача (колонка `email` унікальна) і перетворює порушення унікальності (`driverError.code === "SQLITE_CONSTRAINT_UNIQUE"`) на `ConflictException("email taken")`. Між двома «тестами» очищайте базу через `DataSource.synchronize(true)`. Тест 1: реєстрація `a@x.io` двічі — результат першої (`id`, `email`) і повідомлення помилки другої. Тест 2: після очищення реєстрація `a@x.io` знову успішна — виведіть `id`.

**48.** Напишіть e2e-тест для request-scoped `AuditTrail` (масив `events`), який `OrdersController.create()` (`POST /orders`) наповнює подіями `"validated"` і `"saved"`. Використайте фіксований `contextId` через підміну `ContextIdFactory.getByRequest`, після запиту дістаньте екземпляр через `resolve` і виведіть статус відповіді та `events`. Відновіть оригінальну функцію в `finally`.

**49.** Маршрут `GET /admin/stats` захищено `JwtRolesGuard`: він читає `Authorization: Bearer <token>`, перевіряє токен через `JwtService` (секрет `test-secret`) і пропускає лише користувачів із роллю `admin` у полі `roles`. Без токена чи з недійсним токеном — 401, без ролі — 403. Напишіть e2e-тест **без підміни guard'а**: підпишіть токени тим самим `JwtService` і виведіть статуси для запиту без токена, зі зіпсованим токеном, з токеном користувача (`roles: ["user"]`) і з токеном адміністратора.

**50.** Напишіть допоміжну функцію `createTestApp(overrides)` для e2e-тестів: вона приймає масив пар `[token, value]`, збирає `GreetingModule` з `overrideProvider(token).useValue(value)` для кожної пари, застосовує `configureApp` (префікс `api`) і повертає ініціалізований застосунок. `GreetingController` на `GET /greeting` повертає `{ text: "Good morning" }` до 12:00 за годинником `Clock` (метод `hour()`) і `"Good evening"` після. Перевірте функцію з годинником на 9 і на 20 годину і з застосунком без підмін (лише статус).

### Відповіді

1. Результат:

   ```text
   ▶ 2
   ▶ 0
   ```
   Усередині одного тестового модуля singleton один на всіх: `A` і `B` отримали той самий `Counter`, тож значення — 2. Кожен `compile()` будує новий контейнер з новими екземплярами — у другому модулі лічильник починається з нуля. Тому модуль у `beforeEach` дає кожному тесту чистий стан.

2. `💥 UnknownDependenciesException: Nest can't resolve dependencies of the Users (?). Please make sure that the argument Db at index [0] is available in the UsersModule module.`. `DbModule` не експортує `Db`, тож `UsersModule` його не бачить — та сама помилка, що й у застосунку. Тестовий модуль не послаблює правил інкапсуляції модулів: він перевіряє й те, що граф зібрано правильно. Це одна з переваг тестів через `createTestingModule` перед ізольованими.

3. Результат:

   ```text
   ▶ hidden
   ▶ UnknownElementException
   ▶ hidden
   ```
   Без `strict` `get()` шукає провайдер по всьому графу, навіть неекспортований із вкладеного модуля — у тестах це дозволяє дістати будь-який екземпляр. `strict: true` обмежує пошук поточним модулем (тут — коренем тесту), тому `UnknownElementException`. `select(VaultModule)` переходить у потрібний модуль, і строгий пошук знаходить провайдер там.

4. Результат:

   ```text
   ▶ 0
   ▶ 2
   ```
   `compile()` лише створює екземпляри. `onModuleInit` викликається в `init()` — тестового модуля чи застосунку (`app.init()`). Тест, що не викликає `init()`, перевіряє об'єкт без підготовки з хука.

5. `▶ true false false`. Transient-провайдер нарізно створюється для кожного споживача, а `resolve()` з тим самим `contextId` повертає вже створений для цього контексту екземпляр — `a === b`. `resolve()` без `contextId` створює нове піддерево, тож `c` інший. `Service` отримав власний екземпляр під час збирання графа — теж не `a`.

6. Результат:

   ```text
   ▶ none
   ▶ express
   ```
   Після `compile()` HTTP-адаптера ще немає, `httpAdapter` — `undefined`. `createNestApplication()` створює адаптер (за замовчуванням Express) і записує його в `HttpAdapterHost`. Тому код, що читає адаптер, звертається до нього ліниво (у методі, не в конструкторі), а тест, якому він потрібен, створює застосунок.

7. `▶ false Hello, Ann`. `TestingModule` не має `create()`, але `ModuleRef` можна дістати з контейнера. `create()` створює **новий** екземпляр класу з упровадженими залежностями, не реєструючи його в контейнері, тому він не дорівнює singleton з `get()`. Це зручно для класів, яких немає в `providers`, або коли тесту потрібен окремий екземпляр зі свіжим станом.

8. Тестовий модуль збирає граф тим самим інжектором, що й застосунок: він ловить забутий провайдер, неекспортований сервіс, неправильний токен `@Inject`, циклічну залежність без `forwardRef`, помилку в фабриці провайдера. `new Service(fake)` усього цього не бачить — він обходить DI. Ізольовані тести потрібні, бо вони найшвидші, не залежать від фреймворку, змушують явно бачити залежності класу і точно вказують на зламану логіку. Типовий баланс: логіка — ізольовано, зборка модулів і маршрути — через тестовий модуль і e2e.

9. `▶ REAL V2 SMS to +380000000000`. Сервіс залежить від `SmsSenderV2`, а тест підміняє `SmsSender`, якого в графі немає. `overrideProvider` для відсутнього токена нічого не робить і не попереджає — тест «пройде», надіславши справжнє SMS. Тому тести перевіряють, що викликано саме підробку, а не лише результат.

10. Результат:

   ```text
   ▶ false
   ▶ true false
   ▶ false
   ```
   `get(Inventory)` повертає той самий singleton, що впроваджено в `Orders`, тож заміна методу на ньому відразу видна сервісу. Так працює `vi.spyOn(inventory, "stock")`. Після відновлення оригінального методу поведінка повертається — те саме роблять `mockRestore()`/`vi.restoreAllMocks()`.

11. `▶ http://fake http://fake`. `useMocker` отримує будь-який токен, якого бракує, — клас, рядок чи символ. Для `API_URL` фабрика повернула рядок, і він став значенням провайдера; його можна дістати й через `get(API_URL)`. Повернення `undefined` для інших токенів тут нічого не ламає, бо інших відсутніх залежностей немає.

12. `💥 UnknownDependenciesException: Nest can't resolve dependencies of the Forecast (Geo, ?). Please make sure that the argument Weather at index [1] is available in the RootTestModule module.`. Для `Weather` фабрика повернула `undefined` — це означає «підробки немає», і Nest повідомляє про невирішену залежність. Зверніть увагу на `(Geo, ?)`: перший аргумент знайдено (підробка), другого — ні. Фабрика для `useMocker` має повертати значення для кожного токена, наприклад загальний `Proxy`.

13. `▶ 100 EUR`. Фабрика підміни розв'язує `inject` у модулі оригінального провайдера — `MoneyModule`. Глобальний `TestSettingsModule` видно звідусіль, тож `TestSettings` знайдено, і `Currency` замінено фабричною підробкою. Без `@Global()` збірка впала б з помилкою про `MoneyModule`.

14. `▶ 100 true false`. `useClass` створює екземпляр іншого класу під тим самим токеном `Tax`. Сервіс отримує `ZeroTax`, `get(Tax)` теж повертає його — це вже не екземпляр `Tax`. Клас-підробці не потрібен `@Injectable()`, якщо в нього немає залежностей конструктора.

15. `▶ { test: 'hi' }`. Interceptor, підключений класом на контролері, підміняється `overrideInterceptor` так само, як guard: Nest шукає екземпляр за класом у контейнері, а там лежить підробка. Відповідь обгорнуто ключем `test`, а не `data`.

16. `▶ 403`. Підмінити `APP_GUARD` як токен не вдається: такі провайдери Nest реєструє під унікальними внутрішніми ключами (їх може бути кілька), тож токена `APP_GUARD` у графі немає, і `overrideProvider` мовчки нічого не робить. Справжній guard лишається — 403. Робочий спосіб — `useExisting` на окремо зареєстрований клас і `overrideProvider(ApiKeyGuard)`.

17. `▶ noreply@shop.com`. Імпортовано **динамічний** модуль — об'єкт, який повернув `forRoot()`. `overrideModule(MailModule)` шукає клас `MailModule` як статичний імпорт, а його в графі немає — підміна не спрацювала, лишилася справжня адреса. Для динамічного модуля потрібно передати той самий об'єкт, тобто зберегти результат `forRoot()` у константу.

18. `▶ [ CAT ]`. Pipe, переданий класом у декоратор параметра, теж створюється контейнером і підміняється `overridePipe`. Підробка не обрізає пробіли, а переводить у верхній регістр — `[ CAT ]` з пробілами всередині дужок.

19. `▶ 404 200`. У продакшені `main.ts` викликає `app.setGlobalPrefix("api")`, а тест — ні. Тож маршрут живе за `/cats`, а `/api/cats` — 404. Тест, написаний «як для продакшену», падає, а тест, підігнаний під `/cats`, перевіряє не ту адресу. Рішення — спільна `configureApp(app)`.

20. `▶ 404 200`. Маршрути реєструються в `app.init()` з тим префіксом, що діяв на той момент. Префікс, заданий пізніше, вже зареєстрованих маршрутів не змінює — так само, як і `useGlobalPipes` після `init()`. Налаштування застосунку завжди йдуть до `init()`.

21. Результат:

   ```text
   ▶ { id: 1, title: 'Dune' }
   ▶ expected 200 "OK", got 404 "Not Found"
   ```
   `.expect(status)` і `.expect(header, regex)` у Supertest — перевірки, що кидають помилку, якщо не збігаються. Помилка містить очікуване й отримане значення. У тесті ця помилка відхиляє проміс, і раннер позначає тест як провалений; тут її перехоплено, щоб показати повідомлення.

22. Результат:

   ```text
   ▶ pong
   ▶ connection closed
   ▶ false
   ```
   `app.close()` викликає `onModuleDestroy` (і `beforeApplicationShutdown`, `onApplicationShutdown`) — так закриваються підключення до бази, черг, таймери. Без `close()` у `afterEach`/`afterAll` ресурси лишаються відкритими, і процес тестів не завершується або тести впливають один на одного.

23. Результат:

   ```text
   ▶ 400 [ 'password must be longer than or equal to 8 characters' ]
   ▶ 400 [ 'property admin should not exist' ]
   ▶ 201 { ok: true }
   ```
   `ValidationPipe` підключено до `init()`, тож він діє: короткий пароль — 400 з повідомленням `class-validator`, зайве поле з `forbidNonWhitelisted` — 400, коректне тіло — 201 (код `@Post` за замовчуванням). E2E-тест на валідацію має сенс лише тоді, коли налаштування pipe збігаються з продакшеном.

24. Результат:

   ```text
   ▶ 200 { result: 42 }
   ▶ 404 { message: 'Cannot GET /nope', error: 'Not Found', statusCode: 404 }
   ```
   `app.inject()` Node-адаптера передає запит у застосунок без мережі й повертає статус, заголовки й тіло (`payload`, `json()`). Відповідь на невідомий маршрут — стандартне JSON-тіло 404 від Nest. Так тестують застосунки на Node-адаптері без Supertest.

25. Результат:

   ```text
   ▶ 200 application/json; charset=utf-8 { iso: '2026-01-01T00:00:00.000Z' }
   ▶ true
   ```
   `listen(0)` просить у ОС вільний порт, `getUrl()` повертає фактичну адресу. Далі — звичайний `fetch`, як у справжнього клієнта. Порт 0 дозволяє паралельним тестам не конфліктувати за порт. `listen()` сам викликає `init()`, окремий виклик не потрібен.

26. `main.ts` у тестах не виконується, тож усе, що налаштовано там, у тестовому застосунку відсутнє: глобальний префікс, версіонування, `ValidationPipe`, глобальні фільтри й interceptor'и з `useGlobal*`, CORS, кукі, `rawBody`, обмеження тіла. Тест тоді перевіряє інший застосунок: валідація «не працює», адреси інші, формат помилок інший. Функція `configureApp(app)` збирає все, що застосовується до екземпляра застосунку, і викликається і в `main.ts`, і в тестах до `app.init()`. Опції, що передаються лише в `NestFactory.create` (як `rawBody`, `cors`, `bufferLogs`), дублюють у `createNestApplication(adapter, options)` або переносять у методи застосунку (`enableCors`). Що стосується лише запуску (`listen`, порт, обробка сигналів) — лишається в `main.ts`.

27. Результат:

   ```text
   ▶ [ { row: 'broken' }, { row: 'oops' } ]
   ▶ imported 2 rows
   ▶ 3
   ```
   `filter()` повертає всі записи за матчером, `find()` — перший. `params` — об'єкт, переданий останнім аргументом. Без `clear()` у `entries` були б ще й системні записи `InstanceLoader` з `compile()`; після нього — лише два попередження й підсумок.

28. Результат:

   ```text
   ▶ failed
   ▶ charge failed Error: amount must be positive
   ▶ Expected no log entry matching { level: 'error', context: /Bill/ }, but 1 matched.
   ```
   Рядок стеку, переданий другим аргументом `error()`, потрапляє в поле `stack` запису, а не в `message`. `context` у матчері може бути `RegExp`. `assertNotLogged` кидає помилку з кількістю збігів — так тест фіксує «помилок не має бути».

29. Результат:

   ```text
   ▶ 1 1
   ▶ 1 2
   ▶ [ 'pen', 'pen' ]
   ```
   Звичайно кожен запит отримує новий `Cart` — обидві відповіді «1». З підміненим `getByRequest` усі запити використовують один `contextId`, отже, одне піддерево й один `Cart`: «1», потім «2». `resolve(Cart, contextId)` повертає цей самий екземпляр, і тест може перевірити його стан.

30. `▶ [ 'Lamp' ]`. `forFeature` реєструє провайдер репозиторію, що залежить від `DataSource` з `forRoot`. Підміна `getRepositoryToken(Product)` замінює цей провайдер цілком, разом із його залежностями, тож `forRoot` і підключення до бази не потрібні. Модуль імпортується як є, а репозиторій — підробка.

31. `💥 UnknownDependenciesException: Nest can't resolve dependencies of the Notes (?). Please make sure that the argument "NoteRepository" at index [0] is available in the RootTestModule module.`. `@InjectRepository(Note)` впроваджує за токеном `getRepositoryToken(Note)` — рядком `NoteRepository`, а не за класом сутності. Провайдер під токеном `Note` нікому не потрібен, тож залежність не знайдено. У повідомленні видно саме цей токен — підказка, під яким ключем реєструвати підробку.

32. `▶ [ [ 2, 'ship', false ] ]`. Інтеграційний тест зі справжньою базою в пам'яті перевіряє те, чого підробка репозиторію не бачить: значення за замовчуванням зі схеми (`done: false`), умову `where`, сортування, реальний `UPDATE`. Перша задача закрита, тож відкритою лишилась лише друга.

33. SQLite інакше поводиться з типами (немає `jsonb`, масивів, справжніх `timestamptz`, слабка типізація колонок), з транзакціями й блокуваннями (одне з'єднання в `better-sqlite3`, немає `SELECT ... FOR UPDATE`), з регістром у `LIKE`, з обмеженнями й `ON CONFLICT`. Тест може пройти на SQLite і впасти в продакшені — або навпаки. Тому SQLite годиться для швидкої перевірки простих запитів, а інтеграційні тести ганяють на тій самій СУБД: контейнер у CI (`services` у GitHub Actions, Docker Compose) або Testcontainers з тесту. Схему створюють міграціями (заодно вони перевіряються). Ізоляцію забезпечують очищенням таблиць (`TRUNCATE ... CASCADE`) у `beforeEach`, транзакцією з відкатом на тест або окремою базою на воркер Vitest; інакше паралельні файли конфліктують.

34. `▶ false true`. Час — зовнішня залежність, як база чи мережа. Провайдер-годинник дозволяє тестові встановити «зараз» точно і перевірити межові випадки без очікування і без нестабільності. Альтернатива — `vi.useFakeTimers()` із `vi.setSystemTime()`, але провайдер явний і працює з будь-яким раннером.

35. Nest реєструє такий провайдер під внутрішнім унікальним ключем, похідним від `APP_GUARD` (глобальних guard'ів може бути кілька), і створює екземпляр `JwtAuthGuard` для цього ключа. Провайдера з токеном `JwtAuthGuard` у графі немає, тож ні `overrideGuard`, ні `overrideProvider(JwtAuthGuard)`, ні `overrideProvider(APP_GUARD)` його не знаходять, а відсутній токен підміна мовчки ігнорує. Робить замінним `providers: [{ provide: APP_GUARD, useExisting: JwtAuthGuard }, JwtAuthGuard]`: тепер `JwtAuthGuard` — звичайний провайдер, а `APP_GUARD` лише посилається на нього, і `overrideProvider(JwtAuthGuard).useClass(MockGuard)` замінює його для всіх запитів. Те саме — для `APP_INTERCEPTOR`, `APP_PIPE`, `APP_FILTER`.

36. Підробляють межі системи: зовнішні HTTP-API (платежі, пошта, SMS), брокери повідомлень, файлові сховища, годинник, генератори випадкових чисел та id — те, що повільне, нестабільне, має побічні ефекти або непередбачуване. Базу підробляють у unit-тестах сервісу, але перевіряють справжньою в інтеграційних. Не підробляють власні чисті класи (калькулятор ціни, мапери, валідатори) — їх беруть справжніми: підробка власного сервісу перевіряє лише те, що тест правильно її налаштував, і ламається при рефакторингу. Ще одне правило: не підробляти те, чим не володієш, напряму (клієнт стороннього SDK), — краще обгорнути його власним адаптером і підробляти адаптер.

37. `beforeEach` створює новий модуль/застосунок для кожного тесту: стан (singleton'и, сховища в пам'яті, шпигуни) не переходить між тестами, тести не залежать від порядку, але кожен платить за збірку графа (для великого `AppModule` — десятки–сотні мілісекунд, з базою — більше). `beforeAll` збирає один раз на файл — швидше, але спільний стан доводиться чистити вручну (очищення таблиць, `logger.clear()`, `vi.restoreAllMocks()`), інакше тест залежить від попередніх. Практика: unit-тести з легким модулем — `beforeEach`; e2e з повним застосунком і базою — `beforeAll` для застосунку + очищення даних у `beforeEach`; і завжди `close()` у відповідному `after*`.

38. Vitest (через Vite/oxc) лише вирізає типи й виконує JS, тож тест із помилкою типів запускається: підробка з методом, перейменованим у сервісі, неправильна сигнатура `useFactory`, опечатка у властивості DTO. Тест може навіть пройти, бо приведення `as unknown as Service` ховає невідповідність. Закривають це окремим кроком `tsc --noEmit` (з `types: ["vitest/globals"]`) у CI і лінтером, а підробки типізують через `Partial<Service>`/`Pick<Service, "method">` або `vi.mocked()`, щоб зміни інтерфейсу ламали компіляцію тестів. Додатково: метадані декораторів Vite генерує сам, тож упровадження за типом працює, але імпорт лише типу (`import type`) у параметрі конструктора дасть `undefined`-токен — та сама пастка, що й у звичайній збірці.

39. E2E-тестом без підміни: запит без облікових даних — очікувати 401, з обліковими даними користувача без прав — 403, з правильними — 200. Облікові дані створює сам тест: підписати JWT тим самим `JwtService` з тестовою конфігурацією (секрет із тестового `.env`) або залогінитися через справжній маршрут логіну з користувачем, створеним у тестовій базі. Підміняють лише зовнішнє (наприклад, JWKS провайдера ідентичності — тестовим ключем). Тест «guard стоїть» особливо важливий для глобального guard'а з `@Public()`: перевіряють і захищений маршрут, і публічний. Підміна guard'а в інших тестах — для зручності тестування логіки маршруту, але хоч один тест має перевіряти справжній захист.

40. Тест, що то проходить, то падає без змін у коді. Типові причини: спільний стан між тестами (singleton у `beforeAll`, незачищена таблиця, глобальний `ContextIdFactory.getByRequest` чи шпигун без відновлення); паралельні файли Vitest пишуть в одну базу; залежність від реального часу (`new Date()`, таймзона, межа доби) і випадковості; незакриті ресурси попереднього тесту (застосунок без `close()`, таймер, черга), які реагують уже в наступному; гонки з асинхронною роботою, яку тест не дочекався (подія, фоновий job, `setTimeout`); порядок елементів без `ORDER BY`; фіксований порт замість `listen(0)`. Лікування — ізоляція стану, керований годинник, очікування завершення асинхронних дій, `close()` і сортування.

41. Один з розв'язків:

   ```ts
   import { BadRequestException, ConflictException, Injectable } from "@nestjs/common";
   import { Test } from "@nestjs/testing";
   
   @Injectable()
   class AccountsRepository {
     async balance(id: string): Promise<number> {
       throw new Error("real db");
     }
     async debit(id: string, amount: number): Promise<void> {}
     async credit(id: string, amount: number): Promise<void> {}
   }
   
   @Injectable()
   class TransferService {
     constructor(private readonly accounts: AccountsRepository) {}
   
     async transfer(from: string, to: string, amount: number) {
       if (amount <= 0) throw new BadRequestException("amount must be positive");
       if ((await this.accounts.balance(from)) < amount) throw new ConflictException("insufficient funds");
       await this.accounts.debit(from, amount);
       await this.accounts.credit(to, amount);
     }
   }
   
   const journal: string[] = [];
   const fakeAccounts = {
     balance: async (id: string) => (journal.push(`balance ${id}`), 100),
     debit: async (id: string, amount: number) => void journal.push(`debit ${id} ${amount}`),
     credit: async (id: string, amount: number) => void journal.push(`credit ${id} ${amount}`),
   };
   
   const moduleRef = await Test.createTestingModule({
     providers: [TransferService, { provide: AccountsRepository, useValue: fakeAccounts }],
   }).compile();
   const service = moduleRef.get(TransferService);
   
   for (const amount of [0, 500, 50]) {
     journal.length = 0;
     try {
       await service.transfer("a", "b", amount);
       console.log(amount, journal);
     } catch (e) {
       console.log(amount, (e as Error).constructor.name, journal);
     }
   }
   ```

42. Один з розв'язків:

   ```ts
   import { Body, Controller, Get, INestApplication, Injectable, Module, Post, ValidationPipe } from "@nestjs/common";
   import { Test } from "@nestjs/testing";
   import { IsNotEmpty, IsString } from "class-validator";
   import request from "supertest";
   
   class CreateNoteDto {
     @IsString()
     @IsNotEmpty()
     text: string;
   }
   
   @Injectable()
   class NotesStore {
     readonly notes: { id: number; text: string }[] = [];
   
     add(text: string) {
       const note = { id: this.notes.length + 1, text };
       this.notes.push(note);
       return note;
     }
   }
   
   @Controller("notes")
   class NotesController {
     constructor(private readonly store: NotesStore) {}
   
     @Post()
     create(@Body() dto: CreateNoteDto) {
       return this.store.add(dto.text);
     }
   
     @Get()
     list() {
       return this.store.notes;
     }
   }
   
   @Module({ controllers: [NotesController], providers: [NotesStore] })
   class NotesModule {}
   
   function configureApp(app: INestApplication) {
     app.setGlobalPrefix("api");
     app.useGlobalPipes(new ValidationPipe({ whitelist: true }));
     return app;
   }
   
   const moduleRef = await Test.createTestingModule({ imports: [NotesModule] }).compile();
   const app = configureApp(moduleRef.createNestApplication());
   await app.init();
   const server = app.getHttpServer();
   
   const created = await request(server).post("/api/notes").send({ text: "buy milk", extra: 1 });
   console.log(created.status, created.body);
   console.log((await request(server).post("/api/notes").send({ text: "" })).status);
   console.log((await request(server).get("/api/notes")).body);
   console.log((await request(server).get("/notes")).status);
   await app.close();
   ```

43. Один з розв'язків:

   ```ts
   import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module } from "@nestjs/common";
   import { APP_GUARD } from "@nestjs/core";
   import { Test } from "@nestjs/testing";
   import request from "supertest";
   
   @Injectable()
   class ApiKeyGuard implements CanActivate {
     canActivate(ctx: ExecutionContext) {
       return ctx.switchToHttp().getRequest().headers["x-api-key"] === "secret";
     }
   }
   
   @Controller("orders")
   class OrdersController {
     @Get()
     list() {
       return [];
     }
   }
   
   @Module({
     controllers: [OrdersController],
     providers: [ApiKeyGuard, { provide: APP_GUARD, useExisting: ApiKeyGuard }],
   })
   class OrdersModule {}
   
   const real = await Test.createTestingModule({ imports: [OrdersModule] }).compile();
   const realApp = real.createNestApplication();
   await realApp.init();
   const s1 = realApp.getHttpServer();
   console.log((await request(s1).get("/orders")).status, (await request(s1).get("/orders").set("x-api-key", "secret")).status);
   await realApp.close();
   
   const mocked = await Test.createTestingModule({ imports: [OrdersModule] })
     .overrideProvider(ApiKeyGuard)
     .useValue({ canActivate: () => true })
     .compile();
   const mockedApp = mocked.createNestApplication();
   await mockedApp.init();
   console.log((await request(mockedApp.getHttpServer()).get("/orders")).status);
   await mockedApp.close();
   ```

44. Один з розв'язків:

   ```ts
   import { Injectable } from "@nestjs/common";
   import { Test } from "@nestjs/testing";
   
   @Injectable()
   class Mailer {
     send(to: string, subject: string) {}
   }
   
   @Injectable()
   class Storage {
     put(key: string, body: string) {}
   }
   
   @Injectable()
   class ReportService {
     constructor(private readonly mailer: Mailer, private readonly storage: Storage) {}
   
     publish(id: number) {
       this.storage.put(`reports/${id}`, "...");
       this.mailer.send("team@x.io", `Report ${id}`);
     }
   }
   
   const calls: string[] = [];
   
   function recordingMock(token: unknown) {
     if (typeof token !== "function") return undefined;
     const cls = token as { name: string; prototype: object };
     const mock: Record<string, (...args: unknown[]) => void> = {};
     for (const key of Object.getOwnPropertyNames(cls.prototype)) {
       if (key === "constructor") continue;
       mock[key] = (...args: unknown[]) => void calls.push(`${cls.name}.${key}(${JSON.stringify(args).slice(1, -1)})`);
     }
     return mock;
   }
   
   const moduleRef = await Test.createTestingModule({ providers: [ReportService] }).useMocker(recordingMock).compile();
   moduleRef.get(ReportService).publish(7);
   console.log(calls);
   ```

45. Один з розв'язків:

   ```ts
   import { Injectable, Logger } from "@nestjs/common";
   import { CapturingLogger, Test } from "@nestjs/testing";
   
   @Injectable()
   class RetryingClient {
     private readonly logger = new Logger(RetryingClient.name);
   
     async fetchWithRetry<T>(fn: () => Promise<T>, attempts: number): Promise<T> {
       for (let attempt = 1; attempt <= attempts; attempt++) {
         try {
           return await fn();
         } catch {
           this.logger.warn(`attempt ${attempt} failed`, { attempt });
         }
       }
       this.logger.error("giving up");
       throw new Error(`failed after ${attempts} attempts`);
     }
   }
   
   const logger = new CapturingLogger();
   const moduleRef = await Test.createTestingModule({ providers: [RetryingClient] }).setLogger(logger).compile();
   const client = moduleRef.get(RetryingClient);
   
   logger.clear();
   let failures = 0;
   const flaky = async () => {
     if (failures++ < 2) throw new Error("boom");
     return "ok";
   };
   console.log(await client.fetchWithRetry(flaky, 3), logger.filter({ level: "warn" }).length);
   logger.assertNotLogged({ level: "error" });
   console.log(logger.filter({ level: "warn" }).map((e) => e.params));
   
   logger.clear();
   try {
     await client.fetchWithRetry(async () => {
       throw new Error("down");
     }, 2);
   } catch (e) {
     console.log((e as Error).message);
   }
   console.log(logger.assertLogged({ level: "error", context: "RetryingClient" }).message);
   ```

46. Один з розв'язків:

   ```ts
   import { DynamicModule, Inject, Injectable, Module } from "@nestjs/common";
   import { Test } from "@nestjs/testing";
   
   const MAIL_TRANSPORT = Symbol("MAIL_TRANSPORT");
   
   interface MailTransport {
     send(to: string): string;
   }
   
   @Module({})
   class SmtpModule {
     static forRoot(options: { host: string }): DynamicModule {
       return {
         module: SmtpModule,
         providers: [{ provide: MAIL_TRANSPORT, useValue: { send: (to: string) => `sent via ${options.host} to ${to}` } }],
         exports: [MAIL_TRANSPORT],
       };
     }
   }
   
   @Module({
     providers: [{ provide: MAIL_TRANSPORT, useValue: { send: (to: string) => `fake to ${to}` } }],
     exports: [MAIL_TRANSPORT],
   })
   class FakeMailModule {}
   
   export const smtp = SmtpModule.forRoot({ host: "smtp.example.com" });
   
   @Injectable()
   class Notifications {
     constructor(@Inject(MAIL_TRANSPORT) private readonly transport: MailTransport) {}
   
     notify(user: string) {
       return this.transport.send(user);
     }
   }
   
   @Module({ imports: [smtp], providers: [Notifications] })
   class NotificationsModule {}
   
   const realRef = await Test.createTestingModule({ imports: [NotificationsModule] }).compile();
   console.log(realRef.get(Notifications).notify("ann"));
   
   const testRef = await Test.createTestingModule({ imports: [NotificationsModule] }).overrideModule(smtp).useModule(FakeMailModule).compile();
   console.log(testRef.get(Notifications).notify("ann"));
   ```

47. Один з розв'язків:

   ```ts
   import { ConflictException, Injectable, Module } from "@nestjs/common";
   import { InjectRepository, TypeOrmModule } from "@nestjs/typeorm";
   import { Column, DataSource, Entity, PrimaryGeneratedColumn, QueryFailedError, Repository } from "typeorm";
   import { Test } from "@nestjs/testing";
   
   @Entity()
   class User {
     @PrimaryGeneratedColumn()
     id: number;
   
     @Column({ unique: true })
     email: string;
   }
   
   @Injectable()
   class UsersService {
     constructor(@InjectRepository(User) private readonly users: Repository<User>) {}
   
     async register(email: string) {
       try {
         const saved = await this.users.save(this.users.create({ email }));
         return { id: saved.id, email: saved.email };
       } catch (e) {
         if (e instanceof QueryFailedError && (e.driverError as { code?: string }).code === "SQLITE_CONSTRAINT_UNIQUE") {
           throw new ConflictException("email taken");
         }
         throw e;
       }
     }
   }
   
   @Module({ imports: [TypeOrmModule.forFeature([User])], providers: [UsersService] })
   class UsersModule {}
   
   const moduleRef = await Test.createTestingModule({
     imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [User], synchronize: true }), UsersModule],
   }).compile();
   const service = moduleRef.get(UsersService);
   const dataSource = moduleRef.get(DataSource);
   
   console.log(await service.register("a@x.io"));
   try {
     await service.register("a@x.io");
   } catch (e) {
     console.log((e as Error).constructor.name, (e as Error).message);
   }
   
   await dataSource.synchronize(true);
   console.log((await service.register("a@x.io")).id);
   await moduleRef.close();
   ```

48. Один з розв'язків:

   ```ts
   import { Controller, Injectable, Module, Post, Scope } from "@nestjs/common";
   import { ContextIdFactory } from "@nestjs/core";
   import { Test } from "@nestjs/testing";
   import request from "supertest";
   
   @Injectable({ scope: Scope.REQUEST })
   class AuditTrail {
     readonly events: string[] = [];
   }
   
   @Controller("orders")
   class OrdersController {
     constructor(private readonly audit: AuditTrail) {}
   
     @Post()
     create() {
       this.audit.events.push("validated");
       this.audit.events.push("saved");
       return { id: 1 };
     }
   }
   
   @Module({ controllers: [OrdersController], providers: [AuditTrail] })
   class OrdersModule {}
   
   const moduleRef = await Test.createTestingModule({ imports: [OrdersModule] }).compile();
   const app = moduleRef.createNestApplication();
   await app.init();
   
   const contextId = ContextIdFactory.create();
   const original = ContextIdFactory.getByRequest;
   ContextIdFactory.getByRequest = () => contextId;
   try {
     const res = await request(app.getHttpServer()).post("/orders");
     const audit = await moduleRef.resolve(AuditTrail, contextId);
     console.log(res.status, audit.events);
   } finally {
     ContextIdFactory.getByRequest = original;
     await app.close();
   }
   ```

49. Один з розв'язків:

   ```ts
   import { CanActivate, Controller, ExecutionContext, ForbiddenException, Get, Injectable, Module, UnauthorizedException, UseGuards } from "@nestjs/common";
   import { JwtModule, JwtService } from "@nestjs/jwt";
   import { Test } from "@nestjs/testing";
   import request from "supertest";
   
   @Injectable()
   class JwtRolesGuard implements CanActivate {
     constructor(private readonly jwt: JwtService) {}
   
     async canActivate(ctx: ExecutionContext): Promise<boolean> {
       const header: string | undefined = ctx.switchToHttp().getRequest().headers.authorization;
       const token = header?.startsWith("Bearer ") ? header.slice(7) : undefined;
       if (!token) throw new UnauthorizedException();
       let payload: { roles?: string[] };
       try {
         payload = await this.jwt.verifyAsync(token);
       } catch {
         throw new UnauthorizedException();
       }
       if (!payload.roles?.includes("admin")) throw new ForbiddenException();
       return true;
     }
   }
   
   @Controller("admin")
   @UseGuards(JwtRolesGuard)
   class AdminController {
     @Get("stats")
     stats() {
       return { users: 3 };
     }
   }
   
   @Module({ imports: [JwtModule.register({ secret: "test-secret" })], controllers: [AdminController], providers: [JwtRolesGuard] })
   class AdminModule {}
   
   const moduleRef = await Test.createTestingModule({ imports: [AdminModule] }).compile();
   const app = moduleRef.createNestApplication();
   await app.init();
   const jwt = moduleRef.get(JwtService);
   const server = app.getHttpServer();
   
   const userToken = await jwt.signAsync({ sub: "u1", roles: ["user"] });
   const adminToken = await jwt.signAsync({ sub: "a1", roles: ["admin"] });
   
   const statuses = [
     (await request(server).get("/admin/stats")).status,
     (await request(server).get("/admin/stats").set("Authorization", `Bearer ${adminToken}x`)).status,
     (await request(server).get("/admin/stats").set("Authorization", `Bearer ${userToken}`)).status,
     (await request(server).get("/admin/stats").set("Authorization", `Bearer ${adminToken}`)).status,
   ];
   console.log(statuses);
   await app.close();
   ```

50. Один з розв'язків:

   ```ts
   import { Controller, Get, INestApplication, Injectable, Module } from "@nestjs/common";
   import { Test } from "@nestjs/testing";
   import request from "supertest";
   
   @Injectable()
   class Clock {
     hour() {
       return new Date().getHours();
     }
   }
   
   @Controller("greeting")
   class GreetingController {
     constructor(private readonly clock: Clock) {}
   
     @Get()
     greet() {
       return { text: this.clock.hour() < 12 ? "Good morning" : "Good evening" };
     }
   }
   
   @Module({ controllers: [GreetingController], providers: [Clock] })
   class GreetingModule {}
   
   function configureApp(app: INestApplication) {
     app.setGlobalPrefix("api");
     return app;
   }
   
   async function createTestApp(overrides: [unknown, unknown][] = []) {
     let builder = Test.createTestingModule({ imports: [GreetingModule] });
     for (const [token, value] of overrides) {
       builder = builder.overrideProvider(token).useValue(value);
     }
     const moduleRef = await builder.compile();
     const app = configureApp(moduleRef.createNestApplication());
     await app.init();
     return app;
   }
   
   for (const hour of [9, 20]) {
     const app = await createTestApp([[Clock, { hour: () => hour }]]);
     console.log(hour, (await request(app.getHttpServer()).get("/api/greeting")).body);
     await app.close();
   }
   
   const plain = await createTestApp();
   console.log((await request(plain.getHttpServer()).get("/api/greeting")).status);
   await plain.close();
   ```
