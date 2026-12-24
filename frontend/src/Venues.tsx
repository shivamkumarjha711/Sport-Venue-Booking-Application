import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CalendarDays, CircleDot, Clock3, Crosshair, MapPin, Search, SlidersHorizontal, Trophy, Volleyball, Zap } from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, useAuth } from './api';
import { estimatedPrice, fullDate, localDate, minuteLabel, money, timeRange, type Page, type Slot, type Sport, type Venue } from './model';
import { Back, DateField, Empty, ErrorState, Pagination, Pending, SkeletonGrid, Status, VenuePhoto } from './ui';

export const useSports = () => useQuery({ queryKey: ['sports'], queryFn: () => api<Sport[]>('/sports') });
const sportIcons = [CircleDot, Zap, Crosshair, Volleyball, Trophy, CircleDot, Volleyball];
const sportOrder = ['Football', 'Badminton', 'Cricket', 'Tennis', 'Basketball', 'Pickleball', 'Volleyball'];
const descriptions: Record<string, string> = { Football: 'Turf & pitches', Badminton: 'Indoor courts', Cricket: 'Nets & grounds',
  Tennis: 'Hard courts', Basketball: 'Indoor & outdoor', Pickleball: 'Indoor & outdoor', Volleyball: 'Sand & indoor' };

function VenueCard({ venue }: { venue: Venue }) {
  return <article className="venue-card">
    <Link to={`/venues/${venue.id}`} className="venue-photo" aria-label={`View ${venue.name}`}>
      <VenuePhoto images={venue.images} name={venue.name} />
      <span className="sport-tag">{venue.sport.name}</span>
    </Link>
    <div className="venue-body">
      <div className="row-between venue-title"><h3><Link to={`/venues/${venue.id}`}>{venue.name}</Link></h3>
        <span className="price">{money(venue.rate)}<small> / hr</small></span></div>
      <p className="location"><MapPin size={15}/>{venue.location}</p>
      <div className="amenities">{venue.amenities.slice(0, 3).map(({ amenity }) => <span key={amenity.id}>{amenity.name}</span>)}</div>
      <div className="row-between venue-foot">
        {venue.hasAvailability !== undefined && <span className={venue.hasAvailability ? 'available' : 'muted'}>{venue.hasAvailability ? 'Slots available' : 'No open slots'}</span>}
        <Link className="text-link" to={`/venues/${venue.id}`}>View details <ArrowRight size={15}/></Link>
      </div>
    </div>
  </article>;
}

function VenueGrid({ query, empty = 'No venues match your search.' }: {
  query: { isPending: boolean; isError: boolean; error: unknown; refetch: () => unknown; data?: Page<Venue> };
  empty?: string;
}) {
  if (query.isPending) return <SkeletonGrid/>;
  if (query.isError) return <ErrorState error={query.error} retry={query.refetch}/>;
  if (!query.data?.items.length) return <Empty title={empty}/>;
  return <div className="venue-grid">{query.data.items.map(venue => <VenueCard key={venue.id} venue={venue}/>)}</div>;
}

export function Home() {
  const sports = useSports();
  const venues = useQuery({ queryKey: ['venues', 'home'], queryFn: () => api<Page<Venue>>('/venues', 'GET', { params: { limit: 3 } }) });
  const navigate = useNavigate();
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams();
    for (const [key, value] of new FormData(event.currentTarget)) {
      if (typeof value === 'string' && value.trim()) params.set(key, value.trim());
    }
    if (params.has('date')) params.set('available', 'true');
    navigate(`/venues?${params}`);
  }
  return <>
    <section className="home-hero container">
      <div className="hero-image">
        <div className="hero-copy">
          <div className="hero-label"><span /> BOOK SPORTS VENUES</div>
          <h1>Find your game.<br/><em>Book your slot.</em></h1>
          <p>Discover courts, fields and turfs near you.<br className="desktop-only"/> Pick a time and get back to playing.</p>
        </div>
      </div>
      <form className="hero-search" onSubmit={search} aria-label="Search venues">
        <label><span><Volleyball size={17}/> Sport</span><select name="sportId" aria-label="Sport">
          <option value="">All sports</option>{sports.data?.map(sport => <option key={sport.id} value={sport.id}>{sport.name}</option>)}
        </select></label>
        <label><span><MapPin size={17}/> Location</span><input name="location" maxLength={100} placeholder="Neighbourhood or city" aria-label="Location"/></label>
        <label><span><CalendarDays size={17}/> Date</span><input name="date" type="date" min={localDate()} aria-label="Date"/></label>
        <button className="btn primary"><Search size={18}/> Find venues</button>
      </form>
    </section>
    <section className="container home-section">
      <div className="section-heading row-between"><div><h2>Play your sport</h2><p>Find the right venue for your next game.</p></div>
        <Link className="text-link" to="/venues">Browse all venues <ArrowRight size={17}/></Link></div>
      {sports.isError && <ErrorState error={sports.error} retry={sports.refetch}/>}
      {sports.isPending && <Pending label="Loading sports…"/>}
      <div className="sport-grid">
        {sportOrder.map((name, index) => {
          const sport = sports.data?.find(item => item.name === name);
          if (!sport) return null;
          const Icon = sportIcons[index];
          return <Link className="sport-tile" to={`/venues?sportId=${sport.id}`} key={sport.id}>
            <span className="sport-icon"><Icon size={22} strokeWidth={1.7}/></span><strong>{sport.name}</strong><small>{descriptions[name]}</small>
          </Link>;
        })}
      </div>
    </section>
    <section className="container home-section home-venues">
      <div className="section-heading row-between"><div><h2>Explore venues</h2><p>Pick a place to play and see what’s available.</p></div>
        <Link className="btn secondary" to="/venues">View all venues <ArrowRight size={16}/></Link></div>
      <VenueGrid query={venues} empty="Venues will appear as they’re added."/>
    </section>
  </>;
}

