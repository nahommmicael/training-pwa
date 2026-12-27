import type {
  Exercise,
  MuscleGroup,
  WeeklyPlanOverride,
  WorkoutLog,
  WorkoutTemplate,
} from '../types/training';

export type DayScheduleStatus =
  | 'completed'
  | 'due_today'
  | 'planned'
  | 'rest'
  | 'postponed';

export interface ScheduledWeekDay {
  dayIndex: number; // 0 = Mo .. 6 = So
  weekday: number; // JS getDay(): 0 = So, 1 = Mo .. 6 = Sa
  shortLabel: string;
  longLabel: string;
  dateKey: string;
  dayOfMonth: number;
  isToday: boolean;
  isPast: boolean;
  isForced?: boolean;
  status: DayScheduleStatus;
  templateId?: string;
  templateCode?: string;
  completedTitle?: string;
  completedTemplateId?: string;
  completedVolumeKg?: number;
}

export type TodayMode =
  | 'training_due'
  | 'completed_today'
  | 'rest_day'
  | 'weekend_free';

export interface WeekBalanceSummary {
  totalSessions: number;
  torsoCount: number;
  limbsCount: number;
  isBalanced: boolean;
  hasBackToBackSameCategory: boolean;
  label: string;
  hint: string;
  affectedGroups: string[];
}

export interface WeeklyScheduleResult {
  weekKey: string;
  days: ScheduledWeekDay[];
  todayMode: TodayMode;
  todayKey: string;
  dueTemplate: WorkoutTemplate | null;
  nextUpcomingTemplate: WorkoutTemplate | null;
  nextUpcomingDayLabel: string | null;
  headline: string;
  subline: string;
  canPostponeToday: boolean;
  isPostponedToday: boolean;
  completedThisWeek: number;
  /** Exact count of remaining planned sessions visible in this week's calendar (from today..Sunday) */
  remainingThisWeek: number;
  /** Realistic weekly target accounting for mid-week start or custom 2/3-day week */
  weekTarget: number;
  hasCustomWeekOverride: boolean;
  wasAutoShiftedToToday: boolean;
  templateQueue: string[];
  balance: WeekBalanceSummary;
}

const SHORT_LABELS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const SHORT_LABELS_EN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const LONG_LABELS = [
  'Montag',
  'Dienstag',
  'Mittwoch',
  'Donnerstag',
  'Freitag',
  'Samstag',
  'Sonntag',
];
const LONG_LABELS_EN = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

export const DEFAULT_TRAINING_WEEKDAYS = [1, 2, 4, 5]; // Mo, Di, Do, Fr

/**
 * Generates a compact 2-3 character badge for calendar pills (e.g. "TORSO A" -> "TA",
 * "Ganzkörper B" -> "GB", "Upper A · V-Form" -> "UA", "Push" -> "PU", "Beine & Po" -> "BP").
 */
