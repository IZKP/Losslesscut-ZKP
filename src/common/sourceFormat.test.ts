// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { getMpegAudioFormat } from './sourceFormat.js';

describe('MPEG audio container selection', () => {
  it('does not misclassify ordinary MP3 audio as MP2 based on a shared MIME type', () => {
    expect(getMpegAudioFormat('mp3', 'mp3')).toBe('mp3');
    expect(getMpegAudioFormat(undefined, 'mp3')).toBe('mp3');
  });
  it('retains the MP2 correction using codec or extension evidence', () => {
    expect(getMpegAudioFormat('mp2', 'mp3')).toBe('mp2');
    expect(getMpegAudioFormat(undefined, 'mp2')).toBe('mp2');
    expect(getMpegAudioFormat('mp3', 'mp2')).toBe('mp3');
  });
});
