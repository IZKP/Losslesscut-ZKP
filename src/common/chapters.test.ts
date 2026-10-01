// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { combineChapters } from './chapters.js';

describe('combining original chapters', () => {
  const files = [
    { duration: 10, chapters: [{ start: 2, end: 7, name: 'First' }] },
    { duration: 15, chapters: [{ start: 3, end: 12, name: 'Second' }] },
  ];
  it('preserves chapter names, durations, and offsets', () => {
    expect(combineChapters({ files, defaultNames: undefined, useFileChapters: true })).toEqual([
      { start: 2, end: 7, name: 'First' }, { start: 13, end: 22, name: 'Second' },
    ]);
  });
  it('does not reuse original timestamps when chapters are generated from cut segments', () => {
    expect(combineChapters({ files, defaultNames: ['Cut A', 'Cut B'], useFileChapters: false })).toEqual([
      { start: 0, end: 10, name: 'Cut A' }, { start: 10, end: 25, name: 'Cut B' },
    ]);
  });
  it('does not invent chapters for files without them when generation is disabled', () => {
    expect(combineChapters({ files: [{ duration: 10, chapters: [] }, files[1]!], defaultNames: undefined, useFileChapters: true })).toEqual([{ start: 13, end: 22, name: 'Second' }]);
  });
  it('rejects invalid chapter endpoints', () => {
    expect(() => combineChapters({ files: [{ duration: 10, chapters: [{ start: 8, end: 2 }] }], defaultNames: undefined, useFileChapters: true })).toThrow('Invalid chapter');
  });
});
