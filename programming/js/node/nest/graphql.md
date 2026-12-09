# NestJS: GraphQL

GraphQL — мова запитів до API, у якій клієнт сам описує, які дані й якої форми йому потрібні, а сервер публікує **схему** — строго типізований опис усього, що можна запитати. Замість десятків REST-маршрутів — одна точка входу `/graphql`, три види операцій (`query` для читання, `mutation` для змін, `subscription` для потоку подій) і граф типів, по якому клієнт ходить за зв'язками. Пакет `@nestjs/graphql` будує схему з TypeScript-класів і декораторів (code-first) або підключає готову схему з `.graphql`-файлів (schema-first), а резолвери пише як звичайні провайдери Nest — з DI, pipes, guards, interceptors і фільтрами. Ця нотатка — про обидва підходи, систему типів, мутації й валідацію, проблему N+1 і DataLoader, контекст і захист, формат помилок, підписки, обмеження складності запитів, тестування й вибір між GraphQL і REST.

Пов'язані нотатки: [NestJS — зміст](NestJS%20—%20зміст.md), [controllers.md](controllers.md), [providers-and-dependency-injection.md](providers-and-dependency-injection.md), [injection-scopes-and-module-ref.md](injection-scopes-and-module-ref.md), [pipes-and-validation.md](pipes-and-validation.md), [guards.md](guards.md), [interceptors.md](interceptors.md), [exception-filters.md](exception-filters.md), [custom-decorators-and-execution-context.md](custom-decorators-and-execution-context.md), [authentication.md](authentication.md), [websockets.md](websockets.md), [openapi.md](openapi.md), [testing.md](testing.md).

Приклади запускають застосунок і надсилають йому запити через `fetch` у тій самій програмі. Під прикладами стоїть блок результатів: `▶` — вивід `console.log`, `[Nest] ... ERROR` — рядок логу Nest, `💥` — виняток, що завершив програму, `✗ рядок N, TSxxxx` — помилка компіляції TypeScript.

---

## 1. Модель GraphQL і пакети

```bash
npm i @nestjs/graphql @nestjs/apollo @apollo/server @as-integrations/express5 graphql
```

Ключові ідеї, на яких тримається решта нотатки:

- **Схема — контракт.** Типи (`type Book { id: ID! title: String! }`), кореневі типи `Query`, `Mutation`, `Subscription` і їхні поля з аргументами. Сервер відхиляє запит, що не відповідає схемі, ще до виконання будь-якого коду — це **валідація документа**.
- **Клієнт обирає поля.** Відповідь має рівно ту форму, що й запит: немає «зайвих» полів (overfetching) і немає потреби в п'яти запитах за пов'язаними даними (underfetching).
- **Кожне поле має резолвер.** Виконання — обхід дерева запиту: для кореневого поля викликається резолвер запиту, для кожного вкладеного — резолвер поля (за замовчуванням просто читає однойменну властивість батьківського об'єкта). Звідси і гнучкість, і головна пастка продуктивності — N+1 (розділ 5).
- **`!` означає non-null.** `String!` гарантує значення; якщо резолвер повернув `null` для non-null поля, помилка «спливає» до найближчого nullable-батька і стирає його (розділ 7).
- **Помилки — частина відповіді.** Відповідь — `{ data, errors }`: частина полів може успішно виконатися, а частина — дати помилку. HTTP-статус при помилці резолвера зазвичай 200; 400 — для невалідного документа.
- **Один URL, переважно POST.** Кешування HTTP-рівня, статуси й маршрутні метрики, звичні для REST, тут не працюють «самі»: їх замінюють кешування на рівні клієнта (нормалізований кеш), persisted queries й метрики за назвами операцій.

Два підходи в Nest:

| | Code-first | Schema-first |
|---|---|---|
| джерело правди | TypeScript-класи з декораторами | файли `.graphql` (SDL) |
| схема | генерується (`autoSchemaFile`) | читається (`typePaths`/`typeDefs`) |
| типи TS | ті самі класи | генеруються з SDL (`definitions`) або пишуться вручну |
| коли | команда TS, схема живе разом з кодом | схема узгоджується між командами чи мовами першою |

Драйвери: `ApolloDriver` (`@nestjs/apollo`, Apollo Server 5) і `MercuriusDriver` (`@nestjs/mercurius`, для Fastify). Нотатка використовує Apollo з Express.

---

## 2. Перший резолвер: code-first

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { Args, Field, GraphQLModule, GraphQLSchemaHost, ID, Int, ObjectType, Query, Resolver } from "@nestjs/graphql";
import { printSchema } from "graphql";

@ObjectType({ description: "A book in the catalog" })
class Book {
  @Field(() => ID)
  id: string;

  @Field()
  title: string;

  @Field(() => Int)
  year: number;

  @Field({ nullable: true })
  subtitle?: string;

  isbnInternal: string;
}

const books: Book[] = [
  { id: "b1", title: "Dune", year: 1965, isbnInternal: "x-1" },
  { id: "b2", title: "Solaris", year: 1961, subtitle: "A novel", isbnInternal: "x-2" },
];

@Resolver(() => Book)
class BooksResolver {
  @Query(() => [Book])
  books() {
    return books;
  }

  @Query(() => Book, { nullable: true })
  book(@Args("id", { type: () => ID }) id: string) {
    return books.find((b) => b.id === id);
  }
}

@Module({
  imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true, includeStacktraceInErrorResponses: false })],
  providers: [BooksResolver],
})
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
console.log(printSchema(app.get(GraphQLSchemaHost).schema));
const url = `${await app.getUrl()}/graphql`;
for (const query of ["{ books { title year } }", '{ book(id: "b2") { title subtitle } }', '{ book(id: "zz") { title } }', "{ books { isbnInternal } }"]) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query }) });
  console.log(res.status, await res.text());
}
await app.close();
```

```text
▶ """A book in the catalog"""
▶ type Book {
▶   id: ID!
▶   title: String!
▶   year: Int!
▶   subtitle: String
▶ }
▶ type Query {
▶   books: [Book!]!
▶   book(id: ID!): Book
▶ }
▶ 200 {"data":{"books":[{"title":"Dune","year":1965},{"title":"Solaris","year":1961}]}}
▶ 200 {"data":{"book":{"title":"Solaris","subtitle":"A novel"}}}
▶ 200 {"data":{"book":null}}
▶ 400 {"errors":[{"message":"Cannot query field \"isbnInternal\" on type \"Book\".","locations":[{"line":1,"column":11}],"extensions":{"code":"GRAPHQL_VALIDATION_FAILED"}}]}
```

- `@ObjectType()` робить клас типом схеми, `@Field()` — полем. Властивість без `@Field()` (`isbnInternal`) у схему не потрапляє, і запитати її неможливо: документ з таким полем відхиляється валідацією з 400 ще до виклику резолвера. Це перший рівень захисту від витоку внутрішніх полів — на відміну від REST, де «зайве» поле в об'єкті йде у JSON.
- Тип поля Nest бере з метаданих TypeScript (`string` → `String`, `boolean` → `Boolean`), але `number` неоднозначний: без `() => Int` він стає `Float`. Масиви, enum, union, ID і класи завжди вказують функцією типу — метадані TS для них втрачають інформацію.
- `[Book]` у декораторі дає `[Book!]!`: за замовчуванням і список, і елементи non-null. `nullable: true` на полі чи запиті прибирає `!`.
- `autoSchemaFile: true` тримає схему в пам'яті; шлях (`"schema.gql"`) записує її у файл — зручно для рев'ю змін контракту в git і для генерації клієнтських типів. `sortSchema: true` сортує типи й поля, щоб diff не залежав від порядку імпортів.
- `@Resolver(() => Book)` — клас-резолвер. Аргумент типу потрібен для `@ResolveField` (розділ 5); для самих `@Query` він необов'язковий. Резолвер — провайдер: його реєструють у `providers`, а не в `controllers`.
- Опис (`description`) з'являється в схемі й у засобах розробки (GraphiQL, IDE-плагіни). Документація в GraphQL — частина схеми, а не окремий файл.
- `includeStacktraceInErrorResponses: false` прибирає стек викликів з тексту помилок у відповідях; без нього в режимі розробки кожна помилка несе десяток рядків стеку (розділ 7).

---

## 3. Система типів

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { Field, GraphQLModule, GraphQLSchemaHost, ID, Int, InterfaceType, ObjectType, Query, Resolver, createUnionType, registerEnumType } from "@nestjs/graphql";
import { printSchema } from "graphql";

enum Format { PAPER = "paper", EBOOK = "ebook" }
registerEnumType(Format, { name: "Format", valuesMap: { PAPER: { description: "Printed copy" } } });

@InterfaceType({ resolveType: (value) => ("pages" in value ? Book : Film) })
abstract class Work {
  @Field(() => ID)
  id: string;

  @Field()
  title: string;
}

@ObjectType({ implements: () => [Work] })
class Book extends Work {
  @Field(() => Int)
  pages: number;

  @Field()
  rating: number;

  @Field(() => [String])
  tags: string[];

  @Field(() => [String], { nullable: "items" })
  notes: (string | null)[];

  @Field(() => Format)
  format: Format;

  @Field()
  publishedAt: Date;

  @Field({ nullable: true, deprecationReason: "Use title" })
  name?: string;
}

@ObjectType({ implements: () => [Work] })
class Film extends Work {
  @Field(() => Int)
  minutes: number;
}

const SearchHit = createUnionType({
  name: "SearchHit",
  types: () => [Book, Film] as const,
  resolveType: (value) => ("pages" in value ? Book : Film),
});

const dune = { id: "b1", title: "Dune", pages: 412, rating: 4.5, tags: ["classic"], notes: ["good", null], format: Format.EBOOK, publishedAt: new Date("1965-08-01T00:00:00Z") };
const alien = { id: "f1", title: "Alien", minutes: 117 };

@Resolver()
class CatalogResolver {
  @Query(() => [Work])
  works() {
    return [dune, alien];
  }

  @Query(() => [SearchHit])
  search() {
    return [dune, alien];
  }
}

@Module({
  imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true, sortSchema: true, includeStacktraceInErrorResponses: false })],
  providers: [CatalogResolver],
})
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
console.log(printSchema(app.get(GraphQLSchemaHost).schema));
const url = `${await app.getUrl()}/graphql`;
const queries = [
  "{ works { __typename id title ... on Book { pages format publishedAt notes } ... on Film { minutes } } }",
  "{ search { ... on Book { title rating tags } ... on Film { title minutes } } }",
  "{ search { title } }",
];
for (const query of queries) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query }) });
  console.log(res.status, await res.text());
}
await app.close();
```

```text
▶ type Book implements Work {
▶   format: Format!
▶   id: ID!
▶   name: String @deprecated(reason: "Use title")
▶   notes: [String]!
▶   pages: Int!
▶   publishedAt: DateTime!
▶   rating: Float!
▶   tags: [String!]!
▶   title: String!
▶ }
▶ """
▶ A date-time string at UTC, such as 2019-12-03T09:54:33Z, compliant with the date-time format.
▶ """
▶ scalar DateTime
▶ type Film implements Work {
▶   id: ID!
▶   minutes: Int!
▶   title: String!
▶ }
▶ enum Format {
▶   EBOOK
▶   """Printed copy"""
▶   PAPER
▶ }
▶ type Query {
▶   search: [SearchHit!]!
▶   works: [Work!]!
▶ }
▶ union SearchHit = Book | Film
▶ interface Work {
▶   id: ID!
▶   title: String!
▶ }
▶ 200 {"data":{"works":[{"__typename":"Book","id":"b1","title":"Dune","pages":412,"format":"EBOOK","publishedAt":"1965-08-01T00:00:00.000Z","notes":["good",null]},{"__typename":"Film","id":"f1","title":"Alien","minutes":117}]}}
▶ 200 {"data":{"search":[{"title":"Dune","rating":4.5,"tags":["classic"]},{"title":"Alien","minutes":117}]}}
▶ 400 {"errors":[{"message":"Cannot query field \"title\" on type \"SearchHit\". Did you mean to use an inline fragment on \"Work\", \"Book\", or \"Film\"?","locations":[{"line":1,"column":12}],"extensions":{"code":"GRAPHQL_VALIDATION_FAILED"}}]}
```

- **Скаляри.** Вбудовані: `Int` (32-бітне ціле), `Float`, `String`, `Boolean`, `ID` (рядок-ідентифікатор, приймає й числа). Nest додає `DateTime` (для `Date`, серіалізується в ISO-рядок; `buildSchemaOptions: { dateScalarMode: "timestamp" }` — у мілісекунди). Власний скаляр — клас з `@Scalar()` (задачі).
- **Nullability списків.** `[String]` → `[String!]!`; `nullable: true` → `[String!]`; `nullable: "items"` → `[String]!`; `nullable: "itemsAndList"` → `[String]`.
- **Enum.** `registerEnumType` реєструє TypeScript-enum. У схемі й у відповідях — **імена** (`EBOOK`), а резолвери працюють зі **значеннями** (`"ebook"`): Nest перекладає в обидва боки.
- **Interface** (`@InterfaceType`) — спільні поля кількох типів; поле з типом інтерфейсу можна запитувати напряму (`title`), а специфічні поля — через фрагменти `... on Book`. **Union** — «одне з», без спільних полів: `{ search { title } }` — помилка валідації, бо в union немає полів, лише фрагменти. `resolveType` вирішує, яким конкретним типом є значення; для класів можна повертати екземпляри, тоді Nest визначає тип сам.
- `__typename` — службове поле, доступне на будь-якому типі. Клієнтські кеші (Apollo Client, urql) використовують `__typename` + `id` як ключ нормалізації — звідси звичка давати кожній сутності `ID`.
- `deprecationReason` позначає поле застарілим: воно лишається робочим, але засоби розробки його підсвічують. Еволюція схеми в GraphQL — додавання полів і позначення старих застарілими замість версій `/v2`.

---

## 4. Аргументи, input-типи, мутації й валідація

```ts
import { Module, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { Args, ArgsType, Field, GraphQLModule, ID, InputType, Int, Mutation, ObjectType, PartialType, Query, Resolver } from "@nestjs/graphql";
import { IsEmail, Length, Max, Min } from "class-validator";

@ObjectType()
class User {
  @Field(() => ID)
  id: string;

  @Field()
  name: string;

  @Field()
  email: string;
}

@ArgsType()
class PageArgs {
  @Field(() => Int, { defaultValue: 0 })
  @Min(0)
  offset: number;

  @Field(() => Int, { defaultValue: 10 })
  @Min(1)
  @Max(100)
  limit: number;
}

@InputType()
class CreateUserInput {
  @Field()
  @Length(2, 30)
  name: string;

  @Field()
  @IsEmail()
  email: string;
}

@InputType()
class UpdateUserInput extends PartialType(CreateUserInput, InputType) {}

const users: User[] = [{ id: "u1", name: "Ann", email: "ann@example.com" }];

@Resolver(() => User)
class UsersResolver {
  @Query(() => [User])
  users(@Args() { offset, limit }: PageArgs) {
    return users.slice(offset, offset + limit);
  }

  @Mutation(() => User)
  createUser(@Args("input") input: CreateUserInput) {
    const user = { id: `u${users.length + 1}`, ...input };
    users.push(user);
    return user;
  }

  @Mutation(() => User)
  updateUser(@Args("id", { type: () => ID }) id: string, @Args("input") input: UpdateUserInput) {
    console.log("update input:", JSON.stringify(input), input instanceof UpdateUserInput);
    return Object.assign(users.find((u) => u.id === id)!, input);
  }
}

@Module({
  imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true, includeStacktraceInErrorResponses: false })],
  providers: [UsersResolver],
})
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
app.useGlobalPipes(new ValidationPipe({ transform: true }));
await app.listen(0);
const url = `${await app.getUrl()}/graphql`;
const call = async (query: string, variables?: object) => {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query, variables }) });
  console.log(res.status, await res.text());
};
await call("mutation Create($input: CreateUserInput!) { createUser(input: $input) { id name } }", { input: { name: "Bob", email: "bob@example.com" } });
await call("mutation Create($input: CreateUserInput!) { createUser(input: $input) { id } }", { input: { name: "B", email: "nope" } });
await call("mutation Create($input: CreateUserInput!) { createUser(input: $input) { id } }", { input: { name: "Bo" } });
await call('mutation { updateUser(id: "u1", input: { email: "ann@new.dev" }) { name email } }');
await call("{ users(limit: 500) { id } }");
await call("{ users(offset: 1) { id name } }");
await app.close();
```

```text
▶ 200 {"data":{"createUser":{"id":"u2","name":"Bob"}}}
▶ 200 {"errors":[{"message":"Bad Request Exception","locations":[{"line":1,"column":45}],"path":["createUser"],"extensions":{"code":"BAD_REQUEST","originalError":{"message":["name must be longer than or equal to 2 characters","email must be an email"],"error":"Bad Request","statusCode":400}}}],"data":null}
▶ 400 {"errors":[{"message":"Variable \"$input\" got invalid value { name: \"Bo\" }; Field \"email\" of required type \"String!\" was not provided.","locations":[{"line":1,"column":17}],"extensions":{"code":"BAD_USER_INPUT"}}]}
▶ update input: {"email":"ann@new.dev"} true
▶ 200 {"data":{"updateUser":{"name":"Ann","email":"ann@new.dev"}}}
▶ 200 {"errors":[{"message":"Bad Request Exception","locations":[{"line":1,"column":3}],"path":["users"],"extensions":{"code":"BAD_REQUEST","originalError":{"message":["limit must not be greater than 100"],"error":"Bad Request","statusCode":400}}}],"data":null}
▶ 200 {"data":{"users":[{"id":"u2","name":"Bob"}]}}
```

- **Аргументи** — `@Args("name")` для одного, `@Args()` з класом `@ArgsType()` для групи (поля класу стають окремими аргументами поля). **Input-тип** (`@InputType()`) — один аргумент-об'єкт; конвенція для мутацій — `createUser(input: CreateUserInput!)`, бо такий контракт легше розширювати.
- Значення передають **змінними** (`$input`) а не вклеюють у текст запиту: документ лишається незмінним (його можна кешувати, хешувати для persisted queries, аналізувати), а GraphQL сам перевіряє типи змінних. Відсутнє обов'язкове поле в змінній — помилка `BAD_USER_INPUT` до виклику резолвера, з HTTP 400.
- GraphQL перевіряє лише **типи**; бізнес-правила (довжина, формат email, межі) — справа `ValidationPipe` з class-validator, так само як у REST. Глобальний пайп застосовується й до резолверів. Помилка валідації приходить з повідомленням «Bad Request Exception», а список порушень — у `extensions.originalError.message` (розділ 7 показує, як зробити формат зручнішим).
- `transform: true` перетворює простий об'єкт аргументу на екземпляр класу.
- `PartialType(Base, InputType)` робить усі поля необов'язковими — типовий input для оновлення. Другий аргумент — декоратор для класу, що створюється: без `InputType` похідний клас успадкував би тип батька, а для input-ів потрібен саме input.
- Мутації на верхньому рівні виконуються **послідовно** в порядку запиту, поля `Query` — паралельно. На це можна покладатися, коли в одному документі кілька мутацій.

---

## 5. Резолвери полів, N+1 і DataLoader

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { Context, Field, GraphQLModule, ID, Int, ObjectType, Parent, Query, ResolveField, Resolver } from "@nestjs/graphql";
import DataLoader from "dataloader";

@ObjectType()
class Author {
  @Field(() => ID)
  id: string;

  @Field()
  name: string;
}

@ObjectType()
class Post {
  @Field(() => ID)
  id: string;

  @Field()
  title: string;

  @Field(() => Author)
  author: Author;

  authorId: string;
}

@Injectable()
class AuthorsRepository {
  queries: string[] = [];
  private rows = [{ id: "a1", name: "Ann" }, { id: "a2", name: "Bob" }];

  findById(id: string) {
    this.queries.push(`SELECT * FROM authors WHERE id = '${id}'`);
    return this.rows.find((r) => r.id === id)!;
  }

  findByIds(ids: readonly string[]) {
    this.queries.push(`SELECT * FROM authors WHERE id IN (${ids.map((id) => `'${id}'`).join(", ")})`);
    return ids.map((id) => this.rows.find((r) => r.id === id)!);
  }
}

