import type { CSSProperties, ClipboardEvent, Dispatch, FormEvent, KeyboardEvent, SetStateAction } from 'react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { MdRepeatOne, MdRotate90DegreesCcw } from 'react-icons/md';
import { useTranslation } from 'react-i18next';
import { IoIosCamera, IoMdKey, IoMdSpeedometer } from 'react-icons/io';
import { FaYinYang, FaTrashAlt, FaStepBackward, FaStepForward, FaCaretLeft, FaCaretRight, FaPause, FaPlay, FaImages, FaKey, FaRedoAlt } from 'react-icons/fa';
import { GiSoundWaves } from 'react-icons/gi';
// import useTraceUpdate from 'use-trace-update';
import invariant from 'tiny-invariant';

import { primaryTextColor, primaryColor, darkModeTransition, dangerColor } from './colors';
import SegmentCutpointButton from './components/SegmentCutpointButton';
import SetCutpointButton from './components/SetCutpointButton';
import ExportButton from './components/ExportButton';
import ToggleExportConfirm from './components/ToggleExportConfirm';
import CaptureFormatButton from './components/CaptureFormatButton';
import Select from './components/Select';

import SimpleModeButton from './components/SimpleModeButton';
import { withBlur, mirrorTransform } from './util';
import getSwal, { errorToast } from './swal';
import { UserFacingError } from '../errors';
import { getSegColor as getSegColorRaw } from './util/colors';
import { useSegColors } from './contexts';
import { isExactTimecodeMatch } from './util/duration';
import useUserSettings from './hooks/useUserSettings';
import useActionTitle from './hooks/useActionTitle';
import { askForPlaybackRate, checkAppPath } from './dialogs';
import type { FormatTimecode, ParseTimecode, PlaybackMode, SegmentColorIndex, SegmentToExport, StateSegment } from './types';
import type { WaveformMode } from '../../common/types';
import type { Frame } from './ffmpeg';
import mainApi from './mainApi';


const zoomOptions = Array.from({ length: 13 }).fill(undefined).map((_unused, z) => 2 ** z);

const leftRightWidth = 100;

// eslint-disable-next-line react/display-name
const InvertCutModeButton = memo(({ invertCutSegments, setInvertCutSegments }: { invertCutSegments: boolean, setInvertCutSegments: Dispatch<SetStateAction<boolean>> }) => {
  const { t } = useTranslation();

  const onYinYangClick = useCallback(() => {
    setInvertCutSegments((v) => {
      const newVal = !v;
      getSwal().toast.fire({
        title: newVal
          ? t('When you export, selected segments on the timeline will be REMOVED - the surrounding areas will be KEPT')
          : t('When you export, selected segments on the timeline will be KEPT - the surrounding areas will be REMOVED.'),
      });
      return newVal;
    });
  }, [setInvertCutSegments, t]);

  return (
    <div>
      <motion.div
        animate={{ rotateX: invertCutSegments ? 0 : 180 }}
        transition={{ duration: 0.3 }}
      >
        <FaYinYang
          role="button"
          title={invertCutSegments ? t('Discard selected segments') : t('Keep selected segments')}
          style={{ display: 'block', fontSize: '1.5em', color: invertCutSegments ? dangerColor : undefined }}
          onClick={onYinYangClick}
        />
      </motion.div>
    </div>
  );
});


