import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import customParseFormat from 'dayjs/plugin/customParseFormat';

dayjs.extend(utc);
dayjs.extend(timezone);
dayjs.extend(customParseFormat);

export { dayjs };

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** "10:30" → 630 */
export function toMinutes(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/** 630 → "10:30" (1440 → "24:00", used for "until midnight") */
export function fromMinutes(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** The calendar date (YYYY-MM-DD) an instant falls on in a timezone. */
export function localDate(instant: Date, tz: string) {
  return dayjs(instant).tz(tz).format('YYYY-MM-DD');
}

/** An instant for a local wall-clock time on a date in a timezone. */
export function zonedInstant(date: string, minutes: number, tz: string) {
  return dayjs.tz(`${date} ${fromMinutes(minutes)}`, 'YYYY-MM-DD HH:mm', tz).toDate();
}

/** A Postgres DATE column comes back as midnight UTC; this turns it into YYYY-MM-DD. */
export function dateOnly(d: Date) {
  return d.toISOString().slice(0, 10);
}

export function addDays(date: string, days: number) {
  return dayjs.utc(date).add(days, 'day').format('YYYY-MM-DD');
}

export function weekdayOf(date: string) {
  return dayjs.utc(date).day();
}
