# Пошук — FTS5, вектори, R-Tree

Звичайний індекс відповідає на «дорівнює» та «від і до». Пошук слів у тексті, схожих за змістом речей і точок на карті потребує інших структур. SQLite має їх у вигляді віртуальних таблиць: FTS5 для тексту, R-Tree для проміжків і розширення для векторів.

Пов'язані нотатки: [[13 Індекси|Індекси]], [[18 Тригери, подання й розширення|Тригери й розширення]], [[05 Вибірка даних у SQLite|Вибірка даних]], [[23 SQLite з Node.js|SQLite з Node.js]], [[SQLite — зміст]].

---

## 1. Кілька способів зрозуміти спеціальні індекси

### Предметний покажчик

FTS5 — покажчик наприкінці книги: слово → сторінки. `LIKE '%слово%'` — гортання всієї книги.

### Вага доказів

Рідкісне слово каже більше за часте, коротка назва — більше за довгий опис. Так рахує `bm25`.

### Карта змісту

Вектор — координати тексту на карті смислів. Близькі точки — схожий зміст, хоч слова різні.

### Коробки в коробках

R-Tree кладе сусідні прямокутники в більші коробки. Коробку, що не перетинає шуканої ділянки, відкидають цілою.

### Ключовий приклад чотирма способами

```sql
CREATE TABLE articles (id INTEGER PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL) STRICT;
INSERT INTO articles VALUES
  (1, 'Coffee brewing', 'Grind the beans and pour hot water slowly. Coffee likes clean water.'),
  (2, 'Tea basics', 'Green tea needs cooler water than black tea or coffee.'),
  (3, 'Garden water', 'Water the garden in the morning. Plants like slow watering.'),
  (4, 'Кава вдома', 'Змеліть зерна й повільно лийте гарячу воду. Кава любить чисту воду.');
WITH RECURSIVE n(i) AS (SELECT 5 UNION ALL SELECT i + 1 FROM n WHERE i < 40) INSERT INTO articles SELECT i, 'Note ' || i, 'Nothing special here.' FROM n;
CREATE VIRTUAL TABLE articles_fts USING fts5(title, body, content = 'articles', content_rowid = 'id', tokenize = 'unicode61 remove_diacritics 2');
INSERT INTO articles_fts (articles_fts) VALUES ('rebuild');
```

```sql
SELECT rowid AS id, title, round(bm25(articles_fts, 5.0, 1.0), 2) AS score FROM articles_fts WHERE articles_fts MATCH 'coffee water' ORDER BY bm25(articles_fts, 5.0, 1.0);
```

```text
╭────┬────────────────┬───────╮
│ id │     title      │ score │
╞════╪════════════════╪═══════╡
│  1 │ Coffee brewing │ -6.58 │
│  2 │ Tea basics     │ -3.54 │
╰────┴────────────────┴───────╯
```

1. **Покажчик**: перетнуто два списки сторінок — для `coffee` і для `water`.
2. **Вага**: слово в назві важить уп'ятеро більше, тож стаття про каву перша.
3. **Карта змісту** знайшла б і українську статтю про каву; покажчик слів — ні.
4. **Коробки** тут ні до чого: вони для чисел.

`bm25` повертає **від'ємні** числа: менше — краще. Тому `ORDER BY` без `DESC`; те саме дає `ORDER BY rank`.

## 2. Таблиця FTS5

| Вид | Оголошення | Коли |
|---|---|---|
| зі своїм вмістом | `fts5(title, body)` | просто, але текст зберігається двічі |
| зовнішній вміст | `content = 'articles', content_rowid = 'id'` | **звичайний вибір**: текст живе в основній таблиці |
| без вмісту | `content = '', contentless_delete = 1` | потрібні лише номери |

Зовнішній вміст треба синхронізувати самим:

