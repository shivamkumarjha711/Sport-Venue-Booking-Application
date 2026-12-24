import { useState, type FormEvent } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { CalendarPlus, Plus } from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AdminHeading } from './Admin';
import { api, queryClient } from './api';
import { fullDate, localDate, minuteLabel, timeRange, type Hours, type Page, type Slot, type Venue } from './model';
import { Back, DateField, Empty, ErrorState, Modal, Notice, Pending, Status } from './ui';
import { useSports } from './Venues';

const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
function parseMinutes(value: string) {
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}
function toInput(instant: string, zone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(instant));
  const get = (name: string) => parts.find(part => part.type === name)?.value;
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
}
type Schedule = Hours & { enabled: boolean };

function VenueForm({ venue }: { venue?: Venue }) {
  const sports = useSports();
  const navigate = useNavigate();
  const [hours, setHours] = useState<Schedule[]>(weekdays.map((_, index) => {
    const weekday = index + 1;
    const existing = venue?.hours.find(row => row.weekday === weekday);
    return { weekday, opens: existing?.opens ?? 420, closes: existing?.closes ?? 1320, enabled: venue ? Boolean(existing) : true };
  }));
  function update(index: number, value: Partial<Schedule>) {
    setHours(rows => rows.map((row, current) => current === index ? { ...row, ...value } : row));
  }
  const mutation = useMutation({
    mutationFn: (data: unknown) => api<Venue>(venue ? `/admin/venues/${venue.id}` : '/admin/venues', venue ? 'PATCH' : 'POST', { data }),
    onSuccess: saved => {
      for (const key of ['admin-venues', 'venues', 'venue', 'admin-dashboard']) void queryClient.invalidateQueries({ queryKey: [key] });
      queryClient.setQueryData(['admin-venue', saved.id], saved);
      navigate('/admin/venues');
    },
  });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const get = (key: string) => String(data.get(key) ?? '').trim();
    mutation.mutate({
      name: get('name'), sportId: get('sportId'), location: get('location'), address: get('address'),
      description: get('description'), rate: get('rate'), timezone: get('timezone'), active: data.has('active'),
      images: get('images').split(/\r?\n/).map(line => line.trim()).filter(Boolean),
      amenities: get('amenities').split(',').map(item => item.trim()).filter(Boolean),
      hours: hours.filter(row => row.enabled).map(({ weekday, opens, closes }) => ({ weekday, opens, closes })),
    });
  }
  return <form className="panel form-panel stack" onSubmit={submit}>
    <div className="form-grid">
      <label className="field"><span>Venue name</span><input name="name" required minLength={2} maxLength={120} defaultValue={venue?.name}/></label>
      <label className="field"><span>Sport</span><select name="sportId" defaultValue={venue?.sportId ?? ''} required key={String(sports.isSuccess)}>
        <option value="">Select a sport</option>{sports.data?.map(sport => <option key={sport.id} value={sport.id}>{sport.name}</option>)}
      </select></label>
      <label className="field"><span>Location</span><input name="location" required minLength={2} maxLength={100} defaultValue={venue?.location}/></label>
      <label className="field"><span>Address</span><input name="address" required minLength={4} maxLength={250} defaultValue={venue?.address}/></label>
      <label className="field"><span>Hourly rate (₹)</span><input name="rate" required type="number" min="0.01" max="99999999.99" step="0.01" defaultValue={venue?.rate}/></label>
      <label className="field"><span>Timezone (IANA)</span><input name="timezone" required maxLength={80} defaultValue={venue?.timezone ?? 'Asia/Kolkata'}/></label>
      <label className="field"><span>Description</span><textarea name="description" required minLength={10} maxLength={4000} rows={4} defaultValue={venue?.description}/></label>
      <label className="field"><span>Image URLs (one per line)</span><textarea name="images" rows={4} defaultValue={venue?.images.map(image => image.url).join('\n')}/></label>
      <label className="field"><span>Amenities (comma separated)</span><input name="amenities" placeholder="Parking, Drinking water" defaultValue={venue?.amenities.map(({ amenity }) => amenity.name).join(', ')}/></label>
      <label className="check"><input type="checkbox" name="active" defaultChecked={venue?.active ?? true}/> Visible to customers</label>
    </div>
    {sports.isError && <ErrorState error={sports.error} retry={sports.refetch}/>}
    <h2>Operating hours</h2>
    <div className="schedule">{hours.map((row, index) => <div key={row.weekday} className="schedule-row">
      <label className="check"><input type="checkbox" checked={row.enabled} onChange={event => update(index, { enabled: event.target.checked })}/>{weekdays[index]}</label>
      <input type="time" aria-label={`${weekdays[index]} opening time`} disabled={!row.enabled} required
        value={minuteLabel(row.opens)} onChange={event => { if (event.target.value) update(index, { opens: parseMinutes(event.target.value) }); }}/>
      <input type="time" aria-label={`${weekdays[index]} closing time`} disabled={!row.enabled || row.closes === 1440} required
        value={minuteLabel(row.closes % 1440)} onChange={event => { if (event.target.value) update(index, { closes: parseMinutes(event.target.value) }); }}/>
      <label className="check"><input type="checkbox" aria-label={`${weekdays[index]} closes at midnight`} disabled={!row.enabled} checked={row.closes === 1440}
        onChange={event => update(index, { closes: event.target.checked ? 1440 : 1320 })}/> Midnight</label>
    </div>)}</div>
    {mutation.isError && <ErrorState error={mutation.error}/>}
    <div className="action-row"><button className="btn primary" disabled={mutation.isPending || !sports.isSuccess || !hours.some(row => row.enabled)}>
      {mutation.isPending ? 'Saving…' : venue ? 'Save venue' : 'Create venue'}</button><Link className="btn secondary" to="/admin/venues">Cancel</Link></div>
  </form>;
}
export function AdminVenueEdit() {
  const { venueId } = useParams();
  const query = useQuery({ queryKey: ['admin-venue', venueId], queryFn: () => api<Venue>(`/admin/venues/${venueId}`), enabled: Boolean(venueId) });
  return <><Back to="/admin/venues">All venues</Back><AdminHeading title={venueId ? 'Edit venue' : 'Add venue'}/>
    {venueId && query.isPending && <Pending/>}{query.isError && <ErrorState error={query.error} retry={query.refetch}/>}
    {(!venueId || query.data) && <VenueForm key={venueId ?? 'new'} venue={query.data}/>}</>;
}

