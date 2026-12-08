import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import App from './App';
import { AUTH_KEY, GRANT_PREFIX } from './lib/api';

let warehouse, user, calls, readError;
const unit = (sku, volume, weight, name = sku) => ({
  ref: sku,
  sku,
  name,
  volume,
  weight,
  velocity: 'medium',
  fragile: false,
});
const slot = (id, units = [], maxVolume = 100, maxWeight = 100) => ({
  id,
  bay: 1,
  level: 1,
  maxVolume,
  maxWeight,
  units,
});
beforeEach(() => {
  user = {
    id: 'floor-company',
    role: 'supervisor',
    email: 'floor@example.test',
    company: 'Northstar Logistics',
  };
  warehouse = {
    id: 'WH-FLOOR',
    name: 'Mohali hub',
    sector: 'Mohali',
    racks: [
      {
        id: 'A',
        name: 'Rack A',
        zone: 'Fast-pick',
        distanceFromDock: 1,
        slots: [
          slot('A-01-1', [
            unit('SKU-CABLE', 40, 10, 'Cable box'),
            unit('SKU-CABLE', 40, 10, 'Cable box'),
          ]),
          slot('A-01-2'),
        ],
      },
      {
        id: 'B',
        name: 'Rack B',
        zone: 'Reserve',
        distanceFromDock: 4,
        slots: [
          slot('B-01-1', [unit('SKU-WRAP', 90, 10, 'Pallet wrap')]),
          slot('B-01-2', [unit('SKU-HEAVY', 10, 95, 'Heavy cartons')]),
          slot('B-01-3', [], 0, 0),
        ],
      },
    ],
    pending: [
      unit('SKU-WAIT', 40, 5, 'Waiting cartons'),
      unit('SKU-WAIT', 40, 5, 'Waiting cartons'),
    ],
    log: [],
  };
  calls = [];
  readError = false;
  sessionStorage.setItem(AUTH_KEY, JSON.stringify({ user, token: 'floor-token' }));
  sessionStorage.setItem(GRANT_PREFIX + warehouse.id, 'floor-grant');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, options = {}) => {
      calls.push({ url, options });
      let data = { success: true },
        status = 200;
      if (url === '/api/auth/me') data.user = user;
      else if (url === '/api/warehouse/WH-FLOOR') {
        if (readError) {
          status = 503;
          data = { message: 'Floor refresh unavailable.' };
        } else data.warehouse = structuredClone(warehouse);
      }
      return { ok: status === 200, status, json: async () => data };
    })
  );
});
function mount(path = '/warehouses/WH-FLOOR') {
  window.history.replaceState({}, '', path);
  return render(<App />);
}
async function ready(path) {
  mount(path);
  return screen.findByRole('region', { name: 'Warehouse floor summary' });
}
const writes = () => calls.filter((call) => call.options.method === 'POST');

