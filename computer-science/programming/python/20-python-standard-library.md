# Python: стандартна бібліотека

«Батарейки в комплекті»: половину того, що хочеться встановити, вже є. Ця нотатка — карта: що є, для чого, і приклад на кожне. Знати напам'ять не треба, треба пам'ятати, **що це існує**.

Пов'язані нотатки: [09-iterators-and-generators.md](09-iterators-and-generators.md), [12-files-and-context-managers.md](12-files-and-context-managers.md), [21-dates-and-data-formats.md](21-dates-and-data-formats.md), [31-scripts-and-automation.md](31-scripts-and-automation.md), [[Python — зміст]].

---

## 1. Карта

| Потреба | Модулі |
|---|---|
| колекції | `collections`, `heapq`, `bisect`, `array`, `queue` |
| ітерація, функції | `itertools`, `functools`, `operator` |
| числа | `math`, `statistics`, `random`, `decimal`, `fractions` |
| текст | `re`, `string`, `textwrap`, `difflib`, `unicodedata` |
| файли | `pathlib`, `shutil`, `tempfile`, `glob`, `zipfile`, `gzip`, `compression.zstd` |
| дані | `json`, `csv`, `tomllib`, `sqlite3`, `pickle`, `struct` |
| час | `datetime`, `zoneinfo`, `time`, `calendar` |
| система | `os`, `sys`, `subprocess`, `argparse`, `logging`, `signal` |
| мережа | `urllib`, `http`, `socket`, `email`, `ipaddress` |
| одночасність | `asyncio`, `threading`, `multiprocessing`, `concurrent.futures` |
| безпека | `hashlib`, `hmac`, `secrets` |
| розробка | `unittest`, `doctest`, `pdb`, `timeit`, `cProfile`, `inspect`, `ast`, `dis` |

## 2. `collections`

```python
from collections import deque, ChainMap, OrderedDict, Counter
d = deque([1, 2, 3], maxlen=3)
d.append(4)
d
d.appendleft(0)
d.rotate(1)
d
settings = ChainMap({"color": "red"}, {"color": "blue", "size": 5})
settings["color"], settings["size"]
```

```text
▶ deque([2, 3, 4], maxlen=3)
▶ deque([3, 0, 2], maxlen=3)
▶ ('red', 5)
```

`deque` — O(1) з обох кінців; `maxlen` — «останні N». `ChainMap` — шари налаштувань без копіювання.

## 3. `heapq` і `bisect`

```python
import heapq, bisect
h = [5, 1, 4]
heapq.heapify(h)
heapq.heappush(h, 2)
[heapq.heappop(h) for _ in range(4)]
heapq.nlargest(2, [3, 9, 4]), list(heapq.merge([1, 4], [2, 3]))
xs = [10, 20, 20, 30]
bisect.bisect_left(xs, 20), bisect.bisect_right(xs, 20)
bisect.insort(xs, 25)
xs
"FEDCBA"[bisect.bisect([50, 60, 70, 80, 90], 77)]
```

```text
▶ [1, 2, 4, 5]
▶ ([9, 4], [1, 2, 3, 4])
▶ (1, 3)
▶ [10, 20, 20, 25, 30]
▶ 'C'
```

Купа — «завжди діставай найменше» за O(log n): черга з пріоритетом. Для пар `(priority, item)` додайте лічильник посередині, щоб за рівних пріоритетів не порівнювалися самі предмети. З 3.14 є й `heappush_max`.

`bisect` — двійковий пошук; останній рядок перетворює бал на оцінку без ланцюжка `if`.

## 4. `functools` і `operator`

```python
from functools import reduce, partial, cmp_to_key
from operator import itemgetter, attrgetter, mul
reduce(mul, [1, 2, 3, 4], 1)
rows = [("b", 2), ("a", 2), ("c", 1)]
sorted(rows, key=itemgetter(1, 0))
sorted(["9", "10", "1"], key=cmp_to_key(lambda a, b: int(b + a) - int(a + b)))
```

```text
▶ 24
▶ [('c', 1), ('a', 2), ('b', 2)]
▶ ['9', '1', '10']
```

Останнє — «найбільше число зі склеєних»: порядок, який неможливо виразити ключем.

## 5. Текст: `re`