const posts = [
  { id: "p1", title: "One", authorId: "a1" },
  { id: "p2", title: "Two", authorId: "a2" },
  { id: "p3", title: "Three", authorId: "a1" },
  { id: "p4", title: "Four", authorId: "a2" },
];

type Loaders = { authors: DataLoader<string, Author> };

@Module({ providers: [AuthorsRepository], exports: [AuthorsRepository] })
class RepositoryModule {}

@Resolver(() => Post)
class PostsResolver {
  constructor(private authors: AuthorsRepository) {}

  @Query(() => [Post])
  posts() {
    return posts;
  }

  @ResolveField(() => Author)
  author(@Parent() post: Post, @Context("loaders") loaders: Loaders | undefined) {
    return loaders ? loaders.authors.load(post.authorId) : this.authors.findById(post.authorId);
  }

  @ResolveField(() => Int)
  titleLength(@Parent() post: Post) {
    return post.title.length;
  }
}

async function run(withLoader: boolean) {
  @Module({
    imports: [
      RepositoryModule,
      GraphQLModule.forRootAsync<ApolloDriverConfig>({
        driver: ApolloDriver,
        imports: [RepositoryModule],
        inject: [AuthorsRepository],
        useFactory: (repo: AuthorsRepository) => ({
          autoSchemaFile: true,
          context: () => (withLoader ? { loaders: { authors: new DataLoader((ids: readonly string[]) => Promise.resolve(repo.findByIds(ids))) } } : {}),
        }),
      }),
    ],
    providers: [PostsResolver],
  })
  class AppModule {}

  const app = await NestFactory.create(AppModule, { logger: false });
  await app.listen(0);
  const url = `${await app.getUrl()}/graphql`;
  const repo = app.get(AuthorsRepository);
  for (let i = 0; i < 2; i++) {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: "{ posts { title titleLength author { name } } }" }) });
    const body = await res.json();
    console.log(withLoader ? "loader" : "naive", "request", i + 1, body.data.posts.map((p: { title: string; author: { name: string } }) => `${p.title}:${p.author.name}`).join(" "));
  }
  console.log(repo.queries.join("\n"));
  await app.close();
}

await run(false);
await run(true);
```

```text
▶ naive request 1 One:Ann Two:Bob Three:Ann Four:Bob
▶ naive request 2 One:Ann Two:Bob Three:Ann Four:Bob
▶ SELECT * FROM authors WHERE id = 'a1'
▶ SELECT * FROM authors WHERE id = 'a2'
▶ SELECT * FROM authors WHERE id = 'a1'
▶ SELECT * FROM authors WHERE id = 'a2'
▶ SELECT * FROM authors WHERE id = 'a1'
▶ SELECT * FROM authors WHERE id = 'a2'
▶ SELECT * FROM authors WHERE id = 'a1'
▶ SELECT * FROM authors WHERE id = 'a2'
▶ loader request 1 One:Ann Two:Bob Three:Ann Four:Bob
▶ loader request 2 One:Ann Two:Bob Three:Ann Four:Bob
▶ SELECT * FROM authors WHERE id IN ('a1', 'a2')
▶ SELECT * FROM authors WHERE id IN ('a1', 'a2')
```

- `@ResolveField()` в резолвері `@Resolver(() => Post)` додає (або перевизначає) поле типу `Post`. `@Parent()` — об'єкт, який повернув резолвер рівнем вище. Поле `titleLength` взагалі не зберігається — воно обчислюється, лише коли клієнт його запитав. Поля, яких немає у запиті, не виконуються: дорогі обчислення варто ховати саме в резолвери полів.
- **N+1**: запит списку з N постів — 1 запит до бази, а резолвер `author` викликається для кожного поста окремо — ще N запитів. На вкладених списках (пости → коментарі → автори) множиться далі.
- **DataLoader** збирає всі `load(key)` одного «тику» циклу подій в один виклик пакетної функції (`findByIds`), а повторні ключі віддає з кешу: 4 пости двох авторів — один запит `IN ('a1', 'a2')`. Дві вимоги до пакетної функції: повернути масив **тієї ж довжини й у тому ж порядку**, що й ключі (бази повертають рядки в довільному порядку — їх треба розкласти за ключами), і для відсутніх ключів повернути `null` чи `Error` на відповідній позиції.
- Кеш DataLoader **живе один запит**: створюйте завантажувачі в фабриці `context` (вона викликається для кожного HTTP-запиту) чи в провайдері з `Scope.REQUEST`. Глобальний DataLoader — витік даних між користувачами й застарілий кеш назавжди.
- `forRootAsync` з `imports` і `inject` дає фабриці опцій доступ до провайдерів: модуль, що експортує репозиторій, імпортується і в модуль GraphQL, і в модуль резолверів — це той самий екземпляр.
- Варіант з `@Injectable({ scope: Scope.REQUEST })` для завантажувача коротший, але робить request-scoped і резолвер, що його інжектить (і все, що від нього залежить): екземпляри створюються на кожен запит ([injection-scopes-and-module-ref.md](injection-scopes-and-module-ref.md)). Фабрика контексту дешевша.

---

## 6. Контекст, guards, interceptors і власні декоратори

```ts
import { CallHandler, CanActivate, createParamDecorator, ExecutionContext, Injectable, Module, NestInterceptor, UseGuards, UseInterceptors } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { Field, GqlExecutionContext, GraphQLModule, ObjectType, Parent, Query, ResolveField, Resolver } from "@nestjs/graphql";
import type { Request } from "express";
import { tap } from "rxjs";

type AuthUser = { id: string; roles: string[] };

const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext) => GqlExecutionContext.create(ctx).getContext<{ user?: AuthUser }>().user);

@Injectable()
class GqlAuthGuard implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    const gql = GqlExecutionContext.create(ctx);
    const user = gql.getContext<{ user?: AuthUser }>().user;
    console.log(`  guard ${gql.getInfo().parentType.name}.${gql.getInfo().fieldName} user=${user?.id ?? "none"}`);
    return !!user;
  }
}

@Injectable()
class AdminGuard implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    const user = GqlExecutionContext.create(ctx).getContext<{ user?: AuthUser }>().user;
    console.log(`  admin guard user=${user?.id ?? "none"}`);
    return !!user?.roles.includes("admin");
  }
}

@Injectable()
class LogInterceptor implements NestInterceptor {
  intercept(ctx: ExecutionContext, next: CallHandler) {
    const info = GqlExecutionContext.create(ctx).getInfo();
    console.log(`  interceptor ${ctx.getType()} ${info.parentType.name}.${info.fieldName}`);
    return next.handle().pipe(tap(() => undefined));
  }
}

@ObjectType()
class Me {
  @Field()
  id: string;
}

@Resolver(() => Me)
@UseInterceptors(LogInterceptor)
class MeResolver {
  @Query(() => Me)
  @UseGuards(GqlAuthGuard)
  me(@CurrentUser() user: AuthUser) {
    return { id: user.id };
  }

  @ResolveField(() => String)
  @UseGuards(AdminGuard)
  salary(@Parent() me: Me) {
    return `secret salary of ${me.id}`;
  }
}

async function run(fieldResolverEnhancers: ("guards" | "interceptors" | "filters")[]) {
  @Module({
    imports: [
      GraphQLModule.forRoot<ApolloDriverConfig>({
        driver: ApolloDriver,
        autoSchemaFile: true,
        includeStacktraceInErrorResponses: false,
        fieldResolverEnhancers,
        context: ({ req }: { req: Request }) => {
          const token = req.headers.authorization;
          return { req, user: token === "Bearer ann" ? { id: "ann", roles: ["user"] } : token === "Bearer root" ? { id: "root", roles: ["admin"] } : undefined };
        },
      }),
    ],
    providers: [MeResolver, GqlAuthGuard, AdminGuard],
  })
  class AppModule {}

  const app = await NestFactory.create(AppModule, { logger: false });
  await app.listen(0);
  const url = `${await app.getUrl()}/graphql`;
  console.log(`fieldResolverEnhancers = ${JSON.stringify(fieldResolverEnhancers)}`);
  for (const token of [undefined, "Bearer ann", "Bearer root"]) {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: token } : {}) }, body: JSON.stringify({ query: "{ me { id salary } }" }) });
    console.log(`  ${token ?? "anonymous"} → ${await res.text()}`);
  }
  await app.close();
}

await run([]);
await run(["guards", "interceptors"]);
```

```text
▶ fieldResolverEnhancers = []
▶   guard Query.me user=none
▶   anonymous → {"errors":[{"message":"Forbidden resource","locations":[{"line":1,"column":3}],"path":["me"],"extensions":{"code":"FORBIDDEN","originalError":{"message":"Forbidden resource","error":"Forbidden","statusCode":403}}}],"data":null}
▶   guard Query.me user=ann
▶   interceptor graphql Query.me
▶   Bearer ann → {"data":{"me":{"id":"ann","salary":"secret salary of ann"}}}
▶   guard Query.me user=root
▶   interceptor graphql Query.me
▶   Bearer root → {"data":{"me":{"id":"root","salary":"secret salary of root"}}}
▶ fieldResolverEnhancers = ["guards","interceptors"]
▶   guard Query.me user=none
▶   anonymous → {"errors":[{"message":"Forbidden resource","locations":[{"line":1,"column":3}],"path":["me"],"extensions":{"code":"FORBIDDEN","originalError":{"message":"Forbidden resource","error":"Forbidden","statusCode":403}}}],"data":null}
▶   guard Query.me user=ann
▶   interceptor graphql Query.me
▶   admin guard user=ann
▶   Bearer ann → {"errors":[{"message":"Forbidden resource","locations":[{"line":1,"column":11}],"path":["me","salary"],"extensions":{"code":"FORBIDDEN","originalError":{"message":"Forbidden resource","error":"Forbidden","statusCode":403}}}],"data":null}
▶   guard Query.me user=root
▶   interceptor graphql Query.me
▶   admin guard user=root
▶   interceptor graphql Me.salary
▶   Bearer root → {"data":{"me":{"id":"root","salary":"secret salary of root"}}}
```

- `ExecutionContext` у резолвері має тип `"graphql"`, а `switchToHttp()` тут не працює як у контролері. `GqlExecutionContext.create(ctx)` дає чотири аргументи резолвера GraphQL: `getRoot()` (батьківський об'єкт), `getArgs()`, `getContext()` і `getInfo()` (AST запиту, назва поля, батьківський тип, шлях).
- **Контекст** — об'єкт, створений фабрикою `context` для кожного запиту і спільний для всіх резолверів цього запиту. Типовий вміст: `req` (для guards, що читають заголовки), користувач, завантажувачі DataLoader. У резолвері — `@Context()` чи `@Context("user")`.
- Guard з HTTP (наприклад `AuthGuard("jwt")` з Passport) у GraphQL не знайде `request`: його розширюють, перевизначивши `getRequest(ctx)` так, щоб повертати `GqlExecutionContext.create(ctx).getContext().req` ([authentication.md](authentication.md)). Те саме з власними декораторами параметрів: `CurrentUser` бере користувача з контексту GraphQL, а не з `switchToHttp().getRequest()`.
- **Enhancers на `@ResolveField` за замовчуванням не виконуються**: без `fieldResolverEnhancers` `AdminGuard` на `salary` мовчки ігнорується, і поле віддається будь-кому, хто пройшов guard запиту `me`. Це навмисне рішення заради продуктивності (резолвер поля викликається для кожного елемента кожного списку), але воно легко перетворюється на діру в безпеці. Варіанти: увімкнути `fieldResolverEnhancers: ["guards"]`, або перевіряти права в самому резолвері поля, або не робити чутливі дані полем типу, доступного іншим ролям.
- Interceptor на класі резолвера без `fieldResolverEnhancers` теж спрацьовує лише для `Query`/`Mutation`, а з увімкненим — і для кожного поля з `@ResolveField`, що на великих списках відчутно.
- Відмова guard на полі — звичайна помилка поля: `FORBIDDEN` з `path: ["me", "salary"]`, а саме поле стає `null`. Тут і `salary`, і `me` non-null, тож `null` спливає до кореня і `data` стає `null` цілком (розділ 7). Якби `salary` був nullable, клієнт отримав би `me.id` і `salary: null`.

---

## 7. Помилки

```ts
import { BadRequestException, ForbiddenException, Module, NotFoundException, UnauthorizedException, UnprocessableEntityException } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { Args, Field, GraphQLModule, ObjectType, Query, Resolver } from "@nestjs/graphql";
import { GraphQLError } from "graphql";

@ObjectType()
class Profile {
  @Field()
  name: string;

  @Field()
  email: string;
}

@Resolver()
class ErrorsResolver {
  @Query(() => String, { nullable: true })
  fail(@Args("kind") kind: string) {
    switch (kind) {
      case "400": throw new BadRequestException("bad input");
      case "401": throw new UnauthorizedException();
      case "403": throw new ForbiddenException();
      case "404": throw new NotFoundException("no such thing");
      case "422": throw new UnprocessableEntityException("rule broken");
      case "gql": throw new GraphQLError("Out of credits", { extensions: { code: "PAYMENT_REQUIRED", credits: 0 } });
      default: throw new Error("connect ECONNREFUSED db-primary:5432");
    }
  }

  @Query(() => Profile, { nullable: true })
  profile() {
    return { name: "Ann", email: null };
  }

  @Query(() => String)
  ok() {
    return "fine";
  }
}

@Module({
  imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true })],
  providers: [ErrorsResolver],
})
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = `${await app.getUrl()}/graphql`;
const call = async (query: string) => {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query }) });
  return { status: res.status, body: await res.json() };
};
for (const kind of ["400", "401", "403", "404", "422", "gql", "plain"]) {
  const { status, body } = await call(`{ fail(kind: "${kind}") }`);
  const [error] = body.errors;
  const { stacktrace, ...rest } = error.extensions;
  console.log(kind.padEnd(5), status, JSON.stringify({ message: error.message, ...rest }), stacktrace ? `stacktrace[${stacktrace.length}]` : "");
}
const partial = await call('{ ok profile { name email } fail(kind: "404") }');
console.log(JSON.stringify(partial.body.data), partial.body.errors.map((e: GraphQLError) => `${e.path?.join(".")}: ${e.message}`));
const invalid = await call("{ ok missing }");
console.log(invalid.status, invalid.body.errors[0].message, invalid.body.errors[0].extensions.code);
await app.close();
```

```text
▶ 400   200 {"message":"bad input","code":"BAD_REQUEST","originalError":{"message":"bad input","error":"Bad Request","statusCode":400}} stacktrace[11]
▶ 401   200 {"message":"Unauthorized","code":"UNAUTHENTICATED","originalError":{"message":"Unauthorized","statusCode":401}} stacktrace[11]
▶ 403   200 {"message":"Forbidden","code":"FORBIDDEN","originalError":{"message":"Forbidden","statusCode":403}} stacktrace[11]
▶ 404   200 {"message":"no such thing","code":"INTERNAL_SERVER_ERROR","status":404,"originalError":{"message":"no such thing","error":"Not Found","statusCode":404}} stacktrace[11]
▶ 422   200 {"message":"rule broken","code":"BAD_USER_INPUT","originalError":{"message":"rule broken","error":"Unprocessable Entity","statusCode":422}} stacktrace[11]
▶ gql   200 {"message":"Out of credits","code":"PAYMENT_REQUIRED","credits":0} stacktrace[11]
▶ plain 200 {"message":"connect ECONNREFUSED db-primary:5432","code":"INTERNAL_SERVER_ERROR"} stacktrace[11]
▶ {"ok":"fine","profile":null,"fail":null} [
▶   'fail: no such thing',
▶   'profile.email: Cannot return null for non-nullable field Profile.email.'
▶ ]
▶ 400 Cannot query field "missing" on type "Query". GRAPHQL_VALIDATION_FAILED
```

- Відповідь з помилкою: `errors[]` з `message`, `locations` (місце в документі), `path` (шлях до поля у відповіді) і `extensions` (довільні дані, зокрема `code`), а поруч — `data`, де поле з помилкою стало `null`. Решта полів запиту (`ok`) відпрацювала нормально — **часткові дані** нормальні для GraphQL, і клієнт мусить перевіряти `errors`, навіть коли `data` не порожній.
- **Статус HTTP** для помилки резолвера — 200. 400 — лише коли документ невалідний (поле не існує, тип аргументу не той, змінна відсутня): тоді резолвери не викликаються взагалі і `data` немає.
- Драйвер Apollo перекладає `HttpException` у код: 400 → `BAD_REQUEST`, 401 → `UNAUTHENTICATED`, 403 → `FORBIDDEN`, 422 → `BAD_USER_INPUT`. **Решта статусів (404, 409, 429…) стає `INTERNAL_SERVER_ERROR`** з полем `status` і `originalError` — клієнт, що розгалужується за `code`, не відрізнить «не знайдено» від падіння бази. Для доменних помилок кидають `GraphQLError` з власним `code` або перекладають винятки фільтром.
- **Стек викликів** (`extensions.stacktrace`) включається у відповідь, коли `NODE_ENV !== "production"` чи `includeStacktraceInErrorResponses: true`. Повідомлення ж будь-якого винятку, зокрема системного (`connect ECONNREFUSED db-primary:5432`), віддається клієнту **як є** навіть у production — це витік внутрішньої інформації. Перехоплюйте непередбачені помилки в `formatError` чи фільтрі: логувати повністю, клієнту — загальне «Internal server error».
- **Спливання null.** `profile.email` — `String!`, а резолвер дав `null`: GraphQL не може повернути `null` у non-null поле, тож обнуляє найближчого nullable-батька — `profile`. Якби `profile` теж був non-null, обнулився б весь `data`. Тому non-null ставлять на поля, які справді завжди є, а кореневі поля й зв'язки, що залежать від інших сервісів, часто роблять nullable, щоб збій одного не стирав сусідні.

`formatError` перетворює кожну помилку перед відправкою:

```ts
GraphQLModule.forRoot<ApolloDriverConfig>({
  driver: ApolloDriver,
  autoSchemaFile: true,
  includeStacktraceInErrorResponses: false,
  formatError: (formatted, error) => {
    const code = formatted.extensions?.code;
    if (code === "INTERNAL_SERVER_ERROR" && !(formatted.extensions?.originalError)) {
      logger.error(error);
      return { message: "Internal server error", extensions: { code } };
    }
    return formatted;
  },
});
```

Фільтри винятків працюють і для GraphQL, але з іншим контрактом: фільтр **повертає** помилку (наприклад `GraphQLError`), а не пише відповідь. `GqlArgumentsHost.create(host)` дає доступ до `getInfo()`/`getContext()`. Глобальний HTTP-фільтр, що викликає `host.switchToHttp().getResponse().status(...)`, у GraphQL впаде: `getResponse()` там повертає не `Response`.

```ts
import { ArgumentsHost, Catch, Module } from "@nestjs/common";
import { APP_FILTER, NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { Args, GqlArgumentsHost, GqlExceptionFilter, GraphQLModule, Int, Query, Resolver } from "@nestjs/graphql";
import { GraphQLError } from "graphql";

class DomainError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}

@Catch(DomainError)
class DomainErrorFilter implements GqlExceptionFilter {
  catch(error: DomainError, host: ArgumentsHost) {
    const gql = GqlArgumentsHost.create(host);
    console.log(`filter: ${host.getType()} ${gql.getInfo().fieldName}`);
    return new GraphQLError(error.message, { extensions: { code: error.code } });
  }
}

@Resolver()
class OrdersResolver {
  @Query(() => String, { nullable: true })
  order(@Args("id", { type: () => Int }) id: number) {
    if (id > 100) throw new DomainError("ORDER_NOT_FOUND", `Order ${id} does not exist`);
    return `order ${id}`;
  }
}

@Module({
  imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true, includeStacktraceInErrorResponses: false })],
  providers: [OrdersResolver, { provide: APP_FILTER, useClass: DomainErrorFilter }],
})
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const res = await fetch(`${await app.getUrl()}/graphql`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: "{ a: order(id: 7) b: order(id: 404) }" }) });
console.log(await res.text());
await app.close();
```

```text
▶ filter: graphql order
▶ {"errors":[{"message":"Order 404 does not exist","locations":[{"line":1,"column":19}],"path":["b"],"extensions":{"code":"ORDER_NOT_FOUND"}}],"data":{"a":"order 7","b":null}}
```

---

## 8. Підписки

Підписка — довготривала операція: клієнт підписується на поле `Subscription`, а сервер надсилає нове значення щоразу, коли відбувається подія. Транспорт — WebSocket з протоколом `graphql-ws` (старий `subscriptions-transport-ws` не підтримується). Через HTTP-запит підписку виконати не можна.

```ts
import { CanActivate, ExecutionContext, Injectable, Module, UseGuards } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { Args, Field, GqlExecutionContext, GraphQLModule, ID, Mutation, ObjectType, Query, Resolver, Subscription } from "@nestjs/graphql";
import { PubSub } from "graphql-subscriptions";
import { createClient } from "graphql-ws";

