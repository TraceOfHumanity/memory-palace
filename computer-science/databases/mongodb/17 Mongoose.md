# Mongoose

Mongoose додає до драйвера те, чого в ньому навмисно немає: схеми, перевірку перед записом, моделі з методами, хуки та зручне підвантаження пов'язаних документів. Ціна — додатковий шар, який треба розуміти. Нотатка розбирає схеми й моделі, перевірку, документи й `lean`, запити, `populate`, хуки, віртуальні поля, індекси, транзакції, типізацію, дискримінатори, плагіни та межі зручності.

Пов'язані нотатки: [[16 Драйвер Node.js|Драйвер Node.js]], [[11 Валідація і спеціальні колекції|Валідація і спеціальні колекції]], [[10 Моделювання даних|Моделювання даних]], [[MongoDB — зміст]].

---

## 1. Кілька способів зрозуміти Mongoose

### Схема — «бланк анкети»

Бланк каже, які поля є, які обов'язкові й що писати за замовчуванням. База прийме будь-який папірець, а Mongoose стоїть на прийомі й перевіряє заповнення.

### Документ — «живий об'єкт, а не запис»

Результат запиту — не простий об'єкт, а екземпляр моделі: пам'ятає, що змінилося, вміє зберігатися, перевіряти себе й рахувати віртуальні поля.

### Mongoose — перекладач між двома звичками

Знайомий з ORM розробник мислить моделями та зв'язками. Mongoose дає цю звичку поверх документної бази, але з'єднання (`populate`) — це окремі запити, а не `JOIN`.

### Схема діє лише в застосунку

Скрипт на драйвері або `mongosh` запише що завгодно. Захист самої бази — `$jsonSchema`.

### Ключовий приклад чотирма способами

Додати користувача й змінити ім'я.

```js
import mongoose from 'mongoose';

await mongoose.connect('mongodb://localhost:27017/shop?replicaSet=rs0');
const User = mongoose.model('User', new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  role: { type: String, enum: ['admin', 'user'], default: 'user' }
}, { timestamps: true }));

const user = await User.create({ name: '  Anna ' });
user.name = 'Anna K.';
await user.save();

await User.updateOne({ _id: user._id }, { name: 'Anna B.' });

const plain = await User.findById(user._id).lean();

await User.collection.updateOne({ _id: user._id }, { $set: { role: 'king' } });

console.log(user.name, plain.name, (await User.findById(user._id)).role);
console.log(await User.create({ name: 'Bob', role: 'king' }).catch(e => e.errors.role.message));
await mongoose.disconnect();
```

```text
Anna K. Anna B. king
`king` is not a valid enum value for path `role`.
```

1. **Документ і `save()`**: перевірка, хуки, надсилаються лише змінені поля.
2. **`updateOne`**: одна команда, але перевірки за замовчуванням немає.
3. **`lean()`**: простий об'єкт без додаткових можливостей, швидко.
4. **`Model.collection`** — чистий драйвер, схему обійдено: у базі опинилося `king`.

## 2. Підключення

```js
import mongoose from 'mongoose';

mongoose.set('strictQuery', true);
mongoose.connection.on('disconnected', () => console.log('disconnected'));
await mongoose.connect('mongodb://localhost:27017/shop?replicaSet=rs0', { maxPoolSize: 20, serverSelectionTimeoutMS: 5000, autoIndex: false });
console.log(mongoose.connection.readyState, mongoose.connection.name);
await mongoose.disconnect();
```

```text
1 shop
disconnected
```

- Одне підключення на процес; `mongoose.createConnection()` — для кількох баз.
- **Буферизація**: запити, викликані до підключення, чекають його до 10 секунд. Якщо забули `connect`, помилка звучить як `Operation users.find() buffering timed out`.
- Назва колекції утворюється з назви моделі: `User` → `users`, `Person` → `people`. Точну задають третім аргументом або `{ collection: "staff" }`.

## 3. Схема

```js
import mongoose, { Schema } from 'mongoose';

const address = new Schema({ city: { type: String, required: true }, zip: { type: String, match: /^\d{5}$/ } }, { _id: false });
const schema = new Schema({
  email: { type: String, required: [true, 'email is required'], lowercase: true, trim: true, unique: true },
  age: { type: Number, min: 0, max: 150, validate: { validator: Number.isInteger, message: 'age must be an integer' } },
  tags: { type: [String], validate: v => v.length <= 3 },
  address,
  price: Schema.Types.Decimal128,
  settings: { type: Map, of: Boolean },
  meta: Schema.Types.Mixed,
  friend: { type: Schema.Types.ObjectId, ref: 'User' },
  token: { type: String, default: () => 'generated' }
});
const User = mongoose.model('User', schema);

const user = new User({ email: ' ANNA@Example.com ', age: '30', tags: 'js', settings: { dark: true }, unknown: 1 });
console.log(user.email, user.age, [...user.tags], user.settings.get('dark'), user.unknown, user.token);

const bad = new User({ age: 1.5, tags: ['a', 'b', 'c', 'd'], address: { zip: 'x' }, friend: 'nope' });
const error = bad.validateSync();
for (const [path, e] of Object.entries(error.errors)) console.log(path, '|', e.name, '|', e.kind);
```

