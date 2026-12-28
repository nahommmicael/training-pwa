import { SEED_EXERCISES, SEED_TEMPLATES, beginnerAlternatives, homeExerciseAlternatives } from '../../db/seedPlanV2';
import {
  inferExerciseEquipment,
  MUSCLE_LABELS,
  type EquipmentCategory,
  type Exercise,
  type MuscleGroup,
  type PlannedCardioBlock,
  type TemplateSlot,
  type WeightUnit,
} from '../../types/training';
import { estimateWorkoutMinutes } from '../../engine/workoutActions';
import { equipmentFits, exactTemplate, fatigueOrder, isHomeTraining, matchingExercises, movementPattern, nearestTemplates, synthesizePlan } from './coachPlan';

const SEED_EXERCISES_MAP = new Map<string, Exercise>(
  SEED_EXERCISES.map((ex) => [ex.id, ex]),
);

export type CatalogEntry = {
  name: string;
  muscle: string;
  primaryMuscle: MuscleGroup;
  secondaryMuscles: MuscleGroup[];
  isUnilateral: boolean;
  stepKg: number;
  equipment: EquipmentCategory;
  weightUnit: WeightUnit;
};

export const catalog = new Map<string, CatalogEntry>(
  SEED_EXERCISES.map(
    ({ id, name, primaryMuscle, secondaryMuscles, isUnilateral, stepKg, equipment, weightUnit }): [string, CatalogEntry] => [
      id,
      {
        name: name.replace('Technogym ', ''),
        muscle: MUSCLE_LABELS[primaryMuscle],
        primaryMuscle,
        secondaryMuscles,
        isUnilateral,
        stepKg,
        equipment: inferExerciseEquipment({ id, name, weightUnit, equipment }),
        weightUnit,
      },
    ],
  ),
);

export const exercise = (id: string): CatalogEntry =>
  catalog.get(id) ?? {
    name: id,
    muscle: 'Eigene Übung',
    primaryMuscle: 'chest',
    secondaryMuscles: [],
    isUnilateral: false,
    stepKg: 2.5,
    equipment: 'machine',
    weightUnit: 'total',
  };

export const weekdays = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'] as const;
export const examples = [
  [0],
  [0, 3],
  [0, 2, 4],
  [0, 1, 3, 4],
  [0, 1, 2, 3, 4],
  [0, 1, 2, 3, 4, 5],
  [0, 1, 2, 3, 4, 5, 6],
];
export const dayText = (days: number[]) => days.map((i) => weekdays[i]).join(' · ');

export const templates = {
  two: ['Ganzkörper A/B', 'Für alle, die zweimal pro Woche den ganzen Körper ausgewogen trainieren möchten.'],
  three: ['Ganzkörper A/B/C', 'Für regelmäßig Trainierende mit drei kürzeren, ausgewogenen Einheiten pro Woche.'],
  glute_three: ['Unterkörper & Glutes (3×)', 'Zwei starke Bein-/Gesäß-Tage plus ein kompakter Oberkörper-Tag.'],
  glute_four: ['Lower / Upper (Glute & Beine)', 'Vier Einheiten mit Fokus auf Gesäß, Beinform und Core plus ausgewogenem Oberkörper.'],
  home_glute_core: ['Zuhause Glutes & Core', 'Drei Matte- und Kurzhantel-Einheiten mit Fokus auf Gesäß, Beinform und Rumpfstabilität, ganz ohne Studio-Geräte.'],
  home_full_body: ['Zuhause Ganzkörper', 'Drei kompakte Einheiten für den ganzen Körper mit Matte, Körpergewicht oder Kurzhanteln.'],
  upper_lower: ['Upper / Lower (Ausgewogen)', 'Der 4-Tage-Klassiker für gleichmäßigen Muskelaufbau mit je 2× Frequenz.'],
  split: ['Aesthetic Torso/Limbs', 'Vier Einheiten mit Schwerpunkt auf oberer Brust, V-Form und Schulterbreite.'],
  ppl: ['Push / Pull / Legs (6×)', 'Der bewährte 6-Tage-Klassiker (SBS/RP-Prinzip).'],
  ppl_ul: ['Push / Pull / Legs · Upper / Lower', 'Fünf Tage für Fortgeschrittene mit hoher Erholungskapazität.'],
} as const;

export type TemplateKey = keyof typeof templates;
export type ResolvedPlanKind = TemplateKey | 'coach' | 'free';
export const templateKeys = Object.keys(templates) as TemplateKey[];

export type Level = 'Einstieg' | 'Basis' | 'Aufbau';
export type Slot = TemplateSlot;
export type OnboardingUnit = {
  code: string;
  name: string;
  slots: Slot[];
  time: string;
  estimatedMinutes: number;
  cardioBlocks?: PlannedCardioBlock[];
};
export type OnboardingPlan = { name: string; days: number[]; units: OnboardingUnit[]; level: string };

export const totalSetsOf = (u: OnboardingUnit) => u.slots.reduce((sum, s) => sum + s.targetSets, 0);
export const splitGear = 'Maschinen, Kabelzug mit Griffen, Schrägbank, Kurzhanteln, Scott-Bank und Beinhebestation';

export const alternatives: Record<string, string[]> = {
  ...beginnerAlternatives,
  ...homeExerciseAlternatives,
  leg_press_mid: ['hack_squat'],
  hack_squat: ['leg_press_mid'],
  leg_press_high: ['leg_press_mid'],
  hip_thrust_machine: ['glute_hyperextension', 'leg_press_high'],
  glute_hyperextension: ['hip_thrust_machine'],
  hip_abduction_machine: ['bulgarian_split_squat'],
  bulgarian_split_squat: ['hip_abduction_machine', 'db_lunges'],
  glute_bridge_floor: ['single_leg_glute_bridge', 'db_rdl'],
  single_leg_glute_bridge: ['glute_bridge_floor', 'db_lunges'],
  dead_bug: ['plank', 'reverse_crunch'],
  db_floor_press: ['push_up', 'flat_db_press'],
  db_bent_over_row: ['one_arm_db_row', 'chest_supported_db_row'],
  push_up: ['db_floor_press'],
  plank: ['dead_bug'],
  db_lunges: ['bulgarian_split_squat', 'goblet_squat'],
  horizontal_chest_press: ['incline_chest_press'],
  incline_chest_press: ['horizontal_chest_press'],
  chest_supported_machine_row: ['seated_cable_row_close'],
  seated_cable_row_close: ['chest_supported_machine_row', 'lat_pulldown_wide'],
  lat_machine: ['lat_pulldown_wide', 'close_grip_pulldown'],
  lat_pulldown_wide: ['lat_machine', 'close_grip_pulldown'],
  close_grip_pulldown: ['lat_pulldown_wide', 'lat_machine'],
  seated_leg_curl: ['lying_leg_curl'],
  lying_leg_curl: ['seated_leg_curl'],
  machine_lateral_raise: ['incline_db_lateral_raise'],
  incline_db_lateral_raise: ['machine_lateral_raise'],
  ab_crunch_machine: ['kneeling_cable_crunch'],
  kneeling_cable_crunch: ['ab_crunch_machine'],
  standing_calf_raise: ['leg_press_calf_raise'],
  leg_press_calf_raise: ['standing_calf_raise'],
  overhead_cable_triceps: ['cable_triceps_pushdown_rope'],
  cable_triceps_pushdown_rope: ['overhead_cable_triceps'],
  preacher_curl: ['db_preacher_curl', 'bayesian_cable_curl'],
  bayesian_cable_curl: ['preacher_curl', 'db_preacher_curl'],
  shoulder_press_machine: ['seated_db_shoulder_press'],
  seated_db_shoulder_press: ['shoulder_press_machine'],
  reverse_pec_deck: ['face_pulls', 'db_rear_delt_fly'],
  face_pulls: ['reverse_pec_deck', 'db_rear_delt_fly'],
  pec_deck_butterfly: ['cable_fly_mid', 'chest_fly_db'],
  chest_fly_db: ['incline_db_fly', 'cable_fly_mid'],
  incline_db_fly: ['chest_fly_db', 'low_to_high_cable_fly'],
};

