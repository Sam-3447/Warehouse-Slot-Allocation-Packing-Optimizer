const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizeItem,
  quantity,
  accepts,
  allocate,
  buildSlots,
  expand,
} = require('../services/packing');
const item = {
  sku: 'SKU-TEST',
  name: 'Carton',
  l: 10,
  w: 10,
  h: 10,
  weight: 1,
  qty: 2,
  velocity: 'fast',
  fragile: false,
};
test('rejects negative, fractional, non-finite and excessive quantities', () => {
  for (const n of [-1, 0, 1.5, NaN, Infinity, 'invalid', 101])
    assert.throws(() => quantity(n), { status: 400 });
});
test('validates dimensions and weight without replacing zero with defaults', () => {
  for (const property of ['l', 'w', 'h', 'weight'])
    for (const value of [0, -1, Infinity, 'bad'])
      assert.throws(() => normalizeItem({ ...item, [property]: value }), { status: 400 });
  assert.throws(() => normalizeItem({ ...item, fragile: 'false' }), { status: 400 });
});
test('fast movers prefer dock and obey volume and weight', () => {
  const slots = buildSlots('WH-TEST', 32),
    input = normalizeItem(item);
  const result = allocate(slots, expand(input));
  assert.equal(result.placed.length, 2);
  assert.ok(result.placed.every((p) => p.slotId.startsWith('R01-')));
  assert.equal(
    accepts({ maxVolume: 1, maxWeight: 1, units: [] }, { volume: 2, weight: 0.1 }),
    'Insufficient volume'
  );
});
test('fragile units each require a dedicated slot', () => {
  const slots = buildSlots('WH-TEST', 8),
    input = normalizeItem({ ...item, fragile: true, qty: 3 });
  allocate(slots, expand(input));
  assert.equal(slots.filter((s) => s.units.length).length, 3);
  assert.ok(slots.every((s) => s.units.length <= 1));
});
test('slot provisioning honors requested capacity exactly', () => {
  for (const count of [8, 24, 32, 400, 512])
    assert.equal(buildSlots('WH-TEST', count).length, count);
  for (const count of [7, 9, 513])
    assert.throws(() => buildSlots('WH-TEST', count), { status: 400 });
});