```text
anna@example.com 30 [ 'js' ] true undefined generated
friend | CastError | ObjectId
email | ValidatorError | required
age | ValidatorError | user defined
tags | ValidatorError | user defined
address.city | ValidatorError | required
address.zip | ValidatorError | regexp
```

- **Приведення типів**: рядок `'30'` став числом, `'js'` — масивом. Якщо привести не можна — `CastError`.
- **Невідомі поля** мовчки відкидаються (`strict: true`); `strict: 'throw'` кидає помилку.
- `unique: true` — **не перевірка**, а прохання створити унікальний індекс. Порушення дасть помилку 11000 від бази.
- `default: Date.now` — функція без дужок. `default: Date.now()` зафіксує час запуску процесу.
- `Mixed` Mongoose не відстежує: після зміни всередині потрібен `doc.markModified('meta')`.

## 4. Перевірка

| Операція | Перевірка | Хуки `save` | `timestamps` |
|---|---|---|---|
| `create`, `save` | так | так | так |
| `insertMany` | так | ні | так |
| `updateOne`, `findOneAndUpdate` | лише з `runValidators: true` | ні | так |
| `bulkWrite` | приведення типів | ні | так |
| `Model.collection.*` | ні | ні | ні |

```js
import mongoose, { Schema } from 'mongoose';

await mongoose.connect('mongodb://localhost:27017/shop?replicaSet=rs0');
const Item = mongoose.model('Item', new Schema({ qty: { type: Number, min: 0 }, status: { type: String, enum: ['new', 'done'] } }));
const { _id } = await Item.create({ qty: 1, status: 'new' });

await Item.updateOne({ _id }, { qty: -5 });
console.log((await Item.findById(_id)).qty);
console.log(await Item.updateOne({ _id }, { status: 'x' }, { runValidators: true }).catch(e => e.errors.status.message));
console.log(await Item.updateOne({ _id }, { $inc: { qty: -100 } }, { runValidators: true }).then(r => r.modifiedCount));
console.log(await Item.updateOne({ _id }, { qty: 'many' }).catch(e => e.name));
await mongoose.disconnect();
```

```text
-5
`x` is not a valid enum value for path `status`.
1
CastError
```

`$inc` не перевіряється навіть із `runValidators`: Mongoose не знає підсумкового значення. Межу забезпечує фільтр (`{ qty: { $gte: 100 } }`) або валідатор у базі.

`mongoose.set('runValidators', true)` вмикає перевірку оновлень для всіх моделей.

## 5. Запити

```js
import mongoose, { Schema } from 'mongoose';

await mongoose.connect('mongodb://localhost:27017/shop?replicaSet=rs0');
const User = mongoose.model('User', new Schema({ name: String, age: Number, password: { type: String, select: false } }));
await User.create([{ name: 'Anna', age: 30, password: 'x' }, { name: 'Bob', age: 20 }, { name: 'Carl', age: 40 }]);

console.log((await User.find({ age: { $gte: 25 } }).sort('-age').select('name').limit(5).lean()).map(u => u.name));
console.log((await User.findOne({ name: 'Anna' })).password, (await User.findOne({ name: 'Anna' }).select('+password')).password);
console.log(await User.findOneAndUpdate({ name: 'Bob' }, { $inc: { age: 1 } }, { returnDocument: 'after' }).then(u => u.age));
console.log(await User.exists({ name: 'Zoe' }), await User.countDocuments({ age: { $gt: 25 } }));
console.log(await User.findById('123').catch(e => e.name));
console.log(await User.find({ age: 'abc' }).catch(e => e.message));
for await (const u of User.find().sort('name').cursor()) process.stdout.write(u.name + ' ');
console.log();
await mongoose.disconnect();
```

```text
[ 'Carl', 'Anna' ]
undefined x
21
null 2
CastError
Cast to Number failed for value "abc" (type string) at path "age" for model "User"
Anna Bob Carl
```

- Запит виконується на `await`, `.then` або `.exec()`. Двічі виконати той самий об'єкт запиту не можна: `Query was already executed`.
- `select: false` приховує поле за замовчуванням.
- `findById` з неправильним рядком дає `CastError` — у API це 400 чи 404, а не 500.
- `sanitizeFilter: true` або явні перевірки типів захищають від об'єктів-операторів у тілі запиту.

### `lean`

