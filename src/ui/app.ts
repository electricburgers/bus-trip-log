import { EXPORT_FORMATS, type ExportFormat } from '../lib/export';
import { parseOdometer, reconcileDay } from '../lib/odometer';
import { buildPostTripReport } from '../lib/report';
import type { TripStore } from '../lib/storage';
import { formatTime, parseTime } from '../lib/time';
import {
  addStop,
  applyEstimates,
  createCharterTemplate,
  formatTripSummary,
  removeStop,
  setStop,
  STOP_LABELS,
  tripIssues,
  type StopType,
  type Trip,
} from '../lib/trip';
import type { TripPhoto } from '../lib/types';
import type { ThemeController } from './theme';
import type { ExportResult, ExportTrip } from './exporter';

export const DEFAULT_DRIVER = 'Manalo, Miguel';
const PHOTO_LABELS = ['Dash odometer', 'Trip sheet', 'Vehicle inspection sheet', 'Other'];

export interface AppDeps {
  store: TripStore;
  now: () => Date;
  storage: Storage;
  exportTrip: ExportTrip;
  deliver: (result: ExportResult, mode: 'download' | 'share') => Promise<void>;
  theme?: ThemeController;
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const pad = (n: number) => String(n).padStart(2, '0');
const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const minutesOf = (d: Date) => d.getHours() * 60 + d.getMinutes();
const numOrBlank = (n: number | null) => (n === null ? '' : String(n));

const readFile = (file: File) =>
  new Promise<ArrayBuffer>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as ArrayBuffer);
    r.onerror = () => reject(r.error);
    r.readAsArrayBuffer(file);
  });

