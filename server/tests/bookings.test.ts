import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { app, creatorWithAgent, inHours, makeBooking, prisma, resetDb } from './helpers';

beforeEach(resetDb);

describe('bookings overview', () => {
  it('splits requests and upcoming calls and counts other requests for the same slot', async () => {
    const { user, agent } = await creatorWithAgent();
    const t = inHours(30);
    await makeBooking(user.id, { startAt: t, name: 'Priya' });
    await makeBooking(user.id, { startAt: t, name: 'Sneha' });
    await makeBooking(user.id, { startAt: inHours(50), status: 'ACCEPTED', name: 'Kabir' });

    const res = await agent.get('/api/bookings').expect(200);
    expect(res.body.needsResponse).toHaveLength(2);
    expect(res.body.needsResponse[0].otherRequestsForSlot).toBe(1);
    expect(res.body.upcoming.map((b: { requesterName: string }) => b.requesterName)).toEqual(['Kabir']);
    expect(res.body.nextCall.requesterName).toBe('Kabir');
  });

  it('counts earnings only from completed calls, per tab', async () => {
    const { user, agent } = await creatorWithAgent();
    await makeBooking(user.id, { startAt: inHours(30), status: 'ACCEPTED' });
    const done = await makeBooking(user.id, { startAt: inHours(-2), status: 'ACCEPTED' });

    const fans = await agent.get('/api/bookings?type=FAN').expect(200);
    // The past call is completed by the lazy refresh; the future one isn't earned yet.
    expect(await prisma.booking.findUniqueOrThrow({ where: { id: done.id } })).toMatchObject({ status: 'COMPLETED' });
    expect(fans.body.stats.totalBookings.total).toBe(2);
    // (Skipped in the first two hours of a month, when the past call falls in the previous month.)
    const month = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).slice(0, 7);
    if (month(done.startAt) === month(new Date())) expect(fans.body.stats.earnedThisMonth).toBe(150_000);

    const brands = await agent.get('/api/bookings?type=BRAND').expect(200);
    expect(brands.body.stats.totalBookings.total).toBe(0);
    expect(brands.body.stats.earnedThisMonth).toBe(0);
  });

  it('expires stale requests and refunds them', async () => {
    const { user, agent } = await creatorWithAgent();
    const b = await makeBooking(user.id, { startAt: inHours(30) });
    await prisma.booking.update({ where: { id: b.id }, data: { expiresAt: inHours(-1) } });

    const res = await agent.get('/api/bookings').expect(200);
    expect(res.body.needsResponse).toHaveLength(0);
    const after = await prisma.booking.findUniqueOrThrow({ where: { id: b.id } });
    expect(after).toMatchObject({ status: 'EXPIRED', paymentStatus: 'REFUNDED' });
  });

  it('does not let one creator read another creator’s booking', async () => {
    const a = await creatorWithAgent();
    const b = await creatorWithAgent();
    const booking = await makeBooking(a.user.id, { startAt: inHours(30) });
    await b.agent.get(`/api/bookings/${booking.id}`).expect(404);
    await b.agent.post(`/api/bookings/${booking.id}/accept`).expect(404);
  });
});