export function getTemplateShortCode(name?: string | null, customShortCode?: string | null): string {
  const custom = customShortCode?.trim().toUpperCase();
  if (custom) return custom.slice(0, 3);
  const raw = (name ?? '').trim();
  if (!raw) return '•';

  // Strip subtitle after middle dot, dash, or parentheses for clean acronym extraction
  const main = raw.split(/[·–—(]/)[0].trim();
  const upper = main.toUpperCase();
  if (upper.startsWith('TORSO ')) return 'T' + upper.slice(6).trim().slice(0, 2);
  if (upper.startsWith('LIMBS ')) return 'L' + upper.slice(6).trim().slice(0, 2);

  const words = main
    .replace(/[&/+]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  if (words.length >= 2) {
    const first = words[0][0] ?? '';
    const last = words[words.length - 1];
    // If last token is a single letter or number (A, B, C, 1, 2), combine first + last
    if (/^([A-Za-zÄÖÜäöü]|[0-9]{1,2})$/.test(last)) {
      return (first + last).toUpperCase().slice(0, 3);
    }
    return (first + (words[1][0] ?? '')).toUpperCase();
  }

  // Single word (e.g. "Push", "Pull", "Legs", "Upper", "Lower")
  if (upper === 'PULL') return 'PL';
  return upper.slice(0, 2);
}

/** JS getDay() für Sa & So */
export const WEEKEND_WEEKDAYS: readonly number[] = [6, 0];

/** UI-Index Mo..So (0..6) -> JS getDay() (Mo=1..Sa=6, So=0) */
export const weekdayFromMondayIndex = (idx: number): number => (idx + 1) % 7;

export function toggleFreeWeekday(list: number[], weekday: number): number[] {
  const next = list.includes(weekday) ? list.filter((d) => d !== weekday) : [...list, weekday];
  return next.sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
}

export function isWeekendFree(list: number[] | undefined): boolean {
  return !!list && list.length === 2 && list.includes(0) && list.includes(6);
}

export function formatFreeWeekdays(list: number[] | undefined, isEn = false): string {
  if (!list || list.length === 0) return isEn ? 'None' : 'Keine';
  const de = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  const en = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
  return [...list]
    .sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
    .map((d) => (isEn ? en : de)[d])
    .join(' · ');
}

export function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getMondayOfWeek(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function formatGermanFullDate(date: Date): string {
  return date.toLocaleDateString('de-DE', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

export function formatLocalClock(ts: number): string {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatRoundedReadyClock(ts: number): string {
  const stepMs = 15 * 60 * 1000;
  const rounded = Math.ceil(ts / stepMs) * stepMs;
  return formatLocalClock(rounded);
}

export type SplitGroup = 'torso' | 'limbs' | 'push' | 'pull' | 'full';

export type BigMuscleGroup =
  | 'chest'
  | 'back'
  | 'shoulders'
  | 'biceps'
  | 'triceps'
  | 'quads'
  | 'glutes'
  | 'hamstrings'
  | 'adductors'
  | 'abs'
  | 'calves';

const BIG_MUSCLE_LABEL: Record<BigMuscleGroup, string> = {
  chest: 'Brust',
  back: 'Rücken',
  shoulders: 'Schultern',
  biceps: 'Bizeps',
  triceps: 'Trizeps',
  quads: 'Quadrizeps',
  glutes: 'Gesäß',
  hamstrings: 'Beinbeuger',
  adductors: 'Adduktoren',
  abs: 'Bauch',
  calves: 'Waden',
};

const BIG_MUSCLE_LABEL_EN: Record<BigMuscleGroup, string> = {
  chest: 'Chest',
  back: 'Back',
  shoulders: 'Shoulders',
  biceps: 'Biceps',
  triceps: 'Triceps',
  quads: 'Quads',
  glutes: 'Glutes',
  hamstrings: 'Hamstrings',
  adductors: 'Adductors',
  abs: 'Abs',
  calves: 'Calves',
};

// `abs` und `calves` sind bewusst keine harten Folgetags-Blocker.
const MUSCLE_BLOCKERS: BigMuscleGroup[] = [
  'chest',
  'back',
  'shoulders',
  'biceps',
  'triceps',
  'quads',
  'glutes',
  'hamstrings',
  'adductors',
];

function toBigMuscleGroup(m: MuscleGroup): BigMuscleGroup | null {
  switch (m) {
    case 'chest_upper':
    case 'chest':
      return 'chest';
    case 'lats':
    case 'upper_back':
      return 'back';
    case 'side_delts':
    case 'rear_delts':
    case 'front_delts':
      return 'shoulders';
    case 'biceps':
      return 'biceps';
    case 'triceps':
      return 'triceps';
    case 'quads':
      return 'quads';
    case 'glutes':
      return 'glutes';
    case 'hamstrings':
      return 'hamstrings';
    case 'adductors':
      return 'adductors';
    case 'abs':
      return 'abs';
    case 'calves':
      return 'calves';
  }
}

function sumMuscleLoad(
  tpl: WorkoutTemplate | null | undefined,
  exercisesMap: Map<string, Exercise> | undefined,
): Record<BigMuscleGroup, { direct: number; effective: number }> {
  const out = {} as Record<BigMuscleGroup, { direct: number; effective: number }>;
  for (const slot of tpl?.slots ?? []) {
    const ex = exercisesMap?.get(slot.primaryExerciseId);
    const n = slot.targetSets;
    if (!ex) continue;
    const prim = toBigMuscleGroup(ex.primaryMuscle);
    if (prim) {
      const g = out[prim] ?? { direct: 0, effective: 0 };
      g.direct += n;
      g.effective += n;
      out[prim] = g;
    }
    for (const s of ex.secondaryMuscles ?? []) {
      const b = toBigMuscleGroup(s);
      if (b) {
        const g = out[b] ?? { direct: 0, effective: 0 };
        g.effective += n * 0.5;
        out[b] = g;
      }
    }
  }
  return out;
}

export interface TemplateMuscleOverlap {
  conflict: boolean;
  sharedExerciseRatio: number;
  affectedGroups: string[];
}

/**
 * Echte muskelbasierte Kollisionsprüfung: Primärmuskelsätze zählen 1,0×,
 * Sekundärmuskeln 0,5×. `abs`/`calves` sind keine harten Blocker.
 */
export function computeTemplateMuscleOverlap(
  tplA?: WorkoutTemplate | null,
  tplB?: WorkoutTemplate | null,
  exercisesMap?: Map<string, Exercise>,
  lang: 'de' | 'en' = 'de',
): TemplateMuscleOverlap {
  const a = sumMuscleLoad(tplA, exercisesMap);
  const b = sumMuscleLoad(tplB, exercisesMap);
  const labels = lang === 'en' ? BIG_MUSCLE_LABEL_EN : BIG_MUSCLE_LABEL;

  const affectedGroups: string[] = [];
  let conflict = false;
  for (const g of MUSCLE_BLOCKERS) {
    const da = a[g]?.direct ?? 0;
    const db = b[g]?.direct ?? 0;
    const ea = a[g]?.effective ?? 0;
    const eb = b[g]?.effective ?? 0;
    const isArmSynergist = g === 'biceps' || g === 'triceps';
    // Arm-Synergisten blockieren Folgetage nur, wenn BEIDE Einheiten sie direkt trainieren
    // (damit Torso-Rücken/Brust -> Limbs-Arme im Torso/Limbs-Split konfliktfrei bleibt).
    const blocks = isArmSynergist
      ? da >= 2 && db >= 2
      : (da >= 2 && db >= 2) || (ea >= 3 && eb >= 3);
    if (blocks) {
      conflict = true;
      affectedGroups.push(labels[g]);
    }
  }

  let sharedExerciseRatio = 0;
  if (tplA && tplB && tplA.slots.length > 0 && tplB.slots.length > 0) {
    const idsA = new Set(tplA.slots.map((s) => s.primaryExerciseId));
    const shared = tplB.slots.filter((s) => idsA.has(s.primaryExerciseId)).length;
    sharedExerciseRatio = shared / Math.min(tplA.slots.length, tplB.slots.length);
    if (sharedExerciseRatio >= 0.4) conflict = true;
  }

  return { conflict, sharedExerciseRatio, affectedGroups };
}

export function getSplitCategory(templateId: string): 'torso' | 'limbs' {
  const lower = templateId.toLowerCase();
  if (lower.startsWith('limbs') || lower.includes('lower') || lower.includes('legs') || lower.includes('glute') || lower.includes('unter')) {
    return 'limbs';
  }
  return 'torso';
}

export function inferTemplateSplitGroup(
  template?: WorkoutTemplate | null,
  fallbackId?: string,
): SplitGroup {
  const id = (template?.id ?? fallbackId ?? '').toLowerCase();
  if (id.startsWith('torso')) return 'torso';
  if (id.startsWith('limbs')) return 'limbs';

  const text = `${template?.code ?? ''} ${template?.title ?? ''} ${id}`.toLowerCase();
  if (/(ganzkörper|full\s*body|gk\b)/.test(text)) return 'full';
  if (/(unterkörper|lower|beine|legs|glute)/.test(text)) return 'limbs';
  if (/(oberkörper|upper|torso)/.test(text)) return 'torso';
  if (/\bpush\b/.test(text)) return 'push';
  if (/\bpull\b/.test(text)) return 'pull';
  return getSplitCategory(id);
}

export function templatesConflictBackToBack(
  a?: WorkoutTemplate | null,
  b?: WorkoutTemplate | null,
  fallbackIdA?: string,
  fallbackIdB?: string,
  exercisesMap?: Map<string, Exercise>,
): boolean {
  if (!a || !b) return inferTemplateSplitGroup(a, fallbackIdA) === inferTemplateSplitGroup(b, fallbackIdB);
  if (exercisesMap) {
    return computeTemplateMuscleOverlap(a, b, exercisesMap).conflict;
  }
  const groupA = inferTemplateSplitGroup(a, fallbackIdA);
  const groupB = inferTemplateSplitGroup(b, fallbackIdB);
  if (groupA === 'full' || groupB === 'full') return true;
  if (groupA === groupB) return true;
  if (a.slots.length > 0 && b.slots.length > 0) {
    const idsA = new Set(a.slots.map((s) => s.primaryExerciseId));
    const shared = b.slots.filter((s) => idsA.has(s.primaryExerciseId)).length;
    if (shared / Math.min(a.slots.length, b.slots.length) >= 0.4) return true;
  }
  return false;
}

/**
 * Ensures a valid, deduplicated ordered list of all template IDs.
 */
export function normalizeTemplateQueue(
  templates: WorkoutTemplate[],
  templateQueue?: string[],
  nextTemplateId?: string,
): string[] {
  const sorted = [...templates].sort((a, b) => a.order - b.order);
  const validIds = sorted.map((t) => t.id);
  const validSet = new Set(validIds);
  if (validIds.length === 0) return [];

  if (templateQueue && templateQueue.length > 0) {
    const cleaned: string[] = [];
    for (const id of templateQueue) {
      if (validSet.has(id) && !cleaned.includes(id)) {
        cleaned.push(id);
      }
    }
    for (const id of validIds) {
      if (!cleaned.includes(id)) {
        cleaned.push(id);
      }
    }
    return cleaned;
  }

  const startIdx = nextTemplateId ? validIds.indexOf(nextTemplateId) : 0;
  if (startIdx <= 0) return validIds;
  return [...validIds.slice(startIdx), ...validIds.slice(0, startIdx)];
}

/**
 * Split-healing queue reorder:
 * When the user chooses `chosenTemplateId` for today, it moves to index 0,
 * the displaced workout moves directly to index 1 (next training day!),
 * and the rest interleaves Torso <-> Limbs so no workout is ever lost or doubled up!
 */
export function reorderQueueForChoice(
  templates: WorkoutTemplate[],
  currentQueue: string[] | undefined,
  chosenTemplateId: string,
  fallbackNextTemplateId?: string,
): string[] {
  const base = normalizeTemplateQueue(
    templates,
    currentQueue,
    fallbackNextTemplateId,
  );
  if (!base.includes(chosenTemplateId)) return base;

  const rest = base.filter((id) => id !== chosenTemplateId);
  const chosenCat = getSplitCategory(chosenTemplateId);
  const opp = rest.filter((id) => getSplitCategory(id) !== chosenCat);
  const same = rest.filter((id) => getSplitCategory(id) === chosenCat);

  const result: string[] = [chosenTemplateId];
  let wantOpp = true;
  while (opp.length > 0 || same.length > 0) {
    if (wantOpp && opp.length > 0) {
      result.push(opp.shift()!);
    } else if (!wantOpp && same.length > 0) {
      result.push(same.shift()!);
    } else if (opp.length > 0) {
      result.push(opp.shift()!);
    } else if (same.length > 0) {
      result.push(same.shift()!);
    }
    wantOpp = !wantOpp;
  }
  return result;
}

/**
 * Advances the queue cleanly after completing `completedTemplateId`:
 * Ensures the displaced/next workout becomes index 0 and sends the completed one to the back.
 */
export function advanceQueueAfterCompletion(
  templates: WorkoutTemplate[],
  currentQueue: string[] | undefined,
  completedTemplateId: string,
  fallbackNextTemplateId?: string,
): string[] {
  const aligned = reorderQueueForChoice(
    templates,
    currentQueue,
    completedTemplateId,
    fallbackNextTemplateId,
  );
  if (aligned.length <= 1) return aligned;
  return [...aligned.slice(1), aligned[0]];
}

/**
 * Automatically assigns balanced alternating Torso <-> Limbs templates to a list of open dates,
 * taking into account whatever was already completed earlier this week so removing 1 or 2 days
 * NEVER leaves the user with 2x or 3x Leg Day or 2x Upper Body in a row!
 */
export function buildAutoBalancedDayTemplates(params: {
  openDateKeys: string[];
  completedTemplateIdsThisWeek: string[];
  queueIds: string[];
  templates: WorkoutTemplate[];
}): Record<string, string> {
  const { openDateKeys, completedTemplateIdsThisWeek, queueIds, templates } =
    params;
  if (openDateKeys.length === 0 || queueIds.length === 0) return {};

  const sortedDates = [...openDateKeys].sort();
  let startQueue = [...queueIds];

  // If the user already completed workouts earlier this week, ensure the first open day
  // balances the opposite category of the most recent completed workout this week!
  if (completedTemplateIdsThisWeek.length > 0) {
    const lastCompleted =
      completedTemplateIdsThisWeek[completedTemplateIdsThisWeek.length - 1];
    const lastCat = getSplitCategory(lastCompleted);
    const firstOpposite = startQueue.find(
      (id) => getSplitCategory(id) !== lastCat,
    );
    if (firstOpposite && firstOpposite !== startQueue[0]) {
      startQueue = reorderQueueForChoice(templates, startQueue, firstOpposite);
    }
  }

  const assigned: Record<string, string> = {};
  sortedDates.forEach((dateKey, idx) => {
    assigned[dateKey] = startQueue[idx % startQueue.length];
  });
  return assigned;
}

/**
 * Updates one specific day's workout inside the week planner and auto-heals all
 * subsequent days in the same week so Torso <-> Limbs stays cleanly alternating.
 */
export function applyDayTemplateChoiceInWeek(params: {
  targetDateKey: string;
  chosenTemplateId: string;
  openDateKeys: string[];
  currentDayTemplates: Record<string, string>;
  queueIds: string[];
  templates: WorkoutTemplate[];
}): Record<string, string> {
  const {
    targetDateKey,
    chosenTemplateId,
    openDateKeys,
    currentDayTemplates,
    queueIds,
    templates,
  } = params;

  const sortedDates = [...openDateKeys].sort();
  const targetIdx = sortedDates.indexOf(targetDateKey);
  if (targetIdx < 0) return currentDayTemplates;

  const nextMap: Record<string, string> = { ...currentDayTemplates };
  nextMap[targetDateKey] = chosenTemplateId;

  // Auto-heal all days strictly AFTER targetIdx using our split-healing queue
  const healedQueue = reorderQueueForChoice(
    templates,
    queueIds,
    chosenTemplateId,
  );
  // healedQueue[0] is chosenTemplateId; healedQueue[1..3] alternate cleanly after it
  for (let i = targetIdx + 1; i < sortedDates.length; i++) {
    const offset = i - targetIdx;
    nextMap[sortedDates[i]] = healedQueue[offset % healedQueue.length];
  }

  return nextMap;
}

/**
 * Non-destructively moves one scheduled session (`fromDateKey` -> `toDateKey`)
 * within the current week:
 * - Never stacks two sessions onto `toDateKey`: if `toDateKey` already had a session,
 *   that original session is dropped for this week and recorded in `displacedTemplates`.
 * - If the moved session is later moved away from `toDateKey`, the originally displaced
 *   session on `toDateKey` is automatically restored.
 * - Never mutates `completed` or past days, and never alters the base plan.
 */
export function moveSessionInWeek(params: {
  fromDateKey: string;
  toDateKey: string;
  days: ScheduledWeekDay[];
  currentOpenDateKeys: string[];
  currentDayTemplates: Record<string, string>;
  currentDisplacedTemplates?: Record<string, string>;
  fallbackTemplateId?: string;
}): {
  activeDates: string[];
  dayTemplates: Record<string, string>;
  displacedTemplates: Record<string, string>;
  replacedTemplateId?: string;
  restoredTemplateId?: string;
  changed: boolean;
} {
  const {
    fromDateKey,
    toDateKey,
    days,
    currentOpenDateKeys,
    currentDayTemplates,
    currentDisplacedTemplates,
    fallbackTemplateId,
  } = params;

  if (!fromDateKey || !toDateKey || fromDateKey === toDateKey) {
    return {
      activeDates: currentOpenDateKeys,
      dayTemplates: currentDayTemplates,
      displacedTemplates: currentDisplacedTemplates ?? {},
      changed: false,
    };
  }

  const fromDay = days.find((d) => d.dateKey === fromDateKey);
  const toDay = days.find((d) => d.dateKey === toDateKey);
  const openSet = new Set(currentOpenDateKeys);

  if (
    !fromDay ||
    !toDay ||
    !openSet.has(fromDateKey) ||
    fromDay.status === 'completed' ||
    toDay.status === 'completed' ||
    toDay.isPast
  ) {
    return {
      activeDates: currentOpenDateKeys,
      dayTemplates: currentDayTemplates,
      displacedTemplates: currentDisplacedTemplates ?? {},
      changed: false,
    };
  }

  const movedTemplateId =
    currentDayTemplates[fromDateKey] ?? fromDay.templateId ?? fallbackTemplateId;
  const nextDayTemplates: Record<string, string> = { ...currentDayTemplates };
  const nextDisplaced: Record<string, string> = { ...(currentDisplacedTemplates ?? {}) };

  let restoredTemplateId: string | undefined;
  let replacedTemplateId: string | undefined;

  // Source: if this day previously displaced another session, restore that original session!
  if (nextDisplaced[fromDateKey]) {
    const origId = nextDisplaced[fromDateKey];
    openSet.add(fromDateKey);
    nextDayTemplates[fromDateKey] = origId;
    restoredTemplateId = origId;
    delete nextDisplaced[fromDateKey];
  } else {
    openSet.delete(fromDateKey);
    delete nextDayTemplates[fromDateKey];
  }

  // Target: if already occupied, record its original template for this week (without stacking)
  if (openSet.has(toDateKey)) {
    const prevTargetId = nextDayTemplates[toDateKey] ?? toDay.templateId;
    if (prevTargetId && !nextDisplaced[toDateKey]) {
      nextDisplaced[toDateKey] = prevTargetId;
    }
    replacedTemplateId = prevTargetId;
  }

  openSet.add(toDateKey);
  if (movedTemplateId) {
    nextDayTemplates[toDateKey] = movedTemplateId;
  }

  return {
    activeDates: [...openSet].sort(),
    dayTemplates: nextDayTemplates,
    displacedTemplates: nextDisplaced,
    replacedTemplateId,
    restoredTemplateId,
    changed: true,
  };
}

/**
 * Domino-shifts `fromDateKey` to the next day in the week (Mon..Sun),
 * cascading any colliding scheduled workouts forward onto the next available day (including Sat/Sun).
 */
export function applyDominoShiftInWeek(params: {
  fromDateKey: string;
  days: ScheduledWeekDay[];
  currentOpenDateKeys: string[];
  /** JS getDay() (0 = So .. 6 = Sa). undefined = Legacy-Verhalten. */
  preferredFreeWeekdays?: number[];
}): string[] {
  const { fromDateKey, days, currentOpenDateKeys, preferredFreeWeekdays } = params;
  const avoid = preferredFreeWeekdays ? new Set(preferredFreeWeekdays) : null;
  const openSet = new Set(currentOpenDateKeys);
  const startIdx = days.findIndex((d) => d.dateKey === fromDateKey);
  if (startIdx < 0 || !openSet.has(fromDateKey)) {
    return currentOpenDateKeys;
  }

  openSet.delete(fromDateKey);

  // Domino cascade: push a displaced session into the earliest free slot > startIdx (up to Sunday).
  // Pass 1 meidet "bevorzugt frei"-Tage, Pass 2 (Fallback) darf sie nutzen.
  const passes: Array<boolean> = avoid ? [true, false] : [false];
  for (const skipAvoided of passes) {
    let placed = false;
    for (let i = startIdx + 1; i < days.length; i++) {
      const d = days[i];
      if (d.status === 'completed') continue;
      if (skipAvoided && avoid?.has(d.weekday)) continue;
      if (!openSet.has(d.dateKey)) {
        openSet.add(d.dateKey);
        placed = true;
        break;
      }
    }
    if (placed) break;
  }

  return [...openSet].sort();
}

export function autoBalanceWeekSchedule(params: {
  days: ScheduledWeekDay[];
  openDateKeys: string[];
  currentDayTemplates: Record<string, string>;
  queueIds: string[];
  templates: WorkoutTemplate[];
  exercisesMap?: Map<string, Exercise>;
  todayIndex: number;
  preferredFreeWeekdays?: number[];
}): { activeDates: string[]; dayTemplates: Record<string, string>; changed: boolean } {
  const {
    days,
    openDateKeys,
    currentDayTemplates,
    queueIds,
    templates,
    exercisesMap,
    todayIndex,
    preferredFreeWeekdays,
  } = params;

  if (openDateKeys.length < 2) {
    return { activeDates: openDateKeys, dayTemplates: currentDayTemplates, changed: false };
  }

  const templatesById = new Map(templates.map((t) => [t.id, t]));

  // Schritt 1: Konfliktfreie Template-Reihenfolge auf bestehenden Tagen.
  const balancedMap = buildAutoBalancedDayTemplates({
    openDateKeys: openDateKeys,
    completedTemplateIdsThisWeek: days
      .filter((d) => d.status === 'completed' && d.completedTemplateId)
      .map((d) => d.completedTemplateId!),
    queueIds,
    templates,
  });
  const mergedMap = { ...currentDayTemplates };
  for (const [k, v] of Object.entries(balancedMap)) {
    mergedMap[k] = v;
  }

  const sortedDates = [...openDateKeys].sort();
  const hasConflictOnDates = (dateKeys: string[], map: Record<string, string>) => {
    for (let i = 1; i < dateKeys.length; i++) {
      const prevIdx = days.findIndex((d) => d.dateKey === dateKeys[i - 1]);
      const curIdx = days.findIndex((d) => d.dateKey === dateKeys[i]);
      if (curIdx - prevIdx === 1) {
        const a = templatesById.get(map[dateKeys[i - 1]]);
        const b = templatesById.get(map[dateKeys[i]]);
        if (exercisesMap ? computeTemplateMuscleOverlap(a, b, exercisesMap).conflict : templatesConflictBackToBack(a, b)) {
          return true;
        }
      }
    }
    return false;
  };

  if (!hasConflictOnDates(sortedDates, mergedMap)) {
    return {
      activeDates: sortedDates,
      dayTemplates: mergedMap,
      changed: JSON.stringify(mergedMap) !== JSON.stringify(currentDayTemplates),
    };
  }

  // Schritt 2: Folgetags-Kollision -> offene Tage mit maximalem Abstand verteilen.
  const blocked = new Set(days.filter((d) => d.status === 'completed').map((d) => d.dateKey));
  let candidates = days
    .filter((d) => d.dayIndex >= todayIndex && !blocked.has(d.dateKey))
    .map((d) => d.dateKey);

  const targetCount = openDateKeys.length;
  if (candidates.length < targetCount) {
    return { activeDates: openDateKeys, dayTemplates: currentDayTemplates, changed: false };
  }

  const chosen = new Set<string>();
  const todayKey = days[todayIndex]?.dateKey;
  if (todayKey && openDateKeys.includes(todayKey)) {
    chosen.add(todayKey);
  }

  // "Bevorzugt frei": nur auf diese Tage ausweichen, wenn sonst nicht genug Tage frei sind.
  if (preferredFreeWeekdays) {
    const avoidSet = new Set(preferredFreeWeekdays);
    const weekdayByKey = new Map(days.map((d) => [d.dateKey, d.weekday]));
    const nonAvoided = candidates.filter((k) => !avoidSet.has(weekdayByKey.get(k) ?? -1));
    const pool = new Set([...nonAvoided, ...chosen]);
    if (pool.size >= targetCount) candidates = nonAvoided;
  }

  // Abstands-Auswahl: bevorzugt den frühesten Tag mit mind.
  // 1 Ruhetag Abstand (>= 2); sonst den mit dem größten verfügbaren Abstand.
  const idxOf = (key: string) => days.findIndex((d) => d.dateKey === key);
  while (chosen.size < targetCount) {
    let best: string | null = null;
    let bestIsSpaced = false;
    let bestGap = -1;
    for (const c of candidates) {
      if (chosen.has(c)) continue;
      const gap =
        chosen.size === 0
          ? 0
          : Math.min(...[...chosen].map((p) => Math.abs(idxOf(c) - idxOf(p))));
      const spaced = gap >= 2;
      if (spaced && !bestIsSpaced) {
        best = c;
        bestIsSpaced = true;
        bestGap = gap;
      } else if (spaced && bestIsSpaced && best && idxOf(c) < idxOf(best)) {
        best = c;
        bestGap = gap;
      } else if (!spaced && !bestIsSpaced && gap > bestGap) {
        best = c;
        bestGap = gap;
      }
    }
    if (!best) break;
    chosen.add(best);
  }

  if (chosen.size !== targetCount) {
    return { activeDates: openDateKeys, dayTemplates: currentDayTemplates, changed: false };
  }

  const newSortedDates = [
    ...(todayKey && chosen.has(todayKey) ? [todayKey] : []),
    ...[...chosen].filter((d) => d !== todayKey).sort(),
  ];

  const newMap = buildAutoBalancedDayTemplates({
    openDateKeys: newSortedDates,
    completedTemplateIdsThisWeek: days
      .filter((d) => d.status === 'completed' && d.completedTemplateId)
      .map((d) => d.completedTemplateId!),
    queueIds,
    templates,
  });

  if (hasConflictOnDates(newSortedDates, newMap)) {
    return { activeDates: openDateKeys, dayTemplates: currentDayTemplates, changed: false };
  }

  return {
    activeDates: newSortedDates,
    dayTemplates: newMap,
    changed: true,
  };
}

export function evaluateWeekBalance(
  days: ScheduledWeekDay[],
  templatesById?: Map<string, WorkoutTemplate>,
  exercisesMap?: Map<string, Exercise>,
  lang: 'de' | 'en' = 'de',
): WeekBalanceSummary {
  const isEn = lang === 'en';
  const scheduledOrDone = days.filter(
    (d) =>
      (d.status === 'completed' ||
        d.status === 'due_today' ||
        d.status === 'planned') &&
      d.templateId,
  );

  let torsoCount = 0;
  let limbsCount = 0;
  let hasBackToBackSameCategory = false;
  const affectedGroups = new Set<string>();

  for (let i = 0; i < scheduledOrDone.length; i++) {
    const cur = scheduledOrDone[i];
    const curTpl = templatesById?.get(cur.templateId!);
    const cat = getSplitCategory(cur.templateId!);
    if (cat === 'torso') torsoCount += 1;
    else limbsCount += 1;

    if (i > 0) {
      const prev = scheduledOrDone[i - 1];
      const prevTpl = templatesById?.get(prev.templateId!);
      const dayGap = cur.dayIndex - prev.dayIndex;
      if (dayGap <= 1) {
        const overlap = exercisesMap
          ? computeTemplateMuscleOverlap(prevTpl, curTpl, exercisesMap, lang)
          : {
              conflict: templatesConflictBackToBack(prevTpl, curTpl),
              affectedGroups: [] as string[],
            };
        if (overlap.conflict) {
          hasBackToBackSameCategory = true;
          overlap.affectedGroups.forEach((g) => affectedGroups.add(g));
        }
      }
    }
  }

  const totalSessions = scheduledOrDone.length;
  const isBalanced = !hasBackToBackSameCategory;

  const uniqueGroups =
    affectedGroups.size > 0
      ? [...affectedGroups].slice(0, 2).join(' & ') +
        (affectedGroups.size > 2 ? (isEn ? ' etc.' : ' u. a.') : '')
      : isEn
        ? 'Same muscle group'
        : 'Gleiche Muskelgruppe';

  let label = isEn ? `${totalSessions}-day week` : `${totalSessions}-Tage-Woche`;
  if (totalSessions === 0) {
    label = isEn ? 'Recovery week (0 days)' : 'Erholungswoche (0 Tage)';
  }

  let hint = '';
  if (totalSessions === 0) {
    hint = isEn
      ? 'No workouts scheduled for this week.'
      : 'Keine Einheiten für diese Woche eingeplant.';
  } else if (hasBackToBackSameCategory) {
    hint = isEn
      ? `${uniqueGroups} scheduled on consecutive days. Tap “Auto-balance” to space them out.`
      : `${uniqueGroups} an direkten Folgetagen geplant. Tippe auf „Ausbalancieren“, um Pause einzubauen.`;
  } else {
    hint = isEn
      ? 'Evenly spaced across the week with enough recovery.'
      : 'Gleichmäßig über die Woche verteilt, genug Pause pro Muskelgruppe.';
  }

  return {
    totalSessions,
    torsoCount,
    limbsCount,
    isBalanced,
    hasBackToBackSameCategory,
    label,
    hint,
    affectedGroups: affectedGroups.size > 0 ? [...affectedGroups] : [],
  };
}

export function computeWeeklySchedule(params: {
  now?: Date;
  logs: WorkoutLog[];
  templates: WorkoutTemplate[];
  nextTemplateId: string;
  templateQueue?: string[];
  hasCustomQueue?: boolean;
  weeklyOverride?: WeeklyPlanOverride;
  postponedDates?: string[];
  forcedTrainingDates?: string[];
  trainingWeekdays?: number[];
  planStartDateKey?: string;
  exercisesMap?: Map<string, Exercise>;
  /** JS getDay() (0 = So .. 6 = Sa). undefined = Legacy-Verhalten (Wochenende zuletzt). */
  preferredFreeWeekdays?: number[];
  lang?: 'de' | 'en';
}): WeeklyScheduleResult {
  const {
    now = new Date(),
    logs,
    templates,
    nextTemplateId,
    templateQueue,
    hasCustomQueue = false,
    weeklyOverride,
    postponedDates = [],
    forcedTrainingDates = [],
    trainingWeekdays = DEFAULT_TRAINING_WEEKDAYS,
    planStartDateKey,
    exercisesMap,
    preferredFreeWeekdays,
    lang = 'de',
  } = params;
  const isEn = lang === 'en';
  const longLabels = isEn ? LONG_LABELS_EN : LONG_LABELS;
  const displayShorts = isEn ? SHORT_LABELS_EN : SHORT_LABELS;
  const avoidSet = new Set(preferredFreeWeekdays ?? []);
  const hasAvoid = preferredFreeWeekdays !== undefined;
  const avoidIsWeekendOnly =
    !hasAvoid || (avoidSet.size === 2 && avoidSet.has(0) && avoidSet.has(6));

  const monday = getMondayOfWeek(now);
  const mondayKey = toLocalDateKey(monday);
  const todayKey = toLocalDateKey(now);
  const preferredSet = new Set(trainingWeekdays);
  const postponedSet = new Set(postponedDates);
  const forcedSet = new Set(forcedTrainingDates);

  const templatesById = new Map(templates.map((t) => [t.id, t]));

  // Map logs in current week by local dateKey (newest first on same day)
  const logsByDate = new Map<string, WorkoutLog[]>();
  const weekStartMs = monday.getTime();
  const nextMonday = new Date(monday);
  nextMonday.setDate(nextMonday.getDate() + 7);
  nextMonday.setHours(0, 0, 0, 0);
  const weekEndMs = nextMonday.getTime();

  // Only non-cardio-only logs fulfill planned strength slots in the weekly schedule.
  for (const log of logs) {
    const isCardioOnly =
      log.templateId === 'cardio_standalone' ||
      (log.entries.length === 0 && (log.cardioEntries?.length ?? 0) > 0);
    if (isCardioOnly) continue;
    if (log.finishedAt >= weekStartMs && log.finishedAt < weekEndMs) {
      const k = toLocalDateKey(new Date(log.finishedAt));
      const arr = logsByDate.get(k) ?? [];
      arr.push(log);
      logsByDate.set(k, arr);
    }
  }

  const days: ScheduledWeekDay[] = [];
  let todayIdx = 0;

  for (let i = 0; i < 7; i++) {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    const key = toLocalDateKey(d);
    const weekday = d.getDay();
    const isToday = key === todayKey;
    if (isToday) todayIdx = i;

    const dayLogs = logsByDate.get(key);
    const hasLog = Boolean(dayLogs && dayLogs.length > 0);
    const latestDayLog = dayLogs
      ? [...dayLogs].sort((a, b) => b.finishedAt - a.finishedAt)[0]
      : undefined;
    const completedTpl = latestDayLog
      ? templatesById.get(latestDayLog.templateId)
      : undefined;

    days.push({
      dayIndex: i,
      weekday,
      shortLabel: SHORT_LABELS[i],
      longLabel: longLabels[i],
      dateKey: key,
      dayOfMonth: d.getDate(),
      isToday,
      isPast: key < todayKey,
      isForced: forcedSet.has(key),
      status: hasLog
        ? 'completed'
        : postponedSet.has(key)
          ? 'postponed'
          : 'rest',
      templateId: hasLog ? latestDayLog?.templateId : undefined,
      templateCode: hasLog ? completedTpl?.code : undefined,
      completedTitle: latestDayLog?.templateTitle,
      completedTemplateId: latestDayLog?.templateId,
      completedVolumeKg: latestDayLog?.totalVolumeKg,
    });
  }

  // Fresh-start weekday anchor:
  // If user has 0 logs ever and hasn't manually picked a custom queue yet,
  // starting on Thursday/Friday (todayIdx >= 3) naturally opens with TORSO B -> LIMBS B,
  // so Monday next week rolls right into TORSO A -> LIMBS A!
  let effectiveQueueIds = normalizeTemplateQueue(
    templates,
    templateQueue,
    nextTemplateId,
  );
  const isFreshMidWeekSecondHalf =
    logs.length === 0 &&
    !hasCustomQueue &&
    todayIdx >= 3 &&
    effectiveQueueIds.includes('torso_b') &&
    effectiveQueueIds.includes('limbs_b');
  if (isFreshMidWeekSecondHalf) {
    effectiveQueueIds = normalizeTemplateQueue(
      templates,
      ['torso_b', 'limbs_b', 'torso_a', 'limbs_a'],
      'torso_b',
    );
  }

  const completedThisWeekDays = days.filter((d) => d.status === 'completed');
  const completedThisWeek = completedThisWeekDays.length;
  const completedTemplateIdsThisWeek = completedThisWeekDays
    .map((d) => d.completedTemplateId)
    .filter((id): id is string => Boolean(id));

  const activeWeekOverride =
    weeklyOverride && weeklyOverride.weekKey === mondayKey
      ? weeklyOverride
      : null;

  const assignedIndices: number[] = [];
  let assignedTemplateByDate: Record<string, string> = {};

  if (activeWeekOverride) {
    // User explicitly edited this week via "Woche planen"!
    const activeDateSet = new Set(activeWeekOverride.activeDates);
    for (let i = todayIdx; i <= 6; i++) {
      const d = days[i];
      if (d.status !== 'completed' && activeDateSet.has(d.dateKey)) {
        assignedIndices.push(i);
      } else if (d.status === 'postponed') {
        // Override is authoritative for this week
        d.status = 'rest';
      }
    }

    const openDateKeys = assignedIndices.map((idx) => days[idx].dateKey);
    const autoBalanced = buildAutoBalancedDayTemplates({
      openDateKeys,
      completedTemplateIdsThisWeek,
      queueIds: effectiveQueueIds,
      templates,
    });

    const explicitMap = activeWeekOverride.dayTemplates ?? {};
    for (const dateKey of openDateKeys) {
      const explicitId = explicitMap[dateKey];
      assignedTemplateByDate[dateKey] =
        explicitId && templatesById.has(explicitId)
          ? explicitId
          : autoBalanced[dateKey];
    }
  } else {
    // Standard automatic schedule (respecting mid-week onboarding & legacy postponedDates)
    let earliestKnownKey: string | null = planStartDateKey ?? null;
    for (const log of logs) {
      const k = toLocalDateKey(new Date(log.finishedAt));
      if (!earliestKnownKey || k < earliestKnownKey) earliestKnownKey = k;
    }
    for (const p of postponedDates) {
      if (!earliestKnownKey || p < earliestKnownKey) earliestKnownKey = p;
    }
    for (const f of forcedTrainingDates) {
      if (!earliestKnownKey || f < earliestKnownKey) earliestKnownKey = f;
    }

    let weekStartEffectiveIdx = 0;
    if (!earliestKnownKey) {
      weekStartEffectiveIdx = todayIdx;
    } else if (earliestKnownKey < mondayKey) {
      weekStartEffectiveIdx = 0;
    } else {
      const foundIdx = days.findIndex((d) => d.dateKey === earliestKnownKey);
      weekStartEffectiveIdx =
        foundIdx >= 0 ? Math.min(foundIdx, todayIdx) : todayIdx;
    }

    let baseWeekTarget = 0;
    for (let i = weekStartEffectiveIdx; i <= 6; i++) {
      if (preferredSet.has(days[i].weekday)) {
        baseWeekTarget += 1;
      }
    }

    const postponedInWeekCount = days.filter(
      (d) => d.dayIndex >= weekStartEffectiveIdx && d.status === 'postponed',
    ).length;

    // Smart mid-week onboarding fill:
    // If the user starts a fresh plan mid-week (e.g. Thursday on a Mo/Mi/Fr 3x plan)
    // and only 0 or 1 preferred day remains, automatically target a realistic recovery-safe
    // count for the remaining week (e.g. Fr + So = 2x instead of just 1x).
    const fullWeekTarget = Math.min(7, preferredSet.size);
    const daysLeftInWeek = 7 - todayIdx;
    const isFreshMidWeekStart =
      weekStartEffectiveIdx > 0 &&
      completedThisWeek === 0 &&
      postponedInWeekCount === 0;
    if (isFreshMidWeekStart && baseWeekTarget < fullWeekTarget && daysLeftInWeek >= 1) {
      const smartTarget =
        daysLeftInWeek >= 3
          ? Math.min(fullWeekTarget, 2)
          : Math.min(fullWeekTarget, 1);
      if (smartTarget > baseWeekTarget) {
        baseWeekTarget = smartTarget;
      }
    }

    const remainingTargetForWeek = Math.max(0, baseWeekTarget - completedThisWeek);
    const assignedSet = new Set<number>();
    // Bei Frischstart zur Wochenmitte: prüfen, ob die Queue-Templates für die
    // ersten beiden Tage muskulär kollidieren (z. B. Ganzkörper an Do + Fr).
    const queueTemplates = effectiveQueueIds
      .map((id) => templatesById.get(id))
      .filter((t): t is WorkoutTemplate => Boolean(t));
    const nextWouldConflict =
      isFreshMidWeekStart &&
      queueTemplates.length >= 2 &&
      templatesConflictBackToBack(
        queueTemplates[0],
        queueTemplates[1],
        undefined,
        undefined,
        exercisesMap,
      );

    if (remainingTargetForWeek > 0) {
      // Fresh start (e.g. downloading the app & picking a plan on Thursday):
      // always anchor the very first session to TODAY unless the user already trained/postponed today.
      if (
        isFreshMidWeekStart &&
        days[todayIdx].status !== 'completed' &&
        days[todayIdx].status !== 'postponed'
      ) {
        assignedSet.add(todayIdx);
      }

      // Pass 1: Preferred weekdays (today..So) — nur wenn keine direkte Folgetags-Kollision droht.
      if (!nextWouldConflict) {
        for (let i = todayIdx; i <= 6; i++) {
          if (assignedSet.size >= remainingTargetForWeek) break;
          const d = days[i];
          if (
            d.status !== 'completed' &&
            d.status !== 'postponed' &&
            preferredSet.has(d.weekday)
          ) {
            assignedSet.add(i);
          }
        }
      }

      // Pass 2: Open weekdays Mon..Fri (e.g. Wednesday auto-recruit) — "bevorzugt frei" wird gemieden
      if (assignedSet.size < remainingTargetForWeek && !isFreshMidWeekStart) {
        for (let i = todayIdx; i <= 4; i++) {
          if (assignedSet.size >= remainingTargetForWeek) break;
          const d = days[i];
          if (
            d.status !== 'completed' &&
            d.status !== 'postponed' &&
            !assignedSet.has(i) &&
            !avoidSet.has(d.weekday)
          ) {
            assignedSet.add(i);
          }
        }
      }

      // Pass 2b: Smart recovery-spaced fill for fresh mid-week start (e.g. Thu start on Mo/Mi/Fr -> Fr + So)
      if (assignedSet.size < remainingTargetForWeek && isFreshMidWeekStart) {
        // Erst ohne "bevorzugt frei"-Tage, danach (Fallback) mit allen Tagen.
        for (const skipAvoided of hasAvoid ? [true, false] : [false]) {
        while (assignedSet.size < remainingTargetForWeek) {
          let bestIdx = -1;
          let bestMinGap = -1;
          for (let i = todayIdx; i <= 6; i++) {
            const d = days[i];
            if (
              d.status === 'completed' ||
              d.status === 'postponed' ||
              assignedSet.has(i) ||
              (skipAvoided && avoidSet.has(d.weekday))
            ) {
              continue;
            }
            const minGap =
              assignedSet.size === 0
                ? 7 - i // prefer starting sooner (e.g. today/tomorrow) when empty
                : Math.min(...[...assignedSet].map((a) => Math.abs(i - a)));
            if (minGap > bestMinGap) {
              bestMinGap = minGap;
              bestIdx = i;
            }
          }
          if (bestIdx < 0) break;
          assignedSet.add(bestIdx);
        }
        }
      }

      // Pass 3: Domino spillover (Legacy: Sa & So bei Verschiebung; mit "bevorzugt frei": jeder noch freie Tag)
      if (
        assignedSet.size < remainingTargetForWeek &&
        (postponedInWeekCount > 0 || hasAvoid)
      ) {
        for (let i = hasAvoid ? todayIdx : Math.max(todayIdx, 5); i <= 6; i++) {
          if (assignedSet.size >= remainingTargetForWeek) break;
          const d = days[i];
          if (
            d.status !== 'completed' &&
            d.status !== 'postponed' &&
            !assignedSet.has(i)
          ) {
            assignedSet.add(i);
          }
        }
      }
    }

    // Pass 4: Explicit forced training dates
    for (let i = todayIdx; i <= 6; i++) {
      const d = days[i];
      if (d.isForced && d.status !== 'completed' && d.status !== 'postponed') {
        assignedSet.add(i);
      }
    }

    assignedIndices.push(...[...assignedSet].sort((a, b) => a - b));
    const openDateKeys = assignedIndices.map((idx) => days[idx].dateKey);
    assignedTemplateByDate = buildAutoBalancedDayTemplates({
      openDateKeys,
      completedTemplateIdsThisWeek,
      queueIds: effectiveQueueIds,
      templates,
    });
  }

  for (const dayIdx of assignedIndices) {
    const d = days[dayIdx];
    const tplId = assignedTemplateByDate[d.dateKey];
    const tpl = tplId ? templatesById.get(tplId) : undefined;
    d.status = d.isToday ? 'due_today' : 'planned';
    if (tpl) {
      d.templateId = tpl.id;
      d.templateCode = tpl.code;
    }
  }

  const remainingThisWeek = assignedIndices.length;
  const weekTarget = completedThisWeek + remainingThisWeek;

  const todayDay = days[todayIdx];
  const completedToday = todayDay.status === 'completed';
  const isPostponedToday = todayDay.status === 'postponed';
  const wasAutoShiftedToToday =
    !activeWeekOverride &&
    todayDay.status === 'due_today' &&
    !preferredSet.has(todayDay.weekday);

  const dueTemplate =
    todayDay.status === 'due_today' && todayDay.templateId
      ? templatesById.get(todayDay.templateId) ??
        templatesById.get(effectiveQueueIds[0]) ??
        null
      : null;

  const futurePlannedDays = days.filter(
    (d) => d.dayIndex > todayIdx && d.status === 'planned',
  );
  const nextFutureDay = futurePlannedDays[0] ?? null;

  const nextUpcomingTemplate =
    dueTemplate ??
    (nextFutureDay?.templateId
      ? templatesById.get(nextFutureDay.templateId) ??
        templatesById.get(effectiveQueueIds[0]) ??
        null
      : templatesById.get(effectiveQueueIds[0]) ?? null);

  const nextUpcomingDayLabel = nextFutureDay
    ? nextFutureDay.longLabel
    : isEn
      ? 'Monday'
      : 'Montag';

  const plannedDayShorts = assignedIndices.map((idx) => displayShorts[idx]);
  const plannedDaysText =
    plannedDayShorts.length > 0 ? ` (${plannedDayShorts.join(' & ')})` : '';

  const balance = evaluateWeekBalance(days, templatesById, exercisesMap, lang);

  let todayMode: TodayMode;
  let headline = '';
  let subline = '';

  if (completedToday) {
    todayMode = 'completed_today';
    headline = isEn ? 'Done for today' : 'Heute erledigt';
    const latestTodayLog = logsByDate
      .get(todayKey)
      ?.slice()
      .sort((a, b) => b.finishedAt - a.finishedAt)[0];
    const finishedHour = latestTodayLog
      ? new Date(latestTodayLog.finishedAt).getHours()
      : 12;
    const readyTomorrowClock =
      latestTodayLog &&
      nextFutureDay &&
      nextFutureDay.dayIndex === todayIdx + 1 &&
      finishedHour >= 18
        ? formatRoundedReadyClock(latestTodayLog.finishedAt + 18 * 60 * 60 * 1000)
        : null;

    if (remainingThisWeek === 0) {
      const nextCode =
        templatesById.get(effectiveQueueIds[0])?.code ??
        (isEn ? 'your next session' : 'der nächsten Einheit');
      subline = isEn
        ? `Weekly goal ${completedThisWeek}/${Math.max(1, weekTarget)} complete. Back on Monday with ${nextCode}.`
        : `Wochenziel ${completedThisWeek}/${Math.max(1, weekTarget)} erreicht. Am Montag geht es mit ${nextCode} weiter.`;
    } else if (nextFutureDay && readyTomorrowClock) {
      subline = isEn
        ? `Good session. You’ll be fresh again tomorrow from around ${readyTomorrowClock} (${nextFutureDay.templateCode ?? ''}).`
        : `Gute Einheit. Für volle Erholung morgen erst ab ca. ${readyTomorrowClock} Uhr weitermachen (${nextFutureDay.templateCode ?? ''}).`;
    } else if (nextFutureDay) {
      subline = isEn
        ? `Good session. Next up on ${nextFutureDay.longLabel}: ${nextFutureDay.templateCode ?? ''} (${remainingThisWeek} left this week).`
        : `Gute Einheit. Am ${nextFutureDay.longLabel} folgt ${nextFutureDay.templateCode ?? ''} (noch ${remainingThisWeek} ${
            remainingThisWeek === 1 ? 'Einheit' : 'Einheiten'
          } diese Woche).`;
    } else {
      subline = isEn
        ? 'Good session. Take the rest of the day to recover.'
        : 'Gute Einheit. Jetzt in Ruhe erholen.';
    }
  } else if (todayDay.status === 'due_today' && dueTemplate) {
    todayMode = 'training_due';
    headline = isEn ? `Up today: ${dueTemplate.code}` : `Heute dran: ${dueTemplate.code}`;
    if (todayIdx >= 5) {
      subline =
        remainingThisWeek === 1
          ? isEn
            ? 'Last planned session for this week, then time off.'
            : 'Geplante Einheit für heute, danach hast du frei.'
          : isEn
            ? `Planned today · ${remainingThisWeek} sessions left${plannedDaysText}.`
            : `Geplante Einheit heute · noch ${remainingThisWeek} Einheiten offen${plannedDaysText}.`;
    } else if (wasAutoShiftedToToday) {
      subline = isEn
        ? `Moved to today${
            avoidIsWeekendOnly ? ' so your weekend stays free' : ' on an open day'
          } (${remainingThisWeek} ${
            remainingThisWeek === 1 ? 'session' : 'sessions'
          } left${plannedDaysText}).`
        : `Auf heute gelegt${
            avoidIsWeekendOnly ? ', damit dein Wochenende frei bleibt' : ', auf einen freien Tag'
          } (${remainingThisWeek} ${
            remainingThisWeek === 1 ? 'Einheit' : 'Einheiten'
          } geplant${plannedDaysText}).`;
    } else if (remainingThisWeek === 1) {
      subline = isEn
        ? 'Last planned session of the week.'
        : 'Letzte geplante Einheit dieser Woche.';
    } else {
      subline = isEn
        ? `${remainingThisWeek} sessions left this week${plannedDaysText}.`
        : `Noch ${remainingThisWeek} Einheiten diese Woche geplant${plannedDaysText}.`;
    }
  } else if (todayIdx >= 5 && !isPostponedToday) {
    todayMode = 'weekend_free';
    if (completedThisWeek > 0 && remainingThisWeek === 0) {
      headline = isEn
        ? `Weekly goal ${completedThisWeek}/${weekTarget} reached`
        : `Wochenziel ${completedThisWeek}/${weekTarget} erreicht`;
      subline = isEn
        ? avoidIsWeekendOnly
          ? 'Week complete. Enjoy your weekend.'
          : 'Week complete. Enjoy your days off.'
        : avoidIsWeekendOnly
          ? 'Woche komplett. Genieß dein freies Wochenende.'
          : 'Woche komplett. Genieß deine freien Tage.';
    } else if (nextFutureDay) {
      headline = isEn ? 'Free today' : 'Heute frei';
      subline = isEn
        ? `${nextFutureDay.templateCode ?? 'Workout'} is planned for ${nextFutureDay.longLabel}. Adjust anytime in “Plan week”.`
        : `Am ${nextFutureDay.longLabel} folgt ${nextFutureDay.templateCode ?? 'deine Einheit'}. Über „Woche planen“ jederzeit änderbar.`;
    } else {
      headline = isEn
        ? avoidIsWeekendOnly
          ? 'Free weekend'
          : 'Free today'
        : avoidIsWeekendOnly
          ? 'Freies Wochenende'
          : 'Heute frei';
      subline = isEn
        ? `Back on Monday with ${nextUpcomingTemplate?.code ?? 'your plan'}.`
        : `Am Montag geht es mit ${nextUpcomingTemplate?.code ?? 'deinem Plan'} weiter.`;
    }
  } else {
    todayMode = 'rest_day';
    if (isPostponedToday) {
      headline = nextFutureDay
        ? isEn
          ? `Moved to ${nextFutureDay.longLabel}`
          : `Auf ${nextFutureDay.longLabel} verschoben`
        : isEn
          ? 'Moved to next week'
          : 'Auf nächste Woche verschoben';
      if (futurePlannedDays.length >= 2) {
        const firstShift = futurePlannedDays[0];
        const secondShift = futurePlannedDays[1];
        subline = isEn
          ? `${firstShift.templateCode ?? ''} shifts to ${firstShift.longLabel}, ${
              secondShift.templateCode ?? ''
            } to ${secondShift.longLabel}.`
          : `${firstShift.templateCode ?? ''} rutscht auf ${firstShift.longLabel}, ${
              secondShift.templateCode ?? ''
            } auf ${secondShift.longLabel}.`;
      } else if (nextFutureDay) {
        subline = isEn
          ? `Continues on ${nextFutureDay.longLabel} with ${
              nextFutureDay.templateCode ?? 'your plan'
            }.`
          : `Weiter am ${nextFutureDay.longLabel} mit ${
              nextFutureDay.templateCode ?? 'deinem Plan'
            }.`;
      } else {
        subline = isEn
          ? `Back on Monday with ${nextUpcomingTemplate?.code ?? 'your plan'}.`
          : `Am Montag geht es mit ${nextUpcomingTemplate?.code ?? 'deinem Plan'} weiter.`;
      }
    } else {
      headline = isEn ? 'Rest day · Recovery' : 'Ruhetag · Regeneration';
      subline = nextFutureDay
        ? isEn
          ? `Muscles rebuild during rest. Next up on ${nextFutureDay.longLabel}: ${
              nextFutureDay.templateCode ?? 'your plan'
            }.`
          : `Dein Körper baut in der Pause auf. Weiter am ${nextFutureDay.longLabel} mit ${
              nextFutureDay.templateCode ?? 'deinem Plan'
            }.`
        : isEn
          ? `Recovery day. Back on Monday with ${
              nextUpcomingTemplate?.code ?? 'your plan'
            }.`
          : `Erholungstag. Am Montag geht es mit ${
              nextUpcomingTemplate?.code ?? 'deinem Plan'
            } weiter.`;
    }
  }

  const canPostponeToday = todayMode === 'training_due' && !isPostponedToday;

  return {
    weekKey: mondayKey,
    days,
    todayMode,
    todayKey,
    dueTemplate,
    nextUpcomingTemplate,
    nextUpcomingDayLabel,
    headline,
    subline,
    canPostponeToday,
    isPostponedToday,
    completedThisWeek,
    remainingThisWeek,
    weekTarget,
    hasCustomWeekOverride: Boolean(activeWeekOverride),
    wasAutoShiftedToToday,
    templateQueue: effectiveQueueIds,
    balance,
  };
}

export interface TimeRecoveryAdvice {
  kind: 'ready' | 'same_muscle_soon' | 'too_soon_after_session';
  hoursSinceLast?: number;
  lastFinishedClock?: string;
  lastFinishedDayLabel?: string;
  optimalReadyClock?: string;
  headline?: string;
  detail?: string;
  suggestedTemplate?: WorkoutTemplate;
}

/**
 * Evaluates real clock-time recovery since the last completed workout:
 * - Same split category < 42h -> suggests swapping to opposite split (non-blocking)
 * - Any workout < 18h (e.g. trained late evening at 21:00, opening next morning at 09:00)
 *   -> gently indicates optimal time window (finishedAt + 18h) without blocking!
 */
export function checkTimeRecoveryStatus(params: {
  nowMs?: number;
  logs: WorkoutLog[];
  templates: WorkoutTemplate[];
  candidateTemplate: WorkoutTemplate;
  exercisesMap?: Map<string, Exercise>;
  lang?: 'de' | 'en';
  bodyForm?: 'male' | 'female' | 'neutral';
}): TimeRecoveryAdvice {
  const {
    nowMs = Date.now(),
    logs,
    templates,
    candidateTemplate,
    exercisesMap,
    lang = 'de',
    bodyForm,
  } = params;
  const sameMuscleWindowH = bodyForm === 'female' ? 36 : bodyForm === 'neutral' ? 39 : 42;
  const systemicWindowH = bodyForm === 'female' ? 16 : bodyForm === 'neutral' ? 17 : 18;
  const isEn = lang === 'en';
  const strengthLogs = logs.filter(
    (l) =>
      !(
        l.templateId === 'cardio_standalone' ||
        (l.entries.length === 0 && (l.cardioEntries?.length ?? 0) > 0)
      ),
  );
  if (strengthLogs.length === 0) return { kind: 'ready' };

  const latest = [...strengthLogs].sort((a, b) => b.finishedAt - a.finishedAt)[0];
  const hoursSinceLast = (nowMs - latest.finishedAt) / (1000 * 60 * 60);

  if (hoursSinceLast < 2) {
    return { kind: 'ready' };
  }

  const nowDate = new Date(nowMs);
  const lastDate = new Date(latest.finishedAt);
  const todayKey = toLocalDateKey(nowDate);
  const yesterday = new Date(nowDate);
  yesterday.setDate(nowDate.getDate() - 1);
  const yesterdayKey = toLocalDateKey(yesterday);
  const lastKey = toLocalDateKey(lastDate);

  const lastFinishedClock = formatLocalClock(latest.finishedAt);
  const lastFinishedDayLabel =
    lastKey === todayKey
      ? isEn
        ? 'today'
        : 'heute'
      : lastKey === yesterdayKey
        ? isEn
          ? 'yesterday'
          : 'gestern'
        : lastDate.toLocaleDateString(isEn ? 'en-US' : 'de-DE', { weekday: 'long' });
  const roundedHours = Math.max(1, Math.round(hoursSinceLast));

  const lastTpl = templates.find((t) => t.id === latest.templateId) ?? null;
  const candGroup = inferTemplateSplitGroup(candidateTemplate, candidateTemplate.id);
  const sameMuscleConflict = templatesConflictBackToBack(
    lastTpl,
    candidateTemplate,
    latest.templateId,
    candidateTemplate.id,
    exercisesMap,
  );

  // 1. Same muscle group < calibrated recovery window (male 42h, neutral 39h, female 36h)
  if (hoursSinceLast < sameMuscleWindowH && sameMuscleConflict) {
    const sorted = [...templates].sort((a, b) => a.order - b.order);
    const suggestedTemplate = sorted.find(
      (t) =>
        t.id !== candidateTemplate.id &&
        !templatesConflictBackToBack(lastTpl, t, latest.templateId, t.id, exercisesMap),
    );
    const area = isEn
      ? candGroup === 'limbs'
        ? 'Lower body'
        : candGroup === 'push'
          ? 'Push'
          : candGroup === 'pull'
            ? 'Pull'
            : candGroup === 'full'
              ? 'Full body'
              : 'Upper body'
      : candGroup === 'limbs'
        ? 'Unterkörper'
        : candGroup === 'push'
          ? 'Push'
          : candGroup === 'pull'
            ? 'Pull'
            : candGroup === 'full'
              ? 'Ganzkörper'
              : 'Oberkörper';
    return {
      kind: 'same_muscle_soon',
      hoursSinceLast: roundedHours,
      lastFinishedClock,
      lastFinishedDayLabel,
      headline: isEn
        ? `${area} trained just ${roundedHours}h ago`
        : `${area} erst vor ${roundedHours} Std. trainiert`,
      detail: suggestedTemplate
        ? isEn
          ? `Those muscles are still recovering. Switching to ${suggestedTemplate.code} or resting makes more sense today, though you can still start.`
          : `Die Muskulatur erholt sich noch. Sinnvoller wäre heute ${suggestedTemplate.code} oder ein Ruhetag, auch wenn du freiwillig starten kannst.`
        : isEn
          ? 'Those muscles are still recovering. A rest day will do more for you today, though you can still start if needed.'
          : 'Die Muskulatur erholt sich noch. Ein Ruhetag bringt dir heute mehr als die nächste Einheit, starten kannst du bei Bedarf trotzdem.',
      suggestedTemplate,
    };
  }

  // 2. Systemic / CNS recovery < calibrated window (male 18h, neutral 17h, female 16h)
  if (hoursSinceLast < systemicWindowH) {
    const optimalReadyClock = formatRoundedReadyClock(
      latest.finishedAt + systemicWindowH * 60 * 60 * 1000,
    );
    return {
      kind: 'too_soon_after_session',
      hoursSinceLast: roundedHours,
      lastFinishedClock,
      lastFinishedDayLabel,
      optimalReadyClock,
      headline: isEn
        ? `Last workout just ${roundedHours}h ago`
        : `Letzte Einheit erst vor ${roundedHours} Std.`,
      detail: isEn
        ? `Give your body a little more rest: you’ll be fresh again around ${optimalReadyClock}. You can still start now if today’s schedule leaves no other slot.`
        : `Gönn dir noch etwas Erholung: Gegen ${optimalReadyClock} Uhr ist dein Körper wieder frisch. Falls es heute nicht anders passt, kannst du trotzdem starten.`,
    };
  }

  return { kind: 'ready' };
}

export function checkMuscleRecoveryGuard(params: {
  nowMs?: number;
  logs: WorkoutLog[];
  templates: WorkoutTemplate[];
  candidateTemplate: WorkoutTemplate;
  exercisesMap?: Map<string, Exercise>;
  lang?: 'de' | 'en';
  bodyForm?: 'male' | 'female' | 'neutral';
}): {
  shouldSuggestSwap: boolean;
  hoursSinceLast?: number;
  suggestedTemplate?: WorkoutTemplate;
  reason?: string;
} {
  const status = checkTimeRecoveryStatus(params);
  if (status.kind === 'same_muscle_soon' && status.suggestedTemplate) {
    return {
      shouldSuggestSwap: true,
      hoursSinceLast: status.hoursSinceLast,
      suggestedTemplate: status.suggestedTemplate,
      reason: status.detail,
    };
  }
  return { shouldSuggestSwap: false };
}

export function checkComebackBreak(
  logs: WorkoutLog[],
  nowMs: number = Date.now(),
): { isComeback: boolean; daysPaused: number } {
  if (logs.length === 0) return { isComeback: false, daysPaused: 0 };
  const latest = [...logs].sort((a, b) => b.finishedAt - a.finishedAt)[0];
  const daysPaused = Math.floor((nowMs - latest.finishedAt) / (1000 * 60 * 60 * 24));
  return {
    isComeback: daysPaused >= 10,
    daysPaused,
  };
}
