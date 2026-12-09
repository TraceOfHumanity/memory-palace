# NestJS: серіалізація відповідей

Серіалізація — останній крок перед відправкою: значення, яке повернув обробник, перетворюється на JSON. Саме тут вирішується, чи потрапить до клієнта хеш пароля, внутрішня собівартість товару чи службове поле `_version`. Нотатка показує, що Nest робить із поверненим значенням за замовчуванням, як формувати відповідь вручну (DTO відповіді й функція-мапер), і два вбудовані interceptor'и: `ClassSerializerInterceptor` (декоратори `class-transformer` на класі) та `StandardSchemaSerializerInterceptor` (схема Zod чи Valibot як білий список полів, Nest 12). Окремо — де серіалізація **не** діє і чому найнадійніший підхід — явний контракт відповіді, а не список заборонених полів.

Пов'язані нотатки: [NestJS — зміст](NestJS%20—%20зміст.md), [interceptors.md](interceptors.md), [pipes-and-validation.md](pipes-and-validation.md), [request-lifecycle.md](request-lifecycle.md), [database-typeorm.md](database-typeorm.md), [authorization.md](authorization.md), [openapi.md](openapi.md), [http-features.md](http-features.md).

Під прикладами стоїть блок результатів: `▶` — вивід `console.log`, `GET /path` і `→ 200 …` — запит і відповідь, `✗ рядок N, TSxxxx` — помилка компіляції TypeScript.

---

## 1. Що Nest робить із поверненим значенням

Без жодних interceptor'ів Nest передає значення адаптеру: рядок іде як текст, об'єкт чи масив — через `JSON.stringify`. А `JSON.stringify` має власні правила, і саме вони визначають, що побачить клієнт:

| Значення | У JSON |
|---|---|
| власні перелічувані поля екземпляра | усі, включно з `password` |
| getter на прототипі класу | відсутній |
| `undefined`, функція | поле зникає |
| `Date` | рядок ISO (через `Date.prototype.toJSON`) |
| `Map`, `Set` | `{}` |
| `BigInt` | виняток → 500 |
| об'єкт із методом `toJSON()` | те, що поверне `toJSON()` |
| `null` | порожнє тіло зі статусом 200 |

```ts
import { Controller, Get, Module } from "@nestjs/common";

class User {
  id: number;
  email: string;
  passwordHash: string;

  constructor(id: number, email: string, passwordHash: string) {
    this.id = id;
    this.email = email;
    this.passwordHash = passwordHash;
  }

  get domain() {
    return this.email.split("@")[1];
  }
}

@Controller()
class AppController {
  @Get("user")
  user() {
    return new User(1, "ann@example.com", "$scrypt$ln=15$abc");
  }

  @Get("stats")
  stats() {
    return { at: new Date(0), tags: new Set(["a"]), byDay: new Map([["mon", 3]]), note: undefined, count: 2 };
  }

  @Get("big")
  big() {
    return { total: 10n };
  }

  @Get("nothing")
  nothing() {
    return null;
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```text
GET /user
→ 200 {"id":1,"email":"ann@example.com","passwordHash":"$scrypt$ln=15$abc"}
GET /stats
→ 200 {"at":"1970-01-01T00:00:00.000Z","tags":{},"byDay":{},"count":2}
GET /big
→ 500 {"statusCode":500,"message":"Internal server error"}
GET /nothing
→ 200
```

Хеш пароля пішов клієнту, обчислене `domain` — ні, `Set` і `Map` перетворилися на порожні об'єкти, а `BigInt` зламав відповідь. Тобто «просто повернути сутність» означає довірити контракт API випадковим правилам `JSON.stringify` і складу полів у базі: нова колонка в таблиці автоматично стає полем відповіді.

## 2. Вручну: DTO відповіді і мапер

Найпростіший надійний спосіб — описати форму відповіді окремим типом і явно скласти її з сутності. Це **білий список**: у відповідь потрапляє лише те, що перелічено.

```ts
import { Controller, Get, Module, NotFoundException, Param, ParseIntPipe } from "@nestjs/common";

interface UserEntity {
  id: number;
  email: string;
  passwordHash: string;
  firstName: string;
  lastName: string;
  createdAt: Date;
}

interface UserResponse {
  id: number;
  email: string;
  fullName: string;
  memberSince: string;
}

const toUserResponse = (user: UserEntity): UserResponse => ({
  id: user.id,
  email: user.email,
  fullName: `${user.firstName} ${user.lastName}`,
  memberSince: user.createdAt.toISOString().slice(0, 10),
});

const users: UserEntity[] = [
  { id: 1, email: "ann@example.com", passwordHash: "$scrypt$abc", firstName: "Ann", lastName: "Lee", createdAt: new Date("2025-03-01T10:00:00Z") },
];

@Controller("users")
class UsersController {
  @Get()
  list(): UserResponse[] {
    return users.map(toUserResponse);
  }

  @Get(":id")
  get(@Param("id", ParseIntPipe) id: number): UserResponse {
    const user = users.find((u) => u.id === id);
    if (!user) {
      throw new NotFoundException();
    }
    return toUserResponse(user);
  }
}

@Module({ controllers: [UsersController] })
class AppModule {}
```

```text
GET /users
→ 200 [{"id":1,"email":"ann@example.com","fullName":"Ann Lee","memberSince":"2025-03-01"}]
GET /users/1
→ 200 {"id":1,"email":"ann@example.com","fullName":"Ann Lee","memberSince":"2025-03-01"}
```

Переваги: компілятор перевіряє, що мапер заповнює всі поля `UserResponse`, а нове поле сутності до клієнта саме не потрапить. Тип повернення обробника (`: UserResponse`) не дасть випадково повернути сутність. Мапер — звичайна функція, її легко тестувати і перевикористати у вкладених відповідях (замовлення з покупцем). Ціна — трохи коду на кожен тип відповіді. Для більшості API це найкращий вибір, а interceptor'и нижче — способи писати той самий контракт декларативно.

Метод `toJSON()` на класі сутності теж працює, але діє на **кожен** `JSON.stringify` цього об'єкта — у логах, у кеші, у черзі повідомлень, — і дає лише одну форму на всі випадки. Тому його залишають для типів-значень (гроші, координати), а не для сутностей.

## 3. `ClassSerializerInterceptor`

Interceptor з `@nestjs/common`, що пропускає результат обробника через `classToPlain()` з пакета `class-transformer`. Правила серіалізації задають декоратори на класі:

| Декоратор | Дія |
|---|---|
| `@Exclude()` на полі | поле не потрапляє у відповідь |
| `@Expose()` на getter'і | обчислене значення стає полем |
| `@Expose({ name: "x" })` | поле під іншою назвою |
| `@Transform(fn, { toPlainOnly: true })` | значення перетворюється при серіалізації |
| `@Exclude()` на класі + `@Expose()` на полях | білий список: лише позначені поля |
| `@Expose({ groups: [...] })` | поле лише для певних груп |
| `@Type(() => Cls)` | клас вкладеного об'єкта (потрібен, коли вкладений об'єкт — простий) |

```ts
import { ClassSerializerInterceptor, Controller, Get, Module } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { Exclude, Expose, Transform } from "class-transformer";

class Role {
  id = 2;
  name = "editor";
  @Exclude()
  internalCode = "R-17";
}

class User {
  id!: number;
  firstName!: string;
  lastName!: string;
  @Exclude()
  passwordHash!: string;
  @Expose({ name: "created_at" })
  createdAt!: Date;
  @Transform(({ value }) => value.name, { toPlainOnly: true })
  role!: Role;

  constructor(partial: Partial<User>) {
    Object.assign(this, partial);
  }

  @Expose()
  get fullName() {
    return `${this.firstName} ${this.lastName}`;
  }
}

const ann = () => new User({ id: 1, firstName: "Ann", lastName: "Lee", passwordHash: "$scrypt$abc", createdAt: new Date("2025-03-01T10:00:00Z"), role: new Role() });

@Controller("users")
class UsersController {
  @Get("me")
  me() {
    return ann();
  }

  @Get()
  list() {
    return [ann()];
  }

  @Get("wrapped")
  wrapped() {
    return { user: ann(), total: 1 };
  }
}

@Module({ controllers: [UsersController], providers: [{ provide: APP_INTERCEPTOR, useClass: ClassSerializerInterceptor }] })
class AppModule {}
```

```text
GET /users/me
→ 200 {"id":1,"firstName":"Ann","lastName":"Lee","created_at":"2025-03-01T10:00:00.000Z","role":"editor","fullName":"Ann Lee"}
GET /users
→ 200 [{"id":1,"firstName":"Ann","lastName":"Lee","created_at":"2025-03-01T10:00:00.000Z","role":"editor","fullName":"Ann Lee"}]
GET /users/wrapped
→ 200 {"user":{"id":1,"firstName":"Ann","lastName":"Lee","created_at":"2025-03-01T10:00:00.000Z","role":"editor","fullName":"Ann Lee"},"total":1}
```

Як він працює (вихідний код Nest 12):

1. Значення, що не є об'єктом (рядок, число, `null`), `StreamableFile` — без змін.
2. Масив — кожен елемент окремо.
3. Об'єкт — `classToPlain(value, options)`. Ця функція рекурсивно обходить значення і для кожного вкладеного **екземпляра класу** застосовує декоратори його класу. Тому `{ user: ann(), total: 1 }` теж серіалізується правильно: зовнішній об'єкт простий, але `user` — екземпляр `User`.
4. Якщо в `@SerializeOptions()` задано `type`, а значення не є екземпляром цього класу, спершу `plainToInstance(type, value)`, потім `classToPlain` (розділ 5).

Декоратори працюють лише для **екземплярів**. Простий об'єкт `{ passwordHash: "..." }`, навіть описаний інтерфейсом `User`, не знає про `@Exclude()` класу. Сутності TypeORM — екземпляри своїх класів ([database-typeorm.md](database-typeorm.md)), тож для них це працює; а от `queryBuilder.getRawMany()`, `JSON.parse` чи об'єкт із кешу — прості об'єкти, і їхні поля підуть як є.

Підключення: глобально через `APP_INTERCEPTOR` (Nest інжектує `Reflector`) або `app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)))`; на контролері чи методі — `@UseInterceptors(ClassSerializerInterceptor)`. Другий аргумент конструктора — опції за замовчуванням для всіх маршрутів (наприклад, `{ excludeExtraneousValues: true }`).

## 4. Групи і білий список

`@Exclude()` на окремих полях — **чорний** список: нове поле, якого не позначили, піде клієнту. `@Exclude()` на класі з `@Expose()` на дозволених полях перевертає логіку — у відповідь потрапляє лише позначене. Групи (`@Expose({ groups: ["staff"] })`) показують поле лише тоді, коли серед опцій серіалізації є ця група.

Групи зазвичай залежать від користувача, а `@SerializeOptions()` — статичний. Тож потрібен власний interceptor: `ClassSerializerInterceptor` має захищений метод `getContextOptions(context)`, і в нащадку його можна доповнити групами з запиту.

```ts
import { ClassSerializerInterceptor, Controller, ExecutionContext, Get, Injectable, Module } from "@nestjs/common";
import { APP_INTERCEPTOR, Reflector } from "@nestjs/core";
import { Exclude, Expose, Transform } from "class-transformer";

@Exclude()
class Product {
  @Expose()
  id!: number;
  @Expose()
  name!: string;
  @Expose()
  @Transform(({ value }) => (value / 100).toFixed(2), { toPlainOnly: true })
  priceCents!: number;
  @Expose({ groups: ["staff"] })
  costCents!: number;
  supplierNotes!: string;

  constructor(partial: Partial<Product>) {
    Object.assign(this, partial);
  }
}

@Injectable()
class RoleSerializerInterceptor extends ClassSerializerInterceptor {
  constructor(reflector: Reflector) {
    super(reflector);
  }

  protected getContextOptions(context: ExecutionContext) {
    const role = context.switchToHttp().getRequest().headers["x-role"];
    return { ...super.getContextOptions(context), groups: role === "staff" ? ["staff"] : [] };
  }
}

@Controller("products")
class ProductsController {
  @Get()
  list() {
    return [new Product({ id: 1, name: "Dog bed", priceCents: 4990, costCents: 2100, supplierNotes: "call before 10" })];
  }
}

