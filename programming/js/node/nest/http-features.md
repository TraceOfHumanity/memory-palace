# NestJS: HTTP-можливості

Контролери, pipes і guard'и описують, **що** робить маршрут. Ця нотатка — про те, **як** застосунок розмовляє HTTP поза простим «JSON у відповідь на JSON»: префікс і версії API, кукі, сире тіло й підписи вебхуків, завантаження і віддача файлів, потокові відповіді й Server-Sent Events, CORS і стиснення. Усе — у Nest 12, де кукі, потоки й частина обмежень вбудовані у фреймворк і працюють однаково на Express, Fastify і Node-адаптері.

Пов'язані нотатки: [NestJS — зміст](NestJS%20—%20зміст.md), [controllers.md](controllers.md), [middleware.md](middleware.md), [pipes-and-validation.md](pipes-and-validation.md), [interceptors.md](interceptors.md), [serialization.md](serialization.md), [authentication.md](authentication.md), [request-lifecycle.md](request-lifecycle.md), [openapi.md](openapi.md).

Під прикладами стоїть блок результатів: `▶` — вивід `console.log`, `GET /path` і `→ 200 …` — запит і відповідь (рядки під запитом — його заголовки, рядки з відступом під відповіддю — заголовки відповіді), `✗ рядок N, TSxxxx` — помилка компіляції TypeScript.

---

## 1. Глобальний префікс і версії API

`app.setGlobalPrefix("api")` додає префікс до всіх маршрутів; `exclude` залишає окремі маршрути поза ним (перевірка здоров'я, вебхуки зі зафіксованою адресою). Версіонування вмикають `app.enableVersioning()` з одним із чотирьох типів:

| Тип | Де версія | Приклад |
|---|---|---|
| `VersioningType.URI` (за замовчуванням) | у шляху, після префікса | `/api/v2/cats` |
| `VersioningType.HEADER` | у власному заголовку | `X-API-Version: 2` |
| `VersioningType.MEDIA_TYPE` | параметр у `Accept` | `Accept: application/json;v=2` |
| `VersioningType.CUSTOM` | будь-де, функція `extractor` | кука, піддомен |

Версію задають контролеру (`@Controller({ path, version })`) або методу (`@Version("2")`, перекриває контролер); масив — кілька версій; `VERSION_NEUTRAL` — маршрут для будь-якої версії і без неї.

```ts
import { Controller, Get, Module, RequestMethod, Version, VERSION_NEUTRAL, VersioningType } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Controller({ path: "cats", version: "1" })
class CatsV1Controller {
  @Get()
  list() {
    return ["Tom"];
  }
}

@Controller("cats")
class CatsController {
  @Get()
  @Version("2")
  list() {
    return [{ name: "Tom", age: 3 }];
  }

  @Get(":id")
  one() {
    return "unversioned";
  }
}

@Controller({ path: "health", version: VERSION_NEUTRAL })
class HealthController {
  @Get()
  check() {
    return "ok";
  }
}

@Module({ controllers: [CatsV1Controller, CatsController, HealthController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.setGlobalPrefix("api", { exclude: [{ path: "health", method: RequestMethod.GET }] });
app.enableVersioning({ type: VersioningType.URI });
await app.listen(3000);
```

```text
GET /api/v1/cats
→ 200 ["Tom"]
GET /api/v2/cats
→ 200 [{"name":"Tom","age":3}]
GET /api/v3/cats
→ 404 {"message":"Cannot GET /api/v3/cats","error":"Not Found","statusCode":404}
GET /api/cats
→ 404 {"message":"Cannot GET /api/cats","error":"Not Found","statusCode":404}
GET /api/cats/5
→ 200 unversioned
GET /api/v1/cats/5
→ 404 {"message":"Cannot GET /api/v1/cats/5","error":"Not Found","statusCode":404}
GET /health
→ 200 ok
GET /api/health
→ 404 {"message":"Cannot GET /api/health","error":"Not Found","statusCode":404}
```

Правила, що з цього випливають:

- версія в URI стоїть **після** префікса; неіснуюча версія — 404, а не «найближча»;
- маршрут без версії (і без `defaultVersion`) поводиться як нейтральний: з URI-версіонуванням він доступний лише **без** версії в шляху (`/api/cats/5`), а `/api/v1/cats/5` — 404;
- виключений з префікса маршрут живе лише за коротким шляхом.

Версіонування через заголовок і `Accept` тримає всі версії на одному шляху:

```ts
import { Controller, Get, Module, VersioningType } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Controller({ path: "cats", version: "1" })
class CatsV1Controller {
  @Get()
  list() {
    return "v1";
  }
}

@Controller({ path: "cats", version: "2" })
class CatsV2Controller {
  @Get()
  list() {
    return "v2";
  }
}

@Module({ controllers: [CatsV1Controller, CatsV2Controller] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.enableVersioning({ type: VersioningType.MEDIA_TYPE, key: "v=", defaultVersion: "1" });
await app.listen(3000);
```

```text
GET /cats
Accept: application/json;v=2
→ 200 v2
GET /cats
Accept: application/json
→ 404 {"message":"Cannot GET /cats","error":"Not Found","statusCode":404}
```

Пастка: `defaultVersion` — версія для **маршрутів**, що не оголосили власної, а не для **запитів** без версії. Запит без версії до версіонованих маршрутів — 404. Якщо старі клієнти не надсилають версію, їх обслуговує `CUSTOM`-версіонування з `extractor`, що повертає `"1"`, коли заголовка немає.

Ще одна пастка: з Express і Node-адаптером при версіонуванні не через URI маршрути з однаковим шляхом перевіряються в порядку реєстрації. Нейтральний маршрут, зареєстрований раніше за версіоновані, перехоплює їхні запити. Тому нейтральні контролери ставлять у `controllers` останніми.

Версіонування — це не лише механізм маршрутизації, а й обіцянка: стара версія живе, доки нею користуються; нову вводять лише для ламаючих змін (прибрати чи перейменувати поле, змінити тип), а додавання полів не потребує нової версії ([serialization.md](serialization.md)).

## 2. Кукі

З Nest 12.1 кукі вбудовані й однакові на всіх адаптерах — `cookie-parser` не потрібен:

| | |
|---|---|
| `@Cookies()` / `@Cookies("name")` | читання (значення декодуються; немає — `undefined`); приймає pipes |
| `@SignedCookies("name")` | лише кукі з правильним підписом, інакше `undefined` |
| `httpAdapter.setCookie(res, name, value, options)` | `Set-Cookie`; `res` — через `@Res({ passthrough: true })` |
| `httpAdapter.clearCookie(res, name, options)` | `Max-Age=0`; `path` і `domain` мають збігатися з тими, що при встановленні |
| `NestFactory.create(AppModule, { cookies: { secret } })` | секрет підпису; масив — ротація (підписує перший, перевіряє всі) |

```ts
import { Body, Controller, Cookies, Delete, Get, Module, ParseIntPipe, Put, Res, SignedCookies } from "@nestjs/common";
import { HttpAdapterHost, NestFactory } from "@nestjs/core";

@Controller("prefs")
class PrefsController {
  constructor(private readonly adapterHost: HttpAdapterHost) {}

  @Get()
  all(@Cookies() cookies: Record<string, string>) {
    return cookies;
  }

  @Get("cart")
  cart(@Cookies("cartSize", ParseIntPipe) cartSize: number) {
    return { cartSize };
  }

  @Put("theme")
  setTheme(@Body("theme") theme: string, @Res({ passthrough: true }) res: unknown) {
    this.adapterHost.httpAdapter.setCookie!(res, "theme", theme, { sameSite: "lax", maxAge: 60 * 60 * 24 * 365 });
    this.adapterHost.httpAdapter.setCookie!(res, "uid", "42", { signed: true, httpOnly: true, secure: true, sameSite: "lax" });
    return "saved";
  }

  @Delete("theme")
  resetTheme(@Res({ passthrough: true }) res: unknown) {
    this.adapterHost.httpAdapter.clearCookie!(res, "theme");
  }

  @Get("me")
  me(@SignedCookies("uid") uid?: string) {
    return { uid: uid ?? null };
  }
}

@Module({ controllers: [PrefsController] })
class AppModule {}

const app = await NestFactory.create(AppModule, { cookies: { secret: ["cookie-secret-2026-0123456789"] } });
await app.listen(3000);
```

```text
GET /prefs
Cookie: theme=dark; lang=uk%20UA
→ 200 {"theme":"dark","lang":"uk UA"}
GET /prefs/cart
Cookie: cartSize=abc
→ 400 {"message":"Validation failed (numeric string is expected)","error":"Bad Request","statusCode":400}
PUT /prefs/theme {"theme":"dark"}
→ 200 saved
  set-cookie: theme=dark; Path=/; Max-Age=31536000; SameSite=Lax, uid=s%3A42.9%2B8mtwZYybdZ8Fh3aJA1WzDsIoNw4%2FCgRWcm2wXPad0; Path=/; HttpOnly; Secure; SameSite=Lax
DELETE /prefs/theme
→ 200
  set-cookie: theme=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT
GET /prefs/me
Cookie: uid=42
→ 200 {"uid":null}
```

Що важливо:

- `maxAge` — у **секундах** (як у RFC 6265), тоді як `res.cookie()` в Express бере мілісекунди: значення, перенесене без змін, житиме в 1000 разів довше;
- жоден атрибут, крім `path`, не має значення за замовчуванням — `httpOnly`, `secure`, `sameSite` для кук із сесією чи ідентифікатором ставлять явно;
- підпис захищає **цілісність**, але не таємність: значення видно клієнту; підпис не враховує назву куки;
- некоректна назва (`"a b"`) чи `sameSite: "none"` без `secure` — `TypeError`, тобто 500: Nest відмовляється записати куку, яку браузер мовчки відкинув би;
- секрет `undefined` (не задано змінну середовища) — застосунок стартує, а падає перший запит із підписаною кукою; перевіряйте конфігурацію на старті ([configuration.md](configuration.md)).

Сесії, CSRF і вхід через кукі — у [authentication.md](authentication.md).

## 3. Тіло запиту: розмір, формат, сире тіло

Nest реєструє парсери `json` і `urlencoded` (Express: ліміт 100 KB). Змінити ліміт чи додати парсер — `app.useBodyParser(type, options)` (тип застосунку — `NestExpressApplication`). Тіло, більше за ліміт, відхиляється ще до Nest з 413; для типу без парсера (наприклад, `text/plain`) `@Body()` — `undefined`.

Опція `rawBody: true` у `NestFactory.create` зберігає байти тіла в `req.rawBody` (тип `RawBodyRequest<Request>`) поряд із розібраним `@Body()`. Головне застосування — перевірка підпису вебхука: відправник підписує саме ці байти, а `JSON.stringify(body)` після розбору може дати інший рядок (пробіли, порядок ключів, екранування).

```ts
import { Body, Controller, Headers, HttpCode, Module, Post, Req, UnauthorizedException, type RawBodyRequest } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import type { Request } from "express";
import { createHmac, timingSafeEqual } from "node:crypto";

const secret = "whsec_test";
const sign = (payload: Buffer | string) => createHmac("sha256", secret).update(payload).digest("hex");

@Controller("webhooks")
class WebhooksController {
  @Post("payments")
  @HttpCode(200)
  receive(@Req() req: RawBodyRequest<Request>, @Headers("x-signature") signature: string | undefined, @Body() body: { id: number; type: string }) {
    const expected = Buffer.from(sign(req.rawBody!));
    const received = Buffer.from(signature ?? "");
    if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
      throw new UnauthorizedException("Invalid signature");
    }
    return { accepted: body.id, reSerializedMatches: sign(JSON.stringify(body)) === signature };
  }

  @Post("echo")
  echo(@Body() body: unknown) {
    return body;
  }
}

@Module({ controllers: [WebhooksController] })
class AppModule {}

const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });
app.useBodyParser("json", { limit: "1kb" });
await app.listen(3000);
console.log(sign('{"id": 1,"type":"paid"}'));
```

```text
▶ 31cdbfd059007e8787fd36fc730ebc0462ca2df0093c0c5209447bb90c050cc2
POST /webhooks/payments {"id": 1,"type":"paid"}
X-Signature: 31cdbfd059007e8787fd36fc730ebc0462ca2df0093c0c5209447bb90c050cc2
→ 200 {"accepted":1,"reSerializedMatches":false}
POST /webhooks/payments {"id": 1,"type":"paid"}
X-Signature: 00
→ 401 {"message":"Invalid signature","error":"Unauthorized","statusCode":401}
POST /webhooks/echo {"note":"xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"}
→ 413 {"statusCode":413,"message":"request entity too large"}
```

Справжній підпис на сирому тілі збігся, а той самий підпис на повторно серіалізованому тілі — ні (зник пробіл після двокрапки). Порівняння — `timingSafeEqual`, а не `===`: час порівняння не має залежати від того, скільки перших символів збіглося.

Надійний прийом вебхуків потребує більше, ніж підпис:

| Вимога | Навіщо | Як |
|---|---|---|
| підпис на сирому тілі | тіло не підмінене | `rawBody: true`, HMAC, `timingSafeEqual` |
| вікно часу | перехоплений запит не можна повторити через день | підписаний `timestamp`, відхиляти старші за ~5 хв |
| ідемпотентність | провайдер повторює доставку | записати `id` вебхука в тій самій транзакції, що й зміну; повтор — нічого не робить |
| швидка відповідь | провайдер чекає секунди | записати подію і відповісти 200, важку роботу — в чергу ([events-scheduling-and-queues.md](events-scheduling-and-queues.md)) |
| ротація секретів | секрет витік | перевіряти проти кількох секретів |

Nest 12 має офіційний пакет `@nestjs/webhooks`, що робить це за вас в обидва боки: `@VerifyWebhook("payments")` на маршруті перевіряє підпис (схеми Standard Webhooks і Stripe-подібні), `@IncomingWebhook()` дає перевірений `payload` і `processInTransaction()` для ідемпотентності, а відправлення партнерам іде через outbox після коміту транзакції, з повторами, журналом доставок і захистом від SSRF на адресах партнерів.

## 4. Завантаження файлів

Файли приходять у форматі `multipart/form-data`. На Express і Node-адаптері його розбирає Multer через interceptor'и з `@nestjs/platform-express` (на Fastify — ті самі interceptor'и з `@nestjs/platform-fastify` поверх `@fastify/multipart`):

