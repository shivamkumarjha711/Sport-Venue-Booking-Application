import axios, { type AxiosRequestConfig, type Method } from 'axios';
import { configureStore, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { useSelector } from 'react-redux';
import { QueryClient } from '@tanstack/react-query';
import type { User } from './model';

type Session = { user: User; accessToken: string };
type AuthState = { user: User | null; accessToken: string | null; ready: boolean };
const initial: AuthState = { user: null, accessToken: null, ready: false };
const auth = createSlice({
  name: 'auth', initialState: initial,
  reducers: {
    resolved: (_state, action: PayloadAction<Session | null>) => ({
      user: action.payload?.user ?? null, accessToken: action.payload?.accessToken ?? null, ready: true,
    }),
    profileUpdated: (state, action: PayloadAction<User>) => { state.user = action.payload; },
  },
});

export const store = configureStore({ reducer: { auth: auth.reducer } });
export const queryClient = new QueryClient({ defaultOptions: { queries: {
  staleTime: 20_000, retry: (count, error) => count < 1 && (!axios.isAxiosError(error) || (error.response?.status ?? 500) >= 500),
} } });
export const useAuth = () => useSelector((state: ReturnType<typeof store.getState>) => state.auth);
export const updateProfile = (user: User) => store.dispatch(auth.actions.profileUpdated(user));

const raw = axios.create({ baseURL: '/api/v1', withCredentials: true, timeout: 15_000 });
const client = axios.create({ baseURL: '/api/v1', withCredentials: true, timeout: 15_000 });
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('playslot-session');
let sessionVersion = 0;
let pending: Promise<string | null> | undefined;

function resolveAuth(session: Session | null) {
  const oldUser = store.getState().auth.user?.id;
  if (oldUser !== session?.user.id) queryClient.clear();
  store.dispatch(auth.actions.resolved(session));
}
function syncLogout() {
  sessionVersion++;
  resolveAuth(null);
}
if (channel) channel.onmessage = event => {
  if (event.data === 'logout') syncLogout();
  if (event.data === 'session-changed') {
    syncLogout();
    void (pending ?? Promise.resolve()).then(() => refresh());
  }
};

async function cookieOperation<T>(operation: () => Promise<T>): Promise<T> {
  return typeof navigator !== 'undefined' && navigator.locks ?
    navigator.locks.request('playslot-cookie', operation) : operation();
}

export function refresh() {
  if (pending) return pending;
  const version = sessionVersion;
  pending = cookieOperation(async () => {
    if (version !== sessionVersion) return null;
    try {
      const result = await raw.post<{ data: Session }>('/auth/refresh');
      if (version !== sessionVersion) return null;
      resolveAuth(result.data.data);
      return result.data.data.accessToken;
    } catch {
      if (version === sessionVersion) resolveAuth(null);
      return null;
    }
  }).finally(() => { pending = undefined; });
  return pending;
}

export async function startSession(mode: 'login' | 'register', body: unknown) {
  const version = ++sessionVersion;
  return cookieOperation(async () => {
    const result = await raw.post<{ data: Session }>(`/auth/${mode}`, body);
    if (version === sessionVersion) {
      resolveAuth(result.data.data);
      channel?.postMessage('session-changed');
    }
    return result.data.data.user;
  });
}

export async function endSession(operation: 'logout' | 'logout-all' | 'change-password' = 'logout', body?: unknown) {
  const accountId = store.getState().auth.user?.id;
  const execute = () => cookieOperation(async () => {
    if (store.getState().auth.user?.id !== accountId) throw new Error('The active account changed. Please try again.');
    if (operation === 'logout') await raw.post('/auth/logout');
    else {
      const token = store.getState().auth.accessToken;
      const headers = { Authorization: `Bearer ${token}` };
      await raw.request({ url: `/auth/${operation}`, method: operation === 'logout-all' ? 'POST' : 'PATCH', data: body, headers });
    }
    syncLogout();
    channel?.postMessage('logout');
  });
  try { await execute(); }
  catch (error) {
    if (operation === 'logout' || !isStatus(error, 401) || !await refresh()) throw error;
    await execute();
  }
}

client.interceptors.request.use(request => {
  (request as typeof request & { accountId?: string }).accountId = store.getState().auth.user?.id;
  const token = store.getState().auth.accessToken;
  if (token) request.headers.set('Authorization', `Bearer ${token}`);
  if (!token) request.headers.delete('Authorization');
  return request;
});

client.interceptors.response.use(undefined, async (err: unknown) => {
  if (!axios.isAxiosError(err)) throw err;
  const request = err.config as (NonNullable<typeof err.config> & { retried?: boolean; accountId?: string }) | undefined;
  if (err.response?.status !== 401 || !request || request.retried || !request.accountId || request.accountId !== store.getState().auth.user?.id) throw err;
  request.retried = true;
  const current = store.getState().auth.accessToken;
  const sent = request.headers.get('Authorization');
  const token = current && sent !== `Bearer ${current}` ? current : await refresh();
  if (!token || request.accountId !== store.getState().auth.user?.id) throw err;
  return client.request(request);
});

export async function api<T>(url: string, method: Method = 'GET', options: AxiosRequestConfig = {}) {
  return (await client.request<{ data: T }>({ ...options, url, method })).data?.data;
}
export function message(error: unknown) {
  if (axios.isAxiosError(error)) {
    const details = error.response?.data?.error;
    return details?.issues?.map((issue: { message: string }) => issue.message).join(' ') || details?.message ||
      (error.response ? 'The request could not be completed.' : 'Could not reach PlaySlot. Check your connection and try again.');
  }
  return error instanceof Error ? error.message : 'Something went wrong.';
}
export const isStatus = (error: unknown, status: number) => axios.isAxiosError(error) && error.response?.status === status;
