# JSONB, масиви й діапазони

Не все вкладається в плоскі стовпці: властивості товарів різні, теги — список, бронювання — проміжок часу. PostgreSQL має для цього повноцінні типи з операторами й індексами. Ця нотатка пояснює `jsonb` і мову шляхів, масиви, діапазони та, головне, коли їх варто вживати, а коли потрібна звичайна таблиця.

Пов'язані нотатки: [[03 Типи даних|Типи даних]], [[12 Індекси|Індекси]], [[17 Проєктування схеми і міграції|Проєктування схеми і міграції]], [[03 BSON і типи даних|BSON і типи даних]], [[PostgreSQL — зміст]].

---

## 1. Кілька способів зрозуміти складені значення

### Кишеня в анкеті — «сюди те, для чого немає графи»

Основне — у графах-стовпцях, рідкісне й мінливе — у кишені `jsonb`. Якщо з кишені постійно щось дістають, йому потрібна графа.

### Дерево з адресами

`{"a": {"b": [10, 20]}}` — дерево, а `a.b[1]` — адреса листка. Оператори йдуть за адресою й повертають піддерево або текст.

### Множина й підмножина

`@>` питає «чи містить»: документ — потрібні пари, масив — елементи, діапазон — точку. Один оператор для трьох типів.

### Відрізок на прямій

Діапазон — одне значення «від — до», а не два стовпці, які треба порівнювати чотирма умовами.

### Ключовий приклад чотирма способами

```sql
CREATE TABLE products (
  id    int PRIMARY KEY,
  name  text NOT NULL,
  tags  text[] NOT NULL DEFAULT '{}',
  specs jsonb NOT NULL DEFAULT '{}',
  sale  daterange
);
INSERT INTO products VALUES
  (1, 'Lamp', '{light,home}', '{"color": "red", "power": {"watts": 60, "socket": "E27"}, "colors": ["red", "black"]}', '[2026-07-01, 2026-07-10)'),
  (2, 'Desk', '{home,office}', '{"color": "oak", "size": {"w": 120, "h": 75}}', NULL),
  (3, 'Bulb', '{light}', '{"power": {"watts": 9, "socket": "E27"}}', '[2026-07-05,)');

SELECT name, specs->'power'->>'watts' AS watts FROM products
WHERE specs @> '{"power": {"socket": "E27"}}' AND tags @> '{light}' AND sale @> date '2026-07-07' ORDER BY id;
```

```text
 name | watts
------+-------
 Lamp | 60
 Bulb | 9
(2 rows)
```

1. **Кишеня**: у стола немає потужності, і це не потребує порожнього стовпця.
2. **Адреса**: `power` → `watts`.
3. **Підмножина**: `@>` тричі, з трьома різними типами.
4. **Відрізок**: `[2026-07-05,)` — без кінця.

## 2. json чи jsonb

| | `json` | `jsonb` |
|---|---|---|
| Зберігає | текст як є | розібране двійкове дерево |
| Порядок ключів, пробіли, повтори | так | ні |
| Читання частини | розбирає щоразу | швидко |
| Індекси, `@>` | ні | так |

```sql
SELECT '{"b": 1, "a": 2, "a": 3}'::json AS json, '{"b": 1, "a": 2, "a": 3}'::jsonb AS jsonb;
```

```text
           json           |      jsonb
--------------------------+------------------
 {"b": 1, "a": 2, "a": 3} | {"a": 3, "b": 1}
(1 row)
```

Типовий вибір — `jsonb`. `json` — лише коли важить точний початковий текст, скажімо, для перевірки підпису.

## 3. Читання

| Оператор | Повертає |
|---|---|
| `->` | `jsonb` за ключем або номером |
| `->>` | текст |
| `#>`, `#>>` | за шляхом `'{a,b,0}'` |
| `[...]` | як `->` |
| `?`, `?\|`, `?&` | чи є ключ, будь-який із, усі |
| `@>` | чи містить |

