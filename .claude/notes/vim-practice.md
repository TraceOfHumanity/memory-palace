---
name: vim-practice
description: Vim cheatsheet + 10 practice modules (149 tasks) in computer-science/programming/vim, moved from obsidian; vtool pipeline and gotchas
metadata:
  type: project
---

2026-12-12: `vim-cheatsheet.md` moved from `another vault` to `computer-science/programming/vim/`, extended, with a 6–8 week learning plan at the end. Hub `computer-science/programming/vim/Vim — зміст.md`. Practice in `computer-science/programming/vim/practice/`: per module `NN-name.md` (tasks + collapsible solutions with key counts), `.txt` + `.js`/`.py` files, `expected/`, `original/`, `check.py NN`, `reset.sh NN`.

**Why:** user wants to practice fast editing of text and mostly code.

**How to apply:** pipeline was scratchpad `vim/vtool.py` + `spec/*.spec` (#task/#desc/#keys/#alt/#after), runs keys via `nvim --clean --headless` feedkeys with user's options (ignorecase, smartcase, sw=2, expandtab), checks isolated + sequential, and requires JS files to be prettier-stable (user's nvim formats JS/MD on `:w`). Gotchas: after `j` the cursor column clamps, so use `0` before `f`; `a"` eats a space; `dd` on the last line moves the cursor up. Related: [[regex-notes]], `CLAUDE.md`.
