/** Times are stored as whole minutes since midnight (0–1439). */

import type { OrderIssue } from './types';

const TIME_RE = /^\s*(\d{1,2}):(\d{2})\s*([ap])?m?\s*$/i;

/** Accepts "1:56pm", "1:56 PM", "13:56", "6:23a". Returns null if it isn't a real time. */
export function parseTime(input: string): number | null {
  const m = TIME_RE.exec(input);
  if (!m) return null;
  let hour = Number(m[1]);
  const minute = Number(m[2]);
  const meridiem = m[3]?.toLowerCase();
  if (minute > 59) return null;
  if (meridiem) {
    if (hour < 1 || hour > 12) return null;
    if (hour === 12) hour = 0;
    if (meridiem === 'p') hour += 12;
  } else if (hour > 23) {
    return null;
  }
  return hour * 60 + minute;
}

export function formatTime(minutes: number | null): string {
  if (minutes === null) return '';
  const total = ((Math.round(minutes) % 1440) + 1440) % 1440;
  const h24 = Math.floor(total / 60);
  const m = total % 60;
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function addMinutes(minutes: number, delta: number): number {
  return (((minutes + delta) % 1440) + 1440) % 1440;
}

export function durationLabel(start: number | null, end: number | null): string {
  if (start === null || end === null) return '';
  const diff = (((end - start) % 1440) + 1440) % 1440;
  const h = Math.floor(diff / 60);
  const m = diff % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/** Flags any time that is earlier than the last time seen. Blanks are skipped. */
export function validateTimeOrder(times: (number | null)[]): OrderIssue[] {
  const issues: OrderIssue[] = [];
  let last: { value: number; index: number } | null = null;
  times.forEach((value, index) => {
    if (value === null) return;
    if (last && value < last.value) {
      issues.push({
        index,
        previousIndex: last.index,
        message: `${formatTime(value)} is earlier than ${formatTime(last.value)}.`,
      });
      return;
    }
    last = { value, index };
  });
  return issues;
}
