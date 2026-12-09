# NestJS: бази даних і TypeORM

Більшість бекендів — це HTTP-обгортка над базою даних. Nest не прив'язаний до конкретного способу роботи з БД: поруч живуть Prisma, Drizzle, MikroORM, Mongoose чи чистий SQL. Ця нотатка використовує TypeORM через `@nestjs/typeorm`, бо на ньому добре видно загальні ідеї: підключення як динамічний модуль, репозиторії як провайдери, транзакції, зв'язки, проблема N+1, міграції, перетворення помилок БД на HTTP-відповіді та тестування без справжньої бази. Приклади працюють на SQLite в пам'яті (`better-sqlite3`), а в production той самий код працює з PostgreSQL чи MySQL.

Пов'язані нотатки: [NestJS — зміст](NestJS%20—%20зміст.md), [dynamic-modules.md](dynamic-modules.md), [configuration.md](configuration.md), [exception-filters.md](exception-filters.md), [serialization.md](serialization.md), [testing.md](testing.md), [architecture-and-best-practices.md](architecture-and-best-practices.md).

Під прикладами стоїть блок результатів: `▶` — вивід у консоль (зокрема SQL, який друкує TypeORM), `GET /path` і `→ 200 …` — запит і відповідь, `💥` — виняток, `✗ рядок N, TSxxxx` — помилка компіляції TypeScript.

---

## 1. Підключення

```bash
npm i @nestjs/typeorm typeorm pg
```

`TypeOrmModule.forRoot(options)` — динамічний модуль ([dynamic-modules.md](dynamic-modules.md)), що створює `DataSource` (пул з'єднань) і робить його доступним для DI у всьому застосунку. Справжні параметри з'єднання беруться з конфігурації, тому на практиці пишуть `forRootAsync`:

```ts
TypeOrmModule.forRootAsync({
  inject: [ConfigService],
  useFactory: (config: ConfigService) => ({
    type: "postgres",
    url: config.getOrThrow<string>("DATABASE_URL"),
    autoLoadEntities: true,
    synchronize: false,
  }),
});
```

Для прикладів у нотатці:

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Column, DataSource, Entity, PrimaryGeneratedColumn } from "typeorm";

@Entity()
class User {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  email: string;
}

@Module({
  imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [User], synchronize: true })],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
const dataSource = app.get(DataSource);
console.log(dataSource.isInitialized, dataSource.options.type);
console.log(dataSource.entityMetadatas.map((m) => `${m.name} → ${m.tableName}`));
await app.close();
console.log(dataSource.isInitialized);
```

```text
▶ true better-sqlite3
▶ [ 'User → user' ]
▶ false
```

- `DataSource` впроваджується будь-де без імпортів: `TypeOrmModule` глобальний;
- `app.close()` закриває з'єднання (через хук `onApplicationShutdown`, [lifecycle-events.md](lifecycle-events.md));
- `synchronize: true` створює й змінює таблиці під сутності при кожному запуску. Це зручно в прикладах і тестах, але **ніколи** не вмикається в production: перейменування колонки TypeORM виконає як «видалити стару, створити нову» — разом з даними (розділ 8).

Інші опції модуля: `retryAttempts`/`retryDelay` (повтори підключення при запуску, за замовчуванням 10 спроб через 3 секунди), `autoLoadEntities` (сутності з усіх `forFeature` додаються автоматично), `manualInitialization`.

## 2. Сутності

Сутність — клас, що описує таблицю. Декоратори колонок читають типи властивостей через `design:type` ([custom-decorators-and-execution-context.md](custom-decorators-and-execution-context.md)), тому прості типи вказувати не треба:

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Column, CreateDateColumn, DataSource, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from "typeorm";

@Entity("products")
class Product {
  @PrimaryGeneratedColumn()
  id: number;

  @Index({ unique: true })
  @Column({ length: 64 })
  sku: string;

  @Column()
  title: string;

  @Column({ type: "integer", default: 0 })
  priceCents: number;

  @Column({ type: "varchar", nullable: true })
  description: string | null;

  @Column({ default: true })
  active: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}

@Module({
  imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Product], synchronize: true })],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
const dataSource = app.get(DataSource);
for (const column of dataSource.getMetadata(Product).columns) {
  const defaultValue = typeof column.default === "function" ? column.default() : column.default;
  console.log(column.propertyName, dataSource.driver.normalizeType(column), column.isNullable ? "NULL" : "NOT NULL", defaultValue ?? "");
}
```

```text
▶ id integer NOT NULL 
▶ sku varchar NOT NULL 
▶ title varchar NOT NULL 
▶ priceCents integer NOT NULL 0
▶ description varchar NULL 
▶ active boolean NOT NULL true
▶ createdAt datetime NOT NULL datetime('now')
▶ updatedAt datetime NOT NULL datetime('now')
```

Ключові правила:

- **ціни — в цілих копійках** або `decimal` (який драйвер повертає рядком), а не `float`: `0.1 + 0.2 !== 0.3`;
- **`T | null` вимагає явного `type`**: для об'єднання TypeScript записує в метадані `Object`, і TypeORM не знає, яку колонку створити:

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Column, Entity, PrimaryGeneratedColumn } from "typeorm";

@Entity()
class Note {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ nullable: true })
  text: string | null;
}

@Module({ imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Note], synchronize: true, retryAttempts: 0 })] })
class AppModule {}

await NestFactory.createApplicationContext(AppModule, { logger: false });
```

```text
💥 DataTypeNotSupportedError: Data type "Object" in "Note.text" is not supported by "better-sqlite3" database.
```

- `@CreateDateColumn`/`@UpdateDateColumn` заповнює TypeORM; `@DeleteDateColumn` вмикає «м'яке» видалення (розділ 3);
- `@Index({ unique: true })` або `@Column({ unique: true })` — обмеження в БД. Перевірка «чи вже є такий email» у коді без обмеження в БД не захищає від гонки двох одночасних запитів.

## 3. Репозиторії

`TypeOrmModule.forFeature([Entity])` реєструє в модулі провайдер `Repository<Entity>`, який упроваджують через `@InjectRepository(Entity)`:

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { InjectRepository, TypeOrmModule } from "@nestjs/typeorm";
import { Column, Entity, PrimaryGeneratedColumn, Repository } from "typeorm";

@Entity()
class User {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ unique: true })
  email: string;

  @Column()
  name: string;

  @Column({ default: true })
  active: boolean;
}

@Injectable()
class UsersService {
  constructor(@InjectRepository(User) private readonly users: Repository<User>) {}

  async demo() {
    const ann = this.users.create({ email: "ann@example.com", name: "Ann" });
    console.log("create:", ann instanceof User, ann.id);
    await this.users.save(ann);
    console.log("save:", ann.id, ann.active);

    await this.users.save([{ email: "bob@example.com", name: "Bob" }, { email: "eve@example.com", name: "Eve", active: false }]);
    console.log("findBy:", JSON.stringify(await this.users.findBy({ active: true })));
    console.log("findOneBy:", JSON.stringify(await this.users.findOneBy({ email: "eve@example.com" })));
    console.log("missing:", await this.users.findOneBy({ id: 404 }));
    console.log(
      "find:",
      JSON.stringify(await this.users.find({ where: { active: true }, select: { id: true, name: true }, order: { name: "DESC" }, take: 1 })),
    );
    console.log("findAndCount:", JSON.stringify(await this.users.findAndCount({ skip: 1, take: 1, order: { id: "ASC" } })));
  }
}

@Module({
  imports: [
    TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", autoLoadEntities: true, synchronize: true }),
    TypeOrmModule.forFeature([User]),
  ],
  providers: [UsersService],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
await app.get(UsersService).demo();
```

```text
▶ create: true undefined
▶ save: 1 true
▶ findBy: [{"id":1,"email":"ann@example.com","name":"Ann","active":true},{"id":2,"email":"bob@example.com","name":"Bob","active":true}]
▶ findOneBy: {"id":3,"email":"eve@example.com","name":"Eve","active":false}
▶ missing: null
▶ find: [{"id":2,"name":"Bob"}]
▶ findAndCount: [[{"id":2,"email":"bob@example.com","name":"Bob","active":true}],3]
```

- `create` лише будує екземпляр сутності — у БД нічого не пишеться; `save` вставляє й **доповнює той самий об'єкт** згенерованими значеннями (`id`, значення за замовчуванням);
- `findOneBy` повертає `null`, якщо рядка немає — перетворення на 404 — робота сервісу;
- `findAndCount` повертає `[рядки, загальна кількість]` — основа пагінації.

### `save`, `update`, `delete`

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Column, DataSource, Entity, PrimaryGeneratedColumn } from "typeorm";

@Entity()
class Task {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  title: string;

  @Column({ default: false })
  done: boolean;
}

@Module({ imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Task], synchronize: true })] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
const tasks = app.get(DataSource).getRepository(Task);
await tasks.save([{ title: "write" }, { title: "test" }, { title: "ship" }]);

console.log(await tasks.save({ id: 1, done: true }));
console.log(await tasks.save({ id: 99, title: "ghost" }));
console.log(await tasks.update({ done: false }, { done: true }));
console.log(await tasks.delete({ id: 1234 }));
console.log(JSON.stringify(await tasks.find({ order: { id: "ASC" } })));
```

```text
▶ { id: 1, done: true }
▶ { id: 99, title: 'ghost', done: false }
▶ UpdateResult { generatedMaps: [], raw: [], affected: 3 }
▶ DeleteResult { raw: [], affected: 0 }
▶ [{"id":1,"title":"write","done":true},{"id":2,"title":"test","done":true},{"id":3,"title":"ship","done":true},{"id":99,"title":"ghost","done":true}]
```

- `save` з `id` спершу шукає рядок: є — оновлює **лише передані поля**, немає — вставляє (з цим `id`). Тобто `save` — це «upsert» з додатковим `SELECT`;
- `update(where, patch)` і `delete(where)` — один SQL-запит без завантаження сутностей; повертають `affected` — кількість зачеплених рядків. `affected === 0` — привід відповісти 404;
- `update`/`delete` не викликають хуків сутностей і каскадів — вони йдуть повз модель.

### `undefined` у `where`

Класична пастка TypeORM 0.3: `findOneBy({ id: undefined })` ігнорував умову і повертав **перший рядок таблиці** — наприклад, чужого користувача. TypeORM 1.x за замовчуванням кидає помилку:

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Column, DataSource, Entity, PrimaryGeneratedColumn } from "typeorm";

@Entity()
class Account {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  owner: string;
}

@Module({ imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Account], synchronize: true })] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
const accounts = app.get(DataSource).getRepository(Account);
await accounts.save({ owner: "admin" });

const idFromToken = (undefined as { sub?: number } | undefined)?.sub;
try {
  await accounts.findOneBy({ id: idFromToken });
} catch (error) {
  console.log((error as Error).message);
}
```

```text
▶ Undefined value encountered in property 'Account.id' of a where condition. Set 'invalidWhereValuesBehavior.undefined' to 'ignore' in connection options to skip properties with undefined values.
```

Опція `invalidWhereValuesBehavior` повертає стару поведінку, але краще валідувати вхід до запиту.

### М'яке видалення

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Column, DataSource, DeleteDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

@Entity()
class Comment {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  text: string;

  @DeleteDateColumn()
  deletedAt: Date | null;
}

@Module({ imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Comment], synchronize: true })] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
const comments = app.get(DataSource).getRepository(Comment);
await comments.save([{ text: "hello" }, { text: "spam" }]);
await comments.softDelete({ text: "spam" });
console.log(await comments.count(), await comments.count({ withDeleted: true }));
await comments.restore({ text: "spam" });
console.log(await comments.count());
```

```text
▶ 1 2
▶ 2
```

`find*` автоматично додають `deletedAt IS NULL`; `withDeleted: true` показує все, `restore` повертає рядок.

## 4. Структура модуля і видимість

Репозиторій з `forFeature` видно лише в модулі, що його імпортує. Сервіс іншого модуля його не отримає — і це правильно: модуль `users` володіє таблицею `users`, а інші модулі звертаються до `UsersService`:

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { InjectRepository, TypeOrmModule } from "@nestjs/typeorm";
import { Column, Entity, PrimaryGeneratedColumn, Repository } from "typeorm";

@Entity()
class User {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;
}

@Module({ imports: [TypeOrmModule.forFeature([User])] })
class UsersModule {}

@Injectable()
class ReportsService {
  constructor(@InjectRepository(User) readonly users: Repository<User>) {}
}

@Module({ imports: [UsersModule], providers: [ReportsService] })
class ReportsModule {}

@Module({
  imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", autoLoadEntities: true, synchronize: true }), ReportsModule],
})
class AppModule {}

try {
  await NestFactory.createApplicationContext(AppModule, { logger: false });
} catch (error) {
  console.log((error as Error).message.split("\n")[0]);
}
```

