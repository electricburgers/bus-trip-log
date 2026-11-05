import type { OrderIssue } from './types';

export interface Reading {
  value: number | null;
  estimated: boolean;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** "4,513" -> 4513. Whole miles or one decimal (tenths). Anything else -> null. */
export function parseOdometer(input: string): number | null {
  const cleaned = input.replace(/,/g, '').trim();
  if (!/^\d+(\.\d)?$/.test(cleaned)) return null;
  return Number(cleaned);
}

export function tripMiles(start: number | null, end: number | null): number | null {
  if (start === null || end === null) return null;
  return round1(end - start);
}

/** Flags any reading lower than the highest earlier reading. Blanks are skipped. */
export function validateSequence(readings: (number | null)[]): OrderIssue[] {
  const issues: OrderIssue[] = [];
  let last: { value: number; index: number } | null = null;
  readings.forEach((value, index) => {
    if (value === null) return;
    if (last && value < last.value) {
      issues.push({
        index,
        previousIndex: last.index,
        message: `Reading ${value} is lower than the earlier reading ${last.value}.`,
      });
      return;
    }
    last = { value, index };
  });
  return issues;
}

/**
 * Fill blank readings that sit between two known readings.
 *
 * `legs[i]` is the route distance from stop i to stop i+1 (from the dispatch sheet).
 * Each gap is split in proportion to those distances but scaled to the real odometer
 * span, so the estimates agree with the readings you actually took. If any leg in a
 * gap is unknown (or all are zero), the gap is split evenly.
 */
export function estimateMissing(readings: (number | null)[], legs: (number | null)[]): Reading[] {
  if (legs.length !== Math.max(readings.length - 1, 0)) {
    throw new Error(`Expected ${Math.max(readings.length - 1, 0)} legs for ${readings.length} stops, got ${legs.length}.`);
  }
  const out: Reading[] = readings.map((value) => ({ value, estimated: false }));
  const known = readings.flatMap((v, i) => (v === null ? [] : [i]));

  for (let k = 0; k + 1 < known.length; k++) {
    const a = known[k]!;
    const b = known[k + 1]!;
    if (b - a < 2) continue;
    const startValue = readings[a]!;
    const span = readings[b]! - startValue;
    let weights = legs.slice(a, b).map((l) => (l === null ? NaN : l));
    const total = weights.reduce((s, w) => s + w, 0);
    if (weights.some(Number.isNaN) || !(total > 0)) weights = weights.map(() => 1);
    const sum = weights.reduce((s, w) => s + w, 0);
    let cumulative = 0;
    for (let i = a + 1; i < b; i++) {
      cumulative += weights[i - 1 - a]!;
      out[i] = { value: Math.round(startValue + (span * cumulative) / sum), estimated: true };
    }
  }
  return out;
}

export interface DayReconciliation {
  dayTotal: number | null;
  tripMiles: number | null;
  otherMiles: number | null;
  tripFitsInDay: boolean | null;
}

/**
 * Compare the inspection sheet's begin/end mileage for the whole day against the
 * trip's own start/end. `otherMiles` is everything driven outside the trip
 * (AM runs, PM runs, fueling). If it looks wrong, a reading is probably off.
 */
export function reconcileDay(input: {
  dayStart: number | null;
  dayEnd: number | null;
  tripStart: number | null;
  tripEnd: number | null;
}): DayReconciliation {
  const dayTotal = tripMiles(input.dayStart, input.dayEnd);
  const trip = tripMiles(input.tripStart, input.tripEnd);
  const otherMiles = dayTotal === null || trip === null ? null : round1(dayTotal - trip);
  const all = [input.dayStart, input.dayEnd, input.tripStart, input.tripEnd];
  const tripFitsInDay = all.some((v) => v === null)
    ? null
    : input.tripStart! >= input.dayStart! && input.tripEnd! <= input.dayEnd!;
  return { dayTotal, tripMiles: trip, otherMiles, tripFitsInDay };
}
