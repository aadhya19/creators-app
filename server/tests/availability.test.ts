import { beforeEach, describe, expect, it } from 'vitest';
import { localDate, addDays } from '../src/lib/time';
import { creatorWithAgent, makeBooking, resetDb } from './helpers';

beforeEach(resetDb);

const week = (ranges: Record<number, [string, string][]>) =>
  [1, 2, 3, 4, 5, 6, 0].map((weekday) => ({
    weekday,
    enabled: Boolean(ranges[weekday]?.length),
    ranges: (ranges[weekday] ?? []).map(([start, end]) => ({ start, end })),
  }));

const rules = { timezone: 'Asia/Kolkata', bufferMinutes: 15, minNoticeHours: 24, bookAheadDays: 30, barterEnabled: false };

describe('weekly hours', () => {
  it('saves and returns hours grouped Monday-first', async () => {
    const { agent } = await creatorWithAgent();
    const res = await agent
      .put('/api/availability')
      .send({ ...rules, weeklyHours: week({ 1: [['10:00', '13:00'], ['15:00', '18:00']], 6: [['11:00', '14:00']] }) })
      .expect(200);
    expect(res.body.weeklyHours[0]).toEqual({ weekday: 1, enabled: true, ranges: [{ start: '10:00', end: '13:00' }, { start: '15:00', end: '18:00' }] });
    expect(res.body.weeklyHours[6]).toEqual({ weekday: 0, enabled: false, ranges: [] });
    expect(res.body.settings.setupComplete).toBe(true);
  });

  it('rejects overlapping ranges and unknown rule values', async () => {
    const { agent } = await creatorWithAgent();
    const overlap = await agent
      .put('/api/availability')
      .send({ ...rules, weeklyHours: week({ 1: [['10:00', '13:00'], ['12:00', '14:00']] }) })
      .expect(400);
    expect(overlap.body.error.code).toBe('INVALID_HOURS');
    await agent.put('/api/availability').send({ ...rules, bufferMinutes: 7, weeklyHours: week({}) }).expect(400);
  });
});

describe('unavailable days', () => {
  it('adds days, lists booked calls on them, and refuses overlaps', async () => {
    const { user, agent } = await creatorWithAgent();
    const start = addDays(localDate(new Date(), 'Asia/Kolkata'), 3);
    const end = addDays(start, 2);
    // A booked call at 12:00 IST on the second day.
    await makeBooking(user.id, { startAt: new Date(`${addDays(start, 1)}T12:00:00+05:30`), status: 'ACCEPTED', name: 'Mamaearth' });

    const res = await agent.post('/api/availability/unavailable-days').send({ startDate: start, endDate: end, note: 'Goa shoot' }).expect(201);
    expect(res.body.conflicts.map((c: { requesterName: string }) => c.requesterName)).toEqual(['Mamaearth']);

    const again = await agent.post('/api/availability/unavailable-days').send({ startDate: end, endDate: addDays(end, 1) }).expect(409);
    expect(again.body.error.code).toBe('ALREADY_UNAVAILABLE');

    const list = await agent.get('/api/availability');
    expect(list.body.unavailableDays[0]).toMatchObject({ startDate: start, endDate: end, note: 'Goa shoot' });

    await agent.delete(`/api/availability/unavailable-days/${res.body.unavailableDay.id}`).expect(204);
  });

  it('refuses past dates and inverted ranges', async () => {
    const { agent } = await creatorWithAgent();
    await agent.post('/api/availability/unavailable-days').send({ startDate: '2020-01-01', endDate: '2020-01-02' }).expect(400);
    const today = localDate(new Date(), 'Asia/Kolkata');
    await agent.post('/api/availability/unavailable-days').send({ startDate: addDays(today, 5), endDate: addDays(today, 4) }).expect(400);
  });
});

describe('pricing', () => {
  it('updates prices', async () => {
    const { agent } = await creatorWithAgent();
    const res = await agent
      .put('/api/availability/pricing')
      .send({ options: [{ callType: 'VIDEO', durationMinutes: 45, priceAmount: 200_000, active: true }] })
      .expect(200);
    expect(res.body.pricing.find((p: { callType: string }) => p.callType === 'VIDEO')).toMatchObject({ durationMinutes: 45, priceAmount: 200_000 });
  });
});
