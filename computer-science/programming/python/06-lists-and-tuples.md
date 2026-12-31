# Python: списки й кортежі

Список — робоча конячка мови: масив, що росте. Кортеж схожий, але розповідає інше: «це **одна річ** із кількох частин». Тут — як ними користуватися, скільки коштує кожна дія і чому сортування в Python приємніше, ніж деінде.

Пов'язані нотатки: [02-objects-and-names.md](02-objects-and-names.md), [07-dicts-and-sets.md](07-dicts-and-sets.md), [09-iterators-and-generators.md](09-iterators-and-generators.md), [29-numpy.md](29-numpy.md), [[Python — зміст]].

---

## 1. Список

```python
a = [3, 1, 2]
a.append(5)
a.extend([8, 9])
a.insert(0, 7)
a
a.pop(), a.pop(0)
a.remove(1)
a, a.index(2), 5 in a
del a[0]
a
a.clear()
a
```

```text
▶ [7, 3, 1, 2, 5, 8, 9]
▶ (9, 7)
▶ ([3, 2, 5, 8], 1, True)
▶ [2, 5, 8]
▶ []
```

| Дія | Ціна | Чому |
|---|---|---|
| `a[i]`, `a[i] = x`, `len(a)` | O(1) | масив |
| `append`, `pop()` | O(1) у середньому | місце з запасом |
| `insert(0, x)`, `pop(0)` | O(n) | зсунути всіх |
| `x in a`, `index`, `remove` | O(n) | перегляд |
| `a[i:j]` | O(j − i) | копія |

Черга з обох кінців — `collections.deque`. Часті `in` — `set`.

## 2. Зрізи

```python
a = list(range(10))
a[2:5], a[-3:], a[::3], a[::-1]
a[2:5] = ["x"]
a
del a[::2]
a
a[:] = [0]
a
```

```text
▶ ([2, 3, 4], [7, 8, 9], [0, 3, 6, 9], [9, 8, 7, 6, 5, 4, 3, 2, 1, 0])
▶ [0, 1, 'x', 5, 6, 7, 8, 9]
▶ [1, 5, 7, 9]
▶ [0]
```

Зріз праворуч — **копія**. Зріз ліворуч — заміна шматка, навіть іншої довжини. `a[:] = …` міняє вміст, лишаючи той самий об'єкт: усі, хто його тримає, побачать нове.

## 3. Включення

```python
[x * x for x in range(6) if x % 2]
[(x, y) for x in "ab" for y in (1, 2)]
matrix = [[1, 2, 3], [4, 5, 6]]
[v for row in matrix for v in row]
[[row[i] for row in matrix] for i in range(3)]
[list(column) for column in zip(*matrix)]
```

```text
▶ [1, 9, 25]
▶ [('a', 1), ('a', 2), ('b', 1), ('b', 2)]
▶ [1, 2, 3, 4, 5, 6]
▶ [[1, 4], [2, 5], [3, 6]]
▶ [[1, 4], [2, 5], [3, 6]]
```

Порядок `for` — як у вкладених циклах, зліва направо. `if` наприкінці відбирає; `a if c else b` спереду — вибирає значення. Два `for` ще читаються, три — вже ні: пишіть цикл.

## 4. Сортування

```python
words = ["banana", "fig", "Zebra", "kiwi"]
sorted(words)
sorted(words, key=str.casefold)
sorted(words, key=len, reverse=True)
sorted(words, key=lambda w: (len(w), w))
people = [("Ann", 30), ("Bob", 25), ("Cat", 30)]
sorted(people, key=lambda p: (-p[1], p[0]))
```

```text
▶ ['Zebra', 'banana', 'fig', 'kiwi']
▶ ['banana', 'fig', 'kiwi', 'Zebra']
▶ ['banana', 'Zebra', 'kiwi', 'fig']
▶ ['fig', 'kiwi', 'Zebra', 'banana']
▶ [('Ann', 30), ('Cat', 30), ('Bob', 25)]
```

- `sorted(x)` — новий список, `x.sort()` — на місці, повертає `None`.
- `key` викликається **раз** на елемент. Кілька критеріїв — кортеж.
- Сортування **стійке**: рівні зберігають порядок. Тож для змішаних напрямків можна сортувати двічі: спершу за другорядним, потім за головним.
- Алгоритм — Timsort, O(n log n); на майже впорядкованих даних — близько O(n).

`min`, `max` теж приймають `key` і `default`:

```python
max(["aa", "b", "cccc"], key=len)
min([], default=0)
```

