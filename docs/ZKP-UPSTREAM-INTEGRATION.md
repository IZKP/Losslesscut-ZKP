# ZKP Upstream Integration

Target: `70f2663a7a7c995903701acd2f616d057f4fdc2f` from upstream master.

Integration branch: `codex/integrate-upstream-70f2663a`.

This branch includes the full newer local source checkpoint, not just the 11 commits on GitHub. The original checkout on `ZKP-Custom` is deliberately unchanged.

## Recovery Checkpoint

- Original HEAD: `dd3c76714cded20d0f38d37ea1eb48257fd62a40`.
- Complete local source checkpoint: `d0f7b43ec44c68f4a801ed895c26761071eb9585`.
- Checkpoint branch: `codex/checkpoint-local-20260930-184745`.
- Backup: `D:\Codex\LosslessCut-Upstream-Integration\checkpoint-20260930-184745`.
- Includes raw copies of all 15 modified tracked files and both untracked files, a verified Git bundle, the original Git index, both app profiles, and the existing Windows build.
- `sha256-manifest.json` records 5,552 copied files. Critical source, settings, and build hashes were verified against their originals.
- The running app locked its cookies database and several lock files. These exclusions are recorded in `checkpoint.json`. Configuration, keybindings, COD marker data, and Local Storage data files were captured. This is not claimed to be an atomic snapshot of a running browser profile.

## Integration Stages

1. Completed: recoverable checkpoint and separate worktree on D:.
2. Completed: full pinned master integration and conflict resolution, including newer local buffering work.
3. Completed: restore hardware decoding, source checks, B-frame preservation, HTTP export events, and their validation.
4. Completed: preserve custom player adoption/streaming, directory watcher, batch/folder navigation, loops, output browser, settings, and Windows identity.
5. Completed: hidden runtime/export/assisted-playback tests, real-file measurements, and Windows artifact validation.
6. Completed: separate hardened Windows test build and handoff. No installation, upstream push, release publication, or merge into `ZKP-Custom` was performed.

## Features Brought Over

- Lossless H.264/HEVC crop and aspect metadata controls. These change display metadata, not the underlying image pixels, and player support varies.
- Source chapter preservation/offsetting when combining files, with generated segment chapters kept separate from original chapter timestamps.
- Track/file metadata editing, deletion/reset behavior, bitstream filters, and file-level track timing offsets.
- Additional keyframe operations, opposing-edge alignment, segment shifting, decimation, shortcut hints, and export warnings.
- Audio-only leading-packet correction, cover-art duration correction, unusual audio-layout handling, filename/template improvements, and missing-source safeguards.
- React 19.2.6, Electron 42.10.0, TypeScript 6.0.3, Vite 7.3.5, builder 26.16.1, and the pinned upstream dependency updates.
- Existing local FFmpeg 8.1 binaries retained and checked with the updated argument paths.

## Playback Protection

- Next two available players warm in the active folder/batch order and are adopted instead of loading their source twice.
- Original Windows share-friendly range streaming stays in place. It does not require copying an entire recording or holding the whole file in RAM.
- Folder watchers now follow the directory rather than the temporary empty `filePath` during a switch. The playlist remains available when its playing source is moved.
- Metadata caching is bounded; filesystem changes invalidate cached metadata and unclaimed prepared players.
- White previous/next buttons honor the active batch or folder view.
- Assisted preview receives the original/copied-original source and its matching stream indexes, not a dummy clock file.
- Cleanup cancels pending preview starts and old seek/stream work. Assisted preview transitions wait for its actual picture, rather than revealing a black dummy clock.
- Native HEVC capability probing is lazy and only awaited for HEVC inputs.
- Speed preferences, fullscreen behavior, folder autoplay-next, video/segment replay, output groups/labels/reordering, last-opened state, and COD Assist queue/markers remain custom features.

## Hardware Acceleration

The new advanced setting is **FFmpeg hardware decoding**. It controls assisted playback, preview conversion, and built-in detection work. Native HTML playback uses Chromium's decoder separately, including the existing native HEVC preference.

Lossless stream-copy cuts do not decode or encode video, so this setting does not make ordinary lossless exports into GPU jobs. Software decoding remains the default. Failed hardware preview/conversion startup retries on the CPU; canceled work is not restarted.

GPU encoding is a separate, lossy operation and is not silently enabled by this setting. It was not benchmarked or added as a new export mode in this pass.

Initial hardware measurements are recorded in `D:\Codex\LosslessCut-Upstream-Integration\reports\hardware-decoding.json`: three runs per mode, eight seconds each, on the user's real 1080p H.264 and 1440p HEVC recordings. Automatic acceleration used DXVA2. The representative HEVC preview median was 1,204 ms versus 1,391 ms in software (about 13% less wall time); H.264 was slower with hardware decoding. These are short FFmpeg tests, not claims about whole-app speed or all GPUs/codecs.

## Security and Isolation

