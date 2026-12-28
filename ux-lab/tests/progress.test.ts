import { describe, expect, it } from 'vitest';
import { template, applySessionMode } from '../data/catalog';
import { monday, schedule } from '../state/calendar';
import {
  balance,
  appendRecord,
  weightSummary,
  removeRecord,
  sessionKey,
  band,
  capture,
  change,
  consistency,
  est1RM,
  exportCsv,
  history,
  nextCue,
  regionKeys,
  saveRecord,
  series,
  spanDays,
  summarize,
  validProgress,
  within,
  type Session,
} from '../state/progress';
import { initial, reducer } from '../state/state';
import { decode } from '../state/storage';

const plan = template('split');
const start = monday(20810);
const session = (day: number, sets: number, id = 'incline_chest_press') => {
  const unit = plan.units[0];
  return capture(
    day,
    { ...unit, slots: [{ ...unit.slots[0], primaryExerciseId: id, targetSets: sets }] },
    'normal',
  );
};
const points = (reps: number[]) =>
  reps.map((n, i) => ({ kg: 50, reps: n, station: 'A', day: start + i }));
describe('SCI-005 · Arbeitssätze', () => {
  it('ordnet 80 Sätze genau einmal zu, mit 18 getrennten Bereichen inkl. Nebenrollen', () => {
    const result = summarize(plan.units.map((unit, i) => capture(start + i, unit, 'normal')));
    expect(result.total).toBe(80);
    expect(regionKeys).toHaveLength(18);
    expect(regionKeys.map((id) => result.rows.find((row) => row.id === id)?.sets)).toEqual([
      11, 9, 3, 0, 0, 2, 8, 3, 6, 6, 0, 6, 0, 5, 5, 8, 2, 6,
    ]);
    expect(result.rows.find((row) => row.id === 'obliques')?.involved).toBeGreaterThan(0);
    expect(result.rows.find((row) => row.id === 'lower_back')?.involved).toBeGreaterThan(0);
    expect(result.rows.find((row) => row.id === 'traps')?.involved).toBeGreaterThan(0);
    expect(result.rows.find((row) => row.id === 'forearms')?.involved).toBeGreaterThan(0);
  });
  it('zählt Nebenrollen separat und bewahrt die Zuordnung', () => {
    const chest = session(start, 3);
    const arm = session(start + 1, 2, 'cable_triceps_pushdown_rope');
    chest.entries[0].id = 'entfernt';
    const result = summarize([chest, arm]);
    expect(result.total).toBe(5);
    expect(result.rows.find((row) => row.id === 'triceps')).toMatchObject({ sets: 2, involved: 3 });
    expect(result.rows.find((row) => row.id === 'front_delts')).toMatchObject({
      sets: 0,
      involved: 3,
    });
    expect(result.rows[0]).toMatchObject({ id: 'chest', sets: 3 });
  });
  it('trennt Waden von Bauch sowie Null von fehlenden Zuordnungen und fehlenden Logs', () => {
    const calves = session(start, 5, 'leg_press_calf_raise');
    expect(summarize([calves]).rows.find((r) => r.id === 'abs')?.sets).toBe(0);
    expect(summarize([calves]).rows[0]).toMatchObject({ id: 'calves', sets: 5 });
    expect(summarize([session(start, 2, 'custom')])).toMatchObject({ unknown: 2, total: 2 });
    expect(summarize(history({}, [start]))).toMatchObject({ gaps: true, hasData: false });
    expect(summarize(history({}, []))).toMatchObject({ gaps: false, hasData: false });
  });
  it.each([7, 28, 90] as const)('verwendet %i lokale Tage und eine gemeinsame Skala', (n) => {
    const logs = [-n, -n + 1, 0, 1].map((offset) => session(start + offset, 3));
    expect(within(logs, start, n).map((log) => log.day)).toEqual([start - n + 1, start]);
    expect(band(0, n)).toBe(0);
    expect(band(Math.floor((9 * n) / 7) + 1, n)).toBe(4);
  });
  it('bleibt bei Zusatztraining und Moduswechsel konsistent nach dem Neuladen', () => {
    const days = [start, start + 1, start + 2];
    const log = capture(start + 2, applySessionMode(plan.units[0], 'low_sleep'), 'low_sleep', true);
    const state = reducer({ ...initial(5), progress: { anchor: start } }, {
      type: 'calendar',
      calendar: { done: days, pending: [] },
      completed: log,
    });
    const restored = decode(JSON.stringify({ v: 1, state }));
    expect(history(restored.progress!, days).at(-1)).toMatchObject({
      mode: 'low_sleep',
      extra: true,
      entries: log.entries,
    });
    expect(schedule([0, 3], restored.calendar, start + 2)).toMatchObject({
      completed: 2,
      additional: 1,
    });
    expect(
      validProgress({ records: [{ ...log, entries: [{ ...log.entries[0], sets: -1 }] }] }),
    ).toBe(false);
  });
});
describe('Leistung und Historie', () => {
  it('zeigt Wiederholungen bei gleicher Last und lässt gemischte Vergleiche offen', () => {
    expect(change(points([10, 12]))).toMatchObject({ metric: 'reps', delta: 2, record: 'reps' });
    const values = points([8, 7]);
    values[1].kg = 52.5;
    expect(change(values)).toMatchObject({ delta: undefined, metric: null, record: null });
    values[1].reps = 8;
    expect(change(values)).toMatchObject({ metric: 'kg', delta: 2.5, record: 'kg' });
    expect(change(points([8, 8, 8, 9, 8, 9])).sustained).toBe(true);
    expect(change(points([8, 8, 8, 10, 8, 8])).sustained).toBe(false);
  });
  it('setzt bei Änderungen von Modus, Gerät, Reihenfolge oder Pause die Vergleichsreihe aus', () => {
    const logs: Session[] = points([8, 9, 10, 11, 12]).map((point) => {
      const log = session(point.day, 3);
      log.entries[0].first = point;
      return log;
    });
    logs[1].mode = 'express';
    logs[2].entries[0].first!.station = 'B';
    logs[3].entries[0].rest++;
    logs[4].entries.unshift(session(start, 2, 'leg_press_mid').entries[0]);
    const lifts = series(logs, start + 4, 7);
    expect(lifts).toHaveLength(5);
    expect(lifts.every((l) => l.points.length === 1 && !l.record)).toBe(true);
  });
  it('ersetzt eine Messung und berechnet Rekord und Trend neu', () => {
    const before = history({ anchor: start }, []);
    const original = series(before, start, 28).find((l) => l.last.kg === 120)!;
    expect(original).toMatchObject({ record: 'reps', delta: 2 });
    const edited = before.find((l) => l.day === original.last.day)!;
    edited.entries.find((e) => e.first?.kg === 120)!.first!.reps = 10;
    const after = history(saveRecord({ anchor: start }, edited), []);
    expect(after).toHaveLength(before.length);
    expect(series(after, start, 28).find((l) => l.key === original.key)).toMatchObject({
      record: null,
      delta: 0,
    });
    expect(series(after, start, 7).find((l) => l.key === original.key)?.points).toHaveLength(1);
    expect(series(history({}, []), start, 90)).toEqual([]);
  });
  it('berechnet 12-Wochen-Konsistenz, Balance, Plateau, 1RM, Zeitraum Alle und CSV-Export', () => {
    const allLogs = history({ anchor: start }, []);
    expect(within(allLogs, start, 'all')).toHaveLength(allLogs.length);
    expect(spanDays(allLogs, start, 'all')).toBeGreaterThanOrEqual(70);
    expect(validProgress({ period: 'all' })).toBe(true);

    const track = consistency(allLogs, start, 4, 12);
    expect(track.buckets).toHaveLength(12);
    expect(track.totalSessions).toBe(allLogs.length);
    expect(track.streak).toBeGreaterThanOrEqual(8);
    expect(track.buckets.some((b) => b.sets > 0)).toBe(true);

    const fullCycle = summarize(plan.units.map((unit, i) => capture(start + i, unit, 'normal')));
    const bal = balance(fullCycle);
    expect(bal.push + bal.pull).toBeGreaterThan(0);
    expect(bal.pushPct + bal.pullPct).toBe(100);
    expect(bal.upperPct + bal.lowerPct).toBe(100);

    const stalled = change(points([8, 8, 8]));
    expect(stalled.status).toBe('plateau');
    expect(stalled.stallCount).toBe(3);
    expect(est1RM(100, 10)).toBeCloseTo(133.3, 1);

    const lifts = series(allLogs, start, 'all');
    expect(lifts.length).toBeGreaterThan(0);
    const legPress = lifts.find((l) => l.id === 'leg_press_mid')!;
    expect(nextCue(legPress)).toContain('Trainingsplan');

    const csv = exportCsv(allLogs.slice(-2), (d) => 'Tag-' + d);
    expect(csv.split('\n')[0]).toContain('Erster Satz (kg)');
    expect(csv.split('\n').length).toBeGreaterThan(3);
  });
});

