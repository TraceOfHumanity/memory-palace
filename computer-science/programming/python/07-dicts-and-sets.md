# Python: словники й множини

Словник — серце Python. Модуль, об'єкт, клас, простір імен — усередині всюди словники, тому їх зробили дуже швидкими. А множина — словник без значень, і вона перетворює багато циклів на один рядок.

Пов'язані нотатки: [06-lists-and-tuples.md](06-lists-and-tuples.md), [15-data-model.md](15-data-model.md), [20-python-standard-library.md](20-python-standard-library.md), [хеш-таблиця](../js/common/data-structures/HashTable/HashTable.md), [[Python — зміст]].

---

## 1. Словник

```python
d = {"a": 1, "b": 2}
d["c"] = 3
d["x"]
d.get("x"), d.get("x", 0)
"a" in d, 1 in d
d.pop("a"), d.pop("zzz", None)
d
list(d), list(d.values()), list(d.items())
dict([("k", 1)]), dict(zip("ab", [1, 2])), dict(name="Ann")
```

```text
✗ KeyError: 'x'
▶ (None, 0)
▶ (True, False)
▶ (1, None)
▶ {'b': 2, 'c': 3}
▶ (['b', 'c'], [2, 3], [('b', 2), ('c', 3)])
▶ ({'k': 1}, {'a': 1, 'b': 2}, {'name': 'Ann'})
```

Відсутній ключ — `KeyError`, а не `undefined`. `in` шукає серед **ключів**. Порядок — порядок додавання, це обіцянка мови.

## 2. Об'єднання й включення

```python
{"a": 1, "b": 2} | {"b": 9, "c": 3}
d = {"a": 1}
d |= {"z": 0}
d
{word: len(word) for word in ["fig", "apple"]}
{v: k for k, v in {"a": 1, "b": 2}.items()}
```

```text
▶ {'a': 1, 'b': 9, 'c': 3}
▶ {'a': 1, 'z': 0}
▶ {'fig': 3, 'apple': 5}
▶ {1: 'a', 2: 'b'}
```

За збігу ключів перемагає правий.

## 3. «Немає — створи»

Згрупувати слова за першою літерою. Чотири записи тієї самої думки:

```python
from collections import defaultdict

words = ["apple", "avocado", "banana", "blueberry", "cherry"]

one = {}
for w in words:
    if w[0] not in one:
        one[w[0]] = []
    one[w[0]].append(w)

two = {}
for w in words:
    two.setdefault(w[0], []).append(w)

three = defaultdict(list)
for w in words:
    three[w[0]].append(w)

print(one == two == three)
print(dict(three))
print(three["z"], "z" in three)
```

```text
▶ True
▶ {'a': ['apple', 'avocado'], 'b': ['banana', 'blueberry'], 'c': ['cherry']}
▶ [] True
```

`defaultdict` зручний, але **саме читання створює ключ**. Де це шкодить — віддавайте назовні `dict(three)`.

## 4. Види

`keys()`, `values()`, `items()` — не копії, а **живі вікна**. `keys()` та `items()` уміють дії множин:

```python
old = {"a": 1, "b": 2}
new = {"b": 3, "c": 4}
old.keys() - new.keys(), new.keys() - old.keys()
sorted(old.keys() & new.keys())
```

```text
▶ ({'a'}, {'c'})
▶ ['b']
```

Три рядки — і маєте різницю двох налаштувань.

## 5. Множина

```python
a = {1, 2, 3}
b = {3, 4}
a | b, a & b, a - b, a ^ b
{1, 2} <= a, a.isdisjoint({9})
a.add(3)
a.discard(99)
len(a), set(), {}
sorted(set("hello"))
```

```text
▶ ({1, 2, 3, 4}, {3}, {1, 2}, {1, 2, 4})
▶ (True, True)
▶ (3, set(), {})
▶ ['e', 'h', 'l', 'o']
```

- `{}` — порожній **словник**; порожня множина — `set()`.
- `remove` помиляється, якщо немає; `discard` — ні.
- Порядку немає. Для рядків він ще й різний у кожному запуску: хеш рядків навмисно випадковий.
- `frozenset` — незмінювана; може бути ключем або елементом множини.

## 6. Хто може бути ключем