@ObjectType()
class Message {
  @Field(() => ID)
  id: string;

  @Field()
  room: string;

  @Field()
  text: string;
}

const pubSub = new PubSub();
let nextId = 1;

@Injectable()
class WsAuthGuard implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    return GqlExecutionContext.create(ctx).getContext<{ user?: string }>().user !== undefined;
  }
}

@Resolver(() => Message)
class ChatResolver {
  @Query(() => String)
  health() {
    return "ok";
  }

  @Mutation(() => Message)
  async send(@Args("room") room: string, @Args("text") text: string) {
    const message = { id: String(nextId++), room, text };
    await pubSub.publish("messageAdded", { messageAdded: message });
    return message;
  }

  @Subscription(() => Message, {
    filter: (payload: { messageAdded: Message }, variables: { room: string }) => payload.messageAdded.room === variables.room,
    resolve: (payload: { messageAdded: Message }) => ({ ...payload.messageAdded, text: payload.messageAdded.text.toUpperCase() }),
  })
  @UseGuards(WsAuthGuard)
  messageAdded(@Args("room") room: string) {
    return pubSub.asyncIterableIterator("messageAdded");
  }
}

@Module({
  imports: [
    GraphQLModule.forRoot<ApolloDriverConfig>({
      driver: ApolloDriver,
      autoSchemaFile: true,
      includeStacktraceInErrorResponses: false,
      subscriptions: {
        "graphql-ws": {
          onConnect: (ctx: { connectionParams?: Record<string, unknown> }) => {
            console.log("onConnect", JSON.stringify(ctx.connectionParams));
            return ctx.connectionParams !== undefined;
          },
        },
      },
      context: ({ req, connectionParams }: { req?: unknown; connectionParams?: { token?: string } }) => (connectionParams ? { user: connectionParams.token === "secret" ? "ann" : undefined } : { req }),
    }),
  ],
  providers: [ChatResolver, WsAuthGuard],
})
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = `${await app.getUrl()}/graphql`;
const post = async (query: string) => {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query }) });
  return `${res.status} ${await res.text()}`;
};
console.log("http:", await post('subscription { messageAdded(room: "general") { text } }'));

const wsUrl = url.replace("http", "ws");
const anonymous = createClient({ url: wsUrl, webSocketImpl: WebSocket, retryAttempts: 0, lazy: false, on: { closed: (e) => console.log("anonymous closed:", (e as CloseEvent).code, (e as CloseEvent).reason) } });
await new Promise((resolve) => setTimeout(resolve, 200));

const intruder = createClient({ url: wsUrl, webSocketImpl: WebSocket, retryAttempts: 0, connectionParams: { token: "guess" } });
await new Promise<void>((resolve) => {
  intruder.subscribe({ query: 'subscription { messageAdded(room: "general") { text } }' }, {
    next: (value) => console.log("intruder next:", JSON.stringify(value.errors?.map((e) => e.message))),
    error: () => resolve(),
    complete: () => resolve(),
  });
});

const client = createClient({ url: wsUrl, webSocketImpl: WebSocket, retryAttempts: 0, connectionParams: { token: "secret" } });
const received: string[] = [];
const twoMessages = new Promise<void>((resolve) => {
  client.subscribe({ query: 'subscription { messageAdded(room: "general") { id room text } }' }, {
    next: (value) => {
      received.push(JSON.stringify(value.data));
      if (received.length === 2) resolve();
    },
    error: (e) => console.log("error", e),
    complete: () => undefined,
  });
});
await new Promise((resolve) => setTimeout(resolve, 200));
for (const [room, text] of [["general", "hello"], ["random", "ignored"], ["general", "bye"]]) {
  await post(`mutation { send(room: "${room}", text: "${text}") { id } }`);
}
await twoMessages;
console.log(received.join("\n"));
await Promise.all([client.dispose(), intruder.dispose(), anonymous.dispose()]);
await app.close();
```

```text
▶ http: 400 {"errors":[{"message":"Subscription operations are not supported over HTTP. Use a WebSocket connection instead.","extensions":{"code":"BAD_REQUEST"}}]}
▶ onConnect undefined
▶ anonymous closed: 4403 Forbidden
▶ onConnect {"token":"guess"}
▶ intruder next: ["Forbidden resource"]
▶ onConnect {"token":"secret"}
▶ {"messageAdded":{"id":"1","room":"general","text":"HELLO"}}
▶ {"messageAdded":{"id":"3","room":"general","text":"BYE"}}
```

- Резолвер підписки повертає **асинхронний ітератор**; `PubSub.asyncIterableIterator("topic")` дає ітератор подій з цієї теми, `publish("topic", payload)` — надсилає подію всім підписаним. Payload за замовчуванням має форму `{ назваПоля: значення }`.
- `filter(payload, variables, context)` вирішує, чи отримає конкретний підписник подію (кімната, власник ресурсу, права); `resolve` перетворює payload у значення поля. Без `filter` кожен підписник отримує всі події теми — фільтрувати на клієнті означає віддати чужі дані.
- **Автентифікація підписок.** Заголовки HTTP браузерний WebSocket передати не може, тож токен передають у `connectionParams` першого повідомлення протоколу (`connection_init`). `onConnect` перевіряє з'єднання загалом (повернути `false` — закрити з кодом 4403 Forbidden); фабрика `context` для WebSocket отримує `connectionParams` і `extra` замість `req`, тож пишеться з урахуванням обох транспортів. Guards на `@Subscription` виконуються при підписці.
- `PubSub` з `graphql-subscriptions` — **у пам'яті одного процесу**: при двох екземплярах за балансувальником мутація на одному не дійде до підписників іншого. У production — `graphql-redis-subscriptions` (Redis pub/sub) чи інша реалізація `PubSubEngine`, зареєстрована провайдером і інжектована в резолвери.
- Підписки тримають з'єднання відкритими — це пам'ять, файлові дескриптори й «липкі» з'єднання при розгортанні. Для простих сповіщень іноді достатньо опитування чи окремого Socket.IO/SSE-каналу ([websockets.md](websockets.md)).

---

## 9. Захист і продуктивність

GraphQL дає клієнту мову запитів, тож обмеження, які в REST задає набір маршрутів, тут доводиться додавати явно.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig, Plugin } from "@nestjs/apollo";
import { Field, GraphQLModule, GraphQLSchemaHost, ID, ObjectType, Query, Resolver } from "@nestjs/graphql";
import { ApolloServerPlugin, GraphQLRequestListener } from "@apollo/server";
import { GraphQLError } from "graphql";
import { fieldExtensionsEstimator, getComplexity, simpleEstimator } from "graphql-query-complexity";

@ObjectType()
class Person {
  @Field(() => ID)
  id: string;

  @Field(() => [Person], { complexity: 10 })
  friends: Person[];
}

const person = (id: string): Person => ({ id, friends: [] });

@Plugin()
class ComplexityPlugin implements ApolloServerPlugin {
  constructor(private schemaHost: GraphQLSchemaHost) {}

  async requestDidStart(): Promise<GraphQLRequestListener<object>> {
    const schema = this.schemaHost.schema;
    return {
      async didResolveOperation({ request, document }) {
        const complexity = getComplexity({ schema, operationName: request.operationName, query: document, variables: request.variables, estimators: [fieldExtensionsEstimator(), simpleEstimator({ defaultComplexity: 1 })] });
        console.log("complexity:", complexity);
        if (complexity > 30) {
          throw new GraphQLError(`Query is too complex: ${complexity}. Maximum allowed: 30`, { extensions: { code: "QUERY_TOO_COMPLEX", http: { status: 400 } } });
        }
      },
    };
  }
}

@Resolver()
class PeopleResolver {
  @Query(() => Person)
  me() {
    return person("me");
  }
}

@Module({
  imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true, includeStacktraceInErrorResponses: false })],
  providers: [PeopleResolver, ComplexityPlugin],
})
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = `${await app.getUrl()}/graphql`;
for (const query of ["{ me { id friends { id } } }", "{ me { friends { friends { friends { id } } } } }"]) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query }) });
  console.log(res.status, await res.text());
}
const getQuery = `${url}?query=${encodeURIComponent("{ me { id } }")}`;
const plainGet = await fetch(getQuery);
console.log("GET without header:", plainGet.status, (await plainGet.json()).errors[0].message.slice(0, 80));
const preflightGet = await fetch(getQuery, { headers: { "apollo-require-preflight": "true" } });
console.log("GET with header:", preflightGet.status, await preflightGet.text());
await app.close();
```

```text
▶ complexity: 13
▶ 200 {"data":{"me":{"id":"me","friends":[]}}}
▶ complexity: 32
▶ 400 {"errors":[{"message":"Query is too complex: 32. Maximum allowed: 30","extensions":{"code":"QUERY_TOO_COMPLEX"}}]}
▶ GET without header: 400 This operation has been blocked as a potential Cross-Site Request Forgery (CSRF)
▶ complexity: 2
▶ GET with header: 200 {"data":{"me":{"id":"me"}}}
```

- **Складність запиту.** Рекурсивні зв'язки (`friends { friends { friends … } }`) дозволяють одним маленьким документом змусити сервер зробити мільйони звернень. `graphql-query-complexity` оцінює документ до виконання: кожне поле коштує `complexity` (за замовчуванням 1, для полів-списків задають більше), і запит понад ліміт відхиляється. Плагін Apollo реєструють класом з `@Plugin()` (з `@nestjs/apollo`) у `providers`. Без `extensions.http.status` помилка з плагіна дала б статус 500.
- Інші обмеження: **глибина** (правило валідації на кшталт `graphql-depth-limit` у `validationRules`), максимальна кількість **аліасів** і полів (`{ a: login(...) b: login(...) … }` — підбір паролів одним запитом), обов'язкові межі **пагінації** (`@Max(100)` на `limit`, розділ 4), таймаути й обмеження частоти за користувачем, а не лише за IP ([caching-and-rate-limiting.md](caching-and-rate-limiting.md)).
- **CSRF.** Apollo Server блокує запити, які браузер може надіслати без preflight (GET і «прості» POST з `text/plain`/формою), якщо немає заголовка `content-type: application/json` чи `apollo-require-preflight`/`x-apollo-operation-name`. Тому `fetch` з `content-type: application/json` працює, а «голий» GET — ні. Не вимикайте `csrfPrevention`, якщо API використовують браузери з cookie.
- **Інтроспекція** (`__schema`, `__type`) повертає всю схему. Apollo вимикає її при `NODE_ENV=production`; `introspection: true/false` задає явно. Вимкнена інтроспекція — не захист (поля можна підібрати), але зменшує поверхню розвідки для публічних API.
- **Persisted queries.** Клієнт надсилає хеш документа замість тексту (Apollo підтримує APQ — automatic persisted queries — за замовчуванням), а для публічних API з відомими клієнтами — список дозволених документів (trusted documents): сервер виконує лише заздалегідь зареєстровані запити, і довільні документи стають неможливими.
- **Кешування відповідей.** HTTP-кешування за URL не працює для POST. Варіанти: кешування на рівні даних (DataLoader в межах запиту, Redis для сутностей), `@cacheControl` і плагін кешу відповідей Apollo для GET-запитів через CDN, нормалізований кеш на клієнті.

---

## 10. Schema-first

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { Args, GraphQLModule, Parent, Query, ResolveField, Resolver } from "@nestjs/graphql";

const typeDefs = `
  type Cat {
    id: Int!
    name: String!
    age: Int
  }

  type Query {
    cat(id: Int!): Cat
    cats: [Cat!]!
  }
`;

const rows = [{ id: 1, name: "Tom", born: 2020 }, { id: 2, name: "Kit", born: 2023 }];

@Resolver("Cat")
class CatsResolver {
  @Query()
  cat(@Args("id") id: number) {
    console.log("id arrives as", typeof id);
    return rows.find((c) => c.id === id) ?? null;
  }

  @Query("cats")
  allCats() {
    return rows;
  }

  @ResolveField("age")
  age(@Parent() cat: { born: number }) {
    return 2026 - cat.born;
  }
}

@Module({
  imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, typeDefs })],
  providers: [CatsResolver],
})
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const res = await fetch(`${await app.getUrl()}/graphql`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: "{ cats { name age } cat(id: 2) { name } }" }) });
console.log(await res.text());
await app.close();
```

```text
▶ id arrives as number
▶ {"data":{"cats":[{"name":"Tom","age":6},{"name":"Kit","age":3}],"cat":{"name":"Kit"}}}
```

- Схема — текст SDL (`typeDefs` або `typePaths: ["./**/*.graphql"]`), резолвери прив'язуються до неї за іменами: `@Resolver("Cat")` — тип, `@Query()` — однойменне поле `Query` (або явне `@Query("cats")`), `@ResolveField("age")` — поле типу `Cat`. Помилка в імені не завжди помітна одразу: поле без резолвера просто читає властивість об'єкта й дає `null`.
- Аргументи приходять уже приведеними до типу схеми (`Int!` → `number`), бо їх перевіряє й перетворює GraphQL.
- TypeScript-типи для schema-first генерує `GraphQLDefinitionsFactory` (`definitions: { path: "src/graphql.ts", outputAs: "class" }`): класи можна використовувати як DTO з декораторами class-validator лише якщо вони не перезаписуються генерацією — тому валідацію зазвичай описують окремими класами.
- Code-first зручніший, коли схема і код в одному TS-проєкті (одне джерело правди, рефакторинг через IDE). Schema-first — коли схема узгоджується між командами до реалізації, коли кілька серверів різними мовами реалізують одну схему, або коли схема — публічний контракт, який рев'юють окремо від коду. В обох підходах варто тримати згенерований/вихідний `.graphql` у репозиторії й перевіряти несумісні зміни в CI (інструменти на кшталт GraphQL Inspector).

---

## 11. Тестування

Резолвер — звичайний провайдер, тож модульні тести викликають його методи напряму, підмінивши залежності. Наскрізні тести надсилають справжні GraphQL-документи на `/graphql` і перевіряють і `data`, і `errors`.

```ts
import { Injectable, Module } from "@nestjs/common";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { Args, Field, GraphQLModule, ID, Mutation, ObjectType, Query, Resolver } from "@nestjs/graphql";
import { Test } from "@nestjs/testing";
import assert from "node:assert/strict";

@ObjectType()
class Task {
  @Field(() => ID)
  id: string;

  @Field()
  title: string;

  @Field()
  done: boolean;
}

@Injectable()
class TasksService {
  private tasks: Task[] = [{ id: "t1", title: "Write tests", done: false }];

  findAll() {
    return this.tasks;
  }

  complete(id: string) {
    const task = this.tasks.find((t) => t.id === id);
    if (!task) return null;
    task.done = true;
    return task;
  }
}

@Resolver(() => Task)
class TasksResolver {
  constructor(private service: TasksService) {}

  @Query(() => [Task])
  tasks() {
    return this.service.findAll();
  }

  @Mutation(() => Task, { nullable: true })
  completeTask(@Args("id", { type: () => ID }) id: string) {
    return this.service.complete(id);
  }
}

@Module({
  imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true })],
  providers: [TasksResolver, TasksService],
})
class AppModule {}

const unit = await Test.createTestingModule({
  providers: [TasksResolver, { provide: TasksService, useValue: { findAll: () => [{ id: "x", title: "Stub", done: true }], complete: () => null } }],
}).compile();
const resolver = unit.get(TasksResolver);
assert.deepEqual(resolver.tasks(), [{ id: "x", title: "Stub", done: true }]);
assert.equal(resolver.completeTask("missing"), null);
console.log("unit: ok");

const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
const app = moduleRef.createNestApplication({ logger: false });
await app.listen(0);
const url = `${await app.getUrl()}/graphql`;
const execute = async (query: string, variables?: object) => {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query, variables }) });
  return { status: res.status, body: await res.json() };
};
const completed = await execute("mutation Complete($id: ID!) { completeTask(id: $id) { id done } }", { id: "t1" });
assert.equal(completed.status, 200);
assert.equal(completed.body.errors, undefined);
assert.deepEqual(completed.body.data, { completeTask: { id: "t1", done: true } });
const broken = await execute("{ tasks { id owner } }");
assert.equal(broken.status, 400);
assert.equal(broken.body.errors[0].extensions.code, "GRAPHQL_VALIDATION_FAILED");
console.log("e2e: ok");
await app.close();
```

```text
▶ unit: ok
▶ e2e: ok
```

- У наскрізному тесті перевіряйте `errors`: статус 200 нічого не гарантує, бо помилки резолверів теж приходять з 200.
- Тестуйте схему як контракт: знімок `printSchema(app.get(GraphQLSchemaHost).schema)` у тесті ловить випадкові зміни (поле стало non-null, зник аргумент), які зламають клієнтів.
- Для підписок у наскрізних тестах — клієнт `graphql-ws` з `webSocketImpl` (розділ 8); для DataLoader — лічильник викликів репозиторію (розділ 5).

---

## 12. Federation і вибір між GraphQL та REST

**Federation** (Apollo Federation 2) збирає єдиний граф із кількох незалежних GraphQL-сервісів (subgraphs): кожен сервіс володіє частиною типів і може розширювати типи інших сервісів за ключем (`@key(fields: "id")`), а шлюз (router) планує запит, розкладаючи його по сервісах. У Nest — `ApolloFederationDriver` для сервісу і `ApolloGatewayDriver` (або окремий Apollo Router) для шлюзу:

```ts
@ObjectType()
@Directive('@key(fields: "id")')
class User {
  @Field(() => ID)
  id: string;
}

@Resolver(() => User)
class UsersResolver {
  @ResolveReference()
  resolveReference(ref: { __typename: string; id: string }) {
    return this.users.findById(ref.id);
  }
}

