import { Router, type Request, type Response, type NextFunction } from 'express';
import { randomBytes } from 'node:crypto';
import * as argon2 from 'argon2';
import jwt from 'jsonwebtoken';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { config, db, email, fail, name, password, phone, publicUser, readCommitted, send, sha256, type Transaction } from './core.js';

type Account = { id: string; role: 'USER' | 'ADMIN' };
declare module 'express-serve-static-core' {
  interface Request {
    account: Account;
    sessionId: string;
  }
}

const issuer = 'playslot';
const audience = 'playslot-web';
const cookieName = config.COOKIE_SECURE ? '__Secure-playslot' : 'playslot';
const cookieOptions = { httpOnly: true, secure: config.COOKIE_SECURE, sameSite: 'strict', path: '/api/v1/auth' } as const;
const loginBody = z.object({ email, password: z.string().min(1).max(128) }).strict();
const registration = z.object({ name, email, phone: phone.optional(), password }).strict();
const profile = z.object({ name, phone: phone.nullable() }).strict();
const passwordUpdate = z.object({ currentPassword: loginBody.shape.password, newPassword: password }).strict()
  .refine(body => body.currentPassword !== body.newPassword, { message: 'Choose a different password.', path: ['newPassword'] });
const dummyHash = argon2.hash(randomBytes(32), { type: argon2.argon2id });

function respondSession(res: Response, account: Account, sessionId: string, token: string, expiresAt: Date, status = 200) {
  const accessToken = jwt.sign({ sid: sessionId }, config.JWT_SECRET, {
    algorithm: 'HS256', issuer, audience, subject: account.id, expiresIn: '15m',
  });
  res.cookie(cookieName, token, { ...cookieOptions, expires: expiresAt });
  return send(res, { accessToken, user: account }, status);
}

export function trustedOrigin(req: Request, _res: Response, next: NextFunction) {
  const origin = req.get('Origin');
  if (!origin || !config.APP_ORIGIN.includes(origin)) fail(403, 'Request origin is not permitted.');
  next();
}

export async function authenticate(req: Request, res: Response, next: NextFunction) {
  res.set('Cache-Control', 'no-store');
  const auth = req.get('Authorization');
  if (!auth?.startsWith('Bearer ')) return fail(401, 'Sign in to continue.');
  let claims;
  try {
    claims = jwt.verify(auth.slice(7), config.JWT_SECRET, { issuer, audience, algorithms: ['HS256'] });
  } catch {
    return fail(401, 'Your session has expired.');
  }
  if (typeof claims !== 'object' || typeof claims.sid !== 'string' || typeof claims.exp !== 'number' || !claims.sub) return fail(401, 'Invalid session.');
  const session = await db.refreshSession.findFirst({
    where: { id: claims.sid, userId: claims.sub, revokedAt: null, expiresAt: { gt: new Date() } },
    select: { id: true, user: { select: { id: true, role: true } } },
  });
  if (!session) return fail(401, 'Your session has expired.');
  req.account = session.user;
  req.sessionId = session.id;
  next();
}

export const authorize = (role: Account['role']) => (req: Request, _res: Response, next: NextFunction) => {
  if (req.account.role !== role) fail(403, 'You do not have permission for this action.');
  next();
};

async function issueSession<T extends Account>(tx: Transaction, user: T) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + config.REFRESH_DAYS * 86_400_000);
  const session = await tx.refreshSession.create({
    data: { userId: user.id, expiresAt, tokens: { create: { hash: sha256(token) } } },
  });
  return { user, sessionId: session.id, token, expiresAt };
}

async function lockUser(tx: Transaction, userId: string) {
  await tx.$queryRaw`SELECT id FROM User WHERE id = ${userId} FOR UPDATE`;
}

async function lockSession(tx: Transaction, sessionId: string) {
  await tx.$queryRaw`SELECT id FROM RefreshSession WHERE id = ${sessionId} FOR UPDATE`;
}

function cookieHash(req: Request) {
  const token: unknown = req.cookies[cookieName];
  return typeof token === 'string' && /^[\w-]{43}$/.test(token) ? sha256(token) : null;
}

export const auth = Router();
auth.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
auth.use(rateLimit({ windowMs: 15 * 60_000, limit: 60, standardHeaders: 'draft-8', legacyHeaders: false,
  skip: () => config.NODE_ENV === 'test',
  handler: (_req, res) => res.status(429).json({ error: { message: 'Too many account requests. Try again later.' } }),
}));
auth.post('/register', trustedOrigin, async (req, res) => {
  const { password: plain, ...data } = registration.parse(req.body);
  const hashed = await argon2.hash(plain, { type: argon2.argon2id });
  const result = await db.$transaction(async tx => {
    const user = await tx.user.create({ data: { ...data, password: hashed }, select: publicUser });
    return issueSession(tx, user);
  });
  return respondSession(res, result.user, result.sessionId, result.token, result.expiresAt, 201);
});

