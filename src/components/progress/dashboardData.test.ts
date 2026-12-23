import { describe, it, expect } from 'vitest';
import {
  dashboardData,
  dayNumber,
  measurements,
  profileRows,
  localDay,
  weeklyInsight,
} from './dashboardData';
import { SEED_EXERCISES } from '../../db/seedPlanV2';
import type { WorkoutLog } from '../../types/training';
const ex = SEED_EXERCISES[0];
const exercises = new Map([[ex.id, ex]]);
const now = dayNumber('2026-03-30');
function session(offset: number, id: string, score = 50): WorkoutLog {
  const finishedAt = new Date(2026, 2, 30 - offset, 12).getTime();
  return {
    id,
    profileId: 'a',
    planId: 'p',
    planRevision: 2,
    finishedAt,
    startedAt: finishedAt - 300000,
    durationSec: 300,
    templateId: 'a',
    templateTitle: 'A',
    lowSleepMode: false,
    totalSets: 1,
    totalVolumeKg: 350,
    entries: [
      {
        exerciseId: ex.id,
        exerciseName: ex.name,
        primaryMuscle: ex.primaryMuscle,
        sets: [{ weightKg: 35, reps: 10, rir: 'optimal' }],
        bestE1Rm: score,
        isPr: false,
      },
    ],
  };
}
describe('Produktverlauf', () => {
  it.each([7, 28, 90] as const)('filtert %i lokale Tage ohne Vorgriff', (period) => {
    const d = dashboardData(
      [0, period - 1, period, -1].map((n) => session(n, String(n))),
      exercises,
      now,
      period,
    );
    expect(d.trainingDays).toBe(2);
    expect(d.summary.total).toBe(2);
    expect(localDay(new Date(2026, 2, 30, 0, 1).getTime())).toBe(now);
  });
  it('erhält getrennte Einheiten, Profil- und Planbezug und zählt Nebenrollen separat', () => {
    const rows = [session(0, '1'), session(0, '2'), session(120, '3')];
    const copy = structuredClone(rows);
    const d = dashboardData(rows, exercises, now, 'all');
    expect(d.summary.total).toBe(3);
    expect(d.trainingDays).toBe(2);
    expect(d.weeks[0].count).toBe(2);
    expect(d.summary.rows.find((r) => r.id === 'triceps')).toMatchObject({ involved: 3, sets: 0 });
    expect(d.recent.at(-1)?.log).toMatchObject({ planId: 'p', planRevision: 2, id: '2' });
    expect(rows).toEqual(copy);
  });
  it('isoliert Profile und unklare alte Daten', () => {
    const rows = [
      session(1, 'a'),
      { ...session(1, 'b'), profileId: 'b' },
      { ...session(1, 'c'), profileId: undefined },
    ];
    expect(profileRows(rows, 'a', false).map((l) => l.id)).toEqual(['a']);
    expect(profileRows(rows, 'b', false).map((l) => l.id)).toEqual(['b']);
    expect(profileRows(rows, 'a', true).map((l) => l.id)).toEqual(['a', 'c']);
  });
  it('weist unbekannte Übungen keiner Brust zu', () => {
    const d = dashboardData([session(1, 'x')], new Map(), now, 7);
    expect(d.summary.unknown).toBe(1);
    expect(d.summary.rows.find((r) => r.id === 'chest')?.sets).toBe(0);
  });
  it('berechnet Rekorde nach Korrektur oder Löschung neu', () => {
    const row = session(0, 'new', 60),
      old = session(10, 'old');
    expect(dashboardData([row, old], exercises, now, 7).record).toBeDefined();
    expect(dashboardData([row], exercises, now, 7).record).toBeUndefined();
    row.entries[0].bestE1Rm = 40;
    expect(dashboardData([row, old], exercises, now, 7).record).toBeUndefined();
  });
  it('behandelt Lücken, Einzelmessungen und Mehrfacheinträge pro Tag', () => {
    const rows = [
      { id: 'a', date: '2026-03-30', weightKg: 72, createdAt: 3 },
      { id: 'b', date: '2026-03-30', weightKg: 71, createdAt: 2 },
      { id: 'c', date: '2026-03-16', weightKg: 78, createdAt: 1 },
      { id: 'd', date: '2026-03-29', waistCm: 82, extraMeasures: { hip: 96, arm: 35.5 }, createdAt: 4 },
    ];
    const m = measurements(rows, now, 28);
    expect(m.weight.current7dAvg).toBe(72);
    expect(m.weight.weeklyDeltaKg).toBeNull();
    expect(m.waist).toEqual([{ date: '2026-03-29', value: 82 }]);
    expect(m.byMeasure.hip).toEqual([{ date: '2026-03-29', value: 96 }]);
    expect(m.byMeasure.arm).toEqual([{ date: '2026-03-29', value: 35.5 }]);
  });
  it('erzeugt ruhige, datenbasierte Hinweise für Wochenziel und Zeitraum', () => {
    const empty = dashboardData([], exercises, now, 28);
    expect(
      weeklyInsight({
        recent: empty.recent,
        summary: empty.summary,
        goal: 3,
        completedThisWeek: 0,
        weekSets: 0,
        period: 28,
        totalSessions: 0,
        today: now,
      }),
    ).toContain('ersten Einheit');

    const logs = [session(0, 'a'), session(1, 'b'), session(2, 'c'), session(7, 'd')];
    const d = dashboardData(logs, exercises, now, 7);
    const done = weeklyInsight({
      recent: d.recent,
      summary: d.summary,
      goal: 3,
      completedThisWeek: 3,
      weekSets: 12,
      period: 7,
      totalSessions: d.totalSessions,
      today: now,
    });
    expect(done).toContain('Wochenziel erfüllt (3/3)');
    expect(done).toContain('12\u00a0Arbeitssätze');

    const span = weeklyInsight({
      recent: d.recent,
      summary: d.summary,
      goal: 4,
      completedThisWeek: 2,
      weekSets: 8,
      period: 28,
      totalSessions: d.totalSessions,
      today: now,
    });
    expect(span.length).toBeGreaterThan(10);
    expect(span.length).toBeLessThan(95);
  });
});
