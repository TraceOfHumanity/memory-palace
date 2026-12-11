# NestJS: контролери

Контролер — клас, який приймає HTTP-запити і повертає відповіді. Він описує **API**: які шляхи і методи існують, звідки брати дані запиту (шлях, query-рядок, тіло, заголовки), який статус і заголовки відповіді поставити. Сама робота — запити до бази, обчислення — належить сервісам ([03-providers-and-dependency-injection.md](03-providers-and-dependency-injection.md)). Хороший обробник у контролері — кілька рядків: дістати дані, викликати сервіс, повернути результат.

Пов'язані нотатки: [NestJS — зміст](NestJS%20—%20зміст.md), [01-overview.md](01-overview.md), [06.2-pipes-and-validation.md](06.2-pipes-and-validation.md), [06.5-exception-filters.md](06.5-exception-filters.md), [07.2-custom-decorators-and-execution-context.md](07.2-custom-decorators-and-execution-context.md), [09.3-http-features.md](09.3-http-features.md).

Під прикладами стоїть блок результатів: `GET /path` — запит, рядки `Ім'я: значення` під ним — заголовки запиту, `→ 200 …` — статус і тіло відповіді (`[HTML]` — текст HTML-сторінки), рядки з відступом під відповіддю — її заголовки, `▶` — вивід у консоль, `✗ рядок N, TSxxxx` — помилка TypeScript, `💥` — виняток під час запуску. Якщо в прикладі немає власного запуску, застосунок створено з `AppModule` звичайним `NestFactory.create()`.

---

## 1. `@Controller()` і маршрути

`@Controller("cats")` робить клас контролером і задає **префікс** усіх його маршрутів. Декоратор методу (`@Get`, `@Post`…) задає HTTP-метод і решту шляху. Повний шлях — глобальний префікс + префікс контролера + шлях методу.

```ts
import { Controller, Delete, Get, Module, Patch, Post, Put } from "@nestjs/common";

@Controller("cats")
class CatsController {
  @Get()
  findAll() {
    return "GET /cats";
  }

  @Get("breeds")
  breeds() {
    return "GET /cats/breeds";
  }

  @Post()
  create() {
    return "POST /cats";
  }

  @Put(":id")
  replace() {
    return "PUT /cats/:id";
  }

  @Patch(":id")
  update() {
    return "PATCH /cats/:id";
  }

  @Delete(":id")
  remove() {
    return "DELETE /cats/:id";
  }
}

@Module({ controllers: [CatsController] })
class AppModule {}
```

```text
GET /cats
→ 200 GET /cats
GET /cats/breeds
→ 200 GET /cats/breeds
POST /cats
→ 201 POST /cats
PUT /cats/1
→ 200 PUT /cats/:id
PATCH /cats/1
→ 200 PATCH /cats/:id
DELETE /cats/1
→ 200 DELETE /cats/:id
```

Декоратори методів: `@Get`, `@Post`, `@Put`, `@Patch`, `@Delete`, `@Options`, `@Head`, `@All` (будь-який метод), `@Search`, а з v12 — `@QueryMethod` для нового HTTP-методу `QUERY` (назва не `@Query`, бо так звуть декоратор query-параметрів). Ім'я методу класу ні на що не впливає — важливий лише декоратор.

Префікс і шлях методу можуть бути масивами — тоді один обробник обслуговує кілька шляхів:

```ts
import { Controller, Get, Module } from "@nestjs/common";

@Controller(["profile", "me"])
class ProfileController {
  @Get(["", "info"])
  info() {
    return { name: "Ann" };
  }
}

@Module({ controllers: [ProfileController] })
class AppModule {}
```

```text
GET /profile
→ 200 {"name":"Ann"}
GET /me/info
→ 200 {"name":"Ann"}
```

