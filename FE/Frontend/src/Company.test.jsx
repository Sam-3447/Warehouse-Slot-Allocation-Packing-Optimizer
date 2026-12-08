import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import App from './App';
import { AUTH_KEY } from './lib/api';

let sites, requests, calls, failRead, failWrite, heldWrite;
const user = {
  id: 'company-test',
  company: 'Northstar Logistics',
  email: 'owner@example.test',
  role: 'company-admin',
};
beforeEach(() => {
  sites = [
    {
      id: 'WH-MOHALI',
      name: 'Mohali hub',
      city: 'Mohali',
      passcode: '123456',
      stats: {
        totalSlots: 10,
        emptySlots: 2,
        totalLitres: 1000,
        usedLitres: 800,
        capacityUsed: 80,
        pending: 3,
      },
    },
    {
      id: 'WH-DELHI',
      name: 'Delhi hub',
      city: 'Delhi',
      passcode: '654321',
      stats: {
        totalSlots: 9,
        emptySlots: 9,
        totalLitres: 9000,
        usedLitres: 0,
        capacityUsed: 0,
        pending: 0,
      },
    },
  ];
  requests = [];
  calls = [];
  failRead = false;
  failWrite = false;
  heldWrite = null;
  sessionStorage.setItem(AUTH_KEY, JSON.stringify({ token: 'company-token', user }));
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, options = {}) => {
      calls.push({ url, options });
      let data = { success: true },
        status = 200;
      if (url === '/api/auth/me') data.user = user;
      else if (failRead && options.method === 'GET') {
        status = 503;
        data = { message: 'Warehouse service unavailable.' };
      } else if (url.startsWith('/api/warehouse/company/'))
        data.warehouses = structuredClone(sites);
      else if (url === '/api/requests' && options.method === 'GET')
        data.requests = structuredClone(requests);
      else if (options.method === 'POST') {
        if (heldWrite) await heldWrite;
        if (failWrite) {
          status = 503;
          data = { message: 'Unable to save. Try again.' };
        } else if (url === '/api/requests') {
          const request = {
            ...JSON.parse(options.body),
            _id: 'new-request',
            reference: 'REQ-NEW-123',
            status: 'pending',
            createdAt: '2026-12-06T10:00:00Z',
          };
          requests.unshift(request);
          data = { success: true, message: 'Request submitted to the platform team.', request };
        } else if (url === '/api/warehouse/rename') {
          const body = JSON.parse(options.body);
          sites = sites.map((site) =>
            site.id === body.warehouseId
              ? { ...site, name: body.newName, city: body.newCity }
              : site
          );
          data.message = 'Facility details updated.';
        }
      }
      return { ok: status === 200, status, json: async () => data };
    })
  );
});
function mount(path = '/company') {
  window.history.replaceState({}, '', path);
  return render(<App />);
}
async function fillRequest() {
  await userEvent.click(screen.getByRole('button', { name: 'Request a warehouse', exact: true }));
  await userEvent.type(screen.getByLabelText('City / hub'), 'Jaipur');
  await userEvent.type(screen.getByLabelText('Facility address'), '12 Industrial Road');
  await userEvent.type(screen.getByLabelText('Notes (optional)'), 'Ground floor storage.');
}
const writes = () => calls.filter((call) => call.options.method === 'POST');