@Module({ controllers: [ProductsController], providers: [{ provide: APP_INTERCEPTOR, useClass: RoleSerializerInterceptor }] })
class AppModule {}
```

```text
GET /products
→ 200 [{"id":1,"name":"Dog bed","priceCents":"49.90"}]
GET /products
X-Role: staff
→ 200 [{"id":1,"name":"Dog bed","priceCents":"49.90","costCents":2100}]
```

`supplierNotes` без `@Expose()` не з'являється ні для кого — так забуте поле не витече. Ціна білого списку — `@Expose()` на кожному полі. Сам вибір груп — рішення про права, тож у справжньому застосунку його обчислюють через політику ([authorization.md](authorization.md)), а не з заголовка.

## 5. `@SerializeOptions()`: опції і `type`

`@SerializeOptions(options)` на методі чи класі передає опції в `classToPlain`: `groups`, `excludePrefixes`, `strategy`, `excludeExtraneousValues`, а також `type`. Порядок:

- опції методу **заміняють** опції класу повністю (`getAllAndOverride`), а не зливаються з ними;
- опції з конструктора interceptor'а — база, поверх якої кладуть опції методу чи класу.

`type` дозволяє повертати прості об'єкти: interceptor спершу перетворить їх на екземпляр класу (`plainToInstance`), і декоратори спрацюють. Для вкладених простих об'єктів потрібен `@Type(() => Cls)` на полі, інакше вкладений об'єкт лишиться простим і його `@Exclude()` не діятиме.

```ts
import { ClassSerializerInterceptor, Controller, Get, Module, SerializeOptions } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { Exclude, Type } from "class-transformer";

class Address {
  city!: string;
  @Exclude()
  geo!: string;
}

class Customer {
  id!: number;
  @Exclude()
  passwordHash!: string;
  @Type(() => Address)
  address!: Address;
}

class ApiClient {
  id = 7;
  @Exclude()
  apiKey = "sk_live_42";
}

const row = { id: 1, passwordHash: "$scrypt$abc", address: { city: "Kyiv", geo: "50.45,30.52" } };

@Controller("customers")
@SerializeOptions({ excludePrefixes: ["_"] })
class CustomersController {
  @Get("plain")
  @SerializeOptions({ type: Customer })
  plain() {
    return row;
  }

  @Get("other")
  @SerializeOptions({ type: Customer })
  other() {
    return new ApiClient();
  }

  @Get("prefixed")
  prefixed() {
    return { id: 1, _version: 3 };
  }

  @Get("override")
  @SerializeOptions({ groups: ["staff"] })
  override() {
    return { id: 1, _version: 3 };
  }
}

@Module({ controllers: [CustomersController], providers: [{ provide: APP_INTERCEPTOR, useClass: ClassSerializerInterceptor }] })
class AppModule {}
```

```text
GET /customers/plain
→ 200 {"id":1,"address":{"city":"Kyiv"}}
GET /customers/other
→ 200 {"id":7,"apiKey":"sk_live_42"}
GET /customers/prefixed
→ 200 {"id":1}
GET /customers/override
→ 200 {"id":1,"_version":3}
```

Найнебезпечніший рядок — `/other`: значення не є `Customer`, тож interceptor копіює його як простий об'єкт у `Customer`, і `@Exclude()` **власного** класу `ApiClient` ігнорується, а `apiKey`, якого немає в `Customer`, копіюється як є. Форму відповіді визначає `type`, а не клас значення. Те саме стається, коли інший interceptor загортає відповідь у `{ data: ... }` раніше за серіалізацію: обгортка — простий об'єкт без поля `data` у класі `type`, тож усе всередині копіюється як є. Щоб `type` був справжнім білим списком, кожне поле класу позначають `@Expose()` і додають `excludeExtraneousValues: true`.

## 6. `StandardSchemaSerializerInterceptor`: схема як контракт

Nest 12 має другий interceptor, що формує відповідь **схемою** будь-якої бібліотеки зі стандартом [Standard Schema](https://standardschema.dev/) — Zod, Valibot, ArkType. Значення проходить через `schema["~standard"].validate()`, і клієнт отримує результат схеми. `z.object()` відкидає неоголошені поля, тож схема — білий список, а її трансформації замінюють `@Expose()` і `@Transform()`.

```ts
import { Controller, Get, Module, SerializeOptions, StandardSchemaSerializerInterceptor } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { z } from "zod";

const userResponse = z.object({
  id: z.number(),
  email: z.string(),
});

const userWithName = z
  .object({ id: z.number(), firstName: z.string(), lastName: z.string() })
  .transform((u) => ({ id: u.id, fullName: `${u.firstName} ${u.lastName}` }));

const rows = [
  { id: 1, email: "ann@example.com", firstName: "Ann", lastName: "Lee", passwordHash: "$scrypt$abc" },
  { id: 2, email: "bob@example.com", firstName: "Bob", lastName: "Ray", passwordHash: "$scrypt$def" },
];

@Controller("users")
@SerializeOptions({ schema: userResponse })
class UsersController {
  @Get()
  list() {
    return rows;
  }

  @Get("names")
  @SerializeOptions({ schema: userWithName })
  names() {
    return rows;
  }

  @Get("broken")
  broken() {
    return { id: "1", email: "ann@example.com" };
  }

  @Get("page")
  page() {
    return { items: rows, total: 2 };
  }

  @Get("health")
  health() {
    return "ok";
  }
}

@Module({ controllers: [UsersController], providers: [{ provide: APP_INTERCEPTOR, useClass: StandardSchemaSerializerInterceptor }] })
class AppModule {}
```

```text
GET /users
→ 200 [{"id":1,"email":"ann@example.com"},{"id":2,"email":"bob@example.com"}]
GET /users/names
→ 200 [{"id":1,"fullName":"Ann Lee"},{"id":2,"fullName":"Bob Ray"}]
GET /users/broken
→ 500 {"statusCode":500,"message":"Internal server error"}
GET /users/page
→ 500 {"statusCode":500,"message":"Internal server error"}
GET /users/health
→ 200 ok
[Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [ExceptionsHandler] Error: Serialization failed: Invalid input: expected number, received string
[Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [ExceptionsHandler] Error: Serialization failed: Invalid input: expected number, received undefined, Invalid input: expected string, received undefined
```

Що видно:

- масив серіалізується **поелементно**: схему задають для одного елемента, не `z.array(...)`;
- невідповідність схемі — помилка сервера: клієнт отримує 500, а в лог іде `Serialization failed:` з переліком проблем. Частково серіалізованої відповіді не буде;
- `/page` теж 500: схема користувача застосована до обгортки `{ items, total }`, у якої немає `id` і `email`. Для сторінок пишуть окрему схему `z.object({ items: z.array(userResponse), total: z.number() })`;
- рядки, числа, `null` і маршрути без схеми проходять без змін.

Схему ставлять на клас (для всіх методів) чи на метод (має перевагу), а за замовчуванням — у конструкторі: `new StandardSchemaSerializerInterceptor(reflector, { schema, validateOptions })`. Тип відповіді виводять зі схеми (`z.infer<typeof userResponse>`), тож контракт описано один раз — і для серіалізації, і для TypeScript, і, з пакетом OpenAPI, для документації ([openapi.md](openapi.md)).

| | Мапер | `ClassSerializerInterceptor` | `StandardSchemaSerializerInterceptor` |
|---|---|---|---|
| форма відповіді | функція | декоратори на класі | схема |
| білий список | так | лише з `@Exclude()` на класі або `excludeExtraneousValues` | так (`z.object` відкидає зайве) |
| простий об'єкт на вході | так | лише з `type` | так |
| перевірка типів значень | компілятор | ні | так, під час виконання (500) |
| поля за правами | параметр мапера | групи | різні схеми |
| залежність | жодної | `class-transformer` | Zod / Valibot / ArkType |

## 7. Де серіалізація не діє

Обидва interceptor'и — interceptor'и, тож вони бачать лише те, що обробник **повернув** ([request-lifecycle.md](request-lifecycle.md)):

- **Винятки.** Тіло `HttpException` формує фільтр винятків уже після interceptor'ів. `throw new ConflictException({ user })` віддасть `user` з усіма полями.
- **`@Res()`.** Обробник, що сам викликає `res.json(...)`, обходить interceptor'и.
- **`StreamableFile`** — без змін. Потоки (async-генератор, `ReadableStream`) на HTTP-маршрутах серіалізуються по об'єкту — кожен рядок NDJSON окремо ([http-features.md](http-features.md)).
- **Цикли.** Об'єкт, що посилається сам на себе (сутності з двосторонніми зв'язками), `class-transformer` обходить до переповнення стека — 500 з `RangeError: Maximum call stack size exceeded`.

```ts
import { ClassSerializerInterceptor, ConflictException, Controller, Get, Module, Res } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { Exclude } from "class-transformer";
import type { Response } from "express";

class User {
  id = 1;
  @Exclude()
  passwordHash = "$scrypt$abc";
}

class Category {
  name = "toys";
  parent?: Category;
  children: Category[] = [];
}

@Controller()
class AppController {
  @Get("conflict")
  conflict() {
    throw new ConflictException({ message: "Email taken", user: { ...new User() } });
  }

  @Get("raw")
  raw(@Res() res: Response) {
    res.json(new User());
  }

  @Get("tree")
  tree() {
    const root = new Category();
    const child = new Category();
    child.parent = root;
    root.children.push(child);
    return root;
  }
}

@Module({ controllers: [AppController], providers: [{ provide: APP_INTERCEPTOR, useClass: ClassSerializerInterceptor }] })
class AppModule {}
```

```text
GET /conflict
→ 409 {"message":"Email taken","user":{"id":1,"passwordHash":"$scrypt$abc"}}
GET /raw
→ 200 {"id":1,"passwordHash":"$scrypt$abc"}
GET /tree
→ 500 {"statusCode":500,"message":"Internal server error"}
[Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [ExceptionsHandler] RangeError: Maximum call stack size exceeded
```

## 8. Практики

- Відповідь — контракт API, а сутність — внутрішня модель бази. Між ними завжди має стояти щось явне: мапер, клас із білим списком або схема. Нова колонка в таблиці не повинна ставати полем API без рішення людини.
- Білий список замість чорного: `@Exclude()` на окремих полях захищає лише від відомих секретів.
- Одна форма — одна функція чи схема, перевикористана у вкладених відповідях; для списків — пагінована обгортка з власною схемою.
- Окремі DTO для входу і виходу: `CreateUserDto` має `password`, `UserResponse` — ні ([pipes-and-validation.md](pipes-and-validation.md)).
- Поля, що залежать від прав, вирішує політика, а серіалізація лише застосовує рішення (групи, різні схеми, параметр мапера).
- Тіла помилок не містять сутностей: у `HttpException` кладуть повідомлення і коди, а не записи з бази.
- Гроші — цілими (центи) або рядком, `BigInt` і `numeric` з бази — рядком: JSON-число в JavaScript точне лише до 2^53.
- Дати — ISO 8601 в UTC; часовий пояс для показу — справа клієнта.
- Зміна форми відповіді ламає клієнтів: поля додають, а прибирають чи перейменовують через нову версію API ([http-features.md](http-features.md)).

---

## Кілька способів зрозуміти

**1. Як митний контроль.** Усе, що залишає країну (сервер), проходить через митницю (серіалізацію). Чорний список — митник, що шукає заборонені речі зі списку: нову контрабанду він пропустить. Білий список — декларація, де записано лише дозволене: усе незадеклароване лишається вдома.

**2. Як вітрина і склад.** Сутність — склад з усім підряд: ціни закупівлі, нотатки постачальника, службові позначки. Відповідь — вітрина, на яку викладають обране. Мапер, клас з `@Expose()` чи схема — це план вітрини; без плану на вітрину вивалюють увесь склад.

**3. Як друга половина валідації.** Pipes перевіряють те, що **заходить** ([pipes-and-validation.md](pipes-and-validation.md)), серіалізація — те, що **виходить**. Вхідна невідповідність — провина клієнта (400), вихідна — помилка сервера (500). Схема Standard Schema робить цю симетрію буквальною: та сама бібліотека на вході й виході.

**4. Через `JSON.stringify`.** Кожен підхід — лише спосіб підготувати значення до одного виклику `JSON.stringify`. Мапер будує простий об'єкт сам, `ClassSerializerInterceptor` будує його з декораторів, схема — з опису. Що б не зробили до того, остаточне слово за правилами `JSON.stringify`: getter'ів і `Map` він не знає, на `BigInt` падає.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| повертати сутність без серіалізації | хеш пароля, службові поля і кожна нова колонка йдуть клієнту | мапер, клас із білим списком або схема |
| `@Exclude()` лише на відомих секретах | нове поле витікає | `@Exclude()` на класі + `@Expose()` на полях |
| `ClassSerializerInterceptor` для простого об'єкта | декоратори класу не діють | екземпляр класу або `@SerializeOptions({ type })` |
| `type` без `@Type()` на вкладеному полі | `@Exclude()` вкладеного класу не діє | `@Type(() => Cls)` |
| `type` для значення іншого класу або обгорнутого в `{ data }` | поля копіюються як є | `@Expose()` + `excludeExtraneousValues: true`; обгортка — зовні серіалізації |
| `@SerializeOptions()` на методі, очікуючи злиття з класом | опції класу зникають | повторити потрібні опції на методі |
| схема користувача на маршруті, що повертає `{ items, total }` | 500 | окрема схема сторінки |
| `z.array(schema)` у `@SerializeOptions` для масиву | масив проходить поелементно, елемент не масив — 500 | схема одного елемента |
| сутність у тілі винятку | серіалізація не діє, усі поля в 4xx | лише повідомлення і коди |
| `BigInt` у відповіді | 500 | рядок |
| двосторонні зв'язки сутностей у відповіді | переповнення стека, 500 | мапер, що бере потрібну глибину |
| `toJSON()` на сутності | змінюється і лог, і кеш, і черга | мапер для відповіді |

## Шпаргалка

```ts
const toUserResponse = (u: UserEntity): UserResponse => ({ id: u.id, email: u.email });

providers: [{ provide: APP_INTERCEPTOR, useClass: ClassSerializerInterceptor }]
app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector), { excludeExtraneousValues: true }));

