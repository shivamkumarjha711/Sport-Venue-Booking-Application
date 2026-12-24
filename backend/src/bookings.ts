import { Prisma } from '@prisma/client';
import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { authenticate, authorize } from './auth.js';
import { audit, config, date, db, email, fail, id, lockVenue, name, pageArgs, pageData, paging, param, phone, readCommitted, send, sha256 } from './core.js';

export const bookingInclude = {
  slot: { include: { venue: { include: { sport: true, images: { orderBy: { position: 'asc' }, take: 1 } } } } },
} satisfies Prisma.BookingInclude;
type Booking = Prisma.BookingGetPayload<{ include: typeof bookingInclude }>;

export function presentBooking(booking: Booking) {
  const now = Date.now();
  const status = booking.status === 'CANCELLED' ? 'CANCELLED' : booking.slot.endAt.getTime() <= now ? 'COMPLETED' : 'CONFIRMED';
  return {
    ...booking, status,
    canCancel: status === 'CONFIRMED' && booking.slot.startAt.getTime() > now + config.CANCELLATION_MINUTES * 60_000,
    adminCanCancel: status === 'CONFIRMED' && booking.slot.startAt.getTime() > now,
  };
}

const bookingBody = z.object({ venueId: id, slotId: id, customerName: name, customerEmail: email, customerPhone: phone }).strict();
const cancelBody = z.object({ reason: z.string().trim().min(2).max(250) }).strict();
const keySchema = z.string().regex(/^[A-Za-z0-9_-]{16,80}$/, 'Provide a valid Idempotency-Key header.');

export async function reserve(userId: string, raw: unknown, rawKey: unknown) {
  const body = bookingBody.parse(raw);
  const key = keySchema.parse(rawKey);
  const fingerprint = sha256(JSON.stringify(body));
  return db.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM User WHERE id = ${userId} FOR UPDATE`;
    const previous = await tx.idempotencyKey.findUnique({
      where: { userId_key: { userId, key } },
      include: { booking: { include: bookingInclude } },
    });
    if (previous) {
      if (previous.fingerprint !== fingerprint) fail(409, 'This request key was already used for a different booking.');
      return { booking: presentBooking(previous.booking), replay: true };
    }
    await lockVenue(tx, body.venueId);
    const slot = await tx.bookingSlot.findFirst({
      where: { id: body.slotId, venueId: body.venueId },
      include: { venue: true, reservation: true },
    });
    if (!slot) return fail(404, 'Slot not found for this venue.');
    if (!slot.venue.active || slot.blocked || slot.reservation || slot.startAt <= new Date()) fail(409, 'This slot is no longer available.');
    const duration = slot.endAt.getTime() - slot.startAt.getTime();
    const amount = slot.venue.rate.mul(duration).div(3_600_000).toDecimalPlaces(2);
    const { slotId, customerName, customerEmail, customerPhone } = body;
    const booking = await tx.booking.create({
      data: { slotId, customerName, customerEmail, customerPhone, userId, amount, reference: 'PS-' + randomBytes(8).toString('hex').toUpperCase() },
      include: bookingInclude,
    });
    await tx.activeSlotReservation.create({ data: { slotId: slot.id, bookingId: booking.id } });
    await tx.idempotencyKey.create({ data: { userId, key, fingerprint, bookingId: booking.id } });
    return { booking: presentBooking(booking), replay: false };
  }, readCommitted);
}

export async function cancel(bookingId: string, actorId: string, raw: unknown, admin: boolean) {
  const { reason } = cancelBody.parse(raw);
  const where = { id: bookingId, userId: admin ? undefined : actorId };
  const hint = await db.booking.findFirst({ where, select: { slot: { select: { venueId: true } } } });
  if (!hint) return fail(404, 'Booking not found.');
  return db.$transaction(async tx => {
    if (!admin) await tx.$queryRaw`SELECT id FROM User WHERE id = ${actorId} FOR UPDATE`;
    await lockVenue(tx, hint.slot.venueId);
    const booking = await tx.booking.findFirstOrThrow({ where, include: bookingInclude });
    if (booking.status === 'CANCELLED') return presentBooking(booking);
    const now = new Date();
    const threshold = now.getTime() + (admin ? 0 : config.CANCELLATION_MINUTES * 60_000);
    if (booking.slot.startAt.getTime() <= threshold) fail(409, 'This booking is past the cancellation deadline.');
    const updated = await tx.booking.update({
      where: { id: bookingId }, data: { status: 'CANCELLED', cancelledAt: now, cancelledById: actorId, cancelReason: reason },
      include: bookingInclude,
    });
    await tx.activeSlotReservation.delete({ where: { bookingId } });
    if (admin) await audit(tx, actorId, 'booking.cancel', bookingId);
    return presentBooking(updated);
  }, readCommitted);
}

export async function getBooking(bookingId: string, userId?: string) {
  const booking = await db.booking.findFirst({ where: { id: bookingId, userId }, include: bookingInclude });
  return presentBooking(booking ?? fail(404, 'Booking not found.'));
}

export async function listBookings(raw: unknown, userId?: string) {
  const common = { ...paging, status: z.enum(['upcoming', 'completed', 'cancelled']).optional() };
  const filter = z.object({
    ...common,
    q: z.string().trim().max(100).optional(), date: date.optional(), venueId: id.optional(), userId: id.optional(),
    sort: z.enum(['newest', 'oldest', 'start', 'amount']).default('newest'),
  }).strict();
  if (userId) z.object({ ...common, sort: filter.shape.sort }).strict().parse(raw);
  const query = filter.parse(raw);
  const now = new Date();
  const start = query.date ? new Date(query.date) : undefined;
  const end = start ? new Date(start.getTime() + 86_400_000) : undefined;
  const where: Prisma.BookingWhereInput = {
    userId: userId ?? query.userId,
    status: query.status === 'cancelled' ? 'CANCELLED' : query.status ? 'CONFIRMED' : undefined,
    OR: query.q ? [{ reference: { contains: query.q } }, { customerName: { contains: query.q } }, { customerEmail: { contains: query.q } }] : undefined,
    slot: { venueId: query.venueId, startAt: start || query.status === 'upcoming'
      ? { gte: start, lt: end, gt: query.status === 'upcoming' ? now : undefined } : undefined,
      endAt: query.status === 'completed' ? { lte: now } : undefined },
  };
  const sort: Prisma.BookingOrderByWithRelationInput = query.sort === 'amount' ? { amount: 'desc' } :
    query.sort === 'start' ? { slot: { startAt: 'asc' } } : { createdAt: query.sort === 'oldest' ? 'asc' : 'desc' };
  const [items, total] = await db.$transaction([
    db.booking.findMany({ where, include: bookingInclude, orderBy: [sort, { id: 'asc' }], ...pageArgs(query) }), db.booking.count({ where }),
  ]);
  return pageData(items.map(presentBooking), total, query.page, query.limit);
}

export const bookings = Router();
bookings.use(authenticate, authorize('USER'));
bookings.get('/me', async (req, res) => send(res, await listBookings(req.query, req.account.id)));
bookings.get('/:bookingId', async (req, res) => send(res, await getBooking(param(req, 'bookingId'), req.account.id)));
bookings.post('/', async (req, res) => {
  const result = await reserve(req.account.id, req.body, req.get('Idempotency-Key'));
  return send(res, result.booking, result.replay ? 200 : 201);
});
bookings.patch('/:bookingId/cancel', async (req, res) => send(res, await cancel(param(req, 'bookingId'), req.account.id, req.body, false)));
