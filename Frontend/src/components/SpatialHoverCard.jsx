import { memo, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { groups, volume, weight } from '../lib/warehouse';
import { hoverPosition } from '../lib/spatial';
import { reportNumber, reportPercent } from '../lib/reports';

function SpatialHoverCard({ id, rack, slot, anchor, viewport }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    let frame;
    const position = () => {
      const card = ref.current;
      if (!card || !anchor.isConnected) return;
      const target = anchor.getBoundingClientRect();
      const view = viewport.current?.getBoundingClientRect();
      const visible =
        !view ||
        (target.bottom > view.top &&
          target.top < view.bottom &&
          target.right > view.left &&
          target.left < view.right);
      card.style.visibility = visible ? 'visible' : 'hidden';
      const size = card.getBoundingClientRect();
      const { left, top, placement, arrow } = hoverPosition(target, size, {
        left: Math.max(12, view?.left + 8 || 12),
        right: Math.min(innerWidth - 12, view?.right - 8 || innerWidth - 12),
        top: 12,
        bottom: innerHeight - 12,
      });
      card.style.left = Math.round(left) + 'px';
      card.style.top = Math.round(top) + 'px';
      card.style.setProperty('--anchor-x', arrow + 'px');
      card.dataset.placement = placement;
      // Read the projected position each frame so the card follows CSS camera transitions too.
      frame = requestAnimationFrame(position);
    };
    position();
    return () => cancelAnimationFrame(frame);
  }, [anchor, viewport]);

  const slots = slot ? [slot] : rack.slots;
  const units = slots.flatMap((s) => s.units);
  const used = slots.reduce((n, s) => n + volume(s), 0);
  const capacity = slots.reduce((n, s) => n + s.maxVolume, 0);
  const load = slots.reduce((n, s) => n + weight(s), 0);
  const maxWeight = slots.reduce((n, s) => n + s.maxWeight, 0);
  const percent = capacity ? Math.round((used / capacity) * 100) : 0;
  const weightPercent = maxWeight ? Math.round((load / maxWeight) * 100) : 0;
  const items = groups(units);
  const tone = percent >= 85 ? 'bad' : percent >= 40 ? 'mid' : 'good';
  return createPortal(
    <div id={id} ref={ref} role="tooltip" className="spatial-3d-tooltip visible spatial-hover-card">
      <div className="tip-head">
        <span className="tip-id">{slot?.id || rack.name}</span>
        <span className={'tip-badge ' + tone}>
          {units.length ? reportPercent(used, capacity) + (capacity ? ' full' : '') : 'Empty'}
        </span>
      </div>
      <div className="tip-meta">
        <b>{rack.name}</b> · <span className="tip-zone">{rack.zone}</span>
        <br />
        {slot
          ? 'Bay ' + slot.bay + ' · Level ' + slot.level
          : slots.length + ' slots · Dock rank ' + rack.distanceFromDock}
      </div>
      <div className="tip-bars">
        <div className="tip-bar-row">
          <span>Volume fill</span>
          <b>
            {reportNumber(used)} / {reportNumber(capacity)} L
          </b>
        </div>
        <div className="tip-bar">
          <i className={tone} style={{ width: Math.min(100, percent) + '%' }} />
        </div>
        <div className="tip-bar-row spatial-weight-row">
          <span>Weight load</span>
          <b>
            {reportNumber(load)} / {reportNumber(maxWeight)} kg
          </b>
        </div>
        <div className="tip-bar">
          <i
            className={weightPercent >= 85 ? 'bad' : 'good'}
            style={{ width: Math.min(100, weightPercent) + '%' }}
          />
        </div>
      </div>
      <div className="sw-hover-summary">
        {units.length} units · {items.length} SKUs
        {maxWeight > 0 && load / maxWeight >= 0.85 ? ' · Weight ≥85%' : ''}
      </div>
      <div className="tip-contents">
        {items.length ? (
          <>
            {items.slice(0, 2).map((u) => (
              <div className="tip-item" key={u.sku}>
                <b>{u.sku}</b>
                <span>
                  ×{u.count}
                  {units.some((unit) => unit.sku === u.sku && unit.fragile) ? ' · FRAGILE' : ''}
                </span>
              </div>
            ))}
            {items.length > 2 && (
              <div className="spatial-more-items">
                +{items.length - 2} more SKUs · Select a slot for details
              </div>
            )}
          </>
        ) : (
          <div className="tip-empty">Position is open for inbound stock.</div>
        )}
      </div>
    </div>,
    document.body
  );
}
export default memo(SpatialHoverCard);
