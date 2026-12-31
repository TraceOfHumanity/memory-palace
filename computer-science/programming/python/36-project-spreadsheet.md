# Проєкт: електронна таблиця

`=A1 + SUM(B1:B3) * 2`, і все перераховується саме. За цим — мова з власним розбирачем, граф залежностей і порядок обчислення. Триста рядків, у яких сходиться пів курсу: протоколи, `match`, рекурсія, винятки, властивості.

Пов'язані нотатки: [18-dataclasses-and-enums.md](18-dataclasses-and-enums.md), [15-data-model.md](15-data-model.md), [22-pytest-and-hypothesis.md](22-pytest-and-hypothesis.md), [власні інструменти на JS](../js/own-tools/Власні%20інструменти%20—%20зміст.md), [[Python — зміст]].

---

## 1. План

```text
"=A1+2*3" ─► лексеми ─► дерево ─► залежності {A1} ─► порядок ─► значення
```

| Частина | Питання |
|---|---|
| лексер | де слова? |
| розбирач | хто з ким: `1+2*3` |
| граф | кого перерахувати, коли змінилася `A1`? |
| обчислювач | скільки вийшло? |

## 2. Дерево

`nodes.py`

```python
from dataclasses import dataclass

@dataclass(frozen=True, slots=True)
class Number:
    value: float

@dataclass(frozen=True, slots=True)
class Ref:
    name: str

@dataclass(frozen=True, slots=True)
class Range:
    start: str
    end: str

@dataclass(frozen=True, slots=True)
class Unary:
    arg: "Node"

@dataclass(frozen=True, slots=True)
class Binary:
    op: str
    left: "Node"
    right: "Node"

@dataclass(frozen=True, slots=True)
class Call:
    name: str
    args: tuple["Node", ...]

type Node = Number | Ref | Range | Unary | Binary | Call

class FormulaError(Exception):
    code = "#ERROR"

class SyntaxProblem(FormulaError):
    code = "#SYNTAX"

class Cycle(FormulaError):
    code = "#CYCLE"

class DivisionByZero(FormulaError):
    code = "#DIV/0"

class UnknownName(FormulaError):
    code = "#NAME"
```

## 3. Розбирач

`formula.py`

```python
import re

from nodes import Binary, Call, Node, Number, Range, Ref, SyntaxProblem, Unary

TOKEN = re.compile(r"\s*(?:(?P<number>\d+(?:\.\d+)?)|(?P<cell>[A-Z]+[1-9]\d*)|(?P<name>[A-Z]+)|(?P<op>[-+*/^(),:]))")
POWER = {"+": (1, 2), "-": (1, 2), "*": (3, 4), "/": (3, 4), "^": (8, 7)}
UNARY = 5

def tokenize(text: str) -> list[tuple[str, str]]:
    tokens, position, text = [], 0, text.rstrip()
    while position < len(text):
        match = TOKEN.match(text, position)
        if match is None:
            raise SyntaxProblem(f"unexpected {text[position:].strip()[:1]!r}")
        tokens.append((match.lastgroup or "", match[match.lastgroup or 0]))
        position = match.end()
    return [*tokens, ("end", "")]

class Parser:
    def __init__(self, text: str) -> None:
        self.tokens = tokenize(text.upper())
        self.i = 0

    def take(self) -> tuple[str, str]:
        token = self.tokens[self.i]
        self.i += 1
        return token

    def peek(self) -> str:
        return self.tokens[self.i][1]

    def expect(self, value: str) -> None:
        _, got = self.take()
        if got != value:
            raise SyntaxProblem(f"expected {value!r}, got {got or 'end'!r}")

    def parse(self) -> Node:
        node = self.expression(0)
        if self.peek():
            raise SyntaxProblem(f"unexpected {self.peek()!r}")
        return node

    def expression(self, minimum: int) -> Node:
        left = self.atom()
        while (power := POWER.get(self.peek())) and power[0] >= minimum:
            _, op = self.take()
            left = Binary(op, left, self.expression(power[1]))
        return left

    def atom(self) -> Node:
        match self.take():
            case ("number", text):
                return Number(float(text))
            case ("cell", name):
                if self.peek() != ":":
                    return Ref(name)
                self.take()
                kind, end = self.take()
                if kind != "cell":
                    raise SyntaxProblem("range needs a second cell")
                return Range(name, end)
            case ("name", name):
                self.expect("(")
                args: list[Node] = []
                while self.peek() != ")":
                    if args:
                        self.expect(",")
                    args.append(self.expression(0))
                self.expect(")")
                return Call(name, tuple(args))
            case ("op", "-"):
                return Unary(self.expression(UNARY))
            case ("op", "("):
                node = self.expression(0)
                self.expect(")")
                return node
            case (_, text):
                raise SyntaxProblem(f"unexpected {text or 'end'!r}")

def parse(text: str) -> Node:
    return Parser(text).parse()
```

