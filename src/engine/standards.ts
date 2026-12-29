import { workingEntry } from './setDetails';
import type { MassUnit } from './weightUnits';
import type {
  Exercise,
  MuscleGroup,
  PlanProgressionDefaults,
  SessionMode,
  WorkoutLog,
  WorkoutTemplate,
} from '../types/training';
import {
  calculateE1Rm,
  calculateEffectiveLoadKg,
  evaluateExerciseProgression,
  formatWeight,
  getReferenceBodyweightKg,
  getStrengthScaleFactor,
  resolveCalibrationProfile,
  roundToStep,
  type CalibrationProfile,
} from './progression';
import { calculateWeeklyMuscleVolume } from './recomp';
import { getHistoryForExercise } from './workoutActions';

export type StrengthTierId =
  | 'beginner'
  | 'average'
  | 'intermediate'
  | 'athletic'
  | 'elite';

export interface StrengthTierMeta {
  id: StrengthTierId;
  index: number;
  label: string;
  shortLabel: string;
  materialDe: string;
  materialEn: string;
  color: string;
  auraRgb: string;
  borderColor: string;
  bgClass: string;
  textClass: string;
}

export const STRENGTH_TIERS: StrengthTierMeta[] = [
  {
    id: 'beginner',
    index: 0,
    label: 'Einsteiger',
    shortLabel: 'Basis',
    materialDe: 'Basalt',
    materialEn: 'Basalt',
    color: '#8e95a0',
    auraRgb: '142, 149, 160',
    borderColor: 'rgba(142, 149, 160, 0.22)',
    bgClass: 'bg-white/[0.045]',
    textClass: 'text-white/85',
  },
  {
    id: 'average',
    index: 1,
    label: 'Durchschnitt',
    shortLabel: 'Normal',
    materialDe: 'Jade',
    materialEn: 'Jade',
    color: '#5ea894',
    auraRgb: '94, 168, 148',
    borderColor: 'rgba(94, 168, 148, 0.32)',
    bgClass: 'bg-white/[0.045]',
    textClass: 'text-white/90',
  },
  {
    id: 'intermediate',
    index: 2,
    label: 'Fortgeschritten',
    shortLabel: 'Fortg.',
    materialDe: 'Bronze',
    materialEn: 'Bronze',
    color: '#cf9f72',
    auraRgb: '207, 159, 114',
    borderColor: 'rgba(207, 159, 114, 0.28)',
    bgClass: 'bg-white/[0.045]',
    textClass: 'text-white/90',
  },
  {
    id: 'athletic',
    index: 3,
    label: 'Athletisch',
    shortLabel: 'Stark',
    materialDe: 'Silber',
    materialEn: 'Silver',
    color: '#d6e0ef',
    auraRgb: '214, 224, 239',
    borderColor: 'rgba(214, 224, 239, 0.30)',
    bgClass: 'bg-white/[0.045]',
    textClass: 'text-white/90',
  },
  {
    id: 'elite',
    index: 4,
    label: 'Elite',
    shortLabel: 'Elite',
    materialDe: 'Gold',
    materialEn: 'Gold',
    color: '#e8c97a',
    auraRgb: '232, 201, 122',
    borderColor: 'rgba(232, 201, 122, 0.34)',
    bgClass: 'bg-white/[0.045]',
    textClass: 'text-white/95',
  },
];

/** Single source of truth for tier metadata clamped safely to 0..4. */
export function getStrengthTierMeta(tierIndex: number): StrengthTierMeta {
  const idx = Math.max(0, Math.min(STRENGTH_TIERS.length - 1, Math.round(tierIndex)));
  return STRENGTH_TIERS[idx];
}

/** Single source of truth for localized prestige sculpture material name. */
export function getStrengthTierMaterial(
  tierIndex: number,
  lang: 'de' | 'en' = 'de',
): string {
  const meta = getStrengthTierMeta(tierIndex);
  return lang === 'en' ? meta.materialEn : meta.materialDe;
}

/**
 * Calibrated e1RM thresholds [average, intermediate, athletic, elite] in kg
 * for an 80 kg male lifter on typical Technogym / free-weight stations.
 * Below `average` = Einsteiger.
 */
type TierThresholds = [number, number, number, number];

