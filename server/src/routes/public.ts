import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { prisma } from '../db';
import { env } from '../env';
import { badRequest, conflict, notFound } from '../lib/errors';
import { DATE_RE, dateOnly, localDate } from '../lib/time';
import { handler, parseBody, parseQuery } from '../middleware/http';
import { refreshBookings } from '../services/bookings';
import { computeSlots, requestExpiry } from '../services/slots';

/**
 * The fan-facing side: a creator's public page and the "book a call" flow.
 * It is what creates the requests that show up under "Needs your response".
 */
export const publicRouter = Router();

const bookingLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: env.NODE_ENV === 'test' ? 10_000 : 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: { code: 'TOO_MANY_REQUESTS', message: 'Too many booking requests. Please try later.' } },
});

async function loadCreator(username: string) {
  const user = await prisma.user.findUnique({
    where: { username: username.toLowerCase() },
    include: { website: true, availability: true, pricing: { where: { active: true } } },
  });
  if (!user || !user.profileCompletedAt || !user.availability) throw notFound('This creator page does not exist.');
  return user;
}

async function slotInputs(creatorId: string) {
  const [weeklyHours, unavailable, busy] = await Promise.all([
    prisma.weeklyHour.findMany({ where: { userId: creatorId } }),
    prisma.unavailableDay.findMany({ where: { userId: creatorId } }),
    prisma.booking.findMany({ where: { creatorId, status: 'ACCEPTED' }, select: { startAt: true, endAt: true } }),
  ]);
  return {
    weeklyHours,
    unavailable: unavailable.map((u) => ({ startDate: dateOnly(u.startDate), endDate: dateOnly(u.endDate) })),
    busy,
  };
}

publicRouter.get(
  '/creators/:username',
  handler(async (req, res) => {
    const c = await loadCreator(req.params.username);
    res.json({
      creator: {
        username: c.username,
        firstName: c.firstName,
        lastName: c.lastName,
        avatarUrl: c.avatarUrl,
        themeColor: c.website?.themeColor ?? '#5B3DF5',
        font: c.website?.font ?? 'sans',
        timezone: c.availability!.timezone,
        bookAheadDays: c.availability!.bookAheadDays,
        bookingsOpen: Boolean(c.availability!.setupAt),
        today: localDate(new Date(), c.availability!.timezone),
        offers: c.pricing.map((p) => ({ callType: p.callType, durationMinutes: p.durationMinutes, priceAmount: p.priceAmount })),
      },
    });
  }),
);

publicRouter.get(
  '/creators/:username/slots',
  handler(async (req, res) => {
    const { date, callType } = parseQuery(
      z.object({ date: z.string().regex(DATE_RE), callType: z.enum(['VIDEO', 'VOICE']) }),
      req,
    );
    const c = await loadCreator(req.params.username);
    const offer = c.pricing.find((p) => p.callType === callType);
    if (!offer) throw notFound('This call type is not offered.');
    await refreshBookings(c.id);
    const slots = computeSlots({
      date,
      now: new Date(),
      durationMinutes: offer.durationMinutes,
      rules: c.availability!,
      ...(await slotInputs(c.id)),
    });
    res.json({ date, slots: slots.map((s) => s.toISOString()) });
  }),
);

const requestSchema = z.object({
  callType: z.enum(['VIDEO', 'VOICE']),
  startAt: z.string().datetime({ message: 'Pick a time slot.' }),
  name: z.string().trim().min(2, 'Enter your name.').max(60),
  email: z.string().trim().toLowerCase().email('Enter a valid email.'),
  handle: z.string().trim().max(40).optional(),
  message: z.string().trim().max(500).optional(),
  requesterType: z.enum(['FAN', 'BRAND']).default('FAN'),
});

publicRouter.post(
  '/creators/:username/bookings',
  bookingLimiter,
  handler(async (req, res) => {
    const input = parseBody(requestSchema, req);
    const c = await loadCreator(req.params.username);
    const offer = c.pricing.find((p) => p.callType === input.callType);
    if (!offer) throw badRequest('NOT_OFFERED', 'This call type is not offered.');
    await refreshBookings(c.id);

    const startAt = new Date(input.startAt);
    const now = new Date();
    const slots = computeSlots({
      date: localDate(startAt, c.availability!.timezone),
      now,
      durationMinutes: offer.durationMinutes,
      rules: c.availability!,
      ...(await slotInputs(c.id)),
    });
    if (!slots.some((s) => s.getTime() === startAt.getTime())) {
      throw conflict('SLOT_UNAVAILABLE', 'That time is no longer available. Please pick another slot.');
    }

    const duplicate = await prisma.booking.findFirst({
      where: { creatorId: c.id, requesterEmail: input.email, startAt, status: 'PENDING' },
    });
    if (duplicate) throw conflict('DUPLICATE_REQUEST', 'You have already requested this time.');

    const previous = await prisma.booking.count({ where: { creatorId: c.id, requesterEmail: input.email } });
    // Payment is mocked: a real integration (Razorpay/Stripe) would authorise the amount before this insert.
    const booking = await prisma.booking.create({
      data: {
        creatorId: c.id,
        requesterType: input.requesterType,
        requesterName: input.name,
        requesterEmail: input.email,
        requesterHandle: input.handle ? `@${input.handle.replace(/^@/, '')}` : null,
        callType: input.callType,
        durationMinutes: offer.durationMinutes,
        startAt,
        endAt: new Date(startAt.getTime() + offer.durationMinutes * 60_000),
        amount: offer.priceAmount,
        message: input.message || null,
        isFirstBooking: previous === 0,
        expiresAt: requestExpiry(now, startAt),
      },
    });
    res.status(201).json({ booking: { id: booking.id, status: booking.status, startAt: booking.startAt.toISOString() } });
  }),
);
