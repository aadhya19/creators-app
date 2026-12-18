# Creators.app

Creator onboarding and paid 1:1 call bookings, built from the Figma assignment.
**React + TypeScript** frontend, **Node + Express + TypeScript** backend and **PostgreSQL** (via Prisma) in one npm-workspaces repo.

```
creators-app/
├── client/          React 18 + Vite + React Router + TanStack Query
├── server/          Express API, Prisma schema, migrations, seed, tests
├── vercel.json      Vercel services: client (Vite) + server (Express) on one domain
├── docker-compose.yml   PostgreSQL 16 for local development
└── package.json     workspace scripts (setup, dev, test, build)
```

## Quick start

Requirements: **Node 20+** and **Docker** (for Postgres).

```bash
npm run setup   # install, start Postgres, apply migrations, seed demo data
npm run dev     # API on :4000, web app on http://localhost:5173
```

Log in with the seeded creator: **aanya@example.com / Creator@123**.

The seed sets times relative to *now*. It creates pending requests (two of them for the same slot), upcoming calls (one starts in about 12 minutes, so the join notification appears soon), past calls for the stats, and an unavailable-days range. Run `npm run db:seed` again at any time to reset the demo.

> **Dev mode:** there's no SMS or email provider, so the phone verification code and the password reset link appear in the UI (marked "Dev mode") and in the server log. Payments are simulated.

| Script | What it does |
| --- | --- |
| `npm run dev` | API (tsx watch) and Vite dev server together |
| `npm test` | Server (unit and integration, against a separate test DB) and client tests |
| `npm run typecheck` | `tsc --noEmit` for both workspaces |
| `npm run build` / `npm start` | Production build; `npm start` runs one Node server that also serves `client/dist` |
| `npm run db:seed` / `db:reset` | Re-seed the demo / drop and re-create the database |

Environment variables live in `server/.env`, copied from `server/.env.example` on install. Postgres runs on host port **5433**, so it doesn't clash with a local Postgres on 5432. To use Supabase instead of Docker, see [Hosting](#hosting-supabase--vercel).

## What's built

| Figma | Feature |
| --- | --- |
| 3a–3c | Email sign-in: checks whether the account exists, then shows "Enter your password" or "Create a password" with live rules and error states |
| 3a, 3e | Mobile sign-in with a 6-digit OTP: auto-advance and paste, 30s resend timer, attempt limit, expiry |
| 3b recovery | Forgot password → "Check your inbox" → one-time reset link (1h) → `/reset-password` |
| 3f + crop | Complete your profile: avatar upload with drag/zoom crop to 512×512, live username check, suggestions when taken |
| 3g | "Here's your website": live preview with 4 colours × 4 fonts; publish or skip |
| C0 | Bookings intro for creators who haven't set up yet |
| Bookings | Brands/Fans tabs, stats, *Needs your response* with expiry countdown and "N other requests for this time", Upcoming with date tiles, ⋯ menu, Next call card, booking link copy/preview |
| C23 | Request details side panel |
| C36, C32 | Decline with reason chips, 300-char message and "send my booking link"; a toast with **Undo** for 30s before the refund is final |
| C48–C51b | Join opens 10 min before the start; "Starts in 10 min" and "Live now" notifications with snooze/dismiss; call lobby |
| C49 | Cancel a call, or all upcoming calls (full refund) |
| C5, C25–C26b | Weekly hours editor: multiple ranges per day, 15-min time pickers, validation, "Copy Monday's hours to…" (days that already match are disabled) |
| C27 | Unavailable days: range calendar, blocks overlaps, warns about booked calls that fall on those days |
| C40–C42 | Saving state and toast; unsaved-changes prompts when leaving the page (router blocker and `beforeunload`) or switching to Pricing |
| Pricing | Per call type: on/off, length, price |
| Public page | `/:username`: the fan-facing page in the creator's theme and font. Pick a call, date and slot (computed from the rules), then request and "pay" |

