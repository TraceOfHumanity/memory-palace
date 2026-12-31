# Python: декоратори

`@cache`, `@property`, `@app.get("/")`, `@pytest.fixture` — усюди той самий запис. За ним одна проста дія: `f = decorator(f)`. Зрозумівши її, ви прочитаєте будь-який декоратор і напишете свій.

Пов'язані нотатки: [08-python-functions.md](08-python-functions.md), [17-descriptors-and-metaclasses.md](17-descriptors-and-metaclasses.md), [19-python-type-hints.md](19-python-type-hints.md), [декоратори TypeScript](../js/typescript/decorators.md), [[Python — зміст]].

---

## 1. Що це

```python
def shout(f):
    def wrapper(*args, **kwargs):
        return f(*args, **kwargs).upper()
    return wrapper

@shout
def greet(name):
    return f"hello, {name}"

print(greet("ann"))
```

```text
▶ HELLO, ANN
```

`@shout` над `def greet` означає рівно `greet = shout(greet)`. Виконується **раз**, під час визначення. Далі ім'я `greet` указує на `wrapper`, а той через замикання пам'ятає справжню функцію.

## 2. `functools.wraps`

```python
from functools import wraps

def plain(f):
    def wrapper(*a, **k):
        return f(*a, **k)
    return wrapper

def careful(f):
    @wraps(f)
    def wrapper(*a, **k):
        return f(*a, **k)
    return wrapper

@plain
def one():
    """Do one."""

@careful
def two():
    """Do two."""

print(one.__name__, one.__doc__)
print(two.__name__, two.__doc__, two.__wrapped__ is not two)
```

```text
▶ wrapper None
▶ two Do two. True
```

Без `wraps` функція втрачає ім'я, документацію й підпис. Пишіть його завжди.

## 3. З параметрами

`@retry(times=3)` — спершу виклик, що **повертає** декоратор. Тому шарів три:

```python
from functools import wraps

def retry(times, on=Exception):
    def decorator(f):
        @wraps(f)
        def wrapper(*args, **kwargs):
            for attempt in range(1, times + 1):
                try:
                    return f(*args, **kwargs)
                except on:
                    if attempt == times:
                        raise
        return wrapper
    return decorator

tries = 0

@retry(times=3, on=ValueError)
def flaky():
    global tries
    tries += 1
    if tries < 3:
        raise ValueError(tries)
    return f"ok after {tries}"

print(flaky())
```

```text
▶ ok after 3
```

Читайте зовні всередину: налаштування → функція → виклик.

Декоратор, що працює і з дужками, і без:

```python
from functools import partial, wraps

def log(f=None, *, prefix="call"):
    if f is None:
        return partial(log, prefix=prefix)

    @wraps(f)
    def wrapper(*args):
        print(prefix, f.__name__, args)
        return f(*args)
    return wrapper

@log
def a(x):
    return x

@log(prefix=">>")
def b(x):
    return x

a(1)
b(2)
```

```text
▶ call a (1,)
▶ >> b (2,)
```

## 4. Кілька разом

```python
def tag(name):
    def decorator(f):
        return lambda: f"<{name}>{f()}</{name}>"
    return decorator

@tag("b")
@tag("i")
def text():
    return "hi"

print(text())
```

```text
▶ <b><i>hi</i></b>
```

Ближчий до функції діє першим: `text = b(i(text))`. Порядок важить: `@route` поверх `@login_required`, інакше зареєструється незахищена функція.

## 5. Декоратор не мусить обгортати

Він може записати функцію й повернути її як є. На цьому стоять вебкаркаси:

```python
ROUTES = {}

def route(path):
    def register(f):
        ROUTES[path] = f
        return f
    return register

@route("/")
def home():
    return "home page"

@route("/about")
def about():
    return "about page"

print(ROUTES["/about"](), sorted(ROUTES))
```

```text
▶ about page ['/', '/about']
```

## 6. Класи

Декоратор можна застосувати до класу (`@dataclass`), а клас може бути декоратором, якщо має `__call__`:

```python
from functools import update_wrapper

class CountCalls:
    def __init__(self, f):
        update_wrapper(self, f)
        self.f, self.calls = f, 0

    def __call__(self, *args, **kwargs):
        self.calls += 1
        return self.f(*args, **kwargs)

@CountCalls
def ping():
    return "pong"

ping()
ping()
print(ping.calls, ping.__name__)
```

