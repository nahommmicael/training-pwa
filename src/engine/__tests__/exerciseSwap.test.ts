import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  describeBiomechanicalDifferences,
  getSwapRecommendations,
  sanitizeSlotAlternatives,
  searchSwapExercises,
} from '../exerciseSwap';
import {
  buildActiveSetsForExercise,
  finishActiveWorkout,
  getHistoryForExercise,
  startWorkoutFromTemplate,
  swapRemaining,
} from '../workoutActions';
import { estimateSwapWeightKg, evaluateExerciseProgression } from '../progression';
import {
  beginnerAlternatives,
  homeExerciseAlternatives,
  SEED_EXERCISES,
  SEED_TEMPLATES,
} from '../../db/seedPlanV2';
import { db, ensureSeeded, saveExerciseSetup } from '../../db/database';
import { buildBackupV2Payload, importFullBackup } from '../../db/backup';
import type { Exercise, ExercisePreference, WorkoutLog, WorkoutTemplate } from '../../types/training';

const exercisesMap = new Map<string, Exercise>(SEED_EXERCISES.map((ex) => [ex.id, ex]));

function makeLog(exerciseId: string, weightKg: number, reps = 10, finishedAt = Date.now() - 86_400_000): WorkoutLog {
  const ex = exercisesMap.get(exerciseId)!;
  return {
    id: `wl_${exerciseId}_${finishedAt}`,
    profileId: 'profile_default',
    templateId: 'torso_a',
    templateTitle: 'Torso A',
    startedAt: finishedAt - 3600_000,
    finishedAt,
    durationSec: 3600,
    lowSleepMode: false,
    totalVolumeKg: weightKg * reps * 3,
    totalSets: 3,
    entries: [
      {
        exerciseId: ex.id,
        exerciseName: ex.name,
        primaryMuscle: ex.primaryMuscle,
        sets: [
          { weightKg, reps, setType: 'normal' },
          { weightKg, reps, setType: 'normal' },
          { weightKg, reps, setType: 'normal' },
        ],
        bestE1Rm: weightKg * (1 + reps / 30),
        isPr: false,
        finishedAt,
      },
    ],
  };
}

