# Python: успадкування, абстрактні класи, протоколи

Успадкування легко почати й важко розплутати. Python додає множинне, зате має чіткий порядок пошуку і — головне — дає без успадкування обійтися: досить, щоб об'єкт **умів** потрібне.

Пов'язані нотатки: [14-python-classes.md](14-python-classes.md), [15-data-model.md](15-data-model.md), [19-python-type-hints.md](19-python-type-hints.md), [[Python — зміст]].

---

## 1. Нащадок

```python
class Animal:
    def __init__(self, name):
        self.name = name

    def speak(self):
        return "..."

    def introduce(self):
        return f"{self.name}: {self.speak()}"

class Dog(Animal):
    def __init__(self, name, breed):
        super().__init__(name)
        self.breed = breed

    def speak(self):
        return "woof"

d = Dog("Rex", "collie")
print(d.introduce(), isinstance(d, Animal), issubclass(Dog, Animal))
```

```text
▶ Rex: woof True True
```

`introduce` описано в предка, а `speak` узято з нащадка: пошук завжди починається з **справжнього** класу об'єкта.

Забули `super().__init__` — поля предка не з'являться.

## 2. Порядок пошуку (MRO)

```python
class Base:
    def go(self):
        return ["Base"]

class A(Base):
    def go(self):
        return ["A"] + super().go()

class B(Base):
    def go(self):
        return ["B"] + super().go()

class C(A, B):
    def go(self):
        return ["C"] + super().go()

print(C().go())
print([k.__name__ for k in C.__mro__])
```

```text
▶ ['C', 'A', 'B', 'Base']
▶ ['C', 'A', 'B', 'Base', 'object']
```

`super()` — не «предок», а **наступний у MRO** класу об'єкта. Тому `A.super()` привів у `B`, про який `A` не знає, а `Base` виконався раз.

Порядок будує алгоритм C3: нащадок раніше за предків, порядок у дужках збережено. Суперечність — помилка під час створення класу:

```python
class X: ...

class Y(X): ...

class Z(X, Y): ...
```

```text
💥 рядок 7: TypeError: Cannot create a consistent method resolution order (MRO) for bases X, Y
```

## 3. Домішки

Маленький клас без стану, що додає одну здатність:

```python
import json

class JsonMixin:
    def to_json(self):
        return json.dumps(vars(self))

class ReprMixin:
    def __repr__(self):
        fields = ", ".join(f"{k}={v!r}" for k, v in vars(self).items())
        return f"{type(self).__name__}({fields})"

class User(JsonMixin, ReprMixin):
    def __init__(self, name):
        self.name = name

print(User("Ann"), User("Ann").to_json())
```

```text
▶ User(name='Ann') {"name": "Ann"}
```

Домішки стоять **ліворуч** від основного класу, щоб мати перевагу.

## 4. Абстрактний клас

```python
from abc import ABC, abstractmethod

class Storage(ABC):
    @abstractmethod
    def read(self, key): ...

    @abstractmethod
    def write(self, key, value): ...

    def copy(self, source, target):
        self.write(target, self.read(source))

class Memory(Storage):
    def __init__(self):
        self.data = {}

    def read(self, key):
        return self.data[key]

    def write(self, key, value):
        self.data[key] = value

class Broken(Storage):
    def read(self, key):
        return None

m = Memory()
m.write("a", 1)
m.copy("a", "b")
print(m.data)
Broken()
```

```text
▶ {'a': 1, 'b': 1}
💥 рядок 35: TypeError: Can't instantiate abstract class Broken without an implementation for abstract method 'write'
```

Помилка приходить під час **створення** об'єкта, а не колись потім, коли хтось викличе `write`. Готове тіло `copy` — подарунок усім нащадкам.

## 5. Протокол

`proto.py`

```python
from typing import Protocol

class Closable(Protocol):
    def close(self) -> None: ...

class File:
    def close(self) -> None:
        print("file closed")

class Duck:
    def quack(self) -> None: ...

def shut(x: Closable) -> None:
    x.close()

shut(File())
shut(Duck())
```

