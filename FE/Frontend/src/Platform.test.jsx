import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import App from './App';
import { AUTH_KEY } from './lib/api';

const user = { role: 'platform-admin', email: 'admin@example.test', company: 'OptiVault' };
let companies, sites, requests, calls, readError, writeError, emailFailure, heldWrite;
beforeEach(() => {
  companies = [
    {
      _id: 'c-pending',
      name: 'Harbor Retail',
      email: 'pending@example.test',
      contact: 'Priya',
      status: 'pending',
      reference: 'OV-PENDING',
      requestedWarehouses: 2,
      warehouses: [],
      createdAt: '2026-12-06T08:00:00Z',
      emailVerificationRequired: true,
    },
    {
      _id: 'c-a',
      name: 'Northstar Logistics',
      email: 'owner-a@example.test',
      contact: 'Owner A',
      status: 'approved',
      requestedWarehouses: 1,
      warehouses: [{ id: 'WH-A' }],
    },
    {
      _id: 'c-b',
      name: 'Northstar Logistics',
      email: 'owner-b@example.test',
      contact: 'Owner B',
      status: 'approved',
      requestedWarehouses: 1,
      warehouses: [{ id: 'WH-B' }],
    },
  ];
  sites = [
    {
      id: 'WH-A',
      companyId: 'c-a',
      company: 'Northstar Logistics',
      name: 'Mohali hub',
      city: 'Mohali',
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
      id: 'WH-B',
      companyId: 'c-b',
      company: 'Northstar Logistics',
      name: 'Delhi reserve',
      city: 'Delhi',
      stats: {
        totalSlots: 20,
        emptySlots: 20,
        totalLitres: 9000,
        usedLitres: 0,
        capacityUsed: 0,
        pending: 0,
      },
    },
  ];
  requests = [
    {
      _id: 'r-open',
      type: 'open',
      company: 'c-a',
      companyName: 'Northstar Logistics',
      city: 'Jaipur',
      address: '12 Industrial Estate',
      proposedSlots: 24,
      note: '<img src=x onerror=alert(1)>',
      reference: 'REQ-OPEN',
      status: 'pending',
      createdAt: '2026-12-06T09:00:00Z',
    },
    {
      _id: 'r-delete',
      type: 'delete',
      company: 'c-a',
      companyName: 'Northstar Logistics',
      city: 'Mohali',
      warehouseId: 'WH-A',
      reference: 'REQ-REMOVAL',
      status: 'pending',
      createdAt: '2026-12-06T08:00:00Z',
    },
    {
      _id: 'r-approved',
      type: 'open',
      company: 'c-b',
      companyName: 'Northstar Logistics',
      city: 'Delhi',
      reference: 'REQ-APPROVED',
      status: 'approved',
      proposedSlots: 16,
    },
  ];
  calls = [];
  readError = false;
  writeError = false;
  emailFailure = false;
  heldWrite = null;
  sessionStorage.setItem(AUTH_KEY, JSON.stringify({ token: 'platform-token', user }));
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, options = {}) => {
      calls.push({ url, options });
      let data = { success: true },
        status = 200;
      if (url === '/api/auth/me') data.user = user;
      else if (options.method === 'GET') {
        if (readError) {
          status = 503;
          data = { message: 'Platform data unavailable.' };
        } else if (url === '/api/admin/companies') data.companies = structuredClone(companies);
        else if (url === '/api/admin/warehouses') data.warehouses = structuredClone(sites);
        else if (url === '/api/requests') data.requests = structuredClone(requests);
      } else {
        if (heldWrite) await heldWrite;
        if (writeError) {
          status = 503;
          data = { message: 'Decision could not be saved.' };
        } else if (url === '/api/admin/companies/decide') {
          const body = JSON.parse(options.body);
          companies = companies.map((company) =>
            company._id === body.id
              ? { ...company, status: body.decision, decisionNote: body.reason }
              : company
          );
          data = {
            success: true,
            message: 'Company registration ' + body.decision + '.',
            emailSent: !emailFailure,
            emailError: emailFailure ? 'Account email delivery is not configured.' : null,
          };
        } else if (options.method === 'DELETE') {
          if (url.startsWith('/api/admin/companies/'))
            companies = companies.filter((company) => company._id !== url.split('/').pop());
          else requests = requests.filter((request) => request._id !== url.split('/').pop());
        } else if (url.includes('/decide')) {
          const id = url.split('/')[3],
            body = JSON.parse(options.body);
          requests = requests.map((request) =>
            request._id === id
              ? { ...request, status: body.decision, decisionNote: body.reason }
              : request
          );
          data.message = 'Warehouse request ' + body.decision + '.';
        }
      }
      return { ok: status === 200, status, json: async () => data };
    })
  );
});
function mount(path = '/platform') {
  window.history.replaceState({}, '', path);
  return render(<App />);
}
const writes = () => calls.filter((call) => ['POST', 'DELETE'].includes(call.options.method));
async function openCompany() {
  await userEvent.click(
    await screen.findByRole('button', { name: 'Review company Harbor Retail pending@example.test' })
  );
}
async function openRequest(reference = 'REQ-OPEN') {
  await userEvent.click(await screen.findByRole('button', { name: 'Review request ' + reference }));
}

