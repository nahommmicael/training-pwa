import { copy as t } from '../data/copy';
import type { Plan } from '../data/catalog';
import type { Draft } from './planning';

// Local civil dates, encoded as integers. No elapsed-hour arithmetic across DST.
export function localDay(date = new Date()) {
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
}
export function localDate(day: number) {
  const d = new Date(day * 86400000);
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12);
}
export const weekday = (day: number) => (day + 3) % 7;
export const monday = (day: number) => day - weekday(day);
export function formatDay(day: number, long = false) {
  return localDate(day).toLocaleDateString(t.dateLocale, {
    weekday: long ? 'long' : 'short',
    day: 'numeric',
    month: long ? 'long' : 'short',
  });
}
export function recovery(days: number[], kind: Draft['kind'], repeat = true) {
  const has = (n: number) => days.includes(repeat ? n % 7 : n);
  const pairs = days.filter((n) => has(n + 1));
  if (!pairs.length) return null;
  const triple = pairs.some((n) => has(n + 2));
  if (kind === 'split') return { title: t.double, body: t.split, manual: false };
  return {
    title: triple ? t.triple : t.double,
    body: kind === 'free' ? t.free : triple ? t.three : t.full,
    manual: kind !== 'free',
  };
}
export type Calendar = { done: number[]; pending: number[]; undo?: number[] };
export const emptyCalendar = (): Calendar => ({ done: [], pending: [] });

// A missed appointment never consumes a unit. The next open position follows the
// number of simulated completions, independently of the weekday.
export function schedule(days: number[], calendar: Calendar, today: number) {
  const last = calendar.done.at(-1) ?? today - 1;
  const now = Math.max(today, last);
  const week = monday(now);
  const count = calendar.done.filter((day) => day >= week).length;
  const candidates = calendar.pending.filter((day) => day >= today && day > last);
  if (days.length) {
    for (let n = (candidates.at(-1) ?? Math.max(today - 1, last)) + 1; n <= now + 21; n++) {
      if (days.includes(weekday(n))) candidates.push(n);
    }
  }
  // Replanning a week or loading an older preview must never add a fifth regular slot.
  const booked = new Map([[week, count]]);
  const pending = candidates.filter((day) => {
    const start = monday(day);
    const used = booked.get(start) ?? 0;
    if (used >= days.length) return false;
    booked.set(start, used + 1);
    return true;
  });
  return {
    now,
    pending,
    week,
    completed: Math.min(count, days.length),
    additional: Math.max(0, count - days.length),
  };
}

export function upcoming(plan: Plan, calendar: Calendar, today: number) {
  const dates = schedule(plan.days, calendar, today);
  const unit = (offset: number) => plan.units[(calendar.done.length + offset) % plan.units.length];
  return { ...dates, unit, next: dates.pending[0] };
}

export function move(pending: number[], target: number) {
  if (!pending.length) return [];
  const week = monday(target);
  if (week > monday(pending[0])) {
    // Take the first remaining slot in the destination week, without shifting later weeks.
    const remaining = pending.filter((day) => day >= target);
    if (remaining[0] < week + 7) remaining.shift();
    return [target, ...remaining];
  }
  const next = [target];
  for (const day of pending.slice(1)) {
    const shifted = Math.max(day, next.at(-1)! + 1);
    if (day >= week + 7 || shifted < week + 7) next.push(shifted);
  }
  return next;
}
