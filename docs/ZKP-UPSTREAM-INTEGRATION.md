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

- Nearby players warm in the active folder/batch order and are adopted instead of loading their source twice. The October 1 follow-up also retains previous players within the configured buffer budget.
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

## October 1: Bounded Reusable Native Players

- Foreground native-stream preparation starts during access/metadata checks, before project loading finishes. Failed/cancelled loads release their reservations.
- Leaving a native player can park it rather than destroy its source. Reopening a nearby file reuses its element/stream when it remains within budget.
- Fixed a stale layout-effect update that could clear or replace the source of an already-detached, parked player. Both source and style updates now require the element to be the current active player.
- Background priorities are next, previous, second-next, then earlier files when slots remain. Missing files are skipped; folder and custom batch ordering stay independent.
- Foreground decoding gets priority before additional background players start. Settings > Show advanced settings exposes Background video players (Off/1/2/3) and Background buffer budget (estimated, 64-1024 MB).
- Defaults are three background slots and a 256 MB estimated idle-buffer budget. Encoded buffered ranges and decoder surfaces are estimated, not measured total Chromium RAM. Large/long-played clips may be evicted; this is not a guarantee that three complete recordings fit in RAM.
- Changing limits does not restart the playing video. Source moves invalidate future reuse without closing its active share-friendly stream.
- COD OCR is imported when a scan starts rather than on initial renderer startup. OCR algorithms and worker behavior are unchanged; detailed accuracy remains deferred.

Validation: TypeScript and all 115 unit tests pass. Scoped new-helper/test ESLint passes; whole-repo lint remains the previously documented baseline. Hidden native tests verify original-element reuse on return, batch ordering, speed/seek, moved-source playback, retained playlists, and no playback failure toast. All 23 broader runtime assertions pass, including settings defaults/off/persistence, segment looping, COD markers, exports, and HTTP safeguards. Six assisted-HEVC checks pass, including software fallback. Rendered controls pass 800/1280/1920-pixel checks and Play click tests. Browser plugin not available; isolated hidden Playwright Electron used, with no desktop Computer Use.

Two sequential before/after comparisons used three owned full-length 1.92 GB H.264/four-track copies on D: and the same settings. Builds/compiler jobs did not run during these final comparisons. The live computer and OS file cache were not controlled.

| Measurement | Previous Integration | Buffer Follow-Up |
| --- | ---: | ---: |
| Median decoded-ready switch, 12 samples each | 789 ms | 400 ms |
| Mean decoded-ready switch, 12 samples each | 1,128 ms | 996 ms |
| Forward-switch range, 8 samples each | 246-873 ms | 191-6,473 ms |
| Return-to-first-file range, 4 samples each | 1,066-4,523 ms | 418-1,277 ms |
| Fresh-profile startup, 2 runs each | 2,919 / 48,732 ms | 3,980 / 77,962 ms |
| Whole-app working set after each run | 1,215,812 / 1,276,500 KiB | 1,271,024 / 1,328,236 KiB |
| False playback toasts / uncaught exceptions | 0 / 0 | 0 / 0 |

The lower median and return-file latencies are observed improvements, not a universal performance guarantee. One follow-up forward switch took 6.47 seconds while its preload was incomplete. Startup has no demonstrated consistent improvement. That slow run logged 4.3 seconds in source-access checks and 7.9 seconds in metadata reading, so substantial I/O waiting remains. More controlled cold-loading/storage tracing is still needed before declaring the entire loading problem solved. Cache retention trades some working-set memory for reuse; the estimated budget is not a whole-app memory cap.

Final comparison reports: `temp/llc-playback-benchmark-8JGcyP`, `temp/llc-playback-benchmark-puzUfy` (before), `temp/llc-playback-benchmark-djlkz1`, `temp/llc-playback-benchmark-s8sepm` (after). The earlier `JnaZyX` timing run overlapped lint startup and is excluded; `Io6L1v` predates the stale-layout fix and is also excluded.

Runtime reports: `temp/LosslessCut-ZKP-headless-diagnostics/report-2026-10-01T14-24-16-477Z.json`, `temp/llc-integration-smoke-cLc5qW/result.json`, `temp/llc-assisted-smoke-QM1VZf/result.json`, and `reports/transport-layout.json`. The earlier native test failed only its renamed diagnostic-event assertion; it was corrected and rerun with stronger reuse checks.

## October 2: Four Follow-Up Tracks

### Loading and Diagnostics

- Moved COD marker persistence from synchronous whole-collection renderer proxies to validated per-file IPC. Unchanged marker data no longer rewrites settings or creates records just from viewing a video. The old death-only records, visibility, individual removals and OCR queue remain compatible.
- Last-opened path initialization is lazy, and recording both last-file/last-folder preferences uses one settings write. File loading reuses the regular readable handle already validated by the main-process playback stream; the original permission-open fallback remains when streaming is unavailable. Export source-file checks are unchanged.
- Added startup phase, stream-open, range-read/cancellation and FFprobe timing diagnostics. The owned 1.92 GB OBS sample contains 74 MP4 fragments. Chromium probes their headers with many seeks; speculative 1 MB reads discarded several MB per seek. Range reads now begin at 64 KB and grow to 1 MB after 512 KB of continuous consumption. Canceled requests stop without closing the shared player handle.
- The initial renderer JS bundle decreased from about 6,610 KB to 4,936 KB (about 25%). JSON dialogs retain their existing JavaScript highlighting using the light build; GPS map code is loaded when its dialog is opened. This is a measured bundle reduction, not a guaranteed startup-time reduction.

### Export Compatibility

