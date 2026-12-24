import { PrismaClient, type Role } from '@prisma/client';
import * as argon2 from 'argon2';
import { DateTime } from 'luxon';
import { z } from 'zod';

const db = new PrismaClient();
const credentials = z.object({
  SEED_ADMIN_EMAIL: z.email().transform(value => value.toLowerCase()),
  SEED_ADMIN_PASSWORD: z.string().min(12),
  SEED_USER_PASSWORD: z.string().min(12).optional(),
  SEED_DEMO: z.enum(['true', 'false']).default('false'),
}).parse(process.env);
const timezone = 'Asia/Kolkata';
const catalog = [
  ['The Green Arena', 'Football', 'Koramangala', 1200, 'football', 'A floodlit five-a-side turf with a quick surface and room along the sidelines for your squad.'],
  ['Smash House', 'Badminton', 'Indiranagar', 650, 'badminton', 'A bright indoor hall with cushioned flooring and clean sight lines for fast rallies.'],
  ['Boundary Cricket Club', 'Cricket', 'HSR Layout', 900, 'cricket', 'Dedicated batting lanes with full-length nets and an even surface for focused practice.'],
  ['Baseline Tennis Club', 'Tennis', 'Whitefield', 1100, 'tennis', 'A public hard court with clear markings, a shaded bench and an easy warm-up area.'],
  ['The Hardwood', 'Basketball', 'Jayanagar', 950, 'basketball', 'A regulation indoor court with a maple floor and space for drills, pickups and team practice.'],
  ['Dink District', 'Pickleball', 'Indiranagar', 800, 'pickleball', 'An outdoor court with a consistent bounce, a dedicated net and seating beside the baseline.'],
  ['Southside Turf', 'Football', 'JP Nagar', 1350, 'football', 'A neighbourhood small-sided pitch with perimeter netting for uninterrupted games.'],
  ['Rally Point', 'Badminton', 'Whitefield', 550, 'badminton', 'An indoor space with clear court lighting and cushioned flooring for singles or doubles.'],
  ['Off Stump Academy', 'Cricket', 'Sarjapur', 1000, 'cricket', 'Covered practice lanes with a long run-up and a separate area for kit and warm-ups.'],
  ['Open Court Tennis', 'Tennis', 'Koramangala', 1250, 'tennis', 'An outdoor hard court set back from the road with space behind both baselines.'],
  ['Hoop Yard', 'Basketball', 'HSR Layout', 850, 'basketball', 'An indoor court for full-court sessions, shooting practice and late evening pickups.'],
  ['Eastside Pickleball', 'Pickleball', 'Marathahalli', 750, 'pickleball', 'A bright outdoor pickleball court with generous run-off space and evening lighting.'],
] as const;

async function ensureUser(name: string, email: string, password: string, role: Role) {
  const found = await db.user.findUnique({ where: { email } });
  if (found && found.role !== role) throw new Error('Seed email already belongs to a different account role.');
  return found ?? db.user.create({ data: { name, email, password: await argon2.hash(password), role, phone: '+91 90000 12345' } });
}

async function seed() {
  for (const name of ['Football', 'Badminton', 'Cricket', 'Tennis', 'Basketball', 'Pickleball', 'Volleyball']) {
    await db.sport.upsert({ where: { name }, update: {}, create: { name } });
  }
  const admin = await ensureUser('PlaySlot Admin', credentials.SEED_ADMIN_EMAIL, credentials.SEED_ADMIN_PASSWORD, 'ADMIN');
  if (credentials.SEED_DEMO !== 'true') return;
  const password = z.string().min(12).parse(credentials.SEED_USER_PASSWORD);
  const user = await ensureUser('Maya Shah', 'maya@example.test', password, 'USER');
  await ensureUser('Arjun Rao', 'arjun@example.test', password, 'USER');
  const amenities = await Promise.all(['Parking', 'Changing rooms', 'Drinking water', 'Equipment rental', 'Floodlights'].map(name =>
    db.amenity.upsert({ where: { name }, update: {}, create: { name } })));
  const today = DateTime.now().setZone(timezone).startOf('day');
  for (const [index, item] of catalog.entries()) {
    const [name, sport, location, rate, image, description] = item;
    const venueId = 'playslotdemovenue' + String(index + 1).padStart(3, '0');
    const created = await db.venue.upsert({
      where: { id: venueId }, update: {},
      create: {
        id: venueId, name, sport: { connect: { name: sport } }, location,
        address: `${14 + index * 3} Sports Club Road, ${location}, Bengaluru`, rate, description, timezone,
        hours: { create: Array.from({ length: 7 }, (_, index) => ({ weekday: index + 1, opens: 420, closes: 1320 })) },
        images: { create: { url: `/images/${image}.jpg`, position: 0 } },
        amenities: { create: [amenities[0], amenities[1 + index % 4], amenities[1 + (index + 1) % 4]].map(amenity => ({ amenityId: amenity.id })) },
      },
    });
    const planned = [];
    for (let index = 0; index < 14; index++) {
      const day = today.plus({ days: index });
      for (const hour of [7, 8, 9, 16, 17, 18, 19, 20]) {
        const start = day.set({ hour });
        if (start.toMillis() <= Date.now()) continue;
        planned.push({ venueId, startAt: start.toJSDate(), endAt: start.plus({ hours: 1 }).toJSDate(),
          blocked: (index + hour) % 11 === 0 });
      }
    }
    if (!await db.bookingSlot.count({ where: { venueId } })) await db.bookingSlot.createMany({ data: planned });
    if (index < 3) {
      const reference = `PS-DEMO-HISTORY-${index + 1}`;
      if (await db.booking.findUnique({ where: { reference } })) continue;
      const start = today.minus({ days: index + 1 }).set({ hour: 17 });
      await db.$transaction(async tx => {
        const slot = await tx.bookingSlot.upsert({
          where: { venueId_startAt: { venueId, startAt: start.toJSDate() } }, update: {},
          create: { venueId, startAt: start.toJSDate(), endAt: start.plus({ hours: 1 }).toJSDate() },
        });
        const booking = await tx.booking.create({ data: {
          reference, userId: user.id, slotId: slot.id, amount: created.rate,
          customerName: user.name, customerEmail: user.email, customerPhone: user.phone!,
          createdAt: start.minus({ days: 2 }).toJSDate(),
          ...(index === 1 ? { status: 'CANCELLED', cancelledAt: start.minus({ days: 1 }).toJSDate(),
            cancelReason: 'Schedule changed', cancelledById: admin.id } : {}),
        } });
        if (booking.status === 'CONFIRMED') await tx.activeSlotReservation.create({ data: { slotId: slot.id, bookingId: booking.id } });
      });
    }
  }
  console.log('PlaySlot demo data seeded.');
}

try { await seed(); }
finally { await db.$disconnect(); }
