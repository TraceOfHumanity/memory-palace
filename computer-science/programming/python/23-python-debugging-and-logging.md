# Python: налагодження й журнали

Помилку знаходить не той, хто довше дивиться на код, а той, хто швидше відкидає здогади. Спершу прочитати слід, потім звузити, потім подивитися всередину. А для помилок, що стаються вночі без вас, — журнал.

Пов'язані нотатки: [11-exceptions.md](11-exceptions.md), [22-pytest-and-hypothesis.md](22-pytest-and-hypothesis.md), [26-python-performance.md](26-python-performance.md), [[Python — зміст]].

---

## 1. Прочитати слід

```python
def price_of(item):
    return item["price"] * item["count"]

def total(items):
    return sum(price_of(i) for i in items)

total([{"price": 3, "count": 2}, {"price": 5, "count": None}])
```

```text
▶ (stderr) Traceback (most recent call last):
▶ (stderr)   File "/app/main.py", line 9, in <module>
▶ (stderr)     total([{"price": 3, "count": 2}, {"price": 5, "count": None}])
▶ (stderr)     ~~~~~^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
▶ (stderr)   File "/app/main.py", line 6, in total
▶ (stderr)     return sum(price_of(i) for i in items)
▶ (stderr)   File "/app/main.py", line 6, in <genexpr>
▶ (stderr)     return sum(price_of(i) for i in items)
▶ (stderr)                ~~~~~~~~^^^
▶ (stderr)   File "/app/main.py", line 2, in price_of
▶ (stderr)     return item["price"] * item["count"]
▶ (stderr)            ~~~~~~~~~~~~~~^~~~~~~~~~~~~~~
▶ (stderr) TypeError: unsupported operand type(s) for *: 'int' and 'NoneType'
↩ код виходу 1
```

1. **Останній рядок**: що сталося.
2. Найнижчий рядок **вашого** коду: де.
3. Позначка `~~^~~`: яка саме частина виразу.
4. Вище — хто викликав і з чим.

Тут множать на `None`; отже, питання не до `price_of`, а до того, хто зробив такий запис.

## 2. `print`, але краще

```python
xs = [3, 1]
user = {"name": "Ann\n"}
print(f"{xs=} {len(xs)=} {user['name']=}")
```

```text
▶ xs=[3, 1] len(xs)=2 user['name']='Ann\n'
```

`=` друкує вираз і `repr` значення: видно й прихований `\n`. Для великих структур — `pprint`.

## 3. `breakpoint()`

`bug.py`

```python
def average(xs):
    total = 0
    for i in range(1, len(xs)):
        total += xs[i]
    breakpoint()
    return total / len(xs)

print(average([10, 20, 30]))
```

```sh
printf 'p total, len(xs)\np sum(xs)\nw\nc\n' | python3 bug.py 2>&1
```

```text
> /app/bug.py(5)average()
-> breakpoint()
(Pdb) (50, 3)
(Pdb) 60
(Pdb)   /app/bug.py(9)<module>()
-> print(average([10, 20, 30]))
> /app/bug.py(5)average()
-> breakpoint()
(Pdb) 16.666666666666668
```

| Команда | Дія |
|---|---|
| `n`, `s` | наступний рядок; зайти всередину |
| `c`, `r` | далі; до кінця функції |
| `p x`, `pp x` | показати |
| `l`, `ll`, `w` | код навколо; стек |
| `u`, `d` | вгору, вниз стеком |
| `b 12, x > 5` | зупинка з умовою |
| `interact` | звичайний REPL тут |

`python3 -m pdb script.py` дійде до помилки й зупиниться в ній. З 3.14 можна під'єднатися до програми, що **вже працює**: `python3 -m pdb -p PID`.

## 4. Метод

1. **Відтворити.** Поки не можете викликати помилку, виправлення не перевірити.
2. **Зменшити.** Найменший вхід, на якому ще ламається.
3. **Поділити навпіл.** Дані правильні посередині? Помилка в другій половині. Для історії — `git bisect`.
4. **Сформулювати здогад і спробувати його спростувати.**
5. **Записати тест,** який падає. Тоді виправляти.

## 5. `logging`

```python
import logging

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
log = logging.getLogger("shop.orders")

log.debug("not visible")
log.info("order %s paid, %d items", "A-1", 3)
log.warning("stock is low")
try:
    1 / 0
except ZeroDivisionError:
    log.exception("cannot compute")
```

