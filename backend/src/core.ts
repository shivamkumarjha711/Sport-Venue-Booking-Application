import type { Request, Response } from 'express';
import { Prisma, PrismaClient } from '@prisma/client';
import { createHash } from 'node:crypto';
import { z } from 'zod';

const bool = z.enum(['true', 'false']).default('false').transform(value => value === 'true');
export const config = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.url(),
  JWT_SECRET: z.string().min(32),
  APP_ORIGIN: z.string().transform(value => value.split(',').map(origin => new URL(origin.trim()).origin)),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  REFRESH_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  CANCELLATION_MINUTES: z.coerce.number().int().min(0).max(1440).default(60),
  TRUST_PROXY: z.coerce.number().int().min(0).max(2).default(0),
  COOKIE_SECURE: bool,
  ALLOW_INSECURE_LOCAL: bool,
}).parse(process.env);

if (config.NODE_ENV === 'production' &&
    (!config.COOKIE_SECURE || config.APP_ORIGIN.some(origin => !origin.startsWith('https:'))) &&
    !(config.ALLOW_INSECURE_LOCAL && config.APP_ORIGIN.every(origin => /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)))) {
  throw new Error('Production requires HTTPS origins and secure cookies.');
}

export const db = new PrismaClient();
export type Transaction = Prisma.TransactionClient;
export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export const fail = (status: number, message: string): never => { throw new HttpError(status, message); };
export const send = (res: Response, data: unknown, status = 200) => res.status(status).json({ data });
export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
export const id = z.string().regex(/^[a-z0-9]{20,32}$/i);
export const date = z.iso.date();
export const email = z.email().max(254).transform(value => value.toLowerCase());
export const name = z.string().trim().min(2).max(100);
export const phone = z.string().trim().min(7).max(30).regex(/^\+?[\d() .-]+$/).refine(value => value.replace(/\D/g, '').length >= 7);
export const password = z.string().min(12).max(128);
export const paging = {
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(12),
};
export const pageData = <T>(items: T[], total: number, page: number, limit: number) => ({ items, total, page, limit, pages: Math.ceil(total / limit) });
export const pageArgs = ({ page, limit }: { page: number; limit: number }) => ({ skip: (page - 1) * limit, take: limit });
export const publicUser = { id: true, name: true, email: true, phone: true, role: true, createdAt: true } as const;
export const param = (req: Request, key: string) => id.parse(req.params[key]);

export const readCommitted = { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted } as const;

export async function lockVenue(tx: Transaction, venueId: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM Venue WHERE id = ${venueId} FOR UPDATE`;
  if (!rows.length) fail(404, 'Venue not found.');
}

export function audit(tx: Transaction, actorId: string, action: string, entityId: string) {
  return tx.auditLog.create({ data: { actorId, action, entityId } });
}
