// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { appEventSchema, createAppEventBus } from './appEvents';

describe('application export events', () => {
  it('waits for the matching event and releases its listener', async () => {
    const bus = createAppEventBus();
    const controller = new AbortController();
    const result = bus.awaitEvent('export-complete', controller.signal);
    bus.emit({ eventName: 'export-start', path: 'input.mp4' });
    expect(bus.listenerCount).toBe(1);
    bus.emit({ eventName: 'export-complete', paths: ['output.mp4'] });
    await expect(result).resolves.toEqual({ eventName: 'export-complete', paths: ['output.mp4'] });
    expect(bus.listenerCount).toBe(0);
    controller.abort();
  });

  it('releases listeners on client disconnect and handles an already aborted signal', async () => {
    const bus = createAppEventBus();
    const controller = new AbortController();
    const result = bus.awaitEvent('export-complete', controller.signal);
    const assertion = expect(result).rejects.toThrow('Aborted');
    controller.abort();
    await assertion;
    expect(bus.listenerCount).toBe(0);
    await expect(bus.awaitEvent('export-start', controller.signal)).rejects.toThrow('Aborted');
    expect(bus.listenerCount).toBe(0);
  });

  it('rejects invalid event names and malformed payloads', async () => {
    const bus = createAppEventBus();
    await expect(bus.awaitEvent('anything', new AbortController().signal)).rejects.toThrow('Unknown');
    expect(appEventSchema.safeParse({ eventName: 'export-start', path: 42 }).success).toBe(false);
    expect(appEventSchema.safeParse({ eventName: 'export-complete', paths: ['output.mp4'] }).success).toBe(true);
  });
});
