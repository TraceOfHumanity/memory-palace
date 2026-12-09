# NestJS: OpenAPI і Swagger

OpenAPI — машиночитний опис HTTP API: які є шляхи й методи, які параметри й тіла вони приймають, що повертають, як автентифікуватися. З одного документа виходять інтерактивна документація (Swagger UI), згенеровані клієнти для фронтенду й інших сервісів, перевірки контракту в CI. Пакет `@nestjs/swagger` будує цей документ з того, що вже є в коді: маршрутів, декораторів параметрів, DTO-класів. Ця нотатка — про те, що він бачить сам, чого не бачить і як зробити документ точним.

Пов'язані нотатки: [NestJS — зміст](NestJS%20—%20зміст.md), [controllers.md](controllers.md), [pipes-and-validation.md](pipes-and-validation.md), [serialization.md](serialization.md), [http-features.md](http-features.md), [authentication.md](authentication.md), [custom-decorators-and-execution-context.md](custom-decorators-and-execution-context.md), [testing.md](testing.md).

Під прикладами стоїть блок результатів: `▶` — вивід `console.log`, `💥` — виняток, що завершив програму, `✗ рядок N, TSxxxx` — помилка компіляції TypeScript. Фрагменти документа виводяться як JSON.

---

## 1. Документ і Swagger UI

Три кроки: базова частина документа (`DocumentBuilder`), збирання повного документа з маршрутів застосунку (`SwaggerModule.createDocument`) і роздача (`SwaggerModule.setup`).

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

@Controller("cats")
class CatsController {
  @Get()
  list() {
    return [];
  }
}