| Interceptor | Параметр | Що |
|---|---|---|
| `FileInterceptor("file")` | `@UploadedFile() file` | один файл з поля |
| `FilesInterceptor("files", 5)` | `@UploadedFiles() files` | масив з одного поля, не більше N |
| `FileFieldsInterceptor([{ name, maxCount }])` | `@UploadedFiles() { avatar, docs }` | кілька полів |
| `AnyFilesInterceptor()` | `@UploadedFiles()` | будь-які поля |
| `NoFilesInterceptor()` | — | лише текстові поля форми |

Текстові поля форми доступні через `@Body()`. Перевірку робить pipe `ParseFilePipe` з валідаторами: `MaxFileSizeValidator({ maxSize })` (розмір **менший** за значення, у байтах) і `FileTypeValidator({ fileType })`, що визначає тип **за вмістом** (сигнатурою файлу), а не за заголовком клієнта. Файл обов'язковий, якщо не задано `fileIsRequired: false`.

```ts
import { Body, Controller, FileTypeValidator, MaxFileSizeValidator, Module, ParseFilePipe, Post, UploadedFile, UploadedFiles, UseInterceptors } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { FileInterceptor, FilesInterceptor } from "@nestjs/platform-express";

@Controller("uploads")
class UploadsController {
  @Post("note")
  @UseInterceptors(FileInterceptor("file"))
  note(@UploadedFile() file: Express.Multer.File | undefined, @Body() body: { title: string }) {
    return { title: body.title, name: file?.originalname ?? null, size: file?.size ?? null, text: file?.buffer.toString() ?? null };
  }

  @Post("avatar")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: 1024 * 1024 } }))
  avatar(@UploadedFile(new ParseFilePipe({ validators: [new MaxFileSizeValidator({ maxSize: 64 }), new FileTypeValidator({ fileType: "image/png" })] })) file: Express.Multer.File) {
    return { size: file.size, mime: file.mimetype };
  }

  @Post("tiny")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: 4 } }))
  tiny(@UploadedFile() file: Express.Multer.File) {
    return file.size;
  }

  @Post("gallery")
  @UseInterceptors(FilesInterceptor("photos", 2))
  gallery(@UploadedFiles() files: Express.Multer.File[]) {
    return files.map((f) => f.originalname);
  }
}

@Module({ controllers: [UploadsController] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = await app.getUrl();
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52]);
const post = async (label: string, path: string, fill: (form: FormData) => void) => {
  const form = new FormData();
  fill(form);
  const res = await fetch(url + path, { method: "POST", body: form });
  console.log(label, res.status, await res.text());
};
await post("note", "/uploads/note", (f) => {
  f.append("title", "Shopping");
  f.append("file", new Blob(["milk, eggs"], { type: "text/plain" }), "list.txt");
});
await post("note without file", "/uploads/note", (f) => f.append("title", "Empty"));
await post("wrong field", "/uploads/note", (f) => f.append("attachment", new Blob(["x"]), "x.txt"));
await post("real png", "/uploads/avatar", (f) => f.append("file", new Blob([png], { type: "image/png" }), "me.png"));
await post("text named png", "/uploads/avatar", (f) => f.append("file", new Blob(["not an image"], { type: "image/png" }), "fake.png"));
await post("no file", "/uploads/avatar", (f) => f.append("title", "x"));
await post("over limit", "/uploads/tiny", (f) => f.append("file", new Blob(["hello"]), "h.txt"));
await post("three photos", "/uploads/gallery", (f) => ["a", "b", "c"].forEach((n) => f.append("photos", new Blob([n]), `${n}.jpg`)));
await app.close();
```

```text
▶ note 201 {"title":"Shopping","name":"list.txt","size":10,"text":"milk, eggs"}
▶ note without file 201 {"title":"Empty","name":null,"size":null,"text":null}
▶ wrong field 400 {"message":"Unexpected file field - attachment","error":"Bad Request","statusCode":400}
▶ real png 201 {"size":16,"mime":"image/png"}
▶ text named png 400 {"message":"Validation failed (file type could not be detected from its content; expected type is image/png)","error":"Bad Request","statusCode":400}
▶ no file 400 {"message":"File is required","error":"Bad Request","statusCode":400}
▶ over limit 413 {"message":"File too large","error":"Payload Too Large","statusCode":413}
▶ three photos 400 {"message":"Unexpected file field - photos","error":"Bad Request","statusCode":400}
```

Що видно:

- файл у полі, якого не чекали, і перевищення `maxCount` — 400 з тим самим повідомленням `Unexpected file field`, яке легко неправильно зрозуміти;
- файл із заголовком `image/png`, що насправді текст, відхилено: `file.mimetype` — це лише слова клієнта;
- `limits.fileSize` у Multer обриває прийом, щойно ліміт перевищено (413), а `MaxFileSizeValidator` перевіряє вже прийнятий файл. Тому `limits` ставлять **завжди**: за замовчуванням Multer не обмежує розмір і тримає файл у пам'яті (`file.buffer`) повністю.

Для великих файлів — `storage: diskStorage(...)` або потокова передача у сховище (S3) без проміжного буфера; назву файлу на диску генерують самі, а не беруть `originalname` (у ньому може бути `../`). Загальні опції для всього модуля — `MulterModule.register({ limits, storage })`.

## 5. Віддача файлів: `StreamableFile`

Обробник, що сам робить `stream.pipe(res)`, вимикає interceptor'и й фільтри. Натомість повертають `StreamableFile` з `Buffer` чи `Readable` — Nest сам передасть його у відповідь, а заголовки задають опціями:

```ts
import { Controller, Get, Module, StreamableFile } from "@nestjs/common";
import { Readable } from "node:stream";

@Controller("files")
class FilesController {
  @Get("report.csv")
  report() {
    const csv = "id,name\n1,Ann\n2,Bob\n";
    return new StreamableFile(Buffer.from(csv), { type: "text/csv; charset=utf-8", disposition: 'attachment; filename="report.csv"' });
  }

  @Get("log")
  log() {
    return new StreamableFile(Readable.from(["line 1\n", "line 2\n"]));
  }

  @Get("broken")
  broken() {
    const source = new Readable({
      read() {
        this.destroy(new Error("ENOENT: no such file, open '/srv/private/report.pdf'"));
      },
    });
    return new StreamableFile(source);
  }
}

@Module({ controllers: [FilesController] })
class AppModule {}
```

```text
GET /files/report.csv
→ 200 id,name
1,Ann
2,Bob
  content-type: text/csv; charset=utf-8
  content-disposition: attachment; filename="report.csv"
  content-length: 20
GET /files/log
→ 200 line 1
line 2
  content-type: application/octet-stream
GET /files/broken
→ 400 Bad Request
[Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [StreamableFile] Error: ENOENT: no such file, open '/srv/private/report.pdf'
```

`Content-Type` за замовчуванням — `application/octet-stream`; для `Buffer` `Content-Length` обчислюється сам, для потоку — лише якщо передати `length`. Помилка потоку до першого байта на Express — 400 без подробиць (з 12.2 шлях до файлу в тіло не потрапляє), а сама помилка — в лог; змінити поведінку можна через `setErrorHandler()`. Серіалізатори відповіді `StreamableFile` не чіпають.

Назва файлу в `Content-Disposition`, взята з даних користувача, — джерело ін'єкції заголовків і проблем з кодуванням: її очищують, а не-ASCII назви передають через `filename*=UTF-8''...`.

## 6. Потокові відповіді

