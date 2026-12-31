# Python: дескриптори й метакласи

Як `@property` перехоплює звертання? Звідки береться `self`? Як `Column(Integer)` у ORM стає полем? Відповідь одна — **дескриптор**. А метаклас відповідає на питання, хто створює самі класи. Писати їх доведеться рідко, розуміти — щодня.

Пов'язані нотатки: [14-python-classes.md](14-python-classes.md), [15-data-model.md](15-data-model.md), [10-decorators.md](10-decorators.md), [33-databases-and-sqlalchemy.md](33-databases-and-sqlalchemy.md), [[Python — зміст]].

---

## 1. Дескриптор

Об'єкт у **класі**, що має `__get__`, `__set__` або `__delete__`. Звертання до атрибута тоді викликає його.

```python
class Positive:
    def __set_name__(self, owner, name):
        self.name = "_" + name

    def __get__(self, obj, owner=None):
        if obj is None:
            return self
        return getattr(obj, self.name)

    def __set__(self, obj, value):
        if value <= 0:
            raise ValueError(f"{self.name[1:]} must be positive, got {value}")
        setattr(obj, self.name, value)

class Box:
    width = Positive()
    height = Positive()

    def __init__(self, width, height):
        self.width = width
        self.height = height

b = Box(2, 3)
print(b.width, vars(b))
b.height = -1
```

```text
▶ 2 {'_width': 2, '_height': 3}
💥 рядок 12: ValueError: height must be positive, got -1
```

`@property` робить те саме для одного поля. Дескриптор — **властивість, яку можна вжити вдруге**.

`__set_name__` Python викликає під час створення класу: так дескриптор дізнається своє ім'я.

Дані кладуть **в об'єкт**, а не в `self`: дескриптор один на весь клас.

## 2. Порядок пошуку, тепер повний

`obj.x`:

1. у класах MRO знайдено `x` з `__set__` (**дескриптор даних**) → його `__get__`;
2. `x` у `obj.__dict__`;
3. у класах знайдено `x` лише з `__get__` → його `__get__`;
4. у класах знайдено просто значення;
5. `__getattr__`.

```python
class Data:
    def __get__(self, obj, owner):
        return "descriptor"

    def __set__(self, obj, value):
        pass

class NonData:
    def __get__(self, obj, owner):
        return "descriptor"

class C:
    a = Data()
    b = NonData()

c = C()
c.__dict__.update(a="own", b="own")
print(c.a, c.b)
```

```text
▶ descriptor own
```

На третьому пункті стоїть `cached_property`: перше звертання обчислює й кладе результат в `obj.__dict__`, а далі дескриптор уже не питають.

## 3. Функція — теж дескриптор

```python
def hello(self):
    return f"hello from {self}"

bound = hello.__get__("Ann")
print(bound())

class C:
    hi = hello

    def __repr__(self):
        return "C"

print(C().hi(), C.__dict__["hi"] is hello)
```

```text
▶ hello from Ann
▶ hello from C True
```

Ось звідки `self`: `obj.method` викликає `function.__get__(obj)`, а той повертає функцію із зафіксованим першим аргументом. `classmethod` і `staticmethod` — такі самі дескриптори, лише з іншим `__get__`.

## 4. `type` створює класи

Клас — об'єкт, а його тип — `type`:

```python
class A:
    pass

type(A), type(type)
B = type("B", (A,), {"x": 1, "double": lambda self: self.x * 2})
B().double(), B.__name__, B.__mro__[1].__name__
```

```text
▶ (<class 'type'>, <class 'type'>)
▶ (2, 'B', 'A')
```

`class` — лише зручний запис: виконати тіло, зібрати словник, викликати `type(name, bases, namespace)`.

## 5. Метаклас

Клас, чиї екземпляри — класи. Він може втрутитися в їх створення:

