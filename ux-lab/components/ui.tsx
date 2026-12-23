import { createContext, useContext, useLayoutEffect, useRef, type ReactNode } from 'react';
import { Check, ChevronRight } from 'lucide-react';
import { ModalSheet } from '../../src/components/ui/ModalSheet';
import type { Background } from './Appearance';
import type { Calendar } from '../state/calendar';
import type { Progress, Session } from '../state/progress';
import { weekdays, type LabSessionMode } from '../data/catalog';
import type { State, Screen } from '../state/state';
import type { Draft } from '../state/planning';

export type Sheet =
  | 'appearance'
  | 'shift'
  | 'advance'
  | 'extra'
  | 'week'
  | 'custom'
  | 'lab'
  | 'backup'
  | 'start'
  | 'catalog'
  | 'face'
  | { device: string }
  | { slot: string };
type Navigation = {
  s: State;
  mode: LabSessionMode;
  chooseBackground: (id: Background, mascot?: State['mascot']) => void;
  setMode: (value: LabSessionMode) => void;
  d: Draft;
  patch: (values: Partial<Draft>) => void;
  go: (screen: Screen, kind?: Draft['kind'], field?: string) => void;
  back: () => void;
  open: (sheet: Sheet | null) => void;
  apply: (manual: boolean) => void;
  setCalendar: (calendar: Calendar, completed?: Session) => void;
  updateProgress: (patch: Partial<Progress>) => void;
  freePlan: () => void;
  replace: (state: State) => void;
};
export const Context = createContext<Navigation>(null!);
export const useLab = () => useContext(Context);
export function SheetFrame({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose?: () => void;
}) {
  const { open } = useLab();
  const handleClose = onClose ?? (() => open(null));
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = document.getElementById('root')!;
    const prev = document.activeElement;
    const dialog = ref.current!.closest<HTMLElement>('.animate-sheet')!;
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-label', title);
    root.inert = true;
    document.body.style.overflow = 'hidden';
    dialog.querySelector('button')?.focus({ preventScroll: true });
    return () => {
      root.inert = false;
      document.body.style.overflow = '';
      if (prev instanceof HTMLElement) prev.focus({ preventScroll: true });
    };
  }, [title]);
  return (
    <ModalSheet open title={title} onClose={handleClose}>
      <div ref={ref} className="stack">
        {children}
      </div>
    </ModalSheet>
  );
}
export function Row({
  title,
  info,
  onClick,
}: {
  title: string;
  info?: ReactNode;
  onClick: () => void;
}) {
  return (
    <button className="row" onClick={onClick}>
      <span>{title}</span>
      <small>{info}</small>
      <ChevronRight size={17} />
    </button>
  );
}
export function Choices<T extends string | number>({
  items,
  value,
  set,
  vertical = false,
  label,
  format = String,
}: {
  items: readonly T[];
  value: T;
  set: (v: T) => void;
  vertical?: boolean;
  label: string;
  format?: (v: T) => string;
}) {
  return (
    <div role="group" aria-label={label} className={vertical ? 'list' : 'choices'}>
      {items.map((item) => (
        <button
          key={item}
          className={vertical ? 'row' : ''}
          aria-pressed={value === item}
          onClick={() => set(item)}
        >
          {format(item)}
          {vertical &&
            (value === item ? <Check className="tick" size={20} /> : <i className="empty" />)}
        </button>
      ))}
    </div>
  );
}
export function toggle<T>(xs: T[], item: T) {
  return xs.includes(item) ? xs.filter((x) => x !== item) : [...xs, item];
}
export function Days() {
  const { d, patch } = useLab();
  return (
    <div className="days" role="group" aria-label="Trainingstage">
      {weekdays.map((day, i) => (
        <button
          key={day}
          aria-pressed={d.days.includes(i)}
          onClick={() => patch({ days: toggle(d.days, i).sort() })}
        >
          {day}
        </button>
      ))}
    </div>
  );
}
export function OtherPaths() {
  const { go, freePlan } = useLab();
  return (
    <div className="links">
      <button onClick={() => go('templates')}>Vorlagen ansehen</button>
      <button onClick={freePlan}>Selbst weiterplanen</button>
    </div>
  );
}
