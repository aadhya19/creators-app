import { Router } from 'express';
import { prisma } from '../db';
import { notFound } from '../lib/errors';
import { handler } from '../middleware/http';

export const avatarsRouter = Router();

// Profile photos are public (they appear on the creator's booking page).
avatarsRouter.get(
  '/:userId',
  handler(async (req, res) => {
    const avatar = await prisma.avatar.findUnique({ where: { userId: req.params.userId } });
    if (!avatar) throw notFound('No photo for this user.');
    res.set({
      'Content-Type': avatar.mimeType,
      // URLs carry ?v=<updatedAt>, so a new upload gets a new URL.
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    });
    res.send(Buffer.from(avatar.data));
  }),
);
