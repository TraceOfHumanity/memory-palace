# Python: asyncio

Один потік, тисячі з'єднань. Поки одна задача чекає на мережу, працює інша, і перемикання видно в коді: там, де `await`. Вивчити треба небагато, зате дві речі — назавжди: **не блокуй** і **не губи задач**.

Пов'язані нотатки: [27-threads-and-processes.md](27-threads-and-processes.md), [09-iterators-and-generators.md](09-iterators-and-generators.md), [32-fastapi.md](32-fastapi.md), [35-project-async-crawler.md](35-project-async-crawler.md), [асинхронність у JS](../js/common/asynchronous/asynchronous.md), [[Python — зміст]].

---

## 1. Корутина

```python
import asyncio

async def hello(name):
    print("start", name)
    await asyncio.sleep(0.01)
    return f"hello {name}"

async def main():
    coro = hello("Ann")
    print(type(coro).__name__)
    print(await coro)

asyncio.run(main())
```

```text
▶ coroutine
▶ start Ann
▶ hello Ann
```

Виклик `async def` **нічого не виконує** — лише створює корутину. Запускає її `await` або задача. Забули `await` — буде попередження `coroutine 'hello' was never awaited`.

На відміну від `Promise` у JavaScript, корутина сама не починає працювати. Аналог промісу — задача.

## 2. Одне за одним чи разом

```python
import asyncio
import time

async def fetch(n):
    await asyncio.sleep(0.05)
    return n * 10

async def main():
    start = time.perf_counter()
    a = await fetch(1)
    b = await fetch(2)
    print(a, b, "one by one:", time.perf_counter() - start >= 0.1)

    start = time.perf_counter()
    async with asyncio.TaskGroup() as group:
        tasks = [group.create_task(fetch(n)) for n in range(5)]
    print([t.result() for t in tasks], "together:", time.perf_counter() - start < 0.1)

asyncio.run(main())
```

```text
▶ 10 20 one by one: True
▶ [0, 10, 20, 30, 40] together: True
```

`TaskGroup` — головний інструмент:

- блок не скінчиться, доки не скінчаться **всі**;
- одна впала — решту скасовано, а помилка вилітає групою (`except*`);
- жодна задача не загубиться.

`asyncio.gather` — старіший: без `return_exceptions` перша помилка вилітає, а решта **далі працює** без нагляду.

## 3. Помилки

```python
import asyncio

async def job(name, delay, fail=False):
    try:
        await asyncio.sleep(delay)
        if fail:
            raise ValueError(name)
        print(name, "done")
    except asyncio.CancelledError:
        print(name, "cancelled")
        raise

async def main():
    try:
        async with asyncio.TaskGroup() as group:
            group.create_task(job("slow", 1))
            group.create_task(job("bad", 0.01, fail=True))
    except* ValueError as errors:
        print("caught", errors.exceptions)

asyncio.run(main())
```

```text
▶ slow cancelled
▶ caught (ValueError('bad'),)
```

Скасування — це виняток `CancelledError`, кинутий у точку `await`. Прибрали — **киньте далі**, інакше задачу неможливо зупинити.

## 4. Обмежити час

```python
import asyncio

async def slow():
    await asyncio.sleep(10)

async def main():
    try:
        async with asyncio.timeout(0.02):
            await slow()
    except TimeoutError:
        print("too slow")

asyncio.run(main())
```

```text
▶ too slow
```

Кожне звертання до мережі повинно мати межу. Без неї одне зависле з'єднання тримає все.

## 5. Не блокуй

```python
import asyncio
import time

async def ticker(ticks):
    while True:
        ticks.append(1)
        await asyncio.sleep(0.005)

async def measure(work):
    ticks = []
    task = asyncio.create_task(ticker(ticks))
    await work()
    task.cancel()
    return len(ticks)

async def blocking():
    time.sleep(0.1)

async def in_thread():
    await asyncio.to_thread(time.sleep, 0.1)

async def main():
    print("blocked:", await measure(blocking) <= 1, "| thread:", await measure(in_thread) > 5)

asyncio.run(main())
```

```text
▶ blocked: True | thread: True
```

`time.sleep`, `requests.get`, довгий цикл зупиняють **усі** задачі. Ліки: асинхронна бібліотека, `asyncio.to_thread` для чекання, процеси для обчислень. Знайти винних: `asyncio.run(main(), debug=True)` повідомить про все, довше за 0,1 с.

## 6. Обмежити кількість