// ---- 8 Vorlagen (für 'split' wird TORSO B gezielt entschärft) ----
const cycle = [
  ['leg_press_mid', 'horizontal_chest_press', 'chest_supported_machine_row', 'seated_leg_curl', 'machine_lateral_raise'],
  ['incline_chest_press', 'leg_press_high', 'lat_machine', 'db_rdl', 'ab_crunch_machine'],
  ['lat_machine', 'leg_press_mid', 'horizontal_chest_press', 'glute_hyperextension', 'standing_calf_raise'],
];

type UnitSpec = {
  code: string;
  name: string;
  items: [id: string, sets: number, min: number, max: number, rest: number, warmup?: boolean][];
};

const STRUCTURED_PLANS: Record<
  'glute_three' | 'upper_lower' | 'glute_four' | 'home_full_body' | 'home_glute_core' | 'ppl' | 'ppl_ul',
  UnitSpec[]
> = {
  home_full_body: [
    { code: 'HA', name: 'Zuhause A · Ganzkörper', items: [
      ['goblet_squat', 3, 8, 12, 90], ['push_up', 3, 8, 15, 75],
      ['db_bent_over_row', 3, 8, 12, 90], ['glute_bridge_floor', 3, 12, 16, 75], ['plank', 2, 30, 60, 60],
    ] },
    { code: 'HB', name: 'Zuhause B · Kraft & Haltung', items: [
      ['db_rdl', 3, 8, 12, 90], ['db_floor_press', 3, 8, 12, 90],
      ['one_arm_db_row', 3, 10, 12, 75], ['db_lateral_raise', 2, 12, 16, 60], ['dead_bug', 3, 10, 14, 60],
    ] },
    { code: 'HC', name: 'Zuhause C · Beine & Core', items: [
      ['bulgarian_split_squat', 3, 8, 12, 90], ['push_up', 2, 8, 15, 75],
      ['db_bent_over_row', 3, 10, 12, 75], ['single_leg_glute_bridge', 2, 10, 14, 75], ['plank', 2, 30, 60, 60],
    ] },
  ],
  home_glute_core: [
    { code: 'GA', name: 'Glutes & Core A', items: [
      ['glute_bridge_floor', 3, 12, 16, 75], ['bulgarian_split_squat', 3, 8, 12, 90],
      ['db_rdl', 3, 8, 12, 90], ['dead_bug', 3, 10, 14, 60], ['plank', 2, 30, 60, 60],
    ] },
    { code: 'GC', name: 'Oberkörper & Rumpf', items: [
      ['db_bent_over_row', 3, 8, 12, 90], ['db_floor_press', 3, 8, 12, 90],
      ['push_up', 2, 8, 15, 75], ['db_lateral_raise', 2, 12, 16, 60], ['dead_bug', 2, 10, 14, 60],
    ] },
    { code: 'GB', name: 'Glutes & Core B', items: [
      ['single_leg_glute_bridge', 3, 10, 14, 75], ['db_lunges', 3, 10, 12, 90],
      ['goblet_squat', 3, 10, 14, 90], ['glute_bridge_floor', 2, 12, 18, 60], ['plank', 3, 30, 60, 60],
    ] },
  ],
  glute_three: [
    { code: 'LA', name: 'Unterkörper A · Glutes', items: [
      ['hip_thrust_machine', 3, 8, 12, 150, true], ['leg_press_high', 3, 8, 12, 150, true],
      ['seated_leg_curl', 2, 10, 15, 90], ['hip_abduction_machine', 3, 12, 16, 75], ['leg_press_calf_raise', 2, 10, 15, 75],
    ] },
    { code: 'OK', name: 'Oberkörper · Haltung', items: [
      ['lat_pulldown_wide', 3, 8, 12, 120, true], ['incline_chest_press', 2, 8, 12, 120, true],
      ['chest_supported_machine_row', 3, 8, 12, 120], ['cable_lateral_raise', 3, 12, 16, 75], ['ab_crunch_machine', 3, 10, 15, 75],
    ] },
    { code: 'LB', name: 'Unterkörper B · Rückseite', items: [
      ['db_rdl', 3, 8, 12, 120, true], ['bulgarian_split_squat', 2, 8, 12, 120],
      ['glute_hyperextension', 3, 10, 15, 90], ['hip_abduction_machine', 3, 12, 16, 75], ['captain_chair_leg_raise', 2, 8, 16, 75],
    ] },
  ],
  upper_lower: [
    { code: 'UA', name: 'Oberkörper A', items: [
      ['incline_chest_press', 3, 8, 12, 150, true], ['lat_pulldown_wide', 3, 8, 12, 120, true],
      ['chest_supported_machine_row', 3, 8, 12, 120], ['cable_lateral_raise', 3, 12, 16, 75],
      ['overhead_cable_triceps', 2, 10, 15, 60], ['preacher_curl', 2, 10, 14, 60],
    ] },
    { code: 'LA', name: 'Unterkörper A', items: [
      ['leg_press_mid', 3, 8, 12, 150, true], ['seated_leg_curl', 3, 10, 15, 90],
      ['leg_extension', 2, 10, 15, 90], ['leg_press_calf_raise', 3, 10, 15, 75], ['ab_crunch_machine', 3, 10, 15, 75],
    ] },
    { code: 'UB', name: 'Oberkörper B', items: [
      ['horizontal_chest_press', 3, 8, 12, 150, true], ['seated_cable_row_close', 3, 8, 12, 120, true],
      ['shoulder_press_machine', 2, 8, 12, 120], ['close_grip_pulldown', 3, 8, 12, 120],
      ['cable_triceps_pushdown_rope', 2, 10, 15, 60], ['preacher_curl', 2, 10, 14, 60],
    ] },
    { code: 'LB', name: 'Unterkörper B', items: [
      ['db_rdl', 3, 8, 12, 120, true], ['leg_press_high', 3, 8, 12, 150, true],
      ['hip_adduction_machine', 2, 12, 16, 75], ['standing_calf_raise', 3, 10, 15, 75], ['captain_chair_leg_raise', 3, 8, 16, 75],
    ] },
  ],
  glute_four: [
    { code: 'LA', name: 'Lower A · Glutes & Form', items: [
      ['hip_thrust_machine', 3, 8, 12, 150, true], ['leg_press_high', 3, 8, 12, 150, true],
      ['seated_leg_curl', 3, 10, 15, 90], ['hip_abduction_machine', 3, 12, 16, 75], ['leg_press_calf_raise', 2, 10, 15, 75],
    ] },
    { code: 'UA', name: 'Upper A · V-Form & Schulter', items: [
      ['lat_pulldown_wide', 3, 8, 12, 120, true], ['incline_chest_press', 2, 8, 12, 120, true],
      ['chest_supported_machine_row', 3, 8, 12, 120], ['cable_lateral_raise', 3, 12, 16, 75], ['ab_crunch_machine', 3, 10, 15, 75],
    ] },
    { code: 'LB', name: 'Lower B · Beine & Stretch', items: [
      ['db_rdl', 3, 8, 12, 120, true], ['bulgarian_split_squat', 3, 8, 12, 120],
      ['glute_hyperextension', 3, 10, 15, 90], ['hip_adduction_machine', 2, 12, 16, 75], ['hip_abduction_machine', 2, 12, 16, 75],
    ] },
    { code: 'UB', name: 'Upper B · Rücken & Arme', items: [
      ['seated_cable_row_close', 3, 8, 12, 120, true], ['incline_chest_press', 2, 8, 12, 120],
      ['shoulder_press_machine', 2, 8, 12, 120], ['close_grip_pulldown', 3, 8, 12, 120],
      ['cable_triceps_pushdown_rope', 2, 10, 15, 60], ['preacher_curl', 2, 10, 14, 60], ['captain_chair_leg_raise', 3, 8, 16, 75],
    ] },
  ],
  ppl: [
    { code: 'PA', name: 'Push A · Brust & Schulter', items: [
      ['horizontal_chest_press', 3, 6, 8, 150, true], ['db_incline_press', 3, 8, 10, 120],
      ['seated_db_shoulder_press', 2, 8, 12, 120], ['cable_lateral_raise', 2, 12, 15, 75], ['overhead_cable_triceps', 3, 10, 15, 60],
    ] },
    { code: 'RA', name: 'Pull A · Vertikal & Bizeps', items: [
      ['lat_pulldown_wide', 3, 8, 10, 120, true], ['chest_supported_machine_row', 3, 8, 10, 120, true],
      ['one_arm_db_row', 2, 10, 12, 90], ['face_pulls', 3, 15, 20, 75], ['incline_db_curl', 3, 10, 12, 60],
    ] },
    { code: 'LA', name: 'Legs A · Quad-Fokus', items: [
      ['smith_squat', 3, 6, 8, 150, true], ['leg_press_mid', 3, 8, 12, 150],
      ['leg_extension', 2, 10, 15, 90], ['seated_leg_curl', 3, 10, 15, 90], ['standing_calf_raise', 3, 10, 15, 75], ['kneeling_cable_crunch', 3, 12, 15, 75],
    ] },
    { code: 'PB', name: 'Push B · Schrägbank & Trizeps', items: [
      ['incline_chest_press', 3, 6, 8, 150, true], ['flat_db_press', 3, 8, 10, 120],
      ['pec_deck_butterfly', 2, 12, 15, 75], ['machine_lateral_raise', 2, 12, 15, 75], ['cable_triceps_pushdown_rope', 3, 10, 15, 60],
    ] },
    { code: 'RB', name: 'Pull B · Rudern & Bizeps', items: [
      ['seated_cable_row_close', 3, 8, 10, 120, true], ['close_grip_pulldown', 3, 10, 12, 120],
      ['chest_supported_db_row', 2, 10, 12, 90], ['reverse_pec_deck', 3, 12, 15, 75], ['preacher_curl', 3, 8, 12, 60],
    ] },
    { code: 'LB', name: 'Legs B · Rückseite & Core', items: [
      ['db_rdl', 3, 8, 10, 150, true], ['bulgarian_split_squat', 3, 10, 12, 120],
      ['lying_leg_curl', 3, 10, 15, 90], ['leg_press_calf_raise', 3, 12, 16, 75], ['captain_chair_leg_raise', 3, 10, 15, 75],
    ] },
  ],
  ppl_ul: [
    { code: 'P1', name: 'Push', items: [
      ['incline_chest_press', 3, 8, 12, 150, true], ['horizontal_chest_press', 2, 8, 12, 120],
      ['shoulder_press_machine', 2, 8, 12, 120], ['cable_lateral_raise', 3, 12, 16, 75], ['overhead_cable_triceps', 3, 10, 15, 60],
    ] },
    { code: 'P2', name: 'Pull', items: [
      ['lat_pulldown_wide', 3, 8, 12, 120, true], ['chest_supported_machine_row', 3, 8, 12, 120, true],
      ['reverse_pec_deck', 3, 12, 16, 75], ['preacher_curl', 3, 10, 14, 60], ['ab_crunch_machine', 3, 10, 15, 75],
    ] },
    { code: 'L1', name: 'Legs', items: [
      ['leg_press_mid', 3, 8, 12, 150, true], ['seated_leg_curl', 3, 10, 15, 90],
      ['leg_extension', 2, 10, 15, 90], ['leg_press_calf_raise', 3, 10, 15, 75],
    ] },
    { code: 'UP', name: 'Upper', items: [
      ['low_to_high_cable_fly', 3, 10, 15, 90], ['seated_cable_row_close', 3, 8, 12, 120, true],
      ['close_grip_pulldown', 3, 8, 12, 120], ['machine_lateral_raise', 3, 12, 16, 75],
      ['cable_triceps_pushdown_rope', 2, 10, 15, 60], ['bayesian_cable_curl', 2, 10, 15, 60],
    ] },
    { code: 'LO', name: 'Lower', items: [
      ['db_rdl', 3, 8, 12, 120, true], ['leg_press_high', 3, 8, 12, 150, true],
      ['hip_adduction_machine', 2, 12, 16, 75], ['standing_calf_raise', 3, 10, 15, 75], ['captain_chair_leg_raise', 3, 8, 16, 75],
    ] },
  ],
};

