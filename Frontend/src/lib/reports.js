import { csvField, slotsOf, volume, weight } from './warehouse';

export const reportNumber = (value) =>
  Number(value || 0).toLocaleString('en', { maximumFractionDigits: 3 });
export const percentOf = (used, capacity) => (capacity > 0 ? (used / capacity) * 100 : null);
export const reportPercent = (used, capacity) => {
  const percent = percentOf(used, capacity);
  return percent === null ? 'Not set' : reportNumber(percent) + '%';
};
export function inventoryRows(warehouse) {
  const rows = [];
  function add(units, rack, slot) {
    const groups = new Map();
    for (const unit of units) {
      // Keep different product descriptions separate; sum actual units, never representative dimensions.
      const key = JSON.stringify([unit.sku, unit.name || '']);
      if (!groups.has(key))
        groups.set(key, {
          key: `${slot?.id || 'waiting'}-${key}`,
          sku: unit.sku,
          name: unit.name || '',
          status: slot ? 'Stored' : 'Waiting',
          rackId: rack?.id || '',
          rackName: rack?.name || '',
          zone: rack?.zone || '',
          slotId: slot?.id || '',
          units: 0,
          volume: 0,
          weight: 0,
        });
      const row = groups.get(key);
      row.units++;
      row.volume += unit.volume;
      row.weight += unit.weight;
    }
    rows.push(...groups.values());
  }
  for (const { rack, slot } of slotsOf(warehouse)) add(slot.units, rack, slot);
  add(warehouse.pending || []);
  return rows.sort(
    (a, b) =>
      a.status.localeCompare(b.status) ||
      a.sku.localeCompare(b.sku) ||
      a.slotId.localeCompare(b.slotId)
  );
}
export function matchesText(values, search) {
  const haystack = values.join(' ').toLowerCase();
  return search
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((term) => haystack.includes(term));
}
export function filterInventory(rows, { search = '', status = 'all', rack = 'all' } = {}) {
  return rows.filter(
    (row) =>
      (status === 'all' || row.status === status) &&
      (rack === 'all' || row.rackId === rack) &&
      matchesText([row.sku, row.name, row.slotId, row.rackId, row.rackName, row.zone], search)
  );
}
export function capacityRows(warehouse, byZone = false) {
  const groups = new Map();
  for (const rack of warehouse.racks) {
    const key = byZone ? rack.zone || 'Unassigned zone' : rack.id;
    if (!groups.has(key))
      groups.set(key, {
        key,
        name: byZone ? key : rack.name,
        zone: rack.zone,
        slots: 0,
        empty: 0,
        units: 0,
        volume: 0,
        maxVolume: 0,
        weight: 0,
        maxWeight: 0,
      });
    const row = groups.get(key);
    for (const slot of rack.slots) {
      row.slots++;
      row.empty += !slot.units.length ? 1 : 0;
      row.units += slot.units.length;
      row.volume += volume(slot);
      row.maxVolume += slot.maxVolume;
      row.weight += weight(slot);
      row.maxWeight += slot.maxWeight;
    }
  }
  return [...groups.values()];
}
export const movementTypes = {
  inbound: 'Receiving',
  outbound: 'Picking',
  transfer: 'Relocation',
  reset: 'Reset',
  legacy: 'Earlier allocation',
};
export function movementRows(data) {
  const rows = (data?.movements || []).map((record) => {
    const result = record.result || {};
    const details = [
      ...(result.placed || []),
      ...(result.rejected || []),
      ...(result.reallocated || []),
    ];
    const quantities = result.summary
      ? `${result.summary.placedQty} placed · ${result.summary.rejectedQty} waiting at receipt`
      : record.type === 'outbound'
        ? `${result.removed ?? 'Unknown'} picked · ${result.reallocated?.length || 0} waiting units placed`
        : record.type === 'transfer'
          ? `${result.transferredCount ?? 'Unknown'} relocated · ${result.reallocated?.length || 0} waiting units placed`
          : 'Stock and waiting queue cleared';
    return {
      id: 'movement-' + record._id,
      source: 'Current',
      type: record.type,
      at: record.createdAt,
      email: record.email || 'Not recorded',
      message: result.message || 'Movement details not recorded.',
      quantities,
      reference: String(record._id || ''),
      searchDetails: details
        .map((unit) => [unit.sku, unit.name, unit.slotId, unit.rackName, unit.zone].join(' '))
        .join(' '),
    };
  });
  for (const record of data?.legacyAllocations || [])
    rows.push({
      id: 'legacy-' + record._id,
      source: 'Earlier',
      type: 'legacy',
      at: record.createdAt,
      email: record.performedBy?.email || 'Not recorded',
      reference: record.allocationRef || String(record._id || ''),
      message: `${record.batchInput?.sku || 'Unknown SKU'} — ${record.batchInput?.name || 'Earlier allocation record'}`,
      quantities: `${record.summary?.placedQty ?? record.placedUnits?.length ?? 0} placed · ${record.summary?.rejectedQty ?? record.rejectedUnits?.length ?? 0} waiting at receipt`,
      searchDetails: (record.placedUnits || [])
        .map((unit) => [unit.sku, unit.slotId, unit.rackName, unit.zone].join(' '))
        .join(' '),
    });
  return rows.sort(
    (a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0) || a.id.localeCompare(b.id)
  );
}
export function filterMovements(rows, { search = '', type = 'all', from = '', to = '' } = {}) {
  const lower = from ? new Date(from + 'T00:00:00').getTime() : -Infinity;
  const upper = to ? new Date(to + 'T23:59:59.999').getTime() : Infinity;
  return rows.filter((row) => {
    const at = Date.parse(row.at);
    return (
      (type === 'all' || row.type === type) &&
      ((!from && !to) || (Number.isFinite(at) && at >= lower && at <= upper)) &&
      matchesText(
        [row.message, row.email, row.reference, row.searchDetails, movementTypes[row.type]],
        search
      )
    );
  });
}
const csv = (rows) => '\uFEFF' + rows.map((row) => row.map(csvField).join(',')).join('\r\n');
export const stockReportCSV = (warehouse, rows) =>
  csv([
    [
      'Warehouse',
      'Status',
      'SKU',
      'Description',
      'Rack',
      'Zone',
      'Slot',
      'Units',
      'Total volume L',
      'Total weight kg',
    ],
    ...rows.map((row) => [
      warehouse.id,
      row.status,
      row.sku,
      row.name,
      row.rackId,
      row.zone,
      row.slotId,
      row.units,
      Number(row.volume.toFixed(3)),
      Number(row.weight.toFixed(3)),
    ]),
  ]);
