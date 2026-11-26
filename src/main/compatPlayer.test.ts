// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PassThrough } from 'node:stream';
import { createMediaSourceStream } from './compatPlayer.js';
import { createMediaSourceProcess } from './ffmpeg.js';

vi.mock('./ffmpeg.js', () => ({ createMediaSourceProcess: vi.fn() }));
vi.mock('./logger.js', () => ({ default: { info: vi.fn(), warn: vi.fn() } }));

const factory = vi.mocked(createMediaSourceProcess);
const params = { path: 'fixture.mp4', videoStreamIndex: 0, audioStreams: [], seekTo: 0, rotate: undefined, ffmpegHwaccel: 'none' as const, ffmpegPreviewEncoder: 'nvidia' as const };

function processResult(promise: Promise<unknown>, success = false, stdout = new PassThrough()) {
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

describe('preview stream completion', () => {
  beforeEach(() => factory.mockReset());

  it('preserves the first chunk and finishes repeated reads after the stream has closed', async () => {
    const stdout = new PassThrough();
    factory.mockImplementationOnce(() => processResult(new Promise(() => undefined), true, stdout));
    const preview = createMediaSourceStream(params);
    const read = await preview.promise;
    const closed = new Promise<void>((resolve) => stdout.once('close', resolve));
    stdout.destroy();
    await closed;

    expect((await read!())?.toString()).toBe('preview header');
    expect(await read!()).toBeNull();
    expect(await read!()).toBeNull();
    preview.abort();
  }, 1000);

  it('delivers buffered data and finishes at EOF even without a close event', async () => {
    const stdout = new PassThrough({ autoDestroy: false, emitClose: false });
    factory.mockImplementationOnce(() => processResult(new Promise(() => undefined), true, stdout));
    const preview = createMediaSourceStream(params);
    const read = await preview.promise;
    expect((await read!())?.toString()).toBe('preview header');

    const finalChunk = read!();
    stdout.end(Buffer.from('final frame'));
    expect((await finalChunk)?.toString()).toBe('final frame');
    expect(await read!()).toBeNull();
    expect(stdout.readableEnded).toBe(true);
    expect(stdout.destroyed).toBe(false);
    expect(await read!()).toBeNull();
    expect(['data', 'error', 'end', 'close'].map((event) => stdout.listenerCount(event))).toEqual([0, 0, 0, 0]);
    preview.abort();
    stdout.destroy();
  }, 1000);

  it('rejects a pending read and cleans up its listeners when the stream fails', async () => {
    const stdout = new PassThrough();
    factory.mockImplementationOnce(() => processResult(new Promise(() => undefined), true, stdout));
    const preview = createMediaSourceStream(params);
    const read = await preview.promise;
    await read!();

    const error = new Error('preview output failed');
    const rejected = expect(read!()).rejects.toBe(error);
    stdout.destroy(error);
    await rejected;
    expect(['data', 'error', 'end', 'close'].map((event) => stdout.listenerCount(event))).toEqual([0, 0, 0, 0]);
    preview.abort();
  });

  it('reports an error that occurred before the next read instead of waiting forever', async () => {
    const stdout = new PassThrough();
    factory.mockImplementationOnce(() => processResult(new Promise(() => undefined), true, stdout));
    const preview = createMediaSourceStream(params);
    const read = await preview.promise;
    await read!();

    const error = new Error('preview output already failed');
    const closed = new Promise<void>((resolve) => stdout.once('close', resolve));
    stdout.once('error', () => undefined);
    stdout.destroy(error);
    await closed;

    await expect(read!()).rejects.toBe(error);
    preview.abort();
  }, 1000);
});
