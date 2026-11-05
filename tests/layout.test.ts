import { describe, expect, it } from 'vitest';
import { layoutStack } from '../src/lib/layout';

describe('layoutStack', () => {
  const base = { width: 1000, padding: 20, headerHeight: 400, labelHeight: 30, gap: 10 };

  it('is just the header when there are no photos', () => {
    expect(layoutStack({ ...base, photos: [] })).toEqual({ height: 400, items: [] });
  });

  it('scales each photo to the inner width and stacks them under the header', () => {
    const out = layoutStack({ ...base, photos: [{ width: 2000, height: 1000 }, { width: 960, height: 1920 }] });
    // inner width = 960. First photo: 960x480. Second: 960x1920 (already 960 wide).
    expect(out.items[0]).toEqual({ labelY: 400, imageY: 430, imageWidth: 960, imageHeight: 480 });
    expect(out.items[1]).toEqual({ labelY: 920, imageY: 950, imageWidth: 960, imageHeight: 1920 });
    expect(out.height).toBe(950 + 1920 + 20);
  });

  it('caps a very tall photo so one image cannot blow the canvas limit', () => {
    const out = layoutStack({ ...base, maxPhotoHeight: 1200, photos: [{ width: 960, height: 4000 }] });
    expect(out.items[0]).toMatchObject({ imageHeight: 1200, imageWidth: 288 });
  });

  it('rounds to whole pixels', () => {
    const out = layoutStack({ ...base, photos: [{ width: 3, height: 1 }] });
    expect(Number.isInteger(out.items[0]!.imageHeight)).toBe(true);
  });
});
