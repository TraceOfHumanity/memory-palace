# Python: типи

Python не перевіряє анотацій, коли працює. Їх читають редактор, перевірник (mypy, pyright) і бібліотеки на зразок FastAPI. За кілька символів ви дістаєте підказки, безпечне перейменування і знайдений `None` ще до запуску.

Пов'язані нотатки: [16-inheritance-and-protocols.md](16-inheritance-and-protocols.md), [18-dataclasses-and-enums.md](18-dataclasses-and-enums.md), [08-python-functions.md](08-python-functions.md), [TypeScript](../js/typescript/TypeScript%20—%20зміст.md), [[Python — зміст]].

---

## 1. Анотації нічого не роблять самі

`first.py`

```python
def double(x: int) -> int:
    return x * 2

print(double("ab"))
```

```sh
python3 first.py
mypy first.py
```

```text
$ python3 first.py
abab
$ mypy first.py
first.py:5: error: Argument 1 to "double" has incompatible type "str"; expected "int"  [arg-type]
Found 1 error in 1 file (checked 1 source file)
↩ код виходу: 1
```

Програма спрацювала, перевірник — проти. Це **поступова** типізація: можна почати з одного файлу.

## 2. Словник типів

| Запис | Зміст |
|---|---|
| `int`, `str`, `None` | саме це |
| `list[int]`, `dict[str, int]`, `set[str]` | контейнери |
| `tuple[int, str]`, `tuple[int, ...]` | рівно два; скільки завгодно |
| `int \| None` | або нічого |
| `Callable[[int, str], bool]` | функція |
| `Literal["r", "w"]` | лише ці значення |
| `Any` | «не перевіряй» |
| `object` | що завгодно, але спершу з'ясуй |
| `Self` | клас самого об'єкта |
| `Never` | сюди не доходимо |

**Приймайте широке, повертайте вузьке**: параметр `Iterable[int]`, а не `list[int]`; результат — `list[int]`.

## 3. Звуження

`narrow.py`

```python
def name_length(user: dict[str, str]) -> int:
    name = user.get("name")
    return len(name)

def fixed(user: dict[str, str]) -> int:
    name = user.get("name")
    if name is None:
        return 0
    return len(name)

def show(x: int | str | list[int]) -> str:
    if isinstance(x, int):
        return f"{x:+}"
    if isinstance(x, str):
        return x.upper()
    reveal_type(x)
    return str(sum(x))
```

```sh
mypy narrow.py
```

```text
narrow.py:3: error: Argument 1 to "len" has incompatible type "str | None"; expected "Sized"  [arg-type]
narrow.py:18: note: Revealed type is "list[int]"
Found 1 error in 1 file (checked 1 source file)
↩ код виходу: 1
```

Після перевірки перевірник знає більше. `reveal_type` питає, що саме він знає; це головний засіб налагодження типів.

## 4. Узагальнені функції й класи

`generic.py`

```python
from collections.abc import Callable, Iterable

def first[T](items: Iterable[T], default: T) -> T:
    return next(iter(items), default)

class Stack[T]:
    def __init__(self) -> None:
        self._items: list[T] = []

    def push(self, item: T) -> None:
        self._items.append(item)

    def pop(self) -> T:
        return self._items.pop()

def largest[T: (int, str)](a: T, b: T) -> T:
    return a if a > b else b

type Handler[E] = Callable[[E], None]

s = Stack[int]()
s.push("x")
reveal_type(first(["a"], ""))
reveal_type(s.pop())
largest(1, "a")
```

```sh
mypy generic.py
```

```text
generic.py:26: error: Argument 1 to "push" of "Stack" has incompatible type "str"; expected "int"  [arg-type]
generic.py:27: note: Revealed type is "str"
generic.py:28: note: Revealed type is "int"
generic.py:29: error: Value of type variable "T" of "largest" cannot be "object"  [type-var]
Found 2 errors in 1 file (checked 1 source file)
↩ код виходу: 1
```

`[T]` — «тип, який ми ще не знаємо, але **той самий** у всіх місцях». `T: Base` обмежує зверху, `T: (int, str)` — перелік. До 3.12 писали `TypeVar`; у старому коді ви його ще зустрінете.

## 5. Чому `list[int]` не є `list[float]`

`variance.py`

```python
from collections.abc import Sequence

def add_half(xs: list[float]) -> None:
    xs.append(0.5)

def total(xs: Sequence[float]) -> float:
    return sum(xs)

numbers: list[int] = [1, 2]
total(numbers)
add_half(numbers)
```

```sh
mypy variance.py
```

```text
variance.py:14: error: Argument 1 to "add_half" has incompatible type "list[int]"; expected "list[float]"  [arg-type]
variance.py:14: note: "list" is invariant -- see https://mypy.readthedocs.io/en/stable/common_issues.html#variance
variance.py:14: note: Consider using "Sequence" instead, which is covariant
Found 1 error in 1 file (checked 1 source file)
↩ код виходу: 1
```

