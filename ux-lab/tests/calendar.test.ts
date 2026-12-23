import { describe, expect, it } from 'vitest';
import {
  emptyCalendar,
  localDate,
  localDay,
  move,
  recovery,
  schedule,
  upcoming,
  weekday,
} from '../state/calendar';
import { calendarForPlan, initial, reducer, withLooks } from '../state/state';
import { decode } from '../state/storage';
import { evaluate } from '../state/planning';
import { detail, prescription } from '../data/personal';
import { catalog } from '../data/catalog';

describe('Termine im Labor', () => {
  const mon = localDay(new Date(2026, 2, 23));
  it('zählt lokale Tage auch am Sommerzeitwechsel', () => {
    expect(weekday(mon)).toBe(0);
    expect(localDay(new Date(2026, 2, 30, 0, 1))).toBe(mon + 7);
    expect(localDate(mon + 6).getDate()).toBe(29);
    expect(recovery([0, 5, 6], 'guided')).toMatchObject({ title: 'Drei Tage in Folge' });
    expect(recovery([0, 3, 5], 'guided')).toBeNull();
  });
  it('hält die Reihenfolge bei Kollisionen und lässt die Vorlage unverändert', () => {
    const cal = emptyCalendar();
    const { pending } = schedule([0, 2, 4], cal, mon);
    const changed = move(pending, mon + 2);
    expect(changed.slice(0, 4)).toEqual([mon + 2, mon + 3, mon + 4, mon + 7]);
    expect(pending[0]).toBe(mon);
    expect(schedule([0, 2, 4], { ...cal, pending: changed }, mon).pending).toEqual(changed);
    expect(schedule([0, 2, 4], { ...cal, pending: changed }, mon + 4).pending[0]).toBe(mon + 4);
  });
  it('Sonntag auf Montag verbraucht keinen zusätzlichen Platz', () => {
    const days = [0, 3, 6];
    const pending = move(schedule(days, emptyCalendar(), mon + 6).pending, mon + 7);
    expect(pending.slice(0, 4)).toEqual([mon + 7, mon + 10, mon + 13, mon + 14]);
    const next = schedule(
      days,
      { pending: pending.slice(1), done: [mon, mon + 3, mon + 7] },
      mon + 7,
    );
    expect(next.completed).toBe(1);
    expect(next.pending[0]).toBe(mon + 10);
  });
  it('belegt nach dem Übertrag Fr → Mo vier Plätze bis zum Jahreswechsel', () => {
    const fri = localDay(new Date(2026, 11, 25));
    const days = [0, 1, 3, 4];
    const { pending } = schedule(days, emptyCalendar(), fri);
    const shifted = move(pending, fri + 3);
    expect(shifted.slice(0, 5)).toEqual([3, 4, 6, 7, 10].map((n) => fri + n));
    for (let i = 1; i <= 4; i++) {
      const {
        completed,
        additional,
        pending: remaining,
      } = schedule(days, { done: shifted.slice(0, i), pending: shifted.slice(i) }, fri);
      expect([completed, additional]).toEqual([i, 0]);
      expect(remaining.filter((day) => day < fri + 10)).toHaveLength(4 - i);
    }
    expect(schedule(days, { done: [], pending }, fri).pending[0]).toBe(fri);
  });
  it('plant bei einer späten Kollision keinen Zusatztermin am folgenden Dienstag', () => {
    const days = [0, 2, 5, 6];
    const { pending } = schedule(days, emptyCalendar(), mon + 5);
    expect(move(pending, mon + 6).slice(0, 3)).toEqual([mon + 6, mon + 7, mon + 9]);
  });
  it('zählt Zusatztraining getrennt und füllt die Woche beim Neuplanen nur bis zum Ziel', () => {
    const days = [3, 4];
    const result = (done: number[]) => schedule(days, { done, pending: [] }, mon);
    expect(result([mon]).pending.slice(0, 2)).toEqual([mon + 3, mon + 10]);
    expect(result([mon, mon + 1, mon + 2])).toMatchObject({ completed: 2, additional: 1 });
    expect(result([mon, mon + 1, mon + 2]).pending[0]).toBe(mon + 10);
  });
  it('zeigt Lea am Dienstag dieselben Termine in Vorschau und aktivem Plan', () => {
    const s = initial(1);
    const d = s.drafts.guided;
    const plan = evaluate(d).plan;
    const preview = upcoming(plan, calendarForPlan(s, d), mon + 1);
    const home = upcoming(plan, reducer(s, { type: 'apply' }).calendar, mon + 1);
    expect(preview.pending.slice(0, 2)).toEqual([mon + 3, mon + 7]);
    expect(preview.pending).toEqual(home.pending);
    expect(preview.unit(0)).toEqual(home.unit(0));
    expect(home.unit(0).name).toBe('Ganzkörper A');
    expect(move(home.pending, mon + 1).slice(0, 2)).toEqual([mon + 1, mon + 7]);
  });
  it('hält den Modus beim Umplanen und löst ihn mit dem Abschluss', () => {
    const s = reducer(initial(5), { type: 'mode', mode: 'low_sleep' });
    const edited = reducer(s, { type: 'patch', values: { days: [0, 1, 3, 5] } });
    const applied = reducer(edited, { type: 'apply' });
    const restored = decode(JSON.stringify({ v: 1, state: applied }));
    expect(restored.mode).toBe('low_sleep');
    expect(
      reducer(restored, { type: 'calendar', calendar: { done: [mon], pending: [] } }).mode,
    ).toBeUndefined();
  });
  it('trennt die Looks im selben Tab nach Testprofil', () => {
    const lea = initial(1);
    lea.backgrounds = { Monolith: 'rose' };
    const sam = withLooks(lea, initial(2));
    expect(sam.backgrounds).toBeUndefined();
    sam.backgrounds = { Monolith: 'blue' };
    const restored = decode(JSON.stringify({ v: 1, state: sam }));
    expect(withLooks(restored, initial(1)).backgrounds).toEqual(lea.backgrounds);
  });
  it('stellt Verschiebung und Design wieder her und verwirft Kollisionen', () => {
    const s = initial(5);
    s.style = 'Monolith';
    s.backgrounds = { Monolith: 'rose' };
    s.calendar = { pending: [mon + 4], done: [mon], undo: [mon + 3] };
    const snapshot = () => decode(JSON.stringify({ v: 1, state: s }));
    expect(snapshot()).toEqual(s);
    s.calendar.pending.push(mon + 4);
    expect(snapshot()).toEqual(initial());
  });
  it('behält simulierte Abschlüsse nach einer Änderung der Trainingstage', () => {
    const s = initial(5);
    s.calendar = { done: [mon], pending: [mon + 2], undo: [mon + 1] };
    const edited = reducer(s, { type: 'patch', values: { days: [0, 2, 4, 6] } });
    expect(reducer(edited, { type: 'apply' }).calendar).toEqual({ done: [mon], pending: [] });
  });
  it('verwirft unbekannte Hintergrund-IDs', () => {
    const s = { ...initial(1), backgrounds: { Monolith: 'invalid' } };
    expect(decode(JSON.stringify({ v: 1, state: s }))).toEqual(initial());
  });
  it('behält freie Zeitübungen getrennt vom geprüften Katalog', () => {
    const s = initial(6);
    const d = s.drafts.free;
    d.days = [2];
    d.frequency = 1;
    d.names = { plan: 'Test', A: 'Daheim' };
    d.kit = ['mat'];
    d.exercises = ['own-1'];
    d.custom = { 'own-1': { name: 'Plank', measure: 'time', gear: 'mat' } };
    const active = reducer(s, { type: 'apply' });
    expect(decode(JSON.stringify({ v: 1, state: active }))).toEqual(active);
    expect(detail(d, 'own-1')).toBe('Zeit · Matte');
    expect(prescription(d, evaluate(d).plan.units[0].slots[0])).toBe('2 Sätze');
    expect(catalog.has('own-1')).toBe(false);
  });
});
