export type User = { id: string; name: string; email: string; phone: string | null; role: 'ADMIN' | 'USER'; createdAt: string };
export type Sport = { id: string; name: string };
export type Hours = { weekday: number; opens: number; closes: number };
export type Venue = {
  id: string; name: string; sport: Sport; sportId: string; location: string; address: string; description: string;
  rate: string; timezone: string; active: boolean; hasAvailability?: boolean;
  images: { id: string; url: string }[]; amenities: { amenity: { id: string; name: string } }[]; hours: Hours[];
};
export type Slot = { id: string; venueId: string; startAt: string; endAt: string; blocked: boolean;
  status: 'AVAILABLE' | 'BOOKED' | 'BLOCKED' | 'EXPIRED' };
export type Booking = {
  id: string; reference: string; userId: string; amount: string; status: 'CONFIRMED' | 'CANCELLED' | 'COMPLETED';
  customerName: string; customerEmail: string; customerPhone: string; createdAt: string; cancelReason: string | null;
  cancelledAt: string | null; canCancel: boolean; adminCanCancel: boolean;
  slot: { id: string; startAt: string; endAt: string; venue: Venue };
};
export type Page<T> = { items: T[]; total: number; page: number; limit: number; pages: number };
const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2, minimumFractionDigits: 0 });
export const money = (amount: string | number) => rupees.format(Number(amount));
export const localDate = (zone = 'Asia/Kolkata') => new Intl.DateTimeFormat('en-CA', { timeZone: zone,
  year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
export const fullDate = (instant: string, timezone: string) => new Intl.DateTimeFormat('en-IN', { dateStyle: 'full', timeZone: timezone }).format(new Date(instant));
export const clockTime = (instant: string, timezone: string) => new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: timezone }).format(new Date(instant));
export const timeRange = (slot: { startAt: string; endAt: string }, timezone: string) => `${clockTime(slot.startAt, timezone)} – ${clockTime(slot.endAt, timezone)}`;
export const minuteLabel = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
export const estimatedPrice = (venue: Venue, slot: Slot) => Number(venue.rate) *
  (new Date(slot.endAt).getTime() - new Date(slot.startAt).getTime()) / 3_600_000;
