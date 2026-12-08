import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import App from './App';
import { AUTH_KEY, GRANT_PREFIX } from './lib/api';

let sites, calls, failList, failWarehouse, heldUnlock;
const user = {
  id: 'picker-company',
  role: 'supervisor',
  company: 'Northstar Logistics',
  email: 'supervisor@example.test',
};
function warehouse(id) {
  const site = sites.find((entry) => entry.id === id);
  return {
    id,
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
  };
}
beforeEach(() => {
  sites = [
    {
      id: 'WH-MOHALI',
      name: 'Mohali hub',
      city: 'Mohali',
      stats: {
        totalSlots: 10,
        emptySlots: 2,
        usedLitres: 800,
        totalLitres: 1000,
        capacityUsed: 80,
        pending: 3,
      },
    },
    {
      id: 'WH-DELHI',
      name: 'Delhi reserve',
      city: 'Delhi',
      stats: {
        totalSlots: 20,
        emptySlots: 20,
        usedLitres: 0,
        totalLitres: 9000,
        capacityUsed: 0,
        pending: 0,
      },
    },
  ];
  calls = [];
  failList = false;
  failWarehouse = false;
  heldUnlock = null;
  sessionStorage.setItem(AUTH_KEY, JSON.stringify({ token: 'picker-account-token', user }));
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, options = {}) => {
      calls.push({ url, options });
      let data = { success: true },
        status = 200;
      if (url === '/api/auth/me') data.user = user;
      else if (url.startsWith('/api/warehouse/company/')) {
        if (failList) {
          status = 503;
          data = { message: 'Warehouse list unavailable.' };
        } else data.warehouses = structuredClone(sites);
      } else if (url === '/api/warehouse/unlock') {
        if (heldUnlock) await heldUnlock;
        const body = JSON.parse(options.body);
        if (body.passcode === '654321') data.accessToken = 'issued-' + body.warehouseId;
        else {
          status = 403;
          data = { message: 'Incorrect warehouse passcode.' };
        }
      } else if (url.startsWith('/api/warehouse/')) {
        const id = url.split('/').pop();
        if (failWarehouse) {
          status = 503;
          data = { message: 'Warehouse connection unavailable.' };
        } else if (['cached-valid', 'issued-' + id].includes(options.headers['X-Warehouse-Access']))
          data.warehouse = warehouse(id);
        else {
          status = 403;
          data = { message: 'Unlock this warehouse with its passcode first.' };
        }
      }
      return { ok: status === 200, status, json: async () => data };
    })
  );
});
function mount(path = '/warehouses') {
  window.history.replaceState({}, '', path);
  return render(<App />);
}
async function chooseMohali() {
  const card = await screen.findByRole('article', { name: 'Mohali hub', exact: true });
  await userEvent.click(
    within(card).getByRole('button', { name: 'Open Mohali Mohali hub', exact: true })
  );
}
async function enterPasscode(value = '654321') {
  await userEvent.type(await screen.findByLabelText('Warehouse passcode'), value);
  await userEvent.click(screen.getByRole('button', { name: 'Unlock warehouse', exact: true }));
}
const unlocks = () => calls.filter((call) => call.url === '/api/warehouse/unlock');