export function estimateDuration(slots: Slot[]) {
  const mid = estimateWorkoutMinutes(slots, 'normal', SEED_EXERCISES_MAP);
  const min = Math.min(mid, Math.max(5, Math.floor((mid * 0.85) / 5) * 5));
  // The estimate already includes a conservative buffer; the upper display bound stays within the plan's budget.
  const max = mid;
  return { min, max, mid, text: `${min === max ? min : `${min}–${max}`} Min.` };
}

function buildStructured(kind: keyof typeof STRUCTURED_PLANS, level: Level): OnboardingPlan {
  const specs = STRUCTURED_PLANS[kind];
  const days = [...examples[specs.length - 1]];
  const scaleSets = (s: number) => (level === 'Einstieg' ? Math.max(1, s - 1) : s);
  return {
    name: templates[kind][0],
    days,
    level: level === 'Einstieg' ? 'Einstieg' : specs.length >= 5 ? 'Aufbau' : 'Basis',
    units: specs.map((spec) => {
      const slots: Slot[] = spec.items.map(([id, targetSets, minReps, maxReps, restSeconds, warmupEnabled], idx) => ({
        slotId: spec.code + (idx + 1),
        primaryExerciseId: id,
        alternativeExerciseIds: [...(alternatives[id] ?? [])],
        targetSets: scaleSets(targetSets),
        minReps, maxReps, restSeconds, warmupEnabled,
      }));
      const est = estimateDuration(slots);
      return { code: spec.code, name: spec.name, slots, time: est.text, estimatedMinutes: est.mid };
    }),
  };
}

