# Python: безпека

Майже кожна вразливість — одна помилка: **чужі дані стали командою**. SQL, оболонка, шаблон, шлях, об'єкт. Тут — як писати так, щоб цього не сталося, і що взяти для паролів і токенів.

Пов'язані нотатки: [32-fastapi.md](32-fastapi.md), [33-databases-and-sqlalchemy.md](33-databases-and-sqlalchemy.md), [24-environments-and-packaging.md](24-environments-and-packaging.md), [безпека в JS](../js/security/Безпека%20JavaScript%20—%20зміст.md), [[Python — зміст]].

---

## 1. Межа довіри

Усе, що прийшло ззовні: запит, файл, змінна середовища, відповідь чужого API, ім'я завантаженого файлу. На межі: **розібрати, обмежити, відхилити зайве**. Усередині — вже точні типи.

| Небезпечно | Безпечно |
|---|---|
| f-рядок у SQL | параметри `?` |
| `shell=True` з чужим текстом | список аргументів |
| `eval`, `exec` | `json`, `ast.literal_eval`, власний розбір |
| `pickle.load` чужого | JSON, Pydantic |
| `yaml.load` | `yaml.safe_load` |
| `base / name` без перевірки | `resolve()` і `is_relative_to` |
| HTML склеюванням | Jinja2 з автоекрануванням |

## 2. SQL: дані окремо від команди

```python
import sqlite3

db = sqlite3.connect(":memory:")
db.execute("CREATE TABLE users (name TEXT, city TEXT)")
db.executemany("INSERT INTO users VALUES (?, ?)", [("O'Neil", "Lviv"), ("Ann", "Kyiv")])

def by_name(name):
    return db.execute("SELECT * FROM users WHERE name = ?", (name,)).fetchall()

SORTABLE = {"name", "city"}

def ordered(column):
    if column not in SORTABLE:
        raise ValueError(f"cannot sort by {column!r}")
    return db.execute(f"SELECT name FROM users ORDER BY {column}").fetchall()

print(by_name("O'Neil"), ordered("city"))
ordered("name; something else")
```

```text
▶ [("O'Neil", 'Lviv')] [('Ann',), ("O'Neil",)]
💥 рядок 17: ValueError: cannot sort by 'name; something else'
```

Параметром може бути лише **значення**. Назву стовпця беріть із власного списку дозволених.

## 3. Шляхи

```python
from pathlib import Path

base = Path("uploads").resolve()
base.mkdir()
(base / "a.txt").write_text("hello")

def open_upload(name):
    path = (base / name).resolve()
    if not path.is_relative_to(base):
        raise PermissionError(f"outside of uploads: {name!r}")
    return path.read_text()

print(open_upload("a.txt"))
open_upload("../other.txt")
```

```text
▶ hello
💥 рядок 11: PermissionError: outside of uploads: '../other.txt'
```

Ще краще — не вживати чужого імені взагалі: зберігати під власним випадковим, а справжнє — у базі. Архіви розпаковуйте з `filter="data"` (з 3.14 так і є за замовчуванням) і межею на розмір.

## 4. Паролі

```python
import hashlib
import hmac
import secrets

def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    key = hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=5)
    return f"{salt.hex()}${key.hex()}"

def check_password(password: str, stored: str) -> bool:
    salt, key = (bytes.fromhex(part) for part in stored.split("$"))
    again = hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=5)
    return hmac.compare_digest(key, again)

a, b = hash_password("correct horse"), hash_password("correct horse")
print(a != b, check_password("correct horse", a), check_password("wrong", a))
```

```text
▶ True True False
```

- Пароль **не шифрують і не зберігають**, а хешують **повільною** функцією із сіллю. Звичайний SHA-256 надто швидкий.
- Сіль різна в кожного: однакові паролі мають різні хеші.
- У проєкті — готове: `argon2-cffi` або `pwdlib`. Параметри зберігають поруч із хешем, щоб підвищувати їх із часом.
- На «немає такого користувача» і «неправильний пароль» — однакова відповідь.

## 5. Токени

```python
import base64
import hashlib
import hmac
import json
import secrets
import time

KEY = secrets.token_bytes(32)

def sign(data: dict, seconds: int) -> str:
    body = base64.urlsafe_b64encode(json.dumps(data | {"exp": time.time() + seconds}).encode()).decode()
    return f"{body}.{hmac.new(KEY, body.encode(), hashlib.sha256).hexdigest()}"

def read(token: str) -> dict:
    body, _, signature = token.partition(".")
    expected = hmac.new(KEY, body.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(signature, expected):
        raise ValueError("bad signature")
    data = json.loads(base64.urlsafe_b64decode(body))
    if data["exp"] < time.time():
        raise ValueError("expired")
    return data

token = sign({"user": 7}, 60)
print(read(token)["user"])
for bad in (token[:-1] + ("0" if token[-1] != "0" else "1"), sign({"user": 7}, -1)):
    try:
        read(bad)
    except ValueError as error:
        print(error)
```