@Module({ controllers: [CatsController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
const config = new DocumentBuilder().setTitle("Cats API").setDescription("Cats and their owners").setVersion("1.0").build();
const document = SwaggerModule.createDocument(app, config);

console.log(document.openapi, JSON.stringify(document.info));
console.log(JSON.stringify(document.paths, null, 2));
```

```text
▶ 3.0.0 {"title":"Cats API","description":"Cats and their owners","version":"1.0","contact":{}}
▶ {
▶   "/cats": {
▶     "get": {
▶       "operationId": "CatsController_list",
▶       "parameters": [],
▶       "responses": {
▶         "200": {
▶           "description": ""
▶         }
▶       },
▶       "tags": [
▶         "Cats"
▶       ]
▶     }
▶   }
▶ }
```

Навіть без жодного декоратора `@nestjs/swagger` знайшов маршрут, згенерував `operationId` (`Контролер_метод`), тег із назви контролера без суфікса `Controller` і відповідь 200 — без схеми тіла, бо тип повернення методу йому невідомий.

`setup(path, app, documentOrFactory)` реєструє три маршрути: UI за `path`, документ за `path-json` і `path-yaml`. Замість готового документа краще передавати **фабрику**: документ будується при першому запиті, а не під час старту.

Найважливіше про безпеку: ці маршрути реєструються напряму в HTTP-адаптері, повз конвеєр Nest. **Guard'и для них не виконуються** — навіть глобальні:

```ts
import { CanActivate, Controller, Get, Injectable, Module } from "@nestjs/common";
import { APP_GUARD, NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

@Injectable()
class DenyAll implements CanActivate {
  canActivate() {
    return false;
  }
}

@Controller("cats")
class CatsController {
  @Get()
  list() {
    return [];
  }
}

@Module({ controllers: [CatsController], providers: [{ provide: APP_GUARD, useClass: DenyAll }] })
class AppModule {}

const app = await NestFactory.create(AppModule);
SwaggerModule.setup("docs", app, () => SwaggerModule.createDocument(app, new DocumentBuilder().build()));
await app.listen(0);

const url = await app.getUrl();
for (const path of ["/cats", "/docs", "/docs-json", "/docs-yaml"]) {
  const res = await fetch(url + path);
  console.log(path, res.status, res.headers.get("content-type"));
}
await app.close();
```

```text
▶ /cats 403 application/json; charset=utf-8
▶ /docs 200 text/html; charset=utf-8
▶ /docs-json 200 application/json; charset=utf-8
▶ /docs-yaml 200 text/yaml; charset=utf-8
```

API закрите, документація — ні. Документ розкриває всі маршрути, зокрема адміністративні, тож у продакшені `setup` або не викликають (`if (process.env.NODE_ENV !== "production")`), або ставлять перед **усіма трьома** шляхами власний middleware, зареєстрований до `setup()`. Інші опції `setup`: `jsonDocumentUrl`/`yamlDocumentUrl` (інші адреси документа), `ui: false` (лише документ), `raw: ["json"]` (лише JSON), `useGlobalPrefix: true` (додати глобальний префікс до цих шляхів), `patchDocumentOnRequest` (змінити документ для конкретного запиту).

---

## 2. Як `@nestjs/swagger` бачить моделі

Модель тіла чи відповіді — це клас. Але TypeScript під час виконання не зберігає списку властивостей класу: метадані `design:type` з'являються лише на властивостях **з декоратором**. Тому клас без декораторів стає порожньою схемою:

```ts
import { Body, Controller, Module, Post } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApiProperty, DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

class PlainDto {
  name: string;
  age: number;
}

class DocumentedDto {
  @ApiProperty()
  name: string;

  @ApiProperty()
  age: number;
}

@Controller("pets")
class PetsController {
  @Post("plain")
  plain(@Body() dto: PlainDto) {
    return dto;
  }

  @Post("documented")
  documented(@Body() dto: DocumentedDto) {
    return dto;
  }
}

@Module({ controllers: [PetsController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
console.log(JSON.stringify(document.components?.schemas, null, 2));
```

```text
▶ {
▶   "PlainDto": {
▶     "type": "object",
▶     "properties": {}
▶   },
▶   "DocumentedDto": {
▶     "type": "object",
▶     "properties": {
▶       "name": {
▶         "type": "string"
▶       },
▶       "age": {
▶         "type": "number"
▶       }
▶     },
▶     "required": [
▶       "name",
▶       "age"
▶     ]
▶   }
▶ }
```

Що `@ApiProperty()` виводить сам, а що треба вказати:

```ts
import { Body, Controller, Module, Post } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApiProperty, ApiPropertyOptional, DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

enum Role {
  Admin = "admin",
  User = "user",
}

class Address {
  @ApiProperty()
  city: string;
}

class CreateUserDto {
  @ApiProperty({ example: "ann@example.com", description: "Login email" })
  email: string;

  @ApiProperty({ minimum: 18, maximum: 120 })
  age: number;

  @ApiPropertyOptional()
  nickname?: string;

  @ApiProperty()
  scores: number[];

  @ApiProperty({ type: [Number] })
  scoresTyped: number[];

  @ApiProperty({ enum: Role, enumName: "Role" })
  role: Role;

  @ApiProperty()
  birthday: Date;

  @ApiProperty()
  address: Address;

  @ApiProperty({ type: String, nullable: true })
  bio: string | null;
}

@Controller("users")
class UsersController {
  @Post()
  create(@Body() dto: CreateUserDto) {
    return dto;
  }
}

@Module({ controllers: [UsersController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
console.log(JSON.stringify(document.components?.schemas, null, 2));
```

```text
▶ {
▶   "Role": {
▶     "type": "string",
▶     "enum": [
▶       "admin",
▶       "user"
▶     ]
▶   },
▶   "Address": {
▶     "type": "object",
▶     "properties": {
▶       "city": {
▶         "type": "string"
▶       }
▶     },
▶     "required": [
▶       "city"
▶     ]
▶   },
▶   "CreateUserDto": {
▶     "type": "object",
▶     "properties": {
▶       "email": {
▶         "type": "string",
▶         "example": "ann@example.com",
▶         "description": "Login email"
▶       },
▶       "age": {
▶         "type": "number",
▶         "minimum": 18,
▶         "maximum": 120
▶       },
▶       "nickname": {
▶         "type": "string"
▶       },
▶       "scores": {
▶         "type": "array",
▶         "items": {
▶           "type": "string"
▶         }
▶       },
▶       "scoresTyped": {
▶         "type": "array",
▶         "items": {
▶           "type": "number"
▶         }
▶       },
▶       "role": {
▶         "allOf": [
▶           {
▶             "$ref": "#/components/schemas/Role"
▶           }
▶         ]
▶       },
▶       "birthday": {
▶         "format": "date-time",
▶         "type": "string"
▶       },
▶       "address": {
▶         "$ref": "#/components/schemas/Address"
▶       },
▶       "bio": {
▶         "type": "string",
▶         "nullable": true
▶       }
▶     },
▶     "required": [
▶       "email",
▶       "age",
▶       "scores",
▶       "scoresTyped",
▶       "role",
▶       "birthday",
▶       "address",
▶       "bio"
▶     ]
▶   }
▶ }
```

Розберемо результат:

- **Рядок, число, булеве, `Date`, клас** — тип береться з `design:type`. `Date` стає `string` з `format: date-time` — так дата і йде по JSON. Клас стає `$ref` на окрему схему.
- **Масив** — у метаданих лише `Array`, без типу елементів. `@nestjs/swagger` у такому разі пише `items: { type: "string" }` — для `number[]` це **неправда**. Тип елементів вказують явно: `type: [Number]` або `type: Number, isArray: true`.
- **Необов'язковість** — `?` у TypeScript під час виконання не видно. `@ApiPropertyOptional()` (або `required: false`) прибирає поле з `required`.
- **Enum** — `enum: Role` дає список значень. З `enumName` enum стає окремою схемою і використовується через `$ref`, тож генератор клієнтів створить один тип `Role`, а не копію на кожне поле.
- **Об'єднання з `null`** — для `string | null` метадані дають `Object`, тож `type` і `nullable: true` вказують явно.
- `description`, `example`, `minimum`, `maxLength`, `pattern`, `format`, `default`, `deprecated` — ключі схеми OpenAPI, які `@ApiProperty` переносить як є.

**Цикли між класами.** Клас, що посилається сам на себе, працює. Але якщо `Author` посилається на `Book`, а `Book` — на `Author`, в ESM ламається вже **завантаження модуля**: метадані `design:type` звертаються до класу, оголошеного нижче, і він ще в «мертвій зоні»:

```ts
import { ApiProperty } from "@nestjs/swagger";

class Author {
  @ApiProperty()
  name: string;

  @ApiProperty()
  latest: Book;
}

class Book {
  @ApiProperty()
  title: string;

  @ApiProperty()
  author: Author;
}

console.log("loaded");
```

```text
💥 ReferenceError: Cannot access 'Book' before initialization
```

Рішення з двох частин: лінива функція `type: () => Book`, щоб `@nestjs/swagger` дізнався тип пізніше, і тип-обгортка в анотації властивості, щоб TypeScript записав у метадані `Object`, а не `Book`:

```ts
import { Body, Controller, Module, Post } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApiProperty, DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

type Ref<T> = T;

class Author {
  @ApiProperty()
  name: string;

  @ApiProperty({ type: () => Book })
  latest: Ref<Book>;
}

class Book {
  @ApiProperty()
  title: string;

  @ApiProperty({ type: () => Author })
  author: Author;
}

@Controller("authors")
class AuthorsController {
  @Post()
  create(@Body() dto: Author) {
    return dto;
  }
}

@Module({ controllers: [AuthorsController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
console.log(JSON.stringify(document.components?.schemas));
```

```text
▶ {"Author":{"type":"object","properties":{"name":{"type":"string"},"latest":{"$ref":"#/components/schemas/Book"}},"required":["name","latest"]},"Book":{"type":"object","properties":{"title":{"type":"string"},"author":{"$ref":"#/components/schemas/Author"}},"required":["title","author"]}}
```

Масиви (`books: Book[]`) такої проблеми не мають — у метаданих там `Array`, — але `type: () => [Book]` їм однаково потрібен, щоб описати тип елементів.

---

## 3. Параметри: шлях, query, заголовки

`@Param()`, `@Query()`, `@Headers()` перетворюються на параметри операції. Тип береться з типу параметра методу (після pipes Nest не дивиться — лише на анотацію). Query-DTO розгортається в окремі параметри за його властивостями з `@ApiProperty`.

```ts
import { Controller, Get, Module, Param, ParseIntPipe, Query } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApiPropertyOptional, ApiQuery, DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

class ListQuery {
  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 20 })
  limit?: number;

  @ApiPropertyOptional()
  search?: string;
}

@Controller("books")
class BooksController {
  @Get()
  list(@Query() query: ListQuery) {
    return [];
  }

  @Get(":id")
  one(@Param("id", ParseIntPipe) id: number, @Query("expand") expand?: boolean) {
    return {};
  }

  @Get(":id/reviews")
  @ApiQuery({ name: "sort", required: false, enum: ["new", "top"] })
  reviews(@Param("id") id: string, @Query("sort") sort?: "new" | "top") {
    return [];
  }
}

@Module({ controllers: [BooksController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
for (const [path, item] of Object.entries(document.paths)) {
  console.log(path, JSON.stringify(item.get?.parameters));
}
```

```text
▶ /books [{"name":"limit","required":false,"in":"query","schema":{"minimum":1,"maximum":100,"default":20,"type":"number"}},{"name":"search","required":false,"in":"query","schema":{"type":"string"}}]
▶ /books/{id} [{"name":"id","required":true,"in":"path","schema":{"type":"number"}},{"name":"expand","required":true,"in":"query","schema":{"type":"boolean"}}]
▶ /books/{id}/reviews [{"name":"id","required":true,"in":"path","schema":{"type":"string"}},{"name":"sort","required":false,"in":"query","schema":{"enum":["new","top"],"type":"string"}}]
```

Зверніть увагу на `expand?: boolean`: необов'язковий параметр методу позначено `required: true`, бо `?` під час виконання не видно. Явний `@ApiQuery({ name, required: false })` виправляє це (як у третьому маршруті) і задає те, чого немає в типі: `enum`, `description`, `example`. Для `sort?: "new" | "top"` без `@ApiQuery` тип був би `Object` — об'єднання літералів метадані теж не зберігають.

Заголовки, які читає guard чи middleware, у сигнатурі методу не видно; їх описують через `@ApiHeader({ name: "X-Tenant-Id", required: true })` на методі чи контролері або глобально — `DocumentBuilder.addGlobalParameters({ name: "X-Tenant-Id", in: "header" })`.

---

## 4. Відповіді

Без підказок документ знає лише статус за замовчуванням: 200 для `GET`, 201 для `POST`, код із `@HttpCode()`. Тип повернення методу (`Promise<Cat[]>`) під час виконання недоступний, тож схему відповіді задають явно:

```ts
import { Controller, Delete, Get, HttpCode, Module, Param } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApiNotFoundResponse, ApiOkResponse, ApiProperty, DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

class CatView {
  @ApiProperty()
  id: number;

  @ApiProperty()
  name: string;
}

class ErrorView {
  @ApiProperty({ example: 404 })
  statusCode: number;

  @ApiProperty({ example: "Cat 7 not found" })
  message: string;
}

@Controller("cats")
class CatsController {
  @Get()
  @ApiOkResponse({ type: [CatView] })
  list() {
    return [];
  }

  @Get(":id")
  @ApiOkResponse({ type: CatView, description: "The cat" })
  @ApiNotFoundResponse({ type: ErrorView })
  one(@Param("id") id: string) {
    return {};
  }

  @Delete(":id")
  @HttpCode(204)
  remove(@Param("id") id: string) {}
}

@Module({ controllers: [CatsController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
const config = new DocumentBuilder().addGlobalResponse({ status: 500, description: "Unexpected error" }).build();
const document = SwaggerModule.createDocument(app, config);
console.log(JSON.stringify(document.paths["/cats"].get?.responses));
console.log(JSON.stringify(document.paths["/cats/{id}"].get?.responses));
console.log(JSON.stringify(document.paths["/cats/{id}"].delete?.responses));
```

```text
▶ {"200":{"description":"","content":{"application/json":{"schema":{"type":"array","items":{"$ref":"#/components/schemas/CatView"}}}}},"500":{"description":"Unexpected error"}}
▶ {"200":{"description":"The cat","content":{"application/json":{"schema":{"$ref":"#/components/schemas/CatView"}}}},"404":{"description":"","content":{"application/json":{"schema":{"$ref":"#/components/schemas/ErrorView"}}}},"500":{"description":"Unexpected error"}}
▶ {"204":{"description":""},"500":{"description":"Unexpected error"}}
```

`@ApiResponse({ status, type, description })` і скорочення на кожен статус (`@ApiOkResponse`, `@ApiCreatedResponse`, `@ApiNoContentResponse`, `@ApiBadRequestResponse`, `@ApiUnauthorizedResponse`, `@ApiForbiddenResponse`, `@ApiNotFoundResponse`, `@ApiConflictResponse`, `@ApiTooManyRequestsResponse`…) можна ставити й на контролер — тоді вони діють для всіх його методів. `addGlobalResponse` — для того, що може повернути будь-який маршрут (500, 401 при глобальному guard'і).

**Узагальнені відповіді.** `PaginatedDto<T>` не описати одним класом: дженерики під час виконання стерті. Описують через композицію схем — `allOf` з `$ref` на загальну частину і властивість `items` з типом конкретної моделі. `getSchemaPath(Class)` повертає `#/components/schemas/Class`; класи, на які посилаються лише через `$ref`, реєструють через `@ApiExtraModels`. Усе це загортають у власний декоратор:

```ts
import { Controller, Get, Module, Type, applyDecorators } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApiExtraModels, ApiOkResponse, ApiProperty, DocumentBuilder, SwaggerModule, getSchemaPath } from "@nestjs/swagger";

class Page<T> {
  @ApiProperty()
  total: number;

  @ApiProperty()
  offset: number;

  items: T[];
}

class OrderView {
  @ApiProperty()
  id: string;

  @ApiProperty()
  amount: number;
}

function ApiPageResponse<TModel extends Type<unknown>>(model: TModel) {
  return applyDecorators(
    ApiExtraModels(Page, model),
    ApiOkResponse({
      schema: {
        title: `PageOf${model.name}`,
        allOf: [{ $ref: getSchemaPath(Page) }, { properties: { items: { type: "array", items: { $ref: getSchemaPath(model) } } } }],
      },
    }),
  );
}

@Controller("orders")
class OrdersController {
  @Get()
  @ApiPageResponse(OrderView)
  list(): Page<OrderView> {
    return { total: 0, offset: 0, items: [] };
  }
}

@Module({ controllers: [OrdersController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
console.log(JSON.stringify(document.paths["/orders"].get?.responses["200"], null, 2));
console.log(Object.keys(document.components?.schemas ?? {}));
```

```text
▶ {
▶   "description": "",
▶   "content": {
▶     "application/json": {
▶       "schema": {
▶         "title": "PageOfOrderView",
▶         "allOf": [
▶           {
▶             "$ref": "#/components/schemas/Page"
▶           },
▶           {
▶             "properties": {
▶               "items": {
▶                 "type": "array",
▶                 "items": {
▶                   "$ref": "#/components/schemas/OrderView"
▶                 }
▶               }
▶             }
▶           }
▶         ]
▶       }
▶     }
▶   }
▶ }
▶ [ 'Page', 'OrderView' ]
```

`title` у схемі дає генераторам клієнтів назву для типу (`PageOfOrderView`); без неї вони створюють анонімний тип для кожного маршруту.

---

## 5. Похідні DTO: `PartialType` та інші

`PartialType`, `PickType`, `OmitType`, `IntersectionType` створюють нові класи з властивостей існуючого — разом із правилами `class-validator` і `class-transformer`. Є дві версії: у `@nestjs/mapped-types` і в `@nestjs/swagger`. Перша нічого не знає про метадані OpenAPI, і похідна схема вийде порожньою:

```ts
import { Body, Controller, Module, Patch } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { PartialType as PlainPartialType } from "@nestjs/mapped-types";
import { ApiProperty, DocumentBuilder, OmitType, PartialType, SwaggerModule } from "@nestjs/swagger";

class CreateProductDto {
  @ApiProperty()
  title: string;

  @ApiProperty()
  price: number;

  @ApiProperty()
  sku: string;
}

class UpdateFromMappedTypes extends PlainPartialType(CreateProductDto) {}
class UpdateFromSwagger extends PartialType(CreateProductDto) {}
class UpdateWithoutSku extends PartialType(OmitType(CreateProductDto, ["sku"] as const)) {}

@Controller("products")
class ProductsController {
  @Patch("a")
  a(@Body() dto: UpdateFromMappedTypes) {}

  @Patch("b")
  b(@Body() dto: UpdateFromSwagger) {}

  @Patch("c")
  c(@Body() dto: UpdateWithoutSku) {}
}

@Module({ controllers: [ProductsController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
const schemas = SwaggerModule.createDocument(app, new DocumentBuilder().build()).components?.schemas ?? {};
for (const name of ["UpdateFromMappedTypes", "UpdateFromSwagger", "UpdateWithoutSku"]) {
  console.log(name, JSON.stringify(schemas[name]));
}
```

```text
▶ UpdateFromMappedTypes {"type":"object","properties":{}}
▶ UpdateFromSwagger {"type":"object","properties":{"title":{"type":"string"},"price":{"type":"number"},"sku":{"type":"string"}}}
▶ UpdateWithoutSku {"type":"object","properties":{"title":{"type":"string"},"price":{"type":"number"}}}
```

Правило: у проєкті з OpenAPI похідні типи імпортують **лише** з `@nestjs/swagger`. Версія з `@nestjs/swagger` переносить і валідацію, тож окремо `@nestjs/mapped-types` не потрібен.

---

## 6. Операції: теги, опис, `operationId`, приховування

```ts
import { Body, Controller, Get, Module, Post } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApiExcludeEndpoint, ApiHideProperty, ApiOperation, ApiProperty, ApiTags, DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

class InviteDto {
  @ApiProperty()
  email: string;

  @ApiHideProperty()
  internalNote?: string;
}

@ApiTags("Team")
@Controller("members")
class MembersController {
  @Post("invite")
  @ApiOperation({ summary: "Invite a member", description: "Sends an email with a one-time link." })
  invite(@Body() dto: InviteDto) {}

  @Post("invite-legacy")
  @ApiOperation({ summary: "Old invite flow", deprecated: true })
  inviteLegacy(@Body() dto: InviteDto) {}

  @Get("debug")
  @ApiExcludeEndpoint()
  debug() {}
}

@Module({ controllers: [MembersController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
const document = SwaggerModule.createDocument(app, new DocumentBuilder().build(), {
  operationIdFactory: (controllerKey, methodKey) => methodKey,
});
for (const [path, item] of Object.entries(document.paths)) {
  const op = item.post ?? item.get;
  console.log(path, op?.operationId, op?.summary, op?.deprecated ?? false, JSON.stringify(op?.tags));
}
console.log(JSON.stringify(document.components?.schemas?.InviteDto));
```

```text
▶ /members/invite invite Invite a member false ["Team"]
▶ /members/invite-legacy inviteLegacy Old invite flow true ["Team"]
▶ {"type":"object","properties":{"email":{"type":"string"}},"required":["email"]}
```

- `@ApiTags` групує операції в UI і в згенерованому клієнті (зазвичай один тег — один клас-клієнт). Без нього тег береться з назви контролера (`autoTagControllers`).
- `operationId` стає назвою методу в згенерованому клієнті. Типовий `MembersController_invite` незручний; `operationIdFactory` з `methodKey` дає `invite`, але тоді назви методів мають бути унікальними **на весь застосунок** — інакше два `findAll` зіллються в клієнті.
- `@ApiExcludeEndpoint()` / `@ApiExcludeController()` прибирають службові маршрути; `@ApiHideProperty()` — поле з моделі.
- `deprecated: true` — сигнал клієнтам до міграції; разом із версіонуванням API це основний інструмент еволюції контракту.

---

## 7. Безпека в документі

Документ описує, **як** автентифікуватися, щоб Swagger UI міг підставляти токен, а генератор клієнта — додавати заголовок. Схема реєструється в `DocumentBuilder`, а прив'язується до операцій декоратором:

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApiBearerAuth, ApiSecurity, DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

@ApiBearerAuth()
@Controller("profile")
class ProfileController {
  @Get()
  me() {}
}

@ApiSecurity("api-key")
@Controller("reports")
class ReportsController {
  @Get()
  list() {}
}

@Controller("health")
class HealthController {
  @Get()
  check() {}
}

@Module({ controllers: [ProfileController, ReportsController, HealthController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
const config = new DocumentBuilder()
  .addBearerAuth()
  .addApiKey({ type: "apiKey", in: "header", name: "X-API-Key" }, "api-key")
  .build();
const document = SwaggerModule.createDocument(app, config);
console.log(JSON.stringify(document.components?.securitySchemes));
for (const [path, item] of Object.entries(document.paths)) {
  console.log(path, JSON.stringify(item.get?.security ?? null));
}
```

```text
▶ {"bearer":{"scheme":"bearer","bearerFormat":"JWT","type":"http"},"api-key":{"type":"apiKey","in":"header","name":"X-API-Key"}}
▶ /profile [{"bearer":[]}]
▶ /reports [{"api-key":[]}]
▶ /health null
```

Ім'я схеми в декораторі має збігатися з ім'ям у `DocumentBuilder` (`bearer` для `addBearerAuth()` за замовчуванням, `api-key` тут). Документ **нічого не захищає**: він лише описує. Розбіжність «у документі замок, а guard'а немає» тестами документації не ловиться — її ловлять e2e-тести на 401.

Якщо захищено все, крім кількох маршрутів, безпеку задають для всього документа — `DocumentBuilder.addSecurityRequirements("bearer")`, — а з публічних маршрутів знімають порожнім масивом: `@ApiOperation({ security: [] })`. Ще надійніше тримати один спільний декоратор `@Auth()` (див. [custom-decorators-and-execution-context.md](custom-decorators-and-execution-context.md)), що через `applyDecorators` ставить і guard, і `@ApiBearerAuth()`, і `@ApiUnauthorizedResponse()` — тоді документ і поведінка не розходяться.

---

## 8. Префікс, версії і кілька документів

Документ будується з **поточних** налаштувань застосунку. Префікс і версії, задані після `createDocument`, у документ не потрапляють:

```ts
import { Controller, Get, Module, VersioningType } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

@Controller({ path: "cats", version: "1" })
class CatsController {
  @Get()
  list() {
    return [];
  }
}

@Module({ controllers: [CatsController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.setGlobalPrefix("api");
const eager = SwaggerModule.createDocument(app, new DocumentBuilder().build());
app.enableVersioning({ type: VersioningType.URI });
const lazy = SwaggerModule.createDocument(app, new DocumentBuilder().build());
console.log(Object.keys(eager.paths), Object.keys(lazy.paths));
console.log(lazy.paths["/api/v1/cats"].get?.operationId);
```

```text
▶ [ '/api/cats' ] [ '/api/v1/cats' ]
▶ CatsController_list_v1
```

Саме тому `setup` отримує фабрику: документ збереться при першому запиті, коли все вже налаштовано. До `operationId` версіонованих маршрутів додається суфікс версії (`_v1`), щоб методи різних версій не зливалися. `ignoreGlobalPrefix: true` у третьому аргументі `createDocument` прибирає префікс зі шляхів (коли сервер у документі вже містить його: `addServer("https://api.example.com/api")`).

**Кілька документів.** Публічне API і внутрішнє (адмінка, службові маршрути) часто документують окремо. `include: [Module, ...]` бере лише маршрути контролерів цих модулів (без вкладених, якщо не вказано `deepScanRoutes: true`):

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

@Controller("products")
class ProductsController {
  @Get()
  list() {}
}

@Controller("admin/users")
class AdminUsersController {
  @Get()
  list() {}
}

@Module({ controllers: [ProductsController] })
class PublicModule {}

@Module({ controllers: [AdminUsersController] })
class AdminModule {}

@Module({ imports: [PublicModule, AdminModule] })
class AppModule {}

const app = await NestFactory.create(AppModule);
const publicDoc = SwaggerModule.createDocument(app, new DocumentBuilder().setTitle("Public").build(), { include: [PublicModule] });
const adminDoc = SwaggerModule.createDocument(app, new DocumentBuilder().setTitle("Admin").build(), { include: [AdminModule] });
console.log(Object.keys(publicDoc.paths), Object.keys(adminDoc.paths));
```

```text
▶ [ '/products' ] [ '/admin/users' ]
```

---

## 9. Standard Schema: Zod і Valibot

Якщо маршрут валідує тіло схемою через `@Body({ schema })` (див. [pipes-and-validation.md](pipes-and-validation.md)), `@nestjs/swagger` перетворює ту саму схему на JSON Schema. Zod 4.2+ уміє це сам (розширення Standard JSON Schema), тож налаштовувати нічого:

```ts
import { Body, Controller, Module, Post } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import * as v from "valibot";
import { z } from "zod";

const createTask = z.object({
  title: z.string().min(1).max(200),
  priority: z.enum(["low", "high"]).default("low"),
  tags: z.array(z.string()).max(5).optional(),
});

const createNote = v.object({ text: v.string() });
type CreateNote = v.InferOutput<typeof createNote>;

@Controller("tasks")
class TasksController {
  @Post()
  create(@Body({ schema: createTask }) dto: z.infer<typeof createTask>) {
    return dto;
  }

  @Post("notes")
  note(@Body({ schema: createNote }) dto: CreateNote) {
    return dto;
  }
}

@Module({ controllers: [TasksController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
console.log(JSON.stringify(document.paths["/tasks"].post?.requestBody, null, 2));
console.log(JSON.stringify(document.paths["/tasks/notes"].post?.requestBody));
```

```text
▶ {
▶   "required": true,
▶   "content": {
▶     "application/json": {
▶       "schema": {
▶         "type": "object",
▶         "properties": {
▶           "title": {
▶             "type": "string",
▶             "minLength": 1,
▶             "maxLength": 200
▶           },
▶           "priority": {
▶             "default": "low",
▶             "type": "string",
▶             "enum": [
▶               "low",
▶               "high"
▶             ]
▶           },
▶           "tags": {
▶             "maxItems": 5,
▶             "type": "array",
▶             "items": {
▶               "type": "string"
▶             }
▶           }
▶         },
▶         "required": [
▶           "title"
▶         ]
▶       }
▶     }
▶   }
▶ }
▶ {"required":true,"content":{"application/json":{"schema":{"$ref":"#/components/schemas/Object"}}}}
```

Схема Zod потрапила в документ повністю — з обмеженнями, enum, значенням за замовчуванням і необов'язковістю. Valibot такого розширення не має, і без конвертера документ описує тіло як порожній `Object` — мовчки, без помилки. Для нього в опціях `createDocument` задають `standardSchemaConverter` (наприклад, через `@valibot/to-json-schema`), що отримує схему і `schemaType` (`input` чи `output`) і повертає JSON Schema або `undefined`, щоб Nest спробував власне перетворення.

Тип параметра для Valibot винесено в псевдонім `CreateNote` не випадково. Запис `dto: v.InferOutput<typeof createNote>` прямо в сигнатурі змушує компілятор записати в `design:paramtypes` звернення до `v.InferOutput` під час виконання — а такого значення немає, і метадані містять `undefined`. Валідація працює, але `createDocument` падає з `TypeError`. Псевдонім типу компілятор розгортає, і в метадані потрапляє `Object`.

Перевага цього шляху — одна схема і для валідації, і для документа, і для типу TypeScript (`z.infer`): розійтися нема чому.

---

## 10. CLI-плагін: менше декораторів

Більшість `@ApiProperty()` дублює те, що вже є в TypeScript: тип, `?`, значення за замовчуванням, правила `class-validator`. CLI-плагін `@nestjs/swagger` аналізує код **під час компіляції** (у TypeScript AST типи ще є) і додає ці метадані сам. Підключається в `nest-cli.json`:

Файл `nest-cli.json`:

```json
{
  "collection": "@nestjs/schematics",
  "sourceRoot": "src",
  "compilerOptions": {
    "deleteOutDir": true,
    "plugins": [{ "name": "@nestjs/swagger", "options": { "classValidatorShim": true } }]
  }
}
```

DTO без жодного декоратора `@nestjs/swagger`:

Файл `src/create-user.dto.ts`:

```ts
import { IsEmail, Max, Min } from "class-validator";

export enum Role {
  Admin = "admin",
  User = "user",
}

export class CreateUserDto {
  @IsEmail()
  email: string;

  @Min(18)
  @Max(120)
  age: number;

  roles: Role[] = [];

  nickname?: string;
}
```

Файл `src/users.controller.ts`:

```ts
import { Body, Controller, Get, Param, Post } from "@nestjs/common";
import { CreateUserDto } from "./create-user.dto.js";

export class UserView {
  id: number;
  email: string;
}

@Controller("users")
export class UsersController {
  @Post()
  create(@Body() dto: CreateUserDto): UserView {
    return { id: 1, email: dto.email };
  }

  @Get(":id")
  one(@Param("id") id: string): Promise<UserView[]> {
    return Promise.resolve([]);
  }
}
```

Файл `src/main.ts`:

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { UsersController } from "./users.controller.js";

@Module({ controllers: [UsersController] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
console.log(JSON.stringify(document.components?.schemas, null, 2));
console.log(JSON.stringify(document.paths["/users/{id}"].get?.responses["200"]));
```

```sh
nest build && node dist/main.js
```

```text
{
  "CreateUserDto": {
    "type": "object",
    "properties": {
      "email": {
        "type": "string",
        "format": "email"
      },
      "age": {
        "type": "number",
        "minimum": 18,
        "maximum": 120
      },
      "roles": {
        "type": "array",
        "default": [],
        "items": {
          "type": "string",
          "enum": [
            "admin",
            "user"
          ]
        }
      },
      "nickname": {
        "type": "string"
      }
    },
    "required": [
      "email",
      "age",
      "roles"
    ]
  },
  "UserView": {
    "type": "object",
    "properties": {}
  }
}
{"description":"","content":{"application/json":{"schema":{"type":"array","items":{"$ref":"#/components/schemas/UserView"}}}}}
```

Що зробив плагін:

- кожна властивість DTO отримала `@ApiProperty` з типом; `?` став `required: false`; ініціалізатор `= []` — `default`; `Role[]` — масив enum'ів (тип елементів відомий з AST);
- `@IsEmail`, `@Min`, `@Max` перенесено у `format`, `minimum`, `maximum` (`classValidatorShim`);
- тип повернення методу контролера (`Promise<UserView[]>`, розгорнутий з проміса) став схемою відповіді.

І чого він не зробив: `UserView` — порожня схема. Плагін аналізує властивості лише у файлах із суфіксами `.dto.ts` і `.entity.ts` (налаштовується через `dtoFileNameSuffix`), а `UserView` оголошено в `users.controller.ts`. Моделі виносять у `*.dto.ts`.

Плагін працює лише в збірці через Nest CLI (`nest build`, `nest start`) або в webpack/`ts-loader` з його трансформером. Vitest, `tsx`, `ts-node` компілюють без нього — e2e-тест, що перевіряє документ, побачить порожні схеми. Для SWC-збірки плагін потребує `--type-check`; у монорепозиторіях метадані генерують окремо (`PluginMetadataGenerator`) і підвантажують через `SwaggerModule.loadPluginMetadata()`. Явний `@ApiProperty({...})` завжди перекриває згенероване.

---

## 11. Практики

- **Документ — артефакт збірки.** Скрипт генерує `openapi.json` без запуску сервера (`NestFactory.create(AppModule, { preview: true })` + `createDocument` + `writeFile`; у режимі `preview` провайдери не створюються, тож база й черги не підключаються), файл комітять або публікують у CI. Diff документа в pull request показує зміну контракту; інструменти на кшталт `oasdiff` знаходять несумісні зміни (видалене поле, нове обов'язкове поле, змінений тип).
- **Клієнти генерують, а не пишуть.** `openapi-typescript`, `orval`, `openapi-generator` дають типи й методи для фронтенду з того самого документа — тоді `operationId`, `enumName` і `title` стають частиною публічного API.
- **Одне джерело правди для DTO:** клас з `class-validator` + плагін або схема Zod. Не тримати окремо «DTO для валідації» і «DTO для документації».
- **Відповіді — окремі класи** (`UserView`), а не сутності бази: так у документ не потрапляють `passwordHash` і зв'язки, і можна поєднати з серіалізацією (див. [serialization.md](serialization.md)).
- **Помилки — теж частина контракту:** спільна схема помилки, `@ApiBadRequestResponse`/`@ApiNotFoundResponse` там, де вони реально можливі, глобальні 401/500.
- **Документація не в продакшені** або за автентифікацією на рівні middleware/проксі: guard'и її не захищають.
- **Тест на документ:** e2e-тест (з плагіном у збірці або з явними `@ApiProperty`) порівнює згенерований документ зі збереженим — випадкова зміна контракту ламає тест.

---

## Кілька способів зрозуміти

**1. Як меню ресторану.** Застосунок — кухня, OpenAPI — меню: що можна замовити, з чого складається страва, скільки чекати і що буде, якщо інгредієнта немає. Меню не готує їжу і нікого не пускає до залу (документ не валідує і не захищає), але без нього відвідувач (клієнт API) вгадує. Погано, коли меню розходиться з кухнею: тому найкраще меню друкується автоматично з рецептів — схеми валідації, DTO, маршрутів.

**2. Через межу «під час компіляції / під час виконання».** Майже всі обмеження `@nestjs/swagger` пояснюються тим, що TypeScript стирає типи. Під час виконання видно лише `design:type` декорованих властивостей і параметрів: `String`, `Number`, `Array`, `Object`, клас. Не видно: властивостей без декораторів, `?`, типу елементів масиву, об'єднань, дженериків, типу повернення. Тому все це або вказують явно в `@Api*`, або дають плагіну, що працює **під час компіляції**, коли типи ще існують, або описують схемою (Zod), що існує під час виконання.

**3. Через споживача документа.** Людина в Swagger UI потребує описів і прикладів (`summary`, `description`, `example`). Генератор клієнтів — стабільних назв (`operationId`, `enumName`, `title` схем, теги). Перевірка контракту в CI — точних типів і `required`. Інструмент безпеки — `securitySchemes`. Хороший документ задовольняє всіх; погляд з боку кожного з них показує, чого бракує.

**4. Як контракт між командами.** Бекенд обіцяє форму запитів і відповідей, фронтенд і інші сервіси покладаються на неї. Будь-яка зміна документа — зміна контракту: додати необов'язкове поле безпечно, зробити поле обов'язковим чи прибрати його — ні. Версії API, `deprecated` і порівняння документів у CI — способи змінювати контракт, не ламаючи тих, хто на нього покладається.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| DTO без `@ApiProperty` і без плагіна | порожня схема | декоратори або CLI-плагін |
| `number[]` без `type` | у документі масив рядків | `type: [Number]` |
| `?` без `@ApiPropertyOptional` | поле в `required` | `@ApiPropertyOptional` / `required: false` |
| `@Query("x") x?: T` | параметр обов'язковий | `@ApiQuery({ name, required: false })` |
| `PartialType` з `@nestjs/mapped-types` | порожня похідна схема | імпорт з `@nestjs/swagger` |
| відповідь без `@ApiOkResponse({ type })` | статус без схеми | вказати тип або плагін |
| `createDocument` до `enableVersioning`/`setGlobalPrefix` | шляхи без версії й префікса | фабрика в `setup` |
| цикл `Author ↔ Book` в ESM | `ReferenceError` при завантаженні | `type: () => X` + тип-обгортка |
| enum без `enumName` | дублікати enum'ів у клієнті | `enumName` |
| Valibot-схема без конвертера | тіло описане як порожній `Object` | `standardSchemaConverter` |
| документація в продакшені «за guard'ом» | guard для `/docs*` не виконується | не реєструвати або middleware/проксі |
| `ApiBearerAuth("jwt")` при `addBearerAuth()` | схема не знайдена, UI не підставляє токен | однакові імена |
| моделі у файлі контролера при плагіні | порожня схема | `*.dto.ts` |
| очікування плагіна у Vitest | схеми порожні в тестах | явні декоратори або збірка CLI |
| `operationIdFactory` лише з `methodKey` | конфлікт однакових назв | унікальні назви або префікс контролера |

## Шпаргалка

```ts
const config = new DocumentBuilder().setTitle("API").setVersion("1.0").addBearerAuth().addServer("https://api.example.com").build();
SwaggerModule.setup("docs", app, () => SwaggerModule.createDocument(app, config, { include: [PublicModule], operationIdFactory: (c, m) => m }));

@ApiProperty({ type: [Number], example: [1, 2], minimum: 0 })   @ApiPropertyOptional()   @ApiHideProperty()
@ApiProperty({ enum: Role, enumName: "Role" })   @ApiProperty({ type: () => Book })   @ApiProperty({ type: String, nullable: true })
@ApiTags("Cats")  @ApiOperation({ summary, description, deprecated })  @ApiExcludeEndpoint()
@ApiQuery({ name, required: false, enum })  @ApiParam({ name, type })  @ApiHeader({ name, required })  @ApiBody({ type: [Dto] })
@ApiOkResponse({ type: [CatView] })  @ApiCreatedResponse({ type })  @ApiNotFoundResponse({ type: ErrorView })
@ApiBearerAuth()  @ApiSecurity("api-key")  @ApiExtraModels(Page)  getSchemaPath(Page)
PartialType / PickType / OmitType / IntersectionType — з @nestjs/swagger

nest-cli.json: "plugins": [{ "name": "@nestjs/swagger", "options": { "classValidatorShim": true, "introspectComments": true } }]
```

```text
reflection бачить: декоровані властивості, типи параметрів; не бачить: ?, елементи масивів, union, generics, тип повернення
setup: /path (UI), /path-json, /path-yaml — guard'и не виконуються
документ з поточних налаштувань → фабрика
Zod 4.2+ — автоматично; Valibot — конвертер
плагін: лише *.dto.ts / *.entity.ts; лише nest build / ts-loader
```

## Задачі для закріплення

### Рівень 1. Модель і властивості

**1.** Що виведе програма?

```ts
import { Body, Controller, Module, Post } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApiProperty, DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { IsInt, IsString } from "class-validator";

class CreateItemDto {
  @IsString()
  title: string;

  @IsInt()
  qty: number;

  @ApiProperty()
  note: string;
}

@Controller("items")
class ItemsController {
  @Post()
  create(@Body() dto: CreateItemDto) {}
}

@Module({ controllers: [ItemsController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
console.log(JSON.stringify(document.components?.schemas?.CreateItemDto));
```

**2.** Що виведе програма?

```ts
import { Body, Controller, Module, Post } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApiProperty, DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

class Point {
  @ApiProperty()
  x: number;
}

class ShapeDto {
  @ApiProperty()
  ids: number[];

  @ApiProperty({ isArray: true, type: Number })
  weights: number[];

  @ApiProperty({ type: [Point] })
  points: Point[];

  @ApiProperty()
  flags: boolean[];
}

@Controller("shapes")
class ShapesController {
  @Post()
  create(@Body() dto: ShapeDto) {}
}

@Module({ controllers: [ShapesController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
const schema = SwaggerModule.createDocument(app, new DocumentBuilder().build()).components?.schemas?.ShapeDto as { properties: Record<string, unknown> };
for (const [name, prop] of Object.entries(schema.properties)) console.log(name, JSON.stringify(prop));
```

**3.** Що виведе програма?

```ts
import { Body, Controller, Module, Post } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApiProperty, ApiPropertyOptional, DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

class ProfileDto {
  @ApiProperty()
  name: string;

  @ApiProperty()
  city?: string;

  @ApiPropertyOptional()
  phone?: string;

  @ApiProperty({ required: false, default: "uk" })
  locale: string = "uk";
}

@Controller("profile")
class ProfileController {
  @Post()
  save(@Body() dto: ProfileDto) {}
}

@Module({ controllers: [ProfileController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
const schema = SwaggerModule.createDocument(app, new DocumentBuilder().build()).components?.schemas?.ProfileDto as { required?: string[]; properties: Record<string, { default?: unknown }> };
console.log(schema.required, schema.properties.locale.default);
```

**4.** Що виведе програма?

```ts
import { Body, Controller, Module, Post } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApiProperty, DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

enum Status {
  Draft = "draft",
  Published = "published",
}

class CreatePostDto {
  @ApiProperty({ enum: Status, enumName: "Status" })
  status: Status;
}

class UpdatePostDto {
  @ApiProperty({ enum: Status, enumName: "Status" })
  status: Status;
}

class FilterDto {
  @ApiProperty({ enum: Status })
  status: Status;
}

@Controller("posts")
class PostsController {
  @Post()
  create(@Body() dto: CreatePostDto) {}

  @Post("update")
  update(@Body() dto: UpdatePostDto) {}

  @Post("filter")
  filter(@Body() dto: FilterDto) {}
}

@Module({ controllers: [PostsController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
const schemas = SwaggerModule.createDocument(app, new DocumentBuilder().build()).components?.schemas ?? {};
console.log(Object.keys(schemas));
console.log(JSON.stringify(schemas.Status));
console.log(JSON.stringify((schemas.CreatePostDto as { properties: object }).properties));
console.log(JSON.stringify((schemas.FilterDto as { properties: object }).properties));
```

**5.** Що виведе програма?

```ts
import { Body, Controller, Module, Post } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApiProperty, DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

class AuditFields {
  @ApiProperty()
  createdAt: Date;
}

class ArticleDto extends AuditFields {
  @ApiProperty({ maxLength: 120 })
  title: string;

  @ApiProperty({ type: String, nullable: true, example: null })
  summary: string | null;

  @ApiProperty({ type: "object", additionalProperties: { type: "number" } })
  stats: Record<string, number>;
}

@Controller("articles")
class ArticlesController {
  @Post()
  create(@Body() dto: ArticleDto) {}
}

@Module({ controllers: [ArticlesController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
const schemas = SwaggerModule.createDocument(app, new DocumentBuilder().build()).components?.schemas ?? {};
console.log(Object.keys(schemas));
console.log(JSON.stringify(schemas.ArticleDto, null, 1));
```

**6.** Що виведе програма?

```ts
import { ApiProperty } from "@nestjs/swagger";

class Order {
  @ApiProperty()
  id: string;

  @ApiProperty()
  customer: Customer;
}

class Customer {
  @ApiProperty()
  name: string;
}

console.log("loaded");
```

**7.** Що виведе програма?

```ts
import { Body, Controller, Module, Post } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApiProperty, ApiSchema, DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

@ApiSchema({ name: "NewCustomer", description: "Payload for customer registration" })
class CreateCustomerDto {
  @ApiProperty({ example: "Ann" })
  name: string;
}

@Controller("customers")
class CustomersController {
  @Post()
  create(@Body() dto: CreateCustomerDto) {}
}

@Module({ controllers: [CustomersController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
console.log(Object.keys(document.components?.schemas ?? {}));
console.log(JSON.stringify(document.paths["/customers"].post?.requestBody));
```

**8.** Що виведе програма?

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApiOkResponse, ApiProperty, ApiResponseProperty, DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

class TokenView {
  @ApiResponseProperty()
  accessToken: string;

  @ApiProperty({ readOnly: true })
  expiresIn: number;

  @ApiProperty({ writeOnly: true })
  password: string;
}

@Controller("auth")
class AuthController {
  @Get("token")
  @ApiOkResponse({ type: TokenView })
  token() {}
}

@Module({ controllers: [AuthController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
const schema = SwaggerModule.createDocument(app, new DocumentBuilder().build()).components?.schemas?.TokenView;
console.log(JSON.stringify(schema, null, 1));
```

**9.** Що виведе програма?

```ts
import { Body, Controller, Module, Post } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApiProperty, DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

class ScheduleDto {
  @ApiProperty({ default: new Date("2026-01-01T00:00:00Z") })
  startsAt: Date;

  @ApiProperty({ default: 30 })
  durationMinutes: number;
}

@Controller("schedules")
class SchedulesController {
  @Post()
  create(@Body() dto: ScheduleDto) {}
}

@Module({ controllers: [SchedulesController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
for (const excludeDynamicDefaults of [false, true]) {
  const schema = SwaggerModule.createDocument(app, new DocumentBuilder().build(), { excludeDynamicDefaults }).components?.schemas?.ScheduleDto as { properties: Record<string, { default?: unknown }> };
  console.log(excludeDynamicDefaults, JSON.stringify(schema.properties.startsAt.default), schema.properties.durationMinutes.default);
}
```

**10.** Що виведе програма?

```ts
import { Body, Controller, Module, Post } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApiProperty, ApiSchema, DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

@ApiSchema({ deprecated: true, additionalProperties: false })
class LegacyOrderDto {
  @ApiProperty()
  sku: string;

  @ApiProperty({ deprecated: true, description: "Use sku" })
  productCode: string;
}

@Controller("orders")
class OrdersController {
  @Post("legacy")
  create(@Body() dto: LegacyOrderDto) {}
}

@Module({ controllers: [OrdersController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
console.log(JSON.stringify(SwaggerModule.createDocument(app, new DocumentBuilder().build()).components?.schemas?.LegacyOrderDto, null, 1));
```

### Рівень 2. Параметри й відповіді

**11.** Що виведе програма?

```ts
import { Controller, Get, Headers, Module, Param, Query } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

@Controller("shops/:shopId/items")
class ItemsController {
  @Get(":itemId")
  one(@Param("shopId") shopId: string, @Param("itemId") itemId: number, @Query("currency") currency: string, @Headers("accept-language") lang: string) {}
}

@Module({ controllers: [ItemsController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
console.log(Object.keys(document.paths));
for (const p of document.paths["/shops/{shopId}/items/{itemId}"].get?.parameters ?? []) console.log(JSON.stringify(p));
```

**12.** Що виведе програма?

```ts
import { Controller, Get, Module, Query } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApiProperty, ApiPropertyOptional, DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

class SearchQuery {
  @ApiProperty({ description: "Search phrase" })
  q: string;

  @ApiPropertyOptional({ type: [String] })
  tags?: string[];

  @ApiPropertyOptional({ enum: ["asc", "desc"], default: "desc" })
  order?: "asc" | "desc";
}

@Controller("search")
class SearchController {
  @Get()
  search(@Query() query: SearchQuery) {}
}

@Module({ controllers: [SearchController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
for (const p of document.paths["/search"].get?.parameters ?? []) console.log(JSON.stringify(p));
console.log(Object.keys(document.components?.schemas ?? {}));
```

**13.** Що виведе програма?

```ts
import { Body, Controller, Module, Post } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApiBody, ApiProperty, DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

class LineDto {
  @ApiProperty()
  sku: string;
}

@Controller("lines")
class LinesController {
  @Post("a")
  a(@Body() lines: LineDto[]) {}

  @Post("b")
  @ApiBody({ type: [LineDto] })
  b(@Body() lines: LineDto[]) {}
}

@Module({ controllers: [LinesController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
console.log(JSON.stringify(document.paths["/lines/a"].post?.requestBody));
console.log(JSON.stringify(document.paths["/lines/b"].post?.requestBody));
```

**14.** Що виведе програма?

```ts
import { Controller, Get, HttpCode, Module, Post, Put } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApiCreatedResponse, ApiNoContentResponse, ApiResponse, DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

@Controller("jobs")
@ApiResponse({ status: 401, description: "Not authenticated" })
class JobsController {
  @Get()
  list() {}

  @Post()
  @ApiCreatedResponse({ description: "Job queued" })
  create() {}

  @Post("run")
  @HttpCode(202)
  run() {}

  @Put(":id")
  @ApiNoContentResponse()
  replace() {}
}

@Module({ controllers: [JobsController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
for (const [path, item] of Object.entries(document.paths)) {
  for (const [method, op] of Object.entries(item)) console.log(method.toUpperCase(), path, Object.keys((op as { responses: object }).responses));
}
```

**15.** Що виведе програма?

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApiExtraModels, ApiOkResponse, ApiProperty, DocumentBuilder, SwaggerModule, getSchemaPath } from "@nestjs/swagger";

class Cat {
  @ApiProperty({ enum: ["cat"] })
  kind: "cat";

  @ApiProperty()
  lives: number;
}

class Dog {
  @ApiProperty({ enum: ["dog"] })
  kind: "dog";

  @ApiProperty()
  goodBoy: boolean;
}

@Controller("pets")
@ApiExtraModels(Cat, Dog)
class PetsController {
  @Get()
  @ApiOkResponse({
    schema: {
      type: "array",
      items: { oneOf: [{ $ref: getSchemaPath(Cat) }, { $ref: getSchemaPath(Dog) }], discriminator: { propertyName: "kind" } },
    },
  })
  list() {}
}

@Module({ controllers: [PetsController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
console.log(Object.keys(document.components?.schemas ?? {}));
console.log(JSON.stringify(document.paths["/pets"].get?.responses["200"]));
```

**16.** Що виведе програма?

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApiOkResponse, ApiProperty, DocumentBuilder, SwaggerModule, getSchemaPath } from "@nestjs/swagger";

class Invoice {
  @ApiProperty()
  id: string;
}

@Controller("invoices")
class InvoicesController {
  @Get()
  @ApiOkResponse({ schema: { type: "array", items: { $ref: getSchemaPath(Invoice) } } })
  list() {}
}

@Module({ controllers: [InvoicesController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
console.log(JSON.stringify(document.paths["/invoices"].get?.responses["200"]));
console.log(Object.keys(document.components?.schemas ?? {}));
```

**17.** Що виведе програма?

```ts
import { Controller, Get, Module, Param, ParseUUIDPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApiParam, DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

@Controller("files")
class FilesController {
  @Get(":id")
  @ApiParam({ name: "id", format: "uuid", description: "File id", example: "8a6e0804-2bd0-4672-b79d-d97027f9071a" })
  one(@Param("id", ParseUUIDPipe) id: string) {}

  @Get(":id/versions/:v")
  @ApiParam({ name: "version", type: Number })
  version(@Param("id") id: string, @Param("v") v: string) {}
}

@Module({ controllers: [FilesController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
console.log(JSON.stringify(document.paths["/files/{id}"].get?.parameters));
console.log(JSON.stringify(document.paths["/files/{id}/versions/{v}"].get?.parameters?.map((p) => ("name" in p ? p.name : p))));
```

**18.** Що виведе програма?

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApiHeader, ApiProduces, DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

@Controller("exports")
@ApiHeader({ name: "X-Tenant-Id", required: true })
class ExportsController {
  @Get("csv")
  @ApiProduces("text/csv")
  csv() {}
}

@Module({ controllers: [ExportsController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
const config = new DocumentBuilder().addGlobalParameters({ name: "X-Request-Id", in: "header", required: false }).build();
const document = SwaggerModule.createDocument(app, config);
const op = document.paths["/exports/csv"].get;
console.log(JSON.stringify(op?.parameters));
console.log(JSON.stringify(op?.responses));
```

**19.** Що виведе програма?

```ts
import { Body, Controller, Get, Module, Post, Query } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApiBody, ApiOkResponse, ApiProperty, ApiQuery, DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

class TileView {
  @ApiProperty()
  id: number;
}

@Controller("maps")
class MapsController {
  @Post("route")
  @ApiBody({ schema: { type: "array", items: { type: "array", items: { type: "number" } } } })
  route(@Body() coords: number[][]) {}

  @Get("tiles")
  @ApiQuery({ name: "ids", type: Number, isArray: true })
  @ApiOkResponse({ type: TileView, isArray: true })
  tiles(@Query("ids") ids: string[]) {}
}

@Module({ controllers: [MapsController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
console.log(JSON.stringify(document.paths["/maps/route"].post?.requestBody));
console.log(JSON.stringify(document.paths["/maps/tiles"].get?.parameters));
console.log(JSON.stringify(document.paths["/maps/tiles"].get?.responses["200"]));
```

### Рівень 3. Похідні типи, операції, безпека

**20.** Що виведе програма?

```ts
import { Body, Controller, Module, Patch, Post } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApiProperty, IntersectionType, PickType, DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

class UserDto {
  @ApiProperty()
  email: string;

  @ApiProperty()
  password: string;

  @ApiProperty()
  name: string;
}

class ConsentDto {
  @ApiProperty()
  acceptedTerms: boolean;
}

class LoginDto extends PickType(UserDto, ["email", "password"] as const) {}
class SignupDto extends IntersectionType(UserDto, ConsentDto) {}

@Controller("auth")
class AuthController {
  @Post("login")
  login(@Body() dto: LoginDto) {}

  @Patch("signup")
  signup(@Body() dto: SignupDto) {}
}

@Module({ controllers: [AuthController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
const schemas = SwaggerModule.createDocument(app, new DocumentBuilder().build()).components?.schemas ?? {};
console.log(Object.keys(schemas));
console.log(JSON.stringify(schemas.LoginDto));
console.log((schemas.SignupDto as { required: string[] }).required);
```

**21.** Що виведе програма?

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

@Controller("users")
class UsersController {
  @Get()
  findAll() {}
}

@Controller("orders")
class OrdersController {
  @Get()
  findAll() {}
}

@Module({ controllers: [UsersController, OrdersController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
const byDefault = SwaggerModule.createDocument(app, new DocumentBuilder().build());
const byMethod = SwaggerModule.createDocument(app, new DocumentBuilder().build(), { operationIdFactory: (c, m) => m });
const byBoth = SwaggerModule.createDocument(app, new DocumentBuilder().build(), {
  operationIdFactory: (c, m) => `${c.replace(/Controller$/, "").toLowerCase()}${m[0].toUpperCase()}${m.slice(1)}`,
});
for (const doc of [byDefault, byMethod, byBoth]) {
  console.log(Object.values(doc.paths).map((item) => item.get?.operationId));
}
```

**22.** Що виведе програма?

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApiExcludeController, ApiTags, DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

@Controller("billing")
class BillingController {
  @Get()
  status() {}
}

@ApiTags("Payments", "Admin")
@Controller("refunds")
class RefundsController {
  @Get()
  list() {}
}

@ApiExcludeController()
@Controller("internal")
class InternalController {
  @Get()
  ping() {}
}

@Module({ controllers: [BillingController, RefundsController, InternalController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
const first = SwaggerModule.createDocument(app, new DocumentBuilder().build());
const second = SwaggerModule.createDocument(app, new DocumentBuilder().build(), { autoTagControllers: false });
for (const doc of [first, second]) {
  console.log(Object.entries(doc.paths).map(([p, item]) => `${p}:${JSON.stringify(item.get?.tags ?? [])}`));
}
```

**23.** Що виведе програма?

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApiBearerAuth, ApiCookieAuth, DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

@Controller("me")
class MeController {
  @Get()
  @ApiBearerAuth("jwt")
  me() {}

  @Get("session")
  @ApiCookieAuth()
  session() {}
}

@Module({ controllers: [MeController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
const config = new DocumentBuilder().addBearerAuth().addCookieAuth("sid").build();
const document = SwaggerModule.createDocument(app, config);
console.log(Object.keys(document.components?.securitySchemes ?? {}));
console.log(JSON.stringify(document.paths["/me"].get?.security), JSON.stringify(document.paths["/me/session"].get?.security));
```

**24.** Що виведе програма?

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApiOperation, DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

@Controller()
class AppController {
  @Get("orders")
  orders() {}

  @Get("health")
  @ApiOperation({ summary: "Health check", security: [] })
  health() {}
}

@Module({ controllers: [AppController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
const config = new DocumentBuilder().addBearerAuth().addSecurityRequirements("bearer").build();
const document = SwaggerModule.createDocument(app, config);
console.log(JSON.stringify(document.security));
console.log(JSON.stringify(document.paths["/orders"].get?.security ?? "inherits"), JSON.stringify(document.paths["/health"].get?.security));
```

**25.** Що виведе програма?

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApiExtension, ApiOperation, DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

@Controller("reports")
class ReportsController {
  @Get()
  @ApiOperation({ summary: "Monthly report", externalDocs: { url: "https://docs.example.com/reports" } })
  @ApiExtension("x-rate-limit", { perMinute: 10 })
  monthly() {}
}

@Module({ controllers: [ReportsController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
const document = SwaggerModule.createDocument(app, new DocumentBuilder().setExternalDoc("Guide", "https://docs.example.com").build());
const op = document.paths["/reports"].get as unknown as Record<string, unknown>;
console.log(JSON.stringify(document.externalDocs));
console.log(JSON.stringify(op["x-rate-limit"]), JSON.stringify(op.externalDocs));
```

**26.** Що виведе програма? Похідний DTO використано і для документа, і для валідації.

```ts
import { Body, Controller, Module, Patch, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApiProperty, DocumentBuilder, PartialType, SwaggerModule } from "@nestjs/swagger";
import { IsInt, IsString, Min } from "class-validator";

class CreateSeatDto {
  @ApiProperty()
  @IsString()
  row: string;

  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  number: number;
}

class UpdateSeatDto extends PartialType(CreateSeatDto) {}

@Controller("seats")
class SeatsController {
  @Patch()
  update(@Body() dto: UpdateSeatDto) {
    return dto;
  }
}

@Module({ controllers: [SeatsController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.useGlobalPipes(new ValidationPipe());
console.log(JSON.stringify(SwaggerModule.createDocument(app, new DocumentBuilder().build()).components?.schemas?.UpdateSeatDto));
await app.listen(3000);
```

```http
PATCH /seats {}
PATCH /seats {"number": 0}
PATCH /seats {"row": "B"}
```

**27.** Що виведе програма?

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApiTags, DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

@ApiTags("Catalog")
@Controller("catalog")
class CatalogController {
  @Get("items")
  items() {}

  @Get("export")
  @ApiTags("Reports")
  export() {}
}

@Module({ controllers: [CatalogController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
const config = new DocumentBuilder().addTag("Catalog", "Products and categories").addTag("Reports", "Exports and statistics").build();
const document = SwaggerModule.createDocument(app, config);
for (const [path, item] of Object.entries(document.paths)) console.log(path, JSON.stringify(item.get?.tags));
console.log(JSON.stringify(document.tags));
```

### Рівень 4. Збирання документа

**28.** Що виведе програма?

```ts
import { Controller, Get, Module, VersioningType } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

@Controller({ path: "cats", version: ["1", "2"] })
class CatsController {
  @Get()
  list() {}
}

@Controller("health")
class HealthController {
  @Get()
  check() {}
}

@Module({ controllers: [CatsController, HealthController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.setGlobalPrefix("api", { exclude: ["health"] });
app.enableVersioning({ type: VersioningType.URI });
const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
for (const [path, item] of Object.entries(document.paths)) console.log(path, item.get?.operationId);
```

**29.** Що виведе програма?

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

@Controller("cats")
class CatsController {
  @Get()
  list() {}
}

@Module({ controllers: [CatsController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.setGlobalPrefix("api");
const config = new DocumentBuilder().addServer("https://api.example.com/api", "Production").addServer("http://localhost:3000/api", "Local").build();
const document = SwaggerModule.createDocument(app, config, { ignoreGlobalPrefix: true });
console.log(JSON.stringify(document.servers));
console.log(Object.keys(document.paths));
```

**30.** Що виведе програма?

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

@Controller("orders")
class OrdersController {
  @Get()
  list() {}
}

@Module({ controllers: [OrdersController] })
class OrdersModule {}

@Controller("payments")
class PaymentsController {
  @Get()
  list() {}
}

@Module({ imports: [OrdersModule], controllers: [PaymentsController] })
class BillingModule {}

@Module({ imports: [BillingModule] })
class AppModule {}

const app = await NestFactory.create(AppModule);
const shallow = SwaggerModule.createDocument(app, new DocumentBuilder().build(), { include: [BillingModule] });
const deep = SwaggerModule.createDocument(app, new DocumentBuilder().build(), { include: [BillingModule], deepScanRoutes: true });
console.log(Object.keys(shallow.paths), Object.keys(deep.paths));
```

**31.** Що виведе програма?

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

@Controller("cats")
class CatsController {
  @Get()
  list() {}
}

@Module({ controllers: [CatsController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.setGlobalPrefix("api");
const factory = () => SwaggerModule.createDocument(app, new DocumentBuilder().build());
SwaggerModule.setup("docs", app, factory, { ui: false, raw: ["json"], jsonDocumentUrl: "openapi.json" });
SwaggerModule.setup("v2-docs", app, factory, { useGlobalPrefix: true });
await app.listen(0);

const url = await app.getUrl();
for (const path of ["/docs", "/openapi.json", "/docs-json", "/docs-yaml", "/api/v2-docs", "/v2-docs", "/api/v2-docs-json"]) {
  console.log(path, (await fetch(url + path)).status);
}
await app.close();
```

**32.** Що виведе програма?

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

@Controller("cats")
class CatsController {
  @Get()
  list() {}
}

@Controller("admin")
class AdminController {
  @Get()
  stats() {}
}

@Module({ controllers: [CatsController, AdminController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
SwaggerModule.setup("docs", app, () => SwaggerModule.createDocument(app, new DocumentBuilder().build()), {
  patchDocumentOnRequest: (req, _res, document) => {
    if ((req as { headers: Record<string, string | undefined> }).headers["x-role"] === "admin") return document;
    const paths = Object.fromEntries(Object.entries(document.paths).filter(([p]) => !p.startsWith("/admin")));
    return { ...document, paths };
  },
});
await app.listen(0);

const url = await app.getUrl();
const anon = await (await fetch(`${url}/docs-json`)).json();
const admin = await (await fetch(`${url}/docs-json`, { headers: { "x-role": "admin" } })).json();
console.log(Object.keys(anon.paths), Object.keys(admin.paths));
await app.close();
```

**33.** Що виведе програма?

```ts
import { Body, Controller, Module, Post, Query } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { z } from "zod";

const listQuery = z.object({ page: z.coerce.number().int().min(1).default(1) });
const createUser = z.object({
  email: z.email(),
  age: z.number().int().min(18).optional(),
  tags: z.array(z.string()).max(5),
});

@Controller("users")
class UsersController {
  @Post()
  create(@Body({ schema: createUser }) dto: z.infer<typeof createUser>, @Query({ schema: listQuery }) q: z.infer<typeof listQuery>) {}
}

@Module({ controllers: [UsersController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
const op = SwaggerModule.createDocument(app, new DocumentBuilder().build()).paths["/users"].post;
console.log(JSON.stringify(op?.parameters));
console.log(JSON.stringify(op?.requestBody));
```

**34.** Що виведе програма?

```ts
import { Body, Controller, Module, Post } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import * as v from "valibot";

const createComment = v.object({ text: v.pipe(v.string(), v.minLength(1)) });

@Controller("comments")
class CommentsController {
  @Post()
  create(@Body({ schema: createComment }) dto: v.InferOutput<typeof createComment>) {
    return dto;
  }
}

@Module({ controllers: [CommentsController] })
class AppModule {}

console.log(Reflect.getMetadata("design:paramtypes", CommentsController.prototype, "create"));
const app = await NestFactory.create(AppModule);
SwaggerModule.createDocument(app, new DocumentBuilder().build());
console.log("document built");
```

### Рівень 5. Питання

**35.** Чому `@nestjs/swagger` не бачить властивостей класу без декораторів, типу елементів масиву і типу повернення методу? Які три способи це компенсують?

**36.** Чому маршрути Swagger UI не захищаються глобальним guard'ом і як правильно закрити документацію?

**37.** Як зберігати документ OpenAPI в репозиторії і перевіряти зміни контракту в CI?

**38.** Чим небезпечно повертати з контролера сутність бази даних і документувати її як модель відповіді?

**39.** Коли обрати CLI-плагін, а коли явні декоратори або схеми Zod?

**40.** Які зміни документа OpenAPI сумісні з наявними клієнтами, а які — ні?

**41.** Чому статус відповіді в документі може розходитися з реальним і як тримати їх синхронними?

### Рівень 6. Практика

**42.** Напишіть DTO `CreateEventDto` з явними декораторами так, щоб схема в документі була: `title` — рядок, 3–100 символів, обов'язковий; `startsAt` — `date-time`, обов'язковий; `tags` — масив рядків, необов'язковий, не більше 10; `capacity` — ціле число ≥ 1, необов'язкове, за замовчуванням 50; `visibility` — enum `public`/`private` окремою схемою `Visibility`, обов'язковий. Підключіть його до `POST /events` і виведіть схеми `CreateEventDto` і `Visibility`.

**43.** Напишіть декоратор `ApiPaginated(model)` для відповідей виду `{ items: T[], total: number, page: number }`: схема `allOf` з `$ref` на `PageMeta` (`total`, `page`) і властивістю `items` — масивом `$ref` на модель, з `title: "<Model>Page"`. Застосуйте до `GET /products` (`ProductView` з `id`, `title`) і `GET /reviews` (`ReviewView` з `id`, `rating`). Виведіть ключі `components.schemas` і `title` схем обох відповідей.

**44.** Напишіть декоратор `Auth(...roles)` через `applyDecorators`, що одночасно: ставить guard `RolesGuard` (пропускає, якщо заголовок `x-role` є серед ролей), метадані ролей, `@ApiBearerAuth()`, `@ApiUnauthorizedResponse()` і `@ApiForbiddenResponse()`. Застосуйте до `GET /admin/stats` з роллю `admin`. Виведіть статуси запитів без заголовка та з `x-role: admin` і з документа — `security` та ключі `responses` цієї операції.

**45.** Напишіть скрипт, що генерує документ без запуску сервера і записує його у файл `openapi.json` у тимчасовому каталозі: `Cats API` версії `1.0.0`, сервер `https://api.example.com`, ключі верхнього рівня — у порядку, що дає `JSON.stringify` з відсортованими ключами (напишіть функцію `sortKeys` для рекурсивного сортування). Прочитайте файл назад і виведіть: перші 60 символів, кількість шляхів і чи однакові два послідовно згенеровані файли.

**46.** Доведіть тестом, що похідний DTO з `@nestjs/mapped-types` ламає документ: зберіть документ для `PATCH /a` з `PartialType` з `@nestjs/mapped-types` і `PATCH /b` з `PartialType` з `@nestjs/swagger` від одного `CreateTaskDto` (`title`, `done` з `@ApiProperty`) і напишіть функцію `emptySchemas(document)`, що повертає назви схем без властивостей. Виведіть її результат.

**47.** Опишіть відповідь помилки для всього застосунку: клас `ApiErrorView` (`statusCode` — число, приклад 400; `message` — рядок або масив рядків через `oneOf`; `error` — рядок) і глобальні відповіді 400 та 500 з цією схемою через `addGlobalResponse` (схема має потрапити в `components` через `extraModels`). Для `GET /ping` виведіть ключі відповідей і `$ref` відповіді 400, а також схему `ApiErrorView`.

**48.** Зробіть «живий» тест контракту: функція `assertDocumented(app, document)` проходить по всіх маршрутах документа з методом `GET`, у яких немає параметрів шляху, робить запит до запущеного застосунку і перевіряє, що статус відповіді є серед описаних у документі (`responses`). Повертає список невідповідностей `"<METHOD> <path>: got <status>, documented <codes>"`. Перевірте на контролері з трьома маршрутами: `/ok` (200, описаний), `/created-by-mistake` (повертає 201 через `@HttpCode(201)` на `GET`, але документ має лише `@ApiOkResponse`), `/teapot` (кидає `HttpException` 418, в документі лише 200).

**49.** Опишіть завантаження файлу: `POST /avatars` з `FileInterceptor("file")` приймає `multipart/form-data` з полями `file` (бінарний) і `alt` (рядок, необов'язковий). Документ має містити `@ApiConsumes("multipart/form-data")` і `@ApiBody` з класом `AvatarUploadDto`. Виведіть `requestBody` операції і схему `AvatarUploadDto`.

**50.** Напишіть `operationIdFactory`, що будує `operationId` як `<метод><Ресурс>` з необов'язковим суфіксом версії `V<n>`: `CatsController.list` версії `1` → `listCatsV1`, `CatsController.list` версії `2` → `listCatsV2`, `HealthController.check` без версії → `checkHealth`. Фабрика отримує третім аргументом версію в тому вигляді, в якому вона стоїть у шляху (`v1`). Увімкніть URI-версіонування і виведіть усі `operationId` документа.

### Відповіді

1. `▶ {"type":"object","properties":{"note":{"type":"string"}},"required":["note"]}`. Декоратори `class-validator` створюють `design:type`, але `@nestjs/swagger` бере до схеми лише властивості зі своїми метаданими. Без CLI-плагіна `title` і `qty` у документі відсутні, хоча валідація їх перевіряє. Тут видно розрив, який плагін із `classValidatorShim` і закриває.

2. Результат:

   ```text
   ▶ ids {"type":"array","items":{"type":"string"}}
   ▶ weights {"type":"array","items":{"type":"number"}}
   ▶ points {"type":"array","items":{"$ref":"#/components/schemas/Point"}}
   ▶ flags {"type":"array","items":{"type":"string"}}
   ```
   Для масиву метадані дають лише `Array`. Без явного `type` `@nestjs/swagger` описує елементи як рядки — і для `number[]`, і для `boolean[]` документ бреше. `isArray: true` з `type` і запис `type: [Point]` рівнозначні; для класу виходить масив `$ref`.

3. `▶ [ 'name', 'city' ] uk`. `@ApiProperty()` за замовчуванням робить поле обов'язковим, і `?` у `city` цього не змінює — під час виконання знака питання не видно. `@ApiPropertyOptional()` і `required: false` прибирають поле з `required`. Значення за замовчуванням з ініціалізатора `= "uk"` без плагіна не підхоплюється — його вказано явно через `default`.

4. Результат:

   ```text
   ▶ [ 'Status', 'CreatePostDto', 'UpdatePostDto', 'FilterDto' ]
   ▶ {"type":"string","enum":["draft","published"]}
   ▶ {"status":{"allOf":[{"$ref":"#/components/schemas/Status"}]}}
   ▶ {"status":{"type":"string","enum":["draft","published"]}}
   ```
   З `enumName` enum стає окремою схемою `Status`, а поля посилаються на неї через `$ref` — у згенерованому клієнті буде один тип. Без `enumName` (у `FilterDto`) значення вбудовано просто в поле, і генератор створить ще один анонімний enum.

5. Результат:

   ```text
   ▶ [ 'ArticleDto' ]
   ▶ {
   ▶  "type": "object",
   ▶  "properties": {
   ▶   "createdAt": {
   ▶    "format": "date-time",
   ▶    "type": "string"
   ▶   },
   ▶   "title": {
   ▶    "type": "string",
   ▶    "maxLength": 120
   ▶   },
   ▶   "summary": {
   ▶    "type": "string",
   ▶    "nullable": true,
   ▶    "example": null
   ▶   },
   ▶   "stats": {
   ▶    "type": "object",
   ▶    "additionalProperties": {
   ▶     "type": "number"
   ▶    }
   ▶   }
   ▶  },
   ▶  "required": [
   ▶   "createdAt",
   ▶   "title",
   ▶   "summary",
   ▶   "stats"
   ▶  ]
   ▶ }
   ```
   Властивості базового класу успадковуються: `createdAt` є в `ArticleDto`, а сам `AuditFields` окремою схемою не з'являється — на нього ніхто не посилається. `Date` — рядок `date-time`. `string | null` описано через `type` і `nullable`. Словник (`Record`) задано сирою схемою з `additionalProperties`.

6. `💥 ReferenceError: Cannot access 'Customer' before initialization`. Тут немає циклу, але `Order` посилається на `Customer`, оголошений **нижче** в тому ж модулі. TypeScript записує `design:type` під час визначення класу `Order`, а `Customer` ще в «мертвій зоні» — помилка під час завантаження. Рішення: оголосити `Customer` вище, або `type: () => Customer` разом із типом-обгорткою, або винести класи в окремі файли.

7. Результат:

   ```text
   ▶ [ 'NewCustomer' ]
   ▶ {"required":true,"content":{"application/json":{"schema":{"$ref":"#/components/schemas/NewCustomer"}}}}
   ```
   `@ApiSchema({ name })` змінює назву схеми в документі — і в `components`, і в `$ref`. Так внутрішні назви класів (`CreateCustomerDto`) не потрапляють у публічний контракт і згенерований клієнт, а перейменування класу не ламає клієнтів.

8. Результат:

   ```text
   ▶ {
   ▶  "type": "object",
   ▶  "properties": {
   ▶   "accessToken": {
   ▶    "type": "string",
   ▶    "readOnly": true
   ▶   },
   ▶   "expiresIn": {
   ▶    "type": "number",
   ▶    "readOnly": true
   ▶   },
   ▶   "password": {
   ▶    "type": "string",
   ▶    "writeOnly": true
   ▶   }
   ▶  },
   ▶  "required": [
   ▶   "accessToken",
   ▶   "expiresIn",
   ▶   "password"
   ▶  ]
   ▶ }
   ```
   `@ApiResponseProperty()` — скорочення для властивості, що існує лише у відповіді: вона позначається `readOnly`. Те саме можна задати прямо в `@ApiProperty({ readOnly: true })`, а протилежне — `writeOnly`. Усі три поля лишаються в `required`: за OpenAPI це означає «обов'язкове там, де поле взагалі доречне», і генератори клієнтів не вимагають `readOnly`-полів у запитах і не чекають `writeOnly`-полів у відповідях.

9. Результат:

   ```text
   ▶ false "2026-01-01T00:00:00.000Z" 30
   ▶ true undefined 30
   ```
   `default` з об'єктом (`Date`, екземпляр класу) потрапляє в документ як є, і якщо значення обчислюється під час старту (`new Date()`), документ змінюється при кожному запуску — diff у CI стає шумом. `excludeDynamicDefaults: true` прибирає такі значення, а прості (числа, рядки) лишає.

10. Результат:

   ```text
   ▶ {
   ▶  "type": "object",
   ▶  "properties": {
   ▶   "sku": {
   ▶    "type": "string"
   ▶   },
   ▶   "productCode": {
   ▶    "type": "string",
   ▶    "deprecated": true,
   ▶    "description": "Use sku"
   ▶   }
   ▶  },
   ▶  "deprecated": true,
   ▶  "additionalProperties": false,
   ▶  "required": [
   ▶   "sku",
   ▶   "productCode"
   ▶  ]
   ▶ }
   ```
   `deprecated` можна поставити на властивість (поле ще приймається, але клієнтам варто перейти на інше) і на всю схему через `@ApiSchema`. `additionalProperties: false` у документі каже, що зайвих полів не можна, — але це лише опис; відхиляє їх `ValidationPipe` з `forbidNonWhitelisted`.

11. Результат:

   ```text
   ▶ [ '/shops/{shopId}/items/{itemId}' ]
   ▶ {"name":"shopId","required":true,"in":"path","schema":{"type":"string"}}
   ▶ {"name":"itemId","required":true,"in":"path","schema":{"type":"number"}}
   ▶ {"name":"currency","required":true,"in":"query","schema":{"type":"string"}}
   ▶ {"name":"accept-language","required":true,"in":"header","schema":{"type":"string"}}
   ```
   Шлях переписано у формат OpenAPI (`:id` → `{id}`). Кожен декоратор параметра став параметром операції з місцем (`path`, `query`, `header`) і типом з анотації (`number` для `itemId`). Параметри шляху обов'язкові завжди; інші теж позначено обов'язковими, бо необов'язковість у сигнатурі не видно.

12. Результат:

   ```text
   ▶ {"name":"q","required":true,"in":"query","description":"Search phrase","schema":{"type":"string"}}
   ▶ {"name":"tags","required":false,"in":"query","schema":{"type":"array","items":{"type":"string"}}}
   ▶ {"name":"order","required":false,"in":"query","schema":{"default":"desc","type":"string","enum":["asc","desc"]}}
   ▶ []
   ```
   `@Query()` без імені з класом розгортається в окремі query-параметри — по одному на властивість з `@ApiProperty`; окремої схеми `SearchQuery` у `components` не з'являється. `required`, `enum`, `default`, `description` переходять у параметри. Масив query-параметрів описується як `array` (клієнти передають `?tags=a&tags=b`).

13. Результат:

   ```text
   ▶ {"required":true,"content":{"application/json":{"schema":{"type":"array","items":{"type":"string"}}}}}
   ▶ {"required":true,"content":{"application/json":{"schema":{"type":"array","items":{"$ref":"#/components/schemas/LineDto"}}}}}
   ```
   Тип параметра `LineDto[]` у метаданих — просто `Array`, тож без підказки тіло описано як масив без типу елементів. `@ApiBody({ type: [LineDto] })` задає тип явно. Те саме стосується валідації: `ValidationPipe` теж не знає типу елементів, тому для масивів у тілі зручніше загорнути масив в об'єкт-DTO з `@ValidateNested`, `@Type` і `@ApiProperty({ type: [LineDto] })`.

14. Результат:

   ```text
   ▶ GET /jobs [ '200', '401' ]
   ▶ POST /jobs [ '201', '401' ]
   ▶ POST /jobs/run [ '202', '401' ]
   ▶ PUT /jobs/{id} [ '204', '401' ]
   ```
   Відповідь контролерного рівня (401) додається до кожної операції. Статус за замовчуванням береться з методу (200 для GET і PUT, 201 для POST) або з `@HttpCode`. `@ApiNoContentResponse` на `PUT` **замінив** типовий 200 на 204 — але сам метод без `@HttpCode(204)` і далі відповідає 200. Документ і реальна поведінка розійшлися, і жодна перевірка цього не помітить, крім тесту контракту.

15. Результат:

   ```text
   ▶ [ 'Cat', 'Dog' ]
   ▶ {"description":"","content":{"application/json":{"schema":{"type":"array","items":{"oneOf":[{"$ref":"#/components/schemas/Cat"},{"$ref":"#/components/schemas/Dog"}],"discriminator":{"propertyName":"kind"}}}}}}
   ```
   Об'єднання типів (`Cat | Dog`) описують через `oneOf` з `$ref`. `getSchemaPath` лише будує рядок посилання, тож самі схеми мають потрапити в документ — це робить `@ApiExtraModels`. `discriminator` підказує клієнтам, за яким полем розрізняти варіанти.

16. Результат:

   ```text
   ▶ {"description":"","content":{"application/json":{"schema":{"type":"array","items":{"$ref":"#/components/schemas/Invoice"}}}}}
   ▶ []
   ```
   Сира схема з `$ref` не реєструє модель: `@nestjs/swagger` не розбирає вміст `schema`, тож `Invoice` у `components` немає, і посилання веде в нікуди. Документ формально зібрано, але валідатори OpenAPI і генератори клієнтів на ньому впадуть. Потрібен `@ApiExtraModels(Invoice)` або `type: [Invoice]` замість сирої схеми.

17. Результат:

   ```text
   ▶ [{"name":"id","required":true,"in":"path","description":"File id","schema":{"format":"uuid","example":"8a6e0804-2bd0-4672-b79d-d97027f9071a","type":"string"}}]
   ▶ ["id","v","version"]
   ```
   `@ApiParam` з тим самим `name`, що й у `@Param`, доповнює автоматичний параметр (формат, опис, приклад). Pipe (`ParseUUIDPipe`) документа не змінює — формат треба вказати самому. `@ApiParam({ name: "version" })` з іменем, якого немає в шляху, створює **зайвий** параметр, а справжній `v` лишається без опису — документ стає некоректним (параметр шляху, якого в шляху немає).

18. Результат:

   ```text
   ▶ [{"name":"X-Tenant-Id","in":"header","required":true,"schema":{"type":"string"}},{"name":"X-Request-Id","in":"header","required":false,"schema":{}}]
   ▶ {"200":{"description":""}}
   ```
   `@ApiHeader` на контролері додає заголовок до кожної операції, `addGlobalParameters` — до всіх операцій документа; без `schema` глобальний параметр лишається з порожньою схемою, тип краще вказати. `@ApiProduces` сам у відповіді не видно: `content` з'являється лише тоді, коли відповідь має схему, і тоді — під типом `text/csv`. Для файлів додають `@ApiOkResponse({ schema: { type: "string", format: "binary" } })`.

19. Результат:

   ```text
   ▶ {"required":true,"content":{"application/json":{"schema":{"type":"array","items":{"type":"array","items":{"type":"number"}}}}}}
   ▶ [{"name":"ids","required":true,"in":"query","schema":{"type":"array","items":{"type":"number"}}}]
   ▶ {"description":"","content":{"application/json":{"schema":{"type":"array","items":{"$ref":"#/components/schemas/TileView"}}}}}
   ```
   Масив масивів через `design:type` не описати — для тіла задано сиру схему в `@ApiBody({ schema })`. `isArray: true` разом із `type` — те саме, що `type: [X]`, і для параметра, і для відповіді. Тип параметра в документі (`number`) задано явно й відрізняється від сигнатури (`string[]`) — документ описує, що надсилає клієнт, а перетворення робить pipe.

20. Результат:

   ```text
   ▶ [ 'LoginDto', 'SignupDto' ]
   ▶ {"type":"object","properties":{"email":{"type":"string"},"password":{"type":"string"}},"required":["email","password"]}
   ▶ [ 'email', 'password', 'name', 'acceptedTerms' ]
   ```
   `PickType` і `IntersectionType` з `@nestjs/swagger` переносять метадані OpenAPI разом із властивостями і їхньою обов'язковістю. Похідні класи — окремі схеми; базові (`UserDto`, `ConsentDto`) у документі не з'являються, бо маршрути на них не посилаються.

21. Результат:

   ```text
   ▶ [ 'UsersController_findAll', 'OrdersController_findAll' ]
   ▶ [ 'findAll', 'findAll' ]
   ▶ [ 'usersFindAll', 'ordersFindAll' ]
   ```
   Типовий `operationId` унікальний, але незручний як назва методу клієнта. Лише `methodKey` дає два однакові `findAll` — OpenAPI вимагає унікальності, і генератор клієнта або впаде, або перейменує методи непередбачувано. Фабрика з назвою контролера дає і унікальність, і читабельні назви.

22. Результат:

   ```text
   ▶ [ '/billing:["Billing"]', '/refunds:["Payments","Admin"]' ]
   ▶ [ '/billing:[]', '/refunds:["Payments","Admin"]' ]
   ```
   Без `@ApiTags` тег береться з назви контролера (`Billing`), якщо не вимкнути `autoTagControllers` — тоді операція лишається без тегу. Явні теги перекривають автоматичний, і їх може бути кілька. `@ApiExcludeController()` прибирає весь контролер з документа.

23. Результат:

   ```text
   ▶ [ 'bearer', 'cookie' ]
   ▶ [{"jwt":[]}] [{"cookie":[]}]
   ```
   `addBearerAuth()` реєструє схему з іменем `bearer`, `addCookieAuth("sid")` — з іменем `cookie` (`sid` — це назва куки). Операції посилаються на схеми за іменем: `@ApiBearerAuth("jwt")` вимагає схему `jwt`, якої немає, тож UI не підставить токен, а валідатор документа поскаржиться. `@ApiCookieAuth()` без аргументу посилається на `cookie` — збіг.

24. Результат:

   ```text
   ▶ [{"bearer":[]}]
   ▶ "inherits" []
   ```
   `addSecurityRequirements` записує вимогу на рівні всього документа — її успадковують усі операції без власного `security`. Порожній масив `security: []` в операції скасовує глобальну вимогу: маршрут публічний. Це відображення в документі патерну «глобальний guard + `@Public()`».

25. Результат:

   ```text
   ▶ {"description":"Guide","url":"https://docs.example.com"}
   ▶ {"perMinute":10} {"url":"https://docs.example.com/reports"}
   ```
   Розширення `x-...` — законний спосіб додати в документ свої дані (ліміти, власника маршруту, ознаку внутрішнього API) для своїх інструментів; OpenAPI їх ігнорує. Ім'я без префікса `x-` декоратор відхиляє. `externalDocs` є і в документа, і в операції.

26. Результат:

   ```text
   ▶ {"type":"object","properties":{"row":{"type":"string"},"number":{"type":"number","minimum":1}}}
   PATCH /seats {}
   → 200 {}
   PATCH /seats {"number": 0}
   → 400 {"message":["number must not be less than 1"],"error":"Bad Request","statusCode":400}
   PATCH /seats {"row": "B"}
   → 200 {"row":"B"}
   ```
   `PartialType` з `@nestjs/swagger` робить поля необов'язковими в обох світах: у схемі зникає `required`, а до правил валідації додається `@IsOptional()`. Тому порожнє тіло проходить, а передане поле перевіряється за правилами базового класу (`number: 0` порушує `@Min(1)`). Одна ієрархія класів дає і документ, і валідацію.

27. Результат:

   ```text
   ▶ /catalog/items ["Catalog"]
   ▶ /catalog/export ["Catalog","Reports"]
   ▶ [{"name":"Catalog","description":"Products and categories"},{"name":"Reports","description":"Exports and statistics"}]
   ```
   Теги методу **додаються** до тегів контролера, а не замінюють їх: операція експорту з'являється в обох групах Swagger UI. `addTag` у `DocumentBuilder` задає опис і порядок груп — без нього тег існує лише як рядок в операціях.

28. Результат:

   ```text
   ▶ /api/v1/cats CatsController_list_v1
   ▶ /api/v2/cats CatsController_list_v2
   ▶ /health HealthController_check
   ```
   Документ відтворює ті самі правила, що й роутер: префікс і версії в шляхах, виключення з префікса. Маршрут для двох версій з'являється двічі, з різними `operationId` (`_v1`, `_v2`). Без версій у контролері (`health`) — без суфікса.

29. Результат:

   ```text
   ▶ [{"url":"https://api.example.com/api","description":"Production"},{"url":"http://localhost:3000/api","description":"Local"}]
   ▶ [ '/cats' ]
   ```
   `servers` — базові адреси, до яких клієнт додає шлях операції. Якщо префікс уже в адресі сервера, його прибирають зі шляхів через `ignoreGlobalPrefix`, інакше вийде `/api/api/cats`. Кілька серверів дозволяють у Swagger UI перемикатися між середовищами.

30. `▶ [ '/payments' ] [ '/orders', '/payments' ]`. `include` бере лише контролери перелічених модулів. Маршрути модулів, які вони імпортують, потрапляють у документ тільки з `deepScanRoutes: true`. Так можна документувати «фасадний» модуль разом з усім, що він збирає.

31. Результат:

   ```text
   ▶ /docs 404
   ▶ /openapi.json 200
   ▶ /docs-json 404
   ▶ /docs-yaml 404
   ▶ /api/v2-docs 200
   ▶ /v2-docs 404
   ▶ /api/v2-docs-json 200
   ```
   `ui: false` вимикає сторінку UI, `raw: ["json"]` лишає лише JSON (YAML — 404), `jsonDocumentUrl` переносить JSON на іншу адресу. `useGlobalPrefix: true` додає глобальний префікс до всіх шляхів документації — без нього вони живуть поза `api/`.

32. `▶ [ '/cats' ] [ '/cats', '/admin' ]`. `patchDocumentOnRequest` отримує запит і готовий документ і може повернути іншу версію — наприклад, без адміністративних маршрутів для звичайних користувачів. Це лише приховування опису: самі маршрути від цього не захищені, і роль у заголовку тут — ілюстрація, а не автентифікація.

33. Результат:

   ```text
   ▶ [{"name":"page","required":false,"in":"query","schema":{"default":1,"type":"integer","minimum":1,"maximum":9007199254740991}}]
   ▶ {"required":true,"content":{"application/json":{"schema":{"type":"object","properties":{"email":{"type":"string","format":"email","pattern":"^(?:[A-Za-z0-9_'+\\-]+\\.)*[A-Za-z0-9_'+\\-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9\\-]*\\.)+[A-Za-z]{2,}$"},"age":{"type":"integer","minimum":18,"maximum":9007199254740991},"tags":{"maxItems":5,"type":"array","items":{"type":"string"}}},"required":["email","tags"]}}}}
   ```
   Схема Zod для тіла стає JSON Schema з `format: email`, межами чисел, `maxItems` і переліком обов'язкових полів. Схема для `@Query()` розгортається в окремі query-параметри, як і query-DTO. `z.coerce.number()` описано як `number` — і це правильно для документа, хоча по дроту приходить рядок.

34. Результат:

   ```text
   ▶ [ undefined ]
   💥 TypeError: Cannot destructure property 'prototype' of 'type' as it is undefined.
   ```
   Тип `v.InferOutput<...>`, записаний прямо в сигнатурі через простір імен `v`, компілятор перетворює на звернення до `v.InferOutput` під час виконання; такого значення в модулі немає, тож у метаданих `undefined`. Маршрут працює (валідацію робить схема), а побудова документа падає. Псевдонім `type CreateComment = v.InferOutput<typeof createComment>` дає в метаданих `Object`.

35. TypeScript стирає типи під час компіляції. Під час виконання лишаються лише метадані `design:type`/`design:paramtypes`/`design:returntype`, які компілятор записує для **декорованих** членів класу, і то в спрощеному вигляді: `Array` без елементів, `Object` для об'єднань і інтерфейсів, `Promise` без вмісту. Властивості без декораторів не існують навіть як імена. Компенсують: 1) явні декоратори `@ApiProperty`/`@ApiOkResponse`/`@ApiQuery` з `type`, `enum`, `required`; 2) CLI-плагін, що працює під час компіляції, коли типи ще є в AST, і генерує ці декоратори; 3) схеми, що існують під час виконання (Zod через Standard Schema), — з них документ будується без жодних типів TypeScript.

36. `SwaggerModule.setup` реєструє маршрути напряму в HTTP-адаптері (Express/Fastify/Node), а не як контролери Nest. Guard'и, interceptor'и, pipes і фільтри працюють лише в конвеєрі контролерів, тож для `/docs`, `/docs-json`, `/docs-yaml` їх немає. Middleware з `app.use` діє, лише якщо зареєстрований до `setup()` (на Express і Node-адаптері). Варіанти: не викликати `setup` у продакшені; поставити middleware з перевіркою (basic auth, токен, IP) до `setup()` на всі три шляхи — `app.use("/docs", ...)` не покриває `/docs-json`; закрити шляхи на рівні проксі; генерувати документ у CI і публікувати в окремий закритий портал замість роздачі із застосунку.

37. Окремий скрипт створює застосунок (`NestFactory.create(AppModule, { logger: false })` — без `listen`, з підміненими зовнішніми підключеннями або з `preview: true`, щоб не підключатися до бази), застосовує ту саму `configureApp` (префікс, версії), будує `createDocument` і пише `openapi.json` (бажано зі стабільним порядком ключів і `excludeDynamicDefaults`, щоб файл не змінювався без причини). У CI крок генерує документ і порівнює з закоміченим: розбіжність означає, що контракт змінився без оновлення файлу. Інструмент на кшталт `oasdiff` класифікує зміни як сумісні (нове необов'язкове поле, новий маршрут) і несумісні (видалене поле, нове обов'язкове поле, змінений тип) — на несумісні CI вимагає нову версію API або явне погодження. З того ж файлу генерують клієнтів.

38. Документ і реальна відповідь розкривають внутрішню структуру: службові поля (`passwordHash`, `deletedAt`, зовнішні ключі), зв'язки, які можуть бути або не бути завантажені, назви колонок. Будь-яка міграція бази стає зміною публічного контракту і ламає клієнтів. Сутність з `@ApiProperty` змішує дві відповідальності (зберігання і API). Краще окремі класи відповіді (`UserView`) з явними полями, мапінг сутності на них (або `ClassSerializerInterceptor` з `@Expose`-стратегією), і `@ApiOkResponse({ type: UserView })`. Тоді схема бази і контракт API змінюються незалежно.

39. Плагін — коли DTO вже описані класами з `class-validator`, проєкт збирається Nest CLI, і хочеться прибрати дублювання: типи, `?`, масиви, enum'и, значення за замовчуванням і правила валідації переходять у документ автоматично, а тип повернення методу стає відповіддю. Обмеження: працює лише в збірці CLI/`ts-loader` (не у Vitest, `tsx`), лише для файлів `*.dto.ts`/`*.entity.ts`, з SWC потребує перевірки типів. Явні декоратори — коли збірка інша або потрібна точність: приклади, описи, `enumName`, `nullable`, складні схеми (`oneOf`, дженерики). Схеми Zod — коли валідація й так на Zod: одна схема дає валідацію, тип TypeScript і документ, і нічого не залежить від збірки. На практиці поєднують: плагін або Zod як основа і явні декоратори для уточнень.

40. Сумісні (клієнти продовжують працювати): новий маршрут; нове **необов'язкове** поле запиту; нове поле у відповіді (якщо клієнти ігнорують невідомі поля); послаблення обмежень запиту (більший `maxLength`); нове значення query-параметра з типовою поведінкою за замовчуванням. Несумісні: видалення чи перейменування маршруту, поля, параметра; нове **обов'язкове** поле чи параметр запиту; зміна типу чи формату поля; посилення обмежень запиту; видалення поля відповіді; нове значення enum у **відповіді** (клієнт зі строгим enum впаде); зміна статусу відповіді чи схеми помилки; нова вимога безпеки. Несумісні зміни роблять у новій версії API (`v2`), стару позначають `deprecated` і прибирають після міграції клієнтів.

41. `@nestjs/swagger` бере статус за замовчуванням з методу маршруту (200, для POST — 201) або з `@HttpCode()`, а решту — лише з `@Api*Response`. Реальний статус визначають ще й `@Res()` з ручним `res.status()`, interceptor'и, що змінюють статус, винятки й фільтри, перенаправлення. Декоратор `@ApiNoContentResponse()` без `@HttpCode(204)` описує в документі 204, а метод і далі відповідає 200. Синхронізують так: статус успіху — завжди через `@HttpCode`, а не через `res.status()`; відповіді помилок — спільними декораторами поруч із guard'ами і pipes, що їх породжують (`@Auth()` додає 401/403, валідація — 400); глобальні 500 — `addGlobalResponse`; e2e-тест контракту порівнює фактичні статуси з описаними.

42. Один з розв'язків:

   ```ts
   import { Body, Controller, Module, Post } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ApiProperty, ApiPropertyOptional, DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
   
   enum Visibility {
     Public = "public",
     Private = "private",
   }
   
   class CreateEventDto {
     @ApiProperty({ minLength: 3, maxLength: 100 })
     title: string;
   
     @ApiProperty()
     startsAt: Date;
   
     @ApiPropertyOptional({ type: [String], maxItems: 10 })
     tags?: string[];
   
     @ApiPropertyOptional({ type: "integer", minimum: 1, default: 50 })
     capacity?: number;
   
     @ApiProperty({ enum: Visibility, enumName: "Visibility" })
     visibility: Visibility;
   }
   
   @Controller("events")
   class EventsController {
     @Post()
     create(@Body() dto: CreateEventDto) {}
   }
   
   @Module({ controllers: [EventsController] })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule);
   const schemas = SwaggerModule.createDocument(app, new DocumentBuilder().build()).components?.schemas ?? {};
   console.log(JSON.stringify(schemas.CreateEventDto, null, 2));
   console.log(JSON.stringify(schemas.Visibility));
   ```

43. Один з розв'язків:

   ```ts
   import { Controller, Get, Module, Type, applyDecorators } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ApiExtraModels, ApiOkResponse, ApiProperty, DocumentBuilder, SwaggerModule, getSchemaPath } from "@nestjs/swagger";
   
   class PageMeta {
     @ApiProperty()
     total: number;
   
     @ApiProperty()
     page: number;
   }
   
   class ProductView {
     @ApiProperty()
     id: string;
   
     @ApiProperty()
     title: string;
   }
   
   class ReviewView {
     @ApiProperty()
     id: string;
   
     @ApiProperty({ minimum: 1, maximum: 5 })
     rating: number;
   }
   
   function ApiPaginated<T extends Type<unknown>>(model: T) {
     return applyDecorators(
       ApiExtraModels(PageMeta, model),
       ApiOkResponse({
         schema: {
           title: `${model.name.replace(/View$/, "")}Page`,
           allOf: [
             { $ref: getSchemaPath(PageMeta) },
             { type: "object", required: ["items"], properties: { items: { type: "array", items: { $ref: getSchemaPath(model) } } } },
           ],
         },
       }),
     );
   }
   
   @Controller()
   class CatalogController {
     @Get("products")
     @ApiPaginated(ProductView)
     products() {}
   
     @Get("reviews")
     @ApiPaginated(ReviewView)
     reviews() {}
   }
   
   @Module({ controllers: [CatalogController] })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule);
   const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
   console.log(Object.keys(document.components?.schemas ?? {}));
   for (const path of ["/products", "/reviews"]) {
     const response = document.paths[path].get?.responses["200"] as unknown as { content: { "application/json": { schema: { title: string } } } };
     console.log(path, response.content["application/json"].schema.title);
   }
   ```

44. Один з розв'язків:

   ```ts
   import { CanActivate, Controller, ExecutionContext, Get, Injectable, Module, SetMetadata, UseGuards, applyDecorators } from "@nestjs/common";
   import { NestFactory, Reflector } from "@nestjs/core";
   import { ApiBearerAuth, ApiForbiddenResponse, ApiUnauthorizedResponse, DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
   
   const ROLES = "roles";
   
   @Injectable()
   class RolesGuard implements CanActivate {
     constructor(private readonly reflector: Reflector) {}
   
     canActivate(ctx: ExecutionContext) {
       const roles = this.reflector.get<string[]>(ROLES, ctx.getHandler()) ?? [];
       return roles.includes(ctx.switchToHttp().getRequest().headers["x-role"]);
     }
   }
   
   function Auth(...roles: string[]) {
     return applyDecorators(
       SetMetadata(ROLES, roles),
       UseGuards(RolesGuard),
       ApiBearerAuth(),
       ApiUnauthorizedResponse({ description: "Missing or invalid token" }),
       ApiForbiddenResponse({ description: "Insufficient role" }),
     );
   }
   
   @Controller("admin")
   class AdminController {
     @Get("stats")
     @Auth("admin")
     stats() {
       return { users: 3 };
     }
   }
   
   @Module({ controllers: [AdminController] })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule);
   const document = SwaggerModule.createDocument(app, new DocumentBuilder().addBearerAuth().build());
   await app.listen(0);
   const url = await app.getUrl();
   
   console.log((await fetch(`${url}/admin/stats`)).status, (await fetch(`${url}/admin/stats`, { headers: { "x-role": "admin" } })).status);
   const op = document.paths["/admin/stats"].get;
   console.log(JSON.stringify(op?.security), Object.keys(op?.responses ?? {}));
   await app.close();
   ```

45. Один з розв'язків:

   ```ts
   import { Controller, Get, Module, Post } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
   import { mkdtemp, readFile, writeFile } from "node:fs/promises";
   import { tmpdir } from "node:os";
   import { join } from "node:path";
   
   @Controller("cats")
   class CatsController {
     @Get()
     list() {}
   
     @Post()
     create() {}
   }
   
   @Controller("owners")
   class OwnersController {
     @Get()
     list() {}
   }
   
   @Module({ controllers: [CatsController, OwnersController] })
   class AppModule {}
   
   function sortKeys(value: unknown): unknown {
     if (Array.isArray(value)) return value.map(sortKeys);
     if (value && typeof value === "object") {
       return Object.fromEntries(
         Object.keys(value)
           .sort()
           .map((key) => [key, sortKeys((value as Record<string, unknown>)[key])]),
       );
     }
     return value;
   }
   
   async function generate(file: string) {
     const app = await NestFactory.create(AppModule, { logger: false });
     const config = new DocumentBuilder().setTitle("Cats API").setVersion("1.0.0").addServer("https://api.example.com").build();
     const document = SwaggerModule.createDocument(app, config);
     await writeFile(file, JSON.stringify(sortKeys(document), null, 2) + "\n");
     await app.close();
   }
   
   const dir = await mkdtemp(join(tmpdir(), "openapi-"));
   await generate(join(dir, "a.json"));
   await generate(join(dir, "b.json"));
   const a = await readFile(join(dir, "a.json"), "utf8");
   const b = await readFile(join(dir, "b.json"), "utf8");
   console.log(JSON.stringify(a.slice(0, 60)));
   console.log(Object.keys(JSON.parse(a).paths).length, a === b);
   ```

46. Один з розв'язків:

   ```ts
   import { Body, Controller, Module, Patch } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { PartialType as MappedPartialType } from "@nestjs/mapped-types";
   import { ApiProperty, DocumentBuilder, OpenAPIObject, PartialType, SwaggerModule } from "@nestjs/swagger";
   
   class CreateTaskDto {
     @ApiProperty()
     title: string;
   
     @ApiProperty()
     done: boolean;
   }
   
   class UpdateTaskA extends MappedPartialType(CreateTaskDto) {}
   class UpdateTaskB extends PartialType(CreateTaskDto) {}
   
   @Controller()
   class TasksController {
     @Patch("a")
     a(@Body() dto: UpdateTaskA) {}
   
     @Patch("b")
     b(@Body() dto: UpdateTaskB) {}
   }
   
   @Module({ controllers: [TasksController] })
   class AppModule {}
   
   function emptySchemas(document: OpenAPIObject) {
     return Object.entries(document.components?.schemas ?? {})
       .filter(([, schema]) => "properties" in schema && Object.keys(schema.properties ?? {}).length === 0)
       .map(([name]) => name);
   }
   
   const app = await NestFactory.create(AppModule);
   console.log(emptySchemas(SwaggerModule.createDocument(app, new DocumentBuilder().build())));
   ```

47. Один з розв'язків:

   ```ts
   import { Controller, Get, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ApiProperty, DocumentBuilder, SwaggerModule, getSchemaPath } from "@nestjs/swagger";
   
   class ApiErrorView {
     @ApiProperty({ example: 400 })
     statusCode: number;
   
     @ApiProperty({ oneOf: [{ type: "string" }, { type: "array", items: { type: "string" } }] })
     message: string | string[];
   
     @ApiProperty({ example: "Bad Request" })
     error: string;
   }
   
   @Controller()
   class PingController {
     @Get("ping")
     ping() {}
   }
   
   @Module({ controllers: [PingController] })
   class AppModule {}
   
   const errorContent = { "application/json": { schema: { $ref: getSchemaPath(ApiErrorView) } } };
   const app = await NestFactory.create(AppModule);
   const config = new DocumentBuilder()
     .addGlobalResponse({ status: 400, description: "Validation failed", content: errorContent })
     .addGlobalResponse({ status: 500, description: "Unexpected error", content: errorContent })
     .build();
   const document = SwaggerModule.createDocument(app, config, { extraModels: [ApiErrorView] });
   
   const responses = document.paths["/ping"].get?.responses as Record<string, { content?: Record<string, { schema: { $ref: string } }> }>;
   console.log(Object.keys(responses), responses["400"].content?.["application/json"].schema.$ref);
   console.log(JSON.stringify(document.components?.schemas?.ApiErrorView));
   ```

48. Один з розв'язків:

   ```ts
   import { Controller, Get, HttpCode, HttpException, INestApplication, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ApiOkResponse, DocumentBuilder, OpenAPIObject, SwaggerModule } from "@nestjs/swagger";
   
   @Controller()
   class DemoController {
     @Get("ok")
     @ApiOkResponse()
     ok() {
       return "ok";
     }
   
     @Get("created-by-mistake")
     @HttpCode(201)
     @ApiOkResponse()
     wrong() {
       return "x";
     }
   
     @Get("teapot")
     @ApiOkResponse()
     teapot() {
       throw new HttpException("short and stout", 418);
     }
   }
   
   @Module({ controllers: [DemoController] })
   class AppModule {}
   
   async function assertDocumented(app: INestApplication, document: OpenAPIObject) {
     const url = await app.getUrl();
     const problems: string[] = [];
     for (const [path, item] of Object.entries(document.paths)) {
       if (!item.get || path.includes("{")) continue;
       const documented = Object.keys(item.get.responses);
       const res = await fetch(url + path);
       if (!documented.includes(String(res.status))) {
         problems.push(`GET ${path}: got ${res.status}, documented ${documented.join(",")}`);
       }
     }
     return problems;
   }
   
   const app = await NestFactory.create(AppModule);
   const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
   await app.listen(0);
   console.log(await assertDocumented(app, document));
   await app.close();
   ```

49. Один з розв'язків:

   ```ts
   import { Body, Controller, Module, Post, UploadedFile, UseInterceptors } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { FileInterceptor } from "@nestjs/platform-express";
   import { ApiBody, ApiConsumes, ApiProperty, ApiPropertyOptional, DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
   
   class AvatarUploadDto {
     @ApiProperty({ type: "string", format: "binary" })
     file: unknown;
   
     @ApiPropertyOptional()
     alt?: string;
   }
   
   @Controller("avatars")
   class AvatarsController {
     @Post()
     @UseInterceptors(FileInterceptor("file"))
     @ApiConsumes("multipart/form-data")
     @ApiBody({ type: AvatarUploadDto })
     upload(@UploadedFile() file: Express.Multer.File, @Body("alt") alt?: string) {}
   }
   
   @Module({ controllers: [AvatarsController] })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule);
   const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
   console.log(JSON.stringify(document.paths["/avatars"].post?.requestBody));
   console.log(JSON.stringify(document.components?.schemas?.AvatarUploadDto));
   ```

50. Один з розв'язків:

   ```ts
   import { Controller, Get, Module, VersioningType } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
   
   @Controller({ path: "cats", version: ["1", "2"] })
   class CatsController {
     @Get()
     list() {}
   }
   
   @Controller("health")
   class HealthController {
     @Get()
     check() {}
   }
   
   @Module({ controllers: [CatsController, HealthController] })
   class AppModule {}
   
   function operationId(controllerKey: string, methodKey: string, version?: string) {
     const resource = controllerKey.replace(/Controller$/, "");
     return `${methodKey}${resource}${version ? `V${version.replace(/^v/, "")}` : ""}`;
   }
   
   const app = await NestFactory.create(AppModule);
   app.enableVersioning({ type: VersioningType.URI });
   const document = SwaggerModule.createDocument(app, new DocumentBuilder().build(), { operationIdFactory: operationId });
   for (const [path, item] of Object.entries(document.paths)) console.log(path, item.get?.operationId);
   ```