```sql
CREATE TABLE articles (id INTEGER PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL) STRICT;
CREATE VIRTUAL TABLE articles_fts USING fts5(title, body, content = 'articles', content_rowid = 'id');
CREATE TRIGGER articles_ai AFTER INSERT ON articles BEGIN
  INSERT INTO articles_fts (rowid, title, body) VALUES (new.id, new.title, new.body);
END;
CREATE TRIGGER articles_ad AFTER DELETE ON articles BEGIN
  INSERT INTO articles_fts (articles_fts, rowid, title, body) VALUES ('delete', old.id, old.title, old.body);
END;
CREATE TRIGGER articles_au AFTER UPDATE OF title, body ON articles BEGIN
  INSERT INTO articles_fts (articles_fts, rowid, title, body) VALUES ('delete', old.id, old.title, old.body);
  INSERT INTO articles_fts (rowid, title, body) VALUES (new.id, new.title, new.body);
END;
```

```sql
INSERT INTO articles (title, body) VALUES ('SQLite', 'Small. Fast. Reliable.'), ('Postgres', 'Big and reliable server.');
UPDATE articles SET body = 'Tiny and quick.' WHERE id = 1;
DELETE FROM articles WHERE id = 2;
SELECT rowid, title FROM articles_fts('reliable OR tiny');
INSERT INTO articles_fts (articles_fts, rank) VALUES ('integrity-check', 1);
```

```text
╭───────┬────────╮
│ rowid │ title  │
╞═══════╪════════╡
│     1 │ SQLite │
╰───────┴────────╯
```

Команду `'delete'` подають зі **старим** текстом: за ним індекс знає, які слова прибрати. Якщо текст не той, індекс псується мовчки; перевіряє це `integrity-check`, лікує `rebuild`.

## 3. Мова запитів

| Запис | Значення |
|---|---|
| `coffee water` | обидва слова |
| `coffee OR tea` | будь-яке |
| `coffee NOT tea` | перше без другого |
| `"hot water"` | фраза |
| `cof*` | початок слова |
| `title : coffee` | лише у стовпці |
| `NEAR(hot slowly, 5)` | поруч, до 5 слів між ними |
| `^water` | перше слово стовпця |

```sql
SELECT rowid, title FROM articles_fts('"hot water"');
SELECT rowid, title FROM articles_fts('title : water');
SELECT rowid, title FROM articles_fts('wat* NOT tea');
```

```text
╭───────┬────────────────╮
│ rowid │     title      │
╞═══════╪════════════════╡
│     1 │ Coffee brewing │
╰───────┴────────────────╯
╭───────┬──────────────╮
│ rowid │    title     │
╞═══════╪══════════════╡
│     3 │ Garden water │
╰───────┴──────────────╯
╭───────┬────────────────╮
│ rowid │     title      │
╞═══════╪════════════════╡
│     1 │ Coffee brewing │
│     3 │ Garden water   │
╰───────┴────────────────╯
```

### Текст від користувача

Рядок пошуку — **мова**, а не слова: `c++`, `don't` чи `"` дадуть синтаксичну помилку, а `NOT` змінить зміст.

```js
import { DatabaseSync } from 'node:sqlite';
const db = new DatabaseSync(':memory:');
db.exec("CREATE VIRTUAL TABLE f USING fts5(t); INSERT INTO f VALUES ('c++ and rust'), ('do not panic')");
const toMatch = (input) => (input.match(/[\p{L}\p{N}]+/gu) ?? []).map((word) => `"${word}"`).join(' ');
const find = db.prepare('SELECT t FROM f WHERE f MATCH ?');
try { find.all('c++'); } catch (error) { console.log(error.message); }
console.log(toMatch('c++ "rust'), find.all(toMatch('c++ "rust')).length);
console.log(toMatch('NOT panic'), find.all(toMatch('NOT panic')).length);
```

```text
fts5: syntax error near "+"
"c" "rust" 1
"NOT" "panic" 1
```

Для підказок під час набору — зірочка після останнього слова: `"cof"*`. Порожній рядок перевіряйте окремо: порожній `MATCH` — помилка.

## 4. Токенізатори

Токенізатор ділить текст на слова. Від нього залежить, що знайдеться.

| Токенізатор | Поведінка |
|---|---|
| `unicode61` (типовий) | слова за Unicode, без регістру, без діакритики латиниці |
| `porter unicode61` | ще й англійські закінчення: `running` = `run` |
| `trigram` | кожні три символи: пошук підрядка, `LIKE` та `GLOB` за індексом |
| `ascii` | лише ASCII |

