---
name: github-actions-notes
description: GitHub Actions course status, location, verification approach and gotchas
metadata:
  type: project
---

DONE 2026-12-30: `computer-science/programming/git/github-actions/` 01–34 + hub «GitHub Actions — зміст», logged in covered.md. Uncommitted at the time of writing; the user commits.

**Why:** next topic in the deep per-topic pass after [[nginx-notes]] (docker, kubernetes, nginx, actions), interview-level depth.

**How to apply:**
- Verified locally only (user chose «Працюй лише локально»): `act` + `actionlint` + `zizmor` + GitHub's own `@actions/workflow-parser` and `@actions/expressions`. Tools were removed afterwards.
- act 0.2.99 and actionlint 1.7.12 reject newer syntax (`background`, `parallel`, `cache-mode`, `$/` paths, `case()`); act's artifact server rejects upload-artifact v7 (use v4 to test).
- `act` needs its own XDG config, otherwise it waits forever for an image choice.
