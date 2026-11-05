/**
 * Like Promise.all(items.map(fn)) but one at a time, in order.
 * Used for photos: decoding all of them at once holds every full-size bitmap in
 * memory (O(photos) of RAM, which can crash a phone tab); one at a time is O(1).
 */
export async function mapSequential<T, R>(items: readonly T[], fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i++) out.push(await fn(items[i]!, i));
  return out;
}
