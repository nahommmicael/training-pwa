import { copy } from '../data/copy';
import type { LabSessionMode } from '../data/catalog';
import { blank, evaluate, type Draft } from './planning';
import { emptyCalendar, localDay, monday, type Calendar } from './calendar';
import { appendRecord, type Progress, type Session } from './progress';
import { scenario } from './scenarios';

export const screens = [
  'welcome',
  'week',
  'past',
  'gear',
  'summary',
  'replacement',
  'result',
  'templates',
  'edit',
  'home',
  'dashboard',
  'exit',
] as const;
export type Screen = (typeof screens)[number];
export type Page = { screen: Screen; kind: Draft['kind']; y: number };
type Looks = Partial<Record<(typeof copy.styles)[number], keyof typeof copy.backgrounds>>;
export type State = {
  style?: (typeof copy.styles)[number];
  mascot?: 'light' | 'fireflies' | 'stone' | 'fox' | 'orb' | 'off';
  backgrounds?: Looks;
  profileLooks?: Partial<Record<number, Looks>>;
  mode?: LabSessionMode;
  progress?: Progress;
  calendar: Calendar;
  profile: number;
  variant: 'A' | 'B';
  hidden: boolean;
  drafts: Record<Draft['kind'], Draft>;
  active: Draft | null;
  page: Page;
  trail: Page[];
};
export function withLooks(current: State, next: State): State {
  const profileLooks = { ...current.profileLooks, [current.profile]: current.backgrounds };
  return { ...next, style: current.style, profileLooks, backgrounds: profileLooks[next.profile] };
}
function samePlan(s: State, d: Draft) {
  return s.active?.kind === d.kind && s.active.frequency === d.frequency;
}
export function calendarForPlan(s: State, d: Draft): Calendar {
  if (!samePlan(s, d)) return emptyCalendar();
  return String(s.active?.days) === String(d.days)
    ? s.calendar
    : { done: s.calendar.done, pending: [] };
}
export function initial(profile = 0, variant: State['variant'] = 'B'): State {
  const d = scenario(profile);
  const screen =
    profile === 0 ? 'welcome' : profile === 5 ? 'home' : profile === 6 ? 'edit' : 'summary';
  return {
    calendar: emptyCalendar(),
    progress: profile === 5 ? { anchor: monday(localDay()) } : undefined,
    profile,
    variant,
    hidden: false,
    active: profile === 5 ? d : null,
    drafts: {
      guided: blank(),
      free: blank('free'),
      split: blank('split'),
      two: blank('two'),
      three: blank('three'),
      glute_three: blank('glute_three'),
      upper_lower: blank('upper_lower'),
      glute_four: blank('glute_four'),
      ppl_ul: blank('ppl_ul'),
      [d.kind]: d,
    },
    page: { screen, kind: d.kind, y: 0 },
    trail:
      screen === 'summary' || screen === 'edit'
        ? [{ screen: 'welcome', kind: 'guided', y: 0 }]
        : [],
  };
}
export type Action =
  | { type: 'replace'; state: State }
  | { type: 'patch'; values: Partial<Draft> }
  | { type: 'go'; screen: Screen; kind?: Draft['kind']; y: number }
  | { type: 'navigate'; page: Page; trail: Page[] }
  | { type: 'back' }
  | { type: 'calendar'; calendar: Calendar; completed?: Session }
  | { type: 'progress'; patch: Partial<Progress> }
  | { type: 'mode'; mode: LabSessionMode }
  | { type: 'freePlan' }
  | { type: 'apply'; manual?: boolean };
export function reducer(s: State, a: Action): State {
  const { kind } = s.page;
  const d = s.drafts[kind];
  switch (a.type) {
    case 'replace':
      return a.state;
    case 'navigate':
      return { ...s, page: a.page, trail: a.trail };
    case 'patch': {
      const updated = { ...d, ...a.values };
      if (
        d.goal !== updated.goal ||
        d.experience !== updated.experience ||
        d.frequency !== updated.frequency ||
        d.duration !== updated.duration
      )
        updated.basis = false;
      if (d.place !== updated.place) updated.studio = '';
      if (kind === 'guided') {
        const { changes } = evaluate(updated);
        updated.swaps = Object.fromEntries(changes.map((c) => [c.key, c.to]));
      }
      return { ...s, drafts: { ...s.drafts, [kind]: updated } };
    }
    case 'go': {
      const dest = a.kind ?? kind;
      // A fresh onboarding may have cleared the editable copy while the active plan remained.
      if (
        s.page.screen === 'home' &&
        a.screen === 'edit' &&
        s.active?.kind === 'guided' &&
        !s.drafts.guided.place
      )
        s = { ...s, drafts: { ...s.drafts, guided: s.active } };
      const previous = s.trail
        .map((p) => p.screen === a.screen && p.kind === dest)
        .lastIndexOf(true);
      const correcting =
        ['summary', 'result', 'edit', 'replacement'].includes(s.page.screen) &&
        ['week', 'past', 'gear'].includes(a.screen);
      if (previous >= 0 && !correcting)
        return { ...s, page: s.trail[previous], trail: s.trail.slice(0, previous) };
      return {
        ...s,
        trail: [...s.trail, { ...s.page, y: a.y }],
        page: { screen: a.screen, kind: dest, y: 0 },
      };
    }
    case 'back':
      return s.trail.length ? { ...s, page: s.trail.at(-1)!, trail: s.trail.slice(0, -1) } : s;
    case 'mode':
      return { ...s, mode: a.mode };
    case 'progress':
      return { ...s, progress: { ...s.progress, ...a.patch } };
    case 'calendar':
      return {
        ...s,
        calendar: a.calendar,
        progress: a.completed
          ? appendRecord(s.progress ?? {}, a.completed, s.active?.frequency)
          : s.progress,
        mode: s.calendar.done.length === a.calendar.done.length ? s.mode : undefined,
      };
    case 'freePlan': {
      const free = s.drafts.free;
      const days = free.days.length ? free.days : d.days;
      return {
        ...s,
        drafts: {
          ...s.drafts,
          free: {
            ...free,
            days,
            frequency: free.frequency || days.length || d.frequency,
            kit: [...new Set([...free.kit, ...d.kit])],
          },
        },
      };
    }
    case 'apply': {
      const result = evaluate(d);
      if (!result.ready || (result.caution?.manual && !a.manual)) return s;
      const female =
        d.bodyForm === 'Weiblich' ? true : d.bodyForm === 'Männlich' ? false : s.progress?.female;
      return {
        ...s,
        active: d,
        mode: samePlan(s, d) ? s.mode : undefined,
        calendar: calendarForPlan(s, d),
        progress: female !== undefined ? { ...s.progress, female } : s.progress,
        trail: [],
        page: { screen: 'home', kind, y: 0 },
      };
    }
  }
}
