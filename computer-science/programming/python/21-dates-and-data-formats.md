# Python: дати, JSON, CSV, TOML

Дані приходять текстом і йдуть текстом. Три місця, де програми брешуть мовчки: час без поясу, гроші у `float` і CSV, розрізаний `split(",")`. Тут — як цього не робити.

Пов'язані нотатки: [12-files-and-context-managers.md](12-files-and-context-managers.md), [18-dataclasses-and-enums.md](18-dataclasses-and-enums.md), [20-python-standard-library.md](20-python-standard-library.md), [30-pandas-and-matplotlib.md](30-pandas-and-matplotlib.md), [[Python — зміст]].

---

## 1. Мить і календар

```python
from datetime import datetime, date, time, timedelta, UTC
from zoneinfo import ZoneInfo
kyiv = ZoneInfo("Europe/Kyiv")
t = datetime(2026, 7, 1, 12, 0, tzinfo=kyiv)
t.isoformat(), t.astimezone(UTC).isoformat()
t == datetime(2026, 7, 1, 9, 0, tzinfo=UTC)
t.timestamp()
datetime.fromisoformat("2026-07-01T09:00:00Z")
datetime(2026, 7, 1) < t
```

```text
▶ ('2026-07-01T12:00:00+03:00', '2026-07-01T09:00:00+00:00')
▶ True
▶ 1782896400.0
▶ datetime.datetime(2026, 7, 1, 9, 0, tzinfo=datetime.timezone.utc)
✗ TypeError: can't compare offset-naive and offset-aware datetimes
```

- **Наївний** `datetime` без поясу — лише цифри на годиннику, невідомо де.
- **Свідомий** — точна мить. Порівняти їх не можна, і це добре.

Правило: зберігати в UTC, показувати в поясі користувача. `datetime.now(UTC)`, а не `datetime.now()`; `utcnow()` застаріла, бо повертає наївний.

Для майбутньої зустрічі зберігайте місцевий час **і назву поясу**: закони про переведення годинників змінюються.

## 2. Арифметика

```python
from datetime import datetime, date, timedelta
from zoneinfo import ZoneInfo
date(2024, 3, 1) - date(2024, 2, 1)
date(2026, 1, 31) + timedelta(days=30)
kyiv = ZoneInfo("Europe/Kyiv")
before = datetime(2026, 3, 28, 12, tzinfo=kyiv)
after = before + timedelta(days=1)
after.isoformat(), before.isoformat()
after - before, after.timestamp() - before.timestamp()
```

```text
▶ datetime.timedelta(days=29)
▶ datetime.date(2026, 3, 2)
▶ ('2026-03-29T12:00:00+03:00', '2026-03-28T12:00:00+02:00')
▶ (datetime.timedelta(days=1), 82800.0)
```

У ніч на 29 березня переводили годинники. Додавання в одному поясі йде **за годинником на стіні**: знову полудень, хоча справді минуло 23 години. Потрібен справжній проміжок — рахуйте в UTC.

«Додати місяць» у бібліотеці немає навмисно: 31 січня + місяць — питання без єдиної відповіді.

## 3. Текст

```python
from datetime import datetime, date
d = datetime(2026, 3, 5, 9, 7)
d.strftime("%d.%m.%Y %H:%M"), f"{d:%Y-%m-%d}"
datetime.strptime("05.03.2026", "%d.%m.%Y").date()
d.weekday(), d.isoweekday(), d.isocalendar().week
date.fromisoformat("2026-02-30")
```

```text
▶ ('05.03.2026 09:07', '2026-03-05')
▶ datetime.date(2026, 3, 5)
▶ (3, 4, 10)
✗ ValueError: day 30 must be in range 1..28 for month 2 in year 2026
```

Для обміну — лише ISO 8601: `2026-03-05T09:07:00+02:00`. Він однозначний і сортується як рядок.

Тривалість вимірюйте `time.perf_counter()` або `time.monotonic()`: звичайний годинник можуть перевести посередині.

## 4. JSON

```python
import json
from datetime import date
from decimal import Decimal

data = {"name": "Олена", "tags": ("a", "b"), "ok": True, "none": None, 1: "one"}
text = json.dumps(data, ensure_ascii=False)
print(text)
print(json.loads(text))
print(json.dumps({"b": 1, "a": [1, 2]}, indent=2, sort_keys=True))
print(json.loads('{"price": 0.1}', parse_float=Decimal))

def encode(x):
    if isinstance(x, date):
        return x.isoformat()
    raise TypeError(f"cannot encode {type(x).__name__}")

print(json.dumps({"day": date(2026, 1, 2)}, default=encode))
json.dumps({"day": date(2026, 1, 2)})
```

