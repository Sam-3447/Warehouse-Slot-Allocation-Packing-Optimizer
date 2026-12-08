const { randomUUID } = require('crypto');
const httpError = require('../utils/httpError');
const number = (value, label, min, max = 1000000) => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max)
    throw httpError(400, `${label} must be between ${min} and ${max}.`);
  return parsed;
};
function quantity(value, max = 100) {
  const result = number(value, 'Quantity', 1, max);
  if (!Number.isInteger(result)) throw httpError(400, 'Quantity must be a whole number.');
  return result;
}
function normalizeItem(item) {
  if (!item || typeof item !== 'object' || Array.isArray(item))
    throw httpError(400, 'An item object is required.');
  const sku = typeof item.sku === 'string' ? item.sku.trim().toUpperCase() : '';
  const name = typeof item.name === 'string' ? item.name.trim() : '';
  if (!sku || sku.length > 80 || !/^[A-Z0-9._-]+$/.test(sku))
    throw httpError(
      400,
      'SKU must contain only letters, numbers, dots, hyphens or underscores (80 characters maximum).'
    );
  if (!name || name.length > 160)
    throw httpError(400, 'Item name is required (160 characters maximum).');
  const dimensions = {
    l: number(item.l ?? item.length, 'Length', 1),
    w: number(item.w ?? item.width, 'Width', 1),
    h: number(item.h ?? item.height, 'Height', 1),
  };
  const volume = Number(((dimensions.l * dimensions.w * dimensions.h) / 1000).toFixed(3));
  const weight = number(item.weight, 'Weight', 0.01);
  const velocity = item.velocity || 'medium';
  if (!['fast', 'medium', 'slow'].includes(velocity))
    throw httpError(400, 'Invalid picking velocity.');
  if (item.fragile !== undefined && typeof item.fragile !== 'boolean')
    throw httpError(400, 'Fragile must be true or false.');
  return {
    sku,
    name,
    dimensions,
    volume,
    weight,
    velocity,
    fragile: item.fragile === true,
    quantity: quantity(item.qty ?? item.quantity),
  };
}
const usedVolume = (slot) => slot.units.reduce((sum, u) => sum + u.volume, 0);
const usedWeight = (slot) => slot.units.reduce((sum, u) => sum + u.weight, 0);
function accepts(slot, unit) {
  if (unit.volume + usedVolume(slot) > slot.maxVolume + 1e-8) return 'Insufficient volume';
  if (unit.weight + usedWeight(slot) > slot.maxWeight + 1e-8) return 'Weight limit';
  if (slot.units.some((u) => u.fragile) || (unit.fragile && slot.units.length))
    return 'Fragile unit requires a dedicated empty slot';
  return null;
}
function allocate(slots, units) {
  const placed = [],
    rejected = [];
  for (const unit of [...units].sort((a, b) => b.volume - a.volume)) {
    const candidates = slots.filter((s) => !accepts(s, unit));
    const middle = candidates.length
      ? (Math.min(...candidates.map((s) => s.distanceFromDock)) +
          Math.max(...candidates.map((s) => s.distanceFromDock))) /
        2
      : 0;
    candidates.sort((a, b) => {
      const rank = (s) =>
        unit.velocity === 'fast'
          ? s.distanceFromDock
          : unit.velocity === 'slow'
            ? -s.distanceFromDock
            : Math.abs(s.distanceFromDock - middle);
      return (
        rank(a) - rank(b) ||
        a.maxVolume - usedVolume(a) - (b.maxVolume - usedVolume(b)) ||
        a.slotId.localeCompare(b.slotId)
      );
    });
    if (!candidates.length) {
      rejected.push({
        ...unit,
        reason: 'No slot satisfies volume, weight and fragility constraints',
      });
      continue;
    }
    const target = candidates[0];
    target.units.push(unit);
    placed.push({
      unitRef: unit.ref,
      sku: unit.sku,
      name: unit.name,
      slotId: target.slotId,
      rackName: target.rackName,
      zone: target.zone,
      volume: unit.volume,
      weight: unit.weight,
      explanation: `${unit.velocity} velocity; dock distance ${target.distanceFromDock}; tightest available volume fit`,
    });
  }
  return { placed, rejected };
}
function expand(item) {
  return Array.from({ length: item.quantity }, () => ({
    ref: 'U-' + randomUUID().toUpperCase(),
    sku: item.sku,
    name: item.name,
    dimensions: item.dimensions,
    volume: item.volume,
    weight: item.weight,
    velocity: item.velocity,
    fragile: item.fragile,
    addedAt: new Date(),
  }));
}
function totals(slot) {
  slot.currentVolume = Number(usedVolume(slot).toFixed(3));
  slot.currentWeight = Number(usedWeight(slot).toFixed(3));
  slot.status = !slot.units.length
    ? 'vacant'
    : slot.currentVolume / slot.maxVolume >= 0.85 || slot.currentWeight / slot.maxWeight >= 0.85
      ? 'congested'
      : 'occupied';
  return slot;
}
function buildSlots(warehouseId, requested = 32) {
  if (!Number.isInteger(requested) || requested < 8 || requested > 512 || requested % 8)
    throw httpError(400, 'Slot count must be a multiple of 8 between 8 and 512.');
  return Array.from({ length: requested }, (_, i) => {
    const rack = Math.floor(i / 8),
      rackId = 'R' + String(rack + 1).padStart(2, '0');
    const bay = Math.floor((i % 8) / 2) + 1,
      level = (i % 2) + 1;
    return {
      warehouseId,
      slotId: `${rackId}-${String(bay).padStart(2, '0')}-${level}`,
      rackId,
      rackName: `Rack ${rack + 1}`,
      zone: rack < 2 ? 'Fast-pick' : rack < 4 ? 'General store' : 'Reserve',
      distanceFromDock: rack + 1,
      bay,
      level,
      maxVolume: rack < 2 ? 800 : 1300,
      maxWeight: rack < 2 ? 400 : 800,
      units: [],
      currentVolume: 0,
      currentWeight: 0,
      status: 'vacant',
    };
  });
}
module.exports = {
  quantity,
  normalizeItem,
  usedVolume,
  usedWeight,
  accepts,
  allocate,
  expand,
  totals,
  buildSlots,
};
