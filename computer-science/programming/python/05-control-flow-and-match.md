# Python: керування і `match`

У Python немає `for (i = 0; …)`: цикл завжди йде **по чомусь**. Ця одна відмінність змінює стиль: замість керувати лічильником, ви називаєте, що перебираєте. А `match` дає те, чого `switch` не вмів ніколи: розібрати форму даних.

Пов'язані нотатки: [02-objects-and-names.md](02-objects-and-names.md), [09-iterators-and-generators.md](09-iterators-and-generators.md), [18-dataclasses-and-enums.md](18-dataclasses-and-enums.md), [[Python — зміст]].

---

## 1. `if`

```python
def size(n):
    if n < 10:
        return "small"
    elif n < 100:
        return "medium"
    return "large"

print(size(5), size(50), size(500))
age = 20
print("adult" if age >= 18 else "child")
```

```text
▶ small medium large
▶ adult
```

Умовний вираз читається як речення: «дорослий, якщо…, інакше дитина». Порожнє перевіряйте прямо: `if items:`, а не `if len(items) > 0`.

Блоки **не створюють області видимості**: змінна, задана в `if` чи `for`, видима до кінця функції.

## 2. `for`

```python
for i in range(3):
    print(i, end=" ")
for i in range(10, 0, -3):
    print(i, end=" ")
print()

names = ["Ann", "Bob"]
ages = [30, 25]
for i, name in enumerate(names, start=1):
    print(i, name, end="; ")
for name, age in zip(names, ages, strict=True):
    print(name, age, end="; ")
print()
for key, value in {"a": 1, "b": 2}.items():
    print(key, value, end="; ")
print()
```

```text
▶ 0 1 2 10 7 4 1
▶ 1 Ann; 2 Bob; Ann 30; Bob 25;
▶ a 1; b 2;
```

- `range(a, b)` не включає `b`, чисел не зберігає: `range(10**12)` займає 48 байтів.
- Потрібен номер — `enumerate`. `for i in range(len(x))` — майже завжди зайве.
- Паралельно — `zip`. Він спиняється на коротшому; `strict=True` перетворює різну довжину на помилку.

## 3. `while`, `break`, `continue`, `else`

```python
def find(items, wanted):
    for i, x in enumerate(items):
        if x == wanted:
            print("found at", i)
            break
    else:
        print("not found")

find([5, 7, 9], 7)
find([5, 7, 9], 8)
```

```text
▶ found at 1
▶ not found
```

`else` біля циклу спрацьовує, коли `break` **не було**. Читайте як «якщо не перервали».

Морж `:=` присвоює всередині виразу:

```python
import io

stream = io.StringIO("abcdefgh")
while chunk := stream.read(3):
    print(chunk, end=" ")
print()
```

```text
▶ abc def gh
```

## 4. Не змінюйте те, по чому йдете

```python
items = [1, 2, 2, 3]
for x in items:
    if x == 2:
        items.remove(x)
print(items)

data = {"a": 1, "b": 2}
for k in data:
    if data[k] == 1:
        del data[k]
```

```text
▶ [1, 2, 3]
💥 рядок 8: RuntimeError: dictionary changed size during iteration
```

Список мовчки пропустив елемент: після видалення решта зсунулася. Словник чесно відмовився. Створіть новий: `[x for x in items if x != 2]`.

## 5. `match`

```python
def describe(x):
    match x:
        case 0:
            return "zero"
        case int() | float() if x < 0:
            return "negative"
        case int() | float():
            return "number"
        case "":
            return "empty text"
        case str(s):
            return f"text of {len(s)}"
        case []:
            return "empty list"
        case [only]:
            return f"one item {only!r}"
        case [first, *rest]:
            return f"starts with {first!r}, then {len(rest)}"
        case {"type": "circle", "r": r}:
            return f"circle {r}"
        case _:
            return "something else"

for value in [0, -2.5, 7, "", "hey", [], [1], [1, 2, 3], {"type": "circle", "r": 2, "x": 0}, None]:
    print(describe(value))
```

