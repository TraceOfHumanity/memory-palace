# Python: винятки

У Python виняток — не катастрофа, а звичайний спосіб сказати «не вийшло». Навіть `for` закінчується винятком. Тому питання не «чи ловити», а «хто знає, що з цим робити».

Пов'язані нотатки: [12-files-and-context-managers.md](12-files-and-context-managers.md), [23-python-debugging-and-logging.md](23-python-debugging-and-logging.md), [28-asyncio.md](28-asyncio.md), [помилки в JS](../js/common/errors.md), [[Python — зміст]].

---

## 1. Повна форма

```python
def read_number(text):
    try:
        n = int(text)
    except ValueError as error:
        print("bad:", error)
        return None
    else:
        print("parsed")
        return n
    finally:
        print("done")

print(read_number("42"))
print(read_number("x"))
```

```text
▶ parsed
▶ done
▶ 42
▶ bad: invalid literal for int() with base 10: 'x'
▶ done
▶ None
```

- `try` — **лише** те, що може впасти. Коротко.
- `except` — конкретний тип.
- `else` — якщо не впало. Помилки звідси вже не ловляться цим `except`.
- `finally` — завжди, навіть після `return`.

## 2. Дерево

```text
BaseException
├── KeyboardInterrupt, SystemExit, GeneratorExit
└── Exception
    ├── ArithmeticError ── ZeroDivisionError
    ├── LookupError ── KeyError, IndexError
    ├── OSError ── FileNotFoundError, PermissionError, ConnectionError, TimeoutError
    ├── ValueError ── UnicodeDecodeError, JSONDecodeError
    ├── TypeError, AttributeError, NameError, RuntimeError, …
```

`except LookupError` зловить і `KeyError`, і `IndexError`. Порядок гілок важить: перша, що підійшла. Кілька типів — `except (KeyError, ValueError)`.

Голий `except:` ловить і Ctrl+C. Ніколи.

## 3. Кинути

```python
def withdraw(balance, amount):
    if amount <= 0:
        raise ValueError(f"amount must be positive, got {amount!r}")
    return balance - amount

withdraw(10, -5)
```

```text
💥 рядок 3: ValueError: amount must be positive, got -5
```

| Тип | Коли |
|---|---|
| `TypeError` | не той тип |
| `ValueError` | тип той, значення погане |
| `KeyError`, `IndexError` | немає такого |
| `RuntimeError` | не той стан, нічого точнішого |
| `NotImplementedError` | має реалізувати нащадок |

У повідомленні — **що очікували** й **що отримали**, через `!r`.

## 4. Свої типи

```python
class ShopError(Exception):
    """Base for all errors of this package."""

class OutOfStock(ShopError):
    def __init__(self, item, left):
        super().__init__(f"{item}: only {left} left")
        self.item, self.left = item, left

try:
    raise OutOfStock("tea", 2)
except ShopError as error:
    print(type(error).__name__, error, error.left)
```

```text
▶ OutOfStock tea: only 2 left 2
```

Один базовий клас на бібліотеку: користувач зможе зловити «все від вас» одним рядком. Дані — в атрибутах, а не лише в тексті.

## 5. Ланцюжок причин

```python
class ConfigError(Exception):
    pass

def read_port(text):
    try:
        return int(text)
    except ValueError as error:
        raise ConfigError("bad port in config") from error

read_port("80a")
```

```text
▶ (stderr) Traceback (most recent call last):
▶ (stderr)   File "/app/main.py", line 7, in read_port
▶ (stderr)     return int(text)
▶ (stderr) ValueError: invalid literal for int() with base 10: '80a'
▶ (stderr)
▶ (stderr) The above exception was the direct cause of the following exception:
▶ (stderr)
▶ (stderr) Traceback (most recent call last):
▶ (stderr)   File "/app/main.py", line 12, in <module>
▶ (stderr)     read_port("80a")
▶ (stderr)     ~~~~~~~~~^^^^^^^
▶ (stderr)   File "/app/main.py", line 9, in read_port
▶ (stderr)     raise ConfigError("bad port in config") from error
▶ (stderr) ConfigError: bad port in config
↩ код виходу 1
```

`from error` зберігає першопричину. Читайте слід **знизу**: останній рядок — що сталося, вище — де.

`from None` ховає внутрішню помилку, коли вона лише збиває з пантелику.

`add_note` дописує подробиці, не міняючи типу:

