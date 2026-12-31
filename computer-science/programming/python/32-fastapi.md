# Python: FastAPI

Ви пишете звичайну функцію з типами, а каркас робить із неї HTTP-адресу: розбирає запит, перевіряє дані, відповідає JSON і малює документацію. Усе, що знаєте про типи, декоратори й `async`, тут сходиться докупи.

Пов'язані нотатки: [28-asyncio.md](28-asyncio.md), [19-python-type-hints.md](19-python-type-hints.md), [33-databases-and-sqlalchemy.md](33-databases-and-sqlalchemy.md), [34-python-security.md](34-python-security.md), [[NestJS — зміст]], [[Python — зміст]].

---

## 1. Перший застосунок

`app.py`

```python
from typing import Annotated, Literal

from fastapi import FastAPI, HTTPException, Path, Query, status
from pydantic import BaseModel, Field

app = FastAPI(title="Shop")

class ItemIn(BaseModel):
    name: str = Field(min_length=1, max_length=50)
    price: int = Field(gt=0, description="in kopiykas")
    tags: list[str] = []

class ItemOut(ItemIn):
    id: int

ITEMS: dict[int, ItemOut] = {}

@app.post("/items", status_code=status.HTTP_201_CREATED)
def create(item: ItemIn) -> ItemOut:
    saved = ItemOut(id=len(ITEMS) + 1, **item.model_dump())
    ITEMS[saved.id] = saved
    return saved

@app.get("/items/{item_id}")
def read(item_id: Annotated[int, Path(ge=1)]) -> ItemOut:
    if item_id not in ITEMS:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "no such item")
    return ITEMS[item_id]

@app.get("/items")
def search(
    q: str | None = None,
    sort: Literal["name", "price"] = "name",
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
) -> list[ItemOut]:
    found = [i for i in ITEMS.values() if q is None or q in i.name]
    return sorted(found, key=lambda i: getattr(i, sort))[:limit]
```

```python
from fastapi.testclient import TestClient

from app import app

client = TestClient(app)
r = client.post("/items", json={"name": "tea", "price": 300})
print(r.status_code, r.json())
client.post("/items", json={"name": "jam", "price": 200})
print([i["name"] for i in client.get("/items", params={"sort": "price"}).json()])
print(client.get("/items/9").status_code, client.get("/items/9").json())
bad = client.post("/items", json={"name": "", "price": "x"})
print(bad.status_code)
for e in bad.json()["detail"]:
    print(e["loc"], e["msg"])
```

```text
▶ 201 {'name': 'tea', 'price': 300, 'tags': [], 'id': 1}
▶ ['jam', 'tea']
▶ 404 {'detail': 'no such item'}
▶ 422
▶ ['body', 'name'] String should have at least 1 character
▶ ['body', 'price'] Input should be a valid integer, unable to parse string as an integer
```

Звідки береться параметр:

| У функції | У запиті |
|---|---|
| назва є в адресі `{item_id}` | шлях |
| простий тип | рядок запиту `?q=` |
| модель Pydantic | тіло JSON |
| `Annotated[…, Header()]`, `Cookie()`, `Form()` | саме звідти |

Запустити: `fastapi dev app.py`; документація — на `/docs`. Для `TestClient` нові версії Starlette просять пакет `httpx2`; зі звичайним `httpx` він працює, але друкує попередження.

## 2. Pydantic

```python
from datetime import date

from pydantic import BaseModel, ConfigDict, ValidationError, field_validator, model_validator

class Booking(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str
    start: date
    end: date
    guests: int = 1

    @field_validator("name")
    @classmethod
    def not_blank(cls, value: str) -> str:
        if not value:
            raise ValueError("must not be blank")
        return value

    @model_validator(mode="after")
    def order(self):
        if self.end <= self.start:
            raise ValueError("end must be after start")
        return self

b = Booking.model_validate_json('{"name": " Ann ", "start": "2026-01-01", "end": "2026-01-03", "guests": "2"}')
print(b)
print(b.model_dump(mode="json", exclude={"guests"}))
try:
    Booking(name="A", start="2026-01-03", end="2026-01-01")
except ValidationError as error:
    print(error.errors()[0]["msg"])
try:
    Booking(name="A", start="2026-01-01", end="2026-01-02", admin=True)
except ValidationError as error:
    print(error.errors()[0]["type"], error.errors()[0]["loc"])
```

