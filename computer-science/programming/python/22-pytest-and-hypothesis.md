# Python: pytest і Hypothesis

Тест — це ваша перевірка, яку комп'ютер повторює безкоштовно. У Python його писати найпростіше: функція та `assert`. А Hypothesis іде далі: ви кажете, **що завжди правда**, а він шукає вхід, на якому це не так.

Пов'язані нотатки: [11-exceptions.md](11-exceptions.md), [10-decorators.md](10-decorators.md), [23-python-debugging-and-logging.md](23-python-debugging-and-logging.md), [[Vitest — зміст]], [[Python — зміст]].

---

## 1. Перший тест

`cart.py`

```python
class Cart:
    def __init__(self):
        self.items = {}

    def add(self, name, price, count=1):
        if price < 0:
            raise ValueError("price must not be negative")
        self.items[name] = (price, count)

    def total(self):
        return sum(price * count for price, count in self.items.values())
```

`test_cart.py`

```python
import pytest

from cart import Cart

def test_empty_cart_costs_nothing():
    assert Cart().total() == 0

def test_total_counts_each_item():
    cart = Cart()
    cart.add("tea", 3, count=2)
    cart.add("jam", 5)
    assert cart.total() == 11

def test_negative_price_is_rejected():
    with pytest.raises(ValueError, match="negative"):
        Cart().add("tea", -1)

def test_same_item_twice():
    cart = Cart()
    cart.add("tea", 3)
    cart.add("tea", 3)
    assert cart.total() == 6
```

```sh
pytest -q --no-header test_cart.py
```

```text
...F                                                                                         [100%]
============================================= FAILURES =============================================
_______________________________________ test_same_item_twice _______________________________________

    def test_same_item_twice():
        cart = Cart()
        cart.add("tea", 3)
        cart.add("tea", 3)
>       assert cart.total() == 6
E       assert 3 == 6
E        +  where 3 = total()
E        +    where total = <cart.Cart object at 0x1072bdba0>.total

test_cart.py:26: AssertionError
===================================== short test summary info ======================================
FAILED test_cart.py::test_same_item_twice - assert 3 == 6
1 failed, 3 passed in 0.02s
↩ код виходу: 1
```

Звичайний `assert`, а у звіті — обидва боки. Останній тест знайшов справжню помилку: другий `add` затирає перший.

Файли `test_*.py`, функції `test_*`. Назва — **речення про поведінку**, а не `test_add_2`.

## 2. Будова

**Підготувати → зробити → перевірити.** Одна поведінка на тест. Перевіряйте **що** виходить, а не **як**: тест, прив'язаний до внутрішнього словника, зламається від кожного переписування.

## 3. Фікстури

`test_fixtures.py`

```python
import pytest

@pytest.fixture
def account():
    print("open")
    yield {"balance": 100}
    print("close")

@pytest.fixture
def rich(account):
    account["balance"] = 10**6
    return account

def test_start(account):
    assert account["balance"] == 100

def test_rich(rich, account):
    assert rich is account

def test_file(tmp_path, capsys, monkeypatch):
    monkeypatch.setenv("HOME", "/nowhere")
    (tmp_path / "a.txt").write_text("hi")
    print((tmp_path / "a.txt").read_text())
    assert capsys.readouterr().out == "hi\n"
```

```sh
pytest -q --no-header -s test_fixtures.py
```

```text
open
.close
open
.close
.
3 passed in 0.02s
```

Параметр тесту = назва фікстури. До `yield` — підготовка, після — прибирання. Для кожного тесту — нова; дорогі можна ділити: `scope="module"` чи `"session"`. Спільні для багатьох файлів — у `conftest.py`.

| Готова | Дає |
|---|---|
| `tmp_path` | порожню теку |
| `monkeypatch` | підміну атрибутів, змінних середовища; сама поверне назад |
| `capsys` | перехоплений вивід |
| `caplog` | записи журналу |

## 4. Багато входів

`test_many.py`

```python
import pytest

def is_leap(year):
    return year % 4 == 0 and (year % 100 != 0 or year % 400 == 0)

@pytest.mark.parametrize(
    ("year", "expected"),
    [(2024, True), (2023, False), (1900, False), (2000, True)],
    ids=["usual leap", "usual", "century", "400"],
)
def test_leap(year, expected):
    assert is_leap(year) is expected
```

```sh
pytest -v --no-header test_many.py
```

```text
======================================= test session starts ========================================
collecting ... collected 4 items

test_many.py::test_leap[usual leap] PASSED                                                   [ 25%]
test_many.py::test_leap[usual] PASSED                                                        [ 50%]
test_many.py::test_leap[century] PASSED                                                      [ 75%]
test_many.py::test_leap[400] PASSED                                                          [100%]

======================================== 4 passed in 0.01s =========================================
```