```text
▶ (stderr) INFO shop.orders: order A-1 paid, 3 items
▶ (stderr) WARNING shop.orders: stock is low
▶ (stderr) ERROR shop.orders: cannot compute
▶ (stderr) Traceback (most recent call last):
▶ (stderr)   File "/app/main.py", line 10, in <module>
▶ (stderr)     1 / 0
▶ (stderr)     ~~^~~
▶ (stderr) ZeroDivisionError: division by zero
```

| Рівень | Коли |
|---|---|
| `DEBUG` | подробиці для розробника |
| `INFO` | звичайна подія: запустилися, оплачено |
| `WARNING` | дивно, але живемо |
| `ERROR` | дія не вдалася |
| `CRITICAL` | програма не може працювати |

- У кожному модулі — `log = logging.getLogger(__name__)`.
- Налаштовує лише **запускний файл**. Бібліотека тільки пише.
- Змінні — через `%s` і аргументи: рядок не складається, якщо рівень вимкнено, а системи збору групують однакові повідомлення.
- `log.exception` — у `except`: додає слід.

## 6. Як ходять записи

`shop.orders` → `shop` → корінь: запис піднімається деревом, і кожен обробник на шляху його друкує. Подвійні рядки в журналі — обробник додано на двох рівнях.

```python
import json
import logging
import sys

class JsonFormatter(logging.Formatter):
    def format(self, record):
        data = {"level": record.levelname, "logger": record.name, "message": record.getMessage()}
        data |= getattr(record, "data", {})
        return json.dumps(data)

handler = logging.StreamHandler(sys.stdout)
handler.setFormatter(JsonFormatter())
logging.basicConfig(level="INFO", handlers=[handler])
logging.getLogger("noisy").setLevel("ERROR")

logging.getLogger("shop").info("paid", extra={"data": {"order": 7, "ms": 12}})
logging.getLogger("noisy").warning("hidden")
```

```text
▶ {"level": "INFO", "logger": "shop", "message": "paid", "order": 7, "ms": 12}
```

Структурований журнал шукають за полями, а не за текстом. Пишуть у stdout, а збирає й зберігає середовище.

Чого **не** писати: паролів, токенів, особистих даних.

## 7. Інші очі

- `python3 -X dev`: попередження про незакриті файли, забутий `await`.
- `python3 -W error`: попередження стають помилками зі слідом.
- `faulthandler`: слід, коли впав код на C.
- `warnings.warn("…", DeprecationWarning, stacklevel=2)`: сказати користувачам вашої функції, що вона застаріла.

```sh
python3 -X dev -c "open('/dev/null')" 2>&1 | grep -o "ResourceWarning: unclosed file"
python3 -W error -c "import warnings; warnings.warn('old', DeprecationWarning)" 2>&1 | tail -1
```

```text
$ python3 -X dev -c "open('/dev/null')" 2>&1 | grep -o "ResourceWarning: unclosed file"
ResourceWarning: unclosed file
$ python3 -W error -c "import warnings; warnings.warn('old', DeprecationWarning)" 2>&1 | tail -1
DeprecationWarning: old
```

## Ключовий приклад: функція іноді повертає неправильне

`unique_sorted` на одних даних правильна, на інших — ні.

**Спосіб 1 — дивитися на код.** Іноді досить.

**Спосіб 2 — порівняти з простою версією** на випадкових малих даних: комп'ютер шукає приклад сам.

**Спосіб 3 — `assert` на кожному кроці:** умова, яка має бути правдою, падає **там**, де порушилася.

```python
import random

def unique_sorted(xs):
    xs = sorted(xs)
    for i, x in enumerate(xs):
        if i and xs[i - 1] == x:
            xs.pop(i)
    return xs

rng = random.Random(0)
worst = None
for _ in range(2000):
    data = [rng.randint(0, 3) for _ in range(rng.randint(0, 6))]
    if unique_sorted(data) != sorted(set(data)) and (worst is None or len(data) < len(worst)):
        worst = data
print(worst, unique_sorted(worst))

def checked(xs):
    out = sorted(set(xs))
    assert all(a < b for a, b in zip(out, out[1:])), out
    return out

print(checked(worst))
```

```text
▶ [1, 1, 1] [1, 1]
▶ [1]
```

Найменший приклад — три однакові — сам пояснює помилку: після `pop` цикл перескочив через сусіда.

**Урок:** найкоротший приклад, що ламає, — половина розв'язку.

## Кілька способів зрозуміти

- **Лікар.** Спершу розпитати (слід), потім аналізи (налагоджувач), і лише тоді ліки.
- **Гра «вгадай число».** Кожна перевірка має ділити можливості навпіл.
- **Чорна скринька літака.** Журнал пишуть до аварії, а не після.