const EXERCISE_STANDARDS_80KG: Record<string, TierThresholds> = {
  // TORSO A (honest 80-kg commercial-gym population calibration: Day-1 weights start honestly in upper Einsteiger)
  incline_chest_press: [57, 76, 96, 120],
  db_incline_press: [22, 31, 40, 50],
  lat_pulldown_wide: [63, 82, 102, 123],
  lat_machine: [64, 84, 104, 125],
  assisted_pullup: [66, 80, 93, 105],
  cable_lateral_raise: [7, 11, 15.5, 21],
  machine_lateral_raise: [22, 33, 45, 58],
  incline_db_lateral_raise: [7, 10.5, 14.5, 19],
  chest_supported_db_row: [20, 29, 38, 48],
  chest_supported_machine_row: [55, 74, 94, 116],
  pec_deck_butterfly: [48, 66, 86, 108],
  cable_fly_mid: [11, 16.5, 23, 31],

  // LIMBS A
  leg_press_mid: [120, 165, 215, 268],
  hack_squat: [60, 92, 128, 170],
  leg_press_calf_raise: [95, 132, 175, 225],
  standing_calf_raise: [60, 88, 120, 155],
  db_rdl: [24, 34, 45, 58],
  glute_hyperextension: [47, 58, 72, 88],
  seated_leg_curl: [50, 68, 88, 110],
  lying_leg_curl: [42, 58, 76, 96],
  leg_extension: [52, 72, 95, 122],
  goblet_squat: [99, 112, 123, 136],
  overhead_cable_triceps: [21, 30, 41, 54],
  incline_skullcrusher: [11, 15.5, 21, 28],
  preacher_curl: [30, 40, 52, 65],
  incline_db_curl: [11.5, 16.5, 22.5, 29],
  ab_crunch_machine: [36, 52, 70, 90],
  kneeling_cable_crunch: [38, 54, 72, 92],

  // TORSO B
  horizontal_chest_press: [64, 86, 108, 132],
  flat_db_press: [24, 34, 44, 54],
  assisted_dips: [68, 82, 95, 106],
  seated_cable_row_close: [62, 82, 102, 125],
  one_arm_db_row: [26, 36, 47, 60],
  shoulder_press_machine: [38, 54, 72, 92],
  seated_db_shoulder_press: [18, 25, 33, 42],
  close_grip_pulldown: [65, 85, 106, 128],
  assisted_chinup: [68, 82, 95, 106],
  low_to_high_cable_fly: [9, 14, 20, 27],
  reverse_pec_deck: [30, 42, 56, 72],
  face_pulls: [18, 26, 35, 45],

  // LIMBS B
  leg_press_high: [120, 165, 215, 268],
  smith_squat: [68, 96, 130, 170],
  bulgarian_split_squat: [90, 104, 120, 138],
  single_leg_press: [58, 80, 106, 134],
  hip_adduction_machine: [54, 74, 96, 120],
  cable_triceps_pushdown_rope: [24, 34, 46, 60],
  cable_triceps_vbar: [30, 42, 56, 72],
  bayesian_cable_curl: [8.5, 13, 19, 26],
  cable_rope_hammer_curl: [24, 34, 46, 60],
  captain_chair_leg_raise: [36, 39.5, 43.5, 48.5],
  reverse_crunch: [36, 39.5, 43.5, 48.5],
  hip_thrust_machine: [90, 135, 180, 225],
  hip_abduction_machine: [45, 62, 80, 100],
  push_up: [52, 62, 72, 82],
  t_bar_row: [65, 87, 110, 135],
  cable_row_wide: [55, 74, 94, 116],
  db_lateral_raise: [8, 12, 16, 21],
  db_hammer_curl: [13, 18, 23, 29],
  db_lunges: [14, 20, 27, 35],
  cable_kickback: [12, 18, 25, 33],
  step_up_db: [14, 20, 27, 35],
  hanging_leg_raise: [36, 39.5, 43.5, 48.5],
  chest_fly_db: [14, 20, 26, 33],
  arnold_press: [14, 18, 23, 29],
  shrugs_db: [24, 32, 40, 50],
  calf_raise_seated: [50, 72, 96, 122],
  // Core barbell & free-weight standards (80 kg male baseline e1RM)
  barbell_bench_press: [65, 90, 115, 140],
  barbell_incline_bench: [55, 75, 97.5, 120],
  barbell_back_squat: [85, 120, 155, 190],
  barbell_deadlift: [105, 145, 185, 225],
  barbell_rdl: [80, 115, 150, 185],
  barbell_ohp: [42.5, 57.5, 72.5, 90],
  barbell_row: [60, 82.5, 105, 130],
  barbell_hip_thrust: [90, 135, 180, 225],
  ez_bar_curl: [30, 42.5, 55, 67.5],
  skullcrusher_ez: [30, 42.5, 55, 67.5],
  pull_up_free: [85, 100, 117.5, 135],
  chin_up_free: [87.5, 102.5, 120, 137.5],
  dip_free: [85, 102.5, 122.5, 142.5],
  // Curated free-weight, bench & bodyweight classics (Paket 2)
  incline_db_fly: [12, 17, 23, 30],
  db_preacher_curl: [12, 17, 22, 28],
  db_curl_standing: [13, 18, 24, 30],
  db_triceps_overhead: [22, 31, 41, 52],
  db_rear_delt_fly: [8, 12, 16, 21],
  close_grip_bench_press: [60, 82.5, 105, 130],
  barbell_front_squat: [70, 100, 130, 160],
  bench_dips: [56, 68, 82, 98],
  inverted_row: [56, 68, 82, 98],
  bodyweight_calf_raise: [85, 102, 122, 145],
  // Curated studio expansion (Smith machine, cables, posterior chain, arms & core)
  smith_bench_press: [60, 84, 108, 134],
  smith_incline_press: [52, 72, 94, 118],
  smith_shoulder_press: [40, 56, 74, 94],
  smith_rdl: [72, 104, 138, 174],
  smith_hip_thrust: [88, 130, 174, 220],
  smith_calf_raise: [70, 102, 138, 178],
  single_arm_lat_pulldown: [32, 44, 56, 70],
  single_arm_cable_row: [32, 44, 56, 70],
  straight_arm_pulldown: [26, 36, 48, 62],
  high_to_low_cable_fly: [11, 16.5, 23, 31],
  cable_bicep_curl: [28, 39, 52, 66],
  cable_triceps_kickback: [10, 15, 21, 28],
  cable_pull_through: [38, 54, 72, 92],
  cable_woodchopper: [20, 30, 42, 56],
  barbell_sumo_deadlift: [105, 145, 185, 225],
  db_reverse_lunges: [14, 20, 27, 35],
  pendulum_squat: [56, 86, 120, 160],
  barbell_good_morning: [50, 72, 96, 124],
  kettlebell_swing: [20, 28, 38, 50],
  decline_bench_press: [68, 94, 120, 148],
  decline_chest_press_machine: [64, 86, 108, 132],
  db_pullover: [24, 34, 45, 58],
  barbell_shrugs: [80, 112, 146, 185],
  back_extension_lower_back: [45, 56, 70, 86],
  db_concentration_curl: [12, 17, 22, 28],
  ez_reverse_curl: [24, 34, 45, 58],
  wrist_curl_db: [10, 15, 20, 26],
  ab_wheel_rollout: [40, 48, 56, 66],
  cable_pallof_press: [16, 24, 34, 46],
};