```text
▶ Nest can't resolve dependencies of the ReportsService (?). Please make sure that the argument "UserRepository" at index [0] is available in the ReportsModule module.
```

Токен репозиторію — рядок `UserRepository` (`getRepositoryToken(User)`). Якщо доступ справді потрібен, `UsersModule` експортує `TypeOrmModule` (`exports: [TypeOrmModule]`), але частіше краще експортувати сервіс із доменними методами.

## 5. Зв'язки

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Column, DataSource, Entity, JoinTable, ManyToMany, ManyToOne, OneToMany, PrimaryGeneratedColumn } from "typeorm";

@Entity()
class Author {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;

  @OneToMany(() => Post, (post) => post.author)
  posts: Post[];
}

@Entity()
class Tag {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ unique: true })
  label: string;
}

@Entity()
class Post {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  title: string;

  @ManyToOne(() => Author, (author) => author.posts, { nullable: false, onDelete: "CASCADE" })
  author: Author;

  @ManyToMany(() => Tag)
  @JoinTable()
  tags: Tag[];
}

@Module({ imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Author, Post, Tag], synchronize: true })] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
const ds = app.get(DataSource);
const ann = await ds.getRepository(Author).save({ name: "Ann" });
const [nest, ts] = await ds.getRepository(Tag).save([{ label: "nest" }, { label: "ts" }]);
await ds.getRepository(Post).save([
  { title: "Modules", author: ann, tags: [nest] },
  { title: "Generics", author: { id: ann.id }, tags: [ts, nest] },
]);

console.log(JSON.stringify(await ds.getRepository(Post).findOneBy({ id: 1 })));
console.log(JSON.stringify(await ds.getRepository(Post).findOne({ where: { id: 2 }, relations: { author: true, tags: true } })));
console.log(JSON.stringify(await ds.getRepository(Author).find({ relations: { posts: true } })));
console.log(JSON.stringify(await ds.getRepository(Post).find({ where: { tags: { label: "ts" } }, select: { id: true, title: true } })));
console.log(ds.getMetadata(Post).columns.map((c) => c.databaseName));
```

```text
▶ {"id":1,"title":"Modules"}
▶ {"id":2,"title":"Generics","author":{"id":1,"name":"Ann"},"tags":[{"id":1,"label":"nest"},{"id":2,"label":"ts"}]}
▶ [{"id":1,"name":"Ann","posts":[{"id":2,"title":"Generics"},{"id":1,"title":"Modules"}]}]
▶ [{"id":2,"title":"Generics"}]
▶ [ 'id', 'title', 'authorId' ]
```

- **Зв'язки не завантажуються самі**: без `relations` властивості `author` і `tags` просто немає. Це навмисно — інакше кожен запит тягнув би половину бази;
- для `ManyToOne` достатньо передати `{ id }` — завантажувати автора, щоб прив'язати пост, не треба;
- `ManyToOne` створює колонку `authorId`; `ManyToMany` з `@JoinTable` — проміжну таблицю `post_tags_tag`;
- `where` вміє фільтрувати за полями зв'язку (`tags: { label: "ts" }`), додаючи `JOIN`.

Опції зв'язків: `eager: true` (завантажувати завжди — зручно, але легко отримати зайві `JOIN`), `cascade: true` (`save` батька зберігає й нових дітей), `onDelete: "CASCADE"` (обмеження в БД), `nullable: false` (зв'язок обов'язковий).

### Проблема N+1

Найпоширеніша причина повільних ендпоінтів — запит у циклі. Власний логер TypeORM рахує SQL-запити:

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { AbstractLogger, Column, DataSource, Entity, LogLevel, LogMessage, ManyToOne, OneToMany, PrimaryGeneratedColumn } from "typeorm";

let queries = 0;

class CountingLogger extends AbstractLogger {
  protected writeLog(level: LogLevel, message: LogMessage | LogMessage[]) {
    queries++;
  }
}

@Entity()
class Author {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;

  @OneToMany(() => Post, (post) => post.author)
  posts: Post[];
}

@Entity()
class Post {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  title: string;

  @ManyToOne(() => Author, (author) => author.posts)
  author: Author;
}

@Module({
  imports: [
    TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Author, Post], synchronize: true, logger: new CountingLogger(["query"]) }),
  ],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
const ds = app.get(DataSource);
for (let i = 1; i <= 20; i++) {
  await ds.getRepository(Author).save({ name: `author-${i}`, posts: [] });
}

queries = 0;
const authors = await ds.getRepository(Author).find();
const withCounts = [];
for (const author of authors) {
  withCounts.push({ name: author.name, posts: await ds.getRepository(Post).countBy({ author: { id: author.id } }) });
}
console.log("loop:", queries, "queries");

queries = 0;
const joined = await ds
  .getRepository(Author)
  .createQueryBuilder("author")
  .leftJoin("author.posts", "post")
  .select("author.name", "name")
  .addSelect("COUNT(post.id)", "posts")
  .groupBy("author.id")
  .getRawMany();
console.log("one query:", queries, "queries,", joined.length, "rows");
```

```text
▶ loop: 21 queries
▶ one query: 1 queries, 20 rows
```

21 запит замість одного: на 20 авторах непомітно, на 2000 і мережевій БД — секунди. Лікування: `relations`/`JOIN`, агрегація в SQL, або завантаження всіх потрібних рядків одним запитом з `In(ids)` і групування в коді.

## 6. QueryBuilder і сирий SQL

Коли `find` не вистачає (агрегати, складні умови, підзапити), є `createQueryBuilder`:

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Column, DataSource, Entity, PrimaryGeneratedColumn } from "typeorm";

@Entity()
class Order {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  customer: string;

  @Column()
  totalCents: number;

  @Column()
  status: string;
}

@Module({ imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Order], synchronize: true })] })
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
const orders = app.get(DataSource).getRepository(Order);
await orders.save([
  { customer: "ann", totalCents: 1500, status: "paid" },
  { customer: "ann", totalCents: 2500, status: "paid" },
  { customer: "bob", totalCents: 900, status: "paid" },
  { customer: "bob", totalCents: 5000, status: "cancelled" },
]);

const query = orders
  .createQueryBuilder("o")
  .select("o.customer", "customer")
  .addSelect("SUM(o.totalCents)", "revenue")
  .where("o.status = :status", { status: "paid" })
  .groupBy("o.customer")
  .having("SUM(o.totalCents) > :min", { min: 1000 });

console.log(await query.getRawMany());

const userInput = "paid' OR '1'='1";
console.log(await orders.createQueryBuilder("o").where("o.status = :status", { status: userInput }).getCount());
console.log(await orders.createQueryBuilder("o").where(`o.status = '${userInput}'`).getCount());
```

```text
▶ [ { customer: 'ann', revenue: 4000 } ]
▶ 0
▶ 4
```

- **`getMany`** повертає сутності, **`getRawMany`** — сирі рядки з псевдонімами (для агрегатів);
- значення передають **параметрами** (`:status`) — вони йдуть у драйвер окремо від SQL. Інтерполяція рядка в умову — SQL-ін'єкція: останній запит повернув усі 4 замовлення;
- для повністю ручних запитів є `dataSource.query(sql, params)`.

## 7. Транзакції

Кілька змін, що мають статися разом або не статися зовсім (переказ грошей, замовлення + списання залишку), загортають у транзакцію. Найпростіше — `dataSource.transaction(callback)`: колбек отримує `EntityManager`, прив'язаний до транзакції, і **усі** запити мають іти через нього:

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { InjectDataSource, TypeOrmModule } from "@nestjs/typeorm";
import { Check, Column, DataSource, Entity, PrimaryColumn } from "typeorm";

@Entity()
@Check(`"balance" >= 0`)
class Wallet {
  @PrimaryColumn()
  owner: string;

  @Column()
  balance: number;
}

@Injectable()
class TransfersService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  transfer(from: string, to: string, amount: number) {
    return this.dataSource.transaction(async (manager) => {
      await manager.increment(Wallet, { owner: to }, "balance", amount);
      await manager.decrement(Wallet, { owner: from }, "balance", amount);
    });
  }

  async balances() {
    const wallets = await this.dataSource.getRepository(Wallet).find({ order: { owner: "ASC" } });
    return wallets.map((w) => `${w.owner}=${w.balance}`).join(" ");
  }
}

@Module({
  imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Wallet], synchronize: true })],
  providers: [TransfersService],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
await app.get(DataSource).getRepository(Wallet).save([{ owner: "ann", balance: 100 }, { owner: "bob", balance: 0 }]);
const transfers = app.get(TransfersService);

await transfers.transfer("ann", "bob", 30);
console.log(await transfers.balances());
try {
  await transfers.transfer("ann", "bob", 500);
} catch (error) {
  console.log((error as Error).constructor.name);
}
console.log(await transfers.balances());
```

```text
▶ ann=70 bob=30
▶ QueryFailedError
▶ ann=70 bob=30
```

Другий переказ уже зарахував 500 Бобу, але списання порушило обмеження `balance >= 0`, і транзакція відкотилася цілком. Без неї Боб отримав би гроші нізвідки.

Найчастіша помилка в транзакціях — звернутися **не через `manager`**: репозиторій з DI не знає про транзакцію: у PostgreSQL чи MySQL він бере з пулу інше з'єднання, і його зміни фіксуються окремо та не відкочуються. У better-sqlite3 з'єднання одне, тому помилку там не видно (задача в кінці нотатки) — і саме тому вона доживає до production. Для повного контролю (рівень ізоляції, кілька кроків з перевірками) є `QueryRunner`:

```ts
const runner = this.dataSource.createQueryRunner();
await runner.connect();
await runner.startTransaction("SERIALIZABLE");
try {
  await runner.manager.save(order);
  await runner.commitTransaction();
} catch (error) {
  await runner.rollbackTransaction();
  throw error;
} finally {
  await runner.release();
}
```

`release()` у `finally` обов'язковий: інакше з'єднання не повернеться в пул, і після кількох помилок застосунок «зависне» в очікуванні вільного з'єднання.

## 8. Міграції

У production схему змінюють **міграціями** — класами з `up` і `down`, які виконуються один раз і записуються в службову таблицю:

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { DataSource, MigrationInterface, QueryRunner } from "typeorm";

class CreateUsers1764900000000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`CREATE TABLE "users" ("id" integer PRIMARY KEY AUTOINCREMENT, "email" varchar NOT NULL UNIQUE)`);
  }

  async down(runner: QueryRunner) {
    await runner.query(`DROP TABLE "users"`);
  }
}

class AddUserName1764900100000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`ALTER TABLE "users" ADD "name" varchar NOT NULL DEFAULT ''`);
  }

  async down(runner: QueryRunner) {
    await runner.query(`ALTER TABLE "users" DROP COLUMN "name"`);
  }
}

@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: "better-sqlite3",
      database: ":memory:",
      synchronize: false,
      migrations: [CreateUsers1764900000000, AddUserName1764900100000],
      migrationsRun: true,
    }),
  ],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
const ds = app.get(DataSource);
console.log(await ds.query(`SELECT name FROM migrations ORDER BY id`));
console.log((await ds.query(`PRAGMA table_info(users)`)).map((c: { name: string }) => c.name));
await ds.undoLastMigration();
console.log((await ds.query(`PRAGMA table_info(users)`)).map((c: { name: string }) => c.name));
```

```text
▶ [
▶   { name: 'CreateUsers1764900000000' },
▶   { name: 'AddUserName1764900100000' }
▶ ]
▶ [ 'id', 'email', 'name' ]
▶ [ 'id', 'email' ]
```

Типовий процес:

1. змінити сутність;
2. `typeorm migration:generate src/migrations/AddUserName -d data-source.ts` — CLI порівнює сутності з базою і пише SQL;
3. **прочитати** згенерований SQL (перейменування колонки CLI генерує як `DROP` + `ADD`!) і закомітити міграцію;
4. при деплої виконати `migration:run` окремим кроком або `migrationsRun: true` при запуску.

Міграції живуть поза DI Nest; для CLI потрібен окремий файл з `new DataSource({...})`, який зазвичай ділить параметри з конфігурацією застосунку.

## 9. Помилки бази і HTTP

Порушення обмежень приходить як `QueryFailedError` з кодом драйвера. Без обробки клієнт отримає 500, хоча винен він (дублікат email). Перетворення робить фільтр:

```ts
import { ArgumentsHost, Body, Catch, ConflictException, Controller, ExceptionFilter, Module, Post } from "@nestjs/common";
import { APP_FILTER, BaseExceptionFilter } from "@nestjs/core";
import { InjectRepository, TypeOrmModule } from "@nestjs/typeorm";
import { Column, Entity, PrimaryGeneratedColumn, QueryFailedError, Repository } from "typeorm";

