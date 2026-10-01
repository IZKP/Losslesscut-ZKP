import { useLayoutEffect, useRef, useState } from 'react';
import type { MutableRefObject, VideoHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';

const events = {
  play: 'onPlay', pause: 'onPause', abort: 'onAbort', durationchange: 'onDurationChange',
  loadedmetadata: 'onLoadedMetadata', canplay: 'onCanPlay', ended: 'onEnded',
  timeupdate: 'onTimeUpdate', error: 'onError', click: 'onClick', dblclick: 'onDoubleClick',
  focus: 'onFocusCapture', seeked: 'onSeeked',
} as const;

// The host owns the native element so an already-buffered player can be adopted without setting src again.
export default function PreparedVideo({ prepared, videoRef, volume, rate, onRelease, ...props }: VideoHTMLAttributes<HTMLVideoElement> & {
  prepared: HTMLVideoElement | undefined,
  videoRef: MutableRefObject<HTMLVideoElement | null>,
  volume: number,
  rate: number,
  onRelease?: ((video: HTMLVideoElement) => boolean) | undefined,
}) {
  const host = useRef<HTMLDivElement>(null);
  const handlers = useRef(props);
  const release = useRef(onRelease);
  handlers.current = props;
  release.current = onRelease;
  const [element, setElement] = useState<HTMLVideoElement>();

  useLayoutEffect(() => {
    const video = prepared ?? document.createElement('video');
    video.onloadeddata = null;
    video.onerror = null;
    video.onseeked = null;
    video.dataset['testid'] = 'main-video';
    videoRef.current = video;
    host.current!.appendChild(video);
    setElement(video);
    const listeners = Object.entries(events).map(([event, prop]) => {
      const listener = (nativeEvent: Event) => {
        // These handlers read the native currentTarget/target and do not depend on React event pooling.
        const handler = handlers.current[prop] as unknown as ((value: Event) => void) | undefined;
        handler?.(nativeEvent);
      };
      video.addEventListener(event, listener);
      return () => video.removeEventListener(event, listener);
    });
    return () => {
      listeners.forEach((remove) => remove());
      video.pause();
      video.remove();
      if (!release.current?.(video)) {
        video.removeAttribute('src');
        video.load();
      }
      if (videoRef.current === video) videoRef.current = null;
    };
  }, [prepared, videoRef]);

  useLayoutEffect(() => {
    if (!element || element !== videoRef.current) return;
    element.className = props.className ?? '';
    element.tabIndex = props.tabIndex ?? -1;
    element.muted = props.muted ?? false;
    element.volume = volume;
    element.playbackRate = rate;
    Object.assign(element.style, props.style);
  }, [element, props.className, props.muted, props.style, props.tabIndex, rate, videoRef, volume]);

  useLayoutEffect(() => {
    // A prepared-player swap detaches the old element before React updates this state.
    if (!element || element !== videoRef.current) return;
    if (props.src && element.getAttribute('src') !== props.src) element.src = props.src;
    else if (!props.src && element.hasAttribute('src')) {
      element.removeAttribute('src');
      element.load();
    }
    // A warmed element already fired these events while hidden; synchronize the active app once.
    if (element.readyState >= 1) element.dispatchEvent(new Event('durationchange'));
    if (element.readyState >= 1) element.dispatchEvent(new Event('loadedmetadata'));
    if (element.readyState >= 3) element.dispatchEvent(new Event('canplay'));
  }, [element, props.src, videoRef]);

  return <div ref={host} style={{ display: 'contents' }}>{element && createPortal(props.children, element)}</div>;
}
