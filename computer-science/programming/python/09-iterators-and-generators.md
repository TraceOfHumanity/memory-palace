# Python: ітератори й генератори

`for` нічого не знає про списки. Він знає два слова: «дай ітератор» і «дай наступне». Тому однаково йде по файлу, базі даних чи нескінченному ряду. Генератор — найкоротший спосіб зробити таке джерело самому, і саме він дає обробляти гігабайти в кілобайтах пам'яті.

Пов'язані нотатки: [05-control-flow-and-match.md](05-control-flow-and-match.md), [08-python-functions.md](08-python-functions.md), [20-python-standard-library.md](20-python-standard-library.md), [28-asyncio.md](28-asyncio.md), [[Python — зміст]].

---

## 1. Протокол

```python
it = iter([10, 20])
next(it), next(it)
next(it)
next(it, "empty")
iter(it) is it
```

```text
▶ (10, 20)
✗ StopIteration
▶ 'empty'
▶ True
```

- **Ітерований** об'єкт має `__iter__` і дає ітератор: список, рядок, словник.
- **Ітератор** має `__next__`, пам'ятає місце й одноразовий. Кінець — `StopIteration`.

`for x in xs` — це:

```python
xs = "ab"
it = iter(xs)
while True:
    try:
        x = next(it)
    except StopIteration:
        break
    print(x)
```

```text
▶ a
▶ b
```

## 2. Генератор

```python
def countdown(n):
    print("start")
    while n:
        yield n
        n -= 1
    print("end")

g = countdown(2)
print(type(g).__name__)
print(next(g))
print(list(g))
print(list(g))
```

```text
▶ generator
▶ start
▶ 2
▶ end
▶ [1]
▶ []
```

Виклик нічого не виконує. `next` біжить до `yield`, віддає значення й **завмирає** разом з усіма локальними змінними. Другий `list(g)` порожній: генератор вичерпано.

## 3. Ліниві вирази

```python
squares = (n * n for n in range(10 ** 12))
next(squares), next(squares)
import sys
sys.getsizeof(squares) < 300
sum(n * n for n in range(1000))
```

```text
▶ (0, 1)
▶ True
▶ 332833500
```

Круглі дужки замість квадратних — і нічого не обчислюється наперед. Якщо вираз — єдиний аргумент, другі дужки зайві.

| | Список | Генератор |
|---|---|---|
| пам'ять | усі елементи | один |
| кілька проходів, `len`, індекс | так | ні |
| перше значення | коли готово все | відразу |

## 4. Конвеєр

```python
import io

log = io.StringIO("""GET /a 200 12
GET /b 500 90
POST /a 200 30
broken
GET /c 500 10
""")

def parse(lines):
    for line in lines:
        parts = line.split()
        if len(parts) == 4:
            yield {"path": parts[1], "status": int(parts[2]), "ms": int(parts[3])}

rows = parse(log)
errors = (r for r in rows if r["status"] >= 500)
print(sum(r["ms"] for r in errors))
```

```text
▶ 100
```

Кожен рядок проходить увесь шлях, перш ніж прочитано наступний. Файл на 50 ГБ займе стільки ж пам'яті, як на 50 байтів.

## 5. `yield from`

```python
def walk(tree):
    if tree:
        left, value, right = tree
        yield from walk(left)
        yield value
        yield from walk(right)

print(list(walk(((None, 1, None), 2, (None, 3, None)))))
```

```text
▶ [1, 2, 3]
```

Передає всі значення вкладеного генератора, а також `send` і винятки.

## 6. `itertools`

```python
from itertools import chain, islice, count, cycle, accumulate, pairwise, batched, groupby, product, combinations, permutations, takewhile, zip_longest
list(islice(count(5), 3)), list(islice(cycle("ab"), 5))
list(chain([1], (2, 3))), list(accumulate([1, 2, 3, 4]))
list(pairwise("abcd")), list(batched(range(5), 2))
list(product("ab", [1, 2])), list(combinations("abc", 2)), len(list(permutations("abc")))
list(takewhile(lambda n: n < 3, count()))
[(k, len(list(g))) for k, g in groupby("aabbba")]
```

