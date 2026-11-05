import { createStore, del, entries, get, promisifyRequest, set, type UseStore } from 'idb-keyval';
import type { Trip, TripPhoto } from './types';

export type NewPhoto = Pick<TripPhoto, 'tripId' | 'label' | 'mime' | 'data'>;

export interface TripStore {
  saveTrip(trip: Trip): Promise<void>;
  getTrip(id: string): Promise<Trip | undefined>;
  listTrips(): Promise<Trip[]>;
  deleteTrip(id: string): Promise<void>;
  addPhoto(photo: NewPhoto): Promise<TripPhoto>;
  listPhotos(tripId: string): Promise<TripPhoto[]>;
  removePhoto(id: string): Promise<void>;
}

let counter = 0;
const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/**
 * A photo's id is its database key: `<tripId>:<zero-padded order>:<random>`.
 * IndexedDB keeps keys sorted, so all of one trip's photos sit side by side, already
 * in the order they were taken. Looking them up is a bounded range read, O(log P + k)
 * for P photos stored and k in this trip, instead of loading every photo's bytes from
 * every trip and filtering (O(P) reads of megabytes each).
 */
const photoKey = (tripId: string, order: number) => `${tripId}:${String(order).padStart(20, '0')}:${newId()}`;
const tripRange = (tripId: string) => IDBKeyRange.bound(`${tripId}:`, `${tripId}:\uffff`);

/**
 * Everything lives in the browser's IndexedDB, so it works offline and never
 * leaves the phone. Photos are kept as raw bytes (ArrayBuffer), which keeps
 * them safe to clone and easy to hand to the PDF/image encoders later.
 */
export function createTripStore(dbName = 'bus-trip-log'): TripStore {
  const trips: UseStore = createStore(`${dbName}-trips`, 'trips');
  const photos: UseStore = createStore(`${dbName}-photos`, 'photos');

  return {
    async saveTrip(trip) {
      await set(trip.id, trip, trips);
    },
    getTrip: (id) => get<Trip>(id, trips),
    async listTrips() {
      const all = (await entries<string, Trip>(trips)).map(([, t]) => t);
      return all.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
    },
    async deleteTrip(id) {
      // Keys only: no photo bytes are read just to delete them.
      const keys = await photos('readonly', (s) => promisifyRequest(s.getAllKeys(tripRange(id))));
      await Promise.all(keys.map((k) => del(k, photos)));
      await del(id, trips);
    },
    async addPhoto(input) {
      const now = Date.now();
      // `order` is monotonic even when two photos are taken in the same millisecond.
      const order = now * 1000 + (counter++ % 1000);
      const photo: TripPhoto = { ...input, id: photoKey(input.tripId, order), takenAt: now, order };
      await set(photo.id, photo, photos);
      return photo;
    },
    listPhotos: (tripId) => photos('readonly', (s) => promisifyRequest(s.getAll(tripRange(tripId)))) as Promise<TripPhoto[]>,
    async removePhoto(id) {
      await del(id, photos);
    },
  };
}
