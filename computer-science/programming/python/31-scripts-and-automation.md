# Python: скрипти й автоматизація

Перейменувати тисячу файлів, зібрати звіт, перевірити сторінку щоранку. Для цього Python найкращий, а від «скрипту на вечір» до надійного інструменту — кілька звичок: параметри, коди виходу, пробний режим.

Пов'язані нотатки: [12-files-and-context-managers.md](12-files-and-context-managers.md), [20-python-standard-library.md](20-python-standard-library.md), [23-python-debugging-and-logging.md](23-python-debugging-and-logging.md), [[Bash — зміст]], [[Python — зміст]].

---

## 1. Скелет

`wc.py`

```python
"""Count lines and words."""
import argparse
import sys
from pathlib import Path

def count(text):
    return len(text.splitlines()), len(text.split())

def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("files", nargs="*", type=Path, help="files to read, stdin if none")
    parser.add_argument("-w", "--words", action="store_true", help="show words too")
    args = parser.parse_args(argv)

    failed = False
    for path in args.files or [None]:
        try:
            text = path.read_text(encoding="utf-8") if path else sys.stdin.read()
        except OSError as error:
            print(f"{parser.prog}: {path}: {error.strerror}", file=sys.stderr)
            failed = True
            continue
        lines, words = count(text)
        print(lines, *([words] if args.words else []), path or "-")
    return 1 if failed else 0

if __name__ == "__main__":
    sys.exit(main())
```

```sh
printf 'a b\nc\n' > a.txt
python3 wc.py -w a.txt nope.txt; echo "exit $?"
printf 'x\n' | python3 wc.py
python3 wc.py --lines
python3 wc.py -h
```

```text
$ printf 'a b\nc\n' > a.txt
$ python3 wc.py -w a.txt nope.txt; echo "exit $?"
wc.py: nope.txt: No such file or directory
2 3 a.txt
exit 1
$ printf 'x\n' | python3 wc.py
1 -
$ python3 wc.py --lines
usage: wc.py [-h] [-w] [files ...]
wc.py: error: unrecognized arguments: --lines
↩ код виходу: 2
$ python3 wc.py -h
usage: wc.py [-h] [-w] [files ...]

Count lines and words.

positional arguments:
  files        files to read, stdin if none

options:
  -h, --help   show this help message and exit
  -w, --words  show words too
```

- Логіка (`count`) окремо від вводу-виводу: її легко перевірити.
- `main(argv=None)` — можна викликати з тесту: `main(["-w", "a.txt"])`.
- Результат — у stdout, скарги — у stderr, код 0 — успіх, 1 — невдача, 2 — неправильні аргументи.

## 2. Підкоманди

`todo.py`

```python
import argparse
import json
from pathlib import Path

DB = Path("todo.json")

def load():
    return json.loads(DB.read_text(encoding="utf-8")) if DB.exists() else []

def save(items):
    DB.write_text(json.dumps(items, ensure_ascii=False), encoding="utf-8")

def add(args):
    save([*load(), {"text": args.text, "done": False}])

def show(args):
    for i, item in enumerate(load(), 1):
        if args.all or not item["done"]:
            print(i, "x" if item["done"] else " ", item["text"])

def done(args):
    items = load()
    if not 1 <= args.number <= len(items):
        raise SystemExit(f"no task {args.number}")
    items[args.number - 1]["done"] = True
    save(items)

def main():
    parser = argparse.ArgumentParser(prog="todo")
    commands = parser.add_subparsers(required=True, metavar="command")
    p = commands.add_parser("add", help="add a task")
    p.add_argument("text")
    p.set_defaults(run=add)
    p = commands.add_parser("list", help="show tasks")
    p.add_argument("--all", action="store_true")
    p.set_defaults(run=show)
    p = commands.add_parser("done", help="mark as done")
    p.add_argument("number", type=int)
    p.set_defaults(run=done)
    args = parser.parse_args()
    args.run(args)

if __name__ == "__main__":
    main()
```

```sh
python3 todo.py add "buy tea"
python3 todo.py add "call Ann"
python3 todo.py done 1
python3 todo.py list
python3 todo.py list --all
python3 todo.py done 9
```

```text
$ python3 todo.py add "buy tea"
$ python3 todo.py add "call Ann"
$ python3 todo.py done 1
$ python3 todo.py list
2   call Ann
$ python3 todo.py list --all
1 x buy tea
2   call Ann
$ python3 todo.py done 9
no task 9
↩ код виходу: 1
```

`raise SystemExit("текст")` друкує текст у stderr і виходить із кодом 1. Для більших програм є Typer і Click.

## 3. Пробний режим

Усе, що змінює файли, спершу **показує**, що зробить:

`rename.py`

