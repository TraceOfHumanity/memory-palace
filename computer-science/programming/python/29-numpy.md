# Python: NumPy

Мільйон чисел у списку — мільйон об'єктів. У NumPy — один шматок пам'яті, як у C, і цикли теж на C. Вчитися треба не функцій, а мислення: описувати дію **для всього масиву**, а не для елемента.

Пов'язані нотатки: [26-python-performance.md](26-python-performance.md), [30-pandas-and-matplotlib.md](30-pandas-and-matplotlib.md), [03-numbers-and-booleans.md](03-numbers-and-booleans.md), [[Python — зміст]].

---

## 1. Масив

```python
import numpy as np
a = np.array([[1, 2, 3], [4, 5, 6]])
a.shape, a.ndim, a.dtype, a.nbytes
np.zeros((2, 2)), np.arange(0, 10, 3), np.linspace(0, 1, 5)
a * 10
a @ a.T
a.reshape(3, 2)
a.reshape(-1)
```

```text
▶ ((2, 3), 2, dtype('int64'), 48)
▶ (array([[0., 0.],
▶        [0., 0.]]), array([0, 3, 6, 9]), array([0.  , 0.25, 0.5 , 0.75, 1.  ]))
▶ array([[10, 20, 30],
▶        [40, 50, 60]])
▶ array([[14, 32],
▶        [32, 77]])
▶ array([[1, 2],
▶        [3, 4],
▶        [5, 6]])
▶ array([1, 2, 3, 4, 5, 6])
```

Один тип на весь масив, форма — кортеж. `*` — поелементно, `@` — матричне множення.

## 2. Тип має межі

```python
import numpy as np
np.array([200], dtype=np.uint8) + np.array([100], dtype=np.uint8)
np.array([1, 2.5]).dtype, np.array([1, 2], dtype=np.float32).nbytes
np.array([1, 2]) / 2
(np.array([0.1]) + 0.2 == 0.3)[0], np.isclose(np.array([0.1]) + 0.2, 0.3)[0]
```

```text
▶ array([44], dtype=uint8)
▶ (dtype('float64'), 8)
▶ array([0.5, 1. ])
▶ (np.False_, np.True_)
```

Переповнення **мовчазне**: як у C, а не як у Python.

## 3. Індекси

```python
import numpy as np
a = np.arange(12).reshape(3, 4)
a
a[1, 2], a[1], a[:, 0]
a[:2, 1:3]
a[a % 5 == 0]
a[[0, 2], [1, 3]]
np.where(a > 8, 0, a)[2]
```

```text
▶ array([[ 0,  1,  2,  3],
▶        [ 4,  5,  6,  7],
▶        [ 8,  9, 10, 11]])
▶ (np.int64(6), array([4, 5, 6, 7]), array([0, 4, 8]))
▶ array([[1, 2],
▶        [5, 6]])
▶ array([ 0,  5, 10])
▶ array([ 1, 11])
▶ array([8, 0, 0, 0])
```

Умова над масивом дає масив `True`/`False`, а він вибирає. Поєднувати — `&`, `|`, `~` **із дужками**: `(a > 2) & (a < 8)`.

## 4. Вікно чи копія

```python
import numpy as np
a = np.arange(6)
view = a[1:4]
view[0] = 100
a
copy = a[[1, 2]]
copy[0] = -1
a[1]
np.shares_memory(a, view), np.shares_memory(a, copy)
```

```text
▶ array([  0, 100,   2,   3,   4,   5])
▶ np.int64(100)
▶ (True, False)
```

Зріз — **вікно** в ту саму пам'ять (на відміну від списку!), вибір умовою чи списком індексів — копія.

Усередині: вказівник, форма й **кроки**. Транспонування лише міняє кроки місцями, нічого не копіюючи:

```python
import numpy as np
a = np.zeros((3, 4))
a.strides, a.T.strides, np.shares_memory(a, a.T)
```

```text
▶ ((32, 8), (8, 32), True)
```

## 5. Осі

```python
import numpy as np
a = np.array([[1, 2, 3], [4, 5, 6]])
a.sum(), a.sum(axis=0), a.sum(axis=1)
a.max(axis=1, keepdims=True)
a.argmax(axis=1), np.cumsum(a, axis=1)
```

```text
▶ (np.int64(21), array([5, 7, 9]), array([ 6, 15]))
▶ array([[3],
▶        [6]])
▶ (array([2, 2]), array([[ 1,  3,  6],
▶        [ 4,  9, 15]]))
```

`axis=k` — вісь, яка **зникає**. `(2, 3)` із `axis=0` дає `(3,)`.

