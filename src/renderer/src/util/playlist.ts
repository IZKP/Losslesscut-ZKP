// eslint-disable-next-line import/prefer-default-export
export function findAdjacentPlaylistFile<T extends { path: string, missing?: boolean }>({ files, path, direction }: {
  files: T[],
  path: string | undefined,
  direction: number,
}) {
  const index = files.findIndex((file) => file.path === path);
  if (index === -1) return undefined;
  const candidates = direction > 0 ? files.slice(index + 1) : files.slice(0, index).reverse();
  return candidates.find((file) => !file.missing);
}