export function buildTemplatePlan(kind: TemplateKey, level: Level = 'Basis'): OnboardingPlan {
  if (kind === 'split') {
    const scaleSets = (s: number) => (level === 'Einstieg' ? Math.max(1, s - 1) : s);
    return {
      name: templates.split[0],
      days: [...examples[3]],
      level: level === 'Einstieg' ? 'Einstieg' : 'Standard',
      units: SEED_TEMPLATES.map((t, i) => {
        const slots = t.slots.map((s) => ({
          ...s,
          // TORSO B: seitliche Schulter auf drei Sätze reduzieren.
          targetSets: s.slotId === 'tb_7' ? Math.max(2, scaleSets(3)) : scaleSets(s.targetSets),
          alternativeExerciseIds: [...s.alternativeExerciseIds],
        }));
        const est = estimateDuration(slots);
        return { code: ['TA', 'LA', 'TB', 'LB'][i], name: t.code, time: est.text, estimatedMinutes: est.mid, slots };
      }),
    };
  }
  if (kind in STRUCTURED_PLANS) return buildStructured(kind as keyof typeof STRUCTURED_PLANS, level);
  const count = kind === 'two' ? 2 : 3;
  const days = [...examples[count - 1]];
  const name = templates[kind][0];
  const sets = level === 'Einstieg' ? [2, 2, 2, 1, 1] : level === 'Basis' ? [2, 2, 2, 2, 2] : count === 2 ? [3, 3, 3, 2, 2] : [3, 2, 2, 2, 2];
  return {
    name, days, level,
    units: cycle.slice(0, count).map((ids, index) => {
      const code = 'ABC'[index];
      const slots: Slot[] = ids.map((id, i) => ({
        slotId: code + (i + 1),
        primaryExerciseId: id,
        alternativeExerciseIds: [...(alternatives[id] ?? [])],
        targetSets: sets[i],
        minReps: [8, 8, 8, 10, 12][i],
        maxReps: i < 3 ? 12 : 15,
        restSeconds: i < 3 ? 120 : 90,
        warmupEnabled: i < 3,
      }));
      const est = estimateDuration(slots);
      return { code, name: `Ganzkörper ${code}`, slots, time: est.text, estimatedMinutes: est.mid };
    }),
  };
}

/** Volumen automatisch auf `duration` herunterskalieren: zuerst Isolationen,
 *  dann sekundäre Grundübungen reduzieren; min. 1 Satz je verbleibender Übung. */
export function scalePlanToDuration(plan: OnboardingPlan, duration: number): OnboardingPlan {
  if (!duration) return plan;
  const units = plan.units.map((u) => ({ ...u, slots: u.slots.map((s) => ({ ...s })) }));

  for (const u of units) {
    const exceedsBudget = () => estimateWorkoutMinutes(u.slots, 'normal', SEED_EXERCISES_MAP) > duration;
    const accessory = (slot: Slot) => fatigueOrder(slot.primaryExerciseId) > 0;
    while (exceedsBudget()) {
      const reducible = [...u.slots].reverse().find((slot) => accessory(slot) && slot.targetSets > 1)
        ?? [...u.slots].reverse().find((slot) => !accessory(slot) && slot.targetSets > 2);
      if (reducible) { reducible.targetSets--; continue; }
      const secondaryAccessory = u.slots.findIndex((slot, index) => accessory(slot) && index >= 3 && u.slots.length > 4);
      if (secondaryAccessory >= 0) { u.slots.splice(secondaryAccessory, 1); continue; }
      const remaining = [...u.slots].reverse().find((slot) => slot.targetSets > 1);
      if (remaining) { remaining.targetSets--; continue; }
      if (u.slots.length <= 1) break;
      u.slots.pop();
    }
  }

  return {
    ...plan,
    units: units.map((u) => {
      const est = estimateDuration(u.slots);
      return { ...u, time: est.text, estimatedMinutes: est.mid };
    }),
  };
}

// ---- Ausstattung & Optionen ----
export const gearGroupLabels = ['Beine', 'Oberkörper', 'Ergänzende Übungen'] as const;
export const machine = (id: string) => (id === 'leg_press_high' ? 'leg_press_mid' : id);

export const gear: Record<string, [string, number, string]> = {
  captain_chair_leg_raise: ['Beinhebestation', 2, 'Unterarmstützen mit Rückenpolster für Beinheben.'],
  assisted_pullup: ['Klimmzughilfe', 1, 'Ein Gegengewicht hilft dir beim Hochziehen.'],
  assisted_dips: ['Dip-Hilfe', 1, 'Ein Gegengewicht hilft dir beim Hochdrücken.'],
  leg_press_mid: ['Beinpresse', 0, 'Du sitzt mit dem Rücken am Polster und drückst eine große Fußplatte weg.'],
  seated_leg_curl: ['Beinbeuger im Sitzen', 0, 'Ein Polster hält die Oberschenkel. Mit den Fersen ziehst du eine Rolle unter den Sitz.'],
  horizontal_chest_press: ['Brustpresse', 1, 'Du sitzt aufrecht und drückst zwei Griffe auf Brusthöhe gerade nach vorn.'],
  incline_chest_press: ['Schrägbrustpresse', 1, 'Die Rückenlehne ist geneigt. Du drückst die Griffe schräg nach oben.'],
  chest_supported_machine_row: ['Rudermaschine', 1, 'Die Brust liegt am Polster. Du ziehst die breiten Griffe zu dir.'],
  lat_machine: ['Latzugmaschine', 1, 'Die Oberschenkel liegen unter den Polstern. Du ziehst zwei Hebel von oben zur Brust.'],
  machine_lateral_raise: ['Seithebemaschine', 2, 'Die Oberarme liegen seitlich an Polstern, die du nach außen anhebst.'],
  ab_crunch_machine: ['Bauchmaschine', 2, 'Im Sitzen rollst du den Oberkörper gegen ein Brust- oder Schulterpolster ein.'],
  standing_calf_raise: ['Wadenmaschine im Stehen', 2, 'Unter Schulterpolstern hebst du die Fersen auf einer erhöhten Standfläche.'],
  hack_squat: ['Hackenschmidt-Presse', 0, 'Rücken und Schultern liegen am geführten Schlitten.'],
  lying_leg_curl: ['Beinbeuger im Liegen', 0, 'Auf dem Bauch liegend ziehst du die Rolle mit den Fersen nach oben.'],
  seated_cable_row_close: ['Ruderzug mit engem Griff', 1, 'Sitzender Kabelzug mit engem Griff.'],
  lat_pulldown_wide: ['Latzug mit Stange', 1, 'Hoher Kabelzug mit Sitz, Beinpolster und langer Stange.'],
  close_grip_pulldown: ['Latzug mit engem Griff', 1, 'Hoher Kabelzug mit Sitz, Beinpolster und engem Parallelgriff.'],
  incline_db_lateral_raise: ['Kurzhanteln und Schrägbank', 2, 'Verstellbare Bank und zwei Kurzhanteln.'],
  kneeling_cable_crunch: ['Kabelzug mit Seil', 2, 'Hohe Rolle mit Seil. Du kannst dich davor hinknien.'],
  leg_press_calf_raise: ['Beinpresse für Wadenheben', 2, 'Die Fußplatte muss sich für Wadenheben eignen.'],
  hip_thrust_machine: ['Hip-Thrust-Maschine / Bank', 0, 'Geführte Hip-Thrust-Maschine oder stabile Flachbank.'],
  hip_abduction_machine: ['Abduktoren-Maschine', 0, 'Sitzmaschine für die äußere Hüft- und Gesäßmuskulatur.'],
};

const movement: Record<string, string> = {};
for (const [id, alts] of Object.entries(alternatives)) {
  const key = movement[machine(id)] ?? machine(id);
  for (const item of [id, ...alts]) movement[item] = movement[item] ?? key;
}
export const family = (id: string) => movement[id] ?? id;
export const statuses = ['Vorhanden', 'Fehlt', 'Unsicher', 'Passt für mich nicht'] as const;
export type EquipmentStatus = (typeof statuses)[number];

export const extraGearGroups = [
  { title: 'Freihanteln', items: { dumbbells: 'Kurzhanteln', barbell: 'Langhantel', rack: 'Rack', bench: 'Hantelbank' } },
  { title: 'Kabelzüge', items: { high: 'Hohe Rolle', low: 'Tiefe Rolle', adjustable: 'Verstellbarer Kabelzug', rope: 'Seil', handle: 'Einzelgriff', bar: 'Latzugstange' } },
  { title: 'Heimtraining', items: { body: 'Eigengewicht', bands: 'Widerstandsbänder', pullup: 'Klimmzugstange', mat: 'Matte', ball: 'Gymnastikball' } },
] as const;

