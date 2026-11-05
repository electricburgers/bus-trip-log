import type { PdfPhoto } from '../lib/export';
import { encodeSummaryImage, type ImageEncoders, type PixelData } from '../lib/export';
import { layoutStack } from '../lib/layout';
import { formatTripSummary } from '../lib/trip';
import type { Trip, TripPhoto } from '../lib/types';

/** Browser-only helpers (canvas, createImageBitmap). The pure logic they use is unit tested in lib/. */

const MAX_EDGE = 1600;

async function decode(photo: TripPhoto): Promise<ImageBitmap> {
  return createImageBitmap(new Blob([photo.data], { type: photo.mime }));
}

/** Shrink and re-encode as JPEG so PDFs stay small and jsPDF can embed them. */
export async function photoToPdfPhoto(photo: TripPhoto): Promise<PdfPhoto> {
  const bmp = await decode(photo);
  const scale = Math.min(1, MAX_EDGE / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return { label: photo.label, format: 'JPEG', dataUrl: canvas.toDataURL('image/jpeg', 0.85) };
}

const WIDTH = 1080;
const PAD = 40;
const LINE = 44;

/** One tall canvas: the text summary on top, then every photo with a caption. */
export async function renderStackCanvas(trip: Trip, photos: TripPhoto[]): Promise<HTMLCanvasElement> {
  const lines = formatTripSummary(trip);
  const bitmaps = await Promise.all(photos.map(decode));
  const header = PAD * 2 + lines.length * LINE;
  const layout = layoutStack({
    width: WIDTH,
    padding: PAD,
    headerHeight: header,
    labelHeight: 44,
    gap: 24,
    photos: bitmaps.map((b) => ({ width: b.width, height: b.height })),
  });

  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = layout.height;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#111111';
  ctx.textBaseline = 'top';

  lines.forEach((line, i) => {
    ctx.font = `${line.bold ? '700' : '400'} ${i === 0 ? 34 : 28}px system-ui, sans-serif`;
    ctx.fillText(line.text, PAD, PAD + i * LINE, WIDTH - PAD * 2);
  });

  layout.items.forEach((item, i) => {
    ctx.font = '700 26px system-ui, sans-serif';
    ctx.fillText(photos[i]!.label, PAD, item.labelY + 8, WIDTH - PAD * 2);
    ctx.drawImage(bitmaps[i]!, PAD, item.imageY, item.imageWidth, item.imageHeight);
  });
  return canvas;
}

export function realEncoders(canvas: HTMLCanvasElement): ImageEncoders {
  return {
    canvasToBlob: (mime, quality) => new Promise((resolve) => canvas.toBlob(resolve, mime, quality)),
    async encodeJxl(pixels: PixelData) {
      // Loaded on demand: the WASM encoder is large and only needed for JPEG XL exports.
      const { default: encode } = await import('@jsquash/jxl/encode.js');
      const image = new ImageData(new Uint8ClampedArray(pixels.data), pixels.width, pixels.height);
      return encode(image, { quality: 85 });
    },
  };
}

export async function encodeCanvas(canvas: HTMLCanvasElement, format: 'webp' | 'jxl'): Promise<Blob> {
  const ctx = canvas.getContext('2d')!;
  const { width, height, data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return encodeSummaryImage({ width, height, data }, format, realEncoders(canvas));
}
