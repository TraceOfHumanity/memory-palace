---
name: js-data-structures
description: "JS data-structures notes rewrite in computer-science/programming/js/common/data-structures — plan, pipeline (jtool.mjs), progress, covered.md rule"
metadata:
  type: project
---

User asked (2026-12-11): after NestJS, cover every data structure in `computer-science/programming/js/common/data-structures` at professional level, 50 run-verified tasks each, same conventions as [[nest-notes]] (Кілька способів зрозуміти, Типові помилки, Шпаргалка, no code comments, English code, no meta). After each finished structure append it to `covered.md` (list of fully covered topics, so they are never regenerated). Also numbered the Nest notes (`01-overview.md` … `15-reliability.md`, `05.1-…` for same-stage topics) — ntool would write unnumbered names, rename after any rebuild.

Old DS notes (2026-11) had comments in code, 18–55 tasks, no «Кілька способів» → rewrite each fully.

Plan (order): Array, TypedArray, String, Object, Map, Set, WeakMap, WeakSet, WeakRef+FinalizationRegistry (new, WeakRef/WeakRef.md), Symbol, iterator, Generator (new), Proxy(+Reflect), Stack, Queue(+Deque), LinkedList, LinkedList-variants, LinkedList-algorithms, HashTable, Heap (all done 2026-12-11, in covered.md; BinaryTree, BinaryTree-AVL, BinaryTree-RedBlack, B-Tree, Graph, LRU-cache, SkipList, BloomFilter done too; hub "Структури даних — зміст.md" written 2026-12-12 — DS topic COMPLETE), BinaryTree, AVL, RedBlack, B-Tree (new), Graph, LRU cache (new), SkipList (new), BloomFilter (new); Trie/Union-Find/segment trees already in computer-science/algorithms (link). Finally: hub + numbering of DS notes in study order (like Nest).

Pipeline: `scratchpad/ds/jtool.mjs` (may vanish): drafts `src/<Dir>__<Name>.md`, run `DRY=1 FILL=1 ALL=1 node jtool.mjs Dir/Name` (fills empty ```text expect after ```js solution), check `out/`, then `ALL=1 node jtool.mjs Dir/Name` writes the note. ```js blocks run as ESM (top-level await ok) → ```text with `▶` lines / `💥 Name: msg` (needs `fail` flag). Flags: skip, norun, quiet, fail, gc (--expose-gc), natives (--allow-natives-syntax, used for %HasHoleyElements etc.), prelude (+hidden) prepends code to later blocks, stderr. Tasks: `::: level X`, `::: task` … `:::`, `answer:` for questions, `why:` after outputs. Tool rejects code comments. In tasks: `::: prelude` … `:::` (code shared by following tasks, hidden), `::: endprelude` resets it. Body blocks run independently unless a `js prelude` block defined helpers earlier.

GC tasks gotcha: WeakRef KeepDuringJob — write `await tick; gc(); await tick` before deref/registry checks; TypedArray backing stores are off-heap (heapUsed doesn't see them); Iterator.flatMap rejects strings; process.on('uncaughtException') is hijacked by the tool hook → use `fail` flag.

Deep pass done 2026-12-29: all 28 notes got extra deep sections, a key example solved three ways and a «Глибше» task level (56–61 tasks each); new notes Persistent/Persistent.md and Rope/Rope.md; hub links Trie, union-find, Fenwick, segment tree. TOPIC COMPLETE. Next requested: React hooks in js/react-js.

Audit 2026-12-30: every built-in method compared with Node 24 prototypes; 13 notes got missing sections (Atomics, base64, RegExp.escape, getOrInsert, Iterator.concat/zip, cuckoo hashing, MinHash, work stealing, etc.). `Iterator.concat`, `getOrInsert` are absent even in Node 25.2; base64 methods need Node 25.
