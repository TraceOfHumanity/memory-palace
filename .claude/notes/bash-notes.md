---
name: bash-notes
description: "Bash language series in computer-science/programming/bash (01–15 + hub), DONE 2026-12-20; old Bash.md removed"
metadata:
  type: project
---

computer-science/programming/bash holds 15 numbered notes + «Bash — зміст» (done 2026-12-20), logged in covered.md «### Bash». The old single `Bash.md` was git-rm'd: half duplicated [[terminal-notes]], the rest was split into the series. Terminal hub/notes and git notes now link to «Bash — зміст».

Split of responsibilities: terminal series = commands for operating a machine; bash series = the language (quoting, expansions, conditions, loops, functions, arrays, I/O, getopts/strict mode, traps/jobs, sed/awk, debugging/portability, practical scripts).

**Why:** user asked whether bash ≠ terminal and to cover bash in the same depth, deleting duplication.

**How to apply:** verify examples with `bash file.sh` explicitly — the Bash tool runs zsh (no word splitting, different globs). Only bash 3.2 exists locally (no brew bash, Docker daemon off), so bash 4+ features are written from knowledge and marked by version. Gotchas found: `set -e` + `[[ ]] && …` in an EXIT-trap cleanup changes exit code; `ln -s` with relative APP_DIR breaks; `mv` onto a dir symlink moves inside (need GNU `mv -T`); awk `gsub` treats `&` in replacement specially — use index/substr + ENVIRON for literal substitution.
