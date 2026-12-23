import { useLayoutEffect, useRef, type Dispatch } from 'react';
import { type Action, type Page, type State } from './state';

// History entries contain only an index. Profile changes and resets invalidate all old routes.
export function useBrowserRoutes(s: State, dispatch: Dispatch<Action>, close: () => void) {
  const routes = useRef<Array<{ page: Page; trail: Page[] }>>([]);
  const index = useRef(-1);
  const previous = useRef<State>();
  const restoring = useRef(false);
  const epoch = useRef(performance.timeOrigin);

  function restart() {
    routes.current = [];
    index.current = -1;
    epoch.current++;
  }
  useLayoutEffect(() => {
    history.scrollRestoration = 'manual';
    const onHistory = (event: PopStateEvent) => {
      const { route, group } = event.state ?? {};
      const dest = routes.current[route];
      if (group !== epoch.current || !dest) return;
      close();
      index.current = route;
      restoring.current = true;
      dispatch({ type: 'navigate', ...dest });
    };
    window.addEventListener('popstate', onHistory);
    return () => window.removeEventListener('popstate', onHistory);
  }, [close, dispatch]);
  useLayoutEffect(() => {
    const old = previous.current;
    previous.current = s;
    if (restoring.current) {
      restoring.current = false;
      return;
    }
    if (old?.page === s.page && index.current >= 0) return;
    if (s.page.screen === 'home' && !s.trail.length) restart();
    const push = index.current >= 0 && old && old.trail.length < s.trail.length;
    if (push) {
      const last = s.trail.at(-1)!;
      routes.current[index.current] = { page: last, trail: old.trail };
      index.current++;
    }
    const route = Math.max(0, index.current);
    index.current = route;
    routes.current[route] = { page: s.page, trail: s.trail };
    const marker = { route, group: epoch.current };
    if (push) history.pushState(marker, '');
    else history.replaceState(marker, '');
  }, [s]);
  return restart;
}
