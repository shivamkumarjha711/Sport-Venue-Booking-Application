import { randomUUID } from 'node:crypto';
import { loadEnvFile } from 'node:process';
import { describe, beforeAll, afterAll, expect, it } from 'vitest';
import request from 'supertest';
import * as argon2 from 'argon2';
import jwt from 'jsonwebtoken';
import type { PrismaClient } from '@prisma/client';
import type { Express } from 'express';

try { loadEnvFile('.env.test'); }
catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
const url = process.env.TEST_DATABASE_URL;
if (url && !new URL(url).pathname.endsWith('_test')) throw new Error('TEST_DATABASE_URL must name a database ending in _test.');
const origin = 'http://localhost:5173';
const prefix = '/api/v1';
const password = 'My integration password 123!';
const unique = randomUUID().slice(0, 12);
const userEmail = `one-${unique}@example.test`;
const otherEmail = `two-${unique}@example.test`;
const adminEmail = `admin-${unique}@example.test`;
const secret = 'integration-test-only-secret-of-sufficient-length';
let app: Express;
let db: PrismaClient;
let user: string;
let other: string;
let admin: string;
let venueId: string;
let sportId: string;
let slotId: string;
const tomorrow = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
const interval = (hour: number) => ({
  startAt: `${tomorrow}T${String(hour).padStart(2, '0')}:00:00Z`,
  endAt: `${tomorrow}T${String(hour + 1).padStart(2, '0')}:00:00Z`,
});
const bearer = (token: string) => `Bearer ${token}`;
const body = () => ({ venueId, slotId, customerName: 'Test Customer', customerEmail: userEmail, customerPhone: '+91 90000 12345' });
const venueBody = () => ({
  name: `Match Point ${unique}`, sportId, location: 'Bengaluru', address: '44 Play Road, Bengaluru',
  description: 'A public court available throughout the day.', timezone: 'UTC', rate: '720.00', active: true,
  images: ['/images/tennis.jpg'], amenities: ['Parking'],
  hours: Array.from({ length: 7 }, (_, index) => ({ weekday: index + 1, opens: 0, closes: 1440 })),
});
const post = (path: string, data?: unknown) => request(app).post(prefix + path).set('Origin', origin).send(data ?? {});
const login = (email: string) => post('/auth/login', { email, password });
const book = (token: string, data = body(), key = randomUUID()) =>
  post('/bookings', data).set('Authorization', bearer(token)).set('Idempotency-Key', key);
const get = (path: string, token?: string) => {
  const result = request(app).get(prefix + path);
  return token ? result.set('Authorization', bearer(token)) : result;
};
const patch = (path: string, token: string, data: unknown) =>
  request(app).patch(prefix + path).set('Origin', origin).set('Authorization', bearer(token)).send(data);

