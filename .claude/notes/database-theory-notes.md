---
name: database-theory-notes
description: Deep database theory course in computer-science/databases/theory — 23 notes + hub, done 2027-01-01; runner, shared files, facts that were corrected by running
---

Курс «Теорія баз даних»: 23 нотатки + зміст, 207 задач. Замінив три оглядові нотатки від 2026-12-25 (видалено, посилання переведено).

**Поділ тем:** практика PostgreSQL/SQLite/MongoDB — у своїх курсах; реплікація, консенсус, шардинг, 2PC — у `distributed-systems`; диски й файлова система — в `operating-systems/15–17`.

**Як запускали:** тимчасовий `nb.mjs`: блоки `js run` (Node 24), `sql run` (`/usr/bin/sqlite3 -init /dev/null -box :memory:`), `lang file NAME` — файл, спільний для нотатки; рядок `<!--use NN file-->` бере файл з іншої нотатки. Пакетів не треба: звіряння проєкту — з вбудованим `node:sqlite`.

**Спільні файли:** keys (01), algebra (02), fds (03), normal (04), datalog (06), pool (08), btree (09), extendible (10), lsm (12), external (13), joins (14), volcano/vector/compile (15), optimizer (17), schedule (18), locks (19), mvcc (20), aries (21), disk/pager/codec/tree/crash (22), sql/eval/plan/database/versus (23).

**Пастки:**

- `node:sqlite` `.all()` губить стовпці з однаковими іменами — `statement.setReturnArrays(true)`.
- `structuredClone` перетворює `Buffer` на `Uint8Array` без `equals`.
- Зіпсована база може дати дерево з колом: обхід обмежувати.
- `update` у сторінці зі слотами: якщо новий рядок не вмістився, старий повертати лише після ущільнення.
- SSI: сусідів по rw-стрілках треба тримати множинами й чистити після скасування, інакше гинуть обидві транзакції.
- Чисто арифметичні «випадкові» дані (i * p % n) корелюють між стовпцями — брати генератор.

**Перевірено:** B⁺-дерево, LSM, сторінка, з'єднання, групування — проти простої моделі; оптимізатор — проти повного перебору; 2PL і SSI — 0 порушень; ARIES — 10 000 аварій; проєкт — 43 200 випадкових інструкцій проти SQLite без розбіжностей, 1293 обриви живлення без втрат.

**Не запускали:** PostgreSQL, InnoDB, RocksDB, DuckDB — твердження про них з документації та статей.
