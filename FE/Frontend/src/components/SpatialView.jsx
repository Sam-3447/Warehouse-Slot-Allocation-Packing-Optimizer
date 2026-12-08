import {
  memo,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Link, useLocation } from 'react-router-dom';
import { fill, shade, exportCSV, stats } from '../lib/warehouse';
import { degrees, fitScene, sceneColumns, spatialMatches, clamp } from '../lib/spatial';
import useSpatialCamera from '../lib/useSpatialCamera';
import SpatialHoverCard from './SpatialHoverCard';
import '../styles/spatial-workspace.css';
const presets = [
  ['Isometric', 56, 328],
  ['Top', 0, 0],
  ['Side', 70, 0],
  ['Front', 70, 270],
];
export default function SpatialView({
  warehouse,
  onInspect,
  fullscreen = false,
  onRefresh,
  updatedAt,
  stale = false,
  paused = false,
  readonly = false,
  notice = '',
  touring = false,
}) {
  const location = useLocation(),
    tooltipId = useId(),
    hintId = useId();
  const [hover, setHover] = useState(null),
    [rackId, setRackId] = useState('all'),
    [search, setSearch] = useState(''),
    [exportError, setExportError] = useState('');
  const viewport = useRef(null),
    stage = useRef(null),
    drag = useRef(null),
    suppressClick = useRef(false),
    pointers = useRef(new Map()),
    pinch = useRef(null);
  const { camera, current, move, stop, toggleSpin, spinning, animating, reduced } =
    useSpatialCamera(paused || touring);
  const summary = useMemo(() => stats(warehouse), [warehouse]);
  const racks = useMemo(
    () =>
      [...warehouse.racks].sort(
        (a, b) => a.distanceFromDock - b.distanceFromDock || a.id.localeCompare(b.id)
      ),
    [warehouse]
  );
  const visibleRacks = racks.filter((rack) => rackId === 'all' || rack.id === rackId);
  const entries = visibleRacks.flatMap((rack) => rack.slots.map((slot) => ({ rack, slot })));
  const matches = entries.filter(({ rack, slot }) => spatialMatches(rack, slot, search));
  const layoutKey = visibleRacks.map((rack) => rack.id + ':' + rack.slots.length).join('|');
  const fit = useCallback(
    (immediate = false) => {
      const model = stage.current,
        view = viewport.current;
      if (!model || !view) return;
      move(
        {
          scale: fitScene(
            model.offsetWidth,
            model.offsetHeight,
            view.clientWidth,
            view.clientHeight,
            current.current.x,
            current.current.z
          ),
        },
        immediate
      );
    },
    [current, move]
  );
  useLayoutEffect(() => {
    fit(true);
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => fit(true));
    if (viewport.current) observer.observe(viewport.current);
    return () => observer.disconnect();
  }, [layoutKey, fullscreen, fit]);
  useEffect(() => {
    setHover(null);
  }, [rackId, search, paused]);
  useEffect(() => {
    if (rackId !== 'all' && !racks.some((rack) => rack.id === rackId)) setRackId('all');
  }, [racks, rackId]);
  const clearHover = useCallback(() => setHover(null), []);
  const showHover = useCallback(
    (rack, slot, anchor) => {
      if (!paused && !drag.current?.moved && pointers.current.size < 2)
        setHover({ rackId: rack.id, slotId: slot?.id, anchor });
    },
    [paused]
  );
  const inspect = useCallback(
    (id) => {
      stop();
      setHover(null);
      onInspect(id);
    },
    [onInspect, stop]
  );
  const hoverRack = warehouse.racks.find((rack) => rack.id === hover?.rackId);
  const zoom = useCallback(
    (factor, immediate = false) =>
      move({ scale: clamp(current.current.scale * factor, 0.04, 3) }, immediate),
    [current, move]
  );
  const preset = useCallback(
    (x, z) => {
      setHover(null);
      move({ x, z });
    },
    [move]
  );
  const reset = useCallback(() => {
    setHover(null);
    const model = stage.current,
      view = viewport.current;
    move({
      x: 56,
      z: 328,
      scale:
        model && view
          ? fitScene(model.offsetWidth, model.offsetHeight, view.clientWidth, view.clientHeight)
          : 1,
    });
  }, [move]);
  useEffect(() => {
    const view = viewport.current;
    if (!view) return;
    const wheel = (event) => {
      if (paused || event.ctrlKey || event.metaKey) return;
      // Embedded scenes consume the wheel after focus, preserving ordinary page scrolling.
      if (!fullscreen && !view.contains(document.activeElement)) return;
      event.preventDefault();
      zoom(event.deltaY < 0 ? 1.06 : 1 / 1.06, true);
    };
    view.addEventListener('wheel', wheel, { passive: false });
    return () => view.removeEventListener('wheel', wheel);
  }, [fullscreen, paused, zoom]);
  function keyboard(event) {
    if (paused || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Escape') {
      clearHover();
      return;
    }
    if (event.target?.closest('input,textarea,select,button,a,[contenteditable="true"]')) return;
    const chosen = presets[Number(event.key) - 1];
    if (chosen) {
      event.preventDefault();
      preset(chosen[1], chosen[2]);
    }
    if (event.code === 'Space') {
      event.preventDefault();
      toggleSpin();
    }
    if (['+', '=', '-'].includes(event.key)) {
      event.preventDefault();
      zoom(event.key === '-' ? 1 / 1.2 : 1.2);
    }
    if (event.key.toLowerCase() === 'r') {
      event.preventDefault();
      reset();
    }
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
      event.preventDefault();
      move({
        z:
          current.current.z + (event.key === 'ArrowLeft' ? -8 : event.key === 'ArrowRight' ? 8 : 0),
        x: clamp(
          current.current.x + (event.key === 'ArrowUp' ? -6 : event.key === 'ArrowDown' ? 6 : 0),
          0,
          88
        ),
      });
    }
  }
  function pointerDown(event) {
    if (paused || event.button !== 0) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 2) {
      const points = [...pointers.current.values()];
      pinch.current = {
        distance: Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y),
        scale: current.current.scale,
      };
      suppressClick.current = true;
      drag.current = null;
      stop();
      clearHover();
      for (const id of pointers.current.keys()) event.currentTarget.setPointerCapture?.(id);
      return;
    }
    if (pointers.current.size > 2) return;
    suppressClick.current = false;
    drag.current = {
      x: event.clientX,
      y: event.clientY,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
    };
  }
  function pointerMove(event) {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pinch.current && pointers.current.size >= 2) {
      const points = [...pointers.current.values()];
      const distance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
      if (pinch.current.distance > 0)
        move(
          { scale: clamp((pinch.current.scale * distance) / pinch.current.distance, 0.04, 3) },
          true
        );
      return;
    }
    if (!drag.current) return;
    const active = drag.current;
    if (!active.moved) {
      if (Math.hypot(event.clientX - active.startX, event.clientY - active.startY) < 5) return;
      active.moved = true;
      stop();
      clearHover();
      event.currentTarget.focus({ preventScroll: true });
      event.currentTarget.setPointerCapture?.(event.pointerId);
    }
    move(
      {
        x: clamp(current.current.x - (event.clientY - active.y) * 0.4, 0, 88),
        z: current.current.z + (event.clientX - active.x) * 0.45,
      },
      true
    );
    active.x = event.clientX;
    active.y = event.clientY;
  }
  function pointerUp(event) {
    if (drag.current?.moved || pinch.current) suppressClick.current = true;
    pointers.current.delete(event.pointerId);
    drag.current = null;
    if (pointers.current.size < 2) pinch.current = null;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  }
  function download() {
    try {
      exportCSV(warehouse);
      setExportError('');
    } catch {
      setExportError('CSV download failed. Please try again.');
    }
  }
  const actions = (
    <>
      <button className="sw-button" onClick={download}>
        Export CSV ↓
      </button>
      {onRefresh && (
        <button className="sw-button" onClick={onRefresh}>
          Refresh ↻
        </button>
      )}
      {fullscreen && (
        <Link
          className="sw-button sw-primary"
          to={'/warehouses/' + warehouse.id + location.search + location.hash}
          state={location.state}
        >
          ← Floor Plan
        </Link>
      )}
    </>
  );
  return (
    <section
      className={
        'react-spatial spatial-workspace ' +
        (fullscreen ? 'studio-layout react-spatial-full' : 'sw-embedded')
      }
      aria-label="3D warehouse workspace"
      onKeyDown={keyboard}
    >
      <header className="sw-header">
        <div className="sw-identity">
          <span className="sw-mark" aria-hidden="true">
            O
          </span>
          <div>
            <p className="sw-eyebrow">OPTIVAULT / SPATIAL WORKSPACE</p>
            <h2 title={warehouse.name}>{warehouse.name}</h2>
            <p>
              {warehouse.sector} · {readonly ? 'Read-only oversight' : 'Supervisor view'}
            </p>
          </div>
        </div>
        <div className="sw-actions">{actions}</div>
      </header>
      <div className="sw-tools">
        <label>
          Find stock or slot
          <input
            data-ob-tour="3d-search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="SKU, product, rack or slot"
          />
        </label>
        <label>
          Show rack
          <select data-ob-tour="3d-rack" value={rackId} onChange={(e) => setRackId(e.target.value)}>
            <option value="all">All racks ({racks.length})</option>
            {racks.map((rack) => (
              <option key={rack.id} value={rack.id}>
                {rack.name} · {rack.zone}
              </option>
            ))}
          </select>
        </label>
        <label>
          Inspect matching slot
          <select
            data-ob-tour="3d-inspect"
            value=""
            disabled={!matches.length || paused}
            onChange={(e) => {
              if (e.target.value) inspect(e.target.value);
            }}
          >
            <option value="">Choose slot ({matches.length})</option>
            {matches.map(({ slot, rack }) => (
              <option key={slot.id} value={slot.id}>
                {slot.id} · {rack.name} · {slot.units.length} units
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="sw-status">
        <span>
          {summary.capacityUsed}% warehouse volume · {summary.emptySlots}/{summary.totalSlots} slots
          empty · {summary.pending} waiting
        </span>
        <span>
          {stale ? 'Update delayed · ' : ''}
          {updatedAt
            ? 'Snapshot ' +
              new Date(updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            : 'Current warehouse snapshot'}
        </span>
      </div>
      {exportError && (
        <p className="sw-notice" role="alert">
          {exportError}
        </p>
      )}
      {notice && (
        <p className="sw-notice sw-saved" role="status">
          {notice}
        </p>
      )}
      {stale && (
        <p className="sw-notice" role="status">
          Showing the last available snapshot. Use Refresh to try again.
        </p>
      )}
      <div
        ref={viewport}
        role="region"
        aria-label="3D warehouse viewport"
        aria-describedby={hintId}
        tabIndex={0}
        className="stage-wrap react-viewport sw-viewport"
        onPointerDown={pointerDown}
        onPointerMove={pointerMove}
        onPointerUp={pointerUp}
        onPointerCancel={pointerUp}
        onLostPointerCapture={(event) => {
          if (pointers.current.has(event.pointerId)) pointerUp(event);
        }}
        onClickCapture={(event) => {
          if (suppressClick.current && event.detail > 0) {
            event.preventDefault();
            event.stopPropagation();
            suppressClick.current = false;
          }
        }}
        onMouseLeave={clearHover}
      >
        {!entries.length ? (
          <div className="sw-scene-empty">
            <h3>No storage slots configured</h3>
            <p>Return to the floor plan to review this warehouse.</p>
          </div>
        ) : (
          <div
            ref={stage}
            className="stage no-transition sw-stage"
            data-camera-motion={animating ? 'transition' : spinning ? 'spin' : 'idle'}
            style={{
              '--camera-x': camera.x + 'deg',
              '--camera-z': camera.z + 'deg',
              '--rack-columns': sceneColumns(visibleRacks.length),
              '--rack-rows': Math.ceil(visibleRacks.length / sceneColumns(visibleRacks.length)),
              transform: `scale(${camera.scale}) rotateX(${camera.x}deg) rotateZ(${camera.z}deg)`,
            }}
          >
            <div className="dock-strip">
              <span>INBOUND DOCK</span>
            </div>
            {visibleRacks.map((rack) => (
              <Rack3D
                key={rack.id}
                rack={rack}
                onInspect={inspect}
                onHover={showHover}
                onClear={clearHover}
                tooltipId={tooltipId}
                describedSlot={hover?.slotId}
                search={search}
              />
            ))}
          </div>
        )}
        {search && (
          <div className="sw-search-result" role="status">
            {matches.length} matching slots · {entries.length} shown
            <button onClick={() => setSearch('')}>Clear search</button>
          </div>
        )}
        <div className="sw-scene-caption">SCHEMATIC LAYOUT · RACKS ORDERED BY DOCK RANK</div>
      </div>
      <div className="sw-camera" data-ob-tour="3d-camera" role="group" aria-label="Camera controls">
        <div className="sw-presets">
          <button
            data-ob-tour="3d-spin"
            className={'sw-button sw-spin ' + (spinning ? 'is-active' : '')}
            aria-pressed={spinning}
            disabled={reduced || paused}
            title={
              reduced
                ? 'Continuous rotation is disabled for reduced motion'
                : 'Toggle continuous rotation (Space)'
            }
            onClick={toggleSpin}
          >
            {spinning ? 'Stop spin' : '360° Spin'}
          </button>
          {presets.map(([name, x, z]) => (
            <button
              className="sw-button"
              key={name}
              data-ob-tour={name === 'Top' ? '3d-top' : undefined}
              aria-pressed={
                !spinning && Math.abs(camera.x - x) < 0.1 && Math.abs(degrees(camera.z) - z) < 0.1
              }
              disabled={paused}
              onClick={() => preset(x, z)}
            >
              {name}
            </button>
          ))}
        </div>
        <label className="sw-angle">
          Angle
          <input
            aria-label="View angle"
            type="range"
            min="0"
            max="359"
            value={Math.round(degrees(camera.z)) % 360}
            disabled={paused}
            onChange={(e) => move({ z: Number(e.target.value) }, true)}
          />
          <output>{Math.round(degrees(camera.z)) % 360}°</output>
        </label>
        <div className="sw-zoom">
          <button
            className="sw-button"
            aria-label="Zoom out"
            disabled={paused || camera.scale <= 0.04001}
            onClick={() => zoom(1 / 1.2)}
          >
            −
          </button>
          <output aria-label="Zoom level">{Math.round(camera.scale * 100)}%</output>
          <button
            className="sw-button"
            aria-label="Zoom in"
            disabled={paused || camera.scale >= 2.999}
            onClick={() => zoom(1.2)}
          >
            +
          </button>
          <button
            className="sw-button sw-fit"
            data-ob-tour="3d-fit"
            disabled={paused}
            onClick={reset}
          >
            Fit view
          </button>
        </div>
      </div>
      <div className="sw-footer">
        <div className="sw-legend" aria-label="Slot volume legend">
          <span>
            <i className="vacant" />
            Empty
          </span>
          <span>
            <i className="low" />
            &lt;40%
          </span>
          <span>
            <i className="mid" />
            40–84%
          </span>
          <span>
            <i className="high" />
            ≥85%
          </span>
          <span>
            <i className="sw-weight-key" />
            Weight ≥85%
          </span>
        </div>
        <p id={hintId}>
          {reduced ? 'Reduced motion · ' : ''}Drag to orbit · Pinch or use +/− to zoom · Tap a slot
          to inspect
          <span className="sw-desktop-hint">
            {' '}
            · Focus canvas: arrows rotate, Space spins, 1–4 presets, R fits
          </span>
        </p>
      </div>
      {!paused && hoverRack && hover?.anchor?.isConnected && (
        <SpatialHoverCard
          id={tooltipId}
          rack={hoverRack}
          slot={hoverRack.slots.find((slot) => slot.id === hover.slotId)}
          anchor={hover.anchor}
          viewport={viewport}
        />
      )}
    </section>
  );
}
const Rack3D = memo(function Rack3D({
  rack,
  onInspect,
  onHover,
  onClear,
  tooltipId,
  describedSlot,
  search,
}) {
  return (
    <div
      className="rack3d"
      onMouseEnter={(e) => onHover(rack, undefined, e.currentTarget)}
      onMouseLeave={onClear}
    >
      <div className="rack-header-3d">
        <span className="rack-title">{rack.id}</span>
        <span className="rack-zone-badge">{rack.zone}</span>
      </div>
      <div className="bays">
        {rack.slots.map((slot) => {
          const percent = fill(slot),
            occupied = slot.units.length > 0,
            heavy =
              slot.maxWeight > 0 &&
              slot.units.reduce((sum, u) => sum + u.weight, 0) / slot.maxWeight >= 0.85;
          const match = spatialMatches(rack, slot, search),
            height = occupied ? 5 + clamp(percent, 0, 100) * 0.32 : 0;
          return (
            <button
              type="button"
              key={slot.id}
              className={
                'box3 ' +
                (occupied ? shade(percent) : 'vacant') +
                (search ? (match ? ' sw-match' : ' sw-dim') : '') +
                (heavy ? ' sw-heavy' : '')
              }
              style={{ '--h': height + 'px' }}
              aria-label={
                slot.id +
                ', ' +
                (slot.maxVolume > 0 ? percent + ' percent full' : 'volume capacity not set') +
                '. Inspect slot'
              }
              aria-describedby={describedSlot === slot.id ? tooltipId : undefined}
              onMouseEnter={(e) => onHover(rack, slot, e.currentTarget)}
              onMouseLeave={(e) => {
                const node = e.currentTarget.closest('.rack3d');
                if (e.relatedTarget instanceof Node && node.contains(e.relatedTarget))
                  onHover(rack, undefined, node);
                else onClear();
              }}
              onFocus={(e) => onHover(rack, slot, e.currentTarget)}
              onBlur={onClear}
              onClick={() => onInspect(slot.id)}
            >
              <span className="floorpad">
                <span className="slot-mini-label">{slot.id}</span>
              </span>
              <span className="wall-s" />
              <span className="wall-e" />
              <span className="wall-n" />
              <span className="wall-w" />
              <span className="top" />
              {heavy && (
                <span className="sw-heavy-mark" aria-hidden="true">
                  !
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
});
