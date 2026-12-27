import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import type { LocalNotificationSchema } from '@capacitor/local-notifications';
import { LocalNotifications } from '@capacitor/local-notifications';
import { SEED_EXERCISES, SEED_TEMPLATES } from '../../db/seedPlanV2';
import type { AppSettings, WorkoutLog } from '../../types/training';
import { buildTrainingReminderPlan, DEFAULT_TRAINING_REMINDERS, reconcileTrainingReminders } from '../trainingReminders';
import { computeWeeklySchedule } from '../schedule';

const native = vi.hoisted(() => ({
  enabled: true,
  permission: 'granted' as 'granted' | 'denied',
  pending: new Map<number, LocalNotificationSchema>(),
  delivered: [] as { id: number; title: string; body: string }[],
}));
vi.mock('../nativeBridge', () => ({ isNativeIos: () => native.enabled }));
vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    getPending: vi.fn(async () => ({ notifications: [...native.pending.values()] })),
    getDeliveredNotifications: vi.fn(async () => ({ notifications: native.delivered })),
    checkPermissions: vi.fn(async () => ({ display: native.permission })),
    cancel: vi.fn(async ({ notifications }: { notifications: { id: number }[] }) => {
      for (const n of notifications) native.pending.delete(n.id);
    }),
    removeDeliveredNotifications: vi.fn(async ({ notifications }: { notifications: { id: number }[] }) => {
      native.delivered = native.delivered.filter(n => !notifications.some(x => x.id === n.id));
    }),
    schedule: vi.fn(async ({ notifications }: { notifications: LocalNotificationSchema[] }) => {
      for (const n of notifications) native.pending.set(n.id, n);
      return { notifications: notifications.map(n => ({ id: n.id })) };
    }),
  },
}));

const settings: AppSettings = {
  id: 'app', nextTemplateId: 'torso_a', language: 'de', soundEnabled: true,
  workoutsSinceBackup: 0, installHintDismissed: true,
  trainingWeekdays: [1, 2, 4, 5], planStartDateKey: '2026-12-14',
};
const base = {
  time: DEFAULT_TRAINING_REMINDERS.time,
  settings,
  templates: SEED_TEMPLATES,
  logs: [] as WorkoutLog[],
  exercisesMap: new Map(SEED_EXERCISES.map(e => [e.id, e])),
  hasActiveWorkout: false,
};
function log(dateKey: string): WorkoutLog {
  const end = new Date(`${dateKey}T09:00:00`).getTime();
  return {
    id: 'done', templateId: 'torso_a', templateTitle: 'TORSO A',
    startedAt: end - 45 * 60_000, finishedAt: end,
    durationSec: 2700, lowSleepMode: false, totalSets: 10, totalVolumeKg: 1000, entries: [],
  };
}

describe('training reminder planner', () => {
  it('only plans named training days at the local configured time', () => {
    const plan = buildTrainingReminderPlan({ ...base, now: new Date('2026-12-14T08:00:00') });
    expect(plan.map(p => p.dateKey)).toEqual([
      '2026-12-14', '2026-12-15', '2026-12-17', '2026-12-18',
      '2026-12-21', '2026-12-22', '2026-12-24', '2026-12-25',
    ]);
    expect(plan[0].title).toBe('Heute steht TORSO A an');
    expect(plan[0].at.getHours()).toBe(10);
    expect(plan[0].at.getMinutes()).toBe(0);
    expect(new Set(plan.map(p => p.id)).size).toBe(plan.length);
  });

  it('uses the unit that will be due if the app remains closed and earlier sessions are missed', () => {
    const plan = buildTrainingReminderPlan({ ...base, now: new Date('2026-12-14T08:00:00') });
    const tomorrow = plan.find(p => p.dateKey === '2026-12-15')!;
    const projected = computeWeeklySchedule({
      ...settings, now: tomorrow.at, logs: [], templates: SEED_TEMPLATES,
      exercisesMap: base.exercisesMap,
    });
    expect(tomorrow.title).toBe(`Heute steht ${projected.dueTemplate?.code} an`);
  });

  it('respects completion, shifts and active workouts across the current week', () => {
    const now = new Date('2026-12-14T09:30:00');
    expect(buildTrainingReminderPlan({ ...base, now, logs: [log('2026-12-14')] }).some(p => p.dateKey === '2026-12-14')).toBe(false);
    expect(buildTrainingReminderPlan({ ...base, now, hasActiveWorkout: true }).some(p => p.dateKey === '2026-12-14')).toBe(false);
    const shifted = buildTrainingReminderPlan({
      ...base, now, time: '12:15',
      settings: {
        ...settings, weeklyOverride: {
          weekKey: '2026-12-14', activeDates: ['2026-12-16'],
          dayTemplates: { '2026-12-16': 'limbs_b' },
        },
      },
    });
    const currentWeek = shifted.filter(p => p.dateKey < '2026-12-21');
    expect(currentWeek).toHaveLength(1);
    expect(currentWeek[0].dateKey).toBe('2026-12-16');
    expect(currentWeek[0].at.getHours()).toBe(12);
    expect(currentWeek[0].at.getMinutes()).toBe(15);
    expect(currentWeek[0].title).toContain('LIMBS B');
  });
});

