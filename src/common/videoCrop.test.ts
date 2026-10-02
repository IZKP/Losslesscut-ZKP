// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { addVideoCrops, readVideoCrop } from './videoCrop.js';

const line = (name: string, value: number) => `[trace_headers @ 123]  88 ${name} 00100 = ${value}\n`;
describe('lossless crop preserves pre-existing SPS cropping', () => {
  it('retains H.264 padding below a 360-pixel picture in 368 encoded rows', () => {
    const headers = line('frame_cropping_flag', 1) + line('frame_mbs_only_flag', 1) + line('frame_crop_left_offset', 0) + line('frame_crop_right_offset', 0) + line('frame_crop_top_offset', 0) + line('frame_crop_bottom_offset', 4);
    const existing = readVideoCrop(headers, 'h264');
    expect(existing).toEqual({ left: 0, right: 0, top: 0, bottom: 8 });
    expect(addVideoCrops(existing, { left: 16, right: 16, top: 8, bottom: 8 })).toEqual({ left: 16, right: 16, top: 8, bottom: 16 });
  });
  it('handles HEVC chroma crop units and already-cropped edges', () => {
    const headers = line('conformance_window_flag', 1) + line('chroma_format_idc', 1) + line('conf_win_left_offset', 2) + line('conf_win_right_offset', 3) + line('conf_win_top_offset', 4) + line('conf_win_bottom_offset', 5);
    expect(readVideoCrop(headers, 'hevc')).toEqual({ left: 4, right: 6, top: 8, bottom: 10 });
  });
  it('treats missing crop windows as zero only when the SPS explicitly says so', () => {
    expect(readVideoCrop(line('frame_cropping_flag', 0), 'h264')).toEqual({ left: 0, right: 0, top: 0, bottom: 0 });
    expect(() => readVideoCrop('', 'h264')).toThrow('Unable to read');
    expect(() => readVideoCrop(line('conformance_window_flag', 1), 'hevc')).toThrow('Incomplete');
  });
});
