import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import App from './App';
import { AUTH_KEY, GRANT_PREFIX, clearSession } from './lib/api';
import { coachPosition, spotlightRect } from './lib/spotlight';
import { readGuide } from './lib/optibot';

let user, warehouse, calls;
const guideKey = 'optivault-guide-run-v3-company-bot-supervisor-WH-BOT';
beforeEach(() => {
  user = {
    id: 'company-bot',
    role: 'supervisor',
    email: 'bot@example.test',
    company: 'Guide company',
  };
  warehouse = {
    id: 'WH-BOT',
    name: 'Guide warehouse',
    sector: 'Mohali',
    pending: [],
    log: [],
    racks: [
      {
        id: 'A',
        name: 'Rack A',
        zone: 'Fast-pick',
        distanceFromDock: 1,
        slots: [
          {
            id: 'A-01-1',
            bay: 1,
            level: 1,
            maxVolume: 100,
            maxWeight: 100,
            units: [
              { ref: '1', sku: 'SKU-BOT', name: 'Test cartons', volume: 20, weight: 2 },
              { ref: '2', sku: 'SKU-BOT', name: 'Test cartons', volume: 20, weight: 2 },
            ],
          },
          { id: 'A-01-2', bay: 1, level: 2, maxVolume: 100, maxWeight: 100, units: [] },
        ],
      },
    ],
  };
  calls = [];
  vi.stubGlobal('scrollBy', vi.fn());
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () {
    const rect = this.classList.contains('ob-coach')
      ? [0, 0, 304, 240]
      : this.classList.contains('dialog-body')
        ? [0, 100, 1280, 500]
        : [100, 200, 220, 80];
    const [x, y, width, height] = rect;
    return {
      x,
      y,
      left: x,
      top: y,
      width,
      height,
      right: x + width,
      bottom: y + height,
      toJSON() {
        return this;
      },
    };
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, options = {}) => {
      calls.push({ url, options });
      let data = { success: true };
      if (url === '/api/auth/me') data.user = user;
      if (url === '/api/warehouse/WH-BOT') data.warehouse = structuredClone(warehouse);
      if (url === '/api/warehouse/allocations/WH-BOT') {
        data.movements = [];
        data.legacyAllocations = [];
      }
      return { ok: true, status: 200, json: async () => data };
    })
  );
});
async function mount(path = '/warehouses/WH-BOT') {
  sessionStorage.setItem(AUTH_KEY, JSON.stringify({ user, token: 'guide-token' }));
  sessionStorage.setItem(GRANT_PREFIX + 'WH-BOT', 'guide-grant');
  window.history.replaceState({}, '', path);
  const result = render(<App />);
  await waitFor(() => expect(document.querySelector('[data-ob-tour]')).not.toBeNull());
  return result;
}
const stockWrites = () =>
  calls.filter(
    ({ url, options }) =>
      options.method === 'POST' && /\/api\/warehouse\/(allocate|remove|transfer|reset)$/.test(url)
  );
async function openHelp() {
  await userEvent.click(screen.getByRole('button', { name: 'Open OptiBot guide' }));
  return screen.findByRole('dialog', { name: 'OptiBot guides' });
}
async function start(name) {
  const menu = await openHelp();
  await userEvent.selectOptions(within(menu).getByLabelText('Help with a section'), name);
  await userEvent.click(within(menu).getByRole('button', { name: 'Start selected guide' }));
  return screen.findByRole('dialog', { name: 'OptiBot guided tour' });
}
async function target(name) {
  await waitFor(() =>
    expect(document.querySelector('.ob-tour-ring')).toHaveAttribute('data-target', name)
  );
}
async function next() {
  await userEvent.click(screen.getByRole('button', { name: 'Next →' }));
}

