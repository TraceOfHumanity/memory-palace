# Покриті теми

Теми, знання з яких повністю покриті нотатками на професійному рівні: є докладне пояснення, «Кілька способів зрозуміти», «Типові помилки», шпаргалка й 50 перевірених задач у кожній нотатці. До генерації цих тем не повертатися.

## Інформатика

### NestJS

- **Статус:** повністю покрито (2026-12-09).
- **Де:** [computer-science/programming/js/node/nest](computer-science/programming/js/node/nest/NestJS%20—%20зміст.md) — 30 нотаток і зміст.
- **Що входить:**
  - **основи:** застосунок, контролери, провайдери й DI, модулі, динамічні модулі, scopes, хуки життєвого циклу;
  - **конвеєр запиту:** middleware, pipes, guards, interceptors, фільтри, порядок виконання, власні декоратори;
  - **конфігурація й логування;**
  - **дані й HTTP:** TypeORM, серіалізація, можливості HTTP, кешування й rate limiting, OpenAPI;
  - **безпека:** автентифікація, авторизація;
  - **транспорти:** GraphQL, WebSockets, мікросервіси, події, планувальник і черги;
  - **якість і надійність:** тестування, архітектура, надійність (health checks, resilience, ідемпотентність, outbox, замки, workflows).
- Номер у назві файлу — порядок вивчення.

### Структури даних JavaScript

- **Статус:** повністю покрито (2026-12-12).
- **Де:** [computer-science/programming/js/common/data-structures](computer-science/programming/js/common/data-structures/Структури%20даних%20—%20зміст.md) — 30 нотаток і зміст з порядком вивчення; 2026-12-29 кожну поглиблено (внутрішня будова, доведення, ключовий приклад трьома способами, рівень задач «Глибше»).

Кожна структура нижче покрита повністю: пояснення, «Кілька способів зрозуміти», «Типові помилки», шпаргалка й 50 перевірених задач.

- **Array** (2026-12-11): [Array.md](computer-science/programming/js/common/data-structures/Array/Array.md) — створення, `length` і дірки, мутуючі й копіюючі методи, пошук, обхід, групування, копіювання, array-like, підкласи, види елементів V8, складність.
- **TypedArray, ArrayBuffer, DataView** (2026-12-11): [TypedArray.md](computer-science/programming/js/common/data-structures/Array/TypedArray.md) — типи й перетворення значень, представлення буфера, `subarray` і `set`, resizable і transfer, порядок байтів, `TextEncoder`/`TextDecoder`, `Buffer`, `SharedArrayBuffer` і `Atomics`, графіка й пам'ять.
- **String** (2026-12-11): [String.md](computer-science/programming/js/common/data-structures/String/String.md) — примітив і обгортка, незмінність, UTF-16, кодові точки й графеми, нормалізація, шаблони й теги, пошук, заміна, розбиття, порівняння через `Intl.Collator`, перетворення, rope і продуктивність.
- **Object** (2026-12-11): [Object.md](computer-science/programming/js/common/data-structures/Object/Object.md) — створення, ключі та їхній порядок, доступ і перевірки, дескриптори, перелік властивостей, прототипи, `freeze`/`seal`, копіювання й злиття, prototype pollution, порівняння, `Symbol.toPrimitive` і `toJSON`, `Object` проти `Map`, форми V8.
- **Map** (2026-12-11): [Map.md](computer-science/programming/js/common/data-structures/Map/Map.md) — API, SameValueZero, порядок і живі ітератори, перетворення й JSON, `Map.groupBy`, `Map` проти `Object`, внутрішня хеш-таблиця V8, сильні посилання, підкласи, LRU, мемоізація, мультимапа, двобічна мапа.
- **Set** (2026-12-11): [Set.md](computer-science/programming/js/common/data-structures/Set/Set.md) — API, SameValueZero, порядок і живі ітератори, дедуплікація, алгебра множин ES2025 і set-like аргументи, `Set` проти масиву, методи ітераторів, підписники, ковзне вікно, індекси тегів, топологічне сортування.
- **WeakMap** (2026-12-11): [WeakMap.md](computer-science/programming/js/common/data-structures/WeakMap/WeakMap.md) — API і допустимі ключі, слабкі посилання й ефемерони, чому немає `size` та ітерації, приватні дані, кеші за об'єктом, відвідані вузли, кеш проксі, `Map` проти `WeakMap` за пам'яттю, реалізація у V8, тестування з `--expose-gc`.
- **WeakSet** (2026-12-11): [WeakSet.md](computer-science/programming/js/common/data-structures/WeakSet/WeakSet.md) — API і допустимі елементи, слабкі посилання, брендування проти `instanceof` і `#brand in obj`, захист від повторної обробки й реентерабельності, виявлення циклів, позначки проксі, `WeakSet` проти `Set` і `WeakMap`.
- **WeakRef і FinalizationRegistry** (2026-12-11): [WeakRef.md](computer-science/programming/js/common/data-structures/WeakRef/WeakRef.md) — `deref` і KeepDuringJob, реєстрація й скасування, відсутність гарантій колбеків, кеш слабких значень, ітерована слабка множина, слабкі слухачі, детектор витоків, `using`, `await using`, `DisposableStack`.
- **Symbol** (2026-12-11): [Symbol.md](computer-science/programming/js/common/data-structures/Symbol/Symbol.md) — створення і рівність, заборона неявних перетворень, символьні ключі та їхня видимість, приватність проти `#private`, глобальний реєстр, усі well-known symbols (`iterator`, `asyncIterator`, `toPrimitive`, `toStringTag`, `hasInstance`, `species`, `isConcatSpreadable`, рядкові протоколи, `dispose`), символи в проксі, перелічення.
- **Ітератори** (2026-12-11): [iterator.md](computer-science/programming/js/common/data-structures/iterator/iterator.md) — протоколи iterable та iterator, власні ітератори, споживачі, вбудовані ітератори й живий обхід масиву, одноразовість, закриття через `return()`, лінивість, Iterator helpers ES2025, `Iterator.from`, асинхронна ітерація, `Array.fromAsync`, продуктивність.
- **Генератори** (2026-12-11): [Generator.md](computer-science/programming/js/common/data-structures/Generator/Generator.md) — `function*` і стани генератора, двобічний `next(value)`, `return()`/`throw()`/`finally`, `yield*` і делегування, генератори як ітератори, нескінченні послідовності, скінченні автомати й push-парсери, запускач у стилі `co`, асинхронні генератори, обмеження й продуктивність.
- **Proxy і Reflect** (2026-12-11): [Proxy.md](computer-science/programming/js/common/data-structures/Proxy/Proxy.md) — усі 13 пасток і відповідні функції `Reflect`, `receiver` і геттери, інваріанти, обмеження (ідентичність, внутрішні слоти, `#private`), відкличні проксі, валідація, реактивність, віртуальні й ліниві об'єкти, моки й шпигуни, мембрани, продуктивність.
- **Стек** (2026-12-11): [Stack.md](computer-science/programming/js/common/data-structures/Stack/Stack.md) — LIFO-інтерфейс, реалізації на масиві, класі, зв'язному списку (персистентний стек) і типізованому масиві, амортизована складність, стек викликів і заміна рекурсії явним стеком, дужки, RPN і сортувальна станція, undo/redo, монотонний стек, min/max-стек, DFS, лабіринти.
- **Черга і дек** (2026-12-11): [Queue.md](computer-science/programming/js/common/data-structures/Queue/Queue.md) — FIFO-інтерфейс, пастка `shift`, реалізації (індекс голови з ущільненням, зв'язний список, кільцевий буфер, два стеки), дек на кільцевому буфері й двозв'язному списку, монотонний дек і ковзний максимум, черги event loop (мікро/макрозадачі, `nextTick`, ESM проти CommonJS), BFS і мультиджерельний BFS, обмеження паралельності, асинхронна черга, rate limiter.
- **Зв'язний список** (2026-12-11): [LinkedList.md](computer-science/programming/js/common/data-structures/LinkedList/LinkedList.md) — модель вузлів, масив проти списку, клас з `push`/`unshift`/`shift`/`pop`/`insert`/`removeAt`/`reverse` та ітератором, порядок переставлення посилань, рекурсія проти циклу, пам'ять і продуктивність у V8, застосування (прототипи, Fiber, LRU, ланцюжки хеш-таблиць).
- **Різновиди зв'язних списків** (2026-12-11): [LinkedList-variants.md](computer-science/programming/js/common/data-structures/LinkedList/LinkedList-variants.md) — сторожові вузли, двозв'язний список зі сторожами (`link`/`unlink`, видалення за дескриптором, LRU), кільцевий список і задача Йосифа, незмінний список зі спільними хвостами й незмінна черга, розгорнутий список, самоорганізовані списки, багаторівневі списки й копіювання з `random`.
- **Алгоритми на зв'язних списках** (2026-12-11): [LinkedList-algorithms.md](computer-science/programming/js/common/data-structures/LinkedList/LinkedList-algorithms.md) — прийоми (сторож, повільний і швидкий вказівники, відставання на k, розворот, злиття), середина, цикл Флойда з входом і довжиною, n-й з кінця, розворот цілого списку, відрізка й груп по k, злиття двох і k списків (турнір, купа), сортування злиттям рекурсивне й знизу вгору, перетин, паліндром з відновленням, префіксні суми на списках.
- **Хеш-таблиця** (2026-12-11): [HashTable.md](computer-science/programming/js/common/data-structures/HashTable/HashTable.md) — хеш-функції (поліноміальна, FNV-1a, `Math.imul`, складені ключі), рівномірність і лавинний ефект, парадокс днів народження, ланцюжки й відкрита адресація (лінійне, квадратичне, подвійне хешування, надгробки), коефіцієнт заповнення й перехешування, рівність ключів у `Map`/`Set`, устрій `Map`/об'єктів у V8, hash flooding і випадкове зерно, консистентне хешування, класичні задачі на хеш-таблиці.
- **Купа і черга з пріоритетом** (2026-12-11): [Heap.md](computer-science/programming/js/common/data-structures/Heap/Heap.md) — властивість купи, дерево в масиві, просіювання вгору й вниз, heapify за O(n), черга з пріоритетом з компаратором і стабільністю, top-k, злиття k послідовностей, медіана потоку й ковзного вікна, Дейкстра з лінивим видаленням, пірамідальне сортування, індексована купа (decrease-key), d-арні купи, таймери, коди Хаффмана.
- **Двійкові дерева і BST** (2026-12-11): [BinaryTree.md](computer-science/programming/js/common/data-structures/BinaryTree/BinaryTree.md) — термінологія (висота, глибина, повне, завершене, ідеальне), представлення, обходи (прямий, симетричний, зворотний, у ширину, ітеративні, Морріс), рекурсивні властивості (розмір, діаметр, симетрія, LCA), BST: пошук, вставка, видалення з наступником, floor/ceil, діапазони, k-й елемент, перевірка BST, виродження й побудова з відсортованого масиву, серіалізація, TreeMap, ранги з розмірами піддерев, AST.
- **AVL-дерево** (2026-12-11): [BinaryTree-AVL.md](computer-science/programming/js/common/data-structures/BinaryTree/BinaryTree-AVL.md) — висота й баланс-фактор, оцінка 1.44 log n через дерева Фібоначчі, обертання й чотири випадки (LL, RR, LR, RL), вставка (≤ 1 виправлення) і видалення (каскад обертань), порівняння з червоно-чорним, доповнення вузлів (розмір, ранг, k-й), персистентне AVL, мультимножина з медіаною ковзного вікна.
- **Червоно-чорне дерево** (2026-12-11): [BinaryTree-RedBlack.md](computer-science/programming/js/common/data-structures/BinaryTree/BinaryTree-RedBlack.md) — п'ять правил, чорна висота й оцінка 2 log(n+1), реалізація CLRS з NIL-вартовим, вставка (дядько: перефарбування, трикутник, лінія), видалення (чотири випадки брата), зв'язок з 2-3-4 деревом, LLRB, порівняння з AVL, доповнення розмірами, стрес-тести.
- **B-дерево і B+-дерево** (2026-12-11): [B-Tree.md](computer-science/programming/js/common/data-structures/B-Tree/B-Tree.md) — властивості й мінімальний ступінь t, висота log_t n, пошук, вставка з превентивним розщепленням, видалення (позичання, злиття, попередник/наступник), B+-дерево зі зв'язаними листами й діапазонами, сторінки диска і розгалуження, масове завантаження, модель дискового кешу, зв'язок з 2-3-4 і червоно-чорним деревом.
- **Граф** (2026-12-11): [Graph.md](computer-science/programming/js/common/data-structures/Graph/Graph.md) — термінологія, представлення (список суміжності, матриця, список ребер, CSR), клас Graph (орієнтований/неорієнтований, ваги), BFS і DFS, компоненти, цикли (батько, три кольори), топологічне сортування, двочастковість, мости, сильна зв'язність, неявні графи (сітки, слова, стани), Дейкстра з купою, клонування графа, порядок збирання монорепозиторію.
- **LRU-кеш** (2026-12-11): [LRU-cache.md](computer-science/programming/js/common/data-structures/LRU-cache/LRU-cache.md) — LRU на `Map` і на хеш-таблиці з двозв'язним списком, політики витіснення (FIFO, LFU, TTL, CLOCK, 2Q, ARC, W-TinyLFU), сканування і алгоритм Беладі, мемоізація, тиснява кешу й дедуплікація промісів, `WeakMap`/`WeakRef`-кеші, LFU за O(1), кеш з обмеженням розміру, асинхронний кеш з TTL, 2Q.
- **Список із пропусками (skip list)** (2026-12-12): [SkipList.md](computer-science/programming/js/common/data-structures/SkipList/SkipList.md) — рівні-«експрес-лінії», випадкова висота і параметр p, пошук з масивом update, вставка й видалення, оцінка O(log n) в середньому, діапазони, індексований skip list (ранг, k-й елемент), Redis ZSET, MemTable у LSM, конкурентність, порівняння з деревами, злиття за O(n + m).
- **Фільтр Блума** (2026-12-12): [BloomFilter.md](computer-science/programming/js/common/data-structures/BloomFilter/BloomFilter.md) — бітовий масив і k хешів, «точно немає / можливо, є», подвійне хешування, FNV-1a з фіналізатором, формули m, k і похибки, переповнення й масштабований фільтр, об'єднання OR, LSM-сховища, кеш одного попадання, лічильний і розділений фільтри, Count-Min Sketch.
- **Персистентні структури** (2026-12-29): [Persistent.md](computer-science/programming/js/common/data-structures/Persistent/Persistent.md) — копіювання шляху, вектор на 32 гілки, HAMT, перехідний режим, різниця версій за посиланнями, дерево Меркла і Git, скасування.
- **Буфери тексту** (2026-12-29): [Rope.md](computer-science/programming/js/common/data-structures/Rope/Rope.md) — буфер із проміжком, таблиця шматків, канат зі `split`/`join`, рядки й позиції, перенесення правок двох авторів.
- **Доповнення після звірки з Node** (2026-12-30): усі методи вбудованих структур звірено з рушієм, прогалини заповнено — атомарні операції, `SharedArrayBuffer.grow`, base64 і hex, `RegExp.escape`, давні методи `Object.prototype`, `getOrInsert`, `Iterator.concat` і `zip`, `using` у генераторах, транзитивне замикання, крадіжка роботи, MinHash, час входу й виходу в дереві, товсті вузли й RRB, хешування зозулі.

### Регулярні вирази

- **Статус:** повністю покрито (2026-12-12).
- **Де:** [computer-science/programming/regex](computer-science/programming/regex/Регулярні%20вирази%20—%20зміст.md) — 13 нотаток і зміст з порядком вивчення; стара нотатка `Regex.md` замінена ними.

- **Основи і рушій** (2026-12-12): [01-basics-and-engine.md](computer-science/programming/regex/01-basics-and-engine.md) — шаблон і збіг, літерали й метасимволи, екранування і `RegExp.escape`, п'ять правил рушія, трасування пошуку, рушії з поверненням і автоматні, як писати й перевіряти шаблон.
- **Класи символів** (2026-12-12): [02.1-character-classes.md](computer-science/programming/regex/02.1-character-classes.md) — набори й діапазони, заперечення, `\d \w \s`, крапка, коди символів, `\p{…}` і писемності, операції над множинами з `v`, класи й регістр.
- **Якорі та межі** (2026-12-12): [02.2-anchors-and-boundaries.md](computer-science/programming/regex/02.2-anchors-and-boundaries.md) — `^ $`, прапорець `m` і `\r\n`, `\b \B`, порожні збіги, `y` як якір до позиції, абсолютні якорі інших мов, якорі й продуктивність.
- **Квантифікатори** (2026-12-12): [02.3-quantifiers.md](computer-science/programming/regex/02.3-quantifiers.md) — шість форм, жадібні й ліниві, заперечний клас замість лінивого, квантифікатори й групи, порожні ітерації, емуляція атомарних груп і посесивних, вартість повернення.
- **Групи і альтернація** (2026-12-12): [03.1-groups-and-alternation.md](computer-science/programming/regex/03.1-groups-and-alternation.md) — захоплювальні, незахоплювальні, іменовані й дубльовані імена, зворотні посилання, альтернація і порядок гілок, модифікатори `(?i:…)`, групи в `split`.
- **Lookaround** (2026-12-12): [03.2-lookaround.md](computer-science/programming/regex/03.2-lookaround.md) — lookahead і lookbehind, кілька умов, межі з lookaround, групи всередині, пастки `\15`, продуктивність, підтримка в інших рушіях.
- **Прапорці** (2026-12-12): [04-flags.md](computer-science/programming/regex/04-flags.md) — `g i m s u v y d`, взаємодія прапорців, `lastIndex`, регістр в Unicode, індекси груп, правила вибору.
- **API JavaScript** (2026-12-12): [05-javascript-api.md](computer-science/programming/regex/05-javascript-api.md) — `exec`, `test`, `lastIndex`, `match`, `matchAll`, `search`, `replace`/`replaceAll` і функції заміни, `split`, протокол `Symbol.*`, властивості й створення `RegExp`.
- **Unicode** (2026-12-12): [06-unicode.md](computer-science/programming/regex/06-unicode.md) — кодові точки й `u`, властивості й писемності, нормалізація, регістр, емодзі, графемні кластери й `Intl.Segmenter`, невидимі символи, гомогліфи.
- **Продуктивність і ReDoS** (2026-12-12): [07-performance-and-redos.md](computer-science/programming/regex/07-performance-and-redos.md) — катастрофічне повернення, три вразливі патерни, виявлення й виправлення, лінійний рушій V8, обмеження вводу й тайм-аути, загальна продуктивність.
- **Діалекти і командний рядок** (2026-12-12): [08-dialects-and-cli.md](computer-science/programming/regex/08-dialects-and-cli.md) — POSIX BRE/ERE і найдовший збіг, PCRE, Python `re`, RE2, `grep`, `sed`, `awk`, однорядкові програми Perl, екранування в shell, таблиці перекладу шаблонів.
- **Рецепти валідації** (2026-12-12): [09.1-validation-recipes.md](computer-science/programming/regex/09.1-validation-recipes.md) — email, URL, дати й час, числа й діапазони, IPv4/IPv6/CIDR/MAC/домени, UUID, semver, slug, телефони з нормалізацією, картки й алгоритм Луна, паролі, збирання валідатора.
- **Розбір і токенізація** (2026-12-12): [09.2-parsing-and-tokenizing.md](computer-science/programming/regex/09.2-parsing-and-tokenizing.md) — метод побудови шаблону, журнали й багаторядкові записи, ключ–значення, INI, заголовки, CSV з лапками, sticky-токенізатор і калькулятор, шаблони, markdown, перетворення тексту.

### Продуктивність JavaScript

- **Статус:** повністю покрито (2026-12-12).
- **Де:** [computer-science/programming/js/performance](computer-science/programming/js/performance/Продуктивність%20JavaScript%20—%20зміст.md) — 16 нотаток і зміст з порядком вивчення; 13 старих нотаток замінені ними, посилання з інших нотаток оновлено.

- **Вимірювання і профілювання** (2026-12-12): [01-measuring-and-profiling.md](computer-science/programming/js/performance/01-measuring-and-profiling.md) — правила оптимізації, годинники, пастки мікробенчмарків, харнес, `perf_hooks` і гістограми, пам'ять, CPU-профілі, трасування V8, браузерні інструменти, методологія.
- **Конвеєр V8 і спекуляція** (2026-12-12): [02-v8-pipeline-and-speculation.md](computer-science/programming/js/performance/02-v8-pipeline-and-speculation.md) — Ignition, Sparkplug, Maglev, TurboFan, байткод, зворотний зв'язок про типи, запобіжники, деоптимізація, OSR, звільнення байткоду, що заважає оптимізації.
- **Приховані класи** (2026-12-12): [03.1-hidden-classes.md](computer-science/programming/js/performance/03.1-hidden-classes.md) — переходи форм, зміщення і сховища властивостей, представлення полів, словниковий режим, літерали й класи, прототипи, `%DebugPrint`.
- **Inline caching** (2026-12-12): [03.2-inline-caching.md](computer-science/programming/js/performance/03.2-inline-caching.md) — стани IC (мономорфний, поліморфний до 4 форм, мегаморфний), види IC, властивості прототипу, геттери і проксі, `--log-ic`.
- **Поліморфні виклики** (2026-12-12): [03.3-polymorphic-call-sites.md](computer-science/programming/js/performance/03.3-polymorphic-call-sites.md) — зворотний зв'язок про виклик, методи й колбеки, вбудовування до 4 поліморфних цілей, методи масивів, `call`/`apply`/`bind`, конструктори.
- **Стабільність типів і види елементів** (2026-12-12): [03.4-type-stability-and-elements.md](computer-science/programming/js/performance/03.4-type-stability-and-elements.md) — Smi (32-біт у Node) і HeapNumber, однобічні переходи видів елементів, дірки, типізовані масиви.
- **Розмір функцій і вбудовування** (2026-12-12): [04.1-function-size-and-inlining.md](computer-science/programming/js/performance/04.1-function-size-and-inlining.md) — розмір байткоду, ліміти 460 байт і бюджет 920, що блокує і що не блокує вбудовування, глибина, перевірка через `--trace-turbo-inlining`.
- **Escape analysis** (2026-12-12): [04.2-escape-analysis.md](computer-science/programming/js/performance/04.2-escape-analysis.md) — втеча об'єктів, усунення алокацій у TurboFan, матеріалізація при деоптимізації, що заважає і що не заважає, рядки й дати.
- **Оптимізація алокацій** (2026-12-12): [04.3-allocation-optimization.md](computer-science/programming/js/performance/04.3-allocation-optimization.md) — скільки коштує алокація, формула росту масивів, попереднє виділення, квадратичне копіювання, повторне використання буферів, пули, вимірювання через `--trace-gc`.
- **Збирач сміття** (2026-12-12): [05.1-gc-patterns.md](computer-science/programming/js/performance/05.1-gc-patterns.md) — будова купи, Scavenger і Mark-Compact, бар'єр запису, ліміти Node.js, середній вік об'єктів, патерни, дружні до збирача, `--trace-gc-nvp`.
- **Витоки пам'яті** (2026-12-12): [05.2-memory-leaks.md](computer-science/programming/js/performance/05.2-memory-leaks.md) — кеші, слухачі й `AbortSignal`, таймери, спільний контекст замикань, проміси, SlicedString, методика трьох знімків купи, шляхи утримання.
- **Оптимізація циклів** (2026-12-12): [06.1-loop-optimization.md](computer-science/programming/js/performance/06.1-loop-optimization.md) — OSR і чому `for…of` в OSR-коді повільніший, форми циклів, ітератори й генератори, злиття проходів, прихована квадратичність, кеш процесора, кілька акумуляторів.
- **Передбачення переходів** (2026-12-12): [06.2-branch-prediction.md](computer-science/programming/js/performance/06.2-branch-prediction.md) — конвеєр і спекулятивне виконання, передбачувані шаблони, безгалузевий код (маски, `Math.max` для double), таблиці, непрямі переходи, безгалузевий бінарний пошук.
- **Рядки і конкатенація** (2026-12-12): [06.3-string-concatenation.md](computer-science/programming/js/performance/06.3-string-concatenation.md) — представлення рядків у V8, ropes і сплющення, пастка читання рядка, що росте, пам'ять ropes, ключі `Map`, ліміт довжини, побудова великого тексту і потоки.
- **Цикл подій і асинхронність** (2026-12-12): [07.1-event-loop-and-async.md](computer-science/programming/js/performance/07.1-event-loop-and-async.md) — черги задач і мікрозадач, блокування і `monitorEventLoopDelay`/ELU, розбиття задач, конкурентність і пули, скасування, вартість `await`, worker-потоки і `transfer`.
- **Layout thrashing і рендеринг** (2026-12-12): [07.2-dom-layout-thrashing.md](computer-science/programming/js/performance/07.2-dom-layout-thrashing.md) — конвеєр style–layout–paint–composite, вимушений layout і його квадратичність, планувальник read/write, rAF, дешеві властивості, вставка вузлів, віртуалізація, спостерігачі.

### Git

- **Статус:** повністю покрито (2026-12-12).
- **Де:** [computer-science/programming/git](computer-science/programming/git/Git%20—%20зміст.md) — 15 нотаток і зміст з порядком вивчення; стара нотатка `Git.md` замінена ними. Усі сценарії bash виконано реальним Git 2.54 з відтворюваними хешами.

- **Налаштування** (2026-12-12): [01-setup-and-config.md](computer-science/programming/git/01-setup-and-config.md) — що таке Git, рівні конфігурації, умовні включення, ідентичність автора, псевдоніми, `init` і `clone`, змінні середовища.
- **Знімки і базовий цикл** (2026-12-12): [02-snapshots-and-workflow.md](computer-science/programming/git/02-snapshots-and-workflow.md) — три області, стани файлів, `status`, `add -p`, `commit` і `--amend`, `diff`, `.gitignore`.
- **Модель об'єктів** (2026-12-12): [03-object-model.md](computer-science/programming/git/03-object-model.md) — blob, tree, commit, tag, коміт вручну, посилання й `packed-refs`, вільні об'єкти й пакети, досяжність, індекс.
- **Історія і diff** (2026-12-12): [04-history-and-diff.md](computer-science/programming/git/04-history-and-diff.md) — `log` і формати, ревізії й діапазони, пошук в історії, режими `diff`, `blame`, `log -L`.
- **Скасування змін** (2026-12-12): [05-undoing-changes.md](computer-science/programming/git/05-undoing-changes.md) — `restore`, режими `reset`, `revert` і revert злиття, `clean`, reflog і сценарії відновлення.
- **Гілки** (2026-12-12): [06.1-branches.md](computer-science/programming/git/06.1-branches.md) — створення й перемикання, detached HEAD, перейменування й видалення, upstream, ahead/behind.
- **Злиття і конфлікти** (2026-12-12): [06.2-merging-and-conflicts.md](computer-science/programming/git/06.2-merging-and-conflicts.md) — fast-forward, тристороннє злиття, стратегії й опції, розв'язання конфліктів, `rerere`.
- **Rebase і cherry-pick** (2026-12-12): [06.3-rebase-and-cherry-pick.md](computer-science/programming/git/06.3-rebase-and-cherry-pick.md) — інтерактивний rebase, fixup і autosquash, `--onto`, `--rebase-merges`, `--update-refs`, `range-diff`, `git cherry`.
- **Віддалені репозиторії** (2026-12-12): [07-remotes.md](computer-science/programming/git/07-remotes.md) — remote і refspec, `fetch` і prune, режими `pull`, `push` і `--force-with-lease`, теги на сервері, форки, дзеркала, SSH і HTTPS.
- **Stash, теги, worktree** (2026-12-12): [08-stash-tags-worktrees.md](computer-science/programming/git/08-stash-tags-worktrees.md) — stash і його будова, відновлення сховків, теги й сортування версій, підписи SSH, worktree.
- **Пошук помилок і патчі** (2026-12-12): [09-debugging-and-patches.md](computer-science/programming/git/09-debugging-and-patches.md) — `bisect` вручну, `run`, терміни й replay, `format-patch`/`am`/`apply`, `bundle`, `archive`, `notes`.
- **Процеси і коміти** (2026-12-12): [10-workflows-and-commits.md](computer-science/programming/git/10-workflows-and-commits.md) — повідомлення й трейлери, Conventional Commits, атомарні коміти, моделі гілок, злиття PR, SemVer і changelog, `.mailmap`, backport.
- **Хуки й атрибути** (2026-12-12): [11-hooks-attributes-config.md](computer-science/programming/git/11-hooks-attributes-config.md) — клієнтські й серверні хуки, `core.hooksPath`, `.gitattributes`, кінці рядків, драйвери diff і merge, фільтри clean/smudge, переносимість.
- **Внутрішня будова і обслуговування** (2026-12-12): [12.1-internals-and-maintenance.md](computer-science/programming/git/12.1-internals-and-maintenance.md) — пакети й дельти, `gc` і reflog, `maintenance`, commit-graph, multi-pack-index, bitmaps, `fsck`, великі об'єкти, переписування історії, `replace`, SHA-256 і reftable.
- **Підмодулі і великі репозиторії** (2026-12-12): [12.2-submodules-and-large-repos.md](computer-science/programming/git/12.2-submodules-and-large-repos.md) — підмодулі, subtree, неглибокі й часткові клони, sparse-checkout, Git LFS, `scalar`.

### GitHub Actions

- **Статус:** повністю покрито (2026-12-30).
- **Де:** [computer-science/programming/git/github-actions](computer-science/programming/git/github-actions/GitHub%20Actions%20—%20зміст.md) — 34 нотатки і зміст з порядком вивчення та маршрутами.

- **Що таке GitHub Actions** (2026-12-30): [01 Що таке GitHub Actions.md](computer-science/programming/git/github-actions/01%20Що%20таке%20GitHub%20Actions.md) — CI і CD, будова workflow, job, step, runner, перший запуск.
- **Синтаксис workflow** (2026-12-30): [02 Синтаксис workflow.md](computer-science/programming/git/github-actions/02%20Синтаксис%20workflow.md) — ключі файла, рядки YAML, лапки, якорі, `actionlint`.
- **Події запуску workflow** (2026-12-30): [03 Події запуску workflow.md](computer-science/programming/git/github-actions/03%20Події%20запуску%20workflow.md) — події та їх права, `pull_request` і `pull_request_target`, розклад, ручний запуск.
- **Фільтри гілок, тегів і шляхів** (2026-12-30): [04 Фільтри гілок, тегів і шляхів.md](computer-science/programming/git/github-actions/04%20Фільтри%20гілок,%20тегів%20і%20шляхів.md) — шаблони гілок, тегів і шляхів, пастка обов'язкової перевірки, підсумковий `gate`.
- **Jobs, steps і залежності** (2026-12-30): [05 Jobs, steps і залежності.md](computer-science/programming/git/github-actions/05%20Jobs,%20steps%20і%20залежності.md) — граф `needs`, `outcome` і `conclusion`, `parallel` і `background`, межі.
- **Runners і середовище виконання** (2026-12-30): [06 Runners і середовище виконання.md](computer-science/programming/git/github-actions/06%20Runners%20і%20середовище%20виконання.md) — машини, ціни, рухома мітка `latest`, папки, мережа.
- **Команди run і оболонки** (2026-12-30): [07 Команди run і оболонки.md](computer-science/programming/git/github-actions/07%20Команди%20run%20і%20оболонки.md) — `bash -e` і `pipefail`, коди виходу, підставлення виразів, PowerShell.
- **Вирази й контексти** (2026-12-30): [08 Вирази й контексти.md](computer-science/programming/git/github-actions/08%20Вирази%20й%20контексти.md) — контексти, нестроге порівняння, функції, `case`.
- **Умови if і функції стану** (2026-12-30): [09 Умови if і функції стану.md](computer-science/programming/git/github-actions/09%20Умови%20if%20і%20функції%20стану.md) — невидимий `success()`, `!cancelled()`, пропуск ланцюгом.
- **Змінні в GitHub Actions** (2026-12-30): [10 Змінні в GitHub Actions.md](computer-science/programming/git/github-actions/10%20Змінні%20в%20GitHub%20Actions.md) — `env`, `vars`, `$GITHUB_ENV`, вбудовані змінні.
- **Outputs, підсумки й команди журналу** (2026-12-30): [11 Outputs, підсумки й команди журналу.md](computer-science/programming/git/github-actions/11%20Outputs,%20підсумки%20й%20команди%20журналу.md) — outputs кроку й job, підсумок, анотації, маскування.
- **Matrix — багато варіантів одного job** (2026-12-30): [12 Matrix — багато варіантів одного job.md](computer-science/programming/git/github-actions/12%20Matrix%20—%20багато%20варіантів%20одного%20job.md) — добуток, `include` і `exclude`, динамічна matrix, sharding.
- **Готові actions та їх версії** (2026-12-30): [13 Готові actions та їх версії.md](computer-science/programming/git/github-actions/13%20Готові%20actions%20та%20їх%20версії.md) — тег чи хеш, lockfile, Dependabot, `checkout` зсередини.
- **Кеш залежностей у CI** (2026-12-30): [14 Кеш залежностей у CI.md](computer-science/programming/git/github-actions/14%20Кеш%20залежностей%20у%20CI.md) — ключі й префікси, видимість за гілками, отруєння кешу.
- **Артефакти workflow** (2026-12-30): [15 Артефакти workflow.md](computer-science/programming/git/github-actions/15%20Артефакти%20workflow.md) — передавання файлів, збір з matrix, одна збірка для всіх середовищ.
- **Concurrency — черги й скасування** (2026-12-30): [16 Concurrency — черги й скасування.md](computer-science/programming/git/github-actions/16%20Concurrency%20—%20черги%20й%20скасування.md) — групи, скасування для CI, черга для deploy.
- **CI для проєкту на Node** (2026-12-30): [17 CI для проєкту на Node.md](computer-science/programming/git/github-actions/17%20CI%20для%20проєкту%20на%20Node.md) — повний CI, `npm ci`, покриття, smoke-тест, merge queue.
- **Контейнери й сервіси в jobs** (2026-12-30): [18 Контейнери й сервіси в jobs.md](computer-science/programming/git/github-actions/18%20Контейнери%20й%20сервіси%20в%20jobs.md) — сервіси, health check, `localhost` чи ім'я, Compose.
- **Docker-образи в GitHub Actions** (2026-12-30): [19 Docker-образи в GitHub Actions.md](computer-science/programming/git/github-actions/19%20Docker-образи%20в%20GitHub%20Actions.md) — Buildx, теги й digest, кеш шарів, дві архітектури.
- **Секрети в GitHub Actions** (2026-12-30): [20 Секрети в GitHub Actions.md](computer-science/programming/git/github-actions/20%20Секрети%20в%20GitHub%20Actions.md) — рівні секретів, межі маскування, дії після витоку.
- **GITHUB_TOKEN і permissions** (2026-12-30): [21 GITHUB_TOKEN і permissions.md](computer-science/programming/git/github-actions/21%20GITHUB_TOKEN%20і%20permissions.md) — `permissions`, обмеження токена, GitHub App чи PAT.
- **Безпека workflow** (2026-12-30): [22 Безпека workflow.md](computer-science/programming/git/github-actions/22%20Безпека%20workflow.md) — модель загроз, ін'єкції, поділ прав на два workflow, `zizmor`.
- **OIDC — вхід у хмару без ключів** (2026-12-30): [23 OIDC — вхід у хмару без ключів.md](computer-science/programming/git/github-actions/23%20OIDC%20—%20вхід%20у%20хмару%20без%20ключів.md) — обмін токена, `sub`, політики AWS, Google Cloud.
- **Environments і розгортання** (2026-12-30): [24 Environments і розгортання.md](computer-science/programming/git/github-actions/24%20Environments%20і%20розгортання.md) — правила environment, стратегії, міграції, перевірка версії, відкат.
- **Релізи й публікація пакетів** (2026-12-30): [25 Релізи й публікація пакетів.md](computer-science/programming/git/github-actions/25%20Релізи%20й%20публікація%20пакетів.md) — реліз за тегом, npm без токена, версія з комітів, attestation.
- **Перевикористання workflow** (2026-12-30): [26 Перевикористання workflow.md](computer-science/programming/git/github-actions/26%20Перевикористання%20workflow.md) — reusable workflow чи composite action, секрети, версії.
- **Власні actions** (2026-12-30): [27 Власні actions.md](computer-science/programming/git/github-actions/27%20Власні%20actions.md) — composite, JavaScript і Docker actions без бібліотек, публікація.
- **Self-hosted runners** (2026-12-30): [28 Self-hosted runners.md](computer-science/programming/git/github-actions/28%20Self-hosted%20runners.md) — мітки й групи, ізоляція, ефемерні runners, ARC.
- **Налагодження workflow** (2026-12-30): [29 Налагодження workflow.md](computer-science/programming/git/github-actions/29%20Налагодження%20workflow.md) — дерево пошуку, журнали, словник помилок, нестабільні запуски.
- **Швидкість, вартість і монорепозиторії** (2026-12-30): [30 Швидкість, вартість і монорепозиторії.md](computer-science/programming/git/github-actions/30%20Швидкість,%20вартість%20і%20монорепозиторії.md) — критичний шлях, рахунок, граф залежностей пакетів.
- **Автоматизація репозиторію** (2026-12-30): [31 Автоматизація репозиторію.md](computer-science/programming/git/github-actions/31%20Автоматизація%20репозиторію.md) — `gh`, мітки, команди в коментарях, розклад, сповіщення, Pages.
- **Повний конвеєр від коміту до продакшну** (2026-12-30): [32 Повний конвеєр від коміту до продакшну.md](computer-science/programming/git/github-actions/32%20Повний%20конвеєр%20від%20коміту%20до%20продакшну.md) — п'ять файлів від PR до продакшну й відкату.
- **Співбесіда з GitHub Actions** (2026-12-30): [33 Співбесіда з GitHub Actions.md](computer-science/programming/git/github-actions/33%20Співбесіда%20з%20GitHub%20Actions.md) — питання за рівнями, системні запитання, структура відповіді.
- **Практикум з GitHub Actions** (2026-12-30): [34 Практикум з GitHub Actions.md](computer-science/programming/git/github-actions/34%20Практикум%20з%20GitHub%20Actions.md) — десять завдань, вісім поломок, розбір аварії.

### Vim

- **Статус:** шпаргалка і практика (2026-12-12).
- **Де:** [computer-science/programming/vim](computer-science/programming/vim/Vim%20—%20зміст.md) — шпаргалка, перенесена з Obsidian і доповнена, та 10 модулів вправ (149 задач, кожен розв'язок перевірено в Neovim 0.12) зі скриптами `check.py` і `reset.sh`.

- **Шпаргалка і план** (2026-12-12): [vim-cheatsheet.md](computer-science/programming/vim/vim-cheatsheet.md) — граматика оператор + об'єкт, рухи, текстові об'єкти, повтор, регістри, візуальний блок, пошук і заміна з регулярними виразами Vim, Ex-команди з діапазонами, макроси, LSP; план навчання на 6–8 тижнів.
- **Вправи** (2026-12-12): [practice](computer-science/programming/vim/practice/) — рух, текстові об'єкти, вставка, повтор крапкою, блоки, заміна, регістри, макроси, Ex-команди, рефакторинг; простий текст і код JS/Python.

### Термінал

- **Статус:** повністю покрито (2026-12-20).
- **Де:** [computer-science/programming/terminal](computer-science/programming/terminal/Термінал%20—%20зміст.md) — 12 нотаток і зміст; команди перевірено в zsh/bash на macOS, відмінності GNU і BSD позначено.

- **Термінал і оболонка — перші кроки** (2026-12-20): [01 Термінал і оболонка — перші кроки.md](computer-science/programming/terminal/01%20Термінал%20і%20оболонка%20—%20перші%20кроки.md) — термінал і оболонка, анатомія команди, довідка, клавіші, історія, коди завершення, лапки, GNU проти BSD.
- **Файлова система і навігація** (2026-12-20): [02 Файлова система і навігація.md](computer-science/programming/terminal/02%20Файлова%20система%20і%20навігація.md) — шляхи, `~ . ..`, `pwd`, `cd`, `ls`, приховані файли, FHS.
- **Файли і теки — створення, копіювання, переміщення** (2026-12-20): [03 Файли і теки — створення, копіювання, переміщення.md](computer-science/programming/terminal/03%20Файли%20і%20теки%20—%20створення,%20копіювання,%20переміщення.md) — `mkdir -p`, `touch`, `cp`, `mv`, `rm`, `rmdir`, `ln -s`, пастка риски, безпечне видалення.
- **Перегляд і редагування файлів** (2026-12-20): [04 Перегляд і редагування файлів.md](computer-science/programming/terminal/04%20Перегляд%20і%20редагування%20файлів.md) — `cat`, `less`, `head`, `tail -f`, `wc`, `diff`, `nano`, мінімум vim, `sed -i`, `sudo tee`.
- **Шаблони імен і пошук** (2026-12-20): [05 Шаблони імен і пошук.md](computer-science/programming/terminal/05%20Шаблони%20імен%20і%20пошук.md) — glob, `find` з умовами й діями, `xargs`, `grep`, регулярні вирази.
- **Потоки, перенаправлення і конвеєри** (2026-12-20): [06 Потоки, перенаправлення і конвеєри.md](computer-science/programming/terminal/06%20Потоки,%20перенаправлення%20і%20конвеєри.md) — stdin/stdout/stderr, `>` `>>` `2>&1`, конвеєри, `tee`, `xargs`, `$( )`, `<( )`, фільтри.
- **Права доступу, користувачі і sudo** (2026-12-20): [07 Права доступу, користувачі і sudo.md](computer-science/programming/terminal/07%20Права%20доступу,%20користувачі%20і%20sudo.md) — `rwx`, вісімкові права, `chmod`, `chown`, `umask`, особливі біти, користувачі, `sudo`.
- **Процеси і ресурси системи** (2026-12-20): [08 Процеси і ресурси системи.md](computer-science/programming/terminal/08%20Процеси%20і%20ресурси%20системи.md) — `ps`, `top`, сигнали, фон, `nohup`, systemd, `journalctl`, cron, load, пам'ять, диск.
- **Мережа, SSH і віддалене керування** (2026-12-20): [09 Мережа, SSH і віддалене керування.md](computer-science/programming/terminal/09%20Мережа,%20SSH%20і%20віддалене%20керування.md) — SSH, ключі, `~/.ssh/config`, `scp`, `rsync`, тунелі, tmux, порти, DNS, `curl`, `ufw`.
- **Пакети, архіви і середовище** (2026-12-20): [10 Пакети, архіви і середовище.md](computer-science/programming/terminal/10%20Пакети,%20архіви%20і%20середовище.md) — `apt`, `dnf`, `brew`, `tar`, `gzip`, `zip`, змінні, `PATH`, аліаси, `~/.bashrc`, скрипти.
- **Керування сервером — практичний сценарій** (2026-12-20): [11 Керування сервером — практичний сценарій.md](computer-science/programming/terminal/11%20Керування%20сервером%20—%20практичний%20сценарій.md) — VPS від першого входу: захист, nginx, HTTPS, служба, копії, діагностика.
- **curl — запити з термінала** (2026-12-30): [12 curl — запити з термінала.md](computer-science/programming/terminal/12%20curl%20—%20запити%20з%20термінала.md) — анатомія команди, `-v`, адреси й шаблони, методи й тіло, JSON і форми, перенаправлення, вхід і секрети, cookies, TLS, коди виходу, тайм-аути й повтори, `-w`, завантаження, `--resolve`, проксі, `~/.curlrc`, скрипти, локальний сервер для вправ.

### Bash

- **Статус:** повністю покрито (2026-12-20).
- **Де:** [computer-science/programming/bash](computer-science/programming/bash/Bash%20—%20зміст.md) — 15 нотаток і зміст; стара нотатка `Bash.md` замінена ними і серією «Термінал». Приклади перевірено в bash 3.2 на macOS; можливості bash 4+ позначено версією.

- **Bash — оболонка і мова** (2026-12-20): [01 Bash — оболонка і мова.md](computer-science/programming/bash/01%20Bash%20—%20оболонка%20і%20мова.md) — bash проти термінала, sh і zsh, версії, обробка рядка, порядок пошуку команд, коди завершення, `PIPESTATUS`, способи запуску, shebang.
- **Лапки й екранування** (2026-12-20): [02 Лапки й екранування.md](computer-science/programming/bash/02%20Лапки%20й%20екранування.md) — `\`, `'…'`, `"…"`, `$'…'`, розбиття на слова, `"$@"` проти `"$*"`, `printf '%q'`, команда в масиві.
- **Змінні й розширення параметрів** (2026-12-20): [03 Змінні й розширення параметрів.md](computer-science/programming/bash/03%20Змінні%20й%20розширення%20параметрів.md) — видимість, `export`, `declare`, `${x:-}`, `${x:?}`, `#` `##` `%` `%%`, заміна, підрядки, регістр, непряме звертання.
- **Розширення, розбиття на слова і шаблони** (2026-12-20): [04 Розширення, розбиття на слова і шаблони.md](computer-science/programming/bash/04%20Розширення,%20розбиття%20на%20слова%20і%20шаблони.md) — порядок розширень, фігурні дужки, тильда, `$( )`, `<( )`, `IFS`, glob, `nullglob`, `extglob`, `globstar`.
- **Арифметика** (2026-12-20): [05 Арифметика.md](computer-science/programming/bash/05%20Арифметика.md) — `$(( ))`, `(( ))`, оператори, ділення й остача, основи числення, пастка `08`, `RANDOM`, `bc`, `awk`.
- **Умови й коди завершення** (2026-12-20): [06 Умови й коди завершення.md](computer-science/programming/bash/06%20Умови%20й%20коди%20завершення.md) — `if`, `&&`, `||`, `[ ]` проти `[[ ]]`, перевірки файлів і рядків, `=~`, `BASH_REMATCH`, `case`.
- **Цикли** (2026-12-20): [07 Цикли.md](computer-science/programming/bash/07%20Цикли.md) — `for`, C-стиль, `while`, `until`, `break N`, `IFS= read -r`, підоболонка після `|`, stdin у циклі, `select`.
- **Функції** (2026-12-20): [08 Функції.md](computer-science/programming/bash/08%20Функції.md) — аргументи, `local`, динамічна видимість, повернення результату, рекурсія, `FUNCNAME`, бібліотеки, `main "$@"`.
- **Масиви** (2026-12-20): [09 Масиви.md](computer-science/programming/bash/09%20Масиви.md) — індексні й асоціативні масиви, `"${a[@]}"`, дірки, зрізи, `read -a`, `mapfile`, масив як команда.
- **Введення і виведення в скриптах** (2026-12-20): [10 Введення і виведення в скриптах.md](computer-science/programming/bash/10%20Введення%20і%20виведення%20в%20скриптах.md) — `read` з опціями, `printf`, here-документи, `exec`, власні дескриптори, порядок перенаправлень, кольори.
- **Аргументи і каркас скрипта** (2026-12-20): [11 Аргументи і каркас скрипта.md](computer-science/programming/bash/11%20Аргументи%20і%20каркас%20скрипта.md) — `shift`, `getopts`, довгі опції, usage, коди завершення, `set -euo pipefail` з пастками, повний шаблон скрипта.
- **Підоболонки, фонові задачі і сигнали** (2026-12-20): [12 Підоболонки, фонові задачі і сигнали.md](computer-science/programming/bash/12%20Підоболонки,%20фонові%20задачі%20і%20сигнали.md) — підоболонки, `&`, `wait`, паралельність, сигнали, `trap EXIT/INT/TERM/ERR`, `flock`, `timeout`, `nohup`.
- **sed і awk у скриптах** (2026-12-20): [13 sed і awk у скриптах.md](computer-science/programming/bash/13%20sed%20і%20awk%20у%20скриптах.md) — адреси й команди `sed`, `-i` на GNU і BSD, поля і масиви `awk`, передача змінних, рецепти для логів і CSV.
- **Налагодження, переносимість і стиль** (2026-12-20): [14 Налагодження, переносимість і стиль.md](computer-science/programming/bash/14%20Налагодження,%20переносимість%20і%20стиль.md) — `bash -n`, `set -x`, `PS4`, ShellCheck, POSIX sh, версії bash, GNU проти BSD, CRLF, швидкодія, безпека.
- **Практичні скрипти** (2026-12-20): [15 Практичні скрипти.md](computer-science/programming/bash/15%20Практичні%20скрипти.md) — резервні копії з ротацією, перевірка дисків і сервісу, сухий запуск, релізи з відкатом, паралельний ssh, звіт за логом, cron і systemd timer.

### Docker

- **Статус:** повністю покрито (2026-12-29).
- **Де:** [computer-science/programming/docker](computer-science/programming/docker/Docker%20—%20зміст.md) — 28 нотаток і зміст. Наскрізна тема: імперативне керування з консолі проти декларативного через YAML.

- **Що таке контейнер і Docker** (2026-12-29): [01 Що таке контейнер і Docker.md](computer-science/programming/docker/01%20Що%20таке%20контейнер%20і%20Docker.md) — Контейнер, образ, реєстр; відмінність від віртуальної машини; клієнт, демон, containerd, runc; перші запуски.
- **Імперативний і декларативний підходи** (2026-12-29): [02 Імперативний і декларативний підходи.md](computer-science/programming/docker/02%20Імперативний%20і%20декларативний%20підходи.md) — Дія проти бажаного стану; ідемпотентність, узгодження, дрейф; `docker run` проти `compose.yaml`.
- **Життєвий цикл контейнера** (2026-12-29): [03 Життєвий цикл контейнера.md](computer-science/programming/docker/03%20Життєвий%20цикл%20контейнера.md) — Стани, коди завершення, `stop` і `kill`, політики перезапуску.
- **Керування контейнерами з консолі** (2026-12-29): [04 Керування контейнерами з консолі.md](computer-science/programming/docker/04%20Керування%20контейнерами%20з%20консолі.md) — `run` з усіма важливими прапорцями, `exec`, `cp`, `inspect`, фільтри, формати, прибирання.
- **Образи, шари і теги** (2026-12-29): [05 Образи, шари і теги.md](computer-science/programming/docker/05%20Образи,%20шари%20і%20теги.md) — Шари, маніфест, теги й дайджести, розмір.
- **Dockerfile — інструкції** (2026-12-29): [06 Dockerfile — інструкції.md](computer-science/programming/docker/06%20Dockerfile%20—%20інструкції.md) — Кожна інструкція Dockerfile, контекст, `.dockerignore`.
- **CMD, ENTRYPOINT і сигнали** (2026-12-29): [07 CMD, ENTRYPOINT і сигнали.md](computer-science/programming/docker/07%20CMD,%20ENTRYPOINT%20і%20сигнали.md) — `CMD` і `ENTRYPOINT`, форма масиву й рядкова, PID 1, сигнали, `--init`.
- **Кеш збирання і BuildKit** (2026-12-29): [08 Кеш збирання і BuildKit.md](computer-science/programming/docker/08%20Кеш%20збирання%20і%20BuildKit.md) — Правила кешу, BuildKit, кешові монтування, секрети збирання.
- **Багатоетапні збірки і малі образи** (2026-12-29): [09 Багатоетапні збірки і малі образи.md](computer-science/programming/docker/09%20Багатоетапні%20збірки%20і%20малі%20образи.md) — Етапи, Alpine, slim, distroless, scratch.
- **Томи і збереження даних** (2026-12-29): [10 Томи і збереження даних.md](computer-science/programming/docker/10%20Томи%20і%20збереження%20даних.md) — Томи, bind mount, tmpfs, права, резервні копії.
- **Мережі Docker** (2026-12-29): [11 Мережі Docker.md](computer-science/programming/docker/11%20Мережі%20Docker.md) — bridge, host, none, DNS, публікація портів, фаєрвол.
- **Конфігурація, змінні оточення і секрети** (2026-12-29): [12 Конфігурація, змінні оточення і секрети.md](computer-science/programming/docker/12%20Конфігурація,%20змінні%20оточення%20і%20секрети.md) — Змінні, файли, пріоритети, секрети.
- **YAML для Docker** (2026-12-29): [13 YAML для Docker.md](computer-science/programming/docker/13%20YAML%20для%20Docker.md) — YAML: типи, пастки, багаторядкові рядки, анкери.
- **Docker Compose — основи** (2026-12-29): [14 Docker Compose — основи.md](computer-science/programming/docker/14%20Docker%20Compose%20—%20основи.md) — `compose.yaml`: сервіси, мережі, томи, залежності, щоденні команди.
- **Docker Compose — поглиблено** (2026-12-29): [15 Docker Compose — поглиблено.md](computer-science/programming/docker/15%20Docker%20Compose%20—%20поглиблено.md) — Кілька файлів, профілі, `watch`, `extends`, `include`, масштабування.
- **Один застосунок двома способами** (2026-12-29): [16 Один застосунок двома способами.md](computer-science/programming/docker/16%20Один%20застосунок%20двома%20способами.md) — Той самий застосунок командами й через YAML, крок за кроком.
- **Контейнер зсередини** (2026-12-29): [17 Контейнер зсередини.md](computer-science/programming/docker/17%20Контейнер%20зсередини.md) — Простори імен, cgroups, overlay, capabilities; контейнер власноруч.
- **Ресурси і продуктивність** (2026-12-29): [18 Ресурси і продуктивність.md](computer-science/programming/docker/18%20Ресурси%20і%20продуктивність.md) — Ліміти пам'яті й процесора, OOM, вимірювання.
- **Журнали, перевірки стану і налагодження** (2026-12-29): [19 Журнали, перевірки стану і налагодження.md](computer-science/programming/docker/19%20Журнали,%20перевірки%20стану%20і%20налагодження.md) — Журнали, healthcheck, метод пошуку причини, образи без оболонки.
- **Безпека контейнерів** (2026-12-29): [20 Безпека контейнерів.md](computer-science/programming/docker/20%20Безпека%20контейнерів.md) — Втечі, не root, capabilities, seccomp, ланцюг постачання.
- **Реєстри, теги і мультиплатформні образи** (2026-12-29): [21 Реєстри, теги і мультиплатформні образи.md](computer-science/programming/docker/21%20Реєстри,%20теги%20і%20мультиплатформні%20образи.md) — Реєстри, стратегія тегів, кілька платформ.
- **Образи для Node.js, Python, Go і Java** (2026-12-29): [22 Образи для Node.js, Python, Go і Java.md](computer-science/programming/docker/22%20Образи%20для%20Node.js,%20Python,%20Go%20і%20Java.md) — Готові Dockerfile для чотирьох мов.
- **Docker у розробці і CI** (2026-12-29): [23 Docker у розробці і CI.md](computer-science/programming/docker/23%20Docker%20у%20розробці%20і%20CI.md) — Гаряче перезавантаження, Dev Containers, Testcontainers, конвеєр.
- **Docker у продакшні** (2026-12-29): [24 Docker у продакшні.md](computer-science/programming/docker/24%20Docker%20у%20продакшні.md) — Один сервер, оновлення без простою, міграції, відкат, копії.
- **Docker Swarm** (2026-12-29): [25 Docker Swarm.md](computer-science/programming/docker/25%20Docker%20Swarm.md) — Кластер, `service` і `stack`, overlay, секрети, менеджери.
- **Kubernetes після Docker** (2026-12-29): [26 Kubernetes після Docker.md](computer-science/programming/docker/26%20Kubernetes%20після%20Docker.md) — Pod, Deployment, Service; `create` проти `apply`; проби.
- **Співбесіда з Docker** (2026-12-29): [27 Співбесіда з Docker.md](computer-science/programming/docker/27%20Співбесіда%20з%20Docker.md) — 142 питання з відповідями, від початкових до старших.
- **Практикум з Docker** (2026-12-29): [28 Практикум з Docker.md](computer-science/programming/docker/28%20Практикум%20з%20Docker.md) — Дванадцять поломок з розбором і три проєкти.

### Kubernetes

- **Статус:** повністю покрито (2026-12-29).
- **Де:** [computer-science/programming/kubernetes](computer-science/programming/kubernetes/Kubernetes%20—%20зміст.md) — 31 нотатка і зміст. Наскрізна тема: бажаний стан і цикл узгодження, команди `kubectl` поруч із YAML-маніфестами.

- **Що таке Kubernetes** (2026-12-29): [01 Що таке Kubernetes.md](computer-science/programming/kubernetes/01%20Що%20таке%20Kubernetes.md) — Задачі, які він розв'язує, і коли він зайвий.
- **Архітектура кластера** (2026-12-29): [02 Архітектура кластера.md](computer-science/programming/kubernetes/02%20Архітектура%20кластера.md) — API-сервер, etcd, планувальник, kubelet, шлях запиту.
- **Імперативний і декларативний підходи в Kubernetes** (2026-12-29): [03 Імперативний і декларативний підходи в Kubernetes.md](computer-science/programming/kubernetes/03%20Імперативний%20і%20декларативний%20підходи%20в%20Kubernetes.md) — Команди проти файлів, `apply`, server-side apply, drift.
- **kubectl — щоденна робота** (2026-12-29): [04 kubectl — щоденна робота.md](computer-science/programming/kubernetes/04%20kubectl%20—%20щоденна%20робота.md) — Контексти, `get`, `describe`, `logs`, JSONPath, швидкі прийоми.
- **Маніфести, мітки і простори імен** (2026-12-29): [05 Маніфести, мітки і простори імен.md](computer-science/programming/kubernetes/05%20Маніфести,%20мітки%20і%20простори%20імен.md) — Будова маніфесту, мітки, селектори, простори імен.
- **Pod зсередини** (2026-12-29): [06 Pod зсередини.md](computer-science/programming/kubernetes/06%20Pod%20зсередини.md) — Pod, init-контейнери, sidecar, фази, перезапуски.
- **Deployment і ReplicaSet** (2026-12-29): [07 Deployment і ReplicaSet.md](computer-science/programming/kubernetes/07%20Deployment%20і%20ReplicaSet.md) — Deployment, ReplicaSet, оновлення й відкат.
- **Проби і охайне завершення** (2026-12-29): [08 Проби і охайне завершення.md](computer-science/programming/kubernetes/08%20Проби%20і%20охайне%20завершення.md) — Startup, readiness, liveness, SIGTERM, `preStop`.
- **ConfigMap і Secret** (2026-12-29): [09 ConfigMap і Secret.md](computer-science/programming/kubernetes/09%20ConfigMap%20і%20Secret.md) — Конфігурація, секрети, оновлення без перезбирання.
- **Service і DNS у кластері** (2026-12-29): [10 Service і DNS у кластері.md](computer-science/programming/kubernetes/10%20Service%20і%20DNS%20у%20кластері.md) — Service, EndpointSlice, DNS, балансування.
- **Ingress і Gateway API** (2026-12-29): [11 Ingress і Gateway API.md](computer-science/programming/kubernetes/11%20Ingress%20і%20Gateway%20API.md) — Вхід іззовні: домени, шляхи, TLS, ваги.
- **Мережева модель і NetworkPolicy** (2026-12-29): [12 Мережева модель і NetworkPolicy.md](computer-science/programming/kubernetes/12%20Мережева%20модель%20і%20NetworkPolicy.md) — CNI, модель мережі, правила доступу між Pod.
- **Томи, PV, PVC і StorageClass** (2026-12-29): [13 Томи, PV, PVC і StorageClass.md](computer-science/programming/kubernetes/13%20Томи,%20PV,%20PVC%20і%20StorageClass.md) — Томи, PV, PVC, StorageClass, знімки.
- **StatefulSet і бази в кластері** (2026-12-29): [14 StatefulSet і бази в кластері.md](computer-science/programming/kubernetes/14%20StatefulSet%20і%20бази%20в%20кластері.md) — StatefulSet, сталі назви, бази в кластері.
- **DaemonSet, Job і CronJob** (2026-12-29): [15 DaemonSet, Job і CronJob.md](computer-science/programming/kubernetes/15%20DaemonSet,%20Job%20і%20CronJob.md) — Агенти на вузлах, завдання, розклад.
- **Ресурси, QoS і квоти** (2026-12-29): [16 Ресурси, QoS і квоти.md](computer-science/programming/kubernetes/16%20Ресурси,%20QoS%20і%20квоти.md) — `requests`, `limits`, QoS, OOM, квоти.
- **Планування Pod** (2026-12-29): [17 Планування Pod.md](computer-science/programming/kubernetes/17%20Планування%20Pod.md) — Affinity, taints, розкидання, пріоритети.
- **Автомасштабування** (2026-12-29): [18 Автомасштабування.md](computer-science/programming/kubernetes/18%20Автомасштабування.md) — HPA, VPA, KEDA, вузли.
- **RBAC і службові акаунти** (2026-12-29): [19 RBAC і службові акаунти.md](computer-science/programming/kubernetes/19%20RBAC%20і%20службові%20акаунти.md) — Ролі, прив'язки, службові акаунти, токени.
- **Безпека Pod і кластера** (2026-12-29): [20 Безпека Pod і кластера.md](computer-science/programming/kubernetes/20%20Безпека%20Pod%20і%20кластера.md) — SecurityContext, Pod Security, політики допуску.
- **Kustomize** (2026-12-29): [21 Kustomize.md](computer-science/programming/kubernetes/21%20Kustomize.md) — Base й overlays, генератори, patches.
- **Helm** (2026-12-29): [22 Helm.md](computer-science/programming/kubernetes/22%20Helm.md) — Charts, шаблони, release, hooks.
- **GitOps і Argo CD** (2026-12-29): [23 GitOps і Argo CD.md](computer-science/programming/kubernetes/23%20GitOps%20і%20Argo%20CD.md) — Git як джерело істини, Argo CD, Flux.
- **CRD, контролери й оператори** (2026-12-29): [24 CRD, контролери й оператори.md](computer-science/programming/kubernetes/24%20CRD,%20контролери%20й%20оператори.md) — Власний вид об'єкта й контролер для нього.
- **Спостережуваність** (2026-12-29): [25 Спостережуваність.md](computer-science/programming/kubernetes/25%20Спостережуваність.md) — Метрики, журнали, трасування, сповіщення, SLO.
- **Налагодження в Kubernetes** (2026-12-29): [26 Налагодження в Kubernetes.md](computer-science/programming/kubernetes/26%20Налагодження%20в%20Kubernetes.md) — Шлях пошуку несправності, `kubectl debug`.
- **Стратегії розгортання** (2026-12-29): [27 Стратегії розгортання.md](computer-science/programming/kubernetes/27%20Стратегії%20розгортання.md) — Rolling, blue-green, canary, shadow, зміни схеми бази.
- **Експлуатація кластера** (2026-12-29): [28 Експлуатація кластера.md](computer-science/programming/kubernetes/28%20Експлуатація%20кластера.md) — Оновлення, `drain`, PDB, копія etcd, вартість.
- **Від Docker Compose до Kubernetes** (2026-12-29): [29 Від Docker Compose до Kubernetes.md](computer-science/programming/kubernetes/29%20Від%20Docker%20Compose%20до%20Kubernetes.md) — Повний проєкт: Compose → Kubernetes.
- **Співбесіда з Kubernetes** (2026-12-29): [30 Співбесіда з Kubernetes.md](computer-science/programming/kubernetes/30%20Співбесіда%20з%20Kubernetes.md) — 120 питань із відповідями, схеми, термінал.
- **Практикум з Kubernetes** (2026-12-29): [31 Практикум з Kubernetes.md](computer-science/programming/kubernetes/31%20Практикум%20з%20Kubernetes.md) — Десять зламаних застосунків і завдання на час.

### Nginx

- **Статус:** повністю покрито (2026-12-29).
- **Де:** [computer-science/programming/nginx](computer-science/programming/nginx/Nginx%20—%20зміст.md) — 31 нотатка і зміст. Наскрізна тема: шлях одного запиту від браузера до застосунку й назад, поруч із повною конфігурацією справжнього сайту.

- **Що таке nginx** (2026-12-29): [01 Що таке nginx.md](computer-science/programming/nginx/01%20Що%20таке%20nginx.md) — Вебсервер, проксі, події проти потоків, встановлення, перша сторінка.
- **Структура конфігурації nginx** (2026-12-29): [02 Структура конфігурації nginx.md](computer-science/programming/nginx/02%20Структура%20конфігурації%20nginx.md) — Директиви, контексти, успадкування, `include`, порядок файлів.
- **Процеси й сигнали nginx** (2026-12-29): [03 Процеси й сигнали nginx.md](computer-science/programming/nginx/03%20Процеси%20й%20сигнали%20nginx.md) — Головний і робочі процеси, `reload`, сигнали, оновлення без простою.
- **Віртуальні хости в nginx** (2026-12-29): [04 Віртуальні хости в nginx.md](computer-science/programming/nginx/04%20Віртуальні%20хости%20в%20nginx.md) — Кілька сайтів на одному сервері, вибір `server`, `default_server`.
- **Location — вибір блоку** (2026-12-29): [05 Location — вибір блоку.md](computer-science/programming/nginx/05%20Location%20—%20вибір%20блоку.md) — Префікси, вирази, `=`, `^~`, алгоритм вибору.
- **Статичні файли в nginx** (2026-12-29): [06 Статичні файли в nginx.md](computer-science/programming/nginx/06%20Статичні%20файли%20в%20nginx.md) — `root`, `alias`, `try_files`, SPA, права.
- **Return, rewrite та if у nginx** (2026-12-29): [07 Return, rewrite та if у nginx.md](computer-science/programming/nginx/07%20Return,%20rewrite%20та%20if%20у%20nginx.md) — Перенаправлення, `rewrite`, пастки `if`.
- **Змінні, map і geo в nginx** (2026-12-29): [08 Змінні, map і geo в nginx.md](computer-science/programming/nginx/08%20Змінні,%20map%20і%20geo%20в%20nginx.md) — Змінні, таблиці `map`, `geo`, `split_clients`.
- **Зворотний проксі в nginx** (2026-12-29): [09 Зворотний проксі в nginx.md](computer-science/programming/nginx/09%20Зворотний%20проксі%20в%20nginx.md) — `proxy_pass` і риска, заголовки, адреса клієнта.
- **Буфери, тайм-аути й великі запити** (2026-12-29): [10 Буфери, тайм-аути й великі запити.md](computer-science/programming/nginx/10%20Буфери,%20тайм-аути%20й%20великі%20запити.md) — Буферизація, тайм-аути, завантаження файлів.
- **WebSocket, SSE і gRPC через nginx** (2026-12-29): [11 WebSocket, SSE і gRPC через nginx.md](computer-science/programming/nginx/11%20WebSocket,%20SSE%20і%20gRPC%20через%20nginx.md) — WebSocket, події з сервера, gRPC.
- **Балансування навантаження в nginx** (2026-12-29): [12 Балансування навантаження в nginx.md](computer-science/programming/nginx/12%20Балансування%20навантаження%20в%20nginx.md) — Методи, збої, повтори, липкі сесії, DNS.
- **PHP, Python і Node за nginx** (2026-12-29): [13 PHP, Python і Node за nginx.md](computer-science/programming/nginx/13%20PHP,%20Python%20і%20Node%20за%20nginx.md) — PHP-FPM, Gunicorn, Node, systemd, сокети.
- **Кеш браузера й nginx** (2026-12-29): [14 Кеш браузера й nginx.md](computer-science/programming/nginx/14%20Кеш%20браузера%20й%20nginx.md) — `Cache-Control`, `ETag`, файли з хешем.
- **Кешування в nginx** (2026-12-29): [15 Кешування в nginx.md](computer-science/programming/nginx/15%20Кешування%20в%20nginx.md) — `proxy_cache`, ключ, мікрокеш, застарілі відповіді.
- **Стиснення в nginx** (2026-12-29): [16 Стиснення в nginx.md](computer-science/programming/nginx/16%20Стиснення%20в%20nginx.md) — Gzip, brotli, стиснення наперед.
- **HTTPS і TLS у nginx** (2026-12-29): [17 HTTPS і TLS у nginx.md](computer-science/programming/nginx/17%20HTTPS%20і%20TLS%20у%20nginx.md) — Сертифікати, ланцюг, протоколи, HSTS, mTLS.
- **Let's Encrypt і автоматичні сертифікати** (2026-12-29): [18 Let's Encrypt і автоматичні сертифікати.md](computer-science/programming/nginx/18%20Let's%20Encrypt%20і%20автоматичні%20сертифікати.md) — ACME, certbot, модуль nginx, поновлення.
- **HTTP2 і HTTP3 у nginx** (2026-12-29): [19 HTTP2 і HTTP3 у nginx.md](computer-science/programming/nginx/19%20HTTP2%20і%20HTTP3%20у%20nginx.md) — Мультиплексування, QUIC, `Alt-Svc`, Early Hints.
- **Журнали nginx** (2026-12-29): [20 Журнали nginx.md](computer-science/programming/nginx/20%20Журнали%20nginx.md) — Формат JSON, аналіз, ротація, метрики.
- **Обмеження запитів у nginx** (2026-12-29): [21 Обмеження запитів у nginx.md](computer-science/programming/nginx/21%20Обмеження%20запитів%20у%20nginx.md) — `limit_req`, `burst`, `limit_conn`, 429.
- **Безпека nginx** (2026-12-29): [22 Безпека nginx.md](computer-science/programming/nginx/22%20Безпека%20nginx.md) — Типові дірки, заголовки, `realip`, CORS.
- **Автентифікація в nginx** (2026-12-29): [23 Автентифікація в nginx.md](computer-science/programming/nginx/23%20Автентифікація%20в%20nginx.md) — Basic, `auth_request`, підписані посилання.
- **Продуктивність nginx** (2026-12-29): [24 Продуктивність nginx.md](computer-science/programming/nginx/24%20Продуктивність%20nginx.md) — Вимірювання, з'єднання, диск, межі.
- **TCP та UDP через nginx** (2026-12-29): [25 TCP та UDP через nginx.md](computer-science/programming/nginx/25%20TCP%20та%20UDP%20через%20nginx.md) — Модуль `stream`, SNI, PROXY protocol.
- **njs — JavaScript у nginx** (2026-12-29): [26 njs — JavaScript у nginx.md](computer-science/programming/nginx/26%20njs%20—%20JavaScript%20у%20nginx.md) — Обробники, JWT, спільний стан.
- **Nginx у Docker і Kubernetes** (2026-12-29): [27 Nginx у Docker і Kubernetes.md](computer-science/programming/nginx/27%20Nginx%20у%20Docker%20і%20Kubernetes.md) — Образ, шаблони, Compose, ConfigMap.
- **Налагодження nginx** (2026-12-29): [28 Налагодження nginx.md](computer-science/programming/nginx/28%20Налагодження%20nginx.md) — Маршрут пошуку, коди, повідомлення журналу.
- **Повна конфігурація сайту** (2026-12-29): [29 Повна конфігурація сайту.md](computer-science/programming/nginx/29%20Повна%20конфігурація%20сайту.md) — Готовий сервер для SPA з API і його перевірка.
- **Співбесіда з nginx** (2026-12-29): [30 Співбесіда з nginx.md](computer-science/programming/nginx/30%20Співбесіда%20з%20nginx.md) — 92 питання з відповідями й завдання біля дошки.
- **Практикум з nginx** (2026-12-29): [31 Практикум з nginx.md](computer-science/programming/nginx/31%20Практикум%20з%20nginx.md) — Дванадцять поломок з розбором і три проєкти.

### Vitest

- **Статус:** повністю покрито (2026-12-21).
- **Де:** [computer-science/programming/testing/vitest](computer-science/programming/testing/vitest/Vitest%20—%20зміст.md) — 19 нотаток і зміст; стара нотатка `vitest.md` замінена ними. Усі приклади й відповіді отримано запусками Vitest 5.1 на Node 24.

- **Тестування і Vitest** (2026-12-21): [01 Тестування і Vitest.md](computer-science/programming/testing/vitest/01%20Тестування%20і%20Vitest.md) — анатомія тесту, види тестів, добрий тест, роль раннера, будова Vitest (Vite, воркери, ізоляція), порівняння з Jest, перший тест.
- **Встановлення, запуск і CLI** (2026-12-21): [02 Встановлення, запуск і CLI.md](computer-science/programming/testing/vitest/02%20Встановлення,%20запуск%20і%20CLI.md) — встановлення, пошук тестів і конфігу, команди, фільтри за файлом, назвою, рядком і тегами, репортери, watch, UI, коди виходу.
- **Структура тестів** (2026-12-21): [03 Структура тестів.md](computer-science/programming/testing/vitest/03%20Структура%20тестів.md) — `test`, `describe`, модифікатори, `test.each` і `test.for`, опції, теги, `concurrent`, контекст тесту.
- **Базові перевірки** (2026-12-21): [04 Базові перевірки.md](computer-science/programming/testing/vitest/04%20Базові%20перевірки.md) — `expect`, `toBe`/`toEqual`/`toStrictEqual`, числа, рядки, масиви, об'єкти, `toThrow`, `assert`, читання різниці.
- **Асиметричні, м'які й власні перевірки** (2026-12-21): [05 Асиметричні, м'які й власні перевірки.md](computer-science/programming/testing/vitest/05%20Асиметричні,%20м'які%20й%20власні%20перевірки.md) — асиметричні matchers, `expect.soft`, `expect.poll`, `expect.assertions`, `expect.extend`, `addEqualityTesters`.
- **Хуки, життєвий цикл і фікстури** (2026-12-21): [06 Хуки, життєвий цикл і фікстури.md](computer-science/programming/testing/vitest/06%20Хуки,%20життєвий%20цикл%20і%20фікстури.md) — порядок хуків, прибирання, `aroundEach`, `onTestFinished`, `test.extend` з областями, `setupFiles`, `globalSetup`, `provide`/`inject`.
- **Асинхронний код** (2026-12-21): [07 Асинхронний код.md](computer-science/programming/testing/vitest/07%20Асинхронний%20код.md) — проміси, `resolves`/`rejects`, колбеки, події й потоки, тайм-аути, необроблені помилки, очікування умов, мікрозадачі.
- **Моки функцій** (2026-12-21): [08 Моки функцій.md](computer-science/programming/testing/vitest/08%20Моки%20функцій.md) — тестові двійники, `vi.fn`, поведінка, `vi.when`, очищення, `vi.spyOn`, моки класів, коли моки шкодять.
- **Моки модулів** (2026-12-21): [09 Моки модулів.md](computer-science/programming/testing/vitest/09%20Моки%20модулів.md) — `vi.mock` і підйом, фабрики, автомок, `__mocks__`, `vi.doMock`, `resetModules`, `importActual`, вбудовані модулі.
- **Глобальні об'єкти, змінні середовища і час** (2026-12-21): [10 Глобальні об'єкти, змінні середовища і час.md](computer-science/programming/testing/vitest/10%20Глобальні%20об'єкти,%20змінні%20середовища%20і%20час.md) — `vi.stubGlobal`, `vi.stubEnv`, фейкові таймери з промісами, системний час, випадковість, прибирання.
- **Знімки** (2026-12-21): [11 Знімки.md](computer-science/programming/testing/vitest/11%20Знімки.md) — життєвий цикл знімка, `.snap`, inline і файлові знімки, нестабільні значення, серіалізатори, доречність.
- **Тестування DOM** (2026-12-21): [12 Тестування DOM.md](computer-science/programming/testing/vitest/12%20Тестування%20DOM.md) — `jsdom` і `happy-dom`, запити Testing Library, `user-event`, асинхронний DOM, `jest-dom`, межі емуляції.
- **Тестування React-компонентів** (2026-12-21): [13 Тестування React-компонентів.md](computer-science/programming/testing/vitest/13%20Тестування%20React-компонентів.md) — `render`, асинхронні компоненти, провайдери, кастомні хуки, моки в компонентах, що тестувати.
- **HTTP, мережа і база даних** (2026-12-21): [14 HTTP, мережа і база даних.md](computer-science/programming/testing/vitest/14%20HTTP,%20мережа%20і%20база%20даних.md) — рівні підміни, ручний `fetch`, MSW 3 і `onUnhandledFrame`, сценарії збоїв, власний сервер у фікстурі, SQLite з транзакцією на тест.
- **Конфігурація, проєкти і продуктивність** (2026-12-21): [15 Конфігурація, проєкти і продуктивність.md](computer-science/programming/testing/vitest/15%20Конфігурація,%20проєкти%20і%20продуктивність.md) — `mergeConfig`, `configDefaults`, проєкти, пули й ізоляція, порядок і паралельність, продуктивність, бенчмарки, тести в коді, перехід з Jest.
- **Покриття коду** (2026-12-21): [16 Покриття коду.md](computer-science/programming/testing/vitest/16%20Покриття%20коду.md) — метрики, що потрапляє у звіт, пороги й `autoUpdate`, `v8 ignore`, звіти, `v8` проти `istanbul`, покриття змінених файлів і шардів.
- **Тестування типів** (2026-12-21): [17 Тестування типів.md](computer-science/programming/testing/vitest/17%20Тестування%20типів.md) — `expectTypeOf`, `assertType`, рівність і сумісність, `any`/`never`, функції й класи, `@ts-expect-error`, `--typecheck`.
- **Якість тестів, налагодження і CI** (2026-12-21): [18 Якість тестів, налагодження і CI.md](computer-science/programming/testing/vitest/18%20Якість%20тестів,%20налагодження%20і%20CI.md) — нестабільні й слабкі тести, `--repeats`, shuffle, `retry`, витоки, `--lastFailed`, CI, GitHub Actions, `--bail`, `--changed`, шардінг і `--merge-reports`.
- **Практика — тести для невеликого застосунку** (2026-12-21): [19 Практика — тести для невеликого застосунку.md](computer-science/programming/testing/vitest/19%20Практика%20—%20тести%20для%20невеликого%20застосунку.md) — трекер задач з тестами домену, SQLite, MSW, сервісу з підробками, HTTP-обробника і React-інтерфейсу; проєкти `unit`/`ui`/`types`, покриття, чекліст.

### Playwright

- **Статус:** повністю покрито (2026-12-22).
- **Де:** [computer-science/programming/testing/playwright](computer-science/programming/testing/playwright/Playwright%20—%20зміст.md) — 18 нотаток і зміст; стара нотатка `playwright.md` замінена ними. Усі приклади й відповіді отримано запусками Playwright 1.66 (Chromium) на Node 24.

- **E2E-тестування і Playwright** (2026-12-22): [01 E2E-тестування і Playwright.md](computer-science/programming/testing/playwright/01%20E2E-тестування%20і%20Playwright.md) — що перевіряє e2e-тест, будова Playwright (процес, браузер, контекст, сторінка), бібліотека і раннер, порівняння з Cypress і Selenium, перший тест.
- **Встановлення, запуск і CLI** (2026-12-22): [02 Встановлення, запуск і CLI.md](computer-science/programming/testing/playwright/02%20Встановлення,%20запуск%20і%20CLI.md) — встановлення пакета й браузерів, пошук конфігурації і тестів, фільтри, керування прогоном, репортери, `codegen` та інші команди, коди виходу.
- **Структура тестів і конфігурація** (2026-12-22): [03 Структура тестів і конфігурація.md](computer-science/programming/testing/playwright/03%20Структура%20тестів%20і%20конфігурація.md) — `test`, `describe`, хуки, анотації, теги, `test.step`, `testInfo`, конфігурація: `use`, проєкти, `webServer`, тайм-аути.
- **Локатори** (2026-12-22): [04 Локатори.md](computer-science/programming/testing/playwright/04%20Локатори.md) — дерево доступності і `getByRole`, вбудовані локатори, `filter`/`and`/`or`, списки, фрейми, тіньовий DOM, CSS і XPath, вибір локатора.
- **Дії** (2026-12-22): [05 Дії.md](computer-science/programming/testing/playwright/05%20Дії.md) — перевірки перед дією, клік, текстові поля, списки й чекбокси, файли, наведення і перетягування, клавіатура.
- **Перевірки** (2026-12-22): [06 Перевірки.md](computer-science/programming/testing/playwright/06%20Перевірки.md) — повторення web-first перевірок, перевірки локатора, сторінки й відповіді, `expect.soft`, `expect.poll`, `toPass`, власні перевірки.
- **Автоочікування, тайм-аути і нестабільність** (2026-12-22): [07 Автоочікування, тайм-аути і нестабільність.md](computer-science/programming/testing/playwright/07%20Автоочікування,%20тайм-аути%20і%20нестабільність.md) — що очікується автоматично, явні очікування, усі тайм-аути, `addLocatorHandler`, нестабільні тести і повтори.
- **Контексти, вкладки, фрейми і діалоги** (2026-12-22): [08 Контексти, вкладки, фрейми і діалоги.md](computer-science/programming/testing/playwright/08%20Контексти,%20вкладки,%20фрейми%20і%20діалоги.md) — браузер, контекст, сторінка, кілька користувачів, вкладки й спливні вікна, фрейми, діалоги, завантаження файлів.
- **Фікстури** (2026-12-22): [09 Фікстури.md](computer-science/programming/testing/playwright/09%20Фікстури.md) — вбудовані й власні фікстури, область робітника, автоматичні фікстури, фікстури-опції, перевизначення, `box`, `title`, `mergeTests`.
- **Page Object Model** (2026-12-22): [10 Page Object Model.md](computer-science/programming/testing/playwright/10%20Page%20Object%20Model.md) — що класти в об'єкт сторінки, де перевіряти, компоненти, об'єкти через фікстури, кроки у звіті, коли POM зайвий.
- **Мережа** (2026-12-22): [11 Мережа.md](computer-science/programming/testing/playwright/11%20Мережа.md) — спостереження за запитами, `page.route` з `fulfill`/`continue`/`fallback`/`abort`, область маршрутів, HAR, офлайн, WebSocket.
- **Автентифікація і стан** (2026-12-22): [12 Автентифікація і стан.md](computer-science/programming/testing/playwright/12%20Автентифікація%20і%20стан.md) — `storageState`, проєкт налаштування з `dependencies`, кілька ролей, вхід через API, акаунт на робітника, HTTP Basic, токени, `sessionStorage`.
- **API-тестування** (2026-12-22): [13 API-тестування.md](computer-science/programming/testing/playwright/13%20API-тестування.md) — фікстура `request`, опції запитів, відповідь і `toBeOK`, форма тіла, окремий контекст, CRUD кроками, API разом з інтерфейсом.
- **Візуальні перевірки і ARIA-знімки** (2026-12-22): [14 Візуальні перевірки і ARIA-знімки.md](computer-science/programming/testing/playwright/14%20Візуальні%20перевірки%20і%20ARIA-знімки.md) — `toHaveScreenshot`, еталони за платформами, допуски, маски, `stylePath`; ARIA-знімки, часткове зіставлення, генерація; `toMatchSnapshot`.
- **Емуляція і час** (2026-12-22): [15 Емуляція і час.md](computer-science/programming/testing/playwright/15%20Емуляція%20і%20час.md) — `devices`, вікно і сенсор, мова й часовий пояс, геолокація і дозволи, медіа, офлайн, `page.clock`: `pauseAt`, `runFor`, `fastForward`.
- **Налагодження і trace viewer** (2026-12-22): [16 Налагодження і trace viewer.md](computer-science/programming/testing/playwright/16%20Налагодження%20і%20trace%20viewer.md) — читання помилок, `error-context.md`, trace і його режими, скриншоти і відео, консоль і мережа в тесті, `--ui`, `--debug`, `DEBUG=pw:api`.
- **Паралельність, CI і звіти** (2026-12-22): [17 Паралельність, CI і звіти.md](computer-science/programming/testing/playwright/17%20Паралельність,%20CI%20і%20звіти.md) — робітники, `fullyParallel`, ізоляція, шардинг і `merge-reports`, репортери і власний репортер, теги, налаштування й прибирання, workflow CI.
- **Практика** (2026-12-22): [18 Практика.md](computer-science/programming/testing/playwright/18%20Практика.md) — набір тестів магазину: структура, конфігурація, вхід через API, об'єкти сторінок, фікстури з даними, тести збоїв; правила, антипатерни, чек-лист рев'ю.

### Firebase

- **Статус:** повністю покрито (2026-12-22).
- **Де:** [computer-science/databases/firebase](computer-science/databases/firebase/Firebase%20—%20зміст.md) — 16 нотаток і зміст; стара нотатка `firebase.md` замінена ними. Усі приклади й відповіді отримано запусками на Firebase Emulator Suite (firebase-tools 16) з JS SDK 13, Admin SDK 14 і firebase-functions 7 на Node 24.

- **Firebase як платформа** (2026-12-22): [01 Firebase як платформа.md](computer-science/databases/firebase/01%20Firebase%20як%20платформа.md) — BaaS і сервіси платформи, проєкт, застосунки й конфігурація, клієнтський і Admin SDK, `initializeApp`, тарифи Spark і Blaze, демо-проєкти, коли Firebase — добрий вибір.
- **Firebase CLI і Emulator Suite** (2026-12-22): [02 Firebase CLI і Emulator Suite.md](computer-science/databases/firebase/02%20Firebase%20CLI%20і%20Emulator%20Suite.md) — встановлення CLI, `firebase.json` і `.firebaserc`, `emulators:start` і `emulators:exec`, підключення SDK, імпорт і експорт даних, REST-ендпоінти емуляторів, емулятори в CI, деплой.
- **Authentication** (2026-12-22): [03 Authentication.md](computer-science/databases/firebase/03%20Authentication.md) — провайдери, сесія і `onAuthStateChanged`, ID- і refresh-токени, помилки й захист від перебору, підтвердження пошти й вхід посиланням, OAuth, анонімні користувачі, custom claims, Admin SDK і сесійні cookies.
- **Firestore — модель даних і запис** (2026-12-22): [04 Firestore — модель даних і запис.md](computer-science/databases/firebase/04%20Firestore%20—%20модель%20даних%20і%20запис.md) — ієрархія і шляхи, типи даних, ідентифікатори, `setDoc`/`updateDoc`/`addDoc`/`deleteDoc`, спеціальні значення, читання, сирітські підколекції, Admin SDK, межі.
- **Firestore — запити й індекси** (2026-12-22): [05 Firestore — запити й індекси.md](computer-science/databases/firebase/05%20Firestore%20—%20запити%20й%20індекси.md) — оператори `where`, `orderBy` і `limit`, складені фільтри й кілька нерівностей, курсори і пагінація, `collectionGroup`, агрегації, індекси, межі запитів, проєкції й потоки Admin SDK.
- **Firestore — транзакції і пакетні записи** (2026-12-22): [06 Firestore — транзакції і пакетні записи.md](computer-science/databases/firebase/06%20Firestore%20—%20транзакції%20і%20пакетні%20записи.md) — пакетні записи, транзакції клієнтського й Admin SDK, повтори й суперечки, вибір інструменту, розподілені лічильники, `BulkWriter`, межі.
- **Firestore — реальний час і офлайн** (2026-12-22): [07 Firestore — реальний час і офлайн.md](computer-science/databases/firebase/07%20Firestore%20—%20реальний%20час%20і%20офлайн.md) — `onSnapshot`, `docChanges`, компенсація затримки й метадані, помилки й відписка, офлайн, кеш у пам'яті й IndexedDB, вартість слухачів.
- **Security Rules** (2026-12-22): [08 Security Rules.md](computer-science/databases/firebase/08%20Security%20Rules.md) — будова правил, `request` і `resource`, поєднання правил, перевірка даних, `get()` і `exists()`, ролі через custom claims, правила — не фільтри, розгортання і межі.
- **Тестування правил** (2026-12-22): [09 Тестування правил.md](computer-science/databases/firebase/09%20Тестування%20правил.md) — `@firebase/rules-unit-testing`, контексти користувачів, `assertSucceeds`/`assertFails`, наповнення даних, правила Realtime Database і Storage, звіт покриття, запуск у CI.
- **Realtime Database** (2026-12-22): [10 Realtime Database.md](computer-science/databases/firebase/10%20Realtime%20Database.md) — дерево JSON, `set`/`update`/`push`/`remove`, слухачі, запити й `.indexOn`, транзакції й багатошляхові оновлення, присутність і `onDisconnect`, правила, моделювання, порівняння з Firestore.
- **Cloud Storage** (2026-12-22): [11 Cloud Storage.md](computer-science/databases/firebase/11%20Cloud%20Storage.md) — посилання і шляхи, завантаження з прогресом, URL завантаження і токени, метадані, перелік, видалення, правила Storage з `firestore.get`, Admin SDK і підписані URL.
- **Cloud Functions** (2026-12-22): [12 Cloud Functions.md](computer-science/databases/firebase/12%20Cloud%20Functions.md) — HTTP- і callable-функції, тригери Firestore, Realtime Database, Storage і Auth, блокуючі функції, параметри й секрети, налаштування екземплярів, тестування в емуляторі.
- **Hosting і App Hosting** (2026-12-22): [13 Hosting і App Hosting.md](computer-science/databases/firebase/13%20Hosting%20і%20App%20Hosting.md) — порядок обробки запиту, `redirects`/`rewrites`/`headers`, кешування, функції й Cloud Run за Hosting, зарезервовані адреси, деплой, канали й сайти, App Hosting.
- **FCM, Remote Config і App Check** (2026-12-22): [14 FCM, Remote Config і App Check.md](computer-science/databases/firebase/14%20FCM,%20Remote%20Config%20і%20App%20Check.md) — FCM: токени, повідомлення, теми, Admin SDK; Remote Config: шаблони, умови, серверні шаблони, відсоткові розгортання; App Check і чого він не робить.
- **Моделювання даних і вартість** (2026-12-22): [15 Моделювання даних і вартість.md](computer-science/databases/firebase/15%20Моделювання%20даних%20і%20вартість.md) — моделювання від запитів, вкладення чи підколекції, межі документа, денормалізація й розсилка записів, агрегати й розподілені лічильники, гарячі точки, модель ціни, оцінка вартості, захист бюджету.
- **Практика** (2026-12-22): [16 Практика.md](computer-science/databases/firebase/16%20Практика.md) — командний трекер задач: запити екранів, схема, індекси, правила і 17 тестів, шар даних, функції лічильників і запрошень, наповнення, CI, деплой, міграції, бекапи.

### MongoDB

- **Статус:** повністю покрито (2026-12-23).
- **Де:** [computer-science/databases/mongodb](computer-science/databases/mongodb/MongoDB%20—%20зміст.md) — 20 нотаток і зміст; стара нотатка `mongodb.md` замінена ними. Приклади й відповіді отримано запусками на MongoDB 8.2, mongosh 2.5, драйвері Node.js 8 і Mongoose 9; MongoDB Search і векторний пошук описано без запуску.

- **MongoDB як документна база** (2026-12-23): [01 MongoDB як документна база.md](computer-science/databases/mongodb/01%20MongoDB%20як%20документна%20база.md) — документ, колекція, база; порівняння з таблицями; гнучка схема; складові сервера; шлях запису через журнал і контрольні точки; версії, видання й ліцензія; межі; коли MongoDB — добрий вибір.
- **Сервер, mongosh і підключення** (2026-12-23): [02 Сервер, mongosh і підключення.md](computer-science/databases/mongodb/02%20Сервер,%20mongosh%20і%20підключення.md) — запуск `mongod`, конфігурація, контейнер; рядок підключення; робота й скрипти в `mongosh`; бази й колекції; імпорт та експорт; перша діагностика.
- **BSON і типи даних** (2026-12-23): [03 BSON і типи даних.md](computer-science/databases/mongodb/03%20BSON%20і%20типи%20даних.md) — типи BSON; числа й `Decimal128`; дати й часові пояси; `ObjectId` і UUID; `null` проти відсутнього поля; порядок порівняння; перетворення типів; Extended JSON.
- **Вставка і запити** (2026-12-23): [04 Вставка і запити.md](computer-science/databases/mongodb/04%20Вставка%20і%20запити.md) — `insertOne` і `insertMany`; оператори порівняння й логіки; вкладені поля; масиви й `$elemMatch`; проєкція; сортування і сторінки; курсори; небезпечні фільтри.
- **Оновлення і видалення** (2026-12-23): [05 Оновлення і видалення.md](computer-science/databases/mongodb/05%20Оновлення%20і%20видалення.md) — оператори полів і масивів; `upsert`; оновлення конвеєром; `findOneAndUpdate`; оптимістичне блокування; `bulkWrite`; видалення.
- **Агрегація — основи** (2026-12-23): [06 Агрегація — основи.md](computer-science/databases/mongodb/06%20Агрегація%20—%20основи.md) — конвеєр і стадії; `$group` і накопичувачі; `$unwind`; вирази; `$bucket` і `$facet`; `$out` і `$merge`; порядок стадій і пам'ять; налагодження.
- **Агрегація — з'єднання і вікна** (2026-12-23): [07 Агрегація — з'єднання і вікна.md](computer-science/databases/mongodb/07%20Агрегація%20—%20з'єднання%20і%20вікна.md) — `$lookup` з рівністю та конвеєром і його ціна; `$graphLookup`; `$unionWith`; віконні функції; `$densify` і `$fill`; подання.
- **Індекси** (2026-12-23): [08 Індекси.md](computer-science/databases/mongodb/08%20Індекси.md) — складені індекси й порядок полів ESR; індекси за масивами; унікальні, часткові, розріджені, TTL; покриті запити; побудова на робочій базі; коли індекс не допоможе.
- **explain і продуктивність** (2026-12-23): [09 explain і продуктивність.md](computer-science/databases/mongodb/09%20explain%20і%20продуктивність.md) — режими `explain`, стадії й межі; вибір плану та кеш планів; профайлер; підрахунки, сторінки, агрегації; кеш і робочий набір; чесний вимір.
- **Моделювання даних** (2026-12-23): [10 Моделювання даних.md](computer-science/databases/mongodb/10%20Моделювання%20даних.md) — вкладення чи посилання; кількість зв'язків; дублювання; шаблони: розширене посилання, підмножина, відра, атрибути, дерева; антишаблони; зміна схеми без зупинки.
- **Валідація і спеціальні колекції** (2026-12-23): [11 Валідація і спеціальні колекції.md](computer-science/databases/mongodb/11%20Валідація%20і%20спеціальні%20колекції.md) — `$jsonSchema` і `$expr`; рівні суворості; введення правил на наявні дані; capped, часові ряди, кластеризовані колекції, подання.
- **Текстовий і геопошук** (2026-12-23): [12 Текстовий і геопошук.md](computer-science/databases/mongodb/12%20Текстовий%20і%20геопошук.md) — текстовий індекс, ваги й мови; автодоповнення; MongoDB Search і векторний пошук; GeoJSON, `2dsphere`, відстані, зони.
- **Транзакції і узгодженість** (2026-12-23): [13 Транзакції і узгодженість.md](computer-science/databases/mongodb/13%20Транзакції%20і%20узгодженість.md) — атомарність документа; транзакції, конфлікти й повтори; перекіс запису; `writeConcern`, `readConcern`, `readPreference`; ідемпотентність і outbox.
- **Набір реплік і Change Streams** (2026-12-23): [14 Набір реплік і Change Streams.md](computer-science/databases/mongodb/14%20Набір%20реплік%20і%20Change%20Streams.md) — набір із трьох вузлів; oplog; вибори й перемикання; види вузлів; відкат; change streams: фільтри, стан до зміни, продовження після збою.
- **Шардинг** (2026-12-23): [15 Шардинг.md](computer-science/databases/mongodb/15%20Шардинг.md) — будова кластера; вибір ключа; діапазони й хеш; цільові та розсіяні запити; балансування; зони; зміна ключа; коли шардинг потрібен.
- **Драйвер Node.js** (2026-12-23): [16 Драйвер Node.js.md](computer-science/databases/mongodb/16%20Драйвер%20Node.js.md) — клієнт і пул; типи TypeScript; курсори й потоки; пакетні записи; помилки; часові межі; спостереження; GridFS; репозиторій і тести.
- **Mongoose** (2026-12-23): [17 Mongoose.md](computer-science/databases/mongodb/17%20Mongoose.md) — схеми й перевірка; документи й `lean`; `populate`; хуки, методи, віртуальні поля; паралельні зміни; транзакції; TypeScript; дискримінатори.
- **Безпека** (2026-12-23): [18 Безпека.md](computer-science/databases/mongodb/18%20Безпека.md) — мережа; автентифікація; ролі та найменші привілеї; TLS; ін'єкції операторів; шифрування полів; персональні дані; дії при витоку.
- **Експлуатація — бекапи й моніторинг** (2026-12-23): [19 Експлуатація — бекапи й моніторинг.md](computer-science/databases/mongodb/19%20Експлуатація%20—%20бекапи%20й%20моніторинг.md) — `mongodump` і знімки; відновлення на момент часу; перевірка копій; імпорт та експорт; показники й тривоги; журнал; оновлення версій; аварії.
- **Практика** (2026-12-23): [20 Практика.md](computer-science/databases/mongodb/20%20Практика.md) — інтернет-магазин: запити й модель, індекси, валідатор, оформлення без перепродажу, повтор без дублів, outbox, звіти, тести планів; перевірний список.

### PostgreSQL

- **Статус:** повністю покрито (2026-12-23).
- **Де:** [computer-science/databases/postgresql](computer-science/databases/postgresql/PostgreSQL%20—%20зміст.md) — 24 нотатки і зміст; стара нотатка `postgresql.md` замінена ними. Приклади й відповіді отримано запусками на PostgreSQL 19.0, pgvector 1.0, PgBouncer 1.26, драйвері `pg` 8 і Drizzle

- **PostgreSQL як реляційна база** (2026-12-23): [01 PostgreSQL як реляційна база.md](computer-science/databases/postgresql/01%20PostgreSQL%20як%20реляційна%20база.md) — реляційна модель; кластер, база, схема, таблиця; процеси й пам'ять сервера; шлях запиту й шлях запису через WAL; транзакційна схема; версії та ліцензія; коли обирати PostgreSQL і його межі.
- **Сервер, psql і підключення** (2026-12-23): [02 Сервер, psql і підключення.md](computer-science/databases/postgresql/02%20Сервер,%20psql%20і%20підключення.md) — встановлення і запуск; рядок підключення; робота в `psql`; скрипти, що зупиняються на помилці; `COPY` та експорт; налаштування сервера; перша діагностика.
- **Типи даних** (2026-12-23): [03 Типи даних.md](computer-science/databases/postgresql/03%20Типи%20даних.md) — цілі, `numeric` і дробові; текст і правила сортування; `timestamptz` та інтервали; тризначна логіка `NULL`; `uuid`, `ENUM`, домени; перетворення; порядок стовпців і розмір рядка.
- **Таблиці й обмеження** (2026-12-23): [04 Таблиці й обмеження.md](computer-science/databases/postgresql/04%20Таблиці%20й%20обмеження.md) — ключі та унікальність; зовнішні ключі й дії; `CHECK`, `EXCLUDE`; `IDENTITY` та обчислювані стовпці; безпечна зміна таблиць.
- **Вибірка даних** (2026-12-23): [05 Вибірка даних.md](computer-science/databases/postgresql/05%20Вибірка%20даних.md) — логічний порядок `SELECT`; фільтри й шаблони; сортування і сторінки за ключем; `DISTINCT ON`; `CASE`; операції над множинами; подання.
- **З'єднання і підзапити** (2026-12-23): [06 З'єднання і підзапити.md](computer-science/databases/postgresql/06%20З'єднання%20і%20підзапити.md) — види з'єднань; `ON` проти `WHERE`; розмноження рядків; `EXISTS` і `NOT EXISTS`; самоз'єднання; з'єднання не за рівністю; Nested Loop, Hash, Merge.
- **Групування й агрегати** (2026-12-23): [07 Групування й агрегати.md](computer-science/databases/postgresql/07%20Групування%20й%20агрегати.md) — агрегатні функції; `HAVING` і `FILTER`; `ROLLUP`, `CUBE`, `GROUPING SETS`; медіана та відсотки; збирання у вкладені структури; дірки у звітах; пастки середніх.
- **Віконні функції** (2026-12-23): [08 Віконні функції.md](computer-science/databases/postgresql/08%20Віконні%20функції.md) — нумерація й рейтинги; `lag` і `lead`; рамки; наростні підсумки; острови та прогалини; видалення дублікатів; швидкість.
- **CTE, рекурсія і LATERAL** (2026-12-23): [09 CTE, рекурсія і LATERAL.md](computer-science/databases/postgresql/09%20CTE,%20рекурсія%20і%20LATERAL.md) — `WITH` і матеріалізація; рекурсія: дерева, графи, цикли; `LATERAL` і «N найновіших для кожного»; зміна даних у `WITH`.
- **Зміна даних** (2026-12-23): [10 Зміна даних.md](computer-science/databases/postgresql/10%20Зміна%20даних.md) — `INSERT`, `UPDATE`, `DELETE`; `RETURNING` з `OLD` і `NEW`; `ON CONFLICT`; `MERGE`; масове завантаження; зміни порціями; черга на таблиці.
- **JSONB, масиви й діапазони** (2026-12-23): [11 JSONB, масиви й діапазони.md](computer-science/databases/postgresql/11%20JSONB,%20масиви%20й%20діапазони.md) — `json` проти `jsonb`; читання, мова шляхів, зміна, побудова; індекси для `jsonb`; коли стовпець кращий; масиви; діапазони й мультидіапазони.
- **Індекси** (2026-12-23): [12 Індекси.md](computer-science/databases/postgresql/12%20Індекси.md) — B-tree і порядок стовпців; покривні, часткові, за виразом; GIN, GiST, BRIN, Hash; коли індекс не допоможе; побудова без блокування; зайві індекси й ціна запису.
- **EXPLAIN і продуктивність** (2026-12-23): [13 EXPLAIN і продуктивність.md](computer-science/databases/postgresql/13%20EXPLAIN%20і%20продуктивність.md) — читання плану; способи читання; статистика й хибні оцінки; `work_mem`; паралельність; загальні плани; `pg_stat_statements`; типові ліки; чесний вимір.
- **Транзакції, MVCC і блокування** (2026-12-23): [14 Транзакції, MVCC і блокування.md](computer-science/databases/postgresql/14%20Транзакції,%20MVCC%20і%20блокування.md) — версії рядків і знімки; рівні ізоляції та аномалії; блокування рядків і таблиць; взаємні блокування; оптимістичний підхід; дорадчі замки; хто кого тримає.
- **VACUUM і зберігання** (2026-12-23): [15 VACUUM і зберігання.md](computer-science/databases/postgresql/15%20VACUUM%20і%20зберігання.md) — сторінки й рядки; робота `VACUUM` і що її стримує; autovacuum; роздуття і `REPACK`; HOT і `fillfactor`; TOAST; вік транзакцій.
- **Функції, процедури й тригери** (2026-12-23): [16 Функції, процедури й тригери.md](computer-science/databases/postgresql/16%20Функції,%20процедури%20й%20тригери.md) — функції SQL і PL/pgSQL; помилки й динамічний SQL; категорії незмінності; процедури з `COMMIT`; тригери й таблиці змін; подання; межа між базою й застосунком.
- **Проєктування схеми і міграції** (2026-12-23): [17 Проєктування схеми і міграції.md](computer-science/databases/postgresql/17%20Проєктування%20схеми%20і%20міграції.md) — нормалізація; ключі; зв'язки; стани; історія; багатоклієнтність; міграції без простою: розширити, перенести, звузити.
- **Партиціонування** (2026-12-23): [18 Партиціонування.md](computer-science/databases/postgresql/18%20Партиціонування.md) — `RANGE`, `LIST`, `HASH`; відсікання; обмеження унікальності; приєднання та від'єднання; автоматичне створення; переведення наявної таблиці.
- **Повнотекстовий і векторний пошук** (2026-12-23): [19 Повнотекстовий і векторний пошук.md](computer-science/databases/postgresql/19%20Повнотекстовий%20і%20векторний%20пошук.md) — `tsvector` і `tsquery`; ранжування; українська; триграми й помилки в словах; `pgvector`: HNSW та IVFFlat; гібридний пошук.
- **Безпека і ролі** (2026-12-23): [20 Безпека і ролі.md](computer-science/databases/postgresql/20%20Безпека%20і%20ролі.md) — `pg_hba.conf` і TLS; ролі та права; політики рядків і їхні пастки; ін'єкції; `SECURITY DEFINER`; паролі й шифрування; аудит.
- **Реплікація і висока доступність** (2026-12-23): [21 Реплікація і висока доступність.md](computer-science/databases/postgresql/21%20Реплікація%20і%20висока%20доступність.md) — WAL; фізична та логічна реплікація; синхронність і відставання; перемикання, `pg_rewind`, розщеплення; перехід між версіями; архітектури, RPO і RTO.
- **Експлуатація — бекапи й моніторинг** (2026-12-23): [22 Експлуатація — бекапи й моніторинг.md](computer-science/databases/postgresql/22%20Експлуатація%20—%20бекапи%20й%20моніторинг.md) — `pg_dump` і `pg_restore`; базова копія та відновлення на момент часу; показники й тривоги; налаштування; оновлення; цілісність; дії в аваріях.
- **PostgreSQL з Node.js** (2026-12-23): [23 PostgreSQL з Node.js.md](computer-science/databases/postgresql/23%20PostgreSQL%20з%20Node.js.md) — пул; параметри й типи; транзакції з повторами; помилки; потоки й `COPY`; `LISTEN/NOTIFY`; PgBouncer; Drizzle; тести на справжній базі.
- **Практика** (2026-12-23): [24 Практика.md](computer-science/databases/postgresql/24%20Практика.md) — ядро магазину: схема, купівля без перепродажу, повтор без дублів, черга з орендою, ізоляція клієнтів, звіти; тести під навантаженням; перелік перед запуском.

### SQLite

- **Статус:** повністю покрито (2026-12-23).
- **Де:** [computer-science/databases/sqlite](computer-science/databases/sqlite/SQLite%20—%20зміст.md) — 25 нотаток і зміст; стара нотатка `sqlite.md` замінена ними. Приклади й відповіді отримано запусками на SQLite 3.55.0, `node:sqlite`, `better-sqlite3` 13, `sqlite-vec` 0.1, Drizzle та збірці WebAssembly

- **SQLite як вбудована база** (2026-12-23): [01 SQLite як вбудована база.md](computer-science/databases/sqlite/01%20SQLite%20як%20вбудована%20база.md) — бібліотека замість сервера; з'єднання і файл; коли SQLite доречний і де його межі; відмінності від серверних баз.
- **sqlite3 у терміналі** (2026-12-23): [02 sqlite3 у терміналі.md](computer-science/databases/sqlite/02%20sqlite3%20у%20терміналі.md) — консоль і крапкові команди; режими виводу; імпорт та експорт; скрипти, що зупиняються на помилці; порівняння баз.
- **Типи й спорідненість** (2026-12-23): [03 Типи й спорідненість.md](computer-science/databases/sqlite/03%20Типи%20й%20спорідненість.md) — тип належить значенню; спорідненість стовпців; `STRICT`; порівняння і `NULL`; числа, текст, `BLOB`, гроші, UUID.
- **Таблиці й обмеження у SQLite** (2026-12-23): [04 Таблиці й обмеження у SQLite.md](computer-science/databases/sqlite/04%20Таблиці%20й%20обмеження%20у%20SQLite.md) — `rowid` та `INTEGER PRIMARY KEY`; `CHECK`, `UNIQUE`; зовнішні ключі, які треба вмикати; згенеровані стовпці; `WITHOUT ROWID`.
- **Вибірка даних у SQLite** (2026-12-23): [05 Вибірка даних у SQLite.md](computer-science/databases/sqlite/05%20Вибірка%20даних%20у%20SQLite.md) — порядок виконання `SELECT`; фільтри й шаблони; сортування і сторінки за ключем; `CASE`; операції над множинами.
- **З'єднання і підзапити у SQLite** (2026-12-23): [06 З'єднання і підзапити у SQLite.md](computer-science/databases/sqlite/06%20З'єднання%20і%20підзапити%20у%20SQLite.md) — види з'єднань; `ON` проти `WHERE`; розмноження рядків; `EXISTS` і `NOT EXISTS`; вкладені цикли.
- **Групування й агрегати у SQLite** (2026-12-23): [07 Групування й агрегати у SQLite.md](computer-science/databases/sqlite/07%20Групування%20й%20агрегати%20у%20SQLite.md) — агрегатні функції; `HAVING` і `FILTER`; умовні підсумки; дірки у звітах; особливості «голих» стовпців.
- **Віконні функції у SQLite** (2026-12-23): [08 Віконні функції у SQLite.md](computer-science/databases/sqlite/08%20Віконні%20функції%20у%20SQLite.md) — нумерація; `lag` і `lead`; рамки; наростні підсумки; острови та прогалини; дублікати.
- **CTE і рекурсія** (2026-12-23): [09 CTE і рекурсія.md](computer-science/databases/sqlite/09%20CTE%20і%20рекурсія.md) — `WITH` і матеріалізація; ряди чисел і дат; дерева, графи, цикли; порядок обходу.
- **Зміна даних у SQLite** (2026-12-23): [10 Зміна даних у SQLite.md](computer-science/databases/sqlite/10%20Зміна%20даних%20у%20SQLite.md) — `INSERT`, `UPDATE … FROM`, `DELETE`; `RETURNING`; `ON CONFLICT` проти `REPLACE`; пакети; зміни порціями.
- **Дата і час** (2026-12-23): [11 Дата і час.md](computer-science/databases/sqlite/11%20Дата%20і%20час.md) — три способи зберігання; модифікатори; часові пояси; місяці й тижні; індекси за датою.
- **JSON** (2026-12-23): [12 JSON.md](computer-science/databases/sqlite/12%20JSON.md) — читання, зміна, побудова; `json_each` і `json_tree`; JSONB; індекси на полях; коли стовпець кращий.
- **Індекси** (2026-12-23): [13 Індекси.md](computer-science/databases/sqlite/13%20Індекси.md) — B-дерево; порядок стовпців; покривні, часткові, за виразом; чому індекс не береться; ціна запису.
- **EXPLAIN QUERY PLAN і продуктивність** (2026-12-23): [14 EXPLAIN QUERY PLAN і продуктивність.md](computer-science/databases/sqlite/14%20EXPLAIN%20QUERY%20PLAN%20і%20продуктивність.md) — словник плану; читання з'єднань; `ANALYZE` і `PRAGMA optimize`; керування планувальником; чесний вимір.
- **Транзакції і блокування** (2026-12-23): [15 Транзакції і блокування.md](computer-science/databases/sqlite/15%20Транзакції%20і%20блокування.md) — один записувач; `BEGIN IMMEDIATE`; `SQLITE_BUSY` та застарілий знімок; точки збереження; транзакції в коді.
- **Журнал і WAL** (2026-12-23): [16 Журнал і WAL.md](computer-science/databases/sqlite/16%20Журнал%20і%20WAL.md) — журнал відкату та WAL; checkpoint; `synchronous` і що обіцяє `COMMIT`; збої; як не зіпсувати базу.
- **Формат файлу і зберігання** (2026-12-23): [17 Формат файлу і зберігання.md](computer-science/databases/sqlite/17%20Формат%20файлу%20і%20зберігання.md) — сторінки й дерева; розмір рядка; переповнення; порядок ключів; `VACUUM`; база як формат документа.
- **Тригери, подання й розширення** (2026-12-23): [18 Тригери, подання й розширення.md](computer-science/databases/sqlite/18%20Тригери,%20подання%20й%20розширення.md) — тригери історії та лічильників; `RAISE`; оновлювані подання; власні функції; віртуальні таблиці; розширення.
- **Пошук — FTS5, вектори, R-Tree** (2026-12-23): [19 Пошук — FTS5, вектори, R-Tree.md](computer-science/databases/sqlite/19%20Пошук%20—%20FTS5,%20вектори,%20R-Tree.md) — FTS5: синхронізація, мова запитів, токенізатори, українська; `sqlite-vec`; гібридний пошук; географія.
- **Проєктування схеми і міграції** (2026-12-23): [20 Проєктування схеми і міграції.md](computer-science/databases/sqlite/20%20Проєктування%20схеми%20і%20міграції.md) — правила схеми; міграції через `user_version`; перебудова таблиці; зміни без зупинки; синхронізація; файл на клієнта.
- **Безпека і цілісність** (2026-12-23): [21 Безпека і цілісність.md](computer-science/databases/sqlite/21%20Безпека%20і%20цілісність.md) — ін'єкції; права на файл; шифрування; авторизатор; чужі файли; перевірка й порятунок даних.
- **Експлуатація — копії й відновлення** (2026-12-23): [22 Експлуатація — копії й відновлення.md](computer-science/databases/sqlite/22%20Експлуатація%20—%20копії%20й%20відновлення.md) — чому не `cp`; backup API, `VACUUM INTO`, `sqlite3_rsync`, Litestream; відновлення; сеанси; спостереження; розгортання.
- **SQLite з Node.js** (2026-12-23): [23 SQLite з Node.js.md](computer-science/databases/sqlite/23%20SQLite%20з%20Node.js.md) — `node:sqlite` і `better-sqlite3`; типи й помилки; шар доступу; потоки; Drizzle; тести.
- **SQLite у браузері** (2026-12-23): [24 SQLite у браузері.md](computer-science/databases/sqlite/24%20SQLite%20у%20браузері.md) — WebAssembly і OPFS; worker; кілька вкладок; зникнення даних; синхронізація; безпека.
- **Практика** (2026-12-23): [25 Практика.md](computer-science/databases/sqlite/25%20Практика.md) — ядро магазину: купівля без перепродажу, повтор без дублів, черга з орендою, пошук, копія; тести з кількома потоками.

### Консоль у JavaScript

- **Статус:** повністю покрито (2026-12-12).
- **Де:** [computer-science/programming/js/common/console](computer-science/programming/js/common/console/Консоль%20у%20JavaScript%20—%20зміст.md) — 2 нотатки і зміст; стара нотатка `console.md` замінена ними.

- **Методи console** (2026-12-12): [01-console-methods.md](computer-science/programming/js/common/console/01-console-methods.md) — рівні, специфікатори формату, `dir`, живі об'єкти, `table`, групи, `count`, `time`, `assert`, `trace`, консоль у робочому коді.
- **Консоль у Node.js** (2026-12-12): [02-node-console-and-inspect.md](computer-science/programming/js/common/console/02-node-console-and-inspect.md) — stdout і stderr, синхронність, `util.inspect` і `util.inspect.custom`, клас `Console`, `util.format`, `styleText`, `debuglog`, Node і браузер.

### Дата й час у JavaScript

- **Статус:** повністю покрито (2026-12-12).
- **Де:** [computer-science/programming/js/common/date](computer-science/programming/js/common/date/Дата%20й%20час%20у%20JavaScript%20—%20зміст.md) — 4 нотатки і зміст; стара нотатка `date.md` замінена ними. Приклади виконано з `TZ=Europe/Kyiv`, Temporal — з `--harmony-temporal`.

- **Модель і створення** (2026-12-12): [01-date-model-and-creation.md](computer-science/programming/js/common/date/01-date-model-and-creation.md) — момент на осі часу, конструктори, геттери й сеттери, перекочування, недійсна дата, порівняння, мутабельність.
- **Парсинг і форматування** (2026-12-12): [02-parsing-and-formatting.md](computer-science/programming/js/common/date/02-parsing-and-formatting.md) — ISO 8601, `Date.parse`, валідація, `Intl.DateTimeFormat`, `formatToParts`, відносний час, `DurationFormat`, JSON.
- **Арифметика, пояси, літній час** (2026-12-12): [03-arithmetic-time-zones-and-dst.md](computer-science/programming/js/common/date/03-arithmetic-time-zones-and-dst.md) — дні й місяці, різниця, тижні ISO, часові пояси, пропуск і повтор годин, зберігання, монотонні годинники.
- **Temporal** (2026-12-12): [04-temporal.md](computer-science/programming/js/common/date/04-temporal.md) — типи, незмінність, арифметика, `until`/`since`, `Duration`, порівняння, перетворення, округлення, перехід з `Date`.

### Math і числа в JavaScript

- **Статус:** повністю покрито (2026-12-12, доповнено 2026-12-26).
- **Де:** [computer-science/programming/js/common/math](computer-science/programming/js/common/math/Math%20у%20JavaScript%20—%20зміст.md) — 4 нотатки і зміст; стара нотатка `math.md` замінена ними.

- **Об'єкт Math** (2026-12-12): [01-math-object.md](computer-science/programming/js/common/math/01-math-object.md) — константи і всі 36 функцій, округлення, `min`/`max`, логарифми, тригонометрія, `clz32`/`imul`/`fround`/`f16round`, шаблони.
- **Плаваюча кома і точність** (2026-12-12): [02-floating-point-and-precision.md](computer-science/programming/js/common/math/02-floating-point-and-precision.md) — IEEE 754, безпечні цілі, ULP, `NaN` і `-0`, допуски, округлення до знаків, гроші, сумування Кехена, `BigInt`.
- **Випадкові числа** (2026-12-12): [03-random-numbers.md](computer-science/programming/js/common/math/03-random-numbers.md) — діапазони, Фішер — Єйтс, `crypto`, зміщення за модулем, розподіли, резервуарна вибірка, генератори із зерном.
- **Прикладна математика** (2026-12-26): [04-applied-math.md](computer-science/programming/js/common/math/04-applied-math.md) — подільність, відсотки й кредити, статистика, easing, кути, вектори, матриці, геометрія на екрані, чисельні методи, `Math.sumPrecise`.

### Змінні, області видимості й контекст виконання в JavaScript

- **Статус:** повністю покрито (2026-12-26).
- **Де:** [variables-and-execution-context](computer-science/programming/js/common/variables-and-execution-context/Змінні%20й%20контекст%20виконання%20—%20зміст.md) — 3 нотатки і зміст.

- **Змінні var, let і const** (2026-12-26): [01 Змінні var, let і const.md](computer-science/programming/js/common/variables-and-execution-context/01%20Змінні%20var,%20let%20і%20const.md) — прив'язка, три події, цикли, копіювання й посилання, деструктуризація, чотири «порожньо», `using`.
- **Області видимості** (2026-12-26): [02 Області видимості.md](computer-science/programming/js/common/variables-and-execution-context/02%20Області%20видимості.md) — ланцюжок, лексичність, затінення, глобальна область і `<script>`, модулі, параметри, `eval` і `with`.
- **Контекст виконання і hoisting** (2026-12-26): [03 Контекст виконання і hoisting.md](computer-science/programming/js/common/variables-and-execution-context/03%20Контекст%20виконання%20і%20hoisting.md) — фази, підняття, TDZ, зіткнення імен, стек викликів, `await`, V8, трамплін.

### Перетворення типів і оператори в JavaScript

- **Статус:** повністю покрито (2026-12-30).
- **Перетворення типів і оператори** (2026-12-30): [type-coercion.md](computer-science/programming/js/common/type-coercion.md) — чотири перетворення, граматика числових рядків, ToPrimitive і підказки, `+`, `BigInt`, чотири рівності й алгоритм `==`, порівняння, `&&`, `||`, `??`, `?.`, побітові, пріоритет і порядок обчислення, перетворення на межі програми; 52 задачі.

### Функції в JavaScript

- **Статус:** повністю покрито (2026-12-30).
- **Де:** [computer-science/programming/js/common/functions](computer-science/programming/js/common/functions/Функції%20у%20JavaScript%20—%20зміст.md) — 6 нотаток і зміст, 117 задач. Замикання, `this`, колбеки й рекурсія мають власні нотатки.

- **Види функцій** (2026-12-30): [01 Види функцій.md](computer-science/programming/js/common/functions/01%20Види%20функцій.md) — оголошення, вираз, стрілка, метод, генератор, виклик на місці, `name`, таблиця відмінностей.
- **Параметри й аргументи** (2026-12-30): [02 Параметри й аргументи.md](computer-science/programming/js/common/functions/02%20Параметри%20й%20аргументи.md) — передача посилання, замовчування, залишок і розгортання, деструктуризація, `length`, перевірка на вході.
- **Функція як об'єкт і теговані шаблони** (2026-12-30): [03 Функція як об'єкт і теговані шаблони.md](computer-science/programming/js/common/functions/03%20Функція%20як%20об'єкт%20і%20теговані%20шаблони.md) — властивості, `call`, `apply`, `bind`, `new Function`, теги, `String.raw`, безпечні HTML і SQL, `Proxy`.
- **Чисті функції і побічні дії** (2026-12-30): [04 Чисті функції і побічні дії.md](computer-science/programming/js/common/functions/04%20Чисті%20функції%20і%20побічні%20дії.md) — приховані входи й виходи, ядро й оболонка, незмінність, ідемпотентність, помилка як значення.
- **Композиція і функції вищого порядку** (2026-12-30): [05 Композиція і функції вищого порядку.md](computer-science/programming/js/common/functions/05%20Композиція%20і%20функції%20вищого%20порядку.md) — `pipe`, каррінг, порівнювачі, коробки й `flatMap`, ланцюг обробників, трансдюсери.
- **Як проєктувати функції** (2026-12-30): [06 Як проєктувати функції.md](computer-science/programming/js/common/functions/06%20Як%20проєктувати%20функції.md) — договір, рівні абстракції, назви, рання відповідь, невдачі, повтор, безпечні зміни.

### Прототипи в JavaScript

- **Статус:** повністю покрито (2026-12-30).
- **Прототипи і наслідування** (2026-12-30): [prototypal-inheritance.md](computer-science/programming/js/common/prototypal-inheritance.md) — читання й запис по ланцюжку, карта вбудованих об'єктів, `new`, наслідування до класів і класами, `super` і домашній об'єкт, `instanceof`, забруднення прототипу, поліфіли, міксини; 50 задач.

### Помилки в JavaScript

- **Статус:** повністю покрито (2026-12-30).
- **Помилки і їх обробка** (2026-12-30): [errors.md](computer-science/programming/js/common/errors.md) — збій і дефект, вбудовані типи, `finally`, `cause`, власні класи й коди, помилка як значення, асинхронні помилки, повтор і вимикач, межі й журнал, останній рубіж процесу, стек, перевірка невдач; 50 задач.

### Модулі в JavaScript

- **Статус:** повністю покрито (2026-12-30).
- **Модулі** (2026-12-30): [modules.md](computer-science/programming/js/common/modules.md) — ESM і CommonJS, живі зв'язки, три кроки завантаження, кола, `import()`, `await` на верхньому рівні, взаємодія двох систем, пошук файла й `exports`, `import.meta`, браузер, збирач власноруч, поділ на модулі; 50 задач.

### JSON та Intl

- **Статус:** повністю покрито (2026-12-30).
- **JSON і серіалізація** (2026-12-30): [json.md](computer-science/programming/js/common/json.md) — що губиться дорогою, `replacer`, `reviver`, `toJSON`, точні числа, домовленості про типи, перевірка й безпека, копіювання, NDJSON, JSON для API, власний `stringify`; 50 задач.
- **Intl** (2026-12-30): [intl.md](computer-science/programming/js/common/intl.md) — теги мов, числа, гроші, множина, дати, порівняння за абеткою, списки й назви, поділ тексту, частини, повідомлення, швидкість; 50 задач.

### Браузер

- **Статус:** повністю покрито (2026-12-30).
- **Зміст:** [[Браузер — зміст]].
- **Як браузер показує сторінку** (2026-12-30): [01 Як браузер показує сторінку](computer-science/programming/js/browser/01%20%D0%AF%D0%BA%20%D0%B1%D1%80%D0%B0%D1%83%D0%B7%D0%B5%D1%80%20%D0%BF%D0%BE%D0%BA%D0%B0%D0%B7%D1%83%D1%94%20%D1%81%D1%82%D0%BE%D1%80%D1%96%D0%BD%D0%BA%D1%83.md) — DOM і CSSOM, `defer` і `async`, події життя сторінки, один потік, процеси, метрики.
- **DOM — дерево і пошук** (2026-12-30): [02 DOM — дерево і пошук](computer-science/programming/js/browser/02%20DOM%20%E2%80%94%20%D0%B4%D0%B5%D1%80%D0%B5%D0%B2%D0%BE%20%D1%96%20%D0%BF%D0%BE%D1%88%D1%83%D0%BA.md) — вузли, пошук, живі списки, атрибут і властивість, `closest`, `dataset`.
- **Зміна DOM** (2026-12-30): [03 Зміна DOM](computer-science/programming/js/browser/03%20%D0%97%D0%BC%D1%96%D0%BD%D0%B0%20DOM.md) — вставка, `innerHTML` і XSS, `template`, звірка за ключем, прибирання.
- **Події** (2026-12-30): [04 Події](computer-science/programming/js/browser/04%20%D0%9F%D0%BE%D0%B4%D1%96%D1%97.md) — фази, делегування, `preventDefault`, `signal`, власні події, debounce.
- **Миша, клавіатура і фокус** (2026-12-30): [05 Миша, клавіатура і фокус](computer-science/programming/js/browser/05%20%D0%9C%D0%B8%D1%88%D0%B0%2C%20%D0%BA%D0%BB%D0%B0%D0%B2%D1%96%D0%B0%D1%82%D1%83%D1%80%D0%B0%20%D1%96%20%D1%84%D0%BE%D0%BA%D1%83%D1%81.md) — `pointer`, перетягування, `key` і `code`, фокус, ARIA.
- **Форми** (2026-12-30): [06 Форми](computer-science/programming/js/browser/06%20%D0%A4%D0%BE%D1%80%D0%BC%D0%B8.md) — `FormData`, перевірка, повідомлення про помилки, файли.
- **Розміри, прокрутка і спостерігачі** (2026-12-30): [07 Розміри, прокрутка і спостерігачі](computer-science/programming/js/browser/07%20%D0%A0%D0%BE%D0%B7%D0%BC%D1%96%D1%80%D0%B8%2C%20%D0%BF%D1%80%D0%BE%D0%BA%D1%80%D1%83%D1%82%D0%BA%D0%B0%20%D1%96%20%D1%81%D0%BF%D0%BE%D1%81%D1%82%D0%B5%D1%80%D1%96%D0%B3%D0%B0%D1%87%D1%96.md) — розміри, прокрутка, три спостерігачі, `matchMedia`.
- **Рендеринг і анімація** (2026-12-30): [08 Рендеринг і анімація](computer-science/programming/js/browser/08%20%D0%A0%D0%B5%D0%BD%D0%B4%D0%B5%D1%80%D0%B8%D0%BD%D0%B3%20%D1%96%20%D0%B0%D0%BD%D1%96%D0%BC%D0%B0%D1%86%D1%96%D1%8F.md) — кадр, `requestAnimationFrame`, Web Animations, FLIP, View Transitions.
- **Сховища браузера** (2026-12-30): [09 Сховища браузера](computer-science/programming/js/browser/09%20%D0%A1%D1%85%D0%BE%D0%B2%D0%B8%D1%89%D0%B0%20%D0%B1%D1%80%D0%B0%D1%83%D0%B7%D0%B5%D1%80%D0%B0.md) — cookie, `localStorage`, IndexedDB, OPFS, межі.
- **Потоки, SSE і WebSocket** (2026-12-30): [10 Потоки, SSE і WebSocket](computer-science/programming/js/browser/10%20%D0%9F%D0%BE%D1%82%D0%BE%D0%BA%D0%B8%2C%20SSE%20%D1%96%20WebSocket.md) — потоки `fetch`, скасування, SSE, WebSocket, відновлення.
- **Воркери та повідомлення** (2026-12-30): [11 Воркери та повідомлення](computer-science/programming/js/browser/11%20%D0%92%D0%BE%D1%80%D0%BA%D0%B5%D1%80%D0%B8%20%D1%82%D0%B0%20%D0%BF%D0%BE%D0%B2%D1%96%D0%B4%D0%BE%D0%BC%D0%BB%D0%B5%D0%BD%D0%BD%D1%8F.md) — `Worker`, передача буферів, `BroadcastChannel`, замки, `postMessage` між сайтами.
- **Service Worker і офлайн** (2026-12-30): [12 Service Worker і офлайн](computer-science/programming/js/browser/12%20Service%20Worker%20%D1%96%20%D0%BE%D1%84%D0%BB%D0%B0%D0%B9%D0%BD.md) — життя Service Worker, стратегії кешу, оновлення, черга дій, PWA.
- **Веб-компоненти** (2026-12-30): [13 Веб-компоненти](computer-science/programming/js/browser/13%20%D0%92%D0%B5%D0%B1-%D0%BA%D0%BE%D0%BC%D0%BF%D0%BE%D0%BD%D0%B5%D0%BD%D1%82%D0%B8.md) — Custom Elements, Shadow DOM, слоти, участь у формі.
- **Можливості сторінки** (2026-12-30): [14 Можливості сторінки](computer-science/programming/js/browser/14%20%D0%9C%D0%BE%D0%B6%D0%BB%D0%B8%D0%B2%D0%BE%D1%81%D1%82%D1%96%20%D1%81%D1%82%D0%BE%D1%80%D1%96%D0%BD%D0%BA%D0%B8.md) — `<dialog>`, `popover`, дозволи, буфер обміну, файли, криптографія.

### Ядро Node.js

- **Статус:** повністю покрито (2026-12-30).
- **Де:** [computer-science/programming/js/node/core-concepts](computer-science/programming/js/node/core-concepts/Node.js%20%E2%80%94%20%D0%B7%D0%BC%D1%96%D1%81%D1%82.md) — 13 нотаток і зміст, 149 задач; буфери, потоки й файлова система — в окремих теках поруч.
- **Як влаштований Node** (2026-12-30): [01 Як влаштований Node](computer-science/programming/js/node/core-concepts/01%20%D0%AF%D0%BA%20%D0%B2%D0%BB%D0%B0%D1%88%D1%82%D0%BE%D0%B2%D0%B0%D0%BD%D0%B8%D0%B9%20Node.md) — V8 і libuv, група потоків, фази циклу подій, `nextTick`, чому процес живе, блокування.
- **EventEmitter** (2026-12-30): [02 EventEmitter](computer-science/programming/js/node/core-concepts/02%20EventEmitter.md) — синхронний `emit`, подія `error`, `once` і `on`, `captureRejections`, витік слухачів.
- **Процес, аргументи і сигнали** (2026-12-30): [03 Процес, аргументи і сигнали](computer-science/programming/js/node/core-concepts/03%20%D0%9F%D1%80%D0%BE%D1%86%D0%B5%D1%81%2C%20%D0%B0%D1%80%D0%B3%D1%83%D0%BC%D0%B5%D0%BD%D1%82%D0%B8%20%D1%96%20%D1%81%D0%B8%D0%B3%D0%BD%D0%B0%D0%BB%D0%B8.md) — `parseArgs`, `env`, `stdin`/`stdout`, коди завершення, `SIGTERM`, лагідне завершення.
- **Дочірні процеси** (2026-12-30): [04 Дочірні процеси](computer-science/programming/js/node/core-concepts/04%20%D0%94%D0%BE%D1%87%D1%96%D1%80%D0%BD%D1%96%20%D0%BF%D1%80%D0%BE%D1%86%D0%B5%D1%81%D0%B8.md) — `spawn`, `execFile`, `exec`, `fork`, впровадження команди, межі часу, обмежена черга.
- **Потоки-воркери** (2026-12-30): [05 Потоки-воркери](computer-science/programming/js/node/core-concepts/05%20%D0%9F%D0%BE%D1%82%D0%BE%D0%BA%D0%B8-%D0%B2%D0%BE%D1%80%D0%BA%D0%B5%D1%80%D0%B8.md) — `worker_threads`, передавання й спільна пам'ять, `Atomics`, група воркерів, межі.
- **Cluster і масштабування** (2026-12-30): [06 Cluster і масштабування](computer-science/programming/js/node/core-concepts/06%20Cluster%20%D1%96%20%D0%BC%D0%B0%D1%81%D1%88%D1%82%D0%B0%D0%B1%D1%83%D0%B2%D0%B0%D0%BD%D0%BD%D1%8F.md) — копії на одному порту, перезапуск, спільний стан, скільки копій, перевантаження.
- **HTTP-сервер без фреймворку** (2026-12-30): [07 HTTP-сервер без фреймворку](computer-science/programming/js/node/core-concepts/07%20HTTP-%D1%81%D0%B5%D1%80%D0%B2%D0%B5%D1%80%20%D0%B1%D0%B5%D0%B7%20%D1%84%D1%80%D0%B5%D0%B9%D0%BC%D0%B2%D0%BE%D1%80%D0%BA%D1%83.md) — `node:http`, тіло запиту, маршрути, проміжні обробники, файли, повільні клієнти.
- **Мережа нижче HTTP** (2026-12-30): [08 Мережа нижче HTTP](computer-science/programming/js/node/core-concepts/08%20%D0%9C%D0%B5%D1%80%D0%B5%D0%B6%D0%B0%20%D0%BD%D0%B8%D0%B6%D1%87%D0%B5%20HTTP.md) — TCP і межі повідомлень, коди помилок, протитиск, сокети Unix, UDP, DNS, TLS.
- **Контекст запиту і спостережуваність** (2026-12-30): [09 Контекст запиту і спостережуваність](computer-science/programming/js/node/core-concepts/09%20%D0%9A%D0%BE%D0%BD%D1%82%D0%B5%D0%BA%D1%81%D1%82%20%D0%B7%D0%B0%D0%BF%D0%B8%D1%82%D1%83%20%D1%96%20%D1%81%D0%BF%D0%BE%D1%81%D1%82%D0%B5%D1%80%D0%B5%D0%B6%D1%83%D0%B2%D0%B0%D0%BD%D1%96%D1%81%D1%82%D1%8C.md) — `AsyncLocalStorage`, журнал із полями, перцентилі, `diagnostics_channel`, профілі.
- **Криптографія і стиснення** (2026-12-30): [10 Криптографія і стиснення](computer-science/programming/js/node/core-concepts/10%20%D0%9A%D1%80%D0%B8%D0%BF%D1%82%D0%BE%D0%B3%D1%80%D0%B0%D1%84%D1%96%D1%8F%20%D1%96%20%D1%81%D1%82%D0%B8%D1%81%D0%BD%D0%B5%D0%BD%D0%BD%D1%8F.md) — випадкове, геш і HMAC, паролі, AES-GCM, підписи, gzip, brotli, zstd.
- **Вбудовані тести Node** (2026-12-30): [11 Вбудовані тести Node](computer-science/programming/js/node/core-concepts/11%20%D0%92%D0%B1%D1%83%D0%B4%D0%BE%D0%B2%D0%B0%D0%BD%D1%96%20%D1%82%D0%B5%D1%81%D1%82%D0%B8%20Node.md) — `node:test`, `assert/strict`, підміни, керований час, покриття.
- **npm і package.json** (2026-12-30): [12 npm і package.json](computer-science/programming/js/node/core-concepts/12%20npm%20%D1%96%20package.json.md) — semver, файл-замок, `npm ci`, скрипти, монорепозиторій, безпека залежностей.
- **Node у продакшні** (2026-12-30): [13 Node у продакшні](computer-science/programming/js/node/core-concepts/13%20Node%20%D1%83%20%D0%BF%D1%80%D0%BE%D0%B4%D0%B0%D0%BA%D1%88%D0%BD%D1%96.md) — терміни, повтори й запобіжник, `/live` і `/ready`, пам'ять, `--permission`, випуск.

### Безпека JavaScript

- **Статус:** повністю покрито (2026-12-30).
- **Де:** [computer-science/programming/js/security](computer-science/programming/js/security/%D0%91%D0%B5%D0%B7%D0%BF%D0%B5%D0%BA%D0%B0%20JavaScript%20%E2%80%94%20%D0%B7%D0%BC%D1%96%D1%81%D1%82.md) — 10 нотаток і зміст, 111 задач.
- **Межа довіри і перевірка даних** (2026-12-30): [01 Межа довіри і перевірка даних](computer-science/programming/js/security/01%20%D0%9C%D0%B5%D0%B6%D0%B0%20%D0%B4%D0%BE%D0%B2%D1%96%D1%80%D0%B8%20%D1%96%20%D0%BF%D0%B5%D1%80%D0%B5%D0%B2%D1%96%D1%80%D0%BA%D0%B0%20%D0%B4%D0%B0%D0%BD%D0%B8%D1%85.md) — розбір замість перевірки, зайві поля, забруднення прототипу, відмова за замовчуванням.
- **XSS** (2026-12-30): [02 XSS](computer-science/programming/js/security/02%20XSS.md) — джерела й стоки, екранування за місцем, адреси, очищення, `setHTML`, затирання DOM.
- **CSP і Trusted Types** (2026-12-30): [03 CSP і Trusted Types](computer-science/programming/js/security/03%20CSP%20%D1%96%20Trusted%20Types.md) — одноразове число, `strict-dynamic`, режим звіту, заборона рядків у стоках, заголовки.
- **Cookie, сесії і CSRF** (2026-12-30): [04 Cookie, сесії і CSRF](computer-science/programming/js/security/04%20Cookie%2C%20%D1%81%D0%B5%D1%81%D1%96%D1%97%20%D1%96%20CSRF.md) — `SameSite`, `__Host-`, сайт і походження, `Sec-Fetch-Site`, токен, CORS, життя сесії.
- **Токени і вхід через інших** (2026-12-30): [05 Токени і вхід через інших](computer-science/programming/js/security/05%20%D0%A2%D0%BE%D0%BA%D0%B5%D0%BD%D0%B8%20%D1%96%20%D0%B2%D1%85%D1%96%D0%B4%20%D1%87%D0%B5%D1%80%D0%B5%D0%B7%20%D1%96%D0%BD%D1%88%D0%B8%D1%85.md) — JWT і його перевірки, токен оновлення, OAuth, PKCE, `state`, passkeys, TOTP.
- **Вікна, рамки і чужі сторінки** (2026-12-30): [06 Вікна, рамки і чужі сторінки](computer-science/programming/js/security/06%20%D0%92%D1%96%D0%BA%D0%BD%D0%B0%2C%20%D1%80%D0%B0%D0%BC%D0%BA%D0%B8%20%D1%96%20%D1%87%D1%83%D0%B6%D1%96%20%D1%81%D1%82%D0%BE%D1%80%D1%96%D0%BD%D0%BA%D0%B8.md) — clickjacking, `sandbox`, `postMessage`, `opener`, ізоляція, перенаправлення.
- **Ін'єкції та серверні діри** (2026-12-30): [07 Ін'єкції та серверні діри](computer-science/programming/js/security/07%20%D0%86%D0%BD%27%D1%94%D0%BA%D1%86%D1%96%D1%97%20%D1%82%D0%B0%20%D1%81%D0%B5%D1%80%D0%B2%D0%B5%D1%80%D0%BD%D1%96%20%D0%B4%D1%96%D1%80%D0%B8.md) — SQL, шляхи, завантаження файлів, SSRF, чужі об'єкти, гонки, журнал.
- **Відмова в обслуговуванні** (2026-12-30): [08 Відмова в обслуговуванні](computer-science/programming/js/security/08%20%D0%92%D1%96%D0%B4%D0%BC%D0%BE%D0%B2%D0%B0%20%D0%B2%20%D0%BE%D0%B1%D1%81%D0%BB%D1%83%D0%B3%D0%BE%D0%B2%D1%83%D0%B2%D0%B0%D0%BD%D0%BD%D1%96.md) — підсилення, регулярні вирази, межі, відро з жетонами, справжня адреса клієнта.
- **Залежності, секрети й чужий код** (2026-12-30): [09 Залежності, секрети й чужий код](computer-science/programming/js/security/09%20%D0%97%D0%B0%D0%BB%D0%B5%D0%B6%D0%BD%D0%BE%D1%81%D1%82%D1%96%2C%20%D1%81%D0%B5%D0%BA%D1%80%D0%B5%D1%82%D0%B8%20%D0%B9%20%D1%87%D1%83%D0%B6%D0%B8%D0%B9%20%D0%BA%D0%BE%D0%B4.md) — ланцюг постачання, `integrity`, секрети, чому `vm` не пісочниця.
- **Безпека як звичка** (2026-12-30): [10 Безпека як звичка](computer-science/programming/js/security/10%20%D0%91%D0%B5%D0%B7%D0%BF%D0%B5%D0%BA%D0%B0%20%D1%8F%D0%BA%20%D0%B7%D0%B2%D0%B8%D1%87%D0%BA%D0%B0.md) — STRIDE, права в одному місці, тести на відмову, журнал дій, що робити після зламу.

### Функціональне програмування в JavaScript

- **Статус:** повністю покрито (2026-12-30).
- **Де:** [computer-science/programming/js/common/functional](computer-science/programming/js/common/functional/%D0%A4%D1%83%D0%BD%D0%BA%D1%86%D1%96%D0%BE%D0%BD%D0%B0%D0%BB%D1%8C%D0%BD%D0%B5%20%D0%BF%D1%80%D0%BE%D0%B3%D1%80%D0%B0%D0%BC%D1%83%D0%B2%D0%B0%D0%BD%D0%BD%D1%8F%20%E2%80%94%20%D0%B7%D0%BC%D1%96%D1%81%D1%82.md) — 7 нотаток і зміст, 70 задач.
- **Функціональне мислення** (2026-12-30): [01 Функціональне мислення](computer-science/programming/js/common/functional/01%20%D0%A4%D1%83%D0%BD%D0%BA%D1%86%D1%96%D0%BE%D0%BD%D0%B0%D0%BB%D1%8C%D0%BD%D0%B5%20%D0%BC%D0%B8%D1%81%D0%BB%D0%B5%D0%BD%D0%BD%D1%8F.md) — дані, обчислення й дії, чисте ядро, варіанти замість прапорців, правила як дані.
- **Незмінні дані й лінзи** (2026-12-30): [02 Незмінні дані й лінзи](computer-science/programming/js/common/functional/02%20%D0%9D%D0%B5%D0%B7%D0%BC%D1%96%D0%BD%D0%BD%D1%96%20%D0%B4%D0%B0%D0%BD%D1%96%20%D0%B9%20%D0%BB%D1%96%D0%BD%D0%B7%D0%B8.md) — спільна структура, заморозка, чернетка як в Immer, лінзи та їхні закони.
- **Option і Result** (2026-12-30): [03 Option і Result](computer-science/programming/js/common/functional/03%20Option%20%D1%96%20Result.md) — очікувані невдачі як значення, усі помилки разом, міст до винятків.
- **Моноїди, функтори, монади** (2026-12-30): [04 Моноїди, функтори, монади](computer-science/programming/js/common/functional/04%20%D0%9C%D0%BE%D0%BD%D0%BE%D1%97%D0%B4%D0%B8%2C%20%D1%84%D1%83%D0%BD%D0%BA%D1%82%D0%BE%D1%80%D0%B8%2C%20%D0%BC%D0%BE%D0%BD%D0%B0%D0%B4%D0%B8.md) — що означають і навіщо закони, `Promise` як майже монада, перевірка законів.
- **Рекурсія, згортки й лінивість** (2026-12-30): [05 Рекурсія, згортки й лінивість](computer-science/programming/js/common/functional/05%20%D0%A0%D0%B5%D0%BA%D1%83%D1%80%D1%81%D1%96%D1%8F%2C%20%D0%B7%D0%B3%D0%BE%D1%80%D1%82%D0%BA%D0%B8%20%D0%B9%20%D0%BB%D1%96%D0%BD%D0%B8%D0%B2%D1%96%D1%81%D1%82%D1%8C.md) — згортка дерева, трамплін, власний стек, нескінченні послідовності.
- **Ефекти як дані** (2026-12-30): [06 Ефекти як дані](computer-science/programming/js/common/functional/06%20%D0%95%D1%84%D0%B5%D0%BA%D1%82%D0%B8%20%D1%8F%D0%BA%20%D0%B4%D0%B0%D0%BD%D1%96.md) — `task` замість проміса, скасування, Reader і State, програма-генератор, журнал.
- **Функціональний стиль у проєкті** (2026-12-30): [07 Функціональний стиль у проєкті](computer-science/programming/js/common/functional/07%20%D0%A4%D1%83%D0%BD%D0%BA%D1%86%D1%96%D0%BE%D0%BD%D0%B0%D0%BB%D1%8C%D0%BD%D0%B8%D0%B9%20%D1%81%D1%82%D0%B8%D0%BB%D1%8C%20%D1%83%20%D0%BF%D1%80%D0%BE%D1%94%D0%BA%D1%82%D1%96.md) — редюсери, події як джерело правди, перевірка властивостей, ціна, межі стилю.

### Патерни в JavaScript

- **Статус:** повністю покрито (2027-01-02): 22 класичні патерни окремими нотатками (Iterator — у структурах даних), сім нотаток понад книгу.
- **Де:** [computer-science/programming/js/patterns](computer-science/programming/js/patterns/%D0%9F%D0%B0%D1%82%D0%B5%D1%80%D0%BD%D0%B8%20%E2%80%94%20%D0%B7%D0%BC%D1%96%D1%81%D1%82.md) — 29 нотаток і зміст, 257 задач.
- **Constructor** (2027-01-02): [constructor.md](computer-science/programming/js/patterns/constructor.md) — що робить `new`, поля й конструктор, перевірки, фабричні методи.
- **Factory** (2027-01-02): [factory.md](computer-science/programming/js/patterns/factory.md) — проста фабрика, Factory Method, Abstract Factory, реєстр, пул.
- **Builder** (2027-01-02): [builder.md](computer-science/programming/js/patterns/builder.md) — кроки й перевірка в кінці, незмінний і типізований будівник.
- **Prototype** (2027-01-02): [prototype.md](computer-science/programming/js/patterns/prototype.md) — копія й делегування, глибина копії, реєстр зразків.
- **Singleton** (2027-01-02): [singleton.md](computer-science/programming/js/patterns/singleton.md) — один, але не глобальний; модуль, перегони, межі єдності.
- **Dependency injection** (2027-01-02): [dependency-injection.md](computer-science/programming/js/patterns/dependency-injection.md) — передавання залежностей, точка складання, контейнер і тривалість життя.
- **Adapter** (2027-01-02): [adapter.md](computer-science/programming/js/patterns/adapter.md) — чужа угода, антикорупційний шар, переклад помилок.
- **Decorator** (2027-01-02): [decorator.md](computer-science/programming/js/patterns/decorator.md) — шари однакового виклику, порядок, кеш і повтори зсередини.
- **Proxy** (2027-01-02): [proxy.md](computer-science/programming/js/patterns/proxy.md) — ліниве, захисне, кешувальне, віддалене; межі `new Proxy`.
- **Facade** (2027-01-02): [facade.md](computer-science/programming/js/patterns/facade.md) — простий вхід, дірява абстракція, сценарій зі збоями.
- **Composite** (2027-01-02): [composite.md](computer-science/programming/js/patterns/composite.md) — дерева, згортка, два напрямки даних, кеш підсумків.
- **Bridge** (2027-01-02): [bridge.md](computer-science/programming/js/patterns/bridge.md) — два незалежні виміри замість `m × n`.
- **Flyweight** (2027-01-02): [flyweight.md](computer-science/programming/js/patterns/flyweight.md) — спільне для багатьох, вимірювання пам'яті.
- **Strategy** (2027-01-02): [strategy.md](computer-science/programming/js/patterns/strategy.md) — змінний спосіб, таблиця функцій, вибір і перевірка.
- **State** (2027-01-02): [state.md](computer-science/programming/js/patterns/state.md) — автомат, таблиця переходів, неможливі стани.
- **Command** (2027-01-02): [command.md](computer-science/programming/js/patterns/command.md) — дія як дані: скасування, черга, макрос.
- **Observer** (2027-01-02): [observer.md](computer-science/programming/js/patterns/observer.md) — розсилання без пасток, сховище, глюки й сигнали, витоки.
- **Mediator** (2027-01-02): [mediator.md](computer-science/programming/js/patterns/mediator.md) — правила взаємодії в центрі, оркестрація.
- **Chain of responsibility** (2027-01-02): [chain-of-responsibility.md](computer-science/programming/js/patterns/chain-of-responsibility.md) — обробники списком, middleware.
- **Template method** (2027-01-02): [template-method.md](computer-science/programming/js/patterns/template-method.md) — каркас із пропусками, класи й функції.
- **Memento** (2027-01-02): [memento.md](computer-science/programming/js/patterns/memento.md) — знімки, версії, обмеження історії.
- **Visitor** (2027-01-02): [visitor.md](computer-science/programming/js/patterns/visitor.md) — операції окремо від видів, обхід без рекурсії.
- **Interpreter** (2027-01-02): [interpreter.md](computer-science/programming/js/patterns/interpreter.md) — дерево й виконавці, розбір виразів, паливо, компіляція в замикання.
- **Null object** (2027-01-02): [null-object.md](computer-science/programming/js/patterns/null-object.md) — нейтральна поведінка і коли вона шкодить.
- **Repository** (2027-01-02): [repository.md](computer-science/programming/js/patterns/repository.md) — агрегати, Unit of Work, Identity Map, оптимістичні версії.
- **Specification** (2027-01-02): [specification.md](computer-science/programming/js/patterns/specification.md) — умова як дані, SQL, пояснення, `NULL`.
- **Plugin** (2027-01-02): [plugin.md](computer-science/programming/js/patterns/plugin.md) — гачки, порядок, життя, помилки й ізоляція плагінів.
- **Choosing patterns** (2027-01-02): [choosing-patterns.md](computer-science/programming/js/patterns/choosing-patterns.md) — сили, ціна, правило трьох, перебудова, антипатерни.
- **Patterns project** (2027-01-02): [patterns-project.md](computer-science/programming/js/patterns/patterns-project.md) — редактор схем: команди, історія, автомат миші, плагіни, файли.

### JavaScript зсередини

- **Статус:** повністю покрито (2026-12-30).
- **Де:** [computer-science/programming/js/language](computer-science/programming/js/language/%D0%9C%D0%BE%D0%B2%D0%B0%20%D0%B7%D1%81%D0%B5%D1%80%D0%B5%D0%B4%D0%B8%D0%BD%D0%B8%20%E2%80%94%20%D0%B7%D0%BC%D1%96%D1%81%D1%82.md) — 9 нотаток і зміст, 86 задач.
- **Як читати специфікацію** (2026-12-30): [01 Як читати специфікацію](computer-science/programming/js/language/01%20%D0%AF%D0%BA%20%D1%87%D0%B8%D1%82%D0%B0%D1%82%D0%B8%20%D1%81%D0%BF%D0%B5%D1%86%D0%B8%D1%84%D1%96%D0%BA%D0%B0%D1%86%D1%96%D1%8E.md) — запис алгоритмів, `?` і `!`, записи завершення, шпигун на `Proxy`.
- **Посилання, слоти й особливі об'єкти** (2026-12-30): [02 Посилання, слоти й особливі об'єкти](computer-science/programming/js/language/02%20%D0%9F%D0%BE%D1%81%D0%B8%D0%BB%D0%B0%D0%BD%D0%BD%D1%8F%2C%20%D1%81%D0%BB%D0%BE%D1%82%D0%B8%20%D0%B9%20%D0%BE%D1%81%D0%BE%D0%B1%D0%BB%D0%B8%D0%B2%D1%96%20%D0%BE%D0%B1%27%D1%94%D0%BA%D1%82%D0%B8.md) — звідки `this`, порядок присвоєння, перевірка справжності, 11 внутрішніх методів.
- **Граматика й ранні помилки** (2026-12-30): [03 Граматика й ранні помилки](computer-science/programming/js/language/03%20%D0%93%D1%80%D0%B0%D0%BC%D0%B0%D1%82%D0%B8%D0%BA%D0%B0%20%D0%B9%20%D1%80%D0%B0%D0%BD%D0%BD%D1%96%20%D0%BF%D0%BE%D0%BC%D0%B8%D0%BB%D0%BA%D0%B8.md) — крапка з комою, якої немає, покривна граматика, строгий режим, Annex B.
- **Світи, агенти й завдання** (2026-12-30): [04 Світи, агенти й завдання](computer-science/programming/js/language/04%20%D0%A1%D0%B2%D1%96%D1%82%D0%B8%2C%20%D0%B0%D0%B3%D0%B5%D0%BD%D1%82%D0%B8%20%D0%B9%20%D0%B7%D0%B0%D0%B2%D0%B4%D0%B0%D0%BD%D0%BD%D1%8F.md) — кілька `Array`, межа мови й господаря, такти промісів, спільна пам'ять.
- **Від тексту до виконання** (2026-12-30): [05 Від тексту до виконання](computer-science/programming/js/language/05%20%D0%92%D1%96%D0%B4%20%D1%82%D0%B5%D0%BA%D1%81%D1%82%D1%83%20%D0%B4%D0%BE%20%D0%B2%D0%B8%D0%BA%D0%BE%D0%BD%D0%B0%D0%BD%D0%BD%D1%8F.md) — ліниве читання, кеш коду, байткод, що стандарт не обіцяє.
- **Як змінюється мова** (2026-12-30): [06 Як змінюється мова](computer-science/programming/js/language/06%20%D0%AF%D0%BA%20%D0%B7%D0%BC%D1%96%D0%BD%D1%8E%D1%94%D1%82%D1%8C%D1%81%D1%8F%20%D0%BC%D0%BE%D0%B2%D0%B0.md) — стадії TC39, редакції, поліфіли, «не зламати веб», Test262.
- **Метапрограмування** (2026-12-30): [07 Метапрограмування](computer-science/programming/js/language/07%20%D0%9C%D0%B5%D1%82%D0%B0%D0%BF%D1%80%D0%BE%D0%B3%D1%80%D0%B0%D0%BC%D1%83%D0%B2%D0%B0%D0%BD%D0%BD%D1%8F.md) — чотири рівні, фабрики класів, делегування, реєстрація, ціна магії.
- **Код, що пише код** (2026-12-30): [08 Код, що пише код](computer-science/programming/js/language/08%20%D0%9A%D0%BE%D0%B4%2C%20%D1%89%D0%BE%20%D0%BF%D0%B8%D1%88%D0%B5%20%D0%BA%D0%BE%D0%B4.md) — `new Function`, безпечна вставка, генератор файлів, шаблони.
- **Декоратори й мови всередині мови** (2026-12-30): [09 Декоратори й мови всередині мови](computer-science/programming/js/language/09%20%D0%94%D0%B5%D0%BA%D0%BE%D1%80%D0%B0%D1%82%D0%BE%D1%80%D0%B8%20%D0%B9%20%D0%BC%D0%BE%D0%B2%D0%B8%20%D0%B2%D1%81%D0%B5%D1%80%D0%B5%D0%B4%D0%B8%D0%BD%D1%96%20%D0%BC%D0%BE%D0%B2%D0%B8.md) — декоратор без синтаксису, мітки, теговані шаблони, функція-запит.

### Власні інструменти на JavaScript

- **Статус:** повністю покрито (2026-12-30).
- **Де:** [computer-science/programming/js/own-tools](computer-science/programming/js/own-tools/%D0%92%D0%BB%D0%B0%D1%81%D0%BD%D1%96%20%D1%96%D0%BD%D1%81%D1%82%D1%80%D1%83%D0%BC%D0%B5%D0%BD%D1%82%D0%B8%20%E2%80%94%20%D0%B7%D0%BC%D1%96%D1%81%D1%82.md) — 12 нотаток, зміст і робочий код, 99 задач.
- **Лексер** (2026-12-30): [01 Лексер](computer-science/programming/js/own-tools/01%20%D0%9B%D0%B5%D0%BA%D1%81%D0%B5%D1%80.md) — токени, липка регулярка, місце помилки, чого лексер не бачить.
- **Парсер** (2026-12-30): [02 Парсер](computer-science/programming/js/own-tools/02%20%D0%9F%D0%B0%D1%80%D1%81%D0%B5%D1%80.md) — рекурсивний спуск, сила зв'язування, стрілки, повідомлення про помилки.
- **Області видимості** (2026-12-30): [03 Області видимості](computer-science/programming/js/own-tools/03%20%D0%9E%D0%B1%D0%BB%D0%B0%D1%81%D1%82%D1%96%20%D0%B2%D0%B8%D0%B4%D0%B8%D0%BC%D0%BE%D1%81%D1%82%D1%96.md) — оголошення, згадки, захоплені змінні, безпечне перейменування.
- **Інтерпретатор** (2026-12-30): [04 Інтерпретатор](computer-science/programming/js/own-tools/04%20%D0%86%D0%BD%D1%82%D0%B5%D1%80%D0%BF%D1%80%D0%B5%D1%82%D0%B0%D1%82%D0%BE%D1%80.md) — середовище, замикання, записи завершення, обмеження чужого коду, патерн Interpreter.
- **Байткод і власна машина** (2026-12-30): [05 Байткод і власна машина](computer-science/programming/js/own-tools/05%20%D0%91%D0%B0%D0%B9%D1%82%D0%BA%D0%BE%D0%B4%20%D1%96%20%D0%B2%D0%BB%D0%B0%D1%81%D0%BD%D0%B0%20%D0%BC%D0%B0%D1%88%D0%B8%D0%BD%D0%B0.md) — компілятор із латками, кадри, винятки, пауза, налагоджувач.
- **Друкар і форматувальник** (2026-12-30): [06 Друкар і форматувальник](computer-science/programming/js/own-tools/06%20%D0%94%D1%80%D1%83%D0%BA%D0%B0%D1%80%20%D1%96%20%D1%84%D0%BE%D1%80%D0%BC%D0%B0%D1%82%D1%83%D0%B2%D0%B0%D0%BB%D1%8C%D0%BD%D0%B8%D0%BA.md) — дужки, мова документів, коментарі, кодмоди.
- **Карти коду** (2026-12-30): [07 Карти коду](computer-science/programming/js/own-tools/07%20%D0%9A%D0%B0%D1%80%D1%82%D0%B8%20%D0%BA%D0%BE%D0%B4%D1%83.md) — VLQ, різниці, пошук місця, складання карт, перевірка в Node.
- **Лінтер** (2026-12-30): [08 Лінтер](computer-science/programming/js/own-tools/08%20%D0%9B%D1%96%D0%BD%D1%82%D0%B5%D1%80.md) — правила за деревом і областями, виправлення, приглушення, власне правило.
- **Мініфікатор** (2026-12-30): [09 Мініфікатор](computer-science/programming/js/own-tools/09%20%D0%9C%D1%96%D0%BD%D1%96%D1%84%D1%96%D0%BA%D0%B0%D1%82%D0%BE%D1%80.md) — згортання сталих, мертвий код, короткі імена, коли перетворення законне.
- **Збирач** (2026-12-30): [10 Збирач](computer-science/programming/js/own-tools/10%20%D0%97%D0%B1%D0%B8%D1%80%D0%B0%D1%87.md) — граф, порядок, спільна область, струшування, кола.
- **Плагіни й сервер розробки** (2026-12-30): [11 Плагіни й сервер розробки](computer-science/programming/js/own-tools/11%20%D0%9F%D0%BB%D0%B0%D0%B3%D1%96%D0%BD%D0%B8%20%D0%B9%20%D1%81%D0%B5%D1%80%D0%B2%D0%B5%D1%80%20%D1%80%D0%BE%D0%B7%D1%80%D0%BE%D0%B1%D0%BA%D0%B8.md) — load і transform, сталі збірки, кеш, гаряча заміна, частини.
- **Перевірка інструментів** (2026-12-30): [12 Перевірка інструментів](computer-science/programming/js/own-tools/12%20%D0%9F%D0%B5%D1%80%D0%B5%D0%B2%D1%96%D1%80%D0%BA%D0%B0%20%D1%96%D0%BD%D1%81%D1%82%D1%80%D1%83%D0%BC%D0%B5%D0%BD%D1%82%D1%96%D0%B2.md) — закони, випадкові програми, навмисна поломка, зменшення.

### Цикли в JavaScript

- **Статус:** повністю покрито (2026-12-30).
- **Де:** [computer-science/programming/js/common/loops](computer-science/programming/js/common/loops/Цикли%20у%20JavaScript%20—%20зміст.md) — 8 нотаток і зміст, 169 задач.

- **Цикли for, while і do…while** (2026-12-30): [01 Цикли for, while і do…while.md](computer-science/programming/js/common/loops/01%20Цикли%20for,%20while%20і%20do…while.md) — порядок виконання, межі, дробовий крок, нескінченний цикл, `let` і `var`.
- **break, continue, мітки і вкладені цикли** (2026-12-30): [02 break, continue, мітки і вкладені цикли.md](computer-science/programming/js/common/loops/02%20break,%20continue,%20мітки%20і%20вкладені%20цикли.md) — виходи, мітки, пари, `switch` і `finally` у циклі.
- **Цикл for…in** (2026-12-30): [03 Цикл for…in.md](computer-science/programming/js/common/loops/03%20Цикл%20for…in.md) — ключі, прототипи, порядок, зміни під час обходу.
- **Цикл for…of** (2026-12-30): [04 Цикл for…of.md](computer-science/programming/js/common/loops/04%20Цикл%20for…of.md) — протокол, закриття, зміни під час обходу, свої послідовності.
- **Цикл чи метод масиву** (2026-12-30): [05 Цикл чи метод масиву.md](computer-science/programming/js/common/loops/05%20Цикл%20чи%20метод%20масиву.md) — відповідники, `forEach`, `reduce`, ліниві помічники, правила вибору.
- **Асинхронні цикли** (2026-12-30): [06 Асинхронні цикли.md](computer-science/programming/js/common/loops/06%20Асинхронні%20цикли.md) — черга, разом, обмежена одночасність, `for await`, повтори, скасування.
- **Як писати цикли без помилок** (2026-12-30): [07 Як писати цикли без помилок.md](computer-science/programming/js/common/loops/07%20Як%20писати%20цикли%20без%20помилок.md) — інваріант, скінченність, двійковий пошук, два вказівники, вікно, складність, рекурсія.
- **Цикли зсередини** (2026-12-30): [08 Цикли зсередини.md](computer-science/programming/js/common/loops/08%20Цикли%20зсередини.md) — оточення на кожен оберт, значення завершення, байткод, OSR, міфи про швидкість.

### Колбеки в JavaScript

- **Статус:** повністю покрито (2026-12-26).
- **Де:** [callbacks.md](computer-science/programming/js/common/callbacks/callbacks.md) — одна велика нотатка й 80 задач.

- **Колбеки** (2026-12-26): [callbacks.md](computer-science/programming/js/common/callbacks/callbacks.md) — договір колбека, синхронні й асинхронні, «помилка першою», Zalgo, послідовно й паралельно, `once` і таймаут, `promisify`, події, debounce і throttle, стек, TypeScript і React.
- **Колбеки, доповнення** (2026-12-29): там само — договір порівнювача, фази циклу подій, `async`-колбек без нагляду, черга й зворотний тиск, `handleEvent`, події як ітератор, втрата контексту, `next` і middleware, скасування, шлях від генератора до `await`, колбеки браузера, тести з підробленим часом, налагодження й безпека.

### Асинхронний код у JavaScript

- **Статус:** повністю покрито (2026-12-29).
- **Де:** [asynchronous.md](computer-science/programming/js/common/asynchronous/asynchronous.md) — одна велика нотатка й 70 задач.

- **Асинхронний код** (2026-12-29): [asynchronous.md](computer-science/programming/js/common/asynchronous/asynchronous.md) — цикл подій, стани проміса й прив'язування, `then`/`catch`/`finally`, такти мікрозадач, `async`/`await`, необроблені відхилення, комбінатори, граф залежностей, обмежена одночасність і семафор, гонки й замок, скасування й структурована конкурентність, таймаути й повтори, асинхронні генератори, `await using`, воркери, `fetch`, власний проміс, тести.

### WebAssembly

- **Статус:** повністю покрито (2026-12-29).
- **Де:** [computer-science/programming/assembly/webassembly](computer-science/programming/assembly/webassembly/WebAssembly%20—%20зміст.md) — 22 нотатки, зміст і 1100 задач; стара нотатка `webassembly.md` замінена ними.

- **Що таке WebAssembly** (2026-12-29): [01 Що таке WebAssembly.md](computer-science/programming/assembly/webassembly/01%20Що%20таке%20WebAssembly.md) — задачі, які він розв'язує, модуль і хост, порівняння з JavaScript, історія, версії 1.0–3.0, підтримка.
- **Інструменти** (2026-12-29): [02 Інструменти і перший модуль.md](computer-science/programming/assembly/webassembly/02%20Інструменти%20і%20перший%20модуль.md) — WAT, wabt, binaryen, збирання й запуск, дизасемблер, імпорти, типові помилки першого модуля.
- **Числа** (2026-12-29): [03 Числа й арифметика у Wasm.md](computer-science/programming/assembly/webassembly/03%20Числа%20й%20арифметика%20у%20Wasm.md) — чотири числові типи, завертання, операції зі знаком і без, зсуви, дробові числа, перетворення, `BigInt`.
- **Стек і функції** (2026-12-29): [04 Стек, функції й локальні змінні.md](computer-science/programming/assembly/webassembly/04%20Стек,%20функції%20й%20локальні%20змінні.md) — стекова машина, складений запис, параметри, `local.tee`, глобальні змінні, кілька результатів, рекурсія.
- **Керування потоком** (2026-12-29): [05 Керування потоком у Wasm.md](computer-science/programming/assembly/webassembly/05%20Керування%20потоком%20у%20Wasm.md) — блоки, цикли, `br`, `br_if`, `br_table`, `select`, структурованість замість `goto`.
- **Лінійна пам'ять** (2026-12-29): [06 Лінійна пам'ять.md](computer-science/programming/assembly/webassembly/06%20Лінійна%20пам'ять.md) — сторінки, адреси й зсуви, вирівнювання, порядок байтів, сегменти даних, розподілювач, ріст і від'єднання буфера, 64-бітна пам'ять.
- **Таблиці** (2026-12-29): [07 Таблиці й непрямі виклики.md](computer-science/programming/assembly/webassembly/07%20Таблиці%20й%20непрямі%20виклики.md) — `funcref`, `call_indirect`, перевірка типу, колбеки, `externref`, динамічне компонування.
- **Бінарний формат** (2026-12-29): [08 Бінарний формат wasm.md](computer-science/programming/assembly/webassembly/08%20Бінарний%20формат%20wasm.md) — заголовок, секції, LEB128, розбір і створення модуля вручну, власні секції.
- **Безпека** (2026-12-29): [09 Валідація, пастки й безпека.md](computer-science/programming/assembly/webassembly/09%20Валідація,%20пастки%20й%20безпека.md) — перевірка типів стека, види пасток, ізоляція, що лишається вразливим, повторний вхід, обмеження ресурсів.
- **JavaScript API** (2026-12-29): [10 WebAssembly JavaScript API.md](computer-science/programming/assembly/webassembly/10%20WebAssembly%20JavaScript%20API.md) — завантаження потоком, модуль та екземпляр, пам'ять, таблиці, глобальні змінні, помилки, worker-и, CSP, вбудовані рядкові функції.
- **Рядки й структури** (2026-12-29): [11 Рядки й структури між JS і Wasm.md](computer-science/programming/assembly/webassembly/11%20Рядки%20й%20структури%20між%20JS%20і%20Wasm.md) — UTF-8, вказівник і довжина, володіння, масиви, структури, дескриптори об'єктів, `externref`, ціна копій.
- **C і C++** (2026-12-29): [12 C і C++ у Wasm.md](computer-science/programming/assembly/webassembly/12%20C%20і%20C++%20у%20Wasm.md) — clang без бібліотек, WASI SDK, Emscripten, карта пам'яті й тіньовий стек, реактор, винятки C++, перенесення бібліотек.
- **Інші мови** (2026-12-29): [13 Rust, AssemblyScript та інші мови.md](computer-science/programming/assembly/webassembly/13%20Rust,%20AssemblyScript%20та%20інші%20мови.md) — `wasm-bindgen`, профіль для малого файлу, AssemblyScript і збирачі, Go, Kotlin, C#, Python, вибір мови.
- **Рушії і продуктивність** (2026-12-29): [14 Рушії і продуктивність Wasm.md](computer-science/programming/assembly/webassembly/14%20Рушії%20і%20продуктивність%20Wasm.md) — Liftoff і TurboFan, перевірка меж апаратурою, ціна межі, закон Амдала, чесні виміри, швидкий старт.
- **SIMD** (2026-12-29): [15 SIMD у Wasm.md](computer-science/programming/assembly/webassembly/15%20SIMD%20у%20Wasm.md) — `v128`, насичення, маски, хвіст, `bitmask`, перестановки, вбудовані функції C, послаблений SIMD.
- **Потоки** (2026-12-29): [16 Потоки й атомарні операції.md](computer-science/programming/assembly/webassembly/16%20Потоки%20й%20атомарні%20операції.md) — спільна пам'ять, гонки, `cmpxchg`, м'ютекс із `wait` і `notify`, головний потік, COOP і COEP.
- **Винятки, хвостові виклики, JSPI** (2026-12-29): [17 Винятки, хвостові виклики і JSPI.md](computer-science/programming/assembly/webassembly/17%20Винятки,%20хвостові%20виклики%20і%20JSPI.md) — мітки, `try_table`, `exnref`, `return_call`, призупинення на промісі, Asyncify, перемикання стеків.
- **WasmGC** (2026-12-29): [18 Збирач сміття WasmGC.md](computer-science/programming/assembly/webassembly/18%20Збирач%20сміття%20WasmGC.md) — структури, масиви, рекурсивні типи, підтипи, приведення, `i31`, непрозорість для JavaScript, цикли через межу.
- **WASI** (2026-12-29): [19 WASI.md](computer-science/programming/assembly/webassembly/19%20WASI.md) — права-об'єкти, видані теки, `fd_write` на рівні байтів, заглушка для браузера, версії 0.1, 0.2, 0.3.
- **Компонентна модель** (2026-12-29): [20 Компонентна модель.md](computer-science/programming/assembly/webassembly/20%20Компонентна%20модель.md) — WIT, світи, канонічний ABI вручну, ресурси, складання компонентів, `jco`, стан стандарту.
- **Налагодження і розмір** (2026-12-29): [21 Налагодження і розмір модуля.md](computer-science/programming/assembly/webassembly/21%20Налагодження%20і%20розмір%20модуля.md) — секція `name`, DWARF, читання пасток, пошук псування пам'яті, прихований `wasm-opt` у clang, зменшення файлу.
- **Обробка зображень** (2026-12-29): [22 Практика — обробка зображень.md](computer-science/programming/assembly/webassembly/22%20Практика%20—%20обробка%20зображень.md) — ядро на C із ковзною сумою, обгортка, тести з еталоном, worker, сторінка, порівняння з JavaScript.

### ARM64

- **Статус:** повністю покрито (2026-12-29).
- **Де:** [computer-science/programming/assembly/arm64](computer-science/programming/assembly/arm64/ARM64%20—%20зміст.md) — 22 нотатки, зміст і 1100 задач; стара нотатка `arm64.md` замінена ними.

- **Що таке ARM64** (2026-12-29): [01 Що таке ARM64.md](computer-science/programming/assembly/arm64/01%20Що%20таке%20ARM64.md) — архітектура й процесори, регістри, load/store, порівняння з x86, як читати інструкцію, Rosetta.
- **Перша програма** (2026-12-29): [02 Перша програма на асемблері.md](computer-science/programming/assembly/arm64/02%20Перша%20програма%20на%20асемблері.md) — збирання, директиви, розділи, мітки, макроси, код завершення, відмінності macOS і Linux.
- **Регістри й арифметика** (2026-12-29): [03 Регістри й арифметика ARM64.md](computer-science/programming/assembly/arm64/03%20Регістри%20й%20арифметика%20ARM64.md) — `x` і `w`, `madd`, `msub`, ділення без винятків, перенесення, 128 бітів, переповнення.
- **Константи й адреси** (2026-12-29): [04 Константи й адреси ARM64.md](computer-science/programming/assembly/arm64/04%20Константи%20й%20адреси%20ARM64.md) — `movz`, `movk`, `movn`, логічні візерунки, літеральний пул, `adrp`, GOT, дальність переходів.
- **Бітові операції** (2026-12-29): [05 Бітові операції ARM64.md](computer-science/programming/assembly/arm64/05%20Бітові%20операції%20ARM64.md) — маски, зсуви, `ubfx`, `bfi`, розширення, `clz`, `rbit`, `rev`, підрахунок одиниць, `tbz`.
- **Пам'ять** (2026-12-29): [06 Пам'ять і режими адресації ARM64.md](computer-science/programming/assembly/arm64/06%20Пам'ять%20і%20режими%20адресації%20ARM64.md) — розміри звернень, індексація до й після, `ldp`, порядок байтів, вирівнювання, виняток доступу.
- **Умови** (2026-12-29): [07 Умови й розгалуження ARM64.md](computer-science/programming/assembly/arm64/07%20Умови%20й%20розгалуження%20ARM64.md) — NZCV, умови зі знаком і без, `cbz`, `csel`, `ccmp`, коли перехід дорогий.
- **Цикли й рядки** (2026-12-29): [08 Цикли, масиви й рядки ARM64.md](computer-science/programming/assembly/arm64/08%20Цикли,%20масиви%20й%20рядки%20ARM64.md) — форми циклів, пошук, двійковий пошук, рядки, розбір чисел, сортування, розгортання.
- **Функції і стек** (2026-12-29): [09 Функції і стек ARM64.md](computer-science/programming/assembly/arm64/09%20Функції%20і%20стек%20ARM64.md) — AAPCS64, збережувані регістри, кадр, рекурсія, хвостовий виклик, структури, відмінності Apple.
- **Асемблер і C** (2026-12-29): [10 Асемблер разом із C.md](computer-science/programming/assembly/arm64/10%20Асемблер%20разом%20із%20C.md) — окремі файли, `.S`, вбудований асемблер з обмеженнями, системні регістри, intrinsics.
- **Структури й таблиці** (2026-12-29): [11 Структури й таблиці переходів ARM64.md](computer-science/programming/assembly/arm64/11%20Структури%20й%20таблиці%20переходів%20ARM64.md) — зсуви полів, масиви структур, списки, `switch`, вказівники на функції, віртуальні методи.
- **Дробові числа** (2026-12-29): [12 Дробові числа ARM64.md](computer-science/programming/assembly/arm64/12%20Дробові%20числа%20ARM64.md) — `s` і `d`, перетворення, порівняння з NaN, `fmadd`, порядок додавань, затримки.
- **NEON** (2026-12-29): [13 NEON і розширення ARM64.md](computer-science/programming/assembly/arm64/13%20NEON%20і%20розширення%20ARM64.md) — доріжки, згортка, маски, `strlen` по 16 байтів, насичення, `tbl`, `sdot`, AES і CRC, SVE, SME.
- **Атомарні операції** (2026-12-29): [14 Атомарні операції ARM64.md](computer-science/programming/assembly/arm64/14%20Атомарні%20операції%20ARM64.md) — `ldxr`/`stxr`, LSE, слабка модель, `ldar`/`stlr`, бар'єри, замок, хибне спільне використання.
- **Кодування** (2026-12-29): [15 Кодування інструкцій ARM64.md](computer-science/programming/assembly/arm64/15%20Кодування%20інструкцій%20ARM64.md) — поля 32-бітного слова, логічні константи, дальність, релокації, маленький JIT.
- **Читання коду** (2026-12-29): [16 Читання коду компілятора.md](computer-science/programming/assembly/arm64/16%20Читання%20коду%20компілятора.md) — словник фраз, ділення множенням, формула замість циклу, невизначена поведінка, відновлення програми.
- **Налагодження** (2026-12-29): [17 Налагодження в lldb.md](computer-science/programming/assembly/arm64/17%20Налагодження%20в%20lldb.md) — огляд без запуску, команди сеансу, сигнали, власний звіт про падіння, `atos`, санітайзери.
- **Системні виклики** (2026-12-29): [18 Системні виклики ARM64.md](computer-science/programming/assembly/arm64/18%20Системні%20виклики%20ARM64.md) — `svc` у Linux і macOS, помилки, часткові записи, `mmap`, ціна переходу в ядро.
- **Продуктивність** (2026-12-29): [19 Продуктивність ARM64.md](computer-science/programming/assembly/arm64/19%20Продуктивність%20ARM64.md) — затримка й пропускна здатність, ланцюги, переходи, кеш, чесні виміри, порядок прискорення.
- **Захист коду** (2026-12-29): [20 Захист коду ARM64.md](computer-science/programming/assembly/arm64/20%20Захист%20коду%20ARM64.md) — ROP, W^X, ASLR, канарки, PAC, BTI, MTE, сталий час, прапорці збирання.
- **Рівні привілеїв** (2026-12-29): [21 Рівні привілеїв і віртуальна пам'ять ARM64.md](computer-science/programming/assembly/arm64/21%20Рівні%20привілеїв%20і%20віртуальна%20пам'ять%20ARM64.md) — EL0–EL3, вектори, `ESR`, таблиці сторінок, TLB, пристрої, перемикання контексту, старт машини.
- **Бібліотека рядків** (2026-12-29): [22 Практика — бібліотека рядків на асемблері.md](computer-science/programming/assembly/arm64/22%20Практика%20—%20бібліотека%20рядків%20на%20асемблері.md) — договір, проста й NEON-версії, копіювання внахлест, тести зі сторожовою сторінкою, архів.

### Мова C

- **Статус:** повністю покрито (2026-12-31).
- **Де:** [computer-science/programming/c](computer-science/programming/c/C%20—%20зміст.md) — 35 нотаток, зміст і 1005 задач; нотатки 01–17 пронумеровано, 18–35 нові.

- **Огляд мови** (2026-12-04): [01-c-overview.md](computer-science/programming/c/01-c-overview.md) — перша програма, `main`, коди виходу, чим C відрізняється від інших мов.
- **Збирання програми** (2026-12-04): [02-compilation-and-toolchain.md](computer-science/programming/c/02-compilation-and-toolchain.md) — етапи, об'єктні файли, прапорці, санітайзери.
- **Типи даних** (2026-12-04): [03-data-types.md](computer-science/programming/c/03-data-types.md) — розміри, переповнення, дробові числа, неявні перетворення.
- **Оператори й вирази** (2026-12-04): [04-operators-and-expressions.md](computer-science/programming/c/04-operators-and-expressions.md) — пріоритет, біти, порядок обчислення.
- **Керування** (2026-12-04): [05-control-flow.md](computer-science/programming/c/05-control-flow.md) — `if`, `switch`, цикли, `goto`.
- **Функції** (2026-12-04): [06-functions.md](computer-science/programming/c/06-functions.md) — прототипи, передача за значенням, рекурсія.
- **Вказівники** (2026-12-04): [07-pointers.md](computer-science/programming/c/07-pointers.md) — адреси, арифметика, `void *`, `const`, `T **`.
- **Масиви** (2026-12-04): [08-arrays.md](computer-science/programming/c/08-arrays.md) — розпад до вказівника, багатовимірні, VLA.
- **Рядки** (2026-12-04): [09-strings.md](computer-science/programming/c/09-strings.md) — `<string.h>`, безпечне копіювання, перетворення.
- **Динамічна пам'ять** (2026-12-04): [10-dynamic-memory.md](computer-science/programming/c/10-dynamic-memory.md) — `malloc`, `free`, володіння, витоки.
- **Структури, об'єднання, переліки** (2026-12-04): [11-structs-unions-enums.md](computer-science/programming/c/11-structs-unions-enums.md) — вирівнювання, `union`, непрозорі типи.
- **Вказівники на функції** (2026-12-04): [12-function-pointers-and-declarations.md](computer-science/programming/c/12-function-pointers-and-declarations.md) — колбеки, складні оголошення.
- **Препроцесор** (2026-12-04): [13-preprocessor.md](computer-science/programming/c/13-preprocessor.md) — макроси, умовна компіляція, X-макроси, `_Generic`.
- **Область видимості й зв'язування** (2026-12-04): [14-scope-lifetime-linkage.md](computer-science/programming/c/14-scope-lifetime-linkage.md) — `static`, `extern`, час життя.
- **Програми з кількох файлів** (2026-12-04): [15-header-files-and-multi-file-programs.md](computer-science/programming/c/15-header-files-and-multi-file-programs.md) — заголовки, стражі, модулі.
- **Makefile і бібліотеки** (2026-12-04): [16-makefiles-and-libraries.md](computer-science/programming/c/16-makefiles-and-libraries.md) — правила, статичні й динамічні бібліотеки, CMake.
- **Введення-виведення** (2026-12-04): [17-input-output.md](computer-science/programming/c/17-input-output.md) — `printf`, `scanf`, файли, буферизація.
- **Невизначена поведінка** (2026-12-31): [18-undefined-behavior.md](computer-science/programming/c/18-undefined-behavior.md) — що обіцяє стандарт, як компілятор на неї спирається, псевдонімування, перевірки до дії.
- **Сучасна C: C23** (2026-12-31): [19-modern-c23.md](computer-science/programming/c/19-modern-c23.md) — `nullptr`, `constexpr`, `typeof`, атрибути, `enum` з типом, `ckd_add`, `#embed`.
- **Обробка помилок** (2026-12-31): [20-error-handling.md](computer-science/programming/c/20-error-handling.md) — коди, `errno`, прибирання через `goto`, контекст, що робити з `malloc`.
- **Байти й двійкові формати** (2026-12-31): [21-bytes-and-binary-formats.md](computer-science/programming/c/21-bytes-and-binary-formats.md) — порядок, серіалізація, розбір із межами, varint, CRC.
- **Структури даних для будь-якого типу** (2026-12-31): [22-generic-data-structures.md](computer-science/programming/c/22-generic-data-structures.md) — макроси, вбудований список, хеш-таблиця.
- **Алокатори** (2026-12-31): [23-allocators.md](computer-science/programming/c/23-allocators.md) — Арена, пул, власний `malloc`, вирівнювання, роздроблення.
- **Тести й налагодження** (2026-12-31): [24-testing-and-debugging.md](computer-science/programming/c/24-testing-and-debugging.md) — Тести без бібліотек, санітайзери, покриття, фаззинг, налагоджувач, метод пошуку.
- **Швидкий код** (2026-12-31): [25-performance.md](computer-science/programming/c/25-performance.md) — вимірювання, кеш, структура масивів, `restrict`, векторизація.
- **Файли й дескриптори** (2026-12-31): [26-files-and-descriptors.md](computer-science/programming/c/26-files-and-descriptors.md) — `open`, `read`, `write`, часткові записи, `mmap`, `fsync`, заміна файлу без втрат.
- **Процеси й канали** (2026-12-31): [27-processes-and-pipes.md](computer-science/programming/c/27-processes-and-pipes.md) — `fork`, `exec`, `wait`, зомбі, канали, перенаправлення.
- **Сигнали** (2026-12-31): [28-signals.md](computer-science/programming/c/28-signals.md) — `sigaction`, безпечні обробники, труба до себе, коректне завершення.
- **Потоки** (2026-12-31): [29-threads.md](computer-science/programming/c/29-threads.md) — гонки, м'ютекси, взаємне блокування, умовні змінні, черга.
- **Атомарні операції** (2026-12-31): [30-atomics.md](computer-science/programming/c/30-atomics.md) — Атомарні операції, порядки пам'яті, CAS, черга без замка.
- **Сокети** (2026-12-31): [31-sockets.md](computer-science/programming/c/31-sockets.md) — TCP і UDP, межі повідомлень, `poll`, багато клієнтів в одному потоці.
- **Безпечний код** (2026-12-31): [32-secure-c.md](computer-science/programming/c/32-secure-c.md) — межа довіри, класи помилок, секрети, захисна збірка.
- **ABI та інші мови** (2026-12-31): [33-abi-and-interop.md](computer-science/programming/c/33-abi-and-interop.md) — ABI, символи, `dlopen`, плагіни, виклик із Python, сумісність версій.
- **Проєкт: оболонка** (2026-12-31): [34-project-shell.md](computer-science/programming/c/34-project-shell.md) — власна оболонка з конвеєрами й перенаправленнями.
- **Проєкт: сховище** (2026-12-31): [35-project-key-value-store.md](computer-science/programming/c/35-project-key-value-store.md) — сховище «ключ — значення», що переживає збій.

### Python

- **Статус:** повністю покрито (2026-12-31).
- **Де:** [computer-science/programming/python](computer-science/programming/python/Python%20—%20зміст.md) — 36 нотаток, зміст і 246 задач.

- **Огляд мови** (2026-12-31): [01-python-overview.md](computer-science/programming/python/01-python-overview.md) — що відбувається під час запуску, версії, дзен, порівняння з JavaScript, історія.
- **Об'єкти й імена** (2026-12-31): [02-objects-and-names.md](computer-science/programming/python/02-objects-and-names.md) — посилання, змінюване й незмінне, копії, `is` і `==`, передача аргументів.
- **Числа й логіка** (2026-12-31): [03-numbers-and-booleans.md](computer-science/programming/python/03-numbers-and-booleans.md) — цілі без межі, ділення, `float`, `Decimal`, біти, істинність.
- **Рядки й байти** (2026-12-31): [04-strings-and-bytes.md](computer-science/programming/python/04-strings-and-bytes.md) — Unicode, зрізи, форматування, методи, кодування.
- **Керування і `match`** (2026-12-31): [05-control-flow-and-match.md](computer-science/programming/python/05-control-flow-and-match.md) — `if`, `for`, `while`, `else` у циклів, зіставлення зі зразком.
- **Списки й кортежі** (2026-12-31): [06-lists-and-tuples.md](computer-science/programming/python/06-lists-and-tuples.md) — зрізи, розпакування, сортування з ключем, ціна дій.
- **Словники й множини** (2026-12-31): [07-dicts-and-sets.md](computer-science/programming/python/07-dicts-and-sets.md) — групування, живі види, хеші, будова, `Counter`.
- **Функції** (2026-12-31): [08-python-functions.md](computer-science/programming/python/08-python-functions.md) — параметри, `*` і `/`, LEGB, замикання, функції як дані.
- **Ітератори й генератори** (2026-12-31): [09-iterators-and-generators.md](computer-science/programming/python/09-iterators-and-generators.md) — протокол, `yield`, конвеєри, `itertools`.
- **Декоратори** (2026-12-31): [10-decorators.md](computer-science/programming/python/10-decorators.md) — обгортка, параметри, реєстрація, типи.
- **Винятки** (2026-12-31): [11-exceptions.md](computer-science/programming/python/11-exceptions.md) — дерево, ланцюжок причин, свої типи, групи, EAFP.
- **Файли й `with`** (2026-12-31): [12-files-and-context-managers.md](computer-science/programming/python/12-files-and-context-managers.md) — `pathlib`, контекстні менеджери, безпечний запис.
- **Модулі й пакети** (2026-12-31): [13-modules-and-packages.md](computer-science/programming/python/13-modules-and-packages.md) — що робить `import`, пакети, коло імпортів, розкладка проєкту.
- **Класи** (2026-12-31): [14-python-classes.md](computer-science/programming/python/14-python-classes.md) — пошук атрибутів, `@property`, `@classmethod`, `__slots__`, композиція.
- **Модель даних** (2026-12-31): [15-data-model.md](computer-science/programming/python/15-data-model.md) — спеціальні методи: рівність, арифметика, контейнери, атрибути.
- **Успадкування й протоколи** (2026-12-31): [16-inheritance-and-protocols.md](computer-science/programming/python/16-inheritance-and-protocols.md) — MRO, `super`, ABC, `Protocol`, домішки.
- **Дескриптори й метакласи** (2026-12-31): [17-descriptors-and-metaclasses.md](computer-science/programming/python/17-descriptors-and-metaclasses.md) — як працюють властивості, методи й ORM; створення класів.
- **Dataclass і Enum** (2026-12-31): [18-dataclasses-and-enums.md](computer-science/programming/python/18-dataclasses-and-enums.md) — дані без зайвого коду, стани, суми типів.
- **Типи** (2026-12-31): [19-python-type-hints.md](computer-science/programming/python/19-python-type-hints.md) — звуження, узагальнені типи, варіантність, mypy.
- **Стандартна бібліотека** (2026-12-31): [20-python-standard-library.md](computer-science/programming/python/20-python-standard-library.md) — карта модулів, `heapq`, `bisect`, `re`, `subprocess`.
- **Дати й формати** (2026-12-31): [21-dates-and-data-formats.md](computer-science/programming/python/21-dates-and-data-formats.md) — пояси, переведення годинників, JSON, CSV, TOML.
- **Тести** (2026-12-31): [22-pytest-and-hypothesis.md](computer-science/programming/python/22-pytest-and-hypothesis.md) — фікстури, параметри, підміна, властивості, покриття.
- **Налагодження й журнали** (2026-12-31): [23-python-debugging-and-logging.md](computer-science/programming/python/23-python-debugging-and-logging.md) — сліди, `breakpoint`, метод пошуку, `logging`.
- **Середовища й пакети** (2026-12-31): [24-environments-and-packaging.md](computer-science/programming/python/24-environments-and-packaging.md) — venv, uv, `pyproject.toml`, версії, wheel, ruff.
- **CPython зсередини** (2026-12-31): [25-cpython-internals.md](computer-science/programming/python/25-cpython-internals.md) — байткод, кадри, лічильник посилань, збирач, GIL.
- **Швидкодія** (2026-12-31): [26-python-performance.md](computer-science/programming/python/26-python-performance.md) — вимірювання, профіль, алгоритм, вбудоване, інші рушії.
- **Потоки й процеси** (2026-12-31): [27-threads-and-processes.md](computer-science/programming/python/27-threads-and-processes.md) — GIL, пули, гонки, черги, збірка без GIL.
- **asyncio** (2026-12-31): [28-asyncio.md](computer-science/programming/python/28-asyncio.md) — корутини, `TaskGroup`, скасування, межі, черга.
- **NumPy** (2026-12-31): [29-numpy.md](computer-science/programming/python/29-numpy.md) — масиви, вікна й копії, осі, розширення форм.
- **pandas і графіки** (2026-12-31): [30-pandas-and-matplotlib.md](computer-science/programming/python/30-pandas-and-matplotlib.md) — вибір, групування, з'єднання, час, графіки.
- **Скрипти** (2026-12-31): [31-scripts-and-automation.md](computer-science/programming/python/31-scripts-and-automation.md) — `argparse`, коди виходу, пробний режим, HTTP, розклад.
- **FastAPI** (2026-12-31): [32-fastapi.md](computer-science/programming/python/32-fastapi.md) — адреси, Pydantic, залежності, `def` чи `async def`, сторінки.
- **Бази даних** (2026-12-31): [33-databases-and-sqlalchemy.md](computer-science/programming/python/33-databases-and-sqlalchemy.md) — `sqlite3`, SQLAlchemy, транзакції, N+1, міграції.
- **Безпека** (2026-12-31): [34-python-security.md](computer-science/programming/python/34-python-security.md) — межа довіри, параметри, паролі, підписи, межі, таємниці.
- **Проєкт: обхід сайту** (2026-12-31): [35-project-async-crawler.md](computer-science/programming/python/35-project-async-crawler.md) — черга робітників, повтори, тести без мережі.
- **Проєкт: електронна таблиця** (2026-12-31): [36-project-spreadsheet.md](computer-science/programming/python/36-project-spreadsheet.md) — розбирач формул, граф залежностей, частковий перерахунок.

### C++

- **Статус:** повністю покрито (2026-12-31).
- **Де:** [computer-science/programming/cpp](computer-science/programming/cpp/C++%20—%20зміст.md) — 38 нотаток, зміст і 192 задач.

- **Огляд мови** (2026-12-31): [01-cpp-overview.md](computer-science/programming/cpp/01-cpp-overview.md) — чим C++ відрізняється від C, збирання, стандарти, нульова ціна абстракцій.
- **`main` і життя програми** (2026-12-31): [02-main-and-program-lifetime.md](computer-science/programming/cpp/02-main-and-program-lifetime.md) — аргументи, коди завершення, статичні об'єкти, порядок знищення.
- **Типи й ініціалізація** (2026-12-31): [03-types-and-initialization.md](computer-science/programming/cpp/03-types-and-initialization.md) — цілі, дробові, `auto`, фігурні дужки, перетворення, `enum class`.
- **Посилання, вказівники, `const`** (2026-12-31): [04-references-pointers-and-const.md](computer-science/programming/cpp/04-references-pointers-and-const.md) — псевдоніми, висячі посилання, що й коли не змінюється.
- **Функції й перевантаження** (2026-12-31): [05-functions-and-overloading.md](computer-science/programming/cpp/05-functions-and-overloading.md) — передача параметрів, вибір перевантаження, повернення значень.
- **Рядки й форматування** (2026-12-31): [06-cpp-strings-and-formatting.md](computer-science/programming/cpp/06-cpp-strings-and-formatting.md) — `string`, `string_view`, `format`, `from_chars`, Unicode.
- **`vector` та послідовні** (2026-12-31): [07-vector-and-sequence-containers.md](computer-science/programming/cpp/07-vector-and-sequence-containers.md) — місткість, недійсні ітератори, `array`, `deque`, `span`.
- **Словники й множини** (2026-12-31): [08-maps-sets-and-hashing.md](computer-science/programming/cpp/08-maps-sets-and-hashing.md) — дерево, хеш, свій хеш, `flat_map`.
- **Ітератори й алгоритми** (2026-12-31): [09-iterators-and-algorithms.md](computer-science/programming/cpp/09-iterators-and-algorithms.md) — категорії, `sort`, пошук, `erase_if`, проєкції.
- **Лямбди** (2026-12-31): [10-lambdas-and-function-objects.md](computer-science/programming/cpp/10-lambdas-and-function-objects.md) — захоплення, функтори, `std::function`, висячі захоплення.
- **Класи** (2026-12-31): [11-cpp-classes.md](computer-science/programming/cpp/11-cpp-classes.md) — інваріант, конструктори, `const`-методи, `static`, `friend`.
- **RAII і правило нуля** (2026-12-31): [12-raii-and-rule-of-zero.md](computer-science/programming/cpp/12-raii-and-rule-of-zero.md) — ресурс у деструкторі, правила трьох, п'яти, нуля.
- **Переміщення** (2026-12-31): [13-move-semantics.md](computer-science/programming/cpp/13-move-semantics.md) — lvalue і rvalue, `std::move`, `noexcept`, усунення копій.
- **Розумні вказівники** (2026-12-31): [14-smart-pointers.md](computer-science/programming/cpp/14-smart-pointers.md) — `unique_ptr`, `shared_ptr`, `weak_ptr`, цикли, володіння.
- **Успадкування** (2026-12-31): [15-inheritance-and-virtual-functions.md](computer-science/programming/cpp/15-inheritance-and-virtual-functions.md) — `virtual`, таблиця, зрізання, інтерфейси, коли не треба.
- **Перевантаження операторів** (2026-12-31): [16-operator-overloading.md](computer-science/programming/cpp/16-operator-overloading.md) — `<=>`, арифметика, `operator()`, літерали.
- **Винятки** (2026-12-31): [17-cpp-exceptions-and-safety.md](computer-science/programming/cpp/17-cpp-exceptions-and-safety.md) — розмотування, гарантії безпеки, `noexcept`.
- **`optional`, `variant`, `expected`** (2026-12-31): [18-optional-variant-and-expected.md](computer-science/programming/cpp/18-optional-variant-and-expected.md) — відсутність, один із кількох, помилка як значення.
- **Шаблони** (2026-12-31): [19-templates.md](computer-science/programming/cpp/19-templates.md) — виведення, спеціалізація, параметри-значення, інстанціювання.
- **Пакети й пересилання** (2026-12-31): [20-variadics-and-perfect-forwarding.md](computer-science/programming/cpp/20-variadics-and-perfect-forwarding.md) — згортки, універсальні посилання, `emplace`.
- **Концепти** (2026-12-31): [21-concepts.md](computer-science/programming/cpp/21-concepts.md) — `requires`, власні концепти, вибір перевантаження.
- **Під час компіляції** (2026-12-31): [22-constexpr-and-compile-time.md](computer-science/programming/cpp/22-constexpr-and-compile-time.md) — `constexpr`, `consteval`, таблиці, `if constexpr`.
- **Заголовки й модулі** (2026-12-31): [23-headers-modules-and-linkage.md](computer-science/programming/cpp/23-headers-modules-and-linkage.md) — ODR, `inline`, PIMPL, простори імен, модулі.
- **CMake** (2026-12-31): [24-cmake-and-dependencies.md](computer-science/programming/cpp/24-cmake-and-dependencies.md) — цілі, `PUBLIC` і `PRIVATE`, залежності, пресети, clang-tidy.
- **Невизначена поведінка** (2026-12-31): [25-cpp-undefined-behavior-and-sanitizers.md](computer-science/programming/cpp/25-cpp-undefined-behavior-and-sanitizers.md) — час життя, висяче, ASan, UBSan, TSan.
- **Пам'ять** (2026-12-31): [26-allocators-and-memory-layout.md](computer-science/programming/cpp/26-allocators-and-memory-layout.md) — розкладка, вирівнювання, `pmr`, арени, розміщувальний `new`.
- **Швидкодія** (2026-12-31): [27-cpp-performance.md](computer-science/programming/cpp/27-cpp-performance.md) — вимірювання, кеш, вбудовування, векторизація, Google Benchmark.
- **Потоки** (2026-12-31): [28-cpp-threads-and-synchronization.md](computer-science/programming/cpp/28-cpp-threads-and-synchronization.md) — `jthread`, м'ютекси, умовні змінні, `future`, пул.
- **Атоміки й модель пам'яті** (2026-12-31): [29-atomics-and-memory-model.md](computer-science/programming/cpp/29-atomics-and-memory-model.md) — acquire і release, CAS, черга без замків, хибне спільне.
- **Діапазони** (2026-12-31): [30-ranges-and-views.md](computer-science/programming/cpp/30-ranges-and-views.md) — ліниві види, конвеєри, власний вид, висячі.
- **Співпрограми** (2026-12-31): [31-cpp-coroutines.md](computer-science/programming/cpp/31-cpp-coroutines.md) — генератор, `co_await`, цикл подій, свій `Task`.
- **Тести й налагодження** (2026-12-31): [32-cpp-testing-and-debugging.md](computer-science/programming/cpp/32-cpp-testing-and-debugging.md) — GoogleTest, властивості, фазинг, lldb, покриття.
- **Стирання типу** (2026-12-31): [33-type-erasure-and-polymorphism.md](computer-science/programming/cpp/33-type-erasure-and-polymorphism.md) — п'ять видів поліморфізму, власна `function`, `function_ref`.
- **Файли, час, випадковість** (2026-12-31): [34-files-time-and-random.md](computer-science/programming/cpp/34-files-time-and-random.md) — `filesystem`, `chrono`, календар, `mt19937`.
- **Ідіоми й сучасний стиль** (2026-12-31): [35-cpp-design-idioms.md](computer-science/programming/cpp/35-cpp-design-idioms.md) — сильні типи, стратегії, композиція, осучаснення.
- **ABI та мости** (2026-12-31): [36-cpp-abi-and-interop.md](computer-science/programming/cpp/36-cpp-abi-and-interop.md) — імена, сумісність, межа на C, виклик із Python.
- **Проєкт: бібліотека JSON** (2026-12-31): [37-project-json-library.md](computer-science/programming/cpp/37-project-json-library.md) — розбирач, дерево на `variant`, помилки з місцем, тести.
- **Проєкт: паралельний пошук** (2026-12-31): [38-project-parallel-search.md](computer-science/programming/cpp/38-project-parallel-search.md) — канал, робітники, скасування, командний рядок.

### ООП у JavaScript

- **Статус:** повністю покрито (2026-12-29).
- **Де:** [ООП — зміст.md](computer-science/programming/js/common/OOP/ООП%20—%20зміст.md) — шість нотаток, зміст і 218 задач.

- **Огляд ООП** (2026-12-29): [ООП — зміст.md](computer-science/programming/js/common/OOP/ООП%20—%20зміст.md) — чотири стовпи, відмінності JavaScript, від тексту завдання до об'єктів, ролі об'єктів, зв'язки на діаграмах, об'єкти чи функції, запахи.
- **Об'єкти й класи** (2026-12-29): [01-objects-and-classes.md](computer-science/programming/js/common/OOP/01-objects-and-classes.md) — стан, поведінка, тотожність, де що лежить, порядок ініціалізації, конструктор, `static`, гетери, сутність і значення, JSON, `Symbol.dispose`.
- **Інкапсуляція** (2026-12-29): [02-encapsulation.md](computer-science/programming/js/common/OOP/02-encapsulation.md) — інваріанти, способи приховування, як працює `#`, витоки посилань, «проси, а не питай», неможливі стани, незмінність, атомарність.
- **Абстракція** (2026-12-29): [03-abstraction.md](computer-science/programming/js/common/OOP/03-abstraction.md) — договір і закони, абстрактні типи даних, шаблонний метод, глибокі модулі, протікання, хибна абстракція.
- **Наслідування** (2026-12-29): [04-inheritance.md](computer-science/programming/js/common/OOP/04-inheritance.md) — два ланцюжки, порядок створення, перекриття полями, `super`, вбудовані класи, крихкий базовий клас, коли наслідувати.
- **Поліморфізм** (2026-12-29): [05-polymorphism.md](computer-science/programming/js/common/OOP/05-polymorphism.md) — пізнє зв'язування, чотири роди, протоколи мови, реєстри, подвійна диспетчеризація, відвідувач, методи чи `switch`.
- **Композиція** (2026-12-29): [06-composition.md](computer-science/programming/js/common/OOP/06-composition.md) — делегування, композиція й агрегація, стратегія, обгортки, міксини, набір умінь, перехід від наслідування.

### SOLID

- **Статус:** повністю покрито (2026-12-29).
- **Де:** [SOLID — зміст.md](computer-science/programming/js/common/SOLID/SOLID%20—%20зміст.md) — п'ять нотаток, зміст і 120 задач.

- **Огляд SOLID** (2026-12-29): [SOLID — зміст.md](computer-science/programming/js/common/SOLID/SOLID%20—%20зміст.md) — зв'язність і зчеплення, як принципи підпирають один одного, запахи й ліки, коли SOLID шкодить, питання для рецензії.
- **Єдина відповідальність** (2026-12-29): [01-single-responsibility.md](computer-science/programming/js/common/SOLID/01-single-responsibility.md) — актори, хибне дублювання, зв'язність, функціональне ядро, фасад.
- **Відкритість/закритість** (2026-12-29): [02-open-closed.md](computer-science/programming/js/common/SOLID/02-open-closed.md) — шість точок розширення, проблема виразу, `assertNever`, коли ставити абстракцію.
- **Підстановка Лісков** (2026-12-29): [03-liskov-substitution.md](computer-science/programming/js/common/SOLID/03-liskov-substitution.md) — договір із п'яти правил, варіантність, діри TypeScript, тести договору.
- **Розділення інтерфейсів** (2026-12-29): [04-interface-segregation.md](computer-science/programming/js/common/SOLID/04-interface-segregation.md) — ролі від клієнта, структурна типізація, читання окремо від запису, `Pick` і секрети.
- **Інверсія залежностей** (2026-12-29): [05-dependency-inversion.md](computer-science/programming/js/common/SOLID/05-dependency-inversion.md) — напрям імпорту, способи передавання, точка складання, порти й адаптери, приховані залежності.

### Ключове слово this у JavaScript

- **Статус:** повністю покрито (2026-12-26).
- **Де:** [this.md](computer-science/programming/js/common/this.md) — одна велика нотатка й 50 задач.

- **Замикання** (2026-12-29): [closures.md](computer-science/programming/js/common/closures.md) — оточення й вільні змінні, змінна проти значення, цикли, приватний стан, фабрика чи клас, каррінг, `once`, `memoize`, `debounce`, застаріле замикання, тотожність функцій, пам'ять і контекст V8, замикання вручну, інші мови; 70 задач.
- **this** (2026-12-26): [this.md](computer-science/programming/js/common/this.md) — чотири правила й пріоритет, відірваний метод і посилання, `call`/`apply`/`bind`, `new`, стрілки, класи, `super` і порядок полів, гетери, receiver і `Proxy`, хто задає `this` у колбеках, «Illegal invocation», власні `call` і `bind`, TypeScript, React, Vue.

### Адресний рядок браузера

- **Статус:** повністю покрито (2026-12-26).
- **Де:** [url.md](computer-science/programming/js/browser/url.md) — одна велика нотатка й 120 задач.

- **URL, параметри, кодування, fetch**: [url.md](computer-science/programming/js/browser/url.md) — будова адреси, `URL` і `URLSearchParams`, percent-encoding, заголовки, `fetch`, CORS, Axios.
- **Керування адресним рядком** (2026-12-26): [url.md](computer-science/programming/js/browser/url.md), розділ 7 — `location`, History API, Navigation API, маршрутизатор, стан в адресі, `URLPattern`, прокрутка, bfcache, `beforeunload`, відкрите перенаправлення.

### Архітектура комп'ютера: вентилі, числа і біти

- **Статус:** повністю покрито (2026-12-12; вентилі — 2026-12-20; процесор і пам'ять — 2026-12-25).
- **Де:** [computer-science/architecture](computer-science/architecture/Архітектура%20комп'ютера%20—%20зміст.md) — 14 нотаток і зміст; нотатка «Логічні елементи» замінена серією 01–05 (2026-12-20), стара нотатка `programming/js/common/bitwise-operations.md` замінена нотатками 06–08 і перенесена з теки JavaScript. Приклади — JavaScript, порівняння з C (Clang) і Python.

- **Сигнали і логічні рівні** (2026-12-20): [01 Сигнали і логічні рівні.md](computer-science/architecture/01%20Сигнали%20і%20логічні%20рівні.md) — пороги й заборонена зона, запас завадостійкості, фронти, такт, затримки й f_max, глітчі, fan-out, стан Z, відкритий стік, потужність.
- **Булева алгебра для вентилів** (2026-12-20): [02 Булева алгебра для вентилів.md](computer-science/architecture/02%20Булева%20алгебра%20для%20вентилів.md) — закони з доведеннями, де Морган, двоїстість, XOR, мінтерми, СДНФ/СКНФ, Шеннон, карти Карно.
- **Базові логічні вентилі** (2026-12-20): [03 Базові логічні вентилі.md](computer-science/architecture/03%20Базові%20логічні%20вентилі.md) — NOT, буфер, AND, OR, NAND, NOR, XOR, XNOR, позначення, багатовходові, 16 функцій, CMOS.
- **Перетворення вентилів** (2026-12-20): [04 Перетворення вентилів.md](computer-science/architecture/04%20Перетворення%20вентилів.md) — повнота, усе з NAND і NOR, bubble pushing, NAND-NAND і NOR-NOR, мультиплексор.
- **Від вентилів до схем** (2026-12-20): [05 Від вентилів до схем.md](computer-science/architecture/05%20Від%20вентилів%20до%20схем.md) — суматори, віднімання, мультиплексор, декодер, компаратор, парність, SR- і D-тригери.
- **Представлення чисел** (2026-12-12): [06 Представлення чисел.md](computer-science/architecture/06%20Представлення%20чисел.md) — цілі без знака, доповняльний код, переповнення і прапорці C/V, розширення знака, endianness, фіксована і плаваюча кома.
- **Бітові операції** (2026-12-12): [07 Бітові операції.md](computer-science/architecture/07%20Бітові%20операції.md) — оператори й закони, маски, прапорці, види зсувів, пакування полів, пріоритет, моделі C, JS, `BigInt`, Python.
- **Бітові трюки** (2026-12-12): [08 Бітові трюки.md](computer-science/architecture/08%20Бітові%20трюки.md) — `x & (x − 1)`, степені двійки, `clz`/`ctz`, popcount і SWAR, XOR, безгалузеві обчислення, підмножини, код Грея, Мортон, бітсети, хеші.
- **АЛП, регістри і пам'ять** (2026-12-25): [09 АЛП, регістри і пам'ять.md](computer-science/architecture/09%20%D0%90%D0%9B%D0%9F,%20%D1%80%D0%B5%D0%B3%D1%96%D1%81%D1%82%D1%80%D0%B8%20%D1%96%20%D0%BF%D0%B0%D0%BC'%D1%8F%D1%82%D1%8C.md) — АЛП і прапорці, прискорений перенос, регістровий файл, SRAM і DRAM.
- **Процесор і система команд** (2026-12-25): [10 Процесор і система команд.md](computer-science/architecture/10%20%D0%9F%D1%80%D0%BE%D1%86%D0%B5%D1%81%D0%BE%D1%80%20%D1%96%20%D1%81%D0%B8%D1%81%D1%82%D0%B5%D0%BC%D0%B0%20%D0%BA%D0%BE%D0%BC%D0%B0%D0%BD%D0%B4.md) — машина фон Неймана, ISA, arm64, стек викликів, рівняння продуктивності.
- **Конвеєр і передбачення переходів** (2026-12-25): [11 Конвеєр і передбачення переходів.md](computer-science/architecture/11%20%D0%9A%D0%BE%D0%BD%D0%B2%D0%B5%D1%94%D1%80%20%D1%96%20%D0%BF%D0%B5%D1%80%D0%B5%D0%B4%D0%B1%D0%B0%D1%87%D0%B5%D0%BD%D0%BD%D1%8F%20%D0%BF%D0%B5%D1%80%D0%B5%D1%85%D0%BE%D0%B4%D1%96%D0%B2.md) — конфлікти, пересилання, лічильники передбачення, виконання поза чергою, ідея Spectre.
- **Ієрархія кешів** (2026-12-25): [12 Ієрархія кешів.md](computer-science/architecture/12%20%D0%86%D1%94%D1%80%D0%B0%D1%80%D1%85%D1%96%D1%8F%20%D0%BA%D0%B5%D1%88%D1%96%D0%B2.md) — локальність, асоціативність, три C, обхід матриці, блоки.
- **Віртуальна пам'ять** (2026-12-25): [13 Віртуальна пам'ять.md](computer-science/architecture/13%20%D0%92%D1%96%D1%80%D1%82%D1%83%D0%B0%D0%BB%D1%8C%D0%BD%D0%B0%20%D0%BF%D0%B0%D0%BC'%D1%8F%D1%82%D1%8C.md) — сторінки, багаторівневі таблиці, TLB, page fault, копіювання під час запису.
- **Багатоядерність і модель пам'яті** (2026-12-25): [14 Багатоядерність і модель пам'яті.md](computer-science/architecture/14%20%D0%91%D0%B0%D0%B3%D0%B0%D1%82%D0%BE%D1%8F%D0%B4%D0%B5%D1%80%D0%BD%D1%96%D1%81%D1%82%D1%8C%20%D1%96%20%D0%BC%D0%BE%D0%B4%D0%B5%D0%BB%D1%8C%20%D0%BF%D0%B0%D0%BC'%D1%8F%D1%82%D1%96.md) — MESI, хибне спільне користування, буфер запису, атомарні операції, Амдал.

### Операційні системи

- **Статус:** повністю покрито (2027-01-01; поглиблений курс замінив шість оглядових нотаток від 2026-12-25).
- **Де:** [computer-science/operating-systems](computer-science/operating-systems/Операційні%20системи%20—%20зміст.md) — 22 нотатки, зміст, 198 задач.

- **Що робить операційна система** (2027-01-01): [01 Що робить операційна система.md](computer-science/operating-systems/01%20Що%20робить%20операційна%20система.md) — що таке ОС, історія, ядро, моно- і мікроядра, механізм і політика.
- **Від увімкнення до першої програми** (2027-01-01): [02 Від увімкнення до першої програми.md](computer-science/operating-systems/02%20Від%20увімкнення%20до%20першої%20програми.md) — прошивка, завантажувач, ядро, перша програма, ланцюжок довіри.
- **Режими процесора і системні виклики** (2027-01-01): [03 Режими процесора і системні виклики.md](computer-science/operating-systems/03%20Режими%20процесора%20і%20системні%20виклики.md) — кільця, пастки, системний виклик, його ціна, перевірка аргументів, vDSO.
- **Процеси — створення, життя, смерть** (2027-01-01): [04 Процеси — створення, життя, смерть.md](computer-science/operating-systems/04%20Процеси%20—%20створення,%20життя,%20смерть.md) — fork, exec, wait, зомбі, сироти, стани, копіювання під час запису.
- **Основи планування** (2027-01-01): [05 Основи планування.md](computer-science/operating-systems/05%20Основи%20планування.md) — FIFO, SJF, SRTF, RR, MLFQ, черги й завантаженість, реальний час.
- **Планувальники справжніх систем** (2027-01-01): [06 Планувальники справжніх систем.md](computer-science/operating-systems/06%20Планувальники%20справжніх%20систем.md) — CFS і EEVDF, багато ядер, пріоритети, інверсія, групи й квоти.
- **Потоки і гонки** (2027-01-01): [07 Потоки і гонки.md](computer-science/operating-systems/07%20Потоки%20і%20гонки.md) — потік і процес, гонка, критична секція, перебір розкладів, TSan.
- **Замки зсередини** (2027-01-01): [08 Замки зсередини.md](computer-science/operating-systems/08%20Замки%20зсередини.md) — атомарні команди, спінлок, futex, справедливість, RCU, безблокове.
- **Умовні змінні, семафори й монітори** (2027-01-01): [09 Умовні змінні, семафори й монітори.md](computer-science/operating-systems/09%20Умовні%20змінні,%20семафори%20й%20монітори.md) — загублене пробудження, обмежена черга, семафор, монітор, бар'єр.
- **Тупики** (2027-01-01): [10 Тупики.md](computer-science/operating-systems/10%20Тупики.md) — чотири умови, порядок замків, банкір, граф чекання, тупик у пулі.
- **Сторінки і трансляція адрес** (2027-01-01): [11 Сторінки і трансляція адрес.md](computer-science/operating-systems/11%20Сторінки%20і%20трансляція%20адрес.md) — сторінки, дерево таблиць, page fault, ліниве виділення, mmap, захист.
- **Витіснення сторінок** (2027-01-01): [12 Витіснення сторінок.md](computer-science/operating-systems/12%20Витіснення%20сторінок.md) — OPT, LRU, годинник, два списки, робочий набір, пробуксовка, OOM.
- **Алокатори пам'яті** (2027-01-01): [13 Алокатори пам'яті.md](computer-science/operating-systems/13%20Алокатори%20пам'яті.md) — список вільних, класи розмірів, buddy, арена, збирання сміття, ASan.
- **Пристрої, переривання і драйвери** (2027-01-01): [14 Пристрої, переривання і драйвери.md](computer-science/operating-systems/14%20Пристрої,%20переривання%20і%20драйвери.md) — MMIO, опитування й переривання, DMA, кільця, драйвери, таймери.
- **Диски, SSD і RAID** (2027-01-01): [15 Диски, SSD і RAID.md](computer-science/operating-systems/15%20Диски,%20SSD%20і%20RAID.md) — HDD, черга запитів, SSD і FTL, посилення запису, TRIM, RAID.
- **Файлова система зсередини** (2027-01-01): [16 Файлова система зсередини.md](computer-science/operating-systems/16%20Файлова%20система%20зсередини.md) — inode, каталоги, карти, дерево блоків, власна файлова система, VFS.
- **Журнал і копіювання під час запису** (2027-01-01): [17 Журнал і копіювання під час запису.md](computer-science/operating-systems/17%20Журнал%20і%20копіювання%20під%20час%20запису.md) — журнал, бар'єри, режими ext4, дерево копіювання під час запису, LFS, fsync.
- **Зв'язок між процесами** (2027-01-01): [18 Зв'язок між процесами.md](computer-science/operating-systems/18%20Зв'язок%20між%20процесами.md) — сигнали, канали, сокети, передавання дескриптора, спільна пам'ять, RPC.
- **Ввід-вивід і цикл подій зсередини** (2027-01-01): [19 Ввід-вивід і цикл подій зсередини.md](computer-science/operating-systems/19%20Ввід-вивід%20і%20цикл%20подій%20зсередини.md) — моделі вводу-виводу, epoll і kqueue, рівень і фронт, io_uring, корутини.
- **Захист і права** (2027-01-01): [20 Захист і права.md](computer-science/operating-systems/20%20Захист%20і%20права.md) — ACL і повноваження, setuid, пісочниці, MAC, обдурений заступник.
- **Віртуалізація і контейнери** (2027-01-01): [21 Віртуалізація і контейнери.md](computer-science/operating-systems/21%20Віртуалізація%20і%20контейнери.md) — пастка й підробка, вкладена трансляція, virtio, простори імен, cgroups, шари.
- **Проєкт — мініатюрне ядро** (2027-01-01): [22 Проєкт — мініатюрне ядро.md](computer-science/operating-systems/22%20Проєкт%20—%20мініатюрне%20ядро.md) — процесор і ядро на 270 рядків: процеси, пам'ять, канали, витіснення.

### Інтернет

- **Статус:** повністю покрито (2027-01-01).
- **Де:** [computer-science/networks/internet](computer-science/networks/internet/%D0%86%D0%BD%D1%82%D0%B5%D1%80%D0%BD%D0%B5%D1%82%20%E2%80%94%20%D0%B7%D0%BC%D1%96%D1%81%D1%82.md) — 23 нотатки, 207 задач, проєкт; замінили чотири старі.

- **Що таке інтернет** (2027-01-01): [01 Що таке інтернет.md](computer-science/networks/internet/01%20%D0%A9%D0%BE%20%D1%82%D0%B0%D0%BA%D0%B5%20%D1%96%D0%BD%D1%82%D0%B5%D1%80%D0%BD%D0%B5%D1%82.md) — мережа мереж, пакети проти каналів, розум на краях.
- **Шари та інкапсуляція** (2027-01-01): [02 Шари та інкапсуляція.md](computer-science/networks/internet/02%20%D0%A8%D0%B0%D1%80%D0%B8%20%D1%82%D0%B0%20%D1%96%D0%BD%D0%BA%D0%B0%D0%BF%D1%81%D1%83%D0%BB%D1%8F%D1%86%D1%96%D1%8F.md) — хто за що відповідає, байти заголовків, MTU, чому шари протікають.
- **Канал — біти, Ethernet і Wi-Fi** (2027-01-01): [03 Канал — біти, Ethernet і Wi-Fi.md](computer-science/networks/internet/03%20%D0%9A%D0%B0%D0%BD%D0%B0%D0%BB%20%E2%80%94%20%D0%B1%D1%96%D1%82%D0%B8%2C%20Ethernet%20%D1%96%20Wi-Fi.md) — сигнал, межа Шеннона, CRC, комутатор, ARP, Wi-Fi, остання миля.
- **IP-адреси й підмережі** (2027-01-01): [04 IP-адреси й підмережі.md](computer-science/networks/internet/04%20IP-%D0%B0%D0%B4%D1%80%D0%B5%D1%81%D0%B8%20%D0%B9%20%D0%BF%D1%96%D0%B4%D0%BC%D0%B5%D1%80%D0%B5%D0%B6%D1%96.md) — префікси, поділ мережі, найдовший збіг, IPv6.
- **Шлях пакета між роутерами** (2027-01-01): [05 Шлях пакета між роутерами.md](computer-science/networks/internet/05%20%D0%A8%D0%BB%D1%8F%D1%85%20%D0%BF%D0%B0%D0%BA%D0%B5%D1%82%D0%B0%20%D0%BC%D1%96%D0%B6%20%D1%80%D0%BE%D1%83%D1%82%D0%B5%D1%80%D0%B0%D0%BC%D0%B8.md) — пересилання, TTL, ICMP, traceroute, фрагментація.
- **Домашня мережа — DHCP і NAT** (2027-01-01): [06 Домашня мережа — DHCP і NAT.md](computer-science/networks/internet/06%20%D0%94%D0%BE%D0%BC%D0%B0%D1%88%D0%BD%D1%8F%20%D0%BC%D0%B5%D1%80%D0%B5%D0%B6%D0%B0%20%E2%80%94%20DHCP%20%D1%96%20NAT.md) — як пристрій дістає адресу, як сотня пристроїв ділить одну, отвори в NAT.
- **Маршрутизація всередині мережі** (2027-01-01): [07 Маршрутизація всередині мережі.md](computer-science/networks/internet/07%20%D0%9C%D0%B0%D1%80%D1%88%D1%80%D1%83%D1%82%D0%B8%D0%B7%D0%B0%D1%86%D1%96%D1%8F%20%D0%B2%D1%81%D0%B5%D1%80%D0%B5%D0%B4%D0%B8%D0%BD%D1%96%20%D0%BC%D0%B5%D1%80%D0%B5%D0%B6%D1%96.md) — вектор відстаней, стан каналів, петлі, дата-центри й ECMP.
- **BGP і глобальна мережа** (2027-01-01): [08 BGP і глобальна мережа.md](computer-science/networks/internet/08%20BGP%20%D1%96%20%D0%B3%D0%BB%D0%BE%D0%B1%D0%B0%D0%BB%D1%8C%D0%BD%D0%B0%20%D0%BC%D0%B5%D1%80%D0%B5%D0%B6%D0%B0.md) — автономні системи, гроші й політика, anycast, викрадення префіксів, RPKI.
- **Порти, сокети й UDP** (2027-01-01): [09 Порти, сокети й UDP.md](computer-science/networks/internet/09%20%D0%9F%D0%BE%D1%80%D1%82%D0%B8%2C%20%D1%81%D0%BE%D0%BA%D0%B5%D1%82%D0%B8%20%D0%B9%20UDP.md) — хто з програм отримає пакет, стани сокетів, UDP.
- **TCP — з'єднання й надійність** (2027-01-01): [10 TCP — з'єднання й надійність.md](computer-science/networks/internet/10%20TCP%20%E2%80%94%20%D0%B7%27%D1%94%D0%B4%D0%BD%D0%B0%D0%BD%D0%BD%D1%8F%20%D0%B9%20%D0%BD%D0%B0%D0%B4%D1%96%D0%B9%D0%BD%D1%96%D1%81%D1%82%D1%8C.md) — рукостискання, номери, повтори, RTO, закриття.
- **TCP — вікна й перевантаження** (2027-01-01): [11 TCP — вікна й перевантаження.md](computer-science/networks/internet/11%20TCP%20%E2%80%94%20%D0%B2%D1%96%D0%BA%D0%BD%D0%B0%20%D0%B9%20%D0%BF%D0%B5%D1%80%D0%B5%D0%B2%D0%B0%D0%BD%D1%82%D0%B0%D0%B6%D0%B5%D0%BD%D0%BD%D1%8F.md) — вікно одержувача, AIMD, CUBIC і BBR, роздуті буфери, Нейгл.
- **DNS — від імені до адреси** (2027-01-01): [12 DNS — від імені до адреси.md](computer-science/networks/internet/12%20DNS%20%E2%80%94%20%D0%B2%D1%96%D0%B4%20%D1%96%D0%BC%D0%B5%D0%BD%D1%96%20%D0%B4%D0%BE%20%D0%B0%D0%B4%D1%80%D0%B5%D1%81%D0%B8.md) — дерево імен, резолвер, записи, TTL, пастки, підміна.
- **TLS і сертифікати** (2027-01-01): [13 TLS і сертифікати.md](computer-science/networks/internet/13%20TLS%20%D1%96%20%D1%81%D0%B5%D1%80%D1%82%D0%B8%D1%84%D1%96%D0%BA%D0%B0%D1%82%D0%B8.md) — обмін ключами, ланцюжок довіри, рукостискання 1.3, відкликання.
- **HTTP — повідомлення** (2027-01-01): [14 HTTP — повідомлення.md](computer-science/networks/internet/14%20HTTP%20%E2%80%94%20%D0%BF%D0%BE%D0%B2%D1%96%D0%B4%D0%BE%D0%BC%D0%BB%D0%B5%D0%BD%D0%BD%D1%8F.md) — запит і відповідь байт за байтом, межі тіла, методи, коди, SSE і WebSocket.
- **HTTP — кеш, cookie й з'єднання** (2027-01-01): [15 HTTP — кеш, cookie й з'єднання.md](computer-science/networks/internet/15%20HTTP%20%E2%80%94%20%D0%BA%D0%B5%D1%88%2C%20cookie%20%D0%B9%20%D0%B7%27%D1%94%D0%B4%D0%BD%D0%B0%D0%BD%D0%BD%D1%8F.md) — свіжість і перевірка, Vary, cookie, keep-alive.
- **HTTP2, HTTP3 і QUIC** (2027-01-01): [16 HTTP2, HTTP3 і QUIC.md](computer-science/networks/internet/16%20HTTP2%2C%20HTTP3%20%D1%96%20QUIC.md) — потоки, HPACK, черга в TCP, QUIC, 0-RTT.
- **CDN, проксі й балансування** (2027-01-01): [17 CDN, проксі й балансування.md](computer-science/networks/internet/17%20CDN%2C%20%D0%BF%D1%80%D0%BE%D0%BA%D1%81%D1%96%20%D0%B9%20%D0%B1%D0%B0%D0%BB%D0%B0%D0%BD%D1%81%D1%83%D0%B2%D0%B0%D0%BD%D0%BD%D1%8F.md) — зворотний проксі, L4 і L7, алгоритми, кеш на краю.
- **Швидкість мережі** (2027-01-01): [18 Швидкість мережі.md](computer-science/networks/internet/18%20%D0%A8%D0%B2%D0%B8%D0%B4%D0%BA%D1%96%D1%81%D1%82%D1%8C%20%D0%BC%D0%B5%D1%80%D0%B5%D0%B6%D1%96.md) — затримка й смуга, черги, де губиться час, що справді прискорює.
- **Безпека й приватність мережі** (2027-01-01): [19 Безпека й приватність мережі.md](computer-science/networks/internet/19%20%D0%91%D0%B5%D0%B7%D0%BF%D0%B5%D0%BA%D0%B0%20%D0%B9%20%D0%BF%D1%80%D0%B8%D0%B2%D0%B0%D1%82%D0%BD%D1%96%D1%81%D1%82%D1%8C%20%D0%BC%D0%B5%D1%80%D0%B5%D0%B6%D1%96.md) — хто що бачить, підміна, DDoS, файрвол, VPN, Tor.
- **Пошта, P2P, дзвінки й час** (2027-01-01): [20 Пошта, P2P, дзвінки й час.md](computer-science/networks/internet/20%20%D0%9F%D0%BE%D1%88%D1%82%D0%B0%2C%20P2P%2C%20%D0%B4%D0%B7%D0%B2%D1%96%D0%BD%D0%BA%D0%B8%20%D0%B9%20%D1%87%D0%B0%D1%81.md) — SMTP, SPF/DKIM/DMARC, рої та Kademlia, WebRTC, NTP.
- **Від адреси до сторінки** (2027-01-01): [21 Від адреси до сторінки.md](computer-science/networks/internet/21%20%D0%92%D1%96%D0%B4%20%D0%B0%D0%B4%D1%80%D0%B5%D1%81%D0%B8%20%D0%B4%D0%BE%20%D1%81%D1%82%D0%BE%D1%80%D1%96%D0%BD%D0%BA%D0%B8.md) — усе разом: від клавіші Enter до пікселів, у мілісекундах.
- **Пошук несправностей у мережі** (2027-01-01): [22 Пошук несправностей у мережі.md](computer-science/networks/internet/22%20%D0%9F%D0%BE%D1%88%D1%83%D0%BA%20%D0%BD%D0%B5%D1%81%D0%BF%D1%80%D0%B0%D0%B2%D0%BD%D0%BE%D1%81%D1%82%D0%B5%D0%B9%20%D1%83%20%D0%BC%D0%B5%D1%80%D0%B5%D0%B6%D1%96.md) — метод, інструменти, відмова проти тиші, власний діагност.
- **Проєкт — власний маленький інтернет** (2027-01-01): [23 Проєкт — власний маленький інтернет.md](computer-science/networks/internet/23%20%D0%9F%D1%80%D0%BE%D1%94%D0%BA%D1%82%20%E2%80%94%20%D0%B2%D0%BB%D0%B0%D1%81%D0%BD%D0%B8%D0%B9%20%D0%BC%D0%B0%D0%BB%D0%B5%D0%BD%D1%8C%D0%BA%D0%B8%D0%B9%20%D1%96%D0%BD%D1%82%D0%B5%D1%80%D0%BD%D0%B5%D1%82.md) — кабелі, роутери, NAT, TCP, DNS, сайт і браузер у п'яти файлах.

### Мережі й вебзахист

- **Статус:** повністю покрито (2026-12-25).
- **Де:** [computer-science/networks](computer-science/networks/%D0%9C%D0%B5%D1%80%D0%B5%D0%B6%D1%96%20%D0%B9%20%D0%B2%D0%B5%D0%B1%D0%B7%D0%B0%D1%85%D0%B8%D1%81%D1%82%20%E2%80%94%20%D0%B7%D0%BC%D1%96%D1%81%D1%82.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Криптографія для розробника** (2026-12-25): [03 Криптографія для розробника.md](computer-science/networks/03%20%D0%9A%D1%80%D0%B8%D0%BF%D1%82%D0%BE%D0%B3%D1%80%D0%B0%D1%84%D1%96%D1%8F%20%D0%B4%D0%BB%D1%8F%20%D1%80%D0%BE%D0%B7%D1%80%D0%BE%D0%B1%D0%BD%D0%B8%D0%BA%D0%B0.md) — автентифіковане шифрування, хеші й паролі, обмін ключами, підписи, TLS 1.3.
- **Захист вебзастосунків** (2026-12-25): [04 Захист вебзастосунків.md](computer-science/networks/04%20%D0%97%D0%B0%D1%85%D0%B8%D1%81%D1%82%20%D0%B2%D0%B5%D0%B1%D0%B7%D0%B0%D1%81%D1%82%D0%BE%D1%81%D1%83%D0%BD%D0%BA%D1%96%D0%B2.md) — модель загроз, ін'єкції, XSS, CSRF, сесії, SSRF: як захистити власний застосунок.

### Компілятори

- **Статус:** повністю покрито, глибокий курс (2027-01-01): 22 нотатки, 198 задач.
- **Де:** [computer-science/compilers](computer-science/compilers/%D0%9A%D0%BE%D0%BC%D0%BF%D1%96%D0%BB%D1%8F%D1%82%D0%BE%D1%80%D0%B8%20%E2%80%94%20%D0%B7%D0%BC%D1%96%D1%81%D1%82.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Що робить компілятор** (2027-01-01): [01 Що робить компілятор.md](computer-science/compilers/01%20%D0%A9%D0%BE%20%D1%80%D0%BE%D0%B1%D0%B8%D1%82%D1%8C%20%D0%BA%D0%BE%D0%BC%D0%BF%D1%96%D0%BB%D1%8F%D1%82%D0%BE%D1%80.md) — стадії, фронтенд і бекенд, інтерпретатор і компілятор, розкрутка компілятора самим собою.
- **Автомати лексера** (2027-01-01): [02 Автомати лексера.md](computer-science/compilers/02%20%D0%90%D0%B2%D1%82%D0%BE%D0%BC%D0%B0%D1%82%D0%B8%20%D0%BB%D0%B5%D0%BA%D1%81%D0%B5%D1%80%D0%B0.md) — регулярні вирази → НСА → ДСА → мінімізація, найдовший збіг.
- **Граматики і розбір згори вниз** (2027-01-01): [03 Граматики і розбір згори вниз.md](computer-science/compilers/03%20%D0%93%D1%80%D0%B0%D0%BC%D0%B0%D1%82%D0%B8%D0%BA%D0%B8%20%D1%96%20%D1%80%D0%BE%D0%B7%D0%B1%D1%96%D1%80%20%D0%B7%D0%B3%D0%BE%D1%80%D0%B8%20%D0%B2%D0%BD%D0%B8%D0%B7.md) — граматики, неоднозначність, FIRST і FOLLOW, LL(1), рекурсивний спуск.
- **Розбір знизу вгору** (2027-01-01): [04 Розбір знизу вгору.md](computer-science/compilers/04%20%D0%A0%D0%BE%D0%B7%D0%B1%D1%96%D1%80%20%D0%B7%D0%BD%D0%B8%D0%B7%D1%83%20%D0%B2%D0%B3%D0%BE%D1%80%D1%83.md) — зсув і згортка, LR(0), SLR, LR(1), LALR, конфлікти.
- **Розбір у справжніх інструментах** (2027-01-01): [05 Розбір у справжніх інструментах.md](computer-science/compilers/05%20%D0%A0%D0%BE%D0%B7%D0%B1%D1%96%D1%80%20%D1%83%20%D1%81%D0%BF%D1%80%D0%B0%D0%B2%D0%B6%D0%BD%D1%96%D1%85%20%D1%96%D0%BD%D1%81%D1%82%D1%80%D1%83%D0%BC%D0%B5%D0%BD%D1%82%D0%B0%D1%85.md) — розбір Пратта, відновлення після помилок, PEG, GLR, поступовий розбір.
- **Імена й типи** (2027-01-01): [06 Імена й типи.md](computer-science/compilers/06%20%D0%86%D0%BC%D0%B5%D0%BD%D0%B0%20%D0%B9%20%D1%82%D0%B8%D0%BF%D0%B8.md) — області видимості, правила типів, перевірка, надійність.
- **Виведення типів** (2027-01-01): [07 Виведення типів.md](computer-science/compilers/07%20%D0%92%D0%B8%D0%B2%D0%B5%D0%B4%D0%B5%D0%BD%D0%BD%D1%8F%20%D1%82%D0%B8%D0%BF%D1%96%D0%B2.md) — уніфікація, Гіндлі — Мілнер, let-поліморфізм, межі виведення.
- **Підтипи й узагальнення** (2027-01-01): [08 Підтипи й узагальнення.md](computer-science/compilers/08%20%D0%9F%D1%96%D0%B4%D1%82%D0%B8%D0%BF%D0%B8%20%D0%B9%20%D1%83%D0%B7%D0%B0%D0%B3%D0%B0%D0%BB%D1%8C%D0%BD%D0%B5%D0%BD%D0%BD%D1%8F.md) — варіантність, об'єднання, мономорфізація, стирання, словники.
- **Проміжний код і граф керування** (2027-01-01): [09 Проміжний код і граф керування.md](computer-science/compilers/09%20%D0%9F%D1%80%D0%BE%D0%BC%D1%96%D0%B6%D0%BD%D0%B8%D0%B9%20%D0%BA%D0%BE%D0%B4%20%D1%96%20%D0%B3%D1%80%D0%B0%D1%84%20%D0%BA%D0%B5%D1%80%D1%83%D0%B2%D0%B0%D0%BD%D0%BD%D1%8F.md) — триадресний код, базові блоки, граф керування, опускання дерева.
- **Аналіз потоку даних** (2027-01-01): [10 Аналіз потоку даних.md](computer-science/compilers/10%20%D0%90%D0%BD%D0%B0%D0%BB%D1%96%D0%B7%20%D0%BF%D0%BE%D1%82%D0%BE%D0%BA%D1%83%20%D0%B4%D0%B0%D0%BD%D0%B8%D1%85.md) — живі змінні, доступні вирази, решітки, нерухома точка, сталі.
- **Домінатори і SSA** (2027-01-01): [11 Домінатори і SSA.md](computer-science/compilers/11%20%D0%94%D0%BE%D0%BC%D1%96%D0%BD%D0%B0%D1%82%D0%BE%D1%80%D0%B8%20%D1%96%20SSA.md) — домінатори, межа домінування, φ, побудова й знищення SSA.
- **Оптимізації на SSA** (2027-01-01): [12 Оптимізації на SSA.md](computer-science/compilers/12%20%D0%9E%D0%BF%D1%82%D0%B8%D0%BC%D1%96%D0%B7%D0%B0%D1%86%D1%96%D1%97%20%D0%BD%D0%B0%20SSA.md) — SCCP, нумерація значень, мертвий код, перевірка випадковими програмами.
- **Цикли, вбудовування і пам'ять** (2027-01-01): [13 Цикли, вбудовування і пам'ять.md](computer-science/compilers/13%20%D0%A6%D0%B8%D0%BA%D0%BB%D0%B8%2C%20%D0%B2%D0%B1%D1%83%D0%B4%D0%BE%D0%B2%D1%83%D0%B2%D0%B0%D0%BD%D0%BD%D1%8F%20%D1%96%20%D0%BF%D0%B0%D0%BC'%D1%8F%D1%82%D1%8C.md) — винесення інваріантів, індуктивні змінні, псевдоніми, вбудовування, невизначена поведінка.
- **Вибір і порядок команд** (2027-01-01): [14 Вибір і порядок команд.md](computer-science/compilers/14%20%D0%92%D0%B8%D0%B1%D1%96%D1%80%20%D1%96%20%D0%BF%D0%BE%D1%80%D1%8F%D0%B4%D0%BE%D0%BA%20%D0%BA%D0%BE%D0%BC%D0%B0%D0%BD%D0%B4.md) — замощення дерева, ділення множенням, спискове планування.
- **Розподіл регістрів** (2027-01-01): [15 Розподіл регістрів.md](computer-science/compilers/15%20%D0%A0%D0%BE%D0%B7%D0%BF%D0%BE%D0%B4%D1%96%D0%BB%20%D1%80%D0%B5%D0%B3%D1%96%D1%81%D1%82%D1%80%D1%96%D0%B2.md) — граф конфліктів, розфарбування, злиття копій, витіснення, лінійний перегляд.
- **Виклики, об'єкти й винятки** (2027-01-01): [16 Виклики, об'єкти й винятки.md](computer-science/compilers/16%20%D0%92%D0%B8%D0%BA%D0%BB%D0%B8%D0%BA%D0%B8%2C%20%D0%BE%D0%B1'%D1%94%D0%BA%D1%82%D0%B8%20%D0%B9%20%D0%B2%D0%B8%D0%BD%D1%8F%D1%82%D0%BA%D0%B8.md) — кадри, хвостові виклики, замикання, віртуальні методи, таблиці винятків, генератори.
- **Байткод і як його виконують** (2027-01-01): [17 Байткод і як його виконують.md](computer-science/compilers/17%20%D0%91%D0%B0%D0%B9%D1%82%D0%BA%D0%BE%D0%B4%20%D1%96%20%D1%8F%D0%BA%20%D0%B9%D0%BE%D0%B3%D0%BE%20%D0%B2%D0%B8%D0%BA%D0%BE%D0%BD%D1%83%D1%8E%D1%82%D1%8C.md) — стекова й регістрова машини, диспетчеризація, суперкоманди, верифікатор.
- **JIT-компіляція** (2027-01-01): [18 JIT-компіляція.md](computer-science/compilers/18%20JIT-%D0%BA%D0%BE%D0%BC%D0%BF%D1%96%D0%BB%D1%8F%D1%86%D1%96%D1%8F.md) — профіль, охоронці, деоптимізація, приховані форми, вбудовані кеші.
- **Компілятор і збирач сміття** (2027-01-01): [19 Компілятор і збирач сміття.md](computer-science/compilers/19%20%D0%9A%D0%BE%D0%BC%D0%BF%D1%96%D0%BB%D1%8F%D1%82%D0%BE%D1%80%20%D1%96%20%D0%B7%D0%B1%D0%B8%D1%80%D0%B0%D1%87%20%D1%81%D0%BC%D1%96%D1%82%D1%82%D1%8F.md) — карти стека, три кольори, бар'єри, покоління, слабкі посилання.
- **Компонування** (2027-01-01): [20 Компонування.md](computer-science/compilers/20%20%D0%9A%D0%BE%D0%BC%D0%BF%D0%BE%D0%BD%D1%83%D0%B2%D0%B0%D0%BD%D0%BD%D1%8F.md) — символи, переміщення, бібліотеки, завантаження, ABI, LTO.
- **Чи можна вірити компілятору** (2027-01-01): [21 Чи можна вірити компілятору.md](computer-science/compilers/21%20%D0%A7%D0%B8%20%D0%BC%D0%BE%D0%B6%D0%BD%D0%B0%20%D0%B2%D1%96%D1%80%D0%B8%D1%82%D0%B8%20%D0%BA%D0%BE%D0%BC%D0%BF%D1%96%D0%BB%D1%8F%D1%82%D0%BE%D1%80%D1%83.md) — перевірка правил, випадкові програми, редуктор, CompCert, довіра до довіри.
- **Проєкт — власний компілятор** (2027-01-01): [22 Проєкт — власний компілятор.md](computer-science/compilers/22%20%D0%9F%D1%80%D0%BE%D1%94%D0%BA%D1%82%20%E2%80%94%20%D0%B2%D0%BB%D0%B0%D1%81%D0%BD%D0%B8%D0%B9%20%D0%BA%D0%BE%D0%BC%D0%BF%D1%96%D0%BB%D1%8F%D1%82%D0%BE%D1%80.md) — мова Tiny: розбір, типи, SSA, оптимізації, регістри, асемблер ARM64, 1500 випадкових перевірок.

### Теорія баз даних

- **Статус:** повністю покрито (2027-01-01): 23 нотатки, 207 задач, власна база даних.
- **Де:** [computer-science/databases/theory](computer-science/databases/theory/%D0%A2%D0%B5%D0%BE%D1%80%D1%96%D1%8F%20%D0%B1%D0%B0%D0%B7%20%D0%B4%D0%B0%D0%BD%D0%B8%D1%85%20%E2%80%94%20%D0%B7%D0%BC%D1%96%D1%81%D1%82.md) — нотатки і зміст; номер у назві файлу — порядок вивчення.

- **Реляційна модель** (2027-01-01): [01 Реляційна модель.md](computer-science/databases/theory/01%20%D0%A0%D0%B5%D0%BB%D1%8F%D1%86%D1%96%D0%B9%D0%BD%D0%B0%20%D0%BC%D0%BE%D0%B4%D0%B5%D0%BB%D1%8C.md) — відношення, ключі, NULL і тризначна логіка, незалежність даних.
- **Реляційна алгебра і числення** (2027-01-01): [02 Реляційна алгебра і числення.md](computer-science/databases/theory/02%20%D0%A0%D0%B5%D0%BB%D1%8F%D1%86%D1%96%D0%B9%D0%BD%D0%B0%20%D0%B0%D0%BB%D0%B3%D0%B5%D0%B1%D1%80%D0%B0%20%D1%96%20%D1%87%D0%B8%D1%81%D0%BB%D0%B5%D0%BD%D0%BD%D1%8F.md) — п'ять операцій, закони, ділення, числення, мультимножини, включення запитів.
- **Функціональні залежності** (2027-01-01): [03 Функціональні залежності.md](computer-science/databases/theory/03%20%D0%A4%D1%83%D0%BD%D0%BA%D1%86%D1%96%D0%BE%D0%BD%D0%B0%D0%BB%D1%8C%D0%BD%D1%96%20%D0%B7%D0%B0%D0%BB%D0%B5%D0%B6%D0%BD%D0%BE%D1%81%D1%82%D1%96.md) — замикання, правила Армстронга, пошук ключів, мінімальне покриття.
- **Нормальні форми** (2027-01-01): [04 Нормальні форми.md](computer-science/databases/theory/04%20%D0%9D%D0%BE%D1%80%D0%BC%D0%B0%D0%BB%D1%8C%D0%BD%D1%96%20%D1%84%D0%BE%D1%80%D0%BC%D0%B8.md) — аномалії, 1НФ–5НФ, розбиття без втрат, синтез, денормалізація.
- **Від задачі до схеми** (2027-01-01): [05 Від задачі до схеми.md](computer-science/databases/theory/05%20%D0%92%D1%96%D0%B4%20%D0%B7%D0%B0%D0%B4%D0%B0%D1%87%D1%96%20%D0%B4%D0%BE%20%D1%81%D1%85%D0%B5%D0%BC%D0%B8.md) — сутності й зв'язки, ключі, різновиди, час, обмеження.
- **Рекурсія і Datalog** (2027-01-01): [06 Рекурсія і Datalog.md](computer-science/databases/theory/06%20%D0%A0%D0%B5%D0%BA%D1%83%D1%80%D1%81%D1%96%D1%8F%20%D1%96%20Datalog.md) — правила, нерухома точка, напівнаївне обчислення, заперечення, чарівні множини.
- **Сторінки і рядки** (2027-01-01): [07 Сторінки і рядки.md](computer-science/databases/theory/07%20%D0%A1%D1%82%D0%BE%D1%80%D1%96%D0%BD%D0%BA%D0%B8%20%D1%96%20%D1%80%D1%8F%D0%B4%D0%BA%D0%B8.md) — сторінка зі слотами, запис рядка, купа й упорядкована таблиця.
- **Буферний пул** (2027-01-01): [08 Буферний пул.md](computer-science/databases/theory/08%20%D0%91%D1%83%D1%84%D0%B5%D1%80%D0%BD%D0%B8%D0%B9%20%D0%BF%D1%83%D0%BB.md) — політики витіснення, pin і dirty, mmap, робочий набір.
- **B⁺-дерево на диску** (2027-01-01): [09 B⁺-дерево на диску.md](computer-science/databases/theory/09%20B%E2%81%BA-%D0%B4%D0%B5%D1%80%D0%B5%D0%B2%D0%BE%20%D0%BD%D0%B0%20%D0%B4%D0%B8%D1%81%D0%BA%D1%83.md) — пошук, поділ, злиття, складені ключі, багато потоків.
- **Хеш, бітмапи й просторові індекси** (2027-01-01): [10 Хеш, бітмапи й просторові індекси.md](computer-science/databases/theory/10%20%D0%A5%D0%B5%D1%88%2C%20%D0%B1%D1%96%D1%82%D0%BC%D0%B0%D0%BF%D0%B8%20%D0%B9%20%D0%BF%D1%80%D0%BE%D1%81%D1%82%D0%BE%D1%80%D0%BE%D0%B2%D1%96%20%D1%96%D0%BD%D0%B4%D0%B5%D0%BA%D1%81%D0%B8.md) — розширюване хешування, Roaring, обернений індекс, Z-порядок, BRIN, вектори.
- **Стовпцеве зберігання** (2027-01-01): [11 Стовпцеве зберігання.md](computer-science/databases/theory/11%20%D0%A1%D1%82%D0%BE%D0%B2%D0%BF%D1%86%D0%B5%D0%B2%D0%B5%20%D0%B7%D0%B1%D0%B5%D1%80%D1%96%D0%B3%D0%B0%D0%BD%D0%BD%D1%8F.md) — групи рядків, кодування, обчислення на стисненому, вкладені дані.
- **LSM-дерева** (2027-01-01): [12 LSM-дерева.md](computer-science/databases/theory/12%20LSM-%D0%B4%D0%B5%D1%80%D0%B5%D0%B2%D0%B0.md) — memtable, SSTable, ущільнення, фільтр Блума, RUM.
- **Сортування і групування** (2027-01-01): [13 Сортування і групування.md](computer-science/databases/theory/13%20%D0%A1%D0%BE%D1%80%D1%82%D1%83%D0%B2%D0%B0%D0%BD%D0%BD%D1%8F%20%D1%96%20%D0%B3%D1%80%D1%83%D0%BF%D1%83%D0%B2%D0%B0%D0%BD%D0%BD%D1%8F.md) — зовнішнє сортування, top-k, хеш-групування, HyperLogLog, вікна.
- **Алгоритми з'єднання** (2027-01-01): [14 Алгоритми з'єднання.md](computer-science/databases/theory/14%20%D0%90%D0%BB%D0%B3%D0%BE%D1%80%D0%B8%D1%82%D0%BC%D0%B8%20%D0%B7%27%D1%94%D0%B4%D0%BD%D0%B0%D0%BD%D0%BD%D1%8F.md) — цикли, хеш, злиття, перекіс, напівз'єднання, найгірший випадок.
- **Виконання запиту** (2027-01-01): [15 Виконання запиту.md](computer-science/databases/theory/15%20%D0%92%D0%B8%D0%BA%D0%BE%D0%BD%D0%B0%D0%BD%D0%BD%D1%8F%20%D0%B7%D0%B0%D0%BF%D0%B8%D1%82%D1%83.md) — ітератори, пачки, компіляція, паралельність, читання EXPLAIN.
- **Оцінка кількості рядків** (2027-01-01): [16 Оцінка кількості рядків.md](computer-science/databases/theory/16%20%D0%9E%D1%86%D1%96%D0%BD%D0%BA%D0%B0%20%D0%BA%D1%96%D0%BB%D1%8C%D0%BA%D0%BE%D1%81%D1%82%D1%96%20%D1%80%D1%8F%D0%B4%D0%BA%D1%96%D0%B2.md) — гістограми, часті значення, незалежність, q-помилка.
- **Пошук плану** (2027-01-01): [17 Пошук плану.md](computer-science/databases/theory/17%20%D0%9F%D0%BE%D1%88%D1%83%D0%BA%20%D0%BF%D0%BB%D0%B0%D0%BD%D1%83.md) — переписування, динамічне програмування, цікаві порядки, ціна.
- **Серіалізовність** (2027-01-01): [18 Серіалізовність.md](computer-science/databases/theory/18%20%D0%A1%D0%B5%D1%80%D1%96%D0%B0%D0%BB%D1%96%D0%B7%D0%BE%D0%B2%D0%BD%D1%96%D1%81%D1%82%D1%8C.md) — розклади, граф передування, аномалії, рівні ізоляції.
- **Блокування** (2027-01-01): [19 Блокування.md](computer-science/databases/theory/19%20%D0%91%D0%BB%D0%BE%D0%BA%D1%83%D0%B2%D0%B0%D0%BD%D0%BD%D1%8F.md) — 2PL, взаємне блокування, замки наміру, фантоми, гарячі рядки.
- **Версії і знімки** (2027-01-01): [20 Версії і знімки.md](computer-science/databases/theory/20%20%D0%92%D0%B5%D1%80%D1%81%D1%96%D1%97%20%D1%96%20%D0%B7%D0%BD%D1%96%D0%BC%D0%BA%D0%B8.md) — MVCC, знімкова ізоляція, перекіс запису, SSI, прибирання.
- **Журнал і відновлення** (2027-01-01): [21 Журнал і відновлення.md](computer-science/databases/theory/21%20%D0%96%D1%83%D1%80%D0%BD%D0%B0%D0%BB%20%D1%96%20%D0%B2%D1%96%D0%B4%D0%BD%D0%BE%D0%B2%D0%BB%D0%B5%D0%BD%D0%BD%D1%8F.md) — WAL, steal і force, ARIES, контрольні точки.
- **Проєкт — сховище бази** (2027-01-01): [22 Проєкт — сховище бази.md](computer-science/databases/theory/22%20%D0%9F%D1%80%D0%BE%D1%94%D0%BA%D1%82%20%E2%80%94%20%D1%81%D1%85%D0%BE%D0%B2%D0%B8%D1%89%D0%B5%20%D0%B1%D0%B0%D0%B7%D0%B8.md) — файл, журнал, дерево на сторінках, обрив живлення в кожній миті.
- **Проєкт — мова SQL і планувальник** (2027-01-01): [23 Проєкт — мова SQL і планувальник.md](computer-science/databases/theory/23%20%D0%9F%D1%80%D0%BE%D1%94%D0%BA%D1%82%20%E2%80%94%20%D0%BC%D0%BE%D0%B2%D0%B0%20SQL%20%D1%96%20%D0%BF%D0%BB%D0%B0%D0%BD%D1%83%D0%B2%D0%B0%D0%BB%D1%8C%D0%BD%D0%B8%D0%BA.md) — розбір, вирази, планувальник, виконання, звіряння із SQLite.

### Розподілені системи

- **Статус:** повністю покрито (2027-01-01).
- **Де:** [computer-science/distributed-systems](computer-science/distributed-systems/%D0%A0%D0%BE%D0%B7%D0%BF%D0%BE%D0%B4%D1%96%D0%BB%D0%B5%D0%BD%D1%96%20%D1%81%D0%B8%D1%81%D1%82%D0%B5%D0%BC%D0%B8%20%E2%80%94%20%D0%B7%D0%BC%D1%96%D1%81%D1%82.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Модель розподіленої системи** (2027-01-01): [01 Модель розподіленої системи.md](computer-science/distributed-systems/01%20Модель%20розподіленої%20системи.md) — моделі мережі, часу й збоїв, два генерали, симулятор, на якому працює весь курс.
- **Фізичний час і оренда** (2027-01-01): [02 Фізичний час і оренда.md](computer-science/distributed-systems/02%20Фізичний%20час%20і%20оренда.md) — дрейф, NTP, межі невизначеності, оренда й огорожа.
- **Логічні годинники** (2027-01-01): [03 Логічні годинники.md](computer-science/distributed-systems/03%20Логічні%20годинники.md) — «сталося раніше», годинники Лампорта, векторні й гібридні.
- **Глобальний знімок** (2027-01-01): [04 Глобальний знімок.md](computer-science/distributed-systems/04%20Глобальний%20знімок.md) — узгоджений зріз, алгоритм Ченді — Лампорта, виявлення завершення.
- **Виявлення збоїв і членство** (2027-01-01): [05 Виявлення збоїв і членство.md](computer-science/distributed-systems/05%20Виявлення%20збоїв%20і%20членство.md) — серцебиття, підозра, плітки, SWIM.
- **Розсилання і порядок** (2027-01-01): [06 Розсилання і порядок.md](computer-science/distributed-systems/06%20Розсилання%20і%20порядок.md) — надійне, FIFO, причинне й повне розсилання, реплікована машина станів.
- **Моделі узгодженості** (2027-01-01): [07 Моделі узгодженості.md](computer-science/distributed-systems/07%20Моделі%20узгодженості.md) — лінеаризовність, послідовна, причинна, гарантії сеансу, перевірка історій.
- **Неможливе і межі** (2027-01-01): [08 Неможливе і межі.md](computer-science/distributed-systems/08%20Неможливе%20і%20межі.md) — FLP, CAP і PACELC, нижні межі, що саме неможливо.
- **Paxos** (2027-01-01): [09 Paxos.md](computer-science/distributed-systems/09%20Paxos.md) — кворуми, дві фази, Multi-Paxos, гнучкі кворуми.
- **Raft — вибори й журнал** (2027-01-01): [10 Raft — вибори й журнал.md](computer-science/distributed-systems/10%20Raft%20—%20вибори%20й%20журнал.md) — вибори, реплікація журналу, безпека коміту, зламані варіанти.
- **Raft на практиці** (2027-01-01): [11 Raft на практиці.md](computer-science/distributed-systems/11%20Raft%20на%20практиці.md) — читання, сесії, знімки, зміна складу, попереднє голосування.
- **Візантійські збої** (2027-01-01): [12 Візантійські збої.md](computer-science/distributed-systems/12%20Візантійські%20збої.md) — 3f + 1, PBFT, підписи, блокчейн.
- **Реплікація з лідером** (2027-01-01): [13 Реплікація з лідером.md](computer-science/distributed-systems/13%20Реплікація%20з%20лідером.md) — синхронна й асинхронна, відставання, перемикання, епохи.
- **Реплікація без лідера** (2027-01-01): [14 Реплікація без лідера.md](computer-science/distributed-systems/14%20Реплікація%20без%20лідера.md) — кворуми R і W, версії, лагодження, ABD.
- **CRDT** (2027-01-01): [15 CRDT.md](computer-science/distributed-systems/15%20CRDT.md) — злиття без конфліктів, лічильники, множини, спільний текст.
- **Розподіл даних між серверами** (2027-01-01): [16 Розподіл даних між серверами.md](computer-science/distributed-systems/16%20Розподіл%20даних%20між%20серверами.md) — діапазон і хеш, кільце, слоти, гарячі ключі, переїзд на ходу.
- **Транзакції між серверами** (2027-01-01): [17 Транзакції між серверами.md](computer-science/distributed-systems/17%20Транзакції%20між%20серверами.md) — 2PC, блокування, знімки, Percolator, Spanner, Calvin.
- **Саги, outbox та ідемпотентність** (2027-01-01): [18 Саги, outbox та ідемпотентність.md](computer-science/distributed-systems/18%20Саги,%20outbox%20та%20ідемпотентність.md) — ключі ідемпотентності, outbox, компенсації, пастки саг.
- **Журнал подій і черги** (2027-01-01): [19 Журнал подій і черги.md](computer-science/distributed-systems/19%20Журнал%20подій%20і%20черги.md) — черга й журнал, розділи, зсуви, порядок, стиснення.
- **Пакети й потоки** (2027-01-01): [20 Пакети й потоки.md](computer-science/distributed-systems/20%20Пакети%20й%20потоки.md) — MapReduce, водяні знаки, бар'єри, рівно один раз.
- **Стійкість до збоїв** (2027-01-01): [21 Стійкість до збоїв.md](computer-science/distributed-systems/21%20Стійкість%20до%20збоїв.md) — черги, повтори, метастабільність, запобіжник, хвіст затримок.
- **Перевірка розподілених систем** (2027-01-01): [22 Перевірка розподілених систем.md](computer-science/distributed-systems/22%20Перевірка%20розподілених%20систем.md) — перевірка моделі, симуляція, стиснення контрприкладу, Jepsen.
- **Проєкт — розподілене сховище** (2027-01-01): [23 Проєкт — розподілене сховище.md](computer-science/distributed-systems/23%20Проєкт%20—%20розподілене%20сховище.md) — слоти над групами Raft, атомарні перекази, переїзди, строга серіалізовність.

### Поглиблені алгоритми

- **Статус:** повністю покрито, глибокий курс (2027-01-01).
- **Де:** [computer-science/advanced-algorithms](computer-science/advanced-algorithms/Поглиблені%20алгоритми%20—%20зміст.md) — 25 нотаток, від амортизованого аналізу й рядкових структур до NP-повноти, наближень і проєкту.

- **Амортизований аналіз** (2027-01-01): [01 Амортизований аналіз.md](computer-science/advanced-algorithms/01%20Амортизований%20аналіз.md) — сукупний метод, рахунок, потенціал; зменшення, розширюване дерево, коли амортизації не досить.
- **Випадковість в алгоритмах** (2027-01-01): [02 Випадковість в алгоритмах.md](computer-science/advanced-algorithms/02%20Випадковість%20в%20алгоритмах.md) — Лас-Вегас і Монте-Карло, сподівання, концентрація, відбитки, простота, стягування, лема Яо.
- **Збалансовані дерева** (2027-01-01): [03 Збалансовані дерева.md](computer-science/advanced-algorithms/03%20Збалансовані%20дерева.md) — повороти, AVL, червоно-чорні, декартові, неявний ключ, доповнені дерева.
- **Хешування** (2027-01-01): [04 Хешування.md](computer-science/advanced-algorithms/04%20Хешування.md) — універсальність, перемішування, відкрита адресація, Robin Hood, зозуля, досконале.
- **Імовірнісні структури** (2027-01-01): [05 Імовірнісні структури.md](computer-science/advanced-algorithms/05%20Імовірнісні%20структури.md) — Блум, HyperLogLog, Count-Min, MinHash, квантилі, межі похибок.
- **Ахо — Корасік** (2027-01-01): [06 Ахо — Корасік.md](computer-science/advanced-algorithms/06%20Ахо%20—%20Корасік.md) — автомат багатьох зразків, посилання-виходи, підрахунок слів без заборонених.
- **Суфіксний масив** (2027-01-01): [07 Суфіксний масив.md](computer-science/advanced-algorithms/07%20Суфіксний%20масив.md) — подвоєння, пошук, LCP, Касаї, найдовші повтори й спільні шматки.
- **Суфіксний автомат** (2027-01-01): [08 Суфіксний автомат.md](computer-science/advanced-algorithms/08%20Суфіксний%20автомат.md) — класи кінців, клонування, кількість різних підрядків, входження.
- **BWT і FM-індекс** (2027-01-01): [09 BWT і FM-індекс.md](computer-science/advanced-algorithms/09%20BWT%20і%20FM-індекс.md) — перетворення Барроуза — Вілера, зворотний пошук, rank, вибірка позицій.
- **Найбільший потік** (2027-01-01): [10 Найбільший потік.md](computer-science/advanced-algorithms/10%20Найбільший%20потік.md) — залишкова мережа, розріз, Едмондс — Карп, Дініц, зведення.
- **Паросполучення** (2027-01-01): [11 Паросполучення.md](computer-science/advanced-algorithms/11%20Паросполучення.md) — почергові шляхи, Голл, Кеніг, Хопкрофт — Карп, призначення, стабільні пари.
- **Потік найменшої вартості й моделювання** (2027-01-01): [12 Потік найменшої вартості й моделювання.md](computer-science/advanced-algorithms/12%20Потік%20найменшої%20вартості%20й%20моделювання.md) — потенціали, призначення, розклади, вибір проєктів, нижні межі.
- **Розклади дерев** (2027-01-01): [13 Розклади дерев.md](computer-science/advanced-algorithms/13%20Розклади%20дерев.md) — ланцюги, центроїди, менше до більшого, запити на шляхах.
- **Корінна розбивка й запити офлайн** (2027-01-01): [14 Корінна розбивка й запити офлайн.md](computer-science/advanced-algorithms/14%20Корінна%20розбивка%20й%20запити%20офлайн.md) — блоки, алгоритм Мо, важке й легке, паралельний двійковий пошук.
- **Динаміка для майстрів** (2027-01-01): [15 Динаміка для майстрів.md](computer-science/advanced-algorithms/15%20Динаміка%20для%20майстрів.md) — маски, дерева, цифри, профіль, прямі, монотонний вибір, штраф.
- **Розділяй і володарюй** (2027-01-01): [16 Розділяй і володарюй.md](computer-science/advanced-algorithms/16%20Розділяй%20і%20володарюй.md) — дерево роботи, Карацуба, Штрассен, найближча пара, медіана медіан.
- **Швидке перетворення Фур'є** (2027-01-01): [17 Швидке перетворення Фур'є.md](computer-science/advanced-algorithms/17%20Швидке%20перетворення%20Фур'є.md) — дві мови многочлена, корені з одиниці, згортка, NTT, спектр.
- **Замітальна пряма й геометрія** (2027-01-01): [18 Замітальна пряма й геометрія.md](computer-science/advanced-algorithms/18%20Замітальна%20пряма%20й%20геометрія.md) — орієнтація, події й стан, площа об'єднання, перетини, точні предикати, kd-дерево.
- **NP-повнота** (2027-01-01): [19 NP-повнота.md](computer-science/advanced-algorithms/19%20NP-повнота.md) — P, NP, зведення, Кук — Левін, гаджети, псевдополіноміальність, фазовий перехід.
- **Точні розв'язки складних задач** (2027-01-01): [20 Точні розв'язки складних задач.md](computer-science/advanced-algorithms/20%20Точні%20розв'язки%20складних%20задач.md) — зустріч посередині, розгалуження, гілки та межі, CDCL, ядро й параметр.
- **Наближені алгоритми** (2027-01-01): [21 Наближені алгоритми.md](computer-science/advanced-algorithms/21%20Наближені%20алгоритми.md) — покриття, комівояжер, розклади, FPTAS, округлення, найбільший розріз.
- **Евристики й локальний пошук** (2027-01-01): [22 Евристики й локальний пошук.md](computer-science/advanced-algorithms/22%20Евристики%20й%20локальний%20пошук.md) — 2-opt, збурення, відпал, штрафи, межа Хелда — Карпа, чесні виміри.
- **Онлайнові алгоритми** (2027-01-01): [23 Онлайнові алгоритми.md](computer-science/advanced-algorithms/23%20Онлайнові%20алгоритми.md) — лижі, кеш, список, секретарка, зважена більшість.
- **Алгоритми й пам'ять** (2027-01-01): [24 Алгоритми й пам'ять.md](computer-science/advanced-algorithms/24%20Алгоритми%20й%20пам'ять.md) — перенесення блоків, кеш-незалежність, зовнішнє сортування, потоки, глибина.
- **Проєкт — пошук у коді** (2027-01-01): [25 Проєкт — пошук у коді.md](computer-science/advanced-algorithms/25%20Проєкт%20—%20пошук%20у%20коді.md) — індекс підрядків, вирази через трійки, одруківки, копії, оновлення.

### Проєктування систем

- **Статус:** повністю покрито (2027-01-01).
- **Де:** [computer-science/system-design](computer-science/system-design/%D0%9F%D1%80%D0%BE%D1%94%D0%BA%D1%82%D1%83%D0%B2%D0%B0%D0%BD%D0%BD%D1%8F%20%D1%81%D0%B8%D1%81%D1%82%D0%B5%D0%BC%20%E2%80%94%20%D0%B7%D0%BC%D1%96%D1%81%D1%82.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Від вимог до рішень** (2027-01-01): [01 Від вимог до рішень.md](computer-science/system-design/01%20Від%20вимог%20до%20рішень.md) — вимоги й сценарії якості, ставки, порядок роботи, запис рішення.
- **Оцінки й місткість** (2027-01-01): [02 Оцінки й місткість.md](computer-science/system-design/02%20Оцінки%20й%20місткість.md) — порядки величин, закон Літтла, черга, межа масштабування, запас.
- **Затримка, доступність і бюджет помилок** (2027-01-01): [03 Затримка, доступність і бюджет помилок.md](computer-science/system-design/03%20Затримка,%20доступність%20і%20бюджет%20помилок.md) — процентилі, злиття гістограм, дев'ятки, SLO, швидкість згоряння.
- **Межі — модулі й сервіси** (2027-01-01): [04 Межі — модулі й сервіси.md](computer-science/system-design/04%20Межі%20—%20модулі%20й%20сервіси.md) — зв'язність, моноліт і сервіси, закон Конвея, як ділити.
- **API як договір** (2027-01-01): [05 API як договір.md](computer-science/system-design/05%20API%20як%20договір.md) — сумісність, ідемпотентність, курсори, помилки, REST, GraphQL і gRPC.
- **Дані — сховище під запити** (2027-01-01): [06 Дані — сховище під запити.md](computer-science/system-design/06%20Дані%20—%20сховище%20під%20запити.md) — ключ під запит, похідні дані, холодне й гаряче, вибір сховища.
- **Кеш у системі** (2027-01-01): [07 Кеш у системі.md](computer-science/system-design/07%20Кеш%20у%20системі.md) — витискання, гонка читача й письменника, натовп, утрата кешу.
- **Ідентифікатори, лічильники й обмежувачі** (2027-01-01): [08 Ідентифікатори, лічильники й обмежувачі.md](computer-science/system-design/08%20Ідентифікатори,%20лічильники%20й%20обмежувачі.md) — Snowflake, UUIDv7, лічильники частинами, GCRA, спільна межа.
- **Фонова робота й розклади** (2027-01-01): [09 Фонова робота й розклади.md](computer-science/system-design/09%20Фонова%20робота%20й%20розклади.md) — оренда й талон, справедливість, колесо часу, розклад рівно раз.
- **Файли й медіа** (2027-01-01): [10 Файли й медіа.md](computer-science/system-design/10%20Файли%20й%20медіа.md) — підписаний дозвіл, частини, поділ за вмістом, кодування зі стиранням, відео.
- **Пошук по тексту** (2027-01-01): [11 Пошук по тексту.md](computer-science/system-design/11%20Пошук%20по%20тексту.md) — обернений індекс, BM25, сегменти, шарди, описки, вектори.
- **Реальний час** (2027-01-01): [12 Реальний час.md](computer-science/system-design/12%20Реальний%20час.md) — SSE і WebSocket, шлюзи, наздоганяння, повільний читач, стадо.
- **Спостережність** (2027-01-01): [13 Спостережність.md](computer-science/system-design/13%20Спостережність.md) — метрики, сліди, широкі події, критичний шлях, тривоги, розслідування.
- **Випуски й міграції** (2027-01-01): [14 Випуски й міграції.md](computer-science/system-design/14%20Випуски%20й%20міграції.md) — канарка, прапорці, розширити — перенести — звузити, тінь.
- **Регіони, резерв і відновлення** (2027-01-01): [15 Регіони, резерв і відновлення.md](computer-science/system-design/15%20Регіони,%20резерв%20і%20відновлення.md) — RPO і RTO, відновлення на мить, активні регіони, клітини.
- **Багато клієнтів і захист** (2027-01-01): [16 Багато клієнтів і захист.md](computer-science/system-design/16%20Багато%20клієнтів%20і%20захист.md) — розселення, межі довіри, радіус, ключі, журнал дій, забуття.
- **Вартість** (2027-01-01): [17 Вартість.md](computer-science/system-design/17%20Вартість.md) — ціна одиниці, важелі, холодне сховище, будувати чи купити.
- **Розбір — скорочувач посилань** (2027-01-01): [18 Розбір — скорочувач посилань.md](computer-science/system-design/18%20Розбір%20—%20скорочувач%20посилань.md) — коди без колізій, 301 чи 302, лічильник переходів.
- **Розбір — стрічка новин** (2027-01-01): [19 Розбір — стрічка новин.md](computer-science/system-design/19%20Розбір%20—%20стрічка%20новин.md) — роздати чи зібрати, зірки, гортання.
- **Розбір — чат** (2027-01-01): [20 Розбір — чат.md](computer-science/system-design/20%20Розбір%20—%20чат.md) — журнал розмови, закладки, робота без зв'язку.
- **Розбір — продаж квитків** (2027-01-01): [21 Розбір — продаж квитків.md](computer-science/system-design/21%20Розбір%20—%20продаж%20квитків.md) — двері, утримання місць, стани платежу, гарячий рядок.
- **Розбір — платежі й книга обліку** (2027-01-01): [22 Розбір — платежі й книга обліку.md](computer-science/system-design/22%20Розбір%20—%20платежі%20й%20книга%20обліку.md) — подвійний запис, вебхуки, звірка, переказ між шардами.
- **Розбір — поїздки поруч** (2027-01-01): [23 Розбір — поїздки поруч.md](computer-science/system-design/23%20Розбір%20—%20поїздки%20поруч.md) — сітка й geohash, парування, оренда водія.
- **Проєкт — сервіс продажу квитків** (2027-01-01): [24 Проєкт — сервіс продажу квитків.md](computer-science/system-design/24%20Проєкт%20—%20сервіс%20продажу%20квитків.md) — справжній сервіс: договір, навантаження, вузьке місце, убитий процес, звірка.

### Машинне навчання

- **Статус:** повністю покрито (2026-12-25).
- **Де:** [computer-science/machine-learning](computer-science/machine-learning/%D0%9C%D0%B0%D1%88%D0%B8%D0%BD%D0%BD%D0%B5%20%D0%BD%D0%B0%D0%B2%D1%87%D0%B0%D0%BD%D0%BD%D1%8F%20%E2%80%94%20%D0%B7%D0%BC%D1%96%D1%81%D1%82.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Навчання і узагальнення** (2026-12-25): [01 Навчання і узагальнення.md](computer-science/machine-learning/01%20%D0%9D%D0%B0%D0%B2%D1%87%D0%B0%D0%BD%D0%BD%D1%8F%20%D1%96%20%D1%83%D0%B7%D0%B0%D0%B3%D0%B0%D0%BB%D1%8C%D0%BD%D0%B5%D0%BD%D0%BD%D1%8F.md) — зсув і розкид, поділ даних, витік, регуляризація, криві навчання.
- **Лінійні моделі й класифікація** (2026-12-25): [02 Лінійні моделі й класифікація.md](computer-science/machine-learning/02%20%D0%9B%D1%96%D0%BD%D1%96%D0%B9%D0%BD%D1%96%20%D0%BC%D0%BE%D0%B4%D0%B5%D0%BB%D1%96%20%D0%B9%20%D0%BA%D0%BB%D0%B0%D1%81%D0%B8%D1%84%D1%96%D0%BA%D0%B0%D1%86%D1%96%D1%8F.md) — логістична регресія, softmax, SVM, наївний Баєс, метрики, поріг.
- **Дерева й ансамблі** (2026-12-25): [03 Дерева й ансамблі.md](computer-science/machine-learning/03%20%D0%94%D0%B5%D1%80%D0%B5%D0%B2%D0%B0%20%D0%B9%20%D0%B0%D0%BD%D1%81%D0%B0%D0%BC%D0%B1%D0%BB%D1%96.md) — дерева, випадковий ліс, бустинг, важливість ознак.
- **Нейронні мережі й зворотне поширення** (2026-12-25): [04 Нейронні мережі й зворотне поширення.md](computer-science/machine-learning/04%20%D0%9D%D0%B5%D0%B9%D1%80%D0%BE%D0%BD%D0%BD%D1%96%20%D0%BC%D0%B5%D1%80%D0%B5%D0%B6%D1%96%20%D0%B9%20%D0%B7%D0%B2%D0%BE%D1%80%D0%BE%D1%82%D0%BD%D0%B5%20%D0%BF%D0%BE%D1%88%D0%B8%D1%80%D0%B5%D0%BD%D0%BD%D1%8F.md) — шари, зворотне поширення, початкові ваги, рецепт налагодження.
- **Згортки, послідовності й увага** (2026-12-25): [05 Згортки, послідовності й увага.md](computer-science/machine-learning/05%20%D0%97%D0%B3%D0%BE%D1%80%D1%82%D0%BA%D0%B8,%20%D0%BF%D0%BE%D1%81%D0%BB%D1%96%D0%B4%D0%BE%D0%B2%D0%BD%D0%BE%D1%81%D1%82%D1%96%20%D0%B9%20%D1%83%D0%B2%D0%B0%D0%B3%D0%B0.md) — CNN, LSTM, увага, трансформер, мовна модель.
- **Навчання без учителя** (2026-12-25): [06 Навчання без учителя.md](computer-science/machine-learning/06%20%D0%9D%D0%B0%D0%B2%D1%87%D0%B0%D0%BD%D0%BD%D1%8F%20%D0%B1%D0%B5%D0%B7%20%D1%83%D1%87%D0%B8%D1%82%D0%B5%D0%BB%D1%8F.md) — k середніх, EM, DBSCAN, вкладення, рекомендації.
- **Навчання з підкріпленням** (2026-12-25): [07 Навчання з підкріпленням.md](computer-science/machine-learning/07%20%D0%9D%D0%B0%D0%B2%D1%87%D0%B0%D0%BD%D0%BD%D1%8F%20%D0%B7%20%D0%BF%D1%96%D0%B4%D0%BA%D1%80%D1%96%D0%BF%D0%BB%D0%B5%D0%BD%D0%BD%D1%8F%D0%BC.md) — Беллман, TD і Q-навчання, бандити, градієнт стратегії.

### HTML і CSS

- **Статус:** повністю покрито (2027-01-01): 24 нотатки, 216 задач із відповідями. П'ять коротких нотаток від 2026-12-25 замінено.
- **Де:** [computer-science/programming/html-css](computer-science/programming/html-css/HTML%20%D1%96%20CSS%20%E2%80%94%20%D0%B7%D0%BC%D1%96%D1%81%D1%82.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **HTML — як розбирають розмітку** (2027-01-01): [01 HTML — як розбирають розмітку.md](computer-science/programming/html-css/01%20HTML%20—%20як%20розбирають%20розмітку.md) — як браузер будує дерево з будь-якого тексту, власний розбирач, самозакриття, таблиця, атрибути, контексти, режим сумісності.
- **Семантика й будова документа** (2027-01-01): [02 Семантика й будова документа.md](computer-science/programming/html-css/02%20Семантика%20й%20будова%20документа.md) — заголовки, ділянки, списки, посилання чи кнопка, таблиці, голова документа.
- **Дерево доступності** (2027-01-01): [03 Дерево доступності.md](computer-science/programming/html-css/03%20Дерево%20доступності.md) — роль, ім'я, стан; ARIA, приховування, живі ділянки, клавіатура, вкладки до кінця, перевірка.
- **Форми в HTML** (2027-01-01): [04 Форми в HTML.md](computer-science/programming/html-css/04%20Форми%20в%20HTML.md) — що надсилається, підписи, типи й автозаповнення, рідна перевірка, помилки.
- **Зображення, відео й вставки** (2027-01-01): [05 Зображення, відео й вставки.md](computer-science/programming/html-css/05%20Зображення,%20відео%20й%20вставки.md) — місце наперед, srcset і sizes, picture, ліниве завантаження, SVG, відео, iframe.
- **Діалоги, спливні вікна й розкриття** (2027-01-01): [06 Діалоги, спливні вікна й розкриття.md](computer-science/programming/html-css/06%20Діалоги,%20спливні%20вікна%20й%20розкриття.md) — details, dialog, верхній шар, popover, command, стилізований select, плавна поява.
- **Каскад** (2027-01-01): [07 Каскад.md](computer-science/programming/html-css/07%20Каскад.md) — п'ять запитань, специфічність, шари, !important, успадкування, @scope, вкладення, розбір CSS.
- **Селектори** (2027-01-01): [08 Селектори.md](computer-science/programming/html-css/08%20Селектори.md) — з'єднання, стани, nth-child, :is і :where, :has, псевдоелементи, власне зіставлення.
- **Значення, одиниці й змінні** (2027-01-01): [09 Значення, одиниці й змінні.md](computer-science/programming/html-css/09%20Значення,%20одиниці%20й%20змінні.md) — шлях значення, відсотки, одиниці, calc і clamp, змінні, @property.
- **Блокова модель і потік** (2027-01-01): [10 Блокова модель і потік.md](computer-science/programming/html-css/10%20Блокова%20модель%20і%20потік.md) — коробка, потік, злиття відступів, рівняння ширини, стовпці, BFC, обтікання, gap.
- **Рядки, текст і шрифти** (2027-01-01): [11 Рядки, текст і шрифти.md](computer-science/programming/html-css/11%20Рядки,%20текст%20і%20шрифти.md) — базова лінія, висота рядка в числах, перенесення, обрізання, шрифти й їх завантаження, text-box.
- **Позиціонування й шари** (2027-01-01): [12 Позиціонування й шари.md](computer-science/programming/html-css/12%20Позиціонування%20й%20шари.md) — опора, sticky, порядок малювання, контексти накладання, якорі.
- **Flexbox** (2027-01-01): [13 Flexbox.md](computer-science/programming/html-css/13%20Flexbox.md) — бухгалтерія місця, grow, shrink, basis, min-width: 0, рецепти.
- **Grid** (2027-01-01): [14 Grid.md](computer-science/programming/html-css/14%20Grid.md) — лінії, fr, розрахунок доріжок, auto-fill, ділянки, subgrid.
- **Розміри, переповнення й прокрутка** (2027-01-01): [15 Розміри, переповнення й прокрутка.md](computer-science/programming/html-css/15%20Розміри,%20переповнення%20й%20прокрутка.md) — min-content, fit-content, overflow, панель із прокруткою, snap, dvh, ширини таблиць.
- **Адаптивність** (2027-01-01): [16 Адаптивність.md](computer-science/programming/html-css/16%20Адаптивність.md) — від вмісту, медіа- й контейнерні запити, побажання людини, @supports.
- **Тло, тіні, маски й форми** (2027-01-01): [17 Тло, тіні, маски й форми.md](computer-science/programming/html-css/17%20Тло,%20тіні,%20маски%20й%20форми.md) — шари тла, градієнти, тіні, clip-path, маски, фільтри.
- **Колір і теми** (2027-01-01): [18 Колір і теми.md](computer-science/programming/html-css/18%20Колір%20і%20теми.md) — oklch, контраст, палітра з одного кольору, темна тема, ролі.
- **Перетворення, переходи й анімація** (2027-01-01): [19 Перетворення, переходи й анімація.md](computer-science/programming/html-css/19%20Перетворення,%20переходи%20й%20анімація.md) — transform і матриця, переходи, криві й пружина, кадри, рух від прокрутки, View Transitions.
- **Швидкість стилів і сторінки** (2027-01-01): [20 Швидкість стилів і сторінки.md](computer-science/programming/html-css/20%20Швидкість%20стилів%20і%20сторінки.md) — LCP, CLS, INP, конвеєр кадру, вимушена розкладка, content-visibility.
- **Архітектура стилів** (2027-01-01): [21 Архітектура стилів.md](computer-science/programming/html-css/21%20Архітектура%20стилів.md) — шари, токени, компонент, межі імен, утиліти, варіанти.
- **Напрями письма, мови й друк** (2027-01-01): [22 Напрями письма, мови й друк.md](computer-science/programming/html-css/22%20Напрями%20письма,%20мови%20й%20друк.md) — логічні властивості, письмо справа наліво, переклад, друк, лічильники.
- **Пошук причин у розкладці** (2027-01-01): [23 Пошук причин у розкладці.md](computer-science/programming/html-css/23%20Пошук%20причин%20у%20розкладці.md) — п'ять запитань, таблиця «не діє», поділ навпіл, перелік перед здачею.
- **Проєкт — доступна сторінка з нуля** (2027-01-01): [24 Проєкт — доступна сторінка з нуля.md](computer-science/programming/html-css/24%20Проєкт%20—%20доступна%20сторінка%20з%20нуля.md) — сторінка крамниці без скриптів і докази: ширини, контраст, клавіатура, зсув, друк.

### React

Курс у `computer-science/programming/js/react-js/`: 15 нотаток і [зміст](computer-science/programming/js/react-js/React%20%E2%80%94%20%D0%B7%D0%BC%D1%96%D1%81%D1%82.md), 196 задач із відповідями.

- **what-is-react** (2026-12-29): [01-what-is-react.md](computer-science/programming/js/react-js/01-what-is-react.md) — декларативність, компонент, елемент і вузол, чотири правила
- **jsx** (2026-12-29): [02-jsx.md](computer-science/programming/js/react-js/02-jsx.md) — у що перетворюється розмітка, умови, атрибути, екранування
- **components-and-props** (2026-12-29): [03-components-and-props.md](computer-science/programming/js/react-js/03-components-and-props.md) — пропси, `children`, композиція, межі компонентів
- **rendering** (2026-12-29): [04-rendering.md](computer-science/programming/js/react-js/04-rendering.md) — запит, рендер, фіксація; тотожність і `key`; Fiber; порівняння з Vue
- **lists-and-keys** (2026-12-29): [05-lists-and-keys.md](computer-science/programming/js/react-js/05-lists-and-keys.md) — ключі, операції зі списком, довгі списки
- **state-and-data-flow** (2026-12-29): [06-state-and-data-flow.md](computer-science/programming/js/react-js/06-state-and-data-flow.md) — найменший стан, хто володіє, шість домівок
- **events-and-forms** (2026-12-29): [07-events-and-forms.md](computer-science/programming/js/react-js/07-events-and-forms.md) — події, керовані й некеровані поля, перевірка, надсилання
- **suspense-and-errors** (2026-12-29): [08-suspense-and-errors.md](computer-science/programming/js/react-js/08-suspense-and-errors.md) — заглушки, `lazy`, межі помилок
- **portals-activity-transitions** (2026-12-29): [09-portals-activity-transitions.md](computer-science/programming/js/react-js/09-portals-activity-transitions.md) — портали, діалоги, `<Activity>`, `<ViewTransition>`
- **server** (2026-12-29): [10-server.md](computer-science/programming/js/react-js/10-server.md) — SSR, гідратація, потік, серверні компоненти й функції
- **performance** (2026-12-29): [11-performance.md](computer-science/programming/js/react-js/11-performance.md) — виміряти, рендер, завантаження, компілятор
- **typescript** (2026-12-29): [12-typescript.md](computer-science/programming/js/react-js/12-typescript.md) — пропси, події, хуки, об'єднання, загальні компоненти
- **security-and-accessibility** (2026-12-29): [13-security-and-accessibility.md](computer-science/programming/js/react-js/13-security-and-accessibility.md) — XSS, секрети, правильні теги, фокус
- **classes-and-legacy** (2026-12-29): [14-classes-and-legacy.md](computer-science/programming/js/react-js/14-classes-and-legacy.md) — класи, життєвий цикл, як читати й перекладати
- **ecosystem-and-architecture** (2026-12-29): [15-ecosystem-and-architecture.md](computer-science/programming/js/react-js/15-ecosystem-and-architecture.md) — вибір бібліотек, теки, налагодження, випуск

### Потоки Node.js

- **Статус:** повністю покрито (2027-01-01).
- **Де:** [computer-science/programming/js/node/core-concepts/streams](computer-science/programming/js/node/core-concepts/streams/%D0%9F%D0%BE%D1%82%D0%BE%D0%BA%D0%B8%20Node.js%20%E2%80%94%20%D0%B7%D0%BC%D1%96%D1%81%D1%82.md) — 14 нотаток, зміст і 149 задач.

- **Ідея** (2027-01-01): [01-streams-overview.md](computer-science/programming/js/node/core-concepts/streams/01-streams-overview.md) — навіщо потоки, штовхати чи тягти, шлях одного шматка, чотири види.
- **Readable** (2027-01-01): [02-readable-streams.md](computer-science/programming/js/node/core-concepts/streams/02-readable-streams.md) — буфер і мітка, три стани, `read(n)`, `setEncoding`, власне джерело.
- **Writable** (2027-01-01): [03-writable-streams.md](computer-science/programming/js/node/core-concepts/streams/03-writable-streams.md) — черга, `false` і `drain`, `finish` і `close`, `cork`, власний приймач.
- **`pipe` і `pipeline`** (2027-01-01): [04-piping-and-backpressure.md](computer-science/programming/js/node/core-concepts/streams/04-piping-and-backpressure.md) — протитиск крізь увесь ланцюг і мережу, помилки, розгалуження, чернетка й `rename`.
- **Duplex і Transform** (2027-01-01): [05-duplex-and-transform.md](computer-science/programming/js/node/core-concepts/streams/05-duplex-and-transform.md) — дві половини, `done` і `flush`, стан між шматками, `compose`.
- **Життя потоку** (2027-01-01): [06-stream-lifecycle-and-errors.md](computer-science/programming/js/node/core-concepts/streams/06-stream-lifecycle-and-errors.md) — машина станів, `destroy`, `finished`, скасування, термін бездіяльності, повтори.
- **Кадри й розбір** (2027-01-01): [07-framing-and-parsing.md](computer-science/programming/js/node/core-concepts/streams/07-framing-and-parsing.md) — рядки, NDJSON, CSV, довжина попереду, великий JSON.
- **Потоки як ітератори** (2027-01-01): [08-async-iteration-and-helpers.md](computer-science/programming/js/node/core-concepts/streams/08-async-iteration-and-helpers.md) — генератори-ланки, обмежена паралельність, злиття, пачки.
- **Веб-потоки** (2027-01-01): [09-web-streams.md](computer-science/programming/js/node/core-concepts/streams/09-web-streams.md) — `ReadableStream`, замок, `pipeTo`, `tee`, переходи між світами.
- **Збудувати самому** (2027-01-01): [10-build-your-own-streams.md](computer-science/programming/js/node/core-concepts/streams/10-build-your-own-streams.md) — мініатюрні `Readable`, `Writable`, `Transform`, `pipeline`.
- **Швидкість і пам'ять** (2027-01-01): [11-stream-performance.md](computer-science/programming/js/node/core-concepts/streams/11-stream-performance.md) — ціна байта й шматка, вузьке місце, приховані копії, `arrayBuffers`.
- **Потоки в роботі** (2027-01-01): [12-streams-in-practice.md](computer-science/programming/js/node/core-concepts/streams/12-streams-in-practice.md) — завантаження, `Range`, експорт, SSE, командний рядок, чужі програми.
- **Перевірка й пошук вад** (2027-01-01): [13-testing-and-debugging-streams.md](computer-science/programming/js/node/core-concepts/streams/13-testing-and-debugging-streams.md) — усі розрізи, зламати кожну ланку, діагноз зависання, витоки.
- **Проєкт: аналізатор журналів** (2027-01-01): [14-streams-project-log-analyzer.md](computer-science/programming/js/node/core-concepts/streams/14-streams-project-log-analyzer.md) — сталий підсумок, Місра — Гріс, гістограма, CLI, вісім тестів.

### Буфери Node.js

- **Статус:** повністю покрито (2027-01-01).
- **Де:** [computer-science/programming/js/node/core-concepts/buffers](computer-science/programming/js/node/core-concepts/buffers/%D0%91%D1%83%D1%84%D0%B5%D1%80%D0%B8%20Node.js%20%E2%80%94%20%D0%B7%D0%BC%D1%96%D1%81%D1%82.md) — 8 нотаток, зміст, 72 задач.

- **Байти й буфери** (2027-01-01): [01-bytes-and-buffers.md](computer-science/programming/js/node/core-concepts/buffers/01-bytes-and-buffers.md) — біт, байт, шістнадцяткове, `Buffer` і `Uint8Array`, створення, порівняння.
- **Пам'ять буфера** (2027-01-01): [02-buffer-memory-and-pool.md](computer-science/programming/js/node/core-concepts/buffers/02-buffer-memory-and-pool.md) — `ArrayBuffer`, вигляди, спільний запас, `subarray` чи копія, витоки.
- **Кодування тексту** (2027-01-01): [03-text-encodings.md](computer-science/programming/js/node/core-concepts/buffers/03-text-encodings.md) — Юнікод, UTF-8 по бітах, UTF-16, base64, розрізані літери, нормалізація.
- **Числа в байтах** (2027-01-01): [04-numbers-in-bytes.md](computer-science/programming/js/node/core-concepts/buffers/04-numbers-in-bytes.md) — порядок байтів, доповняльний код, дробові, varint, прапорці.
- **Дії й швидкість** (2027-01-01): [05-buffer-operations-and-speed.md](computer-science/programming/js/node/core-concepts/buffers/05-buffer-operations-and-speed.md) — пошук, склеювання, копії, порівняння за сталий час, вимірювання.
- **Двійкові формати** (2027-01-01): [06-binary-formats.md](computer-science/programming/js/node/core-concepts/buffers/06-binary-formats.md) — заголовок, довжина й сума, TLV, розбір чужого без довіри.
- **Буфери поза Node** (2027-01-01): [07-buffers-blobs-and-workers.md](computer-science/programming/js/node/core-concepts/buffers/07-buffers-blobs-and-workers.md) — `Blob`, `File`, `fetch`, передавання воркеру, спільна пам'ять.
- **Проєкт: архів tar** (2027-01-01): [08-buffer-project-tar-archive.md](computer-science/programming/js/node/core-concepts/buffers/08-buffer-project-tar-archive.md) — формат, запис і читання потоком, безпечне розпакування, тести.

### Файлова система Node.js

- **Статус:** повністю покрито (2027-01-01).
- **Де:** [computer-science/programming/js/node/core-concepts/file-system](computer-science/programming/js/node/core-concepts/file-system/%D0%A4%D0%B0%D0%B9%D0%BB%D0%BE%D0%B2%D0%B0%20%D1%81%D0%B8%D1%81%D1%82%D0%B5%D0%BC%D0%B0%20Node.js%20%E2%80%94%20%D0%B7%D0%BC%D1%96%D1%81%D1%82.md) — 12 нотаток, зміст, 108 задач.

- **Файл очима ядра** (2027-01-01): [01-files-and-the-kernel.md](computer-science/programming/js/node/core-concepts/file-system/01-files-and-the-kernel.md) — inode, ім'я й дескриптор, кеш сторінок, що робить `read`, три світи `fs`.
- **Читання й запис** (2027-01-01): [02-reading-and-writing-files.md](computer-science/programming/js/node/core-concepts/file-system/02-reading-and-writing-files.md) — цілком чи частинами, прапорці, JSON, дописування, черга записів.
- **Дескриптори** (2027-01-01): [03-file-descriptors.md](computer-science/programming/js/node/core-concepts/file-system/03-file-descriptors.md) — `FileHandle`, `using`, читання з місця, неповні читання, витік, `EMFILE`.
- **Шляхи** (2027-01-01): [04-paths.md](computer-science/programming/js/node/core-concepts/file-system/04-paths.md) — від чого рахувати, `join` і `resolve`, `file:`, регістр і Юнікод, захист від виходу назовні.
- **Метадані й права** (2027-01-01): [05-metadata-and-permissions.md](computer-science/programming/js/node/core-concepts/file-system/05-metadata-and-permissions.md) — `stat`, чотири часи, «чи змінився», дев'ять бітів, `umask`, `access`.
- **Теки й дерева** (2027-01-01): [06-directories-and-trees.md](computer-science/programming/js/node/core-concepts/file-system/06-directories-and-trees.md) — обхід, що переживе збої, `glob`, `cp`, безпечне видалення, обмежена паралельність.
- **Посилання й перейменування** (2027-01-01): [07-links-and-renames.md](computer-science/programming/js/node/core-concepts/file-system/07-links-and-renames.md) — жорсткі й символічні, неподільний `rename`, `EXDEV`, миттєве перемикання версій.
- **Надійний запис** (2027-01-01): [08-safe-writes.md](computer-science/programming/js/node/core-concepts/file-system/08-safe-writes.md) — чернетка і `fsync`, журнал із сумами, груповий коміт, замок, версії.
- **Стеження** (2027-01-01): [09-watching-files.md](computer-science/programming/js/node/core-concepts/file-system/09-watching-files.md) — чому подія не факт, тиша, порівняння станів, атомарне збереження.
- **Великі файли й швидкість** (2027-01-01): [10-large-files-and-speed.md](computer-science/programming/js/node/core-concepts/file-system/10-large-files-and-speed.md) — ціна подорожі, розмір шматка, покажчик, зовнішнє сортування, клони.
- **Помилки й тести** (2027-01-01): [11-file-errors-and-testing.md](computer-science/programming/js/node/core-concepts/file-system/11-file-errors-and-testing.md) — коди, що повторювати, прибирання, тимчасові теки, `--permission`.
- **Проєкт: резервні копії** (2027-01-01): [12-file-system-project-backup.md](computer-science/programming/js/node/core-concepts/file-system/12-file-system-project-backup.md) — сховище за хешем, знімки, відновлення, чистка, шість тестів.

### React зсередини

- **Статус:** повністю покрито (2027-01-01).
- **Де:** [computer-science/programming/js/react-js/internals](computer-science/programming/js/react-js/internals/React%20%D0%B7%D1%81%D0%B5%D1%80%D0%B5%D0%B4%D0%B8%D0%BD%D0%B8%20%E2%80%94%20%D0%B7%D0%BC%D1%96%D1%81%D1%82.md) — 13 нотаток, зміст і 67 задач.

- **Карта** (2027-01-01): [01-react-internals-map.md](computer-science/programming/js/react-js/internals/01-react-internals-map.md) — три шари, елемент і волокно, шлях одного оновлення, звідки взялася така будова.
- **Свій React** (2027-01-01): [02-build-your-own-react.md](computer-science/programming/js/react-js/internals/02-build-your-own-react.md) — 150 рядків: волокна, робота шматками, ключі, `useState`, `useEffect`.
- **Дерево волокон** (2027-01-01): [03-react-fiber-tree.md](computer-science/programming/js/react-js/internals/03-react-fiber-tree.md) — два дерева, вниз і вгору, пропуск гілок, прапорці, ціна обходу.
- **Планувальник** (2027-01-01): [04-react-scheduler.md](computer-science/programming/js/react-js/internals/04-react-scheduler.md) — порції по 5 мс, строки, `MessageChannel`, кооперативне планування.
- **Лейни** (2027-01-01): [05-react-lanes.md](computer-science/programming/js/react-js/internals/05-react-lanes.md) — пріоритет як множина бітів, пропущені оновлення, переривання, зчеплення.
- **Узгодження** (2027-01-01): [06-react-reconciliation.md](computer-science/programming/js/react-js/internals/06-react-reconciliation.md) — два припущення, два проходи списком, що буває, коли `key` бреше.
- **Хуки зсередини** (2027-01-01): [07-react-hooks-internals.md](computer-science/programming/js/react-js/internals/07-react-hooks-internals.md) — список комірок, черги, швидкий шлях, замикання як знімки.
- **Фіксація** (2027-01-01): [08-react-commit-phase.md](computer-science/programming/js/react-js/internals/08-react-commit-phase.md) — чотири кроки, порядок ефектів, `ref`, чому суцільна.
- **`Suspense`** (2027-01-01): [09-react-suspense-internals.md](computer-science/programming/js/react-js/internals/09-react-suspense-internals.md) — кинути й повторити, позначки промісів, переходи, хто володіє промісом.
- **Події** (2027-01-01): [10-react-event-system.md](computer-science/programming/js/react-js/internals/10-react-event-system.md) — делегування на корені, синтетичні події, пріоритети, портали.
- **Конкурентний рендер** (2027-01-01): [11-react-concurrent-rendering.md](computer-science/programming/js/react-js/internals/11-react-concurrent-rendering.md) — розриви, зовнішні сховища, чистота, `StrictMode`.
- **Власний рендерер** (2027-01-01): [12-custom-react-renderer.md](computer-science/programming/js/react-js/internals/12-custom-react-renderer.md) — опис господаря, термінал, малюнок, тести без DOM.
- **React Compiler** (2027-01-01): [13-react-compiler.md](computer-science/programming/js/react-js/internals/13-react-compiler.md) — комірки, області, відмови, уведення в проєкт.

### Серверні компоненти й Next.js

- **Статус:** повністю покрито (2027-01-01).
- **Де:** [computer-science/programming/js/react-js/server-components](computer-science/programming/js/react-js/server-components/%D0%A1%D0%B5%D1%80%D0%B2%D0%B5%D1%80%D0%BD%D1%96%20%D0%BA%D0%BE%D0%BC%D0%BF%D0%BE%D0%BD%D0%B5%D0%BD%D1%82%D0%B8%20%E2%80%94%20%D0%B7%D0%BC%D1%96%D1%81%D1%82.md) — 12 нотаток, зміст і 73 задач.

- **Модель** (2027-01-01): [01-rsc-model.md](computer-science/programming/js/react-js/server-components/01-rsc-model.md) — RSC, SSR і гідратація — три різні речі; що їде в браузер.
- **Flight** (2027-01-01): [02-flight-protocol.md](computer-science/programming/js/react-js/server-components/02-flight-protocol.md) — рядки, посилання, потік, помилки, вага, межа довіри.
- **Власний каркас** (2027-01-01): [03-mini-rsc-framework.md](computer-science/programming/js/react-js/server-components/03-mini-rsc-framework.md) — завантажувач модулів, два шари, маршрутизатор, HTTP-сервер.
- **Межа сервер — клієнт** (2027-01-01): [04-client-server-boundary.md](computer-science/programming/js/react-js/server-components/04-client-server-boundary.md) — `"use client"` як двері, серверне всередині клієнтського, витоки даних.
- **Серверні функції** (2027-01-01): [05-server-functions.md](computer-science/programming/js/react-js/server-components/05-server-functions.md) — віддалений виклик, зв'язані аргументи, права, ідемпотентність, форми без JavaScript.
- **Потік і гідратація** (2027-01-01): [06-streaming-ssr-and-hydration.md](computer-science/programming/js/react-js/server-components/06-streaming-ssr-and-hydration.md) — оболонка, статуси, вибіркова гідратація, розбіжності.
- **Дані** (2027-01-01): [07-rsc-data-fetching.md](computer-science/programming/js/react-js/server-components/07-rsc-data-fetching.md) — водоспади, `cache`, попередній старт, пачки, проміс клієнтові.
- **Next.js: маршрути** (2027-01-01): [08-next-app-router.md](computer-science/programming/js/react-js/server-components/08-next-app-router.md) — сегменти як дерево, переходи, адреса як стан, `proxy.js`.
- **Next.js: кеш** (2027-01-01): [09-next-caching.md](computer-science/programming/js/react-js/server-components/09-next-caching.md) — `"use cache"`, строки, мітки, часткова оболонка, кілька серверів.
- **Next.js: зміни й права** (2027-01-01): [10-next-mutations-and-auth.md](computer-science/programming/js/react-js/server-components/10-next-mutations-and-auth.md) — один рейс, шар доступу до даних, сесія, перевірка по HTTP.
- **Перевірка й пошук вад** (2027-01-01): [11-rsc-testing-and-debugging.md](computer-science/programming/js/react-js/server-components/11-rsc-testing-and-debugging.md) — що чим перевіряти, поділ навпіл, коли RSC не потрібні.
- **Проєкт: блог із коментарями** (2027-01-01): [12-rsc-project-blog.md](computer-science/programming/js/react-js/server-components/12-rsc-project-blog.md) — оболонка з кешу, потік, дії, права, RSS, десять тестів.

### Хуки React

Курс у `computer-science/programming/js/react-js/hooks/`: 20 нотаток і [зміст](computer-science/programming/js/react-js/hooks/%D0%A5%D1%83%D0%BA%D0%B8%20React%20%E2%80%94%20%D0%B7%D0%BC%D1%96%D1%81%D1%82.md), 337 задач із відповідями.

- **rules-of-hooks** (2026-12-29): [01-rules-of-hooks.md](computer-science/programming/js/react-js/hooks/01-rules-of-hooks.md) — список комірок, чому порядок викликів сталий, чистий рендер
- **useState** (2026-12-29): [02-useState.md](computer-science/programming/js/react-js/hooks/02-useState.md) — знімок рендеру, черга оновлень, незмінність, `key`
- **useReducer** (2026-12-29): [03-useReducer.md](computer-science/programming/js/react-js/hooks/03-useReducer.md) — події замість присвоєнь, неможливі стани
- **useRef** (2026-12-29): [04-useRef.md](computer-science/programming/js/react-js/hooks/04-useRef.md) — коробка поза рендером, вузли DOM, функція-`ref`
- **useEffect** (2026-12-29): [05-useEffect.md](computer-science/programming/js/react-js/hooks/05-useEffect.md) — почати й припинити, залежності, перегони, коли ефект не потрібен
- **useLayoutEffect** (2026-12-29): [06-useLayoutEffect.md](computer-science/programming/js/react-js/hooks/06-useLayoutEffect.md) — виміряти до малювання; `useInsertionEffect`
- **useEffectEvent** (2026-12-29): [07-useEffectEvent.md](computer-science/programming/js/react-js/hooks/07-useEffectEvent.md) — свіже значення без перезапуску
- **useMemo** (2026-12-29): [08-useMemo.md](computer-science/programming/js/react-js/hooks/08-useMemo.md) — запам'ятати обчислення або посилання
- **useCallback** (2026-12-29): [09-useCallback.md](computer-science/programming/js/react-js/hooks/09-useCallback.md) — та сама функція, пара до `memo`
- **useContext** (2026-12-29): [10-useContext.md](computer-science/programming/js/react-js/hooks/10-useContext.md) — значення крізь дерево
- **useSyncExternalStore** (2026-12-29): [11-useSyncExternalStore.md](computer-science/programming/js/react-js/hooks/11-useSyncExternalStore.md) — сховища й події браузера
- **useTransition** (2026-12-29): [12-useTransition.md](computer-science/programming/js/react-js/hooks/12-useTransition.md) — нетермінові оновлення, дії
- **useDeferredValue** (2026-12-29): [13-useDeferredValue.md](computer-science/programming/js/react-js/hooks/13-useDeferredValue.md) — значення, що може спізнитися
- **use** (2026-12-29): [14-use.md](computer-science/programming/js/react-js/hooks/14-use.md) — проміс і контекст, `Suspense`
- **useActionState** (2026-12-29): [15-useActionState.md](computer-science/programming/js/react-js/hooks/15-useActionState.md) — форма як редуктор; `useFormStatus`
- **useOptimistic** (2026-12-29): [16-useOptimistic.md](computer-science/programming/js/react-js/hooks/16-useOptimistic.md) — показати раніше, ніж станеться
- **useId** (2026-12-29): [17-useId.md](computer-science/programming/js/react-js/hooks/17-useId.md) — номер, однаковий на сервері й у браузері
- **useImperativeHandle** (2026-12-29): [18-useImperativeHandle.md](computer-science/programming/js/react-js/hooks/18-useImperativeHandle.md) — що побачить той, хто взяв `ref`
- **useDebugValue** (2026-12-29): [19-useDebugValue.md](computer-science/programming/js/react-js/hooks/19-useDebugValue.md) — підпис для DevTools
- **custom-hooks** (2026-12-29): [20-custom-hooks.md](computer-science/programming/js/react-js/hooks/20-custom-hooks.md) — власні хуки

### Vue

Курс у `computer-science/programming/js/vue-js/`: 13 нотаток і [зміст](computer-science/programming/js/vue-js/Vue%20%E2%80%94%20%D0%B7%D0%BC%D1%96%D1%81%D1%82.md), 120 задач із відповідями.

- **що таке Vue** (2026-12-29): [01-what-is-vue.md](computer-science/programming/js/vue-js/01-what-is-vue.md) — застосунок, компонент, `.vue`, збирач
- **шаблони** (2026-12-29): [02-vue-templates.md](computer-science/programming/js/vue-js/02-vue-templates.md) — вставки, директиви, `v-if`, `v-for`, `key`, класи
- **компоненти** (2026-12-29): [03-vue-components.md](computer-science/programming/js/vue-js/03-vue-components.md) — пропси, події, межі, реєстрація, стилі
- **реактивність зсередини** (2026-12-29): [04-reactivity.md](computer-science/programming/js/vue-js/04-reactivity.md) — власний рушій, черга, `computed`, порівняння з React
- **слоти** (2026-12-29): [05-slots.md](computer-science/programming/js/vue-js/05-slots.md) — іменовані, із даними, без вигляду
- **події та форми** (2026-12-29): [06-forms-and-events.md](computer-science/programming/js/vue-js/06-forms-and-events.md) — модифікатори, кожне поле, перевірка, надсилання
- **вбудовані компоненти** (2026-12-29): [07-built-in-components.md](computer-science/programming/js/vue-js/07-built-in-components.md) — `Transition`, `KeepAlive`, `Teleport`, `Suspense`
- **директиви й додатки** (2026-12-29): [08-directives-and-plugins.md](computer-science/programming/js/vue-js/08-directives-and-plugins.md) — дія над вузлом, `app.use`, налаштування
- **сервер** (2026-12-29): [11-vue-ssr.md](computer-science/programming/js/vue-js/11-vue-ssr.md) — HTML, гідратація, передача стану, Nuxt
- **швидкість** (2026-12-29): [12-vue-performance.md](computer-science/programming/js/vue-js/12-vue-performance.md) — виміряти, вузли, сталі пропси, `v-memo`
- **TypeScript** (2026-12-29): [13-vue-typescript.md](computer-science/programming/js/vue-js/13-vue-typescript.md) — пропси, події, загальні компоненти, composables
- **Options API і Vue 2** (2026-12-29): [14-options-api-and-vue-2.md](computer-science/programming/js/vue-js/14-options-api-and-vue-2.md) — читати, перекладати, переходити
- **екосистема** (2026-12-29): [15-vue-ecosystem.md](computer-science/programming/js/vue-js/15-vue-ecosystem.md) — набір, теки, тести, повідомлення, безпека

### Vue Router

- **Статус:** повністю покрито (2027-01-01).
- **Де:** [computer-science/programming/js/vue-js/router](computer-science/programming/js/vue-js/router/Vue%20Router%20%E2%80%94%20%D0%B7%D0%BC%D1%96%D1%81%D1%82.md) — 12 нотаток, зміст і 109 задач.

- **Ідея** (2027-01-01): [01-vue-router-idea.md](computer-science/programming/js/vue-js/router/01-vue-router-idea.md) — що робить браузер і що забирає застосунок, адреса → збіг → вигляд, види історії.
- **Збіг адреси** (2027-01-01): [02-route-matching.md](computer-science/programming/js/vue-js/router/02-route-matching.md) — параметри, вирази, повтори, бали, псевдоніми, мова в адресі, «не знайдено».
- **Вигляди й посилання** (2027-01-01): [03-views-and-links.md](computer-science/programming/js/vue-js/router/03-views-and-links.md) — вкладеність, іменовані вигляди, пропси, `RouterLink` зсередини, вікно поверх тла.
- **Шлях переходу** (2027-01-01): [04-navigation-pipeline.md](computer-science/programming/js/vue-js/router/04-navigation-pipeline.md) — порядок вартових, скасування, невдачі й помилки, гонитва переходів.
- **Зміна параметра й дані** (2027-01-01): [05-param-changes-and-data-loading.md](computer-science/programming/js/vue-js/router/05-param-changes-and-data-loading.md) — той самий компонент, п'ять способів завантажити, гонитва відповідей.
- **Адреса як стан** (2027-01-01): [06-url-state.md](computer-science/programming/js/vue-js/router/06-url-state.md) — фільтри, розбір і перевірка, `push` чи `replace`, чи є куди «назад».
- **Вхід і права** (2027-01-01): [07-auth-and-access.md](computer-science/programming/js/vue-js/router/07-auth-and-access.md) — сесія на старті, повернення після входу, чому вартовий — не захист.
- **Ліниві сторінки, прокрутка, фокус** (2027-01-01): [08-lazy-scroll-focus.md](computer-science/programming/js/vue-js/router/08-lazy-scroll-focus.md) — частини коду, застарілі файли після випуску, доступність, витоки.
- **Типи й маршрути з файлів** (2027-01-01): [09-typed-and-file-routes.md](computer-science/programming/js/vue-js/router/09-typed-and-file-routes.md) — `vue-router/vite`, `definePage`, типові назви, завантажувачі даних.
- **Збудувати самому** (2027-01-01): [10-build-your-own-router.md](computer-science/programming/js/vue-js/router/10-build-your-own-router.md) — зіставлення, історія, конвеєр, `RouterView` — порівняння зі справжнім.
- **Тести й сервер** (2027-01-01): [11-vue-router-testing-and-server.md](computer-science/programming/js/vue-js/router/11-vue-router-testing-and-server.md) — історія в пам'яті, тести вартових, рендер на сервері, налаштування сервера.
- **Проєкт: каталог** (2027-01-01): [12-vue-router-project.md](computer-science/programming/js/vue-js/router/12-vue-router-project.md) — фільтри в адресі, вікно товару, вхід, випуск, перевірка історій.

### Pinia

- **Статус:** повністю покрито (2027-01-01).
- **Де:** [computer-science/programming/js/vue-js/pinia](computer-science/programming/js/vue-js/pinia/Pinia%20%E2%80%94%20%D0%B7%D0%BC%D1%96%D1%81%D1%82.md) — 12 нотаток, зміст і 108 задач.

- **Ідея** (2027-01-01): [01-pinia-idea.md](computer-science/programming/js/vue-js/pinia/01-pinia-idea.md) — яку проблему розв'язує, чому не змінна модуля, звідки взялася, коли не потрібна.
- **Стан** (2027-01-01): [02-pinia-state.md](computer-science/programming/js/vue-js/pinia/02-pinia-state.md) — чотири способи змінити, `$patch`, `$subscribe`, скидання, одне дерево.
- **Геттери й дії** (2027-01-01): [03-pinia-getters-and-actions.md](computer-science/programming/js/vue-js/pinia/03-pinia-getters-and-actions.md) — кеш, аргументи, `this`, гонитва, помилки, `$onAction`.
- **Сховища-функції** (2027-01-01): [04-setup-stores.md](computer-science/programming/js/vue-js/pinia/04-setup-stores.md) — що стає станом, область дії, `inject`, поза компонентом, `$dispose`.
- **Кілька сховищ** (2027-01-01): [05-stores-together.md](computer-science/programming/js/vue-js/pinia/05-stores-together.md) — напрям залежностей, кола, нормалізація, вихід людини, події сервера.
- **Дані сервера** (2027-01-01): [06-pinia-async-and-server-state.md](computer-science/programming/js/vue-js/pinia/06-pinia-async-and-server-state.md) — ключ, свіжість, спільний запит, оптимістичні зміни, Pinia Colada.
- **Додатки** (2027-01-01): [07-pinia-plugins.md](computer-science/programming/js/vue-js/pinia/07-pinia-plugins.md) — збереження з версіями, вкладки, нагляд за діями.
- **Сервер** (2027-01-01): [08-pinia-ssr.md](computer-science/programming/js/vue-js/pinia/08-pinia-ssr.md) — чужий стан, передача й екранування, `skipHydrate`, витоки.
- **Типи й тести** (2027-01-01): [09-pinia-typescript-and-testing.md](computer-science/programming/js/vue-js/pinia/09-pinia-typescript-and-testing.md) — виведення, розширення, `createTestingPinia`, випадкові перевірки.
- **Швидкість і будова** (2027-01-01): [10-pinia-performance-and-architecture.md](computer-science/programming/js/vue-js/pinia/10-pinia-performance-and-architecture.md) — хто перемалюється, вибраний рядок, папки за змістом, пошук причин.
- **Збудувати самому** (2027-01-01): [11-build-your-own-pinia.md](computer-science/programming/js/vue-js/pinia/11-build-your-own-pinia.md) — корінь, дерево, дії, підписки — звірка з оригіналом.
- **Проєкт: кошик** (2027-01-01): [12-pinia-project.md](computer-science/programming/js/vue-js/pinia/12-pinia-project.md) — гість і вхід, швидкі натискання, погана мережа, замовлення.

### Composition API (хуки Vue)

Курс у `computer-science/programming/js/vue-js/composition/`: 19 нотаток і [зміст](computer-science/programming/js/vue-js/composition/Composition%20API%20%E2%80%94%20%D0%B7%D0%BC%D1%96%D1%81%D1%82.md), 198 задач із відповідями.

- **setup** (2026-12-29): [01-setup.md](computer-science/programming/js/vue-js/composition/01-setup.md) — що виконується раз, `<script setup>`, що бачить шаблон
- **ref** (2026-12-29): [02-ref.md](computer-science/programming/js/vue-js/composition/02-ref.md) — коробка зі значенням, `.value`, розгортання
- **reactive** (2026-12-29): [03-reactive.md](computer-science/programming/js/vue-js/composition/03-reactive.md) — обгортка об'єкта, `readonly`, `markRaw`, ідентичність
- **computed** (2026-12-29): [04-computed.md](computer-science/programming/js/vue-js/composition/04-computed.md) — кеш, лінивість, запис, стабільність
- **watch** (2026-12-29): [05-watch.md](computer-science/programming/js/vue-js/composition/05-watch.md) — джерело, `immediate`, `deep`, прибирання, перегони
- **watchEffect** (2026-12-29): [06-watch-effect.md](computer-science/programming/js/vue-js/composition/06-watch-effect.md) — самостійне стеження, `flush`, `await`
- **toRef, toRefs** (2026-12-29): [07-to-refs.md](computer-science/programming/js/vue-js/composition/07-to-refs.md) — не втратити зв'язок: `toValue`, `unref`
- **shallowRef, customRef** (2026-12-29): [08-shallow-and-custom-ref.md](computer-science/programming/js/vue-js/composition/08-shallow-and-custom-ref.md) — мілка реактивність, `triggerRef`, власна коробка
- **життєвий цикл** (2026-12-29): [09-lifecycle.md](computer-science/programming/js/vue-js/composition/09-lifecycle.md) — `onMounted`, `onUpdated`, `onUnmounted`, порядок
- **решта хуків життя** (2026-12-29): [10-lifecycle-extra.md](computer-science/programming/js/vue-js/composition/10-lifecycle-extra.md) — `KeepAlive`, помилки, налагодження, сервер
- **nextTick** (2026-12-29): [11-next-tick.md](computer-science/programming/js/vue-js/composition/11-next-tick.md) — черга оновлень, коли DOM готовий
- **useTemplateRef** (2026-12-29): [12-template-refs.md](computer-science/programming/js/vue-js/composition/12-template-refs.md) — вузли, `defineExpose`, списки
- **defineProps, defineEmits** (2026-12-29): [13-props-and-emits.md](computer-science/programming/js/vue-js/composition/13-props-and-emits.md) — дані вниз, події вгору
- **defineModel** (2026-12-29): [14-v-model.md](computer-science/programming/js/vue-js/composition/14-v-model.md) — хто володіє значенням, модифікатори
- **provide, inject** (2026-12-29): [15-provide-inject.md](computer-science/programming/js/vue-js/composition/15-provide-inject.md) — крізь дерево без пропсів
- **useSlots, useAttrs, useId** (2026-12-29): [16-slots-attrs-id.md](computer-science/programming/js/vue-js/composition/16-slots-attrs-id.md) — малі помічники
- **effectScope** (2026-12-29): [17-effect-scope.md](computer-science/programming/js/vue-js/composition/17-effect-scope.md) — область життя ефектів поза компонентом
- **async setup** (2026-12-29): [18-async-setup.md](computer-science/programming/js/vue-js/composition/18-async-setup.md) — `await`, `<Suspense>`, асинхронні компоненти
- **composables** (2026-12-29): [19-composables.md](computer-science/programming/js/vue-js/composition/19-composables.md) — власні функції зі станом

## Математика

### Програма року

- **Статус:** кожен пункт має нотатку (2027-01-02).
- **Де:** [Програма року — зміст.md](mathematics/Програма%20року%20—%20зміст.md) — список тем із галочками й посиланнями.

### Основи математики

- **Статус:** повністю покрито (2026-12-23).
- **Де:** [mathematics/foundations](mathematics/foundations/Основи%20—%20зміст.md) — 11 нотаток і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Число і множини** (2026-12-23): [01 Число і множини.md](mathematics/foundations/01%20Число%20і%20множини.md) — що таке число і нуль, операції над множинами, закони з доведеннями, включення–виключення, декартів добуток, булеан, проміжки, парадокс Рассела.
- **Арифметичні дії та їхні властивості** (2026-12-23): [02 Арифметичні дії та їхні властивості.md](mathematics/foundations/02%20Арифметичні%20дії%20та%20їхні%20властивості.md) — закони дій, дужки після мінуса й ділення, зміна компонентів, чому працює стовпчик і ділення кутом, порядок дій, остачі, усний рахунок.
- **Системи числення** (2026-12-23): [03 Системи числення.md](mathematics/foundations/03%20Системи%20числення.md) — позиційний запис, єдиність запису, переведення, скінченні дроби, арифметика в будь-якій основі, мішані та незвичні системи, доповняльний код.
- **Змінні, вирази і рівняння** (2026-12-23): [04 Змінні, вирази і рівняння.md](mathematics/foundations/04%20Змінні,%20вирази%20і%20рівняння.md) — ролі букви, тотожності, рівносильність і наслідок, сторонні та втрачені корені, ступені свободи, параметр, формули.
- **Логіка і висловлення** (2026-12-23): [05 Логіка і висловлення.md](mathematics/foundations/05%20Логіка%20і%20висловлення.md) — зв'язки, імплікація, закони, повнота системи зв'язок, квантори, правила виведення, лицарі й брехуни.
- **Доведення** (2026-12-23): [06 Доведення.md](mathematics/foundations/06%20Доведення.md) — пряме, контрапозиція, від супротивного, «тоді й лише тоді», існування і єдиність, Діріхле, інваріант, хибні доведення.
- **Математична індукція** (2026-12-23): [07 Математична індукція.md](mathematics/foundations/07%20Математична%20індукція.md) — схема, суми, подільність, нерівності, посилення твердження, сильна індукція, рекурентності, інваріант циклу, принцип найменшого.
- **Як розв'язувати задачі** (2026-12-23): [08 Як розв'язувати задачі.md](mathematics/foundations/08%20Як%20розв'язувати%20задачі.md) — метод Пойя, евристики, парність і розфарбування, робота з кінця, ігри, оцінка + приклад, вибір стратегії.
- **Відношення і відповідності** (2026-12-23): [09 Відношення і відповідності.md](mathematics/foundations/09%20Відношення%20і%20відповідності.md) — властивості відношень, еквівалентність і класи, порядок, діаграми Гассе, ін'єкція, сюр'єкція, бієкція, підрахунок функцій.
- **Потужність множин** (2026-12-23): [10 Потужність множин.md](mathematics/foundations/10%20Потужність%20множин.md) — рівнопотужність, готель Гільберта, зліченність ℚ, діагональний аргумент, континуум, теорема Кантора, необчислюваність.
- **Побудова чисел** (2026-12-23): [11 Побудова чисел.md](mathematics/foundations/11%20Побудова%20чисел.md) — аксіоми Пеано, 2 + 2 = 4, цілі й раціональні як класи пар, поле, перерізи Дедекінда, супремум і повнота.

### Арифметика

- **Статус:** повністю покрито (2026-12-23).
- **Де:** [mathematics/arithmetic](mathematics/arithmetic/Арифметика%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Натуральні числа** (2027-01-02): [01 Натуральні числа.md](mathematics/arithmetic/01%20Натуральні%20числа.md) — лічба як відповідність, порядок, розряди й нуль, скільки чисел у проміжку, замкненість дій, фігурні числа.
- **Цілі числа** (2026-12-23, поглиблено 2027-01-02): [02 Цілі числа.md](mathematics/arithmetic/02%20Цілі%20числа.md) — від'ємні числа, правила знаків з поясненнями, модуль, нерівності, нерівність трикутника, математична остача.
- **Подільність і ознаки подільності** (2026-12-23): [03 Подільність і ознаки подільності.md](mathematics/arithmetic/03%20Подільність%20і%20ознаки%20подільності.md) — дільники й кратні, арифметика остач, спосіб вивести будь-яку ознаку, парність, послідовні числа.
- **Прості числа і розклад на множники** (2026-12-23): [04 Прості числа і розклад на множники.md](mathematics/arithmetic/04%20Прості%20числа%20і%20розклад%20на%20множники.md) — перевірка до √n, решето, нескінченність простих, єдиність розкладу, кількість і сума дільників, формула Лежандра.
- **НСД і НСК** (2026-12-23): [05 НСД і НСК.md](mathematics/arithmetic/05%20НСД%20і%20НСК.md) — п'ять способів, алгоритм Евкліда з доведенням і швидкістю, співвідношення Безу, взаємно прості, підстановка a = dm, b = dn.
- **Десяткові дроби** (2026-12-23): [06 Десяткові дроби.md](mathematics/arithmetic/06%20Десяткові%20дроби.md) — розряди, дії та чому вони працюють, перетворення, критерій скінченності, зручні заміни, десяткові в комп'ютері.
- **Періодичні дроби** (2026-12-23): [07 Періодичні дроби.md](mathematics/arithmetic/07%20Періодичні%20дроби.md) — чому ділення зациклюється, перетворення у звичайний, довжина періоду, 0,(9) = 1, раціональне й ірраціональне.
- **Округлення, наближення і похибки** (2026-12-23): [08 Округлення, наближення і похибки.md](mathematics/arithmetic/08%20Округлення,%20наближення%20і%20похибки.md) — правила округлення, абсолютна й відносна похибки, значущі цифри, накопичення похибок, прикидка й межі.
- **Відношення і пропорції** (2026-12-23): [09 Відношення і пропорції.md](mathematics/arithmetic/09%20Відношення%20і%20пропорції.md) — поділ у відношенні, пряма й обернена пропорційність, рівні відношення, складені залежності, масштаб.
- **Величини й одиниці вимірювання** (2026-12-23): [10 Величини й одиниці вимірювання.md](mathematics/arithmetic/10%20Величини%20й%20одиниці%20вимірювання.md) — префікси, множення на одиницю, квадратні й кубічні одиниці, похідні величини, аналіз розмірностей, зсунуті шкали.

### Відсотки

- **Статус:** повністю покрито (2026-12-23).
- **Де:** [mathematics/percent](mathematics/percent/Відсотки%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Відсотки** (2026-12-23): [01 Відсотки.md](mathematics/percent/01%20Відсотки.md) — п'ять моделей відсотка, три основні задачі, суміші, відсоток від відсотка, зважене середнє, парадокс Сімпсона, маніпуляції.
- **Зміна у відсотках і складні відсотки** (2026-12-23): [02 Зміна у відсотках і складні відсотки.md](mathematics/percent/02%20Зміна%20у%20відсотках%20і%20складні%20відсотки.md) — метод множника, обернена задача, ланцюжки змін, складні відсотки, інфляція, середній темп, малі зміни.
- **Фінансова математика** (2026-12-23): [03 Фінансова математика.md](mathematics/percent/03%20Фінансова%20математика.md) — вартість грошей у часі, ефективна й реальна ставки, внески, кредити з виведенням формул, прихована ставка, чиста теперішня вартість.

### Степені й корені

- **Статус:** повністю покрито (2026-12-23).
- **Де:** [mathematics/powers-roots](mathematics/powers-roots/Степені%20й%20корені%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Степені з цілим показником** (2026-12-23): [01 Степені з цілим показником.md](mathematics/powers-roots/01%20Степені%20з%20цілим%20показником.md) — закони показників з доведеннями, нульовий і від'ємний показник, стандартний вигляд, порівняння степенів, експоненційний ріст.
- **Квадратний корінь** (2026-12-23): [02 Квадратний корінь.md](mathematics/powers-roots/02%20Квадратний%20корінь.md) — п'ять моделей кореня, ірраціональність, метод Герона, порівняння, середнє геометричне й арифметичне.
- **Перетворення виразів з коренями і рівняння** (2026-12-23): [03 Перетворення виразів з коренями і рівняння.md](mathematics/powers-roots/03%20Перетворення%20виразів%20з%20коренями%20і%20рівняння.md) — винесення множника, спряжений вираз, вкладені корені, телескопічні суми, ірраціональні рівняння.
- **Корінь n-го степеня і дробові показники** (2026-12-23): [04 Корінь n-го степеня і дробові показники.md](mathematics/powers-roots/04%20Корінь%20n-го%20степеня%20і%20дробові%20показники.md) — корені парного й непарного степеня, дробові та ірраціональні показники, існування і єдиність кореня.
- **Комплексні числа** (2026-12-23): [05 Комплексні числа.md](mathematics/powers-roots/05%20Комплексні%20числа.md) — уявна одиниця, площина, дії, спряження, модуль як відстань, квадратні й кубічні рівняння.
- **Тригонометрична форма комплексного числа** (2026-12-23): [06 Тригонометрична форма комплексного числа.md](mathematics/powers-roots/06%20Тригонометрична%20форма%20комплексного%20числа.md) — модуль і аргумент, формула Муавра, корені n-го степеня, корені з одиниці, формула Ейлера, коливання.

### Алгебра

- **Статус:** повністю покрито (2026-12-23).
- **Де:** [mathematics/algebra](mathematics/algebra/Алгебра%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Многочлени** (2026-12-23): [01 Многочлени.md](mathematics/algebra/01%20Многочлени.md) — дії, ділення кутом і схема Горнера, теорема Безу, раціональні корені, НСД многочленів, інтерполяція.
- **Формули скороченого множення і біном Ньютона** (2026-12-23): [02 Формули скороченого множення і біном Ньютона.md](mathematics/algebra/02%20Формули%20скороченого%20множення%20і%20біном%20Ньютона.md) — квадрати й куби двочлена, aⁿ ± bⁿ, трикутник Паскаля, біном Ньютона, властивості коефіцієнтів.
- **Розкладання на множники** (2026-12-23): [03 Розкладання на множники.md](mathematics/algebra/03%20Розкладання%20на%20множники.md) — спільний множник, формули, групування, тричлен, нерозкладні многочлени, вирази з кількома буквами.
- **Алгебраїчні дроби** (2026-12-23): [04 Алгебраїчні дроби.md](mathematics/algebra/04%20Алгебраїчні%20дроби.md) — ОДЗ, скорочення, дії, найпростіші дроби, телескопічні суми, асимптоти.
- **Лінійні рівняння і нерівності** (2026-12-23): [05 Лінійні рівняння і нерівності.md](mathematics/algebra/05%20Лінійні%20рівняння%20і%20нерівності.md) — рівносильність, параметр, властивості нерівностей з доведеннями, півплощини, інтерполяція.
- **Модуль числа** (2026-12-23): [06 Модуль числа.md](mathematics/algebra/06%20Модуль%20числа.md) — відстань, рівняння й нерівності з модулем, рівносильні схеми, медіана, модулі на площині.
- **Системи рівнянь** (2026-12-23): [07 Системи рівнянь.md](mathematics/algebra/07%20Системи%20рівнянь.md) — підстановка, додавання, визначники, нелінійні системи, параметр, лінійне програмування.
- **Текстові задачі** (2026-12-23): [08 Текстові задачі.md](mathematics/algebra/08%20Текстові%20задачі.md) — переклад умови в рівняння: рух, робота, суміші, вік, годинник, складна пропорційність.
- **Квадратні рівняння** (2026-12-23): [09 Квадратні рівняння.md](mathematics/algebra/09%20Квадратні%20рівняння.md) — повний квадрат, формула коренів, Вієта, вершина параболи, розташування коренів.
- **Квадратні нерівності і метод інтервалів** (2026-12-23): [10 Квадратні нерівності і метод інтервалів.md](mathematics/algebra/10%20Квадратні%20нерівності%20і%20метод%20інтервалів.md) — парабола і знаки, метод інтервалів, заміна множників, множина значень через дискримінант.
- **Раціональні та ірраціональні рівняння** (2026-12-23): [11 Раціональні та ірраціональні рівняння.md](mathematics/algebra/11%20Раціональні%20та%20ірраціональні%20рівняння.md) — сторонні корені, заміни, схеми для коренів, спряжені вирази, монотонність та оцінка.
- **Рівняння вищих степенів** (2026-12-23): [12 Рівняння вищих степенів.md](mathematics/algebra/12%20Рівняння%20вищих%20степенів.md) — заміни, зворотні рівняння, формула Кардано, метод Феррарі, межі коренів, метод Ньютона.
- **Симетричні многочлени** (2026-12-23): [13 Симетричні многочлени.md](mathematics/algebra/13%20Симетричні%20многочлени.md) — елементарні симетричні, теорема Вієта для вищих степенів, формули Ньютона, симетричні системи.
- **Нерівності та їх доведення** (2026-12-23): [14 Нерівності та їх доведення.md](mathematics/algebra/14%20Нерівності%20та%20їх%20доведення.md) — середні, нерівність Коші, перестановки, опуклість, екстремуми без похідної.
- **Рівняння з параметром** (2026-12-23): [15 Рівняння з параметром.md](mathematics/algebra/15%20Рівняння%20з%20параметром.md) — розгалуження, графічний метод, площина (x; a), симетрія, «для всіх» та «існує».
- **Прогресії** (2026-12-23): [16 Прогресії.md](mathematics/algebra/16%20Прогресії.md) — арифметична й геометрична, суми, телескопи, лінійні рекурентності.
- **Діофантові рівняння** (2026-12-23): [17 Діофантові рівняння.md](mathematics/algebra/17%20Діофантові%20рівняння.md) — лінійні рівняння в цілих, множники, остачі, оцінки, піфагорові трійки, спуск, рівняння Пелля.
- **Системи і сукупності нерівностей** (2027-01-02): [18 Системи і сукупності нерівностей.md](mathematics/algebra/18%20Системи%20і%20сукупності%20нерівностей.md) — «і» та «або», перетин і об'єднання, подвійні нерівності, модуль, корінь і логарифм як системи, параметр, області на площині.

### Функції

- **Статус:** повністю покрито (2026-12-23).
- **Де:** [mathematics/functions](mathematics/functions/Функції%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Функції** (2026-12-23): [01 Функції.md](mathematics/functions/01%20Функції.md) — означення, область і множина значень, композиція, обернена, парна й непарна частини, функціональні рівняння, ітерації.
- **Графіки — основи** (2026-12-23): [02 Графіки — основи.md](mathematics/functions/02%20Графіки%20—%20основи.md) — читання й побудова, перетини, криві рівнянь, параметричні й полярні криві, середня швидкість зміни.
- **Лінійна функція** (2026-12-23): [03 Лінійна функція.md](mathematics/functions/03%20Лінійна%20функція.md) — нахил, рівняння прямої, відстань і кут, ітерації, лінійне й афінне.
- **Квадратична функція** (2026-12-23): [04 Квадратична функція.md](mathematics/functions/04%20Квадратична%20функція.md) — три форми, вершина, оптимізація, фокус і директриса, дотична без похідної, другі різниці.
- **Степеневі функції** (2026-12-23): [05 Степеневі функції.md](mathematics/functions/05%20Степеневі%20функції.md) — цілі, від'ємні й дробові показники, гіпербола, закони масштабу, степеневі закони в даних.
- **Найважливіші графіки** (2026-12-23): [06 Найважливіші графіки.md](mathematics/functions/06%20Найважливіші%20графіки.md) — каталог з опорними точками, дзвони й S-криві, порівняння росту, відновлення формули.
- **Перетворення графіків** (2026-12-23): [07 Перетворення графіків.md](mathematics/functions/07%20Перетворення%20графіків.md) — зсуви, розтяги, порядок дій, модулі, симетрія, кількість коренів.
- **Показникова функція** (2026-12-23): [08 Показникова функція.md](mathematics/functions/08%20Показникова%20функція.md) — сталий множник, число e, ірраціональний показник, логістична крива, відновлення моделі.
- **Логарифми** (2026-12-23): [09 Логарифми.md](mathematics/functions/09%20Логарифми.md) — властивості з виведенням, шкали, порівняння, площа під гіперболою, обчислення, закон Бенфорда.
- **Показникові й логарифмічні рівняння та нерівності** (2026-12-23): [10 Показникові й логарифмічні рівняння та нерівності.md](mathematics/functions/10%20Показникові%20й%20логарифмічні%20рівняння%20та%20нерівності.md) — заміни, однорідні, ОДЗ, монотонність, раціоналізація, системи, параметр.
- **Тригонометрія — одиничне коло і радіани** (2026-12-23): [11 Тригонометрія — одиничне коло і радіани.md](mathematics/functions/11%20Тригонометрія%20—%20одиничне%20коло%20і%20радіани.md) — співвідношення в трикутнику, радіани, коло, sin x ≈ x, точні значення, кутова швидкість, atan2.
- **Тригонометричні функції** (2026-12-23): [12 Тригонометричні функції.md](mathematics/functions/12%20Тригонометричні%20функції.md) — графіки, період, загальна синусоїда, сума коливань, ряд Фур'є, дискретизація.
- **Тригонометричні тотожності і рівняння** (2026-12-23): [13 Тригонометричні тотожності і рівняння.md](mathematics/functions/13%20Тригонометричні%20тотожності%20і%20рівняння.md) — зведення, додавання, подвійний і потрійний кут, універсальна підстановка, суми, доведення тотожностей.
- **Обернені тригонометричні функції** (2026-12-23): [14 Обернені тригонометричні функції.md](mathematics/functions/14%20Обернені%20тригонометричні%20функції.md) — вибір проміжку, тотожності, пилка, сума арктангенсів, формула Мечіна.
- **Тригонометричні рівняння і нерівності** (2026-12-23): [15 Тригонометричні рівняння і нерівності.md](mathematics/functions/15%20Тригонометричні%20рівняння%20і%20нерівності.md) — вибір методу, серії, відбір коренів, оцінка, нерівності на колі, параметр.
- **Гіперболічні функції** (2026-12-23): [16 Гіперболічні функції.md](mathematics/functions/16%20Гіперболічні%20функції.md) — ch, sh, th, гіпербола, правило Осборна, обернені, ланцюгова лінія.
- **Дослідження функцій** (2026-12-23): [17 Дослідження функцій.md](mathematics/functions/17%20Дослідження%20функцій.md) — план, монотонність, неперервність, асимптоти, екстремуми без похідної, опуклість.
- **Дробово-раціональна функція** (2027-01-02): [18 Дробово-раціональна функція.md](mathematics/functions/18%20Дробово-раціональна%20функція.md) — гіпербола й ціла частина, полюси та дірки, кратність, горизонтальна й похила асимптоти, область значень, насичення.

### Ймовірність і статистика

- **Статус:** повністю покрито (2026-12-23).
- **Де:** [mathematics/statistics](mathematics/statistics/Ймовірність%20і%20статистика%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Описова статистика** (2026-12-23, поглиблено 2027-01-02): [01 Описова статистика.md](mathematics/statistics/01%20Описова%20статистика.md) — середні, медіана, розкид, квартилі, об'єднання груп, обчислення на льоту, нерівність Чебишова для даних.
- **Ймовірність** (2026-12-23, поглиблено 2027-01-02): [02 Ймовірність.md](mathematics/statistics/02%20Ймовірність.md) — аксіоми, правила додавання й множення, незалежність, парадокс Бертрана, Монте-Карло.
- **Комбінаторна ймовірність** (2026-12-23, поглиблено 2027-01-02): [03 Комбінаторна ймовірність.md](mathematics/statistics/03%20Комбінаторна%20ймовірність.md) — моделі вибору, симетрія, покер, безлад, дні народження, збирач наклейок, принцип відбиття.
- **Умовна ймовірність і формула Баєса** (2026-12-23, поглиблено 2027-01-02): [04 Умовна ймовірність і формула Баєса.md](mathematics/statistics/04%20Умовна%20ймовірність%20і%20формула%20Баєса.md) — умова, повна ймовірність, Баєс, умовна незалежність, парадокси Сімпсона й Монті Голла, шанси.
- **Математичне сподівання і дисперсія** (2026-12-23, поглиблено 2027-01-02): [05 Математичне сподівання і дисперсія.md](mathematics/statistics/05%20Математичне%20сподівання%20і%20дисперсія.md) — лінійність, індикатори, перший крок, повне сподівання, нерівності Маркова й Чебишова.
- **Розподіли ймовірностей** (2026-12-23, поглиблено 2027-01-02): [06 Розподіли ймовірностей.md](mathematics/statistics/06%20Розподіли%20ймовірностей.md) — біноміальний, геометричний, Пуассона, гіпергеометричний, нормальний, експоненційний і їхні історії.
- **Неперервні випадкові величини** (2026-12-23, поглиблено 2027-01-02): [07 Неперервні випадкові величини.md](mathematics/statistics/07%20Неперервні%20випадкові%20величини.md) — щільність, функція розподілу, квантилі, перетворення, генерація, найбільше й найменше.
- **Сумісні розподіли** (2026-12-23, поглиблено 2027-01-02): [08 Сумісні розподіли.md](mathematics/statistics/08%20Сумісні%20розподіли.md) — таблиці пар, коваріація, дисперсія суми, згортка, умовне сподівання.
- **Граничні теореми** (2026-12-23, поглиблено 2027-01-02): [09 Граничні теореми.md](mathematics/statistics/09%20Граничні%20теореми.md) — закон великих чисел, центральна гранична теорема, дельта-метод, оцінка Гефдінга, випадкове блукання.
- **Статистичні висновки** (2026-12-23, поглиблено 2027-01-02): [10 Статистичні висновки.md](mathematics/statistics/10%20Статистичні%20висновки.md) — довірчі інтервали, перевірка гіпотез, перестановочний тест, бутстреп, потужність, хі-квадрат, t-критерій.
- **Оцінювання параметрів** (2026-12-23, поглиблено 2027-01-02): [11 Оцінювання параметрів.md](mathematics/statistics/11%20Оцінювання%20параметрів.md) — зміщення й дисперсія, метод моментів, найбільша правдоподібність, баєсове оцінювання, стиснення.
- **Регресія і кореляція** (2026-12-23, поглиблено 2027-01-02): [12 Регресія і кореляція.md](mathematics/statistics/12%20Регресія%20і%20кореляція.md) — кореляція, найменші квадрати, повернення до середнього, точність нахилу, прихована змінна, логістична регресія.
- **Марковські ланцюги** (2026-12-23, поглиблено 2027-01-02): [13 Марковські ланцюги.md](mathematics/statistics/13%20Марковські%20ланцюги.md) — матриця переходів, рівновага, блукання на графах, поглинання, PageRank, MCMC.
- **Процес Пуассона і черги** (2026-12-25, поглиблено 2027-01-02): [14 Процес Пуассона і черги.md](mathematics/statistics/14%20Процес%20Пуассона%20і%20черги.md) — три означення, злиття й проріджування, генератор, черга M/M/1, закон Літтла.
- **Мартингали** (2026-12-25, поглиблено 2027-01-02): [15 Мартингали.md](mathematics/statistics/15%20Мартингали.md) — умовне сподівання, моменти зупинки, розорення гравця, збіжність, нерівність Азуми.
- **Броунівський рух і формула Іто** (2026-12-25, поглиблено 2027-01-02): [16 Броунівський рух і формула Іто.md](mathematics/statistics/16%20Броунівський%20рух%20і%20формула%20Іто.md) — квадратична варіація, інтеграл Іто, стохастичні рівняння, Фейнман — Кац.
- **Дисперсійний аналіз і множинні порівняння** (2026-12-25, поглиблено 2027-01-02): [17 Дисперсійний аналіз і множинні порівняння.md](mathematics/statistics/17%20Дисперсійний%20аналіз%20і%20множинні%20порівняння.md) — лема Неймана — Пірсона, F-критерій, плани, Холм, Бенджаміні — Гохберг, лінійна модель.
- **Баєсова статистика** (2026-12-25, поглиблено 2027-01-02): [18 Баєсова статистика.md](mathematics/statistics/18%20Баєсова%20статистика.md) — спряжені розподіли, MCMC, ієрархічні моделі, порівняння моделей.
- **Часові ряди** (2026-12-25, поглиблено 2027-01-02): [19 Часові ряди.md](mathematics/statistics/19%20Часові%20ряди.md) — стаціонарність, AR, MA, хибна регресія, спектр, фільтр Калмана.
- **Причинність** (2026-12-25, поглиблено 2027-01-02): [20 Причинність.md](mathematics/statistics/20%20Причинність.md) — можливі результати, графи, чорний хід, інструмент, різниця різниць, розрив.

### Лінійна алгебра

- **Статус:** повністю покрито (2026-12-23).
- **Де:** [mathematics/linear-algebra](mathematics/linear-algebra/Лінійна%20алгебра%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Вектори і матриці** (2026-12-23, поглиблено 2027-01-02): [01 Вектори і матриці.md](mathematics/linear-algebra/01%20Вектори%20і%20матриці.md) — довжина, скалярний і векторний добуток, матриця як перетворення, композиція, нерівність Коші, дзеркала й проєкції, блоки.
- **Метод Гауса і ранг** (2026-12-23, поглиблено 2027-01-02): [02 Метод Гауса і ранг.md](mathematics/linear-algebra/02%20Метод%20Гауса%20і%20ранг.md) — східчастий вигляд, загальний розв'язок, ранг рядків і стовпців, LU, головний елемент, обумовленість, альтернатива Фредгольма.
- **Визначники** (2026-12-23, поглиблено 2027-01-02): [03 Визначники.md](mathematics/linear-algebra/03%20Визначники.md) — об'єм зі знаком, три правила, перестановки, розклад за рядком, добуток, Крамер, Вандермонд, формула шнурівки.
- **Лінійні простори і базис** (2026-12-23, поглиблено 2027-01-02): [04 Лінійні простори і базис.md](mathematics/linear-algebra/04%20Лінійні%20простори%20і%20базис.md) — аксіоми, підпростори, незалежність, розмірність, заміна базису, чотири простори матриці, базиси функцій і XOR.
- **Лінійні відображення** (2026-12-23, поглиблено 2027-01-02): [05 Лінійні відображення.md](mathematics/linear-algebra/05%20Лінійні%20відображення.md) — матриця відображення, ядро й образ, подібність, проєкції, афінні перетворення, двоїстість, матриця Якобі.
- **Ортогональність і найменші квадрати** (2026-12-23, поглиблено 2027-01-02): [06 Ортогональність і найменші квадрати.md](mathematics/linear-algebra/06%20Ортогональність%20і%20найменші%20квадрати.md) — проєкція, нормальні рівняння, ортогональні матриці, Грам–Шмідт, QR, скалярний добуток функцій.
- **Власні значення, SVD і PCA** (2026-12-23, поглиблено 2027-01-02): [07 Власні значення, SVD і PCA.md](mathematics/linear-algebra/07%20Власні%20значення,%20SVD%20і%20PCA.md) — характеристичний многочлен, діагоналізація, спектральна теорема, комплексні λ, степеневий метод, динаміка, ланцюг Маркова; огляд SVD і PCA.
- **Квадратичні форми** (2026-12-23, поглиблено 2027-01-02): [08 Квадратичні форми.md](mathematics/linear-algebra/08%20Квадратичні%20форми.md) — знак форми, повні квадрати, критерій Сильвестра, головні осі, гессіан, розклад Холецького.
- **Сингулярний розклад** (2026-12-23, поглиблено 2027-01-02): [09 Сингулярний розклад.md](mathematics/linear-algebra/09%20Сингулярний%20розклад.md) — існування, норми, псевдообернена, найкраще наближення рангу k, найкращий поворот, рекомендації.
- **Метод головних компонент** (2026-12-23, поглиблено 2027-01-02): [10 Метод головних компонент.md](mathematics/linear-algebra/10%20Метод%20головних%20компонент.md) — коваріаційна матриця, чому власні вектори, масштаб, вибір кількості, тлумачення, межі методу.
- **Жорданова форма** (2026-12-25, поглиблено 2027-01-02): [11 Жорданова форма.md](mathematics/linear-algebra/11%20Жорданова%20форма.md) — алгебраїчна й геометрична кратність, ланцюжки, мінімальний многочлен, Гамільтон — Келі, функції від матриці.
- **Двоїстий простір і тензори** (2026-12-25, поглиблено 2027-01-02): [12 Двоїстий простір і тензори.md](mathematics/linear-algebra/12%20Двоїстий%20простір%20і%20тензори.md) — ковектори, зміна базису, тензорний добуток, заплутаність, зовнішній добуток.
- **Чисельна лінійна алгебра** (2026-12-25, поглиблено 2027-01-02): [13 Чисельна лінійна алгебра.md](mathematics/linear-algebra/13%20Чисельна%20лінійна%20алгебра.md) — обумовленість, стійкість, LU, QR, спряжені градієнти, QR-алгоритм.

### Математичний аналіз

- **Статус:** повністю покрито (2026-12-23).
- **Де:** [mathematics/calculus](mathematics/calculus/Математичний%20аналіз%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Границя послідовності** (2026-12-23, поглиблено 2027-01-02): [01 Границя послідовності.md](mathematics/calculus/01%20Границя%20послідовності.md) — від Зенона до означення через три невдалі спроби, ε і N, доведення за означенням, арифметика границь, ієрархія росту, монотонні обмежені й e, рекурентні трьома способами, підпослідовності, Коші, Штольц, границя на комп'ютері.
- **Границі і неперервність** (2026-12-23, поглиблено 2027-01-02): [02 Границі і неперервність.md](mathematics/calculus/02%20Границі%20і%20неперервність.md) — ε–δ, чудові границі, неперервність, теорема про проміжне значення, асимптоти.
- **Похідна** (2026-12-23, поглиблено 2027-01-02): [03 Похідна.md](mathematics/calculus/03%20Похідна.md) — нахил і швидкість, правила з доведеннями, ланцюгове правило, диференціал.
- **Техніка диференціювання** (2026-12-23, поглиблено 2027-01-02): [04 Техніка диференціювання.md](mathematics/calculus/04%20Техніка%20диференціювання.md) — повна таблиця, логарифмічне, неявне, параметричне, обернені функції, автоматичне диференціювання.
- **Застосування похідної** (2026-12-23, поглиблено 2027-01-02): [05 Застосування похідної.md](mathematics/calculus/05%20Застосування%20похідної.md) — екстремуми, опуклість, Лагранж, Лопіталь, Ньютон, оптимізація.
- **Інтеграл** (2026-12-23, поглиблено 2027-01-02): [06 Інтеграл.md](mathematics/calculus/06%20Інтеграл.md) — сума Рімана, основна теорема, заміна, частинами, площі.
- **Техніка інтегрування** (2026-12-23, поглиблено 2027-01-02): [07 Техніка інтегрування.md](mathematics/calculus/07%20Техніка%20інтегрування.md) — заміни, частинами, раціональні дроби, тригонометричні, симетрія, параметр.
- **Невласні інтеграли** (2026-12-23, поглиблено 2027-01-02): [08 Невласні інтеграли.md](mathematics/calculus/08%20Невласні%20інтеграли.md) — нескінченні проміжки й функції, порівняння, дзвін Гаусса, гамма-функція.
- **Застосування інтеграла** (2026-12-23, поглиблено 2027-01-02): [09 Застосування інтеграла.md](mathematics/calculus/09%20Застосування%20інтеграла.md) — метод елемента, площі, об'єми, дуги, поверхні, центр мас, робота.
- **Ряди і число e** (2026-12-23, поглиблено 2027-01-02): [10 Ряди і число e.md](mathematics/calculus/10%20Ряди%20і%20число%20e.md) — геометричний і гармонічний ряди, ознаки збіжності, число e, степеневі ряди.
- **Ряди Тейлора** (2026-12-23, поглиблено 2027-01-02): [11 Ряди Тейлора.md](mathematics/calculus/11%20Ряди%20Тейлора.md) — коефіцієнти, залишок, п'ять основних рядів, границі, радіус, формула Ейлера.
- **Функції кількох змінних** (2026-12-23, поглиблено 2027-01-02): [12 Функції кількох змінних.md](mathematics/calculus/12%20Функції%20кількох%20змінних.md) — частинні похідні, градієнт, дотична площина, гессіан, множники Лагранжа, спуск.
- **Кратні інтеграли** (2026-12-23, поглиблено 2027-01-02): [13 Кратні інтеграли.md](mathematics/calculus/13%20Кратні%20інтеграли.md) — Фубіні, межі, якобіан, полярні й сферичні, центр мас, Монте-Карло.
- **Криволінійні та поверхневі інтеграли** (2027-01-02): [14 Криволінійні та поверхневі інтеграли.md](mathematics/calculus/14%20Криволінійні%20та%20поверхневі%20інтеграли.md) — довжина, маса дроту, робота, площа поверхні, потік, орієнтація, незалежність від параметризації.
- **Векторний аналіз** (2026-12-23, поглиблено 2027-01-02): [15 Векторний аналіз.md](mathematics/calculus/15%20Векторний%20аналіз.md) — div і rot, робота поля, потенціал, Грін, Гаусс, Стокс.
- **Диференціальні рівняння** (2026-12-23, поглиблено 2027-01-02): [16 Диференціальні рівняння.md](mathematics/calculus/16%20Диференціальні%20рівняння.md) — відокремлювані, лінійні, логістичне, коливання, резонанс, системи, Рунге–Кутта.
- **Ряди Фур'є** (2026-12-23, поглиблено 2027-01-02): [17 Ряди Фур'є.md](mathematics/calculus/17%20Ряди%20Фур'є.md) — коефіцієнти як проєкції, Гіббс, Парсеваль, комплексна форма, FFT, відліки.
- **Чисельні методи** (2026-12-23, поглиблено 2027-01-02): [18 Чисельні методи.md](mathematics/calculus/18%20Чисельні%20методи.md) — похибки, корені, похідна, Сімпсон, інтерполяція, жорсткі рівняння.
- **Наближення функцій і стійкість обчислень** (2027-01-02): [19 Наближення функцій і стійкість обчислень.md](mathematics/calculus/19%20Наближення%20функцій%20і%20стійкість%20обчислень.md) — міри похибки, Тейлор, найменші квадрати, Чебишов, явище Рунге, сплайни, обумовленість, стійкість.

### Дискретна математика

- **Статус:** повністю покрито (2026-12-23).
- **Де:** [mathematics/discrete](mathematics/discrete/Дискретна%20математика%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Булева алгебра і логічні схеми** (2026-12-23): [01 Булева алгебра і логічні схеми.md](mathematics/discrete/01%20Булева%20алгебра%20і%20логічні%20схеми.md) — закони, ДНФ і КНФ, повнота, поліном Жегалкіна, карти Карно, суматори, SAT.
- **Комбінаторика і рекурентності** (2026-12-23): [02 Комбінаторика і рекурентності.md](mathematics/discrete/02%20Комбінаторика%20і%20рекурентності.md) — правила підрахунку, зірочки й перегородки, Стірлінг, Каталан, Діріхле, лема Бернсайда.
- **Рекурентні співвідношення** (2026-12-23): [03 Рекурентні співвідношення.md](mathematics/discrete/03%20Рекурентні%20співвідношення.md) — складання, характеристичне рівняння, неоднорідні, системи, різниці, Йосип Флавій.
- **Твірні функції** (2026-12-23): [04 Твірні функції.md](mathematics/discrete/04%20Твірні%20функції.md) — словник рядів, згортка, розмін монет, експоненційні, ймовірнісні, асимптотика.
- **Теорія чисел і модульна арифметика** (2026-12-23): [05 Теорія чисел і модульна арифметика.md](mathematics/discrete/05%20Теорія%20чисел%20і%20модульна%20арифметика.md) — Евклід, обернені, Ферма й Ейлер, китайська теорема, лишки, перевірка простоти.
- **Криптографія** (2026-12-23): [06 Криптографія.md](mathematics/discrete/06%20Криптографія.md) — цілі захисту, одноразовий блокнот, AES, хеші, Діффі–Геллман, RSA, підписи, TLS.
- **Теорія графів** (2026-12-23): [07 Теорія графів.md](mathematics/discrete/07%20Теорія%20графів.md) — подання, обходи, найкоротші шляхи, Ейлер і Гамільтон, планарність, розфарбування, лапласіан.
- **Дерева і кістяки** (2026-12-23): [08 Дерева і кістяки.md](mathematics/discrete/08%20Дерева%20і%20кістяки.md) — п'ять означень, код Прюфера, мінімальний кістяк, динаміка на деревах, дерева пошуку.
- **Потоки і паросполучення** (2026-12-23): [09 Потоки і паросполучення.md](mathematics/discrete/09%20Потоки%20і%20паросполучення.md) — максимальний потік, мінімальний розріз, Голл, Кеніг, призначення, стабільні пари.
- **Складність алгоритмів** (2026-12-23): [10 Складність алгоритмів.md](mathematics/discrete/10%20Складність%20алгоритмів.md) — O, Ω, Θ, основна теорема, амортизація, нижні межі, P і NP.
- **Автомати і формальні мови** (2026-12-23): [11 Автомати і формальні мови.md](mathematics/discrete/11%20Автомати%20і%20формальні%20мови.md) — ДСА, НСА, регулярні вирази, накачування, граматики, машина Тюрінга, проблема зупинки.
- **Теорія інформації** (2026-12-23): [12 Теорія інформації.md](mathematics/discrete/12%20Теорія%20інформації.md) — ентропія, коди Гаффмана, взаємна інформація, канал із шумом, код Геммінга.

### Абстрактна алгебра

- **Статус:** повністю покрито (2026-12-25).
- **Де:** [mathematics/abstract-algebra](mathematics/abstract-algebra/Абстрактна%20алгебра%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Групи** (2026-12-25): [01 Групи.md](mathematics/abstract-algebra/01%20Групи.md) — аксіоми, порядки, циклічні групи, перестановки й парність, симетрії многокутника, мала класифікація.
- **Підгрупи і теорема Лагранжа** (2026-12-25): [02 Підгрупи і теорема Лагранжа.md](mathematics/abstract-algebra/02%20Підгрупи%20і%20теорема%20Лагранжа.md) — суміжні класи, індекс, Ферма й Ейлер як наслідки, RSA, нормальні й прості групи.
- **Гомоморфізми і фактор-групи** (2026-12-25): [03 Гомоморфізми і фактор-групи.md](mathematics/abstract-algebra/03%20Гомоморфізми%20і%20фактор-групи.md) — ядро, образ, теореми про ізоморфізм, Келі, комутант, розв'язні групи, напівпрямий добуток.
- **Дії груп, лема Бернсайда і теореми Силова** (2026-12-25): [04 Дії груп, лема Бернсайда і теореми Силова.md](mathematics/abstract-algebra/04%20Дії%20груп,%20лема%20Бернсайда%20і%20теореми%20Силова.md) — орбіти, стабілізатори, підрахунок з точністю до симетрії, рівняння класів, Коші, Силов.
- **Кільця та ідеали** (2026-12-25): [05 Кільця та ідеали.md](mathematics/abstract-algebra/05%20Кільця%20та%20ідеали.md) — дві дії, області, ідеали, фактор-кільця, прості й максимальні, китайська теорема, дуальні числа.
- **Многочлени і однозначний розклад** (2026-12-25): [06 Многочлени і однозначний розклад.md](mathematics/abstract-algebra/06%20Многочлени%20і%20однозначний%20розклад.md) — просте й незвідне, евклідові кільця, гауссові числа, Ейзенштейн, кругові многочлени.
- **Розширення полів і скінченні поля** (2026-12-25): [07 Розширення полів і скінченні поля.md](mathematics/abstract-algebra/07%20Розширення%20полів%20і%20скінченні%20поля.md) — степінь, вежа, неможливі побудови, поля розкладу, 𝔽_q, AES і Рід–Соломон.
- **Теорія Галуа** (2026-12-25): [08 Теорія Галуа.md](mathematics/abstract-algebra/08%20Теорія%20Галуа.md) — автоморфізми, основна теорема, розв'язність у радикалах, конкретне нерозв'язне рівняння.

### Комплексний аналіз

- **Статус:** повністю покрито (2026-12-25).
- **Де:** [mathematics/complex-analysis](mathematics/complex-analysis/Комплексний%20аналіз%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Комплексна похідна** (2026-12-25): [01 Комплексна похідна.md](mathematics/complex-analysis/01%20Комплексна%20похідна.md) — умови Коші — Рімана, похідна як поворот і розтяг, гармонічні функції, плоский потік.
- **Елементарні функції комплексної змінної** (2026-12-25): [02 Елементарні функції комплексної змінної.md](mathematics/complex-analysis/02%20Елементарні%20функції%20комплексної%20змінної.md) — експонента, синус, логарифм, степінь, гілки, розрізи, поверхні Рімана.
- **Комплексний інтеграл і теорема Коші** (2026-12-25): [03 Комплексний інтеграл і теорема Коші.md](mathematics/complex-analysis/03%20Комплексний%20інтеграл%20і%20теорема%20Коші.md) — деформація контура, формула Коші, Ліувілль, основна теорема алгебри, принцип максимуму.
- **Ряди Тейлора і Лорана** (2026-12-25): [04 Ряди Тейлора і Лорана.md](mathematics/complex-analysis/04%20Ряди%20Тейлора%20і%20Лорана.md) — радіус до найближчої особливості, єдиність, продовження, усувні, полюси, істотні.
- **Лишки** (2026-12-25): [05 Лишки.md](mathematics/complex-analysis/05%20Лишки.md) — обчислення лишків, чотири типи інтегралів, суми рядів, принцип аргументу, Руше.
- **Конформні відображення** (2026-12-25): [06 Конформні відображення.md](mathematics/complex-analysis/06%20Конформні%20відображення.md) — збереження кутів, перетворення Мебіуса, словник областей, рівняння Лапласа, крило Жуковського, карти.
- **Гамма-функція і дзета-функція** (2026-12-25): [07 Гамма-функція і дзета-функція.md](mathematics/complex-analysis/07%20Гамма-функція%20і%20дзета-функція.md) — факторіал для всіх чисел, бета, Стірлінг, добуток Ейлера, ζ(−1), нулі й прості числа.

### Дійсний і функціональний аналіз

- **Статус:** повністю покрито (2026-12-25).
- **Де:** [mathematics/real-analysis](mathematics/real-analysis/Дійсний%20і%20функціональний%20аналіз%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Метричні простори** (2026-12-25): [01 Метричні простори.md](mathematics/real-analysis/01%20Метричні%20простори.md) — відстань, відкриті й замкнені, повнота, компактність, зв'язність, теорема Бера.
- **Стискальні відображення** (2026-12-25): [02 Стискальні відображення.md](mathematics/real-analysis/02%20Стискальні%20відображення.md) — теорема Банаха, метод Ньютона, теорема Пікара, PageRank, фрактали, Брауер.
- **Рівномірна збіжність** (2026-12-25): [03 Рівномірна збіжність.md](mathematics/real-analysis/03%20Рівномірна%20збіжність.md) — порядок кванторів, перестановка границь, M-ознака, явище Гіббса, апроксимація многочленами.
- **Міра Лебега** (2026-12-25): [04 Міра Лебега.md](mathematics/real-analysis/04%20Міра%20Лебега.md) — σ-алгебри, побудова, множини міри нуль, Кантор, Віталі, Борель — Кантеллі.
- **Інтеграл Лебега** (2026-12-25): [05 Інтеграл Лебега.md](mathematics/real-analysis/05%20Інтеграл%20Лебега.md) — шари значень, Леві, Фату, мажорована збіжність, Фубіні, простори L^p, щільності.
- **Гільбертові простори** (2026-12-25): [06 Гільбертові простори.md](mathematics/real-analysis/06%20Гільбертові%20простори.md) — проєкція, ортонормовані базиси, Парсеваль, теорема Рісса, спектральна теорема.
- **Банахові простори** (2026-12-25): [07 Банахові простори.md](mathematics/real-analysis/07%20Банахові%20простори.md) — норми, обмежені оператори, Ган — Банах, рівномірна обмеженість, відкрите відображення.
- **Перетворення Фур'є** (2026-12-25): [08 Перетворення Фур'є.md](mathematics/real-analysis/08%20Перетворення%20Фур'є.md) — таблиця, згортка, Планшерель, невизначеність, теорема відліків, FFT.

### Диференціальні рівняння

- **Статус:** повністю покрито (2026-12-25).
- **Де:** [mathematics/differential-equations](mathematics/differential-equations/Диференціальні%20рівняння%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Методи для рівнянь першого порядку** (2026-12-25): [01 Методи для рівнянь першого порядку.md](mathematics/differential-equations/01%20Методи%20для%20рівнянь%20першого%20порядку.md) — відокремлювані, лінійні, однорідні, Бернуллі, повні диференціали, Клеро, рівноваги.
- **Рівняння другого порядку і граничні задачі** (2027-01-02): [02 Рівняння другого порядку і граничні задачі.md](mathematics/differential-equations/02%20Рівняння%20другого%20порядку%20і%20граничні%20задачі.md) — будова розв'язків, вронськіан, резонанс, варіація сталих, граничні задачі, власні значення, стрільба.
- **Лінійні системи і матрична експонента** (2026-12-25): [03 Лінійні системи і матрична експонента.md](mathematics/differential-equations/03%20Лінійні%20системи%20і%20матрична%20експонента.md) — e^{At}, моди, жорданова клітина, Дюамель, зв'язані коливання, Флоке.
- **Фазові портрети і стійкість** (2026-12-25): [04 Фазові портрети і стійкість.md](mathematics/differential-equations/04%20Фазові%20портрети%20і%20стійкість.md) — класифікація за слідом і визначником, лінеаризація, маятник, хижак — жертва, Ляпунов.
- **Граничні цикли, біфуркації і хаос** (2026-12-25): [05 Граничні цикли, біфуркації і хаос.md](mathematics/differential-equations/05%20Граничні%20цикли,%20біфуркації%20і%20хаос.md) — Пуанкаре — Бендіксон, Гопф, логістичне відображення, Лоренц, показник Ляпунова.
- **Перетворення Лапласа** (2026-12-25): [06 Перетворення Лапласа.md](mathematics/differential-equations/06%20Перетворення%20Лапласа.md) — таблиця, сходинка й удар, передавальна функція, полюси, керування.
- **Ряди і спеціальні функції** (2026-12-25): [07 Ряди і спеціальні функції.md](mathematics/differential-equations/07%20Ряди%20і%20спеціальні%20функції.md) — Фробеніус, Бессель, Лежандр, Ерміт, Штурм — Ліувілль, ВКБ.
- **Рівняння теплопровідності** (2026-12-25): [08 Рівняння теплопровідності.md](mathematics/differential-equations/08%20Рівняння%20теплопровідності.md) — розділення змінних, ядро, принцип максимуму, сітка, випадкове блукання.
- **Хвильове рівняння і рівняння Лапласа** (2026-12-25): [09 Хвильове рівняння і рівняння Лапласа.md](mathematics/differential-equations/09%20Хвильове%20рівняння%20і%20рівняння%20Лапласа.md) — Д'Аламбер, струна, дисперсія, гармонічні функції, функція Гріна.
- **Варіаційне числення** (2026-12-25): [10 Варіаційне числення.md](mathematics/differential-equations/10%20Варіаційне%20числення.md) — Ейлер — Лагранж, брахістохрона, множники Лагранжа, Рітц, найменша дія.

### Оптимізація і теорія ігор

- **Статус:** повністю покрито (2026-12-25).
- **Де:** [mathematics/optimization](mathematics/optimization/Оптимізація%20і%20теорія%20ігор%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Опуклість** (2026-12-25): [01 Опуклість.md](mathematics/optimization/01%20Опуклість.md) — опуклі множини й функції, локальний = глобальний, Єнсен, субградієнт, спряжена функція.
- **Лінійне програмування** (2026-12-25): [02 Лінійне програмування.md](mathematics/optimization/02%20Лінійне%20програмування.md) — вершини, симплекс-метод, двоїстість, тіньові ціни, цілочислові задачі.
- **Умови Каруша — Куна — Таккера** (2026-12-25): [03 Умови Каруша — Куна — Таккера.md](mathematics/optimization/03%20Умови%20Каруша%20—%20Куна%20—%20Таккера.md) — рівновага сил, множники, двоїста задача, опорні вектори, заливання водою.
- **Градієнтні методи** (2026-12-25): [04 Градієнтні методи.md](mathematics/optimization/04%20Градієнтні%20методи.md) — крок і збіжність, імпульс, Ньютон, стохастичний градієнт, Adam, обмеження.
- **Теорія ігор** (2026-12-25): [05 Теорія ігор.md](mathematics/optimization/05%20Теорія%20ігор.md) — рівновага Неша, мішані стратегії, мінімакс, повторні й еволюційні ігри, ціна анархії.
- **Аукціони, голосування і кооперація** (2026-12-25): [06 Аукціони, голосування і кооперація.md](mathematics/optimization/06%20Аукціони,%20голосування%20і%20кооперація.md) — Вікрі, VCG, Ґейл — Шеплі, теорема Ерроу, вектор Шеплі.

### Теорія чисел

- **Статус:** повністю покрито (2026-12-25).
- **Де:** [mathematics/number-theory](mathematics/number-theory/Теорія%20чисел%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Арифметичні функції і розподіл простих** (2026-12-25): [01 Арифметичні функції і розподіл простих.md](mathematics/number-theory/01%20Арифметичні%20функції%20і%20розподіл%20простих.md) — τ, σ, φ, μ, згортка Діріхле, обернення Мебіуса, теорема про прості, прогресії.
- **Первісні корені і квадратична взаємність** (2026-12-25): [02 Первісні корені і квадратична взаємність.md](mathematics/number-theory/02%20Первісні%20корені%20і%20квадратична%20взаємність.md) — порядки, дискретний логарифм, символи Лежандра і Якобі, закон Гауса, суми квадратів.
- **Ланцюгові дроби і рівняння Пелля** (2026-12-25): [03 Ланцюгові дроби і рівняння Пелля.md](mathematics/number-theory/03%20Ланцюгові%20дроби%20і%20рівняння%20Пелля.md) — найкращі наближення, періодичність, одиниці, міра ірраціональності.
- **Алгебраїчні числа і p-адичні числа** (2026-12-25): [04 Алгебраїчні числа і p-адичні числа.md](mathematics/number-theory/04%20Алгебраїчні%20числа%20і%20p-адичні%20числа.md) — кільця цілих, гаусові числа, ідеали, число класів, лема Гензеля, велика теорема Ферма.
- **Еліптичні криві** (2026-12-25): [05 Еліптичні криві.md](mathematics/number-theory/05%20Еліптичні%20криві.md) — додавання точок, раціональні точки, криві над скінченним полем, криптографія, модулярність.

### Логіка і теорія множин

- **Статус:** повністю покрито (2026-12-25).
- **Де:** [mathematics/logic](mathematics/logic/Логіка%20і%20теорія%20множин%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Логіка предикатів і доведення** (2026-12-25): [01 Логіка предикатів і доведення.md](mathematics/logic/01%20Логіка%20предикатів%20і%20доведення.md) — квантори, моделі, виведення, повнота, компактність, нестандартні моделі.
- **Обчислюваність і теореми Геделя** (2026-12-25): [02 Обчислюваність і теореми Геделя.md](mathematics/logic/02%20Обчислюваність%20і%20теореми%20Геделя.md) — машини Тюрінга, проблема зупинки, теорема Райса, неповнота, працьовитий бобер.
- **Аксіоми теорії множин і ординали** (2026-12-25): [03 Аксіоми теорії множин і ординали.md](mathematics/logic/03%20Аксіоми%20теорії%20множин%20і%20ординали.md) — парадокс Рассела, ZFC, цілком упорядковані множини, ординальна арифметика.
- **Аксіома вибору і континуум-гіпотеза** (2026-12-25): [04 Аксіома вибору і континуум-гіпотеза.md](mathematics/logic/04%20Аксіома%20вибору%20і%20континуум-гіпотеза.md) — лема Цорна, базис Гамеля, кардинали, незалежність.

### Диференціальна геометрія і топологія

- **Статус:** повністю покрито (2026-12-25).
- **Де:** [mathematics/geometry-topology](mathematics/geometry-topology/Диференціальна%20геометрія%20і%20топологія%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Криві** (2026-12-25): [01 Криві.md](mathematics/geometry-topology/01%20Криві.md) — натуральний параметр, кривина, скрут, тригранник Френе, глобальні теореми.
- **Поверхні і кривина Гаусса** (2026-12-25): [02 Поверхні і кривина Гаусса.md](mathematics/geometry-topology/02%20Поверхні%20і%20кривина%20Гаусса.md) — перша й друга форми, головні кривини, Theorema Egregium, мінімальні поверхні.
- **Геодезичні і теорема Гаусса — Бонне** (2026-12-25): [03 Геодезичні і теорема Гаусса — Бонне.md](mathematics/geometry-topology/03%20Геодезичні%20і%20теорема%20Гаусса%20—%20Бонне.md) — геодезичні, паралельне перенесення, голономія, кривина й ейлерова характеристика.
- **Топологічні простори** (2027-01-02): [04 Топологічні простори.md](mathematics/geometry-topology/04%20Топологічні%20простори.md) — відкриті множини, неперервність через прообраз, гомеоморфізм, зв'язність, компактність, гаусдорфовість, склеювання.
- **Фундаментальна група і накриття** (2026-12-25): [05 Фундаментальна група і накриття.md](mathematics/geometry-topology/05%20Фундаментальна%20група%20і%20накриття.md) — гомотопія, π₁, накриття, ван Кампен, Брауер, спін.
- **Гомології** (2026-12-25): [06 Гомології.md](mathematics/geometry-topology/06%20Гомології.md) — ланцюги, межа, числа Бетті, ейлерова характеристика, топологія даних.
- **Многовиди і диференціальні форми** (2026-12-25): [07 Многовиди і диференціальні форми.md](mathematics/geometry-topology/07%20Многовиди%20і%20диференціальні%20форми.md) — атлас, форми, зовнішній диференціал, Стокс, де Рам, групи Лі.
- **Ріманова геометрія** (2027-01-02): [08 Ріманова геометрія.md](mathematics/geometry-topology/08%20Ріманова%20геометрія.md) — метрика, зв'язність, геодезичні, тензор Рімана, секційна кривина, рівняння Якобі, тяжіння.

### Дроби

- **Статус:** повністю покрито (2026-12-12).
- **Де:** [mathematics/fractions](mathematics/fractions/Дроби%20—%20зміст.md) — 8 нотаток і зміст з порядком вивчення; номер у назві файлу — порядок вивчення. Відповіді задач пораховано точною дробовою арифметикою. Збірник вправ `fraction-exercises.md` лишився окремо.

- **Звичайні дроби** (2026-12-12): [01 Звичайні дроби.md](mathematics/fractions/01%20Звичайні%20дроби.md) — сім змістів дробу, правильні й неправильні дроби, основна властивість, порівняння, частина від числа і число за частиною.
- **Рівні дроби і спільний знаменник** (2026-12-12): [02 Рівні дроби, скорочення і спільний знаменник.md](mathematics/fractions/02%20Рівні%20дроби,%20скорочення%20і%20спільний%20знаменник.md) — чому множать чисельник і знаменник разом, заборонені «скорочення», НСД і НСК, найменший спільний знаменник, ціле як дріб, знак дробу.
- **Додавання і віднімання** (2026-12-12): [03 Додавання і віднімання дробів.md](mathematics/fractions/03%20Додавання%20і%20віднімання%20дробів.md) — знаменник як одиниця виміру, модель годинника, чому $\frac{1}{2}+\frac{1}{3}\ne\frac{2}{5}$, три змісти віднімання, розщеплення дробу.
- **Множення** (2026-12-12): [04 Множення дробів.md](mathematics/fractions/04%20Множення%20дробів.md) — множення як «від», площа, масштаб, швидкість, ймовірність, скорочення навхрест, чому добуток буває меншим.
- **Ділення** (2026-12-12): [05 Ділення дробів.md](mathematics/fractions/05%20Ділення%20дробів.md) — вміщення і ціна одиниці, п'ять пояснень, чому перевертають дільник, остача в частинах дільника, ділення на нуль.
- **Мішані числа** (2026-12-12): [06 Мішані числа.md](mathematics/fractions/06%20Мішані%20числа.md) — переведення, позичання при відніманні, чому не можна множити частинами, ділення суми на число.
- **Вирази і задачі** (2026-12-12): [07 Вирази і задачі з дробами.md](mathematics/fractions/07%20Вирази%20і%20задачі%20з%20дробами.md) — порядок дій, складні й ланцюгові дроби, рівняння, три задачі на частини, «решта від решти», робота, рух, середня швидкість.
- **Дії з дробами — зведення** (2026-12-12): [08 Дії зі звичайними дробами.md](mathematics/fractions/08%20Дії%20зі%20звичайними%20дробами.md) — усі правила в таблицях, коли потрібен спільний знаменник, що відбувається з числом, мішані задачі на вибір дії.

### Геометрія

- **Статус:** повністю покрито (2026-12-12).
- **Де:** [mathematics/geometry](mathematics/geometry/Геометрія%20—%20зміст.md) — 33 нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення. Кожна нотатка: доведення кількома способами, ключовий приклад, типові помилки, «Коротко» і 50 задач з обчисленими відповідями.

- **Основи геометрії — аксіоми** (2026-12-12): [01 Основи геометрії — аксіоми.md](mathematics/geometry/01%20Основи%20геометрії%20—%20аксіоми.md) — точка, пряма, площина, аксіоми Евкліда і Гільберта, доведення від аксіом, що таке теорема і обернена теорема.
- **Кути** (2026-12-12): [02 Кути.md](mathematics/geometry/02%20Кути.md) — відрізки й промені, вимірювання кутів, суміжні й вертикальні кути з доведеннями, бісектриса, градуси й мінути.
- **Паралельні прямі** (2026-12-12): [03 Паралельні прямі.md](mathematics/geometry/03%20Паралельні%20прямі.md) — ознаки паралельності з доведеннями, кути при паралельних і січній, сума кутів трикутника, що рівносильне аксіомі паралельності, паралельність у координатах.
- **Трикутник** (2026-12-12): [04 Трикутник.md](mathematics/geometry/04%20Трикутник.md) — види трикутників, сума кутів кількома способами, зовнішній кут, нерівність трикутника, співвідношення сторін і кутів.
- **Рівність трикутників** (2026-12-12): [05 Рівність трикутників.md](mathematics/geometry/05%20Рівність%20трикутників.md) — три ознаки рівності з доведеннями, рівнобедрений трикутник, ознаки рівності прямокутних трикутників, ССК.
- **Чудові точки трикутника** (2026-12-12): [06 Чудові точки трикутника.md](mathematics/geometry/06%20Чудові%20точки%20трикутника.md) — медіани, бісектриси, висоти, серединні перпендикуляри; центроїд, інцентр, ортоцентр, центр описаного кола, пряма Ейлера.
- **Теорема Піфагора** (2026-12-12): [07 Теорема Піфагора.md](mathematics/geometry/07%20Теорема%20Піфагора.md) — шість доведень, обернена теорема, співвідношення в прямокутному трикутнику, піфагорові трійки, наслідки й застосування.
- **Подібність трикутників** (2026-12-12): [08 Подібність трикутників.md](mathematics/geometry/08%20Подібність%20трикутників.md) — ознаки подібності з доведеннями, теорема Фалеса, пропорційні відрізки, відношення площ, подібність у прямокутному трикутнику.
- **Тригонометрія прямокутного трикутника** (2026-12-12): [09 Тригонометрія прямокутного трикутника.md](mathematics/geometry/09%20Тригонометрія%20прямокутного%20трикутника.md) — синус, косинус, тангенс гострого кута, значення для 30°, 45°, 60°, тотожності, розв'язування прямокутних трикутників.
- **Чотирикутники** (2026-12-12): [10 Чотирикутники.md](mathematics/geometry/10%20Чотирикутники.md) — родовід чотирикутників, ознаки паралелограма з доведеннями, прямокутник, ромб, квадрат, трапеція, Варіньон.
- **Многокутники** (2026-12-12): [11 Многокутники.md](mathematics/geometry/11%20Многокутники.md) — сума кутів трьома способами, діагоналі, правильні многокутники, площа, паркети, зіркові многокутники, побудовність.
- **Коло і круг** (2026-12-12): [12 Коло і круг.md](mathematics/geometry/12%20Коло%20і%20круг.md) — хорди, дотичні, вписаний кут з доведенням трьох випадків, кути між хордами й січними, вписані й описані чотирикутники, Піто.
- **Метричні співвідношення в колі** (2026-12-12): [13 Метричні співвідношення в колі.md](mathematics/geometry/13%20Метричні%20співвідношення%20в%20колі.md) — хорди, січні, дотична і січна, степінь точки, радикальна вісь, стрілка дуги, Птолемей, Брахмагупта.
- **Довжина кола і число π** (2026-12-12): [14 Довжина кола і число π.md](mathematics/geometry/14%20Довжина%20кола%20і%20число%20π.md) — означення довжини кола, Архімед і формула подвоєння, π, радіани, площа круга чотирма способами, сектор, сегмент, кільце.
- **Площі фігур** (2026-12-12): [15 Площі фігур.md](mathematics/geometry/15%20Площі%20фігур.md) — площі з аксіом, сім формул площі трикутника з доведеннями, Герон, формула шнурка, Пік, метод площ.
- **Розв'язування трикутників** (2026-12-12): [16 Розв'язування трикутників.md](mathematics/geometry/16%20Розв'язування%20трикутників.md) — теореми косинусів і синусів кількома способами, неоднозначний випадок ССК, чотири типи задач, вимірювання на місцевості.
- **Метричні співвідношення в трикутнику** (2026-12-12): [17 Метричні співвідношення в трикутнику.md](mathematics/geometry/17%20Метричні%20співвідношення%20в%20трикутнику.md) — теорема Стюарта, медіани, бісектриси, висоти, r, R, зовнівписані кола, формула Ейлера, Чева і Менелай.
- **Координати на площині** (2026-12-12): [18 Координати на площині.md](mathematics/geometry/18%20Координати%20на%20площині.md) — відстань, поділ відрізка, форми рівняння прямої, кут між прямими, відстань до прямої, коло, дотична, геометричні місця.
- **Вектори на площині** (2026-12-12): [19 Вектори на площині.md](mathematics/geometry/19%20Вектори%20на%20площині.md) — дії, розклад за базисом, скалярний добуток і властивості, косий добуток, векторні доведення висот і прямої Ейлера.
- **Геометричні перетворення** (2026-12-12): [20 Геометричні перетворення.md](mathematics/geometry/20%20Геометричні%20перетворення.md) — рухи і їх класифікація, композиції симетрій, гомотетія, матриці, методи симетрії, повороту й гомотетії в задачах.
- **Геометричні побудови** (2026-12-12): [21 Геометричні побудови.md](mathematics/geometry/21%20Геометричні%20побудови.md) — базові побудови з доведеннями, схема аналіз–побудова–доведення–дослідження, методи ГМТ, подібності, алгебраїчний, неможливі побудови.
- **Методи розв'язування геометричних задач** (2026-12-12): [22 Методи розв'язування геометричних задач.md](mathematics/geometry/22%20Методи%20розв'язування%20геометричних%20задач.md) — читання умови, додаткові побудови, допоміжне коло, площі, рівняння, координати, тригонометрія, перетворення, розгляд випадків.
- **Прямі й площини в просторі** (2026-12-12): [23 Прямі й площини в просторі.md](mathematics/geometry/23%20Прямі%20й%20площини%20в%20просторі.md) — аксіоми стереометрії, паралельність і перпендикулярність з ознаками, три перпендикуляри, кути й відстані, площа проєкції.
- **Многогранники** (2026-12-12): [24 Многогранники.md](mathematics/geometry/24%20Многогранники.md) — призми, піраміди, ключові трикутники, многогранні кути, теорема Декарта, формула Ейлера, правильні многогранники, розгортки.
- **Перерізи многогранників** (2026-12-12): [25 Перерізи многогранників.md](mathematics/geometry/25%20Перерізи%20многогранників.md) — правила побудови, метод слідів, внутрішнього проєктування, паралелей, площа через проєкцію, атлас перерізів куба.
- **Тіла обертання** (2026-12-12): [26 Тіла обертання.md](mathematics/geometry/26%20Тіла%20обертання.md) — циліндр, конус, зрізаний конус, куля, перерізи з доведеннями, розгортки, відстані на сфері.
- **Об'єми і площі поверхонь** (2026-12-12): [27 Об'єми і площі поверхонь.md](mathematics/geometry/27%20Об'єми%20і%20площі%20поверхонь.md) — принцип Кавальєрі, ⅓ для піраміди, куля за Архімедом, зрізана піраміда, частини кулі, Гульдін, метод об'ємів, подібні тіла.
- **Комбінації тіл** (2026-12-12): [28 Комбінації тіл.md](mathematics/geometry/28%20Комбінації%20тіл.md) — умови існування вписаних і описаних куль, r = 3V/S, R = l²/(2h), тіла обертання в осьовому перерізі, екстремальні задачі.
- **Координати і вектори в просторі** (2026-12-12): [29 Координати і вектори в просторі.md](mathematics/geometry/29%20Координати%20і%20вектори%20в%20просторі.md) — рівняння площини й прямої, векторний і мішаний добутки, кути, відстані до площини, прямої і між мимобіжними, сфера.
- **Конічні перерізи** (2026-12-12): [30 Конічні перерізи.md](mathematics/geometry/30%20Конічні%20перерізи.md) — чотири перерізи, фокальні означення, сфери Данделена, виведення рівнянь, оптичні властивості з доведеннями, ексцентриситет.
- **Неевклідові геометрії** (2026-12-12): [31 Неевклідові геометрії.md](mathematics/geometry/31%20Неевклідові%20геометрії.md) — сферична й гіперболічна геометрії, формула Жирара з доведенням, сферична теорема косинусів, еквіваленти п'ятого постулату.
- **Топологія** (2026-12-12): [32 Топологія.md](mathematics/geometry/32%20Топологія.md) — гомеоморфізм, ейлерова характеристика і класифікація поверхонь, стрічка Мебіуса, ейлерові шляхи, плоскі графи, класичні теореми.
- **Фрактали** (2026-12-12): [33 Фрактали.md](mathematics/geometry/33%20Фрактали.md) — Кантор, Кох, Серпінський, Мандельброт, розмірність самоподібності й підрахунком клітинок, берегова лінія.

## Фізика

### Основи фізики

- **Статус:** повністю покрито (2026-12-23).
- **Де:** [physics/basics](physics/basics/Основи%20фізики%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Фізика як наука і вимірювання** (2026-12-23): [01 Фізика як наука і вимірювання.md](physics/basics/01%20Фізика%20як%20наука%20і%20вимірювання.md) — одиниці СІ, префікси, стандартний вигляд, розмірності, логарифмічні величини, межі моделей.
- **Похибки і обробка вимірювань** (2026-12-23): [02 Похибки і обробка вимірювань.md](physics/basics/02%20Похибки%20і%20обробка%20вимірювань.md) — розкид і похибка середнього, перенесення похибок, порівняння результатів, графіки, найменші квадрати, систематика.
- **Розмірності, подібність і оцінки** (2026-12-23): [03 Розмірності, подібність і оцінки.md](physics/basics/03%20Розмірності,%20подібність%20і%20оцінки.md) — метод Релея, Π-теорема, масштабування, безрозмірні числа, оцінки Фермі.
- **Математичний апарат фізики** (2026-12-23): [04 Математичний апарат фізики.md](physics/basics/04%20Математичний%20апарат%20фізики.md) — вектори, метод елемента, малі величини, п'ять рівнянь, фазори, поля, перевірка відповідей.
- **Моделювання руху на комп'ютері** (2026-12-23): [05 Моделювання руху на комп'ютері.md](physics/basics/05%20Моделювання%20руху%20на%20комп'ютері.md) — Ейлер, Верле, Рунге–Кутта, стійкість кроку, ігровий цикл, події, хаос.

### Механіка

- **Статус:** повністю покрито (2026-12-23).
- **Де:** [physics/mechanics](physics/mechanics/Механіка%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Механічний рух** (2026-12-23): [01 Механічний рух.md](physics/mechanics/01%20Механічний%20рух.md) — шлях і переміщення, рівномірний рух, відносність, переправа, найменша відстань, світові лінії.
- **Рівноприскорений рух** (2026-12-23): [02 Рівноприскорений рух.md](physics/mechanics/02%20Рівноприскорений%20рух.md) — прискорення, падіння, кидки, парабола безпеки, гальмівний шлях, трапеція швидкості.
- **Кінематика з похідними і векторами** (2026-12-23): [03 Кінематика з похідними і векторами.md](physics/mechanics/03%20Кінематика%20з%20похідними%20і%20векторами.md) — r(t), змінне прискорення, зв'язки, природні та полярні осі, погоня, інтегрування даних.
- **Рух по колу** (2026-12-23): [04 Рух по колу.md](physics/mechanics/04%20Рух%20по%20колу.md) — період, кутова швидкість, доцентрове прискорення, радіус кривини, кочення, центрифуга.
- **Закони Ньютона** (2026-12-23): [05 Закони Ньютона.md](physics/mechanics/05%20Закони%20Ньютона.md) — інерція, F = ma, пари сил, системи відліку, змінна маса, внутрішні сили.
- **Сили в механіці** (2026-12-23): [06 Сили в механіці.md](physics/mechanics/06%20Сили%20в%20механіці.md) — тяжіння, пружність, вага, тертя, конус тертя, канат навколо тумби, природа сил.
- **Застосування законів Ньютона** (2026-12-23): [07 Застосування законів Ньютона.md](physics/mechanics/07%20Застосування%20законів%20Ньютона.md) — похила площина, блоки, зв'язки, клини, віражі, дошка з бруском.
- **Рух з опором середовища** (2026-12-23): [08 Рух з опором середовища.md](physics/mechanics/08%20Рух%20з%20опором%20середовища.md) — в'язкий і квадратичний опір, гранична швидкість, кидок у повітрі, потужність.
- **Неінерціальні системи відліку** (2026-12-23): [09 Неінерціальні системи відліку.md](physics/mechanics/09%20Неінерціальні%20системи%20відліку.md) — сили інерції, ефективне тяжіння, Коріоліс, циклони, маятник Фуко.
- **Закон всесвітнього тяжіння** (2026-12-23): [10 Закон всесвітнього тяжіння.md](physics/mechanics/10%20Закон%20всесвітнього%20тяжіння.md) — закон, супутники, Кеплер, теорема про оболонку, потенціал, припливи.
- **Імпульс і закон збереження імпульсу** (2026-12-23): [11 Імпульс і закон збереження імпульсу.md](physics/mechanics/11%20Імпульс%20і%20закон%20збереження%20імпульсу.md) — імпульс сили, збереження, ракета, потоки речовини, центр мас, удари.
- **Механічна робота і потужність** (2026-12-23): [12 Механічна робота і потужність.md](physics/mechanics/12%20Механічна%20робота%20і%20потужність.md) — робота вздовж кривої, консервативні сили, стала потужність, людина.
- **Механічна енергія** (2026-12-23): [13 Механічна енергія.md](physics/mechanics/13%20Механічна%20енергія.md) — кінетична й потенціальна, збереження, потенціальні ями, відрив, петля.
- **Зіткнення і центр мас** (2026-12-23): [14 Зіткнення і центр мас.md](physics/mechanics/14%20Зіткнення%20і%20центр%20мас.md) — система центра мас, відновлення, передача енергії, удар під кутом, зведена маса.
- **Рівновага тіл і момент сили** (2026-12-23): [15 Рівновага тіл і момент сили.md](physics/mechanics/15%20Рівновага%20тіл%20і%20момент%20сили.md) — моменти, центр мас, драбина, перекидання, стійкість, віртуальна робота, канати.
- **Прості механізми** (2026-12-23): [16 Прості механізми.md](physics/mechanics/16%20Прості%20механізми.md) — важіль, блоки, гвинт, клин, ККД, самогальмування, передачі.
- **Обертання твердого тіла** (2026-12-23): [17 Обертання твердого тіла.md](physics/mechanics/17%20Обертання%20твердого%20тіла.md) — момент інерції, Штейнер, M = Iε, кочення, фізичний маятник, маховик.
- **Момент імпульсу і гіроскоп** (2026-12-23): [18 Момент імпульсу і гіроскоп.md](physics/mechanics/18%20Момент%20імпульсу%20і%20гіроскоп.md) — збереження, прецесія, стійкість осей, кіт, космос.
- **Рух у полі тяжіння — орбіти** (2026-12-23): [19 Рух у полі тяжіння — орбіти.md](physics/mechanics/19%20Рух%20у%20полі%20тяжіння%20—%20орбіти.md) — ефективний потенціал, vis-viva, Гоман, Оберт, гравітаційний маневр, Лагранжеві точки.
- **Аналітична механіка** (2026-12-23): [20 Аналітична механіка.md](physics/mechanics/20%20Аналітична%20механіка.md) — лагранжіан, принцип дії, Нетер, Гамільтон, нормальні моди.
- **Маса і густина** (2026-12-23): [21 Маса і густина.md](physics/mechanics/21%20Маса%20і%20густина.md) — густина, сплави, атомні відстані, насипи, надра планет.
- **Тиск і закон Паскаля** (2026-12-23): [22 Тиск і закон Паскаля.md](physics/mechanics/22%20Тиск%20і%20закон%20Паскаля.md) — тиск, гідростатика, преси, греблі, рівняння рівноваги, тиск у тілі.
- **Атмосферний тиск** (2026-12-23): [23 Атмосферний тиск.md](physics/mechanics/23%20Атмосферний%20тиск.md) — Торрічеллі, барометрична формула, адіабатичний градієнт, шари, насоси.
- **Закон Архімеда і плавання тіл** (2026-12-23): [24 Закон Архімеда і плавання тіл.md](physics/mechanics/24%20Закон%20Архімеда%20і%20плавання%20тіл.md) — виштовхувальна сила, плавання, метацентр, коливання поплавка, рівні.
- **Рух рідин і газів** (2026-12-23): [25 Рух рідин і газів.md](physics/mechanics/25%20Рух%20рідин%20і%20газів.md) — нерозривність, Бернуллі та його межі, крило, прилади, гідроудар, кавітація.
- **В'язкість і турбулентність** (2026-12-23): [26 В'язкість і турбулентність.md](physics/mechanics/26%20В'язкість%20і%20турбулентність.md) — в'язкість, Пуазейль, Рейнольдс, Стокс, межовий шар, Нав'є–Стокс.

### Молекулярна фізика і термодинаміка

- **Статус:** повністю покрито (2026-12-23).
- **Де:** [physics/molecular](physics/molecular/Молекулярна%20фізика%20і%20термодинаміка%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Будова речовини** (2026-12-23): [01 Будова речовини.md](physics/molecular/01%20Будова%20речовини.md) — атоми, моль, дифузія, сили між молекулами, види зв'язку, броунівський рух, число Авогадро.
- **Температура і теплова рівновага** (2026-12-23): [02 Температура і теплова рівновага.md](physics/molecular/02%20Температура%20і%20теплова%20рівновага.md) — шкали, термометри, розширення, нульовий закон, абсолютний нуль, теплові напруги.
- **Кількість теплоти і теплообмін** (2026-12-23): [03 Кількість теплоти і теплообмін.md](physics/molecular/03%20Кількість%20теплоти%20і%20теплообмін.md) — теплоємність, баланс, теплові опори, рівняння теплопровідності, випромінювання, охолодження.
- **Зміна агрегатних станів** (2026-12-23): [04 Зміна агрегатних станів.md](physics/molecular/04%20Зміна%20агрегатних%20станів.md) — плавлення, кипіння, Клапейрон–Клаузіус, зародки, переохолодження, ріст льоду.
- **Ідеальний газ і газові закони** (2026-12-23): [05 Ідеальний газ і газові закони.md](physics/molecular/05%20Ідеальний%20газ%20і%20газові%20закони.md) — тиск із ударів, pV = νRT, ізопроцеси, витоки, насоси, найгарячіша точка.
- **Розподіли Максвелла і Больцмана** (2026-12-23): [06 Розподіли Максвелла і Больцмана.md](physics/molecular/06%20Розподіли%20Максвелла%20і%20Больцмана.md) — множник Больцмана, три швидкості, хвости, втеча атмосфер, Арреніус, рівнорозподіл.
- **Явища перенесення** (2026-12-23): [07 Явища перенесення.md](physics/molecular/07%20Явища%20перенесення.md) — довжина пробігу, дифузія, теплопровідність, в'язкість, осмос.
- **Пара і вологість повітря** (2026-12-23): [08 Пара і вологість повітря.md](physics/molecular/08%20Пара%20і%20вологість%20повітря.md) — насичена пара, вологість, точка роси, хмари, комфорт.
- **Властивості рідин і твердих тіл** (2026-12-23): [09 Властивості рідин і твердих тіл.md](physics/molecular/09%20Властивості%20рідин%20і%20твердих%20тіл.md) — поверхневий натяг, Лаплас, капіляри, пружність, згин, міцність, гума.
- **Перший закон термодинаміки** (2026-12-23): [10 Перший закон термодинаміки.md](physics/molecular/10%20Перший%20закон%20термодинаміки.md) — робота, теплота, ентальпія, адіабата, теплоємність процесу, потоки.
- **Теплові машини і другий закон термодинаміки** (2026-12-23): [11 Теплові машини і другий закон термодинаміки.md](physics/molecular/11%20Теплові%20машини%20і%20другий%20закон%20термодинаміки.md) — Карно, Отто, найбільша потужність, теплові насоси, ексергія, демон Максвелла.
- **Ентропія і термодинамічні потенціали** (2026-12-23): [12 Ентропія і термодинамічні потенціали.md](physics/molecular/12%20Ентропія%20і%20термодинамічні%20потенціали.md) — dS = δQ/T, S = k ln W, вільна енергія, рівновага реакцій, третій закон.
- **Реальні гази і фазові переходи** (2026-12-23): [13 Реальні гази і фазові переходи.md](physics/molecular/13%20Реальні%20гази%20і%20фазові%20переходи.md) — Ван-дер-Ваальс, критична точка, Максвелл, зрідження, діаграми фаз, Ландау.
- **Статистична фізика** (2026-12-23): [14 Статистична фізика.md](physics/molecular/14%20Статистична%20фізика.md) — статистична сума, осцилятори, ферміони й бозони, E_F, конденсація, модель Ізінга.

### Електродинаміка

- **Статус:** повністю покрито (2026-12-23).
- **Де:** [physics/electrodynamics](physics/electrodynamics/Електродинаміка%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Електричний заряд і закон Кулона** (2026-12-23): [01 Електричний заряд і закон Кулона.md](physics/electrodynamics/01%20Електричний%20заряд%20і%20закон%20Кулона.md) — електризація, закон Кулона, суперпозиція, рівновага зарядів, теорема Ірншоу.
- **Електричне поле** (2026-12-23): [02 Електричне поле.md](physics/electrodynamics/02%20Електричне%20поле.md) — напруженість, лінії, диполь, нитка й площина, рух у полі, провідники.
- **Теорема Гаусса** (2026-12-23): [03 Теорема Гаусса.md](physics/electrodynamics/03%20Теорема%20Гаусса.md) — потік, симетричні тіла, клітка Фарадея, метод зображень, div E.
- **Потенціал і напруга** (2026-12-23): [04 Потенціал і напруга.md](physics/electrodynamics/04%20Потенціал%20і%20напруга.md) — робота поля, градієнт, енергія системи зарядів, з'єднані провідники.
- **Конденсатори** (2026-12-23): [05 Конденсатори.md](physics/electrodynamics/05%20Конденсатори.md) — ємність форм, стале Q чи U, сили, втрати при з'єднанні, драбинки.
- **Діелектрики** (2026-12-23): [06 Діелектрики.md](physics/electrodynamics/06%20Діелектрики.md) — поляризація, зв'язані заряди, D, мікроскопіка, пробій, п'єзоефект.
- **Електричний струм і закон Ома** (2026-12-23): [07 Електричний струм і закон Ома.md](physics/electrodynamics/07%20Електричний%20струм%20і%20закон%20Ома.md) — сила струму, опір, дрейф, модель Друде, опір тіл, надпровідність.
- **З'єднання провідників** (2026-12-23): [08 З'єднання провідників.md](physics/electrodynamics/08%20З'єднання%20провідників.md) — послідовно, паралельно, симетрія, куб, зірка–трикутник, місток, дільник.
- **Робота і потужність електричного струму** (2026-12-23): [09 Робота і потужність електричного струму.md](physics/electrodynamics/09%20Робота%20і%20потужність%20електричного%20струму.md) — Джоуль–Ленц, безпека, передача енергії, процесори й батареї.
- **ЕРС і закон Ома для повного кола** (2026-12-23): [10 ЕРС і закон Ома для повного кола.md](physics/electrodynamics/10%20ЕРС%20і%20закон%20Ома%20для%20повного%20кола.md) — сторонні сили, внутрішній опір, узгодження, Тевенін, батареї.
- **Складні кола** (2026-12-23): [11 Складні кола.md](physics/electrodynamics/11%20Складні%20кола.md) — Кірхгоф, вузлові потенціали, суперпозиція, мережі, операційний підсилювач.
- **Перехідні процеси** (2026-12-23): [12 Перехідні процеси.md](physics/electrodynamics/12%20Перехідні%20процеси.md) — RC, RL, RLC, фільтри, таймери, затримка в чипах.
- **Електричний струм у різних середовищах** (2026-12-23): [13 Електричний струм у різних середовищах.md](physics/electrodynamics/13%20Електричний%20струм%20у%20різних%20середовищах.md) — метали, електроліти, гази, напівпровідники, зони, легування.
- **Транзистори і напівпровідникові прилади** (2026-12-23): [14 Транзистори і напівпровідникові прилади.md](physics/electrodynamics/14%20Транзистори%20і%20напівпровідникові%20прилади.md) — p–n-перехід, діод, світлодіод, сонячна батарея, транзистори, CMOS.
- **Магнітне поле** (2026-12-23): [15 Магнітне поле.md](physics/electrodynamics/15%20Магнітне%20поле.md) — магніти, поле струмів, відносність магнетизму, Земля.
- **Сила Ампера і сила Лоренца** (2026-12-23): [16 Сила Ампера і сила Лоренца.md](physics/electrodynamics/16%20Сила%20Ампера%20і%20сила%20Лоренца.md) — рух у полі, дрейф, мас-спектрометр, Холл, мотор.
- **Закони Біо–Савара і Ампера** (2026-12-23): [17 Закони Біо–Савара і Ампера.md](physics/electrodynamics/17%20Закони%20Біо–Савара%20і%20Ампера.md) — поля витків і соленоїдів, циркуляція, струм зміщення, магнітний тиск.
- **Магнетики** (2026-12-23): [18 Магнетики.md](physics/electrodynamics/18%20Магнетики.md) — діа-, пара-, феромагнетики, домени, гістерезис, магнітні кола.
- **Електромагнітна індукція** (2026-12-23): [19 Електромагнітна індукція.md](physics/electrodynamics/19%20Електромагнітна%20індукція.md) — потік, правило Ленца, вихрове поле, вихрові струми, скін-ефект, генератор.
- **Самоіндукція і енергія магнітного поля** (2026-12-23): [20 Самоіндукція і енергія магнітного поля.md](physics/electrodynamics/20%20Самоіндукція%20і%20енергія%20магнітного%20поля.md) — індуктивність, ½LI², взаємна індуктивність, перетворювачі.
- **Рівняння Максвелла** (2026-12-23): [21 Рівняння Максвелла.md](physics/electrodynamics/21%20Рівняння%20Максвелла.md) — чотири рівняння, народження світла, вектор Пойнтінга, потенціали, випромінювання.

### Коливання і хвилі

- **Статус:** повністю покрито (2026-12-23).
- **Де:** [physics/oscillations-waves](physics/oscillations-waves/Коливання%20і%20хвилі%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Механічні коливання** (2026-12-23): [01 Механічні коливання.md](physics/oscillations-waves/01%20Механічні%20коливання.md) — гармонічні коливання, маятники, енергія, малі коливання, биття.
- **Згасаючі і вимушені коливання** (2026-12-23): [02 Згасаючі і вимушені коливання.md](physics/oscillations-waves/02%20Згасаючі%20і%20вимушені%20коливання.md) — режими згасання, добротність, резонанс, віброізоляція, параметричний резонанс.
- **Зв'язані коливання** (2026-12-23): [03 Зв'язані коливання.md](physics/oscillations-waves/03%20Зв'язані%20коливання.md) — нормальні моди, перекачування енергії, ланцюжки, молекули, синхронізація.
- **Механічні хвилі і звук** (2026-12-23): [04 Механічні хвилі і звук.md](physics/oscillations-waves/04%20Механічні%20хвилі%20і%20звук.md) — довжина хвилі, швидкість, децибели, ефект Доплера, конус Маха.
- **Хвильове рівняння і стоячі хвилі** (2026-12-23): [05 Хвильове рівняння і стоячі хвилі.md](physics/oscillations-waves/05%20Хвильове%20рівняння%20і%20стоячі%20хвилі.md) — струна, відбивання, гармоніки, Фур'є, дисперсія, хвилі на воді.
- **Акустика** (2026-12-23): [06 Акустика.md](physics/oscillations-waves/06%20Акустика.md) — рівні, слух, музичний стрій, реверберація, ізоляція, ультразвук.
- **Електромагнітні коливання** (2026-12-23): [07 Електромагнітні коливання.md](physics/oscillations-waves/07%20Електромагнітні%20коливання.md) — контур, формула Томсона, добротність, генератори.
- **Змінний струм і трансформатор** (2026-12-23): [08 Змінний струм і трансформатор.md](physics/oscillations-waves/08%20Змінний%20струм%20і%20трансформатор.md) — діючі значення, реактивні опори, трансформатор, три фази.
- **Комплексні опори** (2026-12-23): [09 Комплексні опори.md](physics/oscillations-waves/09%20Комплексні%20опори.md) — фазори, резонанс, фільтри, потужність, лінії передачі.
- **Електромагнітні хвилі** (2026-12-23): [10 Електромагнітні хвилі.md](physics/oscillations-waves/10%20Електромагнітні%20хвилі.md) — шкала хвиль, радіо, антени, модуляція, межа Шеннона.

### Оптика

- **Статус:** повністю покрито (2026-12-23).
- **Де:** [physics/optics](physics/optics/Оптика%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Поширення і відбивання світла** (2026-12-23): [01 Поширення і відбивання світла.md](physics/optics/01%20Поширення%20і%20відбивання%20світла.md) — промені, тіні, плоскі й сферичні дзеркала, катафоти, обскура.
- **Заломлення світла** (2026-12-23): [02 Заломлення світла.md](physics/optics/02%20Заломлення%20світла.md) — закон Снелліуса, повне відбивання, призма, Френель, веселка, міраж.
- **Лінзи і оптичні прилади** (2026-12-23): [03 Лінзи і оптичні прилади.md](physics/optics/03%20Лінзи%20і%20оптичні%20прилади.md) — тонка лінза, око, окуляри, мікроскоп, телескоп, аберації, фотографія.
- **Принцип Ферма і оптичні системи** (2026-12-23): [04 Принцип Ферма і оптичні системи.md](physics/optics/04%20Принцип%20Ферма%20і%20оптичні%20системи.md) — найшвидший шлях, рівні оптичні довжини, матрична оптика, резонатори.
- **Хвильова оптика** (2026-12-23): [05 Хвильова оптика.md](physics/optics/05%20Хвильова%20оптика.md) — дисперсія, огляд хвильових явищ, когерентність, розсіювання.
- **Інтерференція** (2026-12-23): [06 Інтерференція.md](physics/optics/06%20Інтерференція.md) — дві щілини, плівки, інтерферометри, Фабрі–Перо, один фотон.
- **Дифракція** (2026-12-23): [07 Дифракція.md](physics/optics/07%20Дифракція.md) — щілина, межа роздільності, ґратка, кристали, зони Френеля, голографія.
- **Поляризація** (2026-12-23): [08 Поляризація.md](physics/optics/08%20Поляризація.md) — Малюс, Брюстер, двозаломлення, LCD, вектори Джонса, кубіт.
- **Фотометрія і колір** (2026-12-23): [09 Фотометрія і колір.md](physics/optics/09%20Фотометрія%20і%20колір.md) — люмени й люкси, яскравість, зір, кольорові простори, гамма.
- **Лазери і волоконна оптика** (2026-12-23): [10 Лазери і волоконна оптика.md](physics/optics/10%20Лазери%20і%20волоконна%20оптика.md) — вимушене випромінювання, резонатор, імпульси, волокно, зв'язок.

### Сучасна фізика

- **Статус:** повністю покрито (2026-12-23).
- **Де:** [physics/modern](physics/modern/Сучасна%20фізика%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Спеціальна теорія відносності** (2026-12-23): [01 Спеціальна теорія відносності.md](physics/modern/01%20Спеціальна%20теорія%20відносності.md) — постулати, сповільнення часу, Лоренц, парадокси, E = mc².
- **Простір-час і чотиривектори** (2026-12-23): [02 Простір-час і чотиривектори.md](physics/modern/02%20Простір-час%20і%20чотиривектори.md) — інтервал, діаграми, бистрота, зіткнення, поле як тензор.
- **Теплове випромінювання** (2026-12-23): [03 Теплове випромінювання.md](physics/modern/03%20Теплове%20випромінювання.md) — чорне тіло, Планк, Він, температура планет, газ фотонів.
- **Кванти світла і фотоефект** (2026-12-23): [04 Кванти світла і фотоефект.md](physics/modern/04%20Кванти%20світла%20і%20фотоефект.md) — фотоефект, Комптон, рентген, шум фотонів.
- **Будова атома** (2026-12-23): [05 Будова атома.md](physics/modern/05%20Будова%20атома.md) — Бор, спектри, масштаби, хвилі де Бройля.
- **Квантова механіка** (2026-12-23): [06 Квантова механіка.md](physics/modern/06%20Квантова%20механіка.md) — хвильова функція, яма, осцилятор, тунель, спін, заплутаність.
- **Атоми і молекули** (2026-12-23): [07 Атоми і молекули.md](physics/modern/07%20Атоми%20і%20молекули.md) — орбіталі, таблиця Менделєєва, зв'язок, спектри молекул.
- **Фізика твердого тіла** (2026-12-23): [08 Фізика твердого тіла.md](physics/modern/08%20Фізика%20твердого%20тіла.md) — ґратка, фонони, зони, надпровідність, дефекти.
- **Атомне ядро і радіоактивність** (2026-12-23): [09 Атомне ядро і радіоактивність.md](physics/modern/09%20Атомне%20ядро%20і%20радіоактивність.md) — енергія зв'язку, крапля, розпади, датування.
- **Ядерні реакції та елементарні частинки** (2026-12-23): [10 Ядерні реакції та елементарні частинки.md](physics/modern/10%20Ядерні%20реакції%20та%20елементарні%20частинки.md) — поділ, синтез, дози, огляд частинок.
- **Стандартна модель** (2026-12-23): [11 Стандартна модель.md](physics/modern/11%20Стандартна%20модель.md) — кварки, лептони, взаємодії, Гіггс, нейтрино, детектори.
- **Загальна теорія відносності** (2026-12-23): [12 Загальна теорія відносності.md](physics/modern/12%20Загальна%20теорія%20відносності.md) — еквівалентність, кривина, GPS, чорні діри, гравітаційні хвилі.

### Астрономія

- **Статус:** повністю покрито (2026-12-23).
- **Де:** [physics/astronomy](physics/astronomy/Астрономія%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Спостережна астрономія** (2026-12-23): [01 Спостережна астрономія.md](physics/astronomy/01%20Спостережна%20астрономія.md) — координати, час, телескопи, величини, спектри, драбина відстаней.
- **Сонячна система і небесна механіка** (2026-12-23): [02 Сонячна система і небесна механіка.md](physics/astronomy/02%20Сонячна%20система%20і%20небесна%20механіка.md) — небесна сфера, пори року, Місяць, Кеплер, припливи, походження.
- **Зорі, галактики і Всесвіт** (2026-12-23): [03 Зорі, галактики і Всесвіт.md](physics/astronomy/03%20Зорі,%20галактики%20і%20Всесвіт.md) — відстані, світність, діаграма HR, галактики, закон Габбла.
- **Будова й еволюція зір** (2026-12-23): [04 Будова й еволюція зір.md](physics/astronomy/04%20Будова%20й%20еволюція%20зір.md) — рівновага, синтез, карлики, наднові, нейтронні зорі.
- **Космологія** (2026-12-23): [05 Космологія.md](physics/astronomy/05%20Космологія.md) — рівняння Фрідмана, хроніка, реліктове світло, темна матерія й енергія.
- **Екзопланети і космічні польоти** (2026-12-23): [06 Екзопланети і космічні польоти.md](physics/astronomy/06%20Екзопланети%20і%20космічні%20польоти.md) — транзити, зона життя, ракета, маневри, точки Лагранжа.

## Хімія

### Основи хімії

- **Статус:** повністю покрито (2026-12-25).
- **Де:** [chemistry/foundations](chemistry/foundations/Основи%20хімії%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Речовина, атом і молекула** (2026-12-25): [01 Речовина, атом і молекула.md](chemistry/foundations/01%20Речовина,%20атом%20і%20молекула.md) — елемент і речовина, формули, маси, валентність, збереження маси.
- **Звідки відомо, що атоми існують** (2026-12-25): [02 Звідки відомо, що атоми існують.md](chemistry/foundations/02%20Звідки%20відомо,%20що%20атоми%20існують.md) — кратні відношення, Авогадро, атомні маси, броунівський рух, ядро.
- **Моль і стехіометрія** (2026-12-25): [03 Моль і стехіометрія.md](chemistry/foundations/03%20Моль%20і%20стехіометрія.md) — лічба зважуванням, ξ, обмежувальний реагент, вихід, розчини, аналіз.
- **Хімічні реакції і рівняння** (2026-12-25): [04 Хімічні реакції і рівняння.md](chemistry/foundations/04%20Хімічні%20реакції%20і%20рівняння.md) — три причини реакцій, йонні рівняння, ряд активності, баланс як матриця.
- **Електронна будова атома** (2026-12-25): [05 Електронна будова атома.md](chemistry/foundations/05%20Електронна%20будова%20атома.md) — орбіталі, екранування, енергії іонізації, звідки береться октет.
- **Періодичний закон** (2026-12-25): [06 Періодичний закон.md](chemistry/foundations/06%20Періодичний%20закон.md) — дві ручки Z_еф і n, оксиди, діагональ, передбачення.
- **Хімічний зв'язок** (2026-12-25): [07 Хімічний зв'язок.md](chemistry/foundations/07%20Хімічний%20зв'язок.md) — яма енергії, ковалентний, йонний, металічний, цикл Борна–Габера, резонанс.
- **Будова молекул** (2026-12-25): [08 Будова молекул.md](chemistry/foundations/08%20Будова%20молекул.md) — структури Льюїса, відштовхування пар, форма, полярність.
- **Молекулярні орбіталі** (2026-12-25): [09 Молекулярні орбіталі.md](chemistry/foundations/09%20Молекулярні%20орбіталі.md) — порядок зв'язку, магнітний кисень, HOMO і LUMO, метод Гюккеля.
- **Міжмолекулярні сили** (2026-12-25): [10 Міжмолекулярні сили.md](chemistry/foundations/10%20Міжмолекулярні%20сили.md) — Лондон, диполі, водневий зв'язок, гідрофобний ефект, кипіння.
- **Кристали і тверді речовини** (2026-12-25): [11 Кристали і тверді речовини.md](chemistry/foundations/11%20Кристали%20і%20тверді%20речовини.md) — типи ґраток, укладання куль, Карбон, силікати, дефекти, поліморфи.
- **Квантові числа і атомні орбіталі** (2026-12-25): [12 Квантові числа і атомні орбіталі.md](chemistry/foundations/12%20Квантові%20числа%20і%20атомні%20орбіталі.md) — адреса електрона, вузли, Паулі, Гунд, Слейтер, спектр водню.
- **Номенклатура сполук** (2026-12-25): [13 Номенклатура сполук.md](chemistry/foundations/13%20Номенклатура%20сполук.md) — ступінь окиснення, кислоти й солі, комплекси, органічні назви.
- **Ядерна хімія** (2026-12-25): [14 Ядерна хімія.md](chemistry/foundations/14%20Ядерна%20хімія.md) — розпади, період напіврозпаду, датування, дефект маси.
- **Що таке синтез** (2026-12-25): [15 Що таке синтез.md](chemistry/foundations/15%20Що%20таке%20синтез.md) — складання складнішого з простішого, вихід, планування назад, ядерний синтез.

### Фізична хімія

- **Статус:** повністю покрито (2026-12-25).
- **Де:** [chemistry/physical](chemistry/physical/Фізична%20хімія%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Термохімія** (2026-12-25): [01 Термохімія.md](chemistry/physical/01%20Термохімія.md) — ΔH, закон Гесса, калориметр, чому горіння дає ≈ 440 кДж на моль O₂.
- **Ентропія і напрям реакцій** (2026-12-25): [02 Ентропія і напрям реакцій.md](chemistry/physical/02%20Ентропія%20і%20напрям%20реакцій.md) — лічба станів, ΔG, температура переходу, спряження, діаграма Еллінгема.
- **Швидкість реакцій** (2026-12-25): [03 Швидкість реакцій.md](chemistry/physical/03%20Швидкість%20реакцій.md) — порядки, період напіврозпаду, Арреніус, перехідний стан.
- **Каталіз і механізми** (2026-12-25): [04 Каталіз і механізми.md](chemistry/physical/04%20Каталіз%20і%20механізми.md) — елементарні стадії, ланцюги, що каталізатор може і чого ні.
- **Хімічна рівновага** (2026-12-25): [05 Хімічна рівновага.md](chemistry/physical/05%20Хімічна%20рівновага.md) — дві швидкості, K і Q, Ле Шательє як наслідок, аміак.
- **Розчини і розчинність** (2026-12-25): [06 Розчини і розчинність.md](chemistry/physical/06%20Розчини%20і%20розчинність.md) — ґратка проти гідратації, гази, перекристалізація, електроліти.
- **Властивості розчинів** (2026-12-25): [07 Властивості розчинів.md](chemistry/physical/07%20Властивості%20розчинів.md) — замерзання, кипіння, осмос, дистиляція, азеотроп.
- **Кислоти і основи** (2026-12-25): [08 Кислоти і основи.md](chemistry/physical/08%20Кислоти%20і%20основи.md) — протонні пари, pKa, звідки береться сила, pH, гідроліз.
- **Буфери і титрування** (2026-12-25): [09 Буфери і титрування.md](chemistry/physical/09%20Буфери%20і%20титрування.md) — Гендерсон — Гассельбальх, криві, індикатори, кров.
- **Осади і комплекси** (2026-12-25): [10 Осади і комплекси.md](chemistry/physical/10%20Осади%20і%20комплекси.md) — K_sp, спільний іон, роздільне осадження, хелати.
- **Окисно-відновні реакції** (2026-12-25): [11 Окисно-відновні реакції.md](chemistry/physical/11%20Окисно-відновні%20реакції.md) — ступені окиснення, напівреакції, диспропорціонування.
- **Гальванічні елементи** (2026-12-25): [12 Гальванічні елементи.md](chemistry/physical/12%20Гальванічні%20елементи.md) — потенціали, ΔG = −nFE, Нернст, нерв і pH-метр.
- **Електроліз, корозія, акумулятори** (2026-12-25): [13 Електроліз, корозія, акумулятори.md](chemistry/physical/13%20Електроліз,%20корозія,%20акумулятори.md) — конкуренція з водою, Фарадей, іржа, Li-ion.
- **Колоїди і поверхні** (2026-12-25): [14 Колоїди і поверхні.md](chemistry/physical/14%20Колоїди%20і%20поверхні.md) — поверхнева енергія, бар'єр злипання, мило, адсорбція.
- **Гази і фазові рівноваги** (2026-12-25): [15 Гази і фазові рівноваги.md](chemistry/physical/15%20Гази%20і%20фазові%20рівноваги.md) — pV = nRT, Дальтон, Грем, реальний газ, діаграми, Клапейрон.
- **Кінетика складних реакцій** (2026-12-25): [16 Кінетика складних реакцій.md](chemistry/physical/16%20Кінетика%20складних%20реакцій.md) — порядок із даних, стаціонарний стан, передрівновага, ланцюги.
- **Хімічний потенціал** (2026-12-25): [17 Хімічний потенціал.md](chemistry/physical/17%20Хімічний%20потенціал.md) — чому все тече до рівноваги, активність, правило фаз.

### Неорганічна хімія

- **Статус:** повністю покрито (2026-12-25).
- **Де:** [chemistry/inorganic](chemistry/inorganic/Неорганічна%20хімія%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Класи неорганічних сполук** (2026-12-25): [01 Класи неорганічних сполук.md](chemistry/inorganic/01%20Класи%20неорганічних%20сполук.md) — місток E–O–H, оксиди, основи, кислоти, солі, коли правила витіснення брешуть.
- **Водень і вода** (2026-12-25): [02 Водень і вода.md](chemistry/inorganic/02%20Водень%20і%20вода.md) — три обличчя Гідрогену, аномалії води, твердість, пероксид.
- **Галогени** (2026-12-25): [03 Галогени.md](chemistry/inorganic/03%20Галогени.md) — ряд від F до I, чому фтор найсильніший, хлор у басейні.
- **Кисень і сірка** (2026-12-25): [04 Кисень і сірка.md](chemistry/inorganic/04%20Кисень%20і%20сірка.md) — чому O₂ і S₈, озон, контактний процес, H₂SO₄.
- **Азот і фосфор** (2026-12-25): [05 Азот і фосфор.md](chemistry/inorganic/05%20Азот%20і%20фосфор.md) — N≡N, аміак, HNO₃, добрива, чому життя обрало фосфат.
- **Вуглець і кремній** (2026-12-25): [06 Вуглець і кремній.md](chemistry/inorganic/06%20Вуглець%20і%20кремній.md) — CO і CO₂, карбонати, силікати, чистий кремній.
- **Лужні й лужноземельні метали** (2026-12-25): [07 Лужні й лужноземельні метали.md](chemistry/inorganic/07%20Лужні%20й%20лужноземельні%20метали.md) — цикл енергій, правило розмірів, Na⁺, K⁺, Ca²⁺ у клітині.
- **Алюміній, бор і p-метали** (2026-12-25): [08 Алюміній, бор і p-метали.md](chemistry/inorganic/08%20Алюміній,%20бор%20і%20p-метали.md) — плівка, амфотерність, електроліз, інертна пара.
- **Перехідні метали і комплекси** (2026-12-25): [09 Перехідні метали і комплекси.md](chemistry/inorganic/09%20Перехідні%20метали%20і%20комплекси.md) — Δ, колір, спін, ізомери, цисплатин.
- **Залізо, мідь і металургія** (2026-12-25): [10 Залізо, мідь і металургія.md](chemistry/inorganic/10%20Залізо,%20мідь%20і%20металургія.md) — епохи металів, домна, сталь, проби на Fe²⁺ і Fe³⁺.
- **Благородні гази, лантаноїди, актиноїди** (2026-12-25): [11 Благородні гази, лантаноїди, актиноїди.md](chemistry/inorganic/11%20Благородні%20гази,%20лантаноїди,%20актиноїди.md) — дослід Бартлета, 4f і 5f, рідкісноземельні.

### Хімічні елементи

- **Статус:** повністю покрито (2026-12-29), усі 118 елементів.
- **Де:** [chemistry/elements](chemistry/elements/Хімічні%20елементи%20—%20зміст.md) — нотатки і зміст з порядком вивчення; номер у назві файлу — порядок вивчення.

- **Як читати елемент і як їх відкривали** (2026-12-29): [01 Як читати елемент і як їх відкривали.md](chemistry/elements/01%20Як%20читати%20елемент%20і%20як%20їх%20відкривали.md) — що в картці елемента, хвилі відкриттів, походження атомів, таблиця всіх 118, рекорди.
- **Елементи — водень і s-метали** (2026-12-29): [02 Елементи — водень і s-метали.md](chemistry/elements/02%20Елементи%20—%20водень%20і%20s-метали.md) — водень, Li–Fr, Be–Ra: один-два електрони, «улов» Деві, спектроскоп.
- **Елементи — групи бору й вуглецю** (2026-12-29): [03 Елементи — групи бору й вуглецю.md](chemistry/elements/03%20Елементи%20—%20групи%20бору%20й%20вуглецю.md) — B–Nh, C–Fl: від алмазу до свинцю, інертна пара, передбачення Ga і Ge.
- **Елементи — групи азоту й кисню** (2026-12-29): [04 Елементи — групи азоту й кисню.md](chemistry/elements/04%20Елементи%20—%20групи%20азоту%20й%20кисню.md) — N–Mc, O–Lv: повітря, фосфор із сечі, отрути, межа стабільності.
- **Елементи — галогени й благородні гази** (2026-12-29): [05 Елементи — галогени й благородні гази.md](chemistry/elements/05%20Елементи%20—%20галогени%20й%20благородні%20гази.md) — F–Ts, He–Og: хижаки й байдужі, гелій із Сонця, фтор ціною життів.
- **Елементи — перехідні метали четвертого періоду** (2026-12-29): [06 Елементи — перехідні метали четвертого періоду.md](chemistry/elements/06%20Елементи%20—%20перехідні%20метали%20четвертого%20періоду.md) — sc–Zn: кольори, магніти, сталь, гемоглобін.
- **Елементи — перехідні метали п'ятого періоду** (2026-12-29): [07 Елементи — перехідні метали п'ятого періоду.md](chemistry/elements/07%20Елементи%20—%20перехідні%20метали%20п'ятого%20періоду.md) — Y–Cd: Іттербю, перший штучний елемент, платинові каталізатори.
- **Елементи — перехідні метали шостого періоду** (2026-12-29): [08 Елементи — перехідні метали шостого періоду.md](chemistry/elements/08%20Елементи%20—%20перехідні%20метали%20шостого%20періоду.md) — hf–Hg: стиснення 4f і релятивізм, колір золота, рідка ртуть.
- **Елементи — лантаноїди** (2026-12-29): [09 Елементи — лантаноїди.md](chemistry/elements/09%20Елементи%20—%20лантаноїди.md) — la–Lu: схожість, магніти, люмінофори, століття розділень.
- **Елементи — актиноїди** (2026-12-29): [10 Елементи — актиноїди.md](chemistry/elements/10%20Елементи%20—%20актиноїди.md) — ac–Lr: уран, плутоній, внесок Сіборга, елементи з вибуху.
- **Елементи — надважкі від резерфордію до коперницію** (2026-12-29): [11 Елементи — надважкі від резерфордію до коперницію.md](chemistry/elements/11%20Елементи%20—%20надважкі%20від%20резерфордію%20до%20коперницію.md) — rf–Cn: синтез по одному атому, ланцюжки розпадів, суперечки за назви.

### Органічна хімія

- **Статус:** повністю покрито (2026-12-25).
- **Де:** [chemistry/organic](chemistry/organic/Органічна%20хімія%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Вуглець і мова органічної хімії** (2026-12-25): [01 Вуглець і мова органічної хімії.md](chemistry/organic/01%20Вуглець%20і%20мова%20органічної%20хімії.md) — чому Карбон, скелет і група, назви, ненасиченість, ізомери як графи.
- **Стереохімія** (2026-12-25): [02 Стереохімія.md](chemistry/organic/02%20Стереохімія.md) — конформації, цис/транс, руки, R і S, мезо.
- **Механізми й електронні ефекти** (2026-12-25): [03 Механізми й електронні ефекти.md](chemistry/organic/03%20Механізми%20й%20електронні%20ефекти.md) — стрілки, чотири рухи, катіони, відхідні групи, pKa.
- **Алкани і радикальні реакції** (2026-12-25): [04 Алкани і радикальні реакції.md](chemistry/organic/04%20Алкани%20і%20радикальні%20реакції.md) — ланцюг, вибірковість Cl і Br, горіння, нафта.
- **Алкени й алкіни** (2026-12-25): [05 Алкени й алкіни.md](chemistry/organic/05%20Алкени%20й%20алкіни.md) — приєднання, Марковников як наслідок, озон, дієни.
- **Ароматичні сполуки** (2026-12-25): [06 Ароматичні сполуки.md](chemistry/organic/06%20Ароматичні%20сполуки.md) — 4n + 2, заміщення, хто куди спрямовує, порядок стадій.
- **Галогенопохідні** (2026-12-25): [07 Галогенопохідні.md](chemistry/organic/07%20Галогенопохідні.md) — SN1, SN2, E1, E2, чотири запитання, Гріньяр.
- **Спирти, феноли, етери** (2026-12-25): [08 Спирти, феноли, етери.md](chemistry/organic/08%20Спирти,%20феноли,%20етери.md) — кислотність, окиснення, метанол проти етанолу.
- **Альдегіди і кетони** (2026-12-25): [09 Альдегіди і кетони.md](chemistry/organic/09%20Альдегіди%20і%20кетони.md) — карта C=O, ацеталі, іміни, альдоль.
- **Карбонові кислоти й похідні** (2026-12-25): [10 Карбонові кислоти й похідні.md](chemistry/organic/10%20Карбонові%20кислоти%20й%20похідні.md) — драбина активності, естери, аміди, пеніцилін.
- **Аміни й азотовмісні** (2026-12-25): [11 Аміни й азотовмісні.md](chemistry/organic/11%20Аміни%20й%20азотовмісні.md) — чим зайнята пара, ліки як солі, діазоній, барвники.
- **Полімери** (2026-12-25): [12 Полімери.md](chemistry/organic/12%20Полімери.md) — два типи росту, гума як ентропія, пластики.
- **Органічний синтез** (2026-12-25): [13 Органічний синтез.md](chemistry/organic/13%20Органічний%20синтез.md) — ретросинтез, захист, збіжність, зелена хімія.

### Хімія життя

- **Статус:** повністю покрито (2026-12-25).
- **Де:** [chemistry/life](chemistry/life/Хімія%20життя%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Вуглеводи** (2026-12-25): [01 Вуглеводи.md](chemistry/life/01%20Вуглеводи.md) — глюкоза як найспокійніша, аномери, α-запас і β-стіна.
- **Ліпіди** (2026-12-25): [02 Ліпіди.md](chemistry/life/02%20Ліпіди.md) — цис і плавлення, жир як сухий запас, мембрана, що складається сама.
- **Амінокислоти і білки** (2026-12-25): [03 Амінокислоти і білки.md](chemistry/life/03%20Амінокислоти%20і%20білки.md) — пептид, згортання, ферменти, гемоглобін.
- **Нуклеїнові кислоти** (2026-12-25): [04 Нуклеїнові кислоти.md](chemistry/life/04%20Нуклеїнові%20кислоти.md) — пари, стекінг, чому ДНК без 2′-OH, код.
- **Енергія життя** (2026-12-25): [05 Енергія життя.md](chemistry/life/05%20Енергія%20життя.md) — АТФ, дихання, хеміосмос, фотосинтез.

### Аналіз і прикладна хімія

- **Статус:** повністю покрито (2026-12-25).
- **Де:** [chemistry/applied](chemistry/applied/Аналіз%20і%20прикладна%20хімія%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Лабораторія, безпека, розділення** (2026-12-25): [01 Лабораторія, безпека, розділення.md](chemistry/applied/01%20Лабораторія,%20безпека,%20розділення.md) — техніка безпеки, посуд, екстракція, хроматографія, дистиляція.
- **Якісний і кількісний аналіз** (2026-12-25): [02 Якісний і кількісний аналіз.md](chemistry/applied/02%20Якісний%20і%20кількісний%20аналіз.md) — таблиці іонів, титрування, похибки.
- **Спектроскопія** (2026-12-25): [03 Спектроскопія.md](chemistry/applied/03%20Спектроскопія.md) — ІЧ, ЯМР, мас-спектр, УФ, план розшифрування.
- **Хімія довкілля** (2026-12-25): [04 Хімія довкілля.md](chemistry/applied/04%20Хімія%20довкілля.md) — клімат, озон, дощі, вода, океан.
- **Промислова хімія** (2026-12-25): [05 Промислова хімія.md](chemistry/applied/05%20Промислова%20хімія.md) — аміак, кислоти, сода, рециркуляція.
- **Матеріали** (2026-12-25): [06 Матеріали.md](chemistry/applied/06%20Матеріали.md) — дефекти, тріщини, композити, напівпровідники.
- **Хімія вдома і на кухні** (2026-12-25): [07 Хімія вдома і на кухні.md](chemistry/applied/07%20Хімія%20вдома%20і%20на%20кухні.md) — тісто, м'ясо, прибирання, безпека.

### Іспит з хімії

- **Статус:** повністю покрито (2026-12-25).
- **Де:** [chemistry/exam](chemistry/exam/Іспит%20з%20хімії%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Карта іспитів і стратегія** (2026-12-25): [01 Карта іспитів і стратегія.md](chemistry/exam/01%20Карта%20іспитів%20і%20стратегія.md) — формати НМТ, AP, IB, темп, план на 12 тижнів.
- **Розрахункові задачі — усі типи** (2026-12-25): [02 Розрахункові задачі — усі типи.md](chemistry/exam/02%20Розрахункові%20задачі%20—%20усі%20типи.md) — двадцять типів із розв'язаними зразками.
- **Неорганічні ланцюжки** (2026-12-25): [03 Неорганічні ланцюжки.md](chemistry/exam/03%20Неорганічні%20ланцюжки.md) — карти елементів, термоліз, чи піде реакція.
- **Органічні ланцюжки і визначення речовин** (2026-12-25): [04 Органічні ланцюжки і визначення речовин.md](chemistry/exam/04%20Органічні%20ланцюжки%20і%20визначення%20речовин.md) — магістраль перетворень, детектив за пробами.
- **Поясніть, чому — відповіді на принципи** (2026-12-25): [05 Поясніть, чому — відповіді на принципи.md](chemistry/exam/05%20Поясніть,%20чому%20—%20відповіді%20на%20принципи.md) — шаблон відповіді, 50 типових «чому».
- **Довідник до іспиту** (2026-12-25): [06 Довідник до іспиту.md](chemistry/exam/06%20Довідник%20до%20іспиту.md) — сталі, формули, потенціали, pKₐ, геометрія, тренди.
- **Пробний НМТ — три варіанти** (2026-12-25): [07 Пробний НМТ — три варіанти.md](chemistry/exam/07%20Пробний%20НМТ%20—%20три%20варіанти.md) — 3 × 24 завдання з розв'язками.
- **Пробний іспит AP, IB і A-level** (2026-12-25): [08 Пробний іспит AP, IB і A-level.md](chemistry/exam/08%20Пробний%20іспит%20AP,%20IB%20і%20A-level.md) — тести, дані досліду, розгорнуті, словник англійською.
- **Пробний університетський іспит** (2026-12-25): [09 Пробний університетський іспит.md](chemistry/exam/09%20Пробний%20університетський%20іспит.md) — чотири білети: фізична, рівноваги, координаційна, органічна.
- **Олімпіадні задачі** (2026-12-25): [10 Олімпіадні задачі.md](chemistry/exam/10%20Олімпіадні%20задачі.md) — чотири рівні й прийоми.

### Аналітична механіка

- **Статус:** повністю покрито (2026-12-25).
- **Де:** [physics/analytical-mechanics](physics/analytical-mechanics/Аналітична%20механіка%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Зв'язки і множники Лагранжа** (2026-12-25): [01 Зв'язки і множники Лагранжа.md](physics/analytical-mechanics/01%20Зв'язки%20і%20множники%20Лагранжа.md) — види зв'язків, віртуальна робота, сили реакції, обертовий обруч, тертя й магнітне поле в лагранжіані.
- **Гамільтонова механіка** (2026-12-25): [02 Гамільтонова механіка.md](physics/analytical-mechanics/02%20Гамільтонова%20механіка.md) — фазовий простір, дужки Пуассона, теорема Ліувілля, канонічні перетворення, Гамільтон — Якобі.
- **Змінні дія — кут і адіабатичні інваріанти** (2026-12-25): [03 Змінні дія — кут і адіабатичні інваріанти.md](physics/analytical-mechanics/03%20Змінні%20дія%20—%20кут%20і%20адіабатичні%20інваріанти.md) — дія як площа, повільні зміни, магнітна пробка, тори, квантування Бора — Зоммерфельда.
- **Тензор інерції і рівняння Ейлера** (2026-12-25): [04 Тензор інерції і рівняння Ейлера.md](physics/analytical-mechanics/04%20Тензор%20інерції%20і%20рівняння%20Ейлера.md) — головні осі, вільне обертання, нестійка середня вісь, дзиґа, кватерніони.
- **Хаос у механіці** (2026-12-25): [05 Хаос у механіці.md](physics/analytical-mechanics/05%20Хаос%20у%20механіці.md) — показник Ляпунова, переріз Пуанкаре, КАМ, задача трьох тіл, ергодичність.

### Квантова механіка

- **Статус:** повністю покрито (2026-12-25).
- **Де:** [physics/quantum-mechanics](physics/quantum-mechanics/Квантова%20механіка%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Стани, оператори і вимірювання** (2026-12-25): [01 Стани, оператори і вимірювання.md](physics/quantum-mechanics/01%20Стани,%20оператори%20і%20вимірювання.md) — постулати, дужки Дірака, комутатори, невизначеність, еволюція, дворівнева система.
- **Квантовий осцилятор** (2026-12-25): [02 Квантовий осцилятор.md](physics/quantum-mechanics/02%20Квантовий%20осцилятор.md) — оператори народження й знищення, когерентні стани, нульові коливання, фотони.
- **Момент імпульсу** (2026-12-25): [03 Момент імпульсу.md](physics/quantum-mechanics/03%20Момент%20імпульсу.md) — комутатори поворотів, спектр j і m, сферичні гармоніки, ротатор, правила відбору.
- **Спін і додавання моментів** (2026-12-25): [04 Спін і додавання моментів.md](physics/quantum-mechanics/04%20Спін%20і%20додавання%20моментів.md) — матриці Паулі, сфера Блоха, резонанс, синглет і триплет, терми.
- **Атом водню** (2026-12-25): [05 Атом водню.md](physics/quantum-mechanics/05%20Атом%20водню.md) — радіальне рівняння, вироджені рівні, прихована симетрія, тонка й надтонка структура.
- **Теорія збурень** (2026-12-25): [06 Теорія збурень.md](physics/quantum-mechanics/06%20Теорія%20збурень.md) — поправки до рівнів, виродження, ефект Штарка, золоте правило Фермі.
- **Варіаційний метод і квазікласика** (2026-12-25): [07 Варіаційний метод і квазікласика.md](physics/quantum-mechanics/07%20Варіаційний%20метод%20і%20квазікласика.md) — гелій, обмін, метод ВКБ, тунелювання, альфа-розпад.
- **Розсіяння** (2026-12-25): [08 Розсіяння.md](physics/quantum-mechanics/08%20Розсіяння.md) — перерізи, наближення Борна, фазові зсуви, довжина розсіяння, резонанси.
- **Матриця густини і нерівності Белла** (2026-12-25): [09 Матриця густини і нерівності Белла.md](physics/quantum-mechanics/09%20Матриця%20густини%20і%20нерівності%20Белла.md) — чисті й змішані стани, заплутаність, декогеренція, CHSH, квантова інформація.
- **Тотожні частинки** (2026-12-25): [10 Тотожні частинки.md](physics/quantum-mechanics/10%20Тотожні%20частинки.md) — бозони й ферміони, визначник Слейтера, обмін, числа заповнення, стійкість матерії.

### Статистична фізика (курс)

- **Статус:** повністю покрито (2026-12-25).
- **Де:** [physics/statistical-physics](physics/statistical-physics/Статистична%20фізика%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Ансамблі** (2026-12-25): [01 Ансамблі.md](physics/statistical-physics/01%20Ансамблі.md) — мікроканонічний, канонічний, великий канонічний, флуктуації та відгуки, хімічний потенціал, Саха.
- **Гази з взаємодією** (2026-12-25): [02 Гази з взаємодією.md](physics/statistical-physics/02%20Гази%20з%20взаємодією.md) — функція Маєра, другий віріальний коефіцієнт, радіальна функція, екранування Дебая.
- **Вироджений газ Фермі** (2026-12-25): [03 Вироджений газ Фермі.md](physics/statistical-physics/03%20Вироджений%20газ%20Фермі.md) — енергія Фермі, розклад Зоммерфельда, магнетизм електронів, білі карлики.
- **Бозе-газ і надплинність** (2026-12-25): [04 Бозе-газ і надплинність.md](physics/statistical-physics/04%20Бозе-газ%20і%20надплинність.md) — конденсація, пастки, Гросс — Пітаєвський, критерій Ландау, вихори.
- **Модель Ізінга** (2026-12-25): [05 Модель Ізінга.md](physics/statistical-physics/05%20Модель%20Ізінга.md) — матриця переносу, аргумент Пайєрлса, Онзагер, середнє поле, Монте-Карло.
- **Критичні явища і ренормалізація** (2026-12-25): [06 Критичні явища і ренормалізація.md](physics/statistical-physics/06%20Критичні%20явища%20і%20ренормалізація.md) — показники, теорія Ландау, скейлінг, група ренормалізації, перколяція.
- **Нерівноважна статистична фізика** (2026-12-25): [07 Нерівноважна статистична фізика.md](physics/statistical-physics/07%20Нерівноважна%20статистична%20фізика.md) — Ланжевен, Фоккер — Планк, рівняння Больцмана, флуктуації та дисипація, рівність Яжинського.

### Поглиблена електродинаміка

- **Статус:** повністю покрито (2026-12-25).
- **Де:** [physics/advanced-electrodynamics](physics/advanced-electrodynamics/Поглиблена%20електродинаміка%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Граничні задачі електростатики** (2026-12-25): [01 Граничні задачі електростатики.md](physics/advanced-electrodynamics/01%20Граничні%20задачі%20електростатики.md) — єдиність, зображення, розділення змінних, функція Ґріна.
- **Мультиполі** (2026-12-25): [02 Мультиполі.md](physics/advanced-electrodynamics/02%20Мультиполі.md) — монополь, диполь, квадруполь, взаємодія диполів, гравітаційні аналоги.
- **Вектор-потенціал і калібрування** (2026-12-25): [03 Вектор-потенціал і калібрування.md](physics/advanced-electrodynamics/03%20Вектор-потенціал%20і%20калібрування.md) — A і φ, калібри, канонічний імпульс, ефект Ааронова — Бома.
- **Хвилеводи і резонатори** (2026-12-25): [04 Хвилеводи і резонатори.md](physics/advanced-electrodynamics/04%20Хвилеводи%20і%20резонатори.md) — TE, TM, TEM, відсічка, добротність, лінії передачі.
- **Випромінювання** (2026-12-25): [05 Випромінювання.md](physics/advanced-electrodynamics/05%20Випромінювання.md) — запізнення, формула Лармора, антени, синхротрон.
- **Релятивістська електродинаміка** (2026-12-25): [06 Релятивістська електродинаміка.md](physics/advanced-electrodynamics/06%20Релятивістська%20електродинаміка.md) — тензор поля, інваріанти, лагранжіан, напруження Максвелла.

### Механіка суцільних середовищ

- **Статус:** повністю покрито (2026-12-25).
- **Де:** [physics/continuum-mechanics](physics/continuum-mechanics/Механіка%20суцільних%20середовищ%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Тензор напружень і деформацій** (2026-12-25): [01 Тензор напружень і деформацій.md](physics/continuum-mechanics/01%20Тензор%20напружень%20і%20деформацій.md) — Коші, закон Гука, пружні хвилі, балки, руйнування.
- **Рівняння Нав'є — Стокса** (2026-12-25): [02 Рівняння Нав'є — Стокса.md](physics/continuum-mechanics/02%20Рівняння%20Нав'є%20—%20Стокса.md) — виведення, подібність, точні розв'язки, вихор, межовий шар, турбулентність.
- **Хвилі та нестійкості рідини** (2026-12-25): [03 Хвилі та нестійкості рідини.md](physics/continuum-mechanics/03%20Хвилі%20та%20нестійкості%20рідини.md) — дисперсія, солітони, ударні хвилі, лінійна стійкість.

### Тверде тіло

- **Статус:** повністю покрито (2026-12-25).
- **Де:** [physics/solid-state](physics/solid-state/Тверде%20тіло%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Обернена ґратка і теорема Блоха** (2026-12-25): [01 Обернена ґратка і теорема Блоха.md](physics/solid-state/01%20Обернена%20ґратка%20і%20теорема%20Блоха.md) — обернена ґратка, дифракція, зони, сильний зв'язок, фонони.
- **Динаміка електронів у зонах** (2026-12-25): [02 Динаміка електронів у зонах.md](physics/solid-state/02%20Динаміка%20електронів%20у%20зонах.md) — ефективна маса, дірки, напівпровідники, квантовий ефект Холла, число Черна.
- **Надпровідність** (2026-12-25): [03 Надпровідність.md](physics/solid-state/03%20Надпровідність.md) — Лондон, Ґінзбург — Ландау, БКШ, ефект Джозефсона.
- **Магнітний лад** (2026-12-25): [04 Магнітний лад.md](physics/solid-state/04%20Магнітний%20лад.md) — Гунд, обмін, магнони, домени.

### Плазма

- **Статус:** повністю покрито (2026-12-25).
- **Де:** [physics/plasma](physics/plasma/Плазма%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Плазма — заряди разом** (2026-12-25): [01 Плазма — заряди разом.md](physics/plasma/01%20Плазма%20—%20заряди%20разом.md) — екранування, плазмова частота, дрейфи, згасання Ландау, синтез.
- **Магнітна гідродинаміка** (2026-12-25): [02 Магнітна гідродинаміка.md](physics/plasma/02%20Магнітна%20гідродинаміка.md) — вмороженість, хвилі Альвена, рівновага, перезамкнення, динамо.

### Квантові поля

- **Статус:** повністю покрито (2026-12-25).
- **Де:** [physics/quantum-fields](physics/quantum-fields/Квантові%20поля%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Рівняння Дірака** (2026-12-25): [01 Рівняння Дірака.md](physics/quantum-fields/01%20Рівняння%20Дірака.md) — Клейн — Ґордон, гамма-матриці, спін, g = 2, античастинки, хіральність.
- **Квантування полів** (2026-12-25): [02 Квантування полів.md](physics/quantum-fields/02%20Квантування%20полів.md) — моди як осцилятори, ефект Казимира, сила як обмін, порушення симетрії.
- **Діаграми Фейнмана і ренормалізація** (2026-12-25): [03 Діаграми Фейнмана і ренормалізація.md](physics/quantum-fields/03%20Діаграми%20Фейнмана%20і%20ренормалізація.md) — правила КЕД, перерізи, біжучі сталі, g − 2, ефективні теорії.

### Гравітація Ейнштейна

- **Статус:** повністю покрито (2026-12-25).
- **Де:** [physics/general-relativity](physics/general-relativity/Гравітація%20Ейнштейна%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Кривина простору-часу** (2026-12-25): [01 Кривина простору-часу.md](physics/general-relativity/01%20Кривина%20простору-часу.md) — метрика, геодезичні, тензор Рімана, рівняння Ейнштейна.
- **Чорні діри** (2026-12-25): [02 Чорні діри.md](physics/general-relativity/02%20Чорні%20діри.md) — Шварцшильд, орбіти, тінь, Керр, термодинаміка.
- **Гравітаційні хвилі** (2026-12-25): [03 Гравітаційні хвилі.md](physics/general-relativity/03%20Гравітаційні%20хвилі.md) — квадруполь, спіраль, щебетальна маса, детектори.

### Сучасна оптика

- **Статус:** повністю покрито (2026-12-25).
- **Де:** [physics/modern-optics](physics/modern-optics/Сучасна%20оптика%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Фур'є-оптика** (2026-12-25): [01 Фур'є-оптика.md](physics/modern-optics/01%20Фур'є-оптика.md) — дифракція як Фур'є, роздільна здатність, когерентність, гауссів промінь.
- **Нелінійна і квантова оптика** (2026-12-25): [02 Нелінійна і квантова оптика.md](physics/modern-optics/02%20Нелінійна%20і%20квантова%20оптика.md) — подвоєння частоти, синхронізм, короткі імпульси, статистика фотонів.

### Квантова хімія

- **Статус:** повністю покрито (2026-12-25).
- **Де:** [chemistry/quantum-chemistry](chemistry/quantum-chemistry/Квантова%20хімія%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Симетрія молекул** (2026-12-25): [01 Симетрія молекул.md](chemistry/quantum-chemistry/01%20Симетрія%20молекул.md) — операції й групи, таблиці характерів, коливання, заборони.
- **Орбіталі багатоатомних молекул** (2026-12-25): [02 Орбіталі багатоатомних молекул.md](chemistry/quantum-chemistry/02%20Орбіталі%20багатоатомних%20молекул.md) — фрагменти, діаграми Волша, метод Гюккеля, межові орбіталі.
- **Як обчислюють молекули** (2026-12-25): [03 Як обчислюють молекули.md](chemistry/quantum-chemistry/03%20Як%20обчислюють%20молекули.md) — Гартрі — Фок, базиси, кореляція, функціонал густини.
- **Молекулярна спектроскопія** (2026-12-25): [04 Молекулярна спектроскопія.md](chemistry/quantum-chemistry/04%20Молекулярна%20спектроскопія.md) — обертання, коливання, Франк — Кондон, Раман.

### Поглиблена фізична хімія

- **Статус:** повністю покрито (2026-12-25).
- **Де:** [chemistry/advanced-physical](chemistry/advanced-physical/Поглиблена%20фізична%20хімія%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Статистична термодинаміка реакцій** (2026-12-25): [01 Статистична термодинаміка реакцій.md](chemistry/advanced-physical/01%20Статистична%20термодинаміка%20реакцій.md) — суми станів, ентропія зі спектра, константа рівноваги.
- **Теорія перехідного стану** (2026-12-25): [02 Теорія перехідного стану.md](chemistry/advanced-physical/02%20Теорія%20перехідного%20стану.md) — рівняння Ейрінга, ентропія активації, ізотопний ефект, тунелювання.
- **Перенесення електрона** (2026-12-25): [03 Перенесення електрона.md](chemistry/advanced-physical/03%20Перенесення%20електрона.md) — теорія Маркуса, обернена область, самообмін, стрибки в білках.
- **Електродна кінетика** (2026-12-25): [04 Електродна кінетика.md](chemistry/advanced-physical/04%20Електродна%20кінетика.md) — Батлер — Фольмер, Тафель, дифузія, вольтамперометрія, корозія.
- **Фотохімія** (2026-12-25): [05 Фотохімія.md](chemistry/advanced-physical/05%20Фотохімія.md) — діаграма Яблонського, квантовий вихід, гасіння, FRET, озон.
- **Поверхні й гетерогенний каталіз** (2026-12-25): [06 Поверхні й гетерогенний каталіз.md](chemistry/advanced-physical/06%20Поверхні%20й%20гетерогенний%20каталіз.md) — Ленгмюр, BET, кінетика на поверхні, Сабатьє, пори.

### Координаційна хімія і тверде тіло

- **Статус:** повністю покрито (2026-12-25).
- **Де:** [chemistry/coordination](chemistry/coordination/Координаційна%20хімія%20і%20тверде%20тіло%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Поле лігандів і спектри комплексів** (2026-12-25): [01 Поле лігандів і спектри комплексів.md](chemistry/coordination/01%20Поле%20лігандів%20і%20спектри%20комплексів.md) — терми, діаграми Танабе — Сугано, перенесення заряду, магнетизм.
- **Реакції комплексів** (2026-12-25): [02 Реакції комплексів.md](chemistry/coordination/02%20Реакції%20комплексів.md) — лабільність, механізми заміщення, транс-ефект, хелати.
- **Металоорганічна хімія** (2026-12-25): [03 Металоорганічна хімія.md](chemistry/coordination/03%20Металоорганічна%20хімія.md) — правило 18 електронів, шість елементарних кроків, кластери.
- **Каталіз комплексами металів** (2026-12-25): [04 Каталіз комплексами металів.md](chemistry/coordination/04%20Каталіз%20комплексами%20металів.md) — гідрування, крос-сполучення, метатеза, енергетичний розмах.
- **Хімія твердого тіла** (2026-12-25): [05 Хімія твердого тіла.md](chemistry/coordination/05%20Хімія%20твердого%20тіла.md) — структури, енергія ґратки, дефекти, акумулятори.
- **Біонеорганічна хімія** (2026-12-25): [06 Біонеорганічна хімія.md](chemistry/coordination/06%20Біонеорганічна%20хімія.md) — гемоглобін, цинкові й залізні ферменти, фіксація азоту.

### Поглиблена органічна хімія

- **Статус:** повністю покрито (2026-12-25).
- **Де:** [chemistry/advanced-organic](chemistry/advanced-organic/Поглиблена%20органічна%20хімія%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **Фізична органічна хімія** (2026-12-25): [01 Фізична органічна хімія.md](chemistry/advanced-organic/01%20Фізична%20органічна%20хімія.md) — як доводять механізм: ізотопи, Гаммет, конформації.
- **Перициклічні реакції** (2026-12-25): [02 Перициклічні реакції.md](chemistry/advanced-organic/02%20Перициклічні%20реакції.md) — симетрія орбіталей, Дільс — Альдер, електроциклізації, зсуви.
- **Реакційні проміжні й перегрупування** (2026-12-25): [03 Реакційні проміжні й перегрупування.md](chemistry/advanced-organic/03%20Реакційні%20проміжні%20й%20перегрупування.md) — катіони, радикали, карбени, міграції.
- **Еноляти й стереоконтроль** (2026-12-25): [04 Еноляти й стереоконтроль.md](chemistry/advanced-organic/04%20Еноляти%20й%20стереоконтроль.md) — кінетичний і термодинамічний енолят, альдоль, перехідний стан-крісло.
- **Асиметричний синтез** (2026-12-25): [05 Асиметричний синтез.md](chemistry/advanced-organic/05%20Асиметричний%20синтез.md) — хіральні каталізатори, ее, кінетичне розділення.
- **Гетероцикли** (2026-12-25): [06 Гетероцикли.md](chemistry/advanced-organic/06%20Гетероцикли.md) — пірол і піридин, злиті кільця, збирання.

### Методи будови і полімери

- **Статус:** повністю покрито (2026-12-25).
- **Де:** [chemistry/structure-methods](chemistry/structure-methods/Методи%20будови%20і%20полімери%20—%20зміст.md) — нотатки і зміст з порядком вивчення та залежностями; номер у назві файлу — порядок вивчення.

- **ЯМР у двох вимірах** (2026-12-25): [01 ЯМР у двох вимірах.md](chemistry/structure-methods/01%20ЯМР%20у%20двох%20вимірах.md) — відлуння, COSY, HSQC, HMBC, NOESY, обмін.
- **Дифракція і розв'язання структури** (2026-12-25): [02 Дифракція і розв'язання структури.md](chemistry/structure-methods/02%20Дифракція%20і%20розв'язання%20структури.md) — структурний фактор, згасання, фазова проблема, уточнення.
- **Фізика полімерного ланцюга** (2026-12-25): [03 Фізика полімерного ланцюга.md](chemistry/structure-methods/03%20Фізика%20полімерного%20ланцюга.md) — розподіл мас, клубок Флорі, гума, змішування, в'язкість.

## Анатомія

### Клітина і тканини

- **Статус:** повністю покрито (2026-12-15).
- **Де:** [biology/anatomy/cells](biology/anatomy/cells/Клітина%20—%20зміст.md) — 12 нотаток і зміст. Номер у назві файлу — порядок вивчення.

- **Клітина — огляд** (2026-12-15): [01 Клітина — огляд.md](biology/anatomy/cells/01%20Клітина%20—%20огляд.md) — клітинна теорія, розміри, органели, моделі фабрики й відсіків, S/V і час дифузії, загальний план циклу й загибелі.
- **Мікроскопія і методи вивчення клітин** (2026-12-15): [02 Мікроскопія і методи вивчення клітин.md](biology/anatomy/cells/02%20Мікроскопія%20і%20методи%20вивчення%20клітин.md) — критерій Релея і межа Аббе, світлова, флуоресцентна й електронна мікроскопія, препарат, барвники, ІГХ, читання зрізу.
- **Клітина і мембрана** (2026-12-15): [03 Клітина і мембрана.md](biology/anatomy/cells/03%20Клітина%20і%20мембрана.md) — рідинно-мозаїчна модель, дифузія, осмос, тонічність, насоси й котранспорт, Нернст і Голдман, рецептори й посередники.
- **Мембранні органели** (2026-12-15): [04 Мембранні органели.md](biology/anatomy/cells/04%20Мембранні%20органели.md) — ЕПР, Гольджі, адресні сигнали білків, топологія, лізосоми й хвороби накопичення, пероксисоми, ендосоми, протеасоми.
- **Мітохондрії** (2026-12-15): [05 Мітохондрії.md](biology/anatomy/cells/05%20Мітохондрії.md) — дихальний ланцюг, хеміосмос, бухгалтерія протонів і ККД, роз'єднання, апоптоз, мтДНК і гетероплазмія, мітохондріальні хвороби.
- **Цитоскелет і війки** (2026-12-15): [06 Цитоскелет і війки.md](biology/anatomy/cells/06%20Цитоскелет%20і%20війки.md) — актин, проміжні філаменти, мікротрубочки, мотори й аксонний транспорт, війки й циліопатії, механотрансдукція.
- **Ядро клітини і хромосоми** (2026-12-15): [07 Ядро клітини і хромосоми.md](biology/anatomy/cells/07%20Ядро%20клітини%20і%20хромосоми.md) — оболонка й пори, ламінопатії, хроматин, ядерце, каріотип, доза генів, анеуплоїдії, аберації, плоїдність.
- **ДНК, гени і поділ клітини** (2026-12-15): [08 ДНК, гени і поділ клітини.md](biology/anatomy/cells/08%20ДНК,%20гени%20і%20поділ%20клітини.md) — реплікація, мутації й репарація, транскрипція, код і трансляція, регуляція й епігенетика, мітоз, мейоз, спадковість, рак.
- **Міжклітинні з'єднання і міжклітинна речовина** (2026-12-15): [09 Міжклітинні з'єднання і міжклітинна речовина.md](biology/anatomy/cells/09%20Міжклітинні%20з'єднання%20і%20міжклітинна%20речовина.md) — щільні, зчіплювальні, щілинні контакти, базальна мембрана, колагени, еластин, протеоглікани, загоєння, пухирчасті хвороби.
- **Пошкодження, адаптація і загибель клітин** (2026-12-15): [10 Пошкодження, адаптація і загибель клітин.md](biology/anatomy/cells/10%20Пошкодження,%20адаптація%20і%20загибель%20клітин.md) — гіпертрофія, гіперплазія, атрофія, метаплазія, механізми пошкодження, некроз, апоптоз, некроптоз, піроптоз, аутофагія, кальцифікація, старіння.
- **Типи клітин людини** (2026-12-15): [11 Типи клітин людини.md](biology/anatomy/cells/11%20Типи%20клітин%20людини.md) — зародкові листки, епітеліальні, сполучнотканинні, кров'яні, м'язові, нервові й статеві клітини, оновлення, стовбурові ніші.
- **Тканини — огляд** (2026-12-15): [12 Тканини — огляд.md](biology/anatomy/cells/12%20Тканини%20—%20огляд.md) — чотири типи тканин, епітелії, сполучні тканини, хрящі, м'язова й нервова тканини, план стінки органа, регенерація.

### Скелет (остеологія й артрологія)

- **Статус:** повністю покрито (2026-12-15).
- **Де:** [biology/anatomy/skeleton](biology/anatomy/skeleton/Скелет%20—%20зміст.md) — 16 нотаток і зміст. Номер у назві файлу — порядок вивчення.

- **Скелет — огляд** (2026-12-15): [01 Скелет — огляд.md](biology/anatomy/skeleton/01%20Скелет%20—%20огляд.md) — функції, осьовий і додатковий скелет, форми кісток, кістка як орган, моделі каркаса й важелів, рельєф і площини.
- **Кісткова тканина** (2026-12-15): [02 Кісткова тканина.md](biology/anatomy/skeleton/02%20Кісткова%20тканина.md) — клітини й матрикс, остеон, компактна й губчаста речовина, окістя, кровопостачання, ремоделювання, закон Вольфа, кальцієвий обмін.
- **Окостеніння і ріст кісток** (2026-12-15): [03 Окостеніння і ріст кісток.md](biology/anatomy/skeleton/03%20Окостеніння%20і%20ріст%20кісток.md) — перетинчасте й хрящове окостеніння, первинні й вторинні кістки, ростова пластинка, центри окостеніння, CRITOE, кістковий вік.
- **Суглоби** (2026-12-15): [04 Суглоби.md](biology/anatomy/skeleton/04%20Суглоби.md) — класифікація з'єднань, форми й осі синовіальних суглобів, зв'язки й меніски, щільно упаковані положення, біомеханіка, вікові зміни.
- **Хребет** (2026-12-15): [05 Хребет.md](biology/anatomy/skeleton/05%20Хребет.md) — загальний хребець і відділи, атлант і осьовий, диски, зв'язки, вигини, руховий сегмент, три колони Деніса, клініка.
- **Грудна клітка** (2026-12-15): [06 Грудна клітка.md](biology/anatomy/skeleton/06%20Грудна%20клітка.md) — груднина, ребра, з'єднання, апертури, механіка дихання, форми клітки, пункції й переломи.
- **Череп — мозковий відділ** (2026-12-15): [07 Череп — мозковий відділ.md](biology/anatomy/skeleton/07%20Череп%20—%20мозковий%20відділ.md) — лобова, тім'яна, потилична, скронева, клиноподібна, решітчаста кістки, частини, з'єднання, клініка.
- **Череп — лицевий відділ** (2026-12-15): [08 Череп — лицевий відділ.md](biology/anatomy/skeleton/08%20Череп%20—%20лицевий%20відділ.md) — щелепи, вилична, носова, слізна, піднебінна кістки, леміш, раковина, під'язикова кістка, СНЩС.
- **Череп — склепіння, основа і отвори** (2026-12-15): [09 Череп — склепіння, основа і отвори.md](biology/anatomy/skeleton/09%20Череп%20—%20склепіння,%20основа%20і%20отвори.md) — шви й тім'ячка, черепні ямки, отвори та їхній вміст, очниця, носова порожнина, пазухи.
- **Верхня кінцівка** (2026-12-15): [10 Верхня кінцівка.md](biology/anatomy/skeleton/10%20Верхня%20кінцівка.md) — ключиця, лопатка, плечова, кістки передпліччя й кисті, суглоби, окостеніння, нерви біля кісток, переломи.
- **Таз і тазовий пояс** (2026-12-15): [11 Таз і тазовий пояс.md](biology/anatomy/skeleton/11%20Таз%20і%20тазовий%20пояс.md) — тазова кістка, кульшова западина, суглоби й зв'язки, великий і малий таз, кон'югати, статеві відмінності, таз як кільце й арка.
- **Нижня кінцівка** (2026-12-15): [12 Нижня кінцівка.md](biology/anatomy/skeleton/12%20Нижня%20кінцівка.md) — стегнова, надколінок, гомілкові кістки, коліно, гомілковостопний суглоб, стопа й склепіння, механічна вісь, переломи.
- **Вікові і статеві особливості скелета** (2026-12-15): [13 Вікові і статеві особливості скелета.md](biology/anatomy/skeleton/13%20Вікові%20і%20статеві%20особливості%20скелета.md) — скелет новонародженого, вікові зміни відділів, крива кісткової маси, статеві ознаки таза й черепа, вік і зріст за скелетом.
- **Аномалії і варіанти розвитку скелета** (2026-12-15): [14 Аномалії і варіанти розвитку скелета.md](biology/anatomy/skeleton/14%20Аномалії%20і%20варіанти%20розвитку%20скелета.md) — механізми вад, варіанти черепа, хребта, ребер і кінцівок, spina bifida, додаткові кістки, системні дисплазії.
- **Хвороби і травми кісток** (2026-12-15): [15 Хвороби і травми кісток.md](biology/anatomy/skeleton/15%20Хвороби%20і%20травми%20кісток.md) — переломи та ускладнення, Солтер–Гаррис, іменні переломи, остеопороз і T-критерій, рахіт, остеомієліт, некрози, пухлини.
- **Довідник кісток** (2026-12-15): [16 Довідник кісток.md](biology/anatomy/skeleton/16%20Довідник%20кісток.md) — усі 206 кісток за відділами, підрахунок і перевірка, додаткові й сесамоподібні кістки, рекорди.

### М'язова система (міологія)

- **Статус:** повністю покрито (2026-12-17).
- **Де:** [biology/anatomy/muscles](biology/anatomy/muscles/М'язова%20система%20—%20зміст.md) — 22 нотатки і зміст. Номер у назві файлу — порядок вивчення.

- **М'язова система — огляд** (2026-12-17): [01 М'язова система — огляд.md](biology/anatomy/muscles/01%20М'язова%20система%20—%20огляд.md) — три типи м'язової тканини, класифікація м'язів за формою й функцією, важелі, рекорди.
- **Скелетний м'яз — будова і скорочення** (2026-12-17): [02 Скелетний м'яз — будова і скорочення.md](biology/anatomy/muscles/02%20Скелетний%20м'яз%20—%20будова%20і%20скорочення.md) — ієрархія будови, саркомер, синапс, ковзні нитки, енергетика, сила й довжина, тетанус, типи волокон, пропріорецептори.
- **Молекулярні основи скорочення м'яза** (2026-12-17): [03 Молекулярні основи скорочення м'яза.md](biology/anatomy/muscles/03%20Молекулярні%20основи%20скорочення%20м'яза.md) — актин, міозин, тропонін, цикл поперечних містків, енергетика, трупне задубіння.
- **Збудження м'язового волокна і нервово-м'язовий синапс** (2026-12-17): [04 Збудження м'язового волокна і нервово-м'язовий синапс.md](biology/anatomy/muscles/04%20Збудження%20м'язового%20волокна%20і%20нервово-м'язовий%20синапс.md) — синапс, ацетилхолін, потенціал дії, електромеханічне спряження, міастенія, міорелаксанти.
- **Гладкий і серцевий м'язи** (2026-12-17): [05 Гладкий і серцевий м'язи.md](biology/anatomy/muscles/05%20Гладкий%20і%20серцевий%20м'язи.md) — будова й регуляція гладкого м'яза, кардіоміоцити, вставні диски, порівняння трьох типів.
- **Допоміжний апарат м'язів** (2026-12-17): [06 Допоміжний апарат м'язів.md](biology/anatomy/muscles/06%20Допоміжний%20апарат%20м'язів.md) — фасції, сухожилки, апоневрози, сумки, піхви, блоки, сесамоподібні кістки, компартменти.
- **Розвиток, ріст і регенерація м'язів** (2026-12-17): [07 Розвиток, ріст і регенерація м'язів.md](biology/anatomy/muscles/07%20Розвиток,%20ріст%20і%20регенерація%20м'язів.md) — соміти, міобласти, сателітні клітини, гіпертрофія, атрофія, саркопенія.
- **М'язи голови** (2026-12-17): [08 М'язи голови.md](biology/anatomy/muscles/08%20М'язи%20голови.md) — мімічні м'язи, жувальні м'язи, скронево-нижньощелепний суглоб, параліч лицевого нерва.
- **М'язи ротової порожнини, глотки й гортані** (2026-12-17): [09 М'язи ротової порожнини, глотки й гортані.md](biology/anatomy/muscles/09%20М'язи%20ротової%20порожнини,%20глотки%20й%20гортані.md) — язик, піднебіння, глотка, гортань, ковтання, голос.
- **М'язи шиї** (2026-12-17): [10 М'язи шиї.md](biology/anatomy/muscles/10%20М'язи%20шиї.md) — поверхневі, під'язикові, драбинчасті, передхребтові м'язи, трикутники шиї.
- **М'язи спини** (2026-12-17): [11 М'язи спини.md](biology/anatomy/muscles/11%20М'язи%20спини.md) — поверхневі, глибокі, підпотиличні м'язи, грудопоперекова фасція, біль у спині.
- **М'язи грудної клітки і діафрагма** (2026-12-17): [12 М'язи грудної клітки і діафрагма.md](biology/anatomy/muscles/12%20М'язи%20грудної%20клітки%20і%20діафрагма.md) — грудні м'язи, міжреброві, діафрагма й отвори, механіка дихання.
- **М'язи живота** (2026-12-17): [13 М'язи живота.md](biology/anatomy/muscles/13%20М'язи%20живота.md) — шари стінки, піхва прямого м'яза, пахвинний канал, грижі, черевний прес.
- **М'язи промежини і тазового дна** (2026-12-17): [14 М'язи промежини і тазового дна.md](biology/anatomy/muscles/14%20М'язи%20промежини%20і%20тазового%20дна.md) — діафрагма таза, промежинні простори, сфінктери, статевий нерв, пролапс.
- **М'язи плечового пояса і плеча** (2026-12-17): [15 М'язи плечового пояса і плеча.md](biology/anatomy/muscles/15%20М'язи%20плечового%20пояса%20і%20плеча.md) — ротаторна манжета, відведення руки, простори, ямки, нерви плеча.
- **М'язи передпліччя і кисті** (2026-12-17): [16 М'язи передпліччя і кисті.md](biology/anatomy/muscles/16%20М'язи%20передпліччя%20і%20кисті.md) — згиначі, розгиначі, тунелі, табакерка, тенар, гіпотенар, червоподібні, міжкісткові.
- **М'язи тазового пояса і стегна** (2026-12-17): [17 М'язи тазового пояса і стегна.md](biology/anatomy/muscles/17%20М'язи%20тазового%20пояса%20і%20стегна.md) — клубово-поперековий, сідничні, глибокі обертачі, групи стегна, лакуни, трикутник, канали.
- **М'язи гомілки і стопи** (2026-12-17): [18 М'язи гомілки і стопи.md](biology/anatomy/muscles/18%20М'язи%20гомілки%20і%20стопи.md) — чотири відділи гомілки, ахіллове сухожилля, тарзальний канал, шари стопи, склепіння, хода.
- **М'язи за рухами в суглобах** (2026-12-17): [19 М'язи за рухами в суглобах.md](biology/anatomy/muscles/19%20М'язи%20за%20рухами%20в%20суглобах.md) — хто виконує кожен рух, ролі м'язів, міотоми, рефлекси, шкала MRC.
- **Іннервація м'язів — зведення** (2026-12-17): [20 Іннервація м'язів — зведення.md](biology/anatomy/muscles/20%20Іннервація%20м'язів%20—%20зведення.md) — черепні нерви, сплетення, нерв для кожного м'яза, подвійна іннервація, ураження.
- **Варіанти і аномалії м'язів** (2026-12-17): [21 Варіанти і аномалії м'язів.md](biology/anatomy/muscles/21%20Варіанти%20і%20аномалії%20м'язів.md) — відсутні й додаткові м'язи, варіанти нервів, вроджені аномалії.
- **Хвороби і травми м'язів** (2026-12-17): [22 Хвороби і травми м'язів.md](biology/anatomy/muscles/22%20Хвороби%20і%20травми%20м'язів.md) — міопатія чи нейропатія, травми, рабдоміоліз, дистрофії, метаболічні й запальні міопатії, діагностика.

### Нервова система (неврологія)

- **Статус:** повністю покрито (2026-12-17).
- **Де:** [biology/anatomy/nervous](biology/anatomy/nervous/Нервова%20система%20—%20зміст.md) — 17 нотаток і зміст. Номер у назві файлу — порядок вивчення.

- **Нервова система — огляд** (2026-12-17): [01 Нервова система — огляд.md](biology/anatomy/nervous/01%20Нервова%20система%20—%20огляд.md) — функції, ЦНС і ПНС, соматична й вегетативна частини, розвиток мозкових міхурів, рефлекторна дуга.
- **Нервова тканина — нейрон і глія** (2026-12-17): [02 Нервова тканина — нейрон і глія.md](biology/anatomy/nervous/02%20Нервова%20тканина%20—%20нейрон%20і%20глія.md) — будова й типи нейронів, аксонний транспорт, глія, мієлін, регенерація.
- **Нервовий імпульс і синапс** (2026-12-17): [03 Нервовий імпульс і синапс.md](biology/anatomy/nervous/03%20Нервовий%20імпульс%20і%20синапс.md) — потенціал спокою й дії, проведення, синапси, медіатори й рецептори, пластичність.
- **Спинний мозок** (2026-12-17): [04 Спинний мозок.md](biology/anatomy/nervous/04%20Спинний%20мозок.md) — сегменти, сіра й біла речовина, рефлекси, кровопостачання, синдроми ураження.
- **Стовбур мозку** (2026-12-17): [05 Стовбур мозку.md](biology/anatomy/nervous/05%20Стовбур%20мозку.md) — довгастий мозок, міст, середній мозок, ядра черепних нервів, сітчаста формація, альтернувальні синдроми.
- **Мозочок** (2026-12-17): [06 Мозочок.md](biology/anatomy/nervous/06%20Мозочок.md) — частки й функціональні зони, кора й ядра, ніжки, нейронні кола, мозочкові синдроми.
- **Проміжний мозок і базальні ядра** (2026-12-17): [07 Проміжний мозок і базальні ядра.md](biology/anatomy/nervous/07%20Проміжний%20мозок%20і%20базальні%20ядра.md) — таламус, гіпоталамус, епіталамус, базальні ядра, прямий і непрямий шляхи, лімбічна система.
- **Кора великих півкуль** (2026-12-17): [08 Кора великих півкуль.md](biology/anatomy/nervous/08%20Кора%20великих%20півкуль.md) — частки, поля Бродмана, шари кори, мова, пам'ять, асиметрія, синдроми часток.
- **Оболонки, шлуночки і ліквор** (2026-12-17): [09 Оболонки, шлуночки і ліквор.md](biology/anatomy/nervous/09%20Оболонки,%20шлуночки%20і%20ліквор.md) — три оболонки, пазухи, шлуночки, утворення й відтік ліквору, бар'єри, гідроцефалія, менінгіт.
- **Кровопостачання мозку** (2026-12-17): [10 Кровопостачання мозку.md](biology/anatomy/nervous/10%20Кровопостачання%20мозку.md) — сонна й вертебро-базилярна системи, коло Віллізія, вени, ауторегуляція, інсульт.
- **Провідні шляхи** (2026-12-17): [11 Провідні шляхи.md](biology/anatomy/nervous/11%20Провідні%20шляхи.md) — висхідні й низхідні шляхи, перехрести, верхній і нижній мотонейрон, зоровий і зіничний шляхи.
- **Черепні нерви** (2026-12-17): [12 Черепні нерви.md](biology/anatomy/nervous/12%20Черепні%20нерви.md) — дванадцять пар: ядра, хід, отвори, гілки, рефлекси, ураження й обстеження.
- **Спинномозкові нерви і сплетення** (2026-12-17): [13 Спинномозкові нерви і сплетення.md](biology/anatomy/nervous/13%20Спинномозкові%20нерви%20і%20сплетення.md) — утворення й гілки нерва, шийне сплетення, міжреброві нерви, дерматоми, міотоми, корінцеві синдроми.
- **Плечове сплетення і нерви верхньої кінцівки** (2026-12-17): [14 Плечове сплетення і нерви верхньої кінцівки.md](biology/anatomy/nervous/14%20Плечове%20сплетення%20і%20нерви%20верхньої%20кінцівки.md) — корені, стовбури, пучки, п'ять кінцевих нервів, тунельні синдроми, ураження сплетення.
- **Поперекове і крижове сплетення** (2026-12-17): [15 Поперекове і крижове сплетення.md](biology/anatomy/nervous/15%20Поперекове%20і%20крижове%20сплетення.md) — стегновий, затульний, сідничний, гомілкові й статевий нерви, ішіас, звисання стопи.
- **Вегетативна нервова система** (2026-12-17): [16 Вегетативна нервова система.md](biology/anatomy/nervous/16%20Вегетативна%20нервова%20система.md) — симпатична, парасимпатична й ентеральна частини, медіатори, відбитий біль, синдром Горнера.
- **Неврологічне обстеження і синдроми** (2026-12-17): [17 Неврологічне обстеження і синдроми.md](biology/anatomy/nervous/17%20Неврологічне%20обстеження%20і%20синдроми.md) — логіка локалізації, GCS, рух, рефлекси, чутливість, хода, синдроми за рівнями, невідкладні стани.

### Серцево-судинна система

- **Статус:** повністю покрито (2026-12-19).
- **Де:** [biology/anatomy/organs/cardiovascular](biology/anatomy/organs/cardiovascular/Серцево-судинна%20система%20—%20зміст.md) — 21 нотаток і зміст. Номер у назві файлу — порядок вивчення. Загальний зміст систем: [Органи — зміст](biology/anatomy/organs/Органи%20—%20зміст.md).

- **Серцево-судинна система — огляд** (2026-12-19): [01 Серцево-судинна система — огляд.md](biology/anatomy/organs/cardiovascular/01%20Серцево-судинна%20система%20—%20огляд.md) — склад системи, два кола кровообігу, основні числа, типи судин (коротко), регуляція, розташування в тілі (орієнтири), клінічні поняття.
- **Серце — огляд і положення** (2026-12-19): [02 Серце — огляд і положення.md](biology/anatomy/organs/cardiovascular/heart/02%20Серце%20—%20огляд%20і%20положення.md) — розміри і маса, положення, частини серця, проекції на передню грудну стінку, проекція клапанів і точки вислуховування, серце і сусідні органи, відносини з хребтом і ребрами.
- **Серце — стінка і перикард** (2026-12-19): [03 Серце — стінка і перикард.md](biology/anatomy/organs/cardiovascular/heart/03%20Серце%20—%20стінка%20і%20перикард.md) — три шари стінки, ендокард, міокард (серцевий м'яз), епікард, перикард, артерії стінки і лімфа, регенерація і зміни з віком.
- **Серце — камери і клапани** (2026-12-19): [04 Серце — камери і клапани.md](biology/anatomy/organs/cardiovascular/heart/04%20Серце%20—%20камери%20і%20клапани.md) — схема руху крові, праве передсердя, правий шлуночок, ліве передсердя, лівий шлуночок, фіброзний скелет серця, міжшлуночкова перегородка.
- **Серце — коронарні судини** (2026-12-19): [05 Серце — коронарні судини.md](biology/anatomy/organs/cardiovascular/heart/05%20Серце%20—%20коронарні%20судини.md) — загальні відомості, ліва вінцева артерія (a. coronaria sinistra, ЛВА, LCA), права вінцева артерія (a. coronaria dextra, ПВА, RCA), типи кровопостачання (домінантність), колатералі, венозний відтік, лімфатичні судини і нерви.
- **Серце — провідна система** (2026-12-19): [06 Серце — провідна система.md](biology/anatomy/organs/cardiovascular/heart/06%20Серце%20—%20провідна%20система.md) — склад провідної системи, синусно-передсердний вузол, передсердно-шлуночковий вузол, пучок Гіса і ніжки, волокна Пуркіньє, швидкості проведення, послідовність збудження.
- **Серце — ЕКГ** (2026-12-19): [07 Серце — ЕКГ.md](biology/anatomy/organs/cardiovascular/heart/07%20Серце%20—%20ЕКГ.md) — принцип, відведення (12), елементи нормальної ЕКГ, правило аналізу ЕКГ (покроково), електрична вісь серця, ознаки хвороб, зв'язок із фазами потенціалу дії.
- **Серце — іннервація** (2026-12-19): [08 Серце — іннервація.md](biology/anatomy/organs/cardiovascular/heart/08%20Серце%20—%20іннервація.md) — парасимпатична іннервація, симпатична іннервація, серцеві сплетення, чутлива (аферентна) іннервація, рефлекси серцево-судинної системи, центральна регуляція, гуморальна регуляція.
- **Серце — серцевий цикл і гемодинаміка** (2026-12-19): [09 Серце — серцевий цикл і гемодинаміка.md](biology/anatomy/organs/cardiovascular/heart/09%20Серце%20—%20серцевий%20цикл%20і%20гемодинаміка.md) — тривалість фаз (при ЧСС 75/хв, цикл 0,8 с), фази серцевого циклу (шлуночки), об'єми, тиск у камерах (мм рт. ст.), тони серця, артеріальний тиск (АТ), пульс.
- **Серце — розвиток і вади** (2026-12-19): [10 Серце — розвиток і вади.md](biology/anatomy/organs/cardiovascular/heart/10%20Серце%20—%20розвиток%20і%20вади.md) — етапи розвитку, плацентарний кровообіг плода, вроджені вади серця (ВВС), пов'язані синдроми.
- **Серце — хвороби** (2026-12-19): [11 Серце — хвороби.md](biology/anatomy/organs/cardiovascular/heart/11%20Серце%20—%20хвороби.md) — головні групи хвороб, ішемічна хвороба серця (ІХС), серцева недостатність (СН), аритмії, клапанні вади, кардіоміопатії, запальні хвороби.
- **Судини — будова і типи** (2026-12-19): [12 Судини — будова і типи.md](biology/anatomy/organs/cardiovascular/vessels/12%20Судини%20—%20будова%20і%20типи.md) — три оболонки стінки, ендотелій, артерії, вени, капіляри, мікроциркуляторне русло, анастомози.
- **Мікроциркуляція і лімфатична система** (2026-12-19): [13 Мікроциркуляція і лімфатична система.md](biology/anatomy/organs/cardiovascular/vessels/13%20Мікроциркуляція%20і%20лімфатична%20система.md) — мікроциркуляторне русло, обмін через стінку капіляра, набряк, лімфатична система, лімфатичні судини, лімфатичні стовбури і протоки, лімфатичні вузли.
- **Легеневе коло кровообігу** (2026-12-19): [14 Легеневе коло кровообігу.md](biology/anatomy/organs/cardiovascular/vessels/14%20Легеневе%20коло%20кровообігу.md) — шлях крові, легеневий стовбур, легеневі артерії, легеневі капіляри, легеневі вени, гемодинаміка малого кола, бронхіальні артерії (живлення легень).
- **Аорта і її гілки** (2026-12-19): [15 Аорта і її гілки.md](biology/anatomy/organs/cardiovascular/vessels/15%20Аорта%20і%20її%20гілки.md) — загальні відомості, висхідна аорта, дуга аорти, грудна аорта, черевна аорта, проєкції на поверхню, клінічні стани.
- **Артерії голови і шиї** (2026-12-19): [16 Артерії голови і шиї.md](biology/anatomy/organs/cardiovascular/vessels/16%20Артерії%20голови%20і%20шиї.md) — загальна сонна артерія, зовнішня сонна артерія, внутрішня сонна артерія, підключична артерія, хребтова артерія і базилярна, анастомози голови і шиї, клінічні поняття.
- **Артерії верхньої кінцівки** (2026-12-19): [17 Артерії верхньої кінцівки.md](biology/anatomy/organs/cardiovascular/vessels/17%20Артерії%20верхньої%20кінцівки.md) — схема магістралі, пахвова артерія, плечова артерія, артерії передпліччя, артерії кисті: долонні дуги, ліктьова сітка, пульс і точки притискання.
- **Артерії нижньої кінцівки і таза** (2026-12-19): [18 Артерії нижньої кінцівки і таза.md](biology/anatomy/organs/cardiovascular/vessels/18%20Артерії%20нижньої%20кінцівки%20і%20таза.md) — схема магістралі, артерії таза, стегнова артерія, підколінна артерія, артерії гомілки, артерії стопи, колатералі нижньої кінцівки.
- **Вени — верхня порожниста система** (2026-12-19): [19 Вени — верхня порожниста система.md](biology/anatomy/organs/cardiovascular/vessels/19%20Вени%20—%20верхня%20порожниста%20система.md) — верхня порожниста вена (v. cava superior, ВПВ), плечоголовні вени, внутрішня яремна вена, зовнішня і передня яремні вени, підключична вена, вени голови і обличчя, вени верхньої кінцівки.
- **Вени — нижня порожниста і ворітна системи** (2026-12-19): [20 Вени — нижня порожниста і ворітна системи.md](biology/anatomy/organs/cardiovascular/vessels/20%20Вени%20—%20нижня%20порожниста%20і%20ворітна%20системи.md) — нижня порожниста вена (v. cava inferior, НПВ), загальна клубова вена, вени нижньої кінцівки, вени живота і таза, ворітна система, портокавальні анастомози, кава-кавальні анастомози.
- **Хвороби судин** (2026-12-19): [21 Хвороби судин.md](biology/anatomy/organs/cardiovascular/vessels/21%20Хвороби%20судин.md) — атеросклероз, артеріальна гіпертензія, аневризми, хвороби артерій кінцівок, васкуліти, венозні хвороби, шок.

### Кров і імунна система

- **Статус:** повністю покрито (2026-12-19).
- **Де:** [biology/anatomy/organs/blood-immune](biology/anatomy/organs/blood-immune/Кров%20і%20імунна%20система%20—%20зміст.md) — 14 нотаток і зміст. Номер у назві файлу — порядок вивчення. Загальний зміст систем: [Органи — зміст](biology/anatomy/organs/Органи%20—%20зміст.md).

- **Кров і імунна система — огляд** (2026-12-19): [01 Кров і імунна система — огляд.md](biology/anatomy/organs/blood-immune/01%20Кров%20і%20імунна%20система%20—%20огляд.md) — складові, функції крові, кількісні показники, зв'язок з іншими системами, нормальні показники загального аналізу крові, рівні захисту організму.
- **Кров — склад і плазма** (2026-12-19): [02 Кров — склад і плазма.md](biology/anatomy/organs/blood-immune/blood/02%20Кров%20—%20склад%20і%20плазма.md) — склад плазми, білки плазми, фізико-хімічні властивості, формені елементи (коротко), кровозамінники, електроліти і метаболіти плазми, кислотно-основний стан.
- **Еритроцити і гемоглобін** (2026-12-19): [03 Еритроцити і гемоглобін.md](biology/anatomy/organs/blood-immune/blood/03%20Еритроцити%20і%20гемоглобін.md) — будова еритроцита, гемоглобін (Hb), показники, утворення: еритропоез, руйнування, хвороби еритроцитів, діагностика анемій.
- **Лейкоцити** (2026-12-19): [04 Лейкоцити.md](biology/anatomy/organs/blood-immune/blood/04%20Лейкоцити.md) — загальні відомості, класифікація, нейтрофіли, еозинофіли і базофіли, моноцити і макрофаги, лімфоцити, хвороби.
- **Тромбоцити і гемостаз** (2026-12-19): [05 Тромбоцити і гемостаз.md](biology/anatomy/organs/blood-immune/blood/05%20Тромбоцити%20і%20гемостаз.md) — тромбоцити, етапи гемостазу, антикоагулянтні механізми, тести, хвороби, номенклатура факторів, тромбоцитарний чи коагуляційний тип кровотечі.
- **Групи крові і переливання** (2026-12-19): [06 Групи крові і переливання.md](biology/anatomy/organs/blood-immune/blood/06%20Групи%20крові%20і%20переливання.md) — система AB0, резус-система, інші системи, переливання крові, сумісність плазми, зберігання компонентів.
- **Кровотворення** (2026-12-19): [07 Кровотворення.md](biology/anatomy/organs/blood-immune/blood/07%20Кровотворення.md) — місця кровотворення за віком, ієрархія клітин, мікросередовище (ніша), регуляція (цитокіни і гормони), тривалість життя і оновлення, трансплантація стовбурових клітин, пункція і аналіз мозку.
- **Вроджений імунітет** (2026-12-19): [08 Вроджений імунітет.md](biology/anatomy/organs/blood-immune/immune/08%20Вроджений%20імунітет.md) — бар'єри, розпізнавання патогенів, клітини, запалення, система комплементу, інтерферони і цитокіни, хвороби.
- **Адаптивний імунітет** (2026-12-19): [09 Адаптивний імунітет.md](biology/anatomy/organs/blood-immune/immune/09%20Адаптивний%20імунітет.md) — антиген і епітоп, MHC (HLA) — молекули презентації, Т-лімфоцити (клітинний імунітет), В-лімфоцити (гуморальний імунітет), первинна і вторинна відповідь, види набутого імунітету, толерантність.
- **Антитіла, гіперчутливість і імунодефіцити** (2026-12-19): [10 Антитіла, гіперчутливість і імунодефіцити.md](biology/anatomy/organs/blood-immune/immune/10%20Антитіла,%20гіперчутливість%20і%20імунодефіцити.md) — будова імуноглобуліна, класи, функції антитіл, гіперчутливість (Джелл і Кумбс), аутоімунні хвороби, імунодефіцити, вакцини.
- **Кістковий мозок і тимус** (2026-12-19): [11 Кістковий мозок і тимус.md](biology/anatomy/organs/blood-immune/lymphoid/11%20Кістковий%20мозок%20і%20тимус.md) — стадії розвитку тимоцитів.
- **Селезінка** (2026-12-19): [12 Селезінка.md](biology/anatomy/organs/blood-immune/lymphoid/12%20Селезінка.md) — положення і зв'язки, судини і нерви, гістологія, функції, хвороби і стани, причини спленомегалії.
- **Лімфатичні вузли і мигдалики** (2026-12-19): [13 Лімфатичні вузли і мигдалики.md](biology/anatomy/organs/blood-immune/lymphoid/13%20Лімфатичні%20вузли%20і%20мигдалики.md) — лімфатичний вузол, основні групи вузлів, лімфатичне глоткове кільце Вальдейєра–Пирогова, MALT (слизова лімфоїдна тканина), хвороби лімфовузлів, рециркуляція лімфоцитів.
- **Хвороби крові і імунітету** (2026-12-19): [14 Хвороби крові і імунітету.md](biology/anatomy/organs/blood-immune/14%20Хвороби%20крові%20і%20імунітету.md) — анемії, поліцитемія і хвороби кісткового мозку, лейкози і лімфоми, порушення гемостазу, імунологічні хвороби, інфекції крові і сепсис, лабораторна діагностика (мінімум).

### Дихальна система

- **Статус:** повністю покрито (2026-12-19).
- **Де:** [biology/anatomy/organs/respiratory](biology/anatomy/organs/respiratory/Дихальна%20система%20—%20зміст.md) — 15 нотаток і зміст. Номер у назві файлу — порядок вивчення. Загальний зміст систем: [Органи — зміст](biology/anatomy/organs/Органи%20—%20зміст.md).

- **Дихальна система — огляд** (2026-12-19): [01 Дихальна система — огляд.md](biology/anatomy/organs/respiratory/01%20Дихальна%20система%20—%20огляд.md) — функції, склад: дихальні шляхи і дихальний відділ, шлях повітря, основні числа, основні органи і їхні нерви, розвиток (коротко), захисні механізми.
- **Ніс — порожнина носа** (2026-12-19): [02 Ніс — порожнина носа.md](biology/anatomy/organs/respiratory/nose/02%20Ніс%20—%20порожнина%20носа.md) — зовнішній ніс, порожнина носа, ділянки слизової оболонки, нюхова ділянка і нюх, кровопостачання, лімфатичний відтік і іннервація, функції носа.
- **Навколоносові пазухи** (2026-12-19): [03 Навколоносові пазухи.md](biology/anatomy/organs/respiratory/nose/03%20Навколоносові%20пазухи.md) — загальні відомості, верхньощелепна пазуха (sinus maxillaris, гайморова), лобова пазуха, решітчасті комірки, клиноподібна пазуха, слизова оболонка пазух, кровопостачання, іннервація, лімфа.
- **Гортань — хрящі, зв'язки і порожнина** (2026-12-19): [04 Гортань — хрящі, зв'язки і порожнина.md](biology/anatomy/organs/respiratory/larynx/04%20Гортань%20—%20хрящі,%20зв'язки%20і%20порожнина.md) — положення і відношення, хрящі гортані, суглоби, зв'язки і мембрани, порожнина гортані, слизова оболонка, кровопостачання, лімфа й іннервація.
- **Гортань — м'язи, голос і хвороби** (2026-12-19): [05 Гортань — м'язи, голос і хвороби.md](biology/anatomy/organs/respiratory/larynx/05%20Гортань%20—%20м'язи,%20голос%20і%20хвороби.md) — внутрішні м'язи гортані, положення голосових складок, голосоутворення (фонація), захисні функції гортані, хвороби гортані, дослідження гортані, невідкладна обструкція верхніх дихальних шляхів.
- **Трахея і головні бронхи** (2026-12-19): [06 Трахея і головні бронхи.md](biology/anatomy/organs/respiratory/trachea-bronchi/06%20Трахея%20і%20головні%20бронхи.md) — трахея, біфуркація і кіль, топографія трахеї, кровопостачання, нерви, лімфа, головні бронхи, рентген і КТ, хвороби трахеї.
- **Бронхіальне дерево** (2026-12-19): [07 Бронхіальне дерево.md](biology/anatomy/organs/respiratory/trachea-bronchi/07%20Бронхіальне%20дерево.md) — генерації (поділи), зміни стінки за рівнями, гладка мускулатура і тонус, кровопостачання і лімфа, бронхолегеневий сегмент, мертвий простір, бронхоскопія.
- **Легені — будова і частки** (2026-12-19): [08 Легені — будова і частки.md](biology/anatomy/organs/respiratory/lungs/08%20Легені%20—%20будова%20і%20частки.md) — загальна характеристика, поверхні, краї, верхівка, частки і щілини, проекція на грудну клітку (межі легень), відношення до сусідніх органів (відбитки), корінь легені: топографія, мікроскопічна будова (коротко).
- **Легені — бронхолегеневі сегменти** (2026-12-19): [09 Легені — бронхолегеневі сегменти.md](biology/anatomy/organs/respiratory/lungs/09%20Легені%20—%20бронхолегеневі%20сегменти.md) — принципи, права легеня (10 сегментів), ліва легеня (8–10 сегментів), часткові бронхи і сегментарні, положення при аспірації (де застряє), проекції на грудній клітці, клінічне значення сегментів.
- **Легені — альвеоли і кровопостачання** (2026-12-19): [10 Легені — альвеоли і кровопостачання.md](biology/anatomy/organs/respiratory/lungs/10%20Легені%20—%20альвеоли%20і%20кровопостачання.md) — альвеоли, клітини альвеоли, аерогематичний (гемато-альвеолярний) бар'єр, сурфактант, колатеральна вентиляція, кровопостачання легень, лімфатична система легень.
- **Плевра і середостіння** (2026-12-19): [11 Плевра і середостіння.md](biology/anatomy/organs/respiratory/pleura/11%20Плевра%20і%20середостіння.md) — плевра, плевральні синуси, плевральна пункція (торакоцентез), хвороби плеври, середостіння, діафрагма і плевра, транссудат чи ексудат.
- **Дихання — механіка і об'єми** (2026-12-19): [12 Дихання — механіка і об'єми.md](biology/anatomy/organs/respiratory/breathing/12%20Дихання%20—%20механіка%20і%20об'єми.md) — М'язи дихання, тиски в дихальній системі, еластичні властивості, легеневі об'єми й ємності, вентиляція, спірометрія і функціональні тести, робота дихання.
- **Дихання — газообмін і транспорт газів** (2026-12-19): [13 Дихання — газообмін і транспорт газів.md](biology/anatomy/organs/respiratory/breathing/13%20Дихання%20—%20газообмін%20і%20транспорт%20газів.md) — склад повітря, парціальні тиски в системі (мм рт. ст.), дифузія газів, вентиляційно-перфузійне відношення (V/Q), транспорт кисню, транспорт CO₂, кислотно-лужна рівновага.
- **Дихання — регуляція** (2026-12-19): [14 Дихання — регуляція.md](biology/anatomy/organs/respiratory/breathing/14%20Дихання%20—%20регуляція.md) — дихальний центр, хеморецептори, рецептори легень і дихальних шляхів, рецептори м'язів і суглобів, вищі центри, регуляція при навантаженні, висота й адаптація.
- **Хвороби дихальної системи** (2026-12-19): [15 Хвороби дихальної системи.md](biology/anatomy/organs/respiratory/15%20Хвороби%20дихальної%20системи.md) — симптоми й огляд, запальні захворювання верхніх шляхів, пневмонія (запалення легень), обструктивні хвороби, рестриктивні хвороби, судинні та інші, туберкульоз.

### Травна система

- **Статус:** повністю покрито (2026-12-19).
- **Де:** [biology/anatomy/organs/digestive](biology/anatomy/organs/digestive/Травна%20система%20—%20зміст.md) — 19 нотаток і зміст. Номер у назві файлу — порядок вивчення. Загальний зміст систем: [Органи — зміст](biology/anatomy/organs/Органи%20—%20зміст.md).

- **Травна система — огляд** (2026-12-19): [01 Травна система — огляд.md](biology/anatomy/organs/digestive/01%20Травна%20система%20—%20огляд.md) — функції, склад, шари стінки травного каналу, шлях їжі й час, кровопостачання (загальне), іннервація, розвиток.
- **Ротова порожнина і язик** (2026-12-19): [02 Ротова порожнина і язик.md](biology/anatomy/organs/digestive/oral/02%20Ротова%20порожнина%20і%20язик.md) — межі і відділи, губи і щоки, піднебіння, діафрагма рота і дно, язик, слизова оболонка ротової порожнини, функції.
- **Зуби** (2026-12-19): [03 Зуби.md](biology/anatomy/organs/digestive/oral/03%20Зуби.md) — кількість і формули, прорізування, будова зуба, зубний (периодонтальний) апарат — пародонт, типи зубів і функції, прикус (оклюзія), кровопостачання і іннервація.
- **Слинні залози** (2026-12-19): [04 Слинні залози.md](biology/anatomy/organs/digestive/oral/04%20Слинні%20залози.md) — великі слинні залози, привушна залоза, піднижньощелепна залоза, під'язикова залоза, гістологія залозистих клітин, слина, регуляція слиновиділення.
- **Глотка і ковтання** (2026-12-19): [05 Глотка і ковтання.md](biology/anatomy/organs/digestive/pharynx-esophagus/05%20Глотка%20і%20ковтання.md) — положення, відділи глотки, стінка глотки, простори глотки, кровопостачання, іннервація, лімфа, ковтання, хвороби глотки.
- **Стравохід** (2026-12-19): [06 Стравохід.md](biology/anatomy/organs/digestive/pharynx-esophagus/06%20Стравохід.md) — положення і розміри, три анатомічні звуження, стінка, сфінктери, моторика, кровопостачання, іннервація і лімфа.
- **Очеревина** (2026-12-19): [07 Очеревина.md](biology/anatomy/organs/digestive/peritoneum/07%20Очеревина.md) — листки, положення органів відносно очеревини, складки очеревини: брижі, зв'язки, сальники, верхній і нижній поверх, сумки (простори) очеревинної порожнини, іннервація, кровопостачання, функції, хвороби очеревини.
- **Шлунок — будова** (2026-12-19): [08 Шлунок — будова.md](biology/anatomy/organs/digestive/stomach/08%20Шлунок%20—%20будова.md) — положення і розміри, частини, відношення (топографія), стінка шлунка (4 оболонки), залози шлунка і їх клітини, сфінктери, кровопостачання.
- **Шлунок — секреція і моторика** (2026-12-19): [09 Шлунок — секреція і моторика.md](biology/anatomy/organs/digestive/stomach/09%20Шлунок%20—%20секреція%20і%20моторика.md) — шлунковий сік, фази шлункової секреції, перетравлення в шлунку, моторика шлунка, блювання, діагностика функції, патології.
- **Тонка кишка — будова** (2026-12-19): [10 Тонка кишка — будова.md](biology/anatomy/organs/digestive/small-intestine/10%20Тонка%20кишка%20—%20будова.md) — частини, дванадцятипала кишка, стінка тонкої кишки, брижа тонкої кишки, кровопостачання, іннервація, розвиток.
- **Тонка кишка — травлення і всмоктування** (2026-12-19): [11 Тонка кишка — травлення і всмоктування.md](biology/anatomy/organs/digestive/small-intestine/11%20Тонка%20кишка%20—%20травлення%20і%20всмоктування.md) — види травлення, секрети, що діють, перетравлення вуглеводів, перетравлення білків, перетравлення і всмоктування жирів, нуклеїнові кислоти, всмоктування води й електролітів.
- **Товста кишка** (2026-12-19): [12 Товста кишка.md](biology/anatomy/organs/digestive/large-intestine/12%20Товста%20кишка.md) — частини, ознаки товстої кишки (відмінності від тонкої), сліпа кишка і ілеоцекальний кут, ободова кишка, стінка, кровопостачання, іннервація.
- **Пряма кишка і анальний канал** (2026-12-19): [13 Пряма кишка і анальний канал.md](biology/anatomy/organs/digestive/large-intestine/13%20Пряма%20кишка%20і%20анальний%20канал.md) — пряма кишка, стінка прямої кишки, анальний канал, кровопостачання, лімфатичний відтік, іннервація, дефекація.
- **Печінка — будова** (2026-12-19): [14 Печінка — будова.md](biology/anatomy/organs/digestive/liver/14%20Печінка%20—%20будова.md) — положення і розміри, поверхні і краї, частки (анатомічні), сегментарна будова (за Куїно), зв'язки і очеревина, гістологія: печінкова часточка, кровопостачання.
- **Печінка — функції** (2026-12-19): [15 Печінка — функції.md](biology/anatomy/organs/digestive/liver/15%20Печінка%20—%20функції.md) — огляд функцій, метаболізм вуглеводів, метаболізм жирів, метаболізм білків, білірубін і жовтяниця, жовч, детоксикація і біотрансформація.
- **Жовчний міхур і жовчні шляхи** (2026-12-19): [16 Жовчний міхур і жовчні шляхи.md](biology/anatomy/organs/digestive/liver/16%20Жовчний%20міхур%20і%20жовчні%20шляхи.md) — внутрішньопечінкові шляхи, позапечінкові шляхи, жовчний міхур, функції жовчного міхура, хвороби, діагностика, лабораторна картина обструкції.
- **Підшлункова залоза** (2026-12-19): [17 Підшлункова залоза.md](biology/anatomy/organs/digestive/pancreas/17%20Підшлункова%20залоза.md) — положення і розміри, протоки, мікроскопічна будова, панкреатичний сік, регуляція секреції, ендокринна функція (регуляція глюкози), кровопостачання.
- **Регуляція травлення** (2026-12-19): [18 Регуляція травлення.md](biology/anatomy/organs/digestive/18%20Регуляція%20травлення.md) — нервова регуляція, гормони шлунково-кишкового тракту, фази травлення, регуляція апетиту (коротко), мікробіом і вісь «кишка — мозок», клінічні поняття, фармакологічні мішені регуляції.
- **Хвороби травної системи** (2026-12-19): [19 Хвороби травної системи.md](biology/anatomy/organs/digestive/19%20Хвороби%20травної%20системи.md) — симптоми, невідкладна хірургічна патологія («гострий живіт»), захворювання ротової порожнини, слинних залоз, глотки, хвороби стравоходу, хвороби шлунка і дванадцятипалої кишки, хвороби тонкої кишки, хвороби товстої та прямої кишки.

### Сечова система

- **Статус:** повністю покрито (2026-12-19).
- **Де:** [biology/anatomy/organs/urinary](biology/anatomy/organs/urinary/Сечова%20система%20—%20зміст.md) — 9 нотаток і зміст. Номер у назві файлу — порядок вивчення. Загальний зміст систем: [Органи — зміст](biology/anatomy/organs/Органи%20—%20зміст.md).

- **Сечова система — огляд** (2026-12-19): [01 Сечова система — огляд.md](biology/anatomy/organs/urinary/01%20Сечова%20система%20—%20огляд.md) — склад системи, функції нирок, основні числа, склад сечі, розвиток, кровопостачання і іннервація (загальне), топографія і проєкції (стисло).
- **Нирка — будова і положення** (2026-12-19): [02 Нирка — будова і положення.md](biology/anatomy/organs/urinary/kidney/02%20Нирка%20—%20будова%20і%20положення.md) — положення, зовнішня будова, оболонки нирки (від нирки назовні), відношення нирок (топографія), будова на розрізі, стінка порожнин, сегменти нирки.
- **Нефрон і судини нирки** (2026-12-19): [03 Нефрон і судини нирки.md](biology/anatomy/organs/urinary/kidney/03%20Нефрон%20і%20судини%20нирки.md) — типи нефронів, будова нефрона, ниркове тільце, канальці, юкстагломерулярний апарат (ЮГА), кровопостачання нирки, мозкова речовина: протиточний механізм (коротко).
- **Нирка — утворення сечі** (2026-12-19): [04 Нирка — утворення сечі.md](biology/anatomy/organs/urinary/kidney/04%20Нирка%20—%20утворення%20сечі.md) — клубочкова фільтрація, канальцева реабсорбція, канальцева секреція, концентрація і розведення сечі, сеча: формування і склад, діуретики (коротка таблиця), клінічні поняття.
- **Нирка — регуляція гомеостазу** (2026-12-19): [05 Нирка — регуляція гомеостазу.md](biology/anatomy/organs/urinary/kidney/05%20Нирка%20—%20регуляція%20гомеостазу.md) — рідинні простори тіла, регуляція водного балансу (осмолярності), регуляція Na⁺ і ОЦК (об'єму), регуляція K⁺, регуляція Ca²⁺, фосфату, вітаміну D, кислотно-лужна рівновага, ендокринна функція нирки.
- **Сечовід** (2026-12-19): [06 Сечовід.md](biology/anatomy/organs/urinary/ureter-bladder/06%20Сечовід.md) — розміри, відділи (частини), три звуження (місця застрягання каменів), стінка, кровопостачання, іннервація, розвиток і вади.
- **Сечовий міхур** (2026-12-19): [07 Сечовий міхур.md](biology/anatomy/organs/urinary/ureter-bladder/07%20Сечовий%20міхур.md) — положення, частини, внутрішня поверхня, стінка, відношення до очеревини і сусідніх органів, кровопостачання і лімфа, іннервація і контроль сечовипускання.
- **Сечівник і сечовипускання** (2026-12-19): [08 Сечівник і сечовипускання.md](biology/anatomy/organs/urinary/ureter-bladder/08%20Сечівник%20і%20сечовипускання.md) — чоловічий сечівник, жіночий сечівник, сфінктери сечівника, сечовипускання (мікція), порушення сечовипускання (за рівнем ураження), хвороби сечівника, катетеризація.
- **Хвороби сечової системи** (2026-12-19): [09 Хвороби сечової системи.md](biology/anatomy/organs/urinary/09%20Хвороби%20сечової%20системи.md) — симптоми й синдроми, захворювання клубочків (гломерулопатії), тубулоінтерстиціальні хвороби, інфекції сечових шляхів (ІСШ), сечокам'яна хвороба (уролітіаз), обструктивна уропатія, гостре ураження нирок (ГУН, гостра ниркова недостатність).

### Ендокринна система

- **Статус:** повністю покрито (2026-12-19).
- **Де:** [biology/anatomy/organs/endocrine](biology/anatomy/organs/endocrine/Ендокринна%20система%20—%20зміст.md) — 10 нотаток і зміст. Номер у назві файлу — порядок вивчення. Загальний зміст систем: [Органи — зміст](biology/anatomy/organs/Органи%20—%20зміст.md).

- **Ендокринна система — огляд** (2026-12-19): [01 Ендокринна система — огляд.md](biology/anatomy/organs/endocrine/01%20Ендокринна%20система%20—%20огляд.md) — склад системи, види міжклітинної сигналізації, класифікація гормонів за хімією, механізми дії гормонів, регуляція секреції, гіпоталамо-гіпофізарна система (стисло), рецептори і чутливість.
- **Гіпоталамус і гіпофіз** (2026-12-19): [02 Гіпоталамус і гіпофіз.md](biology/anatomy/organs/endocrine/hypothalamus-pituitary/02%20Гіпоталамус%20і%20гіпофіз.md) — гіпоталамус (коротко про будову), гіпофіз, частини гіпофіза, передній гіпофіз (аденогіпофіз), задній гіпофіз (нейрогіпофіз), іннервація і регуляція, хвороби гіпофіза (коротко).
- **Гормони гіпофіза — осі і хвороби** (2026-12-19): [03 Гормони гіпофіза — осі і хвороби.md](biology/anatomy/organs/endocrine/hypothalamus-pituitary/03%20Гормони%20гіпофіза%20—%20осі%20і%20хвороби.md) — П'ять основних осей, гормон росту (СТГ, соматотропін, GH), пролактин (ПРЛ), АКТГ і ПОМК, ТТГ, ФСГ і ЛГ, гіпопітуїтаризм (недостатність передньої частки).
- **Щитоподібна залоза** (2026-12-19): [04 Щитоподібна залоза.md](biology/anatomy/organs/endocrine/thyroid-parathyroid/04%20Щитоподібна%20залоза.md) — положення і розміри, мікроскопічна будова, синтез тиреоїдних гормонів, регуляція, дії тиреоїдних гормонів, кальцитонін, хвороби щитоподібної залози.
- **Паращитоподібні залози і кальцієвий обмін** (2026-12-19): [05 Паращитоподібні залози і кальцієвий обмін.md](biology/anatomy/organs/endocrine/thyroid-parathyroid/05%20Паращитоподібні%20залози%20і%20кальцієвий%20обмін.md) — паращитоподібні залози, паратгормон (ПТГ), вітамін D (кальцитріол), кальцитонін (з щитоподібної), баланс кальцію, гіперкальціємія, гіпокальціємія.
- **Надниркові залози** (2026-12-19): [06 Надниркові залози.md](biology/anatomy/organs/endocrine/adrenal/06%20Надниркові%20залози.md) — положення і розміри, кровопостачання (особливості), розвиток, будова на розрізі, синтез стероїдних гормонів (коротко), синтез катехоламінів, кровотік і ризики.
- **Гормони надниркових і їхні хвороби** (2026-12-19): [07 Гормони надниркових і їхні хвороби.md](biology/anatomy/organs/endocrine/adrenal/07%20Гормони%20надниркових%20і%20їхні%20хвороби.md) — кортизол (глюкокортикоїд), альдостерон (мінералокортикоїд), надниркові андрогени, катехоламіни мозкової речовини, хвороби кори надниркових, хвороби мозкової речовини, інциденталома надниркової залози.
- **Інсулін, глюкагон і цукровий діабет** (2026-12-19): [08 Інсулін, глюкагон і цукровий діабет.md](biology/anatomy/organs/endocrine/pancreas-endocrine/08%20Інсулін,%20глюкагон%20і%20цукровий%20діабет.md) — острівці Лангерганса (нагадування), інсулін, глюкагон, регуляція глюкози в крові (гомеостаз), цукровий діабет (ЦД), ознаки діабету, гострі ускладнення.
- **Епіфіз, тимус та інші ендокринні тканини** (2026-12-19): [09 Епіфіз, тимус та інші ендокринні тканини.md](biology/anatomy/organs/endocrine/other/09%20Епіфіз,%20тимус%20та%20інші%20ендокринні%20тканини.md) — епіфіз (шишкоподібне тіло, glandula pinealis), тимус (вилочкова залоза, thymus), жирова тканина, серце — ANP, BNP, нирки, шлунково-кишковий тракт, печінка.
- **Хвороби ендокринної системи** (2026-12-19): [10 Хвороби ендокринної системи.md](biology/anatomy/organs/endocrine/10%20Хвороби%20ендокринної%20системи.md) — принцип діагностики: «що → де → чому», симптоми за системами → залоза, хвороби по залозах (зведення), невідкладні ендокринні стани, скринінг і профілактика, ятрогенні ендокринні розлади, вторинна (ендокринна) гіпертензія — що шукати.

### Статева система

- **Статус:** повністю покрито (2026-12-19).
- **Де:** [biology/anatomy/organs/reproductive](biology/anatomy/organs/reproductive/Статева%20система%20—%20зміст.md) — 14 нотаток і зміст. Номер у назві файлу — порядок вивчення. Загальний зміст систем: [Органи — зміст](biology/anatomy/organs/Органи%20—%20зміст.md).

- **Статева система — огляд** (2026-12-19): [01 Статева система — огляд.md](biology/anatomy/organs/reproductive/01%20Статева%20система%20—%20огляд.md) — склад системи, функції, регуляція: вісь «гіпоталамус — гіпофіз — гонади», розвиток статевої системи, статеве дозрівання (пубертат), вторинні статеві ознаки, кровопостачання, іннервація (загальне).
- **Яєчко і придаток яєчка** (2026-12-19): [02 Яєчко і придаток яєчка.md](biology/anatomy/organs/reproductive/male/02%20Яєчко%20і%20придаток%20яєчка.md) — яєчко, придаток яєчка, сім'яний канатик, опускання яєчка, температурна регуляція, кровопостачання, іннервація, лімфа, хвороби яєчка і придатка.
- **Чоловічі статеві шляхи і додаткові залози** (2026-12-19): [03 Чоловічі статеві шляхи і додаткові залози.md](biology/anatomy/organs/reproductive/male/03%20Чоловічі%20статеві%20шляхи%20і%20додаткові%20залози.md) — сім'явивідна протока, сім'явикидна протока, сім'яні міхурці, передміхурова залоза (простата, prostata), бульбоуретральні залози (Купера, glandulae bulbourethrales), уретра як статевий шлях, сперма (еякулят).
- **Статевий член і мошонка** (2026-12-19): [04 Статевий член і мошонка.md](biology/anatomy/organs/reproductive/male/04%20Статевий%20член%20і%20мошонка.md) — статевий член, ерекція (механізм), кровопостачання, іннервація, мошонка, крайня плоть і обрізання (циркумцизія), вроджені вади.
- **Сперматогенез і чоловічі гормони** (2026-12-19): [05 Сперматогенез і чоловічі гормони.md](biology/anatomy/organs/reproductive/male/05%20Сперматогенез%20і%20чоловічі%20гормони.md) — сперматогенез, сперматозоїд, гормональна регуляція, тестостерон, чоловіче безпліддя, гормональні профілі при чоловічому безплідді.
- **Яєчник** (2026-12-19): [06 Яєчник.md](biology/anatomy/organs/reproductive/female/06%20Яєчник.md) — положення і розміри, зв'язки яєчника, будова, фолікули і оогенез, гормони яєчника, кровопостачання, лімфа, іннервація, хвороби яєчника.
- **Матка і маткові труби** (2026-12-19): [07 Матка і маткові труби.md](biology/anatomy/organs/reproductive/female/07%20Матка%20і%20маткові%20труби.md) — матка, шийка матки, зв'язки матки (підтримка), відношення до органів і очеревини, маткові труби, кровопостачання, розвиток.
- **Піхва і зовнішні жіночі статеві органи** (2026-12-19): [08 Піхва і зовнішні жіночі статеві органи.md](biology/anatomy/organs/reproductive/female/08%20Піхва%20і%20зовнішні%20жіночі%20статеві%20органи.md) — піхва, зовнішні статеві органи — вульва, промежина, тазове дно і утримання органів, менопауза і зміни, розвиток, хвороби піхви і вульви.
- **Менструальний цикл і жіночі гормони** (2026-12-19): [09 Менструальний цикл і жіночі гормони.md](biology/anatomy/organs/reproductive/female/09%20Менструальний%20цикл%20і%20жіночі%20гормони.md) — основні показники, дві паралельні сторони циклу, гормони осі і їхні функції, фази циклу (28-денний), регуляція (зворотні зв'язки), дії естрогенів і прогестерону, порушення циклу.
- **Молочна залоза** (2026-12-19): [10 Молочна залоза.md](biology/anatomy/organs/reproductive/female/10%20Молочна%20залоза.md) — положення, будова, кровопостачання, лімфа, нерви, розвиток, гормональна регуляція, молоко, хвороби молочної залози.
- **Запліднення і вагітність** (2026-12-19): [11 Запліднення і вагітність.md](biology/anatomy/organs/reproductive/pregnancy/11%20Запліднення%20і%20вагітність.md) — запліднення, ранній розвиток (1-й тиждень), імплантація, ембріональний розвиток, плід, плацента, фізіологічні зміни організму вагітної.
- **Пологи і післяпологовий період** (2026-12-19): [12 Пологи і післяпологовий період.md](biology/anatomy/organs/reproductive/pregnancy/12%20Пологи%20і%20післяпологовий%20період.md) — пологовий канал, початок пологів, періоди пологів, передлежання і положення плода, патологічні пологи, післяпологовий період, ускладнення післяпологового періоду.
- **Статева відповідь і контрацепція** (2026-12-19): [13 Статева відповідь і контрацепція.md](biology/anatomy/organs/reproductive/13%20Статева%20відповідь%20і%20контрацепція.md) — нервова регуляція статевої відповіді, цикл статевої відповіді (за Мастерсом і Джонсон), порушення статевої функції, контрацепція, переривання вагітності (аборт), безпліддя, профілактика ІПСШ.
- **Хвороби статевої системи** (2026-12-19): [14 Хвороби статевої системи.md](biology/anatomy/organs/reproductive/14%20Хвороби%20статевої%20системи.md) — симптоми й орієнтири, хвороби чоловічих статевих органів, хвороби жіночих статевих органів, рак жіночих статевих органів, інфекції, що передаються статевим шляхом (ІПСШ), порушення розвитку статі і хромосомні, дослідження.

### Покривна система (шкіра)

- **Статус:** повністю покрито (2026-12-19).
- **Де:** [biology/anatomy/organs/integumentary](biology/anatomy/organs/integumentary/Покривна%20система%20—%20зміст.md) — 7 нотаток і зміст. Номер у назві файлу — порядок вивчення. Загальний зміст систем: [Органи — зміст](biology/anatomy/organs/Органи%20—%20зміст.md).

- **Шкіра — огляд** (2026-12-19): [01 Шкіра — огляд.md](biology/anatomy/organs/integumentary/01%20Шкіра%20—%20огляд.md) — загальні відомості, функції, три шари, типи шкіри, колір шкіри, топографія і складки, кровопостачання шкіри (коротко).
- **Шкіра — епідерміс** (2026-12-19): [02 Шкіра — епідерміс.md](biology/anatomy/organs/integumentary/skin/02%20Шкіра%20—%20епідерміс.md) — шари епідермісу (від глибини до поверхні), кератиноцити (~90% клітин епідермісу), інші клітини епідермісу, базальна мембрана і дермо-епідермальне з'єднання, особливості епідермісу, вітамін D у шкірі, вплив ультрафіолету (УФ).
- **Шкіра — дерма і гіподерма** (2026-12-19): [03 Шкіра — дерма і гіподерма.md](biology/anatomy/organs/integumentary/skin/03%20Шкіра%20—%20дерма%20і%20гіподерма.md) — дерма, судини шкіри, нерви і рецептори шкіри, гіподерма (підшкірна клітковина, tela subcutanea), зв'язки і фіксація шкіри, лімфатична система шкіри, клінічні поняття.
- **Шкіра — захист, терморегуляція і загоєння** (2026-12-19): [04 Шкіра — захист, терморегуляція і загоєння.md](biology/anatomy/organs/integumentary/skin/04%20Шкіра%20—%20захист,%20терморегуляція%20і%20загоєння.md) — захисна (бар'єрна) функція, терморегуляція, вода і виділення, шкіра і вітамін D, загоєння ран, опіки, пролежні.
- **Шкірні залози** (2026-12-19): [05 Шкірні залози.md](biology/anatomy/organs/integumentary/appendages/05%20Шкірні%20залози.md) — потові залози, сальні залози, інші залози, розвиток, регуляція, диференціальна діагностика гіпергідрозу.
- **Волосся і нігті** (2026-12-19): [06 Волосся і нігті.md](biology/anatomy/organs/integumentary/appendages/06%20Волосся%20і%20нігті.md) — волосся, нігті, розвиток, типи алопеції — порівняння.
- **Хвороби шкіри** (2026-12-19): [07 Хвороби шкіри.md](biology/anatomy/organs/integumentary/07%20Хвороби%20шкіри.md) — первинні елементи висипу, інфекції шкіри, запальні (імунні) хвороби, пухлини шкіри, судинні ураження шкіри, генетичні хвороби шкіри (коротко), невідкладні шкірні стани.

### Органи чуття

- **Статус:** повністю покрито (2026-12-19).
- **Де:** [biology/anatomy/organs/sensory](biology/anatomy/organs/sensory/Органи%20чуття%20—%20зміст.md) — 11 нотаток і зміст. Номер у назві файлу — порядок вивчення. Загальний зміст систем: [Органи — зміст](biology/anatomy/organs/Органи%20—%20зміст.md).

- **Органи чуття — огляд** (2026-12-19): [01 Органи чуття — огляд.md](biology/anatomy/organs/sensory/01%20Органи%20чуття%20—%20огляд.md) — аналізатор: три ланки, класифікація рецепторів, властивості рецепторів, огляд відчуттів, розвиток органів чуття, клінічні поняття, шляхи чутливості — коротке порівняння.
- **Око — будова очного яблука** (2026-12-19): [02 Око — будова очного яблука.md](biology/anatomy/organs/sensory/eye/02%20Око%20—%20будова%20очного%20яблука.md) — загальні відомості, три оболонки очного яблука, фіброзна оболонка, судинна оболонка (увеальний тракт), внутрішня оболонка — сітківка, камери і прозорі середовища, кровопостачання ока.
- **Око — оптика і сітківка** (2026-12-19): [03 Око — оптика і сітківка.md](biology/anatomy/organs/sensory/eye/03%20Око%20—%20оптика%20і%20сітківка.md) — оптична система ока, акомодація, порушення рефракції, сітківка: шари, палички і колбочки, фототрансдукція (перетворення світла в сигнал), адаптація до світла і темряви.
- **Око — допоміжний апарат і орбіта** (2026-12-19): [04 Око — допоміжний апарат і орбіта.md](biology/anatomy/organs/sensory/eye/04%20Око%20—%20допоміжний%20апарат%20і%20орбіта.md) — очниця, повіки, кон'юнктива, сльозовий апарат, зовнішні (окорухові) м'язи ока, кровопостачання орбіти, клінічні поняття.
- **Хвороби ока** (2026-12-19): [05 Хвороби ока.md](biology/anatomy/organs/sensory/eye/05%20Хвороби%20ока.md) — симптоми й що вони означають, невідкладні стани в офтальмології, хвороби повік, кон'юнктиви, сльозового апарату, хвороби рогівки, катаракта, глаукома, хвороби сітківки.
- **Вухо — зовнішнє і середнє** (2026-12-19): [06 Вухо — зовнішнє і середнє.md](biology/anatomy/organs/sensory/ear/06%20Вухо%20—%20зовнішнє%20і%20середнє.md) — зовнішнє вухо, барабанна перетинка, середнє вухо (барабанна порожнина, cavitas tympanica), слухова (євстахієва) труба, соскоподібний відросток, кровопостачання середнього вуха, функція середнього вуха: підсилення звуку.
- **Вухо — внутрішнє** (2026-12-19): [07 Вухо — внутрішнє.md](biology/anatomy/organs/sensory/ear/07%20Вухо%20—%20внутрішнє.md) — загальна будова лабіринту, завитка, кортієв (спіральний) орган, вестибулярний апарат, нерви і судини внутрішнього вуха, розвиток, захисні механізми і вразливість.
- **Слух і рівновага** (2026-12-19): [08 Слух і рівновага.md](biology/anatomy/organs/sensory/ear/08%20Слух%20і%20рівновага.md) — звук, шлях звуку (кондукція), трансдукція в завитці, слуховий шлях, тести слуху, види порушень слуху, рівновага: вестибулярна система.
- **Хвороби вуха і слуху** (2026-12-19): [09 Хвороби вуха і слуху.md](biology/anatomy/organs/sensory/ear/09%20Хвороби%20вуха%20і%20слуху.md) — симптоми й що вони означають, хвороби зовнішнього вуха, хвороби середнього вуха, хвороби внутрішнього вуха і нервового шляху, хвороби слухової труби, параліч лицевого нерва в контексті вуха, травма.
- **Нюх і смак** (2026-12-19): [10 Нюх і смак.md](biology/anatomy/organs/sensory/other-senses/10%20Нюх%20і%20смак.md) — нюх, смак, хеморецепція інших типів (коротко), розвиток, топографічна діагностика ураження VII за смаком.
- **Шкірна чутливість і біль** (2026-12-19): [11 Шкірна чутливість і біль.md](biology/anatomy/organs/sensory/other-senses/11%20Шкірна%20чутливість%20і%20біль.md) — види шкірної чутливості, механорецептори шкіри, шляхи соматосенсорної системи (коротко), температура, біль, типи болю, оцінка болю.

### З'єднання кісток (артрологія)

- **Статус:** повністю покрито (2026-12-24).
- **Де:** [biology/anatomy/joints](biology/anatomy/joints/Артрологія%20—%20зміст.md) — 7 нотаток і зміст. Номер у назві файлу — порядок вивчення.

- **З'єднання черепа і скронево-нижньощелепний суглоб** (2026-12-24): [01 З'єднання черепа і скронево-нижньощелепний суглоб.md](biology/anatomy/joints/01%20З'єднання%20черепа%20і%20скронево-нижньощелепний%20суглоб.md) — шви, СНЩС із диском і двома поверхами рухів, жувальні м'язи, вивих, атланто-потиличний зв'язок.
- **З'єднання хребта і грудної клітки** (2026-12-24): [02 З'єднання хребта і грудної клітки.md](biology/anatomy/joints/02%20З'єднання%20хребта%20і%20грудної%20клітки.md) — диски, дуговідросткові суглоби, зв'язки хребта, атлант і осьовий, реброво-хребцеві суглоби, механіка дихання.
- **Плечовий суглоб і суглоби плечового пояса** (2026-12-24): [03 Плечовий суглоб і суглоби плечового пояса.md](biology/anatomy/joints/03%20Плечовий%20суглоб%20і%20суглоби%20плечового%20пояса.md) — плечовий, надплечо-ключичний, груднинно-ключичний, лопатково-грудний; обертальна манжета, ритм, вивихи.
- **Ліктьовий суглоб і суглоби кисті** (2026-12-24): [04 Ліктьовий суглоб і суглоби кисті.md](biology/anatomy/joints/04%20Ліктьовий%20суглоб%20і%20суглоби%20кисті.md) — три суглоби ліктя, пронація й супінація, зап'ясток, суглоби пальців, зв'язки, ушкодження.
- **З'єднання таза і кульшовий суглоб** (2026-12-24): [05 З'єднання таза і кульшовий суглоб.md](biology/anatomy/joints/05%20З'єднання%20таза%20і%20кульшовий%20суглоб.md) — крижово-клубовий, симфіз, кульшовий суглоб, зв'язки, кровопостачання головки, дисплазія, хода.
- **Колінний суглоб** (2026-12-24): [06 Колінний суглоб.md](biology/anatomy/joints/06%20Колінний%20суглоб.md) — виростки, меніски, схрещені й бічні зв'язки, замикання, сумки, тести, травми.
- **Гомілковостопний суглоб і суглоби стопи** (2026-12-24): [07 Гомілковостопний суглоб і суглоби стопи.md](biology/anatomy/joints/07%20Гомілковостопний%20суглоб%20і%20суглоби%20стопи.md) — надп'ятково-гомілковий, піднадп'ятковий, Шопара, Лісфранка, склепіння, розтягнення, деформації.

### Ембріологія людини

- **Статус:** повністю покрито (2026-12-24).
- **Де:** [biology/anatomy/embryology](biology/anatomy/embryology/Ембріологія%20—%20зміст.md) — 8 нотаток і зміст. Номер у назві файлу — порядок вивчення.

- **Від зиготи до трьох зародкових листків** (2026-12-24): [01 Від зиготи до трьох зародкових листків.md](biology/anatomy/embryology/01%20Від%20зиготи%20до%20трьох%20зародкових%20листків.md) — запліднення, дроблення, імплантація, двошаровий і тришаровий диск, гаструляція, плацента, близнюки.
- **Нейруляція, соміти і складання зародка** (2026-12-24): [02 Нейруляція, соміти і складання зародка.md](biology/anatomy/embryology/02%20Нейруляція,%20соміти%20і%20складання%20зародка.md) — нервова трубка й гребінь, соміти, мезодерма, складання, порожнини тіла, похідні листків.
- **Глоткові дуги, обличчя і шия** (2026-12-24): [03 Глоткові дуги, обличчя і шия.md](biology/anatomy/embryology/03%20Глоткові%20дуги,%20обличчя%20і%20шия.md) — шість дуг, кишені й щілини, язик, щитоподібна, обличчя, піднебіння, щілини й кісти.
- **Розвиток нервової системи та органів чуття** (2026-12-24): [04 Розвиток нервової системи та органів чуття.md](biology/anatomy/embryology/04%20Розвиток%20нервової%20системи%20та%20органів%20чуття.md) — мозкові пухирі, спинний мозок, гребінь, гіпофіз, око, вухо, вади нервової трубки.
- **Розвиток судин** (2026-12-24): [05 Розвиток судин.md](biology/anatomy/embryology/05%20Розвиток%20судин.md) — дуги аорти, вени, кровообіг плода й перебудова при народженні, вади судин.
- **Розвиток травної і дихальної систем** (2026-12-24): [06 Розвиток травної і дихальної систем.md](biology/anatomy/embryology/06%20Розвиток%20травної%20і%20дихальної%20систем.md) — передня, середня, задня кишка, поворот кишки, брижі, легені, діафрагма, вади.
- **Розвиток сечової і статевої систем** (2026-12-24): [07 Розвиток сечової і статевої систем.md](biology/anatomy/embryology/07%20Розвиток%20сечової%20і%20статевої%20систем.md) — три нирки, клоака, гонади, протоки, опускання яєчок, зовнішні органи, вади.
- **Розвиток кінцівок і вроджені вади** (2026-12-24): [08 Розвиток кінцівок і вроджені вади.md](biology/anatomy/embryology/08%20Розвиток%20кінцівок%20і%20вроджені%20вади.md) — бруньки, осі, поворот кінцівок, дерматоми, тератогени за тижнями, діагностика вад.

### Топографічна анатомія

- **Статус:** повністю покрито (2026-12-24).
- **Де:** [biology/anatomy/topographic](biology/anatomy/topographic/Топографічна%20анатомія%20—%20зміст.md) — 19 нотаток і зміст. Номер у назві файлу — порядок вивчення.

- **Топографічна анатомія — закони і методи** (2026-12-24): [01 Топографічна анатомія — закони і методи.md](biology/anatomy/topographic/01%20Топографічна%20анатомія%20—%20закони%20і%20методи.md) — голотопія, скелетотопія, синтопія, шари, фасції, закони Пирогова, проєкції.
- **Склепіння і основа черепа** (2026-12-24): [02 Склепіння і основа черепа.md](biology/anatomy/topographic/02%20Склепіння%20і%20основа%20черепа.md) — шари склепіння, оболонні простори, черепні ямки, гематоми, трепанація.
- **Обличчя — бічна ділянка і глибокі простори** (2026-12-24): [03 Обличчя — бічна ділянка і глибокі простори.md](biology/anatomy/topographic/03%20Обличчя%20—%20бічна%20ділянка%20і%20глибокі%20простори.md) — привушна ділянка, крилоподібно-піднебінна й підскронева ямки, клітковинні простори, шляхи гною.
- **Топографія шиї** (2026-12-24): [04 Топографія шиї.md](biology/anatomy/topographic/04%20Топографія%20шиї.md) — трикутники, фасції, клітковинні простори, судинно-нервовий пучок, трахеостомія.
- **Грудна стінка і ділянка молочної залози** (2026-12-24): [05 Грудна стінка і ділянка молочної залози.md](biology/anatomy/topographic/05%20Грудна%20стінка%20і%20ділянка%20молочної%20залози.md) — шари, міжреброві проміжки, пункція плеври, молочна залоза, діафрагма.
- **Топографія середостіння і коренів легень** (2026-12-24): [06 Топографія середостіння і коренів легень.md](biology/anatomy/topographic/06%20Топографія%20середостіння%20і%20коренів%20легень.md) — відділи, вміст, перерізи, осердя, корені легень, доступи.
- **Передня стінка живота і грижі** (2026-12-24): [07 Передня стінка живота і грижі.md](biology/anatomy/topographic/07%20Передня%20стінка%20живота%20і%20грижі.md) — шари, піхва прямого м'яза, пахвинний і стегновий канали, грижі, розрізи.
- **Верхній поверх черевної порожнини** (2026-12-24): [08 Верхній поверх черевної порожнини.md](biology/anatomy/topographic/08%20Верхній%20поверх%20черевної%20порожнини.md) — печінка, жовчні шляхи, шлунок, селезінка, підшлункова, сумки, трикутник Кало.
- **Нижній поверх черевної порожнини** (2026-12-24): [09 Нижній поверх черевної порожнини.md](biology/anatomy/topographic/09%20Нижній%20поверх%20черевної%20порожнини.md) — бічні канали, пазухи, корінь брижі, сліпа й апендикс, ободова, кишені.
- **Поперекова ділянка і заочеревинний простір** (2026-12-24): [10 Поперекова ділянка і заочеревинний простір.md](biology/anatomy/topographic/10%20Поперекова%20ділянка%20і%20заочеревинний%20простір.md) — шари, слабкі місця, фасції, нирки, сечоводи, великі судини, доступи.
- **Топографія малого таза** (2026-12-24): [11 Топографія малого таза.md](biology/anatomy/topographic/11%20Топографія%20малого%20таза.md) — стінки, поверхи, фасції, простори, сечовід, пряма кишка, матка, простата.
- **Топографія промежини** (2026-12-24): [12 Топографія промежини.md](biology/anatomy/topographic/12%20Топографія%20промежини.md) — два трикутники, простори, статевий канал, сіднично-анальна ямка, епізіотомія.
- **Пахвова ділянка і плече** (2026-12-24): [13 Пахвова ділянка і плече.md](biology/anatomy/topographic/13%20Пахвова%20ділянка%20і%20плече.md) — стінки й отвори пахвової ямки, судини, сплетення, ложа плеча, проєкції.
- **Лікоть, передпліччя і кисть** (2026-12-24): [14 Лікоть, передпліччя і кисть.md](biology/anatomy/topographic/14%20Лікоть,%20передпліччя%20і%20кисть.md) — ліктьова ямка, ложа, канали зап'ястка, простори кисті, піхви, флегмони.
- **Сіднична ділянка і стегно** (2026-12-24): [15 Сіднична ділянка і стегно.md](biology/anatomy/topographic/15%20Сіднична%20ділянка%20і%20стегно.md) — отвори таза, сідничний нерв, лакуни, стегновий трикутник, привідний і затульний канали.
- **Коліно, гомілка і стопа** (2026-12-24): [16 Коліно, гомілка і стопа.md](biology/anatomy/topographic/16%20Коліно,%20гомілка%20і%20стопа.md) — підколінна ямка, чотири ложа, кісточки, шари підошви, пульси, компартмент-синдром.
- **Спина і хребтовий канал** (2026-12-24): [17 Спина і хребтовий канал.md](biology/anatomy/topographic/17%20Спина%20і%20хребтовий%20канал.md) — орієнтири, люмбальна пункція, анестезія, простори каналу, корінці, конус і кінський хвіст.
- **Лімфовідтік за ділянками** (2026-12-24): [18 Лімфовідтік за ділянками.md](biology/anatomy/topographic/18%20Лімфовідтік%20за%20ділянками.md) — басейни проток, рівні шиї, вузли кожного органа, іменні метастази.
- **Колатеральний кровообіг** (2026-12-24): [19 Колатеральний кровообіг.md](biology/anatomy/topographic/19%20Колатеральний%20кровообіг.md) — сітки навколо суглобів, обходи магістралей, кінцеві артерії, портокавальні анастомози.

### Променева анатомія

- **Статус:** повністю покрито (2026-12-24).
- **Де:** [biology/anatomy/imaging](biology/anatomy/imaging/Променева%20анатомія%20—%20зміст.md) — 4 нотатки і зміст. Номер у назві файлу — порядок вивчення.

- **Методи променевої анатомії** (2026-12-24): [01 Методи променевої анатомії.md](biology/anatomy/imaging/01%20Методи%20променевої%20анатомії.md) — рентген, КТ, МРТ, УЗД; густини, шкала Гаунсфілда, вікна, силует, вибір методу.
- **Перерізи голови і шиї** (2026-12-24): [02 Перерізи голови і шиї.md](biology/anatomy/imaging/02%20Перерізи%20голови%20і%20шиї.md) — сім рівнів мозку, внутрішня капсула, сагітальний і коронарний зрізи, басейни, чотири рівні шиї.
- **Перерізи тулуба** (2026-12-24): [03 Перерізи тулуба.md](biology/anatomy/imaging/03%20Перерізи%20тулуба.md) — рівні T3–L5, таз чоловіка й жінки, нормальні розміри, порядок судин.
- **Рентгенанатомія кісток і суглобів** (2026-12-24): [04 Рентгенанатомія кісток і суглобів.md](biology/anatomy/imaging/04%20Рентгенанатомія%20кісток%20і%20суглобів.md) — схема ABCS, лінії й кути, ядра окостеніння, додаткові кістки, перерізи кінцівок.

### Підготовка до іспиту з анатомії

- **Статус:** повністю покрито (2026-12-24).
- **Де:** [biology/anatomy/exam](biology/anatomy/exam/Іспит%20з%20анатомії%20—%20зміст.md) — 4 нотатки і зміст. Номер у назві файлу — порядок вивчення.

- **Латина для анатома** (2026-12-24): [01 Латина для анатома.md](biology/anatomy/exam/01%20Латина%20для%20анатома.md) — відміни, рід, узгодження, множина, скорочення, грецькі основи, вимова, розбір термінів.
- **Історія анатомії і варіантна анатомія** (2026-12-24): [02 Історія анатомії і варіантна анатомія.md](biology/anatomy/exam/02%20Історія%20анатомії%20і%20варіантна%20анатомія.md) — від Гіппократа до пластинації, Пирогов, Бец, Воробйов; види мінливості, варіанти для хірурга.
- **Вікова анатомія** (2026-12-24): [03 Вікова анатомія.md](biology/anatomy/exam/03%20Вікова%20анатомія.md) — пропорції, органи дитини, рівні, старіння систем, клінічні наслідки.
- **Наскрізні задачі до іспиту** (2026-12-24): [04 Наскрізні задачі до іспиту.md](biology/anatomy/exam/04%20Наскрізні%20задачі%20до%20іспиту.md) — карта курсу, схеми відповіді, бік кістки, повторення, 50 міжсистемних задач.


## Фізіологія

### Фізіологія: загальна фізіологія

- **Статус:** повністю покрито (2026-12-24).
- **Де:** [biology/physiology/homeostasis](biology/physiology/homeostasis) — 7 нотаток, [зміст розділу](biology/physiology/Фізіологія%20—%20зміст.md). Номер у назві файлу — порядок вивчення.

- **Гомеостаз і зворотний зв'язок** (2026-12-24): [01 Гомеостаз і зворотний зв'язок.md](biology/physiology/homeostasis/01%20Гомеостаз%20і%20зворотний%20зв'язок.md) — петлі зворотного зв'язку, уставка, підсилення, алостаз, приклади всіх головних осей.
- **Рідинні простори — розведення, інфузії, набряки** (2026-12-24): [02 Рідинні простори — розведення, інфузії, набряки.md](biology/physiology/homeostasis/02%20Рідинні%20простори%20—%20розведення,%20інфузії,%20набряки.md) — відсіки, осмоляльність і тонічність, розведення індикатора, сили Старлінга, інфузії, набряки.
- **Мембранний потенціал і збудливість** (2026-12-24): [03 Мембранний потенціал і збудливість.md](biology/physiology/homeostasis/03%20Мембранний%20потенціал%20і%20збудливість.md) — Нернст, Гольдман, канали, потенціал дії, рефрактерність, проведення, блокатори.
- **Внутрішньоклітинна сигналізація** (2026-12-24): [04 Внутрішньоклітинна сигналізація.md](biology/physiology/homeostasis/04%20Внутрішньоклітинна%20сигналізація.md) — G-білки, цАМФ, Ca²⁺, тирозинкінази, ядерні рецептори, вимкнення сигналу, ліки.
- **Кислотно-лужна рівновага** (2026-12-24): [05 Кислотно-лужна рівновага.md](biology/physiology/homeostasis/05%20Кислотно-лужна%20рівновага.md) — буфери, Гендерсон — Гассельбальх, проміжок, компенсація, покроковий розбір газів.
- **Терморегуляція, гарячка і гіпотермія** (2026-12-24): [06 Терморегуляція, гарячка і гіпотермія.md](biology/physiology/homeostasis/06%20Терморегуляція,%20гарячка%20і%20гіпотермія.md) — тепловий баланс, гарячка, тепловий удар, гіпотермія, акліматизація.
- **Закони подразнення, лабільність і парабіоз** (2026-12-25): [07 Закони подразнення, лабільність і парабіоз.md](biology/physiology/homeostasis/07%20Закони%20подразнення,%20лабільність%20і%20парабіоз.md) — реобаза, акомодація, полярний закон, тетанус, оптимум і песимум, парабіоз.

### Фізіологія: ферменти

- **Статус:** повністю покрито (2026-12-24).
- **Де:** [biology/physiology/enzymes](biology/physiology/enzymes) — 1 нотатка, [зміст розділу](biology/physiology/Фізіологія%20—%20зміст.md). Номер у назві файлу — порядок вивчення.

- **Ферменти** (2026-12-24): [01 Ферменти.md](biology/physiology/enzymes/01%20Ферменти.md) — каталіз, кінетика Міхаеліса — Ментен, інгібітори, регуляція, діагностичні ферменти.

### Фізіологія: обмін речовин

- **Статус:** повністю покрито (2026-12-24).
- **Де:** [biology/physiology/metabolism](biology/physiology/metabolism) — 3 нотатки, [зміст розділу](biology/physiology/Фізіологія%20—%20зміст.md). Номер у назві файлу — порядок вивчення.

- **Метаболізм** (2026-12-24): [01 Метаболізм.md](biology/physiology/metabolism/01%20Метаболізм.md) — гліколіз, цикл Кребса, дихальний ланцюг, жири, білки, регуляція.
- **Енергетичний баланс, апетит і маса тіла** (2026-12-24): [02 Енергетичний баланс, апетит і маса тіла.md](biology/physiology/metabolism/02%20Енергетичний%20баланс,%20апетит%20і%20маса%20тіла.md) — витрата, калориметрія, лептин, грелін, ожиріння, схуднення, недоїдання.
- **Перемикання палива — ситість, голод, діабет** (2026-12-24): [03 Перемикання палива — ситість, голод, діабет.md](biology/physiology/metabolism/03%20Перемикання%20палива%20—%20ситість,%20голод,%20діабет.md) — ситість і голод за годинами, інсулін і глюкагон, діабет, кетоацидоз, гіпоглікемія.

### Фізіологія: мінерали

- **Статус:** повністю покрито (2026-12-24).
- **Де:** [biology/physiology/minerals](biology/physiology/minerals) — 2 нотатки, [зміст розділу](biology/physiology/Фізіологія%20—%20зміст.md). Номер у назві файлу — порядок вивчення.

- **Макроелементи — натрій, калій, кальцій, фосфор, магній** (2026-12-24): [01 Макроелементи — натрій, калій, кальцій, фосфор, магній.md](biology/physiology/minerals/01%20Макроелементи%20—%20натрій,%20калій,%20кальцій,%20фосфор,%20магній.md) — баланс, регуляція, нестача й надлишок Na, K, Ca, P, Mg.
- **Мікроелементи — залізо, йод, цинк, селен, мідь** (2026-12-24): [02 Мікроелементи — залізо, йод, цинк, селен, мідь.md](biology/physiology/minerals/02%20Мікроелементи%20—%20залізо,%20йод,%20цинк,%20селен,%20мідь.md) — гепсидин, анемія, щитоподібна, цинк, селен, мідь, токсичність.

### Фізіологія: вітаміни

- **Статус:** повністю покрито (2026-12-24).
- **Де:** [biology/physiology/vitamins](biology/physiology/vitamins) — 15 нотаток, [зміст розділу](biology/physiology/Фізіологія%20—%20зміст.md). Номер у назві файлу — порядок вивчення.

- **Вітаміни — загальне** (2026-12-24): [01 Вітаміни — загальне.md](biology/physiology/vitamins/01%20Вітаміни%20—%20загальне.md) — класифікація, всмоктування, запаси, норми, історія.
- **Вітамін A** (2026-12-24): [02 Вітамін A.md](biology/physiology/vitamins/02%20Вітамін%20A.md) — зір, епітелій, ретиноїди, токсичність.
- **Вітамін D** (2026-12-24): [03 Вітамін D.md](biology/physiology/vitamins/03%20Вітамін%20D.md) — шкіра, печінка, нирка, кальцій, рахіт, дози.
- **Вітамін E** (2026-12-24): [04 Вітамін E.md](biology/physiology/vitamins/04%20Вітамін%20E.md) — антиоксидант мембран, нейропатія.
- **Вітамін K** (2026-12-24): [05 Вітамін K.md](biology/physiology/vitamins/05%20Вітамін%20K.md) — фактори згортання, варфарин, новонароджені.
- **Вітамін C** (2026-12-24): [06 Вітамін C.md](biology/physiology/vitamins/06%20Вітамін%20C.md) — колаген, цинга, залізо, міфи про застуду.
- **Вітамін B1** (2026-12-24): [07 Вітамін B1.md](biology/physiology/vitamins/07%20Вітамін%20B1.md) — тіамін: ТПФ, бері-бері, Верніке.
- **Вітамін B2** (2026-12-24): [08 Вітамін B2.md](biology/physiology/vitamins/08%20Вітамін%20B2.md) — рибофлавін: ФАД, ФМН, хейліт.
- **Вітамін B3** (2026-12-24): [09 Вітамін B3.md](biology/physiology/vitamins/09%20Вітамін%20B3.md) — ніацин: НАД, пелагра.
- **Вітамін B5** (2026-12-24): [10 Вітамін B5.md](biology/physiology/vitamins/10%20Вітамін%20B5.md) — пантотенова кислота: КоА.
- **Вітамін B6** (2026-12-24): [11 Вітамін B6.md](biology/physiology/vitamins/11%20Вітамін%20B6.md) — піридоксин: амінокислоти, ГАМК, нейропатія.
- **Вітамін B7** (2026-12-24): [12 Вітамін B7.md](biology/physiology/vitamins/12%20Вітамін%20B7.md) — біотин: карбоксилази.
- **Вітамін B9** (2026-12-24): [13 Вітамін B9.md](biology/physiology/vitamins/13%20Вітамін%20B9.md) — фолат: ДНК, нервова трубка.
- **Вітамін B12** (2026-12-24): [14 Вітамін B12.md](biology/physiology/vitamins/14%20Вітамін%20B12.md) — кобаламін: внутрішній фактор, анемія, нерви.
- **Вітаміни — порівняння і наскрізні задачі** (2026-12-24): [15 Вітаміни — порівняння і наскрізні задачі.md](biology/physiology/vitamins/15%20Вітаміни%20—%20порівняння%20і%20наскрізні%20задачі.md) — зведені таблиці, від ознаки до вітаміну, групи ризику, 50 задач на весь розділ.

### Фізіологія: нейрофізіологія

- **Статус:** повністю покрито (2026-12-24).
- **Де:** [biology/physiology/neurophysiology](biology/physiology/neurophysiology) — 10 нотаток, [зміст розділу](biology/physiology/Фізіологія%20—%20зміст.md). Номер у назві файлу — порядок вивчення.

- **Синаптична інтеграція і пластичність** (2026-12-24): [01 Синаптична інтеграція і пластичність.md](biology/physiology/neurophysiology/01%20Синаптична%20інтеграція%20і%20пластичність.md) — збуджувальні й гальмівні потенціали, сумація, LTP і LTD, медіатори.
- **Рефлекси і м'язовий тонус** (2026-12-24): [02 Рефлекси і м'язовий тонус.md](biology/physiology/neurophysiology/02%20Рефлекси%20і%20м'язовий%20тонус.md) — рефлекс розтягу, веретено, спастичність і ригідність, рівні ураження.
- **Керування рухом і поза** (2026-12-24): [03 Керування рухом і поза.md](biology/physiology/neurophysiology/03%20Керування%20рухом%20і%20поза.md) — кора, базальні ядра, мозочок, постава, хода.
- **Сенсорні системи — кодування і сприйняття** (2026-12-24): [04 Сенсорні системи — кодування і сприйняття.md](biology/physiology/neurophysiology/04%20Сенсорні%20системи%20—%20кодування%20і%20сприйняття.md) — кодування сили й місця, адаптація, біль, зір, слух, ілюзії.
- **Вегетативна регуляція — рецептори і рефлекси** (2026-12-24): [05 Вегетативна регуляція — рецептори і рефлекси.md](biology/physiology/neurophysiology/05%20Вегетативна%20регуляція%20—%20рецептори%20і%20рефлекси.md) — рецептори, барорефлекс, зіниця, сечовий міхур, проби, отрути.
- **Пам'ять і навчання** (2026-12-24): [06 Пам'ять і навчання.md](biology/physiology/neurophysiology/06%20Пам'ять%20і%20навчання.md) — види пам'яті, гіпокамп, консолідація, забування, як вчитися.
- **Емоції, мотивація і винагорода** (2026-12-24): [07 Емоції, мотивація і винагорода.md](biology/physiology/neurophysiology/07%20Емоції,%20мотивація%20і%20винагорода.md) — мигдалик, дофамін, залежність, страх, депресія.
- **Свідомість, увага, мова та ЕЕГ** (2026-12-24): [08 Свідомість, увага, мова та ЕЕГ.md](biology/physiology/neurophysiology/08%20Свідомість,%20увага,%20мова%20та%20ЕЕГ.md) — кома, ретикулярна формація, увага, афазії, ритми ЕЕГ, епілепсія.
- **Координація в ЦНС — гальмування, домінанта, стовбурові рефлекси** (2026-12-25): [09 Координація в ЦНС — гальмування, домінанта, стовбурові рефлекси.md](biology/physiology/neurophysiology/09%20Координація%20в%20ЦНС%20—%20гальмування,%20домінанта,%20стовбурові%20рефлекси.md) — властивості центрів, види гальмування, домінанта, спінальний шок, децеребрація, рефлекси пози.
- **Вища нервова діяльність — умовні рефлекси, типи, мовлення** (2026-12-25): [10 Вища нервова діяльність — умовні рефлекси, типи, мовлення.md](biology/physiology/neurophysiology/10%20Вища%20нервова%20діяльність%20—%20умовні%20рефлекси,%20типи,%20мовлення.md) — інстинкти, умовне гальмування, Анохін, типи, сигнальні системи, асиметрія півкуль.

### Фізіологія: сон і ритми

- **Статус:** повністю покрито (2026-12-24).
- **Де:** [biology/physiology/sleep-rhythms](biology/physiology/sleep-rhythms) — 1 нотатка, [зміст розділу](biology/physiology/Фізіологія%20—%20зміст.md). Номер у назві файлу — порядок вивчення.

- **Сон і біологічні ритми** (2026-12-24): [01 Сон і біологічні ритми.md](biology/physiology/sleep-rhythms/01%20Сон%20і%20біологічні%20ритми.md) — стадії, двопроцесова модель, циркадний годинник, розлади, гігієна сну.

### Фізіологія: м'яз і серце

- **Статус:** повністю покрито (2026-12-24).
- **Де:** [biology/physiology/muscle-heart](biology/physiology/muscle-heart) — 1 нотатка, [зміст розділу](biology/physiology/Фізіологія%20—%20зміст.md). Номер у назві файлу — порядок вивчення.

- **М'язи і серце — механіка, енергетика, навантаження** (2026-12-24): [01 М'язи і серце — механіка, енергетика, навантаження.md](biology/physiology/muscle-heart/01%20М'язи%20і%20серце%20—%20механіка,%20енергетика,%20навантаження.md) — довжина — сила — швидкість, рухові одиниці, серце як насос, енергетика.

### Фізіологія: кров і імунна відповідь

- **Статус:** повністю покрито (2026-12-25).
- **Де:** [biology/physiology/blood](biology/physiology/blood) — 2 нотатки, [зміст розділу](biology/physiology/Фізіологія%20—%20зміст.md). Номер у назві файлу — порядок вивчення.

- **Кров у числах — індекси, гемоліз, коагулограма** (2026-12-25): [01 Кров у числах — індекси, гемоліз, коагулограма.md](biology/physiology/blood/01%20Кров%20у%20числах%20—%20індекси,%20гемоліз,%20коагулограма.md) — MCV, ретикулоцити, осмотична стійкість, ШОЕ, формула, ПЧ і АЧТЧ, групи крові.
- **Імунна відповідь у часі — від подряпини до пам'яті** (2026-12-25): [02 Імунна відповідь у часі — від подряпини до пам'яті.md](biology/physiology/blood/02%20Імунна%20відповідь%20у%20часі%20—%20від%20подряпини%20до%20пам'яті.md) — хроніка запалення, первинна й вторинна відповідь, цитокіни, толерантність, вакцини.

### Фізіологія: кровообіг

- **Статус:** повністю покрито (2026-12-24).
- **Де:** [biology/physiology/circulation](biology/physiology/circulation) — 5 нотаток, [зміст розділу](biology/physiology/Фізіологія%20—%20зміст.md). Номер у назві файлу — порядок вивчення.

- **Електрофізіологія серця** (2026-12-24): [01 Електрофізіологія серця.md](biology/physiology/circulation/01%20Електрофізіологія%20серця.md) — потенціали дії, пейсмейкер, ЕКГ через канали, механізми аритмій, класи ліків.
- **Серцевий викид і венозне повернення** (2026-12-24): [02 Серцевий викид і венозне повернення.md](biology/physiology/circulation/02%20Серцевий%20викид%20і%20венозне%20повернення.md) — Франк — Старлінг, петлі тиск — об'єм, криві Гайтона, недостатність.
- **Гемодинаміка — тиск, потік, опір** (2026-12-24): [03 Гемодинаміка — тиск, потік, опір.md](biology/physiology/circulation/03%20Гемодинаміка%20—%20тиск,%20потік,%20опір.md) — Пуазейль, Лаплас, Бернуллі, податливість, пульсовий тиск, вимірювання.
- **Регуляція артеріального тиску** (2026-12-24): [04 Регуляція артеріального тиску.md](biology/physiology/circulation/04%20Регуляція%20артеріального%20тиску.md) — барорефлекс, РААС, натрійурез, гіпертензія та її лікування.
- **Мікроциркуляція і регіонарний кровообіг** (2026-12-24): [05 Мікроциркуляція і регіонарний кровообіг.md](biology/physiology/circulation/05%20Мікроциркуляція%20і%20регіонарний%20кровообіг.md) — Старлінг, лімфа, авторегуляція, мозок, серце, нирка, шкіра, легені.

### Фізіологія: дихання і гази крові

- **Статус:** повністю покрито (2026-12-24).
- **Де:** [biology/physiology/blood-gases](biology/physiology/blood-gases) — 3 нотатки, [зміст розділу](biology/physiology/Фізіологія%20—%20зміст.md). Номер у назві файлу — порядок вивчення.

- **Кров і транспорт газів — фізика і розрахунки** (2026-12-24): [01 Кров і транспорт газів — фізика і розрахунки.md](biology/physiology/blood-gases/01%20Кров%20і%20транспорт%20газів%20—%20фізика%20і%20розрахунки.md) — закони Генрі, Дальтона, Фіка; крива гемоглобіну, CO₂, в'язкість.
- **Вентиляція, перфузія і гіпоксія** (2026-12-24): [02 Вентиляція, перфузія і гіпоксія.md](biology/physiology/blood-gases/02%20Вентиляція,%20перфузія%20і%20гіпоксія.md) — мертвий простір, V/Q, шунт, п'ять причин гіпоксемії, види гіпоксії.
- **Робота дихання і функціональні петлі** (2026-12-24): [03 Робота дихання і функціональні петлі.md](biology/physiology/blood-gases/03%20Робота%20дихання%20і%20функціональні%20петлі.md) — податливість, сурфактант, опір, спірометрія, петля потік — об'єм, ШВЛ.

### Фізіологія: нирка, вода й солі

- **Статус:** повністю покрито (2026-12-24).
- **Де:** [biology/physiology/kidney](biology/physiology/kidney) — 3 нотатки, [зміст розділу](biology/physiology/Фізіологія%20—%20зміст.md). Номер у назві файлу — порядок вивчення.

- **Нирки і водно-сольовий баланс — розрахунки** (2026-12-24): [01 Нирки і водно-сольовий баланс — розрахунки.md](biology/physiology/kidney/01%20Нирки%20і%20водно-сольовий%20баланс%20—%20розрахунки.md) — фільтрація, кліренс, поріг глюкози, концентрування, діаліз.
- **Транспорт у нефроні і діуретики** (2026-12-24): [02 Транспорт у нефроні і діуретики.md](biology/physiology/kidney/02%20Транспорт%20у%20нефроні%20і%20діуретики.md) — транспортери за сегментами, діуретики, канальцеві ацидози, FE_Na.
- **Порушення натрію, калію і води** (2026-12-24): [03 Порушення натрію, калію і води.md](biology/physiology/kidney/03%20Порушення%20натрію,%20калію%20і%20води.md) — гіпо- й гіпернатріємія, SIADH, калій, темп корекції.

### Фізіологія: травлення

- **Статус:** повністю покрито (2026-12-24).
- **Де:** [biology/physiology/digestion](biology/physiology/digestion) — 2 нотатки, [зміст розділу](biology/physiology/Фізіологія%20—%20зміст.md). Номер у назві файлу — порядок вивчення.

- **Травлення — баланси і всмоктування** (2026-12-24): [01 Травлення — баланси і всмоктування.md](biology/physiology/digestion/01%20Травлення%20—%20баланси%20і%20всмоктування.md) — дев'ять літрів, всмоктування кожного нутрієнта, калорії, мікробіом.
- **Секреція і моторика — клітинні механізми** (2026-12-24): [02 Секреція і моторика — клітинні механізми.md](biology/physiology/digestion/02%20Секреція%20і%20моторика%20—%20клітинні%20механізми.md) — слина, кислота, підшлункова, жовч, CFTR, моторика, проноси, блювання.

### Фізіологія: гормони

- **Статус:** повністю покрито (2026-12-24).
- **Де:** [biology/physiology/hormones](biology/physiology/hormones) — 10 нотаток, [зміст розділу](biology/physiology/Фізіологія%20—%20зміст.md). Номер у назві файлу — порядок вивчення.

- **Гормони — сигнальна система** (2026-12-24): [01 Гормони — сигнальна система.md](biology/physiology/hormones/01%20Гормони%20—%20сигнальна%20система.md) — класи, рецептори, транспорт, посилення, осі, довідник гормонів.
- **Гормональні осі — динаміка і проби** (2026-12-24): [02 Гормональні осі — динаміка і проби.md](biology/physiology/hormones/02%20Гормональні%20осі%20—%20динаміка%20і%20проби.md) — матриця рішень, пульси, проби стимуляції й супресії, пастки аналізів.
- **Стрес і адаптація** (2026-12-24): [03 Стрес і адаптація.md](biology/physiology/hormones/03%20Стрес%20і%20адаптація.md) — дві хвилі стресу, кортизол, алостатичне навантаження, тренувальна адаптація.
- **Ріст, пубертат і розвиток** (2026-12-24): [04 Ріст, пубертат і розвиток.md](biology/physiology/hormones/04%20Ріст,%20пубертат%20і%20розвиток.md) — фази росту, СТГ — ІФР-1, низькорослість, пубертат, рано й пізно.
- **Гормони кістки і кальцію** (2026-12-29): [05 Гормони кістки і кальцію.md](biology/physiology/hormones/05%20Гормони%20кістки%20і%20кальцію.md) — ПТГ, кальцитріол, FGF23, RANKL, склеростин, BMP та елементи кістки; таблиця Ca — фосфат — ПТГ.
- **Гормони гіпоталамуса, гіпофіза й епіфіза** (2026-12-29): [06 Гормони гіпоталамуса, гіпофіза й епіфіза.md](biology/physiology/hormones/06%20Гормони%20гіпоталамуса,%20гіпофіза%20й%20епіфіза.md) — КРГ, ТРГ, ГнРГ, СТГ, пролактин, АКТГ, ТТГ, ЛГ, ФСГ, АДГ, окситоцин, мелатонін.
- **Гормони щитоподібної залози й надниркових** (2026-12-29): [07 Гормони щитоподібної залози й надниркових.md](biology/physiology/hormones/07%20Гормони%20щитоподібної%20залози%20й%20надниркових.md) — Т4, Т3, кортизол, альдостерон, андрогени, адреналін, норадреналін.
- **Гормони підшлункової, кишки й жиру** (2026-12-29): [08 Гормони підшлункової, кишки й жиру.md](biology/physiology/hormones/08%20Гормони%20підшлункової,%20кишки%20й%20жиру.md) — Інсулін, глюкагон, інкретини, гастрин, ХЦК, секретин, грелін, лептин, FGF21, GDF15.
- **Статеві гормони й гормони вагітності** (2026-12-29): [09 Статеві гормони й гормони вагітності.md](biology/physiology/hormones/09%20Статеві%20гормони%20й%20гормони%20вагітності.md) — Тестостерон, ДГТ, естрогени, прогестерон, інгібін, АМГ, ХГЛ, релаксин.
- **Гормони серця, нирки, печінки й тканин** (2026-12-29): [10 Гормони серця, нирки, печінки й тканин.md](biology/physiology/hormones/10%20Гормони%20серця,%20нирки,%20печінки%20й%20тканин.md) — Натрійуретичні пептиди, РААС, ЕПО, ІФР-1, гепсидин, простагландини, цитокіни.

### Фізіологія: усе разом

- **Статус:** повністю покрито (2026-12-24).
- **Де:** [biology/physiology/integration](biology/physiology/integration) — 11 нотаток, [зміст розділу](biology/physiology/Фізіологія%20—%20зміст.md). Номер у назві файлу — порядок вивчення.

- **Фізичне навантаження** (2026-12-24): [01 Фізичне навантаження.md](biology/physiology/integration/01%20Фізичне%20навантаження.md) — системи енергії, VO₂max, серце й дихання в русі, тренування, рух як ліки.
- **Висота, глибина і невагомість** (2026-12-24): [02 Висота, глибина і невагомість.md](biology/physiology/integration/02%20Висота,%20глибина%20і%20невагомість.md) — акліматизація, гірська хвороба, дайвінг, кесонна хвороба, космос.
- **Крововтрата і шок** (2026-12-24): [03 Крововтрата і шок.md](biology/physiology/integration/03%20Крововтрата%20і%20шок.md) — класи крововтрати, чотири види шоку, летальна тріада, лікування.
- **Вагітність, плід і новонароджений — фізіологія** (2026-12-24): [04 Вагітність, плід і новонароджений — фізіологія.md](biology/physiology/integration/04%20Вагітність,%20плід%20і%20новонароджений%20—%20фізіологія.md) — зміни матері, плацента, кровообіг плода, народження, лактація.
- **Старіння — фізіологія** (2026-12-24): [05 Старіння — фізіологія.md](biology/physiology/integration/05%20Старіння%20—%20фізіологія.md) — клітинні механізми, резерв, крихкість, делірій, ліки, що допомагає.
- **Функціональні проби, норми і формули** (2026-12-24): [06 Функціональні проби, норми і формули.md](biology/physiology/integration/06%20Функціональні%20проби,%20норми%20і%20формули.md) — норми, формули, одиниці, чутливість і специфічність, похибки.
- **Наскрізні задачі з фізіології** (2026-12-24): [07 Наскрізні задачі з фізіології.md](biology/physiology/integration/07%20Наскрізні%20задачі%20з%20фізіології.md) — метод розбору, п'ять розібраних випадків, 50 міжсистемних задач.
- **Фізіологія дитини — вікові особливості** (2026-12-25): [08 Фізіологія дитини — вікові особливості.md](biology/physiology/integration/08%20Фізіологія%20дитини%20—%20вікові%20особливості.md) — норми за віком, рідина, реанімація, розвиток, дози ліків.
- **Праця, втома і відновлення** (2026-12-25): [09 Праця, втома і відновлення.md](biology/physiology/integration/09%20Праця,%20втома%20і%20відновлення.md) — важкість праці, статична робота, рівні втоми, активний відпочинок, зміни, ергономіка.
- **Практичні навички — дослідження і протоколи** (2026-12-25): [10 Практичні навички — дослідження і протоколи.md](biology/physiology/integration/10%20Практичні%20навички%20—%20дослідження%20і%20протоколи.md) — тиск, ЕКГ, спірометрія, камера Горяєва, групи крові, рефлекси, камертон, похибки.
- **Іспит з фізіології — карта питань і модельні відповіді** (2026-12-25): [11 Іспит з фізіології — карта питань і модельні відповіді.md](biology/physiology/integration/11%20Іспит%20з%20фізіології%20—%20карта%20питань%20і%20модельні%20відповіді.md) — карта питань курсу, схема усної відповіді, зразки, 50 тестів, план повторення.

## Біологія

### Рослини

- **Статус:** повністю покрито (2026-12-30).
- **Де:** [biology/plants](biology/plants) — 43 нотатки, [зміст розділу](biology/plants/Рослини%20—%20зміст.md). Номер у назві файлу — порядок вивчення.

- **Що таке рослина** (2026-12-30): [01 Що таке рослина.md](biology/plants/01%20Що%20таке%20рослина.md) — ознаки рослин, межі групи, автотрофія, модульний ріст, різноманіття і значення.
- **Рослинна клітина** (2026-12-30): [02 Рослинна клітина.md](biology/plants/02%20Рослинна%20клітина.md) — органели, вакуоля, тургор, плазмодесми, цитоскелет, поділ з фрагмопластом.
- **Клітинна стінка** (2026-12-30): [03 Клітинна стінка.md](biology/plants/03%20Клітинна%20стінка.md) — целюлоза, геміцелюлози, пектини, лігнін, кислотний ріст, експансини, вторинна стінка.
- **Пластиди і геном рослин** (2026-12-30): [04 Пластиди і геном рослин.md](biology/plants/04%20Пластиди%20і%20геном%20рослин.md) — типи пластид, ендосимбіоз, пластом і мітогеном, перенос генів у ядро, материнське успадкування.
- **Меристеми і тканини рослин** (2026-12-30): [05 Меристеми і тканини рослин.md](biology/plants/05%20Меристеми%20і%20тканини%20рослин.md) — апікальні й латеральні меристеми, покривні, механічні, провідні, основні тканини.
- **Корінь** (2026-12-30): [06 Корінь.md](biology/plants/06%20Корінь.md) — зони кореня, ендодерма і пояски Каспарі, бічні корені, кореневі системи, видозміни.
- **Стебло і вторинний ріст** (2026-12-30): [07 Стебло і вторинний ріст.md](biology/plants/07%20Стебло%20і%20вторинний%20ріст.md) — пучки, камбій, деревина і кора, річні кільця, перидерма, видозміни стебла.
- **Лист** (2026-12-30): [08 Лист.md](biology/plants/08%20Лист.md) — будова листка, продихи, жилкування, сонячні й тіньові листки, спектр економіки листка.
- **Водний потенціал** (2026-12-30): [09 Водний потенціал.md](biology/plants/09%20Водний%20потенціал.md) — Ψ і його компоненти, осмос, тургор, плазмоліз, аквапорини, розрахунки.
- **Транспірація і ксилема** (2026-12-30): [10 Транспірація і ксилема.md](biology/plants/10%20Транспірація%20і%20ксилема.md) — когезійно-натяжна теорія, продихи, кавітація, P50, кореневий тиск, гутація.
- **Мінеральне живлення** (2026-12-30): [11 Мінеральне живлення.md](biology/plants/11%20Мінеральне%20живлення.md) — незамінні елементи, гідропоніка, транспортери, симптоми нестач, закон мінімуму, добрива.
- **Флоема і транспорт асимілятів** (2026-12-30): [12 Флоема і транспорт асимілятів.md](biology/plants/12%20Флоема%20і%20транспорт%20асимілятів.md) — ситовидні трубки, гіпотеза Мюнха, навантаження, донори й акцептори, сигнали у флоемі.
- **Світлові реакції фотосинтезу** (2026-12-30): [13 Світлові реакції фотосинтезу.md](biology/plants/13%20Світлові%20реакції%20фотосинтезу.md) — пігменти, Z-схема, ФС II і ФС I, хеміосмос, класичні досліди, фотозахист.
- **Цикл Кальвіна і фотодихання** (2026-12-30): [14 Цикл Кальвіна і фотодихання.md](biology/plants/14%20Цикл%20Кальвіна%20і%20фотодихання.md) — Рубіско, три фази циклу, регуляція світлом, фотодихання і його ціна, крохмаль і сахароза.
- **C4 і CAM-фотосинтез** (2026-12-30): [15 C4 і CAM-фотосинтез.md](biology/plants/15%20C4%20і%20CAM-фотосинтез.md) — кранц-анатомія, підтипи C4, CAM, бухгалтерія енергії, еволюція і поширення.
- **Фотосинтез листка і рослини** (2026-12-30): [16 Фотосинтез листка і рослини.md](biology/plants/16%20Фотосинтез%20листка%20і%20рослини.md) — світлові й A/Ci-криві, модель Фаркуара, посів, рівняння Монтейта, FACE.
- **Дихання рослин** (2026-12-30): [17 Дихання рослин.md](biology/plants/17%20Дихання%20рослин.md) — гліколіз, OPPP, мітохондрії, альтернативна оксидаза, термогенез, дихання росту й підтримки.
- **Азот і сірка** (2026-12-30): [18 Азот і сірка.md](biology/plants/18%20Азот%20і%20сірка.md) — кругообіг азоту, нітратредуктаза, GS/GOGAT, нітрогеназа, уреїди, засвоєння сірки.
- **Вторинний метаболізм** (2026-12-30): [19 Вторинний метаболізм.md](biology/plants/19%20Вторинний%20метаболізм.md) — терпеноїди, фенілпропаноїди, алкалоїди, ціаногенні глікозиди, самозахист, ліки.
- **Ауксин** (2026-12-30): [20 Ауксин.md](biology/plants/20%20Ауксин.md) — відкриття, синтез, полярний транспорт і PIN, TIR1–Aux/IAA–ARF, кислотний ріст, гербіциди.
- **Гібереліни, цитокініни, брасиностероїди** (2026-12-30): [21 Гібереліни, цитокініни, брасиностероїди.md](biology/plants/21%20Гібереліни,%20цитокініни,%20брасиностероїди.md) — GID1–DELLA і зелена революція, фосфореле цитокініну, Agrobacterium, BRI1.
- **Гормони стресу і захисту** (2026-12-30): [22 Гормони стресу і захисту.md](biology/plants/22%20Гормони%20стресу%20і%20захисту.md) — ABA, етилен, жасмонати, саліцилова кислота, стриголактони, пептиди.
- **Сприйняття світла** (2026-12-30): [23 Сприйняття світла.md](biology/plants/23%20Сприйняття%20світла.md) — фітохроми, криптохроми, фототропіни, UVR8, COP1/HY5/PIF, уникнення тіні, годинник.
- **Тропізми і рухи рослин** (2026-12-30): [24 Тропізми і рухи рослин.md](biology/plants/24%20Тропізми%20і%20рухи%20рослин.md) — фото-, гравітропізм і статоліти, гідро- і тигмотропізм, настії, мухоловка, вибухові рухи.
- **Ембріогенез і розвиток органів** (2026-12-30): [25 Ембріогенез і розвиток органів.md](biology/plants/25%20Ембріогенез%20і%20розвиток%20органів.md) — зародок, WUS–CLV3, філотаксис 137,5°, полярність листка, ніша кореня, тотипотентність.
- **Цвітіння** (2026-12-30): [26 Цвітіння.md](biology/plants/26%20Цвітіння.md) — фотоперіодизм, CO/FT і флориген, яровизація і FLC, ідентичність меристеми, модель ABC(E).
- **Насіння, плоди, проростання і старіння** (2026-12-30): [27 Насіння, плоди, проростання і старіння.md](biology/plants/27%20Насіння,%20плоди,%20проростання%20і%20старіння.md) — запаси, спокій, проростання, типи плодів, дозрівання, поширення, старіння й опадання.
- **Життєві цикли і чергування поколінь** (2026-12-30): [28 Життєві цикли і чергування поколінь.md](biology/plants/28%20Життєві%20цикли%20і%20чергування%20поколінь.md) — типи циклів, порівняння ембріофітів, кроки до насіння, цикл покритонасінних, вегетативне розмноження.
- **Водорості** (2026-12-30): [29 Водорості.md](biology/plants/29%20Водорості.md) — ендосимбіози, ціанобактерії, зелені, червоні, бурі, діатомові, динофлагеляти, евтрофікація.
- **Мохоподібні** (2026-12-30): [30 Мохоподібні.md](biology/plants/30%20Мохоподібні.md) — мохи, печіночники, антоцеротові, цикл моху, пойкілогідрія, торфовища.
- **Спорові судинні рослини** (2026-12-30): [31 Спорові судинні рослини.md](biology/plants/31%20Спорові%20судинні%20рослини.md) — перші судинні, стели, плауни, хвощі й папороті, різноспоровість, карбон.
- **Голонасінні** (2026-12-30): [32 Голонасінні.md](biology/plants/32%20Голонасінні.md) — чотири лінії, хвойні, пристосування деревини, цикл сосни, значення.
- **Квітка, запилення і запліднення** (2026-12-30): [33 Квітка, запилення і запліднення.md](biology/plants/33%20Квітка,%20запилення%20і%20запліднення.md) — будова квітки, пилок і зачаток, синдроми запилення, самонесумісність, подвійне запліднення.
- **Систематика покритонасінних** (2026-12-30): [34 Систематика покритонасінних.md](biology/plants/34%20Систематика%20покритонасінних.md) — ранги і номенклатура, APG IV, ANA-ґрада, однодольні й евдикоти, головні родини.
- **Еволюція рослин** (2026-12-30): [35 Еволюція рослин.md](biology/plants/35%20Еволюція%20рослин.md) — шкала часу, вихід на суходіл, рослини і клімат, походження насіння і квітки, подвоєння геномів.
- **Абіотичний стрес** (2026-12-30): [36 Абіотичний стрес.md](biology/plants/36%20Абіотичний%20стрес.md) — сигналізація стресу, ROS, посуха, спека, холод і мороз, засолення, надлишок світла, метали.
- **Імунітет рослин** (2026-12-30): [37 Імунітет рослин.md](biology/plants/37%20Імунітет%20рослин.md) — патогени, PTI/ETI, ефектори, NLR, ген-на-ген, SAR/ISR, РНК-сайленсинг, агрономія.
- **Симбіози рослин** (2026-12-30): [38 Симбіози рослин.md](biology/plants/38%20Симбіози%20рослин.md) — мікориза, загальний симбіотичний шлях, бульбочки й ризобії, ендофіти, мікробіом, паразитичні рослини.
- **Екологія рослин** (2026-12-30): [39 Екологія рослин.md](biology/plants/39%20Екологія%20рослин.md) — життєві форми, популяції, CSR, конкуренція і фасилітація, сукцесія, біоми, NPP, глобальні зміни.
- **Генетика і геноміка рослин** (2026-12-30): [40 Генетика і геноміка рослин.md](biology/plants/40%20Генетика%20і%20геноміка%20рослин.md) — Мендель молекулярно, розміри геномів, транспозони, поліплоїдія, епігенетика, кількісні ознаки, пангеноми.
- **Біотехнологія і селекція рослин** (2026-12-30): [41 Біотехнологія і селекція рослин.md](biology/plants/41%20Біотехнологія%20і%20селекція%20рослин.md) — одомашнення, класична селекція, культура тканин, ГМ-рослини, CRISPR, молекулярна селекція.
- **Методи ботаніки** (2026-12-30): [42 Методи ботаніки.md](biology/plants/42%20Методи%20ботаніки.md) — гербарій, мікроскопія і репортери, вимірювання води і фотосинтезу, ізотопи, мутанти, польові досліди, статистика.
- **Екзамен з біології рослин** (2026-12-30): [43 Екзамен з біології рослин.md](biology/plants/43%20Екзамен%20з%20біології%20рослин.md) — карта курсу, наскрізні ідеї, плани великих відповідей, ключові числа, порівняльні таблиці, пробний екзамен.

## Англійська мова

### Часи англійської

- **Статус:** повністю покрито (2026-12-22).
- **Де:** [languages/English/time](languages/English/time/Часи%20англійської%20—%20зміст.md) — 22 нотатки і зміст; старі нотатки за часами й `Tenses Overview.md` замінені ними.

- **Система часів** (2026-12-22): [01 Система часів.md](languages/English/time/01%20Система%20часів.md) — час і аспект, конструктор із допоміжних, оператор, 12 форм, точка відліку, вибір часу, англійська й українська.
- **Дієслова стану і дії** (2026-12-22): [02 Дієслова стану і дії.md](languages/English/time/02%20Дієслова%20стану%20і%20дії.md) — групи дієслів стану, подвійні значення, have, be being, can see, розмита межа, стан в усіх часах.
- **Present Simple** (2026-12-22): [03 Present Simple.md](languages/English/time/03%20Present%20Simple.md) — звички, факти, розклад, -s і вимова, be, have got, прислівники частоти, питання до підмета.
- **Present Continuous** (2026-12-22): [04 Present Continuous.md](languages/English/time/04%20Present%20Continuous.md) — процес зараз, тимчасове, зміна, домовленість, always, правопис -ing, межа з Present Simple.
- **Present Perfect** (2026-12-22): [05 Present Perfect.md](languages/English/time/05%20Present%20Perfect.md) — п'ять значень, V3, маркери і їхнє місце, gone і been, for і since, BrE і AmE.
- **Present Perfect Continuous** (2026-12-22): [06 Present Perfect Continuous.md](languages/English/time/06%20Present%20Perfect%20Continuous.md) — тривалість до зараз, сліди, підозра, межі з Present Perfect і Present Continuous.
- **Past Simple** (2026-12-22): [07 Past Simple.md](languages/English/time/07%20Past%20Simple.md) — закінчені події, ланцюжок, -ed і вимова, неправильні дієслова, was/were, ввічливість, нереальне теперішнє.
- **Past Continuous** (2026-12-22): [08 Past Continuous.md](languages/English/time/08%20Past%20Continuous.md) — процес у момент, тло і подія, when і while, атмосфера, межа з Past Simple.
- **Past Perfect** (2026-12-22): [09 Past Perfect.md](languages/English/time/09%20Past%20Perfect.md) — минуле в минулому, флешбек, причина, коли потрібен і зайвий, hardly / no sooner, нереальне минуле.
- **Past Perfect Continuous** (2026-12-22): [10 Past Perfect Continuous.md](languages/English/time/10%20Past%20Perfect%20Continuous.md) — процес до моменту в минулому, сліди тоді, межі з сусідніми часами.
- **Used to і would** (2026-12-22): [11 Used to і would.md](languages/English/time/11%20Used%20to%20і%20would.md) — колишні звички і стани, обмеження would, межа з Past Simple, be used to і get used to.
- **Present Perfect чи Past Simple** (2026-12-22): [12 Present Perfect чи Past Simple.md](languages/English/time/12%20Present%20Perfect%20чи%20Past%20Simple.md) — названий час, відкриті й закриті періоди, новини, for в обох часах, живі й мертві, BrE і AmE.
- **Future Simple — will і shall** (2026-12-22): [13 Future Simple — will і shall.md](languages/English/time/13%20Future%20Simple%20—%20will%20і%20shall.md) — will як модальне, рішення, прогноз, обіцянка, відмова, will про теперішнє, shall.
- **Be going to** (2026-12-22): [14 Be going to.md](languages/English/time/14%20Be%20going%20to.md) — намір і прогноз з ознаками, gonna, межі з will і Present Continuous, was going to.
- **Теперішні форми для майбутнього та інші способи** (2026-12-22): [15 Теперішні форми для майбутнього та інші способи.md](languages/English/time/15%20Теперішні%20форми%20для%20майбутнього%20та%20інші%20способи.md) — розклад, домовленість, be about to, be to, be due to, be bound / likely to, система вибору майбутнього.
- **Future Continuous** (2026-12-22): [16 Future Continuous.md](languages/English/time/16%20Future%20Continuous.md) — процес у майбутній момент, «так складеться», ввічливе питання, припущення.
- **Future Perfect** (2026-12-22): [17 Future Perfect.md](languages/English/time/17%20Future%20Perfect.md) — завершено до моменту, by / until / by the time, стани з for, припущення про минуле.
- **Future Perfect Continuous** (2026-12-22): [18 Future Perfect Continuous.md](languages/English/time/18%20Future%20Perfect%20Continuous.md) — тривалість процесу до майбутнього моменту, межі з Future Perfect і Future Continuous.
- **Майбутнє в минулому** (2026-12-22): [19 Майбутнє в минулому.md](languages/English/time/19%20Майбутнє%20в%20минулому.md) — would, was going to, was meeting, was about to, was to have, непряма мова, нездійснені плани.
- **Часи в підрядних часу та умови** (2026-12-22): [20 Часи в підрядних часу та умови.md](languages/English/time/20%20Часи%20в%20підрядних%20часу%20та%20умови.md) — теперішня форма замість will, Present Perfect у підрядному, коли will можливе, минула рамка, умовні.
- **Узгодження часів** (2026-12-22): [21 Узгодження часів.md](languages/English/time/21%20Узгодження%20часів.md) — зсув часів, модальні, коли зсуву немає, слова часу й місця, узгодження поза непрямою мовою.
- **Часи в розповіді і практика** (2026-12-22): [22 Часи в розповіді і практика.md](languages/English/time/22%20Часи%20в%20розповіді%20і%20практика.md) — ролі часів у розповіді, теперішній час в історіях, жанри, алгоритм вибору, помилки україномовних.

### Граматика англійської

- **Статус:** повністю покрито (2026-12-22).
- **Де:** [languages/English/grammar](languages/English/grammar/Граматика%20англійської%20—%20зміст.md) — 23 нотатки і зміст; старі 14 нотаток без номерів замінені ними.

- **Будова речення і порядок слів** (2026-12-22): [01 Будова речення і порядок слів.md](languages/English/grammar/01%20Будова%20речення%20і%20порядок%20слів.md) — позиція замість закінчень, частини мови і члени речення, п'ять схем, два додатки, обов'язковий підмет, місце обставин і прислівників, кальки з української.
- **Питання, заперечення і короткі відповіді** (2026-12-22): [02 Питання, заперечення і короткі відповіді.md](languages/English/grammar/02%20Питання,%20заперечення%20і%20короткі%20відповіді.md) — оператор і do, загальні та спеціальні питання, питання до підмета, непрямі питання, заперечення, короткі відповіді, розділові питання, So do I, наказовий спосіб.
- **Іменники — число, злічуваність, присвійність** (2026-12-22): [03 Іменники — число, злічуваність, присвійність.md](languages/English/grammar/03%20Іменники%20—%20число,%20злічуваність,%20присвійність.md) — злічувані й незлічувані, одиниці виміру, множина і винятки, узгодження з дієсловом, збірні іменники, 's і of, іменник як означення.
- **Артиклі** (2026-12-22): [04 Артиклі.md](languages/English/grammar/04%20Артиклі.md) — логіка a / the / нуль, вимова, установи, географія, загальні твердження про клас, сталі вирази, алгоритм.
- **Кількісні слова і визначники** (2026-12-22): [05 Кількісні слова і визначники.md](languages/English/grammar/05%20Кількісні%20слова%20і%20визначники.md) — some / any, much / many / a lot of, few / a few, little / a little, enough, too, all / most / none of, each / every, both / either / neither, another / other.
- **Займенники** (2026-12-22): [06 Займенники.md](languages/English/grammar/06%20Займенники.md) — особові, присвійні, зворотні, «свій», you and I / me, they в однині, each other, this / that, one / ones.
- **There is і it** (2026-12-22): [07 There is і it.md](languages/English/grammar/07%20There%20is%20і%20it.md) — there is / are у всіх часах і з модальними, it для погоди й часу, попередній підмет і додаток it, it takes, there чи have.
- **Прикметники і прислівники** (2026-12-22): [08 Прикметники і прислівники.md](languages/English/grammar/08%20Прикметники%20і%20прислівники.md) — позиції і порядок прикметників, -ed / -ing, складені, прислівники і пари hard / hardly, дієслова-зв'язки, very / absolutely, so / such, too / enough.
- **Порівняння** (2026-12-22): [09 Порівняння.md](languages/English/grammar/09%20Порівняння.md) — ступені порівняння, неправильні форми, than, as … as, кратні, the … the, -er and -er, найвищий ступінь, less / fewer.
- **Прийменники часу, місця і руху** (2026-12-22): [10 Прийменники часу, місця і руху.md](languages/English/grammar/10%20Прийменники%20часу,%20місця%20і%20руху.md) — at / on / in для часу і місця, for / since / during / by / until, прийменники місця й руху, транспорт, arrive in / at.
- **Залежні прийменники** (2026-12-22): [11 Залежні прийменники.md](languages/English/grammar/11%20Залежні%20прийменники.md) — прикметник / дієслово / іменник + прийменник, дієслово + додаток + прийменник, дієслова без прийменника, пари зі зміною значення.
- **Модальні — здатність, дозвіл, прохання** (2026-12-22): [12 Модальні — здатність, дозвіл, прохання.md](languages/English/grammar/12%20Модальні%20—%20здатність,%20дозвіл,%20прохання.md) — граматика модальних, can / could / be able to / manage, дозвіл, прохання, пропозиції, would like / rather / prefer, шкала ввічливості.
- **Модальні — обов'язок і порада** (2026-12-22): [13 Модальні — обов'язок і порада.md](languages/English/grammar/13%20Модальні%20—%20обов'язок%20і%20порада.md) — must і have to, mustn't і don't have to, need і needn't have, should / ought to / had better, be supposed to, be to, subjunctive.
- **Модальні — імовірність і минуле** (2026-12-22): [14 Модальні — імовірність і минуле.md](languages/English/grammar/14%20Модальні%20—%20імовірність%20і%20минуле.md) — шкала ймовірності, must / can't як висновки, may / might / could, тривалі й перфектні модальні, should have / could have / needn't have.
- **Пасив і каузатив** (2026-12-22): [15 Пасив і каузатив.md](languages/English/grammar/15%20Пасив%20і%20каузатив.md) — be + V3 у всіх часах, коли вживати пасив, два додатки, get-пасив, пасивний інфінітив і герундій, It is said, have sth done, make / let / get sb.
- **Умовні речення** (2026-12-22): [16 Умовні речення.md](languages/English/grammar/16%20Умовні%20речення.md) — шкала реальності, zero / first / second / third / змішані, were, unless / in case / as long as, will після if, інверсія.
- **Wish, if only, would rather, it's time** (2026-12-22): [17 Wish, if only, would rather, it's time.md](languages/English/grammar/17%20Wish,%20if%20only,%20would%20rather,%20it's%20time.md) — wish + Past / Past Perfect / would, if only, wish і hope, would rather, would prefer, it's time, as if, subjunctive.
- **Непряма мова** (2026-12-22): [18 Непряма мова.md](languages/English/grammar/18%20Непряма%20мова.md) — say і tell, зсув часів, займенники й обставини, непрямі питання, накази, дієслова переказу та їхні моделі.
- **Герундій та інфінітив** (2026-12-22): [19 Герундій та інфінітив.md](languages/English/grammar/19%20Герундій%20та%20інфінітив.md) — дієслова з -ing і з to V1, з додатком, без to, stop / remember / try та інші, to як прийменник, інфінітив мети, перфектні й пасивні форми.
- **Означальні підрядні** (2026-12-22): [20 Означальні підрядні.md](languages/English/grammar/20%20Означальні%20підрядні.md) — who / which / that / whose / where / when / what, визначальні й пояснювальні, пропуск сполучника, прийменник, which для речення, скорочення.
- **Сполучники і зв'язність тексту** (2026-12-22): [21 Сполучники і зв'язність тексту.md](languages/English/grammar/21%20Сполучники%20і%20зв'язність%20тексту.md) — сурядні й парні сполучники, although / despite, because / because of, so that, while / during, however і пунктуація, засоби зв'язності, стиль.
- **Фразові дієслова** (2026-12-22): [22 Фразові дієслова.md](languages/English/grammar/22%20Фразові%20дієслова.md) — типи фразових дієслів, правило займенника, значення частинок, найчастіші дієслова, фразові іменники, стиль.
- **Інверсія, емфаза і розщеплені речення** (2026-12-22): [23 Інверсія, емфаза і розщеплені речення.md](languages/English/grammar/23%20Інверсія,%20емфаза%20і%20розщеплені%20речення.md) — it- і what-розщеплення, інверсія після never / not only / hardly / no sooner / only then, умовна інверсія, Here comes, емфатичне do.
