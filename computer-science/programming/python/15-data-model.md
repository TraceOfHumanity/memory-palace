# Python: модель даних

Чому `len(x)`, а не `x.len()`? Чому `+` працює для дат, шляхів і масивів? Бо вся мова стоїть на **спеціальних методах**: `len` питає `__len__`, `+` — `__add__`, `for` — `__iter__`. Дайте їх своєму класові — і він стане частиною мови.

Пов'язані нотатки: [14-python-classes.md](14-python-classes.md), [07-dicts-and-sets.md](07-dicts-and-sets.md), [09-iterators-and-generators.md](09-iterators-and-generators.md), [17-descriptors-and-metaclasses.md](17-descriptors-and-metaclasses.md), [[Python — зміст]].

---

## 1. Колода, що поводиться як список

```python
import random

class Deck:
    def __init__(self):
        self._cards = [r + s for s in "SHDC" for r in "A23"]

    def __len__(self):
        return len(self._cards)

    def __getitem__(self, i):
        return self._cards[i]

d = Deck()
print(len(d), d[0], d[-1], d[:2])
print("AS" in d, [c for c in d if c[0] == "A"])
print(random.Random(1).choice(d) in d, sorted(d)[:3], bool(d))
```

```text
▶ 12 AS 3C ['AS', '2S']
▶ True ['AS', 'AH', 'AD', 'AC']
▶ True ['2C', '2D', '2H'] True
```

Два методи — і маємо довжину, зрізи, `in`, `for`, `sorted`, `random.choice`. Їх ніхто не писав: вони зроблені для **протоколу**, а не для типу.

Спеціальні методи викликає мова. Самі пишіть `len(d)`, а не `d.__len__()`.

## 2. Показати себе

```python
class Money:
    def __init__(self, amount, currency):
        self.amount, self.currency = amount, currency

    def __repr__(self):
        return f"Money({self.amount!r}, {self.currency!r})"

    def __str__(self):
        return f"{self.amount:.2f} {self.currency}"

    def __format__(self, spec):
        return f"{self.amount:{spec or '.2f'}} {self.currency}"

m = Money(5, "UAH")
print(m, [m], f"{m:,.1f}", f"{m!r}")
```

```text
▶ 5.00 UAH [Money(5, 'UAH')] 5.0 UAH Money(5, 'UAH')
```

- `__repr__` — для програміста: однозначно, бажано так, щоб можна було вставити в код. **Пишіть завжди.**
- `__str__` — для людини. Немає — береться `__repr__`.

## 3. Рівність і хеш

```python
from functools import total_ordering

@total_ordering
class Version:
    def __init__(self, text):
        self.parts = tuple(int(p) for p in text.split("."))

    def __eq__(self, other):
        if not isinstance(other, Version):
            return NotImplemented
        return self.parts == other.parts

    def __lt__(self, other):
        if not isinstance(other, Version):
            return NotImplemented
        return self.parts < other.parts

    def __hash__(self):
        return hash(self.parts)

    def __repr__(self):
        return ".".join(map(str, self.parts))

v = [Version("1.10"), Version("1.9"), Version("1.9")]
print(sorted(v), len(set(v)), v[0] >= v[1], v[0] == "1.10")
```

```text
▶ [1.9, 1.9, 1.10] 2 True False
```

- Визначили `__eq__` без `__hash__` — об'єкт стає **нехешованим**. Це захист, а не помилка.
- Рівні → однаковий хеш. Хешуйте лише те, що не змінюється.
- Не вмієте порівняти — повертайте `NotImplemented`: Python спитає другий об'єкт, а як і той не знає, вирішить сам.

## 4. Арифметика

```python
class Vector:
    def __init__(self, *xs):
        self.xs = xs

    def __add__(self, other):
        if not isinstance(other, Vector):
            return NotImplemented
        return Vector(*(a + b for a, b in zip(self.xs, other.xs, strict=True)))

    def __mul__(self, k):
        return Vector(*(x * k for x in self.xs)) if isinstance(k, (int, float)) else NotImplemented

    __rmul__ = __mul__

    def __matmul__(self, other):
        return sum(a * b for a, b in zip(self.xs, other.xs, strict=True))

    def __neg__(self):
        return self * -1

    def __abs__(self):
        return (self @ self) ** 0.5

    def __repr__(self):
        return f"Vector{self.xs}"

a, b = Vector(3, 4), Vector(1, 0)
print(a + b, 2 * a, a * 2, a @ b, abs(a), -a)
a + 5
```

```text
▶ Vector(4, 4) Vector(6, 8) Vector(6, 8) 3 5.0 Vector(-3, -4)
💥 рядок 30: TypeError: unsupported operand type(s) for +: 'Vector' and 'int'
```

`2 * a`: `int.__mul__` повертає `NotImplemented`, і Python пробує `a.__rmul__(2)`. Оператор мусить повертати **новий** об'єкт. На місці змінює `__iadd__` (`+=`), і лише в змінюваних типів.

