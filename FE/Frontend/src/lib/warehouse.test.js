import { describe, it, expect } from 'vitest';
import { inventoryCSV, csvField, stats, groups } from './warehouse';
const warehouse = {
  id: 'WH-TEST',
  racks: [
    {
      id: 'A',
      zone: 'Cold, dry',
      slots: [
        {
          id: 'A-01-1',
          bay: 1,
          level: 1,
          maxVolume: 100,
          maxWeight: 100,
          units: [
            { sku: 'SKU-1', volume: 10, weight: 2 },
            { sku: 'SKU-1', volume: 10, weight: 2 },
          ],
        },
      ],
    },
  ],
  pending: [],
};
describe('warehouse projections', () => {
  it('calculates utilization and groups units without mutating data', () => {
    expect(stats(warehouse).capacityUsed).toBe(20);
    expect(groups(warehouse.racks[0].slots[0].units)[0].count).toBe(2);
    expect(warehouse.racks[0].slots[0].units).toHaveLength(2);
  });
  it('quotes CSV commas, quotes and newlines and neutralizes formulas', () => {
    expect(csvField('A,"B"')).toBe('"A,""B"""');
    expect(csvField('=1+1')).toBe('"\'=1+1"');
    expect(csvField(' @SUM(1)')).toBe('"\' @SUM(1)"');
    expect(inventoryCSV(warehouse)).toContain('"Cold, dry"');
  });
});
