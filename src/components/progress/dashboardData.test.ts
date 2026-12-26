import { describe, it, expect } from 'vitest';
import {
  bestWorkingSet,
  dashboardData,
  dayNumber,
  measurements,
  muscleReadiness,
  profileRows,
  localDay,
  weeklyInsight,
  symmetry,
} from './dashboardData';
import { SEED_EXERCISES } from '../../db/seedPlanV2';
import { chestBreakdown, recoveryBand, summarize, type Region } from '../../../shared/atlas/data';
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
  it('ordnet Brustübungen aus dem Katalog anhand ihres Schwerpunkts zu, ohne Sätze doppelt zu zählen', () => {
    const catalog = new Map(SEED_EXERCISES.map((exercise) => [exercise.id, exercise]));
    const log = session(0, 'chest');
    log.entries = ['incline_chest_press', 'flat_db_press', 'assisted_dips', 'low_to_high_cable_fly'].map((id) => {
      const exercise = catalog.get(id)!;
      return { ...log.entries[0], exerciseId: id, exerciseName: exercise.name, primaryMuscle: exercise.primaryMuscle };
    });
    const summary = dashboardData([log], catalog, now, 7).summary;
    const chest = summary.rows.find((row) => row.id === 'chest')!;
    expect(chest.sets).toBe(4);
    expect(chestBreakdown(chest.direct).map(({ section, sets }) => ({ section, sets }))).toEqual([
      { section: 'upper', sets: 2 }, { section: 'middle', sets: 1 }, { section: 'lower', sets: 1 },
    ]);
  });

  it('zeigt fehlende und nicht eindeutig zuordenbare Brust-Schwerpunkte separat', () => {
    const chest = summarize([{ day: now, entries: [{ main: 'chest', name: 'Spezialübung', sets: 3 }] }]).rows.find((row) => row.id === 'chest')!;
    expect(chestBreakdown(chest.direct).map(({ sets }) => sets)).toEqual([0, 0, 0, 3]);
  });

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
    expect(done.length).toBeGreaterThan(15);
    expect(done).not.toContain('—');
    expect(done).toMatch(/kg|Wdh\.|t |Rekord|Sätze|Einheit/);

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
    expect(span).not.toContain('—');
  });
});

describe('recoveryBand', () => {
  it('kehrt die Richtung um: 4 = frisch (100 %), 0 = belegt (0–24 %)', () => {
    expect(recoveryBand(100)).toBe(4);
    expect(recoveryBand(96)).toBe(4);
    expect(recoveryBand(75)).toBe(3);
    expect(recoveryBand(50)).toBe(2);
    expect(recoveryBand(25)).toBe(1);
    expect(recoveryBand(24)).toBe(1);
    expect(recoveryBand(0)).toBe(0);
  });

  it('klemmt Ausreißer defensiv auf 0–100', () => {
    expect(recoveryBand(120)).toBe(4);
    expect(recoveryBand(-5)).toBe(0);
  });
});