```text
▶ {"name": "Олена", "tags": ["a", "b"], "ok": true, "none": null, "1": "one"}
▶ {'name': 'Олена', 'tags': ['a', 'b'], 'ok': True, 'none': None, '1': 'one'}
▶ {
▶   "a": [
▶     1,
▶     2
▶   ],
▶   "b": 1
▶ }
▶ {'price': Decimal('0.1')}
▶ {"day": "2026-01-02"}
💥 рядок 20: TypeError: Object of type date is not JSON serializable
```

Туди й назад — не те саме: кортеж став списком, ключ `1` — рядком. Python ще й пише `NaN`, якого в JSON немає; забороніть: `allow_nan=False`.

Великий потік — **JSON Lines**: один об'єкт на рядок, читається рядок за рядком.

## 5. CSV

```python
import csv
from io import StringIO

text = 'name,note,price\nAnn,"tea, green",3\nBob,"say ""hi""",4\n'
print(text.splitlines()[1].split(","))
rows = list(csv.DictReader(StringIO(text)))
print(rows[0], rows[1]["note"])
print(sum(int(r["price"]) for r in rows))

out = StringIO()
writer = csv.DictWriter(out, fieldnames=["name", "note"], lineterminator="\n")
writer.writeheader()
writer.writerow({"name": "Zoe", "note": 'a "b", c'})
print(out.getvalue())
```

```text
▶ ['Ann', '"tea', ' green"', '3']
▶ {'name': 'Ann', 'note': 'tea, green', 'price': '3'} say "hi"
▶ 7
▶ name,note
▶ Zoe,"a ""b"", c"
▶
```

Усі значення — рядки, перетворюйте самі. Файл відкривайте з `newline=""`. Файл із Excel часто має `encoding="utf-8-sig"` і крапку з комою.

## 6. TOML

```python
import tomllib

text = """
[server]
host = "localhost"
port = 8000
started = 2026-01-02T03:04:05Z

[[user]]
name = "Ann"
"""
data = tomllib.loads(text)
print(data["server"]["port"] + 1, data["server"]["started"].year, data["user"])
```

```text
▶ 8001 2026 [{'name': 'Ann'}]
```

Для налаштувань, які править людина. Модуль лише читає; файл відкривають у режимі `"rb"`.

## 7. `pickle`

Зберігає майже будь-який об'єкт Python, але читати чужий `pickle` **не можна**: під час розпакування він може виконати код. Лише для власних тимчасових даних. Докладніше — [34-python-security.md](34-python-security.md).

| Формат | Для чого |
|---|---|
| JSON | обмін між програмами |
| JSON Lines | журнали, потоки |
| CSV | таблиці, Excel |
| TOML | налаштування |
| SQLite | багато даних на одній машині |
| Parquet | аналітика |

## Ключовий приклад: скільки днів до дня народження

**Спосіб 1 — через рядки й 365.** Помиляється у високосний рік.

**Спосіб 2 — цього року, а як минув, то наступного.** Правильно, окрім 29 лютого.

**Спосіб 3 — те саме, але 29 лютого вирішено явно.**

```python
from datetime import date

def naive(birth, today):
    return date(today.year, birth.month, birth.day) - today

def birthday_in(year, birth):
    try:
        return birth.replace(year=year)
    except ValueError:
        return date(year, 3, 1)

def days_left(birth, today):
    following = birthday_in(today.year, birth)
    if following < today:
        following = birthday_in(today.year + 1, birth)
    return (following - today).days

today = date(2026, 12, 30)
print(naive(date(2000, 1, 2), today).days)
print(days_left(date(2000, 1, 2), today), days_left(date(2000, 12, 30), today), days_left(date(2000, 2, 29), today))
```

```text
▶ -362
▶ 3 0 61
```

**Урок:** календар повний винятків. Не рахуйте в ньому руками й перевіряйте кінець року, 29 лютого та дні переведення годинника.

## Кілька способів зрозуміти

- **Телефонна розмова через океан.** «О третій» без «за чиїм часом» — не домовленість.
- **Мить і напис.** UTC — мить; пояс — лише те, як її написати на стіні.
- **Валіза.** Серіалізація — скласти речі у валізу: деякі (файли, замки) туди не влазять.

## Передбачте

1. `json.loads("{'a': 1}")`?

*Міркування:* помилка: у JSON лише подвійні лапки.

2. `timedelta(hours=25).seconds`?

*Міркування:* 3600: лише залишок від днів. Усього — `total_seconds()`.

3. `datetime.now()` у контейнері на сервері та у вас?

