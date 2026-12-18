import type { CallType, Prisma } from '@prisma/client';
import { prisma } from '../db';
import { badRequest, conflict, notFound } from '../lib/errors';
import { dateOnly, fromMinutes, localDate, toMinutes, zonedInstant, addDays } from '../lib/time';
import { serializeBooking } from './bookings';
import { weeklyHoursProblem, type Range } from './slots';

export const DEFAULT_PRICING: { callType: CallType; durationMinutes: number; priceAmount: number }[] = [
  { callType: 'VIDEO', durationMinutes: 30, priceAmount: 150_000 }, // ₹1,500
  { callType: 'VOICE', durationMinutes: 15, priceAmount: 80_000 }, // ₹800
];

/**
 * Creates the rows every creator needs (website look, booking rules, default prices). Idempotent:
 * each is one INSERT ... ON CONFLICT DO NOTHING, so existing rows are left alone. Three statements,
 * run together, keep this to about one round trip to the database.
 */
export async function ensureCreatorDefaults(userId: string, db: Prisma.TransactionClient | typeof prisma = prisma) {
  await Promise.all([
    db.website.createMany({ data: [{ userId }], skipDuplicates: true }),
    db.availabilitySettings.createMany({ data: [{ userId }], skipDuplicates: true }),
    db.pricingOption.createMany({ data: DEFAULT_PRICING.map((p) => ({ userId, ...p })), skipDuplicates: true }),
  ]);
}

const SUGGESTED_HOURS = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, startMinute: 600, endMinute: 1080 }));

export interface DayHours {
  weekday: number;
  enabled: boolean;
  ranges: { start: string; end: string }[];
}

export async function getAvailability(userId: string) {
  await ensureCreatorDefaults(userId);
  const [settings, weekly, unavailable, pricing] = await Promise.all([
    prisma.availabilitySettings.findUniqueOrThrow({ where: { userId } }),
    prisma.weeklyHour.findMany({ where: { userId }, orderBy: [{ weekday: 'asc' }, { startMinute: 'asc' }] }),
    prisma.unavailableDay.findMany({ where: { userId, endDate: { gte: new Date(localDateUtc(new Date())) } }, orderBy: { startDate: 'asc' } }),
    prisma.pricingOption.findMany({ where: { userId }, orderBy: { callType: 'asc' } }),
  ]);

  // Monday-first, matching the design.
  const order = [1, 2, 3, 4, 5, 6, 0];
  // Before first setup, suggest Mon–Fri 10:00–18:00 so setting up is one click.
  const source = !settings.setupAt && weekly.length === 0 ? SUGGESTED_HOURS : weekly;
  const weeklyHours: DayHours[] = order.map((weekday) => {
    const ranges = source
      .filter((w) => w.weekday === weekday)
      .map((w) => ({ start: fromMinutes(w.startMinute), end: fromMinutes(w.endMinute) }));
    return { weekday, enabled: ranges.length > 0, ranges };
  });

  return {
    settings: {
      timezone: settings.timezone,
      bufferMinutes: settings.bufferMinutes,
      minNoticeHours: settings.minNoticeHours,
      bookAheadDays: settings.bookAheadDays,
      barterEnabled: settings.barterEnabled,
      setupComplete: Boolean(settings.setupAt),
    },
    weeklyHours,
    unavailableDays: unavailable.map((u) => ({
      id: u.id,
      startDate: dateOnly(u.startDate),
      endDate: dateOnly(u.endDate),
      note: u.note,
    })),
    pricing: pricing.map((p) => ({
      callType: p.callType,
      durationMinutes: p.durationMinutes,
      priceAmount: p.priceAmount,
      active: p.active,
    })),
  };
}

function localDateUtc(d: Date) {
  return d.toISOString().slice(0, 10);
}

export interface SaveAvailabilityInput {
  timezone: string;
  bufferMinutes: number;
  minNoticeHours: number;
  bookAheadDays: number;
  barterEnabled: boolean;
  weeklyHours: DayHours[];
}

