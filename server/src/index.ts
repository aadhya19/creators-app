import { env } from './env';
import { createApp } from './create-app';
import { prisma } from './db';

const app = createApp();

// On Vercel the platform calls the exported app for each request, so there is no port to open.
// Everywhere else (`npm run dev`, `npm start`) this file runs a normal long-lived server.
if (!process.env.VERCEL) {
  const server = app.listen(env.PORT, () => {
    console.log(`API listening on http://localhost:${env.PORT}`);
  });

  const shutdown = async () => {
    server.close();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

// Vercel's Express support loads this file and uses its default export.
export default app;