Sidebar items outside the assignment (Messages, Analytics, …) show "Coming soon" pages.

## Database: why PostgreSQL

**Recommendation: PostgreSQL, with Prisma as the ORM.**

This domain is relational and correctness-sensitive, which plays to Postgres's strengths:

1. **The data is relational.** A creator has settings, weekly hours, unavailable days, pricing, a website and bookings. Every screen joins or aggregates across these. Foreign keys with `ON DELETE CASCADE` keep that consistent without application code.
2. **Accepting a request is a race.** Two requests can target the same slot, and the design says "the first one you accept gets the slot". `acceptBooking` runs in a **`SERIALIZABLE` transaction**: it re-checks for clashes (including the break between calls), accepts, and auto-declines and refunds the overlapping requests in one atomic step. Two concurrent accepts can't both win.
3. **Money and dates need exact types.** Amounts are stored as integer **paise** (no float rounding). Unavailable days use the SQL **`DATE`** type, because a day off is a calendar date, not an instant. Call times are `timestamptz` instants, rendered in the creator's IANA timezone.
4. **The queries are range and aggregate queries.** Examples: overlapping time ranges, "calls in this date range", "earned this month", counts per type. These are indexed SQL (`Booking(creatorId, status, startAt)`), not application-side loops.
5. **Room to grow.** If it's needed later: an exclusion constraint on `tstzrange` to enforce no-overlap in the database itself, `LISTEN/NOTIFY` or a job queue for reminders, and full-text search for messages.

**Alternatives considered:**
- **MongoDB** handles flexible documents well, but bookings, refunds and slot conflicts need multi-document transactions and joins; we'd rebuild relational guarantees by hand.
- **MySQL** would also work. Postgres wins on richer types (`DATE`, ranges, exclusion constraints) and stricter defaults.
- **SQLite** is great for a demo, but its single-writer model and weaker typing are wrong for a product with concurrent accepts.

**Where it runs:** Docker Postgres locally, **Supabase** (managed Postgres) when hosted. Supabase is plain Postgres, so the same schema, migrations and transactions work unchanged; the app uses Supabase's connection pooler because serverless functions open many short-lived connections.

**Why Prisma:** a typed schema as the source of truth, versioned SQL migrations (`server/prisma/migrations`), and generated types shared through the services. Prisma is pinned to v6 for a stable config.

### Schema

```
User ─┬─ Website (1:1)          theme colour, font, publishedAt
      ├─ AvailabilitySettings   timezone, break, notice, book-ahead, barter, setupAt
      ├─ WeeklyHour (1:n)       weekday 0–6, startMinute, endMinute
      ├─ UnavailableDay (1:n)   startDate/endDate (DATE), note
      ├─ PricingOption (1:n)    VIDEO|VOICE, minutes, priceAmount (paise), active   unique(userId, callType)
      ├─ Booking (1:n)          requester, callType, startAt/endAt, amount, status, paymentStatus,
      │                          expiresAt, decline reason/message, refundDueAt …   index(creatorId, status, startAt)
      ├─ Avatar (1:1)           mimeType, data (BYTEA): the cropped 512×512 profile photo
      ├─ OtpCode (1:n)          sha256(code), expiresAt, attempts
      └─ PasswordResetToken     sha256(token), expiresAt, usedAt
```

Booking `status`: `PENDING → ACCEPTED → COMPLETED`, or `PENDING → DECLINED | EXPIRED`, or `ACCEPTED → CANCELLED`.
`paymentStatus`: `PAID → REFUND_PENDING → REFUNDED`. `REFUND_PENDING` is the 30-second undo window after a decline.

## Business rules (server-enforced)