GraphQLModule.forRoot<ApolloFederationDriverConfig>({ driver: ApolloFederationDriver, autoSchemaFile: { federation: 2 } });
GraphQLModule.forRoot<ApolloGatewayDriverConfig>({ driver: ApolloGatewayDriver, gateway: { supergraphSdl: new IntrospectAndCompose({ subgraphs: [{ name: "users", url: "http://users/graphql" }] }) } });
```

Federation має сенс, коли граф уже великий і його частинами володіють різні команди; для одного сервісу це зайва складність.

Коли GraphQL виграє:

- багато різних клієнтів (веб, мобільні, партнери) з різними потребами до тих самих даних;
- глибоко зв'язані дані, які інакше потребують багатьох REST-запитів або спеціальних «агрегуючих» маршрутів;
- швидка еволюція UI без змін бекенду; строгий контракт і генерація типів для клієнтів.

Коли REST простіший:

- прості CRUD-операції, публічні API для широкого кола споживачів, де звичні HTTP-кешування, статуси, інструменти;
- завантаження файлів (у GraphQL — окрема специфікація multipart і ризики CSRF; зазвичай файли вантажать окремим REST-маршрутом чи напряму в сховище за підписаним URL);
- внутрішні виклики між сервісами (gRPC чи повідомлення — [microservices.md](microservices.md)).

Один застосунок Nest може поєднувати обидва: ті самі сервіси використовуються контролерами й резолверами, а відмінності обмежені вхідним шаром.

---

## Кілька способів зрозуміти

**1. Як контролери, але для полів, а не маршрутів.** Контролер обробляє маршрут цілком; резолвер обробляє поле, і відповідь збирається з результатів багатьох резолверів. Звідси все інше: пайпи працюють з аргументами поля, guards і interceptors — навколо поля (і за замовчуванням лише кореневого), а помилка одного поля не валить інші.

**2. Через схему як договір.** Схема — опублікований контракт, перевірений до виконання: документ, що не відповідає їй, відхиляється без жодного рядка вашого коду. Все, що є в схемі, — публічне API: кожне поле можна запитати, кожен зв'язок пройти. Тому рішення «що поставити в схему» — це рішення про безпеку, продуктивність і сумісність, а не лише про зручність клієнта.

**3. Через дерево виконання.** Запит — дерево; виконання — обхід у ширину від кореня, де кожен вузол — виклик резолвера з батьківським об'єктом. Це пояснює N+1 (резолвер поля викликається для кожного елемента списку), DataLoader (збирає виклики одного рівня в пакет), спливання `null` (помилка піднімається вгору деревом до nullable-вузла) і складність (вартість документа — розмір дерева, помножений на розміри списків).

**4. Через перенесення відповідальності.** GraphQL переносить вибір форми даних з сервера на клієнта. Сервер отримує менше маршрутів і менше переговорів з фронтендом, але бере на себе те, що REST давав безкоштовно: обмеження довільних запитів (складність, глибина, пагінація), кешування (замість URL — ключі сутностей), авторизацію на рівні полів (замість маршрутів), моніторинг за назвами операцій (замість шляхів), стабільність контракту (замість версій — застарілі поля).

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| `@Field() count: number` | поле стає `Float` | `@Field(() => Int)` |
| guard на `@ResolveField` без `fieldResolverEnhancers` | guard мовчки не виконується, поле доступне всім | `fieldResolverEnhancers: ["guards"]` чи перевірка в резолвері |
| HTTP-guard (`switchToHttp`) у резолвері | `request` не знайдено, guard падає чи пропускає | `GqlExecutionContext.create(ctx).getContext().req` |
| `NotFoundException` як сигнал клієнту | код `INTERNAL_SERVER_ERROR` | `GraphQLError` з власним `code` або фільтр |
| довіра до повідомлень винятків | текст системних помилок іде клієнту | `formatError`, загальне повідомлення для невідомих помилок |
| стек у відповідях | `NODE_ENV` не `production` на сервері | `includeStacktraceInErrorResponses: false` |
| non-null на полі, що може не прийти | `null` спливає й стирає батька чи весь `data` | nullable для зв'язків і зовнішніх даних |
| запит до бази в резолвері поля | N+1 запитів | DataLoader у контексті запиту |
| глобальний DataLoader | дані одного користувача видно іншому, застарілий кеш | новий завантажувач на кожен запит |
| пакетна функція повертає рядки в порядку бази | автори переплутані між постами | розкласти результати за ключами |
| `PartialType` з `defaultValue` у базовому input | оновлення без поля скидає його до значення за замовчуванням | без `defaultValue` в базі чи окремий input |
| `PubSub` у пам'яті з кількома екземплярами | підписники на іншому екземплярі не отримують подій | Redis PubSub |
| підписка без `filter` | клієнт отримує події чужих кімнат | `filter` з перевіркою прав |
| перевірка `res.status === 200` в тестах | помилки резолверів теж 200 | перевіряти `errors` |
| немає ліміту складності, глибини, пагінації | один запит перевантажує сервер | complexity-плагін, `@Max` на `limit` |
| вклеювання значень у текст запиту | ін'єкції в документ, неможливість кешувати | змінні `$input` |
| завантаження файлів через GraphQL | складність, ризики CSRF | REST-маршрут або підписаний URL |

## Шпаргалка

```ts
GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: "schema.gql", sortSchema: true, context: ({ req }) => ({ req }), includeStacktraceInErrorResponses: false, formatError, fieldResolverEnhancers: ["guards"], subscriptions: { "graphql-ws": { onConnect } } })
GraphQLModule.forRootAsync<ApolloDriverConfig>({ driver: ApolloDriver, imports, inject, useFactory: (...deps) => options })
@ObjectType() @InputType() @ArgsType() @InterfaceType({ resolveType }) createUnionType({ name, types, resolveType }) registerEnumType(E, { name })
@Field(() => Int, { nullable: true | "items" | "itemsAndList", description, deprecationReason, complexity, defaultValue })
@Resolver(() => T) @Query(() => T) @Mutation(() => T) @Subscription(() => T, { filter, resolve }) @ResolveField(() => T)
@Args("id", { type: () => ID }) @Args() args: PageArgs @Args("input") input: CreateInput @Parent() @Context("user") @Info()
PartialType(Base, InputType) PickType OmitType IntersectionType
GqlExecutionContext.create(ctx).getContext() / getArgs() / getInfo() / getRoot()     GqlArgumentsHost.create(host)
@Catch(E) class F implements GqlExceptionFilter { catch(e, host) { return new GraphQLError(msg, { extensions: { code } }) } }
@Scalar("Date", () => Date) class DateScalar implements CustomScalar<string, Date> { parseValue serialize parseLiteral }
new DataLoader((keys) => batch(keys))  pubSub.publish(topic, { field: value })  pubSub.asyncIterableIterator(topic)
@Plugin() class P implements ApolloServerPlugin { async requestDidStart() { return { async didResolveOperation(ctx) {} } } }
printSchema(app.get(GraphQLSchemaHost).schema)
```

```text
документ невалідний → 400, резолвери не виконуються; помилка резолвера → 200 + errors + часткові data
HTTP-винятки: 400 BAD_REQUEST, 401 UNAUTHENTICATED, 403 FORBIDDEN, 422 BAD_USER_INPUT, решта INTERNAL_SERVER_ERROR
null у non-null полі спливає до найближчого nullable-батька
enhancers на @ResolveField — лише з fieldResolverEnhancers
DataLoader: новий на кожен запит, результат у порядку ключів
підписки: graphql-ws, токен у connectionParams, filter обов'язковий, PubSub у пам'яті — один процес
захист: складність, глибина, пагінація, CSRF-заголовки, persisted queries, formatError
```

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { Field, GraphQLModule, GraphQLSchemaHost, Int, ObjectType, Query, Resolver } from "@nestjs/graphql";
import { GraphQLObjectType } from "graphql";

@ObjectType()
class Product {
  @Field()
  price: number;

  @Field(() => Int)
  stock: number;

  @Field()
  name: string;

  @Field()
  active: boolean;

  @Field(() => [Int], { nullable: true })
  sizes?: number[];
}

@Resolver()
class ProductsResolver {
  @Query(() => Product)
  product() {
    return { price: 9.99, stock: 3, name: "Pen", active: true };
  }
}

@Module({ imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true })], providers: [ProductsResolver] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.init();
const type = app.get(GraphQLSchemaHost).schema.getType("Product") as GraphQLObjectType;
for (const [name, field] of Object.entries(type.getFields())) console.log(name, String(field.type));
await app.close();
```

**2.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { Field, GraphQLModule, GraphQLSchemaHost, ObjectType, Query, Resolver } from "@nestjs/graphql";
import { GraphQLObjectType } from "graphql";

@ObjectType()
class Lists {
  @Field(() => [String])
  a: string[];

  @Field(() => [String], { nullable: true })
  b?: string[];

  @Field(() => [String], { nullable: "items" })
  c: (string | null)[];

  @Field(() => [String], { nullable: "itemsAndList" })
  d?: (string | null)[];
}

@Resolver()
class ListsResolver {
  @Query(() => Lists)
  lists() {
    return { a: ["x"], c: [null] };
  }
}

@Module({ imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true })], providers: [ListsResolver] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const type = app.get(GraphQLSchemaHost).schema.getType("Lists") as GraphQLObjectType;
console.log(Object.values(type.getFields()).map((f) => `${f.name}: ${f.type}`).join(", "));
const res = await fetch(`${await app.getUrl()}/graphql`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: "{ lists { a b c d } }" }) });
console.log(await res.text());
await app.close();
```

**3.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { Field, GraphQLModule, ObjectType, Query, Resolver } from "@nestjs/graphql";

let resolverCalls = 0;

@ObjectType()
class Account {
  @Field()
  login: string;

  passwordHash: string;
}

@Resolver()
class AccountsResolver {
  @Query(() => Account)
  account() {
    resolverCalls++;
    return { login: "ann", passwordHash: "$2b$10$abc" };
  }
}

@Module({ imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true, includeStacktraceInErrorResponses: false })], providers: [AccountsResolver] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = `${await app.getUrl()}/graphql`;
for (const query of ["{ account { login } }", "{ account { login passwordHash } }"]) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query }) });
  const body = await res.json();
  console.log(res.status, JSON.stringify(body.data ?? body.errors[0].message));
}
console.log("resolver calls:", resolverCalls);
await app.close();
```

**4.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { Args, GraphQLModule, Query, Resolver, registerEnumType } from "@nestjs/graphql";

enum Status { ACTIVE = "active", BLOCKED = "blocked" }
registerEnumType(Status, { name: "Status" });

@Resolver()
class StatusResolver {
  @Query(() => Status)
  flip(@Args("status", { type: () => Status }) status: Status) {
    console.log("resolver got", JSON.stringify(status));
    return status === Status.ACTIVE ? Status.BLOCKED : Status.ACTIVE;
  }
}

@Module({ imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true, includeStacktraceInErrorResponses: false })], providers: [StatusResolver] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = `${await app.getUrl()}/graphql`;
const run = async (query: string, variables?: object) => {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query, variables }) });
  const body = await res.json();
  console.log(res.status, JSON.stringify(body.data ?? body.errors[0].message));
};
await run("{ flip(status: ACTIVE) }");
await run('query($s: Status!) { flip(status: $s) }', { s: "BLOCKED" });
await run('query($s: Status!) { flip(status: $s) }', { s: "blocked" });
await app.close();
```

**5.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { Mutation, GraphQLModule, Query, Resolver, Int, Args } from "@nestjs/graphql";

const log: string[] = [];
const work = async (name: string, ms: number) => {
  log.push(`start ${name}`);
  await new Promise((resolve) => setTimeout(resolve, ms));
  log.push(`end ${name}`);
  return name;
};

@Resolver()
class WorkResolver {
  @Query(() => String)
  read(@Args("name") name: string, @Args("ms", { type: () => Int }) ms: number) {
    return work(name, ms);
  }

  @Mutation(() => String)
  write(@Args("name") name: string, @Args("ms", { type: () => Int }) ms: number) {
    return work(name, ms);
  }
}

@Module({ imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true })], providers: [WorkResolver] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = `${await app.getUrl()}/graphql`;
for (const query of ['{ a: read(name: "q1", ms: 60) b: read(name: "q2", ms: 10) }', 'mutation { a: write(name: "m1", ms: 60) b: write(name: "m2", ms: 10) }']) {
  log.length = 0;
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query }) });
  console.log(JSON.stringify((await res.json()).data), "|", log.join(", "));
}
await app.close();
```

**6.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { Args, Field, GraphQLModule, Int, ObjectType, Query, Resolver } from "@nestjs/graphql";

@ObjectType()
class City {
  @Field()
  name: string;

  @Field(() => Int)
  population: number;
}

const cities: Record<string, City> = { kyiv: { name: "Kyiv", population: 2950000 }, lviv: { name: "Lviv", population: 717000 } };
let calls = 0;

@Resolver()
class CitiesResolver {
  @Query(() => City, { nullable: true })
  city(@Args("code") code: string) {
    calls++;
    return cities[code];
  }
}

@Module({ imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true })], providers: [CitiesResolver] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const query = '{ capital: city(code: "kyiv") { name } west: city(code: "lviv") { title: name population } again: city(code: "kyiv") { name } }';
const res = await fetch(`${await app.getUrl()}/graphql`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query }) });
console.log(await res.text());
console.log("calls:", calls);
await app.close();
```

**7.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { Args, GraphQLModule, Int, Query, Resolver } from "@nestjs/graphql";

@Resolver()
class MathResolver {
  @Query(() => Int)
  double(@Args("n", { type: () => Int }) n: number) {
    return n * 2;
  }
}

@Module({ imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true, includeStacktraceInErrorResponses: false })], providers: [MathResolver] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = `${await app.getUrl()}/graphql`;
const query = "query Double($n: Int!) { double(n: $n) }";
for (const variables of [{ n: 21 }, {}, { n: "21" }, { n: 2.5 }, { n: 3000000000 }]) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query, variables }) });
  const body = await res.json();
  console.log(JSON.stringify(variables), res.status, body.data ? JSON.stringify(body.data) : `${body.errors[0].extensions.code}: ${body.errors[0].message}`);
}
await app.close();
```

**8.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { Args, ArgsType, Field, GraphQLModule, Int, Query, Resolver } from "@nestjs/graphql";

@ArgsType()
class SearchArgs {
  @Field({ defaultValue: "" })
  text: string;

  @Field(() => Int, { defaultValue: 20 })
  limit: number;

  @Field({ nullable: true })
  sort?: string;
}

@Resolver()
class SearchResolver {
  @Query(() => String)
  search(@Args() args: SearchArgs) {
    return JSON.stringify(args);
  }
}

@Module({ imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true })], providers: [SearchResolver] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = `${await app.getUrl()}/graphql`;
for (const query of ["{ search }", '{ search(text: "nest", sort: "date") }', "{ search(limit: 5, sort: null) }"]) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query }) });
  console.log((await res.json()).data.search);
}
await app.close();
```

**9.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { Field, GraphQLModule, Int, ObjectType, Parent, Query, ResolveField, Resolver } from "@nestjs/graphql";

let statsCalls = 0;

@ObjectType()
class Repo {
  @Field()
  name: string;
}

@Resolver(() => Repo)
class ReposResolver {
  @Query(() => [Repo])
  repos() {
    return [{ name: "nest" }, { name: "graphql-js" }, { name: "dataloader" }];
  }

  @ResolveField(() => Int)
  stars(@Parent() repo: Repo) {
    statsCalls++;
    return repo.name.length * 1000;
  }
}

@Module({ imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true })], providers: [ReposResolver] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = `${await app.getUrl()}/graphql`;
for (const query of ["{ repos { name } }", "{ repos { name stars } }", "{ repos { a: stars b: stars } }"]) {
  statsCalls = 0;
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query }) });
  console.log(JSON.stringify((await res.json()).data), "stars calls:", statsCalls);
}
await app.close();
```

**10.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { Args, CustomScalar, GraphQLModule, Query, Resolver, Scalar } from "@nestjs/graphql";
import { GraphQLError, Kind, ValueNode } from "graphql";

class Money {
  constructor(readonly cents: number) {}
}

@Scalar("Money", () => Money)
class MoneyScalar implements CustomScalar<string, Money> {
  description = "Amount like 12.34";

  parseValue(value: unknown) {
    if (typeof value !== "string" || !/^\d+\.\d{2}$/.test(value)) throw new GraphQLError("Money must look like 12.34");
    return new Money(Math.round(Number(value) * 100));
  }

  serialize(value: unknown) {
    return ((value as Money).cents / 100).toFixed(2);
  }

  parseLiteral(ast: ValueNode) {
    if (ast.kind !== Kind.STRING) throw new GraphQLError("Money must be a string");
    return this.parseValue(ast.value);
  }
}

@Resolver()
class PriceResolver {
  @Query(() => Money)
  withVat(@Args("amount", { type: () => Money }) amount: Money) {
    console.log("resolver got", amount instanceof Money, amount.cents);
    return new Money(Math.round(amount.cents * 1.2));
  }
}

@Module({ imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true, includeStacktraceInErrorResponses: false })], providers: [PriceResolver, MoneyScalar] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = `${await app.getUrl()}/graphql`;
const run = async (query: string, variables?: object) => {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query, variables }) });
  const body = await res.json();
  console.log(res.status, JSON.stringify(body.data ?? body.errors[0].message));
};
await run('{ withVat(amount: "10.00") }');
await run("query($a: Money!) { withVat(amount: $a) }", { a: "0.99" });
await run("query($a: Money!) { withVat(amount: $a) }", { a: "abc" });
await run("{ withVat(amount: 10) }");
await app.close();
```

**11.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { Field, GraphQLModule, ObjectType, Query, Resolver } from "@nestjs/graphql";

@ObjectType()
class Settings {
  @Field()
  theme: string;

  @Field({ nullable: true })
  locale?: string;
}

@Resolver()
class SettingsResolver {
  @Query(() => Settings)
  settings() {
    return { locale: "uk" };
  }

  @Query(() => Settings, { nullable: true })
  maybeSettings() {
    return { locale: "en" };
  }

  @Query(() => String)
  version() {
    return "1.0";
  }
}

@Module({ imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true, includeStacktraceInErrorResponses: false })], providers: [SettingsResolver] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = `${await app.getUrl()}/graphql`;
for (const query of ["{ version maybeSettings { theme locale } }", "{ version settings { theme locale } }"]) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query }) });
  const body = await res.json();
  console.log(res.status, JSON.stringify(body.data), body.errors?.map((e: { message: string }) => e.message));
}
await app.close();
```

**12.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { Field, GraphQLModule, ID, ObjectType, Query, Resolver, createUnionType } from "@nestjs/graphql";

@ObjectType()
class Photo {
  @Field(() => ID)
  id: string;

  @Field()
  url: string;
}

@ObjectType()
class Note {
  @Field(() => ID)
  id: string;

  @Field()
  text: string;
}

const FeedItem = createUnionType({ name: "FeedItem", types: () => [Photo, Note] as const });

@Resolver()
class FeedResolver {
  @Query(() => [FeedItem])
  feed() {
    const photo = Object.assign(new Photo(), { id: "1", url: "/a.png" });
    const note = Object.assign(new Note(), { id: "2", text: "hi" });
    return [photo, note];
  }
}

@Module({ imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true, includeStacktraceInErrorResponses: false })], providers: [FeedResolver] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = `${await app.getUrl()}/graphql`;
for (const query of ["{ feed { __typename ... on Photo { url } ... on Note { text } } }", "{ feed { id } }", "{ feed { ... on Photo { id url } } }"]) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query }) });
  const body = await res.json();
  console.log(res.status, JSON.stringify(body.data ?? body.errors[0].message));
}
await app.close();
```

### Рівень 2. Контекст, enhancers і помилки

**13.** Що виведе програма?

```ts
import { CallHandler, ExecutionContext, Injectable, Module, NestInterceptor, UseInterceptors } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { Field, GqlExecutionContext, GraphQLModule, ObjectType, Parent, Query, ResolveField, Resolver } from "@nestjs/graphql";

const calls: string[] = [];

@Injectable()
class CountInterceptor implements NestInterceptor {
  intercept(ctx: ExecutionContext, next: CallHandler) {
    calls.push(GqlExecutionContext.create(ctx).getInfo().fieldName);
    return next.handle();
  }
}

@ObjectType()
class Item {
  @Field()
  name: string;
}

@Resolver(() => Item)
@UseInterceptors(CountInterceptor)
class ItemsResolver {
  @Query(() => [Item])
  items() {
    return [{ name: "a" }, { name: "b" }, { name: "c" }];
  }

  @ResolveField(() => String)
  upper(@Parent() item: Item) {
    return item.name.toUpperCase();
  }
}

for (const fieldResolverEnhancers of [[], ["interceptors"]] as ("interceptors")[][]) {
  @Module({ imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true, fieldResolverEnhancers })], providers: [ItemsResolver] })
  class AppModule {}

  const app = await NestFactory.create(AppModule, { logger: false });
  await app.listen(0);
  calls.length = 0;
  await fetch(`${await app.getUrl()}/graphql`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: "{ items { name upper } }" }) });
  console.log(JSON.stringify(fieldResolverEnhancers), calls.join(","));
  await app.close();
}
```

**14.** Що виведе програма?

```ts
import { ConflictException, HttpException, HttpStatus, Module, NotFoundException } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { Args, GraphQLModule, Query, Resolver } from "@nestjs/graphql";
import { GraphQLError } from "graphql";

@Resolver()
class SignupResolver {
  @Query(() => String, { nullable: true })
  signup(@Args("email") email: string) {
    if (email === "taken@x.dev") throw new ConflictException("Email already registered");
    if (email === "spam@x.dev") throw new HttpException("Slow down", HttpStatus.TOO_MANY_REQUESTS);
    if (email === "ghost@x.dev") throw new NotFoundException("Invite not found");
    throw new GraphQLError("Email already registered", { extensions: { code: "EMAIL_TAKEN" } });
  }
}

