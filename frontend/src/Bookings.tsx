import { useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { ArrowRight, CalendarDays, CheckCircle2, Clock3, MapPin } from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { api, isStatus, queryClient, useAuth } from './api';
import { FieldError, phone } from './Account';
import { estimatedPrice, fullDate, money, timeRange, type Booking, type Page, type Slot, type Venue } from './model';
import { Back, Empty, ErrorState, Modal, Pagination, Pending, Status, VenuePhoto } from './ui';
import { useSlots, useVenue } from './Venues';

const customer = z.object({ customerName: z.string().trim().min(2, 'Enter your name.').max(100),
  customerEmail: z.email('Enter a valid email address.').max(254), customerPhone: phone });

function BookingSummary({ venue, slot, total }: { venue: Venue; slot: { startAt: string; endAt: string }; total: string | number }) {
  return <aside className="panel summary-panel">
    <VenuePhoto images={venue.images} name={venue.name}/>
    <h2>{venue.name}</h2><p className="location"><MapPin size={16}/>{venue.address}</p>
    <div className="summary-line"><CalendarDays size={17}/>{fullDate(slot.startAt, venue.timezone)}</div>
    <div className="summary-line"><Clock3 size={17}/>{timeRange(slot, venue.timezone)} <small>{venue.timezone}</small></div>
    <div className="row-between summary-total"><span>Total</span><strong>{money(total)}</strong></div>
  </aside>;
}
function CheckoutForm({ venue, slot }: { venue: Venue; slot: Slot }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const idempotency = useRef<{ body: string; key: string } | null>(null);
  const form = useForm<z.infer<typeof customer>>({
    resolver: zodResolver(customer),
    defaultValues: { customerName: user?.name, customerEmail: user?.email, customerPhone: user?.phone ?? '' },
  });
  const mutation = useMutation({
    mutationFn: (values: z.infer<typeof customer>) => {
      const data = { ...values, venueId: venue.id, slotId: slot.id };
      const body = JSON.stringify(data);
      if (idempotency.current?.body !== body) idempotency.current = { body, key: crypto.randomUUID() };
      return api<Booking>('/bookings', 'POST', { data, headers: { 'Idempotency-Key': idempotency.current.key } });
    },
    onSuccess: booking => {
      queryClient.setQueryData(['booking', user?.id, booking.id], booking);
      void queryClient.invalidateQueries({ queryKey: ['bookings'] });
      void queryClient.invalidateQueries({ queryKey: ['venues'] });
      void queryClient.invalidateQueries({ queryKey: ['slots', venue.id] });
      navigate(`/bookings/${booking.id}/confirmation`, { replace: true });
    },
    onError: error => {
      if (isStatus(error, 409)) {
        void queryClient.invalidateQueries({ queryKey: ['slots', venue.id] });
        void queryClient.invalidateQueries({ queryKey: ['venues'] });
      }
    },
  });
  return <div className="detail-grid">
    <section className="panel form-panel"><h2>Customer details</h2><p className="muted">Confirm the contact details for your reservation.</p>
      <form className="stack" noValidate onSubmit={form.handleSubmit(values => mutation.mutate(values))}>
        <label className="field"><span>Full name</span><input autoComplete="name" {...form.register('customerName')}/><FieldError error={form.formState.errors.customerName?.message}/></label>
        <label className="field"><span>Email address</span><input type="email" autoComplete="email" {...form.register('customerEmail')}/><FieldError error={form.formState.errors.customerEmail?.message}/></label>
        <label className="field"><span>Phone number</span><input type="tel" autoComplete="tel" {...form.register('customerPhone')}/><FieldError error={form.formState.errors.customerPhone?.message}/></label>
        {mutation.isError && <ErrorState error={mutation.error}/>}
        <button className="btn primary" disabled={mutation.isPending || slot.status !== 'AVAILABLE'}>{mutation.isPending ? 'Booking…' : 'Confirm booking'} <ArrowRight size={17}/></button>
      </form>
    </section>
    <BookingSummary venue={venue} slot={slot} total={estimatedPrice(venue, slot)}/>
  </div>;
}

export function Checkout() {
  const { venueId } = useParams();
  const [params] = useSearchParams();
  const day = params.get('date') ?? '';
  const venue = useVenue(venueId);
  const slots = useSlots(venue.data?.id, day);
  const slot = slots.data?.find(slot => slot.id === params.get('slot'));
  return <main className="container page">
    <Back to={venueId ? `/venues/${venueId}` : '/venues'}>Back to venue</Back>
    <div className="page-heading"><h1>Review your booking</h1></div>
    {(venue.isPending || (day && slots.isPending)) && <Pending/>}
    {(venue.isError || slots.isError) && <ErrorState error={venue.error || slots.error} retry={venue.isError ? venue.refetch : slots.refetch}/>}
    {(!day || (slots.isSuccess && slot?.status !== 'AVAILABLE')) && <Empty title="This slot is no longer available."><Link className="text-link" to={`/venues/${venueId}`}>Choose another time <ArrowRight size={16}/></Link></Empty>}
    {venue.data && slot && <CheckoutForm venue={venue.data} slot={slot}/>}
  </main>;
}

export function CancelBooking({ booking, admin = false, close }: { booking: Booking; admin?: boolean; close: () => void }) {
  const [reason, setReason] = useState('');
  const { user } = useAuth();
  const mutation = useMutation({
    mutationFn: () => api<Booking>(`${admin ? '/admin' : ''}/bookings/${booking.id}/cancel`, 'PATCH', { data: { reason: reason.trim() } }),
    onSuccess: updated => {
      queryClient.setQueryData([admin ? 'admin-booking' : 'booking', user?.id, updated.id], updated);
      for (const key of ['bookings', 'admin-bookings', 'slots', 'admin-slots', 'admin-dashboard', 'venues']) void queryClient.invalidateQueries({ queryKey: [key] });
      close();
    },
  });
  return <Modal title="Cancel booking?" close={close}>
    <p>{booking.slot.venue.name} · {fullDate(booking.slot.startAt, booking.slot.venue.timezone)}</p>
    <form className="stack" onSubmit={event => { event.preventDefault(); mutation.mutate(); }}>
      <label className="field"><span>Cancellation reason</span><textarea autoFocus required minLength={2} maxLength={250} value={reason} onChange={event => setReason(event.target.value)}/></label>
      {mutation.isError && <ErrorState error={mutation.error}/>}
      <div className="action-row"><button type="button" className="btn secondary" onClick={close}>Keep booking</button>
        <button className="btn danger" disabled={mutation.isPending || reason.trim().length < 2}>Confirm cancellation</button></div>
    </form>
  </Modal>;
}

export function MyBookings() {
  const [params, setParams] = useSearchParams();
  const { user } = useAuth();
  const [target, setTarget] = useState<Booking>();
  const status = params.get('status') || '';
  const page = params.get('page') || '1';
  const query = useQuery({ queryKey: ['bookings', user?.id, status, page],
    queryFn: () => api<Page<Booking>>('/bookings/me', 'GET', { params: { status: status || undefined, page } }) });
  return <main className="container page">
    <div className="page-heading row-between"><div><h1>My bookings</h1><p>Manage upcoming reservations and view past games.</p></div><Link className="btn primary" to="/venues">Find a venue <ArrowRight size={17}/></Link></div>
    <nav className="tabs" aria-label="Booking status">{['', 'upcoming', 'completed', 'cancelled'].map(item =>
      <button key={item} aria-pressed={status === item} onClick={() => setParams(item ? { status: item } : {})}>{item || 'All bookings'}</button>)}</nav>
    {query.isPending && <Pending/>}
    {query.isError && <ErrorState error={query.error} retry={query.refetch}/>}
    {query.data?.items.length === 0 && <Empty title="No bookings here yet."/>}
    <div className="booking-list">{query.data?.items.map(booking => {
      const venue = booking.slot.venue;
      return <article className="panel booking-card" key={booking.id}>
        <VenuePhoto images={venue.images} name={venue.name}/>
        <div><span className="inline-tag">{venue.sport.name}</span><h2>{venue.name}</h2><p>{fullDate(booking.slot.startAt, venue.timezone)} · {timeRange(booking.slot, venue.timezone)}</p><p className="muted">{booking.reference}</p></div>
        <div className="booking-actions"><Status status={booking.status}/><strong>{money(booking.amount)}</strong>
          <Link className="text-link" to={`/bookings/${booking.id}`}>View details <ArrowRight size={15}/></Link>
          {booking.canCancel && <button className="btn secondary small" onClick={() => setTarget(booking)}>Cancel booking</button>}</div>
      </article>;
    })}</div>
    {query.data && <Pagination page={query.data.page} pages={query.data.pages} onPage={next => setParams({ ...(status ? { status } : {}), page: String(next) })}/>}
    {target && <CancelBooking booking={target} close={() => setTarget(undefined)}/>}
  </main>;
}

export function BookingDetail({ confirmation = false, admin = false }: { confirmation?: boolean; admin?: boolean }) {
  const { bookingId } = useParams();
  const { user } = useAuth();
  const [cancel, setCancel] = useState(false);
  const query = useQuery({ queryKey: [admin ? 'admin-booking' : 'booking', user?.id, bookingId],
    queryFn: () => api<Booking>(`${admin ? '/admin' : ''}/bookings/${bookingId}`) });
  const booking = query.data;
  return <main className="container page">
    <Back to={admin ? '/admin/bookings' : '/bookings'}>{admin ? 'All bookings' : 'My bookings'}</Back>
    {query.isPending && <Pending/>}
    {query.isError && <ErrorState error={query.error} retry={query.refetch}/>}
    {booking && <>
      <div className="page-heading">{confirmation && booking.status === 'CONFIRMED' && <span className="feature-icon"><CheckCircle2 size={24}/></span>}
        <h1>{confirmation && booking.status === 'CONFIRMED' ? 'You’re booked!' : 'Booking details'}</h1><p>Reference {booking.reference}</p></div>
      <div className="detail-grid">
        <section className="panel form-panel">
          <div className="row-between"><h2>Reservation</h2><Status status={booking.status}/></div>
          <dl className="detail-list">
            <div><dt>Sport</dt><dd>{booking.slot.venue.sport.name}</dd></div>
            <div><dt>Customer name</dt><dd>{booking.customerName}</dd></div>
            <div><dt>Email</dt><dd>{booking.customerEmail}</dd></div>
            <div><dt>Phone</dt><dd>{booking.customerPhone}</dd></div>
            {booking.cancelReason && <div><dt>Cancellation reason</dt><dd>{booking.cancelReason}</dd></div>}
          </dl>
          {(admin ? booking.adminCanCancel : booking.canCancel) && <button className="btn secondary" onClick={() => setCancel(true)}>Cancel booking</button>}
        </section>
        <BookingSummary venue={booking.slot.venue} slot={booking.slot} total={booking.amount}/>
      </div>
    </>}
    {booking && cancel && <CancelBooking booking={booking} admin={admin} close={() => setCancel(false)}/>}
  </main>;
}