```python
from formula import parse
from nodes import SyntaxProblem

print(parse("1 + 2 * 3"))
print(parse("8 - 3 - 2"))
print(parse("2 ^ 3 ^ 2") == parse("2 ^ (3 ^ 2)"), parse("-2 ^ 2") == parse("-(2 ^ 2)"), parse("-2 * 3") == parse("(-2) * 3"))
print(parse("sum(a1:b2, 1)"))
for bad in ("1 +", "2 $ 3", "(1", "1 2", "A1:3"):
    try:
        parse(bad)
    except SyntaxProblem as error:
        print(bad, "|", error)
```

```text
▶ Binary(op='+', left=Number(value=1.0), right=Binary(op='*', left=Number(value=2.0), right=Number(value=3.0)))
▶ Binary(op='-', left=Binary(op='-', left=Number(value=8.0), right=Number(value=3.0)), right=Number(value=2.0))
▶ True True True
▶ Call(name='SUM', args=(Range(start='A1', end='B2'), Number(value=1.0)))
▶ 1 + | unexpected 'end'
▶ 2 $ 3 | unexpected '$'
▶ (1 | expected ')', got 'end'
▶ 1 2 | unexpected '2'
▶ A1:3 | range needs a second cell
```

Метод Претта: кожен оператор має **силу** ліворуч і праворуч. `expression(minimum)` збирає все, що тримається не слабше за `minimum`. Права сила більша — групування зліва (`8-3-2`), менша — справа (`2^3^2`).

## 4. Залежності

`graph.py`

```python
import re
from collections.abc import Iterator

from nodes import Binary, Call, Node, Range, Ref, Unary

def split(name: str) -> tuple[int, int]:
    match = re.fullmatch(r"([A-Z]+)([1-9]\d*)", name)
    if match is None:
        raise ValueError(f"bad cell name: {name!r}")
    column = 0
    for letter in match[1]:
        column = column * 26 + ord(letter) - 64
    return column, int(match[2])

def join(column: int, row: int) -> str:
    letters = ""
    while column:
        column, rest = divmod(column - 1, 26)
        letters = chr(65 + rest) + letters
    return f"{letters}{row}"

def cells(area: Range) -> Iterator[str]:
    (c1, r1), (c2, r2) = split(area.start), split(area.end)
    for row in range(min(r1, r2), max(r1, r2) + 1):
        for column in range(min(c1, c2), max(c1, c2) + 1):
            yield join(column, row)

def references(node: Node) -> Iterator[str]:
    match node:
        case Ref(name):
            yield name
        case Range():
            yield from cells(node)
        case Unary(arg):
            yield from references(arg)
        case Binary(_, left, right):
            yield from references(left)
            yield from references(right)
        case Call(_, args):
            for arg in args:
                yield from references(arg)
```

```python
from formula import parse
from graph import join, references, split

print(split("AA10"), join(27, 10), all(split(join(c, 1)) == (c, 1) for c in range(1, 2000)))
print(list(references(parse("A1 + SUM(B2:C1) * -A1"))))
```

```text
▶ (27, 10) AA10 True
▶ ['A1', 'B1', 'C1', 'B2', 'C2', 'A1']
```

Стовпці — система числення з основою 26 **без нуля**: після `Z` іде `AA`. Звідси `column - 1` у `join`.

