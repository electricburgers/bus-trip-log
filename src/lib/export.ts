import { jsPDF } from 'jspdf';
import { formatTripSummary } from './trip';
import type { Trip } from './types';

export type ExportFormat = 'pdf' | 'webp' | 'jpeg';

export const EXPORT_FORMATS: Record<ExportFormat, { mime: string; ext: string; label: string }> = {
  pdf: { mime: 'application/pdf', ext: 'pdf', label: 'PDF (summary + photos)' },
  webp: { mime: 'image/webp', ext: 'webp', label: 'WebP image (summary + photos)' },
  jpeg: { mime: 'image/jpeg', ext: 'jpg', label: 'JPEG image (summary + photos)' },
};

export function exportFilename(trip: Trip, format: ExportFormat): string {
  const num = trip.tripNumber
    .trim()
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `trip-${trip.date}${num ? `-${num}` : ''}.${EXPORT_FORMATS[format].ext}`;
}

export interface PdfPhoto {
  label: string;
  /** jsPDF can embed JPEG or PNG. The app converts camera photos to JPEG first. */
  format: 'JPEG' | 'PNG';
  dataUrl: string;
}

// The built-in PDF fonts only cover Latin-1/WinAnsi, so swap characters they can't draw.
const pdfSafe = (s: string) => s.replace(/—/g, '-').replace(/–/g, '-').replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');

/** One summary page, then one page per photo. Returns the raw PDF bytes. */
export function buildPdf(trip: Trip, photos: PdfPhoto[]): Uint8Array<ArrayBuffer> {
  const doc = new jsPDF({ unit: 'pt', format: 'letter' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 48;
  const maxTextW = pageW - margin * 2;

  let y = margin;
  for (const line of formatTripSummary(trip)) {
    doc.setFont('helvetica', line.bold ? 'bold' : 'normal');
    doc.setFontSize(line.bold && y === margin ? 18 : 12);
    const wrapped = doc.splitTextToSize(pdfSafe(line.text) || ' ', maxTextW) as string[];
    for (const piece of wrapped) {
      if (y > pageH - margin) {
        doc.addPage();
        y = margin;
      }
      doc.text(piece, margin, y);
      y += line.bold && y === margin ? 28 : 18;
    }
  }

  for (const photo of photos) {
    doc.addPage();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text(pdfSafe(photo.label), margin, margin);
    const props = doc.getImageProperties(photo.dataUrl);
    const boxW = pageW - margin * 2;
    const boxH = pageH - margin * 2 - 24;
    const scale = Math.min(boxW / props.width, boxH / props.height);
    doc.addImage(photo.dataUrl, photo.format, margin, margin + 16, props.width * scale, props.height * scale);
  }

  return new Uint8Array(doc.output('arraybuffer'));
}

/** Canvas-backed encoder. Returns null if the browser can't produce that type. */
export type CanvasToBlob = (mime: string, quality: number) => Promise<Blob | null>;

/** Turn the rendered summary canvas into a WebP or JPEG file. */
export async function encodeSummaryImage(format: 'webp' | 'jpeg', canvasToBlob: CanvasToBlob): Promise<Blob> {
  const { mime, label } = EXPORT_FORMATS[format];
  const blob = await canvasToBlob(mime, 0.92);
  if (!blob || blob.type !== mime) {
    const name = format === 'webp' ? 'WebP' : 'JPEG';
    throw new Error(`This browser cannot encode ${name}. Try exporting as PDF instead. (${label})`);
  }
  return blob;
}