```js
import mongoose, { Schema } from 'mongoose';

await mongoose.connect('mongodb://localhost:27017/shop?replicaSet=rs0');
const Row = mongoose.model('Row', new Schema({ a: Number, b: { type: String, default: 'none' }, list: [{ x: Number }] }));
await Row.insertMany(Array.from({ length: 3000 }, (_, a) => ({ a, list: [{ x: 1 }, { x: 2 }] })));
await Row.collection.insertOne({ a: -1 });

const time = async fn => { const t = performance.now(); await fn(); return performance.now() - t; };
await Row.find().lean();
const docs = await time(() => Row.find());
const lean = await time(() => Row.find().lean());
console.log('lean at least 3x faster:', docs / lean > 3);

const [doc, plain] = [await Row.findOne({ a: -1 }), await Row.findOne({ a: -1 }).lean()];
console.log(doc.b, plain.b, typeof doc.save, typeof plain.save);
await mongoose.disconnect();
```

```text
lean at least 3x faster: true
none undefined function undefined
```

`lean()` повертає те, що справді лежить у базі: без методів, віртуальних полів і **без значень за замовчуванням**. Для читання й відповіді API — основний вибір; документи потрібні, коли їх будуть змінювати.

## 6. `populate`

```js
import mongoose, { Schema } from 'mongoose';

await mongoose.connect('mongodb://localhost:27017/shop?replicaSet=rs0');
const User = mongoose.model('User', new Schema({ name: String, email: String }));
const postSchema = new Schema({ title: String, author: { type: Schema.Types.ObjectId, ref: 'User' } });
const Post = mongoose.model('Post', postSchema);
const userSchema = User.schema;
userSchema.virtual('posts', { ref: 'Post', localField: '_id', foreignField: 'author' });

const [anna, bob] = await User.create([{ name: 'Anna', email: 'a@example.com' }, { name: 'Bob', email: 'b@example.com' }]);
await Post.create([{ title: 'P1', author: anna }, { title: 'P2', author: anna }, { title: 'P3', author: bob }, { title: 'P4', author: new mongoose.Types.ObjectId() }]);

const queries = [];
mongoose.set('debug', (collection, method) => queries.push(collection + '.' + method));
const posts = await Post.find().sort('title').populate('author', 'name').lean();
console.log(posts.map(p => [p.title, p.author?.name ?? null]), queries);

const user = await User.findOne({ name: 'Anna' }).populate({ path: 'posts', select: 'title', options: { sort: { title: -1 } } });
console.log(user.posts.map(p => p.title));
await mongoose.disconnect();
```

```text
[ [ 'P1', 'Anna' ], [ 'P2', 'Anna' ], [ 'P3', 'Bob' ], [ 'P4', null ] ] [ 'posts.find', 'users.find' ]
[ 'P2', 'P1' ]
```

- Два запити замість N+1: ідентифікатори збираються в один `$in`.
- Посилання на неіснуючий документ стає `null`.
- **Віртуальний `populate`** дістає «зворотний бік» без масиву ідентифікаторів у користувача.
- Сортувати чи фільтрувати дописи за полем автора через `populate` не можна: спершу виконується запит дописів. Для цього — `$lookup` в агрегації.
- Кожен рівень вкладеного `populate` — ще один запит. Якщо він потрібен на кожному екрані, розгляньте розширене посилання: [[10 Моделювання даних|Моделювання даних]].

## 7. Хуки, методи, віртуальні поля

```js
import { scryptSync } from 'node:crypto';
import mongoose, { Schema } from 'mongoose';

await mongoose.connect('mongodb://localhost:27017/shop?replicaSet=rs0');
const schema = new Schema({ first: String, last: String, password: { type: String, select: false } }, {
  virtuals: { fullName: { get() { return `${this.first} ${this.last}`; } } },
  methods: { check(password) { return this.password === hash(password); } },
  statics: { byLast(last) { return this.find({ last }); } },
  query: { short() { return this.select('first').lean(); } },
  toJSON: { virtuals: true, transform: (doc, ret) => { ret.id = String(ret._id); delete ret._id; delete ret.__v; delete ret.password; } }
});
const hash = p => scryptSync(p, 'demo-salt', 16).toString('hex');
schema.pre('save', async function () {
  if (this.isModified('password')) this.password = hash(this.password);
});
schema.post('save', doc => console.log('saved', doc.first));
const User = mongoose.model('User', schema);

const user = await User.create({ first: 'Anna', last: 'Koval', password: 'secret' });
user.first = 'Hanna';
await user.save();
console.log(user.check('secret'), user.fullName);
console.log(Object.keys(JSON.parse(JSON.stringify(user))));
console.log((await User.byLast('Koval').short()).map(u => u.first));
await mongoose.disconnect();
```

```text
saved Anna
saved Hanna
true Hanna Koval
[ 'first', 'last', 'fullName', 'id' ]
[ 'Hanna' ]
```