```text
▶ 7
▶ bad signature
▶ expired
```

Підпис не приховує вмісту, лише доводить, що його не змінено. Перевіряти **спершу підпис, потім усе інше**. `compare_digest` порівнює за сталий час: відповідь не підказує, скільки символів збіглося. Для JWT — бібліотека `PyJWT` з явним `algorithms=["HS256"]`.

Випадкове — лише `secrets`: `secrets.token_urlsafe(32)`. Модуль `random` передбачуваний.

## 6. Межі

Навіть чесний запит може вичерпати пам'ять:

```python
import json

def parse(body: bytes, limit=1000):
    if len(body) > limit:
        raise ValueError("too large")
    return json.loads(body)

print(parse(b'{"a": 1}'))
int("9" * 5000)
```

```text
▶ {'a': 1}
💥 рядок 11: ValueError: Exceeds the limit (4300 digits) for integer string conversion: value has 5000 digits; use sys.set_int_max_str_digits() to increase the limit
```

- розмір тіла, кількість елементів, глибина, час, кількість запитів;
- довге число Python не розбере сам: перетворення квадратичне, тож є межа 4300 цифр;
- регулярні вирази з вкладеними повторами на чужому тексті можуть «думати» вічно: спрощуйте їх і обмежуйте довжину.

## 7. Таємниці

- Не в коді й не в git; змінні середовища або сховище таємниць.
- Не в журналах і не в повідомленнях про помилки.
- Потрапили в git — вважайте розголошеними: **замінити**, а не лише стерти.

```python
from pydantic import BaseModel, SecretStr

class Settings(BaseModel):
    host: str
    api_key: SecretStr

s = Settings(host="a.com", api_key="value-from-environment")
print(s)
print(len(s.api_key.get_secret_value()))
```

```text
▶ host='a.com' api_key=SecretStr('**********')
▶ 22
```

`SecretStr` не дасть випадково надрукувати ключ.

## 8. Залежності й перевірки

- lock-файл із хешами; назву пакета перевіряти: схожі назви бувають чужі;
- `pip-audit` — відомі вразливості; `ruff` із правилами `S` — небезпечні місця у вашому коді;
- оновлювати регулярно й потроху.

`risky.py`

```python
import hashlib
import subprocess

def list_folder(name):
    subprocess.run(f"ls {name}", shell=True)

def fingerprint(data):
    return hashlib.md5(data).hexdigest()

def positive(n):
    assert n > 0
```

```sh
ruff check --select S --output-format concise risky.py
```

```text
risky.py:6:5: S602 `subprocess` call with `shell=True` identified, security issue
risky.py:10:12: S324 Probable use of insecure hash functions in `hashlib`: `md5`
risky.py:14:5: S101 Use of `assert` detected
Found 3 errors.
↩ код виходу: 1
```

`assert` зникає з `python -O`: для перевірок безпеки — `if` і виняток.

## Ключовий приклад: калькулятор для користувача

Рядок `"2 * (3 + 4)"` від людини; треба обчислити.

**Спосіб 1 — `eval`.** Один рядок — і чужа людина виконує будь-який код на вашій машині. Обмеження на кшталт порожніх `__builtins__` не рятують.

**Спосіб 2 — відфільтрувати символи й усе-таки `eval`.** Краще, але `9**9**9` зупинить сервер.

**Спосіб 3 — розібрати в дерево й дозволити лише відоме.**

```python
import ast
import operator

OPS = {ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul, ast.Div: operator.truediv, ast.USub: operator.neg}

def calc(text):
    if len(text) > 100:
        raise ValueError("too long")

    def walk(node):
        match node:
            case ast.Constant(value=int() | float() as value):
                return value
            case ast.BinOp(left, op, right) if type(op) in OPS:
                return OPS[type(op)](walk(left), walk(right))
            case ast.UnaryOp(op, operand) if type(op) in OPS:
                return OPS[type(op)](walk(operand))
            case _:
                raise ValueError(f"not allowed: {type(node).__name__}")

    return walk(ast.parse(text, mode="eval").body)

print(calc("2 * (3 + 4)"), calc("-1 / 4"))
for text in ("2 ** 9", "open('x')"):
    try:
        calc(text)
    except ValueError as error:
        print(error)
```

```text
▶ 14 -0.25
▶ not allowed: BinOp
▶ not allowed: Call
```

**Урок:** перелічуйте **дозволене**, а не заборонене. Усе, про що ви не подумали, тоді відхиляється саме.

## Кілька способів зрозуміти

