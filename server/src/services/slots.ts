import { addDays, localDate, weekdayOf, zonedInstant } from '../lib/time';

/**
 * Pure scheduling rules, kept free of the database so they are easy to unit test.
 */

export interface Range {
  weekday: number;
  startMinute: number;
  endMinute: number;
}

export interface DateRange {
  startDate: string; // YYYY-MM-DD, inclusive
  endDate: string; // YYYY-MM-DD, inclusive
}

export interface Busy {
  startAt: Date;
  endAt: Date;
}

export interface SlotRules {
  timezone: string;
  bufferMinutes: number;
  minNoticeHours: number;
  bookAheadDays: number;
}

export interface SlotInput {
  date: string;
  now: Date;
  durationMinutes: number;
  rules: SlotRules;
  weeklyHours: Range[];
  unavailable: DateRange[];
  busy: Busy[];
  stepMinutes?: number;
}

export const REQUEST_TTL_HOURS = 48;
export const EXPIRE_BEFORE_CALL_HOURS = 2;
/** The least time a creator gets to answer a request before it expires (2h before the call). */
export const MIN_RESPONSE_MINUTES = 60;
/** So no slot starts sooner than this, whatever the notice setting: 2h + 1h = 3 hours ahead. */
export const MIN_LEAD_MINUTES = EXPIRE_BEFORE_CALL_HOURS * 60 + MIN_RESPONSE_MINUTES;
export const JOIN_EARLY_MINUTES = 10;

export function isDateUnavailable(date: string, unavailable: DateRange[]) {
  return unavailable.some((u) => date >= u.startDate && date <= u.endDate);
}

/** True when [start, end) padded by the buffer on both sides overlaps any busy interval. */
export function overlapsBusy(start: Date, end: Date, busy: Busy[], bufferMinutes: number) {
  const pad = bufferMinutes * 60_000;
  return busy.some((b) => start.getTime() - pad < b.endAt.getTime() && end.getTime() + pad > b.startAt.getTime());
}

/** Every bookable start time on a date, in ascending order. */
export function computeSlots(input: SlotInput): Date[] {
  const { date, now, durationMinutes, rules, weeklyHours, unavailable, busy } = input;
  const step = input.stepMinutes ?? 15;

  const today = localDate(now, rules.timezone);
  if (date < today || date > addDays(today, rules.bookAheadDays)) return [];
  if (isDateUnavailable(date, unavailable)) return [];

  // A request expires 2h before the call, so a slot sooner than that could never be answered.
  // Offer only slots that leave the creator at least MIN_RESPONSE_MINUTES to respond.
  const leadMinutes = Math.max(rules.minNoticeHours * 60, MIN_LEAD_MINUTES);
  const earliest = now.getTime() + leadMinutes * 60_000;
  const weekday = weekdayOf(date);
  const slots: Date[] = [];

  for (const range of weeklyHours.filter((r) => r.weekday === weekday)) {
    for (let m = range.startMinute; m + durationMinutes <= range.endMinute; m += step) {
      const start = zonedInstant(date, m, rules.timezone);
      const end = new Date(start.getTime() + durationMinutes * 60_000);
      if (start.getTime() < earliest) continue;
      if (overlapsBusy(start, end, busy, rules.bufferMinutes)) continue;
      slots.push(start);
    }
  }

  return slots
    .sort((a, b) => a.getTime() - b.getTime())
    .filter((s, i, all) => i === 0 || s.getTime() !== all[i - 1].getTime());
}

/** Requests expire 48h after they are made, or 2h before the call, whichever comes first. */
export function requestExpiry(createdAt: Date, startAt: Date) {
  const ttl = createdAt.getTime() + REQUEST_TTL_HOURS * 3_600_000;
  const beforeCall = startAt.getTime() - EXPIRE_BEFORE_CALL_HOURS * 3_600_000;
  return new Date(Math.min(ttl, beforeCall));
}

export type CallPhase = 'SCHEDULED' | 'JOIN_OPEN' | 'LIVE' | 'ENDED';

/** Join opens 10 minutes before the start and closes at the end of the call. */
export function callPhase(startAt: Date, endAt: Date, now: Date): CallPhase {
  const t = now.getTime();
  if (t >= endAt.getTime()) return 'ENDED';
  if (t >= startAt.getTime()) return 'LIVE';
  if (t >= startAt.getTime() - JOIN_EARLY_MINUTES * 60_000) return 'JOIN_OPEN';
  return 'SCHEDULED';
}

/**
 * Validates weekly hours: each range starts before it ends, sits within the day,
 * falls on 15-minute marks, and does not overlap another range on the same weekday.
 */
export function weeklyHoursProblem(ranges: Range[]): string | null {
  for (const r of ranges) {
    if (r.weekday < 0 || r.weekday > 6) return 'Weekday must be between 0 and 6.';
    if (r.startMinute < 0 || r.endMinute > 1440) return 'Hours must be within the day.';
    if (r.startMinute % 15 !== 0 || r.endMinute % 15 !== 0) return 'Hours must be on 15-minute marks.';
    if (r.startMinute >= r.endMinute) return 'Each time range must end after it starts.';
  }
  for (let d = 0; d < 7; d++) {
    const day = ranges.filter((r) => r.weekday === d).sort((a, b) => a.startMinute - b.startMinute);
    for (let i = 1; i < day.length; i++) {
      if (day[i].startMinute < day[i - 1].endMinute) return 'Time ranges on the same day cannot overlap.';
    }
  }
  return null;
}