```python
import argparse
import re
from pathlib import Path

def plan(folder):
    used = {p.name for p in folder.iterdir()}
    for path in sorted(folder.iterdir()):
        name = re.sub(r"[^a-z0-9]+", "-", path.stem.lower()).strip("-") + path.suffix.lower()
        if name == path.name:
            continue
        if name in used:
            raise SystemExit(f"{path.name}: {name} already exists")
        used.add(name)
        yield path, path.with_name(name)

parser = argparse.ArgumentParser()
parser.add_argument("folder", type=Path)
parser.add_argument("--apply", action="store_true")
args = parser.parse_args()
for old, new in list(plan(args.folder)):
    print(old.name, "->", new.name)
    if args.apply:
        old.rename(new)
```

```sh
mkdir photos && touch "photos/My Photo (1).JPG" photos/ok.jpg
python3 rename.py photos
ls photos
python3 rename.py photos --apply
ls photos
```

```text
$ mkdir photos && touch "photos/My Photo (1).JPG" photos/ok.jpg
$ python3 rename.py photos
My Photo (1).JPG -> my-photo-1.jpg
$ ls photos
My Photo (1).JPG
ok.jpg
$ python3 rename.py photos --apply
My Photo (1).JPG -> my-photo-1.jpg
$ ls photos
my-photo-1.jpg
ok.jpg
```

`list(plan(…))` — увесь план складено **до** першої дії: якщо є збіг назв, не змінено нічого.

## 4. Інші програми

```python
import subprocess

done = subprocess.run(["sort", "-n"], input="10\n9\n", capture_output=True, text=True, check=True, timeout=5)
print(done.stdout.split())
try:
    subprocess.run(["ls", "nope"], capture_output=True, text=True, check=True)
except subprocess.CalledProcessError as error:
    print("exit", error.returncode, "nope" in error.stderr)
```

```text
▶ ['9', '10']
▶ exit 1 True
```

## 5. HTTP

Нижче `start()` піднімає навчальний сервер на цій самій машині: він відповідає 503 на перші два звертання до `/busy`.

```python
import time

import httpx

from serve import start

def get(client, url, times=4):
    for attempt in range(times):
        response = client.get(url)
        if response.status_code < 500 or attempt == times - 1:
            return response.raise_for_status()
        time.sleep(0.01 * 2**attempt)

with httpx.Client(base_url=start(), timeout=5, headers={"User-Agent": "report-bot"}) as client:
    print(get(client, "/a").json())
    print(get(client, "/busy").json())
```

```text
▶ {'path': '/a'}
▶ {'path': '/busy'}
```

Завжди: `timeout`, `raise_for_status()`, одне з'єднання на багато запитів. Перш ніж збирати дані з сайту, подивіться на умови, `robots.txt` і чи немає API; не частіше, ніж дозволено.

## 6. Розклад

- cron або systemd timer — на сервері; launchd — на macOS; GitHub Actions `schedule` — без сервера.
- Абсолютні шляхи: у cron інша поточна тека й майже порожній `PATH`.
- Скрипт має бути **ідемпотентним**: запустили двічі — результат той самий.
- Два запуски не мають накладатися: файл-замок.

```python
import fcntl
import sys

def single_instance(path):
    lock = open(path, "w")
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        sys.exit("already running")
    return lock

first = single_instance("job.lock")
print("working")
single_instance("job.lock")
```

```text
▶ working
▶ (stderr) already running
↩ код виходу 1
```

Замок зникає разом із процесом, навіть якщо його вбили. `fcntl` — лише Unix.

## Ключовий приклад: прибрати однакові файли

**Спосіб 1 — порівняти всі з усіма.** O(n²) читань.

**Спосіб 2 — хеш кожного файлу.** Один раз прочитати все.

**Спосіб 3 — спершу розмір, потім хеш.** Файли різного розміру не однакові; читати треба лише одиниці.

```python
import hashlib
from collections import defaultdict
from pathlib import Path

root = Path("files")
root.mkdir()
for name, text in {"a": "same", "b": "same", "c": "diff", "d": "longer text"}.items():
    (root / name).write_text(text)

reads = 0

def digest(path):
    global reads
    reads += 1
    with open(path, "rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()

def group(paths, key):
    groups = defaultdict(list)
    for p in paths:
        groups[key(p)].append(p)
    return [g for g in groups.values() if len(g) > 1]

files = sorted(p for p in root.rglob("*") if p.is_file())
same = [g for by_size in group(files, lambda p: p.stat().st_size) for g in group(by_size, digest)]
print([[p.name for p in g] for g in same], "files read:", reads)
```

```text
▶ [['a', 'b']] files read: 3
```

**Урок:** дешева перевірка спершу, дорога — лише для тих, хто її пройшов.

## Кілька способів зрозуміти

- **Кнопка «Попередній перегляд».** `--dry-run` — перегляд перед друком.
- **Труба.** Програма читає stdin, пише stdout — і стикується з будь-якою іншою.
- **Лист собі в майбутнє.** `--help` читатимете ви через рік.

## Передбачте

1. Скрипт друкує помилку через `print` і завершується. Який код виходу побачить cron?

*Міркування:* 0, тобто успіх. Потрібен `sys.exit(1)`.

2. `subprocess.run("ls *.txt")` без `shell`?

