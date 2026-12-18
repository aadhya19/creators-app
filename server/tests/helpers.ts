import request from 'supertest';
import type { CallType } from '@prisma/client';
import { createApp } from '../src/create-app';
import { prisma } from '../src/db';
import { hashPassword } from '../src/lib/auth';
import { requestExpiry } from '../src/services/slots';

export const app = createApp();
export { prisma };

export async function resetDb() {
  await prisma.$executeRawUnsafe(
    'TRUNCATE "Booking","PricingOption","UnavailableDay","WeeklyHour","AvailabilitySettings","Website","PasswordResetToken","OtpCode","User" CASCADE',
  );
}

let counter = 0;

/** A creator with a completed profile, Mon–Sat 10:00–18:00 hours, no notice period, and a logged-in agent. */
export async function creatorWithAgent(opts: { bufferMinutes?: number; minNoticeHours?: number } = {}) {
  counter += 1;
  const email = `creator${counter}@test.dev`;
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: await hashPassword('Secret@123'),
      firstName: 'Test',
      lastName: 'Creator',
      username: `creator${counter}`,
      profileCompletedAt: new Date(),
      website: { create: {} },
      availability: {
        create: {
          timezone: 'Asia/Kolkata',
          bufferMinutes: opts.bufferMinutes ?? 15,
          minNoticeHours: opts.minNoticeHours ?? 1,
          bookAheadDays: 30,
          setupAt: new Date(),
        },
      },
      pricing: {
        create: [
          { callType: 'VIDEO', durationMinutes: 30, priceAmount: 150_000 },
          { callType: 'VOICE', durationMinutes: 15, priceAmount: 80_000 },
        ],
      },
      weeklyHours: {
        create: [1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMinute: 600, endMinute: 1080 })),
      },
    },
  });
  const agent = request.agent(app);
  await agent.post('/api/auth/email/login').send({ email, password: 'Secret@123' }).expect(200);
  return { user, agent };
}

export async function makeBooking(
  creatorId: string,
  opts: { startAt: Date; status?: 'PENDING' | 'ACCEPTED'; name?: string; callType?: CallType; createdAt?: Date },
) {
  const callType = opts.callType ?? 'VIDEO';
  const minutes = callType === 'VIDEO' ? 30 : 15;
  const createdAt = opts.createdAt ?? new Date();
  return prisma.booking.create({
    data: {
      creatorId,
      requesterName: opts.name ?? 'Fan',
      requesterEmail: `${(opts.name ?? 'fan').toLowerCase().replace(/\s/g, '')}@fan.dev`,
      callType,
      durationMinutes: minutes,
      startAt: opts.startAt,
      endAt: new Date(opts.startAt.getTime() + minutes * 60_000),
      amount: 150_000,
      status: opts.status ?? 'PENDING',
      createdAt,
      expiresAt: requestExpiry(createdAt, opts.startAt),
    },
  });
}

export const inHours = (h: number) => new Date(Date.now() + h * 3_600_000);