```text
▶ 2 ping
```

Зручно, коли треба стан, видимий зовні. Але на **методі** такий об'єкт не отримає `self`: він не дескриптор. Функція-обгортка цієї вади не має.

## 7. Готові

| Декоратор | Що робить |
|---|---|
| `@functools.cache`, `@lru_cache(maxsize=…)` | пам'ятає відповіді |
| `@functools.cached_property` | рахує раз на об'єкт |
| `@functools.singledispatch` | вибір за типом першого аргументу |
| `@functools.total_ordering` | решта порівнянь із `__lt__` і `__eq__` |
| `@property`, `@classmethod`, `@staticmethod` | види методів |
| `@dataclass` | методи запису |
| `@contextlib.contextmanager` | `with` із генератора |

```python
from functools import singledispatch

@singledispatch
def show(x):
    return f"? {x!r}"

@show.register
def _(x: int):
    return f"int {x}"

@show.register
def _(x: list):
    return "[" + ", ".join(map(show, x)) + "]"

print(show([1, "a", [2]]))
```

```text
▶ [int 1, ? 'a', [int 2]]
```

## 8. Типи

```python
from collections.abc import Callable
from functools import wraps
import time

def timed[**P, R](f: Callable[P, R]) -> Callable[P, R]:
    @wraps(f)
    def wrapper(*args: P.args, **kwargs: P.kwargs) -> R:
        start = time.perf_counter()
        try:
            return f(*args, **kwargs)
        finally:
            print(f"{f.__name__} finished:", time.perf_counter() - start < 1)
    return wrapper

@timed
def add(a: int, b: int = 0) -> int:
    return a + b

print(add(1, b=2))
```

```text
▶ add finished: True
▶ 3
```

`**P` переносить увесь підпис: перевірка типів бачить `add` таким, як до обгортки.

`finally` — щоб час записався й тоді, коли функція впала.

## Ключовий приклад: доступ лише для адміністратора

**Спосіб 1 — перевірка першим рядком** кожної функції. Забудуть в одній із тридцяти.

**Спосіб 2 — декоратор.** Перевірка на видноті, над функцією.

**Спосіб 3 — декоратор із параметром і позначкою,** щоб тест міг знайти незахищені функції.

```python
from functools import wraps

class Forbidden(Exception):
    pass

def require(role):
    def decorator(f):
        @wraps(f)
        def wrapper(user, *args, **kwargs):
            if role not in user["roles"]:
                raise Forbidden(f"{f.__name__} needs {role}")
            return f(user, *args, **kwargs)
        wrapper.required_role = role
        return wrapper
    return decorator

@require("admin")
def delete_user(user, name):
    return f"{name} deleted"

def list_users(user):
    return []

print(delete_user({"roles": ["admin"]}, "bob"))
print([f.__name__ for f in (delete_user, list_users) if not hasattr(f, "required_role")])
delete_user({"roles": []}, "bob")
```

```text
▶ bob deleted
▶ ['list_users']
💥 рядок 13: Forbidden: delete_user needs admin
```

**Урок:** декоратор доречний, коли правило **однакове** для багатьох функцій і не стосується їхньої суті.

## Кілька способів зрозуміти

- **Подарунковий папір.** Річ та сама, але руки спершу торкаються обгортки.
- **Охоронець біля дверей.** Перевіряє кожного, хто заходить, а кімната про нього не знає.
- **Рівність.** Не розумієте `@d` — перепишіть як `f = d(f)`.

## Передбачте

1. Декоратор має `print("wrapped")` поза `wrapper`. Коли надрукує?

*Міркування:* раз, під час імпорту модуля, навіть якщо функцію не викличуть.

2. `wrapper` забув `return`. Симптом?

*Міркування:* функція працює, але завжди повертає `None`.

3. `@cache` на функції, що повертає список, і хтось змінив результат?

*Міркування:* зіпсовано кеш для всіх: повертається той самий об'єкт. Повертайте кортеж.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `return wrapper()` | функцію викликано під час визначення | `return wrapper` |
| Немає `@wraps` | зникли ім'я й підпис | завжди |
| `@retry` без дужок, коли вони потрібні | функція потрапила в `times` | `@retry(times=3)` |
| `except Exception` у повторах | ховає справжні помилки | назвати, на що зважати |
| Звичайна обгортка для `async def` | не чекає | `async def wrapper` і `await` |

