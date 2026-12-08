const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export function spotlightRect(rect, width, height, clip) {
  const left = Math.max(8, rect.left - 7, clip?.left ?? 0);
  const top = Math.max(8, rect.top - 7, clip?.top ?? 0);
  const right = Math.min(width - 8, rect.right + 7, clip?.right ?? width);
  const bottom = Math.min(height - 8, rect.bottom + 7, clip?.bottom ?? height);
  return right > left && bottom > top
    ? { left, top, width: right - left, height: bottom - top, right, bottom }
    : null;
}
export function coachPosition(target, card, width, height) {
  const gap = 18,
    edge = 12,
    w = Math.min(card.width, width - 24),
    h = Math.min(card.height, height - 24);
  const x = clamp(target.left + (target.width - w) / 2, edge, width - w - edge);
  const y = clamp(target.top + (target.height - h) / 2, edge, height - h - edge);
  const choices = [
    { placement: 'right', left: target.right + gap, top: y },
    { placement: 'left', left: target.left - w - gap, top: y },
    { placement: 'below', left: x, top: target.bottom + gap },
    { placement: 'above', left: x, top: target.top - h - gap },
  ];
  const fit = choices.find(
    (p) =>
      p.left >= edge && p.left + w <= width - edge && p.top >= edge && p.top + h <= height - edge
  );
  return fit
    ? { ...fit, overlap: false }
    : { placement: 'docked', left: edge, top: height - h - edge, overlap: true };
}
