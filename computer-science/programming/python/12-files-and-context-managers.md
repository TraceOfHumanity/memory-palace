# Python: файли й `with`

Файл, замок, з'єднання з базою, тимчасова тека — усе, що відкрили, треба закрити, навіть коли посередині сталася помилка. `with` робить це за вас. Разом із ним — `pathlib`, після якого шляхи перестають бути рядками.

Пов'язані нотатки: [04-strings-and-bytes.md](04-strings-and-bytes.md), [11-exceptions.md](11-exceptions.md), [21-dates-and-data-formats.md](21-dates-and-data-formats.md), [31-scripts-and-automation.md](31-scripts-and-automation.md), [[16 Файлова система зсередини]], [[Python — зміст]].

---

## 1. Читати й писати

```python
with open("notes.txt", "w", encoding="utf-8") as f:
    f.write("перший\nдругий\n")
    print("third", file=f)

with open("notes.txt", encoding="utf-8") as f:
    for number, line in enumerate(f, 1):
        print(number, line.rstrip("\n"))

print(f.closed)
```

```text
▶ 1 перший
▶ 2 другий
▶ 3 third
▶ True
```

| Режим | Дія |
|---|---|
| `"r"` | читати (типово) |
| `"w"` | **стерти** й писати |
| `"a"` | дописувати |
| `"x"` | створити; помилка, якщо є |
| `+ "b"` | байти, а не текст |

Файл — ітератор рядків: гігабайти не потрапляють у пам'ять. `f.read()` — усе одразу, `f.readlines()` майже ніколи не потрібен.

`encoding="utf-8"` пишіть завжди: до версії 3.15 типове кодування залежало від системи.

## 2. `pathlib`

```python
from pathlib import Path

base = Path("project")
(base / "src" / "deep").mkdir(parents=True, exist_ok=True)
(base / "src" / "main.py").write_text("print(1)\n", encoding="utf-8")
(base / "src" / "deep" / "util.py").write_text("", encoding="utf-8")
(base / "readme.md").write_text("# Hi", encoding="utf-8")

p = base / "src" / "main.py"
print(p, p.name, p.stem, p.suffix, p.parent)
print(p.exists(), p.is_dir(), p.stat().st_size, p.read_text(encoding="utf-8").strip())
print(sorted(str(x) for x in base.rglob("*.py")))
print(p.with_suffix(".txt"), p.relative_to(base), p.parts)
```

```text
▶ project/src/main.py main.py main .py project/src
▶ True False 9 print(1)
▶ ['project/src/deep/util.py', 'project/src/main.py']
▶ project/src/main.txt src/main.py ('project', 'src', 'main.py')
```

`/` склеює шляхи на будь-якій системі. `Path(__file__).parent` — тека цього файлу; так знаходять файли поруч зі скриптом, звідки б його не запустили.

Перейменувати — `p.rename(q)`, замінити наявний — `p.replace(q)`, видалити — `p.unlink(missing_ok=True)`. Копіювати дерева — `shutil.copytree`, видаляти — `shutil.rmtree` (обережно: без кошика).

## 3. Що робить `with`

```python
class Door:
    def __enter__(self):
        print("open")
        return self

    def __exit__(self, kind, error, trace):
        print("close", kind.__name__ if kind else None)
        return False

with Door():
    print("inside")

with Door():
    raise ValueError("oops")
```

```text
▶ open
▶ inside
▶ close None
▶ open
▶ close ValueError
💥 рядок 15: ValueError: oops
```

`__exit__` кличуть **завжди**: після звичайного кінця, `return`, `break`, винятку. Повернути істину — погасити виняток; майже завжди це помилка.

## 4. Контекст із генератора

```python
from contextlib import contextmanager
import os

@contextmanager
def working_directory(path):
    before = os.getcwd()
    os.chdir(path)
    try:
        yield path
    finally:
        os.chdir(before)

os.mkdir("inner")
with working_directory("inner"):
    print(os.path.basename(os.getcwd()))
print(os.path.basename(os.getcwd()) == "inner")
```

```text
▶ inner
▶ False
```

До `yield` — вхід, після — вихід. `try/finally` обов'язковий: виняток із тіла прилітає саме в `yield`.

