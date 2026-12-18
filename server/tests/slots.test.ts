import { describe, expect, it } from 'vitest';
import { callPhase, computeSlots, requestExpiry, weeklyHoursProblem, type SlotInput } from '../src/services/slots';

// Monday 21 Dec 2026, 09:00 IST (03:30 UTC)
const now = new Date('2026-12-21T03:30:00Z');

const base: SlotInput = {
  date: '2026-12-22', // Tuesday
  now,
  durationMinutes: 30,
  rules: { timezone: 'Asia/Kolkata', bufferMinutes: 0, minNoticeHours: 0, bookAheadDays: 30 },
  weeklyHours: [{ weekday: 2, startMinute: 600, endMinute: 720 }], // Tue 10:00–12:00 IST
  unavailable: [],
  busy: [],
};

const ist = (iso: string) => new Date(`${iso}+05:30`);

describe('computeSlots', () => {
  it('lists 15-minute starts that fit inside the weekly hours, in the creator timezone', () => {
    const slots = computeSlots(base);
    expect(slots[0]).toEqual(ist('2026-12-22T10:00:00'));
    expect(slots.at(-1)).toEqual(ist('2026-12-22T11:30:00'));
    expect(slots).toHaveLength(7);
  });

  it('returns nothing on days without hours, unavailable days, past days, or beyond the booking window', () => {
    expect(computeSlots({ ...base, date: '2026-12-23' })).toEqual([]);
    expect(computeSlots({ ...base, unavailable: [{ startDate: '2026-12-22', endDate: '2026-12-24' }] })).toEqual([]);
    expect(computeSlots({ ...base, date: '2026-12-15', weeklyHours: [{ weekday: 2, startMinute: 600, endMinute: 720 }] })).toEqual([]);
    expect(computeSlots({ ...base, rules: { ...base.rules, bookAheadDays: 0 } })).toEqual([]);
  });

  it('respects the notice period', () => {
    // 26h notice from Mon 09:00 → earliest is Tue 11:00
    const slots = computeSlots({ ...base, rules: { ...base.rules, minNoticeHours: 26 } });
    expect(slots[0]).toEqual(ist('2026-12-22T11:00:00'));
  });

  it('never offers a slot that would expire before the creator could answer it', () => {
    // Same-day hours Mon 09:00–14:00 IST, now Mon 09:00, notice only 1h. Requests expire 2h before
    // the call and the creator gets at least 1h to respond, so the first slot is 12:00, not 10:00.
    const slots = computeSlots({
      ...base,
      date: '2026-12-21',
      rules: { ...base.rules, minNoticeHours: 1 },
      weeklyHours: [{ weekday: 1, startMinute: 540, endMinute: 840 }],
    });
    expect(slots[0]).toEqual(ist('2026-12-21T12:00:00'));
    for (const s of slots) expect(requestExpiry(now, s).getTime() - now.getTime()).toBeGreaterThanOrEqual(60 * 60_000);
  });

  it('keeps the break between calls around existing bookings', () => {
    const busy = [{ startAt: ist('2026-12-22T10:30:00'), endAt: ist('2026-12-22T11:00:00') }];
    const slots = computeSlots({ ...base, busy, rules: { ...base.rules, bufferMinutes: 15 } });
    // 10:00 would end at 10:30, inside the 15-min buffer before the booking; 11:15 is the first after it.
    expect(slots.map((s) => s.toISOString())).toEqual([ist('2026-12-22T11:15:00').toISOString(), ist('2026-12-22T11:30:00').toISOString()]);
  });
});

describe('requestExpiry', () => {
  it('is 48h after the request when the call is far away', () => {
    const created = new Date('2026-12-01T00:00:00Z');
    expect(requestExpiry(created, new Date('2026-12-10T00:00:00Z'))).toEqual(new Date('2026-12-03T00:00:00Z'));
  });
  it('is 2h before the call when that comes first', () => {
    const created = new Date('2026-12-01T00:00:00Z');
    expect(requestExpiry(created, new Date('2026-12-01T10:00:00Z'))).toEqual(new Date('2026-12-01T08:00:00Z'));
  });
});

describe('callPhase', () => {
  const start = new Date('2026-12-01T10:00:00Z');
  const end = new Date('2026-12-01T10:30:00Z');
  it.each([
    ['2026-12-01T09:49:00Z', 'SCHEDULED'],
    ['2026-12-01T09:50:00Z', 'JOIN_OPEN'],
    ['2026-12-01T10:05:00Z', 'LIVE'],
    ['2026-12-01T10:30:00Z', 'ENDED'],
  ])('at %s is %s', (t, phase) => {
    expect(callPhase(start, end, new Date(t))).toBe(phase);
  });
});

describe('weeklyHoursProblem', () => {
  it('accepts valid ranges', () => {
    expect(weeklyHoursProblem([{ weekday: 1, startMinute: 600, endMinute: 780 }, { weekday: 1, startMinute: 900, endMinute: 1080 }])).toBeNull();
  });
  it('rejects overlaps, inverted ranges and off-grid times', () => {
    expect(weeklyHoursProblem([{ weekday: 1, startMinute: 600, endMinute: 780 }, { weekday: 1, startMinute: 720, endMinute: 900 }])).toMatch(/overlap/);
    expect(weeklyHoursProblem([{ weekday: 1, startMinute: 780, endMinute: 600 }])).toMatch(/end after/);
    expect(weeklyHoursProblem([{ weekday: 1, startMinute: 605, endMinute: 700 }])).toMatch(/15-minute/);
  });
});

describe('databaseUrl', async () => {
  const { databaseUrl } = await import('../src/db');
  it('adds pgbouncer=true to Supabase transaction-pooler URLs that lack it', () => {
    expect(databaseUrl('postgresql://u:p%40ss@pooler.supabase.com:6543/postgres?connection_limit=5')).toBe(
      'postgresql://u:p%40ss@pooler.supabase.com:6543/postgres?connection_limit=5&pgbouncer=true',
    );
    expect(databaseUrl('postgresql://u:p@host:6543/db?pgbouncer=true')).toBe('postgresql://u:p@host:6543/db?pgbouncer=true');
    expect(databaseUrl('postgresql://u:p@localhost:5433/db?schema=public')).toBe('postgresql://u:p@localhost:5433/db?schema=public');
  });
});