export const kitLabels: Record<string, string> = Object.assign({}, ...extraGearGroups.map((g) => g.items));

export const measureTypes = {
  reps: 'Wiederholungen', load: 'Gewicht und Wiederholungen', time: 'Zeit',
  band: 'Bandstufe und Wiederholungen', assistance: 'Unterstützung und Wiederholungen',
} as const;
export type MeasureType = keyof typeof measureTypes;

export const focusNotes: Record<string, string> = {
  horizontal_chest_press: 'Du drückst gerade nach vorne. Der Fokus auf der oberen Brust nimmt ab.',
  incline_chest_press: 'Du drückst schräg nach oben. Der Fokus verlagert sich auf die obere Brust.',
  leg_press_mid: 'Die mittlere Fußposition verlagert den Schwerpunkt vom Gesäß auf die vorderen Oberschenkel.',
};

export const places = ['Fitnessstudio', 'Zuhause', 'Beides'] as const;
export const practice = ['Ich fange gerade an.', 'Ich steige nach einer Pause wieder ein.', 'Ich trainiere regelmäßig.', 'Ich bin mir unsicher.'] as const;
export const goals = ['Allgemeine Kraft und Fitness', 'Ausgewogener Muskelaufbau', 'Fokus Oberkörper & V-Form', 'Fokus Unterkörper & Gesäß'] as const;
export const bodyForms = ['Männlich', 'Weiblich', 'Divers'] as const;
export type BodyForm = (typeof bodyForms)[number];
export const minutes = [30, 45, 60, 75, 90] as const;

export type CustomExerciseDraft = { name: string; muscle?: MuscleGroup; measure: MeasureType; gear: string };
export type CustomUnitSlot = { exerciseId: string; targetSets: number; minReps: number; maxReps: number; restSeconds: number };
export type CustomUnitDraft = { id: string; name: string; shortCode?: string; slots: CustomUnitSlot[] };

export type OnboardingDraft = {
  kind: TemplateKey | 'guided' | 'free';
  names: Record<string, string>;
  shortCodes: Record<string, string>;
  days: number[];
  frequency: number;
  place: string;
  studio: string;
  duration: number;
  experience: string;
  goal: string;
  bodyForm: BodyForm;
  basis: boolean;
  kit: string[];
  custom: Record<string, CustomExerciseDraft>;
  available: Record<string, EquipmentStatus>;
  avoid: string[];
  movements: string[];
  swaps: Record<string, string>;
  exercises: string[]; // legacy, für Abwärtskompatibilität
  customUnits: CustomUnitDraft[];
  autoScaledForTime?: boolean;
  /** Explicit choice of a curated alternative from the guided recommendation. */
  preferredTemplate?: TemplateKey;
  /** Optional planned indoor-gym cardio blocks keyed by onboarding unit code */
  cardioByUnit?: Record<string, PlannedCardioBlock[]>;
  /** "Bevorzugt frei": JS getDay() (0 = So .. 6 = Sa) */
  preferredFreeWeekdays?: number[];
};

export function blankDraft(kind: OnboardingDraft['kind'] = 'guided'): OnboardingDraft {
  const days = kind === 'guided' || kind === 'free' ? [] : buildTemplatePlan(kind).days;
  return {
    kind, days, frequency: days.length, place: '', studio: '', duration: 0,
    experience: '', goal: goals[0], bodyForm: 'Divers', basis: false, kit: [], custom: {},
    available: {}, avoid: [], movements: [], swaps: {}, names: {}, shortCodes: {},
    exercises: [], customUnits: [],
  };
}

export function requiredGear(plan: OnboardingPlan): string[] {
  return [...new Set(plan.units.flatMap((u) => u.slots.map((s) => machine(s.primaryExerciseId))))];
}

const EQUIPMENT_BY_EXERCISE: Record<string, string> = {
  cable_lateral_raise: 'Kabelzug',
  overhead_cable_triceps: 'Kabelzug',
  cable_triceps_pushdown_rope: 'Kabelzug',
  cable_triceps_vbar: 'Kabelzug',
  cable_fly_mid: 'Kabelzug',
  low_to_high_cable_fly: 'Kabelzug',
  bayesian_cable_curl: 'Kabelzug',
  cable_rope_hammer_curl: 'Kabelzug',
  face_pulls: 'Kabelzug',
  cable_kickback: 'Kabelzug',
  cable_row_wide: 'Kabelzug',
  db_rdl: 'Kurzhanteln',
  goblet_squat: 'Kurzhanteln',
  one_arm_db_row: 'Kurzhanteln',
  flat_db_press: 'Kurzhanteln',
  db_incline_press: 'Kurzhanteln',
  seated_db_shoulder_press: 'Kurzhanteln',
  db_lateral_raise: 'Kurzhanteln',
  db_lunges: 'Kurzhanteln',
  db_floor_press: 'Kurzhanteln',
  db_bent_over_row: 'Kurzhanteln',
  chest_supported_db_row: 'Kurzhanteln',
  bulgarian_split_squat: 'Kurzhanteln',
  incline_db_curl: 'Kurzhanteln',
  preacher_curl: 'SZ-Stange / Scott-Bank',
  pec_deck_butterfly: 'Butterfly-Maschine',
  reverse_pec_deck: 'Reverse-Butterfly',
  glute_hyperextension: 'Rückenstrecker-Bank',
  smith_squat: 'Multipresse',
  assisted_pullup: 'Klimmzug-Assistenz',
  assisted_chinup: 'Klimmzug-Assistenz',
  assisted_dips: 'Dip-Assistenz',
  leg_extension: 'Beinstrecker',
  hip_adduction_machine: 'Adduktoren-Maschine',
  shoulder_press_machine: 'Schulterpresse',
  captain_chair_leg_raise: 'Beinhebestation',
  glute_bridge_floor: 'Matte / Körpergewicht',
  single_leg_glute_bridge: 'Matte / Körpergewicht',
  dead_bug: 'Matte / Körpergewicht',
  push_up: 'Matte / Körpergewicht',
  plank: 'Matte / Körpergewicht',
  reverse_crunch: 'Matte / Körpergewicht',
  incline_db_fly: 'Kurzhanteln und Schrägbank',
  db_preacher_curl: 'Kurzhanteln und Scott-Bank',
  db_curl_standing: 'Kurzhanteln',
  db_triceps_overhead: 'Kurzhanteln',
  db_rear_delt_fly: 'Kurzhanteln',
  close_grip_bench_press: 'Langhantel und Bank',
  barbell_front_squat: 'Langhantel und Rack',
  bench_dips: 'Bank / Körpergewicht',
  inverted_row: 'Stange / Schlingentrainer',
  bodyweight_calf_raise: 'Stufe / Körpergewicht',
  smith_bench_press: 'Multipresse',
  smith_incline_press: 'Multipresse',
  smith_shoulder_press: 'Multipresse',
  smith_rdl: 'Multipresse',
  smith_hip_thrust: 'Multipresse',
  smith_calf_raise: 'Multipresse',
  single_arm_lat_pulldown: 'Kabelzug',
  single_arm_cable_row: 'Kabelzug',
  straight_arm_pulldown: 'Kabelzug',
  high_to_low_cable_fly: 'Kabelzug',
  cable_bicep_curl: 'Kabelzug',
  cable_triceps_kickback: 'Kabelzug',
  cable_pull_through: 'Kabelzug',
  cable_woodchopper: 'Kabelzug',
  barbell_sumo_deadlift: 'Langhantel',
  db_reverse_lunges: 'Kurzhanteln',
  pendulum_squat: 'Pendulum / V-Squat',
  barbell_good_morning: 'Langhantel und Rack',
  kettlebell_swing: 'Kettlebell / Kurzhantel',
  decline_bench_press: 'Langhantel und Negativbank',
  decline_chest_press_machine: 'Brustpresse',
  db_pullover: 'Kurzhantel und Bank',
  barbell_shrugs: 'Langhantel',
  back_extension_lower_back: 'Rückenstrecker-Bank',
  db_concentration_curl: 'Kurzhanteln',
  ez_reverse_curl: 'SZ-Stange',
  wrist_curl_db: 'Kurzhanteln',
  ab_wheel_rollout: 'Ab-Wheel / Matte',
  cable_pallof_press: 'Kabelzug',
  side_plank: 'Matte / Körpergewicht',
  bw_squat: 'Körpergewicht', bw_reverse_lunge: 'Körpergewicht', pike_push_up: 'Körpergewicht',
  hamstring_walkout: 'Matte / Körpergewicht', prone_w_raise: 'Matte / Körpergewicht',
  prone_pulldown: 'Matte / Körpergewicht', band_seated_row: 'Widerstandsband', band_pull_apart: 'Widerstandsband',
};