Повна форма `@Controller({ path, host, version, scope })` додає піддомен ([§12](#12-піддомени-host)), версію API ([09.3-http-features.md](09.3-http-features.md)) і область видимості ([05.2-injection-scopes-and-module-ref.md](05.2-injection-scopes-and-module-ref.md)).

## 2. Шаблони шляхів: wildcard і необов'язкові частини

Express 5 (а за ним Nest 11+) змінив синтаксис шаблонів. Nest пропускає простий `*` у кінці шляху, а в «чистому» Express 5 wildcard має бути іменований (`*path`). Необов'язковий сегмент пишуть у фігурних дужках:

```ts
import { Controller, Get, Module, Param } from "@nestjs/common";

@Controller()
class FilesController {
  @Get("files/*")
  any() {
    return "any file";
  }

  @Get("docs/*path")
  docs(@Param("path") path: string[]) {
    return { path };
  }

  @Get("posts{/:page}")
  posts(@Param("page") page?: string) {
    return { page: page ?? null };
  }
}

@Module({ controllers: [FilesController] })
class AppModule {}
```

```text
GET /files/a/b.txt
→ 200 any file
GET /docs/guide/intro
→ 200 {"path":["guide","intro"]}
GET /posts
→ 200 {"page":null}
GET /posts/2
→ 200 {"page":"2"}
```

Іменований wildcard у Express 5 повертає **масив сегментів**. Регулярні вирази й символи `?`, `+`, `(` у шляхах Express 5 більше не підтримує.

## 3. Параметри шляху: `@Param()`

```ts
import { Controller, Get, Module, Param } from "@nestjs/common";

@Controller("users/:userId/orders")
class OrdersController {
  @Get(":orderId")
  one(@Param("userId") userId: string, @Param("orderId") orderId: string) {
    return { userId, orderId };
  }

  @Get()
  all(@Param() params: Record<string, string>) {
    return params;
  }
}

@Module({ controllers: [OrdersController] })
class AppModule {}
```

```text
GET /users/7/orders/42
→ 200 {"userId":"7","orderId":"42"}
GET /users/7/orders
→ 200 {"userId":"7"}
```

- `@Param("id")` — одне значення, `@Param()` — об'єкт усіх параметрів.
- Параметри можуть бути і в префіксі контролера.
- Значення **завжди рядок**. Анотація `id: number` нічого не перетворює — вона лише бреше компілятору. Перетворення і перевірку роблять pipes: `@Param("id", ParseIntPipe) id: number` ([06.2-pipes-and-validation.md](06.2-pipes-and-validation.md)).

```ts
import { Controller, Get, Module, Param, ParseIntPipe } from "@nestjs/common";

@Controller("items")
class ItemsController {
  @Get("raw/:id")
  raw(@Param("id") id: number) {
    return { id, type: typeof id, next: id + 1 };
  }

  @Get(":id")
  parsed(@Param("id", ParseIntPipe) id: number) {
    return { id, type: typeof id, next: id + 1 };
  }
}

@Module({ controllers: [ItemsController] })
class AppModule {}
```

```text
GET /items/raw/5
→ 200 {"id":"5","type":"string","next":"51"}
GET /items/5
→ 200 {"id":5,"type":"number","next":6}
GET /items/five
→ 400 {"message":"Validation failed (numeric string is expected)","error":"Bad Request","statusCode":400}
```

`"5" + 1` дає `"51"` — класична помилка, яку не ловить TypeScript.

## 4. Query-рядок: `@Query()`

```ts
import { Controller, Get, Module, Query } from "@nestjs/common";

@Controller("search")
class SearchController {
  @Get()
  search(@Query("q") q: string, @Query("page") page: string, @Query() all: Record<string, unknown>) {
    return { q, page: page ?? null, all };
  }
}

@Module({ controllers: [SearchController] })
class AppModule {}
```

```text
GET /search?q=cat&page=2
→ 200 {"q":"cat","page":"2","all":{"q":"cat","page":"2"}}
GET /search?q=cat
→ 200 {"q":"cat","page":null,"all":{"q":"cat"}}
GET /search?tag=a&tag=b
→ 200 {"page":null,"all":{"tag":["a","b"]}}
GET /search?filter[name]=Ann
→ 200 {"page":null,"all":{"filter[name]":"Ann"}}
```

- Відсутній параметр — `undefined` (у JSON поле зникає).
- Повторений ключ дає **масив** — тип `string` у сигнатурі тут неправда, і код має це враховувати.
- Express 5 за замовчуванням використовує «простий» парсер: дужки `filter[name]` не розбираються у вкладений об'єкт. Для вкладених об'єктів вмикають розширений парсер: `app.set("query parser", "extended")` на Express (на `NodeAdapter` — опція `querystringParser`).

```ts
import { Controller, Get, Module, Query } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { NestExpressApplication } from "@nestjs/platform-express";

@Controller("search")
class SearchController {
  @Get()
  search(@Query() all: Record<string, unknown>) {
    return all;
  }
}

@Module({ controllers: [SearchController] })
class AppModule {}

const app = await NestFactory.create<NestExpressApplication>(AppModule);
app.set("query parser", "extended");
await app.listen(3000);
```

```text
GET /search?filter[name]=Ann&filter[age]=30&ids[]=1&ids[]=2
→ 200 {"filter":{"name":"Ann","age":"30"},"ids":["1","2"]}
```

## 5. Тіло запиту: `@Body()` і DTO

`@Body()` дає розібране тіло, `@Body("field")` — одне поле. Nest за замовчуванням розбирає JSON і `application/x-www-form-urlencoded`.

Форму даних описують класом **DTO** (Data Transfer Object):

```ts
import { Body, Controller, Module, Post } from "@nestjs/common";

class CreateCatDto {
  name: string;
  age: number;
}

@Controller("cats")
class CatsController {
  @Post()
  create(@Body() dto: CreateCatDto) {
    return { received: dto ?? "nothing", isDto: dto instanceof CreateCatDto, ageType: typeof dto?.age };
  }

  @Post("name")
  name(@Body("name") name: string) {
    return { name };
  }
}

@Module({ controllers: [CatsController] })
class AppModule {}
```

```text
POST /cats {"name":"Tom","age":"3","admin":true}
→ 201 {"received":{"name":"Tom","age":"3","admin":true},"isDto":false,"ageType":"string"}
POST /cats/name {"name":"Tom"}
→ 201 {"name":"Tom"}
POST /cats name=Tom&age=3
Content-Type: application/x-www-form-urlencoded
→ 201 {"received":{"name":"Tom","age":"3"},"isDto":false,"ageType":"string"}
POST /cats hello
→ 201 {"received":"nothing","isDto":false,"ageType":"undefined"}
```

Три важливі речі:

1. **DTO — лише тип.** Без `ValidationPipe` з `transform: true` `dto` — звичайний об'єкт, не екземпляр класу; рядок `"3"` не стає числом; зайве поле `admin` проходить усередину. Перевірку, перетворення і відсіювання зайвих полів дає валідація ([06.2-pipes-and-validation.md](06.2-pipes-and-validation.md)).
2. **DTO — клас, а не інтерфейс.** Інтерфейси зникають при компіляції, а клас лишається в метаданих `design:paramtypes` — з нього `ValidationPipe` знає, що перевіряти.
3. Форма `x-www-form-urlencoded` розбирається в об'єкт рядків. Тіло з непідтримуваним `Content-Type` (тут `text/plain`) не розбирається взагалі: `@Body()` дає `undefined`, і звернення `dto.age` без перевірки впало б з `500`.

Розмір тіла Express обмежує 100 КБ — більші запити отримують `413`. Ліміт змінюють `app.useBodyParser("json", { limit: "10mb" })`.

## 6. Заголовки, IP, хост

```ts
import { Controller, Get, Headers, Ip, Module } from "@nestjs/common";

@Controller("whoami")
class WhoAmIController {
  @Get()
  who(@Headers("user-agent") agent: string, @Headers("X-Request-Id") requestId: string, @Ip() ip: string) {
    return { agent, requestId, ip };
  }
}

@Module({ controllers: [WhoAmIController] })
class AppModule {}
```

```text
GET /whoami
User-Agent: curl/8.0
X-Request-Id: r-1
→ 200 {"agent":"curl/8.0","requestId":"r-1","ip":"::ffff:127.0.0.1"}
```

Імена заголовків нечутливі до регістру — Node.js приводить їх до нижнього. `@Headers()` без аргументу дає весь об'єкт заголовків.

Повний набір декораторів параметрів:

| Декоратор | Що дає |
|---|---|
| `@Param(key?)` | параметри шляху (`req.params`) |
| `@Query(key?)` | query-рядок (`req.query`) |
| `@Body(key?)` | тіло (`req.body`) |
| `@Headers(name?)` | заголовки |
| `@Ip()` | IP клієнта |
| `@HostParam(key?)` | параметри з `host` контролера |
| `@Session()` | сесія (`req.session`, потрібне middleware сесій) |
| `@RawBody()` | сире тіло як `Buffer` (опція `rawBody: true`) |
| `@Req()` / `@Request()` | об'єкт запиту платформи |
| `@Res()` / `@Response()` | об'єкт відповіді платформи |
| `@Next()` | функція `next` платформи |
| `@UploadedFile()` | завантажений файл ([09.3-http-features.md](09.3-http-features.md)) |

`@Param`, `@Query`, `@Body` і `@RawBody` другим аргументом (або в об'єкті опцій) приймають pipes, а з v12 — і схему Standard Schema (`@Body({ schema })`), див. [06.2-pipes-and-validation.md](06.2-pipes-and-validation.md).

## 7. Що повертає обробник і як це стає відповіддю

У **стандартному режимі** обробник просто повертає значення, а Nest сам формує відповідь:

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { of } from "rxjs";

@Controller("r")
class ReturnController {
  @Get("object")
  object() {
    return { a: 1 };
  }

  @Get("string")
  string() {
    return "text";
  }

  @Get("number")
  number() {
    return 42;
  }

  @Get("boolean")
  boolean() {
    return false;
  }

  @Get("null")
  nil() {
    return null;
  }

  @Get("promise")
  async promise() {
    return { async: true };
  }

  @Get("observable")
  observable() {
    return of(1, 2, 3);
  }

  @Get("map")
  map() {
    return new Map([["a", 1]]);
  }

  @Get("date")
  date() {
    return new Date(Date.UTC(2026, 0, 1));
  }
}

@Module({ controllers: [ReturnController] })
class AppModule {}
```

```text
GET /r/object
→ 200 {"a":1}
  content-type: application/json; charset=utf-8
GET /r/string
→ 200 text
  content-type: text/html; charset=utf-8
GET /r/number
→ 200 42
GET /r/boolean
→ 200 false
GET /r/null
→ 200
  content-length: 0
GET /r/promise
→ 200 {"async":true}
GET /r/observable
→ 200 3
GET /r/map
→ 200 {}
GET /r/date
→ 200 "2026-01-01T00:00:00.000Z"
```

Правила Express-адаптера:

- **об'єкт і масив** → `JSON.stringify`, `application/json`;
- **рядок, число, boolean** → текст із `text/html` (тому JSON-API повертають об'єкти, а не голі значення);
- **`null` і `undefined`** → порожнє тіло, `200`;
- **Promise** → Nest чекає результат;
- **Observable** → Nest бере **останнє** значення після завершення потоку;
- **`Buffer`** — теж об'єкт: стає JSON `{"type":"Buffer","data":[…]}`; для байтів — `StreamableFile` або потік;
- **`Map`, `Set`** — серіалізуються як `{}` (так працює `JSON.stringify`), **`Date`** — рядком ISO через `toJSON()`.

### Потоки

З v12.4 обробник може повернути асинхронний генератор, `ReadableStream` або web-`Response` — Nest передає дані клієнту частинами в міру появи:

```ts
import { Controller, Get, Module } from "@nestjs/common";

@Controller("stream")
class StreamController {
  @Get("text")
  async *text() {
    yield "Hello, ";
    yield "stream!";
  }

  @Get("ndjson")
  async *ndjson() {
    yield { n: 1 };
    yield { n: 2 };
  }

  @Get("response")
  response() {
    return new Response("accepted", { status: 202, headers: { "x-job": "17" } });
  }
}

@Module({ controllers: [StreamController] })
class AppModule {}
```

```text
GET /stream/text
→ 200 Hello, stream!
  content-type: text/plain; charset=utf-8
GET /stream/ndjson
→ 200 {"n":1}
{"n":2}
  content-type: application/x-ndjson
GET /stream/response
→ 202 accepted
  x-job: 17
```

Тип першого фрагмента визначає `Content-Type`: рядки — `text/plain`, двійкові дані — `application/octet-stream`, об'єкти — по рядку JSON на об'єкт (NDJSON). `Response` — це вся відповідь: його статус і заголовки мають пріоритет. Файли віддають через `StreamableFile`, а Server-Sent Events — через `@Sse()` ([09.3-http-features.md](09.3-http-features.md)).

## 8. Статус-код, заголовки, редирект

За замовчуванням статус — `200`, для `POST` — `201`.

```ts
import { Controller, Delete, Get, Header, HttpCode, HttpStatus, Module, Param, Post, Query, Redirect } from "@nestjs/common";

@Controller("cats")
class CatsController {
  @Post()
  create() {
    return { id: 1 };
  }

  @Post("search")
  @HttpCode(HttpStatus.OK)
  search() {
    return [];
  }

  @Delete(":id")
  @HttpCode(204)
  remove(@Param("id") id: string) {
    return { deleted: id };
  }

  @Get("export")
  @Header("Content-Type", "text/csv")
  @Header("Cache-Control", "no-store")
  export() {
    return "id,name\n1,Tom";
  }

  @Get("docs")
  @Redirect("https://docs.nestjs.com", 301)
  docs(@Query("version") version?: string) {
    if (version) return { url: `https://docs.nestjs.com/v${version}/` };
  }
}

@Module({ controllers: [CatsController] })
class AppModule {}
```

```text
POST /cats
→ 201 {"id":1}
POST /cats/search
→ 200 []
DELETE /cats/1
→ 204
GET /cats/export
→ 200 id,name
1,Tom
  content-type: text/csv; charset=utf-8
  cache-control: no-store
GET /cats/docs
→ 301 Moved Permanently. Redirecting to https://docs.nestjs.com
  location: https://docs.nestjs.com
GET /cats/docs?version=11
→ 301 Moved Permanently. Redirecting to https://docs.nestjs.com/v11/
  location: https://docs.nestjs.com/v11/
```

- `@HttpCode(204)` — статус «No Content»: тіло відкидається, навіть якщо обробник щось повернув.
- `@Header(name, value)` — статичний заголовок. Динамічні заголовки ставлять через `@Res({ passthrough: true })` або interceptor.
- `@Redirect(url, status)` — статичний редирект; обробник може повернути `{ url, statusCode }` і перевизначити його. Повернення нічого (`undefined`) лишає значення з декоратора.
- `HttpStatus` — перелік усіх кодів (`HttpStatus.CREATED === 201`), читабельніший за числа.

Статус, що залежить від логіки (наприклад, `404`, коли запису немає), задають **винятком**: `throw new NotFoundException()` ([06.5-exception-filters.md](06.5-exception-filters.md)).

## 9. Об'єкти запиту і відповіді платформи: `@Req()` і `@Res()`

`@Req()` дає об'єкт запиту Express (або Fastify) — з ним доступне все, чого немає в декораторах:

```ts
import { Controller, Get, Module, Req } from "@nestjs/common";
import type { Request } from "express";

@Controller("info")
class InfoController {
  @Get(":id")
  info(@Req() req: Request) {
    return { method: req.method, url: req.originalUrl, params: req.params, query: req.query };
  }
}

@Module({ controllers: [InfoController] })
class AppModule {}
```

```text
GET /info/5?x=1
→ 200 {"method":"GET","url":"/info/5?x=1","params":{"id":"5"},"query":{"x":"1"}}
```

`@Res()` перемикає обробник у **ручний режим** (library-specific): Nest більше не відправляє відповідь сам, це обов'язок коду. Якщо забути `res.send()`, клієнт не отримає відповіді взагалі:

```ts
import { Controller, Get, Module, Res } from "@nestjs/common";
import type { Response } from "express";

@Controller("manual")
class ManualController {
  @Get("ok")
  ok(@Res() res: Response) {
    res.status(202).json({ manual: true });
  }

  @Get("ignored")
  ignored(@Res() res: Response) {
    res.status(200).send("from res");
    return "from return";
  }

  @Get("passthrough")
  passthrough(@Res({ passthrough: true }) res: Response) {
    res.setHeader("X-Total-Count", "3");
    res.status(206);
    return [1, 2, 3];
  }

  @Get("forgot")
  forgot(@Res() res: Response) {
    return "nobody sends me";
  }
}

@Module({ controllers: [ManualController] })
class AppModule {}
```

```text
GET /manual/ok
→ 202 {"manual":true}
GET /manual/ignored
→ 200 from res
GET /manual/passthrough
→ 206 [1,2,3]
  x-total-count: 3
```

Запит до `/manual/forgot` «висів» би, доки клієнт не перерве з'єднання за тайм-аутом, — тому його тут не показано.

Ціна ручного режиму: код прив'язаний до Express, interceptors, що трансформують результат, і `@HttpCode` не діють, тестувати важче. `@Res({ passthrough: true })` — компроміс: можна поставити cookie, заголовок чи статус, а тіло відправить Nest зі значення, що повернуто.

## 10. Асинхронність

Обробник може бути `async`, повертати Promise або Observable. Виняток в `async`-обробнику перехоплюється так само, як і синхронний:

```ts
import { Controller, Get, Module, NotFoundException, Param } from "@nestjs/common";

const db = new Map([["1", { id: "1", name: "Tom" }]]);

@Controller("cats")
class CatsController {
  @Get(":id")
  async one(@Param("id") id: string) {
    await new Promise((resolve) => setTimeout(resolve, 5));
    const cat = db.get(id);
    if (!cat) throw new NotFoundException(`Cat ${id} not found`);
    return cat;
  }
}

@Module({ controllers: [CatsController] })
class AppModule {}
```

```text
GET /cats/1
→ 200 {"id":"1","name":"Tom"}
GET /cats/2
→ 404 {"message":"Cat 2 not found","error":"Not Found","statusCode":404}
```

Код у Node.js однопотоковий: поки обробник `await`-ить базу, процес обслуговує інші запити. Тому стан, спільний для запитів (поля одинаків), небезпечний: два запити можуть «перемежовуватися» між `await`.

## 11. Порядок маршрутів

Express перевіряє маршрути в порядку реєстрації, а Nest реєструє їх у порядку оголошення методів (і контролерів у модулі). Параметризований `@Get(":id")` перед `@Get("me")` перехоплює `/me`. Рішення:

- оголошувати статичні шляхи раніше за параметризовані;
- `NestFactory.create(AppModule, { routeResolutionStrategy: "specificity" })` — Nest сам ставить конкретніші маршрути першими (з v12);
- `routeConflictPolicy: { duplicate: "error", shadow: "warn" }` — діагностика дублікатів і затінень при запуску.

Fastify і Node-адаптер мають маршрутизатори, що самі ранжують маршрути за конкретністю; порядок важить лише на Express.

```ts
import { Controller, Get, Module, Param } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { NodeAdapter } from "@nestjs/platform-node";

@Controller("users")
class UsersController {
  @Get(":id")
  one(@Param("id") id: string) {
    return `user ${id}`;
  }

  @Get("me")
  me() {
    return "current user";
  }
}

@Module({ controllers: [UsersController] })
class AppModule {}

const app = await NestFactory.create(AppModule, new NodeAdapter());
await app.listen(3000);
```

```text
GET /users/me
→ 200 current user
GET /users/7
→ 200 user 7
```

## 12. Піддомени: `host`

```ts
import { Controller, Get, HostParam, Module } from "@nestjs/common";

@Controller({ host: ":tenant.shop.test" })
class TenantController {
  @Get()
  home(@HostParam("tenant") tenant: string) {
    return { tenant };
  }
}

@Controller()
class PublicController {
  @Get()
  home() {
    return "public site";
  }
}

@Module({ controllers: [TenantController, PublicController] })
class AppModule {}
```

```text
GET /
Host: acme.shop.test
→ 200 {"tenant":"acme"}
GET /
Host: localhost
→ 200 public site
```

Контролер з `host` обслуговує лише запити з відповідним заголовком `Host`; решту отримують контролери без `host`. Fastify піддомени не підтримує.

## 13. Повний CRUD-контролер

Типовий ресурс — п'ять маршрутів, статуси за REST-конвенцією, логіка в сервісі:

```ts
import { Body, Controller, Delete, Get, HttpCode, Injectable, Module, NotFoundException, Param, ParseIntPipe, Patch, Post, Query } from "@nestjs/common";

class CreateTodoDto {
  title: string;
}

class UpdateTodoDto {
  title?: string;
  done?: boolean;
}

interface Todo {
  id: number;
  title: string;
  done: boolean;
}

@Injectable()
class TodosService {
  private todos: Todo[] = [];
  private nextId = 1;

  create(dto: CreateTodoDto) {
    const todo = { id: this.nextId++, title: dto.title, done: false };
    this.todos.push(todo);
    return todo;
  }

  findAll(done?: boolean) {
    return done === undefined ? this.todos : this.todos.filter((t) => t.done === done);
  }

  findOne(id: number) {
    const todo = this.todos.find((t) => t.id === id);
    if (!todo) throw new NotFoundException(`Todo ${id} not found`);
    return todo;
  }

  update(id: number, dto: UpdateTodoDto) {
    return Object.assign(this.findOne(id), dto);
  }

  remove(id: number) {
    this.findOne(id);
    this.todos = this.todos.filter((t) => t.id !== id);
  }
}

@Controller("todos")
class TodosController {
  constructor(private readonly todos: TodosService) {}

  @Post()
  create(@Body() dto: CreateTodoDto) {
    return this.todos.create(dto);
  }

  @Get()
  findAll(@Query("done") done?: string) {
    return this.todos.findAll(done === undefined ? undefined : done === "true");
  }

  @Get(":id")
  findOne(@Param("id", ParseIntPipe) id: number) {
    return this.todos.findOne(id);
  }

  @Patch(":id")
  update(@Param("id", ParseIntPipe) id: number, @Body() dto: UpdateTodoDto) {
    return this.todos.update(id, dto);
  }

  @Delete(":id")
  @HttpCode(204)
  remove(@Param("id", ParseIntPipe) id: number) {
    this.todos.remove(id);
  }
}

@Module({ controllers: [TodosController], providers: [TodosService] })
class AppModule {}
```

```text
POST /todos {"title":"Learn Nest"}
→ 201 {"id":1,"title":"Learn Nest","done":false}
POST /todos {"title":"Write notes"}
→ 201 {"id":2,"title":"Write notes","done":false}
PATCH /todos/1 {"done":true}
→ 200 {"id":1,"title":"Learn Nest","done":true}
GET /todos?done=true
→ 200 [{"id":1,"title":"Learn Nest","done":true}]
DELETE /todos/2
→ 204
GET /todos/2
→ 404 {"message":"Todo 2 not found","error":"Not Found","statusCode":404}
GET /todos
→ 200 [{"id":1,"title":"Learn Nest","done":true}]
```

| Дія | Метод і шлях | Успішний статус |
|---|---|---|
| створити | `POST /todos` | `201` + створений об'єкт |
| список | `GET /todos` | `200` |
| один | `GET /todos/:id` | `200` або `404` |
| часткове оновлення | `PATCH /todos/:id` | `200` + оновлений об'єкт |
| повна заміна | `PUT /todos/:id` | `200` |
| видалити | `DELETE /todos/:id` | `204` без тіла |

---

## Кілька способів зрозуміти

Ключовий приклад — `@Get(":id") findOne(@Param("id", ParseIntPipe) id: number)` у `@Controller("todos")`.

**1. Як таблиця маршрутизації.** Після запуску Nest має таблицю «метод + шаблон шляху → (клас, метод, список аргументів)». Рядок для цього прикладу: `GET /todos/:id → TodosController.findOne, аргумент 0 = params.id через ParseIntPipe`. Запит лише знаходить рядок і обчислює аргументи.

**2. Як функція-обгортка.** Nest генерує для Express приблизно таке:

```ts
expressApp.get("/todos/:id", async (req, res) => {
  const id = await new ParseIntPipe().transform(req.params.id, { type: "param", data: "id" });
  const result = await controller.findOne(id);
  res.status(200).json(result);
});
```

Декоратори параметрів — це інструкції «звідки взяти аргумент N», `@HttpCode` — константа в `res.status()`.

**3. Через межу відповідальності.** Контролер — «митний пункт» між HTTP і доменом: на вході HTTP-дані (рядки, заголовки) перетворюються на типізовані значення, на виході доменні об'єкти — на HTTP-відповідь (статус, JSON). Усередині сервісу немає ні `req`, ні статусів — лише `id: number`.

**4. Через тест.** Контролер — звичайний клас: `new TodosController(fakeService).findOne(1)` викликає метод без HTTP. Усе HTTP-специфічне (шлях, статус, pipes) — у метаданих, які Nest застосовує лише під час справжнього запиту. Тому unit-тест перевіряє логіку методу, а e2e-тест — метадані ([13-testing.md](13-testing.md)).

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `@Param("id") id: number` без pipe | `id` — рядок, `id + 1 === "51"` | `ParseIntPipe` або валідація з `transform` |
| DTO — інтерфейс | валідатор не бачить типу | DTO — клас |
| Очікувати, що DTO відкидає зайві поля | у сервіс приходить `admin: true` | `ValidationPipe({ whitelist: true })` |
| `@Res()` без `send`/`json` | запит висить до тайм-ауту | повертати значення або `passthrough: true` |
| Повертати число чи рядок у JSON-API | `text/html`, клієнт не може `res.json()` | повертати об'єкт |
| `@Get(":id")` перед `@Get("me")` | `/me` потрапляє в `:id` | статичні раніше або `routeResolutionStrategy` |
| Регулярні вирази й `*` посередині шляху | помилка Express 5 при запуску | іменовані wildcard `*path`, `{/:opt}` |
| `@HttpCode(204)` і очікування тіла | тіло відкидається | `200` з тілом або `204` без |
| Статус помилки через `res.status(404)` | обхід фільтрів винятків | `throw new NotFoundException()` |
| Бізнес-логіка в контролері | дублювання, важко тестувати | контролер викликає сервіс |

## Шпаргалка

```ts
@Controller("cats")
export class CatsController {
  constructor(private readonly cats: CatsService) {}

  @Post() create(@Body() dto: CreateCatDto) {}
  @Get() findAll(@Query("page") page?: string) {}
  @Get(":id") findOne(@Param("id", ParseIntPipe) id: number) {}
  @Patch(":id") update(@Param("id", ParseIntPipe) id: number, @Body() dto: UpdateCatDto) {}
  @Delete(":id") @HttpCode(204) remove(@Param("id", ParseIntPipe) id: number) {}

  @Get("export") @Header("Content-Type", "text/csv") export() {}
  @Get("old") @Redirect("/cats", 301) old() {}
  @Get("raw") raw(@Req() req: Request, @Res({ passthrough: true }) res: Response) {}
  @Get("stream") async *stream() { yield "chunk"; }
}
```

## Задачі для закріплення

### Рівень 1. Маршрути

**1.** Що поверне кожен запит?

```ts
import { Controller, Get, Module, Post } from "@nestjs/common";

@Controller("books")
class BooksController {
  @Get()
  list() {
    return ["Dune"];
  }

  @Post()
  add() {
    return { added: true };
  }
}

@Module({ controllers: [BooksController] })
class AppModule {}
```

```http
GET /books
POST /books
PUT /books
```

**2.** Що поверне кожен запит?

```ts
import { All, Controller, Module } from "@nestjs/common";

@Controller("any")
class AnyController {
  @All()
  any() {
    return "handled";
  }
}

@Module({ controllers: [AnyController] })
class AppModule {}
```

```http
GET /any
DELETE /any
PATCH /any
```

**3.** Що поверне запит? Шляхи містять зайві слеші.

```ts
import { Controller, Get, Module } from "@nestjs/common";

@Controller("/shop/")
class ShopController {
  @Get("/items/")
  items() {
    return "items";
  }
}

@Module({ controllers: [ShopController] })
class AppModule {}
```

```http
GET /shop/items
GET /shop/items/
```

**4.** Що поверне запит?

```ts
import { Controller, Get, Module } from "@nestjs/common";

@Controller()
class AController {
  @Get(["a", "b/c"])
  ab() {
    return "same handler";
  }
}

@Module({ controllers: [AController] })
class AppModule {}
```

```http
GET /a
GET /b/c
GET /b
```

**5.** Що поверне запит?

```ts
import { Controller, Get, Module, Param } from "@nestjs/common";

@Controller("assets")
class AssetsController {
  @Get("*file")
  file(@Param("file") file: string[]) {
    return { file, joined: file.join("/") };
  }
}

@Module({ controllers: [AssetsController] })
class AppModule {}
```

```http
GET /assets/img/logo.png
```

**6.** Що поверне запит?

```ts
import { Controller, Get, Module, Param } from "@nestjs/common";

@Controller("reports")
class ReportsController {
  @Get(":year{/:month}")
  report(@Param("year") year: string, @Param("month") month?: string) {
    return { year, month: month ?? "all" };
  }
}

@Module({ controllers: [ReportsController] })
class AppModule {}
```

```http
GET /reports/2026
GET /reports/2026/05
```

**7.** Що поверне запит? Статичний маршрут оголошено першим.

```ts
import { Controller, Get, Module, Param } from "@nestjs/common";

@Controller("users")
class UsersController {
  @Get("me")
  me() {
    return "current";
  }

  @Get(":id")
  one(@Param("id") id: string) {
    return `user ${id}`;
  }
}

@Module({ controllers: [UsersController] })
class AppModule {}
```

```http
GET /users/me
GET /users/me2
```

**8.** Що поверне запит? Два контролери з однаковим префіксом.

```ts
import { Controller, Get, Module } from "@nestjs/common";

@Controller("api")
class FirstController {
  @Get("a")
  a() {
    return "first a";
  }
}

@Controller("api")
class SecondController {
  @Get("a")
  a() {
    return "second a";
  }

  @Get("b")
  b() {
    return "second b";
  }
}

@Module({ controllers: [FirstController, SecondController] })
class AppModule {}
```

```http
GET /api/a
GET /api/b
```

**9.** Чому декоратор для HTTP-методу `QUERY` називається `@QueryMethod()`, а не `@Query()`?

### Рівень 2. Дані запиту

**10.** Що поверне запит?

```ts
import { Controller, Get, Module, Param } from "@nestjs/common";

@Controller("a/:x")
class AController {
  @Get("b/:y")
  ab(@Param() all: object, @Param("y") y: string) {
    return { all, y };
  }
}

@Module({ controllers: [AController] })
class AppModule {}
```

```http
GET /a/1/b/2
```

**11.** Що поверне запит?

```ts
import { Controller, Get, Module, Param } from "@nestjs/common";

@Controller("calc")
class CalcController {
  @Get(":a/:b")
  add(@Param("a") a: number, @Param("b") b: number) {
    return { result: a + b };
  }
}

@Module({ controllers: [CalcController] })
class AppModule {}
```

```http
GET /calc/2/3
```

**12.** Виправте попередню задачу так, щоб `GET /calc/2/3` повертав `{"result":5}`, а `GET /calc/2/x` — `400`.

**13.** Що поверне запит?

```ts
import { Controller, Get, Module, Query } from "@nestjs/common";

@Controller("list")
class ListController {
  @Get()
  list(@Query("sort") sort: string) {
    return { sort, isArray: Array.isArray(sort) };
  }
}

@Module({ controllers: [ListController] })
class AppModule {}
```

```http
GET /list?sort=name
GET /list?sort=name&sort=age
GET /list
```

**14.** Що поверне запит?

```ts
import { Controller, Get, Module, Query } from "@nestjs/common";

@Controller("q")
class QController {
  @Get()
  q(@Query() query: Record<string, unknown>) {
    return query;
  }
}

@Module({ controllers: [QController] })
class AppModule {}
```

```http
GET /q?a=1&b=&c
GET /q?user[name]=Ann
GET /q?text=hello%20world&plus=a+b
```

**15.** Що поверне запит?

```ts
import { Body, Controller, Module, Post } from "@nestjs/common";

class LoginDto {
  email: string;
  password: string;
}

@Controller("auth")
class AuthController {
  @Post("login")
  login(@Body() dto: LoginDto) {
    return { keys: Object.keys(dto), isDto: dto instanceof LoginDto };
  }
}

@Module({ controllers: [AuthController] })
class AppModule {}
```

```http
POST /auth/login {"email":"a@b.c","password":"x","role":"admin"}
```

**16.** Що поверне запит?

```ts
import { Body, Controller, Module, Post } from "@nestjs/common";

@Controller("echo")
class EchoController {
  @Post()
  echo(@Body() body: unknown, @Body("name") name: unknown) {
    return { body: body ?? "none", name: name ?? "none" };
  }
}

@Module({ controllers: [EchoController] })
class AppModule {}
```

```http
POST /echo {"name":"Ann"}
POST /echo [1,2]
POST /echo
POST /echo text:plain text
```

**17.** Що поверне запит?

```ts
import { Controller, Get, Headers, Module } from "@nestjs/common";

@Controller("h")
class HController {
  @Get()
  h(@Headers("authorization") auth: string, @Headers("x-missing") missing: string) {
    return { auth, missing: missing ?? null };
  }
}

@Module({ controllers: [HController] })
class AppModule {}
```

```http
GET /h
Authorization: Bearer abc
```

**18.** Напишіть `GET /greet?name=Ann&lang=uk`, що повертає `{ "text": "Pryvit, Ann" }` для `lang=uk` і `{ "text": "Hello, Ann" }` для будь-якої іншої мови або без неї. Без `name` — `{ "text": "Hello, stranger" }`.

**19.** Що поверне запит? Обробник читає `req` напряму.

```ts
import { Controller, Module, Post, Req } from "@nestjs/common";
import type { Request } from "express";

@Controller("raw")
class RawController {
  @Post(":id")
  raw(@Req() req: Request) {
    return { id: req.params.id, body: req.body, ct: req.headers["content-type"] };
  }
}

@Module({ controllers: [RawController] })
class AppModule {}
```

```http
POST /raw/9 {"a":1}
```

### Рівень 3. Відповіді

**20.** Що поверне кожен запит?

```ts
import { Controller, Get, Module } from "@nestjs/common";

@Controller("v")
class VController {
  @Get("zero")
  zero() {
    return 0;
  }

  @Get("empty")
  empty() {
    return "";
  }

  @Get("arr")
  arr() {
    return [];
  }
}

@Module({ controllers: [VController] })
class AppModule {}
```

```http
GET /v/zero #h=content-type
GET /v/empty #h=content-length
GET /v/arr
```

**21.** Що поверне запит?

```ts
import { Controller, Get, Module } from "@nestjs/common";

class User {
  password = "secret";
  constructor(public name: string) {}
  get greeting() {
    return `Hi, ${this.name}`;
  }
  toJSON() {
    return { name: this.name };
  }
}

@Controller("user")
class UserController {
  @Get()
  user() {
    return new User("Ann");
  }
}

@Module({ controllers: [UserController] })
class AppModule {}
```

```http
GET /user
```

**22.** Що поверне запит?

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { interval, take, map } from "rxjs";

@Controller("obs")
class ObsController {
  @Get()
  obs() {
    return interval(5).pipe(take(3), map((i) => ({ tick: i })));
  }
}

@Module({ controllers: [ObsController] })
class AppModule {}
```

```http
GET /obs
```

**23.** Що поверне запит?

```ts
import { Controller, HttpCode, Module, Post } from "@nestjs/common";

@Controller("jobs")
class JobsController {
  @Post()
  @HttpCode(202)
  start() {
    return { queued: true };
  }

  @Post("silent")
  @HttpCode(204)
  silent() {
    return { queued: true };
  }
}

@Module({ controllers: [JobsController] })
class AppModule {}
```

```http
POST /jobs
POST /jobs/silent
```

**24.** Що поверне запит?

```ts
import { Controller, Get, Module, Query, Redirect } from "@nestjs/common";

@Controller("go")
class GoController {
  @Get()
  @Redirect("/home")
  go(@Query("to") to?: string) {
    if (to === "docs") return { url: "/docs", statusCode: 301 };
  }
}

@Module({ controllers: [GoController] })
class AppModule {}
```

```http
GET /go #h=location
GET /go?to=docs #h=location
```

**25.** Що поверне запит?

```ts
import { Controller, Get, Header, Module } from "@nestjs/common";

@Controller("csv")
class CsvController {
  @Get()
  @Header("Content-Type", "text/csv; charset=utf-8")
  @Header("Content-Disposition", 'attachment; filename="users.csv"')
  csv() {
    return "id,name\n1,Ann";
  }
}

@Module({ controllers: [CsvController] })
class AppModule {}
```

```http
GET /csv #h=content-type,content-disposition
```

**26.** Що поверне запит?

```ts
import { Controller, Get, Module, Res } from "@nestjs/common";
import type { Response } from "express";

@Controller("cookie")
class CookieController {
  @Get()
  set(@Res({ passthrough: true }) res: Response) {
    res.cookie("session", "abc", { httpOnly: true });
    return { ok: true };
  }
}

@Module({ controllers: [CookieController] })
class AppModule {}
```

```http
GET /cookie #h=set-cookie
```

**27.** Що поверне запит?

```ts
import { Controller, Get, HttpCode, Module, Res } from "@nestjs/common";
import type { Response } from "express";

@Controller("manual")
class ManualController {
  @Get()
  @HttpCode(418)
  manual(@Res() res: Response) {
    res.json({ who: "res" });
  }
}

@Module({ controllers: [ManualController] })
class AppModule {}
```

```http
GET /manual
```

**28.** Що поверне запит?

```ts
import { Controller, Get, Module } from "@nestjs/common";

@Controller("gen")
class GenController {
  @Get()
  async *numbers() {
    for (let i = 1; i <= 3; i++) yield `${i}\n`;
  }
}

@Module({ controllers: [GenController] })
class AppModule {}
```

```http
GET /gen #h=content-type
```

**29.** Що поверне запит? Генератор віддає об'єкти.

```ts
import { Controller, Module, Post } from "@nestjs/common";

@Controller("export")
class ExportController {
  @Post()
  async *rows() {
    yield { id: 1 };
    yield { id: 2 };
  }
}

@Module({ controllers: [ExportController] })
class AppModule {}
```

```http
POST /export #h=content-type
```

**30.** Що поверне запит?

```ts
import { Controller, Get, Header, Module } from "@nestjs/common";

@Controller("r")
class RController {
  @Get()
  @Header("x-from", "decorator")
  r() {
    return new Response(JSON.stringify({ ok: true }), { status: 207, headers: { "content-type": "application/json" } });
  }
}

@Module({ controllers: [RController] })
class AppModule {}
```

```http
GET /r #h=x-from,content-type
```

**31.** Що поверне запит? Обробник повертає синхронний генератор.

```ts
import { Controller, Get, Module } from "@nestjs/common";

@Controller("sync")
class SyncController {
  @Get()
  items() {
    return new Set([1, 2]);
  }

  @Get("arr")
  arr() {
    return Array.from(new Set([1, 2]));
  }
}

@Module({ controllers: [SyncController] })
class AppModule {}
```

```http
GET /sync
GET /sync/arr
```

### Рівень 4. Пастки і проєктування

**32.** Що поверне запит?

```ts
import { Controller, Get, Module, NotFoundException, Param } from "@nestjs/common";

@Controller("cats")
class CatsController {
  private cats = [{ id: 1, name: "Tom" }];

  @Get(":id")
  one(@Param("id") id: string) {
    const cat = this.cats.find((c) => c.id === Number(id));
    if (!cat) throw new NotFoundException();
    return cat;
  }
}

@Module({ controllers: [CatsController] })
class AppModule {}
```

```http
GET /cats/1
GET /cats/3
```

**33.** Що поверне запит? Порівняння `id` без перетворення.

```ts
import { Controller, Get, Module, Param } from "@nestjs/common";

@Controller("cats")
class CatsController {
  private cats = [{ id: 1, name: "Tom" }];

  @Get(":id")
  one(@Param("id") id: number) {
    return this.cats.find((c) => c.id === id) ?? { notFound: id };
  }
}

@Module({ controllers: [CatsController] })
class AppModule {}
```

```http
GET /cats/1
```

**34.** Що поверне запит? Обробник кидає виняток після `await`.

```ts
import { BadRequestException, Controller, Get, Module, Query } from "@nestjs/common";

@Controller("pay")
class PayController {
  @Get()
  async pay(@Query("amount") amount: string) {
    await Promise.resolve();
    if (Number(amount) <= 0) throw new BadRequestException("Amount must be positive");
    return { charged: Number(amount) };
  }
}

@Module({ controllers: [PayController] })
class AppModule {}
```

```http
GET /pay?amount=10
GET /pay?amount=-1
```

**35.** Що поверне запит? Помилку кинуто в `setTimeout` поза ланцюгом Promise.

```ts
import { Controller, Get, Module } from "@nestjs/common";

@Controller("late")
class LateController {
  @Get()
  late() {
    return new Promise((resolve, reject) => {
      setTimeout(() => reject(new Error("late failure")), 5);
    });
  }
}

@Module({ controllers: [LateController] })
class AppModule {}
```

```http
GET /late
```

**36.** Що поверне запит? Тіло більше за ліміт.

```ts
import { Body, Controller, Module, Post } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { NestExpressApplication } from "@nestjs/platform-express";

@Controller("upload")
class UploadController {
  @Post()
  upload(@Body() body: { data: string }) {
    return { length: body.data.length };
  }
}

@Module({ controllers: [UploadController] })
class AppModule {}

const app = await NestFactory.create<NestExpressApplication>(AppModule);
app.useBodyParser("json", { limit: "20b" });
await app.listen(3000);
```

```http
POST /upload {"data":"abc"}
POST /upload {"data":"abcdefghijklmnopqrstuvwxyz"}
```

**37.** Що поверне запит?

```ts
import { Controller, Get, Module } from "@nestjs/common";

@Controller("ping")
class PingController {
  @Get()
  ping() {
    return "pong";
  }
}

@Module({ controllers: [PingController] })
class AppModule {}
```

```http
HEAD /ping #h=content-length
OPTIONS /ping #h=allow
```

**38.** Що поверне запит? У контролері два обробники з піддоменом.

```ts
import { Controller, Get, HostParam, Module } from "@nestjs/common";

@Controller({ host: "admin.example.test", path: "panel" })
class AdminController {
  @Get()
  panel() {
    return "admin panel";
  }
}

@Controller({ host: ":region.api.example.test" })
class RegionController {
  @Get("region")
  region(@HostParam("region") region: string) {
    return { region };
  }
}

@Module({ controllers: [AdminController, RegionController] })
class AppModule {}
```

```http
GET /panel
Host: admin.example.test
GET /panel
Host: www.example.test
GET /region
Host: eu.api.example.test
```

**39.** Що поверне запит? Обробник використовує `@Next()`.

```ts
import { Controller, Get, Module, Next } from "@nestjs/common";
import type { NextFunction } from "express";

@Controller("chain")
class FirstController {
  @Get()
  first(@Next() next: NextFunction) {
    next();
  }
}

@Controller("chain")
class SecondController {
  @Get()
  second() {
    return "second handler";
  }
}

@Module({ controllers: [FirstController, SecondController] })
class AppModule {}
```

```http
GET /chain
```

**40.** У чому різниця між `@Res()` і `@Res({ passthrough: true })`?

**41.** Чому DTO в Nest оголошують класом, а не інтерфейсом, навіть якщо він не має методів?

**42.** Що поверне запит? У контролері поле змінюється між `await`.

```ts
import { Controller, Get, Module, Query } from "@nestjs/common";

@Controller("race")
class RaceController {
  private current = "";

  @Get()
  async handle(@Query("user") user: string) {
    this.current = user;
    await new Promise((resolve) => setTimeout(resolve, user === "a" ? 30 : 1));
    return { user, current: this.current };
  }
}

@Module({ controllers: [RaceController] })
class AppModule {}

const { NestFactory } = await import("@nestjs/core");
const app = await NestFactory.create(AppModule);
await app.init();
const server = app.getHttpServer().listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const url = `http://127.0.0.1:${server.address().port}/race`;
const [a, b] = await Promise.all([fetch(`${url}?user=a`).then((r) => r.json()), fetch(`${url}?user=b`).then((r) => r.json())]);
await app.close();
console.log(a, b);
```

**43.** Напишіть контролер `NotesController` з маршрутами `POST /notes` (тіло `{ "text": string }`, повертає створену нотатку `{ id, text }` зі статусом `201`) і `GET /notes/:id` (`ParseIntPipe`, `404` з повідомленням `Note N not found`, якщо немає). Зберігайте нотатки в сервісі `NotesService`.

**44.** Напишіть `GET /pages?page=2&size=3`, що повертає зріз масиву `items` (числа від 1 до 10) і метадані `{ data, page, size, total }`. За замовчуванням `page=1`, `size=5`. Використайте `DefaultValuePipe` і `ParseIntPipe`.

**45.** Напишіть `GET /download`, що віддає текст `report` із заголовками `Content-Type: text/plain` і `Content-Disposition: attachment; filename="report.txt"`, і `GET /legacy`, що постійно (`301`) перенаправляє на `/download`.

**46.** Що поверне запит? Обробник повертає `Buffer`.

```ts
import { Controller, Get, Module } from "@nestjs/common";

@Controller("bin")
class BinController {
  @Get()
  bin() {
    return Buffer.from("hi");
  }
}

@Module({ controllers: [BinController] })
class AppModule {}
```

```http
GET /bin #h=content-type
```

**47.** Що поверне запит? Метод `toJSON` відсутній, у класі є приватне поле `#secret`.

```ts
import { Controller, Get, Module } from "@nestjs/common";

class Account {
  #secret = "pin-1234";
  private internal = "visible!";
  constructor(public owner: string) {}
}

@Controller("account")
class AccountController {
  @Get()
  account() {
    return new Account("Ann");
  }
}

@Module({ controllers: [AccountController] })
class AppModule {}
```

```http
GET /account
```

**48.** Ви повертаєте з обробника `{ total: 10n }` (BigInt). Що станеться і як виправити?

```ts
import { Controller, Get, Module } from "@nestjs/common";

@Controller("big")
class BigController {
  @Get()
  big() {
    return { total: 10n };
  }
}

@Module({ controllers: [BigController] })
class AppModule {}
```

```http
GET /big
```

**49.** Що поверне запит? Express-обробник для того самого шляху додано вручну до `listen()`.

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { NestExpressApplication } from "@nestjs/platform-express";

@Controller("x")
class XController {
  @Get()
  x() {
    return "nest";
  }
}

@Module({ controllers: [XController] })
class AppModule {}

const app = await NestFactory.create<NestExpressApplication>(AppModule);
app.getHttpAdapter().getInstance().get("/x", (req: unknown, res: { send(v: string): void }) => res.send("express"));
await app.listen(3000);
```

```http
GET /x
```

**50.** Що поверне запит?

```ts
import { Controller, Get, Module, Query } from "@nestjs/common";

@Controller("flags")
class FlagsController {
  @Get()
  flags(@Query("active") active: boolean) {
    return { active, truthy: !!active, strict: active === true };
  }
}

@Module({ controllers: [FlagsController] })
class AppModule {}
```

```http
GET /flags?active=false
```

### Відповіді

1. Результат:

   ```text
   GET /books
   → 200 ["Dune"]
   POST /books
   → 201 {"added":true}
   PUT /books
   → 404 {"message":"Cannot PUT /books","error":"Not Found","statusCode":404}
   ```
   Для `PUT` обробника немає, тож `404`; статус `POST` за замовчуванням — `201`.

2. Результат:

   ```text
   GET /any
   → 200 handled
   DELETE /any
   → 200 handled
   PATCH /any
   → 200 handled
   ```

3. Результат:

   ```text
   GET /shop/items
   → 200 items
   GET /shop/items/
   → 200 items
   ```
   Nest нормалізує слеші в префіксі й шляху методу; кінцевий слеш у запиті Express за замовчуванням теж ігнорує.

4. Результат:

   ```text
   GET /a
   → 200 same handler
   GET /b/c
   → 200 same handler
   GET /b
   → 404 {"message":"Cannot GET /b","error":"Not Found","statusCode":404}
   ```

5. Результат:

   ```text
   GET /assets/img/logo.png
   → 200 {"file":["img","logo.png"],"joined":"img/logo.png"}
   ```

6. Результат:

   ```text
   GET /reports/2026
   → 200 {"year":"2026","month":"all"}
   GET /reports/2026/05
   → 200 {"year":"2026","month":"05"}
   ```

7. Результат:

   ```text
   GET /users/me
   → 200 current
   GET /users/me2
   → 200 user me2
   ```

8. Результат:

   ```text
   GET /api/a
   → 200 first a
   GET /api/b
   → 200 second b
   ```
   Однаковий префікс дозволено; при повному збігу маршруту виграє той, що зареєстрований першим.

9. Ім'я `@Query()` давно зайняте декоратором параметра, що дістає query-рядок (`@Query("page")`). Щоб не зламати сумісність, декоратор методу назвали `@QueryMethod()`.

10. Результат:

   ```text
   GET /a/1/b/2
   → 200 {"all":{"x":"1","y":"2"},"y":"2"}
   ```

11. Результат:

   ```text
   GET /calc/2/3
   → 200 {"result":"23"}
   ```
   Анотація `number` не перетворює рядки; `+` склеює їх.

12. Один з розв'язків:

   ```ts
   import { Controller, Get, Module, Param, ParseIntPipe } from "@nestjs/common";
   
   @Controller("calc")
   class CalcController {
     @Get(":a/:b")
     add(@Param("a", ParseIntPipe) a: number, @Param("b", ParseIntPipe) b: number) {
       return { result: a + b };
     }
   }
   
   @Module({ controllers: [CalcController] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /calc/2/3
   → 200 {"result":5}
   GET /calc/2/x
   → 400 {"message":"Validation failed (numeric string is expected)","error":"Bad Request","statusCode":400}
   ```

13. Результат:

   ```text
   GET /list?sort=name
   → 200 {"sort":"name","isArray":false}
   GET /list?sort=name&sort=age
   → 200 {"sort":["name","age"],"isArray":true}
   GET /list
   → 200 {"isArray":false}
   ```

14. Результат:

   ```text
   GET /q?a=1&b=&c
   → 200 {"a":"1","b":"","c":""}
   GET /q?user[name]=Ann
   → 200 {"user[name]":"Ann"}
   GET /q?text=hello%20world&plus=a+b
   → 200 {"text":"hello world","plus":"a b"}
   ```
   Порожнє значення і ключ без `=` дають `""`; дужки не розбираються простим парсером; `%20` і `+` декодуються в пробіл.

15. Результат:

   ```text
   POST /auth/login {"email":"a@b.c","password":"x","role":"admin"}
   → 201 {"keys":["email","password","role"],"isDto":false}
   ```
   Без валідації тіло потрапляє як є: зайве поле `role` не відсіюється, і це звичайний об'єкт, а не `LoginDto`.

16. Результат:

   ```text
   POST /echo {"name":"Ann"}
   → 201 {"body":{"name":"Ann"},"name":"Ann"}
   POST /echo [1,2]
   → 201 {"body":[1,2],"name":"none"}
   POST /echo
   → 201 {"body":"none","name":"none"}
   POST /echo plain text
   → 201 {"body":"none","name":"none"}
   ```

17. Результат:

   ```text
   GET /h
   Authorization: Bearer abc
   → 200 {"auth":"Bearer abc","missing":null}
   ```

18. Один з розв'язків:

   ```ts
   import { Controller, Get, Module, Query } from "@nestjs/common";
   
   @Controller("greet")
   class GreetController {
     @Get()
     greet(@Query("name") name = "stranger", @Query("lang") lang?: string) {
       const word = lang === "uk" ? "Pryvit" : "Hello";
       return { text: `${word}, ${name}` };
     }
   }
   
   @Module({ controllers: [GreetController] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /greet?name=Ann&lang=uk
   → 200 {"text":"Pryvit, Ann"}
   GET /greet?name=Ann
   → 200 {"text":"Hello, Ann"}
   GET /greet
   → 200 {"text":"Hello, stranger"}
   ```
   Значення параметра за замовчуванням (`name = "stranger"`) спрацьовує, бо відсутній query-параметр — `undefined`.

19. Результат:

   ```text
   POST /raw/9 {"a":1}
   → 201 {"id":"9","body":{"a":1},"ct":"application/json"}
   ```

20. Результат:

   ```text
   GET /v/zero
   → 200 0
     content-type: text/html; charset=utf-8
   GET /v/empty
   → 200
     content-length: 0
   GET /v/arr
   → 200 []
   ```

21. Результат:

   ```text
   GET /user
   → 200 {"name":"Ann"}
   ```
   Nest серіалізує через `JSON.stringify`, тож `toJSON()` вирішує, що потрапить у відповідь. Геттери й прототипні методи в JSON не потрапляють. Систематичне приховування полів робить серіалізація ([09.2-serialization.md](09.2-serialization.md)).

22. Результат:

   ```text
   GET /obs
   → 200 {"tick":2}
   ```
   З Observable Nest бере останнє значення після завершення потоку.

23. Результат:

   ```text
   POST /jobs
   → 202 {"queued":true}
   POST /jobs/silent
   → 204
   ```

24. Результат:

   ```text
   GET /go
   → 302 Found. Redirecting to /home
     location: /home
   GET /go?to=docs
   → 301 Moved Permanently. Redirecting to /docs
     location: /docs
   ```
   Типовий статус `@Redirect()` — `302`; об'єкт `{ url, statusCode }` з обробника перевизначає обидва значення.

25. Результат:

   ```text
   GET /csv
   → 200 id,name
   1,Ann
     content-type: text/csv; charset=utf-8
     content-disposition: attachment; filename="users.csv"
   ```

26. Результат:

   ```text
   GET /cookie
   → 200 {"ok":true}
     set-cookie: session=abc; Path=/; HttpOnly
   ```

27. Результат:

   ```text
   GET /manual
   → 418 {"who":"res"}
   ```
   У ручному режимі `@HttpCode` не застосовується, бо відповідь відправляє код, а не Nest.

28. Результат:

   ```text
   GET /gen
   → 200 1
   2
   3
     content-type: text/plain; charset=utf-8
   ```

29. Результат:

   ```text
   POST /export
   → 201 {"id":1}
   {"id":2}
     content-type: application/x-ndjson
   ```
   Об'єкти йдуть по одному JSON-рядку на фрагмент (NDJSON), а статус `POST` лишається `201`.

30. Результат:

   ```text
   GET /r
   → 207 {"ok":true}
     x-from: decorator
     content-type: application/json; charset=utf-8
   ```
   `Response` задає статус і свої заголовки, а заголовки, яких він не встановлює (`x-from`), лишаються.

31. Результат:

   ```text
   GET /sync
   → 200 {}
   GET /sync/arr
   → 200 [1,2]
   ```
   Синхронні колекції серіалізуються як JSON, а `JSON.stringify(new Set())` дає `{}`. Перетворюйте `Set` і `Map` у масиви й об'єкти явно.

32. Результат:

   ```text
   GET /cats/1
   → 200 {"id":1,"name":"Tom"}
   GET /cats/3
   → 404 {"message":"Not Found","statusCode":404}
   ```

33. Результат:

   ```text
   GET /cats/1
   → 200 {"notFound":"1"}
   ```
   `"1" === 1` — `false`. Типи TypeScript не перевіряються під час виконання.

34. Результат:

   ```text
   GET /pay?amount=10
   → 200 {"charged":10}
   GET /pay?amount=-1
   → 400 {"message":"Amount must be positive","error":"Bad Request","statusCode":400}
   ```

35. Результат:

   ```text
   GET /late
   → 500 {"statusCode":500,"message":"Internal server error"}
   ```
   Відхилений Promise, повернутий з обробника, Nest перехоплює так само, як синхронний виняток. Небезпечні лише помилки, які кинуто в колбеці й не передано в `reject` — вони валять процес.

36. Результат:

   ```text
   POST /upload {"data":"abc"}
   → 201 {"length":3}
   POST /upload {"data":"abcdefghijklmnopqrstuvwxyz"}
   → 413 {"statusCode":413,"message":"request entity too large"}
   ```

37. Результат:

   ```text
   HEAD /ping
   → 200
     content-length: 4
   OPTIONS /ping
   → 404 {"message":"Cannot OPTIONS /ping","error":"Not Found","statusCode":404}
   ```
   На `HEAD` відповідає `GET`-обробник, але без тіла (заголовки, як у `GET`). Обробника `OPTIONS` немає — `404`; на попередні (preflight) запити `OPTIONS` відповідає CORS, коли його ввімкнено (`enableCors()`).

38. Результат:

   ```text
   GET /panel
   Host: admin.example.test
   → 200 admin panel
   GET /panel
   Host: www.example.test
   → 404 {"message":"Cannot GET /panel","error":"Not Found","statusCode":404}
   GET /region
   Host: eu.api.example.test
   → 200 {"region":"eu"}
   ```

39. Результат:

   ```text
   GET /chain
   → 200 second handler
   ```
   `@Next()`, як і `@Res()`, вмикає ручний режим; виклик `next()` передає запит наступному маршруту Express з тим самим шляхом. Так роблять дуже рідко.

40. З `@Res()` Nest не відправляє відповідь: код сам викликає `res.json()`/`res.send()`, повернене значення ігнорується, `@HttpCode` і interceptors, що змінюють результат, не діють. З `passthrough: true` код може змінити статус, заголовки чи cookie через `res`, але тіло, як і в стандартному режимі, Nest бере з поверненого значення.

41. Інтерфейс зникає після компіляції, а клас лишається значенням під час виконання. `emitDecoratorMetadata` записує клас у `design:paramtypes` обробника, і `ValidationPipe` (через `class-transformer`/`class-validator`) створює з тіла екземпляр і перевіряє декоратори його полів. Також класи-DTO використовують `@nestjs/swagger` для генерації схем OpenAPI.

42. `▶ { user: 'a', current: 'b' } { user: 'b', current: 'b' }`. Контролер — одинак, поле спільне для паралельних запитів. Поки запит `a` чекав, запит `b` перезаписав `current`. Дані запиту тримають у локальних змінних, а не в полях.

43. Один з розв'язків:

   ```ts
   import { Body, Controller, Get, Injectable, Module, NotFoundException, Param, ParseIntPipe, Post } from "@nestjs/common";
   
   class CreateNoteDto {
     text: string;
   }
   
   @Injectable()
   class NotesService {
     private notes = new Map<number, { id: number; text: string }>();
     private nextId = 1;
   
     create(text: string) {
       const note = { id: this.nextId++, text };
       this.notes.set(note.id, note);
       return note;
     }
   
     findOne(id: number) {
       const note = this.notes.get(id);
       if (!note) throw new NotFoundException(`Note ${id} not found`);
       return note;
     }
   }
   
   @Controller("notes")
   class NotesController {
     constructor(private readonly notes: NotesService) {}
   
     @Post()
     create(@Body() dto: CreateNoteDto) {
       return this.notes.create(dto.text);
     }
   
     @Get(":id")
     findOne(@Param("id", ParseIntPipe) id: number) {
       return this.notes.findOne(id);
     }
   }
   
   @Module({ controllers: [NotesController], providers: [NotesService] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   POST /notes {"text":"buy milk"}
   → 201 {"id":1,"text":"buy milk"}
   GET /notes/1
   → 200 {"id":1,"text":"buy milk"}
   GET /notes/2
   → 404 {"message":"Note 2 not found","error":"Not Found","statusCode":404}
   ```

44. Один з розв'язків:

   ```ts
   import { Controller, DefaultValuePipe, Get, Module, ParseIntPipe, Query } from "@nestjs/common";
   
   const items = Array.from({ length: 10 }, (_, i) => i + 1);
   
   @Controller("pages")
   class PagesController {
     @Get()
     list(@Query("page", new DefaultValuePipe(1), ParseIntPipe) page: number, @Query("size", new DefaultValuePipe(5), ParseIntPipe) size: number) {
       const start = (page - 1) * size;
       return { data: items.slice(start, start + size), page, size, total: items.length };
     }
   }
   
   @Module({ controllers: [PagesController] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /pages
   → 200 {"data":[1,2,3,4,5],"page":1,"size":5,"total":10}
   GET /pages?page=2&size=3
   → 200 {"data":[4,5,6],"page":2,"size":3,"total":10}
   GET /pages?page=x
   → 400 {"message":"Validation failed (numeric string is expected)","error":"Bad Request","statusCode":400}
   ```
   `DefaultValuePipe` підставляє значення, коли параметр `undefined`, а `ParseIntPipe` після нього перетворює і перевіряє.

45. Один з розв'язків:

   ```ts
   import { Controller, Get, Header, Module, Redirect } from "@nestjs/common";
   
   @Controller()
   class FilesController {
     @Get("download")
     @Header("Content-Type", "text/plain")
     @Header("Content-Disposition", 'attachment; filename="report.txt"')
     download() {
       return "report";
     }
   
     @Get("legacy")
     @Redirect("/download", 301)
     legacy() {}
   }
   
   @Module({ controllers: [FilesController] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /download
   → 200 report
     content-type: text/plain; charset=utf-8
     content-disposition: attachment; filename="report.txt"
   GET /legacy
   → 301 Moved Permanently. Redirecting to /download
     location: /download
   ```

46. Результат:

   ```text
   GET /bin
   → 200 {"type":"Buffer","data":[104,105]}
     content-type: application/json; charset=utf-8
   ```
   `Buffer` — об'єкт з методом `toJSON()`, тож Express-адаптер серіалізує його як JSON. Двійкові дані віддають через `StreamableFile` або потік ([09.3-http-features.md](09.3-http-features.md)).

47. Результат:

   ```text
   GET /account
   → 200 {"owner":"Ann","internal":"visible!"}
   ```
   Модифікатор `private` TypeScript існує лише під час компіляції — поле серіалізується. Справжні приватні поля `#` у JSON не потрапляють.

48. Результат:

   ```text
   GET /big
   → 500 {"statusCode":500,"message":"Internal server error"}
   ```
   `JSON.stringify` не вміє серіалізувати BigInt і кидає `TypeError`, який стає `500`. Перетворюйте BigInt на рядок (`total.toString()`) або задайте `BigInt.prototype.toJSON`.

49. Результат:

   ```text
   GET /x
   → 200 express
   ```
   Обробник, доданий напряму в Express до `init()`, зареєстровано раніше за маршрути Nest, тож він виграє.

50. Результат:

   ```text
   GET /flags?active=false
   → 200 {"active":"false","truthy":true,"strict":false}
   ```
   `"false"` — непорожній рядок, тому `!!active === true`. Для булевих значень потрібен `ParseBoolPipe` або перетворення у валідації.
