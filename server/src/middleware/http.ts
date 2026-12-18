import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { ZodError, type ZodTypeAny, type z } from 'zod';
import { Prisma } from '@prisma/client';
import multer from 'multer';
import { HttpError, unauthorized } from '../lib/errors';
import { readSession, SESSION_COOKIE } from '../lib/auth';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

/** Express 4 does not forward rejected promises; this wrapper does. */
export const handler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res, next).catch(next);
  };

export const requireAuth: RequestHandler = (req, _res, next) => {
  const token = req.cookies?.[SESSION_COOKIE];
  const userId = token ? readSession(token) : null;
  if (!userId) return next(unauthorized());
  req.userId = userId;
  next();
};

/** Parse and validate a request body with a zod schema. */
export function parseBody<S extends ZodTypeAny>(schema: S, req: Request): z.infer<S> {
  return schema.parse(req.body ?? {});
}

export function parseQuery<S extends ZodTypeAny>(schema: S, req: Request): z.infer<S> {
  return schema.parse(req.query ?? {});
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
  }
  if (err instanceof ZodError) {
    const first = err.issues[0];
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: first?.message ?? 'Invalid request.',
        details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      },
    });
  }
  if (err instanceof multer.MulterError) {
    const message = err.code === 'LIMIT_FILE_SIZE' ? 'That file is too large. The limit is 5 MB.' : err.message;
    return res.status(400).json({ error: { code: 'UPLOAD_ERROR', message } });
  }
  // A transaction lost a race (e.g. two requests for one slot accepted at once): Prisma's P2034,
  // or Postgres serialization failure (40001) / deadlock (40P01) surfaced as an unknown error.
  if (
    (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2034') ||
    (err instanceof Prisma.PrismaClientUnknownRequestError && /\b(40001|40P01)\b/.test(err.message))
  ) {
    return res.status(409).json({ error: { code: 'SLOT_TAKEN', message: 'Another booking just took this time. Refresh and try again.' } });
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
    return res.status(409).json({ error: { code: 'ALREADY_EXISTS', message: 'That value is already in use.' } });
  }
  console.error(err);
  return res.status(500).json({ error: { code: 'INTERNAL', message: 'Something went wrong. Please try again.' } });
}