describe('exerciseSwap engine', () => {
  it('prioritizes personally saved slot alternatives in user-defined order and sanitizes duplicates/primary', () => {
    const clean = sanitizeSlotAlternatives(
      'incline_chest_press',
      ['db_incline_press', 'incline_chest_press', 'flat_db_press', 'db_incline_press'],
      exercisesMap,
    );
    expect(clean).toEqual(['db_incline_press', 'flat_db_press']);

    const current = exercisesMap.get('incline_chest_press')!;
    const res = getSwapRecommendations({
      currentExercise: current,
      slotPrimaryExerciseId: current.id,
      slotAlternativeIds: ['flat_db_press', 'db_incline_press'],
      allExercises: SEED_EXERCISES,
      exercisesMap,
      templates: SEED_TEMPLATES,
      logs: [],
      lang: 'de',
      limit: 5,
    });

    expect(res.recommended.length).toBeLessThanOrEqual(5);
    expect(res.recommended[0].exercise.id).toBe('flat_db_press');
    expect(res.recommended[0].origin).toBe('saved');
    expect(res.recommended[1].exercise.id).toBe('db_incline_press');
    expect(res.recommended[1].origin).toBe('saved');
  });

  it('prefers confirmed equipment, matching movement pattern, own history and saved setup', () => {
    const current = exercisesMap.get('incline_chest_press')!;
    const logs = [makeLog('db_incline_press', 22, 10)];
    const prefs: ExercisePreference[] = [
      {
        profileId: 'profile_default',
        exerciseId: 'db_incline_press',
        setup: { seat: '30°' },
        updatedAt: Date.now(),
      },
    ];

    const res = getSwapRecommendations({
      currentExercise: current,
      slotPrimaryExerciseId: current.id,
      slotAlternativeIds: [],
      allExercises: SEED_EXERCISES,
      exercisesMap,
      templates: SEED_TEMPLATES,
      logs,
      exclusions: { exercisePrefs: prefs },
      lang: 'de',
      limit: 5,
    });

    expect(res.recommended[0].exercise.id).toBe('db_incline_press');
    expect(res.recommended[0].equipmentConfidence).toBe('confirmed');
    expect(res.recommended[0].hasOwnHistory).toBe(true);
    expect(res.recommended[0].samePattern).toBe(true);
  });

  it('filters excludedExerciseIds, excludedMovements, ExercisePreference.excluded, and archived exercises in both recommendations and search', () => {
    const current = exercisesMap.get('incline_chest_press')!;
    const archivedCustom: Exercise = {
      ...exercisesMap.get('flat_db_press')!,
      id: 'custom_archived_press',
      name: 'Archivierte Presse',
      isCustom: true,
      isArchived: true,
    };
    const allWithArchived = [...SEED_EXERCISES, archivedCustom];
    const mapWithArchived = new Map(allWithArchived.map((e) => [e.id, e]));

    const exclusions = {
      excludedExerciseIds: ['db_incline_press'],
      excludedMovements: ['horizontalPush'],
      exercisePrefs: [
        {
          profileId: 'profile_default',
          exerciseId: 'barbell_incline_bench',
          setup: {},
          excluded: true,
          updatedAt: Date.now(),
        },
      ],
    };

    const rec = getSwapRecommendations({
      currentExercise: current,
      slotPrimaryExerciseId: current.id,
      slotAlternativeIds: ['db_incline_press', 'barbell_incline_bench'],
      allExercises: allWithArchived,
      exercisesMap: mapWithArchived,
      templates: SEED_TEMPLATES,
      logs: [],
      exclusions,
      lang: 'de',
    });

    const recIds = rec.recommended.map((c) => c.exercise.id);
    expect(recIds).not.toContain('db_incline_press');
    expect(recIds).not.toContain('barbell_incline_bench');
    expect(recIds).not.toContain('flat_db_press'); // excluded via horizontalPush
    expect(recIds).not.toContain('custom_archived_press');
    expect(rec.excludedCount).toBeGreaterThanOrEqual(3);

    const searchRes = searchSwapExercises({
      query: 'bankdrücken',
      currentExercise: current,
      allExercises: allWithArchived,
      exercisesMap: mapWithArchived,
      templates: SEED_TEMPLATES,
      logs: [],
      exclusions,
      lang: 'de',
    });
    const searchIds = searchRes.map((c) => c.exercise.id);
    expect(searchIds).not.toContain('db_incline_press');
    expect(searchIds).not.toContain('barbell_incline_bench');
    expect(searchIds).not.toContain('flat_db_press');
    expect(searchIds).not.toContain('custom_archived_press');
  });

  it('does not pretend studio machines are available in a home plan and uses homeExerciseAlternatives', () => {
    const current = exercisesMap.get('bw_squat')!;
    const homeTpl: WorkoutTemplate = {
      id: 'home_a',
      code: 'Home A',
      title: 'Ganzkörper',
      subtitle: 'Zuhause',
      estimatedMinutes: 35,
      order: 1,
      slots: [
        {
          slotId: 'h1',
          primaryExerciseId: 'bw_squat',
          alternativeExerciseIds: [],
          targetSets: 3,
          minReps: 12,
          maxReps: 20,
          restSeconds: 60,
        },
      ],
    };

    const res = getSwapRecommendations({
      currentExercise: current,
      slotPrimaryExerciseId: current.id,
      slotAlternativeIds: [],
      allExercises: SEED_EXERCISES,
      exercisesMap,
      templates: [homeTpl],
      logs: [],
      sourceTemplateKey: 'home_full_body',
      lang: 'de',
      limit: 5,
    });

    expect(res.isHomePlan).toBe(true);
    // Must not auto-suggest unconfirmed studio machines like leg_press_mid or hack_squat
    const recIds = res.recommended.map((c) => c.exercise.id);
    expect(recIds).not.toContain('leg_press_mid');
    expect(recIds).not.toContain('hack_squat');
    // Must surface bodyweight home alternatives from homeExerciseAlternatives
    expect(recIds).toContain('bw_reverse_lunge');
    expect(homeExerciseAlternatives.bw_squat).toContain('bw_reverse_lunge');
  });

  it('handles missing suitable equipment gracefully without fabricating availability and allows safe manual search', () => {
    const current = exercisesMap.get('hip_adduction_machine')!;
    const homeTpl: WorkoutTemplate = {
      id: 'home_a',
      code: 'Home A',
      title: 'Home',
      subtitle: '',
      estimatedMinutes: 30,
      order: 1,
      slots: [
        {
          slotId: 'h1',
          primaryExerciseId: 'plank',
          alternativeExerciseIds: [],
          targetSets: 3,
          minReps: 30,
          maxReps: 60,
          restSeconds: 60,
        },
      ],
    };

    // Exclude all floor bodyweight alternatives for adduction so recommendations can be empty
    const res = getSwapRecommendations({
      currentExercise: current,
      slotPrimaryExerciseId: current.id,
      slotAlternativeIds: [],
      allExercises: SEED_EXERCISES,
      exercisesMap,
      templates: [homeTpl],
      logs: [],
      exclusions: { excludedExerciseIds: ['bw_reverse_lunge', 'goblet_squat', 'bw_squat'] },
      sourceTemplateKey: 'home_full_body',
      lang: 'de',
    });

    expect(res.recommended.every((c) => c.exercise.equipment !== 'machine')).toBe(true);

    const manual = searchSwapExercises({
      query: 'glute',
      currentExercise: current,
      allExercises: SEED_EXERCISES,
      exercisesMap,
      templates: [homeTpl],
      logs: [],
      exclusions: { excludedExerciseIds: ['bw_reverse_lunge', 'goblet_squat', 'bw_squat'] },
      sourceTemplateKey: 'home_full_body',
      lang: 'de',
    });
    expect(manual.length).toBeGreaterThan(0);
    // Unconfirmed machine found manually is transparently marked as unknown availability
    const hipThrustMachine = manual.find((c) => c.exercise.id === 'hip_thrust_machine');
    if (hipThrustMachine) {
      expect(hipThrustMachine.equipmentConfidence).toBe('unknown');
    }
  });

  it('surfaces concise, accurate biomechanical differences between source and replacement', () => {
    const machinePress = exercisesMap.get('incline_chest_press')!;
    const dbPress = exercisesMap.get('db_incline_press')!;
    const diffsPress = describeBiomechanicalDifferences(machinePress, dbPress, 'de');
    expect(diffsPress).toContain('Frei (KH) statt Maschine');
    expect(diffsPress.length).toBeLessThanOrEqual(2);

    const legPress = exercisesMap.get('leg_press_mid')!;
    const legExt = exercisesMap.get('leg_extension')!;
    const diffsLeg = describeBiomechanicalDifferences(legPress, legExt, 'de');
    expect(diffsLeg).toContain('Isolation statt Verbund');

    const backSquat = exercisesMap.get('barbell_back_squat')!;
    const diffsAxial = describeBiomechanicalDifferences(legPress, backSquat, 'de');
    expect(diffsAxial.length).toBeLessThanOrEqual(2);
    expect(diffsAxial.some((d) => d.includes('Frei (LH)') || d.includes('Rumpf'))).toBe(true);
  });

  it('preserves existing seed alternatives (beginnerAlternatives & homeExerciseAlternatives)', () => {
    expect(beginnerAlternatives.captain_chair_leg_raise.length).toBeGreaterThan(0);
    expect(beginnerAlternatives.pull_up_free).toContain('assisted_pullup');
    expect(homeExerciseAlternatives.bw_squat).toContain('bw_reverse_lunge');
    expect(SEED_TEMPLATES[0].slots[0].alternativeExerciseIds.length).toBeGreaterThan(0);
  });
});

