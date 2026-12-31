# Python: функції

Функція в Python — звичайний об'єкт із ім'ям, а її параметри гнучкіші, ніж у більшості мов. Гнучкість дає змогу писати виклики, що читаються без документації, — або плутанину. Тут і правила, і смак.

Пов'язані нотатки: [02-objects-and-names.md](02-objects-and-names.md), [10-decorators.md](10-decorators.md), [09-iterators-and-generators.md](09-iterators-and-generators.md), [замикання в JS](../js/common/closures.md), [[Python — зміст]].

---

## 1. Параметри

```python
def send(to, subject="hi", *files, urgent=False, **headers):
    print(to, subject, files, urgent, headers)

send("ann")
send("ann", "news", "a.pdf", "b.pdf", urgent=True, lang="uk")
send(subject="x", to="bob")
```

```text
▶ ann hi () False {}
▶ ann news ('a.pdf', 'b.pdf') True {'lang': 'uk'}
▶ bob x () False {}
```

| Запис | Що збирає |
|---|---|
| `a`, `b=1` | звичайні |
| `*args` | решту за позицією, кортежем |
| `c=…` після `*` | **лише за назвою** |
| `**kwargs` | решту названих, словником |

У виклику зірочки роблять навпаки — розпаковують: `f(*items, **options)`.

## 2. `/` і `*`

```python
def clip(value, /, low, high, *, strict=False):
    return max(low, min(high, value))

print(clip(15, 0, 10), clip(-1, high=5, low=0, strict=True))
clip(value=3, low=0, high=1)
```

```text
▶ 10 0
💥 рядок 6: TypeError: clip() got some positional-only arguments passed as keyword arguments: 'value'
```

- **До `/`** — лише за позицією: назву параметра можна змінити, нікого не зламавши.
- **Після `*`** — лише за назвою: `resize(img, True, False)` нічого не каже, `resize(img, keep=True, smooth=False)` — каже.

Логічні прапорці майже завжди варто ставити після `*`.

## 3. Повернення

Без `return` функція повертає `None`. Кілька значень — кортеж:

```python
def stats(xs):
    return min(xs), max(xs), sum(xs) / len(xs)

low, high, mean = stats([1, 2, 6])
high, mean
```

```text
▶ (6, 3.0)
```

Не повертайте то список, то `None`: поверніть порожній список, і викликач обійдеться без `if`.

## 4. Де шукають ім'я: LEGB

**L**ocal → **E**nclosing (зовнішня функція) → **G**lobal (модуль) → **B**uilt-in.

```python
x = "global"

def outer():
    x = "enclosing"

    def inner():
        return x

    return inner()

print(outer(), x, len("built-in"))
```

```text
▶ enclosing global 8
```

Чи змінна локальна, вирішує **компілятор**: якщо в тілі десь є присвоєння — локальна **всюди** в ньому.

```python
count = 0

def bump():
    print(count)
    count += 1

bump()
```

```text
💥 рядок 5: UnboundLocalError: cannot access local variable 'count' where it is not associated with a value
```

Рядок 5 упав, хоч присвоєння нижче. Змінити зовнішню змінну — `global count` або `nonlocal count` для зовнішньої функції. `global` краще уникати: передайте й поверніть.

## 5. Замикання

```python
def counter(start=0):
    n = start

    def step():
        nonlocal n
        n += 1
        return n

    return step

a, b = counter(), counter(10)
print(a(), a(), b())
print(a.__closure__[0].cell_contents)
```

```text
▶ 1 2 11
▶ 2
```

Замикання тримає **змінну**, а не значення. Звідси пастка циклу:

```python
[f() for f in [lambda: i for i in range(3)]]
[f() for f in [lambda i=i: i for i in range(3)]]
```

```text
▶ [2, 2, 2]
▶ [0, 1, 2]
```

Другий рядок ловить значення в параметр за замовчуванням: він обчислюється під час створення. У JavaScript `let` робить нову змінну на кожному оберті, у Python — ні.

## 6. Функції як дані

