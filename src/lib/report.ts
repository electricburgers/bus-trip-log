export interface PostTripInput {
  defects?: string[];
  incidents?: string[];
  notes?: string[];
}

const clean = (items: string[] | undefined) =>
  (items ?? []).map((s) => s.trim().replace(/\.+$/, '')).filter(Boolean);

/**
 * Builds the one-line "Post Trip Report" text. If nothing is reported it says so
 * explicitly, which is what the written report is meant to record.
 */
export function buildPostTripReport({ defects, incidents, notes }: PostTripInput): string {
  const d = clean(defects);
  const i = clean(incidents);
  const n = clean(notes);
  const parts = [
    d.length ? `Defects: ${d.join('; ')}.` : 'No defects.',
    i.length ? `Incidents: ${i.join('; ')}.` : 'No incidents.',
    ...n.map((x) => `${x}.`),
  ];
  return parts.join(' ');
}
