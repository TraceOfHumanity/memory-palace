# Python: модулі й пакети

Модуль — це файл, пакет — тека. Просто, доки `import` не каже `ModuleNotFoundError` на файл, який лежить поруч, або `cannot import name` про ім'я, яке там точно є. Обидві загадки зникають, коли знати, що саме робить `import`.

Пов'язані нотатки: [01-python-overview.md](01-python-overview.md), [24-environments-and-packaging.md](24-environments-and-packaging.md), [08-python-functions.md](08-python-functions.md), [модулі в JS](../js/common/modules.md), [[Python — зміст]].

---

## 1. Що робить `import`

`shapes.py`

```python
print("loading shapes")

PI = 3.14
_secret = "internal"

def area(r):
    return PI * r * r
```

```python
import sys

import shapes
import shapes as s
from shapes import PI, area

print(area(1), s is shapes, "shapes" in sys.modules)
shapes.PI = 3
print(PI, area(1))
```

```text
▶ loading shapes
▶ 3.14 True True
▶ 3.14 3
```

1. Чи є в `sys.modules`? Є — беремо звідти.
2. Немає — шукаємо файл, створюємо об'єкт-модуль, **виконуємо код згори вниз**, кладемо в `sys.modules`.
3. Прив'язуємо ім'я.

`from shapes import PI` чіпляє **нове ім'я** до поточного значення. Тому зміна `shapes.PI` не торкнулася `PI`, але торкнулася `area`: вона шукає `PI` у своєму модулі. У JavaScript імпорт — живий зв'язок, тут — ні.

## 2. Де шукають

`sys.path` по черзі: тека **запущеного скрипту** (або поточна для `-m`), `PYTHONPATH`, стандартна бібліотека, `site-packages` активного середовища.

Перша знахідка виграє. Тому ваш `random.py` поруч зі скриптом зламає всіх, хто імпортує `random`.

## 3. Пакет

`shop/__init__.py`

```python
from shop.cart import Cart

__all__ = ["Cart"]
```

`shop/cart.py`

```python
from .prices import price_of

class Cart:
    def __init__(self):
        self.items = []

    def add(self, name):
        self.items.append(name)

    def total(self):
        return sum(price_of(name) for name in self.items)
```

`shop/prices.py`

```python
_PRICES = {"tea": 3, "jam": 5}

def price_of(name):
    return _PRICES[name]
```

`shop/__main__.py`

```python
from shop import Cart

cart = Cart()
cart.add("tea")
print("demo total", cart.total())
```

```python
from shop import Cart
import shop.prices

c = Cart()
c.add("tea")
c.add("jam")
print(c.total(), shop.prices.price_of("jam"), shop.__name__, shop.prices.__package__)
```

```text
▶ 8 5 shop shop
```

- `__init__.py` виконується під час першого імпорту пакета; у ньому збирають **публічне обличчя**.
- `from .prices` — відносно цього пакета, `..` — на рівень вище. Абсолютні читаються краще; відносні не ламаються від перейменування пакета.
- `__main__.py` робить пакет запускним.

```sh
python3 -m shop
python3 shop/cart.py
```

```text
$ python3 -m shop
demo total 3
$ python3 shop/cart.py
Traceback (most recent call last):
  File "/app/shop/cart.py", line 1, in <module>
    from .prices import price_of
ImportError: attempted relative import with no known parent package
↩ код виходу: 1
```

Друге впало: файл, запущений напряму, — просто `__main__`, без пакета, і крапка йому ні про що не каже. Запускайте **через `-m`** з кореня проєкту.

## 4. Коло імпортів

`orders.py`

```python
from users import name_of

def order_for(user):
    return f"order of {name_of(user)}"
```

`users.py`

```python
from orders import order_for

def name_of(user):
    return user.title()

def history(user):
    return [order_for(user)]
```

```python
import orders
```

```text
💥 рядок 1: ImportError: cannot import name 'order_for' from 'orders' (consider renaming '/app/orders.py' if it has the same name as a library you intended to import)
```

`orders` почав виконуватися → пішов по `users` → той просить `order_for` у ще недописаного `orders`. Ліки, від найкращих:

1. **Спільне — у третій модуль.** Коло зазвичай каже, що межі проведено не там.
2. `import orders` замість `from orders import …`: ім'я шукається лише під час виклику.
3. Імпорт усередині функції.
4. Для самих анотацій — `if TYPE_CHECKING:`.

## 5. Публічне й приватне

Приватного немає, є домовленість: `_name` — «не чіпай, може змінитися». `__all__` перелічує, що бере `from x import *` і що вважати публічним.

`import *` у робочому коді не пишуть: незрозуміло, звідки що взялося, і чужі імена перекривають ваші.

## 6. Лінивість і час запуску

Імпорт виконує код, тож важкі бібліотеки сповільнюють старт. Поміряти: `python3 -X importtime main.py`. Для програм командного рядка рідкісне й важке імпортують усередині функції. У 3.15 є ще й явний `lazy import`.

```python
import importlib

name = "json"
module = importlib.import_module(name)
print(module.dumps({"a": 1}))
```

```text
▶ {"a": 1}
```

`import_module` — для плагінів, чиї назви відомі лише під час роботи.

## 7. Файли поруч із кодом

`shop/data/hello.txt`

```text
hi from data
```

```python
from importlib.resources import files

print(files("shop").joinpath("data/hello.txt").read_text(encoding="utf-8").strip())
```

```text
▶ hi from data
```

Працює й тоді, коли пакет установлено або він у zip-архіві.

## 8. Як розкласти проєкт