## 5. Кілька разом і готові

```python
import tempfile
from contextlib import redirect_stdout, suppress
from io import StringIO
from pathlib import Path

with (
    tempfile.TemporaryDirectory() as folder,
    open(Path(folder) / "a.txt", "w", encoding="utf-8") as f,
):
    f.write("x")
    print(Path(folder).exists())
print(Path(folder).exists())

buffer = StringIO()
with redirect_stdout(buffer):
    print("captured")
print(repr(buffer.getvalue()))

with suppress(FileNotFoundError):
    Path("nope").unlink()
```

```text
▶ True
▶ False
▶ 'captured\n'
```

Закриваються у зворотному порядку. `StringIO` та `BytesIO` — файли в пам'яті: функцію, що приймає файл, перевіряють без диска.

## 6. Байти

```python
from pathlib import Path

Path("data.bin").write_bytes(bytes(range(10)))
with open("data.bin", "rb") as f:
    print(f.read(3), f.tell())
    f.seek(-2, 2)
    print(f.read())
```

```text
▶ b'\x00\x01\x02' 3
▶ b'\x08\t'
```

Картинки, архіви, усе не текстове — з `"b"`. Структури розбирає модуль `struct`.

## 7. Записати безпечно

Програму вбили посеред запису — лишилася половина файлу. Пишіть поруч і підміняйте:

```python
import os
import tempfile
from pathlib import Path

def save(path, text):
    path = Path(path)
    fd, name = tempfile.mkstemp(dir=path.parent, prefix=path.name)
    try:
        with open(fd, "w", encoding="utf-8") as f:
            f.write(text)
            f.flush()
            os.fsync(f.fileno())
        os.replace(name, path)
    except BaseException:
        os.unlink(name)
        raise

save("config.json", "{}")
save("config.json", '{"a": 1}')
print(Path("config.json").read_text(), len(list(Path(".").glob("config.json*"))))
```

```text
▶ {"a": 1} 1
```

`os.replace` неподільна: читач бачить або старий, або новий. Чому саме так — у [C: файли на рівні системи](../c/26-files-and-descriptors.md).

## Ключовий приклад: найдовший рядок великого файлу

**Спосіб 1 — `read().split("\n")`.** Файл у пам'яті двічі.

**Спосіб 2 — `max(f, key=len)`.** Рядок за рядком, у пам'яті один.

**Спосіб 3 — і файл, і обробка окремо:** функція приймає будь-яке ітероване з рядків.

```python
from io import StringIO

def longest(lines):
    return max((line.rstrip("\n") for line in lines), key=len, default="")

with open("text.txt", "w", encoding="utf-8") as f:
    f.writelines(f"{'x' * (n % 7)}{n}\n" for n in range(100))

with open("text.txt", encoding="utf-8") as f:
    print(longest(f))
print(longest(StringIO("a\nbbb\ncc")), repr(longest([])))
```

```text
▶ xxxxxx13
▶ bbb ''
```

**Урок:** приймайте **потік рядків**, а не ім'я файлу. Тоді функція працює з файлом, мережею, архівом і тестом.

## Кілька способів зрозуміти

- **Двері з доводчиком.** Пройшли — самі зачинилися, хоч би ви вибігли.
- **Дужки.** `with` — відкривна й закривна дужка для дій.
- **Оренда.** Узяли ключ — повернули ключ, навіть якщо вечірка не вдалася.

## Передбачте

1. `open("a.txt", "w")` на важливому файлі, а далі помилка до `write`. Що у файлі?

*Міркування:* нічого: стерто в мить відкриття.

2. `lines = (l for l in f)` усередині `with`, а використали після?

*Міркування:* `ValueError: I/O operation on closed file`: генератор лінивий.

3. Записали 3 символи `f.write("abc")` і відразу подивилися файл іншою програмою?

*Міркування:* можливо, порожньо: дані в буфері до `flush` або закриття.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `open` без `with` | незакритий файл, втрачений хвіст | `with` |
| Без `encoding` | різне на різних системах | `encoding="utf-8"` |
| `"a" + "/" + "b"` | неправильно на Windows, подвійні `/` | `Path("a") / "b"` |
| `line` із `\n` на кінці | порівняння не збігається | `rstrip("\n")` |
| `contextmanager` без `finally` | не прибирає після винятку | `try/finally` навколо `yield` |