@Exclude() class Product {
  @Expose() id: number;
  @Expose({ name: "created_at" }) createdAt: Date;
  @Expose({ groups: ["staff"] }) cost: number;
  @Expose() @Transform(({ value }) => value.name, { toPlainOnly: true }) role: Role;
  @Expose() @Type(() => Address) address: Address;
  @Expose() get fullName() { return `${this.first} ${this.last}`; }
}

@SerializeOptions({ type: Product, excludeExtraneousValues: true, groups: ["staff"], excludePrefixes: ["_"] })

class RoleSerializer extends ClassSerializerInterceptor {
  protected getContextOptions(ctx: ExecutionContext) { return { ...super.getContextOptions(ctx), groups: [...] }; }
}

const userResponse = z.object({ id: z.number(), email: z.string() });
type UserResponse = z.infer<typeof userResponse>;
providers: [{ provide: APP_INTERCEPTOR, useClass: StandardSchemaSerializerInterceptor }]
@SerializeOptions({ schema: userResponse })
```

```text
повернене значення → interceptor (classToPlain / schema) → JSON.stringify → клієнт
винятки, @Res(), StreamableFile — повз серіалізацію
масив — поелементно; рядок, число, null — без змін
опції методу заміняють опції класу; опції конструктора — база
невідповідність схемі → 500 + лог "Serialization failed"
```

## Задачі для закріплення

### Рівень 1. JSON.stringify і мапер

**1.** Що поверне сервер? Приватне поле, getter і примітиви.

```ts
import { Controller, Get, Module } from "@nestjs/common";

class Session {
  id = "s1";
  #token = "tok_123";
  userId = 7;

  get token() {
    return this.#token;
  }
}

@Controller()
class AppController {
  @Get("session")
  session() {
    return new Session();
  }

  @Get("count")
  count() {
    return 0;
  }

  @Get("flag")
  flag() {
    return false;
  }

