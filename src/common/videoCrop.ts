export interface VideoCrop {
  left: number,
  right: number,
  top: number,
  bottom: number,
}

// FFmpeg's trace_headers parser handles the SPS bitstream; offsets here are converted to pixels.
export function readVideoCrop(headers: string, codec: 'h264' | 'hevc'): VideoCrop {
  const value = (name: string) => {
    const match = headers.match(new RegExp(`\\b${name}\\s+[01]+\\s*=\\s*(\\d+)`));
    return match == null ? undefined : Number(match[1]);
  };
  const flag = value(codec === 'h264' ? 'frame_cropping_flag' : 'conformance_window_flag');
  if (flag == null) throw new Error('Unable to read source video cropping metadata');
  if (flag === 0) return { left: 0, right: 0, top: 0, bottom: 0 };
  const chroma = value('separate_colour_plane_flag') === 1 ? 0 : value('chroma_format_idc') ?? 1;
  const unitX = chroma === 1 || chroma === 2 ? 2 : 1;
  const unitY = (chroma === 1 ? 2 : 1) * (codec === 'h264' ? 2 - (value('frame_mbs_only_flag') ?? 1) : 1);
  const offset = (side: keyof VideoCrop) => {
    const field = codec === 'h264' ? `frame_crop_${side}_offset` : `conf_win_${side}_offset`;
    const number = value(field);
    if (number == null) throw new Error('Incomplete source video cropping metadata');
    return number * (side === 'left' || side === 'right' ? unitX : unitY);
  };
  return { left: offset('left'), right: offset('right'), top: offset('top'), bottom: offset('bottom') };
}

export function addVideoCrops(existing: VideoCrop, requested: VideoCrop): VideoCrop {
  return { left: existing.left + requested.left, right: existing.right + requested.right, top: existing.top + requested.top, bottom: existing.bottom + requested.bottom };
}
