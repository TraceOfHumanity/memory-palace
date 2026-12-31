# Python: pandas і графіки

Таблиця, у якій можна рахувати. Pandas — це Excel, записаний кодом: повторюваний, перевірений і без мишки. Мислення те саме, що в NumPy: цілими стовпцями. А Matplotlib покаже, що ви помилилися.

Пов'язані нотатки: [29-numpy.md](29-numpy.md), [21-dates-and-data-formats.md](21-dates-and-data-formats.md), [33-databases-and-sqlalchemy.md](33-databases-and-sqlalchemy.md), [[PostgreSQL — зміст]], [[Python — зміст]].

---

## 1. Таблиця

`orders.csv`

```text
day,city,item,price,count
2026-01-05,Lviv,tea,3.0,2
2026-01-06,Kyiv,jam,5.0,1
2026-01-20,Lviv,jam,5.5,4
2026-02-02,Kyiv,tea,,3
2026-02-03,Odesa,tea,3.5,1
```

```python
import pandas as pd

df = pd.read_csv("orders.csv", parse_dates=["day"])
print(df)
print(df.shape, df["price"].isna().sum())
print(df.dtypes)
```

```text
▶          day   city item  price  count
▶ 0 2026-01-05   Lviv  tea    3.0      2
▶ 1 2026-01-06   Kyiv  jam    5.0      1
▶ 2 2026-01-20   Lviv  jam    5.5      4
▶ 3 2026-02-02   Kyiv  tea    NaN      3
▶ 4 2026-02-03  Odesa  tea    3.5      1
▶ (5, 5) 1
▶ day      datetime64[us]
▶ city                str
▶ item                str
▶ price           float64
▶ count             int64
▶ dtype: object
```

Стовпець — `Series`: масив плюс **індекс** (мітки рядків). Перше, що роблять із новими даними: `head()`, `info()`, `describe()`, `isna().sum()`.

З pandas 3 текст має власний тип `str`, а не `object`.

## 2. Вибрати

```python
import pandas as pd

df = pd.read_csv("orders.csv", parse_dates=["day"])
print(df.loc[df["city"] == "Lviv", ["item", "count"]])
print(df.loc[1, "item"], df.iloc[-1, 1])
print(df.query("price > 3 and city != 'Odesa'")["item"].tolist())
```

```text
▶   item  count
▶ 0  tea      2
▶ 2  jam      4
▶ jam Odesa
▶ ['jam', 'jam']
```

- `df["x"]` — стовпець; `df[["x", "y"]]` — таблиця.
- `loc` — за мітками (кінець **включено**), `iloc` — за номерами.
- Умови: `&`, `|`, `~` і дужки.

## 3. Нові стовпці

```python
import pandas as pd

df = pd.read_csv("orders.csv", parse_dates=["day"])
df = df.assign(
    price=lambda d: d["price"].fillna(d.groupby("item")["price"].transform("median")),
    total=lambda d: d["price"] * d["count"],
    month=lambda d: d["day"].dt.strftime("%Y-%m"),
)
print(df[["city", "price", "total", "month"]])
```

```text
▶     city  price  total    month
▶ 0   Lviv   3.00   6.00  2026-01
▶ 1   Kyiv   5.00   5.00  2026-01
▶ 2   Lviv   5.50  22.00  2026-01
▶ 3   Kyiv   3.25   9.75  2026-02
▶ 4  Odesa   3.50   3.50  2026-02
```

Текст — через `.str`, дати — через `.dt`. `transform` повертає стільки ж рядків, скільки було: кожному — значення його групи.

З pandas 3 будь-який вибір поводиться як **копія**. `df[df.x > 0]["y"] = 1` нічого не змінить; пишіть `df.loc[df.x > 0, "y"] = 1`.

## 4. Групувати

Поділити → порахувати → зібрати:

```python
import pandas as pd

df = pd.read_csv("orders.csv")
print(df.groupby("city").agg(orders=("item", "size"), pieces=("count", "sum"), best=("price", "max")))
print(df.pivot_table(index="city", columns="item", values="count", aggfunc="sum", fill_value=0))
```

```text
▶        orders  pieces  best
▶ city
▶ Kyiv        2       4   5.0
▶ Lviv        2       6   5.5
▶ Odesa       1       1   3.5
▶ item   jam  tea
▶ city
▶ Kyiv     1    3
▶ Lviv     4    2
▶ Odesa    0    1
```

| Метод | Повертає |
|---|---|
| `agg` | рядок на групу |
| `transform` | рядок на рядок |
| `filter` | деякі групи цілком |

## 5. З'єднати