```sql
CREATE VIRTUAL TABLE plain USING fts5(t);
CREATE VIRTUAL TABLE stem USING fts5(t, tokenize = 'porter unicode61');
CREATE VIRTUAL TABLE tri USING fts5(t, tokenize = 'trigram');
INSERT INTO plain VALUES ('Running shoes'), ('Кавові зерна');
INSERT INTO stem SELECT * FROM plain;
INSERT INTO tri SELECT * FROM plain;
SELECT (SELECT count(*) FROM plain('run')) AS plain, (SELECT count(*) FROM stem('run')) AS stem, (SELECT count(*) FROM tri('unn')) AS tri;
SELECT (SELECT count(*) FROM plain('КАВОВІ')) AS case_ok, (SELECT count(*) FROM plain('кава')) AS other_form, (SELECT count(*) FROM tri('АВОВ')) AS tri_match, (SELECT count(*) FROM tri WHERE t LIKE '%АВОВ%') AS tri_like;
```

```text
╭───────┬──────┬─────╮
│ plain │ stem │ tri │
╞═══════╪══════╪═════╡
│     0 │    1 │   1 │
╰───────┴──────┴─────╯
╭─────────┬────────────┬───────────┬──────────╮
│ case_ok │ other_form │ tri_match │ tri_like │
╞═════════╪════════════╪═══════════╪══════════╡
│       1 │          0 │         1 │        0 │
╰─────────┴────────────┴───────────┴──────────╯
```

Регістр кирилиці FTS5 розуміє в `MATCH`; `LIKE` і з `trigram` порівнює без регістру лише латиницю. А ось **українських відмінків немає**: «кава» не знаходить «кавові». Що роблять:

- пошук за початком: `кав*`;
- `trigram` для підрядків (не менш як три символи; індекс удвічі-втричі більший);
- готувати основи слів у застосунку й класти в окремий стовпець.

## 5. Показ результатів

```sql
SELECT highlight(articles_fts, 0, '[', ']') AS title, snippet(articles_fts, 1, '[', ']', '…', 6) AS part FROM articles_fts('coffee') ORDER BY rank;
```

```text
╭──────────────────┬────────────────────────────────────────────╮
│      title       │                    part                    │
╞══════════════════╪════════════════════════════════════════════╡
│ [Coffee] brewing │ …water slowly. [Coffee] likes clean water. │
│ Tea basics       │ …water than black tea or [coffee].         │
╰──────────────────┴────────────────────────────────────────────╯
```

Текст статті може містити HTML. Позначайте збіги рідкісними символами, екрануйте все, а потім міняйте символи на теги.

### Пошук разом зі звичайними умовами

```sql
WITH hits AS (SELECT rowid AS id, rank FROM articles_fts('water') ORDER BY rank LIMIT 100)
SELECT a.id, a.title FROM hits JOIN articles a USING (id) WHERE a.id <> 3 ORDER BY hits.rank LIMIT 10;
```

```text
╭────┬────────────────╮
│ id │     title      │
╞════╪════════════════╡
│  1 │ Coffee brewing │
│  2 │ Tea basics     │
╰────┴────────────────╯
```

Якщо звичайна умова дуже сувора, перші 100 збігів можуть її не пройти. Тоді `LIMIT` прибирають або додають ознаку в сам текст індексу: `category_books`.

### Обслуговування

`INSERT INTO f (f) VALUES ('optimize')` зливає частини індексу після великого завантаження; `'rebuild'` — будує заново; `fts5vocab` показує словник і частоти.

## 6. Схожі слова й помилки

- `trigram` і частка спільних трійок — стерпно до одруків:

```sql
CREATE TABLE words (w TEXT PRIMARY KEY) WITHOUT ROWID;
INSERT INTO words VALUES ('keyboard'), ('keynote'), ('clipboard'), ('monitor');
WITH RECURSIVE q(s) AS (SELECT 'keybord'), i(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM i WHERE n < 30),
qt AS (SELECT DISTINCT substr(s, n, 3) AS g FROM q, i WHERE n <= length(s) - 2),
wt AS (SELECT DISTINCT w, substr(w, n, 3) AS g FROM words, i WHERE n <= length(w) - 2)
SELECT w, round(1.0 * count(*) / ((SELECT count(*) FROM qt) + length(w) - 2 - count(*)), 2) AS similarity FROM wt JOIN qt USING (g) GROUP BY w ORDER BY similarity DESC;
```

```text
╭──────────┬────────────╮
│    w     │ similarity │
╞══════════╪════════════╡
│ keyboard │       0.38 │
│ keynote  │       0.11 │
╰──────────┴────────────╯
```

- `spellfix1` — розширення з відстанню редагування.
- Словник із `fts5vocab` + відстань редагування в застосунку — «можливо, ви мали на увазі».

## 7. Вектори

Модель перетворює текст або зображення на масив чисел. Запит: «найближчі до цього масиву». У SQLite це дає розширення, наприклад `sqlite-vec`.

```js
import { DatabaseSync } from 'node:sqlite';
import * as sqliteVec from 'sqlite-vec';
const db = new DatabaseSync(':memory:', { allowExtension: true });
sqliteVec.load(db);
db.exec('CREATE VIRTUAL TABLE items USING vec0(id INTEGER PRIMARY KEY, category TEXT, embedding float[3] distance_metric=cosine)');
const insert = db.prepare('INSERT INTO items (id, category, embedding) VALUES (?, ?, ?)');
const vector = (...n) => new Uint8Array(new Float32Array(n).buffer);
insert.run(1n, 'drink', vector(0.9, 0.1, 0));
insert.run(2n, 'drink', vector(0.8, 0.3, 0.1));
insert.run(3n, 'tool', vector(0, 0.2, 0.9));
const nearest = db.prepare('SELECT id, round(distance, 3) AS distance FROM items WHERE embedding MATCH ? AND k = ? AND category = ?');
console.log(nearest.all(vector(1, 0.1, 0), 2, 'drink').map((r) => ({ ...r })));
```

```text
[ { id: 1, distance: 0 }, { id: 2, distance: 0.04 } ]
```

- Пошук повним перебором: точний, і для ста тисяч векторів — мілісекунди чи десятки мілісекунд.
- Розмірність і модель мають збігатися для всіх рядків. Нова модель — перерахунок усього.
- Менше місця: `int8[768]`, `bit[768]` з уточненням найкращих за повними векторами.
- Мільйони векторів і великий потік запитів — спеціальні індекси в інших системах.

### Гібридний пошук

Слова знаходять точні назви й коди, вектори — зміст. Списки об'єднують за місцями (*reciprocal rank fusion*):

```sql
CREATE TABLE by_words (id INTEGER, place INTEGER);
CREATE TABLE by_meaning (id INTEGER, place INTEGER);
INSERT INTO by_words VALUES (7, 1), (3, 2), (9, 3);
INSERT INTO by_meaning VALUES (3, 1), (5, 2), (7, 3);
SELECT id, round(sum(1.0 / (60 + place)), 4) AS score FROM (SELECT * FROM by_words UNION ALL SELECT * FROM by_meaning) GROUP BY id ORDER BY score DESC, id;
```

```text
╭────┬────────╮
│ id │ score  │
╞════╪════════╡
│  3 │ 0.0325 │
│  7 │ 0.0323 │
│  5 │ 0.0161 │
│  9 │ 0.0159 │
╰────┴────────╯
```

## 8. R-Tree

Індекс для проміжків у 1–5 вимірах: перший стовпець — ціле `id`, далі пари «мінімум, максимум».