```text
▶ 'cccc'
▶ 0
```

## 5. Кортеж

```python
point = (3, 4)
x, y = point
x
single = (5,)
type((5)), type(single)
(1, 2) < (1, 3), (1, 2) + (3,)
{(0, 0): "start"}[0, 0]
```

```text
▶ 3
▶ (<class 'int'>, <class 'tuple'>)
▶ (True, (1, 2, 3))
▶ 'start'
```

Кортеж роблять **коми**, а не дужки. Порівнюються поелементно, зліва направо — тому кортежі так зручні як ключ сортування.

Коли що:

- **список** — багато однакових за змістом, кількість довільна: `prices`;
- **кортеж** — фіксована форма, кожне місце має своє значення: `(name, age)`.

Коли місць більше за два-три, дайте їм імена:

```python
from typing import NamedTuple

class City(NamedTuple):
    name: str
    lat: float
    lon: float = 0.0

c = City("Lviv", 49.84, 24.03)
print(c.name, c[1], c)
name, *coords = c
print(coords, c._replace(name="Kyiv"))
```

```text
▶ Lviv 49.84 City(name='Lviv', lat=49.84, lon=24.03)
▶ [49.84, 24.03] City(name='Kyiv', lat=49.84, lon=24.03)
```

## 6. `any`, `all`, `sum`, `zip`

```python
nums = [4, 8, 15]
all(n > 3 for n in nums), any(n > 100 for n in nums)
all([]), any([])
list(zip("abc", [1, 2, 3]))
sum([[1], [2]], [])
```

```text
▶ (True, False)
▶ (True, False)
▶ [('a', 1), ('b', 2), ('c', 3)]
▶ [1, 2]
```

`all([])` — `True`: немає жодного, хто порушує. `any` і `all` спиняються, щойно відповідь відома.

Останній рядок працює, але за O(n²): кожне додавання копіює все. Сплющуйте через `itertools.chain.from_iterable`.

## 7. Двійковий пошук

```python
import bisect
scores = [55, 60, 72, 90]
bisect.bisect_left(scores, 72), bisect.bisect_right(scores, 72)
bisect.insort(scores, 65)
scores
"FDCBA"[bisect.bisect([60, 70, 80, 90], 85)]
```

```text
▶ (2, 3)
▶ [55, 60, 65, 72, 90]
▶ 'B'
```

`bisect` знаходить місце у **впорядкованому** списку за O(log n). Останній рядок — вибір за межами без ланцюжка `if`.

## 8. Як він росте

```python
import sys

a, seen = [], []
for i in range(40):
    a.append(i)
    size = (sys.getsizeof(a) - 56) // 8
    if not seen or seen[-1] != size:
        seen.append(size)
print(seen)
```

```text
▶ [4, 8, 16, 24, 32, 40]
```

Список бере місце із запасом приблизно ⅛. Тому переїздів мало, і `append` у середньому сталий.

У комірках лежать **вказівники**, а не самі числа. Мільйон цілих — 8 МБ вказівників плюс самі об'єкти. Щільні числа — `array.array` або NumPy.

## Ключовий приклад: прибрати дублікати, зберігши порядок

**Спосіб 1 — `if x not in result`.** Просто, але O(n²): перегляд на кожному кроці.

**Спосіб 2 — множина побачених.** O(n), порядок збережено.

**Спосіб 3 — `dict.fromkeys`.** Словник пам'ятає порядок і не має дублікатів.

```python
import time

data = [i % 5000 for i in range(20000)]

def slow(xs):
    out = []
    for x in xs:
        if x not in out:
            out.append(x)
    return out

def fast(xs):
    seen, out = set(), []
    for x in xs:
        if x not in seen:
            seen.add(x)
            out.append(x)
    return out

def took(f):
    t = time.perf_counter()
    result = f(data)
    return time.perf_counter() - t, result

ts, a = took(slow)
tf, b = took(fast)
tk, c = took(lambda xs: list(dict.fromkeys(xs)))
print(a == b == c, "set 20x faster:", ts > 20 * tf, "dict 20x faster:", ts > 20 * tk)
```

```text
▶ True set 20x faster: True dict 20x faster: True
```

**Урок:** `in` для списку всередині циклу — прихований другий цикл.

## Кілька способів зрозуміти

- **Полиця з номерками.** Список — полиця, де на кожному місці лежить квиток на річ, а не сама річ.
- **Запис у анкеті.** Кортеж: перше поле — ім'я, друге — вік. Переставити не можна.
- **Черга в касу.** `pop(0)` — усі роблять крок уперед.

