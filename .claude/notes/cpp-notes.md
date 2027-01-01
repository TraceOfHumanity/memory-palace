---
name: cpp-notes
description: "C++ course in computer-science/programming/cpp — 38 numbered notes + hub, 192 tasks, DONE 2026-12-31; compiler support facts and pipeline"
metadata:
  type: project
---

DONE 2026-12-31 (part of [[university-gap-pass]]): 01–06 basics, 07–10 containers and algorithms, 11–18 classes and ownership, 19–22 generic code, 23–25 big projects (modules, CMake, UB), 26–29 memory/performance/threads/atomics, 30–36 ranges, coroutines, testing, type erasure, files/time/random, idioms, ABI, 37 JSON library project, 38 parallel search project. Old cpp.md, main.md, std.md removed. Uncommitted, the user commits.

Runner `cx.mjs` (session scratchpad `cxx/`): ```cpp run [san|tsan|fail|cc=gcc|cc=llvm|src=], ```cpp file name, ```sh run [prep=]; marks ▶ ⚠ ✗ 💥 ↩.

Facts met: libc++ has no `std::generator`, `views::enumerate/chunk/slide/stride/cartesian_product`, `move_only_function`; g++-15 has them but no `mdspan` and no sanitizers on this Mac. A vector member of an incomplete type breaks as soon as in-class constructors must destroy it: define them in the .cpp. A fuzz target must use its result or the optimizer removes the call. TSan saw the relaxed-order race only with the reader thread started first.

CMake, Ninja, GoogleTest, Google Benchmark were temporary and deleted after the checks. Not run: `import std`, FetchContent, contracts, Asio, pybind11, Linux/Windows. Related: [[c-notes]], [[python-notes]].
