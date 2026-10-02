// FFprobe's mp3 demuxer also reads MP2. MIME audio/mpeg alone cannot distinguish the two.
// eslint-disable-next-line import/prefer-default-export
export function getMpegAudioFormat(codec: string | undefined, extension: string | undefined) {
  if (codec === 'mp2' || codec === 'mp3') return codec;
  return extension === 'mp2' ? 'mp2' : 'mp3';
}
