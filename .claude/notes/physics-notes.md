---
name: physics-notes
description: Plan and progress for covering the whole school physics course in physics/ (started 2026-11-24); hub is "Фізика — зміст.md"
metadata:
  type: project
---

User (2026-11-24) asked, after finishing mathematics, to cover the whole school physics program (7–11 grade) in `physics/` "like math": deep explanations from first principles, several ways to understand each concept, 50 tasks with computed answers, go topic after topic without asking.

**Why:** they want deep understanding, not formulas to memorize (`CLAUDE.md`, `CLAUDE.md`, `CLAUDE.md`).

**How to apply:** follow hub `physics/Фізика — зміст.md` (13 sections, statuses готово/стисло/немає; flip after each note). Folders: basics/, mechanics/, molecular/, electrodynamics/, oscillations-waves/, optics/, modern/, astronomy/; the 3 old root notes (Механічний рух, Рівноприскорений рух, Закони Ньютона) were expanded and, at user request 2026-11-24, moved into mechanics/ (user wants old notes placed in the matching topic folder) (remove meta line «Числові приклади перевірені обчисленням.»). Note names are fixed in the hub. Tasks use g = 10 м/с² unless stated. Pipeline: scratchpad `phys/pt.py` = math mt.py with ROOT=physics plus `g3(v, sig)` (3 significant digits, comma) and `sci(v)` (a·10ⁿ). Same template as math (see [[mathematics-notes]]). No commits until asked.

**STATUS:** ALL 56 HUB TOPICS DONE 2026-11-24 (56 notes × 50 tasks, links verified, hub all «готово»). Nothing committed; the 3 moved root notes are staged as git renames. Helpers: phys/flip.sh "<note>" flips hub row (anchored to note column); pt.append_to replaces existing task section (idempotent). Gotcha: system python3 is 3.9 and fails with "Non-UTF-8 code" on very long Cyrillic source lines — write prose with the Write tool and keep python task lines short.
