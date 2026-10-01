// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { findAdjacentPlaylistFile } from './playlist';

describe('active playlist navigation', () => {
  it('uses the batch order independently of the folder order', () => {
    const batch = ['A', 'C', 'B'].map((path) => ({ path }));
    const folder = ['A', 'B', 'C'].map((path) => ({ path }));
    expect(findAdjacentPlaylistFile({ files: batch, path: 'A', direction: 1 })?.path).toBe('C');
    expect(findAdjacentPlaylistFile({ files: folder, path: 'A', direction: 1 })?.path).toBe('B');
    expect(findAdjacentPlaylistFile({ files: batch, path: 'C', direction: -1 })?.path).toBe('A');
  });

  it('skips unavailable videos without wrapping or inventing a selection', () => {
    const files = [{ path: 'A' }, { path: 'B', missing: true }, { path: 'C' }];
    expect(findAdjacentPlaylistFile({ files, path: 'A', direction: 1 })?.path).toBe('C');
    expect(findAdjacentPlaylistFile({ files, path: 'C', direction: -1 })?.path).toBe('A');
    expect(findAdjacentPlaylistFile({ files, path: 'C', direction: 1 })).toBeUndefined();
    expect(findAdjacentPlaylistFile({ files, path: 'other', direction: 1 })).toBeUndefined();
  });
});