З Nest 12.4 обробник може повернути async-генератор, `ReadableStream` чи `Response` (і будь-який async-ітерований об'єкт, зокрема Node `Readable`) — Nest відправляє дані в міру появи, з backpressure, і зупиняє потік, коли клієнт пішов. Тип кожного шматка визначає формат:

| Шматок | Відправляється як | `Content-Type` за замовчуванням |
|---|---|---|
| рядок | текст UTF-8 | `text/plain; charset=utf-8` |
| `Buffer` / `Uint8Array` | байти | `application/octet-stream` |
| інше | рядок JSON (NDJSON) | `application/x-ndjson` |

```ts
import { Controller, Get, Module, NotFoundException, Post } from "@nestjs/common";

@Controller("stream")
class StreamController {
  @Get("tokens")
  async *tokens() {
    for (const word of ["Once ", "upon ", "a ", "time"]) {
      yield word;
    }
  }

  @Get("rows")
  async *rows() {
    yield { id: 1, name: "Ann" };
    yield { id: 2, name: "Bob" };
  }

  @Get("missing")
  async *missing() {
    throw new NotFoundException("Story not found");
    yield "";
  }

  @Get("broken")
  async *broken() {
    yield "first part\n";
    throw new Error("upstream died");
  }

  @Post("job")
  job() {
    return new Response(JSON.stringify({ queued: true }), { status: 202, headers: { "content-type": "application/json" } });
  }

  @Get("set")
  set() {
    return new Set([1, 2]);
  }
}

@Module({ controllers: [StreamController] })
class AppModule {}
```

```text
GET /stream/tokens
→ 200 Once upon a time
  content-type: text/plain; charset=utf-8
GET /stream/rows
→ 200 {"id":1,"name":"Ann"}
{"id":2,"name":"Bob"}
  content-type: application/x-ndjson
GET /stream/missing
→ 404 {"message":"Story not found","error":"Not Found","statusCode":404}
GET /stream/broken
→ ECONNRESET
POST /stream/job
→ 202 {"queued":true}
GET /stream/set
→ 200 {}
[Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [RouterResponseController] Error: upstream died
```

Правила помилок випливають з того, що заголовки відправляються з першим шматком:

- помилка **до** першого шматка проходить фільтри винятків — звичайна відповідь 404/500;
- помилка **після** — заголовки вже пішли, тож Nest пише її в лог і обриває з'єднання (клієнт бачить `ECONNRESET`, а не «успішну» неповну відповідь). Якщо клієнту треба знати причину, її роблять частиною потоку (рядок `{ "error": ... }` в NDJSON);
- `Response` — повна відповідь: його статус і заголовки мають перевагу над `@HttpCode()` та `@Header()`;
- синхронні колекції (`Set`, масив) — не потік, а звичайний JSON (і `Set` стає `{}`).

Коли клієнт відключився, Nest зупиняє джерело: `ReadableStream` — `cancel()`, генератор — `return()` (виконуються його `finally`). Генератор, що чекає `await`, зупиниться лише після нього, тож для джерел, що можуть довго мовчати (LLM, віддалений API), краще `ReadableStream`. Interceptor'и бачать потік як одне значення ще до початку передачі, тож `timeout()` чи логування тривалості в interceptor'і на потоки не діють ([interceptors.md](interceptors.md)).

## 7. Server-Sent Events

SSE — односпрямований потік подій від сервера до браузера поверх звичайного HTTP; клієнт — `EventSource`, що сам перепідключається і надсилає `Last-Event-ID`. У Nest маршрут позначають `@Sse("path")` і повертають `Observable<MessageEvent>`:

```ts
import { Controller, MessageEvent, Module, Sse } from "@nestjs/common";
import { finalize, interval, map, take } from "rxjs";

@Controller("orders")
class OrderEventsController {
  @Sse("42/events")
  events() {
    const steps = ["paid", "packed", "shipped"];
    return interval(10).pipe(
      take(3),
      map((i): MessageEvent => ({ data: { status: steps[i] }, type: i === 2 ? "final" : "status" })),
      finalize(() => console.log("stream closed")),
    );
  }
}

@Module({ controllers: [OrderEventsController] })
class AppModule {}
```

```text
GET /orders/42/events
▶ stream closed
→ 200 
event: status
id: 1
data: {"status":"paid"}

event: status
id: 2
data: {"status":"packed"}

event: final
id: 3
data: {"status":"shipped"}

  content-type: text/event-stream
```

`data`-об'єкт серіалізується в JSON, `type` стає полем `event` (на клієнті — `addEventListener("final", ...)`), `id` Nest нумерує сам, якщо не задано. Коли клієнт закрив з'єднання, Nest відписується від `Observable` — `finalize` звільняє ресурси. Для асинхронного налаштування перед потоком є `@SseSignal()` — `AbortSignal`, що спрацьовує, коли відповідь закінчилась з будь-якої причини. Повільний клієнт: події чекають у пам'яті, і понад 4 млн символів Nest розриває з'єднання (`maxPendingDataLength` в опціях `@Sse`).

SSE чи WebSocket: SSE — лише сервер → клієнт, працює через звичайні проксі й HTTP/2, автоматично перепідключається, автентифікується кукою; WebSocket — двосторонній, для чатів та ігор ([websockets.md](websockets.md)). Для «статус замовлення змінився» чи «прогрес задачі» SSE простіший.

## 8. CORS

Браузер не дасть сторінці з `https://app.example.com` прочитати відповідь API з іншого origin, якщо API не дозволить це заголовками CORS. `app.enableCors(options)` (або `cors` в опціях `create`) вмикає їх:

```ts
import { Controller, Get, Module, Put } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Controller("profile")
class ProfileController {
  @Get()
  get() {
    return { name: "Ann" };
  }

  @Put()
  update() {
    return { saved: true };
  }
}

@Module({ controllers: [ProfileController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.enableCors({ origin: ["https://app.example.com"], credentials: true });
await app.listen(3000);
```

```text
OPTIONS /profile
Origin: https://app.example.com
Access-Control-Request-Method: PUT
→ 204
  access-control-allow-origin: https://app.example.com
  access-control-allow-methods: GET,HEAD,PUT,PATCH,POST,DELETE
  access-control-allow-credentials: true
GET /profile
Origin: https://app.example.com
→ 200 {"name":"Ann"}
  access-control-allow-origin: https://app.example.com
GET /profile
Origin: https://evil.example
→ 200 {"name":"Ann"}
  vary: Origin
```

Чужий origin отримав 200 і дані — CORS не захищає сервер, він лише каже **браузеру**, чи можна показати відповідь скрипту. Запити з curl, мобільних застосунків і серверів CORS не зачіпає взагалі, тож доступ однаково контролюють автентифікацією. Правила:

- `enableCors()` без `origin` дозволяє будь-який origin (`*`) — для публічних API без кук;
- `origin: true` (віддзеркалити запит) разом із `credentials: true` — будь-який сайт робить запити від імені користувача з його куками і читає відповіді; завжди перелічують origin'и явно;
- методи за замовчуванням різні: Express-пакет дозволяє `PUT/PATCH/DELETE`, Fastify — лише `GET/HEAD/POST`; задавайте `methods` явно.

## 9. Стиснення і заголовки безпеки

Стиснення відповідей — middleware `compression` (Express) чи плагін `@fastify/compress`; за замовчуванням стискаються відповіді понад 1 KB, якщо клієнт надіслав `Accept-Encoding`. На навантажених системах стиснення переносять у reverse proxy (Nginx, CDN), звільняючи процес Node.

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import compression from "compression";

@Controller()
class AppController {
  @Get("small")
  small() {
    return { ok: true };
  }

  @Get("big")
  big() {
    return Array.from({ length: 500 }, (_, i) => ({ id: i, name: `product ${i}` }));
  }
}

@Module({ controllers: [AppController] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
app.use(compression());
await app.listen(0);
const url = await app.getUrl();
for (const path of ["/small", "/big"]) {
  const res = await fetch(url + path, { headers: { "accept-encoding": "gzip" } });
  const body = await res.text();
  console.log(path, res.headers.get("content-encoding") ?? "identity", body.length);
}
await app.close();
```

```text
▶ /small identity 11
▶ /big gzip 15781
```

`fetch` сам розпаковує тіло, тож довжина — розпакованого JSON; стиснуто лише велику відповідь.

Заголовки безпеки (`Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options` тощо) ставить middleware `helmet` (`app.use(helmet())`, для Fastify — `@fastify/helmet`), реєстрований **до** інших `app.use()` і маршрутів. Для чистого JSON API найважливіші `nosniff` і HSTS, а CSP потрібна, якщо застосунок віддає HTML (Swagger UI, сторінки MVC) — і там її доводиться налаштовувати під ці сторінки.

## 10. Практики

- Префікс `api` і версія в URI — найпрозоріший варіант для публічних API: версію видно в логах, кеші й документації. Заголовок чи `Accept` — коли URL мають бути стабільними.
- Маршрути інфраструктури (`/health`, `/metrics`, вебхуки з адресою, зафіксованою в кабінеті провайдера) — поза префіксом і версіями.
- Кукі з ідентифікаторами — `httpOnly`, `secure`, `sameSite`; `maxAge` у секундах; секрети — з перевіреної конфігурації.
- Ліміти — на все, що приходить ззовні: розмір JSON (`useBodyParser`), файлів (`limits.fileSize`), кількість файлів і полів.
- Тип файлу — за вмістом; назва на диску — згенерована; великі файли — потоком у сховище.
- Вебхуки — підпис на сирому тілі, вікно часу, ідемпотентність за `id`, швидке 200 і обробка в черзі.
- Великі відповіді — потоком (NDJSON), а не масивом у пам'яті; помилки після початку потоку — частиною потоку.
- CORS — явний список origin'ів; він не замінює автентифікацію.
- Стиснення і TLS — у проксі, якщо він є; `helmet` — завжди, коли віддається HTML.

---

## Кілька способів зрозуміти

**1. Як поштове відділення.** Префікс і версія — адреса (вулиця й номер будинку); CORS — правило, кому з сусідніх будинків дозволено читати вашу пошту; кукі — номерок, який відвідувач носить із собою; підпис вебхука — сургучна печатка на конверті, яку перевіряють до того, як розпечатати; файли — посилки з обмеженням ваги на вході; потоки — бандероль, яку відправляють частинами, а не чекають, поки збереться вся.

**2. Через заголовки й тіло.** Майже кожна тема нотатки — це конкретні заголовки HTTP: `Cookie`/`Set-Cookie`, `Accept` і власний заголовок версії, `Origin`/`Access-Control-*`, `Content-Type: multipart/form-data`, `Content-Disposition`, `Content-Encoding`, `Transfer-Encoding: chunked`, `text/event-stream`. Nest дає зручні декоратори, але розуміння приходить через те, які заголовки йдуть по дроту.

**3. Через довіру.** Усе, що надсилає клієнт, — заява, а не факт: значення куки (поки не перевірено підпис), `mimetype` файлу (поки не перевірено вміст), `Origin` (браузер чесний, curl — ні), тіло вебхука (поки не перевірено HMAC на сирих байтах). Кожен механізм нотатки — спосіб перетворити заяву на перевірений факт або обмежити шкоду від брехні (ліміти розміру).

**4. Через час і пам'ять.** Звичайна відповідь збирається повністю в пам'яті й відправляється за раз. Великі файли, експорти й відповіді LLM так не працюють: їх передають потоком, і з'являються нові питання — що робити з помилкою на середині, коли клієнт пішов, хто платить за пам'ять повільного клієнта. Потоки, `StreamableFile`, SSE і ліміти Multer — відповіді на ці питання.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| `defaultVersion` як «версія для запитів без версії» | запит без версії — 404 | `CUSTOM` з `extractor`, що підставляє версію |
| нейтральний контролер зареєстровано перед версіонованими (header/media type) | перехоплює їхні запити | нейтральні — останніми |
| `maxAge` куки в мілісекундах | кука живе в 1000 разів довше | секунди |
| кука з сесією без `httpOnly`/`secure`/`sameSite` | доступна скриптам, іде по HTTP | ставити явно |
| підпис вебхука на `JSON.stringify(body)` | справжні запити відхиляються або підроблені проходять | `rawBody: true`, підпис сирих байтів |
| порівняння підпису через `===` | атака за часом | `timingSafeEqual` |
| Multer без `limits.fileSize` | великий файл повністю в пам'яті | `limits` завжди |
| довіра `file.mimetype` чи розширенню | завантажено виконуваний файл під виглядом PNG | `FileTypeValidator` за вмістом |
| `originalname` як шлях на диску | `../` виходить за каталог | згенерована назва |
| `stream.pipe(res)` з `@Res()` | interceptor'и й фільтри не працюють | `StreamableFile` або повернути потік |
| помилка в генераторі після першого шматка | обірване з'єднання, клієнт не знає причини | помилка як частина потоку |
| `origin: true` + `credentials: true` | будь-який сайт читає дані користувача | явний список origin'ів |
| CORS як захист API | curl і сервери обходять його | автентифікація |

## Шпаргалка

```ts
app.setGlobalPrefix("api", { exclude: [{ path: "health", method: RequestMethod.GET }] });
app.enableVersioning({ type: VersioningType.URI });
app.enableVersioning({ type: VersioningType.HEADER, header: "X-API-Version" });
app.enableVersioning({ type: VersioningType.MEDIA_TYPE, key: "v=" });
app.enableVersioning({ type: VersioningType.CUSTOM, extractor: (req) => req.headers["x-api-version"] ?? "1" });
@Controller({ path: "cats", version: "1" })  @Version("2")  version: ["1", "2"]  VERSION_NEUTRAL

NestFactory.create(AppModule, { cookies: { secret: [current, previous] }, rawBody: true, cors: { origin: [...] } });
@Cookies("theme") theme?: string     @SignedCookies("uid") uid?: string
this.adapterHost.httpAdapter.setCookie(res, "uid", id, { signed: true, httpOnly: true, secure: true, sameSite: "lax", maxAge: 3600 });

app.useBodyParser("json", { limit: "1mb" });
@Req() req: RawBodyRequest<Request>  req.rawBody

@UseInterceptors(FileInterceptor("file", { limits: { fileSize: 5 * 1024 * 1024 } }))
@UploadedFile(new ParseFilePipe({ validators: [new MaxFileSizeValidator({ maxSize }), new FileTypeValidator({ fileType: "image/png" })] }))

return new StreamableFile(buffer, { type: "text/csv", disposition: 'attachment; filename="r.csv"' });
async *rows() { yield { id: 1 }; }
@Sse("events") events(): Observable<MessageEvent> { ... }

app.enableCors({ origin: ["https://app.example.com"], credentials: true, methods: [...] });
app.use(helmet()); app.use(compression());
```

```text
URI-версія: /prefix/vN/path; маршрут без версії — лише без vN
запит без версії до версіонованих маршрутів → 404
кука: maxAge у секундах; signed → @SignedCookies; поганий атрибут → 500
тіло понад ліміт → 413; rawBody — для підписів
Multer: Unexpected file field → 400; limits.fileSize → 413; ParseFilePipe → 400
потік: помилка до першого шматка → фільтри; після → обрив з'єднання
SSE: Observable<MessageEvent>, finalize при відключенні
CORS — для браузера, не для сервера
```

## Задачі для закріплення

### Рівень 1. Префікс і версії

**1.** Що поверне сервер? Контролер для двох версій і метод, що перекриває версію.

```ts
import { Controller, Get, Module, Version, VersioningType } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Controller({ path: "products", version: ["1", "2"] })
class ProductsController {
  @Get()
  list() {
    return "list for v1 and v2";
  }

  @Get("search")
  @Version("2")
  search() {
    return "search only in v2";
  }
}

@Module({ controllers: [ProductsController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.enableVersioning({ type: VersioningType.URI });
await app.listen(3000);
```

```http
GET /v1/products
GET /v2/products
GET /v1/products/search
GET /v2/products/search
GET /products
```

**2.** Що поверне сервер? Префікс уже містить версію, і ввімкнено URI-версіонування з `defaultVersion`.

```ts
import { Controller, Get, Module, VersioningType } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Controller("cats")
class CatsController {
  @Get()
  list() {
    return "cats";
  }
}

@Controller("health")
class HealthController {
  @Get()
  check() {
    return "ok";
  }
}

@Module({ controllers: [CatsController, HealthController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.setGlobalPrefix("api/v1", { exclude: ["health"] });
app.enableVersioning({ type: VersioningType.URI, defaultVersion: "1" });
await app.listen(3000);
```

```http
GET /api/v1/cats
GET /api/v1/v1/cats
GET /health
GET /v1/health
```

**3.** Що поверне сервер? Версія через заголовок, нейтральний контролер зареєстровано першим.

```ts
import { Controller, Get, Module, VERSION_NEUTRAL, VersioningType } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Controller({ path: "cats", version: VERSION_NEUTRAL })
class CatsFallbackController {
  @Get()
  list() {
    return "neutral";
  }
}

@Controller({ path: "cats", version: "2" })
class CatsV2Controller {
  @Get()
  list() {
    return "v2";
  }
}

@Module({ controllers: [CatsFallbackController, CatsV2Controller] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.enableVersioning({ type: VersioningType.HEADER, header: "X-API-Version" });
await app.listen(3000);
```

```http
GET /cats
X-API-Version: 2
GET /cats
```

**4.** Що поверне сервер? Власне версіонування з версією за замовчуванням для запитів.

```ts
import { Controller, Get, Module, VersioningType } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { Request } from "express";

@Controller({ path: "cats", version: "1" })
class CatsV1Controller {
  @Get()
  list() {
    return "v1";
  }
}

@Controller({ path: "cats", version: "2" })
class CatsV2Controller {
  @Get()
  list() {
    return "v2";
  }
}

@Module({ controllers: [CatsV1Controller, CatsV2Controller] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.enableVersioning({
  type: VersioningType.CUSTOM,
  extractor: (request: unknown) => ((request as Request).headers["x-api-version"] as string | undefined) ?? "1",
});
await app.listen(3000);
```

```http
GET /cats
GET /cats
X-API-Version: 2
GET /cats
X-API-Version: 9
```

**5.** Що поверне сервер і що надрукує middleware? Middleware лише для другої версії.

```ts
import { Controller, Get, Injectable, MiddlewareConsumer, Module, NestMiddleware, NestModule, RequestMethod, VersioningType } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NextFunction, Request, Response } from "express";

@Injectable()
class BetaNoticeMiddleware implements NestMiddleware {
  use(req: Request, _res: Response, next: NextFunction) {
    console.log("beta middleware", req.originalUrl);
    next();
  }
}

@Controller({ path: "cats", version: ["1", "2"] })
class CatsController {
  @Get()
  list() {
    return "cats";
  }
}

@Module({ controllers: [CatsController] })
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(BetaNoticeMiddleware).forRoutes({ path: "cats", method: RequestMethod.GET, version: "2" });
  }
}

const app = await NestFactory.create(AppModule);
app.enableVersioning({ type: VersioningType.URI });
await app.listen(3000);
```

```http
GET /v1/cats
GET /v2/cats
```

**6.** Що поверне сервер? Неіснуючі маршрути в префіксі й поза ним.

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Controller("health")
class HealthController {
  @Get()
  check() {
    return "ok";
  }
}

@Controller("orders")
class OrdersController {
  @Get()
  list() {
    return [];
  }
}

@Module({ controllers: [HealthController, OrdersController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.setGlobalPrefix("api", { exclude: ["health"] });
await app.listen(3000);
```

```http
GET /api/orders
GET /api/nothing
POST /health
GET /orders
```

**7.** Що поверне сервер? Версія в `Accept`.

```ts
import { Controller, Get, Module, VersioningType } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Controller({ path: "invoices", version: "1" })
class InvoicesV1Controller {
  @Get()
  list() {
    return [{ id: 1, total: 49.9 }];
  }
}

@Controller({ path: "invoices", version: "2" })
class InvoicesV2Controller {
  @Get()
  list() {
    return [{ id: 1, total: "49.90", currency: "UAH" }];
  }
}

@Module({ controllers: [InvoicesV1Controller, InvoicesV2Controller] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.enableVersioning({ type: VersioningType.MEDIA_TYPE, key: "version=" });
await app.listen(3000);
```

```http
GET /invoices
Accept: application/json;version=1
GET /invoices
Accept: application/json;version=2
GET /invoices
Accept: application/json;v=2
```

**8.** Що поверне сервер? Метод без версії в контролері з версіями методів.

```ts
import { Controller, Get, Module, Version, VersioningType } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Controller("users")
class UsersController {
  @Get()
  @Version("1")
  listV1() {
    return "v1 list";
  }

  @Get()
  @Version("2")
  listV2() {
    return "v2 list";
  }

  @Get("count")
  count() {
    return 3;
  }
}

@Module({ controllers: [UsersController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.enableVersioning({ type: VersioningType.URI, defaultVersion: ["1", "2"] });
await app.listen(3000);
```

```http
GET /v1/users
GET /v2/users
GET /v1/users/count
GET /v2/users/count
GET /users/count
```

**9.** Як повідомити клієнтів, що версія API застаріла, і як безпечно її вимкнути?

**10.** Порівняйте версіонування в URI, у власному заголовку й у `Accept`. Що обрати для публічного API?

### Рівень 2. Кукі і тіло запиту

**11.** Що поверне сервер? Дві кукі з однаковою назвою.

```ts
import { Controller, Cookies, Get, Module } from "@nestjs/common";

@Controller()
class AppController {
  @Get("lang")
  lang(@Cookies("lang") lang?: string) {
    return lang ?? "default";
  }

  @Get("all")
  all(@Cookies() cookies: Record<string, string>) {
    return cookies;
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /lang
Cookie: lang=uk; lang=en
GET /all
Cookie: lang=uk; lang=en; note=a%3Bb
GET /lang
```

**12.** Що поверне сервер? Некоректні опції `setCookie`.

```ts
import { Controller, Get, Module, Res } from "@nestjs/common";
import { HttpAdapterHost } from "@nestjs/core";

@Controller("cookies")
class CookiesController {
  constructor(private readonly adapterHost: HttpAdapterHost) {}

  @Get("express-style")
  expressStyle(@Res({ passthrough: true }) res: unknown) {
    this.adapterHost.httpAdapter.setCookie!(res, "promo", "spring", { maxAge: 2 * 60 * 60 * 1000 });
    return "set";
  }

  @Get("fractional")
  fractional(@Res({ passthrough: true }) res: unknown) {
    this.adapterHost.httpAdapter.setCookie!(res, "promo", "spring", { maxAge: 90.5 });
    return "set";
  }

  @Get("cross-site")
  crossSite(@Res({ passthrough: true }) res: unknown) {
    this.adapterHost.httpAdapter.setCookie!(res, "widget", "1", { sameSite: "none" });
    return "set";
  }

  @Get("value")
  value(@Res({ passthrough: true }) res: unknown) {
    this.adapterHost.httpAdapter.setCookie!(res, "note", "a;b c", { httpOnly: true });
    return "set";
  }
}

@Module({ controllers: [CookiesController] })
class AppModule {}
```

```http
GET /cookies/express-style #h=set-cookie
GET /cookies/fractional
GET /cookies/cross-site
GET /cookies/value #h=set-cookie
```

**13.** Що надрукує програма? Ротація секрету підпису кук.

```ts
import { Controller, Get, Module, Res, SignedCookies } from "@nestjs/common";
import { HttpAdapterHost, NestFactory } from "@nestjs/core";

@Controller()
class SessionController {
  constructor(private readonly adapterHost: HttpAdapterHost) {}

  @Get("login")
  login(@Res({ passthrough: true }) res: unknown) {
    this.adapterHost.httpAdapter.setCookie!(res, "uid", "42", { signed: true, httpOnly: true });
    return "ok";
  }

  @Get("me")
  me(@SignedCookies("uid") uid?: string) {
    return uid ?? "anonymous";
  }
}

@Module({ controllers: [SessionController] })
class AppModule {}

const run = async (secret: string[], cookie?: string) => {
  const app = await NestFactory.create(AppModule, { logger: false, cookies: { secret } });
  await app.listen(0);
  const url = await app.getUrl();
  let issued: string | undefined;
  if (!cookie) {
    issued = (await fetch(`${url}/login`)).headers.get("set-cookie")!.split(";")[0];
  }
  const me = await (await fetch(`${url}/me`, { headers: { cookie: cookie ?? issued! } })).text();
  await app.close();
  return { issued, me };
};

const first = await run(["old-secret-aaaaaaaaaaaa"]);
console.log("issued with old:", first.me);
console.log("new + old:", (await run(["new-secret-bbbbbbbbbbbb", "old-secret-aaaaaaaaaaaa"], first.issued)).me);
console.log("new only:", (await run(["new-secret-bbbbbbbbbbbb"], first.issued)).me);
console.log("tampered:", (await run(["old-secret-aaaaaaaaaaaa"], first.issued!.replace("42", "43"))).me);
```

**14.** Що поверне сервер? Підписані кукі без налаштованого секрету.

```ts
import { Controller, Get, Module, Res, SignedCookies } from "@nestjs/common";
import { HttpAdapterHost } from "@nestjs/core";

@Controller()
class AppController {
  constructor(private readonly adapterHost: HttpAdapterHost) {}

  @Get("me")
  me(@SignedCookies("uid") uid?: string) {
    return uid ?? "anonymous";
  }

  @Get("login")
  login(@Res({ passthrough: true }) res: unknown) {
    this.adapterHost.httpAdapter.setCookie!(res, "uid", "42", { signed: true });
    return "ok";
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /me
GET /me
Cookie: uid=s%3A42.abc
GET /login
```

**15.** Що поверне сервер? Кука встановлена з `path`, а видаляється без нього.

```ts
import { Controller, Get, Module, Res } from "@nestjs/common";
import { HttpAdapterHost } from "@nestjs/core";

@Controller("account")
class AccountController {
  constructor(private readonly adapterHost: HttpAdapterHost) {}

  @Get("remember")
  remember(@Res({ passthrough: true }) res: unknown) {
    this.adapterHost.httpAdapter.setCookie!(res, "tab", "billing", { path: "/account" });
    return "remembered";
  }

  @Get("forget")
  forget(@Res({ passthrough: true }) res: unknown) {
    this.adapterHost.httpAdapter.clearCookie!(res, "tab");
    return "forgotten";
  }

  @Get("forget-properly")
  forgetProperly(@Res({ passthrough: true }) res: unknown) {
    this.adapterHost.httpAdapter.clearCookie!(res, "tab", { path: "/account" });
    return "forgotten";
  }
}

@Module({ controllers: [AccountController] })
class AppModule {}
```

```http
GET /account/remember #h=set-cookie
GET /account/forget #h=set-cookie
GET /account/forget-properly #h=set-cookie
```

**16.** Що поверне сервер? Тіла різних типів без додаткових парсерів.

```ts
import { Body, Controller, Module, Post } from "@nestjs/common";

@Controller("forms")
class FormsController {
  @Post("json")
  json(@Body() body: unknown) {
    return { type: typeof body, body };
  }

  @Post("text")
  text(@Body() body: unknown) {
    return { type: typeof body };
  }
}

@Module({ controllers: [FormsController] })
class AppModule {}
```

```http
POST /forms/json {"qty":2,"gift":true}
POST /forms/text
Content-Type: text/plain
```

**17.** Що поверне сервер? Сирий тіло без `rawBody: true` і з ним.

```ts
import { Controller, HttpCode, Module, Post, Req, type RawBodyRequest } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { Request } from "express";

@Controller()
class AppController {
  @Post("raw")
  @HttpCode(200)
  raw(@Req() req: RawBodyRequest<Request>) {
    return { raw: req.rawBody ? req.rawBody.toString() : null, parsed: req.body };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}

for (const rawBody of [false, true]) {
  const app = await NestFactory.create(AppModule, { rawBody });
  await app.listen(3000);
}
```

```http
POST /raw {"amount": 10.50}
```

**18.** Що поверне сервер? Ліміт розміру JSON.

```ts
import { Body, Controller, Module, Post } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";

@Controller("notes")
class NotesController {
  @Post()
  create(@Body() body: { text: string }) {
    return { length: body.text.length };
  }
}

@Module({ controllers: [NotesController] })
class AppModule {}

const app = await NestFactory.create<NestExpressApplication>(AppModule);
app.useBodyParser("json", { limit: "100b" });
await app.listen(3000);
```

```http
POST /notes {"text":"short note"}
POST /notes {"text":"a note that is definitely longer than one hundred bytes, because it keeps going and going and going"}
```

**19.** Що поверне сервер? Тіло HTML-форми (`application/x-www-form-urlencoded`).

```ts
import { Body, Controller, Module, Post } from "@nestjs/common";

@Controller()
class AppController {
  @Post("signup")
  signup(@Body() body: unknown) {
    return body;
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
POST /signup text:name=Ann&age=30&tags=a&tags=b&addr[city]=Kyiv&agree=on
Content-Type: application/x-www-form-urlencoded
```

**20.** Навіщо при прийомі вебхука, крім підпису, перевіряти час і ідентифікатор події?

### Рівень 3. Файли

**21.** Що надрукує програма? Межа `MaxFileSizeValidator`.

```ts
import { Controller, MaxFileSizeValidator, Module, ParseFilePipe, Post, UploadedFile, UseInterceptors } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { FileInterceptor } from "@nestjs/platform-express";

@Controller()
class AppController {
  @Post("upload")
  @UseInterceptors(FileInterceptor("file"))
  upload(@UploadedFile(new ParseFilePipe({ validators: [new MaxFileSizeValidator({ maxSize: 5 })] })) file: Express.Multer.File) {
    return file.size;
  }
}

@Module({ controllers: [AppController] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = await app.getUrl();
for (const content of ["1234", "12345"]) {
  const form = new FormData();
  form.append("file", new Blob([content]), "f.txt");
  const res = await fetch(`${url}/upload`, { method: "POST", body: form });
  console.log(content.length, res.status, await res.text());
}
await app.close();
```

**22.** Що надрукує програма? `ParseFilePipeBuilder` з власним статусом і необов'язковим файлом.

```ts
import { HttpStatus, Controller, Module, ParseFilePipeBuilder, Post, UploadedFile, UseInterceptors } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { FileInterceptor } from "@nestjs/platform-express";

@Controller()
class AppController {
  @Post("attachment")
  @UseInterceptors(FileInterceptor("file"))
  attach(@UploadedFile(new ParseFilePipeBuilder().addMaxSizeValidator({ maxSize: 100 }).build({ errorHttpStatusCode: HttpStatus.UNPROCESSABLE_ENTITY, fileIsRequired: false })) file?: Express.Multer.File) {
    return { attached: file?.originalname ?? null };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = await app.getUrl();
const send = async (fill: (form: FormData) => void) => {
  const form = new FormData();
  fill(form);
  const res = await fetch(`${url}/attachment`, { method: "POST", body: form });
  console.log(res.status, await res.text());
};
await send((f) => f.append("comment", "no file"));
await send((f) => f.append("file", new Blob(["small"]), "small.txt"));
await send((f) => f.append("file", new Blob([new Uint8Array(200)]), "big.bin"));
await app.close();
```

**23.** Що надрукує програма? Тип за вмістом проти заголовка клієнта.

```ts
import { Controller, FileTypeValidator, Module, ParseFilePipe, Post, UploadedFile, UseInterceptors } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { FileInterceptor } from "@nestjs/platform-express";

@Controller()
class AppController {
  @Post("photo")
  @UseInterceptors(FileInterceptor("file"))
  photo(@UploadedFile(new ParseFilePipe({ validators: [new FileTypeValidator({ fileType: /^image\/(png|jpeg)$/ })] })) file: Express.Multer.File) {
    return { clientSaid: file.mimetype };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = await app.getUrl();
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
const send = async (label: string, blob: Blob, name: string) => {
  const form = new FormData();
  form.append("file", blob, name);
  const res = await fetch(`${url}/photo`, { method: "POST", body: form });
  console.log(label, res.status, await res.text());
};
await send("jpeg without type", new Blob([jpeg]), "photo.jpg");
await send("script as jpeg", new Blob(["<?php system($_GET['c']); ?>"], { type: "image/jpeg" }), "photo.jpg");
await app.close();
```

**24.** Що надрукує програма? Форма без файлів.

```ts
import { Body, Controller, Module, Post, UseInterceptors } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { NoFilesInterceptor } from "@nestjs/platform-express";

@Controller()
class AppController {
  @Post("contact")
  @UseInterceptors(NoFilesInterceptor())
  contact(@Body() body: Record<string, string>) {
    return body;
  }

  @Post("plain")
  plain(@Body() body: unknown) {
    return { body: body ?? null };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = await app.getUrl();
const send = async (path: string, fill: (form: FormData) => void) => {
  const form = new FormData();
  fill(form);
  const res = await fetch(url + path, { method: "POST", body: form });
  console.log(path, res.status, await res.text());
};
await send("/contact", (f) => {
  f.append("name", "Ann");
  f.append("age", "30");
});
await send("/contact", (f) => f.append("cv", new Blob(["..."]), "cv.pdf"));
await send("/plain", (f) => f.append("name", "Ann"));
await app.close();
```

**25.** Що поверне сервер? `StreamableFile` і власний обробник помилок потоку.

```ts
import { ClassSerializerInterceptor, Controller, Get, Module, StreamableFile, UseInterceptors } from "@nestjs/common";
import { Readable } from "node:stream";

@Controller("reports")
@UseInterceptors(ClassSerializerInterceptor)
class ReportsController {
  @Get("latest")
  latest() {
    return new StreamableFile(Buffer.from("%PDF-1.7 ..."), { type: "application/pdf", disposition: 'inline; filename="latest.pdf"' });
  }

  @Get("archived")
  archived() {
    const source = new Readable({
      read() {
        this.destroy(new Error("ENOENT: /srv/reports/2019.pdf"));
      },
    });
    return new StreamableFile(source).setErrorHandler((_error, res) => {
      if (res.headersSent) {
        res.end();
        return;
      }
      res.statusCode = 404;
      res.send("Report not found");
    });
  }
}

@Module({ controllers: [ReportsController] })
class AppModule {}
```

```http
GET /reports/latest #h=content-type,content-disposition
GET /reports/archived
```

**26.** Що поверне сервер? Кілька полів з файлами.

```ts
import { Controller, Module, Post, UploadedFiles, UseInterceptors } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { FileFieldsInterceptor } from "@nestjs/platform-express";

@Controller()
class AppController {
  @Post("listing")
  @UseInterceptors(FileFieldsInterceptor([
    { name: "cover", maxCount: 1 },
    { name: "photos", maxCount: 3 },
  ]))
  create(@UploadedFiles() files: { cover?: Express.Multer.File[]; photos?: Express.Multer.File[] }) {
    return { cover: files.cover?.map((f) => f.originalname) ?? [], photos: files.photos?.map((f) => f.originalname) ?? [] };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = await app.getUrl();
const send = async (fill: (form: FormData) => void) => {
  const form = new FormData();
  fill(form);
  const res = await fetch(`${url}/listing`, { method: "POST", body: form });
  console.log(res.status, await res.text());
};
await send((f) => {
  f.append("cover", new Blob(["c"]), "cover.jpg");
  f.append("photos", new Blob(["1"]), "1.jpg");
  f.append("photos", new Blob(["2"]), "2.jpg");
});
await send((f) => f.append("photos", new Blob(["1"]), "1.jpg"));
await send((f) => {
  f.append("cover", new Blob(["a"]), "a.jpg");
  f.append("cover", new Blob(["b"]), "b.jpg");
});
await app.close();
```

**27.** Що поверне сервер? Глобальні опції Multer для модуля.

```ts
import { Controller, Module, Post, UploadedFile, UseInterceptors } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { FileInterceptor, MulterModule } from "@nestjs/platform-express";

@Controller("docs")
class DocsController {
  @Post()
  @UseInterceptors(FileInterceptor("file"))
  upload(@UploadedFile() file: Express.Multer.File) {
    return { size: file.size };
  }

  @Post("large")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: 64 } }))
  uploadLarge(@UploadedFile() file: Express.Multer.File) {
    return { size: file.size };
  }
}

@Module({ imports: [MulterModule.register({ limits: { fileSize: 8 } })], controllers: [DocsController] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = await app.getUrl();
for (const path of ["/docs", "/docs/large"]) {
  const form = new FormData();
  form.append("file", new Blob(["0123456789abcdef"]), "doc.txt");
  const res = await fetch(url + path, { method: "POST", body: form });
  console.log(path, res.status, await res.text());
}
await app.close();
```

**28.** Як правильно зберігати завантажені користувачами файли в продакшні?

**29.** Що поверне сервер? Віддача файлу з назвою, взятою з даних.

```ts
import { Controller, Get, Module, Param, StreamableFile } from "@nestjs/common";

const files: Record<string, { name: string; content: string }> = {
  "1": { name: "report.txt", content: "plain" },
  "2": { name: "звіт за квітень.txt", content: "unicode" },
};

const disposition = (name: string) => {
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
};

@Controller("files")
class FilesController {
  @Get(":id")
  download(@Param("id") id: string) {
    const file = files[id];
    return new StreamableFile(Buffer.from(file.content), { type: "text/plain; charset=utf-8", disposition: disposition(file.name) });
  }
}

@Module({ controllers: [FilesController] })
class AppModule {}
```

```http
GET /files/1 #h=content-disposition
GET /files/2 #h=content-disposition
```

**30.** Що поверне сервер? Файл з диска через `createReadStream` і відомий розмір.

```ts
import { Controller, Get, Module, NotFoundException, Param, StreamableFile } from "@nestjs/common";
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

const dir = join(process.cwd(), "storage");
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, "terms.txt"), "Terms of service v3\n");

@Controller("downloads")
class DownloadsController {
  @Get(":name")
  download(@Param("name") name: string) {
    const path = join(dir, basename(name));
    if (!existsSync(path)) {
      throw new NotFoundException();
    }
    return new StreamableFile(createReadStream(path), { type: "text/plain", length: statSync(path).size });
  }
}

@Module({ controllers: [DownloadsController] })
class AppModule {}
```

```http
GET /downloads/terms.txt #h=content-length
GET /downloads/..%2Fpackage.json
GET /downloads/missing.txt
```

### Рівень 4. Потоки і SSE

**31.** Що поверне сервер? Генератор із власним `Content-Type` і `POST`.

```ts
import { Controller, Get, Header, HttpCode, Module, Post } from "@nestjs/common";

@Controller("export")
class ExportController {
  @Get("users.csv")
  @Header("Content-Type", "text/csv")
  @Header("Content-Disposition", 'attachment; filename="users.csv"')
  async *csv() {
    yield "id,name\n";
    yield "1,Ann\n";
    yield "2,Bob\n";
  }

  @Post("start")
  async *start() {
    yield "started";
  }

  @Post("start-ok")
  @HttpCode(200)
  async *startOk() {
    yield "started";
  }
}

@Module({ controllers: [ExportController] })
class AppModule {}
```

```http
GET /export/users.csv #h=content-type,content-disposition
POST /export/start
POST /export/start-ok
```

**32.** Що поверне сервер? `undefined` і `BigInt` у потоці.

```ts
import { Controller, Get, Module } from "@nestjs/common";

@Controller("stream")
class StreamController {
  @Get("gaps")
  async *gaps() {
    yield undefined;
    yield "a";
    yield undefined;
    yield "b";
  }

  @Get("bigint")
  async *bigint() {
    yield { id: 1n };
  }
}

@Module({ controllers: [StreamController] })
class AppModule {}
```

```http
GET /stream/gaps #h=content-type
GET /stream/bigint
```

**33.** Що надрукує програма? Interceptor і тривалість потоку.

```ts
import { CallHandler, Controller, ExecutionContext, Get, Injectable, Module, NestInterceptor, UseInterceptors } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { tap } from "rxjs";

@Injectable()
class TimingInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler) {
    const started = Date.now();
    return next.handle().pipe(tap(() => console.log("interceptor done in", Date.now() - started < 100 ? "< 100 ms" : ">= 100 ms")));
  }
}

@Controller()
class AppController {
  @Get("report")
  @UseInterceptors(TimingInterceptor)
  async *report() {
    yield "part 1\n";
    await new Promise((resolve) => setTimeout(resolve, 200));
    yield "part 2\n";
  }
}

@Module({ controllers: [AppController] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const started = Date.now();
const body = await (await fetch(`${await app.getUrl()}/report`)).text();
console.log(JSON.stringify(body), "client got it in", Date.now() - started >= 200 ? ">= 200 ms" : "< 200 ms");
await app.close();
```

**34.** Що надрукує програма? Клієнт відключається посеред потоку.

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Controller("live")
class LiveController {
  @Get("generator")
  async *generator() {
    try {
      for (let i = 0; ; i++) {
        yield `${i}\n`;
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    } finally {
      console.log("generator: finally");
    }
  }

  @Get("stream")
  stream() {
    let timer: NodeJS.Timeout;
    let i = 0;
    return new ReadableStream({
      start(controller) {
        timer = setInterval(() => controller.enqueue(`${i++}\n`), 20);
      },
      cancel() {
        clearInterval(timer);
        console.log("stream: cancel");
      },
    });
  }
}

@Module({ controllers: [LiveController] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = await app.getUrl();
for (const path of ["/live/generator", "/live/stream"]) {
  const abort = new AbortController();
  const res = await fetch(url + path, { signal: abort.signal });
  const first = await res.body!.getReader().read();
  console.log(path, "first chunk:", new TextDecoder().decode(first.value).trim());
  abort.abort();
  await new Promise((resolve) => setTimeout(resolve, 100));
}
await app.close();
```

**35.** Що поверне сервер? Поля SSE-подій.

```ts
import { Controller, MessageEvent, Module, Sse } from "@nestjs/common";
import { of } from "rxjs";

@Controller()
class FeedController {
  @Sse("feed")
  feed() {
    const events: MessageEvent[] = [
      { data: "hello", id: "evt-7", retry: 5000 },
      { comment: "keep-alive" },
      { data: { price: 42 }, type: "price" },
    ];
    return of(...events);
  }
}

@Module({ controllers: [FeedController] })
class AppModule {}
```

```http
GET /feed
```

**36.** Що поверне сервер? Помилка в потоці SSE.

```ts
import { Controller, MessageEvent, Module, Sse } from "@nestjs/common";
import { concat, of, throwError } from "rxjs";

@Controller()
class PricesController {
  @Sse("prices")
  prices() {
    return concat(of({ data: { price: 41 } } as MessageEvent), throwError(() => new Error("exchange feed is down: 10.0.3.7 timeout")));
  }
}

@Module({ controllers: [PricesController] })
class AppModule {}
```

```http
GET /prices
```

**37.** Що поверне сервер? `@SseSignal()` поза SSE-маршрутом і асинхронний SSE-обробник.

```ts
import { Controller, Get, MessageEvent, Module, Sse, SseSignal } from "@nestjs/common";
import { Observable, of } from "rxjs";

@Controller()
class AppController {
  @Get("plain")
  plain(@SseSignal() signal?: AbortSignal) {
    return { signal: signal === undefined ? "undefined" : "AbortSignal" };
  }

  @Sse("ready")
  async ready(@SseSignal() signal: AbortSignal): Promise<Observable<MessageEvent>> {
    await new Promise((resolve) => setTimeout(resolve, 10));
    return of({ data: { aborted: signal.aborted } });
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /plain
GET /ready
```

**38.** Що поверне сервер? Помилка до першої події в асинхронному генераторі.

```ts
import { Controller, ForbiddenException, Get, Module, Param } from "@nestjs/common";

const owners: Record<string, string> = { "1": "ann" };

@Controller("exports")
class ExportsController {
  @Get(":id/:user")
  async *rows(@Param("id") id: string, @Param("user") user: string) {
    if (owners[id] !== user) {
      throw new ForbiddenException("Not your export");
    }
    yield { row: 1 };
    yield { row: 2 };
  }
}

@Module({ controllers: [ExportsController] })
class AppModule {}
```

```http
GET /exports/1/ann
GET /exports/1/bob
```

**39.** Що поверне сервер? Обробник повертає `Response` від `fetch` до іншого сервісу.

```ts
import { Controller, Get, Headers, Module, Res } from "@nestjs/common";
import type { Response as ExpressResponse } from "express";

@Controller()
class AppController {
  @Get("upstream/rates")
  upstream(@Res() res: ExpressResponse) {
    res.status(203).set("x-source", "bank").set("cache-control", "max-age=60").json({ usd: 41.2 });
  }

  @Get("rates")
  rates(@Headers("host") host: string) {
    return fetch(`http://${host}/upstream/rates`);
  }
}

@Module({ controllers: [AppController] })
class AppModule {}
```

```http
GET /rates #h=x-source,cache-control,content-type
```

**40.** Як вирішити, чим доставляти користувачу зміни статусу замовлення: опитуванням, SSE чи WebSocket? Що змінюється, коли інстансів сервера кілька?

### Рівень 5. CORS, безпека, практика

**41.** Що поверне сервер? CORS без налаштувань.

```ts
import { Controller, Delete, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Controller("items")
class ItemsController {
  @Get()
  list() {
    return [1, 2];
  }

  @Delete()
  clear() {
    return "cleared";
  }
}

@Module({ controllers: [ItemsController] })
class AppModule {}

const app = await NestFactory.create(AppModule, { cors: true });
await app.listen(3000);
```

```http
GET /items #h=access-control-allow-origin,access-control-allow-credentials
Origin: https://random.example
OPTIONS /items #h=access-control-allow-origin,access-control-allow-methods,access-control-allow-headers
Origin: https://random.example
Access-Control-Request-Method: DELETE
Access-Control-Request-Headers: authorization,content-type
```

**42.** Що поверне сервер? Origin за регулярним виразом.

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

@Controller("orders")
class OrdersController {
  @Get()
  list() {
    return [];
  }
}

@Module({ controllers: [OrdersController] })
class AppModule {}

const app = await NestFactory.create(AppModule);
app.enableCors({ origin: /^https:\/\/([a-z0-9-]+\.)?shop\.example$/, credentials: true, exposedHeaders: ["X-Total-Count"], maxAge: 600 });
await app.listen(3000);
```

```http
GET /orders #h=access-control-allow-origin,access-control-expose-headers
Origin: https://admin.shop.example
GET /orders #h=access-control-allow-origin
Origin: https://shop.example.evil.com
OPTIONS /orders #h=access-control-allow-origin,access-control-max-age
Origin: https://shop.example
Access-Control-Request-Method: POST
```

**43.** Що поверне сервер? Заголовки з `helmet` і без нього.

```ts
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import helmet from "helmet";

@Controller()
class AppController {
  @Get("status")
  status() {
    return { ok: true };
  }
}

@Module({ controllers: [AppController] })
class AppModule {}

for (const secure of [false, true]) {
  const app = await NestFactory.create(AppModule);
  if (secure) {
    app.use(helmet());
  }
  await app.listen(3000);
}
```

```http
GET /status #h=x-powered-by,x-content-type-options,strict-transport-security,x-frame-options,referrer-policy
```

**44.** Напишіть guard `WebhookSignatureGuard` для `POST /webhooks/payments`: підпис у заголовку `Webhook-Signature` — HMAC-SHA256 (hex) рядка `${timestamp}.${rawBody}`, час — у `Webhook-Timestamp` (секунди); запит старший за 300 с — 401 `"Stale webhook"`, неправильний підпис — 401 `"Invalid signature"`. Обробник ідемпотентний за полем `id` тіла: повтор повертає `{ duplicate: true }`. Перевірте програмою: правильний запит, його повтор, підроблене тіло, застарілий час.

**45.** Напишіть `GET /export/orders.csv`, що віддає CSV потоком з async-генератора: рядок заголовків, потім по рядку на замовлення з «бази» (функція `async function* fetchOrders()`, що віддає порціями по 2); `Content-Type: text/csv`, `Content-Disposition` з назвою файлу; коми й лапки в назвах товарів екрануються за правилами CSV.

**46.** Напишіть SSE-маршрут `GET /jobs/:id/progress`, що надсилає події `progress` з полем `percent` (0, 50, 100), а в кінці — подію `done` з `{ url }` і завершується. Невідомий `id` — 404 до початку потоку. Коли потік закінчився (чи клієнт пішов), надрукуйте `job <id>: stream closed`.

**47.** Напишіть власний `FileValidator` `AllowedExtensionsValidator`, що пропускає лише файли з розширеннями зі списку (без урахування регістру), і використайте його разом з `MaxFileSizeValidator` у `POST /avatars`. Перевірте програмою чотири файли: `me.PNG` (малий), `me.exe`, `me.png.exe`, великий `big.jpg`.

**48.** Чому суворий CORS не захищає застосунок із сесією в куці від CSRF, і що захищає?

**49.** Чим відрізняються Express і Fastify у темах цієї нотатки, і на що зважати при переході з одного на інший?

**50.** Який мінімальний набір обмежень потрібен публічному API, що приймає завантаження файлів і JSON, щоб один клієнт не міг його покласти?

### Відповіді

1. Результат:

   ```text
   GET /v1/products
   → 200 list for v1 and v2
   GET /v2/products
   → 200 list for v1 and v2
   GET /v1/products/search
   → 404 {"message":"Cannot GET /v1/products/search","error":"Not Found","statusCode":404}
   GET /v2/products/search
   → 200 search only in v2
   GET /products
   → 404 {"message":"Cannot GET /products","error":"Not Found","statusCode":404}
   ```
   Масив версій на контролері реєструє ті самі маршрути під кількома версіями. `@Version()` на методі перекриває версію контролера, тож пошук існує лише в другій. Шлях без версії — 404: версіоновані маршрути з URI-версіонуванням доступні лише з `vN`.

2. Результат:

   ```text
   GET /api/v1/cats
   → 404 {"message":"Cannot GET /api/v1/cats","error":"Not Found","statusCode":404}
   GET /api/v1/v1/cats
   → 200 cats
   GET /health
   → 404 [HTML] Cannot GET /health
   GET /v1/health
   → 200 ok
   ```
   Версія з `enableVersioning` додається **після** префікса, тож префікс `api/v1` дає `/api/v1/v1/cats`. Префікс — для назви API, версію додає версіонування. `defaultVersion: "1"` надає версію всім маршрутам без власної, зокрема виключеному з префікса `health`: він доступний за `/v1/health`, а не `/health`.

3. Результат:

   ```text
   GET /cats
   X-API-Version: 2
   → 200 neutral
   GET /cats
   → 200 neutral
   ```
   З версією в заголовку обидва контролери мають той самий шлях `/cats`, і Express перевіряє маршрути в порядку реєстрації. Нейтральний маршрут приймає будь-яку версію, тож перехоплює і запити до v2. Нейтральні контролери ставлять у `controllers` після версіонованих (або в модуль, імпортований пізніше).

4. Результат:

   ```text
   GET /cats
   → 200 v1
   GET /cats
   X-API-Version: 2
   → 200 v2
   GET /cats
   X-API-Version: 9
   → 404 {"message":"Cannot GET /cats","error":"Not Found","statusCode":404}
   ```
   `defaultVersion` діє на маршрути, а не на запити, тож старих клієнтів, що не надсилають версію, обслуговує `extractor`: він сам вирішує, яку версію має запит. Невідома версія все одно — 404, а не «найновіша»: клієнт, що попросив v9, має дізнатися, що її немає.

5. Результат:

   ```text
   GET /v1/cats
   → 200 cats
   GET /v2/cats
   ▶ beta middleware /v2/cats
   → 200 cats
   ```
   З URI-версіонуванням кожна версія має власний шлях, тож `version` у `forRoutes` прив'язує middleware до однієї з них. З версією в заголовку чи `Accept` шлях спільний, і такий middleware виконувався б для всіх версій — тоді логіку для однієї версії ставлять у guard чи interceptor на її контролері ([middleware.md](middleware.md)).

6. Результат:

   ```text
   GET /api/orders
   → 200 []
   GET /api/nothing
   → 404 {"message":"Cannot GET /api/nothing","error":"Not Found","statusCode":404}
   POST /health
   → 404 {"message":"Cannot POST /health","error":"Not Found","statusCode":404}
   GET /orders
   → 404 [HTML] Cannot GET /orders
   ```
   Запити під префіксом і на виключені шляхи потрапляють у Nest, тож відповідь 404 — звичайний JSON фільтра винятків. А запит, що не належить ні префіксу, ні виключенням, Express обробляє сам, до Nest, і віддає HTML-сторінку. Fastify передає Nest усі запити ([exception-filters.md](exception-filters.md)).

7. Результат:

   ```text
   GET /invoices
   Accept: application/json;version=1
   → 200 [{"id":1,"total":49.9}]
   GET /invoices
   Accept: application/json;version=2
   → 200 [{"id":1,"total":"49.90","currency":"UAH"}]
   GET /invoices
   Accept: application/json;v=2
   → 404 {"message":"Cannot GET /invoices","error":"Not Found","statusCode":404}
   ```
   `key` — це префікс разом із роздільником, і він має точно збігатися з тим, що надсилає клієнт: `v=2` при `key: "version="` не розпізнано, і запит без версії — 404. Тут друга версія змінила тип `total` з числа на рядок — саме така зміна і потребує нової версії.

8. Результат:

   ```text
   GET /v1/users
   → 200 v1 list
   GET /v2/users
   → 200 v2 list
   GET /v1/users/count
   → 200 3
   GET /v2/users/count
   → 200 3
   GET /users/count
   → 404 {"message":"Cannot GET /users/count","error":"Not Found","statusCode":404}
   ```
   Два методи з однаковим шляхом розрізняє лише версія. `defaultVersion` може бути масивом: маршрут без власної версії (`count`) реєструється під кожною з них, тож новий метод не треба вручну додавати до всіх версій.

9. Спершу — повідомити машинно і по-людськи: стандартні заголовки `Deprecation` (з датою оголошення) і `Sunset` (дата вимкнення, RFC 8594) на всіх відповідях старої версії — їх зручно ставити interceptor'ом на контролерах v1 або middleware з `forRoutes({ path, version })`; посилання на інструкцію міграції в `Link`; позначка `deprecated` в OpenAPI ([openapi.md](openapi.md)); лист власникам ключів API. Потім — вимірювати: лічильник запитів до v1 за клієнтом (ключ, User-Agent, версія мобільного застосунку), щоб знати, хто ще не мігрував. Вимикати поступово: короткі «вікна вимкнення» (brownout), коли v1 тимчасово відповідає 410 Gone, щоб забуті інтеграції помітили проблему, доки її ще можна виправити. Після дати `Sunset` маршрути v1 відповідають 410 з посиланням на міграцію, а не 404. Код v1 видаляють лише тоді, коли трафік до нього нульовий.

10. URI (`/v2/orders`) — найпростіше для всіх: версію видно в посиланні, логах, кеші CDN і документації; можна відкрити в браузері й перевірити curl'ом; проксі та кеші розрізняють версії без налаштувань. Мінус — «той самий ресурс» має різні URL, а посилання між ресурсами треба генерувати з правильною версією. Власний заголовок (`X-API-Version`) тримає URL стабільними, але версію не видно в посиланні, кеші мають враховувати заголовок (`Vary: X-API-Version`), а забутий заголовок дає 404 чи стару версію. `Accept` з параметром — «найправильніший» з погляду HTTP (версія — це представлення ресурсу), але найменш зручний для людей і інструментів. Для публічного API з багатьма різними клієнтами зазвичай обирають URI; заголовок — для внутрішніх API, де клієнти контрольовані. Важливіше за механізм — дисципліна: нові версії лише для ламаючих змін, підтримка старої з датою вимкнення.

11. Результат:

   ```text
   GET /lang
   Cookie: lang=uk; lang=en
   → 200 uk
   GET /all
   Cookie: lang=uk; lang=en; note=a%3Bb
   → 200 {"lang":"uk","note":"a;b"}
   GET /lang
   → 200 default
   ```
   Якщо назва повторюється, перемагає перша: браузер надсилає першою куку з найконкретнішим `path`. Значення декодуються (`%3B` → `;`). Відсутня кука — `undefined`, а не порожній рядок.

12. Результат:

   ```text
   GET /cookies/express-style
   → 200 set
     set-cookie: promo=spring; Path=/; Max-Age=7200000
   GET /cookies/fractional
   → 500 {"statusCode":500,"message":"Internal server error"}
   GET /cookies/cross-site
   → 500 {"statusCode":500,"message":"Internal server error"}
   GET /cookies/value
   → 200 set
     set-cookie: note=a%3Bb%20c; Path=/; HttpOnly
   [Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [ExceptionsHandler] TypeError: Invalid maxAge for cookie "promo": expected an integer number of seconds
   [Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [ExceptionsHandler] TypeError: Invalid options for cookie "widget": "sameSite: 'none'" requires "secure: true"
   ```
   `maxAge` — ціле число секунд. Значення в мілісекундах, перенесене з `res.cookie()` Express, ціле, тож проходить мовчки: замість двох годин кука житиме 83 дні. Дробове значення відхиляється. `sameSite: "none"` без `secure` браузер мовчки відкинув би, тож Nest кидає помилку одразу. Обидві помилки — `TypeError`, не HTTP-винятки, тому 500. А значення ніколи не відхиляється: його кодують, тож `;` і пробіл не можуть додати атрибутів.

13. Результат:

   ```text
   ▶ issued with old: 42
   ▶ new + old: 42
   ▶ new only: anonymous
   ▶ tampered: anonymous
   ```
   Масив секретів дозволяє міняти секрет без масового виходу користувачів: новий стоїть першим і підписує нові кукі, старий лише перевіряє видані раніше. Прибрати старий можна, коли минув найдовший `maxAge`. Підроблене значення (`43` з підписом від `42`) не проходить і стає `undefined`.

14. Результат:

   ```text
   GET /me
   → 500 {"statusCode":500,"message":"Internal server error"}
   GET /me
   Cookie: uid=s%3A42.abc
   → 500 {"statusCode":500,"message":"Internal server error"}
   GET /login
   → 500 {"statusCode":500,"message":"Internal server error"}
   [Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [ExceptionsHandler] Error: Cannot read signed cookies: no cookie secret is configured. Pass "cookies: { secret }" to NestFactory.create().
   [Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [ExceptionsHandler] Error: Cannot read signed cookies: no cookie secret is configured. Pass "cookies: { secret }" to NestFactory.create().
   [Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [ExceptionsHandler] Error: Cannot sign cookie "uid": no cookie secret is configured. Pass "cookies: { secret }" to NestFactory.create().
   ```
   Без секрету Nest не вдає, що підписаних кук немає, а падає з 500 і зрозумілим повідомленням у лозі. Інакше всі користувачі тихо ставали б анонімними, і причину шукали б годинами. Зверніть увагу: перший запит теж 500, хоча куки немає — параметр `@SignedCookies` резолвиться для кожного запиту.

15. Результат:

   ```text
   GET /account/remember
   → 200 remembered
     set-cookie: tab=billing; Path=/account
   GET /account/forget
   → 200 forgotten
     set-cookie: tab=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT
   GET /account/forget-properly
   → 200 forgotten
     set-cookie: tab=; Path=/account; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT
   ```
   Браузер ідентифікує куку за назвою **разом** з `path` і `domain`. `clearCookie("tab")` видаляє куку з `Path=/`, а кука з `Path=/account` лишається — користувач «вийшов», а значення живе. Тому `path` і `domain` передають однаково в `setCookie` і `clearCookie`, найпростіше — з однієї константи опцій.

16. Результат:

   ```text
   POST /forms/json {"qty":2,"gift":true}
   → 201 {"type":"object","body":{"qty":2,"gift":true}}
   POST /forms/text
   Content-Type: text/plain
   → 201 {"type":"undefined"}
   ```
   За замовчуванням зареєстровано парсери `json` і `urlencoded`, тож JSON розібрано з типами. Для `text/plain` парсера немає, і `@Body()` — `undefined`, без помилки; обробник, що чекав рядок, отримає `undefined`. Потрібний парсер додають явно: `app.useBodyParser("text")`.

17. Результат:

   ```text
   POST /raw {"amount": 10.50}
   → 200 {"raw":null,"parsed":{"amount":10.5}}
   POST /raw {"amount": 10.50}
   → 200 {"raw":"{\"amount\": 10.50}","parsed":{"amount":10.5}}
   ```
   `rawBody` за замовчуванням вимкнено, бо зберігати кожне тіло двічі — зайва пам'ять. Порівняйте `raw` і `parsed`: число `10.50` після розбору стало `10.5`, а пробіл зник — підпис, обчислений відправником над сирими байтами, з розібраним тілом не збігся б.

18. Результат:

   ```text
   POST /notes {"text":"short note"}
   → 201 {"length":10}
   POST /notes {"text":"a note that is definitely longer than one hundred bytes, because it keeps going and going and going"}
   → 413 {"statusCode":413,"message":"request entity too large"}
   ```
   Тіло, більше за ліміт, парсер відхиляє з 413 ще до Nest — обробник, pipes і guard'и не виконуються, і пам'ять не витрачається на розбір. Ліміт за замовчуванням в Express — 100 KB; для маршрутів, що справді приймають великі документи, його піднімають, а не вимикають.

19. Результат:

   ```text
   POST /signup name=Ann&age=30&tags=a&tags=b&addr[city]=Kyiv&agree=on
   Content-Type: application/x-www-form-urlencoded
   → 201 {"name":"Ann","age":"30","tags":["a","b"],"addr":{"city":"Kyiv"},"agree":"on"}
   ```
   Звичайна HTML-форма надсилає тіло як рядок запиту. Парсер Nest розбирає його розширено: повторювані ключі стають масивами, а `addr[city]` — вкладеним об'єктом. Усі значення — рядки (`"30"`, чекбокс — `"on"`), тож DTO з `ValidationPipe({ transform: true })` і перетвореннями тут обов'язкові ([pipes-and-validation.md](pipes-and-validation.md)).

20. Підпис доводить, що запит склав власник секрету, але не те, що він **новий** і **перший**. Без перевірки часу зловмисник, що перехопив один справжній запит (з логів проксі, з дампу трафіку), може повторювати його будь-коли — підпис лишається дійсним. Тому відправник підписує й час (`timestamp` входить у підписані дані), а одержувач відхиляє запити, старші за кілька хвилин. Ідентифікатор події потрібен через чесні повтори: провайдер повторює доставку при таймауті чи 5xx, навіть якщо перша спроба насправді оброблена, тож той самий вебхук може прийти двічі чи паралельно з двох інстансів. Його `id` записують в таблицю оброблених подій з унікальним ключем у тій самій транзакції, що й зміну даних: повтор порушить унікальність і нічого не змінить. Обидві перевірки й робить `@nestjs/webhooks` (`processInTransaction`), а вручну їх легко забути.

21. Результат:

   ```text
   ▶ 4 201 4
   ▶ 5 400 {"message":"Validation failed (current file size is 5, expected size is less than 5)","error":"Bad Request","statusCode":400}
   ```
   `maxSize` — строга верхня межа: файл має бути **менший** за неї, тож рівно 5 байтів не проходить. Для «до 5 МБ включно» пишуть `5 * 1024 * 1024 + 1` або просто вважають межу виключною в описі API.

22. Результат:

   ```text
   ▶ 201 {"attached":null}
   ▶ 201 {"attached":"small.txt"}
   ▶ 422 {"message":"Validation failed (current file size is 200, expected size is less than 100)","error":"Unprocessable Entity","statusCode":422}
   ```
   Будівник створює ті самі валідатори, що й `ParseFilePipe`, з коротшим записом. `fileIsRequired: false` пропускає запит без файлу (параметр — `undefined`), а `errorHttpStatusCode` змінює статус відмови — 422 часто точніше описує «файл є, але не підходить», ніж 400.

23. Результат:

   ```text
   ▶ jpeg without type 201 {"clientSaid":"application/octet-stream"}
   ▶ script as jpeg 400 {"message":"Validation failed (file type could not be detected from its content; expected type is /^image\\/(png|jpeg)$/)","error":"Bad Request","statusCode":400}
   ```
   `FileTypeValidator` визначає тип за сигнатурою вмісту (перші байти JPEG — `FF D8 FF`), тож справжнє фото проходить, хоча клієнт назвав його `application/octet-stream`, а скрипт з заголовком `image/jpeg` і розширенням `.jpg` — ні. `file.mimetype` і `originalname` — дані клієнта, їм не довіряють.

24. Результат:

   ```text
   ▶ /contact 201 {"name":"Ann","age":"30"}
   ▶ /contact 400 {"message":"Unexpected file field - cv","error":"Bad Request","statusCode":400}
   ▶ /plain 201 {"body":null}
   ```
   `multipart/form-data` не розбирає жоден вбудований парсер тіла: без interceptor'а Multer `@Body()` порожнє. `NoFilesInterceptor` розбирає текстові поля і відхиляє будь-який файл. Усі значення форми — рядки (`"30"`), тож для чисел потрібні pipes чи `ValidationPipe` з перетворенням ([pipes-and-validation.md](pipes-and-validation.md)).

25. Результат:

   ```text
   GET /reports/latest
   → 200 %PDF-1.7 ...
     content-type: application/pdf
     content-disposition: inline; filename="latest.pdf"
   GET /reports/archived
   → 404 Report not found
   ```
   Серіалізатор пропускає `StreamableFile` без змін, тож interceptor на контролері файлам не шкодить. `inline` проти `attachment` у `Content-Disposition` — показати у вкладці чи завантажити. Помилку потоку замість стандартного 400 перетворено на 404; перевірка `headersSent` потрібна, бо після першого байта статус змінити вже неможливо.

26. Результат:

   ```text
   ▶ 201 {"cover":["cover.jpg"],"photos":["1.jpg","2.jpg"]}
   ▶ 201 {"cover":[],"photos":["1.jpg"]}
   ▶ 400 {"message":"Unexpected file field - cover","error":"Bad Request","statusCode":400}
   ```
   `FileFieldsInterceptor` повертає об'єкт масивів за назвою поля, а поле без файлів у ньому відсутнє (звідси `?.`). Перевищення `maxCount` — 400 «Unexpected file field», як і для невідомого поля: у документації API варто прямо описати обмеження, бо повідомлення само по собі вводить в оману.

27. Результат:

   ```text
   ▶ /docs 413 {"message":"File too large","error":"Payload Too Large","statusCode":413}
   ▶ /docs/large 201 {"size":16}
   ```
   `MulterModule.register()` задає опції за замовчуванням для interceptor'ів модуля, тож забутий ліміт на окремому маршруті не залишає його без обмежень. Опції, передані в сам interceptor, мають перевагу — так окремий маршрут дозволяє більші файли.

28. Не на локальному диску інстансу: контейнер перезапускається, інстансів кілька, і файл, завантажений на один, недоступний іншому. Файли — в об'єктне сховище (S3, GCS, R2), у базі — лише метадані (ключ, розмір, тип, власник, контрольна сума). Для великих файлів найкраще, щоб байти взагалі не йшли через Nest: сервер перевіряє права і видає **presigned URL** з обмеженням розміру й типу, клієнт завантажує напряму в сховище, а сервер підтверджує завантаження (подія сховища чи окремий запит) і перевіряє фактичний вміст. Якщо файл таки йде через Nest — потоком у сховище, не в пам'ять (`limits`, `storage`, потокові interceptor'и на Fastify). Ключ у сховищі — згенерований, не `originalname`; віддавати — через короткоживучі підписані посилання, з `Content-Disposition: attachment` для типів, які браузер міг би виконати (HTML, SVG), або з окремого домену. Для зображень — перекодування (знімає EXIF з геолокацією і вбудовані сюрпризи), для документів — антивірусна перевірка в черзі.

29. Результат:

   ```text
   GET /files/1
   → 200 plain
     content-disposition: attachment; filename="report.txt"; filename*=UTF-8''report.txt
   GET /files/2
   → 200 unicode
     content-disposition: attachment; filename="____ __ _______.txt"; filename*=UTF-8''%D0%B7%D0%B2%D1%96%D1%82%20%D0%B7%D0%B0%20%D0%BA%D0%B2%D1%96%D1%82%D0%B5%D0%BD%D1%8C.txt
   ```
   Заголовок HTTP — лише ASCII, тож кирилиця в `filename="..."` ламає заголовок або відображається кракозябрами. Стандартний спосіб — два параметри: `filename` з ASCII-заміною для старих клієнтів і `filename*=UTF-8''...` з percent-кодуванням, який сучасні браузери обирають першим. Лапки й зворотні слеші прибирають, щоб назва з даних не змінила структуру заголовка.

30. Результат:

   ```text
   GET /downloads/terms.txt
   → 200 Terms of service v3
     content-length: 20
   GET /downloads/..%2Fpackage.json
   → 404 {"message":"Not Found","statusCode":404}
   GET /downloads/missing.txt
   → 404 {"message":"Not Found","statusCode":404}
   ```
   Для потоку довжина невідома, тож `length` передають самі — тоді клієнт бачить прогрес завантаження. `basename()` відрізає будь-який шлях з параметра: `../package.json` перетворюється на `package.json` у каталозі `storage`, якого там немає, — 404 замість читання файлу поза каталогом. Існування перевіряють до створення потоку, щоб відповісти 404, а не загальною помилкою потоку.

31. Результат:

   ```text
   GET /export/users.csv
   → 200 id,name
   1,Ann
   2,Bob
     content-type: text/csv; charset=utf-8
     content-disposition: attachment; filename="users.csv"
   POST /export/start
   → 201 started
   POST /export/start-ok
   → 200 started
   ```
   `@Header()` має перевагу над типом, який Nest вивів би з першого шматка (рядок → `text/plain`), а `charset=utf-8` Express додає сам. Потокові обробники поводяться як звичайні щодо статусу: `POST` за замовчуванням — 201, і `@HttpCode` його змінює.

32. Результат:

   ```text
   GET /stream/gaps
   → 200 ab
     content-type: application/x-ndjson
   GET /stream/bigint
   → 500 {"statusCode":500,"message":"Internal server error"}
   [Nest] 12345  - 12/05/2026, 10:00:00 AM   ERROR [ExceptionsHandler] TypeError: Do not know how to serialize a BigInt
   ```
   `undefined` нічого не відправляє, але як перший шматок усе одно визначив `Content-Type`: «не рядок і не байти» — NDJSON, хоча далі йдуть рядки. Перший шматок має бути показовим, або тип задають `@Header()`. `BigInt` не серіалізується в JSON — потік падає; оскільки це перший шматок, заголовки ще не пішли, і клієнт отримує звичайний 500.

33. Результат:

   ```text
   ▶ interceptor done in < 100 ms
   ▶ "part 1\npart 2\n" client got it in >= 200 ms
   ```
   Для interceptor'а потік — одне значення (сам генератор), яке з'являється ще до першого шматка. Тож він «завершується» одразу, хоча клієнт отримує відповідь через 200 мс: таймаути, логування тривалості й метрики в interceptor'ах потоків не міряють. Для потоків тривалість рахують у самому генераторі (`finally`) чи в middleware за подією `finish` відповіді ([interceptors.md](interceptors.md)).

34. Результат:

   ```text
   ▶ /live/generator first chunk: 0
   ▶ generator: finally
   ▶ /live/stream first chunk: 0
   ▶ stream: cancel
   ```
   Nest помічає відключення клієнта і зупиняє джерело: у генератора викликає `return()`, тож виконується його `finally`; у `ReadableStream` — `cancel()`. Саме там звільняють ресурси — закривають курсор бази, скасовують запит до LLM, — інакше нескінченний потік працював би для нікого.

35. Результат:

   ```text
   GET /feed
   → 200 
   id: evt-7
   retry: 5000
   data: hello
   
   : keep-alive
   
   event: price
   id: 1
   data: {"price":42}
   
   ```
   Кожна подія — блок рядків `поле: значення`, розділений порожнім рядком. `retry` каже `EventSource`, через скільки мілісекунд перепідключатися; `id` повертається серверу в `Last-Event-ID` після обриву, щоб продовжити з того місця; коментар (рядок з `:`) клієнт ігнорує — це «пульс», що не дає проксі закрити тихе з'єднання. Подія без явного `id` отримує номер з лічильника Nest.

36. Результат:

   ```text
   GET /prices
   → 200 
   id: 1
   data: {"price":41}
   
   event: error
   id: 2
   data: Internal server error
   
   ```
   Заголовки SSE вже відправлено з першою подією, тож статус змінити неможливо; Nest надсилає подію `error` з узагальненим повідомленням (деталі — внутрішні, вони не йдуть клієнту) і закриває потік. Браузерний `EventSource` після обриву перепідключиться сам, тому про постійну помилку клієнту краще повідомити власною подією з типом, на який він закриє з'єднання.

37. Результат:

   ```text
   GET /plain
   → 200 {"signal":"undefined"}
   GET /ready
   → 200 
   id: 1
   data: {"aborted":false}
   
   ```
   Сигнал існує лише для `@Sse()`-маршрутів. SSE-обробник може бути асинхронним — підготувати ресурс (сесію, курсор) перед потоком, — і саме для цього проміжку потрібен сигнал: якщо клієнт пішов, поки йшла підготовка, `Observable` ніхто не підпише, і його teardown не виконається; перевірка `signal.aborted` перед поверненням дозволяє звільнити ресурс самому.

38. Результат:

   ```text
   GET /exports/1/ann
   → 200 {"row":1}
   {"row":2}
   GET /exports/1/bob
   → 403 {"message":"Not your export","error":"Forbidden","statusCode":403}
   ```
   Генератор починає виконуватися, лише коли Nest просить перший шматок, але заголовки чекають на нього — тож виняток до першого `yield` проходить фільтри й дає звичайний 403. Тому всі перевірки (права, існування) роблять **до** першого `yield`: після нього помилка вже може лише обірвати з'єднання.

39. Результат:

   ```text
   GET /rates
   → 203 {"usd":41.2}
     x-source: bank
     cache-control: max-age=60
     content-type: application/json; charset=utf-8
   ```
   `Response` — готова повна відповідь, тож Nest передає клієнту її статус, заголовки й тіло потоком, не буферизуючи. Так роблять тонкий проксі до іншого API чи LLM. Заголовки, що описують з'єднання й кодування (`Content-Encoding`, `Content-Length`), Nest з відповіді `fetch` прибирає, бо `fetch` уже розпакував тіло. Але все інше — включно з `cache-control` чи службовими заголовками — піде клієнту як є, тож для зовнішніх сервісів відповідь краще будувати самому.

40. Опитування (`GET /orders/42` раз на N секунд) — найпростіше і працює всюди, але дає затримку до N секунд і навантаження, пропорційне кількості клієнтів, навіть коли нічого не змінюється. SSE — один довгий HTTP-запит, сервер шле події, браузер сам перепідключається і продовжує з `Last-Event-ID`; працює з кукою сесії, через HTTP/2 і більшість проксі; односпрямований — для «сервер повідомляє» ідеальний. WebSocket — двосторонній канал зі своїм протоколом поверх HTTP Upgrade; потрібен, коли клієнт теж часто надсилає (чат, спільне редагування, ігри), але потребує власної автентифікації, перепідключення і підтримки проксі ([websockets.md](websockets.md)). З кількома інстансами подія «замовлення відправлено» може виникнути на інстансі A, а SSE-з'єднання клієнта — на B, тож потрібна шина: Redis pub/sub, NATS чи черга, на яку підписані всі інстанси й розсилають події своїм клієнтам. Для відновлення після обриву події з `id` зберігають (Redis Streams, таблиця), щоб віддати пропущені з `Last-Event-ID`. Балансувальник має тримати довгі з'єднання (таймаути простою, коментарі-пульс від сервера).

41. Результат:

   ```text
   GET /items
   Origin: https://random.example
   → 200 [1,2]
     access-control-allow-origin: *
   OPTIONS /items
   Origin: https://random.example
   Access-Control-Request-Method: DELETE
   Access-Control-Request-Headers: authorization,content-type
   → 204
     access-control-allow-origin: *
     access-control-allow-methods: GET,HEAD,PUT,PATCH,POST,DELETE
     access-control-allow-headers: authorization,content-type
   ```
   `cors: true` дозволяє будь-який origin через `*` і віддзеркалює запитані заголовки — будь-який сайт може викликати API з браузера відвідувача. Кук і заголовка `Authorization` браузер з `*` не надішле (немає `Allow-Credentials`), тож це прийнятно лише для справді публічних даних. Але запит іде з мережі відвідувача — сервіси, що довіряють IP (внутрішня мережа), так стають доступними будь-якому сайту.

42. Результат:

   ```text
   GET /orders
   Origin: https://admin.shop.example
   → 200 []
     access-control-allow-origin: https://admin.shop.example
     access-control-expose-headers: X-Total-Count
   GET /orders
   Origin: https://shop.example.evil.com
   → 200 []
   OPTIONS /orders
   Origin: https://shop.example
   Access-Control-Request-Method: POST
   → 204
     access-control-allow-origin: https://shop.example
     access-control-max-age: 600
   ```
   Регулярний вираз дозволяє піддомени, але мусить мати `^` і `$`: без `$` пройшов би `shop.example.evil.com` — домен зловмисника. `exposedHeaders` дає скрипту прочитати власні заголовки відповіді (без нього `X-Total-Count` для пагінації невидимий), а `maxAge` дозволяє браузеру кешувати preflight на 10 хвилин замість `OPTIONS` перед кожним запитом.

43. Результат:

   ```text
   GET /status
   → 200 {"ok":true}
     x-powered-by: Express
   GET /status
   → 200 {"ok":true}
     x-content-type-options: nosniff
     strict-transport-security: max-age=31536000; includeSubDomains
     x-frame-options: SAMEORIGIN
     referrer-policy: no-referrer
   ```
   Express за замовчуванням рекламує себе в `X-Powered-By`, і більше нічого не ставить. `helmet` прибирає цей заголовок і додає захисні: `nosniff` (браузер не вгадує тип вмісту), HSTS (лише HTTPS надалі), заборону вбудовування в чужі фрейми, політику `Referer`, а також `Content-Security-Policy`, яку для сторінок з власними скриптами (Swagger UI) доводиться налаштовувати.

44. Один з розв'язків:

   ```ts
   import { CanActivate, Controller, ExecutionContext, Injectable, HttpCode, Module, Post, Body, UnauthorizedException, UseGuards, type RawBodyRequest } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import type { Request } from "express";
   import { createHmac, timingSafeEqual } from "node:crypto";
   
   const SECRET = "whsec_demo";
   const TOLERANCE_SECONDS = 300;
   const sign = (timestamp: string, body: Buffer | string) => createHmac("sha256", SECRET).update(`${timestamp}.${body}`).digest("hex");
   
   @Injectable()
   class WebhookSignatureGuard implements CanActivate {
     canActivate(context: ExecutionContext) {
       const req = context.switchToHttp().getRequest<RawBodyRequest<Request>>();
       const timestamp = req.header("webhook-timestamp") ?? "";
       const signature = Buffer.from(req.header("webhook-signature") ?? "");
       const age = Math.abs(Date.now() / 1000 - Number(timestamp));
       if (!Number.isFinite(age) || age > TOLERANCE_SECONDS) {
         throw new UnauthorizedException("Stale webhook");
       }
       const expected = Buffer.from(sign(timestamp, req.rawBody!));
       if (expected.length !== signature.length || !timingSafeEqual(expected, signature)) {
         throw new UnauthorizedException("Invalid signature");
       }
       return true;
     }
   }
   
   const processed = new Set<string>();
   
   @Controller("webhooks")
   class WebhooksController {
     @Post("payments")
     @HttpCode(200)
     @UseGuards(WebhookSignatureGuard)
     receive(@Body() event: { id: string; type: string }) {
       if (processed.has(event.id)) {
         return { duplicate: true };
       }
       processed.add(event.id);
       return { processed: event.type };
     }
   }
   
   @Module({ controllers: [WebhooksController] })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule, { logger: false, rawBody: true });
   await app.listen(0);
   const url = `${await app.getUrl()}/webhooks/payments`;
   const deliver = async (label: string, body: string, timestamp: number, signedBody = body) => {
     const ts = String(timestamp);
     const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", "webhook-timestamp": ts, "webhook-signature": sign(ts, signedBody) }, body });
     console.log(label, res.status, await res.text());
   };
   const now = Math.floor(Date.now() / 1000);
   const body = '{"id":"evt_1","type":"payment.succeeded"}';
   await deliver("valid", body, now);
   await deliver("retry", body, now);
   await deliver("tampered", body.replace("succeeded", "refunded"), now, body);
   await deliver("stale", body, now - 3600);
   await app.close();
   ```

45. Один з розв'язків:

   ```ts
   import { Controller, Get, Header, Module } from "@nestjs/common";
   
   interface Order {
     id: number;
     product: string;
     totalCents: number;
   }
   
   const rows: Order[] = [
     { id: 1, product: "Dog bed", totalCents: 4990 },
     { id: 2, product: 'Bowl "XL", steel', totalCents: 1200 },
     { id: 3, product: "Leash", totalCents: 1299 },
   ];
   
   async function* fetchOrders(batchSize = 2) {
     for (let i = 0; i < rows.length; i += batchSize) {
       await new Promise((resolve) => setTimeout(resolve, 5));
       yield rows.slice(i, i + batchSize);
     }
   }
   
   const csvCell = (value: string | number) => {
     const text = String(value);
     return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
   };
   
   @Controller("export")
   class ExportController {
     @Get("orders.csv")
     @Header("Content-Type", "text/csv")
     @Header("Content-Disposition", 'attachment; filename="orders.csv"')
     async *orders() {
       yield "id,product,total\n";
       for await (const batch of fetchOrders()) {
         yield batch.map((o) => [o.id, o.product, (o.totalCents / 100).toFixed(2)].map(csvCell).join(",") + "\n").join("");
       }
     }
   }
   
   @Module({ controllers: [ExportController] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /export/orders.csv
   → 200 id,product,total
   1,Dog bed,49.90
   2,"Bowl ""XL"", steel",12.00
   3,Leash,12.99
   ```

46. Один з розв'язків:

   ```ts
   import { Controller, MessageEvent, Module, NotFoundException, Param, Sse } from "@nestjs/common";
   import { concat, finalize, interval, map, Observable, of, take } from "rxjs";
   
   const jobs: Record<string, { file: string }> = { "7": { file: "report-7.pdf" } };
   
   @Controller("jobs")
   class JobsController {
     @Sse(":id/progress")
     progress(@Param("id") id: string): Observable<MessageEvent> {
       const job = jobs[id];
       if (!job) {
         throw new NotFoundException(`Job ${id} not found`);
       }
       const steps = interval(10).pipe(
         take(3),
         map((i): MessageEvent => ({ type: "progress", data: { percent: i * 50 } })),
       );
       const done: MessageEvent = { type: "done", data: { url: `/files/${job.file}` } };
       return concat(steps, of(done)).pipe(finalize(() => console.log(`job ${id}: stream closed`)));
     }
   }
   
   @Module({ controllers: [JobsController] })
   class AppModule {}
   ```

   Перевірка:

   ```text
   GET /jobs/7/progress
   ▶ job 7: stream closed
   → 200 
   event: progress
   id: 1
   data: {"percent":0}
   
   event: progress
   id: 2
   data: {"percent":50}
   
   event: progress
   id: 3
   data: {"percent":100}
   
   event: done
   id: 4
   data: {"url":"/files/report-7.pdf"}
   
   GET /jobs/8/progress
   → 404 {"message":"Job 8 not found","error":"Not Found","statusCode":404}
   ```

47. Один з розв'язків:

   ```ts
   import { Controller, FileValidator, MaxFileSizeValidator, Module, ParseFilePipe, Post, UploadedFile, UseInterceptors } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { FileInterceptor } from "@nestjs/platform-express";
   import { extname } from "node:path";
   
   class AllowedExtensionsValidator extends FileValidator<{ extensions: string[] }> {
     isValid(file?: Express.Multer.File) {
       return !!file && this.validationOptions.extensions.includes(extname(file.originalname).toLowerCase());
     }
   
     buildErrorMessage(file: Express.Multer.File) {
       return `Extension ${extname(file.originalname) || "(none)"} is not allowed; allowed: ${this.validationOptions.extensions.join(", ")}`;
     }
   }
   
   @Controller("avatars")
   class AvatarsController {
     @Post()
     @UseInterceptors(FileInterceptor("file", { limits: { fileSize: 1024 * 1024 } }))
     upload(@UploadedFile(new ParseFilePipe({ validators: [new AllowedExtensionsValidator({ extensions: [".png", ".jpg", ".jpeg"] }), new MaxFileSizeValidator({ maxSize: 100 })] })) file: Express.Multer.File) {
       return { accepted: file.originalname };
     }
   }
   
   @Module({ controllers: [AvatarsController] })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule, { logger: false });
   await app.listen(0);
   const url = `${await app.getUrl()}/avatars`;
   for (const [name, size] of [["me.PNG", 10], ["me.exe", 10], ["me.png.exe", 10], ["big.jpg", 500]] as const) {
     const form = new FormData();
     form.append("file", new Blob([new Uint8Array(size)]), name);
     const res = await fetch(url, { method: "POST", body: form });
     const body = await res.json();
     console.log(name, res.status, body.accepted ?? body.message);
   }
   await app.close();
   ```

48. CORS керує лише тим, чи може скрипт чужого сайту **прочитати** відповідь, але не тим, чи браузер **надішле** запит. Форма на `evil.example` з `action="https://shop.example/account/delete" method="POST"` відправляється браузером разом із кукою сесії без жодного preflight (це «простий» запит: `POST` з `application/x-www-form-urlencoded`), і сервер виконає дію — CORS тут не бере участі. Захист: `SameSite=Lax` або `Strict` на куці сесії (браузер не надсилає її в міжсайтових `POST`), перевірка заголовків `Origin`/`Sec-Fetch-Site` на змінювальних запитах, CSRF-токен (synchronizer token чи double-submit cookie) для форм, і вимога `Content-Type: application/json` для API, бо такий запит з чужого сайту вже потребує preflight, який CORS відхилить. `@nestjs/authentication` для сесій на куці робить частину цього сам: міжсайтовий `POST` вважається анонімним ([authentication.md](authentication.md)). API, що приймає лише заголовок `Authorization: Bearer`, CSRF не вразливий: браузер не додає цей заголовок сам.

49. Кукі, потоки, SSE, `StreamableFile` і версіонування Nest 12 абстрагує однаково, але різниця лишається в краях. CORS: Express-пакет за замовчуванням дозволяє `PUT/PATCH/DELETE`, `@fastify/cors` — лише `GET/HEAD/POST`, тож без явного `methods` після переходу ламаються preflight-запити. Тіло: ліміт Express — 100 KB, Fastify — 1 MiB; опції `useBodyParser` різні (`limit` проти `bodyLimit`). Файли: на Fastify interceptor'и з `@nestjs/platform-fastify` поверх `@fastify/multipart` (є потоковий `FileStreamInterceptor`), на Express — Multer; імпорти різні. Неіснуючі маршрути поза префіксом: Express відповідає сам HTML-сторінкою, Fastify передає їх Nest. Версіонування не через URI з вибором найвищої з кількох версій надійно працює лише на Fastify. Помилка потоку `StreamableFile`: на Express — 400 і обробник `setErrorHandler`, на Fastify — фільтр винятків і 500. Middleware на кшталт `helmet` і `compression` мають окремі Fastify-плагіни (`@fastify/helmet`, `@fastify/compress`), що реєструються через `app.register()`. Код, що звертається до `@Req()`/`@Res()` напряму (методи Express `res.cookie`, `req.header`), доведеться переписати — тому краще одразу користуватися абстракціями Nest (`@Cookies`, `setCookie`, `@Headers`).

50. Розмір і кількість: ліміт JSON-тіла (`useBodyParser`), `limits.fileSize`, `limits.files`, `limits.fields` і `limits.fieldSize` у Multer (за замовчуванням вони не обмежені), щоб форма з мільйоном полів чи гігабайтним полем не з'їла пам'ять; ті самі ліміти — на проксі перед застосунком (`client_max_body_size` в Nginx), щоб великі тіла відсікалися ще до Node. Час: таймаути читання тіла і заголовків на сервері (`server.requestTimeout`, `headersTimeout`), щоб повільний клієнт (slowloris) не тримав з'єднання вічно. Частота: rate limiting за ключем API чи IP, окремо суворіший для дорогих маршрутів (завантаження, експорт) ([caching-and-rate-limiting.md](caching-and-rate-limiting.md)). Квоти: сумарний обсяг файлів на користувача в день. Пам'ять: файли — на диск чи потоком у сховище, а не в `buffer`. Вміст: перевірка типу за вмістом, обробка (перекодування зображень, антивірус) — у черзі, а не в запиті. І моніторинг: метрики розміру запитів і 413/429, щоб бачити зловживання.
