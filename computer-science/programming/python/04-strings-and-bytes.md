# Python: рядки й байти

Рядок у Python — послідовність **символів Unicode**, байти — послідовність чисел 0–255. Це два різні типи, і мова не дає їх змішати. Половина помилок із «кракозябрами» зникає, коли це розрізняти.

Пов'язані нотатки: [02-objects-and-names.md](02-objects-and-names.md), [12-files-and-context-managers.md](12-files-and-context-managers.md), [[Регулярні вирази — зміст]], [[Python — зміст]].

---

## 1. Запис

```python
'single', "double"
"it's", 'say "hi"'
r"C:\new", "C:\\new"
print("""two
lines""")
"tab\tnew\u0456"
```

```text
▶ ('single', 'double')
▶ ("it's", 'say "hi"')
▶ ('C:\\new', 'C:\\new')
▶ two
▶ lines
▶ 'tab\tnewі'
```

`r"…"` не чіпає зворотних скісних: для регулярних виразів і шляхів Windows. Рядки в потрійних лапках зберігають переноси.

## 2. Доступ і зрізи

```python
s = "Python"
s[0], s[-1], len(s)
s[1:4], s[:2], s[-3:], s[::2], s[::-1]
s[100:]
s[100]
s[0] = "J"
```

```text
▶ ('P', 'n', 6)
▶ ('yth', 'Py', 'hon', 'Pto', 'nohtyP')
▶ ''
✗ IndexError: string index out of range
✗ TypeError: 'str' object does not support item assignment
```

`s[a:b]` — від `a` до `b`, **не включаючи** `b`. Тому `s[:n] + s[n:] == s` завжди, а довжина зрізу — `b - a`. Зріз за межами не помиляється, індекс — так. Окремого типу «символ» немає: `s[0]` — теж рядок.

## 3. Методи, які справді вживають

```python
"  hi \n".strip()
"a,b,,c".split(","), " a  b ".split()
"-".join(["x", "y", "z"])
"key=value=x".partition("=")
"report.csv".removesuffix(".csv")
"Hello".replace("l", "L"), "hello world".title()
"banana".count("an"), "banana".find("z"), "nan" in "banana"
"abc".startswith(("a", "x"))
"42".isdecimal(), "7".zfill(3)
```

```text
▶ 'hi'
▶ (['a', 'b', '', 'c'], ['a', 'b'])
▶ 'x-y-z'
▶ ('key', '=', 'value=x')
▶ 'report'
▶ ('HeLLo', 'Hello World')
▶ (2, -1, True)
▶ True
▶ (True, '007')
```

- `split()` без аргументу ділить за **будь-якими** пробілами й викидає порожні. `split(" ")` — ні.
- `partition` завжди дає три частини, зручніше за `split("=", 1)`.
- `strip("abc")` прибирає **символи** з набору, а не підрядок. Для підрядка — `removeprefix`, `removesuffix`.
- `find` повертає −1, `index` кидає виняток.

## 4. f-рядки

```python
name, price, share = "tea", 1234.5, 0.256
f"{name}: {price:,.2f}"
f"{share:.1%}|{name:>6}|{name:^7}|{name:<5}|"
f"{255:08b} {255:x} {7:03d} {1e9:.2e}"
f"{price=}"
f"{name!r}"
width = 8
f"{name:*^{width}}"
f"{{literal}}"
```

```text
▶ 'tea: 1,234.50'
▶ '25.6%|   tea|  tea  |tea  |'
▶ '11111111 ff 007 1.00e+09'
▶ 'price=1234.5'
▶ "'tea'"
▶ '**tea***'
▶ '{literal}'
```

Після `:` — **формат**: заповнення, вирівнювання (`<`, `>`, `^`), ширина, `,` для тисяч, точність, вид. `=` друкує й вираз, і значення: найзручніший спосіб швидко подивитися.

`!r` кличе `repr`: видно лапки, `\n`, порожнє. У повідомленнях про помилки пишіть саме його.

**t-рядки** (3.14) виглядають так само, але повертають не текст, а шаблон із частинами: бібліотека може сама екранувати вставлене.

```python
user = "<b>"
t = t"Hi {user}"
t.strings, t.values
```

```text
▶ (('Hi ', ''), ('<b>',))
```

## 5. Unicode

```python
"ї", len("ї"), ord("ї"), chr(1111)
"їжак".upper()
"ß".upper(), "Straße".casefold() == "STRASSE".casefold()
len("👨‍👩‍👧")
```

```text
▶ ('ї', 1, 1111, 'ї')
▶ 'ЇЖАК'
▶ ('SS', True)
▶ 5
```