```text
▶ zero
▶ negative
▶ number
▶ empty text
▶ text of 3
▶ empty list
▶ one item 1
▶ starts with 1, then 2
▶ circle 2
▶ something else
```

Перевіряються по черзі, перший збіг виграє, «провалу» вниз немає. Що означають взірці:

| Взірець | Збігається з |
|---|---|
| `0`, `"a"`, `None` | саме цим значенням |
| `name` | **будь-чим**, і дає ім'я |
| `_` | будь-чим, без імені |
| `int()` | екземпляром класу |
| `[a, b]`, `[a, *rest]` | послідовністю (рядок не рахується) |
| `{"k": v}` | словником, де **є** цей ключ; зайві дозволені |
| `Point(x=0, y=y)` | об'єктом із такими атрибутами |
| `A \| B` | одним із |
| `… if умова` | ще й умова |

## 6. Пастка `match`

```python
RED = "red"

def paint(color):
    match color:
        case RED:
            return "it is red"

print(paint("green"))
```

```text
▶ it is red
```

`case RED` — не порівняння, а **нове ім'я**, якому підходить усе. Сталі вживайте з крапкою (`Color.RED`), тоді це порівняння.

## 7. Обробка дерева

`match` найкращий там, де дані мають форму: команди, події, дерева.

```python
from dataclasses import dataclass

@dataclass
class Num:
    value: float

@dataclass
class Op:
    sign: str
    left: object
    right: object

def simplify(e):
    match e:
        case Op(sign, left, right):
            match Op(sign, simplify(left), simplify(right)):
                case Op("+", Num(0), x) | Op("+", x, Num(0)):
                    return x
                case Op("*", Num(1), x) | Op("*", x, Num(1)):
                    return x
                case Op("*", Num(0), _) | Op("*", _, Num(0)):
                    return Num(0)
                case Op("+", Num(a), Num(b)):
                    return Num(a + b)
                case other:
                    return other
        case _:
            return e

print(simplify(Op("+", Op("*", "x", Num(1)), Op("*", "y", Num(0)))))
```

```text
▶ x
```

Правила алгебри записано майже так, як у підручнику.

## Ключовий приклад: команди текстової гри

`"go north"`, `"take red key"`, `"quit"`.

**Спосіб 1 — `if` із `split`.** Перевіряти довжину, потім слова. Легко забути перевірку й отримати `IndexError`.

**Спосіб 2 — словник функцій.** `COMMANDS[verb](args)`: додавати команди легко, але форму аргументів кожна перевіряє сама.

**Спосіб 3 — `match`.** Форма й перевірка в одному місці.

```python
def run(line):
    match line.split():
        case ["go", ("north" | "south") as direction]:
            return f"you walk {direction}"
        case ["go", other]:
            return f"no way {other}"
        case ["take", *words] if words:
            return f"you take the {' '.join(words)}"
        case ["quit" | "exit"]:
            return "bye"
        case _:
            return "what?"

for line in ["go north", "go up", "take red key", "take", "exit", ""]:
    print(run(line))
```

```text
▶ you walk north
▶ no way up
▶ you take the red key
▶ what?
▶ bye
▶ what?
```

**Урок:** коли питання «якої форми дані?» — `match`; «яке з відомих імен?» — словник; «правда чи ні?» — `if`.

## Кілька способів зрозуміти

- **Список справ.** `for` бере справу за справою; номер справи потрібен рідко.
- **Трафарети.** `match` прикладає трафарети по черзі: який ліг — крізь той і дивимося на частини.
- **«Інакше» циклу** — записка «обійшов усе, не знайшов».

## Передбачте

1. `for i in range(3): i = 10` — скільки обертів?

*Міркування:* три. Цикл щоразу чіпляє `i` до наступного значення, ваше присвоєння забуто.