```sql
SELECT specs->'color' AS j, specs->>'color' AS t, specs['power']['watts'] AS sub, specs #>> '{colors,-1}' AS last_color FROM products WHERE id = 1;
SELECT name, (specs->'power'->>'watts')::int * 2 AS doubled FROM products WHERE specs ? 'power' ORDER BY id;
SELECT specs->>'missing' IS NULL AS absent, '{"x": null}'::jsonb->'x' IS NULL AS sql_null, '{"x": null}'::jsonb->>'x' IS NULL AS text_null FROM products LIMIT 1;
```

```text
   j   |  t  | sub | last_color
-------+-----+-----+------------
 "red" | red | 60  | black
(1 row)

 name | doubled
------+---------
 Lamp |     120
 Bulb |      18
(2 rows)

 absent | sql_null | text_null
--------+----------+-----------
 t      | f        | t
(1 row)
```

- Числа й дати з `->>` треба перетворювати.
- JSON `null` — це значення; SQL `NULL` — «немає». Через `->>` обидва стають `NULL`.

### Розгортання

```sql
SELECT p.name, c.value AS color FROM products p, jsonb_array_elements_text(p.specs->'colors') c;
SELECT key, value FROM products, jsonb_each(specs) WHERE id = 3;
SELECT * FROM jsonb_to_recordset('[{"sku": "a", "qty": 2}, {"sku": "b"}]') AS x(sku text, qty int);
SELECT * FROM JSON_TABLE('{"id": 7, "lines": [{"sku": "a", "qty": 2}, {"sku": "b", "qty": 1}]}'::jsonb, '$'
  COLUMNS (order_id int PATH '$.id', NESTED PATH '$.lines[*]' COLUMNS (n FOR ORDINALITY, sku text PATH '$.sku', qty int PATH '$.qty')));
```

```text
 name | color
------+-------
 Lamp | red
 Lamp | black
(2 rows)

  key  |             value
-------+-------------------------------
 power | {"watts": 9, "socket": "E27"}
(1 row)

 sku | qty
-----+-----
 a   |   2
 b   |
(2 rows)

 order_id | n | sku | qty
----------+---+-----+-----
        7 | 1 | a   |   2
        7 | 2 | b   |   1
(2 rows)
```

`JSON_TABLE` перетворює відповідь API на таблицю: вставка замовлення з позиціями одним запитом.

## 4. Мова шляхів

```sql
SELECT name FROM products WHERE specs @? '$.power.watts ? (@ > 50)';
SELECT name FROM products WHERE specs @@ '$.size.w >= 100';
SELECT jsonb_path_query('{"items": [{"p": 5}, {"p": 50}, {"p": 70}]}', '$.items[*] ? (@.p > $min).p', '{"min": 10}') AS prices;
SELECT jsonb_path_query_first('{"name": "  LAMP "}', '$.name.btrim().lower()') AS clean;
```

```text
 name
------
 Lamp
(1 row)

 name
------
 Desk
(1 row)

 prices
--------
 50
 70
(2 rows)

 clean
--------
 "lamp"
(1 row)
```

- `$` — корінь, `@` — поточний елемент, `[*]` — усі елементи, `? (...)` — фільтр.
- Нежорсткий режим (типовий) не падає на відсутніх ключах; `strict $...` — падає.
- `lower()`, `btrim()`, `replace()` у шляхах — з версії 19.

## 5. Зміна

```sql
UPDATE products SET specs = specs || '{"color": "blue", "new": true}' WHERE id = 1 RETURNING specs - 'power' - 'colors' AS merged;
UPDATE products SET specs['power']['watts'] = '75' WHERE id = 1 RETURNING specs #> '{power}' AS power;
UPDATE products SET specs = jsonb_set(specs, '{size,depth}', '60') WHERE id = 2 RETURNING specs->'size' AS size;
UPDATE products SET specs = specs #- '{size,h}' WHERE id = 2 RETURNING specs->'size' AS size;
UPDATE products SET specs = jsonb_insert(specs, '{colors,0}', '"white"') WHERE id = 1 RETURNING specs->'colors' AS colors;
SELECT '{"a": {"x": 1}}'::jsonb || '{"a": {"y": 2}}' AS shallow, jsonb_strip_nulls('{"a": null, "b": 1}') AS stripped;
```