## Шпаргалка

- `with open(p, encoding="utf-8") as f: for line in f:`.
- `Path`: `/`, `read_text`, `write_text`, `rglob`, `mkdir(parents=True, exist_ok=True)`.
- `@contextmanager` + `try/finally`.
- `TemporaryDirectory`, `StringIO`, `suppress`.
- Безпечно: тимчасовий поруч → `os.replace`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Який режим: а) дописати в журнал; б) створити, але не затерти; в) прочитати PNG?

**2.** Що дасть `Path("/a/b") / "/c"`?

```python
from pathlib import PurePosixPath as P
P("/a/b") / "/c"
P("a/b/../c").parts
```

### Рівень 2. Прокрутіть у голові

**3.** У якому порядку надрукується?

```python
from contextlib import contextmanager


@contextmanager
def step(name):
    print("in", name)
    try:
        yield
    finally:
        print("out", name)


with step("a"), step("b"):
    print("body")
```

### Рівень 3. Написати

**4.** Порахуйте розмір теки за розширеннями файлів.

**5.** Напишіть контекст `timer`, що дає час і після виходу.

**6.** Скопіюйте великий файл шматками й порахуйте його SHA-256 за один прохід.

### Рівень 4. Глибше

**7.** Чому `with open(…)` кращий за сподівання, що файл закриє збирач сміття?

**8.** Навіщо `newline=""` для CSV?

### Відповіді

1. `"a"`, `"x"`, `"rb"`.

2. Результат:

   ```text
   ▶ PurePosixPath('/c')
   ▶ ('a', 'b', '..', 'c')
   ```

   Абсолютний шлях праворуч **замінює** все. Тому ім'я від користувача не можна просто приклеїти. І `..` сам не зникає: потрібен `resolve()`.

3. Результат:

   ```text
   ▶ in a
   ▶ in b
   ▶ body
   ▶ out b
   ▶ out a
   ```

   `with a, b` — те саме, що вкладені: останній відкритий закривається першим.

4. Один з розв'язків:

   ```python
   from collections import Counter
   from pathlib import Path

   root = Path("tree")
   (root / "in").mkdir(parents=True)
   (root / "a.txt").write_text("12345")
   (root / "in" / "b.txt").write_text("123")
   (root / "in" / "c.md").write_text("1")

   sizes = Counter()
   for p in root.rglob("*"):
       if p.is_file():
           sizes[p.suffix] += p.stat().st_size
   print(sizes.most_common())
   ```

   ```text
   ▶ [('.txt', 8), ('.md', 1)]
   ```

5. Один з розв'язків:

   ```python
   import time

   class timer:
       def __enter__(self):
           self.start = time.perf_counter()
           return self

       def __exit__(self, *error):
           self.seconds = time.perf_counter() - self.start

   with timer() as t:
       sum(range(100_000))
   print(0 < t.seconds < 1)
   ```

   ```text
   ▶ True
   ```

6. Один з розв'язків:

   ```python
   import hashlib
   from pathlib import Path

   def copy_with_hash(source, target, size=1 << 16):
       digest = hashlib.sha256()
       with open(source, "rb") as a, open(target, "wb") as b:
           while chunk := a.read(size):
               digest.update(chunk)
               b.write(chunk)
       return digest.hexdigest()

   Path("big").write_bytes(b"ab" * 200_000)
   h = copy_with_hash("big", "copy")
   print(h == hashlib.sha256(Path("copy").read_bytes()).hexdigest(), h[:8])
   ```

   ```text
   ▶ True 32d0c2b3
   ```

7. CPython справді закриє, щойно зникне останнє посилання, але виняток тримає кадр із `f`, а в PyPy це може статися колись. На Windows відкритий файл ще й не можна видалити.

8. У текстовому режимі Python перекладає кінці рядків. Модуль `csv` пише `\r\n` сам, і подвійний переклад на Windows дає порожні рядки. `newline=""` вимикає переклад.
