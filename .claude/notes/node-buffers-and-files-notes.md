---
name: node-buffers-and-files-notes
description: Node buffers (8 notes, 72 tasks) and file system (12 notes, 108 tasks) courses, done 2027-01-01; Node 24 on macOS facts and gotchas
metadata:
  type: project
---

DONE 2027-01-01: `computer-science/programming/js/node/core-concepts/buffers` 01–08 with hub «Буфери Node.js — зміст» and `…/file-system` 01–12 with hub «Файлова система Node.js — зміст». They replaced `buffer.md` and the five short file notes. The user's own files there (`practice.js`, `commands.txt`, `test*.txt`) stay untouched.

**Facts found by running (Node 24.12, macOS APFS):**
- `COPYFILE_FICLONE_FORCE` fails with `ENOSYS`, and `COPYFILE_FICLONE` makes a real copy; only `cp -c` clones.
- A handle opened with `a` still obeys an explicit write position on macOS; on Linux it does not.
- `throwIfNoEntry` works only in `statSync`.
- `fs.cp` with `preserveTimestamps` keeps times to the millisecond.
- `sum += (await stat(p)).size` in parallel loses updates: read the awaited value into a variable first.
- `readline` interfaces start reading at creation, so a k-way merge needs its own line generator.
- `console.log` itself can fail with `EMFILE`; use `writeSync(1, …)`.
- A tar extractor must create folders part by part and check each with `lstat`, or an old symlink leads outside.

**Not run:** behaviour described for Linux, Windows, HDD and network disks; loss of power.

**Pipeline:** Node only, no packages: the same kind of runner as in [[node-streams-notes]].
