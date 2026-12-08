import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import App from './App';
import { AUTH_KEY } from './lib/api';
import { APPLICATION_KEY } from './lib/account';
let calls, application, mailAvailable, pendingLogin, resetError, sessionUnavailable;
const user = {
  id: 'company1',
  role: 'company-admin',
  email: 'owner@test.invalid',
  company: 'Test company',
};
beforeEach(() => {
  calls = [];
  mailAvailable = true;
  pendingLogin = false;
  resetError = false;
  sessionUnavailable = false;
  application = {
    name: 'Test company',
    email: user.email,
    reference: 'OV-ACCOUNT-TEST',
    status: 'pending',
    createdAt: '2026-12-06T08:00:00Z',
    emailVerificationRequired: true,
    emailVerified: false,
    emailAvailable: true,
    retryAfterSeconds: 0,
    readyToSignIn: false,
    role: 'company-admin',
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, options = {}) => {
      calls.push({ url, options });
      let payload = { success: true },
        status = 200;
      if (url === '/api/auth/configuration')
        payload = { ...payload, passwordRecoveryAvailable: mailAvailable };
      else if (url === '/api/auth/google/client-id') payload.clientId = '';
      else if (url === '/api/auth/me') {
        if (sessionUnavailable) {
          status = 503;
          payload = { success: false, message: 'Unavailable' };
        } else payload.user = user;
      } else if (url === '/api/auth/login') {
        if (pendingLogin) {
          status = 403;
          payload = {
            success: false,
            message: 'Check your application.',
            applicationToken: 'status-token',
          };
        } else payload = { ...payload, token: 'workspace-token', user };
      } else if (url === '/api/auth/application-status') payload.application = application;
      else if (url === '/api/auth/application-access') payload.applicationToken = 'status-token';
      else if (url === '/api/auth/register')
        payload = {
          ...payload,
          company: { name: 'Test company' },
          reference: application.reference,
          applicationToken: 'status-token',
        };
      else if (url === '/api/auth/reset-password' && resetError) {
        status = 400;
        payload = {
          success: false,
          message: 'This reset link is invalid or expired. Request a new one.',
        };
      } else if (url === '/api/auth/verify-email') payload.applicationToken = 'status-token';
      else if (url === '/api/auth/resend-verification') {
        application = { ...application, retryAfterSeconds: 60 };
        payload = {
          ...payload,
          message: 'A new verification link has been sent.',
          retryAfterSeconds: 60,
        };
      } else if (url.startsWith('/api/warehouse/company/')) payload.warehouses = [];
      else if (url === '/api/requests') payload.requests = [];
      return { ok: status < 400, status, json: async () => JSON.parse(JSON.stringify(payload)) };
    })
  );
});
function mount(path) {
  window.history.replaceState({}, '', path);
  return render(<App />);
}
function statusSession() {
  sessionStorage.setItem(APPLICATION_KEY, 'status-token');
}

it('turns a pending sign-in into the restricted application journey', async () => {
  pendingLogin = true;
  mount('/signin');
  await userEvent.type(screen.getByLabelText('Organization email'), user.email);
  await userEvent.type(
    screen.getByLabelText('Password', { selector: 'input' }),
    'Original-password-2026!'
  );
  await userEvent.click(screen.getByRole('button', { name: 'ENTER WORKSPACE →' }));
  expect(await screen.findByText('AWAITING REVIEW')).toBeVisible();
  expect(screen.getByText(application.reference)).toBeVisible();
  expect(sessionStorage.getItem(APPLICATION_KEY)).toBe('status-token');
  expect(sessionStorage.getItem(AUTH_KEY)).toBeNull();
  expect(calls.some((call) => call.url.startsWith('/api/warehouse/'))).toBe(false);
});

it('connects successful registration to a private application-status page', async () => {
  mount('/signup');
  for (const [label, value] of [
    ['Company name', 'Test company'],
    ['Contact person', 'Owner'],
    ['Company email', user.email],
    ['Password', 'Original-password-2026!'],
    ['Confirm password', 'Original-password-2026!'],
  ])
    await userEvent.type(screen.getByLabelText(label, { selector: 'input' }), value);
  await userEvent.click(screen.getByRole('button', { name: 'SEND REGISTRATION →' }));
  expect(await screen.findByRole('heading', { name: 'Thank you, Test company.' })).toBeVisible();
  await userEvent.click(screen.getByRole('link', { name: 'TRACK APPLICATION' }));
  expect(await screen.findByText('AWAITING REVIEW')).toBeVisible();
  expect(
    calls.find((call) => call.url === '/api/auth/application-status').options.headers.Authorization
  ).toBe('Bearer status-token');
});

it('refreshes approval status without issuing warehouse access', async () => {
  statusSession();
  mount('/application');
  expect(await screen.findByText('AWAITING REVIEW')).toBeVisible();
  application = { ...application, status: 'approved', emailVerified: true, readyToSignIn: true };
  await userEvent.click(screen.getByRole('button', { name: 'Refresh status' }));
  expect(await screen.findByRole('heading', { name: 'Your workspace is ready' })).toBeVisible();
  expect(screen.getByRole('link', { name: 'CONTINUE TO SIGN IN' })).toHaveAttribute(
    'href',
    '/signin?role=company-admin'
  );
  expect(sessionStorage.getItem(AUTH_KEY)).toBeNull();
});

