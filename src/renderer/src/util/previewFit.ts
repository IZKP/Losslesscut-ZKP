import type { Config } from '../../../common/types';

export function getPreviewContentRect(box: { width: number, height: number }, image: { width: number, height: number }, fit: Config['videoFit']) {
  if (box.width <= 0 || box.height <= 0 || image.width <= 0 || image.height <= 0) return undefined;
  const sx = box.width / image.width;
  const sy = box.height / image.height;
  const contain = Math.min(sx, sy);
  const scale = fit === 'cover' ? Math.max(sx, sy) : fit === 'none' ? 1 : fit === 'scale-down' ? Math.min(1, contain) : contain;
  const width = fit === 'fill' ? box.width : image.width * scale;
  const height = fit === 'fill' ? box.height : image.height * scale;
  return { left: (box.width - width) / 2, top: (box.height - height) / 2, width, height };
}
