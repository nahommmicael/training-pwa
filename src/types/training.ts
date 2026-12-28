import type { SupplementRoutine, TrainingReminderPreferences } from '../engine/reminderPreferences';
import type {
  ActiveCardioEntry,
  CardioEffort,
  CardioIntervalConfig,
  CardioMachineId,
  CardioMetrics,
  CardioMode,
  LoggedCardioEntry,
  PlannedCardioBlock,
} from '../engine/cardio';

export type {
  ActiveCardioEntry,
  CardioEffort,
  CardioIntervalConfig,
  CardioMachineId,
  CardioMetrics,
  CardioMode,
  LoggedCardioEntry,
  PlannedCardioBlock,
};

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
export type EquipmentCategory = 'machine' | 'barbell' | 'dumbbell' | 'cable' | 'bodyweight' | 'band';

export function inferExerciseEquipment(
  ex: Pick<Exercise, 'id' | 'name' | 'weightUnit' | 'equipment'>,
): EquipmentCategory {
  if (ex.equipment) return ex.equipment;
  const hay = `${ex.id} ${ex.name}`.toLowerCase();
  if (hay.includes('band_seated') || hay.includes('band_pull') || hay.includes('widerstandsband') || hay.includes('resistance band')) return 'band';
  // Kabel-Keywords VOR per_hand prüfen (fixt cable_fly_mid, low_to_high_cable_fly)
  if (
    hay.includes('kabel') || hay.includes('cable') || hay.includes('latzug') ||
    hay.includes('pulldown') || hay.includes('face_pull') || hay.includes('bayesian') ||
    hay.includes('seil') || hay.includes('kickback')
  ) {
    return 'cable';
  }
  if (ex.weightUnit === 'per_hand' || hay.includes('kurzhantel') || hay.includes('kh-') || hay.includes('db_') || hay.includes('goblet') || hay.includes('bulgarian')) {
    return 'dumbbell';
  }
  if (hay.includes('barbell') || hay.includes('langhantel') || hay.includes('sz-') || hay.includes('ez_') || hay.includes('smith') || hay.includes('multipresse')) {
    return 'barbell';
  }
  if (ex.weightUnit === 'bodyweight_plus' || hay.includes('körpergewicht') || hay.includes('plank') || hay.includes('push_up') || hay.includes('pull_up') || hay.includes('chin_up') || hay.includes('dip_free') || hay.includes('beinheben') || hay.includes('reverse_crunch') || hay.includes('rückenstrecker')) {
    return 'bodyweight';
  }
  return 'machine';
}

const EQUIPMENT_SEARCH_ALIASES: Record<EquipmentCategory, string[]> = {
  machine: ['maschine', 'gerät', 'machine', 'multipresse', 'smith'],
  barbell: ['langhantel', 'lh', 'sz', 'ez', 'barbell', 'stange'],
  dumbbell: ['kurzhantel', 'kh', 'dumbbell', 'db'],
  cable: ['kabel', 'kabelzug', 'seil', 'cable', 'latzug', 'pulldown'],
  band: ['widerstandsband', 'widerstandsbänder', 'resistance band', 'band'],
  bodyweight: ['körpergewicht', 'eigengewicht', 'bodyweight', 'bw', 'frei'],
};

export function matchesExerciseSearch(
  ex: Pick<Exercise, 'id' | 'name' | 'weightUnit' | 'equipment'>,
  query: string,
  localizedName: string,
  muscleLabel: string,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const equip = inferExerciseEquipment(ex);
  const aliases = EQUIPMENT_SEARCH_ALIASES[equip].join(' ');
  const haystack = `${localizedName} ${ex.name} ${muscleLabel} ${aliases}`.toLowerCase();
  return q
    .split(/\s+/)
    .filter(Boolean)
    .every((token) => haystack.includes(token));
}

export interface EquipmentSetup {
  plateLoaded?: boolean;
  plateBase?: Partial<Record<'kg' | 'lbs', number>>;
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
  equipment?: EquipmentCategory;
  isUnilateral: boolean;
  stepKg: number;
  customWeightStep?: boolean;
  /** Conservative Day-1 reference weight calibrated to an 80 kg male restarter */
  defaultStartKg?: number;
  /** Minimum meaningful warmup load on this machine/movement */
  minWarmupKg?: number;
  /** Fraction of bodyweight moved (used for bodyweight_plus & assisted effective load) */
  bodyweightFactor?: number;
  /** Zeitbasierte Übungen (z. B. Plank) erzeugen keine e1RM-/Tonnage-Werte */
  isTimeBased?: boolean;
  cues: string[];
  setup: EquipmentSetup;
  isCustom?: boolean;
  /** Soft-archived custom exercise (hidden from pickers, preserved for historical logs/PRs) */
  isArchived?: boolean;
  profileId?: string;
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
  /** Optional 1-3 character badge for compact calendar pills (auto-derived if omitted) */
  shortCode?: string;
  title: string;
  subtitle: string;
  estimatedMinutes: number;
  order: number;
  slots: TemplateSlot[];
  cardioBlocks?: PlannedCardioBlock[];
}

