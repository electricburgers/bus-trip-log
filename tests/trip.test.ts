import { describe, expect, it } from 'vitest';
import {
  addStop,
  applyEstimates,
  createTrip,
  formatTripSummary,
  removeStop,
  setStop,
  tripIssues,
  tripTotalMiles,
} from '../src/lib/trip';

const ids = () => {
  let n = 0;
  return () => `id${++n}`;
};

function nov2Trip() {
  let t = createTrip({ date: '2026-11-02', tripNumber: '148053', driver: 'Manalo, Miguel' }, ids());
  const [yard, ret] = t.stops;
  t = addStop(t, { type: 'pick-up', name: 'Salon Centric', legMilesFromPrev: 5 }, 1);
  t = addStop(t, { type: 'drop-off', name: 'Raising Canes', legMilesFromPrev: 25 }, 2);
  t = addStop(t, { type: 'pick-up', name: 'Raising Canes', legMilesFromPrev: 0 }, 3);
  t = addStop(t, { type: 'drop-off', name: 'Hopatcong High School', legMilesFromPrev: 27 }, 4);
  t = setStop(t, yard!.id, { actualTime: 11 * 60 + 42, odometer: 4513 });
  t = setStop(t, t.stops[1]!.id, { actualTime: 11 * 60 + 55 });
  t = setStop(t, t.stops[2]!.id, { actualTime: 12 * 60 + 43 });
  t = setStop(t, t.stops[3]!.id, { actualTime: 13 * 60 + 19 });
  t = setStop(t, t.stops[4]!.id, { actualTime: 13 * 60 + 56, odometer: 4577 });
  t = setStop(t, ret!.id, { actualTime: 13 * 60 + 56, odometer: 4577 });
  return t;
}

describe('createTrip', () => {
  it('starts with an Arrive Yard stop and a Return to Yard stop', () => {
    const t = createTrip({ date: '2026-11-02', tripNumber: '148053', driver: 'Manalo, Miguel' }, ids());
    expect(t.stops.map((s) => s.type)).toEqual(['arrive-yard', 'return-to-yard']);
    expect(t.postTripReport).toBe('');
  });
  it('gives every trip and stop a unique id', () => {
    const t = createTrip({ date: '2026-11-02', tripNumber: '1', driver: 'D' });
    const all = [t.id, ...t.stops.map((s) => s.id)];
    expect(new Set(all).size).toBe(all.length);
  });
});

describe('addStop / removeStop / setStop', () => {
  it('inserts a stop at the requested position without mutating the original', () => {
    const t = createTrip({ date: '2026-11-02', tripNumber: '1', driver: 'D' }, ids());
    const t2 = addStop(t, { type: 'pick-up', name: 'Salon Centric' }, 1);
    expect(t.stops).toHaveLength(2);
    expect(t2.stops.map((s) => s.name)).toEqual(['', 'Salon Centric', '']);
  });
  it('refuses to remove the yard stops', () => {
    const t = createTrip({ date: '2026-11-02', tripNumber: '1', driver: 'D' }, ids());
    expect(() => removeStop(t, t.stops[0]!.id)).toThrow(/yard/i);
    expect(() => removeStop(t, t.stops[1]!.id)).toThrow(/yard/i);
  });
  it('removes a middle stop', () => {
    let t = createTrip({ date: '2026-11-02', tripNumber: '1', driver: 'D' }, ids());
    t = addStop(t, { type: 'pick-up', name: 'X' }, 1);
    t = removeStop(t, t.stops[1]!.id);
    expect(t.stops).toHaveLength(2);
  });
  it('marks an odometer as real (not estimated) when set by hand', () => {
    let t = createTrip({ date: '2026-11-02', tripNumber: '1', driver: 'D' }, ids());
    t = setStop(t, t.stops[0]!.id, { odometer: 4513 });
    expect(t.stops[0]).toMatchObject({ odometer: 4513, odometerEstimated: false });
  });
  it('throws for an unknown stop id', () => {
    const t = createTrip({ date: '2026-11-02', tripNumber: '1', driver: 'D' }, ids());
    expect(() => setStop(t, 'nope', { odometer: 1 })).toThrow(/stop/i);
  });
});