```python
import pandas as pd

orders = pd.DataFrame({"city": ["Lviv", "Kyiv", "Rivne"], "sum": [28, 5, 1]})
cities = pd.DataFrame({"city": ["Lviv", "Kyiv", "Odesa"], "region": ["west", "north", "south"]})
print(orders.merge(cities, on="city", how="left", validate="many_to_one", indicator=True))
twice = pd.concat([cities, cities.head(1)])
orders.merge(twice, on="city", validate="many_to_one")
```

```text
▶     city  sum region     _merge
▶ 0   Lviv   28   west       both
▶ 1   Kyiv    5  north       both
▶ 2  Rivne    1    NaN  left_only
💥 рядок 7: pandas.errors.MergeError: Merge keys are not unique in right dataset; not a many-to-one merge
```

`validate` рятує від найтихішої помилки: повтор у довіднику **подвоює** рядки, і сума бреше.

## 6. Час

```python
import pandas as pd

s = pd.Series(range(6), index=pd.date_range("2026-01-29", periods=6))
print(s.resample("MS").sum())
print(s.rolling(3).mean().tolist())
print(s["2026-02"].tolist(), s.shift(1).iloc[:2].tolist(), s.diff().iloc[-1])
```

```text
▶ 2026-01-01     3
▶ 2026-02-01    12
▶ Freq: MS, dtype: int64
▶ [nan, nan, 1.0, 2.0, 3.0, 4.0]
▶ [3, 4, 5] [nan, 0.0] 1.0
```

## 7. Форма таблиці

**Охайні дані**: кожна змінна — стовпець, кожне спостереження — рядок. Широку таблицю «місяці в стовпцях» розгортають:

```python
import pandas as pd

wide = pd.DataFrame({"city": ["Lviv", "Kyiv"], "jan": [1, 2], "feb": [3, 4]})
long = wide.melt(id_vars="city", var_name="month", value_name="sales")
print(long)
print(long.pivot(index="city", columns="month", values="sales").loc["Kyiv", "feb"])
```

```text
▶    city month  sales
▶ 0  Lviv   jan      1
▶ 1  Kyiv   jan      2
▶ 2  Lviv   feb      3
▶ 3  Kyiv   feb      4
▶ 4
```

## 8. Графік

```python
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt

months = ["Jan", "Feb", "Mar", "Apr"]
sales = [12, 18, 15, 24]
fig, ax = plt.subplots(figsize=(6, 3.5), layout="constrained")
ax.plot(months, sales, marker="o")
ax.annotate("new shop", ("Apr", 24), xytext=(-60, -5), textcoords="offset points")
ax.set(title="Sales grew after the new shop", ylabel="thousand UAH", ylim=(0, None))
ax.spines[["top", "right"]].set_visible(False)
fig.savefig("sales.svg")
print(ax.get_ylim()[0], len(ax.lines))
```

```text
▶ 0.0 1
```

- `fig, ax = plt.subplots()` і методи `ax`: ясно, що малюємо й де.
- Порівнювати — стовпчики (вісь **від нуля**), зміна в часі — лінія, зв'язок двох величин — точки, розподіл — гістограма.
- Заголовок каже **висновок**, осі — одиниці.

## Ключовий приклад: частка міста у продажах місяця

**Спосіб 1 — цикл `iterrows`.** Повільно, і типи губляться.

**Спосіб 2 — два `groupby` і `merge`.** Правильно, довго.

**Спосіб 3 — `transform`:** сума місяця поруч із кожним рядком.

```python
import pandas as pd

df = pd.DataFrame({
    "month": ["01", "01", "01", "02", "02"],
    "city": ["Lviv", "Kyiv", "Lviv", "Kyiv", "Lviv"],
    "total": [10, 30, 20, 40, 10],
})
g = df.groupby(["month", "city"], as_index=False)["total"].sum()

months = g.groupby("month", as_index=False)["total"].sum().rename(columns={"total": "all"})
two = g.merge(months, on="month").eval("total / all")

g["share"] = g["total"] / g.groupby("month")["total"].transform("sum")
print(g)
print((g["share"] == two).all(), g.groupby("month")["share"].sum().tolist())
```

```text
▶   month  city  total  share
▶ 0    01  Kyiv     30    0.5
▶ 1    01  Lviv     30    0.5
▶ 2    02  Kyiv     40    0.8
▶ 3    02  Lviv     10    0.2
▶ True [1.0, 1.0]
```

Останній рядок — перевірка: частки в кожному місяці дають 1.

**Урок:** після кожного кроку питайте себе: «скільки має бути рядків і яка має бути сума?» — і перевіряйте.

## Кілька способів зрозуміти