## Передбачте

1. `a = [1, 2, 3]; b = a; a = a + [4]; b`?

*Міркування:* `[1, 2, 3]`: `a + [4]` — новий список.

2. `sorted([3, "a"])`?

*Міркування:* `TypeError`: число з рядком не порівняти.

3. `(1, [2])` — чи можна ключем словника?

*Міркування:* ні: хеш кортежу потребує хешів частин, а список його не має.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `a = a.sort()` | `None` | `a.sort()` або `sorted(a)` |
| `a.append([1, 2])` замість `extend` | вкладений список | `extend` |
| `pop(0)` у циклі | O(n²) | `deque.popleft()` |
| `(5)` як кортеж | просто число | `(5,)` |
| Включення заради побічної дії | список із `None` | звичайний `for` |

## Шпаргалка

- `append`, `extend`, `pop`, `insert`, `a[i:j] = …`, `del a[i]`.
- `[f(x) for x in xs if c(x)]`.
- `sorted(xs, key=lambda p: (-p.age, p.name))`.
- Кортеж — запис; `NamedTuple` — запис з іменами.
- `bisect` для впорядкованого, `deque` для черги.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що покаже REPL?

```python
a = [1, 2, 3, 4, 5]
a[1:4][::-1]
a[-2:] + a[:-2]
[a[i:i + 2] for i in range(0, len(a), 2)]
```

### Рівень 2. Прокрутіть у голові

**2.** Що надрукує програма?

```python
rows = [("b", 2), ("a", 2), ("c", 1)]
rows.sort(key=lambda r: r[1])
print(rows)
rows.sort()
print(rows)
```

### Рівень 3. Написати

**3.** Поверніть матрицю на 90° за годинниковою стрілкою.

**4.** Злийте два впорядковані списки за O(n + m), не викликаючи `sorted`.

**5.** Знайдіть найбільшу суму k сусідніх елементів.

### Рівень 4. Глибше

**6.** Чому `key` кращий за функцію порівняння двох елементів?

**7.** Кортеж і список з тих самих трьох чисел: хто менший і чому?

```python
import sys
sys.getsizeof([1, 2, 3]) > sys.getsizeof((1, 2, 3))
```

### Відповіді

1. Результат:

   ```text
   ▶ [4, 3, 2]
   ▶ [4, 5, 1, 2, 3]
   ▶ [[1, 2], [3, 4], [5]]
   ```

   Обернений шматок, циклічний зсув, поділ на частини по два.

2. Результат:

   ```text
   ▶ [('c', 1), ('b', 2), ('a', 2)]
   ▶ [('a', 2), ('b', 2), ('c', 1)]
   ```

   Перше сортування стійке: `b` лишилося перед `a`. Друге порівнює кортежі цілком.

3. Один з розв'язків:

   ```python
   def rotate(m):
       return [list(row) for row in zip(*m[::-1])]

   print(rotate([[1, 2, 3], [4, 5, 6]]))
   ```

   ```text
   ▶ [[4, 1], [5, 2], [6, 3]]
   ```
   Перевернули рядки, а тоді рядки стали стовпцями.

4. Один з розв'язків:

   ```python
   def merge(a, b):
       out, i, j = [], 0, 0
       while i < len(a) and j < len(b):
           if a[i] <= b[j]:
               out.append(a[i])
               i += 1
           else:
               out.append(b[j])
               j += 1
       return out + a[i:] + b[j:]

   print(merge([1, 4, 9], [2, 4, 5, 10]))
   ```

   ```text
   ▶ [1, 2, 4, 4, 5, 9, 10]
   ```
   Готове — `heapq.merge`, воно ще й ліниве.

5. Один з розв'язків:

   ```python
   def best_window(xs, k):
       current = best = sum(xs[:k])
       for new, old in zip(xs[k:], xs):
           current += new - old
           best = max(best, current)
       return best

   print(best_window([2, 1, 5, 1, 3, 2], 3))
   ```

   ```text
   ▶ 9
   ```
   `zip` спиняється на коротшому, тож `old` саме відстає на k.

6. Його кличуть n разів, а порівняння — n log n. До того ж помилитися (зробити порядок несумісним) важче. Якщо правило справді попарне, є `functools.cmp_to_key`.

7. `True`. Кортеж зберігає вказівники просто в собі, а список — окремий масив, щоб міг переїхати, і запас. Крім того, сталий кортеж компілятор створює раз.
