import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import App from './App';
import { AUTH_KEY, GRANT_PREFIX } from './lib/api';
import { suggestions } from './lib/warehouse';
import {
  capacityRows,
  filterMovements,
  inventoryRows,
  movementRows,
  movementsCSV,
  stockReportCSV,
} from './lib/reports';

let warehouse, user, calls, history, historyError, blob;
const unit = (sku, volume, weight, other = {}) => ({
  ref: crypto.randomUUID(),
  sku,
  name: sku + ' cartons',
  volume,
  weight,
  velocity: 'medium',
  ...other,
});
const slot = (id, units = [], maxVolume = 100, maxWeight = 100) => ({
  id,
  bay: 1,
  level: 1,
  units,
  maxVolume,
  maxWeight,
});
beforeEach(() => {
  user = {
    id: 'company-insights',
    role: 'supervisor',
    email: 'insights@example.test',
    company: 'Test company',
  };
  warehouse = {
    id: 'WH-INSIGHTS',
    name: 'Test facility',
    sector: 'Mohali',
    pending: [unit('WAIT', 8, 3)],
    log: [],
    racks: [
      {
        id: 'A',
        name: 'Rack A',
        zone: 'Shared zone',
        distanceFromDock: 1,
        slots: [slot('A-01-1', [unit('MIXED', 20, 2), unit('MIXED', 35, 7)]), slot('A-01-2')],
      },
      {
        id: 'B',
        name: 'Rack B',
        zone: 'Shared zone',
        distanceFromDock: 4,
        slots: [slot('B-01-1', [unit('FAST', 95, 90, { velocity: 'fast' })])],
      },
    ],
  };
  history = {
    success: true,
    movements: [
      {
        _id: 'in-1',
        type: 'inbound',
        createdAt: '2026-12-07T12:00:00Z',
        email: 'staff@example.test',
        idempotencyKey: 'PRIVATE-KEY',
        requestHash: 'PRIVATE-HASH',
        result: {
          message: 'Received 2 × MIXED',
          summary: { requestedQty: 2, placedQty: 2, rejectedQty: 0 },
          placed: [{ sku: 'MIXED', slotId: 'A-01-1' }],
        },
      },
      {
        _id: 'out-1',
        type: 'outbound',
        createdAt: '2026-12-06T12:00:00Z',
        result: { message: 'Removed 1 × FAST from B-01-1', removed: 1, reallocated: [] },
      },
    ],
    legacyAllocations: [
      {
        _id: 'legacy-1',
        allocationRef: 'OLD-001',
        createdAt: '2026-11-01T12:00:00Z',
        batchInput: { sku: 'ARCHIVE', name: 'Earlier goods' },
        summary: { placedQty: 2, rejectedQty: 1 },
        performedBy: { email: 'earlier@example.test' },
      },
    ],
  };
  calls = [];
  historyError = false;
  blob = null;
  sessionStorage.setItem(AUTH_KEY, JSON.stringify({ user, token: 'insights-token' }));
  sessionStorage.setItem(GRANT_PREFIX + warehouse.id, 'insights-grant');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, options = {}) => {
      calls.push({ url, options });
      let data = { success: true },
        status = 200;
      if (url === '/api/auth/me') data.user = user;
      if (url === '/api/warehouse/WH-INSIGHTS') data.warehouse = structuredClone(warehouse);
      if (url === '/api/warehouse/allocations/WH-INSIGHTS') {
        status = historyError ? 503 : 200;
        data = historyError ? { message: 'History unavailable.' } : structuredClone(history);
      }
      return { ok: status === 200, status, json: async () => data };
    })
  );
  vi.spyOn(URL, 'createObjectURL').mockImplementation((value) => {
    blob = value;
    return 'blob:report';
  });
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});
async function ready(role) {
  if (role) {
    user.role = role;
    sessionStorage.setItem(AUTH_KEY, JSON.stringify({ user, token: 'insights-token' }));
  }
  window.history.replaceState({}, '', '/warehouses/WH-INSIGHTS');
  render(<App />);
  await screen.findByRole('heading', { name: 'Warehouse Floor' });
  await userEvent.click(screen.getByRole('button', { name: /REPORTS/ }));
  return screen.findByRole('region', { name: 'Warehouse reports' });
}
async function showHistory() {
  await userEvent.click(screen.getByRole('button', { name: 'Movement history', exact: true }));
  return screen.findByRole('heading', { name: 'Received 2 × MIXED' });
}
const writes = () => calls.filter((call) => call.options.method === 'POST');

