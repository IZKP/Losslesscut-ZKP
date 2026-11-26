// PreparedVideo transfers ownership of these native handlers when adopting a player.
/* eslint-disable unicorn/prefer-add-event-listener */
export interface PlaybackStream {
  token?: string | undefined,
  url?: string,
  errorCode?: string,
  errorMessage?: string,
}

export interface BufferedPlayer {
  path: string,
  video: HTMLVideoElement,
  promise: Promise<PlaybackStream>,
  active: boolean,
  reserved: boolean,
  disposed: boolean,
  reusable: boolean,
  bytesPerSecond: number,
  token?: string,
}

export function getBufferTargets(files: { path: string, missing?: boolean }[], path: string, count: number) {
  const index = files.findIndex((file) => file.path === path);
  if (index === -1) return [];
  const next = files.slice(index + 1).filter((file) => !file.missing);
  const previous = files.slice(0, index).reverse().filter((file) => !file.missing);
  return [next[0], previous[0], ...next.slice(1), ...previous.slice(1)]
    .filter((file): file is { path: string, missing?: boolean } => file != null)
    .map((file) => file.path)
    .slice(0, Math.max(0, Math.min(3, count)));
}

export class PlaybackBuffers {
  private byPath = new Map<string, BufferedPlayer>();

  private byVideo = new Map<HTMLVideoElement, BufferedPlayer>();

  private targets: string[] = [];

  private count = 3;

  private budgetBytes = 256 * 1024 * 1024;

  private options: {
    createVideo: () => HTMLVideoElement,
    open: (path: string) => Promise<PlaybackStream>,
    close: (token: string) => Promise<unknown>,
    event: (name: string, details: Record<string, unknown>) => void,
  };

  constructor(options: PlaybackBuffers['options']) {
    this.options = options;
  }

  configure(count: number, budgetMb: number) {
    this.count = Number.isFinite(count) ? Math.max(0, Math.min(3, Math.floor(count))) : 3;
    this.targets = this.targets.slice(0, this.count);
    this.budgetBytes = (Number.isFinite(budgetMb) ? Math.max(64, Math.min(1024, budgetMb)) : 256) * 1024 * 1024;
    this.trim();
  }

  setTargets(paths: string[]) {
    this.targets = [...new Set(paths)].slice(0, this.count);
    this.trim();
  }

  prepare(path: string, reserved = false): BufferedPlayer {
    const existing = this.byPath.get(path);
    if (existing != null && !existing.disposed && existing.reusable && existing.video.error == null && !existing.active) {
      existing.reserved ||= reserved;
      return existing;
    }
    if (existing != null && !existing.active) this.dispose(existing);
    const video = this.options.createVideo();
    video.muted = true;
    video.preload = 'auto';
    const entry: BufferedPlayer = {
      path,
      video,
      promise: this.options.open(path),
      active: false,
      reserved,
      disposed: false,
      reusable: true,
      bytesPerSecond: 50_000_000 / 8,
    };
    this.byPath.set(path, entry);
    this.byVideo.set(video, entry);
    const started = performance.now();
    video.onloadeddata = () => {
      if (!entry.active) video.preload = 'none';
      this.options.event('preload.frameReady', { path, durationMs: Math.round(performance.now() - started) });
      this.trim();
    };
    video.onerror = () => {
      entry.reusable = false;
      this.options.event('preload.error', { path, message: video.error?.message });
    };
    entry.promise.then((stream) => {
      if (stream.token != null) entry.token = stream.token;
      if (entry.disposed) {
        if (stream.token != null) this.options.close(stream.token).catch(console.warn);
        return;
      }
      if (stream.url != null) {
        video.src = stream.url;
        video.load();
      } else {
        entry.reusable = false;
      }
    }).catch((error: unknown) => {
      entry.reusable = false;
      this.options.event('preload.error', { path, message: error instanceof Error ? error.message : String(error) });
    });
    return entry;
  }

