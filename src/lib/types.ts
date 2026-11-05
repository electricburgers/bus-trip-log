export type StopType = 'arrive-yard' | 'pick-up' | 'drop-off' | 'return-to-yard';

export const STOP_LABELS: Record<StopType, string> = {
  'arrive-yard': 'Arrive Yard',
  'pick-up': 'Pick Up',
  'drop-off': 'Drop Off',
  'return-to-yard': 'Return to Yard',
};

export interface Stop {
  id: string;
  type: StopType;
  name: string;
  address: string;
  /** Minutes since midnight, from the dispatch sheet. */
  scheduledTime: number | null;
  /** Minutes since midnight, what really happened. */
  actualTime: number | null;
  odometer: number | null;
  /** True when the odometer was computed from route miles rather than read off the dash. */
  odometerEstimated: boolean;
  /** Route miles from the previous stop, per the dispatch sheet. Used for estimates. */
  legMilesFromPrev: number | null;
}

export interface Trip {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  tripNumber: string;
  driver: string;
  client: string;
  stops: Stop[];
  postTripReport: string;
  /** Begin/end mileage for the whole day from the vehicle inspection sheet. */
  dayInspectionStart: number | null;
  dayInspectionEnd: number | null;
  createdAt: number;
}

export interface OrderIssue {
  index: number;
  previousIndex: number;
  message: string;
}

export interface TripPhoto {
  id: string;
  tripId: string;
  label: string;
  mime: string;
  data: ArrayBuffer;
  takenAt: number;
  order: number;
}