/** Bereinigte, deduplizierte Geräteliste (Geräte statt Übungsnamen). */
export function equipmentItemsForPlan(plan: OnboardingPlan): string[] {
  const out: string[] = [];
  for (const key of requiredGear(plan)) {
    const label = gear[key]?.[0] ?? EQUIPMENT_BY_EXERCISE[key] ?? catalog.get(key)?.name ?? key;
    if (!out.includes(label)) out.push(label);
  }
  return out;
}

/** Studio-Geräte, die in der Ausstattungsliste (`gear`) geprüft werden müssen. */
export function requiredStudioGear(plan: OnboardingPlan): string[] {
  return requiredGear(plan).filter((k) => Object.hasOwn(gear, k));
}

export function planNeedsStudioGear(plan: OnboardingPlan): boolean {
  return requiredStudioGear(plan).length > 0;
}

/** Smart-Defaults beim Hinzufügen einer Übung im Eigenen Plan 2.0. */
export function defaultSlotForExercise(
  exerciseId: string,
  customMeasure?: MeasureType,
): CustomUnitSlot {
  const seed = SEED_EXERCISES_MAP.get(exerciseId);
  if (seed?.isTimeBased || customMeasure === 'time') {
    return { exerciseId, targetSets: 3, minReps: 30, maxReps: 60, restSeconds: 60 };
  }
  const isCompound = seed
    ? seed.secondaryMuscles.length > 0 ||
      ['quads', 'hamstrings', 'glutes', 'chest', 'chest_upper', 'lats', 'upper_back'].includes(
        seed.primaryMuscle,
      ) &&
        seed.equipment !== 'cable' &&
        !seed.id.includes('fly') &&
        !seed.id.includes('adduction') &&
        !seed.id.includes('abduction') &&
        !seed.id.includes('leg_extension') &&
        !seed.id.includes('leg_curl')
    : false;

  if (isCompound) {
    return { exerciseId, targetSets: 3, minReps: 6, maxReps: 10, restSeconds: 120 };
  }
  return { exerciseId, targetSets: 3, minReps: 10, maxReps: 15, restSeconds: 75 };
}

export function allowedExercise(d: OnboardingDraft, id: string): boolean {
  return !d.avoid.includes(id) && !d.movements.includes(family(id));
}

export function usableExercise(d: OnboardingDraft, id: string): boolean {
  if (!allowedExercise(d, id)) return false;
  if (d.kind !== 'guided') return true;
  const custom = d.custom[id];
  if (!custom) return equipmentFits(d, id);
  if (!isHomeTraining(d)) return !['Fehlt', 'Passt für mich nicht'].includes(d.available[custom.gear]);
  return custom.gear === 'body' || custom.gear === 'mat' || (!custom.gear && (custom.measure === 'reps' || custom.measure === 'time')) || d.kit.includes(custom.gear);
}

export function describeExercise(d: OnboardingDraft, id: string) {
  const item = d.custom[id];
  return item ? { name: item.name, muscle: item.muscle ? MUSCLE_LABELS[item.muscle] : 'Eigene Übung' } : exercise(id);
}

export function exerciseDetail(d: OnboardingDraft, id: string): string | undefined {
  const item = d.custom[id];
  if (!item) return undefined;
  return [measureTypes[item.measure], Object.hasOwn(kitLabels, item.gear) ? kitLabels[item.gear] : item.gear].filter(Boolean).join(' · ');
}

export function slotPrescription(d: OnboardingDraft, slot: Slot): string {
  const item = d.custom[slot.primaryExerciseId];
  return item?.measure === 'time'
    ? slot.targetSets === 1 ? '1 Satz' : `${slot.targetSets} Sätze`
    : `${slot.targetSets} × ${slot.minReps}–${slot.maxReps}`;
}

/** Studio-Guided: Standard-Geräte initial als vorhanden (Opt-Out statt Opt-In). */
export function studioOptOutAvailable(plan: OnboardingPlan): Record<string, EquipmentStatus> {
  const out: Record<string, EquipmentStatus> = {};
  for (const k of requiredGear(plan)) {
    if (Object.hasOwn(gear, k)) out[k] = 'Vorhanden';
  }
  return out;
}

export function recoveryNotice(
  days: number[],
  kind: OnboardingDraft['kind'] | 'coach',
): { title: string; body: string; bodyEn: string; manual: boolean } | null {
  const sorted = [...days].sort((a, b) => a - b);
  let run = 1;
  let maxRun = sorted.length ? 1 : 0;
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] - sorted[i - 1] === 1) {
      run += 1;
      maxRun = Math.max(maxRun, run);
    } else {
      run = 1;
    }
  }

  // Guided: erst ab >= 5 Folgetagen pauschal warnen (4× OK/UK ist Standard).
  if (maxRun < 2 || (kind === 'guided' && maxRun < 5)) return null;

  const triple = maxRun >= 3;
  if (kind === 'ppl' || kind === 'ppl_ul') {
    return {
      title: 'Training an Folgetagen',
      body: kind === 'ppl_ul'
        ? 'Oberkörper-, Unterkörper-, Push- und Pull-Einheiten setzen unterschiedliche Schwerpunkte. Gib beanspruchten Muskeln genug Erholung.'
        : 'Push-, Pull- und Beineinheiten verteilen die Belastung. Gib beanspruchten Muskeln genug Erholung.',
      bodyEn: kind === 'ppl_ul'
        ? 'Upper, lower, push and pull sessions have different focuses. Allow enough recovery for the muscles you have trained.'
        : 'Push, pull and leg sessions distribute the workload. Allow enough recovery for the muscles you have trained.',
      manual: false,
    };
  }
  if (kind === 'split' || kind === 'upper_lower' || kind === 'glute_four' || kind === 'coach' || (kind === 'guided' && days.length >= 4)) {
    return {
      title: 'Training an Folgetagen',
      body: 'Die Einheiten setzen unterschiedliche Schwerpunkte. Achte auf ausreichend Erholung zwischen verwandten Muskelgruppen.',
      bodyEn: 'The sessions have different focuses. Allow enough recovery between overlapping muscle groups.',
      manual: false,
    };
  }
  return {
    title: triple ? 'Drei Tage in Folge' : 'Training an Folgetagen',
    body: kind === 'free' ? 'Du wiederholst dieselbe Einheit. Prüfe, ob genug Erholung dazwischen liegt.'
      : 'Bei aufeinanderfolgenden Ganzkörpereinheiten arbeiten dieselben Muskelgruppen. Plane ausreichend Erholung ein.',
    bodyEn: kind === 'free' ? 'You repeat the same workout. Allow enough recovery between sessions.'
      : 'Consecutive full-body sessions train overlapping muscle groups. Allow enough recovery between them.',
    manual: kind !== 'free',
  };
}

