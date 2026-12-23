import { emptyCalendar, localDay, monday } from './calendar';
import { validProgress } from './progress';
import { copy as t } from '../data/copy';
import { catalog } from '../data/catalog';
import { gear, statuses } from '../data/equipment';
import { evaluate, bodyForms, goals, minutes, places, practice, type Draft } from './planning';
import { profiles } from './scenarios';
import { initial, screens, type Page, type State } from './state';

export const key = 'training.ux.preview';
const version = 1;
const defaults = initial();
const kinds = Object.keys(defaults.drafts);
const emptyState = JSON.stringify(defaults);
const record = (o: unknown) => !!o && typeof o === 'object' && !Array.isArray(o);
const list = (xs: string[]) =>
  Array.isArray(xs) && xs.every((x) => catalog.has(x)) && new Set(xs).size === xs.length;
function dates(xs: number[]) {
  return (
    Array.isArray(xs) &&
    xs.every((n, i) => Number.isInteger(n) && n > 0 && n < 100000 && (!i || xs[i - 1] < n))
  );
}
function validDraft(d: Draft) {
  // Older session snapshots predate personal exercises.
  d.custom ??= {};
  d.kit ??= [];

  return (
    record(d) &&
    kinds.includes(d.kind) &&
    record(d.names) &&
    Object.entries(d.names).every(
      ([k, v]) => (k === 'plan' || /^[A-Z0-9]{1,4}$/.test(k)) && typeof v === 'string',
    ) &&
    Array.isArray(d.days) &&
    d.days.every((n, i) => Number.isInteger(n) && n >= 0 && n <= 6 && (!i || n > d.days[i - 1])) &&
    Number.isInteger(d.frequency) &&
    d.frequency >= 0 &&
    d.frequency <= (d.kind === 'guided' ? 6 : 7) &&
    ['', ...places].includes(d.place) &&
    ['', 'Ja', 'Nein'].includes(d.studio) &&
    [0, ...minutes].includes(d.duration) &&
    ['', ...practice].includes(d.experience) &&
    goals.includes(d.goal) &&
    (d.bodyForm === undefined || bodyForms.includes(d.bodyForm)) &&
    Array.isArray(d.kit) &&
    d.kit.every((k) => typeof k === 'string' && k.trim()) &&
    record(d.custom) &&
    Object.entries(d.custom).every(
      ([id, item]) =>
        d.kind === 'free' &&
        /^own-\d+$/.test(id) &&
        typeof item.name === 'string' &&
        item.name.trim() &&
        typeof item.gear === 'string' &&
        Object.hasOwn(t.measureTypes, item.measure),
    ) &&
    Array.isArray(d.exercises) &&
    new Set(d.exercises).size === d.exercises.length &&
    d.exercises.every((id) => catalog.has(id) || Object.hasOwn(d.custom, id)) &&
    list(d.avoid) &&
    list(d.movements) &&
    [d.face, d.blockedReverse, d.basis].every((b) => typeof b === 'boolean') &&
    record(d.available) &&
    Object.entries(d.available).every(([k, v]) => Object.hasOwn(gear, k) && statuses.includes(v)) &&
    record(d.swaps) &&
    Object.entries(d.swaps).every(([k, v]) => /^[A-Z0-9]{1,4}\d+$/.test(k) && catalog.has(v)) &&
    Object.keys(d.swaps).length === evaluate(d).changes.filter((c) => c.to !== 'face_pulls').length
  );
}
function validLooks(looks: State['backgrounds']) {
  return !!looks && record(looks) && Object.entries(looks).every(
    ([style, color]) => t.styles.some((key) => key === style) && Object.hasOwn(t.backgrounds, color),
  );
}
function validPage(p: Page) {
  return (
    record(p) &&
    screens.includes(p.screen) &&
    kinds.includes(p.kind) &&
    Number.isFinite(p.y) &&
    p.y >= 0 &&
    (!['week', 'past', 'gear', 'replacement', 'summary'].includes(p.screen) || p.kind === 'guided')
  );
}
export function decode(raw: string | null): State {
  try {
    const { v, state: s }: { v: number; state: State } = JSON.parse(raw ?? 'null');
    s.calendar ??= emptyCalendar();
    if (s.profile === 5 && !s.progress) s.progress = { anchor: monday(localDay()) };
    if (
      v === version &&
      (s.progress === undefined || validProgress(s.progress)) &&
      (s.style === undefined || t.styles.includes(s.style)) &&
      (s.mascot === undefined ||
        ['light', 'fireflies', 'stone', 'fox', 'orb', 'off'].includes(s.mascot)) &&
      (s.mode === undefined || Object.hasOwn(t.modes, s.mode)) &&
      (s.backgrounds === undefined || validLooks(s.backgrounds)) &&
      (s.profileLooks === undefined ||
        (record(s.profileLooks) && Object.entries(s.profileLooks).every(
          ([id, looks]) => profiles[Number(id)] && validLooks(looks),
        ))) &&
      dates(s.calendar.done) &&
      dates(s.calendar.pending) &&
      (!s.calendar.undo || dates(s.calendar.undo)) &&
      Number.isInteger(s.profile) &&
      profiles[s.profile] &&
      ['A', 'B'].includes(s.variant) &&
      typeof s.hidden === 'boolean' &&
      validPage(s.page) &&
      Array.isArray(s.trail) &&
      s.trail.every(validPage) &&
      kinds.every((k) => {
        const d = s.drafts[k as Draft['kind']];
        return validDraft(d) && d.kind === k;
      }) &&
      (s.active === null ||
        (validDraft(s.active) &&
          (evaluate(s.active).ready ||
            (s.profile === 5 &&
              s.active.kind === 'split' &&
              s.active.blockedReverse &&
              evaluate({ ...s.active, blockedReverse: false }).ready)))) &&
      (![s.page, ...s.trail].some((p) => p.screen === 'home') || s.active)
    )
      return s;
  } catch {
    /* Invalid or obsolete snapshot. */
  }
  return initial();
}
export function load() {
  try {
    return decode(sessionStorage.getItem(key));
  } catch {
    return initial();
  }
}
export function save(state: State) {
  try {
    const json = JSON.stringify(state);
    if (json === emptyState) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, JSON.stringify({ v: version, state }));
  } catch {
    /* The reducer remains usable when Safari blocks storage. */
  }
}