```text
             merged
--------------------------------
 {"new": true, "color": "blue"}
(1 row)

             power
--------------------------------
 {"watts": 75, "socket": "E27"}
(1 row)

               size
----------------------------------
 {"h": 75, "w": 120, "depth": 60}
(1 row)

          size
-------------------------
 {"w": 120, "depth": 60}
(1 row)

          colors
---------------------------
 ["white", "red", "black"]
(1 row)

     shallow     | stripped
-----------------+----------
 {"a": {"y": 2}} | {"b": 1}
(1 row)
```

- `||` зливає лише верхній рівень: вкладений об'єкт замінюється цілком.
- Зміна одного ключа переписує **весь** документ: нова версія рядка, а для великих — і всі частини TOAST. Лічильник усередині мегабайтного JSON — дорога ідея.
- Передавайте значення параметром `$1::jsonb`, а не склеюванням.

## 6. Побудова

```sql
SELECT jsonb_build_object('id', id, 'name', name, 'tags', tags) FROM products WHERE id = 3;
SELECT to_jsonb(p) - 'specs' - 'sale' AS row FROM products p WHERE id = 2;
SELECT jsonb_object_agg(name, id ORDER BY id) FROM products;
SELECT JSON_OBJECT('a': 1, 'b': NULL ABSENT ON NULL) AS standard;
```

```text
              jsonb_build_object
----------------------------------------------
 {"id": 3, "name": "Bulb", "tags": ["light"]}
(1 row)

                          row
-------------------------------------------------------
 {"id": 2, "name": "Desk", "tags": ["home", "office"]}
(1 row)

         jsonb_object_agg
-----------------------------------
 {"Bulb": 3, "Desk": 2, "Lamp": 1}
(1 row)

 standard
-----------
 {"a" : 1}
(1 row)
```

## 7. Індекси для jsonb

| Запит | Індекс |
|---|---|
| `specs @> '{"color": "red"}'` | `USING gin (specs jsonb_path_ops)` |
| ще й `?`, `?&` | `USING gin (specs)` |
| `specs->>'color' = 'red'` | `((specs->>'color'))` — B-tree за виразом |
| `(specs->'power'->>'watts')::int > 50` | B-tree за тим самим виразом |

```sql
CREATE TABLE docs AS SELECT g AS id, jsonb_build_object('type', 't' || g % 1000, 'n', g) AS d FROM generate_series(1, 50000) g;
CREATE INDEX docs_gin ON docs USING gin (d jsonb_path_ops);
CREATE INDEX docs_n ON docs (((d->>'n')::int));
ANALYZE docs;
EXPLAIN (COSTS OFF) SELECT * FROM docs WHERE d @> '{"type": "t5"}';
EXPLAIN (COSTS OFF) SELECT * FROM docs WHERE (d->>'n')::int = 7;
EXPLAIN (COSTS OFF) SELECT * FROM docs WHERE d->>'type' = 't5';
```

```text
                     QUERY PLAN
----------------------------------------------------
 Bitmap Heap Scan on docs
   Recheck Cond: (d @> '{"type": "t5"}'::jsonb)
   ->  Bitmap Index Scan on docs_gin
         Index Cond: (d @> '{"type": "t5"}'::jsonb)
(4 rows)

                    QUERY PLAN
--------------------------------------------------
 Index Scan using docs_n on docs
   Index Cond: (((d ->> 'n'::text))::integer = 7)
(2 rows)

                  QUERY PLAN
-----------------------------------------------
 Seq Scan on docs
   Filter: ((d ->> 'type'::text) = 't5'::text)
(2 rows)
```