Той, хто має **хеш**, що не змінюється, поки об'єкт живе.

```python
{(1, 2): "ok"}
{[1, 2]: "no"}
hash(1) == hash(1.0)
```

```text
▶ {(1, 2): 'ok'}
✗ TypeError: cannot use 'list' as a dict key (unhashable type: 'list')
▶ True
```

Правило: рівні об'єкти мають рівні хеші. Навпаки — не обов'язково.

Чому змінюваний ключ небезпечний:

```python
class Box:
    def __init__(self, n):
        self.n = n

    def __eq__(self, other):
        return self.n == other.n

    def __hash__(self):
        return hash(self.n)

b = Box(1)
s = {b}
b.n = 2
print(b in s, len(s))
```

```text
▶ False 1
```

Об'єкт є, а знайти його не можна: шукають там, куди вказує новий хеш.

## 7. Як усе влаштовано

```text
індекси:  [ -, 1, -, -, 0, -, 2, - ]      розріджена таблиця маленьких чисел
записи:   [ (hash, "b", 2), (hash, "a", 1), (hash, "c", 3) ]   щільно, у порядку додавання
```

1. `hash(key)` дає місце в таблиці індексів.
2. Там номер запису. Порівняти хеш, потім `is`, потім `==`.
3. Зайнято чужим — наступне місце за формулою, що враховує всі біти хеша.
4. Заповнено на ⅔ — таблиця росте.

Звідси дві властивості: записи щільні, тож порядок збережено **безкоштовно**; пошук, вставка й видалення — O(1) у середньому.

Екземпляри одного класу ділять таблицю ключів між собою й зберігають лише значення: тому тисячі однакових об'єктів не такі дорогі.

## 8. `Counter`

```python
from collections import Counter
c = Counter("mississippi")
c.most_common(2)
c["z"]
c + Counter("miss"), Counter("aab") - Counter("ab")
sorted(Counter(a=2, b=1).elements())
Counter("listen") == Counter("silent")
```

```text
▶ [('i', 4), ('s', 4)]
▶ 0
▶ (Counter({'s': 6, 'i': 5, 'm': 2, 'p': 2}), Counter({'a': 1}))
▶ ['a', 'a', 'b']
▶ True
```

Відсутнє — нуль, без помилки й без створення.

## Ключовий приклад: пара з потрібною сумою

У списку знайти два числа із сумою `target`.

**Спосіб 1 — усі пари.** O(n²).

**Спосіб 2 — відсортувати й іти з країв.** O(n log n), індекси губляться.

**Спосіб 3 — словник баченого.** Для кожного `x` питаємо: чи бачили `target - x`? O(n).

```python
def pairs(xs, target):
    for i in range(len(xs)):
        for j in range(i + 1, len(xs)):
            if xs[i] + xs[j] == target:
                return i, j

def seen(xs, target):
    where = {}
    for i, x in enumerate(xs):
        if target - x in where:
            return where[target - x], i
        where[x] = i

data = [8, 3, 11, 5, 2]
print(pairs(data, 13), seen(data, 13), seen(data, 100))
```

```text
▶ (0, 3) (0, 3) None
```

**Урок:** «чи траплялося вже таке?» — завжди питання до словника чи множини.

## Кілька способів зрозуміти

- **Гардероб.** Ключ — номерок: не шукаємо, а йдемо прямо до гачка.
- **Покажчик у книжці.** Окремо маленький покажчик, окремо текст по порядку.
- **Кола Венна.** `&`, `|`, `-`, `^` — те, що малюють у школі.

## Передбачте

1. `d = {True: "a", 1: "b", 1.0: "c"}`, що в `d`?

*Міркування:* `{True: 'c'}`: ключі рівні, лишився перший, а значення — останнє.

2. `set([1, 2]) == {2, 1}` і `[1, 2] == [2, 1]`?

*Міркування:* `True` і `False`.

3. Чи можна змінити **значення** наявного ключа під час обходу?

*Міркування:* так. Заборонено міняти кількість ключів.

## Типові помилки

