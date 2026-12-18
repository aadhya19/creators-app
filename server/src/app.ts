import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import { env, isProd } from './env';
import { errorHandler } from './middleware/http';
import { notFound } from './lib/errors';
import { authRouter } from './routes/auth';
import { profileRouter } from './routes/profile';
import { avatarsRouter } from './routes/avatars';
import { bookingsRouter } from './routes/bookings';
import { availabilityRouter } from './routes/availability';
import { publicRouter } from './routes/public';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(
    helmet({
      // The SPA loads Google Fonts; everything else is same-origin.
      contentSecurityPolicy: isProd
        ? {
            directives: {
              defaultSrc: ["'self'"],
              styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
              fontSrc: ["'self'", 'https://fonts.gstatic.com'],
              imgSrc: ["'self'", 'data:', 'blob:'],
            },
          }
        : false,
      crossOriginResourcePolicy: { policy: 'same-origin' },
    }),
  );
  app.use(cors({ origin: env.CLIENT_ORIGIN, credentials: true }));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use('/api/auth', authRouter);
  app.use('/api/profile', profileRouter);
  app.use('/api/bookings', bookingsRouter);
  app.use('/api/availability', availabilityRouter);
  app.use('/api/public', publicRouter);
  app.use('/api/avatars', avatarsRouter);
  app.use('/api', (_req, _res, next) => next(notFound('No such API route.')));

  // `npm start` (one Node server) also serves the built React app. On Vercel the React app is
  // served as static files instead and only /api reaches this server.
  const clientDist = path.join(__dirname, '..', '..', 'client', 'dist');
  if (isProd && fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('*', (_req, res) => res.sendFile(path.join(clientDist, 'index.html')));
  }

  app.use(errorHandler);
  return app;
}
