/* global document */
import { _electron as electron } from 'playwright-core';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const exe = resolve(process.argv[2]);
const run = await mkdtemp(join(tmpdir(), 'llc-assisted-smoke-'));
const profile = join(run, 'profile');
const config = join(run, 'config');
const media = join(run, 'media');
const output = join(run, 'preview');
for (const path of [profile, config, media, output]) await mkdir(path);
const source = join(media, 'low-resolution-hev1-with-audio.mp4');
await exec(join(root, 'ffmpeg/win32-x64/lib/ffmpeg.exe'), ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=550:sample_rate=48000', '-t', '12', '-c:v', 'libx265', '-preset', 'ultrafast', '-x265-params', 'pools=1:frame-threads=1:log-level=error', '-tag:v', 'hev1', '-c:a', 'aac', '-ac', '2', '-y', source], { windowsHide: true, maxBuffer: 1024 * 1024 });
const settings = { version: 2, zkpLegacyKeyBindingsImported: true, language: 'en', simpleMode: false, allowMultipleInstances: true, autoSaveProjectFile: false, enableUpdateCheck: false, enableNativeHevc: false, enableAutoHtml5ify: true, enableAskForFileOpenAction: false, keyframesEnabled: false, playbackVolume: 0, customOutDir: output, ffmpegHwaccel: process.env['LLC_PREVIEW_DECODER'] ?? 'vdpau', ffmpegPreviewEncoder: process.env['LLC_PREVIEW_ENCODER'] ?? 'software', hideNotifications: 'all', hideOsNotifications: 'all', loopCurrentVideo: true };
await writeFile(join(config, 'config.json'), JSON.stringify(settings));
let app;
const assertions = [];
const errors = [];
let failure;
const check = (name, value, details) => { assertions.push({ name, passed: Boolean(value), details }); if (!value) throw new Error(name); };
try {
  app = await electron.launch({ executablePath: exe, args: ['--diagnostic-headless', '--disable-networking', `--config-dir=${config}`, `--user-data-dir=${profile}`, `--settings-json=${JSON.stringify(settings)}`, source], timeout: 90000 });
  const page = await app.firstWindow({ timeout: 60000 });
  await page.setViewportSize({ width: 1280, height: 720 });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.waitForFunction(() => [...document.querySelectorAll('video')].some((video) => video.src.startsWith('blob:') && video.readyState >= 2 && video.videoWidth > 0), undefined, { polling: 50, timeout: 60000 });
  check('Assisted HEVC preview renders a decoded picture', true);
  const before = await page.evaluate(() => [...document.querySelectorAll('video')].map((video) => ({ src: video.src, time: video.currentTime, paused: video.paused })));
  const main = page.getByTestId('main-video');
  if (await main.evaluate((video) => video.paused)) await page.getByTestId('play-toggle').dispatchEvent('click');
  await page.getByTestId('playback-speed').dispatchEvent('contextmenu');
  await page.locator('[data-playback-rate="2"]').dispatchEvent('click');
  await page.waitForTimeout(700);
  const state = await page.evaluate(() => [...document.querySelectorAll('video')].map((video) => ({ src: video.src, time: video.currentTime, paused: video.paused, rate: video.playbackRate, width: video.videoWidth })));
  check('Assisted playback continues after changing speed', state.some((video) => video.src.startsWith('blob:') && !video.paused && video.time > 0) && await main.evaluate((video) => !video.paused && video.playbackRate === 2), { before, state });
  // eslint-disable-next-line no-param-reassign
  await main.evaluate((video) => { video.currentTime = 1; });
  await page.waitForTimeout(1800);
  const afterSeek = await main.evaluate((video) => ({ time: video.currentTime, rate: video.playbackRate, paused: video.paused }));
  check('Assisted preview supports seek/resume at the preferred speed', afterSeek.time > 1.3 && afterSeek.rate === 2 && !afterSeek.paused, afterSeek);
  await page.screenshot({ path: join(run, 'assisted.png') });
  const log = await readFile(join(profile, 'app.log'), 'utf8');
  if (settings.ffmpegHwaccel === 'vdpau') check('Failed hardware decoder falls back to software', log.includes('Hardware preview decoding failed; retrying on the CPU'));
  if (settings.ffmpegPreviewEncoder !== 'software') check('Selected GPU preview encoder is attempted', log.includes(settings.ffmpegPreviewEncoder === 'nvidia' ? 'h264_nvenc' : 'h264_qsv'));
  check('FFmpeg preview uses the original source, not its dummy clock', log.includes(source.replaceAll('\\', '\\\\')) || log.includes(source));
  check('No uncaught renderer errors', errors.length === 0, errors);
} catch (error) {
  failure = error.stack ?? error.message;
} finally { await app?.close(); }
await writeFile(join(run, 'result.json'), JSON.stringify({ passed: failure == null, assertions, errors, failure, run }, null, 2));
console.log(JSON.stringify({ passed: failure == null, report: join(run, 'result.json'), assertions, failure }, null, 2));
if (failure) process.exitCode = 1;
