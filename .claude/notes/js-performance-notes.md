---
name: js-performance-notes
description: Rework of computer-science/programming/js/performance (started 2026-12-12) — new numbering, file map, natives-syntax pipeline, progress
metadata:
  type: project
---

User asked (2026-12-12), right after regex ([[regex-notes]]): «вдоскональ нотатки про продуктивність js коду» in `computer-science/programming/js/performance`. The 13 old notes had 8–23 tasks and code comments; they get rewritten to the full standard (50 run-verified tasks, «Кілька способів зрозуміти», «Типові помилки», «Шпаргалка», no comments) and renumbered by study order, plus new notes and a hub `Продуктивність JavaScript — зміст.md`.

New file map (old → new):
- new → 01-measuring-and-profiling
- 10 → 02-v8-pipeline-and-speculation
- 01 → 03.1-hidden-classes, 04 → 03.2-inline-caching, 12 → 03.3-polymorphic-call-sites, 02 → 03.4-type-stability-and-elements
- 06 → 04.1-function-size-and-inlining, 03 → 04.2-escape-analysis, 09 → 04.3-allocation-optimization
- 05 → 05.1-gc-patterns, new → 05.2-memory-leaks
- 07 → 06.1-loop-optimization, 08 → 06.2-branch-prediction, 11 → 06.3-string-concatenation
- new → 07.1-event-loop-and-async, 13 → 07.2-dom-layout-thrashing
Delete old files after rewriting; update inbound links (js/patterns/proxy.md → 01-hidden-classes, js/browser/canvas.md → 05-gc-patterns, js/common/math.md mentions 08-branch-prediction).

Pipeline: jtool with `OUT=programming/js` and name `performance/<file>`. Block flags: `natives` (--allow-natives-syntax), `gc`, new `v8="--flag,--flag"`. Deterministic facts via %HaveSameMap, %HasFastProperties, %HasSmiElements/%HasDoubleElements/%HasHoleyElements, %GetOptimizationStatus bits (64 turbofan, 32 maglev, 128 interpreted). Timings only as booleans with big margins.

DONE 2026-12-12: 16 notes (01, 02, 03.1-03.4, 04.1-04.3, 05.1, 05.2, 06.1-06.3, 07.1, 07.2) + hub "Продуктивність JavaScript — зміст.md"; 13 old files deleted, inbound links updated, covered.md section added. 07.2 tasks use a createDoc() layout simulator; browser numbers measured in Chromium pane via local python http.server. Node is built WITHOUT pointer compression: Smi = 32-bit. for-of in OSR code ~10× slower than for(i), equal after full opt (force with %OptimizeFunctionOnNextCall for deterministic tasks). Math.max on int32 = branch, on double = fmax. Alloc measurement: --trace-gc --no-concurrent-recompilation, warmup then marker via fs.writeSync, count Scavenge after marker; harness accumulator must be `| 0`. Helpers: icStates via --log-ic --logfile=- --no-logfile-per-isolate (fields: kind,pc,time,line,col,old,new,map,key; only line 1 of -e code); inlined via --trace-turbo-inlining regex 'Inlining 0x.. {.. <SharedFunctionInfo name>} into ..'. Facts: poly IC max 4 maps; call feedback has no polymorphic state; closures of one literal stay inlinable. Use pad.py (scratchpad/ds) to top up tasks to 50; reset expects → DRY FILL → final.
