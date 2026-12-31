# Python: потоки й процеси

Дві різні біди: програма **чекає** або програма **рахує**. Від першої рятують потоки чи `asyncio`, від другої — лише кілька ядер. Сплутати — означає ускладнити код і не виграти нічого.

Пов'язані нотатки: [25-cpython-internals.md](25-cpython-internals.md), [28-asyncio.md](28-asyncio.md), [26-python-performance.md](26-python-performance.md), [потоки в C](../c/29-threads.md), [[Python — зміст]].

---

## 1. Що вибрати

| Робота | Інструмент |
|---|---|
| чекати на сотні й тисячі з'єднань | `asyncio` |
| чекати, а бібліотека звичайна, не `async` | потоки |
| рахувати на кількох ядрах | процеси або збірка без GIL |
| рахувати в NumPy | потоки: бібліотека відпускає GIL |

**GIL**: байткод у мить виконує один потік. Але під час очікування мережі, диска, `sleep` замок відпускають. Тому потоки чудово чекають разом і зовсім не рахують разом.

## 2. Пул потоків

```python
import time
from concurrent.futures import ThreadPoolExecutor, as_completed

def fetch(name):
    time.sleep(0.1)
    if name == "bad":
        raise ValueError("no such page")
    return f"{name} ok"

start = time.perf_counter()
with ThreadPoolExecutor(max_workers=8) as pool:
    print(list(pool.map(fetch, ["a", "b", "c", "d"])))
print("all together:", time.perf_counter() - start < 0.3)

with ThreadPoolExecutor() as pool:
    jobs = {pool.submit(fetch, n): n for n in ["a", "bad"]}
    results = {}
    for job in as_completed(jobs):
        error = job.exception()
        results[jobs[job]] = repr(error) if error else job.result()
print(sorted(results.items()))
```

```text
▶ ['a ok', 'b ok', 'c ok', 'd ok']
▶ all together: True
▶ [('a', 'a ok'), ('bad', "ValueError('no such page')")]
```

- `map` — порядок входу; помилка вилетить, коли дійдете до того результату.
- `submit` → `Future`; `as_completed` — хто перший.
- Помилка в потоці, якої не спитали через `result()`, **зникне мовчки**.

## 3. Процеси

```python
import os
from concurrent.futures import ProcessPoolExecutor

def count_primes(limits):
    a, b = limits
    return sum(all(n % d for d in range(2, int(n**0.5) + 1)) for n in range(max(a, 2), b))

def main():
    parts = [(i, i + 5000) for i in range(0, 20000, 5000)]
    with ProcessPoolExecutor(max_workers=4) as pool:
        counts = list(pool.map(count_primes, parts))
        print(sum(counts), len(counts))
        print(pool.submit(os.getpid).result() != os.getpid())

if __name__ == "__main__":
    main()
```

```text
▶ 2262 4
▶ True
```

Кожен процес має власний Python, пам'ять і GIL. Ціна:

- дані **копіюють** туди й назад через `pickle`: лямбди, відкриті файли, з'єднання передати не можна;
- старт — десятки мілісекунд, тож дрібна робота стане повільнішою. Давайте великі шматки (`chunksize`);
- `if __name__ == "__main__":` **обов'язковий**: новий процес імпортує ваш файл.

З 3.14 є ще `InterpreterPoolExecutor`: окремі інтерпретатори, кожен зі своїм GIL, в одному процесі — легші за процеси.

## 4. Гонка

GIL захищає **інтерпретатор**, а не ваші дані. Між «прочитати» й «записати» потік можуть перервати:

```python
import threading
import time

class Account:
    def __init__(self):
        self.balance = 0
        self.lock = threading.Lock()

    def add_unsafe(self):
        value = self.balance
        time.sleep(0.001)
        self.balance = value + 1

    def add(self):
        with self.lock:
            self.add_unsafe()

def run(method):
    threads = [threading.Thread(target=method) for _ in range(20)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()

a, b = Account(), Account()
run(a.add_unsafe)
run(b.add)
print("lost updates:", a.balance < 20, "| with lock:", b.balance)
```

```text
▶ lost updates: True | with lock: 20
```

