import type { CSSProperties, ReactEventHandler, FocusEventHandler, DragEventHandler, PointerEventHandler } from 'react';
import { memo, useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { FaRegTimesCircle } from 'react-icons/fa';
import PreparedVideo from './components/PreparedVideo';
import { MdRotate90DegreesCcw } from 'react-icons/md';
import { AnimatePresence, MotionConfig } from 'motion/react';
import i18n from 'i18next';
import { useTranslation } from 'react-i18next';
import { produce } from 'immer';
import screenfull from 'screenfull';
import type { IpcRendererEvent } from 'electron';
import { IoMdMenu } from 'react-icons/io';
import { PlaybackBuffers, getBufferTargets, type BufferedPlayer } from './util/playbackBuffers';
import type { Worker as TesseractWorker } from 'tesseract.js';

import fromPairs from 'lodash/fromPairs';
import sum from 'lodash/sum';
import invariant from 'tiny-invariant';
import type { SweetAlertOptions } from 'sweetalert2';
import pMap from 'p-map';
import { Theme } from '@radix-ui/themes';

import useTimelineScroll from './hooks/useTimelineScroll';
import useUserSettingsRoot from './hooks/useUserSettingsRoot';
import useFfmpegOperations, { maybeMkDeepOutDir, OutputDirectoryUnavailableError, OutputNotWritableError } from './hooks/useFfmpegOperations';
import useKeyframes from './hooks/useKeyframes';
import useWaveform from './hooks/useWaveform';
import useKeyboard from './hooks/useKeyboard';
import useFileFormatState from './hooks/useFileFormatState';
import useFrameCapture from './hooks/useFrameCapture';
import useSegments from './hooks/useSegments';
import useDirectoryAccess from './hooks/useDirectoryAccess';

import type { UserSettingsContextType, AppContextType, SegColorsContextType } from './contexts';
import { UserSettingsContext, SegColorsContext, AppContext } from './contexts';

import NoFileLoaded from './NoFileLoaded';
import MediaSourcePlayer from './MediaSourcePlayer';
import TopMenu from './TopMenu';
import LastCommands from './LastCommands';
import StreamsSelector from './StreamsSelector';
import SegmentList from './SegmentList';
import Settings from './components/Settings';
import Timeline from './Timeline';
import BottomBar from './BottomBar';
import ExportConfirm from './components/ExportConfirm';
import ValueTuners from './components/ValueTuners';
import VolumeControl from './components/VolumeControl';
import PlaybackStreamSelector from './components/PlaybackStreamSelector';
import BatchFilesList from './components/BatchFilesList';
import ConcatDialog from './components/ConcatDialog';
import KeyboardShortcuts from './components/KeyboardShortcuts';
import Working from './components/Working';
import OutputFormatSelect from './components/OutputFormatSelect';
import * as Dialog from './components/Dialog';

import { loadMifiLink, runStartupCheck } from './mifi';
import { darkModeTransition } from './colors';
import { getSegColor } from './util/colors';
import type {
  FileFfprobeMeta } from './ffmpeg';
import {
  isCuttingStart, isCuttingEnd,
  readFileFfprobeMeta, getDefaultOutFormat,
  setCustomFfPath as ffmpegSetCustomFfPath,
  isIphoneHevc, isProblematicAvc1, tryMapChaptersToEdl,
  getTimecodeFromStreams, createChaptersFromSegments,
  RefuseOverwriteError, extractSubtitleTrackToSegments,
  mapRecommendedDefaultFormat,
  getFfCommandLine,
  runFfmpeg,
  getStreamFps,
} from './ffmpeg';
import { shouldCopyStreamByDefault, getAudioStreams, getRealVideoStreams, isAudioDefinitelyNotSupported, willPlayerProperlyHandleVideo, doesPlayerSupportHevcPlayback, getSubtitleStreams, enableVideoTrack, enableAudioTrack, canHtml5PlayerPlayStreams, isMatroska } from './util/streams';
import { needsHvc1Tag } from './util/metadata';
import { exportEdlFile, readEdlFile, loadLlcProject, askForEdlImport } from './edlStore';
import { formatYouTube, getFrameCountRaw, formatTsvHuman } from './edlFormats';
import {
  getOutPath, getOutDir,
  isStoreBuild, dragPreventer,
  havePermissionToReadFile, resolvePathIfNeeded, getPathReadAccessError, findExistingHtml5FriendlyFile,
  isOutOfSpaceError, readFileSize, readFileSizes, checkFileSizes, setDocumentTitle, readVideoTs, readDirRecursively, getImportProjectType,
  calcShouldShowWaveform, calcShouldShowKeyframes, mediaSourceQualities, isExecaError, getStdioString,
  isMuxNotSupported,
  getDownloadMediaOutPath,
  isAbortedError,
  shootConfetti,
  isMasBuild,
  readFileStats,
  appendDiagnosticLog,
  createPlaybackStream,
  releasePlaybackStream, readCodMarkerData, saveCodMarkerData,
  transferTimestamps,
  getOutFileExtension,
  getSuffixedOutPath,
  calculateTimelinePercent,
  getFileDir,
} from './util';
import getSwal, { errorToast, showPlaybackFailedMessage } from './swal';
import { adjustRate, adjustRateLinear } from './util/rate-calculator';
import { askExtractFramesAsImages } from './dialogs/extractFrames';
import type { CleanupChoicesType, OpenFileResponse } from './dialogs';
import { askForOutDir, askForImportChapters, askForFileOpenAction, showDiskFull, showExportFailedDialog, showConcatFailedDialog, openYouTubeChaptersDialog, showRefuseToOverwrite, showOpenDialog, showMuxNotSupported, promptDownloadMediaUrl, showOutputNotWritable, deleteFiles, mustDisallowVob, toastError } from './dialogs';
import { openSendReportDialog } from './reporting';
import { sortSegments, convertSegmentsToChaptersWithGaps, hasAnySegmentOverlap, isDurationValid, getPlaybackAction, getSegmentTags, filterNonMarkers, isInitialSegment } from './segments';
import type { GenerateMergedOutFileNamesParams, GeneratedOutFileNames } from './util/outputNameTemplate';
import { generateCutFileNames as generateCutFileNamesRaw, generateCutMergedFileNames as generateCutMergedFileNamesRaw, generateMergedFileNames as generateMergedFileNamesRaw, defaultCutFileTemplate, defaultCutMergedFileTemplate, defaultMergedFileTemplate } from './util/outputNameTemplate';
import { rightBarWidth, leftBarWidth, ffmpegExtractWindow, zoomMax } from './util/constants';
import BigWaveform from './components/BigWaveform';

import type { BatchFile, Chapter, EdlExportType, EdlFileType, EdlImportType, FfmpegCommandLog, FilesMeta, FileStats, FolderPlaylistSortMode, OverlayCleanupRegion, OverlayCleanupSettings, ParamsByFile, PlaybackMode, SegmentBase, SegmentColorIndex, SegmentTags, StateSegment, TunerType } from './types';
import { goToTimecodeDirectArgsSchema } from './types';
import type { CaptureFormat, KeyboardAction, ApiActionRequest } from '../../common/types.js';
import { openFilesActionArgsSchema } from '../../common/types.js';
import type { FFprobeChapter, FFprobeStream } from '../../common/ffprobe.js';
import { parseFfprobeDuration } from '../../common/util.js';

import useLoading from './hooks/useLoading';
import useVideo from './hooks/useVideo';
import useTimecode from './hooks/useTimecode';
import useSegmentsAutoSave from './hooks/useSegmentsAutoSave';
import useThumbnails from './hooks/useThumbnails';
import useSubtitles from './hooks/useSubtitles';
import useStreamsMeta from './hooks/useStreamsMeta';
import { bottomStyle, videoStyle } from './styles';
import styles from './App.module.css';
import { DirectoryAccessDeclinedError, UserFacingError } from '../errors';
import SwalContainer from './components/SwalContainer';
import ErrorDialog from './components/ErrorDialog';
import useErrorHandling from './hooks/useErrorHandling';
import GenericDialog, { useDialog } from './components/GenericDialog';
import useHtml5ify from './hooks/useHtml5ify';
import WhatsNew from './components/WhatsNew';
import mainApi from './mainApi.js';
import { findAdjacentPlaylistFile } from './util/playlist';
import { getPreviewContentRect } from './util/previewFit';
import type { AppEvent } from '../../main/index.js';
import { parse as parsePath, join as pathJoin, basename, dirname, extname } from './util/path';

const electron = window.require('electron');
const { ipcRenderer, webUtils } = electron;
const electronRemote = window.require('@electron/remote');
const { lstat, readdir, mkdir, writeFile, copyFile, rm, rename: renameFsPath } = window.require('node:fs/promises');
const { watch: watchFs }: typeof import('fs') = window.require('node:fs');
const { execFile }: typeof import('child_process') = window.require('node:child_process');

const { hasDisabledNetworking, pathToFileURL, lossyMode, configStore } = window.require('@electron/remote').require('./index.js');


let hevcPlaybackSupportedPromise: ReturnType<typeof doesPlayerSupportHevcPlayback> | undefined;
function getHevcPlaybackSupport() {
  hevcPlaybackSupportedPromise ??= doesPlayerSupportHevcPlayback().catch((err) => {
    console.error(err);
    return false;
  });
  return hevcPlaybackSupportedPromise;
}

const defaultDetectedFps = 60;
const codAssistDebugDirName = 'cod-assist-debug';
const codOcrRegions: CodOcrRegionName[] = ['title', 'deathCard', 'respawn', 'killfeed'];
const folderPlaylistWatchDebounceMs = 450;
const folderPlaylistWatcherFallbackIntervalMs = 30000;
const folderPlaylistPrefetchDelayMs = 250;
const videoFileRegex = /\.(mp4|m4v|mov|mkv|webm|avi|wmv|flv|ts|mts|m2ts|mpg|mpeg|3gp|ogv)$/i;

const compareNames = (a: BatchFile, b: BatchFile) => a.name.localeCompare(b.name, 'en-US', { numeric: true });

const compareOptionalNumber = (a: number | undefined, b: number | undefined, fallback: number) => {
  if (a == null && b == null) return fallback;
  if (a == null) return 1;
  if (b == null) return -1;
  return a - b || fallback;
};

const sortFolderPlaylistFiles = (files: BatchFile[], sortMode: FolderPlaylistSortMode, explorerPaths: string[] = []) => {
  const nameSorted = [...files].sort(compareNames);
  const explorerOrder = new Map(explorerPaths.map((path, index) => [path.toLocaleLowerCase(), index]));

  return nameSorted.sort((a, b) => {
    if (sortMode === 'explorer') {
      const aExplorerIndex = explorerOrder.get(a.path.toLocaleLowerCase());
      const bExplorerIndex = explorerOrder.get(b.path.toLocaleLowerCase());
      if (aExplorerIndex != null && bExplorerIndex != null) return aExplorerIndex - bExplorerIndex;
      if (aExplorerIndex != null) return -1;
      if (bExplorerIndex != null) return 1;
      return compareNames(a, b);
    }

    if (sortMode === 'name-desc') return -compareNames(a, b);
    if (sortMode === 'mtime-desc') return -compareOptionalNumber(a.mtime, b.mtime, compareNames(a, b));
    if (sortMode === 'mtime-asc') return compareOptionalNumber(a.mtime, b.mtime, compareNames(a, b));
    if (sortMode === 'birthtime-desc') return -compareOptionalNumber(a.birthtime, b.birthtime, compareNames(a, b));
    if (sortMode === 'birthtime-asc') return compareOptionalNumber(a.birthtime, b.birthtime, compareNames(a, b));
    if (sortMode === 'size-desc') return -compareOptionalNumber(a.size, b.size, compareNames(a, b));
    if (sortMode === 'size-asc') return compareOptionalNumber(a.size, b.size, compareNames(a, b));

    return compareNames(a, b);
  });
};

const areFolderPlaylistFilesEqual = (a: BatchFile[], b: BatchFile[]) => (
  a.length === b.length
  && a.every((file, index) => {
    const other = b[index];
    return other != null
      && file.path === other.path
      && file.name === other.name
      && file.missing === other.missing
      && file.size === other.size
      && file.mtime === other.mtime
      && file.ctime === other.ctime
      && file.birthtime === other.birthtime;
  })
);

const isEnoentError = (err: unknown) => err instanceof Error && 'code' in err && (err as NodeJS.ErrnoException).code === 'ENOENT';

const findExistingSiblingPath = async (targetPath: string) => {
  const parentDir = dirname(targetPath);
  const targetName = basename(targetPath);

  const siblingNames = await readdir(parentDir);
  const exactMatch = siblingNames.find((name) => name === targetName);
  const caseInsensitiveMatch = siblingNames.find((name) => name.toLocaleLowerCase() === targetName.toLocaleLowerCase());
  const match = exactMatch ?? caseInsensitiveMatch;

  return match != null ? pathJoin(parentDir, match) : undefined;
};

const lstatOpenPath = async (targetPath: string) => {
  try {
    return { path: targetPath, stat: await lstat(targetPath) };
  } catch (err) {
    if (!isEnoentError(err)) throw err;

    const siblingPath = await findExistingSiblingPath(targetPath);
    if (siblingPath == null || siblingPath === targetPath) throw err;

    return { path: siblingPath, stat: await lstat(siblingPath) };
  }
};

const readExplorerFolderOrder = (dir: string) => new Promise<string[]>((resolve) => {
  if (process.platform !== 'win32') {
    resolve([]);
    return;
  }

  const script = `
$target = [System.IO.Path]::GetFullPath($args[0]).TrimEnd('\\')
$shell = New-Object -ComObject Shell.Application
$paths = @()
foreach ($window in @($shell.Windows())) {
  try {
    $folderPath = [System.IO.Path]::GetFullPath($window.Document.Folder.Self.Path).TrimEnd('\\')
    if ($folderPath -ieq $target) {
      foreach ($item in @($window.Document.Folder.Items())) {
        if (-not $item.IsFolder) { $paths += [string]$item.Path }
      }
      break
    }
  } catch {}
}
$paths | ConvertTo-Json -Compress
`;

  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script, dir], { windowsHide: true, timeout: 2000 }, (err, stdout) => {
    if (err != null || !stdout.trim()) {
      resolve([]);
      return;
    }

    try {
      const parsed = JSON.parse(stdout);
      resolve(Array.isArray(parsed) ? parsed.filter((path): path is string => typeof path === 'string') : (typeof parsed === 'string' ? [parsed] : []));
    } catch {
      resolve([]);
    }
  });
});

interface OverlayCleanupSelectionDraft {
  startX: number,
  startY: number,
  endX: number,
  endY: number,
}

interface PreparedPlaybackSource {
  bufferEntry?: BufferedPlayer,
  video?: HTMLVideoElement,
  sourcePath: string,
  uri: string,
  path?: string,
  streamToken?: string,
}

const toPreparedPlaybackSource = ({ sourcePath, uri, path, streamToken }: PreparedPlaybackSource): PreparedPlaybackSource => ({
  sourcePath,
  uri,
  ...(path != null ? { path } : {}),
  ...(streamToken != null ? { streamToken } : {}),
});

async function getPathAvailability(paths: string[]) {
  const uniquePaths = [...new Set(paths)];
  const entries = await Promise.all(uniquePaths.map(async (path) => {
    try {
      return [path, await mainApi.pathExists(path)] as const;
    } catch (err) {
      console.error('Failed to check file availability', path, err);
      return [path, false] as const;
    }
  }));

  return new Map(entries);
}

function getDefaultDetectedFps() {
  return defaultDetectedFps;
}

function extractJpegsFromBuffer(buffer: Uint8Array) {
  const images: Uint8Array[] = [];
  let start = -1;

  for (let i = 0; i < buffer.length - 1; i += 1) {
    if (buffer[i] === 0xff && buffer[i + 1] === 0xd8) start = i;
    else if (start !== -1 && buffer[i] === 0xff && buffer[i + 1] === 0xd9) {
      images.push(buffer.slice(start, i + 2));
      start = -1;
      i += 1;
    }
  }

  return images;
}

function analyzeCodAudioCues(buffer: Uint8Array, sampleInterval: number, frameCount: number) {
  const samplesPerSecond = 8000;
  const samplesPerFrame = samplesPerSecond * sampleInterval;
  const rmsByFrame: number[] = [];

  for (let frameIndex = 0; frameIndex < frameCount; frameIndex += 1) {
    const startSample = frameIndex * samplesPerFrame;
    const endSample = Math.min(startSample + samplesPerFrame, Math.floor(buffer.length / 2));
    let sumSquares = 0;
    let count = 0;

    for (let sampleIndex = startSample; sampleIndex < endSample; sampleIndex += 1) {
      const byteOffset = sampleIndex * 2;
      const sample = (buffer[byteOffset] ?? 0) | ((buffer[byteOffset + 1] ?? 0) << 8);
      const signedSample = sample >= 0x8000 ? sample - 0x10000 : sample;
      const normalized = signedSample / 32768;
      sumSquares += normalized * normalized;
      count += 1;
    }

    rmsByFrame.push(count > 0 ? Math.sqrt(sumSquares / count) : 0);
  }

  return rmsByFrame.map((rms, index) => {
    const previous = rmsByFrame[index - 1] ?? rms;
    const next = rmsByFrame[index + 1] ?? rms;
    const suddenDrop = previous > 0.08 && rms < previous * 0.55;
    const impactThenDrop = rms > 0.12 && next < rms * 0.65;
    return (suddenDrop ? 0.14 : 0) + (impactThenDrop ? 0.12 : 0);
  });
}

type CodFrameCues = {
  time: number,
  damageScore: number,
  text: string,
  confidence: number,
  regions: CodOcrRegionResult[],
  hasDeathCardText: boolean,
  hasNormalKillcamText: boolean,
  hasRespawnText: boolean,
  hasGameWinningKillcamText: boolean,
  hasKillfeedDeathText: boolean,
  hasSuicideText: boolean,
};

type CodOcrRegionName = 'title' | 'deathCard' | 'respawn' | 'killfeed';

type CodOcrRegionResult = {
  name: CodOcrRegionName,
  text: string,
  confidence: number,
};

type CodAssistDebugReport = {
  version: 1,
  createdAt: string,
  filePath: string,
  duration: number,
  sampleInterval: number,
  markers: {
    deaths: number[],
    finalKillcams: number[],
  },
  cueFrames: {
    time: number,
    damageScore: number,
    audioScore: number,
    confidence: number,
    labels: string[],
    text: string,
    regions: CodOcrRegionResult[],
  }[],
};

type CodDeathScanJob = {
  filePath: string,
  fileDuration: number,
  hasAudio: boolean,
  fileName: string,
};

function normalizeCodOcrText(text: string) {
  return text
    .toUpperCase()
    .replaceAll('|', 'I')
    .replaceAll('0', 'O')
    .replaceAll('1', 'I')
    .replaceAll(/[^A-Z0-9\s]/g, ' ')
    .replaceAll(/\s+/g, ' ')
    .trim();
}

function textIncludesLoose(text: string, pattern: RegExp) {
  return pattern.test(text.replaceAll(/\s+/g, ' '));
}

function createCodOcrRegionCanvas(bitmap: ImageBitmap, region: CodOcrRegionName) {
  const cropByRegion: Record<CodOcrRegionName, { x: number, y: number, width: number, height: number }> = {
    title: { x: 0.12, y: 0.00, width: 0.76, height: 0.24 },
    deathCard: { x: 0.14, y: 0.34, width: 0.72, height: 0.28 },
    respawn: { x: 0.12, y: 0.62, width: 0.76, height: 0.34 },
    killfeed: { x: 0.00, y: 0.12, width: 0.54, height: 0.62 },
  };
  const crop = cropByRegion[region];
  const sourceX = Math.round(bitmap.width * crop.x);
  const sourceY = Math.round(bitmap.height * crop.y);
  const sourceWidth = Math.round(bitmap.width * crop.width);
  const sourceHeight = Math.round(bitmap.height * crop.height);
  const scale = 2;
  const outputWidth = 760;
  const outputHeight = Math.max(120, Math.round((sourceHeight / sourceWidth) * outputWidth));
  const canvas = document.createElement('canvas');
  canvas.width = outputWidth * scale;
  canvas.height = outputHeight * scale;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (context == null) return undefined;

  context.fillStyle = 'black';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingEnabled = true;
  context.drawImage(bitmap, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, canvas.width, canvas.height);

  const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = imageData;
  for (let i = 0; i < data.length; i += 4) {
    const brightness = (data[i]! + data[i + 1]! + data[i + 2]!) / 3;
    const value = brightness > 118 ? 255 : 0;
    data[i] = value;
    data[i + 1] = value;
    data[i + 2] = value;
  }
  context.putImageData(imageData, 0, 0);

  return canvas;
}

async function recognizeCodOcrRegion(bitmap: ImageBitmap, region: CodOcrRegionName, ocrWorker: TesseractWorker): Promise<CodOcrRegionResult> {
  const canvas = createCodOcrRegionCanvas(bitmap, region);
  if (canvas == null) return { name: region, text: '', confidence: 0 };

  const result = await ocrWorker.recognize(canvas);
  return {
    name: region,
    text: normalizeCodOcrText(result.data.text),
    confidence: Math.max(0, result.data.confidence ?? 0),
  };
}

function getCodCueLabels(cue: CodFrameCues, audioScore = 0) {
  return [
    cue.damageScore >= 0.20 ? 'damage' : undefined,
    cue.hasDeathCardText ? 'death-card' : undefined,
    cue.hasRespawnText ? 'respawn' : undefined,
    cue.hasNormalKillcamText ? 'normal-killcam' : undefined,
    cue.hasGameWinningKillcamText ? 'final-killcam' : undefined,
    cue.hasKillfeedDeathText ? 'killfeed-death' : undefined,
    cue.hasSuicideText ? 'suicide' : undefined,
    audioScore > 0 ? 'audio-drop' : undefined,
  ].filter((label): label is string => label != null);
}

function buildCodAssistDebugReport({
  filePath, fileDuration, sampleInterval, cues, audioCues, deathMarkers, finalKillcamMarkers,
}: {
  filePath: string,
  fileDuration: number,
  sampleInterval: number,
  cues: CodFrameCues[],
  audioCues: number[],
  deathMarkers: number[],
  finalKillcamMarkers: number[],
}): CodAssistDebugReport {
  return {
    version: 1,
    createdAt: new Date().toISOString(),
    filePath,
    duration: fileDuration,
    sampleInterval,
    markers: {
      deaths: deathMarkers,
      finalKillcams: finalKillcamMarkers,
    },
    cueFrames: cues
      .map((cue, index) => {
        const audioScore = audioCues[index] ?? 0;
        return {
          time: cue.time,
          damageScore: Number(cue.damageScore.toFixed(4)),
          audioScore: Number(audioScore.toFixed(4)),
          confidence: Number(cue.confidence.toFixed(1)),
          labels: getCodCueLabels(cue, audioScore),
          text: cue.text,
          regions: cue.regions.filter((region) => region.text.length > 0),
        };
      })
      .filter((frame) => frame.labels.length > 0 || frame.text.length > 0 || frame.damageScore >= 0.12)
      .slice(0, 800),
  };
}

function getSafeCodAssistReportName(path: string) {
  return `${basename(path).replaceAll(/[<>:"/\\|?*\x00-\x1F]/g, '_')}.${new Date().toISOString().replaceAll(/[:.]/g, '-')}.json`;
}

async function saveCodAssistDebugReport(path: string, report: CodAssistDebugReport) {
  const debugDir = pathJoin(dirname(path), codAssistDebugDirName);
  await mkdir(debugDir, { recursive: true });
  const reportPath = pathJoin(debugDir, getSafeCodAssistReportName(path));
  await writeFile(reportPath, JSON.stringify(report, null, 2), 'utf8');
  return reportPath;
}

async function analyzeCodDeathFrame(jpeg: Uint8Array, time: number, ocrWorker: TesseractWorker): Promise<CodFrameCues> {
  const bitmap = await createImageBitmap(new Blob([new Uint8Array(jpeg)], { type: 'image/jpeg' }));
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (context == null) return { time, damageScore: 0, text: '', confidence: 0, regions: [], hasDeathCardText: false, hasNormalKillcamText: false, hasRespawnText: false, hasGameWinningKillcamText: false, hasKillfeedDeathText: false, hasSuicideText: false };

  context.drawImage(bitmap, 0, 0);

  const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
  let sampled = 0;
  let redPixels = 0;
  let edgeSampled = 0;
  let edgeRedPixels = 0;

  for (let y = 0; y < height; y += 4) {
    for (let x = 0; x < width; x += 4) {
      const offset = (y * width + x) * 4;
      const r = data[offset]!;
      const g = data[offset + 1]!;
      const b = data[offset + 2]!;
      const isRed = r > 80 && r > g * 1.45 && r > b * 1.25;
      const isEdge = x < width * 0.22 || x > width * 0.78 || y < height * 0.18 || y > height * 0.82;

      sampled += 1;
      if (isRed) redPixels += 1;
      if (isEdge) {
        edgeSampled += 1;
        if (isRed) edgeRedPixels += 1;
      }
    }
  }

  const damageScore = sampled > 0 && edgeSampled > 0 ? (edgeRedPixels / edgeSampled) * 1.8 + (redPixels / sampled) * 1.2 : 0;
  const regions: CodOcrRegionResult[] = [];
  for (const region of codOcrRegions) {
    // eslint-disable-next-line no-await-in-loop
    regions.push(await recognizeCodOcrRegion(bitmap, region, ocrWorker));
  }
  bitmap.close();

  const text = regions.map((region) => region.text).filter(Boolean).join(' ');
  const confidenceRegions = regions.filter((region) => region.text.length > 0);
  const confidence = confidenceRegions.length > 0 ? sum(confidenceRegions.map((region) => region.confidence)) / confidenceRegions.length : 0;
  const titleText = regions.find((region) => region.name === 'title')?.text ?? '';
  const deathCardText = regions.find((region) => region.name === 'deathCard')?.text ?? '';
  const respawnText = regions.find((region) => region.name === 'respawn')?.text ?? '';
  const killfeedText = regions.find((region) => region.name === 'killfeed')?.text ?? '';

  const hasGameWinningKillcamText = textIncludesLoose(titleText, /\b(GAME|ROUND|FINAL)\s*(WINNING\s*)?KILL\s*CAM\b/) || textIncludesLoose(titleText, /\b(GAME|ROUND|FINAL)\s*WINNING\s*KILLCAM\b/);
  const hasNormalKillcamText = !hasGameWinningKillcamText && (textIncludesLoose(titleText, /\bKILL\s*CAM\b/) || titleText.includes('KILLCAM'));
  const hasDeathCardText = textIncludesLoose(deathCardText, /\bKILLED\s*BY\b/) || textIncludesLoose(text, /\bYOU\s*WERE\s*KILLED\b/);
  const hasRespawnText = textIncludesLoose(respawnText, /\bRESPAWN\b/) || textIncludesLoose(respawnText, /\bCOPYCAT\b/) || textIncludesLoose(respawnText, /\bPRESS\b/);
  const hasSuicideText = textIncludesLoose(text, /\bSUICIDE\b/) || textIncludesLoose(text, /\bKILLED\s*YOURSELF\b/) || textIncludesLoose(text, /\bSELF\s*KILL\b/);
  const hasKillfeedDeathText = hasSuicideText || textIncludesLoose(killfeedText, /\b(KILLED|DIED|DEATH|FELL|CRUSHED|EXPLODED)\b/);

  return { time, damageScore, text, confidence, regions, hasDeathCardText, hasNormalKillcamText, hasRespawnText, hasGameWinningKillcamText, hasKillfeedDeathText, hasSuicideText };
}

function findCodDeathMarkersFromCues(cues: CodFrameCues[], audioCues: number[]) {
  const deathCandidates: { time: number, score: number }[] = [];
  const finalKillcamCandidates: { time: number, score: number }[] = [];
  const skippedKillcamCommitDelay = 1.25;
  let lastDamageTime: number | undefined;
  let pendingDeathTime: number | undefined;
  let pendingScore = 0;

  function commitPendingDeath(scoreBoost = 0) {
    if (pendingDeathTime == null) return;
    deathCandidates.push({ time: pendingDeathTime, score: pendingScore + scoreBoost });
    pendingDeathTime = undefined;
    pendingScore = 0;
    lastDamageTime = undefined;
  }

  cues.forEach((cue, index) => {
    const audioScore = audioCues[index] ?? 0;
    const hasDamageCue = cue.damageScore >= 0.20;
    const hasRecentDamage = lastDamageTime != null && cue.time - lastDamageTime <= 7;
    const hasStrongDeathCue = cue.hasDeathCardText || cue.hasSuicideText;
    const hasRespawnDeathCue = cue.hasRespawnText && (hasRecentDamage || cue.hasKillfeedDeathText || audioScore > 0);
    const hasKillfeedDeathCue = cue.hasKillfeedDeathText && (cue.hasSuicideText || cue.hasRespawnText || cue.hasDeathCardText || hasRecentDamage);
    const hasNormalKillcamCue = cue.hasNormalKillcamText;
    const hasGameWinningKillcamCue = cue.hasGameWinningKillcamText;

    if (hasDamageCue || cue.hasSuicideText) lastDamageTime = cue.time;

    if (hasStrongDeathCue || hasRespawnDeathCue || hasKillfeedDeathCue) {
      pendingDeathTime ??= cue.time;
      pendingScore = Math.max(
        pendingScore,
        1
          + audioScore
          + (hasRecentDamage ? 0.20 : 0)
          + (cue.hasDeathCardText ? 0.25 : 0)
          + (cue.hasRespawnText ? 0.15 : 0)
          + (cue.hasSuicideText ? 0.35 : 0)
          + (hasKillfeedDeathCue ? 0.15 : 0),
      );
    }

    if (hasNormalKillcamCue && pendingDeathTime != null && cue.time - pendingDeathTime <= 5) {
      pendingScore = Math.max(pendingScore, 1.1);
      commitPendingDeath(0.20);
    } else if (pendingDeathTime != null && cue.time - pendingDeathTime > skippedKillcamCommitDelay && pendingScore >= 1) {
      commitPendingDeath();
    }

    if (hasGameWinningKillcamCue && pendingDeathTime == null && (lastDamageTime == null || cue.time - lastDamageTime > 7)) {
      finalKillcamCandidates.push({ time: cue.time, score: 1.2 });
    }

    if (lastDamageTime != null && cue.time - lastDamageTime > 7) lastDamageTime = undefined;
  });

  if (pendingDeathTime != null && pendingScore >= 1) commitPendingDeath();

  const deathMarkers = clusterCodDeathCandidates(deathCandidates, 0.5);
  const finalKillcamMarkers = clusterCodDeathCandidates(finalKillcamCandidates, 0.5)
    .filter((time) => !deathMarkers.some((deathTime) => Math.abs(time - deathTime) <= 8));

  return { deathMarkers, finalKillcamMarkers };
}

function clusterCodDeathCandidates(candidates: { time: number, score: number }[], sampleInterval: number) {
  const clusters: { time: number, score: number }[][] = [];
  const maxGap = Math.max(6, sampleInterval * 2.5);

  candidates.forEach((candidate) => {
    const lastCluster = clusters[clusters.length - 1];
    const lastCandidate = lastCluster?.[lastCluster.length - 1];
    if (lastCluster == null || lastCandidate == null || candidate.time - lastCandidate.time > maxGap) {
      clusters.push([candidate]);
    } else {
      lastCluster.push(candidate);
    }
  });

  return clusters
    .map((cluster) => {
      const best = cluster.reduce((bestCandidate, candidate) => (candidate.score > bestCandidate.score ? candidate : bestCandidate), cluster[0]!);
      return best.time;
    })
    .filter((time, index, times) => index === 0 || time - times[index - 1]! >= 8);
}

function shouldUseEncodedPreviewForHevc(stream: FFprobeStream | undefined) {
  if (stream?.codec_type !== 'video' || stream.codec_name !== 'hevc') return false;

  const width = stream.width ?? 0;
  const height = stream.height ?? 0;
  const pixels = width * height;
  const fps = getStreamFps(stream) ?? 0;
  const bitRate = Number(stream.bit_rate);
  const level = stream.level ?? 0;
  const isHvc1 = stream.codec_tag_string === 'hvc1';

  return isHvc1 && (
    pixels >= 2560 * 1440
    || fps >= 50
    || level >= 150
    || (Number.isFinite(bitRate) && bitRate >= 35000000)
  );
}

