import type {
  Exercise,
  MuscleGroup,
  WorkoutLog,
  WorkoutTemplate,
} from '../types/training';
import {
  calculateE1Rm,
  calculateEffectiveLoadKg,
  computeProgressionTarget,
  formatWeight,
  roundToStep,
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
  color: string;
  bgClass: string;
  textClass: string;
}

export const STRENGTH_TIERS: StrengthTierMeta[] = [
  {
    id: 'beginner',
    index: 0,
    label: 'Einsteiger',
    shortLabel: 'Basis',
    color: '#8E8E93',
    bgClass: 'bg-white/10',
    textClass: 'text-[#AEAEB2]',
  },
  {
    id: 'average',
    index: 1,
    label: 'Durchschnitt',
    shortLabel: 'Normal',
    color: '#0A84FF',
    bgClass: 'bg-[#0A84FF]/15',
    textClass: 'text-[#0A84FF]',
  },
  {
    id: 'intermediate',
    index: 2,
    label: 'Fortgeschritten',
    shortLabel: 'Fortg.',
    color: '#32ADE6',
    bgClass: 'bg-[#32ADE6]/15',
    textClass: 'text-[#5AC8FA]',
  },
  {
    id: 'athletic',
    index: 3,
    label: 'Athletisch',
    shortLabel: 'Stark',
    color: '#30D158',
    bgClass: 'bg-[#30D158]/15',
    textClass: 'text-[#30D158]',
  },
  {
    id: 'elite',
    index: 4,
    label: 'Elite',
    shortLabel: 'Elite',
    color: '#FFD60A',
    bgClass: 'bg-[#FFD60A]/15',
    textClass: 'text-[#FFD60A]',
  },
];

/**
 * Calibrated e1RM thresholds [average, intermediate, athletic, elite] in kg
 * for an 80 kg male lifter on typical Technogym / free-weight stations.
 * Below `average` = Einsteiger.
 */
type TierThresholds = [number, number, number, number];

const EXERCISE_STANDARDS_80KG: Record<string, TierThresholds> = {
  // TORSO A
  incline_chest_press: [45, 65, 85, 110],
  db_incline_press: [18, 26, 36, 46],
  lat_pulldown_wide: [52, 70, 90, 115],
  lat_machine: [52, 72, 92, 115],
  assisted_pullup: [65, 85, 105, 128],
  cable_lateral_raise: [7, 11, 15, 21],
  machine_lateral_raise: [20, 30, 42, 56],
  incline_db_lateral_raise: [7, 11, 16, 22],
  chest_supported_db_row: [18, 26, 35, 46],
  chest_supported_machine_row: [45, 65, 85, 110],
  pec_deck_butterfly: [38, 56, 76, 98],
  cable_fly_mid: [10, 15, 22, 30],

  // LIMBS A
  leg_press_mid: [105, 145, 195, 250],
  hack_squat: [55, 85, 120, 160],
  leg_press_calf_raise: [85, 120, 160, 210],
  standing_calf_raise: [55, 80, 110, 145],
  db_rdl: [20, 28, 38, 50],
  glute_hyperextension: [42, 56, 72, 90],
  seated_leg_curl: [45, 62, 82, 105],
  lying_leg_curl: [38, 54, 72, 92],
  leg_extension: [45, 65, 88, 115],
  goblet_squat: [20, 30, 42, 56],
  overhead_cable_triceps: [20, 30, 42, 55],
  incline_skullcrusher: [10, 15, 21, 28],
  preacher_curl: [26, 36, 48, 62],
  incline_db_curl: [11, 16, 22, 29],
  ab_crunch_machine: [32, 48, 66, 86],
  kneeling_cable_crunch: [32, 48, 66, 86],

  // TORSO B
  horizontal_chest_press: [52, 74, 96, 122],
  flat_db_press: [20, 28, 38, 48],
  assisted_dips: [65, 85, 105, 128],
  seated_cable_row_close: [52, 72, 92, 115],
  one_arm_db_row: [22, 32, 42, 55],
  shoulder_press_machine: [34, 50, 68, 88],
  seated_db_shoulder_press: [15, 22, 30, 40],
  close_grip_pulldown: [54, 72, 92, 115],
  assisted_chinup: [65, 85, 105, 128],
  low_to_high_cable_fly: [8, 13, 19, 26],
  reverse_pec_deck: [26, 38, 52, 68],
  face_pulls: [22, 32, 44, 58],

  // LIMBS B
  leg_press_high: [105, 145, 195, 250],
  smith_squat: [55, 80, 110, 145],
  bulgarian_split_squat: [10, 18, 28, 40],
  single_leg_press: [52, 72, 98, 128],
  hip_adduction_machine: [45, 65, 88, 115],
  cable_triceps_pushdown_rope: [22, 32, 44, 58],
  cable_triceps_vbar: [28, 40, 54, 70],
  bayesian_cable_curl: [8, 13, 19, 26],
  cable_rope_hammer_curl: [22, 32, 44, 58],
  captain_chair_leg_raise: [34, 44, 56, 70],
  reverse_crunch: [34, 44, 56, 70],
};