- Без `isModified` пароль хешувався б повторно при кожному збереженні.
- У Mongoose 9 хуки `pre` не отримують `next`: повертають проміс або кидають помилку.
- `this` у хуку `save` — документ, у хуку `updateOne` — запит. Стрілкові функції тут не годяться.
- `updateOne` **не викликає** хук `save`: пароль, змінений через `updateOne`, збережеться відкритим. Зміну пароля проводять лише через документ.
- Сіль у справжньому коді випадкова для кожного користувача.
- Надмір хуків ховає логіку: відправлення листа в `post('save')` спрацює й у скрипті перенесення даних.

## 8. Паралельні зміни

Кожен документ має `__v`. Mongoose порівнює його лише при зміні масивів за позицією. Повне оптимістичне блокування вмикають явно:

```js
import mongoose, { Schema } from 'mongoose';

await mongoose.connect('mongodb://localhost:27017/shop?replicaSet=rs0');
const schema = fields => new Schema({ text: String, note: String }, fields);
const Loose = mongoose.model('Loose', schema({}));
const Strict = mongoose.model('Strict', schema({ optimisticConcurrency: true }));

for (const Model of [Loose, Strict]) {
  const { _id } = await Model.create({ text: 'v1' });
  const [a, b] = [await Model.findById(_id), await Model.findById(_id)];
  a.text = 'from a';
  await a.save();
  b.text = 'from b';
  console.log(await b.save().then(() => 'overwritten', e => e.name), (await Model.findById(_id)).text);
}
await mongoose.disconnect();
```

```text
overwritten from b
VersionError from a
```

Для лічильників — `updateOne` з `$inc`, а не «прочитати, додати, зберегти».

## 9. Індекси й транзакції

```js
import mongoose, { Schema } from 'mongoose';

await mongoose.connect('mongodb://localhost:27017/shop?replicaSet=rs0', { autoIndex: false });
const schema = new Schema({ email: { type: String, unique: true }, status: String, at: Date, balance: Number });
schema.index({ status: 1, at: -1 });
const Account = mongoose.model('Account', schema);
await Account.createCollection();
await Account.collection.createIndex({ old: 1 });
console.log(await Account.syncIndexes(), (await Account.listIndexes()).map(i => i.name));

const [a, b] = await Account.create([{ email: 'a', balance: 100 }, { email: 'b', balance: 0 }], { ordered: true });
const transfer = amount => mongoose.connection.transaction(async session => {
  const from = await Account.findById(a._id).session(session);
  if (from.balance < amount) throw new Error('not enough money');
  from.balance -= amount;
  await from.save();
  await Account.updateOne({ _id: b._id }, { $inc: { balance: amount } }, { session });
});
await transfer(30);
console.log(await transfer(500).catch(e => e.message));
console.log((await Account.find().sort('email')).map(x => x.balance));
await mongoose.disconnect();
```

```text
[ 'old_1' ] [ '_id_', 'email_1', 'status_1_at_-1' ]
not enough money
[ 70, 30 ]
```

- `autoIndex` зручний у розробці; на робочій базі індекси створюють окремим кроком. `syncIndexes()` **видаляє** зайві — `old_1` зник.
- Документ, прочитаний із `.session(session)`, пам'ятає сесію: `save()` її використає.
- `transactionAsyncLocalStorage: true` передає сесію автоматично в усі запити всередині `connection.transaction`.

## 10. TypeScript

```ts
import mongoose, { Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';

const schema = new Schema({
  email: { type: String, required: true },
  age: Number,
  tags: [String]
}, { timestamps: true, methods: { isAdult() { return (this.age ?? 0) >= 18; } } });

type User = InferSchemaType<typeof schema>;
const UserModel = mongoose.model('User', schema);
type UserDoc = HydratedDocument<User>;

const user = new UserModel({ email: 'a@example.com', age: 20 });
const email: string = user.email;
const age: number | null | undefined = user.age;
console.log(email, age, user.isAdult());

export type { UserDoc };
```

```text
a@example.com 20 true
```

- `InferSchemaType` виводить тип зі схеми: одне джерело правди.
- Поле без `required` має тип `T | null | undefined`.
- Якщо інтерфейс пишуть руками, не успадковують його від `Document`.

## 11. Дискримінатори

Різні види в одній колекції:

```js
import mongoose, { Schema } from 'mongoose';

await mongoose.connect('mongodb://localhost:27017/shop?replicaSet=rs0');
const Payment = mongoose.model('Payment', new Schema({ amount: { type: Number, required: true } }, { discriminatorKey: 'type' }));
const Card = Payment.discriminator('card', new Schema({ last4: { type: String, required: true } }));
const Cash = Payment.discriminator('cash', new Schema({ change: Number }));

await Card.create({ amount: 10, last4: '1234' });
await Cash.create({ amount: 5, change: 1 });
console.log(await Card.create({ amount: 1 }).catch(e => Object.keys(e.errors)));
console.log((await Payment.find().sort('amount')).map(p => [p.type, p.amount]), await Card.countDocuments());
await mongoose.disconnect();
```

