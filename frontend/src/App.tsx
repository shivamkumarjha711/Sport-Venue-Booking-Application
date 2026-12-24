import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { CalendarDays, CalendarRange, ChevronDown, LayoutDashboard, LogOut, MapPin, Menu, UserRound, Users, X } from 'lucide-react';
import { Link, NavLink, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { endSession, refresh, useAuth } from './api';
import { Brand, ErrorState, PageMessage, Pending } from './ui';

const Home = lazy(() => import('./Venues').then(module => ({ default: module.Home })));
const Discovery = lazy(() => import('./Venues').then(module => ({ default: module.Discovery })));
const VenueDetail = lazy(() => import('./Venues').then(module => ({ default: module.VenueDetail })));
const AuthPage = lazy(() => import('./Account').then(module => ({ default: module.AuthPage })));
const Profile = lazy(() => import('./Account').then(module => ({ default: module.Profile })));
const Checkout = lazy(() => import('./Bookings').then(module => ({ default: module.Checkout })));
const MyBookings = lazy(() => import('./Bookings').then(module => ({ default: module.MyBookings })));
const BookingDetail = lazy(() => import('./Bookings').then(module => ({ default: module.BookingDetail })));
const AdminDashboard = lazy(() => import('./Admin').then(module => ({ default: module.AdminDashboard })));
const AdminVenues = lazy(() => import('./Admin').then(module => ({ default: module.AdminVenues })));
const AdminBookings = lazy(() => import('./Admin').then(module => ({ default: module.AdminBookings })));
const AdminUsers = lazy(() => import('./Admin').then(module => ({ default: module.AdminUsers })));
const AdminVenueEdit = lazy(() => import('./AdminSchedule').then(module => ({ default: module.AdminVenueEdit })));
const AdminSlots = lazy(() => import('./AdminSchedule').then(module => ({ default: module.AdminSlots })));

export function ProtectedRoute({ role }: { role?: 'USER' | 'ADMIN' }) {
  const { ready, user } = useAuth();
  const location = useLocation();
  if (!ready) return <Pending label="Restoring session…"/>;
  if (!user) return <Navigate to="/login" state={{ returnTo: location.pathname + location.search }} replace/>;
  if (role && user.role !== role) return <Navigate to="/unauthorized" replace/>;
  return <Outlet/>;
}

export function PublicRoute() {
  const { ready, user } = useAuth();
  if (!ready) return <Pending label="Restoring session…"/>;
  if (user) return <Navigate to={user.role === 'ADMIN' ? '/admin' : '/venues'} replace/>;
  return <Outlet/>;
}

const adminLinks = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboard },
  { to: '/admin/venues', label: 'Venues', icon: MapPin },
  { to: '/admin/slots', label: 'Slots', icon: CalendarRange },
  { to: '/admin/bookings', label: 'Bookings', icon: CalendarDays },
  { to: '/admin/users', label: 'Users', icon: Users },
  { to: '/admin/profile', label: 'Account', icon: UserRound },
];
function AdminLayout() {
  return <div className="admin-shell container">
    <aside className="admin-sidebar"><strong>ADMIN WORKSPACE</strong><nav aria-label="Admin pages">{adminLinks.map(({ to, label, icon: Icon }) =>
      <NavLink key={to} to={to} end={to === '/admin'}><Icon size={18}/>{label}</NavLink>)}</nav></aside>
    <div className="admin-main"><Outlet/></div>
  </div>;
}
function HeaderNav() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>();
  const { user, ready } = useAuth();
  const navigate = useNavigate();
  async function signOut() {
    setPending(true); setError(undefined);
    try { await endSession(); navigate('/'); }
    catch (error) { setError(error); }
    finally { setPending(false); }
  }
  return <header className="site-header">
    <div className="container header-inner">
      <Brand/>
      <button className="icon-btn mobile-toggle" aria-label={mobileOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={mobileOpen} aria-controls="main-navigation"
        onClick={() => setMobileOpen(!mobileOpen)}>{mobileOpen ? <X size={21}/> : <Menu size={21}/>}</button>
      <div id="main-navigation" className={`header-nav ${mobileOpen ? 'open' : ''}`}>
        <nav aria-label="Main navigation" className="primary-nav">
          <NavLink to="/" end>Home</NavLink><NavLink to="/venues">Explore venues</NavLink>
          {user?.role === 'USER' && <NavLink to="/bookings">My bookings</NavLink>}
          {user?.role === 'ADMIN' && <NavLink to="/admin">Admin dashboard</NavLink>}
        </nav>
        <div className="header-actions">
          {ready && !user && <><Link className="sign-in" to="/login">Sign in</Link><Link className="btn primary small" to="/register">Get started</Link></>}
          {user && <details className="account-menu">
            <summary><span className="avatar">{user.name.slice(0, 1).toUpperCase()}</span><span>{user.name}</span><ChevronDown size={15}/></summary>
            <div className="account-items">
              <Link to={user.role === 'ADMIN' ? '/admin/profile' : '/profile'}><UserRound size={17}/> Account settings</Link>
              <button disabled={pending} onClick={signOut}><LogOut size={17}/>{pending ? 'Signing out…' : 'Sign out'}</button>
            </div>
          </details>}
        </div>
      </div>
    </div>
    {error !== undefined && <div className="container"><ErrorState error={error} retry={signOut}/></div>}
  </header>;
}
function SiteLayout() {
  const location = useLocation();
  useEffect(() => { window.scrollTo({ top: 0 }); }, [location.pathname]);
  return <div className="site"><a href="#site-content" className="skip-link">Skip to content</a>
    <HeaderNav key={location.key}/><div id="site-content" className="site-content" tabIndex={-1}>
      <Suspense fallback={<Pending/>}><Outlet/></Suspense>
    </div>
    <footer className="site-footer"><div className="container row-between"><Brand/><span>© {new Date().getFullYear()} PlaySlot</span>
      <Link className="text-link" to="/venues">Explore venues</Link></div></footer>
  </div>;
}

