---
name: narrated-video-pipeline
description: "Narrated Motion Canvas videos (first — Present Simple, 2026-12-26) — script.md → voice-text.txt → user records in ElevenLabs → tools/narrate.py aligns phrases → scenes cue by phrase"
metadata:
  type: project
---

First narrated video: `motion-canvas/src/english/tenses/present-simple`. The user records the voice in ElevenLabs personally; I write the text and sync the video.

- `script.md` — source: `## section`, one line = one phrase, `> 4` = 4 s pause after it. `voice-text.txt` — generated clean text for pasting; the user wants it in the video's own folder.
- `tools/narrate.py text|build <folder>`: `build` reads `voice/*.mp3` (one or several, in name order), finds the phrases, writes `voice.mp3` + `timings.json`.
- `src/english/narration.ts`: `narratedScene`, `cue(phrase, 'words')`; scenes in `narrated/`.

**Why:** the user wants lines to sound exactly when the visuals show them.

**How to apply:** after the recording arrives, run `build`, read the `check boundary` lines and confirm suspicious phrases before calling it synced. Reuse for other tenses. See [[english-tenses-notes]], `CLAUDE.md`, `CLAUDE.md`.

**Update 2026-12-26:** `build` finds phrase boundaries by on-device speech recognition (`tools/transcribe.swift`, uk + en) snapped to pauses; word times are in `timings.json`. ElevenLabs cuts text at 5000 characters: give the user the text in parts split at a section boundary; recordings go to `voice/01.mp3`, `voice/02.mp3` (trim overlaps). Present Simple is voiced by the user and rendered to `output/present-simple-uk.mp4` (about 12 min). Before rendering check that `range` in the project's `.meta` ends with `null`: the editor saved an old length there once and would have cut the video.
After the Present Simple render the user kept only the glued `voice.mp3`; the source `voice/` folder was removed at their request, so a rebuild of that video would start from `voice.mp3`. The user wants one audio file per video folder.

**Update 2026-12-30:** the other 11 tenses (present-continuous … future-perfect-continuous) now have `script.md`, a stand-in voice from macOS `say` (`narrate.py say <folder>`: Lesya for Cyrillic, Daniel for Latin, cache in the temp folder `narrate-say/`), and `narrated/` scenes built on the shared helpers `src/english/tenses/kit.ts`. To swap in ElevenLabs, put the recordings in `<folder>/voice/` and run `narrate.py build <folder>`. The scenes re-sync from `timings.json`. Cues use the first exact occurrence of the substring, so a wrong hit (e.g. "I'd see" inside "I'd seen") needs a longer substring.
