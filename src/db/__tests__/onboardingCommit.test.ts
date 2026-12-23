import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, seedDatabase } from '../database';
import { getTemplateShortCode } from '../../engine/schedule';
import {
  buildWorkoutTemplatesFromOnboarding,
  commitOnboardingPlan,
  mondayIndexToJsWeekday,
  shouldShowInitialOnboarding,
} from '../onboardingCommit';
import { blankDraft, goals } from '../../components/onboarding/onboardingEngine';
import type { BodyMetric, WorkoutLog } from '../../types/training';

describe('Onboarding Commit & Schutz bestehender Daten', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await seedDatabase(db);
  });

  it('zeigt initiales Onboarding nur für wirklich neue Nutzer ohne Daten', () => {
    expect(
      shouldShowInitialOnboarding({
        profile: {
          id: 'p1',
          name: 'Test',
          createdAt: 1,
          workoutsSinceBackup: 0,
          excludedExerciseIds: [],
          excludedMovements: [],
        },
        logsCount: 0,
        metricsCount: 0,
        hasActiveWorkout: false,
      }),
    ).toBe(true);

    expect(
      shouldShowInitialOnboarding({
        profile: undefined,
        logsCount: 1,
        metricsCount: 0,
        hasActiveWorkout: false,
      }),
    ).toBe(false);

    expect(
      shouldShowInitialOnboarding({
        profile: undefined,
        logsCount: 0,
        metricsCount: 2,
        hasActiveWorkout: false,
      }),
    ).toBe(false);

    expect(
      shouldShowInitialOnboarding({
        profile: undefined,
        logsCount: 0,
        metricsCount: 0,
        hasActiveWorkout: true,
      }),
    ).toBe(false);

    expect(
      shouldShowInitialOnboarding({
        profile: {
          id: 'p1',
          name: 'Test',
          createdAt: 1,
          onboardingCompletedAt: Date.now(),
          workoutsSinceBackup: 0,
          excludedExerciseIds: [],
          excludedMovements: [],
        },
        logsCount: 0,
        metricsCount: 0,
        hasActiveWorkout: false,
      }),
    ).toBe(false);
  });

  it('konvertiert Wochentage (Mo=0..So=6) korrekt auf JS Date.getDay()', () => {
    expect([0, 1, 2, 3, 4, 5, 6].map(mondayIndexToJsWeekday)).toEqual([1, 2, 3, 4, 5, 6, 0]);
  });

  it('übernimmt neuen Plan, archiviert alten Plan und lässt Trainings- & Körperdaten 100 % intakt', async () => {
    const existingLog: WorkoutLog = {
      id: 'log_keep_me',
      profileId: 'profile_default',
      templateId: 'torso_a',
      templateTitle: 'TORSO A',
      startedAt: Date.now() - 3600000,
      finishedAt: Date.now() - 600000,
      durationSec: 3000,
      lowSleepMode: false,
      totalVolumeKg: 4200,
      totalSets: 14,
      entries: [],
    };
    const existingMetric: BodyMetric = {
      id: 'bm_keep_me',
      profileId: 'profile_default',
      date: '2026-12-20',
      weightKg: 78.4,
      waistCm: 82,
      createdAt: Date.now() - 1000,
    };
    await db.workoutLogs.put(existingLog);
    await db.bodyMetrics.put(existingMetric);

    const draft = {
      ...blankDraft('glute_three'),
      bodyForm: 'Weiblich' as const,
      goal: goals[3],
      days: [0, 2, 4], // Mo, Mi, Fr -> JS [1, 3, 5]
      frequency: 3,
    };

    const result = await commitOnboardingPlan(draft);

    expect(result.templateIds).toHaveLength(3);
    expect(await db.workoutLogs.get('log_keep_me')).toEqual(existingLog);
    expect(await db.bodyMetrics.get('bm_keep_me')).toEqual(existingMetric);

    const plans = await db.plans.toArray();
    const activePlans = plans.filter((p) => p.status === 'active');
    const archivedPlans = plans.filter((p) => p.status === 'archived');
    expect(activePlans).toHaveLength(1);
    expect(activePlans[0].sourceTemplateKey).toBe('glute_three');
    expect(archivedPlans.length).toBeGreaterThanOrEqual(1);

    const profile = await db.profiles.get(result.profileId);
    expect(profile?.onboardingCompletedAt).toBeGreaterThan(0);
    expect(profile?.bodyForm).toBe('female');
    expect(profile?.auth?.mode).toBe('local');

    const settings = await db.settings.get('app');
    expect(settings?.trainingWeekdays).toEqual([1, 3, 5]);
    expect(settings?.trackedMeasures).toEqual(['waist', 'hip', 'thigh']);
  });

  it('behält bei Aesthetic Torso/Limbs die bestehenden Template-IDs bei', () => {
    const built = buildWorkoutTemplatesFromOnboarding(blankDraft('split'));
    expect(built.templates.map((t) => t.id)).toEqual(['torso_a', 'limbs_a', 'torso_b', 'limbs_b']);
  });

  it('erzeugt kompakte Kalender-Kürzel automatisch und respektiert eigene Kürzel', () => {
    expect(getTemplateShortCode('TORSO A')).toBe('TA');
    expect(getTemplateShortCode('LIMBS B')).toBe('LB');
    expect(getTemplateShortCode('Ganzkörper A')).toBe('GA');
    expect(getTemplateShortCode('Ganzkörper B')).toBe('GB');
    expect(getTemplateShortCode('Upper A · V-Form & Schulter')).toBe('UA');
    expect(getTemplateShortCode('Push')).toBe('PU');
    expect(getTemplateShortCode('Pull')).toBe('PL');
    expect(getTemplateShortCode('Beine & Po')).toBe('BP');
    expect(getTemplateShortCode('Ganzkörper A', 'gk1')).toBe('GK1');
  });

  it('übernimmt Übungstausch auch bei direkt gewählten Vorlagen', () => {
    const draft = {
      ...blankDraft('split'),
      swaps: { tb_6: 'face_pulls' },
    };
    const built = buildWorkoutTemplatesFromOnboarding(draft);
    const torsoB = built.templates.find((t) => t.id === 'torso_b');
    expect(torsoB?.slots.find((s) => s.slotId === 'tb_6')?.primaryExerciseId).toBe('face_pulls');
  });
});