## 5. Таблиця

`sheet.py`

```python
import operator
from collections import defaultdict
from collections.abc import Callable, Iterator
from contextlib import suppress
from graphlib import CycleError, TopologicalSorter

from formula import parse
from graph import cells, references, split
from nodes import Binary, Call, Cycle, DivisionByZero, FormulaError, Node, Number, Range, Ref, SyntaxProblem, Unary, UnknownName

OPERATORS = {"+": operator.add, "-": operator.sub, "*": operator.mul, "/": operator.truediv, "^": operator.pow}
FUNCTIONS: dict[str, Callable[[list[float]], float]] = {
    "SUM": sum,
    "MIN": lambda xs: min(xs, default=0),
    "MAX": lambda xs: max(xs, default=0),
    "COUNT": len,
}

class Sheet:
    def __init__(self) -> None:
        self._text: dict[str, str] = {}
        self._nodes: dict[str, Node | FormulaError] = {}
        self._values: dict[str, float | str | FormulaError] = {}
        self._users: defaultdict[str, set[str]] = defaultdict(set)
        self.computed: list[str] = []

    def __getitem__(self, name: str) -> float | str:
        value = self._values.get(name.upper(), 0)
        return value.code if isinstance(value, FormulaError) else value

    def text(self, name: str) -> str:
        return self._text.get(name.upper(), "")

    def __setitem__(self, name: str, text: str | float) -> None:
        name = name.upper()
        split(name)
        for source in self._sources(name):
            self._users[source].discard(name)
        self._text[name] = str(text)
        self._nodes.pop(name, None)
        if str(text).startswith("="):
            try:
                self._nodes[name] = parse(str(text)[1:])
            except SyntaxProblem as error:
                self._nodes[name] = error
        for source in self._sources(name):
            self._users[source].add(name)
        self._recompute(name)

    def _sources(self, name: str) -> set[str]:
        node = self._nodes.get(name)
        return set() if node is None or isinstance(node, FormulaError) else set(references(node))

    def _affected(self, name: str) -> set[str]:
        found, stack = {name}, [name]
        while stack:
            for user in self._users[stack.pop()] - found:
                found.add(user)
                stack.append(user)
        return found

    def _recompute(self, changed: str) -> None:
        affected = self._affected(changed)
        self.computed = []
        sorter = TopologicalSorter({cell: self._sources(cell) & affected for cell in affected})
        with suppress(CycleError):
            sorter.prepare()
        while ready := sorter.get_ready():
            for cell in ready:
                self._values[cell] = self._compute(cell)
                self.computed.append(cell)
            sorter.done(*ready)
        for cell in affected.difference(self.computed):
            self._values[cell] = Cycle()

    def _compute(self, cell: str) -> float | str | FormulaError:
        node = self._nodes.get(cell)
        if isinstance(node, FormulaError):
            return node
        if node is None:
            try:
                return float(self._text[cell])
            except ValueError:
                return self._text[cell]
        try:
            return self._eval(node)
        except FormulaError as error:
            return error
        except ZeroDivisionError:
            return DivisionByZero()
        except OverflowError:
            return FormulaError("too large")

    def _number(self, name: str) -> float:
        value = self._values.get(name, 0)
        if isinstance(value, FormulaError):
            raise value
        if isinstance(value, str):
            raise FormulaError(f"{name} is text")
        return value

    def _eval(self, node: Node) -> float:
        match node:
            case Number(value):
                return value
            case Ref(name):
                return self._number(name)
            case Unary(arg):
                return -self._eval(arg)
            case Binary(op, left, right):
                result: object = OPERATORS[op](self._eval(left), self._eval(right))
                if not isinstance(result, (int, float)):
                    raise FormulaError("not a real number")
                return result
            case Call(name, args):
                if name not in FUNCTIONS:
                    raise UnknownName(name)
                return float(FUNCTIONS[name]([x for arg in args for x in self._values_of(arg)]))
            case Range():
                raise FormulaError("range outside of a function")

    def _values_of(self, node: Node) -> Iterator[float]:
        if not isinstance(node, Range):
            yield self._eval(node)
            return
        for name in cells(node):
            if name in self._text and not isinstance(self._values.get(name), str):
                yield self._number(name)
```