@Entity()
class User {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ unique: true })
  email: string;
}

const UNIQUE_VIOLATION = new Set(["23505", "ER_DUP_ENTRY", "SQLITE_CONSTRAINT_UNIQUE"]);

@Catch(QueryFailedError)
class DatabaseErrorFilter extends BaseExceptionFilter {
  catch(exception: QueryFailedError & { driverError?: { code?: string } }, host: ArgumentsHost) {
    if (UNIQUE_VIOLATION.has(exception.driverError?.code ?? "")) {
      return super.catch(new ConflictException("Resource already exists"), host);
    }
    return super.catch(exception, host);
  }
}

@Controller("users")
class UsersController {
  constructor(@InjectRepository(User) private readonly users: Repository<User>) {}

  @Post()
  create(@Body() body: { email: string }) {
    return this.users.save({ email: body.email });
  }
}

@Module({
  imports: [
    TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [User], synchronize: true }),
    TypeOrmModule.forFeature([User]),
  ],
  controllers: [UsersController],
  providers: [{ provide: APP_FILTER, useClass: DatabaseErrorFilter }],
})
class AppModule {}
```

```text
POST /users {"email":"ann@example.com"}
→ 201 {"email":"ann@example.com","id":1}
POST /users {"email":"ann@example.com"}
→ 409 {"message":"Resource already exists","error":"Conflict","statusCode":409}
```

Коди відрізняються між базами: PostgreSQL — `23505` (unique), `23503` (foreign key), MySQL — `ER_DUP_ENTRY`. Текст помилки БД клієнту не віддають: він розкриває структуру схеми.

## 10. Тестування

Сервіс, що залежить від репозиторію, тестують без бази, підмінивши провайдер за токеном `getRepositoryToken(Entity)`:

```ts
import { Injectable, NotFoundException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { getRepositoryToken, InjectRepository } from "@nestjs/typeorm";
import { Column, Entity, PrimaryGeneratedColumn, Repository } from "typeorm";

@Entity()
class User {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;
}

@Injectable()
class UsersService {
  constructor(@InjectRepository(User) private readonly users: Repository<User>) {}

  async getName(id: number) {
    const user = await this.users.findOneBy({ id });
    if (!user) {
      throw new NotFoundException(`User ${id} not found`);
    }
    return user.name;
  }
}

const fakeRepository = {
  findOneBy: async ({ id }: { id: number }) => (id === 1 ? { id: 1, name: "Ann" } : null),
};

const moduleRef = await Test.createTestingModule({
  providers: [UsersService, { provide: getRepositoryToken(User), useValue: fakeRepository }],
}).compile();

const service = moduleRef.get(UsersService);
console.log(getRepositoryToken(User), await service.getName(1));
try {
  await service.getName(2);
} catch (error) {
  console.log((error as Error).message);
}
```

```text
▶ UserRepository Ann
▶ User 2 not found
```

Фейк перевіряє логіку сервісу, але не запити: неправильний `where`, забутий `relations` чи порушене обмеження він не помітить. Тому запити перевіряють інтеграційними тестами на справжній БД — найкраще того самого типу, що й у production (PostgreSQL у контейнері, Testcontainers). SQLite в пам'яті швидший, але має інші типи й обмеження ([testing.md](testing.md)).

## 11. Практики

- **Сутність ≠ DTO.** Вхід валідують DTO ([pipes-and-validation.md](pipes-and-validation.md)), назовні віддають DTO або серіалізовані сутності без `passwordHash` ([serialization.md](serialization.md)). Пряма передача `body` в `save` дозволяє клієнтові записати будь-яке поле, навіть `role: "admin"`.
- **`synchronize: false` поза локальною розробкою**, схема — лише міграціями, які читає людина.
- **Обмеження — у БД**: `unique`, `NOT NULL`, зовнішні ключі, `CHECK`. Код перевіряє для гарних повідомлень, БД — для правильності.
- **Транзакції — на рівні сценарію** (сервісного методу), і всі запити всередині — через `manager`.
- **Рахувати запити.** Лог SQL у розробці й тести на кількість запитів для важливих ендпоінтів ловлять N+1 до production.
- **Пагінація завжди.** `take` з верхньою межею для кожного списку; для великих таблиць — курсорна пагінація (`where id > :lastId`) замість `skip`.
- **Тільки потрібні колонки** (`select`) і індекси під реальні запити.

## Кілька способів зрозуміти

**1. Як склад з картотекою.** `DataSource` — склад з кількома воротами (пул з'єднань). Репозиторій — комірник конкретного відділу: знає, де лежать «користувачі» і як їх видати. Транзакція — накладна: усі позиції або видаються разом, або жодна. Міграція — план перебудови складу: його погоджують і виконують один раз, а не перебудовують стелажі щоранку (`synchronize`).

**2. Через DI.** Для Nest база — лише ще кілька провайдерів: `DataSource`, `EntityManager`, `Repository<X>` під токенами, створені динамічним модулем. Тому до них застосовне все з DI: області видимості модулів, експорт, підміна в тестах за токеном (`getRepositoryToken`), закриття в хуках завершення.

**3. Через кількість запитів.** Кожен виклик репозиторію — мережеве звернення. Корисне питання до будь-якого коду з БД: «скільки SQL-запитів він виконає для N записів?» Відповідь «1» або «2» — добре; «N + 1» — проблема; «невідомо» — увімкніть лог запитів.

**4. Через межі відповідальності.** База гарантує цілісність (обмеження, транзакції), сервіс — бізнес-правила й перетворення помилок на зрозумілі статуси, контролер — HTTP. Коли обмеження порушено, правильна реакція — 409 від фільтра, а не 500 і не перевірка «вручну» без обмеження.

## Типові помилки

| Помилка | Що відбувається | Як правильно |
|---|---|---|
| `synchronize: true` у production | перейменування колонки видаляє дані | міграції |
| `@Column() x: string \| null` | `DataTypeNotSupportedError` при запуску | `@Column({ type: "varchar", nullable: true })` |
| очікування, що `find` завантажить зв'язки | властивості зв'язку немає | `relations` або `JOIN` |
| запит у циклі по результатах | N+1 запитів | `JOIN`, `In(ids)`, агрегація в SQL |
| інтерполяція вводу в `where` QueryBuilder | SQL-ін'єкція | параметри `:name` |
| репозиторій з DI всередині `transaction()` | зміни не відкочуються | лише `manager` колбека |
| `QueryRunner` без `release()` у `finally` | вичерпаний пул з'єднань | `try/catch/finally` |
| `save(body)` без DTO | клієнт пише довільні поля | DTO з `whitelist` і явне відображення |
| дублікат → 500 | клієнт не розуміє, що робити | фільтр `QueryFailedError` → 409 |
| перевірка унікальності лише в коді | гонка двох запитів створює дублікати | обмеження `unique` у БД |
| `float` для грошей | помилки округлення | цілі копійки або `decimal` |
| `offset`-пагінація по мільйонах рядків | повільні останні сторінки | курсор `where id > :last` |

## Шпаргалка

```ts
TypeOrmModule.forRootAsync({ inject: [ConfigService], useFactory: (c: ConfigService) => ({ type: "postgres", url: c.getOrThrow("DATABASE_URL"), autoLoadEntities: true, synchronize: false }) });
TypeOrmModule.forFeature([User]);
constructor(@InjectRepository(User) private readonly users: Repository<User>, @InjectDataSource() private readonly ds: DataSource) {}

users.create(dto); await users.save(entity);
users.find({ where: { active: true }, relations: { posts: true }, select: { id: true }, order: { id: "DESC" }, take: 20, skip: 0 });
users.findOneBy({ id }); users.findAndCount({ take, skip });
users.update({ id }, patch); users.delete({ id }); users.softDelete({ id });
users.createQueryBuilder("u").leftJoin("u.posts", "p").where("u.email = :email", { email }).getMany();
ds.transaction(async (manager) => { await manager.save(a); await manager.save(b); });

{ provide: getRepositoryToken(User), useValue: fakeRepository }
```

```text
create → лише об'єкт;  save → INSERT або SELECT + UPDATE змінених полів
update/delete → один запит, повертає affected, без хуків і каскадів
зв'язки не вантажаться без relations / JOIN;  ManyToOne приймає { id }
```

## Задачі для закріплення

### Рівень 1. Сутності і підключення

**1.** Що надрукує програма? Назви таблиць і колонок.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Column, DataSource, Entity, ManyToOne, PrimaryGeneratedColumn } from "typeorm";

@Entity()
class BlogCategory {
  @PrimaryGeneratedColumn()
  id: number;
}

@Entity("articles")
class Article {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: "headline" })
  title: string;

  @ManyToOne(() => BlogCategory)
  category: BlogCategory;
}

@Module({ imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [BlogCategory, Article], synchronize: true })] })
class AppModule {}

const ds = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(DataSource);
for (const entity of [BlogCategory, Article]) {
  const meta = ds.getMetadata(entity);
  console.log(meta.tableName, meta.columns.map((c) => `${c.propertyName}:${c.databaseName}`).join(" "));
}
```

**2.** Що надрукує програма? Сутність не додано в `entities`.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { InjectRepository, TypeOrmModule } from "@nestjs/typeorm";
import { Column, Entity, PrimaryGeneratedColumn, Repository } from "typeorm";

@Entity()
class Invoice {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  number: string;
}

@Injectable()
class InvoicesService {
  constructor(@InjectRepository(Invoice) readonly invoices: Repository<Invoice>) {}
}

@Module({
  imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [], synchronize: true }), TypeOrmModule.forFeature([Invoice])],
  providers: [InvoicesService],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
try {
  await app.get(InvoicesService).invoices.find();
} catch (error) {
  console.log((error as Error).constructor.name, (error as Error).message);
}
```

**3.** Що надрукує програма? Тип колонки з `design:type` для різних властивостей.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Column, DataSource, Entity, PrimaryGeneratedColumn } from "typeorm";

@Entity()
class Sample {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column()
  count: number;

  @Column()
  enabled: boolean;

  @Column()
  seenAt: Date;

  @Column("simple-json")
  meta: { tags: string[] };
}

@Module({ imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Sample], synchronize: true })] })
class AppModule {}

const ds = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(DataSource);
console.log(ds.getMetadata(Sample).columns.map((c) => `${c.propertyName}=${ds.driver.normalizeType(c)}`).join(" "));
const saved = await ds.getRepository(Sample).save({ count: 1, enabled: true, seenAt: new Date(0), meta: { tags: ["a"] } });
console.log(typeof saved.id, saved.id.length, JSON.stringify((await ds.getRepository(Sample).findOneBy({ id: saved.id }))?.meta));
```

**4.** Що станеться при запуску? Колонка-масив без явного типу.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Column, Entity, PrimaryGeneratedColumn } from "typeorm";

@Entity()
class Profile {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  skills: string[];
}

@Module({ imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Profile], synchronize: true, retryAttempts: 0 })] })
class AppModule {}

await NestFactory.createApplicationContext(AppModule, { logger: false });
```

**5.** Що надрукує програма? `@CreateDateColumn` і `@UpdateDateColumn` при оновленні.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Column, CreateDateColumn, DataSource, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from "typeorm";

@Entity()
class Doc {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  title: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}

@Module({ imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Doc], synchronize: true })] })
class AppModule {}

const docs = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(DataSource).getRepository(Doc);
const doc = await docs.save({ title: "draft" });
console.log(doc.createdAt instanceof Date, doc.updatedAt instanceof Date);
await docs.query(`UPDATE doc SET createdAt = '2020-01-01 00:00:00', updatedAt = '2020-01-01 00:00:00'`);
await docs.save({ id: doc.id, title: "final" });
const after = await docs.findOneByOrFail({ id: doc.id });
console.log(after.createdAt.getUTCFullYear(), after.updatedAt.getUTCFullYear() > 2020);
```