// eslint-disable-next-line react/display-name
const CutTimeInput = memo(({ disabled, darkMode, cutTime, setCutTime, startTimeOffset, seekAbs, currentCutSeg, isStart, formatTimecode, parseTimecode }: {
  disabled: boolean,
  darkMode: boolean,
  cutTime: number | undefined,
  setCutTime: (type: 'start' | 'end', v: number | undefined) => void,
  startTimeOffset: number,
  seekAbs: (a: number) => void,
  currentCutSeg: StateSegment | undefined,
  isStart?: boolean,
  formatTimecode: FormatTimecode,
  parseTimecode: ParseTimecode,
}) => {
  const { t } = useTranslation();
  const { getSegColor } = useSegColors();
  const { timecodeFormat } = useUserSettings();

  const [cutTimeManual, setCutTimeManual] = useState<string>();
  const [error, setError] = useState<boolean>(false);
  const skipCommitOnBlurRef = useRef(false);

  // Clear manual overrides if upstream cut time has changed
  useEffect(() => {
    // todo
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCutTimeManual(undefined);
    setError(false);
  }, [currentCutSeg?.segId, currentCutSeg?.start, currentCutSeg?.end]);

  const isCutTimeManualSet = cutTimeManual !== undefined;

  const border = useMemo(() => {
    const segColor = getSegColor(currentCutSeg);
    return `.1em solid ${darkMode ? segColor.desaturate(0.4).lightness(50).string() : segColor.desaturate(0.2).lightness(60).string()}`;
  }, [currentCutSeg, darkMode, getSegColor]);

  const setTime = useCallback((timeWithOffset: number | undefined, seek: boolean) => {
    // Note: If we get an error from setCutTime, remain in the editing state (cutTimeManual)
    // https://github.com/mifi/lossless-cut/issues/988

    if (timeWithOffset == null) { // clear time
      invariant(!isStart);
      setCutTime('end', undefined);
    } else {
      const timeWithoutOffset = Math.max(timeWithOffset - startTimeOffset, 0);
      setCutTime(isStart ? 'start' : 'end', timeWithoutOffset);
      if (seek) seekAbs(timeWithoutOffset);
    }
    setCutTimeManual(undefined);
    setError(false);
  }, [isStart, seekAbs, setCutTime, startTimeOffset]);

  const isEmptyEndTime = useCallback((v: string | undefined) => !isStart && v?.trim() === '', [isStart]);

  const parseAndSetCutTime = useCallback((text: string, seek = true) => {
    if (isEmptyEndTime(text)) {
      setTime(undefined, seek); // clear time
      return true;
    }

    // Don't proceed if not a valid time value
    const timeWithOffset = parseTimecode(text);
    if (timeWithOffset === undefined || !Number.isFinite(timeWithOffset)) return false;

    setTime(timeWithOffset, seek);
    return true;
  }, [isEmptyEndTime, parseTimecode, setTime]);

  const handleSubmit = useCallback((e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    try {
      if (cutTimeManual != null && !parseAndSetCutTime(cutTimeManual)) return;

      // release focus, so that keyboard shortcuts work again https://github.com/mifi/lossless-cut/issues/2942
      skipCommitOnBlurRef.current = true; // already committed
      e.currentTarget.querySelector('input')?.blur();
    } catch (err) {
      console.warn('Cannot submit cut time', err);
      setError(true);
    }
  }, [cutTimeManual, parseAndSetCutTime]);

  const handleCutTimeInput = useCallback((text: string) => {
    try {
      // In frame count mode, every prefix of a number is also a valid frame number (typing 123 would commit 1, 12, 123), so wait for enter/blur
      if ((timecodeFormat !== 'frameCount' && isExactTimecodeMatch(text, parseTimecode, formatTimecode)) || isEmptyEndTime(text)) {
        parseAndSetCutTime(text);
        return;
      }
    } catch (err) {
      console.warn(err);
      setError(true);
    }

    // else or if error, just set manual value, to make sure it doesn't jump to end https://github.com/mifi/lossless-cut/issues/988#issuecomment-3475870072
    setCutTimeManual(text);
  }, [formatTimecode, isEmptyEndTime, parseAndSetCutTime, parseTimecode, timecodeFormat]);

  const handleInputKeyDown = useCallback((e: KeyboardEvent<HTMLInputElement>) => {
    // escape cancels the edit instead of committing it on blur
    if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
      skipCommitOnBlurRef.current = true;
      e.currentTarget.blur();
    }
  }, []);

  const handleInputBlur = useCallback(() => {
    const skipCommit = skipCommitOnBlurRef.current;
    skipCommitOnBlurRef.current = false;
    if (!skipCommit) {
      // keep the text if the whole window lost focus (e.g. switching app to copy a timecode). Focus will be restored to the input
      if (!document.hasFocus()) return;

      // commit input when focus is lost (e.g. clicking elsewhere), so that it's not silently lost. Don't seek, because that would override where the user clicked
      if (cutTimeManual != null) {
        try {
          if (!parseAndSetCutTime(cutTimeManual, false)) {
            setError(true); // keep the text, so the user can see and fix it
            return;
          }
        } catch (err) {
          console.warn('Cannot set cut time on blur', err);
          if (err instanceof UserFacingError) errorToast(err.message);
          setError(true);
          return;
        }
      }
    }
    setCutTimeManual(undefined);
    setError(false);
  }, [cutTimeManual, parseAndSetCutTime]);

  const pasteCutTime = useCallback((text: string) => {
    try {
      setCutTimeManual(text);
      parseAndSetCutTime(text);
      setError(false);
    } catch (err) {
      console.warn(err);
      setError(true);
    }
  }, [parseAndSetCutTime]);

  const handleCutTimePaste = useCallback((e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    pasteCutTime(e.clipboardData.getData('Text'));
  }, [pasteCutTime]);

  const handleContextMenu = useCallback(async () => {
    const text = await mainApi.readClipboardText();
    if (text) pasteCutTime(text);
  }, [pasteCutTime]);

  const style = useMemo<CSSProperties>(() => ({
    border,
    borderRadius: 5,
    backgroundColor: 'var(--gray-5)',
    transition: darkModeTransition,
    fontSize: 12,
    textAlign: 'center',
    padding: '0 3px',
    marginTop: 0,
    marginBottom: 0,
    marginLeft: isStart ? 0 : 5,
    marginRight: isStart ? 5 : 0,
    boxSizing: 'border-box',
    fontFamily: 'inherit',
    width: 84,
    height: 19,
    lineHeight: '17px',
    outline: 'none',
    color: error ? dangerColor : (isCutTimeManualSet ? 'var(--gray-12)' : 'var(--gray-11)'),
  }), [border, error, isCutTimeManualSet, isStart]);

  function renderValue() {
    if (isCutTimeManualSet) return cutTimeManual;
    if (cutTime == null) return formatTimecode({ seconds: 0 }); // marker, see https://github.com/mifi/lossless-cut/issues/2590
    return formatTimecode({ seconds: cutTime + startTimeOffset });
  }

  return (
    <form onSubmit={handleSubmit}>
      <input
        disabled={disabled}
        style={style}
        type="text"
        title={isStart ? t('Manually input current segment\'s start time') : t('Manually input current segment\'s end time')}
        onChange={(e) => handleCutTimeInput(e.target.value)}
        onPaste={handleCutTimePaste}
        onBlur={handleInputBlur}
        onKeyDown={handleInputKeyDown}
        onContextMenu={handleContextMenu}
        value={renderValue()}
      />
    </form>
  );
});

