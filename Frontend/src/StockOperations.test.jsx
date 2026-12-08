import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import App from './App';
import { AUTH_KEY, GRANT_PREFIX } from './lib/api';
import { destinationIssue, loadStockRetry, saveStockRetry, waitingReasons } from './lib/stock';

let warehouse, calls, failWrite, dropReply, held, partial, committed, results;
const user = {
  id: 'stock-company',
  role: 'supervisor',
  email: 'stock@example.test',
  company: 'Stock Logistics',
};
const unit = (ref, sku, volume = 10, weight = 1, fragile = false) => ({
  ref,
  sku,
  name: sku + ' cartons',
  volume,
  weight,
  fragile,
  velocity: 'medium',
});
const retryKey = 'optivault-stock-retry-v3-WH-STOCK';
beforeEach(() => {
  warehouse = {
    id: 'WH-STOCK',
    name: 'Stock warehouse',
    sector: 'Mohali',
    revision: 1,
    racks: [
      {
        id: 'A',
        name: 'Rack A',
        zone: 'General',
        distanceFromDock: 1,
        slots: [
          {
            id: 'A-01-1',
            bay: 1,
            level: 1,
            maxVolume: 100,
            maxWeight: 50,
            units: [unit('a1', 'SKU-A'), unit('a2', 'SKU-A'), unit('b1', 'SKU-B', 20, 2)],
          },
          { id: 'A-01-2', bay: 1, level: 2, maxVolume: 100, maxWeight: 50, units: [] },
          {
            id: 'A-02-1',
            bay: 2,
            level: 1,
            maxVolume: 100,
            maxWeight: 50,
            units: [unit('f1', 'SKU-F', 10, 1, true)],
          },
        ],
      },
    ],
    pending: [unit('w1', 'SKU-WAIT', 1000)],
    log: [],
  };
  calls = [];
  failWrite = false;
  dropReply = false;
  held = null;
  partial = false;
  committed = 0;
  results = new Map();
  sessionStorage.setItem(AUTH_KEY, JSON.stringify({ user, token: 'stock-token' }));
  sessionStorage.setItem(GRANT_PREFIX + warehouse.id, 'stock-grant');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, options = {}) => {
      calls.push({ url, options });
      let data = { success: true },
        status = 200;
      if (url === '/api/auth/me') data.user = user;
      else if (url === '/api/warehouse/WH-STOCK') data.warehouse = structuredClone(warehouse);
      else if (options.method === 'POST') {
        if (held) await held;
        if (failWrite) {
          status = 400;
          data = { message: 'Stock changed. Refresh and choose again.' };
        } else {
          const key = options.headers['Idempotency-Key'];
          if (results.has(key)) data = results.get(key);
          else {
            const body = JSON.parse(options.body),
              slots = warehouse.racks[0].slots;
            committed++;
            warehouse.revision++;
            data = { success: true, revision: warehouse.revision };
            if (url.endsWith('/allocate')) {
              const item = body.item,
                count = partial ? Math.min(1, item.qty) : item.qty;
              const units = Array.from({ length: item.qty }, (_, index) =>
                unit(
                  'new-' + committed + '-' + index,
                  item.sku,
                  Number(((item.l * item.w * item.h) / 1000).toFixed(3)),
                  item.weight,
                  item.fragile
                )
              );
              slots[1].units.push(...units.slice(0, count));
              warehouse.pending.push(...units.slice(count));
              data = {
                ...data,
                message: `Received ${item.qty} × ${item.sku}`,
                placed: units.slice(0, count).map((u) => ({ ...u, slotId: 'A-01-2' })),
                rejected: units.slice(count).map((u) => ({
                  ...u,
                  reason: 'No slot satisfies volume, weight and fragility constraints',
                })),
              };
            } else {
              const source = slots.find((slot) => slot.id === (body.slotId || body.fromSlotId));
              const chosen = source.units.filter((u) => u.sku === body.sku).slice(0, body.quantity);
              const refs = new Set(chosen.map((u) => u.ref));
              source.units = source.units.filter((u) => !refs.has(u.ref));
              if (url.endsWith('/transfer'))
                slots.find((slot) => slot.id === body.toSlotId).units.push(...chosen);
              data = {
                ...data,
                message: url.endsWith('/transfer') ? 'Stock relocated.' : 'Stock picked.',
                removed: chosen.length,
                transferredCount: chosen.length,
                reallocated: [],
              };
            }
            results.set(key, structuredClone(data));
            if (dropReply) {
              dropReply = false;
              throw new TypeError('Reply lost after commit');
            }
          }
        }
      }
      return { ok: status === 200, status, json: async () => structuredClone(data) };
    })
  );
});
function mount() {
  window.history.replaceState({}, '', '/warehouses/WH-STOCK');
  return render(<App />);
}
async function openStock() {
  await userEvent.click(await screen.findByRole('button', { name: /STOCK IN \/ OUT/ }));
  return screen.getByRole('form', { name: 'Receive stock' });
}
async function receipt(sku = 'sku-new', qty = '2') {
  await userEvent.type(screen.getByLabelText('SKU identifier'), sku);
  await userEvent.type(screen.getByLabelText('Item description'), 'New cartons');
  for (const label of ['Length (cm)', 'Width (cm)', 'Height (cm)'])
    fireEvent.change(screen.getByLabelText(label), { target: { value: '10' } });
  fireEvent.change(screen.getByLabelText('Unit weight (kg)'), { target: { value: '1' } });
  fireEvent.change(screen.getByLabelText('Batch quantity'), { target: { value: qty } });
}
async function chooseSource() {
  await userEvent.selectOptions(screen.getByLabelText('Source slot'), 'A-01-1');
}
const posts = () => calls.filter((call) => call.options.method === 'POST');