## Передбачте

1. `logging.info("x")` без налаштування. Що видно?

*Міркування:* нічого: типовий рівень — `WARNING`.

2. `log.info(f"user {u}")` проти `log.info("user %s", u)` із вимкненим INFO?

*Міркування:* перший усе одно складає рядок, другий — ні.

3. `print` перед помилкою не з'явився у файлі журналу. Чому?

*Міркування:* буфер stdout, а процес убили. `print(…, flush=True)` або `python3 -u`.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Читати слід згори | губитеся в бібліотеці | знизу |
| Виправити й не відтворити | «здається, працює» | спершу тест |
| `log.error(e)` в `except` | без сліду | `log.exception("…")` |
| `basicConfig` у бібліотеці | ламає журнал застосунку | лише `getLogger(__name__)` |
| Міняти п'ять речей разом | невідомо, що допомогло | одну |

## Шпаргалка

- `f"{x=}"`, `breakpoint()`, `python3 -m pdb`.
- `getLogger(__name__)`, `basicConfig` в одному місці.
- `log.exception`, `extra`, `%s`.
- `-X dev`, `-W error`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Який рівень: а) не вдалося надіслати листа, повторимо; б) запит оброблено за 12 мс; в) немає зв'язку з базою під час старту?

### Рівень 2. Знайти

**2.** Чому кожен рядок двічі?

```python
import logging
import sys

root = logging.getLogger()
root.addHandler(logging.StreamHandler(sys.stdout))
log = logging.getLogger("app")
log.addHandler(logging.StreamHandler(sys.stdout))
log.warning("hi")
```

### Рівень 3. Написати

**3.** Декоратор, що записує в журнал вхід, результат або помилку.

**4.** Додайте до кожного запису номер запиту, не передаючи його крізь усі функції.

### Рівень 4. Глибше

**5.** Програма зависла на сервері. Як дізнатися де, не зупиняючи?

### Відповіді

1. `WARNING`, `INFO` (або `DEBUG`, якщо їх тисячі), `CRITICAL`.

2. Результат:

   ```text
   ▶ hi
   ▶ hi
   ```

   Запис пройшов через обробник `app` і піднявся до кореня. Лишіть обробник тільки на корені (або `log.propagate = False`).

3. Один з розв'язків:

   ```python
   import logging
   from functools import wraps

   logging.basicConfig(level="DEBUG", format="%(levelname)s %(message)s")
   log = logging.getLogger(__name__)

   def logged(f):
       @wraps(f)
       def wrapper(*args, **kwargs):
           log.debug("%s args=%r kwargs=%r", f.__name__, args, kwargs)
           try:
               result = f(*args, **kwargs)
           except Exception as error:
               log.error("%s failed: %r", f.__name__, error)
               raise
           log.debug("%s -> %r", f.__name__, result)
           return result
       return wrapper

   @logged
   def divide(a, b):
       return a / b

   divide(6, 3)
   divide(1, 0)
   ```

   ```text
   ▶ (stderr) DEBUG divide args=(6, 3) kwargs={}
   ▶ (stderr) DEBUG divide -> 2.0
   ▶ (stderr) DEBUG divide args=(1, 0) kwargs={}
   ▶ (stderr) ERROR divide failed: ZeroDivisionError('division by zero')
   💥 рядок 24: ZeroDivisionError: division by zero
   ```

4. Один з розв'язків:

   ```python
   import logging
   import sys
   from contextvars import ContextVar

   request_id = ContextVar("request_id", default="-")

   class AddRequest(logging.Filter):
       def filter(self, record):
           record.request = request_id.get()
           return True

   handler = logging.StreamHandler(sys.stdout)
   handler.addFilter(AddRequest())
   handler.setFormatter(logging.Formatter("[%(request)s] %(message)s"))
   logging.basicConfig(level="INFO", handlers=[handler])

   def deep():
       logging.info("working")

   logging.info("start")
   token = request_id.set("r-42")
   deep()
   request_id.reset(token)
   deep()
   ```

   ```text
   ▶ [-] start
   ▶ [r-42] working
   ▶ [-] working
   ```
   `ContextVar` свій у кожного потоку й кожної задачі `asyncio`.

5. `python3 -m pdb -p PID` (3.14) або `py-spy dump --pid PID`: другий читає пам'ять процесу ззовні, тож безпечний для робочого сервера. Для `asyncio` — `python3 -m asyncio ps PID`, що покаже дерево задач.