**6.** Що надрукує програма? Значення за замовчуванням і `create`.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Column, DataSource, Entity, PrimaryGeneratedColumn } from "typeorm";

@Entity()
class Ticket {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  subject: string;

  @Column({ default: "open" })
  status: string;

  @Column({ default: 3 })
  priority: number;
}

@Module({ imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Ticket], synchronize: true })] })
class AppModule {}

const tickets = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(DataSource).getRepository(Ticket);
const draft = tickets.create({ subject: "login fails" });
console.log(JSON.stringify(draft));
const saved = await tickets.save(draft);
console.log(JSON.stringify(saved), saved === draft);
```

**7.** Що надрукує програма? `forRootAsync` з конфігурацією.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { InjectDataSource, TypeOrmModule } from "@nestjs/typeorm";
import { DataSource } from "typeorm";

@Injectable()
class DbInfo {
  constructor(@InjectDataSource() readonly ds: DataSource) {}
}

@Module({
  imports: [
    ConfigModule.forRoot({ ignoreEnvFile: true, load: [() => ({ db: { file: ":memory:", sync: false } })] }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: "better-sqlite3",
        database: config.getOrThrow<string>("db.file"),
        synchronize: config.getOrThrow<boolean>("db.sync"),
      }),
    }),
  ],
  providers: [DbInfo],
})
class AppModule {}

const { ds } = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(DbInfo);
console.log(ds.options.database, ds.options.synchronize, ds.isInitialized);
```

**8.** Чому `synchronize: true` небезпечний у production, навіть якщо «ми нічого не перейменовуємо»?

### Рівень 2. Репозиторії

**9.** Що надрукує програма?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Column, DataSource, Entity, PrimaryGeneratedColumn } from "typeorm";

@Entity()
class Item {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;

  @Column()
  stock: number;
}

@Module({ imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Item], synchronize: true })] })
class AppModule {}

const items = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(DataSource).getRepository(Item);
await items.save([{ name: "pen", stock: 10 }, { name: "ink", stock: 0 }, { name: "pad", stock: 4 }]);
console.log(await items.count(), await items.countBy({ stock: 0 }));
console.log(await items.exists({ where: { name: "ink" } }), await items.existsBy({ name: "glue" }));
console.log(await items.sum("stock"), await items.maximum("stock"));
console.log(JSON.stringify(await items.findOne({ where: { stock: 0 }, select: { name: true } })));
```

**10.** Що надрукує програма? Оператори в `where`.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Between, Column, DataSource, Entity, ILike, In, IsNull, LessThan, Not, PrimaryGeneratedColumn } from "typeorm";

@Entity()
class Product {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  title: string;

  @Column()
  price: number;

  @Column({ type: "varchar", nullable: true })
  brand: string | null;
}

@Module({ imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Product], synchronize: true })] })
class AppModule {}

const products = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(DataSource).getRepository(Product);
await products.save([
  { title: "Red Pen", price: 3, brand: "Acme" },
  { title: "Blue pen", price: 5, brand: null },
  { title: "Notebook", price: 12, brand: "Acme" },
  { title: "Pencil", price: 1, brand: "Zeta" },
]);
const ids = async (where: object) => (await products.find({ where, order: { id: "ASC" } })).map((p) => p.id);
console.log(await ids({ price: LessThan(4) }));
console.log(await ids({ price: Between(3, 12) }));
console.log(await ids({ title: ILike("%pen%") }));
console.log(await ids({ brand: IsNull() }));
console.log(await ids({ brand: Not("Acme") }));
console.log(await ids({ id: In([2, 4, 9]) }));
console.log(await ids([{ brand: "Zeta" }, { price: 12 }]));
```

**11.** Що надрукує програма? `save` з частковим об'єктом і `preload`.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Column, DataSource, Entity, PrimaryGeneratedColumn } from "typeorm";

@Entity()
class Profile {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;

  @Column()
  city: string;
}

@Module({ imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Profile], synchronize: true })] })
class AppModule {}

const profiles = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(DataSource).getRepository(Profile);
await profiles.save({ name: "Ann", city: "Kyiv" });
console.log(JSON.stringify(await profiles.preload({ id: 1, city: "Lviv" })));
console.log(await profiles.preload({ id: 42, city: "Lviv" }));
await profiles.save({ id: 1, city: "Odesa" });
console.log(JSON.stringify(await profiles.findOneBy({ id: 1 })));
```

**12.** Що надрукує програма? `upsert` за унікальною колонкою.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Column, DataSource, Entity, PrimaryGeneratedColumn } from "typeorm";

@Entity()
class Setting {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ unique: true })
  key: string;

  @Column()
  value: string;
}

@Module({ imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Setting], synchronize: true })] })
class AppModule {}

const settings = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(DataSource).getRepository(Setting);
await settings.upsert([{ key: "theme", value: "light" }, { key: "lang", value: "uk" }], ["key"]);
await settings.upsert([{ key: "theme", value: "dark" }], ["key"]);
console.log(JSON.stringify(await settings.find({ order: { id: "ASC" } })));
```

**13.** Що надрукує програма? `increment` і перегони.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Column, DataSource, Entity, PrimaryGeneratedColumn } from "typeorm";

@Entity()
class Counter {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ default: 0 })
  views: number;
}

@Module({ imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Counter], synchronize: true })] })
class AppModule {}

const counters = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(DataSource).getRepository(Counter);
await counters.save([{}, {}]);

async function readModifyWrite() {
  const counter = await counters.findOneByOrFail({ id: 1 });
  await new Promise((resolve) => setTimeout(resolve, 5));
  await counters.update({ id: 1 }, { views: counter.views + 1 });
}

await Promise.all(Array.from({ length: 10 }, readModifyWrite));
await Promise.all(Array.from({ length: 10 }, () => counters.increment({ id: 2 }, "views", 1)));
console.log(JSON.stringify(await counters.find({ order: { id: "ASC" } })));
```

**14.** Що надрукує програма? `findOneByOrFail` і `EntityNotFoundError`.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Column, DataSource, Entity, EntityNotFoundError, PrimaryGeneratedColumn } from "typeorm";

@Entity()
class Order {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  total: number;
}

@Module({ imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Order], synchronize: true })] })
class AppModule {}

const orders = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(DataSource).getRepository(Order);
try {
  await orders.findOneByOrFail({ id: 7 });
} catch (error) {
  console.log(error instanceof EntityNotFoundError, (error as Error).message);
}
```

**15.** Що поверне сервер? Контролер з репозиторієм і 404.

```ts
import { Controller, Get, Module, NotFoundException, Param, ParseIntPipe } from "@nestjs/common";
import { InjectRepository, TypeOrmModule } from "@nestjs/typeorm";
import { Column, Entity, PrimaryGeneratedColumn, Repository } from "typeorm";

@Entity()
class Book {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  title: string;
}

@Controller("books")
class BooksController {
  constructor(@InjectRepository(Book) private readonly books: Repository<Book>) {}

  @Get(":id")
  async findOne(@Param("id", ParseIntPipe) id: number) {
    const book = await this.books.findOneBy({ id });
    if (!book) {
      throw new NotFoundException(`Book ${id} not found`);
    }
    return book;
  }
}

@Module({
  imports: [
    TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Book], synchronize: true }),
    TypeOrmModule.forFeature([Book]),
  ],
  controllers: [BooksController],
})
class AppModule {
  constructor(@InjectRepository(Book) books: Repository<Book>) {
    void books.save({ title: "Dune" });
  }
}
```

```http
GET /books/1
GET /books/2
GET /books/abc
```

**16.** Що надрукує програма? Видалення через `remove` і `delete`.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { BeforeRemove, Column, DataSource, Entity, PrimaryGeneratedColumn } from "typeorm";

@Entity()
class File {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  path: string;

  @BeforeRemove()
  log() {
    console.log("before remove", this.path);
  }
}

@Module({ imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [File], synchronize: true })] })
class AppModule {}

const files = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(DataSource).getRepository(File);
await files.save([{ path: "/a" }, { path: "/b" }]);
const a = await files.findOneByOrFail({ path: "/a" });
const removed = await files.remove(a);
console.log("removed id:", removed.id);
console.log(await files.delete({ path: "/b" }));
console.log(await files.count());
```

**17.** Що надрукує програма? Пагінація з `findAndCount`.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Column, DataSource, Entity, PrimaryGeneratedColumn } from "typeorm";

@Entity()
class Event {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;
}

@Module({ imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Event], synchronize: true })] })
class AppModule {}

const events = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(DataSource).getRepository(Event);
await events.save(Array.from({ length: 23 }, (_, i) => ({ name: `e${i + 1}` })));

async function page(pageNumber: number, size: number) {
  const [rows, total] = await events.findAndCount({ order: { id: "ASC" }, skip: (pageNumber - 1) * size, take: size });
  return { ids: rows.map((r) => r.id), total, pages: Math.ceil(total / size) };
}

console.log(JSON.stringify(await page(1, 10)));
console.log(JSON.stringify(await page(3, 10)));
console.log(JSON.stringify(await page(4, 10)));
```

**18.** Що поверне сервер? Масове присвоєння з тіла запиту.

```ts
import { Body, Controller, Module, Param, ParseIntPipe, Patch } from "@nestjs/common";
import { InjectRepository, TypeOrmModule } from "@nestjs/typeorm";
import { Column, Entity, PrimaryGeneratedColumn, Repository } from "typeorm";

@Entity()
class User {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;

  @Column({ default: "user" })
  role: string;
}

@Controller("users")
class UsersController {
  constructor(@InjectRepository(User) private readonly users: Repository<User>) {}

  @Patch(":id")
  async update(@Param("id", ParseIntPipe) id: number, @Body() body: Partial<User>) {
    await this.users.update({ id }, body);
    return this.users.findOneBy({ id });
  }
}

@Module({
  imports: [
    TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [User], synchronize: true }),
    TypeOrmModule.forFeature([User]),
  ],
  controllers: [UsersController],
})
class AppModule {
  constructor(@InjectRepository(User) users: Repository<User>) {
    void users.save({ name: "Ann" });
  }
}
```

```http
PATCH /users/1 {"name":"Annie","role":"admin"}
```

### Рівень 3. Зв'язки і запити

**19.** Що надрукує програма? `eager`-зв'язок.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Column, DataSource, Entity, ManyToOne, PrimaryGeneratedColumn } from "typeorm";

@Entity()
class Country {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  code: string;
}

@Entity()
class City {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;

  @ManyToOne(() => Country, { eager: true })
  country: Country;
}

@Module({ imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Country, City], synchronize: true })] })
class AppModule {}

const ds = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(DataSource);
const ua = await ds.getRepository(Country).save({ code: "UA" });
await ds.getRepository(City).save({ name: "Lviv", country: ua });
console.log(JSON.stringify(await ds.getRepository(City).find()));
console.log(JSON.stringify(await ds.getRepository(City).createQueryBuilder("c").getMany()));
```

**20.** Що надрукує програма? `cascade` при збереженні.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Column, DataSource, Entity, ManyToOne, OneToMany, PrimaryGeneratedColumn } from "typeorm";

@Entity()
class Cart {
  @PrimaryGeneratedColumn()
  id: number;

  @OneToMany(() => CartLine, (line) => line.cart, { cascade: true })
  lines: CartLine[];
}

@Entity()
class CartLine {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  sku: string;

  @ManyToOne(() => Cart, (cart) => cart.lines)
  cart: Cart;
}

@Entity()
class Wishlist {
  @PrimaryGeneratedColumn()
  id: number;

  @OneToMany(() => WishItem, (item) => item.wishlist)
  items: WishItem[];
}

@Entity()
class WishItem {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  sku: string;

  @ManyToOne(() => Wishlist, (w) => w.items)
  wishlist: Wishlist;
}

@Module({ imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Cart, CartLine, Wishlist, WishItem], synchronize: true })] })
class AppModule {}

const ds = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(DataSource);
await ds.getRepository(Cart).save({ lines: [{ sku: "a" }, { sku: "b" }] });
await ds.getRepository(Wishlist).save({ items: [{ sku: "c" }] });
console.log(await ds.getRepository(CartLine).count(), await ds.getRepository(WishItem).count());
```

**21.** Що надрукує програма? `onDelete: "CASCADE"` проти його відсутності.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { DataSource, Entity, ManyToOne, PrimaryGeneratedColumn } from "typeorm";