class RenderError extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? <main className="container page"><h1>PlaySlot could not load</h1>
      <button className="btn primary" onClick={() => window.location.reload()}>Reload page</button></main> : this.props.children;
  }
}

export default function App() {
  useEffect(() => { void refresh(); }, []);
  return <RenderError><Routes><Route element={<SiteLayout/>}>
    <Route index element={<Home/>}/>
    <Route path="venues" element={<Discovery/>}/>
    <Route path="venues/:venueId" element={<VenueDetail/>}/>
    <Route element={<PublicRoute/>}>
      <Route path="login" element={<AuthPage key="login" mode="login"/>}/>
      <Route path="register" element={<AuthPage key="register" mode="register"/>}/>
    </Route>
    <Route element={<ProtectedRoute/>}><Route path="profile" element={<Profile/>}/></Route>
    <Route element={<ProtectedRoute role="USER"/>}>
      <Route path="checkout/:venueId" element={<Checkout/>}/>
      <Route path="bookings" element={<MyBookings/>}/>
      <Route path="bookings/:bookingId" element={<BookingDetail/>}/>
      <Route path="bookings/:bookingId/confirmation" element={<BookingDetail confirmation/>}/>
    </Route>
    <Route element={<ProtectedRoute role="ADMIN"/>}>
      <Route path="admin" element={<AdminLayout/>}>
        <Route index element={<AdminDashboard/>}/>
        <Route path="venues" element={<AdminVenues/>}/>
        <Route path="venues/new" element={<AdminVenueEdit/>}/>
        <Route path="venues/:venueId/edit" element={<AdminVenueEdit/>}/>
        <Route path="slots" element={<AdminSlots/>}/>
        <Route path="bookings" element={<AdminBookings/>}/>
        <Route path="bookings/:bookingId" element={<BookingDetail admin/>}/>
        <Route path="users" element={<AdminUsers/>}/>
        <Route path="profile" element={<Profile/>}/>
      </Route>
    </Route>
    <Route path="unauthorized" element={<PageMessage title="Access denied" text="Your account does not have access to this page."/>}/>
    <Route path="*" element={<PageMessage title="Page not found" text="The page may have moved or the address may have changed."/>}/>
  </Route></Routes></RenderError>;
}
