import type { CodMarkerData, Config } from '../common/types.js';

type MarkerStore = NonNullable<Config['codDeathMarkersByFile']>;

export function readCodMarkers(store: MarkerStore | undefined, path: string): CodMarkerData {
  const entry = store?.[path];
  return { markers: [...(entry?.markers ?? [])], finalKillcamMarkers: [...(entry?.finalKillcamMarkers ?? [])], visible: entry?.visible ?? true };
}

export function updateCodMarkers({ store = {}, path, data, now = Date.now() }: {
  store: MarkerStore | undefined,
  path: string,
  data: CodMarkerData,
  now?: number,
}): MarkerStore | undefined {
  const previous = readCodMarkers(store, path);
  const sameTimes = (a: number[], b: number[]) => a.length === b.length && a.every((time, index) => time === b[index]);
  if (previous.visible === data.visible && sameTimes(previous.markers, data.markers) && sameTimes(previous.finalKillcamMarkers, data.finalKillcamMarkers)) return undefined;
  // Unchanged files need neither a new marker record nor a rewrite of the entire preferences file.
  return Object.fromEntries(Object.entries({ ...store, [path]: { ...data, updatedAt: now } })
    .sort(([, a], [, b]) => b.updatedAt - a.updatedAt)
    .slice(0, 200));
}