Останній запит шукає те саме, що й перший, але іншим оператором — і індекс не допоміг. Сервер не знає, що вони рівнозначні.

Планувальник не збирає статистики про вміст документа, тож оцінки кількості рядків грубі. Індекс за виразом цю статистику додає.

## 8. Стовпець чи jsonb

| Ознака | Рішення |
|---|---|
| є в кожного рядка | стовпець |
| потрібні ключ, посилання, `CHECK` | стовпець |
| часто фільтр або сортування | стовпець |
| різні для різних видів | `jsonb` |
| чужі дані як є (вебхуки) | `jsonb` |
| налаштування користувача | `jsonb` |

Ключ можна «підняти» у стовпець без зміни застосунку:

```sql
ALTER TABLE products ADD COLUMN color text GENERATED ALWAYS AS (specs->>'color') STORED;
CREATE INDEX ON products (color);
SELECT name, color FROM products WHERE color IS NOT NULL ORDER BY id;
```

```text
 name | color
------+-------
 Lamp | red
 Desk | oak
(2 rows)
```

Структуру захищають перевіркою:

```sql
ALTER TABLE products ADD CHECK (jsonb_typeof(specs) = 'object'),
  ADD CHECK (NOT specs ? 'power' OR jsonb_typeof(specs #> '{power,watts}') = 'number');
INSERT INTO products (id, name, specs) VALUES (9, 'Bad', '{"power": {"watts": "many"}}');
```

```text
ERROR:  new row for relation "products" violates check constraint "products_specs_check1"
DETAIL:  Failing row contains (9, Bad, {}, {"power": {"watts": "many"}}, null).
```

## 9. Масиви

```sql
SELECT tags[1] AS first, tags[1:2] AS slice, cardinality(tags) AS n, array_position(tags, 'home') AS pos FROM products WHERE id = 1;
SELECT name FROM products WHERE 'light' = ANY (tags) ORDER BY id;
SELECT name FROM products WHERE tags && '{office,garden}';
UPDATE products SET tags = array_append(array_remove(tags, 'home'), 'sale') WHERE id = 1 RETURNING tags;
SELECT tag, count(*) FROM products, unnest(tags) AS tag GROUP BY tag ORDER BY 2 DESC, 1;
SELECT array_sort(ARRAY[3, 1, 2]) AS sorted, ARRAY[1, 2] || 3 AS appended, array_to_string(ARRAY['a', NULL, 'b'], ',', '?') AS text;
```

```text
 first |    slice     | n | pos
-------+--------------+---+-----
 light | {light,home} | 2 |   2
(1 row)

 name
------
 Lamp
 Bulb
(2 rows)

 name
------
 Desk
(1 row)

     tags
--------------
 {light,sale}
(1 row)

  tag   | count
--------+-------
 light  |     2
 home   |     1
 office |     1
 sale   |     1
(4 rows)

 sorted  | appended | text
---------+----------+-------
 {1,2,3} | {1,2,3}  | a,?,b
(1 row)
```

- Нумерація з одиниці; вихід за межі дає `NULL`.
- `@>` містить, `<@` міститься, `&&` перетинається — працюють із GIN-індексом. `= ANY (tags)` індексу не використає.

Масив добрий для коротких списків простих значень, які читають разом: теги, дні тижня. Таблиця-зв'язок потрібна, коли елемент має власні властивості, посилання або його шукають окремо. Елементи масиву не можуть мати зовнішнього ключа.

Масиви незамінні як **параметри**: `WHERE id = ANY ($1)`.

## 10. Діапазони

| Тип | Елементи |
|---|---|
| `int4range`, `int8range`, `numrange` | числа |
| `daterange` | дні |
| `tsrange`, `tstzrange` | моменти |
| `...multirange` | кілька проміжків |

`[` — межа входить, `(` — ні. Звичний вигляд `[початок, кінець)`: сусідні проміжки дотикаються без накладання.