```text
▶ name='Ann' start=datetime.date(2026, 1, 1) end=datetime.date(2026, 1, 3) guests=2
▶ {'name': 'Ann', 'start': '2026-01-01', 'end': '2026-01-03'}
▶ Value error, end must be after start
▶ extra_forbidden ('admin',)
```

Pydantic **перетворює**, а не лише перевіряє: `"2"` → `2`. Не хочете — `strict=True`.

Різні моделі на вхід і вихід — не зайвина: у `UserIn` є пароль, у `UserOut` його бути не може.

## 3. Залежності

`deps.py`

```python
from typing import Annotated

from fastapi import Depends, FastAPI, Header, HTTPException

app = FastAPI()
log = []

def get_db():
    log.append("open")
    try:
        yield {"ann": "admin", "bob": "user"}
    finally:
        log.append("close")

Db = Annotated[dict, Depends(get_db)]

def current_user(db: Db, x_user: Annotated[str | None, Header()] = None) -> str:
    if x_user not in db:
        raise HTTPException(401, "who are you?")
    return x_user

User = Annotated[str, Depends(current_user)]

def admin(db: Db, user: User) -> str:
    if db[user] != "admin":
        raise HTTPException(403, "admins only")
    return user

@app.get("/me")
def me(user: User):
    return {"user": user}

@app.delete("/all")
def clear(user: Annotated[str, Depends(admin)]):
    return {"cleared by": user}
```

```python
from fastapi.testclient import TestClient

from deps import app, get_db, log

client = TestClient(app)
print(client.get("/me").status_code, client.get("/me", headers={"X-User": "bob"}).json())
print(client.delete("/all", headers={"X-User": "bob"}).status_code, client.delete("/all", headers={"X-User": "ann"}).json())
print(log[:2], log.count("open") == log.count("close"))

app.dependency_overrides[get_db] = lambda: {"test": "admin"}
print(client.get("/me", headers={"X-User": "test"}).json())
```

```text
▶ 401 {'user': 'bob'}
▶ 403 {'cleared by': 'ann'}
▶ ['open', 'close'] True
▶ {'user': 'test'}
```

Залежність — функція, результат якої потрібен адресі. Вони складаються в дерево; у межах запиту кожна виконується раз; `yield` дає прибирання. У тестах підміняються одним рядком.

Заголовок із іменем тут — лише для навчання: справжня перевірка особи — у [34-python-security.md](34-python-security.md).

## 4. `def` чи `async def`

- `async def` — усередині лише `await`. Блокувальний виклик зупинить **увесь сервер**.
- `def` — FastAPI сам виконає її в потоці. Безпечний вибір, якщо не певні.

```python
import asyncio
import time

import httpx
from fastapi import FastAPI

app = FastAPI()

@app.get("/bad")
async def bad():
    time.sleep(0.05)

@app.get("/good")
def good():
    time.sleep(0.05)

async def timed(path):
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app), base_url="http://test") as client:
        start = time.perf_counter()
        await asyncio.gather(*(client.get(path) for _ in range(8)))
        return time.perf_counter() - start

async def main():
    bad_time, good_time = await timed("/bad"), await timed("/good")
    print("blocking async is slower:", bad_time > 2 * good_time)

asyncio.run(main())
```

```text
▶ blocking async is slower: True
```

## 5. Будова більшої програми

```text
src/shop/
├── main.py          FastAPI(), lifespan, include_router
├── settings.py      pydantic-settings: змінні середовища
├── items/
│   ├── router.py    лише HTTP
│   ├── service.py   правила, без FastAPI
│   ├── models.py    таблиці
│   └── schemas.py   Pydantic
└── tests/
```

