import { describe, expect, it } from 'vitest';
import {
  CARDIO_INTERVAL_PRESETS,
  CARDIO_MACHINES,
  computeCardioRecoveryPenalty,
  computeIntervalTotalMinutes,
  computeIntervalTotalSeconds,
  estimateCardioLoad,
  formatCardioBrief,
  getCardioMachine,
  summarizeCardioLogs,
  type LoggedCardioEntry,
} from '../cardio';
import { checkTimeRecoveryStatus, computeWeeklySchedule, toLocalDateKey } from '../schedule';
import { dashboardData, localDay, muscleReadiness, symmetry } from '../../components/progress/dashboardData';
import { SEED_EXERCISES, SEED_TEMPLATES } from '../../db/seedPlanV2';
import type { WorkoutLog } from '../../types/training';

function makeCardioEntry(overrides?: Partial<LoggedCardioEntry>): LoggedCardioEntry {
  const base: LoggedCardioEntry = {
    id: 'c_1',
    machineId: 'treadmill',
    machineName: 'Laufband',
    mode: 'steady',
    durationMinutes: 20,
    effort: 'moderate',
    estimatedLoad: 110,
  };
  return { ...base, ...overrides };
}

describe('Indoor-Gym Cardio engine (Paket 3)', () => {
  it('provides 12 curated indoor gym machines (8 core + 4 extended) with unique IDs and DE/EN labels', () => {
    expect(CARDIO_MACHINES).toHaveLength(12);
    expect(CARDIO_MACHINES.filter((m) => m.tier === 'core')).toHaveLength(8);
    expect(CARDIO_MACHINES.filter((m) => m.tier === 'extended')).toHaveLength(4);
    const ids = new Set(CARDIO_MACHINES.map((m) => m.id));
    expect(ids.size).toBe(12);
    for (const m of CARDIO_MACHINES) {
      expect(m.nameDe.trim().length).toBeGreaterThan(0);
      expect(m.nameEn.trim().length).toBeGreaterThan(0);
      expect(m.primaryRegions.length).toBeGreaterThan(0);
    }
    expect(CARDIO_INTERVAL_PRESETS.length).toBeGreaterThanOrEqual(2);
  });

  it('computes interval totals and honest approximate load defensively against invalid inputs', () => {
    expect(computeIntervalTotalSeconds({ workSec: 30, restSec: 30, rounds: 8 })).toBe(480);
    expect(computeIntervalTotalMinutes({ workSec: 30, restSec: 30, rounds: 8 })).toBe(8);

    const easy = estimateCardioLoad({
      machineId: 'treadmill',
      mode: 'steady',
      durationMinutes: 20,
      effort: 'easy',
    });
    const hardIntervals = estimateCardioLoad({
      machineId: 'airbike',
      mode: 'intervals',
      durationMinutes: 20,
      effort: 'hard',
      metrics: { distanceKm: 5 },
    });
    expect(easy).toBeGreaterThan(0);
    expect(hardIntervals).toBeGreaterThan(easy);

    // Defensive guards
    expect(
      estimateCardioLoad({
        machineId: 'treadmill',
        mode: 'steady',
        durationMinutes: Number.NaN,
        effort: 'moderate',
      }),
    ).toBe(0);
    expect(
      estimateCardioLoad({
        machineId: 'treadmill',
        mode: 'steady',
        durationMinutes: -5,
        effort: 'moderate',
      }),
    ).toBe(0);
  });

  it('maps realistic dampened recovery impulses per machine (lower, posterior chain, upper)', () => {
    const stairPenalty = computeCardioRecoveryPenalty([
      {
        entry: makeCardioEntry({ machineId: 'stairmaster', estimatedLoad: 120 }),
        ageHours: 2,
      },
    ]);
    expect(stairPenalty.quads).toBeGreaterThan(stairPenalty.biceps);
    expect(stairPenalty.quads).toBeLessThanOrEqual(30);

    const rowPenalty = computeCardioRecoveryPenalty([
      {
        entry: makeCardioEntry({ machineId: 'rowing_machine', estimatedLoad: 120 }),
        ageHours: 2,
      },
    ]);
    expect(rowPenalty.lats).toBeGreaterThan(rowPenalty.chest);

    const armPenalty = computeCardioRecoveryPenalty([
      {
        entry: makeCardioEntry({ machineId: 'arm_ergometer', estimatedLoad: 100 }),
        ageHours: 2,
      },
    ]);
    expect(armPenalty.front_delts).toBeGreaterThan(armPenalty.calves);

    // Entries older than 48h have zero residual penalty
    const oldPenalty = computeCardioRecoveryPenalty([
      {
        entry: makeCardioEntry({ machineId: 'airbike', estimatedLoad: 150 }),
        ageHours: 60,
      },
    ]);
    expect(oldPenalty.quads).toBe(0);
    expect(getCardioMachine('curved_treadmill').nameDe).toBe('Laufband ohne Motor');
  });

  it('keeps dashboard strength volume, symmetry, and PRs strictly separated from cardio logs', () => {
    const nowMs = Date.UTC(2026, 11, 20, 12, 0, 0);
    const today = localDay(nowMs);
    const exMap = new Map(SEED_EXERCISES.map((e) => [e.id, e]));

    const cardioOnlyLog: WorkoutLog = {
      id: 'wl_cardio_1',
      templateId: 'cardio_standalone',
      templateTitle: 'Cardio · Laufband',
      startedAt: nowMs - 25 * 60 * 1000,
      finishedAt: nowMs - 5 * 60 * 1000,
      durationSec: 1200,
      lowSleepMode: false,
      totalVolumeKg: 0,
      totalSets: 0,
      entries: [],
      cardioEntries: [makeCardioEntry({ durationMinutes: 20, estimatedLoad: 110 })],
    };

    const data = dashboardData([cardioOnlyLog], exMap, today, 28, 'de');
    expect(data.summary.total).toBe(0);
    expect(data.summary.hasData).toBe(false);
    expect(data.summary.gaps).toBe(false);
    expect(data.cardioSummary.totalMinutes).toBe(20);
    expect(data.cardioSummary.totalEstimatedLoad).toBe(110);
    expect(data.cardioSummary.sessionsCount).toBe(1);
    expect(data.cardioSummary.topMachineId).toBe('treadmill');
    expect(data.trainingDays).toBe(1);

    const sym = symmetry(data.summary);
    expect(sym.push).toBe(0);
    expect(sym.pull).toBe(0);
    expect(sym.quad).toBe(0);
    expect(sym.ham).toBe(0);

    const readiness = muscleReadiness([cardioOnlyLog], exMap, nowMs);
    expect(Number.isFinite(readiness.quads.readiness)).toBe(true);
    expect(readiness.quads.readiness).toBeLessThan(100);
    expect(readiness.quads.readiness).toBeGreaterThanOrEqual(70);
    expect(formatCardioBrief({ machineId: 'airbike', mode: 'intervals', intervals: { workSec: 30, restSec: 30, rounds: 8 } }, 'de')).toBe(
      'Airbike · 8× 30/30 s',
    );
    expect(summarizeCardioLogs([cardioOnlyLog]).entriesCount).toBe(1);
  });

  it('prevents standalone cardio from marking planned strength days complete or causing strength recovery conflicts', () => {
    const monday = new Date(2026, 11, 21, 10, 0, 0); // Monday
    const todayKey = toLocalDateKey(monday);
    const cardioLog: WorkoutLog = {
      id: 'wl_cardio_mon',
      templateId: 'cardio_standalone',
      templateTitle: 'Cardio · Treppensteiger',
      startedAt: monday.getTime() - 3 * 3600 * 1000,
      finishedAt: monday.getTime() - 2 * 3600 * 1000,
      durationSec: 1200,
      lowSleepMode: false,
      totalVolumeKg: 0,
      totalSets: 0,
      entries: [],
      cardioEntries: [makeCardioEntry({ machineId: 'stairmaster', estimatedLoad: 115 })],
    };

    const schedule = computeWeeklySchedule({
      now: monday,
      logs: [cardioLog],
      templates: SEED_TEMPLATES,
      nextTemplateId: SEED_TEMPLATES[0].id,
      trainingWeekdays: [1, 2, 4, 5],
    });
    const todaySlot = schedule.days.find((d) => d.dateKey === todayKey)!;
    expect(todaySlot.status).toBe('due_today');

    const rec = checkTimeRecoveryStatus({
      nowMs: monday.getTime(),
      logs: [cardioLog],
      templates: SEED_TEMPLATES,
      candidateTemplate: SEED_TEMPLATES[0],
    });
    expect(rec.kind).toBe('ready');
  });
});