```sql
CREATE TABLE places (id INTEGER PRIMARY KEY, name TEXT NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL) STRICT;
INSERT INTO places VALUES (1, 'Kyiv', 50.45, 30.52), (2, 'Brovary', 50.51, 30.79), (3, 'Lviv', 49.84, 24.03), (4, 'Odesa', 46.48, 30.73);
CREATE VIRTUAL TABLE places_box USING rtree(id, min_lat, max_lat, min_lon, max_lon);
INSERT INTO places_box SELECT id, lat, lat, lon, lon FROM places;
WITH me(lat, lon, km) AS (VALUES (50.45, 30.52, 50.0)), candidates AS (
  SELECT p.*, 2 * 6371 * asin(sqrt(pow(sin(radians(p.lat - me.lat) / 2), 2) + cos(radians(me.lat)) * cos(radians(p.lat)) * pow(sin(radians(p.lon - me.lon) / 2), 2))) AS km_away, me.km
  FROM me JOIN places_box b ON b.min_lat >= me.lat - me.km / 111.0 AND b.max_lat <= me.lat + me.km / 111.0
    AND b.min_lon >= me.lon - me.km / (111.0 * cos(radians(me.lat))) AND b.max_lon <= me.lon + me.km / (111.0 * cos(radians(me.lat)))
  JOIN places p USING (id))
SELECT name, round(km_away, 1) AS km_away FROM candidates WHERE km_away <= km ORDER BY km_away;
```

```text
╭─────────┬─────────╮
│  name   │ km_away │
╞═════════╪═════════╡
│ Kyiv    │     0.0 │
│ Brovary │    20.2 │
╰─────────┴─────────╯
```

Два кроки: коробка грубо відсіває за індексом, точна формула — решту. Координати зберігаються як 32-бітні числа з округленням назовні, тож **точні** значення тримайте у звичайній таблиці.

Для проміжків часу годиться так само: `rtree(id, start, end)` і умова `start < ? AND end > ?`.

## 9. Коли вистачить SQLite

| Потреба | Рішення |
|---|---|
| точний код, початок назви | звичайний індекс |
| до кількох мільйонів документів, слова | FTS5 |
| підрядки | `trigram` |
| українська морфологія, синоніми, фасети | підготовка в застосунку або Elasticsearch, Typesense |
| схожість до ~100 тис. векторів | `sqlite-vec` |
| радіус на карті | R-Tree + формула |
| маршрути, складні полігони | SpatiaLite, PostGIS |

## 10. Типові помилки в розумінні

| Помилка | Як насправді |
|---|---|
| «FTS5 знаходить підрядки» | Слова та їхні початки; підрядки — `trigram` |
| «Більший `rank` — кращий» | Менший: числа від'ємні |
| «Індекс сам стежить за таблицею» | Потрібні тригери |
| «Рядок користувача безпечний як параметр» | Ін'єкції немає, але синтаксис запиту — є |
| «`porter` допоможе українській» | Лише англійській |
| «Векторний пошук замінює слова» | Погано шукає коди й імена |
| «R-Tree дає точну відстань» | Лише прямокутник-кандидат |
| «`LIKE '%x%'` прискорить звичайний індекс» | Ні, лише `trigram` |

## 11. Шпаргалка

| Потреба | Запис |
|---|---|
| Створити | `CREATE VIRTUAL TABLE f USING fts5(title, body, content='t', content_rowid='id')` |
| Шукати | `SELECT ... FROM f('слова') ORDER BY rank` |
| Ваги стовпців | `bm25(f, 5.0, 1.0)` |
| Виділити | `highlight(f, 0, '[', ']')`, `snippet(...)` |
| Перебудувати | `INSERT INTO f (f) VALUES ('rebuild')` |
| Перевірити | `INSERT INTO f (f, rank) VALUES ('integrity-check', 1)` |
| Підрядки | `tokenize = 'trigram'` |
| Проміжки | `USING rtree(id, min_x, max_x)` |
| Вектори | `USING vec0(embedding float[768])` |

---

## Задачі для закріплення

### Рівень 1. Поняття

**1.** Що зберігає повнотекстовий індекс?

**2.** Чому `ORDER BY rank` без `DESC`?

**3.** Що робить токенізатор?

**4.** Чим `trigram` відрізняється від `unicode61`?

**5.** Що таке зовнішній вміст?

**6.** Що враховує `bm25`?

**7.** Що таке вектор тексту?

**8.** Що зберігає R-Tree?

**9.** Навіщо після коробки ще й точна відстань?

