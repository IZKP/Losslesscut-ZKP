import { describe, expect, it, vi } from 'vitest';
import { PlaybackBuffers, getBufferTargets } from './playbackBuffers';
import type { PlaybackStream } from './playbackBuffers';

function harness(open: (path: string) => Promise<PlaybackStream> = async (path) => ({ token: path, url: `stream:${path}` })) {
  const videos: HTMLVideoElement[] = [];
  const close = vi.fn(async () => undefined);
  const events = vi.fn();
  const buffers = new PlaybackBuffers({
    createVideo: () => {
      const video = {
        muted: false,
        preload: '',
        src: '',
        currentTime: 0,
        readyState: 4,
        videoWidth: 1920,
        videoHeight: 1080,
        buffered: { length: 1, start: () => 0, end: () => 2 },
        onloadeddata: null,
        onerror: null,
        error: null,
        pause: vi.fn(),
        load: vi.fn(),
        removeAttribute: vi.fn(),
      } as unknown as HTMLVideoElement;
      videos.push(video);
      return video;
    },
    open,
    close,
    event: events,
  });
  return { buffers, videos, close, events };
}

describe('bounded reusable playback buffers', () => {
  it('prioritizes next, previous and second-next in the active list order', () => {
    const files = ['A', 'C', 'B', 'D'].map((path) => ({ path }));
    expect(getBufferTargets(files, 'C', 3)).toEqual(['B', 'A', 'D']);
    expect(getBufferTargets(files, 'C', 1)).toEqual(['B']);
    expect(getBufferTargets(files, 'D', 3)).toEqual(['B', 'C', 'A']);
    expect(getBufferTargets(files, 'C', 0)).toEqual([]);
    expect(getBufferTargets(files, 'other', 3)).toEqual([]);
    expect(getBufferTargets([{ path: 'A' }, { path: 'C', missing: true }, { path: 'B' }], 'A', 3)).toEqual(['B']);
  });

  it('retains a requested player through the loading-state reset', async () => {
    const { buffers, close } = harness();
    const reserved = buffers.reserve('A');
    await reserved.promise;
    buffers.setTargets(['B']);
    buffers.trim();
    expect(reserved.disposed).toBe(false);
    expect(buffers.take('A')).toBe(reserved);
    expect(close).not.toHaveBeenCalled();
  });

  it('parks the previous player and reuses its exact element and stream', async () => {
    const { buffers, close } = harness();
    buffers.setTargets(['B', 'A']);
    const entry = buffers.take('A');
    await entry.promise;
    entry.video.currentTime = 12;
    expect(buffers.park(entry.video)).toBe(true);
    buffers.release(entry);
    expect(buffers.take('A')).toBe(entry);
    expect(entry.video.currentTime).toBe(0);
    expect(entry.video.muted).toBe(true);
    expect(close).not.toHaveBeenCalled();
  });

  it('disposes cancelled foreground players including late stream handles once', async () => {
    let resolve!: (value: PlaybackStream) => void;
    const { buffers, close } = harness(() => new Promise((done) => { resolve = done; }));
    const entry = buffers.reserve('A');
    buffers.cancelReservation('A');
    resolve({ token: 'late', url: 'stream:late' });
    await entry.promise;
    await Promise.resolve();
    buffers.clear();
    expect(entry.disposed).toBe(true);
    expect(close).toHaveBeenCalledExactlyOnceWith('late');
    expect(entry.video.src).toBe('');
  });

  it('does not evict the playing stream when its source is moved', async () => {
    const { buffers, close } = harness();
    const entry = buffers.take('A');
    await entry.promise;
    buffers.invalidate('A');
    expect(entry.disposed).toBe(false);
    expect(close).not.toHaveBeenCalled();
    expect(buffers.park(entry.video)).toBe(false);
    buffers.release(entry);
    expect(close).toHaveBeenCalledExactlyOnceWith('A');
  });

  it('enforces count changes without stopping the active video', async () => {
    const { buffers } = harness();
    buffers.setTargets(['B', 'C', 'D']);
    const active = buffers.take('A');
    const entries = ['B', 'C', 'D'].map((path) => buffers.prepare(path));
    await Promise.all([active.promise, ...entries.map((entry) => entry.promise)]);
    buffers.configure(1, 256);
    expect(entries.map((entry) => entry.disposed)).toEqual([false, true, true]);
    buffers.configure(0, 256);
    expect(entries[0]!.disposed).toBe(true);
    expect(active.disposed).toBe(false);
    expect(buffers.park(active.video)).toBe(false);
  });

  it('evicts lowest-priority background players to respect estimated memory', async () => {
    const { buffers } = harness();
    buffers.configure(3, 192);
    buffers.setTargets(['B', 'A', 'C']);
    const entries = ['B', 'A', 'C'].map((path) => buffers.prepare(path));
    await Promise.all(entries.map((entry) => entry.promise));
    buffers.trim();
    expect(entries.map((entry) => entry.disposed)).toEqual([false, false, true]);
  });

  it('releases an unadopted active player and a failed background player', async () => {
    const { buffers, close } = harness();
    const active = buffers.take('A');
    await active.promise;
    buffers.release(active);
    buffers.release(active);
    expect(close).toHaveBeenCalledExactlyOnceWith('A');
    buffers.setTargets(['B']);
    const broken = buffers.prepare('B');
    await broken.promise;
    broken.video.onerror?.(new Event('error'));
    buffers.trim();
    expect(broken.disposed).toBe(true);
  });

  it('opens a fresh player if a background preload failed before adoption', async () => {
    const { buffers, close, videos } = harness();
    buffers.setTargets(['B']);
    const broken = buffers.prepare('B');
    await broken.promise;
    broken.video.onerror?.(new Event('error'));

    const replacement = buffers.take('B');
    await replacement.promise;
    expect(replacement).not.toBe(broken);
    expect(replacement.video).not.toBe(broken.video);
    expect(replacement.active).toBe(true);
    expect(replacement.reusable).toBe(true);
    expect(broken.disposed).toBe(true);
    expect(videos).toHaveLength(2);
    expect(close).toHaveBeenCalledExactlyOnceWith('B');
    buffers.release(replacement);
  });

  it('retries a failed stream open instead of adopting its failed result', async () => {
    const open = vi.fn()
      .mockResolvedValueOnce({ errorCode: 'EIO' })
      .mockResolvedValueOnce({ token: 'reopened', url: 'stream:reopened' });
    const { buffers } = harness(open);
    buffers.setTargets(['B']);
    const broken = buffers.prepare('B');
    await broken.promise;

    const replacement = buffers.take('B');
    expect(await replacement.promise).toEqual({ token: 'reopened', url: 'stream:reopened' });
    expect(broken.disposed).toBe(true);
    expect(open).toHaveBeenCalledTimes(2);
    buffers.release(replacement);
  });

  it('replaces a parked player whose native element reports an error', async () => {
    const { buffers } = harness();
    buffers.setTargets(['A']);
    const previous = buffers.take('A');
    await previous.promise;
    // eslint-disable-next-line unicorn/prefer-add-event-listener
    previous.video.onerror = null;
    expect(buffers.park(previous.video)).toBe(true);
    Object.defineProperty(previous.video, 'error', { value: { code: 2, message: 'read failed' } });

    const reserved = buffers.reserve('A');
    await reserved.promise;
    expect(reserved).not.toBe(previous);
    expect(previous.disposed).toBe(true);
    expect(reserved.reserved).toBe(true);
    buffers.clear();
  });
});
