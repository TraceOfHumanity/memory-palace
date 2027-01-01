---
name: sqlite-notes
description: SQLite notes series in computer-science/databases/sqlite — 25 notes + hub, done 2026-12-23; conventions and gotchas
metadata:
  type: project
---

DONE 2026-12-23: `computer-science/databases/sqlite` 01–25 + hub «SQLite — зміст»; old `sqlite.md` removed; links in PostgreSQL/MongoDB hubs and `covered.md` updated. The user commits it themselves.

**Why:** same format as [[postgresql-notes]] and [[mongodb-notes]] (4 mental models, verified outputs, 50 tasks per note).

**How to apply:**
- Note filenames must be unique across the vault, or Obsidian links become ambiguous. Six titles clashed with PostgreSQL, so they end in «у SQLite» (04, 05, 06, 07, 08, 10). Check titles before publishing a new series.
- Verified on CLI 3.55.0, node:sqlite 3.50.4 (Node 24.12), better-sqlite3 13.2, sqlite-vec 0.1.9, wasm 3.55.0. All were in the scratchpad and deleted afterwards; the system and Homebrew sqlite were not touched.
- Facts that were easy to get wrong: a partial index is used for `status = ?` when the bound value matches; random keys make inserts slower, not the file bigger; `node:sqlite` silently stores NULL for a missing parameter or a `Date` as first argument; `opfs-sahpool` needs no COOP/COEP but allows one tab only.
- `opfs`/`opfs-wl`, Litestream and SQLCipher are described from docs, not run.
