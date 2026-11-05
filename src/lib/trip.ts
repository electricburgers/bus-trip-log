import { estimateMissing, tripMiles, validateSequence } from './odometer';
import { formatTime, validateTimeOrder } from './time';
import { STOP_LABELS, type Stop, type StopType, type Trip } from './types';

export { STOP_LABELS };
export type { Stop, StopType, Trip };

export type IdGen = () => string;

const defaultId: IdGen = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

function blankStop(type: StopType, id: string, extra: Partial<Stop> = {}): Stop {
  return {
    id,
    type,
    name: '',
    address: '',
    scheduledTime: null,
    actualTime: null,
    odometer: null,
    odometerEstimated: false,
    legMilesFromPrev: null,
    ...extra,
  };
}

export function createTrip(
  input: { date: string; tripNumber: string; driver: string; client?: string },
  nextId: IdGen = defaultId,
): Trip {
  return {
    id: nextId(),
    date: input.date,
    tripNumber: input.tripNumber,
    driver: input.driver,
    client: input.client ?? '',
    stops: [blankStop('arrive-yard', nextId()), blankStop('return-to-yard', nextId())],
    postTripReport: '',
    dayInspectionStart: null,
    dayInspectionEnd: null,
    createdAt: Date.now(),
  };
}

/** Insert a stop. The yard stops stay first and last. Defaults to just before the final yard stop. */
export function addStop(
  trip: Trip,
  stop: Partial<Omit<Stop, 'id'>> & { type: StopType },
  index?: number,
  nextId: IdGen = defaultId,
): Trip {
  const at = Math.min(Math.max(index ?? trip.stops.length - 1, 1), trip.stops.length - 1);
  const stops = [...trip.stops];
  stops.splice(at, 0, blankStop(stop.type, nextId(), stop));
  return { ...trip, stops };
}

export function removeStop(trip: Trip, stopId: string): Trip {
  const stop = trip.stops.find((s) => s.id === stopId);
  if (!stop) throw new Error(`Unknown stop: ${stopId}`);
  if (stop.type === 'arrive-yard' || stop.type === 'return-to-yard') {
    throw new Error('Cannot remove a yard stop.');
  }
  return { ...trip, stops: trip.stops.filter((s) => s.id !== stopId) };
}

export type StopPatch = Partial<
  Pick<Stop, 'type' | 'name' | 'address' | 'scheduledTime' | 'actualTime' | 'odometer' | 'legMilesFromPrev'>
>;

/** Update a stop. Setting an odometer by hand marks it as a real reading. */
export function setStop(trip: Trip, stopId: string, patch: StopPatch): Trip {
  if (!trip.stops.some((s) => s.id === stopId)) throw new Error(`Unknown stop: ${stopId}`);
  return {
    ...trip,
    stops: trip.stops.map((s) =>
      s.id !== stopId
        ? s
        : { ...s, ...patch, odometerEstimated: 'odometer' in patch ? false : s.odometerEstimated },
    ),
  };
}

/** Fill blank odometers between real readings, proportional to the sheet's leg miles. */
export function applyEstimates(trip: Trip): Trip {
  const readings = trip.stops.map((s) => (s.odometerEstimated ? null : s.odometer));
  const legs = trip.stops.slice(1).map((s) => s.legMilesFromPrev);
  const result = estimateMissing(readings, legs);
  return {
    ...trip,
    stops: trip.stops.map((s, i) => ({
      ...s,
      odometer: result[i]!.value,
      odometerEstimated: result[i]!.estimated,
    })),
  };
}

/** Miles between the first and last real (non-estimated) odometer readings. */
export function tripTotalMiles(trip: Trip): number | null {
  const real = trip.stops.filter((s) => s.odometer !== null && !s.odometerEstimated);
  if (real.length < 2) return null;
  return tripMiles(real[0]!.odometer, real.at(-1)!.odometer);
}

const stopLabel = (s: Stop) => (s.name ? `${STOP_LABELS[s.type]} (${s.name})` : STOP_LABELS[s.type]);

/** Everything that still needs attention before the sheet is ready to hand in. */
export function tripIssues(trip: Trip): string[] {
  const issues: string[] = [];
  if (!trip.tripNumber.trim()) issues.push('Trip number is missing.');
  for (const s of trip.stops) {
    if (s.actualTime === null) issues.push(`${stopLabel(s)}: actual time is missing.`);
    if (s.odometer === null) issues.push(`${stopLabel(s)}: odometer is missing.`);
  }
  for (const i of validateSequence(trip.stops.map((s) => s.odometer))) {
    issues.push(`${stopLabel(trip.stops[i.index]!)}: ${i.message}`);
  }
  for (const i of validateTimeOrder(trip.stops.map((s) => s.actualTime))) {
    issues.push(`${stopLabel(trip.stops[i.index]!)}: ${i.message}`);
  }
  if (!trip.postTripReport.trim()) issues.push('Post trip report is empty.');
  return issues;
}

export interface SummaryLine {
  text: string;
  bold?: boolean;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function longDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${weekday} ${String(d).padStart(2, '0')}-${MONTHS[m - 1]}-${y}`;
}

/** The plain-text lines used for the PDF page and the WebP/JPEG XL image. */
export function formatTripSummary(trip: Trip): SummaryLine[] {
  const lines: SummaryLine[] = [
    { text: `Trip${trip.tripNumber ? ` #${trip.tripNumber}` : ''} — ${longDate(trip.date)}`, bold: true },
    { text: `Driver: ${trip.driver}` },
  ];
  if (trip.client) lines.push({ text: `Client: ${trip.client}` });
  lines.push({ text: '' });

  for (const s of trip.stops) {
    const title = s.name ? `${STOP_LABELS[s.type]} — ${s.name}` : STOP_LABELS[s.type];
    const odo = s.odometer === null ? '—' : `${s.odometerEstimated ? '~' : ''}${s.odometer}`;
    lines.push({ text: `${title} | ${formatTime(s.actualTime) || '—'} | Odo ${odo}` });
  }

  lines.push({ text: '' });
  const total = tripTotalMiles(trip);
  if (total !== null) lines.push({ text: `Total trip miles: ${total}`, bold: true });
  if (trip.stops.some((s) => s.odometerEstimated)) {
    lines.push({ text: '~ = estimated from route distances, not read from the dash.' });
  }
  lines.push({ text: 'Post Trip Report:', bold: true });
  lines.push({ text: trip.postTripReport });
  return lines;
}

/** The usual charter shape: yard → pick up → drop off → pick up → drop off → yard. */
export function createCharterTemplate(
  input: { date: string; tripNumber: string; driver: string; client?: string },
  nextId: IdGen = defaultId,
): Trip {
  let t = createTrip(input, nextId);
  t = addStop(t, { type: 'pick-up' }, 1, nextId);
  t = addStop(t, { type: 'drop-off' }, 2, nextId);
  t = addStop(t, { type: 'pick-up' }, 3, nextId);
  t = addStop(t, { type: 'drop-off' }, 4, nextId);
  return t;
}
