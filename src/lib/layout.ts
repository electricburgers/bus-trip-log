export interface StackInput {
  width: number;
  padding: number;
  /** Height reserved at the top for the text summary. */
  headerHeight: number;
  /** Height of each photo's caption line. */
  labelHeight: number;
  gap: number;
  photos: { width: number; height: number }[];
  /** Safety cap so a single tall photo can't blow past browser canvas limits. */
  maxPhotoHeight?: number;
}

export interface StackItem {
  labelY: number;
  imageY: number;
  imageWidth: number;
  imageHeight: number;
}

/**
 * Positions for the single tall image (WebP / JPEG XL export): the text summary on
 * top, then each photo scaled to the inner width with a caption above it.
 */
export function layoutStack(input: StackInput): { height: number; items: StackItem[] } {
  const { width, padding, headerHeight, labelHeight, gap, photos, maxPhotoHeight = 2400 } = input;
  const inner = width - padding * 2;
  const items: StackItem[] = [];
  let y = headerHeight;
  let height = headerHeight;

  for (const p of photos) {
    const scale = Math.min(inner / p.width, maxPhotoHeight / p.height);
    const imageWidth = Math.round(p.width * scale);
    const imageHeight = Math.round(p.height * scale);
    const labelY = y;
    const imageY = y + labelHeight;
    items.push({ labelY, imageY, imageWidth, imageHeight });
    y = imageY + imageHeight + gap;
    height = imageY + imageHeight + padding;
  }
  return { height, items };
}
