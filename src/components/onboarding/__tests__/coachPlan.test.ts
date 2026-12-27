import { describe, expect, it } from 'vitest';
import { SEED_EXERCISES } from '../../../db/seedPlanV2';
import { estimateWorkoutMinutes } from '../../../engine/workoutActions';
import { buildWorkoutTemplatesFromOnboarding } from '../../../db/onboardingCommit';
import { equipmentFits, fatigueOrder, hasAxialLoad, homeEquipmentKeys, isHomeExercise, studioEquipmentKeys } from '../coachPlan';
import {
  blankDraft, buildTemplatePlan, chooseGuidedAlternative, evaluateDraft, examples, goals, minutes, practice,
  type EquipmentStatus, type OnboardingDraft, type TemplateKey,
} from '../onboardingEngine';

const exerciseMap = new Map(SEED_EXERCISES.map((exercise) => [exercise.id, exercise]));
const missing: EquipmentStatus = 'Fehlt';
function equipmentSubsets(keys: readonly string[]): string[][] {
  return Array.from({ length: 2 ** keys.length }, (_, mask) => keys.filter((_, index) => (mask & (1 << index)) !== 0));
}

const homeProfiles = equipmentSubsets(homeEquipmentKeys).map((kit) => ({ name: kit.join(' + ') || 'bodyweight', kit }));
const gymProfiles: Array<{ name: string; available: Record<string, EquipmentStatus> }> = [
  ...equipmentSubsets(studioEquipmentKeys).map((excluded) => ({
    name: excluded.length ? `without ${excluded.join(' + ')}` : 'complete gym',
    available: Object.fromEntries(excluded.map((key) => [key, missing])),
  })),
  { name: 'missing individual station', available: { lat_machine: missing, leg_press_mid: missing } },
  { name: 'excluded station', available: { shoulder_press_machine: 'Passt für mich nicht', chest_supported_machine_row: missing } },
  { name: 'uncertain station', available: { lat_machine: 'Unsicher' } },
];
const contexts = [
  ...homeProfiles.map(({ name, kit }) => ({ name: `home · ${name}`, place: 'Zuhause', studio: '', kit, available: {} })),
  ...gymProfiles.map(({ name, available }) => ({ name: `gym · ${name}`, place: 'Fitnessstudio', studio: '', kit: [], available })),
  { name: 'both · home schedule', place: 'Beides', studio: 'Nein', kit: ['bands'], available: {} },
  { name: 'both · gym schedule', place: 'Beides', studio: 'Ja', kit: [], available: {} },
];

function expectedCurated(d: OnboardingDraft): TemplateKey | undefined {
  const goalIndex = (goals as readonly string[]).indexOf(d.goal);
  const home = d.place === 'Zuhause' || d.studio === 'Nein';
  if (home) return d.frequency === 3 && goalIndex !== 2 ? goalIndex === 3 ? 'home_glute_core' : 'home_full_body' : undefined;
  if (goalIndex === 3) return d.frequency === 3 ? 'glute_three' : d.frequency === 4 ? 'glute_four' : undefined;
  if (goalIndex === 2) return d.frequency === 4 ? 'split' : undefined;
  return (['two', 'three', 'upper_lower', 'ppl_ul', 'ppl'] as const)[d.frequency - 2];
}

function draft(overrides: Partial<OnboardingDraft>): OnboardingDraft {
  return { ...blankDraft(), place: 'Fitnessstudio', frequency: 4, days: [0, 1, 3, 4], duration: 60,
    goal: goals[1], experience: practice[2], ...overrides };
}

