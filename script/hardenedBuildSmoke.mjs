import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:net';
import { getCurrentFuseWire, FuseV1Options } from '@electron/fuses';

const exe = resolve(process.argv[2]);
const source = resolve(process.argv[3]);
const run = await mkdtemp(join(tmpdir(), 'llc-hardened-smoke-'));
const profile = join(run, 'profile');
const config = join(run, 'config');
const output = join(run, 'exports');
await mkdir(profile);
await mkdir(config);
await mkdir(output);
const settings = { version: 2, zkpLegacyKeyBindingsImported: true, language: 'en', simpleMode: false, allowMultipleInstances: true, autoSaveProjectFile: false, enableUpdateCheck: false, playbackVolume: 0, hideNotifications: 'all', hideOsNotifications: 'all', keyframesEnabled: false, customOutDir: output, exportConfirmEnabled: false };
await writeFile(join(config, 'config.json'), JSON.stringify(settings));
const server = createServer();
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const { port } = server.address();
await new Promise((done) => server.close(done));
const fuses = await getCurrentFuseWire(exe);
const enabled = 49;
const disabled = 48;
const checks = {
  RunAsNodeDisabled: fuses[FuseV1Options.RunAsNode] === disabled,
  NodeOptionsDisabled: fuses[FuseV1Options.EnableNodeOptionsEnvironmentVariable] === disabled,
  InspectorDisabled: fuses[FuseV1Options.EnableNodeCliInspectArguments] === disabled,
  AsarIntegrityEnabled: fuses[FuseV1Options.EnableEmbeddedAsarIntegrityValidation] === enabled,
  AsarOnlyEnabled: fuses[FuseV1Options.OnlyLoadAppFromAsar] === enabled,
};
let logs = '';
let failure;
const child = spawn(exe, ['--diagnostic-headless', '--disable-networking', `--http-api=${port}`, `--config-dir=${config}`, `--user-data-dir=${profile}`, `--settings-json=${JSON.stringify(settings)}`, source], {
  windowsHide: true,
  env: { ...process.env, NODE_OPTIONS: '--this-is-intentionally-invalid', ELECTRON_RUN_AS_NODE: '1' },
});
child.stdout.on('data', (chunk) => { logs += chunk; });
child.stderr.on('data', (chunk) => { logs += chunk; });
const closed = new Promise((done) => child.once('exit', (code) => done(code)));
try {
  if (!Object.values(checks).every(Boolean)) throw new Error('Production fuse policy failed');
  const deadline = Date.now() + 90000;
  for (;;) {
    if (child.exitCode != null) throw new Error(`Build exited before ready: ${child.exitCode}`);
    try {
      const text = await readFile(join(profile, 'app.log'), 'utf8');
      if (text.includes("event: 'loadMedia.playable'")) break;
    } catch { /* Wait for startup. */ }
    if (Date.now() > deadline) throw new Error('Timed out waiting for hardened build playback');
    await new Promise((done) => setTimeout(done, 100));
  }
  checks.LaunchesWithBlockedNodeEnvironmentOptions = true;
  checks.DecodesInitialVideo = true;
  const base = `http://127.0.0.1:${port}`;
  const event = fetch(`${base}/api/await-event/export-complete`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  await new Promise((done) => setTimeout(done, 150));
  const action = await fetch(`${base}/api/action/export`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  if (action.status !== 200) throw new Error('Hardened build export action failed');
  const result = await (await event).json();
  checks.ExportEventReceived = result.paths?.length === 1;
  if (!checks.ExportEventReceived) throw new Error('Export completion was unsuccessful');
  checks.BrowserOriginRejected = (await fetch(`${base}/api/action/pause`, { method: 'POST', headers: { Origin: 'http://untrusted.example' } })).status === 403;
} catch (error) { failure = error.stack ?? error.message; } finally {
  child.kill();
  await closed;
}
const report = { passed: failure == null, exe, source, run, checks, failure, logs };
await writeFile(join(run, 'result.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ passed: report.passed, report: join(run, 'result.json'), checks, failure }, null, 2));
if (failure) process.exitCode = 1;