```text
[ 'last4' ]
[ [ 'cash', 5 ], [ 'card', 10 ] ] 1
```

## 12. Mongoose чи драйвер

| | Mongoose | Драйвер |
|---|---|---|
| Перевірка й значення за замовчуванням | вбудовані | Zod чи власні |
| Хуки, віртуальні поля | є | ні |
| Швидкість читання | `lean` — майже як драйвер; документи в рази повільніші | найвища |
| Агрегації | повертає прості об'єкти, типи не приводить | те саме |
| Нові можливості сервера | із затримкою | одразу |
| Приховані дії | є | немає |

```js
import mongoose, { Schema } from 'mongoose';

await mongoose.connect('mongodb://localhost:27017/shop?replicaSet=rs0');
const Order = mongoose.model('Order', new Schema({ userId: Schema.Types.ObjectId, total: Number }));
const userId = new mongoose.Types.ObjectId();
await Order.create({ userId, total: 10 });
const id = String(userId);
console.log(await Order.countDocuments({ userId: id }));
console.log((await Order.aggregate([{ $match: { userId: id } }])).length);
console.log((await Order.aggregate([{ $match: { userId: new mongoose.Types.ObjectId(id) } }])).length);
await mongoose.disconnect();
```

```text
1
0
1
```

`find` приводить рядок до `ObjectId` за схемою, а `aggregate` — **ні**: найчастіша причина порожнього звіту.

## 13. Типові помилки в розумінні

| Помилка | Як насправді |
|---|---|
| «`unique: true` перевіряє унікальність» | Лише створює індекс; помилка приходить з бази |
| «`updateOne` перевіряє схему» | Тільки з `runValidators` і не для `$inc` |
| «Хук `save` спрацює завжди» | Не для `updateOne`, `insertMany`, `bulkWrite` |
| «`populate` — це JOIN» | Окремий запит; за полями зв'язку не відфільтрувати |
| «`lean` — те саме, лише швидше» | Немає методів, віртуальних полів, значень за замовчуванням |
| «`aggregate` приведе рядок до `ObjectId`» | Ні |
| «`default: Date.now()`» | Час запуску процесу; треба функцію |
| «Схема захищає базу» | Лише записи через цю модель |
| «Невідоме поле дасть помилку» | Мовчки відкинеться, якщо не `strict: 'throw'` |

## 14. Шпаргалка

| Завдання | Код |
|---|---|
| Модель | `mongoose.model("User", schema)` |
| Створити | `await User.create({...})` |
| Читати швидко | `User.find().select("name").lean()` |
| Змінити з перевіркою | `doc.set({...}); await doc.save()` |
| Атомарно змінити | `User.updateOne(f, u, { runValidators: true })` |
| Повернути нову версію | `findOneAndUpdate(f, u, { returnDocument: "after" })` |
| Пов'язане | `.populate("author", "name")` |
| Приховане поле | `select: false`, `.select("+password")` |
| Транзакція | `mongoose.connection.transaction(async session => {...})` |
| Блокування | `{ optimisticConcurrency: true }` |
| Помилки перевірки | `e.name === "ValidationError"`, `e.errors` |

---

## Задачі для закріплення

### Рівень 1. Основи

**1.** Опишіть модель `Product`: обов'язкова назва, ціна не менша за нуль, дата створення.

**2.** Яку назву матиме колекція моделі `Category`?

**3.** Що виведе код?

```js
import mongoose, { Schema } from 'mongoose';

const T = mongoose.model('T', new Schema({ n: { type: Number, default: 1 }, ok: Boolean }));
const t = new T({ ok: 'true', extra: 5 });
console.log(t.n, t.ok, t.extra);
console.log(new T({ n: 'x' }).validateSync().errors.n.name);
```

**4.** Чим `save()` відрізняється від `updateOne()`?

**5.** Що робить `lean()`?

**6.** Що таке віртуальне поле?

**7.** Чому `default: Date.now()` помилка?

**8.** Як приховати пароль у результатах запитів?

**9.** Що станеться з полем, якого немає в схемі?

**10.** Як увімкнути `createdAt` і `updatedAt`?

### Рівень 2. Схеми й перевірка

**11.** Перевірте, що дата завершення пізніша за дату початку.

**12.** Зробіть поле обов'язковим лише для статусу `paid`.

**13.** Напишіть асинхронну перевірку, що категорія існує.

**14.** Що виведе код?

```js
import mongoose, { Schema } from 'mongoose';

await mongoose.connect('mongodb://localhost:27017/shop?replicaSet=rs0');
const T = mongoose.model('T', new Schema({ n: { type: Number, max: 10 } }));
await T.create({ n: 5 });
await T.updateOne({}, { n: 50 });
const doc = await T.findOne();
console.log(doc.n);
console.log(await doc.save().then(() => 'saved', e => e.name));
doc.n = 60;
console.log(await doc.save().then(() => 'saved', e => e.name));
await mongoose.disconnect();
```