export function weekProblem(d: OnboardingDraft): string {
  if (!(places as readonly string[]).includes(d.place)) return 'Wähle deinen Trainingsort.';
  if (d.place === places[2] && d.studio !== 'Ja' && d.studio !== 'Nein') return 'Bestätige bitte die Termine im Studio.';
  if (!d.frequency) return 'Wie oft möchtest du trainieren?';
  if (![2, 3, 4, 5, 6].includes(d.frequency)) return 'Wähle zwei bis sechs Trainingstage.';
  if (d.days.some((n, i) => !Number.isInteger(n) || n < 0 || n > 6 || (i > 0 && n <= d.days[i - 1]))) return 'Angaben prüfen';
  if (d.days.length && d.days.length !== d.frequency) return `Wähle genau ${d.frequency} Tage oder lass die Auswahl offen.`;
  if (!(minutes as readonly number[]).includes(d.duration)) return 'Wähle deine Zeit pro Einheit.';
  return '';
}

/** Legacy curated-library lookup. The guided recommendation itself is resolved by evaluateDraft. */
export function guidedTemplate(frequency: number, goal: string, place?: string): TemplateKey {
  if (place === places[1]) {
    return goal === goals[3] ? 'home_glute_core' : 'home_full_body';
  }
  if (frequency === 6) return 'ppl';
  if (frequency === 5) return 'ppl_ul';
  if (frequency === 4) {
    if (goal === goals[3]) return 'glute_four';
    if (goal === goals[2]) return 'split';
    return 'upper_lower';
  }
  if (frequency === 3) return goal === goals[3] ? 'glute_three' : 'three';
  return 'two';
}

function guidedLevel(d: OnboardingDraft): Level {
  if (d.experience !== practice[2]) return 'Einstieg';
  return d.goal !== goals[0] && d.duration >= 50 ? 'Aufbau' : 'Basis';
}

function baseRecommendation(d: OnboardingDraft) {
  const level = guidedLevel(d);
  const preferred = d.preferredTemplate;
  const curated = preferred && templates[preferred] && buildTemplatePlan(preferred).units.length === d.frequency &&
    preferred.startsWith('home_') === isHomeTraining(d) ? preferred : exactTemplate(d);
  if (curated) return { plan: buildTemplatePlan(curated, level), kind: curated };
  const days = d.days.length ? d.days : examples[Math.max(0, Math.min(6, d.frequency - 1))];
  return { plan: synthesizePlan({ ...d, days }, level, (id) => usableExercise(d, id)), kind: 'coach' as const };
}

/** Original recommendation used by the equipment checklist, including stations opted out later. */
export function guidedBasePlan(d: OnboardingDraft): OnboardingPlan {
  return baseRecommendation({ ...d, available: {}, swaps: {} }).plan;
}

export function chooseGuidedAlternative(d: OnboardingDraft, key: TemplateKey): OnboardingDraft {
  const plan = buildTemplatePlan(key);
  return { ...d, preferredTemplate: key, frequency: plan.units.length,
    days: d.days.length === plan.units.length ? [...d.days] : [...plan.days], swaps: {}, names: {}, shortCodes: {}, cardioByUnit: {} };
}

type EquipmentConflict = { key: string; id: string; options: string[]; unknown: boolean; resolved?: boolean };

