import { fill, groups, slotsOf, volume, weight } from '../lib/warehouse';
import FacilityCode from './FacilityCode';
import Icon from './Icon';
import { PendingStock } from './StockOperations';
import '../styles/warehouse-floor.css';

export const floorFilters = [
  ['all', 'All slots'],
  ['occupied', 'Occupied'],
  ['empty', 'Empty'],
  ['near-full', 'Volume ≥85%'],
  ['has-space', 'Volume <40%'],
];
const number = (value) => Number(value || 0).toLocaleString('en', { maximumFractionDigits: 3 });
const percent = (used, capacity) => (capacity > 0 ? Math.round((used / capacity) * 100) : null);
const tone = (value) => (value >= 85 ? 'high' : value >= 40 ? 'mid' : 'low');
const bounded = (value) => Math.max(0, Math.min(100, value || 0));
function Meter({ used, capacity, label }) {
  const value = percent(used, capacity);
  return (
    <span
      className={'wf-meter ' + tone(value)}
      {...(value === null
        ? {}
        : {
            role: 'meter',
            'aria-label': label,
            'aria-valuemin': 0,
            'aria-valuemax': 100,
            'aria-valuenow': bounded(value),
            'aria-valuetext': value + '% used',
          })}
    >
      <i style={{ width: bounded(value) + '%' }} />
    </span>
  );
}
function Summary({ warehouse }) {
  const entries = slotsOf(warehouse),
    units = entries.flatMap(({ slot }) => slot.units);
  const used = entries.reduce((sum, { slot }) => sum + volume(slot), 0);
  const capacity = entries.reduce((sum, { slot }) => sum + slot.maxVolume, 0);
  const empty = entries.filter(({ slot }) => !slot.units.length).length;
  const distinct = new Set(units.map((unit) => unit.sku)).size;
  const fillPercent = percent(used, capacity);
  const cards = [
    [
      'Volume utilization',
      fillPercent === null ? '—' : fillPercent + '%',
      capacity
        ? `${number(used)} / ${number(capacity)} L used`
        : 'Volume capacity is not configured',
    ],
    [
      'Empty slots',
      number(empty),
      `${number(entries.length - empty)} occupied · ${number(entries.length)} total slots`,
    ],
    [
      'Stored units',
      number(units.length),
      `${number(distinct)} distinct ${distinct === 1 ? 'SKU' : 'SKUs'} · excludes waiting stock`,
    ],
    [
      'Waiting units',
      number(warehouse.pending.length),
      warehouse.pending.length
        ? 'Not yet placed in a storage slot'
        : 'No stock waiting for allocation',
    ],
  ];
  return (
    <section
      className="wf-summary"
      data-ob-tour="floor-summary"
      aria-label="Warehouse floor summary"
    >
      {cards.map(([label, value, detail], index) => (
        <div className={'wf-summary-card ' + (index === 0 ? 'wf-summary-volume' : '')} key={label}>
          <span>{label}</span>
          <strong>{value}</strong>
          <small>{detail}</small>
        </div>
      ))}
    </section>
  );
}
function SlotCard({ slot, onInspect }) {
  const items = groups(slot.units),
    usedVolume = volume(slot),
    usedWeight = weight(slot);
  const volumePercent = percent(usedVolume, slot.maxVolume),
    weightPercent = percent(usedWeight, slot.maxWeight);
  const status = !slot.units.length
    ? 'Empty'
    : volumePercent >= 85
      ? 'Volume ≥85%'
      : weightPercent >= 85
        ? 'Weight ≥85%'
        : 'Stocked';
  return (
    <button
      type="button"
      data-ob-tour="floor-slot"
      className={'wf-slot ' + (!slot.units.length ? 'is-empty' : '')}
      onClick={() => onInspect(slot.id)}
      aria-label={`Inspect slot ${slot.id}: ${items.map((item) => item.sku + ' × ' + item.count).join(', ') || 'Empty'}`}
    >
      <span className="wf-slot-heading">
        <code>{slot.id}</code>
        <span
          className={
            'wf-status ' +
            (status.includes('≥') ? 'high' : !slot.units.length ? 'is-empty-status' : '')
          }
        >
          {status}
        </span>
      </span>
      <span className="wf-slot-location">
        Bay {slot.bay} · Level {slot.level}
      </span>
      <span className="wf-slot-stock">
        {items.length ? (
          items.slice(0, 2).map((item) => (
            <span key={item.sku}>
              <b>{item.sku}</b>
              <span>× {number(item.count)}</span>
            </span>
          ))
        ) : (
          <span>No stock stored</span>
        )}
      </span>
      {items.length > 2 && <span className="wf-slot-more">+ {items.length - 2} more SKUs</span>}
      {slot.units.some((unit) => unit.fragile) && <span className="wf-fragile">Fragile stock</span>}
      <span className="wf-slot-fill">
        <span>Volume fill</span>
        <strong>{volumePercent === null ? 'Not set' : volumePercent + '%'}</strong>
      </span>
      <Meter used={usedVolume} capacity={slot.maxVolume} label={'Volume fill for ' + slot.id} />
      <span className="wf-slot-capacities">
        <span>
          {number(usedVolume)} / {number(slot.maxVolume)} L
        </span>
        <span className={weightPercent >= 85 ? 'wf-weight-warning' : ''}>
          {number(usedWeight)} / {number(slot.maxWeight)} kg
        </span>
      </span>
      <span className="wf-slot-foot">
        {number(slot.units.length)} {slot.units.length === 1 ? 'unit' : 'units'}
        <span>Inspect slot ↗</span>
      </span>
    </button>
  );
}