export const capacityReportCSV = (warehouse, rows, byZone) =>
  csv([
    [
      'Warehouse',
      byZone ? 'Zone' : 'Rack',
      'Slots',
      'Empty slots',
      'Stored units',
      'Used volume L',
      'Capacity L',
      'Volume used %',
      'Used weight kg',
      'Weight limit kg',
      'Weight used %',
    ],
    ...rows.map((row) => [
      warehouse.id,
      row.name,
      row.slots,
      row.empty,
      row.units,
      Number(row.volume.toFixed(3)),
      row.maxVolume,
      percentOf(row.volume, row.maxVolume)?.toFixed(3) ?? '',
      Number(row.weight.toFixed(3)),
      row.maxWeight,
      percentOf(row.weight, row.maxWeight)?.toFixed(3) ?? '',
    ]),
  ]);
export const movementsCSV = (warehouse, rows) =>
  csv([
    [
      'Warehouse',
      'Recorded at UTC',
      'Type',
      'Source',
      'Performed by',
      'Summary',
      'Quantities at event',
      'Reference',
    ],
    ...rows.map((row) => [
      warehouse.id,
      Number.isFinite(Date.parse(row.at)) ? new Date(row.at).toISOString() : '',
      movementTypes[row.type] || row.type,
      row.source,
      row.email,
      row.message,
      row.quantities,
      row.reference,
    ]),
  ]);
