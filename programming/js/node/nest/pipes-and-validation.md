# NestJS: pipes і валідація

Усе, що приходить ззовні — тіло запиту, параметри шляху, query-рядок, повідомлення з черги, — недовірені дані. Параметри шляху завжди рядки, тіло — довільний JSON, і жоден тип TypeScript у сигнатурі обробника не гарантує, що там справді `number` чи коректний email. **Pipe** — клас, який Nest викликає безпосередньо перед обробником для кожного аргументу. Pipe робить одне з двох: **перетворює** значення (рядок `"42"` → число `42`) або **перевіряє** його і кидає виняток, якщо воно неправильне. Якщо pipe кинув виняток, обробник не виконується, а клієнт отримує 400.

Для об'єктів Nest має два підходи: `ValidationPipe` з класами-DTO і декораторами `class-validator`, і `StandardSchemaValidationPipe` (з v12) для схем Zod, Valibot, ArkType. Знати обидва — обов'язково: перший трапляється в більшості чинних проєктів, другий стає новим стандартом.

Пов'язані нотатки: [NestJS — зміст](NestJS%20—%20зміст.md), [controllers.md](controllers.md), [middleware.md](middleware.md), [guards.md](guards.md), [exception-filters.md](exception-filters.md), [request-lifecycle.md](request-lifecycle.md), [custom-decorators-and-execution-context.md](custom-decorators-and-execution-context.md), [serialization.md](serialization.md).

Під прикладами стоїть блок результатів: `▶` — вивід у консоль, `GET /path` і `→ 200 …` — запит і відповідь, `💥` — виняток, `✗ рядок N, TSxxxx` — помилка компіляції TypeScript.

---

## 1. Навіщо pipes

Без pipe обробник отримує те, що прийшло, а тип у сигнатурі — лише обіцянка:

```ts
import { Body, Controller, Get, Module, Param, Post } from "@nestjs/common";

@Controller("items")
class ItemsController {
  @Get(":id")
  findOne(@Param("id") id: number) {
    return { id, type: typeof id, next: id + 1 };
  }

  @Post()
  create(@Body() body: { price: number }) {
    return { total: body.price * 2 };
  }
}

@Module({ controllers: [ItemsController] })
class AppModule {}
```

```text
GET /items/41
→ 200 {"id":"41","type":"string","next":"411"}
POST /items {"price":"oops"}
→ 201 {"total":null}
```

`id` — рядок, і `id + 1` дає конкатенацію; `price` — рядок, і множення дає `null` у JSON (`NaN`). TypeScript тут безсилий: типи стираються під час компіляції. Pipes закривають цю діру.

## 2. Вбудовані pipes для окремих значень

Pipe передають другим аргументом декоратора параметра — класом (Nest створить екземпляр з DI) або готовим екземпляром (щоб передати опції):

```ts
import { Controller, DefaultValuePipe, Get, Module, Param, ParseBoolPipe, ParseEnumPipe, ParseFloatPipe, ParseIntPipe, ParseUUIDPipe, Query } from "@nestjs/common";

enum Sort {
  Asc = "asc",
  Desc = "desc",
}

@Controller("products")
class ProductsController {
  @Get()
  list(
    @Query("page", new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query("inStock", new DefaultValuePipe(false), ParseBoolPipe) inStock: boolean,
    @Query("sort", new DefaultValuePipe(Sort.Asc), new ParseEnumPipe(Sort)) sort: Sort,
    @Query("minPrice", new ParseFloatPipe({ optional: true })) minPrice?: number,
  ) {
    return { page, inStock, sort, minPrice: minPrice ?? null };
  }

  @Get(":id")
  findOne(@Param("id", ParseUUIDPipe) id: string) {
    return { id };
  }
}

@Module({ controllers: [ProductsController] })
class AppModule {}
```

```text
GET /products
→ 200 {"page":1,"inStock":false,"sort":"asc","minPrice":null}
GET /products?page=3&inStock=true&sort=desc&minPrice=9.5
→ 200 {"page":3,"inStock":true,"sort":"desc","minPrice":9.5}
GET /products?page=abc
→ 400 {"message":"Validation failed (numeric string is expected)","error":"Bad Request","statusCode":400}
GET /products?sort=random
→ 400 {"message":"Validation failed (enum string is expected)","error":"Bad Request","statusCode":400}
GET /products?inStock=yes
→ 400 {"message":"Validation failed (boolean string is expected)","error":"Bad Request","statusCode":400}
GET /products/3f2b8c1e-8d4a-4c3b-9a1e-2f6d7c8b9a0e
→ 200 {"id":"3f2b8c1e-8d4a-4c3b-9a1e-2f6d7c8b9a0e"}
GET /products/42
→ 400 {"message":"Validation failed (uuid is expected)","error":"Bad Request","statusCode":400}
```

Що варто запам'ятати:

| Pipe | Перетворює / перевіряє | Нюанси |
|---|---|---|
| `ParseIntPipe` | ціле число | `"3.5"` і `"12abc"` відхиляються |
| `ParseFloatPipe` | дійсне число | |
| `ParseBoolPipe` | лише `"true"`/`"false"` (і `true`/`false`) | `"yes"`, `"1"` — помилка |
| `ParseUUIDPipe` | UUID; опція `version` | значення лишається рядком |
| `ParseEnumPipe` | значення з enum | потрібен екземпляр: `new ParseEnumPipe(Sort)` |
| `ParseArrayPipe` | масив; `items`, `separator` | для query `?ids=1,2,3` |
| `ParseDatePipe` | рядок → `Date` | |
| `DefaultValuePipe` | підставляє значення, якщо `undefined`/`null` | ставиться **перед** `Parse*` |

Усі `Parse*` за замовчуванням вимагають значення: відсутній параметр — помилка. Варіанти: `DefaultValuePipe` перед ними або опція `optional: true` (тоді `undefined` пропускається). Інші корисні опції: `errorHttpStatusCode` (наприклад, `HttpStatus.NOT_ACCEPTABLE`) і `exceptionFactory`.

## 3. Як написати власний pipe

Pipe — клас з `@Injectable()`, що реалізує `PipeTransform<T, R>` і метод `transform(value, metadata)`. Що повернув `transform` — те й отримає обробник:

```ts
import { ArgumentMetadata, BadRequestException, Body, Controller, Injectable, Module, Param, PipeTransform, Post, Query } from "@nestjs/common";

@Injectable()
class TrimPipe implements PipeTransform<unknown, unknown> {
  transform(value: unknown, metadata: ArgumentMetadata) {
    console.log("TrimPipe", { type: metadata.type, data: metadata.data, metatype: metadata.metatype?.name });
    if (typeof value === "string") return value.trim();
    if (value && typeof value === "object") {
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, typeof v === "string" ? v.trim() : v]));
    }
    return value;
  }
}

@Injectable()
class SlugPipe implements PipeTransform<string, string> {
  transform(value: string) {
    if (!/^[a-z0-9-]+$/.test(value)) throw new BadRequestException(`"${value}" is not a valid slug`);
    return value;
  }
}

class CreatePostDto {
  title: string;
}

@Controller("posts")
class PostsController {
  @Post(":slug")
  create(@Param("slug", SlugPipe) slug: string, @Body(TrimPipe) body: CreatePostDto, @Query("tag", TrimPipe) tag?: string) {
    return { slug, title: body.title, tag };
  }
}

@Module({ controllers: [PostsController] })
class AppModule {}
```

```text
POST /posts/hello-world?tag=%20news%20 {"title":"   Hello   "}
▶ TrimPipe { type: 'query', data: 'tag', metatype: 'String' }
▶ TrimPipe { type: 'body', data: undefined, metatype: 'CreatePostDto' }
→ 201 {"slug":"hello-world","title":"Hello","tag":"news"}
POST /posts/Hello_World {"title":"x"}
▶ TrimPipe { type: 'query', data: 'tag', metatype: 'String' }
▶ TrimPipe { type: 'body', data: undefined, metatype: 'CreatePostDto' }
→ 400 {"message":"\"Hello_World\" is not a valid slug","error":"Bad Request","statusCode":400}
```

`ArgumentMetadata`:

| Поле | Значення |
|---|---|
| `type` | `"body"`, `"query"`, `"param"` або `"custom"` (власні декоратори) |
| `data` | рядок з декоратора: `@Body("title")` → `"title"`, `@Body()` → `undefined` |
| `metatype` | клас з типу параметра (`CreatePostDto`, `String`); для інтерфейсів і типів-літералів — `Object`, без типу — `undefined` |
| `schema` | схема з `@Body({ schema })` (v12, для `StandardSchemaValidationPipe`) |

`metatype` — ключ до `ValidationPipe`: саме так він дізнається, який клас-DTO перевіряти. Звідси два підводні камені: DTO має бути **класом** (інтерфейс зникає) і імпортуватися **не** через `import type` (такий імпорт стирається, і метаданих не буде).

### Асинхронний pipe з DI: завантажити сутність

Pipe може бути асинхронним і інжектити сервіси. Класичний приклад — перетворити `id` з URL на сутність або повернути 404:

```ts
import { Controller, Get, Injectable, Module, NotFoundException, Param, ParseIntPipe, PipeTransform } from "@nestjs/common";

interface User {
  id: number;
  name: string;
}

@Injectable()
class UsersRepository {
  private readonly users: User[] = [{ id: 1, name: "Ann" }];
  async findById(id: number) {
    return this.users.find((u) => u.id === id);
  }
}

@Injectable()
class UserByIdPipe implements PipeTransform<number, Promise<User>> {
  constructor(private readonly users: UsersRepository) {}
  async transform(id: number) {
    const user = await this.users.findById(id);
    if (!user) throw new NotFoundException(`User ${id} not found`);
    return user;
  }
}

@Controller("users")
class UsersController {
  @Get(":id")
  findOne(@Param("id", ParseIntPipe, UserByIdPipe) user: User) {
    return user;
  }
}

@Module({ controllers: [UsersController], providers: [UsersRepository] })
class AppModule {}
```

```text
GET /users/1
→ 200 {"id":1,"name":"Ann"}
GET /users/2
→ 404 {"message":"User 2 not found","error":"Not Found","statusCode":404}
GET /users/abc
→ 400 {"message":"Validation failed (numeric string is expected)","error":"Bad Request","statusCode":400}
```

Кілька pipes на одному параметрі виконуються **зліва направо**, і кожен отримує результат попереднього: `ParseIntPipe` дає число, `UserByIdPipe` перетворює його на користувача.

У прикладі з `TrimPipe` видно ще одне: навіть коли `SlugPipe` відхилив запит, `TrimPipe` для інших параметрів усе одно відпрацював — параметри обробляються паралельно. Тому pipes не повинні мати побічних ефектів (запис у базу, відправку листа).

## 4. Рівні прив'язки

