import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import App from './App';
import { AUTH_KEY, GRANT_PREFIX } from './lib/api';

let currentUser, calls, warehouseFailure;
const site = {
  id: 'WH-NAV',
  name: 'Mohali hub',
  city: 'Mohali',
  companyId: 'company-one',
  companyName: 'Northstar Logistics',
  passcode: '654321',
  stats: {
    totalSlots: 1,
    emptySlots: 0,
    capacityUsed: 90,
    usedLitres: 720,
    totalLitres: 800,
    pending: 0,
  },
};
const warehouse = {
  id: site.id,
  name: site.name,
  sector: site.city,
  pending: [],
  log: [],
  racks: [
    {
      id: 'A',
      name: 'Rack A',
      zone: 'Fast-pick',
      distanceFromDock: 1,
      slots: [{ id: 'A-01-1', bay: 1, level: 1, maxVolume: 800, maxWeight: 400, units: [] }],
    },
  ],
};
function identity(role) {
  return { id: 'company-one', email: 'owner@example.test', company: 'Northstar Logistics', role };
}
function auth(role) {
  currentUser = identity(role);
  sessionStorage.setItem(
    AUTH_KEY,
    JSON.stringify({ user: currentUser, token: 'navigation-token' })
  );
}
function mount(path, state) {
  window.history.replaceState(state ? { usr: state } : {}, '', path);
  return render(<App />);
}
beforeEach(() => {
  currentUser = identity('company-admin');
  calls = [];
  warehouseFailure = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, options = {}) => {
      calls.push({ url, options });
      let data = { success: true },
        status = 200;
      if (url === '/api/auth/me') data.user = currentUser;
      else if (url === '/api/auth/login') {
        currentUser = identity(JSON.parse(options.body).role);
        data = { ...data, user: currentUser, token: 'navigation-token' };
      } else if (url === '/api/auth/google/client-id') data.clientId = '';
      else if (url === '/api/admin/companies')
        data.companies = [
          {
            _id: 'company-one',
            name: site.companyName,
            email: currentUser.email,
            status: 'approved',
          },
        ];
      else if (url === '/api/admin/warehouses' || url.startsWith('/api/warehouse/company/'))
        data.warehouses = [structuredClone(site)];
      else if (url === '/api/requests') data.requests = [];
      else if (url === '/api/warehouse/unlock') data.accessToken = 'navigation-grant';
      else if (url === '/api/warehouse/WH-NAV') {
        if (warehouseFailure) {
          status = warehouseFailure;
          data = { message: 'Warehouse service unavailable.' };
        } else data.warehouse = structuredClone(warehouse);
      }
      return { ok: status < 400, status, json: async () => data };
    })
  );
});

it.each([
  ['company-admin', '/company'],
  ['platform-admin', '/platform'],
  ['supervisor', '/warehouses'],
])('offers the %s workspace from home without another sign-in', async (role, target) => {
  auth(role);
  mount('/');
  const [link] = await screen.findAllByRole('link', { name: 'Open workspace' });
  await userEvent.click(link);
  await waitFor(() => expect(window.location.pathname).toBe(target));
  expect(calls.some((call) => call.url === '/api/auth/login')).toBe(false);
});

it.each(['company-admin', 'platform-admin', 'supervisor'])(
  'signs %s out to the correct portal and clears warehouse grants',
  async (role) => {
    auth(role);
    localStorage.setItem('optivault-old-session', 'legacy-value');
    sessionStorage.setItem(GRANT_PREFIX + site.id, 'navigation-grant');
    mount('/warehouses/WH-NAV');
    await screen.findByRole('heading', { name: 'Warehouse Floor', exact: true });
    await userEvent.click(screen.getByRole('button', { name: 'Sign out', exact: true }));
    await screen.findByRole('heading', {
      name: role === 'platform-admin' ? 'Platform administrator sign in' : 'Sign in to OptiVault',
      exact: true,
    });
    expect(window.location.pathname + window.location.search).toBe(
      role === 'platform-admin' ? '/platform/signin' : '/signin?role=' + role
    );
    expect(sessionStorage.getItem(AUTH_KEY)).toBeNull();
    expect(sessionStorage.getItem(GRANT_PREFIX + site.id)).toBeNull();
    expect(localStorage.getItem('optivault-old-session')).toBeNull();
    expect(calls.filter((call) => call.url === '/api/auth/logout')).toHaveLength(1);
  }
);

it.each(['company-admin', 'platform-admin'])(
  'returns an expired %s warehouse session to its own sign-in portal',
  async (role) => {
    auth(role);
    warehouseFailure = 401;
    mount('/warehouses/WH-NAV/3d?focus=A#rack');
    await screen.findByRole('heading', {
      name: role === 'platform-admin' ? 'Platform administrator sign in' : 'Sign in to OptiVault',
      exact: true,
    });
    expect(window.location.pathname + window.location.search).toBe(
      role === 'platform-admin' ? '/platform/signin' : '/signin?role=company-admin'
    );
    expect(screen.getByRole('status')).toHaveTextContent('Your session ended');
    warehouseFailure = 0;
    await userEvent.type(screen.getByLabelText('Organization email'), currentUser.email);
    await userEvent.type(
      screen.getByLabelText('Password', { selector: 'input' }),
      'Test-password-2026!'
    );
    await userEvent.click(screen.getByRole('button', { name: 'ENTER WORKSPACE →' }));
    expect(await screen.findByRole('region', { name: '3D warehouse viewport' })).toBeVisible();
    expect(window.location.pathname + window.location.search + window.location.hash).toBe(
      '/warehouses/WH-NAV/3d?focus=A#rack'
    );
  }
);

