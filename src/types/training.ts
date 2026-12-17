export type MuscleGroup =
  | 'chest_upper'
  | 'chest'
  | 'lats'
  | 'upper_back'
  | 'side_delts'
  | 'rear_delts'
  | 'front_delts'
  | 'biceps'
  | 'triceps'
  | 'quads'
  | 'glutes'
  | 'hamstrings'
  | 'adductors'
  | 'calves'
  | 'abs';

export type WeightUnit = 'total' | 'per_hand' | 'bodyweight_plus' | 'assisted';

export interface EquipmentSetup {
  seat?: string;
  pad?: string;
  cable?: string;
  handle?: string;
  notes?: string;
}

export interface Exercise {
  id: string;
  name: string;
  primaryMuscle: MuscleGroup;
  secondaryMuscles: MuscleGroup[];
  weightUnit: WeightUnit;
  isUnilateral: boolean;
  stepKg: number;
  /** Conservative Day-1 reference weight calibrated to an 80 kg male restarter */
  defaultStartKg?: number;
  /** Minimum meaningful warmup load on this machine/movement */
  minWarmupKg?: number;
  /** Fraction of bodyweight moved (used for bodyweight_plus & assisted effective load) */
  bodyweightFactor?: number;
  cues: string[];
  setup: EquipmentSetup;
  isCustom?: boolean;
}

export interface TemplateSlot {
  slotId: string;
  primaryExerciseId: string;
  alternativeExerciseIds: string[];
  targetSets: number;
  minReps: number;
  maxReps: number;
  restSeconds: number;
  warmupEnabled?: boolean;
  supersetWithNext?: boolean;
  transitionHint?: string;
}

export interface WorkoutTemplate {
  id: string;
  code: string;
  title: string;
  subtitle: string;
  estimatedMinutes: number;
  order: number;
  slots: TemplateSlot[];
}

export type RirFeedback = 'too_easy' | 'optimal' | 'limit';
export type SessionMode = 'normal' | 'low_sleep' | 'express';

export interface ActiveSet {
  id: string;
  weightKg: number;
  reps: number;
  completed: boolean;
  completedAt?: number;
  rir: RirFeedback;
  isWarmup?: boolean;
}

export interface ActiveExerciseState {
  slotId: string;
  exerciseId: string;
  targetSets: number;
  minReps: number;
  maxReps: number;
  restSeconds: number;
  warmupEnabled?: boolean;
  warmupDismissed?: boolean;
  supersetWithNext?: boolean;
  transitionHint?: string;
  sets: ActiveSet[];
}

export interface RestTimerState {
  endsAt: number;
  durationSec: number;
  exerciseName: string;
}

export interface ActiveWorkout {
  id: 'current';
  templateId: string;
  templateTitle: string;
  startedAt: number;
  lowSleepMode: boolean;
  sessionMode?: SessionMode;
  comebackMode?: boolean;
  currentExerciseIndex: number;
  exercises: ActiveExerciseState[];
  restTimer: RestTimerState | null;
}

export interface LoggedSet {
  weightKg: number;
  reps: number;
  rir: RirFeedback;
}

export interface LoggedExerciseEntry {
  exerciseId: string;
  exerciseName: string;
  primaryMuscle: MuscleGroup;
  sets: LoggedSet[];
  bestE1Rm: number;
  isPr: boolean;
}

export interface WorkoutLog {
  id: string;
  templateId: string;
  templateTitle: string;
  startedAt: number;
  finishedAt: number;
  durationSec: number;
  lowSleepMode: boolean;
  sessionMode?: SessionMode;
  totalVolumeKg: number;
  totalSets: number;
  entries: LoggedExerciseEntry[];
}

export interface BodyMetric {
  id: string;
  date: string; // YYYY-MM-DD
  weightKg?: number;
  waistCm?: number;
  steps?: number;
  note?: string;
  createdAt: number;
}

export interface WeeklyPlanOverride {
  /** Local YYYY-MM-DD of that week's Monday */
  weekKey: string;
  /** Active training dateKeys (YYYY-MM-DD) chosen for this week */
  activeDates: string[];
  /** Optional explicit templateId assigned to a specific dateKey in this week */
  dayTemplates?: Record<string, string>;
}

export interface AppSettings {
  id: 'app';
  nextTemplateId: string;
  /** Rotating 4-workout queue (e.g. ['torso_a', 'limbs_a', 'torso_b', 'limbs_b']) */
  templateQueue?: string[];
  /** True once the user explicitly reordered/chose a workout or finished one */
  hasCustomQueue?: boolean;
  /** Local date key (YYYY-MM-DD) when the user started the plan */
  planStartDateKey?: string;
  /** Non-destructive schema calibration stamp for template sets/reps updates */
  planCalibrationVersion?: number;
  soundEnabled: boolean;
  /** Chime volume 0.1..1.0 (default 0.75) */
  soundVolume?: number;
  workoutsSinceBackup: number;
  lastBackupAt?: number;
  installHintDismissed: boolean;
  creatineStartDate?: string;
  trainingWeekdays?: number[];
  /** Per-week flexible planner override (resets automatically next Monday) */
  weeklyOverride?: WeeklyPlanOverride;
  postponedDates?: string[];
  forcedTrainingDates?: string[];
}

export const MUSCLE_LABELS: Record<MuscleGroup, string> = {
  chest_upper: 'Obere Brust',
  chest: 'Brust',
  lats: 'Latissimus (V-Form)',
  upper_back: 'Oberer Rücken',
  side_delts: 'Seitl. Schulter',
  rear_delts: 'Hint. Schulter',
  front_delts: 'Vord. Schulter',
  biceps: 'Bizeps',
  triceps: 'Trizeps',
  quads: 'Oberschenkel vorn',
  glutes: 'Gesäß',
  hamstrings: 'Beinrückseite',
  adductors: 'Adduktoren',
  calves: 'Waden',
  abs: 'Bauch',
};