export function evaluateDraft(d: OnboardingDraft) {
  const guided = d.kind === 'guided';
  const fallback = false; // Short sessions automatically receive a scaled prescription.
  const level: Level = guided ? guidedLevel(d) : 'Basis';
  const selected = guided ? baseRecommendation(d) : undefined;
  let resolvedKind: ResolvedPlanKind = selected?.kind ?? (d.kind === 'guided' ? 'coach' : d.kind);
  let plan: OnboardingPlan;
  if (resolvedKind === 'free') {
    const units: OnboardingUnit[] = (d.customUnits.length ? d.customUnits : [
      d.exercises.length
        ? { id: 'unit_1', name: '', shortCode: undefined, slots: d.exercises.map((id) => ({ exerciseId: id, targetSets: 2, minReps: 8, maxReps: 12, restSeconds: 90 })) }
        : { id: 'unit_1', name: '', shortCode: undefined, slots: [] },
    ]).map((u, i) => {
      const est = estimateDuration(
        u.slots.map((s, si) => ({
          slotId: `F${i}_${si}`,
          primaryExerciseId: s.exerciseId,
          alternativeExerciseIds: [],
          targetSets: s.targetSets,
          minReps: s.minReps,
          maxReps: s.maxReps,
          restSeconds: s.restSeconds,
        })),
      );
      return {
        code: `U${i + 1}`,
        name: u.name,
        slots: u.slots.map((s, si) => ({
          slotId: `F${i}_${si}`,
          primaryExerciseId: s.exerciseId,
          alternativeExerciseIds: [],
          targetSets: s.targetSets,
          minReps: s.minReps,
          maxReps: s.maxReps,
          restSeconds: s.restSeconds,
        })),
        time: est.text,
        estimatedMinutes: est.mid,
      };
    });
    plan = { name: d.names.plan ?? '', days: [...d.days], level: 'Eigener Plan', units };
  } else {
    plan = selected?.plan ?? buildTemplatePlan(resolvedKind as TemplateKey, level);
  }

  plan.days = guided && !d.days.length && d.frequency >= 2 && d.frequency <= 6 ? [...examples[d.frequency - 1]] : [...d.days];
  plan.name = d.names.plan ?? plan.name;

  let issue = guided ? weekProblem(d) : '';
  if (guided && (!(practice as readonly string[]).includes(d.experience) || !(goals as readonly string[]).includes(d.goal))) issue ||= 'Prüfe deine Erfahrung und dein Ziel.';
  if (!plan.days.length || plan.days.length !== d.frequency) issue ||= 'Bestätige die Trainingstage deiner Woche.';
  if (resolvedKind !== 'free' && plan.units.length !== d.frequency) issue ||= 'Die Häufigkeit passt nicht zur Vorlage.';
  if (!plan.name.trim()) issue ||= 'Gib deinem Plan einen Namen.';

  const changes: { key: string; from: string; to: string }[] = [];
  const conflicts: EquipmentConflict[] = [];
  for (const u of plan.units) {
    if (u.name && resolvedKind === 'free') u.name = d.names[u.code] ?? u.name;
    if (d.cardioByUnit?.[u.code]?.length) {
      u.cardioBlocks = d.cardioByUnit[u.code].map((b) => ({
        ...b, intervals: b.intervals ? { ...b.intervals } : undefined,
      }));
    }
    const used = new Set<string>();
    const slots: Slot[] = [];
    for (const slot of u.slots) {
      const { slotId: key, primaryExerciseId: id, alternativeExerciseIds: alts } = slot;
      const swap = d.swaps[key];
      if (!guided) {
        if (swap && swap !== id && (catalog.has(swap) || Object.hasOwn(d.custom, swap))) {
          changes.push({ key, from: id, to: swap });
          slot.primaryExerciseId = swap;
        }
        slots.push(slot);
        continue;
      }
      const reserved = new Set(u.slots.filter((other) => other.slotId !== key && usableExercise(d, other.primaryExerciseId)).map((other) => other.primaryExerciseId));
      const pattern = movementPattern(id);
      const options = [...new Set([...alts, ...matchingExercises(pattern, id)])].filter((candidate) =>
        candidate !== id && !used.has(candidate) && !reserved.has(candidate) && usableExercise(d, candidate));
      // Preserve the movement and fatigue profile before taking a less equivalent fallback.
      const swapPenalty = (candidate: string) => Number(fatigueOrder(candidate) !== fatigueOrder(id)) * 2 + Number(movementPattern(candidate) !== pattern);
      options.sort((a, b) => swapPenalty(a) - swapPenalty(b));
      const primaryUsable = usableExercise(d, id) && !used.has(id);
      const manualSwap = swap && swap !== id && !used.has(swap) && !reserved.has(swap) && usableExercise(d, swap) ? swap : undefined;
      const replacement = manualSwap ?? (primaryUsable ? id : options[0]);
      if (!replacement) continue;
      if (replacement !== id) {
        changes.push({ key, from: id, to: replacement });
        // Keep the equipment adjustment available for review without blocking adoption.
        if (!primaryUsable && !isHomeTraining(d) && ['Fehlt', 'Passt für mich nicht'].includes(d.available[machine(id)])) {
          conflicts.push({ key, id, options, unknown: false, resolved: true });
        }
        const timed = SEED_EXERCISES_MAP.get(replacement)?.isTimeBased ?? (d.custom[replacement]?.measure === 'time');
        if (Boolean(timed) !== Boolean(SEED_EXERCISES_MAP.get(id)?.isTimeBased)) {
          slot.minReps = timed ? 25 : 10;
          slot.maxReps = timed ? 50 : 15;
        }
        if (fatigueOrder(replacement) > 0) {
          slot.warmupEnabled = false;
          slot.restSeconds = Math.min(90, slot.restSeconds);
        }
      }
      slot.primaryExerciseId = replacement;
      slot.alternativeExerciseIds = [...new Set([id, ...options])].filter((candidate) => candidate !== replacement && !reserved.has(candidate) && usableExercise(d, candidate));
      slots.push(slot);
      used.add(replacement);
    }
    if (guided) {
      for (const slot of slots) slot.alternativeExerciseIds = slot.alternativeExerciseIds.filter((id) => !used.has(id));
      u.slots = changes.some((change) => slots.some((slot) => slot.slotId === change.key))
        ? slots.sort((a, b) => fatigueOrder(a.primaryExerciseId) - fatigueOrder(b.primaryExerciseId)) : slots;
      const est = estimateDuration(u.slots);
      u.time = est.text;
      u.estimatedMinutes = est.mid;
    }
  }
  if (guided && plan.units.some((u) => !u.slots.length)) {
    // Extensive exclusions can make a curated unit unusable. Rebuild the requested split with feasible movements.
    const days = d.days.length ? d.days : examples[Math.max(0, Math.min(6, d.frequency - 1))];
    plan = synthesizePlan({ ...d, days }, level, (id) => usableExercise(d, id));
    plan.name = d.names.plan ?? plan.name;
    for (const u of plan.units) {
      const est = estimateDuration(u.slots);
      u.estimatedMinutes = est.mid;
      u.time = est.text;
    }
    resolvedKind = 'coach';
    changes.length = 0;
    conflicts.length = 0;
  }
  if (plan.units.some((u) => !u.slots.length)) issue ||= 'Füge jeder Einheit mindestens eine Übung hinzu.';

  // Zeit-Auto-Skalierung statt Blocker.
  let autoScaledForTime = false;
  if (guided && d.duration) {
    const before = plan.units.map((u) => estimateWorkoutMinutes(u.slots, 'normal', SEED_EXERCISES_MAP));
    if (before.some((m) => m > d.duration)) {
      plan = scalePlanToDuration(plan, d.duration);
      autoScaledForTime = true;
    }
  }

  const hasPushPull = plan.units.some(unit => unit.code.startsWith('PA') || unit.code.startsWith('PB')) && plan.units.some(unit => unit.code.startsWith('RA') || unit.code.startsWith('RB'));
  const recoveryKind = resolvedKind === 'coach' && d.frequency <= 3 ? 'three' : resolvedKind === 'coach' && hasPushPull ? (d.frequency === 5 ? 'ppl_ul' : 'ppl') : resolvedKind;
  const caution = recoveryNotice(plan.days, recoveryKind);
  const pendingConflicts = conflicts.filter((conflict) => !conflict.resolved);
  const ready = !issue && !pendingConflicts.length;
  return {
    plan, resolvedKind, issue, conflicts, pendingConflicts, changes, ready, fallback, caution, autoScaledForTime,
    recommendationSource: guided ? (resolvedKind === 'coach' ? 'synthesized' as const : 'curated' as const) : undefined,
    curatedAlternatives: guided && resolvedKind === 'coach' ? nearestTemplates(d) : [],
    recommended: guided && ready, // informative Hinweise setzen `recommended` nicht mehr auf false.
  };
}

export function upcomingPreviewDates(days: number[], count: number, locale = 'de-DE'): string[] {
  if (!days.length) return [];
  const out: string[] = [];
  const cursor = new Date();
  cursor.setHours(12, 0, 0, 0);
  for (let i = 0; i < 28 && out.length < count; i++) {
    const d = new Date(cursor);
    d.setDate(cursor.getDate() + i);
    const monIdx = (d.getDay() + 6) % 7;
    if (days.includes(monIdx)) out.push(d.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' }));
  }
  return out;
}

const DRAFT_STORAGE_KEY = 'training-onboarding-drafts-v1';
export type DraftMap = Record<OnboardingDraft['kind'], OnboardingDraft>;

export function createInitialDrafts(): DraftMap {
  return {
    guided: blankDraft('guided'), two: blankDraft('two'), three: blankDraft('three'),
    glute_three: blankDraft('glute_three'), upper_lower: blankDraft('upper_lower'),
    glute_four: blankDraft('glute_four'), home_full_body: blankDraft('home_full_body'),
    home_glute_core: blankDraft('home_glute_core'), split: blankDraft('split'),
    ppl: blankDraft('ppl'), ppl_ul: blankDraft('ppl_ul'), free: blankDraft('free'),
  };
}

let preparedDrafts: DraftMap | undefined;

// Only prepare static defaults before consent. Saved personal drafts are merged after consent.
export function prepareOnboarding() {
  preparedDrafts ??= createInitialDrafts();
}

export function loadSavedDrafts(): DraftMap {
  const base = preparedDrafts ?? createInitialDrafts();
  preparedDrafts = undefined;
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<DraftMap>;
    for (const k of Object.keys(base) as Array<keyof DraftMap>) {
      if (parsed[k] && typeof parsed[k] === 'object') {
        const merged: OnboardingDraft = { ...base[k], ...parsed[k], kind: k };
        // Abwärtskompatibilität: legacy `exercises` -> customUnits migrieren.
        if (!Array.isArray(merged.customUnits) || merged.customUnits.length === 0) {
          merged.customUnits = merged.exercises?.length
            ? [{ id: 'unit_1', name: '', slots: merged.exercises.map((id) => ({ exerciseId: id, targetSets: 2, minReps: 8, maxReps: 12, restSeconds: 90 })) }]
            : [];
        }
        base[k] = merged;
      }
    }
  } catch { /* ignore */ }
  return base;
}

export function saveDrafts(drafts: DraftMap): void {
  try { localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(drafts)); } catch { /* ignore */ }
}

export function clearSavedDrafts(): void {
  try { localStorage.removeItem(DRAFT_STORAGE_KEY); } catch { /* ignore */ }
}