describe('UI-016 · belastbare Vergleiche', () => {
  it('behält Einheits-IDs bei Korrektur, Löschen und erneutem Abschluss am selben Tag', () => {
    const first = appendRecord({}, session(start, 3), 3);
    const second = appendRecord(first, { ...session(start, 4), extra: true, separate: true }, 3);
    const logs = history(second, [start]);
    expect(logs).toHaveLength(2);
    expect(validProgress(second)).toBe(true);
    expect(consistency(logs, start, 3).buckets.at(-1)).toMatchObject({
      count: 1,
      extra: 1,
      sets: 7,
    });
    const corrected = saveRecord(second, { ...logs[0], unit: 'A' });
    expect(history(corrected, [start]).map(sessionKey)).toEqual(logs.map(sessionKey));
    const remaining = removeRecord(corrected, logs[1]);
    expect(history(remaining, [start])).toEqual([{ ...logs[0], unit: 'A' }]);
    expect(history(appendRecord(remaining, session(start, 2)), [start])[1].id).not.toEqual(
      logs[1].id,
    );
    expect(exportCsv(logs, String)).toContain(sessionKey(logs[1]));
  });
  it('behält das historische Ziel bei einem Frequenzwechsel und erfindet kein altes Soll', () => {
    const logs = [session(start - 14, 4), { ...session(start - 7, 3), weeklyGoal: 1 }];
    const track = consistency(logs, start, 4, 3);
    expect(track.buckets.map((w) => w.goal)).toEqual([undefined, 1, 4]);
    expect(track.streak).toBe(1);
    expect(track.buckets[0].hit).toBe(false);
  });
  it('stellt gelöschte Beispiele nach dem Laden nicht wieder her', () => {
    const p = { anchor: start };
    const log = history(p, [])[0];
    const after = removeRecord(saveRecord(p, log), log);
    expect(history(JSON.parse(JSON.stringify(after)), [])).toHaveLength(47);
    expect(validProgress(after)).toBe(true);
  });
  it('bezeichnet fallende Werte nicht als Wiederholung', () => {
    expect(change(points([10, 9, 8])).stallCount).toBe(1);
    expect(change(points([10, 9, 8])).status).not.toBe('plateau');
  });
  it('vergleicht zwei vollständige, getrennte Siebentagesmittel', () => {
    const values = [80, ...Array(6).fill(80.4), ...Array(7).fill(79.9)].map((kg) => ({ kg }));
    expect(weightSummary(values).delta).toBe(-0.4);
    expect(weightSummary(values.slice(1)).delta).toBeUndefined();
    expect(weightSummary([]).mean).toBeUndefined();
  });
});

it('übernimmt nachgetragene erste Sätze und trennt unterschiedliche Geräte', () => {
  const rows = ['Kabelzug 1', 'Kabelzug 2', 'Kabelzug 1'].map((station, i) => {
    const log = session(start + i, 3);
    log.entries[0].first = { kg: 45, reps: 8 + i, station };
    return log;
  });
  const data = rows.reduce((p, row) => appendRecord(p, row, 3), {});
  expect(validProgress(data)).toBe(true);
  const lifts = series(history(data, []), start + 2, 7);
  expect(lifts).toHaveLength(2);
  expect(lifts[0]).toMatchObject({ delta: 2, record: 'reps' });
});