export async function saveAvailability(userId: string, input: SaveAvailabilityInput) {
  const ranges: Range[] = input.weeklyHours
    .filter((d) => d.enabled)
    .flatMap((d) =>
      d.ranges.map((r) => ({
        weekday: d.weekday,
        startMinute: toMinutes(r.start),
        endMinute: r.end === '24:00' ? 1440 : toMinutes(r.end),
      })),
    );
  const problem = weeklyHoursProblem(ranges);
  if (problem) throw badRequest('INVALID_HOURS', problem);
  if (!isValidTimezone(input.timezone)) throw badRequest('INVALID_TIMEZONE', 'Unknown timezone.');

  await prisma.$transaction(async (tx) => {
    await ensureCreatorDefaults(userId, tx);
    await tx.availabilitySettings.update({
      where: { userId },
      data: {
        timezone: input.timezone,
        bufferMinutes: input.bufferMinutes,
        minNoticeHours: input.minNoticeHours,
        bookAheadDays: input.bookAheadDays,
        barterEnabled: input.barterEnabled,
        setupAt: new Date(),
      },
    });
    await tx.weeklyHour.deleteMany({ where: { userId } });
    if (ranges.length) await tx.weeklyHour.createMany({ data: ranges.map((r) => ({ userId, ...r })) });
  });

  return getAvailability(userId);
}

function isValidTimezone(tz: string) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Accepted calls that fall on any day in [startDate, endDate] in the creator's timezone. */
export async function findConflicts(userId: string, startDate: string, endDate: string) {
  const settings = await prisma.availabilitySettings.findUnique({ where: { userId } });
  const tz = settings?.timezone ?? 'Asia/Kolkata';
  const from = zonedInstant(startDate, 0, tz);
  const to = zonedInstant(addDays(endDate, 1), 0, tz);
  const bookings = await prisma.booking.findMany({
    where: { creatorId: userId, status: 'ACCEPTED', startAt: { gte: from, lt: to } },
    orderBy: { startAt: 'asc' },
  });
  return bookings.map((b) => serializeBooking(b));
}

export async function addUnavailableDays(userId: string, input: { startDate: string; endDate: string; note?: string }) {
  if (input.endDate < input.startDate) throw badRequest('INVALID_RANGE', 'The end date must be on or after the start date.');
  const settings = await prisma.availabilitySettings.findUnique({ where: { userId } });
  const today = localDate(new Date(), settings?.timezone ?? 'Asia/Kolkata');
  if (input.startDate < today) throw badRequest('IN_THE_PAST', 'Pick days from today onwards.');

  const overlap = await prisma.unavailableDay.findFirst({
    where: {
      userId,
      startDate: { lte: new Date(input.endDate) },
      endDate: { gte: new Date(input.startDate) },
    },
  });
  if (overlap) {
    throw conflict(
      'ALREADY_UNAVAILABLE',
      `Some of these days are already unavailable (${overlap.note ?? 'blocked'}).`,
    );
  }

  const created = await prisma.unavailableDay.create({
    data: {
      userId,
      startDate: new Date(input.startDate),
      endDate: new Date(input.endDate),
      note: input.note?.trim() || null,
    },
  });
  return {
    unavailableDay: { id: created.id, startDate: input.startDate, endDate: input.endDate, note: created.note },
    // Booked calls on these days stay booked; the creator decides whether to cancel them.
    conflicts: await findConflicts(userId, input.startDate, input.endDate),
  };
}

export async function removeUnavailableDays(userId: string, id: string) {
  const row = await prisma.unavailableDay.findUnique({ where: { id } });
  if (!row || row.userId !== userId) throw notFound('Those unavailable days were not found.');
  await prisma.unavailableDay.delete({ where: { id } });
}

export async function savePricing(
  userId: string,
  options: { callType: CallType; durationMinutes: number; priceAmount: number; active: boolean }[],
) {
  await prisma.$transaction(
    options.map((o) =>
      prisma.pricingOption.upsert({
        where: { userId_callType: { userId, callType: o.callType } },
        update: { durationMinutes: o.durationMinutes, priceAmount: o.priceAmount, active: o.active },
        create: { userId, ...o },
      }),
    ),
  );
  return getAvailability(userId);
}