const TIER_LABEL_EN: Record<StrengthTierId, string> = {
  beginner: 'Beginner',
  average: 'Average',
  intermediate: 'Intermediate',
  athletic: 'Athletic',
  elite: 'Elite',
};

function tierDisplayName(tier: StrengthTierMeta, isEn: boolean): string {
  return isEn ? TIER_LABEL_EN[tier.id] : tier.label;
}

function getThresholdsForExercise(
  exercise: Exercise,
  userBodyweightKg?: number,
  female: boolean = false,
  bodyForm?: CalibrationProfile,
): TierThresholds {
  const profile = resolveCalibrationProfile({ bodyForm, female });
  const defaultRefBw = getReferenceBodyweightKg(profile);
  const safeBw =
    userBodyweightKg !== undefined && Number.isFinite(userBodyweightKg) && userBodyweightKg > 35
      ? userBodyweightKg
      : defaultRefBw;
  // Gentle allometric-like bodyweight scaling anchored at 80 kg = 1.0x
  const bwFactor = 0.4 + 0.6 * (safeBw / 80);
  // Evidence-based relative strength scaling (male 1.0, female ~62%/78%, neutral midpoint ~81%/89%)
  const factor = bwFactor * getStrengthScaleFactor(exercise.primaryMuscle, profile);

  let base = EXERCISE_STANDARDS_80KG[exercise.id];
  if (!base) {
    // Fallback for custom exercises based on defaultStartKg or unit
    const startRef =
      exercise.defaultStartKg && exercise.defaultStartKg > 0
        ? exercise.defaultStartKg * 1.25
        : exercise.weightUnit === 'per_hand'
          ? 16
          : 40;
    base = [
      startRef,
      startRef * 1.4,
      startRef * 1.85,
      startRef * 2.35,
    ];
  }

  // Assistance and unloaded work have a finite ceiling at the capped rep count.
  const limited = exercise.weightUnit === 'assisted' || exercise.weightUnit === 'bodyweight_plus' || exercise.isTimeBased;
  const multipliers = limited ? [1, 1, 1, 1] :
    exercise.id.startsWith('barbell_') ? [1, 1.08, 1.14, 1.23] : [1, 1.03, 1.04, 1.18];
  return [
    Math.round(base[0] * factor * 10) / 10,
    Math.round(base[1] * multipliers[1] * factor * 10) / 10,
    Math.round(base[2] * multipliers[2] * factor * 10) / 10,
    Math.round(base[3] * multipliers[3] * factor * 10) / 10,
  ];
}

export interface StrengthLevelResult {
  tier: StrengthTierMeta;
  e1Rm: number;
  /** 0..100 continuous position across the 5-tier bar (0-20 Basis, 20-40 Durchschnitt, 40-60 Fortg., 60-80 Athletisch, 80-100 Elite) */
  progressPct: number;
  thresholds: TierThresholds;
  nextTier: StrengthTierMeta | null;
  deltaWeightKg: number | null;
  deltaReps: number | null;
  distanceText: string;
}