it('retains a requested destination while changing the sign-in role', async () => {
  mount('/warehouses/WH-NAV/3d?focus=A#rack');
  await screen.findByRole('heading', { name: 'Sign in to OptiVault' });
  await userEvent.click(screen.getByRole('button', { name: /Company Admin/ }));
  await userEvent.click(screen.getByRole('button', { name: /Supervisor/ }));
  await userEvent.type(screen.getByLabelText('Organization email'), currentUser.email);
  await userEvent.type(
    screen.getByLabelText('Password', { selector: 'input' }),
    'Test-password-2026!'
  );
  await userEvent.click(screen.getByRole('button', { name: 'ENTER WORKSPACE →' }));
  const card = await screen.findByRole('article', { name: site.name });
  await userEvent.click(within(card).getByRole('button', { name: /Open Mohali/ }));
  await userEvent.type(screen.getByLabelText('Warehouse passcode'), '654321');
  await userEvent.click(screen.getByRole('button', { name: 'Unlock warehouse', exact: true }));
  expect(await screen.findByRole('region', { name: '3D warehouse viewport' })).toBeVisible();
  expect(window.location.pathname + window.location.search + window.location.hash).toBe(
    '/warehouses/WH-NAV/3d?focus=A#rack'
  );
});

it('retains company filters through warehouse 3D, floor and dashboard navigation', async () => {
  auth('company-admin');
  const path = '/company?q=Mohali&filter=busy&sort=capacity';
  mount(path);
  await userEvent.click(await screen.findByRole('link', { name: '3D view', exact: true }));
  await screen.findByRole('region', { name: '3D warehouse viewport' });
  await userEvent.click(screen.getByRole('link', { name: '← Floor Plan', exact: true }));
  await userEvent.click(
    await screen.findByRole('link', { name: '← Company dashboard', exact: true })
  );
  expect(await screen.findByLabelText('Search facilities')).toHaveValue('Mohali');
  expect(window.location.pathname + window.location.search).toBe(path);
  expect(screen.getByLabelText('Filter warehouses by capacity')).toHaveValue('busy');
});

it('retains the platform directory context through the embedded-to-fullscreen 3D link', async () => {
  auth('platform-admin');
  const path = '/platform?view=sites&sq=Mohali&company=company-one&capacity=busy';
  mount(path);
  await userEvent.click(await screen.findByRole('link', { name: /Live Floor/ }));
  await screen.findByRole('heading', { name: 'Warehouse Floor', exact: true });
  await userEvent.click(screen.getByRole('button', { name: /3D VIEW/ }));
  await userEvent.click(screen.getByRole('link', { name: /Full Window 3D/ }));
  await screen.findByRole('link', { name: '← Floor Plan', exact: true });
  await userEvent.click(screen.getByRole('link', { name: '← Floor Plan', exact: true }));
  await screen.findByRole('heading', { name: 'Warehouse Floor', exact: true });
  await userEvent.click(
    await screen.findByRole('link', { name: '← Platform console', exact: true })
  );
  await screen.findByRole('link', { name: /Live Floor/ });
  expect(window.location.pathname + window.location.search).toBe(path);
});

it.each(['/warehouses/WH-NAV', '/warehouses/WH-NAV/3d'])(
  'recovers a failed warehouse load at %s with retry and navigation',
  async (path) => {
    auth('company-admin');
    warehouseFailure = 503;
    mount(path, { workspaceReturn: '/company?q=Mohali' });
    expect(await screen.findByRole('heading', { name: 'Warehouse unavailable' })).toBeVisible();
    expect(screen.getByRole('link', { name: '← Company dashboard' })).toHaveAttribute(
      'href',
      '/company?q=Mohali'
    );
    expect(screen.getByRole('button', { name: 'Sign out', exact: true })).toBeVisible();
    warehouseFailure = 0;
    await userEvent.click(screen.getByRole('button', { name: 'Retry warehouse' }));
    expect(
      await screen.findByRole(path.endsWith('/3d') ? 'region' : 'heading', {
        name: path.endsWith('/3d') ? '3D warehouse viewport' : 'Warehouse Floor',
        exact: true,
      })
    ).toBeVisible();
  }
);

it('rejects an external dashboard return and offers a valid workspace from an unknown page', async () => {
  auth('company-admin');
  const result = mount('/warehouses/WH-NAV', {
    workspaceReturn: 'https://untrusted.example/anything',
  });
  expect(await screen.findByRole('link', { name: '← Company dashboard' })).toHaveAttribute(
    'href',
    '/company'
  );
  result.unmount();
  mount('/unknown-page');
  expect(screen.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  await userEvent.click(await screen.findByRole('link', { name: 'Open workspace' }));
  await screen.findByRole('heading', { name: 'Warehouse Oversight' });
  expect(window.location.pathname).toBe('/company');
});

it('redirects a signed-in user away from sign-in and blocks access to the platform role', async () => {
  auth('company-admin');
  const result = mount('/platform');
  await screen.findByRole('heading', { name: 'Warehouse Oversight' });
  expect(calls.some((call) => call.url.startsWith('/api/admin/'))).toBe(false);
  result.unmount();
  mount('/signin?next=https://untrusted.example');
  await screen.findByRole('heading', { name: 'Warehouse Oversight' });
  expect(window.location.pathname).toBe('/company');
  expect(calls.some((call) => call.url === '/api/auth/login')).toBe(false);
});