it('restores URL filters and shows actual capacity totals without exposing warehouse passcodes', async () => {
  mount('/warehouses?capacity=busy&q=Mohali&sort=capacity');
  const summary = await screen.findByRole('region', { name: 'Warehouse selection summary' });
  expect(within(summary).getByText('8%')).toBeVisible();
  expect(within(summary).getByText('800 / 10,000 L used')).toBeVisible();
  expect(screen.getByRole('article', { name: 'Mohali hub' })).toBeVisible();
  expect(screen.queryByRole('article', { name: 'Delhi reserve' })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Clear filters', exact: true }));
  await userEvent.selectOptions(screen.getByLabelText('Sort warehouses'), 'capacity');
  expect(screen.getAllByRole('article')[0]).toHaveAccessibleName('Mohali hub');
  await userEvent.type(screen.getByLabelText('Search warehouses'), 'WH-DELHI');
  expect(screen.getByRole('article', { name: 'Delhi reserve' })).toBeVisible();
  expect(unlocks()).toHaveLength(0);
});
it('recovers from an empty search without changing the company warehouse list', async () => {
  mount();
  await screen.findByRole('article', { name: 'Mohali hub' });
  await userEvent.type(screen.getByLabelText('Search warehouses'), 'not-a-warehouse');
  expect(screen.getByRole('heading', { name: 'No matching warehouses' })).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Clear filters', exact: true }));
  expect(screen.getAllByRole('article')).toHaveLength(2);
  expect(screen.getByLabelText('Search warehouses')).toHaveValue('');
  expect(unlocks()).toHaveLength(0);
});
it('supports show/hide, keeps input after a wrong code, and opens after a successful server unlock', async () => {
  mount('/warehouses?view=3d');
  await chooseMohali();
  const input = screen.getByLabelText('Warehouse passcode');
  expect(input).toHaveAttribute('type', 'password');
  await userEvent.type(input, '000000');
  await userEvent.click(screen.getByRole('button', { name: 'Show passcode', exact: true }));
  expect(input).toHaveAttribute('type', 'text');
  await userEvent.click(screen.getByRole('button', { name: 'Unlock warehouse', exact: true }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Incorrect warehouse passcode.');
  expect(input).toHaveValue('000000');
  expect(sessionStorage.getItem(GRANT_PREFIX + 'WH-MOHALI')).toBeNull();
  expect(sessionStorage.getItem(AUTH_KEY)).not.toBeNull();
  await userEvent.clear(input);
  await userEvent.type(input, '654321');
  await userEvent.click(screen.getByRole('button', { name: 'Unlock warehouse', exact: true }));
  expect(
    await screen.findByRole('heading', { name: 'Warehouse Floor', exact: true })
  ).toBeVisible();
  expect(sessionStorage.getItem(GRANT_PREFIX + 'WH-MOHALI')).toBe('issued-WH-MOHALI');
  expect(JSON.parse(unlocks()[1].options.body)).toEqual({
    warehouseId: 'WH-MOHALI',
    passcode: '654321',
  });
});
it('preserves a requested 3D path, query and hash while changing picker filters', async () => {
  mount('/warehouses/WH-MOHALI/3d?focus=A-01-1#rack');
  await screen.findByRole('article', { name: 'Mohali hub' });
  expect(screen.getByText(/Mohali hub · 3D view/)).toBeVisible();
  await userEvent.type(screen.getByLabelText('Search warehouses'), 'Mohali');
  await userEvent.selectOptions(screen.getByLabelText('Filter warehouses by capacity'), 'busy');
  await chooseMohali();
  await enterPasscode();
  expect(await screen.findByRole('region', { name: '3D warehouse viewport' })).toBeVisible();
  expect(window.location.pathname + window.location.search + window.location.hash).toBe(
    '/warehouses/WH-MOHALI/3d?focus=A-01-1#rack'
  );
});
it('checks a saved grant with the server before reusing it, without posting a passcode', async () => {
  sessionStorage.setItem(GRANT_PREFIX + 'WH-MOHALI', 'cached-valid');
  mount();
  await chooseMohali();
  expect(
    await screen.findByRole('heading', { name: 'Warehouse Floor', exact: true })
  ).toBeVisible();
  expect(
    calls.some(
      (call) =>
        call.url === '/api/warehouse/WH-MOHALI' &&
        call.options.headers['X-Warehouse-Access'] === 'cached-valid'
    )
  ).toBe(true);
  expect(unlocks()).toHaveLength(0);
});
it('removes a rejected saved grant and requests a new passcode without ending account sign-in', async () => {
  sessionStorage.setItem(GRANT_PREFIX + 'WH-MOHALI', 'expired-grant');
  mount();
  await chooseMohali();
  expect(await screen.findByText(/Saved access could not be reused/)).toBeVisible();
  expect(sessionStorage.getItem(GRANT_PREFIX + 'WH-MOHALI')).toBeNull();
  expect(sessionStorage.getItem(AUTH_KEY)).not.toBeNull();
  await enterPasscode();
  expect(
    await screen.findByRole('heading', { name: 'Warehouse Floor', exact: true })
  ).toBeVisible();
});
it('retains a saved grant through a connection failure and allows retrying the server check', async () => {
  sessionStorage.setItem(GRANT_PREFIX + 'WH-MOHALI', 'cached-valid');
  failWarehouse = true;
  mount();
  await chooseMohali();
  expect(await screen.findByRole('alert')).toHaveTextContent('Warehouse connection unavailable.');
  expect(sessionStorage.getItem(GRANT_PREFIX + 'WH-MOHALI')).toBe('cached-valid');
  failWarehouse = false;
  await userEvent.click(screen.getByRole('button', { name: 'Retry access check', exact: true }));
  expect(
    await screen.findByRole('heading', { name: 'Warehouse Floor', exact: true })
  ).toBeVisible();
  expect(unlocks()).toHaveLength(0);
});
it('guards duplicate unlock submissions while the first request is pending', async () => {
  mount();
  await chooseMohali();
  await userEvent.type(screen.getByLabelText('Warehouse passcode'), '654321');
  let release;
  heldUnlock = new Promise((resolve) => {
    release = resolve;
  });
  const form = screen
    .getByRole('dialog', { name: 'Unlock Mohali hub', exact: true })
    .querySelector('form');
  fireEvent.submit(form);
  fireEvent.submit(form);
  expect(unlocks()).toHaveLength(1);
  expect(screen.getByRole('button', { name: 'Unlocking…', exact: true })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Cancel', exact: true })).toBeDisabled();
  release();
  expect(
    await screen.findByRole('heading', { name: 'Warehouse Floor', exact: true })
  ).toBeVisible();
});
it('renews rejected warehouse access and resumes the original 3D destination', async () => {
  sessionStorage.setItem(GRANT_PREFIX + 'WH-MOHALI', 'expired-grant');
  mount('/warehouses/WH-MOHALI/3d?focus=A#rack');
  await userEvent.click(
    await screen.findByRole('link', { name: 'Unlock this warehouse again', exact: true })
  );
  await chooseMohali();
  await enterPasscode();
  expect(await screen.findByRole('region', { name: '3D warehouse viewport' })).toBeVisible();
  expect(window.location.pathname + window.location.search + window.location.hash).toBe(
    '/warehouses/WH-MOHALI/3d?focus=A#rack'
  );
});
it('restores picker filters through the 3D-to-floor and Change site journey', async () => {
  mount('/warehouses?q=Mohali&capacity=busy');
  await chooseMohali();
  await enterPasscode();
  await userEvent.click(await screen.findByRole('link', { name: '3D full window ↗', exact: true }));
  await screen.findByRole('region', { name: '3D warehouse viewport' });
  await userEvent.click(screen.getByRole('link', { name: /floor/i }));
  await screen.findByRole('heading', { name: 'Warehouse Floor', exact: true });
  await userEvent.click(screen.getByRole('link', { name: /Change warehouse/ }));
  expect(await screen.findByLabelText('Search warehouses')).toHaveValue('Mohali');
  expect(screen.getByLabelText('Filter warehouses by capacity')).toHaveValue('busy');
  expect(window.location.search).toBe('?q=Mohali&capacity=busy');
  expect(unlocks()).toHaveLength(1);
});
it('distinguishes a failed list request from a genuine company with no warehouses', async () => {
  failList = true;
  mount();
  expect(
    await screen.findByRole('heading', { name: 'Your warehouses could not be loaded' })
  ).toBeVisible();
  expect(screen.queryByRole('region', { name: 'Warehouse selection summary' })).toBeNull();
  sites = [];
  failList = false;
  await userEvent.click(screen.getByRole('button', { name: 'Retry', exact: true }));
  expect(await screen.findByRole('heading', { name: 'No warehouses available yet' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Refresh warehouse list', exact: true })).toBeVisible();
});
