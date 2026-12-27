import { workingEntry, feedbackOf } from './setDetails';
import type {
  BodyMetric,
  Exercise,
  MuscleGroup,
  WorkoutLog,
  WorkoutTemplate,
} from '../types/training';
import type { WeeklyScheduleResult } from './schedule';
import { computeTemplateMuscleOverlap, toLocalDateKey } from './schedule';
import { calculateE1Rm } from './progression';
import { localizeExerciseName } from '../i18n/catalog';

export type CoachInsightKind =
  | 'recovery_guard'
  | 'deload'
  | 'plateau'
  | 'symmetry'
  | 'strength_win';

export interface CoachInsight {
  kind: CoachInsightKind;
  headline: string;
  body: string;
  /** Deterministischer Aktions-Typ; HomeView mappt ihn auf eine 1-Tap-Aktion. */
  action?: 'swap' | 'low_sleep' | 'open_plan';
  actionLabel?: string;
  suggestedTemplateId?: string;
}

function dateKeyToDayIndex(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

const COOLDOWN_KEY = 'coach-insight-cooldown';
let memoryCooldown: { until: number; seen: string[] } = { until: 0, seen: [] };

function hoursSinceLastOfLatest(latest: WorkoutLog, nowMs: number): number {
  return (nowMs - latest.finishedAt) / 3600000;
}

function bigMuscleGroup(m: MuscleGroup): string {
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
    case 'quads':
      return 'quads';
    case 'hamstrings':
      return 'hamstrings';
    default:
      return m;
  }
}

function readCooldown(): { until: number; seen: string[] } {
  try {
    const stored = localStorage.getItem(COOLDOWN_KEY);
    if (!stored) return memoryCooldown;
    const raw = JSON.parse(stored);
    return { until: raw.until ?? 0, seen: raw.seen ?? [] };
  } catch {
    return memoryCooldown;
  }
}

function writeCooldown(until: number, seen: string[]) {
  memoryCooldown = { until, seen: [...seen] };
  try {
    localStorage.setItem(COOLDOWN_KEY, JSON.stringify({ until, seen }));
  } catch {
    /* session-only fallback via memoryCooldown */
  }
}

export function resetCoachInsightCooldown(): void {
  memoryCooldown = { until: 0, seen: [] };
  try {
    localStorage.removeItem(COOLDOWN_KEY);
  } catch {
    /* ignore */
  }
}