```python
import re
text = "2024-05-01 error: disk 93% full; 2024-05-02 ok"
re.findall(r"\d{4}-\d\d-\d\d", text)
m = re.search(r"(?P<level>error|warn): (?P<what>.+?);", text)
m["level"], m["what"], m.span()
re.sub(r"(\d+)-(\d+)-(\d+)", r"\3.\2.\1", text)
re.split(r"[;,]\s*", "a, b;c")
[(m.group(), m.start()) for m in re.finditer(r"\bo\w", "ok on no")]
```

```text
▶ ['2024-05-01', '2024-05-02']
▶ ('error', 'disk 93% full', (11, 32))
▶ '01.05.2024 error: disk 93% full; 02.05.2024 ok'
▶ ['a', 'b', 'c']
▶ [('ok', 0), ('on', 3)]
```

Шаблон — завжди `r"…"`. `match` — з початку, `fullmatch` — увесь рядок, `search` — будь-де. Докладно про самі вирази — [[Регулярні вирази — зміст]].

```python
import difflib, textwrap, string
difflib.get_close_matches("pythn", ["python", "java", "perl"])
print(textwrap.dedent("""
    a
      b
    """).strip())
string.Template("Hi, $name").substitute(name="Ann")
```

```text
▶ ['python']
▶ a
▶   b
▶ 'Hi, Ann'
```

## 6. Числа

```python
import statistics as st, math, random
st.mean([1, 2, 9]), st.median([1, 2, 9]), round(st.stdev([1, 2, 9]), 2)
math.gcd(12, 18), math.comb(5, 2), math.hypot(3, 4), math.prod([2, 3])
rng = random.Random(7)
len(rng.sample(range(100), 5)), sorted(rng.sample("abc", 3))
```

```text
▶ (4, 2, 4.36)
▶ (6, 10, 5.0, 6)
▶ (5, ['a', 'b', 'c'])
```

Для паролів і токенів — **тільки** `secrets`: `secrets.token_urlsafe(32)`.

## 7. Система

```python
import os
import shutil
import subprocess
import sys

result = subprocess.run([sys.executable, "-c", "print('child'); raise SystemExit(3)"], capture_output=True, text=True)
print(result.stdout.strip(), result.returncode)
print(os.environ.get("NO_SUCH_VARIABLE", "default"), shutil.which("sh") is not None)
subprocess.run(["false"], check=True)
```

```text
▶ child 3
▶ default True
💥 рядок 9: subprocess.CalledProcessError: Command '['false']' returned non-zero exit status 1.
```

Команду передавайте **списком**: пробіли й лапки в аргументах тоді безпечні. `check=True` перетворює невдачу на виняток.

## 8. Стиснення й архіви

```python
import gzip
import zipfile
from compression import zstd

data = b"hello " * 1000
print(len(data), len(gzip.compress(data)) < 100, zstd.decompress(zstd.compress(data)) == data)
with zipfile.ZipFile("a.zip", "w", zipfile.ZIP_DEFLATED) as z:
    z.writestr("x.txt", data)
with zipfile.ZipFile("a.zip") as z:
    print(z.namelist(), z.read("x.txt")[:5])
```

```text
▶ 6000 True True
▶ ['x.txt'] b'hello'
```

## Ключовий приклад: десять найчастіших слів

**Спосіб 1 — словник і сортування.** Шість рядків, усе видно.

**Спосіб 2 — `sort` + `groupby`.** Зайве сортування всього тексту.

**Спосіб 3 — `re` + `Counter`.** Два рядки, і всередині `most_common(n)` стоїть купа: сортується не все.

```python
import re
from collections import Counter
from itertools import groupby

text = "The cat and the dog. The end, and THE cat!"
words = re.findall(r"\w+", text.lower())

one = {}
for w in words:
    one[w] = one.get(w, 0) + 1
print(sorted(one.items(), key=lambda p: -p[1])[:3])

two = [(w, len(list(g))) for w, g in groupby(sorted(words))]
print(sorted(two, key=lambda p: -p[1])[:3])

print(Counter(words).most_common(3))
```

```text
▶ [('the', 4), ('cat', 2), ('and', 2)]
▶ [('the', 4), ('and', 2), ('cat', 2)]
▶ [('the', 4), ('cat', 2), ('and', 2)]
```

**Урок:** перш ніж писати чи встановлювати, погляньте в карту з першого розділу.

## Кілька способів зрозуміти

- **Кухонна шухляда.** Не пам'ятаєте кожен ніж, але знаєте, у якій шухляді шукати.
- **Перевірені деталі.** Тридцять років помилок уже знайшли інші.
- **Мінус одна залежність.** Стандартний модуль не зникне й не потребує оновлення.