```python
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.testclient import TestClient

class NotFound(Exception):
    pass

router = APIRouter(prefix="/items", tags=["items"])

@router.get("/{name}")
def read(name: str, request: Request):
    if name not in request.app.state.items:
        raise NotFound(name)
    return {"name": name}

@asynccontextmanager
async def lifespan(app):
    app.state.items = {"tea"}
    print("started")
    yield
    print("stopped")

app = FastAPI(lifespan=lifespan)
app.include_router(router)

@app.exception_handler(NotFound)
def not_found(request, error):
    return JSONResponse({"detail": f"{error} not found"}, status_code=404)

with TestClient(app) as client:
    print(client.get("/items/tea").json(), client.get("/items/x").json())
```

```text
▶ started
▶ {'name': 'tea'} {'detail': 'x not found'}
▶ stopped
```

`service` кидає власні винятки й не знає про HTTP; переклад у коди — в одному місці.

## 6. Запуск у бою

- `fastapi run` або `uvicorn main:app --workers 4`: робітник на ядро. У кожного **своя** пам'ять, тому стан — у базі чи Redis, а не в глобальному словнику.
- Попереду — Nginx або балансувальник: TLS, великі тіла.
- `/health`, межі часу, структурований журнал.
- Довга робота — у чергу (Celery, Arq), а не в запит. `BackgroundTasks` — лише для дрібного: лист надіслати.

## Ключовий приклад: сторінки списку

**Спосіб 1 — віддати все.** Працює на десяти рядках.

**Спосіб 2 — `offset` і `limit`.** Просто, але на далеких сторінках база перебирає все пропущене, а нові записи зсувають сторінки: повтори й пропуски.

**Спосіб 3 — курсор:** «дай 2 після цього id».

```python
from typing import Annotated

from fastapi import FastAPI, Query
from fastapi.testclient import TestClient
from pydantic import BaseModel

app = FastAPI()
rows = [{"id": i} for i in range(10, 0, -1)]

class Page(BaseModel):
    items: list[dict[str, int]]
    after: int | None

@app.get("/offset")
def by_offset(offset: int = 0, limit: int = 3):
    return rows[offset : offset + limit]

@app.get("/cursor")
def by_cursor(after: int | None = None, limit: Annotated[int, Query(le=100)] = 3) -> Page:
    items = [r for r in rows if after is None or r["id"] < after][: limit + 1]
    more = len(items) > limit
    items = items[:limit]
    return Page(items=items, after=items[-1]["id"] if more else None)

client = TestClient(app)
one, two = client.get("/offset").json(), client.get("/cursor").json()
rows.insert(0, {"id": 11})
print([r["id"] for r in one + client.get("/offset", params={"offset": 3}).json()])
print([r["id"] for r in two["items"] + client.get("/cursor", params={"after": two["after"]}).json()["items"]])
```

```text
▶ [10, 9, 8, 8, 7, 6]
▶ [10, 9, 8, 7, 6, 5]
```

**Урок:** з'явився новий запис — і `offset` показав номер 8 двічі. Курсор тримається за дані, а не за позицію.

## Кілька способів зрозуміти

- **Реєстратура.** Перевіряє документи до того, як ви зайдете до лікаря: у функцію потрапляють лише правильні дані.
- **Договір.** Типи = перевірка = документація, один раз написані.
- **Дерево потреб.** Адресі потрібен користувач, користувачеві — база; хто першим потрібен, того першим і зроблять.

## Передбачте

1. `/items/{id}` описано раніше за `/items/new`. Що дасть `GET /items/new`?

*Міркування:* 422: перша підійшла, а `"new"` не число. Точніші адреси — вище.

2. Повернули об'єкт із полем `password`, а в анотації `-> UserOut`?

*Міркування:* поля не буде: відповідь фільтрують за моделлю.

3. Глобальний лічильник із чотирма робітниками?

*Міркування:* чотири різні лічильники.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `requests` у `async def` | сервер стоїть | `httpx.AsyncClient` або `def` |
| Одна модель на все | витік полів, зайве на вході | `In` / `Out` |
| Правила в обробнику | не перевірити без HTTP | `service` |
| `except Exception: return {"error": …}` | код 200 на помилку | `HTTPException` |
| Довга робота в запиті | межа часу | черга |

## Шпаргалка