```python
import asyncio

now = peak = 0

async def visit(gate):
    global now, peak
    async with gate:
        now += 1
        peak = max(peak, now)
        await asyncio.sleep(0.005)
        now -= 1

async def main():
    gate = asyncio.Semaphore(3)
    async with asyncio.TaskGroup() as group:
        for _ in range(20):
            group.create_task(visit(gate))
    print("peak", peak)

asyncio.run(main())
```

```text
▶ peak 3
```

Між двома `await` ніхто не втрутиться, тож `now += 1` безпечне без замка. А от «прочитав — `await` — записав» — та сама гонка, що й у потоках; для неї `asyncio.Lock`.

## 7. Черга робітників

Коли роботи мільйон, створювати мільйон задач не варто:

```python
import asyncio

async def worker(queue, results):
    while True:
        try:
            n = await queue.get()
        except asyncio.QueueShutDown:
            return
        await asyncio.sleep(0)
        results.append(n * n)

async def main():
    queue, results = asyncio.Queue(maxsize=10), []
    async with asyncio.TaskGroup() as group:
        for _ in range(4):
            group.create_task(worker(queue, results))
        for n in range(100):
            await queue.put(n)
        queue.shutdown()
    print(len(results), sum(results))

asyncio.run(main())
```

```text
▶ 100 328350
```

## 8. `async for`, `async with`

```python
import asyncio
from contextlib import asynccontextmanager

@asynccontextmanager
async def connection():
    print("connect")
    try:
        yield "conn"
    finally:
        print("close")

async def pages(n):
    for i in range(n):
        await asyncio.sleep(0)
        yield f"page {i}"

async def main():
    async with connection():
        print([p async for p in pages(3)])

asyncio.run(main())
```

```text
▶ connect
▶ ['page 0', 'page 1', 'page 2']
▶ close
```

## 9. Мережа без бібліотек

```python
import asyncio

async def echo(reader, writer):
    while line := await reader.readline():
        writer.write(line.upper())
        await writer.drain()
    writer.close()

async def client(port, text):
    reader, writer = await asyncio.open_connection("127.0.0.1", port)
    writer.write(text.encode() + b"\n")
    answer = await reader.readline()
    writer.close()
    await writer.wait_closed()
    return answer.decode().strip()

async def main():
    server = await asyncio.start_server(echo, "127.0.0.1", 0)
    port = server.sockets[0].getsockname()[1]
    async with server:
        async with asyncio.TaskGroup() as group:
            tasks = [group.create_task(client(port, f"hi {i}")) for i in range(3)]
    print([t.result() for t in tasks])

asyncio.run(main())
```

```text
▶ ['HI 0', 'HI 1', 'HI 2']
```

`await writer.drain()` — зачекати, якщо отримувач не встигає; без нього буфер ростиме.

## Ключовий приклад: перший, хто відповість

Три дзеркала; потрібна найшвидша відповідь, решту скасувати.

**Спосіб 1 — по черзі.** Повільне перше — усі чекають.

**Спосіб 2 — `asyncio.wait(FIRST_COMPLETED)`** і скасувати решту. Але перша могла впасти.

**Спосіб 3 — `as_completed`:** брати по черзі завершення, пропускаючи невдалі.

```python
import asyncio

async def mirror(name, delay, ok=True):
    await asyncio.sleep(delay)
    if not ok:
        raise ConnectionError(name)
    return name

async def fastest(*coros):
    tasks = [asyncio.create_task(c) for c in coros]
    errors = []
    try:
        for next_done in asyncio.as_completed(tasks):
            try:
                return await next_done
            except ConnectionError as error:
                errors.append(error)
        raise ExceptionGroup("all mirrors failed", errors)
    finally:
        for t in tasks:
            t.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)

async def main():
    print(await fastest(mirror("a", 0.05), mirror("b", 0.01, ok=False), mirror("c", 0.02)))

asyncio.run(main())
```

```text
▶ c
```

**Урок:** хто створив задачі, той за них і відповідає: дочекатися або скасувати **й дочекатися**.

## Кілька способів зрозуміти

- **Гросмейстер на сеансі.** Один гравець, двадцять дощок: зробив хід — пішов до наступної.
- **Офіціант.** Прийняв замовлення, віддав на кухню, не стоїть біля плити.
- **Генератор.** `await` — той самий `yield`: «завмри й розбуди, коли буде».

## Передбачте

1. `asyncio.create_task(job())` без збереження результату. Що може статися?

*Міркування:* цикл тримає лише слабке посилання: задачу може забрати збирач сміття посередині. Зберігайте або беріть `TaskGroup`.

2. `await a(); await b()` — паралельно?

*Міркування:* ні. Разом — лише задачі.

3. `async def` із важким циклом без `await`?