```python
from sheet import Sheet

s = Sheet()
s["A1"], s["A2"], s["A3"] = 10, 20, "tea"
s["B1"] = "=SUM(A1:A3) * 2"
s["C1"] = "=B1 / D1"
print(s["B1"], s["C1"])
s["D1"] = 4
print(s["C1"], s.computed)
s["A1"] = 0
print(s["C1"], s.computed)
s["A1"] = "=C1"
print(s["A1"], s["B1"], s["C1"], s["A2"])
s["A1"] = 5
print(s["C1"], s["Z9"], s.text("B1"))
s["E1"], s["E2"], s["E3"] = "=1 +", "=NOPE(1)", "=A3 + 1"
print(s["E1"], s["E2"], s["E3"])
```

```text
▶ 60.0 #DIV/0
▶ 15.0 ['D1', 'C1']
▶ 10.0 ['A1', 'B1', 'C1']
▶ #CYCLE #CYCLE #CYCLE 20.0
▶ 12.5 0 =SUM(A1:A3) * 2
▶ #SYNTAX #NAME #ERROR
```

Дивіться на `computed`: зміна `D1` перерахувала дві клітинки, а не всі. Коло виявлено й **виліковано**, щойно його розірвали.

Обчислювач сам не ходить по залежностях: `TopologicalSorter` видає готові клітинки (`get_ready`), тобто ті, чиї джерела вже пораховано. Тому глибина ланцюжка не обмежена рекурсією.

За наявності кола `prepare` кидає `CycleError`, але сортувальник і далі віддає все, що від кола **не** залежить. Хто лишився — той у колі або за ним.

## 6. Типи й властивості

```sh
mypy --strict sheet.py
```

```text
Success: no issues found in 1 source file
```

`test_sheet.py`

```python
from hypothesis import given, settings
from hypothesis import strategies as st

from formula import parse
from sheet import Sheet

numbers = st.integers(0, 9).map(str)
formulas = st.recursive(
    numbers,
    lambda inner: st.builds(lambda a, op, b: f"({a}{op}{b})", inner, st.sampled_from("+-*"), inner),
    max_leaves=12,
)
names = st.sampled_from(["A1", "A2", "B1", "B2", "C1"])
texts = st.one_of(st.integers(-5, 5).map(str), st.builds("={}+{}".format, names, names), st.builds("=SUM({}:{})".format, names, names))
edits = st.lists(st.tuples(names, texts), max_size=12)

@given(formulas)
def test_same_as_python(text):
    sheet = Sheet()
    sheet["A1"] = "=" + text
    assert sheet["A1"] == eval(text)

@settings(max_examples=300)
@given(edits)
def test_incremental_equals_from_scratch(steps):
    live = Sheet()
    for name, text in steps:
        live[name] = text
    fresh = Sheet()
    for name, text in dict(steps).items():
        fresh[name] = text
    assert {n: live[n] for n in dict(steps)} == {n: fresh[n] for n in dict(steps)}

@given(st.text(max_size=20))
def test_never_crashes(text):
    Sheet()["A1"] = "=" + text

def test_cycle_does_not_spread_to_its_sources():
    sheet = Sheet()
    sheet["A1"] = "=A1 + A2"
    sheet["A2"] = 5
    assert (sheet["A1"], sheet["A2"]) == ("#CYCLE", 5)

def test_long_chain():
    sheet = Sheet()
    sheet["A1"] = 1
    for i in range(2, 3000):
        sheet[f"A{i}"] = f"=A{i - 1} + 1"
    sheet["A1"] = 10
    assert sheet["A2999"] == 3008
```

```sh
pytest -q --no-header test_sheet.py 2>&1 | grep -oE "[0-9]+ (passed|failed)|^E .*" | head -5
```

```text
5 passed
```

Другий тест — головний: **частковий перерахунок мусить дати те саме, що повний**. `eval` тут безпечний: рядок збираємо ми самі, з цифр і дужок.

