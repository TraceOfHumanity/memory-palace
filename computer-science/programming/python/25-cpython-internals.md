# Python: CPython зсередини

Що стається між `python3 main.py` і результатом? Текст стає байткодом, байткод виконує цикл на C, об'єкти рахують, хто на них дивиться. Знаючи це, ви перестанете гадати, чому щось повільне чи не звільняє пам'яті.

Пов'язані нотатки: [02-objects-and-names.md](02-objects-and-names.md), [26-python-performance.md](26-python-performance.md), [27-threads-and-processes.md](27-threads-and-processes.md), [[C — зміст]], [[Python — зміст]].

---

## 1. Шлях програми

```text
текст → токени → дерево (AST) → таблиця імен → байткод → цикл виконання (→ JIT)
```

```python
import ast
import dis

source = "total = price * 2 + 1"
print(ast.dump(ast.parse(source).body[0].value, indent=2))
code = compile(source, "<demo>", "exec")
print(code.co_names, code.co_consts)
print([i.opname for i in dis.get_instructions(code)])
```

```text
▶ BinOp(
▶   left=BinOp(
▶     left=Name(id='price', ctx=Load()),
▶     op=Mult(),
▶     right=Constant(value=2)),
▶   op=Add(),
▶   right=Constant(value=1))
▶ ('price', 'total') (2, None)
▶ ['RESUME', 'LOAD_NAME', 'LOAD_SMALL_INT', 'BINARY_OP', 'LOAD_SMALL_INT', 'BINARY_OP', 'STORE_NAME', 'LOAD_CONST', 'RETURN_VALUE']
```

Це **стекова машина**: `LOAD` кладе на стек, `BINARY_OP` знімає два й кладе результат, `STORE` забирає.

Байткод модулів зберігають у `__pycache__/*.pyc`, щоб не компілювати щоразу. Він залежить від версії Python і **не** прискорює саме виконання.

## 2. Компілятор трохи думає

```python
import dis

def f():
    return 24 * 60 * 60

def g(x):
    return x in {1, 2, 3}

print(f.__code__.co_consts)
print(g.__code__.co_consts)
```

```text
▶ (24, 86400)
▶ (1, frozenset({1, 2, 3}))
```

Сталі обчислено наперед; множина-літерал у `in` стала `frozenset`. Більших оптимізацій він не робить: будь-яке ім'я може змінитися під час роботи.

## 3. Кадр

Кожен виклик має кадр: локальні змінні в масиві, стек обчислень, посилання на код і на того, хто викликав.

```python
import sys

def who_called():
    frame = sys._getframe(1)
    return frame.f_code.co_name, dict(frame.f_locals)

def checkout():
    price = 5
    return who_called()

print(checkout())
```

```text
▶ ('checkout', {'price': 5})
```

Так працюють налагоджувачі, `logging` (номер рядка) і сліди помилок. Кадри генераторів живуть між `next`.

## 4. Об'єкт у пам'яті

```c
struct PyObject {
    Py_ssize_t ob_refcnt;
    PyTypeObject *ob_type;
};
```

Шістнадцять байтів заголовка має навіть число. Тому `[1.0] * n` різних чисел займає в кілька разів більше, ніж масив C.

```python
import sys
sys.getsizeof(1), sys.getsizeof(1.0), sys.getsizeof(""), sys.getsizeof([]), sys.getsizeof({})
from array import array
xs = [float(i) for i in range(1000)]
sys.getsizeof(xs) + sum(map(sys.getsizeof, xs)), sys.getsizeof(array("d", xs))
```

```text
▶ (28, 24, 41, 56, 64)
▶ (32856, 8080)
```

`getsizeof` рахує лише сам об'єкт, без вмісту.

## 5. Лічильник посилань

```python
import weakref

class Node:
    def __init__(self, name):
        self.name = name

a = Node("a")
watch = weakref.ref(a, lambda _: print("a is gone"))
b = a
del a
print("still here:", watch() is b)
b = None
print("after")
```

```text
▶ still here: True
▶ a is gone
▶ after
```

Нуль посилань — об'єкт знищено **негайно**. Це передбачувано: файл закриється, пам'ять повернеться. Ціна — кожне присвоєння змінює лічильник.

Числа −5…256 та інші сталі, як `None`, — **безсмертні**: їхнього лічильника не чіпають.

## 6. Цикли й збирач

```python
import gc
import weakref

class Node:
    pass

gc.disable()
a, b = Node(), Node()
a.other, b.other = b, a
watch = weakref.ref(a)
del a, b
print("leaked:", watch() is not None)
gc.collect()
print("after gc:", watch() is None)
```

