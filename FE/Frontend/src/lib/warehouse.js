export const slotsOf = (warehouse) =>
  warehouse?.racks.flatMap((rack) => rack.slots.map((slot) => ({ slot, rack }))) || [];
export const volume = (slot) => slot.units.reduce((n, unit) => n + unit.volume, 0);
export const weight = (slot) => slot.units.reduce((n, unit) => n + unit.weight, 0);
export const fill = (slot) =>
  slot.maxVolume ? Math.round((volume(slot) / slot.maxVolume) * 100) : 0;
export const shade = (percent) => (percent >= 85 ? 'high' : percent >= 40 ? 'mid' : 'low');
export function stats(warehouse) {
  const entries = slotsOf(warehouse),
    capacity = entries.reduce((n, e) => n + e.slot.maxVolume, 0),
    used = entries.reduce((n, e) => n + volume(e.slot), 0);
  return {
    totalSlots: entries.length,
    emptySlots: entries.filter((e) => !e.slot.units.length).length,
    capacityUsed: capacity ? Math.round((used / capacity) * 100) : 0,
    usedLitres: Math.round(used),
    totalLitres: capacity,
    pending: warehouse?.pending.length || 0,
  };
}
export function groups(units) {
  const map = new Map();
  for (const u of units) {
    if (!map.has(u.sku)) map.set(u.sku, { ...u, count: 0 });
    map.get(u.sku).count++;
  }
  return [...map.values()];
}
export function suggestions(warehouse) {
  const entries = slotsOf(warehouse),
    flags = [];
  for (const rack of warehouse.racks) {
    const cap = rack.slots.reduce((n, s) => n + s.maxVolume, 0),
      used = rack.slots.reduce((n, s) => n + volume(s), 0);
    if (cap && used / cap >= 0.9)
      flags.push({
        id: 'rack-' + rack.id,
        type: 'Rack pressure',
        severity: 'watch',
        text: rack.name + ' is at or above 90% volume capacity.',
        evidence: `${Number(used.toFixed(3))} / ${cap} L across all ${rack.slots.length} slots.`,
        action: 'Review occupied slots before receiving more stock in this rack.',
        slotIds: rack.slots.filter((slot) => slot.units.length).map((slot) => slot.id),
      });
    for (const slot of rack.slots) {
      if (slot.maxVolume > 0 && volume(slot) / slot.maxVolume >= 0.92)
        flags.push({
          id: 'volume-' + slot.id,
          type: 'Volume pressure',
          severity: 'watch',
          text: slot.id + ' has 8% or less volume remaining.',
          evidence: `${Number(volume(slot).toFixed(3))} / ${slot.maxVolume} L used.`,
          action: 'Inspect this slot and check destination capacity before relocating stock.',
          slotIds: [slot.id],
        });
      if (slot.maxWeight > 0 && weight(slot) / slot.maxWeight >= 0.85)
        flags.push({
          id: 'weight-' + slot.id,
          type: 'Weight pressure',
          severity: 'watch',
          text: slot.id + ' is at or above 85% of its weight limit.',
          evidence: `${Number(weight(slot).toFixed(3))} / ${slot.maxWeight} kg used.`,
          action: 'Review weight as well as volume before adding stock.',
          slotIds: [slot.id],
        });
      if (slot.units.some((u) => u.fragile) && slot.units.length > 1)
        flags.push({
          id: 'fragile-' + slot.id,
          type: 'Fragility',
          severity: 'watch',
          text: slot.id + ' contains fragile stock alongside other units.',
          evidence: `${slot.units.length} units share a slot that contains fragile stock.`,
          action: 'Review this existing stock; fragile units require dedicated empty slots.',
          slotIds: [slot.id],
        });
      const fast = slot.units.filter((unit) => unit.velocity === 'fast');
      const candidate =
        rack.distanceFromDock >= 4 &&
        entries
          .filter((e) => e.rack.distanceFromDock <= 2 && !e.slot.units.length)
          .sort(
            (a, b) =>
              a.rack.distanceFromDock - b.rack.distanceFromDock ||
              a.slot.id.localeCompare(b.slot.id)
          )
          .map((entry) => ({
            ...entry,
            unit: fast.find(
              (unit) =>
                unit.volume <= entry.slot.maxVolume + 1e-8 &&
                unit.weight <= entry.slot.maxWeight + 1e-8
            ),
          }))
          .find((entry) => entry.unit);
      if (candidate)
        flags.push({
          id: 'travel-' + slot.id,
          type: 'Pick proximity',
          severity: 'opportunity',
          text: 'Review fast-moving stock in ' + slot.id + ' for a nearer slot.',
          evidence: `One ${candidate.unit.sku} unit (${candidate.unit.volume} L / ${candidate.unit.weight} kg) fits empty slot ${candidate.slot.id}. Dock rank ${rack.distanceFromDock} → ${candidate.rack.distanceFromDock}.`,
          action:
            'Inspect both slots, then choose the quantity in relocation. This is a one-unit feasibility check; the server rechecks the move.',
          slotIds: [slot.id, candidate.slot.id],
        });
    }
  }
  if (warehouse.pending.length)
    flags.push({
      id: 'waiting',
      type: 'Waiting stock',
      severity: 'watch',
      text: warehouse.pending.length + ' units are waiting for available space.',
      evidence: 'Waiting units are separate from stored inventory and used capacity.',
      action:
        'Review waiting stock in Stock In / Out. The server retries placement after a pick or relocation.',
      slotIds: [],
    });
  return flags;
}
export function csvField(value) {
  let text = String(value ?? '');
  if (/^[\s]*[=+\-@\t\r]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}
export function inventoryCSV(warehouse) {
  const rows = [
    [
      'Warehouse',
      'Rack',
      'Zone',
      'Slot',
      'Bay',
      'Level',
      'Fill %',
      'Capacity L',
      'Used L',
      'Max kg',
      'Used kg',
      'SKUs',
    ],
  ];
  for (const { slot, rack } of slotsOf(warehouse))
    rows.push([
      warehouse.id,
      rack.id,
      rack.zone,
      slot.id,
      slot.bay,
      slot.level,
      fill(slot),
      slot.maxVolume,
      volume(slot),
      slot.maxWeight,
      weight(slot),
      groups(slot.units)
        .map((u) => u.sku + ' × ' + u.count)
        .join('; '),
    ]);
  return '\uFEFF' + rows.map((row) => row.map(csvField).join(',')).join('\r\n');
}
export function exportCSV(warehouse) {
  downloadCSV(inventoryCSV(warehouse), 'OptiVault_' + warehouse.id + '_Inventory.csv');
}
export function downloadCSV(content, filename) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.replace(/[^a-z0-9_.-]/gi, '_');
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
