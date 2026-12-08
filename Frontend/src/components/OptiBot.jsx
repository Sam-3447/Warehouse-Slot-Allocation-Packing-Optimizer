import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { contextTopic, guideTopics, readGuide } from '../lib/optibot';
import SpotlightTour from './SpotlightTour';
import '../styles/optibot.css';
const read = (storage, key) => {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
};
const save = (storage, key, value) => {
  try {
    value === null ? storage.removeItem(key) : storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
};
export function BotIcon() {
  return (
    <svg viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <path d="M20 5v5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="20" cy="4" r="2.5" fill="currentColor" />
      <rect x="6" y="11" width="28" height="23" rx="9" fill="currentColor" />
      <path d="M3 20v6m34-6v6" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      <rect x="10" y="15" width="20" height="12" rx="5" className="ob-robot-screen" />
      <circle cx="15" cy="21" r="2" fill="currentColor" />
      <circle cx="25" cy="21" r="2" fill="currentColor" />
      <path d="M16 30h8" className="ob-robot-smile" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
export function useOptiBot({ user, warehouseId, pane, fullscreen, setPane, inspection, locked }) {
  const navigate = useNavigate(),
    location = useLocation(),
    enabled = user.role === 'supervisor';
  const scope = encodeURIComponent(user.id || user.email) + '-' + user.role;
  const runKey = 'optivault-guide-run-v3-' + scope + '-' + warehouseId;
  const seenKey = 'optivault-guide-seen-v2-' + scope,
    preferenceKey = 'ov-optibot-hide-v1-' + scope;
  const [hidden, setHidden] = useState(() => read(localStorage, preferenceKey) === '1'),
    [seen, setSeen] = useState(() => read(sessionStorage, seenKey) === '1');
  const [active, setActive] = useState(() => (enabled ? readGuide(runKey) : null)),
    [open, setOpen] = useState(false),
    [topic, setTopic] = useState('overview'),
    [preferenceError, setPreferenceError] = useState('');
  const launcher = useRef(null),
    returnFocus = useRef(null);
  const lesson = active ? guideTopics[active.topic] : null;
  const steps =
    lesson?.steps.filter((step) => !step.occupied || Boolean(inspection?.slot.units.length)) || [];
  const index = active ? Math.min(active.index, steps.length - 1) : 0,
    step = steps[index];
  function dismiss() {
    setSeen(true);
    save(sessionStorage, seenKey, '1');
  }
  function update(next) {
    setActive(next);
    save(
      sessionStorage,
      runKey,
      next?.topic === 'inspection' ? null : next ? JSON.stringify(next) : null
    );
  }
  function end() {
    update(null);
    setOpen(false);
    requestAnimationFrame(() => {
      const node = returnFocus.current?.isConnected ? returnFocus.current : launcher.current;
      node?.focus({ preventScroll: true });
    });
  }
  useEffect(() => {
    if (!active || !step) return;
    if (step.pane === 'inspection') {
      if (!inspection) end();
      return;
    }
    if (fullscreen && step.pane !== 'threed')
      navigate('/warehouses/' + warehouseId + location.search + location.hash, {
        state: location.state,
      });
    else if (!fullscreen && pane !== step.pane) setPane(step.pane);
  }, [active?.topic, active?.index, step?.pane, fullscreen, pane, Boolean(inspection)]);
  function start(name = topic, anchor) {
    if (!enabled || locked || !Object.hasOwn(guideTopics, name)) return;
    if (name === 'inspection' && !inspection) return;
    dismiss();
    setOpen(false);
    if (anchor) returnFocus.current = anchor;
    update({ topic: name, index: 0 });
  }
  return {
    enabled,
    open,
    topic,
    setTopic,
    active,
    step,
    index,
    steps,
    lesson,
    hidden,
    preferenceError,
    launcher,
    fullscreen,
    locked,
    invite: enabled && !fullscreen && !inspection && !seen && !hidden && !active && !open,
    dismiss,
    start,
    end,
    showHelp(anchor) {
      if (!enabled) return;
      dismiss();
      returnFocus.current = anchor || launcher.current;
      setTopic(contextTopic[fullscreen ? 'threed' : pane] || 'overview');
      setOpen(true);
    },
    close() {
      setOpen(false);
      requestAnimationFrame(() => launcher.current?.focus({ preventScroll: true }));
    },
    next() {
      if (!active || locked) return;
      if (index + 1 < steps.length) update({ ...active, index: index + 1 });
      else end();
    },
    back() {
      if (active && !locked && index > 0) update({ ...active, index: index - 1 });
    },
    setHidden(value) {
      setHidden(value);
      setPreferenceError(
        save(localStorage, preferenceKey, value ? '1' : null)
          ? ''
          : 'This preference applies for this visit because browser storage is unavailable.'
      );
    },
  };
}
export function OptiBotLauncher({ bot, inspector = false, bottom = 22 }) {
  return (
    <button
      ref={bot.launcher}
      className={'ob-launcher ' + (inspector ? 'ob-launcher-inspector' : 'ob-launcher-floating')}
      style={inspector ? undefined : { bottom }}
      type="button"
      aria-label={inspector ? 'Guide this slot with OptiBot' : 'Open OptiBot guide'}
      aria-haspopup="dialog"
      aria-expanded={Boolean(bot.open || bot.active)}
      onClick={(e) =>
        inspector ? bot.start('inspection', e.currentTarget) : bot.showHelp(e.currentTarget)
      }
    >
      <BotIcon />
      {!inspector && <span className="ob-launcher-label">OptiBot</span>}
    </button>
  );
}
function OptiBotMenu({ bot }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const node = ref.current;
    node.showModal();
    return () => {
      if (node.open) node.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="ob-menu"
      aria-label="OptiBot guides"
      onCancel={(e) => {
        e.preventDefault();
        bot.close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          const r = e.currentTarget.getBoundingClientRect();
          if (
            e.clientX < r.left ||
            e.clientX > r.right ||
            e.clientY < r.top ||
            e.clientY > r.bottom
          )
            bot.close();
        }
      }}
    >
      <div className="ob-menu-head">
        <span className="ob-mascot">
          <BotIcon />
        </span>
        <div>
          <strong>OptiBot</strong>
          <p>Your warehouse companion</p>
        </div>
        <button
          className="ob-icon-button"
          type="button"
          aria-label="Close OptiBot"
          onClick={bot.close}
        >
          ×
        </button>
      </div>
      <p className="ob-menu-intro">
        The essentials: what each feature does and how it helps your warehouse.
      </p>
      <button
        className="ob-button ob-primary ob-wide"
        type="button"
        disabled={bot.locked}
        onClick={() => bot.start('overview')}
      >
        Show me around →
      </button>
      <label className="ob-guide-picker">
        Help with a section
        <select value={bot.topic} onChange={(e) => bot.setTopic(e.target.value)}>
          {Object.entries(guideTopics)
            .filter(([key]) => key !== 'inspection')
            .map(([key, lesson]) => (
              <option key={key} value={key}>
                {lesson.title}
              </option>
            ))}
        </select>
      </label>
      <button
        className="ob-button ob-secondary ob-wide"
        type="button"
        disabled={bot.locked}
        onClick={() => bot.start()}
      >
        Start selected guide
      </button>
      <label className="ob-preference">
        <input
          type="checkbox"
          checked={bot.hidden}
          onChange={(e) => bot.setHidden(e.target.checked)}
        />
        <span>Don’t greet me on entry. Keep the bot available.</span>
      </label>
      {bot.preferenceError && (
        <p className="ob-storage-note" role="status">
          {bot.preferenceError}
        </p>
      )}
    </dialog>
  );
}
export default function OptiBot({ bot, inspection, pane }) {
  const [bottom, setBottom] = useState(22);
  useLayoutEffect(() => {
    if (!bot.fullscreen) {
      setBottom(22);
      return;
    }
    const controls = document.querySelector('.sw-camera');
    const measure = () =>
      setBottom(
        controls ? Math.max(18, innerHeight - controls.getBoundingClientRect().top + 12) : 150
      );
    measure();
    window.addEventListener('resize', measure);
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    if (controls) observer?.observe(controls);
    return () => {
      window.removeEventListener('resize', measure);
      observer?.disconnect();
    };
  }, [bot.fullscreen]);
  if (!bot.enabled) return null;
  return createPortal(
    <>
      {!inspection && !bot.active && <OptiBotLauncher bot={bot} bottom={bottom} />}
      {bot.invite && (
        <aside
          className="ob-invitation"
          aria-label="OptiBot welcome"
          style={{ bottom: bottom + 76 }}
        >
          <div className="ob-invitation-title">
            Hi, I’m OptiBot <span aria-hidden="true">✦</span>
          </div>
          <p>Want a quick tour of this warehouse?</p>
          <div className="ob-invitation-actions">
            <button
              className="ob-button ob-primary"
              type="button"
              disabled={bot.locked}
              onClick={() => bot.start('overview')}
            >
              Show me around
            </button>
            <button className="ob-link-button" type="button" onClick={bot.dismiss}>
              Maybe later
            </button>
          </div>
        </aside>
      )}
      {bot.open && <OptiBotMenu bot={bot} />}
      {bot.active && !bot.open && (
        <SpotlightTour bot={bot} pane={bot.fullscreen ? 'threed' : pane} />
      )}
    </>,
    document.body
  );
}
