# Python: середовища й пакети

«У мене працює» здебільшого означає «в мене інша версія бібліотеки». Віртуальне середовище дає кожному проєктові власний набір, lock-файл — точні версії, `pyproject.toml` — один опис усього.

Пов'язані нотатки: [13-modules-and-packages.md](13-modules-and-packages.md), [22-pytest-and-hypothesis.md](22-pytest-and-hypothesis.md), [31-scripts-and-automation.md](31-scripts-and-automation.md), [[Docker — зміст]], [[Python — зміст]].

---

## 1. Віртуальне середовище

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install httpx
```

Це тека з власним `bin/python` і `site-packages`. «Активувати» — лише поставити її `bin` першою в `PATH`; можна й без цього: `.venv/bin/python main.py`.

```python
import sys

print(sys.prefix != sys.base_prefix)
```

```text
▶ True
```

- `.venv` — у `.gitignore`. Її завжди можна зробити знову.
- Перенести теку не можна: шляхи всередині абсолютні.
- `python -m pip`, а не `pip`: видно, **якому** Python встановлюєте.
- Системний Python не чіпайте: сучасні системи й самі відмовлять (`externally-managed-environment`).

## 2. `uv`

Один швидкий інструмент замість `pip`, `venv`, `pyenv`, `pipx`:

| Команда | Дія |
|---|---|
| `uv init shop` | новий проєкт |
| `uv add httpx`, `uv add --dev pytest` | залежність у `pyproject.toml` і lock |
| `uv sync` | середовище точно за `uv.lock` |
| `uv run pytest` | виконати в середовищі, спершу синхронізувавши |
| `uv python install 3.14` | сама версія Python |
| `uvx ruff check` | інструмент без встановлення |

У файлі-скрипті залежності можна описати просто в заголовку, тоді `uv run script.py` підготує все сам:

```text
# /// script
# requires-python = ">=3.14"
# dependencies = ["httpx"]
# ///
```

## 3. `pyproject.toml`

```toml
[project]
name = "shop"
version = "0.1.0"
requires-python = ">=3.12"
dependencies = ["httpx>=0.27,<1"]

[project.scripts]
shop = "shop.cli:main"

[dependency-groups]
dev = ["pytest", "mypy", "ruff"]

[build-system]
requires = ["hatchling"]
build-backend = "hatchling.build"

[tool.pytest.ini_options]
testpaths = ["tests"]
```

`project.scripts` дає команду `shop`, що викликає `main()` із `shop/cli.py`.

## 4. Версії

| Запис | Дозволено |
|---|---|
| `>=1.4,<2` | від 1.4 до двійки |
| `~=1.4.2` | `>=1.4.2,<1.5` |
| `==1.4.2` | лише ця |
| `!=1.5` | крім цієї |

- **Бібліотека** — широкі межі: інакше двоє ваших користувачів не вживуться разом.
- **Застосунок** — ті самі межі плюс **lock-файл** з точними версіями й хешами всіх, навіть непрямих залежностей.

У Python в одному середовищі може бути лише **одна** версія пакета. `npm` кладе кілька поруч, тут конфлікт треба розв'язати.

```python
from packaging.version import Version
from packaging.specifiers import SpecifierSet
Version("1.10") > Version("1.9"), "1.10" > "1.9"
"1.5.1" in SpecifierSet("~=1.4"), "1.5.1" in SpecifierSet("~=1.4.2")
```

```text
▶ (True, False)
▶ (True, False)
```

## 5. Зібрати пакет

```text
wheel (.whl) — готове до копіювання; zip-архів
sdist (.tar.gz) — джерела, які ще треба зібрати
```

`pyproject.toml`

```toml
[project]
name = "hello-shop"
version = "0.1.0"

[project.scripts]
hello-shop = "hello_shop:main"
```

`src/hello_shop/__init__.py`

```python
def main():
    print("hello from the package")
```

```sh
python3 -c "import hello_shop" 2>&1 | tail -1
```

```text
ModuleNotFoundError: No module named 'hello_shop'
```

Поки не встановлено, імпорту немає: це й перевіряє розкладка `src`. Далі:

```bash
python -m pip install -e .
hello-shop
python -m build
```

`-e` (editable) — встановити посиланням: правки в коді видно відразу. `build` кладе `.whl` і `.tar.gz` у `dist/`. Публікують із GitHub Actions через **Trusted Publishing**: без довгоживучого токена.

Чому деякі wheel мають у назві `cp314-macosx_11_0_arm64`: усередині скомпільований код, і він годиться лише для цієї версії й системи. `py3-none-any` — чистий Python, для всіх.

## 6. Якість: ruff

`messy.py`

```python
import os, sys
def f(x,y = []):
    if x == None: return y
    try:
        return sys.argv
    except:
        pass
