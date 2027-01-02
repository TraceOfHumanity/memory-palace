---
name: advanced-algorithms-notes
description: Advanced algorithms course — 25 notes + hub in computer-science/advanced-algorithms, DONE 2027-01-01; runner and gotchas
metadata:
  type: project
---

DONE 2027-01-01: `computer-science/advanced-algorithms/` 01–25 + hub «Поглиблені алгоритми — зміст»; the six short notes of 2026-12-25 were removed, links redirected, `covered.md` rewritten. 9 tasks per note.

**How examples were checked:** Node 24, no packages. All blocks of a note run in one process in order: top-level classes are shared, demos run inside `{}`. Output under a block is the real output. Almost every example compares the fast algorithm with brute force. Code answers to tasks were executed separately.

**Gotchas**
- No timings in the text; only booleans such as "at least twice as fast", and only when the ratio is well above the limit. At 512×512 loop order of matrix multiplication made almost no difference on this machine; summing 4096×4096 by columns was 4–7 times slower.
- Eytzinger layout does not reduce cache misses in the LRU model; its gain is prefetching.
- Linear congruential generator `seed * 48271 % 2147483647` is enough for demos; `(i * 48271) % (i + 1)` is not a shuffle.
- Greedy and approximate methods are often exact on random input: for a counterexample build the trap by hand.
- Independent set by plain subsets hung for 90 s; branch on a vertex and its neighbours.

**Could go deeper:** SA-IS and linear-time suffix arrays, push-relabel, general matching (Blossom), link-cut trees, Delaunay construction, primal-dual in detail.

See [[algorithms-notes]], [[university-depth-standard]].
