# Сервер, mongosh і підключення

Перш ніж писати запити, треба запустити сервер, під'єднатися до нього і впевнено почуватися в оболонці. Нотатка показує запуск `mongod` параметрами й файлом конфігурації, replica set з одного вузла для навчання, будову рядка підключення, роботу в `mongosh` — команди, курсори, скрипти, вивід у JSON, — адміністративні команди баз і колекцій, а також імпорт та експорт даних.

Пов'язані нотатки: [[01 MongoDB як документна база|MongoDB як документна база]], [[04 Вставка і запити|Вставка і запити]], [[14 Набір реплік і Change Streams|Набір реплік і Change Streams]], [[18 Безпека|Безпека]], [[MongoDB — зміст]].

---

## 1. Кілька способів зрозуміти підключення

### Сервер і клієнт — «кухня і вікно замовлень»

`mongod` — кухня: працює постійно, зберігає продукти, готує. `mongosh`, Compass чи драйвер — вікна, через які передають замовлення. Закрити вікно — не означає зупинити кухню.

### Рядок підключення — «поштова адреса з побажаннями»

`mongodb://localhost:27017/shop?replicaSet=rs0` — куди їхати (вузол і порт), у які двері (база) і як поводитися (параметри після `?`).

### mongosh — «JavaScript з базою всередині»

Оболонка — це Node.js, у якому вже є об'єкт `db`. Змінні, функції, цикли, `Date` працюють як у JavaScript, а методи бази сама оболонка чекає без `await`.

### База в MongoDB — «поточна тека»

`use shop` нічого не створює, а лише змінює, до чого звертатиметься `db`. Тека з'явиться, коли в неї щось покладуть.

### Ключовий приклад чотирма способами

Порахувати документи в `shop.users`.

```bash
mongosh --quiet shop --eval 'db.users.insertMany([{ n: 1 }, { n: 2 }]).acknowledged'
mongosh --quiet shop --eval 'db.users.countDocuments()'

echo 'db.users.countDocuments()' > count.js
mongosh --quiet shop --file count.js
echo 'print(db.users.countDocuments())' > count.js
mongosh --quiet "mongodb://localhost:27017/shop?replicaSet=rs0" --file count.js

mongosh --quiet shop --json=relaxed --eval 'db.users.find({}, { _id: 0 }).toArray()'
```

```text
true
2
2
[
  {
    "n": 1
  },
  {
    "n": 2
  }
]
```

```js
db.users.insertMany([{ n: 1 }, { n: 2 }]).acknowledged
db.users.countDocuments()
```

```text
true
2
```

1. **`--eval`** друкує результат останнього виразу — зручно в shell-скриптах.
2. **`--file`** виконує файл, але нічого не друкує сам: перший `count.js` мовчить, другий виводить через `print`.
3. **`--json`** віддає машинний формат для інших програм.
4. **Інтерактивно** оболонка друкує результат кожного виразу.

## 2. Запуск `mongod`

| Параметр | Значення |
|---|---|
| `--dbpath` | каталог даних, має існувати |
| `--port` | порт, типово 27017 |
| `--bind_ip` | адреси, на яких слухати; типово лише `localhost` |
| `--logpath` | файл журналу |
| `--replSet` | назва набору реплік |
| `--auth` | вимагати автентифікацію |
| `--config` / `-f` | файл конфігурації YAML |
| `--wiredTigerCacheSizeGB` | розмір кешу |

Ті самі параметри у файлі конфігурації:

```yaml
storage:
  dbPath: ./data-lab
net:
  port: 27030
  bindIp: 127.0.0.1
systemLog:
  destination: file
  path: ./mongod-lab.log
replication:
  replSetName: lab
```

```bash
rm -rf data-lab && mkdir data-lab
nohup mongod --config mongod.conf > /dev/null 2>&1 &
sleep 3
mongosh --quiet --port 27030 --eval 'db.hello().isWritablePrimary'
mongosh --quiet --port 27030 --eval 'rs.initiate().ok'
sleep 2
mongosh --quiet --port 27030 --eval 'print(db.hello().setName, db.hello().isWritablePrimary)'
mongosh --quiet --port 27030 --eval 'db.adminCommand({ getCmdLineOpts: 1 }).parsed.replication'
mongosh --quiet --port 27030 admin --eval 'try { db.shutdownServer() } catch (e) { print("stopped") }'
```

```text
false
1
lab true
{ replSetName: 'lab' }
stopped
```

