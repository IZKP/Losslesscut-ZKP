// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PassThrough } from 'node:stream';
import { createMediaSourceStream } from './compatPlayer.js';
import { createMediaSourceProcess } from './ffmpeg.js';

vi.mock('./ffmpeg.js', () => ({ createMediaSourceProcess: vi.fn() }));
vi.mock('./logger.js', () => ({ default: { info: vi.fn(), warn: vi.fn() } }));

const factory = vi.mocked(createMediaSourceProcess);
const params = { path: 'fixture.mp4', videoStreamIndex: 0, audioStreams: [], seekTo: 0, rotate: undefined, ffmpegHwaccel: 'none' as const, ffmpegPreviewEncoder: 'nvidia' as const };

function processResult(promise: Promise<unknown>, success = false) {
  const stdout = new PassThrough();
  const process = Object.assign(promise, { stdout, kill: vi.fn() });
  if (success) queueMicrotask(() => stdout.write(Buffer.from('preview header')));
  return process as unknown as ReturnType<typeof createMediaSourceProcess>;
}

describe('independent GPU preview fallbacks', () => {
  beforeEach(() => factory.mockReset());
  it('falls back to software encoding after GPU encoder startup fails', async () => {
    factory.mockImplementationOnce(() => processResult(Promise.reject(new Error('encoder unavailable'))));
    factory.mockImplementationOnce(() => processResult(new Promise(() => undefined), true));
    const preview = createMediaSourceStream(params);
    const read = await preview.promise;
    expect((await read!())?.toString()).toBe('preview header');
    expect(factory.mock.calls[1]![0]).toMatchObject({ ffmpegHwaccel: 'none', ffmpegPreviewEncoder: 'software' });
    preview.abort();
  });
  it('tries software decoding separately before falling back to software encoding', async () => {
    factory.mockImplementationOnce(() => processResult(Promise.reject(new Error('startup failed'))));
    factory.mockImplementationOnce(() => processResult(Promise.reject(new Error('encoder unavailable'))));
    factory.mockImplementationOnce(() => processResult(new Promise(() => undefined), true));
    const preview = createMediaSourceStream({ ...params, ffmpegHwaccel: 'cuda' });
    expect(await preview.promise).toBeTypeOf('function');
    expect(factory.mock.calls.map(([request]) => [request.ffmpegHwaccel, request.ffmpegPreviewEncoder])).toEqual([
      ['cuda', 'nvidia'], ['none', 'nvidia'], ['none', 'software'],
    ]);
    preview.abort();
  });
  it('does not restart a canceled preview on the CPU', async () => {
    let reject!: (error: Error) => void;
    factory.mockImplementationOnce(() => processResult(new Promise((_resolve, fail) => { reject = fail; })));
    const preview = createMediaSourceStream(params);
    preview.abort();
    reject(new Error('aborted'));
    expect(await preview.promise).toBeUndefined();
    expect(factory).toHaveBeenCalledOnce();
  });
});
