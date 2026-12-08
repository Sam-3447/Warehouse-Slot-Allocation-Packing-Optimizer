import { useEffect, useState } from 'react';
export function useQuery(load, deps = [], interval = 15000) {
  const [version, setVersion] = useState(0),
    [state, setState] = useState({ data: null, error: null, loading: true });
  useEffect(() => {
    let active = true,
      running = false;
    const controller = new AbortController();
    async function refresh() {
      if (running || !active) return;
      running = true;
      try {
        const data = await load(controller.signal);
        if (active) setState({ data, error: null, loading: false });
      } catch (error) {
        if (active && error.name !== 'AbortError')
          setState((old) => ({ ...old, error, loading: false }));
      } finally {
        running = false;
      }
    }
    setState((old) => ({ ...old, loading: !old.data, error: null }));
    refresh();
    const update = () => {
      if (!document.hidden) refresh();
    };
    const timer = interval ? setInterval(update, interval) : null;
    window.addEventListener('focus', update);
    window.addEventListener('optivault:data', update);
    return () => {
      active = false;
      controller.abort();
      clearInterval(timer);
      window.removeEventListener('focus', update);
      window.removeEventListener('optivault:data', update);
    };
  }, [...deps, version]);
  return { ...state, reload: () => setVersion((v) => v + 1) };
}