```sql
SELECT daterange('2026-07-01', '2026-07-10', '[]') AS canonical, int4range(1, 5) @> 5 AS has_5, upper(int4range(1, 5)) AS up, isempty(int4range(3, 3)) AS empty;
SELECT int4range(1, 5) && int4range(4, 9) AS overlaps, int4range(1, 5) -|- int4range(5, 9) AS adjacent, int4range(1, 5) * int4range(3, 9) AS intersection, int4range(1, 5) + int4range(5, 9) AS united;
SELECT datemultirange(daterange('2026-07-01', '2026-07-31')) - range_agg(b) AS free
FROM (VALUES (daterange('2026-07-05', '2026-07-08')), (daterange('2026-07-20', '2026-07-25'))) t(b);
```

```text
        canonical        | has_5 | up | empty
-------------------------+-------+----+-------
 [2026-07-01,2026-07-11) | f     |  5 | t
(1 row)

 overlaps | adjacent | intersection | united
----------+----------+--------------+--------
 t        | t        | [3,5)        | [1,9)
(1 row)

                                   free
---------------------------------------------------------------------------
 {[2026-07-01,2026-07-05),[2026-07-08,2026-07-20),[2026-07-25,2026-07-31)}
(1 row)
```

Останній рядок обчислив вільні дні місяця одним відніманням.

Перетин двома стовпцями — `a.start < b.end AND b.start < a.end`: легко помилитися. З діапазонами — `&&`, індекс GiST і заборона накладок через `EXCLUDE`: [[04 Таблиці й обмеження|Таблиці й обмеження]].

## 11. Типові помилки в розумінні

| Помилка | Як насправді |
|---|---|
| «`jsonb` замінить схему» | Без перевірок з'являться `color`, `colour`, `Color` |
| «`->` і `->>` однакові» | JSON і текст; `'"red"'` ≠ `'red'` |
| «GIN прискорить `->>`» | Лише `@>`, `?`, `@?`, `@@` |
| «`\|\|` зливає вглиб» | Лише перший рівень |
| «Зміна ключа дешева» | Переписується весь документ |
| «Масиви рахуються з нуля» | З одиниці; у `jsonb` — з нуля |
| «Кінець діапазону входить» | Типово ні |

## 12. Шпаргалка

| Потреба | Запис |
|---|---|
| Текст за шляхом | `d #>> '{a,b}'` |
| Чи містить | `d @> '{"a": 1}'` |
| Змінити ключ | `d['a'] = '1'` або `jsonb_set(d, '{a}', '1')` |
| Прибрати ключ | `d - 'a'`, `d #- '{a,b}'` |
| JSON у рядки | `jsonb_to_recordset`, `JSON_TABLE` |
| Рядки в JSON | `jsonb_agg(jsonb_build_object(...))` |
| Є тег | `tags @> ARRAY['x']` |
| Точка в проміжку | `r @> now()` |
| Перетин | `r && tstzrange($1, $2)` |

---

## Задачі для закріплення

### Рівень 1. Основи

**1.** Дістаньте сокет лампи текстом.

**2.** Товари з кольором `oak`.

**3.** Товари, що мають ключ `size`.

**4.** Товари з тегом `home`.

**5.** Другий колір лампи.

**6.** Чим `json` відрізняється від `jsonb`?

**7.** Скільки тегів у кожного товару?

**8.** Чи діє знижка на лампу 10 липня?

**9.** Додайте тег `new` столу.

**10.** Приберіть ключ `color` з усіх.

### Рівень 2. Передбачте

**11.**

```sql
SELECT '{"a": 1}'::jsonb @> '{}' AS empty, '[1, 2, 3]'::jsonb @> '[3, 1]' AS any_order, '{"a": [1, 2]}'::jsonb @> '{"a": 1}' AS scalar;
```

**12.**

```sql
SELECT '{"a": "5"}'::jsonb->'a' = '5' AS x, '{"a": 5}'::jsonb->>'a' = '5' AS y;
```

**13.**