it('offers a small optional greeting and keeps the floating bot after dismissal', async () => {
  const view = await mount();
  expect(screen.getByRole('complementary', { name: 'OptiBot welcome' })).toBeVisible();
  expect(screen.queryByRole('dialog')).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Maybe later' }));
  expect(screen.queryByRole('complementary', { name: 'OptiBot welcome' })).toBeNull();
  view.unmount();
  await mount();
  expect(screen.queryByRole('complementary', { name: 'OptiBot welcome' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Open OptiBot guide' })).toBeVisible();
});
it('spotlights real features and moves through sections without performing stock actions', async () => {
  await mount();
  await userEvent.click(screen.getByRole('button', { name: 'Show me around', exact: true }));
  await target('floor-summary');
  expect(document.documentElement.style.overflow).toBe('hidden');
  await next();
  await target('receive-title');
  expect(
    screen.getByText(
      'Keeps your company’s recorded stock quantities and storage locations up to date.'
    )
  ).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Back' }));
  await target('floor-summary');
  expect(screen.getByLabelText('Tour progress')).toHaveTextContent('1 / 5');
  expect(screen.getByText('Why it helps')).toBeVisible();
  for (const name of ['receive-title', 'optimizer-empty', 'reports-tabs', '3d-inspect']) {
    await next();
    await target(name);
  }
  await userEvent.click(screen.getByRole('button', { name: 'Finish' }));
  expect(screen.queryByRole('dialog', { name: 'OptiBot guided tour' })).toBeNull();
  expect(document.documentElement.style.overflow).toBe('');
  expect(sessionStorage.getItem(guideKey)).toBeNull();
  expect(stockWrites()).toHaveLength(0);
});
it('defaults section help to the current page', async () => {
  await mount();
  await userEvent.click(screen.getByRole('button', { name: /REPORTS/ }));
  const menu = await openHelp();
  expect(within(menu).getByLabelText('Help with a section')).toHaveValue('reports');
  await userEvent.click(screen.getByRole('button', { name: 'Close OptiBot' }));
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Open OptiBot guide' })).toHaveFocus()
  );
});
it('preserves a receiving draft through opening help and through three essential receiving spotlights', async () => {
  await mount();
  await userEvent.click(screen.getByRole('button', { name: /STOCK IN/ }));
  await userEvent.type(screen.getByLabelText('SKU identifier'), 'MY-DRAFT');
  await userEvent.type(screen.getByLabelText('Item description'), 'Draft cartons');
  await start('receive');
  await target('receive-fragile');
  expect(screen.getByLabelText('Tour progress')).toHaveTextContent('1 / 3');
  for (const name of ['receive-submit', 'waiting-stock']) {
    await next();
    await target(name);
  }
  await userEvent.click(screen.getByRole('button', { name: 'Finish' }));
  expect(screen.getByLabelText('SKU identifier')).toHaveValue('MY-DRAFT');
  expect(screen.getByLabelText('Item description')).toHaveValue('Draft cartons');
  expect(stockWrites()).toHaveLength(0);
});
it('shows the actual relocation mode and destination without selecting or submitting stock', async () => {
  await mount();
  await start('relocate');
  await target('movement-destination');
  expect(screen.getByRole('button', { name: 'Switch to relocation' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  for (const name of ['movement-submit']) {
    await next();
    await target(name);
  }
  expect(screen.getByLabelText('Source slot')).toHaveValue('');
  expect(stockWrites()).toHaveLength(0);
});
it('explains inventory, capacity and traceability without downloading or writing', async () => {
  await mount();
  await start('reports');
  await target('reports-tabs');
  for (const name of ['capacity-group', 'history-filters']) {
    await next();
    await target(name);
  }
  expect(stockWrites()).toHaveLength(0);
});
it('restores a valid guide step after reloading and Escape returns to ordinary work', async () => {
  const view = await mount();
  await start('receive');
  await next();
  await target('receive-submit');
  view.unmount();
  await mount();
  await target('receive-submit');
  await userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('dialog', { name: 'OptiBot guided tour' })).toBeNull();
  expect(screen.getByLabelText('SKU identifier')).toBeVisible();
  expect(document.documentElement.style.overflow).toBe('');
});
it('handles native dialog cancellation and restores the launcher focus', async () => {
  await mount();
  const tour = await start('floor');
  fireEvent(tour, new Event('cancel', { cancelable: true }));
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Open OptiBot guide' })).toHaveFocus()
  );
  expect(document.querySelector('.ob-tour')).toBeNull();
});
it('persists greeting opt-out across logout while keeping manual help and user isolation', async () => {
  const view = await mount();
  const menu = await openHelp();
  await userEvent.click(within(menu).getByRole('checkbox', { name: /Don’t greet me/ }));
  view.unmount();
  clearSession();
  const second = await mount();
  expect(screen.queryByRole('complementary', { name: 'OptiBot welcome' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Open OptiBot guide' })).toBeVisible();
  second.unmount();
  clearSession();
  user.id = 'another-user';
  await mount();
  expect(screen.getByRole('complementary', { name: 'OptiBot welcome' })).toBeVisible();
});
it('tours actual inspector controls while retaining entered quantity and the fixed actions', async () => {
  await mount();
  await userEvent.click(screen.getByRole('button', { name: /Inspect slot A-01-1/ }));
  const dialog = screen.getByRole('dialog', { name: 'Slot A-01-1' });
  await userEvent.clear(within(dialog).getByLabelText('Quantity', { exact: true }));
  await userEvent.type(within(dialog).getByLabelText('Quantity', { exact: true }), '2');
  await userEvent.click(screen.getByRole('button', { name: 'Guide this slot with OptiBot' }));
  await target('slot-capacity');
  for (const name of ['slot-stock', 'slot-pick', 'slot-transfer']) {
    await next();
    await target(name);
  }
  await userEvent.click(screen.getByRole('button', { name: 'Finish' }));
  expect(within(dialog).getByLabelText('Quantity', { exact: true })).toHaveValue(2);
  expect(within(dialog).getByRole('button', { name: 'Quick pick SKU' })).toBeVisible();
  expect(stockWrites()).toHaveLength(0);
});
it('limits an empty-slot tour to details and uses the empty-stock fallback', async () => {
  await mount();
  await userEvent.click(screen.getByRole('button', { name: /Inspect slot A-01-2/ }));
  await userEvent.click(screen.getByRole('button', { name: 'Guide this slot with OptiBot' }));
  await target('slot-capacity');
  await next();
  await target('slot-empty');
  expect(screen.getByRole('button', { name: 'Finish' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Quick pick SKU' })).toBeNull();
});
it.each(['company-admin', 'platform-admin'])(
  'keeps supervisor guides out of %s oversight',
  async (role) => {
    user.role = role;
    await mount();
    expect(screen.queryByRole('button', { name: 'Open OptiBot guide' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: /Inspect slot A-01-1/ }));
    expect(screen.queryByRole('button', { name: 'Guide this slot with OptiBot' })).toBeNull();
  }
);
it('guides 3D controls in the full window and preserves filters when starting the floor overview', async () => {
  await mount('/warehouses/WH-BOT/3d?q=SKU-BOT#locations');
  await start('threed');
  await target('3d-rack');
  expect(window.location.pathname).toBe('/warehouses/WH-BOT/3d');
  for (const name of ['3d-inspect']) {
    await next();
    await target(name);
  }
  await userEvent.click(screen.getByRole('button', { name: 'Finish' }));
  const menu = await openHelp();
  await userEvent.click(within(menu).getByRole('button', { name: 'Show me around →' }));
  await target('floor-summary');
  expect(window.location.pathname).toBe('/warehouses/WH-BOT');
  expect(window.location.search).toBe('?q=SKU-BOT');
  expect(window.location.hash).toBe('#locations');
  expect(stockWrites()).toHaveLength(0);
});
it('prevents starting a tour when stock needs confirmation', async () => {
  sessionStorage.setItem(
    'optivault-stock-retry-v3-WH-BOT',
    JSON.stringify({
      action: 'remove',
      body: { slotId: 'A-01-1', sku: 'SKU-BOT', quantity: 1 },
      email: user.email,
      createdAt: Date.now(),
    })
  );
  await mount();
  expect(screen.getByRole('button', { name: 'Show me around', exact: true })).toBeDisabled();
  await openHelp();
  expect(screen.getByRole('button', { name: 'Start selected guide' })).toBeDisabled();
  expect(stockWrites()).toHaveLength(0);
});
it('rejects corrupt progress and works when browser storage fails', async () => {
  for (const value of [
    { topic: 'receive', index: 999 },
    { topic: '__proto__', index: 0 },
    { topic: 'inspection', index: 0 },
  ]) {
    sessionStorage.setItem(guideKey, JSON.stringify(value));
    expect(readGuide(guideKey)).toBeNull();
  }
  await mount();
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('Storage blocked');
  });
  await userEvent.click(screen.getByRole('button', { name: 'Show me around', exact: true }));
  await target('floor-summary');
});
it('clips the spotlight to the visible inspector body and positions its card outside the highlight', () => {
  expect(
    spotlightRect({ left: -20, top: 60, right: 300, bottom: 180 }, 390, 844, {
      left: 10,
      top: 100,
      right: 380,
      bottom: 600,
    })
  ).toEqual({ left: 10, top: 100, right: 307, bottom: 187, width: 297, height: 87 });
  const hole = spotlightRect({ left: 100, top: 200, right: 320, bottom: 280 }, 1280, 720);
  const card = coachPosition(hole, { width: 304, height: 240 }, 1280, 720);
  expect(card.placement).toBe('right');
  expect(card.left).toBeGreaterThan(hole.right);
  expect(card.overlap).toBe(false);
  const narrow = coachPosition(
    { left: 8, top: 30, right: 382, bottom: 130, width: 374, height: 100 },
    { width: 304, height: 240 },
    390,
    844
  );
  expect(narrow.placement).toBe('below');
  expect(narrow.top).toBeGreaterThan(130);
});
