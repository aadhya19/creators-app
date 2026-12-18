import { Prisma, type Booking, type DeclineReason, type RequesterType } from '@prisma/client';
import { prisma } from '../db';
import { conflict, notFound } from '../lib/errors';
import { dayjs } from '../lib/time';
import { callPhase, JOIN_EARLY_MINUTES } from './slots';

/** How long a decline can be undone before the refund is finalised. */
export const UNDO_WINDOW_SECONDS = 30;

type Tx = Prisma.TransactionClient;

/**
 * Lazily applies time-based transitions. Called before any read or write of a creator's
 * bookings, so the data is correct without a background scheduler:
 *  - pending requests past their expiry → EXPIRED and refunded
 *  - declines whose undo window has passed → refund finalised
 *  - accepted calls that have ended → COMPLETED
 */
export async function refreshBookings(creatorId: string, now = new Date(), db: Tx | typeof prisma = prisma) {
  // The three updates touch disjoint rows (different statuses), so they can run side by side.
  await Promise.all([
    db.booking.updateMany({
      where: { creatorId, status: 'PENDING', expiresAt: { lte: now } },
      data: { status: 'EXPIRED', paymentStatus: 'REFUNDED', refundedAt: now },
    }),
    db.booking.updateMany({
      where: { creatorId, status: 'DECLINED', paymentStatus: 'REFUND_PENDING', refundDueAt: { lte: now } },
      data: { paymentStatus: 'REFUNDED', refundedAt: now },
    }),
    db.booking.updateMany({
      where: { creatorId, status: 'ACCEPTED', endAt: { lte: now } },
      data: { status: 'COMPLETED' },
    }),
  ]);
}

/** Pending requests (other than this one) whose time overlaps the given interval. */
function overlappingPendingWhere(b: Pick<Booking, 'id' | 'creatorId' | 'startAt' | 'endAt'>): Prisma.BookingWhereInput {
  return {
    creatorId: b.creatorId,
    id: { not: b.id },
    status: 'PENDING',
    startAt: { lt: b.endAt },
    endAt: { gt: b.startAt },
  };
}

export function serializeBooking(b: Booking, extra: { otherRequestsForSlot?: number } = {}, now = new Date()) {
  return {
    id: b.id,
    requesterType: b.requesterType,
    requesterName: b.requesterName,
    requesterHandle: b.requesterHandle,
    callType: b.callType,
    durationMinutes: b.durationMinutes,
    startAt: b.startAt.toISOString(),
    endAt: b.endAt.toISOString(),
    amount: b.amount,
    currency: b.currency,
    message: b.message,
    isFirstBooking: b.isFirstBooking,
    status: b.status,
    paymentStatus: b.paymentStatus,
    expiresAt: b.expiresAt.toISOString(),
    declineReason: b.declineReason,
    declineMessage: b.declineMessage,
    sendBookingLink: b.sendBookingLink,
    refundDueAt: b.refundDueAt?.toISOString() ?? null,
    refundedAt: b.refundedAt?.toISOString() ?? null,
    createdAt: b.createdAt.toISOString(),
    phase: b.status === 'ACCEPTED' ? callPhase(b.startAt, b.endAt, now) : null,
    otherRequestsForSlot: extra.otherRequestsForSlot ?? 0,
  };
}

export type BookingDto = ReturnType<typeof serializeBooking>;

async function withSlotCounts(bookings: Booking[], now: Date) {
  return Promise.all(
    bookings.map(async (b) =>
      serializeBooking(b, { otherRequestsForSlot: await prisma.booking.count({ where: overlappingPendingWhere(b) }) }, now),
    ),
  );
}

