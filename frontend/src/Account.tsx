import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowRight, Eye, EyeOff, LockKeyhole, UserRound } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { api, endSession, startSession, updateProfile, useAuth } from './api';
import type { User } from './model';
import { ErrorState, Notice } from './ui';

const password = z.string().min(12, 'Use at least 12 characters.').max(128);
const email = z.email('Enter a valid email address.').max(254);
const name = z.string().trim().min(2, 'Enter your full name.').max(100);
export const phone = z.string().trim().max(30).regex(/^\+?[\d() .-]+$/, 'Enter a valid phone number.')
  .refine(value => value.replace(/\D/g, '').length >= 7, 'Enter at least 7 digits.');

export function safeReturn(path: unknown) {
  return typeof path === 'string' && /^\/(?![/\\])/.test(path) && !path.includes('\\') && !/^\/(login|register)(?:[/?#]|$)/.test(path) ? path : null;
}

export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const isNew = mode === 'register';
  const schema = z.object({
    name: isNew ? name : z.string(), email,
    password: isNew ? password : z.string().min(1, 'Enter your password.').max(128),
  });
  const form = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema), defaultValues: { name: '', email: '', password: '' } });
  const [error, setError] = useState<unknown>();
  const [visible, setVisible] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const returnTo = safeReturn(location.state?.returnTo);
  const submit = form.handleSubmit(async values => {
    setError(undefined);
    try {
      const user = await startSession(mode, isNew ? values : { email: values.email, password: values.password });
      navigate(user.role === 'ADMIN' ? '/admin' : returnTo ?? '/venues', { replace: true });
    } catch (error) { setError(error); }
  });
  return <main className="auth-shell container">
    <div className="auth-visual"><p>More time<br/>on the court.</p></div>
    <section className="auth-card">
      <span className="feature-icon"><LockKeyhole size={21}/></span>
      <h1>{isNew ? 'Create an account' : 'Welcome back'}</h1>
      <p>{isNew ? 'Find a venue and book your first slot.' : 'Sign in to book venues and manage your reservations.'}</p>
      <form className="stack" onSubmit={submit} noValidate>
        {isNew && <label className="field"><span>Full name</span><input autoComplete="name" {...form.register('name')}/><FieldError error={form.formState.errors.name?.message}/></label>}
        <label className="field"><span>Email address</span><input type="email" autoComplete="email" {...form.register('email')}/><FieldError error={form.formState.errors.email?.message}/></label>
        <div className="field"><label htmlFor="account-password">Password</label><div className="password-input">
          <input id="account-password" type={visible ? 'text' : 'password'} autoComplete={isNew ? 'new-password' : 'current-password'} {...form.register('password')}/>
          <button className="icon-btn" type="button" onClick={() => setVisible(!visible)} aria-label={visible ? 'Hide password' : 'Show password'}>{visible ? <EyeOff size={18}/> : <Eye size={18}/>}</button>
        </div><FieldError error={form.formState.errors.password?.message}/></div>
        {error !== undefined && <ErrorState error={error}/>}
        <button className="btn primary full" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting ? 'Please wait…' : isNew ? 'Create account' : 'Sign in'} <ArrowRight size={17}/></button>
      </form>
      <p className="auth-switch">{isNew ? 'Already playing with us?' : 'New to PlaySlot?'} <Link to={isNew ? '/login' : '/register'} state={{ returnTo }}>{isNew ? 'Sign in' : 'Create an account'}</Link></p>
    </section>
  </main>;
}
export function FieldError({ error }: { error?: string }) {
  return error ? <small className="field-error" role="alert">{error}</small> : null;
}

const profileSchema = z.object({ name, phone: z.union([phone, z.literal('')]) });
const passwordSchema = z.object({ currentPassword: z.string().min(1).max(128), newPassword: password,
  confirm: z.string(),
}).refine(value => value.newPassword === value.confirm, { message: 'Passwords do not match.', path: ['confirm'] });

export function Profile() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [profileStatus, setProfileStatus] = useState<{ error?: unknown; saved?: boolean }>({});
  const [securityError, setSecurityError] = useState<unknown>();
  const [loggingOut, setLoggingOut] = useState(false);
  const profile = useForm<z.infer<typeof profileSchema>>({ resolver: zodResolver(profileSchema), defaultValues: { name: user?.name || '', phone: user?.phone || '' } });
  const security = useForm<z.infer<typeof passwordSchema>>({ resolver: zodResolver(passwordSchema) });
  return <main className="container page">
    <div className="page-heading"><h1>Account settings</h1><p>Manage your profile, password and active sessions.</p></div>
    <div className="two-panels">
      <section className="panel form-panel"><h2><UserRound size={21}/> Your profile</h2>
        <form className="stack" noValidate onSubmit={profile.handleSubmit(async body => {
          setProfileStatus({});
          try {
            const updated = await api<User>('/users/me', 'PATCH', { data: { ...body, phone: body.phone || null } });
            updateProfile(updated);
            profile.reset({ name: updated.name, phone: updated.phone || '' });
            setProfileStatus({ saved: true });
          } catch (error) { setProfileStatus({ error }); }
        })}>
          <label className="field"><span>Full name</span><input autoComplete="name" {...profile.register('name')}/><FieldError error={profile.formState.errors.name?.message}/></label>
          <label className="field"><span>Email</span><input type="email" value={user?.email ?? ''} readOnly/></label>
          <label className="field"><span>Phone number</span><input type="tel" autoComplete="tel" {...profile.register('phone')}/><FieldError error={profile.formState.errors.phone?.message}/></label>
          {profileStatus.error !== undefined && <ErrorState error={profileStatus.error}/>}
          {profileStatus.saved && <Notice>Profile saved.</Notice>}
          <button className="btn primary" disabled={profile.formState.isSubmitting}>Save profile</button>
        </form>
      </section>
      <section className="panel form-panel"><h2><LockKeyhole size={21}/> Security</h2>
        <form className="stack" noValidate onSubmit={security.handleSubmit(async ({ currentPassword, newPassword }) => {
          setSecurityError(undefined);
          try { await endSession('change-password', { currentPassword, newPassword }); navigate('/login', { replace: true }); }
          catch (error) { setSecurityError(error); }
        })}>
          <label className="field"><span>Current password</span><input type="password" autoComplete="current-password" {...security.register('currentPassword')}/><FieldError error={security.formState.errors.currentPassword?.message}/></label>
          <label className="field"><span>New password</span><input type="password" autoComplete="new-password" {...security.register('newPassword')}/><FieldError error={security.formState.errors.newPassword?.message}/></label>
          <label className="field"><span>Confirm new password</span><input type="password" autoComplete="new-password" {...security.register('confirm')}/><FieldError error={security.formState.errors.confirm?.message}/></label>
          {securityError !== undefined && <ErrorState error={securityError}/>}
          <div className="action-row"><button className="btn primary" disabled={security.formState.isSubmitting}>Change password</button>
            <button type="button" className="btn secondary" disabled={loggingOut} onClick={async () => {
              setLoggingOut(true); setSecurityError(undefined);
              try { await endSession('logout-all'); navigate('/login', { replace: true }); }
              catch (error) { setSecurityError(error); }
              finally { setLoggingOut(false); }
            }}>Sign out everywhere</button></div>
        </form>
      </section>
    </div>
  </main>;
}