```python
import operator

OPS = {"+": operator.add, "-": operator.sub, "*": operator.mul, "max": max}

def calc(text):
    a, op, b = text.split()
    return OPS[op](float(a), float(b))

print(calc("3 * 4"), calc("2 max 7"))
print(list(map(str.upper, ["a", "b"])), sorted([-3, 1, 2], key=abs))
```

```text
▶ 12.0 7.0
▶ ['A', 'B'] [1, 2, -3]
```

`lambda` — функція з одного виразу, без назви. Коли хочеться присвоїти її імені, пишіть `def`: у слідах помилок буде назва.

`functools.partial` фіксує частину аргументів:

```python
from functools import partial
binary = partial(int, base=2)
binary("101")
```

```text
▶ 5
```

## 7. Рядок документації

```python
def area(width: float, height: float) -> float:
    """Return the area of a rectangle.

    Raises ValueError if a side is negative.
    """
    if width < 0 or height < 0:
        raise ValueError("side must not be negative")
    return width * height

print(area.__doc__.splitlines()[0], area.__name__, area.__annotations__["width"])
```

```text
▶ Return the area of a rectangle. area <class 'float'>
```

Перший рядок — наказ одним реченням: «Return…», а не «This function returns…». Його показують `help()` і редактори.

## 8. Рекурсія

Межа — близько 1000 вкладених викликів, хвостової оптимізації немає і не буде: творець мови цінує повні сліди помилок. Глибока рекурсія → явний стек.

```python
def depth(n):
    return 0 if n == 0 else 1 + depth(n - 1)

print(depth(500))
depth(5000)
```

```text
▶ 500
💥 рядок 2: RecursionError: maximum recursion depth exceeded
```

З `functools.cache` проста рекурсія стає динамічним програмуванням:

```python
from functools import cache

@cache
def paths(rows, cols):
    if rows == 1 or cols == 1:
        return 1
    return paths(rows - 1, cols) + paths(rows, cols - 1)

print(paths(18, 18), paths.cache_info().misses)
```

```text
▶ 2333606220 323
```

## Ключовий приклад: повторити невдалу дію

Викликати функцію до трьох разів, якщо вона кидає помилку.

**Спосіб 1 — цикл на місці.** Працює, але його доведеться копіювати.

**Спосіб 2 — функція, що приймає функцію.** `retry(fetch, url, times=3)`: `*args, **kwargs` передають аргументи далі.

**Спосіб 3 — функція, що повертає функцію.** `safe_fetch = retrying(fetch, 3)`, а далі викликати як звичайну. Це вже декоратор.

```python
def retry(f, *args, times=3, **kwargs):
    for attempt in range(1, times + 1):
        try:
            return f(*args, **kwargs)
        except ConnectionError as error:
            if attempt == times:
                raise
            print("attempt", attempt, "failed:", error)

def retrying(f, times=3):
    def wrapper(*args, **kwargs):
        return retry(f, *args, times=times, **kwargs)
    return wrapper

calls = []

def fetch(url, timeout=1):
    calls.append(url)
    if len(calls) % 3:
        raise ConnectionError("busy")
    return f"{url} ok in {timeout}"

print(retry(fetch, "a.com", timeout=5))
print(retrying(fetch)("b.com"))
```

```text
▶ attempt 1 failed: busy
▶ attempt 2 failed: busy
▶ a.com ok in 5
▶ attempt 1 failed: busy
▶ attempt 2 failed: busy
▶ b.com ok in 1
```

**Урок:** функція, що бере й повертає функції, відділяє **що робити** від **як повторювати**.

## Кілька способів зрозуміти

- **Анкета.** Обов'язкові поля, поля з типовою відповіддю, «додаткові відомості» (`*args`) і «інше: підпишіть» (`**kwargs`).
- **Матрьошка.** LEGB: дивимося в найменшій, потім у більшій.
- **Рюкзак.** Замикання несе з собою змінні місця, де народилося.

## Передбачте

1. `def f(a, b=2, *c): return a, b, c` і `f(1, *[5, 6, 7])`?