export function evaluateStrengthLevel(params: {
  exercise: Exercise;
  weightKg: number;
  reps: number;
  e1RmOverride?: number;
  userBodyweightKg?: number;
  female?: boolean;
  bodyForm?: CalibrationProfile;
  lang?: 'de' | 'en';
  displayUnit?: MassUnit;
}): StrengthLevelResult {
  const {
    exercise,
    weightKg,
    reps,
    e1RmOverride,
    userBodyweightKg,
    female = false,
    bodyForm,
    lang = 'de',
    displayUnit = 'kg',
  } = params;
  const isEn = lang === 'en';
  const weightText = (kg: number) => formatWeight(kg, displayUnit, lang);
  const profile = resolveCalibrationProfile({ bodyForm, female });
  const safeUserBw =
    userBodyweightKg !== undefined && Number.isFinite(userBodyweightKg) && userBodyweightKg > 35
      ? userBodyweightKg
      : getReferenceBodyweightKg(profile);

  const thresholds = getThresholdsForExercise(exercise, safeUserBw, female, profile);
  const [tAvg, tInt, tAth, tEli] = thresholds;

  const e1Rm =
    e1RmOverride !== undefined
      ? e1RmOverride
      : calculateE1Rm(weightKg, reps, {
          weightUnit: exercise.weightUnit,
          userBodyweightKg,
          bodyweightFactor: exercise.bodyweightFactor,
          isTimeBased: exercise.isTimeBased,
        });

  const floorStart = Math.max(1, tAvg * 0.45);
  let tierIdx = 0;
  let progressPct = 0;

  if (e1Rm <= 0) {
    tierIdx = 0;
    progressPct = 4;
  } else if (e1Rm < tAvg) {
    tierIdx = 0;
    const ratio = Math.max(0, (e1Rm - floorStart) / Math.max(1, tAvg - floorStart));
    progressPct = Math.max(4, Math.min(19.5, ratio * 20));
  } else if (e1Rm < tInt) {
    tierIdx = 1;
    progressPct = 20 + ((e1Rm - tAvg) / Math.max(1, tInt - tAvg)) * 20;
  } else if (e1Rm < tAth) {
    tierIdx = 2;
    progressPct = 40 + ((e1Rm - tInt) / Math.max(1, tAth - tInt)) * 20;
  } else if (e1Rm < tEli) {
    tierIdx = 3;
    progressPct = 60 + ((e1Rm - tAth) / Math.max(1, tEli - tAth)) * 20;
  } else {
    tierIdx = 4;
    const overRatio = Math.min(1, (e1Rm - tEli) / Math.max(1, tEli * 0.25));
    progressPct = 80 + overRatio * 20;
  }

  const tier = STRENGTH_TIERS[tierIdx];
  const nextTier = tierIdx < 4 ? STRENGTH_TIERS[tierIdx + 1] : null;

  let deltaWeightKg: number | null = null;
  let deltaReps: number | null = null;
  let distanceText = isEn ? 'Top tier reached' : 'Höchste Stufe erreicht';

  if (nextTier) {
    const nextLabel = tierDisplayName(nextTier, isEn);
    const targetE1Rm = thresholds[tierIdx]; // index 0 = tAvg for beginner, 1 = tInt for avg, etc.
    const effectiveLoad = calculateEffectiveLoadKg({
      weightKg,
      weightUnit: exercise.weightUnit,
      userBodyweightKg,
      bodyweightFactor: exercise.bodyweightFactor,
    });
    const safeReps = Math.max(1, reps);

    if (effectiveLoad > 0) {
      const neededEffectiveLoad = targetE1Rm / (1 + safeReps / 30);
      const rawDiffKg = Math.max(0.1, neededEffectiveLoad - effectiveLoad);
      const step = exercise.stepKg > 0 ? exercise.stepKg : 2.5;
      deltaWeightKg = Math.max(
        step,
        Math.ceil(rawDiffKg / step) * step,
      );
      deltaWeightKg = roundToStep(deltaWeightKg, step);

      const neededReps = Math.ceil(30 * (targetE1Rm / effectiveLoad - 1));
      const repGap = neededReps - safeReps;
      if (repGap >= 1 && repGap <= 10) {
        deltaReps = repGap;
      }

      if (exercise.weightUnit === 'assisted' && weightKg <= 0) {
        // Already at 0 ${displayUnit} assistance (free bodyweight) — never suggest negative assistance!
        deltaWeightKg = null;
        distanceText =
          deltaReps !== null
            ? isEn
              ? `+${deltaReps} free ${deltaReps === 1 ? 'rep' : 'reps'} to ${nextLabel}`
              : `noch +${deltaReps} freie Wdh. bis ${nextLabel}`
            : isEn
              ? `build free reps to ${nextLabel}`
              : `freie Wiederholungen ausbauen bis ${nextLabel}`;
      } else if (
        exercise.weightUnit === 'assisted' &&
        deltaWeightKg !== null &&
        deltaWeightKg > weightKg
      ) {
        // Can reach 0 ${displayUnit} assistance, plus extra free reps if needed
        const toZero = roundToStep(weightKg, step);
        deltaWeightKg = toZero > 0 ? toZero : null;
        distanceText =
          deltaReps !== null
            ? isEn
              ? `reach 0 ${displayUnit} assist or +${deltaReps} ${deltaReps === 1 ? 'rep' : 'reps'} to ${nextLabel}`
              : `auf 0 ${displayUnit} Hilfe oder +${deltaReps} Wdh. bis ${nextLabel}`
            : isEn
              ? `reach 0 ${displayUnit} assist (free bodyweight) to ${nextLabel}`
              : `auf 0 ${displayUnit} Hilfe (freies Körpergewicht) bis ${nextLabel}`;
      } else if (
        exercise.weightUnit === 'bodyweight_plus' &&
        weightKg === 0 &&
        (exercise.defaultStartKg ?? 0) === 0
      ) {
        // Pure bodyweight core/leg-raise: emphasize rep mastery over clamping dumbbells
        if (deltaReps !== null) {
          distanceText = isEn
            ? `+${deltaReps} clean ${deltaReps === 1 ? 'rep' : 'reps'} to ${nextLabel}`
            : `noch +${deltaReps} saubere Wdh. bis ${nextLabel}`;
        } else {
          distanceText = isEn
            ? `+${weightText(deltaWeightKg)} ${displayUnit} added or more reps to ${nextLabel}`
            : `noch +${weightText(deltaWeightKg)} ${displayUnit} Zusatz oder mehr Wdh. bis ${nextLabel}`;
        }
      } else if (exercise.weightUnit === 'assisted') {
        const amount = weightText(deltaWeightKg ?? 0);
        if (isEn) {
          const repPart =
            deltaReps !== null
              ? ` or +${deltaReps} ${deltaReps === 1 ? 'rep' : 'reps'} to ${nextLabel}`
              : ` to ${nextLabel}`;
          distanceText = `${amount} ${displayUnit} less assist${repPart}`;
        } else {
          const repPart =
            deltaReps !== null
              ? ` oder +${deltaReps} Wdh. bis ${nextLabel}`
              : ` bis ${nextLabel}`;
          distanceText = `noch ${amount} ${displayUnit} weniger Hilfe${repPart}`;
        }
      } else {
        if (deltaReps !== null) {
          distanceText = isEn
            ? `+${weightText(deltaWeightKg)} ${displayUnit} or +${deltaReps} ${deltaReps === 1 ? 'rep' : 'reps'} to ${nextLabel}`
            : `noch +${weightText(deltaWeightKg)} ${displayUnit} oder +${deltaReps} Wdh. bis ${nextLabel}`;
        } else {
          distanceText = isEn
            ? `+${weightText(deltaWeightKg)} ${displayUnit} to ${nextLabel}`
            : `noch +${weightText(deltaWeightKg)} ${displayUnit} bis ${nextLabel}`;
        }
      }
    } else {
      distanceText = isEn
        ? `Target ${nextLabel}: ${weightText(targetE1Rm)} ${displayUnit} e1RM`
        : `Ziel ${nextLabel}: ${weightText(targetE1Rm)} ${displayUnit} e1RM`;
    }
  }

  return {
    tier,
    e1Rm,
    progressPct: Math.round(progressPct * 10) / 10,
    thresholds,
    nextTier,
    deltaWeightKg,
    deltaReps,
    distanceText,
  };
}

