import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { AUTH_KEY, GRANT_PREFIX } from './lib/api';
const site = {
  id: 'WH-TEST',
  name: 'Test warehouse',
  city: 'Mohali',
  passcode: '654321',
  stats: {
    capacityUsed: 0,
    totalSlots: 1,
    emptySlots: 1,
    usedLitres: 0,
    totalLitres: 800,
    pending: 0,
  },
};
const floor = () => ({
  id: site.id,
  name: site.name,
  sector: site.city,
  racks: [
    {
      id: 'A',
      name: 'Rack A',
      zone: 'Fast-pick',
      distanceFromDock: 1,
      slots: [{ id: 'A-01-1', bay: 1, level: 1, maxVolume: 800, maxWeight: 400, units: [] }],
    },
  ],
  pending: [],
  log: [],
});
let role, calls, user, warehouse;
function auth(nextRole = 'supervisor') {
  role = nextRole;
  user = { id: 'company1', role, email: 'owner@test.invalid', company: 'Test company' };
  sessionStorage.setItem(AUTH_KEY, JSON.stringify({ token: 'test-token', user }));
}
beforeEach(() => {
  role = 'supervisor';
  calls = [];
  warehouse = floor();
  user = { id: 'company1', role, email: 'owner@test.invalid', company: 'Test company' };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, options = {}) => {
      calls.push({ url, options });
      let data = { success: true };
      if (url === '/api/auth/me') data.user = { ...user, role };
      else if (url === '/api/auth/google/client-id') data.clientId = '';
      else if (url === '/api/auth/login') {
        role = JSON.parse(options.body).role;
        data = { success: true, token: 'test-token', user: { ...user, role } };
      } else if (url === '/api/auth/register')
        data = {
          success: true,
          reference: 'NV-TEST',
          company: { name: JSON.parse(options.body).companyName },
        };
      else if (url.startsWith('/api/warehouse/company/')) data.warehouses = [site];
      else if (url === '/api/requests') data.requests = [];
      else if (url === '/api/admin/companies') data.companies = [];
      else if (url === '/api/admin/warehouses') data.warehouses = [site];
      else if (url === '/api/warehouse/unlock') data.accessToken = 'warehouse-grant';
      else if (url === '/api/warehouse/allocate') {
        const body = JSON.parse(options.body);
        warehouse.racks[0].slots[0].units = [
          {
            ref: 'U-1',
            sku: body.item.sku,
            name: body.item.name,
            weight: body.item.weight,
            volume: 1,
            velocity: 'medium',
          },
        ];
        data = {
          success: true,
          message: 'Received 1 × SKU-TEST',
          placed: [
            { unitRef: 'U-1', sku: 'SKU-TEST', slotId: 'A-01-1', explanation: 'Velocity fit' },
          ],
          rejected: [],
        };
      } else if (url === '/api/warehouse/WH-TEST') data.warehouse = warehouse;
      return { ok: true, status: 200, json: async () => data };
    })
  );
});
function mount(path) {
  window.history.replaceState({}, '', path);
  return render(<App />);
}
describe('React routes and workflows', () => {
  it('provides working landing-page section links and company registration entry', async () => {
    const { container } = mount('/');
    const sectionLinks = [...container.querySelectorAll('a[href^="#"]')].filter(
      (link) => link.hash.length > 1
    );
    expect(sectionLinks.length).toBeGreaterThan(5);
    for (const link of sectionLinks)
      expect(document.getElementById(link.hash.slice(1))).not.toBeNull();
    document.documentElement.scrollTop = 360;
    await userEvent.click(
      screen.getAllByRole('link', { name: 'Create company account', exact: true })[0]
    );
    expect(await screen.findByRole('heading', { name: 'Register your company' })).toBeVisible();
    expect(document.documentElement.scrollTop).toBe(0);
  });
  it('recovers a filtered-out facility list without changing warehouse data', async () => {
    auth('company-admin');
    mount('/company');
    await screen.findByRole('heading', { name: 'Warehouse Oversight' });
    await userEvent.type(await screen.findByLabelText('Search facilities'), 'missing city');
    expect(await screen.findByRole('heading', { name: 'No matching facilities' })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters', exact: true }));
    expect(await screen.findByRole('link', { name: 'Live Floor' })).toHaveAttribute(
      'href',
      '/warehouses/WH-TEST'
    );
    expect(screen.getByLabelText('Search facilities')).toHaveValue('');
    expect(calls.filter((c) => c.options.method === 'POST')).toHaveLength(0);
  });
  it('preserves landing access selection as a React dialog', async () => {
    mount('/');
    await userEvent.click(screen.getByRole('button', { name: 'Choose workspace', exact: true }));
    expect(screen.getByRole('dialog', { name: 'How are you signing in?' })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: /Company workspace/ }));
    await userEvent.click(screen.getByRole('link', { name: /Supervisor — warehouse floor/ }));
    expect(await screen.findByRole('heading', { name: 'Sign in to NEXVAULT' })).toBeVisible();
  });
  it('lets visitors pause and resume warehouse animation', async () => {
    const { container } = mount('/');
    await userEvent.click(screen.getByRole('button', { name: 'Pause warehouse animation' }));
    expect(screen.getByRole('button', { name: 'Resume warehouse animation' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(container.querySelector('.nv-landing')).toHaveAttribute('data-paused', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'Resume warehouse animation' }));
    expect(screen.getByRole('button', { name: 'Pause warehouse animation' })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
  });
  it('opens one FAQ answer at a time and supports closing it with the keyboard', async () => {
    mount('/');
    const first = screen.getByRole('button', { name: 'What is NEXVAULT?', exact: true });
    const second = screen.getByRole('button', { name: 'How do I get started?', exact: true });
    expect(first).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('region', { name: 'What is NEXVAULT?' })).toBeNull();
    await userEvent.click(first);
    expect(first).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('region', { name: 'What is NEXVAULT?' })).toHaveTextContent(
      'warehouse management and slot allocation system'
    );
    await userEvent.click(second);
    expect(first).toHaveAttribute('aria-expanded', 'false');
    expect(second).toHaveAttribute('aria-expanded', 'true');
    expect(screen.queryByRole('region', { name: 'What is NEXVAULT?' })).toBeNull();
    expect(screen.getByRole('region', { name: 'How do I get started?' })).toHaveTextContent(
      'Create a company account'
    );
    await userEvent.keyboard('{Enter}');
    expect(second).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('region', { name: 'How do I get started?' })).toBeNull();
    expect(calls.filter((call) => call.options.method === 'POST')).toHaveLength(0);
  });
  it('explores sample warehouse locations without writing operational data', async () => {
    mount('/');
    await userEvent.click(screen.getByRole('button', { name: 'Inspect example slot A-01' }));
    expect(screen.getByText('Ready for suitable incoming stock.')).toBeVisible();
    expect(screen.getByText('0%')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Spatial view', exact: true }));
    expect(screen.getByRole('button', { name: 'Spatial view', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await userEvent.click(screen.getByRole('button', { name: 'Inspect example slot A-02' }));
    expect(screen.getByText('Packaging supplies')).toBeVisible();
    expect(calls.filter((call) => call.options.method === 'POST')).toHaveLength(0);
  });
  it('closes mobile navigation on Escape and after a section choice', async () => {
    mount('/');
    await userEvent.click(screen.getByRole('button', { name: 'Open navigation' }));
    expect(screen.getByRole('button', { name: 'Close navigation' })).toHaveAttribute(
      'aria-expanded',
      'true'
    );
    await userEvent.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: 'Open navigation' })).toHaveAttribute(
      'aria-expanded',
      'false'
    );
    await userEvent.click(screen.getByRole('button', { name: 'Open navigation' }));
    await userEvent.click(
      screen.getByRole('navigation', { name: 'Main navigation' }).querySelector('a')
    );
    expect(screen.getByRole('button', { name: 'Open navigation' })).toHaveAttribute(
      'aria-expanded',
      'false'
    );
  });
  it('respects reduced motion while keeping landing content available', () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    );
    try {
      const { container } = mount('/');
      expect(
        screen.getByRole('button', { name: 'Animations paused for reduced motion' })
      ).toBeDisabled();
      expect(container.querySelector('.nv-landing')).toHaveAttribute('data-paused', 'true');
      expect(screen.getByRole('heading', { level: 1 })).toBeVisible();
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
        /Your warehouse\..*In good order\./
      );
      expect(container.querySelector('.lp-motion-ready')).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('blocks protected routes without a session', async () => {
    mount('/platform');
    expect(
      await screen.findByRole('heading', { name: 'Platform administrator sign in' })
    ).toBeVisible();
    expect(calls.some((c) => c.url === '/api/admin/companies')).toBe(false);
  });
  it('supports legacy sign-in URLs and remembers device only when selected', async () => {
    mount('/signin.html?role=supervisor');
    await screen.findByRole('heading', { name: 'Sign in to NEXVAULT' });
    await userEvent.type(screen.getByLabelText('Organization email'), 'owner@test.invalid');
    await userEvent.type(screen.getByLabelText('Password', { selector: 'input' }), 'Password123!');
    await userEvent.click(screen.getByRole('button', { name: 'ENTER WORKSPACE →' }));
    expect(await screen.findByRole('heading', { name: 'Choose your warehouse' })).toBeVisible();
    expect(sessionStorage.getItem(AUTH_KEY)).not.toBeNull();
    expect(localStorage.getItem(AUTH_KEY)).toBeNull();
  });
  it('unlocks through the server without client-side passcode comparison', async () => {
    auth();
    mount('/warehouses');
    await userEvent.click(await screen.findByRole('button', { name: /Mohali Test warehouse/ }));
    await userEvent.type(screen.getByLabelText('Warehouse passcode'), '654321');
    await userEvent.click(screen.getByRole('button', { name: 'Unlock warehouse', exact: true }));
    expect(await screen.findByRole('heading', { name: 'Warehouse Floor' })).toBeVisible();
    expect(sessionStorage.getItem(GRANT_PREFIX + 'WH-TEST')).toBe('warehouse-grant');
    expect(calls.filter((c) => c.url === '/api/warehouse/unlock')).toHaveLength(1);
  });
  it('returns to a requested 3D warehouse after sign-in and warehouse unlock', async () => {
    mount('/warehouses/WH-TEST/3d');
    await screen.findByRole('heading', { name: 'Sign in to NEXVAULT' });
    await userEvent.type(screen.getByLabelText('Organization email'), 'owner@test.invalid');
    await userEvent.type(screen.getByLabelText('Password', { selector: 'input' }), 'Password123!');
    await userEvent.click(screen.getByRole('button', { name: 'ENTER WORKSPACE →' }));
    await userEvent.click(await screen.findByRole('button', { name: /Mohali Test warehouse/ }));
    await userEvent.type(screen.getByLabelText('Warehouse passcode'), '654321');
    await userEvent.click(screen.getByRole('button', { name: 'Unlock warehouse', exact: true }));
    expect(await screen.findByRole('region', { name: '3D warehouse viewport' })).toBeVisible();
    expect(window.location.pathname).toBe('/warehouses/WH-TEST/3d');
  });
  it('opening the floor does not write stock; inbound submits exactly one mutation', async () => {
    auth();
    sessionStorage.setItem(GRANT_PREFIX + 'WH-TEST', 'grant');
    mount('/warehouses/WH-TEST');
    await screen.findByRole('heading', { name: 'Warehouse Floor' });
    expect(calls.filter((c) => c.options.method === 'POST')).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: /STOCK IN \/ OUT/ }));
    await userEvent.type(screen.getAllByLabelText('SKU identifier')[0], 'SKU-TEST');
    await userEvent.type(screen.getByLabelText('Item description'), 'Test item');
    await userEvent.click(screen.getByRole('button', { name: 'Allocate stock' }));
    expect(await screen.findByText('Received 1 × SKU-TEST')).toBeVisible();
    expect(calls.filter((c) => c.url === '/api/warehouse/allocate')).toHaveLength(1);
    expect(calls.some((c) => c.url.includes('/sync'))).toBe(false);
    const mutation = calls.find((c) => c.url === '/api/warehouse/allocate');
    expect(mutation.options.headers.Authorization).toBe('Bearer test-token');
    expect(mutation.options.headers['Idempotency-Key']).toBeTruthy();
  });
  it('company oversight is read-only and renders hostile inventory text safely', async () => {
    auth('company-admin');
    warehouse.racks[0].slots[0].units = [
      { ref: 'U-X', sku: 'SKU-X', name: '<img src=x onerror=alert(1)>', volume: 1, weight: 1 },
    ];
    const { container } = mount('/warehouses/WH-TEST');
    await screen.findByRole('heading', { name: 'Warehouse Floor' });
    expect(screen.queryByRole('button', { name: /STOCK IN \/ OUT/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reset' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /A-01-1.*SKU-X/ }));
    expect(screen.getByText(/<img src=x onerror=alert\(1\)>/)).toBeVisible();
    expect(container.querySelector('img')).toBeNull();
  });
  it('renders the standalone 3D view and accessible slot inspector', async () => {
    auth('company-admin');
    mount('/warehouses/WH-TEST/3d');
    const slot = await screen.findByRole('button', { name: /A-01-1, 0 percent full/ });
    await userEvent.click(slot);
    expect(screen.getByRole('dialog', { name: 'Slot A-01-1' })).toBeVisible();
  });
  it.each([
    {
      button: 'Relocate stock',
      path: '/api/warehouse/transfer',
      body: { fromSlotId: 'A-01-1', toSlotId: 'A-01-2', sku: 'SKU-X', quantity: 1 },
    },
    {
      button: 'Quick pick SKU',
      path: '/api/warehouse/remove',
      body: { slotId: 'A-01-1', sku: 'SKU-X', quantity: 1 },
    },
  ])(
    'submits $button from the inspector footer to the correct stock action',
    async ({ button, path, body }) => {
      auth();
      sessionStorage.setItem(GRANT_PREFIX + 'WH-TEST', 'grant');
      warehouse.racks[0].slots[0].units = [
        { ref: 'U-X', sku: 'SKU-X', name: 'Test stock', volume: 1, weight: 1, velocity: 'medium' },
      ];
      warehouse.racks[0].slots.push({ ...warehouse.racks[0].slots[0], id: 'A-01-2', units: [] });
      mount('/warehouses/WH-TEST');
      await userEvent.click(await screen.findByRole('button', { name: /A-01-1.*SKU-X/ }));
      await userEvent.selectOptions(
        screen.getByLabelText('Destination (for relocation)'),
        'A-01-2'
      );
      await userEvent.click(screen.getByRole('button', { name: button, exact: true }));
      await waitFor(() => expect(calls.filter((c) => c.url === path)).toHaveLength(1));
      expect(JSON.parse(calls.find((c) => c.url === path).options.body)).toMatchObject({
        ...body,
        warehouseId: 'WH-TEST',
      });
    }
  );
  it('sign-out clears the token, old session data and warehouse grants', async () => {
    auth();
    sessionStorage.setItem(GRANT_PREFIX + 'WH-TEST', 'grant');
    localStorage.setItem('nexvault-jwt', 'legacy');
    mount('/warehouses');
    await userEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('heading', { name: 'Sign in to NEXVAULT' })).toBeVisible();
    expect(sessionStorage.getItem(AUTH_KEY)).toBeNull();
    expect(sessionStorage.getItem(GRANT_PREFIX + 'WH-TEST')).toBeNull();
    expect(localStorage.getItem('nexvault-jwt')).toBeNull();
  });
  it('registration rejects mismatched passwords before posting', async () => {
    mount('/signup');
    await userEvent.type(screen.getByLabelText('Company name'), 'New company');
    await userEvent.type(screen.getByLabelText('Contact person'), 'Owner');
    await userEvent.type(screen.getByLabelText('Company email'), 'new@test.invalid');
    await userEvent.type(screen.getByLabelText('Password', { selector: 'input' }), 'Password123!');
    await userEvent.type(screen.getByLabelText('Confirm password'), 'Different123!');
    await userEvent.click(screen.getByRole('button', { name: 'SEND REGISTRATION →' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The two passwords do not match.');
    expect(calls.some((c) => c.url === '/api/auth/register')).toBe(false);
  });
});
