import { describe, expect, it } from 'vitest';
import { SEED_EXERCISES } from '../../db/seedPlanV2';
import {
  buildImportPayload,
  EXERCISE_SYNONYMS,
  exportWorkoutsToCsv,
  parseCsvRows,
  parseWorkoutCsv,
} from '../csvTransfer';
import type { WorkoutLog } from '../../types/training';

describe('Hevy / Strong / App CSV Transfer (Etappe B1)', () => {
  it('parses Hevy CSV, skips warmups, matches catalog exercises & creates custom exercises cleanly', () => {
    const hevyCsv = [
      'title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg,reps,distance_km,duration_seconds,rpe',
      '"Push Day, Heavy",14 Dec 2026, 18:10,14 Dec 2026, 19:05,,Bench Press (Barbell),,,0,warmup,40,10,,,6',
      '"Push Day, Heavy",14 Dec 2026, 18:10,14 Dec 2026, 19:05,,Bench Press (Barbell),,,1,normal,80,8,,,8.5',
      '"Push Day, Heavy",14 Dec 2026, 18:10,14 Dec 2026, 19:05,,Bench Press (Barbell),,,2,normal,80,8,,,10',
      '"Push Day, Heavy",14 Dec 2026, 18:10,14 Dec 2026, 19:05,,Lateral Raise (Dumbbell),,,0,normal,12,14,,,8',
      '"Push Day, Heavy",14 Dec 2026, 18:10,14 Dec 2026, 19:05,,Handstand Push-Up Floor,,,0,normal,0,6,,,9.5',
    ].join('\n');

    // Note: Hevy quotes timestamps that contain commas: "14 Dec 2026, 18:10"
    const quotedHevyCsv = hevyCsv
      .replace(/14 Dec 2026, 18:10/g, '"14 Dec 2026, 18:10"')
      .replace(/14 Dec 2026, 19:05/g, '"14 Dec 2026, 19:05"');

    const preview = parseWorkoutCsv(quotedHevyCsv, SEED_EXERCISES, []);

    expect(preview.format).toBe('hevy');
    expect(preview.newWorkoutCount).toBe(1);
    expect(preview.duplicateWorkoutCount).toBe(0);
    expect(preview.skippedWarmupSets).toBe(1);
    expect(preview.totalWorkingSets).toBe(4);

    const benchMap = preview.mappings.find((m) => m.sourceName === 'Bench Press (Barbell)');
    const latMap = preview.mappings.find((m) => m.sourceName === 'Lateral Raise (Dumbbell)');
    const customMap = preview.mappings.find((m) => m.sourceName === 'Handstand Push-Up Floor');

    expect(benchMap?.matchedExerciseId).toBe('barbell_bench_press');
    expect(latMap?.matchedExerciseId).toBe('db_lateral_raise');
    expect(customMap?.matchedExerciseId).toBeNull();
    expect(customMap?.inferredMuscle).toBe('chest');

    const { newLogs, newExercises } = buildImportPayload({
      preview,
      mappingOverrides: {},
      catalog: SEED_EXERCISES,
      existingLogs: [],
      profileId: 'profile_default',
    });

    expect(newExercises).toHaveLength(1);
    expect(newExercises[0].name).toBe('Handstand Push-Up Floor');
    expect(newExercises[0].isCustom).toBe(true);

    expect(newLogs).toHaveLength(1);
    expect(newLogs[0].templateTitle).toBe('Push Day, Heavy');
    expect(newLogs[0].durationSec).toBe(55 * 60);
    expect(newLogs[0].totalSets).toBe(4);
    expect(newLogs[0].entries[0].exerciseId).toBe('barbell_bench_press');
    expect(newLogs[0].entries[0].sets[1].rir).toBe('limit');
    expect(newLogs[0].entries[0].isPr).toBe(true);
  });

  it('parses Strong CSV with semicolon delimiter, lbs conversion, duration & warmup skipping', () => {
    const strongCsv = [
      'Date;Workout Name;Duration;Exercise Name;Set Order;Weight (lbs);Reps;Distance;Seconds;Notes;Workout Notes;RPE',
      '2026-12-16 17:30:00;Lower Body;1h 05m;Squat (Barbell);W;95;8;;;;;',
      '2026-12-16 17:30:00;Lower Body;1h 05m;Squat (Barbell);1;225;5;;;;;8',
      '2026-12-16 17:30:00;Lower Body;1h 05m;Hip Thrust (Barbell);1;220;10;;;;;9',
    ].join('\n');

    const preview = parseWorkoutCsv(strongCsv, SEED_EXERCISES, []);

    expect(preview.format).toBe('strong');
    expect(preview.newWorkoutCount).toBe(1);
    expect(preview.skippedWarmupSets).toBe(1);
    expect(preview.totalWorkingSets).toBe(2);

    const { newLogs } = buildImportPayload({
      preview,
      mappingOverrides: {},
      catalog: SEED_EXERCISES,
      existingLogs: [],
    });

    expect(newLogs[0].durationSec).toBe(65 * 60);
    expect(newLogs[0].entries[0].exerciseId).toBe('barbell_back_squat');
    // 225 lbs ≈ 102.06 kg -> rounded to 0.5 kg = 102 kg
    expect(newLogs[0].entries[0].sets[0].weightKg).toBe(102);
    expect(newLogs[0].entries[1].exerciseId).toBe('barbell_hip_thrust');
  });

  it('exports workouts to CSV and round-trips cleanly with duplicate detection', () => {
    const sampleLog: WorkoutLog = {
      id: 'log_1',
      templateId: 'torso_a',
      templateTitle: 'TORSO A · Breite & Push',
      startedAt: new Date(2026, 11, 20, 18, 0, 0).getTime(),
      finishedAt: new Date(2026, 11, 20, 18, 48, 0).getTime(),
      durationSec: 48 * 60,
      lowSleepMode: false,
      totalVolumeKg: 2400,
      totalSets: 2,
      entries: [
        {
          exerciseId: 'horizontal_chest_press',
          exerciseName: 'Horizontale Brustpresse am Gerät',
          primaryMuscle: 'chest',
          sets: [
            { weightKg: 80, reps: 10, rir: 'optimal' },
            { weightKg: 80, reps: 10, rir: 'limit' },
          ],
          bestE1Rm: 106.7,
          isPr: true,
        },
      ],
    };

    const csv = exportWorkoutsToCsv([sampleLog]);
    const rows = parseCsvRows(csv);
    expect(rows).toHaveLength(3); // header + 2 sets

    // Re-importing into empty DB restores 1 workout with exact exerciseId
    const freshPreview = parseWorkoutCsv(csv, SEED_EXERCISES, []);
    expect(freshPreview.format).toBe('app');
    expect(freshPreview.newWorkoutCount).toBe(1);
    expect(freshPreview.duplicateWorkoutCount).toBe(0);
    expect(freshPreview.mappings[0].matchedExerciseId).toBe('horizontal_chest_press');

    // Re-importing when sampleLog already exists skips it cleanly as duplicate
    const dupPreview = parseWorkoutCsv(csv, SEED_EXERCISES, [sampleLog]);
    expect(dupPreview.newWorkoutCount).toBe(0);
    expect(dupPreview.duplicateWorkoutCount).toBe(1);
  });

  it('maps every curated Hevy/Strong synonym to an existing catalog exercise ID', () => {
    const validIds = new Set(SEED_EXERCISES.map((e) => e.id));
    const missing = Object.entries(EXERCISE_SYNONYMS)
      .filter(([, id]) => !validIds.has(id))
      .map(([alias, id]) => `${alias} -> ${id}`);
    expect(missing).toEqual([]);
  });

  it('handles time-based (Plank) and assisted/bodyweight exercises accurately in buildImportPayload', () => {
    const csv = [
      'Date;Workout Name;Duration;Exercise Name;Set Order;Weight (kg);Reps;Distance;Seconds;Notes;Workout Notes;RPE',
      '2026-12-18 18:00:00;Core & Pull;40m;Plank;1;0;60;;;;;8',
      '2026-12-18 18:00:00;Core & Pull;40m;Pull Up (Assisted);1;20;10;;;;;8',
    ].join('\n');

    const preview = parseWorkoutCsv(csv, SEED_EXERCISES, []);
    const { newLogs } = buildImportPayload({
      preview,
      mappingOverrides: {},
      catalog: SEED_EXERCISES,
      existingLogs: [],
      userBodyweightKg: 75,
    });

    expect(newLogs).toHaveLength(1);
    const plankEntry = newLogs[0].entries.find((e) => e.exerciseId === 'plank')!;
    const assistedEntry = newLogs[0].entries.find(
      (e) => e.exerciseId === 'assisted_pullup',
    )!;

    // Plank: 0 e1RM, 0 tonnage contribution
    expect(plankEntry.bestE1Rm).toBe(0);
    expect(plankEntry.isPr).toBe(false);

    // Assisted Pull-Up at 75 kg BW with 20 kg assist = 55 kg effective load -> 55 * 10 = 550 kg volume, e1RM = 73.3
    expect(assistedEntry.bestE1Rm).toBeCloseTo(73.3, 1);
    expect(newLogs[0].totalVolumeKg).toBe(550);
  });
});