## 6. Розширення (broadcasting)

Форми порівнюють **справа наліво**. Розміри сумісні, якщо рівні або один із них 1; одиничний розтягують.

```text
(3, 4) і (4,)     → (3, 4)
(3, 1) і (1, 4)   → (3, 4)
(3, 4) і (3,)     → помилка
```

```python
import numpy as np
a = np.array([[1.0, 2, 3], [4, 5, 9]])
a - a.mean(axis=0)
a - a.mean(axis=1, keepdims=True)
np.arange(3)[:, None] * 10 + np.arange(4)
a - a.mean(axis=1)
```

```text
▶ array([[-1.5, -1.5, -3. ],
▶        [ 1.5,  1.5,  3. ]])
▶ array([[-1.,  0.,  1.],
▶        [-2., -1.,  3.]])
▶ array([[ 0,  1,  2,  3],
▶        [10, 11, 12, 13],
▶        [20, 21, 22, 23]])
✗ ValueError: operands could not be broadcast together with shapes (2,3) (2,)
```

`[:, None]` додає вісь довжиною 1. `keepdims=True` лишає її після підсумку.

## 7. Випадок і лінійна алгебра

```python
import numpy as np

rng = np.random.default_rng(42)
x = rng.normal(10, 2, size=100_000)
print(round(x.mean(), 1), round(x.std(), 1))

A = np.array([[2.0, 1], [1, 3]])
b = np.array([3.0, 5])
x = np.linalg.solve(A, b)
print(x, np.allclose(A @ x, b))
print(np.linalg.eigvalsh(A).round(3))
```

```text
▶ 10.0 2.0
▶ [0.8 1.4] True
▶ [1.382 3.618]
```

`default_rng(seed)` — сучасний спосіб; `np.random.seed` — старий і глобальний. Систему рівнянь розв'язує `solve`, а не `inv(A) @ b`: точніше й швидше.

## 8. Швидкість

```python
import time

import numpy as np

n = 300_000
xs, a = list(range(n)), np.arange(n, dtype=np.float64)

def best(f):
    times = []
    for _ in range(5):
        start = time.perf_counter()
        f()
        times.append(time.perf_counter() - start)
    return min(times)

print("over 10 times faster:", best(lambda: [x * 2.5 + 1 for x in xs]) > 10 * best(lambda: a * 2.5 + 1))
print("python loop over array is slower:", best(lambda: [v * 2.5 for v in a]) > best(lambda: [v * 2.5 for v in xs]))
```

```text
▶ over 10 times faster: True
▶ python loop over array is slower: True
```

Другий рядок — головне застереження: `for` по масиву **повільніший**, ніж по списку: кожен елемент доводиться загортати в об'єкт.

## Ключовий приклад: відстані між усіма точками

n точок на площині; матриця n×n.

**Спосіб 1 — два цикли.** Зрозуміло й повільно.

**Спосіб 2 — розширення:** `(n, 1, 2) − (1, n, 2)` → `(n, n, 2)`. Без циклів, але проміжний масив великий.

**Спосіб 3 — формула** |a − b|² = |a|² + |b|² − 2a·b: одне матричне множення.

```python
import numpy as np

p = np.random.default_rng(0).random((50, 2))

one = np.zeros((50, 50))
for i in range(50):
    for j in range(50):
        one[i, j] = ((p[i] - p[j]) ** 2).sum() ** 0.5

two = np.sqrt(((p[:, None] - p[None, :]) ** 2).sum(axis=-1))

s = (p**2).sum(axis=1)
three = np.sqrt(np.maximum(s[:, None] + s[None, :] - 2 * p @ p.T, 0))

print(two.shape, np.allclose(one, two), np.allclose(one, three, atol=1e-6))
```

```text
▶ (50, 50) True True
```

`maximum(…, 0)` потрібен: через округлення під коренем може вийти −1e-17.

**Урок:** спершу запишіть **форми** на папері. Коли форми сходяться, код пишеться сам.

## Кілька способів зрозуміти

- **Таблиця й лупа.** Дані лежать в одному рядку пам'яті, форма й кроки — лупа, крізь яку дивимося.
- **Команда загону.** Не «ти зроби крок, і ти зроби крок», а «крок усі».
- **Штамп.** Розширення: маленький візерунок відтискають по всій площі.

## Передбачте

1. Форма `(5, 1, 3) + (4, 1)`?

*Міркування:* справа: 3 і 1 → 3; 1 і 4 → 4; 5 → `(5, 4, 3)`.

2. `if a == b:` для масивів?

