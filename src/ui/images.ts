import { mapSequential } from '../lib/async';
import { encodeSummaryImage, type PdfPhoto } from '../lib/export';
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
  try {
    return drawPdfPhoto(photo, bmp);
  } finally {
    bmp.close();
  }
}

function drawPdfPhoto(photo: TripPhoto, bmp: ImageBitmap): PdfPhoto {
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

/** Same face as the app (self-hosted Inter), so exports match what you see. */
const FONT = "'Inter', system-ui, sans-serif";
const WIDTH = 1080;
const PAD = 40;
const LINE = 44;

/** One tall canvas: the text summary on top, then every photo with a caption. */
export async function renderStackCanvas(trip: Trip, photos: TripPhoto[]): Promise<HTMLCanvasElement> {
  // Canvas text needs the web font to be loaded first, or it silently draws in the fallback.
  await Promise.all([document.fonts?.load(`400 28px ${FONT}`), document.fonts?.load(`700 28px ${FONT}`)]);
  const lines = formatTripSummary(trip);
  // Pass 1 reads only each photo's size; pass 2 decodes one at a time to draw it. Peak memory
  // is one full-size bitmap rather than all of them at once.
  const sizes = await mapSequential(photos, async (p) => {
    const bmp = await decode(p);
    const size = { width: bmp.width, height: bmp.height };
    bmp.close();
    return size;
  });
  const header = PAD * 2 + lines.length * LINE;
  const layout = layoutStack({
    width: WIDTH,
    padding: PAD,
    headerHeight: header,
    labelHeight: 44,
    gap: 24,
    photos: sizes,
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
    ctx.font = `${line.bold ? '700' : '400'} ${i === 0 ? 34 : 28}px ${FONT}`;
    ctx.fillText(line.text, PAD, PAD + i * LINE, WIDTH - PAD * 2);
  });

  await mapSequential(layout.items, async (item, i) => {
    ctx.font = `700 26px ${FONT}`;
    ctx.fillText(photos[i]!.label, PAD, item.labelY + 8, WIDTH - PAD * 2);
    const bmp = await decode(photos[i]!);
    ctx.drawImage(bmp, PAD, item.imageY, item.imageWidth, item.imageHeight);
    bmp.close();
  });
  return canvas;
}

export async function encodeCanvas(canvas: HTMLCanvasElement, format: 'webp' | 'jpeg'): Promise<Blob> {
  return encodeSummaryImage(format, (mime, quality) => new Promise((resolve) => canvas.toBlob(resolve, mime, quality)));
}