export async function getOverview(creatorId: string, requesterType: RequesterType, now = new Date()) {
  await refreshBookings(creatorId, now);

  const [pending, upcoming, settings] = await Promise.all([
    prisma.booking.findMany({
      where: { creatorId, requesterType, status: 'PENDING' },
      orderBy: { expiresAt: 'asc' },
    }),
    prisma.booking.findMany({
      where: { creatorId, requesterType, status: 'ACCEPTED', endAt: { gt: now } },
      orderBy: { startAt: 'asc' },
    }),
    prisma.availabilitySettings.findUnique({ where: { userId: creatorId } }),
  ]);

  const weekAgo = dayjs(now).subtract(7, 'day').toDate();
  const inAWeek = dayjs(now).add(7, 'day').toDate();
  const monthStart = dayjs(now).tz(settings?.timezone ?? 'Asia/Kolkata').startOf('month').toDate();
  // A "booking" in the stats is a call the creator accepted (upcoming or already held), for this tab.
  const booked: Prisma.BookingWhereInput = { creatorId, requesterType, status: { in: ['ACCEPTED', 'COMPLETED'] } };
  const count = (where: Prisma.BookingWhereInput) => prisma.booking.count({ where: { ...booked, ...where } });

  const [videoCalls, voiceCalls, totalBookings, videoLastWeek, voiceLastWeek, totalLastWeek, earned] = await Promise.all([
    count({ callType: 'VIDEO' }),
    count({ callType: 'VOICE' }),
    count({}),
    count({ callType: 'VIDEO', createdAt: { gte: weekAgo } }),
    count({ callType: 'VOICE', createdAt: { gte: weekAgo } }),
    count({ createdAt: { gte: weekAgo } }),
    // Money is only earned once a call has happened.
    prisma.booking.aggregate({
      _sum: { amount: true },
      where: { creatorId, requesterType, status: 'COMPLETED', startAt: { gte: monthStart, lte: now } },
    }),
  ]);

  return {
    needsResponse: await withSlotCounts(pending, now),
    upcoming: upcoming.map((b) => serializeBooking(b, {}, now)),
    nextCall: upcoming[0] ? serializeBooking(upcoming[0], {}, now) : null,
    stats: {
      videoCalls: { total: videoCalls, lastWeek: videoLastWeek },
      voiceCalls: { total: voiceCalls, lastWeek: voiceLastWeek },
      totalBookings: { total: totalBookings, lastWeek: totalLastWeek },
      toRespond: pending.length,
      upcomingThisWeek: upcoming.filter((b) => b.startAt < inAWeek).length,
      earnedThisMonth: earned._sum.amount ?? 0,
      monthLabel: dayjs(now).tz(settings?.timezone ?? 'Asia/Kolkata').format('MMM'),
    },
    setupComplete: Boolean(settings?.setupAt),
    timezone: settings?.timezone ?? 'Asia/Kolkata',
    serverTime: now.toISOString(),
  };
}

async function loadOwned(db: Tx, creatorId: string, id: string) {
  const booking = await db.booking.findUnique({ where: { id } });
  if (!booking || booking.creatorId !== creatorId) throw notFound('Booking not found.');
  return booking;
}

export async function getBooking(creatorId: string, id: string, now = new Date()) {
  await refreshBookings(creatorId, now);
  const booking = await loadOwned(prisma, creatorId, id);
  const otherRequestsForSlot = booking.status === 'PENDING' ? await prisma.booking.count({ where: overlappingPendingWhere(booking) }) : 0;
  return serializeBooking(booking, { otherRequestsForSlot }, now);
}

/**
 * Accepts a request. In one serializable transaction it checks the slot is still free
 * (including the creator's buffer), accepts, and auto-declines and refunds any other
 * pending request for the same time — "the first one you accept gets the slot".
 */
