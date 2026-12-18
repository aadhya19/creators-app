import { Router } from 'express';
import { z } from 'zod';
import { handler, parseBody, requireAuth } from '../middleware/http';
import {
  acceptBooking,
  cancelBooking,
  declineBooking,
  getBooking,
  getOverview,
  joinBooking,
  nextCallNotification,
  undoDecline,
} from '../services/bookings';

export const bookingsRouter = Router();
bookingsRouter.use(requireAuth);

bookingsRouter.get(
  '/',
  handler(async (req, res) => {
    const { type } = z.object({ type: z.enum(['FAN', 'BRAND']).default('FAN') }).parse(req.query);
    res.json(await getOverview(req.userId!, type));
  }),
);

// Polled by the client to show the "call coming up / call started" notification on any page.
bookingsRouter.get(
  '/notifications/next-call',
  handler(async (req, res) => {
    res.json({ booking: await nextCallNotification(req.userId!), serverTime: new Date().toISOString() });
  }),
);

bookingsRouter.get(
  '/:id',
  handler(async (req, res) => {
    res.json({ booking: await getBooking(req.userId!, req.params.id) });
  }),
);

bookingsRouter.post(
  '/:id/accept',
  handler(async (req, res) => {
    res.json(await acceptBooking(req.userId!, req.params.id));
  }),
);

const declineSchema = z.object({
  reason: z.enum(['NOT_AVAILABLE', 'NOT_OFFERED', 'FULLY_BOOKED', 'OTHER']),
  message: z.string().max(300, 'Keep your message under 300 characters.').optional(),
  sendBookingLink: z.boolean().default(true),
});

bookingsRouter.post(
  '/:id/decline',
  handler(async (req, res) => {
    const input = parseBody(declineSchema, req);
    res.json({ booking: await declineBooking(req.userId!, req.params.id, input) });
  }),
);

bookingsRouter.post(
  '/:id/undo-decline',
  handler(async (req, res) => {
    res.json({ booking: await undoDecline(req.userId!, req.params.id) });
  }),
);

bookingsRouter.post(
  '/:id/cancel',
  handler(async (req, res) => {
    res.json({ booking: await cancelBooking(req.userId!, req.params.id) });
  }),
);

bookingsRouter.post(
  '/:id/join',
  handler(async (req, res) => {
    res.json(await joinBooking(req.userId!, req.params.id));
  }),
);
