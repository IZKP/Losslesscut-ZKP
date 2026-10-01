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
5. In progress: hidden runtime/export tests, real-file performance comparisons, and Windows artifact validation.
6. Pending: final separate hardened test build and handoff. No installation, upstream push, release publication, or merge into `ZKP-Custom` is authorized by this integration.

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

## Evidence and Remaining Work

- TypeScript checks have passed during integration; final checks will be recorded after runtime fixes.
- 107 unit tests currently pass, including new event lifecycle, decoder fallback, original chapter duration/offset, playlist-order, and external-URL tests.
- The hidden synthetic playback runner passed warmed-player adoption, speed changes/seeking, source moves, watcher additions, and no false playback error toasts. A timer-based poll replaces hidden-window animation-frame polling in timing checks.
- Real-file baseline/integration comparisons, persisted loop/COD-marker interactions, export/event checks, software-preview fallback, final fuses/icon verification, and the hardened launch smoke test remain to be completed.
- Detailed COD OCR accuracy testing and visible owner acceptance (particularly fullscreen and unusual codec/GPU combinations) are deferred.