*Міркування:* блокує всіх. Слово `async` нічого не прискорює.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `time.sleep`, `requests` | усе завмирає | `asyncio.sleep`, `httpx.AsyncClient` |
| Забутий `await` | нічого не виконано | `-X dev` покаже |
| `except Exception: pass` навколо задачі | помилка зникла | журнал або далі |
| Проковтнути `CancelledError` | не зупинити | `raise` |
| `gather` на 100 000 адрес | сервер впаде, пам'ять теж | `Semaphore`, черга |

## Шпаргалка

- `asyncio.run(main())` — раз на програму.
- `async with asyncio.TaskGroup() as g: g.create_task(…)`.
- `asyncio.timeout(s)`, `Semaphore(n)`, `Queue(maxsize)`.
- `asyncio.to_thread(f, …)`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Скільки триватиме: три `await asyncio.sleep(1)` поспіль? У `TaskGroup`?

### Рівень 2. Прокрутіть у голові

**2.** У якому порядку надрукується?

```python
import asyncio


async def job(name):
    print(name, 1)
    await asyncio.sleep(0)
    print(name, 2)


async def main():
    t = asyncio.create_task(job("task"))
    print("main 1")
    await job("direct")
    print("main 2")
    await t


asyncio.run(main())
```

### Рівень 3. Написати

**3.** `retry` з наростальним чеканням і випадковим розкидом.

**4.** Асинхронний `map` з обмеженням, що зберігає порядок.

**5.** Напишіть найпростіший цикл подій на генераторах.

### Рівень 4. Глибше

**6.** Коли потоки кращі за `asyncio`?

**7.** Для чого `contextvars`?

### Відповіді

1. 3 секунди; 1 секунда.

2. Результат:

   ```text
   ▶ main 1
   ▶ direct 1
   ▶ task 1
   ▶ direct 2
   ▶ main 2
   ▶ task 2
   ```

   `create_task` лише ставить у чергу; задача почне, коли `main` уперше віддасть керування. `await job("direct")` виконується відразу, без черги.

3. Один з розв'язків:

   ```python
   import asyncio
   import random

   async def retry(make, times=4, base=0.001):
       for attempt in range(times):
           try:
               return await make()
           except ConnectionError:
               if attempt == times - 1:
                   raise
               await asyncio.sleep(base * 2**attempt * random.uniform(0.5, 1.5))

   calls = 0

   async def flaky():
       global calls
       calls += 1
       if calls < 3:
           raise ConnectionError
       return "ok"

   print(asyncio.run(retry(flaky)), calls)
   ```

   ```text
   ▶ ok 3
   ```
   Передаємо **функцію**, а не корутину: одну корутину не можна чекати двічі. Розкид — щоб тисяча клієнтів не прийшла одночасно.

4. Один з розв'язків:

   ```python
   import asyncio

   async def amap(f, items, limit):
       gate = asyncio.Semaphore(limit)

       async def one(x):
           async with gate:
               return await f(x)

       async with asyncio.TaskGroup() as group:
           tasks = [group.create_task(one(x)) for x in items]
       return [t.result() for t in tasks]

   async def work(n):
       await asyncio.sleep(0.001 * (5 - n))
       return n * 2

   print(asyncio.run(amap(work, range(5), limit=2)))
   ```

   ```text
   ▶ [0, 2, 4, 6, 8]
   ```

5. Один з розв'язків:

   ```python
   import heapq
   from itertools import count

   def run(*jobs):
       order, now = count(), 0
       ready = [(0, next(order), job) for job in jobs]
       heapq.heapify(ready)
       while ready:
           now, _, job = heapq.heappop(ready)
           try:
               delay = next(job)
           except StopIteration:
               continue
           heapq.heappush(ready, (now + delay, next(order), job))
       print("finished at", now)

   def job(name, delay, times):
       for i in range(times):
           print(name, i)
           yield delay

   run(job("a", 2, 2), job("b", 3, 2))
   ```

   ```text
   ▶ a 0
   ▶ b 0
   ▶ a 1
   ▶ b 1
   ▶ finished at 6
   ```
   Час тут уявний: купа «хто наступний прокинеться» — серце будь-якого циклу подій. Справжній ще питає систему, які з'єднання готові.

6. Коли бібліотека не асинхронна, з'єднань десятки, а не тисячі, і код уже написано. `asyncio` заразний: щоб зробити `await`, асинхронною мусить стати вся вежа викликів.

7. У циклі подій тисяча запитів ділять один потік, тож `threading.local` не розрізнить їх. `ContextVar` має окреме значення в кожній задачі.