Він не для краси. Перша версія за будь-якого кола позначала `#CYCLE` **усі** зачеплені клітинки. Hypothesis знайшов два записи, на яких це видно: `A1` посилається на себе й на `A2`, а потім у `A2` пишуть звичайне число. `A2` ні від кого не залежить, але отримувала `#CYCLE`. Жоден приклад, вигаданий руками, цього не ловив.

## Ключовий приклад: у якому порядку рахувати

**Спосіб 1 — згори вниз, зліва направо.** Перші таблиці так і робили: доводилося натискати «перерахувати» кілька разів.

**Спосіб 2 — рекурсія з пам'яттю:** потрібна `B1` — порахуй спершу її. Просто, коло видно за позначкою «у роботі», але ланцюжок на 3000 клітинок упирається в межу рекурсії.

**Спосіб 3 — топологічний порядок** лише для зачеплених.

```python
from graphlib import CycleError, TopologicalSorter

sources = {"C1": {"B1", "D1"}, "B1": {"A1"}, "D1": set(), "A1": set()}

def recursive(cell, done, active=()):
    if cell in active:
        raise RecursionError(" -> ".join((*active, cell)))
    for source in sorted(sources[cell]):
        if source not in done:
            recursive(source, done, (*active, cell))
    done.append(cell)
    return done

print(recursive("C1", []))
order = list(TopologicalSorter(sources).static_order())
print(all(order.index(s) < order.index(c) for c in sources for s in sources[c]))
sources["A1"] = {"C1"}
try:
    list(TopologicalSorter(sources).static_order())
except CycleError as error:
    print(len(error.args[1]))
```

```text
▶ ['A1', 'B1', 'D1', 'C1']
▶ True
▶ 4
```

**Урок:** «перерахувати лише потрібне в правильному порядку» — та сама задача в таблиці, у `make`, у React і в базі даних.

## Кілька способів зрозуміти

- **Доміно.** Змінили клітинку — падають лише ті, що стоять за нею.
- **Рецепт.** Спершу тісто, потім начинка, потім пиріг: топологічний порядок знає кожна кухня.
- **Магніти.** Оператори притягують числа з різною силою: `*` відбирає двійку в `+`.

## Передбачте

1. `=A1+A1` і змінили `A1`: скільки разів порахується?

*Міркування:* раз: `_users` — множина.

2. Що дасть `s["a1"]`?

*Міркування:* те саме, що `A1`: імена зведено до великих на вході.

3. Клітинка, що посилається на порожню?

*Міркування:* 0. А в `SUM` і `COUNT` порожніх просто немає: їх пропускаємо.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `eval` для формул | чужий код | власний розбирач |
| Не прибрати старі зв'язки | зайві перерахунки, привиди кіл | `discard` перед заміною |
| Помилка клітинки як виняток назовні | одна погана клітинка ламає таблицю | помилка — значення |
| Рекурсивний обчислювач ланцюжків | межа 1000 | топологічний порядок |
| Рядок `"#DIV/0"` як звичайний текст | не відрізнити від введеного | об'єкт `FormulaError` |

## Шпаргалка

- Лексер → Претт → `match` по дереву.
- `_users` — хто залежить від мене; `references` — від кого залежу я.
- `TopologicalSorter(граф).static_order()`, `CycleError`.
- Властивість: частковий = повний.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Яке дерево дасть `2 * 3 + 4 ^ 2`?

```python
from formula import parse

print(parse("2 * 3 + 4 ^ 2"))
```

### Рівень 2. Пояснити

**2.** Чому сила мінуса-знака (5) між `*` і `^`?

### Рівень 3. Дописати

**3.** Додайте функцію `AVG`, не змінюючи `sheet.py`.

**4.** Скасування змін (`undo`).

**5.** Збережіть таблицю в CSV: і формули, і значення.

**6.** Покажіть, від кого залежить клітинка, деревом.

### Рівень 4. Глибше

**7.** Чому `_affected` і `_recompute` розділені на два проходи?

