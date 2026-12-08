import { useCallback, useEffect, useRef, useState } from 'react';
import { clamp, nearestTurn } from './spatial';

export default function useSpatialCamera(paused) {
  const [camera, setCamera] = useState({ x: 56, z: 328, scale: 1 });
  const current = useRef(camera),
    animation = useRef(null),
    handle = useRef(null);
  const [mode, setMode] = useState('idle');
  const [revision, setRevision] = useState(0);
  const [reduced, setReduced] = useState(
    () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  const commit = useCallback((value) => {
    current.current = value;
    setCamera(value);
  }, []);
  const stop = useCallback(() => {
    cancelAnimationFrame(handle.current);
    animation.current = null;
    setMode('idle');
  }, []);
  const move = useCallback(
    (target, immediate = false) => {
      stop();
      const from = current.current;
      const to = { ...from, ...target, z: nearestTurn(from.z, target.z ?? from.z) };
      if (immediate || reduced) {
        commit(to);
        return;
      }
      animation.current = { from, to, start: null };
      setMode('preset');
      setRevision((value) => value + 1);
    },
    [commit, reduced, stop]
  );
  const toggleSpin = useCallback(() => {
    if (paused || reduced) return;
    stop();
    if (mode !== 'spin') setMode('spin');
  }, [paused, reduced, stop, mode]);
  useEffect(() => {
    const media =
      typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
    const change = () => setReduced(Boolean(media?.matches));
    media?.addEventListener?.('change', change);
    return () => media?.removeEventListener?.('change', change);
  }, []);
  useEffect(() => {
    if (paused || reduced) stop();
  }, [paused, reduced, stop]);
  useEffect(() => {
    if (mode === 'idle' || paused || reduced) return;
    let last;
    const tick = (time) => {
      if (document.hidden) {
        last = time;
        handle.current = requestAnimationFrame(tick);
        return;
      }
      if (mode === 'spin') {
        if (last !== undefined)
          commit({ ...current.current, z: current.current.z + Math.min(time - last, 50) * 0.02 });
        last = time;
      } else {
        const motion = animation.current;
        if (!motion) return;
        motion.start ??= time;
        const progress = clamp((time - motion.start) / 650, 0, 1);
        const ease = 1 - (1 - progress) ** 3;
        commit(
          Object.fromEntries(
            Object.keys(motion.to).map((key) => [
              key,
              motion.from[key] + (motion.to[key] - motion.from[key]) * ease,
            ])
          )
        );
        if (progress === 1) {
          animation.current = null;
          setMode('idle');
          return;
        }
      }
      handle.current = requestAnimationFrame(tick);
    };
    handle.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle.current);
  }, [mode, revision, paused, reduced, commit]);
  return {
    camera,
    current,
    move,
    stop,
    toggleSpin,
    spinning: mode === 'spin',
    animating: mode === 'preset',
    reduced,
  };
}