- `@app.get(path) def f(x: Annotated[int, Query(ge=1)]) -> Out`.
- `Depends` + `yield`; `dependency_overrides`.
- `BaseModel`, `Field`, `field_validator`, `extra="forbid"`.
- `TestClient(app)`; `lifespan`; `APIRouter`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Який код відповіді: а) створено; б) немає такого; в) не увійшли; г) увійшли, але не можна; ґ) дані не пройшли перевірку?

### Рівень 2. Знайти

**2.** Що не так?

```python
@app.post("/users")
async def create(data: dict):
    user = db.save(data)
    return user
```

### Рівень 3. Написати

**3.** Обмеження: не більш ніж 3 запити за 10 секунд від однієї адреси, як залежність.

**4.** Проміжний шар, що додає номер запиту до кожної відповіді.

**5.** Часткове оновлення (`PATCH`): змінити лише надіслані поля, відрізняючи «не надіслано» від `null`.

### Рівень 4. Глибше

**6.** Як FastAPI дізнається все з підпису функції?

### Відповіді

1. 201, 404, 401, 403, 422.

2. `dict` не перевіряється, клієнт може надіслати `is_admin`; `db.save` блокує цикл подій; повертається все, разом із хешем пароля. Потрібні `UserIn`, `UserOut` і `def` (або асинхронна база).

3. Один з розв'язків:

   ```python
   from collections import defaultdict, deque

   from fastapi import Depends, FastAPI, HTTPException, Request
   from fastapi.testclient import TestClient

   class RateLimit:
       def __init__(self, times, seconds, clock):
           self.times, self.seconds, self.clock = times, seconds, clock
           self.seen = defaultdict(deque)

       def __call__(self, request: Request):
           now, q = self.clock(), self.seen[request.client.host]
           while q and q[0] <= now - self.seconds:
               q.popleft()
           if len(q) >= self.times:
               raise HTTPException(429, "slow down", headers={"Retry-After": str(int(q[0] + self.seconds - now))})
           q.append(now)

   now = 0
   app = FastAPI()

   @app.get("/", dependencies=[Depends(RateLimit(3, 10, lambda: now))])
   def home():
       return "ok"

   client = TestClient(app)
   print([client.get("/").status_code for _ in range(4)], client.get("/").headers["retry-after"])
   now = 11
   print(client.get("/").status_code)
   ```

   ```text
   ▶ [200, 200, 200, 429] 10
   ▶ 200
   ```
   Залежністю може бути будь-який об'єкт, що викликається. Для кількох робітників лічильник мусить жити в Redis.

4. Один з розв'язків:

   ```python
   import uuid

   from fastapi import FastAPI
   from fastapi.testclient import TestClient

   app = FastAPI()

   @app.middleware("http")
   async def request_id(request, call_next):
       rid = request.headers.get("x-request-id") or str(uuid.uuid4())
       response = await call_next(request)
       response.headers["x-request-id"] = rid
       return response

   @app.get("/")
   def home():
       return "ok"

   client = TestClient(app)
   print(client.get("/", headers={"x-request-id": "r-1"}).headers["x-request-id"], len(client.get("/").headers["x-request-id"]))
   ```

   ```text
   ▶ r-1 36
   ```

5. Один з розв'язків:

   ```python
   from fastapi import FastAPI
   from fastapi.testclient import TestClient
   from pydantic import BaseModel

   app = FastAPI()
   user = {"name": "Ann", "phone": "123"}

   class UserPatch(BaseModel):
       name: str = ""
       phone: str | None = None

   @app.patch("/me")
   def patch(data: UserPatch):
       user.update(data.model_dump(exclude_unset=True))
       return user

   client = TestClient(app)
   print(client.patch("/me", json={"name": "Anna"}).json(), client.patch("/me", json={"phone": None}).json())
   ```

   ```text
   ▶ {'name': 'Anna', 'phone': '123'} {'name': 'Anna', 'phone': None}
   ```

6. Під час реєстрації адреси він читає `inspect.signature` і анотації, будує з них модель і дерево залежностей. Усе — раз, до першого запиту; далі лише виконує готовий план.
