import { SEED_EXERCISES } from '../../db/seedPlanV2';
import type { OnboardingDraft, OnboardingPlan, OnboardingUnit, Slot, Level, TemplateKey } from './onboardingEngine';

const exercises = new Map(SEED_EXERCISES.map((exercise) => [exercise.id, exercise]));

export const homeEquipmentKeys = ['dumbbells', 'bands', 'bench', 'pullup', 'barbell', 'rack'] as const;
export const studioEquipmentKeys = ['machine', 'cable', 'dumbbells', 'barbell', 'bench', 'rack', 'pullup'] as const;

export const isHomeTraining = (draft: OnboardingDraft) =>
  draft.place === 'Zuhause' || (draft.place === 'Beides' && draft.studio === 'Nein');

// A home exercise needs all listed implements. Floor space is assumed; a mat is optional.
// A category alone is insufficient (e.g. a bodyweight hyperextension needs a station).
const homeRequirements: Record<string, string[][]> = {
  bw_squat: [[]], bw_reverse_lunge: [[]], pike_push_up: [[]], push_up: [[]],
  glute_bridge_floor: [[]], single_leg_glute_bridge: [[]], hamstring_walkout: [[]],
  prone_w_raise: [[]], prone_pulldown: [[]], plank: [[]], side_plank: [[]],
  dead_bug: [[]], reverse_crunch: [[]], bodyweight_calf_raise: [[]],
  band_seated_row: [['bands']], band_pull_apart: [['bands']],
  pull_up_free: [['pullup']], chin_up_free: [['pullup']], hanging_leg_raise: [['pullup']],
  db_floor_press: [['dumbbells']], db_bent_over_row: [['dumbbells']], one_arm_db_row: [['dumbbells']],
  db_rdl: [['dumbbells']], goblet_squat: [['dumbbells']], db_lunges: [['dumbbells']],
  db_reverse_lunges: [['dumbbells']], db_lateral_raise: [['dumbbells']], db_rear_delt_fly: [['dumbbells']],
  db_hammer_curl: [['dumbbells']], db_curl_standing: [['dumbbells']], db_triceps_overhead: [['dumbbells']],
  arnold_press: [['dumbbells']], db_concentration_curl: [['dumbbells']], shrugs_db: [['dumbbells']],
  wrist_curl_db: [['dumbbells']],
  bulgarian_split_squat: [['dumbbells', 'bench']], step_up_db: [['dumbbells', 'bench']],
  flat_db_press: [['dumbbells', 'bench']], db_incline_press: [['dumbbells', 'bench']],
  chest_supported_db_row: [['dumbbells', 'bench']], seated_db_shoulder_press: [['dumbbells', 'bench']],
  incline_db_lateral_raise: [['dumbbells', 'bench']], incline_db_curl: [['dumbbells', 'bench']],
  incline_skullcrusher: [['dumbbells', 'bench']], chest_fly_db: [['dumbbells', 'bench']],
  incline_db_fly: [['dumbbells', 'bench']], db_pullover: [['dumbbells', 'bench']],
  bench_dips: [['bench']], barbell_rdl: [['barbell']], barbell_row: [['barbell']],
  barbell_deadlift: [['barbell']], barbell_sumo_deadlift: [['barbell']], barbell_shrugs: [['barbell']],
  barbell_ohp: [['barbell', 'rack']], barbell_back_squat: [['barbell', 'rack']],
  barbell_front_squat: [['barbell', 'rack']], barbell_good_morning: [['barbell', 'rack']],
  barbell_bench_press: [['barbell', 'rack', 'bench']], barbell_incline_bench: [['barbell', 'rack', 'bench']],
  close_grip_bench_press: [['barbell', 'rack', 'bench']], barbell_hip_thrust: [['barbell', 'bench']],
};

export const isHomeExercise = (id: string) => Object.hasOwn(homeRequirements, id);

const stationAliases: Record<string, string> = {
  leg_press_high: 'leg_press_mid', leg_press_calf_raise: 'leg_press_mid', single_leg_press: 'leg_press_mid',
  assisted_chinup: 'assisted_pullup', smith_bench_press: 'smith_squat', smith_incline_press: 'smith_squat',
  smith_shoulder_press: 'smith_squat', smith_rdl: 'smith_squat', smith_hip_thrust: 'smith_squat',
  smith_calf_raise: 'smith_squat', back_extension_lower_back: 'glute_hyperextension',
};