it('previews receiving totals, normalizes SKU and displays saved partial placement and waiting stock', async () => {
  mount();
  await openStock();
  partial = true;
  await receipt('sku-new', '3');
  expect(screen.getByRole('region', { name: 'Receiving preview' })).toHaveTextContent('3 L · 3 kg');
  await userEvent.click(screen.getByRole('button', { name: 'Allocate stock', exact: true }));
  const result = await screen.findByRole('region', { name: 'Saved movement' });
  expect(result).toHaveTextContent('1 placed');
  expect(result).toHaveTextContent('2 waiting');
  expect(JSON.parse(posts()[0].options.body)).toMatchObject({
    item: { sku: 'SKU-NEW', qty: 3, l: 10, w: 10, h: 10, weight: 1, fragile: false },
  });
  expect(await screen.findByText('3 units waiting')).toBeVisible();
  expect(screen.getByLabelText('SKU identifier')).toHaveValue('');
  await userEvent.click(within(result).getByText('Placement locations (1)'));
  const inspect = within(result).getByRole('button', { name: 'A-01-2 ↗' });
  await waitFor(() => expect(inspect).toBeEnabled());
  await userEvent.click(inspect);
  expect(await screen.findByRole('dialog', { name: 'Slot A-01-2' })).toBeVisible();
  expect(
    within(screen.getByRole('dialog')).queryByRole('region', { name: 'Saved movement' })
  ).toBeNull();
});
it('blocks invalid receiving fields before posting and focuses the first error', async () => {
  mount();
  await openStock();
  await receipt('bad sku!', '1.5');
  fireEvent.change(screen.getByLabelText('Length (cm)'), { target: { value: '0' } });
  await userEvent.click(screen.getByRole('button', { name: 'Allocate stock', exact: true }));
  expect(screen.getByText('Receive a whole number of units between 1 and 100.')).toBeVisible();
  expect(screen.getByLabelText('SKU identifier')).toHaveFocus();
  expect(posts()).toHaveLength(0);
});
it('derives SKU choices and quantity limits from the chosen source and preserves input on rejection', async () => {
  mount();
  await openStock();
  await chooseSource();
  const form = screen.getByRole('form', { name: 'Pick or relocate stock' });
  expect(within(form).getByLabelText('SKU')).toHaveValue('SKU-A');
  expect(screen.getByLabelText('Pick / relocate quantity')).toHaveAttribute('max', '2');
  fireEvent.change(screen.getByLabelText('Pick / relocate quantity'), { target: { value: '3' } });
  await userEvent.click(screen.getByRole('button', { name: 'Pick stock', exact: true }));
  expect(within(form).getByRole('alert')).toHaveTextContent('between 1 and 2');
  expect(posts()).toHaveLength(0);
  fireEvent.change(screen.getByLabelText('Pick / relocate quantity'), { target: { value: '2' } });
  failWrite = true;
  await userEvent.click(screen.getByRole('button', { name: 'Pick stock', exact: true }));
  expect(await screen.findByText('Stock changed. Refresh and choose again.')).toBeVisible();
  expect(screen.getByLabelText('Pick / relocate quantity')).toHaveValue(2);
  expect(sessionStorage.getItem(retryKey)).toBeNull();
});
it('requires a relocation target and blocks fragile destinations before allowing a valid transfer', async () => {
  mount();
  await openStock();
  await chooseSource();
  await userEvent.click(screen.getByRole('button', { name: 'Switch to relocation' }));
  await userEvent.click(screen.getByRole('button', { name: 'Relocate stock', exact: true }));
  expect(screen.getByText('Choose a different destination slot for relocation.')).toBeVisible();
  expect(posts()).toHaveLength(0);
  expect(screen.getByRole('option', { name: /A-02-1.*Fragile/ })).toBeDisabled();
  await userEvent.selectOptions(screen.getByLabelText('Destination (for relocation)'), 'A-01-2');
  await userEvent.click(screen.getByRole('button', { name: 'Relocate stock', exact: true }));
  expect(await screen.findByText('Stock relocated.')).toBeVisible();
  expect(JSON.parse(posts()[0].options.body)).toMatchObject({
    fromSlotId: 'A-01-1',
    toSlotId: 'A-01-2',
    sku: 'SKU-A',
    quantity: 1,
  });
});
it('does not silently replace a selected SKU when refreshed stock has changed', async () => {
  mount();
  await openStock();
  await chooseSource();
  warehouse.racks[0].slots[0].units = warehouse.racks[0].slots[0].units.filter(
    (u) => u.sku !== 'SKU-A'
  );
  await userEvent.click(screen.getByRole('button', { name: 'Refresh waiting status ↻' }));
  await screen.findByRole('option', { name: 'SKU-A — no longer available' });
  expect(screen.getByLabelText('SKU')).toHaveValue('SKU-A');
  expect(screen.getByRole('button', { name: 'Pick stock', exact: true })).toBeDisabled();
  expect(posts()).toHaveLength(0);
});
it('prevents same-frame repeated receiving submissions', async () => {
  mount();
  const form = await openStock();
  await receipt();
  let release;
  held = new Promise((resolve) => {
    release = resolve;
  });
  fireEvent.submit(form);
  fireEvent.submit(form);
  expect(posts()).toHaveLength(1);
  expect(screen.getByLabelText('SKU identifier')).toBeDisabled();
  release();
  await screen.findByRole('region', { name: 'Saved movement' });
  expect(committed).toBe(1);
});
it('locks an unconfirmed receipt and retries its exact body and key without receiving twice', async () => {
  mount();
  await openStock();
  await receipt();
  dropReply = true;
  await userEvent.click(screen.getByRole('button', { name: 'Allocate stock', exact: true }));
  await screen.findByRole('heading', { name: 'Stock result not confirmed' });
  expect(screen.getByLabelText('SKU identifier')).toHaveValue('sku-new');
  expect(screen.getByLabelText('SKU identifier')).toBeDisabled();
  const original = posts()[0];
  await userEvent.click(screen.getByRole('button', { name: 'Retry same operation' }));
  await screen.findByRole('region', { name: 'Saved movement' });
  expect(posts()[1].options.headers['Idempotency-Key']).toBe(
    original.options.headers['Idempotency-Key']
  );
  expect(posts()[1].options.body).toBe(original.options.body);
  expect(committed).toBe(1);
  expect(screen.getByLabelText('SKU identifier')).toHaveValue('');
  expect(sessionStorage.getItem(retryKey)).toBeNull();
});
it('restores an unconfirmed pick across remount and confirms it even after stock has already left', async () => {
  const result = mount();
  await openStock();
  await chooseSource();
  dropReply = true;
  fireEvent.change(screen.getByLabelText('Pick / relocate quantity'), { target: { value: '2' } });
  await userEvent.click(screen.getByRole('button', { name: 'Pick stock', exact: true }));
  await screen.findByRole('heading', { name: 'Stock result not confirmed' });
  const original = posts()[0];
  result.unmount();
  mount();
  await screen.findByRole('heading', { name: 'Stock result not confirmed' });
  expect(posts()).toHaveLength(1);
  await userEvent.click(screen.getByRole('button', { name: 'Retry same operation' }));
  await screen.findByText('Stock picked.');
  expect(posts()[1].options.body).toBe(original.options.body);
  expect(posts()[1].options.headers['Idempotency-Key']).toBe(
    original.options.headers['Idempotency-Key']
  );
  expect(committed).toBe(1);
});
it('allows inspector picking without a destination and validates its available quantity', async () => {
  mount();
  await userEvent.click(await screen.findByRole('button', { name: /Inspect slot A-01-1/ }));
  const dialog = screen.getByRole('dialog'),
    quantity = within(dialog).getByLabelText('Quantity');
  fireEvent.change(quantity, { target: { value: '3' } });
  await userEvent.click(within(dialog).getByRole('button', { name: 'Quick pick SKU' }));
  expect(within(dialog).getByRole('alert')).toHaveTextContent('between 1 and 2');
  expect(posts()).toHaveLength(0);
  fireEvent.change(quantity, { target: { value: '1' } });
  await userEvent.click(within(dialog).getByRole('button', { name: 'Quick pick SKU' }));
  expect(await within(dialog).findByText('Stock picked.')).toBeVisible();
  expect(posts()[0].url).toBe('/api/warehouse/remove');
});
it('does not submit an ambiguous inspector form without a selected footer action', async () => {
  mount();
  await userEvent.click(await screen.findByRole('button', { name: /Inspect slot A-01-1/ }));
  fireEvent.submit(screen.getByRole('form', { name: 'Slot stock actions' }));
  expect(screen.getByText('Choose Quick pick SKU or Relocate stock to continue.')).toBeVisible();
  expect(posts()).toHaveLength(0);
});
it('explains persisted waiting-stock constraints using the current snapshot', () => {
  expect(waitingReasons(warehouse, warehouse.pending)).toEqual([
    'Unit volume exceeds every slot’s total capacity.',
  ]);
  expect(waitingReasons(warehouse, [unit('fits', 'SKU-FIT')])[0]).toMatch(/appears compatible now/);
});
it('checks cumulative destination capacity and fragility without mutating the snapshot', () => {
  const target = { maxVolume: 30, maxWeight: 10, units: [] },
    snapshot = structuredClone(target);
  expect(destinationIssue(target, [unit('1', 'SKU', 20), unit('2', 'SKU', 20)])).toBe(
    'Insufficient volume'
  );
  expect(destinationIssue(target, [unit('1', 'SKU', 10, 6), unit('2', 'SKU', 10, 6)])).toBe(
    'Weight limit'
  );
  expect(destinationIssue(target, [unit('1', 'SKU', 1, 1, true), unit('2', 'SKU', 1)])).toMatch(
    /Fragile/
  );
  expect(target).toEqual(snapshot);
});
it('ignores retry records from another identity or with an unsupported action', () => {
  saveStockRetry('WH-STOCK', {
    email: 'another@example.test',
    action: 'remove',
    body: { slotId: 'A-01-1', sku: 'SKU-A', quantity: 1 },
  });
  expect(loadStockRetry('WH-STOCK', user.email)).toBeNull();
  saveStockRetry('WH-STOCK', { email: user.email, action: 'arbitrary-endpoint', body: {} });
  expect(loadStockRetry('WH-STOCK', user.email)).toBeNull();
  expect(posts()).toHaveLength(0);
});