## 5. Підміна

`weather.py`

```python
import urllib.request

def fetch(city):
    with urllib.request.urlopen(f"https://example.invalid/{city}") as r:
        return float(r.read())

def advice(city):
    return "coat" if fetch(city) < 10 else "t-shirt"

def advise(temperature):
    return "coat" if temperature < 10 else "t-shirt"
```

`test_weather.py`

```python
from unittest.mock import create_autospec, patch

import weather

def test_with_patch():
    with patch("weather.fetch", autospec=True, return_value=3.0) as fake:
        assert weather.advice("Lviv") == "coat"
    fake.assert_called_once_with("Lviv")

def test_without_any_mock():
    assert weather.advise(25) == "t-shirt"
```

```sh
pytest -q --no-header test_weather.py
```

```text
..                                                                                           [100%]
2 passed in 0.05s
```

Підміняйте ім'я там, **де його вживають**, а не де визначено: якщо в `advice.py` написано `from weather import fetch`, то `patch("advice.fetch")`. `autospec` не дасть викликати підміну з неправильними аргументами.

Другий тест кращий: рішення відділено від мережі, і підміняти нічого. Багато підмін — знак, що логіка змішана з вводом-виводом.

## 6. Hypothesis

`test_props.py`

```python
from hypothesis import example, given, settings
from hypothesis import strategies as st

def encode(text):
    out, i = [], 0
    while i < len(text):
        j = i
        while j < len(text) and text[j] == text[i]:
            j += 1
        out.append(f"{j - i}{text[i]}")
        i = j
    return "".join(out)

def decode(code):
    out, number = [], ""
    for ch in code:
        if ch.isdigit():
            number += ch
        else:
            out.append(ch * int(number))
            number = ""
    return "".join(out)

@settings(derandomize=True, database=None)
@given(st.text(alphabet="ab1"))
def test_round_trip(text):
    assert decode(encode(text)) == text
```

```sh
pytest -q --no-header test_props.py 2>&1 | grep -E "^E  |Falsifying|text=|passed|failed" | head -8
```

```text
E       AssertionError: assert '' == '1'
E         
E         - 1
E       Failing test case: test_round_trip(
E           text='1',
E       )
1 failed in 1.22s
```

На буквах усе гаразд, а Hypothesis знайшов цифру — і **зменшив** приклад до найкоротшого. Таке стиснення не може кодувати цифр: самі б ви цього тесту, мабуть, не написали.

Які властивості шукати:

- **туди й назад**: `decode(encode(x)) == x`;
- **інваріант**: після сортування — та сама довжина й ті самі елементи;
- **оракул**: швидка версія = повільна очевидна;
- **двічі = один раз**: `normalize(normalize(x)) == normalize(x)`;
- **не падає** ні на чому.

## 7. Покриття й вибір

```sh
pytest -q --no-header --cov=cart --cov-branch --cov-report=term-missing test_cart.py -k "empty or negative" 2>&1 | grep -E "cart.py|passed"
```

```text
cart.py       9      1      2      1    82%   8
2 passed, 2 deselected in 0.05s
```

Покриття каже, що **не** виконано. Стовідсоткове не означає перевірено: рядок виконали, а результат не порівняли.

| Команда | Дія |
|---|---|
| `-k "cart and not slow"` | за назвою |
| `-x`, `--lf` | до першої помилки; лише ті, що впали |
| `-m slow` | за позначкою |
| `--durations=5` | найповільніші |
| `--pdb` | налагоджувач на помилці |

## Ключовий приклад: перевірити власне сортування

**Спосіб 1 — кілька прикладів.** Ловить грубе, пропускає рідкісне.

**Спосіб 2 — `parametrize` з крайніми випадками:** порожній, один, однакові, обернений.

**Спосіб 3 — властивість з оракулом:** для будь-якого списку — те саме, що `sorted`.

`test_sort.py`

```python
import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

def quick(xs):
    if len(xs) < 2:
        return xs
    p = xs[0]
    return quick([x for x in xs if x < p]) + [p] + quick([x for x in xs if x > p])

def test_example():
    assert quick([3, 1, 2]) == [1, 2, 3]

@pytest.mark.parametrize("xs", [[], [1], [3, 2, 1]])
def test_edges(xs):
    assert quick(xs) == sorted(xs)

@settings(derandomize=True, database=None)
@given(st.lists(st.integers()))
def test_like_sorted(xs):
    assert quick(xs) == sorted(xs)
```

```sh
pytest -q --no-header test_sort.py 2>&1 | grep -E "xs=|passed|failed"
```

```text
E           xs=[0, 0],
1 failed, 4 passed in 0.83s
```

Повтори губляться: у жодному з прикладів їх не було, а машина знайшла найменший — два нулі.

