# Покриті теми

Теми, знання з яких повністю покриті нотатками на професійному рівні: є докладне пояснення, «Кілька способів зрозуміти», «Типові помилки», шпаргалка й 50 перевірених задач у кожній нотатці. До генерації цих тем не повертатися.

## Програмування

### NestJS

- **Статус:** повністю покрито (2026-12-09).
- **Де:** [programming/js/node/nest](programming/js/node/nest/NestJS%20—%20зміст.md) — 30 нотаток і зміст.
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
- **Де:** [programming/js/common/data-structures](programming/js/common/data-structures/Структури%20даних%20—%20зміст.md) — 28 нотаток і зміст з порядком вивчення.

Кожна структура нижче покрита повністю: пояснення, «Кілька способів зрозуміти», «Типові помилки», шпаргалка й 50 перевірених задач.

- **Array** (2026-12-11): [Array.md](programming/js/common/data-structures/Array/Array.md) — створення, `length` і дірки, мутуючі й копіюючі методи, пошук, обхід, групування, копіювання, array-like, підкласи, види елементів V8, складність.
- **TypedArray, ArrayBuffer, DataView** (2026-12-11): [TypedArray.md](programming/js/common/data-structures/Array/TypedArray.md) — типи й перетворення значень, представлення буфера, `subarray` і `set`, resizable і transfer, порядок байтів, `TextEncoder`/`TextDecoder`, `Buffer`, `SharedArrayBuffer` і `Atomics`, графіка й пам'ять.
- **String** (2026-12-11): [String.md](programming/js/common/data-structures/String/String.md) — примітив і обгортка, незмінність, UTF-16, кодові точки й графеми, нормалізація, шаблони й теги, пошук, заміна, розбиття, порівняння через `Intl.Collator`, перетворення, rope і продуктивність.
- **Object** (2026-12-11): [Object.md](programming/js/common/data-structures/Object/Object.md) — створення, ключі та їхній порядок, доступ і перевірки, дескриптори, перелік властивостей, прототипи, `freeze`/`seal`, копіювання й злиття, prototype pollution, порівняння, `Symbol.toPrimitive` і `toJSON`, `Object` проти `Map`, форми V8.
- **Map** (2026-12-11): [Map.md](programming/js/common/data-structures/Map/Map.md) — API, SameValueZero, порядок і живі ітератори, перетворення й JSON, `Map.groupBy`, `Map` проти `Object`, внутрішня хеш-таблиця V8, сильні посилання, підкласи, LRU, мемоізація, мультимапа, двобічна мапа.
- **Set** (2026-12-11): [Set.md](programming/js/common/data-structures/Set/Set.md) — API, SameValueZero, порядок і живі ітератори, дедуплікація, алгебра множин ES2025 і set-like аргументи, `Set` проти масиву, методи ітераторів, підписники, ковзне вікно, індекси тегів, топологічне сортування.
- **WeakMap** (2026-12-11): [WeakMap.md](programming/js/common/data-structures/WeakMap/WeakMap.md) — API і допустимі ключі, слабкі посилання й ефемерони, чому немає `size` та ітерації, приватні дані, кеші за об'єктом, відвідані вузли, кеш проксі, `Map` проти `WeakMap` за пам'яттю, реалізація у V8, тестування з `--expose-gc`.
- **WeakSet** (2026-12-11): [WeakSet.md](programming/js/common/data-structures/WeakSet/WeakSet.md) — API і допустимі елементи, слабкі посилання, брендування проти `instanceof` і `#brand in obj`, захист від повторної обробки й реентерабельності, виявлення циклів, позначки проксі, `WeakSet` проти `Set` і `WeakMap`.
- **WeakRef і FinalizationRegistry** (2026-12-11): [WeakRef.md](programming/js/common/data-structures/WeakRef/WeakRef.md) — `deref` і KeepDuringJob, реєстрація й скасування, відсутність гарантій колбеків, кеш слабких значень, ітерована слабка множина, слабкі слухачі, детектор витоків, `using`, `await using`, `DisposableStack`.
- **Symbol** (2026-12-11): [Symbol.md](programming/js/common/data-structures/Symbol/Symbol.md) — створення і рівність, заборона неявних перетворень, символьні ключі та їхня видимість, приватність проти `#private`, глобальний реєстр, усі well-known symbols (`iterator`, `asyncIterator`, `toPrimitive`, `toStringTag`, `hasInstance`, `species`, `isConcatSpreadable`, рядкові протоколи, `dispose`), символи в проксі, перелічення.
- **Ітератори** (2026-12-11): [iterator.md](programming/js/common/data-structures/iterator/iterator.md) — протоколи iterable та iterator, власні ітератори, споживачі, вбудовані ітератори й живий обхід масиву, одноразовість, закриття через `return()`, лінивість, Iterator helpers ES2025, `Iterator.from`, асинхронна ітерація, `Array.fromAsync`, продуктивність.
- **Генератори** (2026-12-11): [Generator.md](programming/js/common/data-structures/Generator/Generator.md) — `function*` і стани генератора, двобічний `next(value)`, `return()`/`throw()`/`finally`, `yield*` і делегування, генератори як ітератори, нескінченні послідовності, скінченні автомати й push-парсери, запускач у стилі `co`, асинхронні генератори, обмеження й продуктивність.
- **Proxy і Reflect** (2026-12-11): [Proxy.md](programming/js/common/data-structures/Proxy/Proxy.md) — усі 13 пасток і відповідні функції `Reflect`, `receiver` і геттери, інваріанти, обмеження (ідентичність, внутрішні слоти, `#private`), відкличні проксі, валідація, реактивність, віртуальні й ліниві об'єкти, моки й шпигуни, мембрани, продуктивність.
- **Стек** (2026-12-11): [Stack.md](programming/js/common/data-structures/Stack/Stack.md) — LIFO-інтерфейс, реалізації на масиві, класі, зв'язному списку (персистентний стек) і типізованому масиві, амортизована складність, стек викликів і заміна рекурсії явним стеком, дужки, RPN і сортувальна станція, undo/redo, монотонний стек, min/max-стек, DFS, лабіринти.
- **Черга і дек** (2026-12-11): [Queue.md](programming/js/common/data-structures/Queue/Queue.md) — FIFO-інтерфейс, пастка `shift`, реалізації (індекс голови з ущільненням, зв'язний список, кільцевий буфер, два стеки), дек на кільцевому буфері й двозв'язному списку, монотонний дек і ковзний максимум, черги event loop (мікро/макрозадачі, `nextTick`, ESM проти CommonJS), BFS і мультиджерельний BFS, обмеження паралельності, асинхронна черга, rate limiter.
- **Зв'язний список** (2026-12-11): [LinkedList.md](programming/js/common/data-structures/LinkedList/LinkedList.md) — модель вузлів, масив проти списку, клас з `push`/`unshift`/`shift`/`pop`/`insert`/`removeAt`/`reverse` та ітератором, порядок переставлення посилань, рекурсія проти циклу, пам'ять і продуктивність у V8, застосування (прототипи, Fiber, LRU, ланцюжки хеш-таблиць).
- **Різновиди зв'язних списків** (2026-12-11): [LinkedList-variants.md](programming/js/common/data-structures/LinkedList/LinkedList-variants.md) — сторожові вузли, двозв'язний список зі сторожами (`link`/`unlink`, видалення за дескриптором, LRU), кільцевий список і задача Йосифа, незмінний список зі спільними хвостами й незмінна черга, розгорнутий список, самоорганізовані списки, багаторівневі списки й копіювання з `random`.
- **Алгоритми на зв'язних списках** (2026-12-11): [LinkedList-algorithms.md](programming/js/common/data-structures/LinkedList/LinkedList-algorithms.md) — прийоми (сторож, повільний і швидкий вказівники, відставання на k, розворот, злиття), середина, цикл Флойда з входом і довжиною, n-й з кінця, розворот цілого списку, відрізка й груп по k, злиття двох і k списків (турнір, купа), сортування злиттям рекурсивне й знизу вгору, перетин, паліндром з відновленням, префіксні суми на списках.
- **Хеш-таблиця** (2026-12-11): [HashTable.md](programming/js/common/data-structures/HashTable/HashTable.md) — хеш-функції (поліноміальна, FNV-1a, `Math.imul`, складені ключі), рівномірність і лавинний ефект, парадокс днів народження, ланцюжки й відкрита адресація (лінійне, квадратичне, подвійне хешування, надгробки), коефіцієнт заповнення й перехешування, рівність ключів у `Map`/`Set`, устрій `Map`/об'єктів у V8, hash flooding і випадкове зерно, консистентне хешування, класичні задачі на хеш-таблиці.
- **Купа і черга з пріоритетом** (2026-12-11): [Heap.md](programming/js/common/data-structures/Heap/Heap.md) — властивість купи, дерево в масиві, просіювання вгору й вниз, heapify за O(n), черга з пріоритетом з компаратором і стабільністю, top-k, злиття k послідовностей, медіана потоку й ковзного вікна, Дейкстра з лінивим видаленням, пірамідальне сортування, індексована купа (decrease-key), d-арні купи, таймери, коди Хаффмана.
- **Двійкові дерева і BST** (2026-12-11): [BinaryTree.md](programming/js/common/data-structures/BinaryTree/BinaryTree.md) — термінологія (висота, глибина, повне, завершене, ідеальне), представлення, обходи (прямий, симетричний, зворотний, у ширину, ітеративні, Морріс), рекурсивні властивості (розмір, діаметр, симетрія, LCA), BST: пошук, вставка, видалення з наступником, floor/ceil, діапазони, k-й елемент, перевірка BST, виродження й побудова з відсортованого масиву, серіалізація, TreeMap, ранги з розмірами піддерев, AST.
- **AVL-дерево** (2026-12-11): [BinaryTree-AVL.md](programming/js/common/data-structures/BinaryTree/BinaryTree-AVL.md) — висота й баланс-фактор, оцінка 1.44 log n через дерева Фібоначчі, обертання й чотири випадки (LL, RR, LR, RL), вставка (≤ 1 виправлення) і видалення (каскад обертань), порівняння з червоно-чорним, доповнення вузлів (розмір, ранг, k-й), персистентне AVL, мультимножина з медіаною ковзного вікна.
- **Червоно-чорне дерево** (2026-12-11): [BinaryTree-RedBlack.md](programming/js/common/data-structures/BinaryTree/BinaryTree-RedBlack.md) — п'ять правил, чорна висота й оцінка 2 log(n+1), реалізація CLRS з NIL-вартовим, вставка (дядько: перефарбування, трикутник, лінія), видалення (чотири випадки брата), зв'язок з 2-3-4 деревом, LLRB, порівняння з AVL, доповнення розмірами, стрес-тести.
- **B-дерево і B+-дерево** (2026-12-11): [B-Tree.md](programming/js/common/data-structures/B-Tree/B-Tree.md) — властивості й мінімальний ступінь t, висота log_t n, пошук, вставка з превентивним розщепленням, видалення (позичання, злиття, попередник/наступник), B+-дерево зі зв'язаними листами й діапазонами, сторінки диска і розгалуження, масове завантаження, модель дискового кешу, зв'язок з 2-3-4 і червоно-чорним деревом.
- **Граф** (2026-12-11): [Graph.md](programming/js/common/data-structures/Graph/Graph.md) — термінологія, представлення (список суміжності, матриця, список ребер, CSR), клас Graph (орієнтований/неорієнтований, ваги), BFS і DFS, компоненти, цикли (батько, три кольори), топологічне сортування, двочастковість, мости, сильна зв'язність, неявні графи (сітки, слова, стани), Дейкстра з купою, клонування графа, порядок збирання монорепозиторію.
- **LRU-кеш** (2026-12-11): [LRU-cache.md](programming/js/common/data-structures/LRU-cache/LRU-cache.md) — LRU на `Map` і на хеш-таблиці з двозв'язним списком, політики витіснення (FIFO, LFU, TTL, CLOCK, 2Q, ARC, W-TinyLFU), сканування і алгоритм Беладі, мемоізація, тиснява кешу й дедуплікація промісів, `WeakMap`/`WeakRef`-кеші, LFU за O(1), кеш з обмеженням розміру, асинхронний кеш з TTL, 2Q.
- **Список із пропусками (skip list)** (2026-12-12): [SkipList.md](programming/js/common/data-structures/SkipList/SkipList.md) — рівні-«експрес-лінії», випадкова висота і параметр p, пошук з масивом update, вставка й видалення, оцінка O(log n) в середньому, діапазони, індексований skip list (ранг, k-й елемент), Redis ZSET, MemTable у LSM, конкурентність, порівняння з деревами, злиття за O(n + m).
- **Фільтр Блума** (2026-12-12): [BloomFilter.md](programming/js/common/data-structures/BloomFilter/BloomFilter.md) — бітовий масив і k хешів, «точно немає / можливо, є», подвійне хешування, FNV-1a з фіналізатором, формули m, k і похибки, переповнення й масштабований фільтр, об'єднання OR, LSM-сховища, кеш одного попадання, лічильний і розділений фільтри, Count-Min Sketch.

### Регулярні вирази

- **Статус:** повністю покрито (2026-12-12).
- **Де:** [programming/regex](programming/regex/Регулярні%20вирази%20—%20зміст.md) — 13 нотаток і зміст з порядком вивчення; стара нотатка `Regex.md` замінена ними.

- **Основи і рушій** (2026-12-12): [01-basics-and-engine.md](programming/regex/01-basics-and-engine.md) — шаблон і збіг, літерали й метасимволи, екранування і `RegExp.escape`, п'ять правил рушія, трасування пошуку, рушії з поверненням і автоматні, як писати й перевіряти шаблон.
- **Класи символів** (2026-12-12): [02.1-character-classes.md](programming/regex/02.1-character-classes.md) — набори й діапазони, заперечення, `\d \w \s`, крапка, коди символів, `\p{…}` і писемності, операції над множинами з `v`, класи й регістр.
- **Якорі та межі** (2026-12-12): [02.2-anchors-and-boundaries.md](programming/regex/02.2-anchors-and-boundaries.md) — `^ $`, прапорець `m` і `\r\n`, `\b \B`, порожні збіги, `y` як якір до позиції, абсолютні якорі інших мов, якорі й продуктивність.
- **Квантифікатори** (2026-12-12): [02.3-quantifiers.md](programming/regex/02.3-quantifiers.md) — шість форм, жадібні й ліниві, заперечний клас замість лінивого, квантифікатори й групи, порожні ітерації, емуляція атомарних груп і посесивних, вартість повернення.
- **Групи і альтернація** (2026-12-12): [03.1-groups-and-alternation.md](programming/regex/03.1-groups-and-alternation.md) — захоплювальні, незахоплювальні, іменовані й дубльовані імена, зворотні посилання, альтернація і порядок гілок, модифікатори `(?i:…)`, групи в `split`.
- **Lookaround** (2026-12-12): [03.2-lookaround.md](programming/regex/03.2-lookaround.md) — lookahead і lookbehind, кілька умов, межі з lookaround, групи всередині, пастки `\15`, продуктивність, підтримка в інших рушіях.
- **Прапорці** (2026-12-12): [04-flags.md](programming/regex/04-flags.md) — `g i m s u v y d`, взаємодія прапорців, `lastIndex`, регістр в Unicode, індекси груп, правила вибору.
- **API JavaScript** (2026-12-12): [05-javascript-api.md](programming/regex/05-javascript-api.md) — `exec`, `test`, `lastIndex`, `match`, `matchAll`, `search`, `replace`/`replaceAll` і функції заміни, `split`, протокол `Symbol.*`, властивості й створення `RegExp`.
- **Unicode** (2026-12-12): [06-unicode.md](programming/regex/06-unicode.md) — кодові точки й `u`, властивості й писемності, нормалізація, регістр, емодзі, графемні кластери й `Intl.Segmenter`, невидимі символи, гомогліфи.
- **Продуктивність і ReDoS** (2026-12-12): [07-performance-and-redos.md](programming/regex/07-performance-and-redos.md) — катастрофічне повернення, три вразливі патерни, виявлення й виправлення, лінійний рушій V8, обмеження вводу й тайм-аути, загальна продуктивність.
- **Діалекти і командний рядок** (2026-12-12): [08-dialects-and-cli.md](programming/regex/08-dialects-and-cli.md) — POSIX BRE/ERE і найдовший збіг, PCRE, Python `re`, RE2, `grep`, `sed`, `awk`, однорядкові програми Perl, екранування в shell, таблиці перекладу шаблонів.
- **Рецепти валідації** (2026-12-12): [09.1-validation-recipes.md](programming/regex/09.1-validation-recipes.md) — email, URL, дати й час, числа й діапазони, IPv4/IPv6/CIDR/MAC/домени, UUID, semver, slug, телефони з нормалізацією, картки й алгоритм Луна, паролі, збирання валідатора.
- **Розбір і токенізація** (2026-12-12): [09.2-parsing-and-tokenizing.md](programming/regex/09.2-parsing-and-tokenizing.md) — метод побудови шаблону, журнали й багаторядкові записи, ключ–значення, INI, заголовки, CSV з лапками, sticky-токенізатор і калькулятор, шаблони, markdown, перетворення тексту.

### Продуктивність JavaScript

- **Статус:** повністю покрито (2026-12-12).
- **Де:** [programming/js/performance](programming/js/performance/Продуктивність%%20JavaScript%%20—%%20зміст.md) — 16 нотаток і зміст з порядком вивчення; 13 старих нотаток замінені ними, посилання з інших нотаток оновлено.

- **Вимірювання і профілювання** (2026-12-12): [01-measuring-and-profiling.md](programming/js/performance/01-measuring-and-profiling.md) — правила оптимізації, годинники, пастки мікробенчмарків, харнес, `perf_hooks` і гістограми, пам'ять, CPU-профілі, трасування V8, браузерні інструменти, методологія.
- **Конвеєр V8 і спекуляція** (2026-12-12): [02-v8-pipeline-and-speculation.md](programming/js/performance/02-v8-pipeline-and-speculation.md) — Ignition, Sparkplug, Maglev, TurboFan, байткод, зворотний зв'язок про типи, запобіжники, деоптимізація, OSR, звільнення байткоду, що заважає оптимізації.
- **Приховані класи** (2026-12-12): [03.1-hidden-classes.md](programming/js/performance/03.1-hidden-classes.md) — переходи форм, зміщення і сховища властивостей, представлення полів, словниковий режим, літерали й класи, прототипи, `%DebugPrint`.
- **Inline caching** (2026-12-12): [03.2-inline-caching.md](programming/js/performance/03.2-inline-caching.md) — стани IC (мономорфний, поліморфний до 4 форм, мегаморфний), види IC, властивості прототипу, геттери і проксі, `--log-ic`.
- **Поліморфні виклики** (2026-12-12): [03.3-polymorphic-call-sites.md](programming/js/performance/03.3-polymorphic-call-sites.md) — зворотний зв'язок про виклик, методи й колбеки, вбудовування до 4 поліморфних цілей, методи масивів, `call`/`apply`/`bind`, конструктори.
- **Стабільність типів і види елементів** (2026-12-12): [03.4-type-stability-and-elements.md](programming/js/performance/03.4-type-stability-and-elements.md) — Smi (32-біт у Node) і HeapNumber, однобічні переходи видів елементів, дірки, типізовані масиви.
- **Розмір функцій і вбудовування** (2026-12-12): [04.1-function-size-and-inlining.md](programming/js/performance/04.1-function-size-and-inlining.md) — розмір байткоду, ліміти 460 байт і бюджет 920, що блокує і що не блокує вбудовування, глибина, перевірка через `--trace-turbo-inlining`.
- **Escape analysis** (2026-12-12): [04.2-escape-analysis.md](programming/js/performance/04.2-escape-analysis.md) — втеча об'єктів, усунення алокацій у TurboFan, матеріалізація при деоптимізації, що заважає і що не заважає, рядки й дати.
- **Оптимізація алокацій** (2026-12-12): [04.3-allocation-optimization.md](programming/js/performance/04.3-allocation-optimization.md) — скільки коштує алокація, формула росту масивів, попереднє виділення, квадратичне копіювання, повторне використання буферів, пули, вимірювання через `--trace-gc`.
- **Збирач сміття** (2026-12-12): [05.1-gc-patterns.md](programming/js/performance/05.1-gc-patterns.md) — будова купи, Scavenger і Mark-Compact, бар'єр запису, ліміти Node.js, середній вік об'єктів, патерни, дружні до збирача, `--trace-gc-nvp`.
- **Витоки пам'яті** (2026-12-12): [05.2-memory-leaks.md](programming/js/performance/05.2-memory-leaks.md) — кеші, слухачі й `AbortSignal`, таймери, спільний контекст замикань, проміси, SlicedString, методика трьох знімків купи, шляхи утримання.
- **Оптимізація циклів** (2026-12-12): [06.1-loop-optimization.md](programming/js/performance/06.1-loop-optimization.md) — OSR і чому `for…of` в OSR-коді повільніший, форми циклів, ітератори й генератори, злиття проходів, прихована квадратичність, кеш процесора, кілька акумуляторів.
- **Передбачення переходів** (2026-12-12): [06.2-branch-prediction.md](programming/js/performance/06.2-branch-prediction.md) — конвеєр і спекулятивне виконання, передбачувані шаблони, безгалузевий код (маски, `Math.max` для double), таблиці, непрямі переходи, безгалузевий бінарний пошук.
- **Рядки і конкатенація** (2026-12-12): [06.3-string-concatenation.md](programming/js/performance/06.3-string-concatenation.md) — представлення рядків у V8, ropes і сплющення, пастка читання рядка, що росте, пам'ять ropes, ключі `Map`, ліміт довжини, побудова великого тексту і потоки.
- **Цикл подій і асинхронність** (2026-12-12): [07.1-event-loop-and-async.md](programming/js/performance/07.1-event-loop-and-async.md) — черги задач і мікрозадач, блокування і `monitorEventLoopDelay`/ELU, розбиття задач, конкурентність і пули, скасування, вартість `await`, worker-потоки і `transfer`.
- **Layout thrashing і рендеринг** (2026-12-12): [07.2-dom-layout-thrashing.md](programming/js/performance/07.2-dom-layout-thrashing.md) — конвеєр style–layout–paint–composite, вимушений layout і його квадратичність, планувальник read/write, rAF, дешеві властивості, вставка вузлів, віртуалізація, спостерігачі.

### Git

- **Статус:** повністю покрито (2026-12-12).
- **Де:** [programming/git](programming/git/Git%20—%20зміст.md) — 15 нотаток і зміст з порядком вивчення; стара нотатка `Git.md` замінена ними. Усі сценарії bash виконано реальним Git 2.54 з відтворюваними хешами.

- **Налаштування** (2026-12-12): [01-setup-and-config.md](programming/git/01-setup-and-config.md) — що таке Git, рівні конфігурації, умовні включення, ідентичність автора, псевдоніми, `init` і `clone`, змінні середовища.
- **Знімки і базовий цикл** (2026-12-12): [02-snapshots-and-workflow.md](programming/git/02-snapshots-and-workflow.md) — три області, стани файлів, `status`, `add -p`, `commit` і `--amend`, `diff`, `.gitignore`.
- **Модель об'єктів** (2026-12-12): [03-object-model.md](programming/git/03-object-model.md) — blob, tree, commit, tag, коміт вручну, посилання й `packed-refs`, вільні об'єкти й пакети, досяжність, індекс.
- **Історія і diff** (2026-12-12): [04-history-and-diff.md](programming/git/04-history-and-diff.md) — `log` і формати, ревізії й діапазони, пошук в історії, режими `diff`, `blame`, `log -L`.
- **Скасування змін** (2026-12-12): [05-undoing-changes.md](programming/git/05-undoing-changes.md) — `restore`, режими `reset`, `revert` і revert злиття, `clean`, reflog і сценарії відновлення.
- **Гілки** (2026-12-12): [06.1-branches.md](programming/git/06.1-branches.md) — створення й перемикання, detached HEAD, перейменування й видалення, upstream, ahead/behind.
- **Злиття і конфлікти** (2026-12-12): [06.2-merging-and-conflicts.md](programming/git/06.2-merging-and-conflicts.md) — fast-forward, тристороннє злиття, стратегії й опції, розв'язання конфліктів, `rerere`.
- **Rebase і cherry-pick** (2026-12-12): [06.3-rebase-and-cherry-pick.md](programming/git/06.3-rebase-and-cherry-pick.md) — інтерактивний rebase, fixup і autosquash, `--onto`, `--rebase-merges`, `--update-refs`, `range-diff`, `git cherry`.
- **Віддалені репозиторії** (2026-12-12): [07-remotes.md](programming/git/07-remotes.md) — remote і refspec, `fetch` і prune, режими `pull`, `push` і `--force-with-lease`, теги на сервері, форки, дзеркала, SSH і HTTPS.
- **Stash, теги, worktree** (2026-12-12): [08-stash-tags-worktrees.md](programming/git/08-stash-tags-worktrees.md) — stash і його будова, відновлення сховків, теги й сортування версій, підписи SSH, worktree.
- **Пошук помилок і патчі** (2026-12-12): [09-debugging-and-patches.md](programming/git/09-debugging-and-patches.md) — `bisect` вручну, `run`, терміни й replay, `format-patch`/`am`/`apply`, `bundle`, `archive`, `notes`.
- **Процеси і коміти** (2026-12-12): [10-workflows-and-commits.md](programming/git/10-workflows-and-commits.md) — повідомлення й трейлери, Conventional Commits, атомарні коміти, моделі гілок, злиття PR, SemVer і changelog, `.mailmap`, backport.
- **Хуки й атрибути** (2026-12-12): [11-hooks-attributes-config.md](programming/git/11-hooks-attributes-config.md) — клієнтські й серверні хуки, `core.hooksPath`, `.gitattributes`, кінці рядків, драйвери diff і merge, фільтри clean/smudge, переносимість.
- **Внутрішня будова і обслуговування** (2026-12-12): [12.1-internals-and-maintenance.md](programming/git/12.1-internals-and-maintenance.md) — пакети й дельти, `gc` і reflog, `maintenance`, commit-graph, multi-pack-index, bitmaps, `fsck`, великі об'єкти, переписування історії, `replace`, SHA-256 і reftable.
- **Підмодулі і великі репозиторії** (2026-12-12): [12.2-submodules-and-large-repos.md](programming/git/12.2-submodules-and-large-repos.md) — підмодулі, subtree, неглибокі й часткові клони, sparse-checkout, Git LFS, `scalar`.

### Vim

- **Статус:** шпаргалка і практика (2026-12-12).
- **Де:** [programming/vim](programming/vim/Vim%20—%20зміст.md) — шпаргалка, перенесена з Obsidian і доповнена, та 10 модулів вправ (149 задач, кожен розв'язок перевірено в Neovim 0.12) зі скриптами `check.py` і `reset.sh`.

- **Шпаргалка і план** (2026-12-12): [vim-cheatsheet.md](programming/vim/vim-cheatsheet.md) — граматика оператор + об'єкт, рухи, текстові об'єкти, повтор, регістри, візуальний блок, пошук і заміна з регулярними виразами Vim, Ex-команди з діапазонами, макроси, LSP; план навчання на 6–8 тижнів.
- **Вправи** (2026-12-12): [practice](programming/vim/practice/) — рух, текстові об'єкти, вставка, повтор крапкою, блоки, заміна, регістри, макроси, Ex-команди, рефакторинг; простий текст і код JS/Python.
