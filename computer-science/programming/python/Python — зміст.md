# Python — зміст

Курс Python від першої програми до нутрощів інтерпретатора, серверів, аналізу даних і двох проєктів: 36 нотаток і 246 задач із відповідями. У кожній нотатці — пояснення, ключовий приклад, розв'язаний кількома способами, розділ «Кілька способів зрозуміти», передбачення з міркуваннями, таблиця типових помилок і шпаргалка.

Як читати приклади: під блоком коду стоїть блок результатів.

- `▶` — що програма надрукувала; у прикладах без `print`, із кількох виразів підряд, — що відповів би REPL на кожен вираз;
- `✗` — виняток у REPL: далі виконується наступний рядок;
- `💥 рядок N` — виняток, що зупинив програму, і рядок блоку, де це сталося;
- `▶ (stderr)` — вивід у потік помилок;
- `↩ код виходу` — ненульовий код завершення.

Назва над блоком, наприклад `cart.py`, — ім'я файлу; наступні блоки можуть його імпортувати. Для команд shell символ `$` позначає команду, якщо їх кілька.

Приклади виконано на CPython 3.14, macOS. Нотатки 01–21, 23, 25–28 потребують здебільшого лише стандартної бібліотеки. Решті потрібні пакети; встановлюйте їх у віртуальне середовище (див. [24-environments-and-packaging.md](24-environments-and-packaging.md)):

```bash
python -m pip install pytest pytest-cov hypothesis mypy ruff packaging numpy pandas matplotlib httpx fastapi sqlalchemy
```

## 1. Основи мови

| Тема | Нотатка | Спирається на |
|---|---|---|
| Огляд мови: що відбувається під час запуску, версії, дзен, порівняння з JavaScript, історія | [01-python-overview.md](01-python-overview.md) | — |
| Об'єкти й імена: посилання, змінюване й незмінне, копії, `is` і `==`, передача аргументів | [02-objects-and-names.md](02-objects-and-names.md) | 01 |
| Числа й логіка: цілі без межі, ділення, `float`, `Decimal`, біти, істинність | [03-numbers-and-booleans.md](03-numbers-and-booleans.md) | 01 |
| Рядки й байти: Unicode, зрізи, форматування, методи, кодування | [04-strings-and-bytes.md](04-strings-and-bytes.md) | 02 |
| Керування і `match`: `if`, `for`, `while`, `else` у циклів, зіставлення зі зразком | [05-control-flow-and-match.md](05-control-flow-and-match.md) | 03, 04 |
| Списки й кортежі: зрізи, розпакування, сортування з ключем, ціна дій | [06-lists-and-tuples.md](06-lists-and-tuples.md) | 02, 05 |
| Словники й множини: групування, живі види, хеші, будова, `Counter` | [07-dicts-and-sets.md](07-dicts-and-sets.md) | 06 |
| Функції: параметри, `*` і `/`, LEGB, замикання, функції як дані | [08-python-functions.md](08-python-functions.md) | 05 |

## 2. Мова в повну силу

| Тема | Нотатка | Спирається на |
|---|---|---|
| Ітератори й генератори: протокол, `yield`, конвеєри, `itertools` | [09-iterators-and-generators.md](09-iterators-and-generators.md) | 06, 08 |
| Декоратори: обгортка, параметри, реєстрація, типи | [10-decorators.md](10-decorators.md) | 08 |
| Винятки: дерево, ланцюжок причин, свої типи, групи, EAFP | [11-exceptions.md](11-exceptions.md) | 05, 08 |
| Файли й `with`: `pathlib`, контекстні менеджери, безпечний запис | [12-files-and-context-managers.md](12-files-and-context-managers.md) | 04, 11 |
| Модулі й пакети: що робить `import`, пакети, коло імпортів, розкладка проєкту | [13-modules-and-packages.md](13-modules-and-packages.md) | 08 |

## 3. Класи й типи

| Тема | Нотатка | Спирається на |
|---|---|---|
| Класи: пошук атрибутів, `@property`, `@classmethod`, `__slots__`, композиція | [14-python-classes.md](14-python-classes.md) | 02, 08 |
| Модель даних: спеціальні методи: рівність, арифметика, контейнери, атрибути | [15-data-model.md](15-data-model.md) | 07, 14 |
| Успадкування й протоколи: MRO, `super`, ABC, `Protocol`, домішки | [16-inheritance-and-protocols.md](16-inheritance-and-protocols.md) | 14, 15 |
| Дескриптори й метакласи: як працюють властивості, методи й ORM; створення класів | [17-descriptors-and-metaclasses.md](17-descriptors-and-metaclasses.md) | 10, 15 |
| Dataclass і Enum: дані без зайвого коду, стани, суми типів | [18-dataclasses-and-enums.md](18-dataclasses-and-enums.md) | 05, 14 |
| Типи: звуження, узагальнені типи, варіантність, mypy | [19-python-type-hints.md](19-python-type-hints.md) | 08, 16 |