| Рівень | Як | Хто бачить DI |
|---|---|---|
| параметр | `@Param("id", ParseIntPipe)` | так, якщо передано клас |
| метод | `@UsePipes(X)` над обробником | так, якщо клас |
| контролер | `@UsePipes(X)` над класом | так, якщо клас |
| глобальний | `app.useGlobalPipes(new X())` | ні (екземпляр створено вручну) |
| глобальний з DI | `{ provide: APP_PIPE, useClass: X }` у будь-якому модулі | так |

Pipes з `@UsePipes` і глобальні застосовуються до **кожного** параметра обробника. Порядок для одного параметра: глобальні → контролера → методу → параметра. Різні параметри Nest обробляє одночасно (через `Promise.all`), тому виклики для `a` і `b` перемежовуються, і покладатися на порядок **між** параметрами не можна:

```ts
import { ArgumentMetadata, Controller, Get, Injectable, Module, PipeTransform, Query, UsePipes } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

function tracePipe(name: string) {
  @Injectable()
  class TracePipe implements PipeTransform {
    transform(value: unknown, metadata: ArgumentMetadata) {
      console.log(`${name} -> ${metadata.data}`);
      return value;
    }
  }
  return TracePipe;
}

@Controller()
@UsePipes(tracePipe("controller"))
class AppController {
  @Get()
  @UsePipes(tracePipe("method"))
  get(@Query("a", tracePipe("param a")) a: string, @Query("b") b: string) {
    return { a, b };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.useGlobalPipes(new (tracePipe("global"))());
await app.listen(3000);
```

```text
GET /?a=1&b=2
▶ global -> b
▶ global -> a
▶ controller -> b
▶ controller -> a
▶ method -> b
▶ method -> a
▶ param a -> a
→ 200 {"a":"1","b":"2"}
```

## 5. `ValidationPipe` і `class-validator`

Вбудований `ValidationPipe` (з `@nestjs/common`, потребує пакетів `class-validator` і `class-transformer`) бере `metatype` параметра, перетворює простий об'єкт на екземпляр класу (`plainToInstance`) і запускає перевірки з декораторів:

```ts
import { Body, Controller, Module, Post, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { IsEmail, IsInt, IsOptional, IsString, Length, Max, Min } from "class-validator";

class CreateUserDto {
  @IsEmail()
  email: string;

  @IsString()
  @Length(8, 64)
  password: string;

  @IsOptional()
  @IsInt()
  @Min(13)
  @Max(120)
  age?: number;
}

@Controller("users")
class UsersController {
  @Post()
  create(@Body() dto: CreateUserDto) {
    return { created: dto.email, isInstance: dto instanceof CreateUserDto };
  }
}

@Module({ controllers: [UsersController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.useGlobalPipes(new ValidationPipe());
await app.listen(3000);
```

```text
POST /users {"email":"ann@example.com","password":"supersecret"}
→ 201 {"created":"ann@example.com","isInstance":false}
POST /users {"email":"not-an-email","password":"123","age":7}
→ 400 {"message":["email must be an email","password must be longer than or equal to 8 characters","age must not be less than 13"],"error":"Bad Request","statusCode":400}
POST /users {"email":"ann@example.com","password":"supersecret","age":"30"}
→ 400 {"message":["age must not be greater than 120","age must not be less than 13","age must be an integer number"],"error":"Bad Request","statusCode":400}
```

Зверніть увагу на останній запит: `"30"` — рядок, а `@IsInt()` рядки не приймає. Без опції `transform` обробник отримує вихідний об'єкт (не екземпляр класу) — `isInstance: false`.

Найчастіші декоратори:

| Група | Декоратори |
|---|---|
| наявність | `@IsDefined()`, `@IsOptional()`, `@IsNotEmpty()`, `@IsEmpty()` |
| типи | `@IsString()`, `@IsInt()`, `@IsNumber()`, `@IsBoolean()`, `@IsDate()`, `@IsArray()`, `@IsObject()`, `@IsEnum(E)` |
| рядки | `@Length(min, max)`, `@MinLength()`, `@MaxLength()`, `@Matches(/re/)`, `@IsEmail()`, `@IsUrl()`, `@IsUUID()`, `@IsISO8601()` |
| числа | `@Min()`, `@Max()`, `@IsPositive()` |
| масиви | `@ArrayMinSize()`, `@ArrayMaxSize()`, `@ArrayUnique()`, `{ each: true }` у будь-якому декораторі |
| вкладені | `@ValidateNested()` + `@Type(() => Class)` з `class-transformer` |
| умовні | `@ValidateIf((obj, value) => …)` |

Будь-який декоратор приймає `{ message: "..." }` для власного тексту і `{ groups: [...] }` для груп.

### `whitelist` і `forbidNonWhitelisted`: захист від зайвих полів

Без додаткових опцій зайві поля тіла проходять у обробник. Якщо далі тіло потрапляє в базу (`repository.save(dto)`), клієнт може записати те, що не мав права: `isAdmin`, `balance`. Тому в реальних проєктах `whitelist` вмикають завжди:

```ts
import { Body, Controller, Module, Post, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { IsString } from "class-validator";

class UpdateProfileDto {
  @IsString()
  displayName: string;
}

@Controller("profile")
class ProfileController {
  @Post()
  update(@Body() dto: UpdateProfileDto) {
    return dto;
  }
}

@Module({ controllers: [ProfileController] })
class AppModule {}

for (const options of [{}, { whitelist: true }, { whitelist: true, forbidNonWhitelisted: true }]) {
  const app = await NestFactory.create(AppModule);
  app.useGlobalPipes(new ValidationPipe(options));
  await app.listen(3000);
}
```

```text
POST /profile {"displayName":"Ann","isAdmin":true}
→ 201 {"displayName":"Ann","isAdmin":true}
POST /profile {"displayName":"Ann","isAdmin":true}
→ 201 {"displayName":"Ann"}
POST /profile {"displayName":"Ann","isAdmin":true}
→ 400 {"message":["property isAdmin should not exist"],"error":"Bad Request","statusCode":400}
```

Тут три застосунки по черзі обробляють той самий запит: без опцій `isAdmin` пройшов; з `whitelist` — тихо прибраний; з `forbidNonWhitelisted` — помилка 400 з назвою поля.

### `transform`: екземпляри класів і перетворення типів

З `transform: true` обробник отримує **екземпляр** DTO (працюють методи і `instanceof`), а параметри шляху і query перетворюються за типом у сигнатурі:

```ts
import { Body, Controller, Get, Module, Param, Post, Query, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Type } from "class-transformer";
import { IsInt, IsOptional, IsString, Min } from "class-validator";

class ListQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @IsOptional()
  @IsString()
  search?: string;
}

class CreateOrderDto {
  @IsString()
  product: string;

  @IsInt()
  quantity: number;

  summary() {
    return `${this.quantity} x ${this.product}`;
  }
}

@Controller("orders")
class OrdersController {
  @Get()
  list(@Query() query: ListQuery) {
    return { page: query.page, type: typeof query.page, search: query.search ?? null };
  }

  @Get(":id")
  findOne(@Param("id") id: number) {
    return { id, type: typeof id };
  }

  @Post()
  create(@Body() dto: CreateOrderDto) {
    return { summary: dto.summary() };
  }
}

@Module({ controllers: [OrdersController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));
await app.listen(3000);
```

```text
GET /orders
→ 200 {"page":1,"type":"number","search":null}
GET /orders?page=3&search=lamp
→ 200 {"page":3,"type":"number","search":"lamp"}
GET /orders?page=0
→ 400 {"message":["page must not be less than 1"],"error":"Bad Request","statusCode":400}
GET /orders/15
→ 200 {"id":15,"type":"number"}
POST /orders {"product":"lamp","quantity":2}
→ 201 {"summary":"2 x lamp"}
```

Два різні механізми:

- для параметрів-примітивів (`@Param("id") id: number`) з `transform: true` Nest сам перетворює рядок за `metatype` (`Number`, `Boolean`);
- для полів DTO перетворення робить `class-transformer`: `@Type(() => Number)` на полі або глобально `transformOptions: { enableImplicitConversion: true }` (перетворює за типами полів; зручно, але `"false"` стає `true`, бо `Boolean("false")`).

Значення за замовчуванням у полі класу (`page = 1`) працює, бо `plainToInstance` створює екземпляр через конструктор.

### Вкладені об'єкти і масиви

`class-validator` не заходить у вкладені об'єкти сам. Потрібні `@ValidateNested()` і `@Type()` — інакше вкладений об'єкт лишається простим і його декоратори не перевіряються:

```ts
import { Body, Controller, Module, Post, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Type } from "class-transformer";
import { ArrayMinSize, IsInt, IsPositive, IsString, ValidateNested } from "class-validator";

class OrderItemDto {
  @IsString()
  sku: string;

  @IsInt()
  @IsPositive()
  quantity: number;
}

class AddressDto {
  @IsString()
  city: string;
}

class CreateOrderDto {
  @ValidateNested()
  @Type(() => AddressDto)
  address: AddressDto;

  @ValidateNested({ each: true })
  @ArrayMinSize(1)
  @Type(() => OrderItemDto)
  items: OrderItemDto[];
}

@Controller("orders")
class OrdersController {
  @Post()
  create(@Body() dto: CreateOrderDto) {
    return { ok: true, items: dto.items.length };
  }
}

@Module({ controllers: [OrdersController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.useGlobalPipes(new ValidationPipe({ whitelist: true }));
await app.listen(3000);
```

```text
POST /orders {"address":{"city":"Kyiv"},"items":[{"sku":"A1","quantity":2}]}
→ 201 {"ok":true,"items":1}
POST /orders {"address":{"city":5},"items":[{"sku":"A1","quantity":0},{"quantity":1}]}
→ 400 {"message":["address.city must be a string","items.0.quantity must be a positive number","items.1.sku must be a string"],"error":"Bad Request","statusCode":400}
POST /orders {"address":{"city":"Kyiv"},"items":[]}
→ 400 {"message":["items must contain at least 1 elements"],"error":"Bad Request","statusCode":400}
```

Масив як тіло цілком (`@Body() dtos: CreateUserDto[]`) `ValidationPipe` не перевіряє: TypeScript передає як `metatype` просто `Array`. Для цього — `ParseArrayPipe` або клас-обгортка з полем-масивом:

```ts
import { Body, Controller, Get, Module, ParseArrayPipe, Post, Query } from "@nestjs/common";
import { IsEmail } from "class-validator";

class InviteDto {
  @IsEmail()
  email: string;
}

@Controller("invites")
class InvitesController {
  @Post("bulk")
  bulk(@Body(new ParseArrayPipe({ items: InviteDto, whitelist: true })) invites: InviteDto[]) {
    return { count: invites.length };
  }

  @Get()
  byIds(@Query("ids", new ParseArrayPipe({ items: Number, separator: "," })) ids: number[]) {
    return { ids };
  }
}

@Module({ controllers: [InvitesController] })
class AppModule {}
```