## Передбачте

1. `deque([1, 2, 3])[1]` і зріз `[0:2]`?

*Міркування:* індекс працює (посередині — O(n)), зріз — `TypeError`. Беріть `islice`.

2. `re.match("b", "abc")`?

*Міркування:* `None`: `match` дивиться з початку.

3. `heapq.heapify` повертає купу?

*Міркування:* ні, `None`: міняє список на місці.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `random` для токена | його можна передбачити | `secrets` |
| `subprocess.run("rm " + name, shell=True)` | чуже ім'я стане командою | список |
| `list.pop(0)` у черзі | O(n) | `deque.popleft` |
| Сортувати заради найбільшого | O(n log n) | `max`, `nlargest` |
| Розбирати HTML чи CSV виразами `re` | ламається на лапках | `html.parser`, `csv` |

## Шпаргалка

- `deque(maxlen=n)`, `Counter`, `defaultdict`, `ChainMap`.
- `heapq` — найменше, `bisect` — у відсортованому.
- `itemgetter`, `partial`, `reduce`, `cache`.
- `subprocess.run([...], check=True, text=True, capture_output=True)`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Який модуль візьмете: а) останні 100 рядків журналу; б) різниця двох текстів; в) черга завдань за терміном; г) випадковий пароль?

### Рівень 2. Прокрутіть у голові

**2.** Що покаже REPL?

```python
from collections import deque
d = deque(range(5), maxlen=3)
d
d.extendleft([8, 9])
d
```

### Рівень 3. Написати

**3.** Черга з пріоритетом, де рівні пріоритети — у порядку надходження.

**4.** Найкоротший шлях у графі з вагами (Дейкстра).

**5.** Медіана потоку: після кожного числа — поточна медіана за O(log n).

### Рівень 4. Глибше

**6.** Чому `lru_cache` стандартної бібліотеки швидший за ваш клас?

### Відповіді

1. `collections.deque(maxlen=100)`, `difflib`, `heapq`, `secrets`.

2. Результат:

   ```text
   ▶ deque([2, 3, 4], maxlen=3)
   ▶ deque([9, 8, 2], maxlen=3)
   ```

   `maxlen` викидає з протилежного кінця, а `extendleft` кладе по одному, тож порядок обернено.

3. Один з розв'язків:

   ```python
   import heapq
   from itertools import count

   class PriorityQueue:
       def __init__(self):
           self._heap, self._order = [], count()

       def push(self, priority, item):
           heapq.heappush(self._heap, (priority, next(self._order), item))

       def pop(self):
           return heapq.heappop(self._heap)[2]

   q = PriorityQueue()
   for p, item in [(2, {"t": "b"}), (1, {"t": "a"}), (2, {"t": "c"})]:
       q.push(p, item)
   print([q.pop()["t"] for _ in range(3)])
   ```

   ```text
   ▶ ['a', 'b', 'c']
   ```
   Без лічильника словники порівнювалися б — і `TypeError`.

4. Один з розв'язків:

   ```python
   import heapq

   def shortest(graph, start, goal):
       heap, done = [(0, start, [start])], set()
       while heap:
           cost, node, path = heapq.heappop(heap)
           if node == goal:
               return cost, path
           if node in done:
               continue
           done.add(node)
           for other, weight in graph[node].items():
               if other not in done:
                   heapq.heappush(heap, (cost + weight, other, [*path, other]))

   graph = {"a": {"b": 7, "c": 2}, "b": {"d": 1}, "c": {"b": 3, "d": 8}, "d": {}}
   print(shortest(graph, "a", "d"))
   ```

   ```text
   ▶ (6, ['a', 'c', 'b', 'd'])
   ```

5. Один з розв'язків:

   ```python
   import heapq

   def medians(numbers):
       low, high = [], []
       for n in numbers:
           heapq.heappush(low, -n)
           heapq.heappush(high, -heapq.heappop(low))
           if len(high) > len(low):
               heapq.heappush(low, -heapq.heappop(high))
           yield -low[0] if len(low) > len(high) else (high[0] - low[0]) / 2

   print(list(medians([5, 1, 9, 3, 7])))
   ```

   ```text
   ▶ [5, 3.0, 5, 4.0, 5]
   ```
   Дві купи: менша половина з найбільшим угорі й більша з найменшим.

6. Він написаний на C і тримає двозв'язний список просто поруч зі словником; виклик не створює жодного кадру Python.