@Module({ imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true, includeStacktraceInErrorResponses: false })], providers: [SignupResolver] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = `${await app.getUrl()}/graphql`;
for (const email of ["taken@x.dev", "spam@x.dev", "ghost@x.dev", "other@x.dev"]) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: `{ signup(email: "${email}") }` }) });
  const [error] = (await res.json()).errors;
  console.log(email, res.status, error.extensions.code, error.extensions.status ?? "-");
}
await app.close();
```

**15.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { Field, GraphQLModule, ObjectType, Query, Resolver } from "@nestjs/graphql";

@ObjectType()
class Member {
  @Field()
  name: string;

  @Field()
  email: string;
}

@ObjectType()
class Team {
  @Field()
  title: string;

  @Field(() => [Member])
  strict: Member[];

  @Field(() => [Member], { nullable: "items" })
  lenient: (Member | null)[];
}

const members = [{ name: "Ann", email: "ann@x.dev" }, { name: "Bob", email: null }];

@Resolver()
class TeamResolver {
  @Query(() => Team, { nullable: true })
  team() {
    return { title: "Core", strict: members, lenient: members };
  }
}

@Module({ imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true, includeStacktraceInErrorResponses: false })], providers: [TeamResolver] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = `${await app.getUrl()}/graphql`;
for (const query of ["{ team { title lenient { name email } } }", "{ team { title strict { name email } } }"]) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query }) });
  const body = await res.json();
  console.log(JSON.stringify(body.data), body.errors.map((e: { path: string[] }) => e.path.join(".")));
}
await app.close();
```

**16.** Що виведе програма?

```ts
import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Module, NotFoundException } from "@nestjs/common";
import { APP_FILTER, NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { GraphQLModule, Query, Resolver } from "@nestjs/graphql";
import type { Response } from "express";

@Catch(HttpException)
class JsonHttpFilter implements ExceptionFilter {
  catch(exception: HttpException, host: ArgumentsHost) {
    console.log("filter context:", host.getType());
    const response = host.switchToHttp().getResponse<Response>();
    response.status(exception.getStatus()).json({ error: exception.message });
  }
}

@Resolver()
class ProfileResolver {
  @Query(() => String, { nullable: true })
  profile() {
    throw new NotFoundException("Profile not found");
  }
}

@Module({
  imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true, includeStacktraceInErrorResponses: false })],
  providers: [ProfileResolver, { provide: APP_FILTER, useClass: JsonHttpFilter }],
})
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const res = await fetch(`${await app.getUrl()}/graphql`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: "{ profile }" }) });
console.log(res.status, await res.text());
await app.close();
```

**17.** Що виведе програма?

```ts
import { Module, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { Args, Field, GraphQLModule, InputType, Mutation, Query, Resolver } from "@nestjs/graphql";
import { IsEmail } from "class-validator";

@InputType()
class InviteInput {
  @Field()
  @IsEmail()
  email: string;

  normalized() {
    return this.email.toLowerCase();
  }
}

@Resolver()
class InviteResolver {
  @Query(() => String)
  ping() {
    return "pong";
  }

  @Mutation(() => String)
  invite(@Args("input") input: InviteInput) {
    return `${input instanceof InviteInput} ${typeof input.normalized}`;
  }
}

for (const transform of [false, true]) {
  @Module({ imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true, includeStacktraceInErrorResponses: false })], providers: [InviteResolver] })
  class AppModule {}

  const app = await NestFactory.create(AppModule, { logger: false });
  app.useGlobalPipes(new ValidationPipe({ transform }));
  await app.listen(0);
  const res = await fetch(`${await app.getUrl()}/graphql`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: 'mutation { invite(input: { email: "Ann@X.dev" }) }' }) });
  console.log(`transform=${transform}:`, JSON.stringify((await res.json()).data));
  await app.close();
}
```

**18.** Що виведе програма?

```ts
import { Module, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { Args, Field, GraphQLModule, InputType, Mutation, ObjectType, PartialType, Query, Resolver } from "@nestjs/graphql";

@ObjectType()
class Article {
  @Field()
  title: string;

  @Field()
  status: string;
}

@InputType()
class CreateArticleInput {
  @Field()
  title: string;

  @Field({ defaultValue: "draft" })
  status: string;
}

@InputType()
class UpdateArticleInput extends PartialType(CreateArticleInput, InputType) {}

const article: Article = { title: "GraphQL", status: "published" };

@Resolver()
class ArticleResolver {
  @Query(() => Article)
  article() {
    return article;
  }

  @Mutation(() => Article)
  updateArticle(@Args("input") input: UpdateArticleInput) {
    console.log("input:", JSON.stringify(input));
    return Object.assign(article, input);
  }
}

@Module({ imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true })], providers: [ArticleResolver] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
app.useGlobalPipes(new ValidationPipe({ transform: true }));
await app.listen(0);
const res = await fetch(`${await app.getUrl()}/graphql`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: 'mutation { updateArticle(input: { title: "GraphQL in depth" }) { title status } }' }) });
console.log(JSON.stringify((await res.json()).data));
await app.close();
```

**19.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { Context, GraphQLModule, Query, Resolver } from "@nestjs/graphql";

let contextsCreated = 0;

@Resolver()
class ContextResolver {
  @Query(() => String)
  first(@Context() ctx: { requestNo: number; touched: string[] }) {
    ctx.touched.push("first");
    return `request ${ctx.requestNo}: ${ctx.touched.join(",")}`;
  }

  @Query(() => String)
  second(@Context() ctx: { requestNo: number; touched: string[] }) {
    ctx.touched.push("second");
    return `request ${ctx.requestNo}: ${ctx.touched.join(",")}`;
  }
}

@Module({
  imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true, context: () => ({ requestNo: ++contextsCreated, touched: [] }) })],
  providers: [ContextResolver],
})
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = `${await app.getUrl()}/graphql`;
for (const query of ["{ first second }", "{ second first }"]) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query }) });
  console.log(JSON.stringify((await res.json()).data));
}
console.log("contexts:", contextsCreated);
await app.close();
```

**20.** Що виведе програма?

```ts
import { Injectable, Module, Scope } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { GraphQLModule, Query, Resolver } from "@nestjs/graphql";

let trackers = 0;
let resolvers = 0;

@Injectable({ scope: Scope.REQUEST })
class RequestTracker {
  readonly id = ++trackers;
}

@Resolver()
class TrackerResolver {
  constructor(private tracker: RequestTracker) {
    resolvers++;
  }

  @Query(() => String)
  a() {
    return `tracker ${this.tracker.id}`;
  }

  @Query(() => String)
  b() {
    return `tracker ${this.tracker.id}`;
  }
}

@Module({ imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true })], providers: [TrackerResolver, RequestTracker] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = `${await app.getUrl()}/graphql`;
for (let i = 0; i < 3; i++) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: "{ a b }" }) });
  console.log(JSON.stringify((await res.json()).data));
}
console.log("trackers:", trackers, "resolver instances:", resolvers);
await app.close();
```

**21.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { GraphQLModule, Query, Resolver } from "@nestjs/graphql";

@Resolver()
class DbResolver {
  @Query(() => String)
  report() {
    throw new Error("relation \"payments_2026\" does not exist (host=10.0.3.7 user=billing)");
  }
}

for (const NODE_ENV of ["development", "production"]) {
  process.env.NODE_ENV = NODE_ENV;

  @Module({ imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true })], providers: [DbResolver] })
  class AppModule {}

  const app = await NestFactory.create(AppModule, { logger: false });
  await app.listen(0);
  const res = await fetch(`${await app.getUrl()}/graphql`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: "{ report }" }) });
  const [error] = (await res.json()).errors;
  console.log(NODE_ENV, "|", error.message, "| stacktrace:", Array.isArray(error.extensions.stacktrace));
  await app.close();
}
```

**22.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { Field, GraphQLModule, ObjectType, Query, Resolver, ResolveField, Parent } from "@nestjs/graphql";

@ObjectType()
class Order {
  @Field()
  id: string;
}

@Resolver(() => Order)
class OrdersResolver {
  @Query(() => [Order])
  orders() {
    return [{ id: "o1" }, { id: "o2" }];
  }

  @ResolveField(() => String, { nullable: true })
  shipping(@Parent() order: Order) {
    if (order.id === "o2") throw new Error("Shipping service timeout");
    return "in transit";
  }
}

@Module({ imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true, includeStacktraceInErrorResponses: false })], providers: [OrdersResolver] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const res = await fetch(`${await app.getUrl()}/graphql`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: "{ orders { id shipping } }" }) });
const body = await res.json();
console.log(res.status, JSON.stringify(body.data));
console.log(body.errors.map((e: { path: (string | number)[]; message: string }) => `${e.path.join(".")} → ${e.message}`));
await app.close();
```

**23.** Що виведе програма?

```ts
import { ArgumentsHost, Catch, Module } from "@nestjs/common";
import { APP_FILTER, NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { Args, GqlArgumentsHost, GqlExceptionFilter, GraphQLModule, Int, Query, Resolver } from "@nestjs/graphql";
import { GraphQLError } from "graphql";

class InsufficientFunds extends Error {
  constructor(readonly missing: number) {
    super("Insufficient funds");
  }
}

@Catch(InsufficientFunds)
class FundsFilter implements GqlExceptionFilter {
  catch(error: InsufficientFunds, host: ArgumentsHost) {
    const { fieldName } = GqlArgumentsHost.create(host).getInfo();
    return new GraphQLError(error.message, { extensions: { code: "INSUFFICIENT_FUNDS", missing: error.missing, field: fieldName } });
  }
}

@Resolver()
class WalletResolver {
  @Query(() => Int, { nullable: true })
  withdraw(@Args("amount", { type: () => Int }) amount: number) {
    const balance = 100;
    if (amount > balance) throw new InsufficientFunds(amount - balance);
    return balance - amount;
  }
}

@Module({
  imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true, includeStacktraceInErrorResponses: false })],
  providers: [WalletResolver, { provide: APP_FILTER, useClass: FundsFilter }],
})
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const res = await fetch(`${await app.getUrl()}/graphql`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: "{ small: withdraw(amount: 30) big: withdraw(amount: 250) }" }) });
const body = await res.json();
console.log(JSON.stringify(body.data));
console.log(JSON.stringify(body.errors[0].extensions));
await app.close();
```

### Рівень 3. DataLoader, підписки й захист

**24.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { Context, Field, GraphQLModule, ObjectType, Parent, Query, ResolveField, Resolver } from "@nestjs/graphql";
import DataLoader from "dataloader";

const usersTable = [{ id: "u1", name: "Ann" }, { id: "u2", name: "Bob" }, { id: "u3", name: "Cid" }];

const selectUsersByIds = (ids: readonly string[]) => usersTable.filter((u) => ids.includes(u.id));

@ObjectType()
class Comment {
  @Field()
  text: string;

  authorId: string;
}

@Resolver(() => Comment)
class CommentsResolver {
  @Query(() => [Comment])
  comments() {
    return [{ text: "first", authorId: "u3" }, { text: "second", authorId: "u1" }, { text: "third", authorId: "u2" }];
  }

  @ResolveField(() => String)
  async author(@Parent() comment: Comment, @Context("users") users: DataLoader<string, { name: string }>) {
    return (await users.load(comment.authorId)).name;
  }
}

@Module({
  imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true, context: () => ({ users: new DataLoader(async (ids: readonly string[]) => selectUsersByIds(ids)) }) })],
  providers: [CommentsResolver],
})
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const res = await fetch(`${await app.getUrl()}/graphql`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: "{ comments { text author } }" }) });
console.log(JSON.stringify((await res.json()).data));
await app.close();
```

**25.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { Context, Field, GraphQLModule, ObjectType, Parent, Query, ResolveField, Resolver } from "@nestjs/graphql";
import DataLoader from "dataloader";

const products = [{ sku: "A", title: "Lamp" }, { sku: "B", title: "Desk" }];

@ObjectType()
class Line {
  @Field()
  sku: string;
}

@Resolver(() => Line)
class LinesResolver {
  @Query(() => [Line])
  lines() {
    return [{ sku: "A" }, { sku: "Z" }, { sku: "B" }];
  }

  @ResolveField(() => String, { nullable: true })
  async title(@Parent() line: Line, @Context("products") loader: DataLoader<string, { title: string }>) {
    return (await loader.load(line.sku))?.title;
  }
}

@Module({
  imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true, includeStacktraceInErrorResponses: false, context: () => ({ products: new DataLoader(async (skus: readonly string[]) => products.filter((p) => skus.includes(p.sku))) }) })],
  providers: [LinesResolver],
})
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const res = await fetch(`${await app.getUrl()}/graphql`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: "{ lines { sku title } }" }) });
const body = await res.json();
console.log(JSON.stringify(body.data));
console.log(body.errors?.length, body.errors?.[0].message.slice(0, 120));
await app.close();
```

**26.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { Args, GraphQLModule, Mutation, Query, Resolver } from "@nestjs/graphql";
import DataLoader from "dataloader";

const prices = new Map([["A", 10]]);
const sharedLoader = new DataLoader(async (skus: readonly string[]) => skus.map((sku) => prices.get(sku) ?? null));

@Resolver()
class PricesResolver {
  @Query(() => Number, { nullable: true })
  price(@Args("sku") sku: string) {
    return sharedLoader.load(sku);
  }

  @Mutation(() => Boolean)
  setPrice(@Args("sku") sku: string, @Args("value") value: number) {
    prices.set(sku, value);
    return true;
  }
}

@Module({ imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true })], providers: [PricesResolver] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = `${await app.getUrl()}/graphql`;
const run = async (query: string) => {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query }) });
  return JSON.stringify((await res.json()).data);
};
console.log(await run('{ price(sku: "A") }'));
console.log(await run('mutation { setPrice(sku: "A", value: 99) }'));
console.log(await run('{ price(sku: "A") }'));
await app.close();
```

**27.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { Context, Field, GraphQLModule, Int, ObjectType, Parent, Query, ResolveField, Resolver } from "@nestjs/graphql";
import DataLoader from "dataloader";

const batches: number[][] = [];

@ObjectType()
class Task {
  @Field(() => Int)
  id: number;

  ownerId: number;
}

@Resolver(() => Task)
class TasksResolver {
  @Query(() => [Task])
  tasks() {
    return [1, 2, 3, 4].map((id) => ({ id, ownerId: id % 2 === 0 ? 20 : 10 }));
  }

  @ResolveField(() => Int)
  async owner(@Parent() task: Task, @Context("owners") owners: DataLoader<number, number>) {
    return owners.load(task.ownerId);
  }

  @ResolveField(() => Int)
  async slowOwner(@Parent() task: Task, @Context("owners") owners: DataLoader<number, number>) {
    await new Promise((resolve) => setTimeout(resolve, task.id * 5));
    return owners.load(task.ownerId + task.id);
  }
}

@Module({
  imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true, context: () => ({ owners: new DataLoader(async (ids: readonly number[]) => { batches.push([...ids]); return ids; }) }) })],
  providers: [TasksResolver],
})
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = `${await app.getUrl()}/graphql`;
for (const query of ["{ tasks { owner } }", "{ tasks { owner again: owner } }", "{ tasks { slowOwner } }"]) {
  batches.length = 0;
  await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query }) });
  console.log(query, "→", JSON.stringify(batches));
}
await app.close();
```

**28.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { Args, GraphQLModule, Mutation, Query, Resolver, Subscription } from "@nestjs/graphql";
import { PubSub } from "graphql-subscriptions";
import { createClient } from "graphql-ws";

const pubSub = new PubSub();

@Resolver()
class OrdersResolver {
  @Query(() => String)
  ping() {
    return "pong";
  }

  @Mutation(() => Boolean)
  async updateOrder(@Args("customer") customer: string, @Args("status") status: string) {
    await pubSub.publish("orderUpdated", { orderUpdated: `${customer}: ${status}` });
    return true;
  }

  @Subscription(() => String)
  orderUpdated(@Args("customer") customer: string) {
    return pubSub.asyncIterableIterator("orderUpdated");
  }
}

@Module({ imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true, subscriptions: { "graphql-ws": true } })], providers: [OrdersResolver] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = `${await app.getUrl()}/graphql`;
const client = createClient({ url: url.replace("http", "ws"), webSocketImpl: WebSocket, retryAttempts: 0 });
const received: string[] = [];
const done = new Promise<void>((resolve) => {
  client.subscribe({ query: 'subscription { orderUpdated(customer: "ann") }' }, {
    next: (value) => {
      received.push(String(value.data?.orderUpdated));
      if (received.length === 2) resolve();
    },
    error: () => resolve(),
    complete: () => resolve(),
  });
});
await new Promise((resolve) => setTimeout(resolve, 200));
for (const customer of ["bob", "ann"]) {
  await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: `mutation { updateOrder(customer: "${customer}", status: "shipped") }` }) });
}
await done;
console.log(received);
await client.dispose();
await app.close();
```

**29.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { Args, GraphQLModule, Mutation, Query, Resolver, Subscription } from "@nestjs/graphql";
import { PubSub } from "graphql-subscriptions";
import { createClient } from "graphql-ws";

const pubSub = new PubSub();

@Resolver()
class AlertsResolver {
  @Query(() => String)
  ping() {
    return "pong";
  }

  @Mutation(() => Boolean)
  async raise(@Args("text") text: string) {
    await pubSub.publish("alerts", text);
    await pubSub.publish("alerts", { alertRaised: text });
    return true;
  }

  @Subscription(() => String)
  alertRaised() {
    return pubSub.asyncIterableIterator("alerts");
  }
}

@Module({ imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true, includeStacktraceInErrorResponses: false, subscriptions: { "graphql-ws": true } })], providers: [AlertsResolver] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = `${await app.getUrl()}/graphql`;
const client = createClient({ url: url.replace("http", "ws"), webSocketImpl: WebSocket, retryAttempts: 0 });
const received: string[] = [];
const done = new Promise<void>((resolve) => {
  client.subscribe({ query: "subscription { alertRaised }" }, {
    next: (value) => {
      received.push(JSON.stringify(value));
      if (received.length === 2) resolve();
    },
    error: () => resolve(),
    complete: () => resolve(),
  });
});
await new Promise((resolve) => setTimeout(resolve, 200));
await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: 'mutation { raise(text: "disk full") }' }) });
await done;
console.log(received.join("\n"));
await client.dispose();
await app.close();
```

**30.** Що виведе програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { Args, ComplexityEstimatorArgs, Field, GraphQLModule, GraphQLSchemaHost, Int, ObjectType, Query, ResolveField, Resolver } from "@nestjs/graphql";
import { fieldExtensionsEstimator, getComplexity, simpleEstimator } from "graphql-query-complexity";
import { parse } from "graphql";

@ObjectType()
class Review {
  @Field()
  text: string;

  @Field()
  rating: number;
}

@ObjectType()
class Movie {
  @Field()
  title: string;
}

@Resolver(() => Movie)
class MoviesResolver {
  @Query(() => [Movie], { complexity: ({ args, childComplexity }: ComplexityEstimatorArgs) => args.first * childComplexity })
  movies(@Args("first", { type: () => Int }) first: number) {
    return [];
  }

  @ResolveField(() => [Review], { complexity: ({ args, childComplexity }: ComplexityEstimatorArgs) => args.first * childComplexity })
  reviews(@Args("first", { type: () => Int }) first: number) {
    return [];
  }
}

@Module({ imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true })], providers: [MoviesResolver] })
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false });
await app.init();
const schema = app.get(GraphQLSchemaHost).schema;
for (const query of ["{ movies(first: 10) { title } }", "{ movies(first: 10) { title reviews(first: 5) { text rating } } }", "{ movies(first: 100) { reviews(first: 100) { text } } }"]) {
  console.log(getComplexity({ schema, query: parse(query), variables: {}, estimators: [fieldExtensionsEstimator(), simpleEstimator({ defaultComplexity: 1 })] }), query);
}
await app.close();
```

### Рівень 4. Питання

**31.** Коли варто обирати GraphQL, а коли REST?

**32.** Що таке проблема N+1 у GraphQL і як DataLoader її вирішує? Які вимоги до його використання?

**33.** Як організувати авторизацію в GraphQL-API на Nest?

**34.** Як проєктувати помилки в GraphQL-API: масив `errors` чи помилки як дані?

**35.** Як розвивати GraphQL-схему без поломки клієнтів?

**36.** Як захистити публічний GraphQL-API від зловживань?

**37.** Чим відрізняються offset- і cursor-пагінація, і як виглядає Relay connection?

### Рівень 5. Практика

