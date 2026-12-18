/** Formatting helpers. All times are shown in the creator's timezone. */

export function formatMoney(minor: number, currency = 'INR') {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 0 }).format(minor / 100);
}

const parts = (iso: string | Date, tz: string, opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-US', { timeZone: tz, ...opts }).format(new Date(iso));

/** "4:00 PM" */
export const formatTime = (iso: string | Date, tz: string) => parts(iso, tz, { hour: 'numeric', minute: '2-digit' });

/** "4:00 – 4:30 PM" (meridiem shown once when both ends share it) */
export function formatTimeRange(startIso: string, endIso: string, tz: string) {
  const s = formatTime(startIso, tz);
  const e = formatTime(endIso, tz);
  const [sTime, sMer] = s.split(' ');
  const [, eMer] = e.split(' ');
  return sMer === eMer ? `${sTime} – ${e}` : `${s} – ${e}`;
}

/** "YYYY-MM-DD" for an instant in a timezone. */
export const dateKey = (iso: string | Date, tz: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));

/** "Thu, Oct 8" */
export const formatDay = (iso: string | Date, tz: string) => parts(iso, tz, { weekday: 'short', month: 'short', day: 'numeric' });

/** Date tile pieces: { label: "TODAY" | "WED", day: "7" } */
export function dateTile(iso: string, tz: string, now = new Date()) {
  const isToday = dateKey(iso, tz) === dateKey(now, tz);
  return {
    label: isToday ? 'Today' : parts(iso, tz, { weekday: 'short' }),
    day: parts(iso, tz, { day: 'numeric' }),
    isToday,
  };
}

/** "2h 15m", "45m", "3d" */
export function formatDuration(ms: number) {
  const mins = Math.max(0, Math.round(ms / 60_000));
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  if (h >= 48) return `${Math.floor(h / 24)}d`;
  const m = mins % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

export const timeUntil = (iso: string, now = new Date()) => formatDuration(new Date(iso).getTime() - now.getTime());

export const callTypeLabel = (t: 'VIDEO' | 'VOICE') => (t === 'VIDEO' ? 'Video' : 'Voice');

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 1)
    .map((p) => p[0]!.toUpperCase())
    .join('');
}

/** "Oct 20 – Oct 22" or "Oct 20" */
export function formatDateRange(start: string, end: string) {
  const f = (d: string) =>
    new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }).format(new Date(`${d}T00:00:00Z`));
  return start === end ? f(start) : `${f(start)} – ${f(end)}`;
}

export function greeting(tz: string, now = new Date()) {
  const hour = Number(parts(now, tz, { hour: 'numeric', hourCycle: 'h23' }));
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export const JOIN_EARLY_MS = 10 * 60_000;

/** Same rule as the server: join opens 10 minutes before the start. */
export function phaseAt(startIso: string, endIso: string, now = new Date()) {
  const t = now.getTime();
  const start = new Date(startIso).getTime();
  if (t >= new Date(endIso).getTime()) return 'ENDED' as const;
  if (t >= start) return 'LIVE' as const;
  if (t >= start - JOIN_EARLY_MS) return 'JOIN_OPEN' as const;
  return 'SCHEDULED' as const;
}