`sleep` лише робить видимим те, що й без нього станеться — раз на мільйон, у п'ятницю ввечері.

Замок — завжди через `with`, тримати недовго, кілька замків брати в **одному порядку**, інакше двоє чекатимуть одне одного вічно.

## 5. Черга

Найкращий спосіб не помилитися із замками — не ділити дані, а передавати:

```python
import queue
import threading

tasks, results = queue.Queue(maxsize=5), queue.Queue()

def worker():
    while True:
        try:
            n = tasks.get()
        except queue.ShutDown:
            return
        results.put(n * n)
        tasks.task_done()

threads = [threading.Thread(target=worker) for _ in range(3)]
for t in threads:
    t.start()
for n in range(10):
    tasks.put(n)
tasks.shutdown()
for t in threads:
    t.join()
print(sorted(results.get() for _ in range(results.qsize())))
```

```text
▶ [0, 1, 4, 9, 16, 25, 36, 49, 64, 81]
```

`maxsize` стримує швидкого виробника: `put` зачекає. `shutdown` (з 3.13) каже робітникам, що нового не буде.

## 6. Python без GIL

Збірка `python3.14t` офіційно підтримується: потоки справді рахують разом. Ціна — однопотоковий код трохи повільніший, а кожне розширення на C мусить бути готове.

```python
import sys
import sysconfig

print("free-threaded build:", bool(sysconfig.get_config_var("Py_GIL_DISABLED")))
print("GIL enabled now:", sys._is_gil_enabled())
```

```text
▶ free-threaded build: False
▶ GIL enabled now: True
```

Ваш код із замками правильний і там. Код, що «працював завдяки GIL», — ні.

## 7. Події, умови, зупинка

```python
import threading
import time

stop = threading.Event()
ticks = []

def ticker():
    while not stop.wait(timeout=0.02):
        ticks.append(1)

t = threading.Thread(target=ticker)
t.start()
time.sleep(0.15)
stop.set()
t.join()
print(len(ticks) > 1, t.is_alive())
```

```text
▶ True False
```

Потік не можна вбити ззовні: його **просять** зупинитися. `daemon=True` — обірвати разом із програмою, без прибирання.

## Ключовий приклад: обробити 6 файлів

Кожен: 0,1 с чекати, потім трохи порахувати.

**Спосіб 1 — по черзі.** 0,6 с.

**Спосіб 2 — потоки.** Чекання накладаються: близько 0,1 с. Обчислення однаково йдуть по одному.

**Спосіб 3 — процеси.** Накладається і те, й те, але додаються старт і копіювання.

```python
import time
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor

def job(n):
    time.sleep(0.1)
    return sum(i * i for i in range(20_000)) + n

def timed(run):
    start = time.perf_counter()
    result = list(run(job, range(6)))
    return time.perf_counter() - start, result

def main():
    a, r1 = timed(map)
    with ThreadPoolExecutor(6) as pool:
        b, r2 = timed(pool.map)
    with ProcessPoolExecutor(6) as pool:
        c, r3 = timed(pool.map)
    print(r1 == r2 == r3, "threads win:", b < a / 2, "processes win:", c < a)

if __name__ == "__main__":
    main()
```

```text
▶ True threads win: True processes win: True
```

**Урок:** спершу спитайте, **на що** йде час. Відповідь сама вибере інструмент.

## Кілька способів зрозуміти

- **Кухня з одним ножем.** GIL — ніж. Поки один ріже, інші можуть чекати, коли закипить вода, — це й є виграш потоків.
- **Кілька кухонь.** Процеси: у кожної свій ніж, але продукти треба возити.
- **Записка на холодильнику.** Гонка: двоє прочитали «молока немає» й обоє купили.

## Передбачте

1. Чотири потоки рахують прості числа на чотирьох ядрах (звичайна збірка). Прискорення?

*Міркування:* немає, навіть трохи повільніше через боротьбу за GIL.

2. `ProcessPoolExecutor().map(lambda x: x, xs)`?

*Міркування:* помилка: лямбду не можна передати через `pickle`.

3. `items.append(x)` з кількох потоків без замка?