- До `rs.initiate()` вузол з `--replSet` не приймає записів: він ще не знає складу набору.
- Після ініціалізації вузол обирає сам себе головним за секунду-дві.
- На macOS `--fork` не працює; сервер тримають у фоні через `brew services`, `nohup ... &` або контейнер.
- На Linux з пакета сервер керується `systemctl start mongod`, а конфігурація лежить в `/etc/mongod.conf`.

Встановлення:

```bash
brew tap mongodb/brew
brew install mongodb-community mongosh mongodb-database-tools
```

```bash
docker run -d --name mongo -p 27017:27017 mongo:8 --replSet rs0
```

```bash
docker exec mongo mongosh --quiet --eval "rs.initiate({ _id: 'rs0', members: [{ _id: 0, host: 'localhost:27017' }] })"
```

Помилки запуску, які трапляються найчастіше:

| Повідомлення в журналі | Причина |
|---|---|
| `Address already in use` | порт зайнято іншим `mongod` |
| `Data directory ... not found` | каталогу `--dbpath` не існує |
| `DBPathInUse` | інший процес працює з тим самим каталогом |
| `Wrong mongod version` / несумісний FCV | файли даних від іншої версії |

```bash
mongod --dbpath ./no-such-dir --port 27031 | grep -o 'Data directory [^"]*' | head -1
mkdir -p data-busy
mongod --dbpath ./data-busy --port 27017 | grep -o 'Address already in use' | head -1
```

```text
Data directory ./no-such-dir not found. Create the missing directory or specify another path using (1) the --dbpath command line option, or (2) by adding the 'storage.dbPath' option in the configuration file.
Address already in use
```

## 3. Рядок підключення

```text
mongodb://user:password@host1:27017,host2:27017/shop?replicaSet=rs0&authSource=admin
mongodb+srv://user:password@cluster0.example.mongodb.net/shop
```

| Частина | Зміст |
|---|---|
| `mongodb://` | явний список вузлів |
| `mongodb+srv://` | список вузлів і параметри беруться з DNS, TLS увімкнено |
| `user:password@` | облікові дані; спеціальні символи кодують `encodeURIComponent` |
| `host1,host2` | початкові вузли; решту набору клієнт знайде сам |
| `/shop` | база за замовчуванням |
| `?...` | параметри |

| Параметр | Для чого |
|---|---|
| `replicaSet=rs0` | очікувана назва набору; клієнт стежить за всіма вузлами |
| `directConnection=true` | говорити лише з цим вузлом |
| `authSource=admin` | база, де створено користувача |
| `readPreference=secondaryPreferred` | звідки читати |
| `w=majority` | рівень підтвердження записів |
| `retryWrites=true` | повтор запису після збою мережі, увімкнено типово |
| `maxPoolSize=100` | розмір пулу з'єднань |
| `serverSelectionTimeoutMS=30000` | скільки чекати на доступний вузол |
| `tls=true` | шифрування |

```bash
mongosh --quiet "mongodb://localhost:27999/?serverSelectionTimeoutMS=500" --eval 'db.version()' 2>&1 | head -1
node -p 'encodeURIComponent("p@ss/w:rd")'
mongosh --quiet "mongodb://localhost:27017/shop" --eval 'db.getMongo().getURI().split("&")[0]'
```

```text
MongoNetworkError: connect ECONNREFUSED 127.0.0.1:27999, connect ECONNREFUSED ::1:27999
p%40ss%2Fw%3Ard
mongodb://localhost:27017/shop?directConnection=true
```

Пароль у рядку підключення потрапляє в історію команд і список процесів. У застосунку рядок беруть зі змінної середовища, а `mongosh` з `--username` без пароля запитає його сам.

## 4. Робота в `mongosh`

| Команда | Дія |
|---|---|
| `show dbs` | бази з даними |
| `use shop` | змінити поточну базу |
| `show collections` | колекції поточної бази |
| `db` | назва поточної бази |
| `it` | наступна порція курсора |
| `help`, `db.help()`, `db.users.help()` | довідка |
| `cls`, `exit` | очистити екран, вийти |
| `Ctrl+C` | перервати введення або команду |
| `edit` | відкрити зовнішній редактор |

```js
db
use warehouse
db.items.insertOne({ _id: 1 })
show collections
db.getSiblingDB("shop").getName()
db.getName()
```

```text
shop
switched to db warehouse
{ acknowledged: true, insertedId: 1 }
items
shop
warehouse
```

`db.getSiblingDB("shop")` дає доступ до іншої бази без перемикання — саме так пишуть у скриптах.

