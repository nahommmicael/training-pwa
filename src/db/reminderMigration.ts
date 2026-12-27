import { db } from './database';
import { normalizeRoutine, normalizeTrainingReminders, SUPPLEMENT_LEGACY_KEY, TRAINING_REMINDER_LEGACY_KEY } from '../engine/reminderPreferences';

function readLegacy(key: string): unknown {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null'); } catch { return null; }
}

/** The presence of the canonical fields is the migration marker. Commit before removing legacy data. */
export async function migrateReminderPreferences(): Promise<void> {
  const migrated = await db.transaction('rw', db.settings, async () => {
    const settings = await db.settings.get('app');
    if (!settings) return false;
    await db.settings.update('app', {
      supplementRoutine: settings.supplementRoutine ?? normalizeRoutine(readLegacy(SUPPLEMENT_LEGACY_KEY)),
      trainingReminders: settings.trainingReminders ?? normalizeTrainingReminders(readLegacy(TRAINING_REMINDER_LEGACY_KEY)),
    });
    return true;
  });
  if (!migrated) return;
  try {
    localStorage.removeItem(SUPPLEMENT_LEGACY_KEY);
    localStorage.removeItem(TRAINING_REMINDER_LEGACY_KEY);
  } catch { /* Already persisted in Dexie. */ }
}