export function Discovery() {
  const [params, setParams] = useSearchParams();
  const sports = useSports();
  const filterKey = params.toString();
  const query = useQuery({ queryKey: ['venues', filterKey], queryFn: () => api<Page<Venue>>('/venues', 'GET', { params }) });
  const value = (key: string) => params.get(key) || '';
  function filters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = new URLSearchParams();
    for (const [key, value] of new FormData(event.currentTarget)) {
      if (typeof value === 'string' && value.trim()) next.set(key, value.trim());
    }
    setParams(next);
  }
  function page(number: number) {
    const next = new URLSearchParams(params);
    if (number > 1) next.set('page', String(number)); else next.delete('page');
    setParams(next);
    window.scrollTo({ top: 0 });
  }
  return <main className="container page">
    <div className="page-heading"><h1>Explore venues</h1><p>Find courts, turfs and spaces for your next game.</p></div>
    <form key={filterKey} onSubmit={filters} className="panel discovery-filters">
      <div className="filter-title"><SlidersHorizontal size={17}/> Filters</div>
      <div className="filter-grid">
        <label className="field"><span>Search venues</span><input name="q" placeholder="Name or location" maxLength={100} defaultValue={value('q')}/></label>
        <label className="field"><span>Sport</span><select name="sportId" defaultValue={value('sportId')} key={String(sports.isSuccess)}>
          <option value="">All sports</option>{sports.data?.map(sport => <option key={sport.id} value={sport.id}>{sport.name}</option>)}</select></label>
        <label className="field"><span>Location</span><input name="location" placeholder="Any location" maxLength={100} defaultValue={value('location')}/></label>
        <label className="field"><span>Date</span><input name="date" type="date" min={localDate()} defaultValue={value('date')}/></label>
        <label className="field"><span>Min ₹/hr</span><input name="min" type="number" min="0" max="99999999" step="0.01" defaultValue={value('min')}/></label>
        <label className="field"><span>Max ₹/hr</span><input name="max" type="number" min="0" max="99999999" step="0.01" defaultValue={value('max')}/></label>
        <label className="field"><span>Sort by</span><select name="sort" defaultValue={value('sort') || 'name'}>
          <option value="name">Name</option><option value="price_asc">Price low to high</option><option value="price_desc">Price high to low</option><option value="newest">Newest</option></select></label>
        <label className="check"><input type="checkbox" name="available" value="true" defaultChecked={value('available') === 'true'}/> Open slots only</label>
      </div>
      {sports.isError && <ErrorState error={sports.error} retry={sports.refetch}/>}
      <div className="action-row"><button className="btn primary"><Search size={16}/> Apply filters</button><button type="button" className="btn secondary" onClick={() => setParams({})}>Clear</button></div>
    </form>
    <div className="results-head" aria-live="polite">{query.data ? `${query.data.total} ${query.data.total === 1 ? 'venue' : 'venues'} found` : ''}</div>
    <VenueGrid query={query}/>
    {query.data && <Pagination page={query.data.page} pages={query.data.pages} onPage={page}/>}
  </main>;
}