**15.** Поверніть з API список помилок полів `{ field: message }`.

**16.** Збережіть довільні налаштування з ключами-рядками й булевими значеннями.

**17.** Чому зміна `doc.meta.color` типу `Mixed` не зберігається?

**18.** Опишіть масив вкладених позицій замовлення з власною перевіркою.

**19.** Як зробити невідомі поля помилкою?

**20.** Чому `unique` не дав помилки при `validateSync()`?

### Рівень 3. Запити й зв'язки

**21.** Дописи з ім'ям автора, останні 10, прості об'єкти.

**22.** Користувач із його дописами без масиву в документі.

**23.** Дописи авторів із міста Lviv.

**24.** Порахуйте, скільки запитів робить `populate` двох різних полів.

**25.** Обробіть усі документи потоком.

**26.** Чому `await query` двічі падає?

**27.** Виправте `Order.aggregate([{ $match: { userId: req.params.id } }])`.

**28.** Знайдіть документ або створіть його.

**29.** Оновіть вкладений елемент масиву за його `_id`.

**30.** Реалізуйте пагінацію з кількістю сторінок.

### Рівень 4. Хуки та структура

**31.** Захешуйте пароль перед збереженням, лише якщо він змінився.

**32.** Заборонити зміну `email` після створення.

**33.** Реалізуйте м'яке видалення плагіном: видалені не потрапляють у `find`.

**34.** Чому лист у `post('save')` — погана ідея?

**35.** Виведіть SQL-подібний журнал усіх запитів.

**36.** Перетворіть `_id` на `id` і приберіть `__v` для всіх схем.

**37.** Напишіть транзакцію: замовлення та зменшення залишку.

**38.** Увімкніть автоматичну передачу сесії.

**39.** Виведіть тип документа зі схеми.

**40.** Підключіться до двох баз одночасно.

### Рівень 5. Практика

**41.** Перенесіть перевірку схеми Mongoose у базу як `$jsonSchema`.

**42.** Доведіть кількістю команд, що `save()` без змін не звертається до бази.

**43.** Реалізуйте оптимістичне блокування з повідомленням користувачеві.

**44.** Порівняйте швидкість `create` у циклі, `insertMany` та `bulkWrite`.

**45.** Напишіть тест моделі на окремій базі.

**46.** Реалізуйте дискримінатори для сповіщень двох видів.

**47.** Переведіть повільний ендпоінт із двома `populate` на агрегацію.

**48.** Напишіть перехід із хуків на явний сервіс.

**49.** Складіть правила використання Mongoose для команди.

**50.** Оновлення з Mongoose 8 до 9: що перевірити?

### Відповіді

**1.** `new Schema({ name: { type: String, required: true }, price: { type: Number, min: 0 } }, { timestamps: { createdAt: true, updatedAt: false } })`.

**2.** `categories`.

**3.**

```text
1 true undefined
CastError
```

**4.** `save()` перевіряє, запускає хуки й надсилає зміни прочитаного документа; `updateOne()` — одна атомарна команда без читання, хуків `save` і, типово, перевірки.

**5.** Повертає прості об'єкти замість документів Mongoose.

**6.** Обчислюється з інших полів, у базі не зберігається.

**7.** Функція викликається один раз під час опису схеми; усі документи матимуть той самий час. Потрібно `default: Date.now`.

**8.** `select: false` у схемі та видалення в `toJSON`.

**9.** Відкинеться мовчки.

**10.** `{ timestamps: true }`.

**11.**

```js
import mongoose, { Schema } from 'mongoose';

const T = mongoose.model('T', new Schema({ from: Date, to: { type: Date, validate: { validator(v) { return !this.from || v > this.from; }, message: 'to must be after from' } } }));
console.log(new T({ from: '2026-02-01', to: '2026-01-01' }).validateSync().errors.to.message);
console.log(new T({ from: '2026-01-01', to: '2026-02-01' }).validateSync());
```

```text
to must be after from
undefined
```

**12.** `paidAt: { type: Date, required() { return this.status === "paid"; } }`.

**13.** `validate: { validator: async id => !!(await Category.exists({ _id: id })), message: "no such category" }`. Гарантії немає: категорію можуть видалити одразу після перевірки.

**14.**

```text
50
ValidationError
ValidationError
```

`updateOne` записав неправильне значення без перевірки, а `save()` перевіряє всі завантажені поля, тож документ тепер не зберегти, навіть не змінюючи `n`. Для старих даних є `doc.save({ validateModifiedOnly: true })`: перевіряються лише змінені поля.

**15.** `Object.fromEntries(Object.entries(e.errors).map(([k, v]) => [k, v.message]))`.

**16.** `settings: { type: Map, of: Boolean }`.