Рядок складається з **кодових точок**, а те, що око бачить одним знаком, може мати кілька. Буква `ї` теж має два записи:

```python
import unicodedata

one = "\u0457"
two = "\u0456\u0308"
print(one, two, one == two, len(one), len(two))
print(unicodedata.normalize("NFC", two) == one)
```

```text
▶ ї ї False 1 2
▶ True
```

Текст іззовні (імена файлів macOS, копіювання з PDF) **нормалізуйте** в NFC перед порівнянням. Для порівняння без регістру — `casefold`, а не `lower`.

Сортування `sorted` іде за номерами точок, тому «є», «і», «ї», «ґ» опиняються після «я»: правильний український порядок дає бібліотека ICU або власний ключ (задача нижче).

## 6. Байти

```python
data = "їжак".encode()
data
len("їжак"), len(data)
data.decode()
data[0], data[:1]
b"abc" + "d"
```

```text
▶ b'\xd1\x97\xd0\xb6\xd0\xb0\xd0\xba'
▶ (4, 8)
▶ 'їжак'
▶ (209, b'\xd1')
✗ TypeError: can't concat str to bytes
```

- `encode` — текст у байти, `decode` — назад. Типове кодування — UTF-8.
- Індекс байтів дає **число**.
- Файл, сокет, хеш, стиснення працюють із байтами. Текст — усередині програми.

Правило **бутерброда**: байти перетворили на текст на вході, текст на байти — на виході, усередині лише текст.

```python
"їжак".encode().decode("cp1251")
b"\xff".decode()
b"a\xffb".decode(errors="replace")
"їжак".encode("ascii", errors="backslashreplace")
```

```text
▶ 'С—Р¶Р°Рє'
✗ UnicodeDecodeError: 'utf-8' codec can't decode byte 0xff in position 0: invalid start byte
▶ 'a�b'
▶ b'\\u0457\\u0436\\u0430\\u043a'
```

Перший рядок — ті самі «кракозябри»: правильні байти, чуже кодування.

## 7. Склеювання

`+` у циклі створює новий рядок щоразу. Збирайте список і склеюйте раз:

```python
parts = []
for n in range(5):
    parts.append(str(n * n))
print(", ".join(parts))
print(", ".join(str(n * n) for n in range(5)))
```

```text
▶ 0, 1, 4, 9, 16
▶ 0, 1, 4, 9, 16
```

`join` — метод **роздільника** і приймає лише рядки: числа перетворюйте самі.

## 8. Таблиця замін і вирівнювання тексту

```python
"hello".translate(str.maketrans("el", "ip"))
"a.b,c!".translate(str.maketrans("", "", ".,!"))
import textwrap
print(textwrap.fill("the quick brown fox jumps over the dog", 16))
print(textwrap.dedent("""
    code
      nested
""").strip())
```

```text
▶ 'hippo'
▶ 'abc'
▶ the quick brown
▶ fox jumps over
▶ the dog
▶ code
▶   nested
```

## Ключовий приклад: чи паліндром

«А роза упала» знає кожен; наш рядок — `"A man, a plan, a canal: Panama"`. Пробіли, розділові знаки й регістр не враховуємо.

**Спосіб 1 — два вказівники.** Рухатися з країв. Додаткової пам'яті не треба, коду найбільше.

**Спосіб 2 — почистити й обернути.** `t == t[::-1]`.

**Спосіб 3 — порівняти половини через `zip`.** Не будує оберненого рядка й спиняється на першій різниці.

```python
text = "A man, a plan, a canal: Panama"
clean = [c for c in text.casefold() if c.isalnum()]

def pointers(s):
    i, j = 0, len(s) - 1
    while i < j:
        if s[i] != s[j]:
            return False
        i, j = i + 1, j - 1
    return True

print(pointers(clean))
print(clean == clean[::-1])
print(all(a == b for a, b in zip(clean, reversed(clean))))
```

```text
▶ True
▶ True
▶ True
```

**Урок:** спершу зведіть дані до зручного вигляду, а тоді питання стає коротким.

## Кілька способів зрозуміти

- **Намистини.** Рядок — нитка, якої не можна перенизати, лише зробити нову.
- **Ноти й звук.** Текст — ноти, байти — запис. Кодування каже, як грати.
- **Паркани.** Індекси стоять **між** символами: зріз `[1:4]` вирізає від паркана 1 до паркана 4.

## Передбачте

1. `"abc" * 0`, `"" in "abc"`, `"abc".split("")`?

*Міркування:* порожній рядок; `True` (порожнє є всюди); `ValueError` — порожній роздільник заборонено. Символи дає `list("abc")`.

2. `"10" < "9"`?

*Міркування:* `True`: порівнюються символи, а не числа.

