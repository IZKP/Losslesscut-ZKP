/* global document */
import { _electron as electron } from 'playwright-core';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { tmpdir, cpus } from 'node:os';

const exe = resolve(process.argv[2]);
const clips = process.argv.slice(3).map((path) => resolve(path));
if (clips.length < 2) throw new Error('Pass an executable and at least two existing videos. Media is read only.');
const run = await mkdtemp(join(tmpdir(), 'llc-playback-benchmark-'));
const config = join(run, 'config');
const profile = join(run, 'profile');
await mkdir(config);
await mkdir(profile);
const settings = {
  version: 2,
  zkpLegacyKeyBindingsImported: true,
  language: 'en',
  simpleMode: false,
  allowMultipleInstances: true,
  autoSaveProjectFile: false,
  autoPlayNextFolderPlaylistFile: false,
  autoAdvanceOnCurrentFileRemoved: false,
  enablePlaybackCopyFallback: false,
  enableUpdateCheck: false,
  hideNotifications: 'all',
  hideOsNotifications: 'all',
  enableAskForFileOpenAction: false,
  playbackVolume: 0,
  thumbnailsEnabled: false,
  keyframesEnabled: false,
  loopCurrentVideo: false,
  loopCurrentSegment: false,
};
const markerFiles = Math.min(200, Math.max(0, Number(process.env['LLC_BENCHMARK_MARKERS'] ?? 0)));
if (markerFiles > 0) settings.codDeathMarkersByFile = Object.fromEntries(Array.from({ length: markerFiles }, (_, index) => [`C:\\marker-cache\\${index}.mp4`, { markers: [1, 2, 3], finalKillcamMarkers: [4], visible: true, updatedAt: index }]));
await writeFile(join(config, 'config.json'), JSON.stringify(settings));
const result = { exe, clips, markerFiles, generatedAt: new Date().toISOString(), cpu: cpus()[0]?.model, samples: [], errors: [], run };
let app;
try {
  const start = performance.now();
  app = await electron.launch({
    executablePath: exe,
    args: ['--diagnostic-headless', '--disable-networking', `--config-dir=${config}`, `--user-data-dir=${profile}`, `--settings-json=${JSON.stringify({ ...settings, codDeathMarkersByFile: undefined })}`, clips[0]],
    timeout: 90000,
  });
  const page = await app.firstWindow({ timeout: 60000 });
  page.on('pageerror', (error) => result.errors.push(error.message));
  const waitReady = (path) => page.waitForFunction((name) => {
    const video = document.querySelector('[data-testid="main-video"]');
    if (!video || video.readyState < 2 || video.videoWidth <= 0 || !document.title.includes(name)) return false;
    try { return decodeURIComponent(new URL(video.currentSrc).pathname).endsWith(name); } catch { return false; }
  }, basename(path), { polling: 25, timeout: 120000 });
  await waitReady(clips[0]);
  result.coldStartupReadyMs = Math.round(performance.now() - start);
  await page.waitForFunction(() => document.querySelectorAll('[data-folder-row="true"]').length >= 2, undefined, { polling: 50 });
  result.memoryBeforeKiB = await app.evaluate(({ app: application }) => application.getAppMetrics().reduce((total, process) => total + process.memory.workingSetSize, 0));
  // Repeat in the same order, waiting for the next players and metadata to warm.
  for (let round = 0; round < 2; round += 1) {
    for (const path of [...clips.slice(1), clips[0]]) {
      await page.waitForTimeout(2200);
      const started = performance.now();
      const row = page.locator('[data-folder-row="true"]').filter({ hasText: basename(path) });
      await row.locator('[role="button"]').first().dispatchEvent('click');
      await waitReady(path);
      const decodedMs = Math.round(performance.now() - started);
      await page.waitForFunction(() => document.querySelector('[data-testid="video-transition-cover"]')?.dataset.visible !== 'true', undefined, { polling: 25 });
      result.samples.push({ round, path, decodedMs, coverReleasedMs: Math.round(performance.now() - started) });
    }
  }
  result.memoryAfterKiB = await app.evaluate(({ app: application }) => application.getAppMetrics().reduce((total, process) => total + process.memory.workingSetSize, 0));
  result.falsePlaybackToasts = await page.getByText('Unable to playback this file', { exact: false }).count();
  await page.screenshot({ path: join(run, 'playback.png') });
} catch (error) {
  result.failure = error.stack ?? error.message;
} finally {
  await app?.close();
}
try { result.log = await readFile(join(profile, 'app.log'), 'utf8'); } catch { /* Report the primary failure. */ }
const output = join(run, 'result.json');
await writeFile(output, JSON.stringify(result, null, 2));
const times = result.samples.map(({ decodedMs }) => decodedMs).sort((a, b) => a - b);
const median = times.length > 0 ? times[Math.floor(times.length / 2)] : undefined;
console.log(JSON.stringify({ report: output, coldStartupReadyMs: result.coldStartupReadyMs, medianDecodedMs: median, samples: result.samples, errors: result.errors, memoryBeforeKiB: result.memoryBeforeKiB, memoryAfterKiB: result.memoryAfterKiB, falsePlaybackToasts: result.falsePlaybackToasts, failure: result.failure }, null, 2));
if (result.failure || result.errors.length > 0) process.exitCode = 1;