```python
try:
    try:
        int("x")
    except ValueError as error:
        error.add_note("line 12 of prices.csv")
        raise
except ValueError as error:
    print(error, error.__notes__)
```

```text
▶ invalid literal for int() with base 10: 'x' ['line 12 of prices.csv']
```

Голий `raise` кидає той самий виняток далі, зі старим слідом.

## 6. EAFP і LBYL

- **LBYL** — «спершу глянь»: `if key in d: use(d[key])`.
- **EAFP** — «легше перепросити»: `try: use(d[key]) except KeyError`.

Python схиляється до другого, особливо там, де стан може змінитися між перевіркою і дією (файли!). Але `try` не має ховати чужих помилок:

```python
prices = {"tea": "12"}

def total(name):
    try:
        return int(prices[name]) * discount
    except (KeyError, NameError):
        return 0

print(total("tea"))
```

```text
▶ 0
```

Ім'я `discount` забули визначити, а програма спокійно каже 0. Ловіть вузько й лише навколо однієї дії.

Ціна: `try` без помилки безкоштовний, а сам виняток коштує близько мікросекунди. У гарячому циклі, де «немає» — часта відповідь, краще `get`.

## 7. Групи винятків

Кілька задач одночасно — кілька помилок одночасно:

```python
def check(form):
    errors = []
    if not form.get("name"):
        errors.append(ValueError("name is empty"))
    if not isinstance(form.get("age"), int):
        errors.append(TypeError("age is not a number"))
    if errors:
        raise ExceptionGroup("bad form", errors)

try:
    check({"age": "x"})
except* ValueError as group:
    print("values:", [str(e) for e in group.exceptions])
except* TypeError as group:
    print("types:", [str(e) for e in group.exceptions])
```

```text
▶ values: ['name is empty']
▶ types: ['age is not a number']
```

`except*` ділить групу: кожна гілка бере своє, і виконуються **всі**, що підійшли. Так повідомляє про помилки `asyncio.TaskGroup`.

## 8. `finally` і `return`

```python
def f():
    try:
        return "try"
    finally:
        return "finally"

print(f())
```

```text
▶ finally
```

`return` у `finally` перекриває все, навіть виняток. З версії 3.14 це дає попередження. `finally` — лише для прибирання.

## Ключовий приклад: прочитати вік із запиту

Рядок від користувача; потрібне ціле 0–150.

**Спосіб 1 — повернути `None`.** Викликач забуде перевірити, і помилка спливе далеко.

**Спосіб 2 — виняток.** Забути не можна, код без помилки читається прямо.

**Спосіб 3 — пара (значення, помилка).** Помилка — звичайні дані. Добре, коли треба показати **всі** проблеми форми.

```python
def parse_age(text):
    try:
        age = int(text)
    except ValueError:
        raise ValueError(f"not a number: {text!r}") from None
    if not 0 <= age <= 150:
        raise ValueError(f"out of range: {age}")
    return age

def validated(text):
    try:
        return parse_age(text), None
    except ValueError as error:
        return None, str(error)

print([validated(t) for t in ["30", "x", "200"]])
```

```text
▶ [(30, None), (None, "not a number: 'x'"), (None, 'out of range: 200')]
```

**Урок:** усередині — винятки, на межі (форма, HTTP, командний рядок) — перетворення на відповідь користувачеві. Один раз, в одному місці.

## Кілька способів зрозуміти

- **Пожежна сигналізація.** Хто побачив дим, той її вмикає; гасить не він, а той, хто вміє.
- **Скарга вгору сходами.** Кожен поверх питає: «це до мене?» Ні — вище.
- **Слід із хлібних крихт.** Traceback — шлях від початку програми до місця помилки.

## Передбачте

1. `except Exception` вище за `except ValueError`. Що спрацює для `int("x")`?

*Міркування:* перша: `ValueError` — теж `Exception`. Друга недосяжна.

2. Виняток усередині `except`. Чи загубиться перший?

*Міркування:* ні: «During handling of the above exception, another exception occurred».

3. Після `except E as error:` звернутися до `error` нижче?

*Міркування:* `NameError`: ім'я видаляється наприкінці блоку, щоб не тримати весь слід у пам'яті.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `except: pass` | помилки зникають безслідно | тип і хоча б запис у журнал |
| Величезний `try` | ловить чуже | одна дія, решта в `else` |
| `raise Exception("…")` | не відрізнити | свій або точний тип |
| `raise error` замість `raise` | зайвий рядок сліду | голий `raise` |
| Перевіряти текст повідомлення | ламається від версії | тип і атрибути |
| `assert` для вводу користувача | зникає з `-O` | `raise ValueError` |