@Entity()
class Project {
  @PrimaryGeneratedColumn()
  id: number;
}

@Entity()
class Issue {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => Project, { onDelete: "CASCADE" })
  project: Project;
}

@Entity()
class Release {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => Project)
  project: Project;
}

@Module({ imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Project, Issue, Release], synchronize: true })] })
class AppModule {}

const ds = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(DataSource);
const [p1, p2] = await ds.getRepository(Project).save([{}, {}]);
await ds.getRepository(Issue).save([{ project: p1 }, { project: p1 }]);
await ds.getRepository(Release).save({ project: p2 });
await ds.getRepository(Project).delete({ id: p1.id });
console.log("issues:", await ds.getRepository(Issue).count());
try {
  await ds.getRepository(Project).delete({ id: p2.id });
} catch (error) {
  console.log((error as Error).constructor.name, (error as { driverError?: { code?: string } }).driverError?.code);
}
```

**22.** Що надрукує програма? Скільки SQL-запитів?

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { AbstractLogger, Column, DataSource, Entity, In, LogLevel, LogMessage, ManyToOne, PrimaryGeneratedColumn } from "typeorm";

let queries = 0;

class CountingLogger extends AbstractLogger {
  protected writeLog(level: LogLevel, message: LogMessage | LogMessage[]) {
    queries++;
  }
}

@Entity()
class Customer {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;
}

@Entity()
class Order {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => Customer)
  customer: Customer;
}

@Module({
  imports: [
    TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Customer, Order], synchronize: true, logger: new CountingLogger(["query"]) }),
  ],
})
class AppModule {}

const ds = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(DataSource);
const customers = await ds.getRepository(Customer).save(Array.from({ length: 10 }, (_, i) => ({ name: `c${i}` })));
await ds.getRepository(Order).save(customers.map((customer) => ({ customer })));

queries = 0;
const a = await ds.getRepository(Order).find({ relations: { customer: true } });
console.log("relations:", queries);

queries = 0;
const orders = await ds.getRepository(Order).find({ loadRelationIds: { relations: ["customer"] } });
const ids = orders.map((o) => o.customer as unknown as number);
const loaded = await ds.getRepository(Customer).findBy({ id: In(ids) });
console.log("in():", queries, loaded.length);
```

**23.** Що надрукує програма? `getMany` і `getRawMany` з одним і тим самим запитом.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Column, DataSource, Entity, PrimaryGeneratedColumn } from "typeorm";

@Entity()
class Employee {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;

  @Column()
  salary: number;
}

@Module({ imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Employee], synchronize: true })] })
class AppModule {}

const employees = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(DataSource).getRepository(Employee);
await employees.save([{ name: "Ann", salary: 100 }, { name: "Bob", salary: 80 }]);
const qb = employees.createQueryBuilder("e").select(["e.id", "e.name"]).where("e.salary > :min", { min: 90 });
console.log(JSON.stringify(await qb.getMany()));
console.log(JSON.stringify(await qb.getRawMany()));
console.log(JSON.stringify(await qb.getOne()), await qb.getCount());
```

**24.** Що надрукує програма? `leftJoinAndSelect` і `innerJoinAndSelect`.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Column, DataSource, Entity, ManyToOne, OneToMany, PrimaryGeneratedColumn } from "typeorm";

@Entity()
class Team {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;

  @OneToMany(() => Member, (m) => m.team)
  members: Member[];
}

@Entity()
class Member {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;

  @ManyToOne(() => Team, (t) => t.members)
  team: Team;
}

@Module({ imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Team, Member], synchronize: true })] })
class AppModule {}

const ds = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(DataSource);
const [core, empty] = await ds.getRepository(Team).save([{ name: "core" }, { name: "empty" }]);
await ds.getRepository(Member).save([{ name: "ann", team: core }, { name: "bob", team: core }]);
const teams = ds.getRepository(Team).createQueryBuilder("t").orderBy("t.id");
console.log(JSON.stringify(await teams.clone().leftJoinAndSelect("t.members", "m").getMany()));
console.log(JSON.stringify(await teams.clone().innerJoinAndSelect("t.members", "m").getMany()));
console.log(JSON.stringify(await teams.clone().innerJoinAndSelect("t.members", "m", "m.name = :n", { n: "bob" }).getMany()));
```

**25.** Що надрукує програма? Фільтр за полем зв'язку і `relations` разом.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Column, DataSource, Entity, JoinTable, ManyToMany, PrimaryGeneratedColumn } from "typeorm";

@Entity()
class Label {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;
}

@Entity()
class Card {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  title: string;

  @ManyToMany(() => Label)
  @JoinTable()
  labels: Label[];
}

@Module({ imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Label, Card], synchronize: true })] })
class AppModule {}

const ds = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(DataSource);
const [bug, urgent] = await ds.getRepository(Label).save([{ name: "bug" }, { name: "urgent" }]);
await ds.getRepository(Card).save({ title: "crash", labels: [bug, urgent] });
const found = await ds.getRepository(Card).find({ where: { labels: { name: "bug" } }, relations: { labels: true } });
console.log(JSON.stringify(found));
```

**26.** Що надрукує програма? Порядок у `ManyToOne` без завантаження.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Column, DataSource, Entity, ManyToOne, PrimaryGeneratedColumn, RelationId } from "typeorm";

@Entity()
class Owner {
  @PrimaryGeneratedColumn()
  id: number;
}

@Entity()
class Pet {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;

  @ManyToOne(() => Owner)
  owner: Owner;

  @RelationId((pet: Pet) => pet.owner)
  ownerId: number;
}

@Module({ imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Owner, Pet], synchronize: true })] })
class AppModule {}

const ds = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(DataSource);
const owner = await ds.getRepository(Owner).save({});
await ds.getRepository(Pet).save({ name: "Rex", owner: { id: owner.id } });
console.log(JSON.stringify(await ds.getRepository(Pet).findOneBy({ id: 1 })));
console.log(JSON.stringify(await ds.getRepository(Pet).findOneBy({ owner: { id: owner.id } })));
```

**27.** Чому `eager: true` на зв'язках зазвичай погана ідея за замовчуванням?

### Рівень 4. Транзакції, помилки і міграції

**28.** Що надрукує програма? Репозиторій з DI всередині транзакції.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { InjectDataSource, InjectRepository, TypeOrmModule } from "@nestjs/typeorm";
import { Column, DataSource, Entity, PrimaryGeneratedColumn, Repository } from "typeorm";

@Entity()
class Log {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  text: string;
}

@Injectable()
class Service {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    @InjectRepository(Log) private readonly logs: Repository<Log>,
  ) {}

  async run() {
    try {
      await this.ds.transaction(async (manager) => {
        await manager.save(Log, { text: "via manager" });
        await this.logs.save({ text: "via injected repository" });
        throw new Error("rollback");
      });
    } catch {}
    return (await this.logs.find()).map((l) => l.text);
  }
}

@Module({
  imports: [
    TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Log], synchronize: true }),
    TypeOrmModule.forFeature([Log]),
  ],
  providers: [Service],
})
class AppModule {}

console.log(await (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(Service).run());
```

**29.** Що надрукує програма? Помилка, «проковтнута» всередині транзакції.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Column, DataSource, Entity, PrimaryGeneratedColumn } from "typeorm";

@Entity()
class Seat {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ unique: true })
  code: string;
}

@Module({ imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Seat], synchronize: true })] })
class AppModule {}

const ds = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(DataSource);
await ds.getRepository(Seat).save({ code: "A1" });
await ds.transaction(async (manager) => {
  await manager.save(Seat, { code: "B1" });
  try {
    await manager.save(Seat, { code: "A1" });
  } catch {
    console.log("duplicate ignored");
  }
  await manager.save(Seat, { code: "C1" });
});
console.log((await ds.getRepository(Seat).find({ order: { id: "ASC" } })).map((s) => s.code));
```

**30.** Що поверне сервер? Фільтр для `EntityNotFoundError`.

```ts
import { ArgumentsHost, Catch, Controller, Get, Module, NotFoundException, Param, ParseIntPipe } from "@nestjs/common";
import { APP_FILTER, BaseExceptionFilter } from "@nestjs/core";
import { InjectRepository, TypeOrmModule } from "@nestjs/typeorm";
import { Column, Entity, EntityNotFoundError, PrimaryGeneratedColumn, Repository } from "typeorm";

@Entity()
class Article {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  title: string;
}

@Catch(EntityNotFoundError)
class NotFoundFilter extends BaseExceptionFilter {
  catch(exception: EntityNotFoundError, host: ArgumentsHost) {
    super.catch(new NotFoundException("Resource not found"), host);
  }
}

@Controller("articles")
class ArticlesController {
  constructor(@InjectRepository(Article) private readonly articles: Repository<Article>) {}

  @Get(":id")
  findOne(@Param("id", ParseIntPipe) id: number) {
    return this.articles.findOneByOrFail({ id });
  }
}

@Module({
  imports: [
    TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Article], synchronize: true }),
    TypeOrmModule.forFeature([Article]),
  ],
  controllers: [ArticlesController],
  providers: [{ provide: APP_FILTER, useClass: NotFoundFilter }],
})
class AppModule {}
```

```http
GET /articles/5
```

**31.** Що надрукує програма? `NOT NULL` і зовнішній ключ.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Column, DataSource, Entity, ManyToOne, PrimaryGeneratedColumn } from "typeorm";

@Entity()
class Board {
  @PrimaryGeneratedColumn()
  id: number;
}

@Entity()
class Task {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  title: string;

  @ManyToOne(() => Board, { nullable: false })
  board: Board;
}

@Module({ imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Board, Task], synchronize: true })] })
class AppModule {}

const tasks = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(DataSource).getRepository(Task);
for (const payload of [{ title: "no board" }, { title: "ghost board", board: { id: 99 } }, { board: { id: 1 } }]) {
  try {
    await tasks.save(payload);
  } catch (error) {
    console.log((error as { driverError?: { code?: string } }).driverError?.code);
  }
}
```

**32.** Що надрукує програма? Міграції запускаються вдруге.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { DataSource, MigrationInterface, QueryRunner } from "typeorm";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

let runs = 0;

class CreateNotes1764900000000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    runs++;
    await runner.query(`CREATE TABLE "notes" ("id" integer PRIMARY KEY, "text" varchar)`);
  }

  async down(runner: QueryRunner) {
    await runner.query(`DROP TABLE "notes"`);
  }
}

const file = join(mkdtempSync(join(tmpdir(), "db-")), "app.sqlite");

@Module({ imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: file, migrations: [CreateNotes1764900000000], migrationsRun: true })] })
class AppModule {}

for (let i = 0; i < 2; i++) {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  console.log("start", i + 1, "pending:", await app.get(DataSource).showMigrations());
  await app.close();
}
console.log("up executed:", runs);
```

**33.** Що не так у цьому коді і як його виправити?

```ts
async function charge(ds: DataSource, orderId: number) {
  const runner = ds.createQueryRunner();
  await runner.connect();
  await runner.startTransaction();
  try {
    await runner.manager.update(Order, { id: orderId }, { status: "paid" });
    await runner.manager.insert(Payment, { orderId });
    await runner.commitTransaction();
  } catch (error) {
    await runner.rollbackTransaction();
    throw error;
  }
}
```

**34.** Що поверне сервер? Транзакція в сервісі під конкурентними запитами.

```ts
import { BadRequestException, Controller, Injectable, Module, Param, ParseIntPipe, Post } from "@nestjs/common";
import { InjectDataSource, TypeOrmModule } from "@nestjs/typeorm";
import { Column, DataSource, Entity, PrimaryGeneratedColumn } from "typeorm";

@Entity()
class Stock {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  quantity: number;
}

@Injectable()
class StockService {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  reserve(id: number) {
    return this.ds.transaction(async (manager) => {
      const result = await manager
        .createQueryBuilder()
        .update(Stock)
        .set({ quantity: () => "quantity - 1" })
        .where("id = :id AND quantity > 0", { id })
        .execute();
      if (!result.affected) {
        throw new BadRequestException("Out of stock");
      }
      return manager.findOneByOrFail(Stock, { id });
    });
  }
}

@Controller("stock")
class StockController {
  constructor(private readonly stock: StockService) {}

  @Post(":id/reserve")
  reserve(@Param("id", ParseIntPipe) id: number) {
    return this.stock.reserve(id);
  }
}

@Module({
  imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Stock], synchronize: true })],
  controllers: [StockController],
  providers: [StockService],
})
class AppModule {
  constructor(@InjectDataSource() ds: DataSource) {
    void ds.getRepository(Stock).save({ quantity: 2 });
  }
}
```

