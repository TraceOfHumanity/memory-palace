---
name: algorithms-notes
description: Progress and pipeline for the algorithms notes under computer-science/algorithms (started 2026-11-18)
metadata:
  type: project
---

User asked (2026-11-18) to move the sorting notes into `computer-science/algorithms/sorting/`, then write notes for every algorithm worth knowing (university + big-tech interviews), each very detailed, each ending with exactly 50 verified practice tasks.

Layout: `algorithms/{sorting,searching,techniques,graphs,dynamic-programming,greedy,strings,trees,math,misc}/<name>.md`. Existing `big-o-notation.md`, `recursion.md` stay in `computer-science/`.

Pipeline: `scratchpad/alg/` (may vanish after reboot). `src/<name>.md` is the draft (must have a `## N. Реалізація` section whose ```js blocks form the prelude; inline `{{=expr}}` → backticked value, `{{#expr}}` → plain value, `{{~expr}}` → raw string), `src/<name>.t.mjs` defines tasks with `E(q, code)` (run, answer = value), `L` (console.log capture), `W(q, solution, test)`, `K(q, text answer)`, then `finish('<cat>/<name>')` writes the final note and requires exactly 50 tasks. `tool.mjs` holds the helpers (uses typescript from motion-canvas only for nothing now; own fmtJs formatter).

Rules: no code comments, English code/Ukrainian prose, no meta sentences about how examples were run, tasks answers from real runs, no git commits, don't render videos.

Done so far: sorting (heap, counting, radix), searching (binary-search, quickselect), techniques (two-pointers, sliding-window, prefix-sums, kadane, boyer-moore-voting, dutch-national-flag, floyd-cycle-detection, monotonic-stack, merge-intervals, backtracking), graphs (bfs, dfs, topological-sort, dijkstra, bellman-ford, floyd-warshall, union-find, kruskal, prim, a-star, tarjan-scc), dynamic-programming (dp-basics, knapsack, lcs, edit-distance, lis, coin-change), greedy (activity-selection, huffman-coding), strings (kmp, rabin-karp, z-algorithm, trie, manacher), trees (tree-traversals, lca, segment-tree, fenwick-tree), math (euclid-gcd, sieve, fast-exponentiation). Links already promised in drafts that must exist: graphs/dijkstra, greedy/huffman-coding, greedy/activity-selection, strings/trie, trees/fenwick-tree, dynamic-programming/dp-basics.

STATUS 2026-11-18: DONE. 56 notes in computer-science/algorithms (51 new + 5 moved sorts), every one has exactly 50 tasks; README.md index added; links verified; no code comments. Nothing committed.