**38.** Напишіть каталог книжок: тип `Book` (`id: ID!`, `title`, `year: Int!`, `genre: Genre!` з enum `FANTASY`/`SCIENCE`), запит `books(genre: Genre)` з необов'язковим фільтром і мутацію `addBook(input: AddBookInput!)`, де `title` має 2–100 символів, а `year` — від 1450 до 2100 (class-validator). Надішліть запит усіх книжок, книжок жанру, успішну мутацію й мутацію з невалідними даними; для помилки надрукуйте код і список порушень.

**39.** Створіть скаляр `Email`: приймає лише рядок з `@` і крапкою в домені, зберігає й віддає його в нижньому регістрі. Запит `normalize(email: Email!): Email!` повертає отримане значення. Перевірте значення у змінній, літерал у документі й невалідне значення.

**40.** Реалізуйте автентифікацію: фабрика контексту читає `authorization: Bearer <token>` і за словником токенів кладе в контекст користувача; декоратор `@CurrentUser()` дістає його в резолвері; `GqlAuthGuard` відхиляє запит без користувача з `UnauthorizedException`. Запит `me` повертає `id` і `name`, а `publicInfo` доступний усім. Перевірте запит без токена, з невідомим і з правильним токеном.

**41.** Поле `Post.comments` має завантажуватися через DataLoader «один до багатьох»: пакетна функція отримує масив ідентифікаторів постів, робить один «запит» (лічильник) до масиву коментарів і повертає для кожного поста масив його коментарів у порядку ключів (порожній масив для постів без коментарів). Надрукуйте результат і кількість запитів.

**42.** Реалізуйте курсорну пагінацію в стилі Relay: `posts(first: Int! = 3, after: String): PostConnection!` з `edges { cursor node { id title } }` і `pageInfo { hasNextPage endCursor }`. Курсор — base64 від `post:<id>`; `first` обмежте 1–50. Клієнт гортає 7 постів сторінками по 3, доки `hasNextPage` істинне, і друкує ідентифікатори кожної сторінки.

**43.** Опишіть мутацію `register(email: String!, password: String!): RegisterResult!`, де `RegisterResult` — union `RegisterSuccess { userId }` | `EmailTaken { email }` | `WeakPassword { minLength }`. Бізнес-помилки повертайте як дані, а не винятки. Надішліть три запити з фрагментами для всіх варіантів.

**44.** Напишіть `formatError`, що лишає без змін помилки з відомими кодами (`BAD_REQUEST`, `UNAUTHENTICATED`, `FORBIDDEN`, `BAD_USER_INPUT`, `GRAPHQL_VALIDATION_FAILED` і будь-які власні коди з `GraphQLError`), прибирає з них `originalError`, а все інше (`INTERNAL_SERVER_ERROR`) замінює на `{ message: "Internal server error", extensions: { code, errorId } }`, де `errorId` — порядковий номер, а повну помилку друкує в «лог». Перевірте помилку бази, `ForbiddenException`, власний `GraphQLError` і невалідний документ.

**45.** Зробіть підписку `notificationAdded: Notification!` (`id`, `text`), де кожен користувач отримує лише свої сповіщення. Користувач визначається токеном у `connectionParams` (`tok-ann` → `ann`, `tok-bob` → `bob`), з'єднання без відомого токена відхиляється в `onConnect`. Мутація `notify(userId, text)` публікує подію з `userId`. Підпишіть двох клієнтів, надішліть три сповіщення і надрукуйте, хто що отримав.

**46.** Створіть декоратор `@Roles(...roles)` для полів і guard `FieldRolesGuard`, що читає ролі з метаданих через `Reflector` і порівнює з ролями користувача в контексті (з заголовка `x-roles`, через кому). Поле `Employee.salary` доступне лише `hr`, `Employee.phone` — `hr` або `manager`. Обидва поля nullable, щоб відмова не стирала решту даних. Увімкніть `fieldResolverEnhancers` і перевірте трьох користувачів.

**47.** Напишіть правило валідації `depthLimit(max)`, що відхиляє документ, у якому вкладеність наборів полів більша за `max` (корінь — глибина 1), з повідомленням `Query depth N exceeds limit M`. Підключіть його через `validationRules` з межею 3 і перевірте запити глибини 2, 3 і 5.

**48.** Напишіть плагін Apollo (`@Plugin()`), що для кожного запиту друкує тип і назву операції (або `anonymous`), кількість помилок і чи була помилка валідації документа. Перевірте іменований запит, анонімну мутацію, запит з помилкою резолвера й невалідний документ.

**49.** Напишіть наскрізний тест (`node:assert`) для резолвера списку справ: модуль піднімається через `Test.createTestingModule`, репозиторій підмінено через `overrideProvider`. Перевірте: схема містить `addTodo(title: String!): Todo!`; мутація додає справу; запит повертає список; невалідний документ дає 400 і `GRAPHQL_VALIDATION_FAILED`; у відповіді на успішні запити немає `errors`. Надрукуйте `all tests passed`.

**50.** Реалізуйте schema-first API за SDL: `type Author { id: ID!, name: String!, books: [Book!]! }`, `type Book { id: ID!, title: String!, author: Author! }`, `type Query { authors: [Author!]!, book(id: ID!): Book }`, `type Mutation { addBook(authorId: ID!, title: String!): Book! }`. Поля `Author.books` і `Book.author` — резолвери полів. Надрукуйте результат мутації і запит з обома напрямками зв'язку.

### Відповіді

1. Результат:

   ```text
   ▶ price Float!
   ▶ stock Int!
   ▶ name String!
   ▶ active Boolean!
   ▶ sizes [Int!]
   ```
   Тип поля береться з метаданих TypeScript, а для `number` там лише `Number` — Nest не може знати, ціле це чи дробове, і обирає `Float`. Для цілих потрібно `() => Int`. Масиви завжди описують функцією типу, бо метадані містять лише `Array`; `nullable: true` знімає `!` зі списку, але не з елементів.

2. Результат:

   ```text
   ▶ a: [String!]!, b: [String!], c: [String]!, d: [String]
   ▶ {"data":{"lists":{"a":["x"],"b":null,"c":[null],"d":null}}}
   ```
   Список у code-first за замовчуванням non-null і з non-null елементами. `nullable: true` дозволяє `null` замість списку, `"items"` — `null` всередині, `"itemsAndList"` — обидва. Відсутні властивості `b` і `d` повертаються як `null`, і для nullable-полів це не помилка.

3. Результат:

   ```text
   ▶ 200 {"account":{"login":"ann"}}
   ▶ 400 "Cannot query field \"passwordHash\" on type \"Account\"."
   ▶ resolver calls: 1
   ```
   Схема містить лише поля з `@Field()`. Документ з невідомим полем не проходить валідацію: 400 і жодного виклику резолвера, тож лічильник збільшився лише один раз. Об'єкт, який повертає резолвер, може містити будь-що — клієнт отримає тільки описані в схемі й запитані поля.

4. Результат:

   ```text
   ▶ resolver got "active"
   ▶ 200 {"flip":"BLOCKED"}
   ▶ resolver got "blocked"
   ▶ 200 {"flip":"ACTIVE"}
   ▶ 400 "Variable \"$s\" got invalid value \"blocked\"; Value \"blocked\" does not exist in \"Status\" enum. Did you mean the enum value \"BLOCKED\"?"
   ```
   У схемі й у JSON enum представлений іменами (`ACTIVE`, `BLOCKED`), у резолвері — значеннями TypeScript-enum (`"active"`). Перетворення відбувається на межі в обидва боки. Тому клієнт мусить надсилати імена, а внутрішнє значення `"blocked"` у змінній — невалідне значення enum, і запит відхиляється з 400.

5. Результат:

   ```text
   ▶ {"a":"q1","b":"q2"} | start q1, start q2, end q2, end q1
   ▶ {"a":"m1","b":"m2"} | start m1, end m1, start m2, end m2
   ```
   Специфікація GraphQL вимагає виконувати поля кореня `Mutation` послідовно, у порядку документа: наступна мутація стартує після завершення попередньої. Поля `Query` можна виконувати паралельно, і graphql-js запускає їх одночасно. Порядок полів у відповіді завжди відповідає документу, незалежно від порядку завершення.

6. Результат:

   ```text
   ▶ {"data":{"capital":{"name":"Kyiv"},"west":{"title":"Lviv","population":717000},"again":{"name":"Kyiv"}}}
   ▶ calls: 3
   ```
   Аліас (`capital: city(...)`) задає ключ у відповіді, тож одне поле можна запитати кілька разів з різними аргументами. Аліаси працюють і для вкладених полів (`title: name`). Кожне входження — окремий виклик резолвера, навіть з тими самими аргументами: GraphQL не кешує результати між полями, це робить DataLoader.

7. Результат:

   ```text
   ▶ {"n":21} 200 {"double":42}
   ▶ {} 400 BAD_USER_INPUT: Variable "$n" of required type "Int!" was not provided.
   ▶ {"n":"21"} 400 BAD_USER_INPUT: Variable "$n" got invalid value "21"; Int cannot represent non-integer value: "21"
   ▶ {"n":2.5} 400 BAD_USER_INPUT: Variable "$n" got invalid value 2.5; Int cannot represent non-integer value: 2.5
   ▶ {"n":3000000000} 400 BAD_USER_INPUT: Variable "$n" got invalid value 3000000000; Int cannot represent non 32-bit signed integer value: 3000000000
   ```
   Значення змінних перевіряє сам GraphQL до виконання: відсутня обов'язкова змінна, рядок замість числа, дробове число чи число поза 32-бітним діапазоном для `Int` — `BAD_USER_INPUT` з HTTP 400. На відміну від літералів у тексті документа (`GRAPHQL_VALIDATION_FAILED`), помилки змінних мають код `BAD_USER_INPUT`, бо документ валідний, а невалідні саме вхідні дані.

8. Результат:

   ```text
   ▶ {"text":"","limit":20}
   ▶ {"text":"nest","limit":20,"sort":"date"}
   ▶ {"text":"","limit":5,"sort":null}
   ```
   `@ArgsType()` розкладає клас на окремі аргументи поля. Аргумент з `defaultValue` отримує його, коли клієнт аргумент не передав, а nullable-аргумент без значення за замовчуванням просто відсутній в об'єкті. Явний `null` — інше значення, ніж відсутність: він доходить до резолвера як `null`. Для часткових оновлень це розрізнення важливе: «не змінювати поле» і «очистити поле».

9. Результат:

   ```text
   ▶ {"repos":[{"name":"nest"},{"name":"graphql-js"},{"name":"dataloader"}]} stars calls: 0
   ▶ {"repos":[{"name":"nest","stars":4000},{"name":"graphql-js","stars":10000},{"name":"dataloader","stars":10000}]} stars calls: 3
   ▶ {"repos":[{"a":4000,"b":4000},{"a":10000,"b":10000},{"a":10000,"b":10000}]} stars calls: 6
   ```
   Резолвер поля викликається лише для запитаних полів і окремо для кожного елемента списку: 0 викликів, коли `stars` не запитано, 3 — для трьох репозиторіїв, 6 — коли поле запитано двічі під різними аліасами. Обчислювальні й мережеві поля (`stars` з GitHub API) варто робити саме резолверами полів, а не заповнювати в кореневому резолвері «про всяк випадок».

10. Результат:

   ```text
   ▶ resolver got true 1000
   ▶ 200 {"withVat":"12.00"}
   ▶ resolver got true 99
   ▶ 200 {"withVat":"1.19"}
   ▶ 400 "Variable \"$a\" got invalid value \"abc\"; Money must look like 12.34"
   ▶ 400 "Money must be a string"
   ```
   Скаляр має три перетворення: `parseLiteral` — значення, вписане в документ; `parseValue` — значення змінної з JSON; `serialize` — значення з резолвера у відповідь. Резолвер отримує вже доменний об'єкт (`Money`), а помилка в `parseValue`/`parseLiteral` — помилка вхідних даних ще до виконання (400). Клас скаляра реєструють у `providers`.

11. Результат:

   ```text
   ▶ 200 {"version":"1.0","maybeSettings":null} [ 'Cannot return null for non-nullable field Settings.theme.' ]
   ▶ 200 null [ 'Cannot return null for non-nullable field Settings.theme.' ]
   ```
   `theme` — `String!`, а резолвер його не повернув: помилка поля, і `null` спливає до найближчого nullable-предка. У першому запиті це `maybeSettings`, тож `version` уцілів. У другому `settings` теж non-null, і `null` доходить до кореня — `data` стає `null` цілком, разом з успішним `version`. HTTP-статус в обох випадках 200.

12. Результат:

   ```text
   ▶ 200 {"feed":[{"__typename":"Photo","url":"/a.png"},{"__typename":"Note","text":"hi"}]}
   ▶ 400 "Cannot query field \"id\" on type \"FeedItem\". Did you mean to use an inline fragment on \"Note\" or \"Photo\"?"
   ▶ 200 {"feed":[{"id":"1","url":"/a.png"},{}]}
   ```
   Без `resolveType` Nest визначає тип елемента union за класом екземпляра, тож резолвер повертає `new Photo()`/`new Note()`, а не прості об'єкти. Union не має власних полів — навіть спільне `id` запитують через фрагменти; інакше 400. Фрагмент лише на один тип дає порожній об'єкт `{}` для елементів інших типів.

13. Результат:

   ```text
   ▶ [] items
   ▶ ["interceptors"] items,upper,upper,upper
   ```
   Без `fieldResolverEnhancers` interceptor на класі резолвера обгортає лише кореневі операції. З `["interceptors"]` він виконується й для кожного виклику `@ResolveField` — тут ще три рази, по одному на елемент списку. На списку з тисячі елементів і кількох полів це тисячі додаткових викликів, тому опцію вмикають усвідомлено і лише для потрібних видів enhancers.

14. Результат:

   ```text
   ▶ taken@x.dev 200 INTERNAL_SERVER_ERROR 409
   ▶ spam@x.dev 200 INTERNAL_SERVER_ERROR 429
   ▶ ghost@x.dev 200 INTERNAL_SERVER_ERROR 404
   ▶ other@x.dev 200 EMAIL_TAKEN -
   ```
   Драйвер Apollo має власні коди лише для 400, 401, 403 і 422. Для `ConflictException`, `HttpException` з 429 і `NotFoundException` клієнт отримує `INTERNAL_SERVER_ERROR` з числовим `status` поруч — тобто, якщо клієнт дивиться на `code`, «email зайнятий» виглядає так само, як падіння сервера. `GraphQLError` з власним `code` дає клієнту стабільний машинний ідентифікатор помилки.

15. Результат:

   ```text
   ▶ {"team":{"title":"Core","lenient":[{"name":"Ann","email":"ann@x.dev"},null]}} [ 'team.lenient.1.email' ]
   ▶ {"team":null} [ 'team.strict.1.email' ]
   ```
   `null` у non-null `email` спливає вгору до першого nullable-місця. У `lenient` елементи nullable, тож зникає лише запис Bob. У `strict` (`[Member!]!`) nullable немає ні елемент, ні список — `null` піднімається аж до `team`, і клієнт втрачає й назву команди, й Ann. Шлях помилки (`team.strict.1.email`) показує, де саме виникла проблема.

16. Результат:

   ```text
   ▶ filter context: graphql
   ▶ 200 {"errors":[{"message":"response.status is not a function","locations":[{"line":1,"column":3}],"path":["profile"],"extensions":{"code":"INTERNAL_SERVER_ERROR"}}],"data":{"profile":null}}
   ```
   Глобальний фільтр для HTTP застосовується й до резолверів, але тип контексту там `graphql`, і `switchToHttp().getResponse()` не повертає `Response` Express — виклик `status` падає всередині фільтра. Клієнт отримує вже нову помилку `TypeError` замість «Profile not found». Фільтр, що має працювати в обох світах, перевіряє `host.getType()` і для GraphQL повертає помилку, а не пише відповідь.

17. Результат:

   ```text
   ▶ transform=false: {"invite":"false undefined"}
   ▶ transform=true: {"invite":"true function"}
   ```
   `ValidationPipe` перевіряє екземпляр, створений class-transformer, але без `transform: true` віддає резолверу початкове значення. GraphQL передає input-об'єкти простими об'єктами, тож методи класу недоступні, а `instanceof` дає `false`. З `transform: true` резолвер отримує екземпляр `InviteInput`.

18. Результат:

   ```text
   ▶ input: {"title":"GraphQL in depth","status":"draft"}
   ▶ {"updateArticle":{"title":"GraphQL in depth","status":"draft"}}
   ```
   `PartialType` робить поля необов'язковими, але успадковує `defaultValue`. Тож аргумент `status` без значення отримує `"draft"` — і оновлення лише заголовка непомітно знімає статтю з публікації. Значення за замовчуванням для створення не можна переносити в input оновлення: їх задають у резолвері чи сервісі створення, або описують input оновлення окремо.

19. Результат:

   ```text
   ▶ {"first":"request 1: first","second":"request 1: first,second"}
   ▶ {"second":"request 2: second","first":"request 2: second,first"}
   ▶ contexts: 2
   ```
   Фабрика `context` викликається один раз на HTTP-запит, і всі резолвери цього запиту отримують один і той самий об'єкт. Тому контекст — правильне місце для речей «на запит»: користувач, DataLoader-и, кореляційний ідентифікатор. Другий запит отримує новий об'єкт, і стан з першого в нього не потрапляє.

20. Результат:

   ```text
   ▶ {"a":"tracker 1","b":"tracker 1"}
   ▶ {"a":"tracker 2","b":"tracker 2"}
   ▶ {"a":"tracker 3","b":"tracker 3"}
   ▶ trackers: 3 resolver instances: 3
   ```
   Request-scoped залежність робить request-scoped і резолвер: на кожен GraphQL-запит створюється новий екземпляр трекера й резолвера, спільний для всіх полів цього запиту. Це зручно для DataLoader чи даних користувача, але кожен запит платить за створення ланцюжка об'єктів; фабрика `context` дає той самий ефект без цієї ціни.

21. Результат:

   ```text
   ▶ development | relation "payments_2026" does not exist (host=10.0.3.7 user=billing) | stacktrace: true
   ▶ production | relation "payments_2026" does not exist (host=10.0.3.7 user=billing) | stacktrace: false
   ```
   `NODE_ENV=production` прибирає лише стек викликів. Повідомлення винятку Apollo віддає як є, тож назви таблиць, адреси й користувачі бази опиняються у клієнта. Невідомі помилки треба замінювати на загальне повідомлення в `formatError` або фільтрі й логувати повністю на сервері.

22. Результат:

   ```text
   ▶ 200 {"orders":[{"id":"o1","shipping":"in transit"},{"id":"o2","shipping":null}]}
   ▶ [ 'orders.1.shipping → Shipping service timeout' ]
   ```
   Помилка в резолвері поля зачіпає лише це поле для цього елемента: nullable `shipping` у другому замовленні стає `null`, решта даних на місці, а `path` (`orders.1.shipping`) вказує точне місце. Так залежність від повільного зовнішнього сервісу не ламає всю сторінку — за умови, що поле nullable.

23. Результат:

   ```text
   ▶ {"small":70,"big":null}
   ▶ {"code":"INSUFFICIENT_FUNDS","missing":150,"field":"withdraw"}
   ```
   Фільтр GraphQL повертає помилку замість того, щоб писати відповідь, і Apollo вставляє її в `errors` для того поля, де виник виняток. `GqlArgumentsHost` дає `info` поля, тож назва поля (а не аліас `big`) доступна фільтру. Додаткові дані в `extensions` (`missing`) дозволяють клієнту показати точне повідомлення без розбору тексту.

24. `▶ {"comments":[{"text":"first","author":"Ann"},{"text":"second","author":"Bob"},{"text":"third","author":"Cid"}]}`. DataLoader зіставляє результати з ключами **за позицією**: i-й елемент масиву — значення для i-го ключа. `filter` повертає рядки в порядку таблиці (`u1, u2, u3`), а ключі прийшли як `u3, u1, u2`, тож кожен коментар отримав чужого автора (`first` написав Cid, а показано Ann) — без жодної помилки. Пакетна функція мусить будувати відповідь з ключів: `ids.map((id) => byId.get(id) ?? null)`.

25. Результат:

   ```text
   ▶ {"lines":[{"sku":"A","title":null},{"sku":"Z","title":null},{"sku":"B","title":null}]}
   ▶ 3 DataLoader must be constructed with a function which accepts Array<key> and returns Promise<Array<value>>, but the funct
   ```
   Для трьох ключів пакетна функція повернула два значення, бо товару `Z` немає. DataLoader не може зіставити результати й відхиляє **всі** завантаження цього пакета однією помилкою, тож кожен рядок отримує `null` і власну помилку. Відсутні ключі мають бути `null` (або `Error`) на своїй позиції.