function getThresholdsForExercise(
  exercise: Exercise,
  userBodyweightKg: number = 80,
): TierThresholds {
  const safeBw = userBodyweightKg > 35 ? userBodyweightKg : 80;
  // Gentle allometric-like bodyweight scaling anchored at 80 kg = 1.0x
  const bwFactor = 0.4 + 0.6 * (safeBw / 80);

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

  return [
    Math.round(base[0] * bwFactor * 10) / 10,
    Math.round(base[1] * bwFactor * 10) / 10,
    Math.round(base[2] * bwFactor * 10) / 10,
    Math.round(base[3] * bwFactor * 10) / 10,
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
}): StrengthLevelResult {
  const {
    exercise,
    weightKg,
    reps,
    e1RmOverride,
    userBodyweightKg = 80,
  } = params;

  const thresholds = getThresholdsForExercise(exercise, userBodyweightKg);
  const [tAvg, tInt, tAth, tEli] = thresholds;

  const e1Rm =
    e1RmOverride !== undefined
      ? e1RmOverride
      : calculateE1Rm(weightKg, reps, {
          weightUnit: exercise.weightUnit,
          userBodyweightKg,
          bodyweightFactor: exercise.bodyweightFactor,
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
  let distanceText = 'Top-Niveau erreicht';

  if (nextTier) {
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
      if (repGap >= 1 && repGap <= 8) {
        deltaReps = repGap;
      }

      const sign = exercise.weightUnit === 'assisted' ? '-' : '+';
      const unitHint = exercise.weightUnit === 'assisted' ? ' kg Hilfe' : ' kg';

      if (deltaReps !== null) {
        distanceText = `noch ${sign}${formatWeight(deltaWeightKg)}${unitHint} oder +${deltaReps} Wdh. bis ${nextTier.label}`;
      } else {
        distanceText = `noch ${sign}${formatWeight(deltaWeightKg)}${unitHint} bis ${nextTier.label}`;
      }
    } else {
      distanceText = `Ziel ${nextTier.label}: ${formatWeight(targetE1Rm)} kg e1RM`;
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
  { id: 'chest', label: 'Brust (Fokus Obere)', muscles: ['chest_upper', 'chest'] },
  { id: 'back', label: 'Rücken & V-Form', muscles: ['lats', 'upper_back'] },
  { id: 'shoulders', label: '3D-Schultern', muscles: ['side_delts', 'rear_delts', 'front_delts'] },
  { id: 'arms', label: 'Arme (Bizeps & Trizeps)', muscles: ['biceps', 'triceps'] },
  { id: 'legs_glutes', label: 'Beine & Gesäß', muscles: ['quads', 'glutes', 'hamstrings', 'adductors'] },
  { id: 'core_calves', label: 'Waden & Bauch', muscles: ['calves', 'abs'] },
];

export function calculateMuscleGroupLevels(
  logs: WorkoutLog[],
  exercises: Exercise[],
  userBodyweightKg: number = 80,
): {
  groups: MuscleGroupLevel[];
  overallPct: number;
  overallTier: StrengthTierMeta;
  ratedGroupsCount: number;
} {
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

      const latest = hist[0];
      const first = hist[hist.length - 1];
      const bestSet = latest.sets.reduce(
        (best, s) => {
          const e = calculateE1Rm(s.weightKg, s.reps, {
            weightUnit: ex.weightUnit,
            userBodyweightKg,
            bodyweightFactor: ex.bodyweightFactor,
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
        userBodyweightKg,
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

    const avgPct =
      evaluated.reduce((sum, e) => sum + e.pct, 0) / evaluated.length;
    const topEx = [...evaluated].sort((a, b) => b.pct - a.pct)[0];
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
): {
  streakWeeks: number;
  currentWeekCount: number;
  isCurrentWeekSecured: boolean;
} {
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
  const isCurrentWeekSecured = currentWeekCount >= 3;

  let streakWeeks = isCurrentWeekSecured ? 1 : 0;

  // Walk backwards week by week starting from previous week
  for (let w = 1; w <= 52; w++) {
    const prevMonday = new Date(currentMonday.getTime() - w * 7 * 24 * 60 * 60 * 1000);
    const key = getWeekKey(prevMonday.getTime());
    const count = counts.get(key) ?? 0;
    if (count >= 3) {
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
    for (const entry of log.entries) {
      if (entry.sets.length === 0) continue;
      const ex = exercisesMap.get(entry.exerciseId);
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
  exerciseName: string;
  tag: string;
  detail: string;
  accent: 'green' | 'blue' | 'cyan';
}

/**
 * #6 "Heute in Reichweite": Top 1-2 closest missions for the upcoming workout
 */
export function getTodayTargetsInReach(params: {
  template: WorkoutTemplate;
  logs: WorkoutLog[];
  exercisesMap: Map<string, Exercise>;
  userBodyweightKg?: number;
}): TodayMission[] {
  const { template, logs, exercisesMap, userBodyweightKg = 80 } = params;
  const missions: TodayMission[] = [];

  for (const slot of template.slots) {
    const ex = exercisesMap.get(slot.primaryExerciseId);
    if (!ex) continue;
    const hist = getHistoryForExercise(ex.id, logs);
    if (hist.length === 0) continue;

    const prog = computeProgressionTarget({
      historyNewestFirst: hist,
      targetSets: slot.targetSets,
      minReps: slot.minReps,
      maxReps: slot.maxReps,
      stepKg: ex.stepKg,
      weightUnit: ex.weightUnit,
      defaultStartKg: ex.defaultStartKg,
      userBodyweightKg,
    });

    if (prog.status === 'increase_weight' && prog.badgeText) {
      missions.push({
        exerciseName: ex.name,
        tag: `Aufstieg ${prog.badgeText}`,
        detail: `Heute neues Arbeitsgewicht knacken`,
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
      });
      if (level.nextTier && level.deltaReps !== null && level.deltaReps <= 3) {
        missions.push({
          exerciseName: ex.name,
          tag: `Kurz vor ${level.nextTier.label}`,
          detail: `Nur noch +${level.deltaReps} Wdh. für die nächste Stufe`,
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