export type RirFeedback = 'too_easy' | 'optimal' | 'limit';
export type SessionMode = 'normal' | 'low_sleep' | 'express';

export type SetType = 'normal' | 'warmup' | 'drop' | 'failure';
export interface SetDetails {
  setType?: SetType;
  /** Legacy records used rir for qualitative feedback. New records keep it separate. */
  rir?: number | null | RirFeedback;
  feedback?: RirFeedback;
  isWarmup?: boolean;
}

export interface ActiveSet extends SetDetails {
  id: string;
  weightKg: number;
  reps: number;
  completed: boolean;
  completedAt?: number;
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
  swapEstimateKg?: number;
  checkedWarmups?: Record<string, LoggedSet>;
  supersetWithNext?: boolean;
  transitionHint?: string;
  sets: ActiveSet[];
}

export interface RestTimerState {
  /** Stable across adjustments; absent in workouts saved by earlier versions. */
  instanceId?: string;
  endsAt: number;
  durationSec: number;
  exerciseName: string;
}

export interface ActiveWorkout {
  id: 'current';
  sessionId?: string;
  profileId?: string;
  planId?: string;
  planRevision?: number;
  templateId: string;
  templateTitle: string;
  startedAt: number;
  lowSleepMode: boolean;
  sessionMode?: SessionMode;
  comebackMode?: boolean;
  currentExerciseIndex: number;
  exercises: ActiveExerciseState[];
  cardioEntries?: ActiveCardioEntry[];
  restTimer: RestTimerState | null;
}

export interface LoggedSet extends SetDetails {
  weightKg: number;
  reps: number;
}

export interface LoggedExerciseEntry {
  plannedWorkSets?: number;
  exerciseId: string;
  exerciseName: string;
  primaryMuscle: MuscleGroup;
  sets: LoggedSet[];
  bestE1Rm: number;
  isPr: boolean;
  finishedAt?: number;
  sessionMode?: SessionMode;
  lowSleepMode?: boolean;
  comebackMode?: boolean;
}

export interface WorkoutLog {
  id: string;
  profileId?: string;
  planId?: string;
  planRevision?: number;
  templateId: string;
  templateTitle: string;
  startedAt: number;
  finishedAt: number;
  durationSec: number;
  lowSleepMode: boolean;
  sessionMode?: SessionMode;
  totalVolumeKg: number;
  totalSets: number;
  plannedSets?: number;
  isPartial?: boolean;
  entries: LoggedExerciseEntry[];
  cardioEntries?: LoggedCardioEntry[];
}

export type CircumferenceKey = 'waist' | 'hip' | 'chest' | 'arm' | 'thigh' | 'shoulder';

export const CIRCUMFERENCE_ORDER: readonly CircumferenceKey[] = [
  'waist',
  'hip',
  'chest',
  'arm',
  'thigh',
  'shoulder',
];

export const CIRCUMFERENCE_META: Record<
  CircumferenceKey,
  { label: string; shortLabel: string; tip: string }
> = {
  waist: {
    label: 'Taille / Bauch',
    shortLabel: 'Bauchumfang',
    tip: 'Auf Bauchnabelhöhe, entspannt ausgeatmet, morgens nüchtern.',
  },
  hip: {
    label: 'Hüfte / Po',
    shortLabel: 'Hüfte / Po',
    tip: 'Breiteste Stelle um das Gesäß, Maßband waagerecht und locker.',
  },
  chest: {
    label: 'Brust',
    shortLabel: 'Brust',
    tip: 'Auf Brustwarzenhöhe, aufrecht stehen, ruhig ausatmen.',
  },
  arm: {
    label: 'Oberarm',
    shortLabel: 'Oberarm',
    tip: 'Stärkste Stelle am selben Arm (entspannt oder immer gleich angespannt).',
  },
  thigh: {
    label: 'Oberschenkel',
    shortLabel: 'Oberschenkel',
    tip: 'Immer im gleichen Abstand oberhalb des Knies, Bein locker.',
  },
  shoulder: {
    label: 'Schulter',
    shortLabel: 'Schulter',
    tip: 'Um die breiteste Stelle der seitlichen Schultern, Arme locker.',
  },
};

