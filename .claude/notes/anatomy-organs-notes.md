---
name: anatomy-organs-notes
description: "DONE 2026-12-19: biology/anatomy/organs — 9 systems, 120 numbered notes, a hub per system + «Органи — зміст», logged in covered.md"
metadata:
  type: project
---

Pro pass over biology/anatomy/organs finished on 2026-12-19. It follows the same conventions as [[anatomy-nervous-notes]].

**Conventions in every note:**
- Section 1 is «Кілька способів зрозуміти…».
- The tail is an extra table, then «Типові помилки в розумінні» (10 rows), then «Шпаргалка».
- Each note ends with 50 tasks and answers.

**Systems and note counts (numbering restarts at 01 in each system):**
- cardiovascular 21
- blood-immune 14
- respiratory 15
- digestive 19
- urinary 9
- endocrine 10
- reproductive 14
- integumentary 7
- sensory 11

**Navigation:**
- Each system has a hub «<Система> — зміст.md» in its root folder; integumentary's hub is «Покривна система — зміст».
- The top-level index is biology/anatomy/organs/«Органи — зміст.md».
- Links use `[[NN Name|Name]]` (`\|` inside table rows) and were rewritten repo-wide, including links from muscles/nervous/skeleton.

**covered.md:** «## Анатомія» has one `###` section per system.

**Gotchas:**
- macOS python3 raised a false "Non-UTF-8 code" SyntaxError on very long Cyrillic source lines. Split long literal lists across several lines.
- The cells notes contain a path link `[[biology/physiology/Терміни]]`. It resolves; it is not broken.

**Why:** the user asked for the organs to be covered professionally, numbered, and logged so they are not revisited.
**How to apply:** do not redo organs; anatomy is now complete (cells, skeleton, muscles, nervous, organs).