3. `"mississippi".strip("mip")`?

*Міркування:* `"ssiss"`: з обох кінців зрізано всі `m`, `i`, `p`.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `s.replace(…)` без присвоєння | нічого не змінилося | `s = s.replace(…)` |
| `open(path)` без `encoding` на старих версіях | інше кодування на Windows | `encoding="utf-8"` |
| `strip(".txt")` | з'їдає зайве | `removesuffix(".txt")` |
| `"Sum: " + 5` | `TypeError` | f-рядок |
| Склеювати в циклі | повільно | `"".join` |

## Шпаргалка

- `s[a:b:c]`, `s[::-1]`, `in`, `split`, `join`, `strip`, `partition`, `removesuffix`.
- `f"{x:>10,.2f}"`, `f"{x=}"`, `f"{x!r}"`.
- `encode` → байти, `decode` → текст.
- Порівнювати чуже: NFC + `casefold`.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що покаже REPL?

```python
"python"[1:-1]
"a-b-c".rsplit("-", 1)
"%".join("abc")
f"{3.14159:.2f}{'x':>3}"
```

### Рівень 2. Прокрутіть у голові

**2.** Скільки байтів у UTF-8 займуть `"a"`, `"є"`, `"€"`, `"🙂"`?

```python
[len(c.encode()) for c in "aє€🙂"]
```

### Рівень 3. Написати

**3.** Шифр Цезаря для латинських літер, решту не чіпати.

**4.** Стисніть повтори: `"aaabcc"` → `"a3b1c2"`.

**5.** Відсортуйте українські слова за абеткою.

**6.** Надрукуйте таблицю з вирівняними стовпцями довільної ширини.

### Рівень 4. Глибше

**7.** Чому `len` рядка — O(1), а UTF-8 цього не дозволяє?

**8.** Чому `"a" is "a"` часто `True`, а `"".join(["a", "b"]) is "ab"` — `False`?

### Відповіді

1. Результат:

   ```text
   ▶ 'ytho'
   ▶ ['a-b', 'c']
   ▶ 'a%b%c'
   ▶ '3.14  x'
   ```

   `rsplit` ділить із правого боку — так відокремлюють останню частину.

2. `[1, 2, 3, 4]`. Що більший номер точки, то довший запис; ASCII лишається однобайтовим.

3. Один з розв'язків:

   ```python
   from string import ascii_lowercase as low, ascii_uppercase as up

   def caesar(text, k):
       k %= 26
       return text.translate(str.maketrans(low + up, low[k:] + low[:k] + up[k:] + up[:k]))

   secret = caesar("Hello, World!", 3)
   print(secret, caesar(secret, -3))
   ```

   ```text
   ▶ Khoor, Zruog! Hello, World!
   ```

4. Один з розв'язків:

   ```python
   from itertools import groupby

   def compress(s):
       return "".join(f"{c}{len(list(group))}" for c, group in groupby(s))

   print(compress("aaabcc"), repr(compress("")))
   ```

   ```text
   ▶ a3b1c2 ''
   ```

5. Один з розв'язків:

   ```python
   ALPHABET = "абвгґдеєжзиіїйклмнопрстуфхцчшщьюя"
   ORDER = {c: i for i, c in enumerate(ALPHABET)}

   def ukrainian(word):
       return [ORDER.get(c, -1) for c in word.casefold()]

   words = ["яма", "їжак", "ґанок", "газ", "єнот", "Дах", "іній"]
   print(sorted(words))
   print(sorted(words, key=ukrainian))
   ```

   ```text
   ▶ ['Дах', 'газ', 'яма', 'єнот', 'іній', 'їжак', 'ґанок']
   ▶ ['газ', 'ґанок', 'Дах', 'єнот', 'іній', 'їжак', 'яма']
   ```

6. Один з розв'язків:

   ```python
   def table(rows):
       widths = [max(len(str(cell)) for cell in column) for column in zip(*rows)]
       return "\n".join("  ".join(f"{cell!s:<{w}}" for cell, w in zip(row, widths)).rstrip() for row in rows)

   print(table([("name", "qty"), ("apple", 5), ("fig", 120)]))
   ```

   ```text
   ▶ name   qty
   ▶ apple  5
   ▶ fig    120
   ```
   `zip(*rows)` перевертає рядки на стовпці.

7. CPython зберігає рядок масивом однакових комірок по 1, 2 або 4 байти, залежно від найбільшого символу. Тому індекс теж O(1). Один емодзі збільшує весь рядок учетверо.

8. Сталі рядки в коді компілятор **інтернує**: однакові зливає. Рядок, створений під час роботи, — окремий об'єкт.