export interface BodyMetric {
  /** Missing on legacy manual weights. HealthKit samples never belong in this table. */
  source?: 'manual';
  weightMeasuredAt?: number;
  id: string;
  profileId?: string;
  date: string; // YYYY-MM-DD
  weightKg?: number;
  waistCm?: number;
  /** Optional gender-neutral circumference measurements in cm (alle 2–4 Wochen) */
  extraMeasures?: Partial<Record<Exclude<CircumferenceKey, 'waist'>, number>>;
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
  /** Original templateIds displaced for this week when another session moved onto their dateKey */
  displacedTemplates?: Record<string, string>;
}

export interface AppSettings {
  id: 'app';
  activeProfileId?: string;
  /** UI language code (auto-detected from navigator.language if unset) */
  language?: 'de' | 'en';
  /** Preferred display mass unit; all persisted loads remain in kg. */
  weightUnit?: 'kg' | 'lbs';
  supplementRoutine?: SupplementRoutine;
  trainingReminders?: TrainingReminderPreferences;
  nextTemplateId: string;
  /** Active profile-level circumference measures shown in Körperwerte (default: ['waist']) */
  trackedMeasures?: CircumferenceKey[];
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
  /** Tactile haptic feedback across native iOS/Android (default true) */
  hapticsEnabled?: boolean;
  workoutsSinceBackup: number;
  lastBackupAt?: number;
  installHintDismissed: boolean;
  creatineStartDate?: string;
  trainingWeekdays?: number[];
  /** Per-week flexible planner override (resets automatically next Monday) */
  weeklyOverride?: WeeklyPlanOverride;
  postponedDates?: string[];
  forcedTrainingDates?: string[];
  /** "Bevorzugt frei": JS getDay() (0 = So, 1 = Mo .. 6 = Sa) */
  preferredFreeWeekdays?: number[];
}

export interface ProfileAuthState {
  mode: 'local' | 'cloud';
  provider?: 'local' | 'apple' | 'email';
  userId?: string;
  email?: string;
  lastSyncedAt?: number;
}

export interface LocalProfile {
  id: string;
  name: string;
  activePlanId?: string;
  createdAt: number;
  onboardingCompletedAt?: number;
  bodyForm?: 'neutral' | 'male' | 'female';
  auth?: ProfileAuthState;
  workoutsSinceBackup: number;
  lastBackupAt?: number;
  creatineStartDate?: string;
  excludedExerciseIds: string[];
  excludedMovements: string[];
}

export interface PlanScheduleState {
  nextTemplateId: string;
  templateQueue: string[];
  hasCustomQueue?: boolean;
  planStartDateKey?: string;
  trainingWeekdays?: number[];
  weeklyOverride?: WeeklyPlanOverride;
  postponedDates?: string[];
  forcedTrainingDates?: string[];
  /** "Bevorzugt frei": JS getDay() (0 = So, 1 = Mo .. 6 = Sa) */
  preferredFreeWeekdays?: number[];
}

export interface TrainingPlan {
  id: string;
  profileId: string;
  name: string;
  status: 'active' | 'archived';
  revision: number;
  sourceTemplateKey?:
    | 'aesthetic_torso_limbs'
    | 'full_body_ab'
    | 'full_body_abc'
    | 'upper_lower'
    | 'glute_three'
    | 'glute_four'
    | 'home_full_body'
    | 'home_glute_core'
    | 'ppl'
    | 'ppl_ul'
    | 'coach'
    | 'custom';
  sourceTemplateVersion?: number;
  splitRule: 'torso_limbs_standard' | 'free';
  units: WorkoutTemplate[];
  cyclePositionIds: string[];
  scheduleState: PlanScheduleState;
  createdAt: number;
  updatedAt: number;
}

export interface ExercisePreference {
  profileId: string;
  exerciseId: string;
  setup: EquipmentSetup;
  stepKgOverride?: number;
  excluded?: boolean;
  updatedAt: number;
}

export interface BackupV2Payload {
  format: 'training-backup-v2';
  schemaVersion: 2;
  exportedAt: string;
  profile: LocalProfile;
  plans: TrainingPlan[];
  exercisePrefs: ExercisePreference[];
  customExercises: Exercise[];
  workoutLogs: WorkoutLog[];
  bodyMetrics: BodyMetric[];
  activeWorkout?: ActiveWorkout | null;
  settings: Pick<
    AppSettings,
    | 'soundEnabled'
    | 'soundVolume'
    | 'installHintDismissed'
    | 'language'
    | 'hapticsEnabled'
    | 'weightUnit'
    | 'supplementRoutine'
    | 'trainingReminders'
    | 'trackedMeasures'
    | 'preferredFreeWeekdays'
  >;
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