```text
POST /invites/bulk [{"email":"a@example.com"},{"email":"b@example.com"}]
→ 201 {"count":2}
POST /invites/bulk [{"email":"a@example.com"},{"email":"nope"}]
→ 400 {"message":["email must be an email"],"error":"Bad Request","statusCode":400}
GET /invites?ids=1,2,3
→ 200 {"ids":[1,2,3]}
GET /invites?ids=1,x
→ 400 {"message":"[1] item must be a number","error":"Bad Request","statusCode":400}
```

### `@IsOptional()` пропускає і `null`

Пастка, через яку `null` потрапляє в базу: `@IsOptional()` вимикає решту перевірок поля, коли воно `undefined` **або `null`**:

```ts
import { Body, Controller, Module, Patch, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { IsOptional, IsString, ValidateIf } from "class-validator";

class UpdateTitleDto {
  @IsOptional()
  @IsString()
  title?: string;

  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  subtitle?: string;
}

@Controller("articles")
class ArticlesController {
  @Patch()
  update(@Body() dto: UpdateTitleDto) {
    return dto;
  }
}

@Module({ controllers: [ArticlesController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.useGlobalPipes(new ValidationPipe());
await app.listen(3000);
```

```text
PATCH /articles {"title":null}
→ 200 {"title":null}
PATCH /articles {"subtitle":null}
→ 400 {"message":["subtitle must be a string"],"error":"Bad Request","statusCode":400}
PATCH /articles {}
→ 200 {}
```

### Формат помилок і `exceptionFactory`

За замовчуванням `message` — масив рядків. Опція `errorFormat: "grouped"` групує повідомлення за шляхом поля, а `exceptionFactory` дає повний контроль над винятком (наприклад, 422 і власна структура для фронтенду):

```ts
import { Body, Controller, Module, Post, UnprocessableEntityException, ValidationError, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { IsEmail, IsString, MinLength } from "class-validator";

class SignUpDto {
  @IsEmail({}, { message: "Email is invalid" })
  email: string;

  @IsString()
  @MinLength(8, { message: "Password must have at least 8 characters" })
  password: string;
}

@Controller()
class AuthController {
  @Post("signup")
  signUp(@Body() dto: SignUpDto) {
    return dto;
  }
}

@Module({ controllers: [AuthController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.useGlobalPipes(
  new ValidationPipe({
    exceptionFactory: (errors: ValidationError[]) =>
      new UnprocessableEntityException({
        message: "Validation failed",
        errors: errors.map((e) => ({ field: e.property, messages: Object.values(e.constraints ?? {}) })),
      }),
  }),
);
await app.listen(3000);
```

```text
POST /signup {"email":"x","password":"short"}
→ 422 {"message":"Validation failed","errors":[{"field":"email","messages":["Email is invalid"]},{"field":"password","messages":["Password must have at least 8 characters"]}]}
```

Для продакшену, де деталі не треба показувати, є `disableErrorMessages: true`.

### Глобальний pipe через `APP_PIPE`

`app.useGlobalPipes()` не має доступу до DI і не працює в e2e-тестах, де застосунок створюють з модуля без `main.ts`. Тому глобальну валідацію часто реєструють провайдером:

```ts
@Module({
  providers: [{ provide: APP_PIPE, useValue: new ValidationPipe({ whitelist: true, transform: true }) }],
})
export class AppModule {}
```

## 6. Mapped types: варіанти DTO без копіювання

Пакет `@nestjs/mapped-types` будує нові DTO-класи з наявних **разом із декораторами валідації**:

```ts
import { Body, Controller, Module, Patch, Post, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { IntersectionType, OmitType, PartialType, PickType } from "@nestjs/mapped-types";
import { IsEmail, IsIn, IsString, MinLength } from "class-validator";

class CreateUserDto {
  @IsEmail()
  email: string;

  @IsString()
  @MinLength(8)
  password: string;

  @IsString()
  name: string;
}

class RoleDto {
  @IsIn(["admin", "editor"])
  role: string;
}

class UpdateUserDto extends PartialType(OmitType(CreateUserDto, ["password"] as const)) {}
class ChangePasswordDto extends PickType(CreateUserDto, ["password"] as const) {}
class CreateAdminDto extends IntersectionType(CreateUserDto, RoleDto) {}

@Controller("users")
class UsersController {
  @Patch()
  update(@Body() dto: UpdateUserDto) {
    return dto;
  }
  @Post("password")
  password(@Body() dto: ChangePasswordDto) {
    return { ok: true };
  }
  @Post("admins")
  admin(@Body() dto: CreateAdminDto) {
    return { ok: true, role: dto.role };
  }
}

@Module({ controllers: [UsersController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
await app.listen(3000);
```

```text
PATCH /users {"name":"Ann"}
→ 200 {"name":"Ann"}
PATCH /users {"email":"bad"}
→ 400 {"message":["email must be an email"],"error":"Bad Request","statusCode":400}
PATCH /users {"password":"newpassword"}
→ 400 {"message":["property password should not exist"],"error":"Bad Request","statusCode":400}
POST /users/password {"password":"short"}
→ 400 {"message":["password must be longer than or equal to 8 characters"],"error":"Bad Request","statusCode":400}
POST /users/admins {"email":"a@example.com","password":"longenough","name":"A","role":"owner"}
→ 400 {"message":["role must be one of the following values: admin, editor"],"error":"Bad Request","statusCode":400}
```

`PartialType` робить усі поля необов'язковими (як `@IsOptional()` — пропускає і `null`), `PickType`/`OmitType` залишають чи прибирають поля, `IntersectionType` об'єднує класи. Функції комбінуються. Якщо в проєкті є `@nestjs/swagger`, імпортуйте їх **звідти** — версії Swagger переносять ще й метадані документації ([openapi.md](openapi.md)).

## 7. `StandardSchemaValidationPipe`: Zod, Valibot, ArkType