export default function WarehouseFloor({
  warehouse,
  search,
  onSearch,
  onClear,
  filter,
  onFilter,
  rackId,
  onRack,
  onInspect,
  onRefresh,
  updatedAt,
  stale,
  readonly,
}) {
  const allEntries = slotsOf(warehouse);
  const rackFilter = warehouse.racks.some((rack) => rack.id === rackId) ? rackId : 'all';
  const terms = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (rack, slot) => {
    const text = [
      rack.id,
      rack.name,
      rack.zone,
      slot.id,
      ...slot.units.flatMap((unit) => [unit.sku, unit.name]),
    ]
      .join(' ')
      .toLowerCase();
    return (
      terms.every((term) => text.includes(term)) &&
      (filter === 'all' ||
        (filter === 'empty'
          ? !slot.units.length
          : filter === 'occupied'
            ? slot.units.length > 0
            : filter === 'near-full'
              ? fill(slot) >= 85
              : slot.maxVolume > 0 && fill(slot) < 40))
    );
  };
  const racks = warehouse.racks
    .filter((rack) => rackFilter === 'all' || rack.id === rackFilter)
    .map((rack) => ({ rack, matched: rack.slots.filter((slot) => matches(rack, slot)) }))
    .filter(({ matched }) => matched.length);
  const matchedCount = racks.reduce((sum, { matched }) => sum + matched.length, 0);
  const filtered = Boolean(search || filter !== 'all' || rackFilter !== 'all');
  const clear = onClear;
  return (
    <section className="warehouse-floor" aria-labelledby="warehouse-floor-title">
      <div className="wf-titlebar">
        <div>
          <p className="wf-eyebrow">WAREHOUSE WORKSPACE</p>
          <h1 id="warehouse-floor-title">Warehouse Floor</h1>
          <p>
            {warehouse.name} · {warehouse.sector} · {warehouse.racks.length}{' '}
            {warehouse.racks.length === 1 ? 'rack' : 'racks'}
          </p>
        </div>
        <FacilityCode value={warehouse.id} />
      </div>
      {readonly && (
        <p className="wf-oversight">
          <Icon name="eye" size={16} /> Read-only warehouse oversight. Stock changes are restricted
          to supervisors.
        </p>
      )}
      <div className={'wf-data-line ' + (stale ? 'is-stale' : '')}>
        <span>
          <i />
          {stale
            ? 'Update delayed · showing the last successful snapshot'
            : 'Warehouse snapshot · refreshes every 15 seconds'}
        </span>
        <div>
          {updatedAt && (
            <time dateTime={new Date(updatedAt).toISOString()}>
              Updated{' '}
              {new Date(updatedAt).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })}
            </time>
          )}
          <button onClick={onRefresh}>Refresh ↻</button>
        </div>
      </div>
      <Summary warehouse={warehouse} />
      <section className="wf-directory" aria-labelledby="wf-locations-title">
        <div className="wf-section-heading">
          <div>
            <h2 id="wf-locations-title">Storage locations</h2>
            <p>Select a slot to inspect its stock and capacity.</p>
          </div>
          <div className="wf-legend" aria-label="Volume fill legend">
            <span>
              <i className="low" />
              Under 40%
            </span>
            <span>
              <i className="mid" />
              40–84%
            </span>
            <span>
              <i className="high" />
              85%+
            </span>
          </div>
        </div>
        <div className="wf-toolbar" data-ob-tour="floor-find">
          <label className="wf-search">
            <Icon name="search" size={17} />
            <input
              aria-label="Search floor"
              placeholder="Search slot, SKU, product, rack or zone…"
              value={search}
              onChange={(event) => onSearch(event.target.value)}
            />
            {search && (
              <button type="button" aria-label="Clear floor search" onClick={() => onSearch('')}>
                ×
              </button>
            )}
          </label>
          <label className="wf-rack-filter">
            <span>Rack</span>
            <select
              aria-label="Filter by rack"
              value={rackFilter}
              onChange={(event) => onRack(event.target.value)}
            >
              <option value="all">All racks</option>
              {warehouse.racks.map((rack) => (
                <option key={rack.id} value={rack.id}>
                  {rack.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="wf-filters" role="group" aria-label="Filter slots">
          {floorFilters.map(([key, label]) => (
            <button
              type="button"
              key={key}
              className={filter === key ? 'is-active' : ''}
              aria-pressed={filter === key}
              onClick={() => onFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="wf-results">
          <span role="status">
            {number(matchedCount)} of {number(allEntries.length)} slots · {racks.length}{' '}
            {racks.length === 1 ? 'rack' : 'racks'} shown
          </span>
          {filtered && <button onClick={clear}>Clear filters</button>}
        </div>
        {racks.length ? (
          <div className="wf-racks">
            {racks.map(({ rack, matched }) => {
              const used = rack.slots.reduce((sum, slot) => sum + volume(slot), 0),
                capacity = rack.slots.reduce((sum, slot) => sum + slot.maxVolume, 0),
                rackPercent = percent(used, capacity),
                empty = rack.slots.filter((slot) => !slot.units.length).length;
              return (
                <article className="wf-rack" key={rack.id} aria-label={rack.name}>
                  <div className="wf-rack-heading">
                    <div className="wf-rack-identity">
                      <span className="wf-rack-code">{rack.id}</span>
                      <div>
                        <h3>{rack.name}</h3>
                        <p>
                          {rack.zone} · Dock proximity {rack.distanceFromDock}
                        </p>
                      </div>
                    </div>
                    <div className="wf-rack-capacity">
                      <div>
                        <span>Whole rack volume</span>
                        <strong>{rackPercent === null ? 'Not set' : rackPercent + '%'}</strong>
                      </div>
                      <Meter
                        used={used}
                        capacity={capacity}
                        label={'Whole rack volume for ' + rack.name}
                      />
                      <small>
                        {number(used)} / {number(capacity)} L · {empty} empty slots
                      </small>
                    </div>
                  </div>
                  <div className="wf-rack-note">
                    Showing {matched.length} of {rack.slots.length} slots
                    {matched.length !== rack.slots.length ? ' · rack totals include all slots' : ''}
                  </div>
                  <div className="wf-slots">
                    {matched.map((slot) => (
                      <SlotCard key={slot.id} slot={slot} onInspect={onInspect} />
                    ))}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="wf-empty" data-ob-tour="floor-empty">
            <Icon size={26} />
            <h3>
              {allEntries.length ? 'No slots match this view' : 'No storage slots configured'}
            </h3>
            <p>
              {allEntries.length
                ? 'Try another search, rack or capacity filter.'
                : 'Your company administrator can help arrange warehouse setup.'}
            </p>
            <button onClick={allEntries.length ? clear : onRefresh}>
              {allEntries.length ? 'Clear filters' : 'Refresh warehouse'}
            </button>
          </div>
        )}
      </section>
      <PendingStock warehouse={warehouse} onRefresh={onRefresh} />
    </section>
  );
}

export function SlotDetails({ entry, readonly }) {
  const { slot, rack } = entry,
    usedVolume = volume(slot),
    usedWeight = weight(slot);
  return (
    <div className="wf-slot-details">
      <div className="wf-inspector-location" data-ob-tour="slot-location">
        <div>
          <span>Location</span>
          <strong>
            {rack.name} · {rack.zone}
          </strong>
          <small>
            Bay {slot.bay} · Level {slot.level}
          </small>
        </div>
        <span className={'wf-status ' + (!slot.units.length ? 'is-empty-status' : '')}>
          {slot.units.length ? 'Occupied' : 'Empty slot'}
        </span>
      </div>
      <div className="wf-inspector-capacity" data-ob-tour="slot-capacity">
        {[
          ['Volume fill', usedVolume, slot.maxVolume, 'L'],
          ['Weight load', usedWeight, slot.maxWeight, 'kg'],
        ].map(([label, used, capacity, unit]) => (
          <div key={label}>
            <div>
              <span>{label}</span>
              <strong>
                {percent(used, capacity) === null ? 'Not set' : percent(used, capacity) + '%'}
              </strong>
            </div>
            <Meter used={used} capacity={capacity} label={label} />
            <p>
              {number(used)} / {number(capacity)} {unit}
            </p>
            <small>
              {number(Math.max(0, capacity - used))} {unit} remaining
            </small>
          </div>
        ))}
      </div>
      <div className="wf-inspector-stock-heading">
        <h3>Stored stock</h3>
        <span>
          {number(slot.units.length)} {slot.units.length === 1 ? 'unit' : 'units'} ·{' '}
          {groups(slot.units).length} distinct {groups(slot.units).length === 1 ? 'SKU' : 'SKUs'}
        </span>
      </div>
      {slot.units.length ? (
        groups(slot.units).map((item) => {
          const units = slot.units.filter((unit) => unit.sku === item.sku),
            totalVolume = units.reduce((sum, unit) => sum + unit.volume, 0),
            totalWeight = units.reduce((sum, unit) => sum + unit.weight, 0),
            fragile = units.filter((unit) => unit.fragile).length;
          return (
            <div className="wf-inspector-item" data-ob-tour="slot-stock" key={item.sku}>
              <div>
                <code>{item.sku}</code>
                <p>{item.name}</p>
                <small>
                  {number(totalVolume)} L · {number(totalWeight)} kg total
                </small>
                {fragile > 0 && (
                  <span className="wf-fragile">
                    {number(fragile)} fragile {fragile === 1 ? 'unit' : 'units'}
                  </span>
                )}
              </div>
              <strong>× {number(item.count)}</strong>
            </div>
          );
        })
      ) : (
        <div className="wf-inspector-empty" data-ob-tour="slot-empty">
          <Icon size={24} />
          <p>No stock is stored in this slot.</p>
          <small>
            Available volume alone does not guarantee that an item can be allocated here.
          </small>
        </div>
      )}
      {readonly && (
        <p className="wf-readonly-note">
          Read-only view. Stock changes are available to supervisors.
        </p>
      )}
    </div>
  );
}
