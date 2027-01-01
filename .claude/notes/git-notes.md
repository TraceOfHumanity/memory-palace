---
name: git-notes
description: "Git course in computer-science/programming/git replacing Git.md — plan, gtool bash pipeline, progress"
metadata:
  type: project
---

Started 2026-12-12: professional Git course in computer-science/programming/git, replacing the single Git.md (delete it at the end, fix inbound links, add covered.md section, hub "Git — зміст.md").

Plan: 01-setup-and-config, 02-snapshots-and-workflow, 03-object-model, 04-history-and-diff, 05-undoing-changes, 06.1-branches, 06.2-merging-and-conflicts, 06.3-rebase-and-cherry-pick, 07-remotes, 08-stash-tags-worktrees, 09-debugging-and-patches, 10-workflows-and-commits, 11-hooks-attributes-config, 12.1-internals-and-maintenance, 12.2-submodules-and-large-repos.

Pipeline: scratchpad/ds/gtool.mjs (copy of jtool with ```bash blocks): each bash block runs in a fresh temp dir `/work` (path rewritten), stderr merged, LANG=C, isolated HOME/global config (Alex Dev <alex@example.com>, init.defaultBranch main), wrapper `git()` bumps author/committer date by 60 s per call from 2026-01-15 → deterministic hashes. Bash comments (# lines) are rejected. Run: `OUT=programming DRY=1 FILL=1 ALL=1 node gtool.mjs git/<name>` then without DRY/FILL. Same note standard as [[js-performance-notes]].

Progress: DONE 2026-12-12 — all 15 notes (50 tasks each, stable) + hub "Git — зміст.md", old Git.md deleted, covered.md «### Git» section added. Never run `scalar clone` or `git maintenance start` in the pipeline: they register real launchd agents (org.git-scm.git.*) — had to `launchctl bootout` them. Gotchas: wrapper bumps time per git call so `--since` tasks need explicit +0200; `sh -c` loses the git() wrapper; trailers only in last paragraph; ls-tree --format has no :short; `git bisect start/reset` reject -q (redirect instead).
Interactive rebase in tasks: GIT_SEQUENCE_EDITOR="sed -i '' ..."; reorder with sed '1{h;d;}' '3G' (sed -n 3p 1p does NOT reorder); suppress 'Stopped at' with 2>/dev/null; never nest heredoc EOF inside a python heredoc.
