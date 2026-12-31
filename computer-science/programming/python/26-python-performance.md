# Python: швидкодія

Python у десятки разів повільніший за C — на **елементарних** діях. Тому секрет швидкого Python простий: робити їх менше. Кращий алгоритм, потім вбудовані функції, потім NumPy, і лише тоді — дрібниці. А до всього — виміряти.

Пов'язані нотатки: [25-cpython-internals.md](25-cpython-internals.md), [29-numpy.md](29-numpy.md), [27-threads-and-processes.md](27-threads-and-processes.md), [07-dicts-and-sets.md](07-dicts-and-sets.md), [[Python — зміст]].

---

## 1. Порядок дій

1. **Чи справді повільно?** Скільки зараз і скільки треба.
2. **Де?** Профілювальник, а не здогад.
3. **Алгоритм і структура даних.** Тут виграють у тисячі разів.
4. **Менше роботи**: кеш, не читати зайвого, пакетні запити.
5. **Вбудоване замість циклу**, NumPy.
6. **Кілька ядер** або інша мова для гарячого місця.
7. Поміряти знову й лишити тест.

## 2. Поміряти мале

```bash
python3 -m timeit -s "xs = list(range(1000))" "sum(xs)"
```

```python
import timeit

data = list(range(10_000))
as_set = set(data)
slow = min(timeit.repeat(lambda: 9_999 in data, number=200, repeat=5))
fast = min(timeit.repeat(lambda: 9_999 in as_set, number=200, repeat=5))
print("set is over 50 times faster:", slow > 50 * fast)
```

```text
▶ set is over 50 times faster: True
```

Беріть **мінімум** із кількох повторів: решта — шум інших програм. Дані мають бути схожі на справжні, розміром теж.

## 3. Знайти гаряче місце

`slow.py`

```python
def is_known(name, names):
    return name in names

def unique(names):
    known = []
    for name in names:
        if not is_known(name, known):
            known.append(name)
    return known

def load():
    return [f"user{i % 3000}" for i in range(6000)]

print(len(unique(load())))
```

```sh
python3 -m cProfile -s tottime slow.py | grep -E "tottime|slow.py" | awk '{print $1, $NF}'
```

```text
ncalls filename:lineno(function)
6000 slow.py:1(is_known)
1 slow.py:5(unique)
1 slow.py:13(load)
1 slow.py:1(<module>)
```

- `tottime` — у самій функції, `cumtime` — разом із викликаними.
- `cProfile` сам сповільнює, особливо дрібні виклики.
- `py-spy top --pid PID` дивиться ззовні, на живому сервері; у 3.15 такий вибірковий профілювальник є і в самій бібліотеці.
- Пам'ять — `tracemalloc`, `memray`.

## 4. Алгоритм

| Замість | Беріть | Було → стало |
|---|---|---|
| `x in list` у циклі | множину | O(n²) → O(n) |
| `list.pop(0)` | `deque` | O(n) → O(1) |
| сортувати щоразу після вставки | `heapq`, `bisect` | O(n log n) → O(log n) |
| рахувати те саме | `cache` | повтори → раз |
| `s = s + x` | `join` | O(n²) → O(n) |

```python
import time

def timed(f, *args):
    start = time.perf_counter()
    result = f(*args)
    return time.perf_counter() - start, result

def pairs_slow(xs, ys):
    return sum(1 for x in xs if x in ys)

def pairs_fast(xs, ys):
    return len(set(xs) & set(ys))

xs, ys = list(range(0, 8000, 2)), list(range(0, 8000, 3))
(a, r1), (b, r2) = timed(pairs_slow, xs, ys), timed(pairs_fast, xs, ys)
print(r1 == r2, "over 20 times faster:", a > 20 * b)
```

```text
▶ True over 20 times faster: True
```

## 5. Віддати роботу C

Вбудовані функції — готові цикли на C:

