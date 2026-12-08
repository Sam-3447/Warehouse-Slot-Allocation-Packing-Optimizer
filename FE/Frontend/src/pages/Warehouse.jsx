import { useEffect, useId, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { api, GRANT_PREFIX, stockAction } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useQuery } from '../lib/hooks';
import { slotsOf, stats, suggestions } from '../lib/warehouse';
import { Header, Loading, Message, Modal, Theme } from '../components/Common';
import SpatialView from '../components/SpatialView';
import WarehouseReports, { WarehouseOptimizer } from '../components/WarehouseInsights';
import { workspaceReturn } from '../lib/account';
import PageState from '../components/PageState';
import WarehouseFloor, { floorFilters, SlotDetails } from '../components/WarehouseFloor';
import StockOperations, {
  MovementResult,
  StockMovementForm,
  UnconfirmedStock,
} from '../components/StockOperations';
import { clearStockRetry, loadStockRetry, operationPayload, saveStockRetry } from '../lib/stock';
import OptiBot, { useOptiBot, OptiBotLauncher } from '../components/OptiBot';
export default function Warehouse({ fullscreen = false }) {
  const { user } = useAuth(),
    location = useLocation(),
    { warehouseId } = useParams();
  if (user.role === 'supervisor' && !sessionStorage.getItem(GRANT_PREFIX + warehouseId))
    return (
      <Navigate
        to="/warehouses"
        state={{ from: location.pathname + location.search + location.hash }}
        replace
      />
    );
  return <WarehouseInner key={warehouseId} warehouseId={warehouseId} fullscreen={fullscreen} />;
}
function WarehouseInner({ warehouseId, fullscreen }) {
  const transferFormId = useId();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const search = params.get('q') || '',
    rackId = params.get('rack') || 'all';
  const filter = floorFilters.some(([key]) => key === params.get('capacity'))
    ? params.get('capacity')
    : 'all';
  function updateFloor(values) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        for (const [key, value] of Object.entries(values)) {
          if (!value || value === 'all') next.delete(key);
          else next.set(key, value);
        }
        return next;
      },
      { replace: true, state: location.state }
    );
  }
  const { user, logout } = useAuth(),
    readonly = user.role !== 'supervisor';
  const returnTo = workspaceReturn(
    user.role,
    location.state?.workspaceReturn || location.state?.warehousePicker
  );
  const backLabel =
    user.role === 'platform-admin'
      ? '← Platform console'
      : readonly
        ? '← Company dashboard'
        : '⇄ Change warehouse';
  const q = useQuery(
    (signal) =>
      api('/api/warehouse/' + encodeURIComponent(warehouseId), { warehouseId, signal }).then(
        (data) => ({ ...data, updatedAt: Date.now() })
      ),
    [warehouseId]
  );
  const [pane, setPane] = useState('floor'),
    [selected, setSelected] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(null),
    [report, setReport] = useState(null);
  const [uncertain, setUncertain] = useState(() =>
    readonly ? null : loadStockRetry(warehouseId, user.email)
  );
  const mutating = useRef(false),
    unresolved = useRef(uncertain),
    inspectorContent = useRef(null);
  const locked = busy || Boolean(uncertain);
  useEffect(() => {
    if (!fullscreen) setPane('floor');
  }, [fullscreen]);
  useEffect(() => {
    if (selected && report?.inspectorSlot === selected) {
      const body = inspectorContent.current?.closest('.dialog-body');
      if (body?.scrollTo) body.scrollTo({ top: 0 });
      else if (body) body.scrollTop = 0;
    }
  }, [report?.operationId, selected]);
  const w = q.data?.warehouse,
    summary = stats(w),
    flags = w ? suggestions(w) : [],
    entry = slotsOf(w).find((e) => e.slot.id === selected);
  const bot = useOptiBot({
    user,
    warehouseId,
    pane,
    fullscreen,
    setPane,
    inspection: entry,
    locked,
  });
  async function run(action, body, retry = false) {
    if (readonly || mutating.current || (unresolved.current && !retry)) return false;
    let payload;
    try {
      payload = operationPayload(action, body);
    } catch (failure) {
      setError(failure);
      return false;
    }
    mutating.current = true;
    setBusy(true);
    setError(null);
    setReport(null);
    try {
      const record = unresolved.current || {
        action,
        body: payload,
        email: user.email,
        createdAt: Date.now(),
      };
      saveStockRetry(warehouseId, record);
      const result = await stockAction(action, warehouseId, payload);
      clearStockRetry(warehouseId);
      unresolved.current = null;
      setUncertain(null);
      const sourceSlot = payload.slotId || payload.fromSlotId;
      setReport({
        ...result,
        action,
        operationId: crypto.randomUUID(),
        inspectorSlot: selected === sourceSlot ? selected : null,
      });
      q.reload();
      return true;
    } catch (err) {
      if (!err.status || err.status === 408 || err.status >= 500) {
        const record = loadStockRetry(warehouseId, user.email);
        unresolved.current = record;
        setUncertain(record);
        if (!record) setError(err);
      } else {
        clearStockRetry(warehouseId);
        unresolved.current = null;
        setUncertain(null);
        setError(err);
      }
      return false;
    } finally {
      mutating.current = false;
      setBusy(false);
    }
  }
  const retryOperation = () => {
    const operation = unresolved.current;
    if (operation) return run(operation.action, operation.body, true);
  };
  async function reset() {
    const confirmId = prompt(
      'This clears all stock and waiting units. Type ' + warehouseId + ' to confirm.'
    );
    if (confirmId === warehouseId) await run('reset', { confirm: confirmId });
  }
  const inspect = (id) => {
    setError(null);
    setSelected(id);
  };
  if (!q.loading && !w)
    return (
      <PageState
        title="Warehouse unavailable"
        description="Return to your workspace to choose a warehouse, or retry the connection."
        error={q.error || 'The server did not return a warehouse record.'}
      >
        {q.error?.status === 403 && !readonly ? (
          <Link
            to="/warehouses"
            state={{ from: location.pathname + location.search + location.hash, renewAccess: true }}
            onClick={() => sessionStorage.removeItem(GRANT_PREFIX + warehouseId)}
          >
            Unlock this warehouse again
          </Link>
        ) : (
          <button onClick={q.reload}>Retry warehouse</button>
        )}
        <Link to={returnTo}>{backLabel}</Link>
        <button onClick={() => logout({ redirect: true })}>Sign out</button>
      </PageState>
    );
  return (
    <Theme
      name={fullscreen ? 'spatial' : 'floor'}
      title={fullscreen ? '3D spatial view' : 'Warehouse floor'}
    >
      <div
        className={
          fullscreen ? 'warehouse-studio' : 'warehouse-workspace' + (!readonly ? ' ob-enabled' : '')
        }
      >
        {!fullscreen && (
          <Header title="OptiVault" subtitle={w ? w.name + ' · ' + w.sector : 'Warehouse'}>
            <span className="live wf-snapshot-status">
              {q.error ? 'Update delayed' : 'Snapshot · 15s'}
            </span>
            <Link className="btn ghost tiny" to={returnTo}>
              {backLabel}
            </Link>
            <Link
              className="btn ghost tiny"
              to={'/warehouses/' + warehouseId + '/3d' + location.search + location.hash}
              state={location.state}
            >
              3D full window ↗
            </Link>
            {!readonly && (
              <button className="btn ghost tiny" disabled={locked} onClick={reset}>
                Reset
              </button>
            )}
          </Header>
        )}
        {!fullscreen && (
          <nav className="mainnav">
            <div className="nav-inner">
              {[
                ['floor', '▦ FLOOR'],
                ['threed', '🧊 3D VIEW'],
                ...(!readonly
                  ? [
                      ['stock', '⇅ STOCK IN / OUT'],
                      ['optimizer', '◈ OPTIMIZER'],
                    ]
                  : []),
                ['reports', '▤ REPORTS'],
              ].map(([key, label]) => (
                <button
                  key={key}
                  className={'navlink ' + (pane === key ? 'on' : '')}
                  aria-pressed={pane === key}
                  onClick={() => setPane(key)}
                >
                  {label}
                  {((key === 'floor' && summary.pending > 0) ||
                    (key === 'optimizer' && flags.length > 0)) && (
                    <span className="nav-badge">
                      {key === 'floor' ? summary.pending : flags.length}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </nav>
        )}
        <main className={fullscreen ? 'react-full-main' : ''}>
          {readonly && !fullscreen && pane !== 'floor' && (
            <p className="app-message">
              Read-only warehouse oversight. Stock changes are restricted to supervisors.
            </p>
          )}
          {!fullscreen && pane !== 'threed' && <Message error={q.error} onRetry={q.reload} />}
          {q.error?.status === 403 && user.role === 'supervisor' && (
            <Link
              to="/warehouses"
              state={{
                from: location.pathname + location.search + location.hash,
                renewAccess: true,
              }}
              onClick={() => sessionStorage.removeItem(GRANT_PREFIX + warehouseId)}
            >
              Unlock this warehouse again
            </Link>
          )}
          {!entry && (
            <UnconfirmedStock
              operation={uncertain}
              busy={busy}
              onRetry={retryOperation}
              onRefresh={q.reload}
            />
          )}
          <Message error={!entry ? error : null} />
          {report && !fullscreen && !['stock', 'threed'].includes(pane) && !entry && (
            <Message>{report.message}</Message>
          )}
          {q.loading ? (
            <Loading />
          ) : w ? (
            <>
              {fullscreen || pane === 'threed' ? (
                <>
                  {!fullscreen && (
                    <div className="pane-head">
                      <div>
                        <h1>3D Spatial View</h1>
                        <p className="sub">
                          Explore a schematic rack layout and current slot occupancy. Select a rack
                          for a closer view or inspect a slot to review its stock.
                        </p>
                      </div>
                      <Link
                        className="btn"
                        to={'/warehouses/' + warehouseId + '/3d' + location.search + location.hash}
                        state={location.state}
                      >
                        🧊 Full Window 3D ↗
                      </Link>
                    </div>
                  )}
                  <SpatialView
                    warehouse={w}
                    onInspect={inspect}
                    fullscreen={fullscreen}
                    onRefresh={q.reload}
                    updatedAt={q.data.updatedAt}
                    stale={Boolean(q.error)}
                    paused={Boolean(entry) || bot.open}
                    readonly={readonly}
                    notice={!entry ? report?.message : ''}
                    touring={Boolean(bot.active)}
                  />
                </>
              ) : pane === 'floor' ? (
                <WarehouseFloor
                  warehouse={w}
                  search={search}
                  onSearch={(value) => updateFloor({ q: value })}
                  onClear={() => updateFloor({ q: '', capacity: '', rack: '' })}
                  filter={filter}
                  onFilter={(value) => updateFloor({ capacity: value })}
                  rackId={rackId}
                  onRack={(value) => updateFloor({ rack: value })}
                  onInspect={inspect}
                  onRefresh={q.reload}
                  updatedAt={q.data.updatedAt}
                  stale={Boolean(q.error)}
                  readonly={readonly}
                />
              ) : pane === 'stock' && !readonly ? (
                <StockOperations
                  tourMode={bot.step?.mode}
                  warehouse={w}
                  busy={locked}
                  run={run}
                  report={report}
                  onInspect={inspect}
                  onRefresh={q.reload}
                />
              ) : pane === 'optimizer' && !readonly ? (
                <WarehouseOptimizer
                  flags={flags}
                  warehouse={w}
                  onInspect={inspect}
                  onStock={() => setPane('stock')}
                  onRefresh={q.reload}
                  updatedAt={q.data.updatedAt}
                  stale={Boolean(q.error)}
                />
              ) : (
                <WarehouseReports
                  tourView={bot.step?.reportView}
                  warehouse={w}
                  onInspect={inspect}
                  onRefresh={q.reload}
                  updatedAt={q.data.updatedAt}
                  stale={Boolean(q.error)}
                />
              )}
            </>
          ) : null}
          {entry && (
            <Modal
              variant="inspector-panel wf-inspector"
              headingActions={!readonly && <OptiBotLauncher bot={bot} inspector />}
              title={'Slot ' + entry.slot.id}
              subtitle={
                entry.rack.name +
                ' · ' +
                entry.rack.zone +
                ' · Bay ' +
                entry.slot.bay +
                ' · Level ' +
                entry.slot.level
              }
              onClose={() => !busy && setSelected(null)}
              footer={
                <>
                  <button
                    className="btn wf-close-slot"
                    type="button"
                    disabled={busy}
                    onClick={() => setSelected(null)}
                  >
                    Close
                  </button>
                  {!readonly && entry.slot.units.length > 0 && (
                    <>
                      <button
                        className="btn dark"
                        type="submit"
                        form={transferFormId}
                        name="action"
                        data-ob-tour="slot-transfer"
                        value="transfer"
                        disabled={locked}
                      >
                        Relocate stock
                      </button>
                      <button
                        className="btn"
                        type="submit"
                        form={transferFormId}
                        name="action"
                        data-ob-tour="slot-pick"
                        value="pick"
                        disabled={locked}
                      >
                        Quick pick SKU
                      </button>
                    </>
                  )}
                </>
              }
            >
              <div ref={inspectorContent}>
                {report?.inspectorSlot === entry.slot.id && (
                  <MovementResult report={report} warehouse={w} onInspect={inspect} />
                )}
                <SlotDetails entry={entry} readonly={readonly} />
                <UnconfirmedStock
                  operation={uncertain}
                  busy={busy}
                  onRetry={retryOperation}
                  onRefresh={q.reload}
                />
                <Message error={error} />
                {!readonly && entry.slot.units.length > 0 && (
                  <StockMovementForm
                    warehouse={w}
                    source={entry.slot}
                    formId={transferFormId}
                    run={run}
                    busy={locked}
                    resetToken={
                      report && ['remove', 'transfer'].includes(report.action)
                        ? report.operationId
                        : null
                    }
                  />
                )}
              </div>
            </Modal>
          )}
          {w && <OptiBot bot={bot} inspection={entry} pane={pane} />}
        </main>
      </div>
    </Theme>
  );
}