| Помилка | Наслідок | Як правильно |
|---|---|---|
| `{}` як множина | словник | `set()` |
| `if k in d.keys()` | зайве слово | `if k in d` |
| `d[k]`, коли ключа може не бути | `KeyError` | `get` або `in` |
| `dict.fromkeys(keys, [])` | один список на всіх | `{k: [] for k in keys}` |
| Покладатися на порядок множини | різний вивід | `sorted(s)` |

## Шпаргалка

- `get`, `setdefault`, `pop(k, None)`, `items`, `|`.
- `defaultdict(list)` — групувати, `Counter` — рахувати.
- Множини: `& | - ^ <=`.
- Ключ — хешований і незмінний.

## Задачі для закріплення

### Рівень 1. Основи

**1.** Що покаже REPL?

```python
d = {"a": 1}
d.setdefault("a", 5), d.setdefault("b", 5)
d
{1, 2, 3} - {2}, {1, 2} ^ {2, 3}
```

**2.** Чому `d.fromkeys` зі списком небезпечний?

```python
d = dict.fromkeys("ab", [])
d["a"].append(1)
d
```

### Рівень 2. Прокрутіть у голові

**3.** Який найшвидший спосіб дізнатися, чи всі елементи списку різні?

### Рівень 3. Написати

**4.** Згрупуйте анаграми.

**5.** Порівняйте два словники: що додано, прибрано, змінено.

**6.** Напишіть LRU-кеш на основі порядку словника.

### Рівень 4. Глибше

**7.** Навіщо Python робить хеш рядків випадковим у кожному запуску?

**8.** Чому хеш цілого — саме число, і чи це не погано?

### Відповіді

1. Результат:

   ```text
   ▶ (1, 5)
   ▶ {'a': 1, 'b': 5}
   ▶ ({1, 3}, {1, 3})
   ```

   `setdefault` не чіпає наявного.

2. `{'a': [1], 'b': [1]}`. Обидва ключі вказують на той самий список.

3. `len(set(xs)) == len(xs)`, якщо елементи хешовані. O(n), але без раннього виходу.

4. Один з розв'язків:

   ```python
   from collections import defaultdict

   def anagrams(words):
       groups = defaultdict(list)
       for w in words:
           groups["".join(sorted(w))].append(w)
       return list(groups.values())

   print(anagrams(["eat", "tea", "tan", "ate", "nat", "bat"]))
   ```

   ```text
   ▶ [['eat', 'tea', 'ate'], ['tan', 'nat'], ['bat']]
   ```
   Ключ — «канонічний вигляд»: однаковий для всіх, кого вважаємо однаковими.

5. Один з розв'язків:

   ```python
   def diff(old, new):
       return {
           "added": {k: new[k] for k in new.keys() - old.keys()},
           "removed": {k: old[k] for k in old.keys() - new.keys()},
           "changed": {k: (old[k], new[k]) for k in old.keys() & new.keys() if old[k] != new[k]},
       }

   print(diff({"a": 1, "b": 2, "c": 3}, {"b": 2, "c": 9, "d": 4}))
   ```

   ```text
   ▶ {'added': {'d': 4}, 'removed': {'a': 1}, 'changed': {'c': (3, 9)}}
   ```

6. Один з розв'язків:

   ```python
   class LRU:
       def __init__(self, size):
           self.size, self.data = size, {}

       def get(self, key, default=None):
           if key not in self.data:
               return default
           self.data[key] = value = self.data.pop(key)
           return value

       def put(self, key, value):
           self.data.pop(key, None)
           self.data[key] = value
           if len(self.data) > self.size:
               del self.data[next(iter(self.data))]

   c = LRU(2)
   c.put("a", 1)
   c.put("b", 2)
   c.get("a")
   c.put("c", 3)
   print(c.data)
   ```

   ```text
   ▶ {'a': 1, 'c': 3}
   ```
   Вийняти й покласти — опинитися в кінці. Найдавніший — перший. `OrderedDict.move_to_end` робить те саме швидше, коли видалень багато.

7. Щоб ніхто не міг надіслати тисячі ключів з однаковим хешем і перетворити O(1) на O(n) (атака 2011 року). Для відтворюваності є `PYTHONHASHSEED`.

8. `hash(n) == n` (за модулем 2⁶¹ − 1): швидко, а послідовні числа лягають у різні комірки без зіткнень. Від підібраних чисел захищає лише формула обходу, тож теоретично атака можлива.
