import { useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowRight, CalendarDays, ClipboardList, LayoutDashboard, MapPin, Plus, Users } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, queryClient } from './api';
import { CancelBooking } from './Bookings';
import { fullDate, money, timeRange, type Booking, type Page, type User, type Venue } from './model';
import { Empty, ErrorState, Pagination, Pending, Status, VenuePhoto } from './ui';

export type Member = User & { _count: { bookings: number } };
type Dashboard = {
  venues: number; activeVenues: number; users: number; bookings: number; upcoming: number; completed: number; cancelled: number;
  bookingValue: string; recent: Booking[]; trend: { day: string; count: number }[]; venueStats: { id: string; name: string; count: number }[];
};
type Search = Record<string, string>;
function useTable<T>(route: string, key: string) {
  const [search, setSearch] = useSearchParams();
  const filterKey = search.toString();
  const query = useQuery({ queryKey: [key, filterKey],
    queryFn: () => api<Page<T>>(route, 'GET', { params: new URLSearchParams(filterKey) }) });
  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values: Search = {};
    for (const [name, value] of new FormData(event.currentTarget)) if (typeof value === 'string' && value.trim()) values[name] = value.trim();
    setSearch(values);
  }
  function setPage(page: number) {
    const next = new URLSearchParams(search);
    next.set('page', String(page));
    setSearch(next);
  }
  return { query, search, filterKey, apply, setPage };
}
export function AdminHeading({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
  return <div className="page-heading row-between"><div><h1>{title}</h1>{text && <p>{text}</p>}</div>{children}</div>;
}

export function AdminDashboard() {
  const query = useQuery({ queryKey: ['admin-dashboard'], queryFn: () => api<Dashboard>('/admin/dashboard') });
  const data = query.data;
  const max = Math.max(1, ...(data?.trend.map(day => day.count) ?? []));
  const metrics = data ? [
    ['Total venues', data.venues, MapPin], ['Active venues', data.activeVenues, MapPin], ['Customers', data.users, Users],
    ['Total bookings', data.bookings, ClipboardList], ['Upcoming', data.upcoming, CalendarDays], ['Completed', data.completed, CalendarDays],
    ['Cancelled', data.cancelled, CalendarDays], ['Confirmed booking value', money(data.bookingValue), LayoutDashboard],
  ] as const : [];
  return <>
    <AdminHeading title="Dashboard" text="Track venue activity and reservations."/>
    {query.isPending && <Pending/>}{query.isError && <ErrorState error={query.error} retry={query.refetch}/>}
    {data && <>
      <div className="metrics">{metrics.map(([label, amount, Icon]) => <article className="panel metric" key={label}>
        <span className="feature-icon"><Icon size={18}/></span><strong>{amount}</strong><span>{label}</span></article>)}</div>
      <div className="admin-charts">
        <section className="panel form-panel"><h2>Booking trend</h2><p className="muted">Reservations created over the last 14 days (UTC)</p>
          <div className="chart">{data.trend.map(day => <div className="chart-column" key={day.day} title={`${day.day}: ${day.count} bookings`} aria-label={`${day.day}: ${day.count} bookings`}>
            <div className="chart-track"><progress max={max} value={day.count} aria-label={`Bookings on ${day.day}`}/></div><small>{day.day.slice(8)}</small></div>)}</div>
        </section>
        <section className="panel form-panel"><h2>Top venues</h2><dl className="detail-list">
          {data.venueStats.length ? data.venueStats.slice(0, 5).map(venue => <div key={venue.id}><dt>{venue.name}</dt><dd>{venue.count}</dd></div>) : <div><dt>No venues</dt><dd>0</dd></div>}
        </dl></section>
      </div>
      <section className="panel table-panel"><div className="row-between table-heading"><h2>Recent bookings</h2><Link className="text-link" to="/admin/bookings">View all <ArrowRight size={15}/></Link></div>
        <BookingTable items={data.recent}/></section>
    </>}
  </>;
}

function BookingTable({ items, onCancel }: { items: Booking[]; onCancel?: (booking: Booking) => void }) {
  if (!items.length) return <Empty title="No bookings found."/>;
  return <div className="table-scroll"><table><thead><tr><th>Reference</th><th>Customer</th><th>Venue</th><th>Slot</th><th>Amount</th><th>Status</th><th>Actions</th></tr></thead><tbody>
    {items.map(booking => <tr key={booking.id}>
      <td><Link className="text-link" to={`/admin/bookings/${booking.id}`}>{booking.reference}</Link></td>
      <td>{booking.customerName}<small>{booking.customerEmail}</small></td>
      <td>{booking.slot.venue.name}<small>{booking.slot.venue.sport.name}</small></td>
      <td>{fullDate(booking.slot.startAt, booking.slot.venue.timezone)}<small>{timeRange(booking.slot, booking.slot.venue.timezone)}</small></td>
      <td>{money(booking.amount)}</td><td><Status status={booking.status}/></td>
      <td><div className="action-row"><Link className="btn secondary small" to={`/admin/bookings/${booking.id}`}>Details</Link>
        {booking.adminCanCancel && onCancel && <button className="btn secondary small" onClick={() => onCancel(booking)}>Cancel</button>}</div></td>
    </tr>)}
  </tbody></table></div>;
}

export function AdminBookings() {
  const { query, search, filterKey, apply, setPage } = useTable<Booking>('/admin/bookings', 'admin-bookings');
  const [cancel, setCancel] = useState<Booking>();
  const venues = useQuery({ queryKey: ['admin-venues', 'options'], queryFn: () => api<Page<Venue>>('/admin/venues', 'GET', { params: { limit: 100 } }) });
  return <>
    <AdminHeading title="Bookings" text="Search, review and cancel venue reservations."/>
    <form className="panel admin-filter" onSubmit={apply} key={filterKey}>
      <label className="field"><span>Search</span><input name="q" maxLength={100} placeholder="Reference, customer or email" defaultValue={search.get('q') ?? ''}/></label>
      <label className="field"><span>Venue</span><select name="venueId" defaultValue={search.get('venueId') ?? ''} key={String(venues.isSuccess)}>
        <option value="">All venues</option>{venues.data?.items.map(venue => <option key={venue.id} value={venue.id}>{venue.name}</option>)}
      </select></label>
      <label className="field"><span>Booking date (UTC)</span><input type="date" name="date" defaultValue={search.get('date') ?? ''}/></label>
      <label className="field"><span>Status</span><select name="status" defaultValue={search.get('status') ?? ''}>
        <option value="">All statuses</option><option value="upcoming">Upcoming</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option>
      </select></label>
      <label className="field"><span>Sort by</span><select name="sort" defaultValue={search.get('sort') ?? 'newest'}>
        <option value="newest">Newest</option><option value="oldest">Oldest</option><option value="start">Slot start</option><option value="amount">Highest amount</option>
      </select></label>
      {search.has('userId') && <input type="hidden" name="userId" value={search.get('userId') ?? ''}/>}
      <button className="btn primary">Apply filters</button>
      {search.has('userId') && <Link className="text-link" to="/admin/bookings">Clear user filter</Link>}
    </form>
    {query.isPending && <Pending/>}{query.isError && <ErrorState error={query.error} retry={query.refetch}/>}
    {query.data && <><section className="panel"><BookingTable items={query.data.items} onCancel={setCancel}/></section>
      <Pagination page={query.data.page} pages={query.data.pages} onPage={setPage}/></>}
    {cancel && <CancelBooking booking={cancel} admin close={() => setCancel(undefined)}/>}
  </>;
}

export function AdminVenues() {
  const { query, search, filterKey, apply, setPage } = useTable<Venue>('/admin/venues', 'admin-venues');
  const deactivate = useMutation({
    mutationFn: (id: string) => api(`/admin/venues/${id}`, 'DELETE'),
    onSuccess: () => { for (const key of ['admin-venues', 'admin-venue', 'venues', 'venue', 'admin-dashboard']) void queryClient.invalidateQueries({ queryKey: [key] }); },
  });
  return <>
    <AdminHeading title="Venues" text="Manage venue details, pricing and availability."><Link className="btn primary" to="/admin/venues/new"><Plus size={18}/> Add venue</Link></AdminHeading>
    <form className="panel admin-filter" onSubmit={apply} key={filterKey}>
      <label className="field"><span>Search venues</span><input name="q" maxLength={100} placeholder="Name or location" defaultValue={search.get('q') ?? ''}/></label><button className="btn primary">Search</button>
    </form>
    {deactivate.isError && <ErrorState error={deactivate.error}/>}
    {query.isPending && <Pending/>}{query.isError && <ErrorState error={query.error} retry={query.refetch}/>}
    {query.data?.items.length === 0 && <Empty title="No venues found."/>}
    {!!query.data?.items.length && <div className="panel table-scroll"><table>
      <thead><tr><th>Venue</th><th>Sport</th><th>Location</th><th>Hourly rate</th><th>Status</th><th>Actions</th></tr></thead>
      <tbody>{query.data.items.map(venue => <tr key={venue.id}>
        <td><div className="table-venue"><VenuePhoto images={venue.images} name={venue.name}/><strong>{venue.name}</strong></div></td>
        <td>{venue.sport.name}</td><td>{venue.location}</td><td>{money(venue.rate)}</td><td><Status status={venue.active ? 'ACTIVE' : 'INACTIVE'}/></td>
        <td><div className="action-row">
          <Link className="btn secondary small" to={`/admin/venues/${venue.id}/edit`}>Edit</Link>
          <Link className="btn secondary small" to={`/admin/slots?venueId=${venue.id}`}>Slots</Link>
          {venue.active && <button className="btn secondary small" disabled={deactivate.isPending} onClick={() => {
            if (window.confirm(`Deactivate ${venue.name}?`)) deactivate.mutate(venue.id);
          }}>Deactivate</button>}</div></td>
      </tr>)}</tbody></table></div>}
    {query.data && <Pagination page={query.data.page} pages={query.data.pages} onPage={setPage}/>}
  </>;
}

export function AdminUsers() {
  const { query, search, filterKey, apply, setPage } = useTable<Member>('/admin/users', 'admin-users');
  return <>
    <AdminHeading title="Users" text="View registered accounts and their booking activity."/>
    <form className="panel admin-filter" onSubmit={apply} key={filterKey}>
      <label className="field"><span>Search accounts</span><input name="q" maxLength={100} placeholder="Name or email" defaultValue={search.get('q') ?? ''}/></label><button className="btn primary">Search</button>
    </form>
    {query.isPending && <Pending/>}{query.isError && <ErrorState error={query.error} retry={query.refetch}/>}
    {query.data?.items.length === 0 && <Empty title="No accounts found."/>}
    {!!query.data?.items.length && <div className="panel table-scroll"><table>
      <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Joined</th><th>Bookings</th></tr></thead>
      <tbody>{query.data.items.map(user => <tr key={user.id}>
        <td><strong>{user.name}</strong></td><td>{user.email}</td><td><Status status={user.role}/></td>
        <td>{new Date(user.createdAt).toLocaleDateString()}</td><td><Link className="text-link" to={`/admin/bookings?userId=${user.id}`}>{user._count.bookings} bookings <ArrowRight size={14}/></Link></td>
      </tr>)}</tbody></table></div>}
    {query.data && <Pagination page={query.data.page} pages={query.data.pages} onPage={setPage}/>}
  </>;
}