type SlotDialog = 'single' | 'bulk' | Slot;
function SlotForm({ venue, mode, date, close, saved }: { venue: Venue; mode: SlotDialog; date: string; close: () => void; saved: (message: string) => void }) {
  const bulk = mode === 'bulk';
  const editing = typeof mode === 'object' ? mode : null;
  const today = localDate(venue.timezone);
  const mutation = useMutation({
    mutationFn: (data: unknown) => api<{ count: number }>(editing ? `/admin/slots/${editing.id}` : `/admin/venues/${venue.id}/slots${bulk ? '/bulk' : ''}`,
      editing ? 'PATCH' : 'POST', { data }),
    onSuccess: result => saved(editing ? 'Slot updated.' : `${result.count} ${result.count === 1 ? 'slot' : 'slots'} created.`),
  });
  return <Modal title={editing ? 'Edit slot' : bulk ? 'Generate slots' : 'Create slot'} close={close}>
    <p className="muted">Times use {venue.timezone}.</p>
    <form className="stack" onSubmit={event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      mutation.mutate(bulk ? { date: data.get('date'), endDate: data.get('endDate'), duration: Number(data.get('duration')) } :
        { startAt: data.get('startAt'), endAt: data.get('endAt') });
    }}>
      {bulk ? <>
        <label className="field"><span>First date</span><input type="date" min={today} name="date" required defaultValue={date}/></label>
        <label className="field"><span>Last date</span><input type="date" min={today} name="endDate" required defaultValue={date}/></label>
        <label className="field"><span>Slot duration (minutes)</span><input type="number" min={15} max={240} name="duration" required defaultValue={60}/></label>
      </> : <>
        <label className="field"><span>Start time</span><input type="datetime-local" min={today + 'T00:00'} name="startAt" required
          defaultValue={editing ? toInput(editing.startAt, venue.timezone) : date + 'T08:00'}/></label>
        <label className="field"><span>End time</span><input type="datetime-local" min={today + 'T00:00'} name="endAt" required
          defaultValue={editing ? toInput(editing.endAt, venue.timezone) : date + 'T09:00'}/></label>
      </>}
      {mutation.isError && <ErrorState error={mutation.error}/>}
      <button className="btn primary" disabled={mutation.isPending}>{mutation.isPending ? 'Saving…' : editing ? 'Save slot' : bulk ? 'Generate slots' : 'Create slot'}</button>
    </form>
  </Modal>;
}
export function AdminSlots() {
  const [params, setParams] = useSearchParams();
  const [mode, setMode] = useState<SlotDialog>();
  const [notice, setNotice] = useState('');
  const options = useQuery({ queryKey: ['admin-venues', 'options'], queryFn: () => api<Page<Venue>>('/admin/venues', 'GET', { params: { limit: 100 } }) });
  const venueId = params.get('venueId') ?? options.data?.items[0]?.id;
  const venueQuery = useQuery({
    queryKey: ['admin-venue', venueId], queryFn: () => api<Venue>(`/admin/venues/${venueId}`), enabled: Boolean(venueId),
  });
  const venue = venueQuery.data;
  const day = params.get('date') ?? localDate(venue?.timezone);
  const endDate = params.get('endDate') ?? '';
  const slots = useQuery({ queryKey: ['admin-slots', venueId, day, endDate], enabled: Boolean(venueId && day),
    queryFn: () => api<Slot[]>(`/admin/venues/${venueId}/slots`, 'GET', { params: { date: day, endDate: endDate || undefined } }) });
  function changed(message: string) {
    setNotice(message); setMode(undefined);
    for (const key of ['admin-slots', 'slots', 'venues']) void queryClient.invalidateQueries({ queryKey: [key] });
  }
  function update(key: string, value: string) {
    setNotice('');
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    if (key === 'venueId') { next.delete('date'); next.delete('endDate'); }
    setParams(next);
  }
  const mutation = useMutation({
    mutationFn: ({ slot, remove }: { slot: Slot; remove?: boolean }) => api(`/admin/slots/${slot.id}`, remove ? 'DELETE' : 'PATCH',
      remove ? {} : { data: { blocked: !slot.blocked } }),
    onSuccess: (_result, { slot, remove }) => changed(remove ? 'Slot deleted.' : slot.blocked ? 'Slot unblocked.' : 'Slot blocked.'),
  });
  const firstDate = day >= localDate(venue?.timezone) ? day : localDate(venue?.timezone);
  return <>
    <AdminHeading title="Slots" text="Schedule times, block availability and review existing slots."/>
    <section className="panel admin-filter">
      <label className="field"><span>Venue</span><select value={venueId ?? ''} onChange={event => update('venueId', event.target.value)}>
        {!options.data?.items.length && <option value="">No venues</option>}
        {venue && !options.data?.items.some(item => item.id === venue.id) && <option value={venue.id}>{venue.name}</option>}
        {options.data?.items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      <DateField label="First date" value={day} onChange={value => update('date', value)}/>
      <DateField label="Last date (optional)" value={endDate} min={day} onChange={value => update('endDate', value)}/>
      <div className="action-row"><button className="btn primary" disabled={!venue} onClick={() => setMode('single')}><Plus size={16}/> Add slot</button>
        <button className="btn secondary" disabled={!venue} onClick={() => setMode('bulk')}><CalendarPlus size={16}/> Generate slots</button></div>
    </section>
    {notice && <Notice>{notice}</Notice>}
    {options.isError && <ErrorState error={options.error} retry={options.refetch}/>}
    {venueQuery.isError && <ErrorState error={venueQuery.error} retry={venueQuery.refetch}/>}
    {mutation.isError && <ErrorState error={mutation.error}/>}
    {(options.isPending || (venueId && slots.isPending)) && <Pending/>}
    {slots.isError && <ErrorState error={slots.error} retry={slots.refetch}/>}
    {slots.data?.length === 0 && <Empty title="No slots scheduled for this range."/>}
    {venue && !!slots.data?.length && <div className="panel table-scroll"><table><thead><tr><th>Date</th><th>Time ({venue.timezone})</th><th>Status</th><th>Actions</th></tr></thead>
      <tbody>{slots.data.map(slot => <tr key={slot.id}>
        <td>{fullDate(slot.startAt, venue.timezone)}</td><td>{timeRange(slot, venue.timezone)}</td><td><Status status={slot.status}/></td>
        <td>{(slot.status === 'AVAILABLE' || slot.status === 'BLOCKED') && <div className="action-row">
          <button className="btn secondary small" onClick={() => setMode(slot)}>Edit</button>
          <button className="btn secondary small" disabled={mutation.isPending} onClick={() => mutation.mutate({ slot })}>{slot.blocked ? 'Unblock' : 'Block'}</button>
          <button className="btn secondary small" disabled={mutation.isPending} onClick={() => {
            if (window.confirm('Delete this slot?')) mutation.mutate({ slot, remove: true });
          }}>Delete</button></div>}</td>
      </tr>)}</tbody></table></div>}
    {venue && mode && <SlotForm venue={venue} mode={mode} date={firstDate} close={() => setMode(undefined)} saved={changed}/>}
  </>;
}