```text
▶ ([5, 6, 7], ['a', 'b', 'a', 'b', 'a'])
▶ ([1, 2, 3], [1, 3, 6, 10])
▶ ([('a', 'b'), ('b', 'c'), ('c', 'd')], [(0, 1), (2, 3), (4,)])
▶ ([('a', 1), ('a', 2), ('b', 1), ('b', 2)], [('a', 'b'), ('a', 'c'), ('b', 'c')], 6)
▶ [0, 1, 2]
▶ [('a', 2), ('b', 3), ('a', 1)]
```

`groupby` об'єднує лише **сусідів**: щоб отримати групи цілком, спершу відсортуйте за тим самим ключем. Групу треба прочитати до переходу до наступної.

## 7. Свій ітерований клас

```python
class Deck:
    def __init__(self, cards):
        self.cards = cards

    def __iter__(self):
        for card in self.cards:
            yield card.upper()

d = Deck(["ace", "king"])
print(list(d), list(d), "ACE" in d, max(d))
```

```text
▶ ['ACE', 'KING'] ['ACE', 'KING'] True KING
```

`__iter__` — генератор, тож кожен обхід починається спочатку. Помилка — зберігати місце в самому об'єкті: два вкладені цикли заважатимуть один одному.

## 8. `send`, `close`, `throw`

`yield` — ще й вираз: він повертає те, що надіслали.

```python
def average():
    total = count = 0
    mean = None
    while True:
        x = yield mean
        total += x
        count += 1
        mean = total / count

a = average()
next(a)
print(a.send(10), a.send(20), a.send(60))
a.close()
```

```text
▶ 10.0 15.0 30.0
```

Першим `next` генератор доводять до `yield`. На цій можливості колись побудували `asyncio`; у звичайному коді вона рідкісна. `close` кидає всередину `GeneratorExit`, тож `finally` і `with` спрацюють.

## Ключовий приклад: числа Фібоначчі, менші за мільйон і парні

**Спосіб 1 — список.** Треба вирішити наперед, скільки чисел рахувати.

**Спосіб 2 — клас з `__next__`.** Правильно, але десять рядків про стан.

**Спосіб 3 — нескінченний генератор і фільтри.** Джерело не знає про межу, споживач вирішує сам.

```python
from itertools import takewhile

class Fib:
    def __init__(self):
        self.a, self.b = 0, 1

    def __iter__(self):
        return self

    def __next__(self):
        self.a, self.b = self.b, self.a + self.b
        return self.a

def fib():
    a, b = 0, 1
    while True:
        a, b = b, a + b
        yield a

one = sum(n for n in takewhile(lambda n: n < 1_000_000, Fib()) if n % 2 == 0)
two = sum(n for n in takewhile(lambda n: n < 1_000_000, fib()) if n % 2 == 0)
print(one, two)
```

```text
▶ 1089154 1089154
```

**Урок:** генератор розділяє «як створювати» і «скільки потрібно».

## Кілька способів зрозуміти

- **Закладка.** `yield` — закладка в книжці: відклали, повернулися, читаємо далі.
- **Кран і відро.** Список — відро, наповнене наперед; генератор — кран.
- **Стрічка заводу.** Деталь проходить усі станції, і тільки тоді заходить наступна.

## Передбачте

1. `g = (x for x in [1, 2, 3]); 2 in g; list(g)`?

*Міркування:* `in` витратив 1 і 2; лишилося `[3]`.

2. `gen = (1 / x for x in [1, 0])` — чи впаде?

*Міркування:* ні. Помилка прийде на другому `next`, тобто далеко від місця, де написано вираз.

3. `return 5` у генераторі?

*Міркування:* закінчує його; 5 опиниться в `StopIteration.value`, і його поверне `yield from`.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Пройти генератор двічі | другий раз порожньо | список або створити знову |
| Повернути генератор із `with open(…)` | файл уже закрито | `with` усередині генератора |
| `len(gen)` | `TypeError` | `sum(1 for _ in gen)` |
| `groupby` без сортування | розірвані групи | `sorted` за тим самим ключем |
| Перевірка аргументів у генераторі | спрацює лише на першому `next` | окрема звичайна функція |

