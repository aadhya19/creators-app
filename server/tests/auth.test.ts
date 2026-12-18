import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { app, prisma, resetDb } from './helpers';

beforeEach(resetDb);

describe('email sign-up and log-in', () => {
  it('tells the client whether the email has an account', async () => {
    const res = await request(app).post('/api/auth/email/check').send({ email: 'new@test.dev' }).expect(200);
    expect(res.body.exists).toBe(false);
  });

  it('rejects an invalid email with the design’s message', async () => {
    const res = await request(app).post('/api/auth/email/check').send({ email: 'aanya.kapoor' }).expect(400);
    expect(res.body.error.message).toBe('Please enter a valid email address.');
  });

  it('rejects weak passwords', async () => {
    const res = await request(app).post('/api/auth/email/register').send({ email: 'a@test.dev', password: 'weak123' }).expect(400);
    expect(res.body.error.code).toBe('WEAK_PASSWORD');
  });

  it('registers, sets a session cookie, and needs a profile next', async () => {
    const agent = request.agent(app);
    const res = await agent.post('/api/auth/email/register').send({ email: 'A@Test.dev', password: 'Strong@123' }).expect(201);
    expect(res.body.user).toMatchObject({ email: 'a@test.dev', profileComplete: false });
    expect(res.body.user.passwordHash).toBeUndefined();
    await agent.get('/api/auth/me').expect(200);
    const check = await request(app).post('/api/auth/email/check').send({ email: 'a@test.dev' });
    expect(check.body.exists).toBe(true);
  });

  it('logs in and rejects a wrong password', async () => {
    await request(app).post('/api/auth/email/register').send({ email: 'b@test.dev', password: 'Strong@123' });
    const bad = await request(app).post('/api/auth/email/login').send({ email: 'b@test.dev', password: 'nope' }).expect(401);
    expect(bad.body.error.message).toBe('Incorrect password. Try again or reset it.');
    await request(app).post('/api/auth/email/login').send({ email: 'b@test.dev', password: 'Strong@123' }).expect(200);
  });

  it('blocks protected routes without a session', async () => {
    await request(app).get('/api/bookings').expect(401);
  });
});

describe('phone sign-in', () => {
  it('sends a code, rejects a wrong one, and signs in with the right one', async () => {
    const sent = await request(app).post('/api/auth/phone/send-code').send({ phone: '+91 98765 43210' }).expect(200);
    const code: string = sent.body.devCode;
    expect(code).toMatch(/^\d{6}$/);

    const wrong = code === '000000' ? '111111' : '000000';
    const bad = await request(app).post('/api/auth/phone/verify').send({ phone: '+919876543210', code: wrong }).expect(400);
    expect(bad.body.error.code).toBe('INCORRECT_CODE');

    const ok = await request(app).post('/api/auth/phone/verify').send({ phone: '+919876543210', code }).expect(200);
    expect(ok.body.isNew).toBe(true);
    // A code works once.
    await request(app).post('/api/auth/phone/verify').send({ phone: '+919876543210', code }).expect(400);
  });

  it('throttles resends', async () => {
    await request(app).post('/api/auth/phone/send-code').send({ phone: '+919876543211' }).expect(200);
    await request(app).post('/api/auth/phone/send-code').send({ phone: '+919876543211' }).expect(429);
  });
});

describe('password reset', () => {
  it('resets with a one-time link', async () => {
    await request(app).post('/api/auth/email/register').send({ email: 'c@test.dev', password: 'Strong@123' });
    const forgot = await request(app).post('/api/auth/password/forgot').send({ email: 'c@test.dev' }).expect(200);
    const token = new URL(forgot.body.devResetUrl).searchParams.get('token')!;

    await request(app).post('/api/auth/password/reset').send({ token, password: 'Newer@456' }).expect(200);
    await request(app).post('/api/auth/password/reset').send({ token, password: 'Again@789' }).expect(400);
    await request(app).post('/api/auth/email/login').send({ email: 'c@test.dev', password: 'Newer@456' }).expect(200);
  });

  it('does not reveal whether an email exists', async () => {
    const res = await request(app).post('/api/auth/password/forgot').send({ email: 'ghost@test.dev' }).expect(200);
    expect(res.body.sent).toBe(true);
    expect(await prisma.passwordResetToken.count()).toBe(0);
  });
});

describe('profile completion', () => {
  it('flags a taken username with suggestions, then completes the profile', async () => {
    const first = request.agent(app);
    await first.post('/api/auth/email/register').send({ email: 'd@test.dev', password: 'Strong@123' });
    await first.put('/api/profile').send({ firstName: 'Aanya', lastName: 'Kapoor', username: 'aanya' }).expect(200);

    const second = request.agent(app);
    await second.post('/api/auth/email/register').send({ email: 'e@test.dev', password: 'Strong@123' });
    const check = await second.get('/api/profile/username-availability').query({ username: 'aanya', firstName: 'Aanya', lastName: 'Kapoor' });
    expect(check.body.available).toBe(false);
    expect(check.body.suggestions).toContain('aanya.kapoor');

    const taken = await second.put('/api/profile').send({ firstName: 'Aanya', lastName: 'Kapoor', username: 'aanya' }).expect(409);
    expect(taken.body.error.message).toBe('This username is already taken.');

    const done = await second.put('/api/profile').send({ firstName: 'Aanya', lastName: 'Kapoor', username: 'aanya.kapoor' }).expect(200);
    expect(done.body.user.profileComplete).toBe(true);
  });

  it('rejects non-image avatar uploads', async () => {
    const agent = request.agent(app);
    await agent.post('/api/auth/email/register').send({ email: 'f@test.dev', password: 'Strong@123' });
    const res = await agent.post('/api/profile/avatar').attach('avatar', Buffer.from('hello'), { filename: 'notes.txt', contentType: 'text/plain' }).expect(400);
    expect(res.body.error.code).toBe('INVALID_FILE');
  });

  it('stores the photo in the database and serves it publicly', async () => {
    const agent = request.agent(app);
    await agent.post('/api/auth/email/register').send({ email: 'g@test.dev', password: 'Strong@123' });
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

    const first = await agent.post('/api/profile/avatar').attach('avatar', png, { filename: 'me.png', contentType: 'image/png' }).expect(200);
    const url: string = first.body.user.avatarUrl;
    expect(url).toMatch(/^\/api\/avatars\/[^/?]+\?v=\d+$/);

    const img = await request(app).get(url).expect(200);
    expect(img.headers['content-type']).toBe('image/png');
    expect(Buffer.compare(img.body, png)).toBe(0);

    // A new upload replaces the photo and changes the URL, so caches never show the old one.
    await new Promise((r) => setTimeout(r, 5));
    const second = await agent.post('/api/profile/avatar').attach('avatar', png, { filename: 'me.png', contentType: 'image/png' }).expect(200);
    expect(second.body.user.avatarUrl).not.toBe(url);
    await request(app).get('/api/avatars/nobody').expect(404);
  });
});
