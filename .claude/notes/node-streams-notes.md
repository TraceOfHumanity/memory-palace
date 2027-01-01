---
name: node-streams-notes
description: Deep Node streams course (14 notes, 149 tasks) done 2027-01-01 in js/node/core-concepts/streams; first folder course under the depth standard; runner and gotchas
metadata:
  type: project
---

DONE 2027-01-01: computer-science/programming/js/node/core-concepts/streams 01–14 + hub «Потоки Node.js — зміст», 149 tasks, covered.md; 01-overview.md was replaced by 01-streams-overview.md. The user's own `practice/` folder there is left untouched. Written to `CLAUDE.md` (about 2400–3700 words per note).

**Gotchas found:** `for await` over a socket destroys the write half too (use `iterator({ destroyOnReturn: false })`); `break` makes an outside `error` listener hear AbortError; an own Readable must emit `readable` only when there is data, otherwise nextTick spins forever; rss growth is not proof of a leak, test with `--max-old-space-size=40`; stream `createHash`/`createCipheriv` run on the main thread, zlib in the libuv pool.

**Pipeline:** Node only, no packages: nb.mjs runs ```js run, ```js file NAME and ```run blocks in temp folders, files stay available through the whole note.

**Siblings:** buffers and file-system became deep courses too, see [[node-buffers-and-files-notes]].
