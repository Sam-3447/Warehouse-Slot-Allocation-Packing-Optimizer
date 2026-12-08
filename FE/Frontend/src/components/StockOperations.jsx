import { useEffect, useId, useRef, useState } from 'react';
import { groups, slotsOf, volume, weight } from '../lib/warehouse';
import {
  destinationIssue,
  operationPayload,
  receivingDefaults,
  receivingIssues,
  selectedStock,
  stockNumber as number,
  waitingReasons,
} from '../lib/stock';
import Icon from './Icon';
import '../styles/stock-operations.css';

function Input({ label, name, value, onChange, error, baseId, ...props }) {
  const id = baseId + '-' + name;
  return (
    <label className="wo-field" htmlFor={id}>
      <span id={id + '-label'}>{label}</span>
      <input
        id={id}
        aria-labelledby={id + '-label'}
        name={name}
        value={value}
        onChange={onChange}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? id + '-error' : undefined}
        {...props}
      />
      {error && (
        <small className="wo-field-error" id={id + '-error'}>
          {error}
        </small>
      )}
    </label>
  );
}
function focusError(form, errors) {
  form.elements.namedItem(Object.keys(errors)[0])?.focus();
}
function StockIn({ busy, run, resetToken }) {
  const id = useId(),
    [values, setValues] = useState({ ...receivingDefaults }),
    [errors, setErrors] = useState({});
  useEffect(() => {
    if (resetToken) {
      setValues({ ...receivingDefaults });
      setErrors({});
    }
  }, [resetToken]);
  const change = (event) => {
    const { name, value, type, checked } = event.target;
    setValues((previous) => ({ ...previous, [name]: type === 'checkbox' ? checked : value }));
    setErrors((previous) => ({ ...previous, [name]: undefined }));
  };
  const dimensionsValid = ['l', 'w', 'h', 'weight', 'qty'].every(
    (key) => !receivingIssues(values)[key]
  );
  const litres = Number(
    ((Number(values.l) * Number(values.w) * Number(values.h)) / 1000).toFixed(3)
  );
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const issues = receivingIssues(values);
    setErrors(issues);
    if (Object.keys(issues).length) {
      focusError(event.currentTarget, issues);
      return;
    }
    await run('allocate', operationPayload('allocate', { item: values }));
  }
  return (
    <section className="wo-card" aria-labelledby={id + '-title'}>
      <div className="wo-card-title" data-ob-tour="receive-title">
        <span className="wo-step">01</span>
        <div>
          <h2 id={id + '-title'}>Receive stock</h2>
          <p>Describe the incoming units. The server chooses their slots.</p>
        </div>
      </div>
      <form noValidate onSubmit={submit} aria-label="Receive stock">
        <fieldset disabled={busy}>
          <div className="wo-section-label">Product</div>
          <Input
            label="SKU identifier"
            data-ob-tour="receive-sku"
            name="sku"
            value={values.sku}
            onChange={change}
            baseId={id}
            error={errors.sku}
            required
            maxLength={80}
            autoComplete="off"
          />
          <Input
            label="Item description"
            name="name"
            value={values.name}
            onChange={change}
            baseId={id}
            error={errors.name}
            required
            maxLength={160}
          />
          <div className="wo-section-label">Each unit</div>
          <div className="wo-dimensions" data-ob-tour="receive-dimensions">
            {[
              ['l', 'Length (cm)'],
              ['w', 'Width (cm)'],
              ['h', 'Height (cm)'],
            ].map(([name, label]) => (
              <Input
                key={name}
                label={label}
                name={name}
                value={values[name]}
                onChange={change}
                baseId={id}
                error={errors[name]}
                type="number"
                min="1"
                max="1000000"
                step="any"
                required
              />
            ))}
          </div>
          <div className="wo-two-col">
            <Input
              label="Unit weight (kg)"
              data-ob-tour="receive-weight"
              name="weight"
              value={values.weight}
              onChange={change}
              baseId={id}
              error={errors.weight}
              type="number"
              min="0.01"
              max="1000000"
              step="any"
              required
            />
            <Input
              label="Batch quantity"
              data-ob-tour="receive-quantity"
              name="qty"
              value={values.qty}
              onChange={change}
              baseId={id}
              error={errors.qty}
              type="number"
              min="1"
              max="100"
              step="1"
              required
            />
          </div>
          <label className="wo-field">
            <span>Pick velocity</span>
            <select
              data-ob-tour="receive-velocity"
              name="velocity"
              value={values.velocity}
              onChange={change}
            >
              <option value="fast">Fast — near dock</option>
              <option value="medium">Medium — floor center</option>
              <option value="slow">Slow — deeper storage</option>
            </select>
          </label>
          <label className="wo-checkbox" data-ob-tour="receive-fragile">
            <input type="checkbox" name="fragile" checked={values.fragile} onChange={change} />
            <span>
              Fragile stock<small>Each fragile unit needs its own empty slot.</small>
            </span>
          </label>
          <div
            className="wo-preview"
            data-ob-tour="receive-preview"
            role="region"
            aria-label="Receiving preview"
          >
            {dimensionsValid ? (
              <>
                <span>
                  Per unit{' '}
                  <b>
                    {number(litres)} L · {number(values.weight)} kg
                  </b>
                </span>
                <span>
                  Batch of {number(values.qty)}{' '}
                  <b>
                    {number(litres * Number(values.qty))} L ·{' '}
                    {number(Number(values.weight) * Number(values.qty))} kg
                  </b>
                </span>
              </>
            ) : (
              <p>Enter valid measurements and quantity to see the batch totals.</p>
            )}
          </div>
          <p className="wo-help">
            Volume, weight and fragility determine allocation. Units that cannot fit are saved to
            the waiting queue.
          </p>
          <button
            data-ob-tour="receive-submit"
            className="wo-button wo-primary"
            type="submit"
            disabled={busy}
          >
            {busy ? 'Processing…' : 'Allocate stock'}
          </button>
        </fieldset>
      </form>
    </section>
  );
}

