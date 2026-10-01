import { execFile } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { cpus } from 'node:os';

const run = promisify(execFile);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ffmpeg = join(root, 'ffmpeg/win32-x64/lib/ffmpeg.exe');
const ffprobe = join(root, 'ffmpeg/win32-x64/lib/ffprobe.exe');
const reports = resolve(root, '../reports');
await mkdir(reports, { recursive: true });
const rows = [];
for (const source of process.argv.slice(2)) {
  const { stdout } = await run(ffprobe, ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', source], { windowsHide: true, maxBuffer: 4 * 1024 * 1024 });
  const meta = JSON.parse(stdout);
  const video = meta.streams.find((stream) => stream.codec_type === 'video');
  for (const scenario of ['decode', 'preview']) {
    for (const decoder of ['none', 'd3d11va', 'auto']) {
      const samples = [];
      for (let repetition = 0; repetition < 3; repetition += 1) {
        const args = ['-hide_banner', '-loglevel', 'verbose', '-benchmark', ...(decoder === 'none' ? [] : ['-hwaccel', decoder]), '-i', source, '-t', '8', '-map', `0:${video.index}`, '-an', ...(scenario === 'preview' ? ['-vf', 'fps=30,scale=800:-2', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '23'] : []), '-f', 'null', '-'];
        const started = performance.now();
        try {
          const { stderr } = await run(ffmpeg, args, { windowsHide: true, timeout: 120000, maxBuffer: 8 * 1024 * 1024 });
          samples.push({ elapsedMs: Math.round(performance.now() - started), benchmark: stderr.match(/bench: utime=.*$/m)?.[0], hardwareEvidence: stderr.split('\n').filter((line) => /hwaccel|Using.*device|d3d11va|DXVA2|Direct3D/i.test(line)).slice(0, 12) });
        } catch (error) {
          samples.push({ error: error.message, stderr: error.stderr?.slice(-3000) });
          break;
        }
      }
      const values = samples.filter((sample) => sample.elapsedMs != null).map(({ elapsedMs }) => elapsedMs).sort((a, b) => a - b);
      const row = { source, codec: video.codec_name, width: video.width, height: video.height, fps: video.avg_frame_rate, scenario, decoder, samples, medianMs: values[Math.floor(values.length / 2)] };
      rows.push(row);
      console.log(JSON.stringify({ source, scenario, decoder, medianMs: row.medianMs, error: samples.find((sample) => sample.error)?.error }));
    }
  }
}
const output = join(reports, 'hardware-decoding.json');
await writeFile(output, JSON.stringify({ generatedAt: new Date().toISOString(), cpu: cpus()[0]?.model, sourceSeconds: 8, gpuEncoding: false, rows }, null, 2));
console.log(`Report: ${output}`);
