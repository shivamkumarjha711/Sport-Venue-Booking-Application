import { useEffect, useRef, type ReactNode } from 'react';
import { Activity, AlertCircle, ArrowLeft, ArrowRight, CalendarDays, ChevronLeft, ChevronRight, SearchX, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { message } from './api';

export function Brand() {
  return <Link className="brand" to="/" aria-label="PlaySlot home"><span className="brand-mark"><Activity size={20} strokeWidth={2.6} /></span>Play<span>Slot</span></Link>;
}
export function Pending({ label = 'Loading…' }: { label?: string }) {
  return <div className="state" role="status"><span className="spinner" />{label}</div>;
}
export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  return <div className="state state-error" role="alert"><AlertCircle size={23} /><span>{message(error)}</span>
    {retry && <button className="btn secondary small" onClick={retry}>Try again</button>}</div>;
}
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="state"><SearchX size={26} /><strong>{title}</strong>{children}</div>;
}
export function Back({ to, children }: { to: string; children: ReactNode }) {
  return <Link className="back-link" to={to}><ArrowLeft size={16} />{children}</Link>;
}
export function Pagination({ page, pages, onPage }: { page: number; pages: number; onPage: (page: number) => void }) {
  if (pages < 2 && page === 1) return null;
  return <nav className="pagination" aria-label="Pagination">
    <button className="btn secondary small" onClick={() => onPage(page - 1)} disabled={page <= 1}><ChevronLeft size={16} /> Previous</button>
    <span>Page {page} of {Math.max(1, pages)}</span>
    <button className="btn secondary small" onClick={() => onPage(page + 1)} disabled={page >= pages}>Next <ChevronRight size={16} /></button>
  </nav>;
}
export function Status({ status }: { status: string }) {
  return <span className={`status status-${status.toLowerCase()}`}><span aria-hidden="true" />{status.toLowerCase()}</span>;
}
export function DateField({ label = 'Date', value, min, onChange }: { label?: string; value: string; min?: string; onChange: (date: string) => void }) {
  return <label className="field"><span><CalendarDays size={15} />{label}</span><input aria-label={label} type="date" value={value} min={min} onChange={event => onChange(event.target.value)} /></label>;
}
export function Modal({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return <dialog ref={dialog} className="modal" aria-label={title} onCancel={event => { event.preventDefault(); close(); }}>
    <div className="row-between"><h2>{title}</h2><button className="icon-btn" aria-label="Close dialog" onClick={close}><X size={20}/></button></div>
    {children}
  </dialog>;
}
export function Notice({ children }: { children: ReactNode }) {
  return <div className="notice" role="status">{children}</div>;
}
export function PageMessage({ title, text }: { title: string; text: string }) {
  return <section className="container page message-page"><h1>{title}</h1><p>{text}</p><Link className="btn primary" to="/">Back to home <ArrowRight size={16}/></Link></section>;
}
export function SkeletonGrid() {
  return <div className="venue-grid" role="status" aria-label="Loading venues">
    {[1, 2, 3].map(item => <div key={item} className="skeleton venue-skeleton" />)}
  </div>;
}
export function VenuePhoto({ images, name, className = '', eager = false }: {
  images: { url: string }[]; name: string; className?: string; eager?: boolean;
}) {
  return images[0] ? <img className={className} src={images[0].url} alt={name} loading={eager ? 'eager' : 'lazy'}
    onError={event => { if (event.currentTarget.getAttribute('src') !== '/images/hero.jpg') event.currentTarget.src = '/images/hero.jpg'; }} /> :
    <div className={`photo-fallback ${className}`} aria-label="Venue photo unavailable"><Activity size={28}/></div>;
}