**17.** Mongoose не бачить змін усередині `Mixed`. Викликати `doc.markModified("meta")` або присвоїти новий об'єкт.

**18.** `items: { type: [new Schema({ sku: { type: String, required: true }, qty: { type: Number, min: 1 } }, { _id: false })], validate: v => v.length > 0 }`.

**19.** `new Schema({...}, { strict: "throw" })`.

**20.** Це не валідатор; унікальність перевіряє індекс у базі під час запису.

**21.** `Post.find().sort("-_id").limit(10).populate("author", "name").lean()`.

**22.** Віртуальний `populate` з `localField: "_id"`, `foreignField: "author"`.

**23.**

```js
import mongoose, { Schema } from 'mongoose';

await mongoose.connect('mongodb://localhost:27017/shop?replicaSet=rs0');
const User = mongoose.model('User', new Schema({ name: String, city: String }));
const Post = mongoose.model('Post', new Schema({ title: String, author: { type: Schema.Types.ObjectId, ref: 'User' } }));
const [a, b] = await User.create([{ name: 'Anna', city: 'Lviv' }, { name: 'Bob', city: 'Kyiv' }]);
await Post.create([{ title: 'P1', author: a }, { title: 'P2', author: b }]);
const ids = await User.distinct('_id', { city: 'Lviv' });
console.log((await Post.find({ author: { $in: ids } }).lean()).map(p => p.title));
await mongoose.disconnect();
```

```text
[ 'P1' ]
```

Коли авторів тисячі — `$lookup` в агрегації або місто, скопійоване в допис.

**24.** Три: основний і по одному на кожне поле.

**25.** `for await (const doc of Model.find().lean().cursor()) {...}`.

**26.** Об'єкт запиту виконується один раз; для повтору — `query.clone()`.

**27.** `{ $match: { userId: new mongoose.Types.ObjectId(req.params.id) } }` після перевірки `isValidObjectId`.

**28.** `findOneAndUpdate(filter, { $setOnInsert: defaults }, { upsert: true, returnDocument: "after" })` і унікальний індекс.

**29.** `updateOne({ _id, "items._id": itemId }, { $set: { "items.$.qty": 3 } })` або `doc.items.id(itemId).qty = 3; await doc.save()`.

**30.** `const [items, total] = await Promise.all([Model.find(f).sort("_id").skip((p - 1) * n).limit(n).lean(), Model.countDocuments(f)])`; сторінок `Math.ceil(total / n)`. Для великих колекцій — продовження за ключем.

**31.** Приклад у розділі 7: `if (this.isModified("password"))`.

**32.** `email: { type: String, immutable: true }`: спроби зміни мовчки ігноруються, а з `strict: "throw"` дають помилку.

**33.**

```js
import mongoose, { Schema } from 'mongoose';

await mongoose.connect('mongodb://localhost:27017/shop?replicaSet=rs0');
function softDelete(schema) {
  schema.add({ deletedAt: { type: Date, default: null } });
  schema.pre(/^(find|count)/, function () {
    if (!this.getOptions().withDeleted) this.where({ deletedAt: null });
  });
  schema.methods.remove = function () { this.deletedAt = new Date(); return this.save(); };
}
const schema = new Schema({ name: String }, { suppressReservedKeysWarning: true });
schema.plugin(softDelete);
const T = mongoose.model('T', schema);
const [a] = await T.create([{ name: 'a' }, { name: 'b' }]);
await a.remove();
console.log((await T.find()).map(t => t.name), await T.countDocuments(), (await T.find().setOptions({ withDeleted: true })).length);
await mongoose.disconnect();
```

```text
[ 'b' ] 1 2
```

Агрегації плагін не зачіпає: там умову додають самі.

**34.** Спрацює для кожного `save`, також у скриптах і тестах; помилка пошти змішається зі збереженням; у транзакції лист піде до підтвердження. Краще явний виклик у сервісі або outbox.

**35.** `mongoose.set("debug", true)` або функція `(collection, method, ...args) => logger.debug(...)`.

**36.** `mongoose.plugin(schema => schema.set("toJSON", { transform: (d, r) => { r.id = String(r._id); delete r._id; delete r.__v; } }))` до створення моделей.

**37.**

```js
import mongoose, { Schema } from 'mongoose';

await mongoose.connect('mongodb://localhost:27017/shop?replicaSet=rs0');
const Product = mongoose.model('Product', new Schema({ name: String, stock: Number }));
const Order = mongoose.model('Order', new Schema({ product: Schema.Types.ObjectId, qty: Number }));
await Order.createCollection();
const lamp = await Product.create({ name: 'Lamp', stock: 3 });

const buy = qty => mongoose.connection.transaction(async session => {
  await Order.create([{ product: lamp._id, qty }], { session });
  const r = await Product.updateOne({ _id: lamp._id, stock: { $gte: qty } }, { $inc: { stock: -qty } }, { session });
  if (!r.modifiedCount) throw new Error('out of stock');
});
await buy(2);
console.log(await buy(2).catch(e => e.message));
console.log(await Order.countDocuments(), (await Product.findById(lamp._id)).stock);
await mongoose.disconnect();
```

