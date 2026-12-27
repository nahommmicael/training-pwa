import { describe, expect, it } from 'vitest';
import { evaluateHealthFusion, disconnectedHealthProvider, formatHealthWeightChange, healthDateRange, type HealthFusionInput, type HealthSnapshot } from '../healthFusion';
import { createHealthPreview } from '../healthPreview';
import { SEED_EXERCISES } from '../../db/seedPlanV2';
import { toLocalDateKey } from '../schedule';
import type { PreviewHealthMode } from '../../config/previewFlags';
import type { WorkoutLog } from '../../types/training';

const now = new Date(2026, 11, 26, 12);
const exercises = new Map(SEED_EXERCISES.map(ex => [ex.id, ex]));
function day(offset: number) {
  const date = new Date(now);
  date.setDate(date.getDate() + offset);
  return toLocalDateKey(date);
}
async function scenario(mode: Exclude<PreviewHealthMode, 'off'>, language: 'de' | 'en' = 'de'): Promise<HealthFusionInput> {
  const data = createHealthPreview(mode, now, exercises);
  return { snapshot: await data.provider.readSnapshot(healthDateRange(now)), logs: data.logs, exercises,
    bodyMetrics: data.bodyMetrics, creatineStartDate: data.creatineStartDate, now, language };
}
function changeLoad(log: WorkoutLog, setCount: number, bestE1Rm: number, dayOffset?: number): WorkoutLog {
  const entry = log.entries[0];
  const date = new Date(`${day(dayOffset ?? -2)}T12:00:00`).getTime();
  return { ...log, startedAt: date - 1800000, finishedAt: date, totalSets: setCount,
    entries: [{ ...entry, bestE1Rm, sets: Array.from({ length: setCount }, () => ({ weightKg: 45, reps: 8, rir: 'optimal' })) }] };
}

describe('health fusion coaching', () => {
  it('prioritizes short sleep and plateau, with the low-sleep mode affordance', async () => {
    const result = evaluateHealthFusion(await scenario('sleep_plateau'));
    expect(result.insight?.id).toBe('sleep_plateau');
    expect(result.insight?.suggestLowSleep).toBe(true);
    expect(result.sleep?.value).toBeCloseTo(5.7);
    expect(result.insight?.text).toContain('kann');
  });
  it('detects the sleep signal from frequent limit sets even without a comparison workout', async () => {
    const input = await scenario('sleep_plateau');
    const current = input.logs[1];
    current.entries[0].sets = current.entries[0].sets.map(set => ({ ...set, rir: 'limit' }));
    input.logs = [current];
    expect(evaluateHealthFusion(input).insight?.id).toBe('sleep_plateau');
  });
  it('warns about potentially insufficient energy only with fast weight loss, high load and falling strength', async () => {
    const input = await scenario('deficit', 'en');
    input.snapshot.samples.forEach(s => { if (s.date >= day(-6)) s.bodyweightKg = 79.1; });
    input.logs[1] = changeLoad(input.logs[1], 45, 54);
    expect(evaluateHealthFusion(input).insight?.id).toBe('low_energy');
    input.logs[1] = changeLoad(input.logs[1], 45, 60);
    expect(evaluateHealthFusion(input).insight?.id).toBe('protein_gap');
  });
  it('includes substantial cardio in the high combined load threshold', async () => {
    const input = await scenario('deficit');
    input.snapshot.samples.forEach(s => { if (s.date >= day(-6)) s.bodyweightKg = 79.1; });
    input.logs[1] = { ...changeLoad(input.logs[1], 35, 54), cardioEntries: [{ id: 'cardio', machineId: 'treadmill', machineName: 'Laufband', mode: 'steady', durationMinutes: 90, effort: 'moderate', estimatedLoad: 200 }] };
    expect(evaluateHealthFusion(input).insight?.id).toBe('low_energy');
  });
  it('identifies lower protein during a deficit in both unit systems', async () => {
    const input = await scenario('deficit');
    const result = evaluateHealthFusion(input);
    expect(result.insight?.id).toBe('protein_gap');
    expect(result.weightChangeKg).toBeCloseTo(-.5);
    expect(result.proteinPerKg).toBeCloseTo(1.2);
    expect(result.insight?.text).toContain('1,8–2,2');
    expect(evaluateHealthFusion({ ...input, weightUnit: 'lbs', language: 'en' }).insight?.text).toContain('0.8–1.0');
  });
  it('suggests a possible creatine-related water gain with separate stable waist readings', async () => {
    const input = await scenario('creatine');
    expect(evaluateHealthFusion(input).insight?.id).toBe('creatine');
    expect(evaluateHealthFusion({ ...input, bodyMetrics: [input.bodyMetrics[0]] }).insight?.id).not.toBe('creatine');
    expect(evaluateHealthFusion({ ...input, creatineStartDate: day(-35) }).insight?.id).not.toBe('creatine');
  });
  it('recognizes recovery after a hard yesterday, adequate nightly sleep and previous-day protein', async () => {
    const input = await scenario('optimal');
    input.logs[1] = changeLoad(input.logs[1], 12, 64, -1);
    expect(evaluateHealthFusion(input).insight?.id).toBe('recovery');
    input.snapshot.samples.find(s => s.date === day(-1))!.proteinGrams = undefined;
    expect(evaluateHealthFusion(input).insight?.id).toBe('momentum');
  });
  it('confirms strength momentum with a calm weight trend and adequate protein', async () => {
    const input = await scenario('optimal', 'en');
    const result = evaluateHealthFusion(input);
    expect(result.state).toBe('connected');
    expect(result.insight?.id).toBe('momentum');
    expect(result.proteinPerKg).toBeCloseTo(1.8);
    expect(result.weightChangeKg).toBe(0);
    expect(result.sleep?.value).toBeCloseTo(7.7);
  });
});

