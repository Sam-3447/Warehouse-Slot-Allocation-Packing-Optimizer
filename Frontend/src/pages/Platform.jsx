import { useId, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useQuery } from '../lib/hooks';
import { Loading, Message, Modal, Theme } from '../components/Common';
import Icon from '../components/Icon';
import FacilityCode from '../components/FacilityCode';
import { ManagementHeader, WorkspaceBreadcrumb } from '../components/WorkspaceNavigation';
import '../styles/company.css';
import '../styles/platform.css';

const count = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);
const number = (value) => count(value).toLocaleString('en', { maximumFractionDigits: 1 });
const date = (value) =>
  value && Number.isFinite(Date.parse(value))
    ? new Date(value).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' })
    : 'Not recorded';
const statusLabels = { pending: 'Awaiting review', approved: 'Approved', rejected: 'Not approved' };
const includes = (values, text) =>
  values.join(' ').toLowerCase().includes(text.trim().toLowerCase());
const ownerId = (site, companies) =>
  site.companyId ||
  companies.find((company) => company.warehouses?.some((warehouse) => warehouse.id === site.id))
    ?._id ||
  '';
const reviewStatus = (params, key) =>
  ['pending', 'approved', 'rejected', 'all'].includes(params.get(key))
    ? params.get(key)
    : 'pending';
const badge = (status) => (
  <span className={'cw-badge ' + status}>{statusLabels[status] || status}</span>
);