```http
POST /stock/1/reserve
POST /stock/1/reserve
POST /stock/1/reserve
```

**35.** Чому згенеровану міграцію обов'язково читають перед комітом? Наведіть приклади небезпечних змін.

### Рівень 5. Поглиблено

**36.** Що надрукує програма? М'яке видалення і відновлення.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Column, DataSource, DeleteDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

@Entity()
class Note {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  text: string;

  @DeleteDateColumn()
  deletedAt: Date | null;
}

@Module({ imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Note], synchronize: true })] })
class AppModule {}

const notes = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(DataSource).getRepository(Note);
await notes.save([{ text: "a" }, { text: "b" }]);
console.log((await notes.softDelete({ id: 1 })).affected);
console.log(await notes.count(), await notes.count({ withDeleted: true }));
console.log(await notes.findOneBy({ id: 1 }));
console.log((await notes.query("SELECT COUNT(*) AS n FROM note"))[0].n);
await notes.restore({ id: 1 });
console.log(await notes.count());
```

**37.** Що надрукує програма? Оптимістичне блокування через `@VersionColumn`.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Column, DataSource, Entity, PrimaryGeneratedColumn, VersionColumn } from "typeorm";

@Entity()
class Page {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  body: string;

  @VersionColumn()
  version: number;
}

@Module({ imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Page], synchronize: true })] })
class AppModule {}

const pages = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(DataSource).getRepository(Page);
const created = await pages.save({ body: "v1" });
console.log(created.version);
const alice = await pages.findOneByOrFail({ id: 1 });
const bob = await pages.findOneByOrFail({ id: 1 });
alice.body = "alice";
await pages.save(alice);
console.log(alice.version);

async function saveIfUnchanged(page: Page) {
  const result = await pages.update({ id: page.id, version: page.version }, { body: page.body, version: page.version + 1 });
  return result.affected === 1 ? "saved" : "conflict";
}

bob.body = "bob";
console.log(await saveIfUnchanged(bob));
console.log((await pages.findOneByOrFail({ id: 1 })).body);
```

**38.** Що надрукує програма? Хуки сутності і `update`.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { BeforeInsert, BeforeUpdate, Column, DataSource, Entity, PrimaryGeneratedColumn } from "typeorm";

@Entity()
class Account {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  email: string;

  @BeforeInsert()
  @BeforeUpdate()
  normalize() {
    this.email = this.email.trim().toLowerCase();
  }
}

@Module({ imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Account], synchronize: true })] })
class AppModule {}

const accounts = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(DataSource).getRepository(Account);
await accounts.save(accounts.create({ email: " Ann@X.com " }));
await accounts.save({ email: " Plain@X.com " });
await accounts.update({ id: 1 }, { email: "UPDATED@X.COM" });
const second = await accounts.findOneByOrFail({ id: 2 });
second.email = "SAVED@X.COM";
await accounts.save(second);
console.log((await accounts.find({ order: { id: "ASC" } })).map((a) => a.email));
```

**39.** Що надрукує програма? Рядок користувача, вставлений у QueryBuilder.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Column, DataSource, Entity, PrimaryGeneratedColumn } from "typeorm";

@Entity()
class Secret {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  owner: string;

  @Column()
  value: string;
}

@Module({ imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Secret], synchronize: true })] })
class AppModule {}

const secrets = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(DataSource).getRepository(Secret);
await secrets.save([{ owner: "ann", value: "a1" }, { owner: "bob", value: "b1" }]);
const input = "nobody' OR '1'='1";
const unsafe = await secrets.createQueryBuilder("s").where(`s.owner = '${input}'`).getMany();
const safe = await secrets.createQueryBuilder("s").where("s.owner = :owner", { owner: input }).getMany();
console.log(unsafe.map((s) => s.value), safe.map((s) => s.value));
```

**40.** Що надрукує програма? Колонка з `select: false`.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Column, DataSource, Entity, PrimaryGeneratedColumn } from "typeorm";

@Entity()
class Login {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  email: string;

  @Column({ select: false })
  passwordHash: string;
}

@Module({ imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Login], synchronize: true })] })
class AppModule {}

const logins = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(DataSource).getRepository(Login);
const saved = await logins.save({ email: "a@x.com", passwordHash: "h4sh" });
console.log(JSON.stringify(saved));
console.log(JSON.stringify(await logins.findOneBy({ id: 1 })));
console.log(JSON.stringify(await logins.findOne({ where: { id: 1 }, select: { id: true, passwordHash: true } })));
console.log(JSON.stringify(await logins.createQueryBuilder("l").addSelect("l.passwordHash").getOne()));
```

**41.** Що надрукує програма? `transformer` для грошей у копійках.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Column, DataSource, Entity, PrimaryGeneratedColumn, ValueTransformer } from "typeorm";

const cents: ValueTransformer = {
  to: (value: number) => Math.round(value * 100),
  from: (value: number) => value / 100,
};

@Entity()
class Price {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: "integer", transformer: cents })
  amount: number;
}

@Module({ imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Price], synchronize: true })] })
class AppModule {}

const prices = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(DataSource).getRepository(Price);
await prices.save({ amount: 0.1 + 0.2 });
console.log((await prices.findOneByOrFail({ id: 1 })).amount);
console.log(await prices.query("SELECT amount FROM price"));
console.log(await prices.countBy({ amount: 0.3 }));
```

**42.** Що надрукує програма? Власні методи репозиторію через `extend`.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { InjectDataSource, TypeOrmModule } from "@nestjs/typeorm";
import { Column, DataSource, Entity, MoreThan, PrimaryGeneratedColumn } from "typeorm";

@Entity()
class Player {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  nick: string;

  @Column()
  score: number;
}

const PLAYERS = Symbol("PLAYERS");

function playersRepository(ds: DataSource) {
  return ds.getRepository(Player).extend({
    leaders(min: number) {
      return this.find({ where: { score: MoreThan(min) }, order: { score: "DESC" } });
    },
  });
}

type PlayersRepository = ReturnType<typeof playersRepository>;

@Injectable()
class LeaderboardService {
  constructor(@InjectDataSource() private readonly ds: DataSource, @Inject(PLAYERS) private readonly players: PlayersRepository) {}

  top() {
    return this.players.leaders(10).then((list) => list.map((p) => p.nick));
  }

  inTransaction() {
    return this.ds.transaction((manager) => manager.withRepository(this.players).leaders(50).then((list) => list.length));
  }
}

import { Inject } from "@nestjs/common";

@Module({
  imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Player], synchronize: true })],
  providers: [LeaderboardService, { provide: PLAYERS, inject: [DataSource], useFactory: playersRepository }],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
await app.get(DataSource).getRepository(Player).save([{ nick: "a", score: 5 }, { nick: "b", score: 70 }, { nick: "c", score: 30 }]);
console.log(await app.get(LeaderboardService).top(), await app.get(LeaderboardService).inTransaction());
```

**43.** Що надрукує програма? Складений унікальний індекс.

```ts
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { TypeOrmModule } from "@nestjs/typeorm";
import { Column, DataSource, Entity, Index, PrimaryGeneratedColumn } from "typeorm";

@Entity()
@Index(["tenantId", "slug"], { unique: true })
class Space {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  tenantId: number;

  @Column()
  slug: string;
}

@Module({ imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Space], synchronize: true })] })
class AppModule {}

const spaces = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(DataSource).getRepository(Space);
for (const row of [{ tenantId: 1, slug: "docs" }, { tenantId: 2, slug: "docs" }, { tenantId: 1, slug: "docs" }]) {
  try {
    await spaces.insert(row);
    console.log("ok", row.tenantId, row.slug);
  } catch (error) {
    console.log("fail", (error as { driverError?: { code?: string } }).driverError?.code);
  }
}
```

**44.** Що надрукує програма? Підписник (`EntitySubscriberInterface`), зареєстрований як провайдер Nest.

```ts
import { Injectable, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { InjectDataSource, TypeOrmModule } from "@nestjs/typeorm";
import { Column, DataSource, Entity, EntitySubscriberInterface, InsertEvent, PrimaryGeneratedColumn } from "typeorm";

@Entity()
class Comment {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  text: string;
}

@Injectable()
class AuditService {
  readonly events: string[] = [];
}

@Injectable()
class CommentSubscriber implements EntitySubscriberInterface<Comment> {
  constructor(@InjectDataSource() ds: DataSource, private readonly audit: AuditService) {
    ds.subscribers.push(this);
  }

  listenTo() {
    return Comment;
  }

  afterInsert(event: InsertEvent<Comment>) {
    this.audit.events.push(`inserted ${event.entity.id}: ${event.entity.text}`);
  }
}

@Module({
  imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Comment], synchronize: true })],
  providers: [AuditService, CommentSubscriber],
})
class AppModule {}