export interface MuscleGroupLevel {
  id: string;
  label: string;
  tier: StrengthTierMeta;
  progressPct: number;
  hasData: boolean;
  topExerciseName?: string;
  gainPctSinceStart: number | null;
}

const MUSCLE_RANK_BUCKETS: Array<{
  id: string;
  label: string;
  muscles: MuscleGroup[];
}> = [
  { id: 'chest', label: 'Brust', muscles: ['chest_upper', 'chest'] },
  { id: 'back', label: 'Rücken', muscles: ['lats', 'upper_back'] },
  { id: 'shoulders', label: 'Schultern', muscles: ['side_delts', 'rear_delts', 'front_delts'] },
  { id: 'arms', label: 'Arme', muscles: ['biceps', 'triceps'] },
  { id: 'legs_glutes', label: 'Beine & Gesäß', muscles: ['quads', 'glutes', 'hamstrings', 'adductors'] },
  { id: 'core_calves', label: 'Core & Waden', muscles: ['calves', 'abs'] },
];

export function calculateMuscleGroupLevels(
  logs: WorkoutLog[],
  exercises: Exercise[],
  userBodyweightKg?: number,
  female: boolean = false,
  bodyForm?: CalibrationProfile,
): {
  groups: MuscleGroupLevel[];
  overallPct: number;
  overallTier: StrengthTierMeta;
  ratedGroupsCount: number;
} {
  const profile = resolveCalibrationProfile({ bodyForm, female });
  const resolvedBw =
    userBodyweightKg !== undefined && Number.isFinite(userBodyweightKg) && userBodyweightKg > 35
      ? userBodyweightKg
      : getReferenceBodyweightKg(profile);
  const cutoff = Date.now() - 45 * 24 * 60 * 60 * 1000;

  const groups: MuscleGroupLevel[] = MUSCLE_RANK_BUCKETS.map((bucket) => {
    const bucketExercises = exercises.filter((ex) =>
      bucket.muscles.includes(ex.primaryMuscle),
    );

    const evaluated: Array<{
      pct: number;
      name: string;
      gainPct: number | null;
    }> = [];

    for (const ex of bucketExercises) {
      const hist = getHistoryForExercise(ex.id, logs);
      if (hist.length === 0) continue;

      const first = hist[hist.length - 1];
      // Bester e1RM der letzten 45 Tage; Fallback: letzte Session.
      const recent = hist.filter((h) => (h.finishedAt ?? cutoff + 1) >= cutoff);
      const reference = recent.length > 0 ? recent[0] : hist[0];

      const bestSet = reference.sets.reduce(
        (best, s) => {
          const e = calculateE1Rm(s.weightKg, s.reps, {
            weightUnit: ex.weightUnit,
            userBodyweightKg,
            bodyweightFactor: ex.bodyweightFactor,
            isTimeBased: ex.isTimeBased,
          });
          return e > best.e1 ? { e1: e, w: s.weightKg, r: s.reps } : best;
        },
        { e1: 0, w: 0, r: 0 },
      );

      if (bestSet.e1 <= 0) continue;

      const level = evaluateStrengthLevel({
        exercise: ex,
        weightKg: bestSet.w,
        reps: bestSet.r,
        e1RmOverride: bestSet.e1,
        userBodyweightKg: resolvedBw,
        female,
        bodyForm: profile,
      });

      let gainPct: number | null = null;
      if (hist.length >= 2) {
        const firstBest =
          first.bestE1Rm ||
          Math.max(
            0,
            ...first.sets.map((s) =>
              calculateE1Rm(s.weightKg, s.reps, {
                weightUnit: ex.weightUnit,
                userBodyweightKg,
                bodyweightFactor: ex.bodyweightFactor,
                isTimeBased: ex.isTimeBased,
              }),
            ),
          );
        if (firstBest > 0) {
          gainPct = Math.round(((bestSet.e1 - firstBest) / firstBest) * 100);
        }
      }

      evaluated.push({ pct: level.progressPct, name: ex.name, gainPct });
    }

    if (evaluated.length === 0) {
      return {
        id: bucket.id,
        label: bucket.label,
        tier: STRENGTH_TIERS[0],
        progressPct: 0,
        hasData: false,
        gainPctSinceStart: null,
      };
    }

    // Top-2-Übungen mitteln: 1 Day-1-Übung drückt nicht die ganze Gruppe auf Basis.
    const top2 = [...evaluated].sort((a, b) => b.pct - a.pct).slice(0, 2);
    const avgPct =
      top2.reduce((sum, e) => sum + e.pct, 0) / Math.max(1, top2.length);
    const topEx = top2[0];
    const gains = evaluated
      .map((e) => e.gainPct)
      .filter((g): g is number => g !== null);
    const avgGain =
      gains.length > 0
        ? Math.round(gains.reduce((a, b) => a + b, 0) / gains.length)
        : null;

    const tierIdx = Math.min(4, Math.floor(avgPct / 20));
    return {
      id: bucket.id,
      label: bucket.label,
      tier: STRENGTH_TIERS[tierIdx],
      progressPct: Math.round(avgPct * 10) / 10,
      hasData: true,
      topExerciseName: topEx?.name,
      gainPctSinceStart: avgGain,
    };
  });

  const rated = groups.filter((g) => g.hasData);
  const overallPct =
    rated.length > 0
      ? Math.round(
          (rated.reduce((sum, g) => sum + g.progressPct, 0) / rated.length) * 10,
        ) / 10
      : 0;
  const overallTier =
    STRENGTH_TIERS[Math.min(4, Math.floor(overallPct / 20))];

  return {
    groups,
    overallPct,
    overallTier,
    ratedGroupsCount: rated.length,
  };
}