export function equipmentFits(draft: OnboardingDraft, id: string): boolean {
  const exercise = exercises.get(id);
  if (!exercise) return false;
  const unavailable = (key: string) => ['Fehlt', 'Passt für mich nicht'].includes(draft.available[key]);
  if (unavailable(id) || unavailable(stationAliases[id] ?? id)) return false;
  if (isHomeTraining(draft)) {
    return (homeRequirements[id] ?? []).some((requirements) => requirements.every((key) => draft.kit.includes(key)));
  }
  // Studio profiles use opt-out for stations; an explicit equipment key also excludes all exercises using it.
  const category = exercise.equipment;
  const key = category === 'dumbbell' ? 'dumbbells' : category === 'band' ? 'bands' : category;
  if (key && unavailable(key)) return false;
  if (['preacher_curl', 'db_preacher_curl'].includes(id) && unavailable('bench')) return false;
  if (['glute_hyperextension', 'back_extension_lower_back', 'captain_chair_leg_raise', 'dip_free', 'inverted_row'].includes(id) && unavailable('machine')) return false;
  if (homeRequirements[id] && !homeRequirements[id].some((requirements) => requirements.every((requirement) => !unavailable(requirement)))) return false;
  if (category === 'band') return draft.kit.includes('bands');
  return true;
}

// Rankings are ordered by movement quality, stable setup and loadability. Only feasible candidates enter a slot.
const rankings = {
  squat: ['leg_press_mid', 'hack_squat', 'smith_squat', 'goblet_squat', 'barbell_back_squat', 'db_reverse_lunges', 'bw_squat', 'bw_reverse_lunge'],
  singleLeg: ['bulgarian_split_squat', 'db_reverse_lunges', 'db_lunges', 'single_leg_press', 'goblet_squat', 'bw_reverse_lunge', 'bw_squat'],
  hinge: ['db_rdl', 'barbell_rdl', 'smith_rdl', 'glute_hyperextension', 'hamstring_walkout', 'single_leg_glute_bridge', 'glute_bridge_floor'],
  glute: ['hip_thrust_machine', 'barbell_hip_thrust', 'smith_hip_thrust', 'leg_press_high', 'single_leg_glute_bridge', 'glute_bridge_floor'],
  horizontalPush: ['horizontal_chest_press', 'flat_db_press', 'db_floor_press', 'barbell_bench_press', 'push_up', 'incline_chest_press', 'pike_push_up'],
  inclinePush: ['incline_chest_press', 'db_incline_press', 'barbell_incline_bench', 'db_floor_press', 'push_up', 'pike_push_up'],
  verticalPush: ['shoulder_press_machine', 'seated_db_shoulder_press', 'arnold_press', 'barbell_ohp', 'pike_push_up', 'push_up'],
  row: ['chest_supported_machine_row', 'seated_cable_row_close', 'chest_supported_db_row', 'one_arm_db_row', 'band_seated_row', 'db_bent_over_row', 'barbell_row', 'prone_w_raise', 'prone_pulldown'],
  verticalPull: ['lat_pulldown_wide', 'lat_machine', 'close_grip_pulldown', 'assisted_pullup', 'pull_up_free', 'chin_up_free', 'band_seated_row', 'one_arm_db_row', 'prone_pulldown', 'prone_w_raise'],
  kneeCurl: ['seated_leg_curl', 'lying_leg_curl', 'hamstring_walkout', 'single_leg_glute_bridge'],
  quad: ['leg_extension', 'bw_reverse_lunge', 'bw_squat', 'goblet_squat'],
  abduction: ['hip_abduction_machine', 'cable_kickback', 'single_leg_glute_bridge', 'glute_bridge_floor'],
  adduction: ['hip_adduction_machine', 'bw_reverse_lunge', 'goblet_squat'],
  lateral: ['cable_lateral_raise', 'machine_lateral_raise', 'db_lateral_raise', 'incline_db_lateral_raise', 'pike_push_up'],
  rear: ['reverse_pec_deck', 'face_pulls', 'db_rear_delt_fly', 'band_pull_apart', 'prone_w_raise'],
  chest: ['pec_deck_butterfly', 'cable_fly_mid', 'low_to_high_cable_fly', 'chest_fly_db', 'push_up'],
  biceps: ['preacher_curl', 'bayesian_cable_curl', 'db_curl_standing', 'db_hammer_curl', 'chin_up_free', 'band_seated_row'],
  triceps: ['overhead_cable_triceps', 'cable_triceps_pushdown_rope', 'db_triceps_overhead', 'bench_dips', 'push_up', 'pike_push_up'],
  calf: ['standing_calf_raise', 'leg_press_calf_raise', 'bodyweight_calf_raise'],
  core: ['ab_crunch_machine', 'kneeling_cable_crunch', 'dead_bug', 'reverse_crunch', 'plank', 'side_plank', 'captain_chair_leg_raise'],
} as const;
export type Pattern = keyof typeof rankings;

