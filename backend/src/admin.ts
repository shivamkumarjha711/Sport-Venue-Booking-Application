import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from './auth.js';
import { bookingInclude, cancel, getBooking, listBookings, presentBooking } from './bookings.js';
import { audit, db, lockVenue, pageArgs, pageData, paging, param, publicUser, readCommitted, send } from './core.js';
import { changeSlot, createSlots, listSlots, listVenues, saveVenue, venueInclude } from './venues.js';

export const admin = Router();
admin.use(authenticate, authorize('ADMIN'));
admin.get('/dashboard', async (_req, res) => {
  const now = new Date();
  const since = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 13));
  const [venues, activeVenues, users, bookings, upcoming, completed, cancelled, value, recent, trend, venueStats] = await db.$transaction([
    db.venue.count(), db.venue.count({ where: { active: true } }), db.user.count({ where: { role: 'USER' } }),
    db.booking.count(),
    db.booking.count({ where: { status: 'CONFIRMED', slot: { startAt: { gt: now } } } }),
    db.booking.count({ where: { status: 'CONFIRMED', slot: { endAt: { lte: now } } } }),
    db.booking.count({ where: { status: 'CANCELLED' } }),
    db.booking.aggregate({ where: { status: 'CONFIRMED' }, _sum: { amount: true } }),
    db.booking.findMany({ include: bookingInclude, take: 8, orderBy: { createdAt: 'desc' } }),
    db.$queryRaw<{ day: string; count: bigint }[]>`
      SELECT DATE_FORMAT(createdAt,'%Y-%m-%d') AS day, COUNT(*) AS count FROM Booking
      WHERE createdAt >= ${since} GROUP BY day ORDER BY day`,
    db.$queryRaw<{ id: string; name: string; count: bigint }[]>`
      SELECT v.id, v.name, COUNT(b.id) AS count FROM Venue v
      LEFT JOIN BookingSlot s ON s.venueId = v.id LEFT JOIN Booking b ON b.slotId = s.id
      GROUP BY v.id, v.name ORDER BY count DESC, v.name ASC LIMIT 10`,
  ]);
  const counts = new Map(trend.map(row => [row.day, Number(row.count)]));
  const days = Array.from({ length: 14 }, (_, index) => {
    const day = new Date(since.getTime() + index * 86_400_000).toISOString().slice(0, 10);
    return { day, count: counts.get(day) ?? 0 };
  });
  return send(res, { venues, activeVenues, users, bookings, upcoming, completed, cancelled,
    bookingValue: value._sum.amount ?? '0', recent: recent.map(presentBooking), trend: days,
    venueStats: venueStats.map(row => ({ ...row, count: Number(row.count) })),
  });
});
admin.get('/venues', async (req, res) => send(res, await listVenues(req.query, true)));
admin.get('/venues/:venueId', async (req, res) => send(res, await db.venue.findUniqueOrThrow({
  where: { id: param(req, 'venueId') }, include: venueInclude,
})));
admin.post('/venues', async (req, res) => send(res, await saveVenue(req.body, req.account.id), 201));
admin.patch('/venues/:venueId', async (req, res) => send(res, await saveVenue(req.body, req.account.id, param(req, 'venueId'))));
admin.delete('/venues/:venueId', async (req, res) => {
  const venueId = param(req, 'venueId');
  await db.$transaction(async tx => {
    await lockVenue(tx, venueId);
    await tx.venue.update({ where: { id: venueId }, data: { active: false } });
    await audit(tx, req.account.id, 'venue.deactivate', venueId);
  }, readCommitted);
  res.sendStatus(204);
});
admin.get('/venues/:venueId/slots', async (req, res) => send(res, await listSlots(param(req, 'venueId'), req.query, true)));
admin.post('/venues/:venueId/slots', async (req, res) => send(res, await createSlots(param(req, 'venueId'), req.body, req.account.id), 201));
admin.post('/venues/:venueId/slots/bulk', async (req, res) => send(res, await createSlots(param(req, 'venueId'), req.body, req.account.id, true), 201));
admin.patch('/slots/:slotId', async (req, res) => send(res, await changeSlot(param(req, 'slotId'), req.body, req.account.id)));
admin.delete('/slots/:slotId', async (req, res) => {
  await changeSlot(param(req, 'slotId'), null, req.account.id, true);
  res.sendStatus(204);
});
admin.get('/bookings', async (req, res) => send(res, await listBookings(req.query)));
admin.get('/bookings/:bookingId', async (req, res) => send(res, await getBooking(param(req, 'bookingId'))));
admin.patch('/bookings/:bookingId/cancel', async (req, res) => send(res, await cancel(param(req, 'bookingId'), req.account.id, req.body, true)));
admin.get('/users', async (req, res) => {
  const query = z.object({ ...paging, q: z.string().trim().max(100).optional() }).strict().parse(req.query);
  const where = query.q ? { OR: [{ name: { contains: query.q } }, { email: { contains: query.q } }] } : {};
  const [items, count] = await db.$transaction([
    db.user.findMany({ where, select: { ...publicUser, _count: { select: { bookings: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], ...pageArgs(query) }),
    db.user.count({ where }),
  ]);
  return send(res, pageData(items, count, query.page, query.limit));
});