export async function acceptBooking(creatorId: string, id: string, now = new Date()) {
  await refreshBookings(creatorId, now);
  return prisma.$transaction(
    async (tx) => {
      // One accept at a time per creator: take a row lock on the creator first, so two accepts
      // for the same slot queue up instead of deadlocking on each other's bookings.
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${creatorId} FOR UPDATE`;
      const booking = await loadOwned(tx, creatorId, id);
      if (booking.status === 'EXPIRED' || booking.expiresAt <= now) {
        throw conflict('REQUEST_EXPIRED', 'This request has expired and the fan was refunded.');
      }
      if (booking.status !== 'PENDING') throw conflict('NOT_PENDING', 'This request has already been handled.');

      const settings = await tx.availabilitySettings.findUnique({ where: { userId: creatorId } });
      const pad = (settings?.bufferMinutes ?? 0) * 60_000;
      const clash = await tx.booking.findFirst({
        where: {
          creatorId,
          status: 'ACCEPTED',
          startAt: { lt: new Date(booking.endAt.getTime() + pad) },
          endAt: { gt: new Date(booking.startAt.getTime() - pad) },
        },
      });
      if (clash) {
        throw conflict('SLOT_TAKEN', `You already have a call with ${clash.requesterName} at this time.`);
      }

      const accepted = await tx.booking.update({
        where: { id },
        data: { status: 'ACCEPTED', decidedAt: now },
      });
      const auto = await tx.booking.updateMany({
        where: overlappingPendingWhere(booking),
        data: {
          status: 'DECLINED',
          declineReason: 'FULLY_BOOKED',
          decidedAt: now,
          paymentStatus: 'REFUNDED',
          refundedAt: now,
        },
      });
      return { booking: serializeBooking(accepted, {}, now), autoDeclined: auto.count };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}

export interface DeclineInput {
  reason: DeclineReason;
  message?: string;
  sendBookingLink: boolean;
}

/** Declines a request. The refund is held for a short undo window, then finalised. */
export async function declineBooking(creatorId: string, id: string, input: DeclineInput, now = new Date()) {
  await refreshBookings(creatorId, now);
  return prisma.$transaction(async (tx) => {
    const booking = await loadOwned(tx, creatorId, id);
    if (booking.status === 'EXPIRED' || booking.expiresAt <= now) {
      throw conflict('REQUEST_EXPIRED', 'This request has expired and the fan was refunded.');
    }
    if (booking.status !== 'PENDING') throw conflict('NOT_PENDING', 'This request has already been handled.');
    const updated = await tx.booking.update({
      where: { id },
      data: {
        status: 'DECLINED',
        decidedAt: now,
        declineReason: input.reason,
        declineMessage: input.message?.trim() || null,
        sendBookingLink: input.sendBookingLink,
        paymentStatus: 'REFUND_PENDING',
        refundDueAt: new Date(now.getTime() + UNDO_WINDOW_SECONDS * 1000),
      },
    });
    return serializeBooking(updated, {}, now);
  });
}

export async function undoDecline(creatorId: string, id: string, now = new Date()) {
  await refreshBookings(creatorId, now);
  return prisma.$transaction(async (tx) => {
    const booking = await loadOwned(tx, creatorId, id);
    const undoable =
      booking.status === 'DECLINED' &&
      booking.paymentStatus === 'REFUND_PENDING' &&
      booking.refundDueAt !== null &&
      booking.refundDueAt > now;
    if (!undoable) throw conflict('UNDO_EXPIRED', 'It is too late to undo this. The fan has been refunded.');
    if (booking.expiresAt <= now) throw conflict('REQUEST_EXPIRED', 'This request has expired.');
    const updated = await tx.booking.update({
      where: { id },
      data: {
        status: 'PENDING',
        decidedAt: null,
        declineReason: null,
        declineMessage: null,
        sendBookingLink: false,
        paymentStatus: 'PAID',
        refundDueAt: null,
      },
    });
    return serializeBooking(updated, {}, now);
  });
}

/** Cancels an accepted call that has not ended yet, refunding the requester in full. */
export async function cancelBooking(creatorId: string, id: string, now = new Date()) {
  await refreshBookings(creatorId, now);
  return prisma.$transaction(async (tx) => {
    const booking = await loadOwned(tx, creatorId, id);
    if (booking.status !== 'ACCEPTED') throw conflict('NOT_CANCELLABLE', 'Only upcoming calls can be cancelled.');
    const updated = await tx.booking.update({
      where: { id },
      data: { status: 'CANCELLED', decidedAt: now, paymentStatus: 'REFUNDED', refundedAt: now },
    });
    return serializeBooking(updated, {}, now);
  });
}

export async function joinBooking(creatorId: string, id: string, now = new Date()) {
  await refreshBookings(creatorId, now);
  const booking = await loadOwned(prisma, creatorId, id);
  if (booking.status !== 'ACCEPTED') throw conflict('NOT_JOINABLE', 'This call is not scheduled.');
  const phase = callPhase(booking.startAt, booking.endAt, now);
  if (phase === 'SCHEDULED') {
    throw conflict('TOO_EARLY', `You can join ${JOIN_EARLY_MINUTES} minutes before the call.`);
  }
  return { booking: serializeBooking(booking, {}, now), roomPath: `/call/${booking.id}` };
}

/**
 * The call the "any page" notification should show: the earliest accepted call whose
 * join window is open (10 min before) or that is live now.
 */
export async function nextCallNotification(creatorId: string, now = new Date()) {
  await refreshBookings(creatorId, now);
  const booking = await prisma.booking.findFirst({
    where: {
      creatorId,
      status: 'ACCEPTED',
      startAt: { lte: new Date(now.getTime() + JOIN_EARLY_MINUTES * 60_000) },
      endAt: { gt: now },
    },
    orderBy: { startAt: 'asc' },
  });
  return booking ? serializeBooking(booking, {}, now) : null;
}