```python
import timeit

xs = list(range(20_000))

def loop():
    total = 0
    for x in xs:
        total += x
    return total

a = min(timeit.repeat(loop, number=20, repeat=5))
b = min(timeit.repeat(lambda: sum(xs), number=20, repeat=5))
print(loop() == sum(xs), "sum wins:", a > 2 * b)
```

```text
▶ True sum wins: True
```

`sum`, `max`, `any`, `sorted`, `str.join`, `str.translate`, `Counter`, `re` — усі з цього роду. Числові масиви — NumPy: ще в десятки разів.

## 6. Дрібниці, коли вже гаряче

- винести сталу частину з циклу;
- локальна змінна замість `self.x.y` у внутрішньому циклі;
- генератор замість списку, якщо потрібен лише один прохід;
- `__slots__` для мільйонів об'єктів;
- виняток у циклі дорожчий за `get`, якщо «немає» трапляється часто.

Усе це дає десятки відсотків, а не рази. Перевіряйте на своїй версії: старі поради з інтернету часто вже неправда.

## 7. Чекання — не обчислення

Програма повільна, а процесор вільний? Вона **чекає**: мережу, диск, базу. Тут не допоможе ні NumPy, ні Rust. Ліки: пакетні запити замість N окремих, `asyncio` або потоки, кеш.

## 8. Інші рушії

| Інструмент | Коли |
|---|---|
| NumPy, Polars | таблиці й масиви |
| Numba | числовий цикл, який не лягає на NumPy: `@njit` |
| Cython, PyO3 (Rust) | бібліотека, яку покличуть мільйони разів |
| PyPy | довгий чистий Python без важких розширень |
| `multiprocessing` | кілька ядер |

## Ключовий приклад: кількість пар із заданою різницею

У списку з n чисел — скільки пар відрізняється рівно на k?

**Спосіб 1 — два цикли.** O(n²).

**Спосіб 2 — той самий алгоритм, але «оптимізований»:** `sum` із генератором, локальні змінні. У півтора раза швидше — і все ще O(n²).

**Спосіб 3 — `Counter`.** Для кожного `x` питаємо, скільки разів трапилося `x + k`. O(n).

```python
import time
from collections import Counter

def one(xs, k):
    count = 0
    for i in range(len(xs)):
        for j in range(len(xs)):
            if xs[j] - xs[i] == k:
                count += 1
    return count

def two(xs, k):
    return sum(ys.count(x + k) for ys in [xs] for x in xs)

def three(xs, k):
    c = Counter(xs)
    return sum(n * c[x + k] for x, n in c.items())

xs = [i * 7919 % 1009 for i in range(2000)]
times = []
for f in (one, two, three):
    start = time.perf_counter()
    result = f(xs, 5)
    times.append(time.perf_counter() - start)
    print(f.__name__, result)
print("C loop helps:", times[1] < times[0], "| algorithm wins:", times[2] * 100 < times[0])
```

```text
▶ one 3944
▶ two 3944
▶ three 3944
▶ C loop helps: True | algorithm wins: True
```

**Урок:** спершу — менше кроків, потім — швидші кроки.

## Кілька способів зрозуміти

- **Доставка.** Не купуйте швидшу машину, якщо можна не їхати тричі.
- **Закон Амдала.** Частина, що займає 10 % часу, навіть нескінченно прискорена, дасть лише 10 %.
- **Начальник і бригада.** Python керує, C носить цеглу. Погано, коли начальник носить сам.

## Передбачте

1. Прискорили вдвічі функцію, на яку йде 40 % часу. Скільки виграла програма?

*Міркування:* 1 / (0.6 + 0.2) = 1.25 раза.

2. Список чи генератор швидший для `sum`?

*Міркування:* майже однаково, список часто трохи швидший, але займає пам'ять.

3. `x in range(10**9)`?