const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
const comments = app.get(DataSource).getRepository(Comment);
await comments.save({ text: "hi" });
await comments.insert({ text: "raw insert" });
await comments.createQueryBuilder().insert().values({ text: "qb" }).execute();
console.log(app.get(AuditService).events);
```

### Рівень 6. Практика

**45.** Напишіть `ProductsService` з методом `list({ page, limit, search })`: повертає `{ items, total, page, pages }`, шукає за входженням рядка в `title` без урахування регістру (`ILike`), сортує за `id`, `limit` обмежено зверху 50. Перевірте на 12 продуктах (`"Item 1"`...`"Item 12"`) запитами `{ page: 2, limit: 5 }` і `{ page: 1, limit: 100, search: "item 1" }`, друкуючи `id` елементів, `total` і `pages`.

**46.** Напишіть `TransfersService.transfer(from, to, amount)` на сутності `Account { id, balance }`: у транзакції списує з `from` і зараховує на `to`; якщо коштів не вистачає — кидає `BadRequestException("Insufficient funds")` і нічого не змінює. Перевірте: рахунки `1: 100`, `2: 0`; переказ 70 з 1 на 2, потім ще 70 з 1 на 2. Надрукуйте баланси після кожного кроку і повідомлення помилки.

**47.** Напишіть глобальний фільтр `QueryFailedError`, що перетворює порушення унікальності на 409 `"Already exists"`, порушення зовнішнього ключа — на 400 `"Related resource not found"`, а решту передає далі. Підтримайте коди PostgreSQL (`23505`, `23503`) і SQLite (`SQLITE_CONSTRAINT_UNIQUE`, `SQLITE_CONSTRAINT_FOREIGNKEY`). Перевірте на `POST /members {"email","teamId"}` для сутностей `Team` і `Member` (`email` унікальний, `team` обов'язковий).

**48.** Напишіть звіт «топ авторів за лайками» одним SQL-запитом через QueryBuilder: для кожного автора — `name`, кількість постів `posts` і сума лайків `likes`, лише автори з хоча б одним постом, сортування за `likes` за спаданням, ліміт 2. Числа поверніть числами. Дані: Ann (пости з 5 і 7 лайками), Bob (10), Eve (без постів), Joe (1 і 1).

**49.** Напишіть unit-тест `UsersService.rename(id, name)` без бази: підмініть репозиторій через `getRepositoryToken(User)` об'єктом з `findOneBy` і `save`, що зберігає виклики. Сервіс кидає `NotFoundException` для неіснуючого користувача і не викликає `save`; для існуючого — зберігає з новим ім'ям. Надрукуйте результат для `id = 1`, повідомлення помилки для `id = 2` і кількість викликів `save`.

**50.** Опишіть, як ви організуєте шар доступу до даних у середньому Nest-проєкті: де живуть сутності, хто викликає репозиторії, як модулі отримують чужі дані.

### Відповіді

1. Результат:

   ```text
   ▶ blog_category id:id
   ▶ articles id:id title:headline category:categoryId
   ```

2. `▶ EntityMetadataNotFoundError No metadata for "Invoice" was found.`. Репозиторій створюється, але сутність не зареєстрована в `DataSource`, тож перший же запит падає. `autoLoadEntities: true` автоматично додає все, що передано у `forFeature`, і прибирає цю розсинхронізацію.

3. Результат:

   ```text
   ▶ id=varchar count=integer enabled=boolean seenAt=datetime meta=text
   ▶ string 36 {"tags":["a"]}
   ```

4. `💥 DataTypeNotSupportedError: Data type "Array" in "Profile.skills" is not supported by "better-sqlite3" database.`

5. Результат:

   ```text
   ▶ true true
   ▶ 2020 true
   ```

6. Результат:

   ```text
   ▶ {"subject":"login fails"}
   ▶ {"id":1,"subject":"login fails","status":"open","priority":3} true
   ```
   Значення за замовчуванням задає база під час `INSERT`, а не конструктор сутності: до `save` їх немає, а після — TypeORM дочитує їх і записує в той самий об'єкт.

7. `▶ :memory: false true`

8. `synchronize` при кожному запуску приводить схему до сутностей автоматично, без перегляду людиною. Будь-яка зміна моделі — перейменування властивості, зміна типу, видалення колонки, рефакторинг назви сутності (а з нею таблиці), навіть зміна `length` — виконується найпростішим шляхом, часто як `DROP` + `CREATE` з втратою даних. Окрім того, кілька екземплярів, що стартують одночасно, можуть синхронізувати схему паралельно; стара версія під час rolling-деплою працює зі схемою, яку вже змінила нова; немає історії змін і способу відкату. Міграції роблять кожну зміну явним, переглянутим, версійованим кроком з `down`, який виконується один раз, а відтворення схеми на новому середовищі стає детермінованим.

9. Результат:

   ```text
   ▶ 3 1
   ▶ true false
   ▶ 14 10
   ▶ {"name":"ink"}
   ```

10. Результат:

   ```text
   ▶ [ 1, 4 ]
   ▶ [ 1, 2, 3 ]
   ▶ [ 1, 2, 4 ]
   ▶ [ 2 ]
   ▶ [ 4 ]
   ▶ [ 2, 4 ]
   ▶ [ 3, 4 ]
   ```
   `Not("Acme")` не повернув рядок з `brand = NULL`: у SQL `NULL <> 'Acme'` — це не `true`, а `NULL`. Масив об'єктів у `where` — це `OR` між умовами, а поля в одному об'єкті — `AND`.

11. Результат:

   ```text
   ▶ {"id":1,"name":"Ann","city":"Lviv"}
   ▶ undefined
   ▶ {"id":1,"name":"Ann","city":"Odesa"}
   ```
   `preload` завантажує сутність і накладає на неї передані поля, але **не зберігає**; для неіснуючого `id` повертає `undefined`. Зручно для PATCH: `preload` → 404, якщо немає → `save`.

12. `▶ [{"id":1,"key":"theme","value":"dark"},{"id":2,"key":"lang","value":"uk"}]`

13. `▶ [{"id":1,"views":1},{"id":2,"views":10}]`. «Прочитати → змінити в коді → записати» втрачає оновлення: усі десять запитів прочитали `0` і записали `1`. `increment` виконує `views = views + 1` в одному SQL-запиті, і база сама впорядковує зміни. Для складнішої логіки — транзакції з блокуванням (`lock: { mode: "pessimistic_write" }`) або оптимістична версія (`@VersionColumn`).

14. Результат:

   ```text
   ▶ true Could not find any entity of type "Order" matching: {
   ▶     "id": 7
   ▶ }
   ```
   Без обробки ця помилка стане 500 — для клієнта це не «не знайдено», а «сервер зламався». Або перевіряйте `findOneBy` на `null` і кидайте `NotFoundException`, або перетворюйте `EntityNotFoundError` на 404 глобальним фільтром.

15. Результат:

   ```text
   GET /books/1
   → 200 {"id":1,"title":"Dune"}
   GET /books/2
   → 404 {"message":"Book 2 not found","error":"Not Found","statusCode":404}
   GET /books/abc
   → 400 {"message":"Validation failed (numeric string is expected)","error":"Bad Request","statusCode":400}
   ```

16. Результат:

   ```text
   ▶ before remove /a
   ▶ removed id: undefined
   ▶ DeleteResult { raw: [], affected: 1 }
   ▶ 0
   ```
   `remove` працює із завантаженою сутністю: викликає хуки й каскади, але після видалення її `id` стає `undefined`. `delete` — один SQL-запит за умовою, без хуків. Для простого видалення за `id` `delete` дешевший; `remove` — коли потрібні хуки чи каскади.

17. Результат:

   ```text
   ▶ {"ids":[1,2,3,4,5,6,7,8,9,10],"total":23,"pages":3}
   ▶ {"ids":[21,22,23],"total":23,"pages":3}
   ▶ {"ids":[],"total":23,"pages":3}
   ```

18. Результат:

   ```text
   PATCH /users/1 {"name":"Annie","role":"admin"}
   → 200 {"id":1,"name":"Annie","role":"admin"}
   ```
   `Partial<User>` — лише тип для компілятора, а `ValidationPipe` для нього нічого не перевіряє. Тіло пішло в `update` як є, і користувач сам собі видав роль `admin`. Потрібен DTO з дозволеними полями і `whitelist: true` ([pipes-and-validation.md](pipes-and-validation.md)).

19. Результат:

   ```text
   ▶ [{"id":1,"name":"Lviv","country":{"id":1,"code":"UA"}}]
   ▶ [{"id":1,"name":"Lviv"}]
   ```
   `eager` діє лише для методів `find*`; QueryBuilder сам вирішує, що приєднувати, і без `leftJoinAndSelect` зв'язку не буде.

20. `▶ 2 0`

21. Результат:

   ```text
   ▶ issues: 0
   ▶ QueryFailedError SQLITE_CONSTRAINT_FOREIGNKEY
   ```

22. Результат:

   ```text
   ▶ relations: 1
   ▶ in(): 2 10
   ```

23. Результат:

   ```text
   ▶ [{"id":1,"name":"Ann"}]
   ▶ [{"e_id":1,"e_name":"Ann"}]
   ▶ {"id":1,"name":"Ann"} 1
   ```

24. Результат:

   ```text
   ▶ [{"id":1,"name":"core","members":[{"id":1,"name":"ann"},{"id":2,"name":"bob"}]},{"id":2,"name":"empty","members":[]}]
   ▶ [{"id":1,"name":"core","members":[{"id":1,"name":"ann"},{"id":2,"name":"bob"}]}]
   ▶ [{"id":1,"name":"core","members":[{"id":2,"name":"bob"}]}]
   ```

25. `▶ [{"id":1,"title":"crash","labels":[{"id":1,"name":"bug"}]}]`. Фільтр і завантаження використовують той самий `JOIN`, тож разом з карткою повернулися лише ті мітки, що пройшли умову, — `urgent` зникла. Щоб отримати картки з міткою `bug` з **усіма** їхніми мітками, спершу знайдіть `id` карток, а потім завантажте їх з `relations` окремим запитом, або використайте в QueryBuilder два різні `JOIN`.

26. Результат:

   ```text
   ▶ {"id":1,"name":"Rex","ownerId":1}
   ▶ {"id":1,"name":"Rex","ownerId":1}
   ```

27. `eager` змушує кожен `find*` для сутності приєднувати зв'язок, навіть там, де він не потрібен: список із 1000 замовлень тягне 1000 клієнтів, а якщо в клієнта теж є `eager`-зв'язки, запит розростається ланцюжком `JOIN`. Обсяг даних і час відповіді зростають непомітно, а відключити `eager` для одного запиту незручно. До того ж поведінка неконсистентна: QueryBuilder `eager` ігнорує. Явні `relations` у кожному запиті (або окремі методи репозиторію на кшталт `findWithCustomer`) роблять вартість запиту видимою в коді, і саме той, хто пише сценарій, вирішує, що йому потрібно. `eager` прийнятний лише для маленьких, майже завжди потрібних зв'язків (наприклад, одна колонка-довідник).

28. `▶ []`. Відкотилися обидва записи, але другий — випадково: better-sqlite3 має одне з'єднання, і запит репозиторію з DI потрапив у ту саму відкриту транзакцію. У PostgreSQL чи MySQL репозиторій з DI бере з пулу **інше** з'єднання, тож `"via injected repository"` зафіксувався б окремо і залишився б у таблиці. Код, що «працює» в SQLite-тестах, ламається на справжній базі. Усередині колбека — лише `manager` (`manager.save`, `manager.getRepository(Log)`), або репозиторій через `manager.withRepository(this.logs)`.

29. Результат:

   ```text
   ▶ duplicate ignored
   ▶ [ 'A1', 'B1', 'C1' ]
   ```
   Колбек завершився без винятку, тож транзакцію зафіксовано: `B1` і `C1` збереглися, хоча один крок «невдалий». У SQLite це працює, а в PostgreSQL після помилки транзакція переходить у стан «aborted», і наступні запити падають до кінця транзакції. Помилку в транзакції або прокидають (відкат усього), або ізолюють точкою збереження (savepoint).

30. Результат:

   ```text
   GET /articles/5
   → 404 {"message":"Resource not found","error":"Not Found","statusCode":404}
   ```

31. Результат:

   ```text
   ▶ SQLITE_CONSTRAINT_NOTNULL
   ▶ SQLITE_CONSTRAINT_FOREIGNKEY
   ▶ SQLITE_CONSTRAINT_NOTNULL
   ```

32. Результат:

   ```text
   ▶ start 1 pending: false
   ▶ start 2 pending: false
   ▶ up executed: 1
   ```

33. Немає `runner.release()`. У PostgreSQL чи MySQL кожен `QueryRunner` після `connect()` тримає окреме з'єднання з пулу (типово 10). Без `release()` з'єднання не повертається ні після успіху, ні після помилки, тож через десяток викликів пул порожній, і всі нові запити застосунку чекають вічно. У SQLite з'єднання одне, і витоку не видно. Виправлення — блок `finally { await runner.release(); }` після `catch`. Якщо не потрібні рівень ізоляції чи ручне керування кроками, простіше взяти `ds.transaction(async (manager) => ...)`: він сам робить commit, rollback і release.

34. Результат:

   ```text
   POST /stock/1/reserve
   → 201 {"id":1,"quantity":1}
   POST /stock/1/reserve
   → 201 {"id":1,"quantity":0}
   POST /stock/1/reserve
   → 400 {"message":"Out of stock","error":"Bad Request","statusCode":400}
   ```
   Умова `quantity > 0` і зменшення виконуються одним атомарним `UPDATE`, тож навіть паралельні запити не опустять залишок нижче нуля: `affected === 0` означає «нічого не зарезервовано». Варіант «прочитати, перевірити в коді, записати» за паралельних запитів продає те, чого вже немає.

35. `migration:generate` порівнює сутності зі схемою і не знає **намірів**. Перейменування властивості (`name` → `fullName`) генерується як `DROP COLUMN name` + `ADD COLUMN fullName` — дані зникають; правильно — `RENAME COLUMN`. Зміна типу (`varchar` → `integer`) може видалити й перестворити колонку. Нова `NOT NULL` колонка без `DEFAULT` у таблиці з даними падає при деплої; правильно — додати з `DEFAULT` або в три кроки (nullable → заповнити → `NOT NULL`). Створення індексу на великій таблиці блокує записи (у PostgreSQL потрібен `CREATE INDEX CONCURRENTLY` поза транзакцією). Видалення колонки, яку ще читає стара версія застосунку під час rolling-деплою, ламає її — колонку прибирають наступним релізом. Також CLI може згенерувати зміни, яких ви не планували, якщо локальна база розійшлася зі схемою. Тому міграція — це код, який переглядають так само уважно, як бізнес-логіку.

36. Результат:

   ```text
   ▶ 1
   ▶ 1 2
   ▶ null
   ▶ 2
   ▶ 2
   ```

37. Результат:

   ```text
   ▶ 1
   ▶ 2
   ▶ conflict
   ▶ alice
   ```
   `@VersionColumn` лише збільшує номер при кожному `save`; сам `save` конфлікт **не** перевіряє — зміна Боба перезаписала б зміну Аліси. Перевірку робить `UPDATE ... WHERE version = :expected`: якщо `affected === 0`, хтось устиг змінити запис, і клієнт отримує 409.

38. `▶ [ 'UPDATED@X.COM', 'saved@x.com' ]`. Хуки — методи екземпляра сутності. `save` з простим об'єктом-літералом (не екземпляром) хуків не викликає, `update` і QueryBuilder працюють на рівні SQL і їх теж оминають. Тому нормалізацію, від якої залежить коректність даних, краще робити в DTO/сервісі або обмеженнями в самій базі.

39. `▶ [ 'a1', 'b1' ] []`

40. Результат:

   ```text
   ▶ {"email":"a@x.com","passwordHash":"h4sh","id":1}
   ▶ {"id":1,"email":"a@x.com"}
   ▶ {"id":1,"passwordHash":"h4sh"}
   ▶ {"id":1,"email":"a@x.com","passwordHash":"h4sh"}
   ```
   `select: false` захищає від випадкового витоку хешу в звичайних запитах, але не від `save`: повернений об'єкт — це той самий об'єкт, який ви передали. Відповідь клієнту все одно треба формувати явно (DTO або серіалізація, [serialization.md](serialization.md)).

41. Результат:

   ```text
   ▶ 0.3
   ▶ [ { amount: 30 } ]
   ▶ 1
   ```
   `transformer` застосовується і до значень у `where`, тож пошук `0.3` перетворився на `30`. Гроші зберігають цілими мінімальними одиницями або `decimal`, але не `float`.

42. `▶ [ 'b', 'c' ] 1`

43. Результат:

   ```text
   ▶ ok 1 docs
   ▶ ok 2 docs
   ▶ fail SQLITE_CONSTRAINT_UNIQUE
   ```
   Перевірка «спершу `findOne`, потім `insert`» не захищає від дублікатів за паралельних запитів; гарантію дає лише обмеження в базі, а помилку унікальності перетворює на 409 фільтр.

44. `▶ [ 'inserted 1: hi', 'inserted 2: raw insert', 'inserted 3: qb' ]`. На відміну від хуків сутності, підписник отримав подію для всіх трьох способів вставки, а ще може використовувати DI-сервіси. Реєстрація через `ds.subscribers.push(this)` у конструкторі провайдера — звичний спосіб дати підписнику доступ до DI: клас у `subscribers` опцій TypeORM створює сам, без Nest.

45. Один з розв'язків:

   ```ts
   import { Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { InjectRepository, TypeOrmModule } from "@nestjs/typeorm";
   import { Column, Entity, ILike, PrimaryGeneratedColumn, Repository } from "typeorm";
   
   @Entity()
   class Product {
     @PrimaryGeneratedColumn()
     id: number;
   
     @Column()
     title: string;
   }
   
   @Injectable()
   class ProductsService {
     constructor(@InjectRepository(Product) private readonly products: Repository<Product>) {}
   
     async list({ page = 1, limit = 10, search }: { page?: number; limit?: number; search?: string }) {
       const take = Math.min(limit, 50);
       const [items, total] = await this.products.findAndCount({
         where: search ? { title: ILike(`%${search}%`) } : {},
         order: { id: "ASC" },
         skip: (page - 1) * take,
         take,
       });
       return { items, total, page, pages: Math.ceil(total / take) };
     }
   }
   
   @Module({
     imports: [
       TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Product], synchronize: true }),
       TypeOrmModule.forFeature([Product]),
     ],
     providers: [ProductsService],
   })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
   const service = app.get(ProductsService);
   await app.get<Repository<Product>>("ProductRepository").save(Array.from({ length: 12 }, (_, i) => ({ title: `Item ${i + 1}` })));
   for (const query of [{ page: 2, limit: 5 }, { page: 1, limit: 100, search: "item 1" }]) {
     const result = await service.list(query);
     console.log(result.items.map((p) => p.id), result.total, result.pages);
   }
   ```
   `ILike` з `%...%` передає рядок параметром, тож пошук безпечний від ін'єкцій, але `%` і `_` у введенні користувача є шаблонами `LIKE`; якщо це важливо, екрануйте їх.

46. Один з розв'язків:

   ```ts
   import { BadRequestException, Injectable, Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { InjectDataSource, TypeOrmModule } from "@nestjs/typeorm";
   import { Column, DataSource, Entity, PrimaryColumn } from "typeorm";
   
   @Entity()
   class Account {
     @PrimaryColumn()
     id: number;
   
     @Column()
     balance: number;
   }
   
   @Injectable()
   class TransfersService {
     constructor(@InjectDataSource() private readonly ds: DataSource) {}
   
     transfer(from: number, to: number, amount: number) {
       return this.ds.transaction(async (manager) => {
         const debit = await manager
           .createQueryBuilder()
           .update(Account)
           .set({ balance: () => `balance - ${Number(amount)}` })
           .where("id = :from AND balance >= :amount", { from, amount })
           .execute();
         if (!debit.affected) {
           throw new BadRequestException("Insufficient funds");
         }
         await manager.increment(Account, { id: to }, "balance", amount);
       });
     }
   
     async balances() {
       return (await this.ds.getRepository(Account).find({ order: { id: "ASC" } })).map((a) => a.balance);
     }
   }
   
   @Module({
     imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Account], synchronize: true })],
     providers: [TransfersService],
   })
   class AppModule {}
   
   const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
   await app.get(DataSource).getRepository(Account).save([{ id: 1, balance: 100 }, { id: 2, balance: 0 }]);
   const service = app.get(TransfersService);
   for (let i = 0; i < 2; i++) {
     try {
       await service.transfer(1, 2, 70);
     } catch (error) {
       console.log((error as Error).message);
     }
     console.log(await service.balances());
   }
   ```

47. Один з розв'язків:

   ```ts
   import { ArgumentsHost, BadRequestException, Body, Catch, ConflictException, Controller, Module, Post } from "@nestjs/common";
   import { APP_FILTER, BaseExceptionFilter } from "@nestjs/core";
   import { InjectRepository, TypeOrmModule } from "@nestjs/typeorm";
   import { Column, Entity, ManyToOne, PrimaryGeneratedColumn, QueryFailedError, Repository } from "typeorm";
   
   @Entity()
   class Team {
     @PrimaryGeneratedColumn()
     id: number;
   }
   
   @Entity()
   class Member {
     @PrimaryGeneratedColumn()
     id: number;
   
     @Column({ unique: true })
     email: string;
   
     @ManyToOne(() => Team, { nullable: false })
     team: Team;
   }
   
   const UNIQUE = new Set(["23505", "SQLITE_CONSTRAINT_UNIQUE"]);
   const FOREIGN_KEY = new Set(["23503", "SQLITE_CONSTRAINT_FOREIGNKEY"]);
   
   @Catch(QueryFailedError)
   class DbErrorFilter extends BaseExceptionFilter {
     catch(exception: QueryFailedError & { driverError?: { code?: string } }, host: ArgumentsHost) {
       const code = exception.driverError?.code ?? "";
       if (UNIQUE.has(code)) {
         return super.catch(new ConflictException("Already exists"), host);
       }
       if (FOREIGN_KEY.has(code)) {
         return super.catch(new BadRequestException("Related resource not found"), host);
       }
       return super.catch(exception, host);
     }
   }
   
   @Controller("members")
   class MembersController {
     constructor(@InjectRepository(Member) private readonly members: Repository<Member>) {}
   
     @Post()
     async create(@Body() body: { email: string; teamId: number }) {
       const member = await this.members.save({ email: body.email, team: { id: body.teamId } });
       return { id: member.id };
     }
   }
   
   @Module({
     imports: [
       TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Team, Member], synchronize: true }),
       TypeOrmModule.forFeature([Member, Team]),
     ],
     controllers: [MembersController],
     providers: [{ provide: APP_FILTER, useClass: DbErrorFilter }],
   })
   class AppModule {
     constructor(@InjectRepository(Team) teams: Repository<Team>) {
       void teams.save({});
     }
   }
   ```

   Перевірка:

   ```text
   POST /members {"email":"a@x.com","teamId":1}
   → 201 {"id":1}
   POST /members {"email":"a@x.com","teamId":1}
   → 409 {"message":"Already exists","error":"Conflict","statusCode":409}
   POST /members {"email":"b@x.com","teamId":42}
   → 400 {"message":"Related resource not found","error":"Bad Request","statusCode":400}
   ```

48. Один з розв'язків:

   ```ts
   import { Module } from "@nestjs/common";
   import { NestFactory } from "@nestjs/core";
   import { TypeOrmModule } from "@nestjs/typeorm";
   import { Column, DataSource, Entity, ManyToOne, OneToMany, PrimaryGeneratedColumn } from "typeorm";
   
   @Entity()
   class Author {
     @PrimaryGeneratedColumn()
     id: number;
   
     @Column()
     name: string;
   
     @OneToMany(() => Post, (post) => post.author, { cascade: true })
     posts: Post[];
   }
   
   @Entity()
   class Post {
     @PrimaryGeneratedColumn()
     id: number;
   
     @Column()
     likes: number;
   
     @ManyToOne(() => Author, (author) => author.posts)
     author: Author;
   }
   
   @Module({ imports: [TypeOrmModule.forRoot({ type: "better-sqlite3", database: ":memory:", entities: [Author, Post], synchronize: true })] })
   class AppModule {}
   
   const ds = (await NestFactory.createApplicationContext(AppModule, { logger: false })).get(DataSource);
   await ds.getRepository(Author).save([
     { name: "Ann", posts: [{ likes: 5 }, { likes: 7 }] },
     { name: "Bob", posts: [{ likes: 10 }] },
     { name: "Eve", posts: [] },
     { name: "Joe", posts: [{ likes: 1 }, { likes: 1 }] },
   ]);
   
   const rows = await ds
     .getRepository(Author)
     .createQueryBuilder("a")
     .innerJoin("a.posts", "p")
     .select("a.name", "name")
     .addSelect("COUNT(p.id)", "posts")
     .addSelect("SUM(p.likes)", "likes")
     .groupBy("a.id")
     .orderBy("likes", "DESC")
     .limit(2)
     .getRawMany<{ name: string; posts: string | number; likes: string | number }>();
   
   console.log(rows.map((r) => ({ name: r.name, posts: Number(r.posts), likes: Number(r.likes) })));
   ```
   `getRawMany` повертає те, що віддав драйвер: SQLite — числа, PostgreSQL — `COUNT`/`SUM` як рядки (`bigint`/`numeric`), тож `Number()` робить код переносним.

49. Один з розв'язків:

   ```ts
   import { Injectable, NotFoundException } from "@nestjs/common";
   import { Test } from "@nestjs/testing";
   import { getRepositoryToken, InjectRepository } from "@nestjs/typeorm";
   import { Column, Entity, PrimaryGeneratedColumn, Repository } from "typeorm";
   
   @Entity()
   class User {
     @PrimaryGeneratedColumn()
     id: number;
   
     @Column()
     name: string;
   }
   
   @Injectable()
   class UsersService {
     constructor(@InjectRepository(User) private readonly users: Repository<User>) {}
   
     async rename(id: number, name: string) {
       const user = await this.users.findOneBy({ id });
       if (!user) {
         throw new NotFoundException(`User ${id} not found`);
       }
       user.name = name;
       return this.users.save(user);
     }
   }
   
   const saved: unknown[] = [];
   const repository = {
     findOneBy: async ({ id }: { id: number }) => (id === 1 ? { id: 1, name: "Ann" } : null),
     save: async (user: unknown) => {
       saved.push(user);
       return user;
     },
   };
   
   const moduleRef = await Test.createTestingModule({
     providers: [UsersService, { provide: getRepositoryToken(User), useValue: repository }],
   }).compile();
   const service = moduleRef.get(UsersService);
   
   console.log(await service.rename(1, "Annie"));
   try {
     await service.rename(2, "Ghost");
   } catch (error) {
     console.log((error as Error).message);
   }
   console.log("save calls:", saved.length);
   ```

50. Кожен модуль-функціональність (`users`, `orders`) володіє своїми сутностями: вони лежать у його папці й реєструються в ньому ж через `TypeOrmModule.forFeature`, а `forRoot` використовує `autoLoadEntities`. Репозиторії викликає лише сервіс (або окремий клас-репозиторій з доменними методами на кшталт `findActiveByEmail`) свого модуля; контролери працюють із сервісами і DTO, ніколи з репозиторіями. Інші модулі отримують дані через експортований сервіс (`UsersService.findById`), а не через чужий репозиторій — так правила (м'яке видалення, права доступу, кеш) застосовуються однаково. Зв'язки між сутностями різних модулів тримають мінімальними; часто достатньо зберігати `userId`. Транзакції, що охоплюють кілька модулів, оркеструє сервіс сценарію, передаючи `EntityManager` у методи, що його приймають. Схема змінюється міграціями з окремої папки, `synchronize` вимкнено, для інтеграційних тестів — справжня БД у контейнері. Помилки БД перетворює на HTTP один глобальний фільтр.