## 5. Контейнер

| Метод | Хто кличе |
|---|---|
| `__getitem__`, `__setitem__`, `__delitem__` | `x[k]`, `x[k] = v`, `del x[k]` |
| `__contains__` | `in` (без нього — перегляд через `__iter__`) |
| `__iter__`, `__reversed__` | `for`, `reversed` |
| `__len__`, `__bool__` | `len`, `if x` |
| `__missing__` | відсутній ключ у нащадків `dict` |

```python
class Grid:
    def __init__(self, w, h, fill="."):
        self.w, self.h, self._cells, self.fill = w, h, {}, fill

    def _check(self, key):
        x, y = key
        if not (0 <= x < self.w and 0 <= y < self.h):
            raise IndexError(f"{key} is outside {self.w}x{self.h}")
        return key

    def __getitem__(self, key):
        return self._cells.get(self._check(key), self.fill)

    def __setitem__(self, key, value):
        self._cells[self._check(key)] = value

    def __str__(self):
        return "\n".join("".join(self[x, y] for x in range(self.w)) for y in range(self.h))

g = Grid(4, 2)
g[1, 0] = "#"
g[3, 1] = "@"
print(g)
g[4, 0]
```

```text
▶ .#..
▶ ...@
💥 рядок 8: IndexError: (4, 0) is outside 4x2
```

`g[1, 0]` передає в метод **кортеж** `(1, 0)`.

## 6. Доступ до атрибутів

`__getattr__` кличуть, **лише коли звичайний пошук нічого не дав**; `__getattribute__` — завжди (майже ніколи не потрібен).

```python
class Record:
    def __init__(self, data):
        self._data = data

    def __getattr__(self, name):
        try:
            return self._data[name]
        except KeyError:
            raise AttributeError(f"no field {name!r}") from None

r = Record({"name": "Ann"})
print(r.name, getattr(r, "age", None), hasattr(r, "age"))
```

```text
▶ Ann None False
```

Кидати треба саме `AttributeError`: на ньому стоять `hasattr` і `getattr` із запасним значенням.

## 7. Викликати як функцію

```python
class Scale:
    def __init__(self, k):
        self.k = k

    def __call__(self, x):
        return x * self.k

double = Scale(2)
print(double(21), callable(double), list(map(double, [1, 2])))
```

```text
▶ 42 True [2, 4]
```

## 8. Створення й кінець

`__new__` **створює** об'єкт, `__init__` наповнює. Перший потрібен для нащадків незмінюваних типів:

```python
class Positive(int):
    def __new__(cls, value):
        if value <= 0:
            raise ValueError(f"{value} is not positive")
        return super().__new__(cls, value)

print(Positive(5) + 1, isinstance(Positive(5), int))
Positive(-1)
```

```text
▶ 6 True
💥 рядок 4: ValueError: -1 is not positive
```

`__del__` викликають, коли об'єкт знищено, а коли це — не обіцяно. Прибирання — через `with`.

## Ключовий приклад: проміжок часу `1:30`

Скласти два проміжки, порівняти, надрукувати.

**Спосіб 1 — рядки й функції.** `add_times("1:30", "0:45")`: розбір щоразу, `sorted` бреше на `"10:00" < "9:00"`.

**Спосіб 2 — кількість хвилин числом.** Додавання й порівняння задарма, але 90 — це хвилини чи гроші?

**Спосіб 3 — клас, що поводиться як число, але знає, хто він.**

```python
from functools import total_ordering

@total_ordering
class Span:
    def __init__(self, minutes):
        self.minutes = minutes

    @classmethod
    def parse(cls, text):
        h, m = text.split(":")
        return cls(int(h) * 60 + int(m))

    def __add__(self, other):
        return Span(self.minutes + other.minutes) if isinstance(other, Span) else NotImplemented

    def __radd__(self, other):
        return self if other == 0 else NotImplemented

    def __eq__(self, other):
        return self.minutes == other.minutes if isinstance(other, Span) else NotImplemented

    def __lt__(self, other):
        return self.minutes < other.minutes if isinstance(other, Span) else NotImplemented

    def __hash__(self):
        return hash(self.minutes)

    def __repr__(self):
        return "{}:{:02}".format(*divmod(self.minutes, 60))

spans = [Span.parse(t) for t in ["10:00", "9:00", "0:45"]]
print(sorted(spans), sum(spans), max(spans))
```

```text
▶ [0:45, 9:00, 10:00] 19:45 10:00
```

`__radd__` з нулем потрібен для `sum`: він починає з 0.

**Урок:** добрий тип забороняє безглузде (`Span + 5`) і робить природне коротким.

## Кілька способів зрозуміти

- **Розетка.** Протокол — форма отвору. Чия вилка підходить, той і працює.
- **Ввічливий співрозмовник.** `NotImplemented` — «не знаю, спитайте його».
- **Граматика.** Спеціальні методи дають словам вашого класу стати дієсловами мови.

## Передбачте

