import { useLayoutEffect, useReducer, useRef, useState } from 'react';
import { ChevronLeft, FlaskConical, Palette, Dumbbell, BarChart3 } from 'lucide-react';
import { copy as t } from './data/copy';
import { Appearance, backgroundFor } from './components/Appearance';
import { CustomSheet } from './screens/Personal';
import { Control } from './components/Control';
import { Context, SheetFrame, useLab, type Sheet } from './components/ui';
import { DeviceSheet, SwapSheet, Replacement } from './screens/Equipment';
import { Dashboard } from './screens/Dashboard';
import { Home, StartSheet, ShiftSheet, WeekSheet } from './screens/Home';
import { CatalogSheet, Editor, FaceSheet, Result, Templates } from './screens/Plans';
import { Questions, Summary } from './screens/Questions';
import { Welcome } from './screens/Welcome';
import { initial, reducer, type Screen, type State } from './state/state';
import { useBrowserRoutes } from './state/browser';
import { load, save } from './state/storage';

function Overlay({ sheet, close }: { sheet: Sheet; close: () => void }) {
  if (typeof sheet === 'object')
    return 'device' in sheet ? <DeviceSheet id={sheet.device} /> : <SwapSheet slot={sheet.slot} />;
  if (sheet === 'appearance') return <Appearance />;
  if (sheet === 'shift' || sheet === 'advance') return <ShiftSheet advance={sheet === 'advance'} />;
  if (sheet === 'week') return <WeekSheet />;
  if (sheet === 'custom') return <CustomSheet />;
  if (sheet === 'lab') return <Control />;
  if (sheet === 'start' || sheet === 'extra') return <StartSheet extra={sheet === 'extra'} />;
  if (sheet === 'catalog') return <CatalogSheet />;
  if (sheet === 'face') return <FaceSheet />;
  return (
    <SheetFrame title="Backup laden">
      <p>
        In der Vorschau bleibt dein Gerät unverändert. Es wird keine Datei geöffnet oder eingelesen.
      </p>
      <button className="primary" onClick={close}>
        Verstanden
      </button>
    </SheetFrame>
  );
}

// Keep the previous data and scroll position in the portal during its short exit.
// In particular, completing a session must not flash the next unit in the sheet.
function SheetLayer({ sheet }: { sheet: Sheet | null }) {
  const nav = useLab();
  const [last, hold] = useState<{ sheet: Sheet; nav: typeof nav }>();
  const closing =
    !sheet &&
    !!last &&
    nav.s.page === last.nav.s.page &&
    document.documentElement.dataset.input !== 'key' &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  useLayoutEffect(() => {
    if (sheet) {
      hold({ sheet, nav });
      return;
    }
    if (!closing) {
      hold(undefined);
      return;
    }
    const backdrop = document.querySelector<HTMLElement>('.animate-backdrop')!;
    backdrop.inert = true;
    backdrop.dataset.closing = 'true';
    const timer = window.setTimeout(() => hold(undefined), 200);
    return () => {
      window.clearTimeout(timer);
      backdrop.inert = false;
      delete backdrop.dataset.closing;
    };
  }, [sheet, nav, closing]);
  const current = sheet ? { sheet, nav } : closing ? last : undefined;
  if (!current) return null;
  return (
    <Context.Provider value={current.nav}>
      <Overlay sheet={current.sheet} close={() => nav.open(null)} />
    </Context.Provider>
  );
}