```

```sh
ruff format --diff messy.py 2>/dev/null | grep "^+" | head -6
ruff check --select E,F,B --output-format concise messy.py
```

```text
$ ruff format --diff messy.py 2>/dev/null | grep "^+" | head -6
+++ messy.py
+
+
+def f(x, y=[]):
+    if x == None:
+        return y
$ ruff check --select E,F,B --output-format concise messy.py
messy.py:1:1: E401 [*] Multiple imports on one line
messy.py:1:8: F401 [*] `os` imported but unused
messy.py:2:13: B006 Do not use mutable data structures for parameter defaults
messy.py:3:13: E711 Comparison to `None` should be `cond is None`
messy.py:3:17: E701 Multiple statements on one line (colon)
messy.py:6:5: E722 Do not use bare `except`
Found 6 errors.
[*] 2 fixable with `--fix` (2 unsafe fixes available with `--fix --unsafe-fixes`).
↩ код виходу: 1
```

Форматувач і перевірник в одному. Набір правил вибирають у `pyproject.toml`: `[tool.ruff.lint] select = ["E", "F", "B", "I", "UP"]`. `B006` — той самий список за замовчуванням, `E722` — голий `except`.

## 7. Образ Docker

```text
FROM python:3.14-slim
COPY --from=ghcr.io/astral-sh/uv /uv /bin/uv
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --locked --no-dev --no-install-project
COPY . .
RUN uv sync --locked --no-dev
CMD [".venv/bin/python", "-m", "shop"]
```

Спершу залежності, потім код: зміна коду не змушує встановлювати все знову.

## Ключовий приклад: новий розробник запускає проєкт

**Спосіб 1 — «постав, що попросить».** Кожна помилка імпорту — ще один `pip install`; версії випадкові.

**Спосіб 2 — `pip freeze > requirements.txt`.** Відтворювано, але не видно, що просили ви, а що підтяглося.

**Спосіб 3 — `pyproject.toml` + lock.** Наміри окремо, точний знімок окремо; `uv sync` — одна команда.

```python
direct = {"httpx": ">=0.27,<1"}
locked = {"httpx": "0.29.0", "httpcore": "1.0.9", "certifi": "2026.1.1"}
print("asked for:", sorted(direct))
print("came along:", sorted(locked.keys() - direct.keys()))
```

```text
▶ asked for: ['httpx']
▶ came along: ['certifi', 'httpcore']
```

**Урок:** зберігайте **і намір, і факт**. Намір оновлюють люди, факт — інструмент.

## Кілька способів зрозуміти

- **Окремі шухляди.** Кожен проєкт має свою; інструменти не позичають.
- **Рецепт і чек.** `pyproject` — рецепт («борошно»), lock — чек («борошно такої фірми, партія 12»).
- **PATH.** Активація — лише питання «чий `python` знайдеться першим».

## Передбачте

1. Встановили бібліотеку, а `import` каже, що її немає. Перше, що перевірити?

*Міркування:* `which python` і `python -m pip --version`: майже завжди це різні Python.

2. Видалили `.venv`. Що втрачено?

*Міркування:* нічого, якщо є lock.

3. Пакет зветься `beautifulsoup4`, а імпорт — `bs4`. Чому?

*Міркування:* назва на PyPI й назва модуля незалежні. Тому помилка в назві може встановити **чужий** пакет: перевіряйте.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `sudo pip install` | зламані програми системи | venv |
| `.venv` у git | сотні мегабайтів, чужі шляхи | `.gitignore` |
| Без lock у застосунку | завтра інші версії | `uv.lock` |
| `==` у бібліотеці | конфлікти в користувачів | межі |
| `pip install` у середовищі `uv` | lock не знає | `uv add` |

## Шпаргалка

- `python3 -m venv .venv`; `uv init`, `add`, `sync`, `run`.
- `pyproject.toml`: `dependencies`, `scripts`, `dependency-groups`, `build-system`.
- `~=1.4.2` = `>=1.4.2,<1.5`.
- `pip install -e .`; `ruff format`, `ruff check`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що дозволяє `~=2.1`? А `~=2.1.0`?

```python
from packaging.specifiers import SpecifierSet
[v for v in ["2.0", "2.1", "2.9", "3.0"] if v in SpecifierSet("~=2.1")]
[v for v in ["2.1.0", "2.1.9", "2.2"] if v in SpecifierSet("~=2.1.0")]
```

### Рівень 2. Знайти

**2.** `ModuleNotFoundError: No module named 'shop'` у тестах, хоч тека `src/shop` є. Чому й що робити?

### Рівень 3. Написати

**3.** Напишіть перевірку, чи всі імпорти теки є в `dependencies`.

**4.** Програма має показати власну версію, не дублюючи її в коді.

### Рівень 4. Глибше

**5.** Чому встановлення sdist небезпечніше за wheel?

**6.** Що таке Trusted Publishing і від чого рятує?

### Відповіді

1. Результат:

   ```text
   ▶ ['2.1', '2.9']
   ▶ ['2.1.0', '2.1.9']
   ```

   Змінювати можна лише **останню** названу частину й далі.

2. `src` не в `sys.path`, і це навмисно. Встановіть проєкт: `pip install -e .` або `uv sync`.

3. Один з розв'язків:

   ```python
   import ast
   import sys
   from pathlib import Path

   Path("app").mkdir()
   Path("app/main.py").write_text("import os\nimport httpx\nfrom numpy.linalg import norm\nfrom .local import x\n")

   def third_party(folder):
       names = set()
       for path in Path(folder).rglob("*.py"):
           for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
               if isinstance(node, ast.Import):
                   names |= {a.name.split(".")[0] for a in node.names}
               elif isinstance(node, ast.ImportFrom) and node.level == 0:
                   names.add(node.module.split(".")[0])
       return names - sys.stdlib_module_names

   print(sorted(third_party("app") - {"httpx"}))
   ```

   ```text
   ▶ ['numpy']
   ```

4. Один з розв'язків:

   ```python
   from importlib.metadata import PackageNotFoundError, version

   def app_version(name):
       try:
           return version(name)
       except PackageNotFoundError:
           return "dev"

   print(app_version("hello-shop"), app_version("pytest").split(".")[0])
   ```

   ```text
   ▶ dev 9
   ```

5. Wheel лише розпаковують, а sdist **збирають**, тобто виконують чужий код на вашій машині. Дозволити тільки готові: `--only-binary :all:`.

6. PyPI довіряє короткоживучому підпису від GitHub Actions саме вашого репозиторію. Немає постійного токена — нічого вкрасти.
