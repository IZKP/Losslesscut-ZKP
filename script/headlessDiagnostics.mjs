/* global document */

import { execFile } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { _electron as electron } from 'playwright-core';

const execFileAsync = promisify(execFile);
const scriptDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(scriptDir, '..');
const packagedExe = process.env['LLC_DIAGNOSTIC_EXE'] != null
  ? resolve(process.env['LLC_DIAGNOSTIC_EXE'])
  : join(repoRoot, 'dist', 'win-unpacked', 'LosslessCut ZKP.exe');
const ffmpegPath = process.platform === 'win32'
  ? join(repoRoot, 'ffmpeg', 'win32-x64', 'lib', 'ffmpeg.exe')
  : join(repoRoot, 'ffmpeg', process.platform === 'darwin' ? 'darwin-x64' : 'linux-x64', 'ffmpeg');
const reportRoot = join(tmpdir(), 'LosslessCut-ZKP-headless-diagnostics');

const nowSlug = () => new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-');

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function ensureFile(path, label) {
  try {
    const fileStat = await stat(path);
    assert(fileStat.isFile(), `${label} is not a file: ${path}`);
  } catch (err) {
    throw new Error(`${label} was not found: ${path}`, { cause: err });
  }
}

async function generateFixture(path) {
  await execFileAsync(ffmpegPath, [
    '-hide_banner',
    '-loglevel', 'error',
    '-f', 'lavfi',
    '-i', 'testsrc2=size=640x360:rate=60',
    '-f', 'lavfi',
    '-i', 'sine=frequency=440:sample_rate=48000',
    '-t', '15',
    '-map', '0:v:0',
    '-map', '1:a:0',
    '-map', '1:a:0',
    '-map', '1:a:0',
    '-c:v', 'libx264',
    '-preset', 'ultrafast',
    '-pix_fmt', 'yuv420p',
    '-c:a', 'aac',
    '-movflags', '+faststart',
    '-shortest',
    '-y',
    path,
  ], { windowsHide: true, maxBuffer: 1024 * 1024 });
}

const countLogEvents = (logText, event) => (
  logText.match(new RegExp(String.raw`event: '${event.replaceAll('.', String.raw`\.`)}'`, 'g'))?.length ?? 0
);

const getLoggedDuration = (logText, event) => {
  const escapedEvent = event.replaceAll('.', String.raw`\.`);
  const match = logText.match(new RegExp(String.raw`event: '${escapedEvent}'[\s\S]{0,400}?durationMs: (\d+)`));
  return match != null ? Number(match[1]) : undefined;
};

async function readLogWithRetry(logPath) {
  let lastError;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    try {
      return await readFile(logPath, 'utf8');
    } catch (err) {
      lastError = err;
      await new Promise((resolvePromise) => setTimeout(resolvePromise, 100));
    }
  }
  throw lastError;
}