*Міркування:* `FileNotFoundError`: шукає програму з такою назвою цілком. Зірочку розкриває оболонка; у Python — `Path.glob`.

3. `parser.add_argument("--no-color", action="store_true")` — як назвати атрибут?

*Міркування:* `args.no_color`: дефіси стають підкресленнями.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| Видаляти відразу | немає шляху назад | пробний режим за замовчуванням |
| Токен у коді | потрапить у git | змінна середовища |
| `requests.get(url)` без `timeout` | висітиме вічно | `timeout=5` |
| Відносні шляхи в cron | файл не знайдено | `Path(__file__).parent` |
| Помилки в stdout | псують дані в трубі | stderr |

## Шпаргалка

- `argparse`: `type=Path`, `nargs="*"`, `action="store_true"`, `add_subparsers`.
- `sys.exit(main())`; 0, 1, 2.
- `--apply` або `--dry-run`; план → дія.
- `httpx.Client(timeout=…)`, `raise_for_status()`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Додайте параметр `--limit` — ціле, типово 10, і `--format` лише `json` або `text`.

### Рівень 2. Знайти

**2.** Чим небезпечно?

```python
for path in Path(folder).rglob("*.tmp"):
    path.unlink()
```

### Рівень 3. Написати

**3.** Розкладіть файли теки по підтеках за розширенням, повторний запуск нічого не міняє.

**4.** Звіт із журналу: скільки разів кожен код відповіді й три найповільніші адреси.

**5.** Перевірте `main` із першого розділу тестом, не запускаючи процесу.

### Рівень 4. Глибше

**6.** Коли писати Bash, а коли Python?

### Відповіді

1. Один з розв'язків:

   ```python
   import argparse

   p = argparse.ArgumentParser(prog="x")
   p.add_argument("--limit", type=int, default=10)
   p.add_argument("--format", choices=["json", "text"], default="text")
   print(p.parse_args([]), p.parse_args(["--limit", "3", "--format", "json"]).limit)
   p.parse_args(["--format", "xml"])
   ```

   ```text
   ▶ Namespace(limit=10, format='text') 3
   ▶ (stderr) usage: x [-h] [--limit LIMIT] [--format {json,text}]
   ▶ (stderr) x: error: argument --format: invalid choice: 'xml' (choose from 'json', 'text')
   ↩ код виходу 2
   ```

2. Якщо `folder` порожній рядок — це поточна тека; помилка в маршруті — і зникло чуже. Перевірити теку, показати список, видаляти лише за `--apply`.

3. Один з розв'язків:

   ```python
   from pathlib import Path

   root = Path("inbox")
   root.mkdir()
   for name in ["a.txt", "b.JPG", "noext", "c.txt"]:
       (root / name).touch()

   def tidy(folder):
       moved = 0
       for path in list(folder.iterdir()):
           if path.is_file():
               target = folder / (path.suffix[1:].lower() or "other")
               target.mkdir(exist_ok=True)
               if (target / path.name).exists():
                   raise FileExistsError(target / path.name)
               path.rename(target / path.name)
               moved += 1
       return moved

   print(tidy(root), tidy(root), sorted(str(p.relative_to(root)) for p in root.rglob("*") if p.is_file()))
   ```

   ```text
   ▶ 4 0 ['jpg/b.JPG', 'other/noext', 'txt/a.txt', 'txt/c.txt']
   ```

4. Один з розв'язків:

   ```python
   import re
   from collections import Counter
   from heapq import nlargest

   log = """GET /a 200 12ms
   GET /b 500 90ms
   broken line
   GET /c 200 45ms
   POST /a 200 30ms
   """
   pattern = re.compile(r"(?P<method>\w+) (?P<path>\S+) (?P<status>\d{3}) (?P<ms>\d+)ms")
   rows = [m.groupdict() for line in log.splitlines() if (m := pattern.fullmatch(line))]
   print(Counter(r["status"] for r in rows))
   print([(r["path"], int(r["ms"])) for r in nlargest(3, rows, key=lambda r: int(r["ms"]))])
   ```

   ```text
   ▶ Counter({'200': 3, '500': 1})
   ▶ [('/b', 90), ('/c', 45), ('/a', 30)]
   ```

5. `test_wc.py`

   ```python
   from wc import main

   def test_counts_words(tmp_path, capsys):
       path = tmp_path / "a.txt"
       path.write_text("a b\nc\n")
       assert main(["-w", str(path)]) == 0
       assert capsys.readouterr().out == f"2 3 {path}\n"

   def test_missing_file(capsys):
       assert main(["nope"]) == 1
       assert "nope" in capsys.readouterr().err
   ```

   ```sh
   pytest -q --no-header test_wc.py 2>&1 | grep -oE "[0-9]+ passed"
   ```

   ```text
   2 passed
   ```

6. Bash — склеїти 3–5 готових програм. Щойно з'являються масиви, розбір даних, обробка помилок чи тести — Python: він однаковий на всіх системах і не ламається на пробілах у назвах.