Якби дозволили, у списку цілих опинилося б 0.5. Правило: змінюване — **інваріантне**, лише для читання — **коваріантне**. Тому в параметрах `Sequence`, `Mapping`, `Iterable`.

## 6. Словники з формою

`shape.py`

```python
from typing import NotRequired, TypedDict

class User(TypedDict):
    name: str
    age: NotRequired[int]

def greet(u: User) -> str:
    return f"hi {u['name']}"

greet({"name": "Ann"})
greet({"nam": "Ann"})
u: User = {"name": "Ann"}
u["email"]
```

```sh
mypy shape.py
```

```text
shape.py:14: error: Missing key "name" for TypedDict "User"  [typeddict-item]
shape.py:14: error: Extra key "nam" for TypedDict "User"  [typeddict-unknown-key]
shape.py:16: error: TypedDict "User" has no key "email"  [typeddict-item]
Found 3 errors in 1 file (checked 1 source file)
↩ код виходу: 1
```

## 7. Свої перевірки

`guard.py`

```python
from typing import NewType, TypeIs, overload

UserId = NewType("UserId", int)

def is_number(x: object) -> TypeIs[int | float]:
    return isinstance(x, (int, float))

def half(x: str | int) -> float:
    return x / 2 if is_number(x) else len(x) / 2

def load(user: UserId) -> str:
    return f"user {user}"

@overload
def parse(text: str, many: None = None) -> int: ...
@overload
def parse(text: str, many: str) -> list[int]: ...
def parse(text: str, many: str | None = None) -> int | list[int]:
    return int(text) if many is None else [int(x) for x in text.split(many)]

load(5)
load(UserId(5))
reveal_type(parse("1"))
reveal_type(parse("1,2", ","))
```

```sh
mypy guard.py
python3 -c "from typing import NewType; U = NewType('U', int); print(U(5), type(U(5)).__name__)"
```

```text
$ mypy guard.py
guard.py:26: error: Argument 1 to "load" has incompatible type "int"; expected "UserId"  [arg-type]
guard.py:28: note: Revealed type is "int"
guard.py:29: note: Revealed type is "list[int]"
Found 1 error in 1 file (checked 1 source file)
↩ код виходу: 1
$ python3 -c "from typing import NewType; U = NewType('U', int); print(U(5), type(U(5)).__name__)"
5 int
```

- `NewType` — дві різні «цілі»: ідентифікатор користувача не сплутати з ідентифікатором замовлення. Під час роботи — безкоштовно.
- `overload` — різні відповіді на різні аргументи.
- `TypeIs[T]` — функція, що звужує тип, як `isinstance`.

## 8. Налаштування

```toml
[tool.mypy]
strict = true

[[tool.mypy.overrides]]
module = "legacy.*"
ignore_errors = true
```

`strict` вимагає анотацій усюди й забороняє мовчазний `Any`. У старому проєкті: увімкнути на нові модулі, розширювати поступово. Замовкнути в одному місці — `# type: ignore[код]`, завжди з кодом.

`Any` заразний: усе, що з нього взято, теж `Any`. Він приходить із `json.loads` і бібліотек без типів: перетворюйте на межі.

## Ключовий приклад: прочитати налаштування

JSON з полями `host` і `port`.

**Спосіб 1 — `json.loads` і далі словник.** Усе `Any`, помилка в назві ключа — під час роботи.

**Спосіб 2 — `cast(Settings, data)`.** Підказки є, але це обіцянка без перевірки: `port` може бути рядком.

**Спосіб 3 — розібрати на межі** в dataclass, перевіривши кожне поле. Далі всередині програми типам можна вірити.

`settings.py`

```python
import json
from dataclasses import dataclass

@dataclass(frozen=True)
class Settings:
    host: str
    port: int

    @classmethod
    def parse(cls, text: str) -> "Settings":
        data: object = json.loads(text)
        match data:
            case {"host": str(host), "port": int(port)}:
                return cls(host, port)
            case _:
                raise ValueError(f"bad settings: {data!r}")

s = Settings.parse('{"host": "a.com", "port": 80}')
print(s.port + 1)
Settings.parse('{"host": "a.com", "port": "80"}')
```

```sh
mypy --strict settings.py
python3 settings.py 2>&1 | grep -v File | tail -2
```

```text
$ mypy --strict settings.py
Success: no issues found in 1 source file
$ python3 settings.py 2>&1 | grep -v File | tail -2
    raise ValueError(f"bad settings: {data!r}")
ValueError: bad settings: {'host': 'a.com', 'port': '80'}
```

**Урок:** «розбирай, а не перевіряй»: на вході перетворіть сумнівне на точний тип — і більше не сумнівайтеся.

## Кілька способів зрозуміти

- **Етикетки на банках.** Вони не заважають покласти сіль у «Цукор», але перевіряльник прочитає всі.
- **Множини.** `int | str` — об'єднання, звуження — відкидання частини, `Never` — порожня множина.
- **Договір.** Функція каже, що їй треба і що обіцяє; перевірник — нотаріус.