## Шпаргалка

- Ітерований → `iter` → ітератор → `next` → `StopIteration`.
- `yield` — завмерти, `yield from` — передати.
- `(… for …)` — ліниво.
- `itertools`: `chain`, `islice`, `batched`, `pairwise`, `groupby`, `product`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що з цього ітератор, а що лише ітероване: `range(3)`, `zip([1], [2])`, `"abc"`, `open(…)`, `{}`?

### Рівень 2. Прокрутіть у голові

**2.** У якому порядку надрукується?

```python
def source():
    for n in (1, 2):
        print("make", n)
        yield n


def double(items):
    for n in items:
        print("double", n)
        yield n * 2


for n in double(source()):
    print("use", n)
```

**3.** Чому результат неповний?

```python
a = iter([1, 2, 3, 4, 5, 6])
print(list(zip(a, a)))
b = iter([1, 2, 3])
print(list(zip(b, "x")), next(b))
```

### Рівень 3. Написати

**4.** Напишіть `window(xs, n)`: ковзні вікна для будь-якого ітерованого.

**5.** Напишіть `unique(xs)` ліниво, щоб працював і на нескінченному джерелі.

**6.** Просте число за простим: решето Ератосфена без межі.

### Рівень 4. Глибше

**7.** Функція читає файл і повертає генератор рядків, а користувач не дочитав його. Коли закриється файл?

**8.** Чому `StopIteration`, кинутий усередині генератора, стає `RuntimeError`?

### Відповіді

1. Ітератори — `zip` і файл: вони одноразові. `range`, рядок і словник можна обходити скільки завгодно.

2. Результат:

   ```text
   ▶ make 1
   ▶ double 1
   ▶ use 2
   ▶ make 2
   ▶ double 2
   ▶ use 4
   ```

   По одному елементу крізь увесь конвеєр, а не стадіями.

3. Результат:

   ```text
   ▶ [(1, 2), (3, 4), (5, 6)]
   ▶ [(1, 'x')] 3
   ```

   `zip(a, a)` бере з **одного** ітератора двічі — виходять пари. У другому рядку `zip` устиг узяти 2, побачив, що другий скінчився, і двійка загубилася.

4. Один з розв'язків:

   ```python
   from collections import deque

   def window(xs, n):
       w = deque(maxlen=n)
       for x in xs:
           w.append(x)
           if len(w) == n:
               yield tuple(w)

   print(list(window("abcde", 3)), list(window([1], 2)))
   ```

   ```text
   ▶ [('a', 'b', 'c'), ('b', 'c', 'd'), ('c', 'd', 'e')] []
   ```

5. Один з розв'язків:

   ```python
   from itertools import count, islice

   def unique(xs):
       seen = set()
       for x in xs:
           if x not in seen:
               seen.add(x)
               yield x

   print(list(islice(unique(n * n % 11 for n in count()), 6)))
   ```

   ```text
   ▶ [0, 1, 4, 9, 5, 3]
   ```

6. Один з розв'язків:

   ```python
   from itertools import count, islice

   def primes():
       known = {}
       for n in count(2):
           step = known.pop(n, None)
           if step is None:
               yield n
               known[n * n] = n
           else:
               following = n + step
               while following in known:
                   following += step
               known[following] = step

   print(list(islice(primes(), 12)))
   ```

   ```text
   ▶ [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37]
   ```
   Словник пам'ятає наступне складене число для кожного простого: решето рухається разом із нами.

7. Коли генератор знищать або викличуть `close`: тоді всередині спрацює `with`. У CPython це зазвичай відразу, в інших реалізаціях — колись. Надійно — `contextlib.closing(gen)`.

8. Раніше забутий `next()` на порожньому джерелі тихо завершував генератор, і дані губилися. PEP 479 зробив помилку гучною. Пишіть `next(it, default)` або ловіть.
