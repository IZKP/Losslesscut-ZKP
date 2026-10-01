// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it, vi } from 'vitest';
import { withSoftwareDecodeFallback } from './decodeFallback.js';

describe('hardware decoder fallback', () => {
  it('retries once without changing the encoder or quality', async () => {
    const args = ['-hwaccel', 'd3d11va', '-i', 'input.mp4', '-c:v', 'libx264', '-crf', '18'];
    const run = vi.fn().mockRejectedValueOnce(new Error('GPU unavailable')).mockResolvedValueOnce('ready');
    const onFallback = vi.fn();
    await expect(withSoftwareDecodeFallback({ args, run, onFallback })).resolves.toBe('ready');
    expect(run.mock.calls[1]?.[0]).toEqual(args.slice(2));
    expect(onFallback).toHaveBeenCalledOnce();
    expect(args[0]).toBe('-hwaccel');
  });

  it('never retries canceled work', async () => {
    const run = vi.fn().mockRejectedValue({ isTerminated: true });
    await expect(withSoftwareDecodeFallback({ args: ['-hwaccel', 'auto'], run, onFallback: vi.fn() })).rejects.toEqual({ isTerminated: true });
    expect(run).toHaveBeenCalledOnce();
  });

  it('does not retry an existing software job or hide a software failure', async () => {
    const run = vi.fn().mockRejectedValue(new Error('Unable to open source'));
    await expect(withSoftwareDecodeFallback({ args: ['-i', 'missing.mp4'], run, onFallback: vi.fn() })).rejects.toThrow('Unable');
    expect(run).toHaveBeenCalledOnce();
    const gpuRun = vi.fn().mockRejectedValue(new Error('Invalid output'));
    await expect(withSoftwareDecodeFallback({ args: ['-hwaccel', 'auto'], run: gpuRun, onFallback: vi.fn() })).rejects.toThrow('Invalid output');
    expect(gpuRun).toHaveBeenCalledTimes(2);
  });
});
