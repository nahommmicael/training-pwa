import { registerPlugin } from '@capacitor/core';
import { db } from './database';
import { getActiveSQLiteDriver, SQLITE_TRACKED_TABLES } from './sqliteStorage';

const marker = 'omus-erase-pending';
const backup = registerPlugin<{ deleteSnapshot(): Promise<void> }>('LocalBackup');
let running: Promise<void> | undefined;

export function erasePending() {
  try { return localStorage.getItem(marker) === 'confirmed'; } catch { return false; }
}

export function requestErasure() {
  localStorage.setItem(marker, 'confirmed');
  location.reload();
}

export function eraseLocalData() {
  if (!erasePending()) throw new Error('Deletion requires confirmation');
  return running ??= erase();
}

async function erase() {
  const driver = getActiveSQLiteDriver();
  if (driver) {
    await driver.open();
    await backup.deleteSnapshot();
    await driver.saveActiveSession({ sessionJson: null });
    await driver.clearHealthCache();
    const { preferences } = await driver.readPreferences();
    for (const key of Object.keys(preferences)) await driver.writePreference({ key, value: null });
    await driver.writeBatch({ ops: SQLITE_TRACKED_TABLES.map(table => ({ table, op: 'clear' })) });
  }
  await db.transaction('rw', db.tables, async () => {
    for (const table of db.tables) await table.clear();
  });
  sessionStorage.clear();
  for (const key of Object.keys(localStorage)) {
    if (/^(omus[-.:]|training[-.:]|progress-options:|tier-highlight:|atlas-prestige-highlight:|health-weight-|health-opt-in-|coach-insight-cooldown|app-stone-theme)/.test(key) && key !== marker) {
      localStorage.removeItem(key);
    }
  }
  localStorage.removeItem(marker);
}