26. Результат:

   ```text
   ▶ {"price":10}
   ▶ {"setPrice":true}
   ▶ {"price":10}
   ```
   Кеш DataLoader не має терміну дії — він живе стільки, скільки сам завантажувач. Глобальний завантажувач запам'ятав ціну 10 назавжди, і всі наступні запити (від усіх користувачів) отримують застаріле значення, а кеш росте без меж. Завантажувачі створюють на кожен запит, а для кешу між запитами використовують окремий кеш з TTL та інвалідацією.

27. Результат:

   ```text
   ▶ { tasks { owner } } → [[10,20]]
   ▶ { tasks { owner again: owner } } → [[10,20]]
   ▶ { tasks { slowOwner } } → [[11],[22],[13],[24]]
   ```
   DataLoader збирає `load()`, викликані в межах одного проходу черги задач, і відкидає повтори ключів: чотири завдання двох власників — один пакет `[10, 20]`, а повторне поле під аліасом бере значення з кешу без нового пакета. Якщо перед `load()` резолвер чекає на таймер чи мережу, виклики потрапляють у різні проходи й пакетування розпадається на окремі запити. Тому `load()` викликають якомога раніше, а не після інших асинхронних операцій.

28. `▶ [ 'bob: shipped', 'ann: shipped' ]`. Аргумент підписки сам нічого не фільтрує: резолвер повертає ітератор усієї теми, і кожен підписник отримує всі події, зокрема чужі замовлення. Фільтрацію задає опція `filter` декоратора `@Subscription` (порівняння payload зі змінними й контекстом) або окремі теми на кожного клієнта (`orderUpdated.${customer}`).

29. Результат:

   ```text
   ▶ {"errors":[{"message":"Cannot return null for non-nullable field Subscription.alertRaised.","locations":[{"line":1,"column":16}],"path":["alertRaised"],"extensions":{"code":"INTERNAL_SERVER_ERROR"}}],"data":null}
   ▶ {"data":{"alertRaised":"disk full"}}
   ```
   Без `resolve` значення поля підписки береться з payload за іменем поля, як властивість батьківського об'єкта. Рядок `"disk full"` такої властивості не має, тож поле `String!` отримує `null` — помилка в повідомленні підписки. Payload публікують у формі `{ alertRaised: ... }` або задають `resolve: (payload) => payload` у `@Subscription`.

30. Результат:

   ```text
   ▶ 10 { movies(first: 10) { title } }
   ▶ 110 { movies(first: 10) { title reviews(first: 5) { text rating } } }
   ▶ 10000 { movies(first: 100) { reviews(first: 100) { text } } }
   ```
   Фіксована вартість поля-списку не враховує, скільки елементів повернеться. Функція `complexity` множить вартість вкладених полів (`childComplexity`) на запитаний розмір сторінки: 10 фільмів по 1 — 10; 10 фільмів з 5 відгуками по 2 поля — 10 × (1 + 5 × 2) = 110; 100 × 100 — 10 000. Так ліміт складності відсікає саме дорогі запити, а не глибокі, але дешеві. Аргумент розміру сторінки має бути обов'язковим чи мати межу за замовчуванням, інакше оцінка не має з чим множити.

