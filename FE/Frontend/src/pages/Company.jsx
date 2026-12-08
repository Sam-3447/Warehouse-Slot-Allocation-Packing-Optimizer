import { useId, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { api } from '../lib/api';
import { useQuery } from '../lib/hooks';
import { Field, Loading, Message, Modal, Theme } from '../components/Common';
import Icon from '../components/Icon';
import FacilityCode from '../components/FacilityCode';
import { ManagementHeader, WorkspaceBreadcrumb } from '../components/WorkspaceNavigation';
import '../styles/company.css';

const count = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);
const number = (value) => count(value).toLocaleString('en', { maximumFractionDigits: 1 });
const date = (value) =>
  value && Number.isFinite(Date.parse(value))
    ? new Date(value).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' })
    : 'Not recorded';
const shortReference = (value = '') =>
  value.length > 22 ? value.slice(0, 12) + '…' + value.slice(-4) : value;
const statusLabel = { pending: 'Awaiting review', approved: 'Approved', rejected: 'Not approved' };
const capacityFilters = [
  ['all', 'All warehouses'],
  ['busy', '65% full or more'],
  ['roomy', 'Under 40% full'],
  ['waiting', 'Stock waiting'],
];
const formTitles = {
  open: 'Submit warehouse request',
  rename: 'Rename facility',
  delete: 'Request decommission',
  detail: 'Warehouse request details',
};