2. `for x in []: pass`, а потім `print(x)`?

*Міркування:* `NameError`: жодного оберту, ім'я не створено.

3. `match "abc": case [a, b, c]:` — збіг?

*Міркування:* ні. Рядки навмисно не вважаються послідовностями у взірцях.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `for i in range(len(xs))` | шум, помилки на одиницю | `enumerate` |
| Видаляти під час обходу | пропуски | новий список |
| `case CONSTANT` | підходить усе | `case Color.RED` |
| `zip` різної довжини | мовчки обрізано | `strict=True` |
| `if x == 1 or 2` | завжди істинне | `if x in (1, 2)` |

## Шпаргалка

- `for x in …`, `enumerate`, `zip(strict=True)`, `reversed`, `sorted`.
- `else` циклу = `break` не було.
- `while chunk := read():`.
- `match`: значення, `[a, *rest]`, `{"k": v}`, `Class(x=…)`, `|`, `if`, `_`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Скільки чисел у `range(2, 20, 5)` і яке останнє?

```python
list(range(2, 20, 5)), len(range(2, 20, 5)), range(2, 20, 5)[-1]
```

**2.** Виправте `if color == "red" or "blue"`.

### Рівень 2. Прокрутіть у голові

**3.** Що надрукує програма?

```python
for n in range(2, 12):
    for d in range(2, n):
        if n % d == 0:
            break
    else:
        print(n, end=" ")
print()
```

### Рівень 3. Написати

**4.** Обійдіть вкладені списки будь-якої глибини через `match`.

**5.** Обробіть події JSON: `{"type": "click", "pos": [x, y]}`, `{"type": "key", "key": "a"}`; на решту — `None`.

**6.** Знайдіть найдовшу послідовність Коллаца для чисел до 1000.

### Рівень 4. Глибше

**7.** Чому в Python немає `do … while`, і чим його замінюють?

**8.** `match` швидший за ланцюжок `if`?

### Відповіді

1. `([2, 7, 12, 17], 4, 17)`. `range` вміє довжину, індекси й `in`, не створюючи списку.

2. `if color in ("red", "blue")`. Початковий вираз — `(color == "red") or "blue"`, а непорожній рядок істинний.

3. `2 3 5 7 11`. Прості числа: `else` спрацьовує, коли дільника не знайшли. Для 2 внутрішній цикл порожній, тож `break` теж не було.

4. Один з розв'язків:

   ```python
   def flat(x):
       match x:
           case []:
               return []
           case [head, *tail]:
               return flat(head) + flat(tail)
           case _:
               return [x]

   print(flat([1, [2, [3, []]], "ab"]))
   ```

   ```text
   ▶ [1, 2, 3, 'ab']
   ```

5. Один з розв'язків:

   ```python
   def handle(event):
       match event:
           case {"type": "click", "pos": [int(x), int(y)]}:
               return f"click {x},{y}"
           case {"type": "key", "key": str(k)} if len(k) == 1:
               return f"key {k}"

   print(handle({"type": "click", "pos": [3, 4], "time": 1}))
   print(handle({"type": "key", "key": "a"}), handle({"type": "click", "pos": "3"}))
   ```

   ```text
   ▶ click 3,4
   ▶ key a None
   ```
   Перевірка типів і діставання значень — в одному взірці.

6. Один з розв'язків:

   ```python
   def steps(n):
       count = 0
       while n != 1:
           n = n // 2 if n % 2 == 0 else 3 * n + 1
           count += 1
       return count

   best = max(range(1, 1001), key=steps)
   print(best, steps(best))
   ```

   ```text
   ▶ 871 178
   ```

7. `while True:` з `break` посередині. Він загальніший: вихід можна поставити там, де він потрібен, а не лише в кінці.

8. Ні, перевірки йдуть по черзі: таблиці переходів CPython не будує. Вибирають його за ясність. Для сотень сталих значень швидший словник.