31. GraphQL виграє, коли клієнтів кілька й вони різні (веб, мобільний застосунок зі слабким зв'язком, партнери), дані глибоко зв'язані (сторінка потребує користувача, його замовлень, товарів у них і відгуків), а UI змінюється швидше за бекенд: клієнт сам формує запит, отримує рівно потрібні поля за один запит, а сервер не плодить «агрегуючих» маршрутів під кожен екран. Строга схема дає генерацію типів для клієнтів і перевірку запитів до виконання. Ціна: складніше кешування (POST на один URL, кеш на рівні сутностей замість HTTP), необхідність захисту від дорогих запитів (складність, глибина, пагінація), N+1 і DataLoader, авторизація на рівні полів, моніторинг за назвами операцій замість маршрутів, менш звичні статуси (200 з `errors`). REST простіший для CRUD, публічних API широкого кола споживачів (HTTP-кешування й CDN, зрозумілі статуси, будь-який HTTP-клієнт), завантаження файлів і вебхуків. Внутрішні виклики між сервісами — gRPC чи повідомлення. У Nest обидва підходи можна поєднати: сервіси спільні, контролери й резолвери — тонкий вхідний шар.

32. Резолвер поля викликається окремо для кожного елемента списку: запит 50 постів з авторами — 1 запит за постами й 50 за авторами, а з вкладеними коментарями й їхніми авторами кількість множиться. DataLoader відкладає виконання: кожен `load(key)` у межах одного проходу циклу подій потрапляє в чергу, після чого пакетна функція отримує всі ключі одним масивом (`WHERE id IN (...)`); повторні ключі обслуговуються з кешу. Вимоги: пакетна функція повертає масив тієї ж довжини й у тому ж порядку, що ключі, з `null` чи `Error` для відсутніх (інакше дані плутаються чи весь пакет падає); новий екземпляр на кожен запит (фабрика `context` чи request-scoped провайдер) — кеш не має TTL, а глобальний завантажувач віддає застарілі дані й змішує дані різних користувачів з різними правами; `load()` викликається до інших асинхронних очікувань, щоб виклики потрапили в один пакет; для зв'язків «один до багатьох» (коментарі поста) пакетна функція групує рядки за зовнішнім ключем і повертає масив масивів. Альтернативи — завантаження зв'язків наперед за аналізом `info` (join-моніторинг запиту), але це складніше й гірше поєднується з авторизацією.

33. Автентифікація — один раз на запит: фабрика `context` (чи guard) читає токен з `req.headers` (для підписок — з `connectionParams`) і кладе користувача в контекст; для Passport `AuthGuard` перевизначають `getRequest`, щоб повертати `GqlExecutionContext.create(ctx).getContext().req`. Авторизацію робити на кількох рівнях: guards на кореневих операціях (хто може викликати мутацію); перевірки власності в сервісах (запит `order(id)` має перевірити, що замовлення належить користувачу — guard зазвичай цього не знає); авторизація полів — guards на `@ResolveField` працюють лише з `fieldResolverEnhancers: ["guards"]`, інакше мовчки ігноруються, тож альтернативи — перевірка в самому резолвері поля, field middleware (`@Field({ middleware: [...] })`) чи винесення чутливих даних в окремий тип, доступний лише через захищену операцію. Пам'ятати, що граф дає багато шляхів до одного об'єкта (`user.orders`, `order(id)`, `search`), і перевірка, прив'язана до одного шляху, обходиться іншим — тому правила доступу краще тримати в сервісному чи доменному шарі, через який проходять усі шляхи. Відмова доступу — помилка поля (`FORBIDDEN`) чи `null` для nullable-поля, залежно від того, чи має клієнт знати про існування об'єкта.

34. Масив `errors` підходить для непередбачених збоїв і технічних помилок: невалідний документ, відмова в доступі, таймаут залежності, падіння сервера. Його недоліки для бізнес-помилок — він не типізований схемою (клієнт розбирає `extensions.code` вручну), прив'язаний до поля через `path`, а `null` при помилці спливає й може стерти сусідні дані. Для очікуваних бізнес-результатів («email зайнятий», «недостатньо коштів», «товар закінчився») поширений підхід «помилки як дані»: мутація повертає union `RegisterResult = RegisterSuccess | EmailTaken | WeakPassword` або payload-тип з полем `userErrors: [UserError!]!`; клієнт обробляє всі варіанти через фрагменти, а схема документує, які саме помилки можливі. Правило: усе, що клієнт має показати користувачу й на що може реагувати логікою, — дані в схемі; усе, що означає «щось пішло не так», — `errors` зі стабільними кодами в `extensions.code` (не тексти повідомлень) і без внутрішніх деталей, з повним логуванням на сервері й кореляційним ідентифікатором у відповіді.

35. GraphQL-API зазвичай не версіонують (`/v2`), а розвивають одну схему, дотримуючись сумісних змін. Сумісні: додавання типів, полів, необов'язкових аргументів і аргументів зі значенням за замовчуванням; нові значення enum (обережно — клієнт зі `switch` без гілки за замовчуванням може зламатися); посилення вихідного типу (nullable → non-null) і послаблення вхідного (обов'язковий аргумент → необов'язковий). Несумісні: видалення чи перейменування поля, зміна його типу, послаблення вихідного типу (non-null → nullable: клієнт не готовий до `null`), посилення вхідного (новий обов'язковий аргумент чи обов'язкове поле input). Процес: позначити поле `deprecationReason`, вказати заміну, відстежувати використання застарілого поля за метриками операцій (Apollo Studio, власні логи з назвами операцій і полями), прибрати, коли використання зникло. Схему тримати у файлі в репозиторії й перевіряти diff у CI інструментом на кшталт GraphQL Inspector, що класифікує зміни на безпечні й небезпечні. Для мобільних клієнтів, які оновлюються повільно, вікно підтримки застарілих полів — місяці.

36. Мова запитів дає клієнту силу, яку треба обмежити. Обмеження на рівні документа: аналіз складності (`graphql-query-complexity` з вартістю полів-списків, що множиться на розмір сторінки), ліміт глибини, кількості аліасів і полів, розміру документа — до виконання, у плагіні чи правилах валідації. Обмеження даних: обов'язкова пагінація з максимальним розміром сторінки, курсорна пагінація для великих наборів. Обмеження частоти за користувачем і за вартістю (бюджет одиниць складності на хвилину, як у GitHub API), а не лише за кількістю HTTP-запитів, бо один запит може бути дуже дорогим. Таймаути виконання й на залежностях. Persisted queries чи список дозволених документів для власних клієнтів — найсильніший захист: сервер виконує лише відомі запити. Вимкнена інтроспекція в production для закритих API, вимкнені підказки полів, CSRF-захист Apollo (не вимикати при cookie-автентифікації), приховування внутрішніх помилок через `formatError`. Батчинг кількох операцій в одному HTTP-запиті вимкнути або обмежити. Моніторинг за назвами операцій і вартістю, щоб бачити аномалії.

37. Offset-пагінація (`offset`, `limit`) проста й дозволяє перейти на довільну сторінку, але повільна на великих зсувах (база все одно перебирає пропущені рядки) і нестабільна при змінах: вставка чи видалення між запитами зсуває записи — користувач бачить дублікати чи пропускає елементи. Cursor-пагінація передає непрозорий курсор, що кодує позицію в стабільному порядку (наприклад, base64 від `createdAt` і `id`), і наступна сторінка — `WHERE (created_at, id) < (курсор) ORDER BY ... LIMIT n`: швидко за індексом і стабільно при вставках; ціна — немає переходу на довільну сторінку й загальної кількості без окремого запиту. Relay connection — стандартна форма: `posts(first: Int, after: String, last: Int, before: String): PostConnection!`, де `PostConnection { edges: [PostEdge!]! pageInfo: PageInfo! totalCount: Int }`, `PostEdge { node: Post! cursor: String! }`, `PageInfo { hasNextPage, hasPreviousPage, startCursor, endCursor }`. Edges дозволяють додати дані зв'язку (дата додавання в друзі), клієнтські бібліотеки (Relay, Apollo Client) вміють зливати сторінки в кеші. `hasNextPage` дешево отримують, запросивши `first + 1` рядків. Курсор має бути непрозорим, щоб клієнти не будували його самі й формат можна було змінити.

38. Один з розв'язків:

   ```ts
   import { Module, ValidationPipe } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
   import { Args, Field, GraphQLModule, ID, InputType, Int, Mutation, ObjectType, Query, Resolver, registerEnumType } from "@nestjs/graphql";
   import { Length, Max, Min } from "class-validator";
   
   enum Genre { FANTASY = "fantasy", SCIENCE = "science" }
   registerEnumType(Genre, { name: "Genre" });
   
   @ObjectType()
   class Book {
     @Field(() => ID)
     id: string;
   
     @Field()
     title: string;
   
     @Field(() => Int)
     year: number;
   
     @Field(() => Genre)
     genre: Genre;
   }
   
   @InputType()
   class AddBookInput {
     @Field()
     @Length(2, 100)
     title: string;
   
     @Field(() => Int)
     @Min(1450)
     @Max(2100)
     year: number;
   
     @Field(() => Genre)
     genre: Genre;
   }
   
   const books: Book[] = [
     { id: "1", title: "The Hobbit", year: 1937, genre: Genre.FANTASY },
     { id: "2", title: "Cosmos", year: 1980, genre: Genre.SCIENCE },
   ];
   
   @Resolver(() => Book)
   class BooksResolver {
     @Query(() => [Book])
     books(@Args("genre", { type: () => Genre, nullable: true }) genre?: Genre) {
       return genre ? books.filter((b) => b.genre === genre) : books;
     }
   
     @Mutation(() => Book)
     addBook(@Args("input") input: AddBookInput) {
       const book = { id: String(books.length + 1), ...input };
       books.push(book);
       return book;
     }
   }
   
   @Module({ imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true, includeStacktraceInErrorResponses: false })], providers: [BooksResolver] })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule, { logger: false });
   app.useGlobalPipes(new ValidationPipe({ transform: true }));
   await app.listen(0);
   const url = `${await app.getUrl()}/graphql`;
   const run = async (query: string, variables?: object) => {
     const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query, variables }) });
     const body = await res.json();
     if (body.errors) console.log(body.errors[0].extensions.code, JSON.stringify(body.errors[0].extensions.originalError?.message));
     else console.log(JSON.stringify(body.data));
   };
   const add = "mutation Add($input: AddBookInput!) { addBook(input: $input) { id title genre } }";
   await run("{ books { title year } }");
   await run("{ books(genre: SCIENCE) { title } }");
   await run(add, { input: { title: "Dune", year: 1965, genre: "FANTASY" } });
   await run(add, { input: { title: "X", year: 3000, genre: "SCIENCE" } });
   await run("{ books(genre: FANTASY) { id title } }");
   await app.close();
   ```

39. Один з розв'язків:

   ```ts
   import { Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
   import { Args, CustomScalar, GraphQLModule, Query, Resolver, Scalar } from "@nestjs/graphql";
   import { GraphQLError, Kind, ValueNode } from "graphql";
   
   class Email {
     constructor(readonly value: string) {}
   }
   
   const parseEmail = (raw: unknown) => {
     if (typeof raw !== "string" || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(raw)) throw new GraphQLError(`Invalid email: ${String(raw)}`);
     return new Email(raw.toLowerCase());
   };
   
   @Scalar("Email", () => Email)
   class EmailScalar implements CustomScalar<string, Email> {
     description = "Email address, normalized to lower case";
   
     parseValue(value: unknown) {
       return parseEmail(value);
     }
   
     serialize(value: unknown) {
       return value instanceof Email ? value.value : parseEmail(value).value;
     }
   
     parseLiteral(ast: ValueNode) {
       if (ast.kind !== Kind.STRING) throw new GraphQLError("Email must be a string");
       return parseEmail(ast.value);
     }
   }
   
   @Resolver()
   class EmailResolver {
     @Query(() => Email)
     normalize(@Args("email", { type: () => Email }) email: Email) {
       return email;
     }
   }
   
   @Module({ imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true, includeStacktraceInErrorResponses: false })], providers: [EmailResolver, EmailScalar] })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule, { logger: false });
   await app.listen(0);
   const url = `${await app.getUrl()}/graphql`;
   const run = async (query: string, variables?: object) => {
     const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query, variables }) });
     const body = await res.json();
     console.log(res.status, JSON.stringify(body.data ?? body.errors[0].message));
   };
   await run("query($e: Email!) { normalize(email: $e) }", { e: "Ann.Smith@Example.COM" });
   await run('{ normalize(email: "BOB@X.DEV") }');
   await run("query($e: Email!) { normalize(email: $e) }", { e: "not-an-email" });
   await run("{ normalize(email: 42) }");
   await app.close();
   ```

40. Один з розв'язків:

   ```ts
   import { CanActivate, createParamDecorator, ExecutionContext, Injectable, Module, UnauthorizedException, UseGuards } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
   import { Field, GqlExecutionContext, GraphQLModule, ObjectType, Query, Resolver } from "@nestjs/graphql";
   import type { Request } from "express";
   
   @ObjectType()
   class User {
     @Field()
     id: string;
   
     @Field()
     name: string;
   }
   
   type GqlContext = { req: Request; user?: User };
   
   const tokens: Record<string, User> = { "tok-ann": { id: "u1", name: "Ann" } };
   
   const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext) => GqlExecutionContext.create(ctx).getContext<GqlContext>().user);
   
   @Injectable()
   class GqlAuthGuard implements CanActivate {
     canActivate(ctx: ExecutionContext) {
       if (!GqlExecutionContext.create(ctx).getContext<GqlContext>().user) throw new UnauthorizedException("Login required");
       return true;
     }
   }
   
   @Resolver()
   class MeResolver {
     @Query(() => User)
     @UseGuards(GqlAuthGuard)
     me(@CurrentUser() user: User) {
       return user;
     }
   
     @Query(() => String)
     publicInfo() {
       return "open for everyone";
     }
   }
   
   @Module({
     imports: [
       GraphQLModule.forRoot<ApolloDriverConfig>({
         driver: ApolloDriver,
         autoSchemaFile: true,
         includeStacktraceInErrorResponses: false,
         context: ({ req }: { req: Request }): GqlContext => {
           const token = req.headers.authorization?.replace(/^Bearer /, "");
           return { req, user: token ? tokens[token] : undefined };
         },
       }),
     ],
     providers: [MeResolver, GqlAuthGuard],
   })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule, { logger: false });
   await app.listen(0);
   const url = `${await app.getUrl()}/graphql`;
   for (const authorization of [undefined, "Bearer tok-zzz", "Bearer tok-ann"]) {
     const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", ...(authorization ? { authorization } : {}) }, body: JSON.stringify({ query: "{ publicInfo me { id name } }" }) });
     const body = await res.json();
     console.log(authorization ?? "anonymous", "→", JSON.stringify(body.data), body.errors ? `${body.errors[0].extensions.code}: ${body.errors[0].message}` : "");
   }
   await app.close();
   ```

41. Один з розв'язків:

   ```ts
   import { Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
   import { Context, Field, GraphQLModule, ID, ObjectType, Parent, Query, ResolveField, Resolver } from "@nestjs/graphql";
   import DataLoader from "dataloader";
   
   @ObjectType()
   class Comment {
     @Field()
     text: string;
   
     postId: string;
   }
   
   @ObjectType()
   class Post {
     @Field(() => ID)
     id: string;
   }
   
   const commentsTable: Comment[] = [
     { postId: "p2", text: "nice" },
     { postId: "p1", text: "first!" },
     { postId: "p2", text: "agree" },
   ];
   let dbQueries = 0;
   
   const createCommentsLoader = () =>
     new DataLoader<string, Comment[]>(async (postIds) => {
       dbQueries++;
       const rows = commentsTable.filter((c) => postIds.includes(c.postId));
       const byPost = new Map<string, Comment[]>(postIds.map((id) => [id, []]));
       for (const row of rows) byPost.get(row.postId)!.push(row);
       return postIds.map((id) => byPost.get(id)!);
     });
   
   @Resolver(() => Post)
   class PostsResolver {
     @Query(() => [Post])
     posts() {
       return [{ id: "p1" }, { id: "p2" }, { id: "p3" }];
     }
   
     @ResolveField(() => [Comment])
     comments(@Parent() post: Post, @Context("comments") comments: DataLoader<string, Comment[]>) {
       return comments.load(post.id);
     }
   }
   
   @Module({
     imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true, context: () => ({ comments: createCommentsLoader() }) })],
     providers: [PostsResolver],
   })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule, { logger: false });
   await app.listen(0);
   const res = await fetch(`${await app.getUrl()}/graphql`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: "{ posts { id comments { text } } }" }) });
   console.log(JSON.stringify((await res.json()).data));
   console.log("db queries:", dbQueries);
   await app.close();
   ```

42. Один з розв'язків:

   ```ts
   import { Module, ValidationPipe } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
   import { Args, ArgsType, Field, GraphQLModule, Int, ObjectType, Query, Resolver } from "@nestjs/graphql";
   import { Max, Min } from "class-validator";
   
   @ObjectType()
   class Post {
     @Field(() => Int)
     id: number;
   
     @Field()
     title: string;
   }
   
   @ObjectType()
   class PostEdge {
     @Field()
     cursor: string;
   
     @Field(() => Post)
     node: Post;
   }
   
   @ObjectType()
   class PageInfo {
     @Field()
     hasNextPage: boolean;
   
     @Field(() => String, { nullable: true })
     endCursor: string | null;
   }
   
   @ObjectType()
   class PostConnection {
     @Field(() => [PostEdge])
     edges: PostEdge[];
   
     @Field(() => PageInfo)
     pageInfo: PageInfo;
   }
   
   @ArgsType()
   class PageArgs {
     @Field(() => Int, { defaultValue: 3 })
     @Min(1)
     @Max(50)
     first: number;
   
     @Field({ nullable: true })
     after?: string;
   }
   
   const posts: Post[] = Array.from({ length: 7 }, (_, i) => ({ id: i + 1, title: `Post ${i + 1}` }));
   const encode = (id: number) => Buffer.from(`post:${id}`).toString("base64");
   const decode = (cursor: string) => Number(Buffer.from(cursor, "base64").toString().replace("post:", ""));
   
   @Resolver()
   class PostsResolver {
     @Query(() => PostConnection)
     posts(@Args() { first, after }: PageArgs): PostConnection {
       const afterId = after ? decode(after) : 0;
       const rows = posts.filter((p) => p.id > afterId).slice(0, first + 1);
       const page = rows.slice(0, first);
       const edges = page.map((node) => ({ cursor: encode(node.id), node }));
       return { edges, pageInfo: { hasNextPage: rows.length > first, endCursor: edges.at(-1)?.cursor ?? null } };
     }
   }
   
   @Module({ imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true })], providers: [PostsResolver] })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule, { logger: false });
   app.useGlobalPipes(new ValidationPipe({ transform: true }));
   await app.listen(0);
   const url = `${await app.getUrl()}/graphql`;
   const query = "query Page($after: String) { posts(first: 3, after: $after) { edges { cursor node { id } } pageInfo { hasNextPage endCursor } } }";
   type Page = { edges: { node: { id: number } }[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } };
   let after: string | null = null;
   do {
     const res: Response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query, variables: { after } }) });
     const { edges, pageInfo }: Page = (await res.json()).data.posts;
     console.log(edges.map((e) => e.node.id), pageInfo.hasNextPage, pageInfo.endCursor);
     after = pageInfo.hasNextPage ? pageInfo.endCursor : null;
   } while (after);
   await app.close();
   ```

43. Один з розв'язків:

   ```ts
   import { Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
   import { Args, Field, GraphQLModule, Int, Mutation, ObjectType, Query, Resolver, createUnionType } from "@nestjs/graphql";
   
   @ObjectType()
   class RegisterSuccess {
     @Field()
     userId: string;
   }
   
   @ObjectType()
   class EmailTaken {
     @Field()
     email: string;
   }
   
   @ObjectType()
   class WeakPassword {
     @Field(() => Int)
     minLength: number;
   }
   
   const RegisterResult = createUnionType({ name: "RegisterResult", types: () => [RegisterSuccess, EmailTaken, WeakPassword] as const });
   
   const emails = new Set(["ann@x.dev"]);
   
   @Resolver()
   class RegisterResolver {
     @Query(() => Int)
     users() {
       return emails.size;
     }
   
     @Mutation(() => RegisterResult)
     register(@Args("email") email: string, @Args("password") password: string): typeof RegisterResult {
       if (emails.has(email)) return Object.assign(new EmailTaken(), { email });
       if (password.length < 8) return Object.assign(new WeakPassword(), { minLength: 8 });
       emails.add(email);
       return Object.assign(new RegisterSuccess(), { userId: `u${emails.size}` });
     }
   }
   
   @Module({ imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true })], providers: [RegisterResolver] })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule, { logger: false });
   await app.listen(0);
   const url = `${await app.getUrl()}/graphql`;
   const mutation = `mutation Register($email: String!, $password: String!) {
     register(email: $email, password: $password) {
       __typename
       ... on RegisterSuccess { userId }
       ... on EmailTaken { email }
       ... on WeakPassword { minLength }
     }
   }`;
   for (const variables of [{ email: "ann@x.dev", password: "long-enough" }, { email: "bob@x.dev", password: "123" }, { email: "bob@x.dev", password: "long-enough" }]) {
     const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: mutation, variables }) });
     const body = await res.json();
     console.log(JSON.stringify(body.data.register), "errors:", body.errors?.length ?? 0);
   }
   await app.close();
   ```

44. Один з розв'язків:

   ```ts
   import { ForbiddenException, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
   import { Args, GraphQLModule, Query, Resolver } from "@nestjs/graphql";
   import { GraphQLError, GraphQLFormattedError } from "graphql";
   
   let nextErrorId = 1;
   
   const formatError = (formatted: GraphQLFormattedError, error: unknown): GraphQLFormattedError => {
     const { originalError, stacktrace, ...extensions } = formatted.extensions ?? {};
     if (extensions.code !== "INTERNAL_SERVER_ERROR") return { ...formatted, extensions };
     const errorId = nextErrorId++;
     console.log(`log #${errorId}:`, (error as GraphQLError).originalError?.message ?? formatted.message);
     return { message: "Internal server error", path: formatted.path, extensions: { code: "INTERNAL_SERVER_ERROR", errorId } };
   };
   
   @Resolver()
   class ReportsResolver {
     @Query(() => String, { nullable: true })
     report(@Args("kind") kind: string) {
       if (kind === "db") throw new Error("password authentication failed for user \"reporting\"");
       if (kind === "forbidden") throw new ForbiddenException("Reports are for managers");
       throw new GraphQLError("Report quota exceeded", { extensions: { code: "QUOTA_EXCEEDED", resetsAt: "2026-12-09" } });
     }
   }
   
   @Module({ imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true, formatError })], providers: [ReportsResolver] })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule, { logger: false });
   await app.listen(0);
   const url = `${await app.getUrl()}/graphql`;
   for (const query of ['{ report(kind: "db") }', '{ report(kind: "forbidden") }', '{ report(kind: "quota") }', "{ reprot }"]) {
     const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query }) });
     const [error] = (await res.json()).errors;
     console.log(res.status, error.message, JSON.stringify(error.extensions));
   }
   await app.close();
   ```

45. Один з розв'язків:

   ```ts
   import { Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
   import { Args, Field, GraphQLModule, ID, Mutation, ObjectType, Query, Resolver, Subscription } from "@nestjs/graphql";
   import { PubSub } from "graphql-subscriptions";
   import { createClient } from "graphql-ws";
   
   @ObjectType()
   class Notification {
     @Field(() => ID)
     id: string;
   
     @Field()
     text: string;
   
     userId: string;
   }
   
   const tokens: Record<string, string> = { "tok-ann": "ann", "tok-bob": "bob" };
   const pubSub = new PubSub();
   let nextId = 1;
   
   @Resolver()
   class NotificationsResolver {
     @Query(() => String)
     ping() {
       return "pong";
     }
   
     @Mutation(() => Notification)
     async notify(@Args("userId") userId: string, @Args("text") text: string) {
       const notification = { id: String(nextId++), text, userId };
       await pubSub.publish("notifications", { notificationAdded: notification });
       return notification;
     }
   
     @Subscription(() => Notification, {
       filter: (payload: { notificationAdded: Notification }, _variables: unknown, context: { userId: string }) => payload.notificationAdded.userId === context.userId,
     })
     notificationAdded() {
       return pubSub.asyncIterableIterator("notifications");
     }
   }
   
   @Module({
     imports: [
       GraphQLModule.forRoot<ApolloDriverConfig>({
         driver: ApolloDriver,
         autoSchemaFile: true,
         subscriptions: { "graphql-ws": { onConnect: (ctx: { connectionParams?: { token?: string } }) => !!tokens[ctx.connectionParams?.token ?? ""] } },
         context: ({ req, connectionParams }: { req?: unknown; connectionParams?: { token?: string } }) => (connectionParams ? { userId: tokens[connectionParams.token ?? ""] } : { req }),
       }),
     ],
     providers: [NotificationsResolver],
   })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule, { logger: false });
   await app.listen(0);
   const url = `${await app.getUrl()}/graphql`;
   const wsUrl = url.replace("http", "ws");
   const received: Record<string, string[]> = { "tok-ann": [], "tok-bob": [] };
   const clients = Object.keys(received).map((token) => createClient({ url: wsUrl, webSocketImpl: WebSocket, retryAttempts: 0, connectionParams: { token } }));
   const done = Promise.all(
     clients.map((client, i) => {
       const token = Object.keys(received)[i];
       const expected = token === "tok-ann" ? 2 : 1;
       return new Promise<void>((resolve) => {
         client.subscribe({ query: "subscription { notificationAdded { id text } }" }, {
           next: (value) => {
             received[token].push(JSON.stringify(value.data?.notificationAdded));
             if (received[token].length === expected) resolve();
           },
           error: () => resolve(),
           complete: () => resolve(),
         });
       });
     }),
   );
   const stranger = createClient({ url: wsUrl, webSocketImpl: WebSocket, retryAttempts: 0, lazy: false, connectionParams: { token: "tok-eve" }, on: { closed: (e) => console.log("stranger closed:", (e as CloseEvent).code) } });
   await new Promise((resolve) => setTimeout(resolve, 300));
   for (const [userId, text] of [["ann", "Your order shipped"], ["bob", "New follower"], ["ann", "Payment received"]]) {
     await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: `mutation { notify(userId: "${userId}", text: "${text}") { id } }` }) });
   }
   await done;
   console.log(JSON.stringify(received));
   await Promise.all([...clients, stranger].map((c) => c.dispose()));
   await app.close();
   ```

46. Один з розв'язків:

   ```ts
   import { CanActivate, ExecutionContext, Injectable, Module, SetMetadata, UseGuards } from "@nestjs/common";
   import { NestFactory, Reflector } from "@nestjs/core";
   import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
   import { Field, GqlExecutionContext, GraphQLModule, Int, ObjectType, Parent, Query, ResolveField, Resolver } from "@nestjs/graphql";
   import type { Request } from "express";
   
   const Roles = (...roles: string[]) => SetMetadata("roles", roles);
   
   @Injectable()
   class FieldRolesGuard implements CanActivate {
     constructor(private reflector: Reflector) {}
   
     canActivate(ctx: ExecutionContext) {
       const required = this.reflector.get<string[] | undefined>("roles", ctx.getHandler());
       if (!required) return true;
       const { roles } = GqlExecutionContext.create(ctx).getContext<{ roles: string[] }>();
       return required.some((role) => roles.includes(role));
     }
   }
   
   @ObjectType()
   class Employee {
     @Field()
     name: string;
   
     salaryCents: number;
     phoneNumber: string;
   }
   
   @Resolver(() => Employee)
   @UseGuards(FieldRolesGuard)
   class EmployeesResolver {
     @Query(() => [Employee])
     employees() {
       return [{ name: "Ann", salaryCents: 500000, phoneNumber: "+380501112233" }];
     }
   
     @ResolveField(() => Int, { nullable: true })
     @Roles("hr")
     salary(@Parent() e: Employee) {
       return e.salaryCents / 100;
     }
   
     @ResolveField(() => String, { nullable: true })
     @Roles("hr", "manager")
     phone(@Parent() e: Employee) {
       return e.phoneNumber;
     }
   }
   
   @Module({
     imports: [
       GraphQLModule.forRoot<ApolloDriverConfig>({
         driver: ApolloDriver,
         autoSchemaFile: true,
         fieldResolverEnhancers: ["guards"],
         context: ({ req }: { req: Request }) => ({ req, roles: String(req.headers["x-roles"] ?? "").split(",").filter(Boolean) }),
       }),
     ],
     providers: [EmployeesResolver, FieldRolesGuard],
   })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule, { logger: false });
   await app.listen(0);
   const url = `${await app.getUrl()}/graphql`;
   for (const roles of ["", "manager", "hr"]) {
     const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", "x-roles": roles }, body: JSON.stringify({ query: "{ employees { name phone salary } }" }) });
     const body = await res.json();
     console.log(JSON.stringify(roles), JSON.stringify(body.data.employees), body.errors?.map((e: { path: (string | number)[] }) => e.path.at(-1)) ?? []);
   }
   await app.close();
   ```

47. Один з розв'язків:

   ```ts
   import { Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
   import { Field, GraphQLModule, ObjectType, Query, Resolver } from "@nestjs/graphql";
   import { ASTVisitor, GraphQLError, ValidationContext } from "graphql";
   
   const depthLimit = (max: number) => (context: ValidationContext): ASTVisitor => {
     let depth = 0;
     let deepest = 0;
     return {
       SelectionSet: {
         enter() {
           depth++;
           deepest = Math.max(deepest, depth);
         },
         leave() {
           depth--;
         },
       },
       Document: {
         leave(node) {
           if (deepest > max) context.reportError(new GraphQLError(`Query depth ${deepest} exceeds limit ${max}`, { nodes: [node] }));
         },
       },
     };
   };
   
   @ObjectType()
   class Person {
     @Field()
     name: string;
   
     @Field(() => Person)
     manager: Person;
   }
   
   const boss: Person = { name: "Boss" } as Person;
   boss.manager = boss;
   
   @Resolver()
   class PeopleResolver {
     @Query(() => Person)
     me() {
       return { name: "Me", manager: boss };
     }
   }
   
   @Module({ imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true, includeStacktraceInErrorResponses: false, validationRules: [depthLimit(3)] })], providers: [PeopleResolver] })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule, { logger: false });
   await app.listen(0);
   const url = `${await app.getUrl()}/graphql`;
   for (const query of ["{ me { name } }", "{ me { manager { name } } }", "{ me { manager { manager { manager { name } } } } }"]) {
     const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query }) });
     const body = await res.json();
     console.log(res.status, JSON.stringify(body.data ?? body.errors[0].message));
   }
   await app.close();
   ```

48. Один з розв'язків:

   ```ts
   import { Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ApolloDriver, ApolloDriverConfig, Plugin } from "@nestjs/apollo";
   import { GraphQLModule, Mutation, Query, Resolver } from "@nestjs/graphql";
   import { ApolloServerPlugin, GraphQLRequestListener } from "@apollo/server";
   
   @Plugin()
   class OperationLogPlugin implements ApolloServerPlugin {
     async requestDidStart(): Promise<GraphQLRequestListener<object>> {
       let invalid = false;
       return {
         async validationDidStart() {
           return async (errors) => {
             invalid = !!errors?.length;
           };
         },
         async willSendResponse({ operation, operationName, errors }) {
           console.log(`[op] ${operation?.operation ?? "?"} ${operationName ?? "anonymous"} errors=${errors?.length ?? 0} invalid=${invalid}`);
         },
       };
     }
   }
   
   @Resolver()
   class AppResolver {
     @Query(() => String)
     hello() {
       return "hi";
     }
   
     @Query(() => String, { nullable: true })
     broken() {
       throw new Error("boom");
     }
   
     @Mutation(() => Boolean)
     touch() {
       return true;
     }
   }
   
   @Module({ imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true })], providers: [AppResolver, OperationLogPlugin] })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule, { logger: false });
   await app.listen(0);
   const url = `${await app.getUrl()}/graphql`;
   for (const query of ["query Greeting { hello }", "mutation { touch }", "query Broken { hello broken }", "query Typo { helo }"]) {
     const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query }) });
     console.log(res.status);
   }
   await app.close();
   ```

49. Один з розв'язків:

   ```ts
   import { Injectable, Module } from "@nestjs/common";
   import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
   import { Args, Field, GraphQLModule, GraphQLSchemaHost, Int, Mutation, ObjectType, Query, Resolver } from "@nestjs/graphql";
   import { Test } from "@nestjs/testing";
   import { printSchema } from "graphql";
   import assert from "node:assert/strict";
   
   @ObjectType()
   class Todo {
     @Field(() => Int)
     id: number;
   
     @Field()
     title: string;
   }
   
   @Injectable()
   class TodosRepository {
     findAll(): Todo[] {
       throw new Error("real database is not available in tests");
     }
   
     add(title: string): Todo {
       throw new Error("real database is not available in tests");
     }
   }
   
   @Resolver(() => Todo)
   class TodosResolver {
     constructor(private repo: TodosRepository) {}
   
     @Query(() => [Todo])
     todos() {
       return this.repo.findAll();
     }
   
     @Mutation(() => Todo)
     addTodo(@Args("title") title: string) {
       return this.repo.add(title);
     }
   }
   
   @Module({ imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true })], providers: [TodosResolver, TodosRepository] })
   class AppModule {}
   
   class InMemoryTodos {
     private rows: Todo[] = [];
     findAll() {
       return this.rows;
     }
     add(title: string) {
       const todo = { id: this.rows.length + 1, title };
       this.rows.push(todo);
       return todo;
     }
   }
   
   const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(TodosRepository).useClass(InMemoryTodos).compile();
   const app = moduleRef.createNestApplication({ logger: false });
   await app.listen(0);
   const url = `${await app.getUrl()}/graphql`;
   const gql = async (query: string, variables?: object) => {
     const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query, variables }) });
     return { status: res.status, body: await res.json() };
   };
   
   assert.match(printSchema(app.get(GraphQLSchemaHost).schema), /addTodo\(title: String!\): Todo!/);
   
   const added = await gql("mutation Add($title: String!) { addTodo(title: $title) { id title } }", { title: "Write e2e test" });
   assert.equal(added.body.errors, undefined);
   assert.deepEqual(added.body.data.addTodo, { id: 1, title: "Write e2e test" });
   
   const list = await gql("{ todos { id title } }");
   assert.equal(list.body.errors, undefined);
   assert.equal(list.body.data.todos.length, 1);
   
   const invalid = await gql("{ todos { id done } }");
   assert.equal(invalid.status, 400);
   assert.equal(invalid.body.errors[0].extensions.code, "GRAPHQL_VALIDATION_FAILED");
   
   console.log("all tests passed");
   await app.close();
   ```

50. Один з розв'язків:

   ```ts
   import { Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
   import { Args, GraphQLModule, Mutation, Parent, Query, ResolveField, Resolver } from "@nestjs/graphql";
   
   const typeDefs = `
     type Author {
       id: ID!
       name: String!
       books: [Book!]!
     }
   
     type Book {
       id: ID!
       title: String!
       author: Author!
     }
   
     type Query {
       authors: [Author!]!
       book(id: ID!): Book
     }
   
     type Mutation {
       addBook(authorId: ID!, title: String!): Book!
     }
   `;
   
   type AuthorRow = { id: string; name: string };
   type BookRow = { id: string; title: string; authorId: string };
   
   const authors: AuthorRow[] = [{ id: "a1", name: "Lem" }, { id: "a2", name: "Le Guin" }];
   const books: BookRow[] = [{ id: "b1", title: "Solaris", authorId: "a1" }];
   
   @Resolver("Author")
   class AuthorResolver {
     @Query()
     authors() {
       return authors;
     }
   
     @ResolveField()
     books(@Parent() author: AuthorRow) {
       return books.filter((b) => b.authorId === author.id);
     }
   }
   
   @Resolver("Book")
   class BookResolver {
     @Query()
     book(@Args("id") id: string) {
       return books.find((b) => b.id === id) ?? null;
     }
   
     @Mutation()
     addBook(@Args("authorId") authorId: string, @Args("title") title: string) {
       const book = { id: `b${books.length + 1}`, title, authorId };
       books.push(book);
       return book;
     }
   
     @ResolveField()
     author(@Parent() book: BookRow) {
       return authors.find((a) => a.id === book.authorId);
     }
   }
   
   @Module({ imports: [GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, typeDefs })], providers: [AuthorResolver, BookResolver] })
   class AppModule {}
   
   const app = await NestFactory.create(AppModule, { logger: false });
   await app.listen(0);
   const url = `${await app.getUrl()}/graphql`;
   const run = async (query: string) => {
     const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query }) });
     console.log(JSON.stringify((await res.json()).data));
   };
   await run('mutation { addBook(authorId: "a2", title: "Earthsea") { id title author { name } } }');
   await run('{ authors { name books { title } } book(id: "b2") { title author { name books { id } } } }');
   await app.close();
   ```
