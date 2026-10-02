// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { readCodMarkers, updateCodMarkers } from './codMarkerStore.js';

describe('main-process per-file COD marker persistence', () => {
  const store = { A: { markers: [1, 2], visible: true, updatedAt: 1 }, B: { markers: [3], finalKillcamMarkers: [4], visible: false, updatedAt: 2 } };
  it('reads old death-only data without exposing or mutating the whole collection', () => {
    const data = readCodMarkers(store, 'A');
    expect(data).toEqual({ markers: [1, 2], finalKillcamMarkers: [], visible: true });
    data.markers.push(9);
    expect(store.A.markers).toEqual([1, 2]);
  });
  it('does not save unchanged files or create records merely from viewing a new video', () => {
    expect(updateCodMarkers({ store, path: 'A', data: readCodMarkers(store, 'A') })).toBeUndefined();
    expect(updateCodMarkers({ store, path: 'new', data: readCodMarkers(store, 'new') })).toBeUndefined();
  });
  it('persists visibility, individual removal and clearing while retaining other files', () => {
    const result = updateCodMarkers({ store, path: 'B', data: { markers: [], finalKillcamMarkers: [], visible: true }, now: 8 });
    expect(result?.['A']).toEqual(store.A);
    expect(result?.['B']).toEqual({ markers: [], finalKillcamMarkers: [], visible: true, updatedAt: 8 });
    expect(store.B.markers).toEqual([3]);
  });
  it('bounds stored files and keeps the latest edit', () => {
    const many = Object.fromEntries(Array.from({ length: 200 }, (_, index) => [String(index), { markers: [1], visible: true, updatedAt: index }]));
    const result = updateCodMarkers({ store: many, path: 'new', data: { markers: [2], finalKillcamMarkers: [3], visible: true }, now: 999 });
    expect(Object.keys(result!)).toHaveLength(200);
    expect(result?.['0']).toBeUndefined();
    expect(result?.['new']?.finalKillcamMarkers).toEqual([3]);
  });
});
