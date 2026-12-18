import { Router } from 'express';
import { z } from 'zod';
import { handler, parseBody, parseQuery, requireAuth } from '../middleware/http';
import { DATE_RE, TIME_RE } from '../lib/time';
import {
  addUnavailableDays,
  findConflicts,
  getAvailability,
  removeUnavailableDays,
  saveAvailability,
  savePricing,
} from '../services/availability';

export const availabilityRouter = Router();
availabilityRouter.use(requireAuth);

const time = z.string().refine((v) => TIME_RE.test(v) || v === '24:00', 'Use HH:MM times.');
const date = z.string().regex(DATE_RE, 'Use YYYY-MM-DD dates.');

const saveSchema = z.object({
  timezone: z.string().refine((tz) => {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  }, 'Pick a valid timezone.'),
  bufferMinutes: z.number().int().refine((v) => [0, 5, 10, 15, 30, 60].includes(v), 'Pick a break from the list.'),
  minNoticeHours: z.number().int().refine((v) => [1, 2, 4, 12, 24, 48].includes(v), 'Pick a notice period from the list.'),
  bookAheadDays: z.number().int().refine((v) => [7, 14, 30, 60, 90].includes(v), 'Pick a booking window from the list.'),
  barterEnabled: z.boolean().default(false),
  weeklyHours: z
    .array(
      z.object({
        weekday: z.number().int().min(0).max(6),
        enabled: z.boolean(),
        ranges: z.array(z.object({ start: time, end: time })).max(6),
      }),
    )
    .length(7, 'Send all seven days.'),
});

availabilityRouter.get(
  '/',
  handler(async (req, res) => {
    res.json(await getAvailability(req.userId!));
  }),
);

availabilityRouter.put(
  '/',
  handler(async (req, res) => {
    res.json(await saveAvailability(req.userId!, parseBody(saveSchema, req)));
  }),
);

availabilityRouter.get(
  '/conflicts',
  handler(async (req, res) => {
    const { startDate, endDate } = parseQuery(z.object({ startDate: date, endDate: date }), req);
    res.json({ conflicts: await findConflicts(req.userId!, startDate, endDate) });
  }),
);

availabilityRouter.post(
  '/unavailable-days',
  handler(async (req, res) => {
    const input = parseBody(
      z.object({ startDate: date, endDate: date, note: z.string().max(80).optional() }),
      req,
    );
    res.status(201).json(await addUnavailableDays(req.userId!, input));
  }),
);

availabilityRouter.delete(
  '/unavailable-days/:id',
  handler(async (req, res) => {
    await removeUnavailableDays(req.userId!, req.params.id);
    res.status(204).end();
  }),
);

availabilityRouter.put(
  '/pricing',
  handler(async (req, res) => {
    const { options } = parseBody(
      z.object({
        options: z
          .array(
            z.object({
              callType: z.enum(['VIDEO', 'VOICE']),
              durationMinutes: z.number().int().refine((v) => [15, 30, 45, 60].includes(v), 'Pick a duration from the list.'),
              priceAmount: z.number().int().min(0).max(10_000_000),
              active: z.boolean(),
            }),
          )
          .min(1),
      }),
      req,
    );
    res.json(await savePricing(req.userId!, options));
  }),
);
