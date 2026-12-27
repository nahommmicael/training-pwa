import { toLocalDateKey } from './schedule';
import type { BodyMetric, Exercise, WorkoutLog } from '../types/training';
import type { DailyHealthSample, HealthDataProvider, HealthSnapshot } from './healthFusion';
import type { PreviewHealthMode } from '../config/previewFlags';

export interface HealthPreviewData {
  provider: HealthDataProvider;
  logs: WorkoutLog[];
  bodyMetrics: BodyMetric[];
  creatineStartDate?: string;
}
function dateAt(now: Date, offset: number): Date {
  const date = new Date(now);
  date.setDate(date.getDate() + offset);
  date.setHours(12, 0, 0, 0);
  return date;
}
/** Synthetic context is only passed into the Health card, and never written to training history. */
export function createHealthPreview(mode: Exclude<PreviewHealthMode, 'off'>, now: Date, exercises: Map<string, Exercise>): HealthPreviewData {
  const day = (offset: number) => toLocalDateKey(dateAt(now, offset));
  const profile = mode === 'deficit' ? { current: 79.5, before: 80, protein: 1.2, sleep: 7.1 }
    : mode === 'sleep_plateau' ? { current: 80, before: 80, protein: 1.6, sleep: 5.7 }
      : mode === 'creatine' ? { current: 81.2, before: 80, protein: 1.6, sleep: 7.3 }
        : { current: 80, before: 80, protein: 1.8, sleep: 7.7 };
  const samples: DailyHealthSample[] = [];
  if (mode !== 'none') for (let offset = -27; offset <= 0; offset++) {
    if (mode === 'sleep_only') samples.push({ date: day(offset), sleepHours: 7.6 });
    else samples.push({ date: day(offset), sleepHours: profile.sleep,
      proteinGrams: Math.round(profile.current * profile.protein * 10) / 10,
      caloriesKcal: mode === 'deficit' ? 2000 : 2500,
      bodyweightKg: offset >= -6 ? profile.current : profile.before });
  }
  const snapshot: HealthSnapshot = { state: mode === 'none' ? 'no_samples' : mode === 'sleep_only' ? 'partial' : 'connected', samples };
  const exercise = exercises.get('horizontal_chest_press') ?? [...exercises.values()].find(ex => !ex.isTimeBased);
  const makeLog = (offset: number, strength: number): WorkoutLog => {
    const finishedAt = dateAt(now, offset).getTime();
    return { id: `health-preview-${offset}`, templateId: 'health-preview', templateTitle: 'Training', startedAt: finishedAt - 1800000, finishedAt, durationSec: 1800, lowSleepMode: false,
      totalSets: exercise ? 6 : 0, totalVolumeKg: exercise ? strength * 6 * 8 : 0,
      entries: exercise ? [{ exerciseId: exercise.id, exerciseName: exercise.name, primaryMuscle: exercise.primaryMuscle,
        sets: Array.from({ length: 6 }, () => ({ weightKg: strength * .8, reps: 8, rir: 'optimal' })), bestE1Rm: strength, isPr: false }] : [] };
  };
  const bodyMetrics: BodyMetric[] = mode === 'creatine' ? [-12, -1].map(offset => ({ id: `health-preview-waist-${offset}`, date: day(offset), createdAt: dateAt(now, offset).getTime(), waistCm: 80 })) : [];
  return { provider: { async readSnapshot() { return snapshot; } }, logs: [makeLog(-9, 60), makeLog(-2, mode === 'optimal' ? 64 : 60)], bodyMetrics,
    creatineStartDate: mode === 'creatine' ? day(-8) : undefined };
}