```text
▶ leaked: True
▶ after gc: True
```

Двоє тримають одне одного: лічильник ніколи не стане нулем. Окремий **збирач циклів** час від часу обходить контейнери і віднімає внутрішні посилання; у кого лишився нуль — сміття. Молоді об'єкти він перевіряє частіше: більшість помирає рано.

Вимикають його лише в особливих випадках. Краще не робити циклів: зворотні посилання — через `weakref`.

## 7. Чому «пам'ять не повертається»

CPython бере в системи великі ділянки й ділить їх сам (`pymalloc`, об'єкти до 512 байтів). Ділянку повернуть, лише коли в ній **усе** вільне. Тому після піку процес може лишитися великим, хоча об'єктів уже немає: це не витік, пам'ять піде на наступні об'єкти.

Справжній витік — те, на що є посилання: глобальний список, кеш без межі, обробники подій. Шукають `tracemalloc`:

```python
import tracemalloc

cache = []

def handle(n):
    cache.append("x" * 1000 + str(n))

tracemalloc.start()
before = tracemalloc.take_snapshot()
for n in range(1000):
    handle(n)
top = tracemalloc.take_snapshot().compare_to(before, "lineno")[0]
print(top.traceback[0].lineno, top.size_diff > 1_000_000, top.count_diff)
```

```text
▶ 7 True 1001
```

## 8. Інтерпретатор, що вчиться

З 3.11 байткод **спеціалізується**: якщо `a + b` кілька разів складав цілі, інструкція `BINARY_OP` замінює себе на `BINARY_OP_ADD_INT`. Прийде рядок — повернеться назад.

```python
import dis

def add(a, b):
    return a + b

for _ in range(1000):
    add(1, 2)
print([i.opname for i in dis.get_instructions(add, adaptive=True) if "BINARY" in i.opname])
```

```text
▶ ['BINARY_OP_ADD_INT']
```

Висновок для вас: **однакові типи в гарячому місці швидші**. Понад це є експериментальний JIT: `PYTHON_JIT=1`.

## 9. GIL

Лічильники посилань змінюють усі потоки. Щоб не замикати кожен об'єкт, CPython має один замок: байткод у мить виконує **лише один потік**. Є і збірка без нього, `python3.14t`: у ній лічильник розділено на «свій» і «чужий». Наслідки — у [27-threads-and-processes.md](27-threads-and-processes.md).

## 10. Розширення

Гарячу частину пишуть на іншій мові: C API, `pybind11` (C++), PyO3 (Rust), Cython. Готову бібліотеку C можна викликати й без компіляції:

```python
import ctypes

libc = ctypes.CDLL(None)
libc.strlen.argtypes = [ctypes.c_char_p]
libc.strlen.restype = ctypes.c_size_t
print(libc.strlen(b"hello"))
```

```text
▶ 5
```

Типи мусите вказати ви; помилка — не виняток, а падіння процесу.

## Ключовий приклад: чому `s += x` у циклі іноді швидкий

Рядки незмінні: кожне `+=` мало б копіювати все — O(n²).

**Спосіб 1 — поміряти.** У CPython таке часто лінійне. Дивно.

**Спосіб 2 — згадати лічильник.** Якщо на рядок дивиться лише одна змінна, ніхто не помітить зміни на місці: CPython **розширює** його. Друге посилання — і фокус зникає.

**Спосіб 3 — не залежати від фокусу:** `"".join(parts)` лінійний завжди.

```python
import time

def build(n, keep):
    s, other = "", None
    start = time.perf_counter()
    for _ in range(n):
        s += "x" * 50
        if keep:
            other = s
    return time.perf_counter() - start

alone, shared = build(20_000, False), build(20_000, True)
print("second reference is much slower:", shared > 5 * alone)
```

```text
▶ second reference is much slower: True
```

**Урок:** оптимізації рушія — подарунок, а не обіцянка. Пишіть алгоритм, що швидкий і без них.

## Кілька способів зрозуміти

- **Кухар і рецепт.** Байткод — короткі кроки, цикл виконання — кухар, що читає їх один за одним.
- **Гардероб із жетонами.** Пальто тримають, доки хоч один жетон на руках. Двоє обмінялися жетонами й пішли — потрібен обхід.
- **Стежка.** Спеціалізація: де ходять однаково, протоптують коротшу дорогу.

## Передбачте

1. `sys.getrefcount(x)` для нового об'єкта в змінній?

*Міркування:* залежить від версії: сам виклик теж міг додати посилання. Абсолютні числа не важливі, важлива різниця.

2. Чи прискорить `.pyc` довгий розрахунок?

*Міркування:* ні, лише старт.

3. `del big_list` звільняє пам'ять?

*Міркування:* видаляє **ім'я**. Об'єкт — лише якщо це було останнє посилання.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `gc.collect()` у циклі | повільно й даремно | знайти, хто тримає |
| Чекати `__del__` | невідомо коли | `with` |
| `getsizeof` як «скільки займає» | лише оболонка | `tracemalloc` |
| Зберегти виняток у змінній класу | тримає всі кадри | лише текст |
| `ctypes` без `argtypes` | обрізані вказівники | вказати |

## Шпаргалка

- `dis.dis(f)`, `ast.dump`, `f.__code__`.
- Лічильник → негайно; цикли → `gc`.
- `weakref` для зворотних посилань і кешів.
- `tracemalloc.compare_to`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що змінить видалення `__pycache__`?

### Рівень 2. Прокрутіть у голові

**2.** Що надрукує програма й у якому порядку?

```python
class Loud:
    def __init__(self, name):
        self.name = name

    def __del__(self):
        print("bye", self.name)


def f():
    x = Loud("local")
    print("in f")


f()
items = [Loud("a"), Loud("b")]
items.pop(0)
print("after pop")
items = None
print("end")
```

### Рівень 3. Написати

**3.** Напишіть маленький стековий інтерпретатор: `LOAD n`, `ADD`, `MUL`, `JUMP_IF`, `DUP`, `PRINT`.

**4.** За допомогою `ast` знайдіть усі функції зі змінюваним значенням за замовчуванням.

**5.** Кеш, що не тримає об'єкти живими.

### Рівень 4. Глибше

**6.** Чому в CPython не прибрали лічильник посилань на користь самого лише збирача, як у JavaScript?

### Відповіді

1. Наступний запуск буде трохи довшим, теку створять знову. Нічого не втрачено.

2. Результат:

   ```text
   ▶ in f
   ▶ bye local
   ▶ bye a
   ▶ after pop
   ▶ bye b
   ▶ end
   ```

   Кожен зникає в ту саму мить, коли зникло останнє посилання.

3. Один з розв'язків:

   ```python
   def run(program):
       stack, i = [], 0
       while i < len(program):
           op, *arg = program[i]
           i += 1
           match op:
               case "LOAD":
                   stack.append(arg[0])
               case "DUP":
                   stack.append(stack[-1])
               case "ADD":
                   stack.append(stack.pop() + stack.pop())
               case "MUL":
                   stack.append(stack.pop() * stack.pop())
               case "PRINT":
                   print(stack[-1])
               case "JUMP_IF":
                   if stack[-1]:
                       i = arg[0]
               case _:
                   raise ValueError(f"unknown op {op}")

   run([("LOAD", 3), ("PRINT",), ("LOAD", -1), ("ADD",), ("JUMP_IF", 1)])
   run([("LOAD", 2), ("LOAD", 5), ("MUL",), ("PRINT",)])
   ```

   ```text
   ▶ 3
   ▶ 2
   ▶ 1
   ▶ 10
   ```
   Цикл CPython — те саме, лише написане на C і з двома сотнями інструкцій.

4. Один з розв'язків:

   ```python
   import ast

   source = """
   def ok(a, b=1): ...
   def bad(a, b=[]): ...
   def worse(*, c={}): ...
   """

   def suspicious(tree):
       for node in ast.walk(tree):
           if isinstance(node, ast.FunctionDef):
               defaults = [*node.args.defaults, *filter(None, node.args.kw_defaults)]
               if any(isinstance(d, (ast.List, ast.Dict, ast.Set)) for d in defaults):
                   yield node.name, node.lineno

   print(list(suspicious(ast.parse(source))))
   ```

   ```text
   ▶ [('bad', 3), ('worse', 4)]
   ```

5. Один з розв'язків:

   ```python
   import weakref

   class Image:
       def __init__(self, name):
           self.name = name

   cache = weakref.WeakValueDictionary()

   def load(name):
       image = cache.get(name)
       if image is None:
           image = cache[name] = Image(name)
       return image

   a = load("cat")
   print(load("cat") is a, len(cache))
   del a
   print(len(cache))
   ```

   ```text
   ▶ True 1
   ▶ 0
   ```

6. На ньому стоять тисячі розширень на C і звичка, що файл закривається відразу. До того ж пам'ять повертається рівномірно, без пауз. Ціна — робота на кожному посиланні й складність багатопотоковості.
