export const INLINE_HISTORY_LIMIT = 5;
export const HISTORY_SHEET_CHUNK_SIZE = 30;
export const CHART_RANGE_MIN_SESSIONS = 12;
export const CHART_RANGE_MIN_SPAN_DAYS = 90;
export const CHART_MAX_INDIVIDUAL_DOTS = 16;

export type StrengthChartRange = '3m' | '1y' | 'all';

const DAY_MS = 86_400_000;

/**
 * Slices a chronological (oldest-first) exercise session list into the newest-first
 * inline preview capped at `limit` sessions (default: 5).
 */
export function getInlineHistorySlice<T>(
  chronologicalSessions: T[],
  limit: number = INLINE_HISTORY_LIMIT,
): {
  items: T[];
  totalCount: number;
  hasMore: boolean;
} {
  const totalCount = chronologicalSessions.length;
  const newestFirst = [...chronologicalSessions].reverse();
  const items = newestFirst.slice(0, Math.max(0, limit));
  return {
    items,
    totalCount,
    hasMore: totalCount > items.length,
  };
}

export interface MonthSessionGroup<T> {
  key: string;
  label: string;
  items: T[];
}

/**
 * Groups newest-first exercise sessions by calendar Month & Year (e.g. "DEZEMBER 2026" / "DECEMBER 2026").
 */
export function groupSessionsByMonth<T extends { date: number }>(
  newestFirstSessions: T[],
  locale: string = 'de-DE',
): MonthSessionGroup<T>[] {
  const groups: MonthSessionGroup<T>[] = [];
  const byKey = new Map<string, MonthSessionGroup<T>>();
  const formatter = new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
  });

  for (const session of newestFirstSessions) {
    const d = new Date(session.date);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    let group = byKey.get(key);
    if (!group) {
      group = {
        key,
        label: formatter.format(d).toUpperCase(),
        items: [],
      };
      byKey.set(key, group);
      groups.push(group);
    }
    group.items.push(session);
  }

  return groups;
}

/**
 * Returns true when the 1RM chart has enough history to benefit from a range selector
 * (> 12 sessions OR > 90 days between oldest and newest session).
 */
export function shouldShowChartRangeControl(points: Array<{ date: number }>): boolean {
  if (points.length > CHART_RANGE_MIN_SESSIONS) return true;
  if (points.length < 2) return false;
  const spanDays = (points[points.length - 1].date - points[0].date) / DAY_MS;
  return spanDays > CHART_RANGE_MIN_SPAN_DAYS;
}

/**
 * Filters chronological 1RM points by the selected chart range (`3m` = 90d, `1y` = 365d, `all`).
 */
export function filterStrengthSeriesByRange<T extends { date: number }>(
  chronologicalPoints: T[],
  range: StrengthChartRange,
  nowMs: number = Date.now(),
): T[] {
  if (range === 'all' || chronologicalPoints.length === 0) {
    return chronologicalPoints;
  }
  const days = range === '3m' ? 90 : 365;
  const anchorMs = Math.max(nowMs, chronologicalPoints[chronologicalPoints.length - 1].date);
  const cutoff = anchorMs - days * DAY_MS;
  return chronologicalPoints.filter((p) => p.date >= cutoff);
}

/**
 * Individual point circles stay crisp up to 16 points; beyond that, render a calm continuous line.
 */
export function shouldShowIndividualChartDots(pointCount: number): boolean {
  return pointCount <= CHART_MAX_INDIVIDUAL_DOTS;
}

export interface StrengthFocusJumpPlan {
  segment: 'strength';
  dayFilter: 'all';
  strengthQuery: '';
  selectedExerciseId: string;
  pendingFocusExerciseId: string;
}

/**
 * Builds the atomic navigation state needed to jump from a Dashboard PR/lift
 * straight to the Kraft tab with filters cleared and the target card expanded.
 */
export function createStrengthFocusJump(exerciseId: string): StrengthFocusJumpPlan {
  return {
    segment: 'strength',
    dayFilter: 'all',
    strengthQuery: '',
    selectedExerciseId: exerciseId,
    pendingFocusExerciseId: exerciseId,
  };
}

/**
 * Consumes a one-shot `pendingFocusExerciseId` once the Kraft tab is active.
 * Always returns `nextPendingFocusExerciseId: null` once handled so later toggles never re-scroll.
 */
export function consumeStrengthFocusJump(state: {
  segment: 'overview' | 'strength' | 'history';
  pendingFocusExerciseId: string | null;
  visibleExerciseIds: ReadonlyArray<string>;
}): {
  targetExerciseId: string | null;
  nextPendingFocusExerciseId: string | null;
} {
  if (state.segment !== 'strength' || !state.pendingFocusExerciseId) {
    return {
      targetExerciseId: null,
      nextPendingFocusExerciseId: state.pendingFocusExerciseId,
    };
  }
  const found = state.visibleExerciseIds.includes(state.pendingFocusExerciseId);
  return {
    targetExerciseId: found ? state.pendingFocusExerciseId : null,
    nextPendingFocusExerciseId: null,
  };
}

/**
 * Computes the scrollTop inside the active scroll container so the target exercise card
 * lands cleanly below the status bar / top safe-area with calm breathing room.
 */
export function computeScrollTargetTop(params: {
  elementTop: number;
  containerTop: number;
  containerScrollTop: number;
  offsetPx?: number;
}): number {
  const offset = params.offsetPx ?? 24;
  return Math.max(
    0,
    Math.round(params.containerScrollTop + (params.elementTop - params.containerTop) - offset),
  );
}