export function evaluateCoachInsight(params: {
  logs: WorkoutLog[];
  templates: WorkoutTemplate[];
  exercisesMap: Map<string, Exercise>;
  schedule: WeeklyScheduleResult;
  bodyMetrics: BodyMetric[];
  nowMs?: number;
  dismissedMap?: Record<string, number>;
  lang?: 'de' | 'en';
}): CoachInsight | null {
  const {
    logs,
    templates,
    exercisesMap,
    schedule,
    nowMs = Date.now(),
    dismissedMap = {},
    lang = 'de',
  } = params;

  const isEn = lang === 'en';

  // Kein Impuls, wenn zuletzt weggewischt und Cooldown aktiv ist (3–7 Tage).
  const cd = readCooldown();
  if (cd.until > nowMs) return null;

  // ---- Regel 1: Regenerations-Wächter ----
  const sorted = [...logs].sort((a, b) => a.finishedAt - b.finishedAt);
  const byDay = new Map<string, WorkoutLog[]>();
  for (const log of sorted) {
    const key = toLocalDateKey(new Date(log.finishedAt));
    const arr = byDay.get(key) ?? [];
    arr.push(log);
    byDay.set(key, arr);
  }
  const consecutive = (() => {
    const todayIdx = dateKeyToDayIndex(toLocalDateKey(new Date(nowMs)));
    const daySet = new Set<number>();
    for (const key of byDay.keys()) {
      const idx = dateKeyToDayIndex(key);
      if (idx <= todayIdx) daySet.add(idx);
    }
    const anchor = daySet.has(todayIdx)
      ? todayIdx
      : daySet.has(todayIdx - 1)
        ? todayIdx - 1
        : null;
    if (anchor === null) return 0;
    let run = 0;
    let cursor = anchor;
    while (daySet.has(cursor)) {
      run += 1;
      cursor -= 1;
    }
    return run;
  })();

  const latest = sorted[sorted.length - 1];
  const lastTpl = templates.find((t) => t.id === latest?.templateId);
  const currentTargetId =
    schedule.dueTemplate?.id ??
    schedule.nextUpcomingTemplate?.id ??
    schedule.templateQueue[0];
  const nextTpl = templates.find(
    (t) =>
      t.id !== latest?.templateId &&
      !computeTemplateMuscleOverlap(lastTpl, t, exercisesMap).conflict,
  );
  const swapTpl = templates.find(
    (t) =>
      t.id !== latest?.templateId &&
      t.id !== currentTargetId &&
      !computeTemplateMuscleOverlap(lastTpl, t, exercisesMap).conflict,
  );

  const hoursSinceLatest = latest ? hoursSinceLastOfLatest(latest, nowMs) : Infinity;
  const muscleConflictUnder42h =
    Boolean(latest) &&
    hoursSinceLatest >= 2 &&
    hoursSinceLatest < 42 &&
    nextTpl === undefined;

  if (consecutive >= 4 || muscleConflictUnder42h) {
    const bodyText =
      consecutive >= 4
        ? isEn
          ? `${consecutive} training days in a row. Muscles rebuild during rest. Swapping or taking a rest day pays off today.`
          : `${consecutive} Trainingstage am Stück. Muskeln bauen in der Pause auf. Ein Ruhetag oder Tausch zahlt sich heute aus.`
        : isEn
          ? 'Overlapping muscles were trained under 42h ago. Resting or shifting today gives you noticeably better strength.'
          : 'Gleiche Muskelgruppen vor unter 42 Std. trainiert. Ein Ruhetag oder Verschieben gibt dir spürbar mehr Kraft.';
    const insight: CoachInsight = {
      kind: 'recovery_guard',
      headline: isEn ? 'Time to recover' : 'Pause einplanen',
      body: bodyText,
      action: swapTpl ? 'swap' : 'open_plan',
      actionLabel: isEn ? (swapTpl ? 'Swap' : 'Plan') : swapTpl ? 'Tauschen' : 'Plan',
      suggestedTemplateId: swapTpl?.id,
    };
    if (dismissedMap[insight.kind]) return null;
    return insight;
  }

  // ---- Regel 2: Ermüdungs-/Deload-Hinweis (Bell et al.) ----
  const recent14 = sorted.filter((l) => l.finishedAt >= nowMs - 14 * 86400000);
  const limitSets = recent14
    .flatMap((l) => l.entries.map(workingEntry))
    .flatMap((e) => e.sets)
    .filter((s) => feedbackOf(s) === 'limit').length;
  const totalSets = recent14
    .flatMap((l) => l.entries.map(workingEntry))
    .flatMap((e) => e.sets).length;
  const limitRatio = totalSets > 0 ? limitSets / totalSets : 0;

  const regressions: string[] = [];
  const pctByEx = new Map<string, Array<{ ts: number; e1: number }>>();
  for (const log of sorted) {
    for (const entry of log.entries.map(workingEntry)) {
      const ex = exercisesMap.get(entry.exerciseId);
      if (ex?.isTimeBased) continue;
      const e1 = entry.bestE1Rm || Math.max(
        0,
        ...entry.sets.map((s) =>
          calculateE1Rm(s.weightKg, s.reps, {
            weightUnit: ex?.weightUnit,
            bodyweightFactor: ex?.bodyweightFactor,
            isTimeBased: ex?.isTimeBased,
          }),
        ),
      );
      if (e1 > 0) {
        const list = pctByEx.get(entry.exerciseId) ?? [];
        list.push({ ts: log.finishedAt, e1 });
        pctByEx.set(entry.exerciseId, list);
      }
    }
  }
  for (const [id, list] of pctByEx) {
    if (list.length < 2) continue;
    const twoWeeksAgo = nowMs - 14 * 86400000;
    const recent = list.filter((p) => p.ts >= twoWeeksAgo);
    const before = list.filter((p) => p.ts < twoWeeksAgo);
    if (!recent.length || !before.length) continue;
    const beforeBest = Math.max(...before.map((p) => p.e1));
    const recentBest = Math.max(...recent.map((p) => p.e1));
    if (recentBest < beforeBest * 0.95) regressions.push(id);
  }

  if (limitRatio >= 0.4 || regressions.length >= 2) {
    const insight: CoachInsight = {
      kind: 'deload',
      headline: isEn ? 'High fatigue' : 'Hohe Ermüdung',
      body: isEn
        ? 'Many recent sets hit the limit or dipped slightly. A lighter session with reduced volume will restore momentum.'
        : 'Zuletzt waren viele Sätze am Limit oder leicht rückläufig. Eine ruhigere Einheit mit weniger Sätzen bringt die Kraft zurück.',
      action: 'low_sleep',
      actionLabel: isEn ? 'Low sleep' : 'Wenig Schlaf',
    };
    if (dismissedMap[insight.kind]) return null;
    return insight;
  }

  // ---- Regel 3: Plateau-Coach ----
  const threeWeeksAgo = nowMs - 21 * 86400000;
  const plateauCandidates: string[] = [];
  for (const id of pctByEx.keys()) {
    const ex = exercisesMap.get(id);
    if (!ex) continue;
    const list = pctByEx.get(id)!;
    const normalSessions = list.filter((p) => p.ts >= threeWeeksAgo);
    if (normalSessions.length >= 3) {
      const sortedAsc = [...list].sort((a, b) => a.ts - b.ts);
      const lastThree = sortedAsc.slice(-3);
      const maxE1 = Math.max(...lastThree.map((p) => p.e1));
      const minE1 = Math.min(...lastThree.map((p) => p.e1));
      if (maxE1 - minE1 < 1.0) plateauCandidates.push(id);
    }
  }
  if (plateauCandidates.length > 0) {
    const exId = plateauCandidates[0];
    const rawName = exercisesMap.get(exId)?.name ?? (isEn ? 'An exercise' : 'Eine Übung');
    const exName = localizeExerciseName(exId, rawName, lang);
    const insight: CoachInsight = {
      kind: 'plateau',
      headline: isEn ? 'Break the plateau' : 'Plateau lösen',
      body: isEn
        ? `${exName} has held steady for 3 sessions. Aim for one extra rep next time or check your rest and setup.`
        : `${exName} bewegt sich seit 3 Einheiten kaum. Peile beim nächsten Mal eine einzelne Wiederholung mehr an oder prüfe Pause und Technik.`,
    };
    if (!dismissedMap[insight.kind]) return insight;
  }

  // ---- Regel 4: 28-Tage-Symmetrie (0.5× fractional) ----
  const twentyEightAgo = nowMs - 28 * 86400000;
  const load = new Map<string, { push: number; pull: number }>();
  for (const log of sorted) {
    if (log.finishedAt < twentyEightAgo) continue;
    for (const entry of log.entries.map(workingEntry)) {
      const ex = exercisesMap.get(entry.exerciseId);
      if (!ex) continue;
      const prim = bigMuscleGroup(ex.primaryMuscle);
      const eff = entry.sets.reduce((sum, s) => sum + (feedbackOf(s) === 'limit' ? 0.5 : 1), 0);
      const g = load.get(entry.exerciseId) ?? { push: 0, pull: 0 };
      if (['chest', 'shoulders', 'triceps', 'quads'].includes(prim)) g.push += eff;
      else if (['back', 'biceps', 'hamstrings', 'glutes'].includes(prim)) g.pull += eff;
      load.set(entry.exerciseId, g);
    }
  }
  let push28 = 0;
  let pull28 = 0;
  for (const g of load.values()) {
    push28 += g.push;
    pull28 += g.pull;
  }
  const ratio28 = push28 > 0 && pull28 > 0 ? push28 / pull28 : 1;
  if ((push28 >= 6 && pull28 >= 6) && (ratio28 > 1.8 || ratio28 < 0.55)) {
    const insight: CoachInsight = {
      kind: 'symmetry',
      headline: isEn ? 'Push & pull balance' : 'Druck & Zug ausgleichen',
      body: isEn
        ? `Your 28-day push-to-pull ratio sits at ${ratio28.toFixed(1)}:1. A bit more ${ratio28 > 1 ? 'pulling' : 'pushing'} work keeps shoulders and posture balanced.`
        : `Dein Verhältnis von Drücken zu Ziehen liegt über 28 Tage bei ${ratio28.toFixed(1)}:1. Etwas mehr ${ratio28 > 1 ? 'Ziehen' : 'Drücken'} hält Schultern und Haltung im Gleichgewicht.`,
      action: 'open_plan',
      actionLabel: isEn ? 'Plan' : 'Plan',
    };
    if (!dismissedMap[insight.kind]) return insight;
  }

  // ---- Regel 5: Positives Kraft-Plus (faktenbasiert) ----
  const fourWeeksAgo = nowMs - 28 * 86400000;
  const winners: string[] = [];
  for (const id of pctByEx.keys()) {
    const list = pctByEx.get(id)!;
    const recent = list.filter((p) => p.ts >= fourWeeksAgo);
    const before = list.filter((p) => p.ts < fourWeeksAgo);
    if (!recent.length || !before.length) continue;
    const beforeBest = Math.max(...before.map((p) => p.e1));
    const recentBest = Math.max(...recent.map((p) => p.e1));
    if (beforeBest > 0 && recentBest >= beforeBest * 1.05) winners.push(id);
  }
  if (winners.length > 0) {
    const winId = winners[0];
    const rawName = exercisesMap.get(winId)?.name ?? (isEn ? 'A lift' : 'Eine Übung');
    const exName = localizeExerciseName(winId, rawName, lang);
    const insight: CoachInsight = {
      kind: 'strength_win',
      headline: isEn ? 'Steady strength gain' : 'Spürbarer Kraftzuwachs',
      body: isEn
        ? `${exName} has climbed steadily over the past few weeks. Clean, measurable progress.`
        : `${exName} legt seit mehreren Wochen konstant zu. Saubere, messbare Entwicklung.`,
    };
    if (!dismissedMap[insight.kind]) return insight;
  }

  return null;
}

export function dismissCoachInsight(kind: CoachInsightKind, nowMs: number = Date.now()) {
  const cd = readCooldown();
  const until = nowMs + (3 + Math.floor(Math.random() * 5)) * 86400000;
  writeCooldown(until, [...cd.seen, kind]);
}

export function isInsightOnCooldown(nowMs: number = Date.now()): boolean {
  return readCooldown().until > nowMs;
}