**Урок:** приклади перевіряють те, про що ви подумали. Властивості — те, про що ні.

## Кілька способів зрозуміти

- **Страхувальна сітка.** Не робить стрибок кращим, але дає сміливість стрибати: переписувати код.
- **Перший користувач.** Незручно писати тест — незручно буде й користуватися функцією.
- **Скептик.** Hypothesis — друг, що на кожне «завжди» відповідає «а якщо…».

## Передбачте

1. Два тести змінюють той самий глобальний список. Порядок важить?

*Міркування:* так, і це помилка: тест має проходити сам і в будь-якому порядку. Стан — у фікстуру.

2. `with pytest.raises(ValueError): a(); b()`: `a` кинула. Чи виконається `b`?

*Міркування:* ні. Тому всередині — один виклик.

3. `assert result == pytest.approx(0.3)` навіщо?

*Міркування:* `0.1 + 0.2 != 0.3`: порівняння з допуском.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `assert (x == 1, "msg")` | кортеж завжди істинний | без дужок |
| `pytest.raises(Exception)` | ловить і `NameError` | точний тип і `match` |
| Справжній час, мережа, випадок | тест то проходить, то ні | передати параметром |
| Перевіряти виклики підмін | тест повторює код | перевіряти результат |
| Тест, що ніколи не падав | може нічого не перевіряти | зламайте код навмисне |

## Шпаргалка

- `assert`, `pytest.raises(E, match=…)`, `pytest.approx`.
- `@pytest.fixture` + `yield`; `tmp_path`, `monkeypatch`, `capsys`.
- `@pytest.mark.parametrize`.
- `@given(st.lists(st.integers()))`.
- `pytest -x --lf -k name`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Напишіть тест, що `int("x")` кидає помилку зі словом `invalid`.

### Рівень 2. Знайти

**2.** Чому цей тест нічого не вартий?

```python
def test_discount():
    price = 100
    expected = price * 0.9
    assert discount(price) == expected
```

### Рівень 3. Написати

**3.** Виправте `Cart` і доведіть, що всі тести проходять.

**4.** Властивості для функції `merge(a, b)`, що зливає два відсортовані списки.

**5.** Перевірте функцію, що залежить від поточного часу, без підміни.

### Рівень 4. Глибше

**6.** Як pytest показує обидва боки звичайного `assert`?

**7.** Що таке мутаційне тестування?

### Відповіді

1. `with pytest.raises(ValueError, match="invalid"): int("x")`.

2. Він повторює формулу з коду: помилка в розумінні буде в обох місцях. Пишіть готове число: `assert discount(100) == 90`.

3. `cart.py`

   ```python
   class Cart:
       def __init__(self):
           self.items = {}

       def add(self, name, price, count=1):
           if price < 0:
               raise ValueError("price must not be negative")
           old_count = self.items.get(name, (price, 0))[1]
           self.items[name] = (price, old_count + count)

       def total(self):
           return sum(price * count for price, count in self.items.values())
   ```

   ```sh
   pytest -q --no-header test_cart.py 2>&1 | grep -oE "[0-9]+ passed"
   ```

   ```text
   4 passed
   ```

4. `test_merge.py`

   ```python
   from hypothesis import given
   from hypothesis import strategies as st

   ordered = st.lists(st.integers()).map(sorted)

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

   @given(ordered, ordered)
   def test_same_as_sorting_all(a, b):
       assert merge(a, b) == sorted(a + b)

   @given(ordered)
   def test_empty_changes_nothing(a):
       assert merge(a, []) == a == merge([], a)
   ```

   ```sh
   pytest -q --no-header test_merge.py 2>&1 | grep -oE "[0-9]+ passed"
   ```

   ```text
   2 passed
   ```

5. `test_clock.py`

   ```python
   from datetime import datetime, UTC

   def greeting(now=lambda: datetime.now(UTC)):
       return "good morning" if now().hour < 12 else "good day"

   def test_morning():
       assert greeting(lambda: datetime(2026, 1, 1, 8)) == "good morning"

   def test_noon_is_day():
       assert greeting(lambda: datetime(2026, 1, 1, 12)) == "good day"
   ```

   ```sh
   pytest -q --no-header test_clock.py 2>&1 | grep -oE "[0-9]+ passed"
   ```

   ```text
   2 passed
   ```
   Годинник — звичайний параметр.

6. Під час імпорту тестового файлу він переписує його синтаксичне дерево: кожен `assert` перетворюється на код, що зберігає проміжні значення. Тому в інших модулях, не тестових, такої краси немає.

7. Інструмент псує код (`<` на `<=`, `+` на `-`) і дивиться, чи впаде хоч один тест. Не впав — цього місця ніхто не перевіряє. Чесніша міра за покриття, але повільна: `mutmut`.