### JavaScript в оболонці

```js
const names = ["Anna", "Bob", "Carl"]
db.users.insertMany(names.map((name, i) => ({ _id: i + 1, name, age: 20 + i * 5 })))
const adults = db.users.find({ age: { $gte: 25 } }).toArray()
adults.length
for (const u of adults) print(u.name.toUpperCase())
function byName(name) {
  return db.users.findOne({ name });
}
byName("Bob").age
db.users.findOne({ name: "Zed" })?.age ?? "no such user"
```

```text
{ acknowledged: true, insertedIds: { '0': 1, '1': 2, '2': 3 } }
2
BOB
CARL
25
no such user
```

### Курсор і порції

`find` повертає курсор, а оболонка друкує перші 20 документів.

```js
for (let i = 1; i <= 23; i++) db.n.insertOne({ _id: i })
db.n.find()
it
config.set("displayBatchSize", 3)
db.n.find()
config.reset("displayBatchSize")
const c = db.n.find()
c.next()
c.hasNext()
c.toArray().length
```

```text
{ acknowledged: true, insertedId: 23 }
[
  { _id: 1 },  { _id: 2 },
  { _id: 3 },  { _id: 4 },
  { _id: 5 },  { _id: 6 },
  { _id: 7 },  { _id: 8 },
  { _id: 9 },  { _id: 10 },
  { _id: 11 }, { _id: 12 },
  { _id: 13 }, { _id: 14 },
  { _id: 15 }, { _id: 16 },
  { _id: 17 }, { _id: 18 },
  { _id: 19 }, { _id: 20 }
]
Type "it" for more
[ { _id: 21 }, { _id: 22 }, { _id: 23 } ]
Setting "displayBatchSize" has been changed
[ { _id: 1 }, { _id: 2 }, { _id: 3 } ]
Type "it" for more
Setting "displayBatchSize" has been reset to its default value
{ _id: 1 }
true
22
```

`const c = db.n.find()` нічого не друкує й поки не читає: запит піде на сервер з першим `next`, `hasNext` чи `toArray`.

### Глибоко вкладені об'єкти

```js
db.d.insertOne({ _id: 1, a: { b: { c: { d: { e: { f: { g: 1 } } } } } } })
db.d.findOne()
config.set("inspectDepth", 3)
db.d.findOne()
config.reset("inspectDepth")
print(EJSON.stringify(db.d.findOne()))
```

```text
{ acknowledged: true, insertedId: 1 }
{
  _id: 1,
  a: {
    b: {
      c: {
        d: { e: { f: { g: 1 } } }
      }
    }
  }
}
Setting "inspectDepth" has been changed
{
  _id: 1,
  a: { b: { c: { d: [Object] } } }
}
Setting "inspectDepth" has been reset to its default value
{"_id":1,"a":{"b":{"c":{"d":{"e":{"f":{"g":1}}}}}}}
```

`[Object]` у виводі — лише скорочення друку, а не втрата даних. Глибину змінює `config.set("inspectDepth", ...)`.

## 5. Скрипти

```js
const shop = db.getSiblingDB('shop');
shop.products.drop();
shop.products.insertMany([
  { _id: 'lamp', price: 40 },
  { _id: 'chair', price: 90 },
]);
print(`products: ${shop.products.countDocuments()}`);
if (process.env.EXTRA) print(`extra: ${process.env.EXTRA}`);
```

```bash
mongosh --quiet --file seed.js
EXTRA=yes mongosh --quiet shop seed.js
mongosh --quiet shop --eval 'const limit = 50' --eval 'db.products.find({ price: { $lt: limit } }).toArray()'
mongosh --quiet shop --eval 'throw new Error("boom")' 2> /dev/null; echo "exit code: $?"
```

```text
products: 2
products: 2
extra: yes
[ { _id: 'lamp', price: 40 } ]
exit code: 1
```

- У файлі не працюють `use` і `show`; замість них — `db.getSiblingDB` і `db.getCollectionNames()`.
- Кілька `--eval` виконуються в одному контексті, друкується результат останнього.
- Помилка дає ненульовий код виходу, тож скрипт зупинить CI.
- `~/.mongoshrc.js` виконується при кожному запуску: туди кладуть власні функції. `--norc` його вимикає.

## 6. Бази й колекції

