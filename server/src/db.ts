import { PrismaClient } from '@prisma/client';

/**
 * Supabase's transaction pooler (port 6543) can't keep Prisma's prepared statements between
 * queries, so Prisma must be told with `pgbouncer=true`. Without it the first query works and
 * later ones fail with "prepared statement ... does not exist". Add it if a 6543 URL lacks it.
 */
export function databaseUrl(raw = process.env.DATABASE_URL ?? ''): string {
  try {
    const url = new URL(raw);
    if (url.port === '6543' && !url.searchParams.has('pgbouncer')) url.searchParams.set('pgbouncer', 'true');
    return url.toString();
  } catch {
    return raw; // let Prisma report a malformed URL itself
  }
}

// A hosted database can be far away (e.g. Supabase in Frankfurt, used from India), so each query
// is a network round trip. Give interactive transactions room instead of Prisma's 5s default.
export const prisma = new PrismaClient({
  datasources: { db: { url: databaseUrl() } },
  transactionOptions: { maxWait: 10_000, timeout: 20_000 },
});