```python
class Interface(type):
    def __new__(meta, name, bases, namespace):
        for key, value in namespace.items():
            if callable(value) and not key.startswith("_") and not value.__doc__:
                raise TypeError(f"{name}.{key} needs a docstring")
        return super().__new__(meta, name, bases, namespace)

class Good(metaclass=Interface):
    def run(self):
        """Run it."""

print("Good is fine")

class Bad(metaclass=Interface):
    def run(self):
        pass
```

```text
▶ Good is fine
💥 рядок 5: TypeError: Bad.run needs a docstring
```

Метаклас успадковується: перевірка спіткає кожного нащадка. На метакласах стоять `ABC`, `Enum`, моделі Django.

**Спершу спитайте, чи не досить простішого:**

| Потреба | Інструмент |
|---|---|
| змінити чи записати клас | декоратор класу |
| зробити щось із кожним нащадком | `__init_subclass__` |
| поле з поведінкою | дескриптор |
| змінити сам простір імен або `Class[…]`, `len(Class)` | метаклас |

## 6. Анотації під час роботи

На них стоять dataclass, Pydantic, FastAPI:

```python
from annotationlib import get_annotations

class User:
    name: str
    age: int = 0

print(get_annotations(User))
print(hasattr(User, "name"), User.age)
```

```text
▶ {'name': <class 'str'>, 'age': <class 'int'>}
▶ False 0
```

З 3.14 анотації обчислюються, лише коли про них питають. Код, що читав `cls.__dict__["__annotations__"]`, мусить перейти на `annotationlib` або `typing.get_type_hints`.

## Ключовий приклад: перевірка полів

Три поля, у кожного своє правило.

**Спосіб 1 — `if` у `__init__`.** Не діє, якщо поле змінять потім.

**Спосіб 2 — `@property` на кожне.** По вісім рядків на поле.

**Спосіб 3 — дескриптор із правилом,** описаним один раз.

```python
class Field:
    def __init__(self, kind, check=lambda v: True, hint=""):
        self.kind, self.check, self.hint = kind, check, hint

    def __set_name__(self, owner, name):
        self.name = name
        owner.fields = (*getattr(owner, "fields", ()), name)

    def __set__(self, obj, value):
        if not isinstance(value, self.kind):
            raise TypeError(f"{self.name}: expected {self.kind.__name__}, got {value!r}")
        if not self.check(value):
            raise ValueError(f"{self.name}: {self.hint}, got {value!r}")
        obj.__dict__[self.name] = value

class Model:
    def __init__(self, **values):
        for name in self.fields:
            setattr(self, name, values.pop(name))
        if values:
            raise TypeError(f"unknown fields: {sorted(values)}")

class Product(Model):
    name = Field(str, bool, "must not be empty")
    price = Field(int, lambda v: v >= 0, "must not be negative")

p = Product(name="tea", price=3)
p.price = 4
print(vars(p), Product.fields)
p.price = -1
```

```text
▶ {'name': 'tea', 'price': 4} ('name', 'price')
💥 рядок 13: ValueError: price: must not be negative, got -1
```

`__get__` не потрібен: значення лежить в об'єкті під тим самим іменем, і його знаходить другий пункт пошуку.

**Урок:** ви щойно написали зерно Pydantic. У проєкті беріть готове, але тепер знаєте, що під капотом.

## Кілька способів зрозуміти

- **Розумна ручка дверей.** Атрибут — двері; дескриптор — ручка, що перевіряє, хто за неї взявся.
- **Форма для форм.** Об'єкти відливають у класі, класи — у метакласі.
- **Митний пост.** `__set__` стоїть на вході, хоч би звідки прийшло значення.

## Передбачте

1. Дескриптор поклали в `self.x = Positive()` усередині `__init__`. Чи діятиме?

*Міркування:* ні. Дескриптори працюють лише в **класі**; з об'єкта це просто значення.

2. Що поверне `Box.width` (через клас)?

*Міркування:* сам дескриптор: `obj is None`, і ми повернули `self`. Звичай, на який розраховують інструменти.

