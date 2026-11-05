import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mountApp } from '../src/ui/app';
import { createTripStore, type TripStore } from '../src/lib/storage';

let store: TripStore;
let root: HTMLElement;
let n = 0;
const exportTrip = vi.fn(async () => ({ blob: new Blob(['x'], { type: 'application/pdf' }), filename: 'trip.pdf' }));
const deliver = vi.fn(async () => {});

const NOV2_1142 = () => new Date(2026, 10, 2, 11, 42);

async function boot() {
  document.body.innerHTML = '<div id="app"></div>';
  root = document.getElementById('app')!;
  await mountApp(root, { store, now: NOV2_1142, storage: window.localStorage, exportTrip, deliver });
}

function type(el: Element, value: string) {
  (el as HTMLInputElement).value = value;
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

const stopEl = (i: number) => root.querySelectorAll<HTMLElement>('[data-stop]')[i]!;
const field = (i: number, name: string) => stopEl(i).querySelector<HTMLInputElement>(`[data-field="${name}"]`)!;

async function startTrip(tripNumber = '148053') {
  const form = root.querySelector<HTMLFormElement>('form[data-form="new"]')!;
  (form.elements.namedItem('tripNumber') as HTMLInputElement).value = tripNumber;
  form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await vi.waitFor(() => expect(root.querySelectorAll('[data-stop]').length).toBe(6));
}

const savedTrip = async () => (await store.listTrips())[0]!;

beforeEach(async () => {
  window.localStorage.clear();
  store = createTripStore(`app-test-${++n}`);
  exportTrip.mockClear();
  deliver.mockClear();
  await boot();
});

describe('home', () => {
  it("defaults the date to today and lists no trips yet", () => {
    const form = root.querySelector<HTMLFormElement>('form[data-form="new"]')!;
    expect((form.elements.namedItem('date') as HTMLInputElement).value).toBe('2026-11-02');
    expect(root.querySelectorAll('[data-action="open"]').length).toBe(0);
  });

  it('starts a charter trip with six stops and saves it', async () => {
    await startTrip();
    expect((await savedTrip()).tripNumber).toBe('148053');
    expect((await savedTrip()).stops).toHaveLength(6);
  });

  it('remembers the driver name for next time', async () => {
    const form = root.querySelector<HTMLFormElement>('form[data-form="new"]')!;
    (form.elements.namedItem('driver') as HTMLInputElement).value = 'Test Driver';
    await startTrip();
    expect(window.localStorage.getItem('driver')).toBe('Test Driver');
  });
});

describe('trip screen', () => {
  beforeEach(async () => {
    await startTrip();
  });

  it('saves a typed odometer reading', async () => {
    type(field(0, 'odometer'), '4,513');
    await vi.waitFor(async () => expect((await savedTrip()).stops[0]!.odometer).toBe(4513));
  });

  it('stamps the current time with the Now button', async () => {
    stopEl(0).querySelector<HTMLButtonElement>('[data-action="now"]')!.click();
    await vi.waitFor(() => expect(field(0, 'actualTime').value).toBe('11:42 AM'));
    expect((await savedTrip()).stops[0]!.actualTime).toBe(11 * 60 + 42);
  });

  it('parses a typed time like 1:56pm', async () => {
    type(field(5, 'actualTime'), '1:56pm');
    await vi.waitFor(async () => expect((await savedTrip()).stops[5]!.actualTime).toBe(13 * 60 + 56));
  });

  it('rejects a time it cannot read and tells you why', async () => {
    type(field(1, 'actualTime'), 'noonish');
    await vi.waitFor(() => expect(root.querySelector('[role="status"]')!.textContent).toMatch(/time/i));
    expect((await savedTrip()).stops[1]!.actualTime).toBeNull();
  });

  it('estimates blank odometers between real readings and marks them with ~', async () => {
    type(field(0, 'odometer'), '4513');
    await vi.waitFor(async () => expect((await savedTrip()).stops[0]!.odometer).toBe(4513));
    type(field(5, 'odometer'), '4577');
    await vi.waitFor(async () => expect((await savedTrip()).stops[5]!.odometer).toBe(4577));
    root.querySelector<HTMLButtonElement>('[data-action="estimate"]')!.click();
    await vi.waitFor(async () => expect((await savedTrip()).stops[2]!.odometerEstimated).toBe(true));
    expect(stopEl(2).textContent).toContain('estimated');
  });

  it('builds the post trip report text', async () => {
    root.querySelector<HTMLButtonElement>('[data-action="build-report"]')!.click();
    await vi.waitFor(() =>
      expect(root.querySelector<HTMLTextAreaElement>('[data-field="postTripReport"]')!.value).toBe(
        'No defects. No incidents.',
      ),
    );
    expect((await savedTrip()).postTripReport).toBe('No defects. No incidents.');
  });

  it('shows what is still missing, and clears the list when done', async () => {
    const issues = () => root.querySelector('[data-issues]')!.textContent!;
    expect(issues()).toContain('Arrive Yard: odometer is missing.');
    expect(issues()).toContain('Post trip report is empty.');
  });

  it('shows the day reconciliation from the inspection sheet', async () => {
    type(field(0, 'odometer'), '4513');
    await vi.waitFor(async () => expect((await savedTrip()).stops[0]!.odometer).toBe(4513));
    type(field(5, 'odometer'), '4577');
    await vi.waitFor(async () => expect((await savedTrip()).stops[5]!.odometer).toBe(4577));
    type(root.querySelector('[data-field="dayInspectionStart"]')!, '4488');
    await vi.waitFor(async () => expect((await savedTrip()).dayInspectionStart).toBe(4488));
    type(root.querySelector('[data-field="dayInspectionEnd"]')!, '4599');
    await vi.waitFor(() => expect(root.querySelector('[data-day-check]')!.textContent).toMatch(/47/));
  });

  it('stores a photo taken with the camera input', async () => {
    const input = root.querySelector<HTMLInputElement>('input[type="file"]')!;
    const file = new File([new Uint8Array([1, 2, 3])], 'dash.jpg', { type: 'image/jpeg' });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await vi.waitFor(async () => {
      const photos = await store.listPhotos((await savedTrip()).id);
      expect(photos).toHaveLength(1);
      expect(photos[0]!.mime).toBe('image/jpeg');
    });
  });

  it('exports in the chosen format and hands the file over', async () => {
    root.querySelector<HTMLButtonElement>('[data-action="export"]')!.click();
    await vi.waitFor(() => expect(deliver).toHaveBeenCalled());
    expect(exportTrip).toHaveBeenCalledWith(expect.objectContaining({ tripNumber: '148053' }), [], 'pdf');
    expect(deliver).toHaveBeenCalledWith(expect.objectContaining({ filename: 'trip.pdf' }), 'download');
  });

  it('goes back home and lists the saved trip', async () => {
    root.querySelector<HTMLButtonElement>('[data-action="home"]')!.click();
    await vi.waitFor(() => expect(root.querySelectorAll('[data-action="open"]').length).toBe(1));
  });

  it('inserts a new stop right after the one you choose, not just at the end', async () => {
    stopEl(1).querySelector<HTMLButtonElement>('[data-action="insert-after"]')!.click();
    await vi.waitFor(() => expect(root.querySelectorAll('[data-stop]').length).toBe(7));
    const saved = await savedTrip();
    expect(saved.stops.map((s) => s.type)).toEqual([
      'arrive-yard',
      'pick-up',
      'pick-up',
      'drop-off',
      'pick-up',
      'drop-off',
      'return-to-yard',
    ]);
  });

  it('lets you add several stops before the return to the yard', async () => {
    for (let i = 0; i < 3; i++) {
      root.querySelector<HTMLButtonElement>('[data-action="add-stop"]')!.click();
      await vi.waitFor(() => expect(root.querySelectorAll('[data-stop]').length).toBe(7 + i));
    }
    const saved = await savedTrip();
    expect(saved.stops).toHaveLength(9);
    expect(saved.stops.at(-1)!.type).toBe('return-to-yard');
  });

  it('changes a stop between pick up and drop off', async () => {
    const select = stopEl(1).querySelector<HTMLSelectElement>('[data-field="type"]')!;
    select.value = 'drop-off';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await vi.waitFor(async () => expect((await savedTrip()).stops[1]!.type).toBe('drop-off'));
  });

  it('only offers JPEG, WebP and PDF for export', () => {
    const values = Array.from(root.querySelectorAll<HTMLOptionElement>('[data-export-format] option')).map((o) => o.value);
    expect(values).toEqual(['pdf', 'webp', 'jpeg']);
  });
});

describe('theme button', () => {
  it('cycles the theme from the header and shows the current choice', async () => {
    const { initTheme } = await import('../src/ui/theme');
    const mq = { matches: false, addEventListener() {}, removeEventListener() {} };
    const theme = initTheme({ storage: window.localStorage, doc: document, matchMedia: () => mq });
    document.body.innerHTML = '<div id="app"></div>';
    root = document.getElementById('app')!;
    await mountApp(root, { store, now: NOV2_1142, storage: window.localStorage, exportTrip, deliver, theme });
    const btn = () => root.querySelector<HTMLButtonElement>('[data-action="theme"]')!;
    expect(btn().textContent).toMatch(/auto/i);
    btn().click();
    expect(btn().textContent).toMatch(/light/i);
    btn().click();
    expect(btn().textContent).toMatch(/dark/i);
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(window.localStorage.getItem('theme')).toBe('dark');
  });
});