- Local HTTP API validates Host/Origin before actions or event subscriptions and still binds to loopback.
- Export events validate their IPC sender and payload. Invalid event names are rejected; client cancellation removes listeners.
- Keyboard-action acknowledgments are cleaned up and validated, and async actions are awaited.
- Untrusted navigation/webviews are blocked; external links only allow ordinary web/contact schemes.
- Test product name, app identity, and profile are build-config overrides. The normal package's ZKP Windows identity is preserved.
- The diagnostic build alone enables the main-process inspector for hidden Playwright tests. The final test build retains upstream fuses: no RunAsNode, Node options, or CLI inspector; embedded ASAR integrity and ASAR-only loading enabled.
- Renderer Node integration/remote access remain legacy architecture. Fuse hardening is not represented as full renderer sandboxing.

## Validation Results

- Final TypeScript check passes with no errors. All 107 unit tests pass.
- New integration helpers and test scripts pass scoped ESLint. Whole-repository lint is not clean: a normalized report recorded 533 mostly custom/style errors before scoped fixes. This is not counted as a passing check.
- Hidden synthetic playback checks pass player adoption, speed changes/seeking, moved-source playback, watcher additions, and no false playback failure toasts.
- 20 broader runtime checks pass: both COD marker kinds and solid colors, normal click versus Remove Mode, marker persistence, segment loop/speed and persistence on file switches, Host/Origin rejection, event cancellation/delivery, nested export-folder creation, four-track exports, expected duration, missing-source blocking, and retained folder list.
- Assisted HEVC passes decoded-picture rendering, 2x playback, seek/resume, original-source indexing, and a deliberately unsupported decoder falling back to software. This test exposed and fixed a changing error callback that restarted FFmpeg every playback-time update.
- Missing sources now show their actual user-facing error instead of advice about changing container format.
- Protected-build smoke passes all five fuse checks, launch with deliberately invalid Node options/RunAsNode environment variables, initial decoding, export events, and Origin rejection.
- Embedded Windows icon matches the generated LosslessCut icon. Executable version/description and all 114 distribution-file hashes were recorded.
- 131 original source/index/build hashes still match the checkpoint. Original branch and HEAD remain unchanged.
- The test build receives a copy of the latest preferences: 72 keybindings, 45 saved output folders, 200 COD marker-file entries, and Local Storage. Installed settings are never rewritten.

## Real-File Performance

The initial J: recordings were moved during normal user work, so that attempted comparison is explicitly invalid, not an app failure. A remaining real 1.92 GB H.264/four-track recording was copied read-only into three isolated full-length benchmark files. Both binaries ran from C: NVMe with the same sources/settings and timer-based ready-state checks.

| Measurement | Existing Build | Integrated Diagnostic Build |
| --- | ---: | ---: |
| Cold startup to decoded frame | 13,796 ms | 17,165 ms |
| Forward warmed switches, four samples | 207-286 ms | 292-661 ms |
| Return to an unprepared file, two samples | 803-2,415 ms | 1,182-5,753 ms |
| Whole-app working set, before/after | about 1.03/1.11 GB | about 1.16/1.17 GB |
| False playback toasts / uncaught exceptions | 0 / 0 | 0 / 0 |

These small, sequential samples were taken on a memory-constrained live machine, not in a controlled lab. They **do not establish a general native-playback speedup**; the newer runtime was slower in this cohort, particularly for uncached targets. Reliable fixes include retained buffering, no repeated directory scan per file switch, corrected assisted-playback lifecycle, source/index matching, and bounded caching. Native cold/arbitrary-file latency remains a follow-up before promotion.

## Build and Recovery

- Windows test executable: `C:\Users\zkpea\Documents\Codex\LosslessCut-Upstream-Test\Windows Test\LosslessCut ZKP Upstream Test.exe`.
- It uses its own Windows identity/profile and portable `config.json`. The normal package retains `com.zkp.losslesscut` and `LosslessCut ZKP`.
- Inspector-enabled diagnostics remain under `D:\Codex\LosslessCut-Upstream-Integration\diagnostic-build`; the delivered Windows Test build has the inspector disabled.
- Integration merge: `b1f8824136ec993f6600fb082a952a647d8c68c6`, with parents `d0f7b43e` (complete local checkpoint) and pinned `70f2663a`.
- Artifact/preservation results: `D:\Codex\LosslessCut-Upstream-Integration\reports`.
- Runtime reports: `D:\Codex\LosslessCut-Upstream-Integration\temp`, in `llc-integration-smoke-`, `llc-assisted-smoke-`, and `llc-hardened-smoke-` directories.
- No GitHub push, publication, installation, registry association change, or merge into `ZKP-Custom` occurred.

## Remaining Acceptance

- Detailed COD OCR accuracy is deferred as requested.
- Visible fullscreen/hover and exhaustive output-browser drag/reorder acceptance still need owner checks; no visible desktop automation was used.
- Other GPUs, drivers, codecs/bit depths/HDR, unusual audio layouts, and every smart-cut/container combination are not runtime-validated.
- Crop/aspect metadata support varies by player and is not destructive pixel cropping.
- GPU encoding was not introduced or benchmarked.
- Whole-repo lint/peer-warning cleanup and cold/native-file performance remain follow-ups.
- The build is unsigned and may receive a SmartScreen warning. It is a test candidate, not an installed replacement.
