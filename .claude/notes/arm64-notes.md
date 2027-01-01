---
name: arm64-notes
description: ARM64 assembly notes 01–22 + hub, done 2026-12-29; what was not run and macOS assembler gotchas
metadata:
  type: project
---

DONE 2026-12-29: `computer-science/programming/assembly/arm64/` 01–22 + hub «ARM64 — зміст», 50 tasks each, logged in covered.md. Old `arm64.md` removed (in git history).

**Why:** the user asked for full coverage of ARM64 in the vault.

**How to apply:** treat as covered, extend the matching note only (`CLAUDE.md`). Gotchas for examples:
- On Apple arm64 `;` starts a comment and `%%` separates statements; label differences fail as immediates across sections, store them as data.
- Do not start a live lldb session from the shell: it opens the Developer Tools permission pop-up. Static `lldb -b -o …` works.
- PAC is a no-op in plain arm64 processes on macOS; the M1 Pro has no BTI, SVE, SME, BF16.
- Not run: Linux programs (assembled only), EL1 code, live lldb commands.

Related: [[webassembly-notes]], [[c-notes]], [[university-gap-pass]].
