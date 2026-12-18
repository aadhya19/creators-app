// Copies .env.example to .env on first install so the app runs with zero manual setup.
// An existing .env is never overwritten.
import { copyFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const target = join(root, '.env');
// Hosted builds (Vercel, CI) get their settings from the platform, not from a dev .env.
if (!process.env.VERCEL && !process.env.CI && !existsSync(target)) {
  copyFileSync(join(root, '.env.example'), target);
  console.log('[setup] Created server/.env from .env.example');
}