describe('applyEstimates', () => {
  it('fills middle odometers from the two real readings and flags them as estimates', () => {
    const t = applyEstimates(nov2Trip());
    expect(t.stops.map((s) => s.odometer)).toEqual([4513, 4519, 4547, 4547, 4577, 4577]);
    expect(t.stops.map((s) => s.odometerEstimated)).toEqual([false, true, true, true, false, false]);
  });
  it('keeps a real reading over an estimate on a later re-run', () => {
    let t = applyEstimates(nov2Trip());
    t = setStop(t, t.stops[2]!.id, { odometer: 4546 });
    t = applyEstimates(t);
    expect(t.stops[2]).toMatchObject({ odometer: 4546, odometerEstimated: false });
  });
});

describe('tripTotalMiles', () => {
  it('uses first and last real readings', () => {
    expect(tripTotalMiles(nov2Trip())).toBe(64);
  });
  it('is null when a yard reading is missing', () => {
    const t = createTrip({ date: '2026-11-02', tripNumber: '1', driver: 'D' }, ids());
    expect(tripTotalMiles(t)).toBeNull();
  });
});

describe('tripIssues', () => {
  it('reports nothing for a complete trip', () => {
    const t = { ...applyEstimates(nov2Trip()), postTripReport: 'No defects. No incidents.' };
    expect(tripIssues(t)).toEqual([]);
  });
  it('lists missing times, odometers and report', () => {
    const t = createTrip({ date: '2026-11-02', tripNumber: '', driver: 'D' }, ids());
    const issues = tripIssues(t);
    expect(issues).toContain('Trip number is missing.');
    expect(issues).toContain('Arrive Yard: actual time is missing.');
    expect(issues).toContain('Arrive Yard: odometer is missing.');
    expect(issues).toContain('Return to Yard: odometer is missing.');
    expect(issues).toContain('Post trip report is empty.');
  });
  it('flags odometer and time going backwards', () => {
    let t = nov2Trip();
    t = setStop(t, t.stops[2]!.id, { odometer: 4400, actualTime: 11 * 60 });
    const issues = tripIssues(t).join('\n');
    expect(issues).toMatch(/lower than/i);
    expect(issues).toMatch(/earlier than/i);
  });
});

describe('formatTripSummary', () => {
  it('produces a header, one line per stop and the report', () => {
    const t = { ...applyEstimates(nov2Trip()), postTripReport: 'No defects. No incidents.' };
    const lines = formatTripSummary(t).map((l) => l.text);
    expect(lines[0]).toBe('Trip #148053 — Mon 02-Nov-2026');
    expect(lines).toContain('Driver: Manalo, Miguel');
    expect(lines.some((l) => l.includes('Arrive Yard') && l.includes('11:42 AM') && l.includes('4513'))).toBe(true);
    expect(lines.some((l) => l.includes('Salon Centric') && l.includes('~4519'))).toBe(true);
    expect(lines).toContain('Total trip miles: 64');
    expect(lines.at(-1)).toBe('No defects. No incidents.');
  });
});

describe('createCharterTemplate', () => {
  it('pre-builds the usual out-and-back charter stops', async () => {
    const { createCharterTemplate } = await import('../src/lib/trip');
    const t = createCharterTemplate({ date: '2026-11-02', tripNumber: '148053', driver: 'D' }, ids());
    expect(t.stops.map((s) => s.type)).toEqual([
      'arrive-yard',
      'pick-up',
      'drop-off',
      'pick-up',
      'drop-off',
      'return-to-yard',
    ]);
    expect(new Set(t.stops.map((s) => s.id)).size).toBe(6);
  });
});