- Corrected crop metadata to add to the source's existing H.264/HEVC SPS crop, rather than overwrite codec padding. Container aspect metadata is kept consistent with requested SPS sample aspect. Other codecs retain display-aspect semantics.
- Corrected MP3 output selection: MIME `audio/mpeg` is shared by MP2 and MP3 and cannot identify MP2 by itself. Codec/extension evidence now selects the proper container, while retaining the real MP2 correction.
- All 25 expanded hidden export checks pass: AVC/HEVC crop and SAR, exact remaining-pixel frame checksums, AAC/MP3/FLAC audio cuts, cover-art duration, MPEG-4 display aspect, audio track language/title editing, external-audio timing offsets, Unicode/spaces/punctuation in filenames, eight-channel audio, B-frame smart-cut duration/decoding, and original chapter names/timing when combining.
- The smart-cut and merge tests wait for animated controls and file metadata to settle. Earlier selector/timing failures were harness failures and are not reported as application fixes. Crop/aspect and MP3 failures were real code defects and were fixed.

### Hardware Refinement

- Added an explicit NVIDIA CUDA decoder option and a separate advanced **FFmpeg-assisted preview encoding** choice: Software, NVIDIA NVENC, or Intel Quick Sync. The new encoder selection affects only disposable assisted-playback frames, not lossless exports, smart-cut joins, or original footage.
- Software decoding/encoding remain the defaults. Decoder failure retries CPU decoding; encoder failure independently retries software encoding. Canceled previews do not restart. Focused mocked-process tests cover independent failures and cancellation.
- Eighteen source/decoder combinations and six source/preview-encoder combinations were exercised on this PC, using real 1080p H.264 plus generated HEVC Main10 and H.264 High10 fixtures. Intel QSV rejected the High10 fixture and the CPU fallback succeeded. A successful requested decode mode is not by itself proof that FFmpeg actually used hardware; hardware-format evidence is retained in the report.
- Both GPU encoders produced 120 valid 800x450 H.264 frames for the four-second samples, with no decode errors. Software was faster in these short tests: real-H.264 preview averages about 534 ms software, 696 ms NVENC, 1,145 ms QSV. Codec/profile, driver, transfer costs and GPU load still matter; no universal GPU speedup is claimed.
- Hidden HEVC playback passes actual picture, 2x speed, seek/resume and decoder fallback with both NVIDIA and Intel preview choices. HDR preview color fidelity and other machines/drivers are not comprehensively validated.

### Newer Upstream Review

GitHub `master` was checked again via `git ls-remote upstream refs/heads/master` on October 2 and still points to `70f2663a7a7c995903701acd2f616d057f4fdc2f`. There are no commits beyond the agreed pin to review or merge. No extra merge was manufactured, and no push/publication/promotion to `ZKP-Custom` occurred.

### Evidence and Recovery

- Recoverable pre-follow-up bundle and complete test distribution/settings: `D:/Codex/LosslessCut-Upstream-Integration/checkpoint-followup-20261001-101446`.
- Export checks: `temp/export-compatibility-pAWJgP/result.json`; hardware matrix: `temp/hardware-matrix-r90AYv/result.json`.
- NVIDIA/Intel live previews: `temp/llc-assisted-smoke-I3xz5V/result.json`, `temp/llc-assisted-smoke-61b1n2/result.json`.
- Native playback: `temp/LosslessCut-ZKP-headless-diagnostics/report-2026-10-02T14-33-08-912Z.json`; UI: `reports/transport-layout.json` (800/1280/1920 pixels, real play-button clicks).
- TypeScript passes, all 134 unit tests pass, and scoped new-helper/test lint passes. Whole-repository lint retains the previously documented baseline; detailed COD OCR accuracy remains deferred.
- Final test revision is `3.69.0-zkp.upstream-test.2`. Production-style test packaging keeps all hardening fuses; inspector-enabled copies are isolated diagnostics only.

### Final Real-File Comparison

Two interleaved before/after runs used executables on C: NVMe, the same three owned 1.92 GB fragmented MP4 copies on D:, and 200 marker-file records. No build/compiler/hardware jobs ran during these comparisons. OS caches and normal user activity were not controlled.

| Measurement | Previous Test Revision | Revision .2 |
| --- | ---: | ---: |
| Median decoded-ready switch, 12 samples each | 607.5 ms | 176.5 ms |
| Mean decoded-ready switch, 12 samples each | 879 ms | 240.8 ms |
| Forward switch range | 360-3,244 ms | 122-274 ms |
| Return switch range | 793-1,124 ms | 333-484 ms |
| Fresh-profile startup, 2 runs each | 7,510 / 3,133 ms | 5,882 / 2,418 ms |
| Working set after run, KiB | 1,337,116 / 1,300,472 | 1,287,980 / 1,272,496 |
| False playback toasts / uncaught exceptions | 0 / 0 | 0 / 0 |

These are observed gains for this machine/sample, not a guarantee for every drive/file. Earlier D:-hosted executable experiments were much more variable: one baseline startup took 63 seconds and a preliminary follow-up hit its 45-second readiness timeout. They are retained, not silently discarded, but are not mixed into the final C:-hosted comparison. The diagnostics make remaining startup/storage stalls distinguishable from decoder/application work.

Summary and exact reports: `reports/four-track-performance.json`, before `temp/llc-playback-benchmark-xOboqy` and `temp/llc-playback-benchmark-p41RL0`, after `temp/llc-playback-benchmark-p8Y7aZ` and `temp/llc-playback-benchmark-8cigT6`. The final broader runtime suite also passes all 25 assertions, including independent hardware controls and retained custom behavior (`temp/llc-integration-smoke-hAGoox/result.json`).