*Міркування:* різні години: у контейнері зазвичай UTC. Тому пояс вказують явно.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `line.split(",")` | ламається на лапках | `csv` |
| Наївний час у базі | зсув на години | UTC |
| `timedelta.seconds` | без днів | `total_seconds()` |
| `json.dump` грошей як `float` | 0.1 + 0.2 | копійки цілим або рядок |
| `time.time()` для вимірювання | стрибок годинника | `perf_counter()` |

## Шпаргалка

- `datetime.now(UTC)`, `astimezone(ZoneInfo("Europe/Kyiv"))`, `fromisoformat`, `isoformat`.
- `json.dumps(x, ensure_ascii=False, indent=2, default=f)`.
- `csv.DictReader`, `newline=""`.
- `tomllib.load(open(p, "rb"))`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що стане з цими значеннями після `json.loads(json.dumps(x))`?

```python
import json
[json.loads(json.dumps(x)) for x in [(1, 2), {1: 2}, {True: None}, 1.0, "є"]]
json.dumps({1, 2})
```

### Рівень 2. Прокрутіть у голові

**2.** Київський час 25 жовтня 2026 року, 03:30, буває двічі. Як їх розрізнити?

```python
from datetime import datetime, UTC
from zoneinfo import ZoneInfo
kyiv = ZoneInfo("Europe/Kyiv")
[datetime(2026, 10, 25, 3, 30, tzinfo=kyiv, fold=f).astimezone(UTC).isoformat() for f in (0, 1)]
```

### Рівень 3. Написати

**3.** `add_months(d, n)`: 31 січня + 1 → останній день лютого.

**4.** Перетворіть CSV на JSON Lines, рядок за рядком, з типами: число, якщо виходить.

**5.** Перекрийте два розклади: дано проміжки зайнятості, знайти спільні вільні вікна робочого дня.

### Рівень 4. Глибше

**6.** Чому пояс — `Europe/Kyiv`, а не `+02:00`?

### Відповіді

1. Результат:

   ```text
   ▶ [[1, 2], {'1': 2}, {'true': None}, 1.0, 'є']
   ✗ TypeError: Object of type set is not JSON serializable
   ```

   Кортеж → список, ключі → рядки. Множина не має відповідника.

2. `['2026-10-25T00:30:00+00:00', '2026-10-25T01:30:00+00:00']`. `fold=0` — перша, ще літня; `fold=1` — друга. В UTC двозначності немає.

3. Один з розв'язків:

   ```python
   from calendar import monthrange
   from datetime import date

   def add_months(d, n):
       years, month = divmod(d.month - 1 + n, 12)
       year, month = d.year + years, month + 1
       return date(year, month, min(d.day, monthrange(year, month)[1]))

   print(add_months(date(2024, 1, 31), 1), add_months(date(2026, 1, 31), 1), add_months(date(2026, 1, 15), -2))
   ```

   ```text
   ▶ 2024-02-29 2026-02-28 2025-11-15
   ```

4. Один з розв'язків:

   ```python
   import csv
   import json
   from io import StringIO

   def convert(value):
       for kind in (int, float):
           try:
               return kind(value)
           except ValueError:
               pass
       return value or None

   def to_jsonl(source, target):
       for row in csv.DictReader(source):
           target.write(json.dumps({k: convert(v) for k, v in row.items()}, ensure_ascii=False) + "\n")

   out = StringIO()
   to_jsonl(StringIO("name,age,rate\nОля,30,1.5\nBob,,x\n"), out)
   print(out.getvalue(), end="")
   ```

   ```text
   ▶ {"name": "Оля", "age": 30, "rate": 1.5}
   ▶ {"name": "Bob", "age": null, "rate": "x"}
   ```
   Небезпека здогадок: поштовий індекс `01001` став би 1001. У справжньому коді тип кожного стовпця задають явно.

5. Один з розв'язків:

   ```python
   from datetime import time

   def free(busy, start, end):
       now, gaps = start, []
       for a, b in sorted(busy):
           if a > now:
               gaps.append((now, a))
           now = max(now, b)
       if now < end:
           gaps.append((now, end))
       return gaps

   ann = [(time(9), time(10, 30)), (time(12), time(13))]
   bob = [(time(10), time(11)), (time(16), time(17))]
   print([f"{a:%H:%M}-{b:%H:%M}" for a, b in free(ann + bob, time(9), time(18))])
   ```

   ```text
   ▶ ['11:00-12:00', '13:00-16:00', '17:00-18:00']
   ```
   Об'єднати зайняте й іти зліва направо, пам'ятаючи найдальший кінець.

6. `+02:00` — лише зсув у якусь мить, а пояс — **історія всіх правил**: коли переводили, коли скасують. З самого зсуву не дізнатися, який він буде влітку.