describe('bestWorkingSet, Readiness & Symmetrie', () => {
  it('wählt den besten Arbeitssatz statt sets[0]', () => {
    const entry: WorkoutLog['entries'][number] = {
      exerciseId: 'incline_chest_press',
      exerciseName: 'Schräg-Brustpresse',
      primaryMuscle: 'chest_upper',
      sets: [
        { weightKg: 35, reps: 10, rir: 'optimal' },
        { weightKg: 40, reps: 8, rir: 'optimal' },
      ],
      bestE1Rm: 0,
      isPr: false,
    };
    const best = bestWorkingSet(entry)!;
    expect(best.weightKg).toBe(40);

    const assistedExercise = SEED_EXERCISES.find((e) => e.id === 'assisted_pullup')!;
    const assistedEntry: WorkoutLog['entries'][number] = {
      ...entry,
      exerciseId: 'assisted_pullup',
      sets: [
        { weightKg: 20, reps: 10, rir: 'optimal' },
        { weightKg: 15, reps: 10, rir: 'optimal' },
      ],
    };
    expect(bestWorkingSet(assistedEntry, assistedExercise)!.weightKg).toBe(15);
  });

  it('berechnet Readiness: frisch > ermüdet durch limit-last', () => {
    const nowMs = Date.now();
    const mk = (hoursAgo: number, rir: 'optimal' | 'limit'): WorkoutLog => ({
      id: `l_${hoursAgo}`,
      profileId: 'a',
      templateId: 'a',
      templateTitle: 'A',
      startedAt: nowMs - hoursAgo * 3600000 - 300000,
      finishedAt: nowMs - hoursAgo * 3600000,
      durationSec: 300,
      lowSleepMode: false,
      totalSets: 1,
      totalVolumeKg: 350,
      entries: [
        {
          exerciseId: 'incline_chest_press',
          exerciseName: 'Schräg-Brustpresse',
          primaryMuscle: 'chest_upper',
          sets: [{ weightKg: 35, reps: 10, rir }],
          bestE1Rm: 46.7,
          isPr: false,
        },
      ],
    });

    const fresh = muscleReadiness([mk(48, 'optimal')], exercises, nowMs);
    const fatigued = muscleReadiness([mk(2, 'limit')], exercises, nowMs);
    expect(fresh.chest.readiness).toBeGreaterThan(fatigued.chest.readiness);
    expect(fatigued.chest.lastLoadHours).toBeLessThan(24);
  });

  it('berechnet Push:Pull und Quad:Ham-Symmetrie mit Schieflage-Status', () => {
    const makeEntry = (id: string, muscle: 'chest' | 'lats' | 'quads' | 'hamstrings', sets: number) => ({
      exerciseId: id,
      exerciseName: id,
      primaryMuscle: muscle,
      sets: Array.from({ length: sets }, () => ({ weightKg: 40, reps: 10, rir: 'optimal' as const })),
      bestE1Rm: 53,
      isPr: false,
    });
    const log: WorkoutLog = {
      id: 'sym',
      templateId: 'a',
      templateTitle: 'A',
      startedAt: Date.now() - 3600000,
      finishedAt: Date.now() - 3600000 + 300000,
      durationSec: 300,
      lowSleepMode: false,
      totalSets: 20,
      totalVolumeKg: 1000,
      entries: [
        makeEntry('chest', 'chest', 10),
        makeEntry('lat', 'lats', 2),
        makeEntry('quad', 'quads', 8),
        makeEntry('ham', 'hamstrings', 2),
      ],
    };
    const sum = summarize([
      {
        day: localDay(log.finishedAt),
        entries: log.entries.map((e) => ({
          name: e.exerciseName,
          main: e.primaryMuscle as Region,
          secondary: [] as Region[],
          sets: e.sets.length,
        })),
      },
    ]);
    const res = symmetry(sum);
    expect(res.pushPct).toBeGreaterThan(62);
    expect(res.pushPullStatus).toBe('push');
    expect(res.quadHamStatus).toBe('quad');
  });

  it('liefert eine geschlossene 2-Segment-Waage (Summe = 100)', () => {
    const sum = summarize([
      {
        day: localDay(Date.now()),
        entries: [
          { name: 'chest', main: 'chest', secondary: [], sets: 10 },
          { name: 'lat', main: 'lats', secondary: [], sets: 4 },
          { name: 'quad', main: 'quads', secondary: [], sets: 8 },
          { name: 'ham', main: 'hamstrings', secondary: [], sets: 2 },
        ],
      },
    ]);
    const res = symmetry(sum);
    expect(res.pushPct + res.pullPct).toBe(100);
    expect(res.quadPct + res.hamPct).toBe(100);
  });

  it('verzerrt Push:Pull nicht durch Mehrfach-Sekundärmuskeln beim Rudern oder Unterkörper-RDLs', () => {
    // 3 Sätze Brustpresse (chest + front_delts + triceps) vs. 3 Sätze Rudern (upper_back + lats + rear_delts + biceps)
    // plus 3 Sätze RDL (hamstrings + glutes + upper_back) -> Oberkörper Push:Pull muss exakt 50:50 bleiben!
    const sum = summarize([
      {
        day: localDay(Date.now()),
        entries: [
          {
            name: 'Schräg-Brustpresse',
            main: 'chest',
            secondary: ['front_delts', 'triceps'],
            sets: 3,
          },
          {
            name: 'Brustgestütztes Rudern',
            main: 'upper_back',
            secondary: ['lats', 'rear_delts', 'biceps'],
            sets: 3,
          },
          {
            name: 'Rumänisches Kreuzheben',
            main: 'hamstrings',
            secondary: ['glutes', 'upper_back'],
            sets: 3,
          },
        ],
      },
    ]);
    const res = symmetry(sum);
    expect(res.push).toBe(4.5);
    expect(res.pull).toBe(4.5);
    expect(res.pushPct).toBe(50);
    expect(res.pullPct).toBe(50);
    expect(res.pushPullStatus).toBeNull();
  });
});