export function StockMovementForm({
  tourMode,
  warehouse,
  busy,
  run,
  source: fixedSource,
  formId,
  resetToken,
}) {
  const id = useId(),
    compact = Boolean(fixedSource);
  useEffect(() => {
    if (!compact && tourMode) setMode(tourMode);
  }, [tourMode, compact]);
  const [mode, setMode] = useState('pick'),
    [sourceId, setSourceId] = useState(fixedSource?.id || ''),
    [sku, setSku] = useState(fixedSource ? groups(fixedSource.units)[0]?.sku || '' : ''),
    [quantity, setQuantity] = useState('1'),
    [targetId, setTargetId] = useState(''),
    [error, setError] = useState('');
  const form = useRef(null),
    selection = selectedStock(warehouse, fixedSource?.id || sourceId, sku, quantity);
  useEffect(() => {
    if (fixedSource) {
      setSku(groups(fixedSource.units)[0]?.sku || '');
      setQuantity('1');
      setTargetId('');
      setError('');
    }
  }, [fixedSource?.id]);
  const products = groups(selection.source?.units || []),
    targets = slotsOf(warehouse).filter(({ slot }) => slot.id !== selection.source?.id);
  useEffect(() => {
    if (resetToken) {
      setQuantity('1');
      setTargetId('');
      setError('');
    }
  }, [resetToken]);
  const changeSource = (event) => {
    const next = event.target.value,
      source = slotsOf(warehouse).find(({ slot }) => slot.id === next)?.slot;
    setSourceId(next);
    setSku(groups(source?.units || [])[0]?.sku || '');
    setQuantity('1');
    setTargetId('');
    setError('');
  };
  const target = targets.find(({ slot }) => slot.id === targetId)?.slot;
  const targetError = target && selection.valid ? destinationIssue(target, selection.units) : '';
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const action = event.nativeEvent.submitter?.value || (compact ? '' : mode);
    if (!['pick', 'transfer'].includes(action)) {
      setError('Choose Quick pick SKU or Relocate stock to continue.');
      return;
    }
    if (!selection.source) {
      setError('Choose an occupied source slot.');
      return;
    }
    if (!selection.available.length) {
      setError('The selected SKU is no longer available in this slot. Choose a current SKU.');
      return;
    }
    if (!selection.valid) {
      setError(
        `Enter a whole quantity between 1 and ${Math.min(10000, selection.available.length)} for this SKU.`
      );
      form.current.elements.quantity.focus();
      return;
    }
    if (action === 'transfer' && !target) {
      setError('Choose a different destination slot for relocation.');
      form.current.elements.toSlotId.focus();
      return;
    }
    if (action === 'transfer' && targetError) {
      setError('This destination cannot accept the selected units: ' + targetError + '.');
      return;
    }
    setError('');
    await run(
      action === 'pick' ? 'remove' : 'transfer',
      action === 'pick'
        ? { slotId: selection.source.id, sku, quantity: Number(quantity) }
        : { fromSlotId: selection.source.id, toSlotId: targetId, sku, quantity: Number(quantity) }
    );
  }
  const amount = selection.units.reduce(
    (sum, unit) => ({ litres: sum.litres + unit.volume, kilos: sum.kilos + unit.weight }),
    { litres: 0, kilos: 0 }
  );
  return (
    <form
      ref={form}
      noValidate
      id={formId}
      onSubmit={submit}
      className={'wo-movement ' + (compact ? 'react-transfer' : '')}
      aria-label={compact ? 'Slot stock actions' : 'Pick or relocate stock'}
    >
      {compact ? (
        <h3>Relocate or pick stock</h3>
      ) : (
        <div className="wo-modes" role="group" aria-label="Stock movement type">
          {[
            ['pick', 'Pick stock'],
            ['transfer', 'Relocate stock'],
          ].map(([key, label]) => (
            <button
              type="button"
              key={key}
              data-ob-tour={'mode-' + key}
              aria-label={key === 'pick' ? 'Switch to picking' : 'Switch to relocation'}
              aria-pressed={mode === key}
              onClick={() => {
                setMode(key);
                setError('');
              }}
              disabled={busy}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {error && (
        <p className="wo-error" role="alert">
          {error}
        </p>
      )}
      <fieldset disabled={busy}>
        {!compact && (
          <label className="wo-field">
            <span>Source slot</span>
            <select
              data-ob-tour="movement-source"
              name="slotId"
              value={sourceId}
              onChange={changeSource}
            >
              <option value="">Choose occupied slot…</option>
              {sourceId &&
                !slotsOf(warehouse).some(
                  ({ slot }) => slot.id === sourceId && slot.units.length > 0
                ) && (
                  <option value={sourceId} disabled>
                    {sourceId} — no stock available
                  </option>
                )}
              {slotsOf(warehouse)
                .filter(({ slot }) => slot.units.length)
                .map(({ slot, rack }) => (
                  <option key={slot.id} value={slot.id}>
                    {slot.id} · {rack.name} · {slot.units.length}{' '}
                    {slot.units.length === 1 ? 'unit' : 'units'}
                  </option>
                ))}
            </select>
          </label>
        )}
        <label className="wo-field">
          <span>SKU</span>
          <select
            data-ob-tour={compact ? 'slot-sku' : 'movement-sku'}
            name="sku"
            value={sku}
            onChange={(event) => {
              setSku(event.target.value);
              setQuantity('1');
              setError('');
            }}
            disabled={!products.length}
          >
            <option value="">Choose SKU…</option>
            {sku && !products.some((item) => item.sku === sku) && (
              <option value={sku} disabled>
                {sku} — no longer available
              </option>
            )}
            {products.map((item) => (
              <option key={item.sku} value={item.sku}>
                {item.sku} — {item.count} available
              </option>
            ))}
          </select>
        </label>
        <div className="wo-available">
          {selection.available.length ? (
            <>
              <strong>{number(selection.available.length)}</strong>{' '}
              {selection.available.length === 1 ? 'unit' : 'units'} of this SKU available in{' '}
              {selection.source.id}
            </>
          ) : (
            'Select a source and SKU to see current availability.'
          )}
        </div>
        <Input
          data-ob-tour={compact ? 'slot-quantity' : 'movement-quantity'}
          label={compact ? 'Quantity' : 'Pick / relocate quantity'}
          name="quantity"
          value={quantity}
          onChange={(event) => {
            setQuantity(event.target.value);
            setError('');
          }}
          baseId={id}
          type="number"
          min="1"
          max={Math.max(1, Math.min(10000, selection.available.length))}
          step="1"
          required
        />
        {(compact || mode === 'transfer') && (
          <label className="wo-field">
            <span>Destination (for relocation)</span>
            <select
              data-ob-tour={compact ? 'slot-destination' : 'movement-destination'}
              name="toSlotId"
              value={targetId}
              onChange={(event) => {
                setTargetId(event.target.value);
                setError('');
              }}
            >
              <option value="">Choose target slot…</option>
              {targets.map(({ slot }) => {
                const issue = selection.valid ? destinationIssue(slot, selection.units) : '';
                return (
                  <option key={slot.id} value={slot.id} disabled={Boolean(issue)}>
                    {slot.id} · {number(Math.max(0, slot.maxVolume - volume(slot)))} L /{' '}
                    {number(Math.max(0, slot.maxWeight - weight(slot)))} kg free
                    {issue ? ' — ' + issue : ''}
                  </option>
                );
              })}
            </select>
          </label>
        )}
        {selection.valid &&
          (compact || mode === 'transfer') &&
          !targets.some(({ slot }) => !destinationIssue(slot, selection.units)) && (
            <p className="wo-help">
              No destination currently accepts this quantity. Try a smaller quantity or free
              compatible capacity.
            </p>
          )}
        {selection.valid && (
          <div className="wo-preview">
            <span>
              Selected stock{' '}
              <b>
                {number(quantity)} {Number(quantity) === 1 ? 'unit' : 'units'} ·{' '}
                {number(amount.litres)} L · {number(amount.kilos)} kg
              </b>
            </span>
            {target && (compact || mode === 'transfer') && (
              <small>
                {targetError ||
                  'Fits the current snapshot. The server checks again when you submit.'}
              </small>
            )}
          </div>
        )}
        <p className="wo-help">
          {compact ? 'Picking does not require a destination. ' : ''}Picks and relocations retry
          waiting stock, so newly freed slots may fill again.
        </p>
        {!compact && (
          <button
            className="wo-button wo-primary"
            type="submit"
            data-ob-tour="movement-submit"
            value={mode}
            disabled={busy || !selection.available.length}
          >
            {busy ? 'Processing…' : mode === 'pick' ? 'Pick stock' : 'Relocate stock'}
          </button>
        )}
        {!slotsOf(warehouse).some(({ slot }) => slot.units.length) && (
          <p className="wo-empty-note">No stored stock is available to pick or relocate.</p>
        )}
      </fieldset>
    </form>
  );
}

function placements(entries = []) {
  const result = new Map();
  for (const item of entries) {
    const key = item.sku + '\0' + item.slotId;
    if (!result.has(key)) result.set(key, { ...item, count: 0 });
    result.get(key).count++;
  }
  return [...result.values()];
}
export function MovementResult({ report, warehouse, onInspect }) {
  if (!report) return null;
  const incoming = report.action === 'allocate',
    refreshed = !report.revision || Number(warehouse.revision) >= Number(report.revision);
  const rows = placements(incoming ? report.placed : report.reallocated);
  return (
    <section className="wo-result" aria-label="Saved movement">
      <div className="wo-result-heading">
        <Icon name="document" size={20} />
        <div>
          <h2>Movement saved</h2>
          <p role="status">{report.message}</p>
        </div>
      </div>
      <div className="wo-result-counts">
        {incoming ? (
          <>
            <span>
              <strong>{number(report.placed?.length)}</strong> placed
            </span>
            <span>
              <strong>{number(report.rejected?.length)}</strong> waiting
            </span>
          </>
        ) : ['remove', 'transfer'].includes(report.action) ? (
          <>
            <span>
              <strong>{number(report.removed ?? report.transferredCount)}</strong>{' '}
              {report.action === 'remove' ? 'picked' : 'relocated'}
            </span>
            <span>
              <strong>{number(report.reallocated?.length)}</strong> waiting units placed
            </span>
          </>
        ) : null}
      </div>
      {!refreshed && (
        <p className="wo-help">Movement is saved. Refreshing the warehouse snapshot…</p>
      )}
      {rows.length > 0 && (
        <details className="wo-result-locations">
          <summary>
            {incoming ? 'Placement locations' : 'Placed from the waiting queue'} ({rows.length})
          </summary>
          {rows.map((item) => (
            <div key={item.slotId + '-' + item.sku}>
              <code>{item.sku}</code>
              <span>
                {item.count} {item.count === 1 ? 'unit' : 'units'}
              </span>
              <button disabled={!refreshed} onClick={() => onInspect(item.slotId)}>
                {item.slotId} ↗
              </button>
            </div>
          ))}
        </details>
      )}
      {report.rejected?.length > 0 && (
        <p className="wo-help">
          Waiting units are saved, not discarded.{' '}
          {Array.from(new Set(report.rejected.map((item) => item.reason).filter(Boolean))).join(
            '. '
          )}
        </p>
      )}
    </section>
  );
}

export function PendingStock({ warehouse, onRefresh, showEmpty = false }) {
  const id = useId();
  if (!warehouse.pending.length && !showEmpty) return null;
  return (
    <section className="wo-waiting" data-ob-tour="waiting-stock" aria-labelledby={id}>
      <div className="wo-waiting-heading">
        <div>
          <h2 id={id}>Waiting for space</h2>
          <p>Saved stock awaiting allocation. The server retries after a pick or relocation.</p>
        </div>
        <strong>
          {number(warehouse.pending.length)} {warehouse.pending.length === 1 ? 'unit' : 'units'}{' '}
          waiting
        </strong>
      </div>
      {warehouse.pending.length ? (
        groups(warehouse.pending).map((item) => {
          const units = warehouse.pending.filter((unit) => unit.sku === item.sku);
          return (
            <article className="wo-waiting-item" key={item.sku}>
              <div>
                <code>{item.sku}</code>
                <p>{item.name}</p>
                <small>
                  {number(units.reduce((sum, unit) => sum + unit.volume, 0))} L ·{' '}
                  {number(units.reduce((sum, unit) => sum + unit.weight, 0))} kg total
                </small>
                {waitingReasons(warehouse, units).map((reason) => (
                  <p className="wo-waiting-reason" key={reason}>
                    {reason}
                  </p>
                ))}
              </div>
              <b>{number(item.count)} waiting</b>
            </article>
          );
        })
      ) : (
        <p className="wo-empty-note">No stock is waiting for allocation.</p>
      )}
      {onRefresh && (
        <button className="wo-text-button" type="button" onClick={onRefresh}>
          Refresh waiting status ↻
        </button>
      )}
    </section>
  );
}
export function UnconfirmedStock({ operation, busy, onRetry, onRefresh }) {
  if (!operation) return null;
  const { action, body } = operation;
  const text =
    action === 'allocate'
      ? `Receive ${body.item.qty} × ${body.item.sku}`
      : action === 'remove'
        ? `Pick ${body.quantity} × ${body.sku} from ${body.slotId}`
        : action === 'transfer'
          ? `Relocate ${body.quantity} × ${body.sku} from ${body.fromSlotId} to ${body.toSlotId}`
          : 'Reset this warehouse';
  return (
    <section className="wo-unconfirmed" role="alert">
      <h2>Stock result not confirmed</h2>
      <p>{text}</p>
      <p>
        A confirmed result was not received. Retry this same operation to check or finish it safely.
        Other stock actions stay locked until it is resolved.
      </p>
      <div>
        <button className="wo-button wo-primary" disabled={busy} onClick={onRetry}>
          {busy ? 'Checking operation…' : 'Retry same operation'}
        </button>
        <button className="wo-button" disabled={busy} onClick={onRefresh}>
          Refresh warehouse
        </button>
      </div>
    </section>
  );
}
export default function StockOperations({
  warehouse,
  busy,
  run,
  report,
  onInspect,
  onRefresh,
  tourMode,
}) {
  return (
    <section className="stock-operations">
      <div className="wo-page-heading">
        <p className="wo-eyebrow">WAREHOUSE OPERATIONS</p>
        <h1>Stock Management & Allocation</h1>
        <p>Receive stock, pick stored units or relocate them within this warehouse.</p>
      </div>
      <div className="wo-workspace">
        <StockIn
          busy={busy}
          run={run}
          resetToken={report?.action === 'allocate' ? report.operationId : null}
        />
        <section className="wo-card">
          <div className="wo-card-title">
            <span className="wo-step">02</span>
            <div>
              <h2>Pick or relocate</h2>
              <p>Choose the source, SKU and quantity from current stock.</p>
            </div>
          </div>
          <StockMovementForm
            tourMode={tourMode}
            warehouse={warehouse}
            busy={busy}
            run={run}
            resetToken={
              report && ['remove', 'transfer'].includes(report.action) ? report.operationId : null
            }
          />
        </section>
      </div>
      <MovementResult report={report} warehouse={warehouse} onInspect={onInspect} />
      <PendingStock warehouse={warehouse} onRefresh={onRefresh} showEmpty />
    </section>
  );
}