it('reports actual mixed-size unit totals, separates waiting stock and keeps whole-warehouse totals under filters', async () => {
  const view = await ready();
  const totals = within(view).getByLabelText('Whole warehouse report totals');
  expect(within(totals).getByText('50%')).toBeVisible();
  expect(within(totals).getByText('99 kg')).toBeVisible();
  expect(within(totals).getByText('8 L · 3 kg awaiting placement')).toBeVisible();
  const row = screen.getByRole('row', { name: /MIXED cartons/ });
  expect(within(row).getByText('55 L')).toBeVisible();
  expect(within(row).getByText('9 kg')).toBeVisible();
  await userEvent.type(screen.getByLabelText('Search inventory'), ' mixed shared ');
  expect(screen.getByRole('status')).toHaveTextContent('1 matching rows · 2 units · 55 L · 9 kg');
  expect(within(totals).getByText('50%')).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Export filtered inventory ↓' }));
  expect(await blob.text()).toContain('"MIXED"');
  expect(await blob.text()).not.toContain('"WAIT"');
  expect(await blob.text()).not.toContain('"FAST"');
  expect(writes()).toHaveLength(0);
});
it('filters waiting inventory, explains no rack assignment and recovers a filtered-empty view', async () => {
  await ready();
  await userEvent.selectOptions(screen.getByLabelText('Stock status'), 'Waiting');
  expect(screen.getByText('Waiting queue · no slot assigned')).toBeVisible();
  await userEvent.selectOptions(screen.getByLabelText('Inventory rack'), 'A');
  expect(screen.getByRole('heading', { name: 'No inventory matches these filters' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Export filtered inventory ↓' })).toBeDisabled();
  await userEvent.click(screen.getAllByRole('button', { name: 'Clear filters' })[0]);
  await userEvent.click(screen.getByRole('button', { name: 'Inspect inventory slot A-01-1' }));
  expect(screen.getByRole('dialog', { name: 'Slot A-01-1' })).toBeVisible();
  expect(writes()).toHaveLength(0);
});
it('groups shared zones using weighted capacities', async () => {
  await ready();
  await userEvent.click(screen.getByRole('button', { name: 'Capacity', exact: true }));
  expect(screen.getAllByRole('row')).toHaveLength(3);
  await userEvent.selectOptions(screen.getByLabelText('Group capacity by'), 'zone');
  expect(screen.getAllByRole('row')).toHaveLength(2);
  expect(
    within(screen.getByRole('region', { name: 'Capacity results' })).getByText('150 / 300 L')
  ).toBeVisible();
  expect(screen.getByText('99 / 300 kg')).toBeVisible();
  expect(screen.queryByText(/Dock distance/)).toBeNull();
});
it('loads saved current and earlier records, searches structured locations and preserves authorization', async () => {
  await ready();
  await showHistory();
  expect(screen.getByRole('heading', { name: 'ARCHIVE — Earlier goods' })).toBeVisible();
  expect(screen.getByText(/^History loaded/)).not.toHaveTextContent('Date not recorded');
  expect(screen.getByText(/Latest 50 stock movements and 20 earlier allocation/)).toBeVisible();
  await userEvent.type(screen.getByLabelText('Search movements'), ' a-01-1 staff ');
  expect(screen.getByRole('status')).toHaveTextContent('1 matching records');
  expect(screen.queryByRole('heading', { name: /Removed 1/ })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Export filtered movements ↓' }));
  const content = await blob.text();
  expect(content).toContain('2026-12-07T12:00:00.000Z');
  expect(content).not.toContain('PRIVATE-KEY');
  expect(content).not.toContain('PRIVATE-HASH');
  const request = calls.find((call) => call.url.includes('/allocations/'));
  expect(request.options.headers.Authorization).toBe('Bearer insights-token');
  expect(request.options.headers['X-Warehouse-Access']).toBe('insights-grant');
  expect(writes()).toHaveLength(0);
});
it('combines movement type and inclusive local dates, rejects reversed dates and clears filters', async () => {
  await ready();
  await showHistory();
  await userEvent.selectOptions(screen.getByLabelText('Movement type'), 'outbound');
  await userEvent.type(screen.getByLabelText('From date'), '2026-12-06');
  await userEvent.type(screen.getByLabelText('To date'), '2026-12-06');
  expect(screen.getByRole('heading', { name: /Removed 1/ })).toBeVisible();
  expect(screen.queryByRole('heading', { name: /Received 2/ })).toBeNull();
  await userEvent.clear(screen.getByLabelText('From date'));
  await userEvent.type(screen.getByLabelText('From date'), '2026-12-07');
  expect(screen.getByRole('alert')).toHaveTextContent('From date must be on or before To date');
  expect(screen.getByRole('button', { name: 'Export filtered movements ↓' })).toBeDisabled();
  await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
  expect(screen.getByRole('heading', { name: 'Received 2 × MIXED' })).toBeVisible();
});
it('retains loaded history during refresh failure and retries without stock writes', async () => {
  await ready();
  await showHistory();
  historyError = true;
  await userEvent.click(screen.getByRole('button', { name: 'Refresh history ↻' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('History unavailable.');
  expect(screen.getByRole('heading', { name: 'Received 2 × MIXED' })).toBeVisible();
  historyError = false;
  await userEvent.click(screen.getByRole('button', { name: 'Retry', exact: true }));
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  expect(writes()).toHaveLength(0);
});
it('shows initial history failure and genuine empty states without claiming no saved records on error', async () => {
  await ready();
  historyError = true;
  await userEvent.click(screen.getByRole('button', { name: 'Movement history', exact: true }));
  expect(await screen.findByRole('alert')).toHaveTextContent('History unavailable.');
  expect(screen.queryByRole('heading', { name: 'No saved movements yet' })).toBeNull();
  historyError = false;
  history = { success: true, movements: [], legacyAllocations: [] };
  await userEvent.click(screen.getByRole('button', { name: 'Retry', exact: true }));
  expect(await screen.findByRole('heading', { name: 'No saved movements yet' })).toBeVisible();
});
it('paginates loaded history while exporting every filtered record and supports read-only oversight', async () => {
  history.movements = Array.from({ length: 15 }, (_, i) => ({
    ...history.movements[0],
    _id: 'event-' + i,
    result: { ...history.movements[0].result, message: 'Receipt ' + i },
  }));
  await ready('company-admin');
  expect(screen.queryByRole('button', { name: /OPTIMIZER/ })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Movement history', exact: true }));
  await screen.findByRole('heading', { name: 'Receipt 0' });
  expect(screen.getAllByRole('article')).toHaveLength(10);
  await userEvent.click(screen.getByRole('button', { name: 'Export filtered movements ↓' }));
  expect((await blob.text()).split('\r\n')).toHaveLength(17);
  await userEvent.click(screen.getByRole('button', { name: /Show more movements/ }));
  expect(screen.getAllByRole('article')).toHaveLength(16);
  expect(writes()).toHaveLength(0);
});
it('links optimizer evidence to inspection, filters findings and routes waiting stock to existing forms', async () => {
  await ready();
  await userEvent.click(screen.getByRole('button', { name: /OPTIMIZER/ }));
  expect(screen.getByText(/One FAST unit.*Dock rank 4 → 1/)).toBeVisible();
  await userEvent.selectOptions(screen.getByLabelText('Finding type'), 'Pick proximity');
  await userEvent.click(screen.getByRole('button', { name: 'Inspect B-01-1' }));
  expect(screen.getByRole('dialog', { name: 'Slot B-01-1' })).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
  await userEvent.selectOptions(screen.getByLabelText('Finding type'), 'Fragility');
  expect(screen.getByRole('heading', { name: 'No findings of this type' })).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
  await userEvent.click(screen.getByRole('button', { name: 'Review waiting stock →' }));
  expect(screen.getByRole('heading', { name: 'Waiting for space' })).toBeVisible();
  expect(writes()).toHaveLength(0);
});
it('only suggests feasible one-unit near-dock placements, respects exact thresholds and detects weight/fragility', () => {
  const original = structuredClone(warehouse);
  expect(suggestions(warehouse).some((flag) => flag.type === 'Pick proximity')).toBe(true);
  warehouse.racks[0].slots[1].maxWeight = 10;
  expect(suggestions(warehouse).some((flag) => flag.type === 'Pick proximity')).toBe(false);
  warehouse.racks[1].slots[0].units[0].volume = 91.9;
  expect(suggestions(warehouse).some((flag) => flag.type === 'Volume pressure')).toBe(false);
  warehouse.racks[1].slots[0].units.push(unit('FRAGILE', 1, 1, { fragile: true }));
  expect(suggestions(warehouse).some((flag) => flag.type === 'Fragility')).toBe(true);
  expect(suggestions(original).some((flag) => flag.type === 'Weight pressure')).toBe(true);
});
it('exports escaped text and actual totals, omits unknown dates, and never changes source records', () => {
  warehouse.pending[0].name = '=SUM(1,2)\n"fragile"';
  const before = structuredClone(warehouse),
    rows = inventoryRows(warehouse);
  expect(stockReportCSV(warehouse, rows)).toContain('"\'=SUM(1,2)\n""fragile"""');
  expect(stockReportCSV(warehouse, rows)).toContain('"2","55","9"');
  expect(warehouse).toEqual(before);
  const records = movementRows(history);
  expect(filterMovements(records, { from: '2026-12-07', to: '2026-12-07' })).toHaveLength(1);
  expect(movementsCSV(warehouse, [{ ...records[0], at: 'invalid' }])).not.toContain('Invalid Date');
  const capacities = capacityRows({
    ...warehouse,
    racks: [{ id: 'Z', name: 'Zero', slots: [slot('ZERO', [], 0, 0)] }],
  });
  expect(capacities[0].maxVolume).toBe(0);
});
it('shows empty inventory and unknown capacity without misleading percentages', async () => {
  warehouse.racks = [
    {
      id: 'Z',
      name: 'Unconfigured rack',
      zone: 'Reserve',
      distanceFromDock: 1,
      slots: [slot('ZERO', [], 0, 0)],
    },
  ];
  warehouse.pending = [];
  await ready();
  expect(screen.getByRole('heading', { name: 'No stock recorded' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Export filtered inventory ↓' })).toBeDisabled();
  await userEvent.click(screen.getByRole('button', { name: 'Capacity', exact: true }));
  expect(
    within(screen.getByRole('region', { name: 'Capacity results' })).getAllByText('Not set')
  ).toHaveLength(2);
  expect(document.body).not.toHaveTextContent('NaN');
  await userEvent.click(screen.getByRole('button', { name: /OPTIMIZER/ }));
  expect(screen.getByRole('heading', { name: 'No findings in this snapshot' })).toBeVisible();
  expect(writes()).toHaveLength(0);
});