1. Клас має `__len__`, що повертає 0. Що дасть `if obj:`?

*Міркування:* хибне: без `__bool__` береться довжина. Тому «порожній» об'єкт може випадково пропасти в `if user:`.

2. `print(obj)` без жодного з методів?

*Міркування:* `<__main__.C object at 0x…>`: тип і адреса. Саме тому `__repr__` пишуть першим.

3. `a == b` визначено, `a != b` — ні. Що буде?

*Міркування:* працює: `!=` — заперечення `==`.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `raise NotImplementedError` в `__add__` | другий об'єкт не спитають | `return NotImplemented` |
| Оператор змінює `self` | `a + b` псує `a` | новий об'єкт |
| Хеш від змінюваного поля | об'єкт губиться в множині | незмінне або без хеша |
| `__str__` без `__repr__` | у списках видно адресу | спершу `__repr__` |
| `self.x` усередині `__getattr__` для відсутнього `x` | рекурсія | `self.__dict__` |

## Шпаргалка

- `__repr__` завжди; `__eq__` + `__hash__` разом.
- `__add__`/`__radd__`, `NotImplemented`.
- `__getitem__` + `__len__` = майже список.
- `__getattr__` — запасний, кидає `AttributeError`.
- `__call__`, `__enter__`/`__exit__`, `__iter__`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Який метод викличе: `x in c`, `c[1] = 2`, `del c[0]`, `x += 1`, `f"{x:>5}"`, `reversed(c)`?

### Рівень 2. Прокрутіть у голові

**2.** Що надрукує програма?

```python
class A:
    def __eq__(self, other):
        return True


a = A()
print(a == 1, 1 == a, a != 1, a in [2])
hash(a)
```

### Рівень 3. Написати

**3.** Словник, нечутливий до регістру ключів.

**4.** Многочлен: `p(2)`, `p + q`, `p * q`, гарний вивід.

### Рівень 4. Глибше

**5.** Чому `len(x)` шукає `__len__` у **класі**, а не в об'єкті?

**6.** `a < b < c` для ваших об'єктів: скільки викликів?

### Відповіді

1. `__contains__`, `__setitem__`, `__delitem__`, `__iadd__` (або `__add__`), `__format__`, `__reversed__` (або `__len__` + `__getitem__`).

2. Результат:

   ```text
   ▶ True True False True
   💥 рядок 8: TypeError: unhashable type: 'A'
   ```

   `1 == a`: `int` не знає такого, тож питають `a`. Хеша немає, бо є лише `__eq__`.

3. Один з розв'язків:

   ```python
   from collections.abc import MutableMapping

   class Headers(MutableMapping):
       def __init__(self, data=()):
           self._data = {}
           self.update(data)

       def __getitem__(self, key):
           return self._data[key.lower()][1]

       def __setitem__(self, key, value):
           self._data[key.lower()] = (key, value)

       def __delitem__(self, key):
           del self._data[key.lower()]

       def __iter__(self):
           return (original for original, _ in self._data.values())

       def __len__(self):
           return len(self._data)

   h = Headers({"Content-Type": "text/html"})
   h["CONTENT-TYPE"] = "text/plain"
   print(dict(h), "content-type" in h, h.get("x"), h.pop("Content-type"), len(h))
   ```

   ```text
   ▶ {'CONTENT-TYPE': 'text/plain'} True None text/plain 0
   ```
   П'ять методів — решту (`get`, `pop`, `update`, `in`, `items`) дає абстрактний клас. Успадковувати `dict` гірше: його вбудовані методи обходять ваші.

4. Один з розв'язків:

   ```python
   from itertools import zip_longest

   class Poly:
       def __init__(self, *c):
           self.c = c

       def __call__(self, x):
           result = 0
           for k in reversed(self.c):
               result = result * x + k
           return result

       def __add__(self, other):
           return Poly(*(a + b for a, b in zip_longest(self.c, other.c, fillvalue=0)))

       def __mul__(self, other):
           out = [0] * (len(self.c) + len(other.c) - 1)
           for i, a in enumerate(self.c):
               for j, b in enumerate(other.c):
                   out[i + j] += a * b
           return Poly(*out)

       def __repr__(self):
           return " + ".join(f"{k}x^{i}" if i else str(k) for i, k in enumerate(self.c) if k) or "0"

   p = Poly(1, 2)
   q = Poly(0, 1, 3)
   print(p, "|", p + q, "|", p * q, "|", (p * q)(2) == p(2) * q(2))
   ```

   ```text
   ▶ 1 + 2x^1 | 1 + 3x^1 + 3x^2 | 1x^1 + 5x^2 + 6x^3 | True
   ```

5. `x.__len__ = lambda: 5` не подіє. Так швидше (пропускається весь пошук атрибутів), і без цього `hash(int)` викликав би метод екземпляра замість методу типу.

6. Два: `a < b`, і, якщо істинне, `b < c`. Тому NumPy, де порівняння дає масив, з ланцюжком не працює: `and` питає істинність масиву.