```sh
mypy proto.py
```

```text
proto.py:22: error: Argument 1 to "shut" has incompatible type "Duck"; expected "Closable"  [arg-type]
Found 1 error in 1 file (checked 1 source file)
↩ код виходу: 1
```

`File` нічого не знає про `Closable`, а підходить: важить форма. Це **качина типізація, яку перевіряє інструмент**. Так само працюють інтерфейси TypeScript.

| | ABC | Protocol |
|---|---|---|
| треба успадкувати | так | ні |
| хто перевіряє | Python під час створення | перевірник типів |
| готовий код для нащадків | так | можна, але рідко |
| коли | ваша власна ієрархія | «мені потрібно лише, щоб воно вміло X» |

З `@runtime_checkable` протокол можна дати `isinstance`, але перевіряться лише **назви** методів.

Готові протоколи й абстрактні класи — у `collections.abc`: `Iterable`, `Sequence`, `Mapping`, `Callable`, `Hashable`.

```python
from collections.abc import Iterable, Sequence, Hashable
isinstance([], Sequence), isinstance({}, Sequence), isinstance("ab", Iterable), isinstance([], Hashable)
```

```text
▶ (True, False, True, False)
```

## 6. Принцип підстановки

Нащадок мусить годитися всюди, де чекали предка. Не може вимагати більше чи обіцяти менше. Класична помилка: `Square(Rect)`. Для прямокутника «змінив ширину — висота та сама» — правда, для квадрата — ні, і код, що спирався на неї, зламається.

Перевірка на слух: «є різновидом» — **за поведінкою**, а не за назвою.

## 7. Не успадковуйте від вбудованих

```python
class Upper(dict):
    def __setitem__(self, key, value):
        super().__setitem__(key.upper(), value)

d = Upper(a=1)
d["b"] = 2
d.update(c=3)
print(d)
```

```text
▶ {'a': 1, 'B': 2, 'c': 3}
```

`dict` написано на C, і його методи не кличуть ваших. Беріть `MutableMapping`, `UserDict` або тримайте словник усередині.

## Ключовий приклад: знижки

Звичайна, сезонна, для постійних; завтра буде четверта.

**Спосіб 1 — `if kind == …`** в одній функції. Кожна нова знижка править старий код.

**Спосіб 2 — клас на знижку.** Нову додають збоку, але стільки церемоній заради одного методу.

**Спосіб 3 — функції.** Знижка — це «ціна → ціна». Протокол тут — просто `Callable`.

```python
from abc import ABC, abstractmethod
from functools import partial, reduce

class Discount(ABC):
    @abstractmethod
    def apply(self, price): ...

class Percent(Discount):
    def __init__(self, p):
        self.p = p

    def apply(self, price):
        return price * (100 - self.p) / 100

def percent(p, price):
    return price * (100 - p) / 100

def minus(amount, price):
    return max(0, price - amount)

print(Percent(10).apply(200))
print(reduce(lambda price, f: f(price), [partial(percent, 10), partial(minus, 50)], 200))
```

```text
▶ 180.0
▶ 130.0
```

**Урок:** один метод без стану — функція. Кілька методів, що мають жити разом, — протокол або ABC.

## Кілька способів зрозуміти

- **Черга відповідальних.** MRO — список, у кого питати. `super()` — «спитай наступного», а не «спитай батька».
- **Водійські права.** Протокол питає, чи вмієте керувати, а не хто ваші батьки.
- **Шаблон договору.** ABC: порожні рядки обов'язкові до заповнення.

## Передбачте

1. `class B(A): pass; B.x = 5; A.x`?

*Міркування:* `A` не змінився: запис іде в `B`.

2. Нащадок визначив `__init__` і не викликав `super().__init__()`. Чи помилка?

*Міркування:* не відразу: `AttributeError` прийде, коли метод предка звернеться до свого поля.

3. `isinstance(True, int)`, `type(True) is int`?