## 4. Щоденна робота

| Тема | Нотатка | Спирається на |
|---|---|---|
| Стандартна бібліотека: карта модулів, `heapq`, `bisect`, `re`, `subprocess` | [20-python-standard-library.md](20-python-standard-library.md) | 07, 09 |
| Дати й формати: пояси, переведення годинників, JSON, CSV, TOML | [21-dates-and-data-formats.md](21-dates-and-data-formats.md) | 12 |
| Тести: фікстури, параметри, підміна, властивості, покриття | [22-pytest-and-hypothesis.md](22-pytest-and-hypothesis.md) | 10, 11 |
| Налагодження й журнали: сліди, `breakpoint`, метод пошуку, `logging` | [23-python-debugging-and-logging.md](23-python-debugging-and-logging.md) | 11 |
| Середовища й пакети: venv, uv, `pyproject.toml`, версії, wheel, ruff | [24-environments-and-packaging.md](24-environments-and-packaging.md) | 13 |

## 5. Під капотом

| Тема | Нотатка | Спирається на |
|---|---|---|
| CPython зсередини: байткод, кадри, лічильник посилань, збирач, GIL | [25-cpython-internals.md](25-cpython-internals.md) | 02, 09 |
| Швидкодія: вимірювання, профіль, алгоритм, вбудоване, інші рушії | [26-python-performance.md](26-python-performance.md) | 07, 25 |
| Потоки й процеси: GIL, пули, гонки, черги, збірка без GIL | [27-threads-and-processes.md](27-threads-and-processes.md) | 25, 26 |
| asyncio: корутини, `TaskGroup`, скасування, межі, черга | [28-asyncio.md](28-asyncio.md) | 09, 11 |

## 6. Застосування

| Тема | Нотатка | Спирається на |
|---|---|---|
| NumPy: масиви, вікна й копії, осі, розширення форм | [29-numpy.md](29-numpy.md) | 06, 26 |
| pandas і графіки: вибір, групування, з'єднання, час, графіки | [30-pandas-and-matplotlib.md](30-pandas-and-matplotlib.md) | 21, 29 |
| Скрипти: `argparse`, коди виходу, пробний режим, HTTP, розклад | [31-scripts-and-automation.md](31-scripts-and-automation.md) | 12, 20 |
| FastAPI: адреси, Pydantic, залежності, `def` чи `async def`, сторінки | [32-fastapi.md](32-fastapi.md) | 10, 19, 28 |
| Бази даних: `sqlite3`, SQLAlchemy, транзакції, N+1, міграції | [33-databases-and-sqlalchemy.md](33-databases-and-sqlalchemy.md) | 17, 19 |
| Безпека: межа довіри, параметри, паролі, підписи, межі, таємниці | [34-python-security.md](34-python-security.md) | 12, 32, 33 |

## 7. Проєкти

| Тема | Нотатка | Спирається на |
|---|---|---|
| **Проєкт**: обхід сайту: черга робітників, повтори, тести без мережі | [35-project-async-crawler.md](35-project-async-crawler.md) | 22, 28, 31 |
| **Проєкт**: електронна таблиця: розбирач формул, граф залежностей, частковий перерахунок | [36-project-spreadsheet.md](36-project-spreadsheet.md) | 15, 18, 22 |

## Якою дорогою йти

- **Вивчити мову:** 01–16 поспіль, потім 18 і 22.
- **Аналіз даних:** 01–09, 21, 26, 29, 30.
- **Сервери:** 01–14, 18, 19, 22, 28, 32–34, проєкт 35.
- **Автоматизація:** 01–08, 11, 12, 20, 21, 24, 31.
- **Співбесіда:** 02, 07–10, 14–17, 25–28.
- **Перевірити себе:** напишіть 35 і 36 самі, а тоді звірте.

## Пов'язане

[[C — зміст]], [[SQLite — зміст]], [[PostgreSQL — зміст]], [[Bash — зміст]], [[Docker — зміст]].
