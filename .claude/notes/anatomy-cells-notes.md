---
name: anatomy-cells-notes
description: "DONE 2026-12-15 — biology/anatomy/cells professional pass: 12 numbered notes + hub «Клітина — зміст», logged in covered.md under «## Анатомія»"
metadata:
  type: project
---

On 2026-12-15 the user asked to check biology/anatomy/cells and cover it fully at the professional level, numbered, and logged in covered.md so it is never regenerated.

Result: `biology/anatomy/cells/` has 01 Клітина — огляд … 12 Тканини — огляд (git mv; wikilinks rewritten vault-wide as `[[NN Name|Name]]`, `\|` in tables) plus a new note «10 Пошкодження, адаптація і загибель клітин» and the hub «Клітина — зміст.md» (the old «Зміст розділу» table in the overview was replaced by a link to it). Each note got «Кілька способів зрозуміти» (section 1 or 2), «Типові помилки», «Шпаргалка», exactly 50 tasks with answers in the old anatomy format (`**N.**` questions, `### Відповіді` numbered list). Numeric answers were computed with python3; facts were checked and fixed (Rayleigh vs Abbe, membrane thickness ratio, ionized Ca²⁺ 1.2 mM → E(Ca) ≈ +125 mV, Gurdon used tadpole gut nuclei, apocrine sweat glands are mostly merocrine).

**Why:** same professional-coverage standard as math and programming (`CLAUDE.md`, `CLAUDE.md`, `CLAUDE.md`).

**How to apply:** other anatomy folders (skeleton, muscles, nervous, organs) still use the 2026-11 format: unnumbered, Q&A without «Кілька способів» — candidates for the same pass if the user asks. When adding sections to old notes, shift `## N.` numbers and update in-text «розд. N» refs, including ones in biology/physiology/ notes that point to «Клітина і мембрана».