it('shows capacity-weighted volume, empty slots and waiting units from real summaries', async () => {
  mount();
  const summary = await screen.findByRole('region', { name: 'Company capacity summary' });
  expect(within(summary).getByText('8%')).toBeVisible();
  expect(within(summary).getByText('800 of 10,000 L used')).toBeVisible();
  expect(within(summary).getByText('11')).toBeVisible();
  expect(within(summary).getByText('19 total storage positions')).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: /3 waiting units across 1 warehouse/ }));
  expect(screen.getByRole('article', { name: 'Mohali hub' })).toBeVisible();
  expect(screen.queryByRole('article', { name: 'Delhi hub' })).toBeNull();
  expect(writes()).toHaveLength(0);
});
it('restores directory filters and sort from the URL and keeps them when switching tabs', async () => {
  mount('/company?filter=busy&q=Mohali&sort=capacity');
  await screen.findByRole('article', { name: 'Mohali hub' });
  expect(screen.queryByRole('article', { name: 'Delhi hub' })).toBeNull();
  expect(screen.getByLabelText('Search facilities')).toHaveValue('Mohali');
  await userEvent.click(screen.getByRole('button', { name: 'Warehouse requests', exact: true }));
  await userEvent.click(screen.getByRole('button', { name: 'Overview', exact: true }));
  expect(screen.getByLabelText('Search facilities')).toHaveValue('Mohali');
  expect(screen.getByLabelText('Filter warehouses by capacity')).toHaveValue('busy');
  await userEvent.click(screen.getByRole('button', { name: 'Clear filters', exact: true }));
  expect(screen.getAllByRole('article')).toHaveLength(2);
  expect(new URLSearchParams(window.location.search).get('q')).toBeNull();
});
it('reveals the selected supervisor passcode without making a mutation', async () => {
  mount();
  const card = await screen.findByRole('article', { name: 'Mohali hub' });
  expect(within(card).queryByText('123456')).toBeNull();
  await userEvent.click(
    within(card).getByRole('button', { name: 'Show supervisor passcode for Mohali hub' })
  );
  expect(within(card).getByText('123456')).toBeVisible();
  expect(screen.queryByText('654321')).toBeNull();
  expect(within(card).getByRole('link', { name: /Live Floor/ })).toHaveAttribute(
    'href',
    '/warehouses/WH-MOHALI'
  );
  expect(within(card).getByRole('link', { name: '3D view' })).toHaveAttribute(
    'href',
    '/warehouses/WH-MOHALI/3d'
  );
  expect(writes()).toHaveLength(0);
});
it('submits an addition once and leads to its saved request reference', async () => {
  mount();
  await screen.findByRole('region', { name: 'Company capacity summary' });
  await fillRequest();
  const slots = screen.getByLabelText('Target slots (multiples of 8, up to 512)');
  await userEvent.clear(slots);
  await userEvent.type(slots, '9');
  await userEvent.click(screen.getByRole('button', { name: 'Submit request', exact: true }));
  expect(writes()).toHaveLength(0);
  await userEvent.clear(slots);
  await userEvent.type(slots, '32');
  await userEvent.click(screen.getByRole('button', { name: 'Submit request', exact: true }));
  expect(
    await screen.findByRole('heading', { name: 'Warehouse requests', exact: true })
  ).toBeVisible();
  expect(await screen.findByRole('button', { name: 'View request REQ-NEW-123' })).toBeVisible();
  expect(writes()).toHaveLength(1);
  expect(JSON.parse(writes()[0].options.body)).toEqual({
    type: 'open',
    city: 'Jaipur',
    address: '12 Industrial Road',
    contact: user.email,
    proposedSlots: 32,
    note: 'Ground floor storage.',
  });
});
it('keeps request form input on server failure and offers a safe retry', async () => {
  mount();
  await screen.findByRole('region', { name: 'Company capacity summary' });
  await fillRequest();
  failWrite = true;
  await userEvent.click(screen.getByRole('button', { name: 'Submit request', exact: true }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to save. Try again.');
  expect(screen.getByLabelText('City / hub')).toHaveValue('Jaipur');
  expect(screen.getByLabelText('Facility address')).toHaveValue('12 Industrial Road');
  expect(screen.getByRole('button', { name: 'Submit request', exact: true })).toBeEnabled();
  expect(screen.getByRole('dialog', { name: 'Submit warehouse request' })).toBeVisible();
});
it('does not render zero totals after initial load failure and can recover with Retry', async () => {
  failRead = true;
  mount();
  expect(
    await screen.findByRole('heading', { name: 'Your workspace could not be loaded' })
  ).toBeVisible();
  expect(screen.queryByRole('region', { name: 'Company capacity summary' })).toBeNull();
  failRead = false;
  await userEvent.click(screen.getByRole('button', { name: 'Retry', exact: true }));
  expect(await screen.findByRole('article', { name: 'Delhi hub' })).toBeVisible();
});
it('guards concurrent rename submissions and refreshes the saved name', async () => {
  mount();
  const card = await screen.findByRole('article', { name: 'Mohali hub' });
  await userEvent.click(within(card).getByRole('button', { name: 'Rename facility' }));
  await userEvent.clear(screen.getByLabelText('Facility name'));
  await userEvent.type(screen.getByLabelText('Facility name'), 'Mohali distribution hub');
  let release;
  heldWrite = new Promise((resolve) => {
    release = resolve;
  });
  const form = screen.getByRole('dialog', { name: 'Rename facility' }).querySelector('form');
  fireEvent.submit(form);
  fireEvent.submit(form);
  expect(writes()).toHaveLength(1);
  expect(screen.getByRole('button', { name: 'Submitting…' })).toBeDisabled();
  release();
  expect(await screen.findByRole('article', { name: 'Mohali distribution hub' })).toBeVisible();
  expect(JSON.parse(writes()[0].options.body)).toEqual({
    warehouseId: 'WH-MOHALI',
    newName: 'Mohali distribution hub',
    newCity: 'Mohali',
  });
});
it('tracks removal as a pending request without removing the live warehouse', async () => {
  mount();
  const card = await screen.findByRole('article', { name: 'Mohali hub' });
  await userEvent.click(within(card).getByRole('button', { name: 'Request removal' }));
  expect(screen.getByText(/All inventory and waiting units must be cleared/)).toBeVisible();
  await userEvent.type(screen.getByLabelText('Reason (optional)'), 'Moving to another site');
  await userEvent.click(screen.getByRole('button', { name: 'Submit request', exact: true }));
  await screen.findByRole('heading', { name: 'Warehouse requests', exact: true });
  expect(JSON.parse(writes()[0].options.body)).toEqual({
    type: 'delete',
    warehouseId: 'WH-MOHALI',
    note: 'Moving to another site',
  });
  await userEvent.click(screen.getByRole('button', { name: 'Overview', exact: true }));
  const refreshed = await screen.findByRole('article', { name: 'Mohali hub' });
  expect(within(refreshed).getByRole('button', { name: 'Removal pending' })).toBeDisabled();
  expect(within(refreshed).getByRole('link', { name: /Live Floor/ })).toBeVisible();
  expect(writes()).toHaveLength(1);
});
it('filters request history and exposes full submitted details without rendering HTML', async () => {
  requests = [
    {
      _id: 'pending',
      type: 'open',
      reference: 'REQ-PENDING-DETAILS',
      status: 'pending',
      city: 'Jaipur',
      proposedSlots: 32,
      address: '12 Industrial Road',
      note: '<img src=x onerror=alert(1)>',
      createdAt: '2026-12-06T08:00:00Z',
    },
    {
      _id: 'approved',
      type: 'open',
      reference: 'REQ-APPROVED',
      status: 'approved',
      city: 'Delhi',
      proposedSlots: 16,
      createdAt: '2026-12-05T08:00:00Z',
    },
  ];
  mount('/company?view=requests&status=pending');
  await userEvent.click(
    await screen.findByRole('button', { name: 'View request REQ-PENDING-DETAILS' })
  );
  expect(screen.queryByRole('button', { name: 'View request REQ-APPROVED' })).toBeNull();
  const detail = screen.getByRole('dialog', { name: 'Warehouse request details' });
  expect(within(detail).getByText('12 Industrial Road')).toBeVisible();
  expect(within(detail).getByText('<img src=x onerror=alert(1)>')).toBeVisible();
  expect(detail.querySelector('img')).toBeNull();
  requests[0] = {
    ...requests[0],
    status: 'approved',
    decidedAt: '2026-12-06T10:00:00Z',
    decisionNote: 'Location details confirmed.',
  };
  fireEvent(window, new Event('optivault:data'));
  expect(await within(detail).findByText('Approved', { exact: true })).toBeVisible();
  expect(within(detail).getByText('Location details confirmed.')).toBeVisible();
  await userEvent.click(within(detail).getByRole('button', { name: 'Close details' }));
  await userEvent.click(screen.getByRole('button', { name: 'Clear request filters' }));
  expect(screen.getByRole('button', { name: 'View request REQ-APPROVED' })).toBeVisible();
  expect(writes()).toHaveLength(0);
});