```js
db.createCollection("logs", { capped: true, size: 100000 })
db.users.insertOne({ _id: 1 })
db.getCollectionInfos().map(c => ({ name: c.name, type: c.type, capped: c.options.capped ?? false })).sort((a, b) => a.name < b.name ? -1 : 1)
db.users.renameCollection("people")
db.getCollectionNames().sort()
db.people.drop()
db.people.drop()
db.dropDatabase()
db.getCollectionNames()
```

```text
{ ok: 1 }
{ acknowledged: true, insertedId: 1 }
[
  { name: 'logs', type: 'collection', capped: true },
  { name: 'users', type: 'collection', capped: false }
]
{ ok: 1 }
[ 'logs', 'people' ]
true
true
{ ok: 1, dropped: 'shop' }
[]
```

`drop()` видаляє документи разом з індексами, а повторний виклик помилки не дає. `dropDatabase()` видаляє поточну базу без підтвердження — перед ним варто надрукувати `db`.

### Службові бази

| База | Що в ній |
|---|---|
| `admin` | користувачі, ролі, адміністративні команди |
| `local` | дані лише цього вузла, зокрема `oplog.rs`; не реплікується |
| `config` | сесії та метадані шардингу |

### `runCommand` — мова, якою говорять усі методи

Кожен метод оболонки перетворюється на команду сервера. Її можна надіслати напряму:

```js
db.users.insertMany([{ _id: 1, age: 30 }, { _id: 2, age: 40 }]).acknowledged
const r = db.runCommand({ find: "users", filter: { age: { $gt: 35 } } })
r.cursor.firstBatch
db.runCommand({ count: "users" }).n
db.adminCommand({ ping: 1 })
db.runCommand({ findd: "users" })
```

```text
true
[ { _id: 2, age: 40 } ]
2
{ ok: 1 }
Uncaught MongoServerError[CommandNotFound]: no such command: 'findd'
```

`db.adminCommand` виконує команду в базі `admin`, де б ви не були.

## 7. Імпорт та експорт

Database Tools — окремі програми, а не частина `mongosh`.

```text
sku,price,stock
lamp,40,5
chair,90,2
```

```bash
mongoimport --quiet --db shop --collection csv --type csv --headerline --file products.csv
mongosh --quiet shop --eval 'db.csv.find({}, { _id: 0 }).toArray()'
mongoexport --quiet --db shop --collection csv --fields sku,price --sort '{ "sku": 1 }' --jsonFormat relaxed | sed -E 's/"_id":\{[^}]*\},//'
mongoexport --quiet --db shop --collection csv --type csv --fields sku,stock
```

```text
[
  { sku: 'lamp', price: 40, stock: 5 },
  { sku: 'chair', price: 90, stock: 2 }
]
{"sku":"chair","price":90}
{"sku":"lamp","price":40}
sku,stock
lamp,5
chair,2
```

| Завдання | Інструмент |
|---|---|
| CSV, TSV, JSON у колекцію | `mongoimport` |
| Дані для іншої програми | `mongoexport` |
| Резервна копія й перенесення без втрати типів | `mongodump` і `mongorestore` |

`mongoexport` не зберігає індексів і опцій колекцій, тому для бекапів не підходить: [[19 Експлуатація — бекапи й моніторинг|Експлуатація — бекапи й моніторинг]].

`mongoimport --mode upsert --upsertFields sku` оновлює наявні документи замість дублювання.

## 8. Перша діагностика

```js
db.serverStatus().connections.current > 0
db.currentOp().ok
db.stats().db
db.hostInfo().os.type.length > 0
db.adminCommand({ getLog: "global" }).log.length > 0
```

```text
true
1
shop
true
true
```

| Симптом | Перевірка |
|---|---|
| `ECONNREFUSED` | чи запущено `mongod`, чи той порт |
| `Server selection timed out` | адреса, фаєрвол, список IP в Atlas, назва `replicaSet` |
| `Authentication failed` | користувач, пароль, `authSource` |
| `not primary` | підключення напряму до вторинного вузла або не виконано `rs.initiate()` |
| порожній результат | поточна база (`db`) і назва колекції |

## 9. Типові помилки в розумінні

