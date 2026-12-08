import { slotsOf, volume, weight } from './warehouse';

export const stockNumber = (value) =>
  Number(value || 0).toLocaleString('en', { maximumFractionDigits: 3 });
export const receivingDefaults = {
  sku: '',
  name: '',
  l: '60',
  w: '40',
  h: '35',
  weight: '14',
  qty: '1',
  velocity: 'medium',
  fragile: false,
};
export function receivingIssues(item) {
  const errors = {};
  if (!/^[A-Z0-9._-]{1,80}$/i.test(String(item.sku || '').trim()))
    errors.sku = 'Use 1–80 letters, numbers, dots, hyphens or underscores.';
  const name = String(item.name || '').trim();
  if (!name || name.length > 160) errors.name = 'Enter an item description (up to 160 characters).';
  for (const [key, label, min] of [
    ['l', 'Length', 1],
    ['w', 'Width', 1],
    ['h', 'Height', 1],
    ['weight', 'Unit weight', 0.01],
  ]) {
    const value = Number(item[key]);
    if (!Number.isFinite(value) || value < min || value > 1000000)
      errors[key] = `${label} must be between ${min} and 1,000,000.`;
  }
  if (!Number.isInteger(Number(item.qty)) || Number(item.qty) < 1 || Number(item.qty) > 100)
    errors.qty = 'Receive a whole number of units between 1 and 100.';
  if (!['fast', 'medium', 'slow'].includes(item.velocity))
    errors.velocity = 'Choose a pick velocity.';
  if (typeof item.fragile !== 'boolean') errors.fragile = 'Choose whether this stock is fragile.';
  return errors;
}
// Canonical field order preserves the existing API idempotency identity across reloads.
export function operationPayload(action, body) {
  if (action === 'allocate') {
    const item = body?.item || {},
      errors = receivingIssues(item);
    if (Object.keys(errors).length) throw new Error(Object.values(errors)[0]);
    return {
      item: {
        sku: String(item.sku).trim().toUpperCase(),
        name: String(item.name).trim(),
        l: Number(item.l),
        w: Number(item.w),
        h: Number(item.h),
        weight: Number(item.weight),
        qty: Number(item.qty),
        velocity: item.velocity,
        fragile: item.fragile,
      },
    };
  }
  if (action === 'reset' && typeof body?.confirm === 'string') return { confirm: body.confirm };
  if (!['remove', 'transfer'].includes(action)) throw new Error('Unknown stock operation.');
  const quantity = Number(body?.quantity),
    sku = String(body?.sku || '')
      .trim()
      .toUpperCase();
  if (!sku || !Number.isInteger(quantity) || quantity < 1 || quantity > 10000)
    throw new Error('Choose a SKU and a whole quantity between 1 and 10,000.');
  const source = String(action === 'remove' ? body?.slotId || '' : body?.fromSlotId || '')
    .trim()
    .toUpperCase();
  if (!source) throw new Error('Choose a source slot.');
  if (action === 'remove') return { slotId: source, sku, quantity };
  const toSlotId = String(body?.toSlotId || '')
    .trim()
    .toUpperCase();
  if (!toSlotId || toSlotId === source) throw new Error('Choose a different destination slot.');
  return { fromSlotId: source, toSlotId, sku, quantity };
}

// Preview only. The server repeats these checks against the transaction's current stock.
export function destinationIssue(target, units) {
  let usedVolume = volume(target),
    usedWeight = weight(target),
    count = target.units.length;
  let fragile = target.units.some((unit) => unit.fragile);
  for (const unit of units) {
    if (usedVolume + unit.volume > target.maxVolume + 1e-8) return 'Insufficient volume';
    if (usedWeight + unit.weight > target.maxWeight + 1e-8) return 'Weight limit';
    if (fragile || (unit.fragile && count)) return 'Fragile stock needs a dedicated empty slot';
    usedVolume += unit.volume;
    usedWeight += unit.weight;
    count++;
    fragile = fragile || unit.fragile;
  }
  return '';
}
export function selectedStock(warehouse, sourceId, sku, quantity) {
  const source = slotsOf(warehouse).find(({ slot }) => slot.id === sourceId)?.slot;
  const available = source?.units.filter((unit) => unit.sku === sku) || [];
  const count = Number(quantity),
    valid = Number.isInteger(count) && count >= 1 && count <= Math.min(10000, available.length);
  return { source, available, valid, units: valid ? available.slice(0, count) : [] };
}
export function waitingReasons(warehouse, units) {
  const slots = slotsOf(warehouse).map((entry) => entry.slot);
  return [
    ...new Set(
      units.map((unit) => {
        if (!slots.length) return 'No storage slots are configured.';
        if (slots.some((slot) => !destinationIssue(slot, [unit])))
          return 'A slot appears compatible now; the server retries after a pick or relocation.';
        if (slots.every((slot) => unit.volume > slot.maxVolume + 1e-8))
          return 'Unit volume exceeds every slot’s total capacity.';
        if (slots.every((slot) => unit.weight > slot.maxWeight + 1e-8))
          return 'Unit weight exceeds every slot’s total weight limit.';
        return 'No slot currently passes the volume, weight and fragility checks.';
      })
    ),
  ];
}
const retryKey = (warehouseId) => 'optivault-stock-retry-v3-' + warehouseId;
export function saveStockRetry(warehouseId, record) {
  sessionStorage.setItem(retryKey(warehouseId), JSON.stringify(record));
}
export function clearStockRetry(warehouseId) {
  sessionStorage.removeItem(retryKey(warehouseId));
}
export function loadStockRetry(warehouseId, email) {
  try {
    const record = JSON.parse(sessionStorage.getItem(retryKey(warehouseId)) || 'null');
    if (!record) return null;
    if (record.email !== email) {
      clearStockRetry(warehouseId);
      return null;
    }
    const body = operationPayload(record.action, record.body);
    if (record.action === 'reset' && body.confirm !== warehouseId)
      throw new Error('Invalid reset scope.');
    return { ...record, body };
  } catch {
    clearStockRetry(warehouseId);
    return null;
  }
}