[Standard Schema](https://standardschema.dev/) — спільний інтерфейс бібліотек схем: Zod, Valibot, ArkType та інших. З v12 Nest має `StandardSchemaValidationPipe`, який перевіряє параметри, для яких **прямо в декораторі** передано схему: `@Body({ schema })`, `@Query({ schema })`, `@Param("id", { schema })`. Тип параметра виводиться зі схеми, класи й метадані рефлексії не потрібні.

```ts
import { Body, Controller, Get, Module, Param, Post, Query, StandardSchemaValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { z } from "zod";

const createUserSchema = z.object({
  email: z.email(),
  password: z.string().min(8),
  displayName: z.string().max(50).optional(),
});
type CreateUserDto = z.infer<typeof createUserSchema>;

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().optional(),
});
type ListQuery = z.infer<typeof listQuerySchema>;

@Controller("users")
class UsersController {
  @Post()
  create(@Body({ schema: createUserSchema }) dto: CreateUserDto) {
    return dto;
  }

  @Get()
  list(@Query({ schema: listQuerySchema }) query: ListQuery) {
    return query;
  }

  @Get(":id")
  findOne(@Param("id", { schema: z.coerce.number().int().positive() }) id: number) {
    return { id, type: typeof id };
  }
}

@Module({ controllers: [UsersController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.useGlobalPipes(new StandardSchemaValidationPipe());
await app.listen(3000);
```

```text
POST /users {"email":"ann@example.com","password":"supersecret","role":"admin"}
→ 201 {"email":"ann@example.com","password":"supersecret"}
POST /users {"email":"nope","password":"123"}
→ 400 {"message":["email: Invalid email address","password: Too small: expected string to have >=8 characters"],"error":"Bad Request","statusCode":400}
GET /users?page=2&search=%20kamil%20
→ 200 {"page":2,"limit":20,"search":"kamil"}
GET /users?limit=500
→ 400 {"message":["limit: Too big: expected number to be <=100"],"error":"Bad Request","statusCode":400}
GET /users/7
→ 200 {"id":7,"type":"number"}
GET /users/-1
→ 400 {"message":["Too small: expected number to be >0"],"error":"Bad Request","statusCode":400}
```

Як працює:

- pipe перевіряє **лише** параметри зі схемою; решту пропускає, тому його безпечно ставити глобально поруч із `ValidationPipe` і мігрувати поступово;
- обробник отримує **вихід** схеми: `coerce`, `default`, `trim` уже застосовано (`transform: false` — щоб отримувати вихідне значення);
- поведінку з невідомими полями визначає схема: `z.object()` прибирає їх (як `whitelist`), `z.strictObject()` відхиляє (`forbidNonWhitelisted`), `z.looseObject()` залишає;
- повідомлення мають префікс шляху: `"email: Invalid email address"`, для масивів — `"1.email: …"`.

Схеми похідних DTO будують методами бібліотеки: `.partial()` (як `PartialType`), `.pick()`, `.omit()`, `.extend()`; масив — `z.array(itemSchema)` без жодних `ParseArrayPipe`.

### Інші бібліотеки і власна форма помилки

```ts
import { Body, Controller, Module, Post, StandardSchemaValidationPipe, UnprocessableEntityException } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import * as v from "valibot";

const registerSchema = v.object({
  email: v.pipe(v.string(), v.email()),
  age: v.pipe(v.number(), v.minValue(18)),
});
type RegisterDto = v.InferOutput<typeof registerSchema>;

@Controller()
class AppController {
  @Post("register")
  register(@Body({ schema: registerSchema }) dto: RegisterDto) {
    return dto;
  }
}

@Module({ controllers: [AppController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.useGlobalPipes(
  new StandardSchemaValidationPipe({
    exceptionFactory: (issues) =>
      new UnprocessableEntityException({
        message: "Validation failed",
        errors: issues.map((issue) => ({
          path: issue.path?.map((segment) => (typeof segment === "object" ? segment.key : segment)).join("."),
          message: issue.message,
        })),
      }),
  }),
);
await app.listen(3000);
```

```text
POST /register {"email":"a@example.com","age":30}
→ 201 {"email":"a@example.com","age":30}
POST /register {"email":"nope","age":12}
→ 422 {"message":"Validation failed","errors":[{"path":"email","message":"Invalid email: Received \"nope\""},{"path":"age","message":"Invalid value: Expected >=18 but received 12"}]}
```

Тексти помилок формує бібліотека, тому вони різняться між Zod, Valibot і ArkType.

## 8. Що обрати

| | `ValidationPipe` + class-validator | `StandardSchemaValidationPipe` + Zod/Valibot |
|---|---|---|
| Де правила | декоратори на класі-DTO | об'єкт-схема |
| Тип у TypeScript | сам клас | `z.infer<typeof schema>` |
| Залежність від рефлексії | так (`emitDecoratorMetadata`, не `import type`) | ні |
| Перетворення типів | `transform` + `@Type` / implicit conversion | `z.coerce`, `default`, `transform` у схемі |
| Невідомі поля | `whitelist` / `forbidNonWhitelisted` у pipe | `object` / `strictObject` у схемі |
| Похідні DTO | `@nestjs/mapped-types` | `.partial()`, `.pick()`, `.omit()`, `.extend()` |
| Swagger | CLI-плагін і декоратори | підтримується через Standard Schema |
| Типовий вибір | наявні проєкти, команди, що люблять класи | нові проєкти, спільні схеми з фронтендом |

Обидва можна ввімкнути глобально одночасно: `ValidationPipe` перевіряє параметри з типом-класом, `StandardSchemaValidationPipe` — параметри зі схемою.

---

## Кілька способів зрозуміти

Ключовий приклад — `@Param("id", ParseIntPipe, UserByIdPipe) user: User`.

**1. Як функції перед обробником.** Pipe — функція `value → value'`. Кілька pipes — композиція: `UserByIdPipe(ParseIntPipe("1"))`. Обробник отримує вже результат композиції і може довіряти типу.

**2. Як митний контроль.** Дані перетинають кордон системи (мережа → код). Pipe — пункт контролю: пропускає лише те, що відповідає декларації, і на виході дає «внутрішній» тип. Усередині системи перевіряти вже не треба.

**3. Як «parse, don't validate».** Перевірка, яка лише каже «так/ні», залишає тип `unknown`. Розбір повертає значення **нового, точнішого типу** (`string` → `number`, `number` → `User`). Pipes у Nest — саме розбір: результат `transform` замінює аргумент.

**4. Через межі відповідальності.** Middleware не знає обробника, guard вирішує «чи можна», interceptor обгортає виклик, а pipe відповідає лише за **форму аргументів**. Тому бізнес-правила («email уже зайнятий») — у сервісі, а не в pipe: pipe перевіряє формат, сервіс — стан системи.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| DTO як `interface` або `type` | `metatype` = `Object`, валідації немає | DTO — клас |
| `import type { Dto }` | метадані типу стерто, валідації немає | звичайний `import` |
| `ValidationPipe` без `whitelist` | зайві поля (`isAdmin`) доходять до бази | `whitelist: true` (+ `forbidNonWhitelisted`) |
| Вкладений об'єкт без `@ValidateNested` і `@Type` | вкладені правила ігноруються | обидва декоратори |
| `@Body() dtos: Dto[]` | елементи масиву не перевіряються | `ParseArrayPipe({ items: Dto })` або клас-обгортка |
| `@IsOptional()` для поля, яке не може бути `null` | `null` проходить | `@ValidateIf((_, v) => v !== undefined)` |
| `ParseIntPipe` без значення за замовчуванням для query | 400 для запиту без параметра | `DefaultValuePipe` або `optional: true` |
| `DefaultValuePipe` після `ParseIntPipe` | `ParseIntPipe` падає раніше | `DefaultValuePipe` першим |
| `enableImplicitConversion` і булеві query | `"false"` стає `true` | `@Transform(({ value }) => value === "true")` |
| `app.useGlobalPipes` і очікування DI | залежності pipe не впроваджуються | `APP_PIPE` |
| Перевірка унікальності email у pipe | бізнес-логіка розмазана, зайві запити | у сервісі, з винятком `ConflictException` |
| `ParseEnumPipe` класом, а не екземпляром | pipe не знає enum | `new ParseEnumPipe(MyEnum)` |

## Шпаргалка

```ts
@Get(":id")
findOne(
  @Param("id", ParseIntPipe) id: number,
  @Query("page", new DefaultValuePipe(1), ParseIntPipe) page: number,
  @Query("ids", new ParseArrayPipe({ items: Number, separator: "," })) ids: number[],
  @Query("sort", new ParseEnumPipe(Sort)) sort: Sort,
) {}

@Injectable()
export class MyPipe implements PipeTransform<In, Out> {
  transform(value: In, metadata: ArgumentMetadata): Out {}
}

app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
{ provide: APP_PIPE, useValue: new ValidationPipe({ whitelist: true }) }

class CreateDto {
  @IsString() @Length(1, 100) title: string;
  @IsOptional() @IsInt() @Min(0) priority?: number;
  @ValidateNested({ each: true }) @Type(() => ItemDto) items: ItemDto[];
}
class UpdateDto extends PartialType(CreateDto) {}

app.useGlobalPipes(new StandardSchemaValidationPipe());
@Body({ schema: createSchema }) dto: z.infer<typeof createSchema>
@Param("id", { schema: z.coerce.number().int() }) id: number
```

## Задачі для закріплення

### Рівень 1. Вбудовані pipes

**1.** Що надрукує програма?

```ts
import { Controller, Get, Module, Param, ParseIntPipe } from "@nestjs/common";

@Controller("n")
class AppController {
  @Get(":value")
  get(@Param("value", ParseIntPipe) value: number) {
    return { doubled: value * 2 };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /n/21
GET /n/2.5
GET /n/007
GET /n/12abc
```

**2.** Що надрукує програма? Відсутній query-параметр.

```ts
import { Controller, DefaultValuePipe, Get, Module, ParseIntPipe, Query } from "@nestjs/common";

@Controller()
class AppController {
  @Get("a")
  a(@Query("limit", ParseIntPipe) limit: number) {
    return { limit };
  }

  @Get("b")
  b(@Query("limit", new DefaultValuePipe(10), ParseIntPipe) limit: number) {
    return { limit };
  }

  @Get("c")
  c(@Query("limit", new ParseIntPipe({ optional: true })) limit?: number) {
    return { limit: limit ?? "not set" };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /a
GET /b
GET /c
GET /c?limit=5
```

**3.** Що надрукує програма? Порядок `DefaultValuePipe` і `ParseIntPipe`.

```ts
import { Controller, DefaultValuePipe, Get, Module, ParseIntPipe, Query } from "@nestjs/common";

@Controller()
class AppController {
  @Get()
  get(@Query("page", ParseIntPipe, new DefaultValuePipe(1)) page: number) {
    return { page };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /
GET /?page=4
```

**4.** Що надрукує програма? `ParseBoolPipe`.

```ts
import { Controller, Get, Module, ParseBoolPipe, Query } from "@nestjs/common";

@Controller()
class AppController {
  @Get()
  get(@Query("archived", ParseBoolPipe) archived: boolean) {
    return { archived, type: typeof archived };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /?archived=true
GET /?archived=false
GET /?archived=1
```

**5.** Що надрукує програма? Власний статус помилки.

```ts
import { Controller, Get, HttpStatus, Module, Param, ParseUUIDPipe } from "@nestjs/common";

@Controller("files")
class FilesController {
  @Get(":id")
  get(@Param("id", new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND })) id: string) {
    return { id };
  }
}

@Module({ controllers: [FilesController] })
class AppModule {}
```

```http
GET /files/not-a-uuid
```

**6.** Що надрукує програма? `ParseArrayPipe` для query.

```ts
import { Controller, Get, Module, ParseArrayPipe, Query } from "@nestjs/common";

@Controller()
class AppController {
  @Get()
  get(@Query("tags", new ParseArrayPipe({ items: String, separator: "," })) tags: string[]) {
    return { tags, count: tags.length };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /?tags=a,b,c
GET /?tags=solo
GET /
```

**7.** Що надрукує програма? `ParseEnumPipe`.

```ts
import { Controller, Get, Module, ParseEnumPipe, Query } from "@nestjs/common";

enum Status {
  Draft = "draft",
  Published = "published",
}

@Controller()
class AppController {
  @Get()
  get(@Query("status", new ParseEnumPipe(Status)) status: Status) {
    return { status };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /?status=published
GET /?status=deleted
```

**8.** Що надрукує програма? `ParseDatePipe`.

```ts
import { Controller, Get, Module, ParseDatePipe, Query } from "@nestjs/common";

@Controller()
class AppController {
  @Get()
  get(@Query("from", ParseDatePipe) from: Date) {
    return { iso: from.toISOString(), isDate: from instanceof Date };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /?from=2026-12-05
GET /?from=yesterday
```

**9.** Напишіть обробник `GET /search` з query-параметрами `q` (рядок, обов'язковий — без pipe), `page` (за замовчуванням 1, ціле) і `exact` (за замовчуванням `false`, булеве). Відповідь — `{ q, page, exact }`.

### Рівень 2. Власні pipes і прив'язка

**10.** Що надрукує програма? `ArgumentMetadata` для різних параметрів.

```ts
import { ArgumentMetadata, Body, Controller, Injectable, Module, Param, PipeTransform, Post, Query } from "@nestjs/common";

@Injectable()
class InspectPipe implements PipeTransform {
  transform(value: unknown, { type, data, metatype }: ArgumentMetadata) {
    console.log(type, data ?? "-", metatype?.name ?? "-");
    return value;
  }
}

class NoteDto {
  text: string;
}

interface NoteShape {
  text: string;
}

@Controller("notes")
class NotesController {
  @Post(":id")
  create(
    @Param("id", InspectPipe) id: string,
    @Query("draft", InspectPipe) draft: boolean,
    @Body(InspectPipe) dto: NoteDto,
    @Body("text", InspectPipe) text: string,
    @Body(InspectPipe) shape: NoteShape,
  ) {
    return "ok";
  }
}

@Module({ controllers: [NotesController] })
class AppModule {}
```

```http
POST /notes/5?draft=true {"text":"hi"}
```

**11.** Що надрукує програма? Pipe повертає нове значення.

```ts
import { Controller, Get, Injectable, Module, PipeTransform, Query } from "@nestjs/common";

@Injectable()
class UpperPipe implements PipeTransform<string, string> {
  transform(value: string) {
    return value?.toUpperCase();
  }
}

@Injectable()
class ExclaimPipe implements PipeTransform<string, string> {
  transform(value: string) {
    return value + "!x";
  }
}

@Controller()
class AppController {
  @Get()
  get(@Query("w", UpperPipe, ExclaimPipe) a: string, @Query("w", ExclaimPipe, UpperPipe) b: string) {
    return { a, b };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /?w=hey
```

**12.** Що надрукує програма? Pipe на рівні методу і кілька параметрів.

```ts
import { ArgumentMetadata, Controller, Get, Injectable, Module, PipeTransform, Query, UsePipes } from "@nestjs/common";

@Injectable()
class CountPipe implements PipeTransform {
  static calls = 0;
  transform(value: unknown, metadata: ArgumentMetadata) {
    CountPipe.calls++;
    return value;
  }
}

@Controller()
class AppController {
  @Get()
  @UsePipes(CountPipe)
  get(@Query("a") a: string, @Query("b") b: string, @Query("c") c: string) {
    return { calls: CountPipe.calls };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /?a=1
```

**13.** Що надрукує програма? Асинхронний pipe з DI.

```ts
import { Controller, Get, Injectable, Module, NotFoundException, Param, PipeTransform } from "@nestjs/common";

@Injectable()
class ProductsRepo {
  private data = new Map([["lamp", { slug: "lamp", price: 30 }]]);
  async find(slug: string) {
    return this.data.get(slug);
  }
}

@Injectable()
class ProductBySlugPipe implements PipeTransform {
  constructor(private readonly repo: ProductsRepo) {}
  async transform(slug: string) {
    const product = await this.repo.find(slug);
    if (!product) throw new NotFoundException(`Product "${slug}" not found`);
    return product;
  }
}

@Controller("products")
class ProductsController {
  @Get(":slug")
  get(@Param("slug", ProductBySlugPipe) product: { slug: string; price: number }) {
    return product;
  }
}

@Module({ controllers: [ProductsController], providers: [ProductsRepo] })
class AppModule {}
```

```http
GET /products/lamp
GET /products/chair
```

**14.** Що станеться? Pipe з залежністю передано в `useGlobalPipes` як екземпляр, створений вручну.

```ts
import { Controller, Get, Injectable, Module, PipeTransform, Query } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Injectable()
class Config {
  maxLength = 5;
}

@Injectable()
class TruncatePipe implements PipeTransform {
  constructor(private readonly config?: Config) {}
  transform(value: unknown) {
    if (typeof value !== "string") return value;
    return value.slice(0, this.config?.maxLength ?? 2);
  }
}

@Controller()
class AppController {
  @Get()
  get(@Query("q") q: string) {
    return { q };
  }
}

@Module({ controllers: [AppController], providers: [Config] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.useGlobalPipes(new TruncatePipe());
await app.listen(3000);
```

```http
GET /?q=abcdefgh
```

**15.** Що надрукує програма? Той самий pipe через `APP_PIPE`.

```ts
import { Controller, Get, Injectable, Module, PipeTransform, Query } from "@nestjs/common";
import { APP_PIPE } from "@nestjs/core";

@Injectable()
class Config {
  maxLength = 5;
}

@Injectable()
class TruncatePipe implements PipeTransform {
  constructor(private readonly config: Config) {}
  transform(value: unknown) {
    if (typeof value !== "string") return value;
    return value.slice(0, this.config.maxLength);
  }
}

@Controller()
class AppController {
  @Get()
  get(@Query("q") q: string) {
    return { q };
  }
}

@Module({ controllers: [AppController], providers: [Config, { provide: APP_PIPE, useClass: TruncatePipe }] })
class AppModule {}
```

```http
GET /?q=abcdefgh
```

**16.** Що надрукує програма? Pipe на контролері і на параметрі.

```ts
import { Controller, Get, Injectable, Module, PipeTransform, Query, UsePipes } from "@nestjs/common";

@Injectable()
class AppendA implements PipeTransform {
  transform(value: unknown) {
    return typeof value === "string" ? value + "A" : value;
  }
}

@Injectable()
class AppendB implements PipeTransform {
  transform(value: unknown) {
    return typeof value === "string" ? value + "B" : value;
  }
}

@Controller()
@UsePipes(AppendA)
class AppController {
  @Get()
  get(@Query("x", AppendB) x: string) {
    return { x };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /?x=_
```

**17.** Що надрукує програма? Pipe кидає звичайну `Error`.

```ts
import { Controller, Get, Injectable, Module, PipeTransform, Query } from "@nestjs/common";

@Injectable()
class StrictPipe implements PipeTransform {
  transform(value: unknown) {
    if (value === undefined) throw new Error("internal: value missing");
    return value;
  }
}

@Controller()
class AppController {
  @Get()
  get(@Query("x", StrictPipe) x: string) {
    return { x };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /
```

**18.** Напишіть pipe `ParseSortPipe`, що перетворює query `sort` вигляду `"-createdAt,name"` у масив `[{ field: "createdAt", dir: "desc" }, { field: "name", dir: "asc" }]`. Дозволені поля — `name`, `createdAt`, `price`; інше поле → `BadRequestException("Cannot sort by <field>")`. Без параметра — порожній масив. Обробник `GET /items` повертає `{ sort }`.

### Рівень 3. `ValidationPipe`

**19.** Що надрукує програма? DTO як інтерфейс.

```ts
import { Body, Controller, Module, Post, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

interface CreateTagDto {
  name: string;
}

@Controller("tags")
class TagsController {
  @Post()
  create(@Body() dto: CreateTagDto) {
    return { received: dto };
  }
}

@Module({ controllers: [TagsController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
await app.listen(3000);
```

```http
POST /tags {"name":123,"evil":true}
```

**20.** Що надрукує програма? Кілька помилок в одному полі.

```ts
import { Body, Controller, Module, Post, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { IsString, Matches, MinLength } from "class-validator";

class PasswordDto {
  @IsString()
  @MinLength(10)
  @Matches(/\d/, { message: "password must contain a digit" })
  password: string;
}

@Controller()
class AppController {
  @Post("a")
  a(@Body() dto: PasswordDto) {
    return "ok";
  }
}

@Module({ controllers: [AppController] })
class AppModule {}

for (const stopAtFirstError of [false, true]) {
  const app = await NestFactory.create(AppModule);
  app.useGlobalPipes(new ValidationPipe({ stopAtFirstError }));
  await app.listen(3000);
}
```

```http
POST /a {"password":"short"}
```

**21.** Що надрукує програма? Відсутнє тіло і зайві поля з `forbidNonWhitelisted`.

```ts
import { Body, Controller, Module, Post, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { IsString } from "class-validator";

class CommentDto {
  @IsString()
  text: string;
}

@Controller()
class AppController {
  @Post("comments")
  create(@Body() dto: CommentDto) {
    return dto;
  }
}

@Module({ controllers: [AppController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
await app.listen(3000);
```

```http
POST /comments
POST /comments {"text":"hi","userId":1,"role":"admin"}
```

**22.** Що надрукує програма? `transform` і примітивні параметри.

```ts
import { Controller, Get, Module, Param, Query, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Controller()
class AppController {
  @Get(":id")
  get(@Param("id") id: number, @Query("active") active: boolean) {
    return { id, idType: typeof id, active, activeType: typeof active };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.useGlobalPipes(new ValidationPipe({ transform: true }));
await app.listen(3000);
```

```http
GET /12?active=false
GET /abc?active=true
```

**23.** Що надрукує програма? `enableImplicitConversion` і булеве поле DTO.

```ts
import { Controller, Get, Module, Query, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Transform } from "class-transformer";
import { IsBoolean, IsOptional } from "class-validator";

class FilterQuery {
  @IsOptional()
  @IsBoolean()
  implicit?: boolean;

  @IsOptional()
  @Transform(({ value }) => value === "true")
  @IsBoolean()
  explicit?: boolean;
}

@Controller()
class AppController {
  @Get()
  get(@Query() query: FilterQuery) {
    return query;
  }
}

@Module({ controllers: [AppController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.useGlobalPipes(new ValidationPipe({ transform: true, transformOptions: { enableImplicitConversion: true } }));
await app.listen(3000);
```

```http
GET /?implicit=false&explicit=false
```

**24.** Що надрукує програма? Вкладений об'єкт без `@ValidateNested`.

```ts
import { Body, Controller, Module, Post, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { IsObject, IsString } from "class-validator";

class AuthorDto {
  @IsString()
  name: string;
}

class BookDto {
  @IsString()
  title: string;

  @IsObject()
  author: AuthorDto;
}

@Controller()
class AppController {
  @Post("books")
  create(@Body() dto: BookDto) {
    return dto;
  }
}

@Module({ controllers: [AppController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.useGlobalPipes(new ValidationPipe({ whitelist: true }));
await app.listen(3000);
```

```http
POST /books {"title":"Dune","author":{"name":42,"extra":"kept?"}}
```

**25.** Що надрукує програма? Масив у тілі без `ParseArrayPipe`.

```ts
import { Body, Controller, Module, Post, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { IsEmail } from "class-validator";

class InviteDto {
  @IsEmail()
  email: string;
}

@Controller()
class AppController {
  @Post("bulk")
  bulk(@Body() invites: InviteDto[]) {
    return { count: invites.length, first: invites[0] };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.useGlobalPipes(new ValidationPipe({ whitelist: true }));
await app.listen(3000);
```

```http
POST /bulk [{"email":"not-an-email","admin":true}]
```

**26.** Що надрукує програма? `errorFormat: "grouped"`.

```ts
import { Body, Controller, Module, Post, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Type } from "class-transformer";
import { IsEmail, IsString, ValidateNested } from "class-validator";

class ContactDto {
  @IsEmail()
  email: string;
}

class CompanyDto {
  @IsString()
  name: string;

  @ValidateNested()
  @Type(() => ContactDto)
  contact: ContactDto;
}

@Controller()
class AppController {
  @Post("companies")
  create(@Body() dto: CompanyDto) {
    return dto;
  }
}

@Module({ controllers: [AppController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.useGlobalPipes(new ValidationPipe({ errorFormat: "grouped" }));
await app.listen(3000);
```

```http
POST /companies {"name":1,"contact":{"email":"x"}}
```

**27.** Що надрукує програма? `disableErrorMessages`.

```ts
import { Body, Controller, Module, Post, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { IsEmail } from "class-validator";

class LoginDto {
  @IsEmail()
  email: string;
}

@Controller()
class AppController {
  @Post("login")
  login(@Body() dto: LoginDto) {
    return "ok";
  }
}

@Module({ controllers: [AppController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.useGlobalPipes(new ValidationPipe({ disableErrorMessages: true }));
await app.listen(3000);
```

```http
POST /login {"email":"x"}
```

**28.** Напишіть DTO `CreateEventDto` з полями `title` (рядок 3–100 символів), `seats` (ціле ≥ 1), `tags` (необов'язковий масив рядків, кожен непорожній). Глобально `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true })`. Обробник `POST /events` повертає отримане тіло.

**29.** Чому `whitelist: true` вважають обов'язковим у реальних проєктах, і чим він відрізняється від `forbidNonWhitelisted`?

**30.** Що надрукує програма? DTO для query без `transform`.

```ts
import { Controller, Get, Module, Query, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { IsInt, IsOptional, Min } from "class-validator";

class PageQuery {
  @IsOptional()
  @IsInt()
  @Min(1)
  page?: number;
}

@Controller()
class AppController {
  @Get()
  get(@Query() query: PageQuery) {
    return query;
  }
}

@Module({ controllers: [AppController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.useGlobalPipes(new ValidationPipe());
await app.listen(3000);
```

```http
GET /?page=2
```

**31.** Що надрукує програма? `ParseArrayPipe` з `stopAtFirstError: false`.

```ts
import { Body, Controller, Module, ParseArrayPipe, Post } from "@nestjs/common";
import { IsEmail } from "class-validator";

class InviteDto {
  @IsEmail()
  email: string;
}

@Controller()
class AppController {
  @Post("bulk")
  bulk(@Body(new ParseArrayPipe({ items: InviteDto, stopAtFirstError: false })) invites: InviteDto[]) {
    return { count: invites.length };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
POST /bulk [{"email":"x"},{"email":"a@example.com"},{"email":"y"}]
```

**32.** Що надрукує програма? Власне правило `class-validator` через `@Validate`.

```ts
import { Body, Controller, Module, Post, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { IsString, Validate, ValidationArguments, ValidatorConstraint, ValidatorConstraintInterface } from "class-validator";

@ValidatorConstraint({ name: "matchesField" })
class MatchesField implements ValidatorConstraintInterface {
  validate(value: unknown, args: ValidationArguments) {
    const [other] = args.constraints as [string];
    return value === (args.object as Record<string, unknown>)[other];
  }
  defaultMessage(args: ValidationArguments) {
    return `${args.property} must match ${args.constraints[0]}`;
  }
}

class ResetPasswordDto {
  @IsString()
  password: string;

  @Validate(MatchesField, ["password"])
  confirmPassword: string;
}

@Controller()
class AppController {
  @Post("reset")
  reset(@Body() dto: ResetPasswordDto) {
    return { ok: true };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.useGlobalPipes(new ValidationPipe());
await app.listen(3000);
```

```http
POST /reset {"password":"secret123","confirmPassword":"secret123"}
POST /reset {"password":"secret123","confirmPassword":"secret124"}
```

**33.** Що надрукує програма? Схема у власному декораторі параметра.

```ts
import { Controller, createParamDecorator, ExecutionContext, Get, Module, StandardSchemaValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { z } from "zod";

const TenantId = createParamDecorator((data: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest().headers["x-tenant-id"]);

@Controller()
class AppController {
  @Get()
  get(@TenantId({ schema: z.string().regex(/^t-\d+$/) }) tenantId: string) {
    return { tenantId };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}

for (const validateCustomDecorators of [false, true]) {
  const app = await NestFactory.create(AppModule);
  app.useGlobalPipes(new StandardSchemaValidationPipe({ validateCustomDecorators }));
  await app.listen(3000);
}
```

```http
GET /
X-Tenant-Id: acme
```

**34.** Напишіть DTO `TransferDto` для `ValidationPipe({ whitelist: true, transform: true })`: `amount` — додатне число з не більш ніж двома знаками після коми (`@IsNumber({ maxDecimalPlaces: 2 })`, `@IsPositive()`), `currency` — одне з `"UAH" | "EUR" | "USD"` (`@IsIn`), `note` — необов'язковий рядок до 140 символів. Обробник `POST /transfers` повертає `{ amount, currency, note: note ?? null }`.

### Рівень 4. Mapped types і Standard Schema

**35.** Що надрукує програма? `PartialType` і `null`.

```ts
import { Body, Controller, Module, Patch, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { PartialType } from "@nestjs/mapped-types";
import { IsInt, IsString, Min } from "class-validator";

class CreateProductDto {
  @IsString()
  name: string;

  @IsInt()
  @Min(0)
  stock: number;
}

class UpdateProductDto extends PartialType(CreateProductDto) {}

@Controller("products")
class ProductsController {
  @Patch()
  update(@Body() dto: UpdateProductDto) {
    return dto;
  }
}

@Module({ controllers: [ProductsController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.useGlobalPipes(new ValidationPipe({ whitelist: true }));
await app.listen(3000);
```

```http
PATCH /products {"stock":-1}
PATCH /products {"name":null}
PATCH /products {}
```

**36.** Що надрукує програма? `OmitType` і `forbidNonWhitelisted`.

```ts
import { Body, Controller, Module, Post, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { OmitType } from "@nestjs/mapped-types";
import { IsString } from "class-validator";

class UserDto {
  @IsString()
  name: string;

  @IsString()
  role: string;
}

class SignUpDto extends OmitType(UserDto, ["role"] as const) {}

@Controller()
class AppController {
  @Post("signup")
  signUp(@Body() dto: SignUpDto) {
    return dto;
  }
}

@Module({ controllers: [AppController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
await app.listen(3000);
```

```http
POST /signup {"name":"Ann","role":"admin"}
```

**37.** Що надрукує програма? Zod-схеми в `@Body`, `@Query`, `@Param`.

```ts
import { Body, Controller, Get, Module, Param, Post, Query, StandardSchemaValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { z } from "zod";

const noteSchema = z.object({ text: z.string().min(1) });

@Controller("notes")
class NotesController {
  @Post()
  create(@Body({ schema: noteSchema }) dto: z.infer<typeof noteSchema>) {
    return dto;
  }

  @Get(":id")
  get(@Param("id", { schema: z.coerce.number().int() }) id: number, @Query("full", { schema: z.enum(["yes", "no"]).default("no") }) full: string) {
    return { id, full };
  }
}

@Module({ controllers: [NotesController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.useGlobalPipes(new StandardSchemaValidationPipe());
await app.listen(3000);
```

```http
POST /notes {"text":"","extra":1}
POST /notes {"text":"hi","extra":1}
GET /notes/5
GET /notes/5.5?full=maybe
```

**38.** Що надрукує програма? Схема є, але pipe не ввімкнено.

```ts
import { Body, Controller, Module, Post } from "@nestjs/common";
import { z } from "zod";

const schema = z.object({ age: z.number().min(18) });

@Controller()
class AppController {
  @Post()
  create(@Body({ schema }) dto: z.infer<typeof schema>) {
    return { received: dto };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
POST / {"age":5}
```

**39.** Що надрукує програма? `strictObject`, `looseObject` і `object`.

```ts
import { Body, Controller, Module, Post, StandardSchemaValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { z } from "zod";

const shape = { name: z.string() };

@Controller()
class AppController {
  @Post("object")
  a(@Body({ schema: z.object(shape) }) dto: unknown) {
    return dto;
  }
  @Post("strict")
  b(@Body({ schema: z.strictObject(shape) }) dto: unknown) {
    return dto;
  }
  @Post("loose")
  c(@Body({ schema: z.looseObject(shape) }) dto: unknown) {
    return dto;
  }
}

@Module({ controllers: [AppController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.useGlobalPipes(new StandardSchemaValidationPipe());
await app.listen(3000);
```

```http
POST /object {"name":"Ann","admin":true}
POST /strict {"name":"Ann","admin":true}
POST /loose {"name":"Ann","admin":true}
```

**40.** Що надрукує програма? `transform: false`.

```ts
import { Controller, Get, Module, Query, StandardSchemaValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { z } from "zod";

const querySchema = z.object({ page: z.coerce.number().default(1), q: z.string().trim() });

@Controller()
class AppController {
  @Get()
  get(@Query({ schema: querySchema }) query: z.input<typeof querySchema>) {
    return query;
  }
}

@Module({ controllers: [AppController] })
class AppModule {}

for (const transform of [true, false]) {
  const app = await NestFactory.create(AppModule);
  app.useGlobalPipes(new StandardSchemaValidationPipe({ transform }));
  await app.listen(3000);
}
```

```http
GET /?q=%20%20lamp%20
```

**41.** Що надрукує програма? Масив об'єктів у Zod-схемі.

```ts
import { Body, Controller, Module, Post, StandardSchemaValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { z } from "zod";

const userSchema = z.object({ email: z.email() });

@Controller()
class AppController {
  @Post("bulk")
  bulk(@Body({ schema: z.array(userSchema).min(1) }) users: z.infer<typeof userSchema>[]) {
    return { count: users.length };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.useGlobalPipes(new StandardSchemaValidationPipe());
await app.listen(3000);
```

```http
POST /bulk [{"email":"a@example.com"},{"email":"oops"}]
POST /bulk []
```

**42.** Що надрукує програма? `ValidationPipe` і `StandardSchemaValidationPipe` разом.

```ts
import { Body, Controller, Module, Post, StandardSchemaValidationPipe, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { IsString } from "class-validator";
import { z } from "zod";

class LegacyDto {
  @IsString()
  name: string;
}

const modernSchema = z.object({ name: z.string() });

@Controller()
class AppController {
  @Post("legacy")
  legacy(@Body() dto: LegacyDto) {
    return dto;
  }
  @Post("modern")
  modern(@Body({ schema: modernSchema }) dto: z.infer<typeof modernSchema>) {
    return dto;
  }
}

@Module({ controllers: [AppController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.useGlobalPipes(new ValidationPipe({ whitelist: true }), new StandardSchemaValidationPipe());
await app.listen(3000);
```

```http
POST /legacy {"name":1}
POST /modern {"name":1}
POST /modern {"name":"Ann","x":1}
```

**43.** Напишіть з Zod схему запиту списку замовлень: `status` — одне з `"new" | "paid" | "shipped"` (необов'язкове), `from` — дата (рядок → `Date` через `z.coerce.date()`, необов'язкова), `limit` — ціле 1–50, за замовчуванням 10. Обробник `GET /orders` повертає `{ status: status ?? null, from: from?.toISOString() ?? null, limit }`.

**44.** Що надрукує програма? Похідні Zod-схеми.

```ts
import { Body, Controller, Module, Patch, StandardSchemaValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { z } from "zod";

const productSchema = z.object({ name: z.string().min(2), price: z.number().positive(), secret: z.string() });
const updateSchema = productSchema.omit({ secret: true }).partial();

@Controller()
class AppController {
  @Patch("products")
  update(@Body({ schema: updateSchema }) dto: z.infer<typeof updateSchema>) {
    return dto;
  }
}

@Module({ controllers: [AppController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.useGlobalPipes(new StandardSchemaValidationPipe());
await app.listen(3000);
```

```http
PATCH /products {"price":10,"secret":"x"}
PATCH /products {"price":-1}
```

### Рівень 5. Проєктування

**45.** Що надрукує програма? Pipe, що перевіряє бізнес-правило.

```ts
import { Body, ConflictException, Controller, Injectable, Module, PipeTransform, Post } from "@nestjs/common";

@Injectable()
class UsersRepo {
  emails = new Set(["taken@example.com"]);
}

@Injectable()
class UniqueEmailPipe implements PipeTransform {
  constructor(private readonly repo: UsersRepo) {}
  transform(dto: { email: string }) {
    if (this.repo.emails.has(dto.email)) throw new ConflictException("email already registered");
    return dto;
  }
}

@Controller("users")
class UsersController {
  @Post()
  create(@Body(UniqueEmailPipe) dto: { email: string }) {
    return { created: dto.email };
  }
}

@Module({ controllers: [UsersController], providers: [UsersRepo] })
class AppModule {}
```

```http
POST /users {"email":"taken@example.com"}
POST /users {"email":"new@example.com"}
```

**46.** Чим відрізняються обов'язки pipe, guard і сервісу при створенні користувача: перевірити формат email, перевірити, що поточний користувач — адміністратор, перевірити, що email не зайнятий?

**47.** Що надрукує програма? Валідація тіла, яке не JSON.

```ts
import { Body, Controller, Module, Post, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { IsString } from "class-validator";

class MessageDto {
  @IsString()
  text: string;
}

@Controller()
class AppController {
  @Post("messages")
  create(@Body() dto: MessageDto) {
    return dto;
  }
}

@Module({ controllers: [AppController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.useGlobalPipes(new ValidationPipe());
await app.listen(3000);
```

```http
POST /messages text:hello
```

**48.** Що надрукує програма? Метод DTO доступний лише з `transform`.

```ts
import { Body, Controller, Module, Post, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { IsNumber } from "class-validator";

class RectangleDto {
  @IsNumber()
  width: number;

  @IsNumber()
  height: number;

  area() {
    return this.width * this.height;
  }
}

@Controller()
class AppController {
  @Post("area")
  area(@Body() dto: RectangleDto) {
    return { area: typeof dto.area === "function" ? dto.area() : "no method" };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}

for (const transform of [false, true]) {
  const app = await NestFactory.create(AppModule);
  app.useGlobalPipes(new ValidationPipe({ transform }));
  await app.listen(3000);
}
```

```http
POST /area {"width":3,"height":4}
```

**49.** Ви починаєте новий проєкт на Nest 12, фронтенд на TypeScript хоче використовувати ті самі правила валідації форм. Який підхід до валідації ви оберете і як організуєте спільні схеми?

**50.** Напишіть pipe `ParseCsvIdsPipe`, який перетворює query `ids=3,1,3,2` у відсортований масив унікальних додатних цілих `[1, 2, 3]`. Порожнє чи відсутнє значення → `BadRequestException("ids are required")`, невалідний елемент → `BadRequestException("Invalid id: <item>")`. Обробник `GET /batch` повертає `{ ids }`.

### Відповіді

1. Результат:

   ```text
   GET /n/21
   → 200 {"doubled":42}
   GET /n/2.5
   → 400 {"message":"Validation failed (numeric string is expected)","error":"Bad Request","statusCode":400}
   GET /n/007
   → 200 {"doubled":14}
   GET /n/12abc
   → 400 {"message":"Validation failed (numeric string is expected)","error":"Bad Request","statusCode":400}
   ```

2. Результат:

   ```text
   GET /a
   → 400 {"message":"Validation failed (numeric string is expected)","error":"Bad Request","statusCode":400}
   GET /b
   → 200 {"limit":10}
   GET /c
   → 200 {"limit":"not set"}
   GET /c?limit=5
   → 200 {"limit":5}
   ```

3. Результат:

   ```text
   GET /
   → 400 {"message":"Validation failed (numeric string is expected)","error":"Bad Request","statusCode":400}
   GET /?page=4
   → 200 {"page":4}
   ```

4. Результат:

   ```text
   GET /?archived=true
   → 200 {"archived":true,"type":"boolean"}
   GET /?archived=false
   → 200 {"archived":false,"type":"boolean"}
   GET /?archived=1
   → 400 {"message":"Validation failed (boolean string is expected)","error":"Bad Request","statusCode":400}
   ```

5. Результат:

   ```text
   GET /files/not-a-uuid
   → 404 {"message":"Validation failed (uuid is expected)","error":"Not Found","statusCode":404}
   ```
   Для ресурсу за id відповідь 404 на «кривий» id часто логічніша за 400: такого ресурсу просто немає.

6. Результат:

   ```text
   GET /?tags=a,b,c
   → 200 {"tags":["a","b","c"],"count":3}
   GET /?tags=solo
   → 200 {"tags":["solo"],"count":1}
   GET /
   → 400 {"message":"Validation failed (parsable array expected)","error":"Bad Request","statusCode":400}
   ```

7. Результат:

   ```text
   GET /?status=published
   → 200 {"status":"published"}
   GET /?status=deleted
   → 400 {"message":"Validation failed (enum string is expected)","error":"Bad Request","statusCode":400}
   ```

8. Результат:

   ```text
   GET /?from=2026-12-05
   → 200 {"iso":"2026-12-05T00:00:00.000Z","isDate":true}
   GET /?from=yesterday
   → 400 {"message":"Validation failed (invalid date format)","error":"Bad Request","statusCode":400}
   ```

9. Один з розв'язків:

   ```ts
   import { Controller, DefaultValuePipe, Get, Module, ParseBoolPipe, ParseIntPipe, Query } from "@nestjs/common";
   
   @Controller()
   class AppController {
     @Get("search")
     search(
       @Query("q") q: string,
       @Query("page", new DefaultValuePipe(1), ParseIntPipe) page: number,
       @Query("exact", new DefaultValuePipe(false), ParseBoolPipe) exact: boolean,
     ) {
       return { q, page, exact };
     }
   }
   
   @Module({ controllers: [AppController] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /search?q=lamp
   → 200 {"q":"lamp","page":1,"exact":false}
   GET /search?q=lamp&page=2&exact=true
   → 200 {"q":"lamp","page":2,"exact":true}
   GET /search?q=lamp&page=x
   → 400 {"message":"Validation failed (numeric string is expected)","error":"Bad Request","statusCode":400}
   ```

10. Результат:

   ```text
   POST /notes/5?draft=true {"text":"hi"}
   ▶ body - Object
   ▶ body text String
   ▶ body - NoteDto
   ▶ query draft Boolean
   ▶ param id String
   → 201 ok
   ```

11. Результат:

   ```text
   GET /?w=hey
   → 200 {"a":"HEY!x","b":"HEY!X"}
   ```

12. Результат:

   ```text
   GET /?a=1
   → 200 {"calls":3}
   ```
   Pipe методу застосовується до кожного параметра обробника, тож на один запит він викликається тричі.

13. Результат:

   ```text
   GET /products/lamp
   → 200 {"slug":"lamp","price":30}
   GET /products/chair
   → 404 {"message":"Product \"chair\" not found","error":"Not Found","statusCode":404}
   ```

14. Результат:

   ```text
   GET /?q=abcdefgh
   → 200 {"q":"ab"}
   ```
   Екземпляр, створений через `new`, Nest не обробляє контейнером: `Config` не впроваджено, і pipe тихо працює зі значенням за замовчуванням. З обов'язковою залежністю це був би `TypeError` під час запиту.

15. Результат:

   ```text
   GET /?q=abcdefgh
   → 200 {"q":"abcde"}
   ```

16. Результат:

   ```text
   GET /?x=_
   → 200 {"x":"_AB"}
   ```

17. Результат:

   ```text
   GET /
   → 500 {"statusCode":500,"message":"Internal server error"}
   ```
   Pipe має кидати `HttpException` (`BadRequestException` тощо). Будь-яка інша помилка стає 500 — клієнт не дізнається, що проблема в його даних.

18. Один з розв'язків:

   ```ts
   import { BadRequestException, Controller, Get, Injectable, Module, PipeTransform, Query } from "@nestjs/common";
   
   type SortItem = { field: string; dir: "asc" | "desc" };
   
   const allowed = new Set(["name", "createdAt", "price"]);
   
   @Injectable()
   class ParseSortPipe implements PipeTransform<string | undefined, SortItem[]> {
     transform(value: string | undefined) {
       if (!value) return [];
       return value.split(",").map((part): SortItem => {
         const desc = part.startsWith("-");
         const field = desc ? part.slice(1) : part;
         if (!allowed.has(field)) throw new BadRequestException(`Cannot sort by ${field}`);
         return { field, dir: desc ? "desc" : "asc" };
       });
     }
   }
   
   @Controller("items")
   class ItemsController {
     @Get()
     list(@Query("sort", ParseSortPipe) sort: SortItem[]) {
       return { sort };
     }
   }
   
   @Module({ controllers: [ItemsController] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /items?sort=-createdAt,name
   → 200 {"sort":[{"field":"createdAt","dir":"desc"},{"field":"name","dir":"asc"}]}
   GET /items
   → 200 {"sort":[]}
   GET /items?sort=password
   → 400 {"message":"Cannot sort by password","error":"Bad Request","statusCode":400}
   ```

19. Результат:

   ```text
   POST /tags {"name":123,"evil":true}
   → 201 {"received":{"name":123,"evil":true}}
   ```
   Інтерфейс зникає під час компіляції, `metatype` дорівнює `Object`, і `ValidationPipe` нічого не перевіряє — навіть `forbidNonWhitelisted` не спрацьовує.

20. Результат:

   ```text
   POST /a {"password":"short"}
   → 400 {"message":["password must contain a digit","password must be longer than or equal to 10 characters"],"error":"Bad Request","statusCode":400}
   POST /a {"password":"short"}
   → 400 {"message":["password must contain a digit"],"error":"Bad Request","statusCode":400}
   ```

21. Результат:

   ```text
   POST /comments
   → 400 {"message":["text must be a string"],"error":"Bad Request","statusCode":400}
   POST /comments {"text":"hi","userId":1,"role":"admin"}
   → 400 {"message":["property userId should not exist","property role should not exist"],"error":"Bad Request","statusCode":400}
   ```

22. Результат:

   ```text
   GET /12?active=false
   → 200 {"id":12,"idType":"number","active":false,"activeType":"boolean"}
   GET /abc?active=true
   → 200 {"id":null,"idType":"number","active":true,"activeType":"boolean"}
   ```
   Перетворення примітивів за `metatype` — це не валідація: `"abc"` стає `NaN` (у JSON — `null`), а `"false"` — `false`, і помилки немає. Для суворої перевірки потрібні `ParseIntPipe`/`ParseBoolPipe`.

23. Результат:

   ```text
   GET /?implicit=false&explicit=false
   → 200 {"implicit":true,"explicit":false}
   ```

24. Результат:

   ```text
   POST /books {"title":"Dune","author":{"name":42,"extra":"kept?"}}
   → 201 {"title":"Dune","author":{"name":42,"extra":"kept?"}}
   ```

25. Результат:

   ```text
   POST /bulk [{"email":"not-an-email","admin":true}]
   → 201 {"count":1,"first":{"email":"not-an-email","admin":true}}
   ```

26. Результат:

   ```text
   POST /companies {"name":1,"contact":{"email":"x"}}
   → 400 {"message":{"name":["name must be a string"],"contact.email":["email must be an email"]},"error":"Bad Request","statusCode":400}
   ```

27. Результат:

   ```text
   POST /login {"email":"x"}
   → 400 {"message":"Bad Request","statusCode":400}
   ```

28. Один з розв'язків:

   ```ts
   import { Body, Controller, Module, Post, ValidationPipe } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { IsArray, IsInt, IsNotEmpty, IsOptional, IsString, Length, Min } from "class-validator";
   
   class CreateEventDto {
     @IsString()
     @Length(3, 100)
     title: string;
   
     @IsInt()
     @Min(1)
     seats: number;
   
     @IsOptional()
     @IsArray()
     @IsString({ each: true })
     @IsNotEmpty({ each: true })
     tags?: string[];
   }
   
   @Controller("events")
   class EventsController {
     @Post()
     create(@Body() dto: CreateEventDto) {
       return dto;
     }
   }
   
   @Module({ controllers: [EventsController] })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule);
   app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
   await app.listen(3000);
   ```

   Перевірка:

   ```text
   POST /events {"title":"NestConf","seats":100,"tags":["node","ts"]}
   → 201 {"title":"NestConf","seats":100,"tags":["node","ts"]}
   POST /events {"title":"No","seats":0,"tags":[""],"price":5}
   → 400 {"message":["property price should not exist","title must be longer than or equal to 3 characters","seats must not be less than 1","each value in tags should not be empty"],"error":"Bad Request","statusCode":400}
   ```

29. Без `whitelist` обробник отримує всі поля, які надіслав клієнт, а не лише описані в DTO. Якщо тіло далі передається в ORM (`repository.save({ ...dto })`), клієнт може змінити поля, на які не має права (`isAdmin`, `balance`, `ownerId`) — це вразливість mass assignment. `whitelist` прибирає поля без декораторів валідації мовчки; `forbidNonWhitelisted` (разом із `whitelist`) замість цього відповідає 400 з переліком зайвих полів — суворіше і зручніше для налагодження клієнтів, але ламає клієнтів, які надсилають щось зайве.

30. Результат:

   ```text
   GET /?page=2
   → 400 {"message":["page must not be less than 1","page must be an integer number"],"error":"Bad Request","statusCode":400}
   ```
   Значення query — завжди рядки. Без `transform` і `@Type(() => Number)` (або `enableImplicitConversion`) `"2"` не проходить `@IsInt()`.

31. Результат:

   ```text
   POST /bulk [{"email":"x"},{"email":"a@example.com"},{"email":"y"}]
   → 400 {"message":["[0] email must be an email","[2] email must be an email"],"error":"Bad Request","statusCode":400}
   ```

32. Результат:

   ```text
   POST /reset {"password":"secret123","confirmPassword":"secret123"}
   → 201 {"ok":true}
   POST /reset {"password":"secret123","confirmPassword":"secret124"}
   → 400 {"message":["confirmPassword must match password"],"error":"Bad Request","statusCode":400}
   ```

33. Результат:

   ```text
   GET /
   X-Tenant-Id: acme
   GET /
   X-Tenant-Id: acme
   → 200 {"tenantId":"acme"}
   → 400 {"message":["Invalid string: must match pattern /^t-\\d+$/"],"error":"Bad Request","statusCode":400}
   ```
   За замовчуванням pipes не чіпають параметри власних декораторів (`type: "custom"`) — вони вже містять оброблені дані. Опція `validateCustomDecorators` вмикає перевірку.

34. Один з розв'язків:

   ```ts
   import { Body, Controller, Module, Post, ValidationPipe } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { IsIn, IsNumber, IsOptional, IsPositive, IsString, MaxLength } from "class-validator";
   
   class TransferDto {
     @IsNumber({ maxDecimalPlaces: 2 })
     @IsPositive()
     amount: number;
   
     @IsIn(["UAH", "EUR", "USD"])
     currency: string;
   
     @IsOptional()
     @IsString()
     @MaxLength(140)
     note?: string;
   }
   
   @Controller("transfers")
   class TransfersController {
     @Post()
     create(@Body() dto: TransferDto) {
       return { amount: dto.amount, currency: dto.currency, note: dto.note ?? null };
     }
   }
   
   @Module({ controllers: [TransfersController] })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule);
   app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
   await app.listen(3000);
   ```

   Перевірка:

   ```text
   POST /transfers {"amount":10.5,"currency":"EUR"}
   → 201 {"amount":10.5,"currency":"EUR","note":null}
   POST /transfers {"amount":10.555,"currency":"GBP"}
   → 400 {"message":["amount must be a number conforming to the specified constraints","currency must be one of the following values: UAH, EUR, USD"],"error":"Bad Request","statusCode":400}
   ```

35. Результат:

   ```text
   PATCH /products {"stock":-1}
   → 400 {"message":["stock must not be less than 0"],"error":"Bad Request","statusCode":400}
   PATCH /products {"name":null}
   → 200 {"name":null}
   PATCH /products {}
   → 200 {}
   ```

36. Результат:

   ```text
   POST /signup {"name":"Ann","role":"admin"}
   → 400 {"message":["property role should not exist"],"error":"Bad Request","statusCode":400}
   ```

37. Результат:

   ```text
   POST /notes {"text":"","extra":1}
   → 400 {"message":["text: Too small: expected string to have >=1 characters"],"error":"Bad Request","statusCode":400}
   POST /notes {"text":"hi","extra":1}
   → 201 {"text":"hi"}
   GET /notes/5
   → 200 {"id":5,"full":"no"}
   GET /notes/5.5?full=maybe
   → 400 {"message":["Invalid option: expected one of \"yes\"|\"no\""],"error":"Bad Request","statusCode":400}
   ```

38. Результат:

   ```text
   POST / {"age":5}
   → 201 {"received":{"age":5}}
   ```
   Схема в декораторі — лише метадані. Перевіряє її `StandardSchemaValidationPipe`, і його треба зареєструвати (глобально, на контролері, методі або параметрі).

39. Результат:

   ```text
   POST /object {"name":"Ann","admin":true}
   → 201 {"name":"Ann"}
   POST /strict {"name":"Ann","admin":true}
   → 400 {"message":["Unrecognized key: \"admin\""],"error":"Bad Request","statusCode":400}
   POST /loose {"name":"Ann","admin":true}
   → 201 {"name":"Ann","admin":true}
   ```

40. Результат:

   ```text
   GET /?q=%20%20lamp%20
   → 200 {"page":1,"q":"lamp"}
   GET /?q=%20%20lamp%20
   → 200 {"q":"  lamp "}
   ```

41. Результат:

   ```text
   POST /bulk [{"email":"a@example.com"},{"email":"oops"}]
   → 400 {"message":["1.email: Invalid email address"],"error":"Bad Request","statusCode":400}
   POST /bulk []
   → 400 {"message":["Too small: expected array to have >=1 items"],"error":"Bad Request","statusCode":400}
   ```

42. Результат:

   ```text
   POST /legacy {"name":1}
   → 400 {"message":["name must be a string"],"error":"Bad Request","statusCode":400}
   POST /modern {"name":1}
   → 400 {"message":["name: Invalid input: expected string, received number"],"error":"Bad Request","statusCode":400}
   POST /modern {"name":"Ann","x":1}
   → 201 {"name":"Ann"}
   ```

43. Один з розв'язків:

   ```ts
   import { Controller, Get, Module, Query, StandardSchemaValidationPipe } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { z } from "zod";
   
   const listOrdersSchema = z.object({
     status: z.enum(["new", "paid", "shipped"]).optional(),
     from: z.coerce.date().optional(),
     limit: z.coerce.number().int().min(1).max(50).default(10),
   });
   type ListOrdersQuery = z.infer<typeof listOrdersSchema>;
   
   @Controller("orders")
   class OrdersController {
     @Get()
     list(@Query({ schema: listOrdersSchema }) query: ListOrdersQuery) {
       return { status: query.status ?? null, from: query.from?.toISOString() ?? null, limit: query.limit };
     }
   }
   
   @Module({ controllers: [OrdersController] })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule);
   app.useGlobalPipes(new StandardSchemaValidationPipe());
   await app.listen(3000);
   ```

   Перевірка:

   ```text
   GET /orders
   → 200 {"status":null,"from":null,"limit":10}
   GET /orders?status=paid&from=2026-12-01&limit=5
   → 200 {"status":"paid","from":"2026-12-01T00:00:00.000Z","limit":5}
   GET /orders?limit=100
   → 400 {"message":["limit: Too big: expected number to be <=50"],"error":"Bad Request","statusCode":400}
   ```

44. Результат:

   ```text
   PATCH /products {"price":10,"secret":"x"}
   → 200 {"price":10}
   PATCH /products {"price":-1}
   → 400 {"message":["price: Too small: expected number to be >0"],"error":"Bad Request","statusCode":400}
   ```

45. Результат:

   ```text
   POST /users {"email":"taken@example.com"}
   → 409 {"message":"email already registered","error":"Conflict","statusCode":409}
   POST /users {"email":"new@example.com"}
   → 201 {"created":"new@example.com"}
   ```
   Технічно працює, але перевірка унікальності тут — бізнес-правило, а не форма даних: між pipe і записом інший запит може зайняти email (гонка), тож перевірку все одно доведеться робити в сервісі або через унікальний індекс бази. Pipes краще лишити для формату.

46. Формат email — pipe (валідація форми вхідних даних, однакова для будь-якого стану системи). Чи має поточний користувач право створювати користувачів — guard (рішення про доступ до обробника, виконується до pipes). Чи зайнятий email — сервіс (бізнес-правило, що залежить від стану бази; надійно гарантується унікальним індексом і обробкою помилки як `ConflictException`).

47. Результат:

   ```text
   POST /messages hello
   → 400 {"message":["text must be a string"],"error":"Bad Request","statusCode":400}
   ```

48. Результат:

   ```text
   POST /area {"width":3,"height":4}
   → 201 {"area":"no method"}
   POST /area {"width":3,"height":4}
   → 201 {"area":12}
   ```

49. `StandardSchemaValidationPipe` зі схемами Zod (або Valibot). Схеми — звичайні об'єкти без декораторів і рефлексії, тож їх можна винести в спільний пакет (монорепозиторій, `packages/contracts`) і імпортувати і на бекенді (`@Body({ schema: createUserSchema })`), і на фронтенді (валідація форм, `z.infer` для типів). Похідні варіанти будуються методами `.partial()`, `.pick()`, `.omit()`, `.extend()`. Глобально реєструється `new StandardSchemaValidationPipe()` (або через `APP_PIPE`), а для єдиного формату помилок — `exceptionFactory`.

50. Один з розв'язків:

   ```ts
   import { BadRequestException, Controller, Get, Injectable, Module, PipeTransform, Query } from "@nestjs/common";
   
   @Injectable()
   class ParseCsvIdsPipe implements PipeTransform<string | undefined, number[]> {
     transform(value: string | undefined) {
       if (!value) throw new BadRequestException("ids are required");
       const ids = value.split(",").map((item) => {
         const id = Number(item);
         if (!Number.isInteger(id) || id <= 0) throw new BadRequestException(`Invalid id: ${item}`);
         return id;
       });
       return [...new Set(ids)].sort((a, b) => a - b);
     }
   }
   
   @Controller()
   class AppController {
     @Get("batch")
     batch(@Query("ids", ParseCsvIdsPipe) ids: number[]) {
       return { ids };
     }
   }
   
   @Module({ controllers: [AppController] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /batch?ids=3,1,3,2
   → 200 {"ids":[1,2,3]}
   GET /batch
   → 400 {"message":"ids are required","error":"Bad Request","statusCode":400}
   GET /batch?ids=1,-4
   → 400 {"message":"Invalid id: -4","error":"Bad Request","statusCode":400}
   ```
