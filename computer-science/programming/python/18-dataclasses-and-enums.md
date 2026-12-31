# Python: dataclass і Enum

Більшість класів — просто дані з іменами. `@dataclass` пише за вас `__init__`, `__repr__` і `__eq__`. А `Enum` замінює розсипані по коду `"pending"` і `3` на імена, у яких не можна помилитися.

Пов'язані нотатки: [14-python-classes.md](14-python-classes.md), [05-control-flow-and-match.md](05-control-flow-and-match.md), [19-python-type-hints.md](19-python-type-hints.md), [21-dates-and-data-formats.md](21-dates-and-data-formats.md), [[Python — зміст]].

---

## 1. `@dataclass`

```python
from dataclasses import asdict, dataclass, replace

@dataclass
class Point:
    x: float
    y: float = 0.0

    def length(self) -> float:
        return (self.x**2 + self.y**2) ** 0.5

a = Point(3, 4)
print(a, a == Point(3, 4), a.length())
print(replace(a, y=0), asdict(a))
```

```text
▶ Point(x=3, y=4) True 5.0
▶ Point(x=3, y=0) {'x': 3, 'y': 4}
```

Поля — це **анотовані** змінні класу. Без анотації — звичайний атрибут класу, спільний для всіх. Типи не перевіряються: `Point("a")` створиться.

## 2. Налаштування поля

```python
from dataclasses import dataclass, field

@dataclass
class Order:
    id: int
    items: list[str] = field(default_factory=list)
    secret: str = field(default="x", repr=False, compare=False)
    size: int = field(init=False)

    def __post_init__(self):
        if self.id < 0:
            raise ValueError("id must not be negative")
        self.size = len(self.items)

a, b = Order(1), Order(1, secret="y")
a.items.append("tea")
print(a, b, Order(1) == b)

@dataclass
class Bad:
    items: list = []
```

```text
▶ Order(id=1, items=['tea'], size=0) Order(id=1, items=[], size=0) True
💥 рядок 22: ValueError: mutable default <class 'list'> for field items is not allowed: use default_factory
```

Змінюване за замовчуванням dataclass не дозволяє — рятує від пастки. `default_factory` викликають для кожного об'єкта.

`__post_init__` — місце для перевірок і похідних полів.

## 3. Параметри декоратора

| Параметр | Дія |
|---|---|
| `frozen=True` | заборонити зміну; з'являється хеш |
| `slots=True` | менше пам'яті, помилка на невідоме поле |
| `order=True` | `<`, `>`, сортування за полями по черзі |
| `kw_only=True` | лише за назвою |

```python
from dataclasses import dataclass

@dataclass(frozen=True, slots=True, order=True)
class Card:
    rank: int
    suit: str

cards = {Card(3, "S"), Card(1, "H"), Card(3, "S")}
print(sorted(cards))
Card(1, "H").rank = 5
```

```text
▶ [Card(rank=1, suit='H'), Card(rank=3, suit='S')]
💥 рядок 12: dataclasses.FrozenInstanceError: cannot assign to field 'rank'
```

`frozen=True, slots=True` — добрий вибір за замовчуванням для значень: їх можна спокійно передавати, класти в множини й у ключі. Заморожений об'єкт зі списком усередині все одно змінюваний у глибині; беріть кортеж.

## 4. Що вибрати для даних

| | Коли |
|---|---|
| `dict` | ключі невідомі наперед |
| `tuple` | два-три поля, живе недовго |
| `NamedTuple` | треба сумісність із кортежем |
| `TypedDict` | JSON лишається словником, але з типами |
| `dataclass` | типовий вибір усередині програми |
| Pydantic | дані **іззовні**: перевірка й перетворення |

## 5. `Enum`

```python
from enum import Enum, StrEnum, auto

class Status(Enum):
    NEW = "new"
    PAID = "paid"
    SENT = "sent"

    @property
    def is_final(self):
        return self is Status.SENT

s = Status("paid")
print(s, repr(s), s.name, s.value, s is Status.PAID, s.is_final)
print([x.name for x in Status], Status["NEW"].value, s == "paid")

class Color(StrEnum):
    RED = auto()
    BLUE = auto()

print(Color.RED == "red", f"{Color.BLUE}")
Status("lost")
```

```text
▶ Status.PAID <Status.PAID: 'paid'> PAID paid True False
▶ ['NEW', 'PAID', 'SENT'] new False
▶ True blue
💥 рядок 25: ValueError: 'lost' is not a valid Status
```