*Міркування:* `True` і `False`: `bool` — нащадок. Перевіряйте `isinstance`, якщо нащадки теж годяться.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `Parent.__init__(self)` за множинного успадкування | виконається двічі або ніколи | `super().__init__()` |
| Успадкувати заради двох функцій | зайві методи назовні | композиція |
| Дерево глибше за 2–3 рівні | незрозуміло, хто відповідає | протоколи |
| `type(x) == T` | нащадки не проходять | `isinstance` |
| Домішка праворуч | її метод перекрито | ліворуч |

## Шпаргалка

- `super()` — наступний у `__mro__`.
- ABC + `@abstractmethod` — помилка під час створення.
- `Protocol` — форма, без успадкування.
- `UserDict`, `MutableMapping` замість `dict`.
- «Має» частіше за «є».

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що надрукує програма?

```python
class A:
    name = "A"

    def who(self):
        return self.name


class B(A):
    name = "B"


print(B().who(), A.who(B()), super(B, B()).name)
```

### Рівень 2. Прокрутіть у голові

**2.** Назвіть MRO для `class D(B, C)`, де `B(A)`, `C(A)`.

### Рівень 3. Написати

**3.** Реєстр нащадків без декоратора: кожен клас з'являється в словнику сам.

**4.** Кооперативний `__init__`: клас `Logged` і клас `Timed` мають свої параметри, а `Job(Logged, Timed)` приймає всі.

**5.** Функція `total_length(items)` приймає будь-що з `__len__`; опишіть тип і перевірте.

### Рівень 4. Глибше

**6.** Чому множинне успадкування «ромбом» у Python не викликає `Base` двічі?

**7.** Коли `Protocol` гірший за ABC?

### Відповіді

1. `B B A`. `self` лишається об'єктом `B`, хоч який клас ми назвали. Лише `super` пропускає `B`.

2. `D, B, C, A, object`. `A` — після **обох** своїх нащадків.

3. Один з розв'язків:

   ```python
   class Shape:
       kinds = {}

       def __init_subclass__(cls, /, kind, **kwargs):
           super().__init_subclass__(**kwargs)
           Shape.kinds[kind] = cls

   class Circle(Shape, kind="circle"):
       pass

   class Square(Shape, kind="square"):
       pass

   print({k: v.__name__ for k, v in Shape.kinds.items()}, type(Shape.kinds["circle"]()).__name__)
   ```

   ```text
   ▶ {'circle': 'Circle', 'square': 'Square'} Circle
   ```
   `__init_subclass__` спрацьовує під час створення кожного нащадка. Заради цього колись писали метакласи.

4. Один з розв'язків:

   ```python
   class Logged:
       def __init__(self, *, log="off", **rest):
           super().__init__(**rest)
           self.log = log

   class Timed:
       def __init__(self, *, limit=1, **rest):
           super().__init__(**rest)
           self.limit = limit

   class Job(Logged, Timed):
       def __init__(self, name, **rest):
           super().__init__(**rest)
           self.name = name

   print(vars(Job("backup", limit=5, log="on")))
   Job("x", speed=1)
   ```

   ```text
   ▶ {'limit': 5, 'log': 'on', 'name': 'backup'}
   💥 рядок 9: TypeError: object.__init__() takes exactly one argument (the instance to initialize)
   ```
   Кожен бере своє й передає решту далі. Зайве дійде до `object` і стане помилкою — саме так, як треба.

5. Один з розв'язків:

   ```python
   from collections.abc import Iterable, Sized

   def total_length(items: Iterable[Sized]) -> int:
       return sum(len(x) for x in items)

   print(total_length(["ab", [1, 2, 3], {}, range(4)]))
   ```

   ```text
   ▶ 9
   ```

6. `super()` іде по лінійному списку MRO, у якому кожен клас один раз. Умова: **усі** в ланцюжку мають викликати `super()`. Один, що не викликав, обриває його.

7. Коли збіг назв випадковий: `close()` у файлу й у «закрити угоду». ABC вимагає свідомого «так, я підписуюся». А ще коли потрібен спільний код.
