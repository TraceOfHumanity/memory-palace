# Python: класи

Клас збирає дані й те, що з ними можна робити. У Python він простий: словник із функціями, а об'єкт — словник із даними. Усе решта, від `self` до `@property`, випливає з одного правила: як шукають атрибут.

Пов'язані нотатки: [15-data-model.md](15-data-model.md), [16-inheritance-and-protocols.md](16-inheritance-and-protocols.md), [18-dataclasses-and-enums.md](18-dataclasses-and-enums.md), [02-objects-and-names.md](02-objects-and-names.md), [[Python — зміст]].

---

## 1. Клас і об'єкт

```python
class Account:
    bank = "Mono"

    def __init__(self, owner, balance=0):
        self.owner = owner
        self.balance = balance

    def deposit(self, amount):
        self.balance += amount
        return self.balance

    def __repr__(self):
        return f"Account({self.owner!r}, {self.balance})"

a = Account("Ann", 10)
print(a.deposit(5), a, a.bank)
print(Account.deposit(a, 1))
print(a.__dict__)
```

```text
▶ 15 Account('Ann', 15) Mono
▶ 16
▶ {'owner': 'Ann', 'balance': 16}
```

`a.deposit(1)` — це `Account.deposit(a, 1)`. `self` — звичайний параметр, перший. Python підставляє його сам, але **оголосити** мусите ви.

`__init__` не створює об'єкт, а наповнює вже створений. `new` не пишуть: клас викликають як функцію.

## 2. Де шукають атрибут

`a.x`: спершу в самому об'єкті, потім у класі, потім у предках. `a.x = 1` завжди пише **в об'єкт**.

```python
class Dog:
    tricks = []
    legs = 4

    def __init__(self, name):
        self.name = name

a, b = Dog("Rex"), Dog("Bim")
a.tricks.append("sit")
a.legs = 3
print(b.tricks, b.legs, Dog.legs, a.__dict__)
```

```text
▶ ['sit'] 4 4 {'name': 'Rex', 'legs': 3}
```

Список на рівні класу — **один на всіх**. Змінюване кладіть у `__init__`; у класі — лише сталі.

## 3. Три види методів

```python
class Temperature:
    def __init__(self, celsius):
        self.celsius = celsius

    @classmethod
    def from_fahrenheit(cls, f):
        return cls((f - 32) * 5 / 9)

    @staticmethod
    def is_valid(c):
        return c >= -273.15

    def __repr__(self):
        return f"{type(self).__name__}({self.celsius:.1f})"

class Exact(Temperature):
    pass

print(Temperature.from_fahrenheit(212), Exact.from_fahrenheit(32), Temperature.is_valid(-300))
```

```text
▶ Temperature(100.0) Exact(0.0) False
```

| Вид | Перший параметр | Навіщо |
|---|---|---|
| звичайний | `self` | робота з об'єктом |
| `@classmethod` | `cls` | інші способи створити |
| `@staticmethod` | нічого | допоміжне; часто краще просто функція |

`cls(…)`, а не `Temperature(…)`: тоді нащадок отримає себе, а не предка.

## 4. `@property`

```python
class Rect:
    def __init__(self, w, h):
        self.w = w
        self.h = h

    @property
    def w(self):
        return self._w

    @w.setter
    def w(self, value):
        if value <= 0:
            raise ValueError(f"width must be positive, got {value}")
        self._w = value

    @property
    def area(self):
        return self.w * self.h

r = Rect(2, 3)
r.w = 5
print(r.area)
r.area = 1
```

```text
▶ 15
💥 рядок 24: AttributeError: property 'area' of 'Rect' object has no setter
```

Ззовні — атрибут, усередині — функція. Тому в Python **не пишуть** `get_x()` наперед: почніть зі звичайного атрибута, а якщо знадобиться перевірка — зробіть його властивістю, і жоден виклик не зміниться.

Властивість має бути швидкою й без побічних дій. Дороге — метод або `cached_property`.

## 5. Приватність

`_x` — домовленість. `__x` (два підкреслення попереду) — **перейменування**, щоб нащадок випадково не перекрив:

