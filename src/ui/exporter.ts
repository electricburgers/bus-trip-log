import { mapSequential } from '../lib/async';
import { buildPdf, EXPORT_FORMATS, exportFilename, type ExportFormat } from '../lib/export';
import type { Trip, TripPhoto } from '../lib/types';
import { encodeCanvas, photoToPdfPhoto, renderStackCanvas } from './images';

export interface ExportResult {
  blob: Blob;
  filename: string;
}

export type ExportTrip = (trip: Trip, photos: TripPhoto[], format: ExportFormat) => Promise<ExportResult>;

export const exportTrip: ExportTrip = async (trip, photos, format) => {
  const filename = exportFilename(trip, format);
  if (format === 'pdf') {
    const pdfPhotos = await mapSequential(photos, photoToPdfPhoto);
    const bytes = buildPdf(trip, pdfPhotos);
    return { blob: new Blob([bytes], { type: EXPORT_FORMATS.pdf.mime }), filename };
  }
  const canvas = await renderStackCanvas(trip, photos);
  return { blob: await encodeCanvas(canvas, format), filename };
};

/** Prefer the share sheet on phones (Save to Files, AirDrop, Mail); otherwise download. */
export async function deliver(result: ExportResult, mode: 'download' | 'share'): Promise<void> {
  const file = new File([result.blob], result.filename, { type: result.blob.type });
  if (mode === 'share' && navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title: result.filename });
    return;
  }
  const url = URL.createObjectURL(result.blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = result.filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
