import type { FileHandle } from 'node:fs/promises';

export interface RangeReadMetrics {
  reason: 'complete' | 'cancelled' | 'error',
  bytes: number,
  reads: number,
  durationMs: number,
  maxReadMs: number,
  pendingRead: boolean,
}

// Cancel a request without closing the shared file handle used by other ranges or the active player.
export function createFileRangeBody({ handle, start, end, signal, onComplete }: {
  handle: Pick<FileHandle, 'read'>,
  start: number,
  end: number,
  signal: AbortSignal,
  onComplete: (metrics: RangeReadMetrics) => void,
}) {
  const started = performance.now();
  let position = start;
  let finished = false;
  let reads = 0;
  let maxReadMs = 0;
  let pendingRead = false;
  let cancelRequest: () => void;
  const finish = (reason: RangeReadMetrics['reason']) => {
    if (finished) return;
    finished = true;
    signal.removeEventListener('abort', cancelRequest);
    onComplete({ reason, bytes: position - start, reads, durationMs: Math.round(performance.now() - started), maxReadMs: Math.round(maxReadMs), pendingRead });
  };
  return new ReadableStream<Uint8Array>({
    start(controller) {
      cancelRequest = () => {
        if (finished) return;
        finish('cancelled');
        controller.close();
      };
      signal.addEventListener('abort', cancelRequest, { once: true });
      if (signal.aborted) cancelRequest();
    },
    async pull(controller) {
      if (finished) return;
      if (position > end) {
        finish('complete');
        controller.close();
        return;
      }
      // Fragmented MP4 probing seeks past large mdat boxes after reading tiny moof headers.
      // Small initial reads avoid megabytes of discarded read-ahead on every such seek.
      const chunkSize = position - start < 512 * 1024 ? 64 * 1024 : 1024 * 1024;
      const buffer = Buffer.allocUnsafe(Math.min(chunkSize, end - position + 1));
      const readStarted = performance.now();
      reads += 1;
      pendingRead = true;
      try {
        const { bytesRead } = await handle.read(buffer, 0, buffer.length, position);
        pendingRead = false;
        maxReadMs = Math.max(maxReadMs, performance.now() - readStarted);
        if (finished) return;
        if (bytesRead === 0) {
          finish('complete');
          controller.close();
          return;
        }
        position += bytesRead;
        controller.enqueue(buffer.subarray(0, bytesRead));
      } catch (error) {
        pendingRead = false;
        if (finished) return;
        finish('error');
        controller.error(error);
      }
    },
    cancel() { finish('cancelled'); },
  });
}
