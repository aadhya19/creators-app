import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { prisma } from '../db';
import { env, isProd } from '../env';
import { badRequest, conflict, HttpError, tooMany, unauthorized } from '../lib/errors';
import {
  clearSessionCookie,
  hashPassword,
  passwordProblem,
  publicUser,
  randomOtp,
  randomToken,
  setSessionCookie,
  sha256,
  verifyPassword,
} from '../lib/auth';
import { handler, parseBody, requireAuth } from '../middleware/http';

export const authRouter = Router();

// Brute-force protection on credential endpoints (relaxed in tests).
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.NODE_ENV === 'test' ? 10_000 : 50,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: { code: 'TOO_MANY_REQUESTS', message: 'Too many attempts. Please wait a few minutes.' } },
});

const OTP_TTL_MINUTES = 10;
const OTP_RESEND_SECONDS = 30;
const OTP_MAX_ATTEMPTS = 5;
const RESET_TTL_MINUTES = 60;

const emailSchema = z.string().trim().toLowerCase().email('Please enter a valid email address.');
// E.164-style: optional +, 8–15 digits. Spaces are stripped before validating.
const phoneSchema = z
  .string()
  .transform((v) => v.replace(/[\s()-]/g, ''))
  .refine((v) => /^\+?\d{8,15}$/.test(v), 'Please enter a valid mobile number.');

function checkPassword(password: string) {
  const problem = passwordProblem(password);
  if (problem) throw badRequest('WEAK_PASSWORD', problem);
}

/** In development the "SMS" and "email" are printed to the server log and echoed for the demo UI. */
const devEcho = <T extends object>(payload: T) => (isProd ? {} : payload);

// Step 1 of email sign-in: decides whether the next screen is "Enter your password" or "Create a password".
authRouter.post(
  '/email/check',
  limiter,
  handler(async (req, res) => {
    const { email } = parseBody(z.object({ email: emailSchema }), req);
    const user = await prisma.user.findUnique({ where: { email } });
    res.json({ exists: Boolean(user?.passwordHash) });
  }),
);

authRouter.post(
  '/email/register',
  limiter,
  handler(async (req, res) => {
    const { email, password } = parseBody(z.object({ email: emailSchema, password: z.string() }), req);
    checkPassword(password);
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) throw conflict('EMAIL_TAKEN', 'An account with this email already exists. Log in instead.');
    const user = await prisma.user.create({ data: { email, passwordHash: await hashPassword(password) } });
    setSessionCookie(res, user.id);
    res.status(201).json({ user: publicUser(user) });
  }),
);

authRouter.post(
  '/email/login',
  limiter,
  handler(async (req, res) => {
    const { email, password } = parseBody(z.object({ email: emailSchema, password: z.string().min(1) }), req);
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user?.passwordHash || !(await verifyPassword(password, user.passwordHash))) {
      throw new HttpError(401, 'INVALID_CREDENTIALS', 'Incorrect password. Try again or reset it.');
    }
    setSessionCookie(res, user.id);
    res.json({ user: publicUser(user) });
  }),
);

authRouter.post(
  '/phone/send-code',
  limiter,
  handler(async (req, res) => {
    const { phone } = parseBody(z.object({ phone: phoneSchema }), req);
    const last = await prisma.otpCode.findFirst({ where: { phone }, orderBy: { createdAt: 'desc' } });
    if (last && Date.now() - last.createdAt.getTime() < OTP_RESEND_SECONDS * 1000) {
      throw tooMany(`Please wait ${OTP_RESEND_SECONDS} seconds before requesting another code.`);
    }
    const code = randomOtp();
    await prisma.otpCode.create({
      data: { phone, codeHash: sha256(code), expiresAt: new Date(Date.now() + OTP_TTL_MINUTES * 60_000) },
    });
    // An SMS provider (Twilio, MSG91…) would send the code here.
    if (!isProd) console.log(`[dev sms] Verification code for ${phone}: ${code}`);
    res.json({ sent: true, resendAfterSeconds: OTP_RESEND_SECONDS, ...devEcho({ devCode: code }) });
  }),
);

authRouter.post(
  '/phone/verify',
  limiter,
  handler(async (req, res) => {
    const { phone, code } = parseBody(
      z.object({ phone: phoneSchema, code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code.') }),
      req,
    );
    const otp = await prisma.otpCode.findFirst({
      where: { phone, consumedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    if (!otp || otp.attempts >= OTP_MAX_ATTEMPTS) {
      throw badRequest('CODE_EXPIRED', 'This code has expired. Request a new one.');
    }
    if (otp.codeHash !== sha256(code)) {
      await prisma.otpCode.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } });
      throw badRequest('INCORRECT_CODE', "That code didn't match. Try again.");
    }
    await prisma.otpCode.update({ where: { id: otp.id }, data: { consumedAt: new Date() } });

    let user = await prisma.user.findUnique({ where: { phone } });
    const isNew = !user;
    if (!user) user = await prisma.user.create({ data: { phone } });
    setSessionCookie(res, user.id);
    res.json({ user: publicUser(user), isNew });
  }),
);

authRouter.post(
  '/password/forgot',
  limiter,
  handler(async (req, res) => {
    const { email } = parseBody(z.object({ email: emailSchema }), req);
    const user = await prisma.user.findUnique({ where: { email } });
    let devResetUrl: string | undefined;
    if (user) {
      const token = randomToken();
      await prisma.passwordResetToken.create({
        data: { userId: user.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + RESET_TTL_MINUTES * 60_000) },
      });
      devResetUrl = `${env.CLIENT_ORIGIN}/reset-password?token=${token}`;
      // An email provider (Postmark, SES…) would send this link.
      if (!isProd) console.log(`[dev email] Password reset link for ${email}: ${devResetUrl}`);
    }
    // Same response whether or not the account exists.
    res.json({ sent: true, ...devEcho({ devResetUrl }) });
  }),
);

authRouter.post(
  '/password/reset',
  limiter,
  handler(async (req, res) => {
    const { token, password } = parseBody(z.object({ token: z.string().min(10), password: z.string() }), req);
    checkPassword(password);
    const row = await prisma.passwordResetToken.findUnique({ where: { tokenHash: sha256(token) } });
    if (!row || row.usedAt || row.expiresAt < new Date()) {
      throw badRequest('RESET_LINK_INVALID', 'This reset link has expired. Request a new one.');
    }
    const [user] = await prisma.$transaction([
      prisma.user.update({ where: { id: row.userId }, data: { passwordHash: await hashPassword(password) } }),
      prisma.passwordResetToken.update({ where: { id: row.id }, data: { usedAt: new Date() } }),
    ]);
    setSessionCookie(res, user.id);
    res.json({ user: publicUser(user) });
  }),
);

authRouter.get(
  '/me',
  requireAuth,
  handler(async (req, res) => {
    const user = await prisma.user.findUnique({ where: { id: req.userId } });
    if (!user) throw unauthorized();
    res.json({ user: publicUser(user) });
  }),
);

authRouter.post('/logout', (_req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});
