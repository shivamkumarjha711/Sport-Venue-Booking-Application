import { Prisma, type BookingSlot } from '@prisma/client';
import { Router } from 'express';
import { DateTime, IANAZone } from 'luxon';
import { z } from 'zod';
import { audit, date, db, fail, id, lockVenue, pageArgs, pageData, paging, param, readCommitted, send, type Transaction } from './core.js';

export const venueInclude = {
  sport: true, images: { orderBy: { position: 'asc' } }, amenities: { include: { amenity: true } },
  hours: { orderBy: { weekday: 'asc' } },
} satisfies Prisma.VenueInclude;

const shortText = z.string().trim().max(100);
const price = z.string().regex(/^\d{1,8}(\.\d{1,2})?$/).transform(value => new Prisma.Decimal(value));
const venueFilters = z.object({
  ...paging, q: shortText.optional(), location: shortText.optional(), sportId: id.optional(),
  min: price.optional(), max: price.optional(), date: date.optional(),
  available: z.enum(['true', 'false']).optional(),
  sort: z.enum(['name', 'price_asc', 'price_desc', 'newest']).default('name'),
}).strict().refine(query => query.available !== 'true' || query.date, 'Choose a date to filter availability.')
  .refine(query => !query.min || !query.max || query.min.lte(query.max), 'Minimum price must be below maximum.');

export const venues = Router();
export const sports = Router();
sports.get('/', async (_req, res) => send(res, await db.sport.findMany({ orderBy: { name: 'asc' } })));

function zonedDay(value: string, timezone: string) {
  const day = DateTime.fromISO(value, { zone: timezone }).startOf('day');
  if (!day.isValid || day.toISODate() !== value) return fail(400, 'Date is invalid in the venue timezone.');
  return day;
}

function availabilityFor(day: string, timezone: string, now: Date): Prisma.BookingSlotWhereInput {
  const start = zonedDay(day, timezone);
  return {
    startAt: { gte: start.toJSDate(), lt: start.plus({ days: 1 }).toJSDate(), gt: now },
    blocked: false, reservation: null,
  };
}

export async function listVenues(raw: unknown, admin = false) {
  const query = venueFilters.parse(raw);
  const now = new Date();
  const base: Prisma.VenueWhereInput = {
    active: admin ? undefined : true,
    sportId: query.sportId,
    location: query.location ? { contains: query.location } : undefined,
    OR: query.q ? [{ name: { contains: query.q } }, { location: { contains: query.q } }] : undefined,
    rate: query.min || query.max ? { gte: query.min, lte: query.max } : undefined,
  };
  const timezones = query.date ? (await db.venue.findMany({
    where: base, select: { timezone: true }, distinct: ['timezone'],
  })).map(row => row.timezone) : [];
  const branches = query.date ? timezones.map(timezone => ({
    timezone, slots: { some: availabilityFor(query.date!, timezone, now) },
  })) : [{ slots: { some: { startAt: { gt: now }, blocked: false, reservation: null } } }];
  const where = query.available === 'true' ? { AND: [base, { OR: branches }] } : base;
  const orderBy: Prisma.VenueOrderByWithRelationInput =
    query.sort === 'price_asc' ? { rate: 'asc' } : query.sort === 'price_desc' ? { rate: 'desc' } :
    query.sort === 'newest' ? { createdAt: 'desc' } : { name: 'asc' };

  return db.$transaction(async tx => {
    const items = await tx.venue.findMany({ where, include: venueInclude, orderBy: [orderBy, { id: 'asc' }], ...pageArgs(query) });
    const total = await tx.venue.count({ where });
    const available = new Set((await tx.venue.findMany({
      where: { id: { in: items.map(venue => venue.id) }, OR: branches }, select: { id: true },
    })).map(row => row.id));
    return pageData(items.map(venue => ({ ...venue, hasAvailability: available.has(venue.id) })), total, query.page, query.limit);
  });
}

venues.get('/', async (req, res) => send(res, await listVenues(req.query)));
venues.get('/:venueId', async (req, res) => {
  const venue = await db.venue.findFirst({ where: { id: param(req, 'venueId'), active: true }, include: venueInclude });
  return send(res, venue ?? fail(404, 'Venue not found.'));
});
venues.get('/:venueId/slots', async (req, res) => send(res, await listSlots(param(req, 'venueId'), req.query)));

export function presentSlot(slot: BookingSlot & { reservation: unknown }, now = new Date()) {
  const status = slot.startAt <= now ? 'EXPIRED' : slot.reservation ? 'BOOKED' : slot.blocked ? 'BLOCKED' : 'AVAILABLE';
  return { id: slot.id, venueId: slot.venueId, startAt: slot.startAt, endAt: slot.endAt, blocked: slot.blocked, status };
}

