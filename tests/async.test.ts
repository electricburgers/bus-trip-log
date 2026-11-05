import { describe, expect, it } from 'vitest';
import { mapSequential } from '../src/lib/async';

describe('mapSequential', () => {
  it('keeps input order', async () => {
    expect(await mapSequential([3, 1, 2], async (n) => n * 2)).toEqual([6, 2, 4]);
  });

  it('never runs two at once, so only one photo is decoded in memory at a time', async () => {
    let inFlight = 0;
    let peak = 0;
    await mapSequential([1, 2, 3, 4, 5], async () => {
      peak = Math.max(peak, ++inFlight);
      await new Promise((r) => setTimeout(r, 1));
      inFlight--;
    });
    expect(peak).toBe(1);
  });

  it('stops at the first failure without starting the rest', async () => {
    const seen: number[] = [];
    await expect(
      mapSequential([1, 2, 3], async (n) => {
        seen.push(n);
        if (n === 2) throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(seen).toEqual([1, 2]);
  });

  it('handles an empty list', async () => {
    expect(await mapSequential([], async (x) => x)).toEqual([]);
  });
});
