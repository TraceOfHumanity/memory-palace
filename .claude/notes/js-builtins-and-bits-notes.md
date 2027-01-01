---
name: js-builtins-and-bits-notes
description: DONE 2026-12-12 — console/date/math JS notes + computer-science/architecture 01–08 (gates added 2026-12-20); layout, jtool pipeline, Temporal caveats
metadata:
  type: project
---

On 2026-12-12 these old single-file notes were replaced by numbered courses, each note with 50 run-verified tasks:
- `computer-science/programming/js/common/console/` — 01 methods, 02 node console + util.inspect, hub «Консоль у JavaScript — зміст.md»
- `computer-science/programming/js/common/date/` — 01 model, 02 parsing/formatting, 03 arithmetic/TZ/DST, 04 Temporal, hub «Дата й час у JavaScript — зміст.md»
- `computer-science/programming/js/common/math/` — 01 Math object, 02 floating point, 03 random numbers, hub «Math у JavaScript — зміст.md»
- bitwise moved out of JS into top-level `computer-science/architecture/` (user asked). On 2026-12-20 the old «01 Логічні елементи» was split into a gates series 01 Сигнали і логічні рівні, 02 Булева алгебра для вентилів, 03 Базові логічні вентилі, 04 Перетворення вентилів, 05 Від вентилів до схем (old file git rm'd, links remapped to 03); number notes renumbered to 06 Представлення чисел, 07 Бітові операції, 08 Бітові трюки (06–08 still lack the «Кілька способів» section). Hub «Архітектура комп'ютера — зміст.md». Next planned topics: ALU, register file and memory, CPU, ISA.

**Why:** the user wants topics covered at a professional level and logged in covered.md; bits belong to general CS, not to JS.

**How to apply:** build with the jtool pipeline ([[js-data-structures]]). For computer-science/architecture notes: `OUT=.../memory-palace/computer-architecture`, name = the filename without .md (e.g. "06 Представлення чисел"). Gate notes 03–05 use small JS gate models run with node; boolean answers checked by Python truth-table brute force. C/Python snippets are norun blocks verified by hand (clang, python3 3.9 has no `int.bit_count`). Date notes set `process.env.TZ = "Europe/Kyiv"`; Temporal needs `V8FLAGS=--harmony-temporal` (jtool reads that env var). Node 24's Temporal lags the spec: no `timeZoneId`, no `yearOfWeek`, `Instant.until` with days throws. ICU names Kyiv "Europe/Kiev". Random-number tasks use seeded `mulberry32` for deterministic output.