  reserve(path: string) {
    for (const entry of this.byVideo.values()) {
      if (entry.reserved && entry.path !== path) {
        entry.reserved = false;
        this.dispose(entry);
      }
    }
    return this.prepare(path, true);
  }

  take(path: string) {
    const cached = this.byPath.get(path);
    const entry = cached != null && !cached.disposed && cached.reusable && cached.video.error == null && !cached.active ? cached : this.prepare(path, true);
    this.options.event(entry.video.readyState >= 2 ? 'preload.hit' : 'preload.foregroundReady', { path, readyState: entry.video.readyState });
    entry.active = true;
    entry.reserved = false;
    entry.video.preload = 'auto';
    return entry;
  }

  park(video: HTMLVideoElement) {
    const entry = this.byVideo.get(video);
    if (entry == null || entry.disposed) return false;
    entry.active = false;
    entry.reserved = false;
    if (!entry.reusable || !this.targets.includes(entry.path) || this.count === 0) {
      this.dispose(entry);
      return false;
    }
    const player = entry.video;
    player.muted = true;
    player.pause();
    player.preload = 'none';
    if (player.readyState >= 1 && player.currentTime !== 0) {
      player.preload = 'auto';
      player.onseeked = () => {
        if (!entry.active) player.preload = 'none';
        player.onseeked = null;
        this.trim();
      };
      player.currentTime = 0;
    }
    this.options.event('preload.playerParked', { path: entry.path, readyState: player.readyState });
    this.trim();
    return !entry.disposed;
  }

  release(entry: BufferedPlayer) {
    const player = entry;
    if (player.active) {
      player.active = false;
      this.dispose(player);
    }
  }

  updateMetadata(path: string, size: number, duration: number) {
    const entry = this.byPath.get(path);
    if (entry != null && duration > 0 && size > 0) entry.bytesPerSecond = size / duration;
    this.trim();
  }

  invalidate(path: string) {
    const entry = this.byPath.get(path);
    if (entry == null) return;
    entry.reusable = false;
    entry.reserved = false;
    this.dispose(entry);
  }

  cancelReservation(path: string) {
    const entry = this.byPath.get(path);
    if (entry == null || !entry.reserved) return;
    entry.reserved = false;
    this.dispose(entry);
  }

  clear() {
    this.targets = [];
    for (const entry of this.byVideo.values()) {
      entry.reserved = false;
      entry.reusable = false;
      this.dispose(entry);
    }
  }

  private static estimate(entry: BufferedPlayer) {
    let seconds = 0;
    for (let i = 0; i < entry.video.buffered.length; i += 1) seconds += entry.video.buffered.end(i) - entry.video.buffered.start(i);
    // An estimate for encoded data plus decoder surfaces, not a cap on total Chromium memory.
    return 8 * 1024 * 1024 + seconds * entry.bytesPerSecond + entry.video.videoWidth * entry.video.videoHeight * 4 * 8;
  }

  trim() {
    let used = 0;
    const idle = [...this.byVideo.values()].filter((entry) => !entry.active && !entry.reserved);
    idle.sort((a, b) => this.targets.indexOf(a.path) - this.targets.indexOf(b.path));
    for (const entry of idle) {
      const size = PlaybackBuffers.estimate(entry);
      if (!entry.reusable || !this.targets.includes(entry.path) || used + size > this.budgetBytes) this.dispose(entry);
      else used += size;
    }
  }

  private dispose(player: BufferedPlayer) {
    const entry = player;
    if (entry.disposed || entry.active) return;
    entry.disposed = true;
    entry.video.onloadeddata = null;
    entry.video.onerror = null;
    entry.video.onseeked = null;
    entry.video.pause();
    entry.video.removeAttribute('src');
    entry.video.load();
    this.byVideo.delete(entry.video);
    if (this.byPath.get(entry.path) === entry) this.byPath.delete(entry.path);
    if (entry.token != null) this.options.close(entry.token).catch(console.warn);
    this.options.event('preload.evicted', { path: entry.path });
  }
}