describe('training reminder reconciliation', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-01-04T08:00:00'));
    native.pending.clear();
    native.delivered = [];
    native.enabled = true;
    native.permission = 'granted';
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    });
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('preserves other notifications, leaves identical work alone, cancels changed dates and never sends twice after delivery', async () => {
    native.pending.set(1001, { id: 1001, title: 'Rest', body: 'Rest' });
    native.pending.set(21000, { id: 21000, title: 'Supplement', body: 'Supplement' });
    const current = new Date();
    const planned = buildTrainingReminderPlan({ ...base, now: current });
    const today = planned.find(p => p.dateKey === '2027-01-04')!;
    const tomorrow = planned.find(p => p.dateKey === '2027-01-05')!;
    expect(await reconcileTrainingReminders(true, [today, tomorrow])).toBe('ready');
    expect(native.pending.has(today.id)).toBe(true);
    expect(native.pending.get(today.id)?.interruptionLevel).toBe('active');
    expect(native.pending.get(today.id)?.schedule?.repeats).toBeUndefined();
    vi.mocked(LocalNotifications.schedule).mockClear();

    await reconcileTrainingReminders(true, [today, tomorrow]);
    expect(LocalNotifications.schedule).not.toHaveBeenCalled();

    // A unit is moved before its reminder. The freed day is canceled.
    await reconcileTrainingReminders(true, [today]);
    expect(native.pending.has(tomorrow.id)).toBe(false);

    // Reminder has fired and user clears it; changing time must not send a second one.
    vi.setSystemTime(new Date('2027-01-04T10:30:00'));
    native.pending.delete(today.id);
    const later = { ...today, at: new Date('2027-01-04T12:00:00') };
    await reconcileTrainingReminders(true, [later, tomorrow]);
    expect(native.pending.has(today.id)).toBe(false);
    expect(native.pending.has(tomorrow.id)).toBe(true);

    await reconcileTrainingReminders(false, []);
    expect([...native.pending.keys()].sort()).toEqual([1001, 21000]);
  });

  it('updates the same day ID when a time changes before delivery and clears irrelevant delivered reminders', async () => {
    vi.setSystemTime(new Date('2027-01-11T08:00:00'));
    const plan = buildTrainingReminderPlan({ ...base, now: new Date() });
    const today = plan.find(p => p.dateKey === '2027-01-11')!;
    await reconcileTrainingReminders(true, [today]);
    const changed = { ...today, at: new Date('2027-01-11T11:00:00') };
    await reconcileTrainingReminders(true, [changed]);
    expect(native.pending.get(today.id)?.schedule?.at).toEqual(changed.at);
    expect([...native.pending.keys()]).toEqual([today.id]);

    vi.setSystemTime(new Date('2027-01-11T11:10:00'));
    native.pending.delete(today.id);
    native.delivered.push({ id: today.id, title: today.title, body: today.body }, { id: 1001, title: 'Rest', body: 'Rest' });
    await reconcileTrainingReminders(true, []);
    expect(native.delivered.map(n => n.id)).toEqual([1001]);
  });

  it('does not request permission implicitly or schedule on unsupported devices', async () => {
    const plan = buildTrainingReminderPlan({ ...base, now: new Date() });
    native.permission = 'denied';
    expect(await reconcileTrainingReminders(true, plan)).toBe('permission');
    expect(LocalNotifications.schedule).not.toHaveBeenCalled();
    native.enabled = false;
    expect(await reconcileTrainingReminders(true, plan)).toBe('web');
    expect(LocalNotifications.schedule).not.toHaveBeenCalled();
  });
});
