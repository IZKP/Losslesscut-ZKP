interface Chapter {
  start: number,
  end: number,
  name?: string | undefined,
}

// eslint-disable-next-line import/prefer-default-export
export function combineChapters({ files, defaultNames, useFileChapters }: {
  files: { duration: number, chapters: Chapter[] }[],
  defaultNames: (string | undefined)[] | undefined,
  useFileChapters: boolean,
}) {
  let offset = 0;
  return files.flatMap((file, index) => {
    const chapters = useFileChapters && file.chapters.length > 0
      ? file.chapters.map((chapter) => ({ ...chapter, start: offset + chapter.start, end: offset + chapter.end }))
      : (defaultNames == null ? [] : [{ start: offset, end: offset + file.duration, name: defaultNames[index] }]);
    offset += file.duration;
    if (chapters.some((chapter) => !Number.isFinite(chapter.start) || !Number.isFinite(chapter.end) || chapter.end < chapter.start)) throw new Error('Invalid chapter timestamps');
    return chapters;
  });
}
