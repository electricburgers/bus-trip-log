import { describe, expect, it } from 'vitest';
import { buildPostTripReport } from '../src/lib/report';

describe('buildPostTripReport', () => {
  it('says no defects and no incidents when nothing is reported', () => {
    expect(buildPostTripReport({})).toBe('No defects. No incidents.');
  });

  it('appends free-form notes as sentences', () => {
    expect(
      buildPostTripReport({ notes: ['Student accidentally spilled juice on the bus; cleaned up after the trip'] }),
    ).toBe('No defects. No incidents. Student accidentally spilled juice on the bus; cleaned up after the trip.');
  });

  it('does not double up trailing punctuation', () => {
    expect(buildPostTripReport({ notes: ['Light traffic on 46.'] })).toBe('No defects. No incidents. Light traffic on 46.');
  });

  it('lists defects instead of "No defects"', () => {
    expect(buildPostTripReport({ defects: ['Left rear marker light out', 'Wipers streak'] })).toBe(
      'Defects: Left rear marker light out; Wipers streak. No incidents.',
    );
  });

  it('lists incidents instead of "No incidents"', () => {
    expect(buildPostTripReport({ incidents: ['Minor fender tap in Raising Canes lot'] })).toBe(
      'No defects. Incidents: Minor fender tap in Raising Canes lot.',
    );
  });

  it('ignores blank entries', () => {
    expect(buildPostTripReport({ defects: ['  '], notes: [''] })).toBe('No defects. No incidents.');
  });
});