const extraPatterns: Record<string, Pattern> = {
  leg_press_high: 'glute', barbell_front_squat: 'squat', glute_hyperextension: 'hinge',
  glute_bridge_floor: 'glute', single_leg_glute_bridge: 'glute', hamstring_walkout: 'kneeCurl',
  bw_reverse_lunge: 'singleLeg', pike_push_up: 'verticalPush', prone_w_raise: 'rear', prone_pulldown: 'verticalPull',
  cable_row_wide: 'row', single_arm_cable_row: 'row', t_bar_row: 'row', barbell_deadlift: 'hinge',
  decline_chest_press_machine: 'horizontalPush', smith_bench_press: 'horizontalPush', smith_incline_press: 'inclinePush',
  smith_shoulder_press: 'verticalPush', assisted_chinup: 'verticalPull', single_arm_lat_pulldown: 'verticalPull',
  straight_arm_pulldown: 'verticalPull', incline_skullcrusher: 'triceps', cable_triceps_vbar: 'triceps',
  db_preacher_curl: 'biceps', cable_rope_hammer_curl: 'biceps', incline_db_curl: 'biceps',
  incline_db_fly: 'chest', captain_chair_leg_raise: 'core', hanging_leg_raise: 'core',
  shrugs_db: 'rear', hip_adduction_machine: 'adduction', step_up_db: 'singleLeg',
};
export function movementPattern(id: string): Pattern | undefined {
  return extraPatterns[id] ?? (Object.keys(rankings) as Pattern[]).find((key) => (rankings[key] as readonly string[]).includes(id));
}

const isolation = new Set([
  'leg_extension', 'seated_leg_curl', 'lying_leg_curl', 'hamstring_walkout', 'hip_abduction_machine', 'hip_adduction_machine',
  'cable_kickback', 'prone_w_raise', 'prone_pulldown', 'band_pull_apart', 'straight_arm_pulldown',
  ...rankings.chest.filter((id) => id !== 'push_up'), ...rankings.rear, ...rankings.calf,
  ...rankings.lateral.filter((id) => id !== 'pike_push_up'),
  ...rankings.biceps.filter((id) => !['chin_up_free', 'band_seated_row'].includes(id)),
  ...rankings.triceps.filter((id) => !['bench_dips', 'push_up', 'pike_push_up'].includes(id)),
  'incline_db_curl', 'incline_skullcrusher', 'db_preacher_curl', 'cable_rope_hammer_curl', 'cable_triceps_vbar', 'incline_db_fly',
]);
export function fatigueOrder(id: string): number {
  if ((rankings.core as readonly string[]).includes(id) || id === 'hanging_leg_raise') return 2;
  return isolation.has(id) ? 1 : 0;
}

const axial = new Set(['barbell_back_squat', 'barbell_front_squat', 'barbell_deadlift', 'barbell_rdl', 'smith_rdl', 'db_rdl', 'barbell_row', 'db_bent_over_row', 'barbell_good_morning', 'barbell_ohp', 'glute_hyperextension']);
export const hasAxialLoad = (id: string) => axial.has(id);

export function matchingExercises(pattern: Pattern | undefined, id: string): string[] {
  if (pattern) return [...rankings[pattern]];
  const exercise = exercises.get(id);
  return SEED_EXERCISES.filter((item) => item.primaryMuscle === exercise?.primaryMuscle && fatigueOrder(item.id) === fatigueOrder(id)).map((item) => item.id);
}

export function exactTemplate(d: OnboardingDraft): TemplateKey | undefined {
  const glutes = d.goal === 'Fokus Unterkörper & Gesäß';
  const upper = d.goal === 'Fokus Oberkörper & V-Form';
  if (isHomeTraining(d)) return d.frequency === 3 && !upper ? (glutes ? 'home_glute_core' : 'home_full_body') : undefined;
  if (glutes) return d.frequency === 3 ? 'glute_three' : d.frequency === 4 ? 'glute_four' : undefined;
  if (upper) return d.frequency === 4 ? 'split' : undefined;
  return ({ 2: 'two', 3: 'three', 4: 'upper_lower', 5: 'ppl_ul', 6: 'ppl' } as Record<number, TemplateKey>)[d.frequency];
}

