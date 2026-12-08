import { useLayoutEffect, useRef, useState } from 'react';
import { BotIcon } from './OptiBot';
import { sectionNames } from '../lib/optibot';
import { coachPosition, spotlightRect } from '../lib/spotlight';

export default function SpotlightTour({ bot, pane }) {
  const dialog = useRef(null),
    card = useRef(null),
    next = useRef(null);
  const [layout, setLayout] = useState(null);
  const expected = bot.step.pane,
    ready = expected === 'inspection' || pane === expected;
  useLayoutEffect(() => {
    const node = dialog.current;
    const oldOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    node.showModal();
    next.current?.focus({ preventScroll: true });
    return () => {
      node.close();
      document.documentElement.style.overflow = oldOverflow;
    };
  }, []);
  useLayoutEffect(() => {
    let frame,
      anchor,
      viewportSize,
      adjusted = false,
      started = performance.now();
    const update = () => {
      const currentSize = innerWidth + 'x' + innerHeight;
      if (viewportSize !== currentSize) {
        viewportSize = currentSize;
        anchor = null;
        adjusted = false;
      }
      const target = ready
        ? document.querySelector(`[data-ob-tour="${bot.step.target}"]`) ||
          (bot.step.fallback
            ? document.querySelector(`[data-ob-tour="${bot.step.fallback}"]`)
            : null)
        : null;
      if (target && target !== anchor) {
        anchor = target;
        target.scrollIntoView?.({ block: 'center', inline: 'nearest', behavior: 'instant' });
      }
      const box = target?.getBoundingClientRect();
      const scrollBody = target?.closest('.dialog-body');
      const bounds = scrollBody?.contains(target) ? scrollBody.getBoundingClientRect() : null;
      const clip = bounds && target !== scrollBody ? bounds : null;
      const hole = box && spotlightRect(box, innerWidth, innerHeight, clip);
      const size = card.current?.getBoundingClientRect() || { width: 304, height: 220 };
      let coach = hole
        ? coachPosition(hole, size, innerWidth, innerHeight)
        : {
            left: Math.max(12, (innerWidth - size.width) / 2),
            top: Math.max(12, (innerHeight - size.height) / 2),
            placement: 'docked',
          };
      if (hole && coach.overlap && !adjusted) {
        adjusted = true;
        const desired = Math.max(
          (clip?.top || 0) + 10,
          (innerHeight - hole.height - size.height - 18) / 2
        );
        if (scrollBody) scrollBody.scrollTop += box.top - desired;
        else window.scrollBy?.({ top: box.top - desired, behavior: 'instant' });
      }
      const value = {
        hole,
        coach,
        missing: !target && performance.now() - started > 450,
        target: target?.dataset.obTour || '',
      };
      setLayout((old) => (JSON.stringify(old) === JSON.stringify(value) ? old : value));
      frame = requestAnimationFrame(update);
    };
    update();
    return () => cancelAnimationFrame(frame);
  }, [bot.active.topic, bot.index, bot.step.target, pane, ready]);
  const hole = layout?.hole,
    position = layout?.coach;
  const isLast = bot.index === bot.steps.length - 1;
  return (
    <dialog
      ref={dialog}
      className="ob-tour"
      aria-label="OptiBot guided tour"
      onCancel={(event) => {
        event.preventDefault();
        bot.end();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          bot.end();
        }
        if (event.key === 'ArrowRight') {
          event.preventDefault();
          bot.next();
        }
        if (event.key === 'ArrowLeft') {
          event.preventDefault();
          bot.back();
        }
      }}
    >
      {!hole && <div className="ob-tour-wash" aria-hidden="true" />}
      {hole && (
        <div
          className="ob-tour-ring"
          data-target={layout.target}
          aria-hidden="true"
          style={{ left: hole.left, top: hole.top, width: hole.width, height: hole.height }}
        />
      )}
      <section
        ref={card}
        className="ob-coach"
        data-placement={position?.placement || 'docked'}
        style={{
          left: position?.left ?? 12,
          top: position?.top ?? 12,
        }}
      >
        <div className="ob-coach-head">
          <span className="ob-mascot">
            <BotIcon />
          </span>
          <div>
            <strong>OptiBot</strong>
            <span>{sectionNames[expected]}</span>
          </div>
          <span className="ob-step-count" aria-label="Tour progress">
            {bot.index + 1} / {bot.steps.length}
          </span>
          <button
            className="ob-icon-button"
            type="button"
            aria-label="Close tour"
            onClick={bot.end}
          >
            ×
          </button>
        </div>
        <div className="ob-coach-copy" aria-live="polite" aria-atomic="true">
          <h2>{bot.step.title}</h2>
          <p>{bot.step.text}</p>
          <p className="ob-coach-benefit">
            <span>Why it helps</span>
            {bot.step.benefit}
          </p>
          {layout?.missing && (
            <p className="ob-missing">
              There is nothing to highlight here yet. You can continue the tour.
            </p>
          )}
          {layout?.target === bot.step.fallback && (
            <p className="ob-missing">This area is currently empty.</p>
          )}
        </div>
        <div className="ob-coach-progress" aria-hidden="true">
          {bot.steps.map((_, i) => (
            <span className={i <= bot.index ? 'is-done' : ''} key={i} />
          ))}
        </div>
        <div className="ob-coach-actions">
          <button className="ob-link-button" type="button" onClick={bot.end}>
            Skip tour
          </button>
          <span />
          <button
            className="ob-button ob-secondary"
            type="button"
            disabled={!bot.index || bot.locked}
            onClick={bot.back}
          >
            Back
          </button>
          <button
            ref={next}
            className="ob-button ob-primary"
            type="button"
            disabled={bot.locked}
            onClick={bot.next}
          >
            {isLast ? 'Finish' : 'Next →'}
          </button>
        </div>
      </section>
    </dialog>
  );
}