## Шпаргалка

- `@d` = `f = d(f)`; `@d(x)` = `f = d(x)(f)`.
- Ближчий до `def` — внутрішній.
- `@wraps(f)`, `return wrapper`, `*args, **kwargs`.
- Реєстрація: повернути ту саму `f`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Перепишіть без `@`:

```python
@a
@b(1)
def f(): ...
```

### Рівень 2. Прокрутіть у голові

**2.** У якому порядку надрукується?

```python
def d(name):
    print("make", name)

    def decorator(f):
        print("wrap", name)

        def wrapper():
            print("enter", name)
            f()
        return wrapper
    return decorator


@d("A")
@d("B")
def f():
    print("body")


f()
```

### Рівень 3. Написати

**3.** `@limit(calls=2)`: після двох викликів — помилка.

**4.** `@validate`: перевіряти аргументи за анотаціями під час роботи.

**5.** Обгортка, що підходить і звичайним, і асинхронним функціям.

### Рівень 4. Глибше

**6.** Чому декоратор-функція на методі отримує `self`, а декоратор-об'єкт — ні?

**7.** Чим небезпечний `@lru_cache` для функції, що читає базу?

### Відповіді

1. `f = a(b(1)(f))`.

2. Результат:

   ```text
   ▶ make A
   ▶ make B
   ▶ wrap B
   ▶ wrap A
   ▶ enter A
   ▶ enter B
   ▶ body
   ```

   Вирази після `@` обчислюються згори вниз, застосовуються знизу вгору, а виклик іде зовні всередину.

3. Один з розв'язків:

   ```python
   from functools import wraps

   def limit(calls):
       def decorator(f):
           left = calls

           @wraps(f)
           def wrapper(*args, **kwargs):
               nonlocal left
               if left == 0:
                   raise RuntimeError("limit reached")
               left -= 1
               return f(*args, **kwargs)
           return wrapper
       return decorator

   @limit(calls=2)
   def ping():
       return "pong"

   print(ping(), ping())
   ping()
   ```

   ```text
   ▶ pong pong
   💥 рядок 12: RuntimeError: limit reached
   ```

4. Один з розв'язків:

   ```python
   import inspect
   from functools import wraps

   def validate(f):
       signature = inspect.signature(f)

       @wraps(f)
       def wrapper(*args, **kwargs):
           bound = signature.bind(*args, **kwargs)
           for name, value in bound.arguments.items():
               expected = signature.parameters[name].annotation
               if isinstance(expected, type) and expected is not inspect.Parameter.empty and not isinstance(value, expected):
                   raise TypeError(f"{name}: expected {expected.__name__}, got {type(value).__name__}")
           return f(*args, **kwargs)
       return wrapper

   @validate
   def repeat(text: str, times: int = 1):
       return text * times

   print(repeat("ab", times=2))
   repeat("ab", "2")
   ```

   ```text
   ▶ abab
   💥 рядок 14: TypeError: times: expected int, got str
   ```
   `signature.bind` розкладає аргументи так само, як справжній виклик.

5. Один з розв'язків:

   ```python
   import asyncio
   import inspect
   from functools import wraps

   def traced(f):
       if inspect.iscoroutinefunction(f):
           @wraps(f)
           async def wrapper(*a, **k):
               result = await f(*a, **k)
               print(f.__name__, "->", result)
               return result
       else:
           @wraps(f)
           def wrapper(*a, **k):
               result = f(*a, **k)
               print(f.__name__, "->", result)
               return result
       return wrapper

   @traced
   def one():
       return 1

   @traced
   async def two():
       return 2

   one()
   asyncio.run(two())
   ```

   ```text
   ▶ one -> 1
   ▶ two -> 2
   ```

6. `obj.method` — це звертання до атрибута класу, і якщо він дескриптор (має `__get__`), Python підставляє `self`. Функції — дескриптори, звичайні об'єкти — ні. Докладно в [17-descriptors-and-metaclasses.md](17-descriptors-and-metaclasses.md).

7. Відповіді не старіють: кеш не знає, що дані змінилися. Потрібен строк життя або явне `cache_clear()` після запису.