const templateInfo: Array<[TemplateKey, number, boolean, 'balanced' | 'glute' | 'upper']> = [
  ['two', 2, false, 'balanced'], ['three', 3, false, 'balanced'], ['upper_lower', 4, false, 'balanced'],
  ['ppl_ul', 5, false, 'balanced'], ['ppl', 6, false, 'balanced'], ['split', 4, false, 'upper'],
  ['glute_three', 3, false, 'glute'], ['glute_four', 4, false, 'glute'],
  ['home_full_body', 3, true, 'balanced'], ['home_glute_core', 3, true, 'glute'],
];

export function nearestTemplates(d: OnboardingDraft): TemplateKey[] {
  const focus = d.goal === 'Fokus Unterkörper & Gesäß' ? 'glute' : d.goal === 'Fokus Oberkörper & V-Form' ? 'upper' : 'balanced';
  const score = ([, count, , goal]: typeof templateInfo[number]) => Math.abs(count - d.frequency) * 2 + (goal === focus ? 0 : goal === 'balanced' ? 2 : 4);
  return templateInfo.filter(([, , home]) => home === isHomeTraining(d)).sort((a, b) => score(a) - score(b)).slice(0, 2).map(([key]) => key);
}

type Day = [code: string, name: string, patterns: Pattern[]];
const upperA: Day = ['UA', 'Oberkörper A', ['horizontalPush', 'row', 'verticalPull', 'verticalPush', 'lateral', 'biceps', 'triceps']];
const upperB: Day = ['UB', 'Oberkörper B', ['verticalPull', 'inclinePush', 'row', 'verticalPush', 'rear', 'triceps', 'biceps']];
const lowerA: Day = ['LA', 'Unterkörper A', ['squat', 'hinge', 'kneeCurl', 'calf', 'core']];
const lowerB: Day = ['LB', 'Unterkörper B', ['hinge', 'singleLeg', 'glute', 'calf', 'core']];
const gluteA: Day = ['LA', 'Unterkörper A · Glutes', ['glute', 'squat', 'kneeCurl', 'abduction', 'core']];
const gluteB: Day = ['LB', 'Unterkörper B · Rückseite', ['hinge', 'singleLeg', 'glute', 'calf', 'core']];
const gluteC: Day = ['LC', 'Unterkörper C', ['singleLeg', 'glute', 'kneeCurl', 'abduction', 'core']];
const pushA: Day = ['PA', 'Push A', ['horizontalPush', 'verticalPush', 'inclinePush', 'lateral', 'triceps', 'core']];
const pushB: Day = ['PB', 'Push B', ['inclinePush', 'verticalPush', 'horizontalPush', 'lateral', 'triceps', 'core']];
const pullA: Day = ['RA', 'Pull A', ['verticalPull', 'row', 'rear', 'biceps', 'core']];
const pullB: Day = ['RB', 'Pull B', ['row', 'verticalPull', 'rear', 'biceps', 'core']];

function splitFor(d: OnboardingDraft): { name: string; days: Day[] } {
  const glutes = d.goal === 'Fokus Unterkörper & Gesäß';
  const upper = d.goal === 'Fokus Oberkörper & V-Form';
  const focusedUpper: Day = upper ? ['UA', 'Oberkörper A', ['verticalPull', 'inclinePush', 'row', 'verticalPush', 'lateral', 'biceps', 'triceps']] : upperA;
  const fullA: Day = ['FA', 'Ganzkörper A', glutes ? ['glute', 'squat', 'horizontalPush', 'row', 'kneeCurl', 'core'] : upper ? ['inclinePush', 'verticalPull', 'squat', 'row', 'hinge', 'lateral'] : ['squat', 'horizontalPush', 'row', 'hinge', 'core']];
  const fullB: Day = ['FB', 'Ganzkörper B', glutes ? ['hinge', 'singleLeg', 'verticalPull', 'verticalPush', 'glute', 'core'] : upper ? ['row', 'verticalPush', 'hinge', 'verticalPull', 'singleLeg', 'rear'] : ['hinge', 'verticalPull', 'verticalPush', 'singleLeg', 'core']];
  const fullC: Day = ['FC', 'Ganzkörper C', ['singleLeg', 'inclinePush', 'row', 'glute', 'rear', 'core']];
  switch (d.frequency) {
    case 2: return { name: 'Ganzkörper A/B', days: [fullA, fullB] };
    case 3: return glutes ? { name: 'Unterkörper · Oberkörper · Ganzkörper', days: [gluteA, upperA, fullB] } : { name: 'Ganzkörper A/B/C', days: [fullA, fullB, fullC] };
    case 4: return { name: glutes ? 'Oberkörper / Unterkörper · Glutes' : 'Oberkörper / Unterkörper A/B', days: glutes ? [gluteA, upperA, gluteB, upperB] : [upperA, lowerA, upperB, lowerB] };
    case 5: return glutes ? { name: 'Unterkörper / Oberkörper · Glutes', days: [gluteA, upperA, gluteB, upperB, gluteC] } : { name: 'Oberkörper / Unterkörper · Push / Pull / Legs', days: [focusedUpper, lowerA, pushB, pullB, lowerB] };
    case 6: return { name: 'Push / Pull / Legs A/B', days: [pushA, pullA, glutes ? gluteA : lowerA, pushB, pullB, glutes ? gluteB : lowerB] };
    default: return { name: 'Ganzkörper A/B/C', days: [fullA, fullB, fullC] };
  }
}

