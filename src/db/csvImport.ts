import { db } from './database';
import { buildImportPayload, parseWorkoutCsv, type CsvUnit } from '../engine/csvTransfer';
import { getLatestUserBodyweightKg } from '../engine/workoutActions';

export function commitWorkoutCsv(raw: string, overrides: Record<string, string | null>, unit?: CsvUnit) {
  return db.transaction('rw', [db.workoutLogs, db.exercises, db.settings, db.profiles, db.bodyMetrics], async () => {
    const [catalog, existingLogs, settings, metrics] = await Promise.all([
      db.exercises.toArray(), db.workoutLogs.toArray(), db.settings.get('app'), db.bodyMetrics.toArray(),
    ]);
    const profile = settings?.activeProfileId
      ? await db.profiles.get(settings.activeProfileId)
      : await db.profiles.toCollection().first();
    const profileId = profile?.id ?? settings?.activeProfileId;
    // Reparse in the transaction so repeated or concurrent imports cannot duplicate rows.
    const refreshed = parseWorkoutCsv(raw, catalog, existingLogs, { unit, includeWarmups: true });
    const { newLogs, newExercises } = buildImportPayload({
      preview: refreshed,
      mappingOverrides: overrides,
      catalog, existingLogs, profileId,
      userBodyweightKg: getLatestUserBodyweightKg(metrics.filter(m => !m.profileId || m.profileId === profileId), profile?.bodyForm ?? 'neutral'),
    });
    if (newExercises.length) await db.exercises.bulkAdd(newExercises);
    if (newLogs.length) await db.workoutLogs.bulkAdd(newLogs);
    return newLogs;
  });
}