| Помилка | Як насправді |
|---|---|
| «`use shop` створює базу» | Лише змінює поточну; базу створює перший запис |
| «mongosh і є сервер» | Це клієнт; без запущеного `mongod` він не під'єднається |
| «Скрипт друкує результати сам» | З `--file` друкує лише `print`/`console.log` |
| «У скрипті можна писати `use shop`» | Це команда інтерактивної оболонки; у файлі — `db.getSiblingDB` |
| «`find` одразу читає все» | Повертає курсор; оболонка бере порції по 20 |
| «`[Object]` — пошкоджені дані» | Скорочений друк глибокої вкладеності |
| «`localhost` у рядку підключення — завжди мій комп'ютер» | Усередині контейнера це сам контейнер |
| «Достатньо `--replSet`, щоб мати replica set» | Потрібен ще `rs.initiate()` |
| «Вказав один вузол — інші не потрібні» | Клієнт знайде решту, але якщо саме цей вузол лежить, не під'єднається; тому вказують кілька |
| «`mongoexport` — це бекап» | Втрачає індекси й опції; бекап роблять `mongodump` або знімком диска |

## 10. Шпаргалка

| Завдання | Команда |
|---|---|
| Запустити сервер | `mongod --dbpath data --replSet rs0` |
| Ініціалізувати набір | `rs.initiate()` |
| Під'єднатися | `mongosh "mongodb://localhost:27017/shop"` |
| Один вираз | `mongosh --quiet shop --eval '...'` |
| Скрипт | `mongosh --quiet shop --file script.js` |
| JSON для інших програм | `--json=relaxed --eval` |
| Інша база | `db.getSiblingDB("shop")` |
| Список баз у скрипті | `db.adminCommand({ listDatabases: 1 })` |
| Видалити колекцію / базу | `db.c.drop()` / `db.dropDatabase()` |
| Зупинити сервер | `db.getSiblingDB("admin").shutdownServer()` |
| Імпорт CSV | `mongoimport --type csv --headerline` |

---

## Задачі для закріплення

Кожна задача починається з порожньої бази `shop` на наборі `rs0`, порт 27017.

### Рівень 1. Основи

**1.** Якою командою запустити `mongod` з даними в `./data` на порту 27020?

**2.** Чим `mongod` відрізняється від `mongosh`?

**3.** Що виведе код?

```js
use blog
db.getName()
db.adminCommand({ listDatabases: 1 }).databases.some(d => d.name === "blog")
```

**4.** Якою командою подивитися колекції поточної бази в оболонці, а якою — у скрипті?

**5.** Розберіть на частини `mongodb://app@db1:27017,db2:27017/shop?replicaSet=rs0`.

**6.** Скільки документів друкує оболонка за раз і як побачити наступні?

**7.** Який порт у MongoDB за замовчуванням і на яких адресах слухає сервер без `--bind_ip`?

**8.** Що виведе код?

```js
db.t.insertOne({ _id: 1 })
db.t.drop()
db.getCollectionNames()
```

**9.** Чому скрипт `db.users.find()` через `--file` нічого не виводить?

**10.** Як виконати один вираз і вийти?

### Рівень 2. Оболонка

**11.** Що виведе код?

```js
db.n.insertMany([{ _id: 1 }, { _id: 2 }, { _id: 3 }])
const c = db.n.find()
c.next()
c.toArray()
c.hasNext()
```

**12.** Вставте 100 документів `{ _id: i, sq: i * i }` одним запитом.

**13.** Виведіть назви й кількість документів усіх колекцій бази.

**14.** Що виведе код?

```js
db.runCommand({ ping: 1 }).ok
db.runCommand({ pong: 1 })
```

**15.** Прочитайте колекцію `warehouse.items`, перебуваючи в базі `shop`.

**16.** Надрукуйте повністю документ із глибокою вкладеністю.

**17.** Що виведе код?

```js
const u = db.users.findOne({ _id: 1 })
u
u.name
```

**18.** Напишіть функцію `top(coll, field, n)`, яка повертає `n` документів з найбільшим значенням поля.

**19.** Змініть розмір порції виводу на 2.

**20.** Перейменуйте колекцію `users` на `people` і перевірте, що документи на місці.

### Рівень 3. Підключення й запуск

**21.** Пароль користувача — `a:b@c/d`. Як записати його в рядок підключення?

**22.** Чому в рядку підключення до набору вказують кілька вузлів?

**23.** Що робить `mongodb+srv://`?

**24.** Для чого `directConnection=true`?

**25.** Застосунок зависає на 30 секунд, коли база недоступна. Який параметр зменшить очікування?

**26.** Сервер запущено з `--replSet rs0`, але вставка дає помилку. Чого бракує?

**27.** Застосунок у контейнері підключається до `mongodb://localhost:27017` і отримує `ECONNREFUSED`, хоча `mongod` працює на хості. Чому?

**28.** У журналі `Address already in use`. Що перевірити?

**29.** Чому не варто передавати пароль у командному рядку?