auth.post('/login', trustedOrigin, async (req, res) => {
  const { email: address, password: plain } = loginBody.parse(req.body);
  const record = await db.user.findUnique({ where: { email: address }, select: { id: true, password: true } });
  const valid = await argon2.verify(record?.password ?? await dummyHash, plain);
  if (!record || !valid) return fail(401, 'Email or password is incorrect.');
  const result = await db.$transaction(async tx => {
    await lockUser(tx, record.id);
    const { password: hash, ...user } = await tx.user.findUniqueOrThrow({
      where: { id: record.id }, select: { ...publicUser, password: true },
    });
    if (hash !== record.password) return fail(401, 'Email or password is incorrect.');
    return issueSession(tx, user);
  }, readCommitted);
  return respondSession(res, result.user, result.sessionId, result.token, result.expiresAt);
});

auth.post('/refresh', trustedOrigin, async (req, res) => {
  const hash = cookieHash(req);
  if (!hash) return fail(401, 'No active session.');
  const result = await db.$transaction(async tx => {
    const hint = await tx.refreshToken.findUnique({ where: { hash }, select: { sessionId: true } });
    if (!hint) return null;
    await lockSession(tx, hint.sessionId);
    const record = await tx.refreshToken.findUniqueOrThrow({
      where: { hash }, include: { session: { include: { user: { select: publicUser } } } },
    });
    const session = record.session;
    const now = new Date();
    if (session.revokedAt || session.expiresAt <= now) return null;
    if (record.consumedAt) {
      await tx.refreshSession.update({ where: { id: session.id }, data: { revokedAt: now } });
      return null;
    }
    const token = randomBytes(32).toString('base64url');
    await tx.refreshToken.update({ where: { hash }, data: { consumedAt: now } });
    await tx.refreshToken.create({ data: { hash: sha256(token), sessionId: session.id } });
    return { user: session.user, sessionId: session.id, token, expiresAt: session.expiresAt };
  }, readCommitted);
  if (!result) {
    res.clearCookie(cookieName, cookieOptions);
    return fail(401, 'Your session has expired. Sign in again.');
  }
  return respondSession(res, result.user, result.sessionId, result.token, result.expiresAt);
});

auth.post('/logout', trustedOrigin, async (req, res) => {
  const hash = cookieHash(req);
  const token = hash && await db.refreshToken.findUnique({ where: { hash }, select: { sessionId: true } });
  if (token) await db.refreshSession.updateMany({ where: { id: token.sessionId, revokedAt: null }, data: { revokedAt: new Date() } });
  res.clearCookie(cookieName, cookieOptions).sendStatus(204);
});

auth.post('/logout-all', trustedOrigin, authenticate, async (req, res) => {
  await db.$transaction(async tx => {
    await lockUser(tx, req.account.id);
    await tx.refreshSession.updateMany({ where: { userId: req.account.id, revokedAt: null }, data: { revokedAt: new Date() } });
  }, readCommitted);
  res.clearCookie(cookieName, cookieOptions).sendStatus(204);
});

const me = async (req: Request, res: Response) => send(res, await db.user.findUniqueOrThrow({ where: { id: req.account.id }, select: publicUser }));
auth.get('/me', authenticate, me);
auth.patch('/change-password', trustedOrigin, authenticate, async (req, res) => {
  const { currentPassword, newPassword } = passwordUpdate.parse(req.body);
  const { password: previous } = await db.user.findUniqueOrThrow({ where: { id: req.account.id }, select: { password: true } });
  if (!await argon2.verify(previous, currentPassword)) fail(400, 'Current password is incorrect.');
  const hashed = await argon2.hash(newPassword, { type: argon2.argon2id });
  await db.$transaction(async tx => {
    await lockUser(tx, req.account.id);
    const changed = await tx.user.updateMany({ where: { id: req.account.id, password: previous }, data: { password: hashed } });
    if (!changed.count) fail(409, 'Password changed. Sign in again.');
    await tx.refreshSession.updateMany({ where: { userId: req.account.id, revokedAt: null }, data: { revokedAt: new Date() } });
  }, readCommitted);
  res.clearCookie(cookieName, cookieOptions).sendStatus(204);
});

export const users = Router();
users.use(authenticate);
users.get('/me', me);
users.patch('/me', async (req, res) => send(res, await db.user.update({
  where: { id: req.account.id }, data: profile.parse(req.body), select: publicUser,
})));
