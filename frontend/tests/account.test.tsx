// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthPage, safeReturn } from '../src/Account';
import { Status } from '../src/ui';

const { startSession } = vi.hoisted(() => ({ startSession: vi.fn() }));
vi.mock('../src/api', () => ({ startSession, message: () => 'Request failed' }));
afterEach(() => { cleanup(); startSession.mockReset(); });
describe('Account forms', () => {
  it('validates registration before making a request', async () => {
    render(<MemoryRouter><AuthPage mode="register"/></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('Use at least 12 characters.')).toBeTruthy();
    expect(startSession).not.toHaveBeenCalled();
  });
  it('submits only the login fields and supports password visibility', async () => {
    startSession.mockResolvedValue({ role: 'USER' });
    render(<MemoryRouter><AuthPage mode="login"/></MemoryRouter>);
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'person@example.test' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'long-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(screen.getByLabelText('Password').getAttribute('type')).toBe('text');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(startSession).toHaveBeenCalledWith('login', { email: 'person@example.test', password: 'long-password' }));
  });
  it('limits return destinations to internal pages', () => {
    expect(safeReturn('/checkout/venue?date=2026-12-24')).toBe('/checkout/venue?date=2026-12-24');
    expect(safeReturn('//external.example')).toBeNull();
    expect(safeReturn('/\\external.example')).toBeNull();
    expect(safeReturn('/login?target=admin')).toBeNull();
  });
  it('renders the slot state as readable text', () => {
    render(<Status status="BLOCKED"/>);
    expect(screen.getByText('blocked')).toBeTruthy();
  });
});
