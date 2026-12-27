import { db } from './database';
import { toLocalDateKey } from '../engine/schedule';
import type { BodyMetric, CircumferenceKey } from '../types/training';

// Re-read inside the transaction so a circumference edit cannot undo a weight correction.
export async function saveBodyMetric(profileId: string | undefined, field: 'weight' | CircumferenceKey,
  value: number, writeHealth: (row: BodyMetric) => void) {
  if (!Number.isFinite(value) || value <= 0) return;
  const now = Date.now();
  const date = toLocalDateKey(new Date(now));
  const saved = await db.transaction('rw', [db.bodyMetrics, db.profiles], async () => {
    const ids = await db.profiles.toCollection().primaryKeys();
    const profile = profileId ?? (ids.length === 1 ? ids[0] : undefined);
    const rows = await db.bodyMetrics.where('date').equals(date).toArray();
    const existing = rows.filter(row => row.profileId === profile || (!row.profileId && ids.length <= 1))
      .sort((a,b) => (b.weightMeasuredAt ?? b.createdAt) - (a.weightMeasuredAt ?? a.createdAt))[0];
    const row: BodyMetric = { ...existing, id: existing?.id ?? 'bm_' + date + '_' + now,
      date, profileId: profile, createdAt: existing?.createdAt ?? now };
    if (field === 'weight') {
      row.source = 'manual';
      row.weightKg = value;
      row.weightMeasuredAt = Math.max(now, (existing?.weightMeasuredAt ?? 0) + 1);
    } else if (field === 'waist') row.waistCm = value;
    else row.extraMeasures = { ...existing?.extraMeasures, [field]: value };
    await db.bodyMetrics.put(row);
    return row;
  });
  if (field === 'weight') writeHealth(saved);
}
