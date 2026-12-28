import { describe, expect, it } from 'vitest';
import { SEED_EXERCISES } from '../../db/seedPlanV2';
import { getMuscleLabel, localizeExerciseName } from '../../i18n';
import {
  editDistance,
  matchesExerciseSearch,
  normalizeSearchText,
  rankExercisesBySearch,
  scoreExerciseSearch,
} from '../exerciseSearch';

const searchDe = (query: string) =>
  rankExercisesBySearch(
    SEED_EXERCISES,
    query,
    (ex) => localizeExerciseName(ex.id, ex.name, 'de'),
    (ex) => getMuscleLabel(ex.primaryMuscle, 'de'),
  );

const searchEn = (query: string) =>
  rankExercisesBySearch(
    SEED_EXERCISES,
    query,
    (ex) => localizeExerciseName(ex.id, ex.name, 'en'),
    (ex) => getMuscleLabel(ex.primaryMuscle, 'en'),
  );

describe('Intelligent local exercise search', () => {
  it('1. finds exercises by primary and secondary muscle groups + everyday terms (DE & EN)', () => {
    const chestIds = searchDe('Brust').map((e) => e.id);
    expect(chestIds).toContain('horizontal_chest_press');
    expect(chestIds).toContain('flat_db_press');
    expect(chestIds).toContain('pec_deck_butterfly');
    expect(chestIds).toContain('dip_free');

    const chestEnIds = searchEn('Chest').map((e) => e.id);
    expect(chestEnIds).toContain('horizontal_chest_press');
    expect(chestEnIds).toContain('pec_deck_butterfly');

    const gluteIds = searchDe('Hintern').map((e) => e.id);
    expect(gluteIds).toContain('glute_hyperextension');
    const poIds = searchDe('Po').map((e) => e.id);
    expect(poIds).toContain('glute_hyperextension');

    const backIds = searchDe('Rücken').map((e) => e.id);
    expect(backIds).toContain('lat_pulldown_wide');
    expect(backIds).toContain('chest_supported_machine_row');

    const armIds = searchDe('Arme').map((e) => e.id);
    expect(armIds).toContain('preacher_curl');
    expect(armIds).toContain('overhead_cable_triceps');

    const legIds = searchDe('Beine').map((e) => e.id);
    expect(legIds).toContain('leg_press_mid');
    expect(legIds).toContain('seated_leg_curl');
  });

  it('2. resolves DE/EN synonyms and gym slang', () => {
    expect(searchDe('Chest Press').map((e) => e.id)).toContain('horizontal_chest_press');
    expect(searchDe('Pec Deck').map((e) => e.id)).toContain('pec_deck_butterfly');
    expect(searchDe('Fliegende').map((e) => e.id)).toContain('pec_deck_butterfly');
    expect(searchDe('Lat Pulldown').map((e) => e.id)).toContain('lat_pulldown_wide');
    expect(searchDe('RDL').map((e) => e.id)).toContain('db_rdl');
    expect(searchDe('Dumbbell').map((e) => e.id)).toContain('flat_db_press');
    expect(searchDe('KH').map((e) => e.id)).toContain('flat_db_press');
    expect(searchDe('Cable').map((e) => e.id)).toContain('cable_fly_mid');
    expect(searchDe('Kabel').map((e) => e.id)).toContain('cable_fly_mid');
    expect(searchDe('LH').map((e) => e.id)).toContain('barbell_bench_press');
    expect(searchDe('Barbell').map((e) => e.id)).toContain('barbell_bench_press');
  });

  it('3. matches movement & equipment keywords including multi-word natural queries', () => {
    const pushFront = searchDe('Brust vorne schieben').map((e) => e.id);
    expect(pushFront.slice(0, 5)).toContain('horizontal_chest_press');
    expect(pushFront).toContain('flat_db_press');

    const pullBack = searchDe('Rücken ziehen').map((e) => e.id);
    expect(pullBack).toContain('lat_pulldown_wide');
    expect(pullBack).toContain('chest_supported_machine_row');

    const machineChest = searchDe('Brust Maschine').map((e) => e.id);
    expect(machineChest).toContain('horizontal_chest_press');
    expect(machineChest).not.toContain('flat_db_press');
  });

  it('4. normalizes umlauts, ignores word order and tolerates light typos (>= 4 chars)', () => {
    expect(normalizeSearchText('Schräg-Bankdrücken (Gesäß)')).toBe('schraeg bankdruecken gesaess');
    expect(editDistance('brustprese', 'brustpresse', 2)).toBe(1);
    expect(editDistance('latpuldown', 'latpulldown', 2)).toBe(1);

    // Umlaut normalization
    expect(searchDe('Rumaenisches Kreuzheben').map((e) => e.id)).toContain('db_rdl');
    expect(searchDe('Schraegbankdruecken').map((e) => e.id)).toContain('db_incline_press');

    // Word order independence
    const a = searchDe('Kurzhantel Bankdrücken').map((e) => e.id);
    const b = searchDe('Bankdrücken Kurzhantel').map((e) => e.id);
    expect(a).toEqual(b);
    expect(a).toContain('flat_db_press');

    // Light typo tolerance
    expect(searchDe('Brustprese').map((e) => e.id)).toContain('horizontal_chest_press');
    expect(searchDe('Latpuldown').map((e) => e.id)).toContain('lat_pulldown_wide');
  });

  it('ranks exact name > synonym/alias > primary muscle > movement/secondary muscle', () => {
    const chestPress = SEED_EXERCISES.find((e) => e.id === 'horizontal_chest_press')!;
    const dbPress = SEED_EXERCISES.find((e) => e.id === 'flat_db_press')!;
    const fly = SEED_EXERCISES.find((e) => e.id === 'pec_deck_butterfly')!;

    // Query: "Brustpresse" -> exact name (Brustpresse) > synonym (Bankdrücken)
    const sExact = scoreExerciseSearch(
      chestPress,
      'Brustpresse',
      localizeExerciseName(chestPress.id, chestPress.name, 'de'),
      getMuscleLabel(chestPress.primaryMuscle, 'de'),
    );
    const sAlias = scoreExerciseSearch(
      dbPress,
      'Brustpresse',
      localizeExerciseName(dbPress.id, dbPress.name, 'de'),
      getMuscleLabel(dbPress.primaryMuscle, 'de'),
    );
    expect(sExact).toBeGreaterThan(sAlias);
    expect(sAlias).toBeGreaterThan(0);

    // Query: "Brust" -> direct name (Brustpresse) > primary muscle (Butterfly)
    const results = searchDe('Brust');
    const idxPress = results.findIndex((e) => e.id === 'horizontal_chest_press');
    const idxFly = results.findIndex((e) => e.id === 'pec_deck_butterfly');
    expect(idxPress).toBeGreaterThanOrEqual(0);
    expect(idxFly).toBeGreaterThan(idxPress);

    // Query: "Trizeps" -> primary triceps > secondary triceps (e.g. chest press)
    const tricepsResults = searchDe('Trizeps');
    const idxPrimary = tricepsResults.findIndex((e) => e.id === 'overhead_cable_triceps');
    const idxSecondary = tricepsResults.findIndex((e) => e.id === 'horizontal_chest_press');
    expect(idxPrimary).toBeGreaterThanOrEqual(0);
    expect(idxSecondary).toBeGreaterThan(idxPrimary);

    // Non-matching query returns false
    expect(
      matchesExerciseSearch(
        fly,
        'Wadenheben',
        localizeExerciseName(fly.id, fly.name, 'de'),
        getMuscleLabel(fly.primaryMuscle, 'de'),
      ),
    ).toBe(false);
  });
});
