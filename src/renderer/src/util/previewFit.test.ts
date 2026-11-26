import { describe, expect, it } from 'vitest';
import { getPreviewContentRect } from './previewFit';

describe('cleanup selection uses the same geometry as preview object-fit', () => {
  const box = { width: 1000, height: 1000 };
  const video = { width: 1920, height: 1080 };
  it('maps the left edge to the first visible source pixel in cover mode', () => {
    const rect = getPreviewContentRect(box, video, 'cover')!;
    expect((-rect.left * video.width) / rect.width).toBeCloseTo(420);
    expect(rect.height).toBe(1000);
  });
  it('maps letterbox, stretch and unscaled content', () => {
    const contain = getPreviewContentRect(box, video, 'contain')!;
    expect(contain.left).toBeCloseTo(0);
    expect(contain.top).toBeCloseTo(218.75);
    expect(contain.height).toBeCloseTo(562.5);
    expect(getPreviewContentRect(box, video, 'fill')).toMatchObject({ left: 0, top: 0, ...box });
    expect(getPreviewContentRect(box, video, 'none')).toMatchObject({ left: -460, top: -40, ...video });
    expect(getPreviewContentRect(box, { width: 200, height: 100 }, 'scale-down')).toStrictEqual({ left: 400, top: 450, width: 200, height: 100 });
  });
});