it('shows stored units separately from waiting stock and reports actual volume and occupancy', async () => {
  const summary = await ready();
  expect(within(summary).getByText('45%')).toBeVisible();
  expect(within(summary).getByText('180 / 400 L used')).toBeVisible();
  expect(within(summary).getByText('3 occupied · 5 total slots')).toBeVisible();
  expect(within(summary).getByText('3 distinct SKUs · excludes waiting stock')).toBeVisible();
  expect(screen.getByText('2 units waiting')).toBeVisible();
  expect(writes()).toHaveLength(0);
});
it('keeps whole-rack volume and warehouse totals unchanged after search and slot filtering', async () => {
  const summary = await ready();
  await userEvent.type(screen.getByLabelText('Search floor'), '  FAST cable  ');
  const rack = screen.getByRole('article', { name: 'Rack A' });
  expect(within(rack).getByRole('meter', { name: 'Whole rack volume for Rack A' })).toHaveAttribute(
    'aria-valuenow',
    '40'
  );
  expect(
    within(rack).getByText('Showing 1 of 2 slots · rack totals include all slots')
  ).toBeVisible();
  expect(within(summary).getByText('45%')).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Clear filters', exact: true }));
  await userEvent.click(screen.getByRole('button', { name: 'Empty', exact: true }));
  expect(
    within(screen.getByRole('article', { name: 'Rack A' })).getByRole('meter', {
      name: 'Whole rack volume for Rack A',
    })
  ).toHaveAttribute('aria-valuenow', '40');
  expect(writes()).toHaveLength(0);
});
it('combines rack and volume filters, identifies weight pressure separately and clears an empty result', async () => {
  await ready();
  expect(screen.getByRole('button', { name: /Inspect slot B-01-2/ })).toHaveTextContent(
    'Weight ≥85%'
  );
  await userEvent.selectOptions(screen.getByLabelText('Filter by rack'), 'B');
  await userEvent.click(screen.getByRole('button', { name: 'Volume ≥85%', exact: true }));
  expect(screen.getAllByRole('button', { name: /Inspect slot/ })).toHaveLength(1);
  expect(screen.getByRole('button', { name: /Inspect slot B-01-1/ })).toBeVisible();
  await userEvent.type(screen.getByLabelText('Search floor'), 'not-a-product');
  expect(screen.getByRole('heading', { name: 'No slots match this view' })).toBeVisible();
  await userEvent.click(screen.getAllByRole('button', { name: 'Clear filters', exact: true })[0]);
  expect(screen.getAllByRole('button', { name: /Inspect slot/ })).toHaveLength(5);
  expect(screen.getByLabelText('Filter by rack')).toHaveValue('all');
  await userEvent.click(screen.getByRole('button', { name: 'Volume <40%', exact: true }));
  expect(screen.getAllByRole('button', { name: /Inspect slot/ })).toHaveLength(2);
  expect(screen.queryByRole('button', { name: /Inspect slot B-01-3/ })).toBeNull();
});
it('restores floor search and filters through a full-screen 3D round trip', async () => {
  await ready('/warehouses/WH-FLOOR?q=wrap&capacity=near-full&rack=B#locations');
  expect(screen.getByRole('button', { name: /Inspect slot B-01-1/ })).toBeVisible();
  await userEvent.click(screen.getByRole('link', { name: '3D full window ↗', exact: true }));
  await userEvent.click(await screen.findByRole('link', { name: '← Floor Plan', exact: true }));
  expect(await screen.findByLabelText('Search floor')).toHaveValue('wrap');
  expect(screen.getByLabelText('Filter by rack')).toHaveValue('B');
  expect(screen.getByRole('button', { name: 'Volume ≥85%', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  expect(window.location.search + window.location.hash).toBe(
    '?q=wrap&capacity=near-full&rack=B#locations'
  );
});
it('inspects mixed-size units of one SKU using correct totals and keeps the existing stock actions', async () => {
  warehouse.racks[0].slots[0].units[1] = {
    ...unit('SKU-CABLE', 25.125, 2, 'Cable box'),
    ref: 'second',
  };
  await ready();
  await userEvent.click(screen.getByRole('button', { name: /Inspect slot A-01-1/ }));
  const dialog = screen.getByRole('dialog', { name: 'Slot A-01-1' });
  expect(within(dialog).getByText('65.125 L · 12 kg total')).toBeVisible();
  expect(within(dialog).getByRole('meter', { name: 'Weight load' })).toHaveAttribute(
    'aria-valuenow',
    '12'
  );
  expect(within(dialog).getByRole('button', { name: 'Relocate stock', exact: true })).toBeVisible();
  expect(within(dialog).getByRole('button', { name: 'Quick pick SKU', exact: true })).toBeVisible();
  await userEvent.click(within(dialog).getByRole('button', { name: 'Close', exact: true }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(writes()).toHaveLength(0);
});
it('handles empty slots and missing capacity without invalid percentages or movement forms', async () => {
  await ready();
  await userEvent.click(screen.getByRole('button', { name: /Inspect slot B-01-3/ }));
  const dialog = screen.getByRole('dialog', { name: 'Slot B-01-3' });
  expect(within(dialog).getByText('No stock is stored in this slot.')).toBeVisible();
  expect(within(dialog).getAllByText('Not set')).toHaveLength(2);
  expect(dialog).not.toHaveTextContent(/Infinity|NaN/);
  expect(within(dialog).queryByRole('button', { name: 'Relocate stock' })).toBeNull();
  expect(within(dialog).getByRole('button', { name: 'Close', exact: true })).toBeVisible();
});
it.each(['company-admin', 'platform-admin'])(
  'keeps the %s floor and inspector read-only',
  async (role) => {
    user = { ...user, role };
    sessionStorage.setItem(AUTH_KEY, JSON.stringify({ user, token: 'floor-token' }));
    await ready();
    await userEvent.click(screen.getByRole('button', { name: /Inspect slot A-01-1/ }));
    const dialog = screen.getByRole('dialog');
    expect(
      within(dialog).getByText('Read-only view. Stock changes are available to supervisors.')
    ).toBeVisible();
    expect(within(dialog).queryByRole('button', { name: 'Quick pick SKU' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reset', exact: true })).toBeNull();
    expect(writes()).toHaveLength(0);
  }
);
it('distinguishes a warehouse without slots from a filtered-empty floor', async () => {
  warehouse.racks = [];
  await ready();
  expect(screen.getByRole('heading', { name: 'No storage slots configured' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Refresh warehouse' })).toBeVisible();
  expect(screen.queryByText('NaN%')).toBeNull();
});
it('keeps the last floor snapshot after a failed refresh and recovers without losing filters', async () => {
  await ready('/warehouses/WH-FLOOR?q=cable');
  readError = true;
  await userEvent.click(screen.getByRole('button', { name: 'Refresh ↻', exact: true }));
  expect(
    await screen.findByText('Update delayed · showing the last successful snapshot')
  ).toBeVisible();
  expect(screen.getByRole('region', { name: 'Warehouse floor summary' })).toHaveTextContent(
    '180 / 400 L used'
  );
  expect(screen.getByLabelText('Search floor')).toHaveValue('cable');
  readError = false;
  await userEvent.click(screen.getByRole('button', { name: 'Retry', exact: true }));
  expect(await screen.findByText('Warehouse snapshot · refreshes every 15 seconds')).toBeVisible();
});
