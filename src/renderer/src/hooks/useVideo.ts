import type { ReactEventHandler } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChromiumHTMLVideoElement, PlaybackMode } from '../types';

export default ({ filePath }: { filePath: string | undefined }) => {
  const [commandedTime, setCommandedTimeRaw] = useState(0);
  const [playbackRate, setPlaybackRateState] = useState(() => Number(window.localStorage.getItem('llcRememberedPlaybackRate')) || 1);
  const [outputPlaybackRate, setOutputPlaybackRateState] = useState(1);
  const [playerTime, setPlayerTime] = useState<number>();
  const [playbackMode, setPlaybackModeState] = useState<PlaybackMode>();
  const playbackModeRef = useRef<PlaybackMode>(undefined);

  const setPlaybackMode = useCallback((mode: PlaybackMode | undefined) => {
    playbackModeRef.current = mode;
    setPlaybackModeState(mode);
  }, []);

  const videoRef = useRef<ChromiumHTMLVideoElement | null>(null);
  const videoContainerRef = useRef<HTMLDivElement>(null);

  const setPlaybackRate = useCallback((rate: number) => {
    const video = videoRef.current;
    const shouldResume = video != null && !video.paused && !video.ended;
    if (video != null) {
      video.playbackRate = rate;
      if (shouldResume) {
        window.setTimeout(() => {
          if (videoRef.current !== video || !video.paused || video.ended) return;
          video.play().catch((err) => {
            console.warn('Playback resume after speed change was interrupted', err);
          });
        }, 0);
      }
    }
    window.localStorage.setItem('llcRememberedPlaybackRate', String(rate));
    setPlaybackRateState(rate);
  }, []);

  const setOutputPlaybackRate = useCallback((rate: number) => {
    setOutputPlaybackRateState(rate);
    if (videoRef.current) videoRef.current.playbackRate = rate;
  }, []);

  const [playing, setPlaying] = useState(false);
  const playingRef = useRef(false);

  // https://kitchen.vibbio.com/blog/optimizing-html5-video-scrubbing/
  const seekingRef = useRef<NodeJS.Timeout | undefined>(undefined);
  const seekToRef = useRef<number>(undefined);

  useEffect(() => {
    clearTimeout(seekingRef.current);
    seekingRef.current = undefined;
    seekToRef.current = undefined;
    return () => clearTimeout(seekingRef.current);
  }, [filePath]);

  const smoothSeek = useCallback((seekTo: number) => {
    if (seekingRef.current) {
      seekToRef.current = seekTo;
    } else {
      seekToRef.current = undefined;
      videoRef.current!.currentTime = seekTo;
      // safety precaution:
      seekingRef.current = setTimeout(() => {
        seekingRef.current = undefined;
      }, 1000);
    }
  }, []);

  const onSeeked = useCallback<ReactEventHandler<HTMLVideoElement>>(() => {
    if (seekToRef.current != null) {
      videoRef.current!.currentTime = seekToRef.current;
      seekToRef.current = undefined;
    } else {
      clearTimeout(seekingRef.current);
      seekingRef.current = undefined;
    }
  }, []);

  const commandedTimeRef = useRef(commandedTime);

  const setCommandedTime = useCallback((t: number) => {
    commandedTimeRef.current = t;
    setCommandedTimeRaw(t);
  }, []);

  const seekAbs = useCallback((val: number | undefined) => {
    if (filePath == null) return;
    const video = videoRef.current;
    if (video == null || val == null || Number.isNaN(val)) return;
    let outVal = val;
    if (outVal < 0) outVal = 0;
    if (outVal > video.duration) outVal = video.duration;

    smoothSeek(outVal);
    setCommandedTime(outVal);
  }, [filePath, setCommandedTime, smoothSeek]);

  // Relevant time is the player's playback position if we're currently playing - if not, it's the user's commanded time.
  const relevantTime = useMemo(() => (playing ? playerTime : commandedTime) || 0, [commandedTime, playerTime, playing]);
  // The reason why we also have a getter is because it can be used when we need to get the time, but don't want to re-render for every time update (which can be heavy!)
  const getRelevantTime = useCallback(() => (playingRef.current ? videoRef.current!.currentTime : commandedTimeRef.current) || 0, []);

  const seekRel = useCallback((val: number) => {
    seekAbs(getRelevantTime() + val);
  }, [getRelevantTime, seekAbs]);

  const onPlayingChange = useCallback((val: boolean) => {
    playingRef.current = val;
    setPlaying(val);
    if (!val && videoRef.current) {
      setCommandedTime(videoRef.current.currentTime);
    }
  }, [setCommandedTime]);

  const onStopPlaying = useCallback(() => {
    onPlayingChange(false);
  }, [onPlayingChange]);

  const onVideoAbort = useCallback(() => {
    playingRef.current = false;
    setPlaying(false); // we want to preserve current time https://github.com/mifi/lossless-cut/issues/1674#issuecomment-1658937716
    setPlaybackMode(undefined);
  }, [setPlaybackMode]);

  const onStartPlaying = useCallback(() => onPlayingChange(true), [onPlayingChange]);

  const pause = useCallback(() => {
    if (!filePath) return;
    const video = videoRef.current;
    if (video == null || (video.paused && !playingRef.current)) return;
    video.pause();
    playingRef.current = false;
    setPlaying(false);
  }, [filePath, playingRef, videoRef]);

  const setPlayingSynced = useCallback((val: boolean) => {
    playingRef.current = val;
    setPlaying(val);
  }, []);

  const play = useCallback((resetPlaybackRate?: boolean) => {
    const video = videoRef.current;
    if (!filePath || video == null) return;
    if (playingRef.current && !video.paused && !video.ended) return;
    if (playingRef.current && (video.paused || video.ended)) {
      playingRef.current = false;
      setPlaying(false);
    }

    // This was added to re-sync time if file gets reloaded #1674 - but I had to remove this because it broke loop-selected-segments https://github.com/mifi/lossless-cut/discussions/1785#discussioncomment-7852134
    // if (Math.abs(commandedTimeRef.current - video.currentTime) > 1) video.currentTime = commandedTimeRef.current;

    if (resetPlaybackRate) setPlaybackRate(outputPlaybackRate);
    video.play().then(() => {
      if (videoRef.current !== video || video.paused || video.ended) return;
      playingRef.current = true;
      setPlaying(true);
    }).catch((err: unknown) => {
      // Media-element errors are handled by App.onVideoError. Promise rejections here are commonly caused by a source swap or pause.
      console.warn('Playback start was interrupted', err);
    });
  }, [filePath, outputPlaybackRate, playingRef, setPlaybackRate, videoRef]);


  return {
    videoRef,
    videoContainerRef,
    playbackRate,
    setPlaybackRate,
    outputPlaybackRate,
    setOutputPlaybackRate,
    commandedTime,
    setCommandedTime,
    commandedTimeRef,
    playing,
    setPlaying: setPlayingSynced,
    playingRef,
    onStopPlaying,
    onStartPlaying,
    onSeeked,
    seekAbs,
    seekRel,
    play,
    pause,
    relevantTime,
    getRelevantTime,
    onVideoAbort,
    setOutputPlaybackRateState,
    playbackMode,
    setPlaybackMode,
    playbackModeRef,
    playerTime,
    setPlayerTime,
  };
};