**10.** Що таке гібридний пошук?

### Рівень 2. Передбачте

**11.**

```sql
CREATE VIRTUAL TABLE f USING fts5(t);
INSERT INTO f VALUES ('red apple pie'), ('apple tree'), ('red tree');
SELECT t FROM f('red apple');
SELECT count(*) AS n FROM f('red OR apple');
```

**12.**

```sql
CREATE VIRTUAL TABLE f USING fts5(t);
INSERT INTO f VALUES ('database systems');
SELECT count(*) AS n FROM f('base');
SELECT count(*) AS n FROM f('data*');
```

**13.**

```sql
CREATE VIRTUAL TABLE f USING fts5(t);
INSERT INTO f VALUES ('Café Résumé'), ('Їжак і йогурт');
SELECT (SELECT count(*) FROM f('cafe')) AS cafe, (SELECT count(*) FROM f('ЇЖАК')) AS uk_upper, (SELECT count(*) FROM f('іжак')) AS uk_other;
```

**14.**

```sql
CREATE TABLE t (id INTEGER PRIMARY KEY, s TEXT);
CREATE VIRTUAL TABLE f USING fts5(s, content = 't', content_rowid = 'id');
INSERT INTO t VALUES (1, 'hello');
SELECT count(*) AS n FROM f('hello');
INSERT INTO f (f) VALUES ('rebuild');
SELECT count(*) AS n FROM f('hello');
```

**15.**

```sql
CREATE VIRTUAL TABLE f USING fts5(t);
INSERT INTO f VALUES ('one two three four');
SELECT (SELECT count(*) FROM f('"two three"')) AS a, (SELECT count(*) FROM f('"three two"')) AS b, (SELECT count(*) FROM f('NEAR(one four, 2)')) AS c, (SELECT count(*) FROM f('NEAR(one four, 1)')) AS d;
```

**16.**

```sql
CREATE VIRTUAL TABLE f USING fts5(t, tokenize = 'trigram');
INSERT INTO f VALUES ('keyboard');
SELECT (SELECT count(*) FROM f('boa')) AS three, (SELECT count(*) FROM f('bo')) AS two, (SELECT count(*) FROM f WHERE t LIKE '%bo%') AS like_two;
```

**17.**

```sql
CREATE VIRTUAL TABLE f USING fts5(t);
INSERT INTO f VALUES ('a-b test');
SELECT count(*) AS n FROM f('a-b');
SELECT count(*) AS n FROM f('"a-b"');
```

**18.**

```sql
CREATE VIRTUAL TABLE f USING fts5(title, body);
INSERT INTO f VALUES ('water', 'tea'), ('tea', 'water water water');
SELECT title FROM f('water') ORDER BY bm25(f, 10.0, 1.0);
SELECT title FROM f('water') ORDER BY bm25(f, 0.1, 1.0);
```

**19.**

```sql
CREATE VIRTUAL TABLE r USING rtree(id, a, b);
INSERT INTO r VALUES (1, 0, 10), (2, 5, 15), (3, 20, 30);
SELECT group_concat(id) AS overlap_8_21 FROM r WHERE a <= 21 AND b >= 8;
INSERT INTO r VALUES (4, 9, 3);
```

**20.**

```sql
CREATE VIRTUAL TABLE f USING fts5(t);
INSERT INTO f VALUES ('tea tea coffee'), ('tea');
CREATE VIRTUAL TABLE v USING fts5vocab(f, 'row');
SELECT * FROM v;
```

### Рівень 3. Напишіть

**21.** Пошук товарів за назвою й описом, назва важить удесятеро більше.

**22.** Підказки під час набору.

**23.** Пошук статей лише опублікованих авторів.

**24.** Безпечне перетворення рядка користувача, де лапки означають фразу.

**25.** Пошук артикулів за будь-якою частиною.

**26.** «Схожі статті» за спільними словами.

**27.** Події, що перетинаються із заданим проміжком, для мільйона подій.

**28.** Індекс без збереження тексту.

**29.** Перевірка узгодженості індексу в нічному завданні.

