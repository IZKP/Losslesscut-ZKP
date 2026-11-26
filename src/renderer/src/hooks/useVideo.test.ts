import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import useVideo from './useVideo';
import type { ChromiumHTMLVideoElement } from '../types';

// Server rendering creates the real hook callbacks without opening a window or using the user's profile.
function harness() {
  let controls!: ReturnType<typeof useVideo>;
  function Host() {
    controls = useVideo({ filePath: 'fixture.mp4' });
    return null;
  }
  renderToString(createElement(Host));
  return controls;
}

function player(playResult: Promise<void> = Promise.resolve()) {
  const state = {
    paused: true,
    ended: false,
    currentTime: 0,
    duration: 120,
    playbackRate: 1,
    play: vi.fn(() => { state.paused = false; return playResult; }),
    pause: vi.fn(() => { state.paused = true; }),
  };
  return { state, video: state as unknown as ChromiumHTMLVideoElement };
}

describe('playback commands across pauses and video switches', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('window', {
      localStorage: { getItem: vi.fn(() => null), setItem: vi.fn() },
      setTimeout,
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('does not mark the next video as playing when an old play request completes', async () => {
    let resolve!: () => void;
    const previous = player(new Promise<void>((done) => { resolve = done; }));
    const next = player();
    const controls = harness();
    controls.videoRef.current = previous.video;
    controls.play();
    controls.onVideoAbort();
    controls.videoRef.current = next.video;
    resolve();
    await Promise.resolve();

    expect(controls.playingRef.current).toBe(false);
    expect(next.state.play).not.toHaveBeenCalled();
  });

  it('does not undo a pause when an earlier play request completes', async () => {
    let resolve!: () => void;
    const current = player(new Promise<void>((done) => { resolve = done; }));
    const controls = harness();
    controls.videoRef.current = current.video;
    controls.play();
    controls.pause();
    resolve();
    await Promise.resolve();

    expect(current.state.paused).toBe(true);
    expect(controls.playingRef.current).toBe(false);
  });

  it('still synchronizes successful play and pause commands', async () => {
    const current = player();
    const controls = harness();
    controls.videoRef.current = current.video;
    controls.play();
    await Promise.resolve();
    expect(controls.playingRef.current).toBe(true);
    controls.pause();
    expect(current.state.paused).toBe(true);
    expect(controls.playingRef.current).toBe(false);
  });

  it('does not let an old queued seek override a newer seek after the safety timeout', () => {
    const current = player();
    const controls = harness();
    controls.videoRef.current = current.video;
    controls.seekAbs(10);
    controls.seekAbs(20);
    vi.advanceTimersByTime(1000);
    controls.seekAbs(30);
    controls.onSeeked({} as Parameters<typeof controls.onSeeked>[0]);

    expect(current.state.currentTime).toBe(30);
  });

  it('keeps the latest queued seek during an ordinary seek', () => {
    const current = player();
    const controls = harness();
    controls.videoRef.current = current.video;
    controls.seekAbs(10);
    controls.seekAbs(20);
    controls.seekAbs(25);
    controls.onSeeked({} as Parameters<typeof controls.onSeeked>[0]);
    expect(current.state.currentTime).toBe(25);
  });
});
