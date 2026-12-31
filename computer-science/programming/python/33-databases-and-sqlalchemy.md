# Python: бази даних і SQLAlchemy

База — найнадійніша частина програми, якщо не заважати. Почнемо з чистого SQL через `sqlite3`, а потім SQLAlchemy: таблиці як класи, запити з типами. Головна пастка, N+1, видна лише тоді, коли дивитися на запити.

Пов'язані нотатки: [32-fastapi.md](32-fastapi.md), [17-descriptors-and-metaclasses.md](17-descriptors-and-metaclasses.md), [30-pandas-and-matplotlib.md](30-pandas-and-matplotlib.md), [[SQLite — зміст]], [[PostgreSQL — зміст]], [[Python — зміст]].

---

## 1. `sqlite3`

```python
import sqlite3
from contextlib import closing

with closing(sqlite3.connect(":memory:")) as db:
    db.row_factory = sqlite3.Row
    db.execute("CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, age INTEGER)")
    with db:
        db.execute("INSERT INTO users (name, age) VALUES (?, ?)", ("Ann", 30))
        db.executemany("INSERT INTO users (name, age) VALUES (:name, :age)", [{"name": "Bob", "age": 20}, {"name": "O'Neil", "age": 40}])
    row = db.execute("SELECT * FROM users WHERE name = ?", ("O'Neil",)).fetchone()
    print(dict(row), row["age"])
    try:
        with db:
            db.execute("UPDATE users SET age = 0")
            db.execute("INSERT INTO users (name) VALUES ('Ann')")
    except sqlite3.IntegrityError as error:
        print(error)
    print([r["age"] for r in db.execute("SELECT age FROM users ORDER BY id")])
```

```text
▶ {'id': 3, 'name': "O'Neil", 'age': 40} 40
▶ UNIQUE constraint failed: users.name
▶ [30, 20, 40]
```

- **Значення — лише через `?` або `:name`**, ніколи через f-рядок. Апостроф у `O'Neil` не зламав нічого.
- `with db:` — **транзакція**: усе або нічого. З'єднання він не закриває, для цього `closing`.
- Такий самий вигляд (DB-API) мають усі драйвери: `psycopg`, `mysqlclient`; різниться лише знак параметра.

## 2. SQLAlchemy: таблиці

`models.py`

```python
from datetime import datetime

from sqlalchemy import ForeignKey, String, create_engine, func
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship

class Base(DeclarativeBase):
    pass

class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(50), unique=True)
    city: Mapped[str | None]
    orders: Mapped[list["Order"]] = relationship(back_populates="user", cascade="all, delete-orphan")

class Order(Base):
    __tablename__ = "orders"

    id: Mapped[int] = mapped_column(primary_key=True)
    total: Mapped[int]
    created: Mapped[datetime] = mapped_column(server_default=func.now())
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    user: Mapped[User] = relationship(back_populates="orders")

def make_engine():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    return engine
```

`Mapped[str]` — `NOT NULL`, `Mapped[str | None]` — може бути порожнім. Типи бачить і перевірник, і база.

## 3. Сесія

```python
from sqlalchemy import select
from sqlalchemy.orm import Session

from models import Order, User, make_engine

engine = make_engine()
with Session(engine) as session, session.begin():
    session.add(User(name="Ann", city="Lviv", orders=[Order(total=100), Order(total=50)]))
    session.add(User(name="Bob"))

with Session(engine) as session:
    ann = session.scalars(select(User).where(User.name == "Ann")).one()
    print(ann.id, [o.total for o in ann.orders])
    print(session.get(User, ann.id) is ann)
    ann.city = "Kyiv"
    session.commit()
    print(session.scalar(select(User.city).where(User.name == "Ann")))
```

```text
▶ 1 [100, 50]
▶ True
▶ Kyiv
```