```python
class A:
    def __init__(self):
        self.__token = 1

print(A().__dict__)
```

```text
▶ {'_A__token': 1}
```

Це не захист. Майже завжди досить одного підкреслення.

## 6. `__slots__`

```python
import tracemalloc

class Plain:
    def __init__(self, x, y):
        self.x, self.y = x, y

class Slim:
    __slots__ = ("x", "y")

    def __init__(self, x, y):
        self.x, self.y = x, y

def memory(cls):
    tracemalloc.start()
    keep = [cls(1, 2) for _ in range(20_000)]
    size = tracemalloc.get_traced_memory()[0] / len(keep)
    tracemalloc.stop()
    return size

print("slots smaller:", memory(Slim) < memory(Plain))
Slim(1, 2).z = 3
```

```text
▶ slots smaller: True
💥 рядок 25: AttributeError: 'Slim' object has no attribute 'z' and no __dict__ for setting new attributes
```

Без словника об'єкт менший, а помилка в назві атрибута стає видною. Варто, коли об'єктів сотні тисяч.

## 7. Композиція

```python
class Engine:
    def __init__(self, power):
        self.power = power

    def start(self):
        return f"engine {self.power} on"

class Car:
    def __init__(self, engine):
        self.engine = engine

    def start(self):
        return self.engine.start() + ", lights on"

print(Car(Engine(90)).start())
```

```text
▶ engine 90 on, lights on
```

Машина **має** двигун, а не **є** ним. І двигун передано ззовні: у тесті його легко замінити.

## 8. Чи потрібен клас

- лише дані → `@dataclass`;
- одна функція з налаштуваннями → замикання або `partial`;
- клас із двома методами, один із яких `__init__`, → просто функція;
- стан **і** кілька дій, що мусять тримати його в порядку, → клас.

## Ключовий приклад: температура з двома шкалами

Зберігати цельсії, показувати й приймати фаренгейти.

**Спосіб 1 — два поля.** Зміниш одне — друге збреше.

**Спосіб 2 — метод `to_fahrenheit()`.** Правильно, але для запису потрібен ще й `set_fahrenheit()`.

**Спосіб 3 — одне справжнє поле і властивість** із перерахунком у обидва боки.

```python
class Temp:
    def __init__(self, c):
        self.c = c

    @property
    def f(self):
        return self.c * 9 / 5 + 32

    @f.setter
    def f(self, value):
        self.c = (value - 32) * 5 / 9

t = Temp(100)
print(t.f)
t.f = 32
print(t.c, t.f)
```

```text
▶ 212.0
▶ 0.0 32.0
```

**Урок:** зберігайте один факт **раз**. Усе, що з нього випливає, обчислюйте.

## Кілька способів зрозуміти

- **Креслення й будинок.** Клас — креслення, об'єкт — будинок. Табличка на кресленні видна в кожному будинку, доки там не повісили своєї.
- **Дієслово з підметом.** `deposit(a, 5)` → `a.deposit(5)`: перший аргумент став підметом.
- **Договір.** Клас обіцяє: «баланс ніколи не від'ємний». Методи — єдині, хто має до нього доступ.

## Передбачте

1. Забули `self`: `def go(): …`, виклик `obj.go()`?

*Міркування:* `TypeError: go() takes 0 positional arguments but 1 was given`: об'єкт усе одно передано.

2. `f = a.deposit; f(5)`?

*Міркування:* працює: зв'язаний метод пам'ятає `a`. У JavaScript тут загубився б `this`.

3. `a.balence = 5` (помилка в слові)?

*Міркування:* мовчки створить нове поле. Рятують `__slots__` і перевірник типів.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `items = []` у тілі класу | спільний на всіх | у `__init__` |
| `return` щось із `__init__` | `TypeError` | нічого не повертати |
| `self.x` ніде не задано в `__init__` | `AttributeError` колись потім | усі поля в `__init__` |
| Властивість читає сама себе | нескінченна рекурсія | `self._x` |
| `get_x`/`set_x` на все | зайвий код | атрибут |

## Шпаргалка

