/* global document, getComputedStyle */
import { _electron as electron } from 'playwright-core';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createServer } from 'node:net';
import { request } from 'node:http';

const exec = promisify(execFile);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const exe = resolve(process.argv[2]);
const ffmpeg = join(root, 'ffmpeg/win32-x64/lib/ffmpeg.exe');
const ffprobe = join(root, 'ffmpeg/win32-x64/lib/ffprobe.exe');
const run = await mkdtemp(join(tmpdir(), 'llc-integration-smoke-'));
const media = join(run, 'media');
const profile = join(run, 'profile');
const config = join(run, 'config');
const output = join(run, 'exports/deep/nested');
for (const path of [media, profile, config]) await mkdir(path);
const clipA = join(media, 'smoke-a.mp4');
const clipB = join(media, 'smoke-b.mp4');
await exec(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x368:rate=60', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000', '-t', '8', '-map', '0:v', '-map', '1:a', '-map', '1:a', '-map', '1:a', '-c:v', 'libx264', '-preset', 'fast', '-g', '30', '-bf', '1', '-c:a', 'aac', '-ac', '2', '-movflags', '+faststart', '-y', clipA], { windowsHide: true });
await exec(ffmpeg, ['-v', 'error', '-i', clipA, '-map', '0', '-c', 'copy', '-y', clipB], { windowsHide: true });
const portServer = createServer();
await new Promise((done) => portServer.listen(0, '127.0.0.1', done));
const { port } = portServer.address();
await new Promise((done) => portServer.close(done));
const settings = {
  version: 2,
  zkpLegacyKeyBindingsImported: true,
  simpleMode: false,
  language: 'en',
  allowMultipleInstances: true,
  autoSaveProjectFile: false,
  enableUpdateCheck: false,
  enableAskForFileOpenAction: false,
  enableImportChapters: 'never',
  playbackVolume: 0,
  hideNotifications: 'all',
  hideOsNotifications: 'all',
  keyframesEnabled: false,
  autoPlayNextFolderPlaylistFile: false,
  autoAdvanceOnCurrentFileRemoved: false,
  enablePlaybackCopyFallback: false,
  loopCurrentVideo: false,
  loopCurrentSegment: false,
  customOutDir: output,
  exportConfirmEnabled: false,
  codDeathMarkersByFile: {
    [clipA]: { markers: [2], finalKillcamMarkers: [3], visible: true, updatedAt: Date.now() },
    [clipB]: { markers: [1], visible: true, updatedAt: Date.now() },
  },
};
await writeFile(join(config, 'config.json'), JSON.stringify(settings));
const assertions = [];
const errors = [];
const check = (name, value, detail) => {
  assertions.push({ name, passed: Boolean(value), detail });
  if (!value) throw new Error(name);
};
const http = (path, body, headers, signal) => new Promise((done, fail) => {
  const req = request({ hostname: '127.0.0.1', port, path, method: body === undefined ? 'GET' : 'POST', headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers }, signal }, (res) => {
    let text = '';
    res.setEncoding('utf8');
    res.on('data', (chunk) => { text += chunk; });
    res.on('end', () => done({ status: res.statusCode, text }));
  });
  req.on('error', fail);
  req.end(body === undefined ? undefined : JSON.stringify(body));
});
const action = async (name, body = {}) => {
  const result = await http(`/api/action/${name}`, body);
  if (result.status !== 200) throw new Error(`${name}: ${result.status}: ${result.text}`);
};
let app;
let failure;
try {
  app = await electron.launch({ executablePath: exe, args: ['--diagnostic-headless', '--disable-networking', `--http-api=${port}`, `--config-dir=${config}`, `--user-data-dir=${profile}`, `--settings-json=${JSON.stringify(settings)}`, clipA], timeout: 90000 });
  const page = await app.firstWindow({ timeout: 60000 });
  await page.setViewportSize({ width: 1280, height: 720 });
  page.on('pageerror', (error) => errors.push(error.stack ?? error.message));
  const wait = (fn, arg) => page.waitForFunction(fn, arg, { polling: 25, timeout: 45000 });
  await wait(() => document.querySelector('[data-testid="main-video"]')?.readyState >= 2);
  await page.getByTestId('main-video').evaluate((video) => { const player = video; player.dataset.bufferIdentity = 'settings-active'; });
  await action('toggleSettings');
  const advanced = page.getByText('Show advanced settings', { exact: true }).locator('xpath=ancestor::tr').getByRole('switch');
  if (await advanced.getAttribute('aria-checked') !== 'true') await advanced.dispatchEvent('click');
  const previewEncoder = page.getByText('FFmpeg-assisted preview encoding', { exact: true }).locator('xpath=ancestor::tr[1]').getByRole('combobox');
  const hardwareDecoder = page.getByText('FFmpeg hardware decoding', { exact: true }).locator('xpath=ancestor::tr[1]').getByRole('combobox');
  check('GPU preview encoding defaults to software independently of decoding', await previewEncoder.inputValue() === 'software' && await hardwareDecoder.inputValue() === 'none');
  await previewEncoder.selectOption('nvidia');
  await hardwareDecoder.selectOption('cuda');
  check('GPU encoding and CUDA decoding controls accept independent selections', await previewEncoder.inputValue() === 'nvidia' && await hardwareDecoder.inputValue() === 'cuda');
  await previewEncoder.selectOption('software');
  await hardwareDecoder.selectOption('none');
  const bufferCount = page.getByText('Background video players', { exact: true }).locator('xpath=ancestor::tr').getByRole('combobox');
  const bufferBudget = page.getByText('Background buffer budget (estimated)', { exact: true }).locator('xpath=ancestor::tr').getByRole('combobox');
  check('Old settings receive safe background-buffer defaults', await bufferCount.inputValue() === '3' && await bufferBudget.inputValue() === '256');
  await bufferCount.selectOption('0');
  await page.waitForTimeout(200);
  check('Disabling background buffering leaves the active player intact', await page.getByTestId('main-video').evaluate((video) => video.dataset.bufferIdentity === 'settings-active' && video.readyState >= 2 && !video.error));
  await bufferCount.selectOption('3');
  await bufferBudget.selectOption('128');
  await action('toggleSettings');
  await action('pause');
  const red = page.locator('[data-cod-marker="death"]');
  const gold = page.locator('[data-cod-marker="finalKillcam"]');
  check('Both COD marker kinds load from saved data', await red.count() === 1 && await gold.count() === 1);
  const markerStyle = await red.evaluate((element) => ({ color: getComputedStyle(element).backgroundColor, opacity: getComputedStyle(element).opacity, shadow: getComputedStyle(element).boxShadow }));
  check('Death marker is solid red without glow', markerStyle.color === 'rgb(255, 0, 0)' && markerStyle.opacity === '1' && markerStyle.shadow === 'none', markerStyle);
  await red.dispatchEvent('click');
  await wait(() => Math.abs(document.querySelector('[data-testid="main-video"]').currentTime - 2) < 0.1);
  check('Normal marker click seeks without deleting', await red.count() === 1 && await gold.count() === 1);
  await page.getByRole('button', { name: 'Remove Mode', exact: true }).dispatchEvent('click');
  await gold.dispatchEvent('click');
  await wait(() => document.querySelectorAll('[data-cod-marker="finalKillcam"]').length === 0);
  check('Remove Mode removes only the clicked marker', await red.count() === 1);
  await page.getByRole('button', { name: 'Hide Deaths', exact: true }).dispatchEvent('click');
  check('Visibility hides all COD markers', await red.count() === 0 && await gold.count() === 0);

  await action('goToTimecodeDirect', { time: '00:00:01.000' });
  await action('setCutStart');
  await action('goToTimecodeDirect', { time: '00:00:02.000' });
  await action('setCutEnd');
  await page.getByTitle('Loop highlighted segment', { exact: true }).dispatchEvent('click');
  await page.getByTestId('playback-speed').dispatchEvent('contextmenu');
  await page.locator('[data-playback-rate="2"]').dispatchEvent('click');
  await page.waitForTimeout(1000);
  const loopState = await page.getByTestId('main-video').evaluate((video) => ({ time: video.currentTime, rate: video.playbackRate, paused: video.paused }));
  check('Segment loop remains playing at the selected speed', !loopState.paused && loopState.rate === 2 && loopState.time >= 0.9 && loopState.time <= 2.2, loopState);
  await action('openFiles', [clipB]);
  await wait((name) => document.title.includes(name) && document.querySelector('[data-testid="main-video"]')?.readyState >= 2, basename(clipB));
  await wait(() => document.querySelector('[title="Loop highlighted segment"]')?.getAttribute('aria-pressed') === 'true');
  check('Segment loop persists when switching videos', true);
  check('Old death-only COD data remains compatible', await red.count() === 1 && await gold.count() === 0);
  await page.getByTitle('Loop highlighted segment', { exact: true }).dispatchEvent('click');
  await action('pause');
  await action('openFiles', [clipA]);
  await wait((name) => document.title.includes(name) && document.querySelector('[data-testid="main-video"]')?.readyState >= 2, basename(clipA));
  check('Marker edits/visibility persist on file switches', await red.count() === 0 && await gold.count() === 0);

  check('HTTP API rejects browser Origins', (await http('/api/action/pause', {}, { Origin: 'http://localhost' })).status === 403);
  check('HTTP API rejects foreign Hosts', (await http('/', undefined, { Host: `untrusted.example:${port}` })).status === 403);
  check('Unknown awaited event is rejected', (await http('/api/await-event/unknown', {})).status === 400);
  const canceled = new AbortController();
  // Start the subscription before aborting it; awaiting here would prevent the cancellation.
  // eslint-disable-next-line unicorn/prefer-top-level-await
  const pending = http('/api/await-event/export-complete', {}, {}, canceled.signal).catch((error) => error.name);
  await page.waitForTimeout(100);
  canceled.abort();
  check('Await-event clients can cancel without breaking the API', await pending === 'AbortError' && (await http('/')).status === 200);

  await action('pause');
  await action('goToTimecodeDirect', { time: '00:00:02.000' });
  await action('setCutStart');
  await action('goToTimecodeDirect', { time: '00:00:03.000' });
  await action('setCutEnd');
  const eventStart = http('/api/await-event/export-start', {});
  const eventEnd = http('/api/await-event/export-complete', {});
  await page.waitForTimeout(150);
  await action('export');
  const start = JSON.parse((await eventStart).text);
  const end = JSON.parse((await eventEnd).text);
  check('Export start and complete events arrive through HTTP', start.path === clipA && end.paths?.length === 1, { start, end });
  const exported = end.paths[0];
  const { stdout } = await exec(ffprobe, ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', exported], { windowsHide: true });
  const exportedMeta = JSON.parse(stdout);
  check('Export creates missing nested output directories', exported.startsWith(output) && (await readdir(output)).length > 0);
  check('Export preserves the video and all three audio tracks', exportedMeta.streams.length === 4 && exportedMeta.streams[0].codec_name === 'h264', exportedMeta.streams.map((stream) => ({ codec: stream.codec_name, type: stream.codec_type })));
  const duration = Number(exportedMeta.format.duration);
  check('Keyframe-aligned export duration is correct', duration >= 0.95 && duration <= 1.2, duration);
  await rename(clipA, join(run, 'moved-a.mp4'));
  const failedEvent = http('/api/await-event/export-complete', {});
  await page.waitForTimeout(150);
  await action('export');
  const failedResult = JSON.parse((await failedEvent).text);
  check('Missing original source blocks export rather than exporting a proxy', failedResult.paths == null);
  await wait((path) => [...document.querySelectorAll('[data-folder-row="true"]')].some((element) => element.dataset.path === path && element.querySelector('[title*="File moved or missing"]')), clipA);
  check('Removing the playing source does not unload the folder list', await page.locator('[data-folder-row="true"]').count() >= 2);
  await page.screenshot({ path: join(run, 'smoke.png') });
  check('No uncaught renderer exceptions', errors.length === 0, errors);
} catch (error) {
  failure = error.stack ?? error.message;
} finally {
  await app?.close();
}
const saved = JSON.parse(await readFile(join(config, 'config.json'), 'utf8'));
const bufferSettingsPersisted = saved.playbackBufferCount === 3 && saved.playbackBufferBudgetMb === 128;
assertions.push({ name: 'Background buffer settings persist after closing', passed: bufferSettingsPersisted });
if (!bufferSettingsPersisted) failure ??= 'Background buffer settings did not persist';
const report = { passed: failure == null, run, assertions, errors, failure, persistedMarkers: saved.codDeathMarkersByFile, settings: { loopCurrentSegment: saved.loopCurrentSegment, ffmpegHwaccel: saved.ffmpegHwaccel } };
await writeFile(join(run, 'result.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ passed: report.passed, report: join(run, 'result.json'), assertions, failure }, null, 2));
if (failure) process.exitCode = 1;
