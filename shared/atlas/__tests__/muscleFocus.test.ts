import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { summarize, type AtlasSession } from '../data';
import {
  buildFocusBreakdown,
  classifyCoreFocus,
  classifyExerciseFocus,
  filterExercisesForAtlasRegion,
  getFocusGroupForRegion,
  sortExercisesPlannedFirst,
  summarizeRegionPlan,
} from '../muscleFocus';
import { db, seedDatabase } from '../../../src/db/database';
import {
  appendExerciseSlotToTemplate,
  isExerciseInTemplate,
  recommendTemplateForExercise,
} from '../../../src/db/planSync';
import { SEED_EXERCISES } from '../../../src/db/seedPlanV2';
import type { Exercise, WorkoutTemplate } from '../../../src/types/training';

describe('Teil 2: Muskel-Schwerpunkte, Filter & In-Plan-Übernahme', () => {
  it('klassifiziert Brust-, Schulter-, Rücken- und Core-Schwerpunkte und splittet Bizeps/Trizeps/Quads/Waden NICHT', () => {
    expect(getFocusGroupForRegion('chest')).toBe('chest');
    expect(getFocusGroupForRegion('front_delts')).toBe('shoulders');
    expect(getFocusGroupForRegion('side_delts')).toBe('shoulders');
    expect(getFocusGroupForRegion('rear_delts')).toBe('shoulders');
    expect(getFocusGroupForRegion('lats')).toBe('back');
    expect(getFocusGroupForRegion('upper_back')).toBe('back');
    expect(getFocusGroupForRegion('lower_back')).toBe('back');
    expect(getFocusGroupForRegion('abs')).toBe('core');
    expect(getFocusGroupForRegion('obliques')).toBe('core');

    // Explicitly NOT split
    expect(getFocusGroupForRegion('biceps')).toBeNull();
    expect(getFocusGroupForRegion('triceps')).toBeNull();
    expect(getFocusGroupForRegion('quads')).toBeNull();
    expect(getFocusGroupForRegion('calves')).toBeNull();

    const upperChest = SEED_EXERCISES.find((e) => e.id === 'db_incline_press')!;
    const midChest = SEED_EXERCISES.find((e) => e.id === 'flat_db_press')!;
    const lowerChest = SEED_EXERCISES.find((e) => e.id === 'decline_bench_press')!;
    const customChest: Exercise = {
      id: 'custom_chest_1',
      name: 'Meine Spezialübung',
      primaryMuscle: 'chest',
      secondaryMuscles: [],
      equipment: 'machine',
      weightUnit: 'total',
      isUnilateral: false,
      stepKg: 2.5,
      cues: [],
      setup: {},
      isCustom: true,
    };

    expect(classifyExerciseFocus(upperChest, 'chest')).toBe('chest_upper');
    expect(classifyExerciseFocus(midChest, 'chest')).toBe('chest_middle');
    expect(classifyExerciseFocus(lowerChest, 'chest')).toBe('chest_lower');
    expect(classifyExerciseFocus(customChest, 'chest')).toBe('chest_other');

    expect(classifyCoreFocus('Kniende Kabel-Crunches', 'kneeling_cable_crunch')).toBe('core_straight');
    expect(classifyCoreFocus('Kabel-Woodchopper (Rotation)', 'cable_woodchopper')).toBe('core_oblique');
    expect(classifyCoreFocus('Unterarmstütz (Plank)', 'plank')).toBe('core_stability');
    expect(classifyCoreFocus('Eigene Rumpfübung', 'custom_core')).toBe('core_other');
  });

  it('erstellt Balance-Breakdown für Brust, Schultern, Rücken und Core und lässt nicht-gesplittete Muskeln null', () => {
    const logs: AtlasSession[] = [
      {
        day: 100,
        entries: [
          { name: 'KH-Schrägbankdrücken (30°)', main: 'chest', sets: 3, chestSection: 'upper' },
          { name: 'Cable Flys am Kabelzug', main: 'chest', sets: 2, chestSection: 'middle' },
          { name: 'Seitheben am Kabelzug', main: 'side_delts', sets: 4 },
          { name: 'Latzug zur Brust', main: 'lats', sets: 4 },
          { name: '45°-Rückenstrecker (Fokus unterer Rücken)', main: 'hamstrings', sets: 2 },
          { name: 'Unterarmstütz (Plank)', main: 'abs', sets: 3 },
        ],
      },
    ];
    const summary = summarize(logs);

    const chest = buildFocusBreakdown('chest', summary, 'de')!;
    expect(chest.rows.map((r) => [r.key, r.sets])).toEqual([
      ['chest_upper', 3],
      ['chest_middle', 2],
      ['chest_lower', 0],
    ]);

    const shoulders = buildFocusBreakdown('rear_delts', summary, 'de')!;
    expect(shoulders.rows.map((r) => [r.key, r.sets, r.isActiveRegion])).toEqual([
      ['front_delts', 0, false],
      ['side_delts', 4, false],
      ['rear_delts', 0, true],
    ]);

    const back = buildFocusBreakdown('lats', summary, 'de')!;
    expect(back.rows.map((r) => [r.key, r.sets])).toEqual([
      ['back_width', 4],
      ['back_thickness', 0],
      ['back_lower', 2],
    ]);

    const core = buildFocusBreakdown('abs', summary, 'en')!;
    expect(core.rows.find((r) => r.key === 'core_stability')?.sets).toBe(3);
    expect(core.rows.find((r) => r.key === 'core_oblique')?.sets).toBe(0);

    expect(buildFocusBreakdown('biceps', summary, 'de')).toBeNull();
    expect(buildFocusBreakdown('quads', summary, 'de')).toBeNull();
  });

  it('filtert Übungen nach Schwerpunkt & Gerät und schließt archivierte Custom-Übungen strikt aus', () => {
    const activeCustom: Exercise = {
      id: 'custom_rear_band',
      name: 'Band Pull-Apart',
      primaryMuscle: 'rear_delts',
      secondaryMuscles: [],
      equipment: 'cable',
      weightUnit: 'total',
      isUnilateral: false,
      stepKg: 2.5,
      cues: [],
      setup: {},
      isCustom: true,
    };
    const archivedCustom: Exercise = {
      ...activeCustom,
      id: 'custom_rear_archived',
      name: 'Alte gelöschte Übung',
      isArchived: true,
    };

    const all = [...SEED_EXERCISES, activeCustom, archivedCustom];
    const rear = filterExercisesForAtlasRegion({
      exercises: all,
      region: 'rear_delts',
      focusKey: 'rear_delts',
    });
    expect(rear.some((e) => e.id === 'custom_rear_band')).toBe(true);
    expect(rear.some((e) => e.id === 'custom_rear_archived')).toBe(false);
    expect(rear.some((e) => e.id === 'face_pulls')).toBe(true);
    expect(rear.some((e) => e.id === 'db_lateral_raise')).toBe(false);

    const lowerChestCable = filterExercisesForAtlasRegion({
      exercises: all,
      region: 'chest',
      focusKey: 'chest_lower',
      equipment: 'cable',
    });
    expect(lowerChestCable.map((e) => e.id)).toEqual(['high_to_low_cable_fly']);
  });

  describe('appendExerciseSlotToTemplate & Duplikat-Schutz', () => {
    beforeEach(async () => {
      await db.delete();
      await db.open();
      await seedDatabase(db);
    });

    it('erkennt bereits enthaltene Übungen, verhindert Duplikate, setzt isTimeBased-Defaults und spiegelt in aktiven Plan', async () => {
      const templates = await db.templates.toArray();
      const exercises = await db.exercises.toArray();
      const exMap = new Map(exercises.map((e) => [e.id, e]));
      const targetTpl = templates[0];

      // Choose an exercise not yet in targetTpl
      const standardEx = exercises.find(
        (e) => e.id === 'decline_bench_press' && !isExerciseInTemplate(targetTpl, e.id),
      )!;
      const timedEx = exercises.find((e) => e.id === 'plank' && e.isTimeBased)!;

      // Smart recommendation picks a valid eligible template
      const recId = recommendTemplateForExercise(templates, exMap, standardEx);
      expect(recId).toBeTruthy();

      // Add standard exercise
      const firstAdd = await appendExerciseSlotToTemplate(targetTpl.id, standardEx.id, db);
      expect(firstAdd.added).toBe(true);
      const addedSlot = firstAdd.template!.slots.at(-1)!;
      expect(addedSlot.primaryExerciseId).toBe(standardEx.id);
      expect(addedSlot.minReps).toBe(8);
      expect(addedSlot.maxReps).toBe(12);
      expect(addedSlot.restSeconds).toBe(90);

      // Duplicate add is cleanly prevented
      const dupAdd = await appendExerciseSlotToTemplate(targetTpl.id, standardEx.id, db);
      expect(dupAdd.added).toBe(false);
      expect(dupAdd.reason).toBe('duplicate');

      // Add time-based exercise → 30-60s / 60s rest defaults
      const timedAdd = await appendExerciseSlotToTemplate(targetTpl.id, timedEx.id, db);
      expect(timedAdd.added).toBe(true);
      const timedSlot = timedAdd.template!.slots.at(-1)!;
      expect(timedSlot.minReps).toBe(30);
      expect(timedSlot.maxReps).toBe(60);
      expect(timedSlot.restSeconds).toBe(60);

      // Verify mirror to active plan in db.plans
      const plans = await db.plans.toArray();
      const activePlan = plans.find((p) => p.status === 'active');
      if (activePlan) {
        const mirroredUnit = activePlan.units.find((u) => u.id === targetTpl.id);
        expect(mirroredUnit?.slots.some((s) => s.primaryExerciseId === standardEx.id)).toBe(true);
        expect(mirroredUnit?.slots.some((s) => s.primaryExerciseId === timedEx.id)).toBe(true);
      }
    });
  });

  describe('Im-Plan-Zusammenfassung & Sortierung im Muskel-Detail-Sheet', () => {
    const chestExercises = filterExercisesForAtlasRegion({
      exercises: SEED_EXERCISES,
      region: 'chest',
      focusKey: 'all',
    });

    const makeTemplate = (id: string, code: string, order: number, exIds: string[]): WorkoutTemplate => ({
      id,
      code,
      title: code,
      order,
      slots: exIds.map((primaryExerciseId, idx) => ({
        slotKey: `${id}_${idx}`,
        primaryExerciseId,
        targetSets: 3,
        minReps: 8,
        maxReps: 12,
        restSeconds: 90,
      })),
    });

    it('zählt geplante Übungen je Region, sammelt Einheits-Codes in Plan-Reihenfolge und behandelt 0 Treffer sauber', () => {
      const [first, second] = chestExercises;
      const templates = [
        makeTemplate('t2', 'TORSO B', 2, [second.id]),
        makeTemplate('t1', 'TORSO A', 1, [first.id, second.id]),
        makeTemplate('t3', 'LIMBS A', 3, ['barbell_squat']),
      ];

      const summary = summarizeRegionPlan({
        exercises: chestExercises,
        templates,
      });
      expect(summary.plannedExerciseIds).toEqual([first.id, second.id]);
      expect(summary.templateCodes).toEqual(['TORSO A', 'TORSO B']);

      const empty = summarizeRegionPlan({
        exercises: chestExercises,
        templates: [makeTemplate('t3', 'LIMBS A', 1, ['barbell_squat'])],
      });
      expect(empty).toEqual({ plannedExerciseIds: [], templateCodes: [] });
    });

    it('sortiert geplante Übungen nach oben und behält die relative Reihenfolge bei', () => {
      expect(chestExercises.length).toBeGreaterThanOrEqual(4);
      const plannedA = chestExercises[chestExercises.length - 1];
      const plannedB = chestExercises[2];
      const templates = [makeTemplate('t1', 'TORSO A', 1, [plannedA.id, plannedB.id])];

      const sorted = sortExercisesPlannedFirst(chestExercises, templates);
      expect(sorted.slice(0, 2).map((e) => e.id)).toEqual([plannedB.id, plannedA.id]);
      expect(sorted.length).toBe(chestExercises.length);
    });
  });
});