## Передбачте

1. `def f(x: int = None)`: що скаже mypy?

*Міркування:* помилка: `None` не `int`. Пишіть `int | None = None`.

2. Чи сповільнюють анотації програму?

*Міркування:* ні: з 3.14 вони навіть не обчислюються, доки не спитають.

3. `xs = []`: який тип?

*Міркування:* mypy дочекається першого `append`, а як не дочекається — попросить анотацію: `xs: list[int] = []`.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `list` у параметрі, де досить читати | викликачеві незручно | `Sequence`, `Iterable` |
| `Any`, щоб замовкло | перевірка зникла тихо | `object` і звуження |
| `cast` замість перевірки | обіцянка, якої ніхто не тримає | `match`, `isinstance` |
| `-> Optional[X]` усюди | викликач щоразу перевіряє | виняток або порожнє значення |
| `# type: ignore` без коду | ховає й майбутні помилки | `[arg-type]` |

## Шпаргалка

- `X | None`, `list[T]`, `Callable[[A], R]`, `Literal`, `Self`.
- `def f[T](x: T) -> T`, `class C[T]`, `type Alias = …`.
- `reveal_type(x)`.
- Приймати `Iterable`, повертати `list`.
- `mypy --strict`, `pyright`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Опишіть типи: а) функція, що бере функцію «рядок → число» і рядки, повертає словник; б) точка з двох чисел; в) кортеж довільної довжини з рядків.

### Рівень 2. Знайти

**2.** Чому mypy незадоволений? Що змінити?

`bug.py`

```python
def find(names: list[str], prefix: str) -> str:
    for name in names:
        if name.startswith(prefix):
            return name
```

```sh
mypy bug.py
```

### Рівень 3. Написати

**3.** Типізуйте `group_by(items, key)`.

**4.** Типізований реєстр подій: `on("saved", handler)` приймає лише відомі назви.

**5.** Поясніть, чому `Stack[int]` не можна передати туди, де чекають `Stack[object]`, і як зробити, щоб можна було.

### Рівень 4. Глибше

**6.** Чим `TypeIs` відрізняється від `TypeGuard`?

**7.** Навіщо `ParamSpec` (`**P`)?

### Відповіді

1. а) `def f(g: Callable[[str], int], xs: Iterable[str]) -> dict[str, int]`; б) `tuple[float, float]`; в) `tuple[str, ...]`.

2. Результат:

   ```text
   bug.py:1: error: Missing return statement  [return]
   Found 1 error in 1 file (checked 1 source file)
   ↩ код виходу: 1
   ```

   Якщо не знайдено, функція поверне `None`. Або `-> str | None`, або кинути виняток.

3. `group.py`

   ```python
   from collections import defaultdict
   from collections.abc import Callable, Hashable, Iterable

   def group_by[T, K: Hashable](items: Iterable[T], key: Callable[[T], K]) -> dict[K, list[T]]:
       groups: defaultdict[K, list[T]] = defaultdict(list)
       for item in items:
           groups[key(item)].append(item)
       return dict(groups)

   reveal_type(group_by(["a", "bb"], len))
   ```

   ```sh
   mypy --strict group.py
   ```

   ```text
   group.py:12: note: Revealed type is "dict[int, list[str]]"
   Success: no issues found in 1 source file
   ```

4. `events.py`

   ```python
   from collections.abc import Callable
   from typing import Literal

   type Event = Literal["saved", "deleted"]
   handlers: dict[Event, list[Callable[[int], None]]] = {"saved": [], "deleted": []}

   def on(event: Event, handler: Callable[[int], None]) -> None:
       handlers[event].append(handler)

   on("saved", print)
   on("save", print)
   on("deleted", lambda n: n + "!")
   ```

   ```sh
   mypy --strict events.py
   ```

   ```text
   events.py:13: error: Argument 1 to "on" has incompatible type "Literal['save']"; expected "Literal['saved', 'deleted']"  [arg-type]
   events.py:14: error: Argument 2 to "on" has incompatible type "Callable[[int], int]"; expected "Callable[[int], None]"  [arg-type]
   events.py:14: error: Unsupported operand types for + ("int" and "str")  [operator]
   Found 3 errors in 1 file (checked 1 source file)
   ↩ код виходу: 1
   ```

5. У `Stack[object]` можна покласти рядок, і стек цілих зіпсується. Якби клас умів лише віддавати (немає `push`), параметр був би коваріантним і заміна стала б законною; варіантність mypy виводить сам із того, де вжито `T`.

6. `TypeIs[T]` звужує в обидва боки: у гілці `else` значення **не** `T`. `TypeGuard` — лише в додатній, зате може звузити й до не-підтипу. Беріть `TypeIs`, коли відповідь справді «так тоді й тільки тоді».

7. Щоб декоратор переніс **увесь** підпис обгорнутої функції. `Callable[..., R]` загубив би аргументи, і перевірка зникла б.
