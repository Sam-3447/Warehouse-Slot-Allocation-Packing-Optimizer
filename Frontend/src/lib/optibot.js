const tip = (pane, target, title, text, benefit, extra = {}) => ({
  pane,
  target,
  title,
  text,
  benefit,
  ...extra,
});
export const sectionNames = {
  floor: 'Floor',
  stock: 'Stock In / Out',
  optimizer: 'Optimizer',
  reports: 'Reports',
  threed: '3D View',
  inspection: 'Slot inspector',
};
const capacity = tip(
  'floor',
  'floor-summary',
  'Know your available capacity',
  'Compare used space, empty slots and waiting units. Waiting stock is recorded but has no storage location yet.',
  'Helps your team decide whether incoming stock can be accommodated or space needs freeing.'
);
const location = tip(
  'floor',
  'floor-slot',
  'Verify stock at its location',
  'Open a slot to check its SKUs, quantities and remaining volume and weight capacity.',
  'Helps staff locate the right stock and check a storage position before a pick or move.',
  { fallback: 'floor-empty' }
);
const receipt = tip(
  'stock',
  'receive-title',
  'Receive and place incoming stock',
  'Receiving allocates units to suitable slots. Pick and relocate record stock leaving a slot or moving within this warehouse.',
  'Keeps your company’s recorded stock quantities and storage locations up to date.'
);
const handling = tip(
  'stock',
  'receive-fragile',
  'Respect storage requirements',
  'Allocation checks size and weight. Pick velocity favours dock proximity; fragile units need separate empty slots.',
  'Helps choose storage that respects capacity and handling needs, with frequently picked goods nearer the dock.'
);
const allocation = tip(
  'stock',
  'receive-submit',
  'Allocate the incoming batch',
  'Check the unit details and quantity, then use Allocate stock to save the receipt and select suitable locations.',
  'Records where new units are stored so the warehouse team can find them for later picks.'
);
const waiting = tip(
  'stock',
  'waiting-stock',
  'Resolve stock waiting for space',
  'Units that cannot fit remain in this queue. A pick or relocation retries their placement automatically.',
  'Keeps unplaced stock visible so your team can plan which space to free next.'
);
const finding = tip(
  'optimizer',
  'optimizer-finding',
  'Act on warehouse findings',
  'Review capacity, handling or pick-proximity findings, then inspect the linked stock before deciding on a change.',
  'Helps supervisors prioritise storage problems using evidence from the current warehouse snapshot.',
  { fallback: 'optimizer-empty' }
);
const reportOverview = tip(
  'reports',
  'reports-tabs',
  'Review stock and movement records',
  'Inventory shows current stock, Capacity compares locations, and Movement history shows saved operations.',
  'Gives your company a shared record for stock checks, space planning and reviewing warehouse activity.',
  { reportView: 'inventory' }
);
const inspect3d = tip(
  'threed',
  '3d-inspect',
  'Inspect stock from the 3D map',
  'Choose a matching slot here, or select its box in the scene, to check its stock and storage limits.',
  'Helps staff connect a location in the schematic warehouse map with its recorded inventory.'
);
export const guideTopics = {
  overview: {
    title: 'Warehouse essentials',
    steps: [capacity, receipt, finding, reportOverview, inspect3d],
  },
  floor: { title: 'Capacity and stock locations', steps: [capacity, location] },
  receive: { title: 'Receiving and allocation', steps: [handling, allocation, waiting] },
  pick: {
    title: 'Picking stock out',
    steps: [
      tip(
        'stock',
        'movement-source',
        'Identify the stock leaving storage',
        'Choose the source slot, its SKU and a quantity within availability. Picking needs no destination.',
        'Helps the team remove the intended units from the correct recorded location.',
        { mode: 'pick' }
      ),
      tip(
        'stock',
        'movement-submit',
        'Record the completed pick',
        'Submit Pick stock when ready. This removes the selected units and may allocate waiting stock into freed space.',
        'Keeps recorded availability aligned with stock leaving storage and makes freed capacity usable.',
        { mode: 'pick' }
      ),
    ],
  },
  relocate: {
    title: 'Relocating stock',
    steps: [
      tip(
        'stock',
        'movement-destination',
        'Choose a suitable new location',
        'Select the source, SKU and quantity, then a different destination. Unavailable choices explain capacity or handling restrictions.',
        'Helps reorganise stored stock while respecting the destination’s volume, weight and fragility limits.',
        { mode: 'transfer' }
      ),
      tip(
        'stock',
        'movement-submit',
        'Record the relocation',
        'Submit Relocate stock when ready. The server rechecks the move; freed space can receive waiting units.',
        'Updates the stock’s recorded location so the next operator knows where to find it.',
        { mode: 'transfer' }
      ),
    ],
  },
  optimizer: {
    title: 'Storage problems and priorities',
    steps: [
      tip(
        'optimizer',
        'optimizer-filter',
        'Focus on an operational problem',
        'Choose capacity, handling, pick proximity or waiting-stock findings to review a specific concern.',
        'Helps supervisors focus their inspection on the warehouse issue they need to resolve.'
      ),
      finding,
    ],
  },
  reports: {
    title: 'Stock, capacity and traceability',
    steps: [
      reportOverview,
      tip(
        'reports',
        'capacity-group',
        'Compare capacity across racks or zones',
        'Group capacity by rack or zone. Compare volume and weight separately; waiting stock does not occupy slot capacity.',
        'Helps your company identify crowded areas and available space when planning storage.',
        { reportView: 'capacity' }
      ),
      tip(
        'reports',
        'history-filters',
        'Trace saved stock movements',
        'Review loaded receipts, picks and relocations by SKU, type or date. CSV exports the matching loaded records.',
        'Helps investigate quantity or location changes and share a record of warehouse activity.',
        { reportView: 'history' }
      ),
    ],
  },
  threed: {
    title: 'Visual warehouse inspection',
    steps: [
      tip(
        'threed',
        '3d-rack',
        'Focus your visual inspection',
        'Choose a rack and search for stock in the schematic map. Camera controls help you examine its storage positions.',
        'Helps staff orient themselves and narrow an inspection to the relevant warehouse area.'
      ),
      inspect3d,
    ],
  },
  inspection: {
    title: 'Check and act on this slot',
    steps: [
      tip(
        'inspection',
        'slot-capacity',
        'Check both storage limits',
        'Review litres and kilograms separately. Free volume alone does not mean the selected stock will fit.',
        'Helps avoid assigning stock beyond a location’s configured volume or weight capacity.'
      ),
      tip(
        'inspection',
        'slot-stock',
        'Verify the stock recorded here',
        'Stock is grouped by SKU with quantities, volume and weight totals. Confirm the intended product before acting.',
        'Helps staff check availability and distinguish different products sharing a storage location.',
        { fallback: 'slot-empty' }
      ),
      tip(
        'inspection',
        'slot-pick',
        'Pick units out of this slot',
        'Choose the SKU and quantity, then use Quick pick SKU after closing the guide. No destination is needed.',
        'Records stock leaving this location and frees capacity that waiting units may use.',
        { occupied: true }
      ),
      tip(
        'inspection',
        'slot-transfer',
        'Move stock to a suitable slot',
        'Choose a compatible destination and use Relocate stock after closing the guide to record the move.',
        'Helps reorganise storage while keeping the stock’s recorded location accurate for the next operator.',
        { occupied: true }
      ),
    ],
  },
};
export const contextTopic = {
  floor: 'floor',
  stock: 'receive',
  optimizer: 'optimizer',
  reports: 'reports',
  threed: 'threed',
};
export function readGuide(key) {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) || 'null');
    return value &&
      value.topic !== 'inspection' &&
      Object.hasOwn(guideTopics, value.topic) &&
      Number.isInteger(value.index) &&
      value.index >= 0 &&
      value.index < guideTopics[value.topic].steps.length
      ? { topic: value.topic, index: value.index }
      : null;
  } catch {
    return null;
  }
}
