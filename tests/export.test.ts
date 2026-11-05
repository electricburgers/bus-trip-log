import { describe, expect, it, vi } from 'vitest';
import { applyEstimates, createTrip, addStop, setStop } from '../src/lib/trip';
import { buildPdf, encodeSummaryImage, exportFilename, EXPORT_FORMATS } from '../src/lib/export';

function sampleTrip() {
  let t = createTrip({ date: '2026-11-02', tripNumber: '148053', driver: 'Manalo, Miguel' });
  t = addStop(t, { type: 'pick-up', name: 'Salon Centric', legMilesFromPrev: 5 }, 1);
  t = setStop(t, t.stops[0]!.id, { actualTime: 11 * 60 + 42, odometer: 4513 });
  t = setStop(t, t.stops[2]!.id, { actualTime: 13 * 60 + 56, odometer: 4577 });
  return { ...applyEstimates(t), postTripReport: 'No defects. No incidents.' };
}

// 1x1 red PNG
const PNG_1PX =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';

describe('exportFilename', () => {
  it('builds a sortable name from date and trip number', () => {
    expect(exportFilename(sampleTrip(), 'pdf')).toBe('trip-2026-11-02-148053.pdf');
    expect(exportFilename(sampleTrip(), 'webp')).toBe('trip-2026-11-02-148053.webp');
    expect(exportFilename(sampleTrip(), 'jpeg')).toBe('trip-2026-11-02-148053.jpg');
  });
  it('omits the trip number when blank and strips unsafe characters', () => {
    const t = { ...sampleTrip(), tripNumber: '' };
    expect(exportFilename(t, 'pdf')).toBe('trip-2026-11-02.pdf');
    expect(exportFilename({ ...sampleTrip(), tripNumber: 'A/B 1' }, 'pdf')).toBe('trip-2026-11-02-A-B-1.pdf');
  });
});

describe('EXPORT_FORMATS', () => {
  it('declares mime types for each format', () => {
    expect(EXPORT_FORMATS.pdf.mime).toBe('application/pdf');
    expect(EXPORT_FORMATS.webp.mime).toBe('image/webp');
    expect(EXPORT_FORMATS.jpeg.mime).toBe('image/jpeg');
    expect(Object.keys(EXPORT_FORMATS)).toEqual(['pdf', 'webp', 'jpeg']);
  });
});

describe('buildPdf', () => {
  it('produces a valid PDF containing the trip details', () => {
    const bytes = buildPdf(sampleTrip(), []);
    const head = new TextDecoder().decode(bytes.slice(0, 8));
    expect(head.startsWith('%PDF-')).toBe(true);
    const text = new TextDecoder('latin1').decode(bytes);
    expect(text).toContain('148053');
    expect(text).toContain('4513');
    expect(text).toContain('No defects. No incidents.');
  });

  it('adds one extra page per photo', () => {
    const photo = { label: 'Dash at yard', format: 'PNG' as const, dataUrl: `data:image/png;base64,${PNG_1PX}` };
    const none = new TextDecoder('latin1').decode(buildPdf(sampleTrip(), []));
    const two = new TextDecoder('latin1').decode(buildPdf(sampleTrip(), [photo, photo]));
    const pages = (s: string) => (s.match(/\/Type \/Page\b/g) ?? []).length;
    expect(pages(two)).toBe(pages(none) + 2);
  });
});

describe('encodeSummaryImage', () => {
  it('encodes WebP through the canvas encoder', async () => {
    const canvasToBlob = vi.fn(async () => new Blob(['w'], { type: 'image/webp' }));
    const blob = await encodeSummaryImage('webp', canvasToBlob);
    expect(canvasToBlob).toHaveBeenCalledWith('image/webp', 0.92);
    expect(blob.type).toBe('image/webp');
  });

  it('encodes JPEG through the canvas encoder', async () => {
    const canvasToBlob = vi.fn(async () => new Blob(['j'], { type: 'image/jpeg' }));
    const blob = await encodeSummaryImage('jpeg', canvasToBlob);
    expect(canvasToBlob).toHaveBeenCalledWith('image/jpeg', 0.92);
    expect(blob.type).toBe('image/jpeg');
  });

  it('rejects with a clear error if the browser cannot produce WebP bytes', async () => {
    const canvasToBlob = vi.fn(async () => new Blob(['p'], { type: 'image/png' }));
    await expect(encodeSummaryImage('webp', canvasToBlob)).rejects.toThrow(/webp/i);
  });

  it('rejects when the canvas returns nothing', async () => {
    await expect(encodeSummaryImage('jpeg', async () => null)).rejects.toThrow(/jpeg/i);
  });
});