*Міркування:* `ValueError: The truth value of an array … is ambiguous`. `np.array_equal` або `(a == b).all()`.

3. `b = a; b += 1`?

*Міркування:* змінить і `a`: той самий масив. `b = b + 1` — новий.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `for` по елементах | повільніше за список | дія над масивом |
| `a > 1 and a < 5` | помилка істинності | `(a > 1) & (a < 5)` |
| Забути `keepdims` | не той розмір або мовчки не та відповідь | `keepdims=True` |
| `np.append` у циклі | O(n²): щоразу копія | список, потім `np.array` |
| Зріз «на пам'ять» | змінюється оригінал | `.copy()` |

## Шпаргалка

- `shape`, `dtype`, `reshape(-1)`, `[:, None]`.
- `axis` — вісь, що зникає.
- Форми справа; 1 розтягується.
- Зріз — вікно, вибір — копія.
- `np.where`, `argmax`, `solve`, `default_rng`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Без циклів: сума парних; кількість більших за середнє; обернений порядок.

```python
import numpy as np
a = np.array([1, 4, 6, 9])
a[a % 2 == 0].sum(), (a > a.mean()).sum(), a[::-1]
```

### Рівень 2. Прокрутіть у голові

**2.** Квадратна матриця 3×3 мінус `mean(axis=1)` без `keepdims`: помилка?

```python
import numpy as np
a = np.array([[0.0, 0, 3], [0, 0, 6], [0, 0, 9]])
a - a.mean(axis=1)
a - a.mean(axis=1, keepdims=True)
```

### Рівень 3. Написати

**3.** Нормуйте рядки матриці до суми 1; рядок із нулів лишіть нулями.

**4.** Один крок «Гри життя» без циклів.

**5.** Пряма найменших квадратів для точок (x, y).

**6.** Наближення π методом Монте-Карло одним виразом.

### Рівень 4. Глибше

**7.** Чому обхід рядками швидший за обхід стовпцями?

### Відповіді

1. `(np.int64(10), np.int64(2), array([9, 6, 4, 1]))`. `True` рахується як 1, тому `sum` умови — кількість.

2. Результат:

   ```text
   ▶ array([[-1., -2.,  0.],
   ▶        [-1., -2.,  3.],
   ▶        [-1., -2.,  6.]])
   ▶ array([[-1., -1.,  2.],
   ▶        [-2., -2.,  4.],
   ▶        [-3., -3.,  6.]])
   ```

   Ні, і це гірше: середнє **рядків** відняли від **стовпців** мовчки.

3. Один з розв'язків:

   ```python
   import numpy as np

   def normalize(a):
       s = a.sum(axis=1, keepdims=True)
       return np.divide(a, s, out=np.zeros_like(a), where=s != 0)

   print(normalize(np.array([[1.0, 3], [0, 0]])))
   ```

   ```text
   ▶ [[0.25 0.75]
   ▶  [0.   0.  ]]
   ```

4. Один з розв'язків:

   ```python
   import numpy as np

   def step(g):
       neighbours = sum(np.roll(g, (dy, dx), axis=(0, 1)) for dy in (-1, 0, 1) for dx in (-1, 0, 1) if dy or dx)
       return ((neighbours == 3) | ((g == 1) & (neighbours == 2))).astype(int)

   g = np.zeros((5, 5), dtype=int)
   g[2, 1:4] = 1
   print(step(g))
   print(np.array_equal(step(step(g)), g))
   ```

   ```text
   ▶ [[0 0 0 0 0]
   ▶  [0 0 1 0 0]
   ▶  [0 0 1 0 0]
   ▶  [0 0 1 0 0]
   ▶  [0 0 0 0 0]]
   ▶ True
   ```

5. Один з розв'язків:

   ```python
   import numpy as np

   rng = np.random.default_rng(1)
   x = np.linspace(0, 10, 50)
   y = 3 * x + 2 + rng.normal(0, 0.1, 50)
   A = np.column_stack([x, np.ones_like(x)])
   (k, b), *_ = np.linalg.lstsq(A, y)
   print(round(k, 1), round(b, 1))
   ```

   ```text
   ▶ 3.0 2.0
   ```

6. Один з розв'язків:

   ```python
   import numpy as np

   p = np.random.default_rng(0).random((1_000_000, 2))
   print(round(4 * ((p**2).sum(axis=1) < 1).mean(), 2))
   ```

   ```text
   ▶ 3.14
   ```

7. У пам'яті (порядок C) лежать рядки, і процесор читає її шматками по 64 байти. Стовпець щоразу стрибає в новий шматок. Для стовпців є порядок Fortran: `order="F"`.