describe('CSV review in onboarding and settings', () => {
  const german = [
    'Datum;Trainingsname;Dauer;Übungsname;Satzreihenfolge;Gewicht;Wdh.;RPE',
    '14.03.2026, 18:00;Push;00:40:00;Bankdrücken;W;20;10;5',
    '14.03.2026, 18:00;Push;00:40:00;Bankdrücken;D;47,5;9;8,5',
    '14.03.2026, 18:00;Push;00:40:00;Unbekannt;F;50;6;10',
  ].join('\n');

  it('requires an explicit choice for Strong without unit and preserves warmup/drop/failure', () => {
    const preview = parseWorkoutCsv(german, SEED_EXERCISES, [], { includeWarmups: true });
    expect(preview.requiresUnit).toBe(true);
    expect(() => buildImportPayload({ preview, catalog: SEED_EXERCISES, existingLogs: [], mappingOverrides: {} })).toThrow('CSV_UNIT_REQUIRED');
    const confirmed = parseWorkoutCsv(german, SEED_EXERCISES, [], { includeWarmups: true, unit: 'kg' });
    expect(confirmed.totalWorkingSets).toBe(2);
    const { newLogs, newExercises } = buildImportPayload({ preview: confirmed, catalog: SEED_EXERCISES,
      existingLogs: [], mappingOverrides: { Bankdrücken: 'barbell_bench_press', Unbekannt: 'db_lateral_raise' } });
    expect(newExercises).toHaveLength(0);
    expect(newLogs[0].durationSec).toBe(2400);
    expect(newLogs[0].totalSets).toBe(2);
    expect(newLogs[0].entries[0].sets.map(s => s.setType)).toEqual(['warmup', 'drop']);
    expect(newLogs[0].entries[0].sets[1].weightKg).toBe(47.5);
    expect(newLogs[0].entries[1]).toMatchObject({ exerciseId: 'db_lateral_raise', sets: [{ setType: 'failure', feedback: 'limit' }] });
    const lbs = parseWorkoutCsv(german, [], [], { unit: 'lbs' });
    expect(lbs.workouts[0].entries[0].sets[0].weightKg).toBe(21.5);
  });

  it('handles localized Hevy dates and headers, preserves explicit lb, and lets users undo an auto-match', () => {
    const csv = [
      'Titel;Startzeit;Endzeit;Übungstitel;Satzindex;Satztyp;Gewicht (lb);Wiederholungen',
      'Zug;2. März 2026, 09:00;2. März 2026, 10:00;Bench Press (Barbell);0;Aufwärmsatz;95;10',
      'Zug;2. März 2026, 09:00;2. März 2026, 10:00;Bench Press (Barbell);1;Muskelversagen;225;5',
    ].join('\n');
    const preview = parseWorkoutCsv(csv, SEED_EXERCISES, [], { includeWarmups: true, unit: 'kg' });
    expect(preview.format).toBe('hevy');
    expect(preview.units).toEqual(['lbs']);
    expect(preview.mappings[0].matchedExerciseId).toBe('barbell_bench_press');
    const { newExercises, newLogs } = buildImportPayload({ preview, catalog: SEED_EXERCISES, existingLogs: [],
      mappingOverrides: { 'Bench Press (Barbell)': null } });
    expect(newExercises).toHaveLength(1);
    expect(newLogs[0].entries[0].exerciseId).toBe(newExercises[0].id);
    expect(newLogs[0].totalVolumeKg).toBe(510);
    expect(newLogs[0].entries[0].sets[1].setType).toBe('failure');
  });

  it('reads mixed row units, rejects conflicting values, and keeps timed holds', () => {
    const csv = [
      'Date,Workout Name,Exercise Name,Set Order,Weight,Weight Unit,Reps,Seconds',
      '2026-03-19,A,Press,1,100 lb,lbs,8,',
      '2026-03-19,A,Press,D,"20,5",kg,10,',
      '2026-03-19,A,Press,F,50 lbs,kg,8,',
      '2026-03-19,A,Plank,1,0,,,45',
    ].join('\n');
    const preview = parseWorkoutCsv(csv, SEED_EXERCISES, []);
    expect(preview.skippedRows).toBe(1);
    expect(preview.requiresUnit).toBe(false);
    expect(preview.workouts[0].entries[0].sets.map(s => s.weightKg)).toEqual([45.5, 20.5]);
    expect(preview.workouts[0].entries[1].sets[0].reps).toBe(45);
  });
});