export function useVenue(id: string | undefined) {
  return useQuery({ queryKey: ['venue', id], queryFn: () => api<Venue>(`/venues/${id}`), enabled: Boolean(id) });
}
export function useSlots(id: string | undefined, day: string) {
  return useQuery({
    queryKey: ['slots', id, day], queryFn: () => api<Slot[]>(`/venues/${id}/slots`, 'GET', { params: { date: day } }),
    enabled: Boolean(id && day), staleTime: 0, refetchInterval: 15_000,
  });
}

function VenueContent({ venue }: { venue: Venue }) {
  const [photo, setPhoto] = useState(0);
  const [selectedId, select] = useState('');
  const [day, setDay] = useState(localDate(venue.timezone));
  const minimum = localDate(venue.timezone);
  const slots = useSlots(venue.id, day && day >= minimum ? day : '');
  const { user } = useAuth();
  const selected = slots.data?.find(slot => slot.id === selectedId && slot.status === 'AVAILABLE');
  const checkout = selected ? `/checkout/${venue.id}?date=${day}&slot=${selected.id}` : '';
  return <main className="container page">
    <Back to="/venues">All venues</Back>
    <div className="page-heading detail-heading">
      <span className="inline-tag">{venue.sport.name}</span>
      <h1>{venue.name}</h1><p className="location"><MapPin size={17}/>{venue.address}</p>
    </div>
    <div className="detail-grid">
      <div className="detail-main">
        <div className="gallery"><VenuePhoto images={venue.images.slice(photo, photo + 1)} name={venue.name} eager/></div>
        {venue.images.length > 1 && <div className="thumbnails">{venue.images.map((image, index) =>
          <button key={image.id} type="button" onClick={() => setPhoto(index)} aria-label={`Show photo ${index + 1}`} aria-pressed={index === photo}>
            <img src={image.url} alt="" loading="lazy"/></button>)}</div>}
        <section className="panel info-panel"><h2>About this venue</h2><p>{venue.description}</p>
          <h3>Amenities</h3><div className="amenities">{venue.amenities.length ? venue.amenities.map(({ amenity }) => <span key={amenity.id}>{amenity.name}</span>) : <span>No amenities listed</span>}</div>
          <h3>Operating hours</h3><dl className="hours-list">{Array.from({ length: 7 }, (_, index) => {
            const row = venue.hours.find(hour => hour.weekday === index + 1);
            return <div key={index}><dt>{['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][index]}</dt>
              <dd>{row ? `${minuteLabel(row.opens)}–${minuteLabel(row.closes)}` : 'Closed'}</dd></div>;
          })}</dl>
        </section>
      </div>
      <aside className="panel slot-panel">
        <div className="row-between"><h2>Book this venue</h2><strong className="price">{money(venue.rate)}<small> / hr</small></strong></div>
        <DateField label="Booking date" value={day} min={minimum} onChange={date => { setDay(date); select(''); }}/>
        <h3>Time slots <span className="muted">{venue.timezone}</span></h3>
        {(!day || day < minimum) && <p className="muted">Select today or a future date.</p>}
        {day >= minimum && slots.isPending && <Pending label="Loading slots…"/>}
        {slots.isError && <ErrorState error={slots.error} retry={slots.refetch}/>}
        {slots.data?.length === 0 && <p className="muted">There are no slots scheduled for this date.</p>}
        <div className="slot-grid">{slots.data?.map(slot => <button key={slot.id} type="button"
          className={`slot-tile ${selected?.id === slot.id ? 'chosen' : ''}`} disabled={slot.status !== 'AVAILABLE'}
          onClick={() => select(slot.id)} aria-pressed={selected?.id === slot.id}>
          <strong>{timeRange(slot, venue.timezone)}</strong><Status status={slot.status}/>
        </button>)}</div>
        {selected && <div className="summary-mini"><span><Clock3 size={16}/>{fullDate(selected.startAt, venue.timezone)}</span>
          <strong>{money(estimatedPrice(venue, selected))}</strong></div>}
        {user?.role === 'ADMIN' ? <p className="muted">Sign in as a customer to book a slot.</p> :
          checkout ? <Link className="btn primary full" to={checkout}>Book now <ArrowRight size={17}/></Link> :
            <button type="button" className="btn primary full" disabled>Book now <ArrowRight size={17}/></button>}
      </aside>
    </div>
  </main>;
}
export function VenueDetail() {
  const { venueId } = useParams();
  const query = useVenue(venueId);
  if (query.isPending) return <Pending label="Loading venue…"/>;
  if (query.isError) return <main className="container page"><Back to="/venues">All venues</Back><ErrorState error={query.error} retry={query.refetch}/></main>;
  return <VenueContent key={query.data.id} venue={query.data}/>;
}