function emitEvent(appEvent: AppEvent) {
  ipcRenderer.send('appEvent', appEvent satisfies AppEvent);
}

function App() {
  const { t } = useTranslation();

  // Per project state
  const [ffmpegCommandLog, setFfmpegCommandLog] = useState<FfmpegCommandLog>([]);
  const [rotation, setRotation] = useState(360);
  const [progress, setProgress] = useState<number>();
  const [startTimeOffset, setStartTimeOffset] = useState(0);
  const [filePath, setFilePath] = useState<string>();
  const [fileDuration, setFileDuration] = useState<number>();
  const [externalFilesMeta, setExternalFilesMeta] = useState<FilesMeta>({});
  const [paramsByFile, setParamsByFile] = useState<ParamsByFile>(new Map());
  const [detectedFps, setDetectedFpsState] = useState<number>(() => getDefaultDetectedFps());
  const setDetectedFps = useCallback((fps: number = defaultDetectedFps) => {
    setDetectedFpsState(Number.isFinite(fps) && fps > 0 ? fps : defaultDetectedFps);
  }, []);
  const [mainFileMeta, setMainFileMeta] = useState<{ ffprobeMeta: FileFfprobeMeta, stats: FileStats }>();
  const [streamsSelectorShown, setStreamsSelectorShown] = useState(false);
  const [concatDialogOpen, setConcatDialogOpen] = useState(false);
  const [zoomUnrounded, setZoom] = useState(1);
  const [shortestFlag, setShortestFlag] = useState(false);
  const [zoomWindowStartTime, setZoomWindowStartTime] = useState(0);
  const [activeVideoStreamIndex, setActiveVideoStreamIndex] = useState<number>();
  const [activeAudioStreamIndexes, setActiveAudioStreamIndexes] = useState<Set<number>>(new Set());
  const [activeSubtitleStreamIndex, setActiveSubtitleStreamIndex] = useState<number>();
  const [hideCompatPlayer, setHideCompatPlayer] = useState(false);
  const [exportConfirmOpen, setExportConfirmOpen] = useState(false);
  const [cacheBuster, setCacheBuster] = useState(0);
  const [currentFileExportCount, setCurrentFileExportCount] = useState(0);
  const [codDeathMarkers, setCodDeathMarkers] = useState<number[]>([]);
  const [codFinalKillcamMarkers, setCodFinalKillcamMarkers] = useState<number[]>([]);
  const [codDeathMarkersVisible, setCodDeathMarkersVisible] = useState(true);
  const [codDeathMarkerFilePath, setCodDeathMarkerFilePath] = useState<string>();
  const [codDeathMarkerRemoveMode, setCodDeathMarkerRemoveMode] = useState(false);
  const [codDeathScanRunning, setCodDeathScanRunning] = useState(false);
  const [codDeathScanStatus, setCodDeathScanStatus] = useState<string>();
  const [codDeathScanActiveFilePath, setCodDeathScanActiveFilePath] = useState<string>();
  const [codDeathScanQueue, setCodDeathScanQueue] = useState<CodDeathScanJob[]>([]);

  const { fileFormat, setFileFormat, detectedFileFormat, setDetectedFileFormat, isCustomFormatSelected } = useFileFormatState();

  // State per application launch
  const [ffmpegInfo, setFfmpegInfo] = useState<Awaited<ReturnType<typeof runStartupCheck>>>();
  const [lastOpenedPathRef] = useState(() => ({ current: configStore.get('lastOpenedMediaFilePath') ?? configStore.get('lastOpenedDirectoryPath') }));
  const currentFilePathRef = useRef<string>(undefined);
  const [showRightBar, setShowRightBar] = useState(true);
  const [lastCommandsVisible, setLastCommandsVisible] = useState(false);
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [tunerVisible, setTunerVisible] = useState<TunerType>();
  const [keyboardShortcutsVisible, setKeyboardShortcutsVisible] = useState(false);
  const [mifiLink, setMifiLink] = useState<unknown>();
  const [alwaysConcatMultipleFiles, setAlwaysConcatMultipleFiles] = useState(false);
  const [editingSegmentTagsSegmentIndex, setEditingSegmentTagsSegmentIndex] = useState<number>();
  const [editingSegmentTags, setEditingSegmentTags] = useState<SegmentTags>();
  const [mediaSourceQuality, setMediaSourceQuality] = useState(0);
  const [encBitrate, setEncBitrate] = useState<number | undefined>();
  const [overlayCleanup, setOverlayCleanup] = useState<OverlayCleanupSettings>({
    enabled: false,
    corner: 'bottom-right',
    widthPercent: 12,
    heightPercent: 12,
    insetPercent: 1.5,
    crf: 16,
  });
  const [overlayCleanupSelecting, setOverlayCleanupSelecting] = useState(false);
  const [overlayCleanupSelectionDraft, setOverlayCleanupSelectionDraft] = useState<OverlayCleanupSelectionDraft>();
  const [exportCount, setExportCount] = useState(0);
  const [maxKeyframes, setMaxKeyframes] = useState(1000);

  const incrementMediaSourceQuality = useCallback(() => setMediaSourceQuality((v) => (v + 1) % mediaSourceQualities.length), []);

  // Batch state / concat files
  const [batchFiles, setBatchFiles] = useState<BatchFile[]>([]);
  const [playlistPage, setPlaylistPage] = useState<'batch' | 'folder'>('batch');
  const [selectedBatchFiles, setSelectedBatchFiles] = useState<string[]>([]);
  const [folderPlaylistFiles, setFolderPlaylistFiles] = useState<BatchFile[]>([]);
  const [folderPlaylistDirectory, setFolderPlaylistDirectory] = useState<string>();
  useEffect(() => {
    if (filePath != null) setFolderPlaylistDirectory(dirname(filePath));
  }, [filePath]);
  const [folderPlaylistSortMode, setFolderPlaylistSortMode] = useState<FolderPlaylistSortMode>('explorer');
  const [playbackCopy, setPlaybackCopy] = useState<PreparedPlaybackSource>();
  const [directPlaybackPath, setDirectPlaybackPath] = useState<string>();
  const [playbackCopyCover, setPlaybackCopyCover] = useState<{ uri: string, visible: boolean }>();
  const playbackCopyPendingRef = useRef(false);
  const playbackCopyRestoreRef = useRef<PreparedPlaybackSource & { time: number, capturedAt: number, wasPlaying: boolean, playbackRate: number, waitingForCanPlay?: boolean }>(undefined);
  const playbackCopyCoverVideoRef = useRef<HTMLVideoElement>(null);
  const playbackCopyCoverTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const videoTransitionCanvasRef = useRef<HTMLCanvasElement>(null);
  const videoTransitionStartedAtRef = useRef(0);
  const videoTransitionTargetPathRef = useRef<string>(undefined);
  const videoTransitionHideTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [videoTransitionCoverVisible, setVideoTransitionCoverVisible] = useState(false);
  const [videoTransitionCapture, setVideoTransitionCapture] = useState({ count: 0, width: 0, height: 0 });
  const suppressVideoErrorToastRef = useRef(false);
  const compatPreviewFallbackPathRef = useRef<string>(undefined);
  const refreshingExternalFileAvailabilityRef = useRef(false);
  const reportedMissingCurrentFileRef = useRef<string>(undefined);

  const allUserSettings = useUserSettingsRoot();
  const { captureFormat, customOutDir, keyframeCut, preserveMetadata, preserveMetadataOnMerge, preserveMovData, preserveChapters, movFastStart, avoidNegativeTs, autoMerge, timecodeFormat, invertCutSegments, autoExportExtraStreams, askBeforeClose, enableImportChapters, enableAskForFileOpenAction, playbackVolume, autoPlayNextFolderPlaylistFile, autoAdvanceOnCurrentFileRemoved, enablePlaybackCopyFallback, playbackBufferCount, playbackBufferBudgetMb, loopCurrentVideo, loopCurrentSegment, autoSaveProjectFile, wheelSensitivity, waveformHeight, invertTimelineScroll, language, ffmpegExperimental, hideNotifications, hideOsNotifications, autoLoadTimecode, autoDeleteMergedSegments, exportConfirmEnabled, segmentsToChapters, simpleMode, cutFileTemplate, cutMergedFileTemplate, mergedFileTemplate, keyboardSeekAccFactor, keyboardNormalSeekSpeed, keyboardSeekSpeed2, keyboardSeekSpeed3, treatInputFileModifiedTimeAsStart, treatOutputFileModifiedTimeAsStart, outFormatLocked, safeOutputFileName, enableAutoHtml5ify, segmentsToChaptersOnly, keyBindings, enableSmartCut, customFfPath, storeProjectInWorkingDir, enableOverwriteOutput, mouseWheelZoomModifierKey, mouseWheelFrameSeekModifierKey, mouseWheelKeyframeSeekModifierKey, captureFrameMethod, captureFrameQuality, captureFrameFileNameFormat, enableNativeHevc, cleanupChoices, videoFit, preferStrongColors, outputFileNameMinZeroPadding, cutFromAdjustmentFrames, cutToAdjustmentFrames, waveformMode: waveformModePreference, thumbnailsEnabled, keyframesEnabled, reducedMotion, ffmpegHwaccel, ffmpegPreviewEncoder } = allUserSettings.settings;
  const { setCaptureFormat, setCustomOutDir, setRecentCustomOutDirs, setKeyframeCut, setPlaybackVolume, setExportConfirmEnabled, setSimpleMode, setOutFormatLocked, setSafeOutputFileName, setKeyBindings, resetKeyBindings, setStoreProjectInWorkingDir, setCleanupChoices, darkMode, toggleDarkMode, setWaveformMode, setThumbnailsEnabled, setKeyframesEnabled, setLoopCurrentVideo, setLoopCurrentSegment, prefersReducedMotion } = allUserSettings;

  const [showAdvancedSettings, setShowAdvancedSettings] = useState(!simpleMode);

  const { withErrorHandling, handleError, genericError, setGenericError } = useErrorHandling();

  const { showGenericDialog, genericDialog, closeGenericDialog, confirmDialog, openExportFinishedDialog, openCutFinishedDialog, openConcatFinishedDialog, openCleanupFilesDialog, openShiftSegmentsDialog, openDecimateDialog } = useDialog();

  // Note that each action may be multiple key bindings and this will only be the first binding for each action
  const keyBindingByAction = useMemo(() => Object.fromEntries(keyBindings.map((binding) => [binding.action, binding])), [keyBindings]);

  const mainVideoStyle = useMemo<CSSProperties>(() => ({ ...videoStyle, objectFit: videoFit }), [videoFit]);

  const { working, setWorking, workingRef, abortWorking } = useLoading();
  const { videoRef, videoContainerRef, playbackRate, setPlaybackRate, outputPlaybackRate, setOutputPlaybackRate, commandedTime, seekAbs, playingRef, getRelevantTime, setPlaying, onSeeked, relevantTime, onStartPlaying, setCommandedTime, setOutputPlaybackRateState, commandedTimeRef, onStopPlaying, onVideoAbort, playerTime, setPlayerTime, playbackMode, setPlaybackMode, playbackModeRef, playing, play, pause, seekRel } = useVideo({ filePath });
  const playbackRateRef = useRef(playbackRate);

  useEffect(() => {
    if (!filePath) return;

    if (loopCurrentSegment) {
      if (playbackModeRef.current == null) setPlaybackMode('loop-segment');
    } else if (playbackModeRef.current === 'loop-segment') {
      setPlaybackMode(undefined);
    }
  }, [filePath, loopCurrentSegment, playbackModeRef, setPlaybackMode]);

  const diagnosticLog = useCallback((event: string, details: Record<string, unknown> = {}) => {
    const currentWorking = workingRef.current as boolean | { text?: string } | undefined;
    const workingLabel = currentWorking != null && typeof currentWorking === 'object' ? currentWorking.text : currentWorking;
    const entry = {
      event,
      at: new Date().toISOString(),
      filePath: currentFilePathRef.current,
      working: workingLabel,
      ...details,
    };
    console.log('[ZKP diagnostic]', entry);
    void appendDiagnosticLog(entry).catch((err) => console.error('Failed to write diagnostic log', err));
  }, [workingRef]);

  const [playbackBuffers] = useState(() => new PlaybackBuffers({
    createVideo: () => document.createElement('video'),
    open: createPlaybackStream, close: releasePlaybackStream, event: diagnosticLog,
  }));
  const releasePreparedVideo = useCallback((video: HTMLVideoElement) => playbackBuffers.park(video), [playbackBuffers]);

  const getCachedFfprobeMeta = useCallback((path: string) => {
    const existing = ffprobeMetaCacheRef.current.get(path);
    if (existing != null) return existing;

    if (ffprobeMetaCacheRef.current.size >= 48) {
      for (const key of ffprobeMetaCacheRef.current.keys()) {
        if (key !== currentFilePathRef.current) { ffprobeMetaCacheRef.current.delete(key); break; }
      }
    }
    const promise = readFileFfprobeMeta(path).then((meta) => {
      playbackBuffers.updateMetadata(path, Number(meta.format.size), Number(meta.format.duration));
      return meta;
    }).catch((err) => {
      ffprobeMetaCacheRef.current.delete(path);
      throw err;
    });
    ffprobeMetaCacheRef.current.set(path, promise);
    return promise;
  }, [playbackBuffers]);

  const prefetchFolderPlaylistMetadata = useCallback((paths: string[], currentPath: string) => {
    const generation = ffprobePrefetchGenerationRef.current + 1;
    ffprobePrefetchGenerationRef.current = generation;
    if (ffprobePrefetchTimerRef.current != null) clearTimeout(ffprobePrefetchTimerRef.current);

    const currentIndex = paths.indexOf(currentPath);
    const nearbyPaths = currentIndex >= 0
      ? [paths[currentIndex + 1], paths[currentIndex - 1], paths[currentIndex + 2]]
      : paths.slice(0, 3);
    const pathsToPrefetch = nearbyPaths
      .filter((path): path is string => path != null && path !== currentPath && !ffprobeMetaCacheRef.current.has(path));

    if (pathsToPrefetch.length === 0) return;

    ffprobePrefetchTimerRef.current = setTimeout(() => {
      if (ffprobePrefetchGenerationRef.current !== generation) return;
      diagnosticLog('folderPlaylist.prefetch.start', { count: pathsToPrefetch.length });
      void pMap(pathsToPrefetch, async (path) => {
        if (ffprobePrefetchGenerationRef.current !== generation) return;
        try {
          await getCachedFfprobeMeta(path);
        } catch (err) {
          diagnosticLog('folderPlaylist.prefetch.file.error', { path, message: err instanceof Error ? err.message : String(err) });
        }
      }, { concurrency: 1 }).finally(() => {
        if (ffprobePrefetchGenerationRef.current === generation) diagnosticLog('folderPlaylist.prefetch.done', { count: pathsToPrefetch.length });
      });
    }, folderPlaylistPrefetchDelayMs);
  }, [diagnosticLog, getCachedFfprobeMeta]);

  useEffect(() => () => {
    ffprobePrefetchGenerationRef.current += 1;
    if (ffprobePrefetchTimerRef.current != null) clearTimeout(ffprobePrefetchTimerRef.current);
  }, []);

  useEffect(() => {
    playbackRateRef.current = playbackRate;
    if (Number.isFinite(playbackRate) && playbackRate > 0) {
      window.localStorage.setItem('llcRememberedPlaybackRate', String(playbackRate));
    }
  }, [playbackRate]);

  const [fullscreenUiVisible, setFullscreenUiVisible] = useState(true);
  const [fullscreenActive, setFullscreenActive] = useState(false);
  const [fullscreenLeftBarVisible, setFullscreenLeftBarVisible] = useState(false);
  const [fullscreenRightBarVisible, setFullscreenRightBarVisible] = useState(false);
  const [fullscreenBottomHover, setFullscreenBottomHover] = useState(false);
  const fullscreenUiHideTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const fullscreenCursorHideTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const autoPlayNextFileRef = useRef(false);
  const openFolderPlaylistFileRef = useRef<(path: string) => Promise<void>>(async () => {});
  const batchOpenInProgressRef = useRef(false);
  const pendingBatchOpenPathRef = useRef<string>(undefined);
  const ffprobeMetaCacheRef = useRef<Map<string, Promise<FileFfprobeMeta>>>(new Map());
  const ffprobePrefetchGenerationRef = useRef(0);
  const ffprobePrefetchTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const lastFolderPlaylistPrefetchKeyRef = useRef<string>(undefined);
  const switchTimingRef = useRef<{ path: string, started: number, last: number }>(undefined);
  const activePlaylistFiles = playlistPage === 'batch' ? batchFiles : folderPlaylistFiles;

  useEffect(() => {
    if (!filePath) return;
    const paths = activePlaylistFiles.filter((entry) => !entry.missing).map((entry) => entry.path);
    const key = `${playlistPage}\n${filePath}\n${paths.join('\n')}`;
    if (lastFolderPlaylistPrefetchKeyRef.current === key) return;
    lastFolderPlaylistPrefetchKeyRef.current = key;
    prefetchFolderPlaylistMetadata(paths, filePath);
  }, [activePlaylistFiles, filePath, playlistPage, prefetchFolderPlaylistMetadata]);

  useEffect(() => {
    playbackBuffers.configure(playbackBufferCount, playbackBufferBudgetMb);
    if (filePath == null) return;
    const paths = getBufferTargets(activePlaylistFiles, filePath, playbackBufferCount);
    playbackBuffers.setTargets(paths);
    diagnosticLog('preload.queue', { mode: playlistPage, paths });
    // Give the foreground decoder first access to disk and GPU resources.
    let timer: ReturnType<typeof setTimeout>;
    const warm = () => {
      if ((videoRef.current?.readyState ?? 0) < 2) {
        timer = setTimeout(warm, 200);
        return;
      }
      for (const path of paths) playbackBuffers.prepare(path);
    };
    timer = setTimeout(warm, 400);
    return () => clearTimeout(timer);
  }, [activePlaylistFiles, diagnosticLog, filePath, playbackBufferCount, playbackBufferBudgetMb, playbackBuffers, playlistPage, videoRef]);

  useEffect(() => {
    const timer = setInterval(() => playbackBuffers.trim(), 1000);
    return () => clearInterval(timer);
  }, [playbackBuffers]);

  const clearWarmVideos = useCallback(() => playbackBuffers.clear(), [playbackBuffers]);
  useEffect(() => clearWarmVideos, [clearWarmVideos]);

  const showFullscreenUiTemporarily = useCallback(() => {
    setFullscreenUiVisible(true);
    if (fullscreenUiHideTimerRef.current != null) clearTimeout(fullscreenUiHideTimerRef.current);
    fullscreenUiHideTimerRef.current = setTimeout(() => {
      if (screenfull.isEnabled && screenfull.isFullscreen) setFullscreenUiVisible(false);
    }, 350);
  }, []);

  useEffect(() => {
    const onMove = (event: MouseEvent) => {
      if (screenfull.isEnabled && screenfull.isFullscreen) {
        const nearBottom = event.clientY >= window.innerHeight - 170;
        const nearTop = event.clientY <= 95;
        const nearLeft = event.clientX <= leftBarWidth + 30;
        const nearRight = event.clientX >= window.innerWidth - rightBarWidth - 30;

        setFullscreenLeftBarVisible(nearLeft);
        setFullscreenRightBarVisible(nearRight && !nearBottom);
        setFullscreenBottomHover(nearBottom);

        if (nearBottom || nearTop) showFullscreenUiTemporarily();

        document.body.style.cursor = 'default';
        if (fullscreenCursorHideTimerRef.current != null) clearTimeout(fullscreenCursorHideTimerRef.current);
        fullscreenCursorHideTimerRef.current = setTimeout(() => {
          if (screenfull.isEnabled && screenfull.isFullscreen) document.body.style.cursor = 'none';
        }, 500);
      } else {
        setFullscreenLeftBarVisible(false);
        setFullscreenRightBarVisible(false);
        setFullscreenBottomHover(false);
        document.body.style.cursor = 'default';
      }
    };

    const onFullscreenChange = () => setFullscreenActive(screenfull.isEnabled && screenfull.isFullscreen);

    document.addEventListener('mousemove', onMove);
    if (screenfull.isEnabled) screenfull.on('change', onFullscreenChange);

    return () => {
      document.removeEventListener('mousemove', onMove);
      if (screenfull.isEnabled) screenfull.off('change', onFullscreenChange);
      document.body.style.cursor = 'default';
    };
  }, [showFullscreenUiTemporarily]);
  const { timecodePlaceholder, formatTimecode, parseTimecode, getFrameCount, promptTimecode } = useTimecode({ detectedFps, timecodeFormat, showGenericDialog });
  const { loadSubtitle, subtitlesByStreamId, setSubtitlesByStreamId } = useSubtitles();

  const fileDurationNonZero = isDurationValid(fileDuration) ? fileDuration : 1;
  const zoom = Math.floor(zoomUnrounded);
  const zoomedDuration = isDurationValid(fileDuration) ? fileDuration / zoom : undefined;
  const zoomWindowEndTime = useMemo(() => (zoomedDuration != null ? zoomWindowStartTime + zoomedDuration : undefined), [zoomedDuration, zoomWindowStartTime]);

  useEffect(() => setDocumentTitle({ filePath, working: working?.text, progress }), [progress, filePath, working?.text]);

  useEffect(() => {
    mainApi.setProgressBar(progress ?? -1);
  }, [progress]);

  useEffect(() => {
    ffmpegSetCustomFfPath(customFfPath);
  }, [customFfPath]);

  const cutFileTemplateOrDefault = cutFileTemplate ?? defaultCutFileTemplate;
  const cutMergedFileTemplateOrDefault = cutMergedFileTemplate ?? defaultCutMergedFileTemplate;
  const mergedFileTemplateOrDefault = mergedFileTemplate ?? defaultMergedFileTemplate;

  useEffect(() => {
    i18n.changeLanguage(language ?? undefined).catch(console.error);
    ipcRenderer.send('setLanguage', language);
  }, [language]);


  const isFileOpened = !!filePath;

  const scanFolderPlaylist = useCallback(async ({ cancelled, reason }: { cancelled: () => boolean, reason: string }) => {
    if (folderPlaylistDirectory == null) return;
    const filePath = currentFilePathRef.current;

    const scanStartedAt = performance.now();
    try {
      const dir = folderPlaylistDirectory;

      const entries = await readdir(dir, { withFileTypes: true });
      const videoFiles = await Promise.all(entries
        .filter((entry) => entry.isFile() && videoFileRegex.test(entry.name))
        .map(async (entry): Promise<BatchFile> => {
          const path = pathJoin(dir, entry.name);
          try {
            const stats = await lstat(path);
            return {
              path,
              name: entry.name,
              size: stats.size,
              mtime: stats.mtimeMs,
              ctime: stats.ctimeMs,
              birthtime: stats.birthtimeMs,
            };
          } catch {
            return { path, name: entry.name, missing: true };
          }
        }));

      const explorerPaths = folderPlaylistSortMode === 'explorer' ? await readExplorerFolderOrder(dir) : [];
      if (cancelled()) return;

      setFolderPlaylistFiles((previousFiles) => {
        const foundPaths = new Set(videoFiles.map((videoFile) => videoFile.path));
        const previousFilesByPath = new Map(previousFiles.map((previousFile) => [previousFile.path, previousFile]));
        const unavailableFilesFromThisFolder = previousFiles
          .filter((previousFile) => dirname(previousFile.path) === dir && !foundPaths.has(previousFile.path))
          .map((previousFile) => ({ ...previousFile, missing: true }));

        if (filePath != null && dirname(filePath) === dir && !foundPaths.has(filePath) && !unavailableFilesFromThisFolder.some((previousFile) => previousFile.path === filePath)) {
          unavailableFilesFromThisFolder.push({
            ...(previousFilesByPath.get(filePath) ?? { path: filePath, name: basename(filePath) }),
            missing: true,
          });
        }

        const explorerPathsWithUnavailable = [...explorerPaths];
        if (folderPlaylistSortMode === 'explorer' && explorerPathsWithUnavailable.length > 0) {
          unavailableFilesFromThisFolder
            .map((unavailableFile) => ({ unavailableFile, previousIndex: previousFiles.findIndex((previousFile) => previousFile.path === unavailableFile.path) }))
            .sort((a, b) => a.previousIndex - b.previousIndex)
            .forEach(({ unavailableFile, previousIndex }) => {
              const insertionIndex = previousIndex >= 0 ? Math.min(previousIndex, explorerPathsWithUnavailable.length) : explorerPathsWithUnavailable.length;
              explorerPathsWithUnavailable.splice(insertionIndex, 0, unavailableFile.path);
            });
        }

        const nextFiles = sortFolderPlaylistFiles([...videoFiles, ...unavailableFilesFromThisFolder], folderPlaylistSortMode, explorerPathsWithUnavailable);
        return areFolderPlaylistFilesEqual(previousFiles, nextFiles) ? previousFiles : nextFiles;
      });
      diagnosticLog('folderPlaylist.scan', {
        dir,
        reason,
        count: videoFiles.length,
        sortMode: folderPlaylistSortMode,
        explorerOrderFound: explorerPaths.length > 0,
        durationMs: Math.round(performance.now() - scanStartedAt),
      });
    } catch (err) {
      console.error('Failed to scan folder playlist', err);
      if (!cancelled()) {
        diagnosticLog('folderPlaylist.scan.error', { reason, message: err instanceof Error ? err.message : String(err) });
      }
    }
  }, [diagnosticLog, folderPlaylistDirectory, folderPlaylistSortMode]);

  useEffect(() => {
    let cancelled = false;
    let watcher: import('fs').FSWatcher | undefined;
    let debounceTimer: ReturnType<typeof setTimeout> | undefined;
    let fallbackInterval: ReturnType<typeof setInterval> | undefined;

    if (folderPlaylistDirectory == null) return undefined;
    const dir = folderPlaylistDirectory;
    const runScan = (reason: string) => {
      void scanFolderPlaylist({ cancelled: () => cancelled, reason });
    };
    const scheduleScan = (reason: string) => {
      if (debounceTimer != null) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => runScan(reason), folderPlaylistWatchDebounceMs);
    };
    const startFallbackRefresh = () => {
      if (fallbackInterval != null) return;
      fallbackInterval = setInterval(() => runScan('watcher-fallback'), folderPlaylistWatcherFallbackIntervalMs);
    };

    runScan('open');

    try {
      watcher = watchFs(dir, { persistent: false }, (_eventType, filename) => {
        if (typeof filename === 'string' && filename.length > 0 && !videoFileRegex.test(filename)) return;
        if (typeof filename === 'string') {
          const changedPath = pathJoin(dir, filename);
          ffprobeMetaCacheRef.current.delete(changedPath);
          playbackBuffers.invalidate(changedPath);
        }
        scheduleScan('filesystem-change');
      });
      watcher.on('error', (err) => {
        diagnosticLog('folderPlaylist.watcher.error', { dir, message: err.message });
        watcher?.close();
        watcher = undefined;
        startFallbackRefresh();
      });
    } catch (err) {
      diagnosticLog('folderPlaylist.watcher.error', { dir, message: err instanceof Error ? err.message : String(err) });
      startFallbackRefresh();
    }

    const handleFocus = () => scheduleScan('focus');
    window.addEventListener('focus', handleFocus);
    const currentWindow = electronRemote.getCurrentWindow();
    currentWindow.on('focus', handleFocus);

    return () => {
      cancelled = true;
      watcher?.close();
      if (debounceTimer != null) clearTimeout(debounceTimer);
      if (fallbackInterval != null) clearInterval(fallbackInterval);
      window.removeEventListener('focus', handleFocus);
      currentWindow.off('focus', handleFocus);
    };
  }, [diagnosticLog, folderPlaylistDirectory, playbackBuffers, scanFolderPlaylist]);
  const [hoveringTime, setHoveringTime] = useState<number>();

  const displayTime = (hoveringTime != null && isFileOpened && !playing ? hoveringTime : relevantTime) + startTimeOffset;

  const onOutputFormatUserChange = useCallback((newFormat: string) => {
    setFileFormat(newFormat);
    if (outFormatLocked) {
      setOutFormatLocked(newFormat === detectedFileFormat ? undefined : newFormat);
    }
  }, [detectedFileFormat, outFormatLocked, setFileFormat, setOutFormatLocked]);

  const previousPlaybackVolume = useRef(playbackVolume);
  const toggleMuted = useCallback(() => {
    setPlaybackVolume((volume) => {
      if (volume === 0) {
        return previousPlaybackVolume.current || 1;
      }
      previousPlaybackVolume.current = volume;
      return 0;
    });
  }, [setPlaybackVolume]);

  const toggleShowThumbnails = useCallback(() => setThumbnailsEnabled((v) => !v), [setThumbnailsEnabled]);

  const hideAllNotifications = hideNotifications === 'all';

  const showNotification = useCallback((opts: SweetAlertOptions) => {
    if (!hideAllNotifications) {
      getSwal().toast.fire(opts);
    }
  }, [hideAllNotifications]);

  const showOsNotification = useCallback((text: string) => {
    if (hideOsNotifications == null) {
      mainApi.sendOsNotification({ title: text });
    }
  }, [hideOsNotifications]);

  const toggleExportConfirmEnabled = useCallback(() => setExportConfirmEnabled((v) => {
    const newVal = !v;
    showNotification({ text: newVal ? i18n.t('Export options will be shown before exporting.') : i18n.t('Export options will not be shown before exporting.') });
    return newVal;
  }), [setExportConfirmEnabled, showNotification]);

  const toggleShowKeyframes = useCallback(() => {
    setKeyframesEnabled((old) => {
      const enabled = !old;
      if (enabled && !calcShouldShowKeyframes(zoomedDuration)) {
        showNotification({ text: i18n.t('Key frames will show on the timeline. You need to zoom in to view them') });
      }
      return enabled;
    });
  }, [setKeyframesEnabled, showNotification, zoomedDuration]);

  const appendLastCommandsLog = useCallback((command: string) => {
    setFfmpegCommandLog((old) => [...old, { command, time: new Date() }]);
  }, []);
  const appendFfmpegCommandLog = useCallback((args: string[]) => appendLastCommandsLog(getFfCommandLine('ffmpeg', args)), [appendLastCommandsLog]);

  const toggleSegmentsList = useCallback(() => setShowRightBar((v) => !v), []);

  const toggleSafeOutputFileName = useCallback(() => setSafeOutputFileName((v) => {
    if (v) showNotification({ icon: 'info', text: i18n.t('Output file name will not be sanitized, and any special characters will be preserved. This may cause the export to fail and can cause other funny issues. Use at your own risk!') });
    return !v;
  }), [setSafeOutputFileName, showNotification]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.volume = playbackVolume;
  }, [playbackVolume, videoRef]);

  const mainStreams = useMemo(() => mainFileMeta?.ffprobeMeta.streams ?? [], [mainFileMeta?.ffprobeMeta.streams]);
  const mainFileFormat = useMemo(() => mainFileMeta?.ffprobeMeta.format, [mainFileMeta?.ffprobeMeta.format]);
  const mainFileChapters = useMemo(() => mainFileMeta?.ffprobeMeta.chapters, [mainFileMeta?.ffprobeMeta.chapters]);

  const subtitleStreams = useMemo(() => getSubtitleStreams(mainStreams), [mainStreams]);
  const videoStreams = useMemo(() => getRealVideoStreams(mainStreams), [mainStreams]);
  const audioStreams = useMemo(() => getAudioStreams(mainStreams), [mainStreams]);

  const mainVideoStream = useMemo(() => videoStreams[0], [videoStreams]);
  const mainAudioStream = useMemo(() => audioStreams[0], [audioStreams]);
  const mainVideoDimensions = useMemo(() => {
    if (mainVideoStream?.width == null || mainVideoStream.height == null) return undefined;
    return { width: mainVideoStream.width, height: mainVideoStream.height };
  }, [mainVideoStream?.height, mainVideoStream?.width]);

  const getOverlayCleanupVideoContentRect = useCallback(() => {
    const video = videoRef.current;
    const container = videoContainerRef.current;
    if (video == null || container == null || mainVideoDimensions == null) return undefined;

    const videoBounds = video.getBoundingClientRect();
    const containerBounds = container.getBoundingClientRect();
    const rect = getPreviewContentRect(videoBounds, mainVideoDimensions, videoFit);
    if (!rect) return undefined;
    return { ...rect, left: videoBounds.left - containerBounds.left + rect.left, top: videoBounds.top - containerBounds.top + rect.top };
  }, [mainVideoDimensions, videoContainerRef, videoRef, videoFit]);

  const getOverlayCleanupSelectionPoint = useCallback((event: Pick<PointerEvent, 'clientX' | 'clientY'>) => {
    const contentRect = getOverlayCleanupVideoContentRect();
    const container = videoContainerRef.current;
    if (contentRect == null || container == null) return undefined;

    const containerBounds = container.getBoundingClientRect();
    const rawX = event.clientX - containerBounds.left - contentRect.left;
    const rawY = event.clientY - containerBounds.top - contentRect.top;

    return {
      x: Math.min(Math.max(rawX, 0), contentRect.width),
      y: Math.min(Math.max(rawY, 0), contentRect.height),
      contentRect,
    };
  }, [getOverlayCleanupVideoContentRect, videoContainerRef]);

  const startOverlayCleanupAreaSelection = useCallback(() => {
    if (mainVideoDimensions == null) {
      showNotification({ icon: 'warning', text: t('Open a video before selecting an overlay cleanup area.') });
      return;
    }

    setExportConfirmOpen(false);
    setOverlayCleanupSelectionDraft(undefined);
    setOverlayCleanupSelecting(true);
  }, [mainVideoDimensions, showNotification, t]);

  const cancelOverlayCleanupAreaSelection = useCallback(() => {
    setOverlayCleanupSelecting(false);
    setOverlayCleanupSelectionDraft(undefined);
    setExportConfirmOpen(true);
  }, []);

  useEffect(() => {
    if (!overlayCleanupSelecting) return undefined;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') cancelOverlayCleanupAreaSelection();
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cancelOverlayCleanupAreaSelection, overlayCleanupSelecting]);

  const onOverlayCleanupSelectionPointerDown = useCallback<PointerEventHandler<HTMLDivElement>>((event) => {
    const point = getOverlayCleanupSelectionPoint(event);
    if (point == null) return;

    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setOverlayCleanupSelectionDraft({ startX: point.x, startY: point.y, endX: point.x, endY: point.y });
  }, [getOverlayCleanupSelectionPoint]);

  const onOverlayCleanupSelectionPointerMove = useCallback<PointerEventHandler<HTMLDivElement>>((event) => {
    if (overlayCleanupSelectionDraft == null) return;
    const point = getOverlayCleanupSelectionPoint(event);
    if (point == null) return;

    event.preventDefault();
    setOverlayCleanupSelectionDraft((draft) => (draft == null ? draft : { ...draft, endX: point.x, endY: point.y }));
  }, [getOverlayCleanupSelectionPoint, overlayCleanupSelectionDraft]);

  const onOverlayCleanupSelectionPointerUp = useCallback<PointerEventHandler<HTMLDivElement>>((event) => {
    if (overlayCleanupSelectionDraft == null) return;
    const point = getOverlayCleanupSelectionPoint(event);
    if (point == null) return;

    event.preventDefault();
    const startX = overlayCleanupSelectionDraft.startX;
    const startY = overlayCleanupSelectionDraft.startY;
    const endX = point.x;
    const endY = point.y;
    const left = Math.min(startX, endX);
    const top = Math.min(startY, endY);
    const width = Math.abs(endX - startX);
    const height = Math.abs(endY - startY);

    if (width < 5 || height < 5) {
      setOverlayCleanupSelectionDraft(undefined);
      showNotification({ icon: 'info', text: t('Drag a larger box around the area to clean up.') });
      return;
    }

    const selectedRegion: OverlayCleanupRegion = {
      xPercent: (left / point.contentRect.width) * 100,
      yPercent: (top / point.contentRect.height) * 100,
      widthPercent: (width / point.contentRect.width) * 100,
      heightPercent: (height / point.contentRect.height) * 100,
    };

    setOverlayCleanup((value) => ({
      ...value,
      enabled: true,
      selectedRegion,
      widthPercent: Number(selectedRegion.widthPercent.toFixed(2)),
      heightPercent: Number(selectedRegion.heightPercent.toFixed(2)),
    }));
    setOverlayCleanupSelecting(false);
    setOverlayCleanupSelectionDraft(undefined);
    setExportConfirmOpen(true);
  }, [getOverlayCleanupSelectionPoint, overlayCleanupSelectionDraft, showNotification, t]);

  const overlayCleanupSelectionStyle = useMemo<CSSProperties | undefined>(() => {
    if (overlayCleanupSelectionDraft == null) return undefined;
    const contentRect = getOverlayCleanupVideoContentRect();
    if (contentRect == null) return undefined;

    const left = Math.min(overlayCleanupSelectionDraft.startX, overlayCleanupSelectionDraft.endX);
    const top = Math.min(overlayCleanupSelectionDraft.startY, overlayCleanupSelectionDraft.endY);
    const width = Math.abs(overlayCleanupSelectionDraft.endX - overlayCleanupSelectionDraft.startX);
    const height = Math.abs(overlayCleanupSelectionDraft.endY - overlayCleanupSelectionDraft.startY);

    return {
      position: 'absolute',
      left: contentRect.left + left,
      top: contentRect.top + top,
      width,
      height,
      border: '2px solid #ff4d4d',
      background: 'rgba(255, 77, 77, .18)',
      boxShadow: '0 0 0 9999px rgba(0, 0, 0, .28)',
      pointerEvents: 'none',
    };
  }, [getOverlayCleanupVideoContentRect, overlayCleanupSelectionDraft]);

  const activeSubtitle = useMemo(() => (activeSubtitleStreamIndex != null ? subtitlesByStreamId[activeSubtitleStreamIndex] : undefined), [activeSubtitleStreamIndex, subtitlesByStreamId]);
  const activeVideoStream = useMemo(() => (activeVideoStreamIndex != null ? videoStreams.find((stream) => stream.index === activeVideoStreamIndex) : undefined) ?? mainVideoStream, [activeVideoStreamIndex, mainVideoStream, videoStreams]);
  const activeAudioStreams = useMemo(() => {
    let ret: FFprobeStream[] = [];
    if (activeAudioStreamIndexes.size > 0) ret = audioStreams.filter((stream) => activeAudioStreamIndexes.has(stream.index));
    if (ret.length === 0 && mainAudioStream != null) ret = [mainAudioStream];
    return ret;
  }, [activeAudioStreamIndexes, audioStreams, mainAudioStream]);

  // 360 means we don't modify rotation gtrgt
  const isRotationSet = rotation !== 360;
  const effectiveRotation = useMemo(() => (isRotationSet ? rotation : (activeVideoStream?.tags?.rotate ? parseInt(activeVideoStream.tags.rotate, 10) : undefined)), [isRotationSet, activeVideoStream, rotation]);

  const zoomAbs = useCallback((fn: (v: number) => number) => setZoom((z) => Math.min(Math.max(fn(z), 1), zoomMax)), []);
  const zoomRel = useCallback((rel: number) => zoomAbs((z) => z + (rel * (1 + (z / 10)))), [zoomAbs]);

  const comfortZoom = isDurationValid(fileDuration) ? Math.max(fileDuration / 100, 1) : undefined;
  const timelineToggleComfortZoom = useCallback(() => {
    if (!comfortZoom) return;

    zoomAbs((prevZoom) => {
      if (prevZoom === 1) return comfortZoom;
      return 1;
    });
  }, [comfortZoom, zoomAbs]);


  const maxLabelLength = safeOutputFileName ? 100 : 500;

  const checkFileOpened = useCallback(() => {
    if (isFileOpened) return true;
    getSwal().toast.fire({ icon: 'info', title: i18n.t('You need to open a media file first') });
    return false;
  }, [isFileOpened]);

  const {
    cutSegments, cutSegmentsHistory, createSegmentsFromKeyframes, shuffleSegments, detectBlackScenes, detectSilentScenes, detectSceneChanges, removeSegment, invertAllSegments, fillSegmentsGaps, combineOverlappingSegments, combineSelectedSegments, modifySelectedSegmentTimes, alignSegmentTimesToKeyframes, updateSegOrder, updateSegOrders, reorderSegsByStartTime, addSegment, setCutStart, setCutEnd, labelSegment, splitCurrentSegment, focusSegmentAtCursor, selectSegmentsAtCursor, createNumSegments, createFixedDurationSegments, createFixedByteSizedSegments, createRandomSegments, getSegEstimatedSize, haveInvalidSegs, currentSegIndexSafe, currentCutSeg, inverseCutSegments, clearSegments, clearSegColorCounter, loadCutSegments, setCutTime, setCurrentSegIndex, labelSelectedSegments, deselectAllSegments, selectAllSegments, selectOnlyCurrentSegment, toggleCurrentSegmentSelected, invertSelectedSegments, removeSelectedSegments, selectSegmentsByLabel, selectSegmentsByExpr, selectAllMarkers, mutateSegmentsByExpr, toggleSegmentSelected, selectOnlySegment, selectedSegments, segmentsOrInverse, segmentsToExport, duplicateCurrentSegment, duplicateSegment, updateSegAtIndex, findSegmentsAtCursor, maybeCreateFullLengthSegment, currentCutSegOrWholeTimeline, segColorCounter,
  } = useSegments({ filePath, workingRef, setWorking, setProgress, videoStream: activeVideoStream, fileDuration, getRelevantTime, maxLabelLength, checkFileOpened, invertCutSegments, segmentsToChaptersOnly, timecodePlaceholder, parseTimecode, appendFfmpegCommandLog, fileDurationNonZero, mainFileMeta: mainFileMeta?.ffprobeMeta, seekAbs, activeVideoStreamIndex, activeAudioStreamIndexes, handleError, showGenericDialog, simpleMode, ffmpegHwaccel });

  const { getEdlFilePath, projectFileSavePath, getProjectFileSavePath } = useSegmentsAutoSave({ autoSaveProjectFile, storeProjectInWorkingDir, filePath, customOutDir, cutSegments });

  const { nonCopiedExtraStreams, exportExtraStreams, mainCopiedThumbnailStreams, numStreamsToCopy, toggleStripVideo, toggleStripAudio, toggleStripSubtitle, toggleStripThumbnail, toggleStripAll, copyStreamIdsByFile, setCopyStreamIdsByFile, copyFileStreams, mainCopiedStreams, setCopyStreamIdsForPath, toggleCopyStreamId, isCopyingStreamId, toggleCopyStreamIds, changeEnabledStreamsFilter, applyEnabledStreamsFilter, enabledStreamsFilter, toggleCopyAllStreamsForPath } = useStreamsMeta({ mainStreams, externalFilesMeta, filePath, autoExportExtraStreams, showGenericDialog });

  const onDurationChange = useCallback<ReactEventHandler<HTMLVideoElement>>((e) => {
    // Some files report duration infinity first, then proper duration later
    // Sometimes after seeking to end of file, duration might change
    const { duration: durationNew } = e.currentTarget;
    console.log('onDurationChange', durationNew);
    if (isDurationValid(durationNew)) {
      setFileDuration(durationNew);
      maybeCreateFullLengthSegment(durationNew);
    }
  }, [maybeCreateFullLengthSegment]);

  const segmentsAtCursor = useMemo(() => findSegmentsAtCursor(commandedTime).map((index) => cutSegments[index]), [commandedTime, cutSegments, findSegmentsAtCursor]);
  const firstSegmentAtCursor = useMemo(() => segmentsAtCursor[0], [segmentsAtCursor]);

  const segmentAtCursorRef = useRef<StateSegment>(undefined);
  useEffect(() => {
    segmentAtCursorRef.current = firstSegmentAtCursor;
  }, [firstSegmentAtCursor]);

  const seekRelPercent = useCallback((val: number) => {
    if (!isDurationValid(zoomedDuration)) return;
    seekRel(val * zoomedDuration);
  }, [seekRel, zoomedDuration]);

  const shortStep = useCallback((direction: number) => {
    if (!videoRef.current) return;

    // If we don't know fps, just assume 30 (for example if unknown audio file)
    const fps = detectedFps || 30;

    // try to align with frame
    const currentTimeNearestFrameNumber = getFrameCountRaw(fps, videoRef.current.currentTime);
    invariant(currentTimeNearestFrameNumber != null);
    const nextFrame = currentTimeNearestFrameNumber + direction;
    seekAbs(nextFrame / fps);
  }, [detectedFps, seekAbs, videoRef]);

  const jumpSegStart = useCallback((index: number) => {
    const seg = cutSegments[index];
    if (seg != null) seekAbs(seg.start);
  }, [cutSegments, seekAbs]);
  const jumpSegEnd = useCallback((index: number) => {
    const seg = cutSegments[index];
    if (seg?.end != null) seekAbs(seg.end);
  }, [cutSegments, seekAbs]);
  const jumpCutStart = useCallback(() => jumpSegStart(currentSegIndexSafe), [currentSegIndexSafe, jumpSegStart]);
  const jumpCutEnd = useCallback(() => jumpSegEnd(currentSegIndexSafe), [currentSegIndexSafe, jumpSegEnd]);
  const jumpTimelineStart = useCallback(() => seekAbs(0), [seekAbs]);
  const jumpTimelineEnd = useCallback(() => seekAbs(fileDuration), [fileDuration, seekAbs]);
  const jumpToEndAndPause = useCallback(() => {
    pause();
    seekAbs(fileDuration);
  }, [fileDuration, pause, seekAbs]);

  // const getSafeCutTime = useCallback((cutTime, next) => ffmpeg.getSafeCutTime(neighbouringFrames, cutTime, next), [neighbouringFrames]);

  const outputDir = getOutDir(customOutDir, filePath);

  const increaseRotation = useCallback(() => {
    setRotation((r) => (r + 90) % 450);
    setHideCompatPlayer(false);
    // Matroska is known not to work, so we warn user. See https://github.com/mifi/lossless-cut/discussions/661
    const supportsRotation = !isMatroska(fileFormat);
    if (!supportsRotation) showNotification({ text: i18n.t('Lossless rotation might not work with this file format. You may try changing to MP4') });
  }, [fileFormat, showNotification]);

  const { ensureWritableOutDir, ensureAccessToSourceDir } = useDirectoryAccess({ setCustomOutDir });

  const rememberRecentOutDir = useCallback((dir: string | undefined) => {
    if (dir == null) return;
    setRecentCustomOutDirs((existingDirs) => [dir, ...existingDirs.filter((existingDir) => existingDir !== dir)].slice(0, 10));
  }, [setRecentCustomOutDirs]);

  const ensureWritableOutDirWithFilePath = useCallback(({ outDir }: { outDir: string | undefined }) => (
    ensureWritableOutDir({ inputPath: filePath, outDir })
  ), [ensureWritableOutDir, filePath]);

  const toggleCaptureFormat = useCallback(() => setCaptureFormat((f) => {
    const captureFormats: CaptureFormat[] = ['jpeg', 'png', 'webp'];
    let index = captureFormats.indexOf(f);
    if (index === -1) index = 0;
    index += 1;
    if (index >= captureFormats.length) index = 0;
    const newCaptureFormat = captureFormats[index];
    invariant(newCaptureFormat != null);
    return newCaptureFormat;
  }), [setCaptureFormat]);

  const toggleKeyframeCut = useCallback((showMessage?: boolean) => setKeyframeCut((val) => {
    const newVal = !val;
    if (showMessage) {
      if (newVal) showNotification({ title: i18n.t('Keyframe cut enabled'), text: i18n.t('Will now cut at the nearest keyframe before the desired start cutpoint. This is recommended for most files.') });
      else showNotification({ title: i18n.t('Keyframe cut disabled'), text: i18n.t('Will now cut at the exact position, but may leave an empty portion at the beginning of the file. You may have to set the cutpoint a few frames before the next keyframe to achieve a precise cut'), timer: 7000 });
    }
    return newVal;
  }), [showNotification, setKeyframeCut]);

  const toggleSimpleMode = useCallback(() => setSimpleMode((v) => {
    showNotification({ text: v ? i18n.t('Advanced view has been enabled. You will now also see non-essential buttons and functions') : i18n.t('Advanced view disabled. You will now see only the most essential buttons and functions') });
    return !v;
  }), [setSimpleMode, showNotification]);

  const effectiveExportMode = useMemo(() => {
    if (segmentsToChaptersOnly) return 'segments_to_chapters';
    if (autoMerge && autoDeleteMergedSegments) return 'merge';
    if (autoMerge) return 'merge+separate';
    return 'separate';
  }, [autoDeleteMergedSegments, autoMerge, segmentsToChaptersOnly]);

  const changeOutDir = useCallback(async () => {
    const newOutDir = await askForOutDir(outputDir);
    if (newOutDir) {
      setCustomOutDir(newOutDir);
      rememberRecentOutDir(newOutDir);
    }
  }, [outputDir, rememberRecentOutDir, setCustomOutDir]);

  const clearOutDir = useCallback(async () => {
    try {
      await ensureWritableOutDir({ inputPath: filePath, outDir: undefined });
      setCustomOutDir(undefined);
    } catch (err) {
      if (err instanceof DirectoryAccessDeclinedError) return;
      throw err;
    }
  }, [ensureWritableOutDir, filePath, setCustomOutDir]);

  const toggleStoreProjectInWorkingDir = useCallback(async () => {
    const newValue = !storeProjectInWorkingDir;
    const path = getProjectFileSavePath(newValue);
    if (path) { // path will be falsy if no file loaded
      try {
        await ensureAccessToSourceDir(path);
      } catch (err) {
        if (err instanceof DirectoryAccessDeclinedError) return;
        console.error(err);
      }
    }
    setStoreProjectInWorkingDir(newValue);
  }, [ensureAccessToSourceDir, getProjectFileSavePath, setStoreProjectInWorkingDir, storeProjectInWorkingDir]);

  const userSettingsContext = useMemo<UserSettingsContextType>(() => {
    const { settings, ...rest } = allUserSettings;

    return {
      ...settings, ...rest, toggleCaptureFormat, changeOutDir, ensureWritableOutDirWithFilePath, toggleKeyframeCut, toggleExportConfirmEnabled, toggleSimpleMode, toggleSafeOutputFileName, effectiveExportMode,
    };
  }, [allUserSettings, changeOutDir, effectiveExportMode, ensureWritableOutDirWithFilePath, toggleCaptureFormat, toggleExportConfirmEnabled, toggleKeyframeCut, toggleSafeOutputFileName, toggleSimpleMode]);

  const segColorsContext = useMemo<SegColorsContextType>(() => ({
    getSegColor: (seg: SegmentColorIndex | undefined) => {
      const color = getSegColor(seg);
      return preferStrongColors ? color.desaturate(0.2) : color.desaturate(0.6);
    },
    nextSegColorIndex: isInitialSegment(cutSegments) ? segColorCounter : segColorCounter + 1,
  }), [cutSegments, preferStrongColors, segColorCounter]);

  const onActiveSubtitleChange = useCallback(async (index?: number) => {
    if (index == null) {
      setActiveSubtitleStreamIndex(undefined);
      return;
    }
    if (subtitlesByStreamId[index]) { // Already loaded
      setActiveSubtitleStreamIndex(index);
      return;
    }
    const subtitleStream = index != null && subtitleStreams.find((s) => s.index === index);
    if (!subtitleStream || workingRef.current) return;

    setWorking({ text: i18n.t('Loading subtitle') });
    try {
      await withErrorHandling(async () => {
        invariant(filePath != null);
        await loadSubtitle({ filePath, index, subtitleStream });
        setActiveSubtitleStreamIndex(index);
      }, i18n.t('Failed to load subtitles from track {{index}}', { index }));
    } finally {
      setWorking(undefined);
    }
  }, [subtitlesByStreamId, subtitleStreams, workingRef, setWorking, withErrorHandling, filePath, loadSubtitle]);

  const onActiveVideoStreamChange = useCallback((videoStreamIndex?: number) => {
    invariant(videoRef.current);
    setHideCompatPlayer(false);
    enableVideoTrack(videoRef.current, videoStreamIndex);
    setActiveVideoStreamIndex(videoStreamIndex);
  }, [videoRef]);

  const onActiveAudioStreamsChange = useCallback((audioStreamIndexes: Set<number>) => {
    invariant(videoRef.current);
    setHideCompatPlayer(false);
    enableAudioTrack(videoRef.current, [...audioStreamIndexes][0]);
    setActiveAudioStreamIndexes(audioStreamIndexes);
  }, [videoRef]);

  const allFilesMeta = useMemo(() => ({
    ...externalFilesMeta,
    ...(filePath && mainFileMeta != null ? { [filePath]: mainFileMeta.ffprobeMeta } : {}),
  }), [externalFilesMeta, filePath, mainFileMeta]);

  // total number of streams for ALL files
  const numStreamsTotal = Object.values(allFilesMeta).flatMap(({ streams }) => streams).length;

  const hasAudio = !!mainAudioStream;
  const hasVideo = !!mainVideoStream;

  const forceBigWaveform = !hasVideo && hasAudio;

  const toggleWaveformMode = useCallback(() => {
    if (forceBigWaveform) return;

    // eslint-disable-next-line unicorn/prefer-switch
    if (waveformModePreference === 'waveform') {
      setWaveformMode('big-waveform');
    } else if (waveformModePreference === 'big-waveform') {
      setWaveformMode(undefined);
    } else {
      showNotification({ text: i18n.t('Mini-waveform has been enabled. Click again to enable full-screen waveform') });
      setWaveformMode('waveform');
    }
  }, [forceBigWaveform, setWaveformMode, showNotification, waveformModePreference]);

  const waveformMode = forceBigWaveform ? 'big-waveform' : waveformModePreference;

  const currentPlaybackSource = playbackCopy != null && playbackCopy.sourcePath === filePath ? playbackCopy : undefined;
  const currentPlaybackCopyPath = currentPlaybackSource?.path;
  const playbackMediaFilePath = currentPlaybackCopyPath || filePath;
  const backgroundMediaFilePath = playbackMediaFilePath;
  const waveformEnabled = hasAudio && waveformMode != null;
  const bigWaveformEnabled = waveformEnabled && waveformMode === 'big-waveform';
  const showThumbnails = thumbnailsEnabled && hasVideo;

  const { thumbnailsSorted, setThumbnails } = useThumbnails({ filePath: backgroundMediaFilePath, zoomedDuration, zoomWindowStartTime, showThumbnails });

  const { neighbouringKeyFrames, findNearestKeyFrameTime, keyframeByNumber, readAllKeyframes } = useKeyframes({ keyframesEnabled, filePath: backgroundMediaFilePath, commandedTime, videoStream: activeVideoStream, detectedFps, ffmpegExtractWindow, maxKeyframes, currentCutSegOrWholeTimeline, setWorking, setMaxKeyframes, handleError });
  const { waveforms, overviewWaveform, renderOverviewWaveform } = useWaveform({ filePath: backgroundMediaFilePath, relevantTime, waveformEnabled, audioStream: activeAudioStreams[0], ffmpegExtractWindow, fileDuration });

  const currentFrame = useMemo(() => {
    const frameNum = getFrameCount(commandedTime);
    if (frameNum == null) return undefined;
    return keyframeByNumber[frameNum];
  }, [commandedTime, getFrameCount, keyframeByNumber]);

  const generateOverviewWaveform = useCallback(async () => {
    if (working) return;
    try {
      setWorking({ text: t('Generating full overview waveform, this may take a few minutes.') });
      await renderOverviewWaveform();
    } finally {
      setWorking();
    }
  }, [renderOverviewWaveform, setWorking, t, working]);

  useEffect(() => {
    currentFilePathRef.current = filePath;
  }, [filePath]);

  const runCodDeathScan = useCallback(async ({ filePath: scanFilePath, fileDuration: scanFileDuration, hasAudio: scanHasAudio, fileName: scanFileName }: CodDeathScanJob) => {
    const sampleInterval = scanFileDuration > 3600 ? 1 : 0.5;
    setCodDeathScanStatus(t('COD Assist: preparing OCR scan for {{fileName}}', { fileName: scanFileName }));

    try {
      const { stdout } = await runFfmpeg([
        '-hide_banner',
        '-v', 'error',
        '-i', scanFilePath,
        '-vf', `fps=${1 / sampleInterval},scale=320:-1`,
        '-q:v', '5',
        '-f', 'image2pipe',
        '-vcodec', 'mjpeg',
        '-',
      ], { timeout: 0 }, { logCli: false });

      const frames = extractJpegsFromBuffer(stdout);
      setCodDeathScanStatus(t('COD Assist: OCR scanning {{fileName}}', { fileName: scanFileName }));
      let audioCues: number[] = [];
      const { createWorker, PSM } = await import('tesseract.js');
      const ocrWorker = await createWorker('eng');
      await ocrWorker.setParameters({
        tessedit_pageseg_mode: PSM.SPARSE_TEXT,
        tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 ',
        preserve_interword_spaces: '1',
      });

      if (scanHasAudio) {
        try {
          const { stdout: audioStdout } = await runFfmpeg([
            '-hide_banner',
            '-v', 'error',
            '-i', scanFilePath,
            '-vn',
            '-ac', '1',
            '-ar', '8000',
            '-f', 's16le',
            '-',
          ], { timeout: 0 }, { logCli: false });
          audioCues = analyzeCodAudioCues(audioStdout, sampleInterval, frames.length);
        } catch (err) {
          console.warn('Unable to analyze COD Assist audio cues', err);
        }
      }

      const cues: CodFrameCues[] = [];

      try {
        for (let index = 0; index < frames.length; index += 1) {
          const frame = frames[index];
          if (frame == null) continue;
          if (index % 10 === 0) setCodDeathScanStatus(t('COD Assist: OCR scanning {{fileName}} frame {{current}} / {{total}}', { fileName: scanFileName, current: index + 1, total: frames.length }));
          // eslint-disable-next-line no-await-in-loop
          cues.push(await analyzeCodDeathFrame(frame, index * sampleInterval, ocrWorker));
        }
      } finally {
        await ocrWorker.terminate();
      }

      const { deathMarkers, finalKillcamMarkers } = findCodDeathMarkersFromCues(cues, audioCues);
      const markers = deathMarkers
        .map((time) => Math.max(0, Math.min(time, scanFileDuration)))
        .sort((a, b) => a - b);
      const finalMarkers = finalKillcamMarkers
        .map((time) => Math.max(0, Math.min(time, scanFileDuration)))
        .sort((a, b) => a - b);
      let debugReportPath: string | undefined;
      try {
        debugReportPath = await saveCodAssistDebugReport(scanFilePath, buildCodAssistDebugReport({
          filePath: scanFilePath,
          fileDuration: scanFileDuration,
          sampleInterval,
          cues,
          audioCues,
          deathMarkers: markers,
          finalKillcamMarkers: finalMarkers,
        }));
      } catch (err) {
        console.warn('Unable to save COD Assist debug report', err);
      }

      await saveCodMarkerData(scanFilePath, { markers, finalKillcamMarkers: finalMarkers, visible: true });
      if (currentFilePathRef.current === scanFilePath) {
        setCodDeathMarkerFilePath(scanFilePath);
        setCodDeathMarkers(markers);
        setCodFinalKillcamMarkers(finalMarkers);
        setCodDeathMarkersVisible(true);
      }
      showNotification({
        icon: markers.length > 0 || finalMarkers.length > 0 ? 'success' : 'info',
        text: markers.length > 0 || finalMarkers.length > 0
          ? t('COD Assist finished {{fileName}}: {{deathCount}} deaths and {{finalCount}} final killcams. Debug report: {{debugReportPath}}', { fileName: scanFileName, deathCount: markers.length, finalCount: finalMarkers.length, debugReportPath: debugReportPath ?? t('not saved') })
          : t('COD Assist finished {{fileName}}: no likely deaths or final killcams. Debug report: {{debugReportPath}}', { fileName: scanFileName, debugReportPath: debugReportPath ?? t('not saved') }),
      });
    } catch (err) {
      handleError({ err });
    }
  }, [handleError, showNotification, t]);

  const findCodDeaths = useCallback(() => {
    if (!filePath || !hasVideo || !isDurationValid(fileDuration)) return;

    if (codDeathScanActiveFilePath === filePath || codDeathScanQueue.some((job) => job.filePath === filePath)) {
      showNotification({ icon: 'info', text: t('COD Assist already has {{fileName}} in the scan queue.', { fileName: basename(filePath) }) });
      return;
    }

    const job = {
      filePath,
      fileDuration,
      hasAudio,
      fileName: basename(filePath),
    };

    setCodDeathScanQueue((queue) => [...queue, job]);
    showNotification({
      icon: 'info',
      text: codDeathScanRunning || codDeathScanQueue.length > 0
        ? t('Queued COD Assist scan for {{fileName}}.', { fileName: job.fileName })
        : t('Started COD Assist scan for {{fileName}}.', { fileName: job.fileName }),
    });
  }, [codDeathScanActiveFilePath, codDeathScanQueue, codDeathScanRunning, fileDuration, filePath, hasAudio, hasVideo, showNotification, t]);

  useEffect(() => {
    if (codDeathScanRunning || codDeathScanQueue.length === 0) return;

    const [nextJob] = codDeathScanQueue;
    if (nextJob == null) return;

    setCodDeathScanQueue((queue) => queue.slice(1));
    setCodDeathScanRunning(true);
    setCodDeathScanActiveFilePath(nextJob.filePath);

    void runCodDeathScan(nextJob).finally(() => {
      setCodDeathScanRunning(false);
      setCodDeathScanActiveFilePath(undefined);
      setCodDeathScanStatus(undefined);
    });
  }, [codDeathScanQueue, codDeathScanRunning, runCodDeathScan]);

  const toggleCodDeathMarkersVisible = useCallback(() => {
    setCodDeathMarkersVisible((visible) => !visible);
  }, []);

  const clearCodDeathMarkers = useCallback(() => {
    setCodDeathMarkers([]);
    setCodFinalKillcamMarkers([]);
  }, []);

  const toggleCodDeathMarkerRemoveMode = useCallback(() => {
    setCodDeathMarkerRemoveMode((removeMode) => !removeMode);
  }, []);

  const removeCodMarker = useCallback((type: 'death' | 'finalKillcam', time: number) => {
    if (type === 'death') {
      setCodDeathMarkers((markers) => markers.filter((marker) => Math.abs(marker - time) > 0.001));
    } else {
      setCodFinalKillcamMarkers((markers) => markers.filter((marker) => Math.abs(marker - time) > 0.001));
    }
  }, []);

  useEffect(() => {
    if (filePath == null) return undefined;
    let cancelled = false;
    void readCodMarkerData(filePath).then((savedData) => {
      if (cancelled) return;
      const validTimes = (times: number[]) => times.filter((time) => Number.isFinite(time) && time >= 0 && (fileDuration == null || time <= fileDuration)).sort((a, b) => a - b);
      setCodDeathMarkerFilePath(filePath);
      setCodDeathMarkers(validTimes(savedData.markers));
      setCodFinalKillcamMarkers(validTimes(savedData.finalKillcamMarkers));
      setCodDeathMarkersVisible(savedData.visible);
    }).catch((err) => { if (!cancelled) console.error('Failed to load saved COD markers', err); });
    return () => { cancelled = true; };
  }, [fileDuration, filePath]);

  useEffect(() => {
    if (filePath == null || codDeathMarkerFilePath !== filePath) return;
    void saveCodMarkerData(filePath, { markers: codDeathMarkers, finalKillcamMarkers: codFinalKillcamMarkers, visible: codDeathMarkersVisible }).catch((err) => console.error('Failed to save COD markers', err));
  }, [codDeathMarkerFilePath, codDeathMarkers, codDeathMarkersVisible, codFinalKillcamMarkers, filePath]);

  const shouldShowKeyframes = keyframesEnabled && hasVideo && calcShouldShowKeyframes(zoomedDuration);
  const shouldShowWaveform = calcShouldShowWaveform(zoomedDuration) || overviewWaveform != null;

  const areWeCutting = useMemo(() => segmentsToExport.some(({ start, end }) => isCuttingStart(start) || isCuttingEnd(end, fileDuration)), [fileDuration, segmentsToExport]);
  const needSmartCut = areWeCutting && enableSmartCut;
  const isEncoding = needSmartCut || lossyMode != null;

  const {
    concatFiles, html5ifyDummy, cutMultiple, concatCutSegments, html5ify, fixInvalidDuration, decimate, extractStreams, tryDeleteFiles,
  } = useFfmpegOperations({ filePath, treatInputFileModifiedTimeAsStart, treatOutputFileModifiedTimeAsStart, isEncoding, lossyMode, enableOverwriteOutput, outputPlaybackRate, cutFromAdjustmentFrames, cutToAdjustmentFrames, appendLastCommandsLog, encCustomBitrate: encBitrate, appendFfmpegCommandLog, ffmpegHwaccel });

  const { previewFilePath, setPreviewFilePath, usingDummyVideo, setUsingDummyVideo, userHtml5ifyCurrentFile, convertFormatBatch, html5ifyAndLoad, html5ifyAndLoadWithPreferences } = useHtml5ify({
    filePath, hasVideo, hasAudio, workingRef, setWorking, ensureWritableOutDir, customOutDir, batchFiles, enableAutoHtml5ify, setProgress, html5ify, html5ifyDummy, withErrorHandling, showGenericDialog,
  });

  const compatPlayerRequired = (
    // if user selected an explicit video or audio stream, and the html5 player does not have any track index corresponding to the selected stream index
    (
      (activeVideoStreamIndex != null || activeAudioStreamIndexes.size === 1)
      && videoRef.current != null
      && !canHtml5PlayerPlayStreams(videoRef.current, activeVideoStreamIndex, [...activeAudioStreamIndexes][0])
    )
    // or if selected multiple audio streams (html5 video element doesn't support that)
    || activeAudioStreamIndexes.size > 1
  );
  // if user selected a rotation, but they might want to turn off the rotation preview
  // but allow the user to disable
  const compatPlayerWanted = (isRotationSet && !hideCompatPlayer)
    || usingDummyVideo;

  const compatPlayerEnabled = (compatPlayerRequired || compatPlayerWanted) && (activeVideoStream != null || activeAudioStreams.length > 0);
  const [compatPreviewReadyPath, setCompatPreviewReadyPath] = useState<string>();
  const compatPreviewReady = compatPreviewReadyPath === filePath;
  const handleCompatPreviewReady = useCallback(() => {
    setCompatPreviewReadyPath(filePath);
    diagnosticLog('loadMedia.previewPlayable', { path: filePath });
  }, [diagnosticLog, filePath]);

  useEffect(() => {
    // Reset the user preference when we go from not having compat player to having it
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (compatPlayerEnabled) setHideCompatPlayer(false);
  }, [compatPlayerEnabled]);

  const handleCompatPreviewFailed = useCallback(async () => {
    if (filePath == null || !usingDummyVideo || workingRef.current || compatPreviewFallbackPathRef.current === filePath) return;

    compatPreviewFallbackPathRef.current = filePath;

    try {
      setWorking({ text: i18n.t('Creating compatible preview') });
      await withErrorHandling(async () => {
        await html5ifyAndLoad(customOutDir, filePath, hasAudio ? 'slow-audio' : 'slow', hasVideo, hasAudio);
      }, i18n.t('Failed to create compatible preview. Try converting to supported format manually.'));
    } finally {
      setWorking(undefined);
    }
  }, [customOutDir, filePath, hasAudio, hasVideo, html5ifyAndLoad, setWorking, usingDummyVideo, withErrorHandling, workingRef]);

  const shouldShowPlaybackStreamSelector = videoStreams.length > 0 || audioStreams.length > 0 || (subtitleStreams.length > 0 && !compatPlayerEnabled);

  const usingPreviewFile = !!previewFilePath;
  const playbackFilePath = previewFilePath || playbackMediaFilePath;
  const pendingPlaybackCopyUri = !usingPreviewFile && playbackCopy == null ? playbackCopyRestoreRef.current?.uri : undefined;
  const playbackCopyCoverUri = playbackCopyCover?.uri ?? pendingPlaybackCopyUri;
  const fileUri = useMemo(() => {
    if (!playbackFilePath) return ''; // Setting video src="" prevents memory leak in chromium
    // Open only the prepared stream; loading the original first initializes the decoder twice.
    if (!usingPreviewFile && currentPlaybackSource == null && directPlaybackPath !== filePath) return '';
    const uri = !usingPreviewFile && currentPlaybackSource != null ? currentPlaybackSource.uri : pathToFileURL(playbackFilePath).href;
    // https://github.com/mifi/lossless-cut/issues/1674
    if (cacheBuster !== 0) {
      const qs = new URLSearchParams();
      qs.set('t', String(cacheBuster));
      return `${uri}${uri.includes('?') ? '&' : '?'}${qs.toString()}`;
    }
    return uri;
  }, [cacheBuster, currentPlaybackSource, directPlaybackPath, filePath, playbackFilePath, usingPreviewFile]);

  useEffect(() => {
    let cancelled = false;
    let preparedSource: PreparedPlaybackSource | undefined;
    let claimedEntry: BufferedPlayer | undefined;

    setPlaybackCopy(undefined);
    setDirectPlaybackPath(undefined);
    setPlaybackCopyCover(undefined);
    playbackCopyPendingRef.current = filePath != null;
    if (playbackCopyCoverTimerRef.current != null) clearTimeout(playbackCopyCoverTimerRef.current);

    if (filePath == null) {
      playbackCopyPendingRef.current = false;
      return undefined;
    }

    (async () => {
      try {
        const cacheStartedAt = performance.now();
        claimedEntry = playbackBuffers.take(filePath);
        const streamResult = await claimedEntry.promise;
        if (streamResult.url != null && streamResult.token != null) {
          preparedSource = { sourcePath: filePath, uri: streamResult.url, streamToken: streamResult.token, bufferEntry: claimedEntry };
          if (!claimedEntry.video.error && claimedEntry.video.getAttribute('src') === streamResult.url) {
            preparedSource.video = claimedEntry.video;
            diagnosticLog('preload.playerAdopted', { path: filePath, readyState: claimedEntry.video.readyState });
          }
          diagnosticLog('playbackStream.success', { durationMs: Math.round(performance.now() - cacheStartedAt) });
        } else if (enablePlaybackCopyFallback) {
          playbackBuffers.release(claimedEntry);
          const tempDir = pathJoin(electronRemote.app.getPath('temp'), 'LosslessCut-ZKP-playback-cache');
          await mkdir(tempDir, { recursive: true });
          const playbackCachePath = pathJoin(tempDir, `${Date.now()}-${Math.random().toString(36).slice(2)}${extname(filePath)}`);
          await copyFile(filePath, playbackCachePath);
          preparedSource = { sourcePath: filePath, path: playbackCachePath, uri: pathToFileURL(playbackCachePath).href };
          diagnosticLog('playbackCache.copyFallback.success', { durationMs: Math.round(performance.now() - cacheStartedAt) });
        } else {
          playbackBuffers.release(claimedEntry);
          diagnosticLog('playbackStream.unavailable', { errorCode: streamResult.errorCode, message: streamResult.errorMessage });
          if (!cancelled) setDirectPlaybackPath(filePath);
          return;
        }

        if (cancelled) {
          if (preparedSource.bufferEntry != null) playbackBuffers.release(preparedSource.bufferEntry);
          else if (preparedSource.streamToken != null) await releasePlaybackStream(preparedSource.streamToken);
          else if (preparedSource.path != null) await rm(preparedSource.path, { force: true });
          return;
        }

        setPlaybackCopy(preparedSource);
      } catch (err) {
        if (claimedEntry != null) playbackBuffers.release(claimedEntry);
        console.error('Failed to prepare movable playback', err);
        diagnosticLog('playbackCache.error', { message: err instanceof Error ? err.message : String(err) });
        if (!cancelled) {
          setPlaybackCopy(undefined);
          setDirectPlaybackPath(filePath);
        }
      } finally {
        if (!cancelled) {
          playbackCopyPendingRef.current = false;
        }
      }
    })();

    return () => {
      cancelled = true;
      playbackCopyPendingRef.current = false;
      playbackCopyRestoreRef.current = undefined;
      setPlaybackCopyCover(undefined);
      if (playbackCopyCoverTimerRef.current != null) clearTimeout(playbackCopyCoverTimerRef.current);
      if (preparedSource?.bufferEntry != null) {
        playbackBuffers.release(preparedSource.bufferEntry);
      } else if (preparedSource?.streamToken != null) {
        void releasePlaybackStream(preparedSource.streamToken).catch((err) => console.error('Failed to close playback stream', err));
      } else if (preparedSource?.path != null) {
        void rm(preparedSource.path, { force: true }).catch((err) => console.error('Failed to remove temporary playback copy', err));
      }
    };
  }, [commandedTimeRef, diagnosticLog, enablePlaybackCopyFallback, filePath, playbackBuffers, playbackRateRef, playingRef, videoRef]);

  const beginVideoTransition = useCallback((targetPath: string) => {
    const video = videoRef.current;
    const canvas = videoTransitionCanvasRef.current;
    if (video == null || canvas == null || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || video.videoWidth <= 0 || video.videoHeight <= 0) return false;

    try {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const context = canvas.getContext('2d');
      if (context == null) return false;
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      if (videoTransitionHideTimerRef.current != null) clearTimeout(videoTransitionHideTimerRef.current);
      videoTransitionStartedAtRef.current = performance.now();
      videoTransitionTargetPathRef.current = targetPath;
      setVideoTransitionCapture((previous) => ({ count: previous.count + 1, width: canvas.width, height: canvas.height }));
      setVideoTransitionCoverVisible(true);
      return true;
    } catch (err) {
      console.warn('Failed to retain the previous video frame', err);
      return false;
    }
  }, [videoRef]);

  const finishVideoTransition = useCallback(() => {
    if (videoTransitionHideTimerRef.current != null) clearTimeout(videoTransitionHideTimerRef.current);
    const minimumVisibleMs = 80;
    const delay = Math.max(0, minimumVisibleMs - (performance.now() - videoTransitionStartedAtRef.current));
    videoTransitionHideTimerRef.current = setTimeout(() => setVideoTransitionCoverVisible(false), delay);
  }, []);

  const cancelVideoTransition = useCallback(() => {
    if (videoTransitionHideTimerRef.current != null) clearTimeout(videoTransitionHideTimerRef.current);
    videoTransitionTargetPathRef.current = undefined;
    setVideoTransitionCoverVisible(false);
  }, []);

  const handleVideoTransitionEnd = useCallback(() => {
    if (videoTransitionCoverVisible) return;
    const canvas = videoTransitionCanvasRef.current;
    if (canvas == null) return;
    canvas.width = 0;
    canvas.height = 0;
  }, [videoTransitionCoverVisible]);

  useEffect(() => () => {
    if (videoTransitionHideTimerRef.current != null) clearTimeout(videoTransitionHideTimerRef.current);
  }, []);

  useEffect(() => {
    if (!videoTransitionCoverVisible || filePath !== videoTransitionTargetPathRef.current || !fileUri) return undefined;
    if (compatPlayerEnabled && !compatPreviewReady) return undefined;
    let animationFrame: number | undefined;

    const revealWhenReady = () => {
      const video = videoRef.current;
      if (video != null && video.currentSrc === fileUri && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        finishVideoTransition();
        return;
      }
      animationFrame = requestAnimationFrame(revealWhenReady);
    };
    animationFrame = requestAnimationFrame(revealWhenReady);

    return () => {
      if (animationFrame != null) cancelAnimationFrame(animationFrame);
    };
  }, [compatPlayerEnabled, compatPreviewReady, filePath, fileUri, finishVideoTransition, videoRef, videoTransitionCoverVisible]);

  const resetState = useCallback(({ preserveTransitionCover = false }: { preserveTransitionCover?: boolean } = {}) => {
    console.log('State reset');
    const video = videoRef.current;
    video?.pause();
    setCommandedTime(0);
    if (!preserveTransitionCover) cancelVideoTransition();
    setPlaybackRate(Number(window.localStorage.getItem('llcRememberedPlaybackRate')) || 1);
    setPlaybackCopy(undefined);
    setPlaybackCopyCover(undefined);
    if (playbackCopyCoverTimerRef.current != null) clearTimeout(playbackCopyCoverTimerRef.current);
    playbackCopyPendingRef.current = false;
    playbackCopyRestoreRef.current = undefined;

    // setWorking();
    setPreviewFilePath(undefined);
    setUsingDummyVideo(false);
    setPlaying(false);
    playingRef.current = false;
    setPlaybackMode(undefined);
    setFileDuration(undefined);
    cutSegmentsHistory.history[0] = []; // in case we have exceeded capacity
    cutSegmentsHistory.go(0);
    setDetectedFileFormat(undefined);
    setRotation(360);
    setProgress(undefined);
    setStartTimeOffset(0);
    setFilePath(undefined);
    setExternalFilesMeta({});
    setParamsByFile(new Map());
    setDetectedFps(getDefaultDetectedFps());
    setMainFileMeta(undefined);
    setCopyStreamIdsByFile({});
    setStreamsSelectorShown(false);
    setZoom(1);
    setThumbnails([]);
    setShortestFlag(false);
    setZoomWindowStartTime(0);
    setSubtitlesByStreamId({});
    setActiveAudioStreamIndexes(new Set());
    setActiveVideoStreamIndex(undefined);
    setActiveSubtitleStreamIndex(undefined);
    setHideCompatPlayer(false);
    setExportConfirmOpen(false);
    setOutputPlaybackRateState(1);
    setCurrentFileExportCount(0);
    setCodDeathMarkers([]);
    setCodFinalKillcamMarkers([]);
    setCodDeathMarkersVisible(true);
    setCodDeathMarkerFilePath(undefined);
    setCodDeathMarkerRemoveMode(false);
  }, [cancelVideoTransition, videoRef, setCommandedTime, setPlaybackRate, setPreviewFilePath, setUsingDummyVideo, setPlaying, playingRef, setPlaybackMode, cutSegmentsHistory, setDetectedFileFormat, setCopyStreamIdsByFile, setThumbnails, setSubtitlesByStreamId, setOutputPlaybackRateState]);


  const showNotNativelySupportedMessage = useCallback(() => {
    showNotification({ timer: 13000, text: i18n.t('File is not natively supported. Preview playback may be slow and of low quality, but the final export will be lossless. You may convert the file from the menu for a better preview.') });
  }, [showNotification]);

  const showPreviewFileLoadedMessage = useCallback((fileName: string) => {
    showNotification({ icon: 'info', text: i18n.t('Loaded existing preview file: {{ fileName }}', { fileName }) });
  }, [showNotification]);

  const handleHideCompatPlayerClick = useCallback(() => {
    setHideCompatPlayer(true);
    setPreviewFilePath(undefined);
    setUsingDummyVideo(false);
  }, [setHideCompatPlayer, setPreviewFilePath, setUsingDummyVideo]);

  const { captureFrameFromTag, captureFrameFromFfmpeg, captureFrameToClipboard, captureFramesRange } = useFrameCapture({ appendFfmpegCommandLog, formatTimecode, treatInputFileModifiedTimeAsStart, treatOutputFileModifiedTimeAsStart, fileDuration });

  const getNewJumpIndex = (oldIndex: number, direction: -1 | 1) => Math.max(oldIndex + direction, 0);

  const jumpSeg = useCallback((params: ({ abs: number } | { rel: -1 | 1 }) & { seek?: true }) => {
    const clamp = (v: number) => Math.max(0, Math.min(v, cutSegments.length - 1));

    const seek = (index: number) => {
      if (params.seek && cutSegments[index]) seekAbs(cutSegments[index].start);
    };

    if ('abs' in params) {
      const index = clamp(params.abs);
      setCurrentSegIndex(index);
      seek(index);
    } else {
      setCurrentSegIndex((old) => {
        const index = clamp(getNewJumpIndex(old, params.rel));
        seek(index);
        return index;
      });
    }
  }, [cutSegments, seekAbs, setCurrentSegIndex]);

  const togglePlay = useCallback(({ resetPlaybackRate, requestPlaybackMode }: { resetPlaybackRate?: boolean, requestPlaybackMode?: PlaybackMode } | undefined = {}) => {
    if (requestPlaybackMode != null) setPlaybackMode(requestPlaybackMode);

    const video = videoRef.current;
    const videoIsActuallyPlaying = video != null && !video.paused && !video.ended;
    if (playingRef.current && videoIsActuallyPlaying) {
      pause();
      return;
    }

    if (playingRef.current && !videoIsActuallyPlaying) {
      playingRef.current = false;
      setPlaying(false);
    }

    // If we are using a special playback mode, we might need to do more:
    if (playbackModeRef.current != null) {
      const selectedSegmentsWithoutMarkers = filterNonMarkers(selectedSegments);
      const selectedSegmentAtCursor = selectedSegmentsWithoutMarkers.find((selectedSegment) => selectedSegment.segId === segmentAtCursorRef.current?.segId);
      const isSomeSegmentAtCursor = selectedSegmentAtCursor != null && commandedTimeRef.current != null && selectedSegmentAtCursor.end != null && selectedSegmentAtCursor.end - commandedTimeRef.current > 0.1;
      if (!isSomeSegmentAtCursor) { // if a segment is already at cursor, don't do anything
        // if no segment at cursor, and looping playback mode, continue looping
        if (playbackModeRef.current === 'play-selected-segments' || playbackModeRef.current === 'loop-selected-segments') {
          const firstSelectedSegment = selectedSegmentsWithoutMarkers[0];
          if (firstSelectedSegment != null) {
            const index = cutSegments.findIndex((segment) => segment.segId === firstSelectedSegment.segId);
            if (index !== -1) setCurrentSegIndex(index);
            seekAbs(firstSelectedSegment.start);
          }
        } else if (currentCutSeg != null) {
          // for all other playback modes, seek to start of current segment
          seekAbs(currentCutSeg.start);
        }
      }
    }
    play(resetPlaybackRate);
  }, [setPlaybackMode, playingRef, videoRef, playbackModeRef, play, pause, selectedSegments, commandedTimeRef, currentCutSeg, cutSegments, setCurrentSegIndex, seekAbs, setPlaying]);

  const onTimeUpdate = useCallback<ReactEventHandler<HTMLVideoElement>>((e) => {
    const { currentTime } = e.currentTarget;
    if (playerTime === currentTime) return;
    setPlayerTime(currentTime);

    const segmentsAtCursorIndexes = findSegmentsAtCursor(commandedTimeRef.current);
    const firstSegmentAtCursorIndex = segmentsAtCursorIndexes[0];
    const playingSegment = firstSegmentAtCursorIndex != null ? cutSegments[firstSegmentAtCursorIndex] : undefined;

    if (playbackModeRef.current != null && playingRef.current && playingSegment && playingSegment.end != null) {
      const nextAction = getPlaybackAction({ playbackMode: playbackModeRef.current, currentTime, playingSegment: { start: playingSegment.start, end: playingSegment.end } });

      const exit = () => {
        setPlaybackMode(undefined);
        pause();
      };

      if (nextAction != null) {
        console.log(nextAction);
        if (nextAction.nextSegment) {
          const selectedSegmentsWithoutMarkers = filterNonMarkers(selectedSegments);

          const index = selectedSegmentsWithoutMarkers.findIndex((selectedSegment) => selectedSegment.segId === playingSegment.segId);
          let newSelectedSegmentIndex = getNewJumpIndex(index !== -1 ? index : 0, 1);
          if (newSelectedSegmentIndex > selectedSegmentsWithoutMarkers.length - 1) {
            // have reached end of last segment
            if (playbackModeRef.current === 'loop-selected-segments') newSelectedSegmentIndex = 0; // start over
            else if (playbackModeRef.current === 'play-selected-segments') exit();
          }
          const nextSelectedSegment = selectedSegmentsWithoutMarkers[newSelectedSegmentIndex];
          if (nextSelectedSegment != null) {
            seekAbs(nextSelectedSegment.start);
            const newIndex = cutSegments.findIndex((segment) => segment.segId === nextSelectedSegment.segId);
            if (newIndex !== -1) setCurrentSegIndex(newIndex);
          }
        }
        if (nextAction.seekTo != null) {
          seekAbs(nextAction.seekTo);
          if (playbackModeRef.current === 'loop-segment' || playbackModeRef.current === 'loop-segment-start-end') {
            play();
          }
        }
        if (nextAction.exit) {
          exit();
        }
      }
    }
  }, [commandedTimeRef, cutSegments, findSegmentsAtCursor, pause, play, playbackModeRef, playerTime, playingRef, seekAbs, selectedSegments, setCurrentSegIndex, setPlaybackMode, setPlayerTime]);

  const closeFileWithConfirm = useCallback(async () => {
    if (!isFileOpened || workingRef.current) return;

    if (askBeforeClose && !(await confirmDialog({ focusConfirm: true, description: i18n.t('Are you sure you want to close the current file?') }))) return;

    clearWarmVideos();
    setFolderPlaylistDirectory(undefined);
    setFolderPlaylistFiles([]);
    resetState();
    clearSegments();
  }, [isFileOpened, workingRef, askBeforeClose, confirmDialog, clearWarmVideos, resetState, clearSegments]);

  const closeBatch = useCallback(async () => {
    if (askBeforeClose && !(await confirmDialog({ focusConfirm: true, description: i18n.t('Are you sure you want to close the loaded batch of files?') }))) return;
    setBatchFiles([]);
    setSelectedBatchFiles([]);
  }, [askBeforeClose, confirmDialog]);

  const batchListRemoveFile = useCallback((path: string | undefined, removeSelected = false) => {
    setBatchFiles((existingBatch) => {
      const index = existingBatch.findIndex((existingFile) => existingFile.path === path);
      if (index === -1) return existingBatch;

      const pathsToRemove = removeSelected && path != null && selectedBatchFiles.includes(path) ? new Set(selectedBatchFiles) : new Set([path]);
      const newBatch = existingBatch.filter((existingFile) => !pathsToRemove.has(existingFile.path));
      const newItemAtIndex = newBatch[Math.min(index, newBatch.length - 1)];
      if (newItemAtIndex != null) setSelectedBatchFiles([newItemAtIndex.path]);
      else setSelectedBatchFiles([]);
      return newBatch;
    });
  }, [selectedBatchFiles]);

  const commonSettings = useMemo(() => {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { keyBindings: _keyBindings, ...rest } = allUserSettings.settings;
    return { ...rest, ffmpegVersion: ffmpegInfo?.program_version.version };
  }, [allUserSettings]);

  const openSendReportDialogWithState = useCallback(async (err?: unknown) => {
    const state = {
      ...commonSettings,

      filePath,
      fileFormat,
      externalFilesMeta,
      mainStreams,
      copyStreamIdsByFile,
      cutSegments: cutSegments.map((s) => ({ start: s.start, end: s.end })),
      mainFileFormat,
      rotation,
      shortestFlag,
      effectiveExportMode,
    };

    openSendReportDialog({ err, state });
  }, [commonSettings, copyStreamIdsByFile, cutSegments, effectiveExportMode, externalFilesMeta, fileFormat, filePath, mainFileFormat, mainStreams, rotation, shortestFlag]);

  const openSendConcatReportDialogWithState = useCallback(async (err: unknown, reportState?: object) => {
    const state = { ...commonSettings, ...reportState };
    openSendReportDialog({ err, state });
  }, [commonSettings]);

  const handleExportFailed = useCallback(async (err: unknown) => {
    if (err instanceof UserFacingError) {
      errorToast(err.message);
      return;
    }
    const sendErrorReport = await showExportFailedDialog({ fileFormat, safeOutputFileName });
    if (sendErrorReport) openSendReportDialogWithState(err);
  }, [fileFormat, safeOutputFileName, openSendReportDialogWithState]);

  const handleConcatFailed = useCallback(async (err: unknown, reportState: object) => {
    if (err instanceof UserFacingError) {
      errorToast(err.message);
      return;
    }
    const sendErrorReport = await showConcatFailedDialog({ fileFormat });
    if (sendErrorReport) openSendConcatReportDialogWithState(err, reportState);
  }, [fileFormat, openSendConcatReportDialogWithState]);

  const generateCutFileNames = useCallback(async (template: string) => {
    invariant(fileFormat != null && outputDir != null && filePath != null);
    return generateCutFileNamesRaw({ fileDuration, exportCount, currentFileExportCount, segmentsToExport, template, formatTimecode, isCustomFormatSelected, fileFormat, sourceFile: { path: filePath, ...mainFileMeta }, outputDir, safeOutputFileName, maxLabelLength, outputFileNameMinZeroPadding });
  }, [currentFileExportCount, exportCount, fileDuration, fileFormat, filePath, formatTimecode, isCustomFormatSelected, mainFileMeta, maxLabelLength, outputDir, outputFileNameMinZeroPadding, safeOutputFileName, segmentsToExport]);

  const generateCutMergedFileNames = useCallback(async (template: string) => {
    invariant(fileFormat != null && outputDir != null && filePath != null);
    return generateCutMergedFileNamesRaw({ template, isCustomFormatSelected, fileFormat, sourceFile: { path: filePath, ...mainFileMeta }, outputDir, safeOutputFileName, maxLabelLength, exportCount, currentFileExportCount, segLabels: segmentsToExport.map((seg) => seg.name ?? '') });
  }, [currentFileExportCount, exportCount, fileFormat, filePath, isCustomFormatSelected, mainFileMeta, maxLabelLength, outputDir, safeOutputFileName, segmentsToExport]);

  const generateMergedFileNames = useCallback(async (params: GenerateMergedOutFileNamesParams) => (
    generateMergedFileNamesRaw({ ...params, isCustomFormatSelected, safeOutputFileName, maxLabelLength, exportCount })
  ), [exportCount, isCustomFormatSelected, maxLabelLength, safeOutputFileName]);

  const userConcatFiles = useCallback(async ({ paths, includeAllStreams, streams, fileFormat: outFormat, clearBatchFilesAfterConcat, generatedFileNames }: {
    paths: string[],
    includeAllStreams: boolean,
    streams: FFprobeStream[],
    fileFormat: string,
    clearBatchFilesAfterConcat: boolean,
    generatedFileNames: GeneratedOutFileNames,
  }) => {
    if (workingRef.current) return;

    const firstPath = paths[0];
    if (!firstPath) return;

    try {
      // need to ensure the output dir is writable, because the user might not yet have opened a file, and so MAS might not yet have access to write the dir
      const newCustomOutDir = await ensureWritableOutDir({ inputPath: firstPath, outDir: customOutDir });
      if (newCustomOutDir !== customOutDir) {
        // throw user back to the concat dialog because now things might have changed (which could affect overwriting files etc!)
        // also if the user cancels the dialog, `DirectoryAccessDeclinedError` will be thrown and we will return (see catch below)
        return;
      }

      // only after ensuring out dir access, we can close the concat dialog
      setConcatDialogOpen(false);
      setWorking({ text: i18n.t('Merging') });

      const warnings = new Set<string>(undefined);
      const notices = new Set<string>();

      const { fileNames, problems } = generatedFileNames;
      if (problems.error != null) {
        console.warn('Merged file name invalid, using default instead', fileNames[0]);
        warnings.add(problems.error);
        warnings.add(t('Fell back to default output file name'));
      }

      const outDir = getOutDir(customOutDir, firstPath);

      const [fileName] = fileNames;
      invariant(fileName != null);
      const outPath = getOutPath({ customOutDir, filePath: firstPath, fileName });

      const chaptersFromSegments = segmentsToChapters || preserveChapters
        ? await createChaptersFromSegments({ paths, defaultChapterNames: segmentsToChapters ? paths.map((path) => parsePath(path).name) : undefined, useFileChapters: preserveChapters })
        : undefined;

      const inputSize = sum(await readFileSizes(paths));

      // console.log('merge', paths);
      const metadataFromPath = paths[0];
      invariant(metadataFromPath != null);

      await maybeMkDeepOutDir({ outputDir: outDir, fileOutPath: outPath });

      const { haveExcludedStreams } = await concatFiles({ paths, outPath, outDir, outFormat, metadataFromPath, includeAllStreams, streams, ffmpegExperimental, onProgress: setProgress, preserveMovData, movFastStart, preserveMetadataOnMerge, chapters: chaptersFromSegments });

      const outputSize = await readFileSize(outPath); // * 1.06; // testing:)
      const sizeCheckResult = checkFileSizes(inputSize, outputSize);
      if (sizeCheckResult != null) warnings.add(sizeCheckResult);

      if (clearBatchFilesAfterConcat) closeBatch();
      if (!includeAllStreams && haveExcludedStreams) notices.add(i18n.t('Some extra tracks have been discarded. You can change this option before merging.'));
      if (!enableOverwriteOutput) warnings.add(i18n.t('Overwrite output setting is disabled and some files might have been skipped.'));

      if (!hideAllNotifications) {
        showOsNotification(i18n.t('Merge finished'));
        openConcatFinishedDialog({ filePath: outPath, notices: [...notices], warnings: [...warnings] });
      }
    } catch (err) {
      if (err instanceof DirectoryAccessDeclinedError || isAbortedError(err)) return;

      showOsNotification(i18n.t('Failed to merge'));

      if (isExecaError(err)) {
        console.log('stdout:', getStdioString(err.stdout));
        console.error('stderr:', getStdioString(err.stderr));

        if (isOutOfSpaceError(err)) {
          showDiskFull();
          return;
        }
        if (isMuxNotSupported(err)) {
          showMuxNotSupported();
          return;
        }
      }

      if (err instanceof OutputNotWritableError) {
        showOutputNotWritable();
        return;
      }

      const reportState = { includeAllStreams, streams, outFormat, clearBatchFilesAfterConcat };
      handleConcatFailed(err, reportState);
    } finally {
      setWorking(undefined);
      setProgress(undefined);
    }
  }, [workingRef, ensureWritableOutDir, customOutDir, setWorking, segmentsToChapters, preserveChapters, concatFiles, ffmpegExperimental, preserveMovData, movFastStart, preserveMetadataOnMerge, closeBatch, enableOverwriteOutput, hideAllNotifications, t, showOsNotification, openConcatFinishedDialog, handleConcatFailed]);

  const getNextFolderPlaylistPath = useCallback((path: string | undefined) => {
    if (path == null || folderPlaylistFiles.length < 2) return undefined;
    const currentIndex = folderPlaylistFiles.findIndex((folderPlaylistFile) => folderPlaylistFile.path === path);
    if (currentIndex === -1) return undefined;

    return folderPlaylistFiles[currentIndex + 1]?.path ?? folderPlaylistFiles[currentIndex - 1]?.path;
  }, [folderPlaylistFiles]);

  const getNextFolderPlaylistPathAfterRemoving = useCallback((path: string | undefined, pathsToRemove: Set<string>) => {
    if (path == null) return undefined;
    const currentIndex = folderPlaylistFiles.findIndex((folderPlaylistFile) => folderPlaylistFile.path === path);
    if (currentIndex === -1) return undefined;

    const nextFile = folderPlaylistFiles.slice(currentIndex + 1).find((folderPlaylistFile) => !pathsToRemove.has(folderPlaylistFile.path))
      ?? [...folderPlaylistFiles.slice(0, currentIndex)].reverse().find((folderPlaylistFile) => !pathsToRemove.has(folderPlaylistFile.path));

    return nextFile?.path;
  }, [folderPlaylistFiles]);

  const deleteFolderPlaylistFiles = useCallback(async (paths: string[]) => {
    if (paths.length === 0 || workingRef.current) return;

    const pathsToDelete = [...new Set(paths)];
    const pathsToDeleteSet = new Set(pathsToDelete);
    const folderPlaylistPathToOpen = pathsToDeleteSet.has(filePath ?? '') ? getNextFolderPlaylistPathAfterRemoving(filePath, pathsToDeleteSet) : undefined;
    diagnosticLog('folderPlaylist.delete.start', { paths: pathsToDelete, currentFileDeleted: pathsToDeleteSet.has(filePath ?? ''), nextPath: folderPlaylistPathToOpen });

    setFolderPlaylistFiles((existingFiles) => existingFiles.filter((existingFile) => !pathsToDeleteSet.has(existingFile.path)));
    setBatchFiles((existingFiles) => existingFiles.filter((existingFile) => !pathsToDeleteSet.has(existingFile.path)));
    setSelectedBatchFiles((existingSelection) => existingSelection.filter((path) => !pathsToDeleteSet.has(path)));

    const deletingCurrentFile = pathsToDeleteSet.has(filePath ?? '');
    if (deletingCurrentFile) suppressVideoErrorToastRef.current = true;

    if (pathsToDeleteSet.has(filePath ?? '')) {
      diagnosticLog('folderPlaylist.delete.resetCurrent');
      resetState();
      clearSegments();
      await new Promise((resolve) => window.setTimeout(resolve, 100));
    }

    try {
      await withErrorHandling(async () => {
        const abortController = new AbortController();
        setWorking({ text: i18n.t('Moving to Recycle Bin'), abortController });
        await deleteFiles({ paths: pathsToDelete, signal: abortController.signal });
      }, i18n.t('Unable to delete file'));

      diagnosticLog('folderPlaylist.delete.trashed', { paths: pathsToDelete });

      if (folderPlaylistPathToOpen != null) {
        setWorking(undefined);
        diagnosticLog('folderPlaylist.delete.openNext.start', { path: folderPlaylistPathToOpen });
        await openFolderPlaylistFileRef.current(folderPlaylistPathToOpen);
        diagnosticLog('folderPlaylist.delete.openNext.success', { path: folderPlaylistPathToOpen });
      }
    } finally {
      setWorking(undefined);
      if (deletingCurrentFile) {
        window.setTimeout(() => {
          suppressVideoErrorToastRef.current = false;
        }, 600);
      }
    }
  }, [clearSegments, diagnosticLog, filePath, getNextFolderPlaylistPathAfterRemoving, resetState, setWorking, withErrorHandling, workingRef]);

  const cleanupFiles = useCallback(async (cleanupChoices2: CleanupChoicesType) => {
    // Store paths before we reset state
    const savedPaths = { previewFilePath, sourceFilePath: filePath, projectFilePath: projectFileSavePath };
    const folderPlaylistPathToOpen = cleanupChoices2.trashSourceFile ? getNextFolderPlaylistPath(savedPaths.sourceFilePath) : undefined;

    if (cleanupChoices2.closeFile) {
      batchListRemoveFile(savedPaths.sourceFilePath);

      // close the file
      resetState();
      clearSegments();
    }

    await withErrorHandling(async () => {
      const abortController = new AbortController();
      setWorking({ text: i18n.t('Cleaning up'), abortController });
      console.log('Cleaning up files', cleanupChoices2);

      const pathsToDelete: string[] = [];
      if (cleanupChoices2.trashTmpFiles && savedPaths.previewFilePath) pathsToDelete.push(savedPaths.previewFilePath);
      if (cleanupChoices2.trashProjectFile && savedPaths.projectFilePath) pathsToDelete.push(savedPaths.projectFilePath);
      if (cleanupChoices2.trashSourceFile && savedPaths.sourceFilePath) pathsToDelete.push(savedPaths.sourceFilePath);

      await deleteFiles({ paths: pathsToDelete, deleteIfTrashFails: cleanupChoices2.deleteIfTrashFails, signal: abortController.signal });
    }, i18n.t('Unable to delete file'));

    if (folderPlaylistPathToOpen != null) {
      setWorking(undefined);
      await openFolderPlaylistFileRef.current(folderPlaylistPathToOpen);
    }
  }, [batchListRemoveFile, clearSegments, filePath, getNextFolderPlaylistPath, previewFilePath, projectFileSavePath, resetState, setWorking, withErrorHandling]);

  const askForCleanupChoices = useCallback(async () => {
    const trashResponse = await openCleanupFilesDialog(cleanupChoices);
    if (trashResponse != null) setCleanupChoices(trashResponse); // Store for next time, if not canceled
    return trashResponse;
  }, [cleanupChoices, openCleanupFilesDialog, setCleanupChoices]);

  const cleanupFilesDialog = useCallback(async () => {
    if (!isFileOpened || workingRef.current) return;

    try {
      const newCleanupChoices = cleanupChoices.askForCleanup ? await askForCleanupChoices() : cleanupChoices;
      // only if not canceled
      if (newCleanupChoices != null) await cleanupFiles(newCleanupChoices);
    } finally {
      setWorking(undefined);
    }
  }, [askForCleanupChoices, cleanupChoices, cleanupFiles, isFileOpened, setWorking, workingRef]);

  const closeExportConfirm = useCallback(() => setExportConfirmOpen(false), []);

  const willMerge = segmentsToExport.length > 1 && autoMerge;

  const onExportConfirm = useCallback(async () => {
    invariant(filePath != null && outputDir != null);

    if (numStreamsToCopy === 0) {
      errorToast(i18n.t('No tracks selected for export'));
      return;
    }

    if (haveInvalidSegs) {
      errorToast(i18n.t('Start time must be before end time'));
      return;
    }

    setStreamsSelectorShown(false);
    setExportConfirmOpen(false);

    if (workingRef.current) return;
    let exportedPaths: string[] | undefined;
    try {
      emitEvent({ eventName: 'export-start', path: filePath });
      setWorking({ text: i18n.t('Exporting') });

      // Special segments-to-chapters mode:
      let chaptersToAdd: Chapter[] | undefined;
      if (segmentsToChaptersOnly) {
        const sortedSegments = sortSegments(segmentsOrInverse.selected);
        if (hasAnySegmentOverlap(sortedSegments)) {
          errorToast(i18n.t('Make sure you have no overlapping segments.'));
          return;
        }
        // matroska supports gaps, so we can use segments directly
        chaptersToAdd = isMatroska(fileFormat) ? sortedSegments : convertSegmentsToChaptersWithGaps(sortedSegments);
      }

      console.log('cutFileTemplate', cutFileTemplateOrDefault);

      const notices = new Set<string>();
      const warnings = new Set<string>();

      let cutFileNames: string[];
      // When deleting merged segments, use the default template so that we e.g. don't risk creating a folder structure
      // https://github.com/mifi/lossless-cut/issues/2637
      if (willMerge && autoDeleteMergedSegments) {
        const generated = await generateCutFileNames(defaultCutFileTemplate);
        cutFileNames = generated.fileNames;
      } else {
        const generated = await generateCutFileNames(cutFileTemplateOrDefault);
        cutFileNames = generated.fileNames;
        if (generated.problems.error != null) {
          console.warn('Output segments file name invalid, using default instead', generated.fileNames);
          warnings.add(generated.problems.error);
          warnings.add(t('Fell back to default output file name'));
        }
      }

      // throw (() => { const err = new Error('test'); err.code = 'ENOENT'; return err; })();
      const outFiles = await cutMultiple({
        outputDir,
        customOutDir,
        outFormat: fileFormat,
        fileDuration,
        rotation: isRotationSet ? effectiveRotation : undefined,
        copyFileStreams,
        allFilesMeta,
        keyframeCut,
        segments: segmentsToExport,
        cutFileNames,
        onProgress: setProgress,
        shortestFlag,
        ffmpegExperimental,
        preserveMetadata,
        preserveMetadataOnMerge,
        preserveMovData,
        preserveChapters,
        movFastStart,
        avoidNegativeTs,
        paramsByFile,
        chapters: chaptersToAdd,
        detectedFps,
        overlayCleanup,
        videoDimensions: mainVideoDimensions,
      });

      let mergedOutFilePath: string | undefined;

      if (willMerge) {
        console.log('cutMergedFileTemplateOrDefault', cutMergedFileTemplateOrDefault);

        setProgress(0);
        setWorking({ text: i18n.t('Merging') });

        const chapterNames = segmentsToChapters && !invertCutSegments ? segmentsToExport.map((s) => s.name) : undefined;

        const { fileNames, problems } = await generateCutMergedFileNames(cutMergedFileTemplateOrDefault);
        if (problems.error != null) {
          console.warn('Merged file name invalid, using default instead', fileNames[0]);
          warnings.add(problems.error);
          warnings.add(t('Fell back to default output file name'));
        }

        const [fileName] = fileNames;
        invariant(fileName != null);
        mergedOutFilePath = getOutPath({ customOutDir, filePath, fileName });

        await concatCutSegments({
          customOutDir,
          outFormat: fileFormat,
          segmentPaths: outFiles.map((f) => f.path),
          ffmpegExperimental,
          preserveMovData,
          movFastStart,
          onProgress: setProgress,
          chapterNames,
          preserveMetadataOnMerge,
          mergedOutFilePath,
        });

        // don't delete existing files that were not created by losslesscut now (due to overwrite disabled) https://github.com/mifi/lossless-cut/issues/2436
        const createdOutFiles = outFiles.flatMap((f) => (f.created ? [f.path] : []));
        if (autoDeleteMergedSegments) await tryDeleteFiles(createdOutFiles);
      }

      if (!enableOverwriteOutput) warnings.add(i18n.t('Overwrite output setting is disabled and some files might have been skipped.'));

      if (!exportConfirmEnabled) notices.add(i18n.t('Export options are not shown. You can enable export options by clicking the icon right next to the export button.'));

      invariant(mainFileFormat != null);
      // https://github.com/mifi/lossless-cut/issues/329
      if (isIphoneHevc(mainFileFormat, mainStreams)) warnings.add(i18n.t('There is a known issue with cutting iPhone HEVC videos. The output file may not work in all players.'));

      // https://github.com/mifi/lossless-cut/issues/280
      if (!ffmpegExperimental && isProblematicAvc1(fileFormat, mainStreams)) warnings.add(i18n.t('There is a known problem with this file type, and the output might not be playable. You can work around this problem by enabling the "Experimental flag" under Settings.'));

      if (exportExtraStreams) {
        try {
          setProgress(undefined); // If extracting extra streams takes a long time, prevent loader from being stuck at 100%
          setWorking({ text: i18n.t('Extracting {{count}} unprocessable tracks', { count: nonCopiedExtraStreams.length }) });
          await extractStreams({ customOutDir, streams: nonCopiedExtraStreams });
          notices.add(i18n.t('Unprocessable streams were exported as separate files.'));
        } catch (err) {
          console.error('Extra stream export failed', err);
          warnings.add(i18n.t('Unable to export unprocessable streams.'));
        }
      }

      if (areWeCutting) notices.add(i18n.t('Cutpoints may be inaccurate.'));

      if (simpleMode && !prefersReducedMotion) shootConfetti({ ticks: 50 });

      if (cleanupChoices.cleanupAfterExport) {
        const newCleanupChoices = cleanupChoices.askForCleanup ? await askForCleanupChoices() : cleanupChoices;
        // only if not canceled
        if (newCleanupChoices) await cleanupFiles(newCleanupChoices);
      }

      // Note: this should be after cleanup, so we don't accidentally open two dialogs at the same time, leading to error *and* success dialog simultaneously https://github.com/mifi/lossless-cut/issues/2609
      const revealPath = willMerge && mergedOutFilePath != null ? mergedOutFilePath : outFiles[0]!.path;
      exportedPaths = willMerge && mergedOutFilePath != null ? [mergedOutFilePath] : outFiles.map(({ path }) => path);
      rememberRecentOutDir(dirname(revealPath));
      if (!hideAllNotifications) {
        showOsNotification(i18n.t('Export finished'));
        openCutFinishedDialog({ filePath: revealPath, warnings: [...warnings], notices: [...notices] });
      }

      setExportCount((c) => c + 1);
      setCurrentFileExportCount((c) => c + 1);
    } catch (err) {
      if (isAbortedError(err)) return;

      showOsNotification(i18n.t('Failed to export'));

      if (isExecaError(err)) {
        console.log('stdout:', getStdioString(err.stdout));
        console.error('stderr:', getStdioString(err.stderr));

        if (isOutOfSpaceError(err)) {
          showDiskFull();
          return;
        }
        if (isMuxNotSupported(err)) {
          showMuxNotSupported();
          return;
        }
      }

      if (err instanceof OutputNotWritableError) {
        showOutputNotWritable();
        return;
      }

      if (err instanceof OutputDirectoryUnavailableError) {
        errorToast(i18n.t('The selected output folder is unavailable. Check that the drive is connected or choose another output folder.'));
        return;
      }

      handleExportFailed(err);
    } finally {
      emitEvent({ eventName: 'export-complete', ...(exportedPaths != null ? { paths: exportedPaths } : {}) });
      setWorking(undefined);
      setProgress(undefined);
    }
  }, [filePath, numStreamsToCopy, haveInvalidSegs, workingRef, setWorking, segmentsToChaptersOnly, cutFileTemplateOrDefault, generateCutFileNames, cutMultiple, outputDir, customOutDir, fileFormat, fileDuration, isRotationSet, effectiveRotation, copyFileStreams, allFilesMeta, keyframeCut, segmentsToExport, shortestFlag, ffmpegExperimental, preserveMetadata, preserveMetadataOnMerge, preserveMovData, preserveChapters, movFastStart, avoidNegativeTs, paramsByFile, detectedFps, overlayCleanup, mainVideoDimensions, willMerge, enableOverwriteOutput, exportConfirmEnabled, mainFileFormat, mainStreams, exportExtraStreams, areWeCutting, simpleMode, prefersReducedMotion, cleanupChoices, hideAllNotifications, segmentsOrInverse.selected, t, cutMergedFileTemplateOrDefault, segmentsToChapters, invertCutSegments, generateCutMergedFileNames, concatCutSegments, autoDeleteMergedSegments, tryDeleteFiles, nonCopiedExtraStreams, extractStreams, askForCleanupChoices, cleanupFiles, showOsNotification, openCutFinishedDialog, handleExportFailed, rememberRecentOutDir]);

  const onExportPress = useCallback(async () => {
    if (!filePath) return;

    if (!exportConfirmEnabled || exportConfirmOpen) {
      await onExportConfirm();
    } else {
      setExportConfirmOpen(true);
      setStreamsSelectorShown(false);
    }
  }, [filePath, exportConfirmEnabled, exportConfirmOpen, onExportConfirm]);

  const captureSnapshot = useCallback(async () => {
    if (!filePath || workingRef.current) return;
    try {
      setWorking({ text: i18n.t('Exporting') });

      await withErrorHandling(async () => {
        const currentTime = getRelevantTime();
        const video = videoRef.current;
        invariant(video != null);
        const usingFfmpeg = usingPreviewFile || captureFrameMethod === 'ffmpeg';
        const outPath = usingFfmpeg
          ? await captureFrameFromFfmpeg({ customOutDir, filePath, time: currentTime, captureFormat, quality: captureFrameQuality })
          : await captureFrameFromTag({ customOutDir, filePath, time: currentTime, captureFormat, quality: captureFrameQuality, video });

        if (simpleMode && !prefersReducedMotion) shootConfetti();
        if (!hideAllNotifications) openExportFinishedDialog({ filePath: outPath, children: <div style={{ wordWrap: 'break-word' }}>{i18n.t('Screenshot captured to:')} {outPath}</div> });
      }, i18n.t('Failed to capture frame'));
    } finally {
      setWorking(undefined);
    }
  }, [filePath, workingRef, setWorking, withErrorHandling, getRelevantTime, videoRef, usingPreviewFile, captureFrameMethod, captureFrameFromFfmpeg, customOutDir, captureFormat, captureFrameQuality, captureFrameFromTag, simpleMode, prefersReducedMotion, hideAllNotifications, openExportFinishedDialog]);

  const shiftAllSegmentTimes = useCallback(async () => {
    const shift = await openShiftSegmentsDialog({ inputPlaceholder: timecodePlaceholder, parseTimecode });
    if (shift == null) return;

    const { startShift, endShift } = shift;
    await modifySelectedSegmentTimes((segment) => {
      const newSegment = { ...segment };
      if (startShift != null) {
        newSegment.start += startShift;
      }
      if (endShift != null && newSegment.end != null) {
        newSegment.end += endShift;
      }
      return newSegment;
    });
  }, [modifySelectedSegmentTimes, openShiftSegmentsDialog, parseTimecode, timecodePlaceholder]);

  const captureSnapshotToClipboard = useCallback(async () => {
    if (!filePath || workingRef.current) return;
    try {
      setWorking({ text: i18n.t('Exporting') });

      await withErrorHandling(async () => {
        const currentTime = getRelevantTime();
        await captureFrameToClipboard({ filePath, time: currentTime, quality: captureFrameQuality });

        if (simpleMode && !prefersReducedMotion) shootConfetti();
        if (!hideAllNotifications) getSwal().toast.fire({ icon: 'info', title: t('Screenshot captured clipboard') });
      }, i18n.t('Failed to capture frame'));
    } finally {
      setWorking(undefined);
    }
  }, [captureFrameQuality, captureFrameToClipboard, filePath, getRelevantTime, hideAllNotifications, prefersReducedMotion, setWorking, simpleMode, t, withErrorHandling, workingRef]);

  const extractSegmentsFramesAsImages = useCallback(async (segments: SegmentBase[]) => {
    if (!filePath || detectedFps == null || workingRef.current || segments.length === 0) return;
    const segmentsNumFrames = segments.reduce((acc, { start, end }) => acc + (end == null ? 1 : (getFrameCount(end - start) ?? 0)), 0);
    // If all segments are markers, we shall export every marker as a file and therefore we don't have to ask user
    const areAllSegmentsMarkers = segments.every((seg) => seg.end == null);
    const captureFramesResponse = areAllSegmentsMarkers
      ? { filter: undefined, estimatedMaxNumFiles: segmentsNumFrames }
      : await askExtractFramesAsImages({ segmentsNumFrames, plural: segments.length > 1, fps: detectedFps });

    if (captureFramesResponse == null) return;

    try {
      setWorking({ text: i18n.t('Extracting frames') });
      console.log('Extracting frames as images', { captureFramesResponse });

      setProgress(0);

      let lastOutPath: string | undefined;

      const segmentProgresses: Record<number, number> = {};
      const handleSegmentProgress = (segIndex: number, segmentProgress: number) => {
        segmentProgresses[segIndex] = segmentProgress;
        const totalProgress = segments.reduce((acc, _ignored, index) => acc + (segmentProgresses[index] ?? 0), 0);
        setProgress(totalProgress / segments.length);
      };

      // eslint-disable-next-line no-restricted-syntax
      for (const [index, segment] of segments.entries()) {
        const { start, end } = segment;
        invariant(filePath != null);
        // eslint-disable-next-line no-await-in-loop
        lastOutPath = await captureFramesRange({ customOutDir, filePath, fps: detectedFps, fromTime: start, toTime: end, estimatedMaxNumFiles: captureFramesResponse.estimatedMaxNumFiles, captureFormat, quality: captureFrameQuality, filter: captureFramesResponse.filter, outputTimestamps: captureFrameFileNameFormat === 'timestamp', onProgress: (segmentProgress) => handleSegmentProgress(index, segmentProgress) });
      }
      if (!hideAllNotifications && lastOutPath != null) {
        showOsNotification(i18n.t('Frames have been extracted'));
        openExportFinishedDialog({ filePath: lastOutPath, children: <div style={{ wordWrap: 'break-word' }}>{i18n.t('Frames extracted to: {{path}}', { path: outputDir })}</div> });
      }
    } catch (err) {
      showOsNotification(i18n.t('Failed to extract frames'));
      handleError({ err, title: i18n.t('Failed to extract frames') });
    } finally {
      setWorking(undefined);
      setProgress(undefined);
    }
  }, [filePath, detectedFps, workingRef, getFrameCount, setWorking, hideAllNotifications, captureFramesRange, customOutDir, captureFormat, captureFrameQuality, captureFrameFileNameFormat, showOsNotification, openExportFinishedDialog, outputDir, handleError]);

  const extractCurrentSegmentFramesAsImages = useCallback(() => {
    if (currentCutSeg != null) extractSegmentsFramesAsImages([currentCutSeg]);
  }, [currentCutSeg, extractSegmentsFramesAsImages]);

  const extractSelectedSegmentsFramesAsImages = useCallback(() => extractSegmentsFramesAsImages(selectedSegments), [extractSegmentsFramesAsImages, selectedSegments]);

  const userChangePlaybackRate = useCallback((dir: number, rateMultiplier?: number) => {
    const video = videoRef.current;
    if (video == null) return;

    const customSmallStep = Number(window.localStorage.getItem('llcPlaybackRateSmallStep') ?? 0.02);
    const newRate = rateMultiplier == null
      ? adjustRateLinear(video.playbackRate, dir, Number.isFinite(customSmallStep) && customSmallStep > 0 ? customSmallStep : 0.02)
      : adjustRate(video.playbackRate, dir, rateMultiplier);

    setPlaybackRate(newRate);
  }, [setPlaybackRate, videoRef]);

  const loadEdlFile = useCallback(async ({ path, type, append = false }: { path: string, type: EdlFileType, append?: boolean }) => {
    console.log('Loading EDL file', type, path, append);
    // cannot clamDuration because the duration is null (if no file loaded) or duration of a different file (if switching files)
    // because of how react state works
    loadCutSegments({ segments: await readEdlFile({ type, path, fps: detectedFps }), append });
  }, [detectedFps, loadCutSegments]);

  const loadSubtitleTrackToSegments = useCallback(async (streamId: number) => {
    invariant(filePath != null);
    setWorking(true);
    try {
      setStreamsSelectorShown(false);
      loadCutSegments({ segments: await extractSubtitleTrackToSegments(filePath, streamId), append: true, clampDuration: fileDuration });
    } finally {
      setWorking(undefined);
    }
  }, [fileDuration, filePath, loadCutSegments, setWorking]);

  const loadMedia = useCallback(async ({ filePath: fp, projectPath }: { filePath: string, projectPath?: string | undefined }) => {
    async function tryOpenProjectPath(path: string) {
      if (!(await mainApi.pathExists(path))) return false;
      await loadEdlFile({ path, type: 'llc' });
      return true;
    }

    const storeProjectInSourceDir = !storeProjectInWorkingDir;

    async function tryFindAndLoadProjectFile({ chapters, cod }: { chapters: FFprobeChapter[], cod: string | undefined }) {
      try {
        // First try to open from working dir
        if (await tryOpenProjectPath(getEdlFilePath(fp, cod))) return;

        // then try to open project from source file dir
        const sameDirEdlFilePath = getEdlFilePath(fp);
        // MAS only allows fs.access (pathExists) if we don't have access to input dir yet, so check first if the file exists,
        // so we don't need to annoy the user by asking for permission if the project file doesn't exist
        if (await mainApi.pathExists(sameDirEdlFilePath)) {
          // Ok, the file exists. now we have to ask the user, because we need to read that file
          await ensureAccessToSourceDir(fp);
          // Ok, we got access from the user (or already have access), now read the project file
          await loadEdlFile({ path: sameDirEdlFilePath, type: 'llc' });
        }

        // OK, we didn't find a project file, instead maybe try to create project (segments) from chapters
        const edl = tryMapChaptersToEdl(chapters);
        if (edl.length > 0 && (enableImportChapters === 'always' || (enableImportChapters === 'ask' && (await askForImportChapters())))) {
          console.log('Convert chapters to segments', edl);
          loadCutSegments({ segments: edl, append: false });
        }
      } catch (err) {
        if (err instanceof DirectoryAccessDeclinedError) throw err;
        console.error('EDL load failed, but continuing', err);
        errorToast(`${i18n.t('Failed to load segments')} (${err instanceof Error && err.message})`);
      }
    }

    diagnosticLog('loadMedia.start', { path: fp, projectPath });
    switchTimingRef.current = { path: fp, started: performance.now(), last: performance.now() };
    const logStage = (stage: string) => {
      const timing = switchTimingRef.current;
      if (timing?.path !== fp) return;
      const now = performance.now();
      diagnosticLog('loadMedia.timing', { path: fp, stage, stageMs: Math.round(now - timing.last), totalMs: Math.round(now - timing.started) });
      timing.last = now;
    };
    setWorking({ text: i18n.t('Loading file') });
    let committed = false;
    try {
      const preparedEntry = playbackBuffers.reserve(fp);
      // Need to check if file is actually readable
      const [pathReadAccessErrorCode, preparedStream] = await Promise.all([getPathReadAccessError(fp), preparedEntry.promise.catch(() => undefined)]);
      if (pathReadAccessErrorCode != null) {
        diagnosticLog('loadMedia.readAccess.error', { path: fp, code: pathReadAccessErrorCode });
        let errorMessage: string | undefined;
        if (pathReadAccessErrorCode === 'ENOENT') errorMessage = i18n.t('The media you tried to open does not exist');
        else if (['EACCES', 'EPERM'].includes(pathReadAccessErrorCode)) errorMessage = i18n.t('You do not have permission to access this file');
        else errorMessage = i18n.t('Could not open media due to error {{errorCode}}', { errorCode: pathReadAccessErrorCode });
        errorToast(errorMessage);
        return;
      }

      logStage('path-access');

      // Not sure why this one is needed, but I think sometimes fs.access doesn't fail but it fails when actually trying to read
      // The main-process stream already opened and validated a regular readable file.
      // Avoid a second renderer open; retain it as a fallback when streaming is unavailable.
      if (preparedStream?.token == null && !(await havePermissionToReadFile(fp))) {
        diagnosticLog('loadMedia.permission.error', { path: fp });
        errorToast(i18n.t('You do not have permission to access this file'));
        return;
      }

      diagnosticLog('loadMedia.ffprobe.start', { path: fp });
      logStage('open-access');
      const [ffprobeMeta, fileStats] = await Promise.all([getCachedFfprobeMeta(fp), readFileStats(fp)]);
      diagnosticLog('loadMedia.ffprobe.success', { path: fp, streams: ffprobeMeta.streams.length, duration: ffprobeMeta.format.duration, size: fileStats.size });
      logStage('metadata');
      // console.log('file meta read', fileMeta);

      const fileFormatNew = await getDefaultOutFormat({ filePath: fp, fileMeta: ffprobeMeta });
      if (!fileFormatNew) throw new Error('Unable to determine file format');

      const timecode = autoLoadTimecode ? getTimecodeFromStreams(ffprobeMeta.streams) : undefined;

      const [firstVideoStream] = getRealVideoStreams(ffprobeMeta.streams);
      const [firstAudioStream] = getAudioStreams(ffprobeMeta.streams);

      const copyStreamIdsForPathNew = fromPairs(ffprobeMeta.streams.map((stream) => [
        stream.index, shouldCopyStreamByDefault(stream),
      ]));

      const validDuration = isDurationValid(parseFloat(ffprobeMeta.format.duration));

      const hevcPlaybackSupported = firstVideoStream?.codec_name === 'hevc' && enableNativeHevc
        ? await getHevcPlaybackSupport()
        : false;

      // need to ensure we have access to write to working directory
      diagnosticLog('loadMedia.outputDir.check.start', { path: fp, customOutDir });
      const cod = await ensureWritableOutDir({ inputPath: fp, outDir: customOutDir });
      diagnosticLog('loadMedia.outputDir.check.success', { path: fp, customOutDir: cod });

      // if storeProjectInSourceDir is true, we will be writing project file to input path's dir, so ensure that one too
      if (storeProjectInSourceDir) await ensureAccessToSourceDir(fp);

      const existingHtml5FriendlyFile = await findExistingHtml5FriendlyFile(fp, cod);
      logStage('format-and-output-directory');

      const needsAutoHtml5ify = !existingHtml5FriendlyFile && !willPlayerProperlyHandleVideo({ streams: ffprobeMeta.streams, hevcPlaybackSupported, isMasBuild }) && validDuration;

      console.log('loadMedia', { filePath: fp, customOutDir: cod, projectPath });

      // BEGIN STATE UPDATES:

      playbackBuffers.setTargets(getBufferTargets(activePlaylistFiles, fp, playbackBufferCount));
      const preserveTransitionCover = currentFilePathRef.current != null && currentFilePathRef.current !== fp && beginVideoTransition(fp);
      resetState({ preserveTransitionCover });
      clearSegColorCounter();

      if (existingHtml5FriendlyFile) {
        console.log('Found existing html5 friendly file', existingHtml5FriendlyFile.path);
        setUsingDummyVideo(existingHtml5FriendlyFile.usingDummyVideo);
        setPreviewFilePath(existingHtml5FriendlyFile.path);
      }

      if (needsAutoHtml5ify) {
        diagnosticLog('loadMedia.html5ify.start', { path: fp });
        if (shouldUseEncodedPreviewForHevc(firstVideoStream)) {
          await html5ifyAndLoad(cod, fp, firstAudioStream != null ? 'slow-audio' : 'slow', firstVideoStream != null, firstAudioStream != null);
        } else {
          // Try to auto-html5ify if there are known issues with this file
          // 'fastest' works with almost all video files
          await html5ifyAndLoadWithPreferences(cod, fp, 'fastest', firstVideoStream != null, firstAudioStream != null);
        }
        diagnosticLog('loadMedia.html5ify.success', { path: fp });
      }

      // eslint-disable-next-line unicorn/prefer-ternary
      if (projectPath) {
        await loadEdlFile({ path: projectPath, type: 'llc' });
      } else {
        await tryFindAndLoadProjectFile({ chapters: ffprobeMeta.chapters, cod });
      }

      // throw new Error('test');
      logStage('preview-and-project');

      if (timecode) setStartTimeOffset(timecode);
      setDetectedFps(defaultDetectedFps);
      setMainFileMeta({ ffprobeMeta, stats: { size: fileStats.size, atime: fileStats.atimeMs, mtime: fileStats.mtimeMs, ctime: fileStats.ctimeMs, birthtime: fileStats.birthtimeMs } });
      setCopyStreamIdsForPath(fp, () => copyStreamIdsForPathNew);
      setDetectedFileFormat(fileFormatNew);
      if (outFormatLocked) {
        setFileFormat(outFormatLocked);
      } else {
        const recommendedDefaultFormat = mapRecommendedDefaultFormat({ sourceFormat: fileFormatNew, streams: ffprobeMeta.streams });
        if (recommendedDefaultFormat.message) showNotification({ icon: 'info', text: recommendedDefaultFormat.message });
        setFileFormat(recommendedDefaultFormat.format);
      }

      // only show one toast, or else we will only show the last one
      if (existingHtml5FriendlyFile && !existingHtml5FriendlyFile.usingDummyVideo) {
        showPreviewFileLoadedMessage(basename(existingHtml5FriendlyFile.path));
      } else if (needsAutoHtml5ify) {
        showNotNativelySupportedMessage();
      } else if (isAudioDefinitelyNotSupported(ffprobeMeta.streams)) {
        showNotification({ icon: 'info', text: i18n.t('The audio track is not supported while previewing. You can convert to a supported format from the menu') });
      } else if (!validDuration) {
        getSwal().toast.fire({ icon: 'warning', timer: 10000, text: i18n.t('This file does not have a valid duration. This may cause issues. You can try to fix the file\'s duration from the File menu') });
      }

      // This needs to be last, because it triggers <video> to load the video
      // If not, onVideoError might be triggered before setWorking() has been cleared.
      // https://github.com/mifi/lossless-cut/issues/515
      configStore.rememberMediaFile(fp);
      lastOpenedPathRef.current = fp;
      autoPlayNextFileRef.current = true;
      committed = true;
      setFilePath(fp);
      diagnosticLog('loadMedia.success', { path: fp });
      logStage('state-committed');
    } catch (err) {
      diagnosticLog('loadMedia.error', { path: fp, message: err instanceof Error ? err.message : String(err), name: err instanceof Error ? err.name : undefined });
      if (err instanceof DirectoryAccessDeclinedError) return;
      resetState();
      throw err;
    } finally {
      if (!committed) playbackBuffers.cancelReservation(fp);
      setWorking(undefined);
    }
  }, [activePlaylistFiles, playbackBufferCount, playbackBuffers, storeProjectInWorkingDir, diagnosticLog, getCachedFfprobeMeta, setWorking, loadEdlFile, getEdlFilePath, enableImportChapters, ensureAccessToSourceDir, loadCutSegments, autoLoadTimecode, enableNativeHevc, ensureWritableOutDir, customOutDir, beginVideoTransition, resetState, clearSegColorCounter, setCopyStreamIdsForPath, setDetectedFileFormat, outFormatLocked, setUsingDummyVideo, setPreviewFilePath, html5ifyAndLoad, html5ifyAndLoadWithPreferences, setFileFormat, showNotification, showPreviewFileLoadedMessage, showNotNativelySupportedMessage]);

  const refreshExternalFileAvailability = useCallback(async ({ handleCurrentFile = false }: { handleCurrentFile?: boolean } = {}) => {
    if (refreshingExternalFileAvailabilityRef.current) return;
    refreshingExternalFileAvailabilityRef.current = true;

    try {
      const pathsToCheck = [
        ...batchFiles.map((batchFile) => batchFile.path),
        ...(filePath != null ? [filePath] : []),
      ];

      if (pathsToCheck.length === 0) {
        return;
      }

      const availability = await getPathAvailability(pathsToCheck);

      setBatchFiles((existingBatchFiles) => existingBatchFiles.map((batchFile) => ({
        ...batchFile,
        missing: availability.get(batchFile.path) === false,
      })));

      if (!handleCurrentFile || filePath == null || availability.get(filePath) !== false) {
        if (filePath != null && availability.get(filePath) !== false) reportedMissingCurrentFileRef.current = undefined;
        return;
      }

      setFolderPlaylistFiles((existingFolderPlaylistFiles) => existingFolderPlaylistFiles.map((folderPlaylistFile) => (
        folderPlaylistFile.path === filePath ? { ...folderPlaylistFile, missing: true } : folderPlaylistFile
      )));

      const currentFolderIndex = folderPlaylistFiles.findIndex((folderPlaylistFile) => folderPlaylistFile.path === filePath);
      const candidateFiles = currentFolderIndex !== -1
        ? [
          ...folderPlaylistFiles.slice(currentFolderIndex + 1),
          ...[...folderPlaylistFiles.slice(0, currentFolderIndex)].reverse(),
        ]
        : folderPlaylistFiles;
      const availableCandidates = candidateFiles.filter((folderPlaylistFile) => !folderPlaylistFile.missing && folderPlaylistFile.path !== filePath);
      const candidateAvailability = await getPathAvailability(availableCandidates.map((folderPlaylistFile) => folderPlaylistFile.path));
      const nextFolderPlaylistFile = availableCandidates.find((folderPlaylistFile) => candidateAvailability.get(folderPlaylistFile.path) !== false);

      diagnosticLog('folderPlaylist.currentFileRemoved', {
        path: filePath,
        autoAdvance: autoAdvanceOnCurrentFileRemoved,
        nextPath: nextFolderPlaylistFile?.path,
        hasIndependentPlayback: playbackCopy?.sourcePath === filePath,
      });

      if (autoAdvanceOnCurrentFileRemoved && nextFolderPlaylistFile != null) {
        autoPlayNextFileRef.current = playingRef.current;
        await loadMedia({ filePath: nextFolderPlaylistFile.path });
        return;
      }

      if (reportedMissingCurrentFileRef.current !== filePath) {
        reportedMissingCurrentFileRef.current = filePath;
        const continuingFromIndependentSource = playbackCopy?.sourcePath === filePath;
        getSwal().toast.fire({
          icon: 'info',
          timer: 8000,
          text: continuingFromIndependentSource
            ? i18n.t('File removed from folder. Continuing from the open playback stream.')
            : i18n.t('File removed from folder. The folder playlist will remain open.'),
        });
      }
    } finally {
      refreshingExternalFileAvailabilityRef.current = false;
      setWorking(undefined);
    }
  }, [autoAdvanceOnCurrentFileRemoved, batchFiles, diagnosticLog, filePath, folderPlaylistFiles, loadMedia, playbackCopy, playingRef, setWorking]);

  useEffect(() => {
    const handleWindowFocus = () => {
      void refreshExternalFileAvailability({ handleCurrentFile: true });
    };

    window.addEventListener('focus', handleWindowFocus);

    const currentWindow = electronRemote.getCurrentWindow();
    currentWindow.on('focus', handleWindowFocus);

    return () => {
      window.removeEventListener('focus', handleWindowFocus);
      currentWindow.off('focus', handleWindowFocus);
    };
  }, [refreshExternalFileAvailability]);

  const toggleLastCommands = useCallback(() => setLastCommandsVisible((val) => !val), []);
  const toggleSettings = useCallback(() => setSettingsVisible((val) => !val), []);

  const seekClosestKeyframe = useCallback((direction: number) => {
    const sigma = detectedFps ? (1 / detectedFps) : 0.1; // because we don't want it to find the keyframe we're currently at.
    const time = findNearestKeyFrameTime({ time: getRelevantTime() + direction * sigma, direction });
    if (time == null) return;
    seekAbs(time);
  }, [detectedFps, findNearestKeyFrameTime, getRelevantTime, seekAbs]);

  const onTimelineWheel = useTimelineScroll({ wheelSensitivity, mouseWheelZoomModifierKey, mouseWheelFrameSeekModifierKey, mouseWheelKeyframeSeekModifierKey, invertTimelineScroll, zoomRel, seekRel, shortStep, seekClosestKeyframe });

  const seekAccelerationRef = useRef(1);

  const userOpenSingleFile = useCallback(async ({ path: pathIn, isLlcProject }: { path: string, isLlcProject?: boolean }) => {
    let path = pathIn;
    let projectPath: string | undefined;

    // Open .llc AND media referenced within
    if (isLlcProject) {
      console.log('Loading LLC project', path);
      const project = await loadLlcProject(path);
      const { mediaFileName } = project;

      console.log({ mediaFileName });
      if (!mediaFileName) return;

      const mediaFilePath = pathJoin(dirname(path), mediaFileName);

      // Note: MAS doesn't allow anything else than fs.access before the user has granted our app access to input dir
      if (!(await mainApi.pathExists(mediaFilePath))) {
        errorToast(i18n.t('The media file referenced by the project file you tried to open does not exist in the same directory as the project file: {{mediaFileName}}', { mediaFileName }));
        return;
      }

      projectPath = path;

      // We might need to get user's access to the project file's directory, in order to read the media file
      try {
        await ensureAccessToSourceDir(mediaFilePath);
      } catch (err) {
        if (err instanceof DirectoryAccessDeclinedError) return;
      }
      path = mediaFilePath;
    }

    if (/\.vob$/i.test(path) && mustDisallowVob()) return;

    await loadMedia({ filePath: path, projectPath });
  }, [ensureAccessToSourceDir, loadMedia]);

  // todo merge with userOpenFiles?
  const batchOpenSingleFile = useCallback(async (path: string) => {
    if (batchOpenInProgressRef.current) {
      pendingBatchOpenPathRef.current = path;
      diagnosticLog('batchOpenSingleFile.queued', { path });
      return;
    }

    if (workingRef.current) return;
    if (currentFilePathRef.current === path) return;
    if (batchFiles.some((batchFile) => batchFile.path === path && batchFile.missing)) return;

    batchOpenInProgressRef.current = true;
    try {
      let pathToOpen: string | undefined = path;

      while (pathToOpen != null) {
        pendingBatchOpenPathRef.current = undefined;

        if (currentFilePathRef.current !== pathToOpen && !batchFiles.some((batchFile) => batchFile.path === pathToOpen && batchFile.missing)) {
          diagnosticLog('batchOpenSingleFile.start', { path: pathToOpen });
          setWorking({ text: i18n.t('Loading file') });
          // eslint-disable-next-line no-await-in-loop
          await withErrorHandling(async () => {
            await userOpenSingleFile({ path: pathToOpen! });
          }, i18n.t('Failed to open file'));
          diagnosticLog('batchOpenSingleFile.success', { path: pathToOpen });
        }

        pathToOpen = pendingBatchOpenPathRef.current;
      }
    } finally {
      pendingBatchOpenPathRef.current = undefined;
      batchOpenInProgressRef.current = false;
      setWorking(undefined);
    }
  }, [workingRef, batchFiles, diagnosticLog, setWorking, withErrorHandling, userOpenSingleFile]);

  useEffect(() => {
    openFolderPlaylistFileRef.current = batchOpenSingleFile;
  }, [batchOpenSingleFile]);

  const batchFileJump = useCallback((direction: number, alsoOpen: boolean) => {
    if (batchFiles.length === 0) return;

    let newSelectedBatchFiles: [string];
    if (selectedBatchFiles.length === 0) {
      const firstAvailableFile = batchFiles.find((batchFile) => !batchFile.missing);
      if (firstAvailableFile == null) return;
      newSelectedBatchFiles = [firstAvailableFile.path];
    } else {
      const selectedFilePath = selectedBatchFiles[direction > 0 ? selectedBatchFiles.length - 1 : 0];
      const pathIndex = batchFiles.findIndex(({ path }) => path === selectedFilePath);
      if (pathIndex === -1) return;
      const nextFile = direction > 0
        ? batchFiles.slice(pathIndex + 1).find((batchFile) => !batchFile.missing)
        : [...batchFiles.slice(0, pathIndex)].reverse().find((batchFile) => !batchFile.missing);
      if (!nextFile) return;
      newSelectedBatchFiles = [nextFile.path];
    }

    setSelectedBatchFiles(newSelectedBatchFiles);
    if (alsoOpen) batchOpenSingleFile(newSelectedBatchFiles[0]);
  }, [batchFiles, batchOpenSingleFile, selectedBatchFiles]);

  const openAdjacentFolderPlaylistFile = useCallback((direction: number) => {
    if (filePath == null) return false;

    const currentIndex = folderPlaylistFiles.findIndex((folderPlaylistFile) => folderPlaylistFile.path === filePath);
    if (currentIndex === -1) return false;

    const nextFile = direction > 0
      ? folderPlaylistFiles.slice(currentIndex + 1).find((folderPlaylistFile) => !folderPlaylistFile.missing)
      : [...folderPlaylistFiles.slice(0, currentIndex)].reverse().find((folderPlaylistFile) => !folderPlaylistFile.missing);

    if (nextFile != null) batchOpenSingleFile(nextFile.path);
    return true;
  }, [batchOpenSingleFile, filePath, folderPlaylistFiles]);

  const openAdjacentFile = useCallback((direction: number) => {
    if (playlistPage === 'folder' && openAdjacentFolderPlaylistFile(direction)) return;
    const next = findAdjacentPlaylistFile({ files: batchFiles, path: filePath, direction });
    if (next != null) {
      setSelectedBatchFiles([next.path]);
      batchOpenSingleFile(next.path);
    } else if (!batchFiles.some((file) => file.path === filePath)) {
      batchFileJump(direction, true);
    }
  }, [batchFileJump, batchFiles, batchOpenSingleFile, filePath, openAdjacentFolderPlaylistFile, playlistPage]);

  const openPreviousFile = useCallback(() => openAdjacentFile(-1), [openAdjacentFile]);
  const openNextFile = useCallback(() => openAdjacentFile(1), [openAdjacentFile]);

  const batchOpenSelectedFile = useCallback(() => {
    const [firstSelectedBatchFile] = selectedBatchFiles;
    if (firstSelectedBatchFile == null) return;
    batchOpenSingleFile(firstSelectedBatchFile);
  }, [batchOpenSingleFile, selectedBatchFiles]);

  const onBatchFileSelect = useCallback((path: string) => {
    setSelectedBatchFiles([path]);
    batchOpenSingleFile(path);
  }, [batchOpenSingleFile]);

  const onFolderPlaylistFileSelect = useCallback((path: string) => {
    if (folderPlaylistFiles.some((folderPlaylistFile) => folderPlaylistFile.path === path && folderPlaylistFile.missing)) return;
    batchOpenSingleFile(path);
  }, [batchOpenSingleFile, folderPlaylistFiles]);

  const addFolderPlaylistFileToBatch = useCallback((path: string) => {
    const folderPlaylistFile = folderPlaylistFiles.find((file) => file.path === path);
    if (folderPlaylistFile?.missing) return;
    setBatchFiles((existingBatchFiles) => {
      if (existingBatchFiles.some((batchFile) => batchFile.path === path)) return existingBatchFiles;
      return [...existingBatchFiles, folderPlaylistFile ?? { path, name: basename(path) }];
    });
    setSelectedBatchFiles([path]);
  }, [folderPlaylistFiles]);

  const renameVideoFile = useCallback(async (oldPath: string) => {
    if (workingRef.current) return;

    const oldName = basename(oldPath);
    const { value } = await getSwal().Swal.fire<string>({
      title: i18n.t('Rename video'),
      input: 'text',
      inputValue: oldName,
      showCancelButton: true,
      confirmButtonText: i18n.t('Rename'),
      inputValidator: (value) => {
        const newName = value.trim();
        if (newName.length === 0) return i18n.t('File name cannot be empty');
        if (newName.includes('/') || newName.includes('\\')) return i18n.t('File name cannot contain path separators');
        return undefined;
      },
    });

    const newName = value?.trim();
    if (newName == null || newName === '' || newName === oldName) return;

    const newPath = pathJoin(dirname(oldPath), newName);

    try {
      try {
        await lstat(newPath);
        errorToast(i18n.t('A file with this name already exists'));
        return;
      } catch (err) {
        if ((err as { code?: string }).code !== 'ENOENT') throw err;
      }

      setWorking({ text: i18n.t('Renaming file') });
      await renameFsPath(oldPath, newPath);

      const updateRenamedFile = (batchFile: BatchFile) => (
        batchFile.path === oldPath ? { ...batchFile, path: newPath, name: newName, missing: false } : batchFile
      );

      setBatchFiles((existingBatchFiles) => existingBatchFiles.map(updateRenamedFile));
      setFolderPlaylistFiles((existingFolderPlaylistFiles) => existingFolderPlaylistFiles.map(updateRenamedFile));
      setSelectedBatchFiles((existingSelection) => existingSelection.map((selectedPath) => (selectedPath === oldPath ? newPath : selectedPath)));

      if (filePath === oldPath) {
        await loadMedia({ filePath: newPath });
      }
    } catch (err) {
      console.error('Failed to rename file', err);
      errorToast(i18n.t('Unable to rename file'));
    } finally {
      setWorking(undefined);
    }
  }, [filePath, loadMedia, setWorking, workingRef]);

  const handleVideoLoadedMetadata = useCallback(() => {
    if (!videoRef.current) return;

    videoRef.current.playbackRate = playbackRate;

    const playbackCopyRestore = playbackCopyRestoreRef.current;
    if (playbackCopyRestore != null && fileUri === playbackCopyRestore.uri) {
      if (Number.isFinite(playbackCopyRestore.time)) {
        const elapsedSeconds = playbackCopyRestore.wasPlaying ? (performance.now() - playbackCopyRestore.capturedAt) / 1000 : 0;
        const restoreTime = Math.min(playbackCopyRestore.time + elapsedSeconds, Math.max(videoRef.current.duration - 0.05, 0));
        videoRef.current.currentTime = restoreTime;
        setCommandedTime(restoreTime);
      }

      videoRef.current.playbackRate = playbackCopyRestore.playbackRate;
      playbackCopyRestoreRef.current = { ...playbackCopyRestore, waitingForCanPlay: playbackCopyRestore.wasPlaying };
      if (!playbackCopyRestore.wasPlaying) playbackCopyRestoreRef.current = undefined;
    }

    if (autoPlayNextFileRef.current) {
      autoPlayNextFileRef.current = false;
      videoRef.current.play().catch(console.error);
    }
  }, [fileUri, playbackRate, setCommandedTime, videoRef]);

  const handleVideoCanPlay = useCallback(() => {
    const timing = switchTimingRef.current;
    if (timing && timing.path === currentFilePathRef.current && videoRef.current?.currentSrc === fileUri) {
      diagnosticLog('loadMedia.playable', { path: timing.path, totalMs: Math.round(performance.now() - timing.started) });
      switchTimingRef.current = undefined;
    }
    const playbackCopyRestore = playbackCopyRestoreRef.current;
    if (playbackCopyCover != null && fileUri === playbackCopyCover.uri) {
      if (playbackCopyCoverTimerRef.current != null) clearTimeout(playbackCopyCoverTimerRef.current);
      playbackCopyCoverTimerRef.current = setTimeout(() => setPlaybackCopyCover(undefined), 180);
    }

    if (videoTransitionCoverVisible && (!compatPlayerEnabled || compatPreviewReady)) finishVideoTransition();

    if (playbackCopyRestore == null || fileUri !== playbackCopyRestore.uri || !playbackCopyRestore.waitingForCanPlay) return;

    playbackCopyRestoreRef.current = undefined;
    videoRef.current?.play()
      .then(() => {
        playingRef.current = true;
        setPlaying(true);
      })
      .catch(console.error);
  }, [compatPlayerEnabled, compatPreviewReady, fileUri, finishVideoTransition, playbackCopyCover, playingRef, setPlaying, videoRef, videoTransitionCoverVisible]);

  const syncPlaybackCopyCover = useCallback((video: HTMLVideoElement) => {
    const playbackCopyRestore = playbackCopyRestoreRef.current;
    if (playbackCopyRestore?.uri == null || video.src !== playbackCopyRestore.uri) return;

    if (Number.isFinite(playbackCopyRestore.time)) {
      const elapsedSeconds = playbackCopyRestore.wasPlaying ? (performance.now() - playbackCopyRestore.capturedAt) / 1000 : 0;
      const restoreTime = Math.min(playbackCopyRestore.time + elapsedSeconds, Math.max(video.duration - 0.05, 0));
      video.currentTime = restoreTime;
    }
    video.playbackRate = playbackCopyRestore.playbackRate;
  }, []);

  const handlePlaybackCopyCoverLoadedMetadata = useCallback(() => {
    const coverVideo = playbackCopyCoverVideoRef.current;
    if (coverVideo == null) return;
    syncPlaybackCopyCover(coverVideo);
  }, [syncPlaybackCopyCover]);

  const handlePlaybackCopyPreloaded = useCallback(() => {
    if (filePath == null || playbackCopy != null) return;

    const playbackCopyRestore = playbackCopyRestoreRef.current;
    if (playbackCopyRestore?.uri == null) return;

    const coverVideo = playbackCopyCoverVideoRef.current;
    if (coverVideo != null) {
      syncPlaybackCopyCover(coverVideo);
      if (playbackCopyRestore.wasPlaying) void coverVideo.play().catch(console.error);
    }

    const preparedSource = toPreparedPlaybackSource(playbackCopyRestore);
    setPlaybackCopyCover({ uri: playbackCopyRestore.uri, visible: true });
    if (playbackCopyCoverTimerRef.current != null) clearTimeout(playbackCopyCoverTimerRef.current);
    playbackCopyCoverTimerRef.current = setTimeout(() => setPlaybackCopy(preparedSource), 180);
  }, [filePath, playbackCopy, syncPlaybackCopyCover]);

  const handlePlaybackCopyCoverTransitionEnd = useCallback(() => {
    if (filePath == null || playbackCopy != null) return;

    const playbackCopyRestore = playbackCopyRestoreRef.current;
    if (playbackCopyRestore?.uri == null || playbackCopyCover?.uri !== playbackCopyRestore.uri || !playbackCopyCover.visible) return;

    setPlaybackCopy(toPreparedPlaybackSource(playbackCopyRestore));
  }, [filePath, playbackCopy, playbackCopyCover]);

  const handleVideoEnded = useCallback(async () => {
    if ((playbackModeRef.current === 'loop-segment' || playbackModeRef.current === 'loop-segment-start-end') && currentCutSeg?.end != null) {
      const video = videoRef.current;
      if (video == null) return;
      seekAbs(currentCutSeg.start);
      await video.play().catch(console.error);
      return;
    }

    if (loopCurrentVideo) {
      const video = videoRef.current;
      if (video == null) return;
      video.currentTime = 0;
      setCommandedTime(0);
      await video.play().catch(console.error);
      return;
    }

    if (!autoPlayNextFolderPlaylistFile || !filePath || folderPlaylistFiles.length < 2) return;

    const currentIndex = folderPlaylistFiles.findIndex((folderPlaylistFile) => folderPlaylistFile.path === filePath);
    if (currentIndex === -1) return;

    const nextFile = folderPlaylistFiles.slice(currentIndex + 1).find((folderPlaylistFile) => !folderPlaylistFile.missing);
    if (nextFile == null) return;

    autoPlayNextFileRef.current = true;
    await batchOpenSingleFile(nextFile.path);
  }, [autoPlayNextFolderPlaylistFile, batchOpenSingleFile, currentCutSeg, filePath, folderPlaylistFiles, loopCurrentVideo, playbackModeRef, seekAbs, setCommandedTime, videoRef]);

  const goToTimecode = useCallback(async () => {
    if (!filePath) return;
    const timecode = await promptTimecode({
      initialValue: formatTimecode({ seconds: commandedTimeRef.current }),
      title: i18n.t('Seek to timecode'),
      description: i18n.t('Use + and - for relative seek'),
      allowRelative: true,
      inputPlaceholder: timecodePlaceholder,
    });

    if (timecode === undefined) return;

    if (timecode.relDirection != null) seekRel(timecode.duration * timecode.relDirection);
    else seekAbs(timecode.duration);
  }, [filePath, promptTimecode, formatTimecode, commandedTimeRef, timecodePlaceholder, seekRel, seekAbs]);

  const goToTimecodeDirect = useCallback(async ({ time: timeStr }: { time: string }) => {
    if (!filePath) return;
    invariant(timeStr != null);
    const timecode = parseTimecode(timeStr);
    invariant(timecode != null);
    seekAbs(timecode);
  }, [filePath, parseTimecode, seekAbs]);

  const toggleStreamsSelector = useCallback(() => setStreamsSelectorShown((v) => !v), []);

  const handleShowStreamsSelectorClick = useCallback(() => {
    setStreamsSelectorShown(true);
  }, []);

  const extractAllStreams = useCallback(async () => {
    if (!filePath) return;

    if (!(await confirmDialog({ focusConfirm: true, description: t('Please confirm that you want to extract all tracks as separate files'), confirmButtonText: t('Extract all tracks') }))) return;

    if (workingRef.current) return;
    try {
      setWorking({ text: i18n.t('Extracting all streams') });
      setStreamsSelectorShown(false);
      const [firstExtractedPath] = await extractStreams({ customOutDir, streams: mainCopiedStreams });
      if (!hideAllNotifications && firstExtractedPath != null) {
        showOsNotification(i18n.t('All tracks have been extracted'));
        openExportFinishedDialog({ filePath: firstExtractedPath, children: i18n.t('All streams have been extracted as separate files') });
      }
    } catch (err) {
      showOsNotification(i18n.t('Failed to extract tracks'));

      if (err instanceof RefuseOverwriteError) {
        showRefuseToOverwrite();
      } else if (err instanceof UserFacingError) {
        errorToast(err.message);
      } else {
        errorToast(i18n.t('Failed to extract all streams'));
        console.error('Failed to extract all streams', err);
      }
    } finally {
      setWorking(undefined);
    }
  }, [confirmDialog, customOutDir, extractStreams, filePath, hideAllNotifications, mainCopiedStreams, openExportFinishedDialog, setWorking, showOsNotification, t, workingRef]);


  const askStartTimeOffset = useCallback(async () => {
    const newStartTimeOffset = await promptTimecode({
      initialValue: startTimeOffset !== undefined ? formatTimecode({ seconds: startTimeOffset }) : undefined,
      title: i18n.t('Set custom start time offset'),
      description: i18n.t('Instead of video apparently starting at 0, you can offset by a specified value. This only applies to the preview inside LosslessCut and does not modify the file in any way. (Useful for viewing/cutting videos according to timecodes)'),
      inputPlaceholder: timecodePlaceholder,
      allowRelative: true,
    });

    if (newStartTimeOffset === undefined || newStartTimeOffset.duration < 0) return;

    const duration = newStartTimeOffset.relDirection != null ? newStartTimeOffset.duration * newStartTimeOffset.relDirection : newStartTimeOffset.duration;
    setStartTimeOffset(duration);
  }, [formatTimecode, promptTimecode, startTimeOffset, timecodePlaceholder]);

  const toggleKeyboardShortcuts = useCallback(() => setKeyboardShortcutsVisible((v) => !v), []);

  const runAndReloadFile = useCallback(async ({ operation, loadingText, errorText = i18n.t('The operation failed'), nameSuffix }: { operation: (params: { filePath: string, outPath: string }) => Promise<string>, loadingText: string, errorText?: string, nameSuffix: string }) => {
    if (!checkFileOpened() || workingRef.current) return;
    try {
      setWorking({ text: loadingText });
      setProgress(0);
      await withErrorHandling(async () => {
        invariant(fileFormat != null);
        invariant(filePath != null);
        const ext = getOutFileExtension({ outFormat: fileFormat, filePath });
        const outPath = getSuffixedOutPath({ customOutDir, filePath, nameSuffix: `${nameSuffix}${ext}` });
        const newPath = await operation({ filePath, outPath });
        await transferTimestamps({ inPath: filePath, outPath, duration: undefined, treatInputFileModifiedTimeAsStart, treatOutputFileModifiedTimeAsStart });

        await loadMedia({ filePath: newPath });
      }, errorText);
    } finally {
      setWorking(undefined);
      setProgress(undefined);
    }
  }, [checkFileOpened, customOutDir, fileFormat, filePath, loadMedia, setWorking, treatInputFileModifiedTimeAsStart, treatOutputFileModifiedTimeAsStart, withErrorHandling, workingRef]);

  const tryFixInvalidDuration = useCallback(async () => runAndReloadFile({
    operation: async ({ filePath: fp, outPath }) => {
      const path = await fixInvalidDuration({ filePath: fp, outPath, onProgress: setProgress });
      showNotification({ icon: 'info', text: i18n.t('Duration has been fixed') });
      return path;
    },
    loadingText: i18n.t('Fixing file duration'),
    nameSuffix: 'reformatted',
  }), [fixInvalidDuration, runAndReloadFile, showNotification]);

  const tryDecimate = useCallback(async () => {
    if (!checkFileOpened()) return;
    const params = await openDecimateDialog();
    if (params == null) return;
    await runAndReloadFile({
      operation: async ({ filePath: fp, outPath }) => decimate({ filePath: fp, outPath, ...params }),
      loadingText: i18n.t('Decimating video'),
      nameSuffix: 'decimated',
    });
  }, [checkFileOpened, decimate, openDecimateDialog, runAndReloadFile]);

  const addStreamSourceFile = useCallback(async (path: string) => {
    if (allFilesMeta[path]) return undefined; // Already added?
    const fileMeta = await readFileFfprobeMeta(path);
    // console.log('streams', fileMeta.streams);
    setExternalFilesMeta((old) => ({ ...old, [path]: fileMeta }));
    setCopyStreamIdsForPath(path, () => fromPairs(fileMeta.streams.map(({ index }) => [index, true])));
    return fileMeta;
  }, [allFilesMeta, setCopyStreamIdsForPath]);

  const hvc1NeededStreams = useMemo(() => copyFileStreams.flatMap(({ path, streamIds }) => (allFilesMeta[path]?.streams ?? []).filter((stream) => streamIds.includes(stream.index) && needsHvc1Tag({ stream, outFormat: fileFormat, customTag: paramsByFile.get(path)?.paramsByStream.get(stream.index)?.tag }))), [allFilesMeta, copyFileStreams, fileFormat, paramsByFile]);

  const updateStreamParams = useCallback<Parameters<typeof StreamsSelector>[0]['updateStreamParams']>((fileId, streamId, setter) => setParamsByFile(produce((draft) => {
    if (!draft.has(fileId)) draft.set(fileId, { metadata: {}, paramsByStream: new Map() });
    const fileMap = draft.get(fileId);
    invariant(fileMap != null);
    if (!fileMap.paramsByStream.has(streamId)) fileMap.paramsByStream.set(streamId, { metadata: {} });

    const params = fileMap.paramsByStream.get(streamId);
    invariant(params != null);
    setter(params);
  })), [setParamsByFile]);

  const captureSnapshotAsCoverArt = useCallback(async () => {
    if (!filePath) return;
    await withErrorHandling(async () => {
      const currentTime = getRelevantTime();
      const path = await captureFrameFromFfmpeg({ customOutDir, filePath, time: currentTime, captureFormat, quality: captureFrameQuality });
      const fileMeta = await addStreamSourceFile(path);
      if (!fileMeta) return;
      const firstIndex = fileMeta.streams[0]!.index;
      // eslint-disable-next-line no-param-reassign
      updateStreamParams(path, firstIndex, (params) => { params.disposition = 'attached_pic'; });
      showNotification({ text: i18n.t('Current frame has been set as cover art') });
    }, i18n.t('Failed to capture frame'));
  }, [addStreamSourceFile, captureFormat, captureFrameFromFfmpeg, captureFrameQuality, customOutDir, filePath, getRelevantTime, showNotification, updateStreamParams, withErrorHandling]);

  const batchLoadPaths = useCallback((newPaths: string[], append?: boolean) => {
    setBatchFiles((existingFiles) => {
      const mapPathsToFiles = (paths: string[]) => paths.map((path) => ({ path, name: basename(path) }));
      if (append) {
        const newUniquePaths = newPaths.filter((newPath) => !existingFiles.some(({ path: existingPath }) => newPath === existingPath));
        const [firstNewUniquePath] = newUniquePaths;
        if (firstNewUniquePath == null) return existingFiles;
        setSelectedBatchFiles([firstNewUniquePath]);
        return [...existingFiles, ...mapPathsToFiles(newUniquePaths)];
      }
      const [firstNewPath] = newPaths;
      invariant(firstNewPath != null);
      setSelectedBatchFiles([firstNewPath]);
      return mapPathsToFiles(newPaths);
    });
  }, []);

  const userOpenFiles = useCallback(async (newFilePathsIn?: string[]) => {
    await withErrorHandling(async () => {
      let newFilePaths = newFilePathsIn;
      if (!newFilePaths || newFilePaths.length === 0) return;

      console.log('userOpenFiles');
      console.log(newFilePaths.join('\n'));

      const firstOpenPath = await lstatOpenPath(newFilePaths[0]!);
      if (firstOpenPath.path !== newFilePaths[0]) {
        console.warn('Recovered open path:', newFilePaths[0], '->', firstOpenPath.path);
        newFilePaths = [firstOpenPath.path, ...newFilePaths.slice(1)];
      }

      lastOpenedPathRef.current = firstOpenPath.path;
      if (firstOpenPath.stat.isDirectory()) configStore.set('lastOpenedDirectoryPath', firstOpenPath.path);
      else configStore.set('lastOpenedDirectoryPath', dirname(firstOpenPath.path));

      let firstNewFilePath = newFilePaths[0]!;

      // first check if it is a single directory, and if so, read it recursively
      if (newFilePaths.length === 1 && firstOpenPath.stat.isDirectory()) {
        console.log('Reading directory...');
        invariant(firstNewFilePath != null);
        newFilePaths = await readDirRecursively(firstNewFilePath);
      }

      // Only allow opening regular files
      const resolvedNewFilePaths: string[] = [];
      for (const path of newFilePaths) {
        const { path: resolvedPath, stat: fileStat } = await lstatOpenPath(path);

        if (!fileStat.isFile()) {
          errorToast(i18n.t('Cannot open anything else than regular files'));
          console.warn('Not a file:', resolvedPath);
          return;
        }

        resolvedNewFilePaths.push(resolvedPath);
      }
      newFilePaths = resolvedNewFilePaths;

      if (newFilePaths.length > 1 && alwaysConcatMultipleFiles) {
        batchLoadPaths(newFilePaths);
        setConcatDialogOpen(true);
        return;
      }

      firstNewFilePath = newFilePaths[0]!;
      invariant(firstNewFilePath != null);

      // https://en.wikibooks.org/wiki/Inside_DVD-Video/Directory_Structure
      if (newFilePaths.length === 1 && /^video_ts$/i.test(basename(firstNewFilePath))) {
        if (mustDisallowVob()) return;
        newFilePaths = await readVideoTs(firstNewFilePath);
      }

      if (workingRef.current) return;
      try {
        setWorking({ text: i18n.t('Loading file') });

        // If it's a project file (not llc) and we have an already opened file, import segments from the project
        const matchingImportProjectType = getImportProjectType(firstNewFilePath);
        if (matchingImportProjectType) {
          if (!checkFileOpened()) return;
          await loadEdlFile({ path: firstNewFilePath, type: matchingImportProjectType, append: true });
          return;
        }

        const filePathLowerCase = firstNewFilePath.toLowerCase();
        const isLlcProject = filePathLowerCase.endsWith('.llc');

        // Need to ask the user what to do if more than one option
        const inputOptions: { open?: string, project?: string, tracks?: string, subtitles?: string, addToBatch?: string, mergeWithCurrentFile?: string } = {};

        if (newFilePaths.length === 1) {
          inputOptions.open = isFileOpened ? i18n.t('Open the file instead of the current one') : i18n.t('Open the file');
        }

        if (isFileOpened && newFilePaths.length === 1) {
          if (isLlcProject) inputOptions.project = i18n.t('Load segments from the new file, but keep the current media');
          else if (filePathLowerCase.endsWith('.srt')) inputOptions.subtitles = i18n.t('Convert subtitiles into segments');
          inputOptions.tracks = i18n.t('Include all tracks from the new file');
        }

        if (isFileOpened) inputOptions.mergeWithCurrentFile = i18n.t('Merge/concatenate with current file');
        if (batchFiles.length > 0 || newFilePaths.length > 1) inputOptions.addToBatch = i18n.t('Add the file to the batch list');

        const inputOptionsKeys = Object.keys(inputOptions) as (keyof typeof inputOptions)[];

        let openFileResponse: OpenFileResponse | undefined;
        if (inputOptionsKeys.length === 1) [openFileResponse] = inputOptionsKeys;
        if (!enableAskForFileOpenAction && inputOptionsKeys.length > 1) openFileResponse = 'addToBatch';
        if (enableAskForFileOpenAction && inputOptionsKeys.length > 1) openFileResponse = await askForFileOpenAction(Object.entries(inputOptions) as [OpenFileResponse, string][]);
        else if (newFilePaths.length === 1) openFileResponse = 'open';

        if (openFileResponse === 'open') {
          await userOpenSingleFile({ path: firstNewFilePath, isLlcProject });
          return;
        }
        if (openFileResponse === 'project') {
          await loadEdlFile({ path: firstNewFilePath, type: 'llc' });
          return;
        }
        if (openFileResponse === 'subtitles') {
          await loadEdlFile({ path: firstNewFilePath, type: 'srt' });
          return;
        }
        if (openFileResponse === 'tracks') {
          await addStreamSourceFile(firstNewFilePath);
          setStreamsSelectorShown(true);
          return;
        }
        if (openFileResponse === 'addToBatch') {
          batchLoadPaths(newFilePaths, true);
          return;
        }
        if (openFileResponse === 'mergeWithCurrentFile') {
          const batchPaths = new Set<string>();
          if (filePath) batchPaths.add(filePath);
          newFilePaths.forEach((path) => batchPaths.add(path));
          batchLoadPaths([...batchPaths]);
          if (batchPaths.size > 1) setConcatDialogOpen(true);
        }
        // else: no match means dialog canceled or nothing useful to do:
      } finally {
        setWorking(undefined);
      }
    }, i18n.t('Failed to open file'));
  }, [withErrorHandling, alwaysConcatMultipleFiles, workingRef, batchLoadPaths, setWorking, isFileOpened, batchFiles.length, enableAskForFileOpenAction, checkFileOpened, loadEdlFile, userOpenSingleFile, addStreamSourceFile, filePath]);

  const openFilesDialog = useCallback(async () => {
    // On Windows and Linux an open dialog can not be both a file selector and a directory selector, so if you set `properties` to `['openFile', 'openDirectory']` on these platforms, a directory selector will be shown. #1995
    const defaultPath = lastOpenedPathRef.current ?? configStore.get('lastOpenedMediaFilePath') ?? configStore.get('lastOpenedDirectoryPath');
    const { canceled, filePaths } = await showOpenDialog({ properties: ['openFile', 'multiSelections'], ...(defaultPath != null ? { defaultPath } : {}), title: t('Open file') });
    if (canceled) return;
    userOpenFiles(filePaths);
  }, [t, userOpenFiles]);

  const openDirDialog = useCallback(async () => {
    const defaultPath = configStore.get('lastOpenedDirectoryPath') ?? lastOpenedPathRef.current ?? configStore.get('lastOpenedMediaFilePath');
    const { canceled, filePaths } = await showOpenDialog({ properties: ['openDirectory', 'multiSelections'], ...(defaultPath != null ? { defaultPath } : {}), title: t('Open folder') });
    if (canceled) return;
    userOpenFiles(filePaths);
  }, [t, userOpenFiles]);

  const concatBatch = useCallback(() => {
    if (batchFiles.length < 2) {
      openFilesDialog();
      return;
    }

    setConcatDialogOpen(true);
  }, [batchFiles.length, openFilesDialog]);

  const togglePlaySelectedSegments = useCallback(() => togglePlay({ resetPlaybackRate: false, requestPlaybackMode: 'play-selected-segments' }), [togglePlay]);
  const toggleLoopSelectedSegments = useCallback(() => togglePlay({ resetPlaybackRate: false, requestPlaybackMode: 'loop-selected-segments' }), [togglePlay]);
  const toggleLoopCurrentSegment = useCallback(() => {
    if (playbackModeRef.current === 'loop-segment') {
      setPlaybackMode(undefined);
      setLoopCurrentSegment(false);
      return;
    }

    setLoopCurrentVideo(false);
    setLoopCurrentSegment(true);
    togglePlay({ requestPlaybackMode: 'loop-segment' });
  }, [playbackModeRef, setLoopCurrentSegment, setLoopCurrentVideo, setPlaybackMode, togglePlay]);

  const copySegmentsToClipboard = useCallback(async () => {
    if (!isFileOpened || selectedSegments.length === 0) return;
    mainApi.writeClipboardText(formatTsvHuman(selectedSegments));
  }, [isFileOpened, selectedSegments]);

  const showIncludeExternalStreamsDialog = useCallback(async () => {
    await withErrorHandling(async () => {
      const { canceled, filePaths } = await showOpenDialog({
        properties: ['openFile'],
        title: t('Include more tracks from other file'),
        ...(filePath != null ? { defaultPath: dirname(filePath) } : {}),
      });
      const [firstFilePath] = filePaths;
      if (canceled || firstFilePath == null) return;
      await addStreamSourceFile(firstFilePath);
    }, i18n.t('Failed to include track'));
  }, [addStreamSourceFile, filePath, t, withErrorHandling]);

  const toggleFullscreenVideo = useCallback(async () => {
    if (!screenfull.isEnabled) {
      console.warn('Fullscreen not allowed');
      return;
    }
    try {
      if (videoRef.current == null) {
        console.warn('No video tag to full screen');
        return;
      }
      invariant(videoContainerRef.current != null);
      await screenfull.toggle(document.documentElement, { navigationUI: 'hide' });
    } catch (err) {
      console.error('Failed to toggle fullscreen', err);
    }
  }, [videoContainerRef, videoRef]);

  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    const onFullscreenChange = () => setFullscreen(screenfull.isFullscreen);
    if (!screenfull.isEnabled) return undefined;
    screenfull.on('change', onFullscreenChange);
    return () => screenfull.off('change', onFullscreenChange);
  }, []);

  const onEditSegmentTags = useCallback((index: number) => {
    setEditingSegmentTagsSegmentIndex(index);
    const seg = cutSegments[index];
    invariant(seg != null);
    setEditingSegmentTags(getSegmentTags(seg));
  }, [cutSegments]);

  const editCurrentSegmentTags = useCallback(() => {
    onEditSegmentTags(currentSegIndexSafe);
  }, [currentSegIndexSafe, onEditSegmentTags]);

  const promptDownloadMediaUrlWrapper = useCallback(async () => {
    try {
      setWorking({ text: t('Downloading URL') });
      await withErrorHandling(async () => {
        const newCustomOutDir = await ensureWritableOutDir({ outDir: customOutDir });
        if (newCustomOutDir == null) {
          errorToast(i18n.t('Please select a working directory first'));
          return;
        }
        const outPath = getDownloadMediaOutPath(newCustomOutDir, `downloaded-media-${Date.now()}.mkv`);
        const downloaded = await promptDownloadMediaUrl(outPath);
        if (downloaded) await loadMedia({ filePath: outPath });
      }, i18n.t('Failed to download URL'));
    } finally {
      setWorking();
    }
  }, [customOutDir, ensureWritableOutDir, loadMedia, setWorking, t, withErrorHandling]);

  type MainKeyboardAction = Exclude<KeyboardAction, 'goToTimecodeDirect'>;

  const mainActions = useMemo(() => {
    async function exportYouTube() {
      if (!checkFileOpened()) return;
      await openYouTubeChaptersDialog(formatYouTube(cutSegments));
    }

    function seekRelAccelerated(amount: number) {
      seekRel(seekAccelerationRef.current * amount);
      seekAccelerationRef.current *= keyboardSeekAccFactor;
    }

    const ret: Record<MainKeyboardAction, () => void> = {
      // NOTE: Do not change these keys because users have bound keys by these names in their config files
      // For actions, see also KeyboardShortcuts.jsx
      togglePlayNoResetSpeed: () => togglePlay(),
      togglePlayResetSpeed: () => togglePlay({ resetPlaybackRate: true }),
      togglePlayOnlyCurrentSegment: () => togglePlay({ resetPlaybackRate: true, requestPlaybackMode: 'play-segment-once' }),
      toggleLoopOnlyCurrentSegment: toggleLoopCurrentSegment,
      toggleLoopStartEndOnlyCurrentSegment: () => togglePlay({ resetPlaybackRate: true, requestPlaybackMode: 'loop-segment-start-end' }),
      togglePlaySelectedSegments,
      toggleLoopSelectedSegments,
      play: () => play(),
      pause,
      reducePlaybackRate: () => userChangePlaybackRate(-1),
      reducePlaybackRateMore: () => userChangePlaybackRate(-1, 2),
      increasePlaybackRate: () => userChangePlaybackRate(1),
      increasePlaybackRateMore: () => userChangePlaybackRate(1, 2),
      timelineToggleComfortZoom,
      captureSnapshot,
      captureSnapshotAsCoverArt,
      captureSnapshotToClipboard,
      setCutStart,
      setCutEnd,
      cleanupFilesDialog,
      splitCurrentSegment,
      focusSegmentAtCursor,
      selectSegmentsAtCursor,
      increaseRotation,
      goToTimecode: () => goToTimecode(),
      seekBackwards: () => seekRelAccelerated(-1 * keyboardNormalSeekSpeed),
      seekBackwards2: () => seekRelAccelerated(-1 * keyboardSeekSpeed2),
      seekBackwards3: () => seekRelAccelerated(-1 * keyboardSeekSpeed3),
      seekForwards: () => seekRelAccelerated(keyboardNormalSeekSpeed),
      seekForwards2: () => seekRelAccelerated(keyboardSeekSpeed2),
      seekForwards3: () => seekRelAccelerated(keyboardSeekSpeed3),
      seekBackwardsPercent: () => seekRelPercent(-0.01),
      seekForwardsPercent: () => seekRelPercent(0.01),
      seekBackwardsKeyframe: () => seekClosestKeyframe(-1),
      seekForwardsKeyframe: () => seekClosestKeyframe(1),
      seekPreviousFrame: () => shortStep(-1),
      seekNextFrame: () => shortStep(1),
      jumpPrevSegment: () => jumpSeg({ rel: -1 }),
      jumpSeekPrevSegment: () => jumpSeg({ rel: -1, seek: true }),
      jumpNextSegment: () => jumpSeg({ rel: 1 }),
      jumpSeekNextSegment: () => jumpSeg({ rel: 1, seek: true }),
      jumpFirstSegment: () => jumpSeg({ abs: 0 }),
      jumpSeekFirstSegment: () => jumpSeg({ abs: 0, seek: true }),
      jumpLastSegment: () => jumpSeg({ abs: cutSegments.length - 1 }),
      jumpSeekLastSegment: () => jumpSeg({ abs: cutSegments.length - 1, seek: true }),
      jumpCutStart,
      jumpCutEnd,
      jumpTimelineStart,
      jumpTimelineEnd,
      timelineZoomIn: () => zoomRel(1),
      timelineZoomOut: () => zoomRel(-1),
      batchPreviousFile: () => batchFileJump(-1, false),
      batchNextFile: () => batchFileJump(1, false),
      batchOpenPreviousFile: () => batchFileJump(-1, true),
      batchOpenNextFile: () => batchFileJump(1, true),
      batchOpenSelectedFile,
      closeBatch,
      removeCurrentSegment: () => removeSegment(currentSegIndexSafe, true),
      removeCurrentCutpoint: () => removeSegment(currentSegIndexSafe),
      undo: () => cutSegmentsHistory.back(),
      redo: () => cutSegmentsHistory.forward(),
      labelCurrentSegment: () => labelSegment(currentSegIndexSafe),
      addSegment,
      duplicateCurrentSegment,
      toggleLastCommands,
      export: () => onExportPress(),
      extractCurrentSegmentFramesAsImages,
      extractSelectedSegmentsFramesAsImages,
      reorderSegsByStartTime,
      invertAllSegments,
      fillSegmentsGaps,
      combineOverlappingSegments,
      combineSelectedSegments,
      createFixedDurationSegments,
      createNumSegments,
      createFixedByteSizedSegments,
      createRandomSegments,
      alignSegmentTimesToKeyframes,
      shuffleSegments,
      clearSegments,
      toggleSegmentsList,
      toggleStreamsSelector,
      extractAllStreams,
      convertFormatCurrentFile: () => userHtml5ifyCurrentFile(),
      convertFormatBatch,
      concatBatch,
      toggleKeyframeCutMode: () => toggleKeyframeCut(true),
      toggleCaptureFormat,
      toggleStripAudio,
      toggleStripVideo,
      toggleStripSubtitle,
      toggleStripThumbnail,
      toggleStripCurrentFilter: () => applyEnabledStreamsFilter(),
      toggleStripAll,
      toggleDarkMode,
      setStartTimeOffset: askStartTimeOffset,
      deselectAllSegments,
      selectAllSegments,
      selectOnlyCurrentSegment,
      editCurrentSegmentTags,
      toggleCurrentSegmentSelected,
      invertSelectedSegments,
      removeSelectedSegments,
      fixInvalidDuration: tryFixInvalidDuration,
      decimate: tryDecimate,
      shiftAllSegmentTimes,
      increaseVolume: () => setPlaybackVolume((val) => Math.min(1, val + 0.07)),
      decreaseVolume: () => setPlaybackVolume((val) => Math.max(0, val - 0.07)),
      makeCursorTimeZero: () => setStartTimeOffset(-commandedTimeRef.current),
      toggleMuted,
      copySegmentsToClipboard,
      reloadFile: () => setCacheBuster((v) => v + 1),
      quit: () => mainApi.quitApp(),
      closeCurrentFile: () => { closeFileWithConfirm(); },
      exportYouTube,
      showStreamsSelector: handleShowStreamsSelectorClick,
      html5ify: () => userHtml5ifyCurrentFile({ ignoreRememberedValue: true }),
      openFilesDialog,
      openDirDialog,
      toggleSettings,
      openSendReportDialog: () => { openSendReportDialogWithState(); },
      detectBlackScenes,
      detectSilentScenes,
      detectSceneChanges,
      readAllKeyframes,
      createSegmentsFromKeyframes,
      toggleWaveformMode,
      toggleShowThumbnails,
      toggleShowKeyframes,
      showIncludeExternalStreamsDialog,
      toggleFullscreenVideo,
      selectAllMarkers,
      selectSegmentsByLabel,
      selectSegmentsByExpr,
      labelSelectedSegments,
      mutateSegmentsByExpr,

      // also called from menu (note: no longer a toggle. Esc must be used to close it because it's a dialog now):
      toggleKeyboardShortcuts,
      generateOverviewWaveform,
    };

    return ret;
  }, [togglePlaySelectedSegments, toggleLoopSelectedSegments, pause, timelineToggleComfortZoom, captureSnapshot, captureSnapshotAsCoverArt, captureSnapshotToClipboard, setCutStart, setCutEnd, cleanupFilesDialog, splitCurrentSegment, focusSegmentAtCursor, selectSegmentsAtCursor, increaseRotation, jumpCutStart, jumpCutEnd, jumpTimelineStart, jumpTimelineEnd, batchOpenSelectedFile, closeBatch, addSegment, duplicateCurrentSegment, toggleLastCommands, extractCurrentSegmentFramesAsImages, extractSelectedSegmentsFramesAsImages, reorderSegsByStartTime, invertAllSegments, fillSegmentsGaps, combineOverlappingSegments, combineSelectedSegments, createFixedDurationSegments, createNumSegments, createFixedByteSizedSegments, createRandomSegments, alignSegmentTimesToKeyframes, shuffleSegments, clearSegments, toggleSegmentsList, toggleStreamsSelector, extractAllStreams, convertFormatBatch, concatBatch, toggleCaptureFormat, toggleStripAudio, toggleStripVideo, toggleStripSubtitle, toggleStripThumbnail, toggleStripAll, toggleDarkMode, askStartTimeOffset, deselectAllSegments, selectAllSegments, selectOnlyCurrentSegment, editCurrentSegmentTags, toggleCurrentSegmentSelected, invertSelectedSegments, removeSelectedSegments, tryFixInvalidDuration, tryDecimate, shiftAllSegmentTimes, toggleMuted, copySegmentsToClipboard, handleShowStreamsSelectorClick, openFilesDialog, openDirDialog, toggleSettings, detectBlackScenes, detectSilentScenes, detectSceneChanges, readAllKeyframes, createSegmentsFromKeyframes, toggleWaveformMode, toggleShowThumbnails, toggleShowKeyframes, showIncludeExternalStreamsDialog, toggleFullscreenVideo, selectAllMarkers, selectSegmentsByLabel, selectSegmentsByExpr, labelSelectedSegments, mutateSegmentsByExpr, toggleKeyboardShortcuts, generateOverviewWaveform, checkFileOpened, cutSegments, seekRel, keyboardSeekAccFactor, togglePlay, play, userChangePlaybackRate, goToTimecode, keyboardNormalSeekSpeed, keyboardSeekSpeed2, keyboardSeekSpeed3, seekRelPercent, seekClosestKeyframe, shortStep, jumpSeg, zoomRel, batchFileJump, removeSegment, currentSegIndexSafe, cutSegmentsHistory, labelSegment, onExportPress, userHtml5ifyCurrentFile, toggleKeyframeCut, applyEnabledStreamsFilter, setPlaybackVolume, commandedTimeRef, closeFileWithConfirm, openSendReportDialogWithState]);

  const getKeyboardAction = useCallback((action: MainKeyboardAction) => mainActions[action], [mainActions]);

  const keyUpActions = useMemo(() => {
    function seekReset() {
      seekAccelerationRef.current = 1;
    }
    return {
      seekBackwards: () => seekReset(),
      seekBackwards2: () => seekReset(),
      seekBackwards3: () => seekReset(),
      seekForwards: () => seekReset(),
      seekForwards2: () => seekReset(),
      seekForwards3: () => seekReset(),
    };
  }, []);

  const { keyboardLayoutMap, updateKeyboardLayout } = useKeyboard({ keyBindings, keyUpActions, getKeyboardAction, closeExportConfirm, exportConfirmOpen });

  useEffect(() => {
    // eslint-disable-next-line unicorn/prefer-add-event-listener
    document.ondragover = dragPreventer;
    // eslint-disable-next-line unicorn/prefer-add-event-listener
    document.ondragend = dragPreventer;

    ipcRenderer.send('renderer-ready');
  }, []);

  useEffect(() => {
    ipcRenderer.send('setAskBeforeClose', askBeforeClose && isFileOpened);
  }, [askBeforeClose, isFileOpened]);

  const extractSingleStream = useCallback(async (index: number) => {
    if (!filePath) return;

    if (workingRef.current) return;
    try {
      setWorking({ text: i18n.t('Extracting track') });
      // setStreamsSelectorShown(false);
      const [firstExtractedPath] = await extractStreams({ customOutDir, streams: mainStreams.filter((s) => s.index === index) });
      if (!hideAllNotifications && firstExtractedPath != null) {
        showOsNotification(i18n.t('Track has been extracted'));
        openExportFinishedDialog({ filePath: firstExtractedPath, children: i18n.t('Track has been extracted') });
      }
    } catch (err) {
      showOsNotification(i18n.t('Failed to extract track'));

      if (err instanceof RefuseOverwriteError) {
        showRefuseToOverwrite();
      } else if (err instanceof UserFacingError) {
        errorToast(err.message);
      } else {
        errorToast(i18n.t('Failed to extract track'));
        console.error('Failed to extract track', err);
      }
    } finally {
      setWorking(undefined);
    }
  }, [customOutDir, extractStreams, filePath, hideAllNotifications, mainStreams, openExportFinishedDialog, setWorking, showOsNotification, workingRef]);

  const batchFilePaths = useMemo(() => batchFiles.map((f) => f.path), [batchFiles]);

  const onVideoError = useCallback(async () => {
    const error = videoRef.current?.error;
    if (!error) return;
    if (playbackCopyPendingRef.current) return;
    if (!fileUri) return; // Probably MEDIA_ELEMENT_ERROR: Empty src attribute

    if (suppressVideoErrorToastRef.current) {
      diagnosticLog('video.error.suppressed', { code: error.code, message: error.message, fileUri, reason: 'folder-delete-open-next' });
      return;
    }

    diagnosticLog('video.error', { code: error.code, message: error.message, fileUri, usingPreviewFile });
    console.error('onVideoError', error.message, error.code);

    try {
      const PIPELINE_ERROR_READ = 2; // e.g. file has been moved after opening https://github.com/mifi/lossless-cut/issues/2423
      const PIPELINE_ERROR_DECODE = 3; // This usually happens when the user presses play or seeks, but the video is not actually playable. To reproduce: "RX100VII PCM audio timecode.MP4" or see https://github.com/mifi/lossless-cut/issues/804
      const MEDIA_ERR_SRC_NOT_SUPPORTED = 4; // Test: issue-668-3.20.1.m2ts - NOTE: DEMUXER_ERROR_COULD_NOT_OPEN and DEMUXER_ERROR_NO_SUPPORTED_STREAMS is also 4

      if (
        (
          (
            // MEDIA_ERR_SRC_NOT_SUPPORTED generally means we need to convert to supported format,
            error.code === MEDIA_ERR_SRC_NOT_SUPPORTED
            // _however_ this error can also happen half way into playback if the file has some corruption
            // but in that case we also get: "DEMUXER_ERROR_COULD_NOT_PARSE: FFmpegDemuxer: PTS is not defined 4"
            // and we don't want to auto convert in that case:
            && !error.message?.startsWith('DEMUXER_ERROR_COULD_NOT_PARSE')
          )
          || error.code === PIPELINE_ERROR_DECODE
        )
        && !usingPreviewFile // if we are already using preview file, we shouldn't try to do it again
        && filePath
        && !(error.code === MEDIA_ERR_SRC_NOT_SUPPORTED && error.message?.startsWith('DEMUXER_ERROR_COULD_NOT_PARSE'))
      ) {
        if (workingRef.current) return;
        try {
          setWorking({ text: i18n.t('Converting to supported format') });

          console.log('Trying to convert to supported format');

          // A valid duration is needed to create a html5ified dummy (`fastest`).
          if (!isDurationValid(parseFfprobeDuration(mainFileFormat?.duration))) {
            throw new UserFacingError(i18n.t('Invalid duration'));
          }

          if (hasVideo || hasAudio) {
            await html5ifyAndLoadWithPreferences(customOutDir, filePath, 'fastest', hasVideo, hasAudio);
            showNotNativelySupportedMessage();
          }
        } catch (err) {
          if (err instanceof UserFacingError) {
            throw err;
          }
          console.error(err);
          showPlaybackFailedMessage();
        } finally {
          setWorking(undefined);
        }
      } else if (error.code === PIPELINE_ERROR_READ) { // file is not readable or was removed
        getSwal().toast.fire({ icon: 'error', timer: 10000, text: i18n.t('Failed to read file. Perhaps it has been moved?') });
      }
    } catch (err) {
      toastError(err);
    }
  }, [videoRef, fileUri, diagnosticLog, usingPreviewFile, filePath, workingRef, setWorking, mainFileFormat?.duration, hasVideo, hasAudio, html5ifyAndLoadWithPreferences, customOutDir, showNotNativelySupportedMessage]);

  const onVideoFocus = useCallback<FocusEventHandler<HTMLVideoElement>>((e) => {
    // prevent video element from stealing focus in fullscreen mode https://github.com/mifi/lossless-cut/issues/543#issuecomment-1868167775
    e.target.blur();
  }, []);

  const onVideoClick = useCallback(() => togglePlay(), [togglePlay]);

  const tryExportEdlFile = useCallback(async (type: EdlExportType) => {
    if (!checkFileOpened() || selectedSegments.length === 0) return;
    await withErrorHandling(async () => {
      await exportEdlFile({ type, cutSegments: selectedSegments, customOutDir, filePath, getFrameCount });
    }, i18n.t('Failed to export project'));
  }, [checkFileOpened, customOutDir, filePath, getFrameCount, selectedSegments, withErrorHandling]);

  const importEdlFile = useCallback(async (type: EdlImportType) => {
    if (!checkFileOpened()) return;

    await withErrorHandling(async () => {
      const edl = await askForEdlImport({ type, fps: detectedFps, fileDuration, defaultPath: type === 'llc' ? getOutDir(customOutDir, filePath) : getFileDir(filePath) });
      if (edl.length > 0) loadCutSegments({ segments: edl, append: true, clampDuration: fileDuration });
    }, i18n.t('Failed to import project file'));
  }, [checkFileOpened, customOutDir, detectedFps, fileDuration, filePath, loadCutSegments, withErrorHandling]);

  useEffect(() => {
    const openFiles = (filePaths: string[]) => { userOpenFiles(filePaths.map((p) => resolvePathIfNeeded(p))); };

    async function actionWithCatch(fn: () => Promise<void>) {
      try {
        await fn();
      } catch (err) {
        handleError({ err });
      }
    }

    const allActions = [
      // actions with arguments:
      [
        'openFiles',
        async (...argsRaw: unknown[]) => {
          await openFiles(...openFilesActionArgsSchema.parse(argsRaw));
        },
      ] as const,
      [
        'goToTimecodeDirect',
        async (...argsRaw: unknown[]) => {
          await goToTimecodeDirect(...goToTimecodeDirectArgsSchema.parse(argsRaw));
        },
      ] as const,
      ...Object.entries({
        // todo separate actions per type and move them into mainActions? https://github.com/mifi/lossless-cut/issues/254#issuecomment-932649424
        importEdlFile,
        exportEdlFile: tryExportEdlFile,
        promptDownloadMediaUrl: promptDownloadMediaUrlWrapper,
      }).map(([key, fn]) => [
        key,
        async (...args: unknown[]) => {
          await (fn as (...args2: unknown[]) => Promise<void>)(...args);
        },
      ] as const),
      // all main actions (no arguments):
      ...Object.entries(mainActions).map(([key, fn]) => [
        key,
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        async () => {
          await fn();
        },
      ] as const),
    ];

    const allActionsMap = Object.fromEntries(allActions);

    const actionsWithCatch = allActions.map(([key, fn]) => [
      key,
      (...args: Parameters<typeof fn>) => actionWithCatch(() => fn(...args)),
    ] as const);

    async function tryApiAction(_event: IpcRendererEvent, { id, action, args }: ApiActionRequest) {
      console.log('API action:', action, args);
      try {
        const fn = allActionsMap[action];
        if (!fn) throw new Error(`Action not found: ${action}`);
        // todo validate arguments
        await (args != null ? fn(...args) : fn());
      } catch (err) {
        console.error(err);
        ipcRenderer.send('apiActionResponse', { id, error: err instanceof Error ? err.message : String(err) });
        return;
      }
      ipcRenderer.send('apiActionResponse', { id });
    }

    const ipcActions = actionsWithCatch.map(([key, fn]) => [
      key,
      (_event: IpcRendererEvent, ...args: Parameters<typeof fn>) => actionWithCatch(() => fn(...args)),
    ] as const);

    ipcActions.forEach(([key, action]) => ipcRenderer.on(key, action));
    ipcRenderer.on('apiAction', tryApiAction);

    return () => {
      ipcActions.forEach(([key, action]) => ipcRenderer.off(key, action));
      ipcRenderer.off('apiAction', tryApiAction);
    };
  }, [checkFileOpened, customOutDir, detectedFps, filePath, getFrameCount, getKeyboardAction, goToTimecodeDirect, handleError, importEdlFile, loadCutSegments, mainActions, promptDownloadMediaUrlWrapper, selectedSegments, toggleKeyboardShortcuts, tryExportEdlFile, userOpenFiles]);

  const handleBatchFilesDrop = useCallback<DragEventHandler<HTMLDivElement>>(async (ev) => {
    ev.preventDefault();
    if (!ev.dataTransfer) return;
    await withErrorHandling(async () => {
      const filePaths = [...ev.dataTransfer.files].map((f) => webUtils.getPathForFile(f));
      await mainApi.focusWindow();
      batchLoadPaths(filePaths, true);
    });
  }, [batchLoadPaths, withErrorHandling]);

  const handleStreamSourceFileDrop = useCallback<DragEventHandler<HTMLDivElement>>(async (ev) => {
    ev.preventDefault();
    if (!ev.dataTransfer) return;
    await withErrorHandling(async () => {
      const filePaths = [...ev.dataTransfer.files].map((f) => webUtils.getPathForFile(f));
      if (filePaths.length !== 1) return;
      await mainApi.focusWindow();
      addStreamSourceFile(filePaths[0]!);
    });
  }, [addStreamSourceFile, withErrorHandling]);

  useEffect(() => {
    async function onDrop(ev: DragEvent) {
      ev.preventDefault();
      if (!ev.dataTransfer) return;
      const filePaths = [...ev.dataTransfer.files].map((f) => webUtils.getPathForFile(f));
      await mainApi.focusWindow();
      userOpenFiles(filePaths);
    }
    const element = videoContainerRef.current;
    element?.addEventListener('drop', onDrop);
    return () => element?.removeEventListener('drop', onDrop);
  }, [userOpenFiles, videoContainerRef]);

  useEffect(() => {
    function onDrop(ev: DragEvent) {
      // default drop handler to prevent new electron window from popping up https://github.com/electron/electron/issues/39839
      ev.preventDefault();
    }
    document.body.addEventListener('drop', onDrop);
    return () => document.body.removeEventListener('drop', onDrop);
  }, []);

  const renderOutFmt = useCallback((style: CSSProperties) => (
    <OutputFormatSelect style={style} detectedFileFormat={detectedFileFormat} fileFormat={fileFormat} onOutputFormatUserChange={onOutputFormatUserChange} />
  ), [detectedFileFormat, fileFormat, onOutputFormatUserChange]);

  const onTunerRequested = useCallback((type: TunerType) => {
    setSettingsVisible(false);
    setTunerVisible(type);
    if (type === 'waveformHeight') {
      setWaveformMode('waveform');
    }
  }, [setWaveformMode]);

  useEffect(() => {
    if (!isStoreBuild && !hasDisabledNetworking()) loadMifiLink().then(setMifiLink);
  }, []);

  useEffect(() => {
    (async () => {
      setFfmpegInfo(await runStartupCheck({ customFfPath, onError: ({ title, message }) => setGenericError({ title, err: message }) }));
    })();
  }, [customFfPath, setGenericError]);

  const appContext = useMemo<AppContextType>(() => ({
    working,
    setWorking,
    handleError,
    showGenericDialog,
    confirmDialog,
    keyboardLayoutMap,
    updateKeyboardLayout,
  }), [confirmDialog, handleError, keyboardLayoutMap, setWorking, showGenericDialog, updateKeyboardLayout, working]);


  const showLeftBar = batchFiles.length > 0 || folderPlaylistFiles.length > 0 || isFileOpened;

  function renderSubtitles() {
    if (!activeSubtitle) return null;
    return <track default kind="subtitles" label={activeSubtitle.lang} srcLang="en" src={activeSubtitle.url} />;
  }

  // throw new Error('Test error boundary');

  const baseColorStyle = useMemo(() => ({ color: 'var(--gray-12)', background: 'var(--gray-1)', colorScheme: darkMode ? 'only dark' : 'only light' }), [darkMode]);

  const rootClass = useMemo(() => [
    ...(darkMode ? ['dark-theme'] : []),
    ...(prefersReducedMotion ? ['no-animations'] : []),
  ].join(' '), [darkMode, prefersReducedMotion]);

  const rootStyle = useMemo<CSSProperties>(() => ({ ...baseColorStyle, display: 'flex', flexDirection: 'column', height: '100vh', transition: darkModeTransition }), [baseColorStyle]);

  return (
    <Theme appearance={darkMode ? 'dark' : 'light'} accentColor="cyan">
    <MotionConfig reducedMotion={reducedMotion}>
      <AppContext.Provider value={appContext}>
        <SegColorsContext.Provider value={segColorsContext}>
          <UserSettingsContext.Provider value={userSettingsContext}>
            <div className={rootClass} style={rootStyle} id="app-root">
              <div style={{ display: fullscreenActive ? 'none' : undefined, opacity: fullscreenActive ? 0 : 1, transition: 'opacity 0.2s ease', pointerEvents: fullscreenActive ? 'none' : 'auto' }}>
                <TopMenu
                  filePath={filePath}
                fileFormat={fileFormat}
                changeEnabledStreamsFilter={changeEnabledStreamsFilter}
                applyEnabledStreamsFilter={applyEnabledStreamsFilter}
                enabledStreamsFilter={enabledStreamsFilter}
                clearOutDir={clearOutDir}
                isCustomFormatSelected={isCustomFormatSelected}
                renderOutFmt={renderOutFmt}
                toggleSettings={toggleSettings}
                numStreamsToCopy={numStreamsToCopy}
                numStreamsTotal={numStreamsTotal}
                setStreamsSelectorShown={setStreamsSelectorShown}
                selectedSegments={segmentsOrInverse.selected}
                  toggleDarkMode={toggleDarkMode}
                />
              </div>

              {fullscreenActive && fullscreenLeftBarVisible && showLeftBar && (
                <div style={{ position: 'fixed', left: 0, top: 8, bottom: 8, width: leftBarWidth + 120, zIndex: fullscreenBottomHover ? 5 : 15, pointerEvents: 'none', overflow: 'visible', display: 'flex', alignItems: 'stretch' }}>
                    <BatchFilesList
                      page={playlistPage}
                      setPage={setPlaylistPage}
                      selectedBatchFiles={selectedBatchFiles}
                      setSelectedBatchFiles={setSelectedBatchFiles}
                      filePath={filePath}
                      width={leftBarWidth}
                      batchFiles={batchFiles}
                      setBatchFiles={setBatchFiles}
                      onBatchFileSelect={onBatchFileSelect}
                      batchListRemoveFile={batchListRemoveFile}
                      closeBatch={closeBatch}
                      onMergeFilesClick={concatBatch}
                      onBatchConvertToSupportedFormatClick={convertFormatBatch}
                      onDrop={handleBatchFilesDrop}
                      folderPlaylistFiles={folderPlaylistFiles}
                      folderPlaylistSortMode={folderPlaylistSortMode}
                      setFolderPlaylistSortMode={setFolderPlaylistSortMode}
                      onFolderPlaylistFileSelect={onFolderPlaylistFileSelect}
                      addFolderPlaylistFileToBatch={addFolderPlaylistFileToBatch}
                      onDeleteFolderPlaylistFiles={deleteFolderPlaylistFiles}
                      onRenameFile={renameVideoFile}
                    />
                </div>
              )}

              {fullscreenActive && fullscreenRightBarVisible && showRightBar && isFileOpened && filePath != null && (
                <div style={{ position: 'fixed', right: 0, top: 8, bottom: 8, width: rightBarWidth, zIndex: fullscreenBottomHover ? 5 : 15, pointerEvents: 'auto', overflow: 'hidden', display: 'flex', alignItems: 'stretch' }}>
                    <SegmentList
                      width={rightBarWidth}
                      currentSegIndex={currentSegIndexSafe}
                      cutSegments={cutSegments}
                      inverseCutSegments={inverseCutSegments}
                      getFrameCount={getFrameCount}
                      formatTimecode={formatTimecode}
                      onSegClick={setCurrentSegIndex}
                      updateSegOrder={updateSegOrder}
                      updateSegOrders={updateSegOrders}
                      onLabelSegment={labelSegment}
                      currentCutSeg={currentCutSeg}
                      firstSegmentAtCursor={firstSegmentAtCursor}
                      addSegment={addSegment}
                      onDuplicateSegmentClick={duplicateSegment}
                      removeSegment={removeSegment}
                      onRemoveSelected={removeSelectedSegments}
                      toggleSegmentsList={toggleSegmentsList}
                      splitCurrentSegment={splitCurrentSegment}
                      selectedSegments={segmentsOrInverse.selected}
                      onSelectSingleSegment={selectOnlySegment}
                      onToggleSegmentSelected={toggleSegmentSelected}
                      onDeselectAllSegments={deselectAllSegments}
                      onSelectAllSegments={selectAllSegments}
                      onInvertSelectedSegments={invertSelectedSegments}
                      onExtractSegmentsFramesAsImages={extractSegmentsFramesAsImages}
                      onExtractSelectedSegmentsFramesAsImages={extractSelectedSegmentsFramesAsImages}
                      jumpSegStart={jumpSegStart}
                      jumpSegEnd={jumpSegEnd}
                      onSelectSegmentsByLabel={selectSegmentsByLabel}
                      onSelectSegmentsByExpr={selectSegmentsByExpr}
                      onSelectAllMarkers={selectAllMarkers}
                      onMutateSegmentsByExpr={mutateSegmentsByExpr}
                      onLabelSelectedSegments={labelSelectedSegments}
                      updateSegAtIndex={updateSegAtIndex}
                      editingSegmentTags={editingSegmentTags}
                      editingSegmentTagsSegmentIndex={editingSegmentTagsSegmentIndex}
                      setEditingSegmentTags={setEditingSegmentTags}
                      setEditingSegmentTagsSegmentIndex={setEditingSegmentTagsSegmentIndex}
                      onEditSegmentTags={onEditSegmentTags}
                      getSegEstimatedSize={getSegEstimatedSize}
                    />
                </div>
              )}

              <div style={{ flexGrow: 1, display: 'flex', overflowY: 'hidden' }}>
                <AnimatePresence>
                  {showLeftBar && !fullscreenActive && (
                    <BatchFilesList
                      page={playlistPage}
                      setPage={setPlaylistPage}
                      selectedBatchFiles={selectedBatchFiles}
                      setSelectedBatchFiles={setSelectedBatchFiles}
                      filePath={filePath}
                      width={leftBarWidth}
                      batchFiles={batchFiles}
                      setBatchFiles={setBatchFiles}
                      onBatchFileSelect={onBatchFileSelect}
                      batchListRemoveFile={batchListRemoveFile}
                      closeBatch={closeBatch}
                      onMergeFilesClick={concatBatch}
                      onBatchConvertToSupportedFormatClick={convertFormatBatch}
                      onDrop={handleBatchFilesDrop}
                      folderPlaylistFiles={folderPlaylistFiles}
                      folderPlaylistSortMode={folderPlaylistSortMode}
                      setFolderPlaylistSortMode={setFolderPlaylistSortMode}
                      onFolderPlaylistFileSelect={onFolderPlaylistFileSelect}
                      addFolderPlaylistFileToBatch={addFolderPlaylistFileToBatch}
                      onDeleteFolderPlaylistFiles={deleteFolderPlaylistFiles}
                      onRenameFile={renameVideoFile}
                    />
                  )}
                </AnimatePresence>

                {/* Middle part (also shown in fullscreen): */}
                <div style={{ position: 'relative', flexGrow: 1, overflow: 'hidden' }} ref={videoContainerRef}>
                  {!isFileOpened && <NoFileLoaded mifiLink={mifiLink} currentCutSeg={currentCutSeg} onClick={openFilesDialog} darkMode={darkMode} keyBindingByAction={keyBindingByAction} />}

                  <div className="no-user-select" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, visibility: !isFileOpened || !hasVideo || bigWaveformEnabled ? 'hidden' : undefined }} onWheel={onTimelineWheel}>
                    {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
                    <PreparedVideo
                      data-testid="main-video"
                      className={styles['video']}
                      tabIndex={-1}
                      muted={playbackVolume === 0 || compatPlayerEnabled}
                      videoRef={videoRef}
                      prepared={usingPreviewFile ? undefined : currentPlaybackSource?.video}
                      onRelease={releasePreparedVideo}
                      volume={playbackVolume}
                      rate={playbackRate}
                      style={{
                        ...mainVideoStyle,
                        ...(fullscreenActive ? { width: '100%', height: '100%', maxWidth: 'none', maxHeight: 'none' } : {}),
                      }}
                      src={fileUri}
                      onPlay={onStartPlaying}
                      onPause={onStopPlaying}
                      onAbort={onVideoAbort}
                      onDurationChange={onDurationChange}
                      onLoadedMetadata={handleVideoLoadedMetadata}
                      onCanPlay={handleVideoCanPlay}
                      onEnded={handleVideoEnded}
                      onTimeUpdate={onTimeUpdate}
                      onError={onVideoError}
                      onClick={onVideoClick}
                      onDoubleClick={toggleFullscreenVideo}
                      onFocusCapture={onVideoFocus}
                      onSeeked={onSeeked}
                    >
                      {renderSubtitles()}
                    </PreparedVideo>

                    {playbackFilePath != null && compatPlayerEnabled && <MediaSourcePlayer rotate={effectiveRotation} filePath={playbackMediaFilePath ?? filePath!} videoStream={activeVideoStream} audioStreams={activeAudioStreams} masterVideoRef={videoRef}
                        ffmpegHwaccel={ffmpegHwaccel} ffmpegPreviewEncoder={ffmpegPreviewEncoder} baseVideoStyle={mainVideoStyle} mediaSourceQuality={mediaSourceQuality} onPreviewFailed={handleCompatPreviewFailed}
                        onPreviewReady={handleCompatPreviewReady} />}

                    {playbackCopyCoverUri != null && (
                      <video
                        aria-hidden
                        ref={playbackCopyCoverVideoRef}
                        muted
                        preload="auto"
                        src={playbackCopyCoverUri}
                        onLoadedMetadata={handlePlaybackCopyCoverLoadedMetadata}
                        onCanPlay={handlePlaybackCopyPreloaded}
                        onTransitionEnd={handlePlaybackCopyCoverTransitionEnd}
                        style={{
                          ...mainVideoStyle,
                          position: 'absolute',
                          inset: 0,
                          zIndex: 2,
                          pointerEvents: 'none',
                          opacity: playbackCopyCover?.visible ? 1 : 0,
                          transition: 'opacity 180ms ease',
                          ...(fullscreenActive ? { width: '100%', height: '100%', maxWidth: 'none', maxHeight: 'none' } : {}),
                        }}
                      />
                    )}
                  </div>

                  <canvas
                    aria-hidden
                    data-testid="video-transition-cover"
                    data-visible={videoTransitionCoverVisible}
                    data-capture-count={videoTransitionCapture.count}
                    data-captured-width={videoTransitionCapture.width}
                    data-captured-height={videoTransitionCapture.height}
                    ref={videoTransitionCanvasRef}
                    onTransitionEnd={handleVideoTransitionEnd}
                    style={{
                      ...mainVideoStyle,
                      position: 'absolute',
                      inset: 0,
                      zIndex: 20,
                      pointerEvents: 'none',
                      opacity: videoTransitionCoverVisible ? 1 : 0,
                      transition: 'opacity 120ms ease-out',
                      background: 'black',
                      ...(fullscreenActive ? { width: '100%', height: '100%', maxWidth: 'none', maxHeight: 'none' } : {}),
                    }}
                  />

                  {overlayCleanupSelecting && (
                    <div
                      role="presentation"
                      onPointerDown={onOverlayCleanupSelectionPointerDown}
                      onPointerMove={onOverlayCleanupSelectionPointerMove}
                      onPointerUp={onOverlayCleanupSelectionPointerUp}
                      style={{
                        position: 'absolute',
                        inset: 0,
                        zIndex: 80,
                        cursor: 'crosshair',
                        background: 'rgba(0, 0, 0, .08)',
                      }}
                    >
                      <div
                        style={{
                          position: 'absolute',
                          top: 10,
                          left: '50%',
                          transform: 'translateX(-50%)',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '.6em',
                          padding: '.45em .7em',
                          borderRadius: 6,
                          background: 'var(--black-a9)',
                          color: 'white',
                          border: '1px solid rgba(255,255,255,.18)',
                          boxShadow: '0 .25em 1em rgba(0,0,0,.35)',
                          fontSize: 13,
                          fontWeight: 600,
                          pointerEvents: 'auto',
                        }}
                        onPointerDown={(event) => event.stopPropagation()}
                      >
                        <span>{t('Drag around the overlay area to clean up')}</span>
                        <button type="button" onClick={cancelOverlayCleanupAreaSelection} style={{ height: 24 }}>
                          {t('Cancel')}
                        </button>
                      </div>

                      {overlayCleanupSelectionStyle != null && <div style={overlayCleanupSelectionStyle} />}
                    </div>
                  )}

                  {codDeathScanRunning && (
                    <div
                      className="no-user-select"
                      style={{
                        position: 'absolute',
                        top: 10,
                        left: '50%',
                        transform: 'translateX(-50%)',
                        maxWidth: 'min(72vw, 760px)',
                        padding: '.4em .75em',
                        borderRadius: 6,
                        background: 'var(--black-a8)',
                        color: 'var(--gray-12)',
                        border: '1px solid var(--gray-7)',
                        boxShadow: '0 .2em .9em rgba(0,0,0,.35)',
                        backdropFilter: 'blur(6px)',
                        fontSize: 13,
                        fontWeight: 600,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        zIndex: 35,
                        pointerEvents: 'none',
                      }}
                      title={codDeathScanStatus}
                    >
                      {codDeathScanQueue.length > 0
                        ? t('{{status}} · Queue: {{count}}', { status: codDeathScanStatus ?? t('COD Assist: OCR scanning deaths and killcams'), count: codDeathScanQueue.length })
                        : (codDeathScanStatus ?? t('COD Assist: OCR scanning deaths and killcams'))}
                    </div>
                  )}

                  {fullscreenActive && filePath != null && (
                    <div
                      className="no-user-select"
                      style={{
                        position: 'fixed',
                        top: 12,
                        left: '50%',
                        transform: 'translateX(-50%)',
                        maxWidth: 'min(72vw, 900px)',
                        padding: '.45em .85em',
                        borderRadius: '.6em',
                        background: 'var(--black-a8)',
                        color: 'var(--gray-12)',
                        border: '1px solid var(--gray-7)',
                        boxShadow: '0 .25em 1.2em rgba(0,0,0,.45)',
                        backdropFilter: 'blur(7px)',
                        fontSize: 14,
                        fontWeight: 600,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        zIndex: 30,
                        opacity: fullscreenUiVisible ? 1 : 0,
                        transition: 'opacity 0.18s ease',
                        pointerEvents: 'none',
                      }}
                      title={filePath}
                    >
                      {basename(filePath)}
                    </div>
                  )}

                  {bigWaveformEnabled && <BigWaveform waveforms={waveforms} relevantTime={relevantTime} playing={playing} fileDurationNonZero={fileDurationNonZero} zoom={zoomUnrounded} seekRel={seekRel} darkMode={darkMode} />}

                  {compatPlayerEnabled && (
                    <div style={{ position: 'absolute', top: 0, right: 0, left: 0, marginTop: '1em', marginLeft: '1em', color: 'var(--gray-12)', opacity: 0.7, display: 'flex', alignItems: 'center', pointerEvents: 'none' }}>
                      {isRotationSet ? (
                        <>
                          <MdRotate90DegreesCcw size={26} style={{ marginRight: 5 }} />
                          {t('Rotation preview')}
                        </>
                      ) : (
                        <>
                          {t('FFmpeg-assisted playback')}
                        </>
                      )}

                      <div style={{ cursor: 'pointer', pointerEvents: 'initial', color: 'var(--gray-12)', opacity: 0.7, padding: '.2em', marginLeft: '.5em' }} role="button" onClick={() => incrementMediaSourceQuality()} title={t('Select playback quality')}>{mediaSourceQualities[mediaSourceQuality]}</div>

                      {!compatPlayerRequired && <FaRegTimesCircle role="button" style={{ cursor: 'pointer', pointerEvents: 'initial', verticalAlign: 'middle', padding: '.2em' }} onClick={handleHideCompatPlayerClick} />}
                    </div>
                  )}

                  {isFileOpened && (
                    <div className="no-user-select" style={{ position: 'absolute', right: 0, bottom: 0, marginBottom: 10, display: 'flex', alignItems: 'flex-end' }}>
                      <VolumeControl playbackVolume={playbackVolume} setPlaybackVolume={setPlaybackVolume} onToggleMutedClick={toggleMuted} />

                      {shouldShowPlaybackStreamSelector && (
                        <PlaybackStreamSelector subtitleStreams={subtitleStreams} videoStreams={videoStreams} audioStreams={audioStreams} activeSubtitleStreamIndex={activeSubtitleStreamIndex} activeVideoStreamIndex={activeVideoStreamIndex} activeAudioStreamIndexes={activeAudioStreamIndexes} onActiveSubtitleChange={onActiveSubtitleChange} onActiveVideoStreamChange={onActiveVideoStreamChange} onActiveAudioStreamsChange={onActiveAudioStreamsChange} />
                      )}

                      {!showRightBar && (
                        <IoMdMenu
                          title={t('Show sidebar')}
                          size={30}
                          role="button"
                          style={{ marginRight: 10, color: 'var(--gray-12)', opacity: 0.7 }}
                          onClick={toggleSegmentsList}
                        />
                      )}
                    </div>
                  )}

                    {fullscreen && (
                      <div style={{ position: 'absolute', bottom: 0, left: 0, height: '.1em', backgroundColor: 'var(--red-9)', width: calculateTimelinePercent(playerTime, fileDuration) }} />
                    )}
                </div>

                <AnimatePresence>
                  {showRightBar && isFileOpened && filePath != null && !fullscreenActive && (
                    <SegmentList
                      width={rightBarWidth}
                      currentSegIndex={currentSegIndexSafe}
                      cutSegments={cutSegments}
                      inverseCutSegments={inverseCutSegments}
                      getFrameCount={getFrameCount}
                      formatTimecode={formatTimecode}
                      onSegClick={setCurrentSegIndex}
                      updateSegOrder={updateSegOrder}
                      updateSegOrders={updateSegOrders}
                      onLabelSegment={labelSegment}
                      currentCutSeg={currentCutSeg}
                      firstSegmentAtCursor={firstSegmentAtCursor}
                      addSegment={addSegment}
                      onDuplicateSegmentClick={duplicateSegment}
                      removeSegment={removeSegment}
                      onRemoveSelected={removeSelectedSegments}
                      toggleSegmentsList={toggleSegmentsList}
                      splitCurrentSegment={splitCurrentSegment}
                      selectedSegments={segmentsOrInverse.selected}
                      onSelectSingleSegment={selectOnlySegment}
                      onToggleSegmentSelected={toggleSegmentSelected}
                      onDeselectAllSegments={deselectAllSegments}
                      onSelectAllSegments={selectAllSegments}
                      onInvertSelectedSegments={invertSelectedSegments}
                      onExtractSegmentsFramesAsImages={extractSegmentsFramesAsImages}
                      onExtractSelectedSegmentsFramesAsImages={extractSelectedSegmentsFramesAsImages}
                      jumpSegStart={jumpSegStart}
                      jumpSegEnd={jumpSegEnd}
                      onSelectSegmentsByLabel={selectSegmentsByLabel}
                      onSelectSegmentsByExpr={selectSegmentsByExpr}
                      onSelectAllMarkers={selectAllMarkers}
                      onMutateSegmentsByExpr={mutateSegmentsByExpr}
                      onLabelSelectedSegments={labelSelectedSegments}
                      updateSegAtIndex={updateSegAtIndex}
                      editingSegmentTags={editingSegmentTags}
                      editingSegmentTagsSegmentIndex={editingSegmentTagsSegmentIndex}
                      setEditingSegmentTags={setEditingSegmentTags}
                      setEditingSegmentTagsSegmentIndex={setEditingSegmentTagsSegmentIndex}
                      onEditSegmentTags={onEditSegmentTags}
                      getSegEstimatedSize={getSegEstimatedSize}
                    />
                  )}
                </AnimatePresence>
              </div>

              <div className="no-user-select" style={{
                ...bottomStyle,
                position: fullscreenActive ? 'fixed' : 'relative',
                left: fullscreenActive ? 0 : undefined,
                right: fullscreenActive ? 0 : undefined,
                bottom: fullscreenActive ? 0 : undefined,
                zIndex: 20,
                opacity: !screenfull.isEnabled || !screenfull.isFullscreen || fullscreenUiVisible ? 1 : 0,
                transition: 'opacity 0.18s ease',
                pointerEvents: !screenfull.isEnabled || !screenfull.isFullscreen || fullscreenUiVisible ? 'auto' : 'none',
              }}>
                <Timeline
                  displayTime={displayTime}
                  displayTimeFrameCount={getFrameCount(displayTime)}
                  shouldShowKeyframes={shouldShowKeyframes}
                  waveforms={waveforms}
                  overviewWaveform={overviewWaveform}
                  shouldShowWaveform={shouldShowWaveform}
                  waveformEnabled={waveformEnabled}
                  waveformHeight={waveformHeight}
                  showThumbnails={showThumbnails}
                  neighbouringKeyFrames={neighbouringKeyFrames}
                  thumbnails={thumbnailsSorted}
                  codDeathMarkers={codDeathMarkersVisible ? codDeathMarkers : []}
                  codFinalKillcamMarkers={codDeathMarkersVisible ? codFinalKillcamMarkers : []}
                  codDeathMarkerRemoveMode={codDeathMarkerRemoveMode}
                  onRemoveCodMarker={removeCodMarker}
                  playerTime={playerTime}
                  commandedTime={commandedTime}
                  relevantTime={relevantTime}
                  commandedTimeRef={commandedTimeRef}
                  startTimeOffset={startTimeOffset}
                  zoom={zoom}
                  seekAbs={seekAbs}
                  fileDurationNonZero={fileDurationNonZero}
                  cutSegments={cutSegments}
                  setCurrentSegIndex={setCurrentSegIndex}
                  removeSegment={removeSegment}
                  removeSelectedSegments={removeSelectedSegments}
                  clearSegments={clearSegments}
                  selectOnlySegment={selectOnlySegment}
                  addSegment={addSegment}
                  splitCurrentSegment={splitCurrentSegment}
                  labelSegment={labelSegment}
                  updateSegAtIndex={updateSegAtIndex}
                  duplicateSegment={duplicateSegment}
                  jumpSegStart={jumpSegStart}
                  jumpSegEnd={jumpSegEnd}
                  currentSegIndexSafe={currentSegIndexSafe}
                  currentCutSeg={currentCutSeg}
                  inverseCutSegments={inverseCutSegments}
                  formatTimecode={formatTimecode}
                  zoomWindowStartTime={zoomWindowStartTime}
                  zoomWindowEndTime={zoomWindowEndTime}
                  onZoomWindowStartTimeChange={setZoomWindowStartTime}
                  onGenerateOverviewWaveformClick={generateOverviewWaveform}
                  playing={playing}
                  isFileOpened={isFileOpened}
                  onWheel={onTimelineWheel}
                  darkMode={darkMode}
                  setCutTime={setCutTime}
                    setHoveringTime={setHoveringTime}
                />

                <BottomBar
                  zoom={zoom}
                  setZoom={zoomAbs}
                  timelineToggleComfortZoom={timelineToggleComfortZoom}
                  hasVideo={hasVideo}
                  isRotationSet={isRotationSet}
                  rotation={rotation}
                  areWeCutting={areWeCutting}
                  increaseRotation={increaseRotation}
                  cleanupFilesDialog={cleanupFilesDialog}
                  captureSnapshot={captureSnapshot}
                  onExportPress={onExportPress}
                  segmentsToExport={segmentsToExport}
                  seekAbs={seekAbs}
                  currentSegIndexSafe={currentSegIndexSafe}
                  cutSegments={cutSegments}
                  currentCutSeg={currentCutSeg}
                  selectedSegments={selectedSegments}
                  setCutStart={setCutStart}
                  setCutEnd={setCutEnd}
                  setCurrentSegIndex={setCurrentSegIndex}
                  jumpCutStart={jumpCutStart}
                  openPreviousFile={openPreviousFile}
                  openNextFile={openNextFile}
                  jumpToEndAndPause={jumpToEndAndPause}
                  startTimeOffset={startTimeOffset}
                  setCutTime={setCutTime}
                  playing={playing}
                  shortStep={shortStep}
                  seekClosestKeyframe={seekClosestKeyframe}
                  togglePlay={togglePlay}
                  showThumbnails={showThumbnails}
                  toggleShowThumbnails={toggleShowThumbnails}
                  toggleWaveformMode={toggleWaveformMode}
                  waveformMode={waveformMode}
                  hasAudio={hasAudio}
                  keyframesEnabled={keyframesEnabled}
                  toggleShowKeyframes={toggleShowKeyframes}
                  detectedFps={detectedFps}
                  toggleLoopSelectedSegments={toggleLoopSelectedSegments}
                  toggleLoopCurrentSegment={toggleLoopCurrentSegment}
                  isFileOpened={isFileOpened}
                  darkMode={darkMode}
                  outputPlaybackRate={outputPlaybackRate}
                  setOutputPlaybackRate={setOutputPlaybackRate}
                  formatTimecode={formatTimecode}
                  parseTimecode={parseTimecode}
                  playbackRate={playbackRate}
                  setPlaybackRate={setPlaybackRate}
                  currentFrame={currentFrame}
                  playbackMode={playbackMode}
                  onFindCodDeaths={findCodDeaths}
                  codDeathMarkersCount={codDeathMarkers.length}
                  codFinalKillcamMarkersCount={codFinalKillcamMarkers.length}
                  codDeathMarkersVisible={codDeathMarkersVisible}
                  codDeathMarkerRemoveMode={codDeathMarkerRemoveMode}
                  codDeathScanRunning={codDeathScanRunning}
                  codDeathScanQueueCount={codDeathScanQueue.length}
                  onToggleCodDeathMarkersVisible={toggleCodDeathMarkersVisible}
                  onToggleCodDeathMarkerRemoveMode={toggleCodDeathMarkerRemoveMode}
                  onClearCodDeathMarkers={clearCodDeathMarkers}
                />
              </div>

              {tunerVisible != null && <ValueTuners type={tunerVisible} onFinished={() => setTunerVisible(undefined)} />}

              {/* Dialogs */}

              <ExportConfirm hvc1NeededStreams={hvc1NeededStreams} areWeCutting={areWeCutting} segmentsOrInverse={segmentsOrInverse} segmentsToExport={segmentsToExport} willMerge={willMerge} visible={exportConfirmOpen} onClosePress={closeExportConfirm} onExportConfirm={onExportConfirm} renderOutFmt={renderOutFmt} outputDir={outputDir} numStreamsTotal={numStreamsTotal} numStreamsToCopy={numStreamsToCopy} onShowStreamsSelectorClick={handleShowStreamsSelectorClick} outFormat={fileFormat} cutFileTemplate={cutFileTemplateOrDefault} cutMergedFileTemplate={cutMergedFileTemplateOrDefault} generateCutFileNames={generateCutFileNames} generateCutMergedFileNames={generateCutMergedFileNames} currentSegIndexSafe={currentSegIndexSafe} mainCopiedThumbnailStreams={mainCopiedThumbnailStreams} needSmartCut={needSmartCut} isEncoding={isEncoding} encBitrate={encBitrate} setEncBitrate={setEncBitrate} toggleSettings={toggleSettings} outputPlaybackRate={outputPlaybackRate} lossyMode={lossyMode} overlayCleanup={overlayCleanup} setOverlayCleanup={setOverlayCleanup} mainVideoDimensions={mainVideoDimensions} neighbouringKeyFrames={neighbouringKeyFrames} findNearestKeyFrameTime={findNearestKeyFrameTime} onSelectOverlayCleanupArea={startOverlayCleanupAreaSelection} />

              <Dialog.Root open={streamsSelectorShown} onOpenChange={setStreamsSelectorShown}>
                <Dialog.Portal>
                  <Dialog.Overlay />
                  <Dialog.Content style={{ width: '80em' }}>
                    <Dialog.Title>{t('Tracks')}</Dialog.Title>
                    <Dialog.Description>{t('Click to select which tracks to keep when exporting:')}</Dialog.Description>

                    {mainStreams && filePath != null && (
                      <StreamsSelector
                        outFormat={fileFormat}
                        confirmDialog={confirmDialog}
                        mainFilePath={filePath}
                        mainFileFormat={mainFileFormat}
                        mainFileChapters={mainFileChapters}
                        allFilesMeta={allFilesMeta}
                        externalFilesMeta={externalFilesMeta}
                        setExternalFilesMeta={setExternalFilesMeta}
                        showAddStreamSourceDialog={showIncludeExternalStreamsDialog}
                        mainFileStreams={mainStreams}
                        isCopyingStreamId={isCopyingStreamId}
                        toggleCopyStreamId={toggleCopyStreamId}
                        setCopyStreamIdsForPath={setCopyStreamIdsForPath}
                        onExtractAllStreamsPress={extractAllStreams}
                        onExtractStreamPress={extractSingleStream}
                        shortestFlag={shortestFlag}
                        setShortestFlag={setShortestFlag}
                        nonCopiedExtraStreams={nonCopiedExtraStreams}
                          paramsByFile={paramsByFile}
                          setParamsByFile={setParamsByFile}
                        updateStreamParams={updateStreamParams}
                        formatTimecode={formatTimecode}
                        loadSubtitleTrackToSegments={loadSubtitleTrackToSegments}
                        toggleCopyStreamIds={toggleCopyStreamIds}
                        changeEnabledStreamsFilter={changeEnabledStreamsFilter}
                        toggleCopyAllStreamsForPath={toggleCopyAllStreamsForPath}
                        onStreamSourceFileDrop={handleStreamSourceFileDrop}
                      />
                    )}

                    <Dialog.CloseButton />
                  </Dialog.Content>
                </Dialog.Portal>
              </Dialog.Root>

              <LastCommands visible={lastCommandsVisible} onTogglePress={toggleLastCommands} ffmpegCommandLog={ffmpegCommandLog} setFfmpegCommandLog={setFfmpegCommandLog} />

              <Dialog.Root open={settingsVisible} onOpenChange={toggleSettings}>
                <Dialog.Portal>
                  <Dialog.Overlay />
                  <Dialog.Content style={{ width: '60em' }}>
                    <Dialog.Title>{t('Settings')}</Dialog.Title>
                    <Dialog.Description>{t('Hover mouse over buttons in the main interface to see which function they have')}</Dialog.Description>

                    <Settings
                      onTunerRequested={onTunerRequested}
                      onKeyboardShortcutsDialogRequested={toggleKeyboardShortcuts}
                      askForCleanupChoices={askForCleanupChoices}
                      toggleStoreProjectInWorkingDir={toggleStoreProjectInWorkingDir}
                      clearOutDir={clearOutDir}
                      showAdvancedSettings={showAdvancedSettings}
                      setShowAdvancedSettings={setShowAdvancedSettings}
                    />
                    <Dialog.CloseButton />
                  </Dialog.Content>
                </Dialog.Portal>
              </Dialog.Root>

              <ConcatDialog isShown={batchFiles.length > 0 && concatDialogOpen} onHide={() => setConcatDialogOpen(false)} paths={batchFilePaths} mergedFileTemplate={mergedFileTemplateOrDefault} generateMergedFileNames={generateMergedFileNames} onConcat={userConcatFiles} setAlwaysConcatMultipleFiles={setAlwaysConcatMultipleFiles} alwaysConcatMultipleFiles={alwaysConcatMultipleFiles} fileFormat={fileFormat} setFileFormat={setFileFormat} detectedFileFormat={detectedFileFormat} setDetectedFileFormat={setDetectedFileFormat} onOutputFormatUserChange={onOutputFormatUserChange} />

              <KeyboardShortcuts isShown={keyboardShortcutsVisible} onHide={() => setKeyboardShortcutsVisible(false)} keyBindings={keyBindings} setKeyBindings={setKeyBindings} currentCutSeg={currentCutSeg} resetKeyBindings={resetKeyBindings} getKeyboardAction={getKeyboardAction} />

              {/* This should probably be last, so that it's always on top */}
              <AnimatePresence>
                {working && <Working text={working.text} progress={progress} onAbortClick={abortWorking} />}
              </AnimatePresence>

              <GenericDialog dialog={genericDialog} onOpenChange={(open) => !open && closeGenericDialog()} />

              <WhatsNew />

              <ErrorDialog error={genericError} onOpenChange={(open) => !open && setGenericError(undefined)} />
            </div>

            <SwalContainer darkMode={darkMode} style={baseColorStyle} />
          </UserSettingsContext.Provider>
        </SegColorsContext.Provider>
      </AppContext.Provider>
    </MotionConfig>
    </Theme>
  );
}

export default memo(App);