export async function listSlots(venueId: string, raw: unknown, admin = false) {
  const query = z.object({ date, endDate: admin ? date.optional() : z.undefined().optional() }).strict().parse(raw);
  const venue = await db.venue.findFirst({ where: { id: venueId, active: admin ? undefined : true } });
  if (!venue) return fail(404, 'Venue not found.');
  const first = zonedDay(query.date, venue.timezone);
  const last = zonedDay(query.endDate ?? query.date, venue.timezone);
  if (last < first || last > first.plus({ days: 30 })) fail(400, 'Choose a date range of up to 31 days.');
  const rows = await db.bookingSlot.findMany({
    where: { venueId, startAt: { gte: first.toJSDate(), lt: last.plus({ days: 1 }).toJSDate() } },
    include: { reservation: { select: { slotId: true } } }, orderBy: { startAt: 'asc' },
  });
  return rows.map(slot => presentSlot(slot));
}

const hour = z.object({
  weekday: z.number().int().min(1).max(7),
  opens: z.number().int().min(0).max(1439),
  closes: z.number().int().min(1).max(1440),
}).strict().refine(value => value.closes > value.opens, 'Closing time must follow opening time.');
const image = z.string().max(1000).refine(value => /^\/images\/[a-z0-9_.-]+$/i.test(value) ||
  z.url({ protocol: /^https$/ }).safeParse(value).success, 'Use an HTTPS image URL.');
const venueBody = z.object({
  name: z.string().trim().min(2).max(120), sportId: id,
  location: shortText.pipe(z.string().min(2)), address: z.string().trim().min(4).max(250),
  description: z.string().trim().min(10).max(4000), rate: price.refine(value => value.gt(0), 'Rate must be positive.'),
  timezone: z.string().max(80).refine(zone => IANAZone.isValidZone(zone), 'Use an IANA timezone.'),
  active: z.boolean().default(true), images: z.array(image).max(10),
  amenities: z.array(z.string().trim().min(2).max(80)).max(24),
  hours: z.array(hour).min(1).max(7).refine(hours => new Set(hours.map(row => row.weekday)).size === hours.length, 'Use one opening window per weekday.'),
}).strict();

export async function saveVenue(raw: unknown, actorId: string, venueId?: string) {
  const { hours, images, amenities, ...data } = venueBody.parse(raw);
  return db.$transaction(async tx => {
    if (venueId) {
      await lockVenue(tx, venueId);
      const existing = await tx.venue.findUniqueOrThrow({ where: { id: venueId }, include: { _count: { select: { slots: true } } } });
      if (existing._count.slots && (existing.timezone !== data.timezone || existing.sportId !== data.sportId)) {
        fail(409, 'Remove all slots before changing the venue timezone or sport.');
      }
      await tx.venueImage.deleteMany({ where: { venueId } });
      await tx.venueAmenity.deleteMany({ where: { venueId } });
      await tx.venueOperatingHours.deleteMany({ where: { venueId } });
    }
    const categories = [...new Map(amenities.map(value => [value.toLowerCase(), value])).values()].sort();
    const amenityRows = [];
    for (const name of categories) {
      amenityRows.push(await tx.amenity.upsert({ where: { name }, update: {}, create: { name } }));
    }
    const relations = {
      ...data, hours: { create: hours }, images: { create: images.map((url, position) => ({ url, position })) },
      amenities: { create: amenityRows.map(amenity => ({ amenityId: amenity.id })) },
    };
    const venue = venueId ?
      await tx.venue.update({ where: { id: venueId }, data: relations, include: venueInclude }) :
      await tx.venue.create({ data: relations, include: venueInclude });
    await audit(tx, actorId, venueId ? 'venue.update' : 'venue.create', venue.id);
    return venue;
  }, readCommitted);
}

const instant = z.iso.datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/));
const interval = z.object({ startAt: instant, endAt: instant }).strict();

function slotTime(value: string, timezone: string) {
  if (value.length !== 16) return new Date(value);
  const local = DateTime.fromISO(value, { zone: timezone });
  if (!local.isValid || local.toFormat("yyyy-MM-dd'T'HH:mm") !== value || local.getPossibleOffsets().length !== 1) {
    fail(400, 'This wall-clock time is invalid or ambiguous in the venue timezone.');
  }
  return local.toJSDate();
}

function validateInterval(venue: { timezone: string; hours: { weekday: number; opens: number; closes: number }[] }, startAt: Date, endAt: Date) {
  if (startAt <= new Date() || endAt <= startAt) fail(400, 'Slot must have a future start and an end after its start.');
  const start = DateTime.fromJSDate(startAt, { zone: venue.timezone });
  const hours = venue.hours.find(row => row.weekday === start.weekday);
  const day = start.startOf('day');
  const minute = (n: number) => localMinute(day, n);
  if (!hours || startAt < minute(hours.opens) || endAt > minute(hours.closes)) fail(400, 'Slots must be within venue operating hours.');
}