*Міркування:* сам `append` неподільний. А «перевірити й додати» — вже ні.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Потоки для обчислень | повільніше | процеси, NumPy |
| Немає `if __name__ == "__main__"` | помилка запуску нових процесів | додати |
| Не спитати `future.result()` | помилка зникла | завжди питати |
| Передати процесу гігабайти | довше, ніж рахувати | шлях до файлу, `shared_memory` |
| Замок на дві секунди з мережею всередині | усі чекають | лише навколо змінної |

## Шпаргалка

- `with ThreadPoolExecutor(n) as pool: pool.map(f, xs)`.
- `Lock` через `with`, `Queue(maxsize)`, `Event`.
- Чекати — потоки; рахувати — процеси.
- Не ділити, а передавати.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що вибрати: а) завантажити 50 сторінок; б) стиснути 50 відео; в) перемножити великі матриці NumPy?

### Рівень 2. Знайти

**2.** Чому двоє потоків можуть зависнути назавжди?

```python
def transfer(a, b, amount):
    with a.lock:
        with b.lock:
            a.balance -= amount
            b.balance += amount
```

### Рівень 3. Написати

**3.** Обмежувач: не більш ніж 2 одночасні звертання.

**4.** Кеш для потоків: дороге значення обчислити рівно раз, навіть якщо просять восьмеро відразу.

**5.** Паралельна сума великого діапазону процесами, із поділом на шматки.

### Рівень 4. Глибше

**6.** Чому на Linux з 3.14 типовий спосіб запуску процесів уже не `fork`?

### Відповіді

1. Потоки або `asyncio`; процеси (або зовнішня програма через `subprocess` з потоків); нічого: NumPy сам використає ядра.

2. `transfer(x, y)` і `transfer(y, x)` водночас: кожен узяв свій перший замок і чекає на другий. Брати завжди в однаковому порядку, наприклад за номером рахунку.

3. Один з розв'язків:

   ```python
   import threading
   import time
   from concurrent.futures import ThreadPoolExecutor

   gate, guard = threading.Semaphore(2), threading.Lock()
   now = peak = 0

   def visit(n):
       global now, peak
       with gate:
           with guard:
               now += 1
               peak = max(peak, now)
           time.sleep(0.01)
           with guard:
               now -= 1
       return n

   with ThreadPoolExecutor(8) as pool:
       print(sum(pool.map(visit, range(10))), "peak", peak)
   ```

   ```text
   ▶ 45 peak 2
   ```

4. Один з розв'язків:

   ```python
   import threading
   import time
   from concurrent.futures import Future, ThreadPoolExecutor

   class Once:
       def __init__(self, compute):
           self.compute, self.lock, self.futures = compute, threading.Lock(), {}

       def get(self, key):
           with self.lock:
               future = self.futures.get(key)
               mine = future is None
               if mine:
                   future = self.futures[key] = Future()
           if mine:
               try:
                   future.set_result(self.compute(key))
               except Exception as error:
                   future.set_exception(error)
           return future.result()

   calls = []

   def slow(key):
       calls.append(key)
       time.sleep(0.05)
       return key.upper()

   cache = Once(slow)
   with ThreadPoolExecutor(8) as pool:
       print(set(pool.map(cache.get, ["a"] * 8)), len(calls))
   ```

   ```text
   ▶ {'A'} 1
   ```
   Замок тримають лише мить; чекають на `Future`, а не на замку. Різні ключі одне одному не заважають.

5. Один з розв'язків:

   ```python
   from concurrent.futures import ProcessPoolExecutor

   def squares(part):
       return sum(n * n for n in part)

   def main():
       n, k = 200_000, 4
       parts = [range(i, n, k) for i in range(k)]
       with ProcessPoolExecutor(k) as pool:
           total = sum(pool.map(squares, parts))
       print(total == (n - 1) * n * (2 * n - 1) // 6)

   if __name__ == "__main__":
       main()
   ```

   ```text
   ▶ True
   ```
   `range` передається трьома числами, а не мільйоном.

6. `fork` копіює процес разом із **замкненими** замками інших потоків, яких у копії вже немає: вічне чекання. Тепер типовий `forkserver`: процеси роблять із чистого, однопотокового. На macOS і Windows — `spawn`.