async function run() {
  await ensureFile(packagedExe, 'Packaged LosslessCut executable');
  await ensureFile(ffmpegPath, 'Bundled FFmpeg');

  await mkdir(reportRoot, { recursive: true });
  const runRoot = await mkdtemp(join(tmpdir(), 'llc-headless-run-'));
  const fixtureDir = join(runRoot, 'fixtures');
  const movedDir = join(runRoot, 'moved');
  const configDir = join(runRoot, 'config');
  const userDataDir = join(runRoot, 'user-data');
  await Promise.all([fixtureDir, movedDir, configDir, userDataDir].map((path) => mkdir(path, { recursive: true })));

  const clipA = join(fixtureDir, 'diagnostic-a.mp4');
  const clipB = join(fixtureDir, 'diagnostic-b.mp4');
  const clipC = join(fixtureDir, 'diagnostic-c.mp4');
  const clipD = join(fixtureDir, 'diagnostic-added.mp4');
  const reportPath = join(reportRoot, `report-${nowSlug()}.json`);
  const screenshotPath = join(reportRoot, `window-${nowSlug()}.png`);
  const copiedLogPath = join(reportRoot, `app-${nowSlug()}.log`);
  const consoleMessages = [];
  const assertions = [];
  const timings = {};
  let electronApp;
  let userDataPath = userDataDir;
  let failure;

  const recordAssertion = (name, passed, details = {}) => {
    assertions.push({ name, passed, ...details });
    assert(passed, `${name} failed`);
  };

  try {
    const fixtureStartedAt = performance.now();
    await generateFixture(clipA);
    await Promise.all([copyFile(clipA, clipB), copyFile(clipA, clipC)]);
    timings.fixtureGenerationMs = Math.round(performance.now() - fixtureStartedAt);

    const settings = {
      allowMultipleInstances: true,
      zkpLegacyKeyBindingsImported: true,
      autoSaveProjectFile: false,
      autoPlayNextFolderPlaylistFile: false,
      autoAdvanceOnCurrentFileRemoved: false,
      enablePlaybackCopyFallback: false,
      enableUpdateCheck: false,
      hideNotifications: 'all',
      hideOsNotifications: 'all',
      playbackVolume: 0,
      simpleMode: false,
    };
    await writeFile(join(configDir, 'config.json'), `${JSON.stringify({ version: 2 })}\n`, 'utf8');
    const launchStartedAt = performance.now();
    electronApp = await electron.launch({
      executablePath: packagedExe,
      args: [
        '--diagnostic-headless',
        '--disable-networking',
        `--user-data-dir=${userDataDir}`,
        `--config-dir=${configDir}`,
        `--settings-json=${JSON.stringify(settings)}`,
        clipA,
      ],
      env: {
        ...process.env,
        ELECTRON_DISABLE_SECURITY_WARNINGS: 'true',
      },
      timeout: 60000,
    });

    electronApp.on('console', (message) => {
      consoleMessages.push({ source: 'main', type: message.type(), text: message.text() });
    });
    const page = await electronApp.firstWindow({ timeout: 30000 });
    // A hidden Chromium window can throttle animation frames; poll state on a timer for reliable timings.
    const waitForFunction = (fn, arg) => page.waitForFunction(fn, arg, { polling: 25 });
    page.setDefaultTimeout(30000);
    page.on('console', (message) => {
      if (message.type() === 'warning' || message.type() === 'error') {
        consoleMessages.push({ source: 'renderer', type: message.type(), text: message.text() });
      }
    });
    page.on('pageerror', (err) => consoleMessages.push({ source: 'renderer', type: 'pageerror', text: err.stack ?? err.message }));
    userDataPath = await electronApp.evaluate(({ app }) => app.getPath('userData'));

    await waitForFunction((expectedTitle) => document.title.includes(expectedTitle), basename(clipA));
    timings.windowReadyMs = Math.round(performance.now() - launchStartedAt);

    const mainVideo = page.getByTestId('main-video');
    await mainVideo.waitFor({ state: 'attached' });
    await waitForFunction(() => {
      const video = document.querySelector('[data-testid="main-video"]');
      return video?.tagName === 'VIDEO' && video.readyState >= 2 && video.duration > 0;
    });
    timings.videoReadyMs = Math.round(performance.now() - launchStartedAt);

    await waitForFunction(() => document.querySelectorAll('[data-folder-row="true"]').length === 3);
    recordAssertion('Initial folder playlist contains generated fixtures', true, { rowCount: 3 });

    // A,C,B deliberately differs from the folder's A,B,C order.
    for (const path of [clipA, clipC, clipB]) {
      await page.locator('[data-folder-row="true"]').filter({ hasText: basename(path) }).locator('svg[role="button"]').dispatchEvent('click');
    }
    await page.getByRole('button', { name: /^Batch file list/ }).dispatchEvent('click');
    await page.waitForTimeout(350);
    const batchLog = await readLogWithRetry(join(userDataPath, 'app.log'));
    const batchQueues = [...batchLog.matchAll(/event: 'preload.queue',[\s\S]*?\n\}/g)].map((match) => match[0]).filter((entry) => entry.includes("mode: 'batch'"));
    const batchQueue = batchQueues.at(-1) ?? '';
    recordAssertion('Batch preloads follow custom A,C,B order', batchQueue.includes('diagnostic-c.mp4') && batchQueue.indexOf('diagnostic-c.mp4') < batchQueue.indexOf('diagnostic-b.mp4'), { batchQueue });
    await page.getByRole('button', { name: /^Folder playlist/ }).dispatchEvent('click');
    await waitForFunction(() => document.querySelectorAll('[data-folder-row="true"]').length === 3);

    const initialPlaybackState = await mainVideo.evaluate((video) => ({ currentTime: video.currentTime, paused: video.paused }));
    if (initialPlaybackState.paused) await page.getByTestId('play-toggle').click({ force: true });
    const playbackStart = await mainVideo.evaluate((video) => ({ currentTime: video.currentTime, paused: video.paused }));
    await page.waitForTimeout(900);
    const playbackAfter = await mainVideo.evaluate((video) => ({ currentTime: video.currentTime, paused: video.paused }));
    recordAssertion('Playback advances headlessly', !playbackAfter.paused && playbackAfter.currentTime > playbackStart.currentTime + 0.25, { playbackStart, playbackAfter });

    await page.getByTestId('playback-speed').click({ button: 'right', force: true });
    await page.locator('[data-playback-rate="2"]').click({ force: true });
    await waitForFunction(() => {
      const video = document.querySelector('[data-testid="main-video"]');
      return video?.tagName === 'VIDEO' && Math.abs(video.playbackRate - 2) < 0.01 && !video.paused;
    });
    const speedStart = await mainVideo.evaluate((video) => video.currentTime);
    await page.waitForTimeout(800);
    const speedEnd = await mainVideo.evaluate((video) => video.currentTime);
    recordAssertion('Changing speed keeps playback running', speedEnd > speedStart + 0.7, { playbackRate: 2, speedStart, speedEnd });

    await mainVideo.evaluate((video) => { const player = video; player.dataset.bufferIdentity = 'original-A'; });
    const switchStartedAt = performance.now();
    const transitionCover = page.getByTestId('video-transition-cover');
    const captureCountBeforeSwitch = Number(await transitionCover.getAttribute('data-capture-count'));
    const clipBRow = page.locator('[data-folder-row="true"]').filter({ hasText: basename(clipB) });
    await clipBRow.locator('[role="button"]').first().click({ force: true });
    await waitForFunction((previousCount) => Number(document.querySelector('[data-testid="video-transition-cover"]')?.dataset.captureCount) > previousCount, captureCountBeforeSwitch);
    const transitionCoverState = await transitionCover.evaluate((canvas) => ({
      captureCount: Number(canvas.dataset.captureCount),
      width: Number(canvas.dataset.capturedWidth),
      height: Number(canvas.dataset.capturedHeight),
      visible: canvas.dataset.visible,
    }));
    await waitForFunction((expectedTitle) => document.title.includes(expectedTitle), basename(clipB));
    timings.fileSwitchStateCommitMs = Math.round(performance.now() - switchStartedAt);
    await waitForFunction(() => {
      const video = document.querySelector('[data-testid="main-video"]');
      const cover = document.querySelector('[data-testid="video-transition-cover"]');
      return video?.tagName === 'VIDEO' && video.readyState >= 2 && cover?.dataset.visible === 'false';
    });
    timings.fileSwitchReadyMs = Math.round(performance.now() - switchStartedAt);
    recordAssertion('Previous frame covers the file switch', transitionCoverState.captureCount > captureCountBeforeSwitch && transitionCoverState.width > 0 && transitionCoverState.height > 0, transitionCoverState);
    const switchLog = await readLogWithRetry(join(userDataPath, 'app.log'));
    const commitTimings = [...switchLog.matchAll(/stage: 'state-committed',[\s\S]*?totalMs: (\d+)/g)];
    timings.loggedStateCommitMs = Number(commitTimings.at(-1)?.[1]);
    recordAssertion('File switch state commits promptly', timings.loggedStateCommitMs < 300, { loggedStateCommitMs: timings.loggedStateCommitMs, observedMs: timings.fileSwitchStateCommitMs });
    recordAssertion('Buffered four-track switch stays within budget', timings.fileSwitchReadyMs < 1500, { fileSwitchReadyMs: timings.fileSwitchReadyMs });
    const playbackFailureToastCount = await page.getByText('Unable to playback this file', { exact: false }).count();
    recordAssertion('File switch shows no false playback failure toast', playbackFailureToastCount === 0, { playbackFailureToastCount });

    await page.getByTestId('playback-speed').click({ button: 'right', force: true });
    await page.locator('[data-playback-rate="1.5"]').click({ force: true });
    await mainVideo.evaluate((video) => { const player = video; player.currentTime = 1; });
    await page.waitForTimeout(600);
    const adoptedPlayback = await mainVideo.evaluate((video) => ({ rate: video.playbackRate, time: video.currentTime, paused: video.paused }));
    recordAssertion('Adopted player supports speed changes and seeking', adoptedPlayback.rate === 1.5 && !adoptedPlayback.paused && adoptedPlayback.time > 1.2, adoptedPlayback);

    await page.locator('[data-folder-row="true"]').filter({ hasText: basename(clipA) }).locator('[role="button"]').first().dispatchEvent('click');
    await waitForFunction((name) => {
      const video = document.querySelector('[data-testid="main-video"]');
      return document.title.includes(name) && video?.readyState >= 2 && video.dataset.bufferIdentity === 'original-A';
    }, basename(clipA));
    recordAssertion('Going back reuses the original video element', true);
    await clipBRow.locator('[role="button"]').first().dispatchEvent('click');
    await waitForFunction((name) => {
      const video = document.querySelector('[data-testid="main-video"]');
      return document.title.includes(name) && video?.readyState >= 2 && !video.paused && video.playbackRate === 1.5;
    }, basename(clipB));
    recordAssertion('Repeated switches preserve speed and autoplay', true);

    const beforeMoveTime = await mainVideo.evaluate((video) => video.currentTime);
    await rename(clipB, join(movedDir, basename(clipB)));
    await waitForFunction((removedPath) => {
      const row = [...document.querySelectorAll('[data-folder-row="true"]')]
        .find((candidate) => candidate.dataset.path === removedPath);
      return row?.querySelector('[title*="File moved or missing"]') != null;
    }, clipB);
    await page.waitForTimeout(800);
    const afterMoveState = await mainVideo.evaluate((video) => ({ currentTime: video.currentTime, paused: video.paused, error: video.error?.message }));
    recordAssertion('Moved current file remains playable from the open stream', !afterMoveState.paused && afterMoveState.currentTime > beforeMoveTime + 0.35 && afterMoveState.error == null, { beforeMoveTime, afterMoveState });

    await copyFile(clipC, clipD);
    await waitForFunction((addedPath) => [...document.querySelectorAll('[data-folder-row="true"]')]
      .some((row) => row.dataset.path === addedPath), clipD);
    const finalRowCount = await page.locator('[data-folder-row="true"]').count();
    recordAssertion('Filesystem watcher adds new videos without polling', finalRowCount === 4, { finalRowCount });

    await page.screenshot({ path: screenshotPath });
    await page.waitForTimeout(3200);
  } catch (err) {
    failure = { message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined };
  } finally {
    if (electronApp != null) {
      try {
        await electronApp.close();
      } catch (err) {
        consoleMessages.push({ source: 'runner', type: 'close-error', text: err instanceof Error ? err.message : String(err) });
      }
    }
  }

  let logText = '';
  try {
    logText = await readLogWithRetry(join(userDataPath, 'app.log'));
    await writeFile(copiedLogPath, logText, 'utf8');
  } catch (err) {
    failure ??= { message: `Could not read isolated app log: ${err instanceof Error ? err.message : String(err)}` };
  }

  const logMetrics = {
    adoptedPlayers: countLogEvents(logText, 'preload.playerAdopted'),
    preloadHits: countLogEvents(logText, 'preload.hit'),
    preloadedFrames: countLogEvents(logText, 'preload.frameReady'),
    playbackStreamSuccesses: countLogEvents(logText, 'playbackStream.success'),
    playbackStreamSetupMs: getLoggedDuration(logText, 'playbackStream.success'),
    folderScans: countLogEvents(logText, 'folderPlaylist.scan'),
    legacyPollingStarts: countLogEvents(logText, 'folderPlaylist.scan.start'),
    videoErrors: countLogEvents(logText, 'video.error'),
  };

  try {
    recordAssertion('Zero-copy playback stream initialized', logMetrics.playbackStreamSuccesses >= 1, logMetrics);
    recordAssertion('Next video was buffered and its stream reused', logMetrics.preloadHits > 0 && logMetrics.preloadedFrames > 0, logMetrics);
    recordAssertion('Prepared player was adopted instead of discarded', logMetrics.adoptedPlayers > 0, logMetrics);
    recordAssertion('Legacy 2.5 second polling is absent', logMetrics.legacyPollingStarts === 0 && logMetrics.folderScans <= 5, logMetrics);
    recordAssertion('No video element errors were logged', logMetrics.videoErrors === 0, logMetrics);
  } catch (err) {
    failure ??= { message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined };
  }

  const report = {
    passed: failure == null && assertions.every((item) => item.passed),
    generatedAt: new Date().toISOString(),
    executable: packagedExe,
    isolatedUserData: userDataPath,
    assertions,
    timings,
    logMetrics,
    consoleMessages,
    failure,
    artifacts: {
      screenshot: screenshotPath,
      log: copiedLogPath,
      report: reportPath,
    },
  };
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  assert(dirname(resolve(runRoot)) === resolve(tmpdir()) && basename(runRoot).startsWith('llc-headless-run-'), 'Refusing to remove an unexpected diagnostics directory');
  await rm(runRoot, { recursive: true, force: true });

  process.stdout.write(`${JSON.stringify({ passed: report.passed, reportPath, timings, logMetrics, failure }, null, 2)}\n`);
  if (!report.passed) process.exitCode = 1;
}

await run();
