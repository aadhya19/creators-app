import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { prisma } from '../db';
import { badRequest, conflict } from '../lib/errors';
import { publicUser } from '../lib/auth';
import { handler, parseBody, requireAuth } from '../middleware/http';
import { ensureCreatorDefaults } from '../services/availability';

const RESERVED = new Set(['admin', 'api', 'app', 'dashboard', 'login', 'signup', 'settings', 'support', 'help', 'call', 'avatars', 'reset-password', 'onboarding']);
const USERNAME_RE = /^[a-z0-9](?:[a-z0-9._]{1,28})[a-z0-9]$/;

export function usernameProblem(username: string): string | null {
  if (username.length < 3) return 'Username must be at least 3 characters.';
  if (username.length > 30) return 'Username must be at most 30 characters.';
  if (!USERNAME_RE.test(username)) return 'Use lowercase letters, numbers, dots and underscores.';
  if (RESERVED.has(username)) return 'This username is reserved.';
  return null;
}

async function isAvailable(username: string, exceptUserId?: string) {
  if (usernameProblem(username)) return false;
  const existing = await prisma.user.findUnique({ where: { username } });
  return !existing || existing.id === exceptUserId;
}

/** Up to three free alternatives, e.g. aanya.kapoor, aanya_k, itsaanya. */
async function suggestUsernames(base: string, firstName?: string, lastName?: string, exceptUserId?: string) {
  const clean = (s = '') => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const f = clean(firstName) || clean(base);
  const l = clean(lastName);
  const candidates = [
    l && `${f}.${l}`,
    l && `${f}_${l[0]}`,
    `its${f}`,
    `${f}.official`,
    `${f}${new Date().getFullYear() % 100}`,
    `${clean(base)}${crypto.randomInt(10, 99)}`,
  ].filter(Boolean) as string[];
  const out: string[] = [];
  for (const c of candidates) {
    if (out.length === 3) break;
    if (!out.includes(c) && (await isAvailable(c, exceptUserId))) out.push(c);
  }
  return out;
}

export const profileRouter = Router();
profileRouter.use(requireAuth);

profileRouter.get(
  '/username-availability',
  handler(async (req, res) => {
    const { username, firstName, lastName } = z
      .object({
        username: z.string().trim().toLowerCase(),
        firstName: z.string().optional(),
        lastName: z.string().optional(),
      })
      .parse(req.query);
    const problem = usernameProblem(username);
    const available = !problem && (await isAvailable(username, req.userId));
    res.json({
      username,
      available,
      problem,
      suggestions: available ? [] : await suggestUsernames(username, firstName, lastName, req.userId),
    });
  }),
);

const profileSchema = z.object({
  firstName: z.string().trim().min(1, 'Enter your first name.').max(50),
  lastName: z.string().trim().max(50).default(''),
  username: z.string().trim().toLowerCase(),
});

profileRouter.put(
  '/',
  handler(async (req, res) => {
    const input = parseBody(profileSchema, req);
    const problem = usernameProblem(input.username);
    if (problem) throw badRequest('INVALID_USERNAME', problem);
    if (!(await isAvailable(input.username, req.userId))) {
      throw conflict('USERNAME_TAKEN', 'This username is already taken.', {
        suggestions: await suggestUsernames(input.username, input.firstName, input.lastName, req.userId),
      });
    }
    const user = await prisma.$transaction(async (tx) => {
      const u = await tx.user.update({
        where: { id: req.userId },
        data: {
          firstName: input.firstName,
          lastName: input.lastName || null,
          username: input.username,
          profileCompletedAt: new Date(),
        },
      });
      await ensureCreatorDefaults(u.id, tx);
      return u;
    });
    res.json({ user: publicUser(user) });
  }),
);

const ALLOWED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

// Photos are kept in memory, then stored in the Avatar table (no disk needed, so it runs on Vercel).
// Vercel caps request bodies at 4.5 MB; the client uploads a 512x512 crop, far below that.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 4 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_TYPES.has(file.mimetype)) cb(null, true);
    else cb(badRequest('INVALID_FILE', 'That file type isn’t supported. Use a PNG, JPG or WebP image.'));
  },
});

// The client crops the photo to a square in the browser and uploads the result.
profileRouter.post(
  '/avatar',
  upload.single('avatar'),
  handler(async (req, res) => {
    if (!req.file) throw badRequest('NO_FILE', 'Choose a photo to upload.');
    const userId = req.userId!;
    const image = { mimeType: req.file.mimetype, data: new Uint8Array(req.file.buffer) };
    const user = await prisma.$transaction(async (tx) => {
      const saved = await tx.avatar.upsert({ where: { userId }, create: { userId, ...image }, update: image });
      // The version in the URL changes with every upload, so the photo can be cached for good.
      return tx.user.update({
        where: { id: userId },
        data: { avatarUrl: `/api/avatars/${userId}?v=${saved.updatedAt.getTime()}` },
      });
    });
    res.json({ user: publicUser(user) });
  }),
);

export const THEME_COLORS = ['#5B3DF5', '#111111', '#E8572A', '#D93F3F'] as const;
export const FONTS = ['sans', 'serif', 'dm-sans', 'mono'] as const;

profileRouter.get(
  '/website',
  handler(async (req, res) => {
    await ensureCreatorDefaults(req.userId!);
    const website = await prisma.website.findUniqueOrThrow({ where: { userId: req.userId } });
    res.json({ website: { themeColor: website.themeColor, font: website.font, published: Boolean(website.publishedAt) } });
  }),
);

profileRouter.put(
  '/website',
  handler(async (req, res) => {
    const input = parseBody(
      z.object({ themeColor: z.enum(THEME_COLORS), font: z.enum(FONTS), publish: z.boolean().default(false) }),
      req,
    );
    await ensureCreatorDefaults(req.userId!);
    const website = await prisma.website.update({
      where: { userId: req.userId },
      data: { themeColor: input.themeColor, font: input.font, ...(input.publish ? { publishedAt: new Date() } : {}) },
    });
    res.json({ website: { themeColor: website.themeColor, font: website.font, published: Boolean(website.publishedAt) } });
  }),
);