it('shows rejected review notes as text and applies verification resend cooldown', async () => {
  statusSession();
  application = {
    ...application,
    status: 'rejected',
    decisionNote: '<img src=x onerror=alert(1)>',
  };
  const { container } = mount('/application');
  expect(await screen.findByText('NOT APPROVED')).toBeVisible();
  expect(screen.getByText(application.decisionNote)).toBeVisible();
  expect(container.querySelector('img')).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'SEND VERIFICATION EMAIL' }));
  expect(await screen.findByRole('button', { name: /RESEND AVAILABLE IN/ })).toBeDisabled();
  expect(screen.getByRole('status')).toHaveTextContent('A new verification link has been sent.');
});

it('offers password recovery only when real account email is configured', async () => {
  mailAvailable = false;
  mount('/forgot-password');
  expect(await screen.findByText(/Email recovery is not available yet/)).toBeVisible();
  expect(screen.getByRole('button', { name: 'SEND RESET LINK' })).toBeDisabled();
  expect(calls.some((call) => call.options.method === 'POST')).toBe(false);
});

it('shows a generic recovery confirmation and prevents immediate resend', async () => {
  mount('/forgot-password');
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'SEND RESET LINK' })).toBeEnabled()
  );
  await userEvent.type(screen.getByLabelText('Company email'), user.email);
  await userEvent.click(screen.getByRole('button', { name: 'SEND RESET LINK' }));
  expect(await screen.findByRole('heading', { name: 'Check your inbox' })).toBeVisible();
  expect(screen.getByRole('button', { name: /WAIT .* TO RESEND/ })).toBeDisabled();
  expect(
    JSON.parse(calls.find((call) => call.url === '/api/auth/forgot-password').options.body)
  ).toEqual({ email: user.email });
});

it('uses a reset link once through the form and removes the token from the address bar', async () => {
  const token = 'a'.repeat(64);
  mount('/reset-password#token=' + token);
  expect(await screen.findByRole('heading', { name: 'Set a new password' })).toBeVisible();
  expect(window.location.hash).toBe('');
  await userEvent.type(
    screen.getByLabelText('New password', { selector: 'input' }),
    'Updated-password-2026!'
  );
  await userEvent.type(
    screen.getByLabelText('Confirm password', { selector: 'input' }),
    'Updated-password-2026!'
  );
  await userEvent.click(screen.getByRole('button', { name: 'UPDATE PASSWORD' }));
  expect(await screen.findByRole('heading', { name: 'Your password is updated' })).toBeVisible();
  expect(
    JSON.parse(calls.find((call) => call.url === '/api/auth/reset-password').options.body).token
  ).toBe(token);
  expect(screen.queryByRole('button', { name: 'UPDATE PASSWORD' })).toBeNull();
});

it('keeps reset form input after an expired-link response and offers a new link', async () => {
  resetError = true;
  mount('/reset-password#token=' + 'b'.repeat(64));
  await userEvent.type(
    screen.getByLabelText('New password', { selector: 'input' }),
    'Updated-password-2026!'
  );
  await userEvent.type(
    screen.getByLabelText('Confirm password', { selector: 'input' }),
    'Updated-password-2026!'
  );
  await userEvent.click(screen.getByRole('button', { name: 'UPDATE PASSWORD' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('invalid or expired');
  expect(screen.getByLabelText('New password', { selector: 'input' })).toHaveValue(
    'Updated-password-2026!'
  );
  expect(screen.getByRole('link', { name: 'Request a new reset link' })).toHaveAttribute(
    'href',
    '/forgot-password'
  );
});

it('requires an explicit verification action and then links to application status', async () => {
  mount('/verify-email#token=' + 'c'.repeat(64));
  expect(calls.some((call) => call.url === '/api/auth/verify-email')).toBe(false);
  await userEvent.click(screen.getByRole('button', { name: 'VERIFY EMAIL' }));
  expect(await screen.findByRole('heading', { name: 'Your email is verified' })).toBeVisible();
  expect(screen.getByRole('link', { name: 'VIEW APPLICATION STATUS' })).toHaveAttribute(
    'href',
    '/application'
  );
  expect(sessionStorage.getItem(APPLICATION_KEY)).toBe('status-token');
});

it('retains a stored session during a server outage and allows verification retry', async () => {
  sessionStorage.setItem(AUTH_KEY, JSON.stringify({ token: 'workspace-token', user }));
  sessionUnavailable = true;
  mount('/company');
  expect(await screen.findByRole('alert')).toHaveTextContent('We could not verify your session');
  expect(sessionStorage.getItem(AUTH_KEY)).not.toBeNull();
  expect(calls.some((call) => call.url.startsWith('/api/warehouse/'))).toBe(false);
  sessionUnavailable = false;
  await userEvent.click(screen.getByRole('button', { name: 'Retry session check' }));
  expect(await screen.findByRole('heading', { name: 'Warehouse Oversight' })).toBeVisible();
});

it('rejects an external return destination after successful sign-in', async () => {
  mount('/signin?next=https://example.invalid/stolen');
  await userEvent.type(screen.getByLabelText('Organization email'), user.email);
  await userEvent.type(
    screen.getByLabelText('Password', { selector: 'input' }),
    'Original-password-2026!'
  );
  await userEvent.click(screen.getByRole('button', { name: 'ENTER WORKSPACE →' }));
  expect(await screen.findByRole('heading', { name: 'Warehouse Oversight' })).toBeVisible();
  expect(window.location.pathname).toBe('/company');
});