**8.** Що змінити, щоб таблиця на мільйон клітинок із `SUM(A1:A1000000)` не гальмувала?

### Відповіді

1. `Binary(op='+', left=Binary(op='*', left=Number(value=2.0), right=Number(value=3.0)), right=Binary(op='^', left=Number(value=4.0), right=Number(value=2.0)))`. Корінь — `+`: він найслабший, тож виконується останнім.

2. Щоб `-2^2` було `-(2^2) = -4`, як у математиці, але `-2*3` — `(-2)*3`. У справжньому Excel інакше: там `-2^2` дає 4.

3. Один з розв'язків:

   ```python
   import sheet
   from nodes import DivisionByZero

   def average(xs):
       if not xs:
           raise DivisionByZero
       return sum(xs) / len(xs)

   sheet.FUNCTIONS["AVG"] = average
   s = sheet.Sheet()
   s["A1"], s["A2"] = 1, 4
   s["B1"], s["B2"] = "=AVG(A1:A9)", "=AVG(C1:C9)"
   print(s["B1"], s["B2"])
   ```

   ```text
   ▶ 2.5 #DIV/0
   ```
   Таблиця функцій — словник, тож розширювати можна збоку.

4. Один з розв'язків:

   ```python
   from sheet import Sheet

   class UndoSheet(Sheet):
       def __init__(self):
           super().__init__()
           self._history = []

       def __setitem__(self, name, text):
           self._history.append((name, self.text(name)))
           super().__setitem__(name, text)

       def undo(self):
           if self._history:
               super().__setitem__(*self._history.pop())

   s = UndoSheet()
   s["A1"], s["B1"] = 1, "=A1*10"
   s["A1"] = 7
   print(s["B1"], end=" ")
   s.undo()
   print(s["B1"])
   ```

   ```text
   ▶ 70.0 10.0
   ```
   Досить пам'ятати **текст** однієї клітинки: решта виводиться з нього. Порожній текст поводиться як порожній рядок, а не як відсутня клітинка; чесне видалення потребувало б `__delitem__`.

5. Один з розв'язків:

   ```python
   import csv
   from io import StringIO

   from graph import join
   from sheet import Sheet

   s = Sheet()
   s["A1"], s["B1"], s["A2"] = 2, "=A1*3", "x, y"

   def dump(sheet, columns, rows, get):
       out = StringIO()
       writer = csv.writer(out, lineterminator="\n")
       for r in range(1, rows + 1):
           writer.writerow([get(join(c, r)) if sheet.text(join(c, r)) else "" for c in range(1, columns + 1)])
       return out.getvalue()

   print(dump(s, 2, 2, s.text), end="")
   print(dump(s, 2, 2, s.__getitem__), end="")
   ```

   ```text
   ▶ 2,=A1*3
   ▶ "x, y",
   ▶ 2.0,6.0
   ▶ "x, y",
   ```

6. Один з розв'язків:

   ```python
   from sheet import Sheet

   s = Sheet()
   s["A1"], s["A2"] = 1, 2
   s["B1"] = "=A1 + A2"
   s["C1"] = "=B1 * A1"

   def explain(sheet, name, depth=0):
       print("  " * depth + f"{name} = {sheet[name]}  {sheet.text(name)}")
       for source in sorted(sheet._sources(name)):
           explain(sheet, source, depth + 1)

   explain(s, "C1")
   ```

   ```text
   ▶ C1 = 3.0  =B1 * A1
   ▶   A1 = 1.0  1
   ▶   B1 = 3.0  =A1 + A2
   ▶     A1 = 1.0  1
   ▶     A2 = 2.0  2
   ```

7. Перший знаходить, **кого** зачепило (будь-який порядок), другий — **у якому порядку** рахувати. Якщо рахувати відразу під час обходу, «ромб» `A → B, C → D` порахував би `D` двічі, причому вперше — зі старим значенням `C`.

8. Діапазон зараз розгортається в мільйон зв'язків. Зберігати його як **одну** вершину графа, а запит «які діапазони містять цю клітинку» вирішувати деревом відрізків; суму підтримувати різницею: додати нове, відняти старе.