function BottomBar({
  zoom, setZoom, timelineToggleComfortZoom,
  isRotationSet, rotation, areWeCutting, increaseRotation, cleanupFilesDialog,
  captureSnapshot, onExportPress, segmentsToExport, hasVideo,
  seekAbs, currentSegIndexSafe, cutSegments, currentCutSeg, setCutStart, setCutEnd,
  setCurrentSegIndex,
  openPreviousFile, openNextFile, jumpToEndAndPause, jumpCutStart, startTimeOffset, setCutTime,
  playing, shortStep, togglePlay, toggleLoopSelectedSegments, toggleLoopCurrentSegment, hasAudio,
  keyframesEnabled, toggleShowKeyframes, seekClosestKeyframe, detectedFps, isFileOpened, selectedSegments,
  darkMode,
  toggleShowThumbnails, toggleWaveformMode, waveformMode, showThumbnails,
  outputPlaybackRate, setOutputPlaybackRate,
  formatTimecode, parseTimecode, playbackRate, setPlaybackRate,
  currentFrame, playbackMode,
  onFindCodDeaths, codDeathMarkersCount, codFinalKillcamMarkersCount, codDeathMarkersVisible, codDeathMarkerRemoveMode, codDeathScanRunning, codDeathScanQueueCount,
  onToggleCodDeathMarkersVisible, onToggleCodDeathMarkerRemoveMode, onClearCodDeathMarkers,
}: {
  zoom: number,
  setZoom: (fn: (z: number) => number) => void,
  timelineToggleComfortZoom: () => void,
  isRotationSet: boolean,
  rotation: number,
  areWeCutting: boolean,
  increaseRotation: () => void,
  cleanupFilesDialog: () => void,
  captureSnapshot: () => void,
  onExportPress: () => void,
  segmentsToExport: SegmentToExport[],
  hasVideo: boolean,
  seekAbs: (a: number) => void,
  currentSegIndexSafe: number,
  cutSegments: StateSegment[],
  currentCutSeg: StateSegment | undefined,
  setCutStart: () => void,
  setCutEnd: () => void,
  setCurrentSegIndex: Dispatch<SetStateAction<number>>,
  openPreviousFile: () => void,
  openNextFile: () => void,
  jumpToEndAndPause: () => void,
  jumpCutStart: () => void,
  startTimeOffset: number,
  setCutTime: (type: 'start' | 'end', v: number | undefined) => void,
  playing: boolean,
  shortStep: (a: number) => void,
  togglePlay: () => void,
  toggleLoopSelectedSegments: () => void,
  toggleLoopCurrentSegment: () => void,
  hasAudio: boolean,
  keyframesEnabled: boolean,
  toggleShowKeyframes: () => void,
  seekClosestKeyframe: (a: number) => void,
  detectedFps: number | undefined,
  isFileOpened: boolean,
  selectedSegments: SegmentColorIndex[],
  darkMode: boolean,
  toggleShowThumbnails: () => void,
  toggleWaveformMode: () => void,
  waveformMode: WaveformMode | undefined,
  showThumbnails: boolean,
  outputPlaybackRate: number,
  setOutputPlaybackRate: (v: number) => void,
  formatTimecode: FormatTimecode,
  parseTimecode: ParseTimecode,
  playbackRate: number,
  setPlaybackRate: (v: number) => void,
  currentFrame: Frame | undefined,
  playbackMode: PlaybackMode | undefined,
  onFindCodDeaths: () => void,
  codDeathMarkersCount: number,
  codFinalKillcamMarkersCount: number,
  codDeathMarkersVisible: boolean,
  codDeathMarkerRemoveMode: boolean,
  codDeathScanRunning: boolean,
  codDeathScanQueueCount: number,
  onToggleCodDeathMarkersVisible: () => void,
  onToggleCodDeathMarkerRemoveMode: () => void,
  onClearCodDeathMarkers: () => void,
}) {
  const { t } = useTranslation();
  const { getSegColor } = useSegColors();

  const playStyle = useMemo<CSSProperties>(() => ({
    paddingLeft: playing ? 0 : '.1em',
    color: 'white',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '2.05em',
    height: '2.05em',
    borderRadius: '50%',
    boxSizing: 'border-box',
  }), [playing]);

  // ok this is a bit over-engineered but what the hell!
  const loopSelectedSegmentsButtonStyle = useMemo<CSSProperties>(() => {
    // need at least 2 gradient elements:
    const selectedSegmentsSafe = (
      selectedSegments.length >= 2
        ? selectedSegments
        : [
          selectedSegments[0] ?? { segColorIndex: 0 },
          selectedSegments[1] ?? { segColorIndex: 1 },
        ]
    ).slice(0, 10);

    const gradientColors = selectedSegmentsSafe.map((seg, i) => {
      const segColor = getSegColorRaw(seg);
      // make colors stronger, the more segments
      return `${segColor.alpha(Math.max(0.4, Math.min(0.8, selectedSegmentsSafe.length / 3))).string()} ${((i / (selectedSegmentsSafe.length - 1)) * 100).toFixed(1)}%`;
    }).join(', ');

    return {
      ...playStyle,
      fontSize: '.7em',
      backgroundOffset: 30,
      background: `linear-gradient(90deg, ${gradientColors})`,
      border: '1px solid var(--gray-10)',
    };
  }, [playStyle, selectedSegments]);

  const keyframeStyle = useMemo(() => ({
    color: currentFrame != null && currentFrame.keyframe ? primaryTextColor : undefined,
  }), [currentFrame]);

  const { invertCutSegments, setInvertCutSegments, simpleMode, toggleSimpleMode, exportConfirmEnabled, loopCurrentVideo, setLoopCurrentVideo, setLoopCurrentSegment } = useUserSettings();

  const codAssistButtonStyle = useMemo<CSSProperties>(() => ({
    display: 'inline-flex',
    alignItems: 'center',
    gap: '.35em',
    height: '1.6em',
    padding: '0 .7em',
    borderRadius: 5,
    border: '1px solid var(--gray-7)',
    background: codDeathScanRunning ? 'var(--gray-6)' : 'var(--gray-4)',
    color: 'var(--gray-12)',
    font: 'inherit',
    fontSize: '.76em',
    cursor: 'pointer',
    opacity: 1,
    lineHeight: 1,
    pointerEvents: 'auto',
  }), [codDeathScanRunning]);

  const codAssistMarkersCount = codDeathMarkersCount + codFinalKillcamMarkersCount;

  const codAssistControls = !simpleMode && isFileOpened && hasVideo ? (
    <div style={{ position: 'relative', zIndex: 2, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '.3em', height: '1.6em', marginTop: '.2em', marginBottom: '-.88em', pointerEvents: 'none' }}>
      <button
        type="button"
        style={codAssistButtonStyle}
        title={codDeathScanRunning ? t('COD Assist: queue this video for scanning') : t('COD Assist: find likely deaths and final killcams')}
        onClick={onFindCodDeaths}
      >
        <span>{codDeathScanRunning ? t('Queue COD') : t('COD Assist')}</span>
        {codAssistMarkersCount > 0 && (
          <span style={{
            fontSize: '.82em',
            color: 'var(--gray-11)',
          }}
          >
            {t('Deaths')}: {codDeathMarkersCount} / {t('Final')}: {codFinalKillcamMarkersCount}
          </span>
        )}
        {codDeathScanQueueCount > 0 && (
          <span style={{ fontSize: '.82em', color: 'var(--gray-11)' }}>
            {t('Queue')}: {codDeathScanQueueCount}
          </span>
        )}
      </button>

      {codAssistMarkersCount > 0 && (
        <>
          <button type="button" style={codAssistButtonStyle} title={t('Toggle COD Assist death markers')} onClick={onToggleCodDeathMarkersVisible}>
            {codDeathMarkersVisible ? t('Hide Deaths') : t('Show Deaths')}
          </button>

          <button
            type="button"
            style={{
              ...codAssistButtonStyle,
              border: codDeathMarkerRemoveMode ? '1px solid var(--red-9)' : '1px solid var(--gray-7)',
              color: codDeathMarkerRemoveMode ? 'var(--red-11)' : codAssistButtonStyle.color,
            }}
            title={t('Allow clicking COD Assist death markers to remove them')}
            onClick={onToggleCodDeathMarkerRemoveMode}
          >
            {codDeathMarkerRemoveMode ? t('Remove Mode On') : t('Remove Mode')}
          </button>

          <button type="button" style={codAssistButtonStyle} title={t('Remove all COD Assist markers')} onClick={onClearCodDeathMarkers}>
            {t('Clear COD')}
          </button>
        </>
      )}
    </div>
  ) : null;
  const actionTitle = useActionTitle();

  const rotationStr = `${rotation}°`;

  useEffect(() => {
    checkAppPath();
  }, []);

  const handleChangePlaybackRateClick = useCallback(async () => {
    const newRate = await askForPlaybackRate({ detectedFps, outputPlaybackRate });
    if (newRate != null) setOutputPlaybackRate(newRate);
  }, [detectedFps, outputPlaybackRate, setOutputPlaybackRate]);

  const playbackRateRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    playbackRateRef.current?.animate([{ transform: 'scale(2)', color: 'var(--gray-12)', backgroundColor: playbackRate === 1 ? 'var(--cyan-10)' : (playbackRate < 1 ? 'var(--yellow-8)' : 'var(--orange-10)') }, {}], { duration: 200 });
  }, [playbackRate]);

  const [speedMenuPos, setSpeedMenuPos] = useState<{ x: number, y: number }>();
  const [smallPlaybackRateStep, setSmallPlaybackRateStepState] = useState(() => Number(window.localStorage.getItem('llcPlaybackRateSmallStep') ?? 0.20));

  const setSmallPlaybackRateStep = useCallback((step: number) => {
    const safeStep = Math.max(0.01, Math.min(step, 1));
    window.localStorage.setItem('llcPlaybackRateSmallStep', String(safeStep));
    setSmallPlaybackRateStepState(safeStep);
    getSwal().toast.fire({ title: t('Small speed step set to {{step}}x', { step: safeStep.toFixed(2) }) });
  }, [t]);

  const openSpeedMenu = useCallback((x: number, y: number) => setSpeedMenuPos({ x, y }), []);
  const closeSpeedMenu = useCallback(() => setSpeedMenuPos(undefined), []);

  useEffect(() => {
    if (speedMenuPos == null) return undefined;
    const close = () => closeSpeedMenu();
    window.addEventListener('click', close);
    window.addEventListener('keydown', close);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', close);
      window.removeEventListener('resize', close);
    };
  }, [closeSpeedMenu, speedMenuPos]);

  const promptSmallPlaybackRateStep = useCallback(async () => {
    closeSpeedMenu();
    const { value } = await getSwal().Swal.fire({
      title: t('Small speed step'),
      text: t('Set how much the small speed hotkeys change playback speed each press. 0.20 means 1.00x → 1.20x → 1.40x.'),
      input: 'number',
      inputValue: smallPlaybackRateStep.toFixed(2),
      inputAttributes: { min: '0.01', max: '1', step: '0.01' },
      showCancelButton: true,
    });
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed > 0) setSmallPlaybackRateStep(parsed);
  }, [closeSpeedMenu, setSmallPlaybackRateStep, smallPlaybackRateStep, t]);

  function renderJumpCutpointButton(direction: number) {
    const newIndex = currentSegIndexSafe + direction;
    const seg = cutSegments[newIndex];

    const backgroundColor = seg && getSegColor(seg).desaturate(0.6).lightness(darkMode ? 35 : 55).string();
    const opacity = seg ? undefined : 0.5;
    const text = seg ? `${newIndex + 1}` : '-';
    const segButtonStyle: CSSProperties = {
      backgroundColor, opacity, padding: `4px ${text.length > 1 ? 3 : 5}px`, borderRadius: 8, color: seg ? 'white' : undefined, fontSize: text.length > 1 ? 11 : 13, width: 18, boxSizing: 'border-box', letterSpacing: -1, lineHeight: '9px', fontWeight: 'bold', margin: '0 4px',
    };

    return (
      <div
        style={segButtonStyle}
        role="button"
        title={`${direction > 0 ? t('Select next segment') : t('Select previous segment')} (${newIndex + 1})`}
        onClick={() => seg && setCurrentSegIndex(newIndex)}
      >
        {text}
      </div>
    );
  }

  const PlayPause = playing ? FaPause : FaPlay;
  const PlayPauseMode = playing && (playbackMode === 'play-selected-segments' || playbackMode === 'loop-selected-segments') ? FaPause : FaPlay;

  const currentCutSegOrDefault = useMemo(() => currentCutSeg ?? { segColorIndex: 0 }, [currentCutSeg]);

  return (
    <>
      <div data-testid="transport-controls" className="no-user-select" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', opacity: isFileOpened ? 1 : 0.5 }}>
        <div style={{ display: 'flex', alignItems: 'center', flexBasis: leftRightWidth }}>
          {!simpleMode && (
            <>
              {hasAudio && (
                <GiSoundWaves
                  style={{ fontSize: '1.35em', padding: '0 .08em', color: waveformMode != null ? primaryTextColor : undefined }}
                  role="button"
                  title={actionTitle(t('Show waveform'), 'toggleWaveformMode')}
                  onClick={() => toggleWaveformMode()}
                />
              )}
              {hasVideo && (
                <>
                  <FaImages
                    style={{ fontSize: '1em', padding: '0 .16em', color: showThumbnails ? primaryTextColor : undefined }}
                    role="button"
                    title={actionTitle(t('Show thumbnails'), 'toggleShowThumbnails')}
                    onClick={toggleShowThumbnails}
                  />

                  <FaKey
                    style={{ fontSize: '.95em', padding: '0 .16em', color: keyframesEnabled ? primaryTextColor : undefined }}
                    role="button"
                    title={actionTitle(t('Show keyframes'), 'toggleShowKeyframes')}
                    onClick={toggleShowKeyframes}
                  />
                </>
              )}
            </>
          )}
        </div>

        <div style={{ flexGrow: 1 }} />

        {!simpleMode && (
          <>
              <FaStepBackward
                size={16}
                style={{ flexShrink: 0 }}
                title={t('Open previous file')}
                role="button"
                onClick={openPreviousFile}
              />

            {renderJumpCutpointButton(-1)}

            <SegmentCutpointButton currentCutSeg={currentCutSeg} side="start" Icon={FaStepBackward} onClick={jumpCutStart} title={actionTitle(t('Jump to current segment\'s start time'), 'jumpCutStart')} style={{ marginRight: 5 }} />
          </>
        )}

        <SetCutpointButton currentCutSeg={currentCutSegOrDefault} side="start" onClick={setCutStart} title={actionTitle(t('Start current segment at current time'), 'setCutStart')} style={{ marginRight: 5 }} />

        {!simpleMode && <CutTimeInput disabled={!isFileOpened} darkMode={darkMode} currentCutSeg={currentCutSeg} startTimeOffset={startTimeOffset} seekAbs={seekAbs} cutTime={currentCutSeg?.start} setCutTime={setCutTime} isStart formatTimecode={formatTimecode} parseTimecode={parseTimecode} />}

        {keyframesEnabled && (
          <IoMdKey
            size={22}
            role="button"
            title={actionTitle(t('Seek previous keyframe'), 'seekBackwardsKeyframe')}
            style={{ flexShrink: 0, marginRight: 2, transform: mirrorTransform, ...keyframeStyle }}
            onClick={() => seekClosestKeyframe(-1)}
          />
        )}

        {!simpleMode && (
          <FaCaretLeft
            style={{ flexShrink: 0, marginLeft: -6, marginRight: -4 }}
            size={24}
            role="button"
            title={actionTitle(t('One frame back'), 'seekPreviousFrame')}
            onClick={() => shortStep(-1)}
          />
        )}

        <div data-testid="play-toggle" title={actionTitle(t('Play/pause'), 'togglePlayResetSpeed')} role="button" onClick={() => togglePlay()} style={{ ...playStyle, margin: '0 .08em 0 .16em', background: primaryColor }}>
          <PlayPause style={{ fontSize: '.9em' }} />
        </div>

        {!simpleMode && (
          <FaCaretRight
            style={{ flexShrink: 0, marginRight: -6, marginLeft: -4 }}
            size={24}
            role="button"
            title={actionTitle(t('One frame forward'), 'seekNextFrame')}
            onClick={() => shortStep(1)}
          />
        )}

        {keyframesEnabled && (
          <IoMdKey
            style={{ flexShrink: 0, marginLeft: 2, ...keyframeStyle }}
            size={22}
            role="button"
            title={actionTitle(t('Seek next keyframe'), 'seekForwardsKeyframe')}
            onClick={() => seekClosestKeyframe(1)}
          />
        )}

        {!simpleMode && <CutTimeInput disabled={!isFileOpened} darkMode={darkMode} currentCutSeg={currentCutSeg} startTimeOffset={startTimeOffset} seekAbs={seekAbs} cutTime={currentCutSeg?.end} setCutTime={setCutTime} formatTimecode={formatTimecode} parseTimecode={parseTimecode} />}

        <SetCutpointButton currentCutSeg={currentCutSeg} side="end" onClick={setCutEnd} title={actionTitle(t('End current segment at current time'), 'setCutEnd')} style={{ marginLeft: 5 }} />

        {!simpleMode && (
          <>
            <SegmentCutpointButton currentCutSeg={currentCutSeg} side="end" Icon={FaStepForward} onClick={jumpToEndAndPause} title={t('Jump to end of video and pause')} style={{ marginLeft: 5 }} />

            {renderJumpCutpointButton(1)}

            <FaStepForward
              size={16}
              style={{ flexShrink: 0 }}
              title={t('Open next file')}
              role="button"
              onClick={openNextFile}
            />
          </>
        )}

        <div style={{ flexGrow: 1 }} />

        <div style={{ flexBasis: leftRightWidth }} />
      </div>

      {codAssistControls}

      <div
        className="no-user-select"
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 .25em', gap: '.4em', height: '1.55em' }}
      >
        <InvertCutModeButton invertCutSegments={invertCutSegments} setInvertCutSegments={setInvertCutSegments} />

        <div style={{ display: 'flex', alignItems: 'center' }}>
          <SimpleModeButton />

          {simpleMode && (
            <div role="button" onClick={toggleSimpleMode} style={{ fontSize: '.8em', marginLeft: '.2em' }}>{t('Toggle advanced view')}</div>
          )}
        </div>

        <button
          type="button"
          title={t('Loop current video')}
          aria-pressed={loopCurrentVideo}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setLoopCurrentSegment(false);
            setLoopCurrentVideo((enabled) => !enabled);
          }}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            width: '1.8em',
            height: '1.8em',
            padding: 0,
            border: `1px solid ${loopCurrentVideo ? 'var(--gray-9)' : 'var(--gray-6)'}`,
            borderRadius: 4,
            background: loopCurrentVideo ? 'var(--gray-5)' : 'transparent',
            color: loopCurrentVideo ? primaryTextColor : 'var(--gray-9)',
            cursor: 'pointer',
          }}
        >
          <FaRedoAlt style={{ fontSize: '1.05em' }} />
        </button>

        <button
          type="button"
          title={t('Loop highlighted segment')}
          aria-pressed={playbackMode === 'loop-segment'}
          disabled={currentCutSeg?.end == null}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setLoopCurrentVideo(false);
            toggleLoopCurrentSegment();
          }}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            width: '1.8em',
            height: '1.8em',
            padding: 0,
            border: `1px solid ${playbackMode === 'loop-segment' ? 'var(--gray-9)' : 'var(--gray-6)'}`,
            borderRadius: 4,
            background: playbackMode === 'loop-segment' ? 'var(--gray-5)' : 'transparent',
            color: playbackMode === 'loop-segment' ? primaryTextColor : 'var(--gray-9)',
            cursor: currentCutSeg?.end == null ? 'not-allowed' : 'pointer',
            opacity: currentCutSeg?.end == null ? 0.45 : 1,
          }}
        >
          <MdRepeatOne style={{ fontSize: '1.25em' }} />
        </button>

        {isFileOpened && !simpleMode && (
          <>
            <div role="button" title={t('Zoom')} onClick={timelineToggleComfortZoom}>{Math.floor(zoom)}x</div>

            <Select style={{ width: '4.5em' }} value={zoomOptions.includes(zoom) ? zoom.toString() : ''} title={t('Zoom')} onChange={withBlur((e) => setZoom(() => parseInt(e.target.value, 10)))}>
              <option key="" value="" disabled>{t('Zoom')}</option>
              {zoomOptions.map((val) => (
                <option key={val} value={String(val)}>{t('Zoom')} {val}x</option>
              ))}
            </Select>

            <div
              data-testid="playback-speed"
              ref={playbackRateRef}
              role="button"
              title={t('Playback rate. Right-click for speed options')}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                openSpeedMenu(e.clientX, e.clientY);
              }}
              onClick={() => {
                const rect = playbackRateRef.current?.getBoundingClientRect();
                openSpeedMenu(rect?.left ?? 0, rect?.bottom ?? 0);
              }}
              style={{ color: 'var(--gray-11)', fontSize: '.7em', padding: '.15em .25em', borderRadius: '.3em', cursor: 'pointer' }}
            >
              {playbackRate.toFixed(2)}x
            </div>

            <div style={{ whiteSpace: 'nowrap' }}>
              <IoMdSpeedometer title={t('Change FPS')} style={{ fontSize: '1.3em', verticalAlign: 'middle' }} role="button" onClick={handleChangePlaybackRateClick} />

              {detectedFps != null && (
                <span title={t('Video FPS')} role="button" onClick={handleChangePlaybackRateClick} style={{ color: 'var(--gray-11)', fontSize: '.7em', marginLeft: '.3em' }}>{(detectedFps * outputPlaybackRate).toFixed(3)}</span>
              )}
            </div>
          </>
        )}

        {isFileOpened && !simpleMode && hasVideo && (
          <div onClick={increaseRotation} role="button" style={{ whiteSpace: 'nowrap' }}>
            <MdRotate90DegreesCcw
              style={{ fontSize: '1.3em', verticalAlign: 'middle', color: isRotationSet ? primaryTextColor : undefined }}
              title={actionTitle(`${t('Set output rotation. Current: ')} ${isRotationSet ? rotationStr : t('Don\'t modify')}`, 'increaseRotation')}
            />
            <span style={{ textAlign: 'right', display: 'inline-block', fontSize: '.8em', marginLeft: '.1em' }}>{isRotationSet && rotationStr}</span>
          </div>
        )}

        <div style={{ flexGrow: 1 }} />

        {!simpleMode && isFileOpened && (
          <FaTrashAlt
            title={actionTitle(t('Close file and clean up'), 'cleanupFilesDialog')}
            style={{ fontSize: '1em', color: dangerColor }}
            onClick={cleanupFilesDialog}
            role="button"
          />
        )}

        {hasVideo && (
          <div style={{ whiteSpace: 'nowrap' }}>
            <IoIosCamera
              role="button"
              style={{ fontSize: '1.9em', verticalAlign: 'middle' }}
              title={actionTitle(t('Capture frame'), 'captureSnapshot')}
              onClick={captureSnapshot}
            />

            {!simpleMode && <CaptureFormatButton style={{ width: '3.7em', textAlign: 'center', marginLeft: '.1em' }} />}
          </div>
        )}

        {isFileOpened && (
          <div role="button" onClick={toggleLoopSelectedSegments} title={actionTitle(t('Play selected segments in order'), 'toggleLoopSelectedSegments')} style={loopSelectedSegmentsButtonStyle}>
            <PlayPauseMode />
          </div>
        )}

        {(!simpleMode || !exportConfirmEnabled) && <ToggleExportConfirm style={{ marginLeft: '.4em' }} />}

        {isFileOpened && (
          <ExportButton segmentsToExport={segmentsToExport} areWeCutting={areWeCutting} onClick={withBlur(onExportPress)} />
        )}
      </div>

      {speedMenuPos != null && (
        <div
          style={{
            position: 'fixed',
            left: Math.max(8, Math.min(speedMenuPos.x, window.innerWidth - 230)),
            // Keep the speed menu raised above the bottom controls so lower items like 0.25x stay visible.
            top: Math.max(8, Math.min(speedMenuPos.y - 260, window.innerHeight - 430)),
            zIndex: 10000,
            minWidth: 210,
            maxHeight: 'calc(100vh - 16px)',
            overflowY: 'auto',
            padding: '.35em',
            borderRadius: '.45em',
            border: '1px solid var(--gray-7)',
            background: 'var(--gray-3)',
            color: 'var(--gray-12)',
            boxShadow: '0 .35em 1.2em rgba(0,0,0,.45)',
            fontSize: 13,
          }}
          onClick={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
        >
          <div style={{ opacity: 0.75, padding: '.35em .45em', fontSize: 11 }}>{t('Playback speed')}</div>
          {[0.25, 0.5, 1, 1.25, 1.5, 2, 4].map((rate) => (
            <div
              data-playback-rate={rate}
              key={rate}
              role="button"
              tabIndex={-1}
              style={{ padding: '.4em .5em', cursor: 'pointer', borderRadius: '.3em', background: Math.abs(playbackRate - rate) < 0.001 ? 'var(--gray-6)' : undefined }}
              onClick={() => {
                setPlaybackRate(rate);
                closeSpeedMenu();
              }}
            >
              {rate.toFixed(rate % 1 === 0 ? 0 : 2)}x
            </div>
          ))}
          <div style={{ height: 1, background: 'var(--gray-7)', margin: '.25em .35em' }} />
          <div style={{ opacity: 0.75, padding: '.35em .45em', fontSize: 11 }}>
            {t('Small hotkey step')}: {smallPlaybackRateStep.toFixed(2)}x
          </div>
          {[0.05, 0.1, 0.2, 0.25, 0.5].map((step) => (
            <div
              key={step}
              role="button"
              tabIndex={-1}
              style={{ padding: '.4em .5em', cursor: 'pointer', borderRadius: '.3em', background: Math.abs(smallPlaybackRateStep - step) < 0.001 ? 'var(--gray-6)' : undefined }}
              onClick={() => {
                setSmallPlaybackRateStep(step);
                closeSpeedMenu();
              }}
            >
              ±{step.toFixed(2)}x per press
            </div>
          ))}
          <div role="button" tabIndex={-1} style={{ padding: '.4em .5em', cursor: 'pointer', borderRadius: '.3em' }} onClick={promptSmallPlaybackRateStep}>
            {t('Custom step')}...
          </div>
        </div>
      )}
    </>
  );
}

export default memo(BottomBar);