## Шпаргалка

- `try / except T as e / else / finally`.
- `raise New(…) from e`, `from None`, `add_note`.
- Базовий клас на пакет.
- `ExceptionGroup`, `except*`.
- Ловити там, де знають, що робити.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Який виняток: `[][0]`, `{}["a"]`, `None.x`, `"a" + 1`, `int("a")`, `open("nope")`?

```python
[][0]
{}["a"]
None.x
"a" + 1
int("a")
open("nope")
```

### Рівень 2. Прокрутіть у голові

**2.** Що надрукує програма?

```python
def f(n):
    try:
        print("try")
        10 / n
    except ZeroDivisionError:
        print("except")
        return "a"
    else:
        print("else")
        return "b"
    finally:
        print("finally")


print(f(0), f(1))
```

### Рівень 3. Написати

**3.** Напишіть `suppress` самі.

**4.** Розберіть CSV-рядки, зібравши всі помилки з номерами рядків.

**5.** Перетворіть винятки застосунку на HTTP-відповідь в одному місці.

### Рівень 4. Глибше

**6.** Чому `KeyboardInterrupt` не є `Exception`?

**7.** Як `try` може бути безкоштовним, якщо помилки не сталося?

### Відповіді

1. Результат:

   ```text
   ✗ IndexError: list index out of range
   ✗ KeyError: 'a'
   ✗ AttributeError: 'NoneType' object has no attribute 'x'
   ✗ TypeError: can only concatenate str (not "int") to str
   ✗ ValueError: invalid literal for int() with base 10: 'a'
   ✗ FileNotFoundError: [Errno 2] No such file or directory: 'nope'
   ```

   Останній — нащадок `OSError`, має атрибути `errno` і `filename`.

2. Результат:

   ```text
   ▶ try
   ▶ except
   ▶ finally
   ▶ try
   ▶ else
   ▶ finally
   ▶ a b
   ```

   `finally` виконується після обчислення `return`, але до повернення.

3. Один з розв'язків:

   ```python
   class suppress:
       def __init__(self, *types):
           self.types = types

       def __enter__(self):
           return self

       def __exit__(self, kind, error, trace):
           return kind is not None and issubclass(kind, self.types)

   with suppress(KeyError, IndexError):
       {}["a"]
   print("survived")
   with suppress(KeyError):
       int("x")
   ```

   ```text
   ▶ survived
   💥 рядок 16: ValueError: invalid literal for int() with base 10: 'x'
   ```
   Істинне значення з `__exit__` гасить виняток. Готовий — `contextlib.suppress`.

4. Один з розв'язків:

   ```python
   def parse(lines):
       good, errors = [], []
       for number, line in enumerate(lines, 1):
           try:
               name, price = line.split(",")
               good.append((name, float(price)))
           except ValueError as error:
               errors.append(f"line {number}: {error}")
       return good, errors

   good, errors = parse(["tea,3", "milk", "jam,x"])
   print(good)
   print(*errors, sep="\n")
   ```

   ```text
   ▶ [('tea', 3.0)]
   ▶ line 2: not enough values to unpack (expected 2, got 1)
   ▶ line 3: could not convert string to float: 'x'
   ```

5. Один з розв'язків:

   ```python
   import logging

   class AppError(Exception):
       status = 400

   class NotFound(AppError):
       status = 404

   def respond(handler, *args):
       try:
           return 200, handler(*args)
       except AppError as error:
           return error.status, str(error)
       except Exception:
           logging.exception("unexpected")
           return 500, "internal error"

   logging.disable()

   def find(users, name):
       if name not in users:
           raise NotFound(f"no user {name!r}")
       return users[name]

   print(respond(find, {"ann": 1}, "ann"), respond(find, {}, "bob"), respond(find, None, "x"))
   ```

   ```text
   ▶ (200, 1) (404, "no user 'bob'") (500, 'internal error')
   ```
   Несподіване — у журнал повністю, користувачеві — без подробиць.

6. Щоб `except Exception` не з'їдав Ctrl+C і вихід із програми. Те саме з `asyncio.CancelledError`: інакше скасувати задачу було б неможливо.

7. Байткод не має жодної інструкції «увійти в try». Окрема **таблиця винятків** каже: «якщо впало між адресами A і B, іди на C». Її читають лише за помилки.
