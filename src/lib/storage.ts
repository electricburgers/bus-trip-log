import { createStore, del, entries, get, set, type UseStore } from 'idb-keyval';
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
 * Everything lives in the browser's IndexedDB, so it works offline and never
 * leaves the phone. Photos are kept as raw bytes (ArrayBuffer), which keeps
 * them safe to clone and easy to hand to the PDF/image encoders later.
 */
export function createTripStore(dbName = 'bus-trip-log'): TripStore {
  const trips: UseStore = createStore(`${dbName}-trips`, 'trips');
  const photos: UseStore = createStore(`${dbName}-photos`, 'photos');

  const allPhotos = async () => (await entries<string, TripPhoto>(photos)).map(([, p]) => p);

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
      await Promise.all((await allPhotos()).filter((p) => p.tripId === id).map((p) => del(p.id, photos)));
      await del(id, trips);
    },
    async addPhoto(input) {
      const now = Date.now();
      // `order` is monotonic even when two photos are taken in the same millisecond.
      const photo: TripPhoto = { ...input, id: newId(), takenAt: now, order: now * 1000 + (counter++ % 1000) };
      await set(photo.id, photo, photos);
      return photo;
    },
    async listPhotos(tripId) {
      return (await allPhotos()).filter((p) => p.tripId === tripId).sort((a, b) => a.order - b.order);
    },
    async removePhoto(id) {
      await del(id, photos);
    },
  };
}
