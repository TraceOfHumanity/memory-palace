---
name: math-professional-pass
description: "Started 2026-12-23: professional pass over ALL math sections not in covered.md; full topic program with gaps, pipeline, progress"
metadata:
  type: project
---

User (2026-12-23): take every math topic not yet covered, one after another, cover it in maximum detail, and add new notes wherever something is missing for understanding. "Covered" = listed in covered.md. Go on without asking between topics (`CLAUDE.md`).

**Why:** the older notes have 50 tasks but are shorter than the geometry/fractions level and whole topics are missing.

**How to apply:** per section: number notes in study order, deepen old ones in place (keep the user's own text and old 50 tasks, add «Рівень 6» with 10 tasks, tables «Типові помилки», «Коротко»), split overloaded notes, write missing ones (50 new tasks, answers asserted in Python), section hub `X — зміст.md`, main hub table, covered.md section under «## Математика», relink the vault. Style in these folders: «ви». No commits.

**Pipeline:** scratchpad `math/`: `mt.py` (Tasks L/K/C, Doc(rel).sub/before/after_all/save, put checks tables and section numbering), one `fNN.py` per note, `links.py` (relink(map), check(sub)), `hub.py` section(...) builds hub + main hub table + covered.md; `secN.py` per section. Escape `|` in table cells.

**Program (• = new note):**
- 0 foundations — DONE 2026-12-23 (11 notes + «Основи — зміст»; Основи.md became 01 Число і множини; induction split out; new 09 Відношення, 10 Потужність множин, 11 Побудова чисел)
- 1 arithmetic — DONE 2026-12-23 (01–09 + «Арифметика — зміст»)
- 2 percent — DONE 2026-12-23 (01–03 + «Відсотки — зміст», new Фінансова математика)
- 3 powers-roots — DONE 2026-12-23 (01–06 + «Степені й корені — зміст», new Тригонометрична форма). 
- 4 algebra — DONE 2026-12-23 (01–17 + «Алгебра — зміст»; new 12 вищі степені, 13 симетричні, 14 нерівності, 15 параметр, 17 діофантові).
- 5 functions — DONE 2026-12-23 (01–17 + «Функції — зміст»; root notes Функції, Графіки — основи, Найважливіші графіки moved into functions/ as 01, 02, 06; new 07, 10, 14–17).
- 7 statistics — DONE 2026-12-23 (01–13 + «Ймовірність і статистика — зміст»; new 03, 07, 08, 09, 11, 13).
- 8 linear-algebra — DONE 2026-12-23 (01–10 + «Лінійна алгебра — зміст»; root Вектори і матриці moved in as 01; 07 keeps SVD/PCA overview, full in new 09, 10; new 03–06, 08–10).
- 9 calculus — DONE 2026-12-23 (01–17 + «Математичний аналіз — зміст»; new 01, 04, 07–09, 11–17).
- 10 discrete — DONE 2026-12-23 (01–12 + «Дискретна математика — зміст»; new 03, 04, 06, 08, 09, 11, 12).

ALL math sections are covered. Not touched: `exercises/` (older standalone problem sets) and `Терміни.md`. Everything after commit cccc5c4 (sections 4, 5, 7–10) was uncommitted on 2026-12-23; the user commits.

Related: [[mathematics-notes]], `CLAUDE.md`.
