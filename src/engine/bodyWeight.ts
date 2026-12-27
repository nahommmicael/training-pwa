import type { BodyMetric } from '../types/training';
import { toLocalDateKey } from './schedule';

export type HealthWeight = { source: 'apple_health'; timestamp: number; weightKg: number };
export type DailyWeight = { date: string; source: 'manual' | 'apple_health'; timestamp: number; weightKg: number };

// Local date keys are authoritative for historical/manual rows (including legacy imports).
export function dailyWeights(manual: BodyMetric[], health: HealthWeight[] = []) {
  const days = new Map<string, DailyWeight>();
  function add(row: DailyWeight) {
    if (!Number.isFinite(row.weightKg) || row.weightKg <= 0 || !Number.isFinite(row.timestamp)) return;
    const prev = days.get(row.date);
    if (!prev || (prev.source !== row.source ? row.source === 'manual' : row.timestamp > prev.timestamp)) {
      days.set(row.date, row);
    }
  }
  for (const sample of health) {
    if (sample.source === 'apple_health' && Number.isFinite(new Date(sample.timestamp).getTime())) {
      add({ ...sample, date: toLocalDateKey(new Date(sample.timestamp)) });
    }
  }
  for (const row of manual) {
    if (row.weightKg != null) add({ date: row.date, weightKg: row.weightKg, source: 'manual',
      timestamp: row.weightMeasuredAt ?? row.createdAt });
  }
  return [...days.values()].sort((a,b) => a.date.localeCompare(b.date));
}