- `Status("paid")` — за значенням, `Status["PAID"]` — за назвою.
- Члени — одинаки: порівнюйте через `is` або `==`.
- Звичайний `Enum` не дорівнює рядкові — навмисно. `StrEnum` — дорівнює; зручно для JSON.

## 6. `Flag`: набір прапорців

```python
from enum import Flag, auto

class Access(Flag):
    READ = auto()
    WRITE = auto()
    RUN = auto()

mine = Access.READ | Access.WRITE
print(mine, Access.WRITE in mine, Access.RUN in mine, (mine & ~Access.WRITE), mine.value)
```

```text
▶ Access.READ|WRITE True False Access.READ 3
```

## 7. Сума типів

Dataclass разом із `match` дає те, що в інших мовах звуть алгебричними типами. Перевірник простежить, що нічого не забуто:

`payment.py`

```python
from dataclasses import dataclass
from typing import assert_never

@dataclass(frozen=True)
class Cash:
    amount: int

@dataclass(frozen=True)
class Card:
    amount: int
    last4: str

@dataclass(frozen=True)
class Crypto:
    amount: int

type Payment = Cash | Card | Crypto

def describe(p: Payment) -> str:
    match p:
        case Cash(amount):
            return f"cash {amount}"
        case Card(amount, last4):
            return f"card *{last4} {amount}"
        case _:
            assert_never(p)

print(describe(Card(5, "1234")))
```

```sh
python3 payment.py
mypy payment.py
```

```text
$ python3 payment.py
card *1234 5
$ mypy payment.py
payment.py:31: error: Argument 1 to "assert_never" has incompatible type "Crypto"; expected "Never"  [arg-type]
Found 1 error in 1 file (checked 1 source file)
↩ код виходу: 1
```

Забули `Crypto` — перевірник каже про це **до** запуску.

## Ключовий приклад: стан замовлення

**Спосіб 1 — прапорці** `is_paid`, `is_sent`, `is_cancelled`. Вісім поєднань, більшість безглузді: надіслане, але не оплачене.

**Спосіб 2 — рядок** `status = "payed"`. Помилку в слові ніхто не помітить.

**Спосіб 3 — `Enum` із таблицею дозволених переходів.** Неможливе неможливо записати.

```python
from dataclasses import dataclass
from enum import Enum

class State(Enum):
    NEW = "new"
    PAID = "paid"
    SENT = "sent"
    CANCELLED = "cancelled"

ALLOWED = {
    State.NEW: {State.PAID, State.CANCELLED},
    State.PAID: {State.SENT, State.CANCELLED},
}

@dataclass
class Order:
    state: State = State.NEW

    def move(self, to: State) -> None:
        if to not in ALLOWED.get(self.state, set()):
            raise ValueError(f"{self.state.name} -> {to.name} is not allowed")
        self.state = to

o = Order()
o.move(State.PAID)
o.move(State.SENT)
print(o)
o.move(State.CANCELLED)
```

```text
▶ Order(state=<State.SENT: 'sent'>)
💥 рядок 24: ValueError: SENT -> CANCELLED is not allowed
```

**Урок:** добра модель робить неправильний стан **невимовним**, а не лише перевіряє його.

## Кілька способів зрозуміти

- **Бланк.** Dataclass — бланк із підписаними полями, друкарня зробить решту.
- **Світлофор.** Enum: рівно три значення, «бузкового» немає.
- **Форма й вміст.** `frozen` — ламінований бланк: хочете змінити — візьміть новий (`replace`).

## Передбачте

1. Поле без значення після поля зі значенням?

*Міркування:* `TypeError: non-default argument … follows default argument`, як у функції. Рятує `kw_only=True`.

2. `@dataclass class A: x = 5`, `A(1)`?

*Міркування:* помилка: без анотації `x` не поле, `__init__` без параметрів.

3. У `Enum` два члени з однаковим значенням?

*Міркування:* другий — псевдонім першого, в обході його немає. Заборонити — `@enum.unique`.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Забути анотацію | поле спільне й не в `__init__` | `x: int` |
| Чекати перевірки типів | `Point("a")` проходить | Pydantic або `__post_init__` |
| `asdict` у гарячому циклі | глибоке копіювання | `vars(obj)` або свої поля |
| `status == Status.PAID.value` упереміш | плутанина | перетворити раз на вході |
| Dataclass із десятком методів | це вже звичайний клас | подумати про межі |