- `obj.x`: об'єкт → клас → предки; запис — в об'єкт.
- `@classmethod` — інший конструктор, `cls(…)`.
- `@property` + `@x.setter`.
- `_x` — «не чіпай».

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що надрукує програма?

```python
class C:
    n = 0

    def __init__(self):
        self.n += 1
        C.n += 10


a, b = C(), C()
print(a.n, b.n, C.n)
```

### Рівень 2. Знайти

**2.** Що не так?

```python
class Stack:
    def __init__(self, items=[]):
        self.items = items
```

### Рівень 3. Написати

**3.** Рахунок з історією: `deposit`, `withdraw` (не нижче за нуль), баланс обчислюється з історії.

**4.** Клас `Query` з ланцюжком: `Query("users").where("age > 18").limit(5)`, де кожен виклик дає **новий** об'єкт.

**5.** Лічильник створених і живих об'єктів класу.

### Рівень 4. Глибше

**6.** Що таке `a.deposit` без дужок?

**7.** Чому `self` явний?

### Відповіді

1. `1 11 20`. `self.n += 1` читає з класу, а пише в об'єкт. Для `a` було 0 → 1, для `b` у класі вже 10 → 11.

2. Усі стеки без аргументу ділять один список; а переданий список змінюватиметься в того, хто його дав. `self.items = list(items) if items else []`, а `items=()` за замовчуванням ще простіше: `list(items)`.

3. Один з розв'язків:

   ```python
   class Account:
       def __init__(self):
           self._history = []

       @property
       def balance(self):
           return sum(self._history)

       @property
       def history(self):
           return tuple(self._history)

       def deposit(self, amount):
           if amount <= 0:
               raise ValueError("amount must be positive")
           self._history.append(amount)

       def withdraw(self, amount):
           if not 0 < amount <= self.balance:
               raise ValueError(f"cannot withdraw {amount} from {self.balance}")
           self._history.append(-amount)

   a = Account()
   a.deposit(100)
   a.withdraw(30)
   print(a.balance, a.history)
   a.withdraw(100)
   ```

   ```text
   ▶ 70 (100, -30)
   💥 рядок 20: ValueError: cannot withdraw 100 from 70
   ```
   Назовні віддано кортеж: список дозволив би змінити історію в обхід правил.

4. Один з розв'язків:

   ```python
   class Query:
       def __init__(self, table, filters=(), count=None):
           self.table, self.filters, self.count = table, filters, count

       def where(self, condition):
           return Query(self.table, (*self.filters, condition), self.count)

       def limit(self, n):
           return Query(self.table, self.filters, n)

       def __str__(self):
           sql = f"SELECT * FROM {self.table}"
           if self.filters:
               sql += " WHERE " + " AND ".join(self.filters)
           return sql + (f" LIMIT {self.count}" if self.count else "")

   base = Query("users").where("age > 18")
   print(base.where("city = 'Lviv'").limit(5))
   print(base)
   ```

   ```text
   ▶ SELECT * FROM users WHERE age > 18 AND city = 'Lviv' LIMIT 5
   ▶ SELECT * FROM users WHERE age > 18
   ```
   `base` не змінився: його можна безпечно вживати як основу багатьох запитів.

5. Один з розв'язків:

   ```python
   import weakref

   class Tracked:
       created = 0
       _alive = weakref.WeakSet()

       def __init__(self):
           Tracked.created += 1
           Tracked._alive.add(self)

       @classmethod
       def alive(cls):
           return len(cls._alive)

   a, b = Tracked(), Tracked()
   del a
   print(Tracked.created, Tracked.alive())
   ```

   ```text
   ▶ 2 1
   ```
   Звичайна множина тримала б об'єкти живими вічно.

6. Новий об'єкт «зв'язаний метод» із двома полями: `__self__` і `__func__`. Його створює функція-дескриптор під час звертання. CPython уникає цього створення, коли метод відразу викликають.

7. Метод — звичайна функція, без особливих правил області видимості. Зразу видно, де поле, а де локальна змінна, і функцію можна додати в клас збоку: `Account.bonus = lambda self: …`.