```sql
SELECT jsonb_set('{"a": 1}', '{b,c}', '2') AS missing_parent, jsonb_set('{"a": 1}', '{b}', '2') AS new_key;
```

**14.**

```sql
SELECT (ARRAY[1, 2, 3])[0] IS NULL AS zero, (ARRAY[1, 2, 3])[2:] AS tail, cardinality('{}'::int[]) AS n, array_length('{}'::int[], 1) IS NULL AS len_null;
```

**15.**

```sql
SELECT int4range(1, 3, '[]') = int4range(1, 4) AS same, '(1,2)'::int4range = 'empty' AS nothing;
```

**16.**

```sql
SELECT '{"a": {"b": 1, "c": 2}}'::jsonb || '{"a": {"b": 9}}' AS r;
```

**17.**

```sql
SELECT jsonb_agg(x) AS a, jsonb_agg(x) FILTER (WHERE x > 5) AS b, coalesce(jsonb_agg(x) FILTER (WHERE x > 5), '[]') AS c FROM generate_series(1, 2) x;
```

**18.**

```sql
SELECT jsonb_typeof('null'), jsonb_typeof('1.0'), jsonb_typeof('"x"'), '1.0'::jsonb = '1'::jsonb AS eq;
```

**19.**

```sql
SELECT 3 = ANY (ARRAY[1, 2, NULL]) AS a, 3 = ALL (ARRAY[]::int[]) AS b;
```

**20.**

```sql
SELECT lower('[2026-07-01,)'::daterange), upper('[2026-07-01,)'::daterange) IS NULL AS open, upper_inf('[2026-07-01,)'::daterange);
```

### Рівень 3. Напишіть

**21.** Найпотужніший товар.

**22.** Кількість товарів за сокетом.

**23.** Розберіть замовлення з JSON у рядки й порахуйте суму.

**24.** Збільшіть числове поле в JSON на 1.

**25.** Перейменуйте ключ `color` на `colour`.

**26.** Замовлення з позиціями одним JSON.

**27.** Елементи першого масиву, яких немає в другому.

**28.** Вільні проміжки кімнати протягом дня.

**29.** Знайдіть усі ключі верхнього рівня та їхню частоту.

**30.** Відфільтруйте масив об'єктів, лишивши активні.

### Рівень 4. Індекси й структура

**31.** Індекс для `specs @> '{"color":"red"}'`.

**32.** Індекс для сортування за `(specs->>'rating')::numeric`.

**33.** Індекс для пошуку за тегом.

**34.** Унікальність зовнішнього коду всередині `jsonb`.

**35.** Чому GIN на `specs` сповільнив вставки?

**36.** Перенесіть `specs->>'color'` у звичайний стовпець без зупинки.

**37.** Перевірте, що `tags` не містить `NULL` і не довший за 10.

**38.** Знайдіть документи, у яких `watts` — текст, а не число.

**39.** Скільки місця займають документи?

**40.** Обмежте перелік дозволених ключів.

### Рівень 5. Рішення

**41.** Теги: масив, `jsonb` чи таблиця?

**42.** Властивості товарів різних категорій: `jsonb`, EAV чи окремі таблиці?

**43.** Документ користувача 2 МБ, змінюється щосекунди. Що не так?

**44.** Вебхуки платіжної системи. Як зберігати?

**45.** Коли все-таки MongoDB, а не `jsonb`?

**46.** Історія змін рядка в JSON: що записувати?

**47.** Порівняйте два документи й поверніть змінені ключі.

**48.** API повертає `jsonb_agg` на 50 тисяч елементів. Зауваження?

**49.** Час роботи магазину: сім днів, кілька проміжків. Модель?

**50.** Складіть правило команди: що дозволено класти в `jsonb`.

### Відповіді

**1.** `SELECT specs #>> '{power,socket}' FROM products WHERE id = 1`.

**2.** `WHERE specs @> '{"color": "oak"}'`.

**3.** `WHERE specs ? 'size'`.

**4.** `WHERE tags @> '{home}'`.

