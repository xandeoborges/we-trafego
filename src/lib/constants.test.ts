import { describe, test, expect } from 'bun:test';
import { formatTime, toYMD, fromYMD } from './constants';

describe('formatTime', () => {
  test('zero-pads hours and minutes', () => {
    expect(formatTime(new Date(2026, 7, 19, 9, 5, 0))).toBe('09:05');
  });

  test('formats afternoon times', () => {
    expect(formatTime(new Date(2026, 7, 19, 14, 30, 0))).toBe('14:30');
  });
});

describe('toYMD / fromYMD', () => {
  test('round-trips a local date', () => {
    const d = new Date(2026, 7, 19);
    expect(toYMD(d)).toBe('2026-08-19');
    expect(fromYMD('2026-08-19').getTime()).toBe(d.getTime());
  });

  test('falls back to a valid date instead of Invalid Date on empty or malformed input', () => {
    expect(Number.isNaN(fromYMD('').getTime())).toBe(false);
    expect(Number.isNaN(fromYMD('garbage').getTime())).toBe(false);
  });
});
