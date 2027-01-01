---
name: postgresql-notes
description: PostgreSQL notes DONE 2026-12-23 — computer-science/databases/postgresql 01–24 + hub, PG 19 facts and pipeline gotchas
metadata:
  type: project
---

DONE 2026-12-23: `computer-science/databases/postgresql` 01–24 + hub «PostgreSQL — зміст», covered.md «### PostgreSQL», old postgresql.md removed, links updated. Left uncommitted for the user. Same format as [[mongodb-notes]]; 50 tasks per note (`CLAUDE.md`).

**Why:** the user goes through databases topic by topic; the environment had to be cleaned afterwards.

**How to apply:** for edits, re-verify on a real server (ask before installing).
- PG 19: REPACK [CONCURRENTLY], WAIT FOR LSN, ON CONFLICT DO SELECT, publication EXCEPT, IGNORE NULLS, JIT off, lz4 TOAST. Not in 19: GROUP BY ALL, UPDATE FOR PORTION OF, property graphs.
- With `synchronous_commit=off` a VACUUM right after an INSERT leaves pages not all-visible (Heap Fetches > 0): keep it on in labs.
- pg_rewind needs `wal_keep_size` or an archive. pg_dump statistics flag is `--statistics`.
- `brew install postgresql@19` also pulls newer krb5/readline/ca-certificates; krb5 1.22.5 links openssl@4. All were reverted to the previous kegs and everything installed was removed.
- System python 3.9 fails on long Cyrillic lines without a coding cookie ("Non-UTF-8 code").