**30.** Десять найчастіших слів у статтях.

### Рівень 4. Діагноз

**31.** Після `UPDATE` статтю знаходять і за старими словами.

**32.** `fts5: syntax error near "'"`.

**33.** «Львові» не знаходить «Львів».

**34.** Перші результати — найгірші.

**35.** База подвоїлася після додавання пошуку.

**36.** `no such module: fts5`.

**37.** Запит із `MATCH` і `category = 'x'` іноді повертає порожньо, хоча збіги є.

**38.** `database disk image is malformed` від запиту до FTS, а `integrity_check` чистий.

**39.** Векторний пошук дає нісенітниці після оновлення моделі.

**40.** У радіусі 10 км на півночі Норвегії губляться точки на сході й заході.

### Рівень 5. Рішення

**41.** FTS5 чи Elasticsearch для блогу на 5 000 статей?

**42.** Пошук українською: з чого почати?

**43.** `trigram` чи `unicode61` для каталогу запчастин?

**44.** Зберігати вектори в SQLite чи в окремій службі?

**45.** Тригери чи запис в індекс із коду?

**46.** Як оцінити якість пошуку?

**47.** Пошук у зашифрованих полях.

**48.** Нотатки на пристрої з пошуком без мережі.

**49.** Коли R-Tree не потрібен для карти?

**50.** Складіть план: від `LIKE` до гібридного пошуку.

### Відповіді

**1.** Для кожного слова — перелік рядків і місць.