describe('available samples, privacy and display units', () => {
  it('returns a partial result with sleep only, without inventing nutrient zeros or body weight', async () => {
    const result = evaluateHealthFusion(await scenario('sleep_only'));
    expect(result.state).toBe('partial');
    expect(result.sleep?.value).toBeCloseTo(7.6);
    expect(result.protein).toBeUndefined();
    expect(result.calories).toBeUndefined();
    expect(result.proteinPerKg).toBeUndefined();
    expect(result.weightChangeKg).toBeUndefined();
  });
  it('returns no_samples distinctly from the disconnected real provider', async () => {
    const input = await scenario('none');
    expect(evaluateHealthFusion(input)).toEqual({ state: 'no_samples' });
    const disconnected = await disconnectedHealthProvider.readSnapshot(healthDateRange(now));
    expect(evaluateHealthFusion({ ...input, snapshot: disconnected })).toEqual({ state: 'disconnected' });
  });
  it('ignores invalid and duplicate samples and excludes incomplete nutrition today', async () => {
    const input = await scenario('sleep_only');
    const snapshot: HealthSnapshot = { state: 'connected', samples: [
      { date: day(-1), proteinGrams: 100 }, { date: day(-1), sleepHours: 7.5 },
      { date: day(0), proteinGrams: 1 }, { date: day(-2), proteinGrams: 0, caloriesKcal: Number.NaN },
      { date: day(-30), proteinGrams: 200 },
    ] };
    const result = evaluateHealthFusion({ ...input, snapshot });
    expect(result.state).toBe('partial');
    expect(result.protein).toEqual({ value: 100, days: 1 });
    expect(result.calories).toBeUndefined();
    expect(result.sleep).toEqual({ value: 7.5, days: 1 });
    expect(result.insight?.id).toBe('more_data');
  });
  it('conceals weight, implied bodyweight and weight-dependent coaching when privacy is on', async () => {
    const result = evaluateHealthFusion({ ...await scenario('deficit'), hidden: true });
    expect(result.weightChangeKg).toBeUndefined();
    expect(result.weightDays).toBeUndefined();
    expect(result.proteinPerKg).toBeUndefined();
    expect(result.protein).toBeDefined();
    expect(result.insight?.id).not.toBe('protein_gap');
  });
  it('formats canonical kg trends in lbs and localizes the decimal separator', () => {
    expect(formatHealthWeightChange(-.5, 'kg', 'de')).toBe('−0,5 kg/Wo.');
    expect(formatHealthWeightChange(-.5, 'lbs', 'en')).toBe('−1.1 lbs/wk');
    expect(formatHealthWeightChange(1.2, 'lbs', 'de')).toBe('+2,6 lbs/Wo.');
  });
});