**30.** Запишіть конфігурацію YAML: дані в `/var/lib/mongo`, порт 27017, лише локальні підключення, набір `rs0`.

### Рівень 4. Скрипти й дані

**31.** Напишіть скрипт, який виводить кількість документів у колекції, назву якої передано змінною середовища.

**32.** Перевірте, що помилка в скрипті дає ненульовий код виходу.

**33.** Імпортуйте JSON-масив з файлу.

**34.** Імпортуйте CSV так, щоб повторний запуск не створював дублікатів.

**35.** Експортуйте лише товари дешевші за 50.

**36.** Чим `mongoexport` гірший за `mongodump` для бекапу?

**37.** Отримайте з `mongosh` список назв колекцій у форматі JSON для іншої програми.

**38.** Чому в скриптах краще `db.getSiblingDB("shop")`, ніж покладатися на базу з рядка підключення?

**39.** Як додати власну функцію, доступну в кожному сеансі `mongosh`?

**40.** Що виведе код?

```bash
mongosh --quiet shop --eval '1 + 1' --eval '2 + 2'
```

### Рівень 5. Практика

**41.** Напишіть скрипт, який запускає окремий тимчасовий сервер, вставляє документ, читає його й зупиняє сервер.

**42.** Напишіть скрипт, що видаляє всі колекції бази `shop`, назви яких починаються з `tmp_`.

**43.** Скопіюйте колекцію `users` у `users_backup` засобами сервера.

**44.** Виведіть розміри всіх баз, крім службових, від найбільшої.

**45.** Перевірте, чи сервер приймає записи, скриптом для healthcheck контейнера.

**46.** Порахуйте, скільки з'єднань відкрито до сервера.

**47.** Напишіть ідемпотентний скрипт ініціалізації: створює колекцію з індексом, повторний запуск не падає.

**48.** Знайдіть, якою командою сервера є `db.users.countDocuments({ a: 1 })`.

**49.** Перенесіть колекцію між базами `shop` і `archive`.

**50.** Складіть послідовність дій, якщо застосунок пише `Server selection timed out`.

### Відповіді

**1.** `mongod --dbpath ./data --port 27020`. Каталог `data` має існувати.

**2.** `mongod` — серверний процес, що зберігає дані; `mongosh` — клієнт для людини. Серверів може не бути на вашому комп'ютері взагалі.

**3.**

```text
switched to db blog
blog
false
```

База `blog` з'явиться лише після першого запису.

**4.** `show collections` в оболонці, `db.getCollectionNames()` у скрипті.

**5.** `app` — користувач без пароля, `db1:27017` і `db2:27017` — початкові вузли, `shop` — база за замовчуванням, `replicaSet=rs0` — очікувана назва набору.

**6.** 20; команда `it`.

**7.** 27017; лише `localhost`.

**8.**

```text
{ acknowledged: true, insertedId: 1 }
true
[]
```

**9.** У файлі результати виразів не друкуються. Потрібно `print(db.users.find().toArray())` або `printjson`.

**10.** `mongosh --quiet shop --eval 'вираз'`.

**11.**

```text
{ acknowledged: true, insertedIds: { '0': 1, '1': 2, '2': 3 } }
{ _id: 1 }
[ { _id: 2 }, { _id: 3 } ]
false
```

Перший `next` забрав документ 1, `toArray` — решту.

**12.**

```js
db.sq.insertMany(Array.from({ length: 100 }, (_, i) => ({ _id: i, sq: i * i }))).acknowledged
db.sq.findOne({ _id: 12 })
```

```text
true
{ _id: 12, sq: 144 }
```

**13.**

```js
db.a.insertOne({}).acknowledged
db.b.insertMany([{}, {}]).acknowledged
db.getCollectionNames().sort().forEach(n => print(n, db.getCollection(n).countDocuments()))
```

```text
true
true
a 1
b 2
```

`db.getCollection(name)` працює і для назв, які не є коректним ідентифікатором.

**14.**

```text
1
Uncaught MongoServerError[CommandNotFound]: no such command: 'pong'
```

**15.**

```js
db.getSiblingDB("warehouse").items.insertOne({ _id: 1, name: "box" }).acknowledged
db.getSiblingDB("warehouse").items.find()
db.getName()
```

```text
true
[ { _id: 1, name: 'box' } ]
shop
```

**16.** `print(EJSON.stringify(doc, null, 2))` або `config.set("inspectDepth", Infinity)`.

**17.**

