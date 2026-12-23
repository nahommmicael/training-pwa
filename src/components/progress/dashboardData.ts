import {
  CIRCUMFERENCE_ORDER,
  type BodyMetric,
  type CircumferenceKey,
  type Exercise,
  type MuscleGroup,
  type WorkoutLog,
} from '../../types/training';

export function readMeasureValue(m: BodyMetric, key: CircumferenceKey): number | undefined {
  const val = key === 'waist' ? m.waistCm : m.extraMeasures?.[key];
  return typeof val === 'number' && val > 0 ? val : undefined;
}
import { toLocalDateKey } from '../../engine/schedule';
import { calculateRolling7DayWeight } from '../../engine/recomp';
import { formatWeight } from '../../engine/progression';
import {
  within,
  spanDays,
  summarize,
  regions,
  type Period,
  type Region,
  type Summary,
} from '../../../shared/atlas/data';

export type LiftSummary = {
  entry: WorkoutLog['entries'][number];
  day: number;
  prev?: { weightKg: number; reps: number };
  deltaLabel: string;
  deltaKind: 'record' | 'plateau' | 'up' | 'down' | 'neutral';
  stallCount: number;
};

export function profileRows<T extends { profileId?: string }>(
  rows: T[],
  profile: string | undefined,
  includeLegacy: boolean,
) {
  return rows.filter((r) => (r.profileId ? r.profileId === profile : includeLegacy));
}
export function dayNumber(date: string) {
  return Date.parse(date + 'T00:00:00Z') / 86400000;
}
export function dateLabel(day: number) {
  return new Date(day * 86400000).toLocaleDateString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'UTC',
  });
}
export const localDay = (ts: number) => dayNumber(toLocalDateKey(new Date(ts)));
function region(id: MuscleGroup): Region | undefined {
  return id === 'chest_upper' ? 'chest' : Object.hasOwn(regions, id) ? id : undefined;
}
export function dashboardData(
  logs: WorkoutLog[],
  exercises: Map<string, Exercise>,
  today: number,
  period: Period,
) {
  const sessions = logs
    .map((log) => ({
      log,
      day: localDay(log.finishedAt),
      entries: log.entries
        .filter((e) => e.sets.length)
        .map((e) => {
          const ex = exercises.get(e.exerciseId);
          // Missing exercises may have been stored as chest by the legacy completion path.
          const main = ex ? region(e.primaryMuscle) : undefined;
          const secondary = Array.from(new Set((ex?.secondaryMuscles ?? []).map(region))).filter(
            (r): r is Region => !!r && r !== main,
          );
          return { name: e.exerciseName, main, secondary, sets: e.sets.length };
        }),
    }))
    .filter((s) => s.day <= today)
    .sort((a, b) => a.log.finishedAt - b.log.finishedAt);
  const recent = within(sessions, today, period);
  const summary = summarize(recent);
  const previous =
    period !== 'all' && sessions[0]?.day <= today - 2 * period + 1
      ? summarize(within(sessions, today - period, period))
      : undefined;
  // Re-evaluate the highlight after corrections and deletions using engine-derived best sets.
  const best = new Map<string, number>();
  const recentIds = new Set(recent.map((r) => r.log.id));
  const recordIds = new Set<string>();
  let record: WorkoutLog['entries'][number] | undefined;
  let recordDay: number | undefined;
  for (const { log, day } of sessions) {
    for (const entry of log.entries) {
      if (!entry.sets.length || !exercises.has(entry.exerciseId)) continue;
      const prior = best.get(entry.exerciseId);
      if (prior !== undefined && entry.bestE1Rm > prior && recentIds.has(log.id)) {
        record = entry;
        recordDay = day;
        recordIds.add(entry.exerciseId);
      }
    }
    for (const entry of log.entries)
      if (entry.sets.length)
        best.set(entry.exerciseId, Math.max(entry.bestE1Rm, best.get(entry.exerciseId) ?? 0));
  }
  const historyByEx = new Map<
    string,
    Array<{ day: number; entry: WorkoutLog['entries'][number] }>
  >();
  for (const { log, day } of sessions) {
    for (const entry of log.entries) {
      if (!entry.sets.length || !exercises.has(entry.exerciseId)) continue;
      const list = historyByEx.get(entry.exerciseId) ?? [];
      list.push({ day, entry });
      historyByEx.set(entry.exerciseId, list);
    }
  }
  const seen = new Set<string>();
  const lifts = recent
    .slice()
    .reverse()
    .flatMap(({ log }) =>
      log.entries.filter((e) => {
        if (!e.sets.length || seen.has(e.exerciseId) || !exercises.has(e.exerciseId)) return false;
        seen.add(e.exerciseId);
        return true;
      }),
    );
  const liftDetails: LiftSummary[] = lifts.map((entry) => {
    const ex = exercises.get(entry.exerciseId);
    const isAssisted = ex?.weightUnit === 'assisted';
    const hist = historyByEx.get(entry.exerciseId) ?? [];
    const lastRec = hist.at(-1);
    const prevRec = hist.length >= 2 ? hist.at(-2) : undefined;
    const lastSet = entry.sets[0];
    const prevSet = prevRec?.entry.sets[0];

    // Count consecutive sessions without e1RM or rep improvement
    let stallCount = 1;
    for (let i = hist.length - 1; i > 0; i--) {
      const cur = hist[i].entry;
      const before = hist[i - 1].entry;
      const curSet = cur.sets[0];
      const beforeSet = before.sets[0];
      const improved = isAssisted
        ? curSet.weightKg < beforeSet.weightKg ||
          (curSet.weightKg === beforeSet.weightKg && curSet.reps > beforeSet.reps)
        : cur.bestE1Rm > before.bestE1Rm + 0.05 ||
          (curSet.weightKg === beforeSet.weightKg && curSet.reps > beforeSet.reps);
      if (improved) break;
      stallCount++;
    }

    let deltaLabel = '1 Wert';
    let deltaKind: LiftSummary['deltaKind'] = 'neutral';
    if (prevSet) {
      if (lastSet.weightKg === prevSet.weightKg) {
        const diffReps = lastSet.reps - prevSet.reps;
        if (diffReps > 0) {
          deltaLabel = `+${diffReps} Wdh.`;
          deltaKind = recordIds.has(entry.exerciseId) ? 'record' : 'up';
        } else if (diffReps < 0) {
          deltaLabel = `${diffReps} Wdh.`;
          deltaKind = 'down';
        } else {
          deltaLabel = stallCount >= 3 ? `Plateau (${stallCount}×)` : 'Gleich';
          deltaKind = stallCount >= 3 ? 'plateau' : 'neutral';
        }
      } else if (lastSet.reps === prevSet.reps) {
        const diffKg = lastSet.weightKg - prevSet.weightKg;
        const better = isAssisted ? diffKg < 0 : diffKg > 0;
        deltaLabel = `${diffKg > 0 ? '+' : ''}${formatWeight(diffKg)} kg`;
        deltaKind = better
          ? recordIds.has(entry.exerciseId)
            ? 'record'
            : 'up'
          : 'down';
      } else if (recordIds.has(entry.exerciseId)) {
        deltaLabel = 'Rekord';
        deltaKind = 'record';
      } else if (stallCount >= 3) {
        deltaLabel = `Plateau (${stallCount}×)`;
        deltaKind = 'plateau';
      } else {
        deltaLabel = 'Offen';
        deltaKind = 'neutral';
      }
    }

    return {
      entry,
      day: lastRec?.day ?? today,
      prev: prevSet ? { weightKg: prevSet.weightKg, reps: prevSet.reps } : undefined,
      deltaLabel,
      deltaKind,
      stallCount,
    };
  });
  const monday = today - ((today + 3) % 7);
  const weeks = Array.from({ length: 12 }, (_, i) => {
    const start = monday - 7 * i;
    const rows = sessions.filter((r) => r.day >= start && r.day < start + 7);
    return { start, count: rows.length, sets: rows.reduce((n, r) => n + r.log.totalSets, 0) };
  });
  return {
    record,
    recordDay,
    recent,
    summary,
    previous,
    lifts,
    liftDetails,
    weeks,
    totalSessions: sessions.length,
    days: spanDays(sessions, today, period),
    trainingDays: new Set(recent.map((r) => r.day)).size,
  };
}
export function measurements(metrics: BodyMetric[], today: number, period: Period) {
  const valid = metrics
    .filter((m) => {
      const day = dayNumber(m.date);
      return day <= today && (period === 'all' || day > today - period);
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
  const weight = calculateRolling7DayWeight(valid);
  const maps = new Map<CircumferenceKey, Map<string, number>>();
  for (const key of CIRCUMFERENCE_ORDER) maps.set(key, new Map());
  for (const m of valid) {
    for (const key of CIRCUMFERENCE_ORDER) {
      const v = readMeasureValue(m, key);
      if (v !== undefined) maps.get(key)!.set(m.date, v);
    }
  }
  const byMeasure = Object.fromEntries(
    CIRCUMFERENCE_ORDER.map((key) => [
      key,
      Array.from(maps.get(key)!, ([date, value]) => ({ date, value })),
    ]),
  ) as Record<CircumferenceKey, Array<{ date: string; value: number }>>;
  return { weight, waist: byMeasure.waist, byMeasure };
}

const WEEKDAY_ADVERBS = [
  'sonntags',
  'montags',
  'dienstags',
  'mittwochs',
  'donnerstags',
  'freitags',
  'samstags',
];

function formatDurationFact(totalSec: number): string {
  if (totalSec >= 3600) {
    const hours = totalSec / 3600;
    const label = hours.toLocaleString('de-DE', {
      minimumFractionDigits: hours < 10 ? 1 : 0,
      maximumFractionDigits: hours < 10 ? 1 : 0,
    });
    return `${label}\u00a0Std.`;
  }
  return `${Math.max(1, Math.round(totalSec / 60))}\u00a0Min.`;
}

export function weeklyInsight(input: {
  recent: Array<{ day: number; log: WorkoutLog }>;
  summary: Summary;
  goal: number;
  completedThisWeek: number;
  weekSets: number;
  period: Period;
  totalSessions: number;
  today: number;
}): string {
  const { recent, summary, goal, completedThisWeek, weekSets, period, totalSessions, today } =
    input;
  if (totalSessions === 0) {
    return 'Nach deiner ersten Einheit siehst du hier kurze Fakten zu Zeit und Fortschritt.';
  }
  if (recent.length === 0) {
    return 'In diesem Zeitraum noch keine Einheit — starte, wenn es für dich passt.';
  }

  const periodText = period === 'all' ? 'insgesamt' : `in ${period} Tagen`;
  const timed = recent.filter((r) => r.log.durationSec >= 60);
  const totalSec = timed.reduce((sum, r) => sum + r.log.durationSec, 0);
  const top = summary.rows[0];
  const facts: string[] = [];

  if (goal > 0 && completedThisWeek >= goal) {
    const suffix =
      weekSets > 0
        ? ` Diese Woche ${weekSets}\u00a0Arbeitssätze geschafft.`
        : totalSec >= 60
          ? ` ${formatDurationFact(totalSec)} ${periodText}.`
          : '';
    facts.push(`Wochenziel erfüllt (${completedThisWeek}/${goal}).${suffix}`);
  } else if (goal > 0 && completedThisWeek > 0) {
    const left = goal - completedThisWeek;
    const goalPart =
      left === 1
        ? 'Noch 1 Einheit bis zum Wochenziel.'
        : `Noch ${left} Einheiten bis zum Wochenziel.`;
    const extra = top && top.sets >= 3 ? ` Fokus: ${regions[top.id]} (${top.sets}\u00a0Sätze).` : '';
    facts.push(`${goalPart}${extra}`);
  }

  if (totalSec >= 60) {
    const countLabel = recent.length === 1 ? '1 Einheit' : `${recent.length} Einheiten`;
    facts.push(`Du hast ${periodText} ${formatDurationFact(totalSec)} trainiert (${countLabel}).`);
  }

  if (top && top.sets >= 3) {
    facts.push(
      `Stärkster Fokus ${periodText}: ${regions[top.id]} mit ${top.sets} direkten Sätzen.`,
    );
  }

  if (timed.length >= 4) {
    const counts = new Array<number>(7).fill(0);
    for (const r of timed) counts[new Date(r.log.finishedAt).getDay()]++;
    const bestDay = counts.reduce((best, n, i) => (n > counts[best] ? i : best), 0);
    const avgMin = Math.round(totalSec / timed.length / 60);
    if (counts[bestDay] >= 2) {
      facts.push(
        `Meistens trainierst du ${WEEKDAY_ADVERBS[bestDay]} — im Schnitt ${avgMin}\u00a0Min.`,
      );
    }
  }

  if (facts.length === 0) {
    return `${recent.length} ${recent.length === 1 ? 'Einheit' : 'Einheiten'} ${periodText} dokumentiert.`;
  }

  // Bei erfülltem Wochenziel im aktuellen Kontext bleibt die Erfolgsmeldung vorn;
  // sonst rotieren echte Fakten ruhig pro Tag und Zeitraum.
  if (goal > 0 && completedThisWeek >= goal && period === 7) return facts[0];
  const offset = period === 'all' ? 3 : period === 90 ? 2 : period === 28 ? 1 : 0;
  return facts[(Math.abs(today) + offset) % facts.length];
}