export function PreviewApp() {
  const [s, dispatch] = useReducer(reducer, null, load);
  const [sheet, open] = useState<Sheet | null>(null);
  const [direction, dir] = useState('forward');
  const style = s.style ?? t.styles[0];
  const background = backgroundFor(s);
  const field = useRef<string>();
  const { screen, kind } = s.page;
  const d = s.drafts[kind];
  const step = (['week', 'past', 'gear'] as Screen[]).indexOf(screen) + 1;
  useLayoutEffect(() => save(s), [s]);
  useLayoutEffect(() => {
    document.documentElement.dataset.style = style;
    document.documentElement.dataset.stone = background;
  }, [style, background]);
  useLayoutEffect(() => {
    const key = () => (document.documentElement.dataset.input = 'key');
    const press = () => (document.documentElement.dataset.input = 'pointer');
    document.addEventListener('keydown', key, true);
    document.addEventListener('pointerdown', press, true);
    return () => {
      document.removeEventListener('keydown', key, true);
      document.removeEventListener('pointerdown', press, true);
    };
  }, []);
  useLayoutEffect(() => {
    document.querySelector<HTMLElement>('main')?.focus({ preventScroll: true });
    window.scrollTo(0, s.page.y);
    if (field.current) document.getElementById(field.current)?.scrollIntoView({ block: 'center' });
    field.current = undefined;
  }, [s.page]);
  useLayoutEffect(() => {
    const refresh = (event: PageTransitionEvent) => {
      if (event.persisted) {
        open(null);
        dispatch({ type: 'replace', state: load() });
      }
    };
    window.addEventListener('pageshow', refresh);
    return () => window.removeEventListener('pageshow', refresh);
  }, []);
  const restart = useBrowserRoutes(s, dispatch, () => {
    open(null);
    dir('reverse');
  });
  function replace(state: State) {
    restart();
    open(null);
    dir('forward');
    dispatch({ type: 'replace', state });
  }
  function back() {
    dir('reverse');
    dispatch({ type: 'back' });
  }
  const lab = () => open('lab');
  const pages = {
    welcome: <Welcome />,
    week: <Questions />,
    past: <Questions />,
    gear: <Questions />,
    replacement: <Replacement />,
    summary: <Summary />,
    result: <Result />,
    edit: <Editor />,
    templates: <Templates />,
    home: <Home />,
    dashboard: <Dashboard />,
    exit: (
      <>
        <h1>Vorschau beendet</h1>
        <p>Du kannst diesen Tab schließen.</p>
        <button className="primary" onClick={() => replace(initial())}>
          Labor neu öffnen
        </button>
      </>
    ),
  };
  const shell = 'shell ' + (screen === 'welcome' ? s.variant : screen);
  const showBottomTabs = (screen === 'home' || screen === 'dashboard') && !!s.active;
  return (
    <Context.Provider
      value={{
        s,
        mode: s.mode ?? 'normal',
        setMode: (mode) => dispatch({ type: 'mode', mode }),
        chooseBackground: (color, mascot = s.mascot) => {
          dispatch({
            type: 'replace',
            state: { ...s, mascot, backgrounds: { ...s.backgrounds, [style]: color } },
          });
          open(null);
        },
        d,
        open,
        back,
        replace,
        patch: (values) => dispatch({ type: 'patch', values }),
        go: (target, k, focus) => {
          field.current = focus;
          dir('forward');
          dispatch({ type: 'go', screen: target, kind: k, y: Math.max(0, window.scrollY) });
        },
        setCalendar: (calendar, completed) => dispatch({ type: 'calendar', calendar, completed }),
        updateProgress: (patch) => dispatch({ type: 'progress', patch }),
        freePlan: () => {
          dispatch({ type: 'freePlan' });
          dir('forward');
          dispatch({ type: 'go', screen: 'edit', kind: 'free', y: Math.max(0, window.scrollY) });
        },
        apply: (manual) => {
          dir('applied');
          dispatch({ type: 'apply', manual });
        },
      }}
    >
      <div data-style={style} data-stone={background} className={shell}>
        <div className="stone" aria-hidden="true" />
        <nav className={s.hidden && !s.trail.length ? 'collapsed' : undefined}>
          {s.trail.length > 0 ? (
            <button aria-label="Zurück" onClick={back}>
              <ChevronLeft />
            </button>
          ) : !s.hidden && screen !== 'exit' ? (
            <button aria-label={t.background} onClick={() => open('appearance')}>
              <Palette size={18} />
            </button>
          ) : (
            <span />
          )}
          {screen !== 'exit' && (
            <button
              className={'lab ' + (s.hidden ? 'hidden-control' : '')}
              aria-label={t.lab}
              onClick={lab}
            >
              <FlaskConical size={17} />
            </button>
          )}
        </nav>
        {step > 0 && (
          <div className="steps">
            <small>Schritt {step} von 3</small>
            <div>
              <i style={{ transform: 'scaleX(' + step / 3 + ')' }} />
            </div>
          </div>
        )}
        <main key={screen + kind} className={direction} tabIndex={-1}>
          {pages[screen]}
        </main>
        {showBottomTabs && (
          <div className="lab-tabbar-wrap">
            <div className="lab-tabbar" role="tablist" aria-label="Hauptbereiche">
              <button
                type="button"
                role="tab"
                aria-selected={screen === 'home'}
                onClick={() =>
                  screen !== 'home' &&
                  dispatch({
                    type: 'replace',
                    state: {
                      ...s,
                      trail: [],
                      page: { screen: 'home', kind: s.active!.kind, y: 0 },
                    },
                  })
                }
              >
                <Dumbbell size={17} />
                <span>Training</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={screen === 'dashboard'}
                onClick={() =>
                  screen !== 'dashboard' &&
                  dispatch({
                    type: 'replace',
                    state: {
                      ...s,
                      trail: [],
                      page: { screen: 'dashboard', kind: s.active!.kind, y: 0 },
                    },
                  })
                }
              >
                <BarChart3 size={17} />
                <span>Fortschritt</span>
              </button>
            </div>
          </div>
        )}
      </div>
      <SheetLayer sheet={sheet} />
    </Context.Provider>
  );
}
