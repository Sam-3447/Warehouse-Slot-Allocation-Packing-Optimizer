export const degrees = (value) => ((value % 360) + 360) % 360;
export const nearestTurn = (current, target) => current + degrees(target - current + 180) - 180;
export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export function sceneColumns(count) {
  return count <= 4 ? Math.max(1, count) : Math.min(6, Math.ceil(Math.sqrt(count * 1.5)));
}
// Project the layout bounds with the same rotation order and perspective as the CSS scene.
// Include crate height; this is a schematic viewport fit, not a physical warehouse measurement.
export function fitScene(width, height, viewWidth, viewHeight, x = 56, z = 328) {
  if (!width || !height || !viewWidth || !viewHeight) return 1;
  const rx = (x * Math.PI) / 180,
    rz = (z * Math.PI) / 180;
  const fits = (scale) => {
    const points = [];
    for (const px of [-width / 2, width / 2])
      for (const py of [-height / 2, height / 2])
        for (const pz of [0, 55]) {
          const a = px * Math.cos(rz) - py * Math.sin(rz);
          const b = px * Math.sin(rz) + py * Math.cos(rz);
          const y = b * Math.cos(rx) - pz * Math.sin(rx);
          const depth = b * Math.sin(rx) + pz * Math.cos(rx);
          const perspective = 1 - (depth * scale) / 1400;
          if (perspective <= 0.1) return false;
          points.push([(a * scale) / perspective, (y * scale) / perspective]);
        }
    return points.every(
      ([a, b]) =>
        Math.abs(a) <= Math.max(60, viewWidth - 60) / 2 &&
        Math.abs(b) <= Math.max(60, viewHeight - 70) / 2
    );
  };
  let low = 0.04,
    high = 1.5;
  for (let step = 0; step < 18; step++) {
    const middle = (low + high) / 2;
    if (fits(middle)) low = middle;
    else high = middle;
  }
  return low;
}
export function hoverPosition(target, card, bounds) {
  const center = target.left + target.width / 2;
  const left = clamp(
    center - card.width / 2,
    bounds.left,
    Math.max(bounds.left, bounds.right - card.width)
  );
  const above = target.top - card.height - 12;
  const placement = above >= bounds.top ? 'above' : 'below';
  const top = clamp(
    placement === 'above' ? above : target.bottom + 12,
    bounds.top,
    Math.max(bounds.top, bounds.bottom - card.height)
  );
  return { left, top, placement, arrow: clamp(center - left, 16, card.width - 16) };
}
export function spatialMatches(rack, slot, search) {
  const text = [
    rack.id,
    rack.name,
    rack.zone,
    slot.id,
    ...slot.units.flatMap((unit) => [unit.sku, unit.name]),
  ]
    .join(' ')
    .toLowerCase();
  return search
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((term) => text.includes(term));
}