describe('deterministic coach recommendation matrix', () => {
  it.each(contexts)('$name · all frequencies, goals, experience levels and durations', ({ place, studio, kit, available }) => {
    for (const frequency of [2, 3, 4, 5, 6]) {
      for (const goal of goals) {
        for (const experience of practice) {
          for (const duration of minutes) {
            const d = draft({ place, studio, kit, available, frequency, days: [...examples[frequency - 1]], goal, experience, duration });
            const label = `${place} ${frequency} · ${goal} · ${experience} · ${duration}`;
            const check = (condition: boolean, message: string) => {
              if (!condition) throw new Error(`${label}: ${message}`);
            };
            const original = JSON.stringify(d);
            const result = evaluateDraft(d);
            const { plan, resolvedKind, recommendationSource, curatedAlternatives } = result;
            check(result.issue === '' && result.ready && !result.pendingConflicts.length, `blocked: ${result.issue}`);
            check(plan.units.length === frequency, 'wrong unit count');
            check(JSON.stringify(plan.days) === JSON.stringify(d.days), 'wrong weekdays');
            check(JSON.stringify(d) === original, 'input was mutated');
            check(JSON.stringify(evaluateDraft(d)) === JSON.stringify(result), 'non-deterministic recommendation');
            const curated = expectedCurated(d);
            if (curated) {
              check(resolvedKind === curated && recommendationSource === 'curated', `expected curated ${curated}, received ${resolvedKind}`);
              check(curatedAlternatives.length === 0, 'unexpected alternatives for curated plan');
              check(plan.units.map((unit) => unit.code).join() === buildTemplatePlan(curated).units.map((unit) => unit.code).join(), 'changed curated split');
            } else {
              check(resolvedKind === 'coach' && recommendationSource === 'synthesized', 'expected synthesized plan');
              check(curatedAlternatives.length >= 1 && curatedAlternatives.length <= 2 && new Set(curatedAlternatives).size === curatedAlternatives.length, 'missing or duplicated alternatives');
              for (const key of curatedAlternatives) {
                check(key.startsWith('home_') === (place === 'Zuhause' || studio === 'Nein'), 'alternative location mismatch');
                const alternative = evaluateDraft(chooseGuidedAlternative(d, key));
                check(alternative.ready && alternative.resolvedKind === key && alternative.plan.units.length === buildTemplatePlan(key).units.length, `alternative ${key} cannot be adopted`);
              }
            }
            for (const unit of plan.units) {
              check(unit.slots.length > 0, `empty unit ${unit.code}`);
              check(estimateWorkoutMinutes(unit.slots, 'normal', exerciseMap) <= duration && unit.estimatedMinutes <= duration, `time budget exceeded by ${unit.code}`);
              const ids = unit.slots.map((slot) => slot.primaryExerciseId);
              check(new Set(ids).size === ids.length, `duplicate exercise in ${unit.code}`);
              for (const slot of unit.slots) {
                check(exerciseMap.has(slot.primaryExerciseId) && equipmentFits(d, slot.primaryExerciseId), `invalid exercise ${slot.primaryExerciseId}`);
                check(slot.targetSets > 0 && slot.minReps <= slot.maxReps && slot.restSeconds > 0, `invalid prescription ${slot.slotId}`);
                for (const alternative of slot.alternativeExerciseIds) {
                  check(equipmentFits(d, alternative) && !ids.includes(alternative), `invalid alternative ${alternative}`);
                }
              }
              if (!curated) {
                const order = ids.map(fatigueOrder);
                check(order.every((value, index) => index === 0 || value >= order[index - 1]), `fatigue order violated in ${unit.code}`);
                check(ids.filter(hasAxialLoad).length <= 1, `double axial load in ${unit.code}`);
              }
            }
            if (!curated) {
              for (let i = 1; i < plan.units.length; i++) {
                if (d.days[i] - d.days[i - 1] !== 1) continue;
                const axialBefore = plan.units[i - 1].slots.some((slot) => hasAxialLoad(slot.primaryExerciseId));
                const axialAfter = plan.units[i].slots.some((slot) => hasAxialLoad(slot.primaryExerciseId));
                check(!(axialBefore && axialAfter), `consecutive axial load in ${plan.units[i].code}`);
              }
            }
          }
        }
      }
    }
  }, 120_000);

  it('keeps a fitting curated plan and swaps just the missing movement without blocking', () => {
    const d = draft({ frequency: 3, days: [0, 2, 4], goal: goals[0], duration: 90 });
    const reference = evaluateDraft(d);
    const result = evaluateDraft({ ...d, available: { lat_machine: 'Fehlt' } });
    expect(result.resolvedKind).toBe('three');
    expect(result.ready).toBe(true);
    expect(result.changes.some((change) => change.from === 'lat_machine')).toBe(true);
    expect(result.plan.units[0].slots.map((slot) => slot.primaryExerciseId)).toEqual(reference.plan.units[0].slots.map((slot) => slot.primaryExerciseId));
    expect(result.plan.units.flatMap((unit) => unit.slots.map((slot) => slot.primaryExerciseId))).not.toContain('lat_machine');
  });

  it('rejects home station and bench-dependent movements without the corresponding gear', () => {
    const d = draft({ place: 'Zuhause', kit: ['dumbbells'] });
    for (const id of ['lat_machine', 'glute_hyperextension', 'captain_chair_leg_raise', 'pull_up_free', 'flat_db_press', 'chest_supported_db_row']) {
      expect(equipmentFits(d, id), id).toBe(false);
    }
    expect(isHomeExercise('glute_hyperextension')).toBe(false);
    expect(equipmentFits(d, 'db_floor_press')).toBe(true);
    expect(equipmentFits({ ...d, kit: ['bands'] }, 'band_seated_row')).toBe(true);
    expect(equipmentFits(d, 'band_seated_row')).toBe(false);
  });

  it('varies A/B workouts and respects recovery across a Sunday–Monday boundary', () => {
    const d = draft({ place: 'Zuhause', frequency: 6, days: [0, 1, 2, 4, 5, 6], kit: ['dumbbells', 'bands', 'bench'], goal: goals[2] });
    const { plan } = evaluateDraft(d);
    expect(plan.units.map((unit) => unit.code)).toEqual(['PA', 'RA', 'LA', 'PB', 'RB', 'LB']);
    for (let i = 0; i < 3; i++) {
      const a = plan.units[i].slots.map((slot) => slot.primaryExerciseId).sort();
      const b = plan.units[i + 3].slots.map((slot) => slot.primaryExerciseId).sort();
      expect(a).not.toEqual(b);
    }
    const weeklyBoundary = draft({ place: 'Zuhause', kit: ['barbell', 'rack'], frequency: 2, days: [0, 6], goal: goals[3] });
    const boundaryUnits = evaluateDraft(weeklyBoundary).plan.units;
    expect(boundaryUnits.every((unit) => unit.slots.some((slot) => hasAxialLoad(slot.primaryExerciseId)))).toBe(false);
  });

  it('persists generated units with stable identifiers and suggested days', () => {
    const d = draft({ place: 'Zuhause', kit: ['dumbbells'], days: [], frequency: 4 });
    const result = evaluateDraft(d);
    const first = buildWorkoutTemplatesFromOnboarding(d);
    expect(result.ready).toBe(true);
    expect(first.resolvedKind).toBe('coach');
    expect(first.templates).toHaveLength(4);
    expect(new Set(first.templates.map((unit) => unit.id)).size).toBe(4);
    expect(first).toEqual(buildWorkoutTemplatesFromOnboarding(d));
    expect(first.trainingWeekdays).toEqual([1, 2, 4, 5]);
  });
});
