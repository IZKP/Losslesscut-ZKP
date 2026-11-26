# ZKP 3.70 Windows test build

This is an isolated test candidate, not an update to the normal Windows installation.

## Integration checkpoints

- Fork base: `a0b78a118e6409c1174347a20eead954cefa904e`; all six outstanding local playback files were captured by `3062ea9`.
- The first 13 and the following nine upstream changes reproduce the rehearsal trees exactly. `codex/3702-first-22` identifies the combined checkpoint. One HEVC display-state fix was already present and is recorded as an empty cherry-pick.
- Stable: `codex/3702-verified-stable` at `385e3944` includes upstream `v3.70.2` (`2610284b6c9a68db124a7a2ef436464ce41ea1d2`).
- Master pin: `a30b05393768002f52a14b02fa8da374471c25a0`. Electron 45.0.0 and Windows FFmpeg/FFprobe 9.0.2 (upstream distribution tag `9.0-2`) are in the candidate.
- Keep CPU decoding and software preview encoding as defaults. Selecting NVIDIA or Intel for assisted preview does not enable lossy GPU encoding for ordinary exports.

## How to try it

Open **LosslessCut ZKP 3.70 Test.exe** from its unpacked distribution folder. Do not move the EXE away from its `resources` and DLL files. It has its own Windows identity (`com.zkp.losslesscut.test370`), settings profile and fallback playback-cache folder. The tested copy of the user's profile retains the keybindings, saved export groups, replay choices, buffered-player limits and COD marker records. No Windows default application or taskbar shortcut needs changing. Export destinations and file operations are still real: use spare copies of clips when testing move, rename and delete.

1. In Folder view, switch forward/back rapidly, pause, seek, and change speed. Then try the same in a differently ordered batch list.
2. Move a disposable playing clip in Explorer. Check the missing entry, buffered playback or the configured auto-advance behavior, and that the playlist stays open.
3. Try a segment loop across a file switch, an assisted HEVC preview, and a short export into a named output folder. Check the result before trying a larger batch.
4. Preview scaling applies to native video, assisted video and transition covers. A cleanup selection must correspond to the source pixels exported, including with Cover instead of the default Contain.

## Automated evidence (Windows x64, November 26, 2026)

- Stable: 202 unit tests and TypeScript/build passed. The real-video hidden test passed 14 assertions. The same workflow passed after changing to Electron 45 while retaining FFmpeg 8.1, and again with the FFmpeg 9 diagnostic package.
- Master candidate: 203 unit tests in 28 suites, TypeScript, a production build and an immutable Yarn install passed. The expanded integration suite passed 25 assertions and export compatibility passed 25, including multitrack audio, crop/SAR, smart-cut B-frames and chapter offsets. The new Windows detector, WebP, long Unicode filename, MKV keyframe and cover-selection checks passed. On the pixel fixture the chosen marker went from 255 to 0; the unselected marker stayed at 255.
- Software fallback and assisted HEVC speed/seek were exercised. The NVIDIA and Intel assisted tests also passed. The FFmpeg matrix exercised 18 input/decode combinations and 6 preview encodes; the latter produced decodable output. This is evidence about this device and these files, not universal codec or GPU coverage.
- A copy of the real config migrated from `darkMode` to `theme`; the 17 migration comparisons passed, including 72 keybindings, 47 saved folders, and 200 files with COD marker data. The production-style package passed all nine hardened checks (fuses, runtime startup, video decode, export-event delivery and browser-origin rejection).
- Four isolated, hidden runs in old/new/new/old order used the same three real recording fixtures. The median warmed decoded-ready switch was **358 ms** for the previous diagnostic build and **273 ms** for the candidate (12 switches each). Observed ranges: 124-3501 ms and 140-478 ms. Both had zero sampled playback-failure toasts and no renderer errors. Cold-start samples were 60.3/4.2 s and 13.7/2.8 s; the machine and OS file cache were not controlled.
- **Not a clean lint baseline.** Under the same master syntax rules on `src` and `script`, there were 1,903 non-line-ending diagnostics before integration and 1,360 after. The integrated full type-aware application lint also remains non-green (1,427 non-line-ending diagnostics). TypeScript and unit/runtime results above are separate. Do not silence those checks or run sweeping autofixes while diagnosing media behavior.
- Detailed COD OCR accuracy, physical Windows shell acceptance, every codec/GPU combination and a blanket cold-start improvement are not certified. The package is unsigned.

Machine-specific reports and build checks are under `D:\Codex\LosslessCut-20261126\reports`. The pre-merge backup is separate and must be retained unless the owner explicitly approves deletion. No push, store publication, file-association registration or daily build promotion is part of this integration.