**Сесія — одиниця роботи**: пам'ятає об'єкти, що ви завантажили (один рядок — один об'єкт), помічає зміни й записує їх на `commit`.

Одна сесія — на один запит HTTP. Не ділити між потоками, не тримати глобально.

## 4. Запити

```python
from sqlalchemy import desc, func, select
from sqlalchemy.orm import Session

from models import Order, User, make_engine

with Session(make_engine()) as session:
    session.add_all([
        User(name="Ann", city="Lviv", orders=[Order(total=100), Order(total=50)]),
        User(name="Bob", city="Kyiv", orders=[Order(total=70)]),
        User(name="Cid", city="Lviv"),
    ])
    session.flush()

    query = (
        select(User.name, func.coalesce(func.sum(Order.total), 0).label("spent"))
        .join(User.orders, isouter=True)
        .group_by(User.id)
        .order_by(desc("spent"))
    )
    print(session.execute(query).all())
    print(query)
    print(session.scalars(select(User.name).where(User.city == "Lviv", User.name.like("A%"))).all())
    print(session.scalars(select(User.name).where(~User.orders.any())).all())
```

```text
▶ [('Ann', 150), ('Bob', 70), ('Cid', 0)]
▶ SELECT users.name, coalesce(sum(orders.total), :coalesce_1) AS spent
▶ FROM users LEFT OUTER JOIN orders ON users.id = orders.user_id GROUP BY users.id ORDER BY spent DESC
▶ ['Ann']
▶ ['Cid']
```

`print(query)` показує SQL: дивіться на нього, доки не звикнете. `scalars` — перший стовпець кожного рядка, `execute` — рядки.

## 5. N+1

```python
from sqlalchemy import event, select
from sqlalchemy.orm import Session, selectinload

from models import Order, User, make_engine

engine = make_engine()
with Session(engine) as session, session.begin():
    session.add_all([User(name=f"u{i}", orders=[Order(total=i)]) for i in range(20)])

count = 0

@event.listens_for(engine, "before_cursor_execute")
def counter(*args):
    global count
    count += 1

def run(query):
    global count
    count = 0
    with Session(engine) as session:
        total = sum(o.total for u in session.scalars(query) for o in u.orders)
    return total, count

print(run(select(User)))
print(run(select(User).options(selectinload(User.orders))))
```

```text
▶ (190, 21)
▶ (190, 2)
```

Кожне `u.orders` мовчки сходило в базу. `selectinload` — другим запитом для всіх; `joinedload` — з'єднанням, зручно для «один».

Щоб не проґавити, поставте `lazy="raise"`: тоді ледаче завантаження — помилка.

## 6. Зміна схеми

`create_all` лише створює відсутнє. У живій базі — **міграції**, Alembic:

```bash
alembic revision --autogenerate -m "add phone"
alembic upgrade head
```

Згенероване **читайте**: перейменування стовпця він бачить як «видалити й додати», тобто втратить дані. Спершу додати нове, перенести дані, перемкнути код і лише потім прибрати старе.

## 7. Асинхронно

```text
engine = create_async_engine("postgresql+asyncpg://…")
async with AsyncSession(engine) as session:
    users = (await session.scalars(select(User).options(selectinload(User.orders)))).all()
```

Ледачого завантаження там немає: усе потрібне просіть наперед.

## Ключовий приклад: переказ грошей

Зняти в одного, додати іншому.

**Спосіб 1 — прочитати, порахувати, записати.** Двоє одночасно прочитають 100 — і одне зняття зникне.

**Спосіб 2 — рахує база:** `SET balance = balance - 30 WHERE balance >= 30`. Умова й зміна — одна дія; дивимося, чи змінився рядок.

**Спосіб 3 — номер версії:** запис вдасться, лише якщо відтоді ніхто не змінював (оптимістичне блокування).

```python
import sqlite3

db = sqlite3.connect(":memory:")
db.execute("CREATE TABLE a (name TEXT PRIMARY KEY, balance INT NOT NULL, version INT NOT NULL DEFAULT 1)")
db.executemany("INSERT INTO a (name, balance) VALUES (?, ?)", [("ann", 100), ("bob", 0)])
db.commit()

def transfer(source, target, amount):
    with db:
        taken = db.execute("UPDATE a SET balance = balance - ? WHERE name = ? AND balance >= ?", (amount, source, amount))
        if taken.rowcount != 1:
            raise ValueError("not enough money")
        if db.execute("UPDATE a SET balance = balance + ? WHERE name = ?", (amount, target)).rowcount != 1:
            raise ValueError(f"no account {target}")

def save(name, balance, version):
    with db:
        return db.execute("UPDATE a SET balance = ?, version = version + 1 WHERE name = ? AND version = ?", (balance, name, version)).rowcount == 1

transfer("ann", "bob", 30)
for args in [("ann", "bob", 500), ("ann", "nobody", 10)]:
    try:
        transfer(*args)
    except ValueError as error:
        print(error)
print(db.execute("SELECT name, balance FROM a").fetchall())
print(save("ann", 60, 1), save("ann", 65, 1))
```

```text
▶ not enough money
▶ no account nobody
▶ [('ann', 70), ('bob', 30)]
▶ True False
```

Другий невдалий переказ уже зняв гроші, але транзакція повернула їх.

**Урок:** правила про гроші мусить тримати база, а не послідовність рядків у Python.

## Кілька способів зрозуміти

- **Кошик у крамниці.** Сесія: складаєте, міняєте, а платите раз — `commit`.
- **Перекладач.** ORM перекладає об'єкти на SQL. Добрий перекладач не звільняє від знання мови.
- **Похід по хліб.** N+1: двадцять походів замість одного зі списком.

## Передбачте

1. `session.add(user)` і кінець програми без `commit`?

*Міркування:* нічого не збережено.

2. Звернутися до `user.orders` після закриття сесії?

*Міркування:* `DetachedInstanceError`: нікому сходити в базу. Завантажте наперед.

3. `flush` чи `commit`?

*Міркування:* `flush` надсилає SQL (і дає `id`), але ще можна відкотити; `commit` — остаточно.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `f"… WHERE name = '{name}'"` | чуже слово стане командою | параметри |
| Прочитати — порахувати — записати | втрачені зміни | `UPDATE … SET x = x - ?`, версія |
| Одна сесія на всю програму | старі дані, гонки | сесія на запит |
| Ледаче завантаження в циклі | N+1 | `selectinload` |
| Фільтрувати в Python | тягнемо всю таблицю | `where` |

## Шпаргалка

- `db.execute(sql, (x,))`, `with db:`.
- `Mapped[int] = mapped_column(…)`, `relationship(back_populates=…)`.
- `session.scalars(select(U).where(…)).all()`, `.one()`, `session.get`.
- `selectinload`, `echo=True`, Alembic.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Перекладіть: `SELECT name FROM users WHERE city IN ('Lviv', 'Kyiv') ORDER BY name LIMIT 5`.

### Рівень 2. Знайти

**2.** Чому повільно?

```python
users = session.scalars(select(User)).all()
active = [u for u in users if u.city == "Lviv"][:10]
```

### Рівень 3. Написати

**3.** «Вставити або оновити» лічильник слів одним запитом.

**4.** Найменший інструмент міграцій: список SQL-кроків, кожен виконується раз.

**5.** Сховище за протоколом: правила працюють і з базою, і зі словником у тестах.

### Рівень 4. Глибше

**6.** Навіщо пул з'єднань і якого розміру?

### Відповіді

1. `select(User.name).where(User.city.in_(["Lviv", "Kyiv"])).order_by(User.name).limit(5)`.

2. З бази прийде вся таблиця. `select(User).where(User.city == "Lviv").limit(10)`.

3. Один з розв'язків:

   ```python
   import sqlite3

   db = sqlite3.connect(":memory:")
   db.execute("CREATE TABLE words (word TEXT PRIMARY KEY, n INT NOT NULL)")
   with db:
       db.executemany(
           "INSERT INTO words VALUES (?, 1) ON CONFLICT (word) DO UPDATE SET n = n + 1",
           [(w,) for w in "a b a c a b".split()],
       )
   print(db.execute("SELECT * FROM words ORDER BY n DESC").fetchall())
   ```

   ```text
   ▶ [('a', 3), ('b', 2), ('c', 1)]
   ```

4. Один з розв'язків:

   ```python
   import sqlite3

   STEPS = [
       "CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT)",
       "ALTER TABLE users ADD COLUMN phone TEXT",
   ]

   def migrate(db):
       done = db.execute("PRAGMA user_version").fetchone()[0]
       for number, sql in enumerate(STEPS[done:], done + 1):
           db.execute("BEGIN")
           try:
               db.execute(sql)
               db.execute(f"PRAGMA user_version = {number}")
               db.execute("COMMIT")
           except sqlite3.Error:
               db.execute("ROLLBACK")
               raise
       return len(STEPS) - done

   db = sqlite3.connect(":memory:", isolation_level=None)
   print(migrate(db), migrate(db))
   print([c[1] for c in db.execute("PRAGMA table_info(users)")])
   ```

   ```text
   ▶ 2 0
   ▶ ['id', 'name', 'phone']
   ```
   Номер версії зберігає сама база. `number` — наше ціле, тож підставити його безпечно: параметрів `PRAGMA` не приймає.

5. Один з розв'язків:

   ```python
   from typing import Protocol

   from sqlalchemy import select
   from sqlalchemy.orm import Session

   from models import User, make_engine

   class Users(Protocol):
       def find(self, name: str) -> User | None: ...
       def add(self, user: User) -> None: ...

   class SqlUsers:
       def __init__(self, session: Session):
           self.session = session

       def find(self, name):
           return self.session.scalar(select(User).where(User.name == name))

       def add(self, user):
           self.session.add(user)

   class FakeUsers:
       def __init__(self):
           self.data = {}

       def find(self, name):
           return self.data.get(name)

       def add(self, user):
           self.data[user.name] = user

   def register(users: Users, name: str) -> str:
       if users.find(name):
           return "taken"
       users.add(User(name=name))
       return "ok"

   with Session(make_engine()) as session:
       for users in (SqlUsers(session), FakeUsers()):
           print(register(users, "ann"), register(users, "ann"))
   ```

   ```text
   ▶ ok taken
   ▶ ok taken
   ```
   Але між `find` і `add` може втрутитися інший запит: остаточне слово — за `UNIQUE` у базі.

6. Нове з'єднання з PostgreSQL коштує мілісекунди й процес на сервері. Пул тримає готові. Розмір — невеликий: база швидша з 20 активними з'єднаннями, ніж із 500. Рахуйте: робітників × розмір пулу ≤ межі бази.