| Rule | Where |
| --- | --- |
| A request expires at **min(created + 48h, start − 2h)** and is refunded | `services/slots.ts › requestExpiry` |
| Join opens **10 min** before the start; phases SCHEDULED → JOIN_OPEN → LIVE → ENDED | `callPhase` (mirrored in the client) |
| Accepting declines and refunds other pending requests that overlap (with the break) | `services/bookings.ts › acceptBooking` |
| Decline → refund pending for 30s (Undo) → refunded | `declineBooking`, `undoDecline` |
| Slots: weekly hours in the creator's timezone, minus unavailable days, minus booked calls ± break, respecting notice and book-ahead, on 15-min steps | `computeSlots` |
| No slot starts sooner than **3 hours** ahead, whatever the notice setting: requests expire 2h before the call, and the creator always gets at least 1h to respond | `MIN_LEAD_MINUTES` |
| Public booking requests re-check the slot server-side, reject duplicates and mark first-time bookers | `routes/public.ts` |
| Time-based changes (expiry, refund finalisation, completion) happen lazily on read, so no cron is needed | `refreshBookings` |

## API

All JSON. Auth is an httpOnly, SameSite=Lax JWT cookie (`ca_session`, 7 days).
Errors look like `{ "error": { "code", "message", "details?" } }`.

