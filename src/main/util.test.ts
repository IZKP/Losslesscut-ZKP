// eslint-disable-next-line import-js/no-extraneous-dependencies
import { describe, expect, test } from 'vitest';
import { join, resolve, sep } from 'node:path';

import { parseCliKeyboardActionArgs, parseSettingsJson, resolveCliFileArgs } from './util.ts';

// build platform-native absolute paths so the test also passes on Windows
const cwd = resolve('/home/user/videos');

describe('resolveCliFileArgs', () => {
  test('resolves relative file args against the given cwd (#1571)', () => {
    expect(resolveCliFileArgs(['video.mp4', 'clips/a.mkv'], cwd)).toStrictEqual([join(cwd, 'video.mp4'), join(cwd, 'clips', 'a.mkv')]);
  });

  test('leaves absolute file args untouched (no normalization, e.g. through symlinks)', () => {
    const absolute = [resolve('/media/link'), '..', 'a.mp4'].join(sep);
    expect(resolveCliFileArgs([absolute], cwd)).toStrictEqual([absolute]);
  });
});

describe('parseCliKeyboardActionArgs', () => {
  test('resolves openFiles paths against the given cwd', () => {
    expect(parseCliKeyboardActionArgs('openFiles', ['["video.mp4"]'], cwd)).toStrictEqual([[join(cwd, 'video.mp4')]]);
  });

  test('parses JSON and JSON5, leaving other actions and malformed openFiles args untouched', () => {
    expect(parseCliKeyboardActionArgs('goToTimecodeDirect', ['{"time": "12.23"}'], cwd)).toStrictEqual([{ time: '12.23' }]);
    expect(parseCliKeyboardActionArgs('goToTimecodeDirect', ['{time: "12.23"}'], cwd)).toStrictEqual([{ time: '12.23' }]);
    expect(parseCliKeyboardActionArgs('openFiles', ['"video.mp4"'], cwd)).toStrictEqual(['video.mp4']);
  });

  test('throws on invalid JSON5', () => {
    expect(() => parseCliKeyboardActionArgs('goToTimecodeDirect', ['{time:'], cwd)).toThrow(/JSON5/);
  });
});

describe('parseSettingsJson', () => {
  test('accepts ZKP settings and older death-only records without losing nested data', () => {
    const overrides = {
      ffmpegHwaccel: 'cuda', ffmpegPreviewEncoder: 'nvidia', playbackBufferCount: 3, playbackBufferBudgetMb: 256,
      loopCurrentSegment: true, autoAdvanceOnCurrentFileRemoved: false, customOutDir: 'D:/exports',
      savedCustomOutDirs: [{ id: '1', group: 'A / B', label: 'Keep', path: 'D:/exports', updatedAt: 1 }],
      codDeathMarkersByFile: { clip: { markers: [1], visible: true, updatedAt: 1 } },
    };
    expect(parseSettingsJson(JSON.stringify(overrides))).toMatchObject({ success: true, data: overrides });
    expect(parseSettingsJson('{playbackBufferCount: 999}').success).toBe(false);
    expect(parseSettingsJson('{ffmpegPreviewEncoder: "other"}').success).toBe(false);
  });

  test('accepts a valid subset of the config (JSON5)', () => {
    expect(parseSettingsJson('{captureFormat:"jpeg", "keyframeCut":true}')).toMatchObject({ success: true, data: { captureFormat: 'jpeg', keyframeCut: true } });
  });

  test('rejects unknown keys and invalid values', () => {
    expect(parseSettingsJson('{captureFormt:"jpeg"}').success).toBe(false);
    expect(parseSettingsJson('{captureFormat:"gif"}').success).toBe(false);
    expect(parseSettingsJson('{language:"xx"}').success).toBe(false);
  });

  test('rejects invalid JSON5 without throwing', () => {
    expect(parseSettingsJson('{captureFormat:').success).toBe(false);
  });
});
