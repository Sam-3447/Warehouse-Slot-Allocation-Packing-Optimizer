import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import SpatialView from './SpatialView';
import { fitScene, hoverPosition, nearestTurn, sceneColumns } from '../lib/spatial';

const warehouse = {
  id: 'WH-SPATIAL',
  name: 'Spatial test',
  sector: 'Mohali',
  pending: [],
  racks: [
    {
      id: 'A',
      name: 'Rack A',
      zone: 'Fast-pick',
      distanceFromDock: 1,
      slots: [
        {
          id: 'A-01-1',
          bay: 1,
          level: 1,
          maxVolume: 800,
          maxWeight: 400,
          units: [{ sku: 'SKU-X', name: 'Test stock', volume: 80, weight: 14 }],
        },
      ],
    },
  ],
};
let frames, sequence;
beforeEach(() => {
  frames = new Map();
  sequence = 0;
  vi.stubGlobal(
    'PointerEvent',
    class extends MouseEvent {
      constructor(type, options = {}) {
        super(type, options);
        Object.defineProperty(this, 'pointerId', { value: options.pointerId ?? 1 });
      }
    }
  );
  vi.stubGlobal(
    'requestAnimationFrame',
    vi.fn((callback) => {
      frames.set(++sequence, callback);
      return sequence;
    })
  );
  vi.stubGlobal(
    'cancelAnimationFrame',
    vi.fn((id) => frames.delete(id))
  );
});
function frame(time) {
  const pending = [...frames.values()];
  frames.clear();
  act(() => pending.forEach((callback) => callback(time)));
}
function mount(props = {}) {
  const inspect = vi.fn();
  const view = render(
    <MemoryRouter>
      <SpatialView warehouse={warehouse} onInspect={inspect} fullscreen {...props} />
    </MemoryRouter>
  );
  return { ...view, inspect, stage: view.container.querySelector('.stage') };
}
it('starts and stops continuous rotation without jumping back at 360 degrees', () => {
  const { stage } = mount();
  fireEvent.change(screen.getByRole('slider', { name: 'View angle' }), {
    target: { value: '359' },
  });
  fireEvent.click(screen.getByRole('button', { name: '360° Spin' }));
  expect(screen.getByRole('button', { name: 'Stop spin' })).toHaveAttribute('aria-pressed', 'true');
  frame(0);
  frame(50);
  frame(100);
  expect(stage.style.transform).toContain('rotateZ(361deg)');
  fireEvent.click(screen.getByRole('button', { name: 'Stop spin' }));
  frame(150);
  expect(stage.style.transform).toContain('rotateZ(361deg)');
  expect(screen.getByRole('button', { name: '360° Spin' })).toHaveAttribute(
    'aria-pressed',
    'false'
  );
});
it('animates camera presets along the shortest turn through actual intermediate frames', () => {
  const { stage } = mount();
  fireEvent.change(screen.getByRole('slider', { name: 'View angle' }), {
    target: { value: '359' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Top', exact: true }));
  expect(stage.dataset.cameraMotion).toBe('transition');
  frame(0);
  frame(325);
  expect(stage.style.transform).toContain('rotateX(7deg)');
  expect(stage.style.transform).toContain('rotateZ(359.875deg)');
  frame(650);
  expect(stage.style.transform).toContain('rotateX(0deg) rotateZ(360deg)');
  expect(stage.dataset.cameraMotion).toBe('idle');
  fireEvent.click(screen.getByRole('button', { name: 'Front', exact: true }));
  frame(700);
  frame(1350);
  expect(stage.style.transform).toContain('rotateX(70deg) rotateZ(270deg)');
});
it('shows slot and rack hover details near their anchors and clears them when inspecting', () => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () {
    return this.classList.contains('react-viewport')
      ? new DOMRect(0, 0, 1280, 720)
      : new DOMRect(400, 300, 100, 60);
  });
  const { container, inspect } = mount();
  fireEvent.mouseEnter(container.querySelector('.rack3d'));
  expect(screen.getByRole('tooltip')).toHaveTextContent('1 slots');
  const slot = screen.getByRole('button', { name: /A-01-1, 10 percent full/ });
  fireEvent.focus(slot);
  expect(screen.getByRole('tooltip')).toHaveTextContent('A-01-1');
  expect(screen.getByRole('tooltip')).toHaveTextContent('SKU-X');
  expect(slot).toHaveAttribute('aria-describedby', screen.getByRole('tooltip').id);
  fireEvent.click(slot);
  expect(inspect).toHaveBeenCalledExactlyOnceWith('A-01-1');
  expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
});
it('retargets an unfinished preset from its displayed position and stops on direct drag', () => {
  const { stage, inspect } = mount();
  fireEvent.click(screen.getByRole('button', { name: 'Top', exact: true }));
  frame(0);
  frame(200);
  const midway = stage.style.transform;
  fireEvent.click(screen.getByRole('button', { name: 'Side', exact: true }));
  frame(210);
  expect(stage.style.transform).toBe(midway);
  frame(300);
  const canvas = screen.getByRole('region', { name: '3D warehouse viewport' });
  fireEvent.pointerDown(canvas, { pointerId: 1, button: 0, clientX: 100, clientY: 100 });
  fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 120, clientY: 110 });
  const afterDrag = stage.style.transform;
  frame(1000);
  expect(stage.style.transform).toBe(afterDrag);
  expect(canvas).toHaveFocus();
  fireEvent.pointerUp(canvas, { pointerId: 1 });
  const slot = screen.getByRole('button', { name: /A-01-1, 10 percent full/ });
  fireEvent.click(slot, { detail: 1 });
  expect(inspect).not.toHaveBeenCalled();
  fireEvent.pointerDown(slot, { pointerId: 1, button: 0, clientX: 110, clientY: 110 });
  fireEvent.pointerUp(slot, { pointerId: 1 });
  fireEvent.click(slot, { detail: 1 });
  expect(inspect).toHaveBeenCalledExactlyOnceWith('A-01-1');
});
it('supports pinch zoom without treating the gesture as a stock inspection', () => {
  const { stage, inspect } = mount();
  const canvas = screen.getByRole('region', { name: '3D warehouse viewport' });
  fireEvent.pointerDown(canvas, { pointerId: 1, button: 0, clientX: 100, clientY: 100 });
  fireEvent.pointerDown(canvas, { pointerId: 2, button: 0, clientX: 200, clientY: 100 });
  fireEvent.pointerMove(canvas, { pointerId: 2, clientX: 300, clientY: 100 });
  expect(stage.style.transform).toContain('scale(2)');
  fireEvent.pointerUp(canvas, { pointerId: 2 });
  fireEvent.pointerUp(canvas, { pointerId: 1 });
  fireEvent.click(screen.getByRole('button', { name: /A-01-1, 10 percent full/ }), { detail: 1 });
  expect(inspect).not.toHaveBeenCalled();
});
it('scopes shortcuts to the canvas and leaves typing alone', () => {
  const { stage } = mount();
  fireEvent.keyDown(window, { key: '2' });
  expect(stage.dataset.cameraMotion).toBe('idle');
  fireEvent.keyDown(screen.getByLabelText('Find stock or slot'), { key: '2' });
  expect(stage.dataset.cameraMotion).toBe('idle');
  const canvas = screen.getByRole('region', { name: '3D warehouse viewport' });
  fireEvent.keyDown(canvas, { key: '2' });
  frame(0);
  frame(650);
  expect(stage.style.transform).toContain('rotateX(0deg) rotateZ(360deg)');
  fireEvent.keyDown(canvas, { key: 'ArrowRight' });
  frame(700);
  frame(1350);
  expect(stage.style.transform).toContain('rotateZ(368deg)');
  fireEvent.keyDown(canvas, { key: ' ', code: 'Space' });
  expect(screen.getByRole('button', { name: 'Stop spin' })).toBeVisible();
});
it('pauses the scene during inspection and blocks camera actions behind the dialog', () => {
  const { rerender, stage } = mount();
  fireEvent.click(screen.getByRole('button', { name: '360° Spin' }));
  frame(0);
  frame(50);
  const before = stage.style.transform;
  rerender(
    <MemoryRouter>
      <SpatialView warehouse={warehouse} onInspect={vi.fn()} fullscreen paused />
    </MemoryRouter>
  );
  frame(100);
  expect(stage.style.transform).toBe(before);
  expect(screen.getByRole('button', { name: '360° Spin' })).toBeDisabled();
  fireEvent.keyDown(screen.getByRole('region', { name: '3D warehouse viewport' }), { key: '2' });
  frame(800);
  expect(stage.style.transform).toBe(before);
  expect(screen.queryByRole('tooltip')).toBeNull();
});
it('highlights a combined stock search and inspects slots after selecting a rack', () => {
  const data = structuredClone(warehouse);
  data.racks.push({
    ...structuredClone(data.racks[0]),
    id: 'B',
    name: 'Rack B',
    slots: [{ ...structuredClone(data.racks[0].slots[0]), id: 'B-01-1', units: [] }],
  });
  const { container, inspect } = mount({ warehouse: data });
  fireEvent.change(screen.getByLabelText('Find stock or slot'), {
    target: { value: 'FAST SKU-X' },
  });
  expect(container.querySelectorAll('.sw-match')).toHaveLength(1);
  expect(container.querySelectorAll('.sw-dim')).toHaveLength(1);
  fireEvent.change(screen.getByLabelText('Inspect matching slot'), { target: { value: 'A-01-1' } });
  expect(inspect).toHaveBeenCalledExactlyOnceWith('A-01-1');
  fireEvent.change(screen.getByLabelText('Show rack'), { target: { value: 'B' } });
  expect(container.querySelectorAll('.rack3d')).toHaveLength(1);
  expect(screen.getByLabelText('Inspect matching slot')).toBeDisabled();
  expect(screen.getByText('5% warehouse volume · 1/2 slots empty · 0 waiting')).toBeVisible();
});
it('bounds zoom and preserves page scrolling outside a focused embedded scene', () => {
  const { stage } = mount({ fullscreen: false });
  const canvas = screen.getByRole('region', { name: '3D warehouse viewport' });
  const wheel = new WheelEvent('wheel', { deltaY: -10, cancelable: true, bubbles: true });
  fireEvent(canvas, wheel);
  expect(wheel.defaultPrevented).toBe(false);
  expect(stage.style.transform).toContain('scale(1)');
  canvas.focus();
  for (let i = 0; i < 65; i++) fireEvent.wheel(canvas, { deltaY: -10, cancelable: true });
  expect(stage.style.transform).toContain('scale(3)');
  expect(screen.getByRole('button', { name: 'Zoom in' })).toBeDisabled();
  for (let i = 0; i < 100; i++) fireEvent.wheel(canvas, { deltaY: 10, cancelable: true });
  expect(stage.style.transform).toContain('scale(0.04)');
  expect(screen.getByRole('button', { name: 'Zoom out' })).toBeDisabled();
  const browserZoom = new WheelEvent('wheel', {
    deltaY: -10,
    ctrlKey: true,
    cancelable: true,
    bubbles: true,
  });
  fireEvent(canvas, browserZoom);
  expect(browserZoom.defaultPrevented).toBe(false);
});
it('respects reduced motion while retaining manual presets and slot access', () => {
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  );
  const { stage, inspect } = mount();
  expect(screen.getByRole('button', { name: '360° Spin' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Top', exact: true }));
  expect(stage.style.transform).toContain('rotateX(0deg)');
  expect(stage.dataset.cameraMotion).toBe('idle');
  fireEvent.click(screen.getByRole('button', { name: /A-01-1, 10 percent full/ }));
  expect(inspect).toHaveBeenCalledOnce();
  vi.unstubAllGlobals();
});
it('keeps camera state across snapshots and explains an empty layout', () => {
  const { stage, rerender } = mount();
  fireEvent.change(screen.getByRole('slider', { name: 'View angle' }), {
    target: { value: '123' },
  });
  rerender(
    <MemoryRouter>
      <SpatialView warehouse={structuredClone(warehouse)} onInspect={vi.fn()} fullscreen />
    </MemoryRouter>
  );
  expect(stage.style.transform).toContain('rotateZ(483deg)');
  rerender(
    <MemoryRouter>
      <SpatialView warehouse={{ ...warehouse, racks: [] }} onInspect={vi.fn()} fullscreen />
    </MemoryRouter>
  );
  expect(screen.getByRole('heading', { name: 'No storage slots configured' })).toBeVisible();
  expect(screen.getByLabelText('Inspect matching slot')).toBeDisabled();
});
it('fits large and narrow layouts and keeps hover cards within screen bounds', () => {
  expect(fitScene(1200, 900, 320, 300)).toBeLessThan(fitScene(1200, 900, 1280, 720));
  expect(fitScene(0, 0, 320, 300)).toBe(1);
  expect(sceneColumns(64)).toBe(6);
  expect(sceneColumns(4)).toBe(4);
  expect(nearestTurn(359, 0)).toBe(360);
  const above = hoverPosition(
    { left: 300, top: 300, bottom: 340, width: 44 },
    { width: 270, height: 180 },
    { left: 12, right: 378, top: 12, bottom: 800 }
  );
  expect(above.placement).toBe('above');
  expect(above.left + 270).toBeLessThanOrEqual(378);
  const below = hoverPosition(
    { left: 0, top: 20, bottom: 64, width: 44 },
    { width: 270, height: 180 },
    { left: 12, right: 308, top: 12, bottom: 720 }
  );
  expect(below.placement).toBe('below');
  expect(below.left).toBe(12);
});
it('shows precise hover totals, unknown limits and fragile stock without inventing pressure', () => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () {
    if (this.classList.contains('react-viewport')) return new DOMRect(0, 100, 1280, 600);
    if (this.classList.contains('spatial-hover-card')) return new DOMRect(0, 0, 274, 190);
    return new DOMRect(400, 350, 44, 44);
  });
  const data = structuredClone(warehouse),
    slot = data.racks[0].slots[0];
  slot.maxVolume = 0;
  slot.maxWeight = 0;
  slot.units = [
    { sku: 'SMALL', volume: 0.125, weight: 0.05 },
    { sku: 'SMALL', volume: 0.125, weight: 0.05, fragile: true },
  ];
  mount({ warehouse: data });
  fireEvent.focus(screen.getByRole('button', { name: /A-01-1, volume capacity not set/ }));
  const tooltip = screen.getByRole('tooltip');
  expect(tooltip).toHaveTextContent('0.25 / 0 L');
  expect(tooltip).toHaveTextContent('0.1 / 0 kg');
  expect(tooltip).toHaveTextContent('FRAGILE');
  expect(tooltip).toHaveTextContent('Not set');
  expect(tooltip).not.toHaveTextContent('Weight ≥85%');
  expect(tooltip.dataset.placement).toBe('above');
  expect(parseFloat(tooltip.style.top) + 190).toBeLessThan(350);
});
it('exports the full warehouse snapshot even while a rack or search is selected', async () => {
  const data = structuredClone(warehouse);
  data.racks.push({
    ...structuredClone(data.racks[0]),
    id: 'B',
    name: 'Rack B',
    slots: [{ ...structuredClone(data.racks[0].slots[0]), id: 'B-01-1', units: [] }],
  });
  let blob;
  vi.spyOn(URL, 'createObjectURL').mockImplementation((value) => {
    blob = value;
    return 'blob:spatial-export';
  });
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  mount({ warehouse: data });
  fireEvent.change(screen.getByLabelText('Show rack'), { target: { value: 'A' } });
  fireEvent.change(screen.getByLabelText('Find stock or slot'), { target: { value: 'SKU-X' } });
  fireEvent.click(screen.getByRole('button', { name: 'Export CSV ↓' }));
  expect(click).toHaveBeenCalledOnce();
  expect(await blob.text()).toContain('"A-01-1"');
  expect(await blob.text()).toContain('"B-01-1"');
  expect(screen.queryByRole('alert')).toBeNull();
});