```text
null
Uncaught TypeError: Cannot read properties of null (reading 'name')
```

`findOne` повернув `null`, і звернення до поля впало. Безпечніше `u?.name`.

**18.**

```js
db.p.insertMany([{ _id: 1, price: 5 }, { _id: 2, price: 50 }, { _id: 3, price: 20 }]).acknowledged
function top(coll, field, n) {
  return db.getCollection(coll).find().sort({ [field]: -1 }).limit(n).toArray();
}
top("p", "price", 2)
```

```text
true
[ { _id: 2, price: 50 }, { _id: 3, price: 20 } ]
```

**19.** `config.set("displayBatchSize", 2)`.

**20.**

```js
db.users.insertOne({ _id: 1 }).acknowledged
db.users.renameCollection("people")
db.people.countDocuments()
```

```text
true
{ ok: 1 }
1
```

**21.** `a%3Ab%40c%2Fd` — результат `encodeURIComponent("a:b@c/d")`.

**22.** Щоб під'єднатися, навіть коли один з них недоступний. Після під'єднання клієнт дізнається повний склад набору від сервера.

**23.** Бере список вузлів із DNS-записів SRV, параметри — із запису TXT, вмикає TLS. Склад кластера може змінюватися без зміни рядка.

**24.** Щоб говорити саме з цим вузлом, не шукаючи набір: діагностика вторинного вузла, тунель SSH, ініціалізація.

**25.** `serverSelectionTimeoutMS`, наприклад 5000.

**26.** `rs.initiate()`: без нього вузол не стає головним і не приймає записів.

**27.** Усередині контейнера `localhost` — сам контейнер. Потрібна адреса хоста (`host.docker.internal`) або назва сервісу в мережі Docker.

**28.** Чи не запущено вже інший `mongod` на цьому порту (`lsof -i :27017`); зупинити його або вказати інший порт.

**29.** Він лишається в історії оболонки й видимий у списку процесів. Краще запит пароля або змінна середовища, прочитана скриптом.

**30.**

```yaml
storage:
  dbPath: /var/lib/mongo
net:
  port: 27017
  bindIp: 127.0.0.1
replication:
  replSetName: rs0
```

**31.**

```bash
mongosh --quiet shop --eval 'db.users.insertMany([{}, {}, {}]).acknowledged'
echo 'print(db.getCollection(process.env.COLL).countDocuments())' > size.js
COLL=users mongosh --quiet shop --file size.js
```

```text
true
3
```

**32.**

```bash
echo 'db.users.insertOne({ _id: 1 }); db.users.insertOne({ _id: 1 });' > fail.js
mongosh --quiet shop --file fail.js > /dev/null 2>&1; echo "exit $?"
```

```text
exit 1
```

**33.**

```bash
echo '[{ "_id": 1, "name": "Anna" }, { "_id": 2, "name": "Bob" }]' > users.json
mongoimport --quiet --db shop --collection users --jsonArray --file users.json
mongosh --quiet shop --eval 'db.users.find().sort({ _id: 1 }).toArray()'
```

```text
[ { _id: 1, name: 'Anna' }, { _id: 2, name: 'Bob' } ]
```

**34.**

```bash
printf 'sku,price\nlamp,40\nchair,90\n' > p.csv
for i in 1 2; do
  mongoimport --quiet --db shop --collection products --type csv --headerline --mode upsert --upsertFields sku --file p.csv
done
mongosh --quiet shop --eval 'db.products.countDocuments()'
```

```text
2
```

**35.**

```bash
mongosh --quiet shop --eval 'db.products.insertMany([{ _id: "lamp", price: 40 }, { _id: "chair", price: 90 }]).acknowledged'
mongoexport --quiet --db shop --collection products --query '{ "price": { "$lt": 50 } }'
```

```text
true
{"_id":"lamp","price":40}
```

У форматі за замовчуванням числа записано як `$numberInt`, щоб не втратити тип.

**36.** Не зберігає індекси, валідатори й опції колекцій, повільніший і працює з однією колекцією. `mongodump` пише BSON і метадані.

**37.**

```bash
mongosh --quiet shop --eval 'db.a.insertOne({}).acknowledged'
mongosh --quiet shop --json=relaxed --eval 'db.getCollectionNames()'
```

```text
true
[
  "a"
]
```

**38.** Скрипт завжди працює з правильною базою, навіть якщо його запустили без назви бази, і тоді не запише дані в `test`.

**39.** Оголосити її у файлі `~/.mongoshrc.js`.

**40.**

```text
4
```