*Міркування:* `(1, 5, (6, 7))`: розпаковані йдуть за позицією, типове значення перекрито.

2. `print(max)` після `max = 5` у модулі?

*Міркування:* 5: глобальне перекрило вбудоване. `del max` поверне вбудоване.

3. `def f(): yield 1` — що дасть `f()`?

*Міркування:* не 1, а генератор: див. [09-iterators-and-generators.md](09-iterators-and-generators.md).

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Змінюване за замовчуванням | спільний стан | `None` |
| `f` замість `f()` | об'єкт функції, завжди істинний | дужки |
| Назвати змінну `list`, `id`, `type` | вбудоване зникло | інша назва |
| `UnboundLocalError` | присвоєння нижче | параметр або `nonlocal` |
| `f(True, False, None)` | незрозумілий виклик | параметри після `*` |

## Шпаргалка

- `def f(pos, /, both, *, named)`.
- `*args`, `**kwargs`: збирають у `def`, розпаковують у виклику.
- LEGB; `nonlocal` — зовнішня функція.
- `partial`, `cache`, `operator`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Які з викликів законні для `def f(a, /, b, *, c=0)`: `f(1, 2)`, `f(a=1, b=2)`, `f(1, b=2, c=3)`, `f(1, 2, 3)`?

**2.** Що покаже REPL?

```python
def f(*args, **kw):
    return args, kw

f(1, *"ab", x=1, **{"y": 2})
```

### Рівень 2. Прокрутіть у голові

**3.** Що надрукує програма?

```python
def outer():
    items = []

    def add(x):
        items.append(x)
        return items

    return add


f, g = outer(), outer()
f(1)
print(f(2), g(3))
```

### Рівень 3. Написати

**4.** Напишіть `compose(f, g, h)`, що дає `x → f(g(h(x)))`.

**5.** Напишіть `memoize` самі, без `functools`.

**6.** Обійдіть глибоке дерево без рекурсії.

### Рівень 4. Глибше

**7.** Чому локальні змінні швидші за глобальні?

**8.** `@cache` на методі тримає об'єкти в пам'яті. Чому?

### Відповіді

1. Перший і третій. `a` не можна назвати, `c` не можна дати за позицією.

2. `((1, 'a', 'b'), {'x': 1, 'y': 2})`. Рядок теж розпаковується, посимвольно.

3. `[1, 2] [3]`. `nonlocal` не потрібен: ім'я `items` не перечеплюється, лише змінюється об'єкт. Кожен `outer()` має свій список.

4. Один з розв'язків:

   ```python
   from functools import reduce

   def compose(*functions):
       return lambda x: reduce(lambda acc, f: f(acc), reversed(functions), x)

   slug = compose("-".join, str.split, str.lower)
   print(slug("Hello Big World"), compose()(5))
   ```

   ```text
   ▶ hello-big-world 5
   ```

5. Один з розв'язків:

   ```python
   def memoize(f):
       saved = {}

       def wrapper(*args):
           if args not in saved:
               saved[args] = f(*args)
           return saved[args]

       return wrapper

   @memoize
   def fib(n):
       return n if n < 2 else fib(n - 1) + fib(n - 2)

   print(fib(90))
   ```

   ```text
   ▶ 2880067194370816120
   ```
   Рекурсія всередині теж іде через обгортку, бо ім'я `fib` тепер указує на неї.

6. Один з розв'язків:

   ```python
   def total(tree):
       stack, result = [tree], 0
       while stack:
           node = stack.pop()
           if node:
               left, value, right = node
               result += value
               stack += [left, right]
       return result

   deep = None
   for n in range(100_000):
       deep = (deep, 1, None)
   print(total(deep))
   ```

   ```text
   ▶ 100000
   ```

7. Компілятор знає всі локальні наперед і кладе їх у масив за номером. Глобальна — пошук у словнику модуля, хоч і з кешем у байткоді.

8. `self` — частина ключа, тож кеш має посилання на кожен екземпляр. Для властивостей є `cached_property`: значення лежить у самому об'єкті.