  @Get("empty")
  empty() {
    return "";
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /session
GET /count
GET /flag
GET /empty
```

**2.** Що поверне сервер? Дати й великі числа.

```ts
import { Controller, Get, Module } from "@nestjs/common";

@Controller()
class AppController {
  @Get("dates")
  dates() {
    return { created: new Date("2026-01-15T09:30:00+02:00"), broken: new Date("not a date") };
  }

  @Get("ids")
  ids() {
    return { small: 42, big: 9007199254740993, asString: "9007199254740993" };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /dates
GET /ids
```

**3.** Що поверне сервер і що надрукує програма? `toJSON()` на сутності.

```ts
import { Controller, Get, Module } from "@nestjs/common";

class User {
  constructor(
    public id: number,
    public email: string,
    public passwordHash: string,
  ) {}

  toJSON() {
    return { id: this.id, email: this.email };
  }
}

@Controller("users")
class UsersController {
  @Get("me")
  me() {
    const user = new User(1, "ann@example.com", "$scrypt$abc");
    console.log("audit", JSON.stringify({ action: "read", user }));
    return user;
  }
}

@Module({ controllers: [UsersController] })
class AppModule {}
```

```http
GET /users/me
```

**4.** Що поверне сервер? Поля `undefined` і `null`.

```ts
import { Controller, Get, Module } from "@nestjs/common";

interface Profile {
  id: number;
  nickname?: string;
  avatarUrl: string | null;
}

@Controller()
class AppController {
  @Get("profile")
  profile(): Profile {
    return { id: 1, nickname: undefined, avatarUrl: null };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /profile
```

**5.** Що станеться при компіляції? Мапер забув поле.

```ts
interface UserEntity {
  id: number;
  email: string;
  passwordHash: string;
  firstName: string;
  lastName: string;
}

interface UserResponse {
  id: number;
  email: string;
  fullName: string;
}

const toUserResponse = (user: UserEntity): UserResponse => ({
  id: user.id,
  email: user.email,
});

console.log(toUserResponse({ id: 1, email: "a@b.c", passwordHash: "x", firstName: "A", lastName: "B" }));
```

**6.** Що поверне сервер? Тип повернення обробника — `UserResponse`, а повертається сутність.

```ts
import { Controller, Get, Module } from "@nestjs/common";

interface UserEntity {
  id: number;
  email: string;
  passwordHash: string;
}

interface UserResponse {
  id: number;
  email: string;
}

const users: UserEntity[] = [{ id: 1, email: "ann@example.com", passwordHash: "$scrypt$abc" }];

@Controller("users")
class UsersController {
  @Get()
  list(): UserResponse[] {
    return users;
  }
}

@Module({ controllers: [UsersController] })
class AppModule {}
```

```http
GET /users
```

**7.** Що поверне сервер? Мапер для вкладених відповідей.

```ts
import { Controller, Get, Module } from "@nestjs/common";

interface Customer {
  id: number;
  name: string;
  email: string;
  passwordHash: string;
}

interface Order {
  id: number;
  totalCents: number;
  customer: Customer;
  internalNote: string;
}

const toCustomerSummary = (c: Customer) => ({ id: c.id, name: c.name });

const toOrderResponse = (o: Order) => ({
  id: o.id,
  total: (o.totalCents / 100).toFixed(2),
  customer: toCustomerSummary(o.customer),
});

const ann: Customer = { id: 1, name: "Ann", email: "ann@example.com", passwordHash: "$scrypt$abc" };
const orders: Order[] = [
  { id: 10, totalCents: 4990, customer: ann, internalNote: "fragile" },
  { id: 11, totalCents: 1200, customer: ann, internalNote: "" },
];

@Controller("orders")
class OrdersController {
  @Get()
  list() {
    return { items: orders.map(toOrderResponse), total: orders.length };
  }
}

@Module({ controllers: [OrdersController] })
class AppModule {}
```

```http
GET /orders
```

**8.** Чим відповідь `null` відрізняється від 404, і що краще повертати з `GET /users/:id` для неіснуючого користувача?

**9.** Чому в API не віддають `Map` і `Set` напряму, і що робити, якщо сервіс повертає `Map`?

**10.** Що поверне сервер? Відповідь, зібрана з кешу.

```ts
import { ClassSerializerInterceptor, Controller, Get, Module } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { Exclude } from "class-transformer";

class User {
  id = 1;
  email = "ann@example.com";
  @Exclude()
  passwordHash = "$scrypt$abc";
}

const cache = new Map<string, string>();

@Controller("users")
class UsersController {
  @Get("me")
  me() {
    const hit = cache.get("user:1");
    if (hit) {
      return JSON.parse(hit);
    }
    const user = new User();
    cache.set("user:1", JSON.stringify(user));
    return user;
  }
}

@Module({ controllers: [UsersController], providers: [{ provide: APP_INTERCEPTOR, useClass: ClassSerializerInterceptor }] })
class AppModule {}
```

```http
GET /users/me
GET /users/me
```

### Рівень 2. ClassSerializerInterceptor

**11.** Що поверне сервер? Interceptor підключено на одному контролері.

```ts
import { ClassSerializerInterceptor, Controller, Get, Module, UseInterceptors } from "@nestjs/common";
import { Exclude } from "class-transformer";

class User {
  id = 1;
  email = "ann@example.com";
  @Exclude()
  passwordHash = "$scrypt$abc";
}

@Controller("users")
@UseInterceptors(ClassSerializerInterceptor)
class UsersController {
  @Get("me")
  me() {
    return new User();
  }
}

@Controller("admin")
class AdminController {
  @Get("users")
  users() {
    return [new User()];
  }
}

@Module({ controllers: [UsersController, AdminController] })
class AppModule {}
```

```http
GET /users/me
GET /admin/users
```

**12.** Що поверне сервер? Getter з `@Expose()` і без.

```ts
import { ClassSerializerInterceptor, Controller, Get, Module } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { Expose } from "class-transformer";

class Item {
  constructor(
    public name: string,
    public priceCents: number,
    public qty: number,
  ) {}

  get subtotalCents() {
    return this.priceCents * this.qty;
  }

  @Expose()
  get subtotal() {
    return (this.subtotalCents / 100).toFixed(2);
  }
}

@Controller("cart")
class CartController {
  @Get()
  cart() {
    return [new Item("bowl", 450, 2), new Item("leash", 1299, 1)];
  }
}

@Module({ controllers: [CartController], providers: [{ provide: APP_INTERCEPTOR, useClass: ClassSerializerInterceptor }] })
class AppModule {}
```

```http
GET /cart
```

**13.** Що поверне сервер? Масив з екземпляром і простим об'єктом.

```ts
import { ClassSerializerInterceptor, Controller, Get, Module } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { Exclude } from "class-transformer";

class Member {
  id!: number;
  @Exclude()
  passwordHash!: string;
}

@Controller("members")
class MembersController {
  @Get()
  list() {
    const fromDb = Object.assign(new Member(), { id: 1, passwordHash: "$scrypt$a" });
    const fromImport = { id: 2, passwordHash: "$scrypt$b" };
    return [fromDb, fromImport];
  }
}

@Module({ controllers: [MembersController], providers: [{ provide: APP_INTERCEPTOR, useClass: ClassSerializerInterceptor }] })
class AppModule {}
```

```http
GET /members
```

**14.** Що поверне сервер? Спадкування класів.

```ts
import { ClassSerializerInterceptor, Controller, Get, Module } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { Exclude, Expose } from "class-transformer";

class Account {
  id = 1;
  @Exclude()
  passwordHash = "$scrypt$abc";
}

class AdminAccount extends Account {
  permissions = ["all"];
  @Expose()
  get isAdmin() {
    return true;
  }
}

@Controller()
class AppController {
  @Get("admin")
  admin() {
    return new AdminAccount();
  }
}

@Module({ controllers: [AppController], providers: [{ provide: APP_INTERCEPTOR, useClass: ClassSerializerInterceptor }] })
class AppModule {}
```

```http
GET /admin
```

**15.** Що поверне сервер? Опції за замовчуванням у конструкторі interceptor'а.

```ts
import { ClassSerializerInterceptor, Controller, Get, Module } from "@nestjs/common";
import { APP_INTERCEPTOR, Reflector } from "@nestjs/core";
import { Expose } from "class-transformer";

class Product {
  @Expose()
  id = 1;
  @Expose()
  name = "bowl";
  costCents = 210;
}

class Legacy {
  id = 2;
  name = "old";
}

@Controller()
class AppController {
  @Get("product")
  product() {
    return new Product();
  }

  @Get("legacy")
  legacy() {
    return new Legacy();
  }
}

@Module({
  controllers: [AppController],
  providers: [{ provide: APP_INTERCEPTOR, useFactory: (reflector: Reflector) => new ClassSerializerInterceptor(reflector, { strategy: "excludeAll" }), inject: [Reflector] }],
})
class AppModule {}
```

```http
GET /product
GET /legacy
```

**16.** Що поверне сервер? `Observable` і `Promise` з обробника.

```ts
import { ClassSerializerInterceptor, Controller, Get, Module } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { Exclude } from "class-transformer";
import { of } from "rxjs";

class User {
  id = 1;
  @Exclude()
  passwordHash = "$scrypt$abc";
}

@Controller()
class AppController {
  @Get("async")
  async fromPromise() {
    return new User();
  }

  @Get("rx")
  fromObservable() {
    return of(new User());
  }
}

@Module({ controllers: [AppController], providers: [{ provide: APP_INTERCEPTOR, useClass: ClassSerializerInterceptor }] })
class AppModule {}
```

```http
GET /async
GET /rx
```

**17.** Що поверне сервер? `@Expose({ since, until })` і версія відповіді.

```ts
import { ClassSerializerInterceptor, Controller, Get, Module, SerializeOptions } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { Expose } from "class-transformer";

class User {
  id = 1;
  @Expose({ until: 2 })
  name = "Ann Lee";
  @Expose({ since: 2 })
  firstName = "Ann";
  @Expose({ since: 2 })
  lastName = "Lee";
}

@Controller()
class AppController {
  @Get("v1/me")
  @SerializeOptions({ version: 1 })
  v1() {
    return new User();
  }

  @Get("v2/me")
  @SerializeOptions({ version: 2 })
  v2() {
    return new User();
  }

  @Get("me")
  me() {
    return new User();
  }
}

@Module({ controllers: [AppController], providers: [{ provide: APP_INTERCEPTOR, useClass: ClassSerializerInterceptor }] })
class AppModule {}
```

```http
GET /v1/me
GET /v2/me
GET /me
```

**18.** Що поверне сервер? `@Transform` з доступом до всього об'єкта і перейменування.

```ts
import { ClassSerializerInterceptor, Controller, Get, Module } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { Exclude, Expose, Transform } from "class-transformer";

class Shipment {
  id = 5;
  @Expose({ name: "tracking_number" })
  trackingNumber = "UA123";
  @Exclude()
  carrierCode = "np";
  @Transform(({ obj }) => `https://track.example.com/${obj.carrierCode}/${obj.trackingNumber}`, { toPlainOnly: true })
  trackingUrl = "";
  @Transform(({ value }) => value.toISOString().slice(0, 10))
  eta = new Date("2026-04-02T18:00:00Z");
}

@Controller()
class AppController {
  @Get("shipment")
  shipment() {
    return new Shipment();
  }
}

@Module({ controllers: [AppController], providers: [{ provide: APP_INTERCEPTOR, useClass: ClassSerializerInterceptor }] })
class AppModule {}
```

```http
GET /shipment
```

**19.** Що поверне сервер? `Map` і `Set` з `ClassSerializerInterceptor` і без нього.

```ts
import { ClassSerializerInterceptor, Controller, Get, Module, UseInterceptors } from "@nestjs/common";

const stats = () => ({ byDay: new Map([["mon", 3], ["tue", 5]]), tags: new Set(["new", "sale"]) });

@Controller()
class AppController {
  @Get("raw")
  raw() {
    return stats();
  }

  @Get("serialized")
  @UseInterceptors(ClassSerializerInterceptor)
  serialized() {
    return stats();
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /raw
GET /serialized
```

**20.** Чому `@Exclude()` не прибирає поле, якщо сервіс повертає результат `repository.createQueryBuilder(...).getRawMany()` замість `getMany()`?

### Рівень 3. Групи, опції, type

**21.** Що поверне сервер? Опції класу і методу.

```ts
import { ClassSerializerInterceptor, Controller, Get, Module, SerializeOptions } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { Expose } from "class-transformer";

class Product {
  id = 1;
  _etag = "W/1";
  @Expose({ groups: ["staff"] })
  costCents = 210;
}

@Controller("products")
@SerializeOptions({ excludePrefixes: ["_"] })
class ProductsController {
  @Get("public")
  publicView() {
    return new Product();
  }

  @Get("staff")
  @SerializeOptions({ groups: ["staff"] })
  staffView() {
    return new Product();
  }
}

@Module({ controllers: [ProductsController], providers: [{ provide: APP_INTERCEPTOR, useClass: ClassSerializerInterceptor }] })
class AppModule {}
```

```http
GET /products/public
GET /products/staff
```

**22.** Що поверне сервер? Ті самі опції, але загальні — у конструкторі interceptor'а.

```ts
import { ClassSerializerInterceptor, Controller, Get, Module, SerializeOptions } from "@nestjs/common";
import { APP_INTERCEPTOR, Reflector } from "@nestjs/core";
import { Expose } from "class-transformer";

class Product {
  id = 1;
  _etag = "W/1";
  @Expose({ groups: ["staff"] })
  costCents = 210;
}

@Controller("products")
class ProductsController {
  @Get("public")
  publicView() {
    return new Product();
  }

  @Get("staff")
  @SerializeOptions({ groups: ["staff"] })
  staffView() {
    return new Product();
  }
}

@Module({
  controllers: [ProductsController],
  providers: [{ provide: APP_INTERCEPTOR, useFactory: (reflector: Reflector) => new ClassSerializerInterceptor(reflector, { excludePrefixes: ["_"] }), inject: [Reflector] }],
})
class AppModule {}
```

```http
GET /products/public
GET /products/staff
```

**23.** Що поверне сервер? `type` і вкладений об'єкт без `@Type()`.

```ts
import { ClassSerializerInterceptor, Controller, Get, Module, SerializeOptions } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { Exclude, Type } from "class-transformer";

class Card {
  last4!: string;
  @Exclude()
  token!: string;
}

class WalletA {
  id!: number;
  card!: Card;
}

class WalletB {
  id!: number;
  @Type(() => Card)
  card!: Card;
}

const row = { id: 1, card: { last4: "4242", token: "tok_live_9" } };

@Controller("wallet")
class WalletController {
  @Get("a")
  @SerializeOptions({ type: WalletA })
  a() {
    return row;
  }

  @Get("b")
  @SerializeOptions({ type: WalletB })
  b() {
    return row;
  }
}

@Module({ controllers: [WalletController], providers: [{ provide: APP_INTERCEPTOR, useClass: ClassSerializerInterceptor }] })
class AppModule {}
```

```http
GET /wallet/a
GET /wallet/b
```

**24.** Що поверне сервер? `type` з білим списком.

```ts
import { ClassSerializerInterceptor, Controller, Get, Module, SerializeOptions } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { Expose } from "class-transformer";

class UserSummary {
  @Expose()
  id!: number;
  @Expose()
  email!: string;
}

class ServiceAccount {
  id = 9;
  email = "bot@example.com";
  apiKey = "sk_live_42";
}

const row = { id: 1, email: "ann@example.com", passwordHash: "$scrypt$abc" };

@Controller("users")
class UsersController {
  @Get("loose")
  @SerializeOptions({ type: UserSummary })
  loose() {
    return row;
  }

  @Get("strict")
  @SerializeOptions({ type: UserSummary, excludeExtraneousValues: true })
  strict() {
    return row;
  }

  @Get("bot")
  @SerializeOptions({ type: UserSummary, excludeExtraneousValues: true })
  bot() {
    return new ServiceAccount();
  }
}

@Module({ controllers: [UsersController], providers: [{ provide: APP_INTERCEPTOR, useClass: ClassSerializerInterceptor }] })
class AppModule {}
```

```http
GET /users/loose
GET /users/strict
GET /users/bot
```

**25.** Що поверне сервер? Глобальний interceptor-обгортка `{ data }` і серіалізація з `type`.

```ts
import { CallHandler, ClassSerializerInterceptor, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, SerializeOptions } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { Exclude } from "class-transformer";
import { map } from "rxjs";

class User {
  id!: number;
  @Exclude()
  passwordHash!: string;
}

@Injectable()
class WrapInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler) {
    return next.handle().pipe(map((data) => ({ data })));
  }
}

@Controller("users")
class UsersController {
  @Get("me")
  @SerializeOptions({ type: User })
  me() {
    return { id: 1, passwordHash: "$scrypt$abc" };
  }
}

@Module({
  controllers: [UsersController],
  providers: [
    { provide: APP_INTERCEPTOR, useClass: ClassSerializerInterceptor },
    { provide: APP_INTERCEPTOR, useClass: WrapInterceptor },
  ],
})
class AppModule {}
```

```http
GET /users/me
```

**26.** Що поверне сервер? Групи залежно від користувача.

```ts
import { ClassSerializerInterceptor, Controller, ExecutionContext, Get, Injectable, Module } from "@nestjs/common";
import { APP_INTERCEPTOR, Reflector } from "@nestjs/core";
import { Exclude, Expose } from "class-transformer";

const roles: Record<string, string[]> = { ann: [], sam: ["staff"], ada: ["staff", "finance"] };

@Exclude()
class Order {
  @Expose()
  id = 10;
  @Expose()
  total = "49.90";
  @Expose({ groups: ["staff"] })
  customerEmail = "bob@example.com";
  @Expose({ groups: ["finance"] })
  marginCents = 1830;
}

@Injectable()
class UserGroupsSerializer extends ClassSerializerInterceptor {
  constructor(reflector: Reflector) {
    super(reflector);
  }

  protected getContextOptions(context: ExecutionContext) {
    const user = context.switchToHttp().getRequest().headers["x-user"];
    return { ...super.getContextOptions(context), groups: roles[user] ?? [] };
  }
}

@Controller("orders")
class OrdersController {
  @Get("10")
  get() {
    return new Order();
  }
}

@Module({ controllers: [OrdersController], providers: [{ provide: APP_INTERCEPTOR, useClass: UserGroupsSerializer }] })
class AppModule {}
```

```http
GET /orders/10
X-User: ann
GET /orders/10
X-User: sam
GET /orders/10
X-User: ada
```

**27.** Що поверне сервер? `excludePrefixes` і вкладені об'єкти.

```ts
import { ClassSerializerInterceptor, Controller, Get, Module, SerializeOptions } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";

@Controller()
class AppController {
  @Get("doc")
  @SerializeOptions({ excludePrefixes: ["_", "$"] })
  doc() {
    return { _id: "a1", $version: 3, title: "Plan", meta: { _rev: "2-x", author: "ann" } };
  }
}

@Module({ controllers: [AppController], providers: [{ provide: APP_INTERCEPTOR, useClass: ClassSerializerInterceptor }] })
class AppModule {}
```

```http
GET /doc
```

**28.** Що поверне сервер? `excludeExtraneousValues` і вкладений клас.

```ts
import { ClassSerializerInterceptor, Controller, Get, Module, SerializeOptions } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { Expose, Type } from "class-transformer";

class AddressA {
  city!: string;
  street!: string;
}

class AddressB {
  @Expose()
  city!: string;
  street!: string;
}

class CustomerA {
  @Expose()
  id!: number;
  @Expose()
  @Type(() => AddressA)
  address!: AddressA;
}

class CustomerB {
  @Expose()
  id!: number;
  @Expose()
  @Type(() => AddressB)
  address!: AddressB;
}

const row = { id: 1, email: "ann@example.com", address: { city: "Lviv", street: "Rynok 1", geo: "49.84,24.03" } };

@Controller("customers")
class CustomersController {
  @Get("a")
  @SerializeOptions({ type: CustomerA, excludeExtraneousValues: true })
  a() {
    return row;
  }

  @Get("b")
  @SerializeOptions({ type: CustomerB, excludeExtraneousValues: true })
  b() {
    return row;
  }
}

@Module({ controllers: [CustomersController], providers: [{ provide: APP_INTERCEPTOR, useClass: ClassSerializerInterceptor }] })
class AppModule {}
```

```http
GET /customers/a
GET /customers/b
```

**29.** Як обрати між `@Exclude()` на окремих полях, `@Exclude()` на класі з `@Expose()` і `strategy: "excludeAll"` для всього застосунку?

### Рівень 4. Схеми відповіді

**30.** Що поверне сервер? Схема на класі і на методі.

```ts
import { Controller, Get, Module, SerializeOptions, StandardSchemaSerializerInterceptor, UseInterceptors } from "@nestjs/common";
import { z } from "zod";

const productCard = z.object({ id: z.number(), name: z.string() });
const productDetails = z.object({ id: z.number(), name: z.string(), description: z.string(), stock: z.number() });

const row = { id: 1, name: "Dog bed", description: "Soft", stock: 4, costCents: 2100, supplier: "Acme" };

@Controller("products")
@UseInterceptors(StandardSchemaSerializerInterceptor)
@SerializeOptions({ schema: productCard })
class ProductsController {
  @Get()
  list() {
    return [row, { ...row, id: 2, name: "Bowl" }];
  }

  @Get("1")
  @SerializeOptions({ schema: productDetails })
  details() {
    return row;
  }
}

@Module({ controllers: [ProductsController] })
class AppModule {}
```

```http
GET /products
GET /products/1
```

**31.** Що поверне сервер? Схема масиву для масиву.

```ts
import { Controller, Get, Module, SerializeOptions, StandardSchemaSerializerInterceptor, UseInterceptors } from "@nestjs/common";
import { z } from "zod";

const tag = z.object({ id: z.number(), label: z.string() });

@Controller("tags")
@UseInterceptors(StandardSchemaSerializerInterceptor)
class TagsController {
  @Get()
  @SerializeOptions({ schema: z.array(tag) })
  list() {
    return [{ id: 1, label: "new" }];
  }

  @Get("fixed")
  @SerializeOptions({ schema: tag })
  fixed() {
    return [{ id: 1, label: "new" }];
  }
}

@Module({ controllers: [TagsController] })
class AppModule {}
```

```http
GET /tags
GET /tags/fixed
```

**32.** Що поверне сервер? Схема, що пропускає зайві поля.

```ts
import { Controller, Get, Module, SerializeOptions, StandardSchemaSerializerInterceptor, UseInterceptors } from "@nestjs/common";
import { z } from "zod";

const strict = z.object({ id: z.number(), email: z.string() });
const loose = z.looseObject({ id: z.number(), email: z.string() });

const row = { id: 1, email: "ann@example.com", passwordHash: "$scrypt$abc" };

@Controller("users")
@UseInterceptors(StandardSchemaSerializerInterceptor)
class UsersController {
  @Get("strict")
  @SerializeOptions({ schema: strict })
  a() {
    return row;
  }

  @Get("loose")
  @SerializeOptions({ schema: loose })
  b() {
    return row;
  }

  @Get("none")
  c() {
    return row;
  }
}

@Module({ controllers: [UsersController] })
class AppModule {}
```

```http
GET /users/strict
GET /users/loose
GET /users/none
```

**33.** Що поверне сервер і що буде в лозі? Відповідь не відповідає схемі.

```ts
import { Controller, Get, Module, SerializeOptions, StandardSchemaSerializerInterceptor, UseInterceptors } from "@nestjs/common";
import { z } from "zod";

const invoice = z.object({ id: z.number(), total: z.string(), paidAt: z.date().nullable() });

@Controller("invoices")
@UseInterceptors(StandardSchemaSerializerInterceptor)
@SerializeOptions({ schema: invoice })
class InvoicesController {
  @Get("1")
  ok() {
    return { id: 1, total: "49.90", paidAt: new Date("2026-02-01T12:00:00Z") };
  }

  @Get("2")
  raw() {
    return { id: 2, total: 49.9, paidAt: "2026-02-01" };
  }
}

@Module({ controllers: [InvoicesController] })
class AppModule {}
```

```http
GET /invoices/1
GET /invoices/2
```

**34.** Що поверне сервер? Перетворення у схемі.

```ts
import { Controller, Get, Module, SerializeOptions, StandardSchemaSerializerInterceptor, UseInterceptors } from "@nestjs/common";
import { z } from "zod";

const order = z
  .object({
    id: z.number(),
    totalCents: z.number().int(),
    status: z.enum(["paid", "shipped", "refunded"]),
    customer: z.object({ firstName: z.string(), lastName: z.string() }),
  })
  .transform((o) => ({
    id: o.id,
    total: (o.totalCents / 100).toFixed(2),
    canCancel: o.status === "paid",
    customer: `${o.customer.firstName} ${o.customer.lastName}`,
  }));

@Controller("orders")
@UseInterceptors(StandardSchemaSerializerInterceptor)
class OrdersController {
  @Get()
  @SerializeOptions({ schema: order })
  list() {
    return [
      { id: 1, totalCents: 4990, status: "paid", customer: { firstName: "Ann", lastName: "Lee", email: "ann@example.com" } },
      { id: 2, totalCents: 1200, status: "shipped", customer: { firstName: "Bob", lastName: "Ray", email: "bob@example.com" } },
    ];
  }
}

@Module({ controllers: [OrdersController] })
class AppModule {}
```

```http
GET /orders
```

**35.** Що поверне сервер? Схема за замовчуванням у конструкторі interceptor'а.

```ts
import { Controller, Get, Module, SerializeOptions, StandardSchemaSerializerInterceptor } from "@nestjs/common";
import { APP_INTERCEPTOR, Reflector } from "@nestjs/core";
import { z } from "zod";

const envelope = z.object({ id: z.union([z.number(), z.string()]) });
const health = z.object({ status: z.literal("ok"), uptime: z.number() });

@Controller()
class AppController {
  @Get("users/1")
  user() {
    return { id: 1, email: "ann@example.com" };
  }

  @Get("health")
  @SerializeOptions({ schema: health })
  health() {
    return { status: "ok" as const, uptime: 12, pid: 4242 };
  }

  @Get("version")
  version() {
    return "1.4.2";
  }
}

@Module({
  controllers: [AppController],
  providers: [
    {
      provide: APP_INTERCEPTOR,
      useFactory: (reflector: Reflector) => new StandardSchemaSerializerInterceptor(reflector, { schema: envelope }),
      inject: [Reflector],
    },
  ],
})
class AppModule {}
```

```http
GET /users/1
GET /health
GET /version
```

**36.** Що поверне сервер? Схема Valibot.

```ts
import { Controller, Get, Module, SerializeOptions, StandardSchemaSerializerInterceptor, UseInterceptors } from "@nestjs/common";
import * as v from "valibot";

const user = v.pipe(
  v.object({ id: v.number(), firstName: v.string(), lastName: v.string(), createdAt: v.date() }),
  v.transform((u) => ({ id: u.id, name: `${u.firstName} ${u.lastName}`, since: u.createdAt.getUTCFullYear() })),
);

@Controller("users")
@UseInterceptors(StandardSchemaSerializerInterceptor)
class UsersController {
  @Get("1")
  @SerializeOptions({ schema: user })
  get() {
    return { id: 1, firstName: "Ann", lastName: "Lee", createdAt: new Date("2024-06-01T00:00:00Z"), passwordHash: "$scrypt$abc" };
  }
}

@Module({ controllers: [UsersController] })
class AppModule {}
```

```http
GET /users/1
```

**37.** Що поверне сервер? Необов'язкові поля в схемі.

```ts
import { Controller, Get, Module, SerializeOptions, StandardSchemaSerializerInterceptor, UseInterceptors } from "@nestjs/common";
import { z } from "zod";

const profile = z.object({
  id: z.number(),
  nickname: z.string().optional(),
  avatarUrl: z.string().nullable(),
  bio: z.string().default(""),
});

@Controller("profiles")
@UseInterceptors(StandardSchemaSerializerInterceptor)
@SerializeOptions({ schema: profile })
class ProfilesController {
  @Get("1")
  a() {
    return { id: 1, avatarUrl: null };
  }

  @Get("2")
  b() {
    return { id: 2, nickname: "bo", avatarUrl: "https://cdn.example.com/b.png", bio: "hi" };
  }

  @Get("3")
  c() {
    return { id: 3 };
  }
}

@Module({ controllers: [ProfilesController] })
class AppModule {}
```

```http
GET /profiles/1
GET /profiles/2
GET /profiles/3
```

**38.** Як поєднати схему відповіді з типом TypeScript, щоб тип повернення сервісу і контракт не розходилися?

**39.** Що поверне сервер? `StandardSchemaSerializerInterceptor` і `ClassSerializerInterceptor` разом.

```ts
import { ClassSerializerInterceptor, Controller, Get, Module, SerializeOptions, StandardSchemaSerializerInterceptor } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { Exclude } from "class-transformer";
import { z } from "zod";

class User {
  id = 1;
  email = "ann@example.com";
  @Exclude()
  passwordHash = "$scrypt$abc";
  internalNote = "VIP";
}

const userSchema = z.object({ id: z.number(), email: z.string(), passwordHash: z.string() });

@Controller("users")
class UsersController {
  @Get("class")
  byClass() {
    return new User();
  }

  @Get("schema")
  @SerializeOptions({ schema: userSchema })
  bySchema() {
    return new User();
  }
}

@Module({
  controllers: [UsersController],
  providers: [
    { provide: APP_INTERCEPTOR, useClass: StandardSchemaSerializerInterceptor },
    { provide: APP_INTERCEPTOR, useClass: ClassSerializerInterceptor },
  ],
})
class AppModule {}
```

```http
GET /users/class
GET /users/schema
```

### Рівень 5. Межі серіалізації і практика

**40.** Що поверне сервер? Сутність у тілі винятку.

```ts
import { ClassSerializerInterceptor, ConflictException, Controller, Get, Module } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { Exclude } from "class-transformer";

class User {
  id = 1;
  email = "ann@example.com";
  @Exclude()
  passwordHash = "$scrypt$abc";
}

@Controller("users")
class UsersController {
  @Get("register")
  register() {
    const existing = new User();
    throw new ConflictException({ message: "Email already registered", existing });
  }

  @Get("register-safe")
  registerSafe() {
    throw new ConflictException({ message: "Email already registered", errorCode: "email_taken" });
  }
}

@Module({ controllers: [UsersController], providers: [{ provide: APP_INTERCEPTOR, useClass: ClassSerializerInterceptor }] })
class AppModule {}
```

```http
GET /users/register
GET /users/register-safe
```

**41.** Що поверне сервер? `@Res()` і `@Res({ passthrough: true })`.

```ts
import { ClassSerializerInterceptor, Controller, Get, Module, Res } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { Exclude } from "class-transformer";
import type { Response } from "express";

class User {
  id = 1;
  @Exclude()
  passwordHash = "$scrypt$abc";
}

@Controller()
class AppController {
  @Get("manual")
  manual(@Res() res: Response) {
    res.setHeader("Cache-Control", "no-store");
    res.json(new User());
  }

  @Get("passthrough")
  passthrough(@Res({ passthrough: true }) res: Response) {
    res.setHeader("Cache-Control", "no-store");
    return new User();
  }
}

@Module({ controllers: [AppController], providers: [{ provide: APP_INTERCEPTOR, useClass: ClassSerializerInterceptor }] })
class AppModule {}
```

```http
GET /manual
GET /passthrough
```

**42.** Що поверне сервер? Двосторонній зв'язок сутностей.

```ts
import { ClassSerializerInterceptor, Controller, Get, Module } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";

class Author {
  id = 1;
  name = "Ann";
  posts: Post[] = [];
}

class Post {
  id = 10;
  title = "Hello";
  author!: Author;
}

const toPostResponse = (p: Post) => ({ id: p.id, title: p.title, author: { id: p.author.id, name: p.author.name } });

const load = () => {
  const author = new Author();
  const post = new Post();
  post.author = author;
  author.posts.push(post);
  return post;
};

@Controller("posts")
class PostsController {
  @Get("entity")
  entity() {
    return load();
  }

  @Get("mapped")
  mapped() {
    return toPostResponse(load());
  }
}

@Module({ controllers: [PostsController], providers: [{ provide: APP_INTERCEPTOR, useClass: ClassSerializerInterceptor }] })
class AppModule {}
```

```http
GET /posts/entity
GET /posts/mapped
```

**43.** Що поверне сервер? Потік об'єктів з async-генератора.

```ts
import { ClassSerializerInterceptor, Controller, Get, Module } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { Exclude } from "class-transformer";

class User {
  constructor(
    public id: number,
    public email: string,
    passwordHash: string,
  ) {
    this.passwordHash = passwordHash;
  }
  @Exclude()
  passwordHash: string;
}

@Controller("export")
class ExportController {
  @Get("users")
  async *users() {
    yield new User(1, "ann@example.com", "$scrypt$a");
    yield new User(2, "bob@example.com", "$scrypt$b");
  }
}

@Module({ controllers: [ExportController], providers: [{ provide: APP_INTERCEPTOR, useClass: ClassSerializerInterceptor }] })
class AppModule {}
```

```http
GET /export/users
```

**44.** Напишіть мапер відповіді для замовлення: `id`, `status`, `total` (рядок з двома знаками з `totalCents`), `items` (масив `{ sku, qty, lineTotal }`), `customer` (лише `id` і `name`), `placedAt` (ISO-рядок). Сутність містить також `customer.email`, `customer.passwordHash`, `internalNote`, `items[].costCents`. Тип відповіді опишіть інтерфейсом, а маршрут `GET /orders/:id` хай повертає 404 для неіснуючого замовлення.

**45.** Напишіть схему Zod для сторінки товарів `{ items, total, page }`, де кожен товар — `{ id, name, price }` (`price` — рядок з `priceCents`), і підключіть її до `GET /products?page=N` через `StandardSchemaSerializerInterceptor`. Сервіс повертає сирі рядки з `costCents` і `supplier`; на сторінці — по 2 товари.

**46.** Напишіть складений декоратор `@ResponseSchema(schema)`, що одним рядком підключає `StandardSchemaSerializerInterceptor` і задає схему (через `applyDecorators`). Перевірте на `GET /me`, що повертає користувача з хешем пароля, і на `GET /plain` без декоратора.

**47.** Напишіть e2e-перевірку «жодна відповідь не містить заборонених ключів»: функцію `findForbiddenKeys(value, forbidden)`, що рекурсивно обходить JSON і повертає шляхи до ключів із набору (`passwordHash`, `apiKey`, `costCents`). Підніміть застосунок, зробіть запити до трьох маршрутів (один з них — з витоком у вкладеному об'єкті масиву) і надрукуйте знайдені шляхи для кожного.

**48.** Як змінювати форму відповіді, не ламаючи мобільні застосунки, яких користувачі не оновлюють місяцями?

**49.** `ClassSerializerInterceptor` на списку з 10 000 записів помітно сповільнює відповідь. Чому і що з цим робити?

**50.** Як гарантувати в проєкті, що жоден маршрут не віддасть `passwordHash`, навіть якщо розробник забуде про серіалізацію?

### Відповіді

1. Результат:

   ```text
   GET /session
   → 200 {"id":"s1","userId":7}
   GET /count
   → 200 0
   GET /flag
   → 200 false
   GET /empty
   → 200
   ```
   `JSON.stringify` бере лише власні перелічувані властивості: справжнє приватне поле `#token` і getter на прототипі в JSON не потрапляють. Це не механізм безпеки, а збіг — достатньо комусь замінити `#token` на `token`, і поле піде клієнту. Примітиви Nest відправляє як є: `0` і `false` — тілом, порожній рядок — порожнім тілом.

2. Результат:

   ```text
   GET /dates
   → 200 {"created":"2026-01-15T07:30:00.000Z","broken":null}
   GET /ids
   → 200 {"small":42,"big":9007199254740992,"asString":"9007199254740993"}
   ```
   `Date` серіалізується в ISO-рядок в UTC (час зсунуто на дві години), а невалідна дата — у `null`, без жодної помилки. Число, більше за 2^53, у JavaScript уже неточне ще до серіалізації: `9007199254740993` перетворилося на `...992`. Тому ідентифікатори `bigint` з бази віддають рядками — TypeORM для таких колонок і так повертає рядок.

3. Результат:

   ```text
   GET /users/me
   ▶ audit {"action":"read","user":{"id":1,"email":"ann@example.com"}}
   → 200 {"id":1,"email":"ann@example.com"}
   ```
   `toJSON()` справді ховає хеш, але діє на **кожен** `JSON.stringify` об'єкта: аудит-лог тепер теж не бачить, наприклад, чи було встановлено пароль, кеш і черга отримують урізаний об'єкт, а відновити з них сутність неможливо. Форма відповіді — властивість конкретного маршруту, а не сутності, тож її задає мапер.

4. Результат:

   ```text
   GET /profile
   → 200 {"id":1,"avatarUrl":null}
   ```
   `undefined` зникає з JSON разом із ключем, `null` лишається. Для клієнта це різні контракти: «поля немає» і «поле є, значення порожнє». Якщо клієнт перевіряє `"nickname" in body`, такі відмінності важливі; у схемі відповіді їх описують явно (`optional()` проти `nullable()`).

5. `✗ рядок 15, TS2741: Property 'fullName' is missing in type '{ id: number; email: string; }' but required in type 'UserResponse'.`. Тип повернення мапера — контракт: забуте поле — помилка компіляції, а не тихо неповна відповідь. Те саме спрацює у зворотний бік для літерала: зайве поле в об'єктному літералі (`passwordHash: user.passwordHash`) компілятор теж відхилить.

6. Результат:

   ```text
   GET /users
   → 200 [{"id":1,"email":"ann@example.com","passwordHash":"$scrypt$abc"}]
   ```
   Типи TypeScript структурні: `UserEntity` має всі поля `UserResponse`, тож він йому сумісний, а зайві поля перевіряються лише в об'єктних літералах. Анотація типу описує мінімум, але не відрізає зайве під час виконання. Захищає лише код, що справді будує новий об'єкт (мапер), або interceptor серіалізації.

7. Результат:

   ```text
   GET /orders
   → 200 {"items":[{"id":10,"total":"49.90","customer":{"id":1,"name":"Ann"}},{"id":11,"total":"12.00","customer":{"id":1,"name":"Ann"}}],"total":2}
   ```
   Мапери складаються: замовлення бере «короткого покупця» з окремої функції, тож та сама форма покупця повторюється в усіх відповідях, де він вкладений. Гроші — рядком із двома знаками: клієнту не треба ділити центи, а округлення не залежить від арифметики з плаваючою комою на клієнті.

8. Обробник, що повернув `null`, дає 200 з порожнім тілом — клієнт не відрізнить «немає такого користувача» від успіху з порожніми даними, а `response.json()` на клієнті впаде на порожньому тілі. Для ресурсу за ідентифікатором відсутність — це 404 (`throw new NotFoundException()`), і саме так вона описується в контракті API. `null` доречний усередині відповіді як значення поля (`avatarUrl: null`) або для маршрутів, де «нічого» — нормальний результат, але тоді краще 204 без тіла (`@HttpCode(204)`), щоб клієнт не намагався читати JSON.

9. `JSON.stringify` не знає цих типів і перетворює їх на `{}` — дані тихо зникають без помилки. Відповідь має бути в типах JSON: `Map<string, T>` перетворюють на об'єкт (`Object.fromEntries(map)`), якщо ключі — рядки й порядок неважливий, або на масив пар чи масив об'єктів (`[...map].map(([day, count]) => ({ day, count }))`), якщо порядок або нерядкові ключі важливі; `Set` — на масив. Масив об'єктів зазвичай найкращий: його легко описати схемою, розширити полями і посортувати. `ClassSerializerInterceptor` перетворює `Map` на об'єкт і `Set` на масив сам, але покладатися на це — знову довіряти випадковому механізму замість явного контракту.

10. Результат:

   ```text
   GET /users/me
   → 200 {"id":1,"email":"ann@example.com"}
   GET /users/me
   → 200 {"id":1,"email":"ann@example.com","passwordHash":"$scrypt$abc"}
   ```
   Перший запит повертає екземпляр `User`, і `@Exclude()` спрацьовує. Але в кеш потрапив `JSON.stringify` екземпляра — з хешем, — а другий запит повертає `JSON.parse`, тобто простий об'єкт без класу, і декоратори вже ні до чого. Те саме з `getRawMany()` у TypeORM, відповідями інших сервісів і даними з Redis. Кешують уже серіалізовану відповідь (результат мапера), або повертають з кешу через `plainToInstance`, або задають `@SerializeOptions({ type: User })`.

11. Результат:

   ```text
   GET /users/me
   → 200 {"id":1,"email":"ann@example.com"}
   GET /admin/users
   → 200 [{"id":1,"email":"ann@example.com","passwordHash":"$scrypt$abc"}]
   ```
   `@Exclude()` — лише метадані; без interceptor'а їх ніхто не читає, і `AdminController` віддає хеш. Якщо безпека відповіді покладається на декоратори класу, interceptor реєструють глобально (`APP_INTERCEPTOR`), а не на окремих контролерах — інакше кожен новий контролер стає можливим витоком.

12. Результат:

   ```text
   GET /cart
   → 200 [{"name":"bowl","priceCents":450,"qty":2,"subtotal":"9.00"},{"name":"leash","priceCents":1299,"qty":1,"subtotal":"12.99"}]
   ```
   `classToPlain` за замовчуванням бере поля екземпляра, а getter'и з прототипу — лише позначені `@Expose()`. Так обчислене значення стає частиною відповіді, а допоміжні getter'и лишаються внутрішніми.

13. Результат:

   ```text
   GET /members
   → 200 [{"id":1},{"id":2,"passwordHash":"$scrypt$b"}]
   ```
   Interceptor обробляє масив поелементно, і для кожного елемента правила визначає **його** клас. Перший — `Member`, хеш прибрано; другий — простий об'єкт, правил немає. Змішані масиви з'являються непомітно: частина записів із бази, частина — з імпорту чи кешу.

14. Результат:

   ```text
   GET /admin
   → 200 {"id":1,"permissions":["all"],"isAdmin":true}
   ```
   Метадані `class-transformer` успадковуються: `@Exclude()` з `Account` діє і для `AdminAccount`, а нащадок додає власні правила. Тому базовий клас сутності з `@Exclude()` на службових полях (`deletedAt`, `version`) захищає всіх нащадків.

15. Результат:

   ```text
   GET /product
   → 200 {"id":1,"name":"bowl"}
   GET /legacy
   → 200 {}
   ```
   `strategy: "excludeAll"` робить білий список правилом для всього застосунку: без `@Expose()` поле не виходить ніколи. Клас, який ще не позначили, віддає порожній об'єкт — це помітно в першому ж тесті, на відміну від витоку, який помічають запізно. Ціна — `@Expose()` на кожному полі кожного класу відповіді.

16. Результат:

   ```text
   GET /async
   → 200 {"id":1}
   GET /rx
   → 200 {"id":1}
   ```
   Interceptor працює з потоком результату (`next.handle()`), куди Nest кладе вже розгорнуте значення: і `Promise`, і `Observable` обробника доходять до `classToPlain` як екземпляр `User` ([interceptors.md](interceptors.md)).

17. Результат:

   ```text
   GET /v1/me
   → 200 {"id":1,"name":"Ann Lee"}
   GET /v2/me
   → 200 {"id":1,"firstName":"Ann","lastName":"Lee"}
   GET /me
   → 200 {"id":1,"name":"Ann Lee","firstName":"Ann","lastName":"Lee"}
   ```
   `since` — поле з цієї версії включно, `until` — до цієї версії, не включно. Маршрут без `version` в опціях не фільтрує за версіями взагалі й віддає все. Так один клас обслуговує кілька версій API, але правила розмазуються по полях; для суттєвих змін простіше окремі мапери чи схеми на версію ([http-features.md](http-features.md)).

18. Результат:

   ```text
   GET /shipment
   → 200 {"id":5,"tracking_number":"UA123","trackingUrl":"https://track.example.com/np/UA123","eta":"2026-04-02"}
   ```
   Функція `@Transform` отримує не лише `value`, а й увесь вихідний об'єкт `obj`, тож може будувати значення з полів, яких у відповіді немає (`carrierCode` виключено, але доступне). `@Expose({ name })` змінює лише назву ключа у відповіді, а в коді поле лишається `trackingNumber`.

19. Результат:

   ```text
   GET /raw
   → 200 {"byDay":{},"tags":{}}
   GET /serialized
   → 200 {"byDay":{"mon":3,"tue":5},"tags":["new","sale"]}
   ```
   `class-transformer` знає `Map` і `Set` і перетворює їх на об'єкт і масив, тоді як `JSON.stringify` дає порожні `{}`. Але відповідь, що змінює форму залежно від того, чи підключено interceptor, — крихка: краще, щоб сервіс одразу повертав типи JSON.

20. `getMany()` створює екземпляри класу сутності, і `classToPlain` знаходить метадані `@Exclude()` за їхнім конструктором. `getRawMany()` повертає прості об'єкти з колонками як є (ще й з префіксами аліасів: `user_passwordHash`), тож interceptor не має класу, з якого брати правила, а назви ключів навіть не збігаються з полями сутності. Те саме з `query()` з сирим SQL, `JSON.parse`, даними з Redis і відповідями інших сервісів. Для таких даних або вибирають лише потрібні колонки (`select(["user.id", "user.email"])`), або будують відповідь мапером, або задають `@SerializeOptions({ type })` з `excludeExtraneousValues` ([database-typeorm.md](database-typeorm.md)).

21. Результат:

   ```text
   GET /products/public
   → 200 {"id":1}
   GET /products/staff
   → 200 {"id":1,"_etag":"W/1","costCents":210}
   ```
   `@SerializeOptions()` на методі **заміняє** опції класу (interceptor читає їх через `getAllAndOverride`), тож `excludePrefixes` на `staff` зникло і `_etag` пішов клієнту. Треба повторити його на методі: `@SerializeOptions({ groups: ["staff"], excludePrefixes: ["_"] })`, або винести загальні опції в конструктор interceptor'а.

22. Результат:

   ```text
   GET /products/public
   → 200 {"id":1}
   GET /products/staff
   → 200 {"id":1,"costCents":210}
   ```
   Опції конструктора — база, поверх якої interceptor кладе опції з декоратора (поверхневе злиття `{ ...defaults, ...context }`). Тож `excludePrefixes` діє скрізь, а метод додає `groups`. Перекрити базове значення метод теж може — тим самим ключем.

23. Результат:

   ```text
   GET /wallet/a
   → 200 {"id":1,"card":{"last4":"4242","token":"tok_live_9"}}
   GET /wallet/b
   → 200 {"id":1,"card":{"last4":"4242"}}
   ```
   `plainToInstance` створює екземпляр зовнішнього класу, але тип вкладеного поля під час виконання невідомий (TypeScript-типи стерто), тож `card` лишається простим об'єктом, і `@Exclude()` класу `Card` не діє. `@Type(() => Card)` записує клас у метадані, і вкладений об'єкт стає екземпляром `Card`.

24. Результат:

   ```text
   GET /users/loose
   → 200 {"id":1,"email":"ann@example.com","passwordHash":"$scrypt$abc"}
   GET /users/strict
   → 200 {"id":1,"email":"ann@example.com"}
   GET /users/bot
   → 200 {"id":9,"email":"bot@example.com"}
   ```
   Без `excludeExtraneousValues` `plainToInstance` копіює всі поля значення, і клас `type` лише додає свої правила. З ним — лише позначені `@Expose()`. Це працює і для екземпляра іншого класу: `ServiceAccount` не є `UserSummary`, тож interceptor перетворює його через `plainToInstance` з тим самим `excludeExtraneousValues`, і `apiKey` відкинуто. Порівняйте з розділом 5, де без цієї опції поле чужого класу пройшло.

25. Результат:

   ```text
   GET /users/me
   → 200 {"data":{"id":1,"passwordHash":"$scrypt$abc"}}
   ```
   Interceptor'и вкладаються в порядку реєстрації: перший — зовнішній, і його `map` виконується **останнім**. Тож серіалізатор отримав уже `{ data: {...} }`: простий об'єкт, не `User`, і `plainToInstance(User, …)` скопіював невідоме поле `data` як є. Поміняйте провайдери місцями — обгортка стане зовнішньою, серіалізатор побачить сам об'єкт, і хеш зникне. Загальне правило: серіалізація — найближче до обробника.

26. Результат:

   ```text
   GET /orders/10
   X-User: ann
   → 200 {"id":10,"total":"49.90"}
   GET /orders/10
   X-User: sam
   → 200 {"id":10,"total":"49.90","customerEmail":"bob@example.com"}
   GET /orders/10
   X-User: ada
   → 200 {"id":10,"total":"49.90","customerEmail":"bob@example.com","marginCents":1830}
   ```
   Поле з групами видно, якщо в опціях є **хоч одна** з його груп. Групи з ролей зручні, але зв'язують ролі з полями відповіді напряму; гнучкіше обчислювати їх політикою («чи може бачити маржу») — тоді зміна правила не торкається класів відповіді ([authorization.md](authorization.md)).

27. Результат:

   ```text
   GET /doc
   → 200 {"title":"Plan","meta":{"author":"ann"}}
   ```
   `excludePrefixes` діє рекурсивно на всіх рівнях і для простих об'єктів теж, бо не потребує метаданих класу. Зручно для службових полів документних баз (`_id`, `_rev`) — але й небезпечно: клієнт, що чекав на `_id`, його не отримає. Якщо ідентифікатор потрібен, його перейменовують явно (`@Expose({ name: "id" })` або мапером).

28. Результат:

   ```text
   GET /customers/a
   → 200 {"id":1,"address":{}}
   GET /customers/b
   → 200 {"id":1,"address":{"city":"Lviv"}}
   ```
   `excludeExtraneousValues` діє на кожному рівні: вкладений клас без `@Expose()` на полях серіалізується в порожній об'єкт. Тож білий список вимагає `@Expose()` в усіх класах графа, а `@Type()` — на кожному вкладеному полі.

29. `@Exclude()` на окремих полях — чорний список: швидко додати, але кожне нове поле сутності за замовчуванням іде клієнту, тож він підходить лише для класів, що вже є DTO відповіді, а не сутностями. `@Exclude()` на класі з `@Expose()` на полях — білий список для конкретного класу: нове поле не вийде, доки його не позначать; підходить, коли сутність одночасно є класом відповіді. `strategy: "excludeAll"` у конструкторі глобального interceptor'а — білий список для всіх класів: найбезпечніше, але кожен клас відповіді мусить мати `@Expose()` на кожному полі, а забутий клас віддає `{}` (що одразу видно в тестах). Для нового проєкту, що тримає правила на класах, розумно взяти `excludeAll`; ще простіше — окремі класи чи схеми відповіді, тоді сутності взагалі не потрапляють у серіалізацію.

30. Результат:

   ```text
   GET /products
   → 200 [{"id":1,"name":"Dog bed"},{"id":2,"name":"Bowl"}]
   GET /products/1
   → 200 {"id":1,"name":"Dog bed","description":"Soft","stock":4}
   ```
   Схема класу діє на всі методи, схема методу її заміняє. Масив проходить через схему поелементно. Зайві поля (`costCents`, `supplier`) `z.object()` відкидає без помилки — схема описує, що **виходить**, а не вимагає, щоб на вході не було нічого зайвого.

31. Результат:

   ```text
   GET /tags
   → 500 {"statusCode":500,"message":"Internal server error"}
   GET /tags/fixed
   → 200 [{"id":1,"label":"new"}]
   [Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [ExceptionsHandler] Error: Serialization failed: Invalid input: expected array, received object
   ```
   Interceptor сам розкладає масив і перевіряє кожен елемент окремо, тож схема масиву отримує об'єкт і не проходить. Для «голого» масиву задають схему одного елемента; `z.array()` потрібен лише всередині обгортки (`{ items: z.array(tag) }`).

32. Результат:

   ```text
   GET /users/strict
   → 200 {"id":1,"email":"ann@example.com"}
   GET /users/loose
   → 200 {"id":1,"email":"ann@example.com","passwordHash":"$scrypt$abc"}
   GET /users/none
   → 200 {"id":1,"email":"ann@example.com","passwordHash":"$scrypt$abc"}
   ```
   Білим списком схему робить саме `z.object()`, що відкидає невідомі ключі. `z.looseObject()` (як і `.passthrough()` у старіших версіях Zod) перевіряє оголошені поля, а решту пропускає — для відповіді це той самий чорний список. Маршрут без схеми interceptor не змінює зовсім, навіть якщо підключений.

33. Результат:

   ```text
   GET /invoices/1
   → 200 {"id":1,"total":"49.90","paidAt":"2026-02-01T12:00:00.000Z"}
   GET /invoices/2
   → 500 {"statusCode":500,"message":"Internal server error"}
   [Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [ExceptionsHandler] Error: Serialization failed: Invalid input: expected string, received number, Invalid input: expected date, received string
   ```
   Невідповідність схемі відповіді — помилка сервера: клієнт отримує 500 без подробиць, а повний перелік проблем іде в лог. Так розбіжність між даними і контрактом помічають одразу, а не через тижні, коли мобільний застосунок упаде на `49.9` замість `"49.90"`. Типова причина — драйвер бази, що повертає дати рядками (SQLite) чи `numeric` рядками (PostgreSQL), а схема чекає інших типів.

34. Результат:

   ```text
   GET /orders
   → 200 [{"id":1,"total":"49.90","canCancel":true,"customer":"Ann Lee"},{"id":2,"total":"12.00","canCancel":false,"customer":"Bob Ray"}]
   ```
   Схема спершу перевіряє вхід (сутність), потім `transform` будує вихід — це мапер, вбудований у схему. Тип відповіді — `z.output<typeof order>`, тож і клієнтський код, і документація можуть брати його зі схеми.

35. Результат:

   ```text
   GET /users/1
   → 200 {"id":1}
   GET /health
   → 200 {"status":"ok","uptime":12}
   GET /version
   → 200 1.4.2
   ```
   Схема з конструктора діє там, де ні метод, ні клас не задали своєї. Мінімальна схема за замовчуванням («лише `id`») перетворює забуту схему на очевидно неповну відповідь, а не на витік. Рядок проходить без змін, бо interceptor обробляє лише об'єкти й масиви.

36. Результат:

   ```text
   GET /users/1
   → 200 {"id":1,"name":"Ann Lee","since":2024}
   ```
   Interceptor не залежить від бібліотеки: він викликає лише стандартний метод `~standard.validate()`, який реалізують Zod, Valibot, ArkType та інші. Тож бібліотеку обирають за смаком і розміром, а код Nest не змінюється. `v.object()` у Valibot теж відкидає невідомі ключі.

37. Результат:

   ```text
   GET /profiles/1
   → 200 {"id":1,"avatarUrl":null,"bio":""}
   GET /profiles/2
   → 200 {"id":2,"nickname":"bo","avatarUrl":"https://cdn.example.com/b.png","bio":"hi"}
   GET /profiles/3
   → 500 {"statusCode":500,"message":"Internal server error"}
   ```
   `optional()` дозволяє полю бути відсутнім (і воно відсутнє у відповіді), `nullable()` вимагає ключ, але дозволяє `null`, а `default()` підставляє значення, коли поля немає. У `/profiles/3` немає `avatarUrl` — `nullable()` не означає «можна не передавати», тож 500.

38. Схема — джерело правди, тип виводять з неї: `type UserResponse = z.output<typeof userResponse>` (для схем з `transform` важливий саме `output`, а для вхідних даних сервісу — `z.input`). Сервіс повертає `z.input<typeof userResponse>` або сутність, сумісну з ним, а контролер оголошує тип повернення `UserResponse`, хоча фактичне перетворення робить interceptor — тут є розрив: компілятор думає, що обробник повертає вже вихідну форму. Тому чистіше одне з двох: або обробник сам викликає `userResponse.parse(entity)` і повертає результат (тоді тип повернення чесний, а interceptor не потрібен), або обробник оголошує тип **входу** схеми, а тип виходу використовують лише клієнт і документація. Схеми зручно тримати поруч із контролером, експортувати типи для фронтенду (спільний пакет у монорепозиторії) і генерувати з них OpenAPI ([openapi.md](openapi.md)).

39. Результат:

   ```text
   GET /users/class
   → 200 {"id":1,"email":"ann@example.com","internalNote":"VIP"}
   GET /users/schema
   → 500 {"statusCode":500,"message":"Internal server error"}
   ```
   Обидва читають той самий `@SerializeOptions()`, але кожен — своє: класовий бере опції `class-transformer` (і ігнорує `schema`), схемний — лише `schema`. Класовий зареєстровано другим, тож він внутрішній і працює першим: прибирає `passwordHash`, а потім схема, якій це поле обов'язкове, падає з 500. Два механізми на одному маршруті суперечать один одному; у проєкті обирають один.

40. Результат:

   ```text
   GET /users/register
   → 409 {"message":"Email already registered","existing":{"id":1,"email":"ann@example.com","passwordHash":"$scrypt$abc"}}
   GET /users/register-safe
   → 409 {"message":"Email already registered","errorCode":"email_taken"}
   ```
   Interceptor серіалізує лише успішний результат; тіло винятку формує фільтр винятків через звичайний `JSON.stringify`, і `@Exclude()` там не діє. До того ж такий виняток розкриває, що email зареєстрований (перелік користувачів). У тіла помилок кладуть повідомлення і машинний код, а не записи ([exception-filters.md](exception-filters.md)).

41. Результат:

   ```text
   GET /manual
   → 200 {"id":1,"passwordHash":"$scrypt$abc"}
   GET /passthrough
   → 200 {"id":1}
   ```
   З `@Res()` обробник сам відправляє відповідь, і Nest не отримує значення для interceptor'ів. `passthrough: true` дає доступ до об'єкта відповіді для заголовків і кук, але тіло, як і раніше, повертається з обробника й проходить серіалізацію ([controllers.md](controllers.md)).

42. Результат:

   ```text
   GET /posts/entity
   → 500 {"statusCode":500,"message":"Internal server error"}
   GET /posts/mapped
   → 200 {"id":10,"title":"Hello","author":{"id":1,"name":"Ann"}}
   [Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [ExceptionsHandler] RangeError: Maximum call stack size exceeded
   ```
   `post → author → posts → post → …` — цикл, і рекурсивний обхід `class-transformer` переповнює стек. Без interceptor'а `JSON.stringify` впав би так само, лише з іншим повідомленням. ORM охоче створюють такі графи (зв'язки в обидва боки), тож відповідь з вкладеними сутностями будують мапером, що сам вирішує глибину: у пості — короткий автор без його постів.

43. Результат:

   ```text
   GET /export/users
   → 200 {"id":1,"email":"ann@example.com"}
   {"id":2,"email":"bob@example.com"}
   ```
   Обробник, що повертає async-генератор, стримить відповідь як NDJSON — рядок JSON на об'єкт. Interceptor серіалізації бачить потік, а не значення, тож Nest 12 загортає його і серіалізує **кожен** об'єкт окремо, коли той з'являється. Так великий експорт не збирається в пам'яті і все одно проходить через правила `@Exclude()` ([http-features.md](http-features.md)).

44. Один з розв'язків:

   ```ts
   import { Controller, Get, Module, NotFoundException, Param, ParseIntPipe } from "@nestjs/common";
   
   interface OrderEntity {
     id: number;
     status: "paid" | "shipped";
     totalCents: number;
     placedAt: Date;
     internalNote: string;
     customer: { id: number; name: string; email: string; passwordHash: string };
     items: { sku: string; qty: number; priceCents: number; costCents: number }[];
   }
   
   interface OrderItemResponse {
     sku: string;
     qty: number;
     lineTotal: string;
   }
   
   interface OrderResponse {
     id: number;
     status: OrderEntity["status"];
     total: string;
     placedAt: string;
     customer: { id: number; name: string };
     items: OrderItemResponse[];
   }
   
   const money = (cents: number) => (cents / 100).toFixed(2);
   
   const toOrderResponse = (o: OrderEntity): OrderResponse => ({
     id: o.id,
     status: o.status,
     total: money(o.totalCents),
     placedAt: o.placedAt.toISOString(),
     customer: { id: o.customer.id, name: o.customer.name },
     items: o.items.map((i) => ({ sku: i.sku, qty: i.qty, lineTotal: money(i.priceCents * i.qty) })),
   });
   
   const orders: OrderEntity[] = [
     {
       id: 7,
       status: "paid",
       totalCents: 6190,
       placedAt: new Date("2026-03-10T08:15:00Z"),
       internalNote: "call before delivery",
       customer: { id: 1, name: "Ann", email: "ann@example.com", passwordHash: "$scrypt$abc" },
       items: [
         { sku: "BED-01", qty: 1, priceCents: 4990, costCents: 2100 },
         { sku: "BOWL-02", qty: 2, priceCents: 600, costCents: 150 },
       ],
     },
   ];
   
   @Controller("orders")
   class OrdersController {
     @Get(":id")
     get(@Param("id", ParseIntPipe) id: number): OrderResponse {
       const order = orders.find((o) => o.id === id);
       if (!order) {
         throw new NotFoundException(`Order ${id} not found`);
       }
       return toOrderResponse(order);
     }
   }
   
   @Module({ controllers: [OrdersController] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /orders/7
   → 200 {"id":7,"status":"paid","total":"61.90","placedAt":"2026-03-10T08:15:00.000Z","customer":{"id":1,"name":"Ann"},"items":[{"sku":"BED-01","qty":1,"lineTotal":"49.90"},{"sku":"BOWL-02","qty":2,"lineTotal":"12.00"}]}
   GET /orders/8
   → 404 {"message":"Order 8 not found","error":"Not Found","statusCode":404}
   ```

45. Один з розв'язків:

   ```ts
   import { Controller, Get, Module, ParseIntPipe, Query, SerializeOptions, StandardSchemaSerializerInterceptor, UseInterceptors } from "@nestjs/common";
   import { z } from "zod";
   
   const product = z
     .object({ id: z.number(), name: z.string(), priceCents: z.number().int() })
     .transform((p) => ({ id: p.id, name: p.name, price: (p.priceCents / 100).toFixed(2) }));
   
   const productPage = z.object({
     items: z.array(product),
     total: z.number(),
     page: z.number(),
   });
   
   const rows = [
     { id: 1, name: "Bed", priceCents: 4990, costCents: 2100, supplier: "Acme" },
     { id: 2, name: "Bowl", priceCents: 600, costCents: 150, supplier: "Acme" },
     { id: 3, name: "Leash", priceCents: 1299, costCents: 400, supplier: "Globex" },
   ];
   
   @Controller("products")
   @UseInterceptors(StandardSchemaSerializerInterceptor)
   class ProductsController {
     @Get()
     @SerializeOptions({ schema: productPage })
     list(@Query("page", ParseIntPipe) page: number) {
       const size = 2;
       return { items: rows.slice((page - 1) * size, page * size), total: rows.length, page };
     }
   }
   
   @Module({ controllers: [ProductsController] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /products?page=1
   → 200 {"items":[{"id":1,"name":"Bed","price":"49.90"},{"id":2,"name":"Bowl","price":"6.00"}],"total":3,"page":1}
   GET /products?page=2
   → 200 {"items":[{"id":3,"name":"Leash","price":"12.99"}],"total":3,"page":2}
   ```

46. Один з розв'язків:

   ```ts
   import { applyDecorators, Controller, Get, Module, SerializeOptions, StandardSchemaSerializerInterceptor, UseInterceptors } from "@nestjs/common";
   import type { StandardSchemaV1 } from "@standard-schema/spec";
   import { z } from "zod";
   
   const ResponseSchema = (schema: StandardSchemaV1) => applyDecorators(UseInterceptors(StandardSchemaSerializerInterceptor), SerializeOptions({ schema }));
   
   const me = z.object({ id: z.number(), email: z.string() });
   const row = { id: 1, email: "ann@example.com", passwordHash: "$scrypt$abc" };
   
   @Controller()
   class AppController {
     @Get("me")
     @ResponseSchema(me)
     getMe() {
       return row;
     }
   
     @Get("plain")
     plain() {
       return row;
     }
   }
   
   @Module({ controllers: [AppController] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /me
   → 200 {"id":1,"email":"ann@example.com"}
   GET /plain
   → 200 {"id":1,"email":"ann@example.com","passwordHash":"$scrypt$abc"}
   ```

47. Один з розв'язків:

   ```ts
   import { Controller, Get, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   
   const findForbiddenKeys = (value: unknown, forbidden: Set<string>, path = "$"): string[] => {
     if (Array.isArray(value)) {
       return value.flatMap((item, i) => findForbiddenKeys(item, forbidden, `${path}[${i}]`));
     }
     if (value && typeof value === "object") {
       return Object.entries(value).flatMap(([key, child]) => [...(forbidden.has(key) ? [`${path}.${key}`] : []), ...findForbiddenKeys(child, forbidden, `${path}.${key}`)]);
     }
     return [];
   };
   
   @Controller()
   class AppController {
     @Get("me")
     me() {
       return { id: 1, email: "ann@example.com" };
     }
   
     @Get("orders")
     orders() {
       return { items: [{ id: 1, customer: { id: 1 } }, { id: 2, customer: { id: 2, passwordHash: "$scrypt$x" } }] };
     }
   
     @Get("products")
     products() {
       return [{ id: 1, name: "Bed", costCents: 2100 }];
     }
   }
   
   @Module({ controllers: [AppController] })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule, { logger: false });
   await app.listen(0);
   const url = await app.getUrl();
   const forbidden = new Set(["passwordHash", "apiKey", "costCents"]);
   for (const path of ["/me", "/orders", "/products"]) {
     const body = await (await fetch(url + path)).json();
     console.log(path, findForbiddenKeys(body, forbidden));
   }
   await app.close();
   ```

48. Додавати поля можна завжди — клієнти мають ігнорувати невідомі ключі (це варто записати в контракт). Прибирати, перейменовувати чи змінювати тип поля (`total: number` → `total: string`) — це ламаюча зміна: для неї вводять нову версію (`/v2/orders` або заголовок, [http-features.md](http-features.md)), а стара версія продовжує віддавати старе поле, доки аналітика не покаже, що старих клієнтів майже немає. Технічно версії — окремі мапери чи схеми, а не `if` у одному маперові; спільну частину виносять у функцію. Поле, що зникає, спершу позначають застарілим у документації (`deprecated: true` в OpenAPI), відстежують, хто його ще читає, і лише потім прибирають. Контрактні тести (знімок відповіді кожної версії) не дадуть змінити форму випадково.

49. `classToPlain` для кожного об'єкта обходить усі його ключі, для кожного шукає метадані декораторів класу (з урахуванням груп, версій, префіксів), перевіряє тип значення і рекурсивно спускається у вкладені об'єкти — це робота інтерпретатора правил на кожному полі кожного запису, тоді як мапер — кілька присвоєнь, які рушій JavaScript оптимізує. Що робити: не віддавати 10 000 записів однією відповіддю (пагінація, або потік NDJSON, де серіалізація розподілена в часі); на гарячих маршрутах замінити декоратори мапером чи схемою; вибирати з бази лише потрібні колонки, щоб серіалізатору не було чого відкидати. Рішення ухвалюють за вимірюванням на реальних даних (профілювання), а не наперед.

50. Кілька незалежних шарів. У базі: колонка з `select: false` у TypeORM, тож звичайні запити її не завантажують, а код входу просить її явно ([database-typeorm.md](database-typeorm.md)). У типах: сервіси повертають DTO відповіді чи схемні типи, а не сутності; правило лінтера чи рев'ю забороняє повертати класи з `entities/` з контролерів. У рантаймі: глобальний серіалізатор з білим списком (`excludeAll` чи схема за замовчуванням), щоб забутий маршрут віддав мінімум. У тестах: e2e-перевірка, що рекурсивно шукає заборонені ключі в усіх відповідях тестового набору, і знімки відповідей. І окремо — тіла винятків і логи, які серіалізація не покриває: у них ніколи не кладуть сутності.