Друкується лише результат останнього `--eval`.

**41.**

```bash
rm -rf tmpdb && mkdir tmpdb
nohup mongod --dbpath tmpdb --port 27032 > /dev/null 2>&1 &
PID=$!
until nc -z 127.0.0.1 27032 2> /dev/null; do sleep 0.2; done
mongosh --quiet --port 27032 test --eval 'db.t.insertOne({ _id: 1 }).acknowledged' --eval 'db.t.findOne()'
kill $PID && wait $PID
echo "stopped: $?"
rm -rf tmpdb
```

```text
{ _id: 1 }
stopped: 0
```

`kill` надсилає SIGTERM — сервер завершується коректно, скинувши дані.

**42.**

```js
db.tmp_a.insertOne({}).acknowledged
db.tmp_b.insertOne({}).acknowledged
db.users.insertOne({}).acknowledged
db.getCollectionNames().filter(n => n.startsWith("tmp_")).forEach(n => db.getCollection(n).drop())
db.getCollectionNames()
```

```text
true
true
true
[ 'users' ]
```

**43.**

```js
db.users.insertMany([{ _id: 1 }, { _id: 2 }]).acknowledged
db.users.aggregate([{ $out: "users_backup" }])
db.users_backup.countDocuments()
```

```text
true
2
```

Індекси при цьому не копіюються.

**44.**

```js
db.big.insertMany(Array.from({ length: 5000 }, (_, i) => ({ i, t: "x".repeat(100) }))).acknowledged
db.getSiblingDB("test").small.insertOne({}).acknowledged
db.adminCommand({ fsync: 1 }).ok
db.adminCommand({ listDatabases: 1 }).databases.filter(d => !["admin", "config", "local"].includes(d.name)).sort((a, b) => b.sizeOnDisk - a.sizeOnDisk).map(d => d.name)
```

```text
true
true
1
[ 'shop', 'test' ]
```

**45.**

```bash
mongosh --quiet --eval 'quit(db.hello().isWritablePrimary ? 0 : 1)'; echo "healthy: $?"
```

```text
healthy: 0
```

**46.**

```js
typeof db.serverStatus().connections.current
Object.keys(db.serverStatus().connections).includes("available")
```

```text
number
true
```

`connections.current` — відкриті, `available` — скільки ще можна відкрити.

**47.**

```bash
cat > init.js <<'JS'
const shop = db.getSiblingDB('shop');
if (!shop.getCollectionNames().includes('users')) shop.createCollection('users');
shop.users.createIndex({ email: 1 }, { unique: true });
print(shop.users.getIndexes().map(i => i.name).join(' '));
JS
mongosh --quiet --file init.js
mongosh --quiet --file init.js
```

```text
_id_ email_1
_id_ email_1
```

Повторний `createIndex` з тими самими параметрами нічого не робить, а `createCollection` наявної колекції з іншими опціями дала б помилку, тому потрібна перевірка.

**48.**

```js
db.setProfilingLevel(2).ok
db.users.countDocuments({ a: 1 })
const op = db.system.profile.find({ ns: "shop.users" }).sort({ ts: -1 }).limit(1).toArray()[0]
op.command.pipeline
db.setProfilingLevel(0).ok
```

```text
1
0
[
  { '$match': { a: 1 } },
  { '$group': { _id: 1, n: { '$sum': 1 } } }
]
1
```

`countDocuments` — це агрегація `$match` + `$group`, а не окрема команда `count`.

**49.**

```js
db.logs.insertMany([{ _id: 1 }, { _id: 2 }]).acknowledged
db.adminCommand({ renameCollection: "shop.logs", to: "archive.logs" }).ok
db.getCollectionNames().length
db.getSiblingDB("archive").logs.countDocuments()
```

```text
true
1
0
2
```

Між базами `renameCollection` копіює дані, тож на великій колекції триває довго.

**50.**

1. Перевірити адресу й порт у рядку підключення, чи змінну середовища взагалі прочитано.
2. З тієї самої машини виконати `nc -z host 27017`: якщо порт закрито — сервер не працює, фаєрвол або `bindIp`.
3. `mongosh "той самий рядок"` — якщо працює, проблема в застосунку, а не в мережі.
4. Звірити `replicaSet` з `db.hello().setName` і адреси вузлів у `db.hello().hosts`: клієнт має бачити саме їх.
5. Перевірити `rs.status()`: чи є головний вузол.
6. Для Atlas — чи дозволено IP-адресу; для `+srv` — чи працює DNS.