```text
out of stock
1 1
```

`create` із сесією вимагає масиву першим аргументом.

**38.** `mongoose.set("transactionAsyncLocalStorage", true)` до підключення; усередині `connection.transaction` сесія додається сама.

**39.** `type User = InferSchemaType<typeof schema>`.

**40.** `const a = mongoose.createConnection(urlA); const b = mongoose.createConnection(urlB); const User = a.model("User", schema)`.

**41.**

```js
import mongoose, { Schema } from 'mongoose';

await mongoose.connect('mongodb://localhost:27017/shop?replicaSet=rs0');
const schema = new Schema({ email: { type: String, required: true }, age: Number, role: { type: String, enum: ['admin', 'user'] } });
const jsonSchema = schema.toJSONSchema({ useBsonType: true });
console.log(JSON.stringify(jsonSchema));
const User = mongoose.model('User', schema);
await User.createCollection({ validator: { $jsonSchema: { ...jsonSchema, properties: { ...jsonSchema.properties, __v: {} } } } });
console.log(await User.collection.insertOne({ age: 1 }).catch(e => e.code));
await mongoose.disconnect();
```

```text
{"required":["email","_id"],"properties":{"email":{"bsonType":"string"},"age":{"bsonType":["number","null"]},"role":{"bsonType":["string","null"],"enum":["admin","user",null]},"_id":{"bsonType":"objectId"}}}
121
```

**42.**

```js
import mongoose, { Schema } from 'mongoose';

await mongoose.connect('mongodb://localhost:27017/shop?replicaSet=rs0', { monitorCommands: true });
const T = mongoose.model('T', new Schema({ a: Number, b: Number }));
const doc = await T.create({ a: 1, b: 1 });
const sent = [];
mongoose.connection.getClient().on('commandStarted', e => { if (e.commandName === 'update') sent.push(e.command.updates[0].u); });
await doc.save();
doc.b = 2;
await doc.save();
console.log(sent);
await mongoose.disconnect();
```

```text
[ { '$set': { b: 2 } } ]
```

**43.** `optimisticConcurrency: true`; `VersionError` → відповідь 409 з поточною версією документа; інтерфейс показує обидва варіанти й пропонує об'єднати. Версію `__v` передають у форму, щоб виявити зміну між відкриттям і збереженням.

**44.**

```js
import mongoose, { Schema } from 'mongoose';

await mongoose.connect('mongodb://localhost:27017/shop?replicaSet=rs0');
const T = mongoose.model('T', new Schema({ n: Number }));
await T.create({ n: 0 });
const docs = Array.from({ length: 1000 }, (_, n) => ({ n }));
const time = async fn => { const t = performance.now(); await fn(); return performance.now() - t; };
const one = await time(async () => { for (const d of docs) await T.create(d); });
const many = await time(() => T.insertMany(docs));
const bulk = await time(() => T.bulkWrite(docs.map(document => ({ insertOne: { document } }))));
console.log(one > many * 3, one > bulk * 3);
await mongoose.disconnect();
```

```text
true true
```

**45.** `mongoose.createConnection(url, { dbName: "test_" + randomUUID() })`, моделі на цьому з'єднанні, `await conn.dropDatabase()` після. Перед тестом унікальності — `await Model.init()`, щоб індекси встигли створитися.

**46.** `Notification.discriminator("comment", new Schema({ postId: ObjectId }))` і `Notification.discriminator("payment", new Schema({ amount: Number }))` з `discriminatorKey: "type"`.

**47.** Одна агрегація: `$match` → `$sort` → `$limit` → два `$lookup` з `pipeline: [{ $project: {...} }]` → `$project`. Спершу обмежити, потім з'єднувати. Три подорожі мережею стають однією; перевірити `explain`.

**48.** Функція `registerUser(input)` робить по черзі: перевірка, хешування, транзакція з користувачем і записом outbox. Модель лишається описом даних; хуки — лише для нормалізації полів самого документа.

**49.** `lean()` для читання; зміни з правилами — через документ; лічильники — `$inc`; `runValidators` увімкнено глобально; `autoIndex: false` на робочій базі; `populate` не глибше одного рівня; у `aggregate` приводити типи самостійно; без зовнішніх дій у хуках; `$jsonSchema` у базі для критичних полів.

**50.** Прибрати `next()` з хуків `pre`; замінити `FilterQuery` на `QueryFilter`; перевірити `findOne(null)`, який тепер кидає помилку; конвеєри в оновленнях потребують `updatePipeline: true`; версія Node.js і драйвера. Прогнати тести на копії даних.
