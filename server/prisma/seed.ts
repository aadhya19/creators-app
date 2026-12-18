/**
 * Seeds a demo creator whose Bookings page matches the Figma screens.
 * Times are relative to "now", so re-run `npm run db:seed` to reset the demo.
 *
 * Login: aanya@example.com / Creator@123
 */
import { PrismaClient, type CallType, type RequesterType, type BookingStatus } from '@prisma/client';
import { hashPassword } from '../src/lib/auth';
import { addDays, localDate, zonedInstant } from '../src/lib/time';
import { requestExpiry } from '../src/services/slots';

const prisma = new PrismaClient();
const TZ = 'Asia/Kolkata';
const HOUR = 3_600_000;

async function main() {
  const now = new Date();
  const today = localDate(now, TZ);
  const at = (dayOffset: number, hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    return zonedInstant(addDays(today, dayOffset), h * 60 + m, TZ);
  };

  await prisma.user.deleteMany({ where: { email: 'aanya@example.com' } });

  const user = await prisma.user.create({
    data: {
      email: 'aanya@example.com',
      passwordHash: await hashPassword('Creator@123'),
      firstName: 'Aanya',
      lastName: 'Kapoor',
      username: 'aanya',
      profileCompletedAt: now,
      website: { create: { themeColor: '#5B3DF5', font: 'sans', publishedAt: now } },
      availability: {
        create: { timezone: TZ, bufferMinutes: 15, minNoticeHours: 24, bookAheadDays: 30, setupAt: now },
      },
      pricing: {
        create: [
          { callType: 'VIDEO', durationMinutes: 30, priceAmount: 150_000 },
          { callType: 'VOICE', durationMinutes: 15, priceAmount: 80_000 },
        ],
      },
    },
  });

  // Weekly hours from the Availability screen (weekday: 0 = Sunday).
  const hours: [number, string, string][] = [
    [1, '10:00', '13:00'], [1, '15:00', '18:00'],
    [2, '10:00', '13:00'], [2, '14:00', '18:00'],
    [3, '10:00', '18:00'],
    [4, '11:00', '13:00'], [4, '14:00', '18:00'],
    [5, '11:00', '16:00'],
    [6, '11:00', '14:00'],
  ];
  const min = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
  await prisma.weeklyHour.createMany({
    data: hours.map(([weekday, s, e]) => ({ userId: user.id, weekday, startMinute: min(s), endMinute: min(e) })),
  });

  await prisma.unavailableDay.create({
    data: { userId: user.id, startDate: new Date(addDays(today, 12)), endDate: new Date(addDays(today, 15)), note: 'Travelling' },
  });

  type Seed = {
    name: string;
    handle?: string;
    email: string;
    type?: RequesterType;
    callType: CallType;
    startAt: Date;
    status: BookingStatus;
    first?: boolean;
    message?: string;
    createdHoursAgo?: number;
  };
  const price = (t: CallType) => (t === 'VIDEO' ? 150_000 : 80_000);
  const minutes = (t: CallType) => (t === 'VIDEO' ? 30 : 15);

  const seeds: Seed[] = [
    // Needs your response
    {
      name: 'Priya Sharma', handle: '@priya.wellness', email: 'priya@example.com', callType: 'VIDEO',
      startAt: at(2, '16:00'), status: 'PENDING', first: true, createdHoursAgo: 26,
      message: 'Excited to chat about my wellness routine — first time booking! I’d love tips on building a morning habit.',
    },
    {
      name: 'Sneha Iyer', handle: '@sneha.reads', email: 'sneha@example.com', callType: 'VIDEO',
      startAt: at(2, '16:00'), status: 'PENDING', first: true, createdHoursAgo: 3,
      message: 'Would love your book recommendations for the year!',
    },
    {
      name: 'Rohan Mehta', handle: '@rohan.lifts', email: 'rohan@example.com', callType: 'VOICE',
      startAt: at(3, '11:00'), status: 'PENDING', createdHoursAgo: 8,
      message: 'Quick fitness Q&A, following up on your last reel.',
    },
    // Upcoming — Kabir starts in 12 minutes so the join notification can be demoed right away.
    {
      name: 'Kabir Singh', handle: '@kabir.codes', email: 'kabir@example.com', callType: 'VIDEO',
      startAt: new Date(Math.ceil((now.getTime() + 12 * 60_000) / 60_000) * 60_000), status: 'ACCEPTED', createdHoursAgo: 50,
    },
    { name: 'Ananya Rao', handle: '@ananya.rao', email: 'ananya@example.com', callType: 'VOICE', startAt: at(2, '18:00'), status: 'ACCEPTED', createdHoursAgo: 30 },
    { name: 'Meera Iyer', handle: '@meera.iyer', email: 'meera@example.com', callType: 'VIDEO', startAt: at(5, '12:00'), status: 'ACCEPTED', createdHoursAgo: 20 },
    // Brands tab
    {
      name: 'Glow Labs', handle: '@glowlabs', email: 'partnerships@glowlabs.example', type: 'BRAND', callType: 'VIDEO',
      startAt: at(4, '15:00'), status: 'PENDING', createdHoursAgo: 5,
      message: 'We’d like to discuss a 3-reel skincare collab for our winter launch.',
    },
    // History for the stats cards
    ...Array.from({ length: 6 }, (_, i): Seed => ({
      name: ['Isha Nair', 'Dev Patel', 'Tara Bose', 'Arjun Das', 'Zoya Khan', 'Neel Shah'][i],
      email: `past${i}@example.com`,
      callType: i % 2 ? 'VOICE' : 'VIDEO',
      startAt: at(-(i * 3 + 2), '12:00'),
      status: 'COMPLETED',
      createdHoursAgo: (i * 3 + 4) * 24,
    })),
  ];

  for (const s of seeds) {
    const createdAt = new Date(now.getTime() - (s.createdHoursAgo ?? 1) * HOUR);
    const duration = minutes(s.callType);
    await prisma.booking.create({
      data: {
        creatorId: user.id,
        requesterType: s.type ?? 'FAN',
        requesterName: s.name,
        requesterHandle: s.handle ?? null,
        requesterEmail: s.email,
        callType: s.callType,
        durationMinutes: duration,
        startAt: s.startAt,
        endAt: new Date(s.startAt.getTime() + duration * 60_000),
        amount: price(s.callType),
        message: s.message ?? null,
        isFirstBooking: s.first ?? false,
        status: s.status,
        decidedAt: s.status === 'PENDING' ? null : createdAt,
        createdAt,
        // Keep pending demo requests alive: never let them expire before a reviewer opens the app.
        expiresAt: s.status === 'PENDING' ? new Date(Math.max(requestExpiry(createdAt, s.startAt).getTime(), now.getTime() + 20 * HOUR)) : requestExpiry(createdAt, s.startAt),
      },
    });
  }

  console.log('Seeded demo creator → aanya@example.com / Creator@123');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
