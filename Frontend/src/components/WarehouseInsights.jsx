import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useQuery } from '../lib/hooks';
import { downloadCSV, slotsOf } from '../lib/warehouse';
import {
  capacityRows,
  capacityReportCSV,
  filterInventory,
  filterMovements,
  inventoryRows,
  movementRows,
  movementsCSV,
  movementTypes,
  reportNumber as n,
  reportPercent,
  stockReportCSV,
} from '../lib/reports';
import { Loading, Message } from './Common';
import '../styles/warehouse-insights.css';

function Snapshot({ updatedAt, stale, onRefresh }) {
  return (
    <div className="wi-snapshot">
      <span>
        {stale ? 'Update delayed · last snapshot ' : 'Snapshot '}
        {new Date(updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
      </span>
      <button className="btn" onClick={onRefresh}>
        Refresh snapshot ↻
      </button>
    </div>
  );
}
function Empty({ title, children, onClear, tourTarget }) {
  return (
    <div className="wi-empty" data-ob-tour={tourTarget}>
      <h3>{title}</h3>
      <p>{children}</p>
      {onClear && (
        <button className="btn" onClick={onClear}>
          Clear filters
        </button>
      )}
    </div>
  );
}
export function WarehouseOptimizer({ flags, warehouse, onInspect, onStock, ...snapshot }) {
  const [category, setCategory] = useState('all');
  const visible = flags.filter((flag) => category === 'all' || flag.type === category);
  return (
    <section className="warehouse-insights" aria-label="Warehouse optimizer">
      <div className="wi-heading">
        <div>
          <p className="wi-eyebrow">REVIEW & IMPROVE</p>
          <h1>Warehouse optimizer</h1>
          <p>Practical checks for capacity, handling and pick proximity.</p>
        </div>
        <Snapshot {...snapshot} />
      </div>
      <div className="wi-callout">
        <strong>{flags.length} findings to review</strong>
        <p>
          These rules review the current snapshot. Inspect the evidence before making a stock
          change. Dock rank indicates proximity; it is not a measured distance or travel time.
        </p>
      </div>
      <div className="wi-toolbar" data-ob-tour="optimizer-filter">
        <label>
          Finding type
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="all">All findings ({flags.length})</option>
            {[
              'Rack pressure',
              'Volume pressure',
              'Weight pressure',
              'Fragility',
              'Pick proximity',
              'Waiting stock',
            ].map((type) => (
              <option key={type} value={type}>
                {type} ({flags.filter((flag) => flag.type === type).length})
              </option>
            ))}
          </select>
        </label>
        <p>
          Showing {visible.length} of {flags.length} findings
        </p>
      </div>
      {!flags.length ? (
        <Empty
          tourTarget="optimizer-empty"
          title={
            slotsOf(warehouse).length
              ? 'No findings in this snapshot'
              : 'No storage slots configured'
          }
        >
          {slotsOf(warehouse).length
            ? 'The current stock passes these capacity, handling and proximity checks.'
            : 'A warehouse layout is needed before stock checks can run.'}
        </Empty>
      ) : !visible.length ? (
        <Empty
          tourTarget="optimizer-empty"
          title="No findings of this type"
          onClear={() => setCategory('all')}
        >
          Choose another finding type to review the remaining checks.
        </Empty>
      ) : (
        <div className="wi-findings">
          {visible.map((flag) => (
            <article
              data-ob-tour="optimizer-finding"
              className={'wi-finding ' + flag.severity}
              key={flag.id}
              aria-label={flag.text}
            >
              <div>
                <span className="wi-badge">
                  {flag.severity === 'watch' ? 'Review' : 'Opportunity'}
                </span>
                <span className="wi-kind">{flag.type}</span>
              </div>
              <h2>{flag.text}</h2>
              <p>{flag.evidence}</p>
              <p className="wi-action">{flag.action}</p>
              <div className="wi-links">
                {flag.slotIds.map((id) => (
                  <button className="btn" key={id} onClick={() => onInspect(id)}>
                    Inspect {id}
                  </button>
                ))}
                {flag.id === 'waiting' && (
                  <button className="btn dark" onClick={onStock}>
                    Review waiting stock →
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
function Export({ label, count, onClick, tourTarget }) {
  const [error, setError] = useState(null);
  return (
    <div className="wi-export" data-ob-tour={tourTarget}>
      <button
        className="btn"
        disabled={!count}
        onClick={() => {
          try {
            onClick();
            setError(null);
          } catch {
            setError(new Error('The CSV could not be downloaded. Please try again.'));
          }
        }}
      >
        {label} ↓
      </button>
      <Message error={error} />
    </div>
  );
}
export default function WarehouseReports({ warehouse, onInspect, tourView, ...snapshot }) {
  const [view, setView] = useState('inventory'),
    [search, setSearch] = useState(''),
    [status, setStatus] = useState('all'),
    [rack, setRack] = useState('all'),
    [byZone, setByZone] = useState(false),
    [limit, setLimit] = useState(10);
  useEffect(() => {
    if (tourView) setView(tourView);
  }, [tourView]);
  const all = inventoryRows(warehouse),
    rows = filterInventory(all, { search, status, rack });
  const stored = all.filter((row) => row.status === 'Stored'),
    waiting = all.filter((row) => row.status === 'Waiting');
  const sum = (items, key) => items.reduce((total, row) => total + row[key], 0);
  const capacities = capacityRows(warehouse, byZone),
    total = capacityRows(warehouse, true);
  const clear = () => {
    setSearch('');
    setStatus('all');
    setRack('all');
    setLimit(10);
  };
  const exportFile = (content, suffix) =>
    downloadCSV(content, `OptiVault_${warehouse.id}_${suffix}.csv`);
  return (
    <section className="warehouse-insights" aria-label="Warehouse reports">
      <div className="wi-heading">
        <div>
          <p className="wi-eyebrow">STOCK & ACTIVITY</p>
          <h1>Warehouse reports</h1>
          <p>Understand current stock, capacity and saved warehouse movements.</p>
        </div>
        <Snapshot {...snapshot} />
      </div>
      <div className="wi-metrics" aria-label="Whole warehouse report totals">
        <div>
          <span>Stored units</span>
          <strong>{n(sum(stored, 'units'))}</strong>
          <small>
            {new Set(stored.map((row) => row.sku)).size} distinct SKUs · excludes waiting
          </small>
        </div>
        <div>
          <span>Volume used</span>
          <strong>{reportPercent(sum(total, 'volume'), sum(total, 'maxVolume'))}</strong>
          <small>
            {n(sum(total, 'volume'))} / {n(sum(total, 'maxVolume'))} L
          </small>
        </div>
        <div>
          <span>Weight loaded</span>
          <strong>{n(sum(stored, 'weight'))} kg</strong>
          <small>Stored stock only</small>
        </div>
        <div>
          <span>Waiting units</span>
          <strong>{n(sum(waiting, 'units'))}</strong>
          <small>
            {n(sum(waiting, 'volume'))} L · {n(sum(waiting, 'weight'))} kg awaiting placement
          </small>
        </div>
      </div>
      <div className="wi-tabs" data-ob-tour="reports-tabs" role="group" aria-label="Report view">
        {[
          ['inventory', 'Inventory'],
          ['capacity', 'Capacity'],
          ['history', 'Movement history'],
        ].map(([key, label]) => (
          <button key={key} aria-pressed={view === key} onClick={() => setView(key)}>
            {label}
          </button>
        ))}
      </div>
      {view === 'inventory' ? (
        <div className="wi-panel">
          <div className="wi-section-title">
            <div>
              <h2>Inventory by location</h2>
              <p>
                Each row groups a SKU and description at one location. Totals above always include
                the whole warehouse.
              </p>
            </div>
            <Export
              tourTarget="inventory-export"
              label="Export filtered inventory"
              count={rows.length}
              onClick={() => exportFile(stockReportCSV(warehouse, rows), 'Inventory_filtered')}
            />
          </div>
          <div className="wi-toolbar wi-inventory-filters" data-ob-tour="inventory-filters">
            <label>
              Search inventory
              <input
                value={search}
                placeholder="SKU, product, slot or zone"
                onChange={(e) => {
                  setSearch(e.target.value);
                  setLimit(10);
                }}
              />
            </label>
            <label>
              Stock status
              <select
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setLimit(10);
                }}
              >
                <option value="all">Stored + waiting</option>
                <option value="Stored">Stored</option>
                <option value="Waiting">Waiting</option>
              </select>
            </label>
            <label>
              Inventory rack
              <select
                value={rack}
                onChange={(e) => {
                  setRack(e.target.value);
                  setLimit(10);
                }}
              >
                <option value="all">All racks + waiting</option>
                {warehouse.racks.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
            <button className="btn" onClick={clear}>
              Clear filters
            </button>
          </div>
          <p className="wi-count" role="status">
            {rows.length} matching rows · {n(sum(rows, 'units'))} units · {n(sum(rows, 'volume'))} L
            · {n(sum(rows, 'weight'))} kg. CSV includes all matching rows.
          </p>
          {rows.length ? (
            <>
              <div
                className="wi-table-scroll"
                role="region"
                aria-label="Inventory results"
                tabIndex={0}
              >
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Product</th>
                      <th scope="col">Status / location</th>
                      <th scope="col">Units</th>
                      <th scope="col">Total volume</th>
                      <th scope="col">Total weight</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.slice(0, limit).map((row) => (
                      <tr key={row.key}>
                        <td>
                          <strong>{row.sku}</strong>
                          <small>{row.name}</small>
                        </td>
                        <td>
                          <span className="wi-badge">{row.status}</span>
                          {row.slotId ? (
                            <>
                              <button
                                className="wi-text-button"
                                onClick={() => onInspect(row.slotId)}
                                aria-label={'Inspect inventory slot ' + row.slotId}
                              >
                                {row.slotId}
                              </button>
                              <small>
                                {row.rackName} · {row.zone}
                              </small>
                            </>
                          ) : (
                            <small>Waiting queue · no slot assigned</small>
                          )}
                        </td>
                        <td>{n(row.units)}</td>
                        <td>{n(row.volume)} L</td>
                        <td>{n(row.weight)} kg</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {rows.length > limit && (
                <button className="btn wi-more" onClick={() => setLimit((value) => value + 10)}>
                  Show more inventory ({rows.length - limit} remaining)
                </button>
              )}
            </>
          ) : (
            <Empty
              title={all.length ? 'No inventory matches these filters' : 'No stock recorded'}
              onClear={all.length ? clear : undefined}
            >
              {all.length
                ? 'Try another SKU, status or rack. Waiting stock has no rack assignment.'
                : 'Stored and waiting stock will appear after receiving.'}
            </Empty>
          )}
        </div>
      ) : view === 'capacity' ? (
        <div className="wi-panel">
          <div className="wi-section-title">
            <div>
              <h2>Capacity utilization</h2>
              <p>
                Volume and weight are separate limits. Waiting stock does not use slot capacity.
              </p>
            </div>
            <Export
              label="Export capacity"
              count={capacities.length}
              onClick={() =>
                exportFile(
                  capacityReportCSV(warehouse, capacities, byZone),
                  byZone ? 'Zone_capacity' : 'Rack_capacity'
                )
              }
            />
          </div>
          <div className="wi-toolbar">
            <label>
              Group capacity by
              <select
                data-ob-tour="capacity-group"
                value={byZone ? 'zone' : 'rack'}
                onChange={(e) => setByZone(e.target.value === 'zone')}
              >
                <option value="rack">Rack</option>
                <option value="zone">Zone</option>
              </select>
            </label>
            <p>Zone totals combine every rack with the same zone name.</p>
          </div>
          {capacities.length ? (
            <div
              className="wi-table-scroll"
              role="region"
              aria-label="Capacity results"
              tabIndex={0}
            >
              <table>
                <thead>
                  <tr>
                    <th scope="col">{byZone ? 'Zone' : 'Rack / zone'}</th>
                    <th scope="col">Slots</th>
                    <th scope="col">Stored units</th>
                    <th scope="col">Volume used</th>
                    <th scope="col">Weight used</th>
                  </tr>
                </thead>
                <tbody>
                  {capacities.map((row) => (
                    <tr key={row.key}>
                      <td>
                        <strong>{row.name}</strong>
                        {!byZone && <small>{row.zone}</small>}
                      </td>
                      <td>
                        {row.slots}
                        <small>{row.empty} empty</small>
                      </td>
                      <td>{n(row.units)}</td>
                      <td>
                        <strong>{reportPercent(row.volume, row.maxVolume)}</strong>
                        <small>
                          {n(row.volume)} / {n(row.maxVolume)} L
                        </small>
                      </td>
                      <td>
                        <strong>{reportPercent(row.weight, row.maxWeight)}</strong>
                        <small>
                          {n(row.weight)} / {n(row.maxWeight)} kg
                        </small>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty title="No capacity configured">
              Rack and zone totals appear once storage slots are configured.
            </Empty>
          )}
        </div>
      ) : (
        <MovementHistory warehouse={warehouse} />
      )}
    </section>
  );
}
function MovementHistory({ warehouse }) {
  const query = useQuery(
    (signal) =>
      api('/api/warehouse/allocations/' + encodeURIComponent(warehouse.id), {
        warehouseId: warehouse.id,
        signal,
      }).then((data) => {
        if (!Array.isArray(data.movements) || !Array.isArray(data.legacyAllocations))
          throw new Error('The server did not return movement history.');
        return { ...data, updatedAt: Date.now() };
      }),
    [warehouse.id]
  );
  const [search, setSearch] = useState(''),
    [type, setType] = useState('all'),
    [from, setFrom] = useState(''),
    [to, setTo] = useState(''),
    [limit, setLimit] = useState(10);
  const all = movementRows(query.data),
    invalid = Boolean(from && to && from > to),
    rows = invalid ? [] : filterMovements(all, { search, type, from, to });
  const clear = () => {
    setSearch('');
    setType('all');
    setFrom('');
    setTo('');
    setLimit(10);
  };
  const date = (value) =>
    value != null && Number.isFinite(new Date(value).getTime())
      ? new Date(value).toLocaleString()
      : 'Date not recorded';
  return (
    <div className="wi-panel">
      <div className="wi-section-title">
        <div>
          <h2>Movement history</h2>
          <p>
            Latest 50 stock movements and 20 earlier allocation records. Search, filters and export
            apply to these loaded records, not the entire database.
          </p>
        </div>
        <Export
          tourTarget="history-export"
          label="Export filtered movements"
          count={query.data ? rows.length : 0}
          onClick={() =>
            downloadCSV(
              movementsCSV(warehouse, rows),
              `OptiVault_${warehouse.id}_Movements_filtered.csv`
            )
          }
        />
      </div>
      <div className="wi-toolbar wi-history-filters" data-ob-tour="history-filters">
        <label>
          Search movements
          <input
            value={search}
            placeholder="SKU, slot, person or reference"
            onChange={(e) => {
              setSearch(e.target.value);
              setLimit(10);
            }}
          />
        </label>
        <label>
          Movement type
          <select
            value={type}
            onChange={(e) => {
              setType(e.target.value);
              setLimit(10);
            }}
          >
            <option value="all">All types</option>
            {Object.entries(movementTypes).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          From date
          <input
            type="date"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              setLimit(10);
            }}
          />
        </label>
        <label>
          To date
          <input
            type="date"
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
              setLimit(10);
            }}
          />
        </label>
      </div>
      <div className="wi-history-meta">
        <button className="btn" onClick={clear}>
          Clear filters
        </button>
        <button className="btn" onClick={query.reload}>
          Refresh history ↻
        </button>
        {query.data && (
          <span>
            {query.error ? 'Update delayed · last loaded ' : 'History loaded '}
            {date(query.data.updatedAt)}
          </span>
        )}
      </div>
      <Message error={query.error} onRetry={query.reload} />
      {invalid && (
        <p className="wi-date-error" role="alert">
          From date must be on or before To date. Dates use your device’s local time.
        </p>
      )}
      {query.loading ? (
        <Loading>Loading saved movements…</Loading>
      ) : query.data && !invalid ? (
        <>
          <p className="wi-count" role="status">
            Showing {Math.min(limit, rows.length)} of {rows.length} matching records · {all.length}{' '}
            loaded. CSV includes all matching records. Times are local; CSV dates are UTC.
          </p>
          {rows.length ? (
            <div className="wi-history">
              {rows.slice(0, limit).map((row) => (
                <article
                  className="wi-event"
                  key={row.id}
                  aria-label={movementTypes[row.type] + ': ' + row.message}
                >
                  <div className="wi-event-heading">
                    <span className="wi-badge">{movementTypes[row.type] || row.type}</span>
                    <time
                      dateTime={
                        Number.isFinite(Date.parse(row.at))
                          ? new Date(row.at).toISOString()
                          : undefined
                      }
                    >
                      {date(row.at)}
                    </time>
                  </div>
                  <h3>{row.message}</h3>
                  <p>{row.quantities}</p>
                  <small>
                    By {row.email} ·{' '}
                    {row.source === 'Earlier' ? 'Earlier allocation' : 'Stock movement'} · Ref{' '}
                    {row.reference}
                  </small>
                </article>
              ))}
            </div>
          ) : (
            <Empty
              title={all.length ? 'No movements match these filters' : 'No saved movements yet'}
              onClear={all.length ? clear : undefined}
            >
              {all.length
                ? 'Try another type, date range or search term.'
                : 'Confirmed receiving, picking, relocation and reset operations will appear here.'}
            </Empty>
          )}
          {rows.length > limit && (
            <button className="btn wi-more" onClick={() => setLimit((value) => value + 10)}>
              Show more movements ({rows.length - limit} remaining)
            </button>
          )}
        </>
      ) : null}
    </div>
  );
}
