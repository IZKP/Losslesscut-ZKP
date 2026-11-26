import type { Config } from '../../../common/types';

export function getPreviewContentRect(box: { width: number, height: number }, image: { width: number, height: number }, fit: Config['videoFit']) {
  if (box.width <= 0 || box.height <= 0 || image.width <= 0 || image.height <= 0) return undefined;
  const sx = box.width / image.width;
  const sy = box.height / image.height;
  const contain = Math.min(sx, sy);
  let scale = contain;
  if (fit === 'cover') scale = Math.max(sx, sy);
  else if (fit === 'none') scale = 1;
  else if (fit === 'scale-down') scale = Math.min(1, contain);
  const width = fit === 'fill' ? box.width : image.width * scale;
  const height = fit === 'fill' ? box.height : image.height * scale;
  return { left: (box.width - width) / 2, top: (box.height - height) / 2, width, height };
}
