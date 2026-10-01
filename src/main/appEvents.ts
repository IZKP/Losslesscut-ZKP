import { z } from 'zod';

export const appEventSchema = z.discriminatedUnion('eventName', [
  z.object({ eventName: z.literal('export-start'), path: z.string() }),
  z.object({ eventName: z.literal('export-complete'), paths: z.array(z.string()).optional() }),
]);

export type AppEvent = z.infer<typeof appEventSchema>;

export function createAppEventBus() {
  const listeners = new Set<(event: AppEvent) => void>();
  const emit = (event: AppEvent) => listeners.forEach((listener) => listener(event));
  const awaitEvent = (name: string, signal: AbortSignal) => new Promise<AppEvent>((resolve, reject) => {
    if (name !== 'export-start' && name !== 'export-complete') {
      reject(new Error('Unknown application event'));
      return;
    }
    function cleanup() {
      // Both handlers are initialized before the subscription is registered.
      // eslint-disable-next-line no-use-before-define
      listeners.delete(onEvent);
      // eslint-disable-next-line no-use-before-define
      signal.removeEventListener('abort', onAbort);
    }
    function onAbort() {
      cleanup();
      reject(new Error('Aborted'));
    }
    function onEvent(event: AppEvent) {
      if (event.eventName !== name) return;
      cleanup();
      resolve(event);
    }
    if (signal.aborted) {
      reject(new Error('Aborted'));
      return;
    }
    listeners.add(onEvent);
    signal.addEventListener('abort', onAbort, { once: true });
  });
  return { emit, awaitEvent, get listenerCount() { return listeners.size; } };
}