*Міркування:* миттєво: `range` обчислює, а не шукає.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Оптимізувати без вимірювання | не те місце | профіль |
| Міряти `time.time()` раз | шум | `timeit`, мінімум |
| Міряти на 10 елементах | O(n²) не видно | справжній розмір |
| `@cache` на все | пам'ять росте | `lru_cache(maxsize=…)` |
| Читабельність за 3 % | дорожче потім | лише в доведено гарячому |

## Шпаргалка

- `python3 -m timeit`, `cProfile -s tottime`, `py-spy`, `tracemalloc`.
- Алгоритм → менше роботи → вбудоване → NumPy → ядра → інша мова.
- `perf_counter`, мінімум із повторів.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Оцініть складність: `for x in a: if x in b: …`, де `b` — список; а якщо множина?

### Рівень 2. Знайти

**2.** Що тут повільно?

```python
def report(users, orders):
    lines = ""
    for u in users:
        mine = [o for o in orders if o.user == u.id]
        lines += f"{u.name}: {len(mine)}\n"
    return lines
```

### Рівень 3. Написати

**3.** Найдовша послідовність поспіль чисел у несортованому списку за O(n).

**4.** Префіксні суми: багато запитів «сума з i по j».

**5.** Напишіть декоратор-лічильник, що показує, скільки разів викликано функцію і сумарний час.

### Рівень 4. Глибше

**6.** Чому `min`, а не середнє з повторів `timeit`?

**7.** Програма обробляє файл 8 годин. З чого почати?

### Відповіді

1. O(n·m) і O(n + m), разом зі створенням множини.

2. Для кожного користувача переглядаються всі замовлення: O(n·m). Порахуйте раз: `counts = Counter(o.user for o in orders)`, а далі `counts[u.id]`. І `join` замість `+=`.

3. Один з розв'язків:

   ```python
   def longest_run(xs):
       numbers, best = set(xs), 0
       for x in numbers:
           if x - 1 not in numbers:
               end = x
               while end in numbers:
                   end += 1
               best = max(best, end - x)
       return best

   print(longest_run([100, 4, 200, 1, 3, 2]), longest_run(range(200_000, 0, -1)), longest_run([]))
   ```

   ```text
   ▶ 4 200000 0
   ```
   Ланцюжок рахуємо лише з початку, тож кожне число відвідано двічі.

4. Один з розв'язків:

   ```python
   from itertools import accumulate

   class RangeSum:
       def __init__(self, xs):
           self.prefix = [0, *accumulate(xs)]

       def sum(self, i, j):
           return self.prefix[j] - self.prefix[i]

   r = RangeSum([3, 1, 4, 1, 5])
   print(r.sum(1, 4), r.sum(0, 5), r.sum(2, 2))
   ```

   ```text
   ▶ 6 14 0
   ```
   O(n) один раз, далі O(1) на запит.

5. Один з розв'язків:

   ```python
   import time
   from functools import wraps

   def profiled(f):
       @wraps(f)
       def wrapper(*args, **kwargs):
           start = time.perf_counter()
           try:
               return f(*args, **kwargs)
           finally:
               wrapper.calls += 1
               wrapper.seconds += time.perf_counter() - start
       wrapper.calls, wrapper.seconds = 0, 0.0
       return wrapper

   @profiled
   def work(n):
       return sum(range(n))

   for n in (10, 1000):
       work(n)
   print(work.calls, work.seconds > 0)
   ```

   ```text
   ▶ 2 True
   ```
   Для рекурсивної функції час вкладених викликів порахується кілька разів.

6. Перешкоди лише **додають** час. Найменше значення найближче до справжньої ціни коду. Середнє важливе, коли міряєте сервіс у бою, — там шум і є дійсністю.

7. Взяти сту частину даних, профілювати, подивитися на завантаження процесора. 100 % одного ядра — алгоритм чи цикл; мало — чекає на диск або мережу; пам'ять росте й починається підкачка — потоком, а не все разом.