it('shows a capacity-weighted summary and restores request filters from the URL', async () => {
  mount('/platform?rs=all&rt=open&rq=Jaipur');
  const summary = await screen.findByRole('region', { name: 'Platform summary' });
  expect(within(summary).getByText('8%')).toBeVisible();
  expect(within(summary).getByText('30 storage positions')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Review request REQ-OPEN' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Review request REQ-REMOVAL' })).toBeNull();
  expect(screen.getByLabelText('Search warehouse requests')).toHaveValue('Jaipur');
  await userEvent.selectOptions(screen.getByLabelText('Filter requests by status'), 'approved');
  expect(
    screen.getByRole('heading', { name: 'No warehouse requests match this view' })
  ).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Clear filters', exact: true }));
  expect(screen.getByRole('button', { name: 'Review request REQ-APPROVED' })).toBeVisible();
  expect(writes()).toHaveLength(0);
});
it('filters warehouses by company identity even when display names match', async () => {
  mount('/platform?view=sites');
  await screen.findByRole('article', { name: 'Delhi reserve Northstar Logistics' });
  await userEvent.selectOptions(screen.getByLabelText('Filter warehouses by company'), 'c-b');
  expect(screen.getByRole('article', { name: 'Delhi reserve Northstar Logistics' })).toBeVisible();
  expect(screen.queryByRole('article', { name: 'Mohali hub Northstar Logistics' })).toBeNull();
  expect(new URLSearchParams(window.location.search).get('company')).toBe('c-b');
  expect(screen.getByRole('link', { name: /Live Floor/ })).toHaveAttribute(
    'href',
    '/warehouses/WH-B'
  );
  expect(writes()).toHaveLength(0);
});
it('requires a decline reason and reports saved decisions separately from email failure', async () => {
  emailFailure = true;
  mount('/platform?view=companies');
  await openCompany();
  await userEvent.click(screen.getByRole('button', { name: 'Decline', exact: true }));
  await userEvent.click(screen.getByRole('button', { name: 'Confirm decline', exact: true }));
  expect(writes()).toHaveLength(0);
  await userEvent.type(
    screen.getByLabelText('Reason for declining'),
    '  Please clarify the operating address.  '
  );
  await userEvent.click(screen.getByRole('button', { name: 'Confirm decline', exact: true }));
  expect(await screen.findByText(/Decision saved. Notification email was not sent./)).toBeVisible();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(JSON.parse(writes()[0].options.body)).toEqual({
    id: 'c-pending',
    decision: 'rejected',
    reason: 'Please clarify the operating address.',
  });
  await userEvent.selectOptions(screen.getByLabelText('Filter companies by status'), 'rejected');
  await openCompany();
  expect(screen.getByText('Please clarify the operating address.')).toBeVisible();
});
it('requires confirmation before approval and guards concurrent company submissions', async () => {
  mount('/platform?view=companies');
  await openCompany();
  await userEvent.click(screen.getByRole('button', { name: 'Approve company', exact: true }));
  expect(screen.getByText('Approval creates 2 warehouses with 32 slots each.')).toBeVisible();
  expect(writes()).toHaveLength(0);
  let release;
  heldWrite = new Promise((resolve) => {
    release = resolve;
  });
  const form = screen.getByRole('dialog', { name: 'Confirm approval' }).querySelector('form');
  fireEvent.submit(form);
  fireEvent.submit(form);
  expect(writes()).toHaveLength(1);
  expect(screen.getByRole('button', { name: 'Saving…', exact: true })).toBeDisabled();
  release();
  expect(await screen.findByText('Notification email sent.')).toBeVisible();
  expect(JSON.parse(writes()[0].options.body)).toEqual({
    id: 'c-pending',
    decision: 'approved',
    reason: '',
  });
});
it('preserves warehouse review input on a failed save and sends the review note on retry', async () => {
  mount();
  await openRequest();
  const dialog = screen.getByRole('dialog', { name: 'Warehouse request', exact: true });
  expect(within(dialog).getByText('<img src=x onerror=alert(1)>')).toBeVisible();
  expect(dialog.querySelector('img')).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Decline', exact: true }));
  await userEvent.type(
    screen.getByLabelText('Reason for declining'),
    'Please supply the complete address.'
  );
  writeError = true;
  await userEvent.click(screen.getByRole('button', { name: 'Confirm decline', exact: true }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Decision could not be saved.');
  expect(screen.getByLabelText('Reason for declining')).toHaveValue(
    'Please supply the complete address.'
  );
  writeError = false;
  await userEvent.click(screen.getByRole('button', { name: 'Confirm decline', exact: true }));
  expect(await screen.findByText('Warehouse request rejected.')).toBeVisible();
  expect(writes()[1].url).toBe('/api/requests/r-open/decide');
  expect(JSON.parse(writes()[1].options.body)).toEqual({
    decision: 'rejected',
    reason: 'Please supply the complete address.',
  });
});
it('blocks occupied warehouse removal and updates its check when data refreshes', async () => {
  mount();
  await openRequest('REQ-REMOVAL');
  await userEvent.click(screen.getByRole('button', { name: 'Approve removal', exact: true }));
  expect(screen.getByRole('button', { name: 'Confirm approval', exact: true })).toBeDisabled();
  expect(screen.getByText(/Removal is currently blocked/)).toBeVisible();
  sites[0].stats = { ...sites[0].stats, emptySlots: 10, pending: 0, usedLitres: 0 };
  fireEvent(window, new Event('optivault:data'));
  expect(
    await screen.findByText(/The server checks that inventory and waiting stock are empty/)
  ).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Confirm approval', exact: true }));
  expect(await screen.findByText('Warehouse request approved.')).toBeVisible();
  expect(writes()[0].url).toBe('/api/requests/r-delete/decide');
});
it('requires typed confirmation for registration deletion and hides it for approved companies', async () => {
  mount('/platform?view=companies');
  await openCompany();
  await userEvent.click(screen.getByRole('button', { name: 'Delete registration…', exact: true }));
  await userEvent.click(screen.getByRole('button', { name: 'Delete permanently', exact: true }));
  expect(writes()).toHaveLength(0);
  await userEvent.type(screen.getByLabelText('Type DELETE to confirm'), 'DELETE');
  await userEvent.click(screen.getByRole('button', { name: 'Delete permanently', exact: true }));
  expect(await screen.findByText('Registration deleted.')).toBeVisible();
  expect(writes()[0].url).toBe('/api/admin/companies/c-pending');
  expect(writes()[0].options.method).toBe('DELETE');
  await userEvent.selectOptions(screen.getByLabelText('Filter companies by status'), 'approved');
  await userEvent.click(
    await screen.findByRole('button', {
      name: 'Review company Northstar Logistics owner-a@example.test',
    })
  );
  expect(screen.queryByRole('button', { name: 'Delete registration…', exact: true })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Approve company', exact: true })).toBeNull();
});
it('uses the warehouse-request deletion endpoint only after typed confirmation', async () => {
  mount();
  await openRequest();
  await userEvent.click(screen.getByRole('button', { name: 'Delete request…', exact: true }));
  await userEvent.type(screen.getByLabelText('Type DELETE to confirm'), 'DELETE');
  await userEvent.click(screen.getByRole('button', { name: 'Delete permanently', exact: true }));
  expect(await screen.findByText('Request deleted.')).toBeVisible();
  expect(writes()).toHaveLength(1);
  expect(writes()[0].url).toBe('/api/requests/r-open');
  expect(writes()[0].options.method).toBe('DELETE');
});
it('shows retry instead of false zero metrics when platform data cannot load', async () => {
  readError = true;
  mount();
  expect(
    await screen.findByRole('heading', { name: 'The platform workspace could not be loaded' })
  ).toBeVisible();
  expect(screen.queryByRole('region', { name: 'Platform summary' })).toBeNull();
  readError = false;
  await userEvent.click(screen.getByRole('button', { name: 'Retry', exact: true }));
  expect(await screen.findByRole('button', { name: 'Review request REQ-OPEN' })).toBeVisible();
});
it('prevents a second decision when another review is received while the dialog is open', async () => {
  mount();
  await openRequest();
  await userEvent.click(screen.getByRole('button', { name: 'Approve addition', exact: true }));
  requests[0] = { ...requests[0], status: 'approved' };
  fireEvent(window, new Event('optivault:data'));
  expect(await screen.findByText(/This record has already been reviewed/)).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Confirm approval', exact: true })).toBeNull();
  expect(writes()).toHaveLength(0);
});