function Empty({ filtered, title, children, onClear }) {
  return (
    <section className="cw-empty">
      <span className="cw-empty-icon">
        <Icon name="document" size={24} />
      </span>
      <h2>{title}</h2>
      <p>{children}</p>
      {filtered && (
        <button className="cw-button cw-secondary" onClick={onClear}>
          Clear filters
        </button>
      )}
    </section>
  );
}
function Search({ label, value, onChange, placeholder }) {
  return (
    <label className="cw-search">
      <Icon name="search" size={17} />
      <input
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}
function StatusFilter({ label, value, onChange }) {
  return (
    <label className="cw-select">
      <span>Status</span>
      <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="pending">Awaiting review</option>
        <option value="approved">Approved</option>
        <option value="rejected">Not approved</option>
        <option value="all">All statuses</option>
      </select>
    </label>
  );
}
function ReviewDetails({ kind, record, sites }) {
  const company = kind === 'company';
  const site =
    !company &&
    sites.find(
      (entry) => entry.id === record.warehouseId && ownerId(entry, []) === String(record.company)
    );
  return (
    <div className="pw-review-details">
      <div className="pw-review-summary">
        <span className="pw-entity-icon">
          <Icon name={company ? 'grid' : 'document'} size={23} />
        </span>
        <div>
          <h3>
            {company
              ? record.name
              : record.type === 'open'
                ? 'Warehouse addition'
                : 'Warehouse removal'}
          </h3>
          <p>{company ? record.email : record.companyName}</p>
        </div>
        {badge(record.status)}
      </div>
      <dl>
        <div>
          <dt>Reference</dt>
          <dd className="pw-full-code">{record.reference || 'Not recorded'}</dd>
        </div>
        {company ? (
          <>
            <div>
              <dt>Contact person</dt>
              <dd>{record.contact || 'Not recorded'}</dd>
            </div>
            <div>
              <dt>Requested warehouses</dt>
              <dd>{number(record.requestedWarehouses)}</dd>
            </div>
            <div>
              <dt>Warehouses listed</dt>
              <dd>{number(record.warehouses?.length)}</dd>
            </div>
            <div>
              <dt>Email verification</dt>
              <dd>
                {record.emailVerifiedAt
                  ? 'Verified'
                  : record.emailVerificationRequired
                    ? 'Required — not verified yet'
                    : 'Not required for this account'}
              </dd>
            </div>
          </>
        ) : (
          <>
            <div>
              <dt>Location</dt>
              <dd>{record.city || 'Not recorded'}</dd>
            </div>
            {record.address && (
              <div>
                <dt>Address</dt>
                <dd>{record.address}</dd>
              </div>
            )}
            {record.contact && (
              <div>
                <dt>Site contact</dt>
                <dd>{record.contact}</dd>
              </div>
            )}
            <div>
              <dt>{record.type === 'open' ? 'Requested slots' : 'Warehouse'}</dt>
              <dd>
                {record.type === 'open'
                  ? number(record.proposedSlots)
                  : site?.name || record.warehouseId}
              </dd>
            </div>
            {site && (
              <>
                <div>
                  <dt>Occupied slots</dt>
                  <dd>{number(count(site.stats.totalSlots) - count(site.stats.emptySlots))}</dd>
                </div>
                <div>
                  <dt>Waiting units</dt>
                  <dd>{number(site.stats.pending)}</dd>
                </div>
              </>
            )}
          </>
        )}
        <div>
          <dt>Submitted</dt>
          <dd>{date(record.createdAt)}</dd>
        </div>
        {record.decidedAt && (
          <div>
            <dt>Reviewed</dt>
            <dd>{date(record.decidedAt)}</dd>
          </div>
        )}
      </dl>
      {record.note && (
        <div className="pw-note">
          <strong>Company’s submitted notes</strong>
          <p>{record.note}</p>
        </div>
      )}
      {record.decisionNote && (
        <div className="cw-next-step">
          <strong>Review note</strong>
          <p>{record.decisionNote}</p>
        </div>
      )}
    </div>
  );
}

export default function Platform() {
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const [review, setReview] = useState(null),
    [reason, setReason] = useState(''),
    [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(null),
    [feedback, setFeedback] = useState(null);
  const saving = useRef(false),
    formId = useId();
  const query = useQuery(async (signal) => {
    const [a, b, c] = await Promise.all([
      api('/api/admin/companies', { signal }),
      api('/api/admin/warehouses', { signal }),
      api('/api/requests', { signal }),
    ]);
    return {
      companies: a.companies,
      sites: b.warehouses,
      requests: c.requests,
      updatedAt: Date.now(),
    };
  }, []);
  const companies = query.data?.companies || [],
    sites = query.data?.sites || [],
    requests = query.data?.requests || [];
  const view = ['companies', 'sites'].includes(params.get('view'))
    ? params.get('view')
    : 'requests';
  const companySearch = params.get('cq') || '',
    requestSearch = params.get('rq') || '',
    siteSearch = params.get('sq') || '';
  const companyStatus = reviewStatus(params, 'cs'),
    requestStatus = reviewStatus(params, 'rs');
  const requestType = ['open', 'delete'].includes(params.get('rt')) ? params.get('rt') : 'all';
  const companyFilter = params.get('company') || 'all';
  const capacity = ['busy', 'waiting'].includes(params.get('capacity'))
    ? params.get('capacity')
    : 'all';
  const sort = ['capacity', 'waiting'].includes(params.get('sort')) ? params.get('sort') : 'name';
  const pendingCompanies = companies.filter((entry) => entry.status === 'pending').length;
  const pendingRequests = requests.filter((entry) => entry.status === 'pending').length;
  const total = sites.reduce(
    (sum, site) => ({
      slots: sum.slots + count(site.stats.totalSlots),
      used: sum.used + count(site.stats.usedLitres),
      capacity: sum.capacity + count(site.stats.totalLitres),
      waiting: sum.waiting + count(site.stats.pending),
    }),
    { slots: 0, used: 0, capacity: 0, waiting: 0 }
  );
  const filteredCompanies = companies.filter(
    (entry) =>
      (companyStatus === 'all' || entry.status === companyStatus) &&
      includes([entry.name, entry.email, entry.contact, entry.reference], companySearch)
  );
  const filteredRequests = requests.filter(
    (entry) =>
      (requestStatus === 'all' || entry.status === requestStatus) &&
      (requestType === 'all' || entry.type === requestType) &&
      includes([entry.companyName, entry.city, entry.reference, entry.warehouseId], requestSearch)
  );
  const filteredSites = sites
    .filter(
      (site) =>
        (companyFilter === 'all' || String(ownerId(site, companies)) === companyFilter) &&
        (capacity === 'all' ||
          (capacity === 'busy'
            ? count(site.stats.capacityUsed) >= 85
            : count(site.stats.pending) > 0)) &&
        includes([site.name, site.city, site.id, site.company], siteSearch)
    )
    .sort((a, b) =>
      sort === 'capacity'
        ? count(b.stats.capacityUsed) - count(a.stats.capacityUsed)
        : sort === 'waiting'
          ? count(b.stats.pending) - count(a.stats.pending)
          : a.name.localeCompare(b.name)
    );
  const selected = review
    ? (review.kind === 'company' ? companies : requests).find((entry) => entry._id === review.id)
    : null;
  const canDecide = selected?.status === 'pending';
  const canDelete =
    selected &&
    ['pending', 'rejected'].includes(selected.status) &&
    (review.kind !== 'company' || !selected.warehouses?.length);
  const removalSite =
    selected && review?.kind === 'request' && selected.type === 'delete'
      ? sites.find(
          (site) =>
            site.id === selected.warehouseId &&
            String(ownerId(site, companies)) === String(selected.company)
        )
      : null;
  const removalBlocked =
    removalSite &&
    (count(removalSite.stats.totalSlots) > count(removalSite.stats.emptySlots) ||
      count(removalSite.stats.pending) > 0);
  function update(values, replace = true) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        for (const [key, value] of Object.entries(values)) {
          if (!value || (key === 'view' && value === 'requests')) next.delete(key);
          else next.set(key, value);
        }
        return next;
      },
      { replace }
    );
  }
  function open(kind, record) {
    setError(null);
    setReason('');
    setConfirmation('');
    setReview({ kind, id: record._id, action: 'review' });
  }
  function close() {
    if (!saving.current) setReview(null);
  }
  function action(next) {
    setError(null);
    if (next === 'approve') setReason('');
    setConfirmation('');
    setReview((value) => ({ ...value, action: next }));
  }
  async function submit(event) {
    event.preventDefault();
    if (saving.current || !selected) return;
    const deleting = review.action === 'delete';
    if (
      deleting
        ? !canDelete || confirmation !== 'DELETE'
        : !canDecide || !['approve', 'reject'].includes(review.action)
    )
      return;
    if (review.action === 'reject' && !reason.trim()) {
      setError(new Error('Enter a reason for declining this application or request.'));
      return;
    }
    saving.current = true;
    setBusy(true);
    setError(null);
    try {
      const isCompany = review.kind === 'company';
      const decision = review.action === 'approve' ? 'approved' : 'rejected';
      const path = isCompany
        ? deleting
          ? '/api/admin/companies/' + selected._id
          : '/api/admin/companies/decide'
        : '/api/requests/' + selected._id + (deleting ? '' : '/decide');
      const data = await api(path, {
        method: deleting ? 'DELETE' : 'POST',
        body: deleting
          ? undefined
          : { ...(isCompany ? { id: selected._id } : {}), decision, reason: reason.trim() },
      });
      setFeedback({
        text: deleting
          ? isCompany
            ? 'Registration deleted.'
            : 'Request deleted.'
          : data.message || 'Decision saved.',
        detail: isCompany ? selected.name : selected.companyName + ' · ' + selected.reference,
        emailError: data.emailError,
        emailSent: data.emailSent,
      });
      setReview(null);
      query.reload();
    } catch (failure) {
      setError(failure);
      if (failure.status === 409) query.reload();
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  const titles = {
    requests: [
      'WAREHOUSE REQUESTS',
      'Warehouse requests',
      'Review warehouse additions and removals, with every decision in view.',
    ],
    companies: [
      'COMPANY APPLICATIONS',
      'Client companies',
      'Review applications, verify company details and follow organization access.',
    ],
    sites: [
      'ALL COMPANY WAREHOUSES',
      'All warehouses',
      'A clear view of live capacity across your approved client companies.',
    ],
  };
  const clearCompanies = () => update({ cq: '', cs: 'all' });
  const clearRequests = () => update({ rq: '', rs: 'all', rt: 'all' });
  const clearSites = () => update({ sq: '', company: '', capacity: '', sort: '' });
  return (
    <Theme name="platform" title="Platform console">
      <div className="company-workspace platform-workspace">
        <ManagementHeader>
          <nav aria-label="Platform console">
            {[
              ['requests', 'Requests', 'document', pendingRequests],
              ['companies', 'Companies', 'grid', pendingCompanies],
              ['sites', 'Warehouses', 'grid', 0],
            ].map(([key, label, icon, pending]) => (
              <button
                key={key}
                aria-label={
                  key === 'companies'
                    ? 'Company applications'
                    : key === 'requests'
                      ? 'Warehouse requests'
                      : 'All warehouses'
                }
                className={view === key ? 'is-active' : ''}
                aria-current={view === key ? 'page' : undefined}
                onClick={() => update({ view: key }, false)}
              >
                <Icon name={icon} />
                <span>{label}</span>
                {query.data && pending > 0 && <span className="cw-nav-count">{pending}</span>}
              </button>
            ))}
          </nav>
        </ManagementHeader>
        <main className="cw-main">
          <WorkspaceBreadcrumb>Platform administration</WorkspaceBreadcrumb>
          <div className="cw-titlebar">
            <div>
              <p className="cw-eyebrow">{titles[view][0]}</p>
              <h1>{titles[view][1]}</h1>
              <p>{titles[view][2]}</p>
            </div>
            <span className="pw-access-label">
              <span />
              Platform administrator access
            </span>
          </div>
          <Message error={query.error} onRetry={query.reload} />
          {query.error && query.data && (
            <p className="cw-stale">
              Showing the last successful update. Retry before making a decision.
            </p>
          )}
          {feedback && (
            <div
              className={'pw-feedback ' + (feedback.emailError ? 'has-warning' : '')}
              role="status"
            >
              <span className="cw-confirm-icon" aria-hidden="true">
                ✓
              </span>
              <div>
                <strong>{feedback.text}</strong>
                <p>{feedback.detail}</p>
                {feedback.emailError ? (
                  <p className="pw-mail-warning">
                    Decision saved. Notification email was not sent. {feedback.emailError}
                  </p>
                ) : (
                  feedback.emailSent && <p>Notification email sent.</p>
                )}
              </div>
              <button aria-label="Dismiss confirmation" onClick={() => setFeedback(null)}>
                ×
              </button>
            </div>
          )}
          {query.loading ? (
            <Loading>Loading platform console…</Loading>
          ) : !query.data ? (
            <Empty title="The platform workspace could not be loaded">
              Use Retry above to load the review queues and warehouse data.
            </Empty>
          ) : (
            <>
              <div className="cw-data-line">
                <span>
                  <i />
                  Platform overview · all client companies
                </span>
                <div>
                  <time dateTime={new Date(query.data.updatedAt).toISOString()}>
                    Updated{' '}
                    {new Date(query.data.updatedAt).toLocaleTimeString('en', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </time>
                  <button onClick={query.reload}>Refresh ↻</button>
                </div>
              </div>
              <section className="cw-metrics pw-metrics" aria-label="Platform summary">
                <button
                  className="cw-metric"
                  onClick={() => update({ view: 'companies', cs: 'pending', cq: '' }, false)}
                >
                  <span>Company applications</span>
                  <strong>{number(pendingCompanies)}</strong>
                  <small>Awaiting review · {companies.length} registered</small>
                </button>
                <button
                  className="cw-metric"
                  onClick={() =>
                    update({ view: 'requests', rs: 'pending', rt: 'all', rq: '' }, false)
                  }
                >
                  <span>Warehouse requests</span>
                  <strong>{number(pendingRequests)}</strong>
                  <small>Awaiting a warehouse decision</small>
                </button>
                <button
                  className="cw-metric"
                  onClick={() => {
                    update({ view: 'sites', company: '', capacity: '', sq: '' }, false);
                  }}
                >
                  <span>Live warehouses</span>
                  <strong>{number(sites.length)}</strong>
                  <small>{number(total.slots)} storage positions</small>
                </button>
                <div className="cw-metric cw-metric-volume">
                  <span>Volume utilization</span>
                  <strong>
                    {total.capacity ? Math.round((total.used / total.capacity) * 100) + '%' : '—'}
                  </strong>
                  <small>
                    {total.capacity
                      ? `${number(total.used)} / ${number(total.capacity)} L used`
                      : 'Available after warehouse setup'}
                  </small>
                </div>
              </section>
              {view === 'companies' ? (
                <section aria-labelledby="pw-companies-title">
                  <div className="cw-section-heading">
                    <div>
                      <h2 id="pw-companies-title">Company review queue</h2>
                      <p>Approval and email verification are separate steps.</p>
                    </div>
                    <span role="status">
                      {filteredCompanies.length} of {companies.length} companies
                    </span>
                  </div>
                  <div className="cw-toolbar pw-company-toolbar">
                    <Search
                      label="Search companies"
                      value={companySearch}
                      onChange={(value) => update({ cq: value })}
                      placeholder="Search company, email, contact or reference"
                    />
                    <StatusFilter
                      label="Filter companies by status"
                      value={companyStatus}
                      onChange={(value) => update({ cs: value })}
                    />
                  </div>
                  {filteredCompanies.length ? (
                    <div className="pw-company-grid">
                      {filteredCompanies.map((company) => (
                        <article
                          className="pw-company-card"
                          key={company._id}
                          aria-label={company.name + ' ' + company.email}
                        >
                          <div className="pw-card-top">
                            <span className="pw-company-initial">
                              {company.name.slice(0, 2).toUpperCase()}
                            </span>
                            {badge(company.status)}
                          </div>
                          <h3>{company.name}</h3>
                          <p className="pw-email">{company.email}</p>
                          <p className="pw-contact">Contact: {company.contact || 'Not recorded'}</p>
                          <dl className="pw-company-facts">
                            <div>
                              <dt>Warehouses requested</dt>
                              <dd>{number(company.requestedWarehouses)}</dd>
                            </div>
                            <div>
                              <dt>Warehouses listed</dt>
                              <dd>{number(company.warehouses?.length)}</dd>
                            </div>
                            <div>
                              <dt>Submitted</dt>
                              <dd>{date(company.createdAt)}</dd>
                            </div>
                          </dl>
                          <div className="pw-card-bottom">
                            <span>
                              {company.emailVerifiedAt
                                ? 'Email verified'
                                : company.emailVerificationRequired
                                  ? 'Verification outstanding'
                                  : 'Verification not required'}
                            </span>
                            <button
                              className="cw-button cw-secondary"
                              aria-label={'Review company ' + company.name + ' ' + company.email}
                              onClick={() => open('company', company)}
                            >
                              {company.status === 'pending' ? 'Review application' : 'View details'}{' '}
                              ↗
                            </button>
                          </div>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <Empty
                      filtered={Boolean(companySearch || companyStatus !== 'all')}
                      onClear={clearCompanies}
                      title={
                        companies.length
                          ? 'No companies match this view'
                          : 'No company applications yet'
                      }
                    >
                      {companies.length
                        ? 'Choose another status or clear your search to find a company.'
                        : 'New company registrations will appear here for review.'}
                    </Empty>
                  )}
                </section>
              ) : view === 'requests' ? (
                <section aria-labelledby="pw-requests-title">
                  <div className="cw-section-heading">
                    <div>
                      <h2 id="pw-requests-title">Warehouse review queue</h2>
                      <p>Review the company, location and capacity before making a decision.</p>
                    </div>
                    <span role="status">
                      {filteredRequests.length} of {requests.length} requests
                    </span>
                  </div>
                  <div className="cw-toolbar">
                    <Search
                      label="Search warehouse requests"
                      value={requestSearch}
                      onChange={(value) => update({ rq: value })}
                      placeholder="Search company, city, reference or warehouse ID"
                    />
                    <label className="cw-select">
                      <span>Type</span>
                      <select
                        aria-label="Filter requests by type"
                        value={requestType}
                        onChange={(event) => update({ rt: event.target.value })}
                      >
                        <option value="all">All requests</option>
                        <option value="open">Warehouse additions</option>
                        <option value="delete">Warehouse removals</option>
                      </select>
                    </label>
                    <StatusFilter
                      label="Filter requests by status"
                      value={requestStatus}
                      onChange={(value) => update({ rs: value })}
                    />
                  </div>
                  {filteredRequests.length ? (
                    <ol className="pw-request-list">
                      {filteredRequests.map((request) => (
                        <li key={request._id}>
                          <span className={'cw-request-type ' + request.type}>
                            <Icon name={request.type === 'open' ? 'plus' : 'exit'} size={19} />
                          </span>
                          <div className="pw-request-title">
                            <strong>
                              {request.type === 'open' ? 'Warehouse addition' : 'Warehouse removal'}{' '}
                              · {request.city || 'Location not recorded'}
                            </strong>
                            <span>
                              {request.companyName}
                              {request.type === 'open'
                                ? ' · ' + number(request.proposedSlots) + ' slots'
                                : ''}
                            </span>
                            <code>{request.reference}</code>
                          </div>
                          <div className="pw-request-status">
                            {badge(request.status)}
                            <small>{date(request.createdAt)}</small>
                          </div>
                          <button
                            className="cw-button cw-secondary"
                            aria-label={'Review request ' + request.reference}
                            onClick={() => open('request', request)}
                          >
                            {request.status === 'pending' ? 'Review request' : 'View details'} ↗
                          </button>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <Empty
                      filtered={Boolean(
                        requestSearch || requestStatus !== 'all' || requestType !== 'all'
                      )}
                      onClear={clearRequests}
                      title={
                        requests.length
                          ? 'No warehouse requests match this view'
                          : 'No warehouse requests yet'
                      }
                    >
                      {requests.length
                        ? 'Change the status, type or search to find another request.'
                        : 'Company warehouse additions and removals will appear here.'}
                    </Empty>
                  )}
                </section>
              ) : (
                <section aria-labelledby="pw-sites-title">
                  <div className="cw-section-heading">
                    <div>
                      <h2 id="pw-sites-title">Warehouse directory</h2>
                      <p>
                        {number(total.waiting)} units waiting across the live warehouse network.
                      </p>
                    </div>
                    <span role="status">
                      {filteredSites.length} of {sites.length} warehouses
                    </span>
                  </div>
                  <div className="cw-toolbar">
                    <Search
                      label="Search all warehouses"
                      value={siteSearch}
                      onChange={(value) => update({ sq: value })}
                      placeholder="Search warehouse, company, city or ID"
                    />
                    <label className="cw-select">
                      <span>Company</span>
                      <select
                        aria-label="Filter warehouses by company"
                        value={companyFilter}
                        onChange={(event) => update({ company: event.target.value })}
                      >
                        <option value="all">All companies</option>
                        {companies
                          .filter((entry) => entry.status === 'approved')
                          .map((entry) => (
                            <option key={entry._id} value={entry._id}>
                              {entry.name} · {entry.email}
                            </option>
                          ))}
                      </select>
                    </label>
                    <label className="cw-select">
                      <span>Capacity</span>
                      <select
                        aria-label="Filter all warehouses by capacity"
                        value={capacity}
                        onChange={(event) => update({ capacity: event.target.value })}
                      >
                        <option value="all">All warehouses</option>
                        <option value="busy">85% full or more</option>
                        <option value="waiting">Stock waiting</option>
                      </select>
                    </label>
                  </div>
                  <div className="pw-directory-tools">
                    <label>
                      Sort{' '}
                      <select
                        aria-label="Sort all warehouses"
                        value={sort}
                        onChange={(event) => update({ sort: event.target.value })}
                      >
                        <option value="name">Name A–Z</option>
                        <option value="capacity">Highest utilization</option>
                        <option value="waiting">Most waiting units</option>
                      </select>
                    </label>
                    {(siteSearch ||
                      companyFilter !== 'all' ||
                      capacity !== 'all' ||
                      sort !== 'name') && (
                      <button onClick={clearSites}>Clear warehouse filters</button>
                    )}
                  </div>
                  {filteredSites.length ? (
                    <div className="pw-sites">
                      {filteredSites.map((site) => (
                        <article
                          className="pw-site"
                          key={ownerId(site, companies) + ':' + site.id}
                          aria-label={site.name + ' ' + site.company}
                        >
                          <div className="pw-site-head">
                            <span className="cw-facility-icon">
                              <Icon size={21} />
                            </span>
                            <span className="cw-badge active">Live warehouse</span>
                          </div>
                          <p className="pw-site-company">{site.company}</p>
                          <h3>{site.name}</h3>
                          <p className="cw-location">{site.city}</p>
                          <FacilityCode value={site.id} className="cw-site-code" />
                          <div className="cw-utilization">
                            <div>
                              <span>Volume utilization</span>
                              <strong>
                                {number(site.stats.capacityUsed)}
                                <small>%</small>
                              </strong>
                            </div>
                            <div
                              className={
                                'cw-meter ' +
                                (count(site.stats.capacityUsed) >= 85 ? 'high' : 'low')
                              }
                              role="meter"
                              aria-label={'Volume utilization for ' + site.name}
                              aria-valuemin={0}
                              aria-valuemax={100}
                              aria-valuenow={Math.max(
                                0,
                                Math.min(100, count(site.stats.capacityUsed))
                              )}
                            >
                              <span
                                style={{
                                  width:
                                    Math.max(0, Math.min(100, count(site.stats.capacityUsed))) +
                                    '%',
                                }}
                              />
                            </div>
                            <p>
                              {number(site.stats.usedLitres)} / {number(site.stats.totalLitres)} L
                              used
                            </p>
                          </div>
                          <dl className="cw-site-stats">
                            <div>
                              <dt>Total slots</dt>
                              <dd>{number(site.stats.totalSlots)}</dd>
                            </div>
                            <div>
                              <dt>Empty slots</dt>
                              <dd>{number(site.stats.emptySlots)}</dd>
                            </div>
                            <div className={site.stats.pending ? 'cw-waiting' : ''}>
                              <dt>Waiting units</dt>
                              <dd>{number(site.stats.pending)}</dd>
                            </div>
                          </dl>
                          <div className="cw-facility-actions">
                            <Link
                              className="cw-button cw-primary"
                              to={'/warehouses/' + site.id}
                              state={{
                                workspaceReturn:
                                  location.pathname + location.search + location.hash,
                              }}
                            >
                              <Icon name="eye" />
                              Live Floor ↗
                            </Link>
                            <Link
                              className="cw-button cw-secondary"
                              to={'/warehouses/' + site.id + '/3d'}
                              state={{
                                workspaceReturn:
                                  location.pathname + location.search + location.hash,
                              }}
                            >
                              3D view
                            </Link>
                          </div>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <Empty
                      filtered={Boolean(
                        siteSearch ||
                        companyFilter !== 'all' ||
                        capacity !== 'all' ||
                        sort !== 'name'
                      )}
                      onClear={clearSites}
                      title={
                        sites.length ? 'No warehouses match this view' : 'No live warehouses yet'
                      }
                    >
                      {sites.length
                        ? 'Try another company, capacity filter or search.'
                        : 'Warehouses will appear here after a company and its setup are approved.'}
                    </Empty>
                  )}
                </section>
              )}
            </>
          )}
        </main>
        <footer className="cw-footer">
          <span>
            <strong>OptiVault</strong> · Platform administration
          </span>
          <span>Company approvals · warehouse review · site oversight</span>
        </footer>
        {review && (
          <Modal
            variant="cw-modal pw-modal"
            title={
              review.action === 'approve'
                ? 'Confirm approval'
                : review.action === 'reject'
                  ? 'Decline ' +
                    (review.kind === 'company' ? 'company application' : 'warehouse request')
                  : review.action === 'delete'
                    ? 'Delete ' + (review.kind === 'company' ? 'registration' : 'request')
                    : review.kind === 'company'
                      ? 'Company application'
                      : 'Warehouse request'
            }
            eyebrow="PLATFORM REVIEW"
            subtitle="Review the submitted details before saving a decision."
            onClose={close}
            footer={
              <>
                {review.action === 'review' ? (
                  <>
                    <button className="cw-button cw-secondary" onClick={close}>
                      Close details
                    </button>
                    {selected && canDecide && (
                      <>
                        <button className="cw-button pw-decline" onClick={() => action('reject')}>
                          Decline
                        </button>
                        <button className="cw-button cw-primary" onClick={() => action('approve')}>
                          Approve{' '}
                          {review.kind === 'company'
                            ? 'company'
                            : selected.type === 'open'
                              ? 'addition'
                              : 'removal'}
                        </button>
                      </>
                    )}
                  </>
                ) : (
                  <>
                    <button
                      className="cw-button cw-secondary"
                      disabled={busy}
                      onClick={() => action('review')}
                    >
                      Back to details
                    </button>
                    {selected && (review.action === 'delete' ? canDelete : canDecide) && (
                      <button
                        className={
                          'cw-button ' +
                          (review.action === 'delete' || review.action === 'reject'
                            ? 'pw-danger'
                            : 'cw-primary')
                        }
                        type="submit"
                        form={formId}
                        disabled={busy || (review.action === 'approve' && Boolean(removalBlocked))}
                      >
                        {busy
                          ? 'Saving…'
                          : review.action === 'approve'
                            ? 'Confirm approval'
                            : review.action === 'reject'
                              ? 'Confirm decline'
                              : 'Delete permanently'}
                      </button>
                    )}
                  </>
                )}
              </>
            }
          >
            {!selected ? (
              <Empty title="This record is no longer listed">
                Close this panel and review the updated queue.
              </Empty>
            ) : (
              <>
                <ReviewDetails kind={review.kind} record={selected} sites={sites} />
                <Message error={error} />
                {review.action !== 'review' ? (
                  <form className="pw-decision-form" id={formId} onSubmit={submit}>
                    {review.action === 'delete' ? (
                      <>
                        <div className="pw-impact caution">
                          <strong>
                            This permanently deletes the{' '}
                            {review.kind === 'company' ? 'registration' : 'request'}.
                          </strong>
                          <p>
                            {review.kind === 'company'
                              ? 'This inactive registration cannot be restored from this console.'
                              : 'This removes the request and its review history. It does not remove the warehouse.'}
                          </p>
                        </div>
                        <label>
                          <span>Type DELETE to confirm</span>
                          <input
                            aria-label="Type DELETE to confirm"
                            value={confirmation}
                            onChange={(event) => setConfirmation(event.target.value)}
                            required
                            pattern="DELETE"
                            autoComplete="off"
                          />
                        </label>
                      </>
                    ) : (
                      <>
                        <div
                          className={
                            'pw-impact ' +
                            (review.action === 'reject' || removalBlocked ? 'caution' : '')
                          }
                        >
                          <strong>
                            {review.action === 'reject'
                              ? 'Save a clear reason for this decision.'
                              : review.kind === 'company'
                                ? `Approval creates ${Math.min(10, count(selected.requestedWarehouses))} ${count(selected.requestedWarehouses) === 1 ? 'warehouse' : 'warehouses'} with 32 slots each.`
                                : selected.type === 'open'
                                  ? `Approval creates a ${number(selected.proposedSlots)}-slot warehouse for ${selected.companyName}.`
                                  : 'Approval removes this warehouse from the company directory.'}
                          </strong>
                          <p>
                            {review.action === 'reject'
                              ? 'The company can see this note in its application or request details.'
                              : review.kind === 'company'
                                ? 'Email verification remains a separate requirement when enabled. A notification email will be attempted after the decision is saved.'
                                : selected.type === 'delete'
                                  ? removalBlocked
                                    ? 'Removal is currently blocked: clear all inventory and waiting stock first.'
                                    : 'The server checks that inventory and waiting stock are empty before removal.'
                                  : 'The warehouse and its capacity are created only after the approval is saved.'}
                          </p>
                        </div>
                        <label>
                          <span>
                            {review.action === 'reject'
                              ? 'Reason for declining'
                              : 'Review note (optional)'}
                          </span>
                          <textarea
                            aria-label={
                              review.action === 'reject'
                                ? 'Reason for declining'
                                : 'Review note (optional)'
                            }
                            rows={3}
                            maxLength={1000}
                            required={review.action === 'reject'}
                            value={reason}
                            onChange={(event) => setReason(event.target.value)}
                          />
                        </label>
                      </>
                    )}
                  </form>
                ) : (
                  canDelete && (
                    <button className="pw-delete-link" onClick={() => action('delete')}>
                      Delete {review.kind === 'company' ? 'registration' : 'request'}…
                    </button>
                  )
                )}
                {review.action !== 'review' && review.action !== 'delete' && !canDecide && (
                  <p className="pw-impact caution">
                    This record has already been reviewed. Return to details to see its latest
                    status.
                  </p>
                )}
              </>
            )}
          </Modal>
        )}
      </div>
    </Theme>
  );
}
