// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it, vi } from 'vitest';
import type { FileHandle } from 'node:fs/promises';
import { createFileRangeBody } from './playbackRange.js';

describe('share-friendly range streaming cancellation', () => {
  const handle = (read: unknown) => ({ read } as unknown as Pick<FileHandle, 'read'>);
  it('delivers the requested bytes and reports completion once', async () => {
    const complete = vi.fn();
    const source = Buffer.from('ABCDEF');
    const read = vi.fn(async (buffer: Buffer, _offset: number, length: number, position: number) => {
      source.copy(buffer, 0, position, position + length);
      return { bytesRead: length };
    });
    const body = createFileRangeBody({ handle: handle(read), start: 2, end: 4, signal: new AbortController().signal, onComplete: complete });
    expect(await new Response(body).text()).toBe('CDE');
    expect(complete).toHaveBeenCalledOnce();
    expect(complete.mock.calls[0]![0]).toMatchObject({ reason: 'complete', bytes: 3, reads: 1 });
  });
  it('stops after a cancelled pending read without touching the shared handle', async () => {
    let resolve!: (value: { bytesRead: number }) => void;
    const read = vi.fn(() => new Promise((done) => { resolve = done; }));
    const complete = vi.fn();
    const body = createFileRangeBody({ handle: handle(read), start: 0, end: 999, signal: new AbortController().signal, onComplete: complete });
    await Promise.resolve();
    await body.cancel();
    resolve({ bytesRead: 100 });
    await Promise.resolve();
    expect(read).toHaveBeenCalledOnce();
    expect(complete).toHaveBeenCalledOnce();
    expect(complete.mock.calls[0]![0]).toMatchObject({ reason: 'cancelled', pendingRead: true });
  });
  it('stops an aborted request before initiating a file read', async () => {
    const controller = new AbortController();
    controller.abort();
    const read = vi.fn();
    const complete = vi.fn();
    const body = createFileRangeBody({ handle: handle(read), start: 0, end: 99, signal: controller.signal, onComplete: complete });
    expect(await new Response(body).text()).toBe('');
    expect(read).not.toHaveBeenCalled();
    expect(complete).toHaveBeenCalledOnce();
  });
  it('reports genuine read errors rather than converting them into successful EOF', async () => {
    const complete = vi.fn();
    const body = createFileRangeBody({ handle: handle(async () => { throw new Error('read failed'); }), start: 0, end: 99, signal: new AbortController().signal, onComplete: complete });
    await expect(new Response(body).text()).rejects.toThrow('read failed');
    expect(complete.mock.calls[0]![0]).toMatchObject({ reason: 'error' });
  });
  it('starts with small header reads, then grows for uninterrupted playback', async () => {
    const sizes: number[] = [];
    const read = async (buffer: Buffer, _offset: number, length: number) => {
      sizes.push(length);
      buffer.fill(0);
      return { bytesRead: length };
    };
    const complete = vi.fn();
    const body = createFileRangeBody({ handle: handle(read), start: 0, end: 8 * 1024 * 1024 - 1, signal: new AbortController().signal, onComplete: complete });
    expect((await new Response(body).arrayBuffer()).byteLength).toBe(8 * 1024 * 1024);
    expect(sizes[0]).toBe(64 * 1024);
    expect(sizes).toContain(1024 * 1024);
    expect(complete.mock.calls[0]![0]).toMatchObject({ reason: 'complete', bytes: 8 * 1024 * 1024 });
  });
});