describe.skipIf(!url)('PlaySlot API against MySQL', () => {
  beforeAll(async () => {
    Object.assign(process.env, { DATABASE_URL: url, JWT_SECRET: secret, APP_ORIGIN: origin, NODE_ENV: 'test' });
    ({ app } = await import('../src/app.js'));
    ({ db } = await import('../src/core.js'));
    const { id } = await db.sport.upsert({ where: { name: 'Tennis' }, update: {}, create: { name: 'Tennis' } });
    sportId = id;
    await db.user.create({ data: { email: adminEmail, name: 'Schedule Admin', password: await argon2.hash(password), role: 'ADMIN' } });
    const register = await post('/auth/register', { email: userEmail, name: 'First Customer', password }).expect(201);
    user = register.body.data.accessToken;
    other = (await post('/auth/register', { email: otherEmail, name: 'Other Customer', password }).expect(201)).body.data.accessToken;
    admin = (await login(adminEmail).expect(200)).body.data.accessToken;
    const created = await post('/admin/venues', venueBody()).set('Authorization', bearer(admin)).expect(201);
    venueId = created.body.data.id;
    await post(`/admin/venues/${venueId}/slots`, interval(10)).set('Authorization', bearer(admin)).expect(201);
    slotId = (await get(`/venues/${venueId}/slots?date=${tomorrow}`).expect(200)).body.data[0].id;
  });
  afterAll(async () => { await db?.$disconnect(); });

  it('validates registration and credentials and rejects role assignment', async () => {
    await post('/auth/register', { email: userEmail, name: 'Duplicate User', password }).expect(409);
    await post('/auth/register', { email: 'invalid', name: '', password: '123' }).expect(400);
    await post('/auth/register', { email: `role-${unique}@example.test`, name: 'Wrong Role', password, role: 'ADMIN' }).expect(400);
    await login(userEmail).expect(200);
    await post('/auth/login', { email: userEmail, password: 'incorrect' }).expect(401);
    await request(app).post(prefix + '/auth/login').send({ email: userEmail, password }).expect(403);
  });

  it('rotates refresh cookies and revokes the family on reuse', async () => {
    const signedIn = await login(userEmail).expect(200);
    const cookie = signedIn.get('Set-Cookie')![0].split(';')[0];
    expect(signedIn.get('Set-Cookie')![0]).toContain('HttpOnly');
    const rotated = await post('/auth/refresh').set('Cookie', cookie).expect(200);
    const replacement = rotated.get('Set-Cookie')![0].split(';')[0];
    expect(replacement).not.toBe(cookie);
    await post('/auth/refresh').set('Cookie', cookie).expect(401);
    await post('/auth/refresh').set('Cookie', replacement).expect(401);
    await get('/auth/me', rotated.body.data.accessToken).expect(401);
  });

  it('rejects invalid, expired and revoked sessions', async () => {
    const session = await login(userEmail).expect(200);
    const token = session.body.data.accessToken as string;
    const claims = jwt.decode(token) as jwt.JwtPayload;
    const expired = jwt.sign({ sid: claims.sid }, secret, {
      subject: claims.sub, issuer: 'playslot', audience: 'playslot-web', algorithm: 'HS256', expiresIn: -1,
    });
    await get('/auth/me', expired).expect(401);
    await get('/auth/me', 'invalid-token').expect(401);
    await post('/auth/logout').set('Cookie', session.get('Set-Cookie')![0].split(';')[0]).expect(204);
    await get('/auth/me', token).expect(401);
  });

  it('revokes other devices when a customer changes their password or signs out everywhere', async () => {
    const address = `revoke-${unique}@example.test`;
    const register = await post('/auth/register', { email: address, name: 'Session Customer', password }).expect(201);
    const secondDevice = await login(address).expect(200);
    const updatedPassword = 'A different test password 426!';
    await patch('/auth/change-password', register.body.data.accessToken, {
      currentPassword: password, newPassword: updatedPassword,
    }).expect(204);
    await get('/auth/me', secondDevice.body.data.accessToken).expect(401);
    await login(address).expect(401);
    const newSession = await post('/auth/login', { email: address, password: updatedPassword }).expect(200);
    const otherSession = await post('/auth/login', { email: address, password: updatedPassword }).expect(200);
    await post('/auth/logout-all').set('Authorization', bearer(newSession.body.data.accessToken)).expect(204);
    await get('/auth/me', otherSession.body.data.accessToken).expect(401);
  });

  it('checks roles, readiness and documentation', async () => {
    await get('/ready').expect(200); await get('/health').expect(200); await get('/openapi.json').expect(200);
    await get('/bookings/me').expect(401);
    await get('/admin/dashboard', user).expect(403);
    await get('/admin/dashboard', admin).expect(200);
    await get('/admin/users', admin).expect(200);
    const signedIn = await get('/users/me', user).expect(200);
    expect(signedIn.body.data).not.toHaveProperty('password');
    await patch('/users/me', user, { name: 'Updated Customer', phone: null }).expect(200);
  });

  it('serializes concurrent bookings, supports replay and releases a cancelled reservation', async () => {
    const key1 = randomUUID(); const key2 = randomUUID();
    const saved = await Promise.all([book(user, body(), key1), book(other, body(), key2)]);
    expect(saved.map(result => result.status).sort()).toEqual([201, 409]);
    const firstWon = saved[0].status === 201;
    const winner = firstWon ? user : other;
    const loser = firstWon ? other : user;
    const key = firstWon ? key1 : key2;
    const record = saved.find(result => result.status === 201)!.body.data;
    expect(record.amount).toBe('720');
    const replay = await book(winner, body(), key).expect(200);
    expect(replay.body.data.id).toBe(record.id);
    await book(winner, { ...body(), customerName: 'Changed Name' }, key).expect(409);
    await get(`/bookings/${record.id}`, loser).expect(404);
    await patch(`/bookings/${record.id}/cancel`, loser, { reason: 'Unavailable' }).expect(404);
    await patch(`/admin/slots/${slotId}`, admin, { blocked: true }).expect(409);
    const cancelled = await patch(`/bookings/${record.id}/cancel`, winner, { reason: 'Unavailable' }).expect(200);
    expect(cancelled.body.data.status).toBe('CANCELLED');
    expect(cancelled.body.data.cancelledAt).toBeTruthy();
    const rebooked = await book(loser).expect(201);
    await patch(`/admin/bookings/${rebooked.body.data.id}/cancel`, admin, { reason: 'Venue closure' }).expect(200);
    expect(await db.activeSlotReservation.count({ where: { slotId } })).toBe(0);
    expect(await db.booking.count({ where: { slotId, status: 'CANCELLED' } })).toBe(2);
  });

  it('rejects extras, venue mismatches, blocked slots and past slots', async () => {
    await book(user, { ...body(), amount: 1 } as ReturnType<typeof body>).expect(400);
    const second = await post('/admin/venues', { ...venueBody(), name: `Secondary ${unique}` }).set('Authorization', bearer(admin)).expect(201);
    await book(user, { ...body(), venueId: second.body.data.id }).expect(404);
    await patch(`/admin/slots/${slotId}`, admin, { blocked: true }).expect(200);
    await book(user).expect(409);
    await patch(`/admin/slots/${slotId}`, admin, { blocked: false }).expect(200);
    const past = await db.bookingSlot.create({ data: { venueId, startAt: new Date(Date.now() - 7_200_000), endAt: new Date(Date.now() - 3_600_000) } });
    await book(user, { ...body(), slotId: past.id }).expect(409);
    const fixture = await db.user.findUniqueOrThrow({ where: { email: userEmail } });
    const completed = await db.booking.create({ data: {
      userId: fixture.id, slotId: past.id, amount: 720, reference: `PS-TEST-${unique}`,
      customerName: fixture.name, customerEmail: fixture.email, customerPhone: '+91 90000 12345',
    } });
    await patch(`/bookings/${completed.id}/cancel`, user, { reason: 'Too late' }).expect(409);
  });

  it('serializes overlapping slot changes and leaves no partial bulk schedule', async () => {
    const create = (data: unknown) => post(`/admin/venues/${venueId}/slots`, data).set('Authorization', bearer(admin));
    await create(interval(10)).expect(409);
    const overlap = await Promise.all([create(interval(14)), create({ ...interval(14), startAt: tomorrow + 'T14:30:00Z' })]);
    expect(overlap.map(result => result.status).sort()).toEqual([201, 409]);
    const before = await db.bookingSlot.count({ where: { venueId } });
    await post(`/admin/venues/${venueId}/slots/bulk`, { date: tomorrow, endDate: tomorrow, duration: 60 })
      .set('Authorization', bearer(admin)).expect(409);
    expect(await db.bookingSlot.count({ where: { venueId } })).toBe(before);
    const updated = await patch(`/admin/venues/${venueId}`, admin, { ...venueBody(), rate: '825' }).expect(200);
    expect(updated.body.data.rate).toBe('825');
    await request(app).delete(prefix + `/admin/venues/${venueId}`).set('Authorization', bearer(admin)).expect(204);
    await get(`/venues/${venueId}`).expect(404);
  });
});
