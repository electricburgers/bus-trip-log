import { describe, expect, it } from 'vitest';
import {
  estimateMissing,
  parseOdometer,
  reconcileDay,
  tripMiles,
  validateSequence,
} from '../src/lib/odometer';

describe('parseOdometer', () => {
  it('parses plain numbers and strips commas/whitespace', () => {
    expect(parseOdometer('4513')).toBe(4513);
    expect(parseOdometer(' 4,513 ')).toBe(4513);
  });
  it('accepts one decimal place (tenths)', () => {
    expect(parseOdometer('4513.4')).toBe(4513.4);
  });
  it('returns null for empty, negative or junk input', () => {
    expect(parseOdometer('')).toBeNull();
    expect(parseOdometer('abc')).toBeNull();
    expect(parseOdometer('-5')).toBeNull();
    expect(parseOdometer('45 13')).toBeNull();
  });
});

describe('tripMiles', () => {
  it('is end minus start', () => {
    expect(tripMiles(4513, 4577)).toBe(64);
  });
  it('rounds away float noise to one decimal', () => {
    expect(tripMiles(4513.1, 4577.4)).toBe(64.3);
  });
  it('is null when either reading is missing', () => {
    expect(tripMiles(null, 4577)).toBeNull();
    expect(tripMiles(4513, null)).toBeNull();
  });
});

describe('validateSequence', () => {
  it('passes a non-decreasing sequence, ignoring blanks', () => {
    expect(validateSequence([4513, null, 4547, 4547, 4577])).toEqual([]);
  });
  it('flags a reading that is lower than an earlier one', () => {
    expect(validateSequence([4513, 4547, 4530, 4577])).toEqual([
      { index: 2, previousIndex: 1, message: 'Reading 4530 is lower than the earlier reading 4547.' },
    ]);
  });
  it('compares against the last known reading across gaps', () => {
    const issues = validateSequence([4600, null, 4500]);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ index: 2, previousIndex: 0 });
  });
});

describe('estimateMissing', () => {
  // The Nov 2 trip: yard 4513 -> Salon -> Canes drop -> Canes pickup -> HHS 4577 -> yard
  const legs = [5, 25, 0, 27, 0];

  it('fills gaps proportionally to leg miles, scaled to the real odometer span', () => {
    const out = estimateMissing([4513, null, null, null, 4577, 4577], legs);
    expect(out.map((r) => r.value)).toEqual([4513, 4519, 4547, 4547, 4577, 4577]);
    expect(out.map((r) => r.estimated)).toEqual([false, true, true, true, false, false]);
  });

  it('never modifies known readings', () => {
    const out = estimateMissing([4513, 4520, null, 4577], [5, 25, 27]);
    expect(out[1]).toEqual({ value: 4520, estimated: false });
  });

  it('splits evenly when leg miles are unknown', () => {
    const out = estimateMissing([100, null, null, 130], [null, null, null]);
    expect(out.map((r) => r.value)).toEqual([100, 110, 120, 130]);
  });

  it('leaves readings outside the known anchors blank', () => {
    const out = estimateMissing([null, 100, null, 120, null], [5, 10, 10, 5]);
    expect(out[0]).toEqual({ value: null, estimated: false });
    expect(out[2]?.value).toBe(110);
    expect(out[4]).toEqual({ value: null, estimated: false });
  });

  it('does nothing when there are fewer than two known readings', () => {
    const out = estimateMissing([4513, null, null], [5, 25]);
    expect(out.map((r) => r.value)).toEqual([4513, null, null]);
  });

  it('throws if leg count does not match stop count', () => {
    expect(() => estimateMissing([1, 2, 3], [1])).toThrow(/legs/i);
  });
});

describe('reconcileDay', () => {
  it('splits the inspection-sheet day into trip miles and everything else', () => {
    const r = reconcileDay({ dayStart: 4488, dayEnd: 4599, tripStart: 4513, tripEnd: 4577 });
    expect(r).toMatchObject({ dayTotal: 111, tripMiles: 64, otherMiles: 47, tripFitsInDay: true });
  });
  it('flags a trip that falls outside the day readings', () => {
    const r = reconcileDay({ dayStart: 4488, dayEnd: 4599, tripStart: 4480, tripEnd: 4577 });
    expect(r.tripFitsInDay).toBe(false);
  });
  it('returns nulls when readings are missing', () => {
    const r = reconcileDay({ dayStart: null, dayEnd: 4599, tripStart: 4513, tripEnd: 4577 });
    expect(r.dayTotal).toBeNull();
    expect(r.otherMiles).toBeNull();
  });
});