**2.** Кращий збіг має менше (більш від'ємне) число.

**3.** Ділить текст на слова й зводить їх до спільного вигляду.

**4.** Ділить на трійки символів, а не на слова.

**5.** Текст лежить у звичайній таблиці, FTS тримає лише індекс.

**6.** Рідкість слова, частоту в документі, довжину документа, ваги стовпців.

**7.** Масив чисел, що кодує зміст.

**8.** Прямокутники (проміжки) з номерами рядків.

**9.** Коробка ширша за коло: у її кутах — зайве.

**10.** Поєднання пошуку за словами й за змістом.

**11.**

```text
╭───────────────╮
│       t       │
╞═══════════════╡
│ red apple pie │
╰───────────────╯
╭───╮
│ n │
╞═══╡
│ 3 │
╰───╯
```

**12.** Слово шукається цілим або з початку.

```text
╭───╮
│ n │
╞═══╡
│ 0 │
╰───╯
╭───╮
│ n │
╞═══╡
│ 1 │
╰───╯
```

**13.** Діакритику прибрано лише з латиниці; `ї` та `і` — різні літери.

```text
╭──────┬──────────┬──────────╮
│ cafe │ uk_upper │ uk_other │
╞══════╪══════════╪══════════╡
│    1 │        1 │        0 │
╰──────┴──────────┴──────────╯
```

**14.** Без тригерів індекс нічого не знає.

```text
╭───╮
│ n │
╞═══╡
│ 0 │
╰───╯
╭───╮
│ n │
╞═══╡
│ 1 │
╰───╯
```

**15.** Між `one` і `four` — два слова.

```text
╭───┬───┬───┬───╮
│ a │ b │ c │ d │
╞═══╪═══╪═══╪═══╡
│ 1 │ 0 │ 1 │ 0 │
╰───┴───┴───┴───╯
```

**16.** Коротші за три символи запити індекс не бере; `LIKE` тоді читає все, але працює.

```text
╭───────┬─────┬──────────╮
│ three │ two │ like_two │
╞═══════╪═════╪══════════╡
│     1 │   0 │        1 │
╰───────┴─────┴──────────╯
```

**17.** Дефіс без лапок — частина мови запитів.

```text
Error: no such column: b
╭───╮
│ n │
╞═══╡
│ 1 │
╰───╯
```

**18.**

```text
╭───────╮
│ title │
╞═══════╡
│ water │
│ tea   │
╰───────╯
╭───────╮
│ title │
╞═══════╡
│ tea   │
│ water │
╰───────╯
```

**19.** Перетин: початок не пізніше кінця, кінець не раніше початку. Мінімум більший за максимум — помилка.

```text
╭──────────────╮
│ overlap_8_21 │
╞══════════════╡
│ 1,2,3        │
╰──────────────╯
Error: rtree constraint failed: r.(a<=b)
```

**20.** `doc` — у скількох рядках, `cnt` — скільки разів.

```text
╭────────┬─────┬─────╮
│  term  │ doc │ cnt │
╞════════╪═════╪═════╡
│ coffee │   1 │   1 │
│ tea    │   2 │   3 │
╰────────┴─────┴─────╯
```

**21.** `SELECT rowid FROM products_fts(?) ORDER BY bm25(products_fts, 10.0, 1.0) LIMIT 20`.

**22.** `toMatch(input) + '*'` і `LIMIT 8`; параметр `prefix = '2 3'` у таблиці прискорює короткі початки.

**23.** `FROM articles_fts f JOIN articles a ON a.id = f.rowid JOIN authors u ON u.id = a.author_id WHERE f.articles_fts MATCH ? AND u.published ORDER BY f.rank`.

**24.** Спершу вибрати `/"([^"]+)"|[\p{L}\p{N}]+/gu`; кожен фрагмент очистити до слів і взяти в подвійні лапки.

**25.** `fts5(sku, tokenize = 'trigram')` і `WHERE sku LIKE '%' || ? || '%'` за трьох і більше символів.

**26.** Взяти найрідкісніші слова статті (`fts5vocab` зі стовпцем `doc`), скласти `"a" OR "b" OR "c"`, виключити саму статтю.

**27.** `rtree(id, start, end)`, умова `start < :to AND end > :from`, точні межі — зі звичайної таблиці.

**28.** `fts5(body, content = '', contentless_delete = 1)`: повертає лише `rowid`, `highlight` не працює.

**29.** `INSERT INTO f (f, rank) VALUES ('integrity-check', 1)`; за помилки — `rebuild` і повідомлення.

**30.** `CREATE VIRTUAL TABLE v USING fts5vocab(articles_fts, 'row'); SELECT term, cnt FROM v ORDER BY cnt DESC LIMIT 10`.

**31.** Немає тригера `UPDATE` або в `'delete'` подано новий текст. Виправити й `rebuild`.

**32.** Рядок користувача передано як запит. Брати слова в лапки.

**33.** Немає морфології. `Льв*`, `trigram` або основи слів.

**34.** Сортують `rank DESC`. Прибрати `DESC`.

**35.** Текст зберігається ще раз. Зовнішній вміст.

**36.** Бібліотеку зібрано без FTS5. Інша збірка драйвера.

**37.** `LIMIT` усередині застосовано до фільтра. Фільтрувати разом або брати більше кандидатів.

**38.** Індекс розійшовся з таблицею-джерелом. `rebuild`, перевірити тригери.

**39.** Старі вектори — від іншої моделі. Перерахувати всі; зберігати назву моделі поруч.

**40.** Градус довготи там коротший: ширину коробки ділити на `cos(lat)`.

**41.** FTS5: мілісекунди, жодного окремого сервера.

**42.** `unicode61`, пошук за початком слів, список синонімів; заміряти на справжніх запитах; потім — основи слів.

**43.** `trigram`: шукають фрагменти артикулів. Опис — окремою таблицею з `unicode61`.

**44.** До сотень тисяч і поруч із даними — SQLite. Мільйони з частими змінами — окрема служба.

**45.** Тригери: індекс не розійдеться, хто б не писав. Код — коли текст треба спершу обробити.

**46.** 50–100 справжніх запитів з очікуваними відповідями; частка тих, де потрібне в першій п'ятірці; порівнювати кожну зміну.

**47.** Індекс містить слова відкрито. Шифрувати весь файл (SQLCipher) або не індексувати.

**48.** FTS5 із зовнішнім вмістом: працює офлайн, оновлюється тригерами, результат миттєвий.

**49.** Кілька тисяч точок: повний прохід займе мілісекунду.

**50.** `LIKE` → FTS5 із тригерами → ваги й підказки → початки або `trigram` → набір перевірочних запитів → вектори, якщо запити описові → злиття місць.