- **Бланк замовлення.** Параметр — клітинка бланка: що б там не написали, це лише напис у клітинці.
- **Список гостей.** Охоронець пускає тих, хто в списку, а не шукає в обличчях злодіїв.
- **Кілька дверей.** Жодна перевірка не досконала, тому їх кілька: ввід, права, база, журнал.

## Передбачте

1. `ast.literal_eval` на рядку зі списком чисел — безпечно?

*Міркування:* коду не виконає, але величезний чи дуже вкладений рядок може з'їсти пам'ять. Для обміну краще JSON.

2. Перевірка прав лише в інтерфейсі?

*Міркування:* не перевірка: запит можна надіслати й без інтерфейсу. Права — на сервері, для кожної дії й **кожного об'єкта**.

3. Прибрали ключ із коду новим комітом. Чи все гаразд?

*Міркування:* ні, він лишився в історії.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `random` для токенів | передбачувано | `secrets` |
| `==` для підписів | різний час порівняння | `hmac.compare_digest` |
| Показати слід помилки користувачеві | розкриває будову | журнал + загальна відповідь |
| `debug=True` у бою | консоль для чужих | вимкнути |
| `verify=False` у HTTP | хто завгодно посередині | виправити сертифікат |

## Шпаргалка

- Дані — параметрами, списками, моделями; ніколи склеюванням.
- `secrets`, `scrypt`/`argon2`, `hmac.compare_digest`.
- `resolve()` + `is_relative_to`.
- Дозволене списком; межі на все.
- `pip-audit`, `ruff --select S`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що взяти: а) посилання для скидання пароля; б) контрольна сума файлу; в) зберегти пароль; г) перемішати питання вікторини?

### Рівень 2. Знайти

**2.** Знайдіть чотири вади.

```python
@app.get("/file")
def file(name: str, user: str):
    log.info("token %s", request.headers["authorization"])
    subprocess.run(f"convert {name} out.png", shell=True)
    return FileResponse("uploads/" + name)
```

### Рівень 3. Написати

**3.** Виправте попередній обробник (без HTTP, лише логіка).

**4.** Обмежте спроби входу: після 3 невдалих — пауза, що подвоюється.

### Рівень 4. Глибше

**5.** Чому `pickle` не можна зробити безпечним, просто перевіривши дані?

### Відповіді

1. `secrets.token_urlsafe`; SHA-256; argon2 або scrypt; `random.shuffle`.

2. Токен у журналі; чуже ім'я в команді оболонки; шлях може вийти з `uploads`; хто користувач, каже він сам, і прав ніхто не перевіряє.

3. Один з розв'язків:

   ```python
   from dataclasses import dataclass
   from pathlib import Path
   from uuid import UUID, uuid4

   BASE = Path("uploads").resolve()

   @dataclass(frozen=True)
   class Upload:
       id: UUID
       owner: int

   UPLOADS = {}

   def convert_command(upload_id: UUID, user_id: int) -> list[str]:
       upload = UPLOADS.get(upload_id)
       if upload is None or upload.owner != user_id:
           raise LookupError("not found")
       source = BASE / f"{upload.id}.bin"
       return ["convert", str(source), str(source.with_suffix(".png"))]

   one = Upload(uuid4(), owner=7)
   UPLOADS[one.id] = one
   print(len(convert_command(one.id, 7)))
   convert_command(one.id, 8)
   ```

   ```text
   ▶ 3
   💥 рядок 20: LookupError: not found
   ```
   Ідентифікатор — `UUID`, а не ім'я файлу; власника взято з перевіреної сесії; команда — список. Чужому відповідаємо «немає», а не «заборонено»: не розкриваємо, що такий файл існує.

4. Один з розв'язків:

   ```python
   class LoginGuard:
       def __init__(self, free=3, base=1):
           self.free, self.base, self.failed = free, base, {}

       def wait(self, name, now):
           count, last = self.failed.get(name, (0, 0))
           pause = self.base * 2 ** (count - self.free) if count >= self.free else 0
           return max(0, last + pause - now)

       def record(self, name, ok, now):
           if ok:
               self.failed.pop(name, None)
           else:
               self.failed[name] = (self.failed.get(name, (0, 0))[0] + 1, now)

   g, waits = LoginGuard(), []
   for t in range(5):
       waits.append(g.wait("ann", 0))
       g.record("ann", False, 0)
   print(waits, g.wait("bob", 0))
   g.record("ann", True, 9)
   print(g.wait("ann", 9))
   ```

   ```text
   ▶ [0, 0, 0, 1, 2] 0
   ▶ 0
   ```
   Межа й за іменем, і за адресою: інакше або блокують чужий рахунок навмисне, або обходять межу багатьма іменами.

5. Файл `pickle` — це **програма** для маленької машини, яка вміє викликати функції. Перевірити її, не виконавши, загалом неможливо. Можна лише підписати власні дані (`hmac`) і не читати чужих.