export function synthesizePlan(d: OnboardingDraft, level: Level, allowed: (id: string) => boolean): OnboardingPlan {
  const split = splitFor(d);
  const useCount = new Map<string, number>();
  const weeklyDays = d.days.length === split.days.length ? d.days : [];
  const units: OnboardingUnit[] = [];
  const upper = d.goal === 'Fokus Oberkörper & V-Form';
  const general = d.goal === 'Allgemeine Kraft und Fitness';
  for (const [index, [code, name, patterns]] of split.days.entries()) {
    const slots: Slot[] = [];
    const previous = units[index - 1];
    const adjacent = index > 0 && (!weeklyDays.length || weeklyDays[index] - weeklyDays[index - 1] === 1);
    const wrapsToFirstDay = index === split.days.length - 1 && weeklyDays[index] === 6 && weeklyDays[0] === 0;
    const previousAxial = (adjacent && previous?.slots.some((slot) => hasAxialLoad(slot.primaryExerciseId)))
      || (wrapsToFirstDay && units[0]?.slots.some((slot) => hasAxialLoad(slot.primaryExerciseId)));
    for (const pattern of patterns) {
      const candidates = [...rankings[pattern]].filter((id) => allowed(id) && !slots.some((slot) => slot.primaryExerciseId === id));
      // Prefer real rows/pulls and loaded movements over unloaded substitutes; variation is a tiebreaker within tiers.
      const quality = (id: string) => fatigueOrder(id) === 1 && ['row', 'verticalPull'].includes(pattern) ? 20 : 0;
      candidates.sort((a, b) => {
        const score = (id: string) => quality(id) + (hasAxialLoad(id) && (previousAxial || slots.some((slot) => hasAxialLoad(slot.primaryExerciseId))) ? 40 : 0)
          + (useCount.get(id) ?? 0) * 4 + (rankings[pattern] as readonly string[]).indexOf(id);
        return score(a) - score(b);
      });
      const id = candidates[0];
      if (!id) continue;
      const isCompound = fatigueOrder(id) === 0;
      const exercise = exercises.get(id)!;
      const first = slots.length === 0;
      const light = exercise.equipment === 'bodyweight' || exercise.equipment === 'band';
      const targetSets = level === 'Einstieg' ? 2 : isCompound ? (first && level === 'Aufbau' ? 4 : 3) : (upper && pattern === 'lateral' && level === 'Aufbau' ? 3 : 2);
      const heavy = isCompound && first && level === 'Aufbau' && !general && !light;
      const minReps = exercise.isTimeBased ? 25 : light ? 10 : heavy ? 6 : isCompound ? 8 : 10;
      const maxReps = exercise.isTimeBased ? 50 : light ? 16 : heavy ? 10 : isCompound ? 12 : 15;
      slots.push({ slotId: `${code}_${pattern}`, primaryExerciseId: id, alternativeExerciseIds: candidates.slice(1), targetSets, minReps, maxReps,
        restSeconds: isCompound ? (light ? 90 : heavy ? 150 : 120) : 60, warmupEnabled: first && isCompound && !light });
      useCount.set(id, (useCount.get(id) ?? 0) + 1);
    }
    slots.sort((a, b) => fatigueOrder(a.primaryExerciseId) - fatigueOrder(b.primaryExerciseId));
    const selectedIds = new Set(slots.map((slot) => slot.primaryExerciseId));
    for (const slot of slots) slot.alternativeExerciseIds = slot.alternativeExerciseIds.filter((id) => !selectedIds.has(id));
    units.push({ code, name, slots, estimatedMinutes: 0, time: '' });
  }
  return { name: split.name, days: [...d.days], units, level };
}
