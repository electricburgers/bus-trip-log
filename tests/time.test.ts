import { describe, expect, it } from 'vitest';
import { addMinutes, durationLabel, formatTime, parseTime, validateTimeOrder } from '../src/lib/time';

describe('parseTime', () => {
  it.each([
    ['1:56pm', 13 * 60 + 56],
    ['1:56 PM', 13 * 60 + 56],
    ['11:42 AM', 11 * 60 + 42],
    ['13:56', 13 * 60 + 56],
    ['6:23a', 6 * 60 + 23],
    ['12:00 AM', 0],
    ['12:00 PM', 12 * 60],
    ['12:48pm', 12 * 60 + 48],
    ['0:05', 5],
  ])('parses %s', (input, expected) => {
    expect(parseTime(input)).toBe(expected);
  });

  it.each(['', 'noon', '25:00', '1:60pm', '13:00pm', '1.56'])('rejects %j', (input) => {
    expect(parseTime(input)).toBeNull();
  });
});

describe('formatTime', () => {
  it('formats 12-hour with AM/PM', () => {
    expect(formatTime(13 * 60 + 56)).toBe('1:56 PM');
    expect(formatTime(11 * 60 + 42)).toBe('11:42 AM');
    expect(formatTime(0)).toBe('12:00 AM');
    expect(formatTime(12 * 60)).toBe('12:00 PM');
  });
  it('returns an empty string for null', () => {
    expect(formatTime(null)).toBe('');
  });
});

describe('addMinutes', () => {
  it('adds a drive time to a departure', () => {
    expect(addMinutes(parseTime('1:19pm')!, 36)).toBe(parseTime('1:55pm'));
  });
  it('wraps past midnight', () => {
    expect(addMinutes(23 * 60 + 50, 20)).toBe(10);
  });
});

describe('durationLabel', () => {
  it('formats hours and minutes', () => {
    expect(durationLabel(11 * 60 + 42, 13 * 60 + 56)).toBe('2h 14m');
    expect(durationLabel(12 * 60, 12 * 60 + 5)).toBe('5m');
  });
  it('is empty if either side is missing', () => {
    expect(durationLabel(null, 100)).toBe('');
  });
});

describe('validateTimeOrder', () => {
  it('passes ascending times, ignoring blanks', () => {
    expect(validateTimeOrder([702, null, 763, 799, 836])).toEqual([]);
  });
  it('flags a time earlier than a previous one', () => {
    const issues = validateTimeOrder([702, 763, 740]);
    expect(issues).toEqual([{ index: 2, previousIndex: 1, message: '12:20 PM is earlier than 12:43 PM.' }]);
  });
});