function localMinute(day: DateTime, minute: number) {
  if (minute === 1440) return day.plus({ days: 1 }).toJSDate();
  const local = day.set({ hour: Math.floor(minute / 60), minute: minute % 60 });
  if (local.hour !== Math.floor(minute / 60) || local.getPossibleOffsets().length !== 1)
    fail(400, 'This time is ambiguous or unavailable due to daylight saving. Supply a different time.');
  return local.toJSDate();
}

async function noOverlap(tx: Transaction, venueId: string, startAt: Date, endAt: Date, ignore?: string) {
  const count = await tx.bookingSlot.count({ where: { venueId, id: ignore ? { not: ignore } : undefined, startAt: { lt: endAt }, endAt: { gt: startAt } } });
  if (count) fail(409, 'This interval overlaps an existing slot.');
}

export async function createSlots(venueId: string, raw: unknown, actorId: string, bulk = false) {
  const bulkBody = z.object({ date, endDate: date, duration: z.number().int().min(15).max(240) }).strict();
  return db.$transaction(async tx => {
    await lockVenue(tx, venueId);
    const venue = await tx.venue.findUniqueOrThrow({ where: { id: venueId }, include: { hours: true } });
    const entries: { venueId: string; startAt: Date; endAt: Date }[] = [];
    if (bulk) {
      const body = bulkBody.parse(raw);
      const start = zonedDay(body.date, venue.timezone);
      const last = zonedDay(body.endDate, venue.timezone);
      if (last < start || last > start.plus({ days: 6 })) fail(400, 'Bulk generation supports up to seven days.');
      for (let day = start; day <= last; day = day.plus({ days: 1 })) {
        const hours = venue.hours.find(row => row.weekday === day.weekday);
        if (!hours) continue;
        for (let minute = hours.opens; minute + body.duration <= hours.closes; minute += body.duration) {
          const startAt = localMinute(day, minute);
          const endAt = localMinute(day, minute + body.duration);
          if (startAt > new Date()) entries.push({ venueId, startAt, endAt });
        }
      }
    } else {
      const value = interval.parse(raw);
      entries.push({ venueId, startAt: slotTime(value.startAt, venue.timezone), endAt: slotTime(value.endAt, venue.timezone) });
    }
    if (!entries.length) fail(400, 'No future slots fit this schedule.');
    for (const { startAt, endAt } of entries) validateInterval(venue, startAt, endAt);
    const existing = await tx.bookingSlot.findMany({
      where: { venueId, startAt: { lt: entries[entries.length - 1].endAt }, endAt: { gt: entries[0].startAt } },
      select: { startAt: true, endAt: true },
    });
    if (entries.some(entry => existing.some(slot => slot.startAt < entry.endAt && slot.endAt > entry.startAt))) {
      fail(409, 'This interval overlaps an existing slot.');
    }
    const result = await tx.bookingSlot.createMany({ data: entries });
    await audit(tx, actorId, 'slot.create', venueId);
    return result;
  }, { ...readCommitted, timeout: 20_000 });
}

export async function changeSlot(slotId: string, raw: unknown, actorId: string, remove = false) {
  const body = remove ? {} : interval.partial().extend({ blocked: z.boolean().optional() }).strict()
    .refine(value => Object.keys(value).length > 0, 'Provide a slot update.').parse(raw);
  const initial = await db.bookingSlot.findUnique({ where: { id: slotId }, select: { venueId: true } });
  if (!initial) return fail(404, 'Slot not found.');
  return db.$transaction(async tx => {
    await lockVenue(tx, initial.venueId);
    const slot = await tx.bookingSlot.findUniqueOrThrow({
      where: { id: slotId }, include: { reservation: true, _count: { select: { bookings: true } }, venue: { include: { hours: true } } },
    });
    if (slot.reservation || slot.startAt <= new Date()) fail(409, 'Only future unreserved slots can be changed.');
    if ((remove || body.startAt || body.endAt) && slot._count.bookings) fail(409, 'This slot has booking history.');
    if (remove) {
      await tx.bookingSlot.delete({ where: { id: slotId } });
      await audit(tx, actorId, 'slot.delete', slotId);
      return null;
    }
    const startAt = body.startAt ? slotTime(body.startAt, slot.venue.timezone) : slot.startAt;
    const endAt = body.endAt ? slotTime(body.endAt, slot.venue.timezone) : slot.endAt;
    if (body.startAt || body.endAt) {
      validateInterval(slot.venue, startAt, endAt);
      await noOverlap(tx, slot.venueId, startAt, endAt, slotId);
    }
    const row = await tx.bookingSlot.update({ where: { id: slotId }, data: { startAt, endAt, blocked: body.blocked } });
    await audit(tx, actorId, 'slot.update', slotId);
    return presentSlot({ ...row, reservation: null });
  }, readCommitted);
}