export async function mountApp(root: HTMLElement, deps: AppDeps): Promise<void> {
  const themeButton = () =>
    deps.theme
      ? `<button type="button" data-action="theme" class="small theme-toggle" aria-label="Color theme">${deps.theme.label()}</button>`
      : '';
  const { store, now, storage } = deps;
  let trip: Trip | null = null;
  let photos: TripPhoto[] = [];
  let message = '';
  let pendingLabel = PHOTO_LABELS[0]!;
  let exportFormat: ExportFormat = 'pdf';
  const reportDraft = { defects: '', incidents: '', notes: '' };
  let objectUrls: string[] = [];

  // ---------- rendering ----------

  const statusHtml = () => `<p role="status" class="status">${esc(message)}</p>`;

  function dayCheckText(t: Trip): string {
    const first = t.stops[0]?.odometer ?? null;
    const last = t.stops.at(-1)?.odometer ?? null;
    const r = reconcileDay({ dayStart: t.dayInspectionStart, dayEnd: t.dayInspectionEnd, tripStart: first, tripEnd: last });
    if (r.dayTotal === null) return 'Enter the inspection sheet’s beginning and ending mileage to cross-check the day.';
    if (r.tripMiles === null) return `Day: ${r.dayTotal} mi. Add the yard odometer readings to see the trip’s share.`;
    const warn = r.tripFitsInDay === false ? ' ⚠ The trip readings fall outside the day’s mileage — check for a typo.' : '';
    return `Day: ${r.dayTotal} mi · Trip: ${r.tripMiles} mi · Everything else: ${r.otherMiles} mi.${warn}`;
  }

  function issuesHtml(t: Trip): string {
    const issues = tripIssues(t);
    return issues.length
      ? issues.map((i) => `<li>${esc(i)}</li>`).join('')
      : '<li class="ok">Everything is filled in. Ready to hand in.</li>';
  }

  function homeHtml(trips: Trip[]): string {
    const driver = storage.getItem('driver') ?? DEFAULT_DRIVER;
    return `
      <header class="top"><h1>Bus Trip Log</h1>${themeButton()}</header>
      <main>
        <section class="card">
          <h2>New charter trip</h2>
          <form data-form="new">
            <label>Date <input type="date" name="date" value="${isoDate(now())}" required></label>
            <label>Trip # <input name="tripNumber" inputmode="numeric" autocomplete="off" placeholder="148053"></label>
            <label>Driver <input name="driver" value="${esc(driver)}" autocomplete="off"></label>
            <label>Client <input name="client" autocomplete="off" placeholder="Optional"></label>
            <button type="submit" class="primary">Start trip</button>
          </form>
        </section>
        <section class="card">
          <h2>Saved trips</h2>
          ${
            trips.length
              ? `<ul class="trips">${trips
                  .map(
                    (t) =>
                      `<li><button data-action="open" data-id="${esc(t.id)}">${esc(t.date)} · #${esc(t.tripNumber || '—')}</button></li>`,
                  )
                  .join('')}</ul>`
              : '<p class="muted">No trips yet.</p>'
          }
        </section>
        ${statusHtml()}
      </main>`;
  }

  function stopHtml(t: Trip, i: number): string {
    const s = t.stops[i]!;
    const yard = s.type === 'arrive-yard' || s.type === 'return-to-yard';
    return `
      <article class="stop" data-stop="${esc(s.id)}">
        <h3>${i + 1}. ${STOP_LABELS[s.type]}</h3>
        ${
          yard
            ? ''
            : `<label>Stop type
                <select data-field="type">
                  <option value="pick-up"${s.type === 'pick-up' ? ' selected' : ''}>Pick Up</option>
                  <option value="drop-off"${s.type === 'drop-off' ? ' selected' : ''}>Drop Off</option>
                </select>
              </label>`
        }
        <label>Place <input data-field="name" value="${esc(s.name)}" autocomplete="off" placeholder="${yard ? 'Yard' : 'Business name'}"></label>
        <div class="row">
          <label>Actual time
            <input data-field="actualTime" value="${esc(formatTime(s.actualTime))}" placeholder="1:56 PM" autocomplete="off">
          </label>
          <button type="button" data-action="now" class="small">Now</button>
        </div>
        <label>Odometer ${s.odometerEstimated ? '<span class="badge">estimated</span>' : ''}
          <input data-field="odometer" inputmode="decimal" value="${esc(numOrBlank(s.odometer))}" placeholder="4513">
        </label>
        ${
          i > 0
            ? `<label class="leg">Sheet miles from previous stop <small>(for estimates)</small>
                <input data-field="legMilesFromPrev" inputmode="decimal" value="${esc(numOrBlank(s.legMilesFromPrev))}">
              </label>`
            : ''
        }
        <div class="row">
          <button type="button" data-action="photo" data-label="Dash odometer" class="small">📷 Dash photo</button>
          ${yard ? '' : '<button type="button" data-action="remove-stop" class="small danger">Remove stop</button>'}
        </div>
        ${i < t.stops.length - 1 ? '<button type="button" data-action="insert-after" class="small">＋ Add a stop after this one</button>' : ''}
      </article>`;
  }

  function photosHtml(): string {
    const canPreview = typeof URL.createObjectURL === 'function';
    objectUrls.forEach((u) => URL.revokeObjectURL?.(u));
    objectUrls = [];
    const items = photos
      .map((p) => {
        let img = '';
        if (canPreview) {
          const url = URL.createObjectURL(new Blob([p.data], { type: p.mime }));
          objectUrls.push(url);
          img = `<img src="${url}" alt="${esc(p.label)}">`;
        }
        return `<figure>${img}<figcaption>${esc(p.label)} <button data-action="remove-photo" data-id="${esc(p.id)}" class="small danger">Delete</button></figcaption></figure>`;
      })
      .join('');
    return items ? `<div class="photos">${items}</div>` : '<p class="muted">No photos yet.</p>';
  }

  function tripHtml(t: Trip): string {
    const canShare = typeof navigator !== 'undefined' && typeof navigator.canShare === 'function';
    return `
      <header class="top">
        <button data-action="home" class="small">‹ Trips</button>
        <h1>${esc(formatTripSummary(t)[0]!.text)}</h1>
        ${themeButton()}
      </header>
      <main>
        <section class="card">
          <label>Trip # <input data-field="tripNumber" inputmode="numeric" value="${esc(t.tripNumber)}" autocomplete="off"></label>
        </section>

        ${t.stops.map((_, i) => stopHtml(t, i)).join('')}

        <section class="card">
          <div class="row">
            <select data-new-stop-type aria-label="Stop type">
              <option value="pick-up">Pick Up</option>
              <option value="drop-off">Drop Off</option>
            </select>
            <button type="button" data-action="add-stop" class="small">Add stop</button>
          </div>
          <button type="button" data-action="estimate" class="primary">Estimate blank odometers</button>
          <p class="muted">Fills the gaps between your real readings using the sheet’s route miles. Estimates are marked “~”.</p>
        </section>

        <section class="card">
          <h2>Check against the inspection sheet</h2>
          <div class="row">
            <label>Day begin <input data-field="dayInspectionStart" inputmode="decimal" value="${esc(numOrBlank(t.dayInspectionStart))}"></label>
            <label>Day end <input data-field="dayInspectionEnd" inputmode="decimal" value="${esc(numOrBlank(t.dayInspectionEnd))}"></label>
          </div>
          <p data-day-check>${esc(dayCheckText(t))}</p>
        </section>

        <section class="card">
          <h2>Post trip report</h2>
          <label>Defects <small>(separate with ;)</small> <input data-report="defects" value="${esc(reportDraft.defects)}" autocomplete="off"></label>
          <label>Incidents <small>(separate with ;)</small> <input data-report="incidents" value="${esc(reportDraft.incidents)}" autocomplete="off"></label>
          <label>Other notes <small>(separate with ;)</small> <input data-report="notes" value="${esc(reportDraft.notes)}" autocomplete="off"></label>
          <button type="button" data-action="build-report" class="primary">Build report</button>
          <label>Report text <textarea data-field="postTripReport" rows="3">${esc(t.postTripReport)}</textarea></label>
        </section>

        <section class="card">
          <h2>Photos</h2>
          <div class="row">
            <select data-photo-label aria-label="Photo type">
              ${PHOTO_LABELS.map((l) => `<option${l === pendingLabel ? ' selected' : ''}>${esc(l)}</option>`).join('')}
            </select>
            <button type="button" data-action="photo" class="small">📷 Add photo</button>
          </div>
          <input type="file" accept="image/*" capture="environment" hidden>
          ${photosHtml()}
        </section>

        <section class="card">
          <h2>To do before you hand it in</h2>
          <ul data-issues>${issuesHtml(t)}</ul>
        </section>

        <section class="card">
          <h2>Export</h2>
          <select data-export-format aria-label="Export format">
            ${(Object.keys(EXPORT_FORMATS) as ExportFormat[])
              .map((f) => `<option value="${f}"${f === exportFormat ? ' selected' : ''}>${esc(EXPORT_FORMATS[f].label)}</option>`)
              .join('')}
          </select>
          <div class="row">
            <button type="button" data-action="export" class="primary">Download</button>
            ${canShare ? '<button type="button" data-action="share" class="primary">Share / Save to Files</button>' : ''}
          </div>
        </section>

        ${statusHtml()}
        <button type="button" data-action="delete-trip" class="small danger">Delete this trip</button>
      </main>`;
  }

  async function showHome() {
    trip = null;
    photos = [];
    root.innerHTML = homeHtml(await store.listTrips());
  }

  function renderTrip() {
    if (trip) root.innerHTML = tripHtml(trip);
  }

  /** Update only the derived bits so inputs keep focus while the driver is typing. */
  function refreshDerived() {
    if (!trip) return;
    root.querySelector('[data-issues]')!.innerHTML = issuesHtml(trip);
    root.querySelector('[data-day-check]')!.textContent = dayCheckText(trip);
    root.querySelector('[role="status"]')!.textContent = message;
  }

  async function openTrip(id: string) {
    const found = await store.getTrip(id);
    if (!found) return showHome();
    trip = found;
    photos = await store.listPhotos(id);
    message = '';
    renderTrip();
  }

  async function commit(next: Trip, opts: { full: boolean; msg?: string }) {
    trip = next;
    message = opts.msg ?? '';
    await store.saveTrip(next);
    if (opts.full) renderTrip();
    else refreshDerived();
  }

  // ---------- events ----------

  root.addEventListener('submit', async (e) => {
    const form = e.target as HTMLFormElement;
    if (form.dataset.form !== 'new') return;
    e.preventDefault();
    const data = (name: string) => (form.elements.namedItem(name) as HTMLInputElement).value.trim();
    const driver = data('driver') || DEFAULT_DRIVER;
    storage.setItem('driver', driver);
    const created = createCharterTemplate({
      date: data('date') || isoDate(now()),
      tripNumber: data('tripNumber'),
      driver,
      client: data('client'),
    });
    await store.saveTrip(created);
    await openTrip(created.id);
  });

  root.addEventListener('click', async (e) => {
    const btn = (e.target as Element).closest<HTMLElement>('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action!;
    const stopId = btn.closest<HTMLElement>('[data-stop]')?.dataset.stop;

    if (action === 'theme') {
      deps.theme?.cycle();
      root.querySelectorAll('[data-action="theme"]').forEach((b) => (b.textContent = deps.theme!.label()));
      return;
    }
    if (action === 'open') return openTrip(btn.dataset.id!);
    if (action === 'home') return showHome();
    if (!trip) return;

    switch (action) {
      case 'now':
        return commit(setStop(trip, stopId!, { actualTime: minutesOf(now()) }), { full: true });
      case 'estimate': {
        const before = trip.stops.filter((s) => s.odometer !== null).length;
        const next = applyEstimates(trip);
        const filled = next.stops.filter((s) => s.odometer !== null).length - before;
        return commit(next, {
          full: true,
          msg: filled > 0 ? `Estimated ${filled} odometer reading${filled === 1 ? '' : 's'}.` : 'Nothing to estimate — enter at least two real readings first.',
        });
      }
      case 'add-stop': {
        const type = root.querySelector<HTMLSelectElement>('[data-new-stop-type]')!.value as StopType;
        return commit(addStop(trip, { type }), { full: true });
      }
      case 'insert-after': {
        const at = trip.stops.findIndex((x) => x.id === stopId) + 1;
        return commit(addStop(trip, { type: 'pick-up' }, at), { full: true });
      }
      case 'remove-stop':
        return commit(removeStop(trip, stopId!), { full: true });
      case 'build-report':
        return commit(
          {
            ...trip,
            postTripReport: buildPostTripReport({
              defects: reportDraft.defects.split(';'),
              incidents: reportDraft.incidents.split(';'),
              notes: reportDraft.notes.split(';'),
            }),
          },
          { full: true },
        );
      case 'photo': {
        const picker = root.querySelector<HTMLSelectElement>('[data-photo-label]');
        pendingLabel = btn.dataset.label ?? picker?.value ?? PHOTO_LABELS[0]!;
        return root.querySelector<HTMLInputElement>('input[type="file"]')!.click();
      }
      case 'remove-photo':
        await store.removePhoto(btn.dataset.id!);
        photos = await store.listPhotos(trip.id);
        return renderTrip();
      case 'export':
      case 'share': {
        message = 'Preparing export…';
        refreshDerived();
        try {
          const result = await deps.exportTrip(trip, photos, exportFormat);
          await deps.deliver(result, action === 'share' ? 'share' : 'download');
          message = `Exported ${result.filename}.`;
        } catch (err) {
          message = err instanceof Error ? err.message : 'Export failed.';
        }
        return refreshDerived();
      }
      case 'delete-trip':
        if (typeof window.confirm === 'function' && window.confirm('Delete this trip and its photos?')) {
          await store.deleteTrip(trip.id);
          return showHome();
        }
        return;
    }
  });

  root.addEventListener('change', async (e) => {
    const el = e.target as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
    if (el instanceof HTMLInputElement && el.type === 'file') return addPhotos(el);
    if (el.matches('[data-export-format]')) {
      exportFormat = el.value as ExportFormat;
      return;
    }
    if (el.matches('[data-photo-label]')) {
      pendingLabel = el.value;
      return;
    }
    const reportKey = el.dataset.report as keyof typeof reportDraft | undefined;
    if (reportKey) {
      reportDraft[reportKey] = el.value;
      return;
    }
    if (!trip || !el.dataset.field) return;

    const field = el.dataset.field;
    const stopId = el.closest<HTMLElement>('[data-stop]')?.dataset.stop;
    const raw = el.value.trim();

    const reject = (msg: string, saved: string) => {
      el.value = saved;
      message = msg;
      refreshDerived();
    };

    if (stopId) {
      const stop = trip.stops.find((s) => s.id === stopId)!;
      if (field === 'name') return commit(setStop(trip, stopId, { name: raw }), { full: false });
      if (field === 'type') return commit(setStop(trip, stopId, { type: raw as StopType }), { full: true });
      if (field === 'actualTime') {
        const t = raw === '' ? null : parseTime(raw);
        if (raw !== '' && t === null) return reject('Couldn’t read that time. Try 1:56 PM or 13:56.', formatTime(stop.actualTime));
        return commit(setStop(trip, stopId, { actualTime: t }), { full: false });
      }
      if (field === 'odometer') {
        const v = raw === '' ? null : parseOdometer(raw);
        if (raw !== '' && v === null) return reject('Odometer should be a number like 4513.', numOrBlank(stop.odometer));
        return commit(setStop(trip, stopId, { odometer: v }), { full: stop.odometerEstimated });
      }
      if (field === 'legMilesFromPrev') {
        const v = raw === '' ? null : Number(raw);
        if (v !== null && !Number.isFinite(v)) return reject('Miles should be a number.', numOrBlank(stop.legMilesFromPrev));
        return commit(setStop(trip, stopId, { legMilesFromPrev: v }), { full: false });
      }
      return;
    }

    if (field === 'tripNumber') return commit({ ...trip, tripNumber: raw }, { full: true });
    if (field === 'postTripReport') return commit({ ...trip, postTripReport: el.value }, { full: false });
    if (field === 'dayInspectionStart' || field === 'dayInspectionEnd') {
      const v = raw === '' ? null : parseOdometer(raw);
      if (raw !== '' && v === null) return reject('Mileage should be a number like 4488.', '');
      return commit({ ...trip, [field]: v }, { full: false });
    }
  });

  async function addPhotos(input: HTMLInputElement) {
    if (!trip) return;
    const files = Array.from(input.files ?? []);
    for (const file of files) {
      await store.addPhoto({ tripId: trip.id, label: pendingLabel, mime: file.type || 'image/jpeg', data: await readFile(file) });
    }
    try {
      input.value = '';
    } catch {
      /* some environments forbid resetting a file input */
    }
    photos = await store.listPhotos(trip.id);
    message = files.length ? `Added ${files.length} photo${files.length === 1 ? '' : 's'}.` : '';
    renderTrip();
  }

  await showHome();
}
