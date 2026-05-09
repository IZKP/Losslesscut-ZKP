import type {
  MutableRefObject,
  CSSProperties,
  WheelEventHandler,
  MouseEventHandler,
} from "react";
import { memo, useRef, useMemo, useCallback, useEffect, useState } from "react";
import { motion, useMotionValue, useSpring } from "motion/react";
import debounce from "lodash/debounce";
import { useTranslation } from "react-i18next";
import { FaCaretDown, FaCaretUp } from "react-icons/fa";
import invariant from "tiny-invariant";

import TimelineSeg from "./TimelineSeg";
import BetweenSegments from "./BetweenSegments";
import useUserSettings from "./hooks/useUserSettings";

import styles from "./Timeline.module.css";

import { timelineBackground, darkModeTransition } from "./colors";
import type { Frame } from "./ffmpeg";
import type {
  FormatTimecode,
  InverseCutSegment,
  OverviewWaveform,
  RenderableWaveform,
  WaveformSlice,
  StateSegment,
  Thumbnail,
} from "./types";
import Button from "./components/Button";
import type { UseSegments } from "./hooks/useSegments";
import { keyMap } from "./hooks/useTimelineScroll";

type CalculateTimelinePercent = (time: number) => string | undefined;

const currentTimeWidth = 1;

// eslint-disable-next-line react/display-name
const Waveform = memo(
  ({
    waveform,
    calculateTimelinePercent,
    fileDurationNonZero,
    darkMode,
  }: {
    waveform: RenderableWaveform;
    calculateTimelinePercent: CalculateTimelinePercent;
    fileDurationNonZero: number;
    darkMode: boolean;
  }) => {
    const leftPos =
      "from" in waveform ? calculateTimelinePercent(waveform.from) : "0%";

    const width =
      "to" in waveform
        ? ((Math.min(waveform.to, fileDurationNonZero) - waveform.from) /
            fileDurationNonZero) *
          100
        : 100;

    const style = useMemo<CSSProperties>(
      () => ({
        pointerEvents: "none",
        position: "absolute",
        height: "100%",
        left: leftPos,
        width: `${width}%`,
        filter: darkMode ? undefined : "invert(1)",
        imageRendering: "pixelated",
      }),
      [darkMode, leftPos, width],
    );

    if (waveform.url == null) {
      return <div style={{ ...style }} className={styles["loading-bg"]} />;
    }

    return <img src={waveform.url} draggable={false} style={style} alt="" />;
  },
);

// eslint-disable-next-line react/display-name
const Waveforms = memo(
  ({
    calculateTimelinePercent,
    fileDurationNonZero,
    waveforms,
    overviewWaveform,
    zoom,
    darkMode,
    height,
  }: {
    calculateTimelinePercent: CalculateTimelinePercent;
    fileDurationNonZero: number;
    waveforms: WaveformSlice[];
    overviewWaveform: OverviewWaveform | undefined;
    zoom: number;
    darkMode: boolean;
    height: number;
  }) => (
    <div style={{ height, width: `${zoom * 100}%`, position: "relative" }}>
      {zoom === 1 && overviewWaveform != null ? (
        <Waveform
          waveform={overviewWaveform}
          calculateTimelinePercent={calculateTimelinePercent}
          fileDurationNonZero={fileDurationNonZero}
          darkMode={darkMode}
        />
      ) : (
        waveforms.map((waveform) => (
          <Waveform
            key={`${waveform.from}-${waveform.to}`}
            waveform={waveform}
            calculateTimelinePercent={calculateTimelinePercent}
            fileDurationNonZero={fileDurationNonZero}
            darkMode={darkMode}
          />
        ))
      )}
    </div>
  ),
);

// eslint-disable-next-line react/display-name
const CommandedTime = memo(
  ({ commandedTimePercent }: { commandedTimePercent: string }) => {
    const color = "var(--gray-12)";
    const commonStyle: CSSProperties = {
      left: commandedTimePercent,
      position: "absolute",
      pointerEvents: "none",
    };
    return (
      <>
        <FaCaretDown
          style={{
            ...commonStyle,
            top: 0,
            color,
            fontSize: 14,
            marginLeft: -7,
            marginTop: -6,
          }}
        />
        <div
          style={{
            ...commonStyle,
            bottom: 0,
            top: 0,
            backgroundColor: color,
            width: currentTimeWidth,
          }}
        />
        <FaCaretUp
          style={{
            ...commonStyle,
            bottom: 0,
            color,
            fontSize: 14,
            marginLeft: -7,
            marginBottom: -5,
          }}
        />
      </>
    );
  },
);

const timelineHeight = 36;

const timeWrapperStyle: CSSProperties = { height: timelineHeight };