**5.** `specs->'colors'->>1`: у JSON нумерація з нуля.

**6.** `jsonb` розібраний, без повторів і порядку ключів, індексується.

**7.** `cardinality(tags)`.

**8.** Ні: верхня межа не входить.

**9.** `UPDATE products SET tags = array_append(tags, 'new') WHERE id = 2 AND NOT tags @> '{new}'`.

**10.** `UPDATE products SET specs = specs - 'color' WHERE specs ? 'color'`.

**11.** Скаляр знаходять лише в масиві верхнього рівня, а не вкладеному.

```text
 empty | any_order | scalar
-------+-----------+--------
 t     | t         | f
(1 row)
```

**12.** Перше порівнює JSON-рядок `"5"` із JSON-числом 5; друге — тексти.

```text
 x | y
---+---
 f | t
(1 row)
```

**13.** `jsonb_set` не створює проміжних об'єктів.

```text
 missing_parent |     new_key
----------------+------------------
 {"a": 1}       | {"a": 1, "b": 2}
(1 row)
```

**14.** Для порожнього масиву `array_length` дає `NULL`, тому беріть `cardinality`.

```text
 zero | tail  | n | len_null
------+-------+---+----------
 t    | {2,3} | 0 | t
(1 row)
```

**15.** Цілі діапазони зводяться до вигляду `[a, b)`; між 1 і 2 цілих немає.

```text
 same | nothing
------+---------
 t    | t
(1 row)
```

**16.** `c` зникло: злиття лише на верхньому рівні.

```text
        r
-----------------
 {"a": {"b": 9}}
(1 row)
```

**17.**

```text
   a    | b | c
--------+---+----
 [1, 2] |   | []
(1 row)
```

**18.** Числа порівнюються за значенням.

```text
 jsonb_typeof | jsonb_typeof | jsonb_typeof | eq
--------------+--------------+--------------+----
 null         | number       | string       | t
(1 row)
```

**19.** Трійки немає, але є невідоме, тож `NULL`; для порожнього `ALL` — істина.

```text
 a | b
---+---
   | t
(1 row)
```

**20.**

```text
   lower    | open | upper_inf
------------+------+-----------
 2026-07-01 | t    | t
(1 row)
```

**21.**

```sql
SELECT name FROM products ORDER BY (specs #>> '{power,watts}')::int DESC NULLS LAST LIMIT 1;
```

```text
 name
------
 Lamp
(1 row)
```

**22.** `SELECT specs #>> '{power,socket}' AS socket, count(*) FROM products GROUP BY 1`.

**23.**

```sql
SELECT sum(qty * price) FROM jsonb_to_recordset('[{"qty": 2, "price": 10.5}, {"qty": 1, "price": 4}]') AS x(qty int, price numeric);
```

```text
 sum
------
 25.0
(1 row)
```

**24.**

```sql
CREATE TABLE d (id int, j jsonb); INSERT INTO d VALUES (1, '{"n": 4}');
UPDATE d SET j['n'] = to_jsonb(coalesce((j->>'n')::int, 0) + 1) RETURNING j;
```

```text
    j
----------
 {"n": 5}
(1 row)
```

**25.** `SET specs = specs - 'color' || jsonb_build_object('colour', specs->'color') WHERE specs ? 'color'`.

**26.** Див. [[07 Групування й агрегати|Групування й агрегати]], розділ 8.

**27.**

```sql
SELECT array(SELECT unnest(ARRAY[1, 2, 3]) EXCEPT SELECT unnest(ARRAY[2]) ORDER BY 1);
```

```text
 array
-------
 {1,3}
(1 row)
```

**28.**

```sql
SELECT unnest(tsmultirange(tsrange('2026-07-01 09:00', '2026-07-01 18:00')) - range_agg(b)) AS free
FROM (VALUES (tsrange('2026-07-01 10:00', '2026-07-01 11:00')), (tsrange('2026-07-01 11:00', '2026-07-01 12:30'))) t(b);
```