```text
project/
├── pyproject.toml
├── src/
│   └── shop/
│       ├── __init__.py
│       ├── __main__.py
│       ├── cart.py
│       └── prices.py
└── tests/
    └── test_cart.py
```

Тека `src` навмисна: без неї тести імпортували б файли поруч, а не встановлений пакет, і не помітили б, що щось забули туди покласти.

## Ключовий приклад: налаштування, доступні всюди

**Спосіб 1 — глобальна змінна в `main.py`.** Імпортувати `main` звідусіль — готове коло.

**Спосіб 2 — модуль `config`.** Модуль виконується раз, отже він — готовий одинак (singleton).

**Спосіб 3 — передавати параметром.** Найдовше писати, найлегше перевіряти: тест дає свої налаштування.

`config.py`

```python
debug = False
```

`service.py`

```python
import config

def status():
    return "debug" if config.debug else "quiet"

def status_of(settings):
    return "debug" if settings["debug"] else "quiet"
```

```python
import config
import service

print(service.status())
config.debug = True
print(service.status(), service.status_of({"debug": False}))
```

```text
▶ quiet
▶ debug quiet
```

**Урок:** `import config`, а потім `config.debug` — видно зміни; `from config import debug` — знімок. А для коду, який варто перевіряти, краще третій спосіб.

## Кілька способів зрозуміти

- **Книжка з полиці.** Перший раз її читають усю, далі користуються конспектом (`sys.modules`).
- **Вітрина.** `__init__.py` — вітрина крамниці, решта — склад.
- **Поштова адреса.** `-m shop.cart` — повна адреса; `shop/cart.py` — просто двері, без вулиці.

## Передбачте

1. Змінили `shapes.py` у відкритому REPL і зробили `import shapes` знову. Що побачите?

*Міркування:* старе: модуль у `sys.modules`. Є `importlib.reload`, але простіше перезапустити.

2. `import a.b` — яке ім'я з'явиться?

*Міркування:* `a`. Звертатися `a.b`. А `import a.b as x` дає `x`.

3. Тест на рівень модуля: `print` у `utils.py` друкує щоразу в тестах. Чому?

*Міркування:* код модуля виконується під час імпорту. Під `if __name__ == "__main__"`.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Файл названо як бібліотека | імпортується не те | інша назва |
| `python3 pkg/module.py` | відносні імпорти падають | `python3 -m pkg.module` |
| `sys.path.append("..")` | працює лише в вас | встановити: `pip install -e .` |
| Робота на верхньому рівні | побічні дії від імпорту | функція `main()` |
| `from config import debug` | старе значення | `import config` |

## Шпаргалка

- Модуль виконується раз; лежить у `sys.modules`.
- `-m пакет.модуль` з кореня.
- `__init__.py` — обличчя, `__main__.py` — запуск.
- Коло → винести спільне.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Чому дорівнює `__name__` у файлі `shop/cart.py`, якщо: а) `import shop.cart`; б) `python3 -m shop.cart`; в) `python3 shop/cart.py`?

### Рівень 2. Прокрутіть у голові

**2.** Що надрукує програма?

`state.py`

```python
items = []
count = 0
```

```python
from state import items, count
import state

items.append(1)
count += 1
print(state.items, state.count)
```

**3.** Чому `import numpy as np` у двадцяти файлах не вантажить numpy двадцять разів?

### Рівень 3. Написати

**4.** Систему плагінів: знайти всі модулі в пакеті `plugins`, що мають функцію `run`, і викликати їх.

**5.** Розірвіть коло з розділу 4, не змінюючи поведінки.

### Рівень 4. Глибше

**6.** Навіщо `if TYPE_CHECKING:`?

**7.** Модуль може підмінити сам себе в `sys.modules`. Де це трапляється?

### Відповіді

1. а) `shop.cart`; б) `__main__` (але `__package__` — `shop`); в) `__main__`, без пакета.

2. `[1] 0`. `append` змінив спільний об'єкт, `+=` перечепив місцеве ім'я.

3. Усі, крім першого, беруть готовий модуль із `sys.modules`.

4. `plugins/hello.py`

   ```python
   def run():
       return "hello"
   ```

   `plugins/broken.py`

   ```python
   value = 1
   ```

   `plugins/time_of_day.py`

   ```python
   def run():
       return "noon"
   ```

   ```python
   import importlib
   import pkgutil

   import plugins

   def discover(package):
       for info in pkgutil.iter_modules(package.__path__):
           module = importlib.import_module(f"{package.__name__}.{info.name}")
           if callable(getattr(module, "run", None)):
               yield info.name, module.run

   print({name: run() for name, run in discover(plugins)})
   ```

   ```text
   ▶ {'hello': 'hello', 'time_of_day': 'noon'}
   ```

5. `names.py`

   ```python
   def name_of(user):
       return user.title()
   ```

   `orders2.py`

   ```python
   from names import name_of

   def order_for(user):
       return f"order of {name_of(user)}"
   ```

   `users2.py`

   ```python
   from names import name_of
   from orders2 import order_for

   def history(user):
       return [order_for(user)]
   ```

   ```python
   from users2 import history

   print(history("ann"))
   ```

   ```text
   ▶ ['order of Ann']
   ```
   Залежності тепер дивляться в один бік: `users2 → orders2 → names`.

6. `typing.TYPE_CHECKING` хибне під час роботи й істинне для перевірника типів. Імпорт лише заради анотацій там не створює ні кола, ні затримки. З 3.14 анотації обчислюються ліниво, тож лапки навколо імен більше не потрібні.

7. У лінивих пакетах: модуль визначає `__getattr__(name)` на верхньому рівні й вантажить частини, коли про них спитали. Так роблять SciPy та інші великі бібліотеки.