function Timeline({
  fileDurationNonZero,
  startTimeOffset,
  playerTime,
  commandedTime,
  relevantTime,
  zoom,
  neighbouringKeyFrames = [],
  seekAbs,
  cutSegments = [],
  setCurrentSegIndex,
  removeSegment,
  clearSegments,
  removeSelectedSegments,
  selectOnlySegment,
  addSegment,
  splitCurrentSegment,
  labelSegment,
  updateSegAtIndex,
  duplicateSegment,
  jumpSegStart,
  jumpSegEnd,
  currentSegIndexSafe,
  currentCutSeg,
  inverseCutSegments = [],
  formatTimecode,
  formatTimeAndFrames,
  waveforms = [],
  overviewWaveform,
  shouldShowWaveform,
  shouldShowKeyframes,
  thumbnails = [],
  codDeathMarkers = [],
  codFinalKillcamMarkers = [],
  codDeathMarkerRemoveMode,
  onRemoveCodMarker,
  zoomWindowStartTime,
  zoomWindowEndTime,
  onZoomWindowStartTimeChange,
  onGenerateOverviewWaveformClick,
  waveformEnabled,
  waveformHeight,
  showThumbnails,
  playing,
  isFileOpened,
  onWheel,
  commandedTimeRef,
  darkMode,
  setCutTime,
}: {
  fileDurationNonZero: number;
  startTimeOffset: number;
  playerTime: number | undefined;
  commandedTime: number;
  relevantTime: number;
  zoom: number;
  neighbouringKeyFrames: Frame[];
  seekAbs: (a: number) => void;
  cutSegments: StateSegment[];
  setCurrentSegIndex: (a: number) => void;
  removeSegment?: UseSegments["removeSegment"];
  clearSegments?: UseSegments["clearSegments"];
  removeSelectedSegments?: UseSegments["removeSelectedSegments"];
  selectOnlySegment?: UseSegments["selectOnlySegment"];
  addSegment?: UseSegments["addSegment"];
  splitCurrentSegment?: UseSegments["splitCurrentSegment"];
  labelSegment?: UseSegments["labelSegment"];
  updateSegAtIndex?: UseSegments["updateSegAtIndex"];
  duplicateSegment?: UseSegments["duplicateSegment"];
  jumpSegStart?: (index: number) => void;
  jumpSegEnd?: (index: number) => void;
  currentSegIndexSafe: number;
  currentCutSeg: StateSegment | undefined;
  inverseCutSegments: InverseCutSegment[];
  formatTimecode: FormatTimecode;
  formatTimeAndFrames: (a: number) => string;
  waveforms: WaveformSlice[];
  overviewWaveform: OverviewWaveform | undefined;
  shouldShowWaveform: boolean;
  shouldShowKeyframes: boolean;
  thumbnails: Thumbnail[];
  codDeathMarkers: number[];
  codFinalKillcamMarkers: number[];
  codDeathMarkerRemoveMode: boolean;
  onRemoveCodMarker: (type: 'death' | 'finalKillcam', time: number) => void;
  zoomWindowStartTime: number;
  zoomWindowEndTime: number | undefined;
  onZoomWindowStartTimeChange: (a: number) => void;
  onGenerateOverviewWaveformClick: () => void;
  waveformEnabled: boolean;
  waveformHeight: number;
  showThumbnails: boolean;
  playing: boolean;
  isFileOpened: boolean;
  onWheel: WheelEventHandler;
  commandedTimeRef: MutableRefObject<number>;
  darkMode: boolean;
  setCutTime: UseSegments["setCutTime"];
}) {
  const { t } = useTranslation();

  const { invertCutSegments, springAnimation, segmentMouseModifierKey } =
    useUserSettings();

  const timelineScrollerRef = useRef<HTMLDivElement>(null);
  const timelineScrollerSkipEventRef = useRef<boolean>(false);
  const timelineScrollerSkipEventDebounce = useRef<() => void>();
  const timelineWrapperRef = useRef<HTMLDivElement>(null);

  const [hoveringTime, setHoveringTime] = useState<number>();
  const [timelineSegmentContextMenu, setTimelineSegmentContextMenu] = useState<{
    x: number;
    y: number;
    time: number;
    segmentIndex?: number;
  }>();
  const [timelineSelectedSegIds, setTimelineSelectedSegIds] = useState<
    Set<StateSegment["segId"]>
  >(() => new Set());
  const ctrlKeyDownRef = useRef(false);

  const displayTime =
    (hoveringTime != null && isFileOpened && !playing
      ? hoveringTime
      : relevantTime) + startTimeOffset;
  const displayTimePercent = useMemo(
    () => `${Math.round((displayTime / fileDurationNonZero) * 100)}%`,
    [displayTime, fileDurationNonZero],
  );

  const isZoomed = zoom > 1;

  const keyFramesInZoomWindow = useMemo(
    () =>
      zoomWindowEndTime == null
        ? []
        : neighbouringKeyFrames.filter(
            (f) => f.time >= zoomWindowStartTime && f.time <= zoomWindowEndTime,
          ),
    [neighbouringKeyFrames, zoomWindowEndTime, zoomWindowStartTime],
  );

  // Don't show keyframes if too packed together (at current zoom)
  // See https://github.com/mifi/lossless-cut/issues/259
  const areKeyframesTooClose = keyFramesInZoomWindow.length > zoom * 200;

  const calculateTimelinePos = useCallback(
    (time: number | undefined) =>
      time !== undefined ? Math.min(time / fileDurationNonZero, 1) : undefined,
    [fileDurationNonZero],
  );
  const calculateTimelinePercent = useCallback(
    (time: number | undefined) => {
      const pos = calculateTimelinePos(time);
      return pos !== undefined ? `${pos * 100}%` : undefined;
    },
    [calculateTimelinePos],
  );

  const findSegmentIndexAtTimelinePos = useCallback(
    (time: number) => {
      const markerThreshold = Math.max(
        (fileDurationNonZero / zoom) * 0.006,
        0.05,
      );

      for (let i = cutSegments.length - 1; i >= 0; i -= 1) {
        const seg = cutSegments[i];
        if (seg == null) continue;

        if (seg.end == null) {
          if (Math.abs(time - seg.start) <= markerThreshold) return i;
        } else if (time >= seg.start && time <= seg.end) {
          return i;
        }
      }

      return -1;
    },
    [cutSegments, fileDurationNonZero, zoom],
  );

  const currentTimePercent = useMemo(
    () => calculateTimelinePercent(playerTime),
    [calculateTimelinePercent, playerTime],
  );
  const commandedTimePercent = useMemo(
    () => calculateTimelinePercent(commandedTime),
    [calculateTimelinePercent, commandedTime],
  );

  const timeOfInterestPosPixels = useMemo(() => {
    // https://github.com/mifi/lossless-cut/issues/676
    const pos = calculateTimelinePos(relevantTime);
    // eslint-disable-next-line react-hooks/refs
    if (pos != null && timelineScrollerRef.current)
      return pos * zoom * timelineScrollerRef.current!.offsetWidth;
    return undefined;
  }, [calculateTimelinePos, relevantTime, zoom]);

  const calcZoomWindowStartTime = useCallback(
    () =>
      timelineScrollerRef.current
        ? (timelineScrollerRef.current.scrollLeft /
            (timelineScrollerRef.current!.offsetWidth * zoom)) *
          fileDurationNonZero
        : 0,
    [fileDurationNonZero, zoom],
  );

  // const zoomWindowStartTime = calcZoomWindowStartTime(duration, zoom);

  useEffect(() => {
    timelineScrollerSkipEventDebounce.current = debounce(() => {
      timelineScrollerSkipEventRef.current = false;
    }, 1000);
  }, []);

  function suppressScrollerEvents() {
    timelineScrollerSkipEventRef.current = true;
    timelineScrollerSkipEventDebounce.current?.();
  }

  const scrollLeftMotion = useMotionValue(0);

  const spring = useSpring(scrollLeftMotion, { damping: 100, stiffness: 1000 });

  useEffect(() => {
    spring.on("change", (value) => {
      if (timelineScrollerSkipEventRef.current) return; // Don't animate while zooming
      timelineScrollerRef.current!.scrollLeft = value;
    });
  }, [spring]);

  // Pan timeline when cursor moves out of timeline window
  useEffect(() => {
    if (timeOfInterestPosPixels == null || timelineScrollerSkipEventRef.current)
      return;

    invariant(timelineScrollerRef.current != null);
    if (
      timeOfInterestPosPixels >
      timelineScrollerRef.current.scrollLeft +
        timelineScrollerRef.current.offsetWidth
    ) {
      const timelineWidth = timelineWrapperRef.current!.offsetWidth;
      const scrollLeft =
        timeOfInterestPosPixels - timelineScrollerRef.current.offsetWidth * 0.1;
      scrollLeftMotion.set(
        Math.min(
          scrollLeft,
          timelineWidth - timelineScrollerRef.current.offsetWidth,
        ),
      );
    } else if (
      timeOfInterestPosPixels < timelineScrollerRef.current.scrollLeft
    ) {
      const scrollLeft =
        timeOfInterestPosPixels - timelineScrollerRef.current.offsetWidth * 0.9;
      scrollLeftMotion.set(Math.max(scrollLeft, 0));
    }
  }, [timeOfInterestPosPixels, scrollLeftMotion]);

  // Keep cursor in middle while zooming
  useEffect(() => {
    suppressScrollerEvents();

    if (isZoomed) {
      invariant(timelineScrollerRef.current != null);
      const zoomedTargetWidth = timelineScrollerRef.current.offsetWidth * zoom;

      const scrollLeft = Math.max(
        (commandedTimeRef.current / fileDurationNonZero) * zoomedTargetWidth -
          timelineScrollerRef.current.offsetWidth / 2,
        0,
      );
      scrollLeftMotion.set(scrollLeft);
      timelineScrollerRef.current.scrollLeft = scrollLeft;
    }
  }, [zoom, fileDurationNonZero, commandedTimeRef, scrollLeftMotion, isZoomed]);

  useEffect(() => {
    const cancelWheel = (event: WheelEvent) => event.preventDefault();

    const scroller = timelineScrollerRef.current;
    invariant(scroller != null);
    scroller.addEventListener("wheel", cancelWheel, { passive: false });

    return () => {
      scroller.removeEventListener("wheel", cancelWheel);
    };
  }, []);

  const onTimelineScroll = useCallback(() => {
    onZoomWindowStartTimeChange(calcZoomWindowStartTime());
  }, [calcZoomWindowStartTime, onZoomWindowStartTimeChange]);

  // Keep cursor in middle while scrolling
  /* const onTimelineScroll = useCallback((e) => {
    onZoomWindowStartTimeChange(zoomWindowStartTime);

    if (!zoomed || timelineScrollerSkipEventRef.current) return;

    seekAbs((((e.target.scrollLeft + (timelineScrollerRef.current.offsetWidth * 0.5))
      / (timelineScrollerRef.current.offsetWidth * zoom)) * duration));
  }, [duration, seekAbs, zoomed, zoom, zoomWindowStartTime, onZoomWindowStartTimeChange]); */

  const getMouseTimelinePos = useCallback(
    (e: MouseEvent) => {
      const target = timelineWrapperRef.current;
      invariant(target != null);
      const rect = target.getBoundingClientRect();
      const relX = e.pageX - (rect.left + document.body.scrollLeft);
      return (relX / target.offsetWidth) * fileDurationNonZero;
    },
    [fileDurationNonZero],
  );

  const mouseDownRef = useRef<unknown>();

  useEffect(() => {
    setHoveringTime(undefined);
  }, [relevantTime]);

  // for performance
  const currentCutSegRef = useRef<StateSegment | undefined>(currentCutSeg);
  useEffect(() => {
    currentCutSegRef.current = currentCutSeg;
  }, [currentCutSeg]);

  const resizingSegmentRef = useRef<
    | {
        operation: "start" | "end" | "move";
        offset?: number;
        groupMove?: {
          dragStartTime: number;
          clickedSegmentStart: number;
          segments: {
            index: number;
            segId: StateSegment["segId"];
            start: number;
            end?: number;
          }[];
        };
      }
    | undefined
  >();

  const onMouseDown = useCallback<MouseEventHandler<HTMLElement>>(
    (e) => {
      if (e.nativeEvent.buttons !== 1) return; // not primary button

      const mouseTimelinePos = getMouseTimelinePos(e.nativeEvent);
      seekAbs(mouseTimelinePos);

      // eslint-disable-next-line no-shadow
      const currentCutSeg = currentCutSegRef.current;

      // start/end handles 1.5% of visible timeline
      const threshold = ((0.01 / 2) * fileDurationNonZero) / zoom;

      const clickedSegmentIndex = findSegmentIndexAtTimelinePos(mouseTimelinePos);
      const clickedSegment =
        clickedSegmentIndex !== -1 ? cutSegments[clickedSegmentIndex] : undefined;
      const canGroupMove =
        e[keyMap[segmentMouseModifierKey]] &&
        updateSegAtIndex != null &&
        clickedSegment != null &&
        clickedSegment.end != null &&
        timelineSelectedSegIds.size > 1 &&
        timelineSelectedSegIds.has(clickedSegment.segId) &&
        mouseTimelinePos >= clickedSegment.start &&
        mouseTimelinePos <= clickedSegment.end &&
        Math.abs(mouseTimelinePos - clickedSegment.start) >= threshold &&
        Math.abs(mouseTimelinePos - clickedSegment.end) >= threshold;

      if (canGroupMove) {
        setCurrentSegIndex(clickedSegmentIndex);
        resizingSegmentRef.current = {
          operation: "move",
          offset: mouseTimelinePos - clickedSegment.start,
          groupMove: {
            dragStartTime: mouseTimelinePos,
            clickedSegmentStart: clickedSegment.start,
            segments: cutSegments
              .map((segment, index) => ({ segment, index }))
              .filter(({ segment }) => timelineSelectedSegIds.has(segment.segId))
              .map(({ segment, index }) => ({
                index,
                segId: segment.segId,
                start: segment.start,
                ...(segment.end != null ? { end: segment.end } : {}),
              })),
          },
        };
      } else if (
        currentCutSeg != null &&
        (currentCutSeg.selected || timelineSelectedSegIds.has(currentCutSeg.segId)) &&
        e[keyMap[segmentMouseModifierKey]]
      ) {
        if (Math.abs(mouseTimelinePos - currentCutSeg.start) < threshold) {
          resizingSegmentRef.current = {
            operation: currentCutSeg.end == null ? "move" : "start",
          }; // move marker or resize segment
        } else if (
          currentCutSeg.end != null &&
          Math.abs(mouseTimelinePos - currentCutSeg.end) < threshold
        ) {
          resizingSegmentRef.current = { operation: "end" };
        } else if (
          currentCutSeg.end != null &&
          mouseTimelinePos >= currentCutSeg.start &&
          mouseTimelinePos <= currentCutSeg.end
        ) {
          resizingSegmentRef.current = {
            operation: "move",
            offset: mouseTimelinePos - currentCutSeg.start,
          };
        }
      }

      mouseDownRef.current = e.target;

      function onMouseMove(e2: MouseEvent) {
        if (mouseDownRef.current == null) return;
        const mouseDragTimelinePos = getMouseTimelinePos(e2);
        seekAbs(mouseDragTimelinePos);
        try {
          // eslint-disable-next-line unicorn/prefer-switch
          if (resizingSegmentRef.current?.operation === "start") {
            setCutTime("start", mouseDragTimelinePos);
          } else if (resizingSegmentRef?.current?.operation === "end") {
            setCutTime("end", mouseDragTimelinePos);
          } else if (resizingSegmentRef?.current?.operation === "move") {
            const groupMove = resizingSegmentRef.current.groupMove;

            if (groupMove != null && updateSegAtIndex != null) {
              const wantedDelta =
                mouseDragTimelinePos -
                (resizingSegmentRef.current.offset ?? 0) -
                groupMove.clickedSegmentStart;

              const minDelta = Math.max(
                ...groupMove.segments.map((segment) => -segment.start),
              );
              const maxDelta = Math.min(
                ...groupMove.segments.map((segment) =>
                  fileDurationNonZero - (segment.end ?? segment.start),
                ),
              );
              const delta = Math.max(minDelta, Math.min(maxDelta, wantedDelta));

              groupMove.segments.forEach((segment) => {
                updateSegAtIndex(segment.index, {
                  start: segment.start + delta,
                  ...(segment.end != null ? { end: segment.end + delta } : {}),
                });
              });
            } else {
              setCutTime(
                "move",
                mouseDragTimelinePos - (resizingSegmentRef.current.offset ?? 0),
              );
            }
          }
        } catch (err) {
          console.warn(
            "Error while resizing segment:",
            err instanceof Error ? err.message : err,
          );
        }
      }

      function onMouseUp() {
        mouseDownRef.current = undefined;
        resizingSegmentRef.current = undefined;
        window.removeEventListener("mouseup", onMouseUp);
        window.removeEventListener("mousemove", onMouseMove);
      }

      // https://github.com/mifi/lossless-cut/issues/1432
      // https://stackoverflow.com/questions/11533098/how-to-catch-mouse-up-event-outside-of-element
      // https://stackoverflow.com/questions/6073505/what-is-the-difference-between-screenx-y-clientx-y-and-pagex-y
      window.addEventListener("mouseup", onMouseUp, { once: true });
      window.addEventListener("mousemove", onMouseMove);
    },
    [
      cutSegments,
      fileDurationNonZero,
      getMouseTimelinePos,
      findSegmentIndexAtTimelinePos,
      seekAbs,
      segmentMouseModifierKey,
      setCurrentSegIndex,
      setCutTime,
      timelineSelectedSegIds,
      updateSegAtIndex,
      zoom,
    ],
  );

  const timeRef = useRef<HTMLDivElement>(null);
  const timeFadeTimeoutRef = useRef<ReturnType<typeof setTimeout>>();

  const onMouseMove = useCallback<MouseEventHandler<HTMLDivElement>>(
    (e) => {
      // need to manually check, because we cannot use css :hover when pointer-events: none
      // and we need pointer-events: none on time because we want to be able to click through it to segments behind (and they are not parent)
      const rect = timeRef.current?.getBoundingClientRect();
      const isInBounds =
        rect &&
        e.clientX >= rect.left &&
        e.clientX <= rect.right &&
        e.clientY >= rect.top &&
        e.clientY <= rect.bottom;
      const showHide = (show: boolean) =>
        timeRef.current?.style.setProperty("opacity", show ? "0.2" : "1");
      if (isInBounds != null) showHide(isInBounds);
      // console.log('isInBounds', isInBounds);

      // https://github.com/mifi/lossless-cut/issues/2592#issuecomment-3476211496
      if (timeFadeTimeoutRef.current) clearTimeout(timeFadeTimeoutRef.current);
      timeFadeTimeoutRef.current = setTimeout(() => showHide(false), 1000);

      if (!mouseDownRef.current) {
        // no button pressed
        setHoveringTime(getMouseTimelinePos(e.nativeEvent));
      }
      e.preventDefault();
    },
    [getMouseTimelinePos],
  );

  const onMouseOut = useCallback(() => setHoveringTime(undefined), []);

  const closeTimelineSegmentContextMenu = useCallback(
    () => setTimelineSegmentContextMenu(undefined),
    [],
  );

  useEffect(() => {
    if (timelineSegmentContextMenu == null) return undefined;

    const onClose = () => closeTimelineSegmentContextMenu();
    window.addEventListener("click", onClose);
    window.addEventListener("keydown", onClose);
    window.addEventListener("resize", onClose);

    return () => {
      window.removeEventListener("click", onClose);
      window.removeEventListener("keydown", onClose);
      window.removeEventListener("resize", onClose);
    };
  }, [closeTimelineSegmentContextMenu, timelineSegmentContextMenu]);

  useEffect(() => {
    const updateCtrlState = (event: KeyboardEvent) => {
      ctrlKeyDownRef.current = event.ctrlKey || event.metaKey;
    };
    const clearCtrlState = () => {
      ctrlKeyDownRef.current = false;
    };

    window.addEventListener("keydown", updateCtrlState);
    window.addEventListener("keyup", updateCtrlState);
    window.addEventListener("blur", clearCtrlState);

    return () => {
      window.removeEventListener("keydown", updateCtrlState);
      window.removeEventListener("keyup", updateCtrlState);
      window.removeEventListener("blur", clearCtrlState);
    };
  }, []);

  const onTimelineContextMenu = useCallback<MouseEventHandler<HTMLDivElement>>(
    (e) => {
      const time = getMouseTimelinePos(e.nativeEvent);
      const segmentIndex = findSegmentIndexAtTimelinePos(time);

      if (invertCutSegments) return;

      e.preventDefault();
      e.stopPropagation();

      if (segmentIndex !== -1) {
        setCurrentSegIndex(segmentIndex);
        const segment = cutSegments[segmentIndex];
        // Right-click should target the clicked segment unless it is already part
        // of an active Ctrl multi-selection. This prevents old/stale selected
        // segments from being removed accidentally.
        if (segment != null) {
          setTimelineSelectedSegIds((oldSelection) => {
            if (oldSelection.has(segment.segId) && oldSelection.size > 1) {
              return oldSelection;
            }

            selectOnlySegment?.(segment);
            return new Set([segment.segId]);
          });
        }
      } else {
        // Right-clicking empty timeline should not leave old timeline selections active.
        setTimelineSelectedSegIds(new Set());
      }

      const menuWidth = segmentIndex === -1 ? 170 : 190;
      const menuHeight = segmentIndex === -1 ? 96 : 320;
      const maxY = Math.max(8, window.innerHeight - menuHeight - 8);

      setTimelineSegmentContextMenu({
        x: Math.max(8, Math.min(e.clientX, window.innerWidth - menuWidth - 8)),
        y: Math.max(8, Math.min(e.clientY, maxY)),
        time,
        ...(segmentIndex !== -1 ? { segmentIndex } : {}),
      });
    },
    [
      cutSegments,
      getMouseTimelinePos,
      findSegmentIndexAtTimelinePos,
      invertCutSegments,
      selectOnlySegment,
      setCurrentSegIndex,
    ],
  );

  const withTimelineContextSegment = useCallback(
    (fn: (segmentIndex: number) => void) => {
      if (timelineSegmentContextMenu?.segmentIndex == null) return;
      fn(timelineSegmentContextMenu.segmentIndex);
      closeTimelineSegmentContextMenu();
    },
    [closeTimelineSegmentContextMenu, timelineSegmentContextMenu],
  );

  const removeSegmentIndexes = useCallback(
    (indexes: number[], wholeSegment = false) => {
      const safeIndexes = [...new Set(indexes)]
        .filter((index) => index >= 0 && index < cutSegments.length)
        .sort((a, b) => b - a);

      safeIndexes.forEach((index) => {
        const segment = cutSegments[index];

        // removeSegment removes one cutpoint/pin. A whole segment has two
        // cutpoints, so call it twice at the same index while walking from
        // right-to-left so later indexes do not shift underneath us.
        removeSegment?.(index);
        if (wholeSegment && segment?.end != null) removeSegment?.(index);
      });

      setTimelineSelectedSegIds(new Set());
      closeTimelineSegmentContextMenu();
    },
    [closeTimelineSegmentContextMenu, cutSegments, removeSegment],
  );

  const getTimelineSelectedSegmentIndexes = useCallback(() => {
    const selectedIndexes = cutSegments
      .map((segment, index) =>
        timelineSelectedSegIds.has(segment.segId) ? index : -1,
      )
      .filter((index) => index !== -1);

    if (selectedIndexes.length > 0) return selectedIndexes;
    return timelineSegmentContextMenu?.segmentIndex != null
      ? [timelineSegmentContextMenu.segmentIndex]
      : [];
  }, [cutSegments, timelineSelectedSegIds, timelineSegmentContextMenu]);

  const removeTimelineContextPins = useCallback(() => {
    removeSegmentIndexes(getTimelineSelectedSegmentIndexes(), false);
  }, [getTimelineSelectedSegmentIndexes, removeSegmentIndexes]);

  const removeWholeTimelineContextSegments = useCallback(() => {
    const indexes = getTimelineSelectedSegmentIndexes();

    // Best path: for one selected/right-clicked segment, use LosslessCut's
    // built-in selected-segment removal flow. That removes the whole segment
    // and its cutpoint pins, instead of only removing one cutpoint.
    if (indexes.length === 1 && selectOnlySegment != null && removeSelectedSegments != null) {
      const [index] = indexes;
      if (index == null) return;

      const segment = cutSegments[index];
      if (segment == null) return;

      selectOnlySegment(segment);
      window.setTimeout(() => {
        removeSelectedSegments();
        setTimelineSelectedSegIds(new Set());
        closeTimelineSegmentContextMenu();
      }, 0);
      return;
    }

    // Fallback for multiple timeline-selected segments.
    // Work right-to-left and remove the end cutpoint before the start cutpoint.
    const safeIndexes = [...new Set(indexes)]
      .filter((index) => index >= 0 && index < cutSegments.length)
      .sort((a, b) => b - a);

    safeIndexes.forEach((index) => {
      const segment = cutSegments[index];
      if (segment?.end != null) removeSegment?.(index + 1);
      removeSegment?.(index);
    });

    setTimelineSelectedSegIds(new Set());
    closeTimelineSegmentContextMenu();
  }, [
    closeTimelineSegmentContextMenu,
    cutSegments,
    getTimelineSelectedSegmentIndexes,
    removeSegment,
    removeSelectedSegments,
    selectOnlySegment,
  ]);

  const removeAllTimelineSegments = useCallback(() => {
    if (clearSegments != null) {
      clearSegments();
      setTimelineSelectedSegIds(new Set());
      closeTimelineSegmentContextMenu();
      return;
    }

    removeSegmentIndexes(
      cutSegments.map((_segment, index) => index),
      true,
    );
  }, [clearSegments, closeTimelineSegmentContextMenu, cutSegments, removeSegmentIndexes]);

  const selectTimelineContextSegment = useCallback(() => {
    withTimelineContextSegment((segmentIndex) =>
      setCurrentSegIndex(segmentIndex),
    );
  }, [setCurrentSegIndex, withTimelineContextSegment]);

  const addTimelineContextSegment = useCallback(() => {
    if (timelineSegmentContextMenu != null)
      seekAbs(timelineSegmentContextMenu.time);

    // Adding a new segment should not keep old timeline-selected segments active.
    setTimelineSelectedSegIds(new Set());
    addSegment?.();
    closeTimelineSegmentContextMenu();
  }, [
    addSegment,
    closeTimelineSegmentContextMenu,
    seekAbs,
    timelineSegmentContextMenu,
  ]);

  const splitTimelineContextSegment = useCallback(() => {
    if (
      timelineSegmentContextMenu?.segmentIndex == null ||
      splitCurrentSegment == null
    ) return;

    const segmentIndex = timelineSegmentContextMenu.segmentIndex;
    const segment = cutSegments[segmentIndex];
    if (segment == null || segment.end == null) return;

    setCurrentSegIndex(segmentIndex);
    seekAbs(timelineSegmentContextMenu.time);

    // Wait for the current time/current segment state to settle before splitting.
    window.setTimeout(() => {
      splitCurrentSegment();
      setTimelineSelectedSegIds(new Set());
      closeTimelineSegmentContextMenu();
    }, 0);
  }, [
    closeTimelineSegmentContextMenu,
    cutSegments,
    seekAbs,
    setCurrentSegIndex,
    splitCurrentSegment,
    timelineSegmentContextMenu,
  ]);

  const labelTimelineContextSegment = useCallback(() => {
    withTimelineContextSegment((segmentIndex) => labelSegment?.(segmentIndex));
  }, [labelSegment, withTimelineContextSegment]);

  const duplicateTimelineContextSegment = useCallback(() => {
    withTimelineContextSegment((segmentIndex) => {
      const segment = cutSegments[segmentIndex];
      if (segment != null) duplicateSegment?.(segment);
    });
  }, [cutSegments, duplicateSegment, withTimelineContextSegment]);

  const jumpTimelineContextSegmentStart = useCallback(() => {
    withTimelineContextSegment((segmentIndex) => jumpSegStart?.(segmentIndex));
  }, [jumpSegStart, withTimelineContextSegment]);

  const jumpTimelineContextSegmentEnd = useCallback(() => {
    withTimelineContextSegment((segmentIndex) => jumpSegEnd?.(segmentIndex));
  }, [jumpSegEnd, withTimelineContextSegment]);

  const handleTimelineSegmentClick = useCallback(
    (segmentIndex: number) => {
      const segment = cutSegments[segmentIndex];
      if (segment == null) return;

      setCurrentSegIndex(segmentIndex);

      if (ctrlKeyDownRef.current) {
        setTimelineSelectedSegIds((oldSelection) => {
          const newSelection = new Set(oldSelection);
          if (newSelection.has(segment.segId))
            newSelection.delete(segment.segId);
          else newSelection.add(segment.segId);
          return newSelection;
        });
        return;
      }

      // Plain mouse click should behave like normal selection:
      // clear old timeline multi-selection and make this the only selected segment.
      // Also sync LosslessCut's real selected segment state so old segments do not
      // stay selected behind the scenes after making new segments.
      selectOnlySegment?.(segment);
      setTimelineSelectedSegIds(new Set([segment.segId]));
    },
    [cutSegments, selectOnlySegment, setCurrentSegIndex],
  );

  const onGenerateOverviewWaveformClick2 = useCallback<
    MouseEventHandler<HTMLButtonElement>
  >(
    (e) => {
      e.preventDefault(); // todo this doesn't work. dunno why
      onGenerateOverviewWaveformClick();
    },
    [onGenerateOverviewWaveformClick],
  );

  return (
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions,jsx-a11y/mouse-events-have-key-events
    <div
      style={{
        position: "relative",
        borderTop: "1px solid var(--gray-7)",
        borderBottom: "1px solid var(--gray-7)",
      }}
      onMouseDown={onMouseDown}
      onMouseMove={onMouseMove}
      onContextMenu={onTimelineContextMenu}
      // eslint-disable-next-line jsx-a11y/mouse-events-have-key-events
      onMouseOut={onMouseOut}
    >
      {waveformEnabled && !shouldShowWaveform && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            height: timelineHeight,
            bottom: timelineHeight,
            left: 0,
            right: 0,
            color: "var(--gray-11)",
          }}
        >
          {t("Zoom in more to view waveform")}
          <Button
            onClick={onGenerateOverviewWaveformClick2}
            style={{ marginLeft: ".5em" }}
          >
            {t("Load overview")}
          </Button>
        </div>
      )}

      <div
        style={{ overflowX: "scroll", overflowY: "hidden" }}
        className="hide-scrollbar"
        onWheel={onWheel}
        onScroll={onTimelineScroll}
        onContextMenu={onTimelineContextMenu}
        ref={timelineScrollerRef}
      >
        {waveformEnabled &&
          shouldShowWaveform &&
          (waveforms.length > 0 || overviewWaveform != null) && (
            <Waveforms
              calculateTimelinePercent={calculateTimelinePercent}
              fileDurationNonZero={fileDurationNonZero}
              waveforms={waveforms}
              overviewWaveform={overviewWaveform}
              zoom={zoom}
              darkMode={darkMode}
              height={waveformHeight}
            />
          )}

        {showThumbnails && (
          <div
            style={{
              height: 60,
              width: `${zoom * 100}%`,
              position: "relative",
              marginBottom: 3,
            }}
          >
            {thumbnails.map((thumbnail, i) => {
              const leftPercent = (thumbnail.time / fileDurationNonZero) * 100;
              const nextThumbnail = thumbnails[i + 1];
              const nextThumbTime = nextThumbnail
                ? nextThumbnail.time
                : fileDurationNonZero;
              const maxWidthPercent =
                ((nextThumbTime - thumbnail.time) / fileDurationNonZero) *
                100 *
                0.9;
              return (
                <img
                  key={thumbnail.url}
                  src={thumbnail.url}
                  alt=""
                  style={{
                    position: "absolute",
                    left: `${leftPercent}%`,
                    height: "100%",
                    boxSizing: "border-box",
                    maxWidth: `${maxWidthPercent}%`,
                    objectFit: "cover",
                    border: "1px solid rgba(255, 255, 255, 0.5)",
                    borderBottomRightRadius: 15,
                    borderTopLeftRadius: 15,
                    borderTopRightRadius: 15,
                    pointerEvents: "none",
                  }}
                />
              );
            })}
          </div>
        )}

        <div
          style={{
            height: timelineHeight,
            width: `${zoom * 100}%`,
            position: "relative",
            backgroundColor: timelineBackground,
            transition: darkModeTransition,
          }}
          ref={timelineWrapperRef}
        >
          {inverseCutSegments.map((seg) => (
            <BetweenSegments
              key={seg.segId}
              start={seg.start}
              end={seg.end}
              fileDurationNonZero={fileDurationNonZero}
              invertCutSegments={invertCutSegments}
            />
          ))}

          {cutSegments.map((seg, i) => {
            const selected = invertCutSegments || seg.selected;

            return (
              <TimelineSeg
                key={seg.segId}
                seg={seg}
                segNum={i}
                onSegClick={handleTimelineSegmentClick}
                isActive={i === currentSegIndexSafe}
                fileDurationNonZero={fileDurationNonZero}
                invertCutSegments={invertCutSegments}
                formatTimecode={formatTimecode}
                selected={selected || timelineSelectedSegIds.has(seg.segId)}
              />
            );
          })}

          {!invertCutSegments &&
            cutSegments.map((seg) => {
              const label = "name" in seg ? seg.name : undefined;
              if (!label) return null;

              const left = calculateTimelinePercent(seg.start);
              const rightTime = seg.end ?? seg.start;
              const right = calculateTimelinePercent(rightTime);
              if (left == null || right == null) return null;

              const leftNumber = parseFloat(left);
              const rightNumber = parseFloat(right);
              const widthPercent = Math.max(rightNumber - leftNumber, 0.8);

              return (
                <div
                  key={`${seg.segId}-timeline-label`}
                  title={label}
                  style={{
                    position: "absolute",
                    left,
                    top: 3,
                    width: `${widthPercent}%`,
                    zIndex: 12,
                    boxSizing: "border-box",
                    padding: "0 .35em",
                    fontSize: 11,
                    lineHeight: "16px",
                    color: "white",
                    textShadow: "0 1px 2px rgba(0,0,0,.9)",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    pointerEvents: "none",
                    fontWeight: 600,
                  }}
                >
                  {label}
                </div>
              );
            })}

          {!invertCutSegments &&
            cutSegments.map((seg) => {
              if (!timelineSelectedSegIds.has(seg.segId)) return null;
              const left = calculateTimelinePercent(seg.start);
              const rightTime = seg.end ?? seg.start;
              const right = calculateTimelinePercent(rightTime);
              if (left == null || right == null) return null;
              const leftNumber = parseFloat(left);
              const rightNumber = parseFloat(right);
              const widthPercent = Math.max(rightNumber - leftNumber, 0.4);

              return (
                <div
                  key={`${seg.segId}-timeline-selection-highlight`}
                  style={{
                    position: "absolute",
                    top: -4,
                    bottom: -4,
                    left,
                    width: `${widthPercent}%`,
                    border: "2px solid #4da3ff",
                    borderRadius: 5,
                    boxShadow:
                      "0 0 12px #4da3ff, inset 0 0 10px rgba(77,163,255,.35)",
                    background: "rgba(77,163,255,.14)",
                    pointerEvents: "none",
                    zIndex: 20,
                  }}
                />
              );
            })}

          {!invertCutSegments && timelineSelectedSegIds.size > 1 && (
            <div
              style={{
                position: "absolute",
                left: 8,
                top: -30,
                zIndex: 30,
                padding: ".25em .55em",
                borderRadius: ".45em",
                background: "var(--gray-3)",
                color: "var(--gray-12)",
                border: "1px solid var(--gray-7)",
                boxShadow: "0 0 10px rgba(255,255,255,.18)",
                fontSize: 12,
                pointerEvents: "none",
              }}
            >
              {t("{{count}} segments selected", { count: timelineSelectedSegIds.size })}
            </div>
          )}

          {shouldShowKeyframes &&
            !areKeyframesTooClose &&
            keyFramesInZoomWindow.map((f) => (
              <div
                key={f.time}
                style={{
                  position: "absolute",
                  top: 0,
                  bottom: 0,
                  left: `${(f.time / fileDurationNonZero) * 100}%`,
                  marginLeft: -1,
                  width: 1,
                  background: "var(--gray-10)",
                  pointerEvents: "none",
                }}
              />
            ))}

          {!invertCutSegments &&
            [
              ...codDeathMarkers.map((time) => ({ time, type: "death" as const, color: "#ff0000" })),
              ...codFinalKillcamMarkers.map((time) => ({ time, type: "finalKillcam" as const, color: "#f5c542" })),
            ].map(({ time, type, color }) => {
              const left = calculateTimelinePercent(time);
              if (left == null) return null;
              const isFinalKillcam = type === "finalKillcam";

              return (
                <button
                  type="button"
                  key={`cod-${type}-marker-${time}`}
                  title={
                    codDeathMarkerRemoveMode
                      ? t(isFinalKillcam ? "Remove COD Assist final killcam marker" : "Remove COD Assist death marker")
                      : t(isFinalKillcam ? "Jump to COD Assist final killcam marker" : "Jump to COD Assist death marker")
                  }
                  onMouseDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    if (codDeathMarkerRemoveMode) onRemoveCodMarker(type, time);
                    else seekAbs(time);
                  }}
                  style={{
                    position: "absolute",
                    top: 0,
                    bottom: 0,
                    left,
                    marginLeft: -2,
                    width: 4,
                    padding: 0,
                    border: 0,
                    borderRadius: 0,
                    background: color,
                    cursor: codDeathMarkerRemoveMode ? "not-allowed" : "pointer",
                    zIndex: 25,
                  }}
                />
              );
            })}

          {currentTimePercent !== undefined && (
            <motion.div
              transition={springAnimation}
              animate={{ left: currentTimePercent }}
              style={{
                position: "absolute",
                bottom: 0,
                top: 0,
                backgroundColor: "var(--gray-12)",
                width: currentTimeWidth,
                pointerEvents: "none",
              }}
            />
          )}
          {commandedTimePercent !== undefined && (
            <CommandedTime commandedTimePercent={commandedTimePercent} />
          )}
        </div>
      </div>

      <div style={timeWrapperStyle} className={styles["time-wrapper"]}>
        <div className={styles["time"]} ref={timeRef}>
          {formatTimeAndFrames(displayTime)}
          {isZoomed ? ` ${displayTimePercent}` : ""}
        </div>
      </div>

      {timelineSegmentContextMenu != null && (
        <div
          style={{
            position: "fixed",
            left: timelineSegmentContextMenu.x,
            top: timelineSegmentContextMenu.y,
            zIndex: 9999,
            minWidth:
              timelineSegmentContextMenu.segmentIndex == null ? 150 : 170,
            maxHeight: "calc(100vh - 16px)",
            overflowY: "auto",
            padding: ".25em",
            borderRadius: ".4em",
            background: "var(--gray-3)",
            color: "var(--gray-12)",
            boxShadow: "0 .25em 1em rgba(0, 0, 0, .35)",
            border: "1px solid var(--gray-7)",
            fontSize: 13,
          }}
          onClick={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
        >
          <div style={{ opacity: 0.7, padding: ".35em .55em", fontSize: 11 }}>
            {timelineSegmentContextMenu.segmentIndex == null
              ? t("Timeline")
              : `${t("Segment")} ${timelineSegmentContextMenu.segmentIndex + 1}`}
          </div>
          {timelineSegmentContextMenu.segmentIndex != null && (
            <>
              <div
                role="button"
                tabIndex={-1}
                style={{
                  padding: ".45em .55em",
                  cursor: "pointer",
                  borderRadius: ".25em",
                }}
                onClick={selectTimelineContextSegment}
              >
                {t("Select segment")}
              </div>
              <div
                role="button"
                tabIndex={-1}
                style={{
                  padding: ".45em .55em",
                  cursor: "pointer",
                  borderRadius: ".25em",
                }}
                onClick={jumpTimelineContextSegmentStart}
              >
                {t("Jump to start time")}
              </div>
              <div
                role="button"
                tabIndex={-1}
                style={{
                  padding: ".45em .55em",
                  cursor: "pointer",
                  borderRadius: ".25em",
                }}
                onClick={jumpTimelineContextSegmentEnd}
              >
                {t("Jump to end time")}
              </div>
              <div
                style={{
                  height: 1,
                  background: "var(--gray-7)",
                  margin: ".2em .35em",
                }}
              />
            </>
          )}
          <div
            role="button"
            tabIndex={-1}
            style={{
              padding: ".45em .55em",
              cursor: "pointer",
              borderRadius: ".25em",
            }}
            onClick={addTimelineContextSegment}
          >
            {timelineSegmentContextMenu.segmentIndex == null
              ? t("Add segment here")
              : t("Add segment")}
          </div>
          {timelineSegmentContextMenu.segmentIndex != null && (
            <>
              <div
                role="button"
                tabIndex={-1}
                style={{
                  padding: ".45em .55em",
                  cursor: "pointer",
                  borderRadius: ".25em",
                }}
                onClick={labelTimelineContextSegment}
              >
                {t("Label segment")}
              </div>
              <div
                role="button"
                tabIndex={-1}
                style={{
                  padding: ".45em .55em",
                  cursor: "pointer",
                  borderRadius: ".25em",
                }}
                onClick={duplicateTimelineContextSegment}
              >
                {t("Duplicate segment")}
              </div>
              <div
                role="button"
                tabIndex={-1}
                style={{
                  padding: ".45em .55em",
                  cursor: "pointer",
                  borderRadius: ".25em",
                }}
                onClick={splitTimelineContextSegment}
              >
                {t("Split segment here")}
              </div>
              <div
                style={{
                  height: 1,
                  background: "var(--gray-7)",
                  margin: ".2em .35em",
                }}
              />
              <div
                role="button"
                tabIndex={-1}
                style={{
                  padding: ".45em .55em",
                  cursor: "pointer",
                  borderRadius: ".25em",
                  color: "var(--red-11)",
                }}
                onClick={removeTimelineContextPins}
              >
                {t("Remove segments")}
              </div>
              <div
                role="button"
                tabIndex={-1}
                style={{
                  padding: ".45em .55em",
                  cursor: "pointer",
                  borderRadius: ".25em",
                  color: "var(--red-11)",
                }}
                onClick={removeWholeTimelineContextSegments}
              >
                {t("Remove whole segment(s)")}
              </div>
            </>
          )}
          <div
            role="button"
            tabIndex={-1}
            style={{
              padding: ".45em .55em",
              cursor: "pointer",
              borderRadius: ".25em",
              color: "var(--red-11)",
            }}
            onClick={removeAllTimelineSegments}
          >
            {t("Remove all segments")}
          </div>
        </div>
      )}
    </div>
  );
}

export default memo(Timeline);
