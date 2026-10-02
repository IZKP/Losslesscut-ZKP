// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { getPreviewEncoderArgs } from './previewEncoding.js';

describe('independent preview video encoding', () => {
  it('keeps the software encoder and quality flags as the default', () => {
    expect(getPreviewEncoderArgs('software')).toEqual(['libx264', '-preset', 'ultrafast', '-tune', 'zerolatency', '-crf', '10']);
  });
  it('uses GPU encoding without requesting a GPU decoder or B-frame latency', () => {
    for (const encoder of ['nvidia', 'intel'] as const) {
      const args = getPreviewEncoderArgs(encoder);
      expect(args[0]).toBe(encoder === 'nvidia' ? 'h264_nvenc' : 'h264_qsv');
      expect(args).not.toContain('-hwaccel');
      expect(args[args.indexOf('-bf') + 1]).toBe('0');
    }
  });
});
