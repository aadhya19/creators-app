import { PrismaClient } from '@prisma/client';

// A hosted database can be far away (e.g. Supabase in Frankfurt, used from India), so each query
// is a network round trip. Give interactive transactions room instead of Prisma's 5s default.
export const prisma = new PrismaClient({
  transactionOptions: { maxWait: 10_000, timeout: 20_000 },
});