```text
                     free
-----------------------------------------------
 ["2026-07-01 09:00:00","2026-07-01 10:00:00")
 ["2026-07-01 12:30:00","2026-07-01 18:00:00")
(2 rows)
```

**29.**

```sql
SELECT key, count(*) FROM products, jsonb_object_keys(specs) key GROUP BY key ORDER BY 2 DESC, 1;
```

```text
  key   | count
--------+-------
 color  |     2
 power  |     2
 colors |     1
 size   |     1
(4 rows)
```

**30.**

```sql
SELECT jsonb_path_query_array('[{"id": 1, "on": true}, {"id": 2, "on": false}]', '$[*] ? (@.on == true)');
```

```text
 jsonb_path_query_array
-------------------------
 [{"id": 1, "on": true}]
(1 row)
```

**31.** `CREATE INDEX ON products USING gin (specs jsonb_path_ops)`.

**32.** `CREATE INDEX ON products (((specs->>'rating')::numeric))` і той самий вираз у `ORDER BY`.

**33.** `CREATE INDEX ON products USING gin (tags)` та оператор `@>`.

**34.** `CREATE UNIQUE INDEX ON products ((specs->>'external_id')) WHERE specs ? 'external_id'`.

**35.** Кожен ключ і значення — запис в індексі. Індексувати лише потрібний вираз; `jsonb_path_ops` менший.

**36.** Додати порожній стовпець → код пише обидва → порціями заповнити → перевести читання → прибрати ключ. Або обчислюваний `VIRTUAL`: миттєво, але без індексу.

**37.** `CHECK (cardinality(tags) <= 10 AND array_position(tags, NULL) IS NULL)`.

**38.** `WHERE jsonb_typeof(specs #> '{power,watts}') = 'string'`.

**39.** `SELECT pg_size_pretty(sum(pg_column_size(specs))) FROM products`.

**40.** `CHECK (specs - ARRAY['color', 'power', 'size'] = '{}')`: після прибирання дозволених не лишається нічого.

**41.** Прості мітки, що лише фільтрують, — масив із GIN. Перейменування, опис, права, підрахунок — таблиця. `jsonb` переваг не дає.

**42.** Спільне — стовпцями, решта — `jsonb` з перевірками за категорією. EAV (рядок на властивість) робить кожен запит з'єднанням і губить типи. Окремі таблиці — коли видів мало й вони справді різні.

**43.** Кожна зміна переписує 2 МБ і стільки ж у журнал. Винести мінливе в окремі рядки.

**44.** Таблиця `webhooks (id, provider, event_id UNIQUE, received_at, payload jsonb, processed_at)`: спершу записати як є, потім обробити. Повтори зупинить унікальність.

**45.** Коли майже все — великі документи без спільної форми й зв'язків, потрібен вбудований шардинг або команда вже ним володіє.

**46.** `to_jsonb(old)`, `to_jsonb(new)`, хто й коли; або лише відмінності.

**47.**

```sql
SELECT coalesce(a.key, b.key) AS key, a.value AS was, b.value AS now
FROM jsonb_each('{"a": 1, "b": 2}') a FULL JOIN jsonb_each('{"a": 1, "b": 3, "c": 4}') b USING (key)
WHERE a.value IS DISTINCT FROM b.value ORDER BY 1;
```

```text
 key | was | now
-----+-----+-----
 b   | 2   | 3
 c   |     | 4
(2 rows)
```

**48.** Увесь результат збирається в пам'яті сервера, межа значення — 1 ГБ; клієнт не побачить нічого до кінця. Сторінки або потік рядків.

**49.** Таблиця `(shop_id, weekday, opens time, closes time)` або `int4multirange` хвилин тижня: `@>` одразу відповідає «чи відчинено».

**50.** Лише мінливі властивості без зв'язків; перевірка типу `object`; описані ключі; те, за чим фільтрують, — стовпець; без грошей, стану й посилань; розмір до кількох кілобайтів.
