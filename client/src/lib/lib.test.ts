import { describe, expect, it } from 'vitest';
import { copyHours, dayProblem, displayTime, nextRange, sameRanges } from './hours';
import { formatDuration, formatMoney, formatTimeRange, phaseAt } from './format';
import { passwordProblem, slugify, usernameProblem } from './validation';
import type { DayHours } from '../api/types';

describe('hours', () => {
  it('formats 24h times for display', () => {
    expect(displayTime('00:00')).toBe('12:00 AM');
    expect(displayTime('15:30')).toBe('3:30 PM');
    expect(displayTime('24:00')).toBe('12:00 AM');
  });

  it('flags inverted and overlapping ranges', () => {
    expect(dayProblem([{ start: '10:00', end: '09:00' }])).toMatch(/after/);
    expect(dayProblem([{ start: '10:00', end: '13:00' }, { start: '12:00', end: '14:00' }])).toMatch(/overlap/);
    expect(dayProblem([{ start: '10:00', end: '13:00' }, { start: '13:00', end: '14:00' }])).toBeNull();
  });

  it('suggests the next range an hour after the last one, and stops at midnight', () => {
    expect(nextRange([{ start: '10:00', end: '13:00' }])).toEqual({ start: '14:00', end: '15:00' });
    expect(nextRange([{ start: '20:00', end: '23:30' }])).toEqual({ start: '23:30', end: '24:00' });
    expect(nextRange([{ start: '10:00', end: '22:00' }])).toEqual({ start: '23:00', end: '24:00' });
    expect(nextRange([{ start: '20:00', end: '24:00' }])).toBeNull();
  });

  it('copies one day onto others and turns them on', () => {
    const week: DayHours[] = [
      { weekday: 1, enabled: true, ranges: [{ start: '10:00', end: '13:00' }] },
      { weekday: 2, enabled: false, ranges: [] },
      { weekday: 3, enabled: true, ranges: [{ start: '09:00', end: '10:00' }] },
    ];
    const out = copyHours(week, 1, [2]);
    expect(out[1]).toEqual({ weekday: 2, enabled: true, ranges: [{ start: '10:00', end: '13:00' }] });
    expect(out[2]).toBe(week[2]);
    expect(sameRanges(out[0]!.ranges, out[1]!.ranges)).toBe(true);
    expect(out[1]!.ranges[0]).not.toBe(week[0]!.ranges[0]); // deep copy
  });
});

describe('format', () => {
  it('formats rupees from paise', () => {
    expect(formatMoney(150_000)).toBe('₹1,500');
    expect(formatMoney(2_430_000)).toBe('₹24,300');
  });

  it('shares the meridiem in a time range when both ends match', () => {
    expect(formatTimeRange('2026-10-08T10:30:00Z', '2026-10-08T11:00:00Z', 'Asia/Kolkata')).toBe('4:00 – 4:30 PM');
    expect(formatTimeRange('2026-10-08T06:00:00Z', '2026-10-08T06:45:00Z', 'Asia/Kolkata')).toBe('11:30 AM – 12:15 PM');
  });

  it('formats durations', () => {
    expect(formatDuration(45 * 60_000)).toBe('45m');
    expect(formatDuration(135 * 60_000)).toBe('2h 15m');
    expect(formatDuration(72 * 3_600_000)).toBe('3d');
  });

  it('matches the server’s join window', () => {
    const start = '2026-10-08T10:30:00Z';
    const end = '2026-10-08T11:00:00Z';
    expect(phaseAt(start, end, new Date('2026-10-08T10:19:00Z'))).toBe('SCHEDULED');
    expect(phaseAt(start, end, new Date('2026-10-08T10:20:00Z'))).toBe('JOIN_OPEN');
    expect(phaseAt(start, end, new Date('2026-10-08T10:45:00Z'))).toBe('LIVE');
    expect(phaseAt(start, end, new Date('2026-10-08T11:00:00Z'))).toBe('ENDED');
  });
});

describe('validation', () => {
  it('requires a letter, number and symbol', () => {
    expect(passwordProblem('short1!')).toMatch(/8 characters/);
    expect(passwordProblem('password123')).toMatch(/symbol/);
    expect(passwordProblem('Creator@123')).toBeNull();
  });

  it('builds username candidates', () => {
    expect(slugify('Aanya Kapoor')).toBe('aanya.kapoor');
    expect(slugify('  Zoë!! ')).toBe('zoe');
    expect(usernameProblem('ab')).toMatch(/at least 3/);
    expect(usernameProblem('aanya.kapoor')).toBeNull();
    expect(usernameProblem('.aanya')).toMatch(/lowercase/);
  });
});