| Method & path | Purpose |
| --- | --- |
| `POST /api/auth/email/check` | `{ exists }`, which decides between the password and create-password steps |
| `POST /api/auth/email/register` · `/email/login` | Email sign-up / log-in |
| `POST /api/auth/phone/send-code` · `/phone/verify` | OTP sign-in (rate-limited, hashed, 5 attempts) |
| `POST /api/auth/password/forgot` · `/password/reset` | Reset link flow (doesn't reveal whether an email exists) |
| `GET /api/auth/me` · `POST /api/auth/logout` | Session |
| `GET /api/profile/username-availability` | Live check and suggestions |
| `PUT /api/profile` · `POST /api/profile/avatar` | Complete profile · upload avatar (PNG/JPEG/WebP, 4 MB) |
| `GET /api/avatars/:userId` | Profile photo (public, cached; the URL changes on every upload) |
| `GET/PUT /api/profile/website` | Theme, font, publish |
| `GET /api/bookings?type=FAN\|BRAND` | Overview: requests, upcoming, next call, stats |
| `GET /api/bookings/:id` · `/notifications/next-call` | Details · next call for notifications |
| `POST /api/bookings/:id/accept · /decline · /undo-decline · /cancel · /join` | Booking actions |
| `GET/PUT /api/availability` | Hours and rules |
| `GET /api/availability/conflicts` | Booked calls in a date range |
| `POST/DELETE /api/availability/unavailable-days` | Unavailable days |
| `PUT /api/availability/pricing` | Prices |
| `GET /api/public/creators/:username` · `/slots` · `POST …/bookings` | Fan-facing page |

## Hosting: Supabase + Vercel

The repo deploys to Vercel as one project with two [services](https://vercel.com/docs/services), defined in `vercel.json`:

| Service | Folder | Framework | Public path |
| --- | --- | --- | --- |
| `client` | `client/` | Vite (static files; unknown paths fall back to `index.html` for React Router) | `/` (everything not under `/api`) |
| `server` | `server/` | Express (runs as a Vercel Function) | `/api/*`, received with the `/api` prefix intact |

Both share one domain, so the browser calls `/api/...` on its own origin and the login cookie works without CORS. Neither service calls the other directly, so no service bindings are needed.

**1. Database (Supabase)**
1. In the Supabase project, open **Connect → ORMs → Prisma** and copy the two connection strings:
   - `DATABASE_URL`: the pooled connection (port **6543**, ends in `?pgbouncer=true`), used by the app.
   - `DIRECT_URL`: the direct/session connection (port **5432**), used only for migrations.
2. Put both in `server/.env` (replacing the Docker values), with your database password in place of `[YOUR-PASSWORD]`. If the password contains symbols, URL-encode them (`@` → `%40`, `#` → `%23`, `/` → `%2F`), or reset it to letters and numbers only.
   - **For local development, set `DATABASE_URL` to the same 5432 address as `DIRECT_URL`** (add `?connection_limit=5`). From far away, the pooled 6543 connection costs several round trips per query (about 1 s each from India to Frankfurt, versus 0.2 s on 5432).
3. Create the tables and demo data:
   ```bash
   npm run db:deploy && npm run db:seed
   ```
   `npm run dev` now runs against Supabase (restart it after changing `.env`). Tests still use the local Docker database (`TEST_DATABASE_URL`), because they wipe tables between runs.

**2. App (Vercel)**
1. Import the repository in Vercel with the **root directory** set to the repo root. Vercel reads the services from `vercel.json` and builds each one from its folder.
2. Add these environment variables (Production and Preview):

   | Name | Value |
   | --- | --- |
   | `DATABASE_URL` | Supabase pooled connection: port **6543**, ending `?pgbouncer=true&connection_limit=5`. Not the 5432 address, whose session pool (15 clients) runs out once several functions start |
   | `DIRECT_URL` | Supabase direct connection (5432) |
   | `JWT_SECRET` | a long random string, e.g. `openssl rand -hex 32` |
   | `CLIENT_ORIGIN` | your Vercel URL, e.g. `https://creators-app.vercel.app` |
3. `vercel.json` runs the API in **Frankfurt (`fra1`)**, next to a Supabase project in `eu-central-1`. If your Supabase project is in another region, change `regions` to the nearest [Vercel region](https://vercel.com/docs/regions), or every query will cross continents.
4. Deploy. Migrations are run from your machine (step 1), not during the Vercel build, so a deploy can never change the database by surprise.

**What changes when hosted:** profile photos are stored in Postgres (the `Avatar` table) rather than on disk, because Vercel functions have no persistent disk. Time-based rules (expiry, refunds, completion) need no cron job, because they're applied when data is read.

## Testing

```bash
npm test
```

- **Server (47 tests, Vitest + Supertest)** runs against a separate `creators_app_test` database, created by `docker-compose`, with migrations applied in global setup. Tests cover slot generation (timezone, notice, break, unavailable days), expiry and join-window rules, all the auth flows, profile and username rules, photo upload and serving, concurrent accepts (only one wins) and auto-decline, decline/undo/refund timing, cancel, join, the public booking checks, unavailable-day conflicts, pricing, stats, and that one creator can't read another creator's bookings.
- **Client (10 tests)** cover the pure helpers: the hours editor logic, formatting, and validation that mirrors the server.

## Security notes

- Passwords hashed with bcrypt; OTP codes and reset tokens stored only as SHA-256 hashes, single-use, short-lived.
- httpOnly cookies (`Secure` in production), CORS restricted to `CLIENT_ORIGIN`, Helmet (with a strict CSP in production), body size limits, rate limits on auth and public booking.
- All input validated with Zod; uploads restricted by MIME type and size, and served with `nosniff`.
- Every booking query is scoped by `creatorId`, so other creators' IDs return 404.

## Trade-offs and next steps

- **Mocked:** payments (bookings are marked *paid*), SMS and email (shown in dev mode), Google/Apple sign-in (buttons explain that OAuth keys aren't configured), and the video call itself (the lobby UI is ready for a WebRTC provider such as Daily or LiveKit).
- **Lazy state transitions** keep the system simple with no workers. In production, a job queue would send reminders, and the call notifications would arrive by push instead of polling.
- `POST /auth/email/check` reveals whether an email is registered. The design needs it to choose the next step; rate limiting reduces the risk.
- Avatars are stored in Postgres, which is simple and fine at this size (a cropped 512×512 image is tens of KB). At scale they'd move to object storage (Supabase Storage or S3) behind a CDN.
- Login and booking rate limits are counted in memory, so on Vercel each function instance counts separately. A shared store (e.g. Upstash Redis) would make them exact.