- **Excel без мишки.** Формула на весь стовпець відразу.
- **SQL.** `loc` — `WHERE`, `groupby` — `GROUP BY`, `merge` — `JOIN`, `transform` — віконна функція.
- **Словник стовпців.** `DataFrame` — словник із масивів спільної довжини.

## Передбачте

1. `df["a"] + df["b"]` для рядів із різними індексами?

*Міркування:* складаються за **мітками**, а не за порядком; де пари немає — `NaN`.

2. Середнє з `NaN`?

*Міркування:* пропуски ігноруються. Але `NaN == NaN` хибне: шукайте через `isna()`.

3. Стовпець цілих із одним пропуском?

*Міркування:* стане `float64`. Цілі з пропусками — тип `Int64`.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `apply(f, axis=1)`, `iterrows` | у сотні разів повільніше | дія над стовпцями |
| `df[…]["y"] = 1` | нічого не змінює | `df.loc[…, "y"] = 1` |
| `merge` без `validate` | подвоєні рядки | `validate=` |
| Індекс (ZIP, телефон) прочитано числом | зникли нулі | `dtype={"zip": "string"}` |
| Усе в одному вузлі графіка | каша | один графік — одна думка |

## Шпаргалка

- `read_csv(parse_dates, dtype)`, `info`, `isna().sum()`.
- `loc[умова, стовпці]`, `assign`, `query`.
- `groupby().agg(name=("col", "sum"))`, `transform`.
- `merge(how, validate)`, `melt`, `pivot_table`, `resample`.
- `fig, ax = plt.subplots(layout="constrained")`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Запишіть у pandas: `SELECT city, SUM(count) FROM orders WHERE price > 3 GROUP BY city ORDER BY 2 DESC`.

```python
import pandas as pd

df = pd.read_csv("orders.csv")
print(df[df["price"] > 3].groupby("city")["count"].sum().sort_values(ascending=False))
```

### Рівень 2. Знайти

**2.** Чому сума більша, ніж мала б бути?

```python
orders.merge(customers, on="email")["total"].sum()
```

### Рівень 3. Написати

**3.** Для кожного міста — найдорожче замовлення, цілим рядком.

**4.** Знайдіть найдовшу серію днів поспіль для кожного користувача.

**5.** Прочитайте файл, що не влазить у пам'ять, і порахуйте суму за містами.

### Рівень 4. Глибше

**6.** Коли pandas — не той інструмент?

### Відповіді

1. Результат:

   ```text
   ▶ city
   ▶ Lviv     4
   ▶ Kyiv     1
   ▶ Odesa    1
   ▶ Name: count, dtype: int64
   ```

   По одному методу на кожне слово SQL.

2. У `customers` та сама пошта трапляється кілька разів, і кожне замовлення повторилося. `validate="many_to_one"` сказало б про це.

3. Один з розв'язків:

   ```python
   import pandas as pd

   df = pd.read_csv("orders.csv").dropna(subset=["price"])
   print(df.loc[df.groupby("city")["price"].idxmax(), ["city", "item", "price"]])
   ```

   ```text
   ▶     city item  price
   ▶ 1   Kyiv  jam    5.0
   ▶ 2   Lviv  jam    5.5
   ▶ 4  Odesa  tea    3.5
   ```

4. Один з розв'язків:

   ```python
   import pandas as pd

   log = pd.DataFrame({
       "user": ["a"] * 5 + ["b"] * 2,
       "day": pd.to_datetime(["2026-01-01", "2026-01-02", "2026-01-05", "2026-01-06", "2026-01-07", "2026-01-01", "2026-01-03"]),
   })
   log = log.drop_duplicates().sort_values(["user", "day"])
   new_run = log.groupby("user")["day"].diff() != pd.Timedelta(days=1)
   print(log.groupby(["user", new_run.cumsum()]).size().groupby("user").max())
   ```

   ```text
   ▶ user
   ▶ a    3
   ▶ b    1
   ▶ dtype: int64
   ```
   Прийом «острівці»: нова серія починається там, де різниця не один день; накопичена сума дає серії номер.

5. Один з розв'язків:

   ```python
   import pandas as pd

   total = None
   for chunk in pd.read_csv("orders.csv", usecols=["city", "count"], chunksize=2):
       part = chunk.groupby("city")["count"].sum()
       total = part if total is None else total.add(part, fill_value=0)
   print(total.astype(int).to_dict())
   ```

   ```text
   ▶ {'Kyiv': 4, 'Lviv': 6, 'Odesa': 1}
   ```
   Для справді великого зручніші Polars (`scan_csv`) або DuckDB: вони самі ділять роботу й ядра.

6. Дані вже в базі — рахуйте в SQL; більші за пам'ять — DuckDB, Polars; кілька сотень рядків і проста логіка — `csv` зі словниками; постійно змінювані дані — база.
