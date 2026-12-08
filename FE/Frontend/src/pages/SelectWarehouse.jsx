import { useId, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { api, GRANT_PREFIX } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useQuery } from '../lib/hooks';
import { Loading, Message, Modal, Theme } from '../components/Common';
import Icon from '../components/Icon';
import FacilityCode from '../components/FacilityCode';
import { ManagementHeader, WorkspaceBreadcrumb } from '../components/WorkspaceNavigation';
import { returnDestination } from '../lib/account';
import '../styles/company.css';
import '../styles/warehouse-select.css';

const count = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);
const number = (value) => count(value).toLocaleString('en', { maximumFractionDigits: 1 });
const filters = [
  ['all', 'All warehouses'],
  ['busy', '65% full or more'],
  ['roomy', 'Under 40% full'],
  ['waiting', 'Stock waiting'],
];
function requestedWarehouse(candidate) {
  const safe = returnDestination('supervisor', candidate);
  const url = new URL(safe, window.location.origin);
  const match = url.pathname.match(/^\/warehouses\/([A-Za-z0-9_-]+)(\/3d)?\/?$/);
  return match
    ? { id: match[1], view: match[2] ? '3d' : 'floor', search: url.search, hash: url.hash }
    : null;
}
function Empty({ title, children, action, onAction }) {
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

export default function SelectWarehouse() {
  const { user } = useAuth();
  const navigate = useNavigate(),
    location = useLocation(),
    [params, setParams] = useSearchParams();
  const formId = useId(),
    working = useRef(false);
  const [chosenId, setChosenId] = useState(null),
    [busy, setBusy] = useState(false),
    [stage, setStage] = useState('passcode');
  const [error, setError] = useState(null),
    [notice, setNotice] = useState(''),
    [passcode, setPasscode] = useState(''),
    [showCode, setShowCode] = useState(false);
  const intended = requestedWarehouse(location.state?.from);
  const search = params.get('q') || '';
  const filter = filters.some(([key]) => key === params.get('capacity'))
    ? params.get('capacity')
    : 'all';
  const sort = ['capacity', 'available'].includes(params.get('sort')) ? params.get('sort') : 'name';
  const query = useQuery(
    async (signal) => {
      const data = await api('/api/warehouse/company/' + encodeURIComponent(user.company), {
        signal,
      });
      if (!Array.isArray(data.warehouses))
        throw new Error('The warehouse list could not be read. Please retry.');
      return { warehouses: data.warehouses, updatedAt: Date.now() };
    },
    [user.company]
  );
  const sites = query.data?.warehouses || [];
  const chosen = sites.find((site) => site.id === chosenId);
  const requested =
    intended && sites.find((site) => site.id.toUpperCase() === intended.id.toUpperCase());
  const total = sites.reduce(
    (sum, site) => ({
      slots: sum.slots + count(site.stats.totalSlots),
      empty: sum.empty + count(site.stats.emptySlots),
      used: sum.used + count(site.stats.usedLitres),
      capacity: sum.capacity + count(site.stats.totalLitres),
      waiting: sum.waiting + count(site.stats.pending),
    }),
    { slots: 0, empty: 0, used: 0, capacity: 0, waiting: 0 }
  );
  const shown = sites
    .filter(
      (site) =>
        [site.name, site.city, site.id]
          .join(' ')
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
  function update(values) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        for (const [key, value] of Object.entries(values)) {
          if (!value || value === 'all' || (key === 'sort' && value === 'name')) next.delete(key);
          else next.set(key, value);
        }
        return next;
      },
      { replace: true, state: location.state }
    );
  }
  function clearFilters() {
    update({ q: '', capacity: '', sort: '' });
  }
  function openingView(site) {
    return intended?.id.toUpperCase() === site.id.toUpperCase() ? intended.view : 'floor';
  }
  function enter(site) {
    const base = '/warehouses/' + encodeURIComponent(site.id);
    const suffix =
      intended?.id.toUpperCase() === site.id.toUpperCase() ? intended.search + intended.hash : '';
    navigate(base + (openingView(site) === '3d' ? '/3d' : '') + suffix, {
      replace: Boolean(location.state?.from),
      state: { workspaceReturn: location.pathname + location.search + location.hash },
    });
  }
  function close() {
    if (!working.current) {
      setChosenId(null);
      setPasscode('');
      setError(null);
      setNotice('');
      setShowCode(false);
    }
  }
  async function verifySaved(site) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setStage('checking');
    setError(null);
    setNotice('');
    try {
      const data = await api('/api/warehouse/' + encodeURIComponent(site.id), {
        warehouseId: site.id,
      });
      if (!data.warehouse) throw new Error('Warehouse access could not be confirmed. Try again.');
      enter(site);
    } catch (failure) {
      if (failure.status === 403) {
        sessionStorage.removeItem(GRANT_PREFIX + site.id);
        setStage('passcode');
        setNotice('Saved access could not be reused. Enter this warehouse’s passcode to continue.');
        setError(failure);
        query.reload();
      } else {
        setStage('saved-error');
        setError(failure);
      }
    } finally {
      working.current = false;
      setBusy(false);
    }
  }
  function choose(site) {
    if (working.current) return;
    setChosenId(site.id);
    setError(null);
    setNotice('');
    setPasscode('');
    setShowCode(false);
    setStage('passcode');
    if (sessionStorage.getItem(GRANT_PREFIX + site.id)) verifySaved(site);
  }
  async function unlock(event) {
    event.preventDefault();
    if (working.current || !chosen) return;
    if (!passcode.trim()) {
      setError(new Error('Enter the warehouse passcode.'));
      return;
    }
    working.current = true;
    setBusy(true);
    setError(null);
    try {
      const data = await api('/api/warehouse/unlock', {
        method: 'POST',
        body: { warehouseId: chosen.id, passcode: passcode.trim() },
      });
      if (typeof data.accessToken !== 'string' || !data.accessToken)
        throw new Error('The server did not return warehouse access. Please try again.');
      sessionStorage.setItem(GRANT_PREFIX + chosen.id, data.accessToken);
      setPasscode('');
      enter(chosen);
    } catch (failure) {
      setError(failure);
    } finally {
      working.current = false;
      setBusy(false);
    }
  }
  return (
    <Theme name="floor" title="Choose warehouse">
      <div className="company-workspace warehouse-selection">
        <ManagementHeader context="Supervisor workspace" />
        <main className="cw-main">
          <WorkspaceBreadcrumb>Warehouse selection</WorkspaceBreadcrumb>
          <div className="cw-titlebar">
            <div>
              <p className="cw-eyebrow">YOUR NEXT SHIFT STARTS HERE</p>
              <h1>Choose your warehouse</h1>
              <p className="ws-context">
                Warehouses for <strong>{user.company}</strong>. Select a facility and unlock your
                workspace.
              </p>
            </div>
          </div>
          <Message error={query.error} onRetry={query.reload} />
          {query.error && query.data && (
            <p className="cw-stale">
              Showing the last successful update. Refresh to check your latest warehouse list.
            </p>
          )}
          {query.loading ? (
            <Loading>Loading your warehouses…</Loading>
          ) : !query.data ? (
            <Empty title="Your warehouses could not be loaded">
              Use Retry above to reconnect and load your company’s warehouses.
            </Empty>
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
                  <button onClick={query.reload}>Refresh ↻</button>
                </div>
              </div>
              {intended && (
                <div className="ws-return-note" role="status">
                  <Icon name="document" size={19} />
                  <div>
                    <strong>
                      {requested
                        ? location.state?.renewAccess
                          ? 'Unlock your warehouse again'
                          : 'Continue to your requested warehouse'
                        : 'The requested warehouse is not available in this account'}
                    </strong>
                    <p>
                      {requested
                        ? `${requested.name} · ${intended.view === '3d' ? '3D view' : 'Floor plan'}. Your requested destination will be kept after unlocking.`
                        : 'Choose one of your company’s warehouses below.'}
                    </p>
                  </div>
                  {requested && (
                    <button
                      className="cw-button cw-secondary"
                      disabled={busy}
                      onClick={() => choose(requested)}
                    >
                      Continue ↗
                    </button>
                  )}
                </div>
              )}
              <section className="cw-metrics" aria-label="Warehouse selection summary">
                {[
                  [
                    'Warehouses',
                    number(sites.length),
                    `${number(total.slots)} total storage positions`,
                  ],
                  [
                    'Volume utilization',
                    total.capacity ? Math.round((total.used / total.capacity) * 100) + '%' : '—',
                    total.capacity
                      ? `${number(total.used)} / ${number(total.capacity)} L used`
                      : 'Available after warehouse setup',
                  ],
                  ['Empty slots', number(total.empty), 'Across your company’s warehouses'],
                  ['Waiting units', number(total.waiting), 'Stock waiting for suitable space'],
                ].map(([label, value, detail], index) => (
                  <div
                    className={'cw-metric ' + (index === 1 ? 'cw-metric-volume' : '')}
                    key={label}
                  >
                    <span>{label}</span>
                    <strong>{value}</strong>
                    <small>{detail}</small>
                  </div>
                ))}
              </section>
              <section className="ws-directory" aria-labelledby="ws-directory-title">
                <div className="cw-section-heading">
                  <div>
                    <h2 id="ws-directory-title">Find your warehouse</h2>
                    <p>Review its capacity, then open the workspace you need.</p>
                  </div>
                </div>
                <div className="cw-toolbar">
                  <label className="cw-search">
                    <Icon name="search" size={17} />
                    <input
                      aria-label="Search warehouses"
                      placeholder="Search name, city or warehouse ID"
                      value={search}
                      onChange={(event) => update({ q: event.target.value })}
                    />
                    {search && (
                      <button aria-label="Clear warehouse search" onClick={() => update({ q: '' })}>
                        ×
                      </button>
                    )}
                  </label>
                  <label className="cw-select">
                    <span>Capacity</span>
                    <select
                      aria-label="Filter warehouses by capacity"
                      value={filter}
                      onChange={(event) => update({ capacity: event.target.value })}
                    >
                      {filters.map(([key, label]) => (
                        <option key={key} value={key}>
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
                      onChange={(event) => update({ sort: event.target.value })}
                    >
                      <option value="name">Name A–Z</option>
                      <option value="capacity">Highest utilization</option>
                      <option value="available">Most empty slots</option>
                    </select>
                  </label>
                </div>
                <div className="cw-filter-summary">
                  <span role="status">
                    {shown.length} of {sites.length}{' '}
                    {sites.length === 1 ? 'warehouse' : 'warehouses'}
                  </span>
                  {shown.length > 0 && (search || filter !== 'all' || sort !== 'name') && (
                    <button onClick={clearFilters}>Clear filters</button>
                  )}
                </div>
                {shown.length ? (
                  <div className="cw-facilities">
                    {shown.map((site) => {
                      const saved = Boolean(sessionStorage.getItem(GRANT_PREFIX + site.id));
                      return (
                        <article
                          className={
                            'cw-facility ' + (requested?.id === site.id ? 'ws-requested' : '')
                          }
                          key={site.id}
                          aria-label={site.name}
                        >
                          <div className="cw-facility-head">
                            <span className="cw-facility-icon">
                              <Icon size={22} />
                            </span>
                            <span className={'cw-badge ' + (saved ? 'active' : 'ws-locked')}>
                              {saved ? 'Access saved' : 'Passcode required'}
                            </span>
                          </div>
                          <h3>{site.name}</h3>
                          <p className="cw-location">{site.city || 'Location not recorded'}</p>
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
                                (count(site.stats.capacityUsed) >= 85
                                  ? 'high'
                                  : count(site.stats.capacityUsed) >= 65
                                    ? 'mid'
                                    : 'low')
                              }
                              role="meter"
                              aria-label={'Volume utilization for ' + site.name}
                              aria-valuemin={0}
                              aria-valuemax={100}
                              aria-valuenow={Math.max(
                                0,
                                Math.min(100, count(site.stats.capacityUsed))
                              )}
                              aria-valuetext={number(site.stats.capacityUsed) + '% full'}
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
                          <p className="ws-card-help">
                            {saved
                              ? 'Saved access is checked when you open the warehouse.'
                              : 'Use the passcode provided by your company administrator.'}
                          </p>
                          <button
                            className="cw-button cw-primary ws-open"
                            aria-label={'Open ' + site.city + ' ' + site.name}
                            disabled={busy}
                            onClick={() => choose(site)}
                          >
                            <Icon name="eye" />
                            {saved ? 'Open warehouse' : 'Unlock warehouse'}
                            <span aria-hidden="true">↗</span>
                          </button>
                        </article>
                      );
                    })}
                  </div>
                ) : sites.length ? (
                  <Empty
                    title="No matching warehouses"
                    action="Clear filters"
                    onAction={clearFilters}
                  >
                    Try another name, city, warehouse ID or capacity filter.
                  </Empty>
                ) : (
                  <Empty
                    title="No warehouses available yet"
                    action="Refresh warehouse list"
                    onAction={query.reload}
                  >
                    Your company administrator can request warehouse setup. Approved warehouses will
                    appear here.
                  </Empty>
                )}
              </section>
            </>
          )}
        </main>
        <footer className="cw-footer">
          <span>
            <strong>OptiVault</strong> · Supervisor workspace
          </span>
          <span>Company warehouses · operations access</span>
        </footer>
        {chosenId && (
          <Modal
            variant="cw-modal ws-pass-modal"
            title={chosen ? 'Unlock ' + chosen.name : 'Warehouse unavailable'}
            eyebrow="WAREHOUSE ACCESS"
            subtitle={
              chosen
                ? chosen.city +
                  ' · ' +
                  (openingView(chosen) === '3d' ? 'Open 3D view' : 'Open floor plan')
                : 'This warehouse is no longer in your company’s list.'
            }
            onClose={close}
            footer={
              <>
                <button
                  className="cw-button cw-secondary"
                  type="button"
                  onClick={close}
                  disabled={busy}
                >
                  {chosen ? 'Cancel' : 'Close'}
                </button>
                {chosen &&
                  (stage === 'saved-error' ? (
                    <button
                      className="cw-button cw-primary"
                      type="button"
                      onClick={() => verifySaved(chosen)}
                      disabled={busy}
                    >
                      Retry access check
                    </button>
                  ) : (
                    <button
                      className="cw-button cw-primary"
                      type="submit"
                      form={formId}
                      disabled={busy}
                    >
                      {busy
                        ? stage === 'checking'
                          ? 'Checking access…'
                          : 'Unlocking…'
                        : 'Unlock warehouse'}
                    </button>
                  ))}
              </>
            }
          >
            {!chosen ? (
              <p className="ws-pass-intro">
                Close this dialog and refresh the warehouse list to continue.
              </p>
            ) : (
              <>
                <div className="cw-selected-site">
                  <Icon size={22} />
                  <div>
                    <strong>{chosen.name}</strong>
                    <FacilityCode value={chosen.id} />
                  </div>
                </div>
                {stage === 'checking' ? (
                  <p className="ws-checking" role="status">
                    Checking your saved warehouse access…
                  </p>
                ) : (
                  <>
                    <Message error={error} />
                    {stage === 'saved-error' ? (
                      <div className="ws-access-retry">
                        <p>
                          Your saved access has been kept. Retry the check when the connection is
                          available.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setStage('passcode');
                            setError(null);
                          }}
                        >
                          Enter passcode instead
                        </button>
                      </div>
                    ) : (
                      <>
                        <p className="ws-pass-intro">
                          Enter this warehouse’s passcode. Your company administrator can find it in
                          the company dashboard.
                        </p>
                        {notice && (
                          <p className="ws-unlock-notice" role="status">
                            {notice}
                          </p>
                        )}
                        <form id={formId} onSubmit={unlock} className="ws-pass-form">
                          <label htmlFor={formId + '-passcode'}>Warehouse passcode</label>
                          <div className="ws-code-input">
                            <input
                              id={formId + '-passcode'}
                              aria-label="Warehouse passcode"
                              name="passcode"
                              type={showCode ? 'text' : 'password'}
                              inputMode="numeric"
                              autoComplete="off"
                              maxLength={12}
                              required
                              autoFocus
                              value={passcode}
                              onChange={(event) => setPasscode(event.target.value)}
                              disabled={busy}
                            />
                            <button
                              type="button"
                              aria-label={showCode ? 'Hide passcode' : 'Show passcode'}
                              aria-pressed={showCode}
                              disabled={busy}
                              onClick={() => setShowCode((value) => !value)}
                            >
                              <Icon name="eye" size={17} />
                            </button>
                          </div>
                          <p className="ws-field-help">
                            Warehouse access lasts up to 4 hours. Sign out to end access on this
                            device.
                          </p>
                        </form>
                      </>
                    )}
                  </>
                )}
              </>
            )}
          </Modal>
        )}
      </div>
    </Theme>
  );
}
