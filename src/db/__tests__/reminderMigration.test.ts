import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Dexie from 'dexie';
import { db, seedDatabase } from '../database';
import { migrateReminderPreferences } from '../reminderMigration';
import { buildBackupV2Payload, importFullBackup } from '../backup';
import { isLocalDataEmpty } from '../nativeBackup';

const routine = { items: [{ id: 21000, name: 'Kreatin', dose: '5 g', time: '09:00', active: true, takenDate: '2026-12-26' }], dismissed: true, nextId: 21001 };
const reminders = { enabled: true, time: '07:45' };
let storage: Map<string, string>;
beforeEach(async () => {
  db.close();
  await Dexie.delete('training-partner-db');
  await db.open();
  await seedDatabase(db);
  storage = new Map([['supplement-routine-v1', JSON.stringify(routine)], ['training-reminders-v1', JSON.stringify(reminders)]]);
  vi.stubGlobal('localStorage', { getItem: (key: string) => storage.get(key) ?? null, removeItem: (key: string) => storage.delete(key) });
});
afterEach(() => vi.unstubAllGlobals());

describe('canonical reminder settings and device backup', () => {
  it('migrates once, preserves the checkmark and keeps canonical updates on a later launch', async () => {
    await migrateReminderPreferences();
    expect(storage.size).toBe(0);
    expect((await db.settings.get('app'))?.supplementRoutine).toEqual(routine);
    expect((await db.settings.get('app'))?.trainingReminders).toEqual(reminders);
    await db.settings.update('app', { trainingReminders: { enabled: false, time: '12:00' } });
    storage.set('training-reminders-v1', JSON.stringify(reminders));
    await migrateReminderPreferences();
    expect((await db.settings.get('app'))?.trainingReminders).toEqual({ enabled: false, time: '12:00' });
  });
  it('backs up both configurations and restores to an empty database without a duplicate seed profile', async () => {
    await migrateReminderPreferences();
    const original = await buildBackupV2Payload();
    expect(original.settings.supplementRoutine).toEqual(routine);
    expect(original.settings.trainingReminders).toEqual(reminders);
    await db.settings.update('app', { supplementRoutine: undefined, trainingReminders: undefined });
    expect(await isLocalDataEmpty()).toBe(true);
    const backup = { ...original, profile: { ...original.profile, id: 'recovered-profile', onboardingCompletedAt: 123 }, plans: original.plans.map(plan => ({ ...plan, profileId: 'recovered-profile' })) };
    await importFullBackup(JSON.stringify(backup), { restoreOnlyIfEmpty: true });
    expect(await db.profiles.count()).toBe(1);
    expect(await isLocalDataEmpty()).toBe(false);
    expect((await db.settings.get('app'))?.supplementRoutine).toEqual(routine);
    expect((await db.settings.get('app'))?.trainingReminders).toEqual(reminders);
    await db.settings.update('app', { trainingReminders: { enabled: false, time: '12:00' } });
    await importFullBackup(JSON.stringify(backup), { restoreOnlyIfEmpty: true });
    expect((await db.settings.get('app'))?.trainingReminders?.enabled).toBe(false);
  });
});
