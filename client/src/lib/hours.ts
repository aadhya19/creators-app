import type { DayHours, TimeRange } from '../api/types';

/** Pure helpers for the weekly-hours editor. */

export const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h! * 60 + m!;
};

export const fromMinutes = (mins: number) =>
  `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;

/** "15:30" → "3:30 PM"; "24:00" → "12:00 AM" */
export function displayTime(hhmm: string) {
  const mins = toMinutes(hhmm) % 1440;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/** Every 15-minute mark of the day, as "HH:MM", plus "24:00" for end times. */
export const QUARTER_HOURS = Array.from({ length: 96 }, (_, i) => fromMinutes(i * 15));
export const END_TIMES = [...QUARTER_HOURS.slice(1), '24:00'];

/** The next range to add after the last one on a day: one hour starting where the last ended. */
export function nextRange(ranges: TimeRange[]): TimeRange | null {
  if (!ranges.length) return { start: '10:00', end: '13:00' };
  const lastEnd = Math.max(...ranges.map((r) => toMinutes(r.end)));
  if (lastEnd >= 1440) return null;
  // Leave an hour's gap when it fits; otherwise start right where the last range ends.
  const start = lastEnd + 120 <= 1440 ? lastEnd + 60 : lastEnd;
  return { start: fromMinutes(start), end: fromMinutes(Math.min(start + 60, 1440)) };
}

/** The first problem in a day's ranges, or null. Mirrors the server's rule. */
export function dayProblem(ranges: TimeRange[]): string | null {
  const sorted = [...ranges].sort((a, b) => toMinutes(a.start) - toMinutes(b.start));
  for (const r of sorted) {
    if (toMinutes(r.start) >= toMinutes(r.end)) return 'End time must be after start time.';
  }
  for (let i = 1; i < sorted.length; i++) {
    if (toMinutes(sorted[i]!.start) < toMinutes(sorted[i - 1]!.end)) return 'Time ranges overlap.';
  }
  return null;
}

export const sameRanges = (a: TimeRange[], b: TimeRange[]) =>
  a.length === b.length && a.every((r, i) => r.start === b[i]!.start && r.end === b[i]!.end);

/** Copies one day's hours onto the target weekdays, turning them on. */
export function copyHours(week: DayHours[], fromWeekday: number, toWeekdays: number[]): DayHours[] {
  const source = week.find((d) => d.weekday === fromWeekday);
  if (!source) return week;
  return week.map((d) =>
    toWeekdays.includes(d.weekday) ? { ...d, enabled: true, ranges: source.ranges.map((r) => ({ ...r })) } : d,
  );
}

/** "10:00 AM – 1:00 PM, 3:00 – 6:00 PM" */
export const summarise = (ranges: TimeRange[]) =>
  ranges.map((r) => `${displayTime(r.start)} – ${displayTime(r.end)}`).join(', ');