## Шпаргалка

- `@dataclass(frozen=True, slots=True)`.
- `field(default_factory=list)`, `__post_init__`, `replace`, `asdict`.
- `Enum(value)`, `Enum[name]`, `StrEnum`, `Flag`.
- `A | B | C` + `match` + `assert_never`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що надрукує програма?

```python
from dataclasses import dataclass


@dataclass(order=True)
class V:
    major: int
    minor: int


print(max(V(1, 9), V(1, 10), V(0, 99)), V(1, 2) == (1, 2))
```

### Рівень 2. Знайти

**2.** `Color.RED` зберегли в JSON через `json.dumps({"c": Color.RED})`. Для `Enum` і `StrEnum` що буде?

```python
import json
from enum import Enum, StrEnum


class A(StrEnum):
    RED = "red"


class B(Enum):
    RED = "red"


print(json.dumps({"c": A.RED}))
json.dumps({"c": B.RED})
```

### Рівень 3. Написати

**3.** Напишіть `from_dict(cls, data)`: створити dataclass зі словника, рекурсивно для вкладених, з помилкою на зайві ключі.

**4.** Напишіть найпростіший `@dataclass` самі: `__init__`, `__repr__`, `__eq__` за анотаціями.

### Рівень 4. Глибше

**5.** Чому `frozen=True` сповільнює створення об'єкта?

**6.** Чому `eq=True` без `frozen` робить об'єкт нехешованим?

### Відповіді

1. `V(major=1, minor=10) False`. Порівняння — як у кортежів полів, але з кортежем dataclass не рівний.

2. Результат:

   ```text
   ▶ {"c": "red"}
   💥 рядок 14: TypeError: Object of type B is not JSON serializable
   ```

   `StrEnum` — справжній рядок. Для звичайного дайте `.value`.

3. Один з розв'язків:

   ```python
   from dataclasses import dataclass, fields, is_dataclass
   from typing import get_type_hints

   def from_dict(cls, data):
       hints = get_type_hints(cls)
       unknown = data.keys() - {f.name for f in fields(cls)}
       if unknown:
           raise ValueError(f"unknown keys for {cls.__name__}: {sorted(unknown)}")
       return cls(**{k: from_dict(hints[k], v) if is_dataclass(hints[k]) else v for k, v in data.items()})

   @dataclass
   class City:
       name: str

   @dataclass
   class User:
       name: str
       city: City

   print(from_dict(User, {"name": "Ann", "city": {"name": "Lviv"}}))
   from_dict(User, {"name": "Ann", "age": 5})
   ```

   ```text
   ▶ User(name='Ann', city=City(name='Lviv'))
   💥 рядок 9: ValueError: unknown keys for User: ['age']
   ```

4. Один з розв'язків:

   ```python
   from annotationlib import get_annotations

   def data(cls):
       names = tuple(get_annotations(cls))

       def __init__(self, *args, **kwargs):
           values = dict(zip(names, args)) | kwargs
           for name in names:
               if name not in values and not hasattr(cls, name):
                   raise TypeError(f"missing {name}")
               setattr(self, name, values.get(name, getattr(cls, name, None)))

       def __repr__(self):
           return f"{cls.__name__}({', '.join(f'{n}={getattr(self, n)!r}' for n in names)})"

       def __eq__(self, other):
           if type(self) is not type(other):
               return NotImplemented
           return all(getattr(self, n) == getattr(other, n) for n in names)

       cls.__init__, cls.__repr__, cls.__eq__ = __init__, __repr__, __eq__
       return cls

   @data
   class P:
       x: int
       y: int = 0

   print(P(1), P(1, y=2), P(1) == P(1, 0))
   P()
   ```

   ```text
   ▶ P(x=1, y=0) P(x=1, y=2) True
   💥 рядок 11: TypeError: missing x
   ```
   Справжній робить інакше: складає **текст** функції й виконує його раз, тому створення об'єктів швидке, як із ручним `__init__`.

5. Звичайне `self.x = x` заборонено, тож згенерований `__init__` кличе `object.__setattr__` на кожне поле. Помітно лише за мільйонів об'єктів.

6. Рівність залежить від полів, а поля можуть змінитися: об'єкт загубився б у множині. Dataclass ставить `__hash__ = None`.
