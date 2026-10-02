import type { PreviewVideoEncoder } from './types.js';

// Used only for disposable assisted-playback frames, never lossless cuts or smart-cut joins.
// eslint-disable-next-line import/prefer-default-export
export function getPreviewEncoderArgs(encoder: PreviewVideoEncoder) {
  if (encoder === 'nvidia') return ['h264_nvenc', '-preset', 'p1', '-tune', 'ull', '-rc', 'constqp', '-qp', '10', '-bf', '0', '-zerolatency', '1'];
  if (encoder === 'intel') return ['h264_qsv', '-preset', 'veryfast', '-global_quality', '10', '-look_ahead', '0', '-bf', '0'];
  return ['libx264', '-preset', 'ultrafast', '-tune', 'zerolatency', '-crf', '10'];
}
