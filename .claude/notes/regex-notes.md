---
name: regex-notes
description: "DONE 2026-12-12: regex course in computer-science/programming/regex — 13 notes + hub, pipeline (jtool with OUT env)"
metadata:
  type: project
---

User asked (2026-12-12), right after the data-structures topic was finished ([[js-data-structures]]): fully cover `computer-science/programming/regex` at a professional level, splitting into several files where needed. Same conventions: 50 run-verified tasks per note, «Кілька способів зрозуміти», «Типові помилки», «Шпаргалка», no code comments. After each note, append it to covered.md.

The old `regex/Regex.md` (93K, single file, used `[виміряно]`-style meta) gets replaced by numbered notes plus a hub `Регулярні вирази — зміст.md`; no inbound links to it existed. `js/common/regexp.md` (old JS-only note) is outside this scope — link to it, don't rewrite.

Plan (study order, numbered file names like Nest):
- 01-basics-and-engine
- 02.1-character-classes, 02.2-anchors-and-boundaries, 02.3-quantifiers
- 03.1-groups-and-alternation, 03.2-lookaround
- 04-flags
- 05-javascript-api
- 06-unicode
- 07-performance-and-redos
- 08-dialects-and-cli
- 09.1-validation-recipes, 09.2-parsing-and-tokenizing
- hub

Pipeline: same jtool.mjs, now with `OUT` env: `OUT=programming DRY=1 FILL=1 ALL=1 node jtool.mjs regex/01-basics-and-engine` (src: `src/regex__01-basics-and-engine.md`). Node 24 / V8 13.6 has RegExp.escape, modifiers `(?i:)`, the v flag, and duplicate named groups.

Status: DONE 2026-12-12 — all 13 notes + hub written, old Regex.md deleted, covered.md section added, links checked. Not committed.

Gotchas: Write tool turns "\u2028"/"\u2029" in code into raw chars → python-replace them back before building. Body code blocks run in isolation: shared helpers go in a ```js prelude block. 08 runs grep/sed/awk/perl/python3 via child_process (BSD tools on macOS, no grep -P).