3. Клас із метакласом `M1` і клас із `M2` як два предки?

*Міркування:* `TypeError: metaclass conflict`, якщо один не є нащадком другого.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `self.value = value` у дескрипторі | спільне значення на всі об'єкти | в `obj` |
| `setattr(obj, self.name, …)` з тим самим іменем | нескінченна рекурсія | `obj.__dict__[…]` |
| Метаклас замість декоратора | ніхто не розуміє | простіший інструмент |
| `cached_property` разом зі `__slots__` | немає куди покласти | додати `__dict__` |

## Шпаргалка

- `__get__(obj, owner)`, `__set__(obj, value)`, `__set_name__(owner, name)`.
- Дані (`__set__`) → об'єкт → не дані → `__getattr__`.
- `type(name, bases, ns)` = `class`.
- `__init_subclass__` раніше за метаклас.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що з цього дескриптори: `property`, функція, `staticmethod`, ціле число?

**2.** Чому `print(C.__dict__["method"])` показує функцію, а `print(C().method)` — зв'язаний метод?

### Рівень 2. Прокрутіть у голові

**3.** Що надрукує програма?

```python
from functools import cached_property


class Report:
    @cached_property
    def data(self):
        print("computing")
        return [1, 2]


r = Report()
r.data
r.data
print(vars(r))
del r.data
r.data
```

### Рівень 3. Написати

**4.** Напишіть власний `property` (лише читання й запис).

**5.** Дескриптор `Typed`, що бере очікуваний тип з анотації класу.

### Рівень 4. Глибше

**6.** Чому у Django `Model.objects` доступний з класу, а з об'єкта — помилка?

**7.** Що робить `__class_getitem__` і чому `list[int]` працює без метакласу?

### Відповіді

1. Перші три.

2. `__dict__` дає об'єкт як є, без `__get__`.

3. Результат:

   ```text
   ▶ computing
   ▶ {'data': [1, 2]}
   ▶ computing
   ```

   Значення лежить у самому об'єкті; видалили — дескриптор знову видно.

4. Один з розв'язків:

   ```python
   class prop:
       def __init__(self, get, set=None):
           self.get, self.set = get, set

       def setter(self, f):
           return prop(self.get, f)

       def __get__(self, obj, owner=None):
           return self if obj is None else self.get(obj)

       def __set__(self, obj, value):
           if self.set is None:
               raise AttributeError("read only")
           self.set(obj, value)

   class C:
       @prop
       def x(self):
           return self._x

       @x.setter
       def x(self, v):
           self._x = v * 2

       @prop
       def y(self):
           return 1

   c = C()
   c.x = 5
   print(c.x)
   c.y = 2
   ```

   ```text
   ▶ 10
   💥 рядок 13: AttributeError: read only
   ```

5. Один з розв'язків:

   ```python
   from annotationlib import get_annotations

   class Typed:
       def __set_name__(self, owner, name):
           self.owner, self.name = owner, name

       def __set__(self, obj, value):
           expected = get_annotations(self.owner)[self.name]
           if not isinstance(value, expected):
               raise TypeError(f"{self.name}: expected {expected.__name__}, got {type(value).__name__}")
           obj.__dict__[self.name] = value

   class Point:
       x: int = Typed()
       y: int = Typed()

       def __init__(self, x, y):
           self.x, self.y = x, y

   print(vars(Point(1, 2)))
   Point(1, "2")
   ```

   ```text
   ▶ {'x': 1, 'y': 2}
   💥 рядок 11: TypeError: y: expected int, got str
   ```

6. Це дескриптор, що в `__get__` перевіряє `obj is not None` і кидає `AttributeError`: робота з таблицею — справа класу.

7. `X[…]` на класі спершу питає метаклас про `__getitem__`, а як немає — клас про `__class_getitem__`. Саме щоб узагальнені типи не потребували метакласів.