describe('accept', () => {
  it('gives the slot to the first accepted request and refunds the others', async () => {
    const { user, agent } = await creatorWithAgent();
    const t = inHours(30);
    const priya = await makeBooking(user.id, { startAt: t, name: 'Priya' });
    const sneha = await makeBooking(user.id, { startAt: t, name: 'Sneha' });

    const res = await agent.post(`/api/bookings/${priya.id}/accept`).expect(200);
    expect(res.body.autoDeclined).toBe(1);
    expect(await prisma.booking.findUniqueOrThrow({ where: { id: sneha.id } })).toMatchObject({
      status: 'DECLINED',
      declineReason: 'FULLY_BOOKED',
      paymentStatus: 'REFUNDED',
    });
    await agent.post(`/api/bookings/${priya.id}/accept`).expect(409);
  });

  it('lets only one of two simultaneous accepts for the same slot win', async () => {
    const { user, agent } = await creatorWithAgent();
    const t = inHours(30);
    const a = await makeBooking(user.id, { startAt: t, name: 'Priya' });
    const b = await makeBooking(user.id, { startAt: t, name: 'Sneha' });

    const results = await Promise.all([agent.post(`/api/bookings/${a.id}/accept`), agent.post(`/api/bookings/${b.id}/accept`)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await prisma.booking.count({ where: { creatorId: user.id, status: 'ACCEPTED' } })).toBe(1);
  });

  it('refuses a request that clashes with an accepted call, including the break', async () => {
    const { user, agent } = await creatorWithAgent({ bufferMinutes: 15 });
    const t = inHours(30);
    await makeBooking(user.id, { startAt: t, status: 'ACCEPTED', name: 'Kabir' });
    // Starts 10 minutes after Kabir's 30-minute call ends: inside the 15-minute break.
    const late = await makeBooking(user.id, { startAt: new Date(t.getTime() + 40 * 60_000), name: 'Late' });
    const res = await agent.post(`/api/bookings/${late.id}/accept`).expect(409);
    expect(res.body.error.code).toBe('SLOT_TAKEN');
  });
});

describe('decline and undo', () => {
  it('holds the refund during the undo window, then finalises it', async () => {
    const { user, agent } = await creatorWithAgent();
    const b = await makeBooking(user.id, { startAt: inHours(30), name: 'Priya' });

    const declined = await agent
      .post(`/api/bookings/${b.id}/decline`)
      .send({ reason: 'NOT_AVAILABLE', message: 'Travelling that day', sendBookingLink: true })
      .expect(200);
    expect(declined.body.booking).toMatchObject({ status: 'DECLINED', paymentStatus: 'REFUND_PENDING' });

    const undone = await agent.post(`/api/bookings/${b.id}/undo-decline`).expect(200);
    expect(undone.body.booking).toMatchObject({ status: 'PENDING', paymentStatus: 'PAID', declineReason: null });

    await agent.post(`/api/bookings/${b.id}/decline`).send({ reason: 'OTHER' }).expect(200);
    await prisma.booking.update({ where: { id: b.id }, data: { refundDueAt: inHours(-0.01) } });
    const late = await agent.post(`/api/bookings/${b.id}/undo-decline`).expect(409);
    expect(late.body.error.code).toBe('UNDO_EXPIRED');
    expect(await prisma.booking.findUniqueOrThrow({ where: { id: b.id } })).toMatchObject({ paymentStatus: 'REFUNDED' });
  });

  it('validates the decline reason and message length', async () => {
    const { user, agent } = await creatorWithAgent();
    const b = await makeBooking(user.id, { startAt: inHours(30) });
    await agent.post(`/api/bookings/${b.id}/decline`).send({ reason: 'BORED' }).expect(400);
    await agent.post(`/api/bookings/${b.id}/decline`).send({ reason: 'OTHER', message: 'x'.repeat(301) }).expect(400);
  });
});

describe('upcoming calls', () => {
  it('opens the join window 10 minutes before the start', async () => {
    const { user, agent } = await creatorWithAgent();
    const soon = await makeBooking(user.id, { startAt: inHours(0.1), status: 'ACCEPTED' }); // 6 min
    const later = await makeBooking(user.id, { startAt: inHours(3), status: 'ACCEPTED' });

    await agent.post(`/api/bookings/${later.id}/join`).expect(409);
    const ok = await agent.post(`/api/bookings/${soon.id}/join`).expect(200);
    expect(ok.body.roomPath).toBe(`/call/${soon.id}`);

    const note = await agent.get('/api/bookings/notifications/next-call').expect(200);
    expect(note.body.booking.id).toBe(soon.id);
    expect(note.body.booking.phase).toBe('JOIN_OPEN');
  });

  it('cancels an upcoming call with a full refund', async () => {
    const { user, agent } = await creatorWithAgent();
    const b = await makeBooking(user.id, { startAt: inHours(30), status: 'ACCEPTED' });
    const res = await agent.post(`/api/bookings/${b.id}/cancel`).expect(200);
    expect(res.body.booking).toMatchObject({ status: 'CANCELLED', paymentStatus: 'REFUNDED' });
  });
});

describe('public booking page', () => {
  async function nextOpenSlot(username: string) {
    for (let d = 1; d < 10; d++) {
      const date = new Date(Date.now() + d * 86_400_000).toISOString().slice(0, 10);
      const res = await request(app).get(`/api/public/creators/${username}/slots`).query({ date, callType: 'VIDEO' });
      if (res.body.slots.length) return res.body.slots[0] as string;
    }
    throw new Error('no slot found');
  }

  it('creates a pending, paid request for an open slot', async () => {
    const { user, agent } = await creatorWithAgent();
    const startAt = await nextOpenSlot(user.username!);
    const res = await request(app)
      .post(`/api/public/creators/${user.username}/bookings`)
      .send({ callType: 'VIDEO', startAt, name: 'Priya Sharma', email: 'priya@fan.dev', handle: 'priya.wellness', message: 'Hi!' })
      .expect(201);
    expect(res.body.booking.status).toBe('PENDING');

    const overview = await agent.get('/api/bookings');
    expect(overview.body.needsResponse[0]).toMatchObject({ requesterName: 'Priya Sharma', requesterHandle: '@priya.wellness', isFirstBooking: true, amount: 150_000 });
  });

  it('rejects times outside the creator’s hours', async () => {
    const { user } = await creatorWithAgent();
    const res = await request(app)
      .post(`/api/public/creators/${user.username}/bookings`)
      .send({ callType: 'VIDEO', startAt: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10) + 'T20:30:00.000Z', name: 'Night Owl', email: 'owl@fan.dev' })
      .expect(409);
    expect(res.body.error.code).toBe('SLOT_UNAVAILABLE');
  });

  it('refuses a slot too soon to be answered, and accepts one with time to respond', async () => {
    const { user } = await creatorWithAgent({ minNoticeHours: 1 });
    await prisma.weeklyHour.deleteMany({ where: { userId: user.id } });
    await prisma.weeklyHour.createMany({ data: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ userId: user.id, weekday, startMinute: 0, endMinute: 1440 })) });
    const quarter = 15 * 60_000;
    const at = (minutesAhead: number) => new Date(Math.ceil((Date.now() + minutesAhead * 60_000) / quarter) * quarter).toISOString();
    const book = (startAt: string, email: string) =>
      request(app).post(`/api/public/creators/${user.username}/bookings`).send({ callType: 'VIDEO', startAt, name: 'Glow Labs', email, requesterType: 'BRAND' });

    // ~1.5h away: past the 1h notice, but it would expire (2h before the call) the moment it was made.
    const tooSoon = await book(at(75), 'soon@brand.dev').expect(409);
    expect(tooSoon.body.error.code).toBe('SLOT_UNAVAILABLE');

    // ~4h away: the creator has time to answer, so it's saved as a pending brand request.
    const ok = await book(at(240), 'later@brand.dev').expect(201);
    expect(ok.body.booking.status).toBe('PENDING');
    const saved = await prisma.booking.findUniqueOrThrow({ where: { id: ok.body.booking.id } });
    expect(saved).toMatchObject({ requesterType: 'BRAND', status: 'PENDING' });
    expect(saved.expiresAt.getTime() - Date.now()).toBeGreaterThanOrEqual(60 * 60_000 - 5_000);
  });

  it('hides slots taken by accepted calls', async () => {
    const { user } = await creatorWithAgent();
    const startAt = await nextOpenSlot(user.username!);
    await makeBooking(user.id, { startAt: new Date(startAt), status: 'ACCEPTED' });
    const date = new Date(startAt).toISOString().slice(0, 10);
    const res = await request(app).get(`/api/public/creators/${user.username}/slots`).query({ date, callType: 'VIDEO' });
    expect(res.body.slots).not.toContain(startAt);
  });
});
