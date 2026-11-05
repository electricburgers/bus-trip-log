import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createTrip } from '../src/lib/trip';
import { createTripStore, type TripStore } from '../src/lib/storage';

let store: TripStore;
let n = 0;

beforeEach(() => {
  // a fresh database name per test keeps tests isolated
  store = createTripStore(`test-db-${++n}`);
});

const trip = (date: string, tripNumber = '1') => createTrip({ date, tripNumber, driver: 'Manalo, Miguel' });

describe('trips', () => {
  it('saves and loads a trip', async () => {
    const t = trip('2026-11-02', '148053');
    await store.saveTrip(t);
    expect(await store.getTrip(t.id)).toEqual(t);
  });

  it('returns undefined for a missing trip', async () => {
    expect(await store.getTrip('nope')).toBeUndefined();
  });

  it('lists trips newest date first', async () => {
    const a = trip('2026-10-20');
    const b = trip('2026-11-02');
    const c = trip('2026-10-29');
    await Promise.all([a, b, c].map((t) => store.saveTrip(t)));
    expect((await store.listTrips()).map((t) => t.date)).toEqual(['2026-11-02', '2026-10-29', '2026-10-20']);
  });

  it('overwrites on save with the same id', async () => {
    const t = trip('2026-11-02');
    await store.saveTrip(t);
    await store.saveTrip({ ...t, driver: 'Someone Else' });
    expect((await store.getTrip(t.id))?.driver).toBe('Someone Else');
    expect(await store.listTrips()).toHaveLength(1);
  });

  it('deletes a trip and its photos', async () => {
    const t = trip('2026-11-02');
    await store.saveTrip(t);
    await store.addPhoto({ tripId: t.id, label: 'Dash at yard', mime: 'image/jpeg', data: new Uint8Array([1, 2, 3]).buffer });
    await store.deleteTrip(t.id);
    expect(await store.getTrip(t.id)).toBeUndefined();
    expect(await store.listPhotos(t.id)).toEqual([]);
  });
});

describe('photos', () => {
  it('stores photo bytes and returns them in capture order', async () => {
    const t = trip('2026-11-02');
    await store.saveTrip(t);
    const first = await store.addPhoto({ tripId: t.id, label: 'Dash at yard', mime: 'image/jpeg', data: new Uint8Array([1, 2, 3]).buffer });
    const second = await store.addPhoto({ tripId: t.id, label: 'Trip sheet', mime: 'image/png', data: new Uint8Array([9, 9]).buffer });
    const photos = await store.listPhotos(t.id);
    expect(photos.map((p) => p.id)).toEqual([first.id, second.id]);
    expect(Array.from(new Uint8Array(photos[0]!.data))).toEqual([1, 2, 3]);
    expect(photos[1]).toMatchObject({ label: 'Trip sheet', mime: 'image/png' });
  });

  it('keeps photos separate per trip', async () => {
    const a = trip('2026-11-02');
    const b = trip('2026-11-03');
    await store.addPhoto({ tripId: a.id, label: 'A', mime: 'image/jpeg', data: new ArrayBuffer(1) });
    await store.addPhoto({ tripId: b.id, label: 'B', mime: 'image/jpeg', data: new ArrayBuffer(1) });
    expect((await store.listPhotos(a.id)).map((p) => p.label)).toEqual(['A']);
  });

  it('removes a single photo', async () => {
    const t = trip('2026-11-02');
    const p = await store.addPhoto({ tripId: t.id, label: 'X', mime: 'image/jpeg', data: new ArrayBuffer(1) });
    await store.removePhoto(p.id);
    expect(await store.listPhotos(t.id)).toEqual([]);
  });
});

describe('photo lookups scale with the trip, not the whole library', () => {
  const bytes = (n: number) => new Uint8Array([n]).buffer;

  it('lists only the requested trip, oldest first, among many trips', async () => {
    const mine = trip('2026-11-02', 'mine');
    const others = Array.from({ length: 20 }, (_, i) => trip('2026-10-01', `other-${i}`));
    for (const o of others) await store.addPhoto({ tripId: o.id, label: 'x', mime: 'image/jpeg', data: bytes(9) });
    const first = await store.addPhoto({ tripId: mine.id, label: 'first', mime: 'image/jpeg', data: bytes(1) });
    for (const o of others) await store.addPhoto({ tripId: o.id, label: 'y', mime: 'image/jpeg', data: bytes(9) });
    const second = await store.addPhoto({ tripId: mine.id, label: 'second', mime: 'image/jpeg', data: bytes(2) });
    expect((await store.listPhotos(mine.id)).map((p) => p.label)).toEqual(['first', 'second']);
    expect(new Set([first.id, second.id]).size).toBe(2);
  });

  it('uses a bounded key range instead of scanning every photo', async () => {
    const t = trip('2026-11-02');
    await store.addPhoto({ tripId: t.id, label: 'a', mime: 'image/jpeg', data: bytes(1) });
    const spy = vi.spyOn(IDBObjectStore.prototype, 'getAll');
    await store.listPhotos(t.id);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]![0]).toBeInstanceOf(IDBKeyRange);
    spy.mockRestore();
  });

  it('deleting a trip removes its photos and leaves others', async () => {
    const a = trip('2026-11-02', 'a');
    const b = trip('2026-11-03', 'b');
    await store.saveTrip(a);
    await store.saveTrip(b);
    await store.addPhoto({ tripId: a.id, label: 'a1', mime: 'image/jpeg', data: bytes(1) });
    await store.addPhoto({ tripId: b.id, label: 'b1', mime: 'image/jpeg', data: bytes(2) });
    await store.deleteTrip(a.id);
    expect(await store.listPhotos(a.id)).toEqual([]);
    expect((await store.listPhotos(b.id)).map((p) => p.label)).toEqual(['b1']);
  });

  it('removes a single photo by id alone', async () => {
    const t = trip('2026-11-02');
    const p = await store.addPhoto({ tripId: t.id, label: 'a', mime: 'image/jpeg', data: bytes(1) });
    await store.removePhoto(p.id);
    expect(await store.listPhotos(t.id)).toEqual([]);
  });
});