describe('workout swap integration, partial sets, separate history & backup roundtrip', () => {
  beforeEach(async () => {
    await db.close();
    await Dexie.delete('training-partner-db');
    await db.open();
    await ensureSeeded();
  });

  it('keeps completed sets on original exercise, keeps progression histories separate, and leaves template untouched on temporary swap', async () => {
    const template = (await db.templates.get('torso_a'))!;
    const originalPrimaryId = template.slots[0].primaryExerciseId;
    const replacementId = 'db_incline_press';
    const originalEx = exercisesMap.get(originalPrimaryId)!;
    const replacementEx = exercisesMap.get(replacementId)!;

    const active = await startWorkoutFromTemplate({
      template,
      exercisesMap,
      logs: [],
      userBodyweightKg: 80,
    });

    // Complete 1 of 3 sets on original exercise
    active.exercises[0].sets[0].completed = true;
    active.exercises[0].sets[0].weightKg = 50;
    active.exercises[0].sets[0].reps = 10;

    // Conservative swap estimate when replacement has no own history
    const estKg = estimateSwapWeightKg({
      fromExercise: originalEx,
      toExercise: replacementEx,
      currentWeightKg: 50,
      userBodyweightKg: 80,
    });
    expect(estKg).toBeGreaterThan(0);
    expect(estKg).toBeLessThan(25); // conservative per-hand dumbbell estimate

    const newSets = buildActiveSetsForExercise({
      exercise: replacementEx,
      targetSets: active.exercises[0].sets.length,
      minReps: active.exercises[0].minReps,
      maxReps: active.exercises[0].maxReps,
      historyNewestFirst: [],
      userBodyweightKg: 80,
      startWeightOverrideKg: estKg,
    });

    const swapped = swapRemaining(active, 0, replacementId, newSets, estKg, replacementEx);
    // Split into 2 rows: completed set stays with original, remaining 2 sets move to replacement
    expect(swapped.exercises[0].exerciseId).toBe(originalPrimaryId);
    expect(swapped.exercises[0].sets).toHaveLength(1);
    expect(swapped.exercises[1].exerciseId).toBe(replacementId);
    expect(swapped.exercises[1].sets).toHaveLength(2);
    expect(swapped.exercises[1].planSlotId).toBe(template.slots[0].slotId);
    expect(swapped.exercises[1].swapEstimateKg).toBe(estKg);

    // Finish remaining 2 sets on replacement
    swapped.exercises[1].sets[0].completed = true;
    swapped.exercises[1].sets[0].weightKg = 18;
    swapped.exercises[1].sets[0].reps = 10;
    swapped.exercises[1].sets[1].completed = true;
    swapped.exercises[1].sets[1].weightKg = 18;
    swapped.exercises[1].sets[1].reps = 10;

    const settings = (await db.settings.get('app'))!;
    const templates = await db.templates.toArray();
    const { log } = await finishActiveWorkout({
      active: swapped,
      exercisesMap,
      previousLogs: [],
      templates,
      settings,
      userBodyweightKg: 80,
    });

    // Both exercises logged separately with their own sets
    const origHist = getHistoryForExercise(originalPrimaryId, [log]);
    const replHist = getHistoryForExercise(replacementId, [log]);
    expect(origHist).toHaveLength(1);
    expect(origHist[0].sets).toHaveLength(1);
    expect(origHist[0].sets[0].weightKg).toBe(50);

    expect(replHist).toHaveLength(1);
    expect(replHist[0].sets).toHaveLength(2);
    expect(replHist[0].sets[0].weightKg).toBe(18);

    // Progression evaluation stays separate per exercise
    const replProg = evaluateExerciseProgression({
      exercise: replacementEx,
      logs: [log],
      slot: {
        slotId: template.slots[0].slotId,
        targetSets: 3,
        minReps: 8,
        maxReps: 12,
      },
      templateId: template.id,
      userBodyweightKg: 80,
    });
    expect(replProg.history.entries[0]?.exerciseId).toBe(replacementId);
    expect(replProg.progression.suggestedWeightKg).toBe(18);

    // Temporary swap must NOT modify template
    const templateAfter = (await db.templates.get('torso_a'))!;
    expect(templateAfter.slots[0].primaryExerciseId).toBe(originalPrimaryId);
  });

  it('persists personal alternatives, exclusions and exercise preferences across Backup v2 export/import', async () => {
    const now = Date.now();
    await db.exercises.bulkPut(SEED_EXERCISES);
    const profileId = 'profile_swap_test';
    const planId = 'plan_swap_test';
    await db.profiles.put({
      id: profileId,
      name: 'Test',
      activePlanId: planId,
      createdAt: now,
      onboardingCompletedAt: now,
      workoutsSinceBackup: 0,
      excludedExerciseIds: ['barbell_bench_press'],
      excludedMovements: ['verticalPush'],
    });
    const updatedUnits = SEED_TEMPLATES.map((u) =>
      u.id === 'torso_a'
        ? {
            ...u,
            slots: u.slots.map((s, idx) =>
              idx === 0
                ? { ...s, alternativeExerciseIds: ['flat_db_press', 'db_incline_press'] }
                : s,
            ),
          }
        : u,
    );
    await db.plans.put({
      id: planId,
      profileId,
      name: 'Standard',
      status: 'active',
      revision: 1,
      splitRule: 'torso_limbs_standard',
      units: updatedUnits,
      cyclePositionIds: updatedUnits.map((u) => u.id),
      scheduleState: {
        nextTemplateId: 'torso_a',
        templateQueue: updatedUnits.map((u) => u.id),
      },
      createdAt: now,
      updatedAt: now,
    });
    await db.templates.bulkPut(updatedUnits);
    await db.settings.put({
      id: 'app',
      activeProfileId: profileId,
      nextTemplateId: 'torso_a',
      soundEnabled: true,
      workoutsSinceBackup: 0,
      installHintDismissed: true,
    });
    await saveExerciseSetup('db_incline_press', { seat: '30°', notes: 'Bank 2' });
    await db.exercisePrefs.put({
      profileId,
      exerciseId: 'pec_deck_butterfly',
      setup: {},
      excluded: true,
      updatedAt: now,
    });

    const payload = await buildBackupV2Payload();

    // Wipe DB and restore from backup
    await db.close();
    await Dexie.delete('training-partner-db');
    await db.open();
    await db.exercises.bulkPut(SEED_EXERCISES);
    await importFullBackup(JSON.stringify(payload));

    const restoredTpl = (await db.templates.get('torso_a'))!;
    expect(restoredTpl.slots[0].alternativeExerciseIds).toEqual([
      'flat_db_press',
      'db_incline_press',
    ]);

    const restoredProfile = (await db.profiles.get(profileId))!;
    expect(restoredProfile.excludedExerciseIds).toEqual(['barbell_bench_press']);
    expect(restoredProfile.excludedMovements).toEqual(['verticalPush']);

    const restoredPrefs = await db.exercisePrefs.where('profileId').equals(profileId).toArray();
    const dbPressPref = restoredPrefs.find((p) => p.exerciseId === 'db_incline_press');
    const pecDeckPref = restoredPrefs.find((p) => p.exerciseId === 'pec_deck_butterfly');
    expect(dbPressPref?.setup.seat).toBe('30°');
    expect(dbPressPref?.setup.notes).toBe('Bank 2');
    expect(pecDeckPref?.excluded).toBe(true);
  });
});