function EmptyState({ title, children, action, onAction }) {
  return (
    <section className="cw-empty">
      <span className="cw-empty-icon">
        <Icon size={25} />
      </span>
      <h2>{title}</h2>
      <p>{children}</p>
      {action && (
        <button className="cw-button cw-primary" onClick={onAction}>
          {action}
        </button>
      )}
    </section>
  );
}
function FacilityCard({ site, pendingRemoval, onOpen, returnTo }) {
  const [showCode, setShowCode] = useState(false);
  const stats = site.stats,
    utilization = count(stats.capacityUsed);
  const tone = utilization >= 85 ? 'high' : utilization >= 65 ? 'mid' : 'low';
  return (
    <article className="cw-facility" aria-label={site.name}>
      <div className="cw-facility-head">
        <span className="cw-facility-icon">
          <Icon size={22} />
        </span>
        <span className={'cw-badge ' + (pendingRemoval ? 'pending' : 'active')}>
          {pendingRemoval ? 'Removal requested' : 'Active warehouse'}
        </span>
      </div>
      <h3>{site.name}</h3>
      <p className="cw-location">{site.city || 'Location not recorded'}</p>
      <FacilityCode value={site.id} className="cw-site-code" />
      <div className="cw-utilization">
        <div>
          <span>Volume utilization</span>
          <strong>
            {number(utilization)}
            <small>%</small>
          </strong>
        </div>
        <div
          className={'cw-meter ' + tone}
          role="meter"
          aria-label={'Volume utilization for ' + site.name}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.min(100, Math.max(0, utilization))}
          aria-valuetext={number(utilization) + '% full'}
        >
          <span style={{ width: Math.min(100, Math.max(0, utilization)) + '%' }} />
        </div>
        <p>
          {number(stats.usedLitres)} / {number(stats.totalLitres)} L used
        </p>
      </div>
      <dl className="cw-site-stats">
        <div>
          <dt>Slots in use</dt>
          <dd>
            {number(count(stats.totalSlots) - count(stats.emptySlots))}
            <small> / {number(stats.totalSlots)}</small>
          </dd>
        </div>
        <div>
          <dt>Empty slots</dt>
          <dd>{number(stats.emptySlots)}</dd>
        </div>
        <div className={count(stats.pending) ? 'cw-waiting' : ''}>
          <dt>Waiting units</dt>
          <dd>{number(stats.pending)}</dd>
        </div>
      </dl>
      <div className="cw-passcode">
        <div>
          <span>Supervisor passcode</span>
          <code>{showCode ? site.passcode || 'Unavailable' : '••••••'}</code>
        </div>
        <button
          type="button"
          aria-label={(showCode ? 'Hide' : 'Show') + ' supervisor passcode for ' + site.name}
          aria-pressed={showCode}
          onClick={() => setShowCode((value) => !value)}
        >
          {showCode ? 'Hide' : 'Show'}
          <Icon name="eye" />
        </button>
      </div>
      {count(stats.pending) > 0 && (
        <p className="cw-card-note">
          <span />
          {number(stats.pending)} {count(stats.pending) === 1 ? 'unit is' : 'units are'} waiting for
          suitable space.
        </p>
      )}
      {pendingRemoval && (
        <button className="cw-pending-link" onClick={() => onOpen('detail', pendingRemoval)}>
          View pending removal request <span aria-hidden="true">↗</span>
        </button>
      )}
      <div className="cw-facility-actions">
        <Link
          className="cw-button cw-primary"
          to={'/warehouses/' + site.id}
          state={{ workspaceReturn: returnTo }}
        >
          <Icon name="eye" />
          Live Floor<span aria-hidden="true">↗</span>
        </Link>
        <Link
          className="cw-button cw-secondary"
          to={'/warehouses/' + site.id + '/3d'}
          state={{ workspaceReturn: returnTo }}
        >
          3D view
        </Link>
      </div>
      <div className="cw-facility-settings">
        <button onClick={() => onOpen('rename', site)}>Rename facility</button>
        <button
          disabled={Boolean(pendingRemoval)}
          onClick={() => onOpen('delete', site)}
          title={pendingRemoval ? 'A removal request is already awaiting review.' : undefined}
        >
          {pendingRemoval ? 'Removal pending' : 'Request removal'}
        </button>
      </div>
    </article>
  );
}
function RequestDetails({ request, sites }) {
  const site = sites.find((entry) => entry.id === request.warehouseId);
  const next =
    request.status === 'pending'
      ? 'Your request is awaiting platform review. Its status will update here after a decision.'
      : request.status === 'rejected'
        ? 'This request was not approved. Review the submitted details before making another request.'
        : request.type === 'delete'
          ? 'The removal request was approved. The warehouse has been removed from your directory.'
          : site
            ? 'Your warehouse is ready. Open its live floor from the directory.'
            : 'The addition was approved. This warehouse is not currently in your directory.';
  return (
    <div className="cw-request-detail">
      <span className={'cw-badge ' + request.status}>
        {statusLabel[request.status] || request.status}
      </span>
      <p className="cw-full-reference">{request.reference}</p>
      <dl>
        <div>
          <dt>Request type</dt>
          <dd>{request.type === 'open' ? 'Warehouse addition' : 'Warehouse removal'}</dd>
        </div>
        <div>
          <dt>Location</dt>
          <dd>{request.city || site?.city || 'Not recorded'}</dd>
        </div>
        {request.address && (
          <div>
            <dt>Address</dt>
            <dd>{request.address}</dd>
          </div>
        )}
        <div>
          <dt>{request.type === 'open' ? 'Requested slots' : 'Warehouse'}</dt>
          <dd>
            {request.type === 'open'
              ? number(request.proposedSlots)
              : site?.name || request.warehouseId}
          </dd>
        </div>
        {request.contact && (
          <div>
            <dt>Site contact</dt>
            <dd>{request.contact}</dd>
          </div>
        )}
        <div>
          <dt>Submitted</dt>
          <dd>{date(request.createdAt)}</dd>
        </div>
        {request.decidedAt && (
          <div>
            <dt>Reviewed</dt>
            <dd>{date(request.decidedAt)}</dd>
          </div>
        )}
      </dl>
      {request.decisionNote && (
        <div className="cw-next-step">
          <strong>Platform review note</strong>
          <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{request.decisionNote}</p>
        </div>
      )}
      {request.note && (
        <div className="cw-detail-notes">
          <strong>Your submitted notes</strong>
          <p>{request.note}</p>
        </div>
      )}
      <div className="cw-next-step">
        <strong>What happens next</strong>
        <p>{next}</p>
      </div>
    </div>
  );
}
export default function Company() {
  const { user } = useAuth();
  const location = useLocation();
  const [params, setParams] = useSearchParams(),
    formId = useId(),
    submitting = useRef(false);
  const [modal, setModal] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(null),
    [message, setMessage] = useState(null);
  const view = params.get('view') === 'requests' ? 'requests' : 'overview';
  const filter = capacityFilters.some(([key]) => key === params.get('filter'))
    ? params.get('filter')
    : 'all';
  const search = params.get('q') || '',
    requestSearch = params.get('rq') || '';
  const sort = ['name', 'capacity', 'available'].includes(params.get('sort'))
    ? params.get('sort')
    : 'name';
  const requestType = ['open', 'delete'].includes(params.get('type')) ? params.get('type') : 'all';
  const requestStatus = ['pending', 'approved', 'rejected'].includes(params.get('status'))
    ? params.get('status')
    : 'all';
  const query = useQuery(
    async (signal) => {
      const [warehouses, history] = await Promise.all([
        api('/api/warehouse/company/' + encodeURIComponent(user.company), { signal }),
        api('/api/requests', { signal }),
      ]);
      return { sites: warehouses.warehouses, requests: history.requests, updatedAt: Date.now() };
    },
    [user.company]
  );
  const sites = query.data?.sites || [],
    requests = query.data?.requests || [];
  const total = sites.reduce(
    (sum, site) => ({
      slots: sum.slots + count(site.stats.totalSlots),
      empty: sum.empty + count(site.stats.emptySlots),
      capacity: sum.capacity + count(site.stats.totalLitres),
      used: sum.used + count(site.stats.usedLitres),
      waiting: sum.waiting + count(site.stats.pending),
    }),
    { slots: 0, empty: 0, capacity: 0, used: 0, waiting: 0 }
  );
  const pending = requests.filter((request) => request.status === 'pending').length;
  const waitingSites = sites.filter((site) => count(site.stats.pending) > 0).length;
  const utilization = total.capacity ? Math.round((total.used / total.capacity) * 100) : null;
  const shown = sites
    .filter(
      (site) =>
        (site.name + ' ' + site.city + ' ' + site.id)
          .toLowerCase()
          .includes(search.trim().toLowerCase()) &&
        (filter === 'all' ||
          (filter === 'busy'
            ? count(site.stats.capacityUsed) >= 65
            : filter === 'roomy'
              ? count(site.stats.capacityUsed) < 40
              : count(site.stats.pending) > 0))
    )
    .sort((a, b) =>
      sort === 'capacity'
        ? count(b.stats.capacityUsed) - count(a.stats.capacityUsed)
        : sort === 'available'
          ? count(b.stats.emptySlots) - count(a.stats.emptySlots)
          : a.name.localeCompare(b.name)
    );
  const shownRequests = requests
    .filter(
      (request) =>
        (requestType === 'all' || request.type === requestType) &&
        (requestStatus === 'all' || request.status === requestStatus) &&
        [
          request.reference,
          request.city,
          request.warehouseId,
          request.type === 'open' ? 'addition' : 'removal',
        ]
          .join(' ')
          .toLowerCase()
          .includes(requestSearch.trim().toLowerCase())
    )
    .sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
  function updateParams(values, replace = true) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        for (const [key, value] of Object.entries(values)) {
          if (
            !value ||
            value === 'all' ||
            (key === 'view' && value === 'overview') ||
            (key === 'sort' && value === 'name')
          )
            next.delete(key);
          else next.set(key, value);
        }
        return next;
      },
      { replace }
    );
  }
  function open(type, item) {
    setError(null);
    setModal({ type, item });
  }
  function close() {
    if (!submitting.current) setModal(null);
  }
  async function submit(event) {
    event.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError(null);
    const data = Object.fromEntries(
      [...new FormData(event.currentTarget)].map(([key, value]) => [
        key,
        typeof value === 'string' ? value.trim() : value,
      ])
    );
    try {
      const result =
        modal.type === 'rename'
          ? await api('/api/warehouse/rename', {
              method: 'POST',
              body: { warehouseId: modal.item.id, ...data },
            })
          : await api('/api/requests', {
              method: 'POST',
              body:
                modal.type === 'delete'
                  ? { type: 'delete', warehouseId: modal.item.id, note: data.note }
                  : { type: 'open', ...data, proposedSlots: Number(data.proposedSlots) },
            });
      setMessage({
        text: result.message || 'Facility details updated.',
        reference: result.request?.reference,
      });
      if (modal.type !== 'rename')
        updateParams({ view: 'requests', type: 'all', status: 'all', rq: '' }, false);
      setModal(null);
      query.reload();
    } catch (failure) {
      setError(failure);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  const detailRequest =
    modal?.type === 'detail' ? requests.find((request) => request._id === modal.item._id) : null;
  const metrics = [
    ['Managed warehouses', number(sites.length), 'Your company’s active facilities', 'sites'],
    [
      'Volume utilization',
      utilization === null ? '—' : utilization + '%',
      total.capacity
        ? `${number(total.used)} of ${number(total.capacity)} L used`
        : 'Available after warehouse setup',
      'volume',
    ],
    ['Empty slots', number(total.empty), `${number(total.slots)} total storage positions`, 'slots'],
    [
      'Waiting units',
      number(total.waiting),
      waitingSites
        ? `${waitingSites} ${waitingSites === 1 ? 'warehouse needs' : 'warehouses need'} space`
        : 'No stock waiting for allocation',
      'waiting',
    ],
  ];
  return (
    <Theme name="admin" title={view === 'overview' ? 'Company overview' : 'Warehouse requests'}>
      <div className="company-workspace">
        <ManagementHeader>
          <nav aria-label="Company ledger">
            <button
              className={view === 'overview' ? 'is-active' : ''}
              aria-current={view === 'overview' ? 'page' : undefined}
              onClick={() => updateParams({ view: 'overview' }, false)}
            >
              <Icon />
              Overview
            </button>
            <button
              className={view === 'requests' ? 'is-active' : ''}
              aria-current={view === 'requests' ? 'page' : undefined}
              onClick={() => updateParams({ view: 'requests' }, false)}
            >
              <Icon name="document" />
              Warehouse requests
              {query.data && pending > 0 && <span className="cw-nav-count">{pending}</span>}
            </button>
          </nav>
        </ManagementHeader>
        <main className="cw-main">
          <WorkspaceBreadcrumb>Company workspace</WorkspaceBreadcrumb>
          <div className="cw-titlebar">
            <div>
              <p className="cw-eyebrow">
                {view === 'overview' ? 'YOUR WAREHOUSES, TOGETHER' : 'YOUR NEXT SPACE, IN PROGRESS'}
              </p>
              <h1>{view === 'overview' ? 'Warehouse Oversight' : 'Warehouse requests'}</h1>
              <p>
                {view === 'overview'
                  ? 'A clear view of your facilities, available space and stock waiting to move.'
                  : 'Follow warehouse additions and removals from submission to decision.'}
              </p>
            </div>
            <button className="cw-button cw-primary" onClick={() => open('open')}>
              <Icon name="plus" size={16} />
              Request a warehouse
            </button>
          </div>
          <Message error={query.error} onRetry={query.reload} />
          {query.error && query.data && (
            <p className="cw-stale">
              Showing the last successful update. Retry to get the latest figures.
            </p>
          )}
          {message && (
            <div className="cw-confirmation" role="status">
              <span className="cw-confirm-icon" aria-hidden="true">
                ✓
              </span>
              <div>
                <strong>{message.text}</strong>
                {message.reference && (
                  <p>
                    Tracking reference: <code>{message.reference}</code>
                  </p>
                )}
              </div>
              <button aria-label="Dismiss confirmation" onClick={() => setMessage(null)}>
                ×
              </button>
            </div>
          )}
          {query.loading ? (
            <Loading>Loading company workspace…</Loading>
          ) : !query.data ? (
            <EmptyState title="Your workspace could not be loaded">
              Use Retry above to load your warehouses and request history.
            </EmptyState>
          ) : (
            <>
              <div className="cw-data-line">
                <span>
                  <i />
                  Your company’s warehouse data
                </span>
                <div>
                  <time dateTime={new Date(query.data.updatedAt).toISOString()}>
                    Updated{' '}
                    {new Date(query.data.updatedAt).toLocaleTimeString('en', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </time>
                  <button onClick={query.reload}>
                    Refresh<span aria-hidden="true"> ↻</span>
                  </button>
                </div>
              </div>
              {view === 'overview' ? (
                <>
                  <section className="cw-metrics" aria-label="Company capacity summary">
                    {metrics.map(([label, value, detail, key]) => (
                      <div className={'cw-metric cw-metric-' + key} key={key}>
                        <span>{label}</span>
                        <strong>{value}</strong>
                        <small>{detail}</small>
                      </div>
                    ))}
                  </section>
                  {(pending > 0 || total.waiting > 0) && (
                    <section className="cw-attention" aria-label="Needs attention">
                      <strong>
                        <span aria-hidden="true">◌</span>Worth a look
                      </strong>
                      <div>
                        {total.waiting > 0 && (
                          <button onClick={() => updateParams({ filter: 'waiting', q: '' })}>
                            {number(total.waiting)} waiting {total.waiting === 1 ? 'unit' : 'units'}{' '}
                            across {waitingSites} {waitingSites === 1 ? 'warehouse' : 'warehouses'}
                            <span aria-hidden="true">↗</span>
                          </button>
                        )}
                        {pending > 0 && (
                          <button
                            onClick={() =>
                              updateParams(
                                { view: 'requests', status: 'pending', type: 'all', rq: '' },
                                false
                              )
                            }
                          >
                            {pending} warehouse {pending === 1 ? 'request' : 'requests'} awaiting
                            review<span aria-hidden="true">↗</span>
                          </button>
                        )}
                      </div>
                    </section>
                  )}
                  <section className="cw-directory" aria-labelledby="cw-directory-title">
                    <div className="cw-section-heading">
                      <div>
                        <h2 id="cw-directory-title">Your warehouse directory</h2>
                        <p>Open a live floor, inspect its space or manage facility details.</p>
                      </div>
                      <span role="status">
                        {shown.length} of {sites.length}{' '}
                        {sites.length === 1 ? 'warehouse' : 'warehouses'}
                      </span>
                    </div>
                    <div className="cw-toolbar">
                      <label className="cw-search">
                        <Icon name="search" size={17} />
                        <span className="cw-sr-only">Search facilities</span>
                        <input
                          aria-label="Search facilities"
                          placeholder="Search name, city or warehouse ID"
                          value={search}
                          onChange={(event) => updateParams({ q: event.target.value })}
                        />
                        {search && (
                          <button
                            aria-label="Clear warehouse search"
                            onClick={() => updateParams({ q: '' })}
                          >
                            ×
                          </button>
                        )}
                      </label>
                      <label className="cw-select">
                        <span>Capacity</span>
                        <select
                          aria-label="Filter warehouses by capacity"
                          value={filter}
                          onChange={(event) => updateParams({ filter: event.target.value })}
                        >
                          {capacityFilters.map(([key, label]) => (
                            <option value={key} key={key}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="cw-select">
                        <span>Sort</span>
                        <select
                          aria-label="Sort warehouses"
                          value={sort}
                          onChange={(event) => updateParams({ sort: event.target.value })}
                        >
                          <option value="name">Name A–Z</option>
                          <option value="capacity">Highest utilization</option>
                          <option value="available">Most empty slots</option>
                        </select>
                      </label>
                    </div>
                    {shown.length > 0 && (search || filter !== 'all' || sort !== 'name') && (
                      <div className="cw-filter-summary">
                        <span>
                          {filter !== 'all'
                            ? capacityFilters.find(([key]) => key === filter)[1]
                            : 'All warehouses'}
                          {search.trim() && <> matching “{search.trim()}”</>}
                        </span>
                        <button
                          onClick={() => updateParams({ q: '', filter: 'all', sort: 'name' })}
                        >
                          Clear filters
                        </button>
                      </div>
                    )}
                    {shown.length ? (
                      <div className="cw-facilities">
                        {shown.map((site) => (
                          <FacilityCard
                            key={site.id}
                            site={site}
                            returnTo={location.pathname + location.search + location.hash}
                            onOpen={open}
                            pendingRemoval={requests.find(
                              (request) =>
                                request.type === 'delete' &&
                                request.status === 'pending' &&
                                request.warehouseId === site.id
                            )}
                          />
                        ))}
                      </div>
                    ) : (
                      <EmptyState
                        title={
                          sites.length
                            ? 'No matching facilities'
                            : 'Your warehouse workspace starts here'
                        }
                        action={sites.length ? 'Clear filters' : 'Request a warehouse'}
                        onAction={() =>
                          sites.length
                            ? updateParams({ q: '', filter: 'all', sort: 'name' })
                            : open('open')
                        }
                      >
                        {sites.length
                          ? 'Try another facility name, city, or capacity filter.'
                          : pending
                            ? 'Your warehouse request is being reviewed. Follow its status in Warehouse requests.'
                            : 'Request your first warehouse. Once approved, it will appear here with its live capacity.'}
                      </EmptyState>
                    )}
                  </section>
                </>
              ) : (
                <section className="cw-requests" aria-label="Warehouse request history">
                  <div className="cw-request-intro">
                    <span className="cw-request-symbol">
                      <Icon name="document" size={23} />
                    </span>
                    <div>
                      <h2>Every request, a clear next step.</h2>
                      <p>
                        {pending} awaiting review ·{' '}
                        {requests.filter((request) => request.status === 'approved').length}{' '}
                        approved ·{' '}
                        {requests.filter((request) => request.status === 'rejected').length} not
                        approved
                      </p>
                    </div>
                    <span className="cw-badge pending">Platform review required</span>
                  </div>
                  <div className="cw-toolbar">
                    <label className="cw-search">
                      <Icon name="search" size={17} />
                      <span className="cw-sr-only">Search requests</span>
                      <input
                        aria-label="Search requests"
                        placeholder="Search reference, city or warehouse ID"
                        value={requestSearch}
                        onChange={(event) => updateParams({ rq: event.target.value })}
                      />
                    </label>
                    <label className="cw-select">
                      <span>Type</span>
                      <select
                        aria-label="Filter requests by type"
                        value={requestType}
                        onChange={(event) => updateParams({ type: event.target.value })}
                      >
                        <option value="all">All requests</option>
                        <option value="open">Warehouse additions</option>
                        <option value="delete">Warehouse removals</option>
                      </select>
                    </label>
                    <label className="cw-select">
                      <span>Status</span>
                      <select
                        aria-label="Filter requests by status"
                        value={requestStatus}
                        onChange={(event) => updateParams({ status: event.target.value })}
                      >
                        <option value="all">All statuses</option>
                        <option value="pending">Awaiting review</option>
                        <option value="approved">Approved</option>
                        <option value="rejected">Not approved</option>
                      </select>
                    </label>
                  </div>
                  <div className="cw-filter-summary">
                    <span>
                      {shownRequests.length} of {requests.length} requests · Newest first
                    </span>
                    {shownRequests.length > 0 &&
                      (requestSearch || requestType !== 'all' || requestStatus !== 'all') && (
                        <button
                          onClick={() => updateParams({ rq: '', type: 'all', status: 'all' })}
                        >
                          Clear request filters
                        </button>
                      )}
                  </div>
                  {shownRequests.length ? (
                    <ol className="cw-request-list">
                      {shownRequests.map((request) => (
                        <li key={request._id}>
                          <span className={'cw-request-type ' + request.type}>
                            <Icon name={request.type === 'open' ? 'plus' : 'exit'} size={19} />
                          </span>
                          <div className="cw-request-subject">
                            <strong>
                              {request.type === 'open' ? 'Warehouse addition' : 'Warehouse removal'}
                            </strong>
                            <span>
                              {request.city || 'Location not recorded'}
                              {request.type === 'open'
                                ? ' · ' + number(request.proposedSlots) + ' slots'
                                : ''}
                            </span>
                          </div>
                          <div className="cw-request-reference">
                            <code title={request.reference}>
                              {shortReference(request.reference)}
                            </code>
                            <time dateTime={request.createdAt}>{date(request.createdAt)}</time>
                          </div>
                          <span className={'cw-badge ' + request.status}>
                            {statusLabel[request.status] || request.status}
                          </span>
                          <button
                            className="cw-request-view"
                            aria-label={'View request ' + request.reference}
                            onClick={() => open('detail', request)}
                          >
                            View details<span aria-hidden="true"> ↗</span>
                          </button>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <EmptyState
                      title={requests.length ? 'No matching requests' : 'No warehouse requests yet'}
                      action={requests.length ? 'Clear request filters' : 'Request a warehouse'}
                      onAction={() =>
                        requests.length
                          ? updateParams({ rq: '', type: 'all', status: 'all' })
                          : open('open')
                      }
                    >
                      {requests.length
                        ? 'Adjust the type, status or search to find your request.'
                        : 'Warehouse additions and removals will appear here, with their review status and reference.'}
                    </EmptyState>
                  )}
                </section>
              )}
            </>
          )}
        </main>
        <footer className="cw-footer">
          <span>
            <strong>OptiVault</strong> · Company workspace
          </span>
          <span>Warehouse stock is read-only in this view.</span>
        </footer>
        {modal && (
          <Modal
            title={formTitles[modal.type]}
            eyebrow={
              modal.type === 'detail'
                ? 'REQUEST HISTORY'
                : modal.type === 'rename'
                  ? 'FACILITY SETTINGS'
                  : 'WAREHOUSE MANAGEMENT'
            }
            subtitle={
              modal.type === 'rename'
                ? 'Update the name and location shown in your directory.'
                : modal.type === 'detail'
                  ? 'Your submitted details and current review status.'
                  : 'Your request will be reviewed by the platform administrator.'
            }
            variant="cw-modal"
            onClose={close}
            footer={
              <>
                <button
                  className="cw-button cw-secondary"
                  type="button"
                  disabled={busy}
                  onClick={close}
                >
                  {modal.type === 'detail' ? 'Close details' : 'Cancel'}
                </button>
                {modal.type !== 'detail' && (
                  <button
                    className="cw-button cw-primary"
                    form={formId}
                    type="submit"
                    disabled={busy}
                  >
                    {busy
                      ? 'Submitting…'
                      : modal.type === 'rename'
                        ? 'Save changes'
                        : 'Submit request'}
                  </button>
                )}
              </>
            }
          >
            {modal.type === 'detail' ? (
              detailRequest ? (
                <RequestDetails request={detailRequest} sites={sites} />
              ) : (
                <EmptyState title="Request no longer listed">
                  This request is no longer in your current request history. Close this panel to
                  review the latest list.
                </EmptyState>
              )
            ) : (
              <>
                <Message error={error} />
                <form id={formId} onSubmit={submit} className="cw-form">
                  {modal.type === 'open' ? (
                    <>
                      <div className="cw-form-note">
                        <strong>Make room for your next warehouse.</strong>
                        <p>
                          Choose the location and initial storage capacity. You can follow the
                          decision in Warehouse requests.
                        </p>
                      </div>
                      <div className="cw-form-duo">
                        <Field label="City / hub" name="city" required maxLength={100} />
                        <Field
                          label="Site contact"
                          name="contact"
                          required
                          maxLength={160}
                          defaultValue={user.email}
                        />
                      </div>
                      <Field label="Facility address" name="address" required maxLength={300} />
                      <Field
                        label="Target slots (multiples of 8, up to 512)"
                        name="proposedSlots"
                        type="number"
                        min="8"
                        max="512"
                        step="8"
                        defaultValue="32"
                        required
                      />
                      <p className="cw-field-help">
                        Choose 8–512 slots, in steps of 8. This is a request for warehouse setup in
                        OptiVault.
                      </p>
                      <label className="react-field">
                        <span className="field-label field-title">Notes (optional)</span>
                        <textarea
                          name="note"
                          maxLength={2000}
                          rows={3}
                          placeholder="Anything the platform team should know"
                        />
                      </label>
                    </>
                  ) : modal.type === 'rename' ? (
                    <>
                      <div className="cw-selected-site">
                        <Icon size={20} />
                        <div>
                          <strong>{modal.item.name}</strong>
                          <FacilityCode value={modal.item.id} />
                        </div>
                      </div>
                      <Field
                        label="Facility name"
                        name="newName"
                        required
                        maxLength={160}
                        defaultValue={modal.item.name}
                      />
                      <Field
                        label="City"
                        name="newCity"
                        required
                        maxLength={100}
                        defaultValue={modal.item.city}
                      />
                    </>
                  ) : (
                    <>
                      <div className="cw-selected-site">
                        <Icon size={20} />
                        <div>
                          <strong>{modal.item.name}</strong>
                          <span>{modal.item.city}</span>
                        </div>
                      </div>
                      <div className="cw-form-note cw-caution">
                        <strong>This submits a review request.</strong>
                        <p>
                          Your warehouse stays available until removal is approved. All inventory
                          and waiting units must be cleared before approval.
                        </p>
                      </div>
                      <label className="react-field">
                        <span className="field-label field-title">Reason (optional)</span>
                        <textarea name="note" maxLength={2000} rows={3} />
                      </label>
                    </>
                  )}
                </form>
              </>
            )}
          </Modal>
        )}
      </div>
    </Theme>
  );
}