/**
 * #7 Fair weekly consistency streak:
 * Counts consecutive weeks (Monday-Sunday) with >= 3 completed workouts.
 * Current week counts as +1 once >= 3 workouts are reached, and never breaks an ongoing streak mid-week!
 */
export function calculateWeeklyStreak(
  logs: WorkoutLog[],
  nowMs: number = Date.now(),
  weeklyTarget: number = 3,
): {
  streakWeeks: number;
  currentWeekCount: number;
  isCurrentWeekSecured: boolean;
} {
  const target = Math.max(1, weeklyTarget);
  const getWeekKey = (ts: number): string => {
    const d = new Date(ts);
    const day = d.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    d.setDate(d.getDate() + diff);
    d.setHours(0, 0, 0, 0);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate(),
    ).padStart(2, '0')}`;
  };

  const counts = new Map<string, number>();
  for (const log of logs) {
    const key = getWeekKey(log.finishedAt);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const currentMonday = new Date(nowMs);
  const day = currentMonday.getDay();
  currentMonday.setDate(currentMonday.getDate() + (day === 0 ? -6 : 1 - day));
  currentMonday.setHours(0, 0, 0, 0);

  const currentKey = getWeekKey(currentMonday.getTime());
  const currentWeekCount = counts.get(currentKey) ?? 0;
  const isCurrentWeekSecured = currentWeekCount >= target;

  let streakWeeks = isCurrentWeekSecured ? 1 : 0;

  // Walk backwards week by week starting from previous week
  for (let w = 1; w <= 52; w++) {
    const prevMonday = new Date(currentMonday);
    prevMonday.setDate(prevMonday.getDate() - w * 7);
    prevMonday.setHours(0, 0, 0, 0);
    const key = getWeekKey(prevMonday.getTime());
    const count = counts.get(key) ?? 0;
    if (count >= target) {
      streakWeeks += 1;
    } else {
      break;
    }
  }

  return {
    streakWeeks,
    currentWeekCount,
    isCurrentWeekSecured,
  };
}

export interface DayOneGainItem {
  exerciseId: string;
  exerciseName: string;
  firstWeightKg: number;
  bestWeightKg: number;
  deltaWeightKg: number;
  gainPct: number;
  isAssisted: boolean;
}

/**
 * #8 "Seit Tag 1"-Bilanz: Top 3 biggest strength jumps + total sessions & total tons lifted
 */
export function calculateSinceDayOneGains(
  logs: WorkoutLog[],
  exercisesMap: Map<string, Exercise>,
  userBodyweightKg: number = 80,
): {
  totalWorkouts: number;
  totalTons: number;
  topGains: DayOneGainItem[];
} {
  const totalWorkouts = logs.length;
  const totalKg = logs.reduce((sum, l) => sum + l.totalVolumeKg, 0);
  const totalTons = Math.round((totalKg / 1000) * 10) / 10;

  const chronological = [...logs].sort((a, b) => a.finishedAt - b.finishedAt);
  const perExercise = new Map<
    string,
    Array<{ e1Rm: number; weightKg: number; name: string }>
  >();

  for (const log of chronological) {
    for (const entry of log.entries.map(workingEntry)) {
      if (entry.sets.length === 0) continue;
      const ex = exercisesMap.get(entry.exerciseId);
      if (ex?.isTimeBased) continue;
      const isAssisted = ex?.weightUnit === 'assisted';
      const w = isAssisted
        ? Math.min(...entry.sets.map((s) => s.weightKg))
        : Math.max(...entry.sets.map((s) => s.weightKg));
      const e1 =
        entry.bestE1Rm ||
        Math.max(
          0,
          ...entry.sets.map((s) =>
            calculateE1Rm(s.weightKg, s.reps, {
              weightUnit: ex?.weightUnit,
              userBodyweightKg,
              bodyweightFactor: ex?.bodyweightFactor,
              isTimeBased: ex?.isTimeBased,
            }),
          ),
        );
      if (e1 <= 0) continue;
      const arr = perExercise.get(entry.exerciseId) ?? [];
      arr.push({ e1Rm: e1, weightKg: w, name: ex?.name ?? entry.exerciseName });
      perExercise.set(entry.exerciseId, arr);
    }
  }

  const gains: DayOneGainItem[] = [];
  for (const [exerciseId, list] of perExercise.entries()) {
    if (list.length < 2) continue;
    const ex = exercisesMap.get(exerciseId);
    const isAssisted = ex?.weightUnit === 'assisted';
    const first = list[0];
    const best = list.reduce((b, cur) => (cur.e1Rm > b.e1Rm ? cur : b), list[0]);
    const gainPct = Math.round(((best.e1Rm - first.e1Rm) / first.e1Rm) * 100);
    if (gainPct <= 0) continue;

    const deltaWeightKg = isAssisted
      ? Math.round((first.weightKg - best.weightKg) * 100) / 100
      : Math.round((best.weightKg - first.weightKg) * 100) / 100;

    gains.push({
      exerciseId,
      exerciseName: best.name,
      firstWeightKg: first.weightKg,
      bestWeightKg: best.weightKg,
      deltaWeightKg,
      gainPct,
      isAssisted,
    });
  }

  const topGains = gains.sort((a, b) => b.gainPct - a.gainPct).slice(0, 3);
  return { totalWorkouts, totalTons, topGains };
}

export interface TodayMission {
  exerciseId: string;
  exerciseName: string;
  tag: string;
  detail: string;
  accent: 'green' | 'blue' | 'cyan';
}

/**
 * Top 1-2 closest progression targets for the upcoming workout (deduplicated per exerciseId)
 */
export function getTodayTargetsInReach(params: {
  profileId?: string;
  planId?: string;
  planProgressionDefaults?: PlanProgressionDefaults;
  sessionMode?: SessionMode;
  comebackMode?: boolean;
  deloadMode?: boolean;
  template: WorkoutTemplate;
  logs: WorkoutLog[];
  exercisesMap: Map<string, Exercise>;
  userBodyweightKg?: number;
  female?: boolean;
  bodyForm?: CalibrationProfile;
  lang?: 'de' | 'en';
  displayUnit?: MassUnit;
}): TodayMission[] {
  const {
    template,
    logs,
    exercisesMap,
    female = false,
    bodyForm,
    lang = 'de',
    displayUnit = 'kg',
  } = params;
  const profile = resolveCalibrationProfile({ bodyForm, female });
  const userBodyweightKg =
    params.userBodyweightKg !== undefined &&
    Number.isFinite(params.userBodyweightKg) &&
    params.userBodyweightKg > 35
      ? params.userBodyweightKg
      : getReferenceBodyweightKg(profile);
  const isEn = lang === 'en';
  const missions: TodayMission[] = [];
  const seenIds = new Set<string>();

  for (const slot of template.slots) {
    const ex = exercisesMap.get(slot.primaryExerciseId);
    if (!ex || ex.isTimeBased || seenIds.has(ex.id)) continue;
    const { history: { entries: hist, source }, progression: prog } = evaluateExerciseProgression({
      exercise: ex,
      logs,
      slot,
      planDefaults: params.planProgressionDefaults,
      profileId: params.profileId,
      planId: params.planId,
      templateId: template.id,
      sessionMode: params.sessionMode,
      comebackMode: params.comebackMode,
      deloadMode: params.deloadMode,
      userBodyweightKg,
      female,
      bodyForm: profile,
      lang,
      displayUnit,
    });
    if (!hist.length || source === 'legacy' || params.comebackMode || params.deloadMode) continue;

    if (prog.status === 'increase_weight' && prog.badgeText) {
      seenIds.add(ex.id);
      const detail =
        prog.reason === 'linear_hit'
          ? isEn ? 'Linear target met' : 'Lineares Ziel erreicht'
          : prog.reason === 'rir_easy'
            ? isEn ? 'High RIR reserve' : 'Hohe Reserve (RIR)'
            : prog.strategy === 'percent_1rm'
              ? isEn ? '%1RM load target' : '%1RM-Ziel'
              : isEn ? 'Rep target reached' : 'Wdh.-Ziel erreicht';
      missions.push({
        exerciseId: ex.id,
        exerciseName: ex.name,
        tag: prog.strategy === 'percent_1rm' ? prog.badgeText : `↑ ${prog.badgeText}`,
        detail,
        accent: 'green',
      });
      continue;
    }

    const latest = hist[0];
    const bestSet = latest.sets[0];
    if (bestSet) {
      const level = evaluateStrengthLevel({
        exercise: ex,
        weightKg: bestSet.weightKg,
        reps: bestSet.reps,
        e1RmOverride: latest.bestE1Rm,
        userBodyweightKg,
        female,
        bodyForm: profile,
        lang,
        displayUnit,
      });
      if (level.nextTier && level.deltaReps !== null && level.deltaReps <= 3) {
        const nextLabel = tierDisplayName(level.nextTier, isEn);
        seenIds.add(ex.id);
        missions.push({
          exerciseId: ex.id,
          exerciseName: ex.name,
          tag: isEn ? `Almost ${nextLabel}` : `Fast ${nextLabel}`,
          detail: isEn
            ? `+${level.deltaReps} ${level.deltaReps === 1 ? 'rep' : 'reps'} to ${nextLabel}`
            : `Noch +${level.deltaReps} Wdh. bis ${nextLabel}`,
          accent: 'cyan',
        });
      }
    }
  }

  return missions.slice(0, 2);
}

/**
 * #10 Comparison with previous session of the same template + newly green weekly volume zones
 */
export function compareWithPreviousTemplateSession(params: {
  currentLog: WorkoutLog;
  previousLogs: WorkoutLog[];
  exercisesMap: Map<string, Exercise>;
}): {
  volumeDeltaKg: number | null;
  volumeDeltaPct: number | null;
  newlyGreenMuscles: string[];
} {
  const { currentLog, previousLogs, exercisesMap } = params;

  const prevSame = [...previousLogs]
    .filter(
      (l) => l.id !== currentLog.id && l.templateId === currentLog.templateId,
    )
    .sort((a, b) => b.finishedAt - a.finishedAt)[0];

  let volumeDeltaKg: number | null = null;
  let volumeDeltaPct: number | null = null;
  if (prevSame && prevSame.totalVolumeKg > 0) {
    volumeDeltaKg = currentLog.totalVolumeKg - prevSame.totalVolumeKg;
    volumeDeltaPct = Math.round(
      (volumeDeltaKg / prevSame.totalVolumeKg) * 100,
    );
  }

  const beforeVol = calculateWeeklyMuscleVolume(
    previousLogs.filter((l) => l.id !== currentLog.id),
    exercisesMap,
    currentLog.finishedAt,
  );
  const afterVol = calculateWeeklyMuscleVolume(
    [...previousLogs.filter((l) => l.id !== currentLog.id), currentLog],
    exercisesMap,
    currentLog.finishedAt,
  );

  const newlyGreenMuscles: string[] = [];
  for (let i = 0; i < afterVol.length; i++) {
    const beforePct =
      (beforeVol[i].completedSets / Math.max(1, beforeVol[i].targetSets)) * 100;
    const afterPct =
      (afterVol[i].completedSets / Math.max(1, afterVol[i].targetSets)) * 100;
    if (beforePct < 80 && afterPct >= 80) {
      newlyGreenMuscles.push(afterVol[i].label);
    }
  }

  return { volumeDeltaKg, volumeDeltaPct, newlyGreenMuscles };
}

export { getStrengthTierFact } from '../../shared/atlas/strengthFacts